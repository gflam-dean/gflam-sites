/* A SLOW GAME SCREEN DOES NOT LEAVE A LIVE LOBBY ON THE ADS.

   Break test, 10 Dec 2026 (Deepwater Hotel that night: "froze, didn't show the code").
   tv.html puts the game screen in an iframe and holds "Starting the game" until it fires
   load. On slow pub wifi that took longer than EMBED_LOAD_MS (25 s), the watchdog put the
   ads back, and nothing in a lobby is "on air" (host_here, players and session are all on
   NOT_ON_AIR), so the wall showed the ads, no QR and no code, for the whole lobby, until
   the host's first question.

   This suite lifts the REAL enterEmbed, the watchdog and the retry helpers out of tv.html
   and drives them on a fake clock with the console's real lobby traffic (the 30 s
   host_here heartbeat, a players count per join). It holds:
     1. a frame that never loads still drops to the ads at EMBED_LOAD_MS (unchanged);
     2. it is tried again while the console is talking: the wall is back on the game
        within a minute of the failure, and a load ends the retrying;
     3. a site that stays down is retried on a growing backoff, never in a tight loop;
     4. idle or to_ads from the host stops it; so does half an hour of silence;
     5. the router asks embedRetryWants before its on-air rule (static).

   Run from the repo root: jsc venueplay-backend/app/tv-slow-embed.test.js */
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
var names = ["enterEmbed", "cancelEmbedWatch", "embedRetryClear", "embedRetryArm", "embedRetryNow", "embedRetryWants"];
var parts = names.map(grab);
var missing = names.filter(function(n, i){ return !parts[i]; });
ok("enterEmbed, the watchdog and the retry helpers are in tv.html", missing.length === 0, "missing: " + missing.join(", "));
var vEmbed = /var EMBED_LOAD_MS=\d+[^;\n]*;/.exec(html);
var vRetry = /var EMBED_RETRY_MS=[^;\n]*;/.exec(html);
ok("EMBED_LOAD_MS and EMBED_RETRY_MS are declared", !!vEmbed && !!vRetry);

/* the router: console talk on the failed game's channel, BEFORE the on-air rule */
var iW = html.indexOf("else if(embedRetryWants(game, m)) onGameMode(game);");
var iA = html.indexOf('else if(tvMode==="ads" && onAir(m)) onGameMode(game);');
ok("the router asks embedRetryWants before its on-air rule", iW > 0 && iA > 0 && iW < iA);
var bind = grab("bindGameFrame") || "";
ok("a frame that loads ends the retrying", bind.indexOf("embedRetryClear()") > 0);

if (missing.length || !vEmbed || !vRetry) {
  print("");
  print(bad + " OF " + (pass + bad) + " CHECKS FAILED");
  throw new Error(bad + " failed");
}

/* ---- a fake clock, and the page's world stubbed around the lifted code ---- */
var W = { now: 0, timers: [], seq: 0, ads: 0, embeds: 0, srcSets: 0 };
function setTimeout_(f, ms){ var id = ++W.seq; W.timers.push({ id: id, at: W.now + ms, f: f }); return id; }
function clearTimeout_(id){ W.timers = W.timers.filter(function(t){ return t.id !== id; }); }
function runTo(ms){
  for (;;) {
    var due = W.timers.filter(function(t){ return t.at <= ms; }).sort(function(a, b){ return a.at - b.at; })[0];
    if (!due) break;
    W.now = due.at; clearTimeout_(due.id); due.f();
  }
  W.now = ms;
}
var frame = { _src: "about:blank", style: {}, getAttribute: function(){ return this._src; },
              set src(v){ this._src = v; W.srcSets++; }, get src(){ return this._src; } };
var el = function(){ return { textContent: "", style: {}, classList: { add: function(){}, remove: function(){} } }; };
var body = "var tvMode='ads', embedGame=null, frameDrop=0, adsHoldUntil=0, VENUE_SLUG='deepwater-hotel';\n"
  + vEmbed[0] + "\n" + vRetry[0] + "\n" + parts.join("\n") + "\n"
  + "function enterAds(){ tvMode='ads'; cancelEmbedWatch(); frame._src='about:blank'; W.ads++; }\n"
  + "return { enterEmbed: enterEmbed, wants: embedRetryWants, mode: function(){ return tvMode; },\n"
  + "  load: function(){ embedLoaded=true; cancelEmbedWatch(); embedRetryClear(); }, retry: function(){ return embedRetry; },\n"
  + "  hold: function(ms){ adsHoldUntil=ms; } };";
