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
        names escaped; Record a bill (the typed amount, refused unless it is the Worker's own) and Invoiced / Paid /
        Void, only while VPH_BILL_TIMING is advance; every button posts to a real /admin/host-plan/ route and is run
        through the real Worker
     4. billed the MONTH AHEAD (Dean, 30 Nov 2026): a waiting decrease is the month ahead's count, a venue added part
        way through a billed month gets one part-month line on the next bill, nothing billed is taken back, the amount
        must be the server's own, a paused host is not billed ahead, a host sees only their own bills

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

/* MIGRATION 235'S REAL COLUMNS, read from the file itself (review 30 Nov, M1: venue-end ordered vp_host_events by a
   created_at that 235 never makes; the rig's PostgREST never checked a column name, so no test saw the 400). */
function cols235(sql) {
  var out = {}, re = /create table if not exists public\.(vp_host_[a-z_]+) \(([\s\S]*?)\n  \);/g, m;
  while ((m = re.exec(sql))) {
    out[m[1]] = m[2].split('\n').map(function (l) { var w = /^\s*([a-z_]+)\s+[a-z]/.exec(l); return w ? w[1] : null; })
      .filter(function (c) { return c && ['primary', 'unique', 'constraint', 'check', 'foreign'].indexOf(c) < 0; });
  }
  return out;
}
var MIG235 = readFile('venueplay-backend/supabase/venueplay-235-host-plan.sql');
var COLS = cols235(MIG235);
/* MIGRATION 263 (the host's card, 11 Dec 2026) adds columns to two of the four tables: "add column if not exists <c> ",
   read from the file the same way. ACCT_235 below still pins 235's own sixteen. */
var COLS_263 = {};
(function () { var s = readFile('venueplay-backend/supabase/venueplay-263-host-card-billing.sql'), re = /^\s*alter table public\.(vp_host_[a-z_]+) add column if not exists ([a-z_0-9]+) /mg, m;
  while ((m = re.exec(s))) (COLS_263[m[1]] = COLS_263[m[1]] || []).push(m[2]); })();
var COLS_ALL = {}; Object.keys(COLS).forEach(function (t) { COLS_ALL[t] = COLS[t].concat(COLS_263[t] || []); });
/* The columns a PostgREST query string names: select list, order keys, and every col=op. filter. Unparsed pieces kept. */
var PG_OPS = /^(eq|neq|in|is|not|gt|gte|lt|lte|like|ilike|cs|cd)\./;
function queryCols(q, into, odd) {
  String(q || '').split('&').forEach(function (p) {
    if (!p) return;
    var i = p.indexOf('='); if (i < 0) { if (/^[a-z_]+$/.test(p)) odd.push(p); return; }
    var k = p.slice(0, i), v = p.slice(i + 1);
    if (k === 'limit' || k === 'offset' || k === 'on_conflict') return;
    if (k === 'select') { v.split(',').forEach(function (c) { if (c && c !== '*') into.push(c); }); return; }
    if (k === 'order') { v.split(',').forEach(function (c) { if (c) into.push(c.split('.')[0]); }); return; }
    if (!/^[a-z_][a-z_0-9]*$/.test(k)) { odd.push(p); return; }
    if (v === '' || PG_OPS.test(v)) { into.push(k); return; }
    odd.push(p);
  });
}
/* THE STATIC PIN: every call of vphRead / vphWrite / vpaSelectAll / vpaSelect / vpaInsert / sbGet on a 235 table in
   the given sources, its query string's columns and its body's keys (an object literal, or a variable resolved in the
   enclosing function: const x = {...}, x.k = ..., Object.assign(x, {...} | f(...) whose returns are literals). */
var PIN_ARGS = { vphRead: { t: 0, q: 1 }, vphWrite: { t: 1, q: 2, b: 3 }, vpaSelectAll: { t: 0, q: 1 }, vpaSelect: { t: 0, q: 1 }, vpaInsert: { t: 0, b: 1 }, sbGet: { t: 0, q: 1 }, vphHoldGet: { t: 0, q: 1 } };   // vphHoldGet: the game Worker lock's timed sbGet (host-lookup-failsafe)
var PIN_VARS = { VHS_HOSTS: 'vp_host_accounts', VHS_EVENTS: 'vp_host_events' };
function balanced(src, i) {   // src[i] is an opener; returns the index just past its closer
  var depth = 0, q = null;
  for (; i < src.length; i++) {
    var c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return i + 1; }
  }
  return -1;
}
function splitTop(s) {
  var out = [], depth = 0, q = null, from = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
function literals(s) { var out = [], re = /'((?:[^'\\]|\\.)*)'/g, m; while ((m = re.exec(s))) out.push(m[1]); return out; }
function objKeys(lit, odd, where) {   // lit is '{ ... }': its top-level keys
  return splitTop(lit.trim().slice(1, -1)).filter(function (p) { return p; }).map(function (p) {
    var m = /^([a-z_][a-z_0-9]*)\s*:/.exec(p) || /^([a-z_][a-z_0-9]*)$/.exec(p);
    if (!m) { odd.push(where + ': ' + p.slice(0, 60)); return null; }
    return m[1];
  }).filter(function (k) { return k; });
}
function fnAround(src, pos) {
  var a = Math.max(src.lastIndexOf('\nasync function ', pos), src.lastIndexOf('\nfunction ', pos));
  var b = src.indexOf('\n}\n', pos);
  return src.slice(a, b < 0 ? src.length : b);
}
function bodyKeys(src, pos, arg, odd, where) {
  if (!arg || arg === 'undefined') return [];
  if (arg[0] === '{') return objKeys(arg, odd, where);
  if (!/^[A-Za-z_]\w*$/.test(arg)) { odd.push(where + ': body ' + arg.slice(0, 60)); return []; }
  var fn = fnAround(src, pos), keys = [], m, re;
  re = new RegExp('(?:const|let|var)\\s+' + arg + '\\s*=\\s*\\{', 'g');
  while ((m = re.exec(fn))) { var s = m.index + m[0].length - 1; keys = keys.concat(objKeys(fn.slice(s, balanced(fn, s)), odd, where)); }
  re = new RegExp('\\b' + arg + '\\.([a-z_]+)\\s*=(?!=)', 'g');
  while ((m = re.exec(fn))) keys.push(m[1]);
  re = new RegExp('Object\\.assign\\(\\s*' + arg + '\\s*,\\s*', 'g');
  while ((m = re.exec(fn))) {
    var at = m.index + m[0].length;
    if (fn[at] === '{') { keys = keys.concat(objKeys(fn.slice(at, balanced(fn, at)), odd, where)); continue; }
    var fm = /^([A-Za-z_]\w*)\(/.exec(fn.slice(at));
    var fsrc = fm && (new RegExp('\\nfunction ' + fm[1] + '\\(')).exec(src);
    if (!fsrc) { odd.push(where + ': Object.assign(' + arg + ', ?)'); continue; }
    var fbody = fnAround(src, fsrc.index + 2), rr = /return \{/g, r;
    while ((r = rr.exec(fbody))) { var s2 = r.index + r[0].length - 1; keys = keys.concat(objKeys(fbody.slice(s2, balanced(fbody, s2)), odd, where)); }
  }
  if (!keys.length) odd.push(where + ': body ' + arg + ' not resolved');
  return keys;
}
function pinScan(files) {
  var uses = [], odd = [], sites = 0, seen = [];
  files.forEach(function (f) {
    var src = f[1], re = /\b(vphRead|vphWrite|vpaSelectAll|vpaSelect|vpaInsert|sbGet|vphHoldGet)\(env,\s*/g, m;
    while ((m = re.exec(src))) {
      var open = m.index + m[1].length, end = balanced(src, open);
      if (end < 0) continue;
      var args = splitTop(src.slice(m.index + m[0].length, end - 1)), spec = PIN_ARGS[m[1]];
      var tArg = args[spec.t] || '', lit = /^'(vp_host_(?:accounts|venues|bills|events))'$/.exec(tArg);
      var table = lit ? lit[1] : PIN_VARS[tArg];
      if (!table) continue;
      sites++; if (seen.indexOf(f[0]) < 0) seen.push(f[0]);
      var where = f[0].split('/').pop() + ':' + src.slice(0, m.index).split('\n').length, cols = [];
      if (spec.q !== undefined) literals(args[spec.q] || '').forEach(function (l) { queryCols(l, cols, odd); });
      if (spec.b !== undefined) cols = cols.concat(bodyKeys(src, m.index, args[spec.b], odd, where));
      cols.forEach(function (c) { uses.push({ table: table, col: c, where: where }); });
    }
  });
  return { uses: uses, odd: odd, sites: sites, files: seen };
}
/* The fake PostgREST now refuses (400, as the real one does) a query naming a column 235 does not make. */
function badCols(table, query) {
  if (!COLS_ALL[table]) return [];
  var got = [], odd = [];
  queryCols(decodeURIComponent(query || ''), got, odd);
  return got.filter(function (c) { return COLS_ALL[table].indexOf(c) < 0; });
}

/* The database's own rules the rig does not model, for the host plan tables only: return=representation on PATCH
   (rows back), the unique keys of 235, and a COPY on every read. Plus Storage: every object written is recorded. */
var LOG = [], DOWN = {}, STORED = [], BUCKETS = {}, BRAND_RACE = null;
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
  if (t && badCols(t, m[2]).length) return RS(400, { code: '42703', message: 'column ' + t + '.' + badCols(t, m[2])[0] + ' does not exist' });
  /* PostgREST's ignore-duplicates on the card's key (auth_user_id, migration 181's primary key): a row already there is
     left exactly as it is and nothing comes back (section 10, the name on the TV from sign-up). */
  if (t === 'vp_host_brands' && method === 'POST' && /ignore-duplicates/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var ob = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.auth_user_id === ob.auth_user_id; })) return RS(201, []);
  }
  if (t === 'vp_host_brands' && method === 'GET' && BRAND_RACE) { var lose = BRAND_RACE; BRAND_RACE = null; var ans = rigFetch(url, opts); tbl(t).push(lose); return ans; }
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
/* A FIXED CLOCK (review 30 Nov, M4: only next month can be billed). Never the real clock: onDay('YYYY-MM-DD') is noon
   Brisbane that day. world() starts every section on 20 Nov 2026, so December is the month that can be billed. */
