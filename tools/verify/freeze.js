(() => {
  const seed = 0xA57E11A;
  let s = seed >>> 0;
  Math.random = function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const style = document.createElement("style");
  style.setAttribute("data-verify-freeze", "1");
  style.textContent = "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important} .hero-orbit{transform:none!important}";

  const attach = () => {
    const root = document.head || document.documentElement;
    if (!root) return;
    if (!root.contains(style)) root.appendChild(style);
  };

  const pause = () => {
    attach();
    try {
      document.getAnimations({ subtree: true }).forEach((a) => {
        try { a.pause(); } catch (e) {}
      });
    } catch (e) {}
    document.querySelectorAll("canvas").forEach((c) => {
      c.setAttribute("data-verify-frozen", "1");
    });
    const ambient = document.getElementById("ambient");
    if (ambient) ambient.style.visibility = "hidden";
  };

  attach();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", pause);
  } else {
    pause();
  }
  window.addEventListener("load", pause);
})();
