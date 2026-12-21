/* KEEP THE BASICS t6 and t7 (Dean, 22 Dec 2026, builds INBOX 1318: "YES" to t6 and t7).

   t6  THE 90-DAY LINE ON THE CANCEL SCREEN. "Change your mind within 90 days and you keep your current plan and price." is
       not true of Keep the basics: a Keep the basics venue that cancels and comes back restarts on the per-player price. While
       VPB_KEEP_PLAN is on, every venue the cancel screen offers Keep the basics to (or that is already on it) reads
       "Change your mind within 90 days and you keep your current plan and price, except Keep the basics." Switch off: the
       old line, the answer byte for byte the old one. A free month has no 90-day line at all (INBOX 191.5), unchanged.
   t7  THE CONFIRMATION EMAIL. One short email when an owner's switch to Keep the basics has gone through, once per switch
       (a claim row plus Resend's Idempotency-Key), never when the switch did not happen, never while the switch is off.
       A Resend failure never undoes the switch: each address is tried twice under one key, and if nobody got it an audit
       row and an urgent HQ note say so.

   RUN, not read: the shipped billing Worker is evaluated here with a fake Stripe, PostgREST and Resend behind fetch (the
   harness is tools/test-keep-basics-21dec.js's, copied, plus Resend).

   Run from the repo root:  jsc tools/test-keep-basics-t6t7-22dec.js */
var SRC = 'venueplay-backend/worker/venueplay-api-FULL.js';
var src = readFile(SRC)
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
var console = { log: function () {}, warn: function () {}, error: function () {} };
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; }; AbortController.prototype.abort = function () {}; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; }
if (typeof clearTimeout === 'undefined') { clearTimeout = function () {}; }
(0, eval)(src);

var ran = 0, fails = 0;
function check(name, ok, saw) {
  ran++;
  if (ok) print('  ok   ' + name);
  else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); }
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }

/* ---------------- the fake world ---------------- */
var NOW_S = Math.floor(Date.now() / 1000);
/* A FIXED period end (never from the clock): Wednesday 15 January 2031, 10:19am Brisbane, a checkout-time anchor. The venue
   keeps Wednesday night and the games stop at 3am Thursday 16 January, Brisbane (17:00Z on the 15th). */
