/* HQ ACCOUNT MANAGER AND THE TEAM LIST (Dean, 2 Dec 2026; INBOX 1016-1019; migration 248). Runs the REAL billing Worker
   (tools/rig-billing-worker.js) through its REAL router and the REAL HQ file: the team list (HQ logins live + sending names
   with no login), owner-only sending names that can never sign in, the one-tap choice with who and when, a person who
   leaves the team, and the choice on the Prospects list, the quiet list, the venue Details and the Mac's autopilot route.
   Run from the repo root:  jsc tools/test-account-manager.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

/* jsc has no URL or Response; the router needs a pathname and keeps the response's headers. */
URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
MIG175 = false;   // the database before migration 175 (NOT RUN): every send mints its own link, as live today. The one-link world: test-signin-in-thread.js section 7.
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
if (typeof atob === 'undefined') { atob = function (s) { s = s.replace(/=+$/, ''); var o = '', bits = 0, acc = 0; for (var i = 0; i < s.length; i++) { var v = B64.indexOf(s[i]); if (v < 0) throw new Error('bad base64'); acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((acc >> bits) & 255); } } return o; }; }
function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 3) { var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0; var nn = (a << 16) | (b << 8) | c;
  s += B64[(nn >> 18) & 63] + B64[(nn >> 12) & 63] + (i + 1 < bytes.length ? B64[(nn >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[nn & 63] : '='); } return s; }
var PNG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 7, 128, 0, 0, 4, 56, 8, 2, 0, 0, 0, 1, 2, 3];
function slide(salt) { var b = PNG.slice(); b.push(salt); return 'data:image/png;base64,' + b64(b); }

var AUTH = [], CANCELS = [], RESEND_IDS = 0, SCREEN_ACTORS = [], STORE = [], SMS = [], SMS_STATUS = 200;
var MISSING_T = {};   // MISSING_T[table] = true: that table is not in the database (migration not run): PostgREST answers 404 PGRST205
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  var mt = /\/rest\/v1\/([a-zA-Z_]+)/.exec(u); if (mt && MISSING_T[mt[1]]) return RS(404, { code: 'PGRST205', message: 'Could not find the table public.' + mt[1] + ' in the schema cache' });
  if (u.indexOf('rest.clicksend.com/v3/sms/send') !== -1) { SMS.push({ auth: (opts.headers || {}).Authorization, body: JSON.parse(opts.body) });
    return RS(SMS_STATUS, { data: { messages: [{ status: SMS_STATUS === 200 ? 'SUCCESS' : 'FAILED', message_id: 'cs_' + SMS.length }] } }); }
  if (/api\.resend\.com\/emails\/[^/]+\/cancel$/.test(u)) { CANCELS.push(u.split('/emails/')[1].split('/')[0]); return RS(200, { object: 'email', id: 'x' }); }
  if (u.indexOf('api.resend.com/emails') !== -1 && method === 'POST') { sent.push(JSON.parse(opts.body)); RESEND_IDS++; return RS(200, { id: 're_' + RESEND_IDS }); }
  if (u.indexOf('/storage/v1/') !== -1) { if (method === 'POST' && u.indexOf('/object/venue-ads/') !== -1) STORE.push(u); return RS(200, {}); }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  if (/\/rest\/v1\/vp_venue_screen(\?|$)/.test(u) && method === 'POST') { var hh = (opts && opts.headers) || {}; SCREEN_ACTORS.push(JSON.parse(hh['X-VP-Actor'] || '{}')); }
  return rigFetch(url, opts);
};
function U(nn) { return '53000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9), ACCTS = U(8), STAFF = U(7);
var KEY = 'k3y-' + 'abcdefghijklmnopqrstuvwxyz0123456789';
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; CANCELS = []; RESEND_IDS = 0; SCREEN_ACTORS = []; STORE = [];
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  ENV.PROSPECT_AUTOPILOT_KEY = KEY;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFF, label: 'Helper', role: 'staff' }];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_screen = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = [];
}
function req(path, body, headers, method) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: method || 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, headers, method) {
  var res = await _d.fetch(req(path, body, headers, method), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, headers: res.headers || {} };
}
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
var AS = function (who) { return { Authorization: 'Bearer ' + who }; };
var AP = { 'X-Autopilot-Key': KEY };
var BASE = { name: 'Test Charlie Prospect Hotel', first_name: 'Sam', email: 'sam@testcharlie.example', postcode: '2065', entity_type: 'for_profit' };
var NTH = 0;   // every setup a new email: one that already signs in is refused, rightly
function with_(o) { var b = {}; for (var k in BASE) b[k] = BASE[k]; if (NTH++) b.email = 'sam' + NTH + '@testcharlie.example'; for (var k2 in (o || {})) b[k2] = o[k2]; return b; }
function row(name) { var v = DB.vp_venues.filter(function (x) { return x.name === name; })[0]; return v && DB.vp_prospects.filter(function (p) { return p.venue_id === v.id; })[0]; }
var DAY = 86400000;
function age(name, ms) { var r = row(name); r.created_at = new Date(Date.now() - ms).toISOString(); }
async function list(who) { return call('/admin/prospects', {}, AS(who || ADMIN)); }
function find(res, name) { return ((res.body && res.body.prospects) || []).filter(function (p) { return p.name === name; })[0]; }
async function setUp(o, viaAutopilot) { return viaAutopilot ? call('/autopilot/prospect', with_(o), AP) : call('/admin/prospect', with_(o), AS(ADMIN)); }
var SENT_AUTH_POSTS = 0;
var _amFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  if (String(url).indexOf('/auth/v1/admin/users') !== -1 && ((opts && opts.method) || 'GET') === 'POST') SENT_AUTH_POSTS++;
  return _amFetch(url, opts);
};
function amWorld() { world(); DB.vp_hq_team_names = []; DB.vp_account_managers = []; DB.vp_onboarding_stops = []; SENT_AUTH_POSTS = 0; }
var VENUE_LOGIN = U(600);
async function am(who, q) { return call('/admin/account-managers' + (q || ''), undefined, AS(who || ADMIN), 'GET'); }
async function setAm(who, venueId, managerId) { return call('/admin/account-manager', { venue_id: venueId, manager_id: managerId }, AS(who || ADMIN)); }
async function addName(who, name, boxes) { return call('/admin/team-name', { display_name: name, mailboxes: boxes }, AS(who || ADMIN)); }
function teamIds(r) { return ((r.body && r.body.team) || []).map(function (m) { return m.kind + ':' + m.display_name; }); }
var HQ_JS = readFile('venueplay/app/vp-account-manager-hq.js');
var HQ_HTML = readFile('venueplay/app/hq.html');
var PR_JS = readFile('venueplay/app/vp-prospects-hq.js');
var SQL248 = readFile('venueplay-backend/supabase/venueplay-248-account-managers.sql');

