/* HQ CHANGES A HOST'S SIGN-IN MOBILE, EVEN WITH NO PUB (hosts breaker 20 Dec, S3; Dean d29 YES, INBOX 1294 (c)).

   A host plan login (vp_host_accounts) or a team host (vp_host_team) with no pub had no way to a new number: HQ's Change mobile
   needs a venue row, and the venue's Edit mobile refuses it (H1). POST /admin/host-login-mobile (vpaHandleHostLoginMobile):
     1. HQ owner only (accounts, staff, marketing, a venue login, no token: refused, nothing read or written)
     2. only a host plan login (vpbIsHostPlanLogin); a plain venue login or HQ staff login is refused
     3. never a login that is also owner, manager or marketing at any venue (that is the venue's, changed from its Details)
     4. confirm_old must be the login's current mobile and confirm_new the new one (any spelling of the same number)
     5. a number on ANY other login is refused, in every spelling (+61, 61, 04, (0), spaces); 0061 and +61 (0) are not mobiles
     6. two changes at once to the same new number: one wins, the other is refused, never two logins on one number (also when
        the number lands on another login after the search: Supabase's unique phone refuses it)
     7. a read that fails changes nothing (503)
     8. audited (actor, host, old and new last three digits), the host account's shown mobile follows, no venue needed
   Review r1 (21 Dec, FIX FIRST):
     M1. a team row proves nothing (team-add asks nobody): a login with ANY staff row at a venue that is not this host company's
         own link (vp_host_venues), or, for a team host, a row the company did not make (staff_made), is refused (409)
     S1. the record is written FIRST; if it cannot be, nothing is moved (503)
     S2. a team host's number on the owner's Team list follows too
     N1/N4. a full page of staff rows or links is refused (503), and a login that cannot be READ is a 503, not "not found"
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-hq-change-host-mobile-21dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };

function U(n) { return '61000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var DEAN = U(1), ACCOUNTS = U(2), STAFFHQ = U(3), MKTHQ = U(4);
var HOSTACC = U(10), TEAMHOST = U(11), PLAIN = U(12), OWNERX = U(13), HOSTOWNER = U(14), HOSTMKT = U(15), HQLOGIN = U(16), NOPHONE = U(17), OTHER = U(18);
var PUTS = [], SEARCH_BLIND = false, AUTH_PAGE_FAIL = false, AUTH_GET_FAIL = false, READS = [];
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url); opts = opts || {};
  if (/\/rest\/v1\/vp_host_(accounts|team)\?/.test(u)) READS.push(u);
  var one = /\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(u);
  if (one && opts.method === 'PUT') {
    var b = JSON.parse(opts.body); PUTS.push({ id: one[1], body: b });
    var d = String(b.phone).replace(/[^\d]/g, '');
    if (tbl('auth').some(function (x) { return x.id !== one[1] && String(x.phone || '').replace(/[^\d]/g, '') === d; }))
      return Promise.resolve(resp(422, { msg: 'Phone number already registered by another user', error_code: 'phone_exists' }));
    var hit = tbl('auth').filter(function (x) { return x.id === one[1]; })[0];
    if (!hit) return Promise.resolve(resp(404, { msg: 'User not found' }));
    hit.phone = d; return Promise.resolve(resp(200, hit));
  }
  if (one && (!opts.method || opts.method === 'GET')) {
    if (AUTH_GET_FAIL) return Promise.resolve(resp(503, { msg: 'upstream' }));
    var g = tbl('auth').filter(function (x) { return x.id === one[1]; })[0];
    return Promise.resolve(g ? resp(200, JSON.parse(JSON.stringify(g))) : resp(404, { msg: 'User not found' }));
  }
  var pg = /\/auth\/v1\/admin\/users\?per_page=(\d+)&page=(\d+)/.exec(u);
  if (pg) {
    if (AUTH_PAGE_FAIL) return Promise.resolve(resp(503, { msg: 'upstream' }));
    if (SEARCH_BLIND) return Promise.resolve(resp(200, { users: [] }));   // the other login landed after the search
    var per = +pg[1], page = +pg[2];
    return Promise.resolve(resp(200, { users: tbl('auth').slice((page - 1) * per, page * per) }));
  }
  return rigFetch(url, opts);
};
function world() {
  DB = {}; FAIL = {}; PUTS = []; SEARCH_BLIND = false; AUTH_PAGE_FAIL = false; AUTH_GET_FAIL = false; READS = [];
  DB.vp_platform_admins = [{ auth_user_id: DEAN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCOUNTS, label: 'Accounts', role: 'accounts' },
                           { auth_user_id: STAFFHQ, label: 'Harry', role: 'staff' }, { auth_user_id: MKTHQ, label: 'Mia', role: 'marketing' },
                           { auth_user_id: HQLOGIN, label: 'Hq Host', role: 'staff' }];
  DB.vp_venues = [{ id: 'vA', name: 'The Royal Hotel', founding_id: 'f1', status: 'active' }, { id: 'vH', name: 'Cass Pub', founding_id: null, status: 'active' },
                  { id: 'vH2', name: 'Cass Old Pub', founding_id: null, status: 'active' }];
  DB.vp_host_accounts = [{ id: 'ha-1', auth_user_id: HOSTACC, trading_name: 'Cass Trivia', contact_name: 'Cass', status: 'pending', plan_on: false, mobile: '0400 000 201' },
                         { id: 'ha-2', auth_user_id: HOSTOWNER, trading_name: 'Pub Owner Quiz', status: 'active', mobile: '0400 000 204' },
                         { id: 'ha-3', auth_user_id: HOSTMKT, trading_name: 'Mkt Quiz', status: 'active', mobile: '0400 000 205' },
                         { id: 'ha-4', auth_user_id: HQLOGIN, trading_name: 'HQ Quiz', status: 'active', mobile: '' },
                         { id: 'ha-5', auth_user_id: NOPHONE, trading_name: 'No Phone Quiz', status: 'pending', mobile: '' }];
  DB.vp_host_team = [{ id: 'ht-1', host_id: 'ha-1', auth_user_id: TEAMHOST, mobile: '0400 000 202', venue_ids: ['vH'], staff_made: ['vH'] }];
  DB.vp_host_venues = [{ id: 'hv-1', host_id: 'ha-1', venue_id: 'vH', status: 'active' }, { id: 'hv-2', host_id: 'ha-1', venue_id: 'vH2', status: 'ended' }];
  DB.vp_venue_staff = [
    { id: 's1', auth_user_id: OWNERX, venue_id: 'vA', role: 'manager', permissions: null, is_account_owner: true },
    { id: 's2', auth_user_id: HOSTOWNER, venue_id: 'vA', role: 'manager', permissions: null, is_account_owner: true },
    { id: 's3', auth_user_id: HOSTMKT, venue_id: 'vA', role: 'marketing', permissions: null },
    { id: 's4', auth_user_id: TEAMHOST, venue_id: 'vH', role: 'host', permissions: null },
    { id: 's6', auth_user_id: HOSTACC, venue_id: 'vH', role: 'host', permissions: null }, { id: 's7', auth_user_id: HOSTACC, venue_id: 'vH2', role: 'host', permissions: null },
    { id: 's5', auth_user_id: PLAIN, venue_id: 'vA', role: 'host', permissions: null }];
  DB.auth = [{ id: HOSTACC, email: 'cass@quiz.example', phone: '61400000201' }, { id: TEAMHOST, email: '', phone: '61400000202' },
             { id: PLAIN, email: '', phone: '61400000203' }, { id: HOSTOWNER, email: 'own@pub.example', phone: '61400000204' },
             { id: HOSTMKT, email: '', phone: '61400000205' }, { id: HQLOGIN, email: 'hq@gflam.example', phone: '61400000206' },
             { id: NOPHONE, email: 'np@quiz.example', phone: '' }, { id: OWNERX, email: 'boss@royal.example', phone: '61400000999' },
             { id: OTHER, email: '', phone: '+61400000998' },
             { id: DEAN, email: 'dean@gflam.example', phone: '' }, { id: ACCOUNTS, email: 'acc@gflam.example', phone: '' },
             { id: STAFFHQ, email: 's@gflam.example', phone: '' }, { id: MKTHQ, email: 'm@gflam.example', phone: '' }];
  DB.vp_admin_audit = [];
}
function as(user, body) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/admin/host-login-mobile', method: 'POST',
    headers: { get: function (k) { if (k === 'Authorization') return user ? 'Bearer ' + user : ''; return ''; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
function phoneOf(id) { return (tbl('auth').filter(function (x) { return x.id === id; })[0] || {}).phone; }
function audits(a) { return tbl('vp_admin_audit').filter(function (x) { return x.action === a; }); }
var HAVE = typeof vpaHandleHostLoginMobile === 'function';
function MOVE(user, b) { if (!HAVE) return Promise.resolve({ status: 0, body: { error: 'no vpaHandleHostLoginMobile' } }); return vpaHandleHostLoginMobile(as(user, b), ENV, J); }
function req(id, oldM, newM, extra) { return Object.assign({ auth_user_id: id, mobile: newM, confirm_old: oldM, confirm_new: newM }, extra || {}); }
function nothing(id, was) { return !PUTS.length && phoneOf(id) === was && audits('host_login_mobile_changed').length === 0; }

(async function () {
  section('0. the route is wired');
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the router sends POST /admin/host-login-mobile to vpaHandleHostLoginMobile', /path === '\/admin\/host-login-mobile'[^\n]*vpaHandleHostLoginMobile\(request, env, json\)/.test(src));
  check('the handler exists', HAVE);

  section('1. the host plan\'s own login with no pub: moved, audited, shown mobile follows');
  world();
  var r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('200 and the login now signs in at the new number', r.status === 200 && r.body.ok && phoneOf(HOSTACC) === '61411222333', r.body);
  var a = audits('host_login_mobile_changed')[0];
  check('one audit row naming the actor, the host account, old and new last three digits', !!a && a.actor_admin === DEAN && a.target === 'login:' + HOSTACC && a.detail.host_id === 'ha-1' && a.detail.from_end === '201' && a.detail.to_end === '333', a);
  check('the host account\'s shown mobile follows', tbl('vp_host_accounts')[0].mobile === '0411 222 333', tbl('vp_host_accounts')[0]);
  check('the answer carries only the last three digits', r.body.phone_end === '333' && JSON.stringify(r.body).indexOf('411222') === -1, r.body);

  section('2. a team host (host row at a host pub only) is moved too; the company row is untouched');
  world();
  r = await MOVE(DEAN, req(TEAMHOST, '+61 400 000 202', '0411 222 444'));
  check('200, moved, audited with the company\'s host id', r.status === 200 && phoneOf(TEAMHOST) === '61411222444' && (audits('host_login_mobile_changed')[0] || { detail: {} }).detail.host_id === 'ha-1', r.body);
  check('the company owner\'s shown mobile is not changed by a team host move', tbl('vp_host_accounts')[0].mobile === '0400 000 201');

  section('3. HQ owner only');
  var who = [['no token', ''], ['HQ accounts', ACCOUNTS], ['HQ staff', STAFFHQ], ['HQ marketing', MKTHQ], ['a venue owner', OWNERX], ['the host itself', HOSTACC]];
  for (var i = 0; i < who.length; i++) {
    world();
    r = await MOVE(who[i][1], req(HOSTACC, '0400000201', '0411222333'));
    check(who[i][0] + ': refused (' + r.status + '), no host table read, nothing changed', (r.status === 401 || r.status === 403) && !READS.length && nothing(HOSTACC, '61400000201'), r.body);
  }

  section('4. only a host plan login, never a venue\'s');
  world();
  r = await MOVE(DEAN, req(PLAIN, '0400000203', '0411222333'));
  check('a plain venue host (no host account, no team row): 409, nothing changed', r.status === 409 && r.body.code === 'not_host_plan' && nothing(PLAIN, '61400000203'), r.body);
  world();
  r = await MOVE(DEAN, req(OWNERX, '0400000999', '0411222333'));
  check('a pub owner login through the host route: 409, nothing changed', r.status === 409 && nothing(OWNERX, '61400000999'), r.body);
  world();
  r = await MOVE(DEAN, req(HOSTOWNER, '0400000204', '0411222333'));
  check('a host plan login that is ALSO a venue\'s owner: 409 naming the venue, sent to that venue\'s Details', r.status === 409 && /The Royal Hotel/.test(r.body.error) && /Details/.test(r.body.error) && nothing(HOSTOWNER, '61400000204'), r.body);
  world();
  r = await MOVE(DEAN, req(HOSTMKT, '0400000205', '0411222333'));
  check('a host plan login that is also a venue\'s marketing login: 409, nothing changed', r.status === 409 && nothing(HOSTMKT, '61400000205'), r.body);
  world();
  r = await MOVE(DEAN, req(HQLOGIN, '0400000206', '0411222333'));
  check('a venueplay staff (HQ) login, even with a host account: 409, nothing changed', r.status === 409 && nothing(HQLOGIN, '61400000206'), r.body);

  section('5. the confirm names the old and the new mobile');
  var bad = [['no confirms', { auth_user_id: HOSTACC, mobile: '0411222333' }],
             ['confirm_old wrong', req(HOSTACC, '0400000209', '0411222333')],
             ['confirm_old only the last three', req(HOSTACC, '201', '0411222333')],
             ['confirm_new a different number', Object.assign(req(HOSTACC, '0400000201', '0411222333'), { confirm_new: '0411222334' })],
             ['confirm_new empty', Object.assign(req(HOSTACC, '0400000201', '0411222333'), { confirm_new: '' })]];
  for (var j = 0; j < bad.length; j++) {
    world();
    r = await MOVE(DEAN, bad[j][1]);
    check(bad[j][0] + ': 400, nothing changed', r.status === 400 && nothing(HOSTACC, '61400000201'), r.body);
  }
  world();
  r = await MOVE(DEAN, req(HOSTACC, '61400000201', '+61 411 222 333'));
  check('the same numbers in other spellings are accepted (61..., +61 ...)', r.status === 200 && phoneOf(HOSTACC) === '61411222333', r.body);
  world();
  r = await MOVE(DEAN, req(NOPHONE, 'none', '0411222333'));
  check('a host login with no mobile at all: confirm_old "none", moved', r.status === 200 && phoneOf(NOPHONE) === '61411222333', r.body);
  world();
  r = await MOVE(DEAN, req(NOPHONE, '0400000201', '0411222333'));
  check('...and any number as its old mobile is refused', r.status === 400 && !PUTS.length, r.body);

  section('6. a number another login has is refused, in every spelling');
  var sp = ['0400 000 999', '+61400000999', '61400000999', '+61 400 000 999', '(0)400000999', '0400-000-999', ' 0400000999 '];
  for (var k = 0; k < sp.length; k++) {
    world();
    r = await MOVE(DEAN, req(HOSTACC, '0400000201', sp[k]));
    check('"' + sp[k] + '" (a pub owner\'s number): 409, nothing changed', r.status === 409 && nothing(HOSTACC, '61400000201') && phoneOf(OWNERX) === '61400000999', r.body);
  }
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000998'));
  check('a number stored with a plus on another login: 409', r.status === 409 && nothing(HOSTACC, '61400000201'), r.body);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000202'));
  check('its own team host\'s number: 409 (no merge inside a host company either)', r.status === 409 && nothing(HOSTACC, '61400000201'), r.body);
  var notMobiles = ['0061400000999', '+61 (0) 400 000 999', '0400 000 99', '07 5228 3667', '+64 21 123 4567'];
  for (var m = 0; m < notMobiles.length; m++) {
    world();
    r = await MOVE(DEAN, req(HOSTACC, '0400000201', notMobiles[m]));
    check('"' + notMobiles[m] + '" is not an Australian mobile: 400, nothing changed', r.status === 400 && nothing(HOSTACC, '61400000201'), r.body);
  }
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000201'));
  check('the number it already has: 400, nothing changed', r.status === 400 && nothing(HOSTACC, '61400000201'), r.body);

  section('7. two changes at once');
  world();
  var p1 = MOVE(DEAN, req(HOSTACC, '0400000201', '0411555666')), p2 = MOVE(DEAN, req(TEAMHOST, '0400000202', '0411555666'));
  var both = await Promise.all([p1, p2]);
  var oks = both.filter(function (x) { return x.status === 200; }).length;
  var holders = tbl('auth').filter(function (x) { return String(x.phone || '').replace(/[^\d]/g, '') === '61411555666'; }).length;
  check('two logins to the same new number at once: one 200, one 409, one login holds it', oks === 1 && both.some(function (x) { return x.status === 409; }) && holders === 1, both.map(function (x) { return [x.status, x.body.error]; }));
  check('...one audit row, for the one that moved', audits('host_login_mobile_changed').length === 1);
  world(); SEARCH_BLIND = true;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000999'));
  check('the number lands on another login between the search and the change: Supabase refuses, 409, nothing changed', r.status === 409 && PUTS.length === 1 && phoneOf(HOSTACC) === '61400000201' && audits('host_login_mobile_changed').length === 0, r.body);

  section('8. a read that fails changes nothing');
  world(); FAIL['vp_host_accounts:GET'] = 3;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('host accounts will not answer: 503', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world(); FAIL['vp_host_accounts:GET'] = 1;
  r = await MOVE(DEAN, req(PLAIN, '0400000203', '0411222333'));
  check('the host plan check alone fails once, on a plain venue host: 503, never read as a host plan login', r.status === 503 && nothing(PLAIN, '61400000203'), r.body);
  world(); FAIL['vp_host_team:GET'] = 3;
  r = await MOVE(DEAN, req(TEAMHOST, '0400000202', '0411222333'));
  check('the team table will not answer: 503', r.status === 503 && nothing(TEAMHOST, '61400000202'), r.body);
  world(); FAIL['vp_venue_staff:GET'] = 3;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the venue rows will not answer: 503', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world(); AUTH_PAGE_FAIL = true;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the who-has-this-number search will not answer: 503', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world(); AUTH_GET_FAIL = true;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the login itself cannot be read: 503 (never "not found"), nothing changed', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world();
  r = await MOVE(DEAN, req(U(77), '0400000201', '0411222333'));
  check('a login that does not exist: 404, nothing changed', r.status === 404 && !PUTS.length, r.body);
  world(); FAIL['vp_host_venues:GET'] = 3;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the company\'s own links will not answer: 503, nothing changed', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world();
  for (var q = 0; q < 200; q++) { DB.vp_venue_staff.push({ id: 'p' + q, auth_user_id: HOSTACC, venue_id: 'vP' + q, role: 'host', permissions: null }); DB.vp_host_venues.push({ id: 'hp' + q, host_id: 'ha-1', venue_id: 'vP' + q, status: 'active' }); }
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('a full page of staff rows (200: one more may be past it): 503, never read as all of them', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);
  world();
  for (var q2 = 0; q2 < 1000; q2++) DB.vp_host_venues.push({ id: 'hq' + q2, host_id: 'ha-1', venue_id: 'vQ' + q2, status: 'ended' });
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('a full page of the company\'s links: 503, never read as all of them', r.status === 503 && nothing(HOSTACC, '61400000201'), r.body);

  section('10. review r1 M1: a team row proves nothing; only the company\'s own venues may move with the login');
  world();
  DB.vp_host_team.push({ id: 'ht-9', host_id: 'ha-1', auth_user_id: PLAIN, mobile: '0400 000 203', venue_ids: [], staff_made: [] });
  r = await MOVE(DEAN, req(PLAIN, '0400000203', '0411777888'));
  check('the reviewer\'s repro: a pub\'s own host claimed onto a team (team-add asks nobody), HQ moves it: now 409 naming the pub, nothing changed', r.status === 409 && r.body.code === 'venue_staff' && /The Royal Hotel/.test(r.body.error) && /Details/.test(r.body.error) && nothing(PLAIN, '61400000203'), r.body);
  world();
  DB.vp_host_team[0].staff_made = [];
  r = await MOVE(DEAN, req(TEAMHOST, '0400000202', '0411222444'));
  check('a team host whose row at the company\'s own pub the company did NOT make (it was there first): 409', r.status === 409 && r.body.code === 'venue_staff' && nothing(TEAMHOST, '61400000202'), r.body);
  world();
  DB.vp_venue_staff.push({ id: 's8', auth_user_id: HOSTACC, venue_id: 'vA', role: 'host', permissions: null });
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the company\'s own login with a host row at a venue that is not its link: 409', r.status === 409 && r.body.code === 'venue_staff' && nothing(HOSTACC, '61400000201'), r.body);
  world();
  DB.vp_host_venues = DB.vp_host_venues.filter(function (l) { return l.host_id !== 'ha-1'; });
  DB.vp_host_venues.push({ id: 'hv-x', host_id: 'ha-2', venue_id: 'vH', status: 'active' });
  DB.vp_host_venues.push({ id: 'hv-y', host_id: 'ha-2', venue_id: 'vH2', status: 'active' });
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('host rows at ANOTHER host company\'s links: 409', r.status === 409 && nothing(HOSTACC, '61400000201'), r.body);
  world();
  DB.vp_host_venues.push({ id: 'hv-z', host_id: 'ha-2', venue_id: 'vH2', status: 'active' });
  DB.vp_venue_staff.push({ id: 's9', auth_user_id: HOSTOWNER, venue_id: 'vH2', role: 'manager', permissions: null });
  DB.vp_venue_staff = DB.vp_venue_staff.filter(function (x) { return x.id !== 's2'; });
  r = await MOVE(DEAN, req(HOSTOWNER, '0400000204', '0411222333'));
  check('a manager row even at the company\'s OWN linked venue is still a venue login: 409 venue_login', r.status === 409 && r.body.code === 'venue_login' && nothing(HOSTOWNER, '61400000204'), r.body);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the company\'s own login with rows only at its own links (one ended): moved', r.status === 200 && phoneOf(HOSTACC) === '61411222333', r.body);

  section('11. review r1 S1: the record first; no record, no move');
  world(); FAIL['vp_admin_audit:POST'] = 1;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  check('the audit row cannot be written: 503, Auth never asked, nothing changed', r.status === 503 && /Nothing was changed/.test(r.body.error) && nothing(HOSTACC, '61400000201'), r.body);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0411222333'));
  var mv = audits('host_login_mobile_move')[0];
  check('a move writes its record before Auth is asked (the intent row, naming actor, host, old and new last three)', r.status === 200 && !!mv && mv.actor_admin === DEAN && mv.detail.host_id === 'ha-1' && mv.detail.from_end === '201' && mv.detail.to_end === '333', mv);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000999'));
  check('a refused number after the search (here: before the write) leaves no "changed" row', r.status === 409 && audits('host_login_mobile_changed').length === 0);
  world(); SEARCH_BLIND = true;
  r = await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000999'));
  check('Auth refuses after the record: a failed row says so, no "changed" row', r.status === 409 && audits('host_login_mobile_move_failed').length === 1 && audits('host_login_mobile_changed').length === 0, tbl('vp_admin_audit'));

  section('12. review r1 S2: a team host\'s number on the Team list follows');
  world();
  r = await MOVE(DEAN, req(TEAMHOST, '0400000202', '0411222444'));
  check('the Team list shows the new number, the company row is untouched', r.status === 200 && DB.vp_host_team[0].mobile === '0411 222 444' && tbl('vp_host_accounts')[0].mobile === '0400 000 201', [DB.vp_host_team[0], r.body]);

  section('9. the words');
  world();
  var all = [];
  all.push((await MOVE(DEAN, req(PLAIN, '0400000203', '0411222333'))).body.error);
  all.push((await MOVE(DEAN, req(HOSTOWNER, '0400000204', '0411222333'))).body.error);
  all.push((await MOVE(DEAN, req(HOSTACC, '0400000209', '0411222333'))).body.error);
  all.push((await MOVE(DEAN, req(HOSTACC, '0400000201', '0400000999'))).body.error);
  check('every refusal says Nothing was changed, no em or en dash, venueplay lowercase', all.every(function (w) { return /Nothing was changed/.test(w || '') && !/[–—]/.test(w) && !/VenuePlay|Venueplay/.test(w); }), all);
  finished = true;
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); }).then(function () {
  print('');
  if (!finished) { fails++; print('  FAIL the suite did not run to the end'); }
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
});
