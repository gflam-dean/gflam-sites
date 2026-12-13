/* THE HOST PLAN: THE HAND-BILLING SWITCH, AND A HOST LOGIN ON THE ACCOUNT DROP-DOWN (INBOX 991 piece 3; migration 235;
   host-build-30nov.md row 5 "Manual billing switch"; Jobs 546), RUN AND NOT WORD-SEARCHED.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, plus the REAL HQ > Hosts script:

     A. the switch, the Worker: POST /admin/host-plan/manual-billing { host_id, on } is the ONE door to
        vp_host_accounts.plan_on (235's per-host switch; billing_mode can only be 'manual'). HQ owner/accounts only, server
        side, one audit row per change and none when nothing changes, a paused or closed host is left exactly as it is,
        host-save can no longer flip it, and with it OFF a bill is never recorded for that host (plain words). OFF
        behind VPH_HOST_PLAN like every host plan route. No Stripe, nothing sent.
     B. the switch, HQ > Hosts (venueplay/app/vp-hosts-hq.js): the badge and button say hand billing, the button asks
        first and posts to the switch route, a paused host has no button, and Record a bill is not offered while it is off
     C. Jobs 546 and a HOST login: the Account page drop-down (vpbRequireOwner other_accounts venue_list) is built from
        a login's OWNER and MANAGER rows only. A host plan venue's access is a 'host' staff row (slice S2), so a host
        login never sees a venue's billing, a host-plan venue (no account) is never offered as "other account", and the
        host plan routes answer by the login, never by the venue an other-account pick names (X-VP-Venue)

   Run from the repo root:  jsc venueplay-backend/worker/host-manual-billing.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
vpbSubItem = async function () { return null; };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'];

/* The database's own answers the rig does not model, for the four host tables only (as host-plan.test.js):
   return=representation on PATCH and the one-live-bill key. BEFORE_ACCT runs just before a vp_host_accounts PATCH
   (a change made by someone else between the switch's read and its write). */
var LOG = [], DOWN = {}, BEFORE_ACCT = null;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t === 'vp_host_accounts' && method === 'PATCH' && BEFORE_ACCT) { var bp = BEFORE_ACCT; BEFORE_ACCT = null; bp(); }
  if (t === 'vp_host_bills' && method === 'POST') {
    var o = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.host_id === o.host_id && r.period_start === o.period_start && r.status !== 'void'; })) return RS(409, { code: '23505', message: 'duplicate key' });
    o.status = o.status || 'recorded'; opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), ACCTS = U(2), STAFFADM = U(3), HOSTA = U(10), HOSTB = U(11), HOSTC = U(12), VENUELOGIN = U(13);