var PERIOD_END = Date.parse('2031-01-15T00:19:00Z') / 1000;
var FROM_ISO = '2031-01-15T17:00:00.000Z';
var OLD_PRICE;
var KEEP_ID = 'price_keep_basics_test', OLD_ID = 'price_standard_monthly_test';
var ENV, SUB, PRICE, DB, STRIPE, IDEM, MODE, TICKETS, OWNER;
function world(opt) {
  opt = opt || {};
  ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'x', STRIPE_SECRET_KEY: 'k',
          STRIPE_PRICE_MONTHLY: 'price_founding_monthly_test', STRIPE_PRICE_STANDARD_MONTHLY: OLD_ID, STRIPE_PRICE_KEEP_BASICS: KEEP_ID };
  if (opt.on !== false) ENV.VPB_KEEP_PLAN = '1';
  if (opt.noPrice) delete ENV.STRIPE_PRICE_KEEP_BASICS;
  SUB = { id: 'sub_1', object: 'subscription', status: 'active', customer: 'cus_1', cancel_at_period_end: false, cancel_at: null,
          current_period_start: PERIOD_END - 31 * 86400, current_period_end: PERIOD_END, billing_cycle_anchor: PERIOD_END - 31 * 86400,
          discounts: [], schedule: null, metadata: {},
          items: { data: [{ id: 'si_1', quantity: 80, price: { id: OLD_ID, unit_amount: 300, currency: 'aud', tax_behavior: 'inclusive',
                                                              recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } } }] } };
  OLD_PRICE = clone(SUB.items.data[0].price);
  PRICE = { id: KEEP_ID, object: 'price', active: true, currency: 'aud', billing_scheme: 'per_unit', unit_amount: 1000, tax_behavior: 'inclusive',
            recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' }, transform_quantity: { divide_by: 100000, round: 'up' } };
  DB = { vp_venues: [{ id: 'v1', name: 'The Royal Hotel', founding_id: 'acct_1', status: 'active', suspended_reason: null, cancel_at_period_end: false,
                       max_players: 80, pending_players: null, postcode: '4220', timezone: 'Australia/Brisbane', basics_from: null }],
         vp_billing_credits: [], vp_help_tickets: [], vp_admin_audit: [] };
  STRIPE = []; IDEM = {}; MODE = {}; TICKETS = [];
  OWNER = { account: { id: 'acct_1', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1',
                       contact_name: 'Jo', contact_email: 'jo@royal.test' },
            owner: true, perms: null, adminActor: null, authUserId: 'user_1' };
}
function rest(url, opts) {
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(url), t = m[1], method = (opts && opts.method) || 'GET';
  var q = {}; (m[2] || '').split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
  if (MODE['db:' + t + ':' + method]) return resp(503, 'down');
  /* Migration 271 not run: any request naming basics_from is refused, as PostgREST refuses an unknown column. */
  if (MODE.noColumn && t === 'vp_venues' && (/basics_from/.test(m[2] || '') || /basics_from/.test(String((opts && opts.body) || ''))))
    return resp(400, { code: '42703', message: 'column vp_venues.basics_from does not exist' });
  var rows = (DB[t] || (DB[t] = [])).filter(function (r) {
    for (var k in q) { if (['select', 'limit', 'order', 'offset'].indexOf(k) !== -1) continue;
      if (q[k] === 'not.is.null') { if (r[k] == null) return false; continue; }
      var e = /^eq\.(.*)$/.exec(q[k]); if (e && String(r[k]) !== e[1]) return false; }
    return true; });
  if (method === 'GET') return resp(200, clone(rows));
  if (method === 'PATCH') { var b = JSON.parse(opts.body); rows.forEach(function (r) { for (var k in b) r[k] = b[k]; });
    return /representation/.test(String((opts.headers || {}).Prefer || '')) ? resp(200, clone(rows)) : resp(204, ''); }
  if (method === 'POST') { var nb = JSON.parse(opts.body); (Array.isArray(nb) ? nb : [nb]).forEach(function (r) { DB[t].push(r); }); return resp(201, []); }
  return resp(200, []);
}
function resp(status, body) { return { ok: status >= 200 && status < 300, status: status,
  json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }; }
fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  var method = opts.method || 'GET';
  if (url.indexOf('api.stripe.com') !== -1) {
    var path = url.replace('https://api.stripe.com/v1/', '');
    var idem = opts.headers && opts.headers['Idempotency-Key'];
    STRIPE.push({ method: method, path: path, body: String(opts.body || ''), idem: idem || null });
    if (MODE.stripeDown) return Promise.resolve(resp(500, { error: { message: 'down' } }));
    if (method === 'GET' && /^subscriptions\/sub_1/.test(path)) return Promise.resolve(resp(200, clone(SUB)));
    if (method === 'GET' && path.indexOf('prices/') === 0) return Promise.resolve(resp(200, clone(PRICE)));
    if (method === 'POST' && path === 'subscriptions/sub_1') {
      if (idem && IDEM[idem]) return Promise.resolve(resp(200, clone(IDEM[idem])));
      if (MODE.stripeRefuse) return Promise.resolve(resp(402, { error: { message: 'Your card was declined.' } }));
      var p = new URLSearchParams(opts.body);
      var undo = p.get('items[0][price]') === OLD_ID;
      if (undo && MODE.undoRefuse) return Promise.resolve(resp(500, { error: { message: 'down' } }));
      if (MODE.stripeOdd) return Promise.resolve(resp(200, clone(SUB)));   // an answer with the old price on it
      SUB.items.data[0].price = clone(undo ? OLD_PRICE : PRICE); SUB.items.data[0].quantity = +p.get('items[0][quantity]');
      var mf = p.get('metadata[vp_keep_basics_from]');
      if (mf) SUB.metadata.vp_keep_basics_from = mf; else if (mf === '') delete SUB.metadata.vp_keep_basics_from;
      var out = clone(SUB); if (idem) IDEM[idem] = out;
      return Promise.resolve(resp(200, out));
    }
    if (method === 'GET' && path.indexOf('customers/') === 0) return Promise.resolve(resp(200, { id: 'cus_1', balance: 0 }));
    return Promise.resolve(resp(200, {}));
  }
  if (url.indexOf('/rest/v1/') !== -1) return Promise.resolve(rest(url, opts));
  return Promise.resolve(resp(200, {}));
};
if (typeof URLSearchParams === 'undefined') {
  URLSearchParams = function (s) {
    var self = this; this._k = [];
    if (typeof s === 'string') s.split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); self._k.push([decodeURIComponent(kv.slice(0, i).replace(/\+/g, ' ')), decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '))]); });
  };
  URLSearchParams.prototype.set = function (k, v) { this._k = this._k.filter(function (x) { return x[0] !== k; }); this._k.push([k, String(v)]); };
  URLSearchParams.prototype.get = function (k) { var h = this._k.filter(function (x) { return x[0] === k; })[0]; return h ? h[1] : null; };
  URLSearchParams.prototype.toString = function () { return this._k.map(function (x) { return encodeURIComponent(x[0]) + '=' + encodeURIComponent(x[1]); }).join('&'); };
}
vpbRequireOwner = function () {
  var o = clone(OWNER);
  o.venues = DB.vp_venues.filter(function (v) { return v.founding_id === 'acct_1'; }).map(function (v) { var c = clone(v); delete c.basics_from; return c; });
  return Promise.resolve(o);
};
helpInsertTicket = function (env, t) { TICKETS.push(t); DB.vp_help_tickets.push({ id: 't' + TICKETS.length, venue_id: t.venue_id, subject: t.title }); return Promise.resolve({ ticket_no: TICKETS.length }); };
helpAnnounce = function () { return Promise.resolve(); };

function call(fn, body) {
  var req = { method: 'POST', headers: { get: function () { return null; } },
              json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } };
  var out = null;
  fn(req, ENV, function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  for (var i = 0; i < 200 && !out; i++) drainMicrotasks();
  return out;
}
function posts() { return STRIPE.filter(function (c) { return c.method === 'POST'; }); }
function audits(a) { return DB.vp_admin_audit.filter(function (x) { return x.action === a; }); }
function V() { return DB.vp_venues[0]; }
function nothingMoved(r, label) {
  check(label + ': no change sent to Stripe', posts().length === 0 || (MODE.stripeRefuse && SUB.items.data[0].price.id === OLD_ID), STRIPE);
  check(label + ': the subscription keeps its own price', SUB.items.data[0].price.id === OLD_ID, SUB.items.data[0].price.id);
  check(label + ': never cancelled, no start date written', V().cancel_at_period_end === false && V().basics_from === null && SUB.cancel_at_period_end === false, V());
  check(label + ': no keep_plan_started audit', audits('keep_plan_started').length === 0, DB.vp_admin_audit);
}

/* ---------------- Resend, and the order things happen in ---------------- */
/* The Workers runtime has crypto; jsc does not. A counter stands in, so each claim's token differs. */
var _rnd = 0;
if (typeof crypto === 'undefined') crypto = { getRandomValues: function (a) { _rnd++; for (var i = 0; i < a.length; i++) a[i] = (_rnd * 37 + i) & 255; return a; } };
/* and a stand-in SHA-256: deterministic, 32 bytes, different for different input (not the real digest; only stable and short matter here) */
if (!crypto.subtle) crypto.subtle = { digest: function (alg, bytes) {
  var b = new Uint8Array(bytes.buffer ? bytes.buffer : bytes), out = new Uint8Array(32), h = 2166136261;
  for (var j = 0; j < 32; j++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + j; h = Math.imul(h, 16777619) >>> 0; } out[j] = h & 255; }
  return Promise.resolve(out.buffer); } };
