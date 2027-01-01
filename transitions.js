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
    /* Snapshots are taken before ready. Put the live glass back then,
       while the named bar is still hidden, so the pill is already
       frosted on the frame the overlay comes down. */
    transition.ready.then(revealGlass, revealGlass);
    transition.finished.then(disarm, disarm);
  }

  function revealGlass() {
    root.classList.remove("vt-capturing");
  }

  function disarm() {
    root.classList.remove("vt-capturing");
    root.classList.remove("vt-armed");
  }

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
