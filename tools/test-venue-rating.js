/* THE RECEIPT SURVEY'S ANSWERS, RUN AND NOT WORD-SEARCHED (Dean, 5 Nov 2026; migration 161).

   Every receipt asks "Let us know how we're going" with three faces, each a link to venueplay.com.au/rate/
   signed for THAT invoice (vpaRateToken, on main). The page's Send button posts i, r, t and an
   optional comment to POST /venue-rating on the billing Worker. Runs the REAL billing Worker through its
   REAL router (tools/rig-billing-worker.js: only the network, Stripe, Resend and the database are fakes),
   with a REAL HMAC-SHA256:
     1. the sign check: the token is HMAC-SHA256("vp-rate:" + invoice) under the card-link secret, first 32
        hex, the receipt's own sum (a known answer worked out by Python's hmac), one per invoice; the route
        checks with the receipt's own vpaRateToken, so the link and the check are one function
     2. a good answer is kept: the face, the comment, the venue, the invoice and the time, CORS for the site
     3. tampering refused, nothing kept: a wrong token, another invoice's token, a changed invoice, no token,
        no secret, a bad face, a bad invoice id, a long comment, a long body, a doubled field, a JSON object
     4. one per invoice: a repeat UPDATES the row (last answer wins, first time kept, answers counted), and
        two at once still make one row
     5. the rate limits: per network before anything is read, per invoice after the token checks out, and
        forged requests cannot use up a real invoice's limit
     6. "Not quite" (could be better) opens ONE help desk ticket through helpInsertTicket, the account's
        contact on it, a neutral subject, an HQ-only note, the staff alerted; Good and Loving it open none;
        a change on a ticketed invoice is a note, never a second ticket; no ticket never loses the rating
     7. before migration 161: not ready, nothing kept (the page then hands the answer to the mail app)
     8. HQ: POST /admin/venue-ratings is read-only, HQ logins only, every answer newest first with venue,
        receipt, face, comment, time and ticket; HQ > Reports draws it, escaped
     9. migration 161 has a column for every field the Worker writes, one row per invoice, locked, is the
        file run live on 5 Nov 2026 byte for byte, and matches the live table in COLUMNS-BASELINE.json
   v2 (Dean, 17 Dec 2026: "Ship it. All HQ staff can see it. But I want to select alerts venueplay <venue name> feedback"):
    10. every HQ role (owner, accounts, staff) sees the answers: the route takes any HQ login, the Reports tab is never
        hidden by role, and the panel asks the same route for everyone
    11. the ticket's subject and the alert's subject are exactly "venueplay <venue name> feedback", the venue's display name
    12. the alert goes ONLY to the HQ logins that ticked it (vp_platform_admins.alert_receipt_survey, migration 268, default
        off), at their login email, through the help desk's alert mail; no team mailbox email; a login ticks itself, an
        owner anyone; before 268 nobody is emailed and a tick changes nothing

   Ported onto main 16 Dec 2026 from fix/venue-rating-8nov (Jobs row 237).

   Run from the repo root:  jsc tools/test-venue-rating.js */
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
load('partyplay-backend/worker/_test-sha256.js');
/* A form body parser the way a Worker's URLSearchParams reads one (the rig's own only builds one). */
URLSearchParams = function (s) { var p = this.p = [];
  if (typeof s === 'string') s.replace(/^\?/, '').split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); var k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
    p.push([decodeURIComponent(k.replace(/\+/g, ' ')), decodeURIComponent(v.replace(/\+/g, ' '))]); }); };
