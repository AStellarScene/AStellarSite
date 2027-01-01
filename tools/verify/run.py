#!/usr/bin/env python3
"""Every-page screenshot check for adamlaloge.com.

Builds the site at --head and --base, serves both, visits every generated
page in Chromium and WebKit, writes a visual-diff report, and fails on
hard layout assertions.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERIFY = Path(__file__).resolve().parent
WIDTHS = (360, 390, 430, 768, 1440)
THEMES = ("dark", "light")
BROWSERS = ("chromium", "webkit")
NAV_TIMEOUT_MS = 20000
PIXEL_DELTA = 12
CHANGE_FLAG_PIXELS = 40
CHANGE_FLAG_RATIO = 0.0002


def log(msg: str) -> None:
    print(msg, flush=True)


def run(cmd, cwd=None, check=True, timeout=120):
    return subprocess.run(
        cmd, cwd=cwd, check=check, timeout=timeout,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )


def git_rev(ref: str) -> str:
    return run(["git", "rev-parse", "--verify", ref], cwd=ROOT).stdout.strip()


def copy_worktree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    ignore = shutil.ignore_patterns(
        ".git", "node_modules", "__pycache__", "out", ".verify-work"
    )
    shutil.copytree(src, dst, ignore=ignore, dirs_exist_ok=False)


def export_ref(ref: str, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    dst.mkdir(parents=True)
    archive = subprocess.run(
        ["git", "archive", "--format=tar", ref],
        cwd=ROOT, check=True, stdout=subprocess.PIPE, timeout=60
    )
    subprocess.run(["tar", "-xf", "-"], cwd=dst, check=True, input=archive.stdout, timeout=60)


def build_site(tree: Path) -> None:
    proc = run([sys.executable, "build_pages.py"], cwd=tree, check=False, timeout=120)
    if proc.returncode != 0:
        raise RuntimeError("build_pages.py failed in %s:\n%s" % (tree, proc.stdout))


def generated_hashes(tree: Path) -> dict:
    hashes = {}
    for path in sorted(tree.glob("*.html")):
        hashes[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    for name in ("feed.xml", "sitemap.xml"):
        p = tree / name
        if p.exists():
            hashes[name] = hashlib.sha256(p.read_bytes()).hexdigest()
    return hashes


def check_idempotent(tree: Path) -> list:
    first = generated_hashes(tree)
    build_site(tree)
    second = generated_hashes(tree)
    issues = []
    if first != second:
        changed = sorted(k for k in set(first) | set(second) if first.get(k) != second.get(k))
        issues.append({
            "code": "idempotent",
            "page": "*",
            "message": "Build is not idempotent; second run changed: " + ", ".join(changed)
        })
    return issues


def discover_pages(tree: Path) -> list:
    pages = []
    for path in sorted(tree.glob("*.html")):
        if path.name == "reading.html":
            continue
        pages.append(path.name)
    if not pages:
        raise RuntimeError("No generated HTML pages found in %s" % tree)
    return pages


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return


def serve(directory: Path, port: int) -> ThreadingHTTPServer:
    handler = lambda *args, **kwargs: QuietHandler(*args, directory=str(directory), **kwargs)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd


def free_port() -> int:
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def wait_http(port: int, timeout=10) -> None:
    import urllib.request
    deadline = time.time() + timeout
    url = "http://127.0.0.1:%d/" % port
    last = None
    while time.time() < deadline:
        try:
            urllib.request.urlopen(url, timeout=1).read(32)
            return
        except Exception as exc:
            last = exc
            time.sleep(0.1)
    raise RuntimeError("Server on port %d did not start: %s" % (port, last))


def slug(page: str, browser: str, width: int, theme: str) -> str:
    stem = "index" if page == "index.html" else page.replace(".html", "")
    return "%s__%s__%d__%s" % (stem, browser, width, theme)


def apply_masks(image, masks, page_scroll=(0, 0)):
    from PIL import ImageDraw
    draw = ImageDraw.Draw(image)
    sx, sy = page_scroll
    for mask in masks or []:
        x = int(round(mask["x"] - sx))
        y = int(round(mask["y"] - sy))
        w = int(round(mask["width"]))
        h = int(round(mask["height"]))
        if w <= 0 or h <= 0:
            continue
        # Cover a couple of pixels of card border and shadow outside the
        # measured box. A 1px mask miss on the photography stage flagged a
        # false diff in CI even though the page itself had not changed.
        pad = 4
        draw.rectangle([x - pad, y - pad, x + w + pad, y + h + pad], fill=(255, 0, 255))
    return image


def diff_images(base_path: Path, head_path: Path, out_path: Path, base_masks, head_masks):
    from PIL import Image, ImageChops, ImageDraw, ImageOps

    base = Image.open(base_path).convert("RGB")
    head = Image.open(head_path).convert("RGB")
    apply_masks(base, base_masks)
    apply_masks(head, head_masks)
    width = max(base.width, head.width)
    height = max(base.height, head.height)
    if base.size != (width, height):
        canvas = Image.new("RGB", (width, height), (0, 0, 0))
        canvas.paste(base, (0, 0))
        base = canvas
    if head.size != (width, height):
        canvas = Image.new("RGB", (width, height), (0, 0, 0))
        canvas.paste(head, (0, 0))
        head = canvas

    diff = ImageChops.difference(base, head)
    extrema = diff.convert("L")
    mask = extrema.point(lambda p: 255 if p > PIXEL_DELTA else 0)
    # Ignore pixels that are the magenta animation mask on both sides.
    base_mask = base.point(lambda p: p)  # keep RGB
    magenta = Image.new("L", (width, height), 0)
    bp = base.load()
    hp = head.load()
    mp = magenta.load()
    # Fast path: if images are identical after masking, skip the scan.
    if extrema.getextrema()[1] <= PIXEL_DELTA:
        changed = 0
        mask = Image.new("L", (width, height), 0)
    else:
        changed = 0
        mk = mask.load()
        for y in range(height):
            for x in range(width):
                if bp[x, y] == (255, 0, 255) and hp[x, y] == (255, 0, 255):
                    mk[x, y] = 0
                    continue
                if mk[x, y]:
                    changed += 1
    overlay = head.copy()
    red = Image.new("RGB", (width, height), (220, 40, 40))
    overlay = Image.composite(red, overlay, mask)
    overlay.save(out_path)
    total = width * height
    flagged = changed > CHANGE_FLAG_PIXELS and (changed / total) > CHANGE_FLAG_RATIO or changed > 400
    return {
        "changed_pixels": changed,
        "total_pixels": total,
        "ratio": changed / total if total else 0,
        "flagged": bool(flagged and changed > CHANGE_FLAG_PIXELS),
        "size_mismatch": Image.open(base_path).size != Image.open(head_path).size,
    }


def write_report(out_dir: Path, summary: dict) -> Path:
    rows = []
    diffs = sorted(summary["diffs"], key=lambda d: d["changed_pixels"], reverse=True)
    for item in diffs:
        flag = "flagged" if item["flagged"] else "same"
        rows.append(
            "<article class='diff %s' id='%s'>"
            "<h2>%s · %s · %d · %s</h2>"
            "<p>%s changed pixels (%.4f%%)%s</p>"
            "<div class='pair'>"
            "<figure><figcaption>Base</figcaption><img src='%s' alt='base'></figure>"
            "<figure><figcaption>Head</figcaption><img src='%s' alt='head'></figure>"
            "<figure><figcaption>Diff</figcaption><img src='%s' alt='diff'></figure>"
            "</div></article>"
            % (
                flag, item["id"], item["page"], item["browser"], item["width"], item["theme"],
                item["changed_pixels"], item["ratio"] * 100,
                " · flagged for review" if item["flagged"] else "",
                item["base_img"], item["head_img"], item["diff_img"]
            )
        )
    fail_html = "".join(
        "<li><strong>%s</strong> %s · %s · %s · %s: %s</li>" % (
            f.get("code", ""), f.get("page", ""), f.get("browser", ""),
            f.get("width", ""), f.get("theme", ""), f.get("message", "")
        )
        for f in summary["failures"]
    ) or "<li>None</li>"
    warn_html = "".join(
        "<li>%s · %s: %s</li>" % (w.get("page", ""), w.get("code", ""), w.get("message", ""))
        for w in summary["warnings"]
    ) or "<li>None</li>"
    changed_pages = sorted({d["page"] for d in diffs if d["flagged"]})
    html = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Every-page screenshot check</title>
<style>
  body { font: 15px/1.45 system-ui, sans-serif; margin: 24px; background: #111; color: #eee; }
  a { color: #9cf; }
  .meta, .fail, .warn { background: #1b1b1b; padding: 16px 20px; border-radius: 10px; margin-bottom: 20px; }
  .fail { border: 1px solid #a44; }
  .diff { margin: 28px 0; padding-top: 8px; border-top: 1px solid #333; }
  .diff.same { opacity: 0.72; }
  .pair { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
  img { width: 100%%; height: auto; background: #000; border: 1px solid #333; }
  figcaption { color: #aaa; font-size: 12px; margin-bottom: 4px; }
  h1 { margin-top: 0; }
</style>
</head>
<body>
<h1>Every-page screenshot check</h1>
<div class="meta">
  <p>Head: %(head)s<br>Base: %(base)s<br>Runtime: %(runtime).1fs<br>
  Pages: %(pages)s<br>Captures: %(captures)s<br>
  Flagged diffs: %(flagged)s<br>Assertion failures: %(nfail)s</p>
  <p>Changed pages: %(changed)s</p>
</div>
<div class="fail"><h2>Assertion failures</h2><ul>%(fails)s</ul></div>
<div class="warn"><h2>Warnings</h2><ul>%(warns)s</ul></div>
%(rows)s
</body>
</html>
""" % {
        "head": summary["head"],
        "base": summary["base"],
        "runtime": summary["runtime_s"],
        "pages": ", ".join(summary["pages"]),
        "captures": summary["captures"],
        "flagged": summary["flagged"],
        "nfail": len(summary["failures"]),
        "changed": ", ".join(changed_pages) or "none",
        "fails": fail_html,
        "warns": warn_html,
        "rows": "\n".join(rows) if rows else "<p>No captures.</p>",
    }
    path = out_dir / "index.html"
    path.write_text(html, encoding="utf-8")
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    comment = []
    comment.append("## Every-page screenshot check")
    comment.append("")
    comment.append("- Head: `%s`" % summary["head"])
    comment.append("- Base: `%s`" % summary["base"])
    comment.append("- Runtime: %.1fs" % summary["runtime_s"])
    comment.append("- Assertion failures: **%d**" % len(summary["failures"]))
    comment.append("- Pages changed: %s" % (", ".join(changed_pages) or "none"))
    comment.append("- Flagged diffs: %d" % summary["flagged"])
    if summary["failures"]:
        comment.append("")
        comment.append("### Failures")
        for f in summary["failures"][:40]:
            comment.append("- `%s` %s %s %s %s: %s" % (
                f.get("code"), f.get("page"), f.get("browser"), f.get("width"), f.get("theme"), f.get("message")
            ))
        if len(summary["failures"]) > 40:
            comment.append("- … %d more" % (len(summary["failures"]) - 40))
    (out_dir / "pr-comment.md").write_text("\n".join(comment) + "\n", encoding="utf-8")
    return path


