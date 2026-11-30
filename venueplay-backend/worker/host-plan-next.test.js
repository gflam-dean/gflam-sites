/* THE HOST PLAN, NEXT SLICES (builds/host-build-30nov.md Job 2, after host sign-up), RUN AND NOT WORD-SEARCHED.

   Runs the REAL billing Worker (tools/rig-billing-worker.js: a fake PostgREST that honours offset then limit, a fake
   Stripe that only records) through its REAL router, with the host plan switch VPH_HOST_PLAN on unless a check says off.
   Main's venueplay-backend/worker/host-plan.test.js keeps the plan's first slice; this file holds the slices after it:

     1. the host's OWN logo: the venue logo's checks, into venue-logos/hosts/<their own login>/, a name first, a paused
        host cannot change it, a venue login cannot, the folder never comes from the body, remove keeps the name
     2. the host runs the games at a linked venue: linking gives the host's OWN login a host-role staff row (never
        manager), ending takes away only the row the host plan made and rotates that venue's screen key, a venue that
        has its own account since keeps it, another kind of row is never changed, Give access (HQ only) for the rest
     3. HQ > Hosts (vp-hosts-hq.js): its own tab, hidden while the switch is off or for a role the Worker refuses;
        names escaped; no way to record a bill until Dean answers billing timing (VPH_BILL_TIMING null); every button
        posts to a real /admin/host-plan/ route and is run through the real Worker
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

  section('2. THE HOST RUNS THE GAMES AT A LINKED VENUE (a host-role staff row: made on link, taken away on end)');
  world();
  function staff(uid, vid) { return DB.vp_venue_staff.filter(function (r) { return r.auth_user_id === uid && r.venue_id === vid; }); }
  var lk = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia', 'musical'], team_count: 6, auth_user_id: NOBODY }, ADMIN);
  var made = staff(HOSTA, V3);
  check('linking gives the HOST\'S OWN login one staff row at the venue, role host (never manager, never full access)',
    lk.status === 200 && lk.body.access === 'made' && made.length === 1 && made[0].role === 'host' && !('permissions' in made[0]) && made[0].display_name === 'Quiz Co A', [lk, made]);
  check('...an auth_user_id in the body is ignored (no row for that login)', staff(NOBODY, V3).length === 0, DB.vp_venue_staff);
  check('...Hosted by shows for the games on the link', !!made[0] && made[0].hosted_by && made[0].hosted_by.trivia === true && made[0].hosted_by.musical === true, made[0].hosted_by);
  var lev = ev('host_venue_linked')[0];
  check('...and the link\'s audit row says the host plan made it (and which link)', lev && lev.detail.staff_made === true && lev.detail.link_id === DB.vp_host_venues[2].id, lev);
  var me3 = await call('/account/my-venues', {}, HOSTA);
  check('the host\'s sign-in venue picker now lists the venue (the console can run games there)', me3.status === 200 && JSON.stringify(me3.body).indexOf(V3) >= 0, me3);
  DB.vp_venue_signing_keys = [{ venue_id: V3, kid: 'k1' }, { venue_id: V1, kid: 'k2' }];
  var en = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id, reason: 'moved on' }, ACCTS);
  check('ending the link takes the host row away and rotates THAT venue\'s screen key only',
    en.status === 200 && en.body.access === 'removed' && staff(HOSTA, V3).length === 0 &&
    DB.vp_venue_signing_keys.length === 1 && DB.vp_venue_signing_keys[0].venue_id === V1, [en, DB.vp_venue_staff, DB.vp_venue_signing_keys]);
  check('...and the end is audited with what happened to the access', ev('host_venue_ended')[0].detail.access === 'removed', ev('host_venue_ended'));

  world();
  DB.vp_venue_staff.push({ id: 's9', venue_id: V3, auth_user_id: HOSTA, role: 'manager', display_name: 'Ann' });
  var lo = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a login that already has another kind of row there is left exactly as it is (no second row, no role change)',
    lo.status === 200 && lo.body.access === 'other_role' && staff(HOSTA, V3).length === 1 && staff(HOSTA, V3)[0].role === 'manager' && !!lo.body.warning, [lo, staff(HOSTA, V3)]);
  var eo = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('...and ending that link never removes a row the host plan did not make', eo.status === 200 && eo.body.access === 'kept_not_ours' && staff(HOSTA, V3).length === 1, [eo, staff(HOSTA, V3)]);

  world();
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  if (staff(HOSTA, V3)[0]) staff(HOSTA, V3)[0].role = 'manager';
  var em = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('ending only ever deletes a HOST row: one changed to manager since is left alone', em.status === 200 && staff(HOSTA, V3).length === 1 && staff(HOSTA, V3)[0].role === 'manager', [em, staff(HOSTA, V3)]);

  world();
  DB.vp_venue_staff.push({ id: 's8', venue_id: V3, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (added before)' });
  var lh = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var eh = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('a host row that was there before the link is kept on link AND on end (not the host plan\'s to take)',
    lh.body.access === 'had' && eh.body.access === 'kept_not_ours' && staff(HOSTA, V3).length === 1 && staff(HOSTA, V3)[0].display_name === 'Ann (added before)', [lh, eh]);

  world();
  var lp = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  DB.vp_venues[2].founding_id = 'f-later';
  DB.vp_venue_signing_keys = [{ venue_id: V3, kid: 'k1' }];
  var ep = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('a venue that took its own venueplay account since: the host KEEPS their access there (the owner decides), key not rotated',
    lp.body.access === 'made' && ep.status === 200 && ep.body.access === 'kept_venue_account' && staff(HOSTA, V3).length === 1 && DB.vp_venue_signing_keys.length === 1, [ep, staff(HOSTA, V3)]);

  world();
  DB.vp_host_accounts[0].auth_user_id = null;
  var nl = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a host with no login: the link stands, no staff row, HQ is told to Give access later', nl.status === 200 && nl.body.access === 'no_login' && !!nl.body.warning && DB.vp_venue_staff.length === 1, nl);
  DB.vp_host_accounts[0].auth_user_id = HOSTA;
  var ga = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  var ga2 = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('Give access makes the row once the host has a login, and a second tap changes nothing',
    ga.status === 200 && ga.body.access === 'made' && ga2.body.access === 'had' && staff(HOSTA, V3).length === 1 && ev('host_venue_access').length === 1, [ga, ga2]);
  var ge = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('...and a row made by Give access is the host plan\'s, so ending the link removes it', ge.body.access === 'removed' && staff(HOSTA, V3).length === 0, ge);
  var gx = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('Give access on an ended link is refused and makes nothing', gx.status === 404 && staff(HOSTA, V3).length === 0, gx);

  world();
  var gs = await call('/admin/host-plan/venue-access', { link_id: LA1 }, STAFFADM);
  var gh = await call('/admin/host-plan/venue-access', { link_id: LA1 }, HOSTA);
  check('Give access is HQ owner/accounts only: a staff admin and a host are refused, nothing made', gs.status === 403 && gh.status === 403 && staff(HOSTA, V1).length === 0, [gs, gh]);
  DB.vp_venues[0].group_id = 'g-later';
  var gg = await call('/admin/host-plan/venue-access', { link_id: LA1 }, ADMIN);
  check('Give access at a venue that joined a group since is refused (its owner adds hosts)', gg.status === 409 && staff(HOSTA, V1).length === 0, gg);
  DB.vp_venues[0].group_id = null;
  FAIL['vp_venue_staff:POST'] = 1;
  var fl = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a failed staff write: the link stands and HQ is told to use Give access (never a silent no-access host)', fl.status === 200 && fl.body.access === 'failed' && /Give access/.test(fl.body.warning) && staff(HOSTA, V3).length === 0, fl);
  delete ENV.VPH_HOST_PLAN; LOG = [];
  var off = await call('/admin/host-plan/venue-access', { link_id: LA1 }, ADMIN);
  check('OFF: venue-access answers the unknown-route 404 and makes no request', off.status === 404 && off.body.error === 'not found' && LOG.length === 0, off);
  ENV.VPH_HOST_PLAN = '1';

  section('3. HQ > HOSTS (venueplay/app/vp-hosts-hq.js): its own tab, hidden unless the Worker answers; every button through the real Worker');
  world();
  var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
  var ELS = {}, CUR = ADMIN;
  globalThis.document = { readyState: 'complete', getElementById: function (id) { return ELS[id] || null; }, querySelector: function () { return null; } };
  globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: CUR ? { access_token: CUR } : null } }); } } }; } };
  globalThis.VP_HOSTS_API = 'https://hq.example';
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
  check('the module loads with no HQ page around it and adds nothing (no #hqNav)', !!T && Object.keys(ELS).length === 0);
  ELS.vphTab = { hidden: true }; ELS.vphBody = { innerHTML: '' };
  delete ENV.VPH_HOST_PLAN;
  var l0 = await VPHostsHQ.load();
  check('switch OFF: the list answers 404 and the Hosts tab stays hidden, nothing drawn', l0._status === 404 && ELS.vphTab.hidden === true && ELS.vphBody.innerHTML === '', [l0, ELS.vphTab]);
  ENV.VPH_HOST_PLAN = '1'; CUR = STAFFADM;
  var l1 = await VPHostsHQ.load();
  check('a staff admin (not owner or accounts): 403 and the tab stays hidden', l1._status === 403 && ELS.vphTab.hidden === true, l1);
  CUR = ACCTS;
  DB.vp_host_accounts[1].trading_name = '<img src=x onerror=alert(1)>';
  var l2 = await VPHostsHQ.load();
  var html = ELS.vphBody.innerHTML;
  check('accounts: the tab shows and every host is drawn', l2.ok === true && ELS.vphTab.hidden === false && html.indexOf('Quiz Co A') >= 0 && html.indexOf('data-vph-host="' + HA + '"') >= 0, [l2.ok, ELS.vphTab]);
  check('a host\'s name is escaped (no markup from the database reaches the page)', html.indexOf('<img src=x') < 0 && html.indexOf('&lt;img src=x onerror=alert(1)&gt;') >= 0, html.slice(0, 300));
  check('the Worker says bill_timing null (Dean has not answered), and the tab says recording waits for Dean', l2.bill_timing === null && /data-vph-norecord/.test(html) && /waits for Dean/.test(html), l2.bill_timing);
  check('there is NO way to record a bill or move its status from this tab', HQSRC.indexOf('bill-record') < 0 && HQSRC.indexOf('bill-status') < 0 && !/Record a bill<\/button>/.test(html));
  check('with an answer set, the waiting note goes (and still no Record button)', !/data-vph-norecord/.test(T.listHtml(Object.assign({}, l2, { bill_timing: 'arrears' }))) && T.listHtml(Object.assign({}, l2, { bill_timing: 'arrears' })).indexOf('bill-record') < 0);
  var paths = Object.keys(T.ACT).map(function (k) { return T.ACT[k]('x', 'y', [], 1)[0]; });
  check('every button posts to an /admin/host-plan/ route the Worker has', paths.length === 6 && paths.every(function (p) { return p.indexOf('/admin/host-plan/') === 0 && SRC.indexOf("path === '" + p + "'") >= 0; }), paths);
  check('the page calls the Worker only through those routes (no other path in the file)', (HQSRC.match(/"\/[a-z\-\/]+"/g) || []).every(function (p) { return p.indexOf('"/admin/host-plan/') === 0; }), HQSRC.match(/"\/[a-z\-\/]+"/g));
  CUR = ADMIN;
  var pl = await T.act(HB, T.ACT.plan(HB, true));
  check('Switch plan on: host B\'s plan is on, audited', !pl.error && DB.vp_host_accounts[1].plan_on === true && ev('host_saved').length === 1, pl);
  var stt = await T.act(HB, T.ACT.status(HB, 'paused'));
  check('the status picker pauses a host', !stt.error && DB.vp_host_accounts[1].status === 'paused', stt);
  var lnk = await T.act(HA, T.ACT.link(HA, V3, ['trivia'], 7));
  check('Add venue links it with the games and teams, and the host gets access', !lnk.error && DB.vp_host_venues.length === 3 && DB.vp_host_venues[2].team_count === 7 && lnk.access === 'made', lnk);
  var lpay = await T.act(HA, T.ACT.link(HA, VPAY, ['trivia'], 7));
  check('...a venue with its own account is refused, and the words are shown on that host', lpay.error && /own venueplay account/.test(T.S.msg[HA].text) && T.S.msg[HA].bad === true && DB.vp_host_venues.length === 3, lpay);
  var acc = await T.act(HA, T.ACT.access(LA1));
  check('Give access on an older link makes the host row', !acc.error && acc.access === 'made' && DB.vp_venue_staff.some(function (r) { return r.venue_id === V1 && r.auth_user_id === HOSTA && r.role === 'host'; }), acc);
  var pv = await T.act(HA, T.ACT.preview(HA, '2026-12-01', '2027-01-01'));
  check('Preview a bill shows the teams and the suggested amount, and records nothing', !pv.error && pv.teams === 19 && /\$47\.50/.test(T.S.msg[HA].text) && DB.vp_host_bills.length === 0, [pv, T.S.msg[HA]]);
  var en3 = await T.act(HA, T.ACT.end(DB.vp_host_venues[2].id, 'HQ'));
  check('Take off the plan ends the link and the access with it', !en3.error && DB.vp_host_venues[2].status === 'ended' && en3.access === 'removed', en3);
  check('the End button asks first, and stops on No', /if \(root\.confirm && !root\.confirm\("Take " \+[^\n]*\)\) return;/.test(HQSRC));
  check('hq.html loads the module once, after the help desk', (readFile('venueplay/app/hq.html').match(/<script src="vp-hosts-hq\.js"><\/script>/g) || []).length === 1);
  check('the tab is made hidden and only shown on an ok list', /b\.id = "vphTab"; b\.hidden = true;/.test(HQSRC) && /if \(!d\.ok\) \{ if \(tab\) tab\.hidden = true; return d; \}/.test(HQSRC));
  globalThis.fetch = underFetch;

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
