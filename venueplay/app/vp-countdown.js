/* vp-countdown.js  -- THE COUNTDOWN SOUND, ONE COPY (Dean, 7 Nov 2026, feedback 9 item 11).

   "Like a TikTok-style tick, then a buzz at time up. Only the LAST 10 SECONDS ticks (30 seconds of ticking
   would drive people nuts)." Made here with the Web Audio API: there is no sound file to host or licence,
   and nobody else's clip.

   tick(ctx, left): one short wooden click, alternating tick and tock, a little brighter in the last three
   seconds. buzz(ctx): a short game-show buzz, 0.7 s. Both at a moderate fixed level (never full scale).
   due(remMs, last): which second (10 to 1) should tick now, or 0 for none; the TV calls it on its clock.

   Played only by the TV (app/trivia/screen.html), only while a question's clock is really running, never
   on the phones, never in a demo. play(ctx, fn, say) runs the sound when the browser allows it and tells
   say("on") or say("off"), the same words as /app/vp-buzzer.js, so the console says once that the TV's
   sound is blocked. It never throws and never draws anything.

   ES5, no dependencies (tools/old-tv-syntax.test.py holds the TV's scripts to it). */
(function (w) {
  "use strict";
  var WINDOW = 10;   // seconds that tick
  function due(remMs, last) {
    if (!(remMs > 0)) return 0;
    var s = Math.ceil(remMs / 1000);
    if (s > WINDOW) return 0;
    return s === last ? 0 : s;
  }
  function out(ctx, level) {
    var g = ctx.createGain();
    g.gain.value = level;
    g.connect(ctx.destination);
    return g;
  }
  function tick(ctx, left) {
    var t0 = ctx.currentTime + 0.01, bus = out(ctx, left <= 3 ? 0.3 : 0.22);
    var hi = (left % 2 === 0) ? 1900 : 1450;   // tick, tock
    if (left <= 3) hi = hi * 1.25;
    // the body: a fast-decaying sine
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(hi, t0); o.frequency.exponentialRampToValueAtTime(hi * 0.6, t0 + 0.05);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(1, t0 + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 0.09);
    // the click: a few milliseconds of filtered noise
    var n = Math.floor(ctx.sampleRate * 0.02), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), seed = 7;
    for (var i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = ((seed / 2147483647) * 2 - 1) * (1 - i / n); }
    var src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    src.buffer = buf; bp.type = "bandpass"; bp.frequency.value = hi * 2; bp.Q.value = 3; ng.gain.value = 0.6;
    src.connect(bp); bp.connect(ng); ng.connect(bus); src.start(t0);
  }
  function buzz(ctx) {
    var t0 = ctx.currentTime + 0.02, bus = out(ctx, 0.16), lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 1400; lp.connect(bus);
    [[150, "sawtooth"], [151.5, "square"], [225, "sawtooth"]].forEach(function (v) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = v[1]; o.frequency.value = v[0];
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02);
      g.gain.setValueAtTime(0.5, t0 + 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
      o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + 0.75);
    });
  }
  function play(ctx, fn, say) {
    say = say || function () {};
    try {
      if (!ctx) { say("off"); return; }
      if (ctx.state === "running") { fn(ctx); say("on"); return; }
      var p = null; try { p = ctx.resume(); } catch (e) {}
      if (p && p.then) {
        p.then(function () { if (ctx.state === "running") { fn(ctx); say("on"); } else say("off"); }, function () { say("off"); });
      } else say("off");
    } catch (e) { say("off"); }
  }
  w.VPCountdown = { WINDOW: WINDOW, due: due, tick: tick, buzz: buzz, play: play };
})(window);