if (typeof TextEncoder === 'undefined') TextEncoder = function () {};
if (!TextEncoder.prototype.encode) TextEncoder.prototype.encode = function (str) { str = unescape(encodeURIComponent(String(str))); var u = new Uint8Array(str.length); for (var i = 0; i < str.length; i++) u[i] = str.charCodeAt(i); return u; };
/* staff logins (vp_venue_staff + auth): an owner, and a host whose host plan is paid (d30) */
var AUTH = { u_owner: 'owner@royal.test', u_host: 'host@quizhost.test', u_mgr: 'mgr@royal.test' };
vpaAuthGetUser = function (env, id) { return Promise.resolve(AUTH[id] ? { id: id, email: AUTH[id] } : null); };
vphHostPaying = function () { return Promise.resolve(true); };
var MAIL = [], ORDER = [];
var _fetch = fetch;
fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  var method = opts.method || 'GET';
  if (url.indexOf('api.resend.com') !== -1) {
    var m = JSON.parse(opts.body);
    MAIL.push({ to: m.to[0], subject: m.subject, html: m.html, text: m.text, idem: (opts.headers || {})['Idempotency-Key'] || null });
    ORDER.push('mail');
    if (MODE.resendDown) return Promise.resolve(resp(500, { message: 'down' }));
    return Promise.resolve(resp(200, { id: 'em_' + MAIL.length }));
  }
  if (url.indexOf('api.stripe.com') !== -1 && method === 'POST') ORDER.push('stripe:' + (new URLSearchParams(String(opts.body || '')).get('items[0][price]') || ''));
  if (/\/rest\/v1\/vp_venues/.test(url) && method === 'PATCH' && /basics_from/.test(String(opts.body || ''))) ORDER.push('basics_from');
  return _fetch(url, opts);
};
function mailWorld(opt) { world(opt); ENV.RESEND_API_KEY = 're_test'; MAIL = []; ORDER = []; }
function textOf(h) { return String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' '); }

var DEAN_T6 = 'Change your mind within 90 days and you keep your current plan and price, except Keep the basics.';
var OLD_T6 = 'Change your mind within 90 days and you keep your current plan and price.';
var DEAN_T7 = 'You’re on Keep the basics: $10 a month from 15 January 2031. Trivia, musical bingo and bingo switch off after your last night. Raffles, members draws and your TV slides carry on.';
var SUBJ_T7 = 'Your venueplay plan is now Keep the basics';

/* ---------------- t6. the 90-day line ---------------- */
print('t6. the 90-day line on the cancel screen');
world({ on: false });
var s0 = call(vpbCancelScreen, { venue_id: 'v1' });
check('t6 switch off: no back_line in the answer (the page keeps its old line)', s0.status === 200 && !('back_line' in s0.body), s0.body);
world();
var s1 = call(vpbCancelScreen, { venue_id: 'v1' });
check('t6 switch on, a venue the screen offers Keep the basics to: Dean\'s sentence, word for word', s1.status === 200 && s1.body.back_line === DEAN_T6, s1.body);
check('t6 switch on: the keep button is still offered beside it', s1.body.keep_plan && s1.body.keep_plan.mode === 'plan', s1.body.keep_plan);
world(); DB.vp_venues[0].name = 'Doutta Galla Bowls Club';
var s2 = call(vpbCancelScreen, { venue_id: 'v1' });
check('t6 switch on, a venue offered it by request (Doutta Galla): the same sentence', s2.body.back_line === DEAN_T6 && s2.body.keep_plan && s2.body.keep_plan.mode === 'request', s2.body);
world(); SUB.items.data[0].price = clone(PRICE);
var s3 = call(vpbCancelScreen, { venue_id: 'v1' });
check('t6 switch on, a venue already ON Keep the basics (no keep button): the same sentence', s3.body.keep_plan === null && s3.body.back_line === DEAN_T6, s3.body);

