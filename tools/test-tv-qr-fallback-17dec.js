/* THE TV CANNOT SIT ON THE ADS THROUGH AN OPEN LOBBY (Jobs row 799, 17 Dec 2026).

   Deepwater Hotel, 10 Dec 2026, before 5 pm: "TV froze and did not show the QR code; they joined from the
   website instead." The live record: five trivia lobbies opened between 05:57 and 06:57 UTC, each closed after
   about a minute with nobody joined, then a sixth that ran with players who typed the code. tv.html left the
   ads for a game on ONE realtime message (the console's t:"mode"); a deaf channel or a dropped message left the
   wall on the venue's slides, and no realtime-free path ever said a lobby was open.

   This suite lifts the REAL code out of venueplay/tv.html (the live poll, its answer, the hold card's line, the
   load budget, enterEmbed, the watchdog and the retry helpers, and the frame load handler) and runs it on a fake
   clock with a fake /play/live. It holds:
     1. a TV that hears NOTHING over realtime still puts the trivia (or musical bingo) screen up within one poll
        of the lobby opening, and asks /play/live by the venue code;
     2. it does not move for a quiet venue, a bingo night (drawn natively), a suspended venue, a failed answer,
        an HQ ads hold, or while not on the ads;
     3. when the game screen itself sends the wall back to the ads (frame back on /tv), the poll leaves that night
        alone until /play/live stops naming it, then follows the next one;
     4. a slow game screen gets a longer load each try (25, 50, 75, 100 s), and the poll keeps its retries alive
        with the console asleep (the old 30 minute silence cut-off ended them);
     5. the "Starting" card tells the room where to type the code while the screen loads;
     6. the poll is started for a real venue screen, never a demo or a probe, and never fetches off the ads.

   Run from the repo root: jsc tools/test-tv-qr-fallback-17dec.js */
var bad = 0, pass = 0;
function ok(n, c, extra){
  if (c) { pass++; print("  ok   " + n); }
  else { bad++; print("  FAIL " + n + (extra ? "   " + extra : "")); }
}
var html = readFile("venueplay/tv.html");
function grab(name){
  var i = html.indexOf("function " + name + "(");
  if (i < 0) return null;
  var d = 0, started = false;
  for (var j = i; j < html.length; j++) {
    if (html[j] === "{") { d++; started = true; }
    else if (html[j] === "}") { d--; if (started && d === 0) return html.slice(i, j + 1); }
  }
  return null;
}
function line(re){ var m = re.exec(html); return m ? m[0] : null; }
function finish(){
  print("");
  if (bad) { print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error(bad + " failed"); }
  print("ALL " + pass + " CHECKS PASSED");
}

var names = ["enterEmbed", "cancelEmbedWatch", "embedRetryClear", "embedRetryArm", "embedRetryNow", "embedRetryWants",
             "embedLoadBudget", "holdSubFor", "liveGame", "liveSkipSet", "livePollAnswer", "livePoll", "startLivePoll", "bindGameFrame"];
var parts = names.map(grab);
var missing = names.filter(function(n, i){ return !parts[i]; });
ok("the live poll, its answer, the load budget and the hold line are in tv.html", missing.length === 0, "missing: " + missing.join(", "));
var vars = [line(/var EMBED_LOAD_MS=\d+[^;\n]*;/), line(/var EMBED_RETRY_MS=[^;\n]*;/), line(/var LIVE_POLL_MS=[^;\n]*;/),
            line(/var LIVE_GAMES=[^;\n]*;/), line(/var HOLD_SUB=[^;\n]*;/), line(/var CODE_RE=[^;\n]*;/)];
ok("the poll, retry and hold constants are declared", vars.every(function(v){ return !!v; }));

