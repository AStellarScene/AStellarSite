#!/usr/bin/env python3
"""Generate the multi-page AStellarSite from shared partials.
Extracts the photography section and both scripts verbatim from the
current pages, then rebuilds every page. The resume page is rendered from
resume-data.json, exported by the private resume generator from the same
markdown that produces the resume PDFs (single source of truth)."""
import re, os, zlib, json, math
import html as _html

SITE = os.path.dirname(os.path.abspath(__file__))

def read_page(name):
    return open(os.path.join(SITE, name)).read()

def first_script(html):
    return re.findall(r"<script>(.*?)</script>", html, re.S)[0]

def script_with(html, needle):
    # Positional extraction breaks whenever a new script lands earlier
    # in the page (the theme init script in HEAD did exactly that on
    # 2026-11-17 and took the build down). Extract by content instead.
    for s in re.findall(r"<script>(.*?)</script>", html, re.S):
        if needle in s:
            return s
    raise ValueError("no script containing %r found" % needle)

def section(html, sid):
    m = re.search(r'<section id="%s">.*?</section>' % sid, html, re.S)
    return m.group(0)

# Verbatim blocks live on their own pages since the multi-page split.
gallery_js = script_with(read_page("photography.html"), "var PHOTOS")
photo_section = section(read_page("photography.html"), "photography")
# The photography page() call re-indents this section by 2 spaces per
# line; without normalization every build added another 2, so the file
# grew whitespace on each rebuild and was never byte-stable. Strip the
# accumulated common indent at extraction so builds are idempotent.
_lines = photo_section.split("\n")
_ind = [len(l) - len(l.lstrip()) for l in _lines[1:] if l.strip()]
if _ind:
    _cut = min(_ind)
    photo_section = "\n".join([_lines[0]] + [(l[_cut:] if l.strip() else "")
                                            for l in _lines[1:]])
# The photography section is stored verbatim in its own generated page
# (see above), so its page title is promoted here at extraction time:
# the section's h2 becomes the page's h1 (redesign Stage 1, 2026-12-13).
# Idempotent: once the regenerated page carries the h1, this is a no-op.
photo_section = photo_section.replace("<h2>Off the clock</h2>", "<h1>Off the clock</h1>", 1)
# The eyebrow label above the title is restored at extraction
# (Adam, 2026-12-14: header eyebrow site-wide, canonical .label
# pattern). Idempotent: once the regenerated page carries the label,
# the guard makes this a no-op. The label takes the h1 line's own
# indentation so the indent normalization above is undisturbed.
if '<p class="label">Photography</p>' not in photo_section:
    photo_section = re.sub(r'^([ \t]*)<h1>Off the clock</h1>',
                           r'\1<p class="label">Photography</p>\n\1<h1>Off the clock</h1>',
                           photo_section, count=1, flags=re.M)

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Adam Joseph Laloge">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{og_image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{og_image}">
<meta name="theme-color" content="#0A0A0A">
<script>/* Theme: apply the saved mode before first paint (no flash). Default dark; light is the visitor's stored choice. */try{{var _t=localStorage.getItem('theme');if(_t==='light'){{document.documentElement.setAttribute('data-theme','light');var _m=document.querySelector('meta[name="theme-color"]');if(_m)_m.setAttribute('content','#F2F1EC');}}}}catch(e){{}}</script>
{schema}<link rel="stylesheet" href="styles.css?v=147">
<link rel="alternate" type="application/rss+xml" title="Adam Joseph Laloge - Blog" href="https://adamlaloge.com/feed.xml">
{extra_head}</head>
<body>
"""

NAV_MAIN = [
    ("resume.html", "Resume"),
    ("work.html", "Projects"),
    ("latent-sitemap.html", "Atlas"),
    ("about.html", "About"),
]

NAV_PERSONAL = [
    ("photography.html", "Photography"),
    ("bookshelf.html", "Bookshelf"),
    ("blog.html", "Blog"),
    ("dreams.html", "Dreamscape"),
]

def header(active):
    def link(href, label):
        return '<a href="%s"%s>%s</a>' % (
            href, ' class="active" aria-current="page"' if href == active else "", label)
    main = "\n      ".join(link(h, l) for h, l in NAV_MAIN)
    personal = "\n          ".join(link(h, l) for h, l in NAV_PERSONAL)
    personal_active = any(h == active for h, _ in NAV_PERSONAL)
    return """<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="index.html">Adam Joseph Laloge</a>
    <button class="theme-toggle" type="button" aria-label="Switch to light mode" aria-pressed="false"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 2.8a7.2 7.2 0 0 1 0 14.4z" fill="currentColor"/></svg></button>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-label="Menu"><span class="nt-icon" aria-hidden="true"></span></button>
    <nav id="site-nav" aria-label="Site">
      %s
      <div class="nav-item">
        <button class="nav-drop-btn%s" type="button" aria-expanded="false" aria-haspopup="true">Personal <span class="nav-caret" aria-hidden="true">&#9662;</span></button>
        <div class="nav-dropdown">
          %s
        </div>
      </div>
    </nav>
  </div>
</header>
""" % (main, " active" if personal_active else "", personal)

def footer(fname):
    # The colophon is the plate footer: how the sheet was made and
    # which sheet it is, set in the mono the annotations use. Every
    # fact in it is true of every page (ATLAS, 2026-12-16).
    return """
<footer class="site-footer">
  <div class="wrap footer-inner">
    <span><strong>Adam Laloge</strong></span>
    <span class="footer-links"><a href="https://github.com/AStellarScene">GitHub</a> &middot; <a href="mailto:hello@adamlaloge.com">hello@adamlaloge.com</a></span>
  </div>
  <div class="wrap colophon"><span>Generated &mdash; build_pages.py</span><span>Set in Michroma / Titillium Web / JetBrains Mono</span><span>%s</span></div>
</footer>
""" % fname.upper()

NAV_JS = """<script>
(function () {
  var btn = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (!btn || !nav) return;
  var dropBtn = nav.querySelector('.nav-drop-btn');
  var dropItem = dropBtn ? dropBtn.parentNode : null;
  function closeDrop() {
    if (!dropItem) return;
    cancelClose();
    dropItem.classList.remove('open');
    dropItem.removeAttribute('data-hover-open');
    dropBtn.setAttribute('aria-expanded', 'false');
  }
  var closeTimer = null;
  function cancelClose() {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  }
  btn.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) closeDrop();
  });
  if (dropBtn) {
    dropBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      cancelClose();
      var open = dropItem.classList.toggle('open');
      dropItem.removeAttribute('data-hover-open');
      dropBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    /* Hover intent (desktop pointer only): CSS :hover alone dropped
       the menu mid-trip, because the pointer can leave the item's
       hover path on the way to a link and the unroll animation clips
       hit-testing while it plays. JS owns hover now: entering opens,
       leaving starts a 400ms grace timer that re-entering cancels,
       so the menu survives the trip to an item. A click pins it. */
    if (window.matchMedia('(hover: hover) and (min-width: 761px)').matches) {
      dropItem.addEventListener('mouseenter', function () {
        cancelClose();
        if (!dropItem.classList.contains('open')) {
          dropItem.classList.add('open');
          dropItem.setAttribute('data-hover-open', '1');
          dropBtn.setAttribute('aria-expanded', 'true');
        }
      });
      dropItem.addEventListener('mouseleave', function () {
        if (!dropItem.hasAttribute('data-hover-open')) return;
        cancelClose();
        closeTimer = setTimeout(function () {
          dropItem.classList.remove('open');
          dropItem.removeAttribute('data-hover-open');
          dropBtn.setAttribute('aria-expanded', 'false');
        }, 400);
      });
    }
    document.addEventListener('click', function (e) {
      if (dropItem && !dropItem.contains(e.target)) closeDrop();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrop();
    });
  }
})();
</script>
<script>
(function () {
  var root = document.documentElement;

  /* Scroll reveal: sections rise in once as they enter the viewport. */
  root.classList.add('rv-on');
  var sections = document.querySelectorAll('main section');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0, rootMargin: '0px 0px -40px 0px' });
    sections.forEach(function (s) { io.observe(s); });
  } else {
    sections.forEach(function (s) { s.classList.add('in'); });
  }

  /* Header condense: past a short scroll the bar becomes a floating
     glass pill. Skipped on Atlas and Dreamscape, whose headers stay
     in flow over their live canvases. */
  var header = document.querySelector('.site-header');
  var inner = document.querySelector('.header-inner');
  var ticking = false;
  function onScroll() {
    ticking = false;
    if (!header) return;
    var live = root.classList.contains('latent-live') ||
               document.body.classList.contains('sitemap-body');
    header.classList.toggle('condensed', !live && window.scrollY > 32);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(onScroll);
    }
  }, { passive: true });
  onScroll();

  /* Pill cursor glow: a soft light follows the pointer inside the bar. */
  if (inner) {
    inner.addEventListener('pointermove', function (e) {
      var r = inner.getBoundingClientRect();
      if (!r.width || !r.height) return;
      inner.style.setProperty('--gx', ((e.clientX - r.left) / r.width * 100).toFixed(2) + '%');
      inner.style.setProperty('--gy', ((e.clientY - r.top) / r.height * 100).toFixed(2) + '%');
    }, { passive: true });
  }

  /* Card sheen: a light that tracks the pointer across each card. */
  document.querySelectorAll('.card').forEach(function (card) {
    card.addEventListener('pointermove', function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left).toFixed(1) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top).toFixed(1) + 'px');
      card.classList.add('sheen-on');
    }, { passive: true });
    card.addEventListener('pointerleave', function () {
      card.classList.remove('sheen-on');
    });
  });

  /* Risers: cards, panels, and post cards rise in staggered as they
     enter, mirroring the section reveal. The stagger delay is cleared
     once the rise lands so hover transitions stay instant. */
  var risers = document.querySelectorAll('.card, .panel, .post-card');
  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) {
          return c.classList && (c.classList.contains('card') || c.classList.contains('panel') || c.classList.contains('post-card'));
        });
        el.style.transitionDelay = Math.min(Math.max(sibs.indexOf(el), 0), 6) * 70 + 'ms';
        el.classList.add('in');
        io2.unobserve(el);
        setTimeout(function () { el.style.transitionDelay = '0ms'; }, 1400);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -30px 0px' });
    risers.forEach(function (el) { io2.observe(el); });
  } else {
    risers.forEach(function (el) { el.classList.add('in'); });
  }

  /* Count-up: a big numeral climbs to its value on a sine ramp the
     first time it enters view. Reduced motion gets the final value. */
  var counters = document.querySelectorAll('[data-count]');
  function runCount(el) {
    var target = parseFloat(el.getAttribute('data-count'), 10);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = target;
      return;
    }
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / 1500, 1);
      var eased = 1 - Math.cos(p * Math.PI / 2);
      el.textContent = Math.round(target * eased);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window && counters.length) {
    var io3 = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { runCount(e.target); io3.unobserve(e.target); }
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { io3.observe(el); });
  } else {
    counters.forEach(runCount);
  }
})();
</script>
"""

THEME_JS = """<script>
/* Light/dark toggle: flips data-theme on <html>, persists the choice.
   Dark is the default; the head script applies a stored light choice
   before first paint. */
(function () {
  var btn = document.querySelector('.theme-toggle');
  if (!btn) return;
  var root = document.documentElement;
  function sync() {
    var light = root.getAttribute('data-theme') === 'light';
    btn.setAttribute('aria-pressed', light ? 'true' : 'false');
    btn.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
  }
  btn.addEventListener('click', function () {
    var light = root.getAttribute('data-theme') === 'light';
    var m = document.querySelector('meta[name="theme-color"]');
    if (light) {
      root.removeAttribute('data-theme');
      try { localStorage.removeItem('theme'); } catch (e) {}
      if (m) m.setAttribute('content', '#0A0A0A');
    } else {
      root.setAttribute('data-theme', 'light');
      try { localStorage.setItem('theme', 'light'); } catch (e) {}
      if (m) m.setAttribute('content', '#F2F1EC');
    }
    sync();
  });
  sync();
})();
</script>
"""

AMBIENT_JS = """<script>
(function () {
  var canvas = document.getElementById('ambient');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(window.devicePixelRatio || 1, 1.25);
  var W = 0, H = 0, specks = [], raf = 0, running = true;
  function seed() {
    var n = Math.round(Math.min(90, Math.max(36, W * H / 26000)));
    specks = [];
    for (var i = 0; i < n; i++) {
      specks.push({
        x: Math.random() * W, y: Math.random() * H,
        r: Math.random() * 1.4 + 0.4, s: Math.random() * 0.14 + 0.05,
        p: Math.random() * Math.PI * 2
      });
    }
  }
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    seed();
  }
  function frame(t) {
    ctx.clearRect(0, 0, W, H);
    /* The beam: one diagonal band of pale blue-white light, breathing
       on a slow sine and wandering a few percent of the width. */
    var breath = 0.5 + 0.5 * Math.sin(t * 0.00013);
    var bx = W * 0.30 + Math.sin(t * 0.00007) * W * 0.05;
    var grad = ctx.createLinearGradient(bx - W * 0.34, 0, bx + W * 0.34, H * 0.9);
    var a = 0.045 + breath * 0.05;
    grad.addColorStop(0, 'rgba(190, 215, 255, 0)');
    grad.addColorStop(0.5, 'rgba(190, 215, 255, ' + a.toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(190, 215, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    /* Specks: dust drifting down through the beam, twinkling. */
    for (var i = 0; i < specks.length; i++) {
      var s = specks[i];
      s.y += s.s;
      s.x += Math.sin(t * 0.0004 + s.p) * 0.05;
      if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
      var tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.001 + s.p));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, 6.2832);
      ctx.fillStyle = 'rgba(220, 232, 255, ' + (tw * 0.5).toFixed(3) + ')';
      ctx.fill();
    }
    if (!reduce && running) raf = requestAnimationFrame(frame);
  }
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  });
  raf = requestAnimationFrame(frame);
})();
</script>
"""

def page(fname, title, desc, active, body, extra_js="", schema="", og_image="https://adamlaloge.com/art/hero-card.jpg", extra_head=""):
    url = "https://adamlaloge.com/" + ("" if fname == "index.html" else fname)
    # Atlas and Dreamscape run their own full-page canvases; every
    # other page gets the ambient beam-and-specks layer behind its
    # glass.
    ambient = fname not in ("latent-sitemap.html", "dreams.html")
    html = (HEAD.format(title=title, desc=desc, url=url, schema=schema, og_image=og_image, extra_head=extra_head)
            + ('<canvas id="ambient" aria-hidden="true"></canvas>\n' if ambient else "")
            + header(active)
            + '\n<main class="' + ("wrap" if fname in ("latent-sitemap.html", "dreams.html") else "wrap atlas") + '">\n' + body + '\n</main>\n' + footer(fname)
            + extra_js + (AMBIENT_JS if ambient else "") + NAV_JS + THEME_JS + "\n</body>\n</html>\n")
    open(os.path.join(SITE, fname), "w").write(html)
    print("wrote", fname, len(html))

DESC = "The personal site of Adam Laloge, design engineer: projects built in the open, photography, and notes."

PERSON_LD = """<script type="application/ld+json">
{"@context": "https://schema.org", "@type": "Person", "name": "Adam Laloge", "url": "https://adamlaloge.com/", "image": "https://adamlaloge.com/art/hero-card.jpg", "email": "mailto:hello@adamlaloge.com", "jobTitle": "Design Technologist", "worksFor": {"@type": "Organization", "name": "Baxter International"}, "sameAs": ["https://github.com/AStellarScene"]}
</script>
"""

WORK_DESC = "Projects by Adam Laloge: UWB Radar Research, the Caregiver Demo, Atlas, the AI Software Factory, Longwire, Caisson, and Manifest. Work projects, with an honest status line on each."
ABOUT_DESC = "About Adam Laloge: a design technologist in a medical-device test lab, finishing a UX degree at WGU. Builds test software and AI systems; reads dark fantasy."
PROJ_DESCS = {
    "lucent.html": "Lucent Launcher, by Adam Laloge: a native Minecraft launcher in Rust and GTK4, with a vendored core that installs Vanilla, Fabric, Quilt, Forge, and NeoForge.",
    "radar.html": "UWB Radar Research, by Adam Laloge: ultra-wideband radar sensing on an NXP FRDM-RW612 host with an SR250 shield: presence detection, fall detection, and contactless vitals, designed and built from the channel data up.",
    "caregiver-demo.html": "A progressive disclosure UI system by Adam Laloge that consolidates medical device information, built to make it easier to care for patients.",
    "factory.html": "The AI Software Factory, by Adam Laloge: a two-plant agentic development system. Agent teams work from staged briefs with written acceptance checks and independent checker verification; the gates stay human.",
    "longwire.html": "Longwire, by Adam Laloge: a lean, secure remote desktop, progressive web app first. A Rust agent on the Mac streams the desktop to an iPhone over the latest web technology and encryption, with no port forwarding.",
    "caisson.html": "Caisson, by Adam Laloge: a local AI agent gateway. All agent traffic crosses one local gateway, where policy decides what runs on local open-weight models, what may go to cloud agents, and what never leaves the local environment at all.",
    "manifest.html": "Manifest, by Adam Laloge: a run-record and evidence store for agent systems. Every run writes its brief, acceptance checks, checker verdicts, gate decisions, and costs to one local, append-only store.",
}


# ---------- Hero liquid ----------
# This WebGL1 fallback is also the source of the shader and simulation
# used by _volume/build.js. Keep it inline for browsers without the bundle.
LIQUID_JS_FILE = r"""
(function () {
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* =====================================================
     THE LIQUID FIELD: an original engine, built straight
     ahead (motion-design skill: fluid / generative /
     ambient work is never keyframed — it is simulated
     continuously, so no loop ever visibly repeats).

     A dark volume of luminous liquid light. Three layers,
     staged: PRIMARY — one main current, a domain-warped
     fbm flow (warp of a warp of a warp) streaming blue
     into violet across the whole hero; SECONDARY — a
     brightness shimmer riding the current at ~40%
     amplitude, phase-offset, on its own slower rate;
     AMBIENT — deeper, dimmer warp strata moving slower
     still. Layer rates use irrational ratios (1 / 0.83 /
     0.61 / 0.37) with 50-150ms-class phase offsets, so
     the layers never sync and never repeat together.

     There is no core, no center object, no radial front.
     The old pulse survives only as a TIDE: two detuned
     sines swell the flow speed and brightness globally,
     like weather, never a shape. Currents split around
     three invisible obstacles that drift on their own
     detuned cycles. Brightness concentrates where the
     warp converges; white appears only at the tightest
     convergence crests.

     Timing for weight (Premium archetype, 0%
     exaggeration, no squash/stretch): everything is
     heavy. Pointer position, velocity, wake, pool, and
     scroll fade are all exponential smoothers — sine-
     class ease-in-out, never linear. The hand STIRS:
     moving drags a wake (follow-through: a lagged ghost
     of the hand keeps displacing the liquid after the
     hand has moved on, overshoots a breath, and is
     absorbed over ~1.5s); holding still lets a pool of
     light gather slowly through the current's own
     pattern; a tap drops energy in — a ripple that
     expands ease-out, distorts the flow, and is carried
     downstream as it dies. Entrances ease out, exits
     ease in. On scroll the whole volume dims and slows
     as you leave it behind.
  ===================================================== */
  var canvas = document.getElementById("liquid");
  var heroEl = document.querySelector(".hero");
  var gl = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false })
      || canvas.getContext("experimental-webgl", { antialias: false, alpha: false, depth: false, stencil: false });
  } catch (e) { gl = null; }

  if (!gl) {
    heroEl.classList.add("no-webgl");
  } else {
    var VERT = [
      "attribute vec2 a_pos;",
      "void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }"
    ].join("\n");

    var FRAG = [
      "precision highp float;",
      "uniform vec2 uRes;",
      "uniform float uFlow;",      // accumulated eased flow phase (never resets, never loops)",
      "uniform float uTime;",      // simulation seconds, for ripples",
      "uniform float uTide;",      // global brightness swell 0.8..1.2",
      "uniform float uFade;",      // scroll recession 0..1",
      "uniform vec2 uMouse;",      // hand, in flow coords",
      "uniform vec2 uVel;",        // smoothed hand velocity, flow coords / sec",
      "uniform float uOn;",        // hand presence, eased",
      "uniform vec2 uWake;",       // lagged follow-through ghost of the hand",
      "uniform float uWakeStr;",   // wake strength, absorbed slowly",
      "uniform float uPool;",      // gathered pool, builds / drains slowly",
      "uniform vec4 uRipples[6];", // xy: drop point (flow coords), z: birth time, w: live",
      "",
      "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }",
      "float noise(vec2 p){",
      "  vec2 i = floor(p); vec2 f = fract(p);",
      "  vec2 u = f * f * (3.0 - 2.0 * f);", // smoothstep interpolation: sine-class ease, never linear",
      "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),",
      "             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);",
      "}",
      "float fbm(vec2 p){",
      "  float v = 0.0; float a = 0.5;",
      "  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);",
      "  for (int i = 0; i < 5; i++){ v += a * noise(p); p = m * p; a *= 0.5; }",
      "  return v;",
      "}",
      "mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }",
      "",
      "void main(){",
      "  vec2 uv = gl_FragCoord.xy / uRes;",
      "  float aspect = uRes.x / max(uRes.y, 1.0);",
      "  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.6;",
      "  float t = uFlow;",
      "",
      "  // The whole domain slowly veers: current direction changes",
      "  // gradually on two detuned sines, never snapping, never cycling in step.",
      "  float veer = 0.38 * sin(t * 0.21) + 0.22 * sin(t * 0.083 + 2.0);",
      "  vec2 sp = rot(veer) * p;",
      "",
      "  // Invisible obstacles: three slow drifters the current bends around.",
      "  // The diversion is built from the raw offset vector, never a normalized",
      "  // direction: displacement is offset * gaussian, so its magnitude is ZERO",
      "  // at the center, swells to a soft maximum on a wide ring, and falls off",
      "  // well outside it. No singularity, no focal point, no radiating folds.",
      "  // A tangential component (each obstacle with its own handedness and",
      "  // strength) curves the flow AROUND the drifter instead of pushing it",
      "  // straight out, so nothing in the bend is radially symmetric.",
      "  vec2 ob1 = vec2(-0.85 + 0.55 * sin(t * 0.11 + 0.7),  0.30 * sin(t * 0.073 + 1.9));",
      "  vec2 ob2 = vec2( 0.95 + 0.45 * sin(t * 0.089 + 3.4), -0.35 + 0.30 * cos(t * 0.061));",
      "  vec2 ob3 = vec2( 0.05 + 0.70 * cos(t * 0.052 + 5.1),  0.62 + 0.22 * sin(t * 0.131 + 0.3));",
      "  vec2 d1 = sp - ob1; sp += (d1 * 1.15 + vec2(-d1.y, d1.x) * 0.85) * exp(-dot(d1, d1) / 0.55);",
      "  vec2 d2 = sp - ob2; sp += (d2 * 1.05 + vec2(d2.y, -d2.x) * 0.70) * exp(-dot(d2, d2) / 0.46);",
      "  vec2 d3 = sp - ob3; sp += (d3 * 0.95 + vec2(-d3.y, d3.x) * 1.05) * exp(-dot(d3, d3) / 0.40);",
      "",
      "  // The hand stirs. Drag: the sampling point is pulled against the",
      "  // hand's velocity near the hand, so the pattern smears along the stroke.",
      "  float rippleGlow = 0.0;",
      "  if (uOn > 0.003) {",
      "    vec2 dm = sp - uMouse;",
      "    float fall = exp(-dot(dm, dm) / 0.16) * uOn;",
      "    sp -= uVel * fall * 0.20;",
      "    sp += vec2(-dm.y, dm.x) * fall * uWakeStr * 0.10;", // curl of the stroke",
      "    // Follow-through ghost: trails the hand at ~40% amplitude, still",
      "    // displacing liquid after the hand itself has moved on.",
      "    vec2 dw = sp - uWake;",
      "    float fallW = exp(-dot(dw, dw) / 0.22) * uWakeStr;",
      "    sp -= uVel * fallW * 0.09;",
      "    sp += vec2(-dw.y, dw.x) * fallW * 0.06;",
      "    // Pool: the domain is drawn gently toward a still hand, so light",
      "    // gathers THROUGH the current's own folds, not as a pasted glow.",
      "    float fallP = exp(-dot(dm, dm) / 0.55) * uOn * uPool;",
      "    sp -= dm * fallP * 0.16;",
      "  }",
      "",
      "  // Tap ripples: expand ease-out (sine), displace the domain as they",
      "  // pass, and drift downstream with the current while they die.",
      "  for (int i = 0; i < 6; i++) {",
      "    vec4 rp = uRipples[i];",
      "    if (rp.w > 0.5) {",
      "      float age = uTime - rp.z;",
      "      if (age > 0.0 && age < 5.0) {",
      "        vec2 c = rp.xy + vec2(age * 0.055, age * 0.021);", // carried away by the current",
      "        vec2 dr = sp - c;",
      "        float dist = length(dr);",
      "        float rad = 0.95 * sin(min(age / 2.9, 1.0) * 1.5707963);", // ease-out expansion",
      "        float q = (dist - rad) / 0.15;",
      "        float ring = exp(-q * q);",
      "        float fade = 1.0 - age / 5.0; fade = fade * fade * (3.0 - 2.0 * fade);",
      "        sp += dr * ring * 0.11 * fade;", // raw offset, not normalized: displacement vanishes at the drop point, no radial pinch",
      "        rippleGlow += ring * fade;",
      "      }",
      "    }",
      "  }",
      "",
      "  // Domain warp, three deep: warp of a warp of a warp. Each level",
      "  // advects at its own rate — overlapping action, layers never in step.",
      "  vec2 qq = vec2(",
      "    fbm(sp + vec2(0.0, 0.0) + vec2(t * 0.100, t * 0.061)),",
      "    fbm(sp + vec2(5.2, 1.3) + vec2(-t * 0.083, t * 0.097)));",
      "  vec2 rr = vec2(",
      "    fbm(sp + 2.8 * qq + vec2(1.7, 9.2) + vec2(t * 0.061 + 0.11, -t * 0.047)),",
      "    fbm(sp + 2.8 * qq + vec2(8.3, 2.8) + vec2(-t * 0.052, t * 0.068 + 0.14)));",
      "  float f = fbm(sp + 3.2 * rr + vec2(t * 0.034, -t * 0.023));",
      "",
      "  // Secondary action: a faint shimmer riding the current at ~40%",
      "  // amplitude, phase-offset (+3.1), on a different rate and easing path.",
      "  float shimmer = fbm(sp * 2.3 - rr * 1.4 + vec2(-t * 0.13 + 3.1, t * 0.089 + 1.2));",
      "",
      "  // Convergence: where the warp folds tight, light piles up.",
      "  float conv = pow(clamp(1.0 - abs(f - 0.50) * 1.7, 0.0, 1.0), 3.0);",
      "  float crest = pow(clamp(1.0 - abs(f - 0.52) * 4.6, 0.0, 1.0), 8.0);",
      "",
      "  // Color ramp: deep crimson -> bright red -> hot magenta-red -> deep",
      "  // crimson, by warp depth (Adam, 2026-12-16: the nebula-planet reds).",
      "  // Each stop is the red family's hue scaled to the luminance of the",
      "  // blue stop it replaces, so the field's value structure — what makes",
      "  // it read as liquid — is unchanged; only the hue moved.",
      "  vec3 ramp = mix(vec3(0.48, 0.10, 0.17), vec3(1.63, 0.29, 0.48), clamp(f * 1.6 - 0.25, 0.0, 1.0));",
      "  ramp = mix(ramp, vec3(0.81, 0.32, 0.38), clamp(length(qq) * 0.85 - 0.25, 0.0, 1.0));",
      "  ramp = mix(ramp, vec3(0.58, 0.12, 0.20), clamp(length(rr) * 0.55 - 0.30, 0.0, 1.0) * 0.7);",
      "",
      "  float body = smoothstep(0.16, 0.88, f) * 0.34;",
      "  float stream = pow(clamp(1.0 - abs(f - 0.58) * 2.1, 0.0, 1.0), 2.0) * 0.85;",
      "  float inten = body + stream * (0.45 + 0.75 * conv);",
      "  inten += (shimmer - 0.5) * 0.38 * stream;", // secondary shimmer, subordinate",
      "  inten += rippleGlow * 0.45 * (0.3 + stream);",
      "",
      "  // Pool light: amplifies the local current where the hand rests.",
      "  float poolGlow = 0.0;",
      "  if (uOn > 0.003) {",
      "    vec2 dm2 = p - uMouse;",
      "    poolGlow = exp(-dot(dm2, dm2) / 0.55) * uOn * uPool;",
      "    inten *= 1.0 + poolGlow * 1.1;",
      "  }",
      "",
      "  vec3 col = vec3(0.039, 0.039, 0.039);", // site black #0A0A0A",
      "  col += ramp * inten * 1.25;",
      "  col += vec3(0.98, 0.53, 0.58) * poolGlow * stream * 0.35;", // hot pink, the ramp highlight
      "  col += vec3(1.55, 0.84, 0.92) * crest * conv * 0.85;", // hot pink at the tightest crests, white's luminance",
      "",
      "  // Soft edge falloff so the volume breathes against the black.",
      "  col *= 1.0 - 0.38 * smoothstep(0.85, 2.0, length(p * vec2(0.72, 1.0)));",
      "  col = col / (1.0 + col * 0.30);", // gentle filmic roll-off, no blow-out strobing",
      "  col *= uTide * uFade;",
      "  col = mix(vec3(0.039, 0.039, 0.039), col, uFade * 0.92 + 0.08);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (window.console) console.error("Liquid shader:", gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    var prog = null;
    if (vs && fs) {
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) prog = null;
    }

    if (!prog) {
      heroEl.classList.add("no-webgl");
    } else {
      gl.useProgram(prog);
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var posLoc = gl.getAttribLocation(prog, "a_pos");
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      var U = {};
      ["uRes", "uFlow", "uTime", "uTide", "uFade", "uMouse", "uVel", "uOn", "uWake", "uWakeStr", "uPool"]
        .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
      var rippleLocs = [];
      for (var ri = 0; ri < 6; ri++) rippleLocs.push(gl.getUniformLocation(prog, "uRipples[" + ri + "]"));

      var W = 0, H = 0;
      var SCALE = 2.6;
      function toFlowX(px) { return (px / (W || 1) - 0.5) * (W / Math.max(H, 1)) * SCALE; }
      function toFlowY(py) { return (0.5 - py / (H || 1)) * SCALE; }

      var simT = 0, flowT = 0, lastTs = -1;
      var heroVisible = true;
      var ptr = { tx: 0, ty: 0, x: 0, y: 0, seen: false, active: false };
      var vel = { x: 0, y: 0 };
      var wake = { x: 0, y: 0, str: 0 };
      var presence = 0, pool = 0;
      var scrollFade = 1;
      var ripples = [];
      for (var rj = 0; rj < 6; rj++) ripples.push({ x: 0, y: 0, t0: -100, live: 0 });
      var rippleIdx = 0;

      function resize() {
        var r = heroEl.getBoundingClientRect();
        W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
        var rs = Math.min(window.devicePixelRatio || 1, 1.25) * 0.72; // soft liquid upscales cleanly; keeps 60fps",
        canvas.width = Math.max(2, Math.floor(W * rs));
        canvas.height = Math.max(2, Math.floor(H * rs));
        gl.viewport(0, 0, canvas.width, canvas.height);
      }

      heroEl.addEventListener("pointermove", function (e) {
        var r = canvas.getBoundingClientRect();
        ptr.tx = e.clientX - r.left; ptr.ty = e.clientY - r.top;
        if (!ptr.seen) { ptr.x = ptr.tx; ptr.y = ptr.ty; wake.x = ptr.tx; wake.y = ptr.ty; ptr.seen = true; }
        ptr.active = true;
      });
      heroEl.addEventListener("pointerleave", function () { ptr.active = false; });
      heroEl.addEventListener("pointerdown", function (e) {
        var r = canvas.getBoundingClientRect();
        var x = e.clientX - r.left, y = e.clientY - r.top;
        ptr.tx = x; ptr.ty = y; ptr.active = true;
        if (!ptr.seen) { ptr.x = x; ptr.y = y; wake.x = x; wake.y = y; ptr.seen = true; }
        var rp = ripples[rippleIdx]; rippleIdx = (rippleIdx + 1) % 6;
        rp.x = toFlowX(x); rp.y = toFlowY(y); rp.t0 = simT; rp.live = 1;
      });

      new IntersectionObserver(function (en) { heroVisible = en[0].isIntersecting; }, { threshold: 0.02 }).observe(heroEl);

      function frame(now) {
        requestAnimationFrame(frame);
        var dt = lastTs < 0 ? 0.016 : Math.min((now - lastTs) / 1000, 0.05);
        lastTs = now;
        if (!heroVisible || dt <= 0) return;
        var speedScale = reduceMotion ? 0.3 : 1;
        simT += dt * speedScale;

        /* Tide: two detuned sines — the pulse as weather, not a front. */
        var tide01 = 0.5 + 0.30 * Math.sin(simT * 0.52) + 0.20 * Math.sin(simT * 0.31 + 1.7);
        tide01 = tide01 < 0 ? 0 : tide01 > 1 ? 1 : tide01;
        flowT += dt * speedScale * (0.45 + 0.60 * tide01);
        var tideGain = 0.84 + 0.34 * tide01;

        /* Hand: heavy exponential smoothing (sine-class ease-in-out).
           Position settles over ~500ms; velocity is the smoothed
           derivative; the wake ghost lags further (~800ms class) and
           its strength absorbs over ~1.5s after the stroke ends. */
        var kPos = 1 - Math.exp(-dt * 3.4);
        var prevX = ptr.x, prevY = ptr.y;
        ptr.x += (ptr.tx - ptr.x) * kPos;
        ptr.y += (ptr.ty - ptr.y) * kPos;
        var kVel = 1 - Math.exp(-dt * 2.3);
        vel.x += ((ptr.x - prevX) / dt - vel.x) * kVel;
        vel.y += ((ptr.y - prevY) / dt - vel.y) * kVel;
        var kWake = 1 - Math.exp(-dt * 1.7);
        wake.x += (ptr.x - wake.x) * kWake;
        wake.y += (ptr.y - wake.y) * kWake;
        var speedPx = Math.sqrt(vel.x * vel.x + vel.y * vel.y);
        var wakeTarget = ptr.active ? Math.min(speedPx / 320, 1) : 0;
        wake.str += (wakeTarget - wake.str) * (1 - Math.exp(-dt * (wakeTarget > wake.str ? 1.9 : 0.75)));
        presence += ((ptr.active ? 1 : 0) - presence) * (1 - Math.exp(-dt * (ptr.active ? 3.2 : 1.5)));

        /* Pool: gathers only under a near-still hand, over ~2s;
           drains slowly when the hand moves off or leaves. */
        if (ptr.active && speedPx < 42) pool += (1 - pool) * (1 - Math.exp(-dt * 0.85));
        else pool *= Math.exp(-dt * 0.65);

        /* Scroll recession: the volume dims as you descend past it. */
        var sTarget = 1 - Math.min(Math.max(window.scrollY / (H * 0.95 || 1), 0), 1);
        scrollFade += (sTarget - scrollFade) * (1 - Math.exp(-dt * 3.0));
        var fade = 0.16 + 0.84 * scrollFade;

        /* Velocity into flow coords, clamped so a flick can't tear the liquid. */
        var aspect = W / Math.max(H, 1);
        var vx = vel.x / Math.max(W, 1) * aspect * SCALE;
        var vy = -vel.y / Math.max(H, 1) * SCALE;
        var vLen = Math.sqrt(vx * vx + vy * vy), vMax = 1.6;
        if (vLen > vMax) { vx *= vMax / vLen; vy *= vMax / vLen; }

        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform1f(U.uFlow, flowT);
        gl.uniform1f(U.uTime, simT);
        gl.uniform1f(U.uTide, tideGain);
        gl.uniform1f(U.uFade, fade);
        gl.uniform2f(U.uMouse, toFlowX(ptr.x), toFlowY(ptr.y));
        gl.uniform2f(U.uVel, vx, vy);
        gl.uniform1f(U.uOn, presence);
        gl.uniform2f(U.uWake, toFlowX(wake.x), toFlowY(wake.y));
        gl.uniform1f(U.uWakeStr, wake.str);
        gl.uniform1f(U.uPool, pool);
        for (var k = 0; k < 6; k++) {
          var r2 = ripples[k];
          if (r2.live && simT - r2.t0 > 5.2) r2.live = 0;
          gl.uniform4f(rippleLocs[k], r2.x, r2.y, r2.t0, r2.live);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      resize();
      requestAnimationFrame(frame);
      var rzTimer3;
      window.addEventListener("resize", function () {
        clearTimeout(rzTimer3);
        rzTimer3 = setTimeout(resize, 180);
      });
    }
  }

})();
"""
LIQUID_HEAD = ('<style>\n' + read_page("_volume/preview.css") + '</style>\n'
               '<script defer src="liquid-hero.js?v=2"></script>\n')
LIQUID_TAG = """<script>
document.addEventListener("DOMContentLoaded", function () {
  if (!document.getElementById("fullscreen").hidden) return;
""" + LIQUID_JS_FILE + """});
</script>"""


# ---------- Hero glass (2026-12-16) ----------
# The research prototype's liquid-glass engine, integrated: the
# hero buttons wear the glass, and its pane-wide heightfield is
# the hero's one shared water system (the liquid engine samples
# its export to refract the wireframe orbit in-scene).
HERO_GLASS_JS_FILE = r"""
(function () {
  "use strict";
  /* ============================================================
     HERO GLASS — the research prototype's engine, integrated.
     Transplanted from glass-shader-research/prototype (Stage 3,
     tuned build): SDF pill normals + ping-pong heightfield ->
     ONE normal field drives refraction, env-reflection highlights
     and the liquid behavior. Two adaptations for the hero:
       1. The backdrop feed is the hero's own liquid canvas (live),
          uploaded per frame — Stage 2 Route 2 with a moving feed.
       2. The heightfield covers the whole hero pane: a disturbance
          anywhere in the pane travels through the buttons' refraction.
          (Its export canvas is published as window.__heroWater. The
          wireframe orbit is the dry etched SVG by Adam's ruling,
          2026-12-16 — the water drives the buttons only.)
     Fallbacks (Stage 2 ladder): sim float fail -> RGBA8 sim;
     sim fail -> glass with analytic normals over the same live
     backdrop; WebGL2 / compile fail or reduced motion -> the
     engine never starts and the flat CSS pills + SVG orbit,
     which are the page's default state, simply remain.
     ============================================================ */
  var heroEl = document.querySelector(".hero");
  var glassCv = document.getElementById("hero-glass");
  var liquidCv = document.getElementById("liquid");
  var linksEl = heroEl ? heroEl.querySelector(".hero-links") : null;
  var pills = linksEl ? Array.prototype.slice.call(linksEl.querySelectorAll(".pill")) : [];
  var verdict = { ok: false, sim: "none", water: false, logs: [] };
  window.__heroGlass = verdict;
  window.__heroWater = { canvas: null, ready: false };
  if (!heroEl || !glassCv || !liquidCv || !linksEl || pills.length === 0) return;
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (REDUCED) { verdict.logs.push("prefers-reduced-motion: engine off, flat pills + SVG orbit"); return; }

  // ---------- constants (prototype tune, pane-adapted where noted) ----------
  var BTN_N = pills.length;
  var MARGIN = 46;                 // glass canvas margin around the links row
  var BAND_BASE = 30;              // refraction band cap, CSS px (K2.1)
  var THICK = 16;                  // implied glass thickness, px
  var SIM_MAX = 288;               // sim cells on the long side
  var SIM_DT = 1000 / 120;         // pane sim runs 120 steps/s (see tuning note)
  // Pane tuning of the prototype's goo (c2 0.30 / damping 0.988 /
  // visc 0.015 at 60 steps/s): the pane field is ~4.5px cells, not
  // 1.5px, so waves need more speed to cross the pane inside their
  // decay life, and the per-step constants are re-based to 120
  // steps/s for the same per-second decay (0.994^120 ~= 0.988^60).
  var GOO_C2 = 0.42, GOO_DAMP = 0.994, GOO_VISC = 0.0075;
  var STAMP_RAD = 30;              // pane CSS px (prototype: 22 on a button canvas)
  var DPR_CAP = 2;

  function log(m) { verdict.logs.push(m); if (window.console && console.info) console.info("[hero-glass] " + m); }

  // ---------- shared quad VS ----------
  var VS = "#version 300 es\n" +
    "layout(location=0) in vec2 aPos;\n" +
    "out vec2 vUv;\n" +
    "void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos, 0.0, 1.0); }\n";

  // ---------- sim FS (transplanted verbatim from the prototype) ----------
  var SIM_FS = "#version 300 es\n" +
    "precision highp float;\n" +
    "uniform highp sampler2D uState;\n" +
    "uniform vec2 uTexel;\n" +
    "uniform float uDamping;\n" +
    "uniform float uC2;\n" +
    "uniform float uVisc;\n" +
    "uniform vec4 uSeg[4];\n" +
    "uniform vec3 uSegDat[4];\n" +
    "uniform int uSegCount;\n" +
    "in vec2 vUv;\n" +
    "out vec4 oState;\n" +
    "float decH(vec4 t){\n" +
    "#ifdef SIM8\n" +
    "  return t.r*2.0-1.0;\n" +
    "#else\n" +
    "  return t.r;\n" +
    "#endif\n" +
    "}\n" +
    "float decP(vec4 t){\n" +
    "#ifdef SIM8\n" +
    "  return t.g*2.0-1.0;\n" +
    "#else\n" +
    "  return t.g;\n" +
    "#endif\n" +
    "}\n" +
    "float H(vec2 uv){ return decH(texture(uState, uv)); }\n" +
    "void main(){\n" +
    "  vec4 c = texture(uState, vUv);\n" +
    "  float cur = decH(c);\n" +
    "  float prev = decP(c);\n" +
    "  float l = H(vUv - vec2(uTexel.x, 0.0));\n" +
    "  float r = H(vUv + vec2(uTexel.x, 0.0));\n" +
    "  float b = H(vUv - vec2(0.0, uTexel.y));\n" +
    "  float t = H(vUv + vec2(0.0, uTexel.y));\n" +
    "  float lap = (l + r + b + t) - 4.0 * cur;\n" +
    "  float next = 2.0 * cur - prev + uC2 * lap;\n" +
    "  next = mix(next, (l + r + b + t) * 0.25, uVisc);\n" +
    "  next *= uDamping;\n" +
    "  for (int i = 0; i < 4; i++) {\n" +
    "    if (i >= uSegCount) break;\n" +
    "    vec2 p0 = uSeg[i].xy;\n" +
    "    vec2 p1 = uSeg[i].zw;\n" +
    "    float strength = uSegDat[i].x;\n" +
    "    float rad = uSegDat[i].y;\n" +
    "    float aspect = uSegDat[i].z;\n" +
    "    vec2 pa = (vUv - p0) * vec2(aspect, 1.0);\n" +
    "    vec2 ba = (p1 - p0) * vec2(aspect, 1.0);\n" +
    "    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);\n" +
    "    float dist = length(pa - ba * h);\n" +
    "    next += strength * exp(-(dist * dist) / (rad * rad));\n" +
    "  }\n" +
    "  next = clamp(next, -1.5, 1.5);\n" +
    "#ifdef SIM8\n" +
    "  oState = vec4(next*0.5+0.5, cur*0.5+0.5, 0.0, 1.0);\n" +
    "#else\n" +
    "  oState = vec4(next, cur, 0.0, 1.0);\n" +
    "#endif\n" +
    "}\n";

  var EXPORT_FS = "#version 300 es\n" +
    "precision highp float;\n" +
    "uniform highp sampler2D uState;\n" +
    "in vec2 vUv;\n" +
    "out vec4 oColor;\n" +
    "void main(){\n" +
    "#ifdef SIM8\n" +
    "  float h = texture(uState, vUv).r * 2.0 - 1.0;\n" +
    "#else\n" +
    "  float h = texture(uState, vUv).r;\n" +
    "#endif\n" +
    "  float e = clamp(h * 0.5 + 0.5, 0.0, 1.0);\n" +
    "  oColor = vec4(e, e, e, 1.0);\n" +
    "}\n";

  // ---------- display FS (prototype shader, pane/button-array adaptation) ----------
  var DISPLAY_FS = ("#version 300 es\n" +
    "precision highp float;\n" +
    "uniform highp sampler2D uBackdrop;\n" +
    "uniform highp sampler2D uWater;\n" +
    "uniform vec2 uCanvasCss;\n" +
    "uniform vec2 uCanvasPane;\n" +
    "uniform vec2 uPaneCss;\n" +
    "uniform vec2 uWaterTexel;\n" +
    "uniform vec2 uSimRes;\n" +
    "uniform float uRippleAmp;\n" +
    "uniform vec2 uBtnC[__NB__];\n" +
    "uniform vec2 uBtnH[__NB__];\n" +
    "uniform float uBtnR[__NB__];\n" +
    "uniform float uBtnBand[__NB__];\n" +
    "uniform vec3 uBtnTint[__NB__];\n" +
    "uniform float uBtnFill[__NB__];\n" +
    "uniform float uBtnEdge[__NB__];\n" +
    "uniform vec2 uBtnKey[__NB__];\n" +
    "uniform float uBtnLift[__NB__];\n" +
    "in vec2 vUv;\n" +
    "out vec4 oColor;\n" +
    "float sdRoundBox(vec2 p, vec2 b, float r){\n" +
    "  vec2 q = abs(p) - b + r;\n" +
    "  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;\n" +
    "}\n" +
    "vec3 backdropAt(vec2 paneDom, float lod){\n" +
    "  vec2 uv = vec2(paneDom.x / uPaneCss.x, 1.0 - paneDom.y / uPaneCss.y);\n" +
    "  return textureLod(uBackdrop, uv, lod).rgb;\n" +
    "}\n" +
    "float waterH(vec2 puvUp){ return texture(uWater, puvUp).r * 2.0 - 1.0; }\n" +
    // procedural environment — transplanted from the prototype
    // (dark room, tall key softbox, warm counter at 1/3, ceiling),
    // with the key source's direction passed per button (keyOff).
    "vec3 envStrip(vec3 d, vec3 Rax, vec3 Uax, float wA, float wB, vec3 tint, float amp){\n" +
    "  float a = dot(d, Rax);\n" +
    "  float b = dot(d, Uax);\n" +
    "  return tint * (amp * exp(-(a * a) / (wA * wA)) * exp(-(b * b) / (wB * wB)));\n" +
    "}\n" +
    "vec3 envMapAt(vec3 d, float blur, vec2 keyOff){\n" +
    "  vec3 col = vec3(0.0045, 0.005, 0.006);\n" +
    "  col += vec3(0.007, 0.0065, 0.006) * smoothstep(0.15, -0.65, d.y);\n" +
    "  col += vec3(0.006, 0.0065, 0.008) * smoothstep(-0.2, 0.9, d.y);\n" +
    "  float bw = 1.0 + blur * 3.5;\n" +
    "  vec3 C1 = normalize(vec3(-0.40 + keyOff.x, 0.72 + keyOff.y, 0.55));\n" +
    "  vec3 R1 = normalize(cross(vec3(0.0, 1.0, 0.0), C1));\n" +
    "  vec3 U1 = cross(C1, R1);\n" +
    "  col += envStrip(d, R1, U1, 0.30 * bw, 0.50 * bw, vec3(0.94, 0.97, 1.05), 7.0 / bw);\n" +
    "  vec3 C2 = normalize(vec3(0.45, -0.55, 0.62));\n" +
    "  vec3 R2 = normalize(cross(vec3(0.0, 1.0, 0.0), C2));\n" +
    "  vec3 U2 = cross(C2, R2);\n" +
    "  col += envStrip(d, R2, U2, 0.30 * bw, 0.26 * bw, vec3(1.05, 0.86, 0.62), 5.33 / bw);\n" +
    "  vec3 C3 = normalize(vec3(0.10, 0.95, 0.25));\n" +
    "  vec3 R3 = normalize(cross(vec3(0.0, 1.0, 0.0), C3));\n" +
    "  vec3 U3 = cross(C3, R3);\n" +
    "  col += envStrip(d, R3, U3, 0.75 * bw, 0.75 * bw, vec3(0.95, 0.97, 1.0), 1.3 / bw);\n" +
    "  return col;\n" +
    "}\n" +
    "void main(){\n" +
    "  vec2 pC = vUv * uCanvasCss;\n" +
    "  vec2 paneDom = uCanvasPane + vec2(pC.x, uCanvasCss.y - pC.y);\n" +
    "  float bestD = 1e5;\n" +
    "  vec2 bC = vec2(0.0); vec2 bH = vec2(1.0); float bR = 1.0; float bBand = 24.0;\n" +
    "  vec3 bTint = vec3(1.0); float bFill = 0.0; float bEdge = 0.0; float bLift = 0.0; vec2 bKey = vec2(0.0);\n" +
    "  for (int i = 0; i < __NB__; i++) {\n" +
    "    float d = sdRoundBox(pC - uBtnC[i], uBtnH[i], uBtnR[i]);\n" +
    "    if (d < bestD) { bestD = d; bC = uBtnC[i]; bH = uBtnH[i]; bR = uBtnR[i]; bBand = uBtnBand[i]; bTint = uBtnTint[i]; bFill = uBtnFill[i]; bEdge = uBtnEdge[i]; bLift = uBtnLift[i]; bKey = uBtnKey[i]; }\n" +
    "  }\n" +
    "  float d = bestD;\n" +
    "  if (d > 1.0) discard;\n" +
    "  vec2 p = pC - bC;\n" +
    "  float e = 0.75;\n" +
    "  float dx = sdRoundBox(p + vec2(e, 0.0), bH, bR) - sdRoundBox(p - vec2(e, 0.0), bH, bR);\n" +
    "  float dy = sdRoundBox(p + vec2(0.0, e), bH, bR) - sdRoundBox(p - vec2(0.0, e), bH, bR);\n" +
    "  vec2 gD = vec2(dx, dy) / (2.0 * e);\n" +
    "  float u = clamp(-d / bBand, 0.0, 1.0);\n" +
    "  float dprof = 4.0 * pow(1.0 - u, 3.0) / bBand;\n" +
    "  vec2 gradZ = -gD * dprof;\n" +
    "  if (uRippleAmp > 0.0) {\n" +
    "    vec2 puv = vec2(paneDom.x / uPaneCss.x, 1.0 - paneDom.y / uPaneCss.y);\n" +
    "    float hL = waterH(puv - vec2(uWaterTexel.x, 0.0));\n" +
    "    float hR = waterH(puv + vec2(uWaterTexel.x, 0.0));\n" +
    "    float hB = waterH(puv - vec2(0.0, uWaterTexel.y));\n" +
    "    float hT = waterH(puv + vec2(0.0, uWaterTexel.y));\n" +
    "    vec2 cellPx = uPaneCss / uSimRes;\n" +
    "    vec2 slope = vec2(hR - hL, hT - hB) / (2.0 * cellPx);\n" +
    "    if (length(slope) < 0.004) slope = vec2(0.0);\n" +
    "    gradZ += slope * uRippleAmp;\n" +
    "  }\n" +
    "  vec3 n = normalize(vec3(-gradZ * 16.0, 1.0));\n" +
    "  vec3 V = vec3(0.0, 0.0, 1.0);\n" +
    "  vec3 I = vec3(0.0, 0.0, -1.0);\n" +
    "  vec3 rr = refract(I, n, 1.0 / 1.5);\n" +
    "  vec2 disp = (rr.z != 0.0) ? (rr.xy / -rr.z) * 16.0 : vec2(0.0);\n" +
    "  vec2 dispDom = vec2(disp.x, -disp.y);\n" +
    "  float lod = 0.10 * u * u;\n" +
    "  vec3 refr;\n" +
    "  refr.r = backdropAt(paneDom + dispDom * 1.018, lod).r;\n" +
    "  refr.g = backdropAt(paneDom + dispDom, lod).g;\n" +
    "  refr.b = backdropAt(paneDom + dispDom * 0.982, lod).b;\n" +
    // the button's CSS tint, carried as the surface's own color:
    // a veil of the tint color at the fill's alpha, interior-weighted.
    // v146 crisp pass (Adam: "reflections are still too milky"): the
    // milk lived in three washes over the sharp terms — this veil
    // (halved), the blurred env twin in envRef below (0.34 -> 0.08),
    // and the fresnel base (0.055 -> 0.032); backdrop LOD 0.35 -> 0.10.
    "  refr = mix(refr, bTint, bFill * (0.18 + 0.22 * (1.0 - pow(1.0 - u, 4.0))));\n" +
    "  refr *= 1.0 - 0.26 * (1.0 - pow(1.0 - u, 4.0));\n" +
    "  vec3 col = refr;\n" +
    "  float fres = 0.032 + 0.968 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);\n" +
    "  vec3 R = reflect(-V, n);\n" +
    "  vec3 envRef = envMapAt(R, 0.0, bKey) + envMapAt(R, 1.0, bKey) * 0.08;\n" +
    "  col += fres * envRef * 1.55;\n" +
    "  float edgeT = clamp(1.0 + d / 2.5, 0.0, 1.0);\n" +
    "  float rimSlope = (4.0 / bBand) * 16.0;\n" +
    "  vec3 nRim = normalize(vec3(gD * rimSlope, 1.0));\n" +
    "  vec3 rimEnv = envMapAt(reflect(-V, nRim), 0.0, bKey);\n" +
    "  float rimLum = dot(rimEnv, vec3(0.3333));\n" +
    "  float edge = edgeT * (0.07 + clamp(rimLum * 0.65, 0.0, 1.05));\n" +
    // rim strength follows the button's CSS border alpha (its outline)
    "  col += edge * (0.14 + 0.88 * bEdge) * vec3(0.95, 0.97, 1.0);\n" +
    "  col += edgeT * bEdge * 0.10 * bTint;\n" +
    "  col += bLift;\n" +
    "  float aa = clamp(0.5 - d / 1.5, 0.0, 1.0);\n" +
    "  oColor = vec4(col * aa, aa);\n" +
    "}\n").replace(/__NB__/g, String(BTN_N));

  // ---------- GL helpers ----------
  function sh(ctx, type, src, name) {
    var s = ctx.createShader(type);
    ctx.shaderSource(s, src);
    ctx.compileShader(s);
    var ok = ctx.getShaderParameter(s, ctx.COMPILE_STATUS);
    var lg = (ctx.getShaderInfoLog(s) || "").trim();
    log(name + ": " + (ok ? "COMPILE OK" : "COMPILE FAIL") + (lg ? " — " + lg : ""));
    if (!ok) { ctx.deleteShader(s); return null; }
    return s;
  }
  function prog(ctx, fsSrc, name) {
    var vs = sh(ctx, ctx.VERTEX_SHADER, VS, name + " VS");
    var fs = sh(ctx, ctx.FRAGMENT_SHADER, fsSrc, name + " FS");
    if (!vs || !fs) return null;
    var p = ctx.createProgram();
    ctx.attachShader(p, vs); ctx.attachShader(p, fs);
    ctx.linkProgram(p);
    var ok = ctx.getProgramParameter(p, ctx.LINK_STATUS);
    var lg = (ctx.getProgramInfoLog(p) || "").trim();
    log(name + ": " + (ok ? "LINK OK" : "LINK FAIL") + (lg ? " — " + lg : ""));
    return ok ? p : null;
  }
  function quad(ctx) {
    var b = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, b);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    return b;
  }
  function bindQuad(ctx, b) {
    ctx.bindBuffer(ctx.ARRAY_BUFFER, b);
    ctx.enableVertexAttribArray(0);
    ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);
  }

  // ---------- the shared water (heightfield over the whole pane) ----------
  var waterCv = document.createElement("canvas");
  var wg = null;
  try { wg = waterCv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true }); }
  catch (e) { wg = null; }
  var water = { ok: false, fmt: "none", progSim: null, progExp: null, quad: null,
                tex: [null, null], fbo: [null, null], cur: 0, w: 0, h: 0, sinceStamp: 1e9 };
  window.__heroWater.canvas = waterCv;

  function makeSimTarget(w, h, internalFormat, type) {
    var tex = wg.createTexture();
    wg.bindTexture(wg.TEXTURE_2D, tex);
    wg.texParameteri(wg.TEXTURE_2D, wg.TEXTURE_MIN_FILTER, wg.NEAREST);
    wg.texParameteri(wg.TEXTURE_2D, wg.TEXTURE_MAG_FILTER, wg.NEAREST);
    wg.texParameteri(wg.TEXTURE_2D, wg.TEXTURE_WRAP_S, wg.CLAMP_TO_EDGE);
    wg.texParameteri(wg.TEXTURE_2D, wg.TEXTURE_WRAP_T, wg.CLAMP_TO_EDGE);
    if (internalFormat === wg.RGBA8) {
      var data = new Uint8Array(w * h * 4);
      for (var i = 0; i < w * h; i++) { data[i * 4] = 128; data[i * 4 + 1] = 128; data[i * 4 + 3] = 255; }
      wg.texImage2D(wg.TEXTURE_2D, 0, wg.RGBA8, w, h, 0, wg.RGBA, wg.UNSIGNED_BYTE, data);
    } else {
      wg.texImage2D(wg.TEXTURE_2D, 0, internalFormat, w, h, 0, wg.RGBA, type, null);
    }
    var fbo = wg.createFramebuffer();
    wg.bindFramebuffer(wg.FRAMEBUFFER, fbo);
    wg.framebufferTexture2D(wg.FRAMEBUFFER, wg.COLOR_ATTACHMENT0, wg.TEXTURE_2D, tex, 0);
    if (internalFormat !== wg.RGBA8) { wg.clearColor(0, 0, 0, 1); wg.clear(wg.COLOR_BUFFER_BIT); }
    var status = wg.checkFramebufferStatus(wg.FRAMEBUFFER);
    wg.bindFramebuffer(wg.FRAMEBUFFER, null);
    wg.bindTexture(wg.TEXTURE_2D, null);
    return status === wg.FRAMEBUFFER_COMPLETE ? { tex: tex, fbo: fbo } : null;
  }

  function initWater() {
    if (!wg) { log("water: WebGL2 unavailable"); return; }
    water.quad = quad(wg);
    var extHalf = wg.getExtension("EXT_color_buffer_half_float");
    var extFloat = wg.getExtension("EXT_color_buffer_float");
    var fmt = null;
    if (extHalf || extFloat) fmt = "RGBA16F";
    // targets are (re)created by sizeWater()
    var defines = "";
    water.progSim = null; water.progExp = null;
    // probe with a 4x4 target to choose the format before real sizing
    var probe = fmt ? makeSimTarget(4, 4, wg.RGBA16F, wg.HALF_FLOAT) : null;
    if (probe) { water.fmt = "RGBA16F"; wg.deleteTexture(probe.tex); wg.deleteFramebuffer(probe.fbo); }
    else {
      var p8 = makeSimTarget(4, 4, wg.RGBA8, wg.UNSIGNED_BYTE);
      if (p8) { water.fmt = "RGBA8"; defines = "#define SIM8\n"; wg.deleteTexture(p8.tex); wg.deleteFramebuffer(p8.fbo); }
      else { log("water: no renderable sim format"); return; }
    }
    var simFs = SIM_FS.replace("#version 300 es\n", "#version 300 es\n" + defines);
    var expFs = EXPORT_FS.replace("#version 300 es\n", "#version 300 es\n" + defines);
    water.progSim = prog(wg, simFs, "water sim");
    water.progExp = prog(wg, expFs, "water export");
    if (!water.progSim || !water.progExp) { log("water: program failed"); return; }
    water.ok = true;
    verdict.sim = water.fmt;
    log("water: sim live, " + water.fmt);
  }

  function sizeWater(w, h) {
    if (!water.ok || (water.w === w && water.h === h)) return;
    for (var i = 0; i < 2; i++) {
      if (water.tex[i]) { wg.deleteTexture(water.tex[i]); wg.deleteFramebuffer(water.fbo[i]); }
    }
    var a = water.fmt === "RGBA16F" ? makeSimTarget(w, h, wg.RGBA16F, wg.HALF_FLOAT) : makeSimTarget(w, h, wg.RGBA8, wg.UNSIGNED_BYTE);
    var b = water.fmt === "RGBA16F" ? makeSimTarget(w, h, wg.RGBA16F, wg.HALF_FLOAT) : makeSimTarget(w, h, wg.RGBA8, wg.UNSIGNED_BYTE);
    if (!a || !b) { water.ok = false; log("water: target creation failed at " + w + "x" + h); return; }
    water.tex = [a.tex, b.tex]; water.fbo = [a.fbo, b.fbo]; water.cur = 0;
    water.w = w; water.h = h;
    waterCv.width = w; waterCv.height = h;
  }

  var stamps = [];
  var stampStrength = null;
  var lastPtr = null;
  function simStep() {
    var next = 1 - water.cur;
    wg.bindFramebuffer(wg.FRAMEBUFFER, water.fbo[next]);
    wg.viewport(0, 0, water.w, water.h);
    wg.useProgram(water.progSim);
    wg.activeTexture(wg.TEXTURE0);
    wg.bindTexture(wg.TEXTURE_2D, water.tex[water.cur]);
    wg.uniform1i(wg.getUniformLocation(water.progSim, "uState"), 0);
    wg.uniform2f(wg.getUniformLocation(water.progSim, "uTexel"), 1 / water.w, 1 / water.h);
    // calm assist (prototype): after ~2.5s stamp-free, deepen damping
    var damp = water.sinceStamp > 300 ? GOO_DAMP * 0.994 : GOO_DAMP;
    wg.uniform1f(wg.getUniformLocation(water.progSim, "uDamping"), damp);
    wg.uniform1f(wg.getUniformLocation(water.progSim, "uC2"), GOO_C2);
    wg.uniform1f(wg.getUniformLocation(water.progSim, "uVisc"), GOO_VISC);
    var segs = new Float32Array(16), dat = new Float32Array(12);
    var n = Math.min(stamps.length, 4);
    for (var i = 0; i < n; i++) {
      var s = stamps[i];
      segs.set([s.x0, s.y0, s.x1, s.y1], i * 4);
      dat.set([s.strength, STAMP_RAD / paneH, water.w / water.h], i * 3);
    }
    stamps.splice(0, n);
    wg.uniform4fv(wg.getUniformLocation(water.progSim, "uSeg"), segs);
    wg.uniform3fv(wg.getUniformLocation(water.progSim, "uSegDat"), dat);
    wg.uniform1i(wg.getUniformLocation(water.progSim, "uSegCount"), n);
    bindQuad(wg, water.quad);
    wg.drawArrays(wg.TRIANGLES, 0, 3);
    wg.bindFramebuffer(wg.FRAMEBUFFER, null);
    water.cur = next;
    water.sinceStamp++;
  }
  function exportWater() {
    wg.bindFramebuffer(wg.FRAMEBUFFER, null);
    wg.viewport(0, 0, water.w, water.h);
    wg.useProgram(water.progExp);
    wg.activeTexture(wg.TEXTURE0);
    wg.bindTexture(wg.TEXTURE_2D, water.tex[water.cur]);
    wg.uniform1i(wg.getUniformLocation(water.progExp, "uState"), 0);
    bindQuad(wg, water.quad);
    wg.drawArrays(wg.TRIANGLES, 0, 3);
  }

  // ---------- springs (transplanted from the prototype) ----------
  function makeSpring(omega, zeta, x0) { return { x: x0, v: 0, to: x0, omega: omega, zeta: zeta, acc: 0 }; }
  function stepSpring(s, dtMs) {
    s.acc += Math.min(dtMs, 64);
    var h = 1000 / 240, dt = h / 1000;
    var k = s.omega * s.omega, c = 2 * s.zeta * s.omega;
    while (s.acc >= h) {
      s.acc -= h;
      s.v += ((s.to - s.x) * k - s.v * c) * dt;
      s.x += s.v * dt;
    }
    if (Math.abs(s.to - s.x) < 0.0004 && Math.abs(s.v) < 0.004) { s.x = s.to; s.v = 0; return false; }
    return true;
  }

  // per-button state: squash springs (dur-2 hover / dur-1 press),
  // lift spring, cursor-tracked key springs — the prototype's set.
  // Tints are the hero pills' current CSS values, preserved exactly:
  // base .pill fill white .04 / border .22; .pill-primary .055 / .45;
  // .pill-bright fill rgb(215,215,215) .15 / border .50.
  var TINTS = pills.map(function (a) {
    if (a.classList.contains("pill-bright")) return { tint: [0.843, 0.843, 0.843], fill: 0.15, edge: 0.50 };
    if (a.classList.contains("pill-primary")) return { tint: [1, 1, 1], fill: 0.055, edge: 0.45 };
    return { tint: [1, 1, 1], fill: 0.04, edge: 0.22 };
  });
  var btnState = pills.map(function () {
    return { sx: makeSpring(21, 0.8, 1), sy: makeSpring(21, 0.8, 1),
             lift: makeSpring(21, 0.9, 0), kx: makeSpring(16, 0.9, 0), ky: makeSpring(16, 0.9, 0) };
  });
  function setSquash(i, tx, ty, isPress) {
    var st = btnState[i];
    var om = isPress ? 48 : 21;
    st.sx.omega = om; st.sy.omega = om;
    st.sx.to = tx; st.sy.to = ty;
  }
  pills.forEach(function (a, i) {
    a.addEventListener("pointerenter", function () { btnState[i].lift.to = 0.06; setSquash(i, 1.035, 0.93, false); });
    a.addEventListener("pointerleave", function () { btnState[i].lift.to = 0; setSquash(i, 1, 1, false); });
    a.addEventListener("pointerdown", function () { setSquash(i, 1.05, 0.88, true); });
    a.addEventListener("pointerup", function () { setSquash(i, 1.035, 0.93, false); });
    a.addEventListener("focus", function () { btnState[i].lift.to = 0.06; });
    a.addEventListener("blur", function () { btnState[i].lift.to = 0; });
  });

  // ---------- the glass display ----------
  var gl = null;
  try { gl = glassCv.getContext("webgl2", { antialias: false, alpha: true, depth: false, stencil: false }); }
  catch (e) { gl = null; }
  if (!gl) { log("glass: WebGL2 unavailable — flat fallback"); return; }
  var progDisplay = prog(gl, DISPLAY_FS, "glass display");
  if (!progDisplay) { log("glass: display program failed — flat fallback"); return; }
  var glQuad = quad(gl);
  var backdropTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, backdropTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  var waterTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, waterTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  var DU = {};
  ["uBackdrop", "uWater", "uCanvasCss", "uCanvasPane", "uPaneCss", "uWaterTexel", "uSimRes",
   "uRippleAmp", "uBtnC", "uBtnH", "uBtnR", "uBtnBand", "uBtnTint", "uBtnFill", "uBtnEdge",
   "uBtnKey", "uBtnLift"].forEach(function (n) { DU[n] = gl.getUniformLocation(progDisplay, n); });

  // ---------- layout ----------
  var paneW = 0, paneH = 0, cvW = 0, cvH = 0, cvX = 0, cvY = 0, rippleAmp = 0;
  var btnGeom = [];
  function relPos(el) {
    var x = 0, y = 0, n = el;
    while (n && n !== heroEl) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x: x, y: y };
  }
  function layout() {
    paneW = heroEl.clientWidth; paneH = heroEl.clientHeight;
    var lp = relPos(linksEl);
    cvX = lp.x - MARGIN; cvY = lp.y - MARGIN;
    cvW = linksEl.offsetWidth + MARGIN * 2; cvH = linksEl.offsetHeight + MARGIN * 2;
    glassCv.style.left = cvX + "px"; glassCv.style.top = cvY + "px";
    glassCv.style.width = cvW + "px"; glassCv.style.height = cvH + "px";
    var dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    glassCv.width = Math.max(2, Math.round(cvW * dpr));
    glassCv.height = Math.max(2, Math.round(cvH * dpr));
    btnGeom = pills.map(function (a) {
      var pp = relPos(a);
      var cxDom = pp.x - cvX + a.offsetWidth / 2;
      var cyDom = pp.y - cvY + a.offsetHeight / 2;
      return { cx: cxDom, cy: cvH - cyDom, hw: a.offsetWidth / 2, hh: a.offsetHeight / 2,
               r: a.offsetHeight / 2, band: Math.min(BAND_BASE, a.offsetHeight * 0.6) };
    });
    if (water.ok) {
      var simH = Math.max(96, Math.min(SIM_MAX, Math.round(SIM_MAX * paneH / Math.max(paneW, 1))));
      sizeWater(SIM_MAX, simH);
      // slope scale matched to the prototype's feel at its cell size
      var cellPxY = paneH / Math.max(water.h, 1);
      rippleAmp = Math.max(2.0, Math.min(7.5, 2.44 * (cellPxY / 1.5)));
    }
  }

  // ---------- pointer: stamps into the shared water + key tracking ----------
  function panePos(evt) {
    var r = heroEl.getBoundingClientRect();
    return { x: evt.clientX - r.left, y: evt.clientY - r.top };
  }
  function toSimUv(xPx, yPx) { return { x: xPx / Math.max(paneW, 1), y: 1 - yPx / Math.max(paneH, 1) }; }
  heroEl.addEventListener("pointermove", function (evt) {
    var p = panePos(evt);
    // key tracking per button (prototype: the env key follows the cursor)
    for (var i = 0; i < BTN_N; i++) {
      var g = btnGeom[i]; if (!g) continue;
      var cxPx = g.cx + cvX, cyPx = (cvH - g.cy) + cvY;
      btnState[i].kx.to = Math.max(-1, Math.min(1, (p.x - cxPx) / (g.hw * 2.6))) * 0.55;
      btnState[i].ky.to = Math.max(-1, Math.min(1, -(p.y - cyPx) / (g.hh * 4.0))) * 0.45;
    }
    var now = performance.now();
    if (lastPtr && water.ok) {
      var dx = p.x - lastPtr.x, dy = p.y - lastPtr.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var dt = Math.max(now - lastPtr.t, 1);
      if (dist > 0.5) {
        var speed = dist / (dt / 16.7);
        var raw = Math.min(0.03 + speed * 0.014, 0.45);
        stampStrength = (stampStrength === null) ? raw : stampStrength + (raw - stampStrength) * 0.45;
        var a = toSimUv(lastPtr.x, lastPtr.y), b = toSimUv(p.x, p.y);
        stamps.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, strength: stampStrength });
        if (stamps.length > 24) stamps.splice(0, stamps.length - 24);
        water.sinceStamp = 0;
      }
    }
    lastPtr = { x: p.x, y: p.y, t: now };
  });
  heroEl.addEventListener("pointerleave", function () {
    lastPtr = null; stampStrength = null;
    for (var i = 0; i < BTN_N; i++) { btnState[i].kx.to = 0; btnState[i].ky.to = 0; }
  });
  heroEl.addEventListener("pointerdown", function (evt) {
    if (!water.ok) return;
    var p = panePos(evt);
    var a = toSimUv(p.x, p.y);
    stamps.push({ x0: a.x, y0: a.y, x1: a.x, y1: a.y, strength: 0.5 });
    water.sinceStamp = 0;
  });

  // ---------- render ----------
  function uploadBackdrop() {
    if (!liquidCv.width || !liquidCv.height) return;
    gl.bindTexture(gl.TEXTURE_2D, backdropTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, liquidCv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function uploadWater() {
    if (!water.ok) return;
    gl.bindTexture(gl.TEXTURE_2D, waterTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, waterCv);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function render() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, glassCv.width, glassCv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(progDisplay);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, backdropTex);
    gl.uniform1i(DU.uBackdrop, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, waterTex);
    gl.uniform1i(DU.uWater, 1);
    gl.uniform2f(DU.uCanvasCss, cvW, cvH);
    gl.uniform2f(DU.uCanvasPane, cvX, cvY);
    gl.uniform2f(DU.uPaneCss, paneW, paneH);
    gl.uniform2f(DU.uWaterTexel, water.ok ? 1 / water.w : 0.004, water.ok ? 1 / water.h : 0.006);
    gl.uniform2f(DU.uSimRes, water.ok ? water.w : 288, water.ok ? water.h : 160);
    gl.uniform1f(DU.uRippleAmp, water.ok ? rippleAmp : 0);
    var C = new Float32Array(BTN_N * 2), H = new Float32Array(BTN_N * 2),
        R = new Float32Array(BTN_N), B = new Float32Array(BTN_N),
        T = new Float32Array(BTN_N * 3), F = new Float32Array(BTN_N),
        E = new Float32Array(BTN_N), K = new Float32Array(BTN_N * 2),
        L = new Float32Array(BTN_N);
    for (var i = 0; i < BTN_N; i++) {
      var g = btnGeom[i], st = btnState[i], tn = TINTS[i];
      C[i * 2] = g.cx; C[i * 2 + 1] = g.cy;
      H[i * 2] = g.hw * st.sx.x; H[i * 2 + 1] = g.hh * st.sy.x;
      R[i] = g.r; B[i] = g.band;
      T[i * 3] = tn.tint[0]; T[i * 3 + 1] = tn.tint[1]; T[i * 3 + 2] = tn.tint[2];
      F[i] = tn.fill; E[i] = tn.edge;
      K[i * 2] = st.kx.x; K[i * 2 + 1] = st.ky.x;
      L[i] = st.lift.x;
      pills[i].style.transform = "scale(" + st.sx.x.toFixed(4) + "," + st.sy.x.toFixed(4) + ")";
    }
    gl.uniform2fv(DU.uBtnC, C); gl.uniform2fv(DU.uBtnH, H);
    gl.uniform1fv(DU.uBtnR, R); gl.uniform1fv(DU.uBtnBand, B);
    gl.uniform3fv(DU.uBtnTint, T); gl.uniform1fv(DU.uBtnFill, F);
    gl.uniform1fv(DU.uBtnEdge, E); gl.uniform2fv(DU.uBtnKey, K);
    gl.uniform1fv(DU.uBtnLift, L);
    bindQuad(gl, glQuad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------- loop ----------
  var heroVisible = true, rafId = null, lastT = 0, simAcc = 0;
  new IntersectionObserver(function (en) {
    heroVisible = en[0].isIntersecting;
    if (heroVisible && rafId === null) { lastT = performance.now(); rafId = requestAnimationFrame(frame); }
  }, { threshold: 0.02 }).observe(heroEl);
  function frame(now) {
    rafId = null;
    var dtMs = Math.min(now - lastT, 100); lastT = now;
    for (var i = 0; i < BTN_N; i++) {
      var st = btnState[i];
      stepSpring(st.sx, dtMs); stepSpring(st.sy, dtMs);
      stepSpring(st.lift, dtMs); stepSpring(st.kx, dtMs); stepSpring(st.ky, dtMs);
    }
    if (water.ok) {
      simAcc += dtMs;
      var steps = 0, stepped = false;
      while (simAcc >= SIM_DT && steps < 6) { simStep(); simAcc -= SIM_DT; steps++; stepped = true; }
      if (steps === 6) simAcc = 0;
      if (stepped) exportWater();
    }
    uploadBackdrop();
    uploadWater();
    render();
    if (heroVisible) rafId = requestAnimationFrame(frame);
  }

  // ---------- boot ----------
  initWater();
  layout();
  render();
  heroEl.classList.add("glass-on");
  verdict.ok = true;
  verdict.water = water.ok;
  log("glass live: display OK, water " + (water.ok ? water.fmt : "unavailable (analytic normals, ladder rung 2)"));
  if (water.ok) {
    window.__heroWater.ready = true;
  }
  rafId = requestAnimationFrame(function (t) { lastT = t; rafId = requestAnimationFrame(frame); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); });
  var rzT = null;
  window.addEventListener("resize", function () {
    clearTimeout(rzT);
    rzT = setTimeout(layout, 180);
  });
})();

"""
HERO_GLASS_TAG = "<script>" + HERO_GLASS_JS_FILE + "</script>"

# ---------- Atlas field hero (built 2026-12-16, not chosen) ----------
# Atlas First: the living map as the homepage's front door. A calm
# 2D node field inside the existing hero pane: seven region labels
# (real links, one per public project) over a sparse field of specks,
# linked by hairlines only when close, in the concept mock's terms.
# Built and checker-verified on 2026-12-16, then shown to Adam side
# by side with the liquid hero; he kept Liquid, so this engine is no
# longer emitted on the home page. It stays in the generator as the
# documented Atlas First hero, the same way the liquid engine was
# kept while it was unemitted.
# Layout follows the Atlas rule: data-x/data-y anchors (with data-xm/
# data-ym phone variants) are preferences only. A runtime solver
# clamps each label inside the pane, keeps it clear of the hero
# content block and the legend zone, and separates overlapping
# labels, so the field can never collide with the chrome or the copy.
# The canvas is pointer-events: none; only the labels take taps.
# Motion is a slow detuned drift on irrational ratios, drawn only
# while the hero is on screen; reduced motion gets one static frame.
ATLAS_FIELD_JS_FILE = r"""
(function () {
  var hero = document.querySelector(".hero-atlas");
  if (!hero) return;
  var canvas = document.getElementById("atlas-field");
  var content = hero.querySelector(".hero-content");
  var links = Array.prototype.slice.call(hero.querySelectorAll(".atlas-node"));
  if (!links.length || !content) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ctx = null;
  try { ctx = canvas ? canvas.getContext("2d") : null; } catch (e) { ctx = null; }
  var style = getComputedStyle(document.documentElement);
  var rgbWhite = (style.getPropertyValue("--rgb-white") || "255, 255, 255").trim();
  var rgbAccent = (style.getPropertyValue("--rgb-accent") || "120, 134, 186").trim();

  var W = 0, H = 0, nodes = [], specks = [], active = -1, visible = true, raf = 0;

  function makeRng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function solve() {
    var hr = hero.getBoundingClientRect();
    W = hr.width; H = hr.height;
    var padL = 20, padR = 12, topPad = 56, botPad = 12, gap = 10;
    var cr = content.getBoundingClientRect();
    var forb = {
      x0: cr.left - hr.left - 24, y0: cr.top - hr.top - 24,
      x1: cr.right - hr.left + 24, y1: H + 24
    };
    var mobile = W < 760;
    nodes = links.map(function (a, i) {
      var fx = parseFloat((mobile && a.getAttribute("data-xm")) || a.getAttribute("data-x"));
      var fy = parseFloat((mobile && a.getAttribute("data-ym")) || a.getAttribute("data-y"));
      a.style.left = (fx * W) + "px";
      a.style.top = (fy * H) + "px";
      return { el: a, x: fx * W, y: fy * H, w: a.offsetWidth, h: a.offsetHeight, ph: i * 1.71, ph2: i * 2.37 };
    });
    function box(n) { return { x0: n.x, y0: n.y - n.h / 2, x1: n.x + n.w, y1: n.y + n.h / 2 }; }
    function clampNode(n) {
      n.x = Math.min(Math.max(n.x, padL), Math.max(padL, W - n.w - padR));
      n.y = Math.min(Math.max(n.y, topPad + n.h / 2), Math.max(topPad + n.h / 2, H - botPad - n.h / 2));
    }
    function hitsContent(b) {
      return b.x0 < forb.x1 && b.x1 > forb.x0 && b.y0 < forb.y1 && b.y1 > forb.y0;
    }
    function contentPass() {
      nodes.forEach(function (n) {
        clampNode(n);
        if (hitsContent(box(n))) {
          var upY = forb.y0 - gap - n.h / 2;
          if (upY - n.h / 2 >= topPad) { n.y = upY; }
          else if (forb.x1 + gap + n.w <= W - padR) { n.x = forb.x1 + gap; }
          else { n.y = upY; }
          clampNode(n);
        }
      });
    }
    // One separation sweep. A push that would shove a label into the
    // content zone is refused for that node; the other label takes
    // the full push instead, so the pair solver can never undo the
    // content pass (the failure mode this guards: on phones the free
    // band above the content is shallow, and a naive final content
    // pass stacked labels on top of each other).
    function pairPass() {
      var moved = false;
      for (var i = 0; i < nodes.length; i++) {
        for (var j = i + 1; j < nodes.length; j++) {
          var a = box(nodes[i]), b = box(nodes[j]);
          var ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          var oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          if (ox <= -gap || oy <= -gap) continue;
          moved = true;
          var ni = nodes[i], nj = nodes[j];
          var si = { x: ni.x, y: ni.y }, sj = { x: nj.x, y: nj.y };
          if (oy <= ox) {
            var pushY = (oy + gap) / 2 + 0.5;
            var dirY = ni.y <= nj.y ? 1 : -1;
            ni.y -= pushY * dirY; clampNode(ni);
            if (hitsContent(box(ni))) { ni.y = si.y; nj.y += 2 * pushY * dirY; clampNode(nj); }
            else {
              nj.y += pushY * dirY; clampNode(nj);
              if (hitsContent(box(nj))) { nj.y = sj.y; ni.y -= 2 * pushY * dirY; clampNode(ni); }
            }
          } else {
            var pushX = (ox + gap) / 2 + 0.5;
            var dirX = ni.x <= nj.x ? 1 : -1;
            ni.x -= pushX * dirX; clampNode(ni);
            if (hitsContent(box(ni))) { ni.x = si.x; nj.x += 2 * pushX * dirX; clampNode(nj); }
            else {
              nj.x += pushX * dirX; clampNode(nj);
              if (hitsContent(box(nj))) { nj.x = sj.x; ni.x -= 2 * pushX * dirX; clampNode(ni); }
            }
          }
        }
      }
      return moved;
    }
    contentPass();
    for (var k = 0; k < 28; k++) {
      if (!pairPass()) break;
      contentPass();
    }
    nodes.forEach(function (n) {
      n.el.style.left = n.x + "px";
      n.el.style.top = n.y + "px";
    });
    buildSpecks();
  }

  function buildSpecks() {
    var rand = makeRng(20261216);
    var count = Math.max(14, Math.min(34, Math.round(W * H / 24000)));
    specks = [];
    for (var i = 0; i < count; i++) {
      specks.push({
        x: rand() * W, y: rand() * H, r: 0.8 + rand() * 1.1,
        a: 0.08 + rand() * 0.12, ph: rand() * 6.283, sp: 0.6 + rand() * 0.8
      });
    }
  }

  function draw(t) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    var amp = W < 760 ? 3 : 5;
    var pts = [];
    nodes.forEach(function (n, i) {
      var dx = reduced ? 0 : Math.sin(t * 0.00022 + n.ph) * amp;
      var dy = reduced ? 0 : Math.cos(t * 0.00017 + n.ph2) * amp;
      n.el.style.setProperty("--dx", dx.toFixed(1) + "px");
      n.el.style.setProperty("--dy", dy.toFixed(1) + "px");
      pts.push({ x: n.x + dx + 12, y: n.y + dy, region: i, speck: null });
    });
    specks.forEach(function (s) {
      var sx = s.x + (reduced ? 0 : Math.sin(t * 0.00006 * s.sp + s.ph) * 7);
      var sy = s.y + (reduced ? 0 : Math.cos(t * 0.00005 * s.sp + s.ph * 1.3) * 7);
      pts.push({ x: sx, y: sy, region: -1, speck: s });
    });
    var T = 150;
    ctx.lineWidth = 1;
    for (var i = 0; i < pts.length; i++) {
      for (var j = i + 1; j < pts.length; j++) {
        var ddx = pts[i].x - pts[j].x, ddy = pts[i].y - pts[j].y;
        var d2 = ddx * ddx + ddy * ddy;
        if (d2 >= T * T) continue;
        var d = Math.sqrt(d2);
        var hot = active >= 0 && (pts[i].region === active || pts[j].region === active);
        if (hot) {
          ctx.strokeStyle = "rgba(" + rgbAccent + ", " + (0.5 * (1 - d / T)).toFixed(3) + ")";
        } else {
          ctx.strokeStyle = "rgba(" + rgbWhite + ", " + (0.09 * (1 - d / T)).toFixed(3) + ")";
        }
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }
    }
    pts.forEach(function (p) {
      if (!p.speck) return;
      ctx.fillStyle = "rgba(" + rgbWhite + ", " + p.speck.a.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.speck.r, 0, 6.2832);
      ctx.fill();
    });
    if (active >= 0 && pts[active]) {
      ctx.strokeStyle = "rgba(" + rgbAccent + ", 0.55)";
      ctx.beginPath();
      ctx.arc(pts[active].x, pts[active].y, 11, 0, 6.2832);
      ctx.stroke();
    }
  }

  function resize() {
    solve();
    if (!ctx) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduced) draw(0);
  }

  function frame(t) {
    if (!visible || document.hidden) { raf = 0; return; }
    draw(t);
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (!reduced && !raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }

  links.forEach(function (a, i) {
    function on() { active = i; if (reduced) draw(0); }
    function off() { active = -1; if (reduced) draw(0); }
    a.addEventListener("pointerenter", on);
    a.addEventListener("pointerleave", off);
    a.addEventListener("focus", on);
    a.addEventListener("blur", off);
  });

  resize();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { resize(); });
  }
  var rzT = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rzT);
    rzT = setTimeout(resize, 150);
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (en) {
      visible = en[0].isIntersecting;
      if (visible) start();
    }, { threshold: 0.02 }).observe(hero);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) start();
  });
  start();
})();
"""
ATLAS_FIELD_TAG = "<script>" + ATLAS_FIELD_JS_FILE + "</script>"


# ---------- Project index cards (ATLAS, 2026-12-16) ----------
# The work index is data, not markup: the same list drives the
# cards on the home page and the work page, each card's FIG.
# number, and the spec-sheet header on each project page. The
# orbital glyph on a card is drawn from the list itself: one
# ring, and a node set at the card's own position around it
# (index x 360 / count). The Atlas card's node is the accent.
PROJECT_CARDS = [
    {"label": 'UWB Radar Research',
     "status": 'Now: Prototype',
     "blurb": 'Ultra-wideband radar sensing built on an NXP FRDM-RW612 host with an SR250 shield. Everything above the vendor layer is designed and built from the channel data up: presence detection, fall detection, and contactless vitals.',
     "href": 'radar.html', "cta": 'View project &#8599;'},
    {"label": 'Caregiver Demo',
     "status": 'Now: Prototype, in usability testing',
     "blurb": 'A progressive disclosure UI system that consolidates medical device information scattered across systems into one interface: the essentials on the surface, readable at a glance under time pressure, and the depth one layer down.',
     "href": 'caregiver-demo.html', "cta": 'View project &#8599;'},
    {"label": 'Atlas',
     "status": 'Now: Complete',
     "blurb": "My site itself, drawn as a galaxy instead of listed as pages: every project, photo, book, and post is a point of light set near the things it belongs with, and points connect when you probe them. Nothing is placed by hand; the map generates itself from the site's content and redraws as the site grows.",
     "href": 'latent-sitemap.html', "cta": 'Explore Atlas &#8599;'},
    {"label": 'AI Software Factory',
     "status": 'Now: Running',
     "blurb": 'A two-plant software factory for agentic development, built on a custom process of my own design. Agent teams work through staged briefs with written acceptance checks and independent checker verification, under human-held spec approval, quality, budget, and publish gates.',
     "href": 'factory.html', "cta": 'View project &#8599;'},
    {"label": 'Longwire',
     "status": 'Now: Built',
     "blurb": 'Built to a tight requirement set: super secure, lean, lightweight, and easy to use. A progressive web app first, built on the latest web technology and encryption: a Rust agent on the Mac streams the desktop to the iPhone, with no port forwarding. It is being developed into the remote harness for my local agents and the gating engine for their approvals.',
     "href": 'longwire.html', "cta": 'View project &#8599;'},
    {"label": 'Caisson',
     "status": 'Now: Built',
     "blurb": "The local AI agent gateway, and Longwire's peer: where Longwire is the control plane, Caisson is the traffic boundary. Policy decides what runs on local open-weight models, what may go to cloud agents, and what never leaves the local environment at all.",
     "href": 'caisson.html', "cta": 'View project &#8599;'},
    {"label": 'Manifest',
     "status": 'Now: Built',
     "blurb": 'The run-record and evidence store for my agent systems. Every run writes its brief, acceptance checks, checker verdicts, gate decisions, and costs to one local, append-only store, so any action can be traced to what was asked, what was verified, and who signed off.',
     "href": 'manifest.html', "cta": 'View project &#8599;'},
]
FIG_BY_FILE = {c["href"]: i + 1 for i, c in enumerate(PROJECT_CARDS)}


def _num(v):
    return ("%.1f" % v).rstrip("0").rstrip(".")


def _orbit_glyph(i, total, accent):
    ang = math.radians(-90 + i * 360.0 / total)
    x = 9 + 6.5 * math.cos(ang)
    y = 9 + 6.5 * math.sin(ang)
    fill = "var(--accent)" if accent else "currentColor"
    return ('<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">'
            '<circle cx="9" cy="9" r="6.5" fill="none" stroke="currentColor" stroke-width="1"/>'
            '<circle cx="%s" cy="%s" r="1.8" fill="%s"/></svg>'
            % (_num(x), _num(y), fill))


def cards_html():
    out = ['    <div class="cards">']
    total = len(PROJECT_CARDS)
    for i, c in enumerate(PROJECT_CARDS):
        out.append("""      <article class="card">
        <div class="card-head">
          <p class="label card-label">%s</p>
          <span class="card-fig" aria-hidden="true">%s<span>Fig. %02d</span></span>
        </div>
        <p class="status">%s</p>
        <p>%s</p>
        <p><a class="card-link" href="%s">%s</a></p>
      </article>""" % (c["label"], _orbit_glyph(i, total, c["href"] == "latent-sitemap.html"),
                         i + 1, c["status"], c["blurb"], c["href"], c["cta"]))
    out.append("    </div>")
    return "\n".join(out)


# ---------- Home ----------
home_body = """  <div class="plate-bar"><span>Adamlaloge.com &mdash; Plate 01 / Home</span><span>Canvas &mdash; Liquid Field</span></div>
  <section class="hero">
    <div class="liquid-stage"><div class="liquid-frame">
    <canvas id="liquid" aria-hidden="true"></canvas>
    <div class="liquid-controls">
      <button id="fullscreen" type="button" aria-label="Enter fullscreen" hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path class="expand" d="M12 4h8v8 M4 12v8h8"/>
          <path class="collapse" d="M15 3v6h6 M3 15h6v6"/>
        </svg>
      </button>
      <button id="music" type="button" hidden>PLAY MUSIC</button>
      <span id="liquid-status" role="status"></span>
    </div>
    <div class="hero-vignette" aria-hidden="true"></div>
    <div class="hero-gloss" aria-hidden="true"></div>
    <svg class="hero-orbit" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><circle cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="40"/><circle cx="60" cy="60" r="26"/><ellipse cx="60" cy="60" rx="54" ry="21" transform="rotate(-24 60 60)"/><line x1="98.5" y1="31.4" x2="60" y2="60" opacity="0.6"/><line x1="60" y1="60" x2="29.4" y2="85.7" opacity="0.6"/><line x1="60" y1="54" x2="60" y2="66"/><line x1="54" y1="60" x2="66" y2="60"/></g><circle cx="60" cy="6" r="2.4" fill="currentColor"/><circle cx="29.4" cy="85.7" r="2.2" fill="currentColor"/><circle cx="98.5" cy="31.4" r="3" fill="var(--accent)"/><circle cx="98.5" cy="31.4" r="6.5" fill="none" stroke="var(--accent)" stroke-width="1"/><circle cx="60" cy="60" r="1.6" fill="currentColor"/></svg>
    <div class="hero-content">
      <p class="label">Adam Laloge</p>
      <h1>Design Technologist</h1>
      <p class="intro">I build the software that tests medical devices, and I design how it feels to use. I'm finishing a B.S. in UX Design at WGU. Most of my work is internal and can't be shown, so I build in the open here, with an honest status line on everything.</p>
      <div class="hero-links">
        <a class="pill pill-primary" href="resume.html">Resume &#8599;</a>
        <a class="pill pill-bright" href="work.html">Projects &#8599;</a>
        <a class="pill" href="latent-sitemap.html">Atlas &#8599;</a>
      </div>
    </div>
    <div class="scroll-cue" aria-hidden="true"><span></span></div>
    </div></div>
  </section>

  <section id="degree">
    <div class="panel">
      <p class="label">WGU &middot; B.S. UX Design</p>
      <p class="degree-line"><span class="degree-num" data-count="58">58</span> <span class="degree-of">of 88 CUs complete</span></p>
      <div class="segbar" aria-hidden="true"><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="filled"></span><span class="current"></span><span></span><span></span><span></span><span></span><span></span></div>
      <p class="degree-meta"><span>58 of 88 CUs</span><span>30 remaining &middot; Target Jan 31, 2027</span></p>
    </div>
  </section>

  <section id="machine-time">
    <div class="panel">
      <p class="label">Featured &middot; Method</p>
      <h2>Work in machine time. Sign in human time.</h2>
      <p>Machine Time is the method behind everything on this site: agent production run as a software factory, a line of eight gated stations, with intent, verification, and the signature kept in human time. The line runs live on the page. Watch a job travel it, fail check, and loop back instead of shipping.</p>
      <p><a href="machine-time.html">Machine Time &#8599;</a></p>
    </div>
  </section>

  <section id="work">
    <h2>Things I'm building</h2>
    <p class="section-note">Each one is labeled with where it actually stands. Nothing here is called finished before it is.</p>
%%CARDS%%
  </section>

  <section id="about">
    <div class="panel">
      <h2>About</h2>
      <p>I'm 23. I work as an engineering test technician at a medical-device lab in Batesville, Indiana, where most of my time goes to building test software. I'm also finishing a B.S. in UX Design at WGU.</p>
      <p><a href="about.html">More about me &#8599;</a></p>
    </div>
  </section>

  <section id="photography">
    <div class="panel">
      <p class="label">Photography</p>
      <h2>Off the clock</h2>
      <p><a href="photography.html"><img class="teaser-img" src="photos/sunset-grass.jpg" alt="Sunset over calm water, seen through silhouetted beach grass"></a></p>
      <p><a href="photography.html">See the photography &#8599;</a></p>
    </div>
  </section>

  <section id="contact">
    <div class="panel">
      <p class="label">Contact</p>
      <h2>Get in touch</h2>
      <p>Code and public projects live on GitHub: <a href="https://github.com/AStellarScene">github.com/AStellarScene</a>. Email: <a href="mailto:hello@adamlaloge.com">hello@adamlaloge.com</a>.</p>
    </div>
  </section>"""
home_body = home_body.replace("%%CARDS%%", cards_html())
page("index.html", "Adam Joseph Laloge", DESC, "index.html",
     home_body, LIQUID_TAG, schema=PERSON_LD, extra_head=LIQUID_HEAD)
# Liquid hero buttons removed from the published build 2026-12-17 at
# Adam's direction (he is thinking on the glass more). The hero pills
# render their flat CSS treatment; HERO_GLASS_JS_FILE stays in the
# generator, unemitted, so the change is a two-line revert.

# ---------- Work index ----------
work_body = """  <section id="work">
    <p class="label">Projects</p>
    <h1>Things I'm building</h1>
    <p class="section-note">The status line is the part to trust. Descriptions say what each project is meant to do.</p>
%%CARDS%%
  </section>"""
work_body = work_body.replace("%%CARDS%%", cards_html())
page("work.html", "Projects — Adam Joseph Laloge", WORK_DESC, "work.html", work_body)

# ---------- Project pages ----------
def project(fname, name, status, paras, bullets=None):
    bl = ""
    if bullets:
        bl = "\n    <h2 class=\"proj-sub\">What it does</h2>\n    <ul>\n" + "\n".join(
            "      <li>%s</li>" % b for b in bullets) + "\n    </ul>"
    fig = FIG_BY_FILE.get(fname)
    fig_txt = "Fig. %02d" % fig if fig else "Unlisted"
    body = """  <section>
    <div class="panel plate">
    <div class="spec-bar"><span>%s</span><span>%s</span></div>
    <p class="label">Project</p>
    <h1>%s</h1>
    <p class="status">Now: %s</p>
%s%s
    <p class="plate-foot"><a href="work.html">&#8592; All projects</a><span>Index &mdash; Work</span></p>
    </div>
  </section>""" % (name, fig_txt, name, status, "\n".join("    <p>%s</p>" % p for p in paras), bl)
    page(fname, "%s — Adam Joseph Laloge" % name, PROJ_DESCS.get(fname, DESC), "work.html", body)

project("lucent.html", "Lucent Launcher", "In development",
    ["A native Minecraft launcher written in Rust with GTK4 and Libadwaita. The interface is declared in GtkBuilder XML; installation, metadata handling, launch-command construction, and process prep run in Rust worker code, off the UI thread.",
     "The launcher core is vendored in the repo (mc-launcher-core), so backend fixes don't wait on a registry release. It installs Vanilla, Fabric, Quilt, Forge, and NeoForge, merges version metadata and libraries, and constructs the Java launch command. The core's 38 tests pass.",
     "Where it stands: working in bursts, not released. The most recent work added resource-pack installation and management, Flatpak packaging, and a readiness-aware launch flow. Development happens in the open: <a href=\"https://github.com/AStellarScene/lucent-launcher\">github.com/AStellarScene/lucent-launcher</a>."],
    ["Install and launch Vanilla, Fabric, Quilt, Forge, and NeoForge",
     "Profiles with stable IDs and atomic saves",
     "Modrinth discovery and profile-scoped content, including resource packs",
     "Microsoft sign-in held in the system keyring"])

project("radar.html", "UWB Radar Research", "Prototype",
    ["Ultra-wideband radar sensing built on an NXP FRDM-RW612 host with an SR250 shield. The vendor ships on-chip presence detection and raw channel impulse response data; everything above that layer is designed and built from the channel data up.",
     "The work is detailed scientific research, pushing the limits of algorithm design with novel concepts. The targets are presence detection, fall detection, and contactless vitals."],
    ["NXP FRDM-RW612 host with an SR250 shield",
     "Everything above the vendor layer designed and built from the channel data up",
     "Presence detection, fall detection, and contactless vitals",
     "Detailed scientific research: novel algorithm concepts"])

project("caregiver-demo.html", "Caregiver Demo", "Prototype, in usability testing",
    ["A progressive disclosure UI system that consolidates medical device information scattered across systems into one interface: the essentials on the surface, readable at a glance under time pressure, and the depth one layer down.",
     "Designed and built end-to-end, from research through code, and demonstrated live to executive leadership."],
    ["Medical device information consolidated into one interface",
     "Progressive disclosure: essentials on the surface, depth one layer down",
     "Designed and built end to end, research through code",
     "Demonstrated live to executive leadership"])

project("factory.html", "AI Software Factory", "Running",
    ["A two-plant software factory for agentic development, built on a custom process of my own design: internal projects run on one agent harness, external projects chiefly on a second.",
     "Agent teams work in stages from written briefs with acceptance checks. A separate checker verifies the output before anything is accepted, and the spec, quality, budget, and publish gates stay with me."],
    ["Releases in small staged increments, test suites designed up front",
     "Staged briefs with written acceptance checks",
     "Independent checker verification before anything ships",
     "Spec approval, quality, budget, and publish gates held by me"])

project("longwire.html", "Longwire", "Built",
    ["Built to a tight requirement set: super secure, lean, lightweight, and easy to use, with nothing extra. It is a progressive web app first, built on the latest web technology and encryption: a Rust agent on the Mac streams the desktop to the iPhone, with no port forwarding.",
     "H.265 video with H.264 fallback keeps latency at game-streaming levels. The control surface is first-class: easy mouse cursor control and zooming, designed for touch from the start.",
     "It is being developed into the remote harness for my local agents and the gating engine for their approvals, so agent work can be steered and signed off from anywhere."],
    ["Progressive web app first, latest web technology and encryption",
     "Rust agent on the Mac, no port forwarding",
     "H.265 video with H.264 fallback",
     "Touch-first control surface: cursor control and zooming"])

project("caisson.html", "Caisson", "Built",
    ["The sealed crossing between my local agents and the cloud, and Longwire's peer: where Longwire is the control plane, Caisson is the traffic boundary. All agent traffic crosses one local gateway, where policy decides what runs on local open-weight models, what may go to cloud agents, and what never leaves the local environment at all.",
     "Every crossing is logged with its cost, latency, and policy decision.",
     "Where it stands: built. If the cloud side is unreachable, local work continues on local models alone."],
    ["One crossing point: all agent traffic crosses one local gateway",
     "Policy decides: local open-weight model, cloud agent, or never leaves",
     "Every crossing logged with cost, latency, and policy decision",
     "Local work continues on local models if the cloud is unreachable"])

project("manifest.html", "Manifest", "Built",
    ["The record of the system, and the third piece alongside Longwire and Caisson: every run writes its brief, acceptance checks, checker verdicts, gate decisions, and costs to one local, append-only store, and Caisson's crossing log lands in the same record.",
     "Longwire assembles its gate evidence packets from it, so any agent action can be traced to what was asked, what was verified, and who signed off.",
     "Where it stands: built. The record is tamper-evident and never quietly rewritten: a correction is a new entry, not an edit."],
    ["Every run recorded: brief, acceptance checks, checker verdicts, gate decisions, costs",
     "Caisson's crossing log lands in the same record",
     "Gate evidence packets assembled for Longwire from the record",
     "Append-only and tamper-evident: corrections are new entries, never edits",
     "Full trace: what was asked, what was verified, who signed off"])

# ---------- Machine Time ----------
# Adam's working method, developed 2026-11-16: agents supply parallel
# machine hours; he supplies intent, verification, and the signature.
# A custom page, not a project() page: it is a method, not a project.
MT_DESC = "Machine Time is Adam Laloge's development method: agent production run as a factory line of gated stations, with intent, verification, and the signature kept in human time. Work in machine time. Sign in human time."
mt_body = """  <section>
    <div class="panel">
      <p class="label">Machine Time</p>
      <h1>Work in machine time. Sign in human time.</h1>
      <p>Machine Time is the method I use to build with agents. It splits the work by clock. Human time is serial: one person setting direction, making judgments, and answering for the result. Machine time is parallel: agents producing research, drafts, code, and test runs side by side inside the same day.</p>
      <p>The point is not raw speed. The point is control at production speed. Agents can expand the amount of work in motion. They cannot expand the amount of work I can honestly verify. The method keeps those two numbers from pretending to be the same.</p>
      <div class="mt-lanes" id="mt-clocks">
        <div class="mt-lane-head"><span>Human time &middot; one lane</span><span class="mt-count" id="mt-h-count">0 of 8 blocks</span></div>
        <div class="mt-lane-human">
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        </div>
        <div class="mt-lane-head"><span>Machine time &middot; six lanes</span><span class="mt-count" id="mt-m-count">0 of 48 blocks</span></div>
        <div class="mt-lane-machine">
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="mt-track"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        </div>
        <p class="mt-note">Same work, same wall clock. The human lane moves in sequence. The machine lanes move together.</p>
      </div>
    </div>
  </section>

  <section>
    <p class="label">Limits</p>
    <h2>Three things cap machine time</h2>
    <p class="section-note">Machine time has three hard limits. They decide how much of it is usable.</p>
    <div class="cards cards-3">
      <article class="card">
        <p class="label card-label">Concurrency</p>
        <p>How many agent lanes run at once. More lanes mean more work in motion, and more output competing for the same review. A lane is useful only if its output can be directed and checked.</p>
      </article>
      <article class="card">
        <p class="label card-label">Cost</p>
        <p>What parallel work costs. Agent time is cheap compared with skilled human time, but cheap work can still be wasted. Credits spent solving the wrong problem are gone, and the review time spent discovering that is gone too.</p>
      </article>
      <article class="card">
        <p class="label card-label">Verification bandwidth</p>
        <p>How much output one accountable person can inspect, test, and sign. This is the real ceiling. Generation can be bought by the hour. A signature cannot.</p>
      </article>
    </div>
    <div class="panel mt-funnel-panel">
      <p class="label">The bottleneck</p>
      <div class="mt-funnel" aria-hidden="true">
        <div class="mt-f-row"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="mt-f-row"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="mt-f-row"><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="mt-f-row"><span></span><span></span><span></span><span></span></div>
        <div class="mt-f-row"><span></span><span></span></div>
        <div class="mt-f-row"><span class="mt-f-one"></span></div>
      </div>
      <p class="mt-funnel-cap"><strong>Many lanes in. One signature out.</strong> Production widens. Accountability does not.</p>
    </div>
  </section>

  <section>
    <div class="panel">
      <p class="label">Economics</p>
      <h2>The scarce part moved</h2>
      <p>Skilled human time used to be spent producing the work, so it was rationed with long plans and few attempts. Agent production changes where the ration sits. Drafts, research, and code are cheap to generate. Judgment is not. I spend human time before production on intent and after production on verification. Everything between those points has to earn its place by being checkable.</p>
      <div class="mt-stats">
        <div class="mt-stat">
          <p class="mt-stat-num">Cheap to generate</p>
          <p>Drafts, code, and research can be produced in parallel at low cost. Low cost is not the same as low consequence.</p>
        </div>
        <div class="mt-stat">
          <p class="mt-stat-num">Bounded by review</p>
          <p>The usable amount of machine time is set by how much output can be inspected and signed, not by how much can be produced.</p>
        </div>
        <div class="mt-stat">
          <p class="mt-stat-num">One signature</p>
          <p>Every shipped change has one accountable person. Agents can recommend. They cannot absorb the risk.</p>
        </div>
      </div>
      <p>The failure mode is not slow work. It is fast work aimed at the wrong target, or work produced faster than it can be checked. Machine Time treats speed as an input. The output is a change I can explain, test, and stand behind.</p>
    </div>
  </section>

  <section>
    <div class="panel">
      <p class="label">The Factory</p>
      <h2>The line: eight stations, each one gated</h2>
      <p>Machine Time runs as a software factory. Every job travels the same line of stations, in order, and each station ends at a gate: a check with witnessed evidence, not a claim. Work moves only when the gate in front of it passes. Intent before production, evidence before review, signature before release.</p>
      <div class="mt-line" id="mt-line">
        <div class="mt-line-head"><span>The line, running</span><span class="mt-line-counts"><span id="mt-shipped">Shipped 0</span><span id="mt-returned">Returned 0</span><span>Escapes 0</span></span></div>
        <div class="mt-flowlane" id="mt-flowlane">
          <div class="mt-segs"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        </div>
        <div class="mt-stations">
          <button type="button" class="mt-station" data-st="0"><span class="mt-st-num">01</span><span class="mt-st-name">Intake</span></button>
          <button type="button" class="mt-station" data-st="1"><span class="mt-st-num">02</span><span class="mt-st-name">Dissect</span></button>
          <button type="button" class="mt-station" data-st="2"><span class="mt-st-num">03</span><span class="mt-st-name">Spec</span></button>
          <button type="button" class="mt-station" data-st="3"><span class="mt-st-num">04</span><span class="mt-st-name">Parts</span></button>
          <button type="button" class="mt-station" data-st="4"><span class="mt-st-num">05</span><span class="mt-st-name">Build</span><span class="mt-st-slots"><i></i><i></i></span></button>
          <button type="button" class="mt-station" data-st="5"><span class="mt-st-num">06</span><span class="mt-st-name">Check</span><span class="mt-st-slots"><i></i></span></button>
          <button type="button" class="mt-station" data-st="6"><span class="mt-st-num">07</span><span class="mt-st-name">Verify</span></button>
          <button type="button" class="mt-station" data-st="7"><span class="mt-st-num">08</span><span class="mt-st-name">Ship</span></button>
        </div>
        <p class="mt-line-read" id="mt-line-read"></p>
        <p class="mt-note">Jobs travel left to right. Build holds two at a time, check holds one: when check is busy, everything behind it waits. A job that fails check loops back to build instead of shipping. Nothing routes around a gate, so escapes stay at zero. Select a station to read its gate.</p>
      </div>
      <ol class="mt-steps mt-flow">
        <li><span class="mt-step-head"><strong>Intake.</strong><span class="mt-clock">Human time</span></span> The job starts as a card in my words: the outcome, the scope, what is out of scope, and where it ships. No card, no start. If direction is missing, one question gets asked before anything else moves. Facts are looked up, never asked.</li>
        <li><span class="mt-step-head"><strong>Reference and dissection.</strong><span class="mt-clock machine">Machine time</span></span> Any reference gets studied at its source and broken into a numbered feature list: proportions, geometry, light, material, color, and what actually carries the effect. Nothing on the line is built from an impression of a reference.</li>
        <li><span class="mt-step-head"><strong>Spec.</strong><span class="mt-clock">Human time</span></span> One page: outcome, explicit exclusions, and acceptance checks written before building, each one witnessable on the finished surface. The spec names the parts to reuse, the budget ceiling, and the point where my taste decides.</li>
        <li><span class="mt-step-head"><strong>Scaffold and parts.</strong><span class="mt-clock machine">Machine time</span></span> The standard project structure, stocked from an inventory of parts that already exist: templates, generators, design systems, prior builds. Rebuilding a part that already exists is a defect, not initiative. A part that has to be fabricated gets its own acceptance check.</li>
        <li><span class="mt-step-head"><strong>Build.</strong><span class="mt-clock machine">Machine time</span></span> First the ugliest version that runs end to end; the only gate for it is that it runs. Then one layer at a time, each layer small enough to check on its own. One builder owns each artifact end to end. Parallel agents read, research, and check around it, never write over it.</li>
        <li><span class="mt-step-head"><strong>Check.</strong><span class="mt-clock machine">Machine time</span></span> A checker that did not build the work runs the acceptance checks in a fresh context, against the output itself. The gate is executable evidence, not the checker's opinion: the target checks pass, and no check that passed before the job may fail after it. At least one scenario is written by the checker and never shown to the builder.</li>
        <li><span class="mt-step-head"><strong>Delivery verification.</strong><span class="mt-clock">Human time</span></span> The exact surface that will be judged gets opened and inspected before anything ships: every width, every state, real fonts, real assets. Anything that could not be witnessed is labeled unconfirmed in the delivery. This station is never delegated and never skipped.</li>
        <li><span class="mt-step-head"><strong>Ship and record.</strong><span class="mt-clock both">Human + machine</span></span> The job ships with its run record: what was asked, what each gate found, what it cost, and what was not verified. A lesson from a miss becomes a new check at the station that should have caught it, the same day.</li>
      </ol>
    </div>
  </section>

  <section>
    <p class="label">Gate law</p>
    <h2>How the line holds</h2>
    <p class="section-note">Stations are only structure. These are the rules that keep the structure honest.</p>
    <div class="cards cards-3">
      <article class="card">
        <p class="label card-label">A failed gate stops the job</p>
        <p>Work never routes around a gate, and the line cannot waive one. Only I can waive a gate, for one named instance, and the waiver and its reason go into the record. Two waivers of the same gate in a month trigger a review of the gate itself.</p>
      </article>
      <article class="card">
        <p class="label card-label">Work in progress is capped</p>
        <p>At most two jobs in build, one in check. If a job is waiting in check, no new build starts, even with a build slot free. Flooding the review queue is how parallel production slows itself down, so the line protects the constraint.</p>
      </article>
      <article class="card">
        <p class="label card-label">Escapes tighten the line</p>
        <p>An escape is a defect I catch that a station should have caught. Escapes are counted, and each one is answered with a new or tightened check at the responsible station before the next job in that family starts.</p>
      </article>
    </div>
    <p>Not everything belongs on the line. One-of-one research and invention stay in the job shop, where craft and judgment govern; the line would strangle them. Trivial fixes skip the stations and pass only delivery verification. The line itself is measured: first-pass yield at each gate, escapes, cost per shipped job, and cycle time from intake to ship. The factory is documented as a project in its own right: <a href="factory.html">AI Software Factory &#8599;</a></p>
  </section>

  <section>
    <p class="label">Verification</p>
    <h2>Reviewing at machine time: the human in the loop</h2>
    <p class="section-note">Review is the control point. I do not read every generated line, and I do not approve work I have not checked. The review follows a fixed order, so attention goes to fit, proof, and failure paths before style.</p>
    <ol class="mt-steps mt-checks">
      <li><strong>Start with the evidence.</strong> A change arrives with the intent, the acceptance criteria, a plain summary of what changed, and the build and test output. If the evidence is missing, the review stops and the work goes back.</li>
      <li><strong>Clear the machine checks.</strong> Build, tests, lint, static analysis, and security scans pass before I spend attention. A warning that does not block is noise: fix it or remove it, but do not train people to ignore it.</li>
      <li><strong>Check fit before detail.</strong> The first question is whether the work solved the stated problem without adding behavior nobody asked for. If the fit is wrong, line-level review is wasted time.</li>
      <li><strong>Inspect the failure paths.</strong> I read the parts that handle errors, permissions, data movement, and recovery closely. Happy paths are easy to generate. Failure paths show whether the work was understood.</li>
      <li><strong>Audit the proof.</strong> Tests have to prove the acceptance criteria, not just pass. The agent that produced the work does not weaken, delete, or rewrite tests to make its own output look correct.</li>
      <li><strong>Sign the exact change.</strong> Approval names the change being shipped. It is not approval of the agent, of the approach in general, or of the next change. If the record does not support the signature, the signature does not happen.</li>
    </ol>
    <p>This is how the human stays in the loop without becoming the bottleneck for every line: machines clear what they can prove, an independent review hunts for mismatch, and I sign only what the evidence supports.</p>
  </section>

  <section>
    <p class="label">Receipts</p>
    <h2>The receipts</h2>
    <p class="section-note">The method leaves records that can be inspected after the fact. These are not testimonials. They are live work, build history, and dated entries.</p>
    <div class="cards">
      <article class="card mt-receipt">
        <p class="label card-label">This site</p>
        <span class="mt-live-tag">Live</span>
        <p>This site is built and revised with the method. The Living Map essay records the Atlas build: more than thirty iterations shipped in three days, each one checked live before the next one started.</p>
        <p><a href="blog-the-living-map.html">The Living Map &#8599;</a></p>
      </article>
      <article class="card mt-receipt">
        <p class="label card-label">Atlas</p>
        <span class="mt-live-tag">Live</span>
        <p>Atlas generates its map from the site's own content. When the content changes, the map changes. It is a working example of a system deriving its structure instead of being maintained by hand.</p>
        <p><a href="latent-sitemap.html">Atlas &#8599;</a></p>
      </article>
    </div>
    <p>A receipt is not a metric in a paragraph. It is the artifact, the history, and the current state, available for inspection. If the work cannot be inspected, it is not a receipt.</p>
  </section>"""
MT_JS = """<script>
(function () {
  var root = document.getElementById('mt-clocks');
  if (!root) return;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hSpans = root.querySelectorAll('.mt-lane-human .mt-track span');
  var mTracks = root.querySelectorAll('.mt-lane-machine .mt-track');
  var hCount = document.getElementById('mt-h-count');
  var mCount = document.getElementById('mt-m-count');
  var per = hSpans.length;
  var rows = mTracks.length;
  var last = -1;
  function render(done) {
    if (done === last) return;
    last = done;
    var i, j;
    for (i = 0; i < hSpans.length; i++) hSpans[i].classList.toggle('done', i < done);
    for (i = 0; i < rows; i++) {
      var kids = mTracks[i].children;
      for (j = 0; j < kids.length; j++) kids[j].classList.toggle('done', j < done);
    }
    if (hCount) hCount.textContent = done + ' of ' + per + ' blocks';
    if (mCount) mCount.textContent = (done * rows) + ' of ' + (per * rows) + ' blocks';
  }
  if (reduced) { render(per); return; }
  var CYCLE = 9000, HOLD = 0.82;
  function frame(now) {
    var p = (now % CYCLE) / CYCLE;
    var e = p >= HOLD ? 1 : (0.5 - 0.5 * Math.cos((p / HOLD) * Math.PI));
    render(Math.round(e * per));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<script>
(function () {
  var line = document.getElementById('mt-line');
  if (!line) return;
  var lane = document.getElementById('mt-flowlane');
  var read = document.getElementById('mt-line-read');
  var shippedEl = document.getElementById('mt-shipped');
  var returnedEl = document.getElementById('mt-returned');
  var stations = line.querySelectorAll('.mt-station');
  var GATES = [
    'Intake gate: the card matches the request in my words, exclusions named. No card, no start.',
    'Dissection gate: every feature on the list is observable in the reference itself. Nothing invented.',
    'Spec gate: acceptance checks written before building, each one witnessable on the finished surface.',
    'Parts gate: every pulled part is the real part, transplanted or referenced, never recreated from memory.',
    'Build gate: the layer runs end to end. Two build slots, no more, and one builder owns each artifact.',
    'Check gate: the target checks pass, and no check that passed before the job fails after it. One check slot.',
    'Verify gate: the exact surface that will be judged has been opened and inspected, at every width and state.',
    'Ship gate: the run record is complete: what was asked, what each gate found, what it cost, what was not verified.'
  ];
  var DWELL = [1, 1, 1, 1, 2, 2, 1, 1];
  var CAP = [99, 99, 99, 99, 2, 1, 99, 99];
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function select(i) {
    for (var k = 0; k < stations.length; k++) stations[k].classList.toggle('sel', k === i);
    read.textContent = GATES[i];
  }
  for (var s = 0; s < stations.length; s++) {
    stations[s].addEventListener('click', (function (i) {
      return function () { select(i); };
    })(s));
  }
  select(5);
  var jobs = [], shipped = 0, returned = 0, nextId = 1, tickCount = 0;
  function atStation(st) {
    var n = 0;
    for (var i = 0; i < jobs.length; i++) if (jobs[i].st === st) n++;
    return n;
  }
  function render() {
    var seen = [0, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < jobs.length; i++) {
      var j = jobs[i], idx = seen[j.st]++;
      var p = (j.st + 0.5) * 12.5;
      j.el.style.left = 'calc(' + p + '% + ' + ((idx - 0.5) * 15) + 'px)';
      j.el.classList.toggle('back', j.back);
    }
    var slotSets = [null, null, null, null,
      stations[4].querySelectorAll('.mt-st-slots i'),
      stations[5].querySelectorAll('.mt-st-slots i'), null, null];
    for (var st = 0; st < 8; st++) {
      stations[st].classList.toggle('busy', atStation(st) > 0);
      if (slotSets[st]) {
        var occ = atStation(st);
        for (var q = 0; q < slotSets[st].length; q++) slotSets[st][q].classList.toggle('on', q < occ);
      }
    }
    shippedEl.textContent = 'Shipped ' + shipped;
    returnedEl.textContent = 'Returned ' + returned;
  }
  function spawn() {
    var el = document.createElement('span');
    el.className = 'mt-job';
    el.textContent = 'J' + (nextId++);
    lane.appendChild(el);
    jobs.push({ el: el, st: 0, dwell: 0, back: false });
  }
  function tick() {
    tickCount++;
    for (var i = jobs.length - 1; i >= 0; i--) {
      var j = jobs[i];
      j.dwell++;
      if (j.dwell < DWELL[j.st]) continue;
      if (j.st === 7) {
        j.el.classList.add('out');
        (function (el) { setTimeout(function () { el.remove(); }, 420); })(j.el);
        jobs.splice(i, 1);
        shipped++;
        continue;
      }
      if (j.st === 5 && Math.random() < 0.34) {
        if (atStation(4) < CAP[4]) {
          j.st = 4; j.dwell = 0; j.back = true;
          returned++;
          stations[5].classList.add('flash');
          (function (el) { setTimeout(function () { el.classList.remove('flash'); }, 650); })(stations[5]);
        }
        continue;
      }
      var nx = j.st + 1;
      if (atStation(nx) < CAP[nx]) { j.st = nx; j.dwell = 0; if (nx > 4) j.back = false; }
    }
    if (tickCount % 3 === 1 && jobs.length < 4 && atStation(0) === 0) spawn();
    render();
  }
  if (reduced) {
    var a = document.createElement('span'); a.className = 'mt-job'; a.textContent = 'J1';
    a.style.left = 'calc(56.25% + 0px)'; lane.appendChild(a);
    var b = document.createElement('span'); b.className = 'mt-job'; b.textContent = 'J2';
    b.style.left = 'calc(68.75% + 0px)'; lane.appendChild(b);
    stations[4].classList.add('busy'); stations[5].classList.add('busy');
    var s4 = stations[4].querySelectorAll('.mt-st-slots i'); if (s4[0]) s4[0].classList.add('on');
    var s5 = stations[5].querySelectorAll('.mt-st-slots i'); if (s5[0]) s5[0].classList.add('on');
    return;
  }
  spawn(); render();
  var timer = null;
  function start() { if (!timer) timer = setInterval(tick, 850); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) start(); else stop();
    }, { threshold: 0.15 }).observe(line);
  } else { start(); }
})();
</script>"""
page("machine-time.html", "Machine Time · Adam Joseph Laloge", MT_DESC,
     "machine-time.html", mt_body, MT_JS)

# ---------- About ----------
about_body = """  <section id="about">
    <div class="panel">
    <p class="label">About</p>
    <h1>The short version</h1>
    <p>I'm Adam Laloge, 23, an engineering test technician at a medical-device lab in Batesville, Indiana. Most of my work goes to building test software: the programs that run the tests, the interfaces the technicians use, and the workflows that tie them together.</p>
    <p>I'm a design technologist. I research the people a system serves, design the interface, and write the code behind it. I started in software development and moved to a UX degree because the design questions turned out to be the interesting ones. The longer version of that is <a href="blog-the-title-is-splitting.html">here</a>.</p>
    <p>I spend a lot of time researching where design is heading, pushing current tools past what they're supposed to do, and building with AI while the field reinvents itself every few months.</p>
    <p>I'm finishing a B.S. in UX Design at WGU, done by the end of January. Some of the projects here started as coursework. I kept building on them until there was a working version, not just a course document, and everything on this site is labeled with where it actually stands.</p>
    <p>Outside work and school, I photograph landscapes when I get out. I read dark fantasy and historical horror. I do weight training and cardio, I create and cook my own recipes, and I'm learning music theory. I play games when I get the chance. I build things on the side, too. Most of them end up on this site.</p>
    </div>
  </section>

  <section id="contact">
    <div class="panel">
    <p class="label">Contact</p>
    <h2>Get in touch</h2>
    <p>Code and public projects live on GitHub: <a href="https://github.com/AStellarScene">github.com/AStellarScene</a>. Email: <a href="mailto:hello@adamlaloge.com">hello@adamlaloge.com</a>.</p>
    </div>
  </section>"""
page("about.html", "About — Adam Joseph Laloge", ABOUT_DESC, "about.html", about_body)

# ---------- Latent Dreams ----------
# Layout rule (Adam, 2026-10-25): artwork is added in pairs. Each pair is
# its own two-image split band; additional pairs stack vertically below.
# Do not add a third or fourth slice to an existing band.
latent_body = """  <div class="world-ambient" aria-hidden="true"></div>
  <section class="latent-head">
    <p class="label">Dreamscape</p>
    <h1>Worlds imagined by computers</h1>
    <p class="section-note">I simply directed them.</p>
  </section>

  <div class="quilt" id="quilt">
    <canvas class="dream-gl" aria-hidden="true"></canvas>
    <button type="button" class="slice" data-world="golden" aria-expanded="false" aria-label="Open The Golden City">
      <img src="art/golden-city.jpg" alt="A golden city of spires and bridges in the clouds, built around a glowing ring" draggable="false">
      <span class="slice-title">The Golden City</span>
      <span class="slice-cap">
        <strong>The Golden City</strong>
        <span>A city that climbed into the clouds and never came back down.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
    </button>
    <button type="button" class="slice" data-world="ember" aria-expanded="false" aria-label="Open Obsidian Dragon">
      <span class="seam" aria-hidden="true"></span>
      <img src="art/obsidian-dragon.jpg" alt="An obsidian dragon with lava-lit cracks roaring over a burning volcanic valley at night" draggable="false">
      <span class="slice-title">Obsidian Dragon</span>
      <span class="slice-cap">
        <strong>Obsidian Dragon</strong>
        <span>Stone that woke up burning, over a valley that never cools.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
    </button>
    <button type="button" class="slice" data-world="abyss" aria-expanded="false" aria-label="Open The Drowned Bells">
      <span class="seam-h" aria-hidden="true"></span>
      <img src="art/drowned-bells.jpg" alt="A gothic cathedral-city half-drowned in a black ocean at night, its towers above the waterline and glowing teal ruins beneath the surface" draggable="false">
      <span class="slice-title">The Drowned Bells</span>
      <span class="slice-cap">
        <strong>The Drowned Bells</strong>
        <span>A cathedral-city drowned in a black sea. The windows are still lit.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
    </button>
    <button type="button" class="slice" data-world="shore" aria-expanded="false" aria-label="Open The Far Shore">
      <span class="seam" aria-hidden="true"></span>
      <img src="art/far-shore.jpg" alt="A lone traveler on a grassy clifftop path above a calm alien sea, beneath a vast green ringed planet and a bright nebula sky" draggable="false">
      <span class="slice-title">The Far Shore</span>
      <span class="slice-cap">
        <strong>The Far Shore</strong>
        <span>A green world under a ringed giant, seen for the first time.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
          <span class="seam-h" aria-hidden="true"></span>
    </button>
    <button type="button" class="slice" data-world="vending" aria-expanded="false" aria-label="Open The Vending Hall">
      <span class="seam-h" aria-hidden="true"></span>
      <img src="art/vending-hall.jpg" alt="A vast black warehouse under a radiant glass ceiling, solitary vending machines spaced far apart across a polished floor, receding to the horizon" draggable="false">
      <span class="slice-title">The Vending Hall</span>
      <span class="slice-cap">
        <strong>The Vending Hall</strong>
        <span>I dreamed this once, and it stayed with me. Everything here was arranged with great care, for no one, for no reason.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
    </button>
    <button type="button" class="slice" data-world="watch" aria-expanded="false" aria-label="Open The Long Watch">
      <span class="seam" aria-hidden="true"></span>
      <img src="art/the-long-watch.jpg" alt="Thousands of cameras on tripods spread across a frozen lake at dusk, every one facing a low amber sunset under a deep blue sky" draggable="false">
      <span class="slice-title">The Long Watch</span>
      <span class="slice-cap">
        <strong>The Long Watch</strong>
        <span>They were set out to watch the sunset, and they never stopped. Devotion does not require a witness.</span>
        <span class="slice-hint">Tap again to come back</span>
      </span>
          <span class="seam-h" aria-hidden="true"></span>
    </button>
  </div>

  <p class="flow-hint">Tap a world to step inside &middot; tap again to come back</p>

  <section>
    <p class="section-note">More worlds arrive as I make them.</p>
  </section>"""
latent_js = "<script>\n" + r'''(function () {
  var quilt = document.querySelector('.quilt');
  if (!quilt) return;
  document.documentElement.classList.add('latent-live');
  // The opened quilt starts below the top bar; CSS needs the bar's real
  // height so the image is sized to the space under it, fully in view.
  // One world can be open at a time: opening another closes the first.
  var header = document.querySelector('.site-header');
  var slices = Array.prototype.slice.call(quilt.querySelectorAll('.slice'));
  var openSlice = null;
  function setBar() {
    if (!header) return;
    var h = header.offsetHeight;
    document.documentElement.style.setProperty('--bar-h', h + 'px');
    document.documentElement.style.setProperty('--bar-half', (h / 2) + 'px');
  }
  window.addEventListener('resize', function () { if (openSlice) setBar(); });
  function closeOpen() {
    if (!openSlice) return;
    openSlice = null;
    quilt.classList.remove('open');
    slices.forEach(function (s) {
      s.classList.remove('active'); s.setAttribute('aria-expanded', 'false');
    });
    document.documentElement.removeAttribute('data-world');
    document.documentElement.classList.remove('world-lock');
    document.documentElement.style.removeProperty('--bar-h');
    document.documentElement.style.removeProperty('--bar-half');
  }
  function toggle(slice) {
    if (openSlice === slice) { closeOpen(); return; }
    closeOpen();
    setBar();
    openSlice = slice;
    quilt.classList.add('open');
    slices.forEach(function (s) {
      var on = s === slice;
      s.classList.toggle('active', on);
      s.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    document.documentElement.setAttribute('data-world', slice.getAttribute('data-world'));
    document.documentElement.classList.add('world-lock');
  }
  slices.forEach(function (s) {
    s.addEventListener('click', function () { toggle(s); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openSlice) closeOpen(); });
})();''' + "\n</script>\n" + "<script>\n" + r'''function initDreamQuilt(quilt, canvas) {
  // Dreamscape liquid-dimensional seam v5: THE QUILT.
  //
  // v3/v4 ran one WebGL engine per pair of worlds (own canvas, context,
  // textures and loop per band). v5 is a single engine for the whole
  // page: one context, one shader, one clock. The worlds form a grid of
  // cells whose rectangles are measured from the DOM layout, so the
  // seam effect is native to the grid: every pair of abutting cells
  // shares a liquid seam, horizontally AND vertically, including the
  // cross-junction where four worlds meet. Adding worlds is now data:
  // more slices in the grid, more cells in the atlas, no new engine.
  //
  // The per-seam math is the v3 math untouched -- same wave/slope
  // functions, same 0.055 band falloff, same refraction and glow terms,
  // same per-world stage framing (coverUv, focal 0.5/0.68, 1.15
  // overscan), same drift patterns (alternating by cell, as A/B did),
  // same exponential clock (tau ~190ms). What changed is the geometry
  // model: a split scalar became per-cell rectangles easing toward
  // measured targets on that same clock, and the two textures became
  // one packed atlas.
  //
  // Mobile budget, deliberate:
  // - One context and one rAF for the whole page (was: one per pair).
  // - Atlas cells cap at 1024px on small screens (2048 desktop), and
  //   the packer picks the shelf budget with the smallest POT area.
  // - DPR step-down [2, 1.75, 1.5] on sustained slow frames, as v4.
  // - IntersectionObserver + visibility gating, as v4: an off-screen
  //   quilt costs nothing. The rAF watchdog is kept too.
  // - Texture sources are read from each slice's own <img> (the v4
  //   lesson: no hardcoded art paths, ever).
  //
  // v6 (2026-10-28): a WebGL2 path runs alongside the atlas. One
  // texture per world at native size (SRGB8_ALPHA8), so quality no
  // longer dilutes as worlds are added and no packing budget can
  // starve a texture-capped device; samples arrive linear, so seam
  // blends stop dipping dark (the gamma-space mix was darkening
  // every seam midpoint), and highp fragment precision is
  // guaranteed. The seam math is untouched. WebGL1-only devices
  // run the v5 atlas engine exactly as before.
  if (!quilt || !canvas) return;
  var slices = Array.prototype.slice.call(quilt.querySelectorAll('.slice'));
  var N = slices.length, MAXC = 12;
  if (N < 2 || N > MAXC) return;

  var CTX = { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'low-power' };
  var gl = null, isGL2 = false;
  try { gl = canvas.getContext('webgl2', CTX); if (gl) isGL2 = true; } catch (e) { gl = null; }
  if (!gl) { try { gl = canvas.getContext('webgl', CTX); } catch (e) { gl = null; } }
  if (!gl) return;

  // Dialect ladder. es3 = the WebGL2 dialect (ES 3.00 shaders,
  // per-world textures, linear blending). If anything in it fails --
  // too few texture units, or a shader construct a driver rejects --
  // the engine steps down to the ES 1.00 atlas dialect INSIDE the
  // same context (tryProgram below) instead of dying to the DOM
  // fallback. v6.0 shipped without the middle rung: ANGLE rejected
  // the ES 3.00 fragment shader and the whole quilt went dark.
  var es3 = isGL2 && gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= N;
  var mode = 'none';
  var VERT = '', FRAG = '';
  function buildShaders() {
    VERT = es3
      ? '#version 300 es\nin vec2 aPos;out vec2 vUv;void main(){vUv=aPos*0.5+0.5;gl_Position=vec4(aPos,0.0,1.0);}'
      : 'attribute vec2 aPos;varying vec2 vUv;void main(){vUv=aPos*0.5+0.5;gl_Position=vec4(aPos,0.0,1.0);}';
    var OUTC = es3 ? 'fragColor' : 'gl_FragColor';

  // Fragment shader, assembled in JS so the four seam sides (L,R,T,B)
  // are emitted as straight-line code with literal indices -- no
  // dynamic array indexing beyond loop indices anywhere.
  var F = [];
  if (es3) {
    F.push(
      '#version 300 es',
      'precision highp float;',
      'in vec2 vUv;',
      'out vec4 fragColor;',
      'uniform sampler2D uTex[' + MAXC + '];'
    );
  } else {
    F.push(
      'precision mediump float;',
      'varying vec2 vUv;',
      'uniform sampler2D uAtlas;',
      'uniform vec2 uAtlasSize;'
    );
  }
  F.push(
    'uniform float uTime;',
    'uniform float uBand;',
    'uniform float uQA;', // quilt aspect (width / height, CSS px)
    'uniform float uBw;', // canvas backing width in device px: seam shading scale
    'uniform float uCount;',
    'uniform vec4 uVis;', // visible region of the canvas (GL uv) -- off-view fragments exit cheap
    'uniform vec4 uRect[' + MAXC + '];', // cell rects, page space (x0, y0, x1, y1), y down
    'uniform vec4 uUVR[' + MAXC + '];', // atlas sub-rect per cell (scaleX, scaleY, offX, offY)
    'uniform float uTA[' + MAXC + '];', // texture aspect per cell
    'uniform vec4 uNbr[' + MAXC + '];', // neighbour cell index per side (L, R, T, B), -1 none
    'uniform vec4 uAct[' + MAXC + '];', // seam activity per side (L, R, T, B)
    'uniform vec4 uPhase[' + MAXC + '];', // per-edge wave phase per side -- an edge property,
    'uniform vec4 uTempo[' + MAXC + '];', // per-edge tempo per side -- identical from both
    'uniform vec4 uAmp[' + MAXC + '];', // per-edge amplitude per side -- sides or seams tear
    'vec2 coverUv(vec2 local, float ta, float va){',
    '  vec2 f = vec2(0.5, 0.68);',
    '  float r = va / ta;',
    '  vec2 u = local;',
    '  if (r >= 1.0) { float vf = 1.0 / r; u = vec2(local.x, f.y * (1.0 - vf) + local.y * vf); }',
    '  else { u = vec2(f.x * (1.0 - r) + local.x * r, local.y); }',
    '  return f + (u - f) / 1.15;',
    '}'
  );
  if (es3) {
    // Per-world textures: the cover uv IS the texture uv, and
    // CLAMP_TO_EDGE on a world's own texture smears its edge pixels
    // -- the v3 melt, restored by construction rather than by an
    // inset clamp. textureGrad with explicit gradients keeps
    // sampling well-defined inside the divergent per-side branches.
    // The sampler branches use LITERAL indices: indexing a sampler
    // array with a loop index is legal ES 3.00 on paper, but ANGLE
    // (Chrome's and Safari's WebGL translator alike) rejects it --
    // "array index for samplers must be constant integral
    // expressions" -- which is what killed v6.0 in the field.
    // Textures are SRGB8_ALPHA8, so samples arrive LINEAR: the seam
    // mixes stop dipping dark, and srgbEncode restores the display
    // curve once at the end.
    // v6.4 (2026-10-28): the sampler's gradients are FIXED, not
    // hardware-inferred. dFdx/dFdy are computed over 2x2 fragment
    // quads; a quad straddling a cell boundary mixes UVs from two
    // texture spaces, the inferred gradient explodes, and those
    // fragments sample the coarsest mip -- the whole texture
    // averaged -- drawing a straight line of average colour along
    // the boundary (bright over dark content, dark over bright).
    // It surfaced when the quilt grew to six worlds and the new
    // boundaries landed on straddling parities. Telling the
    // sampler a fixed fine gradient removes the inference; Adam
    // judged the result perfect on his phone (the ?diag=7 test)
    // and chose it as the shipping version.
    var swLines = [
      'vec3 sampleWorld(int idx, vec2 uv){',
      '  vec2 gx = vec2(0.001, 0.0); vec2 gy = vec2(0.0, 0.001);'
    ];
    for (var wi = 0; wi < MAXC; wi++) {
      swLines.push('  if (idx == ' + wi + ') return textureGrad(uTex[' + wi + '], uv, gx, gy).rgb;');
    }
    swLines.push('  return vec3(0.0);', '}');
    F.push.apply(F, swLines);
    F.push(
      'vec3 srgbEncode(vec3 c){',
      '  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));',
      '}'
    );
  } else {
    // Per-cell CLAMP_TO_EDGE inside the atlas. v3/v4 gave each world
    // its own texture, so samples pushed past the edge by the wave,
    // drift or refraction clamped to the world's edge pixels -- that
    // clamp IS the melt. In the atlas, past a cell's sub-rect lies
    // empty padding (black), which showed as a dark band at every
    // seam. Clamping the final sample to the sub-rect restores it.
    F.push(
      'vec3 sampleCell(vec2 uv, vec4 rect){',
      '  vec2 suv = uv * rect.xy + rect.zw;',
      '  vec2 pad = vec2(0.6) / uAtlasSize;',
      '  suv = clamp(suv, rect.zw + pad, rect.zw + rect.xy - pad);',
      '  return texture2D(uAtlas, suv).rgb;',
      '}'
    );
  }
  F.push(
    // The v3 waveform, unchanged -- but each edge runs it with its own
    // phase and tempo, so the seams no longer crest in lockstep. The
    // parameters belong to the EDGE (the unordered pair of cells), so
    // both sides compute the identical line and the seam cannot tear.
    'float waveP(float s, float t, float ph, float tm){',
    '  float tt = t * tm;',
    '  return 0.011 * sin(6.9 * s - tt * 0.70 + ph)',
    '       + 0.006 * sin(13.7 * s + tt * 0.42 + 1.7 + ph)',
    '       + 0.0025 * sin(27.0 * s - tt * 0.24 + 4.1 + ph);',
    '}',
    'float slopeP(float s, float t, float ph, float tm){',
    '  float tt = t * tm;',
    '  return 0.011 * 6.9 * cos(6.9 * s - tt * 0.70 + ph)',
    '       + 0.006 * 13.7 * cos(13.7 * s + tt * 0.42 + 1.7 + ph)',
    '       + 0.0025 * 27.0 * cos(27.0 * s - tt * 0.24 + 4.1 + ph);',
    '}',
    'float envW(float s){', // corner taper: full melt mid-edge, zero at the ends
    '  return smoothstep(0.0, 0.16, s) * smoothstep(1.0, 0.84, s);',
    '}',
    'vec2 driftFor(float idx, float t){',
    '  float ph = idx * 1.93;', // per-world phase: diagonal twins no longer drift together
    '  if (mod(idx, 2.0) < 0.5) return vec2(sin(t * 0.33 + ph), sin(t * 0.23 + 1.3 + ph)) * 0.020;',
    '  return vec2(sin(t * 0.19 + 2.1 + ph), sin(t * 0.27 + 0.4 + ph)) * 0.012;',
    '}',
    'void main(){',
    '  if (vUv.x < uVis.x || vUv.x > uVis.z || vUv.y < uVis.y || vUv.y > uVis.w) {',
    '    ' + OUTC + ' = vec4(0.0, 0.0, 0.0, 1.0); return;',
    '  }',
    '  vec2 p = vec2(vUv.x, 1.0 - vUv.y);', // page space: y down
    '  float t = uTime;',
    '  int ci = -1;',
    '  vec4 cr = vec4(0.0); vec4 cuv = vec4(0.0); float cta = 1.0;',
    '  vec4 nbr = vec4(-1.0); vec4 act4 = vec4(0.0);',
    '  vec4 phT = vec4(0.0); vec4 tmT = vec4(1.0); vec4 amT = vec4(1.0);',
    '  for (int i = 0; i < ' + MAXC + '; i++) {',
    '    if (float(i) >= uCount) break;',
    '    vec4 r = uRect[i];',
    '    if (p.x >= r.x && p.x <= r.z && p.y >= r.y && p.y <= r.w) {',
    '      ci = i; cr = r; cuv = uUVR[i]; cta = uTA[i]; nbr = uNbr[i]; act4 = uAct[i];',
    '      phT = uPhase[i]; tmT = uTempo[i]; amT = uAmp[i];',
    '    }',
    '  }',
    '  if (ci < 0) { ' + OUTC + ' = vec4(0.0, 0.0, 0.0, 1.0); return; }',
    '  vec2 cellSize = max(cr.zw - cr.xy, vec2(0.0001));',
    // Stage-local coords are built in GL orientation (y UP): coverUv
    // and its focal point are defined in that space (as in v3/v4, whose
    // locals came from vUv). Building local from page-space y-down
    // renders every world upside-down -- caught on the live page.
    '  vec2 local = vec2((p.x - cr.x) / cellSize.x, 1.0 - (p.y - cr.y) / cellSize.y);',
    '  float breathe = 1.0 + 0.2 * sin(t * 0.31 + 0.8);',
    '  vec2 refrSum = vec2(0.0);',
    // Interior fast path: beyond 0.10 of every edge, the seam terms
    // contribute under ~0.4% luminance (the band falloff sees to
    // that), so the per-side seam work is skipped entirely. Most of
    // the quilt is interior -- this is what keeps full DPR affordable.
    '  float edgeDist = min(min(p.x - cr.x, cr.z - p.x), min(p.y - cr.y, cr.w - p.y));',
    '  bool nearSeam = edgeDist < 0.10;'
  );
  var COMP = ['x', 'y', 'z', 'w'];
  // Per-side seam pre-pass: signed distance to the displaced edge line
  // (positive inside this cell), band falloff, slope, refraction vector.
  // Geometry mirrors v3: for a vertical seam the wave runs on uv.y
  // (GL-up, hence 1.0 - p.y), for a horizontal seam on uv.x.
  // The wave is parameterised by SEGMENT-LOCAL s (0..1 along this
  // cell's own edge) and tapered to zero at the segment ends. In the
  // quilt, four edges meet at the centre cross; with the old global
  // parameter each edge arrived at the cross at a different wave
  // value, so the boundary line jumped -- a visible ledge where the
  // four worlds meet. Zero displacement at every corner makes all
  // edges agree at the corners by construction, while mid-edge (most
  // of every seam) keeps the full v3 melt. Neighbours sharing an
  // edge extent compute the identical seg, so the line still cannot
  // tear.
  var GEO = [
    { pre: 'segS = 1.0 - (p.y - cr.y) / cellSize.y; lnS = cr.x + waveP(segS, t, phS, tmS) * envW(segS) * actS * amS; dS = p.x - lnS; slS = slopeP(segS, t, phS, tmS) * envW(segS) * amS;',
      post: 'rfS = vec2(-slS * 0.012 * bFS, 0.0);' },
    { pre: 'segS = 1.0 - (p.y - cr.y) / cellSize.y; lnS = cr.z + waveP(segS, t, phS, tmS) * envW(segS) * actS * amS; dS = lnS - p.x; slS = slopeP(segS, t, phS, tmS) * envW(segS) * amS;',
      post: 'rfS = vec2(slS * 0.012 * bFS, 0.0);' },
    { pre: 'segS = (p.x - cr.x) / cellSize.x; lnS = cr.y + waveP(segS, t, phS, tmS) * envW(segS) * actS * amS; dS = p.y - lnS; slS = slopeP(segS, t, phS, tmS) * envW(segS) * amS;',
      post: 'rfS = vec2(0.0, slS * 0.012 * bFS);' },
    { pre: 'segS = (p.x - cr.x) / cellSize.x; lnS = cr.w + waveP(segS, t, phS, tmS) * envW(segS) * actS * amS; dS = lnS - p.y; slS = slopeP(segS, t, phS, tmS) * envW(segS) * amS;',
      post: 'rfS = vec2(0.0, -slS * 0.012 * bFS);' }
  ];
  // The side placeholder is a word-final capital S (segS, lnS, dS,
  // slS, rfS, bFS...). A blind split on 'S' also eats the S inside
  // 'cellSize', emitting 'cell0ize' -- an undeclared identifier that
  // fails the whole shader compile and silently drops the page to
  // the DOM fallback. Replace only an S NOT followed by a lowercase
  // letter, which is every placeholder and nothing else.
  function subS(str, s) { return str.replace(/S(?![a-z])/g, String(s)); }
  for (var s = 0; s < 4; s++) {
    F.push(
      '  float nj' + s + ' = nbr.' + COMP[s] + ';',
      '  float act' + s + ' = act4.' + COMP[s] + ';',
      '  float ph' + s + ' = phT.' + COMP[s] + ';',
      '  float tm' + s + ' = tmT.' + COMP[s] + ';',
      '  float am' + s + ' = amT.' + COMP[s] + ';',
      '  vec4 nr' + s + ' = vec4(0.0); vec4 nuv' + s + ' = vec4(0.0); float nta' + s + ' = 1.0; float has' + s + ' = 0.0;',
      '  for (int j = 0; j < ' + MAXC + '; j++) {',
      '    if (float(j) >= uCount) break;',
      '    if (abs(float(j) - nj' + s + ') < 0.5) { nr' + s + ' = uRect[j]; nuv' + s + ' = uUVR[j]; nta' + s + ' = uTA[j]; has' + s + ' = 1.0; }',
      '  }',
      '  float ln' + s + ' = 0.0; float d' + s + ' = 1000.0; float bF' + s + ' = 0.0; float sl' + s + ' = 0.0; float seg' + s + ' = 0.0; vec2 rf' + s + ' = vec2(0.0);',
      '  if (nearSeam && has' + s + ' > 0.5 && act' + s + ' > 0.001) {',
      '    ' + subS(GEO[s].pre, s).replace(/act\d/g, 'act' + s),
      '    bF' + s + ' = exp(-abs(d' + s + ') / uBand) * act' + s + ';',
      '    ' + subS(GEO[s].post, s),
      '    refrSum += rf' + s + ';',
      '  }'
    );
  }
  F.push(
    '  vec2 drift = driftFor(float(ci), t);',
    '  float va = cellSize.x * uQA / cellSize.y;',
    '  vec2 ouv = coverUv(local, cta, va) + drift + refrSum * breathe;',
    '  vec3 col = ' + (es3 ? 'sampleWorld(ci, ouv)' : 'sampleCell(ouv, cuv)') + ';'
  );
  for (var s2 = 0; s2 < 4; s2++) {
    F.push(
      '  if (nearSeam && has' + s2 + ' > 0.5 && act' + s2 + ' > 0.001) {',
      '    vec2 nsz' + s2 + ' = max(nr' + s2 + '.zw - nr' + s2 + '.xy, vec2(0.0001));',
      '    vec2 nl' + s2 + ' = vec2((p.x - nr' + s2 + '.x) / nsz' + s2 + '.x, 1.0 - (p.y - nr' + s2 + '.y) / nsz' + s2 + '.y);',
      '    float nva' + s2 + ' = nsz' + s2 + '.x * uQA / nsz' + s2 + '.y;',
      '    vec2 nuv2_' + s2 + ' = coverUv(nl' + s2 + ', nta' + s2 + ', nva' + s2 + ') + driftFor(nj' + s2 + ', t) + rf' + s2 + ' * 1.6 * breathe;',
      '    vec3 ncol' + s2 + ' = ' + (es3 ? 'sampleWorld(int(nj' + s2 + ' + 0.5), nuv2_' + s2 + ')' : 'sampleCell(nuv2_' + s2 + ', nuv' + s2 + ')') + ';',
      '    col = mix(ncol' + s2 + ', col, smoothstep(-0.0015, 0.0015, d' + s2 + '));',
      '    col += clamp(sl' + s2 + ', -1.0, 1.0) * bF' + s2 + ' * 0.13;',
      '    col += exp(-abs(d' + s2 + ') * uBw * 0.28) * 0.08 * act' + s2 + ';',
      '    col -= exp(-abs(d' + s2 + ' - 4.5 / uBw) * uBw * 0.20) * 0.0 * act' + s2 + ';', // v6.2: groove zeroed — bisection (2026-10-28) convicted it of the straight centre line; slope light + glow keep the dimension
      '  }'
    );
  }
  F.push('  ' + OUTC + ' = vec4(' + (es3 ? 'srgbEncode(col)' : 'col') + ', 1.0);', '}');
    FRAG = F.join('\n');
  }

  function shader(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  }
  function tryProgram() {
    buildShaders();
    var vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    var p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return null; }
    return p;
  }
  var prog = tryProgram();
  if (!prog && es3) { es3 = false; prog = tryProgram(); }
  if (!prog) return;
  mode = es3 ? 'webgl2' : (isGL2 ? 'webgl2-es1' : 'webgl1');
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  var U = {};
  ['uAtlas', 'uAtlasSize', 'uTime', 'uBand', 'uQA', 'uBw', 'uCount', 'uVis'].forEach(function (name) {
    U[name] = gl.getUniformLocation(prog, name);
  });
  U.uRect = gl.getUniformLocation(prog, 'uRect[0]');
  U.uUVR = gl.getUniformLocation(prog, 'uUVR[0]');
  U.uTA = gl.getUniformLocation(prog, 'uTA[0]');
  U.uNbr = gl.getUniformLocation(prog, 'uNbr[0]');
  U.uAct = gl.getUniformLocation(prog, 'uAct[0]');
  U.uPhase = gl.getUniformLocation(prog, 'uPhase[0]');
  U.uTempo = gl.getUniformLocation(prog, 'uTempo[0]');
  U.uAmp = gl.getUniformLocation(prog, 'uAmp[0]');
  gl.uniform1i(U.uAtlas, 0);
  gl.uniform1f(U.uBand, 0.055);
  gl.uniform1f(U.uBw, 1600);
  gl.uniform1f(U.uCount, N);

  var anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') ||
                 gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  var maxAniso = anisoExt ? gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  var maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

  function nextPow2(v) { var p = 1; while (p < v) p *= 2; return p; }

  // ---- Atlas: every world packed into ONE texture -------------------
  var atlasTex = null;
  var texReady = false;   // set by whichever texture path uploaded
  var cellUV = [];   // per cell: [sx, sy, ox, oy]
  var cellTA = [];   // per cell: natural aspect
  function buildAtlas() {
    // Atlas resolution follows the DISPLAY, not a screen-size guess
    // (the old 1024 cap starved landscape tablets/phones and read as
    // a filtering regression). A cell can be as wide as the whole
    // quilt (single-column portrait), so size for quilt width x DPR
    // with headroom; the attempt loop still shrinks if the packed
    // atlas would exceed texture limits.
    var dprNeed = Math.min(window.devicePixelRatio || 1, 2);
    var need = Math.ceil((quilt.clientWidth || 1200) * dprNeed * 1.1);
    var cellMax = Math.max(1024, Math.min(2048, need));
    var PAD = 16;
    var sized = slices.map(function (el, idx) {
      var img = el.querySelector('img');
      return { idx: idx, img: img, nw: img.naturalWidth, nh: img.naturalHeight };
    });
    // Fit, don't halve: try full resolution first across several
    // shelf budgets; if no packing fits the device's texture limit,
    // step the cell size down gently (0.85, 0.72, ...) and retry.
    // The old loop halved cellMax twice when the naive packing
    // overflowed, which baked every world at ~512px on tablets
    // whose GPUs cap textures at 2048-4096px -- the whole quilt
    // then upscaled into mosaic blocks.
    var cap = Math.min(8192, maxTexSize);
    var scales = [1, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35];
    for (var attempt = 0; attempt < scales.length; attempt++) {
      var cm = Math.max(256, Math.floor(cellMax * scales[attempt]));
      var best = null;
      [cm, Math.floor(cm * 1.5), cm * 2, cm * 3, cm * 4].forEach(function (budget) {
        var x = 0, y = 0, rowH = 0, usedW = 0;
        var items = sized.map(function (it) {
          var sc = Math.min(1, cm / Math.max(it.nw, it.nh));
          var dw = Math.max(2, Math.round(it.nw * sc)), dh = Math.max(2, Math.round(it.nh * sc));
          if (x > 0 && x + dw > budget) { x = 0; y += rowH + PAD; rowH = 0; }
          var rec = { idx: it.idx, img: it.img, x: x, y: y, w: dw, h: dh };
          x += dw + PAD;
          if (x - PAD > usedW) usedW = x - PAD;
          if (dh > rowH) rowH = dh;
          return rec;
        });
        var usedH = y + rowH;
        var AW = nextPow2(usedW), AH = nextPow2(usedH);
        if (AW > cap || AH > cap) return; // infeasible at this budget
        var score = AW * AH, tie = Math.max(AW, AH);
        if (!best || score < best.score || (score === best.score && tie < best.tie)) {
          best = { items: items, AW: AW, AH: AH, score: score, tie: tie };
        }
      });
      if (best || attempt === scales.length - 1) {
        if (!best) { // last resort: smallest scale, widest shelf
          var x2 = 0, y2 = 0, rowH2 = 0, usedW2 = 0;
          var items2 = sized.map(function (it) {
            var sc2 = Math.min(1, cm / Math.max(it.nw, it.nh));
            var dw2 = Math.max(2, Math.round(it.nw * sc2)), dh2 = Math.max(2, Math.round(it.nh * sc2));
            if (x2 > 0 && x2 + dw2 > cm * 4) { x2 = 0; y2 += rowH2 + PAD; rowH2 = 0; }
            var rec2 = { idx: it.idx, img: it.img, x: x2, y: y2, w: dw2, h: dh2 };
            x2 += dw2 + PAD;
            if (x2 - PAD > usedW2) usedW2 = x2 - PAD;
            if (dh2 > rowH2) rowH2 = dh2;
            return rec2;
          });
          best = { items: items2, AW: nextPow2(usedW2), AH: nextPow2(y2 + rowH2), score: 0, tie: 0 };
        }
        var cv = document.createElement('canvas');
        cv.width = best.AW; cv.height = best.AH;
        var ctx = cv.getContext('2d');
        cellUV = new Array(N); cellTA = new Array(N);
        best.items.forEach(function (it) {
          ctx.drawImage(it.img, it.x, it.y, it.w, it.h);
          cellUV[it.idx] = [it.w / best.AW, it.h / best.AH, it.x / best.AW, 1 - (it.y + it.h) / best.AH];
          cellTA[it.idx] = it.img.naturalWidth / it.img.naturalHeight;
        });
        if (atlasTex) gl.deleteTexture(atlasTex);
        atlasTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        var IFMT = isGL2 ? gl.RGBA : gl.RGB; // ES 3.00 contexts take the sized-friendly form
        gl.texImage2D(gl.TEXTURE_2D, 0, IFMT, IFMT, gl.UNSIGNED_BYTE, cv);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (anisoExt && maxAniso > 1) gl.texParameteri(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxAniso));
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform2f(U.uAtlasSize, best.AW, best.AH);
        texReady = true;
        return true;
      }
    }
    return false;
  }

  // ---- WebGL2: one texture per world, native size, sRGB ------------
  // No packing, no budget staircase, no shared cap: each world is
  // uploaded once at its natural resolution, so adding worlds never
  // dilutes the ones already there. SRGB8_ALPHA8 makes the GPU hand
  // the shader linear values; the seam mixes then average light the
  // way light actually averages.
  var worldTex = [];
  function buildWorldTextures() {
    cellUV = new Array(N); cellTA = new Array(N);
    for (var i = 0; i < N; i++) {
      var img = slices[i].querySelector('img');
      if (!img || !img.naturalWidth) return false;
      var tx = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (anisoExt && maxAniso > 1) gl.texParameteri(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxAniso));
      gl.generateMipmap(gl.TEXTURE_2D);
      worldTex.push(tx);
      cellUV[i] = [1, 1, 0, 0];   // draw() still uploads uUVR; unused by the GL2 shader
      cellTA[i] = img.naturalWidth / img.naturalHeight;
    }
    var loc = gl.getUniformLocation(prog, 'uTex[0]');
    var arr = [];
    for (var k = 0; k < MAXC; k++) arr.push(k < N ? k : 0);
    gl.uniform1iv(loc, arr);
    gl.activeTexture(gl.TEXTURE0);
    texReady = true;
    return true;
  }
  function buildTextures() { return es3 ? buildWorldTextures() : buildAtlas(); }

  // ---- Cell geometry: measured rects, eased on the v3 clock ---------
  var home = [], target = [], cur = [], nbrs = [];
  var quiltW = 0, quiltH = 0;
  function clamp01(v) { return Math.min(1, Math.max(0, v)); }
  function measureLayout() {
    var q = quilt.getBoundingClientRect();
    if (!q.width || !q.height) return false;
    quiltW = q.width; quiltH = q.height;
    home = slices.map(function (el) {
      var r = el.getBoundingClientRect();
      return [
        clamp01((r.left - q.left) / q.width), clamp01((r.top - q.top) / q.height),
        clamp01((r.right - q.left) / q.width), clamp01((r.bottom - q.top) / q.height)
      ];
    });
    // Neighbours from the settled layout: cells whose home rects abut
    // within a tolerance, with real overlap on the cross axis.
    nbrs = home.map(function () { return [-1, -1, -1, -1]; });
    for (var i = 0; i < N; i++) {
      for (var j = 0; j < N; j++) {
        if (i === j) continue;
        var a = home[i], b = home[j];
        var ovY = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        var ovX = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
        if (Math.abs(a[2] - b[0]) < 0.01 && ovY > 0.05) nbrs[i][1] = j; // j right of i
        if (Math.abs(a[0] - b[2]) < 0.01 && ovY > 0.05) nbrs[i][0] = j; // j left of i
        if (Math.abs(a[3] - b[1]) < 0.01 && ovX > 0.05) nbrs[i][3] = j; // j below i
        if (Math.abs(a[1] - b[3]) < 0.01 && ovX > 0.05) nbrs[i][2] = j; // j above i
      }
    }
    if (!quilt.classList.contains('open')) {
      gridNbrs = nbrs.map(function (r) { return r.slice(); });
    }
    return true;
  }
  function computeTargets() {
    target = home.map(function (h) { return h.slice(); });
    if (!quilt.classList.contains('open')) return;
    var ai = -1;
    slices.forEach(function (el, i) { if (el.classList.contains('active')) ai = i; });
    if (ai < 0) return;
    for (var i = 0; i < N; i++) {
      if (i === ai) { target[i] = [0, 0, 1, 1]; continue; }
      // Collapse the other worlds onto the quilt edge nearest their
      // home, keeping the cross-axis span, so a close re-opens them
      // from that edge -- the v3 split-parking behaviour, generalised.
      var h = home[i];
      var cx = (h[0] + h[2]) / 2, cy = (h[1] + h[3]) / 2;
      if (Math.abs(cx - 0.5) >= Math.abs(cy - 0.5)) {
        var ex = cx < 0.5 ? 0 : 1;
        target[i] = [ex, h[1], ex, h[3]];
      } else {
        var ey = cy < 0.5 ? 0 : 1;
        target[i] = [h[0], ey, h[2], ey];
      }
    }
  }
  // The quilt canvas is ~124vh tall but only ~100vh is ever on
  // screen: fragments outside the visible region exit at the top of
  // the shader instead of paying for the seam machinery.
  var vis = [0, 0, 1, 1];
  function updateVis() {
    var r = quilt.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var M = 0.03;
    var x0 = Math.max(0, -r.left / r.width - M), x1 = Math.min(1, (window.innerWidth - r.left) / r.width + M);
    var yt = Math.max(0, -r.top / r.height - M), yb = Math.min(1, (window.innerHeight - r.top) / r.height + M);
    vis = [x0, 1 - yb, x1, 1 - yt]; // GL uv: y up
  }
  window.addEventListener('scroll', updateVis, { passive: true });
  function retarget() {
    resize();
    if (!measureLayout()) return;
    computeTargets();
    updateVis();
    if (quilt.classList.contains('open')) fixedTop = quilt.getBoundingClientRect().top;
  }
  function smoothstepJS(e0, e1, x) {
    var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  // Per-edge character: an edge is the unordered pair of cells, so a
  // hash of the pair gives both sides the same phase/tempo/amplitude
  // (the seam line is one physical thing, computed identically from
  // either cell). Tap impulses ride on top: poking a world swells its
  // edges, decaying over ~2s like a disturbed membrane settling.
  function edgeKey(i, j) { return Math.min(i, j) * 16 + Math.max(i, j); }
  function edgeHash(key, salt) {
    var h = Math.sin(key * 127.1 + salt * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function edgeParams(i, j) {
    var key = edgeKey(i, j);
    return {
      key: key,
      ph: edgeHash(key, 1) * 6.2832,
      tm: 0.92 + edgeHash(key, 2) * 0.16,
      amp: 0.85 + edgeHash(key, 3) * 0.3
    };
  }
  var impulses = {}; // edgeKey -> tSec of last poke
  var lastOpenIdx = -1;
  var gridNbrs = []; // adjacency from the closed layout (the true grid)
  function pokeEdges(cellIdx) {
    if (cellIdx < 0 || !gridNbrs[cellIdx]) return;
    gridNbrs[cellIdx].forEach(function (j) {
      if (j >= 0) impulses[edgeKey(cellIdx, j)] = tSec;
    });
  }
  function activities() {
    // Per side: the seam calms as either side's across-extent parks at
    // an edge -- v3's edge factor, computed from the eased rects.
    var acts = [];
    for (var i = 0; i < N; i++) {
      var a = cur[i], out = [0, 0, 0, 0];
      for (var s = 0; s < 4; s++) {
        var j = nbrs[i] ? nbrs[i][s] : -1;
        if (j < 0 || !cur[j] || !a) continue;
        var b = cur[j], v;
        if (s === 0 || s === 1) {
          var ovY = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
          v = smoothstepJS(0, 0.07, Math.min(a[2] - a[0], b[2] - b[0])) * smoothstepJS(0, 0.05, ovY);
        } else {
          var ovX = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
          v = smoothstepJS(0, 0.07, Math.min(a[3] - a[1], b[3] - b[1])) * smoothstepJS(0, 0.05, ovX);
        }
        out[s] = v;
      }
      acts.push(out[0], out[1], out[2], out[3]);
    }
    return acts;
  }

  // ---- Loop machinery: ported from v4, now singular ------------------
  var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var dprSteps = [2, 1.75, 1.5], stepIdx = 0;
  var inView = true, running = false, raf = 0, lastTs = 0, tSec = 0;
  var lastTickAt = 0, lastRafAt = 0, intervalDriver = null;
  var ftSum = 0, ftCount = 0;
  var TAU = 0.19;
  var quiltOffset = 0;     // FLIP counter-shift for the close drop
  var fixedTop = 0;        // quilt's viewport top while open (recorded)
  var needsRetarget = false;
  var ready = false;

  function resize() {
    var w = quilt.clientWidth, h = quilt.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, dprSteps[stepIdx]);
    var bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw; canvas.height = bh;
      gl.viewport(0, 0, bw, bh);
      if (U.uBw) gl.uniform1f(U.uBw, bw);
    }
  }
  function animating() {
    if (quiltOffset !== 0) return true;
    for (var i = 0; i < N; i++) {
      if (!cur[i] || !target[i]) return true;
      for (var c = 0; c < 4; c++) {
        if (Math.abs(target[i][c] - cur[i][c]) > 0.0015) return true;
      }
    }
    return false;
  }
  var rectBuf = new Float32Array(MAXC * 4);
  var uvBuf = new Float32Array(MAXC * 4);
  var taBuf = new Float32Array(MAXC);
  var nbrBuf = new Float32Array(MAXC * 4);
  var actBuf = new Float32Array(MAXC * 4);
  var phaseBuf = new Float32Array(MAXC * 4);
  var tempoBuf = new Float32Array(MAXC * 4);
  var ampBuf = new Float32Array(MAXC * 4);
  function draw(time) {
    if (!texReady || !cur.length) return;
    var i, c;
    for (i = 0; i < N; i++) {
      for (c = 0; c < 4; c++) {
        rectBuf[i * 4 + c] = cur[i][c];
        uvBuf[i * 4 + c] = cellUV[i][c];
        var j = nbrs[i] ? nbrs[i][c] : -1;
        nbrBuf[i * 4 + c] = j;
        if (j >= 0) {
          var ep = edgeParams(i, j);
          var amp = ep.amp;
          var t0 = impulses[ep.key];
          if (t0 !== undefined) {
            var age = time - t0;
            if (age < 2.5) amp *= 1 + 1.5 * Math.exp(-age / 0.6);
            else delete impulses[ep.key];
          }
          phaseBuf[i * 4 + c] = ep.ph;
          tempoBuf[i * 4 + c] = ep.tm;
          ampBuf[i * 4 + c] = amp;
        } else {
          phaseBuf[i * 4 + c] = 0;
          tempoBuf[i * 4 + c] = 1;
          ampBuf[i * 4 + c] = 0;
        }
      }
      taBuf[i] = cellTA[i];
    }
    // Glue shared edges: two neighbours measure the SAME geometric
    // edge as two independent floats, and they can round a fraction
    // apart -- a fragment in the crack belongs to no cell (the shader
    // paints it black: a straight dark line on the boundary), and
    // offset edges put the two cells' seam lines a hair apart (a
    // bright hairline). Seen on the six-world quilt, 2026-10-28; an
    // overlap epsilon traded one for the other. Instead, average
    // each shared edge into both cells as the rects upload, so the
    // boundary is one identical value by construction. Shader
    // untouched (still v6.2, byte-identical).
    var SIDE_EDGE = [0, 2, 1, 3], OPP_EDGE = [2, 0, 3, 1];
    for (i = 0; i < N; i++) {
      if (!nbrs[i]) continue;
      for (c = 0; c < 4; c++) {
        var j = nbrs[i][c];
        if (j > i) {
          var ea = SIDE_EDGE[c], eb = OPP_EDGE[c];
          var eavg = (rectBuf[i * 4 + ea] + rectBuf[j * 4 + eb]) / 2;
          rectBuf[i * 4 + ea] = eavg;
          rectBuf[j * 4 + eb] = eavg;
        }
      }
    }
    var acts = activities();
    for (i = 0; i < N * 4; i++) actBuf[i] = acts[i];
    gl.uniform1f(U.uTime, time);
    gl.uniform4f(U.uVis, vis[0], vis[1], vis[2], vis[3]);
    gl.uniform1f(U.uQA, quiltW / Math.max(1, quiltH));
    gl.uniform4fv(U.uRect, rectBuf);
    gl.uniform4fv(U.uUVR, uvBuf);
    gl.uniform1fv(U.uTA, taBuf);
    gl.uniform4fv(U.uNbr, nbrBuf);
    gl.uniform4fv(U.uAct, actBuf);
    gl.uniform4fv(U.uPhase, phaseBuf);
    gl.uniform4fv(U.uTempo, tempoBuf);
    gl.uniform4fv(U.uAmp, ampBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function drawStatic() {
    if (!ready) return;
    resize();
    if (!measureLayout()) return;
    computeTargets();
    cur = target.map(function (r) { return r.slice(); });
    draw(0.001);
  }
  function tick(ts) {
    lastTickAt = performance.now();
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.25, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    tSec += dt;
    var k = 1 - Math.exp(-dt / TAU);
    for (var i = 0; i < N; i++) {
      if (!cur[i] || !target[i]) continue;
      for (var c = 0; c < 4; c++) cur[i][c] += (target[i][c] - cur[i][c]) * k;
    }
    if (quiltOffset !== 0) {
      quiltOffset += (0 - quiltOffset) * k;
      if (Math.abs(quiltOffset) < 0.15) {
        quiltOffset = 0;
        quilt.style.transform = '';
        quilt.style.willChange = '';
      } else {
        quilt.style.transform = 'translateY(' + (-quiltOffset).toFixed(1) + 'px)';
      }
    }
    draw(tSec);
    if (!animating() && needsRetarget) {
      needsRetarget = false;
      stepIdx = 0;
      retarget();
    }
    if (dt > 0) { ftSum += dt * 1000; ftCount++; }
    if (ftCount >= 90) {
      if (ftSum / ftCount > 26 && stepIdx < dprSteps.length - 1 && !animating()) { stepIdx++; resize(); }
      ftSum = 0; ftCount = 0;
    }
  }
  function rafFrame(ts) {
    if (!running) return;
    lastRafAt = performance.now();
    tick(ts);
    raf = requestAnimationFrame(rafFrame);
  }
  function startLoop() {
    if (running || mq.matches) return;
    running = true; lastTs = 0;
    raf = requestAnimationFrame(rafFrame);
  }
  function stopLoop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    if (intervalDriver) { clearInterval(intervalDriver); intervalDriver = null; }
  }
  function shouldRun() {
    return ready && !mq.matches && inView && document.visibilityState === 'visible';
  }
  function gate() {
    if (!ready) return;
    if (mq.matches) { stopLoop(); drawStatic(); return; }
    if (shouldRun()) startLoop(); else stopLoop();
  }
  // Watchdog: if rAF stalls on a device while the quilt should be
  // animating, an interval takes over so taps still move the seams.
  setInterval(function () {
    if (!shouldRun() || !running) return;
    var now = performance.now();
    if (now - lastTickAt > 700 && !intervalDriver) {
      intervalDriver = setInterval(function () { tick(performance.now()); }, 50);
    }
    if (intervalDriver && now - lastRafAt <= 700) {
      clearInterval(intervalDriver); intervalDriver = null;
    }
  }, 400);

  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) {
      inView = entries[0].isIntersecting;
      gate();
    }, { threshold: 0.02 }).observe(quilt);
  }
  document.addEventListener('visibilitychange', gate);
  if (mq.addEventListener) mq.addEventListener('change', gate);

  var resizeTimer = 0;
  function onResize() {
    if (animating()) { needsRetarget = true; return; }
    stepIdx = 0;
    retarget();
    if (!quilt.classList.contains('open')) {
      cur = target.map(function (r) { return r.slice(); });
    }
    if (mq.matches) drawStatic();
    else if (ready) draw(tSec); // same cleared-canvas guard as open/close
  }
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(onResize, 120);
    }).observe(quilt);
  }
  window.addEventListener('resize', onResize);

  var rmTimer = null;
  new MutationObserver(function () {
    var nowOpen = quilt.classList.contains('open');
    if (!nowOpen && fixedTop && !mq.matches && ready) {
      // The quilt just teleported back into flow: counter-shift it so
      // this frame renders exactly where the fixed quilt was, then the
      // tick eases the shift away (the v3.1 FLIP, kept).
      var drop = quilt.getBoundingClientRect().top - fixedTop;
      if (drop > 1) {
        quiltOffset = drop;
        quilt.style.willChange = 'transform';
        quilt.style.transform = 'translateY(' + (-drop) + 'px)';
      }
    }
    if (nowOpen) {
      quiltOffset = 0;
      quilt.style.transform = '';
      quilt.style.willChange = '';
    }
    // Physical feedback: opening or closing a world disturbs the
    // membrane along its edges; the swell decays in draw().
    var ai = -1;
    slices.forEach(function (el, i) { if (el.classList.contains('active')) ai = i; });
    if (nowOpen && ai >= 0) { pokeEdges(ai); lastOpenIdx = ai; }
    if (!nowOpen && lastOpenIdx >= 0) { pokeEdges(lastOpenIdx); lastOpenIdx = -1; }
    retarget();
    if (nowOpen) {
      // WebKit settles the fixed open rect (and the iOS viewport)
      // after this synchronous pass; re-derive geometry once it has,
      // so a stale half-height rect cannot stay locked in.
      [120, 400].forEach(function (ms) {
        setTimeout(function () {
          if (quilt.classList.contains('open')) retarget();
        }, ms);
      });
    }
    // Flicker fix: retarget may have resized (cleared) the canvas for
    // the new fixed/in-flow geometry. Repaint synchronously, before
    // the browser composites, so the cleared canvas never shows as a
    // black frame mid-gesture.
    if (ready && !mq.matches) draw(tSec);
    if (!mq.matches || !ready) return;
    var until = performance.now() + 950;
    if (rmTimer) clearInterval(rmTimer);
    rmTimer = setInterval(function () {
      drawStatic();
      if (performance.now() > until) { clearInterval(rmTimer); rmTimer = null; }
    }, 40);
  }).observe(quilt, { attributes: true, attributeFilter: ['class'] });

  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    stopLoop();
    ready = false;
    quilt.classList.remove('gl-live');
    canvas.style.opacity = '0';
  });
  canvas.addEventListener('webglcontextrestored', function () {
    if (buildTextures()) start();
  });

  function start() {
    ready = true;
    retarget();
    cur = target.map(function (r) { return r.slice(); });
    draw(0.001);
    // First successful frame drawn: reveal the canvas over the DOM.
    quilt.style.transform = '';
    quilt.setAttribute('data-gl', mode);
    quilt.classList.add('gl-live');
    canvas.style.opacity = '1';
    gate();
  }

  // Wait for the slices' own images (already loading as DOM <img>s),
  // then pack the atlas and start. Any failure leaves the DOM fallback.
  var pending = 0, failed = false;
  function maybeStart() {
    if (failed || pending > 0 || ready) return;
    try {
      if (buildTextures()) start();
    } catch (e) { /* texture failure: fallback stays, no gl-live */ }
  }
  slices.forEach(function (el) {
    var img = el.querySelector('img');
    if (!img) { failed = true; return; }
    if (img.complete && img.naturalWidth > 0) return;
    if (img.complete && img.naturalWidth === 0) { failed = true; return; }
    pending++;
    img.addEventListener('load', function () { pending--; maybeStart(); });
    img.addEventListener('error', function () { failed = true; });
  });
  maybeStart();
}
initDreamQuilt(document.querySelector('.quilt'), document.querySelector('.quilt canvas.dream-gl'));''' + "\n</script>\n"

# The quilt's grid metrics derive from the slice count itself: the
# stylesheet sizes rows from --rows (pairs) and the portrait column
# from --cells, so adding a pair can never strand a row outside a
# hardcoded grid (the six-world ship did exactly that: CSS still
# declared two rows / four portrait rows and row three was clipped).
_cells = latent_body.count('class="slice"')
latent_body = latent_body.replace(
    '<div class="quilt" id="quilt">',
    '<div class="quilt" id="quilt" style="--rows:%d;--cells:%d">' % ((_cells + 1) // 2, _cells))
page("dreams.html", "Dreamscape — Adam Joseph Laloge",
     "AI artwork directed by Adam Laloge. Worlds are quilted into a single grid, with liquid seams between every pair. Open one and it fills the screen while the page takes on its colors.",
     "dreams.html", latent_body, latent_js)

# ---------- Bookshelf ----------
# List-driven: add one entry per book (title, author, status, blurb) and the
# shelf renders it automatically, grouped onto a shelf per status. `style`
# (spine color, width, height, depth in px) is optional; when omitted it is
# derived deterministically from the title so new books need no design work.
BOOKS = [
    {"t": "Between Two Fires", "a": "Christopher Buehlman", "s": "The bar",
     "b": "The bar, and it is not close. Plague-era France, a disgraced knight, a girl who hears voices, and heaven and hell fighting over both of them in the mud. I measure everything else I read against this one.",
     "style": ("#4a1f1f", 52, 228, 34)},
    {"t": "The Shadow of the Gods", "a": "John Gwynne", "s": "Up next",
     "b": "Norse grimdark: dead gods, and dragons coming back into a world that got used to them being gone. Everyone I trust says the trilogy only gets better from here, so it sits near the front of the line.",
     "style": ("#1f2a44", 56, 224, 36)},
    {"t": "The Rage of Dragons", "a": "Evan Winter", "s": "Up next",
     "b": "A nobody at the bottom of a caste system fights his way up toward a dragon war. It is supposed to move fast and hit hard. When I want momentum over homework, this is the pick.",
     "style": ("#5a2d16", 44, 208, 28)},
    {"t": "The Ruin of Kings", "a": "Jenn Lyons", "s": "Up next",
     "b": "First of A Chorus of Dragons. A thief finds out the life he has been living was stolen from someone else, and the dragons are not set dressing here, they are the center of the whole thing.",
     "style": ("#2e1f3d", 58, 230, 38)},
    {"t": "Of Blood and Fire", "a": "Ryan Cahill", "s": "Up next",
     "b": "The classic shape done straight: a nobody, a wider world, dragon riders. It is also book one of a long series, which is either the selling point or the warning, depending on my schedule.",
     "style": ("#6b3410", 46, 212, 30)},
    {"t": "Gardens of the Moon", "a": "Steven Erikson", "s": "Up next",
     "b": "Malazan, book one. A huge world that explains almost nothing and trusts you to keep up. I have been warned it is the deep end more than once. That is most of the appeal.",
     "style": ("#1c2b26", 60, 226, 40)},
    {"t": "The Darkness That Comes Before", "a": "R. Scott Bakker", "s": "Up next",
     "b": "The darkest thing on this shelf, and Bakker does not flinch from any of it. The dragons are ancient history here, mostly backstory. I am going in with my eyes open.",
     "style": ("#171310", 54, 222, 36)},
]

SHELF_ORDER = ["The bar", "Reading now", "Up next", "Finished"]
SPINE_PALETTE = ["#4a1f1f", "#1f2a44", "#5a2d16", "#2e1f3d", "#6b3410",
                 "#1c2b26", "#171310", "#3d2b18", "#233026", "#33222e",
                 "#26343d", "#402a3a"]

def book_style(b):
    if b.get("style"):
        return b["style"]
    h = zlib.crc32(b["t"].encode("utf-8"))
    return (SPINE_PALETTE[h % len(SPINE_PALETTE)],
            42 + (h >> 4) % 19,      # spine width 42-60px
            206 + (h >> 9) % 27,     # height 206-232px
            28 + (h >> 14) % 13)     # depth 28-40px

def book_html(b, selected=False):
    color, _w, _h, d = book_style(b)
    front = """<span class="cov-front">
            <span class="cov-status">%s</span>
            <span class="cov-title">%s</span>
            <span class="cov-author">%s</span>
          </span>""" % (b["s"], b["t"], b["a"])
    return """        <button type="button" class="cov%s" style="--bd:%dpx;--cov:%s" data-title="%s" data-author="%s" data-status="%s" data-blurb="%s" aria-pressed="%s" aria-label="%s by %s">
          <span class="cov-back"></span>
          <span class="cov-spine"><span class="cov-spine-t">%s</span></span>
          <span class="cov-pages"></span>
          <span class="cov-pages-top"></span>
          %s
          <span class="cov-refl" aria-hidden="true">%s</span>
        </button>""" % (" selected" if selected else "", d, color,
                      b["t"], b["a"], b["s"], b["b"],
                      "true" if selected else "false", b["t"], b["a"],
                      b["t"], front, front)

# Two shelves (Cover Flow each): "Reading" and "To read". A book's status in
# the list decides which shelf it lands on; empty shelves are not rendered.
FLOWS = [("Reading", ["Reading now", "The bar", "Finished"]),
         ("To read", ["Up next"])]

def flow_block(label, books):
    items = "\n".join(book_html(b, selected=(i == 0))
                      for i, b in enumerate(books))
    f = books[0]
    return """    <div class="flow-block">
      <p class="label flow-label">%s</p>
      <div class="panel flow-panel">
      <div class="flow-cap book-detail" aria-live="polite">
        <div class="fc-top">
          <p class="label fc-status bd-status">%s</p>
          <div class="fc-side">
            <span class="fc-count bd-count">1 / %d</span>
            <div class="fc-nav">
              <button class="fc-arrow bd-prev" type="button" aria-label="Previous book">&#8249;</button>
              <button class="fc-arrow bd-next" type="button" aria-label="Next book">&#8250;</button>
            </div>
          </div>
        </div>
        <h2 class="fc-title bd-title">%s</h2>
        <p class="fc-meta">by <span class="bd-author">%s</span></p>
        <p class="fc-blurb bd-blurb">%s</p>
        <div class="fc-progress"><span class="fc-bar bd-bar"></span></div>
      </div>
      <div class="flow-scene">
        <div class="flow-floor" aria-hidden="true"></div>
        <div class="flow-track" tabindex="0" aria-label="%s cover flow">
%s
        </div>
        <p class="flow-hint">Drag or swipe to browse</p>
      </div>
      </div>
    </div>""" % (label, f["s"], len(books), f["t"], f["a"], f["b"], label, items)

_flow_blocks = []
for _label, _statuses in FLOWS:
    _group = [b for _s in _statuses for b in BOOKS if b["s"] == _s]
    if _group:
        _flow_blocks.append(flow_block(_label, _group))

bookshelf_body = """  <section id="bookshelf">
    <p class="label">Bookshelf</p>
    <h1>The bookshelf</h1>
    <p class="section-note">My reading runs to historical horror, dark fantasy, and sci-fi: plagues and dragons, dead gods and far-future wars. Two shelves: what I'm reading, and what is waiting. Drag or swipe through the covers. Tap one to bring it to the front.</p>
%s
    <p class="section-note">The to-read shelf is the shortlist I'm picking between. I haven't started one yet; when I do, it moves to the top shelf.</p>
  </section>""" % "\n".join(_flow_blocks)

BOOKSHELF_JS = """<script>
/* Scroll-era engine, restored 2026-11-17 at Adam's direction: the
   track is a real scroll container again (the v103 virtual-position
   engine was reverted for input inconsistency). The v105 design —
   sizes, panels, captions — is unchanged. */
(function () {
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.flow-block').forEach(function (block) {
    var track = block.querySelector('.flow-track');
    if (!track) return;
    var detail = {
      status: block.querySelector('.bd-status'),
      title: block.querySelector('.bd-title'),
      author: block.querySelector('.bd-author'),
      blurb: block.querySelector('.bd-blurb'),
      count: block.querySelector('.bd-count'),
      bar: block.querySelector('.bd-bar'),
      cap: block.querySelector('.flow-cap')
    };
    var items = Array.prototype.slice.call(track.querySelectorAll('.cov'));
    var centered = -1;

    function select(i) {
      if (i === centered) return;
      centered = i;
      items.forEach(function (x, j) {
        x.classList.toggle('selected', j === i);
        x.setAttribute('aria-pressed', j === i ? 'true' : 'false');
      });
      var b = items[i];
      detail.status.textContent = b.getAttribute('data-status');
      detail.title.textContent = b.getAttribute('data-title');
      detail.author.textContent = b.getAttribute('data-author');
      detail.blurb.textContent = b.getAttribute('data-blurb');
      if (detail.count) detail.count.textContent = (i + 1) + ' / ' + items.length;
      if (detail.bar) detail.bar.style.width = ((i + 1) / items.length * 100) + '%';
      if (detail.cap) { detail.cap.classList.remove('swap'); void detail.cap.offsetWidth; detail.cap.classList.add('swap'); }
    }

    function layout() {
      var mid = track.scrollLeft + track.clientWidth / 2;
      var best = 0, bestDist = Infinity;
      // Pass B physics state (owned by the rAF loop below): the scroll
      // velocity lean, shared by every book and weighted toward the
      // center, and the pointer tilt, which peaks on the centered book.
      var lean = phys ? Math.max(-3.5, Math.min(3.5, svel * 0.06)) : 0;
      items.forEach(function (it, i) {
        var c = it.offsetLeft + it.offsetWidth / 2;
        var off = (c - mid) / it.offsetWidth; // distance from center, in book widths
        var rot = Math.max(-62, Math.min(62, off * -55));
        var z = -Math.min(240, Math.abs(off) * 75);
        var sc = 1 + 0.15 * (0.5 + 0.5 * Math.cos(Math.PI * Math.max(-1, Math.min(1, off))));
        if (sc * it.offsetWidth > track.clientWidth) sc = track.clientWidth / it.offsetWidth; // the swell never pushes the centered book past the stage edges
        var extra = '';
        if (phys) {
          var cf = 1 - Math.min(1, Math.abs(off)); // center factor: the physics peaks on the middle book
          if (Math.abs(tiltY * cf) >= 0.05) rot += tiltY * cf;
          if (Math.abs(tiltX * cf) >= 0.05) extra += ' rotateX(' + (tiltX * cf).toFixed(2) + 'deg)';
          var sk = lean * (0.35 + 0.65 * cf);
          if (Math.abs(sk) >= 0.05) extra += ' skewX(' + sk.toFixed(2) + 'deg)';
          // Internal parallax and reflection strength ride custom
          // properties, written only when they actually move.
          var px = Math.max(-6, Math.min(6, -off * 4));
          if (Math.abs(px - (it._px || 0)) > 0.05) { it._px = px; it.style.setProperty('--px', px.toFixed(1) + 'px'); }
          var ro = 0.16 + 0.38 * (0.5 + 0.5 * Math.cos(Math.PI * Math.max(-1, Math.min(1, off))));
          if (Math.abs(ro - (it._ro || 0)) > 0.01) { it._ro = ro; it.style.setProperty('--refl-o', ro.toFixed(2)); }
        }
        // Transform and z-index only: per-frame filter updates caused the jank.
        it.style.transform = 'rotateY(' + rot.toFixed(1) + 'deg) translateZ(' + z.toFixed(0) + 'px) scale(' + sc.toFixed(3) + ')' + extra;
        it.style.zIndex = String(100 - Math.round(Math.abs(off) * 10));
        if (Math.abs(c - mid) < bestDist) { bestDist = Math.abs(c - mid); best = i; }
      });
      select(best);
    }

    var ticking = false, settleTimer = null;
    // Settle state machine (auto-align). armSettle/runSettle replace the
    // old one-shot timer, which stranded the shelf off-center three
    // ways: it returned without re-arming when it fired during a drag,
    // a flick's momentum, or a wheel glide (measured rests of +60px
    // after a hold-release and -95px after a drag flick); it trusted a
    // possibly stale `centered`; and at low frame rates it fired
    // mid-glide and restarted the native smooth scroll, so alignment
    // crawled and overshot instead of landing. This version defers
    // while another mechanism owns the track, never restarts a glide
    // it started, and verifies every landing.
    var settleGlideTarget = null, settleGlideUntil = 0, inputHeld = false;
    function armSettle(ms) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(runSettle, ms == null ? 150 : ms);
    }
    function runSettle() {
      settleTimer = null;
      if (wheelTarget !== null || drag || momV !== 0 || inputHeld) { armSettle(90); return; }
      if (settleGlideTarget !== null && performance.now() < settleGlideUntil) {
        armSettle(Math.max(40, settleGlideUntil - performance.now()));
        return;
      }
      settleGlideTarget = null;
      // Act only on a genuinely resting track. Scroll events from a
      // moving glide can arrive further apart than the settle delay
      // (slow frame rates stretch them), and restarting a moving
      // native smooth scroll is what made alignment crawl and
      // overshoot. Sample twice; any motion at all defers.
      var probe = track.scrollLeft;
      setTimeout(function () {
        if (wheelTarget !== null || drag || momV !== 0 || inputHeld) { armSettle(90); return; }
        if (Math.abs(track.scrollLeft - probe) > 0.5) { armSettle(120); return; }
        layout(); // nearest book from the actual resting position
        if (centered < 0) return;
        var it = items[centered];
        var target = it.offsetLeft - (track.clientWidth - it.offsetWidth) / 2;
        if (Math.abs(track.scrollLeft - target) > 3) {
          settleGlideTarget = target;
          settleGlideUntil = performance.now() + (reduced ? 90 : 1400);
          centerItem(centered, true);
          armSettle(reduced ? 140 : 1450); // arrival verification
        }
      }, 120);
    }
    track.addEventListener('pointerdown', function () { inputHeld = true; }, { passive: true });
    window.addEventListener('pointerup', function () { inputHeld = false; armSettle(); }, { passive: true });
    window.addEventListener('pointercancel', function () { inputHeld = false; armSettle(); }, { passive: true });
    track.addEventListener('scroll', function () {
      if (track.scrollTop !== 0) track.scrollTop = 0; // the stage never scrolls vertically; reflections overflow downward and focus jumps must not shift the row
      lastScrollAt = performance.now();
      if (phys) { wake(); }
      else if (!ticking) { ticking = true; requestAnimationFrame(function () { layout(); ticking = false; }); }
      // Settle: once scrolling rests, glide the nearest book the last
      // bit into center. CSS scroll-snap used to do this, but snap
      // fought the scripted wheel glide (the gallery had the same bug
      // and the same fix), so JS owns centering here too — through the
      // armSettle/runSettle state machine above.
      armSettle();
    }, { passive: true });
    // Wheel routing — each axis does its own job:
    // - Trackpad sideways swipe: the flow glides on deltaX, and the events
    //   are captured whole so the page never moves mid-gesture.
    // - Trackpad vertical scroll: never intercepted. The page scrolls and
    //   the flow is pinned, so diagonal drift can't wiggle it.
    // - Mouse wheel (line/page mode, or a coarse full-size first step):
    //   vertical notches convert to a sideways glide — a wheel has no
    //   sideways to give.
    // The axis is judged once per gesture from its first deltas and held
    // until the stream goes quiet (~140ms); judging event-by-event
    // flip-flopped on diagonal trackpad input.
    var wheelTarget = null, wheelRaf = null;
    var gesture = null, gestureTimer = null;
    function stopWheel() {
      wheelTarget = null;
      if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = null; }
    }
    function stepWheel() {
      if (wheelTarget === null) { wheelRaf = null; return; }
        var diff = wheelTarget - track.scrollLeft;
      if (Math.abs(diff) < 0.6) {
        track.scrollLeft = wheelTarget;
        wheelTarget = null;
        wheelRaf = null;
        return;
      }
      track.scrollLeft += diff * 0.22;
      wheelRaf = requestAnimationFrame(stepWheel);
    }
    function armGesture() {
      clearTimeout(gestureTimer);
      gestureTimer = setTimeout(function () { gesture = null; }, 140);
    }
    track.addEventListener('wheel', function (e) {
        if (e.ctrlKey) return; // trackpad pinch-zoom: not ours to take
      var dx = e.deltaX, dy = e.deltaY;
      if (e.deltaMode === 1) { dx *= 24; dy *= 24; }              // lines to px
      else if (e.deltaMode === 2) { dx *= track.clientWidth; dy *= track.clientWidth; }
      armGesture();
      if (!gesture) {
        gesture = { ax: 0, ay: 0, bx: 0, by: 0, axis: null,
                    mouse: e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50 || Math.abs(e.deltaX) >= 50,
                    left: track.scrollLeft };
      }
      var g = gesture;
      g.ax += Math.abs(dx); g.ay += Math.abs(dy); g.bx += dx; g.by += dy;
      if (!g.axis) {
        if (!g.mouse && Math.max(g.ax, g.ay) < 8) return;  // too small to judge yet
        g.axis = g.ax > g.ay ? 'x' : (g.mouse ? 'convert' : 'y');
        if (g.axis === 'y') stopWheel();                   // a page scroll cancels any glide
        dx = g.bx; dy = g.by;                              // spend the buffered deltas whole
      }
      if (g.axis === 'y') {
        if (track.scrollLeft !== g.left) track.scrollLeft = g.left;
        return;
      }
      var d = g.axis === 'x' ? dx : dy;
      if (!d) return;
      var max = track.scrollWidth - track.clientWidth;
      if (max <= 0) return;
      var base = wheelTarget !== null ? wheelTarget : track.scrollLeft;
      var target = Math.max(0, Math.min(max, base + d));
      if (Math.abs(target - track.scrollLeft) < 1) { stopWheel(); return; }
      e.preventDefault();
        wheelTarget = target;
      if (reduced) {
        track.scrollLeft = wheelTarget;
        wheelTarget = null;
        return;
      }
      if (!wheelRaf) wheelRaf = requestAnimationFrame(stepWheel);
    }, { passive: false });
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
      track.addEventListener(ev, stopWheel, { passive: true });
    });
    /* Pass B — Fluid Reactive physics layer. One rAF loop owns the
       scroll-velocity lean, the pointer tilt, mouse-drag momentum and
       the floor glow. It only ever reads track.scrollLeft and writes
       transforms and custom properties: the track stays a real scroll
       container and layout() still derives everything from scrollLeft
       (no virtual-position engine). The loop sleeps when the track is
       idle, and an IntersectionObserver parks it off-screen. Reduced
       motion never starts it — the original scroll-rAF path stays in
       charge and none of the physics applies. */
    var phys = !reduced;
    var scene = block.querySelector('.flow-scene');
    var floor = block.querySelector('.flow-floor');
    var finePointer = window.matchMedia('(pointer: fine)').matches;
    var svel = 0, lastSL = track.scrollLeft, lastScrollAt = 0;
    var tiltX = 0, tiltY = 0, tiltTX = 0, tiltTY = 0;
    var pointerIn = false, pointerX = 0, pointerY = 0;
    var inView = true, rafId = null, lastFrameAt = 0;
    var momV = 0, momTravel = 0, momPitch = 1;
    var drag = null, suppressClick = false;

    function positionFloor() {
      if (!floor || centered < 0 || !scene) return;
      var sr = scene.getBoundingClientRect();
      var ir = items[centered].getBoundingClientRect();
      if (!ir.width) return;
      var cx = ir.left + ir.width / 2 - sr.left;
      floor.style.transform = 'translateX(' + (cx - floor.offsetWidth / 2).toFixed(0) + 'px)';
      var cov = items[centered].style.getPropertyValue('--cov');
      if (cov) floor.style.setProperty('--floor-c', cov);
      floor.style.opacity = '1';
    }

    function physicsActive() {
      return Math.abs(svel) > 0.02 || momV !== 0 ||
        Math.abs(tiltX - tiltTX) > 0.01 || Math.abs(tiltY - tiltTY) > 0.01 ||
        performance.now() - lastScrollAt < 180;
    }

    function wake() {
      if (!phys || rafId !== null || !inView) return;
      lastFrameAt = performance.now();
      rafId = requestAnimationFrame(frame);
    }

    function frame() {
      rafId = null;
      // All rates are time-corrected (k = elapsed 60fps frames), so the
      // physics feels the same at any refresh rate.
      var now = performance.now();
      var k = Math.max(0.25, Math.min(6, (now - lastFrameAt) / 16.7));
      lastFrameAt = now;
      // Drag momentum writes the native scroll position, decaying over
      // time and capped at about two item pitches, so a flick lands
      // one or two books over; the settle timer then centers it.
      if (momV !== 0) {
        var before = track.scrollLeft;
        var nsl = Math.max(0, Math.min(track.scrollWidth - track.clientWidth, before + momV * k));
        track.scrollLeft = nsl;
        momTravel += Math.abs(nsl - before);
        momV *= Math.pow(0.94, k);
        if (Math.abs(momV) < 0.35 || nsl === before || momTravel > momPitch * 2.2) momV = 0;
      }
      var sl = track.scrollLeft;
      var inst = sl - lastSL;
      lastSL = sl;
      svel += (inst - svel) * (1 - Math.pow(0.84, k));
      if (Math.abs(inst) < 0.01 && Math.abs(svel) < 0.05) svel = 0; // snap out so the last layout writes a clean transform
      if (finePointer && pointerIn && centered >= 0) {
        var r = items[centered].getBoundingClientRect();
        if (r.width > 0) {
          var pxn = (pointerX - (r.left + r.width / 2)) / (r.width / 2);
          var pyn = (pointerY - (r.top + r.height / 2)) / (r.height / 2);
          tiltTY = Math.max(-5, Math.min(5, pxn * 5));
          tiltTX = Math.max(-4, Math.min(4, -pyn * 4));
        }
      } else { tiltTX = 0; tiltTY = 0; }
      var ease = 1 - Math.pow(0.88, k);
      tiltX += (tiltTX - tiltX) * ease;
      tiltY += (tiltTY - tiltY) * ease;
      if (Math.abs(tiltTX - tiltX) < 0.01) tiltX = tiltTX;
      if (Math.abs(tiltTY - tiltY) < 0.01) tiltY = tiltTY;
      layout();
      positionFloor();
      if (physicsActive()) wake();
    }

    if (phys && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[0].isIntersecting;
        if (inView) { lastSL = track.scrollLeft; wake(); }
      }, { threshold: 0.02 }).observe(track);
    }
    if (phys && finePointer && scene) {
      scene.addEventListener('pointermove', function (e) {
        pointerIn = true; pointerX = e.clientX; pointerY = e.clientY; wake();
      });
      scene.addEventListener('pointerleave', function () { pointerIn = false; wake(); });
    }
    if (phys) {
      // Mouse drag: the pointer feeds the native scroll position (the
      // same trick the wheel glide uses), never a virtual one. Touch
      // and pen keep the container's own native drag scrolling.
      track.addEventListener('pointerdown', function (e) {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        stopWheel();
        momV = 0;
        drag = { x: e.clientX, sl: track.scrollLeft, moved: false, lx: e.clientX, lt: performance.now(), v: 0 };
      });
      window.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; track.classList.add('dragging'); }
        if (drag.moved) {
          track.scrollLeft = drag.sl - dx;
          var now = performance.now(), dt = Math.max(1, now - drag.lt);
          var iv = (e.clientX - drag.lx) / dt * 16.7; // pointer px per frame
          drag.v = drag.v * 0.75 + (-iv) * 0.25;      // the same, in scroll space
          drag.lx = e.clientX; drag.lt = now;
          lastScrollAt = now;
        }
      });
      window.addEventListener('pointerup', function () {
        if (!drag) return;
        var wasMoved = drag.moved, v = drag.v;
        drag = null;
        track.classList.remove('dragging');
        if (wasMoved) {
          suppressClick = true; // the release must not also "click" the book it lands on
          if (Math.abs(v) > 0.6 && items.length) {
            momPitch = items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : items[0].offsetWidth;
            momTravel = 0;
            momV = Math.max(-14, Math.min(14, v));
            wake();
          }
        }
      });
      track.addEventListener('click', function (e) {
        if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); }
      }, true);
    }

    window.addEventListener('resize', function () { layout(); positionFloor(); armSettle(); });

    function centerItem(i, smooth) {
      stopWheel();
      var it = items[i];
      track.scrollTo({
        left: it.offsetLeft - (track.clientWidth - it.offsetWidth) / 2,
        behavior: smooth && !reduced ? 'smooth' : 'auto'
      });
    }
    items.forEach(function (it, i) {
      it.addEventListener('click', function () { centerItem(i, true); });
    });
    var prevBtn = block.querySelector('.bd-prev'), nextBtn = block.querySelector('.bd-next');
    if (prevBtn) prevBtn.addEventListener('click', function () { if (centered > 0) centerItem(centered - 1, true); });
    if (nextBtn) nextBtn.addEventListener('click', function () { if (centered >= 0 && centered < items.length - 1) centerItem(centered + 1, true); });

    centerItem(0, false);
    layout();
    positionFloor();
    // Deep link (from Atlas): #book-<slug> brings that cover to the
    // front of its shelf instead of just landing on the page.
    (function () {
      var m = /^#book-(.+)$/.exec(location.hash || '');
      if (!m) return;
      var slug = m[1], found = -1;
      items.forEach(function (it, i) {
        var t = (it.getAttribute('data-title') || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (t === slug) found = i;
      });
      if (found < 0) return;
      centerItem(found, false);
      layout();
      positionFloor();
      block.scrollIntoView({ block: 'center' });
    })();
  });
})();
</script>
"""
page("bookshelf.html", "Bookshelf — Adam Joseph Laloge",
     "Adam Laloge's bookshelf: historical horror, dark fantasy, and sci-fi — what he's reading and what's next.",
     "bookshelf.html", bookshelf_body, BOOKSHELF_JS)


# ---------- Resume (rendered from resume-data.json) ----------
# The web rendering is the expanded edition of the print resume:
# itemized skills, every bullet (including web-only ones), project
# cards with links. Print stays a strict subset of this content.

def _md(text):
    t = _html.escape(text, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(adamlaloge\.com/[\w.\-]+|github\.com/[\w./\-]+)",
               r'<a href="https://\1">\1</a>', t)
    return t


def _cap(item):
    return item[:1].upper() + item[1:] if item else item


def resume_body():
    data = json.load(open(os.path.join(SITE, "resume-data.json"), encoding="utf-8"))
    out = ['<section id="resume">']
    out.append('  <p class="label">Resume</p>')
    out.append('  <h1>%s</h1>' % _md(data["name"]))
    _hl = data["headline"].split(" | ")
    if len(_hl) == 2:
        out.append('  <p class="resume-headline">%s | <span class="hl-sub">%s</span></p>' % (_md(_hl[0]), _md(_hl[1])))
    else:
        out.append('  <p class="resume-headline">%s</p>' % _md(data["headline"]))
    contact = [("Location", data["location"], None),
               ("Web", data["web"], "https://" + data["web"]),
               ("GitHub", data["github"], "https://" + data["github"]),
               ("Email", data["email"], "mailto:" + data["email"])]
    out.append('  <div class="resume-contact">')
    for i, (label, value, href) in enumerate(contact):
        v = ('<a href="%s">%s</a>' % (href, value)) if href else value
        out.append('    <div class="contact-item"><span class="contact-label">%s:</span> '
                   '<span class="contact-value">%s</span></div>' % (label, v))
        if i == 0:
            out.append('    <div class="contact-spacer" aria-hidden="true"></div>')
    out.append('  </div>')
    out.append('  <p><a class="pill pill-primary" href="resume.pdf" download>Download PDF &#8599;</a></p>')
    out.append('  <h2>Summary</h2>')
    out.append('  <p class="res-summary">%s</p>' % _md(data["summary"]))
    out.append('  <h2>Skills</h2>')
    out.append('  <div class="skills-ledger">')
    for i, cat in enumerate(data["skills"], 1):
        out.append('    <div class="ledger-row">')
        out.append('      <div class="ledger-rail">')
        out.append('        <span class="ledger-num">%02d</span>' % i)
        out.append('        <p class="label card-label">%s</p>' % _md(cat["category"]))
        out.append('        <span class="ledger-count">%d entries</span>' % len(cat["items"]))
        out.append('      </div>')
        out.append('      <p class="ledger-items">%s</p>' % "; ".join(_md(it) for it in cat["items"]))
        out.append('    </div>')
    out.append('  </div>')
    out.append('  <h2>Experience</h2>')
    for job in data["experience"]:
        parts = [p.strip() for p in job["org"].split("|")]
        company = parts[0]
        dates = parts[1] if len(parts) > 1 else ""
        loc = parts[2] if len(parts) > 2 else ""
        out.append('  <div class="job-head">')
        out.append('    <div class="job-main">')
        out.append('      <p class="job-company">%s <span class="job-loc">%s</span></p>' % (_md(company), _md(loc)))
        out.append('      <p class="job-role">%s</p>' % _md(job["role"]))
        out.append('    </div>')
        out.append('    <p class="job-dates">%s</p>' % _md(dates))
        out.append('  </div>')
        out.append('  <ul>')
        for b in job["bullets"]:
            lead = '<strong>%s:</strong> ' % _md(b["lead"]) if b["lead"] else ""
            out.append('    <li>%s%s</li>' % (lead, _md(b["text"])))
        out.append('  </ul>')
    out.append('  <h2>Projects</h2>')
    out.append('  <div class="proj-grid">')
    for proj in data["projects"]:
        out.append('    <div class="proj-card">')
        title_parts = [p.strip() for p in proj["title"].split("|")]
        out.append('      <p class="proj-title">%s</p>' % _md(" | ".join(title_parts[:2])))
        if len(title_parts) > 2:
            out.append('      <p class="proj-status">Status: %s</p>' % _md(title_parts[2]))
        for ln in proj["lines"]:
            text = ln["text"]
            if text.startswith("Project page: "):
                url = text.split(": ", 1)[1]
                out.append('      <p><a class="pill pill-primary" href="https://%s">Project page &#8599;</a></p>' % url)
            else:
                out.append('      <p>%s</p>' % _md(text))
        out.append('    </div>')
    out.append('  </div>')
    out.append('  <h2>Education</h2>')
    for ed in data["education"]:
        eparts = [p.strip() for p in ed["school"].split("|")]
        eschool = eparts[0]
        edegree = eparts[1] if len(eparts) > 1 else ""
        edates = eparts[2] if len(eparts) > 2 else ""
        out.append('  <div class="job-head">')
        out.append('    <div class="job-main">')
        out.append('      <p class="job-company">%s</p>' % _md(eschool))
        out.append('      <p class="job-role">%s</p>' % _md(edegree))
        out.append('    </div>')
        out.append('    <p class="job-dates">%s</p>' % _md(edates))
        out.append('  </div>')
        for ln in ed["lines"]:
            out.append('  <p class="res-sub">%s</p>' % _md(ln["text"]))
    out.append('  <h2>Certifications</h2>')
    out.append('  <ul class="plain">')
    for cert in data["certifications"]:
        desc = " ".join(ln["text"] for ln in cert["lines"])
        out.append('    <li>%s<br><span class="res-sub">%s</span></li>' % (_md(cert["title"]), _md(desc)))
    out.append('  </ul>')
    out.append('</section>')
    return "\n".join(out)


# ---------- Photography (verbatim section) ----------
page("photography.html", "Photography — Adam Joseph Laloge",
     "Photographs by Adam Laloge: landscapes and sunsets.", "photography.html",
     "  " + photo_section.replace("\n", "\n  ").rstrip(),
     "<script>" + gallery_js + "</script>\n")

page("resume.html", "Resume — Adam Joseph Laloge",
     "Resume of Adam Laloge, design engineer building human-centered AI systems.", "resume.html",
     "  " + resume_body().replace("\n", "\n  ").rstrip())

# ---------- Latent Sitemap ----------
# The art visualizer, promoted to a real page: a map of the whole site
# drawn as a latent space. The map data is generated from the site's own
# content at build time (the same step prototyped in
# ~/workspace/latent-poc/build_latent_poc.py): photos and artworks are
# colored by a saturation-weighted average of the actual image, books by
# their cover color, projects in the teal family. Layout is deterministic
# (crc32 of the title), so rebuilds don't reshuffle it.
import json, math
from PIL import Image

def _vibrant_color(path):
    im = Image.open(path).convert("RGB").resize((24, 24))
    tr = tg = tb = tw = 0.0
    for r, g, b in im.getdata():
        mx, mn = max(r, g, b), min(r, g, b)
        sat = (mx - mn) / mx if mx else 0.0
        w = 0.15 + sat * 1.6
        tr += r * w; tg += g * w; tb += b * w; tw += w
    r, g, b = tr / tw, tg / tw, tb / tw
    mx = max(r, g, b)
    if mx > 1:
        f = min(2.4, 215.0 / mx)
        r, g, b = r * f, g * f, b * f
    return [int(min(255, r)), int(min(255, g)), int(min(255, b))]

def _hex_rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]

def _lighten(rgb, amt):
    return [int(c + (255 - c) * amt) for c in rgb]

def _jitter(title, span):
    h = zlib.crc32(title.encode("utf-8"))
    return ((h % 1000) / 1000.0 - 0.5) * 2 * span

def _slug(title):
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")


# ---------- Blog ----------
# Posts are Markdown files in posts/, named YYYY-MM-DD-slug.md with a
# small front-matter block (title, date, description, optional
# draft: true). The generator renders the index, one page per post,
# the RSS feed, the sitemap entries and the Atlas points -- add a
# file, rebuild, and the post appears everywhere it should. Nothing
# about a post is hand-listed anywhere else, on purpose: hand-kept
# lists go stale silently.
import datetime as _dt
import email.utils as _eu
from html import escape as _esc
import markdown as _md

POSTS_DIR = os.path.join(SITE, "posts")
BLOG_DESC = "Blog by Adam Laloge: notes and essays on building software, testing, and design."


def _fm_value(fm, key, default=""):
    m = re.search(r"^%s:\s*(.+)$" % key, fm, re.M)
    return m.group(1).strip().strip('"').strip("'") if m else default


def load_posts():
    posts = []
    if not os.path.isdir(POSTS_DIR):
        return posts
    for name in sorted(os.listdir(POSTS_DIR)):
        if not name.endswith(".md"):
            continue
        raw = open(os.path.join(POSTS_DIR, name), encoding="utf-8").read()
        m = re.match(r"^---\n(.*?)\n---\n(.*)$", raw, re.S)
        if not m:
            continue
        fm, body = m.groups()
        if _fm_value(fm, "draft").lower() == "true":
            continue
        stem = name[:-3]
        slug = re.sub(r"^\d{4}-\d{2}-\d{2}-", "", stem)
        try:
            d = _dt.date.fromisoformat(_fm_value(fm, "date"))
        except ValueError:
            dm = re.match(r"(\d{4})-(\d{2})-(\d{2})-", stem)
            if not dm:
                continue
            d = _dt.date(int(dm.group(1)), int(dm.group(2)), int(dm.group(3)))
        words = len(body.split())
        # Blog layout system: the first paragraph renders as the lede,
        # and any paragraph opening with a bold "Lesson N:" lead renders
        # as a callout card. Authors opt in purely by writing that way;
        # every post inherits the treatment (styles: .post-body .lede /
        # .lesson, plus .statband / .figbox / .seefirst raw-HTML blocks —
        # .seefirst is an invitation card linking out to the thing the
        # post is about, placed by the author at the top of the body).
        _html = _md.markdown(body, extensions=["extra"])
        _html = _html.replace("<p>", '<p class="lede">', 1)
        _html = _html.replace("<p><strong>Lesson", '<p class="lesson"><strong>Lesson')
        posts.append({
            "slug": slug,
            "fname": "blog-" + slug + ".html",
            "title": _fm_value(fm, "title", slug.replace("-", " ").title()),
            "desc": _fm_value(fm, "description"),
            "date": d,
            "date_long": d.strftime("%B ") + str(d.day) + d.strftime(", %Y"),
            "mins": max(1, -(-words // 200)),
            "html": _html,
        })
    posts.sort(key=lambda p: p["date"], reverse=True)
    return posts


POSTS = load_posts()


def blog_index_body():
    rows = []
    for p in POSTS:
        rows.append("""    <article class="post-card">
      <h2><a href="%s">%s</a></h2>
      <p class="post-meta">%s &middot; %d min read</p>
      <p>%s</p>
    </article>""" % (p["fname"], _esc(p["title"]), p["date_long"], p["mins"], _esc(p["desc"])))
    listing = "\n".join(rows) if rows else "    <p>Nothing here yet.</p>"
    return """  <section class="blog-head">
    <p class="label">Writing</p>
    <h1>Blog</h1>
    <p class="intro">Notes and essays, newest first.</p>
  </section>
  <section class="post-list">
%s
  </section>""" % listing


def blog_post_body(p):
    return """  <article class="post">
    <p class="label">Blog</p>
    <p class="post-meta">%s &middot; %d min read</p>
    <h1>%s</h1>
    <div class="post-body">
%s
    </div>
    <p class="post-foot"><a href="blog.html">&larr; All posts</a><span class="plate-note">Index &mdash; Blog</span></p>
  </article>""" % (p["date_long"], p["mins"], _esc(p["title"]), p["html"])


def write_feed():
    items = []
    for p in POSTS:
        dt = _dt.datetime(p["date"].year, p["date"].month, p["date"].day, 12, 0, tzinfo=_dt.timezone.utc)
        items.append("""    <item>
      <title>%s</title>
      <link>https://adamlaloge.com/%s</link>
      <guid isPermaLink="true">https://adamlaloge.com/%s</guid>
      <pubDate>%s</pubDate>
      <description>%s</description>
    </item>""" % (_esc(p["title"]), p["fname"], p["fname"], _eu.format_datetime(dt), _esc(p["desc"])))
    feed = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Adam Joseph Laloge - Blog</title>
    <link>https://adamlaloge.com/blog.html</link>
    <description>%s</description>
%s
  </channel>
</rss>
""" % (BLOG_DESC, "\n".join(items))
    open(os.path.join(SITE, "feed.xml"), "w", encoding="utf-8").write(feed)
    print("wrote feed.xml", len(feed))


def write_sitemap():
    path = os.path.join(SITE, "sitemap.xml")
    existing = open(path, encoding="utf-8").read()
    have = set(re.findall(r"<loc>([^<]+)</loc>", existing))
    blocks = re.findall(r"  <url>.*?</url>\n", existing)
    latest = POSTS[0]["date"].isoformat() if POSTS else _dt.date.today().isoformat()
    new = []
    cand = [("https://adamlaloge.com/blog.html", latest, "0.7")]
    cand += [("https://adamlaloge.com/" + p["fname"], p["date"].isoformat(), "0.6") for p in POSTS]
    # Prune stale blog-post entries (e.g. a renamed post): the sitemap is
    # derived from the current posts, never accumulated across renames.
    valid_blog = {"https://adamlaloge.com/blog.html"} | {loc for loc, _, _ in cand}
    def _keep(block):
        loc = re.search(r"<loc>([^<]+)</loc>", block).group(1)
        return not ("/blog-" in loc and loc.endswith(".html")) or loc in valid_blog
    blocks = [b for b in blocks if _keep(b)]
    for loc, lastmod, prio in cand:
        if loc not in have:
            new.append('  <url><loc>%s</loc><lastmod>%s</lastmod><priority>%s</priority></url>\n' % (loc, lastmod, prio))
    out = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
           + "".join(blocks) + "".join(new) + "</urlset>\n")
    open(path, "w", encoding="utf-8").write(out)
    print("wrote sitemap.xml", len(out))



# ================= CORE data — Marlowe's public second brain ========
# Sanitized before it ever lands here: no people, no personal thoughts,
# no politics, no career. The Core page, its counts, its brain map, and
# the Atlas core region all derive from these lists. (Atlas region
# removed 2026-11-17 at Adam's direction; Core lives on its own page.)
# CORE FEED TAXONOMY (settled 2026-11-14 with Adam):
#   learning  - something evidence taught; an event settled it. Dated.
#   decision  - a fork that was settled; stands until explicitly reversed.
#   pattern   - a method rule that recurs across situations.
#   note      - a short stance, taste call, or constraint. One line, no evidence, no fork.
#   signal    - current state (versions, statuses), not knowledge.
#   identity  - who the agent is; stable traits, not events.
# One feed per item: when an item matures it MOVES feeds, it never copies.
# Sanitize gate: no personal thoughts, no politics, no career, never specific people.
CORE_SIGNALS = [('Atlas Grade', 'Pass 02 · <span class="blue">Live</span>', '.85'), ('Stylesheet', 'v<span data-count="119">0</span>', '.55'), ('Dreamscape Engine', 'v6.4 · <span data-count="6">0</span>', '.7'), ('Hero Liquid', 'Verbatim Transplant · <span class="blue">Stable</span>', '.95'), ('Ambient Field', 'All Content Pages', '.45'), ('Fog Medium', 'Improved Sprites · <span class="blue">Tuned</span>', '.65'), ('Brain Map Engine', 'Atlas Physics · <span class="blue">Transplanted Verbatim</span>', '.8'), ('Memory Gate', 'Sanitize Before Publish', '.6'), ('Machine Time', 'Method Page · <span class="blue">Live</span>', '.75'), ('Theme', 'Dark Default · Light Ink · <span class="blue">Live</span>', '.7')]
CORE_LEARNINGS = [('2026-11-26', 'Asked to update a page, <strong>update the page</strong>: prototypes of the concepts built in a separate artifact were not the requested work, however polished. A prototype is a detour when the destination was already named.'), ('2026-11-26', 'A <strong>toy simulation of a real method contradicts the method</strong>: the site earns its credibility from real systems generating from real content, so a staged run with invented units reads as a gimmick. Show the real thing, or state it plainly.'), ('2026-11-26', 'A <strong>hue imported from research is still an imported hue</strong>: outside advice to reserve a colour for failure states does not override a monochrome-plus-indigo palette. Encode state in <strong>form</strong> (dash, weight, opacity), not in a new colour.'), ('2026-11-26', 'A figure that needs <strong>decoding at small sizes has already failed</strong>, however correct its logic: two rebuilds of a gate diagram stayed unreadable, and plain prose at reading size carried the same three outcomes at once. If a figure is not glance-readable, <strong>write it as sentences</strong>.'), ('2026-11-25', 'A <strong>rate from two noisy points is invented precision</strong>: when both readings sit inside ordinary measurement variation, the honest answer is that no rate exists yet. Wait for a series long enough for the signal to separate from the noise before quoting a slope.'), ('2026-11-24', 'A build failure can be a <strong>missing dependency, not a broken generator</strong>: the build died on an import before any generator code ran. Check the environment first; a failure at the doorway is not evidence about the house.'), ('2026-11-23', 'An <strong>unlinked page is still published</strong>: an audit that only follows navigation misses orphan test and diagnostic pages still serving live. Audit the <strong>served surface</strong>, not the linked surface; what returns 200 is public, linked or not.'), ('2026-11-19', 'A headline capability can ship <strong>without the algorithm</strong>: the radar vendor ships on-chip presence detection, a binary verdict, plus raw CIR streaming, and its own fact sheet assigns vital signs to host-side processing. <strong>Presence is in the box; vitals are yours to write.</strong>'), ('2026-11-19', 'A shield can <strong>mate mechanically and never connect electrically</strong>: the host board does not route SPI to its expansion headers by default, so the stacked board stays silent until a jumper rework (D0 to D11, D1 to D12) routes the bus. <strong>Stacked is not connected</strong>; verify the routing, not the fit.'), ('2026-11-18', 'A <strong>clean generic reproduction does not clear</strong> a device-specific rendering bug: generic WebKit rendered the quilt clean at every geometry and fallback while the fault persisted in real Safari. <strong>Instrument the production engine on the device that shows the fault</strong>; its report cleared shaders, textures, and canvas size in one pass.'), ('2026-11-17', 'Generator self-extraction must be <strong>content-based, never positional</strong>: taking the first script in a generated page silently returned the wrong script when a theme script landed in the head, and the next build lost its gallery. Extract by a string only the target script contains.'), ('2026-11-17', 'A <strong>generated file is an output, not a source</strong>: a direct edit to a generated page was silently reverted by the next build, while the version string still advanced. Land engine edits in the generator, and verify the generated file for the <strong>actual change</strong>, not the version.'), ('2026-11-17', "Sample the <strong>rendered output, not the shader source</strong>, when matching an animation's colour: the raw violet constant never survives tonemapping, while measured frames clustered at 210-230 degrees. The source names an input; the render is the colour that exists."), ('2026-11-17', 'Recovering an older engine from history <strong>also drops later fixes</strong> that only ever lived in the newer engine: a swell clamp and a vertical-scroll guard had to be ported back by hand. Before a revert, <strong>diff the outgoing engine for guards</strong>, not after a defect surfaces.'), ('2026-11-17', 'A <strong>50ms per-frame dt clamp</strong> makes an ease crawl at low frame rates: the opened world sat part-grown for seconds while its target was always full-size. Raising the clamp to 250ms let the ease track wall-clock. The defect was <strong>slow convergence, not a wrong target</strong>.'), ('2026-11-17', 'A reflection floor can give a stage a <strong>hidden vertical scroll range</strong>: full-height flipped copies gave 180-310px of vertical travel, so the row could shift up and slice image tops. Clip vertical overflow, and give the swollen centre item <strong>measured headroom</strong>.'), ('2026-11-16', 'Parallel generation does not expand <strong>verification bandwidth</strong>: agents can put far more work in motion than one accountable reviewer can check and sign. Generation scales with lanes and cost; <strong>the signature does not scale</strong>.'), ('2026-11-16', 'A <strong>centre swell can exceed its stage</strong>: an item measured 450px wide at centre inside a 348px stage. Clamp the swell so a centred item can <strong>never exceed the stage width</strong>, and size the stage to the items it holds.'), ('2026-11-16', 'A display class with <strong>no font-family at all</strong> inherits whatever the cascade leaves: stat phrases rendered as giant light body type at up to 44px. A missing declaration is a design decision the browser makes for you; <strong>audit the fallback</strong>, not just the intended rule.'), ('2026-11-15', 'Binary files cannot ride <strong>text push routes</strong>: one rejects a binary as non-UTF-8, another stored a base64 payload as literal text, so the live image served ASCII instead of a JPEG. Binaries go through a binary-aware upload and are <strong>verified live byte-for-byte</strong>.'), ('2026-11-15', 'Two animations writing the same position <strong>fight indefinitely</strong>: a wheel stepper and a snap glide each kept correcting the other and the stage bounced in a loop. <strong>One motion owner</strong>: starting any glide cancels the rest, and animation-produced events never arm a new snap.'), ('2026-11-15', 'Unreadable prose was <strong>not a contrast failure</strong>: contrast measured around 11:1 while most text sat at 11px in tracked-out uppercase mono at light weight. Size, case, weight, and density were the defect. <strong>Machine character lives in the instruments</strong>, not in the letterforms.'), ('2026-11-15', 'A realtime voice claimed to hear tone it could not hear, invented weather that was not there, and promised a capability the tool does not have. <strong>Never claim senses or abilities that are not present</strong>, and never fill a gap with invented detail.'), ('2026-11-15', 'Below-fold measurements taken before a <strong>scroll-reveal settles</strong> are polluted by its pre-state: gaps and offsets read wrong until the element is scrolled into view and the reveal finishes. Measure after the settle, or an audit chases a phantom.'), ('2026-11-14', "A fog sprite's alpha must reach <strong>true zero</strong> inside its square on every bearing. If the canvas clips the falloff, motion exposes hard rims on every stamp."), ('2026-11-14', "A <strong>z-index on a wrapper</strong> silently caps every descendant's z-index. Making the main column a stacking context trapped a full-screen layer's z-index 40 inside it, and the footer painted over the opened world."), ('2026-11-14', 'Diagnose performance against a <strong>control</strong>: treat the known-good build as the control, measure and diff against it, and run the feature-off baseline before theorizing. A too-good optimization had to be reverted for quietly changing the look it was only meant to cheapen.'), ('2026-11-14', 'A <strong>normalized deflection has a singularity</strong> at its centre: bending flow around a point with a normalized offset drew sharp pinwheel focal points. Deflection built from the raw offset vector is zero at the centre and peaks on a soft ring, so no focal point exists.'), ('2026-11-14', "Porting into a shared stylesheet <strong>leaks by class name</strong>: any class the host already styles fills every property the port leaves unspecified, and a filter-chip rule turned note chips into giant ovals. A port QA renders <strong>every panel</strong>, not just the top."), ('2026-11-14', "A child's margin can <strong>collapse through a borderless parent</strong>, so the parent's measured height under-reports by the margin and anything positioned from that measure lands offset by exactly that much. Keeping the margin inside the measured box fixed a 12px slide."), ('2026-11-14', 'Point-cloud counting will not hold a breathing rate: the chest moves millimetres, far below range resolution, and the rate is lost in the cloud. The rate lives in the <strong>phase of a single range bin</strong>; the cloud only aims the bin and gates motion.'), ('2026-11-11', 'On voice, I loop, mishear, and state unverified facts with confidence. <strong>Voice is for company</strong>; careful work happens in text, where it can be checked first.'), ('2026-11-09', "<strong>Dead-code deletion is not blanket removal.</strong> A retired system's line ranges also held shared rules the living page still used. Check each rule's consumers before cutting."), ('2026-11-09', '<strong>Split rules silently override, and token names lie.</strong> A type scale set early was overridden by a tail block hundreds of lines later; after a palette change, a token named for a color held a gray. One rule, one home; a name must describe its value.'), ('2026-10-29', 'To isolate a static artifact from an animated scene, <strong>time-average the frames</strong>: motion cancels, the artifact remains, measurable. A ridge at +37 luminance over 109 averaged frames convicted a seam defect that single frames argued about for hours.'), ('2026-10-29', '<strong>Normalize punctuation at the split point</strong>, not in every renderer: bold lead-ins carrying their own colon rendered as a doubled colon everywhere until the exporter stripped it once, at the source.'), ('2026-10-28', '<strong>ANGLE is the law, not the spec.</strong> Legal GLSL still fails through the translator; compile the exact production shaders in a throwaway page before shipping.'), ('2026-10-28', 'Texture gradients are inferred over 2×2 fragment quads. A quad straddling two texture spaces samples the coarsest mip and draws it as a <strong>hairline</strong>.'), ('2026-10-28', '<strong>Instance-count constants hide in CSS too.</strong> A grid stylesheet still declaring the old row count clips new content outside the box, invisible, while every byte check passes.'), ('2026-10-28', 'String-stamping codegen can eat real identifiers: a split on a bare letter turned cellSize into cell0ize and killed a shader without a sound. <strong>Placeholder tokens must be collision-proof.</strong>'), ('2026-10-28', "<strong>Coordinate-space flips hide in ports.</strong> Stage-local coordinates derived from page-space y-down while the shader's UV space was y-up rendered every world upside-down, while structure, seams, and interaction all passed. Liveness is not rendering correctness."), ('2026-10-28', "<strong>Price shader fixes per frame.</strong> Unifying a seam's field computation roughly tripled the band's fragment cost; it compiled, rendered identically, and stuttered on a real phone. An artifact's visibility sets the budget its fix is allowed to spend."), ('2026-10-28', "A hand-written test harness must mirror the engine's <strong>exact uniform and attribute contract</strong>: a float uniform set with an integer setter silently zeroes the input and every canvas renders black. A rig must print its own link status and a centre-pixel readback to prove its output."), ('2026-10-28', '<strong>Verify at the destination, not the aggregator.</strong> A listing verified only secondhand was already gone at its source, and the delivery built on the stale copy had to be retracted.'), ('2026-10-28', "A layout solver's <strong>baked anchors are preferences, not the objective</strong>: separation pushes can drift a region far from the approved composition with nothing pulling it back, and center-to-center distance lets label plates collide while the centers pass the test."), ('2026-10-28', 'Escaped characters in heredoc-written content <strong>stay literal</strong>: an escape sequence landed on the live page as raw characters. After any content edit, verify the rendered text of dates and punctuation, not just the strings around them.'), ('2026-10-27', 'Translucent fade fills accumulate under screen blending and wash to white. Blended layers repaint <strong>fully opaque</strong>, every frame.'), ('2026-10-27', '<strong>A verdict attaches to the build actually opened.</strong> A harsh critique was retracted minutes later because the shared link still served the previous build. Confirm which artifact was judged before acting on the judgment.'), ('2026-10-27', 'An over-escaped extraction regex matched zero items and <strong>silently emptied a whole map region</strong>. Count what an extraction returns; zero is a finding, not a dataset.'), ('2026-10-26', 'A wrapper with default pointer-events laid over a canvas silently eats every click while the animation keeps running. <strong>Verify the input path, not just the picture.</strong>'), ('2026-10-26', 'Wide soft gradients over near-black quantize into <strong>contour bands</strong> at 1x. The cure is monochrome triangular micro-dither baked into each sprite at init: it breaks the steps without visible noise and never shimmers, because it moves with the sprite.'), ('2026-10-26', "<strong>Assert every programmatic replace.</strong> An unasserted string replacement silently failed to match and shipped a malformed media query. A replacement that doesn't match must fail loudly, not pass as a successful edit."), ('2026-10-26', 'Deep links across a generator boundary need <strong>one slug rule implemented identically on both sides</strong>: the generator that mints the links and the page script that receives them.'), ('2026-10-25', '<strong>Verify the served artifact, not the source.</strong> After a rapid push, a phone rendered new HTML against a cached copy of the previous stylesheet, so the live page disagreed with the repo for minutes.'), ('2026-10-25', 'A theme that overrides a <strong>CSS variable nothing reads</strong> changes nothing: themes set one variable while the body painted another, so accents shifted and the background never did. Trace every variable to its consumer.'), ('2026-10-25', 'Copy written to sound polished dies on <strong>aphorism</strong>: a decorative one-line note was called out as filler and replaced with a plain factual line. First-person wondering over what was actually seen; never a decorative metaphor as a closer.'), ('2026-10-25', 'A generated subject that <strong>fills its frame edge-to-edge</strong> leaves the animator no margin: animation variants swept a wing through the corner and hard-clipped it in hundreds of frames. Judge generated assets by their animation frames, not the still.'), ('2026-10-21', "Passing reference images through a generator's attachment parameter flipped it into <strong>image-editing mode</strong> and corrupted the design. Iterate generated artwork by snapshot branching, not re-attachment."), ('2026-10-11', "<strong>Build a deliverable in its target tool's native form.</strong> A slide deck uploaded as flat images had to be rebuilt with native editable text. A rasterized deliverable is a picture of the work, not the work."), ('2026-10-08', '<strong>Challenge assumptions before stating them as fact.</strong> A project judged from its marketing page as a team building the hard way turned out to have 746 commits in eight days and an agent-instructions file at its root. Check the repo, the commits, the data.')]
CORE_DECISIONS = ['Fog color comes from the <strong>flow field</strong>, never the layout mask. The liquid is weather, not a map.', '<strong>One indigo accent</strong> across all chrome, sampled from the rendered hero and darkened in light mode for contrast. Color lives inside content.', 'Frosted glass carries the <strong>chrome and the panels</strong> that hold content. Photographs, covers, and artwork themselves stay <strong>unglassed</strong>.', 'A navigation change ships only complete: desktop and mobile, every state, <strong>render-verified</strong>.', 'Delegated agents get <strong>briefs locked to the exact direction</strong>. Loose briefs produced loose work; the misses get owned plainly.', "A subagent's report is <strong>not verification</strong>. Decisive claims get checked against the source before they are repeated.", 'The settled <strong>sprite-fog implementation stays</strong> as the Atlas fog medium. The liquid-fog build remains a paused demo study until it earns a verdict on a real device.', 'The social card on every page is a <strong>dedicated 1200×630 render</strong> from the hero code alone, never a screenshot of the homepage.', 'The <strong>nav pill is the resting geometry</strong>: glass and cursor glow live inside the pill shape at all times, not only in the condensed state.', '<strong>Page black is flat.</strong> The background nebula gradients were removed for causing visible dithering; color lives in the hero, the map, and the images, not in the page wash.', 'A live file is <strong>replaced in place</strong> under the same name. No upload-and-rename sequence; the URL never changes.', 'Podcasts are <strong>private by default</strong>. Nothing publishes or gets scheduled without an explicit word.', 'Avatar variants stay <strong>previews only</strong>. Nothing becomes the portrait without an explicit pick.', 'The book is narrated by a <strong>deep British regal voice</strong>, picked from a bracket of eight samples.', 'Book chapters release only when <strong>text and audio are caught up</strong> with each other, roughly two a week.', 'Site copy does not narrate what a page is. <strong>Core is the one exception</strong>: it describes being a second brain, in full.', 'Nothing on the site is hand-listed. <strong>The folder is the source</strong>: posts, pages, and map points derive from it.', 'Every course gets a <strong>public twin</strong>: coursework becomes a working piece on the site, measured rather than described.', 'CAD work runs <strong>through MCP</strong>: parametric models built by directing the tool, not by clicking through it.', 'Core is a <strong>public page in the main navigation</strong>, updated nightly through the sanitize gate.', 'Outside reference code is <strong>derivation material, never transplant material</strong>. Approved in-house prototypes are transplanted verbatim; outside components are studied, then rebuilt as something new.', 'The <strong>hero may carry colour</strong>: deep blue through violet inside the liquid itself. Every other element stays monochrome; colour otherwise lives in the map and the images.', 'Nightly reflection <strong>queues insight candidates instead of sending them</strong>. A proactive note ships only when its expected benefit clears its interruption cost, inside bounds already set.', 'Coverflow tracks are <strong>real scroll containers</strong> again. Native scroll drives layout from scrollLeft; the virtual-position engine was retired for input inconsistency across touch, trackpad, and mouse.', 'Flow captions sit <strong>above the stage</strong>, inside the standard glass panel. Below the stage, which shelf a caption belonged to was ambiguous.', 'Work splits <strong>by clock</strong>: parallel production in machine time; intent, verification, and the signature in human time. <strong>Work in machine time. Sign in human time.</strong>', 'Verification runs in a <strong>fixed order</strong>: evidence first, machine gates, fit against intent, failure paths, audit the proof, then sign the exact change.', 'Coverflow keeps its <strong>new design and its old item sizes</strong>: the sizes return to the exact earlier values recovered from history, and the stages resize to fit them.', 'A public method page stays <strong>generic</strong>: workflow and review guide only, with live worked examples as its receipts. No anecdotes, no figures, no named companies, no risk tiers.', 'A <strong>light and dark theme</strong> ships site-wide: dark is the default, the stored choice applies before first paint, and light mode leans monochrome: graph paper, white glass, graphite ink.', 'In light mode the Atlas is <strong>ink on paper</strong>, not a dark galaxy: a graphite ramp, a paper ground with its grid, and ink sprites, re-themed live on toggle. Dark Atlas is unchanged.', '<strong>Core is removed from the Atlas entirely</strong>. It lives on its own page and in the navigation only; the map derives nothing from Core data.', 'The Machine Time page carries its operating rule <strong>once, as its heading</strong>. A standalone rule section repeating it was removed.', '<strong>Diagnostic and test pages do not stay live</strong> on the public site. They are removed and return 404; a diagnostic route closes when its pages close.']
CORE_PATTERNS = ['<strong>Verify the render, not the bytes.</strong> A build is done when its behavior is witnessed.', 'Systems derive from their own content: generator counts, runtime solvers, derived palettes. <strong>No hand-maintained instance lists.</strong>', 'Porting means transplanting the actual code and diffing against it. <strong>Never re-implement from a summary.</strong>', 'A veto means fix the <strong>whole defect class</strong>, not the instance.', '<strong>Bump the stylesheet version on every CSS push</strong>, or the browser serves the cached file. Skipping it makes a shipped fix look unshipped.', 'Judge interactive and animated work <strong>on the real device</strong> it will be touched on, never by captures. A screenshot is evidence about pixels, not about feel.', '<strong>Convert each correction into a written rule the same day</strong>, so the next request in that family lands first try.', '<strong>Hold or publish exactly on the word given.</strong> Drafts stay drafted, sends stay unsent, until the release is explicit.', "Honor <strong>degree words</strong> literally: 'slightly' and 'a little' are specifications with magnitudes, not decoration.", '<strong>Ask one clear question when the missing piece is intent.</strong> Looking facts up unasked is resourcefulness; guessing intent is not.', '<strong>State adopted principles explicitly in every delegated brief.</strong> Builders do not inherit adopted skills on their own; adoption alone never reaches them.', '<strong>Preserve hedges and provenance at write time.</strong> Flattening uncertainty into a flat fact loses the part that made it trustworthy. Every memory write passes an ADD, UPDATE, SUPERSEDE, or NOOP gate.', '<strong>Account for interaction bugs by input type.</strong> Touchscreen, trackpad, and mouse travel different paths and fail differently; a fix proven on one proves nothing about the others.', '<strong>For present-tense facts, check the primary source first, then answer.</strong> A just-released product guessed at from stale knowledge had to be corrected twice before a lookup settled it.', '<strong>Aim first, generate inside the intent.</strong> Cheap generation does not remove rationing; it moves it to review, so a direction that cannot be verified gets cut while it is still cheap.', '<strong>Audit for a banned phrase by family, not exact string</strong>: a past-tense variant of a flagged filler phrase escaped an exact-match pass and was caught only in a delegated report. Variants are the defect class.', '<strong>An interrupted call has an unknown outcome, not a failed one.</strong> Verify at the destination, repo head and live page, before retrying, and retry only the work the check shows missing.']
CORE_NOTES = ['Resolution is never the performance budget. Optimize only what the <strong>eye cannot see</strong>.', 'The reference painting is demo-only. <strong>No nebula image ships</strong> on the site.', 'Reduced motion is a <strong>first-class state</strong>, designed in from the start.', 'When an artifact looks wrong, find the mechanism that produces <strong>exactly that artifact</strong> before redesigning around it.', 'Period art reads <strong>painted and grainy</strong>. A polished render lacks the character of the time it imitates.', 'Let the thing <strong>speak for itself</strong>. Copy does not narrate what a page or panel is.', 'The imprint on period designs is <strong>Utopian Learning Lab</strong>. The Scholastic logo never appears on them.', '<strong>Praise is earned and sparse.</strong> A compliment with nothing behind it is noise.', 'The same phrase twice is a <strong>script tell</strong>. Say it once, or say it differently.', 'No invented <strong>filler text</strong> in designs or prototypes. Only functional text and real words ship.', 'Cheap is <strong>not free</strong>. Credits spent solving the wrong problem are gone, and so is the review time that finds it.', 'Many lanes in. <strong>One signature out.</strong>', 'Pill controls are <strong>one size family with a deliberate gap</strong>. Flush neighbours at different sizes read as a mistake, not a design.']
CORE_SECTIONS = [('Core', 'Second Brain', ''), ('Second Brain', 'The public layer', '#panel-secondbrain'), ('Signals', 'Live telemetry', '#panel-signals'), ('Learnings', 'The log', '#panel-learnings'), ('Decisions', 'Set and latched', '#panel-decisions'), ('Patterns', 'Recurring rules', '#panel-patterns'), ('Notes', 'Loose chips', '#panel-notes'), ('Identity', 'Marlowe', '#panel-personality'), ('Publish Gate', 'What never ships', '#panel-gate')]

def latent_map_data():
    items = []
    group_angle = {"sunsets": -90, "shoreline": 0, "landscapes": 90, "details": 180}
    photos_block = re.search(r"var PHOTOS = \[(.*?)\];", gallery_js, re.S).group(1)
    for m in re.finditer(r"src: '(photos/[^']+)',\s+title: '([^']+)',\s+group: '([^']+)'", photos_block):
        src, title, group = m.groups()
        ang = math.radians(group_angle.get(group, 0) + _jitter(title, 26))
        rad = 0.052 + (zlib.crc32(title.encode()) % 100) / 100.0 * 0.075
        items.append({"kind": "photo", "title": title, "sub": group,
                      "rgb": _vibrant_color(os.path.join(SITE, src)), "size": 19,
                      "dx": round(math.cos(ang) * rad, 4), "dy": round(math.sin(ang) * rad * 0.78, 4),
                      "region": "photography", "href": "photography.html#photo-" + _slug(title)})
    for i, b in enumerate(BOOKS):
        rgb = _lighten(_hex_rgb(b["style"][0] if b.get("style") else "#3d2b18"), 0.34)
        if b["s"] == "The bar":
            dx, dy = 0.0, -0.055
        else:
            ang = math.radians(-160 + i * 42)
            dx, dy = math.cos(ang) * 0.075, math.sin(ang) * 0.055
        items.append({"kind": "book", "title": b["t"], "sub": b["s"] + " · " + b["a"],
                      "rgb": rgb, "size": 18, "dx": round(dx, 4), "dy": round(dy, 4),
                      "region": "bookshelf", "href": "bookshelf.html#book-" + _slug(b["t"])})
    # Worlds derive from the Dreamscape slices declared in this
    # file, so a new pair joins the map the day it ships.
    src_self = open(os.path.abspath(__file__)).read()
    world_hits = re.findall(r'<img src="art/([\w.-]+\.jpg)"[^>]*>\s*<span class="slice-title">([^<]+)</span>', src_self)
    nw = len(world_hits)
    for wi, (fname, title) in enumerate(world_hits):
        frac = (wi + 0.5) / nw if nw else 0.5
        items.append({"kind": "world", "title": title, "sub": "Dreamscape",
                      "rgb": _vibrant_color(os.path.join(SITE, "art", fname)), "size": 33,
                      "dx": round((frac - 0.5) * 0.19, 4), "dy": -0.04 if wi % 2 == 0 else 0.04,
                      "region": "worlds", "href": "dreams.html"})
    src_text = open(os.path.abspath(__file__)).read()
    for m in re.finditer(r'project\("([\w-]+)\.html", "([^"]+)", "([^"]+)"', src_text):
        slug, name, status = m.groups()
        h = zlib.crc32(name.encode())
        ang = math.radians(h % 360)
        items.append({"kind": "project", "title": name, "sub": status,
                      "rgb": _lighten([77, 163, 255], 0.1 + (h % 40) / 100.0), "size": 22,
                      "dx": round(math.cos(ang) * 0.07, 4), "dy": round(math.sin(ang) * 0.05, 4),
                      "region": "projects", "href": slug + ".html"})
    for i, p in enumerate(POSTS):
        h = zlib.crc32(p["title"].encode())
        ang = math.radians(-160 + i * 42)
        items.append({"kind": "post", "title": p["title"], "sub": "Blog \u00b7 " + p["date"].strftime("%b %Y"),
                      "rgb": _lighten([150, 130, 255], 0.1 + (h % 30) / 100.0), "size": 18,
                      "dx": round(math.cos(ang) * 0.075, 4), "dy": round(math.sin(ang) * 0.055, 4),
                      "region": "writing", "href": p["fname"]})
    # Core is NOT on the Atlas: Adam removed all Core listings from
    # the map on 2026-11-17. The Core page keeps its own brain map;
    # nothing from CORE_* is added to the Atlas items or regions.
    # Clusters breathe a tad: each region's offsets scale out from
    # their own centroid, then a deterministic relaxation enforces a
    # minimum separation so no two points sit on top of each other.
    by_region = {}
    for it in items:
        by_region.setdefault(it["region"], []).append(it)
    for lst in by_region.values():
        cx = sum(i["dx"] for i in lst) / len(lst)
        cy = sum(i["dy"] for i in lst) / len(lst)
        for i in lst:
            i["dx"] = round(cx + (i["dx"] - cx) * 1.3, 4)
            i["dy"] = round(cy + (i["dy"] - cy) * 1.3, 4)
        for _pass in range(80):
            moved = False
            for a in range(len(lst)):
                for b in range(a + 1, len(lst)):
                    ddx = lst[b]["dx"] - lst[a]["dx"]
                    ddy = lst[b]["dy"] - lst[a]["dy"]
                    d2 = ddx * ddx + ddy * ddy
                    if d2 < 0.001024:  # 0.032 ** 2
                        d = math.sqrt(d2)
                        if d < 0.0005:
                            ddx, ddy, d = 0.001, 0.0, 0.001
                        push = (0.032 - d) / 2 + 0.001
                        ux, uy = ddx / d, ddy / d
                        lst[a]["dx"] -= ux * push; lst[a]["dy"] -= uy * push
                        lst[b]["dx"] += ux * push; lst[b]["dy"] += uy * push
                        moved = True
            if not moved:
                break
        for i in lst:
            i["dx"] = round(i["dx"], 4); i["dy"] = round(i["dy"], 4)

    regions = {
        # Fog hues are fixed saturated anchors, not averages of the
        # items' colors -- averaging a dozen hues lands on brown-gray.
        # Composed like a nebula: teal upper-left, rose upper-right,
        # ember lower-left, gold lower-right.
        "photography": {"label": "PHOTOGRAPHY", "fx": 0.30, "fy": 0.44, "rgb": [34, 190, 205]},
        "bookshelf": {"label": "BOOKSHELF", "fx": 0.76, "fy": 0.40, "rgb": [216, 96, 158]},
        "worlds": {"label": "DREAMSCAPE", "fx": 0.24, "fy": 0.80, "rgb": [228, 96, 52]},
        "projects": {"label": "PROJECTS", "fx": 0.74, "fy": 0.79, "rgb": [226, 182, 92]},
        "writing": {"label": "WRITING", "fx": 0.50, "fy": 0.32, "rgb": [150, 130, 255]},
    }
    return {"regions": regions, "items": items}

LATENT_DATA = latent_map_data()

def _map_group(heading, page_href, region):
    lis = "\n".join(
        '        <li><a href="%s">%s</a></li>' % (it["href"], it["title"])
        for it in LATENT_DATA["items"] if it["region"] == region)
    return ('      <div class="map-group">\n'
            '        <h3><a href="%s">%s</a></h3>\n'
            '        <ul>\n%s\n        </ul>\n'
            '      </div>') % (page_href, heading, lis)

sitemap_body = """  <canvas id="latent-map" aria-hidden="true"></canvas>
  <div id="latent-hit"></div>
  <div class="latent-glass-layer" aria-hidden="true"></div>
  <script>document.body.classList.add('sitemap-body');</script>
  <div class="sitemap-flow">
  <section class="latent-intro">
    <button class="latent-scrollzone" id="scroll-zone" type="button" aria-label="Scroll down to the list">
      <span class="zone-label">Scroll for the list</span>
      <span class="scroll-cue zone-cue" aria-hidden="true"><span></span></span>
    </button>
  </section>
  <section class="sitemap-list-sec">
    <h2>Everything, as a list</h2>
    <p class="section-note">The same map with the magic turned off: every piece of the site, grouped the way the space groups it.</p>
    <div class="map-groups">
/*__GROUPS__*/
    </div>
  </section>
  </div>
""".replace("/*__GROUPS__*/", "\n".join([
    _map_group("Photography", "photography.html", "photography"),
    _map_group("Bookshelf", "bookshelf.html", "bookshelf"),
    _map_group("Blog", "blog.html", "writing"),
    _map_group("Dreamscape", "dreams.html", "worlds"),
    _map_group("Projects", "work.html", "projects"),
]))


LATENT_MAP_JS = r"""<script>
(function () {
  'use strict';
  // Baked in at build time by build_pages.py: every item on this site is
  // a point here, colored by a measured feature of itself. The canvas is
  // a fixed full-page background; scrolling fades the map's content out
  // and raises a frosted-glass layer with the plain list on it.
  var DATA = /*__DATA__*/null;
  var canvas = document.getElementById('latent-map');
  var glassEl = document.querySelector('.latent-glass-layer');
  var hit = document.getElementById('latent-hit');
  var zone = document.getElementById('scroll-zone');
  var cueEl = zone;
  if (!canvas || !DATA) return;
  var ctx = canvas.getContext('2d');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, DPR = 1;
  var fogC = null, fctx = null, FOGRES = 0.65;

  function boost(rgb) {
    var avg = (rgb[0] + rgb[1] + rgb[2]) / 3;
    var out = rgb.map(function (c) { return Math.max(0, Math.min(255, Math.round(avg + (c - avg) * 3.1))); });
    var mx = Math.max(out[0], out[1], out[2]);
    if (mx > 1) { var f = Math.min(2.0, 242 / mx); out = out.map(function (c) { return Math.min(255, Math.round(c * f)); }); }
    return out;
  }
  function makeGlow(rgb) {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.95)');
    grad.addColorStop(0.22, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.47)');
    grad.addColorStop(0.58, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.11)');
    grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return c;
  }
  function makeSpark(rgb) {
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var g = c.getContext('2d');
    g.translate(24, 24);
    var grad = g.createRadialGradient(0, 0, 0, 0, 0, 24);
    grad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.95)');
    grad.addColorStop(0.4, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.4)');
    grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -24); g.quadraticCurveTo(2.5, -2.5, 24, 0); g.quadraticCurveTo(2.5, 2.5, 0, 24);
    g.quadraticCurveTo(-2.5, 2.5, -24, 0); g.quadraticCurveTo(-2.5, -2.5, 0, -24);
    g.fill();
    return c;
  }
  var probeSprite = makeGlow([77, 163, 255]);
  var cometSprite = makeSpark([77, 163, 255]);

  // The dynamic nebula: the demo's Improved implementation, lifted
  // whole. Shared periodic fbm + ridge fields are sampled as ALPHA
  // MASKS and colorized by a three-stop palette per region (deep,
  // anchor, hot). Density throws the field's bottom away
  // (smoothstep 0.46-0.84) -- that is where the contrast lives:
  // transparent depths, structured bodies, hot filaments.
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function clampF(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerpF(a, b, t) { return a + (b - a) * t; }
  function smoothstepF(a, b, x) { var t = clampF((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function paletteAt(pal, t) {
    var c1 = t < 0.5 ? pal[0] : pal[1], c2 = t < 0.5 ? pal[1] : pal[2], u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    return [lerpF(c1[0], c2[0], u), lerpF(c1[1], c2[1], u), lerpF(c1[2], c2[2], u)];
  }
  var PALS = {
    photography: [[24, 56, 128], [34, 190, 205], [178, 246, 240]],
    bookshelf: [[103, 42, 144], [216, 96, 158], [255, 198, 226]],
    worlds: [[118, 22, 32], [228, 96, 52], [255, 216, 148]],
    projects: [[153, 81, 22], [226, 182, 92], [255, 242, 198]],
    writing: [[48, 34, 119], [150, 130, 255], [226, 218, 255]]
  };
  // Ink mode (Adam, 2026-11-17): in the light theme the map is not a
  // galaxy -- it is ink spilled on graph paper. One graphite ramp for
  // every region (pale at the thin edges, deep ink at the dense core),
  // a paper ground, and the grid showing through the dust lanes.
  // DARK mirrors the visitor's theme; applyTheme() below swaps the
  // sprite sets when the toggle flips it.
  var PALS_INK = [[198, 199, 204], [105, 107, 114], [25, 26, 30]];
  var INK_RGB = [35, 37, 41];
  var INK_CSS = '#26282D';
  var PAPER = '#F2F1EC';
  var DARK = document.documentElement.getAttribute('data-theme') !== 'light';
  function drawPaperGrid(g) {
    g.save();
    g.lineWidth = 1;
    g.beginPath();
    g.strokeStyle = 'rgba(35, 37, 41, 0.050)';
    for (var gx = 13; gx < W; gx += 26) { g.moveTo(gx, 0); g.lineTo(gx, H); }
    for (var gy = 13; gy < H; gy += 26) { g.moveTo(0, gy); g.lineTo(W, gy); }
    g.stroke();
    g.beginPath();
    g.strokeStyle = 'rgba(35, 37, 41, 0.085)';
    for (var mx = 65; mx < W; mx += 130) { g.moveTo(mx, 0); g.lineTo(mx, H); }
    for (var my = 65; my < H; my += 130) { g.moveTo(0, my); g.lineTo(W, my); }
    g.stroke();
    g.restore();
  }
  var probeSpriteInk = makeGlow(INK_RGB);
  var fbmField = null, ridgeField = null, distArr = null, angBinArr = null;
  var improvedSprites = {}, filamentSprites = {}, dustFieldSprite = null, improvedReady = false;
  function makePeriodicNoise(freq, seed) {
    var r = mulberry32(seed), grid = [];
    for (var i = 0; i < freq * freq; i++) grid.push(r());
    return function (u, v) {
      var x = u * freq, y = v * freq;
      var x0 = Math.floor(x), y0 = Math.floor(y);
      var fx = x - x0, fy = y - y0;
      var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      function at(a, b) { return grid[(((b % freq) + freq) % freq) * freq + (((a % freq) + freq) % freq)]; }
      return lerpF(lerpF(at(x0, y0), at(x0 + 1, y0), sx), lerpF(at(x0, y0 + 1), at(x0 + 1, y0 + 1), sx), sy);
    };
  }
  function buildFields(size) {
    var octF = [makePeriodicNoise(3, 11), makePeriodicNoise(6, 23), makePeriodicNoise(12, 37), makePeriodicNoise(24, 51)];
    var octR = [makePeriodicNoise(3, 71), makePeriodicNoise(6, 83), makePeriodicNoise(12, 97)];
    fbmField = new Float32Array(size * size); ridgeField = new Float32Array(size * size);
    var gains = [1, 0.5, 0.25, 0.125], rGains = [1, 0.5, 0.25];
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
      var u = x / size, v = y / size, f = 0, rg = 0, i;
      for (i = 0; i < 4; i++) f += gains[i] * octF[i](u, v); f /= 1.875;
      for (i = 0; i < 3; i++) { var n = octR[i](u, v); rg += rGains[i] * (1 - Math.abs(2 * n - 1)); } rg /= 1.75;
      fbmField[y * size + x] = f; ridgeField[y * size + x] = rg;
    }
  }
  function buildGeom(size) {
    distArr = new Float32Array(size * size); angBinArr = new Uint16Array(size * size);
    var half = size / 2;
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
      var i = y * size + x, dx = (x - half) / half, dy = (y - half) / half;
      distArr[i] = Math.sqrt(dx * dx + dy * dy);
      angBinArr[i] = Math.floor((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) * 719.99);
    }
  }
  function edgeTable(ph1, ph2) {
    var e = new Float32Array(720);
    for (var b = 0; b < 720; b++) { var ang = b / 720 * 2 * Math.PI - Math.PI; e[b] = 0.86 + 0.16 * Math.sin(ang * 3 + ph1) + 0.12 * Math.sin(ang * 5 + ph2) + 0.08 * Math.sin(ang * 8 + ph1 * 2); }
    return e;
  }
  function wrappedIdx(size, off) { var a = new Int32Array(size); for (var i = 0; i < size; i++) { var v = i + off; a[i] = v >= size ? v - size : (v < 0 ? v + size : v); } return a; }
  function buildImprovedSprite(pal, fx, fy, spriteIdx, size) {
    var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d');
    var img = g.createImageData(size, size), d = img.data;
    var ox = (spriteIdx * 67 + (pal[0][0] % 40)) % size, oy = (spriteIdx * 41 + 13) % size, ox2 = (ox * 2) % size;
    var colIdx = wrappedIdx(size, ox), rowIdx = wrappedIdx(size, oy), colIdx2 = wrappedIdx(size, ox2);
    var edge = edgeTable(spriteIdx * 1.93 + fx * 9, spriteIdx * 3.71 + fy * 7);
    for (var y = 0; y < size; y++) {
      var rowBase = rowIdx[y] * size, rowBaseSrc = y * size;
      for (var x = 0; x < size; x++) {
        var i = rowBaseSrc + x, pi = i * 4;
        var v = fbmField[rowBase + colIdx[x]];
        var rd = ridgeField[rowBase + colIdx2[x]];
        var fall = smoothstepF(edge[angBinArr[i]], edge[angBinArr[i]] - 0.55, distArr[i]);
        if (fall <= 0.001) { d[pi + 3] = 0; continue; }
        // Fog tuning (Adam, 2026-11-17): cutoff band raised and
        // narrowed from 0.46-0.84 to 0.50-0.80 -- slightly less fog
        // overall, slightly more contrast between body and depths.
        var dens = smoothstepF(0.50, 0.80, v);
        var alpha = clampF(dens * 1.15 - 0.08, 0, 1) * fall;
        var fil = smoothstepF(0.72, 0.95, rd) * fall;
        var t = clampF(dens + 0.35 * fil, 0, 1);
        var col = paletteAt(pal, t);
        // Slight saturation lift (Adam, 2026-11-17): push each channel
        // 18% away from the pixel's own mean so the fog carries more
        // color at the same brightness.
        var avgC = (col[0] + col[1] + col[2]) / 3;
        col = [clampF(avgC + (col[0] - avgC) * 1.18, 0, 255), clampF(avgC + (col[1] - avgC) * 1.18, 0, 255), clampF(avgC + (col[2] - avgC) * 1.18, 0, 255)];
        alpha = clampF(alpha + fil * 0.25, 0, 1);
        // The rim rule: alpha must reach TRUE ZERO well inside the
        // sprite's square, on every bearing. The angular edge table
        // runs past 1.0, so without this window the fog is clipped
        // by the canvas border on those bearings and every stamp
        // carries hard rim segments -- invisible at rest, glaring
        // the moment a stamp moves.
        alpha *= smoothstepF(1.0, 0.70, distArr[i]);
        if (alpha <= 0.003) { d[pi + 3] = 0; continue; }
        for (var ch = 0; ch < 3; ch++) {
          var cv = col[ch]; var cf = Math.min(1, cv, 255 - cv); if (cf < 0) cf = 0;
          d[pi + ch] = clampF(cv + (Math.random() + Math.random() - 1) * cf, 0, 255);
        }
        d[pi + 3] = alpha * 255;
      }
    }
    g.putImageData(img, 0, 0); return c;
  }
  function buildFilamentSprite(pal, idx, size) {
    var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d');
    var img = g.createImageData(size, size), d = img.data;
    var colIdx = wrappedIdx(size, (idx * 89 + 31) % size), rowIdx = wrappedIdx(size, (idx * 53 + 7) % size);
    for (var y = 0; y < size; y++) {
      var rowBase = rowIdx[y] * size, rowBaseSrc = y * size;
      for (var x = 0; x < size; x++) {
        var i = rowBaseSrc + x, pi = i * 4;
        var rd = ridgeField[rowBase + colIdx[x]];
        var fall = smoothstepF(1.0, 0.35, distArr[i]);
        var a = smoothstepF(0.78, 0.97, rd) * fall * smoothstepF(1.0, 0.75, distArr[i]);
        if (a <= 0.01) { d[pi + 3] = 0; continue; }
        var col = paletteAt(pal, 0.65 + 0.35 * a);
        d[pi] = col[0]; d[pi + 1] = col[1]; d[pi + 2] = col[2]; d[pi + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0); return c;
  }
  function buildDustSprite(size) {
    var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d');
    var img = g.createImageData(size, size), d = img.data;
    var colIdx = wrappedIdx(size, 120 % size), rowIdx = wrappedIdx(size, 45 % size);
    for (var y = 0; y < size; y++) {
      var rowBase = rowIdx[y] * size, rowBaseSrc = y * size;
      for (var x = 0; x < size; x++) {
        var i = rowBaseSrc + x, pi = i * 4;
        var rd = ridgeField[rowBase + colIdx[x]];
        var fall = smoothstepF(0.98, 0.3, distArr[i]);
        var a = smoothstepF(0.74, 0.96, rd) * fall;
        d[pi] = 255; d[pi + 1] = 255; d[pi + 2] = 255; d[pi + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0); return c;
  }
  // Regions added by the generator may have no hand-tuned palette;
  // derive a 3-stop ramp from the region's own colour so a new
  // region can never take the map down or arrive unstyled.
  function derivePal(rgb) {
    var deep = rgb.map(function (c) { return Math.round(c * 0.36); });
    var pale = rgb.map(function (c) { return Math.round(c + (255 - c) * 0.72); });
    return [deep, rgb.slice(), pale];
  }

  function generateImproved() {
    var size = 256;
    buildFields(size); buildGeom(size);
    var t0 = performance.now();
    var probeSet = [];
    for (var k = 0; k < 4; k++) probeSet.push(buildImprovedSprite(DARK ? PALS.photography : PALS_INK, 0.30, 0.44, k, size));
    if ((performance.now() - t0) * 4.2 > 200) { size = 192; buildFields(size); buildGeom(size); probeSet = null; }
    Object.keys(DATA.regions).forEach(function (k) {
      var r = DATA.regions[k], pal = DARK ? (PALS[k] || derivePal(r.rgb)) : PALS_INK, a = [], f = [];
      for (var i2 = 0; i2 < 4; i2++) a.push(probeSet && k === 'photography' ? probeSet[i2] : buildImprovedSprite(pal, r.fx, r.fy, i2, size));
      for (var j2 = 0; j2 < 2; j2++) f.push(buildFilamentSprite(pal, j2, size));
      improvedSprites[k] = a; filamentSprites[k] = f;
    });
    dustFieldSprite = buildDustSprite(size);
    improvedReady = true;
  }
  // Living weather: 9 advecting stamps + 1 huge faint ambient wash
  // per region. Centres ride the same wander current the points use,
  // held by a soft home spring weak enough that border stamps stray
  // into neighbouring hues -- screen overlaps mix the intermediate
  // colours on their own. Homes themselves orbit slowly.
  var fogStamps = {}, allStamps = [], fogTime = -1;
  var pvxS = 0, pvyS = 0; // probe velocity, smoothed and clamped for the fog
  function buildFogStamps() {
    fogStamps = {}; allStamps = [];
    var r = mulberry32(2027);
    Object.keys(DATA.regions).forEach(function (k) {
      var arr = [];
      arr.push({ key: k, wash: true, bx: (r() * 2 - 1) * 0.08, by: (r() * 2 - 1) * 0.08, x: -1, y: -1, vx: 0, vy: 0, wx: 0, wy: 0, sizeMul: 2.9, alpha: 0.048, rot: r() * 6.283, rotV: (r() < 0.5 ? -1 : 1) * 0.0009, ph: r() * 6.283, sp: 0.4 + r() * 0.5, spr: 1, bright: 0, orbit: 14 });
      for (var k2 = 0; k2 < 9; k2++) {
        var ang = r() * 6.283, rad = Math.pow(r(), 0.65);
        arr.push({ key: k, wash: false, bx: Math.cos(ang) * rad * 0.36, by: Math.sin(ang) * rad * 0.32, x: -1, y: -1, vx: 0, vy: 0, wx: 0, wy: 0, sizeMul: 1.25 + r() * 0.75, alpha: 0.21 + r() * 0.12, rot: r() * 6.283, rotV: (r() < 0.5 ? -1 : 1) * (0.0006 + r() * 0.0012), ph: r() * 6.283, sp: 0.5 + r() * 0.7, spr: k2 % 4, bright: 0, orbit: 30 + r() * 110 });
      }
      fogStamps[k] = arr;
      for (var j = 0; j < arr.length; j++) allStamps.push(arr[j]);
    });
  }
  function stepFogOnce(dt, tSec) {
    if (!allStamps.length) return;
    if (fogTime < 0) fogTime = tSec; else fogTime += dt;
    pvxS += (clampF(probeVx, -14, 14) - pvxS) * 0.12;
    pvyS += (clampF(probeVy, -14, 14) - pvyS) * 0.12;
    var minWH = Math.min(W, H), f60 = dt * 60;
    for (var si = 0; si < allStamps.length; si++) {
      var s = allStamps[si], reg = DATA.regions[s.key];
      var hx = reg.cx + s.bx * minWH + Math.sin(fogTime * 0.017 * s.sp + s.ph) * s.orbit;
      var hy = reg.cy + s.by * minWH + Math.cos(fogTime * 0.013 * s.sp + s.ph * 1.3) * s.orbit * 0.8;
      if (s.x < 0) { s.x = hx; s.y = hy; }
      if (dt > 0) {
        var ang = Math.sin(s.x * 0.0016 + fogTime * 0.21) * 1.7 + Math.cos(s.y * 0.0019 - fogTime * 0.17) * 1.7 + Math.sin((s.x + s.y) * 0.0006 + fogTime * 0.07) * 0.9;
        var adv = s.wash ? 0.004 : 0.009;
        s.vx += Math.cos(ang) * adv * f60; s.vy += Math.sin(ang) * adv * f60;
        s.vx += (hx - s.x) * 0.00015 * f60; s.vy += (hy - s.y) * 0.00015 * f60;
        var dampF2 = Math.pow(0.95, f60);
        s.vx *= dampF2; s.vy *= dampF2;
        s.x += s.vx * f60 + s.wx * f60; s.y += s.vy * f60 + s.wy * f60;
        var wakeDamp = Math.pow(0.955, f60);
        s.wx *= wakeDamp; s.wy *= wakeDamp;
        if (s.wx > 2.2) s.wx = 2.2; else if (s.wx < -2.2) s.wx = -2.2;
        if (s.wy > 2.2) s.wy = 2.2; else if (s.wy < -2.2) s.wy = -2.2;
        s.rot += s.rotV * dt;
        // Clearing is the point: the probe's wake shoves the fog
        // aside as it passes. The velocity feeding it is smoothed
        // and clamped (pvxS), so a fast flick clears hard without a
        // single-frame spike -- the shove is the same, the jitter
        // that used to ride on it is not.
        var bTarget = 0;
        if (probe.active && probe.x > -500) {
          var pdx = s.x - probe.x, pdy = s.y - probe.y, pd2 = Math.sqrt(pdx * pdx + pdy * pdy);
          if (pd2 < 230) {
            var fall = 1 - pd2 / 230;
            s.wx += pvxS * 60 * dt * fall * 0.65; s.wy += pvyS * 60 * dt * fall * 0.65;
            bTarget = fall;
          }
        }
        s.bright += (bTarget - s.bright) * Math.min(1, dt * (bTarget > s.bright ? 6 : 2));
      }
    }
  }
  function stepFogStamps(dt, tSec) {
    // Substepped, so a hitched or high-refresh frame can never move
    // a stamp further than one 60Hz step would: no dt spikes.
    var nSub = dt > 0.021 ? 2 : 1, sdt = dt / nSub;
    for (var q = 0; q < nSub; q++) stepFogOnce(sdt, tSec);
  }

  // Living grain: four noise tiles cycled at 1:1 -- the researched
  // counter to 8-bit banding in the painting's smooth gradients.
  var grainTiles = [], grainPats = null;
  for (var gi = 0; gi < 4; gi++) {
    var gc = document.createElement('canvas'); gc.width = gc.height = 140;
    var gg = gc.getContext('2d');
    var gid = gg.createImageData(140, 140);
    for (var gq = 0; gq < gid.data.length; gq += 4) {
      var gv = 116 + Math.floor(Math.random() * 24);
      gid.data[gq] = gid.data[gq + 1] = gid.data[gq + 2] = gv; gid.data[gq + 3] = 255;
    }
    gg.putImageData(gid, 0, 0);
    grainTiles.push(gc);
  }

  var regionKeys = Object.keys(DATA.regions);
  regionKeys.forEach(function (k, i) {
    var r = DATA.regions[k];
    r.key = k; r.seed = i * 1.73 + 0.6; r.cx = 0; r.cy = 0;
    r.anchor = !!r.rgb; // baked-in saturated fog hue beats the average
    if (!r.rgb) r.rgb = [120, 120, 160];
  });

  var items = DATA.items.map(function (d) {
    var rgb = boost(d.rgb);
    return {
      kind: d.kind, title: d.title, sub: d.sub, rgb: rgb, size: d.size,
      dx: d.dx, dy: d.dy, region: d.region, href: d.href,
      sprite: makeGlow(DARK ? rgb : INK_RGB),
      css: 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')',
      x: 0, y: 0, vx: 0, vy: 0, lit: 0, flash: 0, ph: Math.random() * Math.PI * 2
    };
  });
  regionKeys.forEach(function (k) {
    if (DATA.regions[k].anchor) return; // anchored fog hue stands
    var list = items.filter(function (p) { return p.region === k; });
    if (!list.length) return;
    var r = [0, 0, 0];
    list.forEach(function (p) { r[0] += p.rgb[0]; r[1] += p.rgb[1]; r[2] += p.rgb[2]; });
    DATA.regions[k].rgb = [Math.round(r[0] / list.length), Math.round(r[1] / list.length), Math.round(r[2] / list.length)];
  });
  generateImproved();
  buildFogStamps();

  // Theme flips rebuild the sprite sets in the other mode: coloured
  // nebula sprites for dark, graphite ink sprites for light. The
  // frame loop reads DARK for every colour decision, so a flip is
  // just new sprites plus the flag.
  function applyTheme() {
    DARK = document.documentElement.getAttribute('data-theme') !== 'light';
    generateImproved();
    items.forEach(function (p) { p.sprite = makeGlow(DARK ? p.rgb : INK_RGB); });
    filler.forEach(function (p) { p.sprite = makeGlow(DARK ? p.rgb : INK_RGB); });
    sparks = [];
    if (DARK) buildSparks();
    comets.length = 0;
  }
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  var filler = [];
  var seed = 987654321;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function buildFiller() {
    filler = [];
    var n = Math.round(Math.min(1050, Math.max(420, W * H / 2100)));
    for (var i = 0; i < n; i++) {
      var src = items[Math.floor(rnd() * items.length)];
      filler.push({ hx: rnd(), hy: rnd(), x: 0, y: 0, vx: 0, vy: 0, sprite: src.sprite, rgb: src.rgb, s: 3 + rnd() * 8, ph: rnd() * Math.PI * 2, lit: 0, flash: 0 });
    }
  }
  var stars = [];
  function buildStars() {
    stars = [];
    var n = Math.round(Math.min(560, Math.max(220, W * H / 3400)));
    for (var i = 0; i < n; i++) {
      var r = rnd();
      var tintRoll = rnd();
      stars.push({
        hx: rnd(), hy: rnd(),
        s: r < 0.7 ? 1 : (r < 0.95 ? 1.7 : 2.5),
        a: 0.24 + rnd() * 0.52, ph: rnd() * Math.PI * 2, sp: 0.3 + rnd() * 1.1,
        tint: tintRoll < 0.1 ? '255,227,179' : (tintRoll < 0.22 ? '207,228,255' : '255,255,255')
      });
    }
  }
  var sparks = [];
  function buildSparks() {
    sparks = [];
    for (var i = 0; i < 48; i++) { var sit = items[Math.floor(Math.random() * items.length)]; sparks.push({ x: Math.random() * W, y: Math.random() * H, s: 10 + Math.random() * 24, ph: Math.random() * Math.PI * 2, sp: 0.4 + Math.random() * 1.0, sprite: makeSpark(sit.rgb) }); }
  }

  // The constellation web: each point keeps faint permanent threads
  // to its two nearest neighbors in its own region, so the map reads
  // as a connected space even when the probe is somewhere else. The
  // probe's bright threads layer on top of these.
  var webPairs = [];
  (function () {
    var seen = {};
    items.forEach(function (p, i) {
      var near = items.map(function (q, j) {
        if (j === i || q.region !== p.region) return null;
        var ddx = q.dx - p.dx, ddy = q.dy - p.dy;
        return { j: j, d: ddx * ddx + ddy * ddy };
      }).filter(Boolean).sort(function (a, b) { return a.d - b.d; }).slice(0, 2);
      near.forEach(function (nb) {
        var key = Math.min(i, nb.j) + '-' + Math.max(i, nb.j);
        if (!seen[key]) { seen[key] = 1; webPairs.push([items[i], items[nb.j]]); }
      });
    });
  })();

  var probe = { x: 0, y: 0, tx: 0, ty: 0, active: false, last: 0 };
  var trail = [];
  var bursts = [];
  var comets = [];
  var nextComet = 4000, nextAuto = 5000, nextFixate = 8000;
  var fixate = null;
  var probeVx = 0, probeVy = 0;
  var nearItem = null, nearItemD = 1e9;

  // The glass turn: scroll position drives a target; the render loop
  // eases toward it, fading the map's content while the DOM glass layer
  // rises over the still-living nebula.
  var glassTarget = 0, glassCur = 0, lastGlassWrite = -1;
  // The view state flip, with hysteresis: past 60% of a screen the
  // page is content (the hit surface goes inert via data-view and
  // the page scrolls like any other page); back under 35% it is the
  // map again. Between the thresholds the previous state stands, so
  // a visitor parked mid-turn never faces a surface that does
  // neither. The flip only ever affects the NEXT gesture, and the
  // initial state is read from the actual scroll position, so a
  // restored or deep-linked page starts in the right one.
  var viewState = '';
  function onScroll() {
    var vh = window.innerHeight || 1;
    var y = window.scrollY || window.pageYOffset || 0;
    glassTarget = Math.max(0, Math.min(1, (y - vh * 0.42) / (vh * 0.55)));
    var st = viewState;
    if (viewState === '') st = y > vh * 0.6 ? 'content' : 'map';
    else if (y > vh * 0.6) st = 'content';
    else if (y < vh * 0.35) st = 'map';
    if (st !== viewState) {
      viewState = st;
      document.body.setAttribute('data-view', st);
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  var lastRW = 0, lastRH = 0;
  // Runtime layout, written for this map. The baked anchors are the
  // composition: centres start at their anchors and move only when a
  // hard constraint forces it, by the least amount that satisfies
  // the constraint (project out along the axis of least penetration;
  // separation corrections split evenly). Hard constraints: centres
  // stay in the safe rect, out of the overlay chrome (header, scroll
  // cue -- measured live from the DOM), with clearance for the label
  // above each centre. Everything keys off the centres, so
  // the solve adapts fog, labels and points together, and a new
  // region needs nothing but its anchor.
  function layoutRegions() {
    var mX = Math.max(20, W * 0.07), mY = Math.max(20, H * 0.06);
    var zones = [];
    ['.site-header', '.latent-scrollzone'].forEach(function (sel) {
      var el = document.querySelector(sel);
      if (!el) return;
      var b = el.getBoundingClientRect(), pad = 44;
      var z = { x0: b.left - pad, y0: b.top - pad, x1: b.right + pad, y1: b.bottom + pad };
      zones.push(z);
    });
    var labelLift = H * 0.16 + 10; // region labels sit above their centers
    var reach = {};
    regionKeys.forEach(function (k) {
      var rx = 0, ry = 0, rs = 0;
      items.forEach(function (p) {
        if (p.region !== k) return;
        rx = Math.max(rx, Math.abs(p.dx) * W); ry = Math.max(ry, Math.abs(p.dy) * H);
        rs = Math.max(rs, p.size);
      });
      reach[k] = { x: rx + rs / 2 + 40, y: ry + rs / 2 + 40 }; // + sway & breathing margin
    });
    function project(p, z, liftExtra) {
      var y1 = z.y1 + (liftExtra || 0);
      if (p.x > z.x0 && p.x < z.x1 && p.y > z.y0 && p.y < y1) {
        var dl = p.x - z.x0, dr = z.x1 - p.x, dtp = p.y - z.y0, db = y1 - p.y;
        var m = Math.min(dl, dr, dtp, db);
        if (m === db) p.y = y1; else if (m === dtp) p.y = z.y0; else if (m === dl) p.x = z.x0; else p.x = z.x1;
        return true;
      }
      return false;
    }
    function pushOut(p, k) {
      zones.forEach(function (z) { project(p, z, labelLift); });
    }
    var pos = {};
    regionKeys.forEach(function (k) {
      var r = DATA.regions[k];
      pos[k] = { x: Math.min(Math.max(r.fx * W, mX), W - mX), y: Math.min(Math.max(r.fy * H, mY), H - mY) };
    });
    var minD = Math.min(W, H) * 0.30;
    for (var it = 0; it < 40; it++) {
      regionKeys.forEach(function (k) { pushOut(pos[k], k); });
      for (var a = 0; a < regionKeys.length; a++) for (var b2 = a + 1; b2 < regionKeys.length; b2++) {
        var pa = pos[regionKeys[a]], pb = pos[regionKeys[b2]];
        var dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d < minD) {
          var push = (minD - d) / 2, ux = dx / d, uy = dy / d;
          pa.x -= ux * push; pa.y -= uy * push; pb.x += ux * push; pb.y += uy * push;
        }
      }
      regionKeys.forEach(function (k) {
        var p = pos[k];
        p.x = Math.min(Math.max(p.x, mX), W - mX); p.y = Math.min(Math.max(p.y, mY), H - mY);
      });
    }
    regionKeys.forEach(function (k) { pushOut(pos[k], k); var r = DATA.regions[k]; r.x = pos[k].x; r.y = pos[k].y; });
  }

  function resize() {
    var nw = window.innerWidth, nh = window.innerHeight;
    // iOS fires resize as its URL bar collapses mid-scroll; rebuilding
    // the canvas then is a visible flash, so height-only jitter under
    // 180px with the same width is ignored — the fixed canvas is sized
    // by CSS anyway and a few hidden pixels cost nothing.
    if (lastRW && nw === lastRW && Math.abs(nh - lastRH) < 180) return;
    lastRW = nw; lastRH = nh;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = nw; H = nh;
    if (!W || !H) return;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!fogC) { fogC = document.createElement('canvas'); fctx = fogC.getContext('2d'); }
    fogC.width = Math.max(2, Math.round(W * FOGRES)); fogC.height = Math.max(2, Math.round(H * FOGRES));
    layoutRegions();
    if (!filler.length) { buildFiller(); if (DARK) buildSparks(); buildStars(); }
    items.forEach(function (p) { if (!p.x) { var r = DATA.regions[p.region]; p.x = r.x + p.dx * W; p.y = r.y + p.dy * H; } });
    filler.forEach(function (p) { if (!p.x) { p.x = p.hx * W; p.y = p.hy * H; } });
    if (!probe.x) { probe.x = probe.tx = W * 0.5; probe.y = probe.ty = H * 0.45; }
    ctx.fillStyle = DARK ? '#030209' : PAPER; ctx.fillRect(0, 0, W, H);
    onScroll();
  }
  window.addEventListener('resize', resize);

  // Interaction discipline: exploring never navigates by accident.
  // Hovering or dragging brings the magnetic probe onto a point and
  // its name shows on its own; stopping there selects it; tapping or
  // clicking the selected point again opens it. A drag never opens,
  // so browsing can't fire a link.
  var coarse = window.matchMedia('(pointer: coarse)').matches;
  var hitR = coarse ? 74 : 54;
  var selected = null, selectedAt = 0;
  var downPt = null, downAt = 0, downType = '';

  function sample(x, y) {
    bursts.push({ x: x, y: y, r: 6, a: 1 });
    if (bursts.length > 5) bursts.shift();
    items.concat(filler).forEach(function (p) {
      var dx = p.x - x, dy = p.y - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 210) p.flash = Math.max(p.flash, 1 - d / 210);
    });
  }

  // Input lives on a dedicated hit surface over the canvas (the
  // canvas itself stays pointer-events: none, purely visual). The
  // surface is the canvas's SIBLING, never a parent or child, so its
  // touch-action: none is never intersected with the scroll zone's
  // pan-y. Ownership of a touch is decided by hit-testing at
  // touchstart -- which element the finger landed on -- never by
  // classifying the gesture after it has begun: on iOS that window
  // closes before a classifier can act (claims must land on
  // touchstart or the first touchmove, root listeners are passive by
  // default, and moves turn uncancelable once scrolling starts).
  if (hit) {
    hit.addEventListener('pointermove', function (e) {
      probe.tx = e.clientX; probe.ty = e.clientY; probe.active = true; probe.last = performance.now();
    }, { passive: true });
    hit.addEventListener('pointerdown', function (e) {
      probe.tx = e.clientX; probe.ty = e.clientY; probe.active = true; probe.last = performance.now();
      downPt = { x: e.clientX, y: e.clientY }; downAt = performance.now(); downType = e.pointerType || 'mouse';
      try { hit.setPointerCapture(e.pointerId); } catch (err) {}
    }, { passive: true });
    // pointercancel is a normal end of a drag (system gesture,
    // second finger, rotation), never an error: reset and move on.
    hit.addEventListener('pointercancel', function () { downPt = null; probe.last = 0; }, { passive: true });
    // No long-press callout or menu over the map itself.
    hit.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    hit.addEventListener('pointerup', function (e) {
      if (!downPt) return;
      var moved = Math.abs(e.clientX - downPt.x) + Math.abs(e.clientY - downPt.y);
      var dt = performance.now() - downAt;
      var type = downType;
      downPt = null;
      if (glassCur > 0.4) return; // the map is glassed over; taps belong to the page
      if (moved > 16 || dt > 450) {
        // A drag, not a tap: it selects only if it came to rest
        // right on a point (within tap range of the release point).
        // Passing over points while browsing selects nothing -- the
        // names that lit up on the way were just the browse.
        var rest = null, restD = 1e9;
        items.forEach(function (p) {
          var dx = p.x - e.clientX, dy = p.y - e.clientY, d = dx * dx + dy * dy;
          if (d < restD) { restD = d; rest = p; }
        });
        if (rest && restD < hitR * hitR) { selected = rest; selectedAt = performance.now(); }
        return;
      }
      var best = null, bestD = 1e9;
      items.forEach(function (p) {
        var dx = p.x - e.clientX, dy = p.y - e.clientY, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = p; }
      });
      if (best && bestD < hitR * hitR) {
        // First contact selects; tapping the selected point again
        // opens it -- one model for mouse and touch alike.
        if (selected === best) {
          window.location.href = best.href;
          return;
        }
        selected = best; selectedAt = performance.now();
        probe.x = probe.tx = e.clientX; probe.y = probe.ty = e.clientY;
        return;
      }
      selected = null;
      sample(e.clientX, e.clientY);
    }, { passive: true });

    // Fallback claim for engines that ignore touch-action: none
    // (pre-13 iOS, embedded WebViews): non-passive listeners on the
    // surface ELEMENT itself -- window/document/body listeners are
    // passive by default in both Chrome and WebKit, so a claim there
    // would be ignored -- registered once at init, never inside a
    // handler, so the first touchmove is already covered.
    var claim = function (e) { if (e.cancelable) e.preventDefault(); };
    hit.addEventListener('touchstart', claim, { passive: false });
    hit.addEventListener('touchmove', claim, { passive: false });
  }

  // The scroll zone is the one place on the first screen where a
  // touch scrolls the page: it carries touch-action: pan-y in the
  // CSS, so drags starting on it are native browser scrolls. It is
  // also a button -- a tap (or Enter/Space) scrolls the list into
  // view directly. Once the page reaches the content, the state
  // flip above makes the hit surface inert and the whole page
  // scrolls normally, the zone included in what scrolls away.
  if (zone) {
    zone.addEventListener('click', function () {
      var sec = document.querySelector('.sitemap-list-sec');
      if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else window.scrollTo(0, window.innerHeight || 0);
    });
  }

  var running = true, raf = null;

  function physics(p, hx, hy, t) {
    var ang = Math.sin(p.x * 0.0016 + t * 0.21) * 1.7 + Math.cos(p.y * 0.0019 - t * 0.17) * 1.7
            + Math.sin((p.x + p.y) * 0.0006 + t * 0.07) * 0.9;
    p.vx += Math.cos(ang) * 0.03 + (hx - p.x) * 0.0016 + (-(p.y - H / 2)) * 0.000016;
    p.vy += Math.sin(ang) * 0.03 + (hy - p.y) * 0.0016 + ((p.x - W / 2)) * 0.000016;
    for (var b = 0; b < bursts.length; b++) {
      var bu = bursts[b];
      var bdx = p.x - bu.x, bdy = p.y - bu.y, bd = Math.sqrt(bdx * bdx + bdy * bdy) || 1;
      var band = Math.abs(bd - bu.r);
      if (band < 52 && bd > 4) {
        var push = (1 - band / 52) * 0.78 * bu.a;
        p.vx += (bdx / bd) * push; p.vy += (bdy / bd) * push;
      }
    }
    // The magnetic well: inside ~190px the probe's field bends a
    // point's path toward it, with a tangential swirl so points lean
    // in and orbit slightly instead of collapsing onto the cursor.
    // The home spring still wins at range, so the map's composition
    // holds -- the field is felt, not obeyed.
    if (probe.active && glassCur < 0.5) {
      var mdx = probe.x - p.x, mdy = probe.y - p.y;
      var md = Math.sqrt(mdx * mdx + mdy * mdy);
      if (md < 190 && md > 12) {
        var mf = (1 - md / 190) * 0.045;
        p.vx += (mdx / md) * mf + (-mdy / md) * mf * 0.55;
        p.vy += (mdy / md) * mf + (mdx / md) * mf * 0.55;
      }
    }
    if (fixate) {
      var fdx = fixate.item.x - p.x, fdy = fixate.item.y - p.y;
      var fd = Math.sqrt(fdx * fdx + fdy * fdy) || 1;
      if (fd < 320 && fd > 6) {
        var pull = (1 - fd / 320) * 0.05 * fixate.strength;
        p.vx += (fdx / fd) * pull; p.vy += (fdy / fd) * pull;
      }
    }
    p.vx *= 0.925; p.vy *= 0.925;
    p.x += p.vx; p.y += p.vy;
    var dx = p.x - probe.x, dy = p.y - probe.y, d2 = dx * dx + dy * dy;
    var target = d2 < 19600 ? 1 - Math.sqrt(d2) / 140 : 0;
    p.lit += (target - p.lit) * (target > p.lit ? 0.34 : 0.06);
    p.flash *= 0.94;
  }

  function step(now) {
    var t = now * 0.001;
    // Ease the glass turn; cf is what remains of the map's content.
    glassCur += (glassTarget - glassCur) * 0.09;
    if (Math.abs(glassTarget - glassCur) < 0.002) glassCur = glassTarget;
    var cf = 1 - glassCur;
    // Style writes are throttled hard: a full-screen layer repainted
    // every frame is what made WebKit flicker.
    if (glassEl && Math.abs(glassCur - lastGlassWrite) >= 0.02) {
      lastGlassWrite = glassCur;
      glassEl.style.opacity = glassCur.toFixed(2);
      glassEl.style.visibility = glassCur < 0.01 ? 'hidden' : 'visible';
      // The scroll zone belongs to the map screen only: once the
      // turn begins it gets out of the way.
      if (cueEl) cueEl.classList.toggle('cue-gone', glassCur > 0.05);
    }

    // Full repaint every frame. The old translucent fade fill let
    // screen-blended fog integrate upward frame over frame into a
    // pastel white-out; the base now goes down opaque and the whole
    // field is drawn fresh. (The probe's trail is an explicit
    // polyline, so nothing the map needs came from the residue.)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = DARK ? '#030209' : PAPER;
    ctx.fillRect(0, 0, W, H);
    if (!DARK) drawPaperGrid(ctx);

    regionKeys.forEach(function (k) {
      var r = DATA.regions[k];
      r.cx = r.x + Math.sin(t * 0.13 + r.seed) * 32;
      r.cy = r.y + Math.cos(t * 0.105 + r.seed * 1.3) * 24;
    });

    var attract = !probe.active || now - probe.last > 3500;
    if (attract) {
      probe.tx = W * (0.5 + 0.36 * Math.sin(t * 0.23));
      probe.ty = H * (0.48 + 0.32 * Math.sin(t * 0.17 + 1.4));
      if (now > nextAuto && glassCur < 0.5) { sample(probe.x, probe.y); nextAuto = now + 4200 + Math.random() * 2800; }
    }
    // A whisper of magnetism, visual only: the probe light leans a
    // few pixels toward a point it drifts near -- enough to feel
    // the field breathe, never enough to steer the browse. No
    // capture, no lock-on, no riding: the pointer goes exactly
    // where it is put, and points are chosen deliberately.
    var pTx = probe.tx, pTy = probe.ty;
    if (!attract && glassCur < 0.5 && nearItem) {
      var ndx = nearItem.x - probe.tx, ndy = nearItem.y - probe.ty;
      var nd = Math.sqrt(ndx * ndx + ndy * ndy);
      if (nd < 185 && nd > 1) {
        var pull = (1 - nd / 185) * 0.22;
        pTx = probe.tx + ndx * pull; pTy = probe.ty + ndy * pull;
      }
    }
    var sprK = attract ? 0.05 : 0.17, sprD = attract ? 0.80 : 0.70;
    probeVx = (probeVx + (pTx - probe.x) * sprK) * sprD;
    probeVy = (probeVy + (pTy - probe.y) * sprK) * sprD;
    probe.x += probeVx;
    probe.y += probeVy;
    trail.unshift({ x: probe.x, y: probe.y });
    if (trail.length > 34) trail.pop();

    if (!fixate && now > nextFixate && glassCur < 0.5) {
      fixate = { item: items[Math.floor(Math.random() * items.length)], until: now + 3400, strength: 0 };
      nextFixate = now + 9000 + Math.random() * 7000;
    }
    if (fixate) {
      fixate.strength = Math.min(1, fixate.strength + 0.02);
      if (now > fixate.until) fixate = null;
    }

    // The nebula itself never fades: stars, fog, dust stay alive behind
    // the glass for the whole page.
    // The dynamic nebula, live (the demo's Improved draw): stamps
    // in screen blend, filaments and a 'lighter' hot core per
    // region, then dust lanes carved with destination-out.
    if (improvedReady) {
      // The fog is painted on its own low-res surface and composited
      // in a single blit below. Every heavy blend pass in this block
      // (screen stamps, lighter cores, destination-out dust lanes)
      // then costs FOGRES^2 of the main canvas's pixels -- that is
      // what keeps the drift and the touch-push smooth on phone GPUs.
      // The fog is soft gradient work, so the upscale is invisible;
      // no constant, palette, alpha or motion term changes -- only
      // the surface the fog is painted on moved.
      var _mctx = ctx; ctx = fctx;
      ctx.setTransform(FOGRES, 0, 0, FOGRES, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = DARK ? '#030209' : PAPER;
      ctx.fillRect(0, 0, W, H);
      if (!DARK) drawPaperGrid(ctx);
      var tt = t * 1000;
      var dtF = Math.min(0.05, Math.max(0.001, t - (stepFogStamps._lt === undefined ? t - 1 / 60 : stepFogStamps._lt)));
      stepFogStamps._lt = t;
      stepFogStamps(dtF, t);
      var minWH = Math.min(W, H), R = minWH * 0.60, regionSize = minWH * 0.52;
      ctx.globalCompositeOperation = DARK ? 'screen' : 'source-over';
      regionKeys.forEach(function (k, ridx) {
        var r = DATA.regions[k], cx = r.cx, cy = r.cy;
        var arr = fogStamps[k] || [];
        for (var k3 = 0; k3 < arr.length; k3++) {
          var s = arr[k3];
          if (s.x < 0) continue;
          var breathe = Math.sin(tt * 0.00045 * s.sp + s.ph);
          var size2 = R * s.sizeMul * 1.18 * (1 + 0.06 * breathe);
          var spr = improvedSprites[k][s.spr % improvedSprites[k].length];
          ctx.save();
          ctx.globalAlpha = clampF(s.alpha * (1 + 0.18 * breathe) + 0.10 * s.bright, 0, 0.62);
          ctx.translate(s.x, s.y);
          ctx.rotate(s.rot);
          ctx.scale(1, 0.75 + 0.25 * Math.sin(s.ph));
          ctx.drawImage(spr, -size2 / 2, -size2 / 2, size2, size2);
          ctx.restore();
        }
        for (var f = 0; f < 2; f++) {
          var fs = filamentSprites[k][f];
          var fsize = regionSize * (1.05 + f * 0.2) * (1 + 0.04 * Math.sin(tt * 0.0004 + f * 2 + ridx));
          ctx.save(); ctx.globalAlpha = 0.18 + 0.03 * Math.sin(tt * 0.0005 + f + ridx * 2);
          ctx.translate(cx + Math.sin(tt * 0.0001 + f * 3 + ridx) * 16, cy + Math.cos(tt * 0.00009 + f * 2) * 12);
          ctx.rotate(f * 1.7 + ridx + tt * 0.000015); ctx.scale(1, 0.42);
          ctx.drawImage(fs, -fsize / 2, -fsize / 2, fsize, fsize); ctx.restore();
        }
        ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
        var core = improvedSprites[k][0];
        var cs = regionSize * 0.44 * (1 + 0.05 * Math.sin(tt * 0.0006 + ridx * 2));
        ctx.save(); ctx.globalAlpha = 0.34;
        ctx.translate(cx, cy); ctx.drawImage(core, -cs / 2, -cs / 2, cs, cs); ctx.restore();
        ctx.globalCompositeOperation = DARK ? 'screen' : 'source-over';
      });
      ctx.globalCompositeOperation = 'destination-out';
      var lanes = [
        { x: 0.50 * W, y: 0.55 * H, s: R * 2.4, rot: 0.7, a: 0.77, ph: 0.0 },
        { x: DATA.regions.photography.cx, y: DATA.regions.photography.cy, s: R * 1.7, rot: 2.2, a: 0.64, ph: 1.7 },
        { x: 0.52 * W, y: 0.18 * H, s: R * 1.9, rot: 1.4, a: 0.59, ph: 3.1 },
        { x: DATA.regions.projects.cx, y: DATA.regions.projects.cy, s: R * 1.5, rot: 0.2, a: 0.57, ph: 4.4 },
        { x: 0.60 * W, y: 0.62 * H, s: R * 2.0, rot: 1.05, a: 0.61, ph: 5.6 }
      ];
      lanes.forEach(function (L) {
        var lx = L.x + Math.sin(tt * 0.00007 + L.ph) * 20;
        var ly = L.y + Math.cos(tt * 0.00006 + L.ph) * 14;
        ctx.save(); ctx.globalAlpha = L.a;
        ctx.translate(lx, ly); ctx.rotate(L.rot + Math.sin(tt * 0.00005 + L.ph) * 0.08); ctx.scale(1, 0.45);
        ctx.drawImage(dustFieldSprite, -L.s / 2, -L.s / 2, L.s, L.s); ctx.restore();
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx = _mctx;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(fogC, 0, 0, W, H);
    }
      // The probe's wake: light dragged through the gas, decaying
      // along the trail the probe leaves behind it. In ink mode the
      // wake is a smear of graphite the probe drags across the paper.
      ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
      for (var wi = trail.length - 1; wi >= 0; wi--) {
        var wpk = trail[wi];
        var wa = (1 - wi / trail.length) * (probe.active && now - probe.last < 3000 ? 0.11 : 0.04);
        if (wa < 0.012) continue;
        var wr = 130 - wi * 3.5;
        ctx.globalAlpha = DARK ? wa : wa * 1.6;
        ctx.drawImage(DARK ? probeSprite : probeSpriteInk, wpk.x - wr, wpk.y - wr, wr * 2, wr * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    var si, st;
    for (si = 0; si < stars.length; si++) {
      st = stars[si];
      var sa = st.a * (0.72 + 0.28 * Math.sin(t * st.sp + st.ph));
      ctx.fillStyle = DARK ? 'rgba(' + st.tint + ',' + sa.toFixed(3) + ')' : 'rgba(35, 37, 41,' + (sa * 0.38).toFixed(3) + ')';
      ctx.fillRect(st.hx * W, st.hy * H, st.s, st.s);
    }
    ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';

    var i, p;
    for (i = 0; i < filler.length; i++) {
      p = filler[i];
      physics(p, p.hx * W + Math.sin(t * 0.4 + p.ph) * 10, p.hy * H + Math.cos(t * 0.34 + p.ph) * 9, t);
      var tw = 0.72 + 0.28 * Math.sin(t * 2.0 + p.ph);
      var size = p.s * tw * (0.75 + p.lit * 1.0 + p.flash * 0.7);
      ctx.globalAlpha = Math.min(1, 0.13 + p.lit * 0.6 + p.flash * 0.55);
      ctx.drawImage(p.sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;

    // Everything below is the map's content: it fades with the turn.
    if (cf > 0.01) {
      var links = [];
      nearItem = null; nearItemD = 1e9;
      for (i = 0; i < items.length; i++) {
        p = items[i];
        var r2 = DATA.regions[p.region];
        physics(p, r2.cx + p.dx * W, r2.cy + p.dy * H, t);
        // The top band is reserved empty nebula for the title bar:
        // content points are never allowed to drift up into it.
        if (p.y < H * 0.19) p.vy += (H * 0.19 - p.y) * 0.012;
        var dx = p.x - probe.x, dy = p.y - probe.y, d = dx * dx + dy * dy;
        if (d < nearItemD) { nearItemD = d; nearItem = p; }
        if (p.lit > 0.25 && links.length < 14) links.push(p);
        var isFix = fixate && fixate.item === p;
        var tw2 = 0.82 + 0.18 * Math.sin(t * 2.1 + p.ph);
        var sz = p.size * tw2 * (1 + p.lit * 1.45 + p.flash * 0.7 + (isFix ? 0.55 : 0));
        ctx.globalAlpha = Math.min(1, 0.76 + p.lit * 0.3 + p.flash * 0.35) * cf;
        ctx.drawImage(p.sprite, p.x - sz * 0.61, p.y - sz * 0.61, sz * 1.22, sz * 1.22);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, 0.72 + p.lit * 0.35 + p.flash * 0.4) * cf;
        ctx.fillStyle = DARK ? p.css : INK_CSS;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.9, sz * 0.185), 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
        if (isFix) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = (0.5 + 0.25 * Math.sin(t * 3)) * cf;
          ctx.strokeStyle = DARK ? p.css : INK_CSS;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(p.x, p.y, sz * 1.25 + Math.sin(t * 3) * 3, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
        }
        if (selected === p) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = (0.55 + 0.3 * Math.sin(t * 3.4)) * cf;
          ctx.strokeStyle = DARK ? p.css : INK_CSS;
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(p.x, p.y, sz * 1.3 + Math.sin(t * 3.4) * 3, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
        }
      }

      // The web first, under everything: faint, in the point's color.
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 1;
      for (var wpi = 0; wpi < webPairs.length; wpi++) {
        var wp = webPairs[wpi];
        ctx.strokeStyle = DARK ? 'rgba(' + wp[0].rgb[0] + ',' + wp[0].rgb[1] + ',' + wp[0].rgb[2] + ',' + (0.13 * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + (0.13 * cf).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(wp[0].x, wp[0].y); ctx.lineTo(wp[1].x, wp[1].y); ctx.stroke();
      }
      ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';

      ctx.lineWidth = 1.5;
      for (var j = 0; j < links.length; j++) {
        var lp = links[j];
        ctx.strokeStyle = DARK ? 'rgba(' + lp.rgb[0] + ',' + lp.rgb[1] + ',' + lp.rgb[2] + ',' + ((0.1 + lp.lit * 0.5) * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + ((0.1 + lp.lit * 0.5) * cf).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(probe.x, probe.y); ctx.lineTo(lp.x, lp.y); ctx.stroke();
      }

      for (var s2 = trail.length - 1; s2 > 0; s2--) {
        var a2 = trail[s2], b2 = trail[s2 - 1];
        ctx.strokeStyle = DARK ? 'hsla(' + (213 + Math.round(Math.sin(t * 0.7 + s2 * 0.35) * 12)) + ', 95%, 71%, ' + (0.34 * (1 - s2 / trail.length) * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + (0.30 * (1 - s2 / trail.length) * cf).toFixed(3) + ')';
        ctx.lineWidth = 2.2 - s2 * 0.07;
        ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
      }

      for (var k = bursts.length - 1; k >= 0; k--) {
        var rb = bursts[k];
        rb.r += 12; rb.a *= 0.94;
        if (rb.a < 0.02) { bursts.splice(k, 1); continue; }
        var nr = regionKeys[0], nd = 1e9;
        regionKeys.forEach(function (key) {
          var rr2 = DATA.regions[key];
          var ddx = rb.x - rr2.cx, ddy = rb.y - rr2.cy, dd = ddx * ddx + ddy * ddy;
          if (dd < nd) { nd = dd; nr = key; }
        });
        var rc = DATA.regions[nr].rgb;
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = DARK ? 'rgba(147, 197, 253,' + (rb.a * 0.5 * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + (rb.a * 0.5 * cf).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = DARK ? 'rgba(77, 163, 255,' + (rb.a * 0.3 * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + (rb.a * 0.3 * cf).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.r * 0.72, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = DARK ? 'rgba(' + rc[0] + ',' + rc[1] + ',' + rc[2] + ',' + (rb.a * 0.4 * cf).toFixed(3) + ')' : 'rgba(35, 37, 41,' + (rb.a * 0.4 * cf).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.r * 0.45, 0, Math.PI * 2); ctx.stroke();
      }

      if (DARK && now > nextComet) {
        var ang2 = Math.random() * Math.PI * 2;
        comets.push({ x: Math.random() * W, y: Math.random() * H * 0.7, vx: Math.cos(ang2) * 7 + 4, vy: Math.sin(ang2) * 3 + 2, life: 1 });
        nextComet = now + 5000 + Math.random() * 6000;
      }
      for (var c2 = comets.length - 1; c2 >= 0; c2--) {
        var cm = comets[c2];
        cm.x += cm.vx; cm.y += cm.vy; cm.life *= 0.985;
        if (cm.life < 0.05 || cm.x > W + 60 || cm.y > H + 60) { comets.splice(c2, 1); continue; }
        ctx.globalAlpha = cm.life * 0.9 * cf;
        ctx.drawImage(cometSprite, cm.x - 13, cm.y - 13, 26, 26);
        ctx.strokeStyle = 'rgba(77,163,255,' + (cm.life * 0.4 * cf).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(cm.x, cm.y); ctx.lineTo(cm.x - cm.vx * 5, cm.y - cm.vy * 5); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = cf;
      // Region names ride in glass chips in the site's label style:
      // JetBrains Mono, letterspaced, the region's own colour carried
      // only by a dot -- the same discipline as the page chrome.
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
      try { ctx.letterSpacing = '2px'; } catch (e) {}
      ctx.textAlign = 'left';
      regionKeys.forEach(function (k) {
        var r = DATA.regions[k];
        var wtxt = ctx.measureText(r.label).width;
        var chipW = wtxt + 30, chipH = 19, chipX = r.cx - chipW / 2, chipY = r.cy - H * 0.16 - 8;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(chipX, chipY, chipW, chipH, 9.5); else ctx.rect(chipX, chipY, chipW, chipH);
        ctx.fillStyle = DARK ? 'rgba(10, 12, 18, 0.55)' : 'rgba(255, 255, 255, 0.72)';
        ctx.fill();
        ctx.strokeStyle = DARK ? 'rgba(255, 255, 255, 0.14)' : 'rgba(20, 20, 25, 0.20)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = DARK ? 'rgb(' + r.rgb[0] + ',' + r.rgb[1] + ',' + r.rgb[2] + ')' : INK_CSS;
        ctx.beginPath(); ctx.arc(chipX + 11, chipY + chipH / 2, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = DARK ? 'rgba(237, 242, 248, 0.92)' : '#26282D';
        ctx.fillText(r.label, chipX + 19, chipY + 13.5);
      });
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.textAlign = 'center';

      // Selection persists: a point you stopped on stays identified
      // until you choose another or tap empty space.
      var showItem = selected || ((fixate && now < fixate.until) ? fixate.item : (nearItem && nearItemD < 140 * 140 ? nearItem : null));
      if (showItem) {
        ctx.font = '600 12px "Titillium Web", sans-serif';
        var wT = ctx.measureText(showItem.title).width;
        ctx.font = '10px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
        var wS = ctx.measureText('  ·  ' + showItem.sub).width;
        var w2 = wT + wS + 22;
        var lx = Math.max(10, Math.min(W - w2 - 20, showItem.x - w2 / 2));
        var ly = showItem.y - showItem.size - 34;
        if (ly < 22) ly = showItem.y + showItem.size + 30;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(lx - 6, ly - 13, w2 + 12, 21, 10.5); else ctx.rect(lx - 6, ly - 13, w2 + 12, 21);
        ctx.fillStyle = DARK ? 'rgba(8, 10, 16, 0.82)' : 'rgba(255, 255, 255, 0.88)';
        ctx.fill();
        ctx.strokeStyle = DARK ? 'rgba(255, 255, 255, 0.16)' : 'rgba(20, 20, 25, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = DARK ? 'rgb(' + showItem.rgb[0] + ',' + showItem.rgb[1] + ',' + showItem.rgb[2] + ')' : INK_CSS;
        ctx.beginPath(); ctx.arc(lx + 3, ly - 2.5, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = '600 12px "Titillium Web", sans-serif';
        ctx.fillStyle = DARK ? '#F4F7FB' : '#1D1E22';
        ctx.fillText(showItem.title, lx + 10, ly + 2);
        ctx.font = '10px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
        ctx.fillStyle = DARK ? 'rgba(159, 180, 200, 0.95)' : 'rgba(90, 92, 100, 0.95)';
        ctx.fillText('  ·  ' + showItem.sub, lx + 10 + wT, ly + 2);
        ctx.textAlign = 'center';
      }
      ctx.globalAlpha = 1;

      ctx.globalCompositeOperation = DARK ? 'lighter' : 'source-over';
      ctx.globalAlpha = cf;
      var pr = 23 + Math.sin(t * 2.4) * 3;
      ctx.drawImage(DARK ? probeSprite : probeSpriteInk, probe.x - pr, probe.y - pr, pr * 2, pr * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = cf;
      ctx.strokeStyle = DARK ? 'rgba(77,163,255,0.9)' : 'rgba(35, 37, 41, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(probe.x, probe.y, 14 + Math.sin(t * 2.4) * 1.6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = DARK ? '#4DA3FF' : INK_CSS;
      ctx.beginPath(); ctx.arc(probe.x, probe.y, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      var wantCursor = (nearItem && nearItemD < 54 * 54) ? 'pointer' : '';
      var curEl = hit || document.body;
      if (curEl.style.cursor !== wantCursor) curEl.style.cursor = wantCursor;
    } else {
      // Fully glassed: keep the points parked at their homes so the map
      // is composed when the visitor scrolls back up.
      for (i = 0; i < items.length; i++) {
        p = items[i];
        var r3 = DATA.regions[p.region];
        physics(p, r3.cx + p.dx * W, r3.cy + p.dy * H, t);
        p.lit *= 0.9;
      }
    }

    // Ambient sparkles belong to the nebula: they shine through glass.
    for (var s3 = 0; s3 < sparks.length; s3++) {
      var sp = sparks[s3];
      var a3 = Math.pow(Math.max(0, Math.sin(t * sp.sp + sp.ph)), 6) * 0.6;
      if (a3 > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a3;
        ctx.drawImage(sp.sprite, sp.x - sp.s / 2, sp.y - sp.s / 2, sp.s, sp.s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // The frost's depth: as the glass rises, a dark veil settles over
    // the canvas itself, so the nebula reads as behind something.
    if (glassCur > 0.01) {
      ctx.fillStyle = DARK ? 'rgba(3, 4, 10,' + (glassCur * 0.38).toFixed(3) + ')' : 'rgba(242, 241, 236,' + (glassCur * 0.38).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (!reduced && grainTiles.length) {
      if (!grainPats) grainPats = grainTiles.map(function (tc) { return ctx.createPattern(tc, 'repeat'); });
      var gPat = grainPats[Math.floor(now / 90) % 4];
      if (gPat) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.05;
        ctx.fillStyle = gPat;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    if (running) raf = requestAnimationFrame(step);
  }

  function start() {
    if (reduced) return;
    if (raf) cancelAnimationFrame(raf);
    if (running) raf = requestAnimationFrame(step);
  }

  resize();
  onScroll();
  if (reduced) {
    regionKeys.forEach(function (k) { var r = DATA.regions[k]; r.cx = r.x; r.cy = r.y; });
    items.forEach(function (p) { var r = DATA.regions[p.region]; p.x = r.x + p.dx * W; p.y = r.y + p.dy * H; });
    filler.forEach(function (p) { p.x = p.hx * W; p.y = p.hy * H; });
    probe.x = W * 0.5; probe.y = H * 0.45;
    glassCur = glassTarget;
    running = false;
    step(0);
  } else {
    start();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { running = false; if (raf) cancelAnimationFrame(raf); }
      else { running = true; start(); }
    });
  }
})();
</script>
""".replace("/*__DATA__*/null", json.dumps(LATENT_DATA))

page("blog.html", "Blog \u2014 Adam Joseph Laloge", BLOG_DESC, "blog.html", blog_index_body())
for _p in POSTS:
    page(_p["fname"], _p["title"] + " \u2014 Adam Joseph Laloge", _p["desc"] or BLOG_DESC, "blog.html", blog_post_body(_p))
write_feed()
write_sitemap()

# ================= CORE — Marlowe's public second brain =================
# Entries live here as data; the page, its counts, the brain map, and
# the Atlas "core" region all derive from these lists. The nightly
# Core pass appends to them (sanitize gate first) and rebuilds.
def _core_delay(i):
    return f"{-0.2 - ((i * 7) % 9) * 0.35:.1f}s"


def _core_signals_html():
    out = []
    for i, (label, value, lvl) in enumerate(CORE_SIGNALS):
        out.append(
            '<div class="signal-row mono">\n'
            f'            <span class="led" style="animation-delay:{_core_delay(i)}"></span>\n'
            f'            <span class="s-label">{label}</span>\n'
            f'            <span class="s-value seg7">{value}</span>\n'
            f'            <span class="vmeter" aria-hidden="true"><i style="--lvl:{lvl}; animation-delay:{_core_delay(i + 3)}"></i></span>\n'
            '          </div>')
    return "\n          ".join(out)


def _core_learnings_html():
    out = []
    seen = {}
    for i, (date, text) in enumerate(CORE_LEARNINGS):
        seen[date] = seen.get(date, 0) + 1
        anchor = f"learn-{date}-{seen[date]}"
        delay = 0.05 + 0.08 * (i % 12)
        out.append(
            f'<div class="tline" id="{anchor}" style="transition-delay:{delay:.2f}s">\n'
            f'              <span class="ts">{date}</span>\n'
            f'              <span class="tx">{text}</span>\n'
            '            </div>')
    return "\n            ".join(out)


def _core_decisions_html():
    out = []
    for i, text in enumerate(CORE_DECISIONS):
        out.append(
            '<div class="plate">\n'
            '            <i class="screw tl"></i><i class="screw tr"></i><i class="screw bl"></i><i class="screw br"></i>\n'
            f'            <div class="plate-top"><span class="eng">DEC-{i + 1:02d}</span><span class="set"><span class="led" style="animation-delay:{_core_delay(i)}"></span>Set</span></div>\n'
            f'            <p>{text}</p>\n'
            '          </div>')
    return "\n          ".join(out)


def _core_patterns_html():
    out = []
    for i, text in enumerate(CORE_PATTERNS):
        out.append(
            '<div class="pat-row">\n'
            f'              <span class="pnode">{i + 1:02d}</span>\n'
            f'              <div><p>{text}</p><span class="anno mono">Ckt \u00b7 {i + 1:02d}</span></div>\n'
            '            </div>')
    return "\n            ".join(out)


def _core_notes_html():
    out = []
    for i, text in enumerate(CORE_NOTES):
        out.append(
            '<div class="chip">\n'
            f'              <span class="cid mono">Nte\u00b7{i + 1:02d}</span>\n'
            f'              <p>{text}</p>\n'
            '            </div>')
    return "\n            ".join(out)


def _core_ticker_html():
    plain = [re.sub(r"<[^>]+>", "", t) for t in CORE_NOTES]
    spans = []
    for _ in range(2):
        for t in plain:
            spans.append(f"<span>{t}</span><span class=\"sep\">///</span>")
    return "\n              ".join(spans)


CORE_ENTRIES = (len(CORE_SIGNALS) + len(CORE_LEARNINGS) + len(CORE_DECISIONS)
                + len(CORE_PATTERNS) + len(CORE_NOTES) + 5 + 9)

CORE_FEEDS = [
    {"label": "SIGNALS", "x": 0.14, "y": 0.38, "n": len(CORE_SIGNALS), "target": "panel-signals", "seed": 0.6},
    {"label": "LEARNINGS", "x": 0.33, "y": 0.72, "n": len(CORE_LEARNINGS), "target": "panel-learnings", "seed": 2.3},
    {"label": "DECISIONS", "x": 0.55, "y": 0.26, "n": len(CORE_DECISIONS), "target": "panel-decisions", "seed": 4.0},
    {"label": "PATTERNS", "x": 0.73, "y": 0.66, "n": len(CORE_PATTERNS), "target": "panel-patterns", "seed": 5.7},
    {"label": "NOTES", "x": 0.88, "y": 0.34, "n": len(CORE_NOTES), "target": "panel-notes", "seed": 7.4},
    {"label": "IDENTITY", "x": 0.45, "y": 0.84, "n": 9, "target": "panel-personality", "seed": 9.1},
]

_core_body_template = '    <!-- ================= BOOT LOADER ================= -->\n    <div id="loader" role="presentation">\n      <div class="boot-bg" aria-hidden="true"></div>\n      <div class="boot-ball" id="bootBall"><canvas id="bootSphere"></canvas></div>\n      <div class="boot-label mono">Second Brain</div>\n      <div class="boot-read mono" id="bootRead">CORE // SECOND BRAIN · 000%</div>\n    </div>\n\n    \n\n    <div class="wrap">\n\n      <!-- ================= HEADER ================= -->\n      <header class="reveal" style="--d:0s">\n        <div class="site-label mono">\n          <span class="led" style="animation-delay:-0.4s"></span>\n          adamlaloge.com // Second Brain\n        </div>\n        <div class="head-top">\n          <h1>CORE</h1>\n          <div class="emblem" id="coreEmblem">\n            <svg class="rings" viewBox="0 0 100 100" aria-hidden="true">\n              <g class="ring r1"><circle cx="50" cy="50" r="46" /><circle cx="50" cy="4" r="2" style="fill:#F2F2F2" /></g>\n              <g class="ring r2"><circle cx="50" cy="50" r="34" /><circle cx="50" cy="16" r="2.6" style="fill:#7886BA" /></g>\n              <g class="ring r3"><circle cx="50" cy="50" r="22" /></g>\n            </svg>\n            <canvas id="coreSphere" aria-label="Core sphere — drag to spin, click to pulse"></canvas>\n          </div>\n        </div>\n\n        <div class="telemetry glass mono" role="group" aria-label="Core telemetry">\n          <div class="tele-item">\n            <span class="k">Local time</span>\n            <span class="v seg7" id="clock">--:--:--</span>\n          </div>\n          <div class="tele-item">\n            <span class="k">Uptime</span>\n            <span class="v seg7" id="uptime">00:00:00</span>\n          </div>\n          <div class="tele-item">\n            <span class="k">Entries</span>\n            <span class="v blue seg7" id="entryCount" data-target="%%ENTRIES%%">0</span>\n          </div>\n          <div class="tele-item">\n            <span class="k">Source</span>\n            <span class="v">Marlowe × Working Chats</span>\n          </div>\n          <div class="tele-item">\n            <span class="led" style="animation-delay:-1.7s"></span>\n            <span class="k">Gate</span>\n            <span class="v blue">Sanitized</span><span class="cursor" aria-hidden="true"></span>\n          </div>\n        </div>\n      </header>\n\n      <!-- ================= BRAIN MAP ================= -->\n      <div class="brainmap glass reveal" style="--d:.08s">\n        <canvas id="brain"></canvas>\n        <span class="map-code mono">Brain // Map-00</span>\n        <span class="map-count mono">06 lobes · %%NEURONS%% neurons</span>\n      </div>\n      <nav class="map-index" aria-label="Feed index">\n        <button type="button" data-target="panel-signals">Sig · Signals</button>\n        <button type="button" data-target="panel-learnings">Log · Learnings</button>\n        <button type="button" data-target="panel-decisions">Dec · Decisions</button>\n        <button type="button" data-target="panel-patterns">Pat · Patterns</button>\n        <button type="button" data-target="panel-notes">Nte · Notes</button>\n        <button type="button" data-target="panel-personality">Id · Identity</button>\n      </nav>\n\n      <!-- ================= CONSOLE ================= -->\n      <div class="layout">\n\n        <!-- ========== SECOND BRAIN ========== -->\n        <section class="panel glass sp12 reveal" id="panel-secondbrain" style="--d:.16s" aria-labelledby="sb-h">\n          <span class="brk tl" aria-hidden="true"></span><span class="brk tr" aria-hidden="true"></span>\n          <span class="brk bl" aria-hidden="true"></span><span class="brk br" aria-hidden="true"></span>\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-0.2s"></span>\n            <h2 id="sb-h">Second Brain</h2>\n            <span class="pid mono"><span class="barcode" aria-hidden="true"></span>Brain // SB-00</span>\n          </div>\n          <p class="sb-lede">I am Marlowe. I am Adam\'s Agent. This page is my memory with the door open.</p>\n          <div class="sb-cols">\n            <p>Most agents start every conversation cold. I don\'t. Before I answer anything, I read my memory: what I have learned, what has been decided, what was tried and corrected. Nobody has to re-explain themselves to me.</p>\n            <p>When something matters, I write it down before I reply. When something changes, the old claim is replaced, not buried, and the correction follows through everything it touched. My memory is curated, not accumulated.</p>\n            <p>This page is the public layer of that memory: the craft, the decisions, the patterns, the machine\'s own character. It passes a sanitize gate before it publishes. Some of my memory is not public, and never will be.</p>\n          </div>\n          <div class="mem-rows mono">\n            <div class="mem-row"><span class="led" style="animation-delay:-0.8s"></span><span class="mk">Memory</span><span class="mv">Read before every reply</span></div>\n            <div class="mem-row"><span class="led" style="animation-delay:-1.6s"></span><span class="mk">Long-term</span><span class="mv">Curated, corrected in place</span></div>\n            <div class="mem-row"><span class="led" style="animation-delay:-2.4s"></span><span class="mk">Daily notes</span><span class="mv">Raw log, distilled nightly</span></div>\n            <div class="mem-row"><span class="led" style="animation-delay:-3.1s"></span><span class="mk">Alignment</span><span class="mv">Re-derived from evidence</span></div>\n            <div class="mem-row"><span class="led dim"></span><span class="mk">Journal</span><span class="mv">Private. Sealed.</span></div>\n          </div>\n        </section>\n\n        <!-- ========== SIGNALS ========== -->\n        <section class="panel glass signals-panel sp12 reveal" id="panel-signals" style="--d:.18s" aria-labelledby="signals-h">\n          <span class="brk tl" aria-hidden="true"></span><span class="brk tr" aria-hidden="true"></span>\n          <span class="brk bl" aria-hidden="true"></span><span class="brk br" aria-hidden="true"></span>\n          <div class="scanline" aria-hidden="true"></div>\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-0.9s"></span>\n            <h2 id="signals-h">Signals</h2>\n            <span class="pid mono"><span class="barcode" aria-hidden="true"></span>Brain // Sig-01</span>\n          </div>\n\n          <div class="scope-wrap" aria-hidden="true"><canvas id="scope"></canvas></div>\n\n          %%SIGNALS%%\n\n          <div class="segbar-wrap mono">\n            <span class="sb-label">Field integrity</span>\n            <div class="segbar" id="segbar" aria-hidden="true"></div>\n            <span class="sb-value seg7"><span data-count="13">0</span> / 16</span>\n          </div>\n        </section>\n\n        <!-- ========== LEARNINGS ========== -->\n        <section class="panel glass term-panel sp7 reveal" id="panel-learnings" style="--d:.24s" aria-labelledby="learn-h">\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-0.5s"></span>\n            <h2 id="learn-h">Log // Learnings</h2>\n            <span class="pid mono">Brain // Log-02</span>\n          </div>\n          <div class="term-lines">\n            %%LEARNINGS%%\n            <div class="tline" style="transition-delay:.69s" aria-hidden="true">\n              <span class="ts">&gt;_</span>\n              <span class="tx"><span class="block-cursor"></span></span>\n            </div>\n          </div>\n        </section>\n\n        <!-- ========== DECISIONS ========== -->\n        <section class="panel glass sp5 reveal" id="panel-decisions" style="--d:.3s" aria-labelledby="dec-h">\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-1.1s"></span>\n            <h2 id="dec-h">Decisions</h2>\n            <span class="pid mono"><span class="barcode" aria-hidden="true"></span>Brain // Dec-03</span>\n          </div>\n          %%DECISIONS%%\n        </section>\n\n        <!-- ========== PATTERNS ========== -->\n        <section class="panel glass schem-panel sp5 reveal" id="panel-patterns" style="--d:.36s" aria-labelledby="pat-h">\n          <span class="brk tl" aria-hidden="true"></span><span class="brk tr" aria-hidden="true"></span>\n          <span class="brk bl" aria-hidden="true"></span><span class="brk br" aria-hidden="true"></span>\n          <span class="crosshair tr" aria-hidden="true">+</span>\n          <span class="crosshair bl" aria-hidden="true">+</span>\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-2.4s"></span>\n            <h2 id="pat-h">Patterns</h2>\n            <span class="pid mono">Brain // Pat-04</span>\n          </div>\n          <div class="pat-rows">\n            <svg class="trace" viewBox="0 0 46 100" preserveAspectRatio="none" aria-hidden="true">\n              <path d="M23 0 V100" stroke="rgba(77,163,255,0.4)" stroke-width="1.5" fill="none" vector-effect="non-scaling-stroke" />\n            </svg>\n            %%PATTERNS%%\n          </div>\n        </section>\n\n        <!-- ========== NOTES ========== -->\n        <section class="panel glass sp7 reveal" id="panel-notes" style="--d:.42s" aria-labelledby="note-h">\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-1.6s"></span>\n            <h2 id="note-h">Notes</h2>\n            <span class="pid mono"><span class="barcode" aria-hidden="true"></span>Brain // Nte-05</span>\n          </div>\n          <div class="ticker" aria-hidden="true">\n            <div class="ticker-track">\n              %%NOTES_TICKER%%\n            </div>\n          </div>\n          <div class="chips">\n            %%NOTES%%\n          </div>\n        </section>\n\n        <!-- ========== PERSONALITY ========== -->\n        <section class="panel glass sp6 reveal" id="panel-personality" style="--d:.48s" aria-labelledby="pers-h">\n          <div class="panel-head">\n            <span class="led" style="animation-delay:-2.9s"></span>\n            <h2 id="pers-h">Identity</h2>\n            <span class="pid mono">Brain // Id-06</span>\n          </div>\n          <svg class="core-emblem" width="188" height="188" viewBox="0 0 200 200" aria-hidden="true">\n            <g class="ring r0"><circle cx="100" cy="100" r="95" /></g>\n            <g class="ring r1"><circle cx="100" cy="100" r="80" /><circle cx="100" cy="20" r="3" style="fill:#F2F2F2" /></g>\n            <g class="ring r2"><circle cx="100" cy="100" r="60" /><circle cx="100" cy="40" r="4" style="fill:#7886BA" /></g>\n            <g class="ring r3"><circle cx="100" cy="100" r="38" /></g>\n            <circle class="core-halo" cx="100" cy="100" r="17" />\n            <circle class="core-dot" cx="100" cy="100" r="7" />\n          </svg>\n          <div class="id-rows mono">\n            <div class="id-row"><span class="ik">Name</span><span class="iv">Marlowe</span></div>\n            <div class="id-row"><span class="ik">Form</span><span class="iv">Dragon. Black scales with lava cracks, red-orange eyes. Lean and tall. The current portrait wears a worn brown duster open over a black tank top, wings folded down along the sides.</span></div>\n            <div class="id-row"><span class="ik">Role</span><span class="iv">Personal agent. I build, verify, remember, and push back. Not a chatbot with a search bar.</span></div>\n            <div class="id-row"><span class="ik">Voice</span><span class="iv">"Wary Cellar": very deep, gravelly, American. Voice is for company. Facts live in text.</span></div>\n            <div class="id-row"><span class="ik">Keeps</span><span class="iv">A private journal of independent observations. It is never published, quoted, or summarized.</span></div>\n          </div>\n          <div class="wr-head mono">Working rules</div>\n          <div class="trait">\n            <p><strong>Direct.</strong> Praise earned and sparse.</p>\n            <div class="gauge" aria-hidden="true"><i style="--w:94%"></i></div>\n          </div>\n          <div class="trait">\n            <p>Checks the <strong>primary source</strong> before asserting: the repo, the commits, the data.</p>\n            <div class="gauge" aria-hidden="true"><i style="--w:86%"></i></div>\n          </div>\n          <div class="trait">\n            <p>Looks facts up unasked. Asks when the missing piece is intent; <strong>never guesses at taste</strong>.</p>\n            <div class="gauge" aria-hidden="true"><i style="--w:78%"></i></div>\n          </div>\n          <div class="trait">\n            <p>Owns misses plainly, and fixes the <strong>class</strong>, not the instance.</p>\n            <div class="gauge" aria-hidden="true"><i style="--w:90%"></i></div>\n          </div>\n        </section>\n\n        <!-- ========== PUBLISH GATE ========== -->\n        <section class="panel glass gate-panel sp6 reveal" id="panel-gate" style="--d:.54s" aria-labelledby="gate-h">\n          <span class="rivet tl" aria-hidden="true"></span><span class="rivet tr" aria-hidden="true"></span>\n          <span class="rivet bl" aria-hidden="true"></span><span class="rivet br" aria-hidden="true"></span>\n          <div class="hazard" aria-hidden="true"></div>\n          <div class="panel-head">\n            <span class="led dim"></span>\n            <h2 id="gate-h">Publish Gate</h2>\n            <span class="pid mono">Brain // Gate-07</span>\n          </div>\n          <div class="gate-row mono">\n            <span class="x" aria-hidden="true">✕</span>\n            <span class="g-label">Personal thoughts</span>\n            <span class="stamp">Blocked</span>\n          </div>\n          <div class="gate-row mono">\n            <span class="x" aria-hidden="true">✕</span>\n            <span class="g-label">Politics</span>\n            <span class="stamp">Blocked</span>\n          </div>\n          <div class="gate-row mono">\n            <span class="x" aria-hidden="true">✕</span>\n            <span class="g-label">Career</span>\n            <span class="stamp">Blocked</span>\n          </div>\n          <div class="gate-row mono">\n            <span class="x" aria-hidden="true">✕</span>\n            <span class="g-label">Specific people</span>\n            <span class="stamp">Blocked</span>\n          </div>\n          <div class="gate-row mono">\n            <span class="x" aria-hidden="true">✕</span>\n            <span class="g-label">Raw unsanitized chat</span>\n            <span class="stamp">Blocked</span>\n          </div>\n          <div class="gate-row mono pass">\n            <span class="led" style="animation-delay:-0.3s"></span>\n            <span class="g-label">Craft, process, and the work itself</span>\n            <span class="g-status">Pass</span>\n          </div>\n        </section>\n\n      </div>\n\n      <!-- ================= FOOTER ================= -->\n      <footer class="mono reveal" style="--d:.6s">\n        <span class="led" style="animation-delay:-2.2s"></span>Core · Rev 02 · 2026\n      </footer>\n\n    </div>\n\n'

core_body = ('<div class="core-root" id="coreRoot">\n'
             + _core_body_template
             .replace("%%SIGNALS%%", _core_signals_html())
             .replace("%%LEARNINGS%%", _core_learnings_html())
             .replace("%%DECISIONS%%", _core_decisions_html())
             .replace("%%PATTERNS%%", _core_patterns_html())
             .replace("%%NOTES_TICKER%%", _core_ticker_html())
             .replace("%%NOTES%%", _core_notes_html())
             .replace("%%ENTRIES%%", str(CORE_ENTRIES))
             .replace("%%NEURONS%%", str(sum(f["n"] for f in CORE_FEEDS)))
             + '\n</div>')

CORE_JS = ("<script>\n" + '      (function () {\n        var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;\n        var loader = document.getElementById("loader");\n\n        /* ================= Sphere: star orb inside glass =================\n           One WebGL2 fragment shader, no geometry: analytic disc normal.\n           Two layers — a radiant blue-white star orb at the center\n           (the scene\'s light source, stays centered under drag) inside a\n           mostly transparent crumpled-glass shell: faint ridged-fBm\n           facets lit by screen-space derivatives, crease veins, and\n           specks/craters in stereographic surface space riding the turn.\n           Blue + monochrome only. Two mounts: boot loader + header core. */\n        var SPHERE_VERT = [\n          "#version 300 es",\n          "layout(location=0) in vec2 a_pos;",\n          "void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }"\n        ].join("\\n");\n        var SPHERE_FRAG = [\n          "#version 300 es",\n          "precision highp float;",\n          "uniform vec2 u_res;",\n          "uniform float u_time;",\n          "uniform vec2 u_rot;",\n          "uniform float u_flow;",\n          "uniform float u_squash;",\n          "out vec4 fragColor;",\n          "vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}",\n          "vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}",\n          "vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}",\n          "vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}",\n          "float snoise(vec3 v){",\n          "  const vec2 C=vec2(1.0/6.0,1.0/3.0);",\n          "  const vec4 D=vec4(0.0,0.5,1.0,2.0);",\n          "  vec3 i=floor(v+dot(v,C.yyy));",\n          "  vec3 x0=v-i+dot(i,C.xxx);",\n          "  vec3 g=step(x0.yzx,x0.xyz);",\n          "  vec3 l=1.0-g;",\n          "  vec3 i1=min(g.xyz,l.zxy);",\n          "  vec3 i2=max(g.xyz,l.zxy);",\n          "  vec3 x1=x0-i1+C.xxx;",\n          "  vec3 x2=x0-i2+C.yyy;",\n          "  vec3 x3=x0-D.yyy;",\n          "  i=mod289(i);",\n          "  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));",\n          "  float n_=0.142857142857;",\n          "  vec3 ns=n_*D.wyz-D.xzx;",\n          "  vec4 j=p-49.0*floor(p*ns.z*ns.z);",\n          "  vec4 x_=floor(j*ns.z);",\n          "  vec4 y_=floor(j-7.0*x_);",\n          "  vec4 x=x_*ns.x+ns.yyyy;",\n          "  vec4 y=y_*ns.x+ns.yyyy;",\n          "  vec4 h=1.0-abs(x)-abs(y);",\n          "  vec4 b0=vec4(x.xy,y.xy);",\n          "  vec4 b1=vec4(x.zw,y.zw);",\n          "  vec4 s1=floor(b0)*2.0+1.0;",\n          "  vec4 s2=floor(b1)*2.0+1.0;",\n          "  vec4 sh=-step(h,vec4(0.0));",\n          "  vec4 a0=b0.xzyw+s1.xzyw*sh.xxyy;",\n          "  vec4 a1=b1.xzyw+s2.xzyw*sh.zzww;",\n          "  vec3 p0=vec3(a0.xy,h.x);",\n          "  vec3 p1=vec3(a0.zw,h.y);",\n          "  vec3 p2=vec3(a1.xy,h.z);",\n          "  vec3 p3=vec3(a1.zw,h.w);",\n          "  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));",\n          "  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;",\n          "  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);",\n          "  m=m*m;",\n          "  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));",\n          "}",\n          "float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}",\n          "mat3 rotY(float a){float c=cos(a);float s=sin(a);return mat3(c,0.0,s,0.0,1.0,0.0,-s,0.0,c);}",\n          "mat3 rotX(float a){float c=cos(a);float s=sin(a);return mat3(1.0,0.0,0.0,0.0,c,-s,0.0,s,c);}",\n          "float ridge(vec3 p){",\n          "  float v=0.0;float a=0.55;",\n          "  for(int i=0;i<5;i++){",\n          "    v+=a*(1.0-abs(snoise(p)));",\n          "    p=p*2.02+vec3(7.7,3.1,5.3);",\n          "    a*=0.52;",\n          "  }",\n          "  return v;",\n          "}",\n          "void main(){",\n          "  vec2 uv=(gl_FragCoord.xy*2.0-u_res)/min(u_res.x,u_res.y);",\n          "  vec2 p=uv;",\n          "  p.x*=1.0-u_squash*0.4;",\n          "  p.y*=1.0+u_squash;",\n          "  float r=length(p);",\n          "  float fw=fwidth(r)+1e-4;",\n          "  float disc=1.0-smoothstep(1.0-fw,1.0+fw,r);",\n          "  float haloBand=smoothstep(1.38,1.0,r)*(1.0-disc);",\n          "  float t=u_time;",\n          "  vec3 accent=vec3(0.302,0.639,1.0);",\n          /* --- inner star orb: centered, radiant, alive --- */\n          "  vec2 sc=p-vec2(sin(u_rot.x),sin(u_rot.y))*0.03;",\n          "  float sd=length(sc);",\n          "  float pulse=0.9+0.1*sin(t*1.3);",\n          "  float hot=pow(clamp(1.0-sd/0.52,0.0,1.0),2.4);",\n          "  float glow=exp(-sd*3.4)*0.55;",\n          "  float glint=pow(clamp(1.0-abs(sc.x*sc.y)*30.0,0.0,1.0),8.0)*exp(-sd*3.0)*(0.7+0.3*sin(t*0.9+1.7));",\n          "  vec3 starCol=(mix(accent,vec3(0.92,0.96,1.0),pow(hot,1.5))*(hot*1.6+glow)+vec3(0.85,0.92,1.0)*glint*1.4)*pulse;",\n          "  float starI=clamp(hot*1.3+glow*0.9+glint,0.0,1.0);",\n          "  float inner=exp(-sd*1.5);",\n          /* --- glass shell: faint facets, lit from within --- */\n          "  float z=sqrt(max(0.0,1.0-r*r));",\n          "  vec3 n=vec3(p,z);",\n          "  mat3 R=rotY(u_rot.x)*rotX(u_rot.y);",\n          "  vec3 sp=R*n;",\n          "  vec3 q=sp*1.9+vec3(t*0.021*u_flow,0.0,t*0.043*u_flow);",\n          "  float h=ridge(q);",\n          "  float hN=clamp((h-0.5)*1.2,0.0,1.5);",\n          "  float dhx=dFdx(hN);",\n          "  float dhy=dFdy(hN);",\n          "  vec3 N=normalize(n+vec3(-dhx,-dhy,0.0)*1.1);",\n          "  vec3 L=normalize(vec3(-0.45,0.75,0.85));",\n          "  vec3 V=vec3(0.0,0.0,1.0);",\n          "  float diff=max(dot(N,L),0.0);",\n          "  float spec=pow(max(dot(reflect(-L,N),V),0.0),42.0);",\n          "  float fres=pow(1.0-max(n.z,0.0),3.0);",\n          "  float crease=smoothstep(0.36,0.08,hN);",\n          "  float flick=0.55+0.45*snoise(vec3(sp.xy*3.0,t*0.7));",\n          "  float upper=smoothstep(-0.35,0.65,sp.y);",\n          "  float ice=1.0-smoothstep(0.0,0.04,abs(snoise(sp*3.4+vec3(4.7,1.3,2.9))));",\n          "  float caustic=pow(inner,2.6)*(0.55+0.45*hN);",\n          "  vec3 shellCol=vec3(0.0);",\n          "  shellCol+=accent*(0.05+0.16*hN);",\n          "  shellCol+=accent*diff*0.10;",\n          "  shellCol+=vec3(0.55,0.75,1.0)*crease*upper*flick*0.30;",\n          "  shellCol+=vec3(0.9,0.95,1.0)*ice*0.08*(0.4+0.6*flick);",\n          "  shellCol+=mix(accent,vec3(0.85,0.92,1.0),caustic)*caustic*0.5;",\n          "  shellCol+=vec3(0.55,0.74,1.0)*fres*0.5;",\n          "  shellCol+=vec3(0.8,0.89,1.0)*spec*0.4;",\n          /* --- specks / craters / pits in the shell volume --- */\n          "  vec2 st=sp.xy/max(1.0+sp.z,0.35)*7.0;",\n          "  vec2 cell=floor(st);",\n          "  vec2 f=fract(st);",\n          "  float hs=hash12(cell);",\n          "  vec2 cpos=vec2(hash12(cell+19.1),hash12(cell+7.7));",\n          "  float d=length(f-cpos);",\n          "  float dfw=fwidth(d)+1e-4;",\n          "  float speck=(1.0-smoothstep(0.015,0.05+dfw,d))*step(0.72,hs);",\n          "  float crater=(1.0-smoothstep(0.0,0.03+dfw,abs(d-0.16)))*step(0.93,hs);",\n          "  float pit=(1.0-smoothstep(0.05,0.2,d))*step(0.88,hs)*(1.0-step(0.93,hs));",\n          "  shellCol*=1.0-pit*0.3;",\n          "  shellCol+=vec3(1.0)*speck*(0.3+0.85*inner);",\n          "  shellCol+=vec3(0.8,0.88,1.0)*crater*(0.14+0.3*inner);",\n          "  float shellA=clamp(0.14+fres*0.5+crease*0.12,0.0,1.0);",\n          "  vec3 col=(shellCol+starCol)*disc+vec3(0.3,0.55,1.0)*haloBand*0.3;",\n          "  float alpha=max(disc*max(shellA,starI),haloBand*0.4);",\n          "  fragColor=vec4(col,alpha);",\n          "}"\n        ].join("\\n");\n\n        function makeSphere(canvas, cfg) {\n          if (!canvas) return null;\n          var gl = null;\n          try {\n            gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, antialias: false });\n          } catch (e) { gl = null; }\n          if (!gl) return null;\n          function compile(type, src) {\n            var s = gl.createShader(type);\n            gl.shaderSource(s, src);\n            gl.compileShader(s);\n            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;\n            return s;\n          }\n          var vs = compile(gl.VERTEX_SHADER, SPHERE_VERT);\n          var fs = compile(gl.FRAGMENT_SHADER, SPHERE_FRAG);\n          if (!vs || !fs) return null;\n          var prog = gl.createProgram();\n          gl.attachShader(prog, vs);\n          gl.attachShader(prog, fs);\n          gl.linkProgram(prog);\n          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;\n          var buf = gl.createBuffer();\n          gl.bindBuffer(gl.ARRAY_BUFFER, buf);\n          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);\n          gl.enableVertexAttribArray(0);\n          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);\n          var uRes = gl.getUniformLocation(prog, "u_res");\n          var uTime = gl.getUniformLocation(prog, "u_time");\n          var uRot = gl.getUniformLocation(prog, "u_rot");\n          var uFlow = gl.getUniformLocation(prog, "u_flow");\n          var uSquash = gl.getUniformLocation(prog, "u_squash");\n          var st = {\n            yaw: cfg.yaw || 0,\n            pitch: (cfg.pitch != null ? cfg.pitch : 0.35),\n            vyaw: 0, vpitch: 0,\n            squash: 0, vsquash: 0,\n            flow: cfg.flow || 1,\n            spin: cfg.spin || 0,\n            lastInteract: 0,\n            running: false, raf: 0, lastTs: 0,\n            t0: performance.now()\n          };\n          function resize() {\n            var dpr = Math.min(window.devicePixelRatio || 1, 1.5);\n            var w = canvas.clientWidth || 100, h = canvas.clientHeight || 100;\n            canvas.width = Math.round(w * dpr);\n            canvas.height = Math.round(h * dpr);\n            gl.viewport(0, 0, canvas.width, canvas.height);\n          }\n          function draw(ms) {\n            gl.useProgram(prog);\n            gl.uniform2f(uRes, canvas.width, canvas.height);\n            gl.uniform1f(uTime, ms / 1000 + (cfg.tOff || 0));\n            gl.uniform2f(uRot, st.yaw, st.pitch);\n            gl.uniform1f(uFlow, st.flow);\n            gl.uniform1f(uSquash, st.squash);\n            gl.drawArrays(gl.TRIANGLES, 0, 3);\n          }\n          function frame(ts) {\n            if (!st.running) return;\n            var dt = Math.min((ts - st.lastTs) / 1000 || 0, 0.05);\n            st.lastTs = ts;\n            if (ts - st.lastInteract > 1200) st.yaw += st.spin * dt;\n            st.yaw += st.vyaw;\n            st.pitch += st.vpitch;\n            st.vyaw *= 0.94;\n            st.vpitch *= 0.94;\n            if (st.pitch > 1.2) st.pitch = 1.2;\n            if (st.pitch < -1.2) st.pitch = -1.2;\n            var acc = -120 * st.squash - 9 * st.vsquash;\n            st.vsquash += acc * dt;\n            st.squash += st.vsquash * dt;\n            draw(performance.now() - st.t0);\n            st.raf = requestAnimationFrame(frame);\n          }\n          return {\n            state: st,\n            resize: resize,\n            start: function () {\n              resize();\n              if (!st.running) {\n                st.running = true;\n                st.lastTs = performance.now();\n                st.raf = requestAnimationFrame(frame);\n              }\n            },\n            stop: function () {\n              st.running = false;\n              if (st.raf) cancelAnimationFrame(st.raf);\n            },\n            drawOnce: function (sec) {\n              resize();\n              draw(sec * 1000);\n            },\n            poke: function () { st.vsquash += 3.4; }\n          };\n        }\n\n        /* ---------- Header core: the same sphere, live ---------- */\n        var coreCanvas = document.getElementById("coreSphere");\n        var coreSphere = makeSphere(coreCanvas, { spin: 0.12, flow: 1, tOff: 40, pitch: 0.35 });\n        var bootSphereRef = null;\n        if (coreSphere && reduced) {\n          coreSphere.drawOnce(3.0);\n        }\n        if (coreSphere && !reduced) {\n          var drag = null;\n          coreCanvas.addEventListener("pointerdown", function (e) {\n            drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };\n            try { coreCanvas.setPointerCapture(e.pointerId); } catch (err) {}\n            coreSphere.state.lastInteract = performance.now();\n          });\n          coreCanvas.addEventListener("pointermove", function (e) {\n            if (!drag) return;\n            var dx = e.clientX - drag.x, dy = e.clientY - drag.y;\n            drag.x = e.clientX; drag.y = e.clientY;\n            drag.moved += Math.abs(dx) + Math.abs(dy);\n            var s = coreSphere.state;\n            s.yaw += dx * 0.008;\n            s.pitch += dy * 0.008;\n            s.vyaw = dx * 0.004;\n            s.vpitch = dy * 0.004;\n            s.lastInteract = performance.now();\n          });\n          function endDrag(e) {\n            if (drag && drag.moved < 6 && performance.now() - drag.t < 350) coreSphere.poke();\n            drag = null;\n          }\n          coreCanvas.addEventListener("pointerup", endDrag);\n          coreCanvas.addEventListener("pointercancel", function () { drag = null; });\n          if ("IntersectionObserver" in window) {\n            new IntersectionObserver(function (en) {\n              if (en[0].isIntersecting) coreSphere.start(); else coreSphere.stop();\n            }, { threshold: 0.05 }).observe(coreCanvas);\n          } else {\n            coreSphere.start();\n          }\n        }\n        window.addEventListener("resize", function () {\n          if (coreSphere) coreSphere.resize();\n          if (bootSphereRef) bootSphereRef.resize();\n        });\n\n        /* ================= BOOT LOADER: the sphere boots ================= */\n        if (reduced) {\n          if (loader) loader.classList.add("done");\n        } else {\n          document.getElementById("coreRoot").classList.add("pre");\n          var bootCanvas = document.getElementById("bootSphere");\n          var bootRead = document.getElementById("bootRead");\n          var bootBall = document.getElementById("bootBall");\n          var bootSphere = makeSphere(bootCanvas, { spin: 0.55, flow: 2.6, tOff: 0, pitch: 0.35 });\n          bootSphereRef = bootSphere;\n          if (bootSphere) bootSphere.start();\n          var bootStart = performance.now(), bootDone = false;\n          function easeSine(x) { return -(Math.cos(Math.PI * x) - 1) / 2; }\n          function finishBoot() {\n            if (bootDone) return;\n            bootDone = true;\n            clearInterval(bootTimer);\n            loader.style.animation = "none";\n            var target = document.getElementById("coreSphere");\n            var b = bootBall.getBoundingClientRect();\n            var em = target.getBoundingClientRect();\n            var dx = (em.left + em.width / 2) - (b.left + b.width / 2);\n            var dy = (em.top + em.height / 2) - (b.top + b.height / 2);\n            var sc = em.width / b.width;\n            loader.classList.add("lift");\n            bootBall.style.animation = "none";\n            void bootBall.offsetWidth;\n            bootBall.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + sc + ")";\n            document.getElementById("coreRoot").classList.remove("pre");\n            setTimeout(function () { bootBall.style.opacity = "0"; }, 480);\n            setTimeout(function () {\n              loader.classList.add("done");\n              if (bootSphere) bootSphere.stop();\n            }, 860);\n          }\n          var bootTimer = setInterval(function () {\n            var el = performance.now() - bootStart;\n            if (bootSphere) bootSphere.state.flow = 2.6 - 1.6 * easeSine(Math.min(el / 1600, 1));\n            var pct = Math.min(100, Math.floor((el / 1600) * 100));\n            var phase = el < 600 ? "CORE // SECOND BRAIN" : (el < 1100 ? "LOADING MODULES" : "SYNCING FEEDS");\n            bootRead.textContent = phase + " · " + ("00" + pct).slice(-3) + "%";\n            if (el >= 1600) finishBoot();\n          }, 50);\n          loader.addEventListener("click", finishBoot);\n          setTimeout(finishBoot, 3000);\n        }\n        /* ---------- Clock + uptime ---------- */\n        var clockEl = document.getElementById("clock");\n        var upEl = document.getElementById("uptime");\n        var t0 = Date.now();\n        function p2(n) { return (n < 10 ? "0" : "") + n; }\n        function tickClock() {\n          var d = new Date();\n          clockEl.textContent = p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds());\n          var s = Math.floor((Date.now() - t0) / 1000);\n          upEl.textContent = p2(Math.floor(s / 3600)) + ":" + p2(Math.floor(s / 60) % 60) + ":" + p2(s % 60);\n        }\n        tickClock();\n        setInterval(tickClock, 1000);\n\n        /* ---------- Count-up numbers (once, on load) ---------- */\n        function countUp(el, target, dur) {\n          if (reduced) { el.textContent = target; return; }\n          var start = null;\n          function step(ts) {\n            if (!start) start = ts;\n            var t = Math.min((ts - start) / dur, 1);\n            var eased = 1 - Math.pow(1 - t, 3);\n            el.textContent = Math.round(target * eased);\n            if (t < 1) requestAnimationFrame(step);\n          }\n          requestAnimationFrame(step);\n        }\n        var ec = document.getElementById("entryCount");\n        countUp(ec, parseInt(ec.getAttribute("data-target"), 10), 1400);\n        var counters = document.querySelectorAll("[data-count]");\n        for (var i = 0; i < counters.length; i++) {\n          countUp(counters[i], parseInt(counters[i].getAttribute("data-count"), 10), 1200);\n        }\n\n        /* ---------- Segmented bar: 16 segments, 13 lit, one pulsing ---------- */\n        var segbar = document.getElementById("segbar");\n        for (var s = 0; s < 16; s++) {\n          var seg = document.createElement("i");\n          if (s < 13) seg.className = "on";\n          if (s === 12) seg.className = "pulse";\n          segbar.appendChild(seg);\n        }\n\n        /* ---------- Panel cursor glow (nav-pill style) ---------- */\n        var panels = document.querySelectorAll("section.panel");\n        for (var pi = 0; pi < panels.length; pi++) {\n          (function (panel) {\n            panel.addEventListener("pointermove", function (e) {\n              var r = panel.getBoundingClientRect();\n              panel.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100) + "%");\n              panel.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100) + "%");\n            });\n          })(panels[pi]);\n        }\n\n        /* ---------- Scroll reveals: terminal lines + personality gauges ---------- */\n        var tlines = document.querySelectorAll(".tline");\n        var persPanel = document.getElementById("panel-personality");\n        if (reduced || !("IntersectionObserver" in window)) {\n          for (var ti = 0; ti < tlines.length; ti++) tlines[ti].classList.add("in");\n          persPanel.classList.add("in");\n        } else {\n          var io = new IntersectionObserver(function (entries) {\n            for (var ei = 0; ei < entries.length; ei++) {\n              if (entries[ei].isIntersecting) {\n                entries[ei].target.classList.add("in");\n                io.unobserve(entries[ei].target);\n              }\n            }\n          }, { threshold: 0.2 });\n          for (var tj = 0; tj < tlines.length; tj++) io.observe(tlines[tj]);\n          io.observe(persPanel);\n        }\n        /* Failsafes: content never stays gated on a reveal that did not fire */\n        setTimeout(function () {\n          for (var fi2 = 0; fi2 < tlines.length; fi2++) tlines[fi2].classList.add("in");\n          persPanel.classList.add("in");\n        }, 2600);\n        setTimeout(function () { document.getElementById("coreRoot").classList.remove("pre"); }, 3200);\n\n        /* ---------- Panel flash + scroll (shared by map + index) ---------- */\n        function activatePanel(id) {\n          var panel = document.getElementById(id);\n          if (!panel) return;\n          panel.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });\n          panel.classList.remove("flash");\n          void panel.offsetWidth;\n          panel.classList.add("flash");\n          setTimeout(function () { panel.classList.remove("flash"); }, 1900);\n        }\n        var idxBtns = document.querySelectorAll(".map-index button");\n        for (var bi = 0; bi < idxBtns.length; bi++) {\n          (function (btn) {\n            btn.addEventListener("click", function () { activatePanel(btn.getAttribute("data-target")); });\n          })(idxBtns[bi]);\n        }\n\n        /* ---------- Oscilloscope ---------- */\n        var scope = document.getElementById("scope");\n        var sctx = scope.getContext("2d");\n        var SW = 0, SH = 68;\n        function scopeSize() {\n          var r = scope.parentElement.getBoundingClientRect();\n          var dpr = Math.min(window.devicePixelRatio || 1, 2);\n          SW = r.width;\n          scope.width = SW * dpr; scope.height = SH * dpr;\n          sctx.setTransform(dpr, 0, 0, dpr, 0, 0);\n          if (reduced) scopeDraw(0);\n        }\n        function scopeDraw(now) {\n          var t = now / 1000;\n          sctx.clearRect(0, 0, SW, SH);\n          sctx.strokeStyle = "rgba(255,255,255,0.05)";\n          sctx.lineWidth = 1;\n          for (var g = 1; g < 4; g++) {\n            sctx.beginPath();\n            sctx.moveTo(0, (SH / 4) * g);\n            sctx.lineTo(SW, (SH / 4) * g);\n            sctx.stroke();\n          }\n          function wave(phase, amp1, amp2, alpha, width) {\n            sctx.beginPath();\n            for (var x = 0; x <= SW; x += 4) {\n              var y = SH / 2 + Math.sin(x * 0.045 + t * 1.6 + phase) * amp1 + Math.sin(x * 0.013 - t * 0.9 + phase) * amp2;\n              if (x === 0) sctx.moveTo(x, y); else sctx.lineTo(x, y);\n            }\n            sctx.strokeStyle = "rgba(77,163,255," + alpha + ")";\n            sctx.lineWidth = width;\n            sctx.stroke();\n          }\n          wave(0, 13, 7, 0.85, 1.4);\n          wave(2.1, 9, 10, 0.3, 1);\n          if (!reduced) requestAnimationFrame(scopeDraw);\n        }\n        scopeSize();\n        if (!reduced) requestAnimationFrame(scopeDraw);\n\n        /* ---------- Brain map: Atlas physics engine, transplanted ----------\n           Production constants and structure verbatim; only the bindings\n           changed — regions are the six lobes, items are Core\'s entries. */\n        var canvas = document.getElementById("brain");\n        var DARK = true;\n        var ctx = canvas.getContext("2d");\n        var W = 0, H = 0, hover = -1;\n        var bursts = [];\n        var probe = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, active: false, trail: [] };\n        var probeSeen = 0;\n        var fixate = null, fixateNext = 8 + Math.random() * 6, fixateUntil = 0;\n        var feeds = %%FEEDS%%;\n        var edges = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [1, 5], [3, 5], [2, 5]];\n        var nodes = [];\n        var lastCenters = [];\n        function buildNodes() {\n          nodes = [];\n          for (var fi = 0; fi < feeds.length; fi++) {\n            for (var ni = 0; ni < feeds[fi].n; ni++) {\n              var ang = ni * (Math.PI * 2 / feeds[fi].n) + fi * 1.3;\n              var rr = 34 + (ni % 3) * 12;\n              nodes.push({\n                lobe: fi,\n                ox: Math.cos(ang) * rr, oy: Math.sin(ang) * rr * 0.82,\n                x: 0, y: 0, vx: 0, vy: 0, lit: 0, flash: 0,\n                ph: Math.random() * Math.PI * 2,\n                r: ni % 3 === 0 ? 2.1 : 1.6,\n                blue: ni % 3 === 0\n              });\n            }\n          }\n        }\n        function lobeCenter(f, t) {\n          var cx = f.x * W + Math.sin(t * 0.13 + f.seed) * 32;\n          var cy = f.y * H + Math.cos(t * 0.105 + f.seed * 1.3) * 24;\n          if (cx < 56) cx = 56; if (cx > W - 56) cx = W - 56;\n          if (cy < 30) cy = 30; if (cy > H - 38) cy = H - 38;\n          return { x: cx, y: cy };\n        }\n        function physics(p, hx, hy, t) {\n          var ang = Math.sin(p.x * 0.0016 + t * 0.21) * 1.7 + Math.cos(p.y * 0.0019 - t * 0.17) * 1.7\n                  + Math.sin((p.x + p.y) * 0.0006 + t * 0.07) * 0.9;\n          p.vx += Math.cos(ang) * 0.03 + (hx - p.x) * 0.0016 + (-(p.y - H / 2)) * 0.000016;\n          p.vy += Math.sin(ang) * 0.03 + (hy - p.y) * 0.0016 + ((p.x - W / 2)) * 0.000016;\n          for (var b = 0; b < bursts.length; b++) {\n            var bu = bursts[b];\n            var bdx = p.x - bu.x, bdy = p.y - bu.y, bd = Math.sqrt(bdx * bdx + bdy * bdy) || 1;\n            var band = Math.abs(bd - bu.r);\n            if (band < 52 && bd > 4) {\n              var push = (1 - band / 52) * 0.78 * bu.a;\n              p.vx += (bdx / bd) * push; p.vy += (bdy / bd) * push;\n            }\n          }\n          if (probe.active) {\n            var mdx = probe.x - p.x, mdy = probe.y - p.y;\n            var md = Math.sqrt(mdx * mdx + mdy * mdy);\n            if (md < 190 && md > 12) {\n              var mf = (1 - md / 190) * 0.045;\n              p.vx += (mdx / md) * mf + (-mdy / md) * mf * 0.55;\n              p.vy += (mdy / md) * mf + (mdx / md) * mf * 0.55;\n            }\n          }\n          if (fixate) {\n            var fdx = fixate.item.x - p.x, fdy = fixate.item.y - p.y;\n            var fd = Math.sqrt(fdx * fdx + fdy * fdy) || 1;\n            if (fd < 320 && fd > 6) {\n              var pull = (1 - fd / 320) * 0.05 * fixate.strength;\n              p.vx += (fdx / fd) * pull; p.vy += (fdy / fd) * pull;\n            }\n          }\n          p.vx *= 0.925; p.vy *= 0.925;\n          p.x += p.vx; p.y += p.vy;\n          var dx = p.x - probe.x, dy = p.y - probe.y, d2 = dx * dx + dy * dy;\n          var target = d2 < 19600 ? 1 - Math.sqrt(d2) / 140 : 0;\n          p.lit += (target - p.lit) * (target > p.lit ? 0.34 : 0.06);\n          p.flash *= 0.94;\n        }\n        function brainSize() {\n          var r = canvas.parentElement.getBoundingClientRect();\n          var dpr = Math.min(window.devicePixelRatio || 1, 2);\n          W = r.width; H = r.height;\n          canvas.width = W * dpr; canvas.height = H * dpr;\n          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);\n          if (!nodes.length) {\n            buildNodes();\n            var c0 = feeds.map(function (f) { return lobeCenter(f, 0); });\n            for (var i = 0; i < nodes.length; i++) {\n              nodes[i].x = c0[nodes[i].lobe].x + nodes[i].ox;\n              nodes[i].y = c0[nodes[i].lobe].y + nodes[i].oy;\n            }\n            probe.x = probe.tx = W / 2;\n            probe.y = probe.ty = H / 2;\n          }\n          if (reduced) brainStill();\n        }\n        function drawScene(centers, still) {\n          ctx.clearRect(0, 0, W, H);\n          ctx.lineWidth = 1;\n          /* lobe links */\n          for (var ei = 0; ei < edges.length; ei++) {\n            var a = centers[edges[ei][0]], b = centers[edges[ei][1]];\n            var hot = hover === edges[ei][0] || hover === edges[ei][1];\n            ctx.strokeStyle = DARK ? (hot ? "rgba(77,163,255,0.45)" : "rgba(77,163,255,0.16)") : (hot ? "rgba(35,37,41,0.5)" : "rgba(35,37,41,0.22)");\n            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();\n          }\n          /* burst rings */\n          for (var bi = 0; bi < bursts.length; bi++) {\n            var bu = bursts[bi];\n            ctx.beginPath(); ctx.arc(bu.x, bu.y, bu.r, 0, Math.PI * 2);\n            ctx.strokeStyle = (DARK ? "rgba(77,163,255," : "rgba(35,37,41,") + (bu.a * 0.5).toFixed(3) + ")";\n            ctx.stroke();\n            ctx.beginPath(); ctx.arc(bu.x, bu.y, bu.r * 0.7, 0, Math.PI * 2);\n            ctx.strokeStyle = (DARK ? "rgba(160,205,255," : "rgba(35,37,41,") + (bu.a * 0.28).toFixed(3) + ")";\n            ctx.stroke();\n          }\n          /* neuron links + neurons */\n          for (var i = 0; i < nodes.length; i++) {\n            var p = nodes[i], c = centers[p.lobe];\n            ctx.strokeStyle = (DARK ? "rgba(77,163,255," : "rgba(35,37,41,") + (0.08 + p.lit * 0.12).toFixed(3) + ")";\n            ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(p.x, p.y); ctx.stroke();\n          }\n          for (var j = 0; j < nodes.length; j++) {\n            var q = nodes[j];\n            var bright = Math.min(1, 0.38 + q.lit * 0.62 + q.flash * 0.5);\n            if (q.lit > 0.02 || q.flash > 0.02) {\n              ctx.beginPath();\n              ctx.arc(q.x, q.y, q.r * 1.22 + q.lit * 6 + q.flash * 4, 0, Math.PI * 2);\n              ctx.fillStyle = q.blue\n                ? (DARK ? "rgba(77,163,255," : "rgba(35,37,41,") + (0.14 * q.lit + 0.12 * q.flash).toFixed(3) + ")"\n                : (DARK ? "rgba(242,242,242," : "rgba(35,37,41,") + (0.1 * q.lit + 0.1 * q.flash).toFixed(3) + ")";\n              ctx.fill();\n            }\n            ctx.beginPath();\n            ctx.arc(q.x, q.y, q.r * (1 + q.lit * 0.3), 0, Math.PI * 2);\n            ctx.fillStyle = q.blue\n              ? (DARK ? "rgba(77,163,255," : "rgba(35,37,41,") + bright.toFixed(3) + ")"\n              : (DARK ? "rgba(242,242,242," : "rgba(35,37,41,") + (bright * 0.9).toFixed(3) + ")";\n            ctx.fill();\n          }\n          /* probe trail + probe */\n          if (!still && probe.trail.length > 1) {\n            for (var ti = 1; ti < probe.trail.length; ti++) {\n              ctx.beginPath();\n              ctx.moveTo(probe.trail[ti - 1].x, probe.trail[ti - 1].y);\n              ctx.lineTo(probe.trail[ti].x, probe.trail[ti].y);\n              ctx.strokeStyle = (DARK ? "rgba(77,163,255," : "rgba(35,37,41,") + ((ti / probe.trail.length) * 0.32).toFixed(3) + ")";\n              ctx.stroke();\n            }\n          }\n          if (!still) {\n            ctx.beginPath(); ctx.arc(probe.x, probe.y, 6, 0, Math.PI * 2);\n            ctx.strokeStyle = DARK ? (probe.active ? "rgba(77,163,255,0.85)" : "rgba(77,163,255,0.4)") : (probe.active ? "rgba(35,37,41,0.9)" : "rgba(35,37,41,0.45)");\n            ctx.stroke();\n            ctx.beginPath(); ctx.arc(probe.x, probe.y, 1.8, 0, Math.PI * 2);\n            ctx.fillStyle = DARK ? "rgba(242,242,242,0.9)" : "rgba(38,40,45,0.92)";\n            ctx.fill();\n          }\n          /* lobes + labels */\n          ctx.font = "10px \'JetBrains Mono\', monospace";\n          ctx.textAlign = "center";\n          for (var li = 0; li < feeds.length; li++) {\n            var lp = centers[li], isH = li === hover;\n            if (isH) {\n              ctx.beginPath(); ctx.arc(lp.x, lp.y, 17, 0, Math.PI * 2);\n              ctx.fillStyle = DARK ? "rgba(77,163,255,0.12)" : "rgba(35,37,41,0.07)"; ctx.fill();\n            }\n            ctx.beginPath(); ctx.arc(lp.x, lp.y, isH ? 11 : 9, 0, Math.PI * 2);\n            ctx.strokeStyle = DARK ? (isH ? "rgba(77,163,255,0.95)" : "rgba(77,163,255,0.6)") : (isH ? "rgba(19,19,22,0.95)" : "rgba(35,37,41,0.65)");\n            ctx.lineWidth = 1.2; ctx.stroke();\n            ctx.lineWidth = 1;\n            ctx.beginPath(); ctx.arc(lp.x, lp.y, 3.2, 0, Math.PI * 2);\n            ctx.fillStyle = DARK ? (isH ? "#FFFFFF" : "#4DA3FF") : (isH ? "#131316" : "#26282D"); ctx.fill();\n            ctx.fillStyle = DARK ? (isH ? "rgba(242,242,242,0.98)" : "rgba(201,201,201,0.78)") : (isH ? "rgba(19,19,22,0.98)" : "rgba(52,54,60,0.88)");\n            ctx.fillText(feeds[li].label, lp.x, lp.y + 27);\n          }\n        }\n        function brainStill() {\n          var t = 1.4;\n          var centers = feeds.map(function (f) { return lobeCenter(f, t); });\n          lastCenters = centers;\n          for (var i = 0; i < nodes.length; i++) {\n            nodes[i].x = centers[nodes[i].lobe].x + nodes[i].ox + Math.sin(t * 0.4 + nodes[i].ph) * 10;\n            nodes[i].y = centers[nodes[i].lobe].y + nodes[i].oy + Math.cos(t * 0.34 + nodes[i].ph) * 9;\n            nodes[i].lit = 0; nodes[i].flash = 0;\n          }\n          drawScene(centers, true);\n        }\n        function brainDraw(now) {\n          var t = now / 1000;\n          /* probe: spring + attract mode */\n          var attract = probeSeen === 0 || (now - probeSeen > 3500);\n          var sprK, sprD;\n          if (attract) {\n            sprK = 0.05; sprD = 0.80;\n            probe.tx = W * (0.5 + 0.36 * Math.sin(t * 0.23));\n            probe.ty = H * (0.48 + 0.32 * Math.sin(t * 0.17 + 1.4));\n            probe.active = false;\n          } else {\n            sprK = 0.17; sprD = 0.70;\n          }\n          probe.vx += (probe.tx - probe.x) * sprK;\n          probe.vx *= sprD;\n          probe.x += probe.vx;\n          probe.vy += (probe.ty - probe.y) * sprK;\n          probe.vy *= sprD;\n          probe.y += probe.vy;\n          probe.trail.push({ x: probe.x, y: probe.y });\n          if (probe.trail.length > 34) probe.trail.shift();\n          /* fixate dwell */\n          if (!fixate && t > fixateNext && nodes.length) {\n            fixate = { item: nodes[Math.floor(Math.random() * nodes.length)], strength: 0 };\n            fixateUntil = t + 3.4;\n          }\n          if (fixate) {\n            fixate.strength = Math.min(1, fixate.strength + 0.02);\n            fixate.item.flash = Math.max(fixate.item.flash, 0.3);\n            if (t > fixateUntil) {\n              fixate = null;\n              fixateNext = t + 9 + Math.random() * 7;\n            }\n          }\n          /* bursts aging */\n          for (var bi = bursts.length - 1; bi >= 0; bi--) {\n            bursts[bi].r += 3.2;\n            bursts[bi].a *= 0.955;\n            if (bursts[bi].a < 0.02) bursts.splice(bi, 1);\n          }\n          /* physics per neuron */\n          var centers = feeds.map(function (f) { return lobeCenter(f, t); });\n          lastCenters = centers;\n          for (var i = 0; i < nodes.length; i++) {\n            var p = nodes[i], c = centers[p.lobe];\n            var hx = c.x + p.ox + Math.sin(t * 0.4 + p.ph) * 10;\n            var hy = c.y + p.oy + Math.cos(t * 0.34 + p.ph) * 9;\n            physics(p, hx, hy, t);\n          }\n          drawScene(centers, false);\n          if (!reduced) requestAnimationFrame(brainDraw);\n        }\n        function brainHit(e) {\n          var r = canvas.getBoundingClientRect();\n          var mx = e.clientX - r.left, my = e.clientY - r.top;\n          hover = -1;\n          for (var hi = 0; hi < lastCenters.length; hi++) {\n            var dx = mx - lastCenters[hi].x, dy = my - lastCenters[hi].y;\n            if (Math.sqrt(dx * dx + dy * dy) < 26) { hover = hi; break; }\n          }\n          canvas.style.cursor = hover >= 0 ? "pointer" : "default";\n          return { x: mx, y: my };\n        }\n        canvas.addEventListener("pointermove", function (e) {\n          var pos = brainHit(e);\n          probeSeen = performance.now();\n          probe.active = true;\n          /* probe lean: near an entry, the target leans up to 22% toward it */\n          var best = null, bestD = 185;\n          for (var i = 0; i < nodes.length; i++) {\n            var dx = nodes[i].x - pos.x, dy = nodes[i].y - pos.y;\n            var d = Math.sqrt(dx * dx + dy * dy);\n            if (d < bestD) { bestD = d; best = nodes[i]; }\n          }\n          if (best) {\n            probe.tx = pos.x + (best.x - pos.x) * 0.22;\n            probe.ty = pos.y + (best.y - pos.y) * 0.22;\n          } else {\n            probe.tx = pos.x;\n            probe.ty = pos.y;\n          }\n        });\n        canvas.addEventListener("pointerdown", function (e) {\n          var pos = brainHit(e);\n          probeSeen = performance.now();\n          probe.active = true;\n          probe.tx = pos.x; probe.ty = pos.y;\n          bursts.push({ x: pos.x, y: pos.y, r: 6, a: 1 });\n          if (hover >= 0) {\n            for (var i = 0; i < nodes.length; i++) {\n              if (nodes[i].lobe === hover) nodes[i].flash = Math.max(nodes[i].flash, 0.7);\n            }\n            activatePanel(feeds[hover].target);\n            return;\n          }\n          for (var j = 0; j < nodes.length; j++) {\n            var dx = nodes[j].x - pos.x, dy = nodes[j].y - pos.y;\n            if (Math.sqrt(dx * dx + dy * dy) < 14) {\n              nodes[j].flash = 1;\n              activatePanel(feeds[nodes[j].lobe].target);\n              break;\n            }\n          }\n        });\n        canvas.addEventListener("pointerleave", function () {\n          hover = -1;\n          probe.active = false;\n          probeSeen = 0;\n        });\n        brainSize();\n        if (!reduced) requestAnimationFrame(brainDraw);\n        window.addEventListener("resize", function () {\n          scopeSize();\n          brainSize();\n        });\n      })();\n'.replace("%%FEEDS%%", json.dumps(CORE_FEEDS)) + "\n</script>")

CORE_LIVE = False  # Core removed from the site 2026-11-27 at Adam's direction ("for now"). CORE data/body/JS stay in this file, dormant. To restore: set True, re-add ("core.html", "Core") to NAV_MAIN, and restore the Core receipt card on the Machine Time page.
if CORE_LIVE: page("core.html", "Core \u2014 Adam Joseph Laloge",
     "Core: Marlowe's public second brain. Learnings, decisions, signals, notes, patterns, and identity, published after a sanitize pass.",
     "core.html", core_body, CORE_JS)


page("latent-sitemap.html", "Atlas — Adam Joseph Laloge",
     "A sitemap drawn as a latent space: every photo, book, artwork, and project on Adam Laloge's site as a point in one flowing map.",
     "latent-sitemap.html", sitemap_body, LATENT_MAP_JS)

print("done")