def capture_side(playwright, browser_name, base_url, pages, out_dir, side, assertions_js, freeze_js):
    browser_type = getattr(playwright, browser_name)
    browser = browser_type.launch(timeout=30000)
    results = []
    failures = []
    warnings = []
    try:
        for theme in THEMES:
            for width in WIDTHS:
                height = 844 if width < 768 else 900
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=1,
                    reduced_motion="reduce",
                    color_scheme="dark" if theme == "dark" else "light",
                )
                context.add_init_script(freeze_js)
                if theme == "light":
                    context.add_init_script("try { localStorage.setItem('theme', 'light'); } catch (e) {}")
                else:
                    context.add_init_script("try { localStorage.removeItem('theme'); } catch (e) {}")
                page = context.new_page()
                page.set_default_timeout(NAV_TIMEOUT_MS)
                page.set_default_navigation_timeout(NAV_TIMEOUT_MS)
                for name in pages:
                    rec = capture_page(
                        page, base_url, name, browser_name, width, theme,
                        out_dir, side, assertions_js
                    )
                    results.append(rec)
                    failures.extend(rec["failures"])
                    warnings.extend(rec["warnings"])
                    log("  %s %s %s %d %s issues=%d" % (
                        side, browser_name, name, width, theme, len(rec["failures"])
                    ))
                context.close()
    finally:
        browser.close()
    return results, failures, warnings


