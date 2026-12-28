/* HQ REMOVE LOGIN TAKES THE VENUE'S SCREEN KEY WITH IT (audit A21-S1, 28 Dec 2026).

   Every staff console is handed the venue's PRIVATE screen signing key (/host/signing/private, venueplay-game.js),
   so anyone who was ever staff may have kept a copy, and deleting the key row (the next console mints a fresh pair)
   is the only way to revoke it. Every removal path did that except HQ > Venue > Logins > Remove login
   (vpaHandleLoginRemove): the login and its staff row went, the key kept working. Runs the REAL billing Worker
   (tools/rig-billing-worker.js) against a fake PostgREST and a fake Supabase Auth. It proves:

     1. a removed login's venue loses its key row; another venue's key is untouched
     2. a refused Auth delete (row put back) rotates nothing; a refused remove (409/400) rotates nothing
     3. a login on no venue rotates nothing; a key delete that fails is forgiven like every other path
     4. GUARD: every Worker function that deletes a vp_venue_staff row rotates the key (or is a named exception)

   Run from the repo root:  jsc tools/test-login-remove-rotates-28dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }
function section(t) { print(''); print(t); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };

function U(n) { return '71000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var DEAN = U(1), SARAH = U(11), HOST2 = U(12), LONELY = U(15), PUBOWNER = U(16);
var BAR = '81000000-0000-4000-8000-000000000001', PUB = '81000000-0000-4000-8000-000000000002';
var DELETES = [], AUTH_FAIL = false;
var rigFetch2 = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), m = /\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(u);
  if (m && opts && opts.method === 'DELETE') {
    DELETES.push(m[1]);
    if (AUTH_FAIL) return Promise.resolve(resp(500, { msg: 'Database error deleting user' }));
    DB.auth = tbl('auth').filter(function (x) { return x.id !== m[1]; });
    return Promise.resolve(resp(200, {}));
  }
  return rigFetch2(url, opts);
};
function world() {
  DB = {}; FAIL = {}; DELETES = []; AUTH_FAIL = false;
  DB.vp_platform_admins = [{ auth_user_id: DEAN, label: 'Dean', role: 'owner' }];
  DB.vp_venues = [{ id: BAR, name: "Sarah's Test Bar", status: 'active' }, { id: PUB, name: 'Deepwater Hotel', status: 'active' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: BAR, auth_user_id: SARAH, role: 'manager' }, { id: 's2', venue_id: BAR, auth_user_id: HOST2, role: 'host' },
                       { id: 's3', venue_id: PUB, auth_user_id: HOST2, role: 'host' }, { id: 's6', venue_id: PUB, auth_user_id: PUBOWNER, role: 'owner' }];
  DB.auth = [{ id: SARAH, email: 'sarah@gflam.com.au', phone: '61400111222' }, { id: HOST2, email: 'host2@example.com', phone: '' },
             { id: LONELY, email: 'lonely@example.com', phone: '' }, { id: PUBOWNER, email: 'owner@deepwater.example', phone: '' }];
  DB.vp_venue_signing_keys = [{ venue_id: BAR, kid: 'kBAR', public_jwk: {}, private_jwk: {} }, { venue_id: PUB, kid: 'kPUB', public_jwk: {}, private_jwk: {} }];
  DB.vp_admin_audit = [];
}
function as(user, body) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/admin/login-remove', method: 'POST', headers: { get: function (k) { return k === 'Authorization' && user ? 'Bearer ' + user : ''; } },
           text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
var REMOVE = function (user, b) { return vpaHandleLoginRemove(as(user, b), ENV, J); };
function keys() { return tbl('vp_venue_signing_keys').map(function (k) { return k.venue_id === BAR ? 'BAR:' + k.kid : 'PUB:' + k.kid; }).sort().join(','); }
function audits(a) { return tbl('vp_admin_audit').filter(function (x) { return x.action === a; }); }
function hasAuth(id) { return tbl('auth').some(function (x) { return x.id === id; }); }

(async function () {
  section('1. REMOVED: the venue\'s key goes with the login, only that venue\'s');
  world();
  var r = await REMOVE(DEAN, { auth_user_id: SARAH, venue_id: BAR, confirm: 'sarah@gflam.com.au' });
  check('removed (200), the login and its staff row gone', r.status === 200 && r.body.ok && !hasAuth(SARAH) && DELETES.length === 1, r.body);
  check('Sarah\'s Test Bar has no key row now: the next console mints a fresh pair', keys() === 'PUB:kPUB', keys());
  check('Deepwater Hotel\'s key, a venue she was never on, is untouched', tbl('vp_venue_signing_keys').some(function (k) { return k.venue_id === PUB && k.kid === 'kPUB'; }), keys());
  var a = audits('login_removed')[0] || {};
  check('the audit row says the screens were re-secured (1 venue)', a.detail && a.detail.screens_resecured === 1 && a.detail.venue_id === BAR, a);

  section('2. NOTHING REMOVED, NO KEY CHANGED');
  world(); AUTH_FAIL = true;
  r = await REMOVE(DEAN, { auth_user_id: SARAH, venue_id: BAR, confirm: 'sarah@gflam.com.au' });
  check('Supabase refuses the delete: 502, her row is put back, and BOTH keys are still there', r.status === 502 && hasAuth(SARAH) && keys() === 'BAR:kBAR,PUB:kPUB', { s: r.status, k: keys() });
  world();
  r = await REMOVE(DEAN, { auth_user_id: HOST2, venue_id: BAR, confirm: 'host2@example.com' });
  check('a login on another venue too: 409, no key changed', r.status === 409 && keys() === 'BAR:kBAR,PUB:kPUB', { s: r.status, k: keys() });
  r = await REMOVE(DEAN, { auth_user_id: SARAH, venue_id: BAR, confirm: 'host2@example.com' });
  check('a confirm that names another login: 400, no key changed', r.status === 400 && keys() === 'BAR:kBAR,PUB:kPUB', { s: r.status, k: keys() });

  section('3. NO VENUE, AND A KEY DELETE THE DATABASE REFUSES');
  world();
  r = await REMOVE(DEAN, { auth_user_id: LONELY, confirm: 'lonely@example.com' });
  check('a login on no venue: removed, no venue\'s key touched, audit says 0', r.status === 200 && keys() === 'BAR:kBAR,PUB:kPUB' &&
    (audits('login_removed')[0] || { detail: {} }).detail.screens_resecured === 0, { s: r.status, k: keys(), a: audits('login_removed') });
  world(); FAIL['vp_venue_signing_keys:DELETE'] = 1;
  r = await REMOVE(DEAN, { auth_user_id: SARAH, venue_id: BAR, confirm: 'sarah@gflam.com.au' });
  check('the key delete fails: forgiven as on every other path (the login is still removed), and the audit says 0 re-secured',
    r.status === 200 && !hasAuth(SARAH) && (audits('login_removed')[0] || { detail: {} }).detail.screens_resecured === 0, { s: r.status, a: audits('login_removed') });

  section('4. GUARD: every function that deletes a staff row rotates the venue key');
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js').replace(/\/\*[\s\S]*?\*\//g, '');
  var parts = src.split(/\n(?=(?:async )?function \w+)/), deleters = {}, missing = [];
  // vpbMarketingRemove: role=eq.marketing only, and requireStaff (venueplay-game.js) never gives a marketing login the key.
  var EXEMPT = { vpbMarketingRemove: true };
  parts.forEach(function (p) {
    var m = /^(?:async )?function (\w+)/.exec(p);
    if (!m) return;
    if (!/vpaDelete\(env, 'vp_venue_staff'|'DELETE', 'vp_venue_staff'/.test(p)) return;
    deleters[m[1]] = true;
    if (!EXEMPT[m[1]] && !/vpbRotateScreenKeys\(|'DELETE', 'vp_venue_signing_keys'/.test(p)) missing.push(m[1]);
  });
  var names = Object.keys(deleters).sort();
  check('the staff-row deleters are found (7, Remove login among them)', names.length === 7 && deleters.vpaHandleLoginRemove && deleters.vpbRemoveHost && deleters.vphStaffRelease, names);
  check('every one of them rotates the key, except the marketing-only remove', missing.length === 0, missing);
  var body = (parts.filter(function (p) { return /^async function vpaHandleLoginRemove\(/.test(p); })[0] || '');
  check('in Remove login the rotation comes AFTER the Auth delete has succeeded (a refused delete never rotates)',
    body.indexOf('vpbRotateScreenKeys(env, [venueId])') > body.indexOf('if (!res.ok) {') && body.indexOf('if (!res.ok) {') > 0, body.slice(0, 80));
  var game = readFile('venueplay-backend/worker/venueplay-game.js');
  check('the exemption still holds: the game Worker\'s staff check names owner, manager and host only (never marketing)',
    /role=in\.\(owner,manager,host\)/.test(game) && !/role=in\.\([^)]*marketing/.test(game));

  print('');
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
  finished = true;
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); print('FAILED: threw'); });
