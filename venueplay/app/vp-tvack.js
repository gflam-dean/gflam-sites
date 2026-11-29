/* vp-tvack.js: THE TV'S "GOT IT", AND THE ONE CONNECTION LINE A HOST NEEDS (Jobs row 277; Dean, 7 Nov 2026).

   Dean's rule: the TV never shows connected or disconnected. The TV answers each host step with a
   tiny "got it"; if the host's iPad gets no answer in about 5 seconds, the console says
       "The TV isn't responding. Check it is on and showing the venueplay screen."
   and the next "got it" takes it down. No regular polling: only while a game runs, over the live
   channel the game already uses, never the Sydney database.

   HOW IT WORKS
     - every host STEP that goes to the TV (a question, a reveal, a song, a ball, a draw) carries a
       small step number (stamp). Housekeeping (host_here, players, session, the 30 s heartbeat) is
       never a step, so nothing new is sent while nobody is pressing anything;
     - the TV already answers host messages with tv_here on that same channel; a new TV puts the
       step number on that answer as got (tvGot in tv.html and the four game screens) and marks
       every tv_here it sends with ack:1 ("I am a TV that answers steps");
     - this file keeps ONE 5 second timer per step, started when the step really leaves this
       console (sent), so a console whose own link is down is not blamed on the TV. A got for that
       step or any later one cancels it. A miss puts the line up; the next got (or a TV saying
       hello after a reload) takes it down.

   OLD AND NEW TOGETHER (a TV page from before this change is still open, or the pages roll back)
     - the timers are armed only by a tv_here that carries got, which only a new TV sends;
     - a tv_here WITHOUT ack:1 is an old TV page: this console disarms, forgets, takes the line
       down and goes back to today's behaviour (quiet). So an old TV is never called "not
       responding" just because it does not know how to say got it;
     - "a TV that answers steps has answered here" is remembered on this device per screen code
       (localStorage), so a console reloaded in the middle of a night still warns about a TV that
       died, and an old TV's first word clears it again.
   A console that has never heard a new TV (a musical bingo night with no screen, a demo, a venue
   still setting up) never shows the line.

   One copy, for the trivia, musical bingo, raffle, members draw, bingo and purchase raffle
   consoles. tools/test-tv-ack.js runs it. ES5, no dependencies. */
(function (root) {
  "use strict";
  var MSG = "The TV isn't responding. Check it is on and showing the venueplay screen.";
  var WAIT_MS = 5000;

  function safeStore() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  /* o.steps    { type: 1 } the message types that are host steps for this console (each one must
                be a type the screen answers, or a working TV would be called silent)
     o.key      the screen code this console talks to
     o.show     function (msg) put the line up
     o.hide     function (msg) take OUR line down (and only ours)
     o.ms, o.store, o.setTimeout, o.clearTimeout   for the suites */
  function make(o) {
    o = o || {};
    var steps = o.steps || {};
    var ms = o.ms || WAIT_MS;
    var store = (o.store === undefined) ? safeStore() : o.store;
    var setT = o.setTimeout || function (f, t) { return root.setTimeout(f, t); };
    var clrT = o.clearTimeout || function (id) { root.clearTimeout(id); };
    var timers = {}, n = 0, shown = false, armed = false, key = "";

    function storeKey() { return "vpTvAck:" + key; }
    function remember(on) {
      try {
        if (!store || !key) return;
        if (on) store.setItem(storeKey(), "1");
        else if (store.removeItem) store.removeItem(storeKey());
      } catch (e) {}
    }
    function setKey(k) {
      key = String(k || "");
      armed = false;
      try { armed = !!(store && key && store.getItem(storeKey())); } catch (e) { armed = false; }
    }
    setKey(o.key);

    function cancelAll() { for (var s in timers) { if (timers.hasOwnProperty(s)) { clrT(timers[s]); delete timers[s]; } } }
    function up() { if (shown) return; shown = true; try { if (o.show) o.show(MSG); } catch (e) {} }
    function down() { if (!shown) return; shown = false; try { if (o.hide) o.hide(MSG); } catch (e) {} }

    /* A copy with the step number on it, for a step type; anything else goes out untouched.
       Stamped even before a TV has answered: that is how a new TV gets the chance to say got. */
    function stamp(obj) {
      if (!obj || typeof obj !== "object" || !steps.hasOwnProperty(obj.t)) return obj;
      var c = {};
      for (var k in obj) { if (Object.prototype.hasOwnProperty.call(obj, k)) c[k] = obj[k]; }
      n = (n >= 999999999) ? 1 : n + 1;
      c.step = n;
      return c;
    }
    /* The payload has just gone out on the TV's channel: start its timer. */
    function sent(p) {
      if (!armed || !p || typeof p.step !== "number" || timers[p.step]) return;
      var s = p.step;
      timers[s] = setT(function () { delete timers[s]; up(); }, ms);
    }
    /* Anything the console hears from the screen channel. True when it was a TV. */
    function heard(m) {
      if (!m || m.t !== "tv_here") return false;
      if (m.ack !== 1) {
        /* An old TV page: it never says got, so asking it to is not fair. Back to today's quiet. */
        if (armed) { armed = false; remember(false); }
        cancelAll(); down();
        return true;
      }
      var got = (typeof m.got === "number" && m.got > 0 && m.got === Math.floor(m.got)) ? m.got : 0;
      if (got) {
        if (!armed) { armed = true; remember(true); }
        for (var s in timers) { if (timers.hasOwnProperty(s) && +s <= got) { clrT(timers[s]); delete timers[s]; } }
        down();
      } else if (m.hello) {
        /* A TV that has just (re)loaded: it is back, and this console replays the night to it,
           as new steps with new timers. */
        cancelAll(); down();
      }
      return true;
    }
    return {
      stamp: stamp, sent: sent, heard: heard, MSG: MSG,
      /* a new screen code (the console paired with another TV): forget the old one's timers */
      pair: function (k) { cancelAll(); down(); setKey(k); },
      /* the page is being left: no line for a TV that simply stopped hearing a closed console */
      stop: function () { cancelAll(); },
      armed: function () { return armed; },
      showing: function () { return shown; },
      pending: function () { var c = 0; for (var s in timers) { if (timers.hasOwnProperty(s)) c++; } return c; }
    };
  }

  /* The stand-in a console uses when this file did not load: today's behaviour, exactly. */
  var NONE = { stamp: function (x) { return x; }, sent: function () {}, heard: function () { return false; },
               pair: function () {}, stop: function () {}, armed: function () { return false; },
               showing: function () { return false; }, pending: function () { return 0; }, MSG: MSG };

  root.VPTvAck = { make: make, MSG: MSG, WAIT_MS: WAIT_MS, NONE: NONE };
})(typeof window !== "undefined" ? window : this);
