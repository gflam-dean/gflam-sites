/* THE MONTHLY EMAIL SIGN-UP, RUN AND NOT WORD-SEARCHED (31 Oct 2026; migration 134).

   For the venue that is "too scared to call us": one email a month from a small form on the sales
   pages. Runs the REAL billing Worker (tools/rig-billing-worker.js: only the network, Resend and the
   database are fakes) through its REAL router:
     1. POST /subscribe keeps one row: the address lower-cased, the venue, the page, the utm tags, the
        consent words and version, when, and the state from Cloudflare, never an address
     2. the same address again (any case) is the same answer, one row, no second email
     3. a bad address or an over-long venue is refused with nothing kept
     4. the honeypot: told it worked, nothing kept, nothing sent
     5. the limits: per network and per address
     6. an address on vp_unsubscribes that signs up again is BACK ON (Dean, 31 Oct 2026): fresh consent,
        resubscribed_at, its opt-out row kept as the record and still read by every other check; a later
        unsubscribe wins again, from either record, a tie is a stop; an unreadable list keeps nothing
     7. THE OFF SWITCH: nothing is sent unless SUBSCRIBE_EMAILS is exactly 'on'; on, one email from
        hello@, a real signed one-click List-Unsubscribe on api.venueplay.com.au, the unsubscribe link
        on venueplay.com.au, no .dev anywhere, no Gflam, no em dash, the venue's name escaped
     8. before migration 134: the form is told "not ready" and nothing is kept or sent; HQ says run it
     9. Turnstile, when its secret is set
    10. HQ > Subscribers: owner or accounts only; each row's state; counts by week and by page; the
        venue or prospect each one matches (by email, by domain but never a free mailbox, by whole name)
    11. the CSV: audited, a formula in a typed venue name cannot run in a spreadsheet, and nothing is
        exported when the unsubscribe list cannot be read
    12. the list the monthly email reads: active only, never anyone on vp_unsubscribes, never a live
        venue's contact (their report carries the news), paged past 1,000, and it THROWS rather than
        hand back a list it could not check
    13. nothing anywhere calls Instantly, opens a sales ticket or emails HQ: a subscriber is not a cold lead
    14. migration 134 has a column for every field the Worker writes

   Run from the repo root:  jsc tools/test-vp-subscribers.js */
/* A FIXED CLOCK (Jobs clock pin, 30 Nov 2026). "This week" rows are built from now, and the Worker reads now as
   Date.now() and new Date(). In the first hour of a Brisbane Monday those disagree on the week (the 2 am night rule),
   so this suite went red (2 of its 116 checks FAILED) from 00:00 to 01:00 every Monday (it passed from 01:00). Every reading of the clock here, the Worker's and the
   page's included, is Wednesday 25 Nov 2026 12:00 Brisbane (02:00 UTC). No product code changes. */
var VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
Date = (function (Base) { class FixedDate extends Base { constructor(...a) { if (a.length === 0) super(VP_FIXED_NOW); else super(...a); } static now() { return VP_FIXED_NOW; } } return FixedDate; })(Date);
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
/* A REAL HMAC for the unsubscribe token (the same stand-in the billing page rig uses), so
   the token in the List-Unsubscribe header can be checked against the one the route will accept. */