def capture_page(page, base_url, name, browser_name, width, theme, out_dir, side, assertions_js):
    failures = []
    warnings = []
    console_errors = []
    asset_404 = []
    favicon_404 = []

    def on_console(msg):
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_page_error(err):
        console_errors.append(str(err))

    def on_response(resp):
        if resp.status >= 400:
            url = resp.url
            if url.rstrip("/").endswith("favicon.ico"):
                favicon_404.append(url)
            else:
                asset_404.append("%s %s" % (resp.status, url))

    page.on("console", on_console)
    page.on("pageerror", on_page_error)
    page.on("response", on_response)
    shot_name = slug(name, browser_name, width, theme) + ".png"
    shot_path = out_dir / side / shot_name
    shot_path.parent.mkdir(parents=True, exist_ok=True)
    masks = []
    bars = []
    try:
        page.goto(base_url + name, wait_until="networkidle", timeout=NAV_TIMEOUT_MS)
        page.evaluate("() => document.fonts && document.fonts.ready")
        page.evaluate(
            """() => Promise.race([
              Promise.all([...document.images].map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = img.onerror = resolve; }))),
              new Promise((resolve) => setTimeout(resolve, 2000))
            ])"""
        )
        page.wait_for_timeout(200)
        page.evaluate(
            """() => {
              document.querySelectorAll('section, .card, .panel, .post-card, article').forEach((el) => el.classList.add('in'));
              document.getAnimations({subtree:true}).forEach((a) => { try { a.pause(); } catch (e) {} });
            }"""
        )
        data = page.evaluate(assertions_js)
        masks = data.get("masks") or []
        bars = data.get("bars") or []
        for issue in data.get("issues") or []:
            failures.append({
                "code": issue["code"],
                "message": issue["message"],
                "page": name,
                "browser": browser_name,
                "width": width,
                "theme": theme,
                "side": side,
            })
        page.screenshot(path=str(shot_path), full_page=False, timeout=NAV_TIMEOUT_MS)
        # Nav / menus after the screenshot so open menus do not enter the diff.
        nav_fail = check_nav(page, width)
        if nav_fail:
            failures.append({
                "code": "nav",
                "message": nav_fail,
                "page": name,
                "browser": browser_name,
                "width": width,
                "theme": theme,
                "side": side,
            })
    except Exception as exc:
        failures.append({
            "code": "visit",
            "message": "Failed to visit page: %s" % exc,
            "page": name,
            "browser": browser_name,
            "width": width,
            "theme": theme,
            "side": side,
        })
        try:
            page.screenshot(path=str(shot_path), full_page=False, timeout=5000)
        except Exception:
            pass
    finally:
        page.remove_listener("console", on_console)
        page.remove_listener("pageerror", on_page_error)
        page.remove_listener("response", on_response)

    real_404 = [u for u in asset_404 if "favicon.ico" not in u]
    if real_404:
        failures.append({
            "code": "asset-404",
            "message": "Asset 404s: " + ", ".join(real_404[:8]),
            "page": name,
            "browser": browser_name,
            "width": width,
            "theme": theme,
            "side": side,
        })
    if favicon_404:
        warnings.append({
            "code": "favicon",
            "message": "favicon.ico missing (warn-only)",
            "page": name,
            "browser": browser_name,
            "width": width,
            "theme": theme,
            "side": side,
        })
    real_console = [c for c in console_errors if "favicon.ico" not in c]
    if real_console:
        failures.append({
            "code": "console",
            "message": "Console errors: " + " | ".join(real_console[:6]),
            "page": name,
            "browser": browser_name,
            "width": width,
            "theme": theme,
            "side": side,
        })
    return {
        "page": name,
        "browser": browser_name,
        "width": width,
        "theme": theme,
        "side": side,
        "shot": str(shot_path.relative_to(out_dir)),
        "masks": masks,
        "bars": bars,
        "failures": failures,
        "warnings": warnings,
    }


