/* THE TV IS RESCUED FOR EVERY ROUND OF THE NIGHT, NOT ONLY THE FIRST (Release 12, full audit 18 Dec 2026, finding S1).

   tv.html's live poll (Deepwater, 10 Dec) rescues a TV whose realtime socket has gone deaf by putting the trivia or
   musical screen up when /play/live names an open lobby. When the game screen itself sends the wall back to the ads
   (round 1's podium hold runs out and the screen goes to /tv) the wall marks that night (liveSkip) so the poll does not
   undo it, and the mark was let go only when /play/live stopped naming the game or after 3 hours. A night is ONE session
   across rounds, so /play/live kept naming trivia and a deaf TV sat on the ads for round 2, round 3 ... with no QR.

   The fix: the Worker stamps every NEW trivia or musical lobby the host opens (vp_sessions.lobby_opened_at, migration 270) and /play/live
   answers it as lobby_at (ms); the TV remembers the stamp it last heard, puts it on its mark, and lets the mark go when
   a NEWER stamp arrives (a new lobby). This suite RUNS the real Worker code (noteLobbyOpened, lobbyOpenedMs, handlePlayLive,
   on the rig and its fake database) and the real tv.html poll code (lifted, on a fake clock). It holds:
     1. the Worker stamps a trivia or musical lobby, keeps the rest of paper, never stamps a bingo lobby, and /play/live hands the stamp over;
     2. round 2's lobby (newer stamp) puts the trivia screen up on a TV that went to the ads after round 1;
     3. the same lobby (same stamp) still does NOT pull the wall back (the 60 minute lobby limit, the host's Back to ads);
     4. a mark made with no stamp known adopts the first one heard, then lets go on the next newer one;
     5. an older or equal stamp, no stamp (old Worker), or a different game's night changes nothing it did not before.

   Run from the repo root: jsc tools/test-tv-rescue-every-round-18dec.js  (python3 tools/jsc_sandbox.py ...) */
load('tools/rig-game-worker.js');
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
ok("the live poll, its answer and the frame code are in tv.html", missing.length === 0, "missing: " + missing.join(", "));
var vars = [line(/var EMBED_LOAD_MS=\d+[^;\n]*;/), line(/var EMBED_RETRY_MS=[^;\n]*;/), line(/var LIVE_POLL_MS=[^;\n]*;/),
            line(/var LIVE_GAMES=[^;\n]*;/), line(/var HOLD_SUB=[^;\n]*;/), line(/var CODE_RE=[^;\n]*;/)];
ok("the poll, retry and hold constants are declared", vars.every(function(v){ return !!v; }));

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

var LIVE = function(at){ return { exists: true, name: "Deepwater Hotel", live: true, join_code: "Q47HXN", format: "trivia", paper_bingo: false, age_gate: false, lobby_at: at }; };
var QUIET = { exists: true, name: "Deepwater Hotel", live: false, paper_bingo: false, age_gate: false };
function toAds(){ frame.contentWindow.location.pathname = "/tv"; frame._load(); frame.contentWindow.location.pathname = "/app/trivia/screen"; }

