/* VENUEPLAY'S OWN UNSUBSCRIBES STAY SEPARATE FROM EACH VENUE'S OWN PLAYER LIST (Dean, 22 Dec 2026, INBOX 1318 t13: "NO:
   venueplay's own unsubscribes stay separate from each venue's list, and a later opt-in at a venue counts").
   vp_unsubscribes is venueplay's OWN stop list (/unsubscribe: "This only stops outreach email"). From 20 Dec (playerdata N1,
   r13/download-unsub-20dec, then edf34941c) the venue's player files held back every row whose email was on it, so a player
   who stopped venueplay's emails vanished from EVERY venue's download, even after ticking "send me offers" at a venue later.
   Now: the three player files (the venue's opt-in file, HQ's copy of it, the purchase raffle opt-in file) do not read
   vp_unsubscribes at all. What still holds a player back is the VENUE's own answer: a later untick at THAT venue (per column,
   M1 + optin-percolumn, unchanged). venueplay's OWN sends and lists still honour vp_unsubscribes (HQ's venue marketing file,
   the host product-update list, the monthly report).
   RUNS the real vpaOptinCsv, vpbOptinExport, vpaHandleAdminOptinExport, vpbPurchaseRaffleExport and
   vpaHandleVenueMarketingExport on tools/rig-billing-worker.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-unsub-separate-22dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
if (typeof URL === 'undefined') URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (x) { var i = x.indexOf('='); sp[decodeURIComponent(x.slice(0, i))] = decodeURIComponent(x.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
vpaRequireAdmin = async function () { return { id: 'admin-1', label: 'Dean', role: 'owner' }; };
var A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var VEN = [{ id: A, name: 'The Royal' }];
var T0 = '2026-11-10T10:00:00Z', TU = '2026-11-20T10:00:00Z', T1 = '2026-11-25T10:00:00Z', T2 = '2026-12-05T10:00:00Z';
var HQREQ = { url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } };
function base(unsub) {
  DB = {}; DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }]; DB.vp_sessions = [{ id: 's', venue_id: A }];
  DB.vp_players = []; DB.vp_captures = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_admin_audit = [];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: A, name: 'Summer' }]; DB.vp_purchase_raffle_entrants = [];
  DB.venueplay_founding = [];
  /* every unsubscribe is dated TU (20 Nov): between the T0 opt-ins and the T1 opt-ins */
  DB.vp_unsubscribes = (unsub || []).map(function (e, i) { return { id: i + 1, email: e, created_at: TU }; });
}
function view() {
  var out = [];
  DB.vp_players.forEach(function (r) { if (r.marketing_optin !== true) return; out.push({ venue_id: A, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: r.date_of_birth || null, src: 'player', row_id: r.id }); });
  DB.vp_captures.forEach(function (r) { if (r.marketing_optin !== true || r.during_game === false) return; out.push({ venue_id: r.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'capture', row_id: r.id }); });
  DB.v_vp_player_optins = out;
}
function player(id, f) { DB.vp_players.push(Object.assign({ id: id, session_id: 's', marketing_optin: true, known_id: null }, f)); }
/* Alan says yes (T1) then no (T2) to The Royal; his own yes row carries the given email and mobile */
function untick(email, mobile) {
  DB.vp_player_consents.push({ id: 'c1', venue_id: A, known_id: 'k-new', party: 'venue', granted: true, created_at: T1 }, { id: 'c2', venue_id: A, known_id: 'k-new', party: 'venue', granted: false, created_at: T2 });
  DB.vp_known_players.push({ id: 'k-new', mobile: mobile, email: email });
  player('pl', { marketing_optin_at: T1, known_id: 'k-new', first_name: 'Alan', email: email, mobile: mobile });
}
function coaster(f) { DB.vp_captures.push(Object.assign({ id: 'cc' + DB.vp_captures.length, venue_id: A, source: 'coaster', during_game: false, marketing_optin: true, marketing_optin_at: T0, known_id: null }, f)); }
function entrant(id, f) { DB.vp_purchase_raffle_entrants.push(Object.assign({ id: id, raffle_id: 'r1', venue_id: A, last_name: 'X', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null }, f)); }
function cells(csv) { return String(csv || '').trim().split('\n').slice(1).map(function (l) { return l.split(','); }); }
function rowOf(csv, first, raf) { return cells(csv).filter(function (c) { return c[raf ? 2 : 1] === first; })[0]; }
function rq(body) { return { headers: { get: function () { return ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }
var realGate = vpbOptinGate;
function gateAs(role) { vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: role, actingAsAdmin: false, authUserId: 'u1' } }; }; }
async function csv() { view(); try { return await vpaOptinCsv(ENV, VEN); } catch (e) { return { threw: String(e && e.message || e) }; } }
async function venueRoute() { view(); gateAs('owner'); try { return await vpbOptinExport(rq({}), ENV, J); } finally { vpbOptinGate = realGate; } }
async function hq() { view(); try { return await vpaHandleAdminOptinExport(HQREQ, ENV, J); } catch (e) { return { status: 500, body: { error: String(e) } }; } }
async function raffle() { view(); gateAs('owner'); try { return await vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); } finally { vpbOptinGate = realGate; } }
var rigFetch = fetch;
var unsubReads = 0;
function countUnsubReads() { unsubReads = 0; fetch = function (url, opts) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(url))) unsubReads++; return rigFetch(url, opts); }; }
(async function () {
  print('(1) UNSUBSCRIBED FROM VENUEPLAY, THEN TICKED "SEND ME OFFERS" AT THE ROYAL: COUNTS (Dean t13)');
  base(['ann@example.com.au']);
  player('p1', { first_name: 'Ann', email: 'Ann@Example.com.au', mobile: '+61412000001', marketing_optin_at: T1 });
  player('p2', { first_name: 'Zed', email: 'zed@example.com.au', mobile: '+61412000099', marketing_optin_at: T1 });
  var r = await csv(), row = rowOf(r.csv, 'Ann');
  check('opt-in file: Ann is in it, with her email and mobile', !r.threw && row && row[3] === 'Ann@Example.com.au' && row[4] === "'+61412000001" && r.count === 2, r);
  var v = await venueRoute(), h = await hq();
  check('the venue\'s own download has Ann', v.status === 200 && !!rowOf(v.body.csv, 'Ann') && v.body.count === 2, v.body);
  check('HQ\'s download of the venue has Ann', h.status === 200 && !!rowOf(h.body.csv, 'Ann') && h.body.count === 2, h.body);
  check('the answers carry no held_unsubscribed count any more (no page ever read it)', 'csv' in r && !('held_unsubscribed' in r) && v.status === 200 && !('held_unsubscribed' in v.body) && h.status === 200 && !('held_unsubscribed' in h.body), [r, v.body, h.body]);

  print('(2) TICKED AT THE ROYAL BEFORE UNSUBSCRIBING FROM VENUEPLAY: STILL ON THE ROYAL\'S LIST (separate lists)');
  base(['bob@example.com.au']); coaster({ first_name: 'Bob', email: ' BOB@example.com.au ', mobile: '0412000002', marketing_optin_at: T0 });
  r = await csv();
  check('opt-in file: Bob (opted in 10 Nov, unsubscribed from venueplay 20 Nov) is in it', !r.threw && !!rowOf(r.csv, 'Bob') && /0412000002/.test(r.csv) && r.count === 1, r);

  print('(3) THE PURCHASE RAFFLE OPT-IN FILE: THE SAME');
  base(['dot@example.com.au']); entrant('e1', { first_name: 'Dot', email: 'dot@example.com.au', phone: '+61412000004', opted_in_at: T1 });
  entrant('e2', { first_name: 'Eve', email: 'eve@example.com.au', phone: '+61412000005', opted_in_at: T0 });
  var p = await raffle(), drow = rowOf(p.body && p.body.csv, 'Dot', true);
  check('raffle file: Dot (on venueplay\'s stop list) is in it with her email and mobile', p.status === 200 && drow && drow[4] === 'dot@example.com.au' && drow[5] === '0412000004' && p.body.count === 2, p.body);
  check('...and the raffle answer carries no held_unsubscribed count', p.status === 200 && !('held_unsubscribed' in p.body), p.body);

  print('(4) THE PLAYER FILES DO NOT READ VENUEPLAY\'S STOP LIST AT ALL');
  base(['ann@example.com.au']); player('p1', { first_name: 'Ann', email: 'ann@example.com.au', mobile: '+61412000001', marketing_optin_at: T1 });
  entrant('e1', { first_name: 'Ann', email: 'ann@example.com.au', phone: '+61412000001', opted_in_at: T1 });
  countUnsubReads(); await csv(); await venueRoute(); await hq(); await raffle(); fetch = rigFetch;
  check('no read of vp_unsubscribes by the opt-in file, the venue route, HQ\'s file or the raffle file', unsubReads === 0, unsubReads);
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(url))) return Promise.resolve(resp(503, 'down')); return rigFetch(url, opts); };
  r = await csv(); h = await hq(); p = await raffle(); fetch = rigFetch;
  check('venueplay\'s stop list being down does not stop a venue getting its own list (opt-in file, HQ, raffle)', !r.threw && !!rowOf(r.csv, 'Ann') && h.status === 200 && p.status === 200 && !!rowOf(p.body.csv, 'Ann', true), [r, h.status, p.status]);

  print('(5) THE VENUE\'S OWN UNTICK STILL WINS, PER COLUMN, WHETHER OR NOT THEY UNSUBSCRIBED FROM VENUEPLAY');
  var withAndWithout = [[], ['alan@example.com.au']];
  for (var i = 0; i < withAndWithout.length; i++) {
    var lab = withAndWithout[i].length ? ' (also on venueplay\'s stop list)' : ' (not on venueplay\'s stop list)';
    base(withAndWithout[i]); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: ' ALAN@Example.com.au ', mobile: '0412000999' });
    r = await csv(); row = rowOf(r.csv, 'Alan');
    check('opt-in file' + lab + ': his own yes row is gone, the withdrawn email blanked on the coaster row, his other number stays',
      !r.threw && r.count === 1 && row && row[3] === '' && row[4] === '0412000999' && !/412000001/.test(r.csv), r);
    base(withAndWithout[i]); untick('alan@example.com.au', '+61412000001'); entrant('e1', { first_name: 'Alan', email: 'Alan@Example.com.au', phone: '+61400000555' });
    p = await raffle(); var prow = rowOf(p.body && p.body.csv, 'Alan', true);
    check('raffle file' + lab + ': the withdrawn email blanked, the number kept', p.status === 200 && prow && prow[4] === '' && prow[5] === '0400000555', p.body);
  }
  base([]); untick('alan@example.com.au', '+61412000001');
  r = await csv();
  check('an untick with no other row: Alan is not in the file at all', !r.threw && !rowOf(r.csv, 'Alan') && r.count === 0, r);

  print('(6) VENUEPLAY\'S OWN LIST STILL HONOURS VENUEPLAY\'S STOP LIST');
  base(['pat@hotel.example']);
  DB.venueplay_founding = [{ venue_name: 'Hotel One', contact_name: 'Pat', contact_email: 'Pat@Hotel.example', mobile: null, postcode: null, created_at: T0, status: 'active', marketing_opt_in: true },
                           { venue_name: 'Hotel Two', contact_name: 'Sam', contact_email: 'sam@hotel.example', mobile: null, postcode: null, created_at: T0, status: 'active', marketing_opt_in: true }];
  var m = await vpaHandleVenueMarketingExport({ url: 'https://api.example/admin/venue-marketing-export', headers: { get: function () { return ''; } } }, ENV, J);
  check('HQ\'s venue marketing file (venueplay\'s own list): Pat held back and counted, Sam stays', m.status === 200 && m.body.count === 1 && m.body.held_back_unsubscribed === 1 && /Sam/.test(m.body.csv) && !/Pat/.test(m.body.csv), m.body);
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(url))) return Promise.resolve(resp(503, 'down')); return rigFetch(url, opts); };
  m = await vpaHandleVenueMarketingExport({ url: 'https://api.example/admin/venue-marketing-export', headers: { get: function () { return ''; } } }, ENV, J); fetch = rigFetch;
  check('...and refuses (503) when venueplay\'s stop list cannot be read', m.status === 503 && !(m.body && m.body.csv), m.body);

  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function body(name) { var i = src.indexOf('async function ' + name + '('); if (i < 0) return ''; var j = src.indexOf('\nasync function ', i + 10), k = src.indexOf('\nfunction ', i + 10); var e = Math.min(j < 0 ? src.length : j, k < 0 ? src.length : k); return src.slice(i, e); }
  check('source: the player files never call vpaUnsubscribedSet (vpaOptinCsv, vpbPurchaseRaffleExport)', body('vpaOptinCsv').length > 500 && body('vpbPurchaseRaffleExport').length > 500
    && body('vpaOptinCsv').indexOf('vpaUnsubscribedSet(') < 0 && body('vpbPurchaseRaffleExport').indexOf('vpaUnsubscribedSet(') < 0);
  check('source: venueplay\'s own sends still read it (venue marketing file, host product updates, monthly report)', /vpaUnsubscribedSet\(env\)/.test(body('vpaHandleVenueMarketingExport'))
    && /vpaUnsubscribedSet\(env\)/.test(body('vpaHostUpdatesRecipients')) && /vpaUnsubscribedSet\(env\)/.test(body('vprMonthlySweep')));
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + (e && e.message || e) + ' ' + (e && e.stack)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) { print(fails + ' of ' + ran + ' checks FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
