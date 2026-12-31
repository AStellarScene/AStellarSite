() => {
  const TOL = 1;
  const CLIP_TOL = 0.5;
  const issues = [];
  const warnings = [];

  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;height:var(--nav-content-gap)";
  document.body.appendChild(probe);
  const gapPx = probe.getBoundingClientRect().height;
  probe.remove();

  const nav = document.querySelector(".header-inner") || document.querySelector(".site-header");
  const navBottom = nav ? nav.getBoundingClientRect().bottom : 0;

  const doc = document.documentElement;
  const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
  if (overflowX > 1) {
    issues.push({
      code: "overflow-x",
      message: "Horizontal overflow: scrollWidth exceeds clientWidth by " + overflowX.toFixed(1) + "px"
    });
  }

  function isAtlas() {
    return !!document.querySelector("#latent-map");
  }

  function firstVisualBlock() {
    const main = document.querySelector("main");
    if (!main) return null;
    const selectors = [
      ":scope > .plate-bar",
      ":scope > #resume",
      ":scope > article",
      ":scope > section",
      ":scope > .sitemap-flow"
    ];
    for (const sel of selectors) {
      const el = main.querySelector(sel);
      if (el) return el;
    }
    return main.firstElementChild;
  }

  if (!isAtlas()) {
    const block = firstVisualBlock();
    if (!block) {
      issues.push({ code: "nav-gap", message: "No first visual block found" });
    } else {
      const top = block.getBoundingClientRect().top;
      const gap = top - navBottom;
      if (Math.abs(gap - gapPx) > TOL) {
        issues.push({
          code: "nav-gap",
          message: "First visual block sits " + gap.toFixed(2) + "px below the nav, expected --nav-content-gap " + gapPx.toFixed(2) + "px"
        });
      }
    }
  }

  function visualContainer(el) {
    let n = el.parentElement;
    while (n && n !== document.documentElement) {
      if (n.id === "resume" || n.classList.contains("panel") || n.classList.contains("card") || n.classList.contains("hero")) {
        return n;
      }
      const s = getComputedStyle(n);
      const bordered = ["Top", "Right", "Bottom", "Left"].some((side) => parseFloat(s["border" + side + "Width"]) > 0);
      const padded = (parseFloat(s.paddingTop) || 0) + (parseFloat(s.paddingRight) || 0) + (parseFloat(s.paddingBottom) || 0) + (parseFloat(s.paddingLeft) || 0) > 0;
      const bg = s.backgroundImage !== "none" || (s.backgroundColor && s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent");
      if ((bordered || bg) && padded && n !== document.body) return n;
      n = n.parentElement;
    }
    return document.body;
  }

  function canvasInkBox(el) {
    const cs = getComputedStyle(el);
    const canvas = canvasInkBox._c || (canvasInkBox._c = document.createElement("canvas"));
    const ctx = canvas.getContext("2d");
    ctx.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;

    const marker = document.createElement("span");
    marker.setAttribute("data-verify-marker", "1");
    marker.style.cssText = "display:inline-block;width:0;height:0;overflow:hidden;padding:0;margin:0;border:0;";
    el.insertBefore(marker, el.firstChild);
    const baseline = marker.getBoundingClientRect().bottom;
    marker.remove();

    const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const metrics = ctx.measureText(text || "Hg");
    const ascent = metrics.actualBoundingBoxAscent || parseFloat(cs.fontSize) * 0.75;
    const descent = metrics.actualBoundingBoxDescent || 0;

    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    let left, right, top, bottom;
    if (rects.length) {
      left = Math.min(...rects.map((r) => r.left));
      right = Math.max(...rects.map((r) => r.right));
      const first = rects.reduce((a, b) => (a.top < b.top ? a : b));
      const last = rects.reduce((a, b) => (a.bottom > b.bottom ? a : b));
      top = Math.min(first.top, baseline - ascent);
      // Prefer canvas ink for the first line; keep range left/right.
      top = baseline - ascent;
      bottom = Math.max(last.bottom, baseline + descent);
    } else {
      const r = el.getBoundingClientRect();
      left = r.left;
      right = r.right;
      top = r.top;
      bottom = r.bottom;
    }
    return { top, left, right, bottom, width: right - left, height: bottom - top };
  }

  function clippedByAncestor(el, ink) {
    let n = el.parentElement;
    while (n && n !== document.documentElement) {
      const s = getComputedStyle(n);
      const ox = s.overflowX;
      const oy = s.overflowY;
      const clipsX = ox === "hidden" || ox === "clip" || ox === "scroll" || ox === "auto";
      const clipsY = oy === "hidden" || oy === "clip" || oy === "scroll" || oy === "auto";
      if (clipsX || clipsY) {
        const r = n.getBoundingClientRect();
        if (clipsX && (ink.left < r.left - CLIP_TOL || ink.right > r.right + CLIP_TOL)) return n;
        if (clipsY && (ink.top < r.top - CLIP_TOL || ink.bottom > r.bottom + CLIP_TOL)) return n;
      }
      n = n.parentElement;
    }
    return null;
  }

  const headings = [...document.querySelectorAll("h1, h2, h3")].filter((el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

  const headingBoxes = [];
  for (const h of headings) {
    const ink = canvasInkBox(h);
    headingBoxes.push({ el: h, ink });
    const container = visualContainer(h);
    const cr = container.getBoundingClientRect();
    const cs = getComputedStyle(container);
    const pad = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    };
    const inset = {
      top: ink.top - cr.top,
      right: cr.right - ink.right,
      bottom: cr.bottom - ink.bottom,
      left: ink.left - cr.left
    };
    const label = h.tagName.toLowerCase() + ' "' + (h.innerText || "").trim().slice(0, 60) + '"';
    const cname = container.id ? "#" + container.id : (container.className && String(container.className).split(" ")[0]) || container.tagName.toLowerCase();

    if (inset.top < -CLIP_TOL || inset.left < -CLIP_TOL || inset.right < -CLIP_TOL || inset.bottom < -CLIP_TOL) {
      issues.push({
        code: "heading-clip",
        message: label + " ink is clipped by or outside " + cname + " (insets t/r/b/l " +
          [inset.top, inset.right, inset.bottom, inset.left].map((n) => n.toFixed(1)).join("/") + ")"
      });
    }

    if (container !== document.body) {
      const padMiss = [];
      if (pad.top > 0 && inset.top + TOL < pad.top) padMiss.push("top " + inset.top.toFixed(1) + "<" + pad.top);
      if (pad.left > 0 && inset.left + TOL < pad.left) padMiss.push("left " + inset.left.toFixed(1) + "<" + pad.left);
      if (pad.right > 0 && inset.right + TOL < pad.right) padMiss.push("right " + inset.right.toFixed(1) + "<" + pad.right);
      if (padMiss.length) {
        issues.push({
          code: "heading-pad",
          message: label + " ink sits inside " + cname + " padding (" + padMiss.join(", ") + ")"
        });
      }
      const bordered = ["Top", "Right", "Bottom", "Left"].some((side) => parseFloat(cs["border" + side + "Width"]) > 0);
      if (bordered && inset.top < 1 && pad.top === 0) {
        issues.push({
          code: "heading-jam",
          message: label + " ink is jammed against the top edge of " + cname
        });
      }
    }

    const clipper = clippedByAncestor(h, ink);
    if (clipper) {
      issues.push({
        code: "heading-clip",
        message: label + " ink is clipped by overflow on " + (clipper.id || clipper.className || clipper.tagName)
      });
    }
  }

  function visibleTextBoxes() {
    const boxes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.textContent.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest("script, style, noscript, svg, canvas, [aria-hidden='true']")) continue;
      const s = getComputedStyle(parent);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const pr = parent.getBoundingClientRect();
      for (const r of range.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        // Range rects for display faces can extend outside the used
        // line box. Clip to the parent so font metrics do not look
        // like overlapping text.
        const clipped = {
          left: Math.max(r.left, pr.left),
          right: Math.min(r.right, pr.right),
          top: Math.max(r.top, pr.top),
          bottom: Math.min(r.bottom, pr.bottom)
        };
        clipped.width = clipped.right - clipped.left;
        clipped.height = clipped.bottom - clipped.top;
        if (clipped.width < 1 || clipped.height < 1) continue;
        boxes.push({ text: text.slice(0, 40), parent, rect: clipped });
      }
    }
    return boxes;
  }

  const texts = visibleTextBoxes();
  const overlaps = [];
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i];
      const b = texts[j];
      if (a.parent === b.parent) continue;
      if (a.parent.contains(b.parent) || b.parent.contains(a.parent)) continue;
      const r1 = a.rect;
      const r2 = b.rect;
      const ix = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
      const iy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
      if (ix > 2 && iy > 2) {
        overlaps.push('"' + a.text + '" overlaps "' + b.text + '" by ' + ix.toFixed(1) + "x" + iy.toFixed(1) + "px");
      }
    }
  }
  if (overlaps.length) {
    const unique = [...new Set(overlaps)].slice(0, 12);
    issues.push({
      code: "text-overlap",
      message: unique.join("; ")
    });
  }

  function barWraps(el) {
    const kids = [...el.children].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (kids.length < 2) {
      const target = kids[0] || el;
      const r = target.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(target).lineHeight) || parseFloat(getComputedStyle(el).lineHeight) || r.height;
      return r.height > line * 1.6;
    }
    const tops = kids.map((k) => k.getBoundingClientRect().top);
    return Math.max(...tops) - Math.min(...tops) > 2;
  }

  const bars = [...document.querySelectorAll(".plate-bar, .spec-bar")].map((el) => ({
    kind: el.classList.contains("plate-bar") ? "plate-bar" : "spec-bar",
    text: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 80),
    wrapped: barWraps(el),
    height: el.getBoundingClientRect().height
  }));

  for (const bar of bars) {
    if (bar.wrapped) {
      issues.push({
        code: "bar-wrap",
        message: bar.kind + " wrapped to two lines: " + bar.text
      });
    }
  }

  const masks = [...document.querySelectorAll("#liquid, #latent-map, #ambient, canvas, .hero-orbit, .pflow-scene, .flow-panel, .flow-track")].map((el) => {
    const r = el.getBoundingClientRect();
    return {
      id: el.id || el.tagName.toLowerCase(),
      x: r.x, y: r.y, width: r.width, height: r.height
    };
  }).filter((m) => m.width > 0 && m.height > 0);

  return {
    gapPx,
    navBottom,
    issues,
    warnings,
    bars,
    masks,
    title: document.title
  };
}
