/* HIDE THE EIGHT SUSPENDED TEST VENUES, NEVER DELETE (INBOX 914, 27 Nov 2026; Dean chose "Hide all 8").

   The Average Joe, Praze The Roof Sports Bar, The Anchor Hotel, test2, Test, Not jess, Riverside Bowls Club and Wellshot Hotel are
   suspended venues that were tests. The marker is the one HQ already has (NO MIGRATION): a reversible vp_admin_audit row,
   venue_marked_test / venue_unmarked_test, newest wins, read by HQ (isTest / hideAsTest) and by the Worker (vprTestVenueIds).
   This suite RUNS the shipped HQ functions lifted from hq.html (the Venues filters, the headline counts, the billing "Payments that
   need a look" list and its suspended count, the "Needs a state" filter) and the Worker's vprTestVenueIds, on a fake list of the
   eight (marked) beside real venues (not marked, some suspended): a marked venue is absent from the past/suspended/archived lists,
   the counts and the payments list; an UNMARKED suspended venue still appears everywhere; marking and unmarking only ever insert
   audit rows (nothing is deleted or patched); "Show test venues" brings them all back.

   Run from the repo root:  jsc tools/test-hide-test-venues-914.js */
var HQ = readFile('venueplay/app/hq.html');
var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 300))); } }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}

var EIGHT = ['The Average Joe', 'Praze The Roof Sports Bar', 'The Anchor Hotel', 'test2', 'Test', 'Not jess', 'Riverside Bowls Club', 'Wellshot Hotel'];
var VENUES = EIGHT.map(function (n, i) { return { id: 't' + i, name: n, slug: n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), status: 'suspended', suspended_reason: null, au_state: null, group_id: null, founding_id: null }; });
// Real venues, NOT marked: one active, one SUSPENDED (a real customer who is paused), one archived, one with no state.
VENUES.push({ id: 'r1', name: 'Tugun Bowls Club', slug: 'tugun', status: 'active', au_state: 'QLD', group_id: null });
VENUES.push({ id: 'r2', name: 'Real Paused Pub', slug: 'real-paused', status: 'suspended', suspended_reason: 'unpaid', au_state: 'QLD', group_id: null });
VENUES.push({ id: 'r3', name: 'Old Gone Pub', slug: 'old-gone', status: 'suspended', suspended_reason: 'archived', au_state: 'NSW', group_id: null });
VENUES.push({ id: 'r4', name: 'No State Inn', slug: 'no-state', status: 'active', au_state: null, group_id: null });

/* ---- the audit rows exactly as HQ reads them: newest first ---- */
var AUDIT = EIGHT.map(function (n, i) { return { action: 'venue_marked_test', target: 'venue:t' + i, created_at: '2026-11-27T0' + (i % 9) + ':00:00Z' }; }).reverse();
var S = { venues: VENUES, vFilter: 'all', vSearch: '', showTest: false, loaded: true, prospectsKnown: true, testFlag: {}, live: {}, groups: [], cancelling: {}, health: [] };
var els = {};
function $(id) { return els[id] || (els[id] = { textContent: '', innerHTML: '' }); }
var HQFN = new Function('S', '$', 'window', 'esc', 'cxWhen', 'needsStateStub',
  lift(HQ, 'cxVenueId') + '\n' + lift(HQ, 'isArchived') + '\n' + lift(HQ, 'isTest') + '\n' + lift(HQ, 'isTestAny') + '\n' + lift(HQ, 'hideAsTest') + '\n' + lift(HQ, 'venueById') + '\n' +
  lift(HQ, 'hideAsTestId') + '\n' + lift(HQ, 'loadTestFlags') + '\n' + lift(HQ, 'isFailedCardEnding') + '\n' + lift(HQ, 'hasLeft') + '\n' + lift(HQ, 'isCancelling') + '\n' + lift(HQ, 'needsState') + '\n' +
  'var LEFT_REASONS = ["ended", "cancelled", "archived", "archived_cancelling"];\n' +
  'function isProspect(){ return false; }\n' + lift(HQ, 'venuePasses') + '\n' + lift(HQ, 'renderStats') + '\n' + lift(HQ, 'renderHealth') + '\n' +
  /* Row 949: renderStats now also asks the one test rule by name, the house mark and the Stripe split (a staff-shaped S here, so no read). */
  ((/\n  var VP_TEST_SLUG_RE = [^\n]*\n/.exec(HQ) || [''])[0]) + ((/\n  var VP_TEST_FIXTURE_SLUGS = [^\n]*\n/.exec(HQ) || [''])[0]) + ['testByName', 'isHouse', 'notCustomer', 'ownVenue', 'ownVenueId', 'quietListFrom', 'canBilling', 'billStateOf', 'billStateFromStripe', 'payWords', 'billLoadFor'].map(function (n) { return lift(HQ, n); }).join('\n') + '\n' +
  'return { loadTestFlags: loadTestFlags, venuePasses: venuePasses, renderStats: renderStats, renderHealth: renderHealth, hideAsTestId: hideAsTestId, isTest: isTest, quietListFrom: quietListFrom };');
