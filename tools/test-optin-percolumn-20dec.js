/* A WITHDRAWN DETAIL IS BLANKED PER COLUMN, NEVER EXPORTED WITH THE OTHER HALF OF ITS ROW (R13, review r4 M1 L1 L2 L7 L8, N1).
   When a person unticks a venue's offers box, a row that carries THEIR real mobile (or email) from that profile's own yes rows at that
   venue goes out WITHOUT that detail; a row is dropped whole only when it is linked to the profile, or nothing usable is left in it.
   So a half-match neither leaks (r3's "both halves agree" let Alan's real mobile out with a second email) nor costs the other
   person their row (a flatmate's email stays, the wife's mobile stays). Real numbers are matched (Al +61400000555, Hally
   +61400000777: r3's placeholder handling had hidden them); only a genuine placeholder is no number. The consent read FAILS CLOSED:
   a 404, a 400 42703 or a 503 on it holds the file (503), it never exports everyone (r4 N1). DATE OF BIRTH is in no HQ, marketing or
   View-as file (asserted again here).
   RUNS the real vpaOptinCsv, vpbOptinExport, vpaHandleAdminOptinExport, vpbPurchaseRaffleExport on tools/rig-billing-worker.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-optin-percolumn-20dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
if (typeof URL === 'undefined') URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (x) { var i = x.indexOf('='); sp[decodeURIComponent(x.slice(0, i))] = decodeURIComponent(x.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
vpaRequireAdmin = async function () { return { id: 'admin-1', label: 'Dean', role: 'owner' }; };
var A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
var VEN = [{ id: A, name: 'The Royal' }];
var T0 = '2026-11-10T10:00:00Z', T1 = '2026-11-25T10:00:00Z', T2 = '2026-12-05T10:00:00Z', T3 = '2026-12-10T10:00:00Z';
var HQREQ = { url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } };
function base() {
  DB = {}; DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }]; DB.vp_sessions = [{ id: 's', venue_id: A }];
  DB.vp_players = []; DB.vp_captures = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_admin_audit = [];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: A, name: 'Summer' }]; DB.vp_purchase_raffle_entrants = [];
}
function view() {
  var out = [];
  DB.vp_players.forEach(function (r) { if (r.marketing_optin !== true) return; out.push({ venue_id: DB.vp_sessions.filter(function (x) { return x.id === r.session_id; })[0].venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: r.date_of_birth || null, src: 'player', row_id: r.id }); });
  DB.vp_captures.forEach(function (r) { if (r.marketing_optin !== true || r.during_game === false) return; out.push({ venue_id: r.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'capture', row_id: r.id }); });
  DB.v_vp_player_optins = out;
}
/* Alan unticks: yes T1, no T2; his own yes row carries the given email and mobile */
function untick(email, mobile, dob) {
  DB.vp_player_consents.push({ id: 'c1', venue_id: A, known_id: 'k-new', party: 'venue', granted: true, created_at: T1 }, { id: 'c2', venue_id: A, known_id: 'k-new', party: 'venue', granted: false, created_at: T2 });
  DB.vp_known_players.push({ id: 'k-new', mobile: mobile, email: email });
  DB.vp_players.push({ id: 'pl', session_id: 's', marketing_optin: true, marketing_optin_at: T1, known_id: 'k-new', first_name: 'Alan', email: email, mobile: mobile, date_of_birth: dob || null });
}
function coaster(f) { DB.vp_captures.push(Object.assign({ id: 'cc' + DB.vp_captures.length, venue_id: A, source: 'coaster', during_game: false, marketing_optin: true, marketing_optin_at: T0, known_id: null }, f)); }
function entrant(id, f) { DB.vp_purchase_raffle_entrants.push(Object.assign({ id: id, raffle_id: 'r1', venue_id: A, last_name: 'X', marketing_opt_in: true, opted_in_at: T0, member_capture_id: null }, f)); }
function lines(csv) { return String(csv || '').trim().split('\n').slice(1); }
function cells(csv) { return lines(csv).map(function (l) { return l.split(','); }); }
function rowOf(csv, first, rafCols) { return cells(csv).filter(function (c) { return c[rafCols ? 2 : 1] === first; })[0]; }
async function csv() { view(); try { return await vpaOptinCsv(ENV, VEN); } catch (e) { return { threw: String(e && e.message || e) }; } }
function rq(body) { return { headers: { get: function () { return ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }
var realGate = vpbOptinGate;
function gateAs(role, acting) { vpbOptinGate = async function () { return { o: { venues: VEN, account: { id: 'f1' }, role: role, actingAsAdmin: !!acting, authUserId: 'u1' } }; }; }
async function raffle() { view(); gateAs('owner'); var r = await vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); vpbOptinGate = realGate; return r; }
var rigFetch = fetch;
async function safe(f) { try { return await f(); } catch (e) { return { status: 500, body: { error: String(e && e.message || e) } }; } }
var NOAL = /412000001|0412 000 001/;
(async function () {
  print('A HALF-MATCH BLANKS ONLY THE WITHDRAWN COLUMN (the opt-in file)');
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan.work@example.com.au', mobile: '0412000001' });
  var r = await csv(), row = rowOf(r.csv, 'Alan');
  check('L1 his real mobile with a second email of his: the mobile is blanked, no 0412000001 anywhere, the other email stays', !r.threw && row && !NOAL.test(r.csv) && row[3] === 'alan.work@example.com.au' && row[4] === '', r);
  base(); untick(null, '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000001' });
  r = await csv(); row = rowOf(r.csv, 'Alan');
  check('L2 his game yes row had a mobile and no email (email was off that night): the coaster row with mobile and email loses the mobile', !r.threw && row && !NOAL.test(r.csv) && row[3] === 'alan@example.com.au', r);
  base(); untick(null, '+61412000001');
  DB.vp_captures.push({ id: 'jl', venue_id: A, source: 'list', during_game: true, marketing_optin: true, marketing_optin_at: T0, first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412 000 001', known_id: null });
  r = await csv();
  check('L2b a /join/list row with the same mobile and his email: mobile blanked', !r.threw && !NOAL.test(r.csv) && lines(r.csv).length === 1, r);
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000999' });
  r = await csv(); row = rowOf(r.csv, 'Alan');
  check('L3 his email with another real number of his (an old SIM): the email is blanked, the number goes out', !r.threw && row && !/alan@example/.test(r.csv) && row[3] === '' && row[4] === '0412000999', r);
  base(); untick('alan@example.com.au', '0400000000'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000001' });
  r = await csv(); row = rowOf(r.csv, 'Alan');
  check('L5 his profile row has a placeholder number: his email on a coaster row with a real mobile is still blanked', !r.threw && row && !/alan@example/.test(r.csv) && row[3] === '' && row[4] === '0412000001', r);
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@gmial.com', mobile: '0412000001' });
  r = await csv(); row = rowOf(r.csv, 'Alan');
  check('L6 an email typo with his real mobile: the mobile is blanked', !r.threw && row && !NOAL.test(r.csv) && row[3] === 'alan@gmial.com', r);

  print('A ROW THAT HAS NOTHING USABLE LEFT GOES WHOLE');
  base(); untick('alan@example.com.au', '+61412000001');
  coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000001' }); coaster({ first_name: 'Alan', email: null, mobile: '0412000001' });
  coaster({ first_name: 'Alan', email: 'ALAN@example.com.au', mobile: null }); coaster({ first_name: 'Al', email: 'alan@example.com.au', mobile: '0400000000' });
  coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' });
  r = await csv();
  check('both halves, mobile only, email only (another case), email with a placeholder number: all four off; Zed stays', !r.threw && r.count === 1 && rowOf(r.csv, 'Zed') && !/Alan|Al,/.test(r.csv), r);

  print('THE OTHER PERSON ON A SHARED ROW KEEPS THEIR HALF');
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Flat', email: 'flatmate@example.com.au', mobile: '0412 000 001' });
  r = await csv(); row = rowOf(r.csv, 'Flat');
  check('a flatmate\'s email on Alan\'s phone: her email stays, Alan\'s number goes', !r.threw && row && row[3] === 'flatmate@example.com.au' && !NOAL.test(r.csv), r);
  base(); untick('smiths@bigpond.com', '+61412000011');
  coaster({ first_name: 'Wife', email: 'Smiths@Bigpond.com', mobile: '0412 000 012' });
  r = await csv(); row = rowOf(r.csv, 'Wife');
  check('the husband unticks: the wife on the shared family email keeps her own mobile, the shared email is blanked', !r.threw && row && row[4] === '0412 000 012' && row[3] === '', r);
  base(); untick('xan@example.com.au', '0400000000');
  for (var q = 0; q < 3; q++) coaster({ first_name: 'Real' + q, email: 'real' + q + '@example.com.au', mobile: '0400 000 000', marketing_optin_at: T1 });
  r = await csv();
  check('a placeholder number shared by strangers removes nobody (Q2), and their rows keep it', !r.threw && r.count === 3 && /Real2,,real2@example.com.au,0400 000 000/.test(r.csv), r);

  print('WHAT IS NOT TOUCHED');
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'later@example.com.au', mobile: '0412000001', marketing_optin_at: T3 });
  r = await csv();
  check('a yes AFTER the untick keeps its mobile', !r.threw && /The Royal,Alan,,later@example.com.au,0412000001,/.test(r.csv), r);
  base(); untick('alan@example.com.au', '+61412000001');
  DB.vp_venues.push({ id: B, name: 'The Anchor', founding_id: 'f1' }); DB.vp_sessions.push({ id: 's2', venue_id: B });
  DB.vp_players.push({ id: 'p2', session_id: 's2', marketing_optin: true, marketing_optin_at: T0, known_id: null, first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001' });
  view(); try { r = await vpaOptinCsv(ENV, [VEN[0], { id: B, name: 'The Anchor' }]); } catch (e) { r = { threw: String(e) }; }
  check('his row at ANOTHER venue (never unticked there) keeps both details', !r.threw && /The Anchor,Alan,,alan@example.com.au,'\+61412000001,/.test(r.csv) && !/The Royal/.test(r.csv), r);

  print('THE PURCHASE RAFFLE FILE, THE SAME RULE (L7, L8)');
  base(); untick(null, '+61412000001'); entrant('e1', { first_name: 'Alan', email: 'alan@example.com.au', phone: '+61412000001' });
  var p = await raffle(), prow = p.body && rowOf(p.body.csv, 'Alan', true);
  check('L7 the profile row has a mobile only; the entrant has the mobile and an email: mobile blanked, count 1', p.status === 200 && prow && p.body.count === 1 && !NOAL.test(p.body.csv) && prow[4] === 'alan@example.com.au' && prow[5] === '', p.body);
  base(); untick('alan@example.com.au', '+61412000001');
  entrant('e2', { first_name: 'Al', email: 'Alan@Example.com.au', phone: '+61400000555' }); entrant('e3', { first_name: 'Hally', email: 'ALAN@example.com.au', phone: '+61400000777' });
  entrant('e4', { first_name: 'Pl', email: 'alan@example.com.au', phone: '0400000000' }); entrant('e5', { first_name: 'Dot', email: 'dot@example.com.au', phone: '+61412000011' });
  p = await raffle();
  var al = p.body.csv && rowOf(p.body.csv, 'Al', true), hally = p.body.csv && rowOf(p.body.csv, 'Hally', true);
  check('L8 Al (+61400000555) and Hally (+61400000777) are real numbers: their rows go out with the number and WITHOUT Alan\'s email', p.status === 200 && al && hally && al[5] === '0400000555' && hally[5] === '0400000777' && al[4] === '' && hally[4] === '' && !/alan@/i.test(p.body.csv), p.body);
  check('...an entrant with his email and a placeholder number goes whole; Dot stays; count 3', p.status === 200 && !rowOf(p.body.csv, 'Pl', true) && rowOf(p.body.csv, 'Dot', true) && p.body.count === 3, p.body);
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Al', email: 'alan@example.com.au', mobile: '0400000555' }); coaster({ first_name: 'Hally', email: 'alan@example.com.au', mobile: '+61 400 000 777' });
  r = await csv();
  check('...and the same two real numbers in the opt-in file: numbers kept, his email gone', !r.threw && r.count === 2 && /,Al,,,0400000555,/.test(r.csv) && /,Hally,,,'\+61 400 000 777,/.test(r.csv) && !/alan@/.test(r.csv), r);

  print('A HALF-WITHHELD ROW CARRIES NO DATE OF BIRTH, AND NEVER LENDS ONE (r5 M1)');
  base(); untick('alan@example.com.au', '+61412000001');
  DB.vp_players.push({ id: 'old', session_id: 's', marketing_optin: true, marketing_optin_at: T0, known_id: null, first_name: 'Alan', email: 'alan.work@example.com.au', mobile: '0412000001', date_of_birth: '1980-05-05' });
  view(); gateAs('owner'); var d1 = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('F5 owner file: Alan\'s old row (his mobile withheld, another email of his stays) goes out with NO date of birth', d1.status === 200 && /alan.work@/.test(d1.body.csv) && !/1980-05-05/.test(d1.body.csv) && !NOAL.test(d1.body.csv), d1.body);
  base(); untick('alan@example.com.au', '+61412000001');
  DB.vp_players.push({ id: 'old', session_id: 's', marketing_optin: true, marketing_optin_at: T0, known_id: null, first_name: 'Alan', email: 'flat@example.com.au', mobile: '0412000001', date_of_birth: '1980-05-05' });
  DB.vp_players.push({ id: 'fl', session_id: 's', marketing_optin: true, marketing_optin_at: T3, known_id: null, first_name: 'Flat', email: 'flat@example.com.au', mobile: '0412999888', date_of_birth: null });
  view(); gateAs('owner'); d1 = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('F5 lending: Flat\'s own row (same email as Alan\'s old row, no DOB of her own) does not take Alan\'s date of birth', d1.status === 200 && /Flat/.test(d1.body.csv) && !/1980-05-05/.test(d1.body.csv), d1.body);
  base(); coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' });
  DB.vp_players.push({ id: 'pz', session_id: 's', marketing_optin: true, marketing_optin_at: T0, known_id: null, first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099', date_of_birth: '1975-01-02' });
  view(); gateAs('owner'); d1 = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  check('control: an untouched row still carries its date of birth in the owner\'s file', d1.status === 200 && /1975-01-02/.test(d1.body.csv), d1.body);

  print('EMAIL SPELLINGS OF THE SAME MAILBOX ARE MATCHED (r5 S2)');
  var spell = [['a +tag (alan+royal@)', 'alan+royal@example.com.au'], ['Name <addr>', 'Alan <alan@example.com.au>'], ['mailto:', 'mailto:alan@example.com.au'], ['a trailing dot', 'alan@example.com.au.'], ['a zero-width character', 'al\u200Ban@example.com.au'], ['upper case and spaces', '  ALAN@Example.com.au ']];
  for (var si = 0; si < spell.length; si++) {
    base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Sp', email: spell[si][1], mobile: '0412000777' });
    r = await csv(); row = rowOf(r.csv, 'Sp'); p = null;
    check(spell[si][0] + ': the email is blanked, the row\'s own mobile stays', !r.threw && row && row[3] === '' && row[4] === '0412000777' && !/alan/i.test(r.csv), r);
  }
  base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Sp', email: 'alan+royal@example.com.au', mobile: '0412000777' }); coaster({ first_name: 'Other', email: 'alan@example.org', mobile: '0412000778' }); coaster({ first_name: 'Other2', email: 'alana@example.com.au', mobile: '0412000779' });
  r = await csv();
  check('a different domain or a longer local part is a different person: both keep their email', !r.threw && rowOf(r.csv, 'Other')[3] === 'alan@example.org' && rowOf(r.csv, 'Other2')[3] === 'alana@example.com.au', r);
  base(); untick('alan+a@example.com.au', '+61412000001'); entrant('e1', { first_name: 'Sp', email: 'mailto:Alan+b@example.com.au.', phone: '+61412000777' });
  p = await raffle(); prow = p.body.csv && rowOf(p.body.csv, 'Sp', true);
  check('raffle file, same helper: his profile typed alan+a@, the entrant mailto:Alan+b@...com.au. : email blanked, phone stays', p.status === 200 && prow && prow[4] === '' && prow[5] === '0412000777', p.body);

  print('THE CONSENT READ FAILS CLOSED (r4 N1)');
  function consentFails(resp404) { fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp404); return rigFetch(url, opts); }; }
  var cases = [['a 404 PGRST205 (no table)', resp(404, { code: 'PGRST205', message: 'Could not find the table' })], ['a 400 42703 (no column)', resp(400, { code: '42703', message: 'column does not exist' })], ['a 503', resp(503, 'upstream timeout')]];
  for (var ci = 0; ci < cases.length; ci++) {
    base(); untick('alan@example.com.au', '+61412000001'); coaster({ first_name: 'Alan', email: 'alan@example.com.au', mobile: '0412000001' }); coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' });
    entrant('e1', { first_name: 'Alan', email: 'alan@example.com.au', phone: '+61412000001' });
    consentFails(cases[ci][1]); view();
    r = await csv(); gateAs('owner'); var v = await safe(function () { return vpbOptinExport(rq({}), ENV, J); });
    var hq = await safe(function () { return vpaHandleAdminOptinExport(HQREQ, ENV, J); });
    var pr = await safe(function () { return vpbPurchaseRaffleExport(rq({ venue_id: A }), ENV, J); }); vpbOptinGate = realGate; fetch = rigFetch;
    check(cases[ci][0] + ' on the consent read: no file from the builder, the venue route, HQ and the raffle route (503, no csv)',
      !!r.threw && !r.csv && v.status === 503 && !v.body.csv && hq.status === 503 && !hq.body.csv && pr.status === 503 && !pr.body.csv, [r, v.status, hq.status, pr.status]);
  }
  base(); coaster({ first_name: 'Zed', email: 'zed@example.com.au', mobile: '0412000099' }); r = await csv();
  check('nobody ever unticked (the table is there, empty): everyone who ticked is in the file', !r.threw && r.count === 1, r);

  print('DATE OF BIRTH STAYS OUT OF HQ, MARKETING AND VIEW-AS FILES');
  base(); untick('alan@example.com.au', '+61412000001', '1980-05-05');
  DB.vp_players.push({ id: 'pz', session_id: 's', marketing_optin: true, marketing_optin_at: T0, known_id: null, first_name: 'Zed', email: 'zed@example.com.au', mobile: '+61412000099', date_of_birth: '1975-01-02' });
  view();
  var dobIn = function (c) { return /Date of birth/.test(String(c || '')) || /1975-01-02|1980-05-05/.test(String(c || '')); };
  gateAs('owner'); var vo = await vpbOptinExport(rq({}), ENV, J);
  gateAs('marketing'); var vm = await vpbOptinExport(rq({}), ENV, J);
  gateAs('owner', true); var vv = await vpbOptinExport(rq({}), ENV, J); vpbOptinGate = realGate;
  var vh = await vpaHandleAdminOptinExport(HQREQ, ENV, J);
  check('the venue owner\'s own file has Zed\'s date of birth (the control) and still no Alan', vo.status === 200 && /1975-01-02/.test(vo.body.csv) && !/1980-05-05|Alan/.test(vo.body.csv), vo.body);
  check('the marketing login, HQ View as and HQ\'s own file carry no date of birth', vm.status === 200 && !dobIn(vm.body.csv) && vv.status === 200 && !dobIn(vv.body.csv) && vh.status === 200 && !dobIn(vh.body.csv), [vm.body, vv.body, vh.body]);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('source: HQ\'s route passes no withDob; the venue route keeps owner-or-manager only',
    /try \{ res = await vpaOptinCsv\(env, venues\); \}/.test(src) && !/await vpaOptinCsv\(env, venues, /.test(src)
    && /vpaOptinCsv\(env, o\.venues, \{ withDob: !o\.actingAsAdmin && o\.role !== 'marketing' \}\)/.test(src));
  check('source: both files use vpaOptinWithhold; the consent read has no catch that returns "nobody unticked"',
    /const w = vpaOptinWithhold\(said, r\);/.test(src) && /vpaOptinWithhold\(said, \{ venue_id: venueId/.test(src) && !/if \(missing\(e\)\) return out/.test(src));
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + (e && e.message || e) + ' ' + (e && e.stack)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) { print(fails + ' of ' + ran + ' checks FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