URLSearchParams.prototype.set = function (k, v) { this.p = this.p.filter(function (x) { return x[0] !== k; }); this.p.push([k, String(v)]); };
URLSearchParams.prototype.get = function (k) { var r = this.p.filter(function (x) { return x[0] === k; })[0]; return r ? r[1] : null; };
URLSearchParams.prototype.getAll = function (k) { return this.p.filter(function (x) { return x[0] === k; }).map(function (x) { return x[1]; }); };
URLSearchParams.prototype.toString = function () { return this.p.map(function (x) { return encodeURIComponent(x[0]) + '=' + encodeURIComponent(x[1]); }).join('&'); };
globalThis.TextEncoder = function () { this.encode = function (s) { return { _s: String(s) }; }; };
var __rnd = 7;
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(new Uint8Array(SHA.sha256(SHA.utf8(b && b._s !== undefined ? b._s : String(b)))).buffer); },
  importKey: function (fmt, k) { return Promise.resolve({ _k: k._s }); },
  sign: function (alg, key, msg) { return Promise.resolve(new Uint8Array(SHA.hmac(key._k, msg._s)).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

/* The network around the rig: Stripe's invoice, the durable limit counter (vp_help_hit, migration 108),
   one row per invoice (the unique index), a missing table, and a failing ticket insert. */
var INVOICES = {}, HITS = {}, MISSING = {}, WRITES = [], TICKET_FAILS = 0, ASKED = [];
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET'; ASKED.push(method + ' ' + u);
  var inv = /api\.stripe\.com\/v1\/invoices\/([^?/]+)$/.exec(u);
  if (inv) { var x = INVOICES[decodeURIComponent(inv[1])]; return x ? RS(200, x) : RS(404, { error: { message: 'No such invoice' } }); }
  if (/\/rest\/v1\/rpc\/vp_help_hit/.test(u)) { var b = JSON.parse(opts.body); HITS[b.p_key] = (HITS[b.p_key] || 0) + 1; return RS(200, HITS[b.p_key] <= b.p_limit); }
  var t = /\/rest\/v1\/([a-z_]+)/.exec(u);
  if (t && MISSING[t[1]]) return RS(404, { code: 'PGRST205', message: "Could not find the table 'public." + t[1] + "' in the schema cache" });
  if (t && method !== 'GET') WRITES.push(method + ' ' + t[1]);
  if (t && t[1] === 'vp_help_tickets' && method === 'POST' && TICKET_FAILS > 0) { TICKET_FAILS--; return RS(503, 'upstream blip'); }
  if (t && t[1] === 'vp_venue_ratings' && method === 'POST') {
    var row = JSON.parse(opts.body);
    if (tbl('vp_venue_ratings').some(function (r) { return r.invoice_id === row.invoice_id; }))
      return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_venue_ratings_invoice_uniq"' });
  }
  return rigFetch(url, opts);
};

function U(n) { return '61000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(9), ACCTS = U(8), STAFF = U(7), HOST = U(6), F1 = U(1), V1 = U(2);
var SECRET = 'rating-suite-secret';
/* Worked out by Python: hmac.new(b'rating-suite-secret', b'vp-rate:in_TEST0001', sha256).hexdigest()[:32] */
var KNOWN = { in_TEST0001: '18200d87e8d655a35a1ff6845f666033', in_TEST0002: '9d453fe9637ad5ce3f794dfee5132c65' };
function world() {
  DB = {}; sent.length = 0; FAIL = {}; MISSING = {}; HITS = {}; WRITES = []; TICKET_FAILS = 0;
  ENV.CARD_LINK_SECRET = SECRET;
  DB.vp_platform_admins = [{ auth_user_id: OWNER, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFF, label: 'Helper', role: 'staff' }];
  DB.venueplay_founding = [{ id: F1, venue_name: 'The Royal Hotel', contact_name: 'Sam Rivers', contact_email: 'sam@royalhotel.com.au', mobile: '0400000000', stripe_customer_id: 'cus_R1' }];
  DB.vp_venues = [{ id: V1, founding_id: F1, name: 'The Royal Hotel', created_at: '2026-09-01T00:00:00Z' }];
  DB.vp_venue_ratings = []; DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_admin_audit = [];
  INVOICES = { in_TEST0001: { id: 'in_TEST0001', number: 'RH-0001', customer: 'cus_R1' }, in_TEST0002: { id: 'in_TEST0002', number: 'RH-0002', customer: 'cus_R1' },
    in_LOST0003: { id: 'in_LOST0003', number: 'XX-0003', customer: 'cus_NOBODY' } };
}
var IPN = 0;
function freshIp() { IPN++; return '198.51.100.' + (IPN % 250) + '.' + IPN; }
function req(path, raw, headers) {
  var h = {}; Object.keys(headers || {}).forEach(function (k) { h[k.toLowerCase()] = headers[k]; });
  return { method: 'POST', url: 'https://api.venueplay.com.au' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(raw); }, json: function () { return Promise.resolve(JSON.parse(raw)); } };
}
async function call(path, raw, headers) {
  var res = await _d.fetch(req(path, raw, headers), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, headers: res.headers || {} };
}
function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); }).join('&'); }
/* The page's own post: a form, from the site. */
function rate(o, ip) { return call('/venue-rating', typeof o === 'string' ? o : form(o), { 'Content-Type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip || freshIp(), Origin: 'https://venueplay.com.au' }); }
function tok(i) { return SHA.hex(SHA.hmac(SECRET, 'vp-rate:' + i)).slice(0, 32); }
function ratings() { return DB.vp_venue_ratings || []; }
function tickets() { return DB.vp_help_tickets || []; }
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
function K(name) { var m = new RegExp('^const ' + name + ' = ([^;]+);', 'm').exec(SRC); if (!m) throw new Error('cannot find ' + name + ' in the Worker'); return (0, eval)('(' + m[1] + ')'); }
var MAX_IP = K('VRT_MAX_PER_IP'), MAX_INV = K('VRT_MAX_PER_INVOICE');

(async function () {
  section('1. THE SIGN CHECK: THE RECEIPT\'S OWN SUM, ONE PER INVOICE');
  world();
  check('the suite\'s HMAC is real: it gives Python\'s answer for both invoices', tok('in_TEST0001') === KNOWN.in_TEST0001 && tok('in_TEST0002') === KNOWN.in_TEST0002, [tok('in_TEST0001')]);
  var s1 = await vpaRateToken(ENV, 'in_TEST0001'), s2 = await vpaRateToken(ENV, 'in_TEST0002');
  check('the receipt signs "vp-rate:" + the invoice with the card-link secret, first 32 hex (Python\'s answer)', s1 === KNOWN.in_TEST0001 && s2 === KNOWN.in_TEST0002, [s1, s2]);
  check('another invoice gets another token', s1 !== s2);
  var RT = /async function vrtHandleRating\(request, env, json\) \{[\s\S]*?\n\}/.exec(SRC);
  check('the route checks with the receipt\'s own vpaRateToken (one sum, so the link and the check cannot drift), in constant time',
    !!RT && /const expect = await vpaRateToken\(env, c\.i\);/.test(RT[0]) && /vrtSameHex\(expect, c\.t\)/.test(RT[0]) && !/async function vrtSign\(/.test(SRC), RT && RT[0].slice(0, 200));
  var noSecret = { CARD_LINK_SECRET: '', STRIPE_WEBHOOK_SECRET: '', SUPABASE_SERVICE_KEY: '' };
  check('with no secret at all there is no token to match', (await vpaRateToken(noSecret, 'in_TEST0001')) === '');

  section('2. A GOOD ANSWER IS KEPT: FACE, COMMENT, VENUE, INVOICE AND TIME');
  world();
  var before = Date.now();
  var g = await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001'), comment: '  The trivia night is a hit.\r\nThanks!  ' });
  var k = ratings()[0] || {};
  check('Send answers 200 {ok:true}, the page\'s cue to say "Thank you"', g.status === 200 && g.body.ok === true && g.body.updated === false, g);
  check('the answer is for the site: CORS names https://venueplay.com.au', g.headers['Access-Control-Allow-Origin'] === 'https://venueplay.com.au', g.headers);
  check('one row: the invoice, its number and the face', ratings().length === 1 && k.invoice_id === 'in_TEST0001' && k.invoice_number === 'RH-0001' && k.rating === 3, k);
  check('the comment as written, trimmed, line breaks kept', k.comment === 'The trivia night is a hit.\nThanks!', k.comment);
  check('the venue: the account from Stripe\'s customer, its first venue and its name', k.founding_id === F1 && k.venue_id === V1 && k.venue_name === 'The Royal Hotel' && k.stripe_customer_id === 'cus_R1', k);
  check('the time it came in', isFinite(Date.parse(k.created_at)) && Date.parse(k.updated_at) >= before - 1000, [k.created_at, k.updated_at]);
  check('Loving it opens no help desk ticket', tickets().length === 0 && !k.help_ticket_id, tickets());
  var j = await call('/venue-rating', JSON.stringify({ i: 'in_TEST0002', r: 2, t: tok('in_TEST0002') }), { 'Content-Type': 'application/json', 'cf-connecting-ip': freshIp() });
  check('a JSON body is read too; no comment is fine; Good opens no ticket', j.status === 200 && (ratings()[1] || {}).rating === 2 && (ratings()[1] || {}).comment === null && tickets().length === 0, [j, ratings()[1]]);
  var lost = await rate({ i: 'in_LOST0003', r: '2', t: tok('in_LOST0003') });
  var lr = ratings().filter(function (x) { return x.invoice_id === 'in_LOST0003'; })[0] || {};
  check('an invoice whose account cannot be found is still kept, with its number and no venue', lost.status === 200 && lr.invoice_number === 'XX-0003' && lr.founding_id === null && lr.venue_name === null, lr);
  delete INVOICES.in_TEST0001; DB.vp_venue_ratings = [];
  var nost = await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') });
  check('Stripe not answering never loses the answer: kept with the invoice id', nost.status === 200 && (ratings()[0] || {}).invoice_id === 'in_TEST0001' && (ratings()[0] || {}).founding_id === null, ratings());

  section('3. TAMPERING IS REFUSED, AND NOTHING IS KEPT');
  world();
  var T1 = tok('in_TEST0001');
  var flip = (T1[0] === 'a' ? 'b' : 'a') + T1.slice(1);
  var cases = [
    ['a token with one letter changed', { i: 'in_TEST0001', r: '1', t: flip }, 403],
    ['another invoice\'s token', { i: 'in_TEST0001', r: '1', t: tok('in_TEST0002') }, 403],
    ['the invoice changed under a good token', { i: 'in_TEST0002', r: '1', t: T1 }, 403],
    ['a made-up token of the right shape', { i: 'in_TEST0001', r: '1', t: '0123456789abcdef0123456789abcdef' }, 403],
    ['no token', { i: 'in_TEST0001', r: '1' }, 400],
    ['a token cut short', { i: 'in_TEST0001', r: '1', t: T1.slice(0, 31) }, 400],
    ['a token with something after it', { i: 'in_TEST0001', r: '1', t: T1 + '00' }, 400],
    ['the full 64-hex HMAC instead of the 32 the receipt carries', { i: 'in_TEST0001', r: '1', t: SHA.hex(SHA.hmac(SECRET, 'vp-rate:in_TEST0001')) }, 400],
    ['a face of 4', { i: 'in_TEST0001', r: '4', t: T1 }, 400],
    ['a face of 0', { i: 'in_TEST0001', r: '0', t: T1 }, 400],
    ['no face', { i: 'in_TEST0001', t: T1 }, 400],
    ['an invoice id that is not Stripe\'s shape', { i: 'in_TEST0001&select=*', r: '1', t: T1 }, 400],
    ['an invoice id far too long', { i: 'in_' + 'A'.repeat(65), r: '1', t: T1 }, 400],
    ['a comment over 1,000 characters', { i: 'in_TEST0001', r: '1', t: T1, comment: 'x'.repeat(1001) }, 400],
  ];
  for (var ci = 0; ci < cases.length; ci++) {
    var res = await rate(cases[ci][1]);
    check('refused: ' + cases[ci][0] + ' (' + cases[ci][2] + ')', res.status === cases[ci][2] && !!res.body.error && res.body.ok !== true, res);
  }
  var dbl = await rate('i=in_TEST0001&r=3&r=1&t=' + T1);
  check('refused: a face sent twice in one form', dbl.status === 400, dbl);
  var big = await rate('i=in_TEST0001&r=3&t=' + T1 + '&pad=' + 'y'.repeat(4100));
  check('refused: a body over 4 KB', big.status === 400, big);
  var obj = await call('/venue-rating', JSON.stringify({ i: 'in_TEST0001', r: 3, t: T1, comment: ['a', 'list'] }), { 'Content-Type': 'application/json', 'cf-connecting-ip': freshIp() });
  check('refused: a list where a value should be', obj.status === 400, obj);
  var obj2 = await call('/venue-rating', JSON.stringify({ i: 'in_TEST0001', r: { $gt: 0 }, t: T1 }), { 'Content-Type': 'application/json', 'cf-connecting-ip': freshIp() });
  check('refused: a JSON object where a value should be', obj2.status === 400, obj2);
  var arr = await call('/venue-rating', JSON.stringify([1, 2]), { 'Content-Type': 'application/json', 'cf-connecting-ip': freshIp() });
  check('refused: a JSON list for a body', arr.status === 400, arr);
  var ok1000 = await rate({ i: 'in_TEST0002', r: '3', t: tok('in_TEST0002'), comment: 'z'.repeat(1000) });
  check('CONTROL: a comment of exactly 1,000 characters is kept', ok1000.status === 200 && (ratings()[0] || {}).comment.length === 1000, ok1000);
  DB.vp_venue_ratings = [];
  check('nothing was kept from any refused request, and no ticket was opened', ratings().length === 0 && tickets().length === 0, [ratings(), tickets()]);
  ENV.CARD_LINK_SECRET = ''; var savedW = ENV.STRIPE_WEBHOOK_SECRET, savedS = ENV.SUPABASE_SERVICE_KEY; ENV.STRIPE_WEBHOOK_SECRET = ''; ENV.SUPABASE_SERVICE_KEY = '';
  var ns = await rate({ i: 'in_TEST0001', r: '3', t: T1 });
  ENV.CARD_LINK_SECRET = SECRET; ENV.STRIPE_WEBHOOK_SECRET = savedW; ENV.SUPABASE_SERVICE_KEY = savedS;
  check('a Worker with no secret refuses every answer rather than accept an unsigned one', ns.status === 403 && ratings().length === 0, ns);

  section('4. ONE ANSWER PER INVOICE: A REPEAT UPDATES IT');
  world();
  await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001'), comment: 'Great' });
  var first = JSON.parse(JSON.stringify(ratings()[0] || {}));
  var again = await rate({ i: 'in_TEST0001', r: '2', t: tok('in_TEST0001'), comment: 'Good, the TV froze once' });
  var now1 = ratings()[0] || {};
  check('the repeat answers ok and says it updated', again.status === 200 && again.body.updated === true, again);
  check('still ONE row for the invoice; the last answer wins', ratings().length === 1 && now1.rating === 2 && now1.comment === 'Good, the TV froze once', ratings());
  check('the first time is kept, the latest time is updated, and the answers are counted', now1.created_at === first.created_at && now1.answers === 2 && Date.parse(now1.updated_at) >= Date.parse(first.created_at), now1);
  await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') });
  check('a third answer: still one row, 3 answers, and no comment now means no comment', ratings().length === 1 && ratings()[0].answers === 3 && ratings()[0].comment === null, ratings()[0]);
  /* Two taps at once: the read says "none yet" for both, the second insert meets the unique index. */
  world();
  var realRead = vpaReadPage, reads = 0;
  vpaReadPage = async function (env, table, q) { if (table === 'vp_venue_ratings' && reads++ === 0) { DB.vp_venue_ratings.push({ id: U(50), invoice_id: 'in_TEST0001', rating: 3, comment: null, answers: 1, created_at: '2026-11-08T01:00:00Z' }); return []; } return realRead(env, table, q); };
  var race = await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'second tap' });
  vpaReadPage = realRead;
  check('two at once still make ONE row: the second becomes the update', race.status === 200 && ratings().length === 1 && ratings()[0].rating === 1 && ratings()[0].answers === 2 && ratings()[0].id === U(50), [race, ratings()]);

  section('5. THE RATE LIMITS');
  world();
  var ip = '203.0.113.77', got = [];
  got.push((await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') }, ip)).status);
  for (var n = 1; n < MAX_IP + 1; n++) got.push((await rate({ i: 'in_TEST0001', r: '3', t: 'f'.repeat(32) }, ip)).status);
  check('one network gets ' + MAX_IP + ' tries an hour, good or forged, then 429', got[0] === 200 && got.slice(1, MAX_IP).every(function (s) { return s === 403; }) && got[MAX_IP] === 429, got);
  var kept = ratings().length;
  var blocked = await rate({ i: 'in_TEST0002', r: '3', t: tok('in_TEST0002') }, ip);
  check('over the limit even a good answer is refused, before anything is read', blocked.status === 429 && ratings().length === kept && !ratings().some(function (x) { return x.invoice_id === 'in_TEST0002'; }), blocked);
  check('the network is kept as a salted hash, never the address itself', Object.keys(HITS).some(function (h) { return /^rate:ip:[0-9a-f]{32}$/.test(h); }) && !Object.keys(HITS).some(function (h) { return h.indexOf('203.0.113') !== -1; }), Object.keys(HITS));
  var other = await rate({ i: 'in_TEST0002', r: '3', t: tok('in_TEST0002') }, '203.0.113.78');
  check('another network is not held up', other.status === 200, other);
  world();
  for (var f = 0; f < MAX_INV + 4; f++) await rate({ i: 'in_TEST0001', r: '1', t: 'e'.repeat(32) });
  var real = await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') });
  check('forged answers for an invoice never use up that invoice\'s limit (the token is checked first)', real.status === 200 && ratings().length === 1, real);
  var inv = [real.status];
  for (var q = 1; q < MAX_INV + 1; q++) inv.push((await rate({ i: 'in_TEST0001', r: '2', t: tok('in_TEST0001') })).status);
  check('one invoice takes ' + MAX_INV + ' answers an hour from anywhere, then 429', inv.slice(0, MAX_INV).every(function (s) { return s === 200; }) && inv[MAX_INV] === 429, inv);
  check('the refused one changed nothing', ratings().length === 1 && ratings()[0].answers === MAX_INV, ratings()[0]);

  section('6. "NOT QUITE" (COULD BE BETTER) OPENS ONE HELP DESK TICKET');
  world();
  var nq = await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'The TV dropped out twice on Friday' });
  var tk = tickets()[0] || {}, rr = ratings()[0] || {};
  check('the answer is kept and the page is told ok', nq.status === 200 && nq.body.ok === true && rr.rating === 1, nq);
  check('ONE ticket, through the help desk\'s own door: venueplay, venue support, web form, new', tickets().length === 1 && tk.brand === 'venueplay' && tk.category === 'venue_support' && tk.channel === 'web_form' && tk.status === 'new' && tk.ticket_no > 1000, tk);
  check('the account\'s contact is on it, so HQ can reply, and the venue', tk.contact_email === 'sam@royalhotel.com.au' && tk.contact_name === 'Sam Rivers' && tk.contact_phone === '0400000000' && tk.venue_id === V1, tk);
  check('the subject is Dean\'s, exactly "venueplay <venue name> feedback", and says nothing about the face (the venue sees it on a reply)', tk.subject === 'venueplay The Royal Hotel feedback' && !/not quite|could be better|bad/i.test(tk.subject), tk.subject);
  check('the message is their face and their words, with the receipt', /^From the receipt survey: Not quite\.\n\nThe TV dropped out twice on Friday\n\nReceipt RH-0001$/.test(tk.message), tk.message);
  var notes = (DB.vp_help_ticket_notes || []).filter(function (x) { return x.ticket_id === tk.id; });
  check('an HQ-only note says why and to follow up gently', notes.length === 1 && notes[0].kind === 'note' && /HQ only/.test(notes[0].body) && /follow up gently/i.test(notes[0].body), notes);
  check('the rating points at its ticket', rr.help_ticket_id === tk.id, rr);
  check('nobody ticked, so nobody is emailed: no team mailbox alert for the survey\'s ticket (Dean 17 Dec: only who he selects), never the venue', sent.length === 0, sent.map(function (m) { return m.to; }));
  await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'And the sound' });
  var notes2 = (DB.vp_help_ticket_notes || []).filter(function (x) { return x.ticket_id === tk.id; });
  check('"Not quite" again on the same receipt: no second ticket, the new words are a note on the first', tickets().length === 1 && notes2.length === 2 && /And the sound/.test(notes2[1].body), [tickets().length, notes2]);
  await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') });
  var notes3 = (DB.vp_help_ticket_notes || []).filter(function (x) { return x.ticket_id === tk.id; });
  check('changing to Loving it later is noted on the ticket too', tickets().length === 1 && notes3.length === 3 && /Loving it/.test(notes3[2].body), notes3);
  world();
  await rate({ i: 'in_TEST0001', r: '2', t: tok('in_TEST0001'), comment: 'fine' });
  await rate({ i: 'in_TEST0002', r: '3', t: tok('in_TEST0002') });
  check('Good and Loving it open no ticket', tickets().length === 0 && sent.length === 0, tickets());
  await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'actually not great' });
  check('Good changed to Not quite opens the ticket then', tickets().length === 1 && ratings().filter(function (x) { return x.invoice_id === 'in_TEST0001'; })[0].help_ticket_id === tickets()[0].id, tickets());
  world(); TICKET_FAILS = 1;
  var tf = await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'kept anyway' });
  check('a ticket that cannot be made never loses the rating, or tells the page it failed', tf.status === 200 && ratings().length === 1 && ratings()[0].comment === 'kept anyway' && tickets().length === 0, [tf, ratings()]);

  section('7. BEFORE MIGRATION 161: NOT READY, NOTHING KEPT');
  world(); MISSING.vp_venue_ratings = true;
  var nr = await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'hello' });
  check('503 not_ready, so the page hands the answer to the mail app (it never says Thank you on this)', nr.status === 503 && nr.body.not_ready === true && nr.body.ok !== true, nr);
  check('no ticket and no write was made', tickets().length === 0 && WRITES.filter(function (w) { return /vp_venue_ratings|vp_help_tickets/.test(w); }).length === 0, WRITES);
  world(); FAIL['vp_venue_ratings:GET'] = 1;
  var blip = await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001') });
  check('a database blip is a 503 "try again", never a false ok', blip.status === 503 && !blip.body.not_ready && blip.body.ok !== true && ratings().length === 0, blip);

  section('8. HQ: EVERY ANSWER, NEWEST FIRST, READ-ONLY, HQ LOGINS ONLY');
  world();
  DB.vp_venue_ratings = [
    { id: U(31), invoice_id: 'in_OLD1', invoice_number: 'RH-0001', rating: 3, comment: 'Love it', founding_id: F1, venue_name: 'The Royal Hotel', answers: 1, created_at: '2026-11-08T01:00:00Z', updated_at: '2026-11-08T01:00:00Z' },
    { id: U(32), invoice_id: 'in_NEW2', invoice_number: 'KB-0007', rating: 1, comment: '<b>slow</b> & "laggy"', founding_id: U(77), venue_name: 'Kirra Beach Hotel', answers: 2, help_ticket_id: U(90), created_at: '2026-11-08T02:00:00Z', updated_at: '2026-11-09T09:30:00Z' },
    { id: U(33), invoice_id: 'in_MID3', invoice_number: null, rating: 2, comment: null, founding_id: null, venue_name: null, answers: 1, created_at: '2026-11-08T05:00:00Z', updated_at: '2026-11-08T05:00:00Z' }];
  DB.vp_help_tickets = [{ id: U(90), ticket_no: 1042 }];
  var anon = await call('/admin/venue-ratings', '{}', {});
  check('not signed in: 401, no rows', anon.status === 401 && !anon.body.rows, anon);
  var host = await call('/admin/venue-ratings', '{}', { Authorization: 'Bearer ' + HOST });
  check('a venue login that is not HQ: 403, no rows', host.status === 403 && !host.body.rows, host);
  var w0 = WRITES.length, lists = {};
  for (var who of [['owner', OWNER], ['accounts', ACCTS], ['staff', STAFF]]) lists[who[0]] = await call('/admin/venue-ratings', '{}', { Authorization: 'Bearer ' + who[1] });
  check('owner, accounts and staff all read it', ['owner', 'accounts', 'staff'].every(function (r) { return lists[r].status === 200 && lists[r].body.ok && lists[r].body.rows.length === 3; }), lists.staff);
  var L = lists.owner.body.rows;
  check('newest first, by the latest answer', L.map(function (x) { return x.invoice_id; }).join() === 'in_NEW2,in_MID3,in_OLD1', L.map(function (x) { return x.invoice_id; }));
  check('each row has the venue, the receipt, the face in words, the comment, the time and the ticket number',
    L[0].venue_name === 'Kirra Beach Hotel' && L[0].invoice_number === 'KB-0007' && L[0].rating === 1 && L[0].word === 'Not quite' && L[0].comment === '<b>slow</b> & "laggy"'
    && L[0].updated_at === '2026-11-09T09:30:00Z' && L[0].created_at === '2026-11-08T02:00:00Z' && L[0].answers === 2 && L[0].ticket_no === 1042 && L[2].ticket_no === null, L[0]);
  check('reading it wrote nothing', WRITES.length === w0, WRITES.slice(w0));
  MISSING.vp_venue_ratings = true;
  var hnr = await call('/admin/venue-ratings', '{}', { Authorization: 'Bearer ' + OWNER });
  check('before migration 161 HQ is told not ready, with no rows', hnr.status === 200 && hnr.body.not_ready === true && hnr.body.rows.length === 0, hnr);
  MISSING = {}; FAIL['vp_venue_ratings:GET'] = 1;
  var hf = await call('/admin/venue-ratings', '{}', { Authorization: 'Bearer ' + OWNER });
  check('a failed read is a 503, never a confident empty list', hf.status === 503 && !hf.body.rows, hf);
  var many = []; for (var m = 0; m < 1205; m++) many.push({ id: U(2000 + m), invoice_id: 'in_M' + m, rating: 3, answers: 1, created_at: '2026-11-08T01:00:00Z', updated_at: '2026-11-08T01:00:00Z' });
  DB.vp_venue_ratings = many;
  var hm = await call('/admin/venue-ratings', '{}', { Authorization: 'Bearer ' + OWNER });
  check('ALL answers, paged past the database\'s 1,000-row stop', hm.status === 200 && hm.body.rows.length === 1205, hm.body.rows && hm.body.rows.length);

  /* HQ > Reports draws it: the shipped vp-reports-hq.js, its own ratingsHtml. */
  window = { document: { getElementById: function () { return null; } } };
  (0, eval)(readFile('venueplay/app/vp-reports-hq.js'));
  var H = window.VPReports.ratingsHtml({ ok: true, rows: L });
  var order = ['KB-0007', 'in_MID3', 'RH-0001'].map(function (s) { return H.indexOf(s); });
  check('HQ > Reports draws a table: when, venue, receipt, face, comment, ticket', /<th>When<\/th><th>Venue<\/th><th>Receipt<\/th><th>Face<\/th><th>Comment<\/th><th>Ticket<\/th>/.test(H), H.slice(0, 400));
  check('in the Worker\'s order, newest first', order[0] > 0 && order[0] < order[1] && order[1] < order[2], order);
  check('a comment is escaped, never run as HTML', H.indexOf('&lt;b&gt;slow&lt;/b&gt; &amp; &quot;laggy&quot;') !== -1 && H.indexOf('<b>slow</b>') === -1, H);
  check('the face, a changed answer, a missing account, and the ticket link to the help desk',
    /Not quite/.test(H) && /changed, first/.test(H) && /Account not found/.test(H) && /<a href="#help-1042">#1042<\/a>/.test(H), H);
  check('the totals line counts each face', /3 answers: 1 Loving it, 1 Good, 1 Not quite\./.test(H), (/rpRatingsSum">([^<]*)/.exec(H) || [])[1]);
  check('before migration 161, and on a failed read, it says so and shows no list',
    /Run migration 161 first/.test(window.VPReports.ratingsHtml({ ok: true, not_ready: true, rows: [] })) && /Nothing is shown/.test(window.VPReports.ratingsHtml({ error: 'Could not read the answers just now.' })) && !/<table/.test(window.VPReports.ratingsHtml({ error: 'x' })));
  /* The ticket link, run: the shipped loadRatings wires one click handler on the box, and a tap on "#help-1042" opens
     that ticket through the help desk's own openHash, even when the bar already says #help-1042 (no hashchange). */
  var BOX = { attrs: {}, handlers: [], innerHTML: '', getAttribute: function (k) { return this.attrs[k] || null; }, setAttribute: function (k, v) { this.attrs[k] = String(v); },
    addEventListener: function (t, f) { if (t === 'click') this.handlers.push(f); } };
  var OPENED = [], PUSHED = [], POSTS = [];
  window = { document: { getElementById: function (id) { return id === 'rpRatings' ? BOX : null; } },
    history: { pushState: function (a, b, h) { PUSHED.push(h); } },
    VPHelpdesk: { openHash: function (h) { OPENED.push(h); return true; } } };
  (0, eval)(readFile('venueplay/app/vp-reports-hq.js'));
  window.VPReports.init({ post: function (p, b) { POSTS.push(p); return Promise.resolve({ ok: true, rows: L }); } });
  window.VPReports.open(); window.VPReports.open();
  await Promise.resolve(); await Promise.resolve();
  var LINK = { getAttribute: function (k) { return k === 'href' ? '#help-1042' : null; } }, stopped = 0;
  var tap = function (target) { BOX.handlers.forEach(function (f) { f({ target: target, preventDefault: function () { stopped++; } }); }); };
  tap({ closest: function (sel) { return sel === 'a[href^="#help-"]' ? LINK : null; } });
  tap({ closest: function (sel) { return sel === 'a[href^="#help-"]' ? LINK : null; } });
  tap({ closest: function () { return null; } });
  check('the ticket link opens its ticket through the help desk each tap (twice = twice), one handler however often Reports opens, other taps left alone',
    POSTS.join() === '/admin/venue-ratings,/admin/venue-ratings' && BOX.handlers.length === 1 && OPENED.join() === '#help-1042,#help-1042' && PUSHED.length === 2 && stopped === 2 && /#1042<\/a>/.test(BOX.innerHTML),
    [POSTS, BOX.handlers.length, OPENED, PUSHED, stopped]);
  var RP = readFile('venueplay/app/vp-reports-hq.js');
  check('the Reports pane asks for the answers each time it opens, with hq.html\'s own signed-in post', /\n  api\.open = function \(\) \{ openReports\(\); loadRatings\(\); \};\n  root\.VPReports = api;/.test(RP) && /H\.post\("\/admin\/venue-ratings", \{\}\)/.test(RP));

  section('9. MIGRATION 161 HOLDS EVERY FIELD, ONE ROW PER INVOICE, LOCKED');
  var MIG = readFile('venueplay-backend/supabase/venueplay-161-venue-ratings.sql');
  var cols = ['invoice_id', 'invoice_number', 'rating', 'comment', 'founding_id', 'venue_id', 'venue_name', 'stripe_customer_id', 'answers', 'help_ticket_id', 'created_at', 'updated_at'];
  check('a column for every field the Worker writes or HQ reads', cols.every(function (c) { return new RegExp('\\n  ' + c + ' +[a-z]').test(MIG); }), cols.filter(function (c) { return !new RegExp('\\n  ' + c + ' +[a-z]').test(MIG); }));
  check('one row per invoice (a unique index), a face of 1 to 3, a comment of at most 1,000',
    /create unique index if not exists vp_venue_ratings_invoice_uniq on public\.vp_venue_ratings \(invoice_id\);/.test(MIG) && /check \(rating in \(1, 2, 3\)\)/.test(MIG) && /char_length\(comment\) <= 1000/.test(MIG));
  check('locked: RLS on, no policy, anon and authenticated revoked', /alter table public\.vp_venue_ratings enable row level security;/.test(MIG) && /revoke all on public\.vp_venue_ratings from public, anon, authenticated;/.test(MIG) && !/create policy/i.test(MIG));
  /* Run on LIVE Thu 5 Nov 2026 from the branch's only version of the file, so it is kept byte for byte (the 22 Aug rule: its
     header still says NOT RUN), and MIGRATIONS.md is where it says it ran. tools/migrations-parse.test.py holds the same sum. */
  var MIGSUM = SHA.hex(SHA.sha256(SHA.utf8(MIG)));
  var MD = readFile('venueplay-backend/supabase/MIGRATIONS.md');
  check('the file is the one run live (sha256 55538f6b...), and MIGRATIONS.md says it ran and not to run it again',
    MIGSUM === '55538f6b34cb8899c27cd01d38512792506ffa8eee8cc8424ab94d4503e9f401'
    && /RUN LIVE, Thu 5 Nov 2026 \(Dean, read back OK by 20:50\): 150, 151, 152, 154 and 161\./.test(MD)
    && /`venueplay-161-venue-ratings\.sql`[\s\S]{0,1600}ALREADY RUN LIVE[\s\S]{0,400}DO NOT RUN IT AGAIN/.test(MD), MIGSUM);
  var BASE = JSON.parse(readFile('venueplay-backend/supabase/COLUMNS-BASELINE.json')).vp_venue_ratings || [];
  var migCols = ['id'].concat(cols);
  check('the live table (COLUMNS-BASELINE.json) has exactly the columns of this file, so the route writes what is there',
    BASE.length === migCols.length && migCols.every(function (c) { return BASE.indexOf(c) !== -1; }), [BASE, migCols]);
  var RATE = readFile('venueplay/rate/index.html');
  check('the /rate/ page posts exactly what the route reads: i, r, t and comment, as a form, to /venue-rating',
    /fetch\(VP_WORKER \+ "\/venue-rating"/.test(RATE) && /"application\/x-www-form-urlencoded"/.test(RATE)
    && /body: "i=" \+ encodeURIComponent\(i\) \+ "&r=" \+ encodeURIComponent\(r\) \+ "&t=" \+ encodeURIComponent\(t\) \+ "&comment=" \+ encodeURIComponent\(note\)/.test(RATE)
    && /if \(a && a\.ok\) done\("Thanks for the feedback"/.test(RATE));

  section('10. EVERY HQ ROLE SEES THE ANSWERS (Dean, 17 Dec 2026: "All HQ staff can see it")');
  var LIST = /async function vrtAdminList\(request, env, json\) \{[\s\S]*?\n\}/.exec(SRC);
  check('the list route takes ANY HQ login: vpaRequireAdmin with no role list', !!LIST && /const actor = await vpaRequireAdmin\(request, env\);/.test(LIST[0]) && !/vpaRequireAdmin\(request, env, \[/.test(LIST[0]), LIST && LIST[0].slice(0, 200));
  var HQ = readFile('venueplay/app/hq.html');
  var HIDE = /\['audit','flagged','privacy'\]\.forEach/.exec(HQ);
  check('hq.html hides only Audit, Flagged and Privacy from a staff login, never Reports', !!HIDE && !/data-pane="'\+p\+'"[\s\S]{0,40}reports/.test(HQ) && /<button data-pane="reports">/.test(HQ)
    && !/\[[^\]]*'reports'[^\]]*\]\.forEach\(function\(p\)\{ var _ab/.test(HQ));
  check('the Reports tab opens the panel for every role (no role test on the way in)', /if\(pane==="reports" && window\.VPReports\) window\.VPReports\.open\(\);/.test(HQ));
  var RPS = readFile('venueplay/app/vp-reports-hq.js');
  var LR = /function loadRatings\(\) \{[\s\S]*?\n  \}/.exec(RPS);
  check('the panel asks the route whatever the role (loadRatings never reads isOwner)', !!LR && !/isOwner/.test(LR[0]), LR && LR[0]);

  section('11. THE SUBJECT: EXACTLY "venueplay <venue name> feedback"');
  world();
  DB.venueplay_founding[0].venue_name = 'Royal Hotel Tugun Pty Ltd';   // the sign-up's typed name, not what HQ and the TV show
  DB.vp_venues[0].name = 'The Royal Hotel';
  await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'slow' });
  var tk11 = tickets()[0] || {};
  check('the ticket\'s subject is "venueplay The Royal Hotel feedback": lowercase venueplay, the display name, then feedback, no dashes', tk11.subject === 'venueplay The Royal Hotel feedback' && !/[-\u2013\u2014]/.test(tk11.subject), tk11.subject);
  check('the kept answer names the display name too', (ratings()[0] || {}).venue_name === 'The Royal Hotel', ratings()[0]);
  check('vrtSubject: a line break in a name never reaches a header; no venue = the receipt number; nothing = unknown venue',
    vrtSubject('The\r\nBcc: x@y.z Inn', 'RH-1') === 'venueplay The Bcc: x@y.z Inn feedback' && vrtSubject(null, 'XX-0003') === 'venueplay receipt XX-0003 feedback' && vrtSubject('', '') === 'venueplay unknown venue feedback',
    [vrtSubject('The\r\nBcc: x@y.z Inn', 'RH-1'), vrtSubject(null, 'XX-0003'), vrtSubject('', '')]);

  section('12. THE ALERT GOES ONLY TO WHO TICKED IT (migration 268)');
  function ticked(on) { DB.vp_platform_admins.forEach(function (a) { a.alert_receipt_survey = on.indexOf(a.auth_user_id) >= 0; }); }
  function people() { DB.auth = [{ id: OWNER, email: 'dean@venueplay.com.au' }, { id: ACCTS, email: 'accounts@venueplay.com.au' }, { id: STAFF, email: 'helper@venueplay.com.au' }]; }
  world(); people(); ticked([]);
  await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001'), comment: 'love it' });
  await rate({ i: 'in_TEST0002', r: '1', t: tok('in_TEST0002'), comment: 'not great' });
  check('every tick off (the default): no email at all, for Loving it or Not quite', sent.length === 0 && tickets().length === 1, sent.map(function (m) { return m.to; }));
  world(); people(); ticked([OWNER, STAFF]);
  var a1 = await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001'), comment: 'The <b>trivia</b> night is a hit' });
  var to1 = sent.map(function (m) { return String(m.to); }).sort();
  check('a Loving it answer emails each ticked login at its login email, nobody else', a1.status === 200 && to1.join() === 'dean@venueplay.com.au,helper@venueplay.com.au', to1);
  check('the alert subject is exactly "venueplay The Royal Hotel feedback"', sent.length === 2 && sent.every(function (m) { return m.subject === 'venueplay The Royal Hotel feedback'; }), sent.map(function (m) { return m.subject; }));
  check('through the help desk\'s alert mail: its sender, its headers, reply to hello@ (never the venue)',
    sent.every(function (m) { return /Help Desk <hello@send\.venueplay\.com\.au>$/.test(m.from) && m.headers && m.headers['X-VP-Help'] === 'alert' && m.headers['Auto-Submitted'] === 'auto-generated' && m.reply_to === 'hello@venueplay.com.au'; }), sent[0]);
  check('the email has the face, the receipt and the comment, escaped, and a link to HQ > Reports',
    /Loving it/.test(sent[0].html) && /RH-0001/.test(sent[0].html) && /The &lt;b&gt;trivia&lt;\/b&gt; night/.test(sent[0].html) && !/<b>trivia<\/b>/.test(sent[0].html) && /hq\.html#reports/.test(sent[0].html), sent[0].html && sent[0].html.slice(0, 300));
  sent.length = 0;
  await rate({ i: 'in_TEST0001', r: '3', t: tok('in_TEST0001'), comment: 'The <b>trivia</b> night is a hit' });
  check('the same answer sent again tells nobody twice', sent.length === 0, sent.length);
  await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'Actually the TV dropped out' });
  check('a changed answer is told again, once per ticked login, with its new ticket', sent.length === 2 && /changed answer/.test(sent[0].html) && /#help-\d+/.test(sent[0].html) && tickets().length === 1, sent.map(function (m) { return m.to; }));
  world(); people(); ticked([ACCTS]); DB.auth[1].email = 'not an email';
  await rate({ i: 'in_TEST0001', r: '2', t: tok('in_TEST0001') });
  check('a ticked login with no usable email is skipped, never mailed', sent.length === 0, sent);
  /* Before migration 268 the column is not there: PostgREST answers 400 42703 to any read or write that names it. */
  world(); people();
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) { var u = String(url);
    if (/\/rest\/v1\/vp_platform_admins/.test(u) && (/alert_receipt_survey/.test(u) || /alert_receipt_survey/.test(String(opts && opts.body || ''))))
      return RS(400, { code: '42703', message: 'column vp_platform_admins.alert_receipt_survey does not exist' });
    return realFetch(url, opts); };
  var pre = await rate({ i: 'in_TEST0001', r: '1', t: tok('in_TEST0001'), comment: 'before 268' });
  check('before migration 268: the answer and its ticket are kept, nobody is emailed', pre.status === 200 && ratings().length === 1 && tickets().length === 1 && sent.length === 0, [pre, sent.length]);
  var g268 = await call('/admin/venue-rating-alerts', '{}', { Authorization: 'Bearer ' + OWNER });
  check('before 268 HQ is told: ready false, everyone listed and off', g268.status === 200 && g268.body.ready === false && g268.body.mig === 268 && g268.body.team.length === 3 && g268.body.team.every(function (x) { return x.on === false; }), g268.body);
  var s268 = await call('/admin/venue-rating-alerts', JSON.stringify({ action: 'set', id: OWNER, on: true }), { Authorization: 'Bearer ' + OWNER });
  check('before 268 a tick answers 503 "Run migration 268 first" and writes nothing', s268.status === 503 && /Run migration 268 first/.test(s268.body.error) && DB.vp_admin_audit.length === 0, s268);
  globalThis.fetch = realFetch;

  section('13. WHO CAN TICK WHOM: ANY HQ LOGIN ITSELF, AN OWNER ANYONE');
  world(); people(); ticked([]);
  var AL = function (who, body) { return call('/admin/venue-rating-alerts', JSON.stringify(body || {}), who ? { Authorization: 'Bearer ' + who } : {}); };
  check('not signed in: 401; a venue login: 403', (await AL(null)).status === 401 && (await AL(HOST)).status === 403);
  var gs = await AL(STAFF);
  check('a staff login reads the list: every HQ login, all off, its own id, not an owner', gs.status === 200 && gs.body.ready === true && gs.body.team.length === 3 && gs.body.team.every(function (x) { return x.on === false; }) && gs.body.me === STAFF && gs.body.can_all === false, gs.body);
  var ss = await AL(STAFF, { action: 'set', id: STAFF, on: true });
  check('a staff login ticks itself: saved, one audit row', ss.status === 200 && DB.vp_platform_admins[2].alert_receipt_survey === true && DB.vp_admin_audit.length === 1 && DB.vp_admin_audit[0].action === 'receipt_survey_alert' && DB.vp_admin_audit[0].actor_admin === STAFF, [ss.body, DB.vp_admin_audit]);
  var so = await AL(STAFF, { action: 'set', id: OWNER, on: true });
  var sa = await AL(ACCTS, { action: 'set', id: STAFF, on: false });
  check('staff and accounts cannot change somebody else\'s tick (403, nothing written)', so.status === 403 && sa.status === 403 && DB.vp_platform_admins[0].alert_receipt_survey === false && DB.vp_platform_admins[2].alert_receipt_survey === true && DB.vp_admin_audit.length === 1, [so, sa]);
  var oo = await AL(OWNER, { action: 'set', id: ACCTS, on: true });
  check('an owner ticks anyone, and the answer is the new list', oo.status === 200 && DB.vp_platform_admins[1].alert_receipt_survey === true && oo.body.team.filter(function (x) { return x.id === ACCTS; })[0].on === true && oo.body.can_all === true, oo.body);
  var bad1 = await AL(OWNER, { action: 'set', id: 'not-a-login', on: true }), bad2 = await AL(OWNER, { action: 'set', id: ACCTS, on: 'yes' }), bad3 = await AL(OWNER, { action: 'set', id: U(55), on: true });
  check('a bad id, a tick that is not true/false, and a login that is not there are refused', bad1.status === 400 && bad2.status === 400 && bad3.status === 404, [bad1.status, bad2.status, bad3.status]);
  sent.length = 0;
  await rate({ i: 'in_TEST0002', r: '2', t: tok('in_TEST0002') });
  check('then a Good answer emails exactly the two ticked logins', sent.map(function (m) { return String(m.to); }).sort().join() === 'accounts@venueplay.com.au,helper@venueplay.com.au', sent.map(function (m) { return m.to; }));
  /* HQ > Reports draws the ticks: the shipped alertsHtml. */
  window = { document: { getElementById: function () { return null; } } };
  (0, eval)(readFile('venueplay/app/vp-reports-hq.js'));
  var AH = window.VPReports.alertsHtml({ ok: true, ready: true, me: STAFF, can_all: false, team: [{ id: OWNER, label: 'Dean <b>', role: 'owner', on: true }, { id: STAFF, label: 'Helper', role: 'staff', on: false }] });
  check('HQ > Reports shows a tick per HQ login: own tick open, others shut for a non-owner, names escaped, the subject said',
    /data-alert-id="61000000-0000-4000-8000-000000000009" checked disabled>/.test(AH) && /data-alert-id="61000000-0000-4000-8000-000000000007">/.test(AH) && /Dean &lt;b&gt;/.test(AH) && /venueplay &lt;venue name&gt; feedback/.test(AH) && /\(you\)/.test(AH), AH);
  var AO = window.VPReports.alertsHtml({ ok: true, ready: true, me: OWNER, can_all: true, team: [{ id: STAFF, label: 'Helper', role: 'staff', on: false }] });
  var AN = window.VPReports.alertsHtml({ ok: true, ready: false, mig: 268, me: OWNER, can_all: true, team: [{ id: OWNER, label: 'Dean', role: 'owner', on: false }] });
  check('an owner can tick anyone; before 268 every tick is shut and it says Run migration 268 first',
    /data-alert-id="61000000-0000-4000-8000-000000000007">/.test(AO) && /Run migration 268 first/.test(AN) && /disabled>/.test(AN), [AO, AN]);
  var M268 = readFile('venueplay-backend/supabase/venueplay-268-receipt-survey-alert.sql');
  check('migration 268 adds ONE boolean column, not null, default false, on vp_platform_admins, and nothing else',
    /alter table public\.vp_platform_admins add column if not exists alert_receipt_survey boolean not null default false;/.test(M268) && (M268.match(/^\s*alter table/gmi) || []).length === 1 && !/create policy|grant |create (or replace )?function|create trigger/i.test(M268.split('VP-STAGING-GUARD-END')[1]), (M268.match(/^\s*alter table.*$/gmi) || []));

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('all ' + ran + ' checks passed'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); bad++; print('FAILED'); });
