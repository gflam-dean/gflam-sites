/* A VENUE OWNER CANNOT MOVE A HOST PLAN'S LOGIN TO ANOTHER MOBILE (hosts breaker, 20 Dec 2026, MUST H1).

   Account > People > Edit mobile (POST /account/host-mobile, vpbHostMobile) lets a venue owner (or a manager with Add hosts)
   change the mobile of any login that is staff on THIS account and nowhere else. A host plan's own login (vp_host_accounts) or
   a team host (vp_host_team) that has no pub yet, or has none now, has no staff row anywhere else, so it passed that test:
   a free-month venue owner who knew a new host's mobile added them as a free host (Add host takes any mobile), pressed
   Edit mobile, and the host account (bills, card page, team, pubs) moved to a number the owner chose. The real host was
   locked out. Now such a login is refused, in words that send them to us, and a read that fails changes nothing.
     1. the host plan's own login, no other venue: 409, no change to Auth, no audit row
     2. a team host with no venue picked: the same
     3. a plain host (no host account, no team row) is changed exactly as before
     4. a read of the host accounts or the team that fails: 503, nothing changed
     5. the team table missing (before migration 262): 404 reads as "not on a team", the plain host is changed
     6. the words: no em or en dash, venueplay lowercase, nothing about whose account it is
   Run from the repo root:  jsc tools/test-host-login-takeover-20dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
function settle() { for (var i = 0; i < 20; i++) drainMicrotasks(); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };

function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), MGR = U(2), MGR_NO = U(3), HOST = U(4), HOST_X = U(5), FULL = U(6), ADMINHOST = U(7), HOST_PUB = U(8), TAKEN = U(9), MARKET = U(10);
var DEAN = U(20), ACCOUNTS = U(21), STRANGER = U(22);
var PUTS = [], AUTH_PAGE_FAIL = false, AUTH_PUT_FAIL = 0, STAFF_FAIL_FOR = null;
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url); opts = opts || {};
  /* Fail the one staff read of a login's every venue, with its permissions (never the caller's own, which vpbRequireOwner makes first). */
  if (STAFF_FAIL_FOR && u.indexOf('/rest/v1/vp_venue_staff?') !== -1 && u.indexOf('auth_user_id=eq.' + STAFF_FAIL_FOR) !== -1 && u.indexOf('select=venue_id,role,permissions') !== -1) return Promise.resolve(resp(503, 'upstream blip'));
  var one = /\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(u);
  if (one && opts.method === 'PUT') {
    var b = JSON.parse(opts.body); PUTS.push({ id: one[1], body: b });
    if (AUTH_PUT_FAIL) { AUTH_PUT_FAIL--; return Promise.resolve(resp(500, { msg: 'Database error updating user' })); }
    var d = String(b.phone).replace(/[^\d]/g, '');
    if (tbl('auth').some(function (x) { return x.id !== one[1] && String(x.phone || '').replace(/[^\d]/g, '') === d; }))
      return Promise.resolve(resp(422, { msg: 'Phone number already registered by another user', error_code: 'phone_exists' }));
    var hit = tbl('auth').filter(function (x) { return x.id === one[1]; })[0];
    if (!hit) return Promise.resolve(resp(404, { msg: 'User not found' }));
    hit.phone = d; return Promise.resolve(resp(200, hit));
  }
  /* The user list, PAGED the way Auth pages it, so the strict search ends on an empty page. */
  var pg = /\/auth\/v1\/admin\/users\?per_page=(\d+)&page=(\d+)/.exec(u);
  if (pg) {
    if (AUTH_PAGE_FAIL) return Promise.resolve(resp(503, { msg: 'upstream' }));
    var per = +pg[1], page = +pg[2];
    return Promise.resolve(resp(200, { users: tbl('auth').slice((page - 1) * per, page * per) }));
  }
  return rigFetch(url, opts);
};
function world() {
  DB = {}; FAIL = {}; PUTS = []; AUTH_PAGE_FAIL = false; AUTH_PUT_FAIL = 0; STAFF_FAIL_FOR = null;
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royalhotel.example', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1' },
                           { id: 'f2', contact_email: 'boss@elsewhere.example', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_2' }];
  DB.vp_venues = [{ id: 'vA', name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active', max_players: 80, created_at: '2026-01-01T00:00:00Z' },
                  { id: 'vB', name: 'The Anchor Hotel', founding_id: 'f1', slug: 'anchor', status: 'active', max_players: 50, created_at: '2026-01-02T00:00:00Z' },
                  { id: 'vZ', name: 'Somebody Else Tavern', founding_id: 'f2', slug: 'else', status: 'active', max_players: 50, created_at: '2026-01-03T00:00:00Z' }];
  DB.vp_platform_admins = [{ auth_user_id: DEAN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCOUNTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: ADMINHOST, label: 'Harry', role: 'staff' }];
  DB.vp_venue_staff = [
    /* The owner is NAMED (migration 146, is_account_owner; security audit 3 Nov 2026 H2), stored as manager the way provisioning writes it. */
    { id: 's1', auth_user_id: OWNER, venue_id: 'vA', role: 'manager', permissions: null, is_account_owner: true }, { id: 's2', auth_user_id: OWNER, venue_id: 'vB', role: 'manager', permissions: null, is_account_owner: true },
    { id: 's3', auth_user_id: MGR, venue_id: 'vA', role: 'manager', permissions: { add_hosts: true, billing: false } },
    { id: 's4', auth_user_id: MGR_NO, venue_id: 'vA', role: 'manager', permissions: { add_hosts: false } },
    { id: 's5', auth_user_id: HOST, venue_id: 'vA', role: 'host', permissions: null, display_name: 'Sam' },
    { id: 's6', auth_user_id: HOST_X, venue_id: 'vA', role: 'host', permissions: null }, { id: 's7', auth_user_id: HOST_X, venue_id: 'vZ', role: 'host', permissions: null },
    { id: 's8', auth_user_id: FULL, venue_id: 'vA', role: 'manager', permissions: null },
    { id: 's9', auth_user_id: ADMINHOST, venue_id: 'vA', role: 'host', permissions: null },
    { id: 's10', auth_user_id: HOST_PUB, venue_id: 'vB', role: 'host', permissions: null },
    { id: 's11', auth_user_id: TAKEN, venue_id: 'vZ', role: 'manager', permissions: null }];
  DB.auth = [{ id: OWNER, email: 'owner@royalhotel.example', phone: '61400000101' }, { id: MGR, email: '', phone: '61400000102' }, { id: MGR_NO, email: '', phone: '61400000103' },
             { id: HOST, email: '', phone: '61400000104' }, { id: HOST_X, email: '', phone: '61400000105' }, { id: FULL, email: 'full@royalhotel.example', phone: '61400000106' },
             { id: ADMINHOST, email: 'harry@gflam.example', phone: '61400000107' }, { id: HOST_PUB, email: '', phone: '61400000108' },
             { id: TAKEN, email: 'boss@elsewhere.example', phone: '61400000999' },
             { id: DEAN, email: 'dean@gflam.example', phone: '' }, { id: ACCOUNTS, email: 'accounts@gflam.example', phone: '' }];
  DB.vp_admin_audit = [];
}
function as(user, body, venueHeader) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/x', method: 'POST',
    headers: { get: function (k) { if (k === 'Authorization') return user ? 'Bearer ' + user : ''; if (k === 'X-VP-Venue') return venueHeader || ''; return ''; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
function phoneOf(id) { return (tbl('auth').filter(function (x) { return x.id === id; })[0] || {}).phone; }
function audits(a) { return tbl('vp_admin_audit').filter(function (x) { return x.action === a; }); }
var HOSTMOB = function (user, b, hdr) { return vpbHostMobile(as(user, b, hdr), ENV, J); };
var HQMOB = function (user, b) { return vpaHandleLoginMobile(as(user, b), ENV, J); };


var VU2 = '80000000-0000-4000-8000-000000000002';
var HOSTACC = U(40), TEAMHOST = U(41), PLAIN = U(42);
function addHost(user, b) { return vpbAddHost(as(user, b), ENV, J); }
function world2() {
  world();
  DB.vp_host_accounts = [{ id: 'ha-1', auth_user_id: HOSTACC, trading_name: 'Cass Trivia', contact_name: 'Cass', status: 'pending', plan_on: false, mobile: '0400 000 201' }];
  DB.vp_host_team = [{ id: 'ht-1', host_id: 'ha-1', auth_user_id: TEAMHOST, venue_ids: [] }];
  DB.auth.push({ id: HOSTACC, email: 'cass@quiz.example', phone: '61400000201' });
  DB.auth.push({ id: TEAMHOST, email: '', phone: '61400000202' });
  DB.auth.push({ id: PLAIN, email: '', phone: '61400000203' });
  DB.vp_venue_staff.push({ id: 's20', auth_user_id: HOSTACC, venue_id: 'vA', role: 'host', permissions: null, display_name: 'Cass' });
  DB.vp_venue_staff.push({ id: 's21', auth_user_id: TEAMHOST, venue_id: 'vA', role: 'host', permissions: null, display_name: 'Sam' });
  DB.vp_venue_staff.push({ id: 's22', auth_user_id: PLAIN, venue_id: 'vA', role: 'host', permissions: null, display_name: 'Pat' });
  DB.vp_venues.push({ id: VU2, name: 'The Uuid Arms', founding_id: 'f1', slug: 'uuid', status: 'active' });
  DB.vp_venue_staff.push({ id: 'q9', auth_user_id: OWNER, venue_id: VU2, role: 'manager', permissions: null, is_account_owner: true });
  [HOSTACC, TEAMHOST, PLAIN].forEach(function (u, n) { DB.vp_venue_staff.push({ id: 'q' + n, auth_user_id: u, venue_id: VU2, role: 'host', permissions: null }); });
}
(async function () {
  section('1. the host plan\'s own login, added as a free host at this venue, cannot be moved by the venue owner');
  world2();
  var r = await addHost(OWNER, { mobile: '0400 000 201', venue_ids: ['vA'], label: 'Cass' });
  check('a venue owner still adds their trivia host free (any mobile): 200', r.status === 200 && r.body.ok, r.body);
  r = await HOSTMOB(OWNER, { auth_user_id: HOSTACC, mobile: '0411 111 999' });
  check('Edit mobile on a host plan\'s own login: 409, sent to us', r.status === 409 && /hello@venueplay\.com\.au/.test(r.body.error || ''), r.body);
  check('...Auth was never asked, the login keeps its number', !PUTS.length && phoneOf(HOSTACC) === '61400000201', { puts: PUTS, phone: phoneOf(HOSTACC) });
  check('...no staff_mobile_changed audit row', audits('staff_mobile_changed').length === 0);
  world2();
  r = await HOSTMOB(MGR, { auth_user_id: HOSTACC, mobile: '0411 111 999' });
  check('a manager allowed to add hosts is refused the same way', r.status === 409 && !PUTS.length && phoneOf(HOSTACC) === '61400000201', r.body);

  section('2. a team host of a host company');
  world2();
  r = await HOSTMOB(OWNER, { auth_user_id: TEAMHOST, mobile: '0411 111 888' });
  check('a team host with no venue picked: 409, nothing changed', r.status === 409 && !PUTS.length && phoneOf(TEAMHOST) === '61400000202', r.body);

  section('3. a plain host is changed as before');
  world2();
  r = await HOSTMOB(OWNER, { auth_user_id: PLAIN, mobile: '0412 345 678' });
  check('a host with no host account and no team row: 200, changed, audited', r.status === 200 && phoneOf(PLAIN) === '61412345678' && audits('staff_mobile_changed').length === 1, r.body);

  section('4. a read that fails changes nothing');
  world2(); FAIL['vp_host_accounts:GET'] = 3;
  r = await HOSTMOB(OWNER, { auth_user_id: PLAIN, mobile: '0412 345 678' });
  check('the host accounts will not answer: 503, never read as "not a host", nothing changed', r.status === 503 && !PUTS.length && phoneOf(PLAIN) === '61400000203', r.body);
  world2(); FAIL['vp_host_team:GET'] = 3;
  r = await HOSTMOB(OWNER, { auth_user_id: PLAIN, mobile: '0412 345 678' });
  check('the team table will not answer (a 503, not a missing table): 503, nothing changed', r.status === 503 && !PUTS.length && phoneOf(PLAIN) === '61400000203', r.body);

  section('5. before migration 235 or 262 (the table is missing): the plain host is changed');
  world2(); delete DB.vp_host_team; var keep = DB.vp_host_accounts;
  var rf = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/(vp_host_team|vp_host_accounts)\?/.test(String(url))) return Promise.resolve(resp(404, { code: 'PGRST205', message: 'Could not find the table' }));
    return rf(url, opts);
  };
  r = await HOSTMOB(OWNER, { auth_user_id: PLAIN, mobile: '0412 345 678' });
  globalThis.fetch = rf;
  check('both tables missing (the host plan was never switched on): 200, changed as before', r.status === 200 && phoneOf(PLAIN) === '61412345678', r.body);

  section('6. the words: the same answer whether or not the number is a host plan (review r1, N1)');
  world2();
  r = await HOSTMOB(OWNER, { auth_user_id: HOSTACC, mobile: '0411 111 999' });
  var w = String(r.body.error || '');
  world2();
  var ro = await HOSTMOB(OWNER, { auth_user_id: HOST_X, mobile: '0411 111 999' });
  check('a host plan login and a login at another business get the very same words', w !== '' && w === String(ro.body.error || ''), [w, ro.body]);
  check('no em or en dash, venueplay lowercase, says to email us, never names a host plan', !/[–—]/.test(w) && !/VenuePlay|Venueplay/.test(w) && /email/i.test(w) && !/host plan/i.test(w), w);

  section('7. only a missing table reads as nobody (review r1, N2)');
  world2();
  var rf2 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/vp_host_accounts\?/.test(String(url)) && /select=trading_name/.test(String(url))) return Promise.resolve(resp(404, 'not found'));
    return rf2(url, opts);
  };
  r = await HOSTMOB(OWNER, { auth_user_id: HOSTACC, mobile: '0411 111 999' });
  globalThis.fetch = rf2;
  check('a 404 that is not a missing table (no PGRST205 or 42P01): 503, nothing changed', r.status === 503 && !PUTS.length && phoneOf(HOSTACC) === '61400000201', r.body);

  section('8. HQ Change mobile needs a second confirm for a host plan login (review r1, S1)');
  world2();
  var HQ = function (b) { return HQMOB(DEAN, b); };
  r = await HQ({ auth_user_id: HOSTACC, venue_id: VU2, mobile: '0411 111 999', confirm: 'cass@quiz.example' });
  check('right confirm, no host plan confirm: 409 WARNING naming the host plan, nothing changed', r.status === 409 && r.body.code === 'host_plan_login' && /WARNING/.test(r.body.error) && /Cass Trivia/.test(r.body.error) && !PUTS.length && phoneOf(HOSTACC) === '61400000201', r.body);
  r = await HQ({ auth_user_id: HOSTACC, venue_id: VU2, mobile: '0411 111 999', confirm: 'cass@quiz.example', confirm_host_plan: 'wrong' });
  check('a wrong host plan confirm: 409, nothing changed', r.status === 409 && !PUTS.length, r.body);
  r = await HQ({ auth_user_id: TEAMHOST, venue_id: VU2, mobile: '0411 111 888', confirm: 'ending 202' });
  check('a team host: 409 too, naming its company', r.status === 409 && /Cass Trivia/.test(r.body.error) && !PUTS.length, r.body);
  world2(); FAIL['vp_host_accounts:GET'] = 3;
  r = await HQ({ auth_user_id: PLAIN, venue_id: VU2, mobile: '0412 345 678', confirm: 'ending 203' });
  check('the host plan lookup fails: 503, nothing changed', r.status === 503 && !PUTS.length, r.body);
  world2();
  r = await HQ({ auth_user_id: HOSTACC, venue_id: VU2, mobile: '0411 111 999', confirm: 'cass@quiz.example', confirm_host_plan: 'Cass Trivia' });
  check('both confirms: 200, moved, audited', r.status === 200 && phoneOf(HOSTACC) === '61411111999' && audits('login_mobile_changed').length === 1, r.body);
  world2();
  r = await HQ({ auth_user_id: PLAIN, venue_id: VU2, mobile: '0412 345 678', confirm: 'ending 203' });
  check('an ordinary login: 200 as before, no second confirm', r.status === 200 && phoneOf(PLAIN) === '61412345678', r.body);
  finished = true;
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); }).then(function () {
  print('');
  if (!finished) { fails++; print('  FAIL the suite did not run to the end'); }
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
});
