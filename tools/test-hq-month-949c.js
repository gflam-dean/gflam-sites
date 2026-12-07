/* HQ NUMBERS TELL THE TRUTH, PART 3: THE MONTHLY REPORT (row 949c, reports/hq-numbers-audit-28nov.md finding 3, 28 Nov 2026).

   The audit: "the Monthly report (vprFigures) still counts empty nights and includes house venues". Insights was fixed in
   row 949 (a night needs a real player; house venues out of the country numbers). This is the same rule for HQ > Reports.

   TWO AUDIENCES, ONE FUNCTION. vprMonth / vprFigures is the one answer for (i) HQ's Monthly report (POST /admin/month-report,
   vprHqReport, app/vp-reports-hq.js) AND (ii) every venue's own email on the 1st and its report page (vprMonthlySweep,
   POST /account/month-report). A number a venue sees changes only on Dean's word, so vprFigures is NOT changed: the HQ side
   gets its own aggregation (vprHqNights, from figures already worked out: no read, no player row). This suite proves both
   halves: HQ's numbers move, the venue's do not.

   THE HAND COUNT, October 2026 (all Brisbane):
     Real Pub        3 Oct trivia, 3 real players (+ a test seat + a kicked one)          real night, 3
                     10 Oct musical, only a test seat joined                             EMPTY (test-only)
                     17 Oct bingo, nobody joined                                         EMPTY
                     24 Oct broadcast-only bingo, the host's end report said 20          real night, 20
                     = old 4 nights, 23 players, 6 a night; HQ 2 nights, 2 empty, 12 a night
     Lonely Hotel    5 Oct one trivia, nobody (12 Sep: 2 real players)                   EMPTY; HQ trend "stopped"
     Was House Pub   house mark then unmarked (newest wins): a customer; 14 Oct 6 players real night, 6
     House Bar       marked house: 7 Oct 5 players                                       NOT COUNTED (house)
     Test Alpha      test slug: 8 Oct 4 players                                          NOT COUNTED (test)
     Bothways Inn    marked test AND house: 9 Oct 2 players                              NOT COUNTED (test wins)
   Customer totals: old rule (empty nights in, house in) 4 venues with a night, 7 nights, 34 players, 5 a night.
                    new rule 2 venues with players, 3 nights, 3 empty nights (3 games), 1 venue with only empty nights,
                    29 players, 10 a night. Not counted: test 2 venues 2 nights 6 players; house 1 venue 1 night 5 players.

   Run from the repo root:  jsc tools/test-hq-month-949c.js */
load('tools/rig-billing-worker.js');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function section(t) { print(''); print(t); }

var CALLS = [];
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var m = (opts || {}).method || 'GET', u = String(url);
  if (u.indexOf('/rest/v1/') >= 0) CALLS.push({ m: m, u: decodeURIComponent(u) });
  return _f(url, opts);
};
var NOW = Date.parse('2026-11-01T22:00:00Z');          // 8am on 2 Nov in Brisbane: October is finished
Date.now = function () { return NOW; };
vpaRequireAdmin = async function () { return { id: 'a1', role: 'owner', label: 'Dean' }; };
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
function RQ(body, tok) { var h = { Authorization: 'Bearer ' + (tok || '') };
  return { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function (k) { return h[k] || ''; } }, url: 'https://api.example/x' }; }

