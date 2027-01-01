/* Arm cross-document view transitions only while a navigation is in
   flight. pageswap runs before the old page is captured; pagereveal
   runs before the new page is captured. Names stay off at rest so the
   frosted bar does not become a backdrop root for the mobile sheet or
   the Personal menu. */
(function () {
  var root = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  function arm(transition) {
    if (!transition || reduced.matches) return;
    root.classList.add("vt-armed");
    root.classList.add("vt-capturing");
    /* Flush the borderless capture styles before the snapshot. */
    void root.offsetHeight;
    /* Snapshots are in. Put the live glass back now, and keep the
       live pill hidden until the overlay ends. Restoring the glass
       only when the transition finishes paints one frame of a bare
       bar, because the capturing styles are still on at that paint. */
    if (transition.ready) {
      transition.ready.then(settle, settle);
    }
    transition.finished.then(disarm, disarm);
  }

  function prepareFromGesture(event) {
    if (reduced.matches || event.defaultPrevented || event.button) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;
    var url;
    try { url = new URL(link.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    /* Arm the names on the gesture, but leave the frosted pill alone
       until pageswap. Stripping the glass on click paints a bare bar
       before the transition overlay is up. */
    root.classList.add("vt-armed");
  }

  function settle() {
    root.classList.add("vt-settling");
    root.classList.remove("vt-capturing");
  }

  function disarm() {
    root.classList.remove("vt-capturing");
    root.classList.remove("vt-settling");
    root.classList.remove("vt-armed");
  }

  document.addEventListener("click", prepareFromGesture, true);
  window.addEventListener("pageswap", function (event) {
    arm(event.viewTransition);
  });
  window.addEventListener("pagereveal", function (event) {
    arm(event.viewTransition);
  });
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) disarm();
  });
})();
