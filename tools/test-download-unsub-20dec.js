/* NOBODY WHO ASKED US TO STOP IS IN A PLAYER DOWNLOAD (playerdata breaker N1, 20 Dec 2026).
   The venue marketing export has always left out vp_unsubscribes (the list /unsubscribe writes: "You will not hear from us
   again at <email>"). The PLAYER downloads never read it: the venue's opt-in file, HQ's opt-in file and the purchase raffle
   opt-in file. Now all three leave out a row whose email is on vp_unsubscribes (any case, spaces trimmed), and say how many
   were held back. The unsubscribe list is read the fail-closed way (vpaUnsubscribedSet): a failed read refuses the file.
   There is no mobile list in the database: an SMS STOP is kept by the text provider, so mobiles are not matched here.
   RUNS the real vpaOptinCsv, vpaHandleAdminOptinExport and vpbPurchaseRaffleExport on tools/rig-billing-worker.js.
   REVERSED 22 Dec 2026 (Dean, INBOX 1318 t13: "venueplay's own unsubscribes stay separate from each venue's list, and a later
   opt-in at a venue counts"). vp_unsubscribes is venueplay's OWN stop list and is no longer read by any of the three player
   files: every check below now holds the opposite of what it held on 20 Dec, one for one (same 10 checks, same world).
   tools/test-unsub-separate-22dec.js is the full suite for the new rule.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-download-unsub-20dec.js */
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
function world() {
  DB = {};
  DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }];
  DB.v_vp_player_optins = [
    { venue_id: A, first_name: 'Ann', last_name: null, email: 'ann@example.com.au', mobile: '+61412000001', postcode: null, opted_in_at: '2026-11-01T10:00:00Z', src: 'player', row_id: 'p1' },
    { venue_id: A, first_name: 'Bob', last_name: null, email: ' Bob@Example.com.au ', mobile: null, postcode: null, opted_in_at: '2026-11-02T10:00:00Z', src: 'player', row_id: 'p2' },
    { venue_id: A, first_name: 'Cy', last_name: null, email: null, mobile: '+61412000003', postcode: null, opted_in_at: '2026-11-03T10:00:00Z', src: 'player', row_id: 'p3' }];
  DB.vp_captures = [];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: A, name: 'Summer' }];
  DB.vp_purchase_raffle_entrants = [
    { id: 'e1', raffle_id: 'r1', venue_id: A, first_name: 'Ann', last_name: 'A', email: 'ann@example.com.au', phone: '+61412000001', marketing_opt_in: true, opted_in_at: '2026-11-01T10:00:00Z' },
    { id: 'e2', raffle_id: 'r1', venue_id: A, first_name: 'Dot', last_name: 'D', email: 'dot@example.com.au', phone: '+61412000004', marketing_opt_in: true, opted_in_at: '2026-11-02T10:00:00Z' }];
  DB.vp_unsubscribes = [{ id: 1, email: 'bob@example.com.au' }, { id: 2, email: 'ann@example.com.au' }];
  DB.vp_admin_audit = [];
}
function has(csv, who) { return String(csv || '').indexOf(',' + who + ',') >= 0; }
var rigFetch = fetch;
(async function () {
  print('THE VENUE\'S OPT-IN FILE');
  world();
  var r = await vpaOptinCsv(ENV, VEN);
  check('Ann unsubscribed from venueplay: still in the venue\'s file (t13)', has(r.csv, 'Ann'), r.csv);
  check('Bob unsubscribed from venueplay, his row has spaces and capitals: still in the venue\'s file', has(r.csv, 'Bob'), r.csv);
  check('Cy (no email, never unsubscribed) stays, and all three are counted', has(r.csv, 'Cy') && r.count === 3, [r.count, r.csv]);
  check('the file no longer carries a held_unsubscribed count', !('held_unsubscribed' in r), r);

  print('HQ\'S FILE');
  world();
  var h = await vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?venue_id=' + A, headers: { get: function () { return ''; } } }, ENV, J);
  check('HQ\'s download has them too, with no held_unsubscribed count', h.status === 200 && h.body.count === 3 && has(h.body.csv, 'Ann') && !('held_unsubscribed' in h.body), h.body);

  print('THE PURCHASE RAFFLE OPT-IN FILE');
  world();
  vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: 'owner', authUserId: 'u1' } }; };
  var pr = await vpbPurchaseRaffleExport({ headers: { get: function () { return ''; } }, json: function () { return Promise.resolve({ venue_id: A }); }, text: function () { return Promise.resolve(JSON.stringify({ venue_id: A })); } }, ENV, J);
  check('Ann unsubscribed from venueplay: still in the raffle file; Dot stays', pr.status === 200 && pr.body.count === 2 && has(pr.body.csv, 'Ann') && has(pr.body.csv, 'Dot'), pr.body);
  check('...and it carries no held_unsubscribed count', !('held_unsubscribed' in pr.body), pr.body);

  print('A FAILED READ OF VENUEPLAY\'S STOP LIST NO LONGER TOUCHES THE PLAYER FILES (they do not read it)');
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_unsubscribes/.test(String(url))) return Promise.resolve(resp(503, 'down')); return rigFetch(url, opts); };
  var bad = null; try { bad = await vpaOptinCsv(ENV, VEN); } catch (e) { bad = { threw: String(e && e.message || e) }; }
  check('the opt-in file still comes out whole', !bad.threw && bad.count === 3, bad);
  pr = await vpbPurchaseRaffleExport({ headers: { get: function () { return ''; } }, json: function () { return Promise.resolve({ venue_id: A }); }, text: function () { return Promise.resolve(JSON.stringify({ venue_id: A })); } }, ENV, J);
  fetch = rigFetch;
  check('the raffle file still comes out (200)', pr.status === 200 && pr.body.count === 2, pr.body);

  world(); DB.vp_unsubscribes = [];
  r = await vpaOptinCsv(ENV, VEN);
  check('nobody unsubscribed: everyone who ticked, the same file', r.count === 3 && !('held_unsubscribed' in r), r);

  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + (e && e.message || e)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
/* a top-level throw is what makes the run exit non-zero (jsc ignores a rejected promise) */
if (fails) { print(fails + ' of ' + ran + ' checks FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