function vid(n) { return '00000000-0000-4000-8000-0000009490' + ('0' + n).slice(-2); }
var REAL = vid(1), LONELY = vid(2), WASH = vid(3), HOUSE = vid(4), TESTA = vid(5), BOTH = vid(6);
var OWNER = '60000000-0000-4000-8000-000000000949';
var gid = 0;
function P(session, dev, joined, extra) {
  var row = { id: 'pl' + (++gid), session_id: session, device_id: dev, is_test: false, kicked: false, joined_at: joined, played_at: null,
              email: 'secret' + gid + '@example.com', first_name: 'Privata', last_name: 'Persona', mobile: '0499000' + ('00' + gid).slice(-3) };
  for (var k in (extra || {})) row[k] = extra[k];
  DB.vp_players.push(row); return row;
}
function V(id, name, slug) { return { id: id, name: name, slug: slug, status: 'active', timezone: 'Australia/Brisbane', founding_id: null, created_at: '2026-08-01T00:00:00Z' }; }
function S(id, venue, day, hh) { var t = day + 'T' + (hh || '08') + ':30:00Z'; DB.vp_sessions.push({ id: id, venue_id: venue, created_at: t, opened_at: t, ended_at: day + 'T12:00:00Z' }); }
function G(id, session, format, day) { DB.vp_games.push({ id: id, session_id: session, format: format, started_at: day + 'T09:00:00Z' }); }
function world() {
  DB = {}; sent.length = 0; FAIL = {}; gid = 0; vprForget(); CALLS.length = 0;
  DB.vp_venues = [V(REAL, 'Real Pub', 'real-pub'), V(LONELY, 'Lonely Hotel', 'lonely-hotel'), V(WASH, 'Was House Pub', 'was-house-pub'),
                  V(HOUSE, 'House Bar', 'house-bar'), V(TESTA, 'Test Alpha', 'test-alpha'), V(BOTH, 'Bothways Inn', 'bothways-inn')];
  DB.vp_platform_admins = [{ auth_user_id: 'hq', role: 'owner', label: 'Dean' }];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: REAL, role: 'owner', permissions: null }];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@realpub.com.au', contact_name: 'Sam', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1' }];
  DB.vp_venues[0].founding_id = 'f1';
  DB.vp_admin_audit = [
    { id: 'm1', action: 'venue_marked_house', target: 'venue:' + HOUSE, created_at: '2026-10-01T00:00:00Z' },
    { id: 'm2', action: 'venue_marked_house', target: 'venue:' + WASH, created_at: '2026-10-01T00:00:00Z' },
    { id: 'm3', action: 'venue_unmarked_house', target: 'venue:' + WASH, created_at: '2026-10-02T00:00:00Z' },
    { id: 'm4', action: 'venue_marked_house', target: 'venue:' + BOTH, created_at: '2026-10-01T00:00:00Z' },
    { id: 'm5', action: 'venue_marked_test', target: 'venue:' + BOTH, created_at: '2026-10-01T00:00:00Z' }];
  DB.vp_sessions = []; DB.vp_games = []; DB.vp_players = [];
  S('R1', REAL, '2026-10-03'); G('gR1', 'R1', 'trivia', '2026-10-03');
  S('R2', REAL, '2026-10-10'); G('gR2', 'R2', 'musical_bingo', '2026-10-10');
  S('R3', REAL, '2026-10-17'); G('gR3', 'R3', 'bingo90', '2026-10-17');
  S('L0', LONELY, '2026-09-12'); G('gL0', 'L0', 'trivia', '2026-09-12');
  S('L1', LONELY, '2026-10-05'); G('gL1', 'L1', 'trivia', '2026-10-05');
  S('W1', WASH, '2026-10-14'); G('gW1', 'W1', 'trivia', '2026-10-14');
  S('H1', HOUSE, '2026-10-07'); G('gH1', 'H1', 'bingo90', '2026-10-07');
  S('T1', TESTA, '2026-10-08'); G('gT1', 'T1', 'bingo90', '2026-10-08');
  S('B1', BOTH, '2026-10-09'); G('gB1', 'B1', 'bingo90', '2026-10-09');
  var j = function (d) { return d + 'T08:40:00Z'; };
  P('R1', 'r1', j('2026-10-03')); P('R1', 'r2', j('2026-10-03')); P('R1', 'r3', j('2026-10-03'));
  P('R1', 'rT', j('2026-10-03'), { is_test: true }); P('R1', 'rK', j('2026-10-03'), { kicked: true });
  P('R2', 'host-seat', j('2026-10-10'), { is_test: true });
  P('L0', 'l1', j('2026-09-12')); P('L0', 'l2', j('2026-09-12'));
  for (var w = 0; w < 6; w++) P('W1', 'w' + w, j('2026-10-14'));
  for (var h = 0; h < 5; h++) P('H1', 'h' + h, j('2026-10-07'));
  for (var t = 0; t < 4; t++) P('T1', 't' + t, j('2026-10-08'));
  P('B1', 'b1', j('2026-10-09')); P('B1', 'b2', j('2026-10-09'));
  DB.vp_game_reports = [{ id: 'rep1', venue_id: REAL, format: 'bingo', players: 20, started_at: '2026-10-24T09:00:00Z', ended_at: '2026-10-24T10:00:00Z', created_at: '2026-10-24T10:00:00Z' }];
  DB.v_vp_trivia_leaderboard = []; DB.vp_cards = []; DB.v_vp_player_optins = []; DB.vp_game_feedback = [];
  DB.vp_screen_shows = []; DB.vp_venue_screen = []; DB.vp_month_reports = []; DB.vp_unsubscribes = [];
}
async function refresh() { vprForget(); CALLS.length = 0; var r = await vpaHandleMonthReport(RQ({ month: '2026-10', refresh: true }, 'hq'), ENV, J); return r; }
function by(d) { var o = {}; (d.venues || []).forEach(function (v) { o[v.venue_id] = v; }); return o; }

