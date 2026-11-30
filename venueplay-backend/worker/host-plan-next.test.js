/* THE HOST PLAN, NEXT SLICES (builds/host-build-30nov.md Job 2, after host sign-up), RUN AND NOT WORD-SEARCHED.

   Runs the REAL billing Worker (tools/rig-billing-worker.js: a fake PostgREST that honours offset then limit, a fake
   Stripe that only records) through its REAL router, with the host plan switch VPH_HOST_PLAN on unless a check says off.
   Main's venueplay-backend/worker/host-plan.test.js keeps the plan's first slice; this file holds the slices after it:

     1. the host's OWN logo: the venue logo's checks, into venue-logos/hosts/<their own login>/, a name first, a paused
        host cannot change it, a venue login cannot, the folder never comes from the body, remove keeps the name
     (further sections are added slice by slice)

   Run from the repo root:  jsc venueplay-backend/worker/host-plan-next.test.js */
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
/* jsc has no WebCrypto: a stand-in digest (the same as tools/test-hosted-by.js), so a logo's file name is stable per file. */
if (typeof crypto === 'undefined') {
  crypto = { subtle: { digest: function (alg, bytes) {
    var out = new Uint8Array(32), h = 2166136261 >>> 0;
    for (var i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619) >>> 0; out[i % 32] ^= h & 255; }
    return Promise.resolve(out.buffer);
  } } };
}

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events', 'vp_host_brands'];

/* The database's own rules the rig does not model, for the host plan tables only: return=representation on PATCH
   (rows back), the unique keys of 235, and a COPY on every read. Plus Storage: every object written is recorded. */
var LOG = [], DOWN = {}, STORED = [], BUCKETS = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var sm = /\/storage\/v1\/(bucket|object)\/?(.*)$/.exec(u);
  if (sm) {
    if (sm[1] === 'bucket') {
      if (method === 'GET') return RS(BUCKETS[decodeURIComponent(sm[2])] ? 200 : 404, {});
      var bk = JSON.parse(opts.body); BUCKETS[bk.id] = bk; return RS(200, { name: bk.id });
    }
    if (method === 'POST') STORED.push(sm[2]);
    return RS(200, { Key: sm[2] });
  }
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'POST' && t !== 'vp_host_brands') {
    var o = JSON.parse(opts.body), dup = false;
    if (t === 'vp_host_accounts') dup = tbl(t).some(function (r) { return r.auth_user_id === o.auth_user_id; });
    if (t === 'vp_host_venues') dup = tbl(t).some(function (r) { return r.venue_id === o.venue_id && r.status === 'active'; });
    if (dup) return RS(409, { code: '23505', message: 'duplicate key' });
    if (t === 'vp_host_venues') { o.status = o.status || 'active'; o.started_at = o.started_at || new Date().toISOString(); o.pending_team_count = o.pending_team_count == null ? null : o.pending_team_count; }
    opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

/* A real PNG header (the Worker sniffs it): width, height, then some bytes. */
function b64(bytes) {
  var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', s = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    var n = (a << 16) | (b << 8) | c;
    s += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
  }
  return s;
}
function be32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function chunk(name, data) { var c = be32(data.length); for (var i = 0; i < 4; i++) c.push(name.charCodeAt(i)); return c.concat(data, [0, 0, 0, 0]); }
function png(w, h, pad, salt) {
  var b = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A].concat(chunk('IHDR', be32(w).concat(be32(h), [8, 6, 0, 0, 0])));
  var idat = []; for (var i = 0; i < (pad || 20); i++) idat.push((i * 7 + (salt || 0)) & 255);
  return new Uint8Array(b.concat(chunk('IDAT', idat), chunk('IEND', [])));
}
function dataUrl(bytes) { return 'data:image/png;base64,' + b64(bytes); }

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), ACCTS = U(2), STAFFADM = U(3), HOSTA = U(10), HOSTB = U(11), VENUELOGIN = U(12), NOBODY = U(13), PAUSED = U(14);
var V1 = U(101), V2 = U(102), V3 = U(103), VPAY = U(104);
var HA = U(201), HB = U(202), HP = U(203), LA1 = U(301), LB1 = U(302);
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {}; STORED = []; BUCKETS = {};
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFFADM, label: 'Helper', role: 'staff' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: VENUELOGIN, phone: '61491570003' }, { id: NOBODY, phone: '61491570004' }, { id: PAUSED, phone: '61491570005' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, status: 'active' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, status: 'active' },
    { id: V3, name: 'Shell Arms Three', founding_id: null, group_id: null, status: 'active' },
    { id: VPAY, name: 'Paying Pub', founding_id: 'f-1', group_id: null, status: 'active' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: VPAY, auth_user_id: VENUELOGIN, role: 'owner', is_account_owner: true }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: false, billing_mode: 'manual' },
    { id: HP, auth_user_id: PAUSED, trading_name: 'Quiz Co P', contact_name: 'Pat', status: 'paused', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [{ day: 'wed', time: '19:00', game: 'trivia' }], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LB1, host_id: HB, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_admin_audit = []; DB.vp_venue_signing_keys = [];
  DB.vp_host_brands = [{ auth_user_id: HOSTA, name: 'Quiz Co A', logo_url: null }, { auth_user_id: PAUSED, name: 'Quiz Co P', logo_url: null }];
}
function req(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, method) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}, method), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function brand(uid) { return DB.vp_host_brands.filter(function (b) { return b.auth_user_id === uid; })[0]; }