var F = HQFN(S, $, {}, function (x) { return String(x); }, function (x) { return String(x); });
function listed(filter, search) { S.vFilter = filter; S.vSearch = search || ''; return VENUES.filter(function (v) { return F.venuePasses(v); }).map(function (v) { return v.id; }); }
function countIn(ids, prefix) { return ids.filter(function (i) { return i.charAt(0) === prefix; }).length; }

/* 0. BEFORE ANY MARK: the eight are visible (this is Dean's complaint), so the checks below are not vacuous. */
F.loadTestFlags([]);
var before = listed('suspended');
/* Row 949-shoulds (audit finding 4): "Test" is a test BY NAME, so the lists hide it even unmarked (the numbers already did).
   The other seven have ordinary names (test2 is not "test" as a word), so only the mark can hide them. */
check('before marking, the seven suspended venues with ordinary names ARE on the Suspended list (the problem is real); "Test" is already hidden by its name',
  countIn(before, 't') === 7 && before.indexOf('t4') < 0 && before.indexOf('r2') >= 0, before);
var beforeStat = (F.renderStats(), $('stSusp').textContent);
check('before marking, the headline suspended count includes the seven (not "Test", by name)', beforeStat === 8, beforeStat);

/* 1. MARKED: the eight leave every list and count. */
F.loadTestFlags(AUDIT);
check('the eight are read as test venues', EIGHT.every(function (n, i) { return F.isTest(VENUES[i]); }) && !F.isTest(VENUES[8]) && !F.isTest(VENUES[9]));
var filters = ['all', 'suspended', 'archived', 'cancelled', 'cancelling', 'grouped', 'independent', 'live'];
filters.forEach(function (f) { var ids = listed(f); check('"' + f + '" lists none of the eight', countIn(ids, 't') === 0, ids); });
check('"Suspended" still lists the real paused venue (UNMARKED, not hidden)', listed('suspended').indexOf('r2') >= 0 && listed('suspended').length === 1, listed('suspended'));
check('"Archived" still lists the real archived venue', listed('archived').join() === 'r3', listed('archived'));
check('"All venues" still lists the real active ones', listed('all').indexOf('r1') >= 0 && listed('all').indexOf('r4') >= 0 && listed('all').indexOf('r2') >= 0);
check('"Cancelled" (the past-venues list) still lists the real archived venue and none of the eight', listed('cancelled').join() === 'r3', listed('cancelled'));
check('a search for a marked name finds nothing while they are hidden', listed('all', 'anchor').length === 0 && listed('suspended', 'test2').length === 0);
check('"Needs a state" lists the real no-state venue and none of the eight (they have no state)', listed('needsstate').join() === 'r4', listed('needsstate'));
check('"Test venues" is where they are, all eight', listed('test').length === 8 && countIn(listed('test'), 't') === 8, listed('test'));
F.renderStats();
check('headline suspended count is now only the real paused venue', $('stSusp').textContent === 1, $('stSusp').textContent);
check('headline Customer venues count is the two real active ones plus the paused one', $('stVenues').textContent === 3, $('stVenues').textContent);

