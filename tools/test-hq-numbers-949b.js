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
  check('hq.html hands it Show test venues', /VPFeedbackHQ\.init\(\{ post:workerPost, venues:function\(\)\{ return \(S\.venues\|\|\[\]\)\.map\(function\(v\)\{ return \{ id:v\.id, name:v\.name, slug:v\.slug, test:notCustomer\(v\) \}; \}\); \}, showTest:function\(\)\{ return !!S\.showTest; \} \}\)/.test(HQ));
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
  check('nothing is "not checked" and the answer is not partial (unchecked 0, dates_unchecked 0)', r.body.partial === false && r.body.unchecked === 0 && r.body.dates_unchecked === 0 &&
    r.body.venues.every(function (v) { return v.date_unchecked === false; }), [r.body.partial, r.body.unchecked, r.body.dates_unchecked]);
  var soloIds = tbl('vp_sessions').filter(function (x) { return x.venue_id === Q.solo; }).map(function (x) { return x.id; });
  var soloCalls = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u) && soloIds.some(function (id) { return c.u.indexOf(id) >= 0; }); }).length;
  check('S5: a venue with one session older than the window spends ONE count on its date (2 in all: the window, then that session)', soloCalls === 2, soloCalls);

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
  /* the date search: one venue with 400 empty sessions and its only real night the oldest, 160 days ago */
  qWorld();
  var big = vid(90); tbl('vp_venues').push({ id: big, name: 'Busy Empty', slug: 'busy-empty', status: 'active', suspended_reason: null, created_at: ago(300) });
  for (var bi = 0; bi < 400; bi++) tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-0000007' + ('00000' + bi).slice(-5), venue_id: big, opened_at: ago(1 + (399 - bi) * 0.4), started_at: ago(1 + (399 - bi) * 0.4), ended_at: null, is_demo: false });
  tbl('vp_players').push({ id: 'bp', session_id: '00000000-0000-4000-8000-000000700000', is_test: false, kicked: false });
  CALLS.length = 0;
  r = await quiet({});
  var pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  var bigCalls = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u) && c.u.indexOf('00000000-0000-4000-8000-0000007') >= 0; }).length;
  var bigRow0 = (r.body.venues || []).filter(function (v) { return v.id === big; })[0];
  check('400 empty sessions after a real night 160 days ago: listed with its REAL date, for 12 counts (1 window, 7 blocks of 60, 4 halvings)',
    bigCalls === 12 && bigRow0 && bigRow0.days_quiet === 160 && bigRow0.date_unchecked === false && r.body.partial === false, [bigCalls, bigRow0]);
  /* the per-venue cap: 1,300 sessions (also over one 1,000-row page), the real night the oldest, 22 blocks before it */
  qWorld();
  tbl('vp_venues').push({ id: big, name: 'Busy Empty', slug: 'busy-empty', status: 'active', suspended_reason: null, created_at: ago(364) });
  for (var bj = 0; bj < 1300; bj++) tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-0000007' + ('00000' + bj).slice(-5), venue_id: big, opened_at: ago(1 + (1299 - bj) * 0.25), started_at: ago(1 + (1299 - bj) * 0.25), ended_at: null, is_demo: false });
  tbl('vp_players').push({ id: 'bp', session_id: '00000000-0000-4000-8000-000000700000', is_test: false, kicked: false });
  CALLS.length = 0;
  r = await quiet({});
  pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  bigCalls = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u) && c.u.indexOf('00000000-0000-4000-8000-0000007') >= 0; }).length;
  check('a pathological venue stops at its own limit (1 count for its window, then 20 for its date)', bigCalls === 21, bigCalls);
  check('and the whole call stays inside the budget (at most 300 player counts)', pc > 0 && pc <= 300, pc);
  check('and the answer says its date is partial (dates_unchecked 1), every venue decided (unchecked 0)', r.body.partial === true && r.body.dates_unchecked === 1 && r.body.unchecked === 0, [r.body.partial, r.body.dates_unchecked, r.body.unchecked]);
  var bigRow = (r.body.venues || []).filter(function (v) { return v.id === big; })[0];
  check('M1: the venue whose walk could not finish IS listed (its 15 sessions in the window had nobody), not hidden', !!bigRow, (r.body.venues || []).map(function (v) { return v.name; }));
  check('its clock is the first session NOT checked (a lower bound: 307 of the real 325 days, said "date_unchecked"), never its newest session',
    bigRow && bigRow.date_unchecked === true && bigRow.never_played === false && bigRow.days_quiet >= 7 && bigRow.days_quiet < 325, bigRow);
  check('it does not starve the venues after it (Empty Inn, after it by name, still counted and quiet)', !!row(r, 'empty') && row(r, 'empty').never_played === true && row(r, 'empty').date_unchecked === false);
  /* the whole-call budget: 60 venues each needing 6 counts (1 window + 1 block + 4 halvings) = 360, over the 300 */
  qWorld();
  for (var mv = 0; mv < 60; mv++) {
    var mid = vid(60 + mv); tbl('vp_venues').push({ id: mid, name: 'Many ' + ('0' + mv).slice(-2), slug: 'many-' + mv, status: 'active', suspended_reason: null, created_at: ago(300) });
    for (var ms = 0; ms < 25; ms++) tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-000000' + ('0' + mv).slice(-2) + '8' + ('000' + ms).slice(-3), venue_id: mid, opened_at: ago(1 + ms), started_at: ago(1 + ms), ended_at: null, is_demo: false });
    tbl('vp_players').push({ id: 'mp' + mv, session_id: '00000000-0000-4000-8000-000000' + ('0' + mv).slice(-2) + '8024', is_test: false, kicked: false });
  }
  CALLS.length = 0;
  r = await quiet({});
  pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  check('many such venues: the call stops at exactly the 300-count budget', pc === 300, pc);
  var many = (r.body.venues || []).filter(function (v) { return /^Many /.test(v.name); });
  check('M1: all 60 are listed (each had nobody in its 6 sessions inside the window), none hidden by the budget', many.length === 60, many.map(function (v) { return v.name; }));
  var manyOpen = many.filter(function (v) { return v.date_unchecked; });
  check('the ones the budget finished have their real date (25 days); the rest a lower bound (7 to 25 days) said as such',
    manyOpen.length > 0 && many.filter(function (v) { return !v.date_unchecked; }).every(function (v) { return v.days_quiet === 25 && v.last_game === day(25); }) &&
    manyOpen.every(function (v) { return v.days_quiet >= 7 && v.days_quiet <= 25; }), many.map(function (v) { return [v.name, v.days_quiet, v.date_unchecked]; }));
  check('the answer is partial for dates only: no venue undecided', r.body.partial === true && r.body.unchecked === 0 && r.body.dates_unchecked === r.body.venues.filter(function (v) { return v.date_unchecked; }).length, [r.body.unchecked, r.body.dates_unchecked]);
  qWorld();
  FAIL['vp_players:HEAD'] = 1000;
  r = await quiet({});
  FAIL['vp_players:HEAD'] = 0;
  var eF = row(r, 'empty');
  check('every count fails: the 4 venues with sessions in the window are undecided, neither listed nor called busy (unchecked 4)',
    r.status === 200 && r.body.unchecked === 4 && !eF && !row(r, 'solo') && !row(r, 'staff') && !row(r, 'real') && r.body.partial === true, [r.status, r.body.unchecked, r.body.partial]);
  check('S2 reason: every count failed, so the reason is "error" (a blip: refreshing can help)', r.body.unchecked_reason === 'error', r.body.unchecked_reason);
  check('the one venue that needs no count (Bingo Empty: no session, a 0-player report) is still listed', !!row(r, 'bempty') && r.body.count === 1, r.body.venues && r.body.venues.map(function (v) { return v.name; }));

  section('B. Row 949b-fix M1: the review\'s fixtures (no venue hidden by the budget)');
  /* kinds as the review: A busy (a real player in every session), B never had a player (40 empty), C a real night 30 days
     ago then 10 empty, D a real night 60 days ago then 25 empty, E busy with 3 newer empty lobbies. 40 sessions each. */
  function fleet(perKind) {
    DB = {}; CALLS.length = 0;
    var kinds = ['A', 'B', 'C', 'D', 'E'], ids = { A: [], B: [], C: [], D: [], E: [] }, sn = 0;
    kinds.forEach(function (K) {
      for (var i = 0; i < perKind; i++) {
        var id = '00000000-0000-4000-8' + K.charCodeAt(0) + '0-' + ('000000000000' + i).slice(-12);
        ids[K].push(id);
        tbl('vp_venues').push({ id: id, name: 'Fleet ' + K + ' ' + ('00' + i).slice(-3), slug: 'fleet-' + K.toLowerCase() + '-' + i, status: 'active', suspended_reason: null, created_at: ago(364) });
        var days = [], real = {};
        if (K === 'A') { for (var a = 0; a < 40; a++) { days.push(1 + a * 8); real[a] = true; } }
        if (K === 'B') { for (var b2 = 0; b2 < 40; b2++) days.push(1 + b2 * 8); }
        if (K === 'C') { for (var c = 0; c < 10; c++) days.push(2 + c * 2.5); days.push(30); real[10] = true; for (var c2 = 0; c2 < 29; c2++) { days.push(31 + c2 * 10); real[11 + c2] = (c2 % 3 === 0); } }
        if (K === 'D') { for (var d = 0; d < 25; d++) days.push(1 + d * 2.3); days.push(60); real[25] = true; for (var d2 = 0; d2 < 14; d2++) { days.push(61 + d2 * 20); real[26 + d2] = true; } }
        if (K === 'E') { days.push(0.2, 0.5, 0.8); for (var e2 = 0; e2 < 37; e2++) { days.push(1 + e2 * 9); real[3 + e2] = true; } }
        days.forEach(function (dd, j) { sn++; var sid = '00000000-0000-4000-9000-' + ('000000000000' + sn).slice(-12);
          tbl('vp_sessions').push({ id: sid, venue_id: id, opened_at: ago(dd), started_at: ago(dd), ended_at: ago(dd), is_demo: false });
          if (real[j]) tbl('vp_players').push({ id: sid + '-p', session_id: sid, is_test: false, kicked: false }); });
      }
    });
    return ids;
  }
  function tally(r, ids) {
    var listed = {}; ((r.body && r.body.venues) || []).forEach(function (v) { listed[v.id] = v; });
    var o = {}; Object.keys(ids).forEach(function (K) { o[K] = ids[K].filter(function (id) { return listed[id]; }).length; }); return o;
  }
  var FL = fleet(20);
  r = await quiet({});
  pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  var tl = tally(r, FL);
  check('100 venues x 40 sessions: all 60 really quiet venues are listed (was 15: 45 of 60 hidden)', tl.B === 20 && tl.C === 20 && tl.D === 20, tl);
  check('and no busy venue is wrongly listed (A 0, E 0)', tl.A === 0 && tl.E === 0, tl);
  check('the whole call stays at most 300 player counts, the first pass costing ONE count a venue (100)', pc <= 300 && pc >= 100, pc);
  check('every venue decided (unchecked 0); the budget only left some DATES open, said per row', r.body.unchecked === 0 && r.body.dates_unchecked > 0 &&
    r.body.venues.filter(function (v) { return v.date_unchecked; }).length === r.body.dates_unchecked, [r.body.unchecked, r.body.dates_unchecked]);
  var subs = CALLS.length + 1;   // + the admin check (stubbed here)
  check('total database calls for the call stay far under the 1,000 subrequest limit (' + subs + ')', subs < 1000 && subs <= 320, subs);
  var dRows = r.body.venues.filter(function (v) { return FL.D.indexOf(v.id) >= 0; });
  check('a lower-bound date never overstates the quiet spell (D: real night 60 days ago, every row 7 to 60 days)', dRows.every(function (v) { return v.days_quiet >= 7 && v.days_quiet <= 60 && (v.date_unchecked || v.days_quiet === 60); }), dRows.map(function (v) { return v.days_quiet; }));
  FL = fleet(4);
  r = await quiet({});
  tl = tally(r, FL);
  check('today-like scale (20 venues x 40): the 4 venues with 25 empty sessions after a real night 60 days ago are listed, with their real date',
    tl.D === 4 && r.body.venues.filter(function (v) { return FL.D.indexOf(v.id) >= 0 && v.days_quiet === 60 && !v.date_unchecked; }).length === 4, tl);
  check('and every quiet one is listed, no busy one (B 4, C 4, A 0, E 0), nothing unchecked', tl.B === 4 && tl.C === 4 && tl.A === 0 && tl.E === 0 && r.body.partial === false, [tl, r.body.partial]);
  check('S2 reason: nothing unchecked, so no reason (null)', r.body.unchecked === 0 && r.body.unchecked_reason === null, r.body.unchecked_reason);
  /* over the budget in the FIRST pass: 320 busy venues, each one count, then 20 quiet ones */
  DB = {}; CALLS.length = 0;
  for (var ov = 0; ov < 340; ov++) {
    var oid = '00000000-0000-4000-8300-' + ('000000000000' + ov).slice(-12), osid = '00000000-0000-4000-9300-' + ('000000000000' + ov).slice(-12);
    tbl('vp_venues').push({ id: oid, name: 'Over ' + ('00' + ov).slice(-3), slug: 'over-' + ov, status: 'active', suspended_reason: null, created_at: ago(200) });
    tbl('vp_sessions').push({ id: osid, venue_id: oid, opened_at: ago(2), started_at: ago(2), ended_at: ago(2), is_demo: false });
    if (ov < 320) tbl('vp_players').push({ id: osid + '-p', session_id: osid, is_test: false, kicked: false });
  }
  r = await quiet({});
  pc = CALLS.filter(function (c) { return /\/vp_players\?/.test(c.u); }).length;
  check('more venues with sessions in the window than one call can count: stops at 300, the other 40 said "not checked" (unchecked 40)',
    pc === 300 && r.body.unchecked === 40 && r.body.count === 0 && r.body.partial === true, [pc, r.body.unchecked, r.body.count]);
  check('S2 reason: the budget alone left them, so the reason is "budget" (the same venues every refresh)', r.body.unchecked_reason === 'budget', r.body.unchecked_reason);
  CALLS.length = 0; FAIL['vp_players:HEAD'] = 1;
  r = await quiet({});
  FAIL['vp_players:HEAD'] = 0;
  check('S2 reason: one failed count AND the budget: "error" wins (refreshing can still help), 41 unchecked', r.body.unchecked === 41 && r.body.unchecked_reason === 'error', [r.body.unchecked, r.body.unchecked_reason]);

  section('B. Row 949b-fix S1, S2, S4: read errors fail closed; left venues cost nothing');
  qWorld();
  FAIL['vp_sessions:GET'] = 1;
  r = await quiet({});
  FAIL['vp_sessions:GET'] = 0;
  check('S4: the sessions read fails: a 503 in words, never a list (no false alarm, no false all-clear)', r.status === 503 && !r.body.venues && /Could not read the sessions/.test(r.body.error || ''), [r.status, r.body]);
  qWorld();
  FAIL['vp_game_reports:GET'] = 1;
  r = await quiet({});
  FAIL['vp_game_reports:GET'] = 0;
  check('the reports read fails: the same 503 (Bingo Club is not listed as quiet)', r.status === 503 && !r.body.venues, [r.status, r.body && r.body.venues && r.body.venues.map(function (v) { return v.name; })]);
  /* more than 1,000 sessions: 40 busy venues x 100 sessions, the real night the newest (the highest ids) */
  DB = {}; CALLS.length = 0;
  for (var kv = 0; kv < 40; kv++) {
    var kid = '00000000-0000-4000-8400-' + ('000000000000' + kv).slice(-12);
    tbl('vp_venues').push({ id: kid, name: 'Kilo ' + ('0' + kv).slice(-2), slug: 'kilo-' + kv, status: 'active', suspended_reason: null, created_at: ago(300) });
  }
  for (var ks = 0; ks < 100; ks++) for (var kv2 = 0; kv2 < 40; kv2++) {
    var kn = ks * 40 + kv2, ksid = '00000000-0000-4000-9400-' + ('000000000000' + kn).slice(-12);
    tbl('vp_sessions').push({ id: ksid, venue_id: '00000000-0000-4000-8400-' + ('000000000000' + kv2).slice(-12), opened_at: ago(200 - ks * 2), started_at: ago(200 - ks * 2), ended_at: null, is_demo: false });
    if (ks === 99) tbl('vp_players').push({ id: ksid + '-p', session_id: ksid, is_test: false, kicked: false });
  }
  r = await quiet({});
  check('S1: 4,000 sessions (over the 1,000-row page): every page read, so none of the 40 busy venues is listed (was 30 of 40)', r.status === 200 && r.body.count === 0 && r.body.unchecked === 0, [r.status, r.body.count]);
  check('and the read is paged in id order', CALLS.filter(function (c) { return /\/vp_sessions\?.*order=id\.asc.*offset=/.test(c.u); }).length >= 5);
  qWorld();
  var gone = vid(91), arch = vid(92);
  tbl('vp_venues').push({ id: gone, name: 'Gone Tavern', slug: 'gone-tavern', status: 'cancelled', suspended_reason: null, created_at: ago(300) },
                        { id: arch, name: 'Archived Arms', slug: 'archived-arms', status: 'suspended', suspended_reason: 'archived', created_at: ago(300) });
  tbl('vp_sessions').push({ id: '00000000-0000-4000-8000-000000910001', venue_id: gone, opened_at: ago(2), started_at: ago(2), ended_at: ago(2), is_demo: false },
                          { id: '00000000-0000-4000-8000-000000920001', venue_id: arch, opened_at: ago(2), started_at: ago(2), ended_at: ago(2), is_demo: false });
  r = await quiet({});
  check('S2: a cancelled and an archived venue spend no count and are not sent', !CALLS.some(function (c) { return /\/vp_players\?/.test(c.u) && /0000009[12]0001/.test(c.u); }) &&
    !(r.body.venues || []).some(function (v) { return v.id === gone || v.id === arch; }));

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
  check('a venue whose last night was not fully looked for says "or earlier" and why', /W2026-11-01 or earlier/.test(quietLastHtml({ last_game: '2026-11-01', date_unchecked: true })) &&
    /not every session checked for players/.test(quietLastHtml({ last_game: '2026-11-01', date_unchecked: true })) && !/earlier|not every/.test(quietLastHtml({ last_game: '2026-11-01' })));
  check('the table cell draws from quietLastHtml', /'<td class="mono" data-q="Last night with players">'\+quietLastHtml\(v\)\+'<\/td>'/.test(HQ));
  check('the column says Last night with players', /<th>Quiet for<\/th><th>Last night with players<\/th>/.test(HQ));
  var quietUncheckedWords = (new Function(lift(HQ, 'quietUncheckedWords') + '\nreturn quietUncheckedWords;'))();
  check('M2: undecided venues are said in plain words', quietUncheckedWords({ unchecked: 3 }) === '3 venues could not be checked for players, so some quiet venues may be missing. Refresh to try again.' &&
    /^1 venue could not/.test(quietUncheckedWords({ unchecked: 1 })) && quietUncheckedWords({ unchecked: 0 }) === '' && quietUncheckedWords({}) === '');
  check('S2 words: when the budget is the cause, "Too many venues to check in one go", never "Refresh to try again"',
    quietUncheckedWords({ unchecked: 40, unchecked_reason: 'budget' }) === 'Too many venues to check in one go: 40 were not checked.' &&
    quietUncheckedWords({ unchecked: 1, unchecked_reason: 'budget' }) === 'Too many venues to check in one go: 1 was not checked.',
    quietUncheckedWords({ unchecked: 40, unchecked_reason: 'budget' }));
  check('S2 words: a failed count, or an older Worker with no reason, keeps "Refresh to try again"',
    /Refresh to try again\.$/.test(quietUncheckedWords({ unchecked: 3, unchecked_reason: 'error' })) && /Refresh to try again\.$/.test(quietUncheckedWords({ unchecked: 3 })) &&
    quietUncheckedWords({ unchecked: 0, unchecked_reason: 'budget' }) === '');
  /* drawQuiet itself, with the page's helpers stubbed */
  /* Row 949-final2 (S1): the warning and "Good sign" are in #quietMsg ABOVE the table (#quietPanel), never a table cell. */
  var TB = { innerHTML: '' }, MSG = { textContent: '', hidden: true, className: '' }, PANEL = { hidden: false }, PS2 = { quietList: [], quietWarn: '' };
  var EL = { quietRows: TB, quietMsg: MSG, quietPanel: PANEL };
  var drawQuiet = (new Function('$', 'S', 'esc', 'venueById', 'stateBadgeFor', 'quietContacted', 'cxWhen', 'detailHtml', 'quietLastHtml',
    lift(HQ, 'quietMsg') + '\n' + lift(HQ, 'drawQuiet') + '\nreturn drawQuiet;'))(function (id) { return EL[id] || null; }, PS2, function (x) { return String(x); }, function () { return null; },
    function () { return 'Active'; }, function () { return null; }, function (x) { return x; }, function () { return ''; }, quietLastHtml);
  drawQuiet();
  check('an empty list with every venue checked is still "Good sign", in the block above the table, and the empty table goes',
    /Good sign/.test(MSG.textContent) && MSG.hidden === false && !/warn/.test(MSG.className) && TB.innerHTML === '' && PANEL.hidden === true, [MSG.textContent, MSG.className, PANEL.hidden]);
  PS2.quietWarn = quietUncheckedWords({ unchecked: 20 });
  drawQuiet();
  check('M2: every count failed (empty list, 20 not checked): the warning, NEVER "Good sign"', !/Good sign/.test(MSG.textContent + TB.innerHTML) && /20 venues could not be checked for players/.test(MSG.textContent) && /warn/.test(MSG.className), [MSG.textContent, TB.innerHTML]);
  PS2.quietList = [{ id: 'x1', name: 'Some Pub', days_quiet: 9, last_game: '2026-11-19' }];
  drawQuiet();
  check('a part list: the warning is in the block above, and the table is shown under it with the rows', /could not be checked/.test(MSG.textContent) && MSG.hidden === false && PANEL.hidden === false && /Some Pub/.test(TB.innerHTML), [MSG.textContent, PANEL.hidden]);
  check('phone width: and the warning is NOT in a table cell (a 560 px table at 390 px needs a sideways swipe)', !/could not be checked/.test(TB.innerHTML), TB.innerHTML.slice(0, 200));
  PS2.quietWarn = ''; drawQuiet();
  check('phone width: nothing to warn about: the block is hidden and the table shown', MSG.hidden === true && MSG.textContent === '' && PANEL.hidden === false, [MSG.hidden, PANEL.hidden]);
  check('phone width: the block sits ABOVE the table in the page, and Quiet errors go there too (not a table cell)',
    HQ.indexOf('<div id="quietMsg" class="empty qmsg" role="status" hidden></div>\n    <div class="panel" id="quietPanel">') > 0 &&
    /if\(res\.error\)\{ tb\.innerHTML=''; quietMsg\(res\.error, true, false\); /.test(HQ) &&
    /\.catch\(function\(\)\{ tb\.innerHTML=''; quietMsg\("Could not load that just now\.", true, false\); /.test(HQ));
  PS2.quietWarn = ''; PS2.quietList = [{ id: 't1', name: 'Test Bravo', days_quiet: 9, test: true }, { id: 'h1', name: 'The Mini Bar', days_quiet: 9, house: true }, { id: 'r1', name: 'Real Pub', days_quiet: 9 }];
  drawQuiet();
  check('S3: with Show test venues, a test row says test and a house row says house; a real row neither', /Test Bravo<\/b><div class="qstate">Active <span class="vt">test<\/span>/.test(TB.innerHTML) &&
    /The Mini Bar<\/b><div class="qstate">Active <span class="vt">house<\/span>/.test(TB.innerHTML) && !/Real Pub<\/b><div class="qstate">Active <span class="vt">/.test(TB.innerHTML), TB.innerHTML.slice(0, 600));
  /* Row 949-shoulds (review 949-final2 S-A): under 560 px the rows stack; each stacked cell names itself. */
  check('S-A: each Quiet row names its cells for the stacked phone layout (Quiet for, Last night with players)',
    (TB.innerHTML.match(/<td class="mono" data-q="Quiet for">/g) || []).length === 3 && (TB.innerHTML.match(/<td class="mono" data-q="Last night with players">/g) || []).length === 3, TB.innerHTML.slice(0, 400));
  var QCSS = (/@media \(max-width:560px\)\{\n    \.qtable\{min-width:0\}[\s\S]*?\n  \}\n/.exec(HQ) || [''])[0];
  check('S-A: under 560 px the Quiet table drops its 560 px floor, hides the heading row and stacks rows and cells; a hidden History row stays hidden',
    QCSS.indexOf('.qtable thead{display:none}') > 0 && QCSS.indexOf('.qtable tr:not([hidden]),.qtable tr:not([hidden]) > td{display:block;width:auto}') > 0 &&
    QCSS.indexOf('.qtable td[data-q]::before{content:attr(data-q) ": ";') > 0 && !/\.qtable tr\{display/.test(QCSS), QCSS.slice(0, 200));
  /* Row 949-final2 (review 949b-fix S3): the Quiet TAB BADGE during a count outage, through the real setTabBadge. */
  var SP = null, BTN = { querySelector: function () { return SP; }, appendChild: function (x) { SP = x; } };
  var FAKEDOC = { querySelector: function (q) { return /data-pane="quiet"/.test(q) ? BTN : null; },
    createElement: function () { var at = {}; return { className: '', textContent: '', hidden: false, setAttribute: function (k, v) { at[k] = v; }, getAttribute: function (k) { return at[k]; } }; } };
  var setTabBadge = (new Function('document', lift(HQ, 'setTabBadge') + '\nreturn setTabBadge;'))(FAKEDOC);
  var quietUnsure = (new Function(lift(HQ, 'quietUnsure') + '\nreturn quietUnsure;'))();
  function badgeOf(n, res) { SP = null; setTabBadge('quiet', n, quietUnsure(res)); return SP.hidden ? 'hidden' : SP.textContent; }
  check('S3 badge: all checked, 3 to chase: "3"; none to chase: hidden (as before)', badgeOf(3, { unchecked: 0 }) === '3' && badgeOf(0, {}) === 'hidden', [badgeOf(3, { unchecked: 0 }), badgeOf(0, {})]);
  check('S3 badge: 3 to chase and some venues not checked: "3+" (at least 3)', badgeOf(3, { unchecked: 5 }) === '3+', badgeOf(3, { unchecked: 5 }));
  check('S3 badge: nothing listed because every count failed: "?", shown, never empty or 0', badgeOf(0, { unchecked: 20 }) === '?', badgeOf(0, { unchecked: 20 }));
  check('S3 badge: over 99 stays "99+"; the label says some could not be checked', badgeOf(150, { unchecked: 2 }) === '99+' && /could not be checked/.test(SP.getAttribute('aria-label')) && /^at least 150/.test(SP.getAttribute('aria-label')));
  check('S3 badge: BOTH Quiet badge writers pass the unchecked marker (page load and the tab)',
    (HQ.match(/setTabBadge\("quiet", [^\n]*, quietUnsure\(res\)\);/g) || []).length === 2 && (HQ.match(/setTabBadge\("quiet",/g) || []).length === 6);
  /* Row 949-shoulds (review 949-final2 S-B): the whole route failing is "?" in BOTH writers, never no badge. */
  check('S-B: page load: a Quiet route error or no answer, and a thrown read, both paint "?" (setTabBadge with 0, unsure)',
    /var res=both\[0\]; if\(!res \|\| res\.error\)\{ setTabBadge\("quiet", 0, true\); return; \}/.test(HQ) && /\}\)\.catch\(function\(\)\{ setTabBadge\("quiet", 0, true\); \}\);/.test(HQ));
  check('S-B: opening the tab: a route error and a thrown read paint "?" too, for a login that may read the list',
    /quietMsg\(res\.error, true, false\); if\(canBilling\(\)\) setTabBadge\("quiet", 0, true\); return; \}/.test(HQ) &&
    /quietMsg\("Could not load that just now\.", true, false\); if\(canBilling\(\)\) setTabBadge\("quiet", 0, true\); \}\);/.test(HQ));
  check('S-B: "?" is what setTabBadge paints for nothing counted while unsure (shown, with words for a screen reader)', badgeOf(0, { unchecked: 1 }) === '?' && /an unknown number/.test(SP.getAttribute('aria-label')));
  check('the count line says how many were not checked, never "all busy" then', /if\(S\.quietWarn\) \$\("quietCount"\)\.textContent = \(list\.length \? \$\("quietCount"\)\.textContent : "none found"\) \+ " \(" \+ \(parseInt\(res\.unchecked,10\)\|\|0\) \+ " not checked\)";/.test(HQ));

  print('');
  print(fails ? ('FAILED ' + fails + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); fails++; print('FAILED ' + fails + ' of ' + ran); });
drainMicrotasks();