print("the Worker: a NEW trivia or musical lobby is stamped in its own column, and /play/live hands the stamp to the TV:");
DB.vp_venues = [{ id: VENUE, name: 'Deepwater Hotel', slug: 'deepwater-hotel', au_state: 'QLD', status: 'active' }];
DB.vp_venue_settings = []; DB.vp_games = []; DB.vp_players = [];
var SID = '33333333-3333-4333-8333-333333333333';
venueRowByCode = async function (env, code, select) { var rows = await sbGet(env, 'vp_venues', 'id=eq.' + VENUE + '&select=id,' + select + '&limit=1'); return rows[0] || null; };
async function liveBody(){ var r = await handlePlayLive({ url: 'https://w/play/live?code=X&fresh=1', headers: { get: function(){ return ''; } } }, ENV, json); return r.body; }
async function post(fmt){ BODY = { venue_id: VENUE, format: fmt, road: 'supabase' }; return (await handleCreateSession({}, ENV, json)).body; }
function sess(){ return DB.vp_sessions[0]; }
var LATER = "2026-09-19T09:20:00.000Z";   /* the rig's clock stands at 09:30 */
(async function(){
  DB.vp_sessions = [{ id: SID, venue_id: VENUE, join_code: 'Q47HXN', status: 'lobby', lobby_format: null, plan_cap_at_start: 0, paper: { trivia: { teams: 3 }, musical: { set: 'AB' } }, created_at: '2026-09-19T09:25:00Z' }];
  var b0 = await liveBody();
  ok("/play/live answers lobby_at 0 while nothing is stamped (the column empty or missing)", b0.live === false || b0.lobby_at === 0, JSON.stringify(b0));
  var paperBefore = JSON.stringify(sess().paper);
  var r1 = await post("trivia");
  ok("Open lobby (the route, reused session) stamps lobby_opened_at", r1.reused === true && !!sess().lobby_opened_at, JSON.stringify(sess()));
  ok("and never writes the paper column", JSON.stringify(sess().paper) === paperBefore, JSON.stringify(sess().paper));
  var stamp = sess().lobby_opened_at;
  var b1 = await liveBody();
  ok("/play/live answers the stamp in ms", b1.lobby_at === Date.parse(stamp) && b1.lobby_at > 0 && b1.format === "trivia", JSON.stringify(b1));
  DB.vp_sessions[0].lobby_opened_at = "2026-09-19T09:00:00.000Z"; stamp = sess().lobby_opened_at;
  await post("trivia"); await post("trivia");
  ok("a reload, a print or a paper team in the same lobby (no round yet) does not restamp", sess().lobby_opened_at === stamp, sess().lobby_opened_at);
  DB.vp_games.push({ id: 'g1', session_id: SID, seq: 1, format: 'trivia', status: 'running', started_at: "2026-09-19T09:05:00.000Z" });
  await post("trivia");
  ok("Start round and a console reload while a round runs do not restamp", sess().lobby_opened_at === stamp, sess().lobby_opened_at);
  DB.vp_games[0].status = 'finished'; DB.vp_games[0].ended_at = LATER;
  await post("trivia");
  ok("once the round has ended, the next /session is the next lobby: stamped", sess().lobby_opened_at !== stamp && Date.parse(sess().lobby_opened_at) > Date.parse(LATER), sess().lobby_opened_at);
  var stamp2 = sess().lobby_opened_at;
  await post("trivia"); await post("trivia");
  ok("and then Start round 2's own posts leave it alone", sess().lobby_opened_at === stamp2);
  var musical = JSON.stringify(sess().paper);
  DB.vp_sessions[0].lobby_opened_at = null; DB.vp_games = [];
  await post("bingo");
  ok("a bingo lobby is never stamped", !sess().lobby_opened_at);
  await post("musical");
  ok("a musical lobby is, and paper still untouched", !!sess().lobby_opened_at && JSON.stringify(sess().paper) === musical);
  var realGet = sbGet;
  sbGet = async function (env, table, q) { if (/lobby_opened_at/.test(q)) throw new Error("column vp_sessions.lobby_opened_at does not exist"); return realGet(env, table, q); };
  DB.vp_sessions[0].lobby_opened_at = null;
  var rMissing = await post("trivia"), bMissing = await liveBody();
  sbGet = realGet;
  ok("the column missing (migration 270 not run): the route still answers, nothing is stamped, /play/live answers lobby_at 0", rMissing.reused === true && !sess().lobby_opened_at && bMissing.live === true && bMissing.lobby_at === 0, JSON.stringify(bMissing));
  ok("the route calls it for a new session and a reused one", (readFile("venueplay-backend/worker/venueplay-game.js").match(/await noteLobbyOpened\(env, /g) || []).length === 2);

  print("the TV: round 1 ends, the screen goes back to /tv, the host opens round 2 and the socket is deaf:");
  reset(); var T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  ok("round 1's lobby puts the trivia screen up", T.answer(LIVE(1000)) === true && T.mode() === "embed");
  frame._load(); toAds();
  ok("round 1's podium hold runs out: the ads are up and the night is marked with round 1's lobby", T.mode() === "ads" && !!T.skip() && T.skip().lobby === 1000, JSON.stringify(T.skip()));
  runTo(W.now + 30000);
  ok("the same lobby (same stamp) does NOT pull the wall back", T.answer(LIVE(1000)) === false && T.mode() === "ads");
  runTo(W.now + 30 * 60000);
  ok("not half an hour later either", T.answer(LIVE(1000)) === false && T.mode() === "ads" && !!T.skip());
  ok("round 2's lobby (a newer stamp) lets the mark go and the trivia screen goes up", T.answer(LIVE(2000)) === true && T.mode() === "embed" && T.game() === "trivia" && T.skip() === null, "mode=" + T.mode());
  frame._load(); toAds();
  ok("round 2 ends the same way and marks round 2's lobby", T.mode() === "ads" && T.skip().lobby === 2000, JSON.stringify(T.skip()));
  ok("so round 3 is rescued as well", T.answer(LIVE(3000)) === true && T.mode() === "embed");

  print("the real Worker's answers through a whole round, a TV that sent itself to the ads must NOT come back:");
  DB.vp_sessions = [{ id: SID, venue_id: VENUE, join_code: 'Q47HXN', status: 'lobby', lobby_format: null, plan_cap_at_start: 0, paper: {}, created_at: '2026-09-19T09:25:00Z' }]; DB.vp_games = [];
  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  await post("trivia");
  ok("Open lobby: the poll puts the trivia screen up", T.answer(await liveBody()) === true && T.mode() === "embed");
  frame._load();
  DB.vp_games.push({ id: 'g1', session_id: SID, seq: 1, format: 'trivia', status: 'running', started_at: "2026-09-19T09:05:00.000Z" });
  await post("trivia"); await post("trivia");   /* Start round, a print */
  DB.vp_games[0].status = 'finished'; DB.vp_games[0].ended_at = new Date(NOWMS + 300000).toISOString();
  toAds();
  ok("the podium is over and the screen sent the wall to the ads", T.mode() === "ads" && !!T.skip());
  ok("the Worker's answer for that night does not pull the wall back", T.answer(await liveBody()) === false && T.mode() === "ads");
  NOWMS += 600000;   /* ten minutes on: the host opens round 2's lobby */
  await post("trivia");
  ok("round 2's Open lobby (a round has ended since the stamp) does", T.answer(await liveBody()) === true && T.mode() === "embed");
  frame._load(); NOWMS += 60000; DB.vp_games.push({ id: 'g2', session_id: SID, seq: 2, format: 'trivia', status: 'running', started_at: new Date(NOWMS).toISOString() });
  await post("trivia"); DB.vp_games[1].status = 'finished'; DB.vp_games[1].ended_at = new Date(NOWMS).toISOString(); toAds();
  ok("and Start round 2 does not undo the next podium", T.answer(await liveBody()) === false && T.mode() === "ads");

  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  T.answer(LIVE(1000)); T.answer(LIVE(900)); frame._load(); toAds();
  ok("a stale older answer never lowers the stamp the wall remembers", !!T.skip() && T.skip().lobby === 1000, JSON.stringify(T.skip()));

  print("a mark made with no stamp known, an old Worker, and the nights the poll must still leave alone:");
  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  T.enterEmbed("trivia"); frame._load(); toAds();   /* the console's message put the screen up: the poll never heard a stamp */
  ok("the mark has no stamp yet", !!T.skip() && !T.skip().lobby);
  ok("the first poll adopts the stamp of the lobby it was showing and leaves the wall on the ads", T.answer(LIVE(1000)) === false && T.skip().lobby === 1000 && T.mode() === "ads");
  ok("an older stamp changes nothing", T.answer(LIVE(900)) === false && T.mode() === "ads" && T.skip().lobby === 1000);
  ok("a newer one is the next round", T.answer(LIVE(1500)) === true && T.mode() === "embed");
  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  T.answer(LIVE(0)); frame._load(); toAds();
  ok("an old Worker (no stamp, 0): the mark holds exactly as before", T.answer(LIVE(0)) === false && T.mode() === "ads" && !!T.skip());
  ok("and the answer with no lobby_at field at all is the same", T.answer(QUIET) === false && T.skip() === null && T.answer({ exists: true, live: true, format: "trivia" }) === true);
  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  T.answer(LIVE(1000)); frame._load(); toAds();
  ok("a newer stamp on a different game's night does not free a trivia mark", T.answer({ exists: true, live: true, format: "musical_bingo", lobby_at: 5000 }) === true && T.skip() === null);
  reset(); T = makePage({ slug: "deepwater-hotel", code: "Q47HXN" });
  T.answer(LIVE(1000)); frame._load(); toAds(); T.hold(W.now + 120000);
  ok("a newer lobby under an HQ ads hold still waits for the hold", T.answer(LIVE(2000)) === false && T.mode() === "ads");
  ok("and goes up when the hold is over", (runTo(W.now + 121000), T.answer(LIVE(2000)) === true && T.mode() === "embed"));
  finish();
})().catch(function(e){ print("  FAIL the suite threw: " + e); bad++; try { finish(); } catch (x) {} throw e; });