/* 2. THE BILLING "Payments that need a look" LIST AND ITS SUSPENDED COUNT. */
// Rule (Dean, 11 Dec 2026, replaces row 914's "a bad line always shows"): a test or house venue is NEVER on the payments
// panel or in its counts, even with a bad (failed, unpaid extras) line; its lines sit in one collapsed fold at the bottom.
S.health = VENUES.map(function (v, i) { return { key: 'venue:' + v.id, venue: v.name, venue_id: v.id, state: (v.id === 't3' ? 'bad' : (i % 2 && i >= 8 ? 'bad' : 'ok')), status: 'x', failures: 1, history: [] }; });
S.health.push({ key: 'account:zz', venue: 'Unknown customer', venue_id: null, state: 'bad', status: 'x', history: [] });   // no venue: must stay
S.healthAll = true; S.healthTestOpen = false; F.renderHealth();
var html = $('healthList').innerHTML;
check('the payments list shows none of the marked venues, not even test2 with a BAD (unpaid) line', EIGHT.every(function (n) { return html.indexOf('>' + n + '<') < 0; }), html.slice(0, 300));
check('it still shows the real venues and an account line with no venue', html.indexOf('Tugun Bowls Club') >= 0 && html.indexOf('Real Paused Pub') >= 0 && html.indexOf('Unknown customer') >= 0);
check('its "suspended venues" figure is the real paused venue only (a marked one with a bad line is not counted)', /suspended venues: <b>1<\/b>/.test(html), html.slice(0, 300));
check('its "with any payment on record" figure is real venues (4) + account (1), no marked line', / 5 with any payment on record/.test(html), html.slice(0, 300));
check('the marked venues are folded into ONE collapsed line at the bottom: "Show test and house venues (8)", and it says billing is unchanged',
  /data-htest="1" aria-expanded="false">Show test and house venues \(8\)<\/button>/.test(html) && /never changes its billing/.test(html) && html.indexOf('data-htest') > html.lastIndexOf('data-hkey="venue:r'), html.slice(-500));
S.healthAll = false; F.renderHealth();
var htmlBad = $('healthList').innerHTML;
var nBad = S.health.filter(function (l) { return l.state === 'bad' && !/^t/.test(String(l.venue_id || '')); }).length;
check('the default "need a look" list and its count leave out the marked venue with a bad line', htmlBad.indexOf('>test2<') < 0 && new RegExp('<b>' + nBad + '</b> venues? need').test(htmlBad), htmlBad.slice(0, 300));
S.healthTestOpen = true; F.renderHealth();
var htmlOpen = $('healthList').innerHTML;
check('opening the fold shows their lines (greyed), test2 with its bad line among them, and the counts above do not move',
  htmlOpen.indexOf('>test2<') > htmlOpen.indexOf('data-htest') && htmlOpen.indexOf('>Wellshot Hotel<') > htmlOpen.indexOf('data-htest') && new RegExp('<b>' + nBad + '</b> venues? need').test(htmlOpen) && /Hide test and house venues/.test(htmlOpen), htmlOpen.slice(-400));
S.healthTestOpen = false; S.healthAll = true;
F.loadTestFlags([]); F.renderHealth();
/* Review 12 Dec 2026 (S1): Billing health no longer hides by NAME ("Test Match Hotel" is a real pub): only the Mark as test tick,
   the house mark and our fixtures (test-alpha, test-bravo, test-charlie) fold a line away. */