/* the page: the old line is written first, and the Worker's words replace it when it sends some */
var PAGE = readFile('venueplay/app/billing.html');
check('t6 page: the old line is still the line written first (a failed cancel screen read keeps it)',
      PAGE.indexOf("(v.trial ? '' : '<p class=\"cxback\">" + OLD_T6 + "</p>')") !== -1, null);
check('t6 page: the page carries no copy of the new sentence (the Worker\'s words only)', PAGE.indexOf('except Keep the basics') === -1, null);
var pa = PAGE.indexOf('api("/account/cancel-screen", { venue_id:v.id }).then(function(sc){'), pb2 = PAGE.indexOf('mainBtn.addEventListener("click"', pa);
var SCR = PAGE.slice(pa, pb2).replace(/\}\);\s*$/, '');
function runScreen(sc, trial) {
  var els = {};
  function el(sel) { return els[sel] || (els[sel] = { textContent: sel === '.cxback' ? OLD_T6 : '', innerHTML: '', hidden: true }); }
  var w = { querySelector: function (sel) { return (trial && sel === '.cxback') ? null : el(sel); } };
  var doc = { getElementById: function () { return {}; } };
  var api = function () { return { then: function (f) { f(sc); } }; };
  try {
    new Function('api', 'v', 'w', 'esc', 'document', 'cxPaintActs', 'SCREEN', SCR + '});')(api, { id: 'v1', name: 'The Royal' }, w, function (x) { return x; }, doc, function () {}, null);
  } catch (e) { return { err: String(e) }; }
  return { back: trial ? null : el('.cxback').textContent };
}
var r1 = runScreen({ ok: true, lines: [], back_line: DEAN_T6 });
check('t6 page: with back_line, the line on screen becomes the Worker\'s sentence', r1.back === DEAN_T6, r1);
var r2 = runScreen({ ok: true, lines: [] });
check('t6 page: without back_line (switch off), the old line stays', r2.back === OLD_T6, r2);
var r3 = runScreen({ ok: true, lines: [], back_line: DEAN_T6 }, true);
check('t6 page: a free month (no line at all) does not break on back_line', !r3.err, r3);

/* ---------------- t7. the confirmation email ---------------- */
print('t7. the confirmation email');
mailWorld();
var k1 = call(vpbKeepPlan, { venue_id: 'v1', reason: 'expensive' });
check('t7 the switch went through', k1.status === 200 && k1.body.ok && k1.body.mode === 'plan' && SUB.items.data[0].price.id === KEEP_ID && V().basics_from === FROM_ISO, k1);
check('t7 exactly one email, to the account contact', MAIL.length === 1 && MAIL[0].to === 'jo@royal.test', MAIL);
var m1 = MAIL[0] || {};
check('t7 subject: lowercase venueplay, no dashes', m1.subject === SUBJ_T7 && !/[–—]| - /.test(m1.subject), m1.subject);
check('t7 body: Dean\'s words, with the date the $10 starts', textOf(m1.html).indexOf(DEAN_T7) !== -1, textOf(m1.html).slice(0, 900));
check('t7 body: the support landline and the standard foot (the plan email foot with the ABN line)',
      /07 5228 3667/.test(m1.html) && /data-vp-foot="block"/.test(m1.html) && /ABN 35 679 383 049/.test(m1.html), textOf(m1.html).slice(-400));
