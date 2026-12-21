/* A PLAYER WHO UNTICKS THE VENUE'S BOX IS OFF THAT VENUE'S LISTS (playerdata breaker, 20 Dec 2026, M1; review r1 M1 M2).
   A returning phone sees the venue's offers box with its CURRENT answer (ticked, vp-consent.js) and can untick it. The game
   Worker keeps that "no" as a vp_player_consents row, but the older vp_players row still says marketing_optin true and
   v_vp_player_optins lists it, so the venue's export, HQ's and the purchase raffle export kept handing the person over.

   THE RULE (review r1): a "no" is a WITHDRAWAL only when it is an UNTICK: the same profile (known_id) said YES to that venue
   before it. A box drawn fresh and left alone also sends "no" (a new browser, a first game after a coaster or raffle opt-in,
   a stranger typing someone's number): that is not a withdrawal and removes nobody. At the same instant a "no" wins.
   WHO IS REMOVED (review r2 M1): the rows LINKED to that profile (vp_players.known_id, vp_captures.known_id, migration 215), AND
   every other row at that venue carrying a mobile or an email (any case) that the profile ticked YES with there: a coaster
   sign-up, a row from before 215, a second browser's profile, a /join/list email. Only rows opted in no later than the untick.
   A purchase raffle entrant by the same rule (one helper). Never by name; never at another venue.
   WHOSE CONTACT DETAILS (review r2 S1): only those on the profile's OWN yes rows at that venue, never the number typed onto the
   profile (unverified), so a profile with no yes row of its own there removes nobody by contact.
   A RAFFLE ENTRANT WITH NO OPT-IN TIME (review r2 N1): the game Worker no longer stamps "now" on an inherited opt-in, and a row
   with no time counts as opted in before the untick.
   A failed read refuses the file with a 503; a missing consent table or link column is a fault too (R13: fail closed).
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
    cp(A, { first_name: 'Hal', email: 'hal@example.com.au', mobile: '+61412000012', marketing_optin_at: T0, known_id: 'k-hal' })];     // raffle member link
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
  check('Alan ticked, later unticked the box: his linked row is not on the Royal\'s list', roy.filter(function (x) { return x === 'Alan'; }).length === 0, roy);
  check('...his sign-up with only a typed number (no profile link) carries the mobile he ticked yes with: it goes too (review r2 M1)', roy.indexOf('Alan') === -1 && !lines(r.csv).some(function (l) { return /0412 000 001|412000001/.test(l); }), lines(r.csv));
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
  check('the count is the file (Royal: Ben, Bea, Cy, Dee, Gus, Ida; Anchor: Eve)', r.count === 7 && lines(r.csv).length === 7, [r.count, lines(r.csv)]);

  print('HQ\'S FILE AND THE VENUE\'S OWN ROUTE');
  world();
  var h = await vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } }, ENV, J);
  check('HQ\'s file: the same people (both Alan rows, Eve at the Royal, Fay and Hal out)', h.status === 200 && h.body.count === 7 && !/The Royal,Fay,/.test(h.body.csv), h.body);
  ownerGate();
  var v = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('the venue\'s own route: the same 7', v.status === 200 && v.body.count === 7, v.body);

  print('THE PURCHASE RAFFLE OPT-IN FILE (review r1 M2)');
  world();
  var p = await raffle(), rn = rafNames(p.body && p.body.csv);
  check('Alan unticked at the Royal: not in the raffle file (matched by his profile\'s own mobile)', p.status === 200 && rn.indexOf('Alan') === -1, p.body);
  check('Hal unticked: his entrant, linked through its member capture, is not in it (his raffle phone and email differ from the capture)', rn.indexOf('Hal') === -1, rn);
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

  print('THE SAME PERSON\'S OTHER ROWS AT THAT VENUE GO TOO (review r2 M1: PA to PE)');
  /* Alan: a real untick on profile k-new (yes T1, no T2), his own yes row at the Royal carries his mobile and email. */
  function alanWorld() {
    world();
    DB.vp_players = []; DB.vp_captures = []; DB.vp_purchase_raffle_entrants = []; DB.vp_known_players = [];
    DB.vp_player_consents = [
      { id: 'a1', venue_id: A, known_id: 'k-new', party: 'venue', granted: true, created_at: T1 },
      { id: 'a2', venue_id: A, known_id: 'k-new', party: 'venue', granted: false, created_at: T2 }];
    DB.vp_known_players.push({ id: 'k-new', mobile: '+61412000001', email: 'alan@example.com.au' });
    DB.vp_players.push(pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin_at: T1, known_id: 'k-new' }));
    DB.vp_players.push(pl(A, { first_name: 'Zed', email: 'zed@example.com.au', mobile: '+61412000099', marketing_optin_at: T0 }));   // the control: stays
  }
  function noAlan(c) { return !/Alan|alan@|412000001|0412 000 001/i.test(String(c || '')); }
  alanWorld(); DB.vp_captures.push(cp(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000001', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  view(); r = await csv();
  check('PA a coaster sign-up (never linked) at T0, game yes T1, untick T2: off the Royal\'s file', !r.threw && noAlan(r.csv) && r.count === 1, r);
  alanWorld(); DB.vp_players.push(pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin_at: T0 }));
  view(); r = await csv();
  check('PB a game row from before migration 215 (known_id null) at T0: off the file', !r.threw && noAlan(r.csv) && r.count === 1, r);
  alanWorld(); DB.vp_known_players.push({ id: 'k-old', mobile: '+61412000001' });
  DB.vp_player_consents.push({ id: 'a0', venue_id: A, known_id: 'k-old', party: 'venue', granted: true, created_at: T0 });
  DB.vp_players.push(pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412 000 001', marketing_optin_at: T0, known_id: 'k-old' }));
  view(); r = await csv();
  check('PC an older browser\'s profile said yes at T0, the new one ticked and unticked: the old profile\'s row goes too', !r.threw && noAlan(r.csv) && r.count === 1, r);
  alanWorld(); DB.vp_captures.push(cp(A, { first_name: 'Alan', email: ' ALAN@Example.com.au ', mobile: null, marketing_optin_at: T0, source: 'list' }));
  view(); r = await csv();
  check('PD a /join/list sign-up with only his email, in another case, unlinked: off the file', !r.threw && noAlan(r.csv) && r.count === 1, r);
  alanWorld(); DB.vp_captures.push(cp(A, { id: 'c-coast', first_name: 'Alan', email: null, mobile: '0412000001', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  DB.vp_purchase_raffle_entrants.push({ id: 'e1', raffle_id: 'r1', venue_id: A, first_name: 'Alan', last_name: 'A', email: 'alan@example.com.au', phone: '+61412000001', marketing_opt_in: true, opted_in_at: T0, member_capture_id: 'c-coast' });
  DB.vp_purchase_raffle_entrants.push({ id: 'e2', raffle_id: 'r1', venue_id: A, first_name: 'Al', last_name: 'A', email: 'Alan@Example.com.au', phone: '0400000000', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null });
  view(); r = await csv(); p = await raffle();
  check('PE one rule for both files: the coaster capture is off the opt-in file AND its raffle entrant is off the raffle file', !r.threw && noAlan(r.csv) && p.status === 200 && rafNames(p.body.csv).indexOf('Alan') === -1, [r.csv, p.body]);
  check('...and a raffle entrant with his email and a placeholder number (0400000000, no number) is off it too', p.status === 200 && rafNames(p.body.csv).indexOf('Al') === -1 && p.body.count === 0, p.body);
  check('the opt-in file and the raffle file use the same matcher (vpaOptinWithhold with mobile and email; per column since R13)',
    /vpaOptinWithhold\(said, \{ venue_id: venueId, opted_in_at: r\.opted_in_at, member_capture_id: r\.member_capture_id, mobile: r\.phone, email: r\.email \}\)/.test(src)
    && /const w = vpaOptinWithhold\(said, r\);/.test(src) && !/said\.m9/.test(src));
  world();
  DB.vp_captures.push(cp(A, { first_name: 'Hal', email: null, mobile: '0412 000 012', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  DB.vp_purchase_raffle_entrants.push({ id: 'e7', raffle_id: 'r1', venue_id: A, first_name: 'Hally', last_name: 'H', email: 'HAL@example.com.au', phone: '+61412345678', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null });
  view(); r = await csv(); p = await raffle();
  check('a profile whose own yes row is a CAPTURE (Hal) lends its mobile: his unlinked coaster sign-up is off the file', at(r.csv, 'The Royal').indexOf('Hal') === -1 && r.count === 7, lines(r.csv));
  check('...and its email: a raffle entrant with that email (another case) and a placeholder 0412 345 678 is off the raffle file', p.status === 200 && rafNames(p.body.csv).indexOf('Hally') === -1, p.body);

  print('A SHARED PLACEHOLDER NUMBER OR A SHARED EMAIL REMOVES NOBODY ELSE (review r3 S1, S2)');
  alanWorld();
  DB.vp_player_consents.push({ id: 'x1', venue_id: A, known_id: 'k-x', party: 'venue', granted: true, created_at: T0 }, { id: 'x2', venue_id: A, known_id: 'k-x', party: 'venue', granted: false, created_at: T2 });
  DB.vp_players.push(pl(A, { first_name: 'Xan', email: 'xan@example.com.au', mobile: '0400000000', marketing_optin_at: T0, known_id: 'k-x' }));
  for (var q = 0; q < 5; q++) DB.vp_captures.push(cp(A, { first_name: 'Real' + q, email: 'real' + q + '@example.com.au', mobile: '0400 000 000', marketing_optin_at: T1 }));
  DB.vp_purchase_raffle_entrants.push({ id: 'q9', raffle_id: 'r1', venue_id: A, first_name: 'Rafe', last_name: 'R', email: 'rafe@example.com.au', phone: '+61400000000', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null });
  view(); r = await csv(); p = await raffle();
  check('Q2 Xan ticked and unticked with 0400 000 000: the five others who typed it, each with their own email, stay', [0, 1, 2, 3, 4].every(function (q) { return at(r.csv, 'The Royal').indexOf('Real' + q) >= 0; }) && at(r.csv, 'The Royal').indexOf('Xan') === -1, lines(r.csv));
  check('...and in the raffle file', p.status === 200 && rafNames(p.body.csv).indexOf('Rafe') >= 0, p.body);
  alanWorld();
  DB.vp_captures.push(cp(A, { first_name: 'Flat', email: 'flatmate@example.com.au', mobile: '0412 000 001', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  view(); r = await csv();
  check('a row with Alan\'s real mobile but SOMEONE ELSE\'s email (a shared phone) stays; Alan is off', at(r.csv, 'The Royal').indexOf('Flat') >= 0 && at(r.csv, 'The Royal').indexOf('Alan') === -1, lines(r.csv));
  check('placeholders are no number: 0400000000, 0411111111, 0444444444, 0412345678, +61 400 000 000, 0000000000; a real one is kept',
    ['0400000000', '0411111111', '0444444444', '0412345678', '+61 400 000 000', '0000000000'].every(function (x) { return vpaContactMobile(x) === ''; }) && vpaContactMobile('0412 000 001') === '412000001');
  alanWorld();
  DB.vp_player_consents.push({ id: 'w1', venue_id: A, known_id: 'k-h', party: 'venue', granted: true, created_at: T0 }, { id: 'w2', venue_id: A, known_id: 'k-h', party: 'venue', granted: false, created_at: T2 }, { id: 'w3', venue_id: A, known_id: 'k-w', party: 'venue', granted: true, created_at: T1 });
  DB.vp_players.push(pl(A, { first_name: 'Hub', email: 'smiths@bigpond.com', mobile: '+61412000011', marketing_optin_at: T0, known_id: 'k-h' }));
  DB.vp_players.push(pl(A, { first_name: 'Wifey', email: 'Smiths@Bigpond.com', mobile: '+61412000012', marketing_optin_at: T1, known_id: 'k-w' }));
  DB.vp_captures.push(cp(A, { first_name: 'Wifey2', email: 'smiths@bigpond.com', mobile: '0412 000 012', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  DB.vp_purchase_raffle_entrants.push({ id: 'q8', raffle_id: 'r1', venue_id: A, first_name: 'Wifer', last_name: 'S', email: 'SMITHS@bigpond.com', phone: '+61412000012', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null });
  view(); r = await csv(); p = await raffle();
  check('Q3 the husband unticks; the wife shares the email with her own mobile: her game row and her coaster sign-up stay', at(r.csv, 'The Royal').indexOf('Hub') === -1 && (at(r.csv, 'The Royal').indexOf('Wifey') >= 0 || at(r.csv, 'The Royal').indexOf('Wifey2') >= 0) && /412000012|0412 000 012/.test(r.csv), lines(r.csv));
  check('...and her raffle entrant stays', p.status === 200 && rafNames(p.body.csv).indexOf('Wifer') >= 0, p.body);

  print('CONTACTS COME ONLY FROM THE UNTICKED PROFILE\'S OWN TICKED ROWS AT THAT VENUE (review r3 N2)');
  alanWorld();
  DB.vp_player_consents.push({ id: 'b1', venue_id: A, known_id: 'k-b', party: 'venue', granted: true, created_at: T0 });
  DB.vp_players.push(pl(A, { first_name: 'Bo', email: 'bo@example.com.au', mobile: '+61412000066', marketing_optin_at: T0, known_id: 'k-b' }));
  DB.vp_captures.push(cp(A, { first_name: 'Bo2', email: null, mobile: '0412 000 066', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  view(); r = await csv();
  check('X1 a profile that never unticked lends nothing: Bo\'s unlinked coaster sign-up stays beside Alan\'s untick', at(r.csv, 'The Royal').indexOf('Bo2') >= 0 && at(r.csv, 'The Royal').indexOf('Bo') >= 0, lines(r.csv));
  alanWorld();
  DB.vp_captures.push(cp(A, { first_name: 'Alan', email: 'other@example.com.au', mobile: '0412000077', marketing_optin: false, marketing_optin_at: null, known_id: 'k-new' }));
  DB.vp_captures.push(cp(A, { first_name: 'Otto', email: 'other@example.com.au', mobile: '0412 000 077', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  view(); r = await csv();
  check('X2 the unticked profile\'s own capture WITHOUT the tick lends nothing: Otto\'s coaster sign-up with those details stays', at(r.csv, 'The Royal').indexOf('Otto') >= 0, lines(r.csv));
  alanWorld();
  DB.vp_player_consents.push({ id: 'n1', venue_id: B, known_id: 'k-new', party: 'venue', granted: true, created_at: T1 }, { id: 'n2', venue_id: B, known_id: 'k-new', party: 'venue', granted: false, created_at: T2 });
  DB.vp_players.push(pl(B, { first_name: 'Alan', email: 'anchor@example.com.au', mobile: '+61412000088', marketing_optin_at: T1, known_id: 'k-new' }));
  DB.vp_captures.push(cp(A, { first_name: 'Ann', email: 'anchor@example.com.au', mobile: '0412 000 088', marketing_optin_at: T0, during_game: false, source: 'coaster' }));
  view(); r = await csv();
  check('X3 never at another venue: details he ticked yes with at the Anchor do not remove a Royal row (Ann stays; he is off both)', at(r.csv, 'The Royal').indexOf('Ann') >= 0 && at(r.csv, 'The Anchor').indexOf('Alan') === -1 && at(r.csv, 'The Royal').indexOf('Alan') === -1, lines(r.csv));

  print('WHAT STAYS AFTER ALAN\'S UNTICK');
  alanWorld();
  DB.vp_captures.push(cp(A, { first_name: 'Alan', email: null, mobile: '0412000001', marketing_optin_at: T3, during_game: false, source: 'coaster' }));
  DB.vp_players.push(pl(B, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin_at: T0 }));
  view(); r = await csv();
  check('a coaster yes with his mobile AFTER the untick stays (a newer yes)', lines(r.csv).some(function (l) { return /^The Royal,Alan,,,0412000001,/.test(l); }), lines(r.csv));
  check('his row at ANOTHER venue (the Anchor, never unticked) stays', at(r.csv, 'The Anchor').indexOf('Alan') >= 0 && r.count === 3, lines(r.csv));
  check('someone else at the Royal (Zed) stays', at(r.csv, 'The Royal').indexOf('Zed') >= 0, lines(r.csv));

  print('A TYPED NUMBER ALONE REMOVES NOBODY (review r2 S1)');
  world(); DB.vp_known_players.push({ id: 'k-str2', mobile: '0412 000 003', email: 'cy@example.com.au' });
  DB.vp_player_consents.push({ id: 'z1', venue_id: A, known_id: 'k-str2', party: 'venue', granted: true, created_at: T1 }, { id: 'z2', venue_id: A, known_id: 'k-str2', party: 'venue', granted: false, created_at: T2 });
  view(); r = await csv(); p = await raffle();
  check('PF a profile carrying Cy\'s number and email ticked yes then no, but has no yes row of its own at the Royal: Cy stays in the opt-in file', at(r.csv, 'The Royal').indexOf('Cy') >= 0, lines(r.csv));
  check('...and in the raffle file', p.status === 200 && rafNames(p.body.csv).indexOf('Cy') >= 0, p.body);
  check('...Alan\'s untick in the same world still removes his raffle entrant (his yes row carries the mobile)', rafNames(p.body.csv).indexOf('Alan') === -1, p.body);

  print('A RAFFLE ENTRANT WITH NO OPT-IN TIME (review r2 N1)');
  alanWorld();
  DB.vp_purchase_raffle_entrants.push({ id: 'e9', raffle_id: 'r1', venue_id: A, first_name: 'Alan', last_name: 'A', email: 'alan@example.com.au', phone: '+61412000001', marketing_opt_in: true, opted_in_at: null, member_capture_id: null });
  DB.vp_purchase_raffle_entrants.push({ id: 'e8', raffle_id: 'r1', venue_id: A, first_name: 'Zed', last_name: 'Z', email: 'zed@example.com.au', phone: '+61412000099', marketing_opt_in: true, opted_in_at: null, member_capture_id: null });
  view(); p = await raffle();
  check('PG an entrant with an empty opt-in time and his mobile, after the untick: not exported', p.status === 200 && rafNames(p.body.csv).indexOf('Alan') === -1, p.body);
  check('...Zed (empty time, nobody unticked) still is', rafNames(p.body.csv).indexOf('Zed') >= 0 && p.body.count === 1, p.body);
  var gsrc = readFile('venueplay-backend/worker/venueplay-game.js');
  check('source: the game Worker never stamps "now" on a member\'s inherited opt-in', /optAt = optIn \? \(member\.opted_in_at \|\| null\) : null;/.test(gsrc) && !/member\.opted_in_at \|\| now/.test(gsrc));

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

  print('NO CONSENT TABLE: FAIL CLOSED (R13; 202 is live, so a missing table is a fault, not "nobody unticked")');
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp(404, { code: 'PGRST205', message: 'Could not find the table' })); return rigFetch(url, opts); };
  r = await csv(); p = await safe(function () { return raffle(); }); fetch = rigFetch;
  check('no consent table: no file from the builder, and the raffle route answers 503', !!r.threw && !r.csv && p.status === 503, [r, p]);
  world();
  fetch = function (url, opts) { if (/known_id=in/.test(String(url)) && /\/rest\/v1\/vp_(players|captures)\?/.test(String(url))) return Promise.resolve(resp(400, { code: '42703', message: 'column vp_players.known_id does not exist' })); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('a 400 42703 on the profile link read (215 is live, so a real fault): no file, never the list with the untick in it (review r3 N1)', !!r.threw && !r.csv, r);
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_sessions\?/.test(String(url))) return Promise.resolve(resp(400, { code: '42703', message: 'column vp_sessions.venue_id does not exist' })); return rigFetch(url, opts); };
  r = await csv(); ownerGate(); v = await safe(function () { return vpbOptinExport(rq({}), ENV, J); });
  p = await safe(function () { return vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); }); vpbOptinGate = realGate; fetch = rigFetch;
  check('a 400 42703 on the new vp_sessions read: no file; the venue route and the raffle route answer 503', !!r.threw && v.status === 503 && !v.body.csv && p.status === 503 && !p.body.csv, [r, v, p]);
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