check('UNMARKED (undo), all eight come back on the payments list and the count, "Test" too (a name alone never hides money), and there is no fold', /suspended venues: <b>9<\/b>/.test($('healthList').innerHTML) && $('healthList').innerHTML.indexOf('Wellshot Hotel') >= 0 && $('healthList').innerHTML.indexOf('>Test<') >= 0 && !/data-htest/.test($('healthList').innerHTML), $('healthList').innerHTML.slice(0, 300));
F.loadTestFlags([{ action: 'venue_marked_house', target: 'venue:r2', created_at: '2026-12-11T00:00:00Z' }]); F.renderHealth(); F.renderStats();
var savedHealth = S.health;
F.loadTestFlags(AUDIT);
S.health = [{ key: 'account:mix', venue: 'Mixed Account', venue_id: 't0', venue_ids: ['t0', 'r1'], state: 'bad', status: 'x', failures: 1, history: [] },
            { key: 'account:ours', venue: 'All Ours Account', venue_id: 't0', venue_ids: ['t0', 't1'], state: 'bad', status: 'x', failures: 1, history: [] },
            { key: 'account:fix', venue: 'Fixture Account', venue_id: 'fx', venue_ids: ['fx'], state: 'bad', status: 'x', failures: 1, history: [] }];
VENUES.push({ id: 'fx', name: 'Test Alpha', slug: 'test-alpha', status: 'active', au_state: 'QLD', group_id: null });
S.healthAll = false; S.healthTestOpen = false; F.renderHealth();
var mixH = $('healthList').innerHTML;
VENUES.pop();
check('review S1: an account line whose venues are not ALL ours stays on the panel (its first venue being a test does not fold it); one whose venues are all marked, or our Test Alpha fixture, folds',
  mixH.indexOf('>Mixed Account<') >= 0 && mixH.indexOf('>All Ours Account<') < 0 && mixH.indexOf('>Fixture Account<') < 0 && /<b>1<\/b> venue needs a look/.test(mixH) && /test and house venues \(2\)/.test(mixH), mixH.slice(0, 400));
S.health = savedHealth; S.healthAll = true; F.loadTestFlags([]);
var Q = { venues: [{ id: 't0', days_quiet: 20 }, { id: 'r2', days_quiet: 20 }, { id: 'r1', days_quiet: 20 }, { id: 't4', days_quiet: 20 }] };
F.loadTestFlags([{ action: 'venue_marked_house', target: 'venue:r2', created_at: '2026-12-11T00:00:00Z' }].concat(AUDIT));
S.showTest = true;
var q11 = F.quietListFrom(Q).map(function (v) { return v.id; });
S.showTest = false;
check('Quiet (Dean, 11 Dec 2026): a house venue and test venues (marked or by name) are never on it, even with Show test venues on', q11.join() === 'r1', q11);
F.loadTestFlags([{ action: 'venue_marked_house', target: 'venue:r2', created_at: '2026-12-11T00:00:00Z' }]); F.renderHealth(); F.renderStats();
check('a HOUSE venue (ours, not a test) is off the payments panel and both suspended counts too (the headline also still hides "Test" by name, as before)', $('healthList').innerHTML.indexOf('Real Paused Pub') < 0 && /suspended venues: <b>8<\/b>/.test($('healthList').innerHTML) && $('stSusp').textContent === 7, [$('healthList').innerHTML.slice(0, 200), $('stSusp').textContent]);
F.loadTestFlags(AUDIT);

/* 3. "SHOW TEST VENUES" BRINGS THEM ALL BACK (nothing is ever invisible). */
S.showTest = true;
check('with Show test venues on, Suspended lists all nine again', listed('suspended').length === 9, listed('suspended'));
check('and Needs a state lists them (they have no state)', countIn(listed('needsstate'), 't') === 8);
F.renderHealth();
check('but never the payments panel (Dean, 11 Dec 2026): only in its fold', $('healthList').innerHTML.indexOf('The Anchor Hotel') < 0 && /Show test and house venues \(8\)/.test($('healthList').innerHTML), $('healthList').innerHTML.slice(0, 300));
S.showTest = false;

