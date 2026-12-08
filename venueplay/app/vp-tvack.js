/* vp-tvack.js: THE TV'S "GOT IT", AND THE ONE CONNECTION LINE A HOST NEEDS (Jobs row 277; Dean, 7 Nov 2026).

   Dean's rule: the TV never shows connected or disconnected. The TV answers each host step with a
   tiny "got it"; if the host's iPad gets no answer in a few seconds (WAIT_MS, below), the console says
       "No TV has answered. Check the TV is switched on and showing venueplay."
   (the same words /app/vp-tvclaim.js already uses for the same fault)
   and the next "got it" takes it down. No regular polling: only while a game runs, over the live
   channel the game already uses, never the Sydney database.

   HOW IT WORKS
     - every host STEP that goes to the TV (a question, a reveal, a song, a ball, a draw) carries a
       small step number (stamp). Housekeeping (host_here, players, session, the 30 s heartbeat) is
       never a step, so nothing new is sent while nobody is pressing anything;
     - the TV already answers host messages with tv_here on that same channel; a new TV puts the
       step number on that answer as got (tvGot in tv.html and the four game screens) and marks
       every tv_here it sends with ack:1 ("I am a TV that answers steps");
     - this file keeps ONE timer per step (WAIT_MS), started only when the step really left this
       console (sent) while the console's OWN link is up. A got for that step or any later one
       cancels it. A miss puts the line up; any answer from a new TV takes it down.

   THE HOST'S OWN WI-FI IS NOT THE TV (review 30 Nov 2026, MUST 1). A step the room only QUEUED
   (socket not open) starts no timer; when a timer runs out the console's own link is looked at
   first (o.link: navigator.onLine, the page's subscribed flag, the room socket or the Supabase
   channel), and the room socket is asked for one pong (o.link.confirm, one "ping" for that miss,
   never a regular one). Link down, or no pong: nothing is shown. The console's own "lost the
   connection" handling owns that case, and this line, if it was up, comes down so that message
   can be read.

   NEVER WRITES OVER ANOTHER MESSAGE (review 30 Nov 2026, MUST 2). bar() below: if the console's
   shared red bar already carries another message (a trivia refusal waiting for its X, a claim that
   was not saved, "The TV has no sound yet", "Lost the connection"), the line waits and looks again
   every WAIT_MS while the TV is still silent. Another message that arrives on top of ours simply
   replaces it (with its own sticky or keyed state untouched), and our hide never clears it. The
   same rule as games-G2's lostBarBusy, judged here by the bar's own words, so both live together.
   AFTER THE HOST TAPS X (review 277-fix, 30 Nov 2026): the line stays down until the NEXT missed
   step (a fresh step goes out and gets no answer). It used to come back on every WAIT_MS look and
   pull the console to the top each time, all night, for a host carrying on with a broken TV. The
   WAIT_MS look is kept ONLY for waiting behind another message: a line that could not go up, or
   one that another message replaced; when that message goes, ours returns once, WITHOUT a scroll.
   Only the first show for a missed step may scroll the console (SCROLL_ON_SHOW, Dean to decide).

   OLD AND NEW TOGETHER (a TV page from before this change is still open, or the pages roll back)
     - the timers are armed only by a tv_here that carries got, which only a new TV sends;
     - a tv_here WITHOUT ack:1 is an old TV page: this console disarms, forgets, takes the line
       down and goes back to today's behaviour (quiet). So an old TV is never called "not
       responding" just because it does not know how to say got it;
     - "a TV that answers steps has answered here" is remembered for THIS TAB per screen code
       (sessionStorage, and never longer than KEEP_MS after the last got), so a console reloaded in
       the middle of a night still warns about a TV that died, an old TV's first word clears it
       again, and next week's musical bingo night with no screen is not told about last week's TV.
   A console that has never heard a new TV (a musical bingo night with no screen, a demo, a venue
   still setting up) never shows the line.

   One copy, for the trivia, musical bingo, raffle, members draw, bingo and purchase raffle
   consoles. tools/test-tv-ack.js runs it. ES5, no dependencies. */