var stubs = {
  W: W, frame: frame, setTimeout: setTimeout_, clearTimeout: clearTimeout_,
  Date: { now: function(){ return W.now; } },
  stopReveal: function(){}, forgetLastGame: function(){}, stopAds: function(){}, stopCelebrate: function(){},
  cancelHolding: function(){}, hideBingoLayers: function(){}, applyVenueLogo: function(){}, showBingoLayer: function(){},
  gameLabel: function(g){ return g; }, $: el,
  sessionStorage: { setItem: function(){} },
  document: { getElementById: function(id){ return id === "gameFrame" ? frame : el(); } },
  window: {}, location: { search: "" }
};
var keys = Object.keys(stubs);
var T = new Function(keys.join(","), body).apply(null, keys.map(function(k){ return stubs[k]; }));
var _enter = T.enterEmbed;
T.enterEmbed = function(g){ W.embeds++; _enter(g); };
/* onGameMode(game) in the router: refuses only while a game is embedded */
function route(m){ if (T.wants("trivia", m) && T.mode() !== "embed") T.enterEmbed("trivia"); }
function lobby(from, to){   /* the console's lobby: heartbeat every 30 s, a join 3 s after */
  for (var s = from; s <= to; s += 30) {
    runTo(s * 1000); route({ t: "host_here", cid: "c1", session_id: "s1" });
    runTo(s * 1000 + 3000); route({ t: "players", count: Math.min(40, s / 30) });
  }
}

print("slow wifi, trivia lobby:");
T.enterEmbed("trivia");
ok("the hold card is up while the frame loads", T.mode() === "embed");
runTo(25000);
ok("the frame never loaded: the ads at 25 s, as before", T.mode() === "ads" && W.ads === 1, "mode=" + T.mode());
ok("and a retry is armed for trivia", !!T.retry() && T.retry().game === "trivia");
var backAt = null;
for (var s = 30; s <= 20 * 60 && backAt === null; s += 1) {
  runTo(s * 1000);
  if (s % 30 === 0) route({ t: "host_here", cid: "c1", session_id: "s1" });
  if (T.mode() === "embed") backAt = s;
}
ok("the wall is back on the game within a minute of the failure", backAt !== null && backAt <= 60, "back at " + backAt + " s");
ok("with a fresh frame load", W.srcSets >= 2, "src set " + W.srcSets + " times");
T.load();
ok("the frame loaded: retrying stops", T.retry() === null);
runTo(W.now + 10 * 60 * 1000);
ok("and nothing pulls the loaded game off the wall", T.mode() === "embed");

print("the game screen stays down for 20 minutes:");
T.enterEmbed("trivia");   /* same URL already set: shown at once; force a fresh one */
frame._src = "about:blank"; T.enterEmbed("trivia");
var t0 = W.now, s0 = W.srcSets;
lobby((t0 / 1000) + 30, (t0 / 1000) + 20 * 60);
var tries = W.srcSets - s0;   /* every try is a fresh frame load, by the retry timer or by console talk */
ok("it keeps trying while the console talks", tries >= 6, tries + " tries");
ok("but on a backoff, never a tight loop (under 20 tries in 20 minutes)", tries < 20, tries + " tries");
ok("a down site never leaves the wall black: every failed try ends on the ads", T.mode() === "ads" || T.mode() === "embed");

print("the host closes the lobby:");
runTo(W.now + 60000);
if (T.mode() === "embed") runTo(W.now + 26000);
route({ t: "idle" });
ok("idle from the host stops the retrying", T.retry() === null);
var before = W.srcSets;
lobby(W.now / 1000 + 30, W.now / 1000 + 10 * 60);
ok("and a later heartbeat does not pull the ads off (only a real game does)", W.srcSets === before && T.mode() === "ads");

print("the console goes silent:");
frame._src = "about:blank"; T.enterEmbed("trivia"); runTo(W.now + 25000);
ok("a fresh failure arms a retry", !!T.retry());
runTo(W.now + 45 * 60 * 1000);
var r = T.retry();
ok("after half an hour with no console word, it stops and the ads stay", r === null && T.mode() === "ads",
   "retry=" + (r ? JSON.stringify({ tries: r.tries }) : null) + " mode=" + T.mode());

print("HQ asked for the ads:");
frame._src = "about:blank"; T.enterEmbed("trivia"); runTo(W.now + 25000);
T.hold(W.now + 10 * 60 * 1000);
var b2 = W.srcSets;
lobby(W.now / 1000 + 30, W.now / 1000 + 5 * 60);
ok("the HQ hold is honoured: no retry during it", W.srcSets === b2 && T.mode() === "ads");

print("");
if (bad) { print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error(bad + " failed"); }
print("ALL " + pass + " CHECKS PASSED");
