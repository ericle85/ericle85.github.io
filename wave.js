/**
 * Waving hand animation for the "👋" emoji.
 * Waves the hand a few times, then eases smoothly to a stop exactly
 * on the starting pose (amplitude & angular speed -> 0).
 * Plays on load; hovering the hand again replays it after it stops.
 */
(function () {
  var el = document.getElementById("wave");
  if (!el) return;

  // Respect users who prefer reduced motion: leave the hand upright.
  var reduce =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;

  var start = 0;
  var playing = false;
  var DURATION = 3200; // ms, total animation time
  var AMP = 16; // degrees, max tilt of the hand
  var OMEGA = 7.0; // rad/s, ~3 wave swings over the duration
  var DECAY = 0.85; // how quickly the wave settles (fps eases to 0)
  var RISE = 2.0; // how quickly it eases up — inverse of the decay
  var V_AMP = 3; // px, subtle vertical bob
  var V_OMEGA = 3.5; // rad/s, bob is slower than the tilt
  var V_PHASE = 1.2; // rad, slight offset so bob isn't synced to the tilt

  function tick(now) {
    var t = (now - start) / 1000;
    if (t >= DURATION / 1000) {
      el.style.transform = "rotate(0deg) translateY(0px)";
      playing = false;
      return;
    }

    var env = (1 - Math.exp(-RISE * t)) * Math.exp(-DECAY * t);
    var angle = AMP * Math.sin(OMEGA * t) * env;
    var dy = V_AMP * Math.sin(V_OMEGA * t + V_PHASE) * env;
    el.style.transform =
      "rotate(" + angle.toFixed(3) + "deg) translateY(" + dy.toFixed(2) + "px)";
    requestAnimationFrame(tick);
  }

  function play() {
    if (playing) return;
    playing = true;
    start = performance.now();
    requestAnimationFrame(tick);
  }

  el.addEventListener("mouseenter", play);
  play();
})();
