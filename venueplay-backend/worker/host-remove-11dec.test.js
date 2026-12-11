/* HOST PLAN, 11 DEC 2026: THE HOST TAKES A PUB OFF THEIR OWN PLAN (Dean: "the host can remove a pub itself, a button,
   not contact us"; builds/host-remove-carryon-team-11dec.md piece 1).

   POST /host-plan/venue-remove { link_id }: the host's OWN login only, HQ View as refused, a paused plan refused, a game
   on there now refused (no "anyway" for the host), and otherwise EXACTLY what HQ's Take off the plan does (one copy,
   vphVenueEndCore): the host's staff row and the screen key first, then the link ended, the host_venue_ended audit row
   (via host), plus an HQ audit row. The venue's own rows and every bill are never touched. HQ's own route answers as
   before. The host page has the button and asks first in the words of Terms 12.9.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router. Red on c22221ccb (the route is the
   unknown-route 404 there and the page has no button), green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-remove-11dec.test.js */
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
var PAGE = readFile('venueplay/app/host-plan.html');

var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'];
var LOG = [];
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11), VENUELOGIN = U(12);
var V1 = U(101), V2 = U(102), V3 = U(103);
var HA = U(201), HB = U(202), LA1 = U(301), LB1 = U(302), LA3 = U(303);
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-11T02:00:00Z'));
  DB = {}; sent.length = 0; FAIL = {}; LOG = [];
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: VENUELOGIN, phone: '61491570003' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10 },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, host_account_id: HB, status: 'active', max_players: 10 },
    { id: V3, name: 'Shell Arms Three', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10 }];
  DB.vp_venue_staff = [
    { id: 's-a1', venue_id: V1, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true } },
    { id: 's-a3', venue_id: V3, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true } },
    { id: 's-b2', venue_id: V2, auth_user_id: HOSTB, role: 'host', hosted_by: { musical: true } },
    { id: 's-v1', venue_id: V1, auth_user_id: VENUELOGIN, role: 'manager' }];
  DB.vp_venue_signing_keys = [{ venue_id: V1, k: 'old1' }, { venue_id: V2, k: 'old2' }, { venue_id: V3, k: 'old3' }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null },
    { id: LB1, host_id: HB, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z', ended_at: null },
    { id: LA3, host_id: HA, venue_id: V3, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z', ended_at: null }];
  DB.vp_host_events = [
    { id: 'e1', host_id: HA, venue_id: V1, action: 'host_venue_linked', detail: { staff_made: true, link_id: LA1 }, at: '2026-11-01T00:00:00Z' },
    { id: 'e2', host_id: HB, venue_id: V2, action: 'host_venue_linked', detail: { staff_made: true, link_id: LB1 }, at: '2026-11-02T00:00:00Z' },
    { id: 'e3', host_id: HA, venue_id: V3, action: 'host_venue_linked', detail: { staff_made: true, link_id: LA3 }, at: '2026-11-03T00:00:00Z' }];
  DB.vp_host_bills = [{ id: 'b1', host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 18, rate_cents: 250, amount_cents: 4500, status: 'recorded',
    venues: [{ kind: 'month', venue_id: V1, name: 'Shell Tavern One', team_count: 12 }, { kind: 'month', venue_id: V3, name: 'Shell Arms Three', team_count: 6 }] }];
  DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_host_brands = [];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, extra) {
  var hd = Object.assign({}, extra || {}); if (who) hd.Authorization = 'Bearer ' + who;
  var res = await _d.fetch(req(path, body, hd), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
function link(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function staff(uid, v) { return DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid && s.venue_id === v; })[0]; }
function writes() { return LOG.filter(function (l) { return l.method !== 'GET' && l.url.indexOf('/rest/v1/') >= 0; }); }
function snap(t) { return JSON.stringify(DB[t]); }

(async function () {
  section('1. Switched off: the route is the unknown-route 404 and reads nothing');
  world(); delete ENV.VPH_HOST_PLAN;
  var off = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('off: 404 not found', off.status === 404 && off.body.error === 'not found', off);
  check('off: no table read or written', LOG.filter(function (l) { return l.url.indexOf('/rest/v1/') >= 0; }).length === 0, LOG);

  section('2. The host takes their own pub off: the same effect as HQ\'s Take off the plan');
  world();
  var venueBefore = JSON.stringify(DB.vp_venues.filter(function (v) { return v.id === V1; })[0]), billsBefore = snap('vp_host_bills');
  var r = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('the host\'s own link: 200 ok, the venue named', r.status === 200 && r.body.ok === true && r.body.venue_name === 'Shell Tavern One', r);
  check('the link is ended, with the reason "taken off by the host" and an end time', link(LA1).status === 'ended' && link(LA1).ended_reason === 'taken off by the host' && !!link(LA1).ended_at, link(LA1));
  check('the host\'s login stops working there straight away (their host staff row is gone)', !staff(HOSTA, V1), DB.vp_venue_staff);
  check('the screen key at that pub is rotated (the login held it)', !DB.vp_venue_signing_keys.some(function (k) { return k.venue_id === V1; }) && DB.vp_venue_signing_keys.length === 2, DB.vp_venue_signing_keys);
  check('the venue\'s own manager login is kept', !!staff(VENUELOGIN, V1));
  check('the host\'s OTHER pub is untouched (link active, staff row kept)', link(LA3).status === 'active' && !!staff(HOSTA, V3));
  check('the venue row itself is not touched (set-up and history kept)', JSON.stringify(DB.vp_venues.filter(function (v) { return v.id === V1; })[0]) === venueBefore);
  check('no bill is touched (this month\'s bill stays as it is)', snap('vp_host_bills') === billsBefore);
  var ev = DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_ended'; });
  check('one host_venue_ended audit row, via host, by the host\'s login', ev.length === 1 && ev[0].detail.via === 'host' && ev[0].actor === HOSTA && ev[0].host_id === HA && ev[0].venue_id === V1 && ev[0].detail.access === 'removed', ev);
  var au = DB.vp_admin_audit.filter(function (x) { return x.action === 'host_venue_removed_by_host'; });
  check('one HQ audit row host_venue_removed_by_host on the venue, naming the host', au.length === 1 && au[0].target === 'venue:' + V1 && au[0].detail.host_id === HA && /Quiz Co A/.test(au[0].actor_label), au);
  var me = await call('/host-plan/me', {}, HOSTA);
  check('the host page now lists only the other pub, and shows the one taken off as still on this month\'s bill',
    me.status === 200 && me.body.venues.length === 1 && me.body.venues[0].venue_id === V3 && me.body.left_on_bill.length === 1 && me.body.left_on_bill[0].venue_id === V1, me.body);
  var again = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('a second tap: 404 "not on your host plan", nothing more written', again.status === 404 && /not on your host plan/.test(again.body.error), again);

  section('3. Only the host\'s OWN pub, only from their OWN login');
  world(); LOG = [];
  var b0 = snap('vp_host_venues'), s0 = snap('vp_venue_staff');
  var other = await call('/host-plan/venue-remove', { link_id: LB1 }, HOSTA);
  check('another host\'s link id: 404, nothing changed', other.status === 404 && snap('vp_host_venues') === b0 && snap('vp_venue_staff') === s0, other);
  var venueLogin = await call('/host-plan/venue-remove', { link_id: LA1 }, VENUELOGIN);
  check('the venue\'s own login (no host account): 403, nothing changed', venueLogin.status === 403 && snap('vp_host_venues') === b0, venueLogin);
  var anon = await call('/host-plan/venue-remove', { link_id: LA1 }, null);
  check('not signed in: 401, nothing changed', anon.status === 401 && snap('vp_host_venues') === b0, anon);
  var junk = await call('/host-plan/venue-remove', { link_id: 'not-a-link' }, HOSTA);
  check('a bad link id: 400', junk.status === 400, junk);
  check('none of those wrote anything', writes().length === 0, writes());

  section('4. HQ View as is refused before anything is read');
  world(); LOG = [];
  var va = await call('/host-plan/venue-remove', { link_id: LA1 }, ADMIN, { 'X-VP-Venue': V1 });
  check('View as (X-VP-Venue): 403 code view_as, in plain words', va.status === 403 && va.body.code === 'view_as' && /HQ View as cannot take a venue off a host plan/.test(va.body.error), va);
  check('View as: no table read at all', LOG.filter(function (l) { return l.url.indexOf('/rest/v1/') >= 0; }).length === 0, LOG);
  var va2 = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA, { 'X-VP-Venue': V1 });
  check('the header on the host\'s own login is refused too, link still active', va2.status === 403 && link(LA1).status === 'active', va2);

  section('5. A paused plan cannot change; a game on there now waits (no "anyway" for the host)');
  world(); DB.vp_host_accounts[0].status = 'paused';
  var pz = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('paused: 403 with the paused words, link active', pz.status === 403 && /paused/.test(pz.body.error) && link(LA1).status === 'active', pz);
  world(); DB.vp_sessions = [{ id: 'g1', venue_id: V1, status: 'running', created_at: '2026-12-11T01:30:00Z' }];
  var run = await call('/host-plan/venue-remove', { link_id: LA1, running_ok: true }, HOSTA);
  check('a game running: 409 running, in the host\'s words, even with running_ok sent', run.status === 409 && run.body.running === true && /stop your console there/.test(run.body.error) && /Nothing was changed/.test(run.body.error), run);
  check('a game running: link active and the host\'s access kept', link(LA1).status === 'active' && !!staff(HOSTA, V1));
  DB.vp_sessions = []; FAIL['vp_sessions:GET'] = 1;
  var unk = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('the game check cannot be read: 503, nothing changed', unk.status === 503 && link(LA1).status === 'active', unk);

  section('6. HQ\'s own Take off the plan is unchanged (the same core)');
  world();
  var hq = await call('/admin/host-plan/venue-end', { link_id: LB1, reason: 'HQ' }, ADMIN);
  check('HQ venue-end: 200, link ended with HQ\'s reason, access removed', hq.status === 200 && hq.body.access === 'removed' && link(LB1).status === 'ended' && link(LB1).ended_reason === 'HQ' && !staff(HOSTB, V2), hq);
  var hev = DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_ended'; });
  check('HQ\'s audit row says via hq, by HQ', hev.length === 1 && hev[0].detail.via === 'hq' && hev[0].actor === ADMIN, hev);
  world(); DB.vp_sessions = [{ id: 'g2', venue_id: V2, status: 'lobby', created_at: '2026-12-11T01:30:00Z' }];
  var hqr = await call('/admin/host-plan/venue-end', { link_id: LB1 }, ADMIN);
  var hqr2 = await call('/admin/host-plan/venue-end', { link_id: LB1, running_ok: true }, ADMIN);
  check('HQ still gets the running words and may still say take it off anyway', hqr.status === 409 && /freeze the host/.test(hqr.body.error) && hqr2.status === 200 && link(LB1).status === 'ended', [hqr, hqr2]);
  var hostVsHq = await call('/admin/host-plan/venue-end', { link_id: LA1 }, HOSTA);
  check('a host cannot reach HQ\'s route', hostVsHq.status === 401 || hostVsHq.status === 403, hostVsHq);

  section('7. The host page: the button, asked first in the Terms 12.9 words');
  var posts = (PAGE.match(/api\("([^"]+)"/g) || []).map(function (x) { return x.slice(5, -1); });
  check('the page posts to /host-plan/venue-remove', posts.indexOf('/host-plan/venue-remove') >= 0, posts);
  check('the button says "Take this venue off my plan"', /var REMOVE_LABEL = "Take this venue off my plan";/.test(PAGE));
  var ask = (/var REMOVE_ASK = "([^"]+)";/.exec(PAGE) || [])[1] || '';
  check('the question says: login stops straight away, set-up and history kept, this month\'s bill stays',
    /Your login stops working at \{venue\} straight away\./.test(ask) && /\{venue\} keeps its set-up and game history\./.test(ask) && /This month's bill stays as it is\./.test(ask), ask);
  var fn = PAGE.slice(PAGE.indexOf('function removeRow('), PAGE.indexOf('function billsCard('));
  check('asked on the page (vpAsk), never confirm(), and nothing is sent unless the answer is yes',
    /window\.vpAsk\(REMOVE_ASK/.test(fn) && !/confirm\(/.test(fn) && /if \(ok !== true\)\{ gate\.free\(\); return; \}/.test(fn), fn.slice(0, 300));
  check('only while the plan can change and the link is active; never sends running_ok',
    /if \(!\(canEdit === true && v\.status === "active"( && ME\.can_remove_venues === true)?\)\) return null;/.test(fn) && fn.indexOf('running_ok') < 0);
  check('the page still writes no HTML from data', !/innerHTML|insertAdjacentHTML|document\.write/.test(PAGE));

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
