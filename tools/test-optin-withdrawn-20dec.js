/* A PLAYER WHO UNTICKS THE VENUE'S BOX IS OFF THAT VENUE'S LISTS (playerdata breaker, 20 Dec 2026, M1; review r1 M1 M2).
   A returning phone sees the venue's offers box with its CURRENT answer (ticked, vp-consent.js) and can untick it. The game
   Worker keeps that "no" as a vp_player_consents row, but the older vp_players row still says marketing_optin true and
   v_vp_player_optins lists it, so the venue's export, HQ's and the purchase raffle export kept handing the person over.

   THE RULE (review r1): a "no" is a WITHDRAWAL only when it is an UNTICK: the same profile (known_id) said YES to that venue
   before it. A box drawn fresh and left alone also sends "no" (a new browser, a first game after a coaster or raffle opt-in,
   a stranger typing someone's number): that is not a withdrawal and removes nobody. At the same instant a "no" wins.
   WHO IS REMOVED: only rows LINKED to that profile (vp_players.known_id, vp_captures.known_id, migration 215; a purchase raffle
   entrant through its member capture, or by the profile's own mobile, since an entrant has no profile link), at that venue,
   opted in no later than the untick. A row with no link is never guessed at by name, email or a typed number: it stays.
   A failed read refuses the file with a 503; a missing table or link column (before 202 / 215) is exactly as before.
   RUNS the real vpaOptinCsv, vpbOptinExport, vpaHandleAdminOptinExport and vpbPurchaseRaffleExport on tools/rig-billing-worker.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-optin-withdrawn-20dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
/* jsc has no URL; HQ's route reads venue_id / founding_id from the query (the shim tools/test-account-manager.js uses). */
if (typeof URL === 'undefined') URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (x) { var i = x.indexOf('='); sp[decodeURIComponent(x.slice(0, i))] = decodeURIComponent(x.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
vpaRequireAdmin = async function () { return { id: 'admin-1', label: 'Dean', role: 'owner' }; };
var A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
var VEN = [{ id: A, name: 'The Royal' }, { id: B, name: 'The Anchor' }];
var T0 = '2026-10-25T10:00:00Z', T1 = '2026-11-01T10:00:00Z', T2 = '2026-11-08T10:00:00Z', T3 = '2026-11-15T10:00:00Z';
var n = 0;
function pl(venue, f) { n++; return Object.assign({ id: 'p' + n, session_id: 's-' + venue, marketing_optin: true, known_id: null }, f); }
function cp(venue, f) { n++; return Object.assign({ id: 'c' + n, venue_id: venue, marketing_optin: true, during_game: true, known_id: null }, f); }
function world() {
  DB = {}; n = 0;
  DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }, { id: B, name: 'The Anchor', founding_id: 'f1' }];
  DB.vp_sessions = [{ id: 's-' + A, venue_id: A }, { id: 's-' + B, venue_id: B }];
  DB.vp_players = [
    pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin_at: T1, known_id: 'k-alan' }),   // real untick
    pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin: false, marketing_optin_at: null, known_id: 'k-alan' }),
    pl(A, { first_name: 'Ben', email: 'ben@example.com.au', mobile: '+61412000002', marketing_optin_at: T1, known_id: 'k-ben1', date_of_birth: '1980-05-05' }),      // P1 new browser
    pl(A, { first_name: 'Cy', email: 'cy@example.com.au', mobile: '+61412000003', marketing_optin_at: T1, known_id: 'k-cy' }),          // P3 a stranger types his number
    pl(A, { first_name: 'Dee', email: 'dee@example.com.au', mobile: '+61412000004', marketing_optin_at: T1, known_id: 'k-dee' }),       // yes, no, yes
    pl(A, { first_name: 'Eve', email: 'eve@example.com.au', mobile: '+61412000005', marketing_optin_at: T1, known_id: 'k-eve' }),       // no at A only
    pl(B, { first_name: 'Eve', email: 'eve.b@example.com.au', mobile: '+61412000005', marketing_optin_at: T1, known_id: 'k-eve' }),
    pl(A, { first_name: 'Fay', email: 'fay@example.com.au', mobile: '+61412000006', marketing_optin_at: T1, known_id: 'k-fay' }),       // yes and no at one instant
    pl(A, { first_name: 'Gus', email: 'gus@example.com.au', mobile: '+61412000007', marketing_optin_at: T1, known_id: 'k-gus' }),       // venueplay / host no only
    pl(A, { first_name: 'Ida', email: 'ida@example.com.au', mobile: '+61412000009', marketing_optin_at: T1, known_id: 'k-ida' })];      // untick, then a newer coaster yes
  DB.vp_captures = [
    cp(A, { first_name: 'Alan', email: null, mobile: '0412 000 001', marketing_optin_at: T1 }),                                          // Alan typed on a sign-up: NO link
    cp(A, { first_name: 'Bea', email: 'bea@example.com.au', mobile: '+61412000008', marketing_optin_at: T0, during_game: false, source: 'coaster', known_id: 'k-bea' }),   // P2
    cp(A, { first_name: 'Ida', email: 'ida@example.com.au', mobile: '+61412000009', marketing_optin_at: T3, during_game: false, source: 'coaster', known_id: 'k-ida' }),
    cp(A, { first_name: 'Hal', email: 'hal@example.com.au', mobile: '+61412000010', marketing_optin_at: T0, known_id: 'k-hal' })];     // raffle member link
  DB.vp_known_players = [
    { id: 'k-alan', mobile: '+61412000001', email: 'alan@example.com.au' }, { id: 'k-ben1', mobile: '+61412000002' }, { id: 'k-ben2', mobile: '+61412000002' },
    { id: 'k-cy', mobile: '+61412000003' }, { id: 'k-stranger', mobile: '+61412000003' }, { id: 'k-dee', mobile: '+61412000004' },
    { id: 'k-eve', mobile: '+61412000005' }, { id: 'k-fay', mobile: '+61412000006' }, { id: 'k-gus', mobile: '+61412000007' },
    { id: 'k-bea', mobile: '+61412000008' }, { id: 'k-ida', mobile: '+61412000009' }, { id: 'k-hal', mobile: '+61499999999' }];
  var c = 0;
  function cs(venue, known, party, granted, at) { c++; return { id: 'cs' + ('00' + c).slice(-3), venue_id: venue, known_id: known, party: party, granted: granted, created_at: at }; }
  DB.vp_player_consents = [
    cs(A, 'k-alan', 'venue', true, T1), cs(A, 'k-alan', 'venue', false, T2),
    cs(A, 'k-ben1', 'venue', true, T1), cs(A, 'k-ben2', 'venue', false, T2),        // P1: the new browser's fresh box, never ticked
    cs(A, 'k-bea', 'venue', false, T1),                                             // P2: first game after a coaster yes, box left alone
    cs(A, 'k-cy', 'venue', true, T1), cs(A, 'k-stranger', 'venue', false, T2),      // P3: a stranger with Cy's number
    cs(A, 'k-dee', 'venue', true, T1), cs(A, 'k-dee', 'venue', false, T2), cs(A, 'k-dee', 'venue', true, T3),
    cs(A, 'k-eve', 'venue', true, T1), cs(A, 'k-eve', 'venue', false, T2), cs(B, 'k-eve', 'venue', true, T1),
    cs(A, 'k-fay', 'venue', true, T1), cs(A, 'k-fay', 'venue', false, T2), cs(A, 'k-fay', 'venue', true, T2),   // tie at T2 ('true' sorts after by id): no wins
    cs(A, 'k-gus', 'venue', true, T1), cs(A, 'k-gus', 'venueplay', false, T2), cs(A, 'k-gus', 'host', false, T2),
    cs(A, 'k-ida', 'venue', true, T1), cs(A, 'k-ida', 'venue', false, T2),
    cs(A, 'k-hal', 'venue', true, T0), cs(A, 'k-hal', 'venue', false, T2)];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: A, name: 'Summer' }];
  DB.vp_purchase_raffle_entrants = [
    { id: 'e1', raffle_id: 'r1', venue_id: A, first_name: 'Alan', last_name: 'A', email: 'alan@example.com.au', phone: '+61412000001', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null },
    { id: 'e2', raffle_id: 'r1', venue_id: A, first_name: 'Cy', last_name: 'C', email: 'cy@example.com.au', phone: '+61412000003', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null },
    { id: 'e3', raffle_id: 'r1', venue_id: A, first_name: 'Hal', last_name: 'H', email: 'hal.r@example.com.au', phone: '+61412000010', marketing_opt_in: true, opted_in_at: T0, member_capture_id: 'c-hal' },
    { id: 'e4', raffle_id: 'r1', venue_id: A, first_name: 'Ben', last_name: 'B', email: 'ben.r@example.com.au', phone: '+61412000002', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null },
    { id: 'e5', raffle_id: 'r1', venue_id: A, first_name: 'Dot', last_name: 'D', email: 'dot@example.com.au', phone: '+61412000011', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null }];
  DB.vp_captures.filter(function (x) { return x.first_name === 'Hal'; })[0].id = 'c-hal';
  DB.vp_admin_audit = [];
  view();
}
/* v_vp_player_optins as migration 246 defines it */
function view() {
  var out = [];
  DB.vp_players.forEach(function (r) { if (r.marketing_optin !== true) return; var s = DB.vp_sessions.filter(function (x) { return x.id === r.session_id; })[0];
    out.push({ venue_id: s.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: r.date_of_birth || null, src: 'player', row_id: r.id }); });
  DB.vp_captures.forEach(function (r) { if (r.marketing_optin !== true || r.during_game === false) return;
    out.push({ venue_id: r.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'capture', row_id: r.id }); });
  DB.v_vp_player_optins = out;
}
function lines(csv) { return String(csv || '').trim().split('\n').slice(1); }
function at(csv, venue) { return lines(csv).filter(function (l) { return l.indexOf(venue + ',') === 0; }).map(function (l) { return l.split(',')[venue === 'The Royal' || venue === 'The Anchor' ? 1 : 2]; }); }
function rafNames(csv) { return lines(csv).map(function (l) { return l.split(',')[2]; }); }
async function csv() { try { return await vpaOptinCsv(ENV, VEN); } catch (e) { return { threw: String(e && e.message || e) }; } }
function rq(body) { return { headers: { get: function () { return ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }
var realGate = vpbOptinGate;
function ownerGate() { vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: 'owner', authUserId: 'u1' } }; }; }
async function raffle() { ownerGate(); var r = await vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); vpbOptinGate = realGate; return r; }
var rigFetch = fetch;
/* a route that throws is a 500 to the caller (the router's catch), so it is judged as one */
async function safe(f) { try { return await f(); } catch (e) { return { status: 500, body: { error: String(e && e.message || e) } }; } }
(async function () {
  print('A REAL UNTICK (YES, THEN NO) TAKES THE PERSON OFF');
  world();
  var r = await csv(), roy = at(r.csv, 'The Royal');
  check('Alan ticked, later unticked the box: his linked row is not on the Royal\'s list', roy.filter(function (x) { return x === 'Alan'; }).length === 1, roy);
  check('...his sign-up with only a typed number (no profile link) is NOT guessed at: it stays', lines(r.csv).some(function (l) { return /^The Royal,Alan,,,0412 000 001,/.test(l); }), lines(r.csv));
  check('Eve unticked at the Royal only: off the Royal, still on the Anchor', roy.indexOf('Eve') === -1 && at(r.csv, 'The Anchor').indexOf('Eve') >= 0, [roy, at(r.csv, 'The Anchor')]);
  check('Fay: a yes and a no at the same instant after her yes: the no wins, she is off', roy.indexOf('Fay') === -1, roy);
  check('Hal unticked (his capture is linked): off the Royal\'s list', roy.indexOf('Hal') === -1, roy);

  print('A BOX NOBODY TICKED IS NOT A WITHDRAWAL (review r1 M1: P1, P2, P3)');
  check('P1 Ben: a new browser (new profile, same mobile) left its fresh box alone: Ben stays', roy.indexOf('Ben') >= 0, roy);
  check('P2 Bea: a coaster yes, then her first game with the box left alone: Bea stays', roy.indexOf('Bea') >= 0, roy);
  check('P3 Cy: a stranger typed Cy\'s number and left the box alone: Cy stays', roy.indexOf('Cy') >= 0, roy);

  print('NEWER YESES COUNT');
  check('Dee: yes, no, yes: on the list', roy.indexOf('Dee') >= 0, roy);
  check('Ida: unticked, then a coaster yes AFTER it: on the list', roy.indexOf('Ida') >= 0, roy);
  check('Gus said no only to venueplay and the host: still on the venue\'s list', roy.indexOf('Gus') >= 0, roy);
  check('the count is the file (Royal: Alan typed, Ben, Bea, Cy, Dee, Gus, Ida; Anchor: Eve)', r.count === 8 && lines(r.csv).length === 8, [r.count, lines(r.csv)]);

  print('HQ\'S FILE AND THE VENUE\'S OWN ROUTE');
  world();
  var h = await vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } }, ENV, J);
  check('HQ\'s file: the same people (Alan\'s linked row, Eve at the Royal, Fay and Hal out)', h.status === 200 && h.body.count === 8 && !/The Royal,Fay,/.test(h.body.csv), h.body);
  ownerGate();
  var v = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('the venue\'s own route: the same 8', v.status === 200 && v.body.count === 8, v.body);

  print('THE PURCHASE RAFFLE OPT-IN FILE (review r1 M2)');
  world();
  var p = await raffle(), rn = rafNames(p.body && p.body.csv);
  check('Alan unticked at the Royal: not in the raffle file (matched by his profile\'s own mobile)', p.status === 200 && rn.indexOf('Alan') === -1, p.body);
  check('Hal unticked: his entrant, linked through its member capture, is not in it (his raffle phone differs)', rn.indexOf('Hal') === -1, rn);
  check('Cy (P3, a stranger\'s fresh box) and Ben (P1) stay; Dot never said anything and stays', rn.indexOf('Cy') >= 0 && rn.indexOf('Ben') >= 0 && rn.indexOf('Dot') >= 0 && p.body.count === 3, [p.body.count, rn]);

  print('DATES OF BIRTH: ONLY THE VENUE\'S OWN OWNER OR MANAGER DOWNLOAD (unchanged rule, asserted here for the reviewer)');
  function dobIn(csv) { return /Date of birth/.test(String(csv || '')) || /1980-05-05/.test(String(csv || '')); }
  world();
  ownerGate(); var vo = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('the owner\'s own download carries Ben\'s date of birth (the control)', vo.status === 200 && dobIn(vo.body.csv), vo.body);
  vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: 'marketing', authUserId: 'u2' } }; };
  var vm = await vpbOptinExport(rq({}), ENV, J);
  vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: 'owner', actingAsAdmin: true, authUserId: 'u3' } }; };
  var vv = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  var vh = await vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } }, ENV, J);
  var vr = await raffle();
  check('the marketing login never gets a date of birth', vm.status === 200 && !dobIn(vm.body.csv), vm.body);
  check('HQ View as never gets a date of birth', vv.status === 200 && !dobIn(vv.body.csv), vv.body);
  check('HQ\'s own download never gets a date of birth', vh.status === 200 && !dobIn(vh.body.csv), vh.body);
  check('the purchase raffle file never has a date of birth (no column, no value)', vr.status === 200 && !dobIn(vr.body.csv) && !/birth/i.test(vr.body.csv), vr.body);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('source: HQ\'s route calls the builder with NO withDob, the venue route keeps its owner-or-manager rule',
    /try \{ res = await vpaOptinCsv\(env, venues\); \}/.test(src) && !/await vpaOptinCsv\(env, venues, /.test(src)
    && /vpaOptinCsv\(env, o\.venues, \{ withDob: !o\.actingAsAdmin && o\.role !== 'marketing' \}\)/.test(src));

  print('A FAILED READ REFUSES THE FILE WITH A 503');
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp(503, 'upstream timeout')); return rigFetch(url, opts); };
  r = await csv();
  ownerGate(); v = await safe(function () { return vpbOptinExport(rq({}), ENV, J); });
  var hq = await safe(function () { return vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } }, ENV, J); });
  p = await safe(function () { return vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); }); vpbOptinGate = realGate;
  fetch = rigFetch;
  check('the consent read fails: no file from the builder', !!r.threw && !r.csv, r);
  check('...the venue\'s route answers 503 in plain words, no file', v.status === 503 && !v.body.csv && /nothing was exported/i.test(v.body.error || ''), v);
  check('...HQ\'s route answers 503, no file', hq.status === 503 && !hq.body.csv, hq);
  check('...the raffle file answers 503, no file', p.status === 503 && !p.body.csv, p);
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_players\?/.test(String(url)) && /known_id=in/.test(String(url))) return Promise.resolve(resp(500, 'boom')); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('the profile link read fails: no file', !!r.threw && !r.csv, r);

  print('BEFORE THE MIGRATIONS: EXACTLY AS BEFORE');
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp(404, { code: 'PGRST205', message: 'Could not find the table' })); return rigFetch(url, opts); };
  r = await csv(); p = await raffle(); fetch = rigFetch;
  check('no consent table (before 202): everyone who ticked, in both files', !r.threw && r.count === 12 && p.status === 200 && p.body.count === 5, [r.count, p.body && p.body.count]);
  world();
  fetch = function (url, opts) { if (/known_id=in/.test(String(url)) && /\/rest\/v1\/vp_(players|captures)\?/.test(String(url))) return Promise.resolve(resp(400, { code: '42703', message: 'column vp_players.known_id does not exist' })); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('no link column (before 215): nobody is removed by guesswork', !r.threw && r.count === 12, r);
  world(); DB.vp_player_consents = [];
  r = await csv();
  check('nobody ever unticked: every opted-in person (12 rows)', r.count === 12, [r.count, lines(r.csv)]);

  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + (e && e.message || e)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
/* a thrown error at the top level is what makes the run exit non-zero (jsc ignores a rejected promise) */
if (fails) { print(fails + ' of ' + ran + ' checks FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
