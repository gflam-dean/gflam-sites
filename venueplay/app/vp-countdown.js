/* vp-countdown.js  -- THE COUNTDOWN SOUND, ONE COPY (Dean, 7 Nov 2026, feedback 9 item 11; redone 9 Nov 2026).

   "Like a TikTok-style tick, then a buzz at time up. Only the LAST 10 SECONDS ticks." Dean heard the first
   version (9 Nov): "sounds awful". He asked for a game show final countdown: a musical, punchy pulse, rising
   tension in the last 3 seconds, and a satisfying end sting, not a harsh buzzer. Three to pick from:

     "pulse"   Heartbeat: a deep pulse that climbs and quickens, then a bright chord stab.
     "clock"   Game show clock: a mallet note climbing a scale, more notes as it gets close, a low pulse joining
               underneath, then a quick rising "ta-da".
     "drums"   Drum roll: a tom that climbs while the hits close up into a roll over a kick, then a crash and a chord.

   All made here with the Web Audio API: no sound file to host or licence, nobody else's clip. A moderate fixed
   level for a pub (never full scale). Once Dean picks, STYLE is set to it and the other two come out.

   tick(ctx, left[, style]): the sound for one of the last ten seconds (left = 10 down to 1).
   end(ctx[, style]): the sting at time up (buzz is the same function, the name the TV has always called).
   due(remMs, last): which second (10 to 1) should tick now, or 0 for none; the TV calls it on its clock.
   play(ctx, fn, say): run fn(ctx) when the browser allows sound; say("on") or say("off"), as /app/vp-buzzer.js.
   log: the last 40 sounds asked for ({k:"tick"|"end", s, style, at}), so a test can read what the TV played.

   Played only by the TV (app/trivia/screen.html), only while a question's clock is really running, never on the
   phones, never in a demo. It never throws and never draws anything.

   ES5, no dependencies (tools/old-tv-syntax.test.py holds the TV's scripts to it). */
