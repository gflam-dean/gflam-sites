/* vp-countdown.js  -- THE COUNTDOWN SOUND, ONE COPY (Dean, 7 Nov 2026, feedback 9 item 11; REAL RECORDINGS 30 Nov 2026).

   "Only the LAST 10 SECONDS". Dean, 30 Nov 2026 (main INBOX 978): the code-made countdowns (Pulse, Clock, Drums, Web
   Audio beeps) are not real sounds. The countdown is now a REAL RECORDING, one of the six licensed Pixabay recordings
   Dean shortlisted on 9 Nov (credits: /app/sounds/LICENSES.txt). Nothing here is made up from oscillators.

   THE SETTING: COUNTDOWN_SOUND below, "1" to "6". It is the one word to change when Dean picks; nothing else moves
   (no Worker, no database, no console change: every TV reads it from this file, which it already loads).

   How a recording is played (TV only, app/trivia/screen.html):
     preload(ctx[, name])  fetch and decode the chosen file once, when the countdown is on and a question starts, so it
                           is ready before the last 10 seconds (no delay). Decoded once per page, kept for the night.
     due(remMs[, name])    true when the recording should start now: inside the last 10 seconds, at the point that puts
                           the recording's HIT on 0 (the moment the clock runs out).
     begin(ctx, remMs[, name])  start it, already in step with the clock (a TV that is late joins mid-recording). Returns
                           false while the file is not decoded yet, so the TV simply asks again on its next look.
     stop(ctx)             a short fade and stop: the question ended early (everyone answered, the host revealed or
                           skipped, End game, time added, the switch turned off).
     end(ctx[, name])      at 0 (buzz is the same function, the name the TV has always called). A recording with its own
                           hit plays nothing more. One with no hit of its own (1, the clock) is followed by the time's-up
                           recording venueplay already ships (/app/sounds/times-up.mp3, the Mixkit service bell
                           Dean picked on 12 Nov, the "timesup" Game sound).
     play(ctx, fn, say)    run fn(ctx) when the browser allows sound; say("on") or say("off"), as /app/vp-buzzer.js.
     log                   the last 40 things asked for ({k:"start"|"stop"|"end", sound, offset, at}), so a test can read it.

   Played only by the TV, only while a question's clock is really running, never on the phones, never in a demo. It never
   throws and never draws anything. ES5, no dependencies (tools/old-tv-syntax.test.py holds the TV's scripts to it). */