check('t7 body: signed off', /data-vp-signoff="1"/.test(m1.html), null);
check('t7 body: no em or en dashes anywhere a person reads', !/[–—]/.test(textOf(m1.html)) && !/&mdash;|&ndash;/.test(m1.html), null);
check('t7 the email has a Resend Idempotency-Key for this switch (venue, start, a short hash of the address: never the address itself)', /^vp-keep-basics-email:v1:\d+:[0-9a-f]{16}$/.test(String(m1.idem)), m1.idem);
check('t7 sent only AFTER the plan moved and the games stop date was written',
      ORDER.indexOf('mail') > ORDER.indexOf('stripe:' + KEEP_ID) && ORDER.indexOf('mail') > ORDER.indexOf('basics_from') && ORDER.indexOf('stripe:' + KEEP_ID) !== -1, ORDER);
check('t7 an audit row says it was emailed', audits('keep_plan_emailed').length === 1 && audits('keep_plan_emailed')[0].target === 'venue:v1', DB.vp_admin_audit);
MAIL = [];
var k2 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 a second tap ("already"): no second email', k2.body.already === true && MAIL.length === 0, MAIL);

mailWorld();
var realCheck2 = vpbKeepBasicsCheck, firstCk2 = null;
vpbKeepBasicsCheck = function (env, o, venue) { return realCheck2(env, o, venue).then(function (c) { if (!firstCk2) firstCk2 = c; return firstCk2; }); };
var ra = call(vpbKeepPlan, { venue_id: 'v1' }), rb = call(vpbKeepPlan, { venue_id: 'v1' });
vpbKeepBasicsCheck = realCheck2;
check('t7 two racing tabs both switch: ONE email (the claim row)', ra.body.ok && rb.body.ok && MAIL.length === 1, MAIL.map(function (x) { return x.to; }));

/* never when the switch did not happen */
mailWorld({ on: false });
call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 switch off: no email', MAIL.length === 0, MAIL);
mailWorld(); MODE.stripeRefuse = true;
var f1 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 Stripe refuses the change: no email', f1.status === 502 && MAIL.length === 0, MAIL);
mailWorld(); MODE.stripeOdd = true;
call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 Stripe answers without the new price: no email', MAIL.length === 0, MAIL);
mailWorld(); DB.vp_venues[0].name = 'Doutta Galla Bowls Club';
var f3 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 a request to HQ (not switched by itself): no email', f3.body.mode === 'request' && MAIL.length === 0, MAIL);
mailWorld(); MODE['db:vp_venues:PATCH'] = true;
var f4 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 the games stop date could not be written, the price put back: no email', f4.status === 502 && SUB.items.data[0].price.id === OLD_ID && MAIL.length === 0, [f4, MAIL]);

/* a Resend failure never undoes the switch, and is retried, then surfaced */
mailWorld(); MODE.resendDown = true;
var k3 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 Resend down: the switch still stands (200, $10 price, games stop date written)', k3.status === 200 && k3.body.ok && k3.body.mode === 'plan'
      && SUB.items.data[0].price.id === KEEP_ID && V().basics_from === FROM_ISO, k3);
check('t7 Resend down: tried twice, under ONE key (a retry can never send two)', MAIL.length === 2 && MAIL[0].idem && MAIL[0].idem === MAIL[1].idem, MAIL.map(function (x) { return x.idem; }));
check('t7 Resend down: an audit row says NOT emailed', audits('keep_plan_NOT_emailed').length === 1 && audits('keep_plan_emailed').length === 0, DB.vp_admin_audit);
check('t7 Resend down: HQ gets an urgent note to tell them by hand', TICKETS.some(function (t) { return t.priority === 'urgent' && /confirmation email NOT sent/.test(t.title) && t.venue_id === 'v1'; }), TICKETS);
check('t7 (review N4) the HQ note names the day on the venue\'s own calendar: 16 January (3am Thursday Brisbane), not the UTC day', TICKETS.some(function (t) { return /^Keep the basics: confirmation email NOT sent 2031-01-16 \[v1\]$/.test(t.title); }), TICKETS.map(function (t) { return t.title; }));
mailWorld(); MODE['db:vp_admin_audit:POST'] = true;
var k4 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 the claim row cannot be written: the switch stands, no email, HQ told', k4.status === 200 && k4.body.ok && MAIL.length === 0
      && TICKETS.some(function (t) { return t.priority === 'urgent' && /confirmation email NOT sent/.test(t.title); }), [k4, MAIL, TICKETS]);