var V1 = U(101), V2 = U(102), VPAY = U(104), VPAY2 = U(105), VPAY3 = U(106);
var HA = U(201), HB = U(202), HC = U(203), LA1 = U(301), LB1 = U(302);
function onDay(d) { var t = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t; }; }
function world() {
  onDay('2026-11-20');   // December 2026 is the month that can be billed (M4)
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {}; BEFORE_ACCT = null;
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFFADM, label: 'Helper', role: 'staff' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: HOSTC, phone: '61491570003' }, { id: VENUELOGIN, phone: '61491570004' }];
  DB.venueplay_founding = [{ id: 'f-1', contact_email: 'a@pay.example', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1' },
                           { id: 'f-2', contact_email: 'b@pay.example', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_2' },
                           { id: 'f-3', contact_email: 'c@pay.example', plan: 'annual', status: 'card_on_file', stripe_subscription_id: 'sub_3' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, status: 'active', slug: 'one', created_at: '2026-11-01T00:00:00Z' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, status: 'active', slug: 'two', created_at: '2026-11-01T00:00:00Z' },
    { id: VPAY, name: 'Paying Pub', founding_id: 'f-1', group_id: null, status: 'active', slug: 'pay', max_players: 50, created_at: '2026-01-01T00:00:00Z' },
    { id: VPAY2, name: 'Second Account Inn', founding_id: 'f-2', group_id: null, status: 'active', slug: 'pay2', max_players: 40, created_at: '2026-02-01T00:00:00Z' },
    { id: VPAY3, name: 'Third Account Arms', founding_id: 'f-3', group_id: null, status: 'active', slug: 'pay3', max_players: 30, created_at: '2026-03-01T00:00:00Z' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: VPAY, auth_user_id: VENUELOGIN, role: 'owner', is_account_owner: true, permissions: null }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', email: 'ann@quiz.example', mobile: '0491 570 001', status: 'active', plan_on: true, billing_mode: 'manual', notes: 'n', bill_day: null },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', email: null, mobile: null, status: 'active', plan_on: false, billing_mode: 'manual', notes: null, bill_day: null },
    { id: HC, auth_user_id: HOSTC, trading_name: 'Quiz Co C', contact_name: 'Cat', email: null, mobile: null, status: 'pending', plan_on: false, billing_mode: 'manual', notes: null, bill_day: null }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LB1, host_id: HB, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
  /* When the plan started (13 Dec 2026, the free month): every host switched on started on 1 Sep 2026, so its bill day is the
     1st and its free month (to 1 Oct) is long over: the calendar-month bills below are its bills. */
  DB.vp_host_accounts.forEach(function (h) { if (h.plan_on === true) DB.vp_host_events.push({ id: 'plan-on-' + h.id, host_id: h.id, action: 'host_created', detail: { row: { plan_on: true } }, at: '2026-08-31T14:30:00Z' }); });
}
function req(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, extra) {
  var h = who ? { Authorization: 'Bearer ' + who } : {}; for (var k in (extra || {})) h[k] = extra[k];
  var res = await _d.fetch(req(path, body, h), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function acctWrites() { return LOG.filter(function (l) { return l.url.indexOf('/rest/v1/vp_host_accounts') >= 0 && l.method !== 'GET'; }); }
function host(id) { return DB.vp_host_accounts.filter(function (h) { return h.id === id; })[0]; }
var SW = '/admin/host-plan/manual-billing';

(async function () {
  section('A. THE SWITCH, THE WORKER: one door to plan_on, HQ only, audited, a paused or closed host left alone');
  world();
  delete ENV.VPH_HOST_PLAN;
  var unknown = await call('/no-such-route-at-all', {}, ADMIN);
  LOG = [];
  var off = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('VPH_HOST_PLAN off: the switch answers exactly the unknown-route 404 and makes no request', off.status === 404 && off.raw === unknown.raw && LOG.length === 0 && host(HB).plan_on === false, [off, LOG.length]);
  ENV.VPH_HOST_PLAN = '1';
  check('the route is in the host plan router (so it is behind the same switch)', /if \(path === '\/admin\/host-plan\/manual-billing'\)\s+return await vphAdminManualBilling\(request, env, json\);/.test(SRC));

  var who = [[STAFFADM, 'a staff admin', 403], [HOSTB, 'the host themselves', 403], [VENUELOGIN, 'a venue login', 403], [null, 'nobody', 401]];
  for (var i = 0; i < who.length; i++) {
    LOG = [];
    var r = await call(SW, { host_id: HB, on: true }, who[i][0]);
    check(who[i][1] + ' cannot switch hand billing (' + who[i][2] + '), nothing written, no audit', r.status === who[i][2] && host(HB).plan_on === false && acctWrites().length === 0 && DB.vp_host_events.filter(function (e) { return e.id.indexOf('plan-on-') !== 0; }).length === 0, r);
  }
  var b1 = await call(SW, { host_id: 'x', on: true }, ADMIN);
  var b2 = await call(SW, { host_id: HB, on: 'true' }, ADMIN);
  var b3 = await call(SW, { host_id: HB }, ADMIN);
  check('a host id that is not an id, or on that is not true/false, is a 400 (never read as on)', b1.status === 400 && b2.status === 400 && b3.status === 400 && host(HB).plan_on === false, [b1, b2, b3]);
  var b4 = await call(SW, { host_id: U(999), on: true }, ADMIN);
  check('an unknown host is a 404', b4.status === 404, b4);

  LOG = [];
  var before = JSON.stringify(Object.assign({}, host(HB), { plan_on: null, updated_at: null }));
  var on1 = await call(SW, { host_id: HB, on: true }, ACCTS);
  check('accounts turns hand billing ON for an active host', on1.status === 200 && on1.body.ok === true && on1.body.plan_on === true && host(HB).plan_on === true, on1);
  check('...only plan_on (and updated_at) changed on the host row', JSON.stringify(Object.assign({}, host(HB), { plan_on: null, updated_at: null })) === before, host(HB));
  var e1 = ev('host_manual_billing');
  check('...one audit row: from off to on, who did it', e1.length === 1 && e1[0].host_id === HB && e1[0].detail.from === false && e1[0].detail.to === true && e1[0].actor === ACCTS && e1[0].actor_label === 'Accounts', e1);
  check('...the audit row holds no personal data (no name, email or mobile)', Object.keys(e1[0].detail).sort().join() === 'from,status,to' && JSON.stringify(e1[0]).indexOf('Bob') < 0, e1[0]);
  var patch = acctWrites()[0] || { url: '' };
  check('...the write only lands if the row is still as read: same plan_on and still ACTIVE (turning on)', /plan_on=eq\.false/.test(patch.url) && /&status=eq\.active$/.test(patch.url), patch.url);
  LOG = [];
  var on2 = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('switching on what is already on: ok, says unchanged, writes nothing, no second audit row', on2.status === 200 && on2.body.unchanged === true && acctWrites().length === 0 && ev('host_manual_billing').length === 1, on2);

  var offA = await call(SW, { host_id: HA, on: false }, ADMIN);
  check('the owner turns hand billing OFF for host A', offA.status === 200 && host(HA).plan_on === false && ev('host_manual_billing').length === 2 && ev('host_manual_billing')[1].detail.to === false, offA);
  var pv = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  check('with it off, a preview still works (it writes nothing) and says the plan is off', pv.status === 200 && pv.body.plan_on === false && pv.body.total_cents === 3000, pv);
  var rec = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  check('with it off, Record a bill is refused in plain words, and nothing is recorded or applied',
    rec.status === 409 && /^Hand billing is off for Quiz Co A, so no bill can be recorded\. Turn it on in HQ > Hosts first\. Nothing was recorded\.$/.test(rec.body.error) && DB.vp_host_bills.length === 0 && ev('host_bill_recorded').length === 0, rec);
  await call(SW, { host_id: HA, on: true }, ADMIN);
  var rec2 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  check('switched back on, the same bill records (the switch is the only thing that stopped it)', rec2.status === 200 && DB.vp_host_bills.length === 1, rec2);

  /* A host still setting up (pending) is never billed (rehearsal 30 Nov, the seam finding): the lock and the account
     line count only an active host, so hand billing waits until HQ makes them Live. */
  LOG = []; var evC = ev('host_manual_billing').length;
  var onC = await call(SW, { host_id: HC, on: true }, ADMIN);
  check('a host still setting up (pending) CANNOT be switched on: 409 in plain words, nothing written, no audit',
    onC.status === 409 && onC.body.error === 'This host is still setting up: make them Live first. Nothing was changed.' && host(HC).plan_on === false && acctWrites().length === 0 && ev('host_manual_billing').length === evC, onC);
  host(HC).plan_on = true; LOG = [];
  var offC = await call(SW, { host_id: HC, on: false }, ADMIN);
  var pOff = acctWrites()[0] || { url: '' };
  check('...but a pending host found with it on can be switched OFF (the safe way), the write still checks active or setting up',
    offC.status === 200 && host(HC).plan_on === false && /&status=in\.\(active,pending\)$/.test(pOff.url), [offC, pOff.url]);
  host(HC).plan_on = true; LOG = [];
  var unC = await call(SW, { host_id: HC, on: true }, ADMIN);
  check('...and "on" for a pending host already on is refused too, never answered "unchanged"', unC.status === 409 && /still setting up: make them Live first/.test(unC.body.error) && acctWrites().length === 0, unC);
  var pvC = await call('/admin/host-plan/bill-preview', { host_id: HC, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  var rcC = await call('/admin/host-plan/bill-record', { host_id: HC, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 0 }, ADMIN);
  check('a pending host has no bill preview and no Record a bill (409, plain words), even with hand billing on; nothing recorded',
    pvC.status === 409 && pvC.body.error === 'This host is still setting up: make them Live first. Nothing was worked out.' &&
    rcC.status === 409 && rcC.body.error === 'This host is still setting up: make them Live first. Nothing was recorded.' && DB.vp_host_bills.length === 1, [pvC, rcC]);
  host(HC).plan_on = false;

  world();
  host(HB).status = 'paused';
  LOG = [];
  var p1 = await call(SW, { host_id: HB, on: true }, ADMIN);
  host(HA).status = 'paused';
  var p2 = await call(SW, { host_id: HA, on: false }, ADMIN);
  check('a PAUSED host is left exactly as it is: on and off both refused in plain words, nothing written, no audit',
    p1.status === 409 && p2.status === 409 && /paused/.test(p1.body.error) && /Nothing was changed\./.test(p1.body.error) &&
    host(HB).plan_on === false && host(HA).plan_on === true && acctWrites().length === 0 && ev('host_manual_billing').length === 0, [p1, p2]);
  world();
  host(HB).status = 'ended';
  var c1 = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('a CLOSED host cannot be switched on', c1.status === 409 && /closed/.test(c1.body.error) && host(HB).plan_on === false, c1);

  world();
  BEFORE_ACCT = function () { host(HB).status = 'paused'; };
  var race = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('paused by someone else between the read and the write: nothing changes, 409, no audit', race.status === 409 && host(HB).plan_on === false && ev('host_manual_billing').length === 0, race);
  world();
  BEFORE_ACCT = function () { host(HB).plan_on = true; };
  var race2 = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('switched by someone else in between: the write does not land on a row it did not read, 409, no audit', race2.status === 409 && /changed while you were looking/.test(race2.body.error) && host(HB).plan_on === true && ev('host_manual_billing').length === 0, race2);

  world();
  DOWN.vp_host_accounts = 1;
  var dn = await call(SW, { host_id: HB, on: true }, ADMIN);
  check('a failed read is a 503 that says nothing changed (never read as "no host")', dn.status === 503 && /Nothing was changed/.test(dn.body.error), dn);

  world();
  var hs = await call('/admin/host-plan/host-save', { id: HB, plan_on: true }, ADMIN);
  check('host-save can no longer flip plan_on (one door): 400, plain words, nothing changed', hs.status === 400 && /hand billing/i.test(hs.body.error) && host(HB).plan_on === false && ev('host_saved').length === 0, hs);
  var hsn = await call('/admin/host-plan/host-save', { auth_user_id: VENUELOGIN, trading_name: 'New Quiz', plan_on: true }, ADMIN);
  check('...nor make a new host with it on', hsn.status === 400 && DB.vp_host_accounts.length === 3, hsn);
  var hs2 = await call('/admin/host-plan/host-save', { id: HB, notes: 'rang Tuesday' }, ADMIN);
  check('...host-save without plan_on works as before', hs2.status === 200 && host(HB).notes === 'rang Tuesday' && host(HB).plan_on === false, hs2);
  var hsp = await call('/admin/host-plan/host-save', { id: HA, status: 'paused' }, ADMIN);
  check('pausing a host leaves its hand billing as it was (untouched)', hsp.status === 200 && host(HA).status === 'paused' && host(HA).plan_on === true, hsp);
  check('nothing in the switch talks to Stripe or sends anything', stripeCalls.length === 0 && sent.length === 0);

  section('B. THE SWITCH, HQ > HOSTS (vp-hosts-hq.js)');
  world();
  var ELS = {}, CUR = ADMIN, CONFIRMS = [], CONFIRM_ANS = true;
  globalThis.document = { readyState: 'complete', getElementById: function (id) { return ELS[id] || null; }, querySelector: function () { return null; } };
  globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: CUR ? { access_token: CUR } : null } }); } } }; } };
  globalThis.VP_HOSTS_API = 'https://hq.example';
  /* HQ asks on the page (vp-ask.js): vpAsk answers later, as the real one does. A native dialog throws. */
  globalThis.vpAsk = function (t) { CONFIRMS.push(t); var y = CONFIRM_ANS; return new Promise(function (res) { Promise.resolve().then(function () { res(y); }); }); };
  globalThis.confirm = globalThis.prompt = globalThis.alert = function () { throw new Error('HQ > Hosts called a native browser dialog'); };
  var underFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  (0, eval)(HQSRC);
  var T = VPHostsHQ._t;
  ELS.vphTab = { hidden: true }; ELS.vphBody = { innerHTML: '' };
  await VPHostsHQ.load();
  var html = ELS.vphBody.innerHTML;
  function hostBlock(hid) { var i = html.indexOf('data-vph-host="' + hid + '"'); var j = html.indexOf('data-vph-host="', i + 10); return html.slice(i, j < 0 ? html.length : j); }
  var hA = hostBlock(HA), hB = hostBlock(HB);
  check('the badge says hand billing on / off (not "plan")', /data-vph-plan="on">Hand billing on</.test(hA) && /data-vph-plan="off">Hand billing off</.test(hB), [hA.slice(0, 400), hB.slice(0, 400)]);
  check('the button says what it does', />Turn hand billing off</.test(hA) && />Turn hand billing on</.test(hB));
  check('hand billing ON: Record a bill is offered', hA.indexOf('data-vph-act="record"') >= 0 && hA.indexOf('data-vph-recordoff') < 0);
  check('hand billing OFF: no Record a bill, plain words instead (Preview still there)', hB.indexOf('data-vph-act="record"') < 0 && /data-vph-recordoff[^>]*>Hand billing is off for this host, so no bill can be recorded\. Turn it on first\.</.test(hB) && hB.indexOf('data-vph-act="preview"') >= 0, hB);
  /* S1 (review 30 Nov): the preview's words follow the switch. Off: no Record box, so never "type it". On: as before. */
  var pvOn = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  /* B was never switched on, so (13 Dec 2026) its preview is worked out as if its plan started today: the server's own next
     period (no dates sent), after a free month. */
  var pvOff = await call('/admin/host-plan/bill-preview', { host_id: HB }, ADMIN);
  var wOn = T.previewWords(pvOn.body), wOff = T.previewWords(pvOff.body);
  check('preview, hand billing ON (real Worker answer): still says to type the total to record it', pvOn.status === 200 && pvOn.body.plan_on === true && /\. To record it, type \$[0-9.,]+\.$/.test(wOn) && wOn.indexOf('Hand billing is off') < 0, wOn);
  check('preview, hand billing OFF (real Worker answer): says plainly no bill can be recorded, never "type" it', pvOff.status === 200 && pvOff.body.plan_on === false && /Total \$[0-9.,]+\. Hand billing is off for this host, so no bill can be recorded\. Turn it on first\.$/.test(wOff) && !/type|To record it|The plan is off/.test(wOff), wOff);
  check('...the preview and the Record box say the same words while off (one copy)', /data-vph-recordoff[^>]*>([^<]+)</.exec(hB)[1] === wOff.slice(wOff.indexOf('Hand billing is off')), [wOff, hB.slice(0, 200)]);
  check('...plan_on missing or not exactly true reads as off (never offers to type a bill)', !/type/.test(T.previewWords({ teams: 1, venues: [], total_cents: 250 })) && !/type/.test(T.previewWords({ teams: 1, venues: [], total_cents: 250, plan_on: 'true' })));
  var hC = hostBlock(HC);
  check('a host still SETTING UP (pending) with hand billing off has no switch-on button, and says to make them Live first',
    hC.indexOf('data-vph-act="plan"') < 0 && /data-vph-planpending[^>]*>Setting up: make them Live first, then hand billing can go on\.</.test(hC), hC.slice(0, 600));
  var pendOn = T.hostHtml(Object.assign({}, DB.vp_host_accounts[2], { plan_on: true, venues: [], bills: [] }), 'advance');
  check('...one found with it ON still gets the Turn hand billing off button (the safe way)', /data-vph-act="plan"[^>]*data-on="0"[^>]*>Turn hand billing off</.test(pendOn) && pendOn.indexOf('data-vph-planpending') < 0, pendOn.slice(0, 600));
  /* S2 (review-host-plan-fixes 30 Nov): a pending host is refused preview and Record by the Worker, so HQ offers neither. */
  check('S2: a host still SETTING UP has no Preview a bill and no Record box (both could only answer red)',
    hC.indexOf('data-vph-act="preview"') < 0 && hC.indexOf('data-vph-act="record"') < 0 && hC.indexOf('data-vph-ps=') < 0 && hC.indexOf('data-vph-recordoff') < 0, hC.slice(0, 900));
  var pendOnB = T.hostHtml(Object.assign({}, DB.vp_host_accounts[2], { plan_on: true, venues: [],
    bills: [{ id: 'b-pend', period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 2500, status: 'invoiced' }] }), 'advance');
  check('S2: a Live host moved back to Setting up with hand billing ON: the badge says on (host not Live), greyed, never the green on badge',
    /data-vph-plan="notlive"[^>]*opacity[^>]*>Hand billing on \(host not Live\)</.test(pendOnB) && pendOnB.indexOf('data-vph-plan="on"') < 0 && pendOnB.indexOf('vphb-on') < 0, pendOnB.slice(0, 600));
  check('S2: ...and no Preview or Record a bill, only Turn hand billing off; its bills still move (Paid / Void)',
    pendOnB.indexOf('data-vph-act="preview"') < 0 && pendOnB.indexOf('data-vph-act="record"') < 0 && /data-vph-act="plan"[^>]*data-on="0"[^>]*>Turn hand billing off</.test(pendOnB)
    && /data-vph-act="bstatus"[^>]*data-bill="b-pend"/.test(pendOnB), pendOnB);
  var liveOnB = T.hostHtml(Object.assign({}, DB.vp_host_accounts[2], { status: 'active', plan_on: true, venues: [], bills: [] }), 'advance');
  check('S2: the same host made Live: the green on badge, Preview and Record a bill are back',
    /data-vph-plan="on">Hand billing on</.test(liveOnB) && liveOnB.indexOf('data-vph-act="preview"') >= 0 && liveOnB.indexOf('data-vph-act="record"') >= 0, liveOnB.slice(0, 900));
  var paused = T.hostHtml(Object.assign({}, DB.vp_host_accounts[1], { status: 'paused', venues: [], bills: [] }), 'advance');
  check('a paused host has no switch button, and says why', paused.indexOf('data-vph-act="plan"') < 0 && /data-vph-planheld[^>]*>Paused: hand billing is left as it is\.</.test(paused), paused.slice(0, 600));
  check('S2: a paused host still has Preview a bill (the Worker answers a paused preview, read only)', paused.indexOf('data-vph-act="preview"') >= 0, paused.slice(0, 900));
  var a0 = T.ACT.plan(HB, true);
  check('the button posts { host_id, on } to the switch route the Worker has', a0[0] === SW && a0[1].host_id === HB && a0[1].on === true && SRC.indexOf("path === '" + SW + "'") >= 0, a0);
  function btn(hid, on) {
    var row = { getAttribute: function () { return hid; } };
    var b = { id: '', getAttribute: function (k) { return { 'data-vph-act': 'plan', 'data-host': hid, 'data-on': on ? '1' : '0', 'data-name': 'Quiz Co B' }[k] || null; },
      closest: function (sel) { return sel === 'button' ? b : row; } };
    return { target: b };
  }
  CONFIRM_ANS = false; CONFIRMS = []; LOG = [];
  var n0 = await T.onClick(btn(HB, true));
  check('the button asks first, and Cancel sends nothing', CONFIRMS.length === 1 && /hand billing on/i.test(CONFIRMS[0]) && /Nothing is charged or sent/.test(CONFIRMS[0]) && n0 === undefined && acctWrites().length === 0 && host(HB).plan_on === false, CONFIRMS);
  CONFIRM_ANS = true; CONFIRMS = [];
  var y0 = await T.onClick(btn(HB, true));
  check('OK switches it on through the real Worker, audited, and the tab says so', !y0.error && host(HB).plan_on === true && ev('host_manual_billing').length === 1 && /Hand billing is on for/.test(T.S.msg[HB].text), [y0, T.S.msg[HB]]);
  var y1 = await T.onClick(btn(HB, false));
  check('...and off again: the confirm says no bill can be recorded while off', host(HB).plan_on === false && /no bill can be recorded/i.test(CONFIRMS[1] || '') && /Hand billing is off for/.test(T.S.msg[HB].text), [CONFIRMS, T.S.msg[HB]]);
  host(HB).status = 'paused';
  var y2 = await T.act(HB, T.ACT.plan(HB, true));
  check('the Worker\'s refusal for a paused host is shown on that host, in red', !!y2.error && /paused/.test(T.S.msg[HB].text) && T.S.msg[HB].bad === true && host(HB).plan_on === false, T.S.msg[HB]);
  globalThis.fetch = underFetch;

  section('C. JOBS 546 AND A HOST LOGIN: the Account drop-down is owner/manager rows only; host plan routes go by the login');
  world();
  /* Host A runs nights at a host plan venue (V1, no account) through a 'host' row the host plan made (slice S2), and at
     a paying venue on account f-3 (VPAY3) that added them free as its host. Host A's login also OWNS Paying Pub
     (account f-1) and MANAGES Second Account Inn (account f-2). */
  DB.vp_venue_staff.push({ id: 's2', venue_id: V1, auth_user_id: HOSTA, role: 'host', display_name: 'Quiz Co A', permissions: null });
  DB.vp_venue_staff.push({ id: 's3', venue_id: VPAY3, auth_user_id: HOSTA, role: 'host', display_name: 'Quiz Co A', permissions: null });
  var o0 = await vpbRequireOwner(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA }), ENV);
  check('a login with ONLY host rows (host plan venue + a venue that added them free): the Account page is refused, no venue\'s billing shown', !!o0.error && o0.status === 403, o0);
  var s0 = await vpbAccountSummary(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA }), ENV, J);
  check('.../account/summary says so and carries no venue', s0.status === 403 && JSON.stringify(s0.body).indexOf(V1) < 0 && JSON.stringify(s0.body).indexOf(VPAY3) < 0, s0);
  var my = await call('/account/my-venues', {}, HOSTA);
  check('...while the console\'s venue list (/account/my-venues) has both venues the host runs games at', my.status === 200 && JSON.stringify(my.body).indexOf(V1) >= 0 && JSON.stringify(my.body).indexOf(VPAY3) >= 0, my);

  DB.vp_venue_staff.push({ id: 's4', venue_id: VPAY, auth_user_id: HOSTA, role: 'owner', is_account_owner: false, permissions: null });
  DB.vp_venue_staff.push({ id: 's5', venue_id: VPAY2, auth_user_id: HOSTA, role: 'manager', permissions: null });
  var o1 = await vpbRequireOwner(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA }), ENV);
  var other1 = JSON.stringify(o1.otherAccounts || []);
  check('the same login also owning f-1 and managing f-2: the page opens f-1', !o1.error && o1.account.id === 'f-1' && (o1.venues || []).map(function (v) { return v.id; }).join() === VPAY, o1);
  check('...546 offers the f-2 venue as "other account" (its manager row)', (o1.otherAccounts || []).length === 1 && o1.otherAccounts[0].venue_list.length === 1 && o1.otherAccounts[0].venue_list[0].id === VPAY2, o1.otherAccounts);
  check('...and never a venue the login only HOSTS at: not the host plan venue (no account), not f-3', other1.indexOf(V1) < 0 && other1.indexOf(VPAY3) < 0 && other1.indexOf('f-3') < 0, o1.otherAccounts);
  var o2 = await vpbRequireOwner(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA, 'X-VP-Venue': VPAY2 }), ENV);
  check('picking the other-account venue (X-VP-Venue) opens f-2, as for any owner', !o2.error && o2.account.id === 'f-2', o2.account);
  var o3 = await vpbRequireOwner(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA, 'X-VP-Venue': VPAY3 }), ENV);
  var o4 = await vpbRequireOwner(req('/account/summary', {}, { Authorization: 'Bearer ' + HOSTA, 'X-VP-Venue': V1 }), ENV);
  check('naming a venue the login only HOSTS at opens nothing of it (f-1 as before)', !o3.error && o3.account.id === 'f-1' && !o4.error && o4.account.id === 'f-1', [o3.account, o4.account]);

  var me0 = await call('/host-plan/me', {}, HOSTA);
  var me1 = await call('/host-plan/me', {}, HOSTA, { 'X-VP-Venue': VPAY2 });
  var me2 = await call('/host-plan/me', {}, HOSTA, { 'X-VP-Venue': V2 });
  check('/host-plan/me answers by the login: an other-account pick (or another host\'s venue) in X-VP-Venue changes nothing',
    me0.status === 200 && me0.raw === me1.raw && me0.raw === me2.raw && me0.raw.indexOf('Quiz Co A') >= 0 && me0.raw.indexOf(V2) < 0, [me0, me1, me2]);
  var vs = await call('/host-plan/venue-save', { link_id: LB1, team_count: 1 }, HOSTA, { 'X-VP-Venue': V2 });
  check('...and a host cannot reach another host\'s venue by naming it', vs.status === 404 && DB.vp_host_venues[1].team_count === 8, vs);
  check('the drop-down code reads only venue_list (the Worker\'s own list), never X-VP-Venue picks of its own',
    /\(others \|\| \[\]\)\.forEach\(function\(a\)\{\s*\(\(a && a\.venue_list\) \|\| \[\]\)/.test(readFile('venueplay/app/billing.html')));
  check('546: vpbRequireOwner builds the list from owner/manager rows only (the host role is not in it)', /'auth_user_id=eq\.' \+ encodeURIComponent\(authUserId\) \+ '&role=in\.\(manager,owner\)&select=venue_id,role'/.test(SRC));

  print('');
  if (bad) print(ran + ' checks, ' + bad + ' failed');
  else print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print(ran + ' checks, ' + (bad + 1) + ' failed'); });