(function (w) {
  "use strict";
  var WINDOW = 10;              // the last 10 seconds: nothing ever starts before this
  var COUNTDOWN_SOUND = "1";    // DEAN'S PICK: "1" to "6" (default 1, the clock ticking, until he picks: main INBOX 978)
  var LEVEL = 0.8;              // a moderate fixed level for a pub (never full scale)
  var FADE = 0.15;              // seconds: the fade on an early stop, so it never clicks
  var TAIL = 0.3;               // seconds: the files are frame cuts with no fade of their own, so every play fades out over
                                // its last 0.3 s and a tail cut while still sounding never clicks (review 30 Nov 2026, S3)
  var END_FILE = "/app/sounds/times-up.mp3";
  /* THE SIX (reports/trivia-sound-dp-9nov/real-sounds/SOURCES.md; cut on MP3 frame boundaries from the Pixabay originals
     at the same in/out points, no re-encode). hit: the second INSIDE the recording that lands on 0, read from its
     waveform (a sudden jump in level); the recording starts hit seconds before time is up (never more than 10).
     own: true when that hit is the end sound itself; false (1) when the recording has no hit, so the time's-up recording
     follows it at 0. */
  var SOUNDS = {
    "1": { file: "/app/sounds/countdown-1-clock-ticking.mp3",      name: "Clock ticking",          hit: 8.0,  own: false },   // ticks every 1.0 s (0.04 to 7.04 s in): starting 8 s before time up puts them on 8 down to 1, the bell on 0 (review 30 Nov 2026, S2)
    "2": { file: "/app/sounds/countdown-2-time-pressure-bed.mp3",  name: "Time pressure bed",      hit: 10.1, own: true },
    "3": { file: "/app/sounds/countdown-3-tension-bed-stinger.mp3", name: "Tension bed",           hit: 10.2, own: true },
    "4": { file: "/app/sounds/countdown-4-drumroll-into-crash.mp3", name: "Drum roll and crash",   hit: 10.0, own: true },
    "5": { file: "/app/sounds/countdown-5-drumroll-hit.mp3",       name: "Drum roll, short",       hit: 4.1,  own: true },
    "6": { file: "/app/sounds/countdown-6-dramatic-riser.mp3",     name: "Dramatic riser",         hit: 7.0,  own: true }
  };
  var log = [], bufs = {}, cur = null;
  function note(k, s, offset) { log.push({ k: k, sound: s, offset: offset || 0, at: Date.now() }); if (log.length > 40) log.shift(); }
  function pick(name) { name = String(name == null ? "" : name); return Object.prototype.hasOwnProperty.call(SOUNDS, name) ? name : COUNTDOWN_SOUND; }
  function startAt(name) { return Math.min(WINDOW, SOUNDS[pick(name)].hit); }
  function due(remMs, name) { return remMs > 0 && remMs <= startAt(name) * 1000; }
  /* Fetch and decode one file, once. XMLHttpRequest (old TV browsers have no fetch); decodeAudioData in its callback
     form (old Safari and some TV browsers return no promise). A failure is kept, so a TV never asks a hundred times. */
  function load(ctx, file) {
    var b = bufs[file];
    if (b) return b;
    b = bufs[file] = { state: "loading", buf: null };
    try {
      if (!ctx || !w.XMLHttpRequest) { b.state = "failed"; return b; }
      var x = new w.XMLHttpRequest();
      x.open("GET", file, true);
      x.responseType = "arraybuffer";
      x.onload = function () {
        if (x.status && x.status !== 200 && x.status !== 304) { b.state = "failed"; return; }
        try {
          var ok = function (d) { b.buf = d; b.state = d ? "ready" : "failed"; }, bad = function () { b.state = "failed"; };
          var p = ctx.decodeAudioData(x.response, ok, bad);
          if (p && p.then) p.then(ok, bad);
        } catch (e) { b.state = "failed"; }
      };
      x.onerror = function () { b.state = "failed"; };
      x.send();
    } catch (e) { b.state = "failed"; }
    return b;
  }
  function preload(ctx, name) {
    var s = SOUNDS[pick(name)];
    load(ctx, s.file);
    if (!s.own) load(ctx, END_FILE);
    return s.file;
  }
  function ready(name) { var b = bufs[SOUNDS[pick(name)].file]; return !!(b && b.state === "ready"); }
  function playBuf(ctx, buf, offset) {
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf;
    g.gain.value = LEVEL;
    try {
      var t0 = ctx.currentTime || 0, left = (buf.duration || 0) - (offset || 0), f = Math.min(TAIL, left / 2);
      if (f > 0) { g.gain.setValueAtTime(LEVEL, t0 + left - f); g.gain.linearRampToValueAtTime(0, t0 + left); }
    } catch (e) {}
    src.connect(g); g.connect(ctx.destination);
    src.start(0, offset);
    return { src: src, g: g };
  }
  function stop(ctx) {
    if (!cur) return false;
    var c = cur; cur = null;
    try {
      var t = (ctx && ctx.currentTime) || 0;
      try { c.g.gain.cancelScheduledValues(t); } catch (e3) {}   // drop the planned end fade, then fade out now
      c.g.gain.setValueAtTime(c.g.gain.value, t);
      c.g.gain.linearRampToValueAtTime(0, t + FADE);
      c.src.stop(t + FADE + 0.02);
    } catch (e) { try { c.src.stop(); } catch (e2) {} }
    note("stop", c.sound, 0);
    return true;
  }
  function begin(ctx, remMs, name) {
    var key = pick(name), s = SOUNDS[key], b = bufs[s.file];
    if (!ctx || !b || b.state !== "ready" || !(remMs > 0)) return false;
    var offset = Math.max(0, s.hit - remMs / 1000);
    if (offset >= b.buf.duration) return false;
    stop(ctx);
    try { var c = cur = playBuf(ctx, b.buf, offset); c.sound = key; c.src.onended = function () { if (cur === c) cur = null; }; } catch (e) { cur = null; return false; }
    note("start", key, offset);
    return true;
  }
  function end(ctx, name) {
    var key = pick(name), s = SOUNDS[key];
    note("end", key, 0);
    if (s.own || !ctx) return;
    var b = bufs[END_FILE];
    if (b && b.state === "ready") { try { playBuf(ctx, b.buf, 0); } catch (e) {} }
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
  w.VPCountdown = { WINDOW: WINDOW, COUNTDOWN_SOUND: COUNTDOWN_SOUND, SOUNDS: SOUNDS, END_FILE: END_FILE, pick: pick, startAt: startAt,
                    due: due, preload: preload, ready: ready, begin: begin, stop: stop, end: end, buzz: end, play: play, log: log,
                    playing: function () { return !!cur; } };
})(window);
