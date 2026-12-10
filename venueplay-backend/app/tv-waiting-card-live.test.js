/* AN OPEN NIGHT LIFTS THE "WAITING FOR THE HOST" CARD.

   Break test, 10 Dec 2026 (Deepwater Hotel that night: "froze, didn't show the code").
   A venue TV loads the trivia or musical screen while the night IS live but the host's
   console is asleep: phone locked, tab in the background, or the TV reloaded after a
   release. No host message arrives, so state.hostSeen stays false and the venueplay
   "Waiting for the host" card stays over the join QR and code. The screen's only server
   check, the 30 s lobby poll of /play/live, answered live:true every time and did
   nothing but noteHost(): the card stayed up all night.

   This suite lifts the REAL lobby poll out of both screens and runs it on a fake clock
   against stubbed answers. It holds:
     1. live:true takes the card down (hostSeen, renderLobby) on the FIRST tick, not
        after five minutes of silence;
     2. not live, inside the five minutes: the card stays, the wall is not sent to the ads
        (the host may be opening the lobby this minute);
     3. not live after five minutes of silence: back to the ads, as before;
     4. a screen that has heard its host recently does not ask at all (no extra load).

   Run from the repo root: jsc venueplay-backend/app/tv-waiting-card-live.test.js */
var bad = 0, pass = 0;
function ok(n, c, extra){
  if (c) { pass++; print("  ok   " + n); }
  else { bad++; print("  FAIL " + n + (extra ? "   " + extra : "")); }
}
function thenable(v){ return { then: function(f){ try { return thenable(f(v)); } catch (e) { return { then: function(){ return this; }, catch: function(g){ g(e); } }; } }, catch: function(){} }; }

function rig(file, answer, opts){
  opts = opts || {};
  var src = readFile(file);
  var a = src.indexOf("var LOBBY_MAX_MS=60*60*1000");
  var b = src.indexOf("}, 30000);", a);
  if (a < 0 || b < 0) return null;
  var block = src.slice(a, b + "}, 30000);".length);
  var t = { tick: null, now: 0, navigated: null, fetched: 0, painted: 0 };
  var env = {
    VENUE_SLUG: "deepwater-hotel", VP_GAME_API: "https://game.invalid",
    state: { phase: "lobby", hostSeen: !!opts.hostSeen },
    venueCode: function(){ return "ACDEFG"; },
    renderLobby: function(){ t.painted++; },
    setInterval: function(f){ t.tick = f; },
    Date: { now: function(){ return t.now; } },
    window: { location: { set href(v){ t.navigated = v; } } },
    fetch: function(){ t.fetched++; return thenable({ ok: true, json: function(){ return answer; } }); }
  };
  var names = Object.keys(env);
  try { new Function(names.join(","), block).apply(null, names.map(function(k){ return env[k]; })); }
  catch (e) { print("  (could not run " + file + ": " + e + ")"); return null; }
  t.state = env.state;
  t.at = function(ms){ t.now = ms; if (t.tick) t.tick(); };
  return t;
}

["venueplay/app/trivia/screen.html", "venueplay/app/musical/screen.html"].forEach(function(file){
  var name = file.split("/")[2];
  print(name + ":");
  var r = rig(file, { live: true, session_id: "s1" });
  ok(name + ": the lobby poll is still in the screen", !!r && !!r.tick);
  if (!r || !r.tick) return;
  r.at(30000);
  ok(name + ": live:true on the first tick (30 s) lifts the waiting card", r.state.hostSeen === true && r.painted >= 1,
     "hostSeen=" + r.state.hostSeen + " repaints=" + r.painted + " fetches=" + r.fetched);
  for (var s = 60; s <= 30 * 60; s += 30) r.at(s * 1000);
  ok(name + ": and half an hour of live answers never sends the wall to the ads", r.navigated === null, r.navigated);

  var q = rig(file, { live: false });
  q.at(30000); q.at(60000); q.at(120000);
  ok(name + ": not live inside five minutes: the card stays, the wall stays", q.navigated === null && q.state.hostSeen === false,
     "navigated=" + q.navigated + " hostSeen=" + q.state.hostSeen);
  for (var s2 = 150; s2 <= 330; s2 += 30) q.at(s2 * 1000);
  ok(name + ": not live after five minutes of silence: back to the ads", /\/tv\?venue=deepwater-hotel/.test(String(q.navigated)), q.navigated);

  var h = rig(file, { live: true }, { hostSeen: true });
  h.at(30000); h.at(60000);
  ok(name + ": a screen that heard its host recently does not ask", h.fetched === 0, "fetches=" + h.fetched);
});

print("");
if (bad) { print(bad + " OF " + (pass + bad) + " CHECKS FAILED"); throw new Error(bad + " failed"); }
print("ALL " + pass + " CHECKS PASSED");