def check_nav(page, width):
    try:
        if width <= 760:
            toggle = page.locator(".nav-toggle")
            if toggle.count() == 0:
                return "Mobile menu button is missing"
            toggle.click(timeout=3000)
            page.wait_for_timeout(200)
            opened = page.evaluate(
                """() => {
                  const nav = document.querySelector('#site-nav, .site-header nav');
                  if (!nav) return 'Nav element missing';
                  const s = getComputedStyle(nav);
                  const r = nav.getBoundingClientRect();
                  const open = nav.classList.contains('open') || s.display !== 'none';
                  if (!open || r.height < 20) return 'Mobile menu did not open';
                  const links = [...nav.querySelectorAll('a')].filter(a => a.getBoundingClientRect().height > 0);
                  if (links.length < 3) return 'Mobile menu opened without links';
                  return '';
                }"""
            )
            toggle.click(timeout=3000)
            return opened
        btn = page.locator(".nav-drop-btn")
        if btn.count() == 0:
            return "Personal menu button is missing"
        btn.click(timeout=3000)
        page.wait_for_timeout(250)
        opened = page.evaluate(
            """() => {
              const drop = document.querySelector('.nav-dropdown');
              const item = document.querySelector('.nav-item');
              if (!drop) return 'Personal dropdown missing';
              const s = getComputedStyle(drop);
              const r = drop.getBoundingClientRect();
              const open = (item && item.classList.contains('open')) || (s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.5 && s.display !== 'none');
              if (!open || r.height < 20) return 'Personal dropdown did not open';
              const links = [...drop.querySelectorAll('a')].filter(a => a.getBoundingClientRect().height > 0);
              if (links.length < 2) return 'Personal dropdown opened without links';
              return '';
            }"""
        )
        page.keyboard.press("Escape")
        page.evaluate("() => { const item = document.querySelector('.nav-item'); if (item) item.classList.remove('open'); const btn = document.querySelector('.nav-drop-btn'); if (btn) btn.setAttribute('aria-expanded','false'); }")
        return opened
    except Exception as exc:
        return "Nav interaction failed: %s" % exc