mailWorld(); OWNER.account.contact_email = '';
var k5 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 no address on file: the switch stands, HQ told', k5.status === 200 && k5.body.ok && MAIL.length === 0
      && TICKETS.some(function (t) { return /confirmation email NOT sent/.test(t.title) && /no email address on file/.test(t.message); })
      && audits('keep_plan_NOT_emailed').length === 1 && audits('keep_plan_NOT_emailed')[0].detail.why === 'no email address on file', [k5, TICKETS]);
var REAL_SEND = vpaSendEmail;
mailWorld(); MODE.resendDown = true; vpaSendEmail = function () { throw new Error('boom'); };
var k6 = call(vpbKeepPlan, { venue_id: 'v1' });
check('t7 the mail code throwing never reaches the owner: 200, the switch stands', k6.status === 200 && k6.body.ok && SUB.items.data[0].price.id === KEEP_ID, k6);
vpaSendEmail = REAL_SEND;

/* ---------------- review S1: the venue's own contacts only, never a host ---------------- */
print('review S1: never a host');
mailWorld();
DB.vp_venue_staff = [{ venue_id: 'v1', auth_user_id: 'u_owner', role: 'owner' }, { venue_id: 'v1', auth_user_id: 'u_host', role: 'host' }, { venue_id: 'v1', auth_user_id: 'u_mgr', role: 'manager' }];
call(vpbKeepPlan, { venue_id: 'v1' });
var tos = MAIL.map(function (x) { return x.to; }).sort();
check('S1 a pub with a PAYING host: the host is not emailed', tos.indexOf('host@quizhost.test') === -1, tos);
check('S1 a pub with a paying host: the account contact, the owner and the manager are, once each', JSON.stringify(tos) === JSON.stringify(['jo@royal.test', 'mgr@royal.test', 'owner@royal.test']), tos);
mailWorld();
DB.vp_venue_staff = [{ venue_id: 'v1', auth_user_id: 'u_owner', role: 'owner' }];
call(vpbKeepPlan, { venue_id: 'v1' });
tos = MAIL.map(function (x) { return x.to; }).sort();
check('S1 a pub with no host: the account contact and the owner', JSON.stringify(tos) === JSON.stringify(['jo@royal.test', 'owner@royal.test']), tos);

/* ---------------- review N1: the key stays under Resend's 256 for any address ---------------- */
print('review N1: a long address');
var LONG = new Array(236).join('a') + '@royal-hotel.test';   // 252 characters
mailWorld(); MODE.resendDown = true; OWNER.account.contact_email = LONG;
call(vpbKeepPlan, { venue_id: 'v1' });
check('N1 a ' + LONG.length + '-character address: tried twice, the key at most 256 characters and the same on the retry',
      MAIL.length === 2 && MAIL[0].to === LONG && String(MAIL[0].idem).length <= 256 && MAIL[0].idem === MAIL[1].idem && !!MAIL[0].idem, MAIL.map(function (x) { return [x.to.length, String(x.idem).length]; }));
mailWorld(); OWNER.account.contact_email = 'other@royal.test';
call(vpbKeepPlan, { venue_id: 'v1' });
check('N1 a different address gets a different key', MAIL.length === 1 && MAIL[0].idem && /^vp-keep-basics-email:v1:\d+:[0-9a-f]{16}$/.test(MAIL[0].idem) && MAIL[0].idem !== m1.idem, [MAIL[0] && MAIL[0].idem, m1.idem]);

if (fails) { print('\n' + (ran - fails) + ' of ' + ran + ' checks passed'); throw new Error(fails + ' keep-the-basics t6/t7 check(s) failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
