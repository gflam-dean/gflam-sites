/* AN UNSUBSCRIBED PERSON IS HELD WHOLE, EVEN WHEN THEIR EMAIL COLUMN IS ALSO WITHDRAWN (R13 assembly, 21 Dec 2026).
   r13/download-unsub-20dec holds back a row whose email is on vp_unsubscribes; r13/optin-percolumn-20dec blanks a withdrawn
   email or mobile per column. Merged, the per-column blanking ran FIRST, so the unsubscribe check saw an empty email and a
   person who had unsubscribed AND unticked went out with their MOBILE (before the merge the whole row was held). The fix:
   the unsubscribe match runs on the email as it was read, BEFORE any blanking, so the row is held whole and counted in
   held_unsubscribed exactly as download-unsub counts it; the per-column blanking still applies to everybody else.
   Both files: the venue's opt-in file (vpaOptinCsv, the venue route vpbOptinExport and HQ's vpaHandleAdminOptinExport) and
   the purchase raffle file (vpbPurchaseRaffleExport). RUNS the real handlers on tools/rig-billing-worker.js, the rig the
   percolumn and download-unsub suites use.
   REVISED 22 Dec 2026 (Dean, INBOX 1318 t13: venueplay's own unsubscribes stay separate from each venue's list). The player
   files no longer read vp_unsubscribes, so "held whole" is gone: an unsubscribed person who also unticked is treated exactly
   like anyone who unticked (per-column withhold). Same 16 checks, same worlds; each unsubscribed case now expects what the
   matching NOT-unsubscribed case expects, and no answer carries held_unsubscribed. Withdrawn-only cases are unchanged.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-optin-unsub-withdrawn-21dec.js */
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
var T0 = '2026-11-10T10:00:00Z', T1 = '2026-11-25T10:00:00Z', T2 = '2026-12-05T10:00:00Z';
var HQREQ = { url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } };
function base(unsub) {
  DB = {}; DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }]; DB.vp_sessions = [{ id: 's', venue_id: A }];
  DB.vp_players = []; DB.vp_captures = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_admin_audit = [];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: A, name: 'Summer' }]; DB.vp_purchase_raffle_entrants = [];
  DB.vp_unsubscribes = (unsub || []).map(function (e, i) { return { id: i + 1, email: e }; });
}
function view() {
  var out = [];
  DB.vp_players.forEach(function (r) { if (r.marketing_optin !== true) return; out.push({ venue_id: A, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: r.date_of_birth || null, src: 'player', row_id: r.id }); });
  DB.vp_captures.forEach(function (r) { if (r.marketing_optin !== true || r.during_game === false) return; out.push({ venue_id: r.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'capture', row_id: r.id }); });
  DB.v_vp_player_optins = out;
}
/* Alan says yes (T1) then no (T2) to The Royal; his own yes row carries the given email and mobile */
function untick(email, mobile) {
  DB.vp_player_consents.push({ id: 'c1', venue_id: A, known_id: 'k-new', party: 'venue', granted: true, created_at: T1 }, { id: 'c2', venue_id: A, known_id: 'k-new', party: 'venue', granted: false, created_at: T2 });
  DB.vp_known_players.push({ id: 'k-new', mobile: mobile, email: email });
  DB.vp_players.push({ id: 'pl', session_id: 's', marketing_optin: true, marketing_optin_at: T1, known_id: 'k-new', first_name: 'Alan', email: email, mobile: mobile });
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
async function hq() { view(); return await vpaHandleAdminOptinExport(HQREQ, ENV, J); }
async function raffle() { view(); gateAs('owner'); try { return await vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); } finally { vpbOptinGate = realGate; } }
var rigFetch = fetch;
(async function () {
  print('(1) UNSUBSCRIBED FROM VENUEPLAY AND EMAIL WITHDRAWN AT THE VENUE: THE SAME PER-COLUMN WITHHOLD AS ANYONE (t13)');
  /* L3 shape: his email with another real number of his. Withdrawn alone, the email is blanked and 0412000999 goes out. */
  base(['alan@example.com.au']); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: ' ALAN@Example.com.au ', mobile: '0412000999' });
  coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' });
  var r = await csv();
  var arow = rowOf(r.csv, 'Alan');
  check('opt-in file: his own yes row gone, the coaster row out with the email blanked and 0412000999 kept; Zed stays', !r.threw && arow && arow[3] === '' && arow[4] === '0412000999' && !/412000001/.test(r.csv) && rowOf(r.csv, 'Zed') && r.count === 2, r);
  check('...and nothing is counted as held back unsubscribed (no such count any more)', !r.threw && !('held_unsubscribed' in r), r);
  var v = await venueRoute(), h = await hq();
  check('the venue route and HQ\'s file: the same (0412000999 out, no held_unsubscribed)', v.status === 200 && /0412000999/.test(v.body.csv) && !('held_unsubscribed' in v.body)
    && h.status === 200 && /0412000999/.test(h.body.csv) && !('held_unsubscribed' in h.body), [v.body, h.body]);
  base(['alan@example.com.au']); untick('alan@example.com.au', '+61412000001');
  entrant('e1', { first_name: 'Alan', email: 'Alan@Example.com.au', phone: '+61400000555' }); entrant('e2', { first_name: 'Dot', email: 'dot@example.com.au', phone: '+61412000011' });
  var p = await raffle();
  var aprow = rowOf(p.body.csv, 'Alan', true);
  check('raffle file: the entrant goes out with the withdrawn email blanked and 0400000555 kept; Dot stays', p.status === 200 && aprow && aprow[4] === '' && aprow[5] === '0400000555'
    && !('held_unsubscribed' in p.body) && p.body.count === 2 && rowOf(p.body.csv, 'Dot', true), p.body);

  print('(2) UNSUBSCRIBED FROM VENUEPLAY ONLY: ON THE VENUE\'S FILE (t13)');
  base(['bob@example.com.au']); coaster({ first_name: 'Bob', email: 'bob@example.com.au', mobile: '0412000002' }); coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' });
  r = await csv();
  check('opt-in file: Bob in with 0412000002, Zed stays', !r.threw && rowOf(r.csv, 'Bob') && /0412000002/.test(r.csv) && !('held_unsubscribed' in r) && r.count === 2, r);
  base(['bob@example.com.au']); entrant('e1', { first_name: 'Bob', email: 'bob@example.com.au', phone: '+61412000002' });
  p = await raffle();
  check('raffle file: Bob in', p.status === 200 && p.body.count === 1 && rowOf(p.body.csv, 'Bob', true) && !('held_unsubscribed' in p.body), p.body);

  print('(3) WITHDRAWN ONLY: PER-COLUMN BLANK, AS BEFORE');
  base([]); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000999' });
  r = await csv(); var row = rowOf(r.csv, 'Alan');
  check('opt-in file: his email blanked, the other number goes out, nothing held as unsubscribed', !r.threw && row && row[3] === '' && row[4] === '0412000999' && !('held_unsubscribed' in r), r);
  base([]); untick('alan@example.com.au', '+61412000001'); entrant('e1', { first_name: 'Alan', email: 'alan@example.com.au', phone: '+61400000555' });
  p = await raffle(); var prow = rowOf(p.body.csv, 'Alan', true);
  check('raffle file: email blanked, number kept, nothing held as unsubscribed', p.status === 200 && prow && prow[4] === '' && prow[5] === '0400000555' && !('held_unsubscribed' in p.body), p.body);

  print('(4) NEITHER: EXPORTED');
  base(['someone.else@example.com.au']); coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' }); entrant('e1', { first_name: 'Zed', email: 'zed@example.com.au', phone: '+61412000099' });
  r = await csv(); p = await raffle();
  check('both files: Zed goes out whole, nothing held', !r.threw && /Zed,,zed@example.com.au,0412000099/.test(r.csv) && !('held_unsubscribed' in r)
    && p.status === 200 && p.body.count === 1 && !('held_unsubscribed' in p.body), [r, p.body]);

  print('(5) THE SHARED-ROW CASES STILL BEHAVE');
  base(['alan@example.com.au']); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Flat', email: 'flatmate@example.com.au', mobile: '0412 000 001' });
  r = await csv(); row = rowOf(r.csv, 'Flat');
  check('flatmate (her own email, not unsubscribed, on Alan\'s phone): her email stays, Alan\'s number goes', !r.threw && row && row[3] === 'flatmate@example.com.au' && !/412000001|0412 000 001/.test(r.csv), r);
  base(['other@example.com.au']); untick('smiths@bigpond.com', '+61412000011'); coaster({ first_name: 'Wife', email: 'Smiths@Bigpond.com', mobile: '0412 000 012' });
  r = await csv(); row = rowOf(r.csv, 'Wife');
  check('wife (shared family email withdrawn, NOT unsubscribed): keeps her own mobile, the email blanked', !r.threw && row && row[3] === '' && row[4] === '0412 000 012' && !('held_unsubscribed' in r), r);
  base(['smiths@bigpond.com']); untick('smiths@bigpond.com', '+61412000011'); coaster({ first_name: 'Wife', email: 'Smiths@Bigpond.com', mobile: '0412 000 012' });
  r = await csv(); row = rowOf(r.csv, 'Wife');
  check('...and when that family email IS on venueplay\'s stop list: exactly the same (her mobile out, the email blanked)', !r.threw && row && row[3] === '' && row[4] === '0412 000 012', r);
  base([]); untick('alan@example.com.au', '+61412000001');
  entrant('e2', { first_name: 'Al', email: 'Alan@Example.com.au', phone: '+61400000555' }); entrant('e3', { first_name: 'Hally', email: 'ALAN@example.com.au', phone: '+61400000777' });
  p = await raffle(); var al = rowOf(p.body.csv, 'Al', true), hally = rowOf(p.body.csv, 'Hally', true);
  check('Al and Hally (real numbers, his email, nobody unsubscribed): numbers kept, his email gone', p.status === 200 && al && hally && al[5] === '0400000555' && hally[5] === '0400000777' && al[4] === '' && hally[4] === '' && !('held_unsubscribed' in p.body), p.body);
  base(['alan@example.com.au']); untick('alan@example.com.au', '+61412000001');
  entrant('e2', { first_name: 'Al', email: 'Alan@Example.com.au', phone: '+61400000555' }); entrant('e3', { first_name: 'Hally', email: 'ALAN@example.com.au', phone: '+61400000777' });
  p = await raffle(); al = rowOf(p.body.csv, 'Al', true); hally = rowOf(p.body.csv, 'Hally', true);
  check('...with his email on venueplay\'s stop list: exactly the same (numbers kept, his email gone)', p.status === 200 && p.body.count === 2 && al && hally && al[5] === '0400000555' && hally[5] === '0400000777' && al[4] === '' && hally[4] === '', p.body);

  print('(6) VENUEPLAY\'S STOP LIST DOWN: THE PLAYER FILES DO NOT READ IT, SO THEY STILL COME OUT');
  base(['alan@example.com.au']); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000999' });
  entrant('e1', { first_name: 'Alan', email: 'alan@example.com.au', phone: '+61400000555' });
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(url))) return Promise.resolve(resp(503, 'down')); return rigFetch(url, opts); };
  r = await csv(); var hh = null; try { hh = await hq(); } catch (e) { hh = { status: 500, body: { error: String(e) } }; }
  p = await raffle(); fetch = rigFetch;
  check('the opt-in builder, HQ and the raffle route all answer with their file', !r.threw && !!r.csv && hh.status === 200 && !!hh.body.csv && p.status === 200 && !!p.body.csv, [r, hh.status, p.status]);

  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var oc = src.slice(src.indexOf('async function vpaOptinCsv('), src.indexOf('async function vpaOptinCsv(') + 9000);
  var pr = src.slice(src.indexOf('async function vpbPurchaseRaffleExport('), src.indexOf('async function vpbPurchaseRaffleExport(') + 5000);
  check('source: neither file matches venueplay\'s stop list any more; both still apply the per-column withhold', oc.indexOf('unsub[em0]') < 0 && oc.indexOf('vpaOptinWithhold(said, r)') > 0
    && pr.indexOf('unsub[em0]') < 0 && pr.indexOf('vpaOptinWithhold(said,') > 0);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + (e && e.message || e) + ' ' + (e && e.stack)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) { print(fails + ' of ' + ran + ' checks FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
