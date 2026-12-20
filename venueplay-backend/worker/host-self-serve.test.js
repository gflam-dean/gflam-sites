/* A HOST ADDS ITS OWN VENUES (Dean, 12 Dec 2026: "Of course I want them to be fully self-sufficient. Why aren't they going
   through the lookup?"), and a real email for a placeholder login (review 12 Dec S1, S3). builds/host-signup-audit-12dec.md.
   The fake database enforces 247 exactly as host-venue-shell.test.js does (its harness, copied), with the help desk's
   durable counter modelled. Then the REAL billing Worker through its REAL router:
     1. switched off: the four routes are 404
     2. find: the help desk's lookup, the venue's name only, limited per host, failing closed
     3. a venue with its own account or a group: never linked or billed; the owner emailed once a month
     4. a host pub whose host left: HQ checks first (no link, no access)
     5. a new pub: HQ's own Add a pub, made and linked; the pub told with "This is not our host"; twins held for HQ; a day cap
     6. "This is not our host": ends the link and the host's access, an urgent HQ ticket, tokens that cannot be forged
     7. the host page and the not-our-host page
     8. /account/email-start and /account/email-confirm for a placeholder login
   Run from the repo root:  jsc venueplay-backend/worker/host-self-serve.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
var __rnd7 = 7;
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd7 = (Math.imul(__rnd7, 1103515245) + 12345) >>> 0; a[i] = (__rnd7 >>> 16) & 255; } return a; } };
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }
if (typeof atob === 'undefined') { atob = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = '', bits = 0, n = 0; s = String(s).replace(/=+$/, ''); for (var i = 0; i < s.length; i++) { n = (n << 6) | B.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; }; }

vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');

/* ---- THE FAKE DATABASE'S RULES (247), on top of the rig (as host-billing-parent.test.js) ---- */
var LOG = [], MIG247 = true;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
function payers(r) { return (r.founding_id != null ? 1 : 0) + (r.group_id != null ? 1 : 0) + (r.host_account_id != null ? 1 : 0); }
function activeLink(venueId) { return tbl('vp_host_venues').filter(function (l) { return l.venue_id === venueId && l.status === 'active'; })[0] || null; }
var CHECK_FAIL = { code: '23514', message: 'new row for relation "vp_venues" violates check constraint "vp_venues_one_billing_parent"' };
function parentFail(what) { return { code: '23514', message: 'VP_BILLING_PARENT: ' + what }; }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  // The auth list has pages; past the first, nobody (the rig hands back the same page whatever is asked).
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1], q = m ? parseQ(m[2]) : {};
  if (t === 'vp_venues') {
    var named = (q.select || '') + ',' + Object.keys(q).join(',') + ',' + (opts && opts.body ? Object.keys(JSON.parse(opts.body)).join(',') : '');
    if (!MIG247 && /host_account_id/.test(named)) return RS(400, { code: '42703', message: 'column vp_venues.host_account_id does not exist' });
  }
  if (t === 'vp_venues' && method === 'PATCH') {
    var patch = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    for (var i = 0; i < hit.length; i++) {
      var after = Object.assign({}, hit[i], patch);
      var moved = ['founding_id', 'group_id', 'host_account_id'].some(function (k) { return (hit[i][k] || null) !== (after[k] || null); });
      var al = activeLink(after.id);
      if (MIG247 && moved && al && al.host_id !== (after.host_account_id || null)) return RS(400, parentFail('venue ' + after.id + ' has an active host plan link'));
      if (MIG247 && payers(after) !== 1) return RS(400, CHECK_FAIL);
    }
  }
  if (t === 'vp_venues' && method === 'POST') {
    var nv = JSON.parse(opts.body);
    if (MIG247 && payers(nv) !== 1) return RS(400, CHECK_FAIL);
    if (tbl('vp_venues').some(function (v) { return v.slug === nv.slug; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_venues_slug_key"' });
  }
  if (t === 'vp_host_venues' && (method === 'POST' || method === 'PATCH')) {
    var o = JSON.parse(opts.body);
    var rows = method === 'POST' ? [Object.assign({ status: 'active' }, o)] : tbl(t).filter(function (r) { return match(r, q); }).map(function (r) { return Object.assign({}, r, o); });
    for (var j = 0; j < rows.length; j++) {
      if (rows[j].status !== 'active' || !MIG247) continue;
      var v = tbl('vp_venues').filter(function (x) { return x.id === rows[j].venue_id; })[0];
      if (v && (v.host_account_id || null) !== rows[j].host_id) return RS(400, parentFail('venue ' + v.id + ' is not billed by host ' + rows[j].host_id));
      if (method === 'POST' && activeLink(rows[j].venue_id)) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_venues_one_active_per_venue"' });
    }
    if (method === 'POST') { o.status = o.status || 'active'; o.started_at = o.started_at || new Date().toISOString(); o.pending_team_count = o.pending_team_count == null ? null : o.pending_team_count; opts = Object.assign({}, opts, { body: JSON.stringify(o) }); }
    if (method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
      var hit2 = tbl(t).filter(function (r) { return match(r, q); });
      hit2.forEach(function (r) { for (var k in o) r[k] = o[k]; });
      return RS(200, hit2);
    }
  }
  if (t === 'vp_host_accounts' && method === 'POST') {
    var ha = JSON.parse(opts.body);
    if (tbl('vp_host_accounts').some(function (h) { return h.auth_user_id === ha.auth_user_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_accounts_auth_user_id_key"' });
  }
  /* the help desk's durable counter (migration 108): counts per key; a limit of 0 or less only LOOKS */
  if (/\/rest\/v1\/rpc\/vp_help_hit/.test(u)) {
    var hb = JSON.parse(opts.body);
    if (HIT_DOWN && HIT_DOWN.test(hb.p_key)) return RS(503, {});
    if (hb.p_limit <= 0) return RS(200, (HITS[hb.p_key] || 0) < Math.abs(hb.p_limit));
    HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; return RS(200, HITS[hb.p_key] <= hb.p_limit);
  }
  return rigFetch(url, opts);
};
var HITS = {}, HIT_DOWN = null;

function U(n) { return '48000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11), STAFFER = U(12);
var HA = U(201), HB = U(202), HEND = U(203), HPEND = U(204);
var VPAY = U(104), VGRP = U(105);
var RQ1 = U(901), RQ2 = U(902);
function onDay(d) { var t0 = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t0; }; }
function world() {
  onDay('2026-12-02');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; MIG247 = true;
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: STAFFER, phone: '61491570009' }];
  DB.vp_venues = [
    { id: VPAY, name: 'Paying Pub', slug: 'paying-pub', suburb: 'Burleigh Heads', postcode: '4220', au_state: 'QLD', founding_id: 'f-1', group_id: null, host_account_id: null, status: 'active' },
    { id: VGRP, name: 'Group Pub', slug: 'group-pub', suburb: 'Broadbeach', postcode: '4218', au_state: 'QLD', founding_id: null, group_id: 'g-1', host_account_id: null, status: 'active' }];
  DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_staff = [];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bo', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HEND, auth_user_id: null, trading_name: 'Closed Quiz', status: 'ended', plan_on: false, billing_mode: 'manual' },
    { id: HPEND, auth_user_id: null, trading_name: 'New Quiz', status: 'pending', plan_on: false, billing_mode: 'manual' }];
  DB.vp_host_venues = []; DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
  DB.vp_help_tickets = []; DB.vp_help_limits = []; DB.vp_sessions = []; HITS = {}; HIT_DOWN = null;
  DB.venueplay_founding = [{ id: 'f-1', contact_email: 'owner@paying.example' }];
  // A host's pub whose host LEFT (host-billed, no active link) and one ANOTHER host runs now.
  DB.vp_venues.push({ id: VLEFT, name: 'Left Arms', slug: 'left-arms', suburb: 'Palm Beach', postcode: '4221', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: HB, status: 'active', join_code: 'LEFT01' });
  DB.vp_venues.push({ id: VTAKEN, name: 'Taken Tavern', slug: 'taken-tavern', suburb: 'Currumbin', postcode: '4223', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: HB, status: 'active' });
  DB.vp_host_venues.push({ id: U(801), host_id: HB, venue_id: VTAKEN, status: 'active', games: ['trivia'], nights: [], team_count: 5 });
  ENV.VPH_HOST_PLAN = '1'; ENV.SIGNUP_CODE_SALT = 'rig-salt';
}
var VLEFT = U(106), VTAKEN = U(107);
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: String(res.body || '') };
}
function shellBody(over) {
  return Object.assign({ host_id: HA, name: 'The Shell Tavern', suburb: 'Miami', state: 'QLD', postcode: '4220', kind: 'pub', real: true,
    games: ['trivia', 'musical'], team_count: 8, request_id: RQ1 }, over || {});
}
function shell(over, who) { return call('/admin/host-plan/venue-shell', shellBody(over), who === undefined ? ADMIN : who); }
function hostAdd(over, who) { return call('/admin/host-plan/host-add', Object.assign({ contact_name: 'Cass Quiz', trading_name: 'Cass Trivia', mobile: '0491 570 005' }, over || {}), who === undefined ? ADMIN : who); }
function venuesNamed(n) { return DB.vp_venues.filter(function (v) { return v.name === n; }); }
function active(id) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === id && l.status === 'active'; }); }
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function audit(action) { return DB.vp_admin_audit.filter(function (e) { return e.action === action; }); }
function writes() { return LOG.filter(function (l) { return l.method !== 'GET' && l.method !== 'HEAD' && (/\/rest\/v1\//.test(l.url) || /\/auth\/v1\//.test(l.url)); }); }
function noRaw(r) { return !/VP_BILLING_PARENT|23514|42703|check constraint|violates/.test(r.raw); }
function texts() { return LOG.filter(function (l) { return /sms|twilio|messagemedia|send-sms|hook/i.test(l.url); }); }


function sv(path, body, who) { return call(path, body, who === undefined ? HOSTA : who); }
function mails(to) { return sent.filter(function (m) { return (m.to || [])[0] === to; }); }
function tickets(re) { return DB.vp_help_tickets.filter(function (t) { return re.test(t.subject || t.title || ''); }); }
function staffAt(v, uid) { return DB.vp_venue_staff.filter(function (s) { return s.venue_id === v && s.auth_user_id === uid; }); }
function plan(over) { return Object.assign({ games: ['trivia'], team_count: 8, nights: [], price_cents: 8 * 250 }, over || {}); }
var REQN = 0;
function newPub(over) { return Object.assign({ name: 'The Brand New Inn', suburb: 'Mudgeeraba', postcode: '4213', kind: 'pub', contact_name: 'Pat Manager', contact_email: 'Pat@NewInn.example', request_id: U(700 + (++REQN)) }, plan(), over || {}); }
var VPH_SRC = SRC;

(async function () {
  section('1. SWITCHED OFF: the four self-serve routes are the unknown-route 404');
  world(); delete ENV.VPH_HOST_PLAN; LOG = [];
  var offs = [];
  for (var p0 of ['/host-plan/venue-find', '/host-plan/venue-add', '/host-plan/pub-new', '/host-plan/not-our-host']) offs.push(await sv(p0, {}));
  check('VPH_HOST_PLAN unset: venue-find, venue-add, pub-new and not-our-host all answer 404 with nothing read', offs.every(function (r) { return r.status === 404; }) && LOG.length === 0, offs);

  section('2. FIND: the help desk\'s own lookup, a venue\'s NAME only');
  world();
  var nf = await sv('/host-plan/venue-find', { venue: 'Nowhere Hotel', place: 'Tugun' });
  check('not on venueplay: found false, the "add it as a new pub" words, and the host plan rate', nf.status === 200 && nf.body.found === false && /add it as a new pub/.test(nf.body.words) && nf.body.rate_cents === 250, nf.body);
  var fo = await sv('/host-plan/venue-find', { venue: 'Paying Pub', place: '4220' });
  check('a venue with its own account: found by name and postcode, can "own" (it adds its host free), and NOTHING but its name: no id, postcode, code, contact or billing',
    fo.body.found === true && fo.body.name === 'Paying Pub' && fo.body.can === 'own' && JSON.stringify(Object.keys(fo.body).sort()) === '["can","found","name","ok","rate_cents","words"]'
    && !/f-1|4220|owner@|48000000/.test(fo.raw), fo.raw);
  var fc = await sv('/host-plan/venue-find', { venue: 'left01', place: '' });
  check('the own-account words name the button the page shows ("Ask Paying Pub to add me"), never "Add it below" (design pass 12 Dec 2026)',
    fo.body.words === 'Paying Pub runs venueplay on its own account, so it adds you as its host for free (Account > People). Tap Ask Paying Pub to add me and we will email its owner to say you asked.', fo.body.words);
  check('by the code on its TV (any case): the host pub its last host left, can "held" (HQ checks before it goes on)', fc.body.found === true && fc.body.name === 'Left Arms' && fc.body.can === 'held', fc.body);
  var ft = await sv('/host-plan/venue-find', { venue: 'Taken Tavern', place: 'Currumbin' });
  check('a venue another host runs now: can "taken"', ft.body.can === 'taken' && /already has a host/.test(ft.body.words), ft.body);
  var fn = await sv('/host-plan/venue-find', { venue: 'Royal', place: '' });
  check('a partial name finds nothing (never a guess)', fn.body.found === false, fn.body);
  DB.vp_host_accounts.filter(function (h) { return h.id === HA; })[0].status = 'paused';
  var fp = await sv('/host-plan/venue-find', { venue: 'Paying Pub', place: '4220' });
  check('a paused host: refused (403), as every host change is', fp.status === 403, fp);
  world();
  var na = await sv('/host-plan/venue-find', { venue: 'Paying Pub' }, null), nh = await sv('/host-plan/venue-find', { venue: 'Paying Pub' }, STAFFER);
  check('not signed in (401), and a login with no host account (403): nothing found or said', na.status === 401 && nh.status === 403 && !/Paying/.test(na.raw + nh.raw), [na, nh]);
  var lim = []; for (var li = 0; li < 41; li++) lim.push((await sv('/host-plan/venue-find', { venue: 'Paying Pub', place: '4220' })).status);
  check('LIMITED: ' + 40 + ' finds an hour per host, then 429', lim.slice(0, 40).every(function (x) { return x === 200; }) && lim[40] === 429, lim.slice(38));
  world(); HIT_DOWN = /^hpfind:/;
  check('the counter will not answer: refused (fails closed)', (await sv('/host-plan/venue-find', { venue: 'Paying Pub', place: '4220' })).status === 429);

  section('3. ADD a venue that has its own account: never linked, never billed; its owner is told');
  world();
  var ao = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' });
  check('asked_owner: the words say it adds you free from Account > People and we emailed its owner', ao.status === 200 && ao.body.outcome === 'asked_owner' && /Account > People/.test(ao.body.words) && /emailed its owner/.test(ao.body.words), ao.body);
  check('NOTHING of the venue goes to the host: no link, no staff row, no billing change', DB.vp_host_venues.filter(function (l) { return l.venue_id === VPAY; }).length === 0
    && staffAt(VPAY, HOSTA).length === 0 && DB.vp_venues.filter(function (v) { return v.id === VPAY; })[0].host_account_id === null, DB.vp_host_venues);
  var om = mails('owner@paying.example');
  check('ONE email to the owner (the account\'s own contact email): who asked, how to add them free, and that nothing changed', om.length === 1 && om[0].subject === 'A trivia host has asked to be your host on venueplay' && /Quiz Co A/.test(om[0].html) && /Account &gt; People|Account > People/.test(om[0].html) && /nothing has changed at your venue/.test(om[0].html), om.map(function (m) { return m.subject; }));
  var ao2 = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' });
  check('asked again within a month: told we emailed recently, NO second email to the owner', ao2.body.outcome === 'asked_owner' && /recently/.test(ao2.body.words) && mails('owner@paying.example').length === 1, ao2.body);
  var ag = await sv('/host-plan/venue-add', { venue: 'Group Pub', place: '4218' });
  check('a group venue: the same (never linked), and with no owner email HQ gets a ticket instead', ag.body.outcome === 'asked_owner' && DB.vp_host_venues.filter(function (l) { return l.venue_id === VGRP; }).length === 0 && tickets(/Group Pub/).length === 1, [ag.body, DB.vp_help_tickets.map(function (t) { return t.subject; })]);
  var at = await sv('/host-plan/venue-add', Object.assign({ venue: 'Taken Tavern', place: 'Currumbin' }, plan()));
  check('a venue another host runs: refused (409), nothing changed', at.status === 409 && at.body.taken === true && active(VTAKEN).length === 1 && active(VTAKEN)[0].host_id === HB, at);

  section('4. ADD a host pub its last host left: HQ checks first (its players were that venue\'s)');
  world();
  var ah = await sv('/host-plan/venue-add', Object.assign({ venue: 'LEFT01' }, plan()));
  check('held: the "quick check" words, ONE HQ ticket with the price shown, NO link and NO staff row', ah.body.outcome === 'held' && /quick check/.test(ah.body.words)
    && tickets(/Left Arms/).length === 1 && /\$20\.00 a month/.test(tickets(/Left Arms/)[0].message) && active(VLEFT).length === 0 && staffAt(VLEFT, HOSTA).length === 0, [ah.body, DB.vp_help_tickets]);
  var ap = await sv('/host-plan/venue-add', Object.assign({ venue: 'LEFT01' }, plan({ price_cents: 1 })));
  check('a price that is not teams x the rate (the page showed another): 409 with the right price, nothing filed', ap.status === 409 && ap.body.price_cents === 2000 && tickets(/Left Arms/).length === 1, ap.body);

  section('5. A NEW PUB: HQ\'s own Add a pub, made and on the plan; the pub is told, with "This is not our host"');
  world();
  var np0 = await sv('/host-plan/pub-new', newPub({ price_cents: 100 }));
  check('the price must be the one shown (teams x $2.50 a month): 409, nothing made', np0.status === 409 && DB.vp_venues.length === 4, np0.body);
  var npe = await sv('/host-plan/pub-new', newPub({ contact_email: 'nope' }));
  check('no contact email: 400 on that field, nothing made', npe.status === 400 && npe.body.field === 'contact_email' && DB.vp_venues.length === 4, npe.body);
  var np = await sv('/host-plan/pub-new', newPub());
  var made = venuesNamed('The Brand New Inn')[0] || {};
  check('added: ONE new venue billed by THIS host (no own account, no group), on the plan with the games and teams asked', np.status === 200 && np.body.outcome === 'added' && made.host_account_id === HA && !made.founding_id && !made.group_id
    && active(made.id).length === 1 && active(made.id)[0].host_id === HA && active(made.id)[0].team_count === 8 && JSON.stringify(active(made.id)[0].games) === '["trivia"]', [np.body, made]);
  check('the host can run games there (a host-role staff row), and it is a REAL venue in QLD at 4213', staffAt(made.id, HOSTA).length === 1 && staffAt(made.id, HOSTA)[0].role === 'host' && made.postcode === '4213' && made.au_state === 'QLD' && !/^test-/.test(made.slug), [DB.vp_venue_staff, made]);
  var pm = mails('pat@newinn.example');
  var link = /\/not-our-host#t=([A-Za-z0-9_.-]+)"/.exec(pm[0] ? pm[0].html : '');
  check('the pub contact gets ONE email: who added the pub, nothing to pay, and a "This is not our host" button (the token in the fragment, never a query)', pm.length === 1 && pm[0].subject === 'A trivia host has added your venue to venueplay' && /Quiz Co A/.test(pm[0].html) && /This is not our host/.test(pm[0].html) && !!link && !/not-our-host\?/.test(pm[0].html), pm.map(function (m) { return m.subject; }));
  check('HQ gets ONE ticket: the pub, the contact, the price shown, nothing charged', tickets(/Host added a new pub: The Brand New Inn/).length === 1 && /Nothing charged/.test(tickets(/Host added a new pub/)[0].message), DB.vp_help_tickets.map(function (t) { return t.subject; }));
  check('nothing charged: no Stripe call', stripeCalls.length === 0);
  var tw = await sv('/host-plan/pub-new', newPub({ name: 'Paying Pub', suburb: 'Burleigh Heads', postcode: '4220' }));
  check('a "new" pub that is a venue we have (the same name at the same postcode): nothing made or linked, held, and HQ gets the ticket', tw.body.outcome === 'held' && venuesNamed('Paying Pub').length === 1 && tickets(/looks like a venue we have/).length === 1 && DB.vp_host_venues.filter(function (l) { return l.venue_id === VPAY; }).length === 0, tw.body);
  HITS['hpadd:' + HA] = (HITS['hpadd:' + HA] || 0) + 22;   // 13 Dec 2026: 25 a day (was 3); two adds so far, so 22 more fill it to the 24th
  var c2 = await sv('/host-plan/pub-new', newPub({ name: 'Second New Inn' })), c3 = await sv('/host-plan/pub-new', newPub({ name: 'Third New Inn' }));
  check('ABUSE CAP: ' + 25 + ' adds a day per host (a held try counts too), then 429 and nothing made', c2.body.outcome === 'added' && c3.status === 429 && c3.body.cap === true && venuesNamed('Third New Inn').length === 0, [c2.body, c3.body]);

  section('6. "THIS IS NOT OUR HOST": one tap ends the link, takes the host\'s access away, alerts HQ');
  var nt = await call('/host-plan/not-our-host', { t: link && link[1] });
  check('the venue\'s tap: ok, the link ENDED, the host\'s staff row gone, one URGENT HQ ticket', nt.status === 200 && nt.body.ok === true && active(made.id).length === 0 && staffAt(made.id, HOSTA).length === 0
    && tickets(/NOT its host/).length === 1 && tickets(/NOT its host/)[0].priority === 'urgent', [nt.body, DB.vp_host_venues.filter(function (l) { return l.venue_id === made.id; })]);
  var nt2 = await call('/host-plan/not-our-host', { t: link && link[1] });
  check('tapped again: the same answer, nothing more (one ticket)', nt2.status === 200 && JSON.stringify(nt2.body) === JSON.stringify(nt.body) && tickets(/NOT its host/).length === 1, nt2.body);
  var forged = link ? link[1].slice(0, -2) + (link[1].slice(-2) === 'AA' ? 'BB' : 'AA') : 'x.y';
  var nf2 = await call('/host-plan/not-our-host', { t: forged }), nj = await call('/host-plan/not-our-host', { t: 'junk' });
  check('a changed or made-up token: 410, nothing ended', nf2.status === 410 && nj.status === 410, [nf2, nj]);
  var realNow = Date.now; Date.now = function () { return realNow() + 91 * 86400000; };
  var nold = await call('/host-plan/not-our-host', { t: link && link[1] });
  Date.now = realNow;
  check('after 90 days the token has run out (410), and that page never shows a phone number', nold.status === 410 && !/\d{4} \d{4}/.test(nold.raw), nold);

  section('7. THE WORDS AND THE PAGE');
  var page = readFile('venueplay/app/host-plan.html'), noh = readFile('venueplay/not-our-host.html');
  check('the host page has Add a venue (the lookup, then the new pub form), shows the price before the add, and sends it back', /"Add a venue"/.test(page) && /\/host-plan\/venue-find/.test(page) && /\/host-plan\/pub-new/.test(page) && /price_cents: count \* RATE/.test(page) && /Nothing is charged now/.test(page));
  check('the not-our-host page posts only on a TAP (a mail scanner opening the link changes nothing), reads the token from the fragment and wipes it, noindex, no phone number',
    /addEventListener\("click"/.test(noh) && /location\.hash/.test(noh) && /history\.replaceState/.test(noh) && /noindex/.test(noh) && !/\b0[2378][ -]?\d{4}[ -]?\d{4}\b/.test(noh) && !/fetch\([^)]*\)\s*;?\s*\}\)\(\);/.test(noh));
  check('no em or en dash, lowercase venueplay in the new words', !/[–—]/.test(page + noh) && !/VenuePlay/.test(noh));

  section('8. A REAL EMAIL FOR A PLACEHOLDER LOGIN: proven by a code to the new address, set by the Worker (S1, S3)');
  world();
  var PH = U(31), REAL = U(32), PH2 = U(33);
  DB.auth.push({ id: PH, phone: '61491570031', email: 'm491570031.a1b2c3d4e5f6@phone.venueplay.com.au' }, { id: REAL, phone: '61491570032', email: 'real@quiz.example' },
    { id: PH2, phone: '61491570033', email: 'm491570033.ffffffffffff@phone.venueplay.com.au' });
  var r0 = await call('/account/email-start', { email: 'new@quiz.example' }, REAL);
  check('a login with a REAL email: refused (409), its own Auth change is the way, nothing sent', r0.status === 409 && sent.length === 0, r0);
  var s1 = await call('/account/email-start', { email: 'New@Quiz.example' }, PH);
  var cm = mails('new@quiz.example'), code = (/>(\d{6})</.exec(cm[0] ? cm[0].html : '') || [])[1];
  check('a placeholder login: ONE email with a 6-digit code to the NEW address, and a signed start back; the login not changed yet',
    s1.status === 200 && !!s1.body.start && cm.length === 1 && !!code && /phone\.venueplay/.test(DB.auth.filter(function (u) { return u.id === PH; })[0].email), [s1.body, cm.length]);
  var w1 = await call('/account/email-confirm', { start: s1.body.start, code: code === '000000' ? '111111' : '000000' }, PH);
  check('a wrong code: 400, the login not changed', w1.status === 400 && /phone\.venueplay/.test(DB.auth.filter(function (u) { return u.id === PH; })[0].email), w1);
  var o1 = await call('/account/email-confirm', { start: s1.body.start, code: code }, PH2);
  check('another placeholder login using the start (and the right code): refused (410), nothing changed on either', o1.status === 410 && /phone\.venueplay/.test(DB.auth.filter(function (u) { return u.id === PH2; })[0].email), o1);
  var g1 = await call('/account/email-confirm', { start: s1.body.start, code: code }, PH);
  var phNow = DB.auth.filter(function (u) { return u.id === PH; })[0];
  check('the right code: the login\'s email is now the proven address; one audit row on the login with no address or code', g1.status === 200 && phNow.email === 'new@quiz.example'
    && DB.vp_admin_audit.filter(function (a) { return a.action === 'login_email_set_by_code'; }).length === 1 && !/new@quiz|\d{6}/.test(JSON.stringify(DB.vp_admin_audit.filter(function (a) { return a.action === 'login_email_set_by_code'; }).map(function (a) { return a.detail; }))), [g1, phNow]);
  world(); DB.auth.push({ id: PH, phone: '61491570031', email: 'm491570031.a1b2c3d4e5f6@phone.venueplay.com.au' }, { id: REAL, phone: '61491570032', email: 'real@quiz.example' });
  var s2 = await call('/account/email-start', { email: 'real@quiz.example' }, PH);
  var code2 = (/>(\d{6})</.exec((mails('real@quiz.example')[0] || {}).html || '') || [])[1];
  var g2 = await call('/account/email-confirm', { start: s2.body.start, code: code2 }, PH);
  check('an address ANOTHER login has: refused with the same words as any refusal, nothing changed', g2.status === 409 && /couldn't save that email/.test(g2.body.error) && /phone\.venueplay/.test(DB.auth.filter(function (u) { return u.id === PH; })[0].email), g2);
  var s3 = await call('/account/email-start', { email: 'x@phone.venueplay.com.au' }, PH);
  check('a placeholder address is never accepted as the new one', s3.status === 400, s3);
  var tries = []; var s4 = await call('/account/email-start', { email: 'try@quiz.example' }, PH);
  for (var ti = 0; ti < 6; ti++) tries.push((await call('/account/email-confirm', { start: s4.body.start, code: '999999' }, PH)).status);
  check('five tries a start, then gone (410)', JSON.stringify(tries.slice(0, 5)) === '[400,400,400,400,400]' && tries[5] === 410, tries);
  var app = readFile('venueplay/app/vp-about-you.js');
  check('the app treats a phone.venueplay.com.au address as NO email (asked for a real backup, never shown) and changes it only through the Worker\'s code route, never updateUser',
    /var PH_DOMAIN = "phone\.venueplay\.com\.au";/.test(app) && /realEmail\(ctx\.user\.email\)/.test(app) && /var have = realEmail\(/.test(app) && /if \(viaCode\) return byCode\(addr\);/.test(app) && /\/account\/email-start/.test(app) && /\/account\/email-confirm/.test(app));

  section('9. AFTER THE REVIEW OF 12 DEC (review-host-self-serve-12dec.md): M1, S1-S5, N2, N3');
  // M1: asking owners has its own caps, durable and failing closed; the slot is spent BEFORE the send.
  world();
  for (var oi9 = 0; oi9 < 4; oi9++) DB.vp_venues.push({ id: U(150 + oi9), name: 'Own Pub ' + oi9, slug: 'own-pub-' + oi9, postcode: '4220', founding_id: 'f-' + (50 + oi9), group_id: null, host_account_id: null, status: 'active' });
  for (var oj9 = 0; oj9 < 4; oj9++) DB.venueplay_founding.push({ id: 'f-' + (50 + oj9), contact_email: 'owner' + oj9 + '@own.example' });
  var asks9 = []; for (var ok9 = 0; ok9 < 4; ok9++) asks9.push(await sv('/host-plan/venue-add', { venue: 'Own Pub ' + ok9, place: '4220' }));
  var ownMail9 = sent.filter(function (m) { return /@own\.example$/.test((m.to || [])[0] || ''); });
  check('M1: asking owners is capped at ' + 3 + ' a day per host on its OWN durable counter (the 4th is refused, 3 owner emails in all)',
    asks9.slice(0, 3).every(function (r) { return r.body.outcome === 'asked_owner'; }) && asks9[3].status === 429 && asks9[3].body.cap === true && ownMail9.length === 3, [asks9.map(function (r) { return r.status; }), ownMail9.length]);
  world();
  for (var pi9 = 0; pi9 < 7; pi9++) { DB.vp_venues.push({ id: U(160 + pi9), name: 'Pend Pub ' + pi9, slug: 'pend-pub-' + pi9, postcode: '4220', founding_id: 'fp-' + pi9, group_id: null, host_account_id: null, status: 'active' }); DB.venueplay_founding.push({ id: 'fp-' + pi9, contact_email: 'p' + pi9 + '@own.example' }); }
  DB.vp_host_accounts.filter(function (x) { return x.id === HA; })[0].status = 'pending';
  var pend9 = [];
  for (var pd9 = 0; pd9 < 6; pd9++) { if (pd9 === 3) HITS['hpasks:' + HA] = 0; pend9.push((await sv('/host-plan/venue-add', { venue: 'Pend Pub ' + pd9, place: '4220' })).status); }
  check('M1: a host that is NOT Live can ask at most ' + 5 + ' owners in all (the 6th is refused even on a new day)', JSON.stringify(pend9) === '[200,200,200,200,200,429]', pend9);
  world(); HIT_DOWN = /^hpask:/;
  var down9 = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' });
  check('M1: the once-a-month slot cannot be read: counted as asked, NO email (fails closed)', mails('owner@paying.example').length === 0 && /recently/.test(down9.body.words || ''), down9.body);
  world(); HIT_DOWN = /^hpasks:/;
  var down9b = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' });
  check('M1: the day counter cannot be read: refused, no email', down9b.status === 429 && mails('owner@paying.example').length === 0, down9b);
  world();
  var par9 = await Promise.all([sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' }), sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' })]);
  check('M1: two asks for one venue at the same moment send ONE email (the slot is spent before the send)', mails('owner@paying.example').length === 1, par9.map(function (r) { return r.body.words; }));
  // S2 (and d28, 21 Dec: the host's name is never in a subject): the subject is fixed words, the names are escaped only in the HTML.
  world(); DB.vp_venues.push({ id: U(170), name: "The King's Arms & Co", slug: 'kings-arms', postcode: '4220', founding_id: 'fk', group_id: null, host_account_id: null, status: 'active' });
  DB.venueplay_founding.push({ id: 'fk', contact_email: 'king@own.example' }); DB.vp_host_accounts.filter(function (x) { return x.id === HA; })[0].trading_name = "Sam's Quiz & Co";
  await sv('/host-plan/venue-add', { venue: "The King's Arms & Co", place: '4220' });
  var km = mails('king@own.example')[0] || {};
  check('S2/d28: the subject is fixed words (no host name, no &#39; or &amp;), the names escaped only in the HTML', km.subject === 'A trivia host has asked to be your host on venueplay' && /Sam&#39;s Quiz &amp; Co/.test(km.html || ''), km.subject);
  // S1: pub details checked before a cap is spent, in words the page can act on.
  world();
  var bad9 = []; for (var bi9 = 0; bi9 < 3; bi9++) bad9.push(await sv('/host-plan/pub-new', newPub({ postcode: '42' })));
  var good9 = await sv('/host-plan/pub-new', newPub());
  check('S1: a wrong postcode is "Type the pub\'s 4-digit postcode." on the postcode box, three times, and spends NO add: the right one then works',
    bad9.every(function (r) { return r.status === 400 && r.body.field === 'postcode' && r.body.error === "Type the pub's 4-digit postcode."; }) && good9.body.outcome === 'added', [bad9.map(function (r) { return r.body; }), good9.body]);
  var k9 = await sv('/host-plan/pub-new', newPub({ name: 'Another Inn', kind: 'bar' })), sb9 = await sv('/host-plan/pub-new', newPub({ name: 'Another Inn', suburb: '' }));
  check('S1: pub or club, and the suburb, are checked the same way (their own box, nothing spent)', k9.body.field === 'kind' && sb9.body.field === 'suburb' && HITS['hpadd:' + HA] === 1, [k9.body, sb9.body, HITS['hpadd:' + HA]]);
  // S3: the contact the host typed.
  world();
  var own9 = await sv('/host-plan/pub-new', newPub({ contact_email: 'host@test.local' }));
  DB.vp_host_accounts.filter(function (x) { return x.id === HA; })[0].email = 'ann@quizco.example';
  var own9b = await sv('/host-plan/pub-new', newPub({ contact_email: 'Ann@QuizCo.example' }));
  check('S3: the host\'s own address (its host account\'s, any case) is refused as the pub contact, nothing made', own9b.status === 400 && own9b.body.field === 'contact_email' && venuesNamed('The Brand New Inn').length <= 1, [own9.status, own9b]);
  world();
  DB.vp_host_accounts.filter(function (x) { return x.id === HA; })[0].status = 'pending';
  var pn9 = await sv('/host-plan/pub-new', newPub());
  var pt9 = tickets(/Host added a new pub/)[0] || {};
  check('S3: a host that is NOT Live: the pub is made, but the typed contact is NOT emailed; HQ\'s ticket says the contact is unverified and not emailed yet',
    pn9.body.outcome === 'added' && mails('pat@newinn.example').length === 0 && /UNVERIFIED: typed by the host/.test(pt9.message || '') && /NOT emailed yet/.test(pt9.message || ''), [pn9.body, pt9.message]);
  var live9 = await call('/admin/host-plan/host-save', { id: HA, status: 'active' }, ADMIN);
  var live9b = await call('/admin/host-plan/host-save', { id: HA, status: 'active' }, ADMIN);
  check('S3: HQ makes the host Live: the pub contact is emailed then (once, with "This is not our host"); saving again sends nothing more',
    live9.status === 200 && live9.body.pubs_told === 1 && mails('pat@newinn.example').length === 1 && /This is not our host/.test(mails('pat@newinn.example')[0].html) && mails('pat@newinn.example').length === 1, [live9.body, live9b.body]);
  // S4: a half-made pub.
  world();
  FAIL['vp_host_venues:POST'] = 1;
  var rq9 = U(790), h1 = await sv('/host-plan/pub-new', newPub({ request_id: rq9 }));
  var halfT = tickets(/half made/);
  check('S4: the link fails after the venue is made: the host is told to tap again, ONE HQ ticket, and one add counted', h1.status === 503 && h1.body.half === true && halfT.length === 1 && HITS['hpadd:' + HA] === 1, [h1.body, halfT.length]);
  var h2 = await sv('/host-plan/pub-new', newPub({ request_id: rq9 }));
  var made9 = venuesNamed('The Brand New Inn');
  check('S4: the same form again finishes it: the SAME venue, linked once, no second add counted, the pub told and HQ told once',
    h2.body.outcome === 'added' && made9.length === 1 && active(made9[0].id).length === 1 && HITS['hpadd:' + HA] === 1 && mails('pat@newinn.example').length === 1 && tickets(/Host added a new pub/).length === 1, [h2.body, made9.length, HITS['hpadd:' + HA]]);
  var h3 = await sv('/host-plan/pub-new', newPub({ request_id: rq9 }));
  check('S4: and once more: nothing more sent or filed', h3.body.outcome === 'added' && mails('pat@newinn.example').length === 1 && tickets(/Host added a new pub/).length === 1, h3.body);
  // S5: a venue with no payer, or a sample one.
  world();
  DB.vp_venues.push({ id: U(180), name: 'Old Free Pub', slug: 'old-free-pub', postcode: '4220', founding_id: null, group_id: null, host_account_id: null, status: 'active' });
  DB.vp_venues.push({ id: U(181), name: 'Test Quiz Bar', slug: 'test-quiz-bar', postcode: '4220', founding_id: null, group_id: null, host_account_id: HB, status: 'active' });
  var nf9 = await sv('/host-plan/venue-find', { venue: 'Old Free Pub', place: '4220' }), na9 = await sv('/host-plan/venue-add', Object.assign({ venue: 'Old Free Pub', place: '4220' }, plan()));
  var nt9 = await sv('/host-plan/venue-add', Object.assign({ venue: 'Test Quiz Bar', place: '4220' }, plan()));
  check('S5: a venue with no payer on record, and a test venue: never linked, plain words, and the HQ ticket says no payer (never "its last host left")',
    nf9.body.can === 'no_payer' && na9.status === 409 && na9.body.no_payer === true && nt9.body.no_payer === true && active(U(180)).length === 0 && active(U(181)).length === 0
    && tickets(/no payer on record/).length === 2 && tickets(/last host left/).length === 0, [nf9.body, na9.body, nt9.body]);
  // N2: the yearly counter holds when adds come at once.
  world(); HITS['hpaddyear:' + HA] = 299;
  var n2 = await Promise.all([sv('/host-plan/pub-new', newPub({ name: 'Par One Inn' })), sv('/host-plan/pub-new', newPub({ name: 'Par Two Inn' }))]);
  check('N2: two adds at the same moment at 299 of ' + 300 + ': ONE made, the other refused (a durable, atomic counter)', n2.filter(function (r) { return r.body.outcome === 'added'; }).length === 1 && n2.filter(function (r) { return r.body.cap === true; }).length === 1, n2.map(function (r) { return r.body; }));
  section('10. THE RE-REVIEW (R-M1, R-S1, R-S2)');
  world();
  var rid = U(795);
  var rm1 = await sv('/host-plan/pub-new', newPub({ name: 'First Same Id Inn', request_id: rid }));
  var rm2 = await sv('/host-plan/pub-new', newPub({ name: 'Second Same Id Inn', request_id: rid }));
  check('R-M1: the same request id sent with a DIFFERENT pub is refused (never a free new venue): one venue, one link, one contact email',
    rm1.body.outcome === 'added' && rm2.status === 409 && rm2.body.retry_other === true && venuesNamed('Second Same Id Inn').length === 0
    && DB.vp_host_venues.filter(function (l) { return l.host_id === HA && l.status === 'active'; }).length === 1 && mails('pat@newinn.example').length === 1 && HITS['hpadd:' + HA] === 1, [rm1.body, rm2.body]);
  var rm3 = await sv('/host-plan/pub-new', newPub({ name: 'First Same Id Inn', request_id: rid }));
  check('R-M1: the SAME pub again with that id: "on your host plan", nothing new made, no add counted, nothing sent again', rm3.body.outcome === 'added' && venuesNamed('First Same Id Inn').length === 1 && HITS['hpadd:' + HA] === 1 && mails('pat@newinn.example').length === 1, rm3.body);
  world();
  DB.vp_venues.push({ id: U(182), name: 'Old Free Pub', slug: 'old-free-pub', postcode: '4220', founding_id: null, group_id: null, host_account_id: null, status: 'active' });
  for (var ns = 0; ns < 3; ns++) await sv('/host-plan/venue-add', Object.assign({ venue: 'Old Free Pub', place: '4220' }, plan()));
  check('R-S1: asking about a no-payer venue three times files ONE HQ ticket (one per host and venue a month)', tickets(/no payer on record/).length === 1, tickets(/no payer on record/).length);
  world();
  var rfWas = globalThis.fetch, resendDown = true;
  globalThis.fetch = function (u, o) { if (resendDown && /api\.resend\.com/.test(String(u))) return RS(500, {}); return rfWas(u, o); };
  var rs1;
  try { rs1 = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' }); } finally { resendDown = false; }
  var realNow10 = Date.now, t10 = Date.now(); Date.now = function () { return t10 + 60000; };
  var rs2; try { rs2 = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' }); } finally { Date.now = realNow10; globalThis.fetch = rfWas; }
  check('R-S2: the owner email does not go: the host is told so (503), the month\'s slot is NOT spent, and a later try sends it',
    rs1.status === 503 && rs1.body.not_sent === true && /could not email the owner/.test(rs1.body.error) && rs2.body.outcome === 'asked_owner' && mails('owner@paying.example').length === 1, [rs1.body, rs2.body]);
  var rs3 = await sv('/host-plan/venue-add', { venue: 'Paying Pub', place: '4220' });
  check('R-S2: once it has gone, asking again that month sends nothing more', /recently/.test(rs3.body.words || '') && mails('owner@paying.example').length === 1, rs3.body);

  section('11. FINAL RE-CHECK F-M1: sending the old add again never puts back a pub that was taken off');
  world();
  var fr1 = U(796), fa = await sv('/host-plan/pub-new', newPub({ name: 'Undo Inn', request_id: fr1 }));
  var fv = venuesNamed('Undo Inn')[0] || {}, ftok = (/\/not-our-host#t=([A-Za-z0-9_.-]+)"/.exec((mails('pat@newinn.example')[0] || {}).html || '') || [])[1];
  var fn1 = await call('/host-plan/not-our-host', { t: ftok });
  var fr = await sv('/host-plan/pub-new', newPub({ name: 'Undo Inn', request_id: fr1 }));
  check('the pub tapped "This is not our host", then the host sends its old add again: refused (409), NO link, NO staff row, ONE urgent HQ ticket, nothing emailed',
    fa.body.outcome === 'added' && fn1.body.ok === true && fr.status === 409 && fr.body.taken_off === true && active(fv.id).length === 0 && staffAt(fv.id, HOSTA).length === 0
    && tickets(/put back a pub taken off/).length === 1 && tickets(/put back a pub taken off/)[0].priority === 'urgent' && mails('pat@newinn.example').length === 1, [fr.body, active(fv.id)]);
  var fr2 = await sv('/host-plan/pub-new', newPub({ name: 'Undo Inn', request_id: fr1 }));
  check('...and again: the same refusal, still no link, no second ticket', fr2.status === 409 && active(fv.id).length === 0 && tickets(/put back a pub taken off/).length === 1, fr2.body);
  world();
  var fr3 = U(797), fb = await sv('/host-plan/pub-new', newPub({ name: 'Ended Inn', request_id: fr3 }));
  var fe = venuesNamed('Ended Inn')[0] || {}, fl = active(fe.id)[0] || {};
  var fend = await call('/admin/host-plan/venue-end', { link_id: fl.id, reason: 'test', running_ok: true }, ADMIN);
  var fr4 = await sv('/host-plan/pub-new', newPub({ name: 'Ended Inn', request_id: fr3 }));
  check('HQ ended the link, then the host sends its old add again: refused, NO link, NO staff row', fb.body.outcome === 'added' && fend.status === 200 && fr4.status === 409 && active(fe.id).length === 0 && staffAt(fe.id, HOSTA).length === 0, [fend.body, fr4.body]);
  var fr5 = U(798), fc5 = await sv('/host-plan/pub-new', newPub({ name: 'Still On Inn', request_id: fr5 })), fr6 = await sv('/host-plan/pub-new', newPub({ name: 'Still On Inn', request_id: fr5 }));
  check('a pub still on the plan, sent again: "on your host plan", nothing new', fc5.body.outcome === 'added' && fr6.body.outcome === 'added' && venuesNamed('Still On Inn').length === 1 && active(venuesNamed('Still On Inn')[0].id).length === 1, fr6.body);

  var pg9 = readFile('venueplay/app/host-plan.html');
  check('N3 and S4 on the page: a 409 price answer is taken and shown (the host taps again, no new search), and one request id per new-pub form',
    /RATE = j\.price_cents \/ n; pb\._repaint\(\);/.test(pg9) && /var reqId = newRequestId\(\);/.test(pg9) && /request_id: reqId/.test(pg9));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