function onDay(d) { var t = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t; }; }
function world() {
  onDay('2026-11-20');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {}; STORED = []; BUCKETS = {}; BRAND_RACE = null;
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
  check('the page uploads through /host-plan/logo-save and removes through /host-plan/logo-remove', /api\("\/host-plan\/logo-save", \{ logo_data: dataUrl \}\)/.test(PAGE) && /send\(rd\.result\)/.test(PAGE) && /send\(out\)/.test(PAGE) && /api\("\/host-plan\/logo-remove", \{\}\)/.test(PAGE));
  check('the picker takes PNG and WebP, and a JPG or iPhone photo (HEIC) that the page turns into a PNG before sending; a PNG over 1MB is refused before uploading',
        /pick\.accept = "image\/png,image\/webp,image\/jpeg,image\/heic,image\/heif"/.test(PAGE) && /keep && f\.size > 1048576/.test(PAGE) && /toDataURL\("image\/png"\)/.test(PAGE));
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
  check('the Worker says bill_timing advance (Dean, 30 Nov: the month ahead), so the tab no longer says recording waits for Dean', l2.bill_timing === 'advance' && !/data-vph-norecord/.test(html), l2.bill_timing);
  check('with any other timing the tab still says recording waits (only advance is built)', /data-vph-norecord/.test(T.listHtml(Object.assign({}, l2, { bill_timing: 'arrears' }))) && /data-vph-norecord/.test(T.listHtml(Object.assign({}, l2, { bill_timing: null }))));
  check('advance: each host has a Record a bill button with an amount and a reference box', html.indexOf('data-vph-act="record" data-host="' + HA + '">Record a bill</button>') >= 0 && html.indexOf('data-vph-amt="' + HA + '"') >= 0 && html.indexOf('data-vph-ref="' + HA + '"') >= 0);
  check('...and no Record button for a timing that is not built', T.listHtml(Object.assign({}, l2, { bill_timing: 'arrears' })).indexOf('data-vph-act="record"') < 0);
  var paths = Object.keys(T.ACT).map(function (k) { return T.ACT[k]('x', 'y', [], 1)[0]; });
  check('every button posts to an /admin/host-plan/ route the Worker has', paths.length === 14 && // missedPreview and missedRecord (tools/test-host-missed-bill-28dec.js, 28 Dec); host-add and venue-shell (host-venue-shell.test.js); card-start and card-reopen (host-card-billing.test.js, 12 Dec)
     paths.every(function (p) { return p.indexOf('/admin/host-plan/') === 0 && SRC.indexOf("path === '" + p + "'") >= 0; }), paths);
  check('the page calls the Worker only through those routes (no other path in the file)', (HQSRC.match(/"\/[a-z\-\/]+"/g) || []).every(function (p) { return p.indexOf('"/admin/host-plan/') === 0; }), HQSRC.match(/"\/[a-z\-\/]+"/g));
  CUR = ADMIN;
  var pl = await T.act(HB, T.ACT.plan(HB, true));
  check('Turn hand billing on: host B\'s plan is on, audited (its own route since INBOX 991)', !pl.error && DB.vp_host_accounts[1].plan_on === true && ev('host_manual_billing').length === 1, pl);
  var stt = await T.act(HB, T.ACT.status(HB, 'paused'));
  check('the status picker pauses a host', !stt.error && DB.vp_host_accounts[1].status === 'paused', stt);
  var lnk = await T.act(HA, T.ACT.link(HA, V3, ['trivia'], 7));
  check('Add venue links it with the games and teams, and the host gets access', !lnk.error && DB.vp_host_venues.length === 3 && DB.vp_host_venues[2].team_count === 7 && lnk.access === 'made', lnk);
  var lpay = await T.act(HA, T.ACT.link(HA, VPAY, ['trivia'], 7));
  check('...a venue with its own account is refused, and the words are shown on that host', lpay.error && /own venueplay account/.test(T.S.msg[HA].text) && T.S.msg[HA].bad === true && DB.vp_host_venues.length === 3, lpay);
  var acc = await T.act(HA, T.ACT.access(LA1));
  check('Give access on an older link makes the host row', !acc.error && acc.access === 'made' && DB.vp_venue_staff.some(function (r) { return r.venue_id === V1 && r.auth_user_id === HOSTA && r.role === 'host'; }), acc);
  var pv = await T.act(HA, T.ACT.preview(HA, '2026-12-01', '2027-01-01'));
  check('Preview a bill shows the teams and the amount for the month ahead, and records nothing', !pv.error && pv.teams === 19 && /\$47\.50/.test(T.S.msg[HA].text) && DB.vp_host_bills.length === 0, [pv, T.S.msg[HA]]);
  check('the preview words give the month ahead and the total to type', /Month ahead: 19 teams across 2 venues, \$47\.50/.test(T.S.msg[HA].text) && /type \$47\.50/.test(T.S.msg[HA].text), T.S.msg[HA].text);
  check('dollars typed become cents; anything else is refused before it is sent',
    T.cents('47.50') === 4750 && T.cents('$47.5') === 4750 && T.cents('47') === 4700 && T.cents('1,047.05') === 104705 && T.cents('47.555') === null && T.cents('-1') === null && T.cents('abc') === null && T.cents('') === null);
  var rbad = T.recordFrom(HA, '2026-12-01', '2027-01-01', 'forty', 'INV-1');
  check('a typed amount that is not money is never sent', !!rbad.error && !rbad.act);
  CUR = STAFFADM;
  var rst = await T.act(HA, T.recordFrom(HA, '2026-12-01', '2027-01-01', '47.50', 'INV-1').act);
  check('a staff admin cannot record a bill from the tab (the Worker refuses, nothing recorded)', !!rst.error && DB.vp_host_bills.length === 0, rst);
  CUR = ACCTS;
  var rw = await T.act(HA, T.recordFrom(HA, '2026-12-01', '2027-01-01', '47.49', 'INV-1').act);
  check('a typed amount that is not the server\'s total is refused and the words say the right total', !!rw.error && /\$47\.50/.test(T.S.msg[HA].text) && T.S.msg[HA].bad === true && DB.vp_host_bills.length === 0, [rw, T.S.msg[HA]]);
  var rok = await T.act(HA, T.recordFrom(HA, '2026-12-01', '2027-01-01', '$47.50', '<b>INV-1</b>').act);
  var b0 = DB.vp_host_bills[0] || {};
  var refClean = b0.reference;
  b0.reference = '<img src=x onerror=alert(2)>';   // the Worker strips < and >; this is a row from anywhere else
  await VPHostsHQ.load();
  var bhtml = ELS.vphBody.innerHTML;
  b0.reference = refClean;
  check('Record a bill (accounts) records the server\'s total for the month ahead, and says nothing was charged or sent',
    !rok.error && DB.vp_host_bills.length === 1 && b0.amount_cents === 4750 && b0.teams === 19 && /Recorded \$47\.50\. Nothing was charged or sent\./.test(T.S.msg[HA].text) && stripeCalls.length === 0 && sent.length === 0, [rok, T.S.msg[HA]]);
  check('the bill shows on the host with Invoiced, Paid and Void, and its reference escaped',
    bhtml.indexOf('data-vph-bill="' + b0.id + '"') >= 0 && ['invoiced', 'paid', 'void'].every(function (st) { return bhtml.indexOf('data-bill="' + b0.id + '" data-to="' + st + '"') >= 0; }) && bhtml.indexOf('<img src=x onerror=alert(2)') < 0 && bhtml.indexOf('&lt;img src=x onerror=alert(2)&gt;') >= 0, bhtml.slice(bhtml.indexOf('data-vph-bill'), bhtml.indexOf('data-vph-bill') + 600));
  var bi = await T.act(HA, T.ACT.bstatus(b0.id, 'invoiced'));
  var bhtml2 = ELS.vphBody.innerHTML;
  check('Invoiced moves the bill on, and then only Paid and Void are offered', !bi.error && DB.vp_host_bills[0].status === 'invoiced' && bhtml2.indexOf('data-bill="' + b0.id + '" data-to="invoiced"') < 0 && bhtml2.indexOf('data-bill="' + b0.id + '" data-to="paid"') >= 0, bi);
  var bp = await T.act(HA, T.ACT.bstatus(b0.id, 'paid'));
  var bback = await T.act(HA, T.ACT.bstatus(b0.id, 'invoiced'));
  check('Paid, and a paid bill never goes back to invoiced (the Worker refuses, the words shown)', !bp.error && DB.vp_host_bills[0].status === 'paid' && !!bback.error && T.S.msg[HA].bad === true && DB.vp_host_bills[0].status === 'paid', [bp, bback]);
  check('Void asks first for a reason, on the page (vpAskText), and stops on Cancel or an empty reason', /return askText\("Void this bill\? It stays on record as void and cannot be undone\. Say why:", ""\)\.then\(function \(typed\) \{\n\s*var why = String\(typed \|\| ""\)\.trim\(\);\n\s*if \(!why\) return;/.test(HQSRC));
  check('Record asks first with the amount and period, on the page (vpAsk), and stops on No', /return ask\("Record a bill of " \+ money\(r\.act\[1\]\.amount_cents\)[^\n]*Nothing is charged or sent\." \+ miss\)\.then\(function \(yes\) \{\n\s*if \(!yes\) return;/.test(HQSRC));
  var en3 = await T.act(HA, T.ACT.end(DB.vp_host_venues[2].id, 'HQ'));
  check('Take off the plan ends the link and the access with it', !en3.error && DB.vp_host_venues[2].status === 'ended' && en3.access === 'removed', en3);
  check('the End button asks first, on the page (vpAsk), and stops on No', /return ask\("Take " \+[^\n]*\)\.then\(function \(yes\) \{\n\s*if \(!yes\) return;/.test(HQSRC));
  check('hq.html loads the module once, after the help desk', (readFile('venueplay/app/hq.html').match(/<script src="vp-hosts-hq\.js"><\/script>/g) || []).length === 1);
  check('the tab is made hidden and only shown on an ok list', /b\.id = "vphTab"; b\.hidden = true;/.test(HQSRC) && /if \(!d\.ok\) \{ if \(tab\) tab\.hidden = true; return d; \}/.test(HQSRC));
  globalThis.fetch = underFetch;

  section('4. VENUE-END IS ORDER SAFE (review 30 Nov, M1): the reads and the access release come BEFORE the link is ended');
  world();
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var L3 = DB.vp_host_venues[2].id;
  LOG = [];
  var ok4 = await call('/admin/host-plan/venue-end', { link_id: L3, reason: 'moved on' }, ADMIN);
  var evRead = LOG.filter(function (l) { return l.method === 'GET' && /\/rest\/v1\/vp_host_events\?/.test(l.url); });
  check('venue-end on a database that checks column names: 200, access removed, the trail read orders by 235\'s own "at"',
    ok4.status === 200 && ok4.body.access === 'removed' && evRead.length === 1 && /order=at\.desc/.test(evRead[0].url) && staff(HOSTA, V3).length === 0, [ok4, evRead.map(function (l) { return l.url; })]);
  world();
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  L3 = DB.vp_host_venues[2].id;
  DB.vp_venue_signing_keys = [{ venue_id: V3, kid: 'k1' }];
  var fails = [];
  for (var ti = 0, tl = ['vp_host_accounts', 'vp_host_events', 'vp_venues']; ti < tl.length; ti++) {
    DOWN = {}; DOWN[tl[ti]] = true;
    var fr = await call('/admin/host-plan/venue-end', { link_id: L3, reason: 'x' }, ADMIN);
    fails.push({ t: tl[ti], status: fr.status, access: fr.body.access, active: DB.vp_host_venues[2].status, rows: staff(HOSTA, V3).length, ended: ev('host_venue_ended').length });
  }
  DOWN = {};
  check('any of the three reads fails: 503 "Nothing was changed", the link is STILL active, the host row kept, nothing audited as ended',
    fails.every(function (f) { return f.status === 503 && f.access === 'failed' && f.active === 'active' && f.rows === 1 && f.ended === 0; }) && DB.vp_venue_signing_keys.length === 1, fails);
  FAIL['vp_venue_staff:DELETE'] = 1;
  var fd = await call('/admin/host-plan/venue-end', { link_id: L3, reason: 'x' }, ADMIN);
  check('the access delete fails: 503, the link still active (retryable), key not rotated', fd.status === 503 && fd.body.access === 'failed' && DB.vp_host_venues[2].status === 'active' && DB.vp_venue_signing_keys.length === 1 && /Nothing was changed/.test(fd.body.error), fd);
  var rt = await call('/admin/host-plan/venue-end', { link_id: L3, reason: 'again' }, ADMIN);
  check('...and a retry ends it: link ended, host row gone, key rotated, ended once in the trail',
    rt.status === 200 && rt.body.access === 'removed' && DB.vp_host_venues[2].status === 'ended' && staff(HOSTA, V3).length === 0 && DB.vp_venue_signing_keys.length === 0 && ev('host_venue_ended').length === 1, [rt, ev('host_venue_ended').length]);
  world();
  DB.vp_venue_staff.push({ id: 's7', venue_id: V1, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (by hand)' });
  DB.vp_host_events.push({ host_id: HA, venue_id: V1, action: 'host_venue_linked', detail: { staff_made: true }, at: '2026-10-01T00:00:00Z' });
  var nl4 = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('an old audit row that says staff_made but names no link does not count for this link: the row is kept',
    nl4.status === 200 && nl4.body.access === 'kept_not_ours' && staff(HOSTA, V1).length === 1, [nl4, staff(HOSTA, V1)]);

  section('5. SCHEMA PIN: every vp_host_* column the two Workers name is a column migration 235 makes');
  var ACCT_235 = ['id', 'auth_user_id', 'trading_name', 'contact_name', 'email', 'mobile', 'status', 'plan_on', 'billing_mode', 'bill_day', 'src', 'notes', 'created_at', 'updated_at', 'created_by', 'ended_at'];
  check('235 parses into its four tables (events has "at", no created_at; accounts has exactly its 16 columns)',
    Object.keys(COLS).sort().join(',') === 'vp_host_accounts,vp_host_bills,vp_host_events,vp_host_venues' &&
    COLS.vp_host_events.indexOf('at') >= 0 && COLS.vp_host_events.indexOf('created_at') < 0 && COLS.vp_host_accounts.join(',') === ACCT_235.join(','), COLS);
  var PIN = pinScan([['venueplay-backend/worker/venueplay-api-FULL.js', SRC], ['venueplay-backend/worker/venueplay-game.js', readFile('venueplay-backend/worker/venueplay-game.js')]]);
  var perTable = {}; PIN.uses.forEach(function (u) { perTable[u.table] = (perTable[u.table] || 0) + 1; });
  check('the scan finds the calls (blind-scan guard): 30+ calls on 235 tables, every table, both Workers, and the known columns',
    PIN.sites >= 30 && Object.keys(perTable).length === 4 && PIN.files.length === 2 &&
    ['vp_host_events.action', 'vp_host_events.detail', 'vp_host_venues.games', 'vp_host_accounts.auth_user_id', 'vp_host_bills.period_start', 'vp_host_venues.pending_team_count', 'vp_host_bills.voided_at', 'vp_host_accounts.src']
      .every(function (k) { return PIN.uses.some(function (u) { return u.table + '.' + u.col === k; }); }), [PIN.sites, perTable, PIN.files]);
  var miss = PIN.uses.filter(function (u) { return COLS_ALL[u.table].indexOf(u.col) < 0; });
  check('263 parses: 8 card columns on vp_host_accounts, 3 on vp_host_bills', (COLS_263.vp_host_accounts || []).length === 8 && (COLS_263.vp_host_bills || []).length === 3, COLS_263);
  check('every column named in a select, order, filter, insert or update is one 235 (or 263, the card) creates', miss.length === 0, miss);
  check('nothing the scan could not read (a query piece or a body it could not resolve)', PIN.odd.length === 0, PIN.odd);
  section('6. BILLED THE MONTH AHEAD (Dean, 30 Nov 2026; VPH_BILL_TIMING = advance): the preview and the record');
  world();
  check('billing timing is the named constant advance, arrears documented but not built', /\nconst VPH_BILL_TIMING = 'advance';\n/.test(SRC) && /const VPH_BILL_TIMINGS = \['advance', 'arrears'\];/.test(SRC));
  var la = await call('/admin/host-plan/list', {}, ADMIN);
  check('HQ\'s list says advance', la.status === 200 && la.body.bill_timing === 'advance', la.body.bill_timing);
  var p1 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  check('a first bill: every active venue for the whole month ahead, no part-month (12 teams x $2.50 = $30.00)',
    p1.status === 200 && p1.body.total_cents === 3000 && p1.body.month_cents === 3000 && p1.body.part_month.length === 0 && p1.body.venues[0].kind === 'month' && p1.body.venues[0].amount_cents === 3000, p1.body);
  var w1 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 2999 }, ADMIN);
  check('an amount that is not the server\'s own total is refused, the total is given back, nothing recorded',
    w1.status === 409 && w1.body.total_cents === 3000 && /\$30\.00/.test(w1.body.error) && DB.vp_host_bills.length === 0, w1);
  var r1 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000, reference: 'INV-H1' }, ACCTS);
  check('the server\'s total is recorded (accounts may)', r1.status === 200 && DB.vp_host_bills.length === 1 && DB.vp_host_bills[0].amount_cents === 3000 && DB.vp_host_bills[0].teams === 12, r1);
  // Part way through December: a venue is added (Brisbane day 10 Dec), and the host lowers V1 to 10.
  var lk = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var l3row = DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0];
  l3row.started_at = '2026-12-09T15:00:00Z';
  var dn = await call('/host-plan/venue-save', { link_id: LA1, team_count: 10 }, HOSTA);
  check('mid-month: a venue added, and a decrease waits (nothing billed is changed)', lk.status === 200 && dn.status === 200 && DB.vp_host_venues[0].pending_team_count === 10 && DB.vp_host_bills[0].amount_cents === 3000, [lk, dn]);
  onDay('2026-12-20');
  var p2 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  var pm = (p2.body.part_month || [])[0] || {};
  check('the next bill takes the decrease at once (10 teams, not 12): advance, never a month overpaid', p2.status === 200 && p2.body.venues[0].team_count === 10 && p2.body.venues[0].amount_cents === 2500, p2.body.venues);
  check('the venue added mid-month gets ONE part-month line on the next bill: 6 teams x $2.50 x 22 of 31 days = $10.65 (Brisbane day)',
    p2.body.part_month.length === 1 && pm.venue_id === V3 && pm.from === '2026-12-10' && pm.to === '2027-01-01' && pm.days === 22 && pm.of_days === 31 && pm.amount_cents === 1065, p2.body.part_month);
  check('...plus its whole month ahead: total $25.00 + $15.00 + $10.65 = $50.65', p2.body.month_cents === 4000 && p2.body.total_cents === 5065 && p2.body.teams === 16, p2.body);
  check('no credit or refund line of any kind (decreases never refund automatically)', (p2.body.venues.concat(p2.body.part_month)).every(function (x) { return x.amount_cents >= 0 && (x.kind === 'month' || x.kind === 'part_month'); }));
  var r2 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 5065 }, ADMIN);
  check('recorded: the snapshot carries the part-month line, and the decrease it billed at is applied',
    r2.status === 200 && DB.vp_host_bills[1].venues.length === 3 && DB.vp_host_bills[1].venues.filter(function (x) { return x.kind === 'part_month'; }).length === 1 && DB.vp_host_venues[0].team_count === 10 && DB.vp_host_venues[0].pending_team_count === null, r2);
  // January: V3 taken off the plan part way; the host raises V1 to 14.
  var en = await call('/admin/host-plan/venue-end', { link_id: l3row.id, reason: 'left' }, ADMIN);
  var up = await call('/host-plan/venue-save', { link_id: LA1, team_count: 14 }, HOSTA);
  onDay('2027-01-20');
  var p3 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('a venue taken off mid-month: not on the next bill, no credit for the days left; a raise has no part-month line',
    en.status === 200 && up.status === 200 && p3.status === 200 && p3.body.venues.length === 1 && p3.body.venues[0].team_count === 14 && p3.body.part_month.length === 0 && p3.body.total_cents === 3500, p3.body);
  check('...and January\'s bill is untouched (nothing billed is taken back)', DB.vp_host_bills[1].amount_cents === 5065 && DB.vp_host_bills[1].status === 'recorded');
  var r3 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 3500 }, ADMIN);
  onDay('2027-02-20');
  var p4 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01' }, ADMIN);
  check('a venue already on the last bill never gets a second part-month line', r3.status === 200 && p4.body.part_month.length === 0 && p4.body.total_cents === 3500, p4.body);
  onDay('2026-11-20');
  var hp = await call('/admin/host-plan/bill-record', { host_id: HP, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 0 }, ADMIN);
  check('a paused host (plan on) is not billed ahead, nothing recorded', hp.status === 409 && /paused/.test(hp.body.error) && DB.vp_host_bills.filter(function (b) { return b.host_id === HP; }).length === 0, hp);
  var hpre = await call('/admin/host-plan/bill-preview', { host_id: HP, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  check('...but HQ can still preview it (reads only)', hpre.status === 200, hpre);
  var meA = await call('/host-plan/me', {}, HOSTA), meB = await call('/host-plan/me', {}, HOSTB);
  check('a host sees only their own bills (A three, B none), and their read asks for no venue snapshot', meA.status === 200 && meA.body.bills.length === 3 && meB.status === 200 && meB.body.bills.length === 0 && meA.body.bills.map(function (b) { return b.amount_cents; }).sort().join() === DB.vp_host_bills.filter(function (b) { return b.host_id === HA; }).map(function (b) { return b.amount_cents; }).sort().join()
    && /'&status=neq\.void&order=period_start\.desc&select=period_start,period_end,teams,amount_cents,status,reference&limit=24'/.test(SRC), [meA.body.bills.length, meB.body.bills.length]);
  var hb = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01', amount_cents: 3500 }, HOSTA);
  check('a host cannot record a bill', hb.status === 403 && DB.vp_host_bills.length === 3, hb);
  var HPAGE = readFile('venueplay/app/host-plan.html');
  check('the host page says the month ahead and no longer says fewer teams wait a bill more', HPAGE.indexOf('var BILL_WORDS = "We bill each month ahead. More or fewer teams count from the next bill we make.";') >= 0 && HPAGE.indexOf('bill after that') < 0);
  check('round 3: the host page words are one constant each, shown where they apply (teams on each venue, a venue added on the bills card), and the old "your next bill" words are gone',
    HPAGE.indexOf('var ADD_WORDS = "A venue added part way through a month is never charged for days before it joins. Days it has already run that we bill afterwards are at the teams it started with.";') >= 0
    && HPAGE.indexOf('c.appendChild(el("p", "note", BILL_WORDS));') >= 0 && HPAGE.indexOf('c.appendChild(el("p", "note", ADD_WORDS));') >= 0
    && HPAGE.indexOf('your next bill') < 0 && HPAGE.indexOf('from the next bill we make (now ') >= 0);
  check('round 4 (S1): the bills card says "added" (only HQ adds a venue), not "you add", and catch-up days as "days it has already run that we bill afterwards"',
    HPAGE.indexOf('A venue you add') < 0 && HPAGE.indexOf('Any of its days we bill later') < 0 && HPAGE.indexOf('Days it has already run that we bill afterwards are at the teams it started with.') >= 0);
  check('round 4 (NICE): the bills card says a venue taken off part way through a billed month stays on that bill (no credit path exists)',
    HPAGE.indexOf('var LEAVE_WORDS = "A venue taken off part way through a month we have already billed stays on that bill.";') >= 0
    && HPAGE.indexOf('    c.appendChild(el("p", "note", ADD_WORDS));\n    c.appendChild(el("p", "note", LEAVE_WORDS));') >= 0);
  // LEAVE_WORDS run on the Worker: December billed in November, V1 taken off on 10 Dec: December's bill keeps it.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-10');
  var lvEnd = await call('/admin/host-plan/venue-end', { link_id: LA1, reason: 'left' }, ADMIN);
  var lvJan = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('LEAVE_WORDS is true: a venue taken off on 10 Dec stays on December\'s bill ($30.00, its line kept), and January has no line for it',
    lvEnd.status === 200 && DB.vp_host_bills.length === 1 && DB.vp_host_bills[0].status === 'recorded' && DB.vp_host_bills[0].amount_cents === 3000
    && DB.vp_host_bills[0].venues.some(function (x) { return x.venue_id === V1; }) && lvJan.status === 200 && lvJan.body.total_cents === 0, [lvEnd.status, DB.vp_host_bills, lvJan.body]);
  check('nothing went to Stripe and nothing was sent (no email, no text)', stripeCalls.length === 0 && sent.length === 0 && !LOG.some(function (l) { return /stripe|resend|twilio|sms/i.test(l.url); }), [stripeCalls, sent]);

  section('7. MONEY FIX ROUND (review builds/review-host-bill-ahead-30nov.md): the reviewer\'s fixtures, on a fake that honours select');
  // M1: the rig now answers ONLY the columns a read names, for 235's four tables, and refuses a column 235 does not make.
  world();
  var sel = await rigFetch(ENV.SUPABASE_URL + '/rest/v1/vp_host_venues?host_id=eq.' + HA + '&select=id,team_count&limit=5');
  var selRows = await sel.json();
  check('M1 rig: a host plan read gets back only the columns it selected (no started_at unless it asks)',
    sel.status === 200 && selRows.length === 1 && Object.keys(selRows[0]).sort().join(',') === 'id,team_count', selRows);
  var selBad = await rigFetch(ENV.SUPABASE_URL + '/rest/v1/vp_host_venues?select=id,linked_at&limit=5');
  check('M1 rig: a select naming a column 235 does not make is a 400 (42703), as PostgREST answers', selBad.status === 400 && /42703/.test(await selBad.text()), selBad.status);
  // Fixture A: December billed $30.00; V3 linked on the Brisbane day 10 Dec with 6 teams; January comes to $55.65.
  var a1 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0].started_at = '2026-12-09T15:00:00Z';
  onDay('2026-12-20');
  var aJan = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  var aPm = (aJan.body.part_month || [])[0] || {};
  check('M1 fixture A: January = $30.00 + $15.00 + the 10 to 31 Dec part-month $10.65 = $55.65 (the link day is READ from the database)',
    a1.status === 200 && aJan.status === 200 && aJan.body.total_cents === 5565 && aJan.body.part_month.length === 1 && aPm.from === '2026-12-10' && aPm.amount_cents === 1065, aJan.body);

  // M3: a bill is one calendar month, the 1st to the 1st (fixture D: 1 to 8 Dec, and a 12-month bill, were each $30.00).
  world();
  var dShort = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2026-12-08', amount_cents: 3000 }, ADMIN);
  var dYear = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-12-01', amount_cents: 3000 }, ADMIN);
  var dMid = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-02', period_end: '2027-01-02' }, ADMIN);
  var dTwo = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-02-01' }, ADMIN);
  var dLate = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-02', period_end: '2027-01-01' }, ADMIN);
  check('M3 fixture D: 1 to 8 Dec, 1 Dec 2026 to 1 Dec 2027, 2 Dec to 2 Jan, 2 Dec to 1 Jan and a two-month period are all refused (400), nothing recorded',
    [dShort, dYear, dMid, dTwo, dLate].every(function (r) { return r.status === 400 && /A bill runs from one bill day to the next \(the 1st of each month\)/.test(r.body.error); }) && DB.vp_host_bills.length === 0, [dShort, dYear, dMid, dTwo, dLate].map(function (r) { return r.status; }));
  var dDec = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  onDay('2027-01-15');
  var dFeb = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('M3: the 1st to the 1st is fine, December into January included, and February\'s 28 days', dDec.status === 200 && dFeb.status === 200, [dDec.status, dFeb.status]);

  // M4: bills are made before the month starts. Only the calendar month after today's Brisbane date can be billed.
  world();
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0].started_at = '2027-01-10T01:00:00Z';
  onDay('2027-01-12');
  var eJan = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 4500 }, ADMIN);
  var eJanP = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('M4 fixture E: a venue linked 10 Jan, January recorded on 12 Jan: refused (409), so 1 to 9 Jan is never charged; the words name the month that can be billed',
    eJan.status === 409 && eJanP.status === 409 && /The only bill that can be made for Quiz Co A is February 2027 \(2027-02-01 to 2027-03-01\)/.test(eJan.body.error) && DB.vp_host_bills.length === 0, eJan);
  var ePast = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2025-01-01', period_end: '2025-02-01', amount_cents: 4500 }, ADMIN);
  var eAhead = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01' }, ADMIN);
  check('M4: a past month (January 2025) and a month two ahead (March 2027) are refused too, nothing recorded', ePast.status === 409 && eAhead.status === 409 && DB.vp_host_bills.length === 0, [ePast.status, eAhead.status]);
  var eFeb = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('M4: February (the next month) can be billed on 12 Jan', eFeb.status === 200 && eFeb.body.total_cents === 4500, eFeb.body);
  Date.now = function () { return Date.parse('2026-11-30T13:30:00Z'); };   // 30 Nov 23:30 Brisbane
  var eLast = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  Date.now = function () { return Date.parse('2026-11-30T14:30:00Z'); };   // 1 Dec 00:30 Brisbane (still 30 Nov in UTC)
  var eDay = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  var eNext0 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  /* 13 Dec 2026: a bill is charged ON its bill day (as a venue's), and may be made up to VPH_LATE_DAYS (2) after it, by the
     Brisbane day: 1, 2 and 3 Dec still bill December (never January ahead of it); from 4 Dec December is missed, January next. */
  Date.now = function () { return Date.parse('2026-12-03T13:30:00Z'); };   // 3 Dec 23:30 Brisbane
  var eLate = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  Date.now = function () { return Date.parse('2026-12-03T14:30:00Z'); };   // 4 Dec 00:30 Brisbane (still 3 Dec in UTC)
  var eGone = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01' }, ADMIN);
  var eNext = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('M4 on the Brisbane day: December can be billed at 23:30 on 30 Nov, on its bill day (00:30 1 Dec) and to 23:30 on 3 Dec, and not at 00:30 on 4 Dec (January can)',
    eLast.status === 200 && eDay.status === 200 && eNext0.status === 409 && eLate.status === 200 && eGone.status === 409 && eNext.status === 200, [eLast.status, eDay.status, eNext0.status, eLate.status, eGone.status, eNext.status]);

  // M2: a part-month line comes only from the bill just before (fixture C: February recorded before January charged
  // the 10 Dec to 1 Jan days twice). Out of order is refused; after a missed month there is no part-month line.
  world();
  var c1 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0].started_at = '2026-12-09T15:00:00Z';
  onDay('2026-12-20');
  var cFeb = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 5565 }, ADMIN);
  check('M2 fixture C: February recorded before January is refused (409), nothing recorded', c1.status === 200 && cFeb.status === 409 && DB.vp_host_bills.length === 1, cFeb);
  var cJan = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 5565 }, ADMIN);
  onDay('2027-01-20');
  var cFebP = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  var partLines = DB.vp_host_bills.concat([{ venues: (cFebP.body.venues || []).concat(cFebP.body.part_month || []) }])
    .reduce(function (n, b) { return n + (b.venues || []).filter(function (x) { return x.kind === 'part_month'; }).length; }, 0);
  check('M2: in order, the 10 Dec part-month is on January only, charged ONCE ($55.65, then February $45.00 with none)',
    cJan.status === 200 && cFebP.status === 200 && cFebP.body.part_month.length === 0 && cFebP.body.total_cents === 4500 && partLines === 1 && !cFebP.body.missed, [cJan.status, cFebP.body.total_cents, partLines]);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0].started_at = '2026-12-09T15:00:00Z';
  onDay('2027-01-20');   // nobody billed January
  var mFeb = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('M2 + S1: after a missed month (January) February has NO part-month line from December\'s bill, and says January was missed with the money left ($30.00 V1 + $15.00 V3 January + $10.65 V3 10 to 31 Dec = $55.65)',
    mFeb.status === 200 && mFeb.body.part_month.length === 0 && mFeb.body.total_cents === 4500 && mFeb.body.missed && mFeb.body.missed.months === 1 &&
    mFeb.body.missed.words === 'No bill covers January 2027 (none was recorded). $55.65 for those days, at today\'s team counts, is not charged, and this bill cannot charge it.', mFeb.body);
  var mRec = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 4500 }, ADMIN);
  check('...and it records (a missed month never stops a host\'s bills for good)', mRec.status === 200 && DB.vp_host_bills.length === 2, mRec);
  check('the HQ tab shows the missed-month words in the preview', /No bill covers January 2027 \(none was recorded\)\. \$55\.65 for those days/.test(T.previewWords(mFeb.body)) && mFeb.body.missed.amount_cents === 5565, T.previewWords(mFeb.body));

  // SHOULDs: a $0 bill is refused; void is final; a void needs a reason (kept in the audit row).
  world();
  DB.vp_host_venues = DB.vp_host_venues.filter(function (l) { return l.host_id !== HA; });
  var z0 = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 0 }, ADMIN);
  check('SHOULD: a $0 bill (no venue on the plan) is refused, nothing recorded', z0.status === 409 && /Nothing to bill for December 2026/.test(z0.body.error) && DB.vp_host_bills.length === 0, z0);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  var vb = DB.vp_host_bills[0].id;
  var vNo = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'void' }, ADMIN);
  var vBlank = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'void', reason: '   ' }, ADMIN);
  check('SHOULD: Void with no reason (or only spaces) is refused, the bill unchanged', vNo.status === 400 && vBlank.status === 400 && /Say why/.test(vNo.body.error) && DB.vp_host_bills[0].status === 'recorded', [vNo, vBlank]);
  await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'paid' }, ADMIN);
  var vOk = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'void', reason: 'paid twice by mistake <b>' }, ADMIN);
  var vEv = ev('host_bill_void')[0] || {};
  check('SHOULD: a paid bill voided with a reason: void, and the reason is in the audit row (markup stripped)',
    vOk.status === 200 && DB.vp_host_bills[0].status === 'void' && !!DB.vp_host_bills[0].voided_at && vEv.detail && vEv.detail.bill_id === vb && vEv.detail.reason === 'paid twice by mistake b', vEv);
  var vPaid = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'paid' }, ADMIN);
  var vInv = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'invoiced' }, ADMIN);
  var vAgain = await call('/admin/host-plan/bill-status', { bill_id: vb, status: 'void', reason: 'again' }, ADMIN);
  check('SHOULD: void is final: void to paid, void to invoiced and void to void are all refused (409), still void',
    vPaid.status === 409 && vInv.status === 409 && vAgain.status === 409 && DB.vp_host_bills[0].status === 'void', [vPaid.status, vInv.status, vAgain.status]);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'paid' }, ADMIN);
  var pInv = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'invoiced' }, ADMIN);
  check('SHOULD: a paid bill cannot go back to invoiced', pInv.status === 409 && DB.vp_host_bills[0].status === 'paid', pInv);
  check('the Void button sends the reason (and only Void does)', JSON.stringify(T.ACT.bstatus('b', 'void', 'why')[1]) === '{"bill_id":"b","status":"void","reason":"why"}' && JSON.stringify(T.ACT.bstatus('b', 'paid', 'why')[1]) === '{"bill_id":"b","status":"paid"}');

  function linkedToday(vid) { DB.vp_host_venues.filter(function (l) { return l.venue_id === vid && l.status === 'active'; })[0].started_at = new Date(Date.now()).toISOString(); }
  section('8. ROUND 2 (review builds/review-host-bill-ahead2-30nov.md): N1 the catch-up line, run on the real Worker');
  // Fixture A2: December billed in November; JANUARY recorded on 5 Dec; V3 (6 teams) linked 10 Dec. February must
  // carry 10 to 31 Dec AND January for V3 (before: 10 to 31 Dec, $10.65, was never billed and nobody was told).
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-05');
  var n1Jan = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-10');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  linkedToday(V3);
  onDay('2027-01-20');
  var n1Feb = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  var n1p = n1Feb.body.part_month || [];
  check('N1 fixture A2: February carries V3 10 to 31 Dec (22 of 31 days, $10.65) AND all of January (31 of 31, $15.00), oldest first',
    n1Jan.status === 200 && n1Feb.status === 200 && n1p.length === 2 && n1p[0].venue_id === V3 && n1p[0].from === '2026-12-10' && n1p[0].to === '2027-01-01' && n1p[0].days === 22 && n1p[0].of_days === 31 && n1p[0].amount_cents === 1065
    && n1p[1].from === '2027-01-01' && n1p[1].to === '2027-02-01' && n1p[1].days === 31 && n1p[1].of_days === 31 && n1p[1].amount_cents === 1500, n1p);
  check('N1: February = $30.00 + $15.00 + $10.65 + $15.00 = $70.65', n1Feb.body.month_cents === 4500 && n1Feb.body.part_cents === 2565 && n1Feb.body.total_cents === 7065, n1Feb.body);
  var n1Rec = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 7065 }, ADMIN);
  onDay('2027-02-20');
  var n1Mar = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01' }, ADMIN);
  check('N1: the record takes the same figure, and March has no catch-up line (February carries V3: never charged twice)',
    n1Rec.status === 200 && n1Mar.status === 200 && n1Mar.body.part_month.length === 0 && n1Mar.body.total_cents === 4500, [n1Rec.status, n1Mar.body]);
  // The worst case the reviewer gave: January recorded on 1 Dec, V3 linked 2 Dec: 30 of 31 days x $15.00 = $14.52.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-01');
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-02');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  linkedToday(V3);
  onDay('2027-01-02');
  var n1W = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('N1 worst case: linked 2 Dec after January was recorded on 1 Dec: 2 to 31 Dec is 30 of 31 days, 6 x 250 x 30 / 31 = 1451.6 -> $14.52',
    n1W.status === 200 && n1W.body.part_month.length === 2 && n1W.body.part_month[0].days === 30 && n1W.body.part_month[0].amount_cents === 1452 && n1W.body.total_cents === 4500 + 1452 + 1500, n1W.body);

  /* PROPERTY: many link days and recording days, through the real preview and record. Each month is
     recorded on a day of the month before (December to June); V3 (6 teams) and V5 (4 teams) are linked on random days, before or after the
     next bill is recorded. In an UNBROKEN chain every venue-day from the later of its link day and the first bill's 1st
     to the end of June is charged exactly ONCE. With a month skipped (or, in section 9, a started month voided) no day is
     ever charged twice and the next bill names the missed month. A fixed seed, never the clock or Math.random. */
  var V5 = U(105);
  var seed = 20261130;
  function rnd(n) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; }
  function addD(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  var MONTHS = ['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01', '2027-06-01'];
  function prevMonth(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7); return mo === 1 ? (y - 1) + '-12-01' : y + '-' + String(mo - 1).padStart(2, '0') + '-01'; }
  var P = { runs: 0, twice: [], skipped: [], badLine: [], badMissed: [], n1Hit: 0, missedSeen: 0, voidSeen: 0, voidRuns: 0, failedCall: [],
    badCount: [], boundaryLinks: 0, changes: 0, changedThenCaught: 0 };
  /* Round 3 (R1 + S-d): a link lands at a random Brisbane hour, often on the last day or the 1st of a month at 23:30 or
     00:30 (00:30 Brisbane is still the day before in UTC), and the host raises or lowers the teams after the link. */
  var HOURS = [0, 1, 30, 720, 1410, 1439];   // minutes after Brisbane midnight: 00:00, 00:01, 00:30, 12:00, 23:30, 23:59
  function linkAt(vid, day, mins) { DB.vp_host_venues.filter(function (l) { return l.venue_id === vid && l.status === 'active'; })[0].started_at = new Date(Date.parse(day + 'T00:00:00Z') - 10 * 36e5 + mins * 6e4).toISOString(); }
  function edgeDay() { var m = MONTHS[rnd(MONTHS.length - 1)]; return rnd(2) ? m : addD(m, -1); }   // up to 1 May: the June bill (made in May) is the last
  async function scenario(kind) {
    world();
    DB.vp_venues.push({ id: V5, name: 'Shell Inn Five', founding_id: null, group_id: null, status: 'active' });
    var evs = [], skip = kind === 'skip' ? 1 + rnd(5) : -1, vk = kind === 'void' ? rnd(6) : -1;
    if (vk >= 0) evs.push({ day: MONTHS[vk], order: -1, what: 'void', ps: MONTHS[vk] });
    MONTHS.forEach(function (m, i) {
      if (i === skip) return;
      /* 13 Dec 2026: a period may still be billed VPH_LATE_DAYS (2) after it starts, so after a skipped or voided month the next
         month is the one that can be billed only from the 4th (the 2nd to 28th before). */
      var before = prevMonth(m), lateGap = (i === skip + 1 || i === vk + 1) ? 3 : 1, day = i === 0 ? addD('2026-11-20', rnd(11)) : addD(before, lateGap + rnd(28 - lateGap));
      evs.push({ day: day, order: rnd(2), what: 'bill', ps: m, i: i });
    });
    [[V3, 6], [V5, 4]].forEach(function (v) {
      if (rnd(5) === 0) return;
      var ld = rnd(3) === 0 ? edgeDay() : addD('2026-11-21', rnd(158)); if (ld < '2026-11-21') ld = '2026-11-21';
      evs.push({ day: ld, order: rnd(2), what: 'link', venue: v[0], n: v[1], mins: HOURS[rnd(HOURS.length)] });
      for (var c = rnd(3); c > 0; c--) evs.push({ day: addD(ld, 1 + rnd(70)), order: rnd(2), what: 'teams', venue: v[0], to: 1 + rnd(14) });
    });
    evs.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.order - b.order; });
    var linkDay = {}, linkN = {}, changed = {}; linkDay[V1] = '2026-11-01';
    for (var k = 0; k < evs.length; k++) {
      var e = evs[k]; onDay(e.day);
      if (e.what === 'void') {
        var vb = DB.vp_host_bills.filter(function (b) { return b.host_id === HA && b.period_start === e.ps && b.status !== 'void'; })[0];
        var vr = vb && await call('/admin/host-plan/bill-status', { bill_id: vb.id, status: 'void', reason: 'test void' }, ADMIN);
        if (!vr || vr.status !== 200) P.failedCall.push(['void', e.day, vr && vr.status]);
        continue;
      }
      if (e.what === 'link') {
        var lr = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: e.venue, games: ['trivia'], team_count: e.n }, ADMIN);
        if (lr.status !== 200) P.failedCall.push(['link', e.day, lr.status, lr.body.error]);
        if (lr.status === 200) linkAt(e.venue, e.day, e.mins);
        if (e.mins === 30 || e.mins >= 1410 || e.mins <= 1) P.boundaryLinks++;
        linkDay[e.venue] = e.day; linkN[e.venue] = e.n; continue;
      }
      if (e.what === 'teams') {
        var tl = DB.vp_host_venues.filter(function (l) { return l.venue_id === e.venue && l.status === 'active'; })[0];
        if (!tl) continue;
        var tr = await call('/host-plan/venue-save', { link_id: tl.id, team_count: e.to }, HOSTA);
        if (tr.status !== 200 && !(tr.status === 400 && /Nothing to change/.test(tr.body.error || ''))) P.failedCall.push(['teams', e.day, tr.status, tr.body.error]);
        if (e.to !== linkN[e.venue]) { P.changes++; changed[e.venue] = true; }
        continue;
      }
      var pv = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: e.ps, period_end: vphMonthAfter(e.ps) }, ADMIN);
      if (pv.status !== 200) { P.failedCall.push(['preview', e.day, e.ps, pv.status, pv.body.error]); continue; }
      if (skip > 0 && e.i === skip + 1) { if (pv.body.missed) P.missedSeen++; else P.badMissed.push([e.ps, pv.body]); }
      if (vk >= 0 && e.i === vk + 1) { if (pv.body.missed && pv.body.missed.voided_months === 1 && pv.body.missed.months === 1 && pv.body.missed.amount_cents > 0) P.voidSeen++; else P.badMissed.push(['void', e.ps, pv.body.missed]); }
      (pv.body.part_month || []).forEach(function (x) { if (x.to <= prevMonth(e.ps)) P.n1Hit++; });
      var rr = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: e.ps, period_end: vphMonthAfter(e.ps), amount_cents: pv.body.total_cents }, ADMIN);
      if (rr.status !== 200) P.failedCall.push(['record', e.day, e.ps, rr.status, rr.body.error]);
    }
    var charged = {};
    DB.vp_host_bills.filter(function (b) { return b.host_id === HA && b.status !== 'void'; }).forEach(function (b) {
      (b.venues || []).forEach(function (x) {
        var from = x.kind === 'month' ? b.period_start : x.from, to = x.kind === 'month' ? b.period_end : x.to;
        if (x.kind === 'part_month') {
          // R1: a catch-up line is at the count the venue was LINKED at, whatever the host changed since.
          if (x.team_count !== linkN[x.venue_id] || x.count_at !== 'link') P.badCount.push([x.venue_id, x.from, x.team_count, linkN[x.venue_id], x.count_at]);
          else if (changed[x.venue_id]) P.changedThenCaught++;
          var span = Math.round((Date.parse(vphMonthAfter(x.from.slice(0, 8) + '01') + 'T00:00:00Z') - Date.parse(x.from.slice(0, 8) + '01T00:00:00Z')) / 864e5);
          if (x.of_days !== span || x.days !== Math.round((Date.parse(x.to + 'T00:00:00Z') - Date.parse(x.from + 'T00:00:00Z')) / 864e5) || x.from < linkDay[x.venue_id]
            || x.amount_cents !== Math.round(x.team_count * 250 * x.days / x.of_days) || x.to > b.period_start) P.badLine.push(x);
        }
        for (var d = from; d < to; d = addD(d, 1)) { var key = x.venue_id + ' ' + d; charged[key] = (charged[key] || 0) + 1; if (charged[key] === 2) P.twice.push(key); }
      });
    });
    if (kind === 'unbroken') {
      Object.keys(linkDay).forEach(function (v) {
        for (var d = linkDay[v] > MONTHS[0] ? linkDay[v] : MONTHS[0]; d < '2027-07-01'; d = addD(d, 1)) if (!charged[v + ' ' + d]) { P.skipped.push(v + ' ' + d); break; }
      });
    }
    P.runs++;
  }
  for (var sc = 0; sc < 60; sc++) await scenario('unbroken');
  for (var sk = 0; sk < 30; sk++) await scenario('skip');
  check('PROPERTY: every preview and record in 90 random runs answered 200 (the model only bills what can be billed)', P.failedCall.length === 0, P.failedCall.slice(0, 4));
  check('PROPERTY: no venue-day is ever charged twice (90 runs: 60 unbroken, 30 with a month skipped)', P.twice.length === 0 && P.runs === 90, P.twice.slice(0, 6));
  check('PROPERTY: in an unbroken chain no venue-day is skipped, from the link day (or the first bill) to the end of June', P.skipped.length === 0, P.skipped.slice(0, 6));
  check('PROPERTY: every catch-up line is days of ONE month, the link day counted, teams x 250 x days / days in that month half up, before the bill it is on', P.badLine.length === 0, P.badLine.slice(0, 3));
  check('PROPERTY: the runs include the N1 case (a catch-up line two months back) many times, and every bill after a skipped month names it', P.n1Hit >= 5 && P.missedSeen === 30 && P.badMissed.length === 0, [P.n1Hit, P.missedSeen, P.badMissed.slice(0, 2)]);

  section('9. ROUND 2: N2 a voided month that has started (the warning, the missed month and its money), S1 and S2');
  // Fixture: December recorded in November, voided on 5 Dec ("wrong ref"): December can never be billed again (M4).
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-05');
  var n2v = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'wrong ref' }, ADMIN);
  var n2re = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  var n2Jan = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('N2: December voided on 5 Dec cannot be recorded again (409), and January\'s preview NAMES December with its $30.00',
    n2v.status === 200 && n2re.status === 409 && n2Jan.status === 200 && n2Jan.body.total_cents === 3000 && n2Jan.body.part_month.length === 0 && n2Jan.body.missed && n2Jan.body.missed.months === 1 && n2Jan.body.missed.voided_months === 1 && n2Jan.body.missed.amount_cents === 3000
    && n2Jan.body.missed.words === 'No bill covers December 2026 (it was voided). $30.00 for those days, at today\'s team counts, is not charged, and this bill cannot charge it.', n2Jan.body);
  check('N2 default: the voided month is NOT charged again on the next bill (warn and show it; Dean decides)', n2Jan.body.total_cents === n2Jan.body.month_cents && n2Jan.body.part_cents === 0, n2Jan.body);
  // A voided month that has NOT started yet can be recorded again, and then nothing is missed.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-11-25');
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'typo' }, ADMIN);
  var n2ok = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-15');
  var n2Jan2 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('N2: December voided on 25 Nov (not started) is recorded again, and January then names no missed month', n2ok.status === 200 && n2Jan2.status === 200 && !n2Jan2.body.missed, [n2ok.status, n2Jan2.body.missed]);
  // Two months gone: December voided, January never recorded: February names both, with both months' money.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-02');
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'wrong host' }, ADMIN);
  onDay('2027-01-10');
  var n2Feb = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('N2: December voided and January never recorded: February says the 2 months from December, $60.00',
    n2Feb.status === 200 && n2Feb.body.missed && n2Feb.body.missed.months === 2 && n2Feb.body.missed.voided_months === 1 && n2Feb.body.missed.amount_cents === 6000 && /^No bill covers the 2 months from December 2026 \(not recorded or voided\)\. \$60\.00 /.test(n2Feb.body.missed.words), n2Feb.body.missed);

  // A venue linked during the voided month: the voided bill never counts as paid, so no catch-up line from it.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-02');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  linkedToday(V3);
  onDay('2026-12-05');
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'wrong ref' }, ADMIN);
  var n2v3 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('N2: a voided bill is never part of the chain: V3 linked 2 Dec gets no December line on January; December ($30.00 + V3 2 to 31 Dec $14.52 = $44.52) is named as missed',
    n2v3.status === 200 && n2v3.body.part_month.length === 0 && n2v3.body.total_cents === 4500 && n2v3.body.missed && n2v3.body.missed.amount_cents === 4452, n2v3.body);

  // PROPERTY, void family: a started month's bill voided on its 1st, in 20 more random runs.
  for (var sv = 0; sv < 20; sv++) await scenario('void');
  check('PROPERTY (void): 20 runs with a started month voided: no venue-day charged twice, every call 200, and the next bill names the voided month with its money',
    P.twice.length === 0 && P.failedCall.length === 0 && P.voidSeen === 20 && P.badMissed.length === 0 && P.runs === 110, [P.twice.slice(0, 3), P.failedCall.slice(0, 3), P.voidSeen, P.badMissed.slice(0, 2)]);
  check('PROPERTY (round 3, R1): in all 110 runs every catch-up line is at the count the venue was LINKED at, never a later raise or decrease, and the runs change the teams after linking many times',
    P.badCount.length === 0 && P.changes >= 40 && P.changedThenCaught >= 10, [P.badCount.slice(0, 4), P.changes, P.changedThenCaught]);
  check('PROPERTY (round 3, S-d): the runs link at Brisbane boundary hours (00:00, 00:01, 00:30, 23:30, 23:59) many times, often on the last day or the 1st of a month',
    P.boundaryLinks >= 60, P.boundaryLinks);

  // N2 (a): HQ's Void button warns, with the month and the amount, for a month that has started; not for one ahead.
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  CUR = ADMIN;
  function btn(attrs, hostId) {
    var row = { getAttribute: function (k) { return k === 'data-vph-host' ? hostId : null; } };
    var b = { id: '', getAttribute: function (k) { return k in attrs ? attrs[k] : null; }, closest: function (sel) { return sel === 'button' ? b : row; } };
    return { target: b };
  }
  var ASKED = [], SAY = { confirm: true, prompt: 'wrong ref' };
  /* HQ asks on the page (vp-ask.js): vpAsk / vpAskText answer later, as the real ones do. A native dialog throws. */
  globalThis.vpAsk = function (m) { ASKED.push(['confirm', m]); var y = SAY.seq && SAY.seq.length ? SAY.seq.shift() : SAY.confirm; return new Promise(function (res) { Promise.resolve().then(function () { res(y); }); }); };
  globalThis.vpAskText = function (m, v) { ASKED.push(['prompt', m]); return Promise.resolve(SAY.prompt); };
  globalThis.confirm = globalThis.prompt = globalThis.alert = function () { throw new Error('HQ > Hosts called a native browser dialog'); };
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  var dec = DB.vp_host_bills[0];
  onDay('2026-11-25');
  await VPHostsHQ.load();
  ASKED = [];
  await T.onClick(btn({ 'data-vph-act': 'bstatus', 'data-bill': dec.id, 'data-to': 'void' }, HA));
  check('N2 (a): voiding December on 25 Nov (not started) asks only for the reason, no month-lost warning',
    ASKED.length === 1 && ASKED[0][0] === 'prompt' && DB.vp_host_bills[0].status === 'void', ASKED);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  dec = DB.vp_host_bills[0];
  onDay('2026-12-05');
  await VPHostsHQ.load();
  ASKED = []; SAY.confirm = false;
  await T.onClick(btn({ 'data-vph-act': 'bstatus', 'data-bill': dec.id, 'data-to': 'void' }, HA));
  check('N2 (a): voiding December on 5 Dec warns first, in plain words with the month and the bill\'s amount; No stops it (no reason asked, still recorded)',
    ASKED.length === 1 && ASKED[0][0] === 'confirm' && ASKED[0][1] === 'Voiding this bill means December 2026 cannot be billed again. $30.00 will not be charged. Continue?' && DB.vp_host_bills[0].status === 'recorded', ASKED);
  ASKED = []; SAY.confirm = true;
  await T.onClick(btn({ 'data-vph-act': 'bstatus', 'data-bill': dec.id, 'data-to': 'void' }, HA));
  check('N2 (a): Yes, then the reason: the bill is void', ASKED.length === 2 && ASKED[0][0] === 'confirm' && ASKED[1][0] === 'prompt' && DB.vp_host_bills[0].status === 'void', ASKED);
  check('N2 (a): the warning is on the Brisbane day: 1 Dec 00:30 Brisbane (30 Nov UTC) has started December, 30 Nov 23:30 has not',
    T.voidWarning({ period_start: '2026-12-01', amount_cents: 3000 }, Date.parse('2026-11-30T14:30:00Z')) !== '' && T.voidWarning({ period_start: '2026-12-01', amount_cents: 3000 }, Date.parse('2026-11-30T13:30:00Z')) === '');
  // S-c (round 3): a PAID bill is warned in other words: no refund, and (started) the month is gone or (not started) a second bill.
  var scS = T.voidWarning({ period_start: '2026-12-01', amount_cents: 3000, status: 'paid' }, Date.parse('2026-12-05T02:00:00Z'));
  var scN = T.voidWarning({ period_start: '2026-12-01', amount_cents: 3000, status: 'paid' }, Date.parse('2026-11-25T02:00:00Z'));
  check('S-c: voiding a PAID December on 5 Dec says it is paid, nothing is refunded, and December cannot be billed again (never "will not be charged")',
    scS === 'This bill is already paid. Voiding it does not refund the $30.00 (nothing here can refund it). December 2026 cannot be billed again after this. Continue?', scS);
  check('S-c: voiding a PAID December on 25 Nov (not started) warns too: no refund, and recording December again is a second bill',
    scN === 'This bill is already paid. Voiding it does not refund the $30.00 (nothing here can refund it). If December 2026 is recorded again, that is a second bill for the same month. Continue?', scN);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'paid' }, ADMIN);
  onDay('2026-11-25');
  await VPHostsHQ.load();
  ASKED = []; SAY.confirm = false;
  await T.onClick(btn({ 'data-vph-act': 'bstatus', 'data-bill': DB.vp_host_bills[0].id, 'data-to': 'void' }, HA));
  SAY.confirm = true;
  check('S-c: the Void button on a paid bill asks with those words first; No stops it (still paid, no reason asked)',
    ASKED.length === 1 && ASKED[0][0] === 'confirm' && ASKED[0][1] === scN && DB.vp_host_bills[0].status === 'paid', ASKED);
  // S1: the missed-month words are red in the preview and repeated in the Record confirm, with the money.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2027-01-20');   // nobody billed January
  await VPHostsHQ.load();
  var s1p = await T.act(HA, T.ACT.preview(HA, '2027-02-01', '2027-03-01'));
  check('S1: the preview with a missed month is shown red, with the money in it', !s1p.error && T.S.msg[HA].bad === true && /No bill covers January 2027 \(none was recorded\)\. \$30\.00 for those days/.test(T.S.msg[HA].text), T.S.msg[HA]);
  var FORM = { 'data-vph-ps': '2027-02-01', 'data-vph-pe': '2027-03-01', 'data-vph-amt': '30.00', 'data-vph-ref': 'INV-9' };
  var qsWas = globalThis.document.querySelector;
  globalThis.document.querySelector = function (sel) { var m = /^\[([a-z\-]+)="/.exec(sel); return m && m[1] in FORM ? { value: FORM[m[1]] } : null; };
  ASKED = []; SAY.confirm = false;
  await T.onClick(btn({ 'data-vph-act': 'record', 'data-host': HA }, HA));
  check('S1: the Record confirm repeats the missed-month words and the money; No records nothing',
    ASKED.length === 1 && ASKED[0][0] === 'confirm' && ASKED[0][1].indexOf('Record a bill of $30.00 for 2027-02-01 to 2027-03-01? Nothing is charged or sent. No bill covers January 2027 (none was recorded). $30.00 for those days') === 0 && DB.vp_host_bills.length === 1, ASKED);
  FORM['data-vph-ps'] = '2027-03-01'; FORM['data-vph-pe'] = '2027-04-01'; ASKED = [];
  await T.onClick(btn({ 'data-vph-act': 'record', 'data-host': HA }, HA));
  check('S1: ...but not for another period than the one previewed', ASKED.length === 1 && / Nothing is charged or sent\.$/.test(ASKED[0][1]), ASKED);
  var s1Plain = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 3000 }, ADMIN);
  onDay('2027-02-20');
  await T.act(HA, T.ACT.preview(HA, '2027-03-01', '2027-04-01'));
  check('S1: a preview with nothing missed is not red', s1Plain.status === 200 && T.S.msg[HA].bad === false, T.S.msg[HA]);
  globalThis.document.querySelector = qsWas; SAY.confirm = true;

  /* THE TAKE OFF BUTTONS ASK, AND NO STOPS THEM (the real click, not the source): Take off and Take off without telling
     the pub each ask once on the page; No leaves the link active, Yes ends it. */
  world();
  await VPHostsHQ.load();
  ASKED = []; SAY.confirm = false;
  await T.onClick(btn({ 'data-vph-act': 'end', 'data-link': LA1, 'data-name': 'The Arms' }, HA));
  check('Take off asks first on the page ("Take The Arms off this host\'s plan?"), and No leaves the venue on the plan',
    ASKED.length === 1 && ASKED[0][0] === 'confirm' && ASKED[0][1].indexOf("Take The Arms off this host's plan?") === 0 && DB.vp_host_venues[0].status === 'active', [ASKED, DB.vp_host_venues[0].status]);
  ASKED = [];
  await T.onClick(btn({ 'data-vph-act': 'endquiet', 'data-link': LA1, 'data-name': 'The Arms' }, HA));
  check('Take off without telling the pub asks first too, and No leaves the venue on the plan',
    ASKED.length === 1 && ASKED[0][0] === 'confirm' && /WITHOUT telling the pub/.test(ASKED[0][1]) && DB.vp_host_venues[0].status === 'active', [ASKED, DB.vp_host_venues[0].status]);
  ASKED = []; SAY.confirm = true;
  await T.onClick(btn({ 'data-vph-act': 'end', 'data-link': LA1, 'data-name': 'The Arms' }, HA));
  check('...and Yes to Take off takes the venue off the plan', ASKED.length === 1 && DB.vp_host_venues[0].status === 'ended', [ASKED, DB.vp_host_venues[0].status]);

  // S2: the void reason is kept, or the void does not happen; and HQ shows it on the bill.
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'invoiced' }, ADMIN);
  DOWN.vp_host_events = true;
  var s2f = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'wrong ref' }, ADMIN);
  DOWN = {};
  check('S2: the reason cannot be saved: the void is refused (503, NOT voided), the bill is put back exactly where it was (invoiced, no voided_at)',
    s2f.status === 503 && /NOT voided/.test(s2f.body.error) && DB.vp_host_bills[0].status === 'invoiced' && !DB.vp_host_bills[0].voided_at && ev('host_bill_void').length === 0, [s2f, DB.vp_host_bills[0].status]);
  var fWas = globalThis.fetch;
  DOWN.vp_host_events = true;
  globalThis.fetch = function (url, opts) { if (/vp_host_bills\?.*status=eq\.void/.test(String(url)) && opts && opts.method === 'PATCH') return RS(503, 'down'); return fWas(url, opts); };
  var s2b = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'wrong ref' }, ADMIN);
  globalThis.fetch = fWas; DOWN = {};
  check('S2: ...and if it cannot be put back either, HQ is told in words (503) that the bill is void without its reason', s2b.status === 503 && /is void, but its reason could not be saved/.test(s2b.body.error) && DB.vp_host_bills[0].status === 'void', s2b);
  check('S-b (round 3): those words ask HQ only for what it can do (tell Dean which bill and why), never to write a bill note HQ has no way to write',
    s2b.body.error === 'The bill is void, but its reason could not be saved. Nothing else was changed. Tell Dean which bill this is and why it was voided, so the reason can be kept.', s2b.body.error);
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  var s2ok = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'Wrong host & ref' }, ADMIN);
  var s2e = ev('host_bill_void')[0] || {};
  check('S2: a void that works keeps the reason and where the bill was', s2ok.status === 200 && s2e.detail && s2e.detail.reason === 'Wrong host & ref' && s2e.detail.was === 'recorded', s2e);
  DB.vp_host_bills.push({ id: U(901), host_id: HA, period_start: '2026-11-01', period_end: '2026-12-01', teams: 12, rate_cents: 250, amount_cents: 3000, method: 'manual', status: 'void', reference: null, venues: [], voided_at: '2026-11-02T00:00:00Z', created_at: '2026-10-20T00:00:00Z' });
  var s2l = await call('/admin/host-plan/list', {}, ADMIN);
  var s2bills = (s2l.body.hosts || []).filter(function (h) { return h.id === HA; })[0].bills;
  await VPHostsHQ.load();
  var s2h = ELS.vphBody.innerHTML;
  check('S2: HQ\'s list gives each void bill its reason, and the tab shows it on the bill, escaped; a void with no audit row says so',
    s2l.status === 200 && s2bills.filter(function (b) { return b.id === DB.vp_host_bills[0].id; })[0].void_reason === 'Wrong host & ref' && s2h.indexOf('voided: Wrong host &amp; ref') >= 0 && s2h.indexOf('no reason found') >= 0, [s2bills, s2h.slice(s2h.indexOf('data-vph-bill'), s2h.indexOf('data-vph-bill') + 400)]);
  section('10. ROUND 3 (review builds/review-host-bill-ahead3-30nov.md): R1 a catch-up line is at the count the venue was LINKED at');
  function linkRow(vid) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === vid && l.status === 'active'; })[0]; }
  async function a2(teamsAt) {   // Dec billed in Nov, January recorded 5 Dec, V3 linked 10 Dec at teamsAt
    world();
    await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
    onDay('2026-12-05');
    await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3000 }, ADMIN);
    onDay('2026-12-10');
    await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: teamsAt }, ADMIN);
    linkedToday(V3);
  }
  // The reviewer's R1 fixture: raised 6 -> 10 on 15 Jan. February was $97.74 (the raise charged back to 10 Dec).
  await a2(6);
  onDay('2027-01-15');
  var r1up = await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 10 }, HOSTA);
  onDay('2027-01-20');
  var r1F = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  var r1p = r1F.body.part_month || [];
  check('R1 fixture: raised 6 -> 10 on 15 Jan: February = V1 $30.00 + V3 $25.00 (10 teams from this bill) + 10 to 31 Dec at 6 teams $10.65 + January at 6 teams $15.00 = $80.65 (was $97.74)',
    r1up.status === 200 && r1F.status === 200 && r1F.body.total_cents === 8065 && r1F.body.month_cents === 5500 && r1p.length === 2
    && r1p[0].team_count === 6 && r1p[0].amount_cents === 1065 && r1p[0].count_at === 'link' && r1p[1].team_count === 6 && r1p[1].amount_cents === 1500 && r1p[1].count_at === 'link'
    && r1F.body.count_warnings.length === 0, r1F.body);
  check('S-a: HQ\'s preview names the days and month of each catch-up line, its teams and its money (HQ writes the invoice from it)',
    T.previewWords(r1F.body).indexOf(' Catch-up for days no bill has charged yet: Shell Arms Three 10 to 31 December 2026, 6 teams, 22 of 31 days, $10.65; Shell Arms Three all of January 2027, 6 teams, 31 of 31 days, $15.00.') >= 0
    && T.previewWords(r1F.body).indexOf('last period') < 0, T.previewWords(r1F.body));
  var r1R = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 8065 }, ADMIN);
  var r1Old = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 9774 }, ADMIN);
  check('R1: the record takes $80.65 (the same function), the lines are kept with count_at link; the old $97.74 is not a figure the server gives',
    r1R.status === 200 && r1Old.status === 409 && DB.vp_host_bills[2].amount_cents === 8065 && DB.vp_host_bills[2].venues.filter(function (x) { return x.kind === 'part_month' && x.team_count === 6 && x.count_at === 'link'; }).length === 2, [r1R.status, r1Old.status]);
  // A decrease after the link (6 -> 4 on 20 Dec, waiting): February's month is at 4, the catch-up days stay at 6.
  await a2(6);
  onDay('2026-12-20');
  var r1dn = await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 4 }, HOSTA);
  onDay('2027-01-20');
  var r1D = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('R1: lowered 6 -> 4 on 20 Dec (waiting): February = $30.00 + V3 $10.00 at 4 + $10.65 + $15.00 at 6 = $65.65 (a decrease applies when the next bill is recorded)',
    r1dn.status === 200 && r1D.status === 200 && r1D.body.total_cents === 6565 && r1D.body.venues[1].team_count === 4 && r1D.body.part_month.every(function (x) { return x.team_count === 6; }), r1D.body);
  // A venue ended and linked again takes its NEW link's count (matched by link id, never the venue's older link).
  world();
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-05');
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-06');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  linkedToday(V3);
  onDay('2026-12-08');
  await call('/admin/host-plan/venue-end', { link_id: linkRow(V3).id, reason: 'wrong venue' }, ADMIN);
  onDay('2026-12-10');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 9 }, ADMIN);
  linkedToday(V3);
  onDay('2027-01-20');
  var r1L = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('R1: ended and linked again at 9: the catch-up is at 9 from 10 Dec (9 x 250 x 22 / 31 = 1596.8 -> $15.97, January $22.50), not the old link\'s 6',
    r1L.status === 200 && r1L.body.part_month.length === 2 && r1L.body.part_month[0].team_count === 9 && r1L.body.part_month[0].amount_cents === 1597 && r1L.body.part_month[1].amount_cents === 2250 && r1L.body.total_cents === 3000 + 2250 + 1597 + 2250, r1L.body);
  // Brisbane boundary hours: V3 at 23:30 on 31 Dec, V5 at 00:30 on 1 Jan (still 31 Dec in UTC); January recorded 20 Dec.
  var V5b = U(105);
  world();
  DB.vp_venues.push({ id: V5b, name: 'Shell Inn Five', founding_id: null, group_id: null, status: 'active' });
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-20');
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 3000 }, ADMIN);
  onDay('2026-12-31');
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  linkRow(V3).started_at = '2026-12-31T13:30:00Z';
  await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V5b, games: ['trivia'], team_count: 4 }, ADMIN);
  linkRow(V5b).started_at = '2026-12-31T14:30:00Z';
  onDay('2027-01-10');
  await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 10 }, HOSTA);
  await call('/host-plan/venue-save', { link_id: linkRow(V5b).id, team_count: 7 }, HOSTA);
  var r1B = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  var r1Bp = r1B.body.part_month || [];
  check('R1 boundary hours: V3 31 Dec 23:30 Bris = 1 of 31 days at 6 (48c) + January at 6 ($15.00); V5 1 Jan 00:30 Bris = no December day, January at 4 ($10.00); both raised on 10 Jan count from February only ($30.00 + $25.00 + $17.50 + $25.48 = $97.98)',
    r1B.status === 200 && r1Bp.length === 3 && r1Bp[0].venue_id === V3 && r1Bp[0].from === '2026-12-31' && r1Bp[0].days === 1 && r1Bp[0].amount_cents === 48 && r1Bp[1].amount_cents === 1500
    && r1Bp[2].venue_id === V5b && r1Bp[2].from === '2027-01-01' && r1Bp[2].amount_cents === 1000 && r1B.body.month_cents === 7250 && r1B.body.total_cents === 9798, r1Bp);
  check('S-a: a one-day catch-up line is named by its day (31 December 2026)', T.previewWords(r1B.body).indexOf('Shell Arms Three 31 December 2026, 6 teams, 1 of 31 days, $0.48; Shell Arms Three all of January 2027, 6 teams') >= 0, T.previewWords(r1B.body));
  // The fallback: the link's audit row is missing (an old link, or a lost audit write): today's count, and HQ is told.
  await a2(6);
  onDay('2027-01-15');
  await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 10 }, HOSTA);
  DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.action !== 'host_venue_linked'; });
  onDay('2027-01-20');
  var r1N = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('R1 fallback: no link row in the audit: the catch-up uses today\'s 10 teams ($17.74 + $25.00, February $97.74) and names the venue in a warning',
    r1N.status === 200 && r1N.body.total_cents === 9774 && r1N.body.part_month.every(function (x) { return x.count_at === 'not_found' && x.team_count === 10; })
    && r1N.body.count_warnings.length === 1 && r1N.body.count_warnings[0].words === 'Shell Arms Three: count at link not found: used today\'s count (10 teams).', r1N.body);
  await VPHostsHQ.load();
  await T.act(HA, T.ACT.preview(HA, '2027-02-01', '2027-03-01'));
  check('R1 fallback: HQ\'s preview shows the warning line, in red', T.S.msg[HA].bad === true && T.S.msg[HA].text.indexOf('Shell Arms Three: count at link not found: used today\'s count (10 teams).') >= 0, T.S.msg[HA]);
  var FORM1 = { 'data-vph-ps': '2027-02-01', 'data-vph-pe': '2027-03-01', 'data-vph-amt': '97.74', 'data-vph-ref': '' };
  var qs1 = globalThis.document.querySelector;
  globalThis.document.querySelector = function (sel) { var m = /^\[([a-z\-]+)="/.exec(sel); return m && m[1] in FORM1 ? { value: FORM1[m[1]] } : null; };
  ASKED = []; SAY.confirm = false;
  await T.onClick(btn({ 'data-vph-act': 'record', 'data-host': HA }, HA));
  globalThis.document.querySelector = qs1; SAY.confirm = true;
  check('R1 fallback: the Record confirm repeats the warning; No records nothing', ASKED.length === 1 && / Shell Arms Three: count at link not found: used today's count \(10 teams\)\.$/.test(ASKED[0][1]) && DB.vp_host_bills.length === 2, ASKED);
  /* ONLY the counts-at-link read fails (action=eq.host_venue_linked), not the whole table: the busy-night read of the same
     table (vphBusyNightLines) would answer 503 by itself and hide a swallowed counts read (review host busy nights M2). */
  var fR1 = globalThis.fetch, r1Seen = 0;
  globalThis.fetch = function (url, opts) { var u = String(url); if (/\/rest\/v1\/vp_host_events\?/.test(u) && /action=eq\.host_venue_linked/.test(u) && (!opts || !opts.method || opts.method === 'GET')) { r1Seen++; return RS(503, 'down'); } return fR1(url, opts); };
  var r1E = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  globalThis.fetch = fR1;
  check('R1: a failed read of the link counts is a 503, never a bill worked out from a guess', r1E.status === 503 && r1Seen === 1, [r1E.status, r1Seen]);
  section('11. ROUND 4 (review builds/review-host-bill-ahead4-30nov.md): F1 a today\'s-count catch-up line is never recorded silently');
  async function fallbackWorld() {   // the reviewer's rig: link audit row removed, raised 6 -> 10, February $97.74
    await a2(6);
    onDay('2027-01-15');
    await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 10 }, HOSTA);
    DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.action !== 'host_venue_linked'; });
    onDay('2027-01-20');
    T.S.preview = {}; T.S.msg = {};
  }
  var F1W = 'Shell Arms Three: count at link not found: used today\'s count (10 teams).';
  await fallbackWorld();
  var f1No = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 9774 }, ADMIN);
  check('F1: Record of $97.74 with no preview and the link audit row gone is refused (409) in plain words naming the venue; nothing is written',
    f1No.status === 409 && f1No.body.error === 'Count at link was not found for Shell Arms Three: today\'s count would be used. Nothing was recorded. Record it again and say yes to today\'s count.'
    && f1No.body.needs_today_count_ok === true && f1No.body.count_warnings.length === 1 && f1No.body.count_warnings[0].words === F1W
    && DB.vp_host_bills.length === 2 && ev('host_bill_recorded').length === 2, [f1No.status, f1No.body, DB.vp_host_bills.length]);
  var f1Str = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 9774, today_count_ok: 'true' }, ADMIN);
  check('F1: only today_count_ok: true (the boolean) is a yes; the string "true" is still refused', f1Str.status === 409 && DB.vp_host_bills.length === 2, f1Str.status);
  var f1Ok = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 9774, today_count_ok: true }, ADMIN);
  var f1Ev = ev('host_bill_recorded').slice(-1)[0];
  check('F1: with today_count_ok: true it records (200), the answer carries count_warnings and so does the host_bill_recorded audit row',
    f1Ok.status === 200 && f1Ok.body.ok === true && f1Ok.body.bill.amount_cents === 9774 && f1Ok.body.count_warnings.length === 1 && f1Ok.body.count_warnings[0].words === F1W
    && DB.vp_host_bills.length === 3 && f1Ev && f1Ev.detail.bill_id === f1Ok.body.bill.id && f1Ev.detail.count_warnings.length === 1 && f1Ev.detail.count_warnings[0].words === F1W, [f1Ok.status, f1Ok.body, f1Ev]);
  // No fallback: the R1 fixture's own record (count at link found). The answer is the same bytes as before this round.
  await a2(6);
  onDay('2027-01-15');
  await call('/host-plan/venue-save', { link_id: linkRow(V3).id, team_count: 10 }, HOSTA);
  onDay('2027-01-20');
  var f1Plain = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 8065 }, ADMIN);
  var f1PEv = ev('host_bill_recorded').slice(-1)[0];
  check('F1: no fallback: recorded with no today_count_ok, and the answer is byte for byte the old one (ok, bill, decreases_applied, decreases_not_applied); the audit row has no count_warnings',
    f1Plain.status === 200 && Object.keys(f1Plain.body).join(',') === 'ok,bill,decreases_applied,decreases_not_applied'
    && f1Plain.raw === JSON.stringify({ ok: true, bill: f1Plain.body.bill, decreases_applied: f1Plain.body.decreases_applied, decreases_not_applied: f1Plain.body.decreases_not_applied })
    && Object.keys(f1PEv.detail).join(',') === 'bill_id,period_start,teams,amount_cents,suggested_cents,decreases_applied,decreases_not_applied', [f1Plain.raw, f1PEv && f1PEv.detail]);
  // HQ: a Record with no preview in this tab (a reload, a second tab). Yes to both: the Worker refuses, HQ asks, records with the yes.
  var FORM2 = { 'data-vph-ps': '2027-02-01', 'data-vph-pe': '2027-03-01', 'data-vph-amt': '97.74', 'data-vph-ref': '' };
  async function hqRecord(seq) {
    var qs2 = globalThis.document.querySelector;
    globalThis.document.querySelector = function (sel) { var m = /^\[([a-z\-]+)="/.exec(sel); return m && m[1] in FORM2 ? { value: FORM2[m[1]] } : null; };
    ASKED = []; SAY.seq = seq.slice();
    try { await T.onClick(btn({ 'data-vph-act': 'record', 'data-host': HA }, HA)); }
    finally { globalThis.document.querySelector = qs2; SAY.seq = null; }
  }
  var F1ASK = 'Count at link was not found for Shell Arms Three: today\'s count will be used. Record anyway?';
  await fallbackWorld();
  await VPHostsHQ.load();
  await hqRecord([true, true]);
  check('F1 HQ, no preview in this tab: Record, the Worker refuses, HQ asks "Count at link was not found for Shell Arms Three: today\'s count will be used. Record anyway?", Yes records it',
    ASKED.length === 2 && ASKED[1][1] === F1ASK && DB.vp_host_bills.length === 3 && DB.vp_host_bills[2].amount_cents === 9774, [ASKED, DB.vp_host_bills.length]);
  check('F1 HQ: after the record, the warning shows in red under "Recorded $97.74."',
    T.S.msg[HA].bad === true && T.S.msg[HA].text === 'Recorded $97.74. Nothing was charged or sent. ' + F1W, T.S.msg[HA]);
  await fallbackWorld();
  await VPHostsHQ.load();
  await hqRecord([true, false]);
  check('F1 HQ, no preview: No to today\'s count records nothing, and the Worker\'s refusal shows in red',
    ASKED.length === 2 && ASKED[1][1] === F1ASK && DB.vp_host_bills.length === 2 && T.S.msg[HA].bad === true && T.S.msg[HA].text.indexOf('Count at link was not found for Shell Arms Three') === 0, [ASKED, T.S.msg[HA]]);
  // With the preview in this tab: asked BEFORE anything is sent, and one Record call carries the yes (no refusal first).
  await fallbackWorld();
  await VPHostsHQ.load();
  await T.act(HA, T.ACT.preview(HA, '2027-02-01', '2027-03-01'));
  var f1Calls = 0, f1Under = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (String(u).indexOf('/bill-record') >= 0) f1Calls++; return f1Under(u, o); };
  await hqRecord([true, true]);
  globalThis.fetch = f1Under;
  check('F1 HQ, preview in this tab: the today\'s-count question is asked before the record and one call records it',
    ASKED.length === 2 && ASKED[1][1] === F1ASK && f1Calls === 1 && DB.vp_host_bills.length === 3 && T.S.msg[HA].bad === true, [ASKED, f1Calls]);
  // S1 (review-host-plan-fixes-30nov): the same question asked BEFORE the send, from this tab's preview, answered No:
  // nothing is sent and nothing is recorded (the one money path in the rewritten flows no suite said No on).
  await fallbackWorld();
  await VPHostsHQ.load();
  await T.act(HA, T.ACT.preview(HA, '2027-02-01', '2027-03-01'));
  var f1NoCalls = 0, f1NoBills = DB.vp_host_bills.length, f1NoEv = ev('host_bill_recorded').length;
  globalThis.fetch = function (u, o) { if (String(u).indexOf('/bill-record') >= 0) f1NoCalls++; return f1Under(u, o); };
  await hqRecord([true, false]);
  globalThis.fetch = f1Under;
  check('F1 HQ, preview in this tab: No to "Record anyway?" (asked before the send) sends no Record call and records no bill',
    ASKED.length === 2 && ASKED[1][1] === F1ASK && f1NoCalls === 0 && f1NoBills === 2 && DB.vp_host_bills.length === 2 && ev('host_bill_recorded').length === f1NoEv,
    [ASKED, f1NoCalls, DB.vp_host_bills.length]);

  globalThis.fetch = underFetch;

  section('12. THE ACCOUNT PAGE AT A HOST-PLAN VENUE (queue/host-locks S2): one plain line saying who runs its games');
  var V3OWNER = U(15);
  var LINE = /\nconst VPH_ACCOUNT_LINE = '([^'\n]+)';\n/.exec(SRC)[1];
  function v3world(games, extra) {
    world();
    DB.vp_venue_staff.push({ id: 's3', venue_id: V3, auth_user_id: V3OWNER, role: 'owner' });
    DB.vp_host_venues.push({ id: U(303), host_id: HA, venue_id: V3, games: games, nights: [], team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z' });
    if (extra) extra();
    LOG = [];
  }
  function hostReadsLog() { return LOG.filter(function (l) { return /\/rest\/v1\/vp_host_/.test(l.url); }); }
  async function summaryAs(who, venueHeader) {
    var h = { Authorization: 'Bearer ' + who }; if (venueHeader) h['X-VP-Venue'] = venueHeader;
    var res = await _d.fetch(req('/account/summary', {}, h), ENV);
    var parsed = null; try { parsed = JSON.parse(res.body); } catch (e) { parsed = res.body; }
    return { status: res.status, body: parsed || {}, raw: res.body };
  }
  v3world(['trivia']); delete ENV.VPH_HOST_PLAN;
  var sOff = await summaryAs(V3OWNER);
  check('OFF: the page gets exactly today\'s answer and no host plan table is read',
    sOff.status === 404 && sOff.raw === JSON.stringify({ error: 'No billing account found for this login.' }) && hostReadsLog().length === 0, [sOff.raw, hostReadsLog().length]);
  v3world(['trivia']);
  var sOn = await summaryAs(V3OWNER);
  check('ON, venue linked for trivia: the one line, naming trivia', sOn.status === 404 && sOn.body.host_plan_line === LINE.replace('{games}', 'trivia') && sOn.body.error === 'No billing account found for this login.', sOn.raw);
  check('...the line carries no price, no phone number, no em dash, lowercase venueplay', !/\$|\d{4}/.test(LINE) && LINE.indexOf(String.fromCharCode(8212)) < 0 && /venueplay/.test(LINE) && !/VenuePlay/.test(LINE), LINE);
  v3world(['trivia', 'musical']);
  check('both games: "trivia and musical bingo"', (await summaryAs(V3OWNER)).body.host_plan_line === LINE.replace('{games}', 'trivia and musical bingo'));
  v3world(['musical']);
  check('musical only: "musical bingo"', (await summaryAs(V3OWNER)).body.host_plan_line === LINE.replace('{games}', 'musical bingo'));
  var none = {};
  v3world(['trivia'], function () { DB.vp_host_accounts[0].status = 'paused'; }); none.paused = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { DB.vp_host_venues[2].status = 'ended'; }); none.ended = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { DB.vp_host_venues.splice(2, 1); }); none.unlinked = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { DOWN.vp_host_venues = true; }); none.readFails = (await summaryAs(V3OWNER)).raw;
  var today = JSON.stringify({ error: 'No billing account found for this login.' });
  check('nothing but today\'s answer when the host is paused, the link ended, the venue not linked, or a read fails',
    Object.keys(none).every(function (k) { return none[k] === today; }), none);
  /* plan_on (review 30 Nov M1): the line says the host "pays for it", so only while hand billing is on (plan_on exactly true). */
  var po = {};
  v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = false; }); po.off = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = null; }); po.nul = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { delete DB.vp_host_accounts[0].plan_on; }); po.missing = (await summaryAs(V3OWNER)).raw;
  v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = 'true'; }); po.str = (await summaryAs(V3OWNER)).raw;
  check('hand billing OFF (plan_on false) at an active host: no "pays for it" line, today\'s answer byte for byte', po.off === today, po.off);
  check('plan_on null, missing or the string "true": no line either (only exactly true)', po.nul === today && po.missing === today && po.str === today, po);
  v3world(['trivia', 'musical'], function () { DB.vp_host_accounts[0].plan_on = false; });
  check('...both games on the link, hand billing off: no line', (await summaryAs(V3OWNER)).raw === today);
  var pc = {};
  [['paused', function () { DB.vp_host_accounts[0].status = 'paused'; }], ['pending', function () { DB.vp_host_accounts[0].status = 'pending'; }],
   ['ended host', function () { DB.vp_host_accounts[0].status = 'ended'; }], ['link ended', function () { DB.vp_host_venues[2].status = 'ended'; }],
   ['own founding id', function () { DB.vp_venues[2].founding_id = 'f-gone'; }]].forEach(function (c) { pc[c[0]] = c[1]; });
  var pcOut = {};
  for (var pk in pc) {
    v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = true; pc[pk](); }); var a1 = (await summaryAs(V3OWNER)).raw;
    v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = false; pc[pk](); }); var a2 = (await summaryAs(V3OWNER)).raw;
    pcOut[pk] = (a1 === today) + '/' + (a2 === today);
  }
  check('with plan_on true or false: a paused, pending or ended host, an ended link and an own-founding-id venue all get today\'s answer',
    Object.keys(pcOut).every(function (k) { return pcOut[k] === 'true/true'; }), pcOut);
  v3world(['trivia'], function () { DB.vp_host_accounts[0].plan_on = false; });
  await summaryAs(V3OWNER);
  var pr = hostReadsLog();
  check('reading plan_on costs no extra read: link + the same host row (select status,plan_on), limited',
    pr.length === 2 && /vp_host_accounts\?id=eq\.[^&]+&select=status,plan_on&limit=1$/.test(pr[1].url), pr.map(function (l) { return l.url; }));
  v3world(['trivia']); delete ENV.VPH_HOST_PLAN; DB.vp_host_accounts[0].plan_on = false;
  var sOff2 = await summaryAs(V3OWNER);
  check('OFF with hand billing off: still today\'s answer and no host plan read', sOff2.raw === today && hostReadsLog().length === 0);
  ENV.VPH_HOST_PLAN = '1';
  v3world(['trivia'], function () { DB.vp_venues[2].founding_id = 'f-gone'; });
  var sOwn = await summaryAs(V3OWNER);
  check('a venue with a founding id of its own (account row missing) is never treated as a host-plan venue: no line, no host plan read',
    sOwn.raw === today && hostReadsLog().length === 0, [sOwn.raw, hostReadsLog().length]);
  v3world(['trivia']);
  var sHQ = await summaryAs(ADMIN, V3);
  check('HQ View as at the venue sees the same line', sHQ.body.host_plan_line === LINE.replace('{games}', 'trivia'), sHQ.raw);
  v3world(['trivia']);
  var sHost = await summaryAs(HOSTA);
  check('the host\'s own login (a host row, not owner or manager) gets no account page and no line', !sHost.body.host_plan_line && sHost.status >= 400, sHost.raw);
  v3world(['trivia']);
  var other = await call('/account/players', { venue_id: V3, players: 20 }, V3OWNER);
  check('the venue id behind the line never leaks into another account route\'s answer', other.status >= 400 && String(other.raw).indexOf(V3) < 0 && !other.body.host_plan_line, other.raw);
  var BH = readFile('venueplay/app/billing.html');
  check('billing.html shows the line in place of the error, as text (never HTML)',
    /var _line = \(typeof d\.host_plan_line === "string" && d\.host_plan_line\) \? d\.host_plan_line : "";\n        var _why = _line \|\| d\.error;\n        if \(\$\("content"\)\.style\.display === "none"\) \$\("loading"\)\.textContent = _why;/.test(BH) && !/host_plan_line[^\n]*innerHTML/.test(BH) && !/_line[^\n]*innerHTML/.test(BH));
  /* review-host-locks S3: RUN the page's own error branch (cut from billing.html, not a copy) on first load and on a refresh. */
  var errBlk = /\n      if \(d\.error\)\{\n([\s\S]*?\n        return;)\n      \}\n/.exec(BH);
  function runErr(d, contentShown) {
    var els = { content: { style: { display: contentShown ? '' : 'none' } }, loading: { textContent: '' }, msg: { textContent: '', className: 'msg' } };
    var shown = [];
    (new Function('d', '$', 'showMsg', errBlk[1]))(d, function (id) { return els[id]; }, function (t, ok) { shown.push(t); els.msg.textContent = t; els.msg.className = 'msg ' + (ok ? 'ok' : 'err'); });
    return { els: els, shown: shown };
  }
  var LN = LINE.replace('{games}', 'trivia');
  var e1 = runErr({ error: 'No billing account found for this login.', host_plan_line: LN }, false);
  check('first load: the line goes in the loading panel as text', !!errBlk && e1.els.loading.textContent === LN && e1.shown.length === 0);
  var e2 = runErr({ error: 'No billing account found for this login.', host_plan_line: LN }, true);
  check('on a refresh (content shown) the line is a plain line, NOT the red error', e2.els.msg.textContent === LN && e2.els.msg.className === 'msg' && !/err/.test(e2.els.msg.className) && e2.shown.length === 0, e2.els.msg);
  var e3 = runErr({ error: 'Could not load your account just now.' }, true);
  check('...a real error on a refresh is still the red error, as before', e3.els.msg.textContent === 'Could not load your account just now.' && e3.els.msg.className === 'msg err' && e3.shown.length === 1, e3.els.msg);
  var e4 = runErr({ error: 'No billing account found for this login.', host_plan_line: 7 }, true);
  check('...a line that is not a string is ignored (the error shows, red)', e4.els.msg.className === 'msg err' && e4.els.msg.textContent === 'No billing account found for this login.');

  section('10. THE HOST\'S NAME ON THE TV FROM SIGN-UP (row-host-name-on-tv-30nov): a card made from trading_name at link, never changed');
  /* This section's own fetch again (section 3 put the HQ module's hook on top; the database rules are the same). */
  world();
  var V4 = U(105);
  function seeded() { return ev('host_brand_seeded'); }
  function brands(uid) { return DB.vp_host_brands.filter(function (b) { return b.auth_user_id === uid; }); }
  function addV4() { DB.vp_venues.push({ id: V4, name: 'Shell Inn Four', founding_id: null, group_id: null, status: 'active' }); }
  delete ENV.VPH_HOST_PLAN; LOG = [];
  var unk10 = await call('/no-such-route-at-all', {}, ADMIN);
  LOG = [];
  var off10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('OFF: venue-link answers the unknown-route 404, makes no request and no card (zero change)',
    off10.raw === unk10.raw && off10.status === 404 && LOG.length === 0 && brands(HOSTB).length === 0 && seeded().length === 0, [off10, LOG.length]);
  ENV.VPH_HOST_PLAN = '1';

  world();
  var s10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia', 'musical'], team_count: 6 }, ADMIN);
  var sb = brands(HOSTB);
  check('linking a host with NO card makes one, named from their sign-up trading name, no logo',
    s10.status === 200 && s10.body.brand === 'made' && sb.length === 1 && sb[0].name === 'Quiz Co B' && !sb[0].logo_url && sb[0].updated_by === ADMIN, [s10, sb]);
  check('...audited once: host_brand_seeded with the name, where it came from and the link',
    seeded().length === 1 && seeded()[0].host_id === HB && seeded()[0].venue_id === V3 && seeded()[0].detail.name === 'Quiz Co B' && seeded()[0].detail.from === 'trading_name' && seeded()[0].detail.via === 'venue-link' && seeded()[0].detail.link_id === DB.vp_host_venues[2].id, seeded());
  check('...and the link and the Hosted by switch are exactly as before (host row, both games on)',
    s10.body.access === 'made' && staff(HOSTB, V3).length === 1 && staff(HOSTB, V3)[0].hosted_by.trivia === true && staff(HOSTB, V3)[0].hosted_by.musical === true, staff(HOSTB, V3));
  var me10 = await call('/host-plan/me', {}, HOSTB);
  check('the host sees that name on their own page (/host-plan/me brand)', me10.status === 200 && me10.body.brand && me10.body.brand.name === 'Quiz Co B', me10);
  var ga10 = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('a second go (Give access) is idempotent: still one card, unchanged, no second audit row',
    ga10.status === 200 && ga10.body.brand === 'had' && brands(HOSTB).length === 1 && brands(HOSTB)[0].name === 'Quiz Co B' && seeded().length === 1, [ga10, DB.vp_host_brands]);
  addV4();
  var two10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V4, games: ['trivia'], team_count: 4 }, ADMIN);
  check('a second venue for the same host: the ONE card follows them, nothing new made',
    two10.status === 200 && two10.body.brand === 'had' && brands(HOSTB).length === 1 && seeded().length === 1 && staff(HOSTB, V4).length === 1, [two10, DB.vp_host_brands]);
  var end10 = await call('/admin/host-plan/venue-end', { link_id: DB.vp_host_venues[2].id, reason: 'moved on' }, ADMIN);
  check('ending a link takes that venue\'s access (and so its TV switch) away but leaves the host\'s card for their other venues',
    end10.status === 200 && staff(HOSTB, V3).length === 0 && brands(HOSTB).length === 1 && brands(HOSTB)[0].name === 'Quiz Co B', [end10, DB.vp_host_brands]);

  world();
  brand(HOSTA).name = 'Ann Own Card'; brand(HOSTA).logo_url = ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/hosts/' + HOSTA + '/x.png';
  var keep10 = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a card that is already there (set by the host or a venue owner) is NEVER changed: name and logo kept, no audit row',
    keep10.status === 200 && keep10.body.brand === 'had' && brands(HOSTA).length === 1 && brand(HOSTA).name === 'Ann Own Card' && /hosts\/.+\/x\.png$/.test(brand(HOSTA).logo_url) && seeded().length === 0
    && !LOG.some(function (l) { return /vp_host_brands/.test(l.url) && l.method !== 'GET'; }), [keep10, DB.vp_host_brands]);

  world();
  BRAND_RACE = { auth_user_id: HOSTB, name: 'Written At The Same Time', logo_url: null };
  var race10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a card written at the same moment (after our look, before our insert) wins: ours is ignored, not merged over it',
    race10.status === 200 && race10.body.brand === 'had' && brands(HOSTB).length === 1 && brands(HOSTB)[0].name === 'Written At The Same Time' && seeded().length === 0, [race10, DB.vp_host_brands]);

  world();
  DB.vp_host_accounts[1].trading_name = '   <>  ';
  var nn10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a host with no usable trading name: no card, the link stands', nn10.status === 200 && nn10.body.brand === 'no_name' && brands(HOSTB).length === 0 && seeded().length === 0 && nn10.body.access === 'made', nn10);

  world();
  DB.vp_host_accounts[1].trading_name = 'Quiz <b>Co</b> \u2014 The Longest Trivia Company In Town';
  var esc10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var en10 = (brands(HOSTB)[0] || {}).name || '';
  check('the name is cleaned the card\'s own way: no markup, no em dash, at most 32 characters',
    esc10.body.brand === 'made' && en10.length > 0 && en10.length <= 32 && !/[<>\u2014]/.test(en10) && en10.indexOf('Quiz bCo/b - The') === 0, en10);

  world();
  DB.vp_host_accounts[1].auth_user_id = null;
  var nl10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a host with no login yet: no card (it belongs to a login), the link stands', nl10.status === 200 && nl10.body.brand === 'no_login' && DB.vp_host_brands.every(function (b) { return b.auth_user_id; }) && seeded().length === 0, nl10);
  DB.vp_host_accounts[1].auth_user_id = HOSTB;
  var gl10 = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[2].id }, ADMIN);
  check('...then Give access, once they have a login, makes the card', gl10.status === 200 && gl10.body.brand === 'made' && brands(HOSTB).length === 1 && seeded().length === 1 && seeded()[0].detail.via === 'venue-access', [gl10, DB.vp_host_brands]);

  world();
  DOWN.vp_host_brands = true;
  var dn10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('the card table cannot be read: the link still stands, the answer says failed, nothing written',
    dn10.status === 200 && dn10.body.brand === 'failed' && dn10.body.access === 'made' && DB.vp_host_venues.length === 3 && brands(HOSTB).length === 0, dn10);
  delete DOWN.vp_host_brands;

  /* FIX AFTER REVIEW (builds/review-host-name-on-tv-30nov.md SHOULDs 1 to 4). */
  /* S4 (review SHOULD 4): the switch is on ONLY at exactly '1'. '0' and 'true' are off too: 404, not one request. */
  var offVals = ['0', 'true'], offSeen = [];
  for (var ov = 0; ov < offVals.length; ov++) {
    world(); ENV.VPH_HOST_PLAN = offVals[ov]; LOG = [];
    var oL = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
    var oA = await call('/admin/host-plan/venue-access', { link_id: DB.vp_host_venues[0].id }, ADMIN);
    offSeen.push([offVals[ov], oL.status, oA.status, LOG.length, brands(HOSTB).length, seeded().length]);
  }
  ENV.VPH_HOST_PLAN = '1';
  check('OFF at VPH_HOST_PLAN \'0\' and \'true\' too: venue-link and Give access answer 404, not one request, no card',
    offSeen.length === 2 && offSeen.every(function (o) { return o[1] === 404 && o[2] === 404 && o[3] === 0 && o[4] === 0 && o[5] === 0; }), offSeen);

  /* S1: never half an emoji. A 31-letter name with no space, then a beer: the cut lands between the emoji's two halves. */
  function loneSur(x) { return /[\ud800-\udbff](?![\udc00-\udfff])/.test(x) || /(^|[^\ud800-\udbff])[\udc00-\udfff]/.test(x); }
  world();
  DB.vp_host_accounts[1].trading_name = 'TheQuizzyQuizCompanyOfTheWorld1\ud83c\udf7a';
  var em10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var emn = (brands(HOSTB)[0] || {}).name || '';
  check('an emoji across the 32nd letter is dropped whole, never half of it (no lone surrogate reaches the card)',
    em10.body.brand === 'made' && emn === 'TheQuizzyQuizCompanyOfTheWorld1' && !loneSur(emn), JSON.stringify(emn));
  /* S1: zero-width and bidi characters. A name of only zero-width spaces is no name at all. */
  world();
  DB.vp_host_accounts[1].trading_name = '\u200b\u200b \ufeff\u2060\u200d';
  var zw10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a name of only zero-width characters: no_name, no card ("hosted by" and a blank never reaches a TV), the link stands',
    zw10.status === 200 && zw10.body.brand === 'no_name' && brands(HOSTB).length === 0 && seeded().length === 0 && zw10.body.access === 'made', [zw10, DB.vp_host_brands]);
  world();
  DB.vp_host_accounts[1].trading_name = 'Quiz\u202e Co\u200b B\u2066';
  var bd10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('bidi controls (U+202E turns TV text round) and zero-width marks are taken out of the name',
    bd10.body.brand === 'made' && (brands(HOSTB)[0] || {}).name === 'Quiz Co B', DB.vp_host_brands);
  /* S3: cut back to the last space, never mid-word. */
  world();
  DB.vp_host_accounts[1].trading_name = 'Quiz Co - The Longest Trivia Company In Town';
  var mw10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a long name is cut back to the last whole word: "Quiz Co - The Longest Trivia", never "...Trivia Com"',
    mw10.body.brand === 'made' && (brands(HOSTB)[0] || {}).name === 'Quiz Co - The Longest Trivia', DB.vp_host_brands);

  /* FIX 2 (builds/review-host-name-on-tv-fix-30nov.md S1, S2, NICE). */
  world();
  DB.vp_host_accounts[1].trading_name = 'Quiz Co - The Longest Trivia - Company';
  var dd10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('after the whole-word cut no dangling dash: "Quiz Co - The Longest Trivia", never "...Trivia -"',
    dd10.body.brand === 'made' && (brands(HOSTB)[0] || {}).name === 'Quiz Co - The Longest Trivia', DB.vp_host_brands);
  var c1Seen = [];
  var c1Names = ['\u0085\u0085', '\u3164\u115f\u1160\uffa0', '\u00ad\u034f\u180e\u0080\u009f'];
  for (var c1 = 0; c1 < c1Names.length; c1++) {
    world(); DB.vp_host_accounts[1].trading_name = c1Names[c1];
    var c1r = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
    c1Seen.push([c1r.status, c1r.body.brand, c1r.body.access, brands(HOSTB).length, seeded().length]);
  }
  check('a name of only C1 controls (U+0085), Hangul fillers, soft hyphens or U+180E: no_name, no card, the link stands',
    c1Seen.every(function (o) { return o[0] === 200 && o[1] === 'no_name' && o[2] === 'made' && o[3] === 0 && o[4] === 0; }), c1Seen);
  world();
  DB.vp_host_accounts[1].trading_name = 'Quiz\u00adCo \u0085Trivia\u3164 Night';
  var sh10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('soft hyphens, C1 controls and Hangul fillers inside a name are taken out',
    sh10.body.brand === 'made' && (brands(HOSTB)[0] || {}).name === 'QuizCo Trivia Night', DB.vp_host_brands);
  world();
  DB.vp_host_accounts[1].trading_name = 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\ud83c\udde6\ud83c\uddfaabc';
  var hf10 = await call('/admin/host-plan/venue-link', { host_id: HB, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  check('a hard cut through a flag drops the half flag (a lone regional indicator never reaches the card)',
    hf10.body.brand === 'made' && (brands(HOSTB)[0] || {}).name === 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', DB.vp_host_brands);

  /* S4: HQ shows the SAME name before Link. The Worker's own vphSeedName (taken out of the file, never a copy) and the
     page's hqTvName agree on 30 names, emoji, hidden characters and long ones among them. */
  var seedParts = ['const VPB_HOSTED_NAME_MAX = \\d+;[^\\n]*', 'function vpbHostedName\\(v\\) \\{[\\s\\S]*?\\n\\}', 'function vphSeedName\\(v\\) \\{[\\s\\S]*?\\n\\}']
    .map(function (re) { var m = SRC.match(new RegExp(re)); return m ? m[0] : ''; });
  var wSeed = seedParts.every(Boolean) ? (new Function(seedParts.join('\n') + '\nreturn vphSeedName;'))() : null;
  var NAMES30 = ['Quiz Co B', '', '   ', null, 'Quiz <b>Co</b> \u2014 The Longest Trivia Company In Town', 'Quiz Co - The Longest Trivia Company In Town',
    'TheQuizzyQuizCompanyOfTheWorld1\ud83c\udf7a', 'Thirty One Characters Long Name\ud83c\udf7a', '\ud83c\udf7a\ud83c\udf7a Beer Quiz \ud83c\udf7a\ud83c\udf7a', '\udf7aQuiz Co',
    '\u200b\u200b\u200b', 'Quiz\u202e Co\u200b B\u2066', '\ufeffQuiz Night', 'A\u2014B', 'A \u2014 B', 'Tab\there\nnew line', '  lots    of   spaces   ',
    'ExactlyThirtyTwoCharactersLong!!', 'Exactly Thirty Two Letters Long!', 'Exactly Thirty Two Letters Long! and more', 'Short Then AVeryVeryVeryVeryLongWordHere',
    'Ab AVeryVeryVeryVeryVeryLongWordHereToo', "O'Reilly & Sons Trivia", 'venueplay HQ', '&lt;script&gt;', 'Caf\u00e9 Quiz \u00e9\u00e8 Masters Of Trivia Land', 'Quiz\u00a0Co\u00a0Non\u00a0Break',
    '\u0007bell\u007f', '\u5fc3\u5fc3\u5fc3 Trivia', 'The Trivia Kings \ud83d\udc51\ud83d\udc51\ud83d\udc51\ud83d\udc51\ud83d\udc51\ud83d\udc51\ud83d\udc51',
    'Quiz Co - The Longest Trivia - Company', 'x - x - x - x - x - x - x - x - x - x - x', 'Quiz, Co & The Longest Trivia, & Company', '\u0085\u0085',
    '\u3164\u115f\u1160\uffa0', 'Quiz\u00adCo \u0085Trivia\u3164 Night', 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\ud83c\udde6\ud83c\uddfaabc',
    'xxxxxxxxxxxxxxxxxxxxxxxxxxxx\ud83c\udde6\ud83c\uddfa\ud83c\uddf3\ud83c\uddff',
    'Quiz Co \u2013 The Longest Trivia \u2013 Company', 'Quiz Co\u2014The Longest Trivia\u2014Company', 'Q&A', 'Dave & Co Trivia', 'Trivia Kings, Brisbane'];
  var disagree = typeof wSeed === 'function' && typeof T.hqTvName === 'function' ? NAMES30.filter(function (n) { return wSeed(n) !== T.hqTvName(n); }) : ['(a function is missing)'];
  check('HQ\'s "Shown on the TV as" name and the Worker\'s card name agree on 43 names (emoji, zero-width, bidi, C1, flags, long, markup, en and em dashes)',
    NAMES30.length === 43 && disagree.length === 0, disagree.map(function (n) { return [n, wSeed && wSeed(n), T.hqTvName && T.hqTvName(n)]; }));
  check('...and none of the 43 ends on half an emoji or half a flag, ends on a dangling " -", " \u2013", "," or "&" after a cut, is over 32 or carries a hidden character',
    typeof wSeed === 'function' && NAMES30.every(function (n) { var o = wSeed(n), ri = o.match(/(?:\ud83c[\udde6-\uddff])+$/);
      return o.length <= 32 && !loneSur(o) && !/[\u0080-\u009f\u00ad\u034f\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufeff\uffa0<>]/.test(o)
        && !(String(n || '').length > 32 && /[\s,&\u2013\u2014-]$/.test(o)) && !(ri && (ri[0].length / 2) % 2 === 1); }), NAMES30.map(function (n) { return wSeed && wSeed(n); }));
  var enDash = ['Quiz Co \u2013 The Longest Trivia \u2013 Company', 'Quiz Co\u2014The Longest Trivia\u2014Company', 'Q&A', 'Dave & Co Trivia', 'Trivia Kings, Brisbane', 'Quiz Night \u2013 Pub Trivia']
    .map(function (n) { return [wSeed && wSeed(n), T.hqTvName && T.hqTvName(n)]; });
  check('a cut name never ends on a dangling en dash (Worker and page): "Quiz Co \u2013 The Longest Trivia \u2013 Company" -> "Quiz Co \u2013 The Longest Trivia"; an em dash is already " - " and trimmed; Q&A, Dave & Co Trivia, Trivia Kings, Brisbane and a short "Quiz Night \u2013 Pub Trivia" come back exactly',
    JSON.stringify(enDash) === JSON.stringify([['Quiz Co \u2013 The Longest Trivia', 'Quiz Co \u2013 The Longest Trivia'], ['Quiz Co - The Longest Trivia', 'Quiz Co - The Longest Trivia'], ['Q&A', 'Q&A'], ['Dave & Co Trivia', 'Dave & Co Trivia'], ['Trivia Kings, Brisbane', 'Trivia Kings, Brisbane'], ['Quiz Night \u2013 Pub Trivia', 'Quiz Night \u2013 Pub Trivia']]), enDash);
  var hh = T.hostHtml({ id: HB, trading_name: 'Quiz & <b>Co</b> \u2014 The Longest Trivia Company In Town', status: 'active', venues: [], bills: [] }, 'advance');
  var tvAt = hh.indexOf('Shown on the TV as: <b>Quiz &amp; bCo/b - The Longest</b>'), linkAt = hh.indexOf('data-vph-act="link"');
  check('the host\'s card in HQ says "Shown on the TV as: <the cleaned name>", escaped, above the Link (Add venue) button',
    /data-vph-tvname/.test(hh) && tvAt > 0 && linkAt > tvAt, hh.slice(0, 600));
  var hh0 = T.hostHtml({ id: HB, trading_name: '\u200b\u200b', status: 'active', venues: [], bills: [] }, 'advance');
  check('...and a host with no usable name says nothing will show', /Shown on the TV as: nothing \(no usable name\)/.test(hh0), hh0.slice(0, 600));
  var hh1 = T.hostHtml({ id: HB, trading_name: '\u0085\u3164\u00ad', status: 'active', venues: [], bills: [] }, 'advance');
  var hh2 = T.hostHtml({ id: HB, trading_name: 'Quiz Co - The Longest Trivia - Company', status: 'active', venues: [], bills: [] }, 'advance');
  check('HQ: a name of only C1 controls / Hangul fillers / soft hyphens says nothing will show; a dangling dash is not shown',
    /Shown on the TV as: nothing \(no usable name\)/.test(hh1) && hh2.indexOf('Shown on the TV as: <b>Quiz Co - The Longest Trivia</b>') > 0, [hh1.slice(0, 300), hh2.slice(0, 300)]);

  /* S4: after Link and Give access, HQ shows the brand answer in plain words (through the real Worker). */
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  world(); CUR = ADMIN;
  var hl = await T.act(HB, T.ACT.link(HB, V3, ['trivia', 'musical'], 6));
  var hlText = T.S.msg[HB].text, hlBad = T.S.msg[HB].bad;
  var ha = await T.act(HB, T.ACT.access(DB.vp_host_venues[2].id));
  var haText = T.S.msg[HB].text;
  check('HQ Link: the answer says "Hosted by card made." (not just "Done."), not red', hl.brand === 'made' && hlText === 'Done. Hosted by card made.' && hlBad === false, [hl.brand, hlText]);
  check('HQ Give access again: "they already had one"', ha.brand === 'had' && /Hosted by card: they already had one/.test(haText), haText);
  world(); DB.vp_host_accounts[1].auth_user_id = null;
  await T.act(HB, T.ACT.link(HB, V3, ['trivia'], 6));
  var nlText = T.S.msg[HB].text;
  world(); DB.vp_host_accounts[1].trading_name = '\u200b';
  await T.act(HB, T.ACT.link(HB, V3, ['trivia'], 6));
  var nnText = T.S.msg[HB].text;
  world(); DOWN.vp_host_brands = true;
  await T.act(HB, T.ACT.link(HB, V3, ['trivia'], 6));
  var fText = T.S.msg[HB].text, fBad = T.S.msg[HB].bad;
  delete DOWN.vp_host_brands;
  check('HQ: no login yet, no name, and could not make it each say so in plain words; could-not is red',
    /no login yet/.test(nlText) && /no name to show/.test(nnText) && /could not make the card\. Tap Give access to try again\./.test(fText) && fBad === true, [nlText, nnText, fText, fBad]);
  globalThis.fetch = underFetch;

  section('13. HOST LEAVES (builds/DESK-PREP-1DEC.md B1, L1 to L4): left alone, Close host, still on this month\'s bill, nothing of the venue\'s touched');
  var V3OWN = U(16), V3MGR = U(17);
  function linkV3(extra) { world(); if (extra) extra(); return call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN); }
  function linkOf(vid) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === vid; }).slice(-1)[0]; }
  /* OFF: venue-end and /host-plan/me answer the unknown-route 404 at unset, '0' and 'true', and make no request at all. */
  var offS = [];
  for (var oi = 0, ovs = [undefined, '0', 'true', ' 1']; oi < ovs.length; oi++) {
    await linkV3(); if (ovs[oi] === undefined) delete ENV.VPH_HOST_PLAN; else ENV.VPH_HOST_PLAN = ovs[oi];
    var unk13 = await call('/no-such-route-at-all', {}, ADMIN); LOG = [];
    var oe = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN), om = await call('/host-plan/me', {}, HOSTA);
    offS.push([String(ovs[oi]), oe.raw === unk13.raw, om.raw === unk13.raw, LOG.length, linkOf(V3).status, staff(HOSTA, V3).length]);
  }
  ENV.VPH_HOST_PLAN = '1';
  check('OFF (unset, \'0\', \'true\', \' 1\'): venue-end and /host-plan/me are the unknown-route 404, no request, the link and the host row untouched',
    offS.every(function (o) { return o[1] && o[2] && o[3] === 0 && o[4] === 'active' && o[5] === 1; }), offS);

  /* L1: left alone. */
  await linkV3();
  var la13 = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id, reason: 'moved on' }, ADMIN);
  check('L1: a shell venue whose host leaves with nobody else there: left_alone true and its name, after the link ended',
    la13.status === 200 && la13.body.left_alone === true && la13.body.venue_name === 'Shell Arms Three' && la13.body.access === 'removed' && linkOf(V3).status === 'ended', la13.raw);
  var la1 = [];
  await linkV3(function () { DB.vp_venue_staff.push({ id: 'o3', venue_id: V3, auth_user_id: V3OWN, role: 'owner' }); });
  la1.push(['owner row', await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN)]);
  await linkV3(function () { DB.vp_venue_staff.push({ id: 'h9', venue_id: V3, auth_user_id: HOSTA, role: 'host', display_name: 'by hand' }); });
  la1.push(['host row not ours', await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN)]);
  await linkV3(); DB.vp_venues[2].founding_id = 'f-new';
  la1.push(['own account since', await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN)]);
  await linkV3(); DB.vp_venues[2].group_id = 'g-new';
  la1.push(['group since', await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN)]);
  await linkV3(); DB.vp_venues[2].closed_at = '2026-11-19T00:00:00Z';
  la1.push(['closed', await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN)]);
  check('L1: an owner row, a host row the plan did not make, an own account or group since, or a closed venue: no left_alone and no venue_name key at all',
    la1.every(function (x) { return x[1].status === 200 && !/left_alone|venue_name/.test(x[1].raw); }), la1.map(function (x) { return [x[0], x[1].raw]; }));
  await linkV3(function () { DB.vp_venue_staff.push({ id: 'o3', venue_id: V3, auth_user_id: V3OWN, role: 'owner' }); });
  var shape = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
  /* Since 11 Dec (piece 2, the pub's carry-on path) the answer also says how the pub was told: carry_on, and nothing else new. */
  check('...and then the answer is exactly the old one plus carry_on: {ok, access, carry_on}', (function () { try { var o = JSON.parse(shape.raw); return Object.keys(o).join(',') === 'ok,access,carry_on' && o.ok === true && o.access === 'removed' && typeof o.carry_on.told === 'string'; } catch (e) { return false; } })(), shape.raw);
  /* Review NICE: only a role that can run a game counts (requireStaff: owner, manager, host). A marketing login cannot. */
  await linkV3(function () { DB.vp_venue_staff.push({ id: 'mk3', venue_id: V3, auth_user_id: V3OWN, role: 'marketing' }); });
  var mk13 = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
  check('L1: a venue left with only a marketing login (it cannot run a game) is still left alone, named',
    mk13.status === 200 && mk13.body.left_alone === true && mk13.body.venue_name === 'Shell Arms Three' && staff(V3OWN, V3).length === 1, mk13.raw);
  var la2 = [];
  for (var dt = 0, dts = ['vp_venue_staff', 'vp_venues']; dt < dts.length; dt++) {
    await linkV3();
    /* The release reads vp_venues first; fail only the left-alone reads (the ones after the link has ended). */
    var tbl13 = dts[dt], realF = globalThis.fetch;
    globalThis.fetch = function (u, o) { if (linkOf(V3).status === 'ended' && ((o && o.method) || 'GET') === 'GET' && String(u).indexOf('/rest/v1/' + tbl13 + '?') >= 0) return RS(503, 'down'); return realF(u, o); };
    var fr13 = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
    globalThis.fetch = realF;
    la2.push([tbl13, fr13.status, fr13.raw, linkOf(V3).status, ev('host_venue_ended').length]);
  }
  check('L1: a left-alone read that fails changes nothing: still 200, the link ended once, the old answer, no left_alone',
    la2.every(function (x) { var o = {}; try { o = JSON.parse(x[2]); } catch (e) {} return x[1] === 200 && Object.keys(o).join(',') === 'ok,access,carry_on' && o.access === 'removed' && x[3] === 'ended' && x[4] === 1; }), la2);

  /* The venue's own people and a RUNNING room: never touched. L4: nothing of the players or members either. */
  await linkV3(function () {
    DB.vp_venue_staff.push({ id: 'o3', venue_id: V3, auth_user_id: V3OWN, role: 'owner', is_account_owner: true }, { id: 'm3', venue_id: V3, auth_user_id: V3MGR, role: 'manager', permissions: ['run_games'] });
    DB.vp_games = [{ id: 'g-run', venue_id: V3, game_type: 'trivia', status: 'running', started_at: '2026-11-20T09:00:00Z' }, { id: 'g-other', venue_id: V1, status: 'running' }];
    DB.vp_sessions = [{ id: 'sess-run', venue_id: V3, game_id: 'g-run', status: 'running', created_at: '2026-11-20T00:30:00Z' }];
    DB.vp_players = [{ id: 'p1', venue_id: V3, first_name: 'Kim', mobile: '61491579999', opted_in: true }];
    DB.vp_player_consents = [{ id: 'c1', venue_id: V3, player_id: 'p1', host_auth_user_id: HOSTA, consent: true }, { id: 'c2', venue_id: V3, player_id: 'p1', host_auth_user_id: null, consent: true }];
    DB.vp_known_players = [{ id: 'k1', venue_id: V3, mobile: '61491579999' }];
    DB.vp_members = [{ id: 'mm1', venue_id: V3, member_number: '42' }]; DB.vp_member_rosters = [{ id: 'r1', venue_id: V3 }];
  });
  DB.vp_venue_signing_keys = [{ venue_id: V3, kid: 'k1' }];
  var KEEP = ['vp_games', 'vp_sessions', 'vp_players', 'vp_player_consents', 'vp_known_players', 'vp_members', 'vp_member_rosters'];
  var before13 = JSON.stringify(KEEP.map(function (t) { return DB[t]; })), ownBefore = JSON.stringify(DB.vp_venue_staff.filter(function (r) { return r.role !== 'host'; }));
  /* MUST 1 (review-host-leaves-1dec): a game on at the venue. Taking it off deletes the host's staff row and the game
     Worker checks staff on every host call, so the host's console would answer "Not authorised" from the next question.
     venue-end refuses (409 running) with nothing written unless HQ sends running_ok: true. */
  var keys13 = JSON.stringify(DB.vp_venue_signing_keys), staff13 = JSON.stringify(DB.vp_venue_staff), evs13 = DB.vp_host_events.length;
  LOG = [];
  var gon13 = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id, reason: 'left mid-night' }, ADMIN);
  var gonWrites = LOG.filter(function (l) { return l.method !== 'GET' && l.method !== 'HEAD'; }).length;
  check('MUST 1: a game RUNNING at the venue: venue-end answers 409 running with the plain words, and writes NOTHING (the host\'s row, the key, the link and the audit all as before)',
    gon13.status === 409 && gon13.body.running === true && gonWrites === 0 && linkOf(V3).status === 'active' && staff(HOSTA, V3).length === 1
    && JSON.stringify(DB.vp_venue_signing_keys) === keys13 && JSON.stringify(DB.vp_venue_staff) === staff13 && DB.vp_host_events.length === evs13, [gon13.raw, gonWrites]);
  check('...the words: "A game is running at Shell Arms Three (started 10:30 am). Taking the venue off now would freeze the host\'s console there. Wait until it finishes." (Brisbane time, no dash, no price)',
    gon13.body.error === 'A game is running at Shell Arms Three (started 10:30 am). Taking the venue off now would freeze the host\'s console there. Wait until it finishes.', gon13.raw);
  var gonRead = LOG.filter(function (l) { return /\/rest\/v1\/vp_sessions\?/.test(l.url); });
  check('...one limited read of the venue\'s sessions: lobby, running or paused, opened in the last 12 hours',
    gonRead.length === 1 && /venue_id=eq\.[^&]+&status=in\.\(lobby,running,paused\)&created_at=gte\.2026-11-19T14%3A00%3A00\.000Z&/.test(gonRead[0].url) && /limit=1$/.test(gonRead[0].url), gonRead.map(function (l) { return l.url; }));
  var notOn = [];
  for (var no13 = 0, nos = [['paused', '2026-11-20T00:30:00Z', V3, 409], ['lobby', '2026-11-20T00:30:00Z', V3, 409], ['ended', '2026-11-20T00:30:00Z', V3, 200],
      ['running', '2026-11-19T13:59:00Z', V3, 200], ['running', '2026-11-20T00:30:00Z', V1, 200], [null, null, V3, 200]]; no13 < nos.length; no13++) {
    await linkV3(); var nx = nos[no13];
    if (nx[0]) DB.vp_sessions = [{ id: 'sess-x', venue_id: nx[2], status: nx[0], created_at: nx[1] }];
    var nr = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
    notOn.push([String(nx[0]), nx[1], nx[2] === V3 ? 'here' : 'elsewhere', nr.status, linkOf(V3).status, nx[3]]);
  }
  check('MUST 1: paused or lobby also refuse; an ENDED session, one opened over 12 hours ago, one at another venue, or none: taken off as before',
    notOn.every(function (x) { return x[3] === x[5] && x[4] === (x[5] === 200 ? 'ended' : 'active'); }), notOn);
  await linkV3(); DB.vp_sessions = [{ id: 'sess-run', venue_id: V3, status: 'running', created_at: '2026-11-20T00:30:00Z' }]; DOWN.vp_sessions = true; LOG = [];
  var gdown = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
  delete DOWN.vp_sessions;
  check('MUST 1: the check cannot be read: 503, nothing written, the link still on (HQ taps again)',
    gdown.status === 503 && /could not check for a game running/.test(gdown.body.error) && LOG.filter(function (l) { return l.method !== 'GET'; }).length === 0 && linkOf(V3).status === 'active' && staff(HOSTA, V3).length === 1, gdown.raw);
  await linkV3(); DB.vp_sessions = [{ id: 'sess-run', venue_id: V3, status: 'running', created_at: '2026-11-20T00:30:00Z' }];
  var gtrue = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id, running_ok: 'true' }, ADMIN);
  check('...running_ok must be exactly true: "true" as text is still refused', gtrue.status === 409 && linkOf(V3).status === 'active', gtrue.raw);
  /* HQ said yes (running_ok: true): the same venue, with the game on, taken off. */
  await linkV3(function () {
    DB.vp_venue_staff.push({ id: 'o3', venue_id: V3, auth_user_id: V3OWN, role: 'owner', is_account_owner: true }, { id: 'm3', venue_id: V3, auth_user_id: V3MGR, role: 'manager', permissions: ['run_games'] });
    DB.vp_games = [{ id: 'g-run', venue_id: V3, game_type: 'trivia', status: 'running', started_at: '2026-11-20T09:00:00Z' }, { id: 'g-other', venue_id: V1, status: 'running' }];
    DB.vp_sessions = [{ id: 'sess-run', venue_id: V3, game_id: 'g-run', status: 'running', created_at: '2026-11-20T00:30:00Z' }];
    DB.vp_players = [{ id: 'p1', venue_id: V3, first_name: 'Kim', mobile: '61491579999', opted_in: true }];
    DB.vp_player_consents = [{ id: 'c1', venue_id: V3, player_id: 'p1', host_auth_user_id: HOSTA, consent: true }, { id: 'c2', venue_id: V3, player_id: 'p1', host_auth_user_id: null, consent: true }];
    DB.vp_known_players = [{ id: 'k1', venue_id: V3, mobile: '61491579999' }];
    DB.vp_members = [{ id: 'mm1', venue_id: V3, member_number: '42' }]; DB.vp_member_rosters = [{ id: 'r1', venue_id: V3 }];
  });
  DB.vp_venue_signing_keys = [{ venue_id: V3, kid: 'k1' }];
  before13 = JSON.stringify(KEEP.map(function (t) { return DB[t]; })); ownBefore = JSON.stringify(DB.vp_venue_staff.filter(function (r) { return r.role !== 'host'; }));
  LOG = [];
  var run13 = await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id, reason: 'left mid-night', running_ok: true }, ADMIN);
  var writes13 = LOG.filter(function (l) { return l.method !== 'GET' && l.method !== 'HEAD'; }).map(function (l) { return l.method + ' ' + (/\/rest\/v1\/([a-z_]+)/.exec(l.url) || [])[1]; });
  check('MUST 1: with running_ok (HQ said yes) it is taken off; the game rows stay (nothing ends them) but the host\'s console loses access there (their staff row is gone) until the host is linked again',
    run13.status === 200 && staff(HOSTA, V3).length === 0 && linkOf(V3).status === 'ended' && JSON.stringify(DB.vp_games) === JSON.stringify(JSON.parse(before13)[0]) && JSON.stringify(DB.vp_sessions) === JSON.stringify(JSON.parse(before13)[1]), [run13.raw, DB.vp_games, DB.vp_sessions]);
  check('L4: players, consents (the host-ticked one too), known players, members and the members list are untouched (they stay with the venue)',
    JSON.stringify(KEEP.map(function (t) { return DB[t]; })) === before13, KEEP.map(function (t) { return [t, DB[t]]; }));
  check('the venue\'s own owner and manager rows are untouched; only the host\'s own host row went',
    JSON.stringify(DB.vp_venue_staff.filter(function (r) { return r.role !== 'host'; })) === ownBefore && staff(HOSTA, V3).length === 0 && staff(V3OWN, V3).length === 1 && staff(V3MGR, V3).length === 1, DB.vp_venue_staff);
  /* 11 Dec (piece 2): after the end, the carry-on path may add ONE HQ ticket and ONE host trail row (host_venue_carry_on). */
  check('the only writes are the host row delete, the key rotation, the link end and the audit row, then the carry-on ticket and its trail row (none to a game, session, player or member table)',
    JSON.stringify(writes13.slice(0, 4)) === JSON.stringify(['DELETE vp_venue_staff', 'DELETE vp_venue_signing_keys', 'PATCH vp_host_venues', 'POST vp_host_events']) &&
    writes13.slice(4).every(function (w) { return w === 'POST vp_help_tickets' || w === 'POST vp_host_events'; }) && writes13.length <= 6 &&
    DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_carry_on'; }).length === 1, writes13);
  var own13 = await call('/account/my-venues', {}, V3OWN);
  check('...and the owner\'s login still reaches that venue (their console is theirs); not left alone', own13.status === 200 && JSON.stringify(own13.body).indexOf(V3) >= 0 && !/left_alone/.test(run13.raw), [own13.raw, run13.raw]);

  /* L3: still on this month's bill. December billed ahead (recorded 20 Nov), V3 taken off on 10 Dec. */
  function decBill(venues, status, ps, pe, host) {
    DB.vp_host_bills.push({ id: U(900 + DB.vp_host_bills.length), host_id: host || HA, period_start: ps || '2026-12-01', period_end: pe || '2027-01-01', teams: 18, rate_cents: 250,
      amount_cents: 4500, method: 'manual', status: status || 'recorded', reference: 'INV-9', venues: venues, created_at: '2026-11-20T02:00:00Z' });
  }
  var LINE_V1 = { kind: 'month', venue_id: V1, name: 'Shell Tavern One', team_count: 12, amount_cents: 3000 };
  var LINE_V3 = { kind: 'month', venue_id: V3, name: 'Shell Arms Three', team_count: 6, amount_cents: 1500 };
  async function meOn(day, setup) {
    await linkV3(); decBill([LINE_V1, LINE_V3]);
    onDay('2026-12-10');
    await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id, reason: 'moved on' }, ADMIN);
    linkOf(V3).ended_at = '2026-12-09T15:00:00Z';   // a fixed time (the Worker stamps the real clock): 1am 10 Dec in Brisbane, still 9 Dec in UTC
    if (setup) setup();
    onDay(day); LOG = [];
    return call('/host-plan/me', {}, HOSTA);
  }
  var m13 = await meOn('2026-12-10');
  var lb = m13.body.left_on_bill || [];
  check('L3: a venue taken off on 10 Dec (Brisbane; 9 Dec UTC) that is on December\'s bill: the host\'s page lists it, with the bill line\'s name and the Brisbane day',
    m13.status === 200 && lb.length === 1 && lb[0].venue_id === V3 && lb[0].name === 'Shell Arms Three' && lb[0].ended_on === '2026-12-10' && lb[0].period_start === '2026-12-01' && lb[0].period_end === '2027-01-01', m13.raw);
  check('...it carries no amount, no team count and no price (only what the bill row says, no money)',
    lb.length === 1 && Object.keys(lb[0]).sort().join(',') === 'ended_on,name,period_end,period_start,venue_id' && !/\$|amount|cents|team/.test(JSON.stringify(lb)), lb);
  check('...the venues list and the team total are exactly the active links, as before (V1, 12 teams)',
    m13.body.venues.length === 1 && m13.body.venues[0].venue_id === V1 && m13.body.total_teams === 12, m13.body.venues);
  var lbReads = LOG.filter(function (l) { return /vp_host_bills\?[^ ]*period_start=lte\.|status=eq\.ended/.test(l.url); });
  check('...two reads for it, both limited, the bill by host and today\'s day', lbReads.length === 2 && lbReads.every(function (l) { return /limit=\d+/.test(l.url) && /host_id=eq\./.test(l.url); }) && /period_start=lte\.2026-12-10&period_end=gt\.2026-12-10/.test(lbReads[0].url), lbReads.map(function (l) { return l.url; }));
  var m13b = await meOn('2026-12-31');
  var m13c = await meOn('2027-01-01');
  check('L3: still listed on 31 Dec (Brisbane); gone on 1 Jan when no January bill carries it', (m13b.body.left_on_bill || []).length === 1 && (m13c.body.left_on_bill || []).length === 0, [m13b.body.left_on_bill, m13c.body.left_on_bill]);
  var m13d = await meOn('2027-01-05', function () { decBill([LINE_V1, LINE_V3], 'recorded', '2027-01-01', '2027-02-01'); });
  check('L3: January recorded ahead with the venue on it (before it was taken off): listed in January too, with the day it was taken off',
    (m13d.body.left_on_bill || []).length === 1 && m13d.body.left_on_bill[0].ended_on === '2026-12-10' && m13d.body.left_on_bill[0].period_start === '2027-01-01', m13d.body.left_on_bill);
  var nolist = {};
  nolist.voided = (await meOn('2026-12-10', function () { DB.vp_host_bills[0].status = 'void'; })).body.left_on_bill;
  nolist.notOnBill = (await meOn('2026-12-10', function () { DB.vp_host_bills[0].venues = [LINE_V1]; })).body.left_on_bill;
  nolist.partOnly = (await meOn('2026-12-10', function () { DB.vp_host_bills[0].venues = [LINE_V1, { kind: 'part_month', venue_id: V3, name: 'Shell Arms Three', team_count: 6, amount_cents: 500 }]; })).body.left_on_bill;
  nolist.relinked = (await meOn('2026-12-10', function () { DB.vp_host_venues.push({ id: U(304), host_id: HA, venue_id: V3, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-12-10T05:00:00Z' }); })).body.left_on_bill;
  nolist.otherHost = (await meOn('2026-12-10', function () { DB.vp_host_bills[0].host_id = HB; })).body.left_on_bill;
  nolist.otherHostsLink = (await meOn('2026-12-10', function () { linkOf(V3).host_id = HB; })).body.left_on_bill;
  nolist.neverEnded = await (async function () { await linkV3(); decBill([LINE_V1, LINE_V3]); onDay('2026-12-10'); return (await call('/host-plan/me', {}, HOSTA)).body.left_on_bill; })();
  check('L3: not listed when the bill is void, the venue is not on its month lines (or only a catch-up line), the venue is linked again, the bill or the ended link is another host\'s, or it was never taken off',
    Object.keys(nolist).every(function (k) { return Array.isArray(nolist[k]) && nolist[k].length === 0; }), nolist);
  var lbFail = [];
  for (var fi = 0, fpat = ['period_start=lte.', 'status=eq.ended']; fi < fpat.length; fi++) {
    await linkV3(); decBill([LINE_V1, LINE_V3]); onDay('2026-12-10');
    await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
    var pat13 = fpat[fi], realF2 = globalThis.fetch;
    globalThis.fetch = function (u, o) { if (String(u).indexOf(pat13) >= 0) return RS(503, 'down'); return realF2(u, o); };
    var mf = await call('/host-plan/me', {}, HOSTA);
    globalThis.fetch = realF2;
    lbFail.push([pat13, mf.status, mf.body.left_on_bill, (mf.body.venues || []).length]);
  }
  check('L3: either read failing: the page still loads (200), with no left list and its venues as before', lbFail.every(function (x) { return x[1] === 200 && Array.isArray(x[2]) && x[2].length === 0 && x[3] === 1; }), lbFail);
  await linkV3(); decBill([LINE_V1, LINE_V3]); onDay('2026-12-10');
  await call('/admin/host-plan/venue-end', { link_id: linkOf(V3).id }, ADMIN);
  var jan13 = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('keep the billed month, stop the next: December keeps its line, January\'s bill has no line for the venue taken off',
    jan13.status === 200 && (jan13.body.venues || []).length === 1 && jan13.body.venues[0].venue_id === V1 && !(jan13.body.part_month || []).some(function (x) { return x.venue_id === V3; }) && DB.vp_host_bills[0].venues.length === 2, jan13.raw);

  /* L3 on the host page (the page's own code, cut from host-plan.html). */
  var HPG13 = readFile('venueplay/app/host-plan.html');
  var LW = /\n  var LEFT_WORDS = "([^"\n]+)";\n/.exec(HPG13);
  check('the host page\'s words are one constant: "Taken off on {date}. It stays on this month\'s bill." (no price, no dash, no phone)',
    !!LW && LW[1] === 'Taken off on {date}. It stays on this month\'s bill.' && !/\$|\d|—|–/.test(LW[1]), LW && LW[1]);
  var dwSrc = /\n  var MONTHS = (\[[^\n]+\]);\n  function dayWords\(d\)\{([^\n]+)\}\n/.exec(HPG13);
  var dayW = dwSrc ? new Function('d', 'var MONTHS = ' + dwSrc[1] + ';' + dwSrc[2]) : null;
  check('...the day is written out ("10 December 2026", "1 January 2027"), junk gives nothing', !!dayW && dayW('2026-12-10') === '10 December 2026' && dayW('2027-01-01') === '1 January 2027' && dayW('<b>') === '' && dayW(null) === '', dwSrc && dwSrc[0]);
  check('...each listed venue is drawn as its own card from left_on_bill, as text (el/textContent, never innerHTML)',
    /\(Array\.isArray\(j\.left_on_bill\) \? j\.left_on_bill : \[\]\)\.forEach\(function\(v\)\{ body\.appendChild\(leftCard\(v\)\); \}\);/.test(HPG13) && /function leftCard\(v\)\{\n    var c = el\("div", "card"\);/.test(HPG13) && !/innerHTML/.test(HPG13));

  /* L1 and L2 in HQ > Hosts, through the real Worker. */
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  var ASK13 = [], SAY13 = true, OPTS13 = [];
  globalThis.vpAsk = function (m, o) { ASK13.push(m); OPTS13.push(o); return Promise.resolve(SAY13); };
  CUR = ADMIN;
  await linkV3(); await VPHostsHQ.load();
  var ta = await T.act(HA, T.ACT.end(linkOf(V3).id, 'HQ'));
  check('HQ Take off the plan at a venue left alone: the one line, red, naming the venue',
    ta.left_alone === true && T.S.msg[HA].text === 'Done. Shell Arms Three has no host and no venueplay account now. Offer it its own account, or close it. We hold no email for Shell Arms Three, so nothing was sent: call them. No ticket was made: note it by hand.' && T.S.msg[HA].bad === true, T.S.msg[HA]);
  await linkV3(function () { DB.vp_venue_staff.push({ id: 'o3', venue_id: V3, auth_user_id: V3OWN, role: 'owner' }); }); await VPHostsHQ.load();
  await T.act(HA, T.ACT.end(linkOf(V3).id, 'HQ'));
  /* 11 Dec (piece 2): plus how the pub was told (carry_on). This rig has no crypto, so the HQ ticket is not made and HQ is told to note it by hand (red). */
  check('...a venue with its own people: "Done." plus how the pub was told (red: no email, no ticket in this rig)', T.S.msg[HA].text === 'Done. We hold no email for Shell Arms Three, so nothing was sent: call them. No ticket was made: note it by hand.' && T.S.msg[HA].bad === true, T.S.msg[HA]);
  /* MUST 1 in HQ: Take off the plan with a game on. The 409 words show red, then HQ is asked with them and a
     "Take off anyway" button. Wait leaves it on; Take off anyway sends it again with running_ok. */
  var GAME13 = function () { DB.vp_sessions = [{ id: 'sess-run', venue_id: V3, status: 'running', created_at: '2026-11-20T00:30:00Z' }]; };
  var RUNW = 'A game is running at Shell Arms Three (started 10:30 am). Taking the venue off now would freeze the host\'s console there. Wait until it finishes.';
  await linkV3(GAME13); await VPHostsHQ.load(); SAY13 = false; ASK13 = []; OPTS13 = []; LOG = [];
  var hq409 = await T.endVenue(HA, linkOf(V3).id, 'HQ');
  var ends409 = LOG.filter(function (l) { return /venue-end|vp_host_venues\?id=eq/.test(l.url) && l.method === 'PATCH'; }).length;
  check('HQ End with a game on: the Worker\'s words show red on the host, HQ is asked with them ("Take it off anyway?", buttons Take off anyway / Wait); Wait leaves it on',
    hq409._status === 409 && T.S.msg[HA].text === RUNW && T.S.msg[HA].bad === true && ASK13.length === 1 && ASK13[0] === RUNW + ' Take it off anyway?'
    && OPTS13[0] && OPTS13[0].yes === 'Take off anyway' && OPTS13[0].no === 'Wait' && ends409 === 0 && linkOf(V3).status === 'active', [hq409, T.S.msg[HA], ASK13, OPTS13]);
  SAY13 = true; ASK13 = [];
  var hqOk = await T.endVenue(HA, linkOf(V3).id, 'HQ');
  check('...Take off anyway: sent again with running_ok, taken off, the host\'s access there gone, "Done." plus the left-alone line',
    hqOk.ok === true && linkOf(V3).status === 'ended' && staff(HOSTA, V3).length === 0 && /^Done\. Shell Arms Three has no host/.test(T.S.msg[HA].text) && T.ACT.end('x', 'HQ')[1].running_ok === undefined
    && T.withRunningOk(T.ACT.end('x', 'HQ'))[1].running_ok === true, [hqOk, T.S.msg[HA]]);
  /* The End button itself goes through endVenue. */
  var VPH13 = readFile('venueplay/app/vp-hosts-hq.js');
  check('...the End button goes through endVenue (so it asks), and Close host never sends running_ok',
    /return endVenue\(hostId, link, "HQ"\);/.test(VPH13) && (VPH13.slice(VPH13.indexOf('function closeHost('), VPH13.indexOf('function endVenue(')).match(/withRunningOk|running_ok: true/g) || []).length === 0);
  await linkV3(); await VPHostsHQ.load();
  var hh13 = T.hostHtml(T.S.data.hosts.filter(function (x) { return x.id === HA; })[0], 'advance');
  check('L2: each host has a Close host button (escaped name), beside the status picker',
    hh13.indexOf('<button class="btn ghost" data-vph-act="close" data-host="' + HA + '" data-name="Quiz Co A">Close host</button>') > 0 && hh13.indexOf('data-vph-act="close"') < hh13.indexOf('aria-label="Status"'), hh13.slice(0, 900));
  SAY13 = false; ASK13 = []; LOG = [];
  await T.closeHost(HA, 'Quiz Co A');
  check('L2: Close host asks first on the page (vpAsk), and No sends nothing',
    ASK13.length === 1 && ASK13[0] === 'Close Quiz Co A? Their 2 venues are taken off the plan and their access there goes. Hand billing goes off. Bills already recorded stay. Nothing is charged. Each pub is told it can carry on with venueplay itself, and HQ gets a ticket for each.'
    && LOG.filter(function (l) { return l.method !== 'GET'; }).length === 0 && DB.vp_host_accounts[0].status === 'active', ASK13);
  SAY13 = true;
  await T.closeHost(HA, 'Quiz Co A');
  check('L2: Yes ends every venue of the host, then closes the host (hand billing off), audited per venue and once for the host',
    DB.vp_host_venues.filter(function (l) { return l.host_id === HA; }).every(function (l) { return l.status === 'ended'; }) && DB.vp_host_accounts[0].status === 'ended' && DB.vp_host_accounts[0].plan_on === false
    && ev('host_venue_ended').length === 2 && ev('host_saved').length === 1 && staff(HOSTA, V3).length === 0 && DB.vp_host_venues[1].status === 'active', [DB.vp_host_venues, DB.vp_host_accounts[0]]);
  check('...the tab\'s note says it is closed and names each venue left alone, in order (red); the closed host leaves the list',
    T.S.note && T.S.note.text === 'Quiz Co A is closed. Shell Tavern One has no host and no venueplay account now. Offer it its own account, or close it. Shell Arms Three has no host and no venueplay account now. Offer it its own account, or close it. We hold no email for Shell Tavern One, so nothing was sent: call them. No ticket was made: note it by hand. We hold no email for Shell Arms Three, so nothing was sent: call them. No ticket was made: note it by hand.' && T.S.note.bad === true
    && ELS.vphBody.innerHTML.indexOf('data-vph-note') >= 0 && ELS.vphBody.innerHTML.indexOf('data-vph-host="' + HA + '"') < 0, [T.S.note, ELS.vphBody.innerHTML.slice(0, 400)]);
  /* Half way: the second venue's access cannot be removed. Then a second tap finishes. */
  await linkV3(); await VPHostsHQ.load();
  FAIL['vp_venue_staff:DELETE'] = 1;
  await T.closeHost(HA, 'Quiz Co A');
  var half = { v1: DB.vp_host_venues[0].status, v3: linkOf(V3).status, host: DB.vp_host_accounts[0].status, msg: T.S.msg[HA] };
  check('L2: a step that fails stops it there: the first venue is off, the second still on, the host NOT closed, the words say tap again and name the venue already left alone (red)',
    half.v1 === 'ended' && half.v3 === 'active' && half.host === 'active' && half.msg.bad === true && /^Quiz Co A: stopped at Shell Arms Three\. Nothing was changed: [^]*Nothing after that was changed\. Tap Close host again to finish\. Shell Tavern One has no host and no venueplay account now\. Offer it its own account, or close it\.$/.test(half.msg.text), half);
  await T.closeHost(HA, 'Quiz Co A');
  check('...a second tap finishes (the list read fresh, so the venue already off is not sent again): the rest ends, the host closes, nothing ended twice',
    linkOf(V3).status === 'ended' && DB.vp_host_accounts[0].status === 'ended' && ev('host_venue_ended').length === 2 && ev('host_saved').length === 1, [linkOf(V3), DB.vp_host_accounts[0], ev('host_venue_ended').length]);
  /* Review S1: a venue linked since the page loaded. Close host reads the list fresh first, so it is taken off too and the
     host closes (it used to refuse for ever, the same stale list on every tap, until Refresh). */
  await linkV3(); await VPHostsHQ.load();
  DB.vp_host_venues.push({ id: U(305), host_id: HA, venue_id: V2, games: ['trivia'], nights: [], team_count: 3, pending_team_count: null, status: 'active', started_at: '2026-11-20T00:00:00Z' });
  ASK13 = [];
  await T.closeHost(HA, 'Quiz Co A');
  check('S1: a venue linked since the page loaded: Close host reads the list fresh, asks with all 3, takes all 3 off and closes the host',
    /Their 3 venues are/.test(ASK13[0] || '') && DB.vp_host_venues.filter(function (l) { return l.host_id === HA; }).every(function (l) { return l.status === 'ended'; }) && DB.vp_host_accounts[0].status === 'ended', [ASK13, DB.vp_host_venues]);
  /* ...and one linked DURING the close (after the fresh read): the Worker refuses the host close; the words say so, red,
     and the list is read again so the table shows what is really left. */
  await linkV3(); await VPHostsHQ.load();
  var raceF = globalThis.fetch, raced = false;
  globalThis.fetch = function (u, o) {
    if (!raced && /\/admin\/host-plan\/venue-end$/.test(String(u))) { raced = true; DB.vp_host_venues.push({ id: U(306), host_id: HA, venue_id: V2, games: ['trivia'], nights: [], team_count: 3, pending_team_count: null, status: 'active', started_at: '2026-11-20T00:00:00Z' }); }
    return raceF(u, o);
  };
  await T.closeHost(HA, 'Quiz Co A');
  globalThis.fetch = raceF;
  var raceRows = (T.S.data.hosts.filter(function (x) { return x.id === HA; })[0] || { venues: [] }).venues.map(function (v) { return v.venue_id; });
  check('L2: a venue linked during the close: the Worker refuses to close the host, the words say so (the host stays, red), and the table is read again (only that venue left)',
    DB.vp_host_accounts[0].status === 'active' && T.S.msg[HA].bad === true && /stopped before the host was closed\. End the host's venues first\./.test(T.S.msg[HA].text)
    && JSON.stringify(raceRows) === JSON.stringify([V2]), [T.S.msg[HA], raceRows]);
  /* A venue taken off by someone else (another HQ tab) after the fresh read: its 404 counts as done, the close finishes. */
  await linkV3(); await VPHostsHQ.load();
  var otherF = globalThis.fetch, othered = false;
  globalThis.fetch = function (u, o) {
    if (!othered && /\/admin\/host-plan\/venue-end$/.test(String(u))) { othered = true; DB.vp_host_venues[0].status = 'ended'; }
    return otherF(u, o);
  };
  await T.closeHost(HA, 'Quiz Co A');
  globalThis.fetch = otherF;
  check('L2: a venue taken off by someone else during the close (its end answers 404): counted as done, the rest ends, the host closes',
    othered && DB.vp_host_accounts[0].status === 'ended' && linkOf(V3).status === 'ended' && ev('host_venue_ended').length === 1 && ev('host_saved').length === 1, [DB.vp_host_accounts[0], ev('host_venue_ended').length]);
  /* Review S1: a stop half way reloads, so the venue already taken off leaves the table. MUST 1: a game on at a venue
     stops Close host THERE and says which; it never takes it off anyway. */
  await linkV3(GAME13); await VPHostsHQ.load(); ASK13 = [];
  var hqF = globalThis.fetch, HQB = [];
  globalThis.fetch = function (u, o) { if (String(u).indexOf('https://hq.example/') === 0) HQB.push(String(u) + ' ' + ((o && o.body) || '')); return hqF(u, o); };
  await T.closeHost(HA, 'Quiz Co A');
  globalThis.fetch = hqF;
  var gRows = (T.S.data.hosts.filter(function (x) { return x.id === HA; })[0] || { venues: [] }).venues.map(function (v) { return v.venue_id; });
  check('MUST 1: Close host with a game on at the 2nd venue: the 1st is off, it stops at the 2nd and says which and why, the host stays, red, never sent with running_ok',
    DB.vp_host_venues[0].status === 'ended' && linkOf(V3).status === 'active' && DB.vp_host_accounts[0].status === 'active' && T.S.msg[HA].bad === true
    && T.S.msg[HA].text.indexOf('Quiz Co A: stopped at Shell Arms Three. ' + RUNW + ' Nothing after that was changed. Tap Close host again when that game has finished.') === 0
    && HQB.filter(function (b) { return /venue-end/.test(b); }).length === 2 && HQB.filter(function (b) { return /running_ok/.test(b); }).length === 0, [T.S.msg[HA], HQB]);
  check('S1: ...and the list is read again after the stop: the venue already taken off has left the table, the one with the game is still there',
    JSON.stringify(gRows) === JSON.stringify([V3]), gRows);
  /* NICE: two quick taps run ONE close (one ask, one host close); the button shows disabled while it runs. */
  await linkV3(); await VPHostsHQ.load(); ASK13 = [];
  var tapA = T.closeHost(HA, 'Quiz Co A'), busyHtml = T.hostHtml(T.S.data.hosts.filter(function (x) { return x.id === HA; })[0], 'advance'), tapB = T.closeHost(HA, 'Quiz Co A');
  await tapA; await tapB;
  check('NICE: a second tap while Close host runs does nothing (one ask, one host close); the button is disabled while it runs and back after',
    ASK13.length === 1 && ev('host_saved').length === 1 && /data-name="Quiz Co A" disabled>Close host<\/button>/.test(busyHtml) && !T.S.closing[HA], [ASK13.length, ev('host_saved').length, busyHtml.slice(0, 600)]);
  world(); await VPHostsHQ.load();
  await T.closeHost(HB, 'Quiz Co B');
  check('L2: a host with one venue: "Their 1 venue is"; a shell venue with nobody after: named',
    ASK13[ASK13.length - 1].indexOf('Close Quiz Co B? Their 1 venue is taken off the plan') === 0 && DB.vp_host_accounts[1].status === 'ended' && /Shell Hotel Two has no host/.test(T.S.note.text), [ASK13[ASK13.length - 1], T.S.note]);
  check('L2: the Close host words: no em dash, no price, lowercase venueplay in the left-alone line',
    !/—|\$/.test(T.closeAsk('X', 2) + T.leftAloneWords('Y')) && /venueplay account/.test(T.leftAloneWords('Y')) && !/VenuePlay/.test(T.leftAloneWords('Y')));
  delete globalThis.vpAsk;
  globalThis.fetch = underFetch;
  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
