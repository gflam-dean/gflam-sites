/* HQ NUMBERS TELL THE TRUTH, PART 2 (row 949b, HQ numbers audit reports/hq-numbers-audit-28nov.md, 28 Nov 2026).

   FINDING 5 (MUST). HQ > Feedback's totals (Loved it / Good / Not for me) had no test filter at all: 4 of the 7 November
   ratings were Test Alpha and Test Bravo, and HQ read them as player sentiment. Now POST /admin/feedback uses the ONE rule
   row 949 gave Insights (vprTestVenueIds: a test slug or name, the homepage rule vpbTrustedVenueIsReal, or marked test in
   HQ; and HQ's house venues, ours, from the same read): with all venues, test and house venues are out of the totals, the
   per-venue lines and the notes, and counted on their own line; one picked venue is shown whole (as Insights shows one
   venue's own weeks); HQ's "Show test venues" puts them all back. What a venue sees about its own feedback is not touched.

   FINDING 6 (MUST). HQ > Quiet (the retention call list, POST /admin/quiet-venues) was not test-filtered at the Worker, and
   ANY session reset a venue's clock: a host alone in a lobby (a 0-player solo session) read as "active", so Northcott and
   Lunatic Hotel, which never had a real night, never showed for the 7-day call. Now test and house venues are left out at
   the Worker (the same vprTestVenueIds), and last activity is the latest session with at least one real player (not a test
   seat, not kicked), counted by the database with the same HEAD count Insights uses (vpiCountPlayers: select=id, limit 1,
   no player row or column read), or a bingo report with players above 0. Bounded: at most VPA_QUIET_MAX_COUNTS counts;
   a venue the budget does not reach keeps the old answer and says so.

   This suite RUNS the real billing Worker (tools/rig-billing-worker.js: fake PostgREST) and the real vp-feedback-hq.js,
   and lifts the quiet list's page helpers from hq.html by name. Feedback uses fixed dates; the quiet list is measured in
   whole days back from the moment it runs (the handler reads the clock), a minute inside each day so no boundary is hit.

   Run from the repo root:  jsc tools/test-hq-numbers-949b.js */
load('tools/rig-billing-worker.js');
var HQ = readFile('venueplay/app/hq.html');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function section(t) { print(''); print(t); }

var CALLS = [];
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var m = (opts || {}).method || 'GET', u = String(url);
  if (u.indexOf('/rest/v1/') >= 0) CALLS.push({ m: m, u: decodeURIComponent(u), prefer: (((opts || {}).headers) || {}).Prefer || '' });
  return _f(url, opts);
};
vpaRequireAdmin = async function () { return { id: 'a1', role: 'owner', email: 'hq@example' }; };
function RQ9(body) { return { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function () { return ''; } }, url: 'https://api.example/x' }; }

/* the page script, with a window that has only what its pure functions need */
var window = { document: {} };
load('venueplay/app/vp-feedback-hq.js');
var FB = window.VPFeedbackHQ;

function vid(n) { return '00000000-0000-4000-8000-0000000949' + ('0' + n).slice(-2); }
var REAL = vid(1), TNAME = vid(2), TSLUG = vid(3), TMARK = vid(4), HOUSE = vid(5), WAS_HOUSE = vid(6), WAS_TEST = vid(7);