(function (root) {
  "use strict";
  /* ONE wording for this fault, the one /app/vp-tvclaim.js already shows (tools/test-tv-ack.js keeps
     them the same). Dean's sheet words are the other choice: MSG_DEAN, swapped in by one line. */
  var MSG = "No TV has answered. Check the TV is switched on and showing venueplay.";
  var MSG_DEAN = "TV isn't responding: check it's on and showing venueplay";
  /* How long a step waits for its got. ONE constant. The review advised 8 s (a TV can hold a message
     2 s fetching a signing key; a Kogan was measured "five calls behind" under phone load; games-G2b
     waits 8 s for its own drop bar). Dean's sheet says about 5 s: his call. */
  var WAIT_MS = 8000;
  var CONFIRM_MS = 3000;                 // how long the room socket has to answer its one ping
  var KEEP_MS = 12 * 60 * 60 * 1000;     // "a new TV answered here" lasts one night at most
  /* Does the line scroll the console to the top when it appears? The consoles' red bar always has
     (their hostError). Dean has not decided (row 277 question 3): true keeps that for the FIRST show
     for a missed step only; false never scrolls. A return after another message, never. */
  var SCROLL_ON_SHOW = true;

  function safeStore() {
    try { return root.sessionStorage || null; } catch (e) { return null; }
  }
  function nowMs() { return Date.now(); }

  /* o.steps    { type: 1 } the message types that are host steps for this console (each one must
                be a type the screen answers, or a working TV would be called silent)
     o.key      the screen code this console talks to
     o.link     { up: fn, confirm: fn(cb) } the console's OWN link (VPTvAck.link below)
     o.bar      where the line goes (VPTvAck.bar below): show(msg) false when the place is busy
     o.show     function (msg) the TV has gone silent (the header marks it tv-silent); called once per silence
     o.hide     function (msg) the TV answered again
     o.ms, o.store, o.setTimeout, o.clearTimeout, o.now   for the suites */
  function make(o) {
    o = o || {};
    var steps = o.steps || {};
    var ms = o.ms || WAIT_MS;
    var store = (o.store === undefined) ? safeStore() : o.store;
    var setT = o.setTimeout || function (f, t) { return root.setTimeout(f, t); };
    var clrT = o.clearTimeout || function (id) { root.clearTimeout(id); };
    var clock = o.now || nowMs;
    var timers = {}, n = 0, shown = false, silent = false, tickT = null, armedAt = 0, key = "", savedAt = 0;
    var xed = false;     // the host tapped X on our line: down until the next missed step
    var fresh = false;   // a missed step whose line has not been on screen yet (its first show may scroll)
    var held = false;    // waiting behind another message (it refused ours, or replaced it)

    function storeKey() { return "vpTvAck:" + key; }
    function armed() { return !!armedAt && (clock() - armedAt) < KEEP_MS; }
    function remember(on) {
      try {
        if (!store || !key) return;
        if (on) { store.setItem(storeKey(), String(armedAt)); savedAt = armedAt; }
        else if (store.removeItem) store.removeItem(storeKey());
      } catch (e) {}
    }
    function setKey(k) {
      key = String(k || "");
      armedAt = 0; savedAt = 0;
      try {
        var v = (store && key) ? store.getItem(storeKey()) : null;
        var at = v ? +v : 0, t = clock();
        if (at > 0 && at <= t + 60000 && (t - at) < KEEP_MS) armedAt = at;
        else if (v && store.removeItem) store.removeItem(storeKey());   // last night's: forgotten
      } catch (e) { armedAt = 0; }
    }
    setKey(o.key);

    function linkUp() {
      if (!o.link || typeof o.link.up !== "function") return true;
      try { return o.link.up() !== false; } catch (e) { return false; }   // cannot tell: say nothing
    }
    function cancelAll() { for (var s in timers) { if (timers.hasOwnProperty(s)) { clrT(timers[s]); delete timers[s]; } } }
    function stopTick() { if (tickT !== null) { clrT(tickT); tickT = null; } }
    function isUp() {
      if (!o.bar || typeof o.bar.isUp !== "function") return shown;
      try { return !!o.bar.isUp(); } catch (e) { return false; }
    }
    function barSays(what) {
      if (!o.bar || typeof o.bar[what] !== "function") return false;
      try { return !!o.bar[what](); } catch (e) { return false; }
    }
    /* Put the line where this console shows problems, unless the place carries something else. */
    function put() {
      if (!linkUp()) { down(); return; }          // the console's own drop: its own message owns the bar
      if (shown && !isUp()) {
        shown = false;
        if (barSays("busy")) held = true;         // another message is on top of ours: wait for it to go
        else if (!held && barSays("xed")) {       // the bar is down with OUR words in it: the host tapped X
          xed = true; stopTick(); return;
        } else held = true;                       // another message replaced ours and has gone: back, once
      }
      if (shown || xed) return;
      var ok = true;
      if (o.bar) { try { ok = o.bar.show(MSG, SCROLL_ON_SHOW && fresh) !== false; } catch (e) { ok = false; } }
      shown = ok;
      if (ok) { fresh = false; held = false; } else held = true;
    }
    function down() {
      if (!shown) return;
      shown = false;
      try { if (o.bar) o.bar.hide(MSG); } catch (e) {}
    }
    /* While the TV is silent: look again every WAIT_MS (a local timer, nothing is sent). It only ever
       puts the line back when it is waiting behind another message (or the console's own link came
       back); after the host's X it stops until the next missed step. */
    function tick() {
      stopTick();
      tickT = setT(function () { tickT = null; if (!silent || !armed() || xed) return; put(); if (!xed) tick(); }, ms);
    }
    /* A step went out and no TV answered it: a fresh miss, even after an X. */
    function miss() {
      if (!silent) { silent = true; try { if (o.show) o.show(MSG); } catch (e) {} }
      if (!shown && !held) fresh = true;          // not when ours is up, or waiting behind another message
      xed = false;
      put(); if (!xed) tick();
    }
    /* A new TV has spoken: whatever it said, it is on and showing venueplay. */
    function quiet() {
      stopTick();
      xed = false; held = false; fresh = false;
      var was = silent; silent = false;
      down();
      if (was) { try { if (o.hide) o.hide(MSG); } catch (e) {} }
    }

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
    /* The payload has just really gone out on the TV's channel: start its timer. Call it only when
       the send did not just queue it; a console whose own link is down starts none either way. */
    function sent(p) {
      if (!armed() || !p || typeof p.step !== "number" || timers[p.step]) return;
      if (!linkUp()) return;
      var s = p.step;
      timers[s] = setT(function () {
        delete timers[s];
        if (!armed() || !linkUp()) return;        // dropped mid-wait: not the TV's fault
        var c = o.link && typeof o.link.confirm === "function" ? o.link.confirm : null;
        if (!c) { miss(); return; }
        var t0 = gen;
        try {
          c(function (ok) { if (ok && t0 === gen && armed() && linkUp()) miss(); });
        } catch (e) {}
      }, ms);
    }
    var gen = 0;   // bumped by every TV answer, so a ping that comes back after one shows nothing
    /* Anything the console hears from the screen channel. True when it was a TV. */
    function heard(m) {
      if (!m || m.t !== "tv_here") return false;
      gen++;
      if (m.ack !== 1) {
        /* An old TV page: it never says got, so asking it to is not fair. Back to today's quiet. */
        if (armedAt) { armedAt = 0; remember(false); }
        cancelAll(); quiet();
        return true;
      }
      var got = (typeof m.got === "number" && m.got > 0 && m.got === Math.floor(m.got)) ? m.got : 0;
      if (got) {
        var t = clock();
        if (!armed()) { armedAt = t; remember(true); }
        else { armedAt = t; if (t - savedAt > 60000) remember(true); }   // a night that runs on is still tonight
        for (var s in timers) { if (timers.hasOwnProperty(s) && +s <= got) { clrT(timers[s]); delete timers[s]; } }
      } else if (m.hello) {
        /* A TV that has just (re)loaded: it is back, and this console replays the night to it,
           as new steps with new timers. */
        cancelAll();
      }
      quiet();   // any word from a new TV takes the line down (a reply lost while the iPad was locked)
      return true;
    }
    return {
      stamp: stamp, sent: sent, heard: heard, MSG: MSG,
      /* a new screen code (the console paired with another TV): forget the old one's timers */
      pair: function (k) { cancelAll(); quiet(); setKey(k); },
      /* the page is being left: no line for a TV that simply stopped hearing a closed console */
      stop: function () { cancelAll(); stopTick(); },
      armed: armed,
      showing: function () { return shown && isUp(); },
      silent: function () { return silent; },
      pending: function () { var c = 0; for (var s in timers) { if (timers.hasOwnProperty(s)) c++; } return c; }
    };
  }

  /* THE CONSOLE'S OWN LINK, as well as a page can tell without asking anyone. getCh: the channel the
     console sends to the TV on (a vp-room shim, a vp-room connection, a VPChannel.keep handle or a
     Supabase channel); isSub: the page's own "subscribed" flag. */
  function link(getCh, isSub) {
    function cur() {
      var c = null;
      try { c = getCh ? getCh() : null; } catch (e) { c = null; }
      try { if (c && typeof c.current === "function" && !c.vpRoom) c = c.current(); } catch (e) { c = null; }   // VPChannel.keep
      return c;
    }
    return {
      up: function () {
        try { if (root.navigator && root.navigator.onLine === false) return false; } catch (e) {}
        try { if (isSub && !isSub()) return false; } catch (e) { return false; }
        var c = cur();
        if (!c) return false;
        try {
          if (typeof c.linked === "function") return c.linked() !== false;          // vp-room
          if (typeof c.state === "string" && c.state !== "joined") return false;    // a Supabase channel
          if (c.socket && typeof c.socket.isConnected === "function" && !c.socket.isConnected()) return false;
        } catch (e) { return false; }
        return true;
      },
      /* One ping to the room, for one miss. A road that cannot be asked says yes (what it can tell, up did). */
      confirm: function (cb) {
        var c = cur();
        if (c && typeof c.confirm === "function") { try { c.confirm(CONFIRM_MS, cb); return; } catch (e) {} }
        cb(true);
      }
    };
  }

  /* WHERE THE LINE GOES, AND NEVER OVER ANOTHER MESSAGE.
     o.bar, o.text   element ids (or functions returning the elements): the bar and its words
     o.on(bar)       is the bar showing (default: class "show")
     o.write(msg)    put msg up the console's own way (its hostError)
     o.clear()       take the bar down the console's own way
     o.free          words that are not a message (the purchase raffle's "The TV shows the draw when you press Draw.")
     o.win           the window whose scrollTo the console's hostError calls (default this one):
                     show(msg, false) writes the line without that scroll */
  function bar(o) {
    o = o || {};
    function get(x) {
      try { return typeof x === "function" ? x() : (root.document ? root.document.getElementById(x) : null); } catch (e) { return null; }
    }
    function on(b) {
      if (!b) return false;
      try { return o.on ? !!o.on(b) : !!(b.classList && b.classList.contains("show")); } catch (e) { return false; }
    }
    function words() { var t = get(o.text); return t ? String(t.textContent || "") : ""; }
    function free(w) { if (!w) return true; var f = o.free || []; for (var i = 0; i < f.length; i++) if (f[i] === w) return true; return false; }
    function busyFor(msg) { var w = words(); return on(get(o.bar)) && w !== msg && !free(w); }
    /* the console's own write, with its scroll to the top switched off for this one call */
    function still(fn) {
      var w = o.win || root, had, s;
      try { had = Object.prototype.hasOwnProperty.call(w, "scrollTo"); s = w.scrollTo; w.scrollTo = function () {}; } catch (e) { fn(); return; }
      try { fn(); } finally {
        try { if (had) w.scrollTo = s; else { delete w.scrollTo; if (w.scrollTo !== s) w.scrollTo = s; } } catch (e) {}
      }
    }
    return {
      show: function (msg, scroll) { if (busyFor(msg)) return false; if (scroll === false) still(function () { o.write(msg); }); else o.write(msg); return true; },
      isUp: function () { return on(get(o.bar)) && words() === MSG; },
      hide: function (msg) { if (on(get(o.bar)) && words() === msg) o.clear(); },
      busy: function () { return busyFor(MSG); },
      /* the bar is down and still holds OUR words (the consoles' X hides the bar, words kept), or none: the X */
      xed: function () { var w = words(); return !on(get(o.bar)) && (w === MSG || w === ""); }
    };
  }

  /* The stand-in a console uses when this file did not load: today's behaviour, exactly. */
  var NONE = { stamp: function (x) { return x; }, sent: function () {}, heard: function () { return false; },
               pair: function () {}, stop: function () {}, armed: function () { return false; },
               showing: function () { return false; }, silent: function () { return false; }, pending: function () { return 0; }, MSG: MSG };

  root.VPTvAck = { make: make, link: link, bar: bar, MSG: MSG, MSG_DEAN: MSG_DEAN, WAIT_MS: WAIT_MS, CONFIRM_MS: CONFIRM_MS, KEEP_MS: KEEP_MS, SCROLL_ON_SHOW: SCROLL_ON_SHOW, NONE: NONE };
})(typeof window !== "undefined" ? window : this);