def wrap_regressions(base_results, head_results):
    def key(r):
        return (r["page"], r["browser"], r["width"], r["theme"])
    base_map = {key(r): r for r in base_results}
    issues = []
    for head in head_results:
        base = base_map.get(key(head))
        if not base:
            continue
        base_bars = {(b["kind"], b["text"]): b for b in base.get("bars") or []}
        for bar in head.get("bars") or []:
            prev = base_bars.get((bar["kind"], bar["text"]))
            if prev and (not prev["wrapped"]) and bar["wrapped"]:
                issues.append({
                    "code": "bar-wrap-regress",
                    "message": "%s wrapped on head but was one line on base: %s" % (bar["kind"], bar["text"]),
                    "page": head["page"],
                    "browser": head["browser"],
                    "width": head["width"],
                    "theme": head["theme"],
                    "side": "head",
                })
    return issues


def parse_args():
    p = argparse.ArgumentParser(description="Every-page screenshot merge gate")
    p.add_argument("--base", default="main", help="Base git ref (default: main)")
    p.add_argument("--head", default=None, help="Head git ref (default: working tree)")
    p.add_argument("--out", default=str(VERIFY / "out"), help="Report output directory")
    p.add_argument("--browsers", default="chromium,webkit")
    p.add_argument("--widths", default="360,390,430,768,1440")
    p.add_argument("--themes", default="dark,light")
    p.add_argument("--pages", default="", help="Optional comma-separated page subset")
    p.add_argument("--assertions-only", action="store_true")
    return p.parse_args()