(async function () {
  section('1. Before migration 248: the HQ logins are listed, nothing can be written, nothing breaks');
  amWorld();
  MISSING_T.vp_hq_team_names = true; MISSING_T.vp_account_managers = true;
  var r = await am();
  check('the list answers with the three HQ logins and says the sending names are not ready (needs 248)',
    r.status === 200 && JSON.stringify(teamIds(r)) === JSON.stringify(['admin:Accounts', 'admin:Dean', 'admin:Helper']) && r.body.senders_ready === false && r.body.need_migration === 248, r.body);
  DB.vp_venues.push({ id: U(500), name: 'Before Hotel' });
  r = await setAm(ADMIN, U(500), ADMIN);
  check('setting an account manager before 248: 503 "Run migration 248 first. Nothing was changed."', r.status === 503 && r.body.error === 'Run migration 248 first. Nothing was changed.', r.body);
  r = await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au');
  check('adding a sending name before 248: the same 503, and no row', r.status === 503 && /Run migration 248 first/.test(r.body.error) && DB.vp_hq_team_names.length === 0, r.body);
  /* 5 Dec 2026: with BOTH tables missing, the later read of vp_account_managers also answers "Run migration 248 first", so the
     route's own senders_ready guard could be deleted and every check above stayed green (prove row BLIND under the real judge).
     A half-run 248 (the names table missing, vp_account_managers there) is the case only that guard stops. */
  MISSING_T = { vp_hq_team_names: true };
  r = await setAm(ADMIN, U(500), ADMIN);
  check('a half-run 248 (vp_hq_team_names missing, vp_account_managers there): still the 503 "Run migration 248 first", nothing written',
    r.status === 503 && r.body.error === 'Run migration 248 first. Nothing was changed.' && DB.vp_account_managers.length === 0, [r.status, r.body, DB.vp_account_managers]);
  MISSING_T = {};

  section('1b. A blip is not a missing migration: a failed read says "try again", never "Run migration 248 first"');
  amWorld();
  DB.vp_venues.push({ id: U(501), name: 'Blip Hotel' });
  var blipOk = true, blipSaw = [];
  FAIL['vp_hq_team_names:GET'] = 50;
  r = await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au'); blipSaw.push([r.status, r.body.error]);
  blipOk = blipOk && r.status === 503 && /try again/i.test(r.body.error) && !/migration/i.test(r.body.error) && DB.vp_hq_team_names.length === 0;
  r = await setAm(ADMIN, U(501), ADMIN); blipSaw.push([r.status, r.body.error]);
  blipOk = blipOk && r.status === 503 && /try again/i.test(r.body.error) && !/migration/i.test(r.body.error);
  r = await am(); blipSaw.push([r.status, r.body.error]);
  blipOk = blipOk && r.status === 503 && !/migration/i.test(r.body.error || '');
  FAIL = {}; FAIL['vp_account_managers:GET'] = 50;
  r = await setAm(ADMIN, U(501), ADMIN); blipSaw.push([r.status, r.body.error]);
  blipOk = blipOk && r.status === 503 && /try again/i.test(r.body.error) && !/migration/i.test(r.body.error);
  r = await call('/autopilot/account-managers', undefined, AP, 'GET'); blipSaw.push([r.status, r.body.error]);
  blipOk = blipOk && r.status === 503 && !r.body.venues;
  FAIL = {};
  check('a failed read of the sending names or the choices (not a missing table): 503 "try again", no migration message, nothing written, the Mac route sends no empty file', blipOk, blipSaw);

  section('2. The team list is the HQ logins LIVE plus the sending names');
  amWorld();
  r = await addName(ADMIN, 'Harry Finch', ['harry@venueplayhq.com.au', 'HARRY@venueplaygames.com.au']);
  var harry = r.body.id;
  check('an Owner adds Harry Finch with two mailboxes (lower-cased); a sending name row, kind sender, active',
    r.status === 200 && DB.vp_hq_team_names.length === 1 && DB.vp_hq_team_names[0].kind === 'sender' && DB.vp_hq_team_names[0].active === true &&
    JSON.stringify(DB.vp_hq_team_names[0].mailboxes) === JSON.stringify(['harry@venueplayhq.com.au', 'harry@venueplaygames.com.au']), [r.body, DB.vp_hq_team_names]);
  check('NO LOGIN WAS MADE: no Auth user created, no vp_platform_admins row, no venue staff row', SENT_AUTH_POSTS === 0 && AUTH.length === 0 &&
    DB.vp_platform_admins.length === 3 && DB.vp_venue_staff.length === 0, [SENT_AUTH_POSTS, AUTH.length, DB.vp_platform_admins.length]);
  check('the audit says who added it', DB.vp_admin_audit.some(function (a) { return a.action === 'team_name_added' && a.actor_label === 'Dean' && a.detail.name === 'Harry Finch'; }), DB.vp_admin_audit);
  r = await addName(ACCTS, 'Kayla Prentice', 'kayla@venueplaylive.com.au');
  var r2 = await addName(STAFF, 'Kayla Prentice', 'kayla@venueplaylive.com.au');
  var r3 = await addName(VENUE_LOGIN, 'Kayla Prentice', 'kayla@venueplaylive.com.au');
  check('only an Owner adds a sending name: accounts 403, staff 403, a venue login 403, nothing added',
    r.status === 403 && r2.status === 403 && r3.status === 403 && DB.vp_hq_team_names.length === 1, [r.status, r2.status, r3.status]);
  r = await addName(ADMIN, 'harry finch', 'x@y.com'); r2 = await addName(ADMIN, 'Dean', '');
  check('a name already on the team (any case) is refused 409, a sender or an HQ login', r.status === 409 && r2.status === 409 && /HQ login/.test(r2.body.error) && DB.vp_hq_team_names.length === 1, [r.body, r2.body]);
  r = await addName(ADMIN, 'Sarah James', 'not an email'); r2 = await addName(ADMIN, 'Sarah — James', ''); r3 = await addName(ADMIN, '', 'sarah@x.com');
  var r4 = await addName(ADMIN, '<b>Sarah</b>', '');
  check('a bad mailbox, a long dash, no name and a < in the name are each refused 400, nothing added',
    r.status === 400 && r2.status === 400 && r3.status === 400 && r4.status === 400 && DB.vp_hq_team_names.length === 1, [r.body, r2.body, r3.body, r4.body]);
  await addName(ADMIN, 'Kayla Prentice', 'kayla@venueplaylive.com.au, kayla@venueplay.online');
  await addName(ADMIN, 'Sarah James', 'sarah@venueplayhq.com');
  r = await am(ACCTS);
  check('the list: HQ logins first, then the sending names, each with login true/false', r.status === 200 &&
    JSON.stringify(teamIds(r)) === JSON.stringify(['admin:Accounts', 'admin:Dean', 'admin:Helper', 'sender:Harry Finch', 'sender:Kayla Prentice', 'sender:Sarah James']) &&
    r.body.team.every(function (m) { return m.login === (m.kind === 'admin'); }) && r.body.senders_ready === true, r.body);
  DB.vp_platform_admins.push({ auth_user_id: U(10), label: 'New Person', role: 'staff' });
  DB.vp_platform_admins.filter(function (a) { return a.auth_user_id === STAFF; })[0].label = 'Helper Renamed';
  r = await am();
  check('a NEW HQ login is in the list at once and a renamed one shows its new name (read live, never a copy)',
    teamIds(r).indexOf('admin:New Person') !== -1 && teamIds(r).indexOf('admin:Helper Renamed') !== -1 && teamIds(r).indexOf('admin:Helper') === -1, teamIds(r));
  r = await am(STAFF); r2 = await am(VENUE_LOGIN); r3 = await call('/admin/account-managers', undefined, {}, 'GET');
  check('the list is owner and accounts only: staff 403, a venue login 403, nobody 401', r.status === 403 && r2.status === 403 && r3.status === 401, [r.status, r2.status, r3.status]);

  section('3. A sending name can never sign in');
  r = await am(harry); r2 = await call('/admin/prospects', {}, AS(harry)); r3 = await setAm(harry, U(500), harry);
  r4 = await addName(harry, 'Another', '');
  check('a token carrying a sending name\'s id is refused everywhere HQ checks: 403 "not a Gflam admin" on the list, prospects, set and add',
    [r, r2, r3, r4].every(function (x) { return x.status === 403 && /not a Gflam admin/.test(x.body.error); }), [r.body, r2.body, r3.body, r4.body]);
  check('migration 248 gives a sending name no way to sign in: no auth_user_id, email, mobile, phone, password or role column, and kind can only be sender',
    !/^\s+(auth_user_id|email|mobile|phone|password|role)\s/m.test((/create table if not exists public\.vp_hq_team_names \(([\s\S]*?)\n\);/.exec(SQL248) || [])[1] || 'auth_user_id x') &&
    /check \(kind = 'sender'\)/.test(SQL248), 'vp_hq_team_names columns');
  check('migration 248: both tables RLS on and revoked from public, anon and authenticated; service role only',
    /alter table public\.vp_hq_team_names enable row level security/.test(SQL248) && /alter table public\.vp_account_managers enable row level security/.test(SQL248) &&
    /revoke all on public\.vp_hq_team_names from public, anon, authenticated/.test(SQL248) && /revoke all on public\.vp_account_managers from public, anon, authenticated/.test(SQL248) &&
    !/create policy/i.test(SQL248), 'rls');
  check('migration 248 is additive and idempotent: if not exists on every create, no alter of an existing table, no drop outside the rollback comment',
    /create table if not exists public\.vp_hq_team_names/.test(SQL248) && /create table if not exists public\.vp_account_managers/.test(SQL248) &&
    !/^\s*alter table public\.(vp_venues|vp_prospects|vp_platform_admins)/m.test(SQL248) && !/^\s*drop /m.test(SQL248) && /VP-STAGING-GUARD-END/.test(SQL248), 'sql');
  /* review 3 Dec (S1, runbook C1): the foreign key on vp_account_managers locks vp_venues; the paste must give up after 3 s, not queue every venue write */
  var AFTER248 = SQL248.split('-- VP-STAGING-GUARD-END')[1] || '';
  check('migration 248: the first statement after the TEST guard is set lock_timeout = \'3s\', before the foreign key on vp_venues is created',
    /^\s*set lock_timeout = '3s';/.test(AFTER248) && AFTER248.indexOf("set lock_timeout = '3s';") < AFTER248.indexOf('references public.vp_venues(id)'), AFTER248.slice(0, 60));
  check('migration 248: the lock timeout is reset as the last statement (it does not outlive the paste)',
    /reset lock_timeout;\s*$/.test(AFTER248.replace(/--[^\n]*/g, '')) && AFTER248.indexOf('reset lock_timeout;') > AFTER248.lastIndexOf('comment on table'), AFTER248.slice(-60));

  section('4. Setting the account manager: one tap, who and when, an active team member only');
  var VEN = { id: U(501), name: 'Lakeside Tavern' }; DB.vp_venues.push(VEN);
  var KAYLA = DB.vp_hq_team_names.filter(function (x) { return x.display_name === 'Kayla Prentice'; })[0].id;
  r = await setAm(ACCTS, VEN.id, harry);
  var row248 = DB.vp_account_managers[0] || {};
  check('accounts picks Harry: one row for the venue, kind sender, his id, changed by Accounts, a time',
    r.status === 200 && DB.vp_account_managers.length === 1 && row248.venue_id === VEN.id && row248.manager_kind === 'sender' && row248.manager_id === harry &&
    row248.changed_label === 'Accounts' && row248.changed_by === ACCTS && isFinite(Date.parse(row248.changed_at)) && r.body.account_manager.display_name === 'Harry Finch' &&
    r.body.account_manager.first_name === 'Harry', [r.body, row248]);
  r = await setAm(ADMIN, VEN.id, ADMIN);
  check('Dean takes over: the SAME row now says Dean (an HQ login, kind admin), changed by Dean; the audit has from Harry to Dean',
    r.status === 200 && DB.vp_account_managers.length === 1 && DB.vp_account_managers[0].manager_kind === 'admin' && DB.vp_account_managers[0].manager_id === ADMIN &&
    DB.vp_account_managers[0].changed_label === 'Dean' &&
    DB.vp_admin_audit.some(function (a) { return a.action === 'account_manager_set' && a.target === 'venue:' + VEN.id && a.detail.from && a.detail.from.name === 'Harry Finch' && a.detail.to.name === 'Dean'; }),
    [DB.vp_account_managers, DB.vp_admin_audit.slice(-1)]);
  r = await setAm(ADMIN, VEN.id, U(999)); r2 = await setAm(ADMIN, VEN.id, 'harry'); r3 = await setAm(ADMIN, U(777), harry);
  check('somebody not on the team 409, not an id 400, a venue that is not there 404: the choice is unchanged',
    r.status === 409 && r2.status === 400 && r3.status === 404 && DB.vp_account_managers[0].manager_id === ADMIN, [r.body, r2.body, r3.body]);
  r = await setAm(STAFF, VEN.id, harry); r2 = await setAm(VENUE_LOGIN, VEN.id, harry);
  check('staff and a venue login cannot set it (403), unchanged', r.status === 403 && r2.status === 403 && DB.vp_account_managers[0].manager_id === ADMIN, [r.status, r2.status]);
  r = await am(ADMIN, '?venue_id=' + VEN.id);
  check('the list answers the venue\'s choice with who set it and when', r.body.venues[VEN.id] && r.body.venues[VEN.id].display_name === 'Dean' &&
    r.body.venues[VEN.id].changed_by === 'Dean' && !!r.body.venues[VEN.id].changed_at, r.body.venues);
  r = await setAm(ADMIN, VEN.id, null);
  check('Not set: the row is removed (the Mac signs with whoever has been emailing them), audited to null', r.status === 200 && r.body.account_manager === null &&
    DB.vp_account_managers.length === 0 && DB.vp_admin_audit.some(function (a) { return a.action === 'account_manager_set' && a.detail.to === null; }), [r.body, DB.vp_account_managers]);

  section('5. Somebody leaves the team: their venues read as not set');
  await setAm(ADMIN, VEN.id, KAYLA);
  r = await call('/admin/team-name', { id: KAYLA, active: false }, AS(ADMIN));
  r2 = await am(ADMIN);
  check('switching Kayla off: kept (not deleted), off the dropdown choices, and Lakeside reads left_team with no name',
    r.status === 200 && DB.vp_hq_team_names.filter(function (x) { return x.id === KAYLA; })[0].active === false &&
    r2.body.venues[VEN.id].left_team === true && !r2.body.venues[VEN.id].display_name, r2.body.venues);
  r = await setAm(ADMIN, VEN.id, KAYLA);
  check('a switched-off name cannot be picked (409)', r.status === 409, r.body);
  r = await call('/admin/team-name', { id: ADMIN, active: false }, AS(ADMIN));
  check('an HQ login cannot be switched off here (404: the Team list removes logins)', r.status === 404, r.body);
  r = await call('/admin/team-name', { id: harry, active: false }, AS(ACCTS));
  check('only an Owner switches one off', r.status === 403, r.body);
  await call('/admin/team-name', { id: KAYLA, active: true }, AS(ADMIN));
  r2 = await am(ADMIN);
  check('switched on again: Lakeside reads Kayla again', r2.body.venues[VEN.id].display_name === 'Kayla Prentice', r2.body.venues);
  DB.vp_account_managers.push({ venue_id: U(502), manager_kind: 'admin', manager_id: U(10), changed_label: 'Dean', changed_at: new Date().toISOString() });
  DB.vp_venues.push({ id: U(502), name: 'Removed Login Pub' });
  DB.vp_platform_admins = DB.vp_platform_admins.filter(function (a) { return a.auth_user_id !== U(10); });
  r2 = await am(ADMIN);
  check('an HQ login removed from the Team list: its venues read left_team', r2.body.venues[U(502)] && r2.body.venues[U(502)].left_team === true, r2.body.venues);

  section('6. The prospects list, the quiet list, the venue Details and the Mac\'s file carry it');
  r = await setUp({ name: 'Quiet Arms', email: 'q@quietarms.example', send_welcome: false });
  var qv = DB.vp_venues.filter(function (x) { return x.name === 'Quiet Arms'; })[0];
  await setAm(ADMIN, qv.id, harry);
  r = await list();
  var qp = find(r, 'Quiet Arms');
  check('HQ > Prospects: the row carries account_manager Harry Finch (first name Harry)', qp && qp.account_manager && qp.account_manager.display_name === 'Harry Finch' &&
    qp.account_manager.first_name === 'Harry' && qp.account_manager.kind === 'sender', qp && qp.account_manager);
  await setUp({ name: 'Unset Inn', email: 'u@unsetinn.example', send_welcome: false });
  check('a prospect with no choice: account_manager null', (find(await list(), 'Unset Inn') || {}).account_manager === null, find(await list(), 'Unset Inn'));
  r = await call('/autopilot/prospects/quiet', undefined, AP, 'GET');
  var qq = ((r.body && r.body.prospects) || []).filter(function (x) { return x.venue_id === qv.id; })[0];
  check('the quiet list (what the Mac already reads): account_manager on the row, Harry Finch', r.status === 200 && qq && qq.account_manager && qq.account_manager.display_name === 'Harry Finch', [r.status, qq]);
  r = await call('/autopilot/account-managers', undefined, AP, 'GET');
  check('GET /autopilot/account-managers: every venue\'s choice keyed by venue id, the active team, and no left-team choices',
    r.status === 200 && r.body.venues[qv.id].display_name === 'Harry Finch' && r.body.venues[VEN.id].display_name === 'Kayla Prentice' && !r.body.venues[U(502)] &&
    r.body.team.every(function (m) { return m.active; }) && r.body.team.some(function (m) { return m.display_name === 'Harry Finch' && m.mailboxes.indexOf('harry@venueplayhq.com.au') !== -1; }), r.body);
  r2 = await call('/autopilot/account-managers', undefined, { 'X-Autopilot-Key': 'wrong-' + KEY }, 'GET');
  r3 = await call('/autopilot/account-managers', undefined, {}, 'GET');
  check('the autopilot route needs the autopilot key (401 without it)', r2.status === 401 && r3.status === 401 && !r2.body.venues, [r2.status, r3.status]);
  var vd = await call('/admin/venue-detail?venue_id=' + qv.id, undefined, AS(ADMIN), 'GET');
  check('the venue Details answer carries account_manager too', vd.status === 200 && vd.body.account_manager && vd.body.account_manager.display_name === 'Harry Finch', [vd.status, vd.body.account_manager]);

  section('7. HQ: the dropdown on the Prospects row and the venue Details, the Team tab\'s sending names');
  (0, eval)(HQ_JS.replace(/\}\)\(typeof window !== "undefined" \? window : this\);\s*$/, '})(globalThis);'));
  var AMX = globalThis.VPAccountManager;
  AMX.init({ get: function () { return Promise.resolve({}); }, post: function () { return Promise.resolve({}); }, canSee: function () { return true; } });
  AMX._t.S.team = [{ id: ADMIN, kind: 'admin', display_name: 'Dean', active: true, mailboxes: [] }, { id: harry, kind: 'sender', display_name: 'Harry <Finch>', active: true, mailboxes: [] },
    { id: KAYLA, kind: 'sender', display_name: 'Kayla Off', active: false, mailboxes: [] }];
  AMX._t.S.venues = {}; AMX._t.S.venues[VEN.id] = { team_id: harry, display_name: 'Harry <Finch>', changed_by: 'Dean', changed_at: '2026-12-02T00:14:00Z' };
  var h = AMX._t.inner(VEN.id);
  check('the dropdown: Not set first, HQ logins and Sending names (no login) groups, the venue\'s choice selected, names escaped, a switched-off name not offered',
    /^<select class="amsel" data-am-venue="[^"]+" aria-label="Account manager"/.test(h) && h.indexOf('>Not set (whoever has been emailing them)</option>') !== -1 &&
    h.indexOf('<optgroup label="HQ logins">') < h.indexOf('<optgroup label="Sending names (no login)">') && h.indexOf('value="' + harry + '" selected>Harry &lt;Finch&gt;</option>') !== -1 &&
    h.indexOf('Kayla Off') === -1 && h.indexOf('<Finch>') === -1, h);
  check('under it: who set it and when (Brisbane time)', /Set 2 Dec(ember)?,? (at )?10:14\s?am by Dean/i.test(h), h);
  check('the Prospects row puts the Account manager slot in its details (vp-prospects-hq.js calls VPAccountManager.slotHtml)',
    /\(root\.VPAccountManager \? root\.VPAccountManager\.slotHtml\(p\) : ""\)/.test(PR_JS) && /<span class="k">Account manager<\/span>/.test(AMX.slotHtml({ venue_id: VEN.id })), 'prospects');
  check('hq.html loads vp-account-manager-hq.js, starts it with its own workerGet/workerPost, puts data-vpam in each venue\'s Details and fills it',
    /<script src="vp-account-manager-hq\.js"><\/script>/.test(HQ_HTML) && /VPAccountManager\.init\(\{ get:workerGet, post:workerPost/.test(HQ_HTML) &&
    /'<div data-vpam="'\+esc\(v\.id\)\+'"><\/div>'/.test(HQ_HTML) && /if\(S\.openVenue && window\.VPAccountManager\) window\.VPAccountManager\.venueBlock\(S\.openVenue\);/.test(HQ_HTML), 'hq.html');
  check('one tap saves: a change on the dropdown posts /admin/account-manager with the venue and the pick',
    /addEventListener\("change"[\s\S]{0,160}select\[data-am-venue\][\s\S]{0,40}save\(t\)/.test(HQ_JS) && /H\.post\("\/admin\/account-manager", \{ venue_id: vid, manager_id: to \}\)/.test(HQ_JS), 'save');
  check('no em dashes in the new HQ file', !/[—–]/.test(HQ_JS), 'dash');

  section('8. The same venue twice on the page (Details open in Venues AND the Prospects row): the message lands where you tapped');
  var amSaved = globalThis.VPAccountManager, amDoc = globalThis.document;
  function fakeSlot(vid) {
    var sl = { vid: vid, by: null, sel: null, getAttribute: function (a) { return a === 'data-am-slot' ? vid : null; } };
    sl.sel = { disabled: false, value: '', getAttribute: function (a) { return a === 'data-am-venue' ? vid : null; }, closest: function (q) { return q === '[data-am-slot]' ? sl : null; } };
    Object.defineProperty(sl, 'innerHTML', { set: function (h) { var m = /data-am-by="[^"]*"[^>]*>([^<]*)</.exec(h); sl.by = { textContent: m ? m[1] : '' }; }, get: function () { return ''; } });
    sl.querySelector = function (q) { return q.indexOf('data-am-by') !== -1 ? sl.by : null; };
    sl.innerHTML = '<span data-am-by="' + vid + '">Set earlier</span>';
    return sl;
  }
  var hid = fakeSlot(VEN.id), vis = fakeSlot(VEN.id);
  globalThis.document = { addEventListener: function () {}, getElementById: function () { return null; }, querySelectorAll: function (q) { return q === '[data-am-slot]' ? [hid, vis] : []; },
    querySelector: function (q) { return q.indexOf('data-am-by') !== -1 ? hid.by : null; } };
  (0, eval)(HQ_JS.replace(/\}\)\(typeof window !== "undefined" \? window : this\);\s*$/, '})(globalThis);'));
  var AM2 = globalThis.VPAccountManager, seen = [];
  AM2._t.S.team = [{ id: harry, kind: 'sender', display_name: 'Harry Finch', active: true, mailboxes: [] }]; AM2._t.S.venues = {};
  AM2.init({ get: function () { return Promise.resolve({}); }, canSee: function () { return true; },
    post: function () { seen.push(hid.by.textContent + '|' + vis.by.textContent); return Promise.resolve({ ok: true, account_manager: { team_id: harry, display_name: 'Harry Finch', changed_by: 'Dean', changed_at: '2026-12-02T00:14:00Z' } }); } });
  vis.sel.value = harry; AM2._t.save(vis.sel); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  check('a save from the Prospects row says Saving then Saved in THAT row\'s line; the other copy of the same venue is not touched',
    seen[0] === 'Set earlier|Saving…' && /^Saved\. Set 2 Dec/.test(vis.by.textContent) && hid.by.textContent.indexOf('Saved') === -1 && hid.by.textContent.indexOf('Saving') === -1, [seen, vis.by.textContent, hid.by.textContent]);
  hid = fakeSlot(VEN.id); vis = fakeSlot(VEN.id); AM2._t.S.venues = {};
  AM2.init({ post: function () { return Promise.resolve({ error: 'Not allowed just now.' }); } });
  vis.sel.value = harry; AM2._t.save(vis.sel); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  check('an error from the Worker shows in the row you tapped, and the hidden copy stays as it was', vis.by.textContent === 'Not allowed just now.' && hid.by.textContent === 'Set earlier', [vis.by.textContent, hid.by.textContent]);
  globalThis.VPAccountManager = amSaved; globalThis.document = amDoc;

  section('9. Switching a name back on when that name is already on: a plain answer, never a generic 500');
  amWorld();
  r = await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au'); var oldH = r.body.id;
  await call('/admin/team-name', { id: oldH, active: false }, AS(ADMIN));
  r = await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au'); var newH = r.body.id;
  var nrows = DB.vp_hq_team_names.length;
  r = await call('/admin/team-name', { id: oldH, active: true }, AS(ADMIN));
  check('the old Harry switched on while a new active Harry exists: 409 "already on the team list", the old one stays off',
    r.status === 409 && /already on the team list/.test(r.body.error) && DB.vp_hq_team_names.filter(function (x) { return x.id === oldH; })[0].active === false && DB.vp_hq_team_names.length === nrows, r.body);
  r = await call('/admin/team-name', { id: newH, active: true }, AS(ADMIN));
  check('switching on a name that is already on: 200 no-op saying where it stands, no audit row for it', r.status === 200 && r.body.active === true && r.body.unchanged === true &&
    !DB.vp_admin_audit.some(function (a) { return a.action === 'team_name_on'; }), [r.status, r.body]);

  section('10. A failed read of the choices sends NO account_manager key (null only ever means really not set)');
  amWorld();
  var harry3 = (await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au')).body.id;
  await setUp({ name: 'Blip Quiet', email: 'bq@blipquiet.example', send_welcome: false });
  var bv = DB.vp_venues.filter(function (x) { return x.name === 'Blip Quiet'; })[0];
  await setAm(ADMIN, bv.id, ADMIN);
  var qrow = async function () { var x = await call('/autopilot/prospects/quiet', undefined, AP, 'GET'); return ((x.body && x.body.prospects) || []).filter(function (y) { return y.venue_id === bv.id; })[0]; };
  var good = await qrow(), gl = find(await list(), 'Blip Quiet');
  check('read OK: the rows carry Dean (the control)', good && good.account_manager && good.account_manager.display_name === 'Dean' && gl && gl.account_manager && gl.account_manager.display_name === 'Dean', [good && good.account_manager, gl && gl.account_manager]);
  FAIL = { 'vp_account_managers:GET': 50 };
  var fq = await qrow(), fl = find(await list(), 'Blip Quiet'), fd = await call('/admin/venue-detail?venue_id=' + bv.id, undefined, AS(ADMIN), 'GET');
  FAIL = {};
  check('choices read FAILED: the quiet row has NO account_manager key (not null)', fq && !('account_manager' in fq), fq && fq.account_manager);
  check('choices read FAILED: the Prospects row and the venue Details have no key either', fl && !('account_manager' in fl) && fd.status === 200 && !('account_manager' in fd.body), [fl && fl.account_manager, fd.body.account_manager]);
  FAIL = { 'vp_hq_team_names:GET': 50 };
  var fq2 = await qrow();
  FAIL = {};
  check('team read FAILED: the quiet row has NO account_manager key', fq2 && !('account_manager' in fq2), fq2 && fq2.account_manager);
  await setAm(ADMIN, bv.id, null);
  var nq = await qrow();
  check('really not set (the choice removed, reads fine): the key is there and null', nq && ('account_manager' in nq) && nq.account_manager === null, nq && nq.account_manager);

  section('11. The HQ welcome is signed by the venue\'s EXISTING account manager, else the team, never Dean (INBOX 1113 (4), 1118)');
  amWorld();
  await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au');
  var HID = DB.vp_hq_team_names.filter(function (x) { return x.display_name === 'Harry Finch'; })[0].id;
  var wel = function (venue) { var w = sent.filter(function (m) { return m.subject === 'Your venueplay account for ' + venue; }); return w[w.length - 1] || {}; };
  var signed = function (m) { var h = String(m.html || ''); var i = h.lastIndexOf('Cheers,'); return i === -1 ? '' : h.slice(i, i + 80); };
  var vid = function (n) { return (DB.vp_venues.filter(function (x) { return x.name === n; })[0] || {}).id; };
  var resend = function (n) { return call('/admin/resend-welcome', { venue_id: vid(n) }, AS(ADMIN)); };
  sent.length = 0;
  r = await setUp({ name: 'HQ Fresh Hotel' });
  var w0 = wel('HQ Fresh Hotel');
  check('HQ sets up a prospect with no account manager picked: a brand new venue has none yet, so the welcome is plain "venueplay", signed "the venueplay team"; nothing saved',
    r.status === 200 && w0.from === 'venueplay <hello@send.venueplay.com.au>' && signed(w0).indexOf('Cheers,<br>the venueplay team') === 0 && DB.vp_account_managers.length === 0, [r.body, w0.from, signed(w0)]);
  await setAm(ADMIN, vid('HQ Fresh Hotel'), HID);
  sent.length = 0;
  r = await resend('HQ Fresh Hotel');
  var w1 = wel('HQ Fresh Hotel');
  check('Harry is then set as its account manager (Prospects row) and HQ resends the welcome: From "Harry at venueplay" (hello@), signed "Cheers, Harry, the venueplay team"; HQ is told Harry',
    r.status === 200 && r.body.sent === true && w1.from === 'Harry at venueplay <hello@send.venueplay.com.au>' && w1.reply_to === 'hello@venueplay.com.au' && signed(w1).indexOf('Cheers,<br>Harry<br>the venueplay team') === 0 && /^Harry/.test(r.body.sender || ''),
    [r.body, w1.from, signed(w1)]);
  r = await setUp({ name: 'Kayla Thread Hotel', sender_name: 'Kayla Prentice', sender_email: 'kayla@venueplay.com.au' }, true);
  sent.length = 0;
  r = await resend('Kayla Thread Hotel');
  check('no account manager set: the resend keeps who signed the original (the autopilot\'s Kayla), as before',
    r.status === 200 && signed(wel('Kayla Thread Hotel')).indexOf('Cheers,<br>Kayla<br>the venueplay team') === 0, [r.body, signed(wel('Kayla Thread Hotel'))]);
  await setAm(ADMIN, vid('Kayla Thread Hotel'), HID);
  sent.length = 0; r = await resend('Kayla Thread Hotel');
  check('the account manager set (Harry) wins over the original sender (Kayla)', r.status === 200 && signed(wel('Kayla Thread Hotel')).indexOf('Cheers,<br>Harry<br>the venueplay team') === 0, signed(wel('Kayla Thread Hotel')));
  await setAm(ADMIN, vid('Kayla Thread Hotel'), ADMIN);
  sent.length = 0; r = await resend('Kayla Thread Hotel');
  var wd = wel('Kayla Thread Hotel');
  check('Dean set as the account manager: plain "venueplay", signed "the venueplay team" (never Dean, and not Kayla instead); HQ says the venueplay team',
    r.status === 200 && wd.from === 'venueplay <hello@send.venueplay.com.au>' && signed(wd).indexOf('Cheers,<br>the venueplay team') === 0 && !/Dean|Kayla/.test(signed(wd)) && r.body.sender === 'The venueplay team',
    [r.body.sender, wd.from, signed(wd)]);
  await setAm(ADMIN, vid('Kayla Thread Hotel'), HID);
  await call('/admin/team-name', { id: HID, active: false }, AS(ADMIN));
  sent.length = 0; r = await resend('Kayla Thread Hotel');
  check('the manager has left the team (switched off): not set, so back to the original sender (Kayla)', r.status === 200 && signed(wel('Kayla Thread Hotel')).indexOf('Cheers,<br>Kayla<br>the venueplay team') === 0, signed(wel('Kayla Thread Hotel')));
  await call('/admin/team-name', { id: HID, active: true }, AS(ADMIN));
  FAIL = { 'vp_account_managers:GET': 50 };
  sent.length = 0; r = await resend('Kayla Thread Hotel');
  FAIL = {};
  check('the choice cannot be read: the resend still goes, plain "venueplay", signed "the venueplay team"; HQ says the venueplay team (main 1174: never the original sender, never a guess)',
    r.status === 200 && r.body.sent === true && wel('Kayla Thread Hotel').from === 'venueplay <hello@send.venueplay.com.au>' && signed(wel('Kayla Thread Hotel')).indexOf('Cheers,<br>the venueplay team') === 0 &&
    !/Kayla|Harry|Dean/.test(signed(wel('Kayla Thread Hotel'))) && r.body.sender === 'The venueplay team', [r.body, signed(wel('Kayla Thread Hotel'))]);
  var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var setupSrc = (/async function vpaProspectSetUp\(env, actor, b, json, opts\) \{[\s\S]*?\n\}/.exec(WSRC) || [''])[0];
  check('the setup asks for the venue\'s existing account manager when HQ picked none (INBOX 1118; the dropdown branch keeps it)',
    setupSrc.length > 1000 && /vpaAmSenderForVenue\(env, venue\.id\)/.test(setupSrc), setupSrc.length);

  section('12. HQ > Set up a prospect picks the account manager (the dropdown, Tue 15): the welcome is from and signed by them');
  amWorld();
  await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au');
  var HID2 = DB.vp_hq_team_names.filter(function (x) { return x.display_name === 'Harry Finch'; })[0].id;
  var wel2 = function (venue) { return sent.filter(function (m) { return m.subject === 'Your venueplay account for ' + venue; })[0] || {}; };
  var signed2 = function (m) { var h = String(m.html || ''); var i = h.lastIndexOf('Cheers,'); return i === -1 ? '' : h.slice(i, i + 80); };
  sent.length = 0;
  r = await setUp({ name: 'AM Setup Hotel', manager_id: HID2 });
  var w1 = wel2('AM Setup Hotel'), v1 = DB.vp_venues.filter(function (x) { return x.name === 'AM Setup Hotel'; })[0] || {};
  check('HQ picks Harry: the welcome is From "Harry at venueplay" (hello@) and signed "Cheers, Harry, the venueplay team"',
    r.status === 200 && w1.from === 'Harry at venueplay <hello@send.venueplay.com.au>' && w1.reply_to === 'hello@venueplay.com.au' && signed2(w1).indexOf('Cheers,<br>Harry<br>the venueplay team') === 0, [r.body, w1.from, signed2(w1)]);
  check('Harry is saved as the new venue\'s account manager (the dropdown\'s row) and audited at setup',
    DB.vp_account_managers.length === 1 && DB.vp_account_managers[0].venue_id === v1.id && DB.vp_account_managers[0].manager_id === HID2 && DB.vp_account_managers[0].manager_kind === 'sender' &&
    DB.vp_account_managers[0].changed_label === 'Dean' && DB.vp_admin_audit.some(function (a) { return a.action === 'account_manager_set' && a.target === 'venue:' + v1.id && a.detail.at_setup === true && a.detail.to.name === 'Harry Finch'; }),
    [DB.vp_account_managers, DB.vp_admin_audit.slice(-3)]);
  check('the setup audit row records Harry as the sender (so every later Worker email to them, vpaProspectVoice, signs Harry too)',
    DB.vp_admin_audit.some(function (a) { return a.action === 'prospect_set_up' && a.target === 'venue:' + v1.id && a.detail.sender_name === 'Harry Finch' && a.detail.sender_email === 'harry@venueplayhq.com.au' && a.detail.account_manager === 'Harry Finch'; }));
  sent.length = 0;
  r = await setUp({ name: 'No AM Hotel' });
  var w2 = wel2('No AM Hotel');
  check('no account manager picked: plain "venueplay" and signed "the venueplay team" (no name), no account manager row',
    r.status === 200 && w2.from === 'venueplay <hello@send.venueplay.com.au>' && signed2(w2).indexOf('Cheers,<br>the venueplay team') === 0 && DB.vp_account_managers.length === 1, [w2.from, signed2(w2)]);
  sent.length = 0;
  r = await setUp({ name: 'Dean AM Hotel', manager_id: ADMIN });
  var w3 = wel2('Dean AM Hotel'), v3 = DB.vp_venues.filter(function (x) { return x.name === 'Dean AM Hotel'; })[0] || {};
  check('Dean picked: saved as the account manager, but the welcome is NEVER from or signed by Dean (plain venueplay, the venueplay team)',
    r.status === 200 && w3.from === 'venueplay <hello@send.venueplay.com.au>' && signed2(w3).indexOf('Cheers,<br>the venueplay team') === 0 && !/Dean/.test(signed2(w3)) &&
    DB.vp_account_managers.some(function (x) { return x.venue_id === v3.id && x.manager_id === ADMIN; }), [w3.from, signed2(w3)]);
  var nv = DB.vp_venues.length, ns = sent.length;
  r = await setUp({ name: 'Gone AM Hotel', manager_id: U(998) }); r2 = await setUp({ name: 'Bad AM Hotel', manager_id: 'harry' });
  r3 = await setUp({ name: 'Both AM Hotel', manager_id: HID2, sender_name: 'Kayla Prentice', sender_email: 'kayla@venueplay.com.au' });
  check('not on the team 409, not an id 400, an account manager AND a sender 400: nothing created, nothing sent',
    r.status === 409 && r2.status === 400 && r3.status === 400 && /Nothing was created/.test(r.body.error) && DB.vp_venues.length === nv && sent.length === ns, [r.body, r2.body, r3.body]);
  /* 5 Dec 2026: "not on the team" above is an id nobody ever had, so the route's `!amWho.active` test could be deleted and every
     check stayed green (prove row BLIND under the real judge). Harry switched OFF (left the team) is the case only it stops. */
  var off = await call('/admin/team-name', { id: HID2, active: false }, AS(ADMIN));
  nv = DB.vp_venues.length; ns = sent.length;
  r = await setUp({ name: 'Left AM Hotel', manager_id: HID2 });
  check('Harry has LEFT the team (switched off) and is picked at setup: 409 "not on the HQ team list any more", nothing created, nothing sent',
    off.status === 200 && r.status === 409 && /not on the HQ team list any more/.test(r.body.error) && /Nothing was created/.test(r.body.error) && DB.vp_venues.length === nv && sent.length === ns, [off.status, r.status, r.body]);
  await call('/admin/team-name', { id: HID2, active: true }, AS(ADMIN));
  r = await setUp({ name: 'Autopilot AM Hotel', manager_id: HID2, sender_name: 'Kayla Prentice', sender_email: 'kayla@venueplay.com.au' }, true);
  check('the autopilot route ignores manager_id (its sender is the mailbox they wrote to): signed Kayla',
    r.status === 200 && signed2(wel2('Autopilot AM Hotel')).indexOf('Cheers,<br>Kayla<br>the venueplay team') === 0, [r.body, signed2(wel2('Autopilot AM Hotel'))]);
  MISSING_T.vp_hq_team_names = true; MISSING_T.vp_account_managers = true;
  sent.length = 0;
  r = await setUp({ name: 'Pre248 Hotel', manager_id: ACCTS });
  delete MISSING_T.vp_hq_team_names; delete MISSING_T.vp_account_managers;
  check('before migration 248 (HQ logins only): the welcome is still signed by the pick, and HQ is told the choice is not saved yet',
    r.status === 200 && signed2(wel2('Pre248 Hotel')).indexOf('Cheers,<br>Accounts<br>the venueplay team') === 0 && (r.body.warnings || []).some(function (x) { return /migration 248/.test(x); }), [r.body, signed2(wel2('Pre248 Hotel'))]);
  check('HQ file: Set up a prospect has the Account manager choice and sends manager_id; the module fills it from the same team list',
    /<select id="ppManager"/.test(HQ_HTML) && /body\.manager_id=ppMgr\.value/.test(HQ_HTML) && /VPAccountManager\.setupSelect\(\)/.test(HQ_HTML) &&
    /function setupSelect\(\)/.test(HQ_JS) && /getElementById\("ppManager"\)/.test(HQ_JS) && /Not set \(signed the venueplay team\)/.test(HQ_JS));

  section('13. The Set up field BEHAVES (review S1, S2): hidden for others, keeps a pick on a failed submit, back to Not set after a setup');
  /* Runs the REAL module (setupSelect, load) and the REAL hq.html submit callback against a small fake DOM. A select's value
     after its innerHTML is set is the option marked selected (else the first one), as in a browser. */
  var suDoc0 = globalThis.document, suAM0 = globalThis.VPAccountManager, M13 = U(613), K13 = U(614);
  function fakeSelect(v) {
    var o = { value: v || '', _html: '' };
    Object.defineProperty(o, 'innerHTML', { get: function () { return o._html; }, set: function (h) {
      o._html = h; var m = /<option value="([^"]*)" selected>/.exec(h) || /<option value="([^"]*)"/.exec(h); o.value = m ? m[1] : ''; } });
    return o;
  }
  function suWorld(canSee, team) {
    var els = { ppManager: fakeSelect(''), ppManagerField: { style: { display: '' } } };
    globalThis.document = { addEventListener: function () {}, getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, querySelector: function () { return null; } };
    (0, eval)(HQ_JS.replace(/\}\)\(typeof window !== "undefined" \? window : this\);\s*$/, '})(globalThis);'));
    var am = globalThis.VPAccountManager;
    am.init({ get: function () { return Promise.resolve({ team: team, venues: {}, senders_ready: true }); }, post: function () { return Promise.resolve({}); },
      canSee: function () { return canSee; } });
    return { am: am, els: els };
  }
  var TEAM13 = [{ id: M13, kind: 'admin', display_name: 'Accounts', active: true, mailboxes: [] }, { id: K13, kind: 'sender', display_name: 'Kayla Prentice', active: true, mailboxes: [] }];
  var w13 = suWorld(true, TEAM13);
  await w13.am.load(true);
  check('owner/accounts: the Set up field shows and fills from the team list, Not set (signed the venueplay team) first and selected',
    w13.els.ppManagerField.style.display === '' && /^<option value="" selected>Not set \(signed the venueplay team\)<\/option>/.test(w13.els.ppManager.innerHTML) &&
    w13.els.ppManager.innerHTML.indexOf('value="' + K13 + '"') !== -1 && w13.els.ppManager.value === '', [w13.els.ppManagerField.style.display, w13.els.ppManager.innerHTML]);
  var w13b = suWorld(false, TEAM13);
  w13b.els.ppManagerField.style.display = '';
  w13b.am.setupSelect(); await w13b.am.load(true);
  check('anyone else (support, staff): the Set up field is hidden, and no team list is read for it', w13b.els.ppManagerField.style.display === 'none' && w13b.els.ppManager.innerHTML === '',
    [w13b.els.ppManagerField.style.display, w13b.els.ppManager.innerHTML]);
  /* The REAL submit callback of hq.html (Set up and send), run with stubs for the page's helpers. */
  var cbAt = HQ_HTML.indexOf('workerPost("/admin/prospect", body).then(function(res){'), cbSrc = '';
  if (cbAt !== -1) { var i0 = HQ_HTML.indexOf('function(res){', cbAt), depth = 0, i1 = i0;
    for (; i1 < HQ_HTML.length; i1++) { var ch = HQ_HTML[i1]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) break; } }
    cbSrc = HQ_HTML.slice(i0, i1 + 1); }
  var PG = {}, FLASH = [];
  ['ppName', 'ppFirst', 'ppEmail', 'ppMobile', 'ppPhone', 'ppPostcode', 'ppWebsite', 'ppKind', 'ppPlayers', 'ppDelay', 'ppCallReq', 'ppResult', 'ppGo'].forEach(function (id) { PG[id] = { value: 'x-' + id, checked: true, innerHTML: '', textContent: '', disabled: true }; });
  PG.ppManager = w13.els.ppManager;
  function onDone() {
    return (new Function('btn', 'errFlash', '$', 'esc', 'ppWhen', 'email', 'show', 'ppCoasterClear', 'window', 'PP', 'ppThumbs', 'ppStateNote', 'ppPriceNote', 'ppLoadWaiting', 'loadAll', 'return ' + cbSrc))(
      PG.ppGo, function (id, m) { FLASH.push(m); }, function (id) { return PG[id] || null; }, function (x) { return String(x); }, function (x) { return String(x); }, 'sam@testcharlie.example',
      function () {}, function () {}, {}, { slides: [1] }, function () {}, function () {}, function () {}, function () {}, function () {});
  }
  w13.els.ppManager.value = K13;
  try { onDone()({ error: 'Kayla Prentice is not on the team any more. Nothing was created.' }); } catch (e) { FLASH.push('threw ' + e); }
  await w13.am.load(true);
  check('a FAILED submit: the error shows, the pick (Kayla) stays, also after the team list is read again (the select re-renders)',
    cbSrc !== '' && FLASH[0] === 'Kayla Prentice is not on the team any more. Nothing was created.' && w13.els.ppManager.value === K13 &&
    w13.els.ppManager.innerHTML.indexOf('value="' + K13 + '" selected') !== -1 && PG.ppName.value === 'x-ppName', [FLASH, w13.els.ppManager.value, PG.ppName.value]);
  try { onDone()({ ok: true, venue: { name: 'Next Up Hotel' }, welcome_sent: true, tv_url: 'https://venueplay.com.au/tv', login: null, slides: 0, warnings: [] }); } catch (e) { FLASH.push('threw ' + e); }
  await w13.am.load(true);
  check('a SUCCESSFUL setup: every field is cleared AND the Account manager goes back to Not set, so the next prospect is not quietly signed by the last pick',
    PG.ppName.value === '' && PG.ppEmail.value === '' && PG.ppKind.value === '' && w13.els.ppManager.value === '' &&
    /<option value="" selected>Not set \(signed the venueplay team\)/.test(w13.els.ppManager.innerHTML) && FLASH.length === 1, [PG.ppName.value, w13.els.ppManager.value, FLASH]);
  var amNote = (/<div class="field" id="ppManagerField">[\s\S]*?<\/div><\/div>/.exec(HQ_HTML) || [''])[0];
  check('the field\'s help says what a Dean pick does, in plain words: "If you pick Dean, the welcome comes from the venueplay team."',
    amNote.indexOf('If you pick Dean, the welcome comes from the venueplay team.') !== -1 && !/[\u2014\u2013]/.test(amNote) && !/VenuePlay|Venueplay/.test(amNote), amNote);
  globalThis.document = suDoc0; globalThis.VPAccountManager = suAM0;

  section('14. One voice: the sign-in link email, the day-3 email, the card reminders and the cancelled-month note are signed by the account manager too (INBOX 1119 (3))');
  amWorld();
  await addName(ADMIN, 'Harry Finch', 'harry@venueplayhq.com.au');
  await addName(ADMIN, 'Kayla Prentice', 'kayla@venueplayhq.com.au');
  var H2 = DB.vp_hq_team_names.filter(function (x) { return x.display_name === 'Harry Finch'; })[0].id;
  var K2 = DB.vp_hq_team_names.filter(function (x) { return x.display_name === 'Kayla Prentice'; })[0].id;
  var SETUPS = { Kayla: ['Kayla Prentice', 'kayla@venueplay.com.au'], Harry: ['Harry Finch', 'harry@venueplay.com.au'], Dean: ['Dean Tindale', 'dean@venueplay.com.au'] };
  var vid2 = function (n) { return (DB.vp_venues.filter(function (x) { return x.name === n; })[0] || {}).id; };
  var PLAIN = 'venueplay <hello@send.venueplay.com.au>';
  var at = function (f) { return f ? f + ' at venueplay <hello@send.venueplay.com.au>' : PLAIN; };
  for (var sk in SETUPS) {
    r = await setUp({ name: 'Voice ' + sk + ' Hotel', sender_name: SETUPS[sk][0], sender_email: SETUPS[sk][1] }, true);
    check('set-up by the autopilot from ' + sk + '\'s mailbox', r.status === 200, r.body);
  }
  var own = { Kayla: 'Kayla', Harry: 'Harry', Dean: null };   // who signs when no manager counts: the setup's sender, Dean = plain
  var CASES = [['Harry set', H2, function () { return 'Harry'; }], ['Kayla set', K2, function () { return 'Kayla'; }], ['Dean set', ADMIN, function () { return null; }],
               ['not set', null, function (sk) { return own[sk]; }]];
  for (var ci = 0; ci < CASES.length; ci++) {
    for (var sk2 in SETUPS) {
      var v2 = vid2('Voice ' + sk2 + ' Hotel');
      if (CASES[ci][1]) await setAm(ADMIN, v2, CASES[ci][1]); else DB.vp_account_managers = DB.vp_account_managers.filter(function (x) { return x.venue_id !== v2; });
      var vo = await vpaProspectVoice(ENV, v2), want = CASES[ci][2](sk2);
      check('manager ' + CASES[ci][0] + ', set up by ' + sk2 + ': From "' + at(want) + '", signed ' + (want || 'the venueplay team') + (want === null ? ' (never Dean)' : ''),
        vo.from === at(want) && vo.name === want && !/Dean/.test(vo.from), vo);
    }
  }
  // the manager LEFT the team (switched off): the setup's sender, as before; the choice cannot be read: plain (main 1174); never a guess, never Dean
  for (var sk3 in SETUPS) {
    var v3 = vid2('Voice ' + sk3 + ' Hotel');
    await setAm(ADMIN, v3, H2);
    await call('/admin/team-name', { id: H2, active: false }, AS(ADMIN));
    var vl = await vpaProspectVoice(ENV, v3);
    await call('/admin/team-name', { id: H2, active: true }, AS(ADMIN));
    check('manager Harry has LEFT the team, set up by ' + sk3 + ': the setup\'s sender (' + (own[sk3] || 'plain venueplay') + ')', vl.from === at(own[sk3]) && vl.name === own[sk3], vl);
    FAIL = { 'vp_account_managers:GET': 50 };
    var vf = await vpaProspectVoice(ENV, v3);
    FAIL = {};
    check('the choice cannot be read, set up by ' + sk3 + ': plain venueplay, no name (main 1174: never the setup\'s sender)', vf.from === PLAIN && vf.name === null, vf);
  }
  // signed up (a card on file): plain venueplay for good, whoever the manager is
  var vk = vid2('Voice Kayla Hotel'), vrow = DB.vp_venues.filter(function (x) { return x.id === vk; })[0];
  await setAm(ADMIN, vk, H2);
  var fdg = DB.venueplay_founding.filter(function (f) { return f.id === vrow.founding_id; })[0];
  var was = fdg && fdg.status; if (fdg) fdg.status = 'card_on_file';
  var vc = await vpaProspectVoice(ENV, vk);
  if (fdg) fdg.status = was;
  check('a venue with a card on file: plain "venueplay" even with Harry as its manager (the switch-over is unchanged)', !!fdg && vc.from === PLAIN && vc.name === null, [vc, !!fdg]);
  // THROUGH THE REAL EMAILS: HQ's "Send them a new sign-in link" and the day-3 email, venue set up by Kayla, manager Harry
  await setAm(ADMIN, vk, H2);
  var st = DB.vp_venue_staff.filter(function (x) { return x.venue_id === vk; })[0];
  sent.length = 0;
  var sl = await vpaSendSigninLink(ENV, st && st.auth_user_id, vk, { hq: true });
  var se = sent[sent.length - 1] || {};
  check('HQ\'s sign-in link email to a venue set up by Kayla whose manager is Harry: From "Harry at venueplay", signed "Cheers, Harry, the venueplay team"',
    sl && sl.ok && se.from === at('Harry') && signed(se).indexOf('Cheers,<br>Harry<br>the venueplay team') === 0 && signed(se).indexOf('Kayla') === -1, [sl, se.from]);
  sent.length = 0;
  var sn = await vpaSendSigninLink(ENV, st && st.auth_user_id, vk, { hqCap: true, nudge: 'Hi Sam,\n\nHere is your link again.\n\nCheers,\nKayla', subject: 'Your venueplay sign-in link' });
  var sd = sent[sent.length - 1] || {};
  check('...and the day-3 email: From "Harry at venueplay", its "Cheers," line rewritten to Harry (never the setup\'s Kayla)',
    sn && sn.ok && sd.from === at('Harry') && /Cheers,[\s\S]{0,40}Harry/.test(String(sd.html)) && !/Cheers,[\s\S]{0,60}Kayla/.test(String(sd.html)), [sn, sd.from]);
  await setAm(ADMIN, vk, ADMIN);
  sent.length = 0;
  await vpaSendSigninLink(ENV, st && st.auth_user_id, vk, { hq: true });
  var sdn = sent[sent.length - 1] || {};
  check('...and with Dean as the manager: plain "venueplay", signed "the venueplay team", no Dean and no Kayla in the sign-off (the venue is called Voice Kayla Hotel)',
    sdn.from === PLAIN && signed(sdn).indexOf('Cheers,<br>the venueplay team') === 0 && !/Dean|Kayla/.test(signed(sdn)), sdn.from);
  var VSRC = lift(WSRC, 'vpaProspectVoice');
  check('vpaProspectVoice reads the account manager (vpaAmSenderForVenue) before the setup\'s sender, after the signed-up switch-over',
    VSRC.indexOf('vpaAmSenderForVenue(env, venueId)') > VSRC.indexOf('vpaProspectSignedUp(') && VSRC.indexOf('vpaAmSenderForVenue(env, venueId)') < VSRC.indexOf("action=eq.prospect_set_up"), VSRC.length);

  section('15. The day-3 email the Mac signs itself: one person on the From line and the sign-off, never Dean (Tue 15 new-01, review S1 of process-ready-5c)');
  // The Mac's words end "Cheers," / "<Full Name>" / "venueplay" / "venueplay.com.au" (prospect_process.py words()), from the manager IT
  // synced. The Worker picks the From. A failed manager read is plain "venueplay" (main 1174); on a good read with no manager the voice is the
  // setup's sender, and split keeps that name off the From line over someone else's sign-off.
  var MACW = function (who) { return 'Hi Sam,\n\nWe noticed you haven\'t signed in yet, so here is your link again.\n\nCheers,\n' + (who === 'team' ? 'the venueplay team' : who + '\nvenueplay') + '\nvenueplay.com.au\n'; };
  var vh = vid2('Voice Harry Hotel'), sth = DB.vp_venue_staff.filter(function (x) { return x.venue_id === vh; })[0];
  var nudge13 = async function (v, stf, words, failRead, extra) {
    DB.vp_signin_links = []; sent.length = 0;
    if (failRead) FAIL = { 'vp_account_managers:GET': 50 };
    var o = { hqCap: true, nudge: words, subject: 'Your venueplay sign-in link' }; for (var k in (extra || {})) o[k] = extra[k];
    var res; try { res = await vpaSendSigninLink(ENV, stf && stf.auth_user_id, v, o); } finally { FAIL = {}; }
    var m = sent[sent.length - 1] || {};
    return { ok: !!(res && res.ok), from: m.from, html: String(m.html || ''), res: res };
  };
  await setAm(ADMIN, vk, H2);
  var n1 = await nudge13(vk, st, MACW('Harry Finch'), false);
  check('manager Harry (set up by Kayla), the Mac signs "Harry Finch": From "Harry at venueplay" (they agree: unchanged)',
    n1.ok && n1.from === at('Harry') && /Cheers,[\s\S]{0,20}Harry Finch/.test(n1.html), [n1.res, n1.from]);
  var n2 = await nudge13(vk, st, MACW('Harry Finch'), true);
  check('THE BUG: the manager read FAILS at send time (main 1174: the voice is plain, the setup\'s Kayla is never read), the Mac signs "Harry Finch": From plain "venueplay", never "Kayla at venueplay"',
    n2.ok && n2.from === PLAIN && /Cheers,[\s\S]{0,20}Harry Finch/.test(n2.html) && !/Kayla/.test(n2.from), [n2.res, n2.from]);
  var n3 = await nudge13(vk, st, MACW('Kayla Prentice'), true);
  check('failed read, the Mac signs "Kayla Prentice" (the setup\'s sender): From plain "venueplay" (main 1174: a failed read never names the setup\'s sender)', n3.ok && n3.from === PLAIN, [n3.res, n3.from]);
  var n4 = await nudge13(vk, st, MACW('team'), true);
  check('failed read, the Mac signs "the venueplay team" (no person): From plain "venueplay" (main 1174), the team\'s sign-off kept',
    n4.ok && n4.from === PLAIN && /Cheers,[\s\S]{0,20}the venueplay team/.test(n4.html), [n4.res, n4.from]);
  var n5 = await nudge13(vk, st, MACW('Dean Tindale'), false);
  check('manager Harry, words signed "Dean Tindale" with no D1 plainFrom: From plain "venueplay" (Dean is never the voice, never on a From line)',
    n5.ok && n5.from === PLAIN && !/Dean|Harry/.test(n5.from), [n5.res, n5.from]);
  var n6 = await nudge13(vk, st, MACW('Dean Tindale'), false, { plainFrom: true });
  check('...and with D1\'s plainFrom (the route\'s Dean-signs case): plain "venueplay" as before', n6.ok && n6.from === PLAIN, [n6.res, n6.from]);
  var n7 = await nudge13(vk, st, 'Hi Sam,\n\nHere is your link again.\n\nCheers,\nHarry', true);
  check('the old two-line "Cheers," / "Harry" (the Worker rewrites the name to the voice): failed read, From plain "venueplay" over "Cheers," / "the venueplay team" (main 1174: no Kayla, no Harry)',
    n7.ok && n7.from === PLAIN && /Cheers,[\s\S]{0,20}the venueplay team/.test(n7.html) && !/Cheers,[\s\S]{0,60}(Kayla|Harry)/.test(n7.html), [n7.res, n7.from]);
  var n8 = await nudge13(vk, st, MACW('harry finch').replace(/\n$/, '  \n\n'), false);
  check('the Mac\'s name in another case and trailing spaces ("harry finch"): the same person, From "Harry at venueplay"', n8.ok && n8.from === at('Harry'), [n8.res, n8.from]);
  DB.vp_account_managers = DB.vp_account_managers.filter(function (x) { return x.venue_id !== vh; });
  var n9 = await nudge13(vh, sth, MACW('Kayla Prentice'), false);
  check('no manager (set up by Harry: voice Harry), the Mac signs "Kayla Prentice": From plain "venueplay", not "Harry at venueplay"', n9.ok && n9.from === PLAIN, [n9.res, n9.from]);
  check('vpaNudgeSigner reads only the Mac\'s 4-line sign-off: "Harry Finch" -> Harry; the team, a two-line "Cheers, Kayla", none -> \'\'',
    typeof vpaNudgeSigner === 'function' && vpaNudgeSigner(MACW('Harry Finch')) === 'Harry' && vpaNudgeSigner(MACW('team')) === '' && vpaNudgeSigner('Hi,\n\nCheers,\nKayla') === '' && vpaNudgeSigner('Hi Sam, no sign-off') === '' && vpaNudgeSigner('') === '',
    typeof vpaNudgeSigner);

  section('16. The Team tab never shows a raw login id: its two tables, exactly, on the real code (hq-tabs-in-chrome.test.py checks the same in Chrome)');
  /* What a person sees: tags and their attributes dropped (an id in a data-* attribute is never on screen), entities read back. */
  function seenText(html) { return String(html).replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
  function headsOf(html) { var out = [], re = /<thead>([\s\S]*?)<\/thead>/g, m; while ((m = re.exec(html))) out.push((m[1].match(/<th[^>]*>[\s\S]*?<\/th>/g) || []).map(function (t) { return seenText(t).trim(); })); return out; }
  var UUID_OR_MOBILE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:\+?61\s?|0)4\d{2}\s?\d{3}\s?\d{3}/i;
  var EMAIL_G = /[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/gi;
  var TEAM_TABLES = [['Login', 'Role', ''], ['Name', 'Mailboxes it signs for', '']];
  var p0 = HQ_HTML.indexOf('<div id="paneTeam"'), p1 = HQ_HTML.indexOf('<!-- ============', p0);
  var PANE = p0 >= 0 && p1 > p0 ? HQ_HTML.slice(p0, p1) : '';
  check('hq.html: the Team tab has ONE table of its own, headers exactly Login, Role and the buttons column, around #teamRows',
    JSON.stringify(headsOf(PANE)) === JSON.stringify([TEAM_TABLES[0]]) && /<tbody id="teamRows"><\/tbody>/.test(PANE), headsOf(PANE));
  /* hq.html's own renderTeam, lifted and run on HQ logins whose rows also carry an email and a mobile, one with no name yet. */
  var tRows = { innerHTML: '', kids: [], appendChild: function (n) { this.kids.push(n); } }, tEls = { teamRows: tRows, tmName: {}, tmMobile: {}, tmEmail: {}, tmRole: {}, tmAdd: {} };
  var TS = { ctx: { user: { id: ADMIN } }, admins: [
    { auth_user_id: ADMIN, label: 'Dean', role: 'owner', email: 'dean@venueplay.example', mobile: '0412 345 678' },
    { auth_user_id: STAFF, label: null, role: 'staff', email: 'helper@venueplay.example', phone: '61412000111' },
    { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }] };
  var hqEsc = (new Function(lift(HQ_HTML, 'esc') + '\nreturn esc;'))();
  var renderTeam = (new Function('S', '$', 'esc', 'canTeam', 'show', 'document', lift(HQ_HTML, 'renderTeam') + '\nreturn renderTeam;'))(
    TS, function (id) { return tEls[id]; }, hqEsc, function () { return true; }, function () {}, { createElement: function () { return { innerHTML: '' }; } });
  renderTeam();
  var loginHtml = tRows.innerHTML + tRows.kids.map(function (k) { return '<tr>' + k.innerHTML + '</tr>'; }).join(''), loginSeen = seenText(loginHtml);
  check('each staff login row shows its name (or "(no label)") and role, never its login id, email or mobile, and no cut-off "…"; the ids are only in the buttons\' attributes',
    tRows.kids.length === 3 && /Dean\s+\(you\)/.test(loginSeen) && loginSeen.indexOf('(no label)') !== -1 && loginSeen.indexOf('Accounts') !== -1 &&
    !UUID_OR_MOBILE.test(loginSeen) && !(loginSeen.match(EMAIL_G) || []).length && loginSeen.indexOf('…') === -1 &&
    loginHtml.indexOf('data-rmadmin="' + STAFF + '"') !== -1, loginSeen.replace(/\s+/g, ' '));
  /* vp-account-manager-hq.js's teamBlock, on a fake Team pane: an HQ login and two sending names (one switched off). */
  var tmSaved = globalThis.VPAccountManager, tmDoc = globalThis.document, tPane = { kids: [], appendChild: function (n) { this.kids.push(n); } };
  globalThis.document = { addEventListener: function () {}, querySelectorAll: function () { return []; },
    getElementById: function (id) { return id === 'paneTeam' ? tPane : (id === 'amTeam' ? (tPane.kids[0] || null) : null); },
    createElement: function () { return { id: '', innerHTML: '' }; } };
  (0, eval)(HQ_JS.replace(/\}\)\(typeof window !== "undefined" \? window : this\);\s*$/, '})(globalThis);'));
  var AM3 = globalThis.VPAccountManager;
  AM3.init({ get: function () { return Promise.resolve({}); }, post: function () { return Promise.resolve({}); }, canSee: function () { return true; }, canTeam: function () { return true; } });
  AM3._t.S.team = [{ id: ADMIN, kind: 'admin', display_name: 'Dean', active: true, mailboxes: [], login: true },
    { id: U(601), kind: 'sender', display_name: 'Harry Finch', active: true, mailboxes: ['harry@venueplayhq.com.au'] },
    { id: U(602), kind: 'sender', display_name: 'Kayla Prentice', active: false, mailboxes: [] }];
  AM3.teamBlock();
  var amHtml = (tPane.kids[0] && tPane.kids[0].innerHTML) || '', amSeen = seenText(amHtml);
  globalThis.VPAccountManager = tmSaved; globalThis.document = tmDoc;
  check('the Team tab\'s second table, Sending names (no login), has exactly Name, Mailboxes it signs for and the buttons column',
    tPane.kids.length === 1 && tPane.kids[0].id === 'amTeam' && JSON.stringify(headsOf(amHtml)) === JSON.stringify([TEAM_TABLES[1]]), headsOf(amHtml));
  check('a sending name row shows its name and the mailboxes it signs for, never an id or a mobile; an HQ login is not listed there; the ids are only in the buttons\' attributes',
    amSeen.indexOf('Harry Finch') !== -1 && amSeen.indexOf('Kayla Prentice') !== -1 && !UUID_OR_MOBILE.test(amSeen) && !/\bDean\b/.test(amSeen) &&
    (amSeen.match(EMAIL_G) || []).every(function (e) { return e === 'harry@venueplayhq.com.au'; }) && amHtml.indexOf('data-am-onoff="' + U(601) + '"') !== -1, amSeen.replace(/\s+/g, ' '));
  var CHROME_T = readFile('tools/hq-tabs-in-chrome.test.py');
  check('hq-tabs-in-chrome.test.py pins the same two header lists (a new Team column changes both, never one)',
    CHROME_T.indexOf("TEAM_TABLES = [['Login', 'Role', ''], ['Name', 'Mailboxes it signs for', '']]") !== -1 && /th == TEAM_TABLES/.test(CHROME_T), 'TEAM_TABLES');

  print(''); print(ran + ' checks, ' + bad + ' failed');
  /* 5 Dec 2026: "N checks, 0 failed" is not a line the ONE pass judge reads (tools/passwording.py), so prove-checks called this
     suite red even unbroken and every row on it was "proven" whatever it broke. The house line, last, only on a clean run. */
  if (!bad) print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('FAIL crashed: ' + e + '\n' + (e && e.stack)); });