/* where the poll starts: in the real-venue branch, beside connectRealtime (not inside the realtime client wait) */
var iDemo = html.indexOf("  if(!DEMO){\n    connectRealtime();");
var iStart = html.indexOf("startLivePoll();", iDemo);
var iEnd = html.indexOf("\n  }", iDemo);
ok("the poll is started with connectRealtime, for a real screen, before any realtime client exists", iDemo > 0 && iStart > iDemo && iStart < iEnd);
/* the frame's own "to-ads" message: that night is left alone */
var toAds = line(/if\(d && d\.vp === "to-ads"\)\{[^\n]*/) || "";
ok("the game screen's to-ads message marks that night before the ads go up",
   toAds.indexOf("liveSkipSet(embedGame); enterAds();") > 0, toAds.slice(0, 160));
/* the hold card's line has somewhere to go */
ok("the Starting card has a line the code can go on", html.indexOf('<div class="hsub" id="holdSub">') > 0);

if (missing.length || !vars.every(function(v){ return !!v; })) { finish(); }

/* ---- a fake clock, a fake /play/live, and the page's world stubbed around the lifted code ---- */
var W = { now: 0, timers: [], seq: 0, ads: 0, srcSets: 0, fetches: [], answer: null, intervals: [] };
function setTimeout_(f, ms){ var id = ++W.seq; W.timers.push({ id: id, at: W.now + ms, f: f }); return id; }
function clearTimeout_(id){ W.timers = W.timers.filter(function(t){ return t.id !== id; }); }
function setInterval_(f, ms){ var id = ++W.seq; var t = { id: id, at: W.now + ms, f: null, every: ms };
  t.f = function(){ t.at = W.now + ms; W.timers.push(t); f(); }; W.timers.push(t); W.intervals.push(ms); return id; }
function runTo(ms){
  for (;;) {
    var due = W.timers.filter(function(t){ return t.at <= ms; }).sort(function(a, b){ return a.at - b.at; })[0];
    if (!due) break;
    W.now = due.at; W.timers = W.timers.filter(function(t){ return t !== due; }); due.f();
  }
  W.now = ms;
}
/* a promise that settles at once, so the poll's answer lands inside the tick that asked */
function Now(v, err){ this.v = v; this.err = err; }
Now.prototype.then = function(f, r){
  try {
    if (this.err) return r ? new Now(r(this.err)) : this;
    return new Now(f ? f(this.v) : this.v);
  } catch (e) { return new Now(undefined, e); }
};
Now.prototype["catch"] = function(r){ return this.err ? new Now(r(this.err)) : this; };
function fetch_(url){
  W.fetches.push(url);
  var a = W.answer;
  if (a === "down") return new Now(undefined, new Error("offline"));
  return new Now({ ok: a !== null, json: function(){ return a; } });
}
var frame = { _src: "about:blank", style: {}, _load: null, contentWindow: { location: { pathname: "/app/trivia/screen" } },
              getAttribute: function(){ return this._src; }, addEventListener: function(t, f){ if (t === "load") this._load = f; },
              set src(v){ this._src = v; W.srcSets++; }, get src(){ return this._src; } };
var els = {};
var el = function(id){ return els[id] || (els[id] = { textContent: "", style: {}, classList: { add: function(){}, remove: function(){} } }); };
function makePage(cfg){
  var body = "var tvMode='ads', embedGame=null, frameDrop=0, adsHoldUntil=0, VENUE_SLUG=" + JSON.stringify(cfg.slug) + ", VP_DEMO=" + !!cfg.demo + ";\n"
    + "var VP_GAME_API='https://game.venueplay.com.au', CODE='WXKQ3P', joinCode=" + JSON.stringify(cfg.code) + ";\n"
    + vars.join("\n") + "\n" + parts.join("\n") + "\n"
    + "function enterAds(){ tvMode='ads'; cancelEmbedWatch(); frame._src='about:blank'; W.ads++; }\n"
    + "function noteHostAlive(){}\n"
    + "bindGameFrame();\n"
    + "return { enterEmbed: enterEmbed, poll: livePoll, answer: livePollAnswer, start: startLivePoll, budget: embedLoadBudget,\n"
    + "  mode: function(){ return tvMode; }, game: function(){ return embedGame; }, skip: function(){ return liveSkip; },\n"
    + "  retry: function(){ return embedRetry; }, hold: function(ms){ adsHoldUntil=ms; }, setMode: function(m){ tvMode=m; },\n"
    + "  wants: embedRetryWants };";
  var stubs = {
    W: W, frame: frame, setTimeout: setTimeout_, clearTimeout: clearTimeout_, setInterval: setInterval_, fetch: fetch_,
    Date: { now: function(){ return W.now; } },
    stopReveal: function(){}, forgetLastGame: function(){}, stopAds: function(){}, stopCelebrate: function(){},
    cancelHolding: function(){}, hideBingoLayers: function(){}, applyVenueLogo: function(){}, showBingoLayer: function(){},
    gameLabel: function(g){ return g; }, $: el,
    sessionStorage: { setItem: function(){} },
    document: { getElementById: function(id){ return id === "gameFrame" ? frame : el(id); } },
    window: {}, location: { search: cfg.search || "" }
  };
  var keys = Object.keys(stubs);
  return new Function(keys.join(","), body).apply(null, keys.map(function(k){ return stubs[k]; }));
}
function reset(){ W.now = 0; W.timers = []; W.ads = 0; W.srcSets = 0; W.fetches = []; W.answer = null; W.intervals = []; frame._src = "about:blank"; frame._load = null; els = {}; }
var LIVE_TRIVIA = { exists: true, name: "Deepwater Hotel", live: true, join_code: "Q47HXN", format: "trivia", paper_bingo: false, age_gate: false };
var QUIET = { exists: true, name: "Deepwater Hotel", live: false, paper_bingo: false, age_gate: false };

print("Deepwater, 10 Dec: the TV hears nothing over realtime, the host opens a trivia lobby:");
reset();
var T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
T.start();
ok("the poll is set to run every 30 seconds on a real venue screen", W.intervals.length === 1 && W.intervals[0] === 30000, JSON.stringify(W.intervals));
W.answer = QUIET; runTo(60000);
ok("a quiet venue: the slides stay up", T.mode() === "ads" && W.srcSets === 0);
ok("it asks /play/live by the venue code", W.fetches.length === 2 && W.fetches[0] === "https://game.venueplay.com.au/play/live?code=WXKQ3P", W.fetches[0]);
W.answer = LIVE_TRIVIA;            /* the lobby opens at 60 s; not one realtime word reaches this TV */
runTo(90000);
ok("within one poll of the lobby opening the trivia screen is going up", T.mode() === "embed" && T.game() === "trivia", "mode=" + T.mode());
ok("in the frame, for this venue", frame._src === "/app/trivia/screen?venue=deepwater-hotel", frame._src);
ok("and the Starting card says where to type the code while it loads", el("holdSub").textContent === "Go to venueplay.com.au/play and type Q47HXN", el("holdSub").textContent);
frame._load();
var n = W.fetches.length; runTo(240000);
ok("the frame loaded: the trivia screen stays up", T.mode() === "embed");
ok("and off the ads the wall does not ask again (the game screen has its own poll)", W.fetches.length === n, (W.fetches.length - n) + " more");

print("musical bingo, and the nights the poll must not touch:");
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
ok("an open musical bingo lobby puts the musical screen up", T.answer({ exists: true, live: true, format: "musical_bingo" }) === true && T.game() === "musical", T.game());
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
ok("a bingo night (format '') stays with the bingo channel: no frame", T.answer({ exists: true, live: true, format: "" }) === false && T.mode() === "ads");
ok("a suspended venue: no lobby on the wall", T.answer({ exists: true, live: false, suspended: true }) === false && T.mode() === "ads");
ok("an unknown venue: nothing", T.answer({ exists: false, live: false }) === false && T.mode() === "ads");
ok("no answer at all: nothing", T.answer(null) === false && T.mode() === "ads");
W.answer = "down"; T.poll(); T.poll();
ok("the Worker unreachable: nothing moves and the next tick asks again", T.mode() === "ads" && W.fetches.length === 2);
T.hold(W.now + 120000);
ok("HQ holds the ads: an open lobby waits", T.answer(LIVE_TRIVIA) === false && T.mode() === "ads");
runTo(W.now + 121000);
ok("and goes up once the hold is over", T.answer(LIVE_TRIVIA) === true && T.mode() === "embed");
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
T.setMode("bingo"); W.answer = LIVE_TRIVIA; T.poll();
ok("a bingo round on the wall is never asked over or displaced by the poll", W.fetches.length === 0 && T.mode() === "bingo");

print("the game screen sends the wall back to the ads itself:");
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
T.answer(LIVE_TRIVIA); frame._load();
frame.contentWindow.location.pathname = "/tv"; frame._load();   /* the 60 minute lobby limit: the screen goes to /tv */
frame.contentWindow.location.pathname = "/app/trivia/screen";
ok("the ads are up and that night is marked", T.mode() === "ads" && !!T.skip() && T.skip().game === "trivia");
ok("the same open night does not pull the wall straight back", T.answer(LIVE_TRIVIA) === false && T.mode() === "ads");
ok("the night closes: the mark goes", T.answer(QUIET) === false && T.skip() === null);
ok("the next lobby goes up", T.answer(LIVE_TRIVIA) === true && T.mode() === "embed");

print("a slow game screen, the console asleep:");
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
ok("the first try has the old 25 s", T.budget("trivia") === 25000);
T.enterEmbed("trivia"); runTo(25000);
ok("it never loaded: ads at 25 s and a retry armed", T.mode() === "ads" && !!T.retry() && T.retry().tries === 1);
ok("the next try gets 50 s", T.budget("trivia") === 50000);
W.answer = LIVE_TRIVIA;
ok("the poll waits for the retry's own backoff", T.answer(LIVE_TRIVIA) === false && T.mode() === "ads");
runTo(40000);
ok("the retry puts it back at 40 s", T.mode() === "embed");
runTo(89000);
ok("and gives it the longer load: still loading at 89 s", T.mode() === "embed");
runTo(90000);
ok("the ads at 90 s", T.mode() === "ads");
ok("then 75 s, then 100 s, never more", T.budget("trivia") === 75000 && (T.retry().tries = 9, T.budget("trivia") === 100000));
T.retry().tries = 2;
/* forty minutes with no console word at all: before this, the retries stopped at thirty */
var stillTrying = 0, s0 = W.srcSets;
for (var t = 90; t <= 40 * 60; t += 30) { runTo(t * 1000); if (T.mode() === "ads") T.answer(LIVE_TRIVIA); }
ok("with the console asleep the open night keeps the retries going past 30 minutes", !!T.retry() && W.srcSets - s0 >= 5, "tries " + (W.srcSets - s0));
ok("the same retry, not a fresh one at 25 s: the long load is kept", !!T.retry() && T.retry().tries >= 5 && T.budget("trivia") === 100000,
   "tries " + (T.retry() && T.retry().tries));
for (var u = 0; u < 900 && T.mode() !== "embed"; u++) { runTo(W.now + 1000); if (T.mode() === "ads" && u % 30 === 0) T.answer(LIVE_TRIVIA); }
frame._load();
ok("and the first load ends them, the game on the wall", T.retry() === null && T.mode() === "embed");

print("the Starting card's words:");
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
T.enterEmbed("raffle");
ok("a raffle has no join code: the card keeps its own line", el("holdSub").textContent === "Your host is setting things up", el("holdSub").textContent);
reset(); T = makePage({ slug: "deepwater-hotel", code: "" });
T.enterEmbed("trivia");
ok("no code known: the card keeps its own line, never an empty code", el("holdSub").textContent === "Your host is setting things up");

print("where the poll never runs:");
reset(); T = makePage({ slug: "deepwater-hotel", code: "VENUE2", demo: true, search: "?demo=1" }); T.start();
ok("a demo wall has no night to ask about", W.intervals.length === 0);
reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN", search: "?venue=deepwater-hotel&probe=1" }); T.start();
ok("a probe (a tool, not a screen) does not ask", W.intervals.length === 0);
reset(); T = makePage({ slug: "", code: "" }); T.start();
ok("a screen with no venue does not ask", W.intervals.length === 0);

finish();