function feedbackWorld() {
  DB = {}; CALLS.length = 0;
  tbl('vp_venues').push(
    { id: REAL, name: 'Real Pub', slug: 'real-pub', timezone: 'Australia/Brisbane', au_state: 'QLD' },
    { id: TNAME, name: 'Test Alpha', slug: 'alpha', timezone: 'Australia/Brisbane', au_state: 'QLD' },          // test by name
    { id: TSLUG, name: 'Bravo Lounge', slug: 'bravo-test', timezone: 'Australia/Brisbane', au_state: 'QLD' },  // test by slug
    { id: TMARK, name: 'Marked Inn', slug: 'marked-inn', timezone: 'Australia/Brisbane', au_state: 'QLD' },    // marked test in HQ
    { id: HOUSE, name: 'The Mini Bar', slug: 'the-mini-bar', timezone: 'Australia/Brisbane', au_state: 'QLD' }, // marked house
    { id: WAS_HOUSE, name: 'Once Ours', slug: 'once-ours', timezone: 'Australia/Brisbane', au_state: 'QLD' },   // house, then unmarked
    { id: WAS_TEST, name: 'Back For Real', slug: 'back-for-real', timezone: 'Australia/Brisbane', au_state: 'QLD' }); // test, then unmarked
  tbl('vp_admin_audit').push(
    { id: 'm1', action: 'venue_marked_test', target: 'venue:' + TMARK, created_at: '2026-11-01T00:00:00Z' },
    { id: 'm2', action: 'venue_marked_house', target: 'venue:' + HOUSE, created_at: '2026-11-02T00:00:00Z' },
    { id: 'm3', action: 'venue_marked_house', target: 'venue:' + WAS_HOUSE, created_at: '2026-11-01T00:00:00Z' },
    { id: 'm4', action: 'venue_unmarked_house', target: 'venue:' + WAS_HOUSE, created_at: '2026-11-03T00:00:00Z' },
    { id: 'm5', action: 'venue_marked_test', target: 'venue:' + WAS_TEST, created_at: '2026-11-01T00:00:00Z' },
    { id: 'm6', action: 'venue_unmarked_test', target: 'venue:' + WAS_TEST, created_at: '2026-11-04T00:00:00Z' });
  var n = 0;
  function fb(venue, rating, words) {
    n++; var at = '2026-11-' + ('0' + (10 + n)).slice(-2) + 'T09:00:00Z', id = 'f' + n;
    tbl('vp_game_feedback').push({ id: id, venue_id: venue, session_id: null, game_id: null, format: 'trivia', source: 'player', rating: rating, created_at: at });
    if (words) tbl('vp_feedback_notes').push({ id: 'n' + n, feedback_id: id, venue_id: venue, session_id: null, game_id: null, format: 'trivia', rating: rating,
      tags: ['host'], note: words, wants_reply: false, ticket_id: null, created_at: at });
  }
  fb(REAL, 3, 'Real words'); fb(REAL, 3); fb(REAL, 2); fb(REAL, 1, 'Too slow, real');     // Real Pub: 2 loved, 1 good, 1 not for me
  fb(TNAME, 3, 'alpha words'); fb(TNAME, 3);                                              // test by name: 2
  fb(TSLUG, 2);                                                                           // test by slug: 1
  fb(TMARK, 1, 'marked words');                                                           // marked test: 1
  fb(HOUSE, 3, 'mini bar words'); fb(HOUSE, 3);                                           // house: 2
  fb(WAS_HOUSE, 2);                                                                       // unmarked house: counted
  fb(WAS_TEST, 3);                                                                        // unmarked test: counted
}
async function fbRoute(body) { var r = await vpaHandleFeedbackHq(RQ9(Object.assign({ month: '2026-11' }, body || {})), ENV, J); return r; }