(function (w) {
  "use strict";
  var WINDOW = 10;        // seconds that tick
  var STYLE = "pulse";    // what the TV plays until Dean picks (9 Nov 2026)
  var STYLES = ["pulse", "clock", "drums"];
  var LEVEL = 0.22;       // the whole sound's level: moderate, for a pub
  var log = [];
  function note(k, s, style) { log.push({ k: k, s: s, style: style, at: Date.now() }); if (log.length > 40) log.shift(); }
  function pick(style) { return STYLES.indexOf(style) >= 0 ? style : STYLE; }
  function due(remMs, last) {
    if (!(remMs > 0)) return 0;
    var s = Math.ceil(remMs / 1000);
    if (s > WINDOW) return 0;
    return s === last ? 0 : s;
  }
  function bus(ctx, level) {
    var g = ctx.createGain();
    g.gain.value = LEVEL * level;
    g.connect(ctx.destination);
    return g;
  }
  /* One voice: a wave at f (sliding to f2 if given), a fast attack and an exponential fall over dur. */
  function tone(ctx, out, o) {
    var t = o.at, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.slide || o.dur));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain || 1, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + o.dur + 0.05);
  }
  /* Filtered noise: the click on a pulse, the skin of a drum, the wash of a crash. */
  function noise(ctx, out, o) {
    var n = Math.max(1, Math.floor(ctx.sampleRate * o.dur)), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), seed = 11;
    for (var i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = ((seed / 2147483647) * 2 - 1) * Math.pow(1 - i / n, o.curve || 2); }
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = o.filter || "bandpass"; f.frequency.value = o.freq || 3000; f.Q.value = o.q || 0.8; g.gain.value = o.gain || 0.5;
    src.connect(f); f.connect(g); g.connect(out); src.start(o.at);
  }
  function chord(ctx, out, at, freqs, dur, gain, type) {
    for (var i = 0; i < freqs.length; i++) tone(ctx, out, { type: type || "triangle", f: freqs[i], at: at, dur: dur, gain: gain, attack: 0.012 });
  }

  /* ---- the three countdowns ---------------------------------------------------------------------------- */
  /* URGENCY (Dean, 9 Nov 2026: "build excitement and a sense of urgency over the last 10 seconds"). In all three the
     beat gets louder and higher every second, more beats come in as it gets close (two a second from 5, three from
     3, four on the last), and a low pulse joins underneath; each is a different flavour of the same build. The
     TV's ring beats with it in the last three seconds (app/trivia/screen.html). */
  function urge(left) { return Math.max(0, Math.min(9, 10 - left)) / 9; }          // 0 at ten seconds left, 1 at one
  function beats(left) { return left <= 1 ? 4 : left <= 3 ? 3 : left <= 5 ? 2 : 1; }
  function level(left) { return 0.8 + 0.45 * urge(left); }                           // 0.8 up to 1.25 of LEVEL
  var TICKS = {
    pulse: function (ctx, left, t0) {      // Heartbeat: a deep pulse that climbs and quickens
      var u = urge(left), out = bus(ctx, level(left)), n = beats(left), f = 98 * Math.pow(2, u * 0.85);   // 98 up to about 176 Hz
      for (var i = 0; i < n; i++) {
        var at = t0 + i / n, sc = i === 0 ? 1 : 0.7;
        tone(ctx, out, { f: f * 2, f2: f, slide: 0.09, at: at, dur: 0.3, gain: 0.9 * sc });
        tone(ctx, out, { type: "triangle", f: f * 4, at: at, dur: 0.07, gain: (0.12 + 0.18 * u) * sc });
        noise(ctx, out, { at: at, dur: 0.03, filter: "highpass", freq: 6000, gain: (0.15 + 0.2 * u) * sc });
      }
    },
    clock: function (ctx, left, t0) {      // Game show clock: a mallet note climbing the scale, more of them, a pulse under
      var u = urge(left), out = bus(ctx, level(left)), n = beats(left);
      var scale = [0, 1318.5, 1174.7, 987.8, 880, 784, 659.3, 587.3, 523.3, 440, 392];   // climbs as left falls
      var f = scale[left] || 440;
      for (var i = 0; i < n; i++) {
        var at = t0 + i / n, sc = i === 0 ? 1 : 0.65;
        tone(ctx, out, { f: f, at: at, dur: 0.24, gain: 0.75 * sc });
        tone(ctx, out, { f: f * 4, at: at, dur: 0.04, gain: 0.22 * sc });   // the mallet's strike
        if (left <= 3) tone(ctx, out, { type: "triangle", f: f * 2, at: at, dur: 0.18, gain: 0.3 * sc });
      }
      if (left <= 6) tone(ctx, out, { f: 65.4 * (1 + u * 0.5), at: t0, dur: 0.35, gain: 0.5 + 0.4 * u });   // the low pulse joins
    },
    drums: function (ctx, left, t0) {      // Drum roll: a tom that climbs, the hits closing up into a roll, a kick under
      var u = urge(left), out = bus(ctx, level(left)), n = beats(left) === 4 ? 6 : beats(left), base = 110 * Math.pow(2, u * 0.8);
      for (var i = 0; i < n; i++) {
        var at = t0 + i / n, sc = i === 0 ? 1 : 0.7;
        tone(ctx, out, { f: base * 1.6, f2: base, slide: 0.1, at: at, dur: 0.24, gain: 0.85 * sc });
        noise(ctx, out, { at: at, dur: 0.07, filter: "bandpass", freq: 1600 + 1200 * u, q: 0.7, gain: (0.25 + 0.2 * u) * sc });
      }
      if (left <= 5) tone(ctx, out, { f: 120, f2: 45, slide: 0.12, at: t0, dur: 0.3, gain: 0.9 });   // the kick
    }
  };
  var ENDS = {
    pulse: function (ctx, t0) {    // a grace note, then a bright major chord over a low boom
      var out = bus(ctx, 1.1);
      tone(ctx, out, { type: "triangle", f: 784, at: t0, dur: 0.12, gain: 0.5 });
      chord(ctx, out, t0 + 0.1, [523.3, 659.3, 784, 1046.5], 1.1, 0.32, "triangle");
      tone(ctx, out, { f: 130.8, f2: 65.4, slide: 0.25, at: t0 + 0.1, dur: 0.7, gain: 0.9 });
      noise(ctx, out, { at: t0 + 0.1, dur: 0.5, filter: "highpass", freq: 7000, gain: 0.15, curve: 3 });
    },
    clock: function (ctx, t0) {    // a quick rising "ta-da"
      var out = bus(ctx, 1.05), up = [523.3, 659.3, 784, 1046.5];
      for (var i = 0; i < up.length; i++) tone(ctx, out, { f: up[i], at: t0 + i * 0.07, dur: 0.25, gain: 0.6 });
      chord(ctx, out, t0 + 0.3, [523.3, 659.3, 784, 1046.5, 1318.5], 1.2, 0.26, "triangle");
    },
    drums: function (ctx, t0) {    // a crash with a chord under it
      var out = bus(ctx, 1.1);
      tone(ctx, out, { f: 200, f2: 90, slide: 0.15, at: t0, dur: 0.45, gain: 1 });
      noise(ctx, out, { at: t0, dur: 1.4, filter: "highpass", freq: 5000, gain: 0.32, curve: 2.5 });
      chord(ctx, out, t0, [130.8, 196, 261.6, 392], 1.1, 0.3, "sawtooth");
    }
  };
  function tick(ctx, left, style) {
    var st = pick(style);
    note("tick", left, st);
    TICKS[st](ctx, left, ctx.currentTime + 0.01);
  }
  function end(ctx, style) {
    var st = pick(style);
    note("end", 0, st);
    ENDS[st](ctx, ctx.currentTime + 0.02);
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
  w.VPCountdown = { WINDOW: WINDOW, STYLE: STYLE, STYLES: STYLES, due: due, tick: tick, end: end, buzz: end, play: play, log: log };
})(window);