/* the real page script on a fake document: every element made on first ask, innerHTML kept as text */
var EL = {};
function El(id) { var e = { id: id, value: id === 'rpMonth' ? '2026-10' : '', _html: '', handlers: {}, attrs: {} };
  e.addEventListener = function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); };
  e.setAttribute = function (k, v) { e.attrs[k] = String(v); }; e.getAttribute = function (k) { return k in e.attrs ? e.attrs[k] : null; };
  Object.defineProperty(e, 'innerHTML', { get: function () { return e._html; }, set: function (v) { e._html = String(v); } });
  Object.defineProperty(e, 'textContent', { get: function () { return e._html; }, set: function (v) { e._html = String(v); } });
  return e; }
var window = { document: { getElementById: function (i) { return EL[i] || (EL[i] = El(i)); }, querySelectorAll: function () { return []; } } };
load('venueplay/app/vp-reports-hq.js');
var RP = window.VPReports;
function text(html) { return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
async function paint(answer) {
  EL = {};
  RP.init({ post: function (path, body) { return Promise.resolve(path === '/admin/month-report' && !body.action ? answer : { error: 'not in this test' }); },
            isOwner: function () { return true; }, showTest: function () { return false; } });
  RP.open();
  for (var q = 0; q < 6; q++) await null;
  /* a second paint: the module already holds an answer, so pick the month again (the page's own change handler) */
  (EL.rpMonth.handlers.change || []).forEach(function (f) { f.call(EL.rpMonth); });
  for (var q2 = 0; q2 < 6; q2++) await null;
  return EL.rpBody ? EL.rpBody.innerHTML : '';
}

(async function () {
  try {
    section('1. the venue\'s own numbers are NOT changed (vprFigures, the email and /account/month-report)');
    world();
    var mine = (await vprMonth(ENV, DB.vp_venues.slice(0, 1), '2026-10', NOW))[REAL].this_month;
    check('vprMonth for Real Pub still says 4 nights (empty ones in), 23 players, 6 a night: the venue figure is untouched',
      mine.nights === 4 && mine.player_visits === 23 && mine.avg_per_night === 6, [mine.nights, mine.player_visits, mine.avg_per_night]);
    check('and its night list still carries the two empty nights with 0 players', mine.night_list.map(function (n) { return n.night + ':' + n.players; }).join() === '2026-10-03:3,2026-10-10:0,2026-10-17:0,2026-10-24:20', mine.night_list);
    vprForget();
    var own = await vpbMonthReport(RQ({ venue_id: REAL, month: '2026-10' }, OWNER), ENV, J);
    check('the venue owner\'s report page (POST /account/month-report) says the same 4 nights and 6 a night', own.status === 200 && own.body.report.this_month.nights === 4 && own.body.report.this_month.avg_per_night === 6,
      own.body.report ? [own.body.report.this_month.nights, own.body.report.this_month.avg_per_night] : own);
    var em = await vprEmailHtml(ENV, DB.vp_venues[0], own.body.report, {}), et = text(em && em.html);
    check('the venue\'s email still reads the venue figure ("23 players over 4 nights"), not HQ\'s 2 nights', /23 players over 4 nights/.test(et) && !/over 2 nights/.test(et), et.slice(0, 200));

    section('2. vprHqNights: a night needs a real player (pure, from the night list)');
    var hn = vprHqNights(mine);
    check('Real Pub: 2 nights with players, 2 empty, 2 games on real nights, 2 on empty ones, 12 a night (23 / 2)',
      hn.nights === 2 && hn.empty_nights === 2 && hn.games === 2 && hn.empty_games === 2 && hn.avg_per_night === 12, hn);
    check('the broadcast-only bingo with the host\'s 20 is a real night (it has no session for a database count to see)', hn.formats.bingo90 && hn.formats.bingo90.nights === 1, hn.formats);
    check('a test-only night (only the host\'s test seat) is empty: musical bingo is not in the HQ formats', !hn.formats.musical_bingo, hn.formats);
    check('nothing in and nothing out: an empty month is all zeros', JSON.stringify(vprHqNights({ night_list: [], player_visits: 0 })) === JSON.stringify({ nights: 0, empty_nights: 0, games: 0, empty_games: 0, avg_per_night: 0, formats: {} }));
    check('one real player IS a night', vprHqNights({ night_list: [{ night: '2026-10-01', players: 1, games: 1, formats: ['trivia'] }], player_visits: 1 }).nights === 1);
    check('a raffle drawn for an empty room is an empty night, the Insights rule (no phone joined)', vprHqNights({ night_list: [{ night: '2026-10-01', players: 0, games: 1, formats: ['raffle'], drawn: true }], player_visits: 0 }).empty_nights === 1);

    section('3. HQ Refresh: the customer totals (test AND house venues out, empty nights apart)');
    world();
    var r = await refresh(), d = r.body || {}, t = d.totals || {}, b = by(d);
    check('the owner\'s Refresh answers and keeps the copy', r.status === 200 && d.ok === true && d.stored === true && DB.vp_month_reports.length === 1, d.error || d.note);
    check('it says which rule it counted by (nights_rule players), so an old stored copy can be told apart', d.nights_rule === 'players' && DB.vp_month_reports[0].data.nights_rule === 'players');
    check('2 venues with players (Real Pub, Was House Pub): was 4 by the old rule (Lonely and House Bar in)', t.venues_with_nights === 2, t.venues_with_nights);
    check('3 nights with players: was 7', t.nights === 3, t.nights);
    check('3 empty or test-only nights at customer venues, 3 games on them, 1 venue with only empty nights', t.empty_nights === 3 && t.empty_games === 3 && t.venues_only_empty === 1, [t.empty_nights, t.empty_games, t.venues_only_empty]);
    check('29 players (House Bar\'s 5 out): was 34', t.player_visits === 29, t.player_visits);
    check('about 10 a night (29 / 3): was 5 (34 / 7)', t.avg_per_night === 10, t.avg_per_night);
    check('games are games on nights with players: 3 (the 3 on empty nights are not)', t.games === 3, t.games);
    check('Most run counts nights with players: trivia 2 (Real Pub, Was House), bingo 1 (the broadcast), no musical', t.formats.trivia && t.formats.trivia.nights === 2 && t.formats.bingo90.nights === 1 && !t.formats.musical_bingo, t.formats);
    check('the biggest night is a customer\'s (Real Pub, 20), never the house venue', t.biggest_night && t.biggest_night.venue_name === 'Real Pub' && t.biggest_night.players === 20, t.biggest_night);
    check('Not counted, test: 2 venues (Test Alpha by slug, Bothways marked), 2 nights, 6 players', d.not_counted && d.not_counted.test.venues === 2 && d.not_counted.test.nights === 2 && d.not_counted.test.player_visits === 6, d.not_counted);
    check('Not counted, house: 1 venue (House Bar), 1 night, 5 players; a venue marked test and house is counted once, as test', d.not_counted.house.venues === 1 && d.not_counted.house.nights === 1 && d.not_counted.house.player_visits === 5 && b[BOTH].test === true && b[BOTH].house === false, [d.not_counted.house, b[BOTH] && b[BOTH].house]);
    check('a house mark taken off again (newest wins) is a customer', b[WASH] && b[WASH].house === false && b[WASH].test === false, b[WASH]);
    check('rows: House Bar is tagged house, not test, and stays in the table', b[HOUSE] && b[HOUSE].house === true && b[HOUSE].test === false, b[HOUSE]);
    check('Real Pub\'s HQ row: 2 nights, 2 empty, 12 a night, 23 players (players as the venue\'s own)', b[REAL].nights === 2 && b[REAL].empty_nights === 2 && b[REAL].avg_per_night === 12 && b[REAL].player_visits === 23, b[REAL]);
    check('Lonely Hotel\'s HQ row: 0 nights, 1 empty, last month 1 night', b[LONELY].nights === 0 && b[LONELY].empty_nights === 1 && b[LONELY].last.nights === 1, b[LONELY]);
    var ch = (d.churn || []).map(function (c) { return c.venue_id + ':' + c.level; }).join();
    check('Worth a call: Lonely Hotel "stopped" (only an empty session this month); the old rule called it steady', ch === LONELY + ':stopped', d.churn);
    check('the house venue is never on the call list', (d.churn || []).every(function (c) { return c.venue_id !== HOUSE; }));

    section('4. it reads nothing new: 0 extra subrequests, one audit read, no player count, no player detail out');
    var page0 = function (c) { return c.u.replace(/&offset=\d+/, ''); };
    var audits = CALLS.filter(function (c) { return c.m === 'GET' && /\/rest\/v1\/vp_admin_audit/.test(c.u); });
    var auditQs = audits.map(page0).filter(function (u, i, a) { return a.indexOf(u) === i; });
    check('ONE vp_admin_audit read (paged) gives test AND house marks (the same request vprTestVenueIds always made)', auditQs.length === 1 && /venue_marked_house/.test(audits[0].u) && /venue_marked_test/.test(audits[0].u), auditQs);
    var odd = CALLS.filter(function (c) { return !(c.m === 'GET' || ((c.m === 'POST' || c.m === 'PATCH') && /vp_month_reports|vp_admin_audit/.test(c.u))); });
    check('no HEAD count, no player count: GETs only, plus the stored-copy write and its audit row', odd.length === 0 && CALLS.every(function (c) { return c.m !== 'HEAD'; }), odd.map(function (c) { return c.m + ' ' + c.u.slice(0, 80); }));
    var refreshCalls = CALLS.length;
    world(); vprForget(); CALLS.length = 0;
    await vpaSelectAll(ENV, 'vp_venues', 'select=id,name,slug,status,timezone,founding_id,created_at&order=id.asc');
    await vprMonth(ENV, DB.vp_venues, '2026-10', NOW, { noSubs: true });   // as vprHqReport asks it (no subscriber read: main 1190 (d), trial-merge 5h)
    await vprTestVenueIds(ENV, DB.vp_venues);
    var before = CALLS.length;
    check('the Refresh makes exactly the reads the report itself needs plus the stored copy (look, write) and the audit row: 0 added by 949c (' + refreshCalls + ' = ' + before + ' + 3)', refreshCalls === before + 3, [refreshCalls, before]);
    var js = JSON.stringify(d);
    check('no player name, email, mobile or phone id anywhere in the answer', !/Privata|Persona|secret\d|example\.com|0499000|"r1"|host-seat/.test(js));

    section('5. HQ > Reports paints the new lines (the real vp-reports-hq.js)');
    var html = await paint(d), tx = text(html);
    check('tiles: Venues with players 2, Nights with players 3, Empty or test-only nights 3', /Venues with players 2 /.test(tx) && /Nights with players 3 /.test(tx) && /Empty or test-only nights 3 /.test(tx), tx.slice(0, 400));
    check('the Not counted line names both groups with their numbers', /Not counted: 2 test venues \(2 nights with players, 0 empty, 6 players\) · 1 house venue \(1 night with players, 0 empty, 5 players\)\./.test(tx), (/Not counted[^.]*\./.exec(tx) || [''])[0]);
    check('and says the empty nights at customer venues were left out', /3 empty or test-only nights at customer venues \(3 games\) left out of Nights and the average\./.test(tx), tx);
    check('the sales line reads the new numbers: 29 players across 2 venues, 3 nights, about 10 a night', /29 players across 2 venues in October 2026, 3 nights, about 10 a night\./.test(tx), (/\d+ players across[^.]*\./.exec(tx) || [''])[0]);
    check('House Bar is in the table, tagged "(house, not in totals)"; the test venues are not (Show test venues off)', /House Bar \(house, not in totals\)/.test(tx) && tx.indexOf('Test Alpha') === -1 && tx.indexOf('Bothways') === -1, tx);
    check('Real Pub\'s row says 2 nights and "+2 empty"', /Real Pub .{0,40}2 \+2 empty was/.test(tx), (/Real Pub.{0,80}/.exec(tx) || [''])[0]);
    check('the note under the table says the rule, and that a venue\'s own email still counts every night', /counts only when at least one real player was there/.test(tx) && /own email and report page still count every night with a game/.test(tx));
    var old = JSON.parse(JSON.stringify(d)); delete old.nights_rule; delete old.not_counted; delete old.totals.empty_nights;
    old.can_refresh = true;
    var oh = text(await paint(old));
    check('an old stored copy (made before 949c) says so, with Refresh to recount, and shows no empty-night number', /made under the old rule/.test(oh) && /Empty or test-only nights - /.test(oh) && oh.indexOf('Not counted:') === -1, oh.slice(0, 500));
    check('an old stored copy titles its tiles the old way: "Venues with a night" and "Nights", never "... with players" (review 949c SHOULD 1)',
      /Venues with a night 2 /.test(oh) && /Nights 3 /.test(oh) && oh.indexOf('Venues with players') === -1 && oh.indexOf('Nights with players') === -1, oh.slice(0, 400));
    check('to a login that can refresh, the old-copy line says "Refresh this month to count it the new way."', /This stored copy was made under the old rule:[^<]*Refresh this month to count it the new way\./.test(oh), (/This stored copy[^]*?new way[^.]*\./.exec(oh) || [''])[0]);
    var old2 = JSON.parse(JSON.stringify(old)); old2.can_refresh = false;
    var oh2 = text(await paint(old2));
    check('to a login that cannot refresh, the old-copy line says an owner or accounts login can (review 949c NIT 1)',
      /made under the old rule/.test(oh2) && /An owner or accounts login can count it the new way with Refresh this month\./.test(oh2) && oh2.indexOf('Refresh this month to count it the new way') === -1, (/This stored copy[^]*?Refresh this month\./.exec(oh2) || [''])[0]);
    check('no player detail on the painted page', !/Privata|Persona|example\.com|0499000/.test(tx));
  } catch (e) {
    fails++; print('  FAIL the suite threw: ' + e + (e && e.stack ? '\n' + e.stack : ''));
  }
  print('');
  print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
