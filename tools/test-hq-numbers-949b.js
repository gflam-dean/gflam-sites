/* HQ NUMBERS TELL THE TRUTH, PART 2 (row 949b, HQ numbers audit reports/hq-numbers-audit-28nov.md, 28 Nov 2026).

   FINDING 5 (MUST). HQ > Feedback's totals (Loved it / Good / Not for me) had no test filter at all: 4 of the 7 November
   ratings were Test Alpha and Test Bravo, and HQ read them as player sentiment. Now POST /admin/feedback uses the ONE rule
   row 949 gave Insights (vprTestVenueIds: a test slug or name, the homepage rule vpbTrustedVenueIsReal, or marked test in
   HQ; and HQ's house venues, ours, from the same read): with all venues, test and house venues are out of the totals, the
   per-venue lines and the notes, and counted on their own line; one picked venue is shown whole (as Insights shows one
   venue's own weeks); HQ's "Show test venues" puts them all back. What a venue sees about its own feedback is not touched.

   This suite RUNS the real billing Worker (tools/rig-billing-worker.js: fake PostgREST) and the real vp-feedback-hq.js.
   Fixed dates only, never the clock.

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
function REQ(body) { return { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function () { return ''; } }, url: 'https://api.example/x' }; }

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
async function fbRoute(body) { var r = await vpaHandleFeedbackHq(REQ(Object.assign({ month: '2026-11' }, body || {})), ENV, J); return r; }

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

  print('');
  print(fails ? ('FAILED ' + fails + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); fails++; print('FAILED ' + fails + ' of ' + ran); });
drainMicrotasks();
