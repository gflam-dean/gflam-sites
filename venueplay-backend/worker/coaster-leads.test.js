/* HQ > PROSPECTS > COASTER LEADS, RUN AND NOT WORD-SEARCHED (Dean, 16 Nov 2026, Jobs row 451; migration 214).

   "Coaster packs to venues that have not signed up ... HQ Prospects: a one-tap 'Coasters sent' (date + how many) on
   the prospect; then per venue since that date: players, rounds, how many ticked 'Send me offers from {venue}', how
   many joined venueplay's own list, last played. PLUS a second list 'Played here, no coasters sent' ... sorted by most
   players first ... Before sign-up HQ sees COUNTS only."

   Runs the REAL billing Worker (tools/rig-billing-worker.js, a fake PostgREST that honours offset then limit and
   stops at 1,000 rows a read) through its REAL router, and the REAL HQ files:
     1. POST /admin/coaster/pack: owner or accounts; refusals save nothing; Undo; audited; before migration 214
     2. POST /admin/coaster/leads: counted from the first pack's day, players / rounds / ticked / last played, the
        35-day round window, customers and dismissed or flagged leads left out, the sales line, COUNTS ONLY (no
        mobile, no first name, no email in the answer), vp_coaster_contacts never read, a failed read is an
        error, before 214
     3. packs follow the place: moved by Make it a normal prospect, removed with the coaster venue
     4. the HQ section (venueplay/app/vp-coaster-hq.js) and a prospect's card (vp-prospects-hq.js) against the real Worker

   Run from the repo root:  jsc venueplay-backend/worker/coaster-leads.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 11;

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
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
function be32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function chunk(name, data) { var c = be32(data.length); for (var i = 0; i < 4; i++) c.push(name.charCodeAt(i)); return c.concat(data, [0, 0, 0, 0]); }
function png(w, h) { var b = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]; b = b.concat(chunk('IHDR', be32(w).concat(be32(h), [8, 6, 0, 0, 0])));
  var idat = []; for (var i = 0; i < 20; i++) idat.push((i * 7) & 255); b = b.concat(chunk('IDAT', idat), chunk('IEND', [])); return new Uint8Array(b); }
function dataUrl(type, bytes) { return 'data:' + type + ';base64,' + b64(bytes); }
var LOGO = dataUrl('image/png', png(600, 200));

var AUTH = [], SMS = [], STORE = [], LOG = [];
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  if (u.indexOf('rest.clicksend.com/v3/sms/send') !== -1) { SMS.push(JSON.parse(opts.body)); return RS(200, { data: { messages: [{ status: 'SUCCESS', message_id: 'cs_' + SMS.length }] } }); }
  if (/api\.resend\.com\/emails\/[^/]+\/cancel$/.test(u)) return RS(200, { object: 'email', id: 'x' });
  if (u.indexOf('api.resend.com/emails') !== -1 && method === 'POST') { sent.push(JSON.parse(opts.body)); return RS(200, { id: 're_' + sent.length }); }
  if (u.indexOf('/storage/v1/') !== -1) { if (method === 'POST' && u.indexOf('/object/') !== -1) STORE.push(u); return RS(200, {}); }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  return rigFetch(url, opts);
};
function U(nn) { return '53000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
function C(nn) { return 'c0a57e00-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9), ACCTS = U(8), STAFF = U(7);
var KEY = 'k3y-' + 'abcdefghijklmnopqrstuvwxyz0123456789';
var DAY = 86400000;
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; SMS = []; STORE = []; LOG = [];
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099'; ENV.PROSPECT_AUTOPILOT_KEY = KEY; ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFF, label: 'Helper', role: 'staff' }];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_screen = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = []; DB.vp_coaster_venues = []; DB.vp_coaster_plays = [];
  DB.vp_coaster_optin_venues = []; DB.vp_licensed_venues = [];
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
  return { status: res.status, body: parsed || {} };
}
var AS = function (who) { return { Authorization: 'Bearer ' + who }; };
var AP = { 'X-Autopilot-Key': KEY };
var NTH = 0;
function pbody(o) { var b = { name: 'Prospect Hotel ' + (++NTH), first_name: 'Sam', email: 'sam' + NTH + '@coaster.example', postcode: '4000', entity_type: 'for_profit', send_welcome: false };
  for (var k in (o || {})) b[k] = o[k]; return b; }
function coasterRow(id, kind, name, o) { var r = { id: id, kind: kind, name: name, name_key: vpaCoasterNameKey(name), suburb: null, postcode: null, au_state: null, timezone: null, logo_url: null,
  venue_id: null, switched_at: null, created_at: '2026-11-01T00:00:00.000Z', created_label: null }; for (var k in (o || {})) r[k] = o[k]; DB.vp_coaster_venues.push(r); return r; }
var PLAYN = 0;
function play(board, name, agoMs, finished) { PLAYN++; var t = new Date(Date.now() - agoMs).toISOString();
  DB.vp_coaster_plays.push({ id: 'p1a70000-0000-4000-8000-' + ('000000000000' + PLAYN).slice(-12), board: board, first_name: name, qids: ['a', 'b', 'c', 'd', 'e'],
    code: ('C' + (100000 + PLAYN)).slice(-6), token_hash: new Array(65).join('a'), answers: [], points: 300, correct: 3, ms_total: 9000,
    asked_at: t, started_at: t, finished_at: finished === false ? null : t, night: t.slice(0, 10), week: t.slice(0, 10) }); }
function auditOf(action) { return DB.vp_admin_audit.filter(function (a) { return a.action === action; }); }
function coasterReads() { return LOG.filter(function (l) { return /\/rest\/v1\/vp_coaster_(venues|plays)/.test(l.url); }); }
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }
function nextTick() { return new Promise(function (r) { r(); }); }
function day(agoDays) { return new Date(Date.now() - agoDays * DAY).toISOString(); }
function bday(agoDays) { return new Date(Date.now() + 10 * 3600000 - agoDays * DAY).toISOString().slice(0, 10); }   // a Brisbane date
var CAPN = 0;
function cap(venueId, mobile, agoDays, ticked) { CAPN++; DB.vp_captures.push({ id: 'cap00000-0000-4000-8000-' + ('000000000000' + CAPN).slice(-12), venue_id: venueId, first_name: 'Hidden' + CAPN, mobile: mobile,
  marketing_optin: !!ticked, source: 'coaster', during_game: false, created_at: day(agoDays) }); }
function contact(board, mobile, agoDays) { DB.vp_coaster_contacts.push({ id: newId(), board: board, coaster_venue_id: null, play_id: null, first_name: 'Hidden', mobile: mobile, created_at: day(agoDays) }); }
function pack(board, agoDays, n) { DB.vp_coaster_packs.push({ id: newId(), board: board, sent_on: bday(agoDays), how_many: n, created_at: day(agoDays), created_label: 'Dean' }); }
function missing(re) { var realF = globalThis.fetch; globalThis.fetch = function (url, opts) { if (re.test(String(url))) return RS(404, { code: 'PGRST205', message: 'Could not find the table' }); return realF(url, opts); }; return function () { globalThis.fetch = realF; }; }
function leadsWorld() { world(); DB.vp_captures = []; DB.vp_coaster_contacts = []; DB.vp_coaster_packs = []; }

(async function () {
  section('1. POST /admin/coaster/pack: a pack marked sent (date + how many), and taken back');
  leadsWorld();
  var pr = await call('/admin/prospect', pbody({ name: 'Packed Prospect Inn' }), AS(ADMIN));
  var PV = pr.body.venue.id;
  var r = await call('/admin/coaster/pack', { board: 'v:' + PV, sent_on: bday(3), how_many: 100 }, AS(ADMIN));
  var row = DB.vp_coaster_packs[0] || {};
  check('owner marks a pack sent to a prospect: one row with the board, the date and how many, and who pressed it',
    r.status === 200 && r.body.ok === true && DB.vp_coaster_packs.length === 1 && row.board === 'v:' + PV && row.sent_on === bday(3) && row.how_many === 100 && row.created_label === 'Dean' &&
    r.body.pack.name === 'Packed Prospect Inn', [r, row]);
  var au = auditOf('coaster_pack_sent');
  check('it is audited: the place, the date, how many', au.length === 1 && au[0].target === 'coaster_board:v:' + PV && au[0].detail.how_many === 100 && au[0].detail.sent_on === bday(3), au);
  var r2 = await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 50 }, AS(ACCTS));
  check('accounts can too, and no date means today in Brisbane', r2.status === 200 && DB.vp_coaster_packs.length === 2 && DB.vp_coaster_packs[1].sent_on === bday(0), [r2, DB.vp_coaster_packs[1]]);
  var n0 = DB.vp_coaster_packs.length;
  var st = await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 5 }, AS(STAFF));
  var no = await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 5 }, {});
  check('a staff admin is refused (403) and no login (401), nothing saved', st.status === 403 && no.status === 401 && DB.vp_coaster_packs.length === n0, [st, no]);
  var bads = [
    await call('/admin/coaster/pack', { board: 'x:' + PV, how_many: 5 }, AS(ADMIN)),
    await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 0 }, AS(ADMIN)),
    await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 2.5 }, AS(ADMIN)),
    await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 5, sent_on: bday(-2) }, AS(ADMIN)),
    await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 5, sent_on: '2026-02-30' }, AS(ADMIN))];
  check('a place that is not a board, 0 or 2.5 coasters, a date after today, a date that does not exist: 400 each, "Nothing was saved", nothing saved',
    bads.every(function (b) { return b.status === 400 && /Nothing was saved/.test(b.body.error); }) && DB.vp_coaster_packs.length === n0 &&
    /after today/.test(bads[3].body.error) && /how many coasters/.test(bads[1].body.error), bads.map(function (b) { return [b.status, b.body.error]; }));
  var ghost = await call('/admin/coaster/pack', { board: 'v:' + U(99), how_many: 5 }, AS(ADMIN));
  var ghostC = await call('/admin/coaster/pack', { board: 'c:' + C(99), how_many: 5 }, AS(ADMIN));
  check('a venue or coaster venue that is not there: 404, nothing saved', ghost.status === 404 && ghostC.status === 404 && DB.vp_coaster_packs.length === n0, [ghost, ghostC]);
  DB.vp_licensed_venues.push({ id: 107, name: 'Bodalla Pub', suburb: 'Bodalla', postcode: '2545', au_state: 'NSW', name_key: 'bodalla pub', source: 'venue master list' });
  var lst = await call('/admin/coaster/pack', { board: 'l:107', how_many: 40 }, AS(ADMIN));
  check('a venue on our list can be sent a pack too (board l:<id>)', lst.status === 200 && lst.body.pack.name === 'Bodalla Pub' && DB.vp_coaster_packs.length === n0 + 1, lst);
  var undoId = DB.vp_coaster_packs[1].id;
  var u = await call('/admin/coaster/pack', { id: undoId, undo: true }, AS(ADMIN));
  check('Undo takes that one pack back (the others stay) and is audited', u.status === 200 && DB.vp_coaster_packs.length === n0 && !DB.vp_coaster_packs.some(function (p) { return p.id === undoId; }) &&
    auditOf('coaster_pack_removed').length === 1, [u, DB.vp_coaster_packs]);
  var u2 = await call('/admin/coaster/pack', { id: undoId, undo: true }, AS(ADMIN));
  check('taking back a pack that is gone: 404', u2.status === 404, u2);
  var restore = missing(/\/rest\/v1\/vp_coaster_packs(\?|$)/);
  var pre = await call('/admin/coaster/pack', { board: 'v:' + PV, how_many: 5 }, AS(ADMIN));
  restore();
  check('before migration 214: "Run migration 214" with need_migration 214', pre.status === 503 && /Run migration 214/.test(pre.body.error) && pre.body.need_migration === 214, pre);

  section('2. POST /admin/coaster/leads: packs sent, and played with none sent, counts only');
  leadsWorld();
  var p1 = await call('/admin/prospect', pbody({ name: 'Sent Prospect Hotel' }), AS(ADMIN)); var V1 = p1.body.venue.id;
  var p2 = await call('/admin/prospect', pbody({ name: 'Quiet Prospect Bar' }), AS(ADMIN)); var V2 = p2.body.venue.id;
  DB.vp_venues.forEach(function (v) { if (v.status == null) v.status = 'active'; });
  // V1: pack 10 days ago. Before it: 2 rounds and one phone. After it: rounds by Ana, ana, Ben (one unfinished), phones A, B, C (B ticked; C a second row for A).
  pack('v:' + V1, 10, 100);
  play('v:' + V1, 'Old', 12 * DAY); play('v:' + V1, 'Older', 13 * DAY); cap(V1, '+61400000001', 12, true);
  play('v:' + V1, 'Ana', 5 * DAY); play('v:' + V1, 'ana', 4 * DAY); play('v:' + V1, 'Ben', 2 * DAY, false);
  cap(V1, '+61400000002', 5, false); cap(V1, '+61400000003', 4, true); cap(V1, '+61400000004', 2, false); cap(V1, '+61400000004', 1, false);
  // A coaster venue with two packs (20 and 3 days ago): counted from the first.
  coasterRow(C(1), 'coaster', 'Royal <b>Hotel</b>', { suburb: 'Paddington', postcode: '4064', au_state: 'QLD' });
  pack('c:' + C(1), 20, 200); pack('c:' + C(1), 3, 50);
  play('c:' + C(1), 'Sam', 15 * DAY); play('c:' + C(1), 'Jo', DAY); contact('c:' + C(1), '+61400000011', 15); contact('c:' + C(1), '+61400000012', 1); contact('c:' + C(1), '+61400000013', 25);
  // A pack sent 50 days ago to a venue on our list: rounds are only kept 35 days.
  DB.vp_licensed_venues.push({ id: 107, name: 'Bodalla Pub', suburb: 'Bodalla', postcode: '2545', au_state: 'NSW', name_key: 'bodalla pub', source: 'venue master list' });
  pack('l:107', 50, 30); play('l:107', 'Lee', 2 * DAY); contact('l:107', '+61400000021', 40);
  // A customer that was sent a pack before it signed up: stays, "now a customer".
  DB.vp_venues.push({ id: U(61), name: 'Signed Up Club', postcode: '2000', au_state: 'NSW', founding_id: U(62), status: 'active' });
  DB.venueplay_founding.push({ id: U(62), status: 'card_on_file', stripe_subscription_id: 'sub_1' });
  DB.vp_prospects.push({ venue_id: U(61), created_at: '2026-10-01T00:00:00.000Z' });
  pack('v:' + U(61), 8, 100); play('v:' + U(61), 'Cat', DAY); cap(U(61), '+61400000031', 1, true);
  // NO PACK: a prospect with play, a player-added venue with lots of play, a listed pub, a customer, a dismissed and a flagged lead.
  play('v:' + V2, 'Zed', DAY); cap(V2, '+61400000041', 1, true);
  coasterRow(C(5), 'lead', 'Added Arms', { suburb: 'Fitzroy', au_state: 'VIC', review: 'new' });
  ['Mo', 'Ned', 'Oz', 'Pip'].forEach(function (n, i) { play('c:' + C(5), n, (i + 1) * DAY); });
  contact('c:' + C(5), '+61400000051', 1);
  DB.vp_licensed_venues.push({ id: 108, name: 'Elwood RSL', suburb: 'Elwood', postcode: '3184', au_state: 'VIC', name_key: 'elwood rsl', source: 'venue master list' });
  play('l:108', 'Lee', DAY); play('l:108', 'Max', DAY);
  DB.vp_venues.push({ id: U(63), name: 'Paying Pub', postcode: '4000', au_state: 'QLD', founding_id: U(64), status: 'active' });
  DB.venueplay_founding.push({ id: U(64), status: 'card_on_file', stripe_subscription_id: 'sub_2' });
  play('v:' + U(63), 'Cus', DAY); cap(U(63), '+61400000061', 1, true);
  coasterRow(C(6), 'lead', 'Not A Pub', { review: 'dismissed' }); play('c:' + C(6), 'X', DAY);
  coasterRow(C(7), 'lead', 'Rude Name', { lead_status: 'flagged' }); play('c:' + C(7), 'Y', DAY);
  var L = await call('/admin/coaster/leads', {}, AS(ADMIN));
  var sent = L.body.sent || [], un = L.body.unprompted || [];
  var by = function (list, b) { return list.filter(function (x) { return x.board === b; })[0] || null; };
  var s1 = by(sent, 'v:' + V1) || {};
  check('answers ok with both lists', L.status === 200 && L.body.ok === true && Array.isArray(sent) && Array.isArray(un), L);
  check('a prospect with a pack: counted from the pack\'s day: 3 players (4 phones less one twice), 2 rounds finished, 1 ticked "Send me offers", last played 1 day ago',
    s1.status === 'prospect' && s1.players === 3 && s1.rounds === 2 && s1.ticked === 1 && s1.first_sent_on === bday(10) && s1.coasters === 100 &&
    Math.abs(Date.parse(s1.last_played_at) - (Date.now() - DAY)) < 60000, s1);
  check('players is the larger of different phones and different first names (2 names here, 3 phones)', s1.players === 3, s1);
  check('venueplay\'s own list is null ("not asked") while the coaster does not ask it', s1.venueplay_list === null && L.body.asks_venueplay === false, s1);
  check('the sales line: "At least 3 of your customers played Coaster Trivia at Sent Prospect Hotel, and 1 asked to hear from you." (players is a floor: two Sams are one name)',
    s1.sales_line === 'At least 3 of your customers played Coaster Trivia at Sent Prospect Hotel, and 1 asked to hear from you.', s1.sales_line);
  var s2 = by(sent, 'c:' + C(1)) || {};
  check('a coaster venue with two packs: counted from the FIRST, both packs listed, coasters added up; 2 players (different first names in its rounds since); ticked null: it cannot be asked',
    s2.status === 'coaster' && s2.first_sent_on === bday(20) && s2.packs.length === 2 && s2.coasters === 250 && s2.players === 2 && s2.rounds === 2 && s2.ticked === null &&
    s2.sales_line === 'At least 2 of your customers played Coaster Trivia at Royal <b>Hotel</b>.', s2);
  var s3 = by(sent, 'l:107') || {};
  check('a pack older than 35 days: rounds counted from 35 days ago (rounds_from), named from our list', s3.status === 'listed' && s3.name === 'Bodalla Pub' && s3.rounds === 1 && s3.players === 1 &&
    s3.rounds_from === new Date(Date.now() + 10 * 3600000 - 35 * DAY).toISOString().slice(0, 10), s3);
  var s4 = by(sent, 'v:' + U(61)) || {};
  check('a venue that signed up after its pack stays on the sent list as "customer" (the pack worked)', s4.status === 'customer' && s4.players === 1, s4);
  check('sent list: most players first', sent.map(function (x) { return x.players; }).join(',') === sent.map(function (x) { return x.players; }).sort(function (a, b) { return b - a; }).join(','), sent.map(function (x) { return [x.name, x.players]; }));
  check('played with none sent: the prospect, the player-added venue and the listed pub, most players first (4, 2, 1)',
    un.length === 3 && un[0].board === 'c:' + C(5) && un[0].players === 4 && un[0].status === 'added' && un[1].board === 'l:108' && un[1].players === 2 && un[2].board === 'v:' + V2 && un[2].ticked === 1,
    un.map(function (x) { return [x.board, x.name, x.players, x.status]; }));
  check('never on either list: a customer with no pack, a lead marked not a venue, a flagged lead', !by(un, 'v:' + U(63)) && !by(sent, 'v:' + U(63)) && !by(un, 'c:' + C(6)) && !by(un, 'c:' + C(7)), un);
  var J = JSON.stringify(L.body);
  check('COUNTS ONLY: not one mobile, no player\'s first name, no email in the answer', J.indexOf('+614') === -1 && J.indexOf('0400') === -1 && !/"(mobile|first_name|email)"/.test(J) &&
    ['Ana', 'Ben', 'Sam', 'Jo"', 'Mo"', 'Hidden', 'Zed'].every(function (n) { return J.indexOf(n) === -1; }), J.slice(0, 600));
  var Ls = await call('/admin/coaster/leads', {}, AS(STAFF)), Ln = await call('/admin/coaster/leads', {}, {});
  check('staff refused (403), no login refused (401)', Ls.status === 403 && Ln.status === 401, [Ls.status, Ln.status]);
  var restore2 = missing(/\/rest\/v1\/vp_coaster_packs(\?|$)/);
  var Lpre = await call('/admin/coaster/leads', {}, AS(ADMIN));
  restore2();
  check('before migration 214: still answers the played-with-none-sent list, with need_migration 214', Lpre.status === 200 && Lpre.body.need_migration === 214 && (Lpre.body.sent || []).length === 0 &&
    (Lpre.body.unprompted || []).length >= 3 && /Run migration 214/.test(Lpre.body.packs_note), Lpre.body);
  check('venueplay\'s own coaster contacts (migration 198, write-only) are never read: not one request to vp_coaster_contacts',
    !LOG.some(function (l) { return /\/rest\/v1\/vp_coaster_contacts/.test(l.url); }) && DB.vp_coaster_contacts.length > 0, LOG.filter(function (l) { return /coaster_contacts/.test(l.url); }));
  var restore4 = missing(/\/rest\/v1\/vp_captures(\?|$)/);
  var Lf = await call('/admin/coaster/leads', {}, AS(ADMIN));
  restore4();
  check('a read that fails is an error, never a short list', Lf.status === 502 && /Try again/.test(Lf.body.error), Lf);

  section('3. Packs follow the place: made a normal prospect, or removed');
  leadsWorld();
  coasterRow(C(10), 'coaster', 'Moving Tavern', { postcode: '4000', au_state: 'QLD' });
  pack('c:' + C(10), 4, 100); play('c:' + C(10), 'Al', DAY);
  var mv = await call('/admin/prospect', pbody({ name: 'Moving Tavern', coaster_id: C(10) }), AS(ADMIN));
  var NV = mv.body.venue && mv.body.venue.id;
  check('made a normal prospect: its pack moves with its board to v:<the new venue>', mv.status === 200 && DB.vp_coaster_packs.length === 1 && DB.vp_coaster_packs[0].board === 'v:' + NV, [mv.status, DB.vp_coaster_packs]);
  DB.vp_venues.forEach(function (v) { if (v.status == null) v.status = 'active'; });
  var L3 = await call('/admin/coaster/leads', {}, AS(ADMIN));
  check('and it is still on the sent list, now as the prospect', (L3.body.sent || []).length === 1 && L3.body.sent[0].board === 'v:' + NV && L3.body.sent[0].status === 'prospect', L3.body);
  coasterRow(C(11), 'coaster', 'Going Hotel', { postcode: '4000', au_state: 'QLD' });
  pack('c:' + C(11), 2, 60);
  var rm = await call('/admin/coaster/remove', { id: C(11) }, AS(ADMIN));
  check('a coaster venue removed: its packs go with it, nobody else\'s', rm.status === 200 && !DB.vp_coaster_packs.some(function (p) { return p.board === 'c:' + C(11); }) && DB.vp_coaster_packs.length === 1, [rm, DB.vp_coaster_packs]);

  section('4. HQ: Coaster leads in the Sales > Coaster tab (vp-coaster-hq.js) and Coasters sent on a prospect\'s card');
  leadsWorld();
  var p4 = await call('/admin/prospect', pbody({ name: 'Card <i>Prospect</i>' }), AS(ADMIN)); var V4 = p4.body.venue.id;
  DB.vp_venues.forEach(function (v) { if (v.status == null) v.status = 'active'; });
  pack('v:' + V4, 6, 100); play('v:' + V4, 'Ana', DAY); cap(V4, '+61400000071', 1, true);
  coasterRow(C(20), 'lead', 'Hot <b>Lead</b> Arms', { suburb: 'Tugun', au_state: 'QLD', review: 'new' });
  play('c:' + C(20), 'Bo', DAY); play('c:' + C(20), 'Cy', DAY); contact('c:' + C(20), '+61400000072', 1);
  var PANE = readFile('venueplay/app/vp-coaster-hq.js'), PROS = readFile('venueplay/app/vp-prospects-hq.js');
  var API = 'https://api.venueplay.com.au';
  function mk(id) { return { id: id || '', value: '', innerHTML: '', textContent: '', hidden: false, className: '', disabled: false, kids: [], ls: {},
    appendChild: function (c) { this.kids.push(c); if (c.id) ELS[c.id] = c; if (c.id === 'coasterHq') ELS.cqBody = mk('cqBody'); return c; },
    insertBefore: function (c) { return this.appendChild(c); }, querySelector: function () { return null; }, setAttribute: function () {}, getAttribute: function () { return null; },
    addEventListener: function (t, f) { this.ls[t] = f; }, focus: function () { FOCUS.push(this.id); }, scrollIntoView: function () { SCROLL.push(this.id); } }; }
  var ELS = {}, FOCUS = [], SCROLL = [], CALLS = [], ASKED = [], CLIP = [];
  ELS.paneProspects = mk('paneProspects'); ELS.paneCoaster = mk('paneCoaster'); ELS.hqNav = mk('hqNav'); ELS.paneVenues = mk('paneVenues'); ELS.paneVenues.parentNode = ELS.paneProspects;
  ['cqPackForm', 'cqPackDate', 'cqPackN', 'cqPackMsg', 'cqMsg'].forEach(function (id) { ELS[id] = mk(id); });
  var W = { VP: { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } },
    setTimeout: function () {}, CustomEvent: function () {}, vpAsk: function (q) { ASKED.push(q); return Promise.resolve(true); },
    navigator: { clipboard: { writeText: function (t) { CLIP.push(t); return Promise.resolve(); } } },
    fetch: function (url, opts) { var path = String(url).replace(API, ''); CALLS.push({ path: path, body: JSON.parse(opts.body) });
      return _d.fetch(req(path, JSON.parse(opts.body), opts.headers), ENV).then(function (res) {
        return { status: res.status, ok: res.status >= 200 && res.status < 300, json: function () { return Promise.resolve(res.body ? JSON.parse(res.body) : {}); } }; }); } };
  W.document = { readyState: 'complete', getElementById: function (id) { return ELS[id] || null; }, createElement: function () { return mk(''); }, addEventListener: function () {}, dispatchEvent: function () {} };
  (new Function('window', PANE))(W);
  await W.VPCoaster.load();
  var H = ELS.cqBody.innerHTML;
  check('opening Prospects asks for both /admin/coaster/list and /admin/coaster/leads and draws Coaster leads first',
    CALLS.some(function (c) { return c.path === '/admin/coaster/list'; }) && CALLS.some(function (c) { return c.path === '/admin/coaster/leads'; }) &&
    H.indexOf('Coaster leads') !== -1 && H.indexOf('Coaster leads') < H.indexOf('Coaster venues (no emails)'), [CALLS.map(function (c) { return c.path; }), H.slice(0, 300)]);
  check('both lists with their counts: "Coasters sent 1" and "Played here, no coasters sent 1"', /Coasters sent <span class="mono">1<\/span>/.test(H) && /Played here, no coasters sent <span class="mono">1<\/span>/.test(H), H);
  check('a sent card: the pack (date and how many) with Undo, Players / Rounds / Asked for offers / Joined venueplay\'s list / Last played, and the sales line with Copy',
    new RegExp('Sent ' + W.VPCoaster._t.dayText(bday(6)) + ': <b>100 coasters</b> <button type="button" class="mini cqundo" data-cq-unpack="').test(H) &&
    /<span class="cqk">Players<\/span><b>at least 1 player<\/b>/.test(H) && /<span class="cqk">Asked for offers<\/span><b>1<\/b>/.test(H) && /Joined venueplay&#39;s list<\/span><b>Not asked<\/b>/.test(H) &&
    /Last played<\/span><b>[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}<\/b>/.test(H) && /At least 1 of your customers played Coaster Trivia at Card &lt;i&gt;Prospect&lt;\/i&gt;, and 1 asked to hear from you\./.test(H) &&
    new RegExp('data-cq-copy="v:' + V4 + '">Copy<').test(H), H);
  check('a venue with no account says "Not asked" for offers, and its card has a pink Coasters sent button',
    /Asked for offers<\/span><b>Not asked<\/b><span class="cqsn">no venueplay account<\/span>/.test(H) &&
    new RegExp('class="btn pink" data-cq-pack="c:' + C(20) + '" data-cq-name="Hot &lt;b&gt;Lead&lt;/b&gt; Arms">Coasters sent<').test(H), H);
  check('names are escaped; no mobile and no player first name anywhere in the pane', H.indexOf('<b>Lead</b>') === -1 && H.indexOf('<i>Prospect') === -1 && H.indexOf('+614') === -1 &&
    ['Ana', '>Bo<', '>Cy<', 'Hidden'].every(function (n) { return H.indexOf(n) === -1; }));
  check('no em dashes, venueplay lowercase, nothing under 15px in the new styles', !/—/.test(PANE) && !/VenuePlay/.test(H) &&
    !/font-size:(1[0-4]|[0-9])(\.\d+)?px/.test(PANE.slice(PANE.indexOf('var CSS ='), PANE.indexOf('function mount('))), null);
  // Coasters sent: the form opens at the top of Coaster leads with today's date and the last count, then Save posts it.
  var cqClick = ELS.coasterHq.ls.click;
  function btn(attrs) { return { target: { closest: function () { return { id: attrs.id || '', disabled: false, textContent: '', getAttribute: function (k) { return attrs[k] == null ? null : attrs[k]; } }; } } }; }
  cqClick(btn({ 'data-cq-pack': 'c:' + C(20), 'data-cq-name': 'Hot <b>Lead</b> Arms' }));
  await nextTick();
  var HF = ELS.cqBody.innerHTML;
  check('Coasters sent opens one form: "Coasters sent to <name>", the date (today, nothing after today) and how many (the last pack\'s 100), then focuses how many',
    /id="cqPackForm"/.test(HF) && /Coasters sent to Hot &lt;b&gt;Lead&lt;\/b&gt; Arms/.test(HF) && new RegExp('id="cqPackDate" value="' + bday(0) + '" max="' + bday(0) + '"').test(HF) &&
    /id="cqPackN"[^>]*value="100"/.test(HF) && FOCUS.indexOf('cqPackN') !== -1 && SCROLL.indexOf('cqPackForm') !== -1, HF.slice(0, 900));
  ELS.cqPackDate.value = bday(1); ELS.cqPackN.value = '75';
  CALLS.length = 0;
  await W.VPCoaster._t.packSave({ disabled: false, textContent: 'Save' });
  check('Save posts /admin/coaster/pack with the board, the date and how many, and the pack is in the database', CALLS[0] && CALLS[0].path === '/admin/coaster/pack' &&
    CALLS[0].body.board === 'c:' + C(20) && CALLS[0].body.sent_on === bday(1) && CALLS[0].body.how_many === 75 &&
    DB.vp_coaster_packs.some(function (p) { return p.board === 'c:' + C(20) && p.how_many === 75; }), CALLS);
  var H2 = ELS.cqBody.innerHTML;
  check('then it reloads: the form is closed, "75 coasters to Hot ... saved.", and that venue moved to Coasters sent', !/id="cqPackForm"/.test(H2) && /75 coasters to Hot &lt;b&gt;Lead&lt;\/b&gt; Arms on [A-Z][a-z]{2} \d+ [A-Z][a-z]{2} saved\./.test(H2) &&
    /Coasters sent <span class="mono">2<\/span>/.test(H2) && /Played here, no coasters sent <span class="mono">0<\/span>/.test(H2), H2.slice(0, 900));
  ELS.cqPackN.value = '0';
  cqClick(btn({ 'data-cq-pack': 'v:' + V4, 'data-cq-name': 'x' })); await nextTick(); ELS.cqPackN.value = '0'; CALLS.length = 0;
  await W.VPCoaster._t.packSave({ disabled: false, textContent: 'Save' });
  check('Save with no number says so and posts nothing', CALLS.length === 0 && /Type how many coasters/.test(ELS.cqPackMsg.textContent), [CALLS, ELS.cqPackMsg.textContent]);
  cqClick(btn({ id: 'cqPackCancel' }));
  check('Cancel closes the form', !/id="cqPackForm"/.test(ELS.cqBody.innerHTML));
  var packId = DB.vp_coaster_packs.filter(function (p) { return p.board === 'c:' + C(20); })[0].id;
  await W.VPCoaster._t.unpack({ disabled: false }, packId);
  check('Undo asks first on the page, then takes the pack back', ASKED.length === 1 && /Take back this coaster pack/.test(ASKED[0]) && !DB.vp_coaster_packs.some(function (p) { return p.id === packId; }) &&
    /The pack is taken back\./.test(ELS.cqBody.innerHTML), ASKED);
  cqClick(btn({ 'data-cq-copy': 'v:' + V4 })); await nextTick();
  check('Copy puts the sales line on the clipboard', CLIP.length === 1 && CLIP[0] === 'At least 1 of your customers played Coaster Trivia at Card <i>Prospect</i>, and 1 asked to hear from you.', CLIP);
  // Follow-up 7 Dec 2026 (main 1181 (e)): coaster players are a floor (different first names), so every players number says "at least".
  var AL = W.VPCoaster._t.atLeast;
  check('players say "at least N players" (12), "at least 1 player" (1), and none is "0 players", never "at least 0"',
    AL(12) === 'at least 12 players' && AL(1) === 'at least 1 player' && AL(0) === '0 players' && AL(undefined) === '0 players', [AL(12), AL(1), AL(0)]);
  check('no card in Coaster leads shows a bare players number: every Players box says "at least"',
    (H.match(/<span class="cqk">Players<\/span><b>[^<]*<\/b>/g) || []).length >= 2 &&
    (H.match(/<span class="cqk">Players<\/span><b>[^<]*<\/b>/g) || []).every(function (x) { return /<b>(at least \d+ players?|0 players)<\/b>/.test(x); }), H.match(/<span class="cqk">Players<\/span><b>[^<]*<\/b>/g));
  check('every sales line in the pane starts "At least"', (H.match(/class="cqsl">[^<]*/g) || []).length >= 1 && (H.match(/class="cqsl">[^<]*/g) || []).every(function (x) { return /class="cqsl">At least \d+ of your customers played Coaster Trivia at /.test(x); }), H.match(/class="cqsl">[^<]*/g));
  // The prospect's own card (vp-prospects-hq.js): a Coasters sent button that opens the same form for v:<its id>.
  (new Function('window', PROS))(W);
  var T = W.VPProspects && W.VPProspects._t;
  var card = T.cardHtml({ venue_id: V4, name: 'Card <i>Prospect</i>', status: 'not_signed_in', flag: null, days_since_setup: 2, created_at: day(2) });
  var done = T.cardHtml({ venue_id: V4, name: 'Card', status: 'card_added', days_since_setup: 2, created_at: day(2) });
  check('a prospect\'s card has "Coasters sent"; a card-added one does not', new RegExp('data-pr-coasters="' + V4 + '">Coasters sent<').test(card) && done.indexOf('data-pr-coasters') === -1, [card.slice(0, 2000), T.statusLabel]);
  T.S.byId[V4] = { venue_id: V4, name: 'Card <i>Prospect</i>' };
  T.onClick({ target: { closest: function () { return { hasAttribute: function (k) { return k === 'data-pr-coasters'; }, getAttribute: function (k) { return k === 'data-pr-coasters' ? V4 : null; } }; } } });
  await nextTick();
  check('pressing it opens the Coaster leads form for that prospect', /Coasters sent to Card &lt;i&gt;Prospect&lt;\/i&gt;/.test(ELS.cqBody.innerHTML) && W.VPCoaster._t.S.packFor.board === 'v:' + V4, W.VPCoaster._t.S.packFor);

  section('5. HQ numbers truth: a test venue or a house venue is never a coaster lead (row 616 rule)');
  leadsWorld();
  var tn = await call('/admin/prospect', pbody({ name: 'Test Bar Coasters' }), AS(ADMIN)); var TV = tn.body.venue && tn.body.venue.id;
  var mk5 = await call('/admin/prospect', pbody({ name: 'Marked Tavern' }), AS(ADMIN)); var MV = mk5.body.venue && mk5.body.venue.id;
  var hs = await call('/admin/prospect', pbody({ name: 'Our Own Bar' }), AS(ADMIN)); var HV = hs.body.venue && hs.body.venue.id;
  var rl = await call('/admin/prospect', pbody({ name: 'Real Lead Hotel' }), AS(ADMIN)); var RV = rl.body.venue && rl.body.venue.id;
  DB.vp_venues.forEach(function (v) { if (v.status == null) v.status = 'active'; });
  DB.vp_admin_audit.push({ id: 9001, action: 'venue_marked_test', target: 'venue:' + MV, created_at: day(1) });
  DB.vp_admin_audit.push({ id: 9002, action: 'venue_marked_house', target: 'venue:' + HV, created_at: day(1) });
  [TV, MV, HV, RV].forEach(function (id) { play('v:' + id, 'Pat', DAY); play('v:' + id, 'Lee', DAY); });
  pack('v:' + TV, 3, 50); pack('v:' + HV, 3, 50); pack('v:' + RV, 3, 50);
  var L5 = await call('/admin/coaster/leads', {}, AS(ADMIN));
  var boards5 = (L5.body.sent || []).concat(L5.body.unprompted || []).map(function (x) { return x.board; });
  check('a test-named venue, a venue marked test and a house venue are on neither list; a real prospect still is',
    L5.status === 200 && boards5.indexOf('v:' + TV) === -1 && boards5.indexOf('v:' + MV) === -1 && boards5.indexOf('v:' + HV) === -1 &&
    (L5.body.sent || []).length === 1 && L5.body.sent[0].board === 'v:' + RV && L5.body.sent[0].players === 2 && (L5.body.unprompted || []).length === 0, L5.body);
  DB.vp_admin_audit.push({ id: 9003, action: 'venue_unmarked_test', target: 'venue:' + MV, created_at: day(0) });
  var L5b = await call('/admin/coaster/leads', {}, AS(ADMIN));
  check('unmarked again: it comes back as a lead (played here, no coasters sent)',
    (L5b.body.unprompted || []).some(function (x) { return x.board === 'v:' + MV && x.players === 2; }), L5b.body);
  var realF5 = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_admin_audit\?/.test(String(url)) && (!opts || !opts.method || opts.method === 'GET')) return RS(500, { message: 'down' }); return realF5(url, opts); };
  var L5c = await call('/admin/coaster/leads', {}, AS(ADMIN));
  globalThis.fetch = realF5;
  check('the test marks unreadable: an error and no list, never a list with our own bars in it', L5c.status === 502 && !L5c.body.sent && !L5c.body.unprompted, L5c);

  section('6. Coasters go to Sales > Coaster, not Support (Dean, 11 Dec 2026): POST /admin/coaster/alerts and the "New since you last looked" strip');
  leadsWorld();
  function alertRow(id, board, night, agoMin, d) { DB.vp_admin_audit.push({ id: id, action: 'coaster_play_alert', target: 'coaster-play:' + board + ':' + night,
    detail: Object.assign({ board: board, night: night, players: 2, clock: '19:34' }, d), created_at: new Date(Date.now() - agoMin * 60000).toISOString() }); }
  alertRow(7001, 'l:11322', '2026-12-07', 300, { lead: true, name: 'Country Club <b>Hotel</b>', suburb: 'Dalby' });
  alertRow(7002, 'l:6707', '2026-12-09', 120, { lead: true, name: 'Labrador AFL Sports Club Inc', suburb: 'Labrador', players: 3, clock: '16:07' });
  alertRow(7003, 'l:6707', '2026-12-09', 121, { lead: true, name: 'Labrador AFL Sports Club Inc', suburb: 'Labrador' });   // a race: same pub, same night
  alertRow(7004, 'l:500', '2026-12-10', 60, { lead: false, name: 'Prospect Arms', suburb: 'Tugun', venue_id: U(55) });
  DB.vp_admin_audit.push({ id: 7005, action: 'coaster_play_push', target: 'coaster-play:l:6707:2026-12-09', detail: {}, created_at: day(0) });
  var A0 = await call('/admin/coaster/alerts', {}, AS(STAFF));
  check('a staff login is refused (owner and accounts only, as every coaster route)', A0.status === 403 && !A0.body.alerts, A0);
  var A1 = await call('/admin/coaster/alerts', {}, AS(ADMIN));
  check('owner: every alert of the last 30 days, newest first, one per pub per night, all new before any Seen',
    A1.status === 200 && A1.body.new_count === 3 && A1.body.alerts.map(function (a) { return a.board + '/' + a.night; }).join() === 'l:500/2026-12-10,l:6707/2026-12-09,l:11322/2026-12-07', A1.body);
  var lab = A1.body.alerts[1] || {};
  check('...each says the pub, suburb, players, time and new lead or prospect, and nothing about any player',
    lab.name === 'Labrador AFL Sports Club Inc' && lab.suburb === 'Labrador' && lab.players === 3 && lab.clock === '16:07' && lab.lead === true && A1.body.alerts[0].lead === false &&
    Object.keys(lab).sort().join() === 'at,board,clock,lead,name,night,players,suburb' && !/first_name|mobile|venue_id/.test(JSON.stringify(A1.body)), A1.body.alerts);
  check('reading writes nothing', auditOf('coaster_alerts_seen').length === 0);
  var A2 = await call('/admin/coaster/alerts', { seen: true }, AS(ADMIN));
  var seenRows = auditOf('coaster_alerts_seen');
  check('Seen: nothing new for this login, one audit row for this login up to the newest alert, the recent list still there',
    A2.status === 200 && A2.body.new_count === 0 && A2.body.alerts.length === 0 && A2.body.recent.length === 3 && seenRows.length === 1 && seenRows[0].target === 'admin:' + ADMIN &&
    seenRows[0].detail.upto === DB.vp_admin_audit.filter(function (a) { return a.id === 7004; })[0].created_at && seenRows[0].actor_label === 'Dean', [A2.body, seenRows]);
  var A3 = await call('/admin/coaster/alerts', {}, AS(ACCTS));
  check('"you last looked" is per login: accounts still sees all three as new', A3.status === 200 && A3.body.new_count === 3, A3.body);
  alertRow(7006, 'l:11322', '2026-12-11', 1, { lead: true, name: 'Country Club Hotel', suburb: 'Dalby' });
  var A4 = await call('/admin/coaster/alerts', {}, AS(ADMIN));
  check('a newer round after Seen is new again (one), for the owner', A4.body.new_count === 1 && A4.body.alerts[0].night === '2026-12-11', A4.body);
  var A5 = await call('/admin/coaster/alerts', { seen: true }, AS(ADMIN)); await call('/admin/coaster/alerts', { seen: true }, AS(ADMIN));
  check('Seen twice with nothing new writes one more row, not two', A5.body.new_count === 0 && auditOf('coaster_alerts_seen').length === 2, auditOf('coaster_alerts_seen'));
  var realF6 = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_admin_audit\?/.test(String(url)) && (!opts || !opts.method || opts.method === 'GET')) return RS(500, { message: 'down' }); return realF6(url, opts); };
  var A6 = await call('/admin/coaster/alerts', {}, AS(ADMIN));
  globalThis.fetch = realF6;
  check('alerts unreadable: an error, never "nothing new"', A6.status === 502 && !A6.body.alerts && A6.body.new_count === undefined, A6);
  // HQ: the strip, the tab's red count (before the tab is opened), Seen.
  alertRow(7007, 'l:42', '2026-12-11', 0.5, { lead: true, name: 'Jacobs <i>Well</i> Hotel', suburb: 'Jacobs <b>Well</b>', players: 1, clock: '20:05' });
  var ELS6 = {}, CALLS6 = [], DOCL6 = {};
  function mk6(id) { return { id: id || '', value: '', innerHTML: '', textContent: '', hidden: false, className: '', disabled: false, kids: [], ls: {}, attrs: {},
    appendChild: function (c) { this.kids.push(c); if (c.id) ELS6[c.id] = c; if (c.id === 'coasterHq') ELS6.cqBody = mk6('cqBody'); return c; },
    insertBefore: function (c) { return this.appendChild(c); }, querySelector: function (q) { return q === '.tabcount' ? (this.kids.filter(function (k) { return /tabcount/.test(k.className); })[0] || null) : null; },
    setAttribute: function (k, v) { this.attrs[k] = v; }, getAttribute: function (k) { return this.attrs[k] == null ? null : this.attrs[k]; },
    addEventListener: function (t, f) { this.ls[t] = f; }, focus: function () {}, scrollIntoView: function () {} }; }
  ELS6.paneCoaster = mk6('paneCoaster'); ELS6.hqNav = mk6('hqNav'); ELS6.cqTab = mk6('cqTab'); ELS6.cqTab.hidden = true;
  var W6 = { VP: { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } },
    setTimeout: function () {}, CustomEvent: function () {}, vpAsk: function () { return Promise.resolve(true); },
    fetch: function (url, opts) { var path = String(url).replace(API, ''); CALLS6.push({ path: path, body: JSON.parse(opts.body) });
      return _d.fetch(req(path, JSON.parse(opts.body), opts.headers), ENV).then(function (res) {
        return { status: res.status, ok: res.status >= 200 && res.status < 300, json: function () { return Promise.resolve(res.body ? JSON.parse(res.body) : {}); } }; }); } };
  W6.document = { readyState: 'complete', getElementById: function (id) { return ELS6[id] || null; }, createElement: function () { return mk6(''); }, addEventListener: function (t, f) { DOCL6[t] = f; }, dispatchEvent: function () {} };
  (new Function('window', PANE))(W6);
  DOCL6['vp-prospects']();
  for (var w6 = 0; w6 < 30; w6++) await nextTick();
  var badge = ELS6.cqTab.kids.filter(function (k) { return /tabcount/.test(k.className); })[0];
  check('when the prospects list arrives the Coaster tab turns on AND its red count loads, before anybody opens it (one new: the newest after Seen)',
    ELS6.cqTab.hidden === false && CALLS6.length === 1 && CALLS6[0].path === '/admin/coaster/alerts' && !!badge && badge.className === 'hdbadge tabcount' && badge.textContent === '1' && badge.hidden === false, [CALLS6, badge]);
  await W6.VPCoaster.load();
  var H6 = ELS6.cqBody.innerHTML;
  check('opening the tab: "New since you last looked 1" at the very top, before Coaster leads', H6.indexOf('New since you last looked <span class="mono">1</span>') === 0 + H6.indexOf('New since you last looked') &&
    H6.indexOf('New since you last looked') < H6.indexOf('Coaster leads') && H6.indexOf('<div class="cqh2">New since you last looked') === 0, H6.slice(0, 400));
  check('the row: pub (escaped), suburb, "New lead", "at least 1 player", the night and time, and a Seen button',
    /Jacobs &lt;i&gt;Well&lt;\/i&gt; Hotel <span class="cqsn">Jacobs &lt;b&gt;Well&lt;\/b&gt;<\/span>/.test(H6) && /class="cqtag cqst-lead">New lead</.test(H6) &&
    /at least 1 player, Fri 11 Dec, 8:05pm \(venue time\)/.test(H6) && /id="cqSeen">Seen</.test(H6) && H6.indexOf('<i>Well') === -1 && H6.indexOf('<b>Well') === -1, H6.slice(0, 900));
  CALLS6.length = 0;
  ELS6.coasterHq.ls.click({ target: { closest: function () { return { id: 'cqSeen', disabled: false, textContent: '', getAttribute: function () { return null; } }; } } });
  for (var w7 = 0; w7 < 30; w7++) await nextTick();
  check('Seen posts { seen: true }, the strip says nothing new, and the red count goes', CALLS6.length === 1 && CALLS6[0].path === '/admin/coaster/alerts' && CALLS6[0].body.seen === true &&
    /New since you last looked <span class="mono">0<\/span>/.test(ELS6.cqBody.innerHTML) && /Nothing new\./.test(ELS6.cqBody.innerHTML) && badge.hidden === true && badge.textContent === '0', [CALLS6, ELS6.cqBody.innerHTML.slice(0, 300), badge]);
  /* Review 12 Dec 2026 (S5): Seen covers only what was DRAWN. A round that lands after the strip was painted stays new. */
  alertRow(7008, 'l:43', '2026-12-11', 0.1, { lead: true, name: 'Late Round Tavern', suburb: 'Nerang' });
  DB.vp_admin_audit.filter(function (a) { return a.id === 7008; })[0].created_at = new Date(Date.now() + 60000).toISOString();
  var drawnAt = W6.VPCoaster._t.S.alerts.alerts;   // nothing new is drawn now; reload the strip, then add one behind it
  await W6.VPCoaster.load();
  var shownNow = W6.VPCoaster._t.S.alerts.alerts.map(function (x) { return x.board; });
  alertRow(7009, 'l:44', '2026-12-11', 0, { lead: true, name: 'Behind The Strip Inn', suburb: 'Tugun' });
  DB.vp_admin_audit.filter(function (a) { return a.id === 7009; })[0].created_at = new Date(Date.now() + 120000).toISOString();
  CALLS6.length = 0;
  ELS6.coasterHq.ls.click({ target: { closest: function () { return { id: 'cqSeen', disabled: false, textContent: '', getAttribute: function () { return null; } }; } } });
  for (var w8 = 0; w8 < 30; w8++) await nextTick();
  check('S5: Seen sends the newest alert it DREW (upto); one that came in after the strip was painted stays new, with its red count',
    shownNow.join() === 'l:43' && !!drawnAt && CALLS6[0] && CALLS6[0].body.seen === true && typeof CALLS6[0].body.upto === 'string' &&
    W6.VPCoaster._t.S.alerts.new_count === 1 && W6.VPCoaster._t.S.alerts.alerts[0].board === 'l:44' && badge.textContent === '1' && /Behind The Strip Inn/.test(ELS6.cqBody.innerHTML), [shownNow, CALLS6, W6.VPCoaster._t.S.alerts]);
  check('the strip\'s words: no em dashes, venueplay lowercase', !/\u2014/.test(PANE) && !/VenuePlay/.test(ELS6.cqBody.innerHTML));

  section('7. More information on coaster play (Jobs row "Coaster opt-ins: show more information in HQ", 15 Dec 2026): still counts only');
  leadsWorld();
  var RN = 0;
  function round7(board, name, iso, night, o) { RN++; var r = { id: 'p7a70000-0000-4000-8000-' + ('000000000000' + RN).slice(-12), board: board, first_name: name, qids: ['a', 'b', 'c', 'd', 'e'],
    code: 'R' + (10000 + RN), from_code: null, token_hash: new Array(65).join('a'), answers: [], points: 300, correct: 3, ms_total: 9000,
    asked_at: iso, started_at: iso, finished_at: iso, night: night, week: night }; for (var k in (o || {})) r[k] = o[k]; DB.vp_coaster_plays.push(r); return r; }
  // Dalby: one night, Alexis 4 right at 7:34pm, Cooper 3 right at 7:36pm and again 0 right (an extra tap). Both scanned the coaster.
  DB.vp_licensed_venues.push({ id: 11322, name: 'Country Club <b>Hotel</b>', suburb: 'Dalby', postcode: '4405', au_state: 'QLD', name_key: 'country club hotel', source: 'venue master list' });
  round7('l:11322', 'Alexis', '2026-12-07T09:34:00.000Z', '2026-12-07', { correct: 4 });
  round7('l:11322', 'Cooper', '2026-12-07T09:36:00.000Z', '2026-12-07', { correct: 3 });
  round7('l:11322', 'Cooper', '2026-12-07T09:36:30.000Z', '2026-12-07', { correct: 0 });
  // Labrador: Carol scanned on 9 Dec; Luke (9 Dec) and Barb (10 Dec) came from Carol's shared code; Carol came back on 10 Dec; one unfinished start.
  DB.vp_licensed_venues.push({ id: 6707, name: 'Labrador AFL Sports Club Inc', suburb: 'Labrador', postcode: '4215', au_state: 'QLD', name_key: 'labrador afl sports club inc', source: 'venue master list' });
  round7('l:6707', 'Carol', '2026-12-09T06:07:00.000Z', '2026-12-09', { code: 'CAROL1', correct: 5 });
  round7('l:6707', 'Luke', '2026-12-09T06:09:00.000Z', '2026-12-09', { from_code: 'CAROL1', correct: 2 });
  round7('l:6707', 'Barb', '2026-12-10T03:05:00.000Z', '2026-12-10', { from_code: 'CAROL1', correct: 4 });
  round7('l:6707', 'carol', '2026-12-10T03:10:00.000Z', '2026-12-10', { correct: 1 });
  round7('l:6707', 'Dot', '2026-12-10T03:20:00.000Z', '2026-12-10', { finished_at: null, correct: 0 });
  // A pub with nine nights of play: the newest 7 nights, and "2 earlier nights".
  DB.vp_licensed_venues.push({ id: 900, name: 'Busy Nine Tavern', suburb: 'Nerang', postcode: '4211', au_state: 'QLD', name_key: 'busy nine tavern', source: 'venue master list' });
  for (var n7 = 1; n7 <= 9; n7++) round7('l:900', 'P' + n7, '2026-11-' + ('0' + n7).slice(-2) + 'T10:00:00.000Z', '2026-11-' + ('0' + n7).slice(-2));
  // Only unfinished starts: no finished rounds, nothing to average.
  DB.vp_licensed_venues.push({ id: 901, name: 'Never Finished Inn', suburb: 'Tugun', postcode: '4224', au_state: 'QLD', name_key: 'never finished inn', source: 'venue master list' });
  round7('l:901', 'Quit', '2026-12-08T09:00:00.000Z', '2026-12-08', { finished_at: null, correct: 0 });
  // A sent pack: a round before the pack is not counted in any of the new numbers either.
  DB.vp_licensed_venues.push({ id: 902, name: 'Packed Pub', suburb: 'Ipswich', postcode: '4305', au_state: 'QLD', name_key: 'packed pub', source: 'venue master list' });
  pack('l:902', 5, 100);
  var pre7 = new Date(Date.now() - 9 * DAY), aft7 = new Date(Date.now() - 2 * DAY);
  round7('l:902', 'Early', pre7.toISOString(), pre7.toISOString().slice(0, 10), { correct: 5 });
  round7('l:902', 'Late', aft7.toISOString(), aft7.toISOString().slice(0, 10), { correct: 1, from_code: 'ZZZZZ9' });
  // Review NIT 1: a round at 1:30am Brisbane belongs to the night before (the night rolls over at 5am).
  DB.vp_licensed_venues.push({ id: 903, name: 'Small Hours Hotel', suburb: 'Southport', postcode: '4215', au_state: 'QLD', name_key: 'small hours hotel', source: 'venue master list' });
  round7('l:903', 'Owl', '2026-12-07T15:30:00.000Z', '2026-12-07', { correct: 2 });
  // Review NIT 3: a sent pack, and a round at 00:30 on the send day that belongs to the night BEFORE it.
  DB.vp_licensed_venues.push({ id: 904, name: 'Midnight Pack Pub', suburb: 'Beenleigh', postcode: '4207', au_state: 'QLD', name_key: 'midnight pack pub', source: 'venue master list' });
  pack('l:904', 4, 100);
  var sd7 = bday(4), early7 = new Date(Date.parse(sd7 + 'T00:30:00+10:00')).toISOString(), prevNight7 = new Date(Date.parse(sd7 + 'T00:00:00Z') - DAY).toISOString().slice(0, 10);
  round7('l:904', 'Nite', early7, prevNight7, { correct: 3 });
  round7('l:904', 'Nite', new Date(Date.now() - DAY).toISOString(), bday(1), { correct: 3 });
  var L7 = await call('/admin/coaster/leads', {}, AS(ADMIN));
  var un7 = L7.body.unprompted || [], sent7 = L7.body.sent || [];
  var dal = by(un7, 'l:11322') || {}, labr = by(un7, 'l:6707') || {}, nine = by(un7, 'l:900') || {}, nf = by(un7, 'l:901') || {}, pk7 = by(sent7, 'l:902') || {};
  check('Dalby: first played 7:34pm 7 Dec, 2.3 of 5 right on average (4+3+0 over 3 rounds), 0 from a mate\'s link, 0 came back, one night: 2 players, 3 rounds, first at 09:34 UTC',
    L7.status === 200 && dal.first_played_at === '2026-12-07T09:34:00.000Z' && dal.avg_right === 2.3 && dal.from_friend === 0 && dal.came_back === 0 &&
    JSON.stringify(dal.nights) === JSON.stringify([{ night: '2026-12-07', players: 2, rounds: 3, first_at: '2026-12-07T09:34:00.000Z' }]) && dal.nights_total === 1, dal);
  check('Labrador: word of mouth (2 of 4 finished rounds from Carol\'s link), Carol came back the next night (1, any case), nights newest first with players and rounds (an unfinished start is a player, not a round), 3 right',
    labr.from_friend === 2 && labr.rounds === 4 && labr.came_back === 1 && labr.avg_right === 3 &&
    JSON.stringify(labr.nights) === JSON.stringify([{ night: '2026-12-10', players: 3, rounds: 2, first_at: '2026-12-10T03:05:00.000Z' }, { night: '2026-12-09', players: 2, rounds: 2, first_at: '2026-12-09T06:07:00.000Z' }]), labr);
  check('nine nights: the newest 7 only, nights_total 9', (nine.nights || []).length === 7 && nine.nights[0].night === '2026-11-09' && nine.nights[6].night === '2026-11-03' && nine.nights_total === 9, nine);
  check('only an unfinished start: avg_right null (nothing to average), 0 rounds that night, still 1 player', nf.avg_right === null && nf.from_friend === 0 && nf.nights_total === 1 && nf.nights[0].rounds === 0 && nf.nights[0].players === 1, nf);
  check('a sent pack: the new numbers count from the pack\'s day too (the round before it is left out of right answers, first played and nights)',
    pk7.rounds === 1 && pk7.avg_right === 1 && pk7.from_friend === 1 && pk7.first_played_at === aft7.toISOString() && pk7.nights_total === 1 && pk7.nights[0].night === aft7.toISOString().slice(0, 10), pk7);
  var J7 = JSON.stringify(L7.body);
  var playReads7 = LOG.filter(function (l) { return /\/rest\/v1\/vp_coaster_plays\?/.test(l.url); });
  check('the real database is asked for the night, the mate\'s-link mark and the right answers (the test database sends every column, the real one only those asked)',
    playReads7.length >= 1 && playReads7.every(function (l) { var m = /[?&]select=([^&]*)/.exec(decodeURIComponent(l.url)); var cols = m ? m[1].split(',') : [];
      return ['night', 'from_code', 'correct', 'started_at', 'finished_at'].every(function (c) { return cols.indexOf(c) !== -1; }); }), playReads7.map(function (l) { return l.url; }));
  check('still COUNTS ONLY: no player name, no share code, no answer list, no mobile in the answer',
    ['Alexis', 'Cooper', 'Carol', 'carol', 'Luke', 'Barb', 'Quit', 'Early', 'Late', 'Owl', 'Nite', 'CAROL1', 'ZZZZZ9', '"P1"'].every(function (x) { return J7.indexOf(x) === -1; }) &&
    !/"(mobile|first_name|email|from_code|code|answers|qids)"/.test(J7) && J7.indexOf('+614') === -1, J7.slice(0, 600));
  // HQ: the card draws them, escaped, phone-width safe, and a card from an older Worker (none of the fields) draws none of the new boxes.
  var LC = W.VPCoaster._t.leadCardHtml, HD = LC(dal, L7.body, false), HL = LC(labr, L7.body, false), HN = LC(nine, L7.body, false), HF7 = LC(nf, L7.body, false);
  check('HQ card: First played, Right answers "2.3 of 5" on average, How they found it, Came back another night',
    /<span class="cqk">First played<\/span><b>Mon 7 Dec<\/b>/.test(HD) && /<span class="cqk">Right answers<\/span><b>2\.3 of 5<\/b><span class="cqsn">on average<\/span>/.test(HD) &&
    /<span class="cqk">How they found it<\/span><b>0 rounds from a mate&#39;s link<\/b><span class="cqsn">the rest started it themselves<\/span>/.test(HD) &&
    /<span class="cqk">Came back another night<\/span><b>0<\/b>/.test(HD) && /How they found it<\/span><b>2 rounds from a mate&#39;s link</.test(HL) && /Came back another night<\/span><b>1<\/b>/.test(HL), [HD, HL]);
  check('HQ card: night by night in plain words, "Mon 7 Dec: at least 2 players, 3 rounds, first at 7:34pm" (Brisbane time), newest night first',
    /Night by night \(the venue's date, times in Brisbane time\)/.test(HD) && HD.indexOf('<div class="cqline">Mon 7 Dec: at least 2 players, 3 rounds, first at 7:34pm</div>') !== -1 &&
    HL.indexOf('Thu 10 Dec: at least 3 players, 2 rounds, first at 1:05pm') !== -1 && HL.indexOf('Thu 10 Dec') < HL.indexOf('Wed 9 Dec: at least 2 players, 2 rounds, first at 4:07pm'), [HD, HL]);
  check('HQ card: 9 nights shows 7 lines and "and 2 earlier nights"; no finished rounds says so', (HN.match(/<div class="cqline">[A-Z][a-z]{2} \d+ Nov: /g) || []).length === 7 && HN.indexOf('and 2 earlier nights') !== -1 &&
    /Right answers<\/span><b>No finished rounds<\/b>/.test(HF7) && /How they found it<\/span><b>No finished rounds<\/b>/.test(HF7) && HF7.indexOf('0 rounds, first at') !== -1, [HN, HF7]);
  var old7 = {}; ['board', 'kind', 'listed_id', 'name', 'suburb', 'state', 'status', 'players', 'rounds', 'ticked', 'venueplay_list', 'last_played_at', 'sales_line'].forEach(function (k) { old7[k] = dal[k]; });
  var HO = LC(old7, L7.body, false);
  check('HQ card: escaped names, no player name or code, and an older Worker\'s answer (no new fields) draws none of the new boxes',
    HD.indexOf('First played') !== -1 && HD.indexOf('<b>Hotel</b>') === -1 && HD.indexOf('Country Club &lt;b&gt;Hotel&lt;/b&gt;') !== -1 && ['Alexis', 'Cooper', 'Carol', 'CAROL1'].every(function (x) { return (HD + HL).indexOf(x) === -1; }) &&
    HO.indexOf('First played') === -1 && HO.indexOf('Night by night') === -1 && HO.indexOf('undefined') === -1 && HD.indexOf('undefined') === -1 && HD.indexOf('NaN') === -1, [HO, HD]);
  check('HQ styles: the nights block wraps at phone width and nothing new is under 15px', /#coasterHq \.cqnights\{[^}]*overflow-wrap:anywhere/.test(PANE) &&
    !/font-size:(1[0-4]|[0-9])(\.\d+)?px/.test(PANE.slice(PANE.indexOf('var CSS ='), PANE.indexOf('function mount('))) && !/\u2014|\u2013/.test(PANE.slice(PANE.indexOf('function bneClock'), PANE.indexOf('var LSTATUS'))));
  var owl = by(L7.body.unprompted || [], 'l:903') || {}, mp = by(L7.body.sent || [], 'l:904') || {};
  check('review NIT 1: first_night is the venue night of the first round (1:30am Tue 8 Dec Brisbane is Mon 7 Dec\'s night), and the card says Mon 7 Dec like its night list',
    owl.first_night === '2026-12-07' && /<span class="cqk">First played<\/span><b>Mon 7 Dec<\/b>/.test(LC(owl, L7.body, false)) && LC(owl, L7.body, false).indexOf('Mon 7 Dec: at least 1 player') !== -1, [owl, LC(owl, L7.body, false)]);
  check('review NIT 3: on the sent list a night before the first pack\'s day is not listed (nor first_night, nor came back), the round itself still counts',
    mp.first_sent_on === sd7 && mp.nights_total === 1 && mp.nights[0].night === bday(1) && mp.first_night === bday(1) && mp.came_back === 0 && mp.rounds === 2, mp);
  var HS7 = LC(mp, L7.body, true);
  check('review SHOULD: First played says rounds are kept 35 days (played-here list) or "counted from" the pack\'s day (sent list)',
    /<span class="cqk">First played<\/span><b>[^<]+<\/b><span class="cqsn">rounds are kept 35 days<\/span>/.test(HD) &&
    new RegExp('<span class="cqk">First played</span><b>[^<]+</b><span class="cqsn">counted from ' + W.VPCoaster._t.dayText(sd7) + '</span>').test(HS7), [HD, HS7]);
  check('review NIT 2 and 4: came back warns two people can share a first name; "the rest started it themselves", never "scanned a coaster" (not true at a venueplay venue)',
    /Came back another night<\/span><b>1<\/b><span class="cqsn">matched by first name, so may include two people with the same name<\/span>/.test(HL) &&
    /the rest started it themselves/.test(HL) && PANE.indexOf('scanned a coaster') === -1, HL);
  var LR = W.VPCoaster._t.leadRowHtml({ id: C(30), name: 'Jacobs Well Hotel', suburb: 'Jacobs Well', state: 'QLD', asks: 1, review: 'new', created_at: '2026-11-21T00:20:00.000Z' }, {});
  check('a venue a player added says when: "Added by 1 player, first on Sat 21 Nov"', LR.indexOf('Added by 1 player, first on Sat 21 Nov</div>') !== -1, LR);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