/* 4. UNMARK WINS WHEN NEWER; the newest row decides (reversible). */
var undo = [{ action: 'venue_unmarked_test', target: 'venue:t3', created_at: '2026-11-28T01:00:00Z' }].concat(AUDIT);
F.loadTestFlags(undo);
check('a newer unmark puts one venue back on the Suspended list, the other seven stay hidden', listed('suspended').indexOf('t3') >= 0 && countIn(listed('suspended'), 't') === 1, listed('suspended'));
F.loadTestFlags(AUDIT);

/* 5. THE WORKER SIDE: monthly report/news use the same marks; names the old rule missed (test2, Not jess, the pubs) are caught by the mark. */
var WFN = new Function('vpaSelectAll', 'VPB_TEST_SLUG_RE',
  lift(WSRC, 'vpbTrustedVenueIsReal') + '\nasync ' + lift(WSRC, 'vprTestVenueIds') + '\nreturn vprTestVenueIds;');
var rows = AUDIT.slice();
var tv = WFN(function () { return Promise.resolve(rows); }, /(^|-)test(-|$)/i);
var got = null; tv({}, VENUES).then(function (s) { got = s; });
if (typeof drainMicrotasks === 'function') { drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); }
check('the Worker treats all eight as test venues (test2 and the pubs by the mark, not by name)', !!got && EIGHT.every(function (n, i) { return got.has('t' + i); }), got && Array.from(got));
check('and no real unmarked venue (active, paused, archived, no state)', !!got && !got.has('r1') && !got.has('r2') && !got.has('r3') && !got.has('r4'));