def main():
    args = parse_args()
    started = time.time()
    out_dir = Path(args.out).resolve()
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    browsers = tuple(b.strip() for b in args.browsers.split(",") if b.strip())
    widths = tuple(int(w) for w in args.widths.split(",") if w.strip())
    themes = tuple(t.strip() for t in args.themes.split(",") if t.strip())
    global WIDTHS, THEMES, BROWSERS
    WIDTHS = widths
    THEMES = themes
    BROWSERS = browsers

    work = Path(tempfile.mkdtemp(prefix="astellar-verify-"))
    head_tree = work / "head"
    base_tree = work / "base"
    failures = []
    warnings = []
    try:
        if args.head:
            head_label = git_rev(args.head)
            export_ref(head_label, head_tree)
        else:
            head_label = "working-tree"
            copy_worktree(ROOT, head_tree)
        base_label = git_rev(args.base)
        export_ref(base_label, base_tree)

        log("Building head (%s)" % head_label)
        build_site(head_tree)
        failures.extend(check_idempotent(head_tree))
        log("Building base (%s)" % base_label)
        build_site(base_tree)
        failures.extend([{**i, "side": "base"} for i in check_idempotent(base_tree)])

        head_pages = discover_pages(head_tree)
        base_pages = discover_pages(base_tree)
        pages = sorted(set(head_pages) | set(base_pages))
        if args.pages:
            wanted = {p.strip() for p in args.pages.split(",") if p.strip()}
            pages = [p for p in pages if p in wanted]
        log("Discovered %d pages: %s" % (len(pages), ", ".join(pages)))

        head_port = free_port()
        base_port = free_port()
        head_httpd = serve(head_tree, head_port)
        base_httpd = serve(base_tree, base_port)
        wait_http(head_port)
        wait_http(base_port)
        head_url = "http://127.0.0.1:%d/" % head_port
        base_url = "http://127.0.0.1:%d/" % base_port

        assertions_js = (VERIFY / "assertions.js").read_text(encoding="utf-8")
        freeze_js = (VERIFY / "freeze.js").read_text(encoding="utf-8")

        from playwright.sync_api import sync_playwright
        head_results = []
        base_results = []
        with sync_playwright() as pw:
            for browser_name in browsers:
                log("Capturing base in %s" % browser_name)
                recs, fails, warns = capture_side(
                    pw, browser_name, base_url, pages, out_dir, "base", assertions_js, freeze_js
                )
                base_results.extend(recs)
                # Base failures are recorded for the report, but the check
                # fails on head assertions so a fix PR is not blocked by
                # bugs that already exist on main.
                for fail in fails:
                    fail = dict(fail)
                    fail["side"] = "base"
                    warnings.append({
                        "code": "base-" + fail.get("code", "assert"),
                        "message": fail.get("message", ""),
                        "page": fail.get("page"),
                        "browser": fail.get("browser"),
                        "width": fail.get("width"),
                        "theme": fail.get("theme"),
                        "side": "base",
                    })
                warnings.extend(warns)
                log("Capturing head in %s" % browser_name)
                recs, fails, warns = capture_side(
                    pw, browser_name, head_url, pages, out_dir, "head", assertions_js, freeze_js
                )
                head_results.extend(recs)
                failures.extend(fails)
                warnings.extend(warns)

        head_httpd.shutdown()
        base_httpd.shutdown()

        failures.extend(wrap_regressions(base_results, head_results))

        diffs = []
        if not args.assertions_only:
            base_map = {(r["page"], r["browser"], r["width"], r["theme"]): r for r in base_results}
            for head in head_results:
                key = (head["page"], head["browser"], head["width"], head["theme"])
                base = base_map.get(key)
                ident = slug(head["page"], head["browser"], head["width"], head["theme"])
                diff_rel = "diff/%s.png" % ident
                (out_dir / "diff").mkdir(exist_ok=True)
                base_img = out_dir / (base["shot"] if base else "")
                head_img = out_dir / head["shot"]
                if not base or not base_img.exists() or not head_img.exists():
                    diffs.append({
                        "id": ident, "page": head["page"], "browser": head["browser"],
                        "width": head["width"], "theme": head["theme"],
                        "changed_pixels": 10**9, "ratio": 1, "flagged": True,
                        "base_img": base["shot"] if base else "",
                        "head_img": head["shot"], "diff_img": diff_rel,
                    })
                    continue
                stats = diff_images(
                    base_img, head_img, out_dir / diff_rel,
                    base.get("masks"), head.get("masks")
                )
                diffs.append({
                    "id": ident, "page": head["page"], "browser": head["browser"],
                    "width": head["width"], "theme": head["theme"],
                    "base_img": base["shot"], "head_img": head["shot"], "diff_img": diff_rel,
                    **stats,
                })

        # Deduplicate favicon warnings
        uniq_warn = []
        seen = set()
        for w in warnings:
            k = (w.get("code"), w.get("page"), w.get("side"))
            if k in seen:
                continue
            seen.add(k)
            uniq_warn.append(w)

        summary = {
            "head": head_label,
            "base": base_label,
            "pages": pages,
            "captures": len(head_results) + len(base_results),
            "failures": failures,
            "warnings": uniq_warn,
            "diffs": diffs,
            "flagged": sum(1 for d in diffs if d.get("flagged")),
            "runtime_s": time.time() - started,
            "check_name": "every-page screenshot check",
        }
        report = write_report(out_dir, summary)
        log("Report: %s" % report)
        log("Failures: %d  Flagged diffs: %d  Runtime: %.1fs" % (
            len(failures), summary["flagged"], summary["runtime_s"]
        ))
        return 1 if failures else 0
    except Exception:
        traceback.print_exc()
        return 2
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