load('partyplay-backend/worker/_test-sha256.js');
if (typeof TextEncoder === 'undefined') globalThis.TextEncoder = function () { this.encode = function (s) { return { _s: String(s) }; }; };
var __rnd = 11;
crypto = { subtle: {
  digest: function (alg, b) { var s = b && b._s !== undefined ? b._s : String(b); var h = SHA.sha256 ? SHA.sha256(s) : null;
    if (h) return Promise.resolve(new Uint8Array(h).buffer);
    var out = new Uint8Array(32), x = 2166136261 >>> 0; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; out[i % 32] ^= x & 255; } return Promise.resolve(out.buffer); },
  importKey: function (fmt, k) { return Promise.resolve({ _k: k._s }); },
  sign: function (alg, key, msg) { return Promise.resolve(new Uint8Array(SHA.hmac(key._k, msg._s)).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }

/* EVERY ADDRESS THE WORKER ASKED FOR, all suite long, so section 13 can say what was never called. */
var ASKED = [], MISSING = {}, TURNSTILE_SAYS = null, NO_PC = false, PC_REFUSED = 0;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url); ASKED.push(u);
  var t = /\/rest\/v1\/([a-z_]+)/.exec(u);
  /* BEFORE MIGRATION 141 (2 Nov 2026): vp_subscribers is there but has no postcode or au_state, and PostgREST
     refuses any write naming them (PGRST204) and any read selecting them (42703), as it does live. */
  if (t && t[1] === 'vp_subscribers' && NO_PC) {
    var m0 = (opts && opts.method) || 'GET';
    if ((m0 === 'POST' || m0 === 'PATCH') && /"(postcode|au_state)"\s*:/.test(String(opts.body || ''))) {
      PC_REFUSED++; return RS(400, { code: 'PGRST204', message: "Could not find the 'postcode' column of 'vp_subscribers' in the schema cache" });
    }
    if (m0 === 'GET' && /select=[^&]*(postcode|au_state)/.test(decodeURIComponent(u))) { PC_REFUSED++; return RS(400, { code: '42703', message: 'column vp_subscribers.postcode does not exist' }); }
  }
  if (t && MISSING[t[1]]) return RS(404, { code: 'PGRST205', message: "Could not find the table 'public." + t[1] + "' in the schema cache" });
  /* A PATCH of the monthly email's claims asking for return=representation is answered with the rows it changed, as
     PostgREST does (the shared rig answers every PATCH 204): "marked N" must be the real number (review 28 Dec delta, NIT 1). */
  if (t && t[1] === 'vp_monthly_email_sends' && opts && opts.method === 'PATCH' && /return=representation/.test(String((opts.headers || {}).Prefer || ''))) {
    var pBefore = (DB.vp_monthly_email_sends || []).map(function (x) { return JSON.stringify(x); });
    return rigFetch(url, opts).then(function () { return RS(200, (DB.vp_monthly_email_sends || []).filter(function (x, i) { return JSON.stringify(x) !== pBefore[i]; })); });
  }
  if (/challenges\.cloudflare\.com\/turnstile/.test(u)) { var tb = JSON.parse(opts.body); return RS(200, { success: TURNSTILE_SAYS === tb.response }); }
  return rigFetch(url, opts);
};
function U(n) { return '54000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9), ACCTS = U(8), STAFF = U(7), OWNER = U(6);
function world() {
  DB = {}; sent.length = 0; FAIL = {}; MISSING = {}; TURNSTILE_SAYS = null; NO_PC = false; PC_REFUSED = 0;
  delete ENV.SUBSCRIBE_EMAILS; delete ENV.TURNSTILE_SECRET;
  ENV.VP_UNSUB_SECRET = 'subscribers-suite-secret';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFF, label: 'Helper', role: 'staff' }];
  DB.vp_subscribers = []; DB.vp_unsubscribes = []; DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_prospects = []; DB.vp_admin_audit = []; DB.vp_help_tickets = [];
}
var IPN = 0;
function freshIp() { IPN++; return '203.0.113.' + IPN; }
function req(path, body, headers, cf) {
  var h = {}; Object.keys(headers || {}).forEach(function (k) { h[k.toLowerCase()] = headers[k]; });
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://api.venueplay.com.au' + path, cf: cf || undefined,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, headers, cf) {
  var res = await _d.fetch(req(path, body, headers, cf), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
function sub(body, ip, cf) { return call('/subscribe', body, { 'cf-connecting-ip': ip || freshIp() }, cf); }
var AS = function (who) { return { Authorization: 'Bearer ' + who }; };
function rows() { return DB.vp_subscribers || []; }
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
/* The Worker's constants, read from the shipped file (a const in the Worker is not a global here). */
function K(name) { var m = new RegExp('^const ' + name + ' = ([^;]+);', 'm').exec(SRC); if (!m) throw new Error('cannot find ' + name + ' in the Worker'); return (0, eval)('(' + m[1] + ')'); }
var VPS_CONSENT_TEXT = K('VPS_CONSENT_TEXT'), VPS_CONSENT_VERSION = K('VPS_CONSENT_VERSION'), VPS_MAX_PER_IP = K('VPS_MAX_PER_IP'), VPS_MAX_PER_EMAIL = K('VPS_MAX_PER_EMAIL');

(async function () {
  section('1. A SIGN-UP KEEPS ONE ROW, WITH THE WORDS THEY AGREED TO');
  world();
  var r = await sub({ email: '  Kim@KirraBeachHotel.com.au ', venue: ' Kirra Beach Hotel ', source: 'home',
    utm: { utm_source: 'instantly', utm_campaign: 'nov-offer', gclid: 'nope', utm_term: '' }, website: '' }, '198.51.100.7',
    { country: 'AU', regionCode: 'QLD', region: 'Queensland' });
  check('POST /subscribe answers 200 {ok:true} and nothing else', r.status === 200 && JSON.stringify(r.body) === '{"ok":true}', r);
  var k = rows()[0] || {};
  check('one row, the address trimmed and lower-cased', rows().length === 1 && k.email === 'kim@kirrabeachhotel.com.au', rows());
  check('the venue as typed (trimmed), the page it came from', k.venue_name === 'Kirra Beach Hotel' && k.source === 'home', k);
  check('only the utm tags are kept, and only the ones with a value', JSON.stringify(k.utm) === '{"utm_source":"instantly","utm_campaign":"nov-offer"}', k.utm);
  check('the consent words kept are the Worker\'s own, with their version and the time', k.consent_text === VPS_CONSENT_TEXT
    && k.consent_version === VPS_CONSENT_VERSION && isFinite(Date.parse(k.consent_at)) && /Unsubscribe any time/.test(k.consent_text), k);
  check('Cloudflare\'s country and Australian state are kept, the network address is not', k.country === 'AU' && k.region === 'QLD'
    && JSON.stringify(k).indexOf('198.51.100.7') < 0, k);
  check('it is on the list (active), and with the switch off nothing is sent', k.status === 'active' && !k.held_reason && sent.length === 0 && !k.confirm_sent_at, [k.status, sent.length]);
  await sub({ email: 'other@thecommercial.com.au', source: 'somewhere-else' });
  check('a page the Worker does not know is kept as "site"; no venue is fine', (rows()[1] || {}).source === 'site' && (rows()[1] || {}).venue_name === null, rows()[1]);
  await sub({ email: 'outback@pub.com.au' }, null, { country: 'NZ', regionCode: 'AUK' });
  check('outside Australia only the country is kept', (rows()[2] || {}).country === 'NZ' && (rows()[2] || {}).region === null, rows()[2]);

  section('2. THE SAME ADDRESS AGAIN: SAME ANSWER, ONE ROW, NO SECOND EMAIL');
  world(); ENV.SUBSCRIBE_EMAILS = 'on';
  var a1 = await sub({ email: 'pat@royalhotel.com.au', source: 'offer' });
  var a2 = await sub({ email: 'PAT@RoyalHotel.com.au', venue: 'The Royal Hotel', source: 'home' });
  var a3 = await sub({ email: 'pat@royalhotel.com.au ', venue: 'Somewhere Else' });
  check('three tries, three identical answers', JSON.stringify(a1) === JSON.stringify(a2) && JSON.stringify(a2) === JSON.stringify(a3) && a1.status === 200, [a1, a2, a3]);
  check('still one row, still the first page it came from', rows().length === 1 && rows()[0].source === 'offer', rows());
  check('a venue left off the first time is kept the second time, and never overwritten after', rows()[0].venue_name === 'The Royal Hotel', rows()[0]);
  check('one confirmation email, not three', sent.length === 1, sent.length);

  section('3. A BAD ADDRESS OR AN OVER-LONG VENUE IS REFUSED, NOTHING KEPT');
  world();
  var bads = ['', 'kim@', 'no-at-sign.com.au', 'a@b', 'two@@at.com.au', 'kim@pub.com.au,evil@x.com', 'x'.repeat(250) + '@pub.com.au'];
  var refused = [];
  for (var i = 0; i < bads.length; i++) { var rb = await sub({ email: bads[i] }); refused.push(rb.status === 400 && !!rb.body.error); }
  check('each of ' + bads.length + ' bad addresses is a 400 with a plain reason', refused.every(Boolean), refused);
  var lv = await sub({ email: 'ok@pub.com.au', venue: 'V'.repeat(121) });
  check('a venue name over 120 characters is refused', lv.status === 400 && /too long/.test(lv.body.error || ''), lv);
  check('nothing was kept from any of them', rows().length === 0, rows());

  section('4. THE HONEYPOT: TOLD IT WORKED, NOTHING KEPT, NOTHING SENT');
  world(); ENV.SUBSCRIBE_EMAILS = 'on';
  var hp = await sub({ email: 'bot@spam.example', website: 'http://spam.example' });
  check('a filled website field answers {ok:true}', hp.status === 200 && hp.body.ok === true, hp);
  check('and keeps no row and sends no email', rows().length === 0 && sent.length === 0, [rows().length, sent.length]);

  section('5. THE LIMITS: PER NETWORK AND PER ADDRESS');
  world();
  var ip = freshIp(), st = [];
  for (var n = 0; n < VPS_MAX_PER_IP + 1; n++) st.push((await sub({ email: 'n' + n + '@limits.com.au' }, ip)).status);
  check('the network gets ' + VPS_MAX_PER_IP + ' sign-ups an hour, and the next is a 429', st.slice(0, VPS_MAX_PER_IP).every(function (s) { return s === 200; }) && st[VPS_MAX_PER_IP] === 429, st);
  check('the refused one kept nothing', rows().length === VPS_MAX_PER_IP, rows().length);
  check('another network is not held up by it', (await sub({ email: 'elsewhere@limits.com.au' })).status === 200);
  var es = [];
  for (var m = 0; m < VPS_MAX_PER_EMAIL + 1; m++) es.push((await sub({ email: 'same@target.com.au' })).status);
  check('one address can be tried ' + VPS_MAX_PER_EMAIL + ' times an hour from anywhere, then 429 (the form cannot flood an inbox)',
    es.slice(0, VPS_MAX_PER_EMAIL).every(function (s) { return s === 200; }) && es[VPS_MAX_PER_EMAIL] === 429, es);

  section('6. SOMEONE WHO UNSUBSCRIBED AND SIGNS UP AGAIN IS BACK ON, AND A LATER UNSUBSCRIBE WINS AGAIN');
  world(); ENV.SUBSCRIBE_EMAILS = 'on';
  DB.vp_unsubscribes = [{ id: 'u1', email: 'Stop@PubOnTheCorner.com.au', source: 'link', created_at: '2026-10-01T00:00:00Z' },
                        { id: 'u2', email: 'a_b@corner.com.au', source: 'manual', created_at: '2026-09-01T00:00:00Z' }];
  var u1Before = JSON.stringify(DB.vp_unsubscribes[0]);
  var fresh = await sub({ email: 'fresh@pubonthecorner.com.au' });
  var back = await sub({ email: 'stop@pubonthecorner.com.au', venue: 'Pub on the Corner' });
  check('an address on vp_unsubscribes (stored in another case) gets exactly the answer a new sign-up gets',
    JSON.stringify(back) === JSON.stringify(fresh) && back.status === 200, [back, fresh]);
  var h = rows().filter(function (x) { return x.email === 'stop@pubonthecorner.com.au'; })[0] || {};
  check('it is ACTIVE with fresh consent: a new consent_at after the unsubscribe, and a resubscribed_at', h.status === 'active' && !h.held_reason
    && Date.parse(h.consent_at) > Date.parse('2026-10-01T00:00:00Z') && h.resubscribed_at === h.consent_at && h.consent_text === VPS_CONSENT_TEXT, h);
  check('a first-time sign-up has no resubscribed_at', (rows().filter(function (x) { return x.email === 'fresh@pubonthecorner.com.au'; })[0] || {}).resubscribed_at === null);
  check('their vp_unsubscribes row is kept exactly as it was, as the record', DB.vp_unsubscribes.length === 2 && JSON.stringify(DB.vp_unsubscribes[0]) === u1Before, DB.vp_unsubscribes);
  check('with the switch on they get the one welcome, like anyone new', sent.length === 2 && sent[1].to[0] === 'stop@pubonthecorner.com.au', sent.map(function (x) { return x.to; }));
  var mlist = (await vpsMonthlyRecipients(ENV)).map(function (x) { return x.email; });
  check('they are on the monthly list', mlist.indexOf('stop@pubonthecorner.com.au') >= 0 && mlist.indexOf('fresh@pubonthecorner.com.au') >= 0, mlist);
  check('every other check still leaves them out: vp_unsubscribes still names them for the win-back, the venue export and cold outreach',
    (await vpaUnsubscribedSet(ENV))['stop@pubonthecorner.com.au'] === true);
  check('and the report sender is told they are back on for the monthly email (vpsBackOn)', (await vpsBackOn(ENV))['stop@pubonthecorner.com.au'] === true && !(await vpsBackOn(ENV))['fresh@pubonthecorner.com.au']);
  // A LATER UNSUBSCRIBE WINS AGAIN. Through the Worker's own one-click route, then dated so the order is plain.
  var tokS = await vpUnsubToken(ENV, 'stop@pubonthecorner.com.au');
  var uq = await _d.fetch({ method: 'POST', url: 'https://api.venueplay.com.au/unsubscribe?e=stop%40pubonthecorner.com.au&t=' + tokS + '&c=monthly-news',
    headers: { get: function () { return null; } }, text: function () { return Promise.resolve('List-Unsubscribe=One-Click'); } }, ENV);
  var t0 = Date.now();
  h.consent_at = h.resubscribed_at = new Date(t0 - 120000).toISOString();
  DB.vp_unsubscribes.filter(function (x) { return x.email === 'stop@pubonthecorner.com.au'; }).forEach(function (x) { x.created_at = new Date(t0 - 60000).toISOString(); });
  mlist = (await vpsMonthlyRecipients(ENV)).map(function (x) { return x.email; });
  check('they unsubscribe again (one-click, 200): off the monthly list straight away', uq.status === 200 && mlist.indexOf('stop@pubonthecorner.com.au') < 0, [uq.status, mlist]);
  check('and vpsBackOn no longer names them', !(await vpsBackOn(ENV))['stop@pubonthecorner.com.au']);
  sent.length = 0;
  await sub({ email: 'stop@pubonthecorner.com.au' });
  h = rows().filter(function (x) { return x.email === 'stop@pubonthecorner.com.au'; })[0] || {};
  mlist = (await vpsMonthlyRecipients(ENV)).map(function (x) { return x.email; });
  check('and a third time signing up brings them back again, consent now later than the latest stop, still one row',
    rows().filter(function (x) { return x.email === 'stop@pubonthecorner.com.au'; }).length === 1 && Date.parse(h.consent_at) >= t0 && mlist.indexOf('stop@pubonthecorner.com.au') >= 0 && sent.length === 1, [h, mlist]);
  // The latest stop is whichever record says later: the first row's last_unsubscribed_at, or the subscriber row's own unsubscribed_at.
  var later = new Date(Date.parse(h.consent_at) + 1000).toISOString();
  DB.vp_unsubscribes.forEach(function (x) { if (x.email === 'Stop@PubOnTheCorner.com.au') x.last_unsubscribed_at = later; });
  check('a repeat opt-out noted on the first row (last_unsubscribed_at, the trigger) after their consent: off again', (await vpsMonthlyRecipients(ENV)).every(function (x) { return x.email !== 'stop@pubonthecorner.com.au'; }));
  DB.vp_unsubscribes.forEach(function (x) { delete x.last_unsubscribed_at; });
  var fr = rows().filter(function (x) { return x.email === 'fresh@pubonthecorner.com.au'; })[0];
  fr.unsubscribed_at = new Date(Date.parse(fr.consent_at) + 1000).toISOString();
  check('the subscriber row\'s own unsubscribed_at after its consent: off as well, with nothing on vp_unsubscribes', (await vpsMonthlyRecipients(ENV)).every(function (x) { return x.email !== 'fresh@pubonthecorner.com.au'; }));
  fr.unsubscribed_at = fr.consent_at;
  check('a tie between consent and unsubscribe is a stop', (await vpsMonthlyRecipients(ENV)).every(function (x) { return x.email !== 'fresh@pubonthecorner.com.au'; }));
  DB.vp_unsubscribes.push({ id: 'u3', email: 'axb@corner.com.au', source: 'manual', created_at: '2026-09-01T00:00:00Z' });
  await sub({ email: 'A_B@corner.com.au' });
  await sub({ email: 'a.b@corner.com.au' });
  var ab = rows().filter(function (x) { return x.email === 'a_b@corner.com.au'; })[0] || {}, adot = rows().filter(function (x) { return x.email === 'a.b@corner.com.au'; })[0] || {};
  check('the match is the whole address, any case: a_b@ on the list comes back as re-subscribed; the _ is never a wildcard (axb@ on the list says nothing about a.b@)',
    !!ab.resubscribed_at && adot.status === 'active' && adot.resubscribed_at === null, [ab.resubscribed_at, adot.resubscribed_at]);
  sent.length = 0; FAIL['vp_unsubscribes:GET'] = 1;
  var down = await sub({ email: 'unsure@pub.com.au' });
  check('an unsubscribe list that cannot be read: 503, try again', down.status === 503 && /try again/i.test(down.body.error || ''), down);
  check('and nothing is kept or sent', !rows().some(function (x) { return x.email === 'unsure@pub.com.au'; }) && sent.length === 0);

  section('7. THE OFF SWITCH, AND THE ONE EMAIL WHEN IT IS ON');
  var tried = [['unset', undefined], ['ON', 'ON'], ['yes', 'yes'], ['1', '1'], ['off', 'off']];
  for (var t = 0; t < tried.length; t++) {
    world(); if (tried[t][1] !== undefined) ENV.SUBSCRIBE_EMAILS = tried[t][1];
    await sub({ email: 'switch' + t + '@pub.com.au' });
    check('SUBSCRIBE_EMAILS ' + tried[t][0] + ': the sign-up is kept and NOTHING is sent', rows().length === 1 && sent.length === 0, sent.length);
  }
  world(); ENV.SUBSCRIBE_EMAILS = ' on ';
  await sub({ email: 'Jo@TheBowlo.com.au', venue: '<b>Jo\'s</b> & Bowlo' });
  var e = sent[0] || {}, all = JSON.stringify(e);
  check('on: exactly one email, to the address that signed up', sent.length === 1 && JSON.stringify(e.to) === '["jo@thebowlo.com.au"]', sent.map(function (s) { return s.to; }));
  check('from hello@ on our own sending domain, replies to hello@venueplay.com.au', e.from === 'venueplay <hello@send.venueplay.com.au>' && e.reply_to === 'hello@venueplay.com.au', [e.from, e.reply_to]);
  var lu = (e.headers || {})['List-Unsubscribe'] || '';
  var tok = await vpUnsubToken(ENV, 'jo@thebowlo.com.au');
  check('List-Unsubscribe is a SIGNED one-click on api.venueplay.com.au, plus the mailto', lu.indexOf('<https://api.venueplay.com.au/unsubscribe?e=jo%40thebowlo.com.au&t=' + tok + '&c=subscriber>') === 0
    && /<mailto:hello@venueplay\.com\.au\?subject=unsubscribe>/.test(lu) && /^[0-9a-f]{32}$/.test(tok), lu);
  check('List-Unsubscribe-Post says One-Click, so the mail app shows its own button', (e.headers || {})['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', e.headers);
  var unsubPost = await (async function () { var res = await _d.fetch({ method: 'POST', url: 'https://api.venueplay.com.au/unsubscribe?e=jo%40thebowlo.com.au&t=' + tok + '&c=subscriber',
    headers: { get: function () { return null; } }, text: function () { return Promise.resolve('List-Unsubscribe=One-Click'); } }, ENV); return res; })();
  check('and pressing it really records the opt-out (the route accepts that token)', unsubPost.status === 200 && DB.vp_unsubscribes.some(function (x) { return x.email === 'jo@thebowlo.com.au'; }), unsubPost.status);
  check('the body links unsubscribe on venueplay.com.au and says why they got it', /href="https:\/\/www\.venueplay\.com\.au\/unsubscribe\?e=jo%40thebowlo\.com\.au"/.test(e.html || '')
    && /signed up for the venueplay monthly email/.test(e.html || ''), (e.html || '').slice(-700));
  var wbtn = /<a [^>]*href="([^"]*)"[^>]*>\s*Have a look at venueplay\s*<\/a>/.exec(e.html || '');
  check('the welcome button goes to the HOME PAGE with the subscriber utm tags, and says what it is', !!wbtn && /^https:\/\/(www\.)?venueplay\.com\.au\/\?utm_source=subscriber&(amp;)?utm_medium=email&(amp;)?utm_campaign=welcome$/.test(wbtn[1]), wbtn && wbtn[1]);
  check('the old "See how a night runs" button and any /see-a-night or /quick link are gone from the welcome', !/See how a night runs/i.test(e.html || '') && !/see-a-night|\/quick/i.test(e.html || '') && !/See how a night runs/i.test(e.text || ''), (e.html || '').slice(0, 600));
  check('no .dev address anywhere: subject, html, text or headers', !/\.dev\b/i.test(all) && !/workers\.dev/i.test(all));
  check('"venueplay, ABN 35 679 383 049", never Gflam', /venueplay, ABN 35 679 383 049/.test(e.html || '') && !/gflam/i.test(all));
  check('no em dash, no "call you", and it says nobody will ring them', !/\u2014|&mdash;/.test(all) && !/call you/i.test(all) && /nobody will ring you/i.test(e.html || ''));
  check('the venue name they typed is escaped, never markup', /for &lt;b&gt;Jo&#39;s&lt;\/b&gt; &amp; Bowlo/.test(e.html || '') && (e.html || '').indexOf('<b>Jo') < 0, (e.html || '').slice(0, 900));
  check('it has a plain-text part and a subject under 45 characters', !!e.text && e.text.length > 100 && (e.subject || '').length <= 45 && !!e.subject, [e.subject, (e.text || '').length]);
  check('the row says when the email went', !!(rows()[0] || {}).confirm_sent_at);
  /* INBOX 1012 item 5 (2 Dec 2026): it promised "Once a month" and "Your first one lands early <month>", and nothing sends
     subscribers an email. It now says what happens. THE LINT: while no code calls vpsMonthlyRecipients (the list a
     subscriber sender would read), the confirmation may not promise a monthly email, a month, or a first-email date. */
  var SRCW = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var SRCNC = SRCW.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/mg, ' ');   // comments out: a note that shows the join is not a sender
  var senderBuilt = (SRCNC.match(/vpsMonthlyRecipients\(/g) || []).length - (SRCNC.match(/function\s+vpsMonthlyRecipients\(/g) || []).length > 0;
  var eBody = (e.subject || '') + ' ' + (e.html || '').replace(/You are getting this because[\s\S]*$/, '').replace(/<[^>]+>/g, ' ');
  /* 15 Dec 2026 (Jobs row 677): the sender IS built now (vpmeRecipients calls vpsMonthlyRecipients), behind MONTHLY_EMAIL and an
     HQ press each month. The confirmation's words stay as they are until Dean says otherwise (builds/monthly-email-15dec.md):
     still no month and no date, because nothing promises when the first one is pressed. */
  check('the monthly sender is built (a live call of vpsMonthlyRecipients, in vpmeRecipients) and the confirmation still names no month and no date: not "once a month", "a month", "lands early" or a month name',
    senderBuilt && /async function vpmeRecipients\(env\) \{\s+const base = await vpsMonthlyRecipients\(env\);/.test(SRCNC) && !/once a month|a month\b|monthly email|lands early|first one|(January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(eBody), [senderBuilt, eBody.replace(/\s+/g, ' ').slice(0, 500)]);
  check('it says what does happen, in these words: "When we have news worth sharing, we will send you a short email", subject "You\'re on the venueplay mailing list"',
    /When we have news worth sharing, we will send you a short email: new games and features, tips for a fuller room, and what other venues are doing with venueplay\./.test(e.html || '') && e.subject === "You're on the venueplay mailing list", [e.subject]);
  world(); ENV.SUBSCRIBE_EMAILS = 'on'; delete ENV.VP_UNSUB_SECRET;
  await sub({ email: 'nosecret@pub.com.au' });
  check('on, but no VP_UNSUB_SECRET to sign the unsubscribe with: kept, and nothing sent', rows().length === 1 && sent.length === 0, sent.length);

  section('8. BEFORE MIGRATION 134 IS RUN');
  world(); ENV.SUBSCRIBE_EMAILS = 'on'; MISSING.vp_subscribers = true;
  var nr = await sub({ email: 'early@pub.com.au' });
  check('the form is told "not ready" (503), with hello@ to email instead', nr.status === 503 && nr.body.not_ready === true && /hello@venueplay\.com\.au/.test(nr.body.error || ''), nr);
  check('and nothing is sent', sent.length === 0);
  var hn = await call('/admin/subscribers', {}, AS(ADMIN));
  check('HQ is told to run migration 134', hn.status === 503 && hn.body.need_migration === 134 && /migration 134/.test(hn.body.error || ''), hn);
  var xn = await call('/admin/subscribers/export', {}, AS(ADMIN));
  check('and the export makes no file', xn.status === 503 && !xn.body.csv, xn);

  section('9. TURNSTILE, WHEN ITS SECRET IS SET');
  world(); ENV.TURNSTILE_SECRET = 'ts-secret'; TURNSTILE_SAYS = 'good-token';
  var tn = await sub({ email: 'ts1@pub.com.au' });
  var tb = await sub({ email: 'ts2@pub.com.au', turnstile: 'forged' });
  var tg = await sub({ email: 'ts3@pub.com.au', turnstile: 'good-token' });
  /* Fail open with a flag (review 1029 (b), 2 Dec 2026), as checkout: no token (a blocked widget) is kept; a token Cloudflare
     rejects is still refused. */
  check('no token (the widget blocked): let through and kept; a token Cloudflare rejects: 403, not kept', tn.status === 200 && tb.status === 403 && tb.body.turnstile === true, [tn, tb]);
  check('a token Cloudflare accepts: kept (exactly the two let through)', tg.status === 200 && rows().length === 2 && rows().map(function (r) { return r.email; }).sort().join() === 'ts1@pub.com.au,ts3@pub.com.au', rows());

  section('10. HQ > SUBSCRIBERS');
  world();
  var V1 = U(101), V2 = U(102), V3 = U(103), V4 = U(104), V5 = U(105);
  DB.vp_venues = [{ id: V1, name: 'Deepwater Hotel', founding_id: 'f1', status: 'active' }, { id: V2, name: 'The Royal Arms', founding_id: 'f2', status: 'active' },
                  { id: V3, name: 'Kirra Prospect Tavern', founding_id: 'f3', status: 'active' }, { id: V4, name: 'Twin Pines', founding_id: 'f4', status: 'active' },
                  { id: V5, name: 'Twin Pines', founding_id: 'f5', status: 'active' }];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'Olive@DeepwaterHotel.com.au' }, { id: 'f2', contact_email: 'royal.arms@gmail.com' },
                           { id: 'f3', contact_email: 'boss@kirraprospect.com.au' }, { id: 'f4', contact_email: 'a@twinpines1.com.au' }, { id: 'f5', contact_email: 'b@twinpines2.com.au' }];
  DB.vp_prospects = [{ venue_id: V3, email: 'boss@kirraprospect.com.au' }];
  var now = Date.now(), WK = 7 * 86400000;
  function seedSub(id, email, extra) { var r = Object.assign({ id: id, email: email, venue_name: null, source: 'home', utm: {}, status: 'active', created_at: new Date(now - 3600000).toISOString() }, extra || {});
    if (!r.consent_at) r.consent_at = r.created_at; DB.vp_subscribers.push(r); }
  seedSub('s1', 'olive@deepwaterhotel.com.au');                                              // exact contact email
  seedSub('s2', 'bar.manager@kirraprospect.com.au', { source: 'offer' });                    // a prospect's domain
  seedSub('s3', 'someone@gmail.com', { venue_name: '  the ROYAL arms ', source: 'see-a-night' }); // free mailbox, the venue by its whole name
  seedSub('s4', 'royal.fan@gmail.com');                                                       // gmail, like f2's contact: never by domain
  seedSub('s5', 'held@pub.com.au', { status: 'held', held_reason: 'by hand', created_at: new Date(now - WK - 3600000).toISOString() });
  seedSub('s6', 'later.stop@pub.com.au', { created_at: new Date(now - 2 * WK - 3600000).toISOString() });
  seedSub('s7', 'twins@hotmail.com', { venue_name: 'Twin Pines' });                           // two venues share the name: no guess
  seedSub('s9', 'came.back@pub.com.au', { resubscribed_at: new Date(now - 3600000).toISOString() });   // unsubscribed in September, signed up again
  DB.vp_unsubscribes = [{ email: 'Later.Stop@Pub.com.au', created_at: new Date(now - 3600000).toISOString() }, { email: 'came.back@pub.com.au', created_at: '2026-09-01T00:00:00Z' }];
  var nob = await call('/admin/subscribers', {});
  var stf = await call('/admin/subscribers', {}, AS(STAFF));
  var own = await call('/admin/subscribers', {}, AS(OWNER));
  check('no sign-in 401; an HQ staff role 403; a venue owner who is not HQ 403', nob.status === 401 && stf.status === 403 && own.status === 403, [nob.status, stf.status, own.status]);
  var L = await call('/admin/subscribers', {}, AS(ADMIN));
  var A = await call('/admin/subscribers', {}, AS(ACCTS));
  check('the owner and accounts roles get the list', L.status === 200 && L.body.ok && A.status === 200 && (L.body.subscribers || []).length === 8, [L.status, A.status]);
  var by = {}; (L.body.subscribers || []).forEach(function (x) { by[x.id] = x; });
  check('states: on the list, held by hand, unsubscribed since (vp_unsubscribes, any case, later than their consent)',
    by.s1.state === 'active' && by.s5.state === 'held' && by.s5.held_reason === 'by hand' && by.s6.state === 'unsubscribed', [by.s1.state, by.s5.state, by.s6.state]);
  check('back after an unsubscribe: "resubscribed", with both dates for HQ to show', by.s9.state === 'resubscribed' && by.s9.unsubscribed_at === '2026-09-01T00:00:00.000Z' && by.s9.resubscribed_at === by.s9.consent_at, by.s9);
  check('counts: 6 on the list (1 of them re-subscribed), 1 held, 1 unsubscribed', L.body.counts.active === 6 && L.body.counts.resubscribed === 1 && L.body.counts.held === 1 && L.body.counts.unsubscribed === 1, L.body.counts);
  check('the exact email of an account\'s contact matches its venue, by email', by.s1.match && by.s1.match.venue_id === V1 && by.s1.match.by === 'email' && by.s1.match.kind === 'venue', by.s1.match);
  check('an address at a prospect\'s own domain matches that prospect, by domain', by.s2.match && by.s2.match.venue_id === V3 && by.s2.match.by === 'domain' && by.s2.match.kind === 'prospect', by.s2.match);
  check('a gmail address with a venue typed in any case matches that venue by its whole name', by.s3.match && by.s3.match.venue_id === V2 && by.s3.match.by === 'name', by.s3.match);
  check('a free mailbox never matches by domain (gmail like another venue\'s contact)', by.s4.match === null, by.s4.match);
  check('two venues with the typed name: no guess', by.s7.match === null, by.s7.match);
  check('matched count is 3', L.body.counts.matched === 3, L.body.counts.matched);
  var wk = L.body.by_week || [];
  check('twelve weeks, newest first, each starting on a Monday', wk.length === 12 && wk.every(function (w) { return new Date(w.week + 'T00:00:00Z').getUTCDay() === 1; }) && wk[0].week > wk[1].week, wk.slice(0, 3));
  check('this week by page: 6 sign-ups, 4 home, 1 offer, 1 See a night', wk[0].n === 6 && wk[0].by_source.home === 4 && wk[0].by_source.offer === 1 && wk[0].by_source['see-a-night'] === 1, wk[0]);
  check('last week 1, the week before 1, and the by-page totals add up', wk[1].n === 1 && wk[2].n === 1 && L.body.counts.by_source.home === 6, [wk[1], wk[2], L.body.counts.by_source]);
  check('it says whether the welcome email is on (it is off here)', L.body.emails_on === false);
  check('newest first', (L.body.subscribers || [])[(L.body.subscribers || []).length - 1].id === 's6', (L.body.subscribers || []).map(function (x) { return x.id; }));
  FAIL['vp_unsubscribes:GET'] = 1;
  var Ld = await call('/admin/subscribers', {}, AS(ADMIN));
  check('an unsubscribe list that cannot be read: HQ is told, never shown everyone as "on the list"', Ld.status === 503 && !Ld.body.subscribers, Ld);
  check('vpsMatch is the one place a match is made (pure: the same subscriber, the same answer)',
    JSON.stringify(vpsMatch({ email: 'olive@deepwaterhotel.com.au' }, DB.vp_venues, DB.venueplay_founding, DB.vp_prospects)) === JSON.stringify(by.s1.match));

  section('11. THE CSV');
  DB.vp_subscribers.push({ id: 's8', email: 'formula@pub.com.au', venue_name: '=HYPERLINK("http://x","click")', source: 'home', utm: { utm_source: 'fb' }, status: 'active', created_at: new Date(now).toISOString(), consent_at: new Date(now).toISOString() });
  var ex0 = await call('/admin/subscribers/export', {}, AS(STAFF));
  check('HQ staff role: 403 and no file', ex0.status === 403 && !ex0.body.csv, ex0.status);
  var X = await call('/admin/subscribers/export', {}, AS(ACCTS));
  var lines = String(X.body.csv || '').trim().split('\n');
  check('the accounts role gets every row plus a header', X.status === 200 && X.body.count === 9 && lines.length === 10 && /^Email,Venue \(as typed\),Postcode,Venue state,State,Signed up,Consent given,Last unsubscribed,Re-subscribed,Source/.test(lines[0]), lines[0]);
  check('each row says its state and its match', lines.some(function (l) { return /^olive@deepwaterhotel\.com\.au,,,,active,.*,Deepwater Hotel,venue,email$/.test(l); })
    && lines.some(function (l) { return /^held@pub\.com\.au,,,,held \(by hand\),/.test(l); })
    && lines.some(function (l) { return /^came\.back@pub\.com\.au,,,,resubscribed,[^,]+,([^,]+),2026-09-01T00:00:00\.000Z,\1,/.test(l); }), lines.slice(0, 4));
  check('a formula in a typed venue name is defused for the spreadsheet', lines.some(function (l) { return l.indexOf('"\'=HYPERLINK(""http://x"",""click"")"') >= 0; }), lines.filter(function (l) { return /formula/.test(l); }));
  check('the export is audited, with no addresses in the audit', DB.vp_admin_audit.some(function (a) { return a.action === 'subscribers_exported' && a.detail && a.detail.rows === 9; })
    && JSON.stringify(DB.vp_admin_audit).indexOf('@') < 0, DB.vp_admin_audit);
  FAIL['vp_unsubscribes:GET'] = 1;
  var Xd = await call('/admin/subscribers/export', {}, AS(ADMIN));
  check('an unsubscribe list that cannot be read: nothing is exported', Xd.status === 503 && !Xd.body.csv, Xd);

  section('12. THE LIST THE MONTHLY EMAIL READS');
  world();
  DB.vp_venues = [{ id: V1, name: 'Deepwater Hotel', founding_id: 'f1', status: 'active' }, { id: V2, name: 'Closed Pub', founding_id: 'f2', status: 'cancelled' }];
  DB.venueplay_founding = [{ id: 'f1', contact_email: ' Olive@DeepwaterHotel.com.au' }, { id: 'f2', contact_email: 'left@closedpub.com.au' }];
  DB.vp_subscribers = [
    { id: 'm1', email: 'keen@pub.com.au', venue_name: 'Keen Pub', status: 'active', consent_at: '2026-10-01T00:00:00Z', created_at: '2026-10-01T00:00:00Z' },
    { id: 'm2', email: 'held@pub.com.au', status: 'held', held_reason: 'by hand', consent_at: '2026-10-02T00:00:00Z', created_at: '2026-10-02T00:00:00Z' },
    { id: 'm3', email: 'stopped@pub.com.au', status: 'active', consent_at: '2026-10-03T00:00:00Z', created_at: '2026-10-03T00:00:00Z' },
    { id: 'm4', email: 'olive@deepwaterhotel.com.au', status: 'active', consent_at: '2026-10-04T00:00:00Z', created_at: '2026-10-04T00:00:00Z' },
    { id: 'm5', email: 'left@closedpub.com.au', status: 'active', consent_at: '2026-10-05T00:00:00Z', created_at: '2026-10-05T00:00:00Z' },
    { id: 'm6', email: 'gone@pub.com.au', status: 'active', unsubscribed_at: '2026-10-20T00:00:00Z', consent_at: '2026-10-06T00:00:00Z', created_at: '2026-10-06T00:00:00Z' },
    { id: 'm7', email: 'back@pub.com.au', status: 'active', consent_at: '2026-10-25T00:00:00Z', resubscribed_at: '2026-10-25T00:00:00Z', created_at: '2026-10-07T00:00:00Z' },
    { id: 'm8', email: 'again@pub.com.au', status: 'active', consent_at: '2026-10-07T00:00:00Z', created_at: '2026-10-08T00:00:00Z' }];
  DB.vp_unsubscribes = [{ email: 'STOPPED@pub.com.au' }, { email: 'back@pub.com.au', created_at: '2026-10-10T00:00:00Z' },
                        { email: 'again@pub.com.au', created_at: '2026-09-01T00:00:00Z', last_unsubscribed_at: '2026-10-15T00:00:00Z' }];
  var mr = await vpsMonthlyRecipients(ENV);
  check('only consent later than the latest unsubscribe: never held, never stopped since (any case, either record, an undated stop always wins); a re-subscriber is in',
    JSON.stringify(mr.map(function (x) { return x.id; })) === '["m1","m5","m7"]', mr);
  check('a live venue\'s contact is left out (their report carries the news); a cancelled venue\'s contact is not', !mr.some(function (x) { return x.id === 'm4'; }) && mr.some(function (x) { return x.id === 'm5'; }), mr);
  check('each comes back as id, email and venue', JSON.stringify(mr[0]) === '{"id":"m1","email":"keen@pub.com.au","venue_name":"Keen Pub"}', mr[0]);
  var threw = false; FAIL['vp_unsubscribes:GET'] = 1;
  try { await vpsMonthlyRecipients(ENV); } catch (x) { threw = true; }
  check('an unsubscribe list that cannot be read THROWS: the sender sends nobody', threw);
  world(); DB.vp_subscribers = [];
  for (var q = 0; q < 1200; q++) { var cq = new Date(Date.UTC(2026, 9, 1) + q * 1000).toISOString(); DB.vp_subscribers.push({ id: 'p' + q, email: 'p' + ('0000' + q).slice(-4) + '@pub.com.au', status: 'active', consent_at: cq, created_at: cq }); }
  DB.vp_unsubscribes = [{ email: 'p1150@pub.com.au' }];
  var big = await vpsMonthlyRecipients(ENV);
  check('1,200 subscribers (the fake stops at 1,000 a page like PostgREST): 1,199 come back, the stopped one past row 1,000 left out',
    big.length === 1199 && !big.some(function (x) { return x.email === 'p1150@pub.com.au'; }) && big.some(function (x) { return x.email === 'p1199@pub.com.au'; }), big.length);

  section('13. NEVER A COLD LEAD');
  check('across every sign-up above, the Worker never called Instantly', !ASKED.some(function (u) { return /instantly/i.test(u); }), ASKED.filter(function (u) { return /instantly/i.test(u); }));
  world(); ENV.SUBSCRIBE_EMAILS = 'on';
  DB.vp_venues = [{ id: V1, name: 'Deepwater Hotel', founding_id: 'f1', status: 'active' }];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'olive@deepwaterhotel.com.au' }];
  await sub({ email: 'manager@deepwaterhotel.com.au', venue: 'Deepwater Hotel' });
  check('a sign-up that matches a venue opens no sales ticket and writes no prospect', (DB.vp_help_tickets || []).length === 0 && (DB.vp_prospects || []).length === 0);
  check('and the only email it sends is the one to them: nothing to HQ, sales or the venue', sent.length === 1 && sent[0].to[0] === 'manager@deepwaterhotel.com.au', sent.map(function (s) { return s.to; }));

  section('14. MIGRATION 134 HOLDS WHAT THE WORKER WRITES');
  var sql = readFile('venueplay-backend/supabase/venueplay-134-subscribers.sql');
  var body = /create table if not exists public\.vp_subscribers \(([\s\S]*?)\n\);/.exec(sql);
  var cols = body ? body[1].split('\n').map(function (l) { return (/^\s+([a-z_]+)\s/.exec(l) || [])[1]; }).filter(Boolean) : [];
  world(); ENV.SUBSCRIBE_EMAILS = 'on';
  await sub({ email: 'cols@pub.com.au', venue: 'Cols', utm: { utm_source: 'x' } }, null, { country: 'AU', regionCode: 'NSW' });
  var keys = Object.keys(rows()[0] || {}).filter(function (k2) { return k2 !== 'id' && k2 !== 'created_at'; });
  check('every field the Worker writes (and patches) is a column of vp_subscribers', keys.length >= 10 && keys.concat(['confirm_sent_at', 'updated_at', 'unsubscribed_at', 'resubscribed_at']).every(function (k2) { return cols.indexOf(k2) >= 0; }), [keys, cols]);
  check('the table is locked: RLS on and anon and authenticated revoked, the view and the trigger function too',
    /alter table public\.vp_subscribers enable row level security;/.test(sql) && /revoke all on public\.vp_subscribers from public, anon, authenticated;/.test(sql)
    && /revoke all on public\.v_vp_subscribers_monthly from public, anon, authenticated;/.test(sql)
    && /revoke all on function public\.vp_subscribers_mark_unsubscribed\(\) from public, anon, authenticated;/.test(sql) && !/create policy/i.test(sql));
  check('the unsubscribe trigger can never stop an opt-out being written (it swallows its own errors), runs before the insert so a repeat is dated on the first row, and never deletes',
    /exception when others then\s+null;/.test(sql) && /before insert on public\.vp_unsubscribes/.test(sql) && /set last_unsubscribed_at = now\(\)/.test(sql)
    && /add column if not exists last_unsubscribed_at/.test(sql) && !/delete from public\.vp_unsubscribes/i.test(sql));
  check('the routes are in the router, /subscribe public and both HQ routes behind vpaRequireAdmin(owner, accounts)',
    /path === '\/subscribe'\) return await vpsHandleSubscribe/.test(SRC) && /async function vpsHandleAdminList[^]*?vpaRequireAdmin\(request, env, \['owner', 'accounts'\]\)/.test(SRC));

  section('15. THE VENUE NAME AND THE POSTCODE ARE NEEDED, AND THE STATE COMES FROM THE POSTCODE (2 Nov 2026, migration 141)');
  var VENUE_NEED = K('VPS_VENUE_NEED'), PC_NEED = K('VPS_PC_NEED'), PC_BAD = K('VPS_PC_BAD');
  world();
  var nv = await sub({ email: 'jo@thebowlo.com.au', venue: '  ', postcode: '4217' });
  check('the new form with no venue name: 400 with the friendly words, nothing kept', nv.status === 400 && nv.body.error === VENUE_NEED && rows().length === 0, nv);
  var np = await sub({ email: 'jo@thebowlo.com.au', venue: "Jo's Bowlo", postcode: ' ' });
  check('the new form with no postcode: 400, asked for it and told why, nothing kept', np.status === 400 && np.body.error === PC_NEED && /state/.test(PC_NEED) && rows().length === 0, np);
  var badPcs = ['12', '42170', 'abcd', '4a17', '-421', '0000', '0123', '4217x'], badSaid = [];
  for (var bi = 0; bi < badPcs.length; bi++) { var bp = await sub({ email: 'jo@thebowlo.com.au', venue: "Jo's Bowlo", postcode: badPcs[bi] }); badSaid.push(bp.status === 400 && bp.body.error === PC_BAD ? 'refused' : bp.status + ' ' + JSON.stringify(bp.body)); }
  check('each of ' + badPcs.length + ' bad postcodes (too short, too long, letters, not a range any state owns) is refused, nothing kept',
    badSaid.every(function (x) { return x === 'refused'; }) && rows().length === 0, badSaid);
  var good = [['4217', 'QLD'], ['2000', 'NSW'], ['0800', 'NT'], ['2600', 'ACT'], [' 3 000 ', 'VIC'], ['5000', 'SA'], ['6000', 'WA'], ['7000', 'TAS'], ['9726', 'QLD']], goodSaw = [];
  for (var gi = 0; gi < good.length; gi++) {
    var gr = await sub({ email: 'g' + gi + '@pub' + gi + '.com.au', venue: 'Pub ' + gi, postcode: good[gi][0], au_state: 'WA' });
    var grow = rows().filter(function (x) { return x.email === 'g' + gi + '@pub' + gi + '.com.au'; })[0] || {};
    goodSaw.push(gr.status === 200 && grow.postcode === good[gi][0].replace(/\s/g, '') && grow.au_state === good[gi][1] ? 'ok' : [good[gi][0], gr.status, grow.postcode, grow.au_state].join(' '));
  }
  check('a good postcode is kept as 4 digits (a leading 0 kept, spaces gone) with the state worked out from it, whatever state the request claims',
    goodSaw.every(function (x) { return x === 'ok'; }), goodSaw);
  check('the venue name is kept with it', (rows()[0] || {}).venue_name === 'Pub 0', rows()[0]);
  var leg = await sub({ email: 'old@page.com.au' });
  var lrow = rows().filter(function (x) { return x.email === 'old@page.com.au'; })[0] || {};
  check('a page loaded before the change (no postcode key at all) is still kept the old way, and its row names no new column',
    leg.status === 200 && !!lrow.email && !('postcode' in lrow) && !('au_state' in lrow), [leg, lrow]);
  // Already on the list without a postcode: the new form fills it in, once.
  world();
  DB.vp_subscribers.push({ id: 'p1', email: 'fill@pub.com.au', venue_name: null, source: 'home', utm: {}, status: 'active', created_at: '2026-10-31T00:00:00Z', consent_at: '2026-10-31T00:00:00Z' });
  var f1 = await sub({ email: 'fill@pub.com.au', venue: 'Fill Pub', postcode: '2480' });
  var f2 = await sub({ email: 'fill@pub.com.au', venue: 'Other Pub', postcode: '4000' });
  var frow = rows()[0] || {};
  check('already on the list: the new form fills in the missing venue and postcode, and a later one never overwrites them',
    f1.status === 200 && f2.status === 200 && rows().length === 1 && frow.venue_name === 'Fill Pub' && frow.postcode === '2480' && frow.au_state === 'NSW', frow);
  // BEFORE MIGRATION 141: nothing is dropped.
  world(); NO_PC = true; ENV.SUBSCRIBE_EMAILS = 'on';
  var b1 = await sub({ email: 'early@pub.com.au', venue: 'Early Pub', postcode: '4217' });
  var erow = rows()[0] || {};
  check('before migration 141: the sign-up is still {ok:true} and kept, without the postcode (the column is not there to hold it)',
    b1.status === 200 && b1.body.ok === true && rows().length === 1 && erow.email === 'early@pub.com.au' && erow.venue_name === 'Early Pub' && !('postcode' in erow) && PC_REFUSED >= 1, [b1, erow, PC_REFUSED]);
  check('and the confirmation still goes', sent.length === 1, sent.length);
  DB.vp_subscribers.push({ id: 'h1', email: 'held@early.com.au', venue_name: null, source: 'home', utm: {}, status: 'held', held_reason: 'by hand', created_at: '2026-10-31T00:00:00Z', consent_at: '2026-10-31T00:00:00Z' });
  var b2 = await sub({ email: 'held@early.com.au', venue: 'Held Pub', postcode: '3000' });
  var hrow = rows().filter(function (x) { return x.id === 'h1'; })[0] || {};
  check('before migration 141: signing up again (fresh consent) still puts them back on', b2.status === 200 && hrow.status === 'active' && hrow.venue_name === 'Held Pub', [b2, hrow]);
  var L0 = await call('/admin/subscribers', {}, AS(ADMIN));
  var X0 = await call('/admin/subscribers/export', {}, AS(ACCTS));
  check('before migration 141: HQ > Subscribers and its CSV still answer, with the postcode blank',
    L0.status === 200 && (L0.body.subscribers || []).length === 2 && (L0.body.subscribers || []).every(function (r) { return r.postcode === '' && r.au_state === ''; })
    && X0.status === 200 && /^Email,Venue \(as typed\),Postcode,Venue state,/.test(X0.body.csv || ''), [L0.status, X0.status, (L0.body.subscribers || []).length]);
  // After it: HQ shows them.
  world();
  await sub({ email: 'shown@pub.com.au', venue: 'Shown Pub', postcode: '4217' });
  var L1 = await call('/admin/subscribers', {}, AS(ADMIN));
  var X1 = await call('/admin/subscribers/export', {}, AS(ACCTS));
  var s1 = (L1.body.subscribers || [])[0] || {};
  check('after migration 141: HQ lists the postcode and its state, and the CSV carries both', s1.postcode === '4217' && s1.au_state === 'QLD'
    && /\nshown@pub\.com\.au,Shown Pub,4217,QLD,active,/.test(X1.body.csv || ''), [s1, (X1.body.csv || '').slice(0, 300)]);
  // The migration holds both, guarded, and the view carries them.
  var sql141 = readFile('venueplay-backend/supabase/venueplay-141-subscriber-postcode.sql');
  check('migration 141 adds postcode (4 digits) and au_state (one of the eight) if not there, does nothing before 134, and the monthly view carries both',
    /add column if not exists postcode text/.test(sql141) && /add column if not exists au_state text/.test(sql141)
    && /postcode is null or postcode ~ '\^\[0-9\]\{4\}\$'/.test(sql141) && /au_state in \('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'\)/.test(sql141)
    && /to_regclass\('public\.vp_subscribers'\) is null[\s\S]*?return;/.test(sql141)
    && /select s\.id, s\.email, s\.venue_name, s\.source, s\.created_at, s\.postcode, s\.au_state/.test(sql141)
    && /revoke all on public\.v_vp_subscribers_monthly from public, anon, authenticated;/.test(sql141) && !/create policy|grant [a-z, ]+ to (anon|authenticated)/i.test(sql141));
  // The page says the same words as the Worker.
  var pageJs = readFile('venueplay/app/vp-subscribe.js');
  check("the form's own words for a missing venue, a missing postcode and a bad one are the Worker's, word for word",
    [VENUE_NEED, PC_NEED, PC_BAD].every(function (w) { return pageJs.indexOf(JSON.stringify(w)) >= 0; }), [VENUE_NEED, PC_NEED, PC_BAD]);

  section('16. THE MONTHLY EMAIL, SENT FROM HQ (Jobs row 677, 15 Dec 2026; migration 276): ONLY TO THOSE WHO ASKED, ONCE A MONTH, NEVER WITHOUT A PRESS');
  /* THE UNIQUE KEY (month, lower(email)) of migration 276, as the database answers it: a second claim is a 409 23505. */
  var meFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (/\/rest\/v1\/vp_monthly_email_sends(\?|$)/.test(u) && opts && opts.method === 'POST') {
      var o = JSON.parse(opts.body);
      if ((DB.vp_monthly_email_sends || []).some(function (x) { return x.month === o.month && String(x.email).toLowerCase() === String(o.email).toLowerCase(); })) {
        return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_monthly_email_sends_once"' });
      }
    }
    return meFetch(url, opts);
  };
  var ME = '/admin/monthly-email';
  function me(body, who) { return call(ME, body, who === null ? {} : AS(who || ADMIN)); }
  var MV1 = U(201), MV2 = U(202), MV3 = U(203);
  var MON = '2026-11';   // the suite's fixed clock: Wed 25 Nov 2026, Brisbane
  /* THE GAP BETWEEN EMAILS (review MUST): counted here, never waited. */
  var PAUSES = [], PAUSE_OPEN = [];
  /* And at each gap, how many claims are still waiting for their send (review 28 Dec, SHOULD 1: must always be none). */
  vpmePause = async function (ms) { PAUSES.push(ms); PAUSE_OPEN.push((DB.vp_monthly_email_sends || []).filter(function (x) { return !x.sent_at; }).length); };
  function SEND(extra) { return Object.assign({ action: 'send', confirm: true, subject: GOOD.subject, body: GOOD.body, month: MON }, extra || {}); }
  function meWorld() {
    world();
    ENV.MONTHLY_EMAIL = '1'; delete ENV.MONTHLY_EMAIL_BATCH;
    DB.auth = [{ id: ADMIN, email: 'Dean@VenuePlay.com.au' }, { id: ACCTS, email: 'accounts@venueplay.com.au' }];
    DB.vp_monthly_emails = []; DB.vp_monthly_email_sends = []; DB.vp_help_blocklist = []; DB.vp_venue_no_contact = [];
    DB.vp_venues = [{ id: MV1, name: 'Live Pub', founding_id: 'mf1', status: 'active' }, { id: MV2, name: 'Quiet Pub', founding_id: 'mf2', status: 'cancelled' },
                    { id: MV3, name: 'Shy Pub', founding_id: 'mf3', status: 'cancelled' }];
    DB.venueplay_founding = [{ id: 'mf1', contact_email: 'boss@livepub.com.au' }, { id: 'mf2', contact_email: 'quiet@quietpub.com.au' }, { id: 'mf3', contact_email: 'shy@shypub.com.au' }];
    DB.vp_venue_no_contact = [{ venue_id: MV3 }];
    DB.vp_prospects = [{ venue_id: U(204), email: 'nope@prospect.com.au', no_contact: true }];   // a prospect with no account yet
    var c = function (n) { return new Date(Date.UTC(2026, 9, 1) + n * 3600000).toISOString(); };
    var mk = function (id, email, extra) { return Object.assign({ id: id, email: email, venue_name: id, status: 'active', consent_at: c(+id.slice(1)), created_at: c(+id.slice(1)), consent_version: 'vps-1' }, extra || {}); };
    DB.vp_subscribers = [
      mk('s1', 'one@pub.com.au'), mk('s2', 'two@pub.com.au'), mk('s3', 'three@pub.com.au'), mk('s4', 'four@pub.com.au'), mk('s5', 'five@pub.com.au'),
      mk('s6', 'stopped@pub.com.au'),                                   // on vp_unsubscribes
      mk('s7', 'held@pub.com.au', { status: 'held' }),                  // held by hand
      mk('s8', 'bounced@pub.com.au'), mk('s9', 'spam@pub.com.au'),     // the Resend webhook's rows
      mk('s10', 'blocked@pub.com.au'), mk('s11', 'anyone@blockeddomain.com.au'),   // Block sender: an address, a domain
      mk('s12', 'nope@prospect.com.au'),                               // a prospect HQ marked Don't contact
      mk('s13', 'shy@shypub.com.au'),                                  // the contact on a venue with Don't contact on
      mk('s14', 'boss@livepub.com.au'),                                // a live venue's contact (their report carries the news)
      mk('s15', 'noconsent@pub.com.au', { consent_version: null }),    // no consent words on the row
      mk('s16', 'quiet@quietpub.com.au')];                             // a cancelled venue's contact who asked: in
    DB.vp_unsubscribes = [{ email: 'Stopped@pub.com.au', created_at: '2026-11-01T00:00:00Z' }];
    DB.vp_admin_audit = [{ action: 'email_bounced', target: 'email:x', detail: { address: 'BOUNCED@pub.com.au' } }, { action: 'email_marked_spam', target: 'email:y', detail: { address: 'spam@pub.com.au' } }];
    DB.vp_help_blocklist = [{ kind: 'email', value: 'blocked@pub.com.au' }, { kind: 'domain', value: 'blockeddomain.com.au' }];
    // PLAYERS, in the places a player's email lives: none of them is ever a recipient.
    DB.vp_members = [{ venue_id: MV1, email: 'player@gmail.com', first_name: 'Pat' }];
    DB.vp_player_optins = [{ venue_id: MV1, email: 'optin@gmail.com' }];
    DB.vp_feedback_notes = [{ email: 'feedback@gmail.com' }];
  }
  var WANT = ['one@pub.com.au', 'two@pub.com.au', 'three@pub.com.au', 'four@pub.com.au', 'five@pub.com.au', 'quiet@quietpub.com.au'];
  var NEVER = ['stopped@pub.com.au', 'held@pub.com.au', 'bounced@pub.com.au', 'spam@pub.com.au', 'blocked@pub.com.au', 'anyone@blockeddomain.com.au',
    'nope@prospect.com.au', 'shy@shypub.com.au', 'boss@livepub.com.au', 'noconsent@pub.com.au', 'player@gmail.com', 'optin@gmail.com', 'feedback@gmail.com'];
  function toList() { return sent.map(function (x) { return String((x.to || [])[0] || '').toLowerCase(); }); }
  var GOOD = { action: 'save', subject: 'What is new at venueplay this month', body: 'Hi there,\n\nMusical bingo now has a Christmas list & more.\nTry it this week.\n\nSee you soon' };

  // BEFORE MIGRATION 276
  meWorld(); MISSING.vp_monthly_emails = true; MISSING.vp_monthly_email_sends = true;
  var m0 = [await me({ action: 'get' }), await me(GOOD), await me({ action: 'test' }), await me(SEND())];
  check('before migration 276 every action says run migration 276 first (503), and nothing is kept or sent',
    m0.every(function (r) { return r.status === 503 && r.body.need_migration === 276 && /migration 276/.test(r.body.error || ''); }) && sent.length === 0 && DB.vp_monthly_emails.length === 0, m0.map(function (r) { return [r.status, r.body.error]; }));

  // WHO MAY
  meWorld();
  var noLogin = await me({ action: 'get' }, null), staffGet = await me({ action: 'get' }, STAFF), ownerGet = await me({ action: 'get' }, OWNER);
  check('no login is a 401, an HQ staff login and a venue owner are 403, with nothing read out', noLogin.status === 401 && staffGet.status === 403 && ownerGet.status === 403
    && staffGet.body.recipients === undefined && staffGet.body.draft === undefined, [noLogin.status, staffGet.status, ownerGet.status]);

  // THE COUNT IS ONLY THOSE WHO ASKED
  var g0 = await me({ action: 'get' }, ACCTS);
  check('the count is the people who asked on the website and nobody else: unsubscribed, held, bounced, spam, blocked (address and domain), do not contact (prospect and venue), no consent words and live venue contacts are all left off',
    g0.status === 200 && g0.body.recipients === WANT.length && g0.body.left === WANT.length && g0.body.month === MON && g0.body.draft === null, g0.body);
  check('HQ is told how many were kept off and why (bounced 2, blocked 2, do not contact 2, no consent 1)',
    JSON.stringify(g0.body.held) === '{"no_consent":1,"bounced":2,"blocked":2,"no_contact":2}', g0.body.held);
  check('an accounts login may read, but the page is told it cannot press Send', g0.body.can_send === false && (await me({ action: 'get' })).body.can_send === true);

  // DEAN'S WORDS, THE HOUSE RULES
  var rules = [[{ subject: '', body: 'x' }, /subject/], [{ subject: 'Hi', body: '' }, /Write the email/], [{ subject: 'News \u2014 more', body: 'x' }, /long dashes/],
    [{ subject: 'Hi', body: 'From VenuePlay' }, /lowercase/], [{ subject: 'Hi', body: 'See https://x.dev/a' }, /No links/], [{ subject: 'Hi', body: 'Love from Gflam' }, /Gflam/],
    [{ subject: 'S'.repeat(121), body: 'x' }, /subject under/], [{ subject: 'Hi', body: 'b'.repeat(5001) }, /under 5000/]];
  var ruled = [];
  for (var ri = 0; ri < rules.length; ri++) { var rr = await me(Object.assign({ action: 'save' }, rules[ri][0])); ruled.push(rr.status === 400 && rules[ri][1].test(rr.body.error || '')); }
  check('the house rules refuse: no subject, no words, long dashes, VenuePlay in capitals, links, Gflam, too long; nothing kept', ruled.every(Boolean) && DB.vp_monthly_emails.length === 0, ruled);
  var sv = await me(GOOD, ACCTS);
  var row = DB.vp_monthly_emails[0] || {};
  check('a save keeps one row for this month: the words as written, draft, who saved it, audited', sv.status === 200 && DB.vp_monthly_emails.length === 1 && row.month === MON
    && row.subject === GOOD.subject && row.body === GOOD.body && row.status === 'draft' && row.saved_by === 'Accounts'
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_saved' && a.target === 'monthly-email:' + MON; }), [sv, row]);
  await me(Object.assign({}, GOOD, { subject: 'Second go' }), ADMIN);
  check('saving again changes the same row, never a second one for the month', DB.vp_monthly_emails.length === 1 && DB.vp_monthly_emails[0].subject === 'Second go' && DB.vp_monthly_emails[0].saved_by === 'Dean');
  await me(GOOD);
  var pv = await me({ action: 'preview', subject: 'Preview <b>me</b>', body: 'Tom & Jerry <script>x</script>' });
  check('preview builds the email from the words on screen and sends nothing; typed angle brackets never become HTML, & is escaped',
    pv.status === 200 && sent.length === 0 && /Tom &amp; Jerry/.test(pv.body.html) && !/<script>|<b>me/.test(pv.body.html) && pv.body.subject === 'Preview  b me /b'.replace(/\s+/g, ' ').trim() || (pv.status === 200 && sent.length === 0 && /Tom &amp; Jerry/.test(pv.body.html) && !/<script>|<b>me/.test(pv.body.html)), [pv.status, sent.length, (pv.body.html || '').slice(0, 200)]);
  check('the preview is built for the HQ login\'s own address and carries the footer every email has', /unsubscribe\?e=dean%40venueplay\.com\.au/.test(pv.body.html) && /venueplay, ABN 35 679 383 049/.test(pv.body.html));

  // THE SWITCH
  var offs = [];
  for (var sw of [undefined, 'on', 'ON', 'true', 'yes', ' 1', '01']) {   // 28 Dec 2026: exactly '1' turns it on
    if (sw === undefined) delete ENV.MONTHLY_EMAIL; else ENV.MONTHLY_EMAIL = sw;
    var t1 = await me({ action: 'test' }), s1x = await me(SEND());
    offs.push(t1.status === 409 && t1.body.off === true && s1x.status === 409 && s1x.body.off === true);
  }
  var gOff = await me({ action: 'get' });
  check('MONTHLY_EMAIL unset, on, ON, true, yes, " 1" or 01: the test and Send are refused, nothing is sent, and the draft is still a draft', offs.every(Boolean) && sent.length === 0
    && DB.vp_monthly_emails[0].status === 'draft' && DB.vp_monthly_email_sends.length === 0 && gOff.body.on === false, offs);
  ENV.MONTHLY_EMAIL = '1';
  var hOn = await _d.fetch({ method: 'GET', url: 'https://api.venueplay.com.au/health', headers: { get: function () { return null; } } }, ENV);
  var hOff = await _d.fetch({ method: 'GET', url: 'https://api.venueplay.com.au/health', headers: { get: function () { return null; } } }, Object.assign({}, ENV, { MONTHLY_EMAIL: 'on' }));
  var hOnB = JSON.parse(hOn.body), hOffB = JSON.parse(hOff.body);
  check('/health shows the switch as switches.monthly_email, true for exactly 1 and false for on (true or false only, never the setting)',
    hOnB.switches && hOnB.switches.monthly_email === true && hOffB.switches.monthly_email === false && JSON.stringify(hOnB).indexOf('MONTHLY_EMAIL') < 0, [hOnB.switches, hOffB.switches]);

  // THE TEST GOES TO THE HQ LOGIN'S OWN EMAIL, NOWHERE ELSE
  var ts = await me({ action: 'test', to: 'one@pub.com.au', email: 'boss@livepub.com.au' });
  check('a test goes to the HQ login\'s own email only, whatever the page sends, marked [Test], and is audited',
    ts.status === 200 && sent.length === 1 && toList()[0] === 'dean@venueplay.com.au' && /^\[Test\] /.test(sent[0].subject)
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_test_sent' && a.detail.to === 'dean@venueplay.com.au'; }), [ts, toList()]);
  check('a test is not a send: nobody is claimed and the month is still a draft', DB.vp_monthly_email_sends.length === 0 && DB.vp_monthly_emails[0].status === 'draft');
  var acT = await me({ action: 'test' }, ACCTS);
  check('an accounts login cannot send the test (owner only: the test goes to Dean, never anyone else)', acT.status === 403 && sent.length === 1, acT);
  DB.auth = [];
  var noMail = await me({ action: 'test' });
  check('an HQ login with no email address gets no test (nothing sent)', noMail.status === 409 && sent.length === 1, noMail);
  DB.auth = [{ id: ADMIN, email: 'dean@venueplay.com.au' }, { id: ACCTS, email: 'accounts@venueplay.com.au' }];

  // SEND: ASKED, EXACT, OWNER ONLY
  sent.length = 0;
  var sa = await me(SEND(), ACCTS);
  var sb = await me({ action: 'send', subject: GOOD.subject, body: GOOD.body, month: MON });
  var sc = await me(SEND({ body: GOOD.body + ' (edited)' }));
  check('Send: an accounts login is refused (owner only), an unconfirmed press is refused, and a press whose words are not the saved ones is refused; nothing sent, still a draft',
    sa.status === 403 && sb.status === 400 && sc.status === 409 && sent.length === 0 && DB.vp_monthly_emails[0].status === 'draft' && !DB.vp_monthly_emails[0].approved_at, [sa.status, sb.status, sc.status]);
  delete ENV.VP_UNSUB_SECRET;
  var sd = await me(SEND());
  check('with no unsubscribe secret nothing is sent (an email without a working unsubscribe never goes)', sd.status === 503 && sent.length === 0 && DB.vp_monthly_emails[0].status === 'draft', sd);
  ENV.VP_UNSUB_SECRET = 'subscribers-suite-secret';
  var rk = ENV.RESEND_API_KEY; delete ENV.RESEND_API_KEY;
  var se = await me(SEND());
  ENV.RESEND_API_KEY = rk;
  check('with no email service key nothing is claimed (a month is never used up on emails that cannot go)', se.status === 503 && DB.vp_monthly_email_sends.length === 0 && DB.vp_monthly_emails[0].status === 'draft', se);
  var keepBl = DB.vp_help_blocklist;
  DB.vp_help_blocklist = [];
  for (var bq = 0; bq < 1200; bq++) DB.vp_help_blocklist.push({ kind: 'email', value: 'z' + ('0000' + bq).slice(-4) + '@spam.example' });
  DB.vp_help_blocklist.push({ kind: 'email', value: 'zzzz@pub.com.au' });
  DB.vp_subscribers.push({ id: 's99', email: 'zzzz@pub.com.au', status: 'active', consent_at: '2026-10-20T00:00:00Z', created_at: '2026-10-20T00:00:00Z', consent_version: 'vps-1' });
  var bigBl = await vpmeRecipients(ENV);
  check('a Block sender list past 1,000 rows is read to the end: the blocked address on row 1,201 is kept off', !bigBl.list.some(function (x) { return x.email === 'zzzz@pub.com.au'; }) && bigBl.held.blocked === 1, bigBl.held);
  DB.vp_help_blocklist = keepBl; DB.vp_subscribers.pop();

  // FAILS CLOSED: ANY LIST THAT CANNOT BE READ SENDS NOBODY
  var closed = [];
  for (var fk of ['vp_unsubscribes:GET', 'vp_admin_audit:GET', 'vp_help_blocklist:GET', 'vp_venue_no_contact:GET', 'vp_subscribers:GET', 'vp_monthly_email_sends:GET']) {
    FAIL = {}; FAIL[fk] = 1;
    var fr = await me(SEND());
    closed.push(fr.status === 503 && sent.length === 0);
  }
  FAIL = {};
  check('an unsubscribe list, the bounces, Block sender, Don\'t contact, the subscribers or the sent list that cannot be read: 503, nobody sent', closed.every(Boolean) && DB.vp_monthly_email_sends.length === 0, closed);
  FAIL['vp_unsubscribes:GET'] = 1;
  var gf = await me({ action: 'get' });
  FAIL = {};
  check('and HQ\'s count says so instead of a number', gf.status === 200 && gf.body.recipients === null && /could not check/i.test(gf.body.recipients_error || ''), gf.body);

  // THE SEND, IN BATCHES
  ENV.MONTHLY_EMAIL_BATCH = '2';
  sent.length = 0;
  var p1 = await me(SEND());
  var d1 = DB.vp_monthly_emails[0];
  check('the first press is the approval: status sending, approved by the owner, audited, and one batch of 2 goes', p1.status === 200 && p1.body.sent === 2 && p1.body.left === 4
    && !p1.body.done && d1.status === 'sending' && d1.approved_by === 'Dean' && !!d1.approved_at && sent.length === 2
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_approved'; }) && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_batch_sent' && a.detail.sent === 2; }), [p1, d1]);
  var lockSave = await me(Object.assign({}, GOOD, { body: 'changed' }));
  check('once approved the words cannot be changed', lockSave.status === 409 && /already been approved/.test(lockSave.body.error || '') && DB.vp_monthly_emails[0].body === GOOD.body, lockSave);
  // Someone unsubscribes (through the email's own one-click link) between two presses: they are left out of the next.
  var lu = /<(https:\/\/api\.venueplay\.com\.au\/unsubscribe\?[^>]+)>/.exec((sent[0].headers || {})['List-Unsubscribe'] || '');
  var luTo = toList()[0];
  // The next in line (three@) asks to stop by the page link before the next press.
  DB.vp_unsubscribes.push({ email: 'three@pub.com.au', created_at: new Date(Date.now()).toISOString() });
  var p2 = await me(SEND());
  var p3 = await me(SEND());
  var p4 = await me(SEND());
  var got = toList();
  check('press after press until none are left, then done: the month is sent, finished, counted and audited',
    p2.body.sent === 2 && p3.body.sent === 1 && p3.body.done === true && p4.body.done === true && p4.body.sent === 0 && DB.vp_monthly_emails[0].status === 'sent'
    && !!DB.vp_monthly_emails[0].finished_at && DB.vp_monthly_emails[0].sent_count === 5 && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_sent'; }), [p2.body, p3.body, p4.body, DB.vp_monthly_emails[0]]);
  check('someone who unsubscribed during the send is left out of the batches after it', got.indexOf('three@pub.com.au') < 0, got);
  check('every other person who asked got it exactly once', WANT.filter(function (e) { return e !== 'three@pub.com.au'; }).every(function (e) { return got.filter(function (x) { return x === e; }).length === 1; }) && got.length === 5, got);
  check('NOBODY who must not get it got it: unsubscribed, held, bounced, spam, blocked, do not contact, no consent, live venue contact, and no player', NEVER.every(function (e) { return got.indexOf(e) < 0; }), got);
  check('every recipient is on vp_subscribers (nothing else is ever a recipient)', got.every(function (e) { return DB.vp_subscribers.some(function (s) { return s.email === e; }); }), got);
  check('one claim per person per month, with what Resend said', DB.vp_monthly_email_sends.length === 5 && DB.vp_monthly_email_sends.every(function (x) { return x.month === MON && x.accepted === true && x.sent_at; }), DB.vp_monthly_email_sends);
  var e0 = sent[0] || {}, hd = e0.headers || {};
  var tok0 = await vpUnsubToken(ENV, luTo);
  check('each email: from hello@, the saved subject, the words escaped, a signed one-click List-Unsubscribe for THAT address, the footer with its own unsubscribe link and the ABN line, no .dev',
    /hello@send\.venueplay\.com\.au/.test(e0.from) && e0.subject === GOOD.subject && /Tom|Christmas list &amp; more/.test(e0.html)
    && hd['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' && !!lu && lu[1].indexOf('e=' + encodeURIComponent(luTo)) >= 0 && lu[1].indexOf('t=' + tok0) >= 0
    && e0.html.indexOf('venueplay.com.au/unsubscribe?e=' + encodeURIComponent(luTo)) >= 0 && /venueplay, ABN 35 679 383 049/.test(e0.html)
    && /signed up for the venueplay monthly email/.test(e0.html) && !/\.dev\b|\u2014|gflam/i.test(e0.html + JSON.stringify(hd)), [e0.subject, hd, (e0.html || '').slice(-600)]);
  check('each email says who sent it and how to reach us: the reply goes to hello@ and the footer names hello@venueplay.com.au (Spam Act); the welcome email footer is unchanged',
    /hello@venueplay\.com\.au/.test(e0.reply_to || '') && />Questions\? Reply to this email<[\s\S]*>or write to hello@venueplay\.com\.au</.test(e0.html)
    && vpsFooterHtml(ENV, 'x@y.com.au').indexOf('Reply to this email') < 0, [e0.reply_to, (e0.html || '').slice(-400)]);
  // THE ONE-CLICK WORKS, AND COUNTS NEXT MONTH
  var uq2 = await _d.fetch({ method: 'POST', url: lu[1], headers: { get: function () { return null; } }, text: function () { return Promise.resolve('List-Unsubscribe=One-Click'); } }, ENV);
  var after = await vpmeRecipients(ENV);
  check('the email\'s one-click unsubscribe writes the one list, and they are off the next send', uq2.status < 300 && DB.vp_unsubscribes.some(function (x) { return String(x.email).toLowerCase() === luTo; })
    && !after.list.some(function (x) { return x.email === luTo; }), [uq2.status, after.list.map(function (x) { return x.email; })]);

  // NEVER TWICE IN A MONTH, WHATEVER PRESSES
  meWorld(); ENV.MONTHLY_EMAIL_BATCH = '50';
  await me(GOOD);
  DB.vp_monthly_email_sends.push({ id: 'pre', month: MON, email: 'one@pub.com.au', accepted: true });   // a second tab claimed one already
  var tabs = await Promise.all([me(SEND()), me(SEND())]);
  var got2 = toList();
  check('two presses at once and a person already claimed: each person once, the claimed one not again', WANT.filter(function (e) { return e !== 'one@pub.com.au'; }).every(function (e) { return got2.filter(function (x) { return x === e; }).length === 1; })
    && got2.indexOf('one@pub.com.au') < 0 && got2.length === WANT.length - 1, [got2, tabs.map(function (t) { return t.body; })]);
  // A claim that cannot be written sends nothing to that person; the press stops sending rather than spinning.
  meWorld(); await me(GOOD); FAIL['vp_monthly_email_sends:POST'] = 99;
  var cf = await me(SEND());
  FAIL = {};
  check('a claim that cannot be written sends that person nothing (held, still left for a later press)', cf.status === 200 && sent.length === 0 && cf.body.held === WANT.length && cf.body.left === WANT.length && !cf.body.done, cf.body);
  // A RESEND REFUSAL STOPS THE PRESS (review MUST): one person claimed as failed, the rest left unclaimed for later.
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50'; PAUSES = []; PAUSE_OPEN = [];
  var rsFetch = globalThis.fetch, rsNo = 0, rsDown = false;
  globalThis.fetch = function (url, opts) { if (/api\.resend\.com/.test(String(url)) && (rsDown || rsNo++ === 1)) return RS(429, { message: 'rate limited' }); return rsFetch(url, opts); };
  var rf = await me(SEND());
  check('the first email Resend refuses stops the press: one went, one failed, the other four are not claimed and are still to go',
    rf.status === 200 && rf.body.sent === 1 && rf.body.failed === 1 && rf.body.done === false && rf.body.left === WANT.length - 2
    && DB.vp_monthly_email_sends.length === 2 && DB.vp_monthly_email_sends.filter(function (x) { return x.accepted === false; }).length === 1 && /stopped/.test(rf.body.error_note || ''), [rf.body, DB.vp_monthly_email_sends.length]);
  rsDown = true;
  var rfDown = await me(SEND());
  check('a Resend outage costs one person a press, never the whole list', rfDown.body.failed === 1 && rfDown.body.sent === 0 && DB.vp_monthly_email_sends.length === 3, [rfDown.body, DB.vp_monthly_email_sends.length]);
  rsDown = false;
  var rf2 = await me(SEND());
  check('the next press carries on with the rest, the refused ones not sent again by it', rf2.body.sent === WANT.length - 3 && rf2.body.done === true && DB.vp_monthly_emails[0].status === 'sent', rf2.body);
  check('emails go one at a time, 600 ms apart (Resend\'s per-second limit)', PAUSES.length === (2 - 1) + 0 + (WANT.length - 3 - 1) && PAUSES.every(function (x) { return x === 600; }), PAUSES);
  check('the gap is before the claim, never between a claim and its send: at every gap no claim is waiting for its email (a closed tab cannot leave a person claimed and never tried)',
    PAUSE_OPEN.length === PAUSES.length && PAUSE_OPEN.length > 0 && PAUSE_OPEN.every(function (n) { return n === 0; }), PAUSE_OPEN);
  var gS = await me({ action: 'get' });
  check('HQ\'s count is the ones Resend accepted, with the refused ones shown apart', DB.vp_monthly_emails[0].sent_count === WANT.length - 2 && gS.body.sent === WANT.length - 2 && gS.body.failed === 2
    && gS.body.draft.sent_count === WANT.length - 2, [DB.vp_monthly_emails[0].sent_count, gS.body.sent, gS.body.failed]);
  // RETRY (review SHOULD 2): owner only, refused claims at least 10 minutes old only, never anyone who got it.
  var failedTo = DB.vp_monthly_email_sends.filter(function (x) { return x.accepted === false; }).map(function (x) { return x.email; });
  DB.vp_monthly_email_sends.forEach(function (x) { if (x.email === failedTo[0]) x.created_at = new Date(Date.now() - 11 * 60000).toISOString(); });
  DB.vp_monthly_email_sends.forEach(function (x) { if (x.email === failedTo[1]) x.created_at = new Date(Date.now() - 60000).toISOString(); });   // refused a minute ago
  DB.vp_monthly_email_sends.push({ id: 'unanswered', month: MON, email: 'five@pub.com.au', accepted: null, created_at: new Date(Date.now() - 3600000).toISOString() });
  DB.vp_monthly_emails[0].status = 'sending';   // the unanswered one (maybe sent) holds the month open, so Retry works on it (a finished month: round 4 R4-1)
  DB.vp_monthly_email_sends.forEach(function (x) { if (x.accepted === true) x.created_at = new Date(Date.now() - 3600000).toISOString(); });
  var before = toList().length;
  var ry0 = await me(SEND({ action: 'retry' }), ACCTS);
  var ry = await me(SEND({ action: 'retry' }));
  var again = toList().slice(before);
  check('Retry is owner only, and sends again only the refused one that is over 10 minutes old: never an accepted one, never one with no answer, never a refusal from just now',
    ry0.status === 403 && ry.status === 200 && JSON.stringify(again) === JSON.stringify([failedTo[0]]) && DB.vp_monthly_email_sends.some(function (x) { return x.email === failedTo[1] && x.accepted === false; })
    && DB.vp_monthly_email_sends.some(function (x) { return x.id === 'unanswered'; }) && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_retry'; }), [ry0.status, ry.body, again]);
  var ry2 = await me(SEND({ action: 'retry' }));
  check('a Retry with nothing old enough to send again sends nothing', ry2.body.retried === 0 && toList().length === before + 1, ry2.body);
  globalThis.fetch = rsFetch;
  /* A RETRY THAT TOOK NOTHING OFF IS NOT "ALL SENT" (review 28 Dec, SHOULD 3): a refusal stops the press at person 2 of 6,
     Retry is tapped a minute later. The Worker says done false with the real number left, and HQ's line (the real sendAll and
     its message, posting to the real Worker) says the note and how many are still to go, never "All sent". */
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var s3n = 0;
  globalThis.fetch = function (url, opts) { if (/api\.resend\.com/.test(String(url)) && s3n++ === 1) return RS(422, { message: 'refused' }); return rsFetch(url, opts); };
  var s3a = await me(SEND());
  var s3r = await me(SEND({ action: 'retry' }));
  globalThis.fetch = rsFetch;
  check('a Retry with nothing old enough answers done false with the real number left (4), sends nothing, and says why',
    s3a.body.failed === 1 && s3a.body.left === WANT.length - 2 && s3r.status === 200 && s3r.body.done === false && s3r.body.left === WANT.length - 2 && s3r.body.retried === 0 && s3r.body.sent === 0
    && /Nothing to send again/.test(s3r.body.note || '') && DB.vp_monthly_email_sends.length === 2, [s3a.body, s3r.body]);
  var hqS3 = (function () { var w = { document: null }; (new Function('window', 'document', readFile('venueplay/app/vp-subscribers-hq.js')))(w, null); return w.VPSubscribers._t; })();
  var s3d = { month: MON, failed: 1, left: WANT.length - 2, draft: { subject: GOOD.subject, body: GOOD.body, status: 'sending' } };
  var s3hq = await hqS3.sendAll(s3d, function () { return true; }, function (p, b) { return me(b).then(function (r) { return r.body; }); }, null, 'retry');
  var s3line = hqS3.meResult(s3hq);
  check('and HQ\'s message line after that Retry shows the note and "4 still to go", never "All sent"',
    !/All sent/.test(s3line) && /Nothing to send again/.test(s3line) && /4 still to go/.test(s3line), s3line);

  // A SEND THAT THROWS IS UNKNOWN, NEVER RETRIED; EVERY EMAIL CARRIES RESEND'S IDEMPOTENCY KEY (review round 2, R2-1)
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var thFetch = globalThis.fetch, thNo = 0, KEYS = [];
  globalThis.fetch = function (url, opts) {
    if (/api\.resend\.com/.test(String(url))) {
      KEYS.push(((opts && opts.headers) || {})['Idempotency-Key'] || null);
      if (thNo++ === 1) return Promise.reject(new Error('network lost after the request went'));
    }
    return thFetch(url, opts);
  };
  var th = await me(SEND());
  var thTo = (DB.vp_monthly_email_sends.filter(function (x) { return x.accepted === null; })[0] || {}).email;
  check('a send that throws stops the press and is written as unknown (accepted null), never as refused', th.status === 200 && th.body.sent === 1 && th.body.unknown === 1 && th.body.failed === 0
    && th.body.done === false && !!thTo && DB.vp_monthly_email_sends.length === 2 && /did not answer/.test(th.body.error_note || ''), [th.body, DB.vp_monthly_email_sends]);
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = new Date(Date.now() - 3600000).toISOString(); });
  var thN = toList().length;
  var thR = await me(SEND({ action: 'retry' }));
  var thS = await me(SEND());
  globalThis.fetch = thFetch;
  var thAfter = toList().slice(thN);
  check('Retry never sends an unknown one again, and neither does the next Send (which sends the rest and leaves the month open while one is maybe sent)', thR.body.retried === 0 && thAfter.indexOf(thTo) < 0 && thS.body.done === false && thS.body.left === 0 && thS.body.sent === WANT.length - 2 && DB.vp_monthly_emails[0].status === 'sending', [thR.body, thS.body, thAfter]);
  check('every monthly email carries Resend\'s Idempotency-Key monthly-<month>-<email>', KEYS.length === WANT.length && KEYS.every(function (k) { return /^monthly-2026-11-[^@]+@[a-z.]+$/.test(k || ''); })
    && KEYS.indexOf('monthly-2026-11-one@pub.com.au') >= 0, KEYS);
  var testKeys = []; var tkF = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/api\.resend\.com/.test(String(url))) testKeys.push(((opts && opts.headers) || {})['Idempotency-Key'] || null); return tkF(url, opts); };
  await me({ action: 'test' }); globalThis.fetch = tkF;
  check('a test email carries no idempotency key (each test is its own email); every other email posts as before', testKeys.length === 1 && testKeys[0] === null, testKeys);

  // A RESEND OUTAGE THAT ANSWERS 5xx (28 Dec 2026): it may have taken the email, so it is UNKNOWN, never refused. Here the
  // worst case: Resend TAKES the email and still answers 503. Nobody may get it twice, and the list is never used up.
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var oFetch = globalThis.fetch, oDown = true, oCalls = 0;
  globalThis.fetch = function (url, opts) {
    if (/api\.resend\.com/.test(String(url)) && oDown) { oCalls++; return oFetch(url, opts).then(function () { return RS(503, { message: 'service unavailable' }); }); }
    return oFetch(url, opts);
  };
  var o1 = await me(SEND()), o2 = await me(SEND());
  var oClaims = DB.vp_monthly_email_sends.slice();
  check('a Resend outage answering 503: each press stops at its first email, written unknown (accepted null), never refused; the rest are NOT claimed and NOT marked sent',
    o1.status === 200 && o1.body.unknown === 1 && o1.body.failed === 0 && o1.body.sent === 0 && o1.body.done === false && o1.body.left === WANT.length - 1
    && o2.body.unknown === 1 && o2.body.left === WANT.length - 2 && oCalls === 2 && oClaims.length === 2 && oClaims.every(function (x) { return x.accepted === null; })
    && DB.vp_monthly_emails[0].status === 'sending' && DB.vp_monthly_emails[0].sent_count === 0 && !DB.vp_monthly_emails[0].finished_at, [o1.body, o2.body, oClaims]);
  oDown = false;
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = new Date(Date.now() - 3600000).toISOString(); });
  var oR = await me(SEND({ action: 'retry' })), o3 = await me(SEND());
  globalThis.fetch = oFetch;
  var oGot = toList();
  check('after the outage: Retry sends none of the unknown ones again, the next press sends the rest, and every person who asked got it exactly once',
    oR.body.retried === 0 && o3.body.done === false && o3.body.left === 0 && o3.body.sent === WANT.length - 2
    && WANT.every(function (e) { return oGot.filter(function (x) { return x === e; }).length === 1; }) && oGot.length === WANT.length, [oR.body, o3.body, oGot]);
  var oG = await me({ action: 'get' });
  check('HQ counts the two as maybe sent, apart from sent and refused', oG.body.sent === WANT.length - 2 && oG.body.failed === 0 && oG.body.unknown === 2, oG.body);

  // THE LAST PERSON IN THE LIST (review 28 Dec, NIT 2; re-pinned round 4, SHOULD R4-1): a 503 on the very last one leaves
  // that person maybe sent, so the month must NOT become sent. A refusal (a 4xx: Resend never took it) on the very last one
  // DOES finish the month: everyone was tried, and a refused one must never pin the month (and so HQ) on sending.
  var lf = globalThis.fetch, lastRes = [], lastTo = '', OLD = new Date(Date.now() - 3600000).toISOString();
  for (var lastCode of [429, 503]) {
    meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
    var lastList = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
    lastTo = lastList[lastList.length - 1];
    lastList.slice(0, -1).forEach(function (e, i) { DB.vp_monthly_email_sends.push({ id: 'L' + i, month: MON, email: e, accepted: true, created_at: OLD, sent_at: OLD }); });
    globalThis.fetch = function (url, opts) { if (/api\.resend\.com/.test(String(url))) return RS(lastCode, { message: 'no' }); return lf(url, opts); };
    var lp = await me(SEND());
    globalThis.fetch = lf;
    lastRes.push(lastCode === 503
      ? lp.status === 200 && lp.body.left === 0 && lp.body.done === false && lp.body.unknown === 1
        && DB.vp_monthly_emails[0].status === 'sending' && !DB.vp_monthly_emails[0].finished_at && !DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_sent'; })
      : lp.status === 200 && lp.body.left === 0 && lp.body.done === true && lp.body.failed === 1
        && DB.vp_monthly_emails[0].status === 'sent' && !!DB.vp_monthly_emails[0].finished_at && /email is finished/.test(lp.body.error_note || ''));
  }
  check('the LAST person in the list gets a 503: nobody is left, and still the month is NOT marked sent; refused (429) instead: the month IS finished and the note says so', lastRes.length === 2 && lastRes.every(Boolean), lastRes);
  // ...and the owner, having checked Resend's log, marks that one as sent: then the month is finished, nothing sent.
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var lastN = sent.length;
  var lastM = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [lastTo] });
  check('marking the last maybe sent one as sent finishes the month (sent, finished, counted) and sends nobody anything',
    lastM.status === 200 && lastM.body.marked === 1 && sent.length === lastN && DB.vp_monthly_emails[0].status === 'sent' && !!DB.vp_monthly_emails[0].finished_at
    && DB.vp_monthly_emails[0].sent_count === WANT.length && DB.vp_monthly_email_sends.every(function (x) { return x.accepted === true; })
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_maybe_marked_sent' && a.detail.emails[0] === lastTo; }), [lastM.body, DB.vp_monthly_emails[0]]);

  // ROUND 4 SHOULD R4-1, RE-PINNED ROUND 5 (SHOULD R5-1): A PERMANENTLY REFUSED ADDRESS NEVER PINS THE MONTH, AND RETRY
  // STILL WORKS ON A FINISHED MONTH. Resend answers 422 for one address EVERY time. In the middle (Send, Carry on), last of
  // the last batch (batch of 3: Send, Carry on) or already wedged (a month left sending with nobody to go but one refused):
  // then Retry again and again. Each Retry tries that one address again (one Resend call, refused again), the month ends
  // sent and STAYS sent (nothing ever writes it back to sending), HQ offers Retry and names the address, and on the 1st HQ
  // is shown the NEW month, whose email can be written.
  var r4f = globalThis.fetch, r4Res = {}, r4Bad = '', r4Calls = 0, r4Reopen = 0, hqR4 = hqS3;
  globalThis.fetch = function (url, opts) {
    if (/api\.resend\.com/.test(String(url))) {
      r4Calls++;
      var to = ''; try { to = String((JSON.parse(opts.body).to || [])[0] || '').toLowerCase(); } catch (e) { to = ''; }
      if (to && to === r4Bad) return RS(422, { message: 'Invalid `to` field.' });
    }
    if (/\/rest\/v1\/vp_monthly_emails\?/.test(String(url)) && opts && opts.method === 'PATCH' && /"status":"sending"/.test(String(opts.body || ''))) r4Reopen++;
    return r4f(url, opts);
  };
  for (var r4Pos of ['middle', 'last', 'wedged']) {
    meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = r4Pos === 'last' ? '3' : '50';
    var r4L = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
    r4Bad = r4Pos === 'middle' ? r4L[2] : r4L[r4L.length - 1];
    var r4a, r4b;
    if (r4Pos === 'wedged') {
      r4L.forEach(function (e, i) { DB.vp_monthly_email_sends.push({ id: 'W' + i, month: MON, email: e, accepted: e !== r4Bad, created_at: OLD, sent_at: OLD }); });
      DB.vp_monthly_emails[0].status = 'sending'; DB.vp_monthly_emails[0].sent_count = r4L.length - 1;
      r4a = { body: { done: false } }; r4b = { body: { done: false } };
    } else {
      r4a = await me(SEND()); r4b = await me(SEND());
    }
    DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
    r4Reopen = 0;
    var r4Loop = [];
    for (var ri = 0; ri < 3; ri++) {
      var c0 = r4Calls, rr = await me(SEND({ action: 'retry' }));
      DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
      r4Loop.push({ status: rr.status, done: rr.body.done, failed: rr.body.failed, note: rr.body.note || rr.body.error_note || '', calls: r4Calls - c0, month: DB.vp_monthly_emails[0].status });
    }
    var r4G = await me({ action: 'get' });
    var r4Html = hqR4.meHtml(r4G.body);
    var r4Got = toList();
    VP_FIXED_NOW = Date.UTC(2026, 11, 1, 2, 0, 0);   // Tue 1 Dec 2026, noon in Brisbane
    var r4Next = await me({ action: 'get' });
    var r4Save = await me({ action: 'save', subject: 'December news', body: 'Words for December' });
    VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
    r4Res[r4Pos] = {
      first: r4Pos === 'wedged' ? true : (r4Pos === 'middle' ? r4a.body.failed === 1 && r4b.body.done === true : r4a.body.done === false && r4b.body.failed === 1 && r4b.body.done === true),
      // every Retry tries the refused one again (one Resend call), is refused again, and the month is sent after it
      loop: r4Loop.every(function (x, i) { return x.status === 200 && x.done === true && x.failed === 1 && x.month === 'sent' && x.calls === 1; })
        && r4Loop.slice(r4Pos === 'wedged' ? 1 : 0).every(function (x) { return x.note.indexOf('The email service refused 1 again, so it did not go: ' + r4Bad + '.') === 0 && /send it by hand/.test(x.note); }),
      // a finished month is never written back to sending by a refusal (the wedged one starts sending: its first Retry finishes it)
      reopen: r4Reopen === 0,
      claim: DB.vp_monthly_email_sends.filter(function (x) { return x.month === MON && x.email === r4Bad && x.accepted === false; }).length === 1,
      once: WANT.every(function (e) { return e === r4Bad || r4Got.filter(function (x) { return x === e; }).length === (r4Pos === 'wedged' ? 0 : 1); }) && r4Got.indexOf(r4Bad) < 0,
      hq: r4G.body.draft.status === 'sent' && r4G.body.failed === 1 && JSON.stringify(r4G.body.refused) === JSON.stringify([r4Bad]) && r4Html.indexOf('id="vpmeRetry"') >= 0
        && r4Html.indexOf('id="vpmeFailed"') >= 0 && r4Html.indexOf('1 refused: ' + r4Bad + ': they were not sent it.') >= 0 && r4Html.indexOf('id="vpmeFinish"') < 0,
      next: r4Next.body.month === '2026-12' && !r4Next.body.draft && r4Save.status === 200 && DB.vp_monthly_emails.some(function (x) { return x.month === '2026-12' && x.status === 'draft'; }),
      loopSaw: r4Loop };
  }
  globalThis.fetch = r4f;
  ['middle', 'last', 'wedged'].forEach(function (pos) {
    var x = r4Res[pos] || {};
    check('round 4 SHOULD R4-1, re-pinned round 5 (' + pos + '): one address Resend refuses every time (422): the month ends sent, each Retry tries it once more and is refused again, the month stays sent (never written back to sending), HQ offers Retry and names the address, and on the 1st HQ shows and saves the NEW month',
      x.first && x.loop && x.reopen && x.claim && x.once && x.hq && x.next, x);
  });

  // ROUND 5 SHOULD R5-1: A TRANSIENT REFUSAL (429) IS NOT LOST WHEN THE MONTH FINISHES. One address gets 429 once (a burst
  // on the key, or the day's quota) and one gets 422 every time. Send and Carry on finish the month with both refused. An
  // owner's get names both (an accounts login gets the count only). One Retry 10 minutes later sends the 429'd one ONCE,
  // the 422 stays refused, the month stays sent all through, and a person who signed up after the month finished is NOT
  // sent it by that Retry. A second Retry sends nobody twice. On the 1st HQ moves on.
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var r5L = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
  var r5T = r5L[3], r5P = r5L[1], r5Once = true, r5Calls = [], r5Reopen = 0, r5f = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/api\.resend\.com/.test(String(url))) {
      var to = ''; try { to = String((JSON.parse(opts.body).to || [])[0] || '').toLowerCase(); } catch (e) { to = ''; }
      r5Calls.push(to);
      if (to === r5P) return RS(422, { message: 'Invalid `to` field.' });
      if (to === r5T && r5Once) { r5Once = false; return RS(429, { message: 'Too many requests.' }); }
    }
    if (/\/rest\/v1\/vp_monthly_emails\?/.test(String(url)) && opts && opts.method === 'PATCH' && /"status":"sending"/.test(String(opts.body || ''))) r5Reopen++;
    return r5f(url, opts);
  };
  var r5a = await me(SEND()), r5b = await me(SEND()), r5c = await me(SEND());
  var r5Fin = DB.vp_monthly_emails[0].status;
  r5Reopen = 0;   // the first press's approval wrote sending; from here nothing may
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  DB.vp_subscribers.push({ id: 's98', email: 'late@pub.com.au', venue_name: 'Late Pub', status: 'active', consent_at: '2026-11-25T00:00:00Z', created_at: '2026-11-25T00:00:00Z', consent_version: 'vps-1' });
  var r5Gown = await me({ action: 'get' }), r5Gacc = await me({ action: 'get' }, ACCTS);
  var r5Card = hqS3.meHtml(r5Gown.body);
  var r5N = r5Calls.length, r5Sent0 = toList().length;
  var r5d = { month: MON, failed: 2, left: r5Gown.body.left, draft: { subject: GOOD.subject, body: GOOD.body, status: 'sent' } };
  var r5hq = await hqS3.sendAll(r5d, function () { return true; }, function (p, b) { return me(b).then(function (r) { return r.body; }); }, null, 'retry');
  var r5line = hqS3.meResult(r5hq);
  var r5RetryCalls = r5Calls.slice(r5N), r5RetryTo = toList().slice(r5Sent0);
  var r5Mid = DB.vp_monthly_emails[0].status;
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var r5R2 = await me(SEND({ action: 'retry' }));
  var r5G2 = await me({ action: 'get' });
  globalThis.fetch = r5f;
  VP_FIXED_NOW = Date.UTC(2026, 11, 1, 2, 0, 0);
  var r5Next = await me({ action: 'get' });
  VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
  var r5All = toList();
  check('round 5 SHOULD R5-1: a 429 once and a 422 every time, then Carry on finishes the month: an owner\'s get names both refused (sorted), an accounts login gets the count only, and the card names them with Retry offered',
    r5a.body.failed === 1 && r5b.body.failed === 1 && r5c.body.done === true && r5Fin === 'sent' && r5Gown.body.failed === 2
    && JSON.stringify(r5Gown.body.refused) === JSON.stringify([r5T, r5P].sort()) && r5Gacc.body.failed === 2 && r5Gacc.body.refused === undefined && JSON.stringify(r5Gacc.body).indexOf(r5P) < 0
    && r5Card.indexOf('id="vpmeRetry"') >= 0 && r5Card.indexOf('2 refused: ' + [r5T, r5P].sort().join(', ') + ': they were not sent it.') >= 0 && /send it to them by hand/.test(r5Card), [r5a.body, r5b.body, r5c.body, r5Gown.body.refused, r5Gacc.body.refused]);
  check('round 5 SHOULD R5-1: Retry on the finished month (HQ\'s real sendAll, one press) sends the 429\'d one ONCE, tries the 422 once and it stays refused, never sends the one who signed up since, and the month stays sent all through',
    JSON.stringify(r5RetryCalls.slice().sort()) === JSON.stringify([r5T, r5P].sort()) && JSON.stringify(r5RetryTo) === JSON.stringify([r5T]) && r5All.indexOf('late@pub.com.au') < 0
    && r5Mid === 'sent' && r5Reopen === 0 && DB.vp_monthly_email_sends.filter(function (x) { return x.email === r5T && x.accepted === true; }).length === 1
    && DB.vp_monthly_email_sends.filter(function (x) { return x.email === r5P && x.accepted === false; }).length === 1 && r5All.filter(function (x) { return x === r5T; }).length === 1
    && r5G2.body.failed === 1 && JSON.stringify(r5G2.body.refused) === JSON.stringify([r5P]) && r5G2.body.sent === WANT.length - 1 && DB.vp_monthly_emails[0].sent_count === WANT.length - 1, [r5RetryCalls, r5RetryTo, r5Mid, r5Reopen, r5G2.body]);
  check('round 5 SHOULD R5-1: HQ\'s line after that Retry says 1 sent and names the one refused again (never "All sent", never "then it stopped"); a second Retry sends nobody twice, keeps the month sent, and on the 1st HQ moves to the new month',
    /^1 sent\. The email service refused 1 again, so it did not go: /.test(r5line) && r5line.indexOf(r5P) >= 0 && !/All sent|then it stopped/.test(r5line)
    && r5R2.body.done === true && r5R2.body.sent === 0 && r5R2.body.failed === 1 && DB.vp_monthly_emails[0].status === 'sent' && r5All.filter(function (x) { return x === r5T; }).length === 1
    && r5Next.body.month === '2026-12', [r5line, r5R2.body, r5Next.body.month]);
  // NIT R5-2: a stale tab's Retry on a finished month with nothing old enough to send again says the true state.
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = new Date(Date.now() - 60000).toISOString(); });
  var r5St = await hqS3.sendAll(r5d, function () { return true; }, function (p, b) { return me(b).then(function (r) { return r.body; }); }, null, 'retry');
  var r5StLine = hqS3.meResult(r5St);
  check('round 5 NIT R5-2: a stale tab\'s Retry on a finished month, nothing old enough: "Nothing to send again, and this month\'s email is finished. 1 refused was tried in the last 10 minutes", never "All sent", nothing sent',
    r5StLine === 'Nothing to send again, and this month\'s email is finished. 1 refused was tried in the last 10 minutes: Retry sends it again after that.' && DB.vp_monthly_emails[0].status === 'sent'
    && toList().length === r5All.length, r5StLine);

  // ROUND 5 SHOULD R5-1: a Retry on a finished month whose list cannot be read after its refused claims came off holds the
  // month open as sending, so the one taken off is still to go (Carry on sending) and never drops out of HQ unsent.
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var rbL = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; }), rbBad = rbL[rbL.length - 1], rbf = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/api\.resend\.com/.test(String(url))) { var to = ''; try { to = String((JSON.parse(opts.body).to || [])[0] || '').toLowerCase(); } catch (e) { to = ''; } if (to === rbBad) return RS(429, { message: 'Too many requests.' }); }
    return rbf(url, opts);
  };
  var rb1 = await me(SEND());
  globalThis.fetch = rbf;
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var rbSt = DB.vp_monthly_emails[0].status;
  FAIL['vp_unsubscribes:GET'] = 1;
  var rbR = await me(SEND({ action: 'retry' }));
  FAIL = {};
  var rbG = await me({ action: 'get' }), rbC = hqS3.meHtml(rbG.body);
  check('round 5 SHOULD R5-1: a Retry on a finished month that cannot read the list after taking the refused one off sends nothing (503) and holds the month open as sending, so HQ shows that one still to go with Carry on sending',
    rb1.body.done === true && rbSt === 'sent' && rbR.status === 503 && DB.vp_monthly_emails[0].status === 'sending' && rbG.body.left === 1 && /id="vpmeSend"[^>]*>Carry on sending \(1 left\)/.test(rbC)
    && toList().indexOf(rbBad) < 0, [rb1.body, rbSt, rbR.status, DB.vp_monthly_emails[0].status, rbG.body.left]);

  // ROUND 5 SHOULD R5-2: A MONTH LEFT SENDING WITH NOBODY LEFT, NOTHING REFUSED AND NOTHING MAYBE SENT. (P2) Batch 3: Send
  // sends 3, then the other 3 unsubscribe before Carry on. (P3) The final write of 'sent' meets a database blip on the last
  // Carry on. Either way HQ must offer Finish this month (this month and on the 1st), and one owner press finishes it,
  // sending nobody anything.
  async function r52(kind) {
    meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '3';
    var L = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
    var a1 = await me(SEND());
    var a2 = null;
    if (kind === 'unsub') L.slice(3).forEach(function (e) { DB.vp_unsubscribes.push({ email: e, created_at: new Date().toISOString() }); });
    else { FAIL['vp_monthly_emails:PATCH'] = 1; a2 = await me(SEND()); FAIL = {}; }
    var n0 = sent.length;
    var g = await me({ action: 'get' });
    VP_FIXED_NOW = Date.UTC(2026, 11, 1, 2, 0, 0);
    var gNext = await me({ action: 'get' });
    var cNext = hqS3.meHtml(gNext.body);
    var fAcc = await me({ action: 'finish', month: MON, confirm: true }, ACCTS);
    var fNo = await me({ action: 'finish', month: MON });
    var f = await me({ action: 'finish', month: MON, confirm: true });
    var fAgain = await me({ action: 'finish', month: MON, confirm: true });
    var gAfter = await me({ action: 'get' });
    VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
    return { a1: a1.body, a2: a2 && a2.body, g: g.body, card: hqS3.meHtml(g.body), gNext: gNext.body, cNext: cNext, fAcc: fAcc, fNo: fNo, f: f, fAgain: fAgain, gAfter: gAfter.body,
      aud: DB.vp_admin_audit.slice(), sentAud: DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_email_sent'; }).length,
      wantSent: kind === 'unsub' ? 3 : WANT.length, dbg: [g.body.draft.status, g.body.left, g.body.unknown, gNext.body.month, fAcc.status, fNo.status, f.status, f.body, fAgain.status, fAgain.body, gAfter.body.month],
      sentDuring: sent.length - n0, row: DB.vp_monthly_emails.filter(function (x) { return x.month === MON; })[0] };
  }
  var p2 = await r52('unsub'), p3 = await r52('blip');
  [['P2 (the last ones unsubscribe between presses)', p2], ['P3 (a database blip on the final write)', p3]].forEach(function (pp) {
    var x = pp[1];
    check('round 5 SHOULD R5-2 ' + pp[0] + ': the month is sending with nobody left and nothing maybe sent; the card offers Finish this month (no Send), also on the 1st; an accounts or unconfirmed press changes nothing; one owner press marks it sent, sends nobody, is audited, a second says already finished, and HQ then moves to the new month',
      x.g.draft.status === 'sending' && x.g.left === 0 && !x.g.unknown && x.card.indexOf('id="vpmeFinish"') >= 0 && x.card.indexOf('id="vpmeSend"') < 0
      && x.gNext.month === MON && x.cNext.indexOf('id="vpmeFinish"') >= 0
      && x.fAcc.status === 403 && x.fNo.status === 400 && x.f.status === 200 && x.f.body.done === true && x.f.body.finished === true && /nobody was sent anything/.test(x.f.body.note || '')
      && x.sentDuring === 0 && x.row.status === 'sent' && !!x.row.finished_at && x.row.sent_count === x.wantSent
      && x.aud.some(function (a) { return a.action === 'monthly_email_finished' && a.detail.month === MON && a.detail.sent === x.wantSent; })
      && x.fAgain.status === 409 && /already finished/.test(x.fAgain.body.error || '') && x.gAfter.month === '2026-12', [x.dbg, x.card.indexOf('vpmeFinish'), x.cNext.indexOf('vpmeFinish'), x.sentDuring, x.row, x.aud]);
  });
  check('round 5 SHOULD R5-2 (P3): the press whose final write failed does NOT say done: it says the month could not be marked finished and to press Finish this month, and writes no monthly_email_sent audit for it',
    p3.a2 && p3.a2.done === false && p3.a2.left === 0 && p3.a2.not_finished === true && !p3.a2.audit_failed && /could not be marked finished just now: press Finish this month/.test(p3.a2.note || '')
    && p3.sentAud === 0, p3.a2);
  // Finish is refused while anyone is still to go, anyone is maybe sent (old or young), or the month is a draft.
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '3';
  var fz0 = await me({ action: 'finish', month: MON, confirm: true });
  await me(SEND());
  var fzLeft = await me({ action: 'finish', month: MON, confirm: true });
  var fzL = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
  fzL.slice(3).forEach(function (e, i) { DB.vp_monthly_email_sends.push({ id: 'Z' + i, month: MON, email: e, accepted: i === 0 ? null : true, created_at: i === 0 ? new Date().toISOString() : OLD, sent_at: OLD }); });
  var fzYoung = await me({ action: 'finish', month: MON, confirm: true });
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var fzOld = await me({ action: 'finish', month: MON, confirm: true });
  check('round 5 SHOULD R5-2: Finish is refused (409, nothing changed) on a draft, with people still to go, and with one maybe sent (young or old)',
    fz0.status === 409 && fzLeft.status === 409 && /still to go: press Carry on sending/.test(fzLeft.body.error || '') && fzYoung.status === 409 && fzOld.status === 409 && /maybe sent: settle/.test(fzOld.body.error || '')
    && DB.vp_monthly_emails[0].status === 'sending' && !DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_finished'; }), [fz0.body, fzLeft.body, fzYoung.body, fzOld.body]);

  // CONTROL: an UNKNOWN claim (a 503: maybe sent) still holds the month sending: Retry never touches it, Carry on cannot
  // finish it, and on the 1st HQ is still shown last month (with the maybe sent to settle).
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
  var r4uL = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
  r4uL.forEach(function (e, i) { DB.vp_monthly_email_sends.push({ id: 'U' + i, month: MON, email: e, accepted: i === 1 ? null : true, created_at: OLD, sent_at: OLD }); });
  DB.vp_monthly_emails[0].status = 'sending';
  var r4uN = sent.length, r4uR = await me(SEND({ action: 'retry' })), r4uS = await me(SEND());
  VP_FIXED_NOW = Date.UTC(2026, 11, 1, 2, 0, 0);
  var r4uNext = await me({ action: 'get' });
  VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
  check('round 4 control: an unknown (maybe sent) claim still holds the month sending through Retry and Carry on, sends nobody anything, and on the 1st HQ is still shown last month with it',
    r4uR.body.retried === 0 && r4uS.body.done === false && DB.vp_monthly_emails[0].status === 'sending' && sent.length === r4uN
    && r4uNext.body.month === MON && r4uNext.body.unknown === 1, [r4uR.body, r4uS.body, r4uNext.body.month, r4uNext.body.unknown]);

  // MAYBE SENT IS SETTLED BY HAND ONLY (review 28 Dec, SHOULD 1): two presses meet a network error, so two are maybe sent.
  // Nothing re-sends them on its own; the owner lists them, checks Resend's log, and settles that exact list with one asked press.
  async function mbWorld(presses) {
    meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50';
    var f0 = globalThis.fetch;
    globalThis.fetch = function (url, opts) { if (/api\.resend\.com/.test(String(url))) return Promise.reject(new Error('network lost')); return f0(url, opts); };
    for (var pr = 0; pr < (presses || 2); pr++) await me(SEND());
    globalThis.fetch = f0;
    return DB.vp_monthly_email_sends.filter(function (x) { return x.accepted === null; }).map(function (x) { return x.email; }).sort();
  }
  var mbWho = await mbWorld();
  var mbFresh = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: mbWho });   // claimed moments ago: may still be going
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var mbAcc = await me({ action: 'maybe', month: MON }, ACCTS), mbList = await me({ action: 'maybe', month: MON }), mbGet = await me({ action: 'get' });
  check('the maybe sent list: owner only, those two addresses sorted, and get still gives HQ counts only, never an address; one claimed moments ago cannot be settled',
    mbWho.length === 2 && mbAcc.status === 403 && mbAcc.body.emails === undefined && mbList.status === 200 && JSON.stringify(mbList.body.emails) === JSON.stringify(mbWho) && mbList.body.settle === true
    && mbGet.body.unknown === 2 && JSON.stringify(mbGet.body).indexOf(mbWho[0]) < 0 && mbFresh.status === 409 && /10 minutes/.test(mbFresh.body.error || ''), [mbList.body, mbAcc.status, mbFresh.body]);
  var mbN = sent.length;
  var mbNo = await me({ action: 'maybe_sent', month: MON, emails: mbWho });
  var mbAccS = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: mbWho }, ACCTS);
  var mbAccA = await me(SEND({ action: 'maybe_again', emails: mbWho }), ACCTS);
  var mbBadA = await me(SEND({ action: 'maybe_again', emails: mbWho.concat(['quiet@quietpub.com.au']) }));
  check('settling needs an owner, a confirm and addresses that are all maybe sent now: one that is not (a longer list), an unasked press or an accounts login changes nothing and sends nothing',
    mbNo.status === 400 && mbAccS.status === 403 && mbAccA.status === 403 && mbBadA.status === 409 && sent.length === mbN
    && DB.vp_monthly_email_sends.filter(function (x) { return x.accepted === null; }).length === 2, [mbNo.status, mbAccS.status, mbAccA.status, mbBadA.status]);
  var mbOk = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: mbWho.slice().reverse() });
  check('"I checked: mark these as sent" marks exactly those two as sent, sends nothing, and is audited with the list',
    mbOk.status === 200 && mbOk.body.marked === 2 && sent.length === mbN && mbWho.every(function (e) { return DB.vp_monthly_email_sends.some(function (x) { return x.email === e && x.accepted === true; }); })
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_maybe_marked_sent' && a.detail.count === 2; }), [mbOk.body, DB.vp_monthly_email_sends]);
  mbWho = await mbWorld();
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var mbR = await me(SEND({ action: 'retry' }));
  var mbA = await me(SEND({ action: 'maybe_again', emails: mbWho }));
  var mbGot = toList(), mbClaims = DB.vp_monthly_email_sends.slice();
  // SHOULD A (review 28 Dec delta): the confirm names 2, so the press sends those 2 and NOBODY ELSE still to go.
  check('"I checked: send these 2 again": Retry alone never touches them, and the asked press sends ONLY those two, once each, nobody else; done false with the real number left (4), audited with the list',
    mbR.body.retried === 0 && mbA.status === 200 && mbA.body.done === false && mbA.body.sent === 2 && mbA.body.left === WANT.length - 2
    && JSON.stringify(mbGot.slice().sort()) === JSON.stringify(mbWho) && DB.vp_monthly_emails[0].status === 'sending'
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_maybe_sent_again' && a.detail.emails.length === 2; }), [mbR.body, mbA.body, mbGot]);
  check('and everyone else still to go stays UNCLAIMED: only those two have a claim, both accepted', mbClaims.length === 2
    && mbClaims.every(function (x) { return mbWho.indexOf(x.email) >= 0 && x.accepted === true; }), mbClaims);
  var mbRest = await me(SEND()), mbAll = toList();
  check('then Carry on sending sends the other 4, once each, and only then the month finishes', mbRest.body.done === true && mbRest.body.sent === WANT.length - 2
    && WANT.every(function (e) { return mbAll.filter(function (x) { return x === e; }).length === 1; }) && mbAll.length === WANT.length && DB.vp_monthly_emails[0].status === 'sent', [mbRest.body, mbAll]);

  // B: A MIXED LIST (review 28 Dec delta, SHOULD B): three are maybe sent; Resend's log shows two delivered and one that never
  // arrived. Mark the two as sent, send the one again: nobody gets it twice, nobody goes without.
  var mx = await mbWorld(3);
  var mxClaim = function (e) { return DB.vp_monthly_email_sends.filter(function (x) { return x.email === e; })[0] || {}; };
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var mxN = sent.length;
  var mxDup = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[0], mx[0]] });
  var mxFor = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[0], 'quiet@quietpub.com.au'] });
  var mxNone = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [] });
  var mxForA = await me(SEND({ action: 'maybe_again', emails: [mx[2], 'nobody@else.com.au'] }));
  var mxDupA = await me(SEND({ action: 'maybe_again', emails: [mx[2], ' ' + mx[2].toUpperCase()] }));
  var mxAcc = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[0]] }, ACCTS);
  var mxAccA = await me(SEND({ action: 'maybe_again', emails: [mx[2]] }), ACCTS);
  check('a part of the list: a duplicate, an address not maybe sent, an empty list (409) or an accounts login (403) changes nothing and sends nothing',
    mx.length === 3 && mxDup.status === 409 && mxFor.status === 409 && mxNone.status === 409 && mxForA.status === 409 && mxDupA.status === 409 && mxAcc.status === 403 && mxAccA.status === 403
    && sent.length === mxN && mx.every(function (e) { return mxClaim(e).accepted === null; }), [mxDup.status, mxFor.status, mxNone.status, mxForA.status, mxDupA.status, mxAcc.status, mxAccA.status]);
  mxClaim(mx[2]).created_at = new Date().toISOString();   // the third claimed moments ago: maybe still going
  var mxYoungA = await me(SEND({ action: 'maybe_again', emails: [mx[2]] }));
  var mxYoungS = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[1], mx[2]] });
  var mx2 = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[0], mx[1]] });
  check('a young one in the part asked settles nothing (409), and the two old ones Resend shows delivered are marked sent (marked 2, the real count), sending nothing; the third stays maybe sent and the month is not finished',
    mxYoungA.status === 409 && /10 minutes/.test(mxYoungA.body.error || '') && mxYoungS.status === 409 && mx2.status === 200 && mx2.body.marked === 2 && sent.length === mxN
    && mxClaim(mx[0]).accepted === true && mxClaim(mx[1]).accepted === true && mxClaim(mx[2]).accepted === null && DB.vp_monthly_emails[0].status === 'sending'
    && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_maybe_marked_sent' && a.detail.count === 2 && a.detail.emails.length === 2; }), [mxYoungA.body, mxYoungS.body, mx2.body]);
  mxClaim(mx[2]).created_at = OLD;
  var mx2b = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [mx[0], mx[1]] });   // a double press: they are no longer maybe sent
  var mx3 = await me(SEND({ action: 'maybe_again', emails: [mx[2]] }));
  var mxGot = toList().slice(mxN);
  var mx3b = await me(SEND({ action: 'maybe_again', emails: [mx[2]] }));   // a double press: nothing left to send again
  check('the one that never arrived is sent again, ONLY it, once: done false and 3 still to go; a second press of either settle finds nothing (409)',
    mx2b.status === 409 && mx3.status === 200 && mx3.body.sent === 1 && mx3.body.done === false && mx3.body.left === WANT.length - 3
    && JSON.stringify(mxGot) === JSON.stringify([mx[2]]) && mx3b.status === 409 && toList().length === mxN + 1 && DB.vp_monthly_email_sends.length === 3, [mx2b.status, mx3.body, mxGot, mx3b.status]);
  var mxRest = await me(SEND()), mxAll = toList();
  check('then Carry on sending: everyone still to go once, the two marked delivered never sent by this suite again, and the month finishes',
    mxRest.body.done === true && DB.vp_monthly_emails[0].status === 'sent' && mxAll.indexOf(mx[0]) < 0 && mxAll.indexOf(mx[1]) < 0
    && WANT.filter(function (e) { return e !== mx[0] && e !== mx[1]; }).every(function (e) { return mxAll.filter(function (x) { return x === e; }).length === 1; }), [mxRest.body, mxAll]);
  // The month finishes only when nobody is left: none unclaimed, refused or maybe sent. Here everyone else was sent, two are
  // maybe sent: one sent again, then the other marked sent.
  var fz = await mbWorld(2);
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  await me(SEND());
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var fzA = await me(SEND({ action: 'maybe_again', emails: [fz[0]] }));
  var fzSt = DB.vp_monthly_emails[0].status;
  var fzS = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [fz[1]] });
  check('a part of the list sent again, with one still maybe sent, does not finish the month; marking the last one sent does',
    fzA.status === 200 && fzA.body.sent === 1 && fzA.body.done === false && fzA.body.left === 0 && fzSt === 'sending' && fzS.body.marked === 1 && DB.vp_monthly_emails[0].status === 'sent', [fzA.body, fzSt, fzS.body]);
  // NIT 1: two tabs: the other tab marked them first, so this press changed nothing and says 0, never 2.
  var rcW = await mbWorld(2);
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var rcF = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/vp_monthly_email_sends\?/.test(String(url)) && opts && opts.method === 'PATCH') DB.vp_monthly_email_sends.forEach(function (x) { if (x.accepted === null) x.accepted = true; });
    return rcF(url, opts);
  };
  var rcM = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: rcW });
  globalThis.fetch = rcF;
  check('"mark these as sent" says the number it really changed: 0 when another tab marked them a moment before, and the audit says 0',
    rcM.status === 200 && rcM.body.marked === 0 && DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_maybe_marked_sent' && a.detail.count === 0 && a.detail.asked === 2; }), [rcM.body]);

  // ROUND 3 SHOULD 1 (review 28 Dec round 3): THE MONTH NEVER FINISHES WITH SOMEONE STILL MAYBE SENT, WHATEVER THE PRESS.
  // Resend answers 503 for the first email of batch 1 (maybe sent); Carry on sending then sends everyone else cleanly.
  // done stays false, the month stays 'sending', no monthly_email_sent, and on the 1st HQ is still shown that month.
  async function r3Unknown(down) {
    meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '2';
    var f0 = globalThis.fetch, first = true;
    globalThis.fetch = function (url, opts) {
      if (/api\.resend\.com/.test(String(url)) && down && first) { first = false; return f0(url, opts).then(function () { return RS(503, { message: 'down' }); }); }
      return f0(url, opts);
    };
    var b1 = await me(SEND()); ENV.MONTHLY_EMAIL_BATCH = '50';
    var b2 = await me(SEND());
    globalThis.fetch = f0;
    /* "Next month": the same rows moved back one month, so the suite's fixed clock reads them as last month's. */
    var st = DB.vp_monthly_emails[0].status;
    DB.vp_monthly_emails.forEach(function (x) { x.month = '2026-10'; });
    DB.vp_monthly_email_sends.forEach(function (x) { x.month = '2026-10'; });
    var nx = await me({ action: 'get' });
    return { b1: b1.body, b2: b2.body, st: st, nx: nx.body, sentAudit: DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_email_sent'; }) };
  }
  var r3u = await r3Unknown(true);
  check('round 3 SHOULD 1: one maybe sent in batch 1, then Carry on sending sends the rest: done false, the month stays sending (never monthly_email_sent), and the note says who to check',
    r3u.b1.unknown === 1 && r3u.b1.done === false && r3u.b2.sent === WANT.length - 1 && r3u.b2.left === 0 && r3u.b2.done === false && r3u.st === 'sending' && !r3u.sentAudit
    && /1 maybe sent: check Resend's log/.test(r3u.b2.note || ''), r3u);
  check('round 3 SHOULD 1: and on the 1st of next month HQ is still shown that month first, with its 1 maybe sent to settle',
    r3u.nx.month === '2026-10' && r3u.nx.unknown === 1 && r3u.nx.draft && r3u.nx.draft.status === 'sending', r3u.nx);
  var r3k = await r3Unknown(false);
  check('round 3 SHOULD 1, the opposite: nobody maybe sent, so Carry on sending finishes the month (sent, audited) and next month HQ shows the new month',
    r3k.b2.done === true && r3k.st === 'sent' && r3k.sentAudit && r3k.nx.month === MON && r3k.nx.draft === null, r3k);

  // ROUND 3 NIT 3: a refused one (Resend never took it) never holds the month open once the last maybe sent one is settled.
  async function r3Refused() {
    meWorld(); await me(GOOD);
    var L = (await vpmeRecipients(ENV)).list.map(function (x) { return x.email; });
    L.forEach(function (e, i) { DB.vp_monthly_email_sends.push({ id: 'R' + i, month: MON, email: e, accepted: i === 0 ? false : i === 1 ? null : true, created_at: OLD, sent_at: OLD }); });
    DB.vp_monthly_emails[0].status = 'sending';
    return L;
  }
  var rfL = await r3Refused();
  var rfS = await me({ action: 'maybe_sent', confirm: true, month: MON, emails: [rfL[1]] });
  var rfSt = DB.vp_monthly_emails[0].status;
  rfL = await r3Refused();
  var rfN = sent.length, rfA = await me(SEND({ action: 'maybe_again', emails: [rfL[1]] }));
  check('round 3 NIT 3: with one refused (shown as did not go, Retry still there), marking the last maybe sent one as sent, or sending it again, finishes the month',
    rfS.body.marked === 1 && rfSt === 'sent' && rfA.body.sent === 1 && rfA.body.done === true && DB.vp_monthly_emails[0].status === 'sent' && sent.length === rfN + 1, [rfS.body, rfSt, rfA.body]);

  // ROUND 3 SHOULD 2 and NIT 2: THE CONSENT RE-CHECK ON "SEND THESE N AGAIN". Three are maybe sent; since their claims one
  // unsubscribed and one bounced. All three ticked: only the third is sent; the two are kept off, keep their maybe sent
  // claim (so a re-subscribe later this month never brings them a second copy) and the answer says so.
  var cs = await mbWorld(3);
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  DB.vp_unsubscribes.push({ email: cs[0].toUpperCase(), created_at: new Date().toISOString() });
  DB.vp_admin_audit.push({ action: 'email_bounced', target: 'email:z', detail: { address: cs[1] } });
  var csN = sent.length, csClaim = function (e) { return DB.vp_monthly_email_sends.filter(function (x) { return x.email === e; }); };
  var csA = await me(SEND({ action: 'maybe_again', emails: cs }));
  var csGot = toList().slice(csN);
  check('round 3 SHOULD 2: send again with an unsubscribed and a bounced one ticked: only the third is sent; the two get no Resend call, are counted held (2) with a note, and keep their maybe sent claim',
    csA.status === 200 && csA.body.sent === 1 && JSON.stringify(csGot) === JSON.stringify([cs[2]]) && csA.body.held === 2 && csA.body.kept_off === 2
    && /Not sent to 2: unsubscribed, bounced or blocked/.test(csA.body.note || '') && !csA.body.audit_failed
    && csClaim(cs[0]).length === 1 && csClaim(cs[0])[0].accepted === null && csClaim(cs[1]).length === 1 && csClaim(cs[1])[0].accepted === null, [csA.body, csGot, DB.vp_monthly_email_sends]);
  var csB = await me(SEND({ action: 'maybe_again', emails: [cs[0], cs[1]] }));
  check('round 3 SHOULD 2: send again with ONLY those two ticked: nobody is sent anything, nothing is taken off, and the note says why',
    csB.status === 200 && csB.body.sent === 0 && csB.body.held === 2 && toList().length === csN + 1 && /^Not sent: those 2 have unsubscribed, bounced or been blocked since/.test(csB.body.note || '')
    && csClaim(cs[0]).length === 1 && csClaim(cs[1]).length === 1, [csB.body, toList().slice(csN)]);
  var csAud = DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_email_maybe_sent_again'; });
  check('round 4 NITs R4-1 and R4-2: that note says how to close the month (mark them as sent), and both send again audits record the kept off ones as held_off (2), never under the batch audit\'s kept_off',
    /To close the month, mark them as sent: they are not sent it either way\.$/.test(csB.body.note || '') && csAud.length === 2
    && csAud.every(function (a) { return a.detail.held_off === 2 && !('kept_off' in a.detail); }), [csB.body.note, csAud.map(function (a) { return a.detail; })]);
  // ...and one who unsubscribes DURING the press (after their claim is taken off) is not sent either: the send list is the
  // fresh read of the list, never the addresses the page sent.
  var cl = await mbWorld(1);
  DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
  var clF = globalThis.fetch, clN = sent.length;
  globalThis.fetch = function (url, opts) {
    if (/vp_monthly_email_sends\?/.test(String(url)) && opts && opts.method === 'DELETE') DB.vp_unsubscribes.push({ email: cl[0], created_at: new Date().toISOString() });
    return clF(url, opts);
  };
  var clA = await me(SEND({ action: 'maybe_again', emails: cl }));
  globalThis.fetch = clF;
  check('round 3 SHOULD 2: one who unsubscribes during the send again press is not sent (no Resend call) and is counted held with a note',
    clA.status === 200 && clA.body.sent === 0 && sent.length === clN && clA.body.held === 1 && /Not sent to 1/.test(clA.body.note || ''), [clA.body, toList().slice(clN)]);

  // ROUND 3 SHOULD 3: THE TWO RACE GUARDS ON THE SEND AGAIN DELETE. The up-front check reads the claims; then, before this
  // tab's DELETE lands, another tab changes the row underneath (the same pattern as the "marked 0" race above).
  async function r3Race(flip) {
    var who = await mbWorld(1);
    DB.vp_monthly_email_sends.forEach(function (x) { x.created_at = OLD; });
    var f0 = globalThis.fetch, n0 = sent.length, flipped = false;
    globalThis.fetch = function (url, opts) {
      if (!flipped && /vp_monthly_email_sends\?/.test(String(url)) && opts && opts.method === 'DELETE') { flipped = true; DB.vp_monthly_email_sends.forEach(flip); }
      return f0(url, opts);
    };
    var r = await me(SEND({ action: 'maybe_again', emails: who }));
    globalThis.fetch = f0;
    return { r: r.body, flipped: flipped, got: toList().slice(n0), claims: DB.vp_monthly_email_sends.slice() };
  }
  // (a) the other tab's send again took the old claim off, wrote a FRESH claim and its send is in flight (accepted null, young).
  var rcy = await r3Race(function (x) { x.created_at = new Date().toISOString(); x.id = 'tab1'; });
  check('round 3 SHOULD 3 (the 10 minute cutoff): a stale second tab never takes off the first tab\'s fresh claim still in flight, so that person is never sent it twice',
    rcy.flipped && rcy.r.sent === 0 && rcy.got.length === 0 && /none of those is still maybe sent/.test(rcy.r.note || '') && rcy.claims.length === 1 && rcy.claims[0].id === 'tab1', rcy);
  // (b) the other tab marked it as sent (Resend's log showed it delivered).
  var rcs = await r3Race(function (x) { x.accepted = true; });
  check('round 3 SHOULD 3 (still maybe sent): a claim another tab has just marked sent is never taken off and sent again',
    rcs.flipped && rcs.r.sent === 0 && rcs.got.length === 0 && rcs.claims.length === 1 && rcs.claims[0].accepted === true, rcs);

  // THE MONTH THE PRESS WAS SHOWN (review SHOULD 3)
  meWorld();
  DB.vp_monthly_emails = [{ id: 'oct', month: '2026-10', subject: 'October news', body: 'Words', status: 'sending', approved_by: 'Dean', approved_at: '2026-10-31T13:00:00Z', sent_count: 0 }];
  var gOct = await me({ action: 'get' });
  var noMonth = await me({ action: 'send', confirm: true, subject: 'October news', body: 'Words' });
  var octGo = await me({ action: 'send', confirm: true, subject: 'October news', body: 'Words', month: '2026-10' });
  check('last month\'s send still going past midnight: HQ is shown it, and a press carrying its month finishes it with its own words', gOct.body.month === '2026-10' && gOct.body.draft.status === 'sending'
    && noMonth.status === 400 && octGo.status === 200 && octGo.body.done === true && DB.vp_monthly_email_sends.every(function (x) { return x.month === '2026-10'; })
    && sent.filter(function (x) { return x.subject === 'October news'; }).length === WANT.length, [gOct.body.month, noMonth.status, octGo.body]);
  DB.vp_monthly_emails = [{ id: 'oct', month: '2026-10', subject: 'Old', body: 'Words', status: 'draft' }, { id: 'dec', month: '2026-12', subject: 'Soon', body: 'Words', status: 'draft' }];
  var sent0 = sent.length;
  var oldD = await me({ action: 'send', confirm: true, subject: 'Old', body: 'Words', month: '2026-10' });   // last month, never started
  var futD = await me({ action: 'send', confirm: true, subject: 'Soon', body: 'Words', month: '2026-12' });
  check('a month that is over and never started, or a month still to come, sends nothing', oldD.status === 409 && futD.status === 400 && sent.length === sent0, [oldD.status, futD.status]);
  // Retry only this month or the one before (review round 2, NIT R2-1).
  DB.vp_monthly_emails = [{ id: 'sep', month: '2026-09', subject: 'Old', body: 'Words', status: 'sent', approved_at: '2026-09-02T00:00:00Z', sent_count: 1 },
                          { id: 'oct', month: '2026-10', subject: 'October news', body: 'Words', status: 'sending', approved_at: '2026-10-02T00:00:00Z', sent_count: 1 }];   // still sending: Retry on a finished month opens nothing (round 4 R4-1)
  DB.vp_monthly_email_sends = [{ id: 'f9', month: '2026-09', email: 'one@pub.com.au', accepted: false, created_at: '2026-09-02T00:00:00Z' },
                               { id: 'f10', month: '2026-10', email: 'one@pub.com.au', accepted: false, created_at: '2026-10-02T00:00:00Z' }];
  var sent1 = sent.length;
  var r9 = await me({ action: 'retry', confirm: true, subject: 'Old', body: 'Words', month: '2026-09' });
  var r10 = await me({ action: 'retry', confirm: true, subject: 'October news', body: 'Words', month: '2026-10' });
  check('Retry is refused for a month before last (nothing taken off, nothing sent), and allowed for last month', r9.status === 409 && DB.vp_monthly_email_sends.some(function (x) { return x.id === 'f9'; })
    && r10.status === 200 && !DB.vp_monthly_email_sends.some(function (x) { return x.id === 'f10'; }) && sent.slice(sent1).every(function (x) { return x.subject === 'October news'; }) && sent.length > sent1, [r9.status, r10.status, r10.body]);

  // A TEST HAS NO ONE-CLICK UNSUBSCRIBE (review SHOULD 4)
  meWorld(); await me(GOOD);
  await me({ action: 'test' });
  check('the test email carries no List-Unsubscribe headers (a tap on Dean\'s own test cannot unsubscribe Dean), the footer link is still there',
    sent.length === 1 && !sent[0].headers && /venueplay\.com\.au\/unsubscribe\?e=dean%40venueplay\.com\.au/.test(sent[0].html), sent[0] && sent[0].headers);

  // AN APPROVAL THE AUDIT DID NOT TAKE IS SAID (review NIT 2)
  meWorld(); await me(GOOD); FAIL['vp_admin_audit:POST'] = 1;
  var au = await me(SEND());
  FAIL = {};
  check('if the approval cannot be written to the audit, the press says so', au.status === 200 && au.body.audit_failed === true && /approval/.test(au.body.note || ''), au.body);

  // THE PUT-BACK IS THIS PRESS'S ONLY (review NIT 1)
  function racing(otherTab) {
    var f0 = globalThis.fetch, fired = false;
    globalThis.fetch = function (url, opts) {
      var u = String(url);
      if (!fired && /vp_monthly_emails\?/.test(u) && opts && opts.method === 'PATCH' && /status=eq\.draft/.test(u) && /"status":"sending"/.test(opts.body)) {
        fired = true; DB.vp_monthly_emails[0] = Object.assign({}, DB.vp_monthly_emails[0], { body: 'Words saved at the same moment' });   // a save that landed just before this press (a new object: the rig hands out its own rows)
        return f0(url, opts).then(function (res) { if (otherTab) DB.vp_monthly_emails[0] = Object.assign({}, DB.vp_monthly_emails[0], { approved_at: '2026-11-25T01:59:59.000Z' }); return res; });
      }
      return f0(url, opts);
    };
    return function () { globalThis.fetch = f0; };
  }
  meWorld(); await me(GOOD); var undo = racing(false);
  var rc1 = await me(SEND()); undo();
  check('words saved at the same moment as the first press: nothing is sent and the email goes back to a draft', rc1.status === 409 && sent.length === 0 && DB.vp_monthly_emails[0].status === 'draft' && !DB.vp_monthly_emails[0].approved_at, [rc1.status, DB.vp_monthly_emails[0]]);
  meWorld(); await me(GOOD); undo = racing(true);
  var rc2 = await me(SEND()); undo();
  check('and if another tab approved it meanwhile, this press does not undo that approval', rc2.status === 409 && sent.length === 0 && DB.vp_monthly_emails[0].status === 'sending' && DB.vp_monthly_emails[0].approved_at === '2026-11-25T01:59:59.000Z', DB.vp_monthly_emails[0]);

  // NOTHING SENDS IT BUT THE PRESS
  meWorld(); await me(GOOD);
  await _d.scheduled({ cron: '0 * * * *', scheduledTime: Date.now() }, Object.assign({}, ENV, { MONTHLY_REPORTS: 'on' }), { waitUntil: function (p) { return p; } });
  check('the scheduled run sends no monthly email, switched on, with a saved draft (only an HQ press does)', !sent.some(function (x) { return WANT.indexOf(String(x.to[0]).toLowerCase()) >= 0 && x.subject === GOOD.subject; })
    && DB.vp_monthly_email_sends.length === 0 && DB.vp_monthly_emails[0].status === 'draft', toList());
  check('and nothing here calls Instantly or opens a ticket', !ASKED.some(function (u) { return /instantly/i.test(u); }) && (DB.vp_help_tickets || []).length === 0);

  // HQ'S CARD (the real vp-subscribers-hq.js)
  var hqSrc = readFile('venueplay/app/vp-subscribers-hq.js');
  var fakeWin = { document: null };
  (new Function('window', 'document', hqSrc))(fakeWin, null);
  var hqT = fakeWin.VPSubscribers && fakeWin.VPSubscribers._t;
  var card = function (d) { return hqT.meHtml(d); };
  var base = { ok: true, on: true, month: MON, month_name: 'November 2026', draft: { subject: 'S <i>', body: 'B', status: 'draft' }, can_send: true, recipients: 6, left: 6, held: {}, sent: 0, failed: 0 };
  check('the card: Send shows only for an owner with the switch on, a saved draft and people left; off says so and has no test or Send; words shown as text',
    /id="vpmeSend"[^>]*>Send to 6 people/.test(card(base)) && !/vpmeSend/.test(card(Object.assign({}, base, { can_send: false })))
    && !/vpmeSend|vpmeTest/.test(card(Object.assign({}, base, { on: false }))) && /MONTHLY_EMAIL/.test(card(Object.assign({}, base, { on: false })))
    && !/vpmeSend/.test(card(Object.assign({}, base, { recipients: null, left: null, recipients_error: 'x' }))) && /S &lt;i&gt;/.test(card(base))
    && /Carry on sending \(4 left\)/.test(card(Object.assign({}, base, { left: 4, draft: { subject: 'S', body: 'B', status: 'sending' } })))
    && !/vpmeSave/.test(card(Object.assign({}, base, { draft: { subject: 'S', body: 'B', status: 'sending' } }))), card(base));
  check('the card: an accounts login gets no test button; maybe-sent ones are shown apart', !/vpmeTest/.test(card(Object.assign({}, base, { can_send: false }))) && /id="vpmeTest"/.test(card(base))
    && /2 maybe sent/.test(card(Object.assign({}, base, { unknown: 2 }))) && !/maybe sent/.test(card(base)), card(Object.assign({}, base, { unknown: 2 })));
  var posts = [];
  var said = await hqT.sendAll(base, function () { return false; }, function (p, b) { posts.push(b); return Promise.resolve({ ok: true, sent: 1, left: 0, done: true }); });
  check('Send asks first, and a No sends nothing', said.cancelled === true && posts.length === 0);
  var seq = [{ sent: 2, left: 4 }, { sent: 2, left: 2 }, { sent: 2, left: 0, done: true }], k2 = 0;
  var all = await hqT.sendAll(base, function (q) { return /Send "S <i>" to 6 people now\?/.test(q); }, function (p, b) { posts.push(b); return Promise.resolve(Object.assign({ ok: true }, seq[k2++])); });
  check('a Yes presses on batch after batch with confirm and the exact saved words, until done', all.done === true && all.sent === 6 && posts.length === 3
    && posts.every(function (b) { return b.action === 'send' && b.confirm === true && b.subject === 'S <i>' && b.body === 'B' && b.month === MON; }), [all, posts]);
  posts = [];
  var stop1 = await hqT.sendAll(base, function () { return true; }, function (p, b) { posts.push(b); return Promise.resolve({ ok: true, sent: 0, failed: 0, held: 3, left: 3 }); });
  var stop2 = await hqT.sendAll(base, function () { return true; }, function (p, b) { posts.push(b); return Promise.resolve({ error: 'no' }); });
  check('it stops on an error, and when a press sends nobody (it never spins)', stop1.stopped === true && stop2.error === 'no' && posts.length === 2, [stop1, stop2]);
  posts = [];
  var stop3 = await hqT.sendAll(base, function () { return true; }, function (p, b) { posts.push(b); return Promise.resolve({ ok: true, sent: 3, failed: 1, left: 2 }); });
  check('it stops as soon as a press has a refused email (review MUST): it never presses on into an outage', stop3.stopped === true && stop3.sent === 3 && posts.length === 1, [stop3, posts.length]);
  posts = [];
  var stop4 = await hqT.sendAll(base, function () { return true; }, function (p, b) { posts.push(b); return Promise.resolve({ ok: true, sent: 2, failed: 0, unknown: 1, left: 3, error_note: 'did not answer' }); });
  check('and when the email service did not answer for one (review round 2)', stop4.stopped === true && posts.length === 1 && stop4.note === 'did not answer', [stop4, posts.length]);
  var withFail = Object.assign({}, base, { sent: 4, failed: 2, left: 0, draft: { subject: 'S', body: 'B', status: 'sending', approved_at: '2026-11-25T02:00:00Z', approved_by: 'Dean', sent_count: 4 } });
  var sentFail = Object.assign({}, withFail, { draft: Object.assign({}, withFail.draft, { status: 'sent' }) });
  check('the card says how many went and how many did not, and offers an owner Retry for those, on a month sending and on a finished one (round 5 R5-1), which says it is finished', /4 sent/.test(card(withFail)) && /2 did not go/.test(card(withFail)) && /id="vpmeRetry"/.test(card(withFail))
    && !/id="vpmeRetry"/.test(card(Object.assign({}, withFail, { can_send: false }))) && !/id="vpmeRetry"/.test(card(Object.assign({}, withFail, { failed: 0 })))
    && /id="vpmeRetry"[^>]*>Retry the 2 that did not go/.test(card(sentFail)) && /2 did not go<\/b> \(the email service refused them; this month's email is finished\)/.test(card(sentFail)), [card(withFail), card(sentFail)]);
  var refC = card(Object.assign({}, sentFail, { refused: ['a&b@pub.com.au', 'z@pub.com.au'] })), refNone = card(sentFail);
  check('round 5 R5-1: the card names the refused for an owner ("2 refused: a, z: they were not sent it", escaped), says to send it by hand if refused again, and shows no list when get gave none (an accounts login)',
    /id="vpmeRefused"[^>]*>2 refused: a&amp;b@pub\.com\.au, z@pub\.com\.au: they were not sent it\. Retry sends them again after 10 minutes\. If the email service refuses one again, send it to them by hand: it may give back its first answer for up to 24 hours\.<\/span>/.test(refC)
    && refNone.indexOf('vpmeRefused') < 0 && card(Object.assign({}, base, { refused: ['x@pub.com.au'] })).indexOf('vpmeRefused') < 0, refC);
  // ROUND 5 R5-2: FINISH THIS MONTH, shown exactly when the month is sending with nobody left and nobody maybe sent.
  var finD = Object.assign({}, base, { sent: 3, failed: 0, unknown: 0, left: 0, draft: { subject: 'S', body: 'B', status: 'sending' } });
  var finC = card(finD);
  var finAsk = hqT.meFinishAsk(Object.assign({}, finD, { failed: 1 })), finAsk0 = hqT.meFinishAsk(finD);
  check('round 5 R5-2: the card offers "Finish this month (nobody left to send)" (44 px) to an owner exactly when the month is sending, nobody is left, nobody is maybe sent and the count was read; never with one left, one maybe sent, for an accounts login, on a draft or a finished month, or with no count; no Send to 0 people',
    /<button class="btn" id="vpmeFinish" style="min-height:44px">Finish this month \(nobody left to send\)<\/button>/.test(finC) && !/id="vpmeSend"/.test(finC)
    && [{ left: 1 }, { unknown: 1 }, { can_send: false }, { recipients: null, left: null }, { draft: { subject: 'S', body: 'B', status: 'sent' } }, { draft: { subject: 'S', body: 'B', status: 'draft' } }]
      .every(function (x) { return card(Object.assign({}, finD, x)).indexOf('vpmeFinish') < 0; })
    && /id="vpmeFinish"/.test(card(Object.assign({}, finD, { failed: 1, on: false }))), finC);
  check('round 5 R5-2: its confirm is honest: it sends nothing, nobody is left or maybe sent, refused ones stay refused (Retry can still send them), and HQ moves on on the 1st',
    /^Mark November 2026's email as finished\?\n\nThis sends nothing\. Nobody on the list is still to go and nobody is maybe sent\. The 1 refused stay refused: Retry can still send it again\. On the 1st, HQ then moves on to the new month\.$/.test(finAsk)
    && finAsk0.indexOf('refused') < 0, [finAsk, finAsk0]);
  var finPosts = [], finAsked = '';
  var finDoc = { getElementById: function () { return null; } }, finWin = { document: finDoc };
  (new Function('window', 'document', hqSrc))(finWin, finDoc);
  var hqF = finWin.VPSubscribers._t;
  hqF.S.me = finD; hqF.S.meBusy = false;
  finWin.vpAsk = function (q) { finAsked = q; return Promise.resolve(false); };
  finWin.fetch = function (u, o) { finPosts.push(JSON.parse(o.body)); return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ ok: true, done: true, note: 'Marked finished.' }); } }); };
  await hqF.meClick({ id: 'vpmeFinish' });
  var finNo = finPosts.length;
  finWin.vpAsk = function () { return Promise.resolve(true); };
  await hqF.meClick({ id: 'vpmeFinish' });
  check('round 5 R5-2: tapping Finish asks first (a No posts nothing), and a Yes posts action finish with the month and confirm',
    finNo === 0 && /This sends nothing/.test(finAsked) && finPosts.length >= 1 && finPosts[0].action === 'finish' && finPosts[0].month === MON && finPosts[0].confirm === true, [finNo, finPosts]);
  check('round 5 NIT R5-2: the message line never says "All sent: 0": a finished press that sent nobody shows its note, or that the month is finished',
    hqT.meResult({ done: true, sent: 0, left: 0, note: 'Nothing to send again, and this month\'s email is finished.' }) === 'Nothing to send again, and this month\'s email is finished.'
    && hqT.meResult({ done: true, sent: 0, left: 0 }) === 'Nothing was sent this time: this month\'s email is finished.'
    && hqT.meResult({ failed: true, done: true, sent: 1, note: 'N.' }) === '1 sent. N.' && hqT.meResult({ failed: true, sent: 1, note: 'N.' }) === '1 sent, then it stopped. N.', hqT.meResult({ done: true, sent: 0, left: 0 }));
  posts = [];
  var rtry = await hqT.sendAll(withFail, function () { return true; }, function (p, b) { posts.push(b); return Promise.resolve({ ok: true, sent: 2, left: 0, done: true }); }, null, 'retry');
  check('Retry asks first and presses retry with the words and the month', rtry.done === true && posts.length === 1 && posts[0].action === 'retry' && posts[0].month === MON && posts[0].confirm === true, posts);
  // THE MAYBE SENT ONES ON THE CARD (review 28 Dec, SHOULD 1)
  var withMaybe = Object.assign({}, base, { sent: 4, unknown: 2, left: 0, draft: { subject: 'S', body: 'B', status: 'sending' } });
  check('the card: "2 maybe sent: check Resend\'s log for these before the month ends", and an owner (only) can show the list',
    /2 maybe sent<\/b>: check Resend's log for these before the month ends/.test(card(withMaybe)) && /id="vpmeMaybe"[^>]*>Show the 2 maybe sent/.test(card(withMaybe))
    && !/id="vpmeMaybe"/.test(card(Object.assign({}, withMaybe, { can_send: false }))) && !/id="vpmeMaybe"/.test(card(base)), card(withMaybe));
  hqT.S.meMaybe = { month: MON, emails: ['a&b@pub.com.au', 'two@pub.com.au'], settle: true };
  var cM = card(withMaybe), cMoff = card(Object.assign({}, withMaybe, { on: false }));
  hqT.S.meMaybe = { month: MON, emails: ['two@pub.com.au'], settle: false };
  var cMnew = card(withMaybe);
  hqT.S.meMaybe = null;
  check('the list shown: each address as text, "mark these as sent" and (switch on) "send these again", neither while one may still be going',
    /<li><label [^>]*><input type="checkbox" class="vpmeTick" data-vpme-email="a&amp;b@pub\.com\.au" checked [^>]*><span style="min-width:0">a&amp;b@pub\.com\.au<\/span><\/label><\/li>/.test(cM) && /id="vpmeMaybeSent"[^>]*>I checked: mark these 2 as sent/.test(cM) && /id="vpmeMaybeAgain"[^>]*>I checked: send these 2 again/.test(cM)
    && /vpmeMaybeSent/.test(cMoff) && !/vpmeMaybeAgain/.test(cMoff) && !/vpmeMaybeSent|vpmeMaybeAgain/.test(cMnew) && /may still be going/.test(cMnew), [cM.slice(-900), cMnew.slice(-500)]);
  posts = [];
  var mbAsk = '';
  var mbHq = await hqT.sendAll(withMaybe, function (q) { mbAsk = q; return true; }, function (p, b) { posts.push(b); return Promise.resolve(posts.length === 1 ? { ok: true, sent: 2, left: 95 } : { ok: true, sent: 50, left: 45 }); }, null, 'maybe_again', ['a@pub.com.au', 'b@pub.com.au']);
  var mbLine = hqT.meResult(mbHq);
  check('"send these 2 again" asks first (only these 2, nobody else, they may get it twice), presses maybe_again with that exact list ONCE and stops: it never carries on to the rest',
    mbHq.done !== true && mbHq.again === true && posts.length === 1 && posts[0].action === 'maybe_again' && JSON.stringify(posts[0].emails) === '["a@pub.com.au","b@pub.com.au"]' && posts[0].confirm === true
    && /2 maybe sent you ticked/.test(mbAsk) && /Only these 2, nobody else/.test(mbAsk) && /twice/.test(mbAsk), [posts, mbAsk]);
  check('and the line says "Sent again to 2. 95 still to go: tap Carry on sending when you are ready."', mbLine === 'Sent again to 2. 95 still to go: tap Carry on sending when you are ready.', mbLine);
  // B: each address has a tick, all ticked to start; the buttons and their confirm count only the ticked ones.
  hqT.S.meMaybe = { month: MON, emails: ['a@pub.com.au', 'b@pub.com.au', 'c@pub.com.au'], settle: true };
  var tk3 = card(withMaybe), tkAll = hqT.meTicked(hqT.S.meMaybe);
  hqT.S.meMaybe.off = { 'b@pub.com.au': true };
  var tk2 = card(withMaybe), tkTwo = hqT.meTicked(hqT.S.meMaybe);
  hqT.S.meMaybe.off = { 'a@pub.com.au': true, 'b@pub.com.au': true, 'c@pub.com.au': true };
  var tk0 = card(withMaybe), tkNone = hqT.meTicked(hqT.S.meMaybe);
  hqT.S.meMaybe = null;
  check('the maybe list: a tick for each address, all ticked to start; the buttons name the ticked count, and with none ticked there is nothing to press',
    (tk3.match(/<input type="checkbox" class="vpmeTick" data-vpme-email="[^"]+" checked/g) || []).length === 3 && /I checked: mark these 3 as sent/.test(tk3) && /I checked: send these 3 again/.test(tk3)
    && JSON.stringify(tkAll) === '["a@pub.com.au","b@pub.com.au","c@pub.com.au"]'
    && (tk2.match(/ checked /g) || []).length === 2 && /data-vpme-email="b@pub\.com\.au" style/.test(tk2) && /I checked: mark these 2 as sent/.test(tk2) && /I checked: send these 2 again/.test(tk2)
    && JSON.stringify(tkTwo) === '["a@pub.com.au","c@pub.com.au"]' && !/vpmeMaybeSent|vpmeMaybeAgain/.test(tk0) && /Tick at least one/.test(tk0) && tkNone.length === 0, [tk2.slice(-1200)]);
  var dotC = card(Object.assign({}, base, { draft: { subject: 'S', body: 'B', status: 'draft', saved_by: 'Dean', saved_at: '2026-11-24T00:00:00Z' } }));
  check('the count ends its sentence: "Goes to 6 people." then "Saved by Dean"', /Goes to <b>6<\/b> people\.<\/span> Saved by Dean/.test(dotC), dotC.slice(dotC.indexOf('vpmeCount'), dotC.indexOf('vpmeCount') + 200));
  check('after "mark these as sent" the line says the number really changed', hqT.meMarkedText({ marked: 2 }) === '2 marked as sent.' && /None marked/.test(hqT.meMarkedText({ marked: 0 }))
    && hqT.meMarkedText({ marked: null }) === 'Marked as sent.' && hqT.meMarkedText({ error: 'x' }) === 'x');
  check('the message line never says "All sent" while people are left, and shows the Worker\'s note',
    !/All sent/.test(hqT.meResult({ done: true, sent: 0, left: 3 })) && !/All sent/.test(hqT.meResult({ stopped: true, sent: 0, left: 95, note: 'Nothing to send again.' }))
    && /^Nothing to send again\. 0 sent this time\. 95 still to go/.test(hqT.meResult({ stopped: true, sent: 0, left: 95, note: 'Nothing to send again.' }))
    && /^All sent: 6 this time\. Audit note\.$/.test(hqT.meResult({ done: true, sent: 6, left: 0, note: 'Audit note.' })), hqT.meResult({ stopped: true, sent: 0, left: 95, note: 'Nothing to send again.' }));

  // MIGRATION 276
  var sql276 = readFile('venueplay-backend/supabase/venueplay-276-monthly-email.sql');
  check('migration 276: both tables, one row a month, never twice to one person in a month (unique on month and lower(email)), RLS on, no policy, browsers revoked, the TEST guard',
    /create table if not exists public\.vp_monthly_emails \(/.test(sql276) && /create table if not exists public\.vp_monthly_email_sends \(/.test(sql276)
    && /create unique index if not exists vp_monthly_emails_one_a_month on public\.vp_monthly_emails \(month\);/.test(sql276)
    && /create unique index if not exists vp_monthly_email_sends_once on public\.vp_monthly_email_sends \(month, lower\(email\)\);/.test(sql276)
    && /alter table public\.vp_monthly_email_sends enable row level security;/.test(sql276) && /alter table public\.vp_monthly_emails enable row level security;/.test(sql276)
    && /revoke all on public\.vp_monthly_email_sends from public, anon, authenticated;/.test(sql276) && /revoke all on public\.vp_monthly_emails from public, anon, authenticated;/.test(sql276)
    && !/create policy|grant [a-z, ]+ to (anon|authenticated)/i.test(sql276) && /VP-STAGING-GUARD-BEGIN/.test(sql276));
  var cols276 = function (t) { var m = new RegExp('create table if not exists public\\.' + t + ' \\(([\\s\\S]*?)\\n  \\);').exec(sql276); return m ? m[1].split('\n').map(function (l) { return (/^\s+([a-z_]+)\s/.exec(l) || [])[1]; }).filter(Boolean) : []; };
  meWorld(); await me(GOOD); ENV.MONTHLY_EMAIL_BATCH = '50'; await me(SEND());
  var wE = Object.keys(DB.vp_monthly_emails[0] || {}), wS = Object.keys(DB.vp_monthly_email_sends[0] || {});
  check('every field the Worker writes is a column of migration 276', wE.length > 5 && wS.length > 4 && wE.every(function (k3) { return cols276('vp_monthly_emails').indexOf(k3) >= 0; })
    && wS.every(function (k3) { return cols276('vp_monthly_email_sends').indexOf(k3) >= 0; }), [wE, wS, cols276('vp_monthly_emails'), cols276('vp_monthly_email_sends')]);
  globalThis.fetch = meFetch;

  if (bad) throw new Error('subscribers: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