(async function () {
  section('A. Feedback totals: all venues leave test and house venues out (finding 5)');
  feedbackWorld();
  var r = await fbRoute({});
  var t = r.body && r.body.total;
  check('all venues: the totals are the real venues only (Loved 3 · Good 2 · Not for me 1 · 6 ratings)',
    t && t.loved === 3 && t.good === 2 && t.not_for_me === 1 && t.ratings === 6, t);
  check('a venue tested by its name (Test Alpha) is not in them', JSON.stringify(r.body.venues).indexOf(TNAME) < 0, r.body.venues);
  check('nor one tested by its slug (bravo-test)', JSON.stringify(r.body.venues).indexOf(TSLUG) < 0);
  check('nor one marked test in HQ', JSON.stringify(r.body.venues).indexOf(TMARK) < 0);
  check('nor a house venue (marked house: ours, not player sentiment)', JSON.stringify(r.body.venues).indexOf(HOUSE) < 0);
  check('newest mark wins: a venue unmarked as house is counted again', JSON.stringify(r.body.venues).indexOf(WAS_HOUSE) >= 0);
  check('newest mark wins: a venue unmarked as test is counted again', JSON.stringify(r.body.venues).indexOf(WAS_TEST) >= 0);
  check('what was left out is counted on its own line: 6 ratings, 4 test, 2 house',
    r.body.left_out && r.body.left_out.ratings === 6 && r.body.left_out.test === 4 && r.body.left_out.house === 2, r.body.left_out);
  var words = (r.body.notes || []).map(function (x) { return x.note; });
  check('the notes list holds the real venues\' words only', words.length === 2 && words.indexOf('Real words') >= 0 && words.indexOf('Too slow, real') >= 0, words);
  var tg = {}; (r.body.total.tags || []).forEach(function (x) { tg[x.rating + ':' + x.tag] = x.count; });
  check('the tag counts leave them out too (host after Loved it 1, after Not for me 1: Real Pub only; with tests 3 and 2)',
    r.body.total.tags.length === 2 && tg['3:host'] === 1 && tg['1:host'] === 1, r.body.total.tags);
  check('the route still only reads (no POST, PATCH or DELETE)', CALLS.every(function (c) { return c.m === 'GET' || c.m === 'HEAD'; }), CALLS.map(function (c) { return c.m; }));
  var mk = CALLS.filter(function (c) { return /\/vp_admin_audit\?/.test(c.u); });
  check('the marks come from ONE read of the test and house marks (the same vprTestVenueIds as Insights, paged)',
    mk.length >= 1 && mk.every(function (c) { return /action=in\.\(venue_marked_test,venue_unmarked_test,venue_marked_house,venue_unmarked_house\)&select=action,target,created_at&order=created_at\.desc,id\.desc&limit=1000&offset=\d+$/.test(c.u); }) && /action=in\.\(venue_marked_test,venue_unmarked_test,venue_marked_house,venue_unmarked_house\)/.test(mk[0].u), mk.map(function (c) { return c.u; }));
  check('and the venue read now carries the slug the name rule needs', CALLS.some(function (c) { return /\/vp_venues\?/.test(c.u) && /select=id,name,slug,au_state,timezone/.test(c.u); }));

  section('A. One venue picked: shown whole, and says what it is');
  feedbackWorld();
  r = await fbRoute({ venue_id: TNAME });
  check('Test Alpha picked: its own 2 ratings are shown', r.body.total && r.body.total.loved === 2 && r.body.total.ratings === 2, r.body.total);
  check('and it is said to be a test venue', r.body.picked && r.body.picked.test === true && r.body.picked.house === false, r.body.picked);
  check('nothing is "left out" of a picked venue', r.body.left_out === null, r.body.left_out);
  check('its notes are listed', (r.body.notes || []).length === 1 && r.body.notes[0].note === 'alpha words', r.body.notes);
  feedbackWorld();
  r = await fbRoute({ venue_id: HOUSE });
  check('The Mini Bar picked: its 2 ratings shown, said to be a house venue', r.body.total && r.body.total.loved === 2 && r.body.picked && r.body.picked.house === true && r.body.picked.test === false, [r.body.total, r.body.picked]);
  feedbackWorld();
  r = await fbRoute({ venue_id: REAL });
  check('a real venue picked: neither test nor house', r.body.picked && !r.body.picked.test && !r.body.picked.house && r.body.total.ratings === 4, [r.body.picked, r.body.total]);

  section('A. "Show test venues" puts them all back');
  feedbackWorld();
  r = await fbRoute({ include_test: true });
  check('include_test: all 12 ratings counted, nothing left out', r.body.total && r.body.total.ratings === 12 && r.body.left_out === null, [r.body.total, r.body.left_out]);
  check('and the lines say which are test and which house', (r.body.venues || []).some(function (v) { return v.venue_id === TNAME && v.test === true; }) &&
    (r.body.venues || []).some(function (v) { return v.venue_id === HOUSE && v.house === true && v.test === false; }), r.body.venues);
  feedbackWorld();
  r = await fbRoute({ include_test: 'yes' });
  check('only a real true asks for them (include_test "yes" still leaves them out)', r.body.total && r.body.total.ratings === 6, r.body.total);

  section('A. A failed read of the marks is an error, never totals with the tests in them');
  feedbackWorld();
  FAIL['vp_admin_audit:GET'] = 5;
  r = await fbRoute({});
  FAIL['vp_admin_audit:GET'] = 0;
  check('the marks cannot be read: 503 in words, no totals', r.status === 503 && !r.body.total && /Could not read the feedback/.test(r.body.error || ''), [r.status, r.body]);
  feedbackWorld();
  tbl('vp_game_feedback').length = 0; tbl('vp_feedback_notes').length = 0;
  r = await fbRoute({});
  check('a month with no feedback asks for no marks at all and answers zeros', r.status === 200 && r.body.total.ratings === 0 && !CALLS.some(function (c) { return /vp_admin_audit/.test(c.u); }), [r.status, r.body.total]);

  section('A. The page: asks for tests only when shown, says what was left out');
  check('requestFor without Show test venues sends no include_test', !('include_test' in FB.requestFor({ month: '2026-11' })), FB.requestFor({ month: '2026-11' }));
  check('requestFor with it sends include_test: true', FB.requestFor({ month: '2026-11', includeTest: true }).include_test === true);
  check('the left-out line says how many, how split, and how to see them',
    FB.leftOutWords({ left_out: { test: 4, house: 2, ratings: 6 } }) === 'Not counted: 6 ratings at test or house venues (4 test, 2 house). Pick the venue, or tick Show test venues, to see them.',
    FB.leftOutWords({ left_out: { test: 4, house: 2, ratings: 6 } }));
  check('one rating left out is "1 rating"', /Not counted: 1 rating at/.test(FB.leftOutWords({ left_out: { test: 1, house: 0, ratings: 1 } })));
  check('nothing left out: no line', FB.leftOutWords({ left_out: { test: 0, house: 0, ratings: 0 } }) === '' && FB.leftOutWords({}) === '');
  check('a picked test venue says so', FB.leftOutWords({ picked: { test: true, house: false } }) === 'A test venue: its ratings are not in the all-venues totals.');
  check('a picked house venue says so', FB.leftOutWords({ picked: { test: false, house: true } }) === 'A house venue (ours): its ratings are not in the all-venues totals.');
  var PAGE = readFile('venueplay/app/vp-feedback-hq.js');
  check('the page asks with HQ\'s own Show test venues each time it loads', /S\.includeTest = !!H\.showTest\(\);\n    H\.post\("\/admin\/feedback", requestFor\(S\)\)/.test(PAGE));
  check('and paints the left-out line under the totals', /var lw = leftOutWords\(r\);\n    if \(lw\) \{ var lo = el\("div", "note", lw\); lo\.id = "fbLeftOut"; tot\.appendChild\(lo\); \}/.test(PAGE));
  check('hq.html hands it Show test venues', /VPFeedbackHQ\.init\(\{ post:workerPost, venues:function\(\)\{ return S\.venues\|\|\[\]; \}, showTest:function\(\)\{ return !!S\.showTest; \} \}\)/.test(HQ));
  check('and ticking Show test venues reloads an open Feedback pane',
    /S\.showTest = this\.checked;[\s\S]{0,300}if\(window\.VPFeedbackHQ && window\.VPFeedbackHQ\.reload\) window\.VPFeedbackHQ\.reload\(\);/.test(HQ));

  section('A. What a venue sees about its own feedback is not touched');
  var W = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function body(name) { var i = W.indexOf('function ' + name + '('); var d = 0, k = W.indexOf('{', i); do { if (W[k] === '{') d++; else if (W[k] === '}') d--; k++; } while (d > 0 && k < W.length); return i < 0 ? '' : W.slice(i, k); }
  check('the venue\'s feedback panel (vpbFeedbackCounts) applies no test or house rule', body('vpbFeedbackCounts').length > 100 && body('vpbFeedbackCounts').indexOf('vprTestVenueIds') < 0 && body('vpbFeedbackCounts').indexOf('include_test') < 0);
  check('nor the monthly report\'s liked counts (vprLiked)', body('vprLiked').length > 50 && body('vprLiked').indexOf('house') < 0);


  /* ================= B. THE QUIET LIST (finding 6) ================= */
  var NOW = Date.now();
  function ago(d) { return new Date(NOW - d * 86400000 - 60000).toISOString(); }
  function day(d) { return ago(d).slice(0, 10); }
  var Q = {};
  function qWorld() {
    DB = {}; CALLS.length = 0; Q = {};
    var k = 0;
    function venue(key, name, slug, made) { k++; var id = vid(20 + k); Q[key] = id;
      tbl('vp_venues').push({ id: id, name: name, slug: slug, status: 'active', suspended_reason: null, created_at: ago(made) }); return id; }
    var s = 0;
    function sess(v, d, players) { s++; var sid = '00000000-0000-4000-8000-00000099' + ('0000' + s).slice(-4);
      tbl('vp_sessions').push({ id: sid, venue_id: v, opened_at: ago(d), started_at: ago(d), ended_at: ago(d), is_demo: false });
      (players || []).forEach(function (p, i) { tbl('vp_players').push({ id: sid + '-p' + i, session_id: sid, device_id: 'd' + i, is_test: p === 'staff', kicked: p === 'kicked' }); });
      return sid; }
    sess(venue('real', 'Real Arms', 'real-arms', 300), 2, ['real', 'real']);                  // a real night 2 days ago: not quiet
    var empty = venue('empty', 'Empty Inn', 'empty-inn', 30); sess(empty, 3, []); sess(empty, 5, []);   // Northcott: two solo sessions, 0 players
    var solo = venue('solo', 'Solo Then Real', 'solo-then-real', 300); sess(solo, 20, ['real']); sess(solo, 2, []);   // real 20 days ago, empty 2 days ago
    sess(venue('staff', 'Staff Only', 'staff-only', 50), 1, ['staff', 'kicked']);             // only a staff seat and a kicked phone
    venue('tname', 'Test Bravo', 'bravo', 60);                                               // test by name, no session
    venue('tslug', 'Charlie Lounge', 'charlie-test', 60);                                     // test by slug
    venue('tmark', 'Marked Hotel', 'marked-hotel', 60);                                       // marked test
    venue('house', 'The Mini Bar', 'the-mini-bar', 60);                                       // house
    var bingo = venue('bingo', 'Bingo Club', 'bingo-club', 300), bempty = venue('bempty', 'Bingo Empty', 'bingo-empty', 40);
    tbl('vp_game_reports').push({ id: 'r1', venue_id: bingo, players: 12, created_at: ago(1), ended_at: ago(1) },
                               { id: 'r2', venue_id: bempty, players: 0, created_at: ago(1), ended_at: ago(1) });
    tbl('vp_admin_audit').push({ id: 'q1', action: 'venue_marked_test', target: 'venue:' + Q.tmark, created_at: ago(10) },
                               { id: 'q2', action: 'venue_marked_house', target: 'venue:' + Q.house, created_at: ago(10) });
  }
  async function quiet(body) { return vpaHandleQuietVenues(RQ9(Object.assign({ days: 7 }, body || {})), ENV, J); }
  function row(r, key) { return ((r.body && r.body.venues) || []).filter(function (v) { return v.id === Q[key]; })[0]; }

  section('B. Quiet list: an empty session does not reset the clock (finding 6)');
  qWorld();
  r = await quiet({});
  check('the route answers', r.status === 200 && r.body && r.body.ok, [r.status, r.body && r.body.error]);
  check('a venue with a real player 2 days ago is not quiet', !row(r, 'real'), row(r, 'real'));
  var e = row(r, 'empty');
  check('a venue with only solo 0-player sessions IS quiet (Northcott)', !!e, r.body.venues.map(function (v) { return v.name; }));
  check('it never had a player: measured from set-up (30 days), "never played" true', e && e.never_played === true && e.days_quiet === 30 && e.last_game === null, e);
  check('and its newest empty session is said with its date (3 days ago)', e && e.last_empty === day(3), e && e.last_empty);
  var so = row(r, 'solo');
  check('a real night 20 days ago then an empty session 2 days ago: quiet for 20 days', so && so.days_quiet === 20 && so.last_game === day(20), so);
  check('with the empty session 2 days ago said', so && so.last_empty === day(2), so && so.last_empty);
  check('the quiet spell starts at the last real night (the Contacted clock)', so && Math.abs(Date.parse(so.quiet_since) - Date.parse(ago(20))) < 2000, so && so.quiet_since);
  check('a session with only a staff seat and a kicked phone is not a real night', !!row(r, 'staff') && row(r, 'staff').never_played === true, row(r, 'staff'));
  check('a bingo report with 12 players is activity (not quiet)', !row(r, 'bingo'), row(r, 'bingo'));
  check('a bingo report with 0 players is not (quiet, never had a player)', !!row(r, 'bempty') && row(r, 'bempty').never_played === true && row(r, 'bempty').last_empty === day(1), row(r, 'bempty'));
  check('nothing is "players not checked" and the answer is not partial', r.body.partial === false && r.body.venues.every(function (v) { return v.players_unchecked === false; }), r.body.partial);

  section('B. Test and house venues are never on the call list');
  check('a test venue by name (Test Bravo) is not listed', !row(r, 'tname'));
  check('a test venue by slug (charlie-test) is not listed', !row(r, 'tslug'));
  check('a venue marked test in HQ is not listed', !row(r, 'tmark'));
  check('a house venue (The Mini Bar) is not listed', !row(r, 'house'));
  check('exactly the four real quiet venues are listed', r.body.count === 4 && r.body.venues.map(function (v) { return v.name; }).sort().join('|') === 'Bingo Empty|Empty Inn|Solo Then Real|Staff Only',
    r.body.venues.map(function (v) { return v.name; }));
  qWorld();
  r = await quiet({ include_test: true });
  check('Show test venues (include_test) brings them back, flagged', row(r, 'tname') && row(r, 'tname').test === true && row(r, 'tmark') && row(r, 'tmark').test === true &&
    row(r, 'house') && row(r, 'house').house === true && row(r, 'house').test === false, [row(r, 'tname'), row(r, 'house')]);
  qWorld();
  FAIL['vp_admin_audit:GET'] = 5;
  r = await quiet({});
  FAIL['vp_admin_audit:GET'] = 0;
  check('the marks cannot be read: an error in words, never a list with tests on it', r.status === 503 && !r.body.venues && /test venue marks/.test(r.body.error || ''), [r.status, r.body]);

  section('B. Privacy and the subrequest budget');
  qWorld();
  r = await quiet({});
  var pl = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); });
  check('players are only ever COUNTED: every vp_players request is a HEAD with Prefer count=exact', pl.length > 0 && pl.every(function (c) { return c.m === 'HEAD' && /count=exact/.test(c.prefer); }), pl.map(function (c) { return c.m + ' ' + c.prefer; }));
  check('asking only for id, one row at most, real players only (not a test seat, not kicked)', pl.every(function (c) { return /select=id&limit=1$/.test(c.u) && /is_test=not\.is\.true/.test(c.u) && /kicked=not\.is\.true/.test(c.u); }), pl.map(function (c) { return c.u; }));
  check('no player row and no player column is in the answer', JSON.stringify(r.body).indexOf('device_id') < 0 && JSON.stringify(r.body).indexOf('-p0') < 0);
  check('test and house venues cost no count at all', !pl.some(function (c) { return [Q.tname, Q.tslug, Q.tmark, Q.house].some(function (id) { return c.u.indexOf(id) >= 0; }); }));
  var emptyIds = tbl('vp_sessions').filter(function (x) { return x.venue_id === Q.empty; }).map(function (x) { return x.id; });
  check('a venue of nothing but empty sessions costs ONE count (both sessions in one IN list), not one each',
    pl.filter(function (c) { return emptyIds.some(function (id) { return c.u.indexOf(id) >= 0; }); }).length === 1, pl.length);
  check('the sessions read still leaves demos out', CALLS.some(function (c) { return /\/vp_sessions\?select=id,venue_id,opened_at,started_at,ended_at&is_demo=not\.is\.true/.test(c.u); }));
  check('the route only reads (no POST, PATCH or DELETE)', CALLS.every(function (c) { return c.m === 'GET' || c.m === 'HEAD'; }));
  /* the budget: one venue with 400 empty sessions and its only real night the oldest */
  qWorld();
  var big = vid(90); tbl('vp_venues').push({ id: big, name: 'Busy Empty', slug: 'busy-empty', status: 'active', suspended_reason: null, created_at: ago(300) });
  for (var bi = 0; bi < 400; bi++) tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-0000007' + ('00000' + bi).slice(-5), venue_id: big, opened_at: ago(1 + (399 - bi) * 0.4), started_at: ago(1 + (399 - bi) * 0.4), ended_at: null, is_demo: false });
  tbl('vp_players').push({ id: 'bp', session_id: '00000000-0000-4000-8000-000000700000', is_test: false, kicked: false });
  CALLS.length = 0;
  r = await quiet({});
  var pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  var bigCalls = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u) && c.u.indexOf('00000000-0000-4000-8000-0000007') >= 0; }).length;
  check('a pathological venue stops at its own walk limit (7 chunked counts for "any player", then 20 newest first)', bigCalls === 27, bigCalls);
  check('and the whole call stays inside the budget (at most 300 player counts)', pc > 0 && pc <= 300, pc);
  check('and the answer says it is partial', r.body.partial === true, r.body.partial);
  check('the venue the budget did not finish keeps the old answer (its newest session), so it is not called quiet', !row(r, 'x') && !(r.body.venues || []).some(function (v) { return v.id === big; }), (r.body.venues || []).map(function (v) { return v.name; }));
  check('it does not starve the venues after it (Empty Inn, after it by name, still counted and quiet)', !!row(r, 'empty') && row(r, 'empty').never_played === true && row(r, 'empty').players_unchecked === false);
  /* the whole-call budget: 16 venues each needing 21 counts (1 + 20) = 336, over the 300 */
  qWorld();
  for (var mv = 0; mv < 16; mv++) {
    var mid = vid(60 + mv); tbl('vp_venues').push({ id: mid, name: 'Many ' + ('0' + mv).slice(-2), slug: 'many-' + mv, status: 'active', suspended_reason: null, created_at: ago(300) });
    for (var ms = 0; ms < 25; ms++) tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-000000' + ('0' + mv).slice(-2) + '8' + ('000' + ms).slice(-3), venue_id: mid, opened_at: ago(1 + ms), started_at: ago(1 + ms), ended_at: null, is_demo: false });
    tbl('vp_players').push({ id: 'mp' + mv, session_id: '00000000-0000-4000-8000-000000' + ('0' + mv).slice(-2) + '8024', is_test: false, kicked: false });
  }
  CALLS.length = 0;
  r = await quiet({});
  pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  check('many such venues: the call stops at exactly the 300-count budget', pc === 300, pc);
  check('the answer is partial and no venue it could not finish is called quiet', r.body.partial === true && !(r.body.venues || []).some(function (v) { return /^Many /.test(v.name); }), (r.body.venues || []).map(function (v) { return v.name; }));
  qWorld();
  FAIL['vp_players:HEAD'] = 1000;
  r = await quiet({});
  FAIL['vp_players:HEAD'] = 0;
  var eF = row(r, 'empty');
  check('a count that fails keeps the old answer and says so: never invents a quiet venue', !eF && r.body.partial === true && !!row(r, 'solo') === false, [eF, r.body.partial]);

  section('B. The page');
  function lift(src, name) { var i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('cannot find ' + name);
    var d = 0, k2 = src.indexOf('{', i); do { if (src[k2] === '{') d++; else if (src[k2] === '}') d--; k2++; } while (d > 0 && k2 < src.length); return src.slice(i, k2); }
  var PS = { showTest: false };
  var quietAsk = (new Function('S', lift(HQ, 'quietAsk') + '\nreturn quietAsk;'))(PS);
  var quietLastHtml = (new Function('esc', 'fmtWhen', lift(HQ, 'quietLastHtml') + '\nreturn quietLastHtml;'))(function (x) { return String(x).replace(/</g, '&lt;'); }, function (x) { return 'W' + x; });
  check('the page asks without test venues by default', JSON.stringify(quietAsk(7)) === '{"days":7}', quietAsk(7));
  PS.showTest = true;
  check('and with include_test when Show test venues is ticked', JSON.stringify(quietAsk(7)) === '{"days":7,"include_test":true}', quietAsk(7));
  check('both quiet reads use it (the tab badge and the list)', (HQ.match(/workerPost\("\/admin\/quiet-venues", quietAsk\(days\)\)/g) || []).length === 2 && HQ.indexOf('workerPost("/admin/quiet-venues", { days:days })') < 0);
  check('never had a player is said in those words', /never had a player/.test(quietLastHtml({ never_played: true })) && !/never played/.test(quietLastHtml({ never_played: true })));
  check('an empty session after the last real night is shown with its date', /empty session W2026-11-26/.test(quietLastHtml({ last_game: '2026-11-01', last_empty: '2026-11-26' })) && /W2026-11-01/.test(quietLastHtml({ last_game: '2026-11-01', last_empty: '2026-11-26' })));
  check('a venue whose players were not checked says so', /players not checked/.test(quietLastHtml({ last_game: '2026-11-01', players_unchecked: true })) && !/players not checked/.test(quietLastHtml({ last_game: '2026-11-01' })));
  check('the table cell draws from quietLastHtml', /'<td class="mono">'\+quietLastHtml\(v\)\+'<\/td>'/.test(HQ));
  check('the column says Last night with players', /<th>Quiet for<\/th><th>Last night with players<\/th>/.test(HQ));
  check('a partial answer is said beside the count', /if\(res\.partial\) \$\("quietCount"\)\.textContent \+= " \(some not checked for players\)";/.test(HQ));

  print('');
  print(fails ? ('FAILED ' + fails + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); fails++; print('FAILED ' + fails + ' of ' + ran); });
drainMicrotasks();