(async function () {
  section('1. THE HOST\'S OWN LOGO (/host-plan/logo-save, /host-plan/logo-remove)');
  world(); delete ENV.VPH_HOST_PLAN;
  var unknown = await call('/no-such-route-at-all', {}, HOSTA);
  LOG = [];
  var off1 = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 1)) }, HOSTA);
  var off2 = await call('/host-plan/logo-remove', {}, HOSTA);
  check('OFF: logo-save and logo-remove answer the unknown-route 404 and make no request at all',
    off1.raw === unknown.raw && off2.raw === unknown.raw && off1.status === 404 && LOG.length === 0 && STORED.length === 0, [off1, off2, LOG.length]);
  world();
  var pre = ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/hosts/' + HOSTA + '/';
  var up = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 1)) }, HOSTA);
  check('a host uploads their own logo: stored under venue-logos/hosts/<their login>/ and on their card',
    up.status === 200 && typeof brand(HOSTA).logo_url === 'string' && brand(HOSTA).logo_url.indexOf(pre) === 0 && /\.png$/.test(brand(HOSTA).logo_url) && up.body.brand.logo_url === brand(HOSTA).logo_url, [up, brand(HOSTA)]);
  check('...the TV\'s own test accepts that address (vpbHostedLogoOk)', vpbHostedLogoOk(ENV, brand(HOSTA).logo_url) === true, brand(HOSTA).logo_url);
  check('...exactly one object written, in the host\'s own folder', STORED.length === 1 && STORED[0].indexOf('venue-logos/hosts/' + HOSTA + '/') === 0, STORED);
  check('...the name is kept and the change is on the host trail without the image', brand(HOSTA).name === 'Quiz Co A' && ev('host_logo_saved').length === 1 && ev('host_logo_saved')[0].actor === HOSTA && JSON.stringify(ev('host_logo_saved')[0].detail).indexOf('base64') < 0, ev('host_logo_saved'));
  var me = await call('/host-plan/me', {}, HOSTA);
  check('/host-plan/me hands the logo back for the page', me.status === 200 && me.body.brand && me.body.brand.logo_url === brand(HOSTA).logo_url, me.body.brand);
  STORED = [];
  var forged = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 2)), auth_user_id: HOSTB, folder: 'hosts/' + HOSTB }, HOSTA);
  check('an auth_user_id or folder in the body is ignored: the logo goes to the signed-in host only',
    forged.status === 200 && STORED.length === 1 && STORED[0].indexOf(HOSTB) < 0 && STORED[0].indexOf('hosts/' + HOSTA + '/') >= 0 && !brand(HOSTB), [STORED, DB.vp_host_brands]);
  var was = brand(HOSTA).logo_url; STORED = [];
  var notimg = await call('/host-plan/logo-save', { logo_data: 'data:image/png;base64,' + b64(new Uint8Array([1, 2, 3, 4, 5, 6])) }, HOSTA);
  var tiny = await call('/host-plan/logo-save', { logo_data: dataUrl(png(8, 8, 20, 3)) }, HOSTA);
  var huge = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 1100 * 1024, 4)) }, HOSTA);
  var none = await call('/host-plan/logo-save', {}, HOSTA);
  check('the venue logo\'s rules hold: not an image 415, too small 400, over 1MB 413, nothing 400; nothing stored, the card unchanged',
    notimg.status === 415 && tiny.status === 400 && huge.status === 413 && none.status === 400 && STORED.length === 0 && brand(HOSTA).logo_url === was, [notimg.status, tiny.status, huge.status, none.status, STORED]);
  DB.vp_host_brands = DB.vp_host_brands.filter(function (b) { return b.auth_user_id !== HOSTA; });
  var noname = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 5)) }, HOSTA);
  check('no name on the card yet: the logo is refused (a name comes first) and nothing is stored', noname.status === 400 && /name/.test(noname.body.error) && STORED.length === 0 && !brand(HOSTA), noname);
  world();
  var pz = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 6)) }, PAUSED);
  var pzr = await call('/host-plan/logo-remove', {}, PAUSED);
  check('a paused host can change neither', pz.status === 403 && pzr.status === 403 && STORED.length === 0 && brand(PAUSED).logo_url === null, [pz, pzr]);
  var vl = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 7)) }, VENUELOGIN);
  var nb = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 7)) }, null);
  check('a venue login (no host account) is refused 403, nobody signed in 401, nothing stored', vl.status === 403 && nb.status === 401 && STORED.length === 0, [vl, nb]);
  DOWN.vp_host_brands = true;
  var dn = await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 8)) }, HOSTA);
  check('the card cannot be read: 503 and nothing stored (fails closed)', dn.status === 503 && STORED.length === 0, dn);
  DOWN = {};
  await call('/host-plan/logo-save', { logo_data: dataUrl(png(400, 200, 40, 9)) }, HOSTA);
  brand(PAUSED).logo_url = 'kept-by-pat';
  var rm = await call('/host-plan/logo-remove', { auth_user_id: PAUSED }, HOSTA);
  check('remove: the host\'s own logo is gone, the name stays, another login\'s card untouched',
    rm.status === 200 && brand(HOSTA).logo_url === null && brand(HOSTA).name === 'Quiz Co A' && brand(PAUSED).name === 'Quiz Co P' && brand(PAUSED).logo_url === 'kept-by-pat' && ev('host_logo_removed').length === 1, [rm, DB.vp_host_brands]);
  var rm2 = await call('/host-plan/logo-remove', {}, HOSTA);
  check('removing when there is no logo is a quiet ok and writes nothing more', rm2.status === 200 && ev('host_logo_removed').length === 1, rm2);

  section('1b. THE HOST PAGE: the logo controls');
  var PAGE = readFile('venueplay/app/host-plan.html');
  check('the page uploads through /host-plan/logo-save and removes through /host-plan/logo-remove', /api\("\/host-plan\/logo-save", \{ logo_data: rd\.result \}\)/.test(PAGE) && /api\("\/host-plan\/logo-remove", \{\}\)/.test(PAGE));
  check('the picker takes PNG and WebP only, and says 1MB before uploading', /pick\.accept = "image\/png,image\/webp"/.test(PAGE) && /f\.size > 1048576/.test(PAGE));
  check('the logo shown is only the address the Worker handed back', /paint\(j\.brand\.logo_url\)/.test(PAGE) && /paint\(brand && brand\.logo_url\)/.test(PAGE) && !/innerHTML/.test(PAGE));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
