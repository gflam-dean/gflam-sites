/* ONE DRAW TAKES A ROUND (games breaker, 20 Dec 2026, full-audit-20dec/games-breaker.md M3).

   Two Draw requests for one prize at the same moment (the raffle console gives up on a slow reply after 15 s and the
   host taps Draw again while the first is still running on the server, or two tablets) both read "nothing drawn yet"
   and both wrote a winner: two tickets announced on the wall for one meat tray, both on the record. No index can stop
   it (a round of several winners is several rows with one seq). The round is now claimed by compare-and-set on the
   game's config.draw_seq before anything is written or announced; the loser is handed the winner's round (resumed).

   The real handleHostDraw runs on tools/rig-game-worker.js (network and database are fakes). Two requests are run
   concurrently: every await yields, so both read before either writes, the race a busy database gives.

   Run: jsc tools/test-raffle-one-draw-20dec.js   (from the repo root) */
load('tools/rig-game-worker.js');
var S = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
function world(redraw, cfg) {
  DB = { vp_venues: [{ id: VENUE, name: 'Test Pub', slug: 'test-pub', status: 'active', au_state: 'QLD' }], vp_venue_groups: [], vp_venue_settings: [],
    vp_sessions: [{ id: S, venue_id: VENUE, status: 'running', state_version: 1 }],
    vp_games: [{ id: G, session_id: S, seq: 1, format: 'raffle', status: 'running', config: cfg === undefined ? { prize: 'Meat tray', spin_seconds: 4 } : cfg }],
    vp_raffle_games: [{ game_id: G, range_min: 1, range_max: 500, draws_count: 1, allow_redraw: redraw, time_to_claim_seconds: 60, jackpot_on: false }],
    vp_raffle_results: [], vp_gaming_declarations: [], __events: [] };
}
function winners() { return (DB.__events || []).filter(function (e) { return e.type === 'raffle.winner'; }); }
var _rules = rulesAccepted;
rulesAccepted = async function () { return true; };
var done = false;
(async function () {
  var rs, i;
  for (var redraw of [false, true]) {
    print('Two Draw taps at the same moment, allow redraw ' + redraw);
    world(redraw);
    BODY = { game_id: G, spin_seconds: 4, prize: 'Meat tray' };
    rs = await Promise.all([handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)]);
    show('a' + (redraw ? '2' : '1') + '. one prize, two taps: ONE ticket on the record', DB.vp_raffle_results.length === 1, JSON.stringify(DB.vp_raffle_results.map(function (r) { return r.seq + ':' + r.ticket_number; })));
    show('b' + (redraw ? '2' : '1') + '. ...and ONE winner announced on the wall', winners().length === 1, String(winners().length));
    var t = DB.vp_raffle_results.length ? DB.vp_raffle_results[0].ticket_number : -1;
    show('c' + (redraw ? '2' : '1') + '. both consoles are answered 200 with the SAME ticket (the loser resumed)', rs.every(function (r) { return r.status === 200 && JSON.stringify(r.body.tickets) === JSON.stringify([t]) && r.body.seq === 1; }) && rs.filter(function (r) { return r.body.resumed === true; }).length === 1, JSON.stringify(rs.map(function (r) { return [r.status, r.body.tickets, r.body.resumed || false]; })));
  }

  print('Nothing else changes');
  world(false);
  BODY = { game_id: G, spin_seconds: 3, prize: 'Meat tray' };
  var one = await handleHostDraw(null, ENV, json);
  NOWMS += 20000;
  var two = await handleHostDraw(null, ENV, json);
  NOWMS -= 20000;
  show('d. CONTROL: two real draws 20 s apart are two rounds, two winners', one.status === 200 && two.status === 200 && one.body.seq === 1 && two.body.seq === 2 && DB.vp_raffle_results.length === 2 && winners().length === 2 && one.body.tickets[0] !== two.body.tickets[0], JSON.stringify([one.body.seq, two.body.seq, DB.vp_raffle_results.length]));
  show('e. the game remembers the round it is on (config.draw_seq 2), its other settings kept', DB.vp_games[0].config.draw_seq === 2 && DB.vp_games[0].config.prize === 'Meat tray' && DB.vp_games[0].config.spin_seconds === 4, JSON.stringify(DB.vp_games[0].config));
  world(false);
  BODY = { game_id: G, spin_seconds: 3 };
  rs = await handleHostDraw(null, ENV, json);
  BODY = { game_id: G, spin_seconds: 3 };
  var held = await handleHostDraw(null, ENV, json);
  show('f. CONTROL: a second draw inside the spin is still held (429), nothing more written', rs.status === 200 && held.status === 429 && DB.vp_raffle_results.length === 1, JSON.stringify([rs.status, held.status]));
  world(false, null);
  BODY = { game_id: G, spin_seconds: 3, prize: 'Cash' };
  rs = await handleHostDraw(null, ENV, json);
  show('g. a game with no config at all draws (the claim starts from nothing)', rs.status === 200 && DB.vp_raffle_results.length === 1 && DB.vp_games[0].config.draw_seq === 1, JSON.stringify(rs).slice(0, 160));
  world(false, { prize: 'Old raffle', spin_seconds: 3 });
  DB.vp_raffle_results.push({ game_id: G, seq: 1, ticket_number: 7, status: 'winner', outcome: 'drawn', drawn_at: new Date(NOWMS - 600000).toISOString() });
  BODY = { game_id: G, spin_seconds: 3 };
  rs = await handleHostDraw(null, ENV, json);
  show('h. a raffle drawn before this change (rounds on the record, no draw_seq) draws its next round as 2', rs.status === 200 && rs.body.seq === 2 && DB.vp_games[0].config.draw_seq === 2, JSON.stringify(rs).slice(0, 160));
  world(true);
  BODY = { game_id: G, spin_seconds: 3 };
  rs = await handleHostDraw(null, ENV, json);
  NOWMS += 20000;
  BODY = { game_id: G, spin_seconds: 3, redraw_of_seq: 1 };
  two = await handleHostDraw(null, ENV, json);
  NOWMS -= 20000;
  show('i. CONTROL: a redraw is its own round, the first marked no show', rs.status === 200 && two.status === 200 && two.body.seq === 2 && DB.vp_raffle_results.filter(function (r) { return r.seq === 1; })[0].outcome === 'no_show', JSON.stringify([rs.status, two.status, two.body.seq]));
  world(false);
  BODY = { game_id: G, spin_seconds: 3 };
  rs = await handleHostDraw(null, ENV, json);
  NOWMS += 20000;
  var pair = await Promise.all([handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)]);
  NOWMS -= 20000;
  show('k. the SECOND prize, two taps at once: one round 2, one winner for it', rs.status === 200 && pair.every(function (r) { return r.status === 200 && r.body.seq === 2; }) && DB.vp_raffle_results.filter(function (r) { return r.seq === 2; }).length === 1 && winners().length === 2, JSON.stringify(DB.vp_raffle_results.map(function (r) { return r.seq + ':' + r.ticket_number; })));
  /* REVIEW r1 (20 Dec): the first request's INSERT held on a gate (a slow database) while the host taps again. The
     reviewer's file-holding pattern (rv-r13-onedraw-r1/hole.js): Promise.all interleaving can never produce this order. */
  var realFetch = fetch;
  function holdInsert() {
    var h = { held: false }; h.gate = new Promise(function (r) { h.release = r; });
    fetch = async function (url, opts) {
      if (!h.held && opts && opts.method === 'POST' && String(url).indexOf('vp_raffle_results') >= 0) { h.held = true; await h.gate; }
      return realFetch(url, opts);
    };
    return h;
  }
  for (var rd of [false, true]) {
    world(rd);
    BODY = { game_id: G, spin_seconds: 4 };
    var h = holdInsert();
    var pA = handleHostDraw(null, ENV, json);
    for (i = 0; i < 400 && !h.held; i++) await null;
    var rB = await handleHostDraw(null, ENV, json);
    h.release(); var rA = await pA; fetch = realFetch;
    show('l' + (rd ? '2' : '1') + '. the retap while the first draw\'s insert is still slow: 409 in flight, ONE ticket, ONE winner (allow redraw ' + rd + ')',
      h.held && rB.status === 409 && rB.body.in_flight === true && rA.status === 200 && DB.vp_raffle_results.length === 1 && winners().length === 1,
      JSON.stringify(DB.vp_raffle_results.map(function (r) { return r.seq + ':' + r.ticket_number; })) + ' A ' + rA.status + ' B ' + rB.status + ' ' + JSON.stringify(rB.body).slice(0, 90));
  }
  world(false);
  BODY = { game_id: G, spin_seconds: 4 };
  await handleHostDraw(null, ENV, json);
  var t1 = DB.vp_raffle_results[0].ticket_number;
  NOWMS += 20000;
  h = holdInsert();
  var p2 = [handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)];
  for (i = 0; i < 400; i++) await null;
  h.release(); var r2 = await Promise.all(p2); fetch = realFetch;
  NOWMS -= 20000;
  show('m. the SECOND prize, insert slow, two taps: the loser is never handed the FIRST prize\'s ticket; one round 2, one winner for it',
    !r2.some(function (r) { return r.status === 200 && (r.body.seq !== 2 || r.body.tickets.indexOf(t1) >= 0); }) && r2.filter(function (r) { return r.status === 200 && r.body.seq === 2 && !r.body.resumed; }).length === 1 &&
    DB.vp_raffle_results.filter(function (r) { return r.seq === 2; }).length === 1 && winners().length === 2,
    'round 1 ticket ' + t1 + ' replies ' + JSON.stringify(r2.map(function (r) { return [r.status, r.body.seq, r.body.tickets, r.body.resumed || false]; })));
  world(false);
  BODY = { game_id: G, spin_seconds: 4 };
  var once = true;
  fetch = async function (url, opts) { if (once && opts && opts.method === 'POST' && String(url).indexOf('vp_raffle_results') >= 0) { once = false; return { ok: false, status: 500, text: async function () { return 'boom'; }, json: async function () { return {}; } }; } return realFetch(url, opts); };
  var threw = false; try { await handleHostDraw(null, ENV, json); } catch (e) { threw = true; }
  fetch = realFetch;
  var after = await handleHostDraw(null, ENV, json);
  show('n. an insert that failed hands the round back: the next tap draws round 1 at once', threw && after.status === 200 && after.body.seq === 1 && DB.vp_raffle_results.length === 1, 'threw ' + threw + ' then ' + after.status + ' ' + JSON.stringify(after.body).slice(0, 80));
  world(false);
  once = true;
  fetch = async function (url, opts) { if (once && opts && opts.method === 'POST' && String(url).indexOf('vp_raffle_results') >= 0) { once = false; return { ok: false, status: 500, text: async function () { return 'boom'; }, json: async function () { return {}; } }; } return realFetch(url, opts); };
  try { await handleHostDraw(null, ENV, json); } catch (e) {}
  fetch = realFetch;
  var pairF = await Promise.all([handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)]);
  show('o. ...and two taps at once after it draw ONE winner (review S1)', DB.vp_raffle_results.length === 1 && winners().length === 1, JSON.stringify(DB.vp_raffle_results.map(function (r) { return r.seq + ':' + r.ticket_number; })) + ' ' + JSON.stringify(pairF.map(function (r) { return r.status; })));
  function claimedAgo(ms) { world(false); DB.vp_games[0].config.draw_seq = 1; DB.vp_games[0].config.draw_claimed_at = new Date(NOWMS - ms).toISOString(); BODY = { game_id: G, spin_seconds: 4 }; }
  /* Review r2 S4: an insert can still be running in the database well past 30 s; a takeover then drew the round and the late
     insert landed too. The stale limit is 120 s. */
  var young;
  claimedAgo(31000); young = await handleHostDraw(null, ENV, json);
  show('p. a claim 31 s old with no row (an insert may still be running): refused 409, nothing drawn', young.status === 409 && young.body.in_flight === true && DB.vp_raffle_results.length === 0, JSON.stringify(young));
  claimedAgo(119000); young = await handleHostDraw(null, ENV, json);
  show('p2. ...and at 119 s still refused', young.status === 409 && young.body.in_flight === true && DB.vp_raffle_results.length === 0, JSON.stringify(young));
  claimedAgo(-5000); young = await handleHostDraw(null, ENV, json);
  show('p3. a claim stamped 5 s AHEAD of this Worker\'s clock (another isolate\'s skew) is in flight, not dead (review r2 S5)', young.status === 409 && young.body.in_flight === true && DB.vp_raffle_results.length === 0, JSON.stringify(young));
  claimedAgo(121000);
  var old = await handleHostDraw(null, ENV, json);
  show('q. a claim 121 s old with no row (a draw that died) is taken over: round 1 drawn, the claim restamped', old.status === 200 && old.body.seq === 1 && DB.vp_raffle_results.length === 1 && DB.vp_games[0].config.draw_claimed_at === new Date(NOWMS).toISOString(), JSON.stringify(old).slice(0, 120));
  world(false); DB.vp_games[0].config.draw_seq = 1; DB.vp_games[0].config.draw_claimed_at = 'not a time'; BODY = { game_id: G, spin_seconds: 4 };
  old = await handleHostDraw(null, ENV, json);
  show('q2. a claim stamp that is not a time (NaN) counts as dead and is taken over', old.status === 200 && old.body.seq === 1 && DB.vp_raffle_results.length === 1, JSON.stringify(old).slice(0, 120));
  /* Review r3 S6: a stamp far in the FUTURE, or one that is empty or a number (corrupt or hand-edited data), locked the prize
     for good (409 on every tap, or a takeover filtered on is.null that never matched). Each is now a dead claim, taken over once. */
  function stamped(v) { world(false); DB.vp_games[0].config.draw_seq = 1; DB.vp_games[0].config.draw_claimed_at = v; BODY = { game_id: G, spin_seconds: 4 }; }
  var cases = [['an hour ahead', new Date(NOWMS + 3600e3).toISOString()], ['years ahead', '2031-01-01T00:00:00.000Z'], ['an empty string', ''], ['a number', 1766200000000]];
  for (var ci = 0; ci < cases.length; ci++) {
    stamped(cases[ci][1]);
    var pr = await Promise.all([handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)]);
    show('u' + (ci + 1) + '. a claim stamp of ' + cases[ci][0] + ' is a dead claim: taken over, ONE winner, two taps at once', DB.vp_raffle_results.length === 1 && winners().length === 1 && pr.filter(function (r) { return r.status === 200 && r.body.seq === 1; }).length >= 1, JSON.stringify(pr.map(function (r) { return [r.status, r.body.seq || null]; })) + ' rows ' + DB.vp_raffle_results.length);
  }
  stamped(new Date(NOWMS + 119000).toISOString()); young = await handleHostDraw(null, ENV, json);
  show('u5. a stamp 119 s ahead (inside the limit) is still in flight', young.status === 409 && young.body.in_flight === true && DB.vp_raffle_results.length === 0, JSON.stringify(young));
  show('u6. the in-flight words say how long to wait', /Wait a minute or two, then tap Draw again\./.test(young.body.error || ''), young.body.error);
  claimedAgo(121000);
  var two2 = await Promise.all([handleHostDraw(null, ENV, json), handleHostDraw(null, ENV, json)]);
  show('r. two taps taking over the same dead claim: ONE winner', DB.vp_raffle_results.length === 1 && winners().length === 1, JSON.stringify(two2.map(function (r) { return r.status; })));
  world(false); DB.vp_games[0].config.draw_seq = 1;
  BODY = { game_id: G, spin_seconds: 4 };
  var unstamped = await handleHostDraw(null, ENV, json);
  show('s. a claim with no stamp at all (written by no request of this code) is taken over', unstamped.status === 200 && unstamped.body.seq === 1 && DB.vp_raffle_results.length === 1, JSON.stringify(unstamped).slice(0, 100));
  world(false); BODY = { game_id: G, spin_seconds: 4 };
  var rf = fetch;
  fetch = async function (url, opts) { if (opts && opts.method === 'PATCH' && /\/vp_games\?/.test(String(url))) DB.vp_games[0].status = 'finished'; return rf(url, opts); };
  var ended = await handleHostDraw(null, ENV, json); fetch = rf;
  show('t. the raffle ended between the read and the claim: told it is not running (not "still going through"), nothing drawn', ended.status === 409 && !ended.body.in_flight && /not running/.test(ended.body.error) && DB.vp_raffle_results.length === 0, JSON.stringify(ended));
  world(false);
  DB.vp_games[0].status = 'finished';
  BODY = { game_id: G, spin_seconds: 3 };
  rs = await handleHostDraw(null, ENV, json);
  show('j. CONTROL: a finished raffle still refuses a draw (409), nothing written', rs.status === 409 && DB.vp_raffle_results.length === 0, JSON.stringify(rs));
  done = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
rulesAccepted = _rules;
if (!done) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('raffle one draw: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