/* 6. HIDE NEVER DELETES: the mark is an audit INSERT; nothing in the mark path deletes or patches a venue. */
var markBtn = HQ.slice(HQ.indexOf('var tf=e.target.closest("button[data-testflag]")'), HQ.indexOf('var pcb=e.target.closest("button[data-pcsave]")'));
check('the Mark as a test venue button only posts an audit row (venue_marked_test / venue_unmarked_test) through /admin/audit', /workerPost\("\/admin\/audit"/.test(markBtn) && /venue_unmarked_test/.test(markBtn) && /venue_marked_test/.test(markBtn) && !/delete|\.update\(|\.remove\(|PATCH/i.test(markBtn), markBtn.slice(0, 200));
var auditFn = lift(WSRC, 'vpaHandleAudit');
check('the Worker audit handler is insert-only', /vpaInsert\(env, 'vp_admin_audit'/.test(auditFn) && !/vpaDelete|DELETE|PATCH|vpaUpdate/.test(auditFn));
check('both actions are on the HQ allow-list', /VPA_HQ_AUDIT_ACTIONS[\s\S]{0,1200}'venue_marked_test', 'venue_unmarked_test'/.test(WSRC));
check('the venue_kind list was NOT widened (no second marker)', /const VPA_VENUE_KINDS = \['pub', 'hotel', 'club', 'rsl', 'charity', 'association', 'other'\];/.test(WSRC));

/* 7. ROW 949-SHOULDS (HQ numbers audit finding 4): ONE TEST RULE FOR THE LISTS TOO. A venue that is a test by its name or slug
   (testByName, the Worker's rule) is off every list the mark hides it from, with no mark; "Test venues" finds it; Show test
   venues brings it back; a house venue stays on the lists. */
S.venues = VENUES.concat([
  { id: 'n1', name: 'Test Bravo Bar', slug: 'test-bravo-bar', status: 'active', au_state: 'QLD', group_id: null },
  { id: 'n2', name: 'Sarahs Place', slug: 'sarahs-test-bar', status: 'suspended', suspended_reason: 'unpaid', au_state: 'NSW', group_id: null },
  { id: 'n3', name: 'The Contest Hotel', slug: 'the-contest-hotel', status: 'active', au_state: 'QLD', group_id: null },
  { id: 'h9', name: 'The Mini Bar', slug: 'the-mini-bar', status: 'active', au_state: 'QLD', group_id: null }]);
var VENUES_ALL = S.venues;
function listedAll(filter) { S.vFilter = filter; S.vSearch = ''; return VENUES_ALL.filter(function (v) { return F.venuePasses(v); }).map(function (v) { return v.id; }); }
F.loadTestFlags(AUDIT.concat([{ action: 'venue_marked_house', target: 'venue:h9', created_at: '2026-11-20T00:00:00Z' }]));
check('949-shoulds: a test-named venue (Test Bravo Bar) and a test-slugged one (sarahs-test-bar) are off All venues and Suspended with no mark',
  listedAll('all').indexOf('n1') < 0 && listedAll('suspended').indexOf('n2') < 0 && listedAll('all').indexOf('n2') < 0, [listedAll('all'), listedAll('suspended')]);
check('949-shoulds: a lookalike that is not a test (The Contest Hotel) and a house venue (The Mini Bar) stay on All venues',
  listedAll('all').indexOf('n3') >= 0 && listedAll('all').indexOf('h9') >= 0, listedAll('all'));
check('949-shoulds: "Test venues" lists the marked eight AND the two test by name, and not the lookalike or the house venue',
  listedAll('test').length === 10 && listedAll('test').indexOf('n1') >= 0 && listedAll('test').indexOf('n2') >= 0 && listedAll('test').indexOf('n3') < 0 && listedAll('test').indexOf('h9') < 0, listedAll('test'));
check('949-shoulds: hideAsTestId (billing health, usage) hides a test-named venue too', F.hideAsTestId('n1') === true && F.hideAsTestId('n3') === false && F.hideAsTestId('h9') === false);
S.health = [{ key: 'venue:n2', venue: 'Sarahs Place', venue_id: 'n2', state: 'ok', status: 'x', failures: 0, history: [] },
            { key: 'venue:n3', venue: 'The Contest Hotel', venue_id: 'n3', state: 'ok', status: 'x', failures: 0, history: [] }];
S.healthAll = true; F.renderHealth();
check('review 12 Dec S1: the payments list keeps a venue that is test only by its slug or name (never marked), and the lookalike', $('healthList').innerHTML.indexOf('Sarahs Place') >= 0 && $('healthList').innerHTML.indexOf('The Contest Hotel') >= 0, $('healthList').innerHTML.slice(0, 300));
S.showTest = true;
check('949-shoulds: Show test venues brings the test-named ones back on All venues and Suspended', listedAll('all').indexOf('n1') >= 0 && listedAll('suspended').indexOf('n2') >= 0, [listedAll('all'), listedAll('suspended')]);
S.showTest = false;
check('949-shoulds: a test-named venue that is not marked says why it is treated as a test ("Test by name") on its Venues row',
  /\(isTest\(v\) \? ' <span class="badge gold">Test<\/span>' : \(testByName\(v\) \? ' <span class="badge gold" title="[^"]*">Test by name<\/span>' : ''\)\)/.test(HQ));
check('949-shoulds: the TV types count leaves out a test by name too (the one rule), and a house venue (11 Dec 2026)', /tvTypesSummary\(all, function\(id\)\{ return !!\(S\.testFlag && S\.testFlag\[id\]\) \|\| testByName\(venueById\(id\)\) \|\| ownVenueId\(id\); \}, Date\.now\(\)\)/.test(HQ));
check('949-shoulds: every list asks ONE function (hideAsTest -> isTestAny = mark or name); nothing else hides by the mark alone',
  /function isTestAny\(v\)\{ return isTest\(v\) \|\| testByName\(v\); \}\n  function hideAsTest\(v\)\{ return !S\.showTest && isTestAny\(v\); \}/.test(HQ) && /if\(S\.vFilter==="test"\) return isTestAny\(v\);/.test(HQ));
S.venues = VENUES; F.loadTestFlags(AUDIT);

print((fails ? 'FAILED ' + fails + ' of ' : 'ALL ') + ran + ' checks' + (fails ? '' : ' passed'));
