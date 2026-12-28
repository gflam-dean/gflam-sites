/* THE HOST PAYS BY CARD, LIKE A VENUE (Dean, 11 Dec 2026: "host pays a bill by credit card, it's the same as a normal
   account"; migration 263; builds/host-card-billing-11dec.md), RUN AND NOT WORD-SEARCHED.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, its REAL Stripe webhook handler
   (vpaHandleStripeEvent) and its REAL card sweep (vphCardChargeSweep, and the scheduled() trigger that calls it), against
   a fake Stripe that keeps customers, card pages, setups, invoices, lines and payments, honours Idempotency-Key the way
   Stripe does, and can decline a card:

     A. OFF (VPH_HOST_CARD unset, or VPH_HOST_PLAN off): the card route is the unknown-route 404, /host-plan/me and HQ's
        list carry no card key, the sweep reads and charges nothing, HQ's bill-status reads nothing more, and a venue's
        own Stripe events run the venue handlers exactly as before
     B. THE CARD: only the signed-in host opens their own card page (Terms first, an email for receipts), one Stripe
        customer per host, Checkout in setup mode; the webhook saves the card only for the login, host and customer that
        opened it; 'cards' saves cards and charges nothing
     C. THE CHARGE ('charge'): on and after the bill day, 9am to 5pm Brisbane, the bill is the preview's own total (teams x
        rate per venue plus the busy-night lines), written as a card bill first, charged once (a second tick, a second
        sweep or HQ's own Record a bill never charges it again), never without a card the host added, never a paused,
        ended, setting-up or switched-off host, never a bill with a count warning, a resumed charge never makes a second
        invoice or line, the waiting decrease applied once; the receipt (the venue's own) and the bill paid
     D. A FAILED CARD: the venue rules (told every time, paused at a monthly venue's count of tries, a new card tries the
        bill again at once, paid starts the host again, HQ's own pause is never undone by a payment, HQ cannot mark or
        void a card bill by hand)
     E. THE PAGES: the host page shows the card only when the Worker sends card_billing; HQ's line likewise

   Run from the repo root:  jsc venueplay-backend/worker/host-card-billing.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

/* Terms 12.4's first card bill day (VPH_CARD_FIRST_DAY, 2027-02-01) moved back for this suite only: its card bills are for January 2027, written
   before that guard. The guard itself: tools/test-terms-124-card-23dec.js. */
var RIG_CARD_FIRST_DAY = '2026-01-01';
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var PAGE = readFile('venueplay/app/host-plan.html');
var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'];
var CARD_COLS = ['stripe_customer_id', 'card_pm_id', 'card_brand', 'card_last4', 'card_exp', 'card_added_at', 'card_added_by', 'nonpayment_paused_at', 'stripe_invoice_id', 'card_attempts', 'card_failed_at'];

/* ---------------- THE FAKE STRIPE ---------------- */
var ST, n = 0;
function stripeReset() { ST = { customers: {}, sessions: {}, setups: {}, invoices: {}, idem: {}, calls: [], DECLINE: null, FAIL: {} }; }
function sid(p) { n++; return p + '_' + ('0000' + n).slice(-5) + 'X'; }
function form(body) {
  var o = {}; String(body || '').split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
  return o;
}
function mdOf(f) { var m = {}; for (var k in f) { var x = /^metadata\[([a-z_]+)\]$/.exec(k); if (x) m[x[1]] = f[k]; } return m; }
function CL(x) { return JSON.parse(JSON.stringify(x)); }
function stripe(url, opts) {
  var method = String((opts && opts.method) || 'GET').toUpperCase(), path = url.replace('https://api.stripe.com/v1/', ''), f = form(opts && opts.body);
  var key = ((opts && opts.headers) || {})['Idempotency-Key'];
  ST.calls.push({ method: method, path: path, form: f, key: key || null });
  if (key && ST.idem[key]) return RS(ST.idem[key].status, CL(ST.idem[key].body));
  var out = (function () {
    var p = path.split('?')[0], seg = p.split('/');
    for (var fk in ST.FAIL) if (ST.FAIL[fk] > 0 && new RegExp(fk).test(method + ' ' + p)) { ST.FAIL[fk]--; return [500, { error: { message: 'stripe blip' } }]; }
    if (method === 'POST' && p === 'customers') { var c = { id: sid('cus'), email: f.email, name: f.name, metadata: mdOf(f), invoice_settings: {} }; ST.customers[c.id] = c; return [200, c]; }
    if (method === 'POST' && seg[0] === 'customers' && seg.length === 2) { var cu = ST.customers[seg[1]]; if (!cu) return [404, { error: { message: 'no customer' } }]; if (f['invoice_settings[default_payment_method]']) cu.invoice_settings.default_payment_method = f['invoice_settings[default_payment_method]']; if (f.email) cu.email = f.email; return [200, cu]; }
    if (method === 'POST' && p === 'checkout/sessions') { var s = { id: sid('cs'), url: 'https://checkout.stripe.test/' + n, mode: f.mode, customer: f.customer, currency: f.currency, metadata: mdOf(f), form: f }; ST.sessions[s.id] = s; return [200, s]; }
    if (method === 'GET' && seg[0] === 'setup_intents') { var si = ST.setups[seg[1]]; return si ? [200, CL(si)] : [404, { error: { message: 'no setup' } }]; }
    if (method === 'GET' && p === 'invoices') { var cus = /customer=([^&]+)/.exec(path), stq = /[?&]status=([a-z]+)/.exec(path);   /* status= is honoured, as Stripe does (28 Dec 2026, C-M2) */
      return [200, { data: Object.keys(ST.invoices).map(function (k) { return ST.invoices[k]; }).filter(function (i) { return (!cus || i.customer === decodeURIComponent(cus[1])) && (!stq || i.status === stq[1]); }).map(CL) }]; }   // CL, not the rig's J: J wrapped each invoice, so nothing was ever found by its bill
    if (method === 'POST' && p === 'invoices') { var inv = { id: sid('in'), status: 'draft', customer: f.customer, currency: f.currency, description: f.description, collection_method: f.collection_method, auto_advance: f.auto_advance, pending: f.pending_invoice_items_behavior, metadata: mdOf(f), total: 0, lines: [], attempt_count: 0 }; ST.invoices[inv.id] = inv; return [200, CL(inv)]; }
    if (seg[0] === 'invoices' && seg[1]) {
      var iv = ST.invoices[seg[1]]; if (!iv) return [404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such invoice: ' + seg[1] } }];
      if (method === 'GET' && seg.length === 2) return [200, CL(Object.assign({}, iv, { lines: { data: iv.lines } }))];
      if (method === 'GET' && seg[2] === 'lines') return [200, { data: CL(iv.lines) }];
      if (method === 'POST' && seg[2] === 'finalize') { if (iv.status !== 'draft') return [400, { error: { message: 'not a draft' } }]; iv.status = 'open'; iv.auto_advance = f.auto_advance; iv.amount_due = iv.total; iv.customer_email = (ST.customers[iv.customer] || {}).email; iv.hosted_invoice_url = 'https://invoice.stripe.test/' + iv.id; iv.number = 'HOST-' + iv.id.slice(-6); return [200, CL(iv)]; }
      if (method === 'DELETE' && seg.length === 2) { if (iv.status !== 'draft') return [400, { error: { message: 'only a draft can be deleted' } }]; delete ST.invoices[iv.id]; return [200, { id: iv.id, deleted: true }]; }
      if (method === 'POST' && seg[2] === 'void') { if (iv.status !== 'open' && iv.status !== 'uncollectible') return [400, { error: { message: 'cannot void ' + iv.status } }]; iv.status = 'void'; return [200, CL(iv)]; }
      if (method === 'POST' && seg[2] === 'pay') {
        if (iv.status !== 'open') return [400, { error: { message: 'invoice is ' + iv.status } }];
        iv.attempt_count++; iv.paid_with = f.payment_method || (ST.customers[iv.customer] || {}).invoice_settings.default_payment_method || null;
        if (!iv.paid_with) return [402, { error: { code: 'invoice_payment_intent_requires_action', message: 'no payment method' } }];
        if (ST.DECLINE && iv.paid_with !== ST.GOOD_PM) return [402, { error: { code: 'card_declined', decline_code: ST.DECLINE, message: 'Your card was declined.' } }];
        iv.status = 'paid'; iv.amount_paid = iv.total; iv.status_transitions = { paid_at: Math.floor(Date.now() / 1000) }; return [200, CL(iv)];
      }
    }
    if (method === 'GET' && seg[0] === 'payment_intents') return [200, { id: seg[1], last_payment_error: ST.DECLINE ? { code: 'card_declined', decline_code: ST.DECLINE, message: 'Your card was declined.' } : null }];
    if (method === 'POST' && p === 'invoiceitems') { var tv = ST.invoices[f.invoice]; if (!tv || tv.status !== 'draft') return [400, { error: { message: 'no draft' } }];
      var line = { id: sid('ii'), amount: +f.amount, currency: f.currency, description: f.description, metadata: mdOf(f) }; tv.lines.push(line); tv.total += line.amount; return [200, line]; }
    return [200, {}];
  })();
  if (key) ST.idem[key] = { status: out[0], body: out[1] };
  return RS(out[0], CL(out[1]));
}
/* A host finishing Stripe's card page: the setup succeeds with this card. */
function completeSession(s, card, over) {
  var si = { id: sid('seti'), status: 'succeeded', payment_method: { id: sid('pm'), card: card || { brand: 'visa', last4: '4242', exp_month: 4, exp_year: 2029 } } };
  ST.setups[si.id] = si;
  var obj = Object.assign({ id: s.id, object: 'checkout.session', mode: 'setup', customer: s.customer, setup_intent: si.id, metadata: CL(s.metadata) }, over || {});
  return { event: { id: sid('evt'), type: 'checkout.session.completed', data: { object: obj } }, pm: si.payment_method.id };
}

/* ---------------- THE DATABASE'S OWN RULES the rig does not model (as host-manual-billing.test.js) ---------------- */
var LOG = [], DOWN = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body ? String(opts.body) : '' });
  if (u.indexOf('api.stripe.com') >= 0) return stripe(u, opts);
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t === 'vp_host_events' && method === 'POST') { var oe = JSON.parse(opts.body); if (!oe.at) { var nowIso = new Date().toISOString(); oe.at = nowIso; } opts = Object.assign({}, opts, { body: JSON.stringify(oe) }); }
  if (t === 'vp_host_bills' && method === 'POST') {
    var o = JSON.parse(opts.body);
    if (tbl(t).some(function (r) { return r.host_id === o.host_id && r.period_start === o.period_start && r.status !== 'void'; })) return RS(409, { code: '23505', message: 'duplicate key' });
    o.status = o.status || 'recorded'; if (o.card_attempts == null) o.card_attempts = 0; if (o.stripe_invoice_id === undefined) o.stripe_invoice_id = null;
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

function U(k) { return '36000000-0000-4000-8000-' + ('000000000000' + k).slice(-12); }
var ADMIN = U(1), ACCTS = U(2), HOSTA = U(10), HOSTB = U(11), HOSTC = U(12), HOSTD = U(13), VENUELOGIN = U(14);
var V1 = U(101), V2 = U(102), V3 = U(103), V4 = U(104), VPAY = U(105);
var HA = U(201), HB = U(202), HC = U(203), HD = U(204);
function at(iso) { var t = Date.parse(iso); Date.now = function () { return t; }; }
/* 10:30am Brisbane on Fri 1 Jan 2027: Quiz Co A's bill day (its plan started on 1 Oct 2026, so its bill day is the 1st and
   its free month is long over; 13 Dec 2026: no fixed 20th any more). January 2027 is the month it is charged for. */
var BILLDAY = '2027-01-01T00:30:00Z';
/* When each host's plan started (HQ's "billing on", the trail row vphPlanStart reads): A and C on 1 Oct, B on 25 Oct. */
var STARTS = [[HA, '2026-09-30T14:30:00Z'], [HB, '2026-10-24T14:30:00Z'], [HC, '2026-09-30T14:30:00Z']];
function world(mode) {
  at('2026-12-10T00:30:00Z');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {}; stripeReset();
  ENV.VPH_HOST_PLAN = '1';
  if (mode) ENV.VPH_HOST_CARD = mode; else delete ENV.VPH_HOST_CARD;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: HOSTC, phone: '61491570003' }, { id: HOSTD, phone: '61491570004' }, { id: VENUELOGIN, phone: '61491570005' }];
  DB.venueplay_founding = [{ id: 'f-1', contact_email: 'pay@pub.example', plan: 'monthly', status: 'card_on_file', stripe_customer_id: 'cus_VENUE1', stripe_subscription_id: 'sub_1' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, host_account_id: HA, status: 'active', slug: 'one' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, host_account_id: HA, status: 'active', slug: 'two' },
    { id: V3, name: 'Bee Arms', founding_id: null, group_id: null, host_account_id: HB, status: 'active', slug: 'three' },
    { id: V4, name: 'Cee Inn', founding_id: null, group_id: null, host_account_id: HC, status: 'active', slug: 'four' },
    { id: VPAY, name: 'Paying Pub', founding_id: 'f-1', group_id: null, status: 'active', slug: 'pay' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: VPAY, auth_user_id: VENUELOGIN, role: 'owner', is_account_owner: true }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', email: 'ann@quiz.example', mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bob', email: null, mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: 25, src: 'hosts', created_at: '2026-11-02T00:00:00Z' },
    { id: HC, auth_user_id: HOSTC, trading_name: 'Quiz Co C', contact_name: 'Cat', email: 'cat@quiz.example', mobile: null, status: 'paused', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-03T00:00:00Z' },
    { id: HD, auth_user_id: HOSTD, trading_name: 'Quiz Co D', contact_name: 'Dee', email: 'dee@quiz.example', mobile: null, status: 'pending', plan_on: false, billing_mode: 'manual', bill_day: null, src: 'hosts', created_at: '2026-11-04T00:00:00Z' }];
  DB.vp_host_accounts.forEach(function (h) { CARD_COLS.slice(0, 8).forEach(function (c) { h[c] = null; }); });
  DB.vp_host_venues = [
    { id: U(301), host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: U(302), host_id: HA, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: 6, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: U(303), host_id: HB, venue_id: V3, games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' },
    { id: U(304), host_id: HC, venue_id: V4, games: ['trivia'], nights: [], team_count: 5, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
  DB.vp_host_events = [
    // the Terms on record for A, C and D (their host page); B has none yet
    { id: U(401), host_id: HA, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-05T00:00:00Z' }, at: '2026-11-05T00:00:00Z' },
    { id: U(402), host_id: HC, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-05T00:00:00Z' }, at: '2026-11-05T00:00:00Z' },
    { id: U(403), host_id: HD, action: 'host_terms_accepted', detail: { accepted_at: '2026-11-05T00:00:00Z' }, at: '2026-11-05T00:00:00Z' }];
  STARTS.forEach(function (x, i) { DB.vp_host_events.push({ id: U(420 + i), host_id: x[0], action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: x[1] }); });
}

/* THE HQ ALERT LOCK (17 Dec 2026 v3, vphTellHqOnce): the durable counter (vp_help_hit, migration 108) for 'hqtell:' keys only,
   counted in its window as migration 108 counts them; LOCK_DOWN = the counter will not answer. Reset with every world. */
var LOCKS = {}, LOCK_DOWN = false;
(function () { var f0 = globalThis.fetch; globalThis.fetch = function (u, o) {
  if (String(u).indexOf('/rest/v1/rpc/vp_help_hit') >= 0) { var hb = JSON.parse(o.body); if (/^hqtell:/.test(hb.p_key)) {
    if (LOCK_DOWN) return RS(503, {}); var lk = LOCKS[hb.p_key]; if (!lk || Date.now() >= lk.until) lk = LOCKS[hb.p_key] = { n: 0, until: Date.now() + hb.p_window_secs * 1000 };
    lk.n++; return RS(200, lk.n <= hb.p_limit); } }
  return f0(u, o); }; })();
var _worldBase = world; world = function (m) { LOCKS = {}; LOCK_DOWN = false; return _worldBase(m); };
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function ev(action, hostId) { return DB.vp_host_events.filter(function (e) { return e.action === action && (!hostId || e.host_id === hostId); }); }
function host(id) { return DB.vp_host_accounts.filter(function (h) { return h.id === id; })[0]; }
function bills(id) { return DB.vp_host_bills.filter(function (b) { return !id || b.host_id === id; }); }
function scalls(re) { return ST.calls.filter(function (c) { return re.test(c.method + ' ' + c.path); }); }
function invs() { return Object.keys(ST.invoices).map(function (k) { return ST.invoices[k]; }); }
function anyCardCol(entries) { return entries.some(function (l) { return CARD_COLS.some(function (c) { return l.url.indexOf(c) >= 0 || (l.body || '').indexOf('"' + c + '"') >= 0; }); }); }
async function hook(event) { await vpaHandleStripeEvent(ENV, event); }
/* A host adds a card end to end: the card page, then Stripe's completed event. -> the card's pm id */
async function addCard(login, card, noStart) {
  var r = await call('/host-plan/card-link', {}, login);
  var s = ST.sessions[Object.keys(ST.sessions).filter(function (k) { return ST.sessions[k].url === r.body.card_url; })[0]];
  var done = completeSession(s, card);
  await hook(done.event);
  // HQ's yes that no hand bill went out for the month billed next (vphCardStart), as HQ > Hosts sends it.
  var hid = DB.vp_host_accounts.filter(function (h) { return h.auth_user_id === login; })[0].id;
  if (!noStart && vphCardMode(ENV)) await call('/admin/host-plan/card-start', { host_id: hid, period_start: (await vphNextBillFor(ENV, hid, Date.now())).ps }, ADMIN);
  return { link: r, session: s, pm: done.pm };
}
function asEvent(inv) { var o = CL(ST.invoices[inv.id] || inv); o.lines = { data: Array.isArray(o.lines) ? o.lines : [] }; o.payment_intent = 'pi_' + inv.id; return o; }
function invoicePaidEvent(inv) { return { id: sid('evt'), type: 'invoice.paid', data: { object: asEvent(inv) } }; }
function invoiceFailedEvent(inv, tries) { var o = asEvent(inv); o.attempt_count = tries; return { id: sid('evt'), type: 'invoice.payment_failed', data: { object: o } }; }

(async function () {
  /* ======================================================================================================== */
  section('A. OFF: VPH_HOST_CARD unset (or VPH_HOST_PLAN off) is today, byte for byte');
  world(null);
  var unknown = await call('/host-plan/no-such-route', {}, HOSTA);
  LOG = [];
  var off1 = await call('/host-plan/card-link', { email: 'x@y.example' }, HOSTA);
  check('the card route answers exactly the unknown-route 404 (same bytes) and asks nothing of Stripe', off1.status === 404 && off1.raw === unknown.raw && ST.calls.length === 0, off1);
  var me0 = await call('/host-plan/me', {}, HOSTA);
  check('/host-plan/me carries no card key and names no card column', me0.status === 200 && !('card_billing' in me0.body) && !anyCardCol(LOG), Object.keys(me0.body));
  LOG = [];
  var l0 = await call('/admin/host-plan/list', {}, ADMIN);
  check('HQ\'s list carries no card key on the list or any host, and names no card column', l0.status === 200 && !('card_mode' in l0.body) && l0.body.hosts.every(function (h) { return !('card_billing' in h); }) && !anyCardCol(LOG), Object.keys(l0.body));
  at(BILLDAY); LOG = [];
  var sw0 = await vphCardChargeSweep(ENV, Date.now());
  check('the sweep on a bill day reads nothing, writes nothing and charges nothing', sw0 && sw0.off === true && LOG.length === 0 && ST.calls.length === 0, [sw0, LOG.length]);
  ENV.VPH_HOST_CARD = 'charge'; delete ENV.VPH_HOST_PLAN; LOG = [];
  var off2 = await call('/host-plan/card-link', {}, HOSTA), sw1 = await vphCardChargeSweep(ENV, Date.now());
  check('VPH_HOST_CARD set but VPH_HOST_PLAN off: still off (404, nothing read, nothing charged)', off2.status === 404 && sw1.off === true && LOG.length === 0 && ST.calls.length === 0, [off2, sw1]);
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_HOST_CARD = 'yes';
  check('an unknown value of VPH_HOST_CARD is off', vphCardMode(ENV) === '' && (await call('/host-plan/card-link', {}, HOSTA)).status === 404);
  delete ENV.VPH_HOST_CARD;
  // HQ's Record a bill and bill-status: the same answers as before, and bill-status reads nothing more.
  at('2026-12-10T00:30:00Z');
  var pv = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  var rec = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: pv.body.total_cents }, ADMIN);
  check('switched off, HQ still records a hand bill (method manual, no card fields written)', rec.status === 200 && bills(HA).length === 1 && bills(HA)[0].method === 'manual' && !('stripe_invoice_id' in rec.body.bill && rec.body.bill.stripe_invoice_id), rec);
  LOG = [];
  var bs = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'invoiced' }, ADMIN);
  var bsReads = LOG.filter(function (l) { return /vp_host_bills/.test(l.url) && l.method === 'GET'; });
  check('switched off, bill-status moves a hand bill as before: one read of the bill\'s own 235 columns (is it a card bill?), no card column, no Stripe call',
    bs.status === 200 && bsReads.length === 1 && /select=id,method,status&/.test(bsReads[0].url) && !anyCardCol(LOG) && ST.calls.length === 0 && bills(HA)[0].status === 'invoiced', LOG.map(function (l) { return l.method + ' ' + l.url; }));
  // A venue's own Stripe events go where they always went.
  var hits = { pending: 0, credits: 0, receipt: 0, react: 0, failedEmail: 0 };
  var _p = vpbApplyPendingOnInvoice, _c = vpbMarkCreditsApplied, _r = vpaFireInvoiceEmail, _re = vpaReactivateOnPayment, _f = vpaFirePaymentFailedEmail;
  vpbApplyPendingOnInvoice = async function () { hits.pending++; }; vpbMarkCreditsApplied = async function () { hits.credits++; };
  vpaFireInvoiceEmail = async function () { hits.receipt++; }; vpaReactivateOnPayment = async function () { hits.react++; }; vpaFirePaymentFailedEmail = async function () { hits.failedEmail++; };
  LOG = [];
  await hook({ id: 'evt_v1', type: 'invoice.paid', data: { object: { id: 'in_VENUE1', customer: 'cus_VENUE1', amount_paid: 3000, metadata: {} } } });
  check('a venue invoice.paid: the venue\'s four handlers run, and no host table is read', hits.pending === 1 && hits.credits === 1 && hits.receipt === 1 && hits.react === 1 && !LOG.some(function (l) { return /vp_host_/.test(l.url); }), hits);
  vpbApplyPendingOnInvoice = _p; vpbMarkCreditsApplied = _c; vpaFireInvoiceEmail = _r; vpaReactivateOnPayment = _re; vpaFirePaymentFailedEmail = _f;
  check('the sweep rides the hourly trigger, in its own try, after everything else', /try \{ await vphCardChargeSweep\(env, Date\.now\(\)\); \} catch \(e12\)/.test(SRC) && SRC.indexOf('vphCardChargeSweep(env, Date.now())') > SRC.indexOf('await helpOverdueSweep(env, Date.now())'));

  /* ======================================================================================================== */
  section('B. THE CARD: only the host, on Stripe\'s own card page, saved only for the login that opened it');
  world('cards');
  var noAcct = await call('/host-plan/card-link', {}, VENUELOGIN);
  var noOne = await call('/host-plan/card-link', {}, null);
  var hq = await call('/host-plan/card-link', {}, ADMIN);
  check('a venue login, nobody and HQ itself cannot open a host\'s card page (403, 401, 403), no Stripe call', noAcct.status === 403 && noOne.status === 401 && hq.status === 403 && ST.calls.length === 0, [noAcct.status, noOne.status, hq.status]);
  /* A team host of Quiz Co A (migration 262, Release 3), even one the owner lets see the bills, never opens the card page (13 Dec). */
  var TEAMA = U(15);
  DB.auth.push({ id: TEAMA, phone: '61491570006' });
  DB.vp_host_team = [{ id: U(501), host_id: HA, auth_user_id: TEAMA, display_name: 'Tess', mobile: '0491570006', venue_ids: [V1], staff_made: [], can_see_bills: true, can_remove_venues: false, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', created_by: HOSTA }];
  var tm = await call('/host-plan/card-link', {}, TEAMA);
  check('a team host (even one shown the bills) cannot open the card page: 403 team_host in the owner\'s words, no Stripe call', tm.status === 403 && tm.body.code === 'team_host' && /Only the owner of Quiz Co A can add or change the card\./.test(tm.body.error || '') && ST.calls.length === 0, tm);
  DB.vp_host_team = [];
  var tf = await call('/host-plan/card-link', {}, HOSTB);
  check('the Terms come before the card (no record yet): 409 terms_first, no Stripe call', tf.status === 409 && tf.body.code === 'terms_first' && ST.calls.length === 0, tf);
  await call('/host-plan/me', { terms_shown: true }, HOSTB);
  var em = await call('/host-plan/card-link', {}, HOSTB);
  var em2 = await call('/host-plan/card-link', { email: 'not an email' }, HOSTB);
  check('no email on file: the host is asked for one for their receipts (400 email_needed), a bad one refused, no Stripe call', em.status === 400 && em.body.code === 'email_needed' && em2.status === 400 && ST.calls.length === 0 && host(HB).email === null, [em, em2]);
  LOG = []; var ok1 = await call('/host-plan/card-link', { email: 'bob@quiz.example' }, HOSTB);
  var cus = scalls(/^POST customers$/);
  var ses = scalls(/^POST checkout\/sessions$/);
  check('the host\'s email is saved (audited), one Stripe customer is made for them (keyed by the host) and stored', ok1.status === 200 && host(HB).email === 'bob@quiz.example' && ev('host_email_saved', HB).length === 1 &&
    cus.length === 1 && cus[0].key === 'vph-cus:' + HB && cus[0].form.email === 'bob@quiz.example' && cus[0].form['metadata[vp_host_id]'] === HB && /^cus_/.test(host(HB).stripe_customer_id), [ok1, cus, host(HB).stripe_customer_id]);
  var sf = ses[0] && ses[0].form;
  check('the card page is Stripe Checkout in SETUP mode (no charge on it), for that customer, in AUD, card only, naming the host and the login',
    ok1.body.card_url === ST.sessions[Object.keys(ST.sessions)[0]].url && sf.mode === 'setup' && sf.customer === host(HB).stripe_customer_id && sf.currency === 'aud' && sf['payment_method_types[0]'] === 'card' &&
    sf['metadata[vp_host_card]'] === '1' && sf['metadata[vp_host_id]'] === HB && sf['metadata[vp_host_login]'] === HOSTB && /\/app\/host-plan\.html\?card=added$/.test(sf.success_url) && /\/app\/host-plan\.html$/.test(sf.cancel_url), sf);
  var ok2 = await call('/host-plan/card-link', {}, HOSTB);
  check('a second tap opens a fresh card page on the SAME customer (never a second customer)', ok2.status === 200 && scalls(/^POST customers$/).length === 1 && scalls(/^POST checkout\/sessions$/)[1].form.customer === host(HB).stripe_customer_id, ok2);
  // The webhook: refused unless the login, the host and the customer all match.
  var s0 = ST.sessions[Object.keys(ST.sessions)[0]];
  var forged = completeSession(s0, null, { metadata: Object.assign(CL(s0.metadata), { vp_host_login: HOSTA }) });
  await hook(forged.event);
  var wrongCus = completeSession(s0, null, { customer: 'cus_SOMEONEELSE' });
  await hook(wrongCus.event);
  var otherHost = completeSession(s0, null, { metadata: Object.assign(CL(s0.metadata), { vp_host_id: HA, vp_host_login: HOSTA }) });
  await hook(otherHost.event);
  check('a session naming another login, another customer or another host saves no card anywhere, and each is written down',
    host(HB).card_pm_id === null && host(HA).card_pm_id === null && ev('host_card_refused').length === 3 && !scalls(/^POST customers\/cus_/).length, ev('host_card_refused').map(function (e) { return e.detail.why; }));
  var good = completeSession(s0, { brand: 'mastercard', last4: '5454', exp_month: 7, exp_year: 2031 });
  await hook(good.event);
  var hb = host(HB);
  check('the host\'s own session saves the card: brand, last four, expiry, when, and by the host\'s own login', hb.card_pm_id === good.pm && hb.card_brand === 'mastercard' && hb.card_last4 === '5454' && hb.card_exp === '07/31' && hb.card_added_by === HOSTB && !!hb.card_added_at, hb);
  check('...it is made the Stripe customer\'s card for invoices, and the audit has no card number', ST.customers[hb.stripe_customer_id].invoice_settings.default_payment_method === good.pm &&
    ev('host_card_added', HB).length === 1 && ev('host_card_added', HB)[0].detail.last4 === '5454' && ev('host_card_added', HB)[0].actor === HOSTB && JSON.stringify(ev('host_card_added', HB)).indexOf(good.pm) < 0, ev('host_card_added', HB));
  await hook(good.event);
  check('the same event again (Stripe resends) changes nothing more than the time (one card, keyed default)', host(HB).card_pm_id === good.pm && scalls(/^POST customers\/cus_/).filter(function (c) { return c.key === 'vph-default:' + s0.id; }).length === 2 && Object.keys(ST.customers).length === 1);
  var me1 = await call('/host-plan/me', {}, HOSTB);
  check('/host-plan/me now says the card, the bill day (the 25th: its plan started on 25 Oct), and that nothing is charged in \'cards\'',
    me1.status === 200 && me1.body.card_billing && me1.body.card_billing.card.last4 === '5454' && me1.body.card_billing.card.brand === 'mastercard' && me1.body.card_billing.charging === false && me1.body.card_billing.bill_day === 25 && me1.body.card_billing.email_on_file === true, me1.body.card_billing);
  var l1 = await call('/admin/host-plan/list', {}, ADMIN);
  var lb = l1.body.hosts.filter(function (h) { return h.id === HB; })[0], la = l1.body.hosts.filter(function (h) { return h.id === HA; })[0];
  check('HQ\'s list shows the host\'s card (brand, last four, expiry) and none for a host without one', l1.body.card_mode === 'cards' && lb.card_billing.card.last4 === '5454' && la.card_billing.card === null, [lb.card_billing, la.card_billing]);
  var cardA = await addCard(HOSTA);
  at(BILLDAY);
  var swC = await vphCardChargeSweep(ENV, Date.now());
  check('\'cards\' on a bill day: a host with a card is NOT charged (no bill, no invoice)', swC.off === true && bills().length === 0 && !scalls(/invoices/).length, swC);
  var paused = await call('/host-plan/card-link', {}, HOSTC);
  check('a paused host can still change the card (that is how a failed card is fixed)', paused.status === 200 && !!paused.body.card_url, paused);
  check('a closed host cannot (the host routes refuse an ended account)', (function () { host(HD).status = 'ended'; return true; })() && (await call('/host-plan/card-link', {}, HOSTD)).status === 403);
  MIG = RIG_235.vp_host_accounts.slice();
  RIG_235.vp_host_accounts = RIG_235.vp_host_accounts.filter(function (c) { return CARD_COLS.indexOf(c) < 0; });
  var pre = await call('/host-plan/me', {}, HOSTA);
  RIG_235.vp_host_accounts = MIG;
  check('switched on before migration 263 has run: the host page says not switched on yet (503), never a wrong answer', pre.status === 503 && /not switched on yet/.test(pre.body.error), pre);

  /* ======================================================================================================== */
  section('C. THE CHARGE: the month ahead, on its bill day, charged once, with the busy nights and a receipt');
  world('charge');
  var cA = await addCard(HOSTA);
  var cB = await call('/host-plan/card-link', { email: 'bob@quiz.example' }, HOSTB);   // B has no Terms on record: refused, no card
  check('a host without the Terms on record gets no card page and so no card', cB.status === 409 && host(HB).card_pm_id === null && !!cA.pm && host(HA).card_pm_id === cA.pm, cB);
  // A busy night at Shell Tavern One in December: 4 players over at $2.00 (the game Worker's row).
  DB.vp_host_events.push({ id: U(501), host_id: HA, venue_id: V1, action: 'host_busy_night', detail: { night: '2026-12-12', players_over: 4, rate_cents: 200, key: 'k1', venue_name: 'Shell Tavern One' }, at: '2026-12-12T12:00:00Z' });
  at('2026-12-30T23:30:00Z');   // 9:30am Brisbane on Thu 31 Dec: the day before the bill day
  var sDay = await vphCardChargeSweep(ENV, Date.now());
  check('the day before the bill day (31 Dec; A\'s bill day is the 1st, the day its plan started): nothing made, nothing charged', bills().length === 0 && !scalls(/invoices/).length && sDay.checked === 0, sDay);
  at('2026-12-31T22:30:00Z');   // 8:30am Brisbane on the 1st
  var sEarly = await vphCardChargeSweep(ENV, Date.now());
  check('the bill day before 9am Brisbane: nothing (a failed card is told in working hours)', sEarly.outside_hours === true && bills().length === 0, sEarly);
  var preview = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  at(BILLDAY);
  var s1 = await vphCardChargeSweep(ENV, Date.now());
  var bA = bills(HA)[0], invA = invs()[0];
  check('on the bill day: ONE card bill for January 2027, the preview\'s own total (12 x $2.50 + 6 x $2.50 + the $8.00 busy night = $53.00)',
    s1.charged.length === 1 && bills(HA).length === 1 && bA.method === 'card' && bA.period_start === '2027-01-01' && bA.amount_cents === 5300 && preview.body.total_cents === 5300 && bA.created_label === 'automatic (card)', [s1, bA, preview.body.total_cents]);
  var lines = invA && invA.lines;
  check('the Stripe invoice: opened EMPTY (pending items excluded), charge automatically, AUD, the bill\'s id on it, one line per bill line',
    invs().length === 1 && invA.pending === 'exclude' && invA.collection_method === 'charge_automatically' && invA.currency === 'aud' && invA.metadata.vp_host_bill === bA.id && invA.customer === host(HA).stripe_customer_id && lines.length === 3, invA);
  check('...the lines say each venue, its teams and the month, and the busy nights, GST inclusive amounts that add to the bill',
    lines[0].amount === 3000 && /^Shell Tavern One: 12 teams at \$2\.50, January 2027$/.test(lines[0].description) && lines[1].amount === 1500 && /^Shell Hotel Two: 6 teams/.test(lines[1].description) &&
    lines[2].amount === 800 && /^Shell Tavern One: busy nights December 2026, 4 extra players$/.test(lines[2].description) && invA.total === 5300 && lines.every(function (l) { return l.currency === 'aud'; }), lines.map(function (l) { return l.amount + ' ' + l.description; }));
  check('...finalised with Stripe\'s own retries on (auto_advance), paid off session on the host\'s card, and the bill is paid',
    invA.auto_advance === 'true' && invA.status === 'paid' && invA.paid_with === cA.pm && bA.status === 'paid' && !!bA.paid_at && bA.stripe_invoice_id === invA.id && ev('host_card_charged', HA).length === 1 && ev('host_card_charged', HA)[0].detail.paid === true, [invA.status, bA.status]);
  check('every Stripe step that moves money is keyed by the bill', scalls(/^POST invoices$/)[0].key === 'vph-inv:' + bA.id + ':' + Math.floor(Date.now() / 36e5) && scalls(/^POST invoices\/[^/]+\/finalize$/)[0].key === 'vph-fin:' + bA.id + ':' + Math.floor(Date.now() / 36e5) &&
    scalls(/^POST invoices\/[^/]+\/pay$/)[0].key === 'vph-pay:' + bA.id && scalls(/^POST invoiceitems$/).every(function (c, i) { return c.key === 'vph-item:' + bA.id + ':' + i + ':' + Math.floor(Date.now() / 36e5); }));
  check('the waiting decrease (Shell Hotel Two 8 -> 6) was applied once, as Record a bill does', DB.vp_host_venues.filter(function (l) { return l.venue_id === V2; })[0].team_count === 6 && DB.vp_host_venues.filter(function (l) { return l.venue_id === V2; })[0].pending_team_count === null && ev('host_bill_recorded', HA)[0].detail.via === 'card' && ev('host_bill_recorded', HA)[0].detail.decreases_applied.length === 1);
  var before = ST.calls.length;
  var s2 = await vphCardChargeSweep(ENV, Date.now());
  at('2027-01-02T01:00:00Z'); var s3 = await vphCardChargeSweep(ENV, Date.now());
  check('NEVER TWICE: the next hour and the next day find January billed: no second bill, no Stripe call at all', bills(HA).length === 1 && ST.calls.length === before && s2.charged.length === 0 && s3.charged.length === 0, [s2, s3, ST.calls.slice(before)]);
  var hand = await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 5300 }, ADMIN);
  check('...and HQ cannot record January again by hand (the one live bill per month)', hand.status === 409 && bills(HA).length === 1, hand);
  // The receipt: Stripe's invoice.paid for the host's invoice.
  var hits2 = { pending: 0, react: 0 }; var _p2 = vpbApplyPendingOnInvoice, _re2 = vpaReactivateOnPayment;
  vpbApplyPendingOnInvoice = async function () { hits2.pending++; }; vpaReactivateOnPayment = async function () { hits2.react++; };
  sent.length = 0;
  await hook(invoicePaidEvent(invA));
  vpbApplyPendingOnInvoice = _p2; vpaReactivateOnPayment = _re2;
  var rc = sent.filter(function (m) { return /receipt/i.test(m.subject); });
  check('the receipt: the venue\'s own (Tax invoice / receipt, the amount, the GST inside it), to the host\'s email', rc.length === 1 && rc[0].to[0] === 'ann@quiz.example' && /\$53\.00/.test(rc[0].subject) && /Tax invoice \/ receipt/.test(rc[0].html) && /GST/.test(rc[0].html), rc.map(function (m) { return m.subject; }));
  check('...the venue-only handlers do not run for a host\'s invoice, and the bill stays paid once', hits2.pending === 0 && hits2.react === 0 && bills(HA)[0].status === 'paid' && ev('host_bill_paid', HA).length === 1, [hits2, ev('host_bill_paid', HA).length]);
  check('no em dash and lowercase venueplay in the receipt', rc.every(function (m) { return m.html.indexOf('\u2014') < 0 && !/VenuePlay/.test(m.html.replace(/<[^>]+>/g, '')); }));

  section('C2. NEVER WITHOUT A CARD THE HOST ADDED, NEVER A PAUSED, ENDED, SETTING-UP OR SWITCHED-OFF HOST');
  world('charge');
  at(BILLDAY);
  var nc = await vphCardChargeSweep(ENV, Date.now());
  check('no host has a card: nothing made, nothing charged', nc.checked === 0 && bills().length === 0 && ST.calls.length === 0, nc);
  // A card put on by anything but the host's own page (say, by hand in the database): card_added_by is not the login.
  Object.assign(host(HA), { stripe_customer_id: 'cus_HAND', card_pm_id: 'pm_HAND', card_last4: '1111', card_added_at: '2026-12-01T00:00:00Z', card_added_by: ADMIN });
  DB.vp_host_events.push({ id: U(405), host_id: HA, action: 'host_card_start', detail: { period_start: '2027-01-01' }, at: '2026-12-01T00:00:00Z' });   // even with HQ's yes
  var hand1 = await vphCardChargeSweep(ENV, Date.now()), hand2 = await vphCardChargeSweep(ENV, Date.now());
  check('a card the host did not add themselves is never charged: held, written down once, no bill, no Stripe call', bills().length === 0 && ST.calls.length === 0 && hand1.held.length === 1 && /added themselves/.test(hand1.held[0].why) && ev('host_card_held', HA).length === 1 && hand2.held.length === 1, [hand1, ev('host_card_held', HA)]);
  world('charge');
  var pA = await addCard(HOSTA), pC = await addCard(HOSTC), pD;
  host(HD).status = 'active'; host(HD).plan_on = true; pD = await addCard(HOSTD); host(HD).status = 'pending';
  at(BILLDAY);
  host(HA).plan_on = false;
  var sw2 = await vphCardChargeSweep(ENV, Date.now());
  check('a paused host, a host still setting up and a host HQ has not switched on are never charged', bills().length === 0 && !scalls(/invoices/).length && !!host(HC).card_pm_id && !!host(HD).card_pm_id, [sw2, bills()]);
  host(HA).plan_on = true; host(HA).status = 'ended'; host(HA).ended_at = '2026-12-15T00:00:00Z';
  check('a closed host is never charged', (await vphCardChargeSweep(ENV, Date.now())).checked === 0 && bills().length === 0);
  host(HA).status = 'active'; host(HA).ended_at = null;
  // B: its plan started on 25 Oct, so its bill day is the 25th (HQ's old bill_day 25 is no longer read). Terms and an email on file, then a card.
  DB.vp_host_events.push({ id: U(404), host_id: HB, action: 'host_terms_accepted', detail: {}, at: '2026-11-05T00:00:00Z' }); host(HB).email = 'bob@quiz.example';
  at('2026-12-10T00:30:00Z'); await addCard(HOSTB); at(BILLDAY);
  var d20 = await vphCardChargeSweep(ENV, Date.now());
  check('on the 1st the host whose plan started on a 1st is charged and the host whose plan started on the 25th is not', bills(HA).length === 1 && bills(HB).length === 0 && d20.charged.length === 1, d20);
  at('2027-01-25T00:30:00Z');
  var d25 = await vphCardChargeSweep(ENV, Date.now());
  check('...on the 25th that host is charged (25 January to 24 February), and the first host is not charged again', bills(HB).length === 1 && bills(HB)[0].amount_cents === 2500 && bills(HB)[0].period_start === '2027-01-25' && bills(HB)[0].period_end === '2027-02-25' && bills(HA).length === 1 && d25.charged.length === 1, d25);

  section('C3. A BILL HQ MUST SAY YES TO IS NEVER CHARGED; A CHARGE CUT SHORT IS FINISHED, NEVER DONE TWICE');
  world('charge');
  var wA = await addCard(HOSTA);
  // January 2027 billed by hand already? No: December was billed, and a venue linked after it with no count-at-link row.
  DB.vp_host_bills.push({ id: U(601), host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 12, rate_cents: 250, amount_cents: 3000, method: 'manual', status: 'paid',
    venues: [{ kind: 'month', venue_id: V1, name: 'Shell Tavern One', team_count: 12, amount_cents: 3000 }], card_attempts: 0, stripe_invoice_id: null });
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V2; })[0].started_at = '2026-12-05T00:00:00Z';
  at(BILLDAY);
  var cw1 = await vphCardChargeSweep(ENV, Date.now()), cw2 = await vphCardChargeSweep(ENV, Date.now());
  check('a catch-up line with no count at link is held for HQ (Record a bill asks HQ first): no bill, no invoice, written down once',
    bills(HA).length === 1 && !scalls(/invoices/).length && cw1.held.length === 1 && /Count at link was not found for Shell Hotel Two/.test(cw1.held[0].why) && ev('host_card_held', HA).length === 1, [cw1, ev('host_card_held', HA).length]);
  world('charge');
  var rA = await addCard(HOSTA);
  at(BILLDAY);
  ST.FAIL['POST invoices/[^/]+/finalize'] = 1;
  var r1 = await vphCardChargeSweep(ENV, Date.now());
  var rb = bills(HA)[0];
  check('Stripe failing part way (at finalise): the bill is written with its invoice id, nothing paid, the sweep says nothing charged', bills(HA).length === 1 && rb.status === 'recorded' && /^in_/.test(rb.stripe_invoice_id) && invs().length === 1 && invs()[0].status === 'draft' && r1.charged.length === 0, [r1, rb]);
  at('2027-01-01T01:30:00Z');   // the next hour: new keys, so only the Worker's own checks stop a second invoice or line
  var r2 = await vphCardChargeSweep(ENV, Date.now());
  check('the next hour FINISHES it: the same invoice, its lines not added twice, finalised, paid; still one bill', invs().length === 1 && invs()[0].lines.length === 2 && invs()[0].total === 4500 && invs()[0].status === 'paid' && bills(HA).length === 1 && bills(HA)[0].status === 'paid' && r2.charged.length === 1, [invs()[0].lines.length, invs()[0].status, r2]);
  world('charge');
  var fA = await addCard(HOSTA);
  at(BILLDAY);
  ST.FAIL['POST invoices$'] = 1;
  await vphCardChargeSweep(ENV, Date.now());
  at('2027-01-01T01:30:00Z');   // the next hour
  var fb = bills(HA)[0];
  check('Stripe failing before any invoice: the bill waits (recorded, no invoice) and nothing is charged', fb && fb.status === 'recorded' && !fb.stripe_invoice_id && invs().length === 0);
  await vphCardChargeSweep(ENV, Date.now());
  check('...the next hour opens ONE invoice for it and charges it once', invs().length === 1 && bills(HA)[0].status === 'paid' && scalls(/^POST invoices\/[^/]+\/pay$/).length === 1);

  /* ======================================================================================================== */
  section('D. A FAILED CARD: told every time, paused at a monthly venue\'s count, a new card tries again, paid starts it again');
  world('charge');
  var dA = await addCard(HOSTA);
  ST.DECLINE = 'insufficient_funds';
  at(BILLDAY); sent.length = 0;
  var d1 = await vphCardChargeSweep(ENV, Date.now());
  var db = bills(HA)[0], di = invs()[0];
  check('declined: the bill is invoiced (Stripe holds it open and retries), not paid, the host still active', db.status === 'invoiced' && di.status === 'open' && host(HA).status === 'active' && d1.charged.length === 1, [db.status, di.status]);
  await hook(invoiceFailedEvent(di, 1));
  var fm = sent.filter(function (m) { return /did not go through/.test(m.subject); });
  check('Stripe\'s first failed try: the host is told (the venue\'s email: what it was for, the bank\'s reason, pay now), still running',
    fm.length === 1 && fm[0].to[0] === 'ann@quiz.example' && /host plan for January 2027/.test(fm[0].html) && /not enough funds/.test(fm[0].html) && /invoice\.stripe\.test/.test(fm[0].html) && /running as normal/.test(fm[0].html) &&
    host(HA).status === 'active' && bills(HA)[0].card_attempts === 1 && !host(HA).nonpayment_paused_at, fm.map(function (m) { return m.subject; }));
  check('the venue rule decides when: a monthly venue pauses on its 2nd failed try', vpaFailuresBeforeSuspend('monthly') === 2 && /tries >= vpaFailuresBeforeSuspend\('monthly'\)/.test(SRC));
  var me2 = await call('/host-plan/me', {}, HOSTA);
  check('the host page says a payment did not go through', me2.body.card_billing.unpaid.length === 1 && me2.body.card_billing.paused_for_payment === false, me2.body.card_billing);
  sent.length = 0;
  await hook(invoiceFailedEvent(di, 2));
  check('the 2nd failed try PAUSES the host (nonpayment, written down) and the email says so', host(HA).status === 'paused' && !!host(HA).nonpayment_paused_at && ev('host_card_failed', HA).length === 2 && ev('host_card_failed', HA)[1].detail.paused === true &&
    sent.filter(function (m) { return /paused until this is paid/.test(m.html); }).length === 1, host(HA));
  var edit = await call('/host-plan/venue-save', { link_id: U(301), team_count: 20 }, HOSTA);
  check('paused, the host cannot change counts (the existing paused rule), but can change the card', edit.status === 403 && (await call('/host-plan/card-link', {}, HOSTA)).status === 200);
  at('2027-02-01T00:30:00Z');   // February's bill day
  var dNext = await vphCardChargeSweep(ENV, Date.now());
  check('paused, the next month is not charged', bills(HA).length === 1 && dNext.checked === 0, dNext);
  // A new card: the open bill is tried again on it at once.
  ST.GOOD_PM = null;
  var sNew = ST.sessions[Object.keys(ST.sessions).filter(function (k) { return ST.sessions[k].metadata.vp_host_id === HA; }).pop()];
  var nc2 = completeSession(sNew, { brand: 'visa', last4: '0005', exp_month: 1, exp_year: 2030 });
  ST.GOOD_PM = nc2.pm;
  await hook(nc2.event);
  var repay = scalls(/^POST invoices\/[^/]+\/pay$/).filter(function (c) { return c.form.payment_method === nc2.pm; });
  check('a new card tries the unpaid bill again straight away, on the new card (keyed by bill and card)', repay.length === 1 && repay[0].key === 'vph-repay:' + db.id + ':' + nc2.pm && ST.invoices[di.id].status === 'paid' && host(HA).card_last4 === '0005', repay);
  await hook(invoicePaidEvent(di));
  check('Stripe\'s invoice.paid: the bill is paid and the host starts again (nonpayment cleared, written down)', bills(HA)[0].status === 'paid' && host(HA).status === 'active' && host(HA).nonpayment_paused_at === null && ev('host_card_unpaused', HA).length === 1, host(HA));
  // HQ's own pause is never undone by a payment.
  world('charge');
  var hA2 = await addCard(HOSTA);
  ST.DECLINE = 'expired_card'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now());
  var hi = invs()[0];
  await hook(invoiceFailedEvent(hi, 2));
  check('(setup) paused for the card', host(HA).status === 'paused' && !!host(HA).nonpayment_paused_at);
  var bs2 = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'paid' }, ADMIN);
  var bs3 = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'void', reason: 'test' }, ADMIN);
  check('HQ cannot mark a card bill paid or void it by hand (Stripe moves it; a void bill Stripe then charged would be money for nothing)', bs2.status === 409 && bs2.body.code === 'card_bill' && bs3.status === 409 && bills(HA)[0].status === 'invoiced', [bs2, bs3]);
  var hs = await call('/admin/host-plan/host-save', { id: HA, status: 'paused' }, ADMIN);
  check('HQ setting the status by hand: saved, and the audit row carries no Stripe id', hs.status === 200 && host(HA).status === 'paused' &&
    ev('host_saved', HA).length === 1 && JSON.stringify(ev('host_saved', HA)[0].detail).indexOf('cus_') < 0 && JSON.stringify(ev('host_saved', HA)[0].detail).indexOf('pm_') < 0, ev('host_saved', HA));
  delete ENV.VPH_HOST_CARD;   // and the switch turned off meanwhile: the rules below are the data's, not the switch's (review S-1)
  var bs4 = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'paid' }, ADMIN);
  check('switch off with a card bill open: HQ still cannot mark it paid by hand', bs4.status === 409 && bs4.body.code === 'card_bill' && bills(HA)[0].status === 'invoiced', bs4);
  ST.DECLINE = null; ST.invoices[hi.id].status = 'open';
  await call('/admin/host-plan/list', {}, ADMIN);
  await (async function () { var p = await stripe('https://api.stripe.com/v1/invoices/' + hi.id + '/pay', { method: 'POST', body: '' }); return p; })();
  await hook(invoicePaidEvent(hi));
  check('...so paying the bill later marks it paid but never starts a host HQ paused itself', bills(HA)[0].status === 'paid' && host(HA).status === 'paused' && ev('host_card_unpaused', HA).length === 0, host(HA));
  // A failed event for an invoice whose bill is not its own is ignored.
  var stray = CL(hi); stray.id = 'in_STRAY'; stray.attempt_count = 5;
  await hook({ id: 'evt_s', type: 'invoice.payment_failed', data: { object: stray } });
  check('a failed invoice naming a bill that is not its own changes nothing', ev('host_card_failed', HA).length === 1 && bills(HA)[0].card_attempts === 2);

  /* ======================================================================================================== */
  section('F. HQ\'S YES BEFORE THE FIRST CHARGE (review S-5): no month charged twice by a hand bill nobody recorded');
  world('charge');
  var sA = await addCard(HOSTA, null, true);
  at(BILLDAY);
  var f1 = await vphCardChargeSweep(ENV, Date.now()), f1b = await vphCardChargeSweep(ENV, Date.now());
  check('a card and the bill day but no yes from HQ: held, written down once, no bill, no Stripe invoice', bills(HA).length === 0 && !scalls(/invoices/).length && f1.held.length === 1 && /waits for HQ/.test(f1.held[0].why) && ev('host_card_held', HA).length === 1, f1);
  var l3 = await call('/admin/host-plan/list', {}, ADMIN), la3 = l3.body.hosts.filter(function (h) { return h.id === HA; })[0];
  check('HQ > Hosts says card billing has not started (started_from null)', la3.card_billing.started_from === null && !!la3.card_billing.card, la3.card_billing);
  var cs0 = await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-02-01' }, ADMIN);
  var cs1 = await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-01-01' }, HOSTA);
  check('the yes is for the month billed next only (400 otherwise), and HQ owner or accounts only (a host gets 403)', cs0.status === 400 && cs1.status === 403 && ev('host_card_start', HA).length === 0, [cs0, cs1]);
  var cs2 = await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-01-01' }, ACCTS), cs3 = await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-01-01' }, ADMIN);
  check('accounts says yes once (written with who said it); a second yes is "already"', cs2.status === 200 && cs3.body.already === true && ev('host_card_start', HA).length === 1 && ev('host_card_start', HA)[0].actor === ACCTS, [cs2, cs3]);
  var f2 = await vphCardChargeSweep(ENV, Date.now());
  check('...then the next hour charges January', f2.charged.length === 1 && bills(HA).length === 1 && bills(HA)[0].status === 'paid', f2);
  delete ENV.VPH_HOST_CARD;
  check('with the switch unset the yes route is the unknown-route 404', (await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-01-01' }, ADMIN)).status === 404);

  section('G. A CARD BILL STRIPE WILL NOT COLLECT IS CLOSED (review MUST-1)');
  world('charge');
  var gA = await addCard(HOSTA);
  ST.DECLINE = 'insufficient_funds'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now());
  var gi = invs()[0];
  await hook(invoiceFailedEvent(gi, 2));
  check('(setup) a card bill open in Stripe, the host paused for it', bills(HA)[0].status === 'invoiced' && host(HA).status === 'paused');
  var gv = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'void', reason: 'x' }, ADMIN);
  check('HQ cannot void it while Stripe is still collecting it (409, says how), nothing changed', gv.status === 409 && /still collecting/.test(gv.body.error) && bills(HA)[0].status === 'invoiced' && ST.invoices[gi.id].status === 'open', gv);
  ST.invoices[gi.id].status = 'void';
  await hook({ id: sid('evt'), type: 'invoice.voided', data: { object: asEvent(gi) } });
  check('Stripe\'s invoice.voided: the bill is void, the reason on the trail, the card pause ended (nothing is owed)', bills(HA)[0].status === 'void' && !!bills(HA)[0].voided_at &&
    ev('host_bill_void', HA).length === 1 && /voided in Stripe/.test(ev('host_bill_void', HA)[0].detail.reason) && host(HA).status === 'active' && ev('host_card_unpaused', HA).length === 1, [bills(HA)[0].status, host(HA).status]);
  var l4 = await call('/admin/host-plan/list', {}, ADMIN), bl4 = l4.body.hosts.filter(function (h) { return h.id === HA; })[0].bills[0];
  check('HQ > Hosts shows it void with its reason, and marked as a card bill', bl4.status === 'void' && /voided in Stripe/.test(bl4.void_reason) && bl4.method === 'card', bl4);
  var me4 = await call('/host-plan/me', {}, HOSTA);
  check('the host page no longer says a payment did not go through', me4.body.card_billing.unpaid.length === 0 && me4.body.card_billing.paused_for_payment === false, me4.body.card_billing);
  ST.DECLINE = null;
  var g2 = await vphCardChargeSweep(ENV, Date.now()), g2b = await vphCardChargeSweep(ENV, Date.now());
  check('a VOID card bill HOLDS its month: the next hours make no new bill and charge nothing (written down once)', g2.charged.length === 0 && g2b.charged.length === 0 && bills(HA).length === 1 &&
    /was voided/.test(g2.held[0].why) && ev('host_card_held', HA).filter(function (e) { return /was voided/.test(e.detail.why); }).length === 1 && scalls(/^POST invoices$/).length === 1, [g2, g2b]);
  var ro0 = await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-01-01' }, HOSTA);
  var ro1 = await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-02-01' }, ADMIN);
  check('re-opening the month: HQ owner or accounts only, the month billed next only', ro0.status === 403 && ro1.status === 400 && ev('host_card_reopen', HA).length === 0, [ro0, ro1]);
  var ro2 = await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-01-01' }, ACCTS);
  check('HQ says "charge the card again" for January: audited with who and which void bill it follows', ro2.status === 200 && ev('host_card_reopen', HA).length === 1 && ev('host_card_reopen', HA)[0].actor === ACCTS && ev('host_card_reopen', HA)[0].detail.after_bill === bills(HA)[0].id, ro2);
  var g3 = await vphCardChargeSweep(ENV, Date.now());
  check('...only then the next hour makes a new card bill for January and charges it', g3.charged.length === 1 && bills(HA).filter(function (b) { return b.status === 'paid'; }).length === 1, g3);
  var ro3 = await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-01-01' }, ADMIN);
  check('...and with a live bill for January there is nothing to re-open (refused: the bill made next is February\'s now, 13 Dec)', ro3.status === 400 && /February 2027/.test(ro3.body.error) && ev('host_card_reopen', HA).length === 1, ro3);
  // A re-open counts once: a SECOND void after it holds the month again.
  world('charge');
  await addCard(HOSTA); ST.DECLINE = 'insufficient_funds'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now());
  var v1 = invs()[0]; ST.invoices[v1.id].status = 'void'; await hook({ id: sid('evt'), type: 'invoice.voided', data: { object: asEvent(v1) } });
  await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-01-01' }, ADMIN);
  await vphCardChargeSweep(ENV, Date.now());
  var v2 = invs().filter(function (i) { return i.id !== v1.id; })[0];
  check('(setup) re-opened, charged again, declined again', !!v2 && bills(HA).length === 2);
  ST.invoices[v2.id].status = 'void'; await hook({ id: sid('evt'), type: 'invoice.voided', data: { object: asEvent(v2) } });
  var v3 = await vphCardChargeSweep(ENV, Date.now());
  check('the second void holds January again: the earlier re-open does not count for it', v3.charged.length === 0 && bills(HA).length === 2 && /was voided/.test((v3.held[0] || {}).why || ''), v3);
  // A voided HAND bill holds the month too (review round 3, R3-S1): the hand invoice may still be payable where it was sent.
  world('charge');
  await addCard(HOSTA); at('2026-12-10T00:30:00Z');
  var hp = await call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  await call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: hp.body.total_cents, reference: 'INV-HAND' }, ADMIN);
  var hvd = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'void', reason: 'wrong amount, reissuing' }, ADMIN);
  at(BILLDAY);
  var hh = await vphCardChargeSweep(ENV, Date.now());
  check('a voided HAND bill holds January too: no card bill, no Stripe invoice, held for HQ', hvd.status === 200 && bills(HA).length === 1 && hh.charged.length === 0 && /was voided/.test((hh.held[0] || {}).why || '') && !scalls(/^POST invoices$/).length, hh);
  var hro = await call('/admin/host-plan/card-reopen', { host_id: HA, period_start: '2027-01-01' }, ADMIN);
  var hh2 = await vphCardChargeSweep(ENV, Date.now());
  check('...until HQ says charge the card again: then January is charged to the card once', hro.status === 200 && hh2.charged.length === 1 && bills(HA).filter(function (b) { return b.method === 'card' && b.status === 'paid'; }).length === 1, [hro, hh2]);
  // Uncollectible: the bill closes, the pause stays (still owed).
  world('charge');
  await addCard(HOSTA); ST.DECLINE = 'insufficient_funds'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now()); var gu = invs()[0];
  await hook(invoiceFailedEvent(gu, 2));
  ST.invoices[gu.id].status = 'uncollectible';
  await hook({ id: sid('evt'), type: 'invoice.marked_uncollectible', data: { object: asEvent(gu) } });
  check('invoice.marked_uncollectible: the invoice is VOIDED in Stripe too (it can no longer be paid), the bill void (said why), the card pause STAYS (still owed)',
    ST.invoices[gu.id].status === 'void' && bills(HA)[0].status === 'void' && /uncollectible/.test(ev('host_bill_void', HA)[0].detail.reason) && host(HA).status === 'paused', [ST.invoices[gu.id].status, bills(HA)[0], host(HA).status]);
  // Money arriving for a void bill anyway (paid in the gap): accounts is told.
  sent.length = 0; ST.invoices[gu.id].status = 'paid'; ST.invoices[gu.id].amount_paid = 4500;
  await hook(invoicePaidEvent(gu));
  var pv = sent.filter(function (m) { return /HOST PAID A VOID BILL/.test(m.subject); });
  check('a payment on a void card bill: the bill stays void, accounts@ is emailed to decide (refund or record)', bills(HA)[0].status === 'void' && ev('host_card_paid_on_void', HA).length === 1 && pv.length === 1 && pv[0].to[0] === 'accounts@venueplay.com.au', sent.map(function (m) { return m.subject; }));
  // HQ voiding a bill whose invoice Stripe marked uncollectible (no webhook yet): the invoice is voided in Stripe first.
  world('charge');
  await addCard(HOSTA); ST.DECLINE = 'insufficient_funds'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now()); var gu2 = invs()[0];
  ST.invoices[gu2.id].status = 'uncollectible';
  var hv = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'void', reason: 'written off' }, ADMIN);
  check('HQ voiding a card bill whose invoice is uncollectible voids the invoice in Stripe first (nothing payable behind a void bill)', hv.status === 200 && ST.invoices[gu2.id].status === 'void' && bills(HA)[0].status === 'void', [hv, ST.invoices[gu2.id].status]);
  var gv2 = await call('/admin/host-plan/bill-status', { bill_id: bills(HA)[0].id, status: 'void', reason: 'y' }, ADMIN);
  check('...a bill already void stays void (no second void)', bills(HA)[0].status === 'void');
  // A held bill (Stripe's total not the bill) leaves a DRAFT: HQ can void it, and the draft is deleted in Stripe.
  world('charge');
  await addCard(HOSTA); at(BILLDAY);
  ST.FAIL['POST invoices/[^/]+/finalize'] = 1;
  await vphCardChargeSweep(ENV, Date.now());
  var gd = bills(HA)[0], gdi = gd.stripe_invoice_id;
  check('(setup) a card bill stuck at recorded with a draft invoice', gd.status === 'recorded' && ST.invoices[gdi].status === 'draft');
  var gv3 = await call('/admin/host-plan/bill-status', { bill_id: gd.id, status: 'void', reason: 'held, sorting by hand' }, ADMIN);
  check('HQ voids it: the draft is deleted in Stripe first, the bill is void with HQ\'s reason', gv3.status === 200 && !ST.invoices[gdi] && scalls(/^DELETE invoices\//).length === 1 && bills(HA)[0].status === 'void', gv3);
  // The lines must add up BEFORE the bill is written.
  world('charge');
  await addCard(HOSTA); at(BILLDAY);
  var realLines = vphCardLines;
  vphCardLines = function (b) { return realLines(b).slice(0, -1); };
  var gs = await vphCardChargeSweep(ENV, Date.now());
  vphCardLines = realLines;
  check('lines that do not add up: held BEFORE any bill row is written (the month is not held), no Stripe call', bills(HA).length === 0 && !scalls(/invoices/).length && /do not add up/.test(gs.held[0].why), gs);

  section('G1b. ONE BILL IS ONE CHARGE, WHATEVER STRIPE OR THE DATABASE DROPS (billing audit 28 Dec 2026, C-M2 and C-S1)');
  /* Stripe collects any finalised open invoice by itself about an hour later, and tells us. */
  async function stripeCollects() {
    for (var i of invs()) if (i.status === 'open' && String(i.auto_advance) === 'true') await stripe('https://api.stripe.com/v1/invoices/' + i.id + '/pay', { method: 'POST', body: '', headers: {} });
    for (var j of invs()) if (j.status === 'paid') await hook(invoicePaidEvent(j));
  }
  function taken() { return invs().filter(function (i) { return i.status === 'paid'; }).reduce(function (t, i) { return t + i.total; }, 0); }
  var NEXT_HOUR = '2027-01-01T01:30:00Z', f0 = globalThis.fetch;
  async function finalisedNotWritten() {   // tick 1 finalises the invoice, then the write of 'invoiced' fails
    world('charge'); await addCard(HOSTA); at(BILLDAY);
    globalThis.fetch = function (u, o) { return (/vp_host_bills\?.*status=eq\.recorded/.test(String(u)) && (o && o.method) === 'PATCH' && /invoiced/.test(o.body)) ? RS(503, 'blip') : f0(u, o); };
    await vphCardChargeSweep(ENV, Date.now()); globalThis.fetch = f0; at(NEXT_HOUR);
  }
  await finalisedNotWritten();
  check('(setup) the invoice is open at Stripe and the bill still says recorded', invs().length === 1 && invs()[0].status === 'open' && bills(HA)[0].status === 'recorded' && bills(HA)[0].stripe_invoice_id === invs()[0].id, [invs(), bills(HA)]);
  ST.FAIL['^GET invoices/in_'] = 1;
  await vphCardChargeSweep(ENV, Date.now());
  check('the next hour cannot read that invoice (a Stripe 500): no second invoice is made, and that hour stops there (nothing else asked, nothing taken)', invs().length === 1 && invs()[0].status === 'open' && bills(HA)[0].status === 'recorded', [invs().map(function (i) { return [i.id, i.status]; }), bills(HA)[0].status]);
  await vphCardChargeSweep(ENV, Date.now()); await stripeCollects();
  check('...and once it can be read the bill is taken once and shows paid', invs().length === 1 && taken() === bills(HA)[0].amount_cents && bills(HA)[0].status === 'paid', [taken(), bills(HA)[0]]);
  await finalisedNotWritten();
  bills(HA)[0].stripe_invoice_id = null;
  await vphCardChargeSweep(ENV, Date.now()); await stripeCollects();
  check('the bill lost its invoice id: the open invoice is found by the bill, not only a draft, and taken once', invs().length === 1 && taken() === bills(HA)[0].amount_cents && bills(HA)[0].status === 'paid', [invs().map(function (i) { return [i.id, i.status]; }), bills(HA)[0]]);

  async function draftDeleted() {   // tick 1 stops with a draft, which somebody then deletes in Stripe
    world('charge'); await addCard(HOSTA); at(BILLDAY);
    ST.FAIL['^POST invoiceitems$'] = 1; await vphCardChargeSweep(ENV, Date.now());
    delete ST.invoices[bills(HA)[0].stripe_invoice_id]; at(NEXT_HOUR);
  }
  await draftDeleted(); var oldId = bills(HA)[0].stripe_invoice_id;
  await vphCardChargeSweep(ENV, Date.now()); await stripeCollects();
  check('a draft deleted by hand in Stripe: the bill names the new invoice, is taken once and shows paid', invs().length === 1 && invs()[0].id !== oldId && bills(HA)[0].stripe_invoice_id === invs()[0].id && taken() === bills(HA)[0].amount_cents && bills(HA)[0].status === 'paid', [invs().map(function (i) { return [i.id, i.status]; }), bills(HA)[0]]);
  await draftDeleted();
  globalThis.fetch = function (u, o) { return (/vp_host_bills\?/.test(String(u)) && (o && o.method) === 'PATCH' && /stripe_invoice_id/.test(o.body)) ? RS(200, []) : f0(u, o); };
  await vphCardChargeSweep(ENV, Date.now()); globalThis.fetch = f0;
  check('...and if the new invoice cannot be written on the bill, the card is not charged', taken() === 0 && invs().every(function (i) { return i.status === 'draft'; }), invs().map(function (i) { return [i.id, i.status]; }));

  section('G2. CLOSING A HOST VOIDS ITS OPEN CARD BILL FIRST');
  world('charge');
  await addCard(HOSTA); ST.DECLINE = 'insufficient_funds'; at(BILLDAY);
  await vphCardChargeSweep(ENV, Date.now()); var gc = invs()[0];
  DB.vp_host_venues.forEach(function (l) { if (l.host_id === HA) { l.status = 'ended'; l.ended_at = '2026-12-20T00:00:00Z'; } });
  ST.FAIL['POST invoices/[^/]+/void'] = 1;
  var cl1 = await call('/admin/host-plan/host-save', { id: HA, status: 'ended' }, ADMIN);
  check('Stripe failing to void: the host is NOT closed, the bill still open, said in words; their billing switch is off (no new card bill meanwhile)', cl1.status === 503 && /not closed/.test(cl1.body.error) && host(HA).status === 'active' && host(HA).plan_on === false && bills(HA)[0].status === 'invoiced', cl1);
  check('...so a sweep tick in between makes no new card bill for that host', (await vphCardChargeSweep(ENV, Date.now())).checked === 0 && bills(HA).length === 1);
  var cl2 = await call('/admin/host-plan/host-save', { id: HA, status: 'ended' }, ADMIN);
  check('closing: the open card invoice is voided in Stripe (keyed), the bill void with the reason, then the host closed', cl2.status === 200 && ST.invoices[gc.id].status === 'void' && scalls(/^POST invoices\/[^/]+\/void$/).length === 2 &&
    bills(HA)[0].status === 'void' && /host was closed/.test(ev('host_bill_void', HA)[0].detail.reason) && host(HA).status === 'ended', cl2);
  world(null);
  var cl3 = await call('/admin/host-plan/host-save', { id: HB, status: 'ended', }, ADMIN);
  check('a host with no card bill closes as before (switch unset), no Stripe call', ST.calls.length === 0 && (cl3.status === 409 || cl3.status === 200), cl3);

  section('H. A MONTH NEVER CHARGED IS SAID (review S-2); THE CARD\'S EMAIL FOLLOWS HQ\'S (N-5)');
  world('charge');
  await addCard(HOSTA);
  // December billed (by hand) and a venue linked after it with no count-at-link row: January is held for HQ all month.
  DB.vp_host_bills.push({ id: U(611), host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 12, rate_cents: 250, amount_cents: 3000, method: 'manual', status: 'paid',
    venues: [{ kind: 'month', venue_id: V1, name: 'Shell Tavern One', team_count: 12, amount_cents: 3000 }], card_attempts: 0, stripe_invoice_id: null });
  DB.vp_host_venues.filter(function (l) { return l.venue_id === V2; })[0].started_at = '2026-12-05T00:00:00Z';
  host(HA).card_added_at = '2026-12-10T00:00:00Z';
  at(BILLDAY); await vphCardChargeSweep(ENV, Date.now());
  check('(setup) January held for HQ, never billed', bills(HA).length === 1);
  at('2027-01-04T00:30:00Z'); sent.length = 0;   // the bill day and its 2 late days have passed
  var h1 = await vphCardChargeSweep(ENV, Date.now()), h2 = await vphCardChargeSweep(ENV, Date.now());
  var hm = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); });
  check('January started with no bill: written down once (host_card_missed), HQ emailed once', h1.missed.length === 1 && h2.missed.length === 0 && ev('host_card_missed', HA).length === 1 && ev('host_card_missed', HA)[0].detail.period_start === '2027-01-01' &&
    hm.length === 1 && hm[0].to[0] === 'accounts@venueplay.com.au' && /January 2027/.test(hm[0].subject), [h1, hm.map(function (m) { return m.subject; })]);
  var l5 = await call('/admin/host-plan/list', {}, ADMIN), lc5 = l5.body.hosts.filter(function (h) { return h.id === HA; })[0].card_billing;
  check('HQ > Hosts lists the month not charged', lc5.missed.length === 1 && lc5.missed[0] === '2027-01-01', lc5);
  // No false alarms: a host HQ has not started, and a month billing was switched on part way through.
  world('charge');
  await addCard(HOSTA, null, true); host(HA).card_added_at = '2026-12-10T00:00:00Z';
  // December billed by hand, so January (from the 1st, A's bill day) is the period missed on 4 Jan (13 Dec 2026).
  DB.vp_host_bills.push({ id: U(612), host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 12, rate_cents: 250, amount_cents: 3000, method: 'manual', status: 'paid',
    venues: [{ kind: 'month', venue_id: V1, name: 'Shell Tavern One', team_count: 12, amount_cents: 3000 }], card_attempts: 0, stripe_invoice_id: null });
  at('2027-01-04T00:30:00Z'); sent.length = 0;
  var fa1 = await vphCardChargeSweep(ENV, Date.now());
  check('a host HQ has not started (held by design) is never reported HOST NOT CHARGED', fa1.missed.length === 0 && ev('host_card_missed', HA).length === 0 && !sent.some(function (m) { return /HOST NOT CHARGED/.test(m.subject); }), fa1);
  DB.vp_host_events.push({ id: U(406), host_id: HA, action: 'host_card_start', detail: { period_start: '2027-01-01' }, at: '2026-12-15T00:00:00Z' });
  DB.vp_host_events.push({ id: U(407), host_id: HA, action: 'host_manual_billing', detail: { from: false, to: true }, at: '2027-01-01T05:00:00Z' });
  var fa2 = await vphCardChargeSweep(ENV, Date.now());
  check('a month whose billing was switched on part way through (catch-up on the next bill) is not reported either', fa2.missed.length === 0 && ev('host_card_missed', HA).length === 0, fa2);
  var hb2 = host(HB); hb2.stripe_customer_id = 'cus_HB'; ST.customers.cus_HB = { id: 'cus_HB', email: null, invoice_settings: {} };
  await call('/admin/host-plan/host-save', { id: HB, email: 'new@quiz.example' }, ADMIN);
  check('HQ changing a host\'s email updates their Stripe customer (receipts go to the new address)', ST.customers.cus_HB.email === 'new@quiz.example' && host(HB).email === 'new@quiz.example');

  /* ======================================================================================================== */
  section('E. THE PAGES: the card shows only when the Worker sends it');
  check('host page: the card card is drawn only from j.card_billing and only for the owner (never a team login, 13 Dec), and only then are the bill words the card ones',
    /if \(!team && j\.card_billing\) body\.appendChild\(cardCard\(j\.card_billing\)\);/.test(PAGE) && /billsCard\(j\.bills \|\| \[\], !!\(j\.card_billing && j\.card_billing\.charging && j\.card_billing\.held_for_hq !== true\)\)/.test(PAGE) && /cardOn \? CARD_BILL_WORDS : NOBILL_WORDS/.test(PAGE));
  check('host page: the button asks the Worker for the card page and goes there; the email box only when none is on file',
    /api\("\/host-plan\/card-link", mail \? \{ email: mail\.value \} : \{\}\)/.test(PAGE) && /window\.location\.href = j\.card_url;/.test(PAGE) && /if \(!cb\.email_on_file\)\{ mail = el\("input"\); mail\.type = "email"/.test(PAGE));
  var words = (/var CARD_WORDS = \{([\s\S]*?)\};/.exec(PAGE) || [])[1] || '';
  check('host page words: no em dash, no VenuePlay capital, no "roster", the day from the Worker', words.length > 200 && words.indexOf('\u2014') < 0 && !/VenuePlay|roster/.test(words) && /\{day\}/.test(words) && /var d = parseInt\(cb\.bill_day, 10\);/.test(PAGE) && !/bill_day \|\| 20/.test(PAGE));
  check('HQ: Charge the card again is offered on any void bill (hand or card) of the month billed next, only with the card switch set (method sent)', /\+ \(b\.method && b\.status === "void" && nextPs && b\.period_start === nextPs \?/.test(HQSRC) && /billRow\(b, nextStart\(h\)\)/.test(HQSRC));
  check('HQ: a card bill offers Void only (never Invoiced or Paid by hand), and says it is charged to the card', /b\.method === "card" \? \(b\.status === "recorded" \|\| b\.status === "invoiced" \? \["void"\] : \[\]\)/.test(HQSRC) && /charged to the host's card/.test(HQSRC));
  check('HQ: Start card billing posts the month billed next to /admin/host-plan/card-start after asking', /cardStart: function \(hostId, ps\) \{ return \["\/admin\/host-plan\/card-start", \{ host_id: hostId, period_start: ps \}\]; \}/.test(HQSRC) && /return ask\(cardStartAsk\(/.test(HQSRC));
  check('HQ: the card line only when the list sends card_billing', /function cardLine\(h\) \{\n    if \(!h \|\| !h\.card_billing\) return "";/.test(HQSRC) && /termsLine\(h\) \+ billingLine\(h\) \+ cardLine\(h\)/.test(HQSRC));
  check('Worker words: no em dash in the card code', SRC.slice(SRC.indexOf('THE HOST PAYS BY CARD, LIKE A VENUE')).indexOf('\u2014') < 0);

  /* ======================================================================================================== */
  section('I. HQ IS TOLD (17 Dec 2026, host journey audit gap 1): CARD HOLD the moment a card waits for Start card billing (NEW HOST: host-venue-shell 2b, test-host-signup-worker 9)');
  var LOGS = [], _log = console.log; console.log = function () { LOGS.push([].slice.call(arguments).join(' ')); };
  function hqMails(re) { return sent.filter(function (m) { return re.test(m.subject || ''); }); }
  function textOf(m) { return String((m && m.html) || '').replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/\s+/g, ' '); }
  /* The venue's NEW VENUE email (vpaNotifyNewSignup), run, is what the host ones are held to: same sender, inbox, reply-to rule. */
  world(null); sent.length = 0;
  await vpaNotifyNewSignup(ENV, { customer_details: { email: 'pub@venue.example', name: 'Pat' }, metadata: {} }, { contact_email: 'pub@venue.example', postcode: '4000' }, [{ name: 'The Venue Hotel', seats: 30 }], false);
  var NV = sent[0] || {};
  /* I1. CARD HOLD: a card added, charging on, HQ has not pressed Start card billing */
  world('charge'); sent.length = 0;
  await addCard(HOSTA, null, true);
  var ch = hqMails(/CARD HOLD/), cht = textOf(ch[0]);
  check('a card saved, charging on, not started: ONE email to HQ at once (10 Dec, three weeks before the bill day), the NEW VENUE sender and inbox, Action needed',
    ch.length === 1 && ch[0].subject === 'venueplay · Action needed: CARD HOLD: Quiz Co A (start before 1 January 2027)' && ch[0].from === NV.from && JSON.stringify(ch[0].to) === JSON.stringify(NV.to) && ch[0].reply_to === 'hello@venueplay.com.au', ch);
  check('...the words: "<host> added a card: press Start card billing in HQ > Hosts before <bill date> or that month can\'t be billed.", the card, the bill, nothing charged until pressed',
    cht.indexOf("Quiz Co A added a card: press Start card billing in HQ > Hosts before 1 January 2027 or that month can't be billed.") >= 0 && /Card Visa ending 4242/.test(cht) && /Bill day 1 January 2027/.test(cht) && /Nothing is charged to the card until you press it\. Press it only if no bill for .* was sent to them by hand\./.test(cht) && /app\/hq\.html#hosts/.test(ch[0].html), cht);
  check('...one host_card_hold_told row naming the month held', ev('host_card_hold_told', HA).length === 1 && ev('host_card_hold_told', HA)[0].detail.period_start === '2027-01-01');
  var meH = await call('/host-plan/me', {}, HOSTA);
  check('...the host page is told it is held (held_for_hq true): it never promises a charge on the 1st then', meH.status === 200 && meH.body.card_billing.held_for_hq === true, meH.body.card_billing);
  /* The page's own words, run (CARD_WORDS and chargingWords from host-plan.html). */
  var pw0 = PAGE.slice(PAGE.indexOf('  var MONTHS = '), PAGE.indexOf('\n', PAGE.indexOf('  var MONTHS = ')))
    + '\n' + PAGE.slice(PAGE.indexOf('  function dayWords('), PAGE.indexOf('\n', PAGE.indexOf('  function dayWords(')))
    + '\n' + PAGE.slice(PAGE.indexOf('  var CARD_WORDS = {'), PAGE.indexOf('  function cardCard(cb){'));
  var CW = (new Function(pw0 + '\nreturn { w: chargingWords, CW: CARD_WORDS };'))();
  var heldW = CW.w(meH.body.card_billing), heldNo = CW.w({ held_for_hq: true, bill_day: null });
  check('...the page says: saved, nothing charged, card billing still being set up, the day once it is (never "we charge your card on")',
    heldW === 'Your card is saved. Nothing has been charged to it yet: we are still setting up your card billing. Once it is set up, each bill is charged on the 1st of each month for the month ahead, with a receipt by email.'
    && heldNo.indexOf('we are still setting up your card billing') > 0 && !/we charge your card/.test(heldW + heldNo), [heldW, heldNo]);
  await addCard(HOSTA, { brand: 'mastercard', last4: '5555', exp_month: 1, exp_year: 2030 }, true);
  check('...the host changes the card while still held: no second email (once per host per hold)', hqMails(/CARD HOLD/).length === 1 && ev('host_card_hold_told', HA).length === 1);
  at('2026-12-10T01:30:00Z');
  var sw0h = await vphCardChargeSweep(ENV, Date.now());
  check('...the hourly sweep does not say it again', hqMails(/CARD HOLD/).length === 1 && ev('host_card_hold_told', HA).length === 1, sw0h);
  await call('/admin/host-plan/card-start', { host_id: HA, period_start: '2027-01-01' }, ADMIN);
  var meS = await call('/host-plan/me', {}, HOSTA), startedW = CW.w(meS.body.card_billing);
  check('HQ presses Start card billing: held_for_hq false and the page says the charge on the 1st again', meS.body.card_billing.held_for_hq === false && /we charge your card on the 1st of each month/.test(startedW), [meS.body.card_billing, startedW]);
  /* I2. Started first: never told. 'cards' only: never told. A host not switched on: not until it is (the sweep). */
  world('charge'); sent.length = 0;
  DB.vp_host_events.push({ id: U(480), host_id: HA, action: 'host_card_start', detail: { period_start: '2027-01-01' }, at: '2026-12-09T00:00:00Z' });
  await addCard(HOSTA, null, true);
  check('a card added after HQ already started card billing: no CARD HOLD email, no told row', hqMails(/CARD HOLD/).length === 0 && ev('host_card_hold_told').length === 0, sent.map(function (m) { return m.subject; }));
  world('cards'); sent.length = 0;
  await addCard(HOSTA, null, true);
  var meC = await call('/host-plan/me', {}, HOSTA);
  check('VPH_HOST_CARD cards (nothing is ever charged, every bill by hand): no CARD HOLD email, and the page is not told held', hqMails(/CARD HOLD/).length === 0 && ev('host_card_hold_told').length === 0 && meC.body.card_billing.held_for_hq === false, meC.body.card_billing);
  /* ...then charging is switched on: the sweep tells HQ once. On the bill day itself the words say today, and the last day. */
  ENV.VPH_HOST_CARD = 'charge'; at(BILLDAY); sent.length = 0;
  var swB = await vphCardChargeSweep(ENV, Date.now()), chB = hqMails(/CARD HOLD/), chBt = textOf(chB[0]);
  check('a card saved before charging was switched on: the sweep tells HQ once; on the bill day the words say today and the last day it can be billed',
    chB.length === 1 && chB[0].subject === 'venueplay · Action needed: CARD HOLD: Quiz Co A (bill day 1 January 2027, start it today)' &&
    chBt.indexOf("Quiz Co A added a card: press Start card billing in HQ > Hosts today. Their bill day was 1 January 2027, and after 3 January 2027 that month can't be billed.") >= 0 && swB.charged.length === 0, [chB, swB]);
  await vphCardChargeSweep(ENV, Date.now() + 3600000);
  check('...the next hour: not again', hqMails(/CARD HOLD/).length === 1 && ev('host_card_hold_told', HA).length === 1);
  world('charge'); sent.length = 0;
  await addCard(HOSTD, null, true);
  check('a host still setting up (pending, not switched on) adds a card: no CARD HOLD yet (HQ cannot start it, no bill day)', hqMails(/CARD HOLD/).length === 0 && host(HD).card_last4 === '4242');
  host(HD).status = 'active'; host(HD).plan_on = true;
  DB.vp_host_events.push({ id: U(481), host_id: HD, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-12-10T00:00:00Z' });
  at('2026-12-11T00:30:00Z');
  await vphCardChargeSweep(ENV, Date.now());
  check('...HQ switches it on: the next sweep tells HQ once, before its own bill day (10 January 2027, after the free month)',
    hqMails(/CARD HOLD: Quiz Co D \(start before 10 January 2027\)/).length === 1 && ev('host_card_hold_told', HD).length === 1, sent.map(function (m) { return m.subject; }));
  /* I3. FAILS CLOSED: a read that fails sends nothing, logs, and never fails Stripe's webhook (the card is still saved). */
  world('charge'); sent.length = 0; LOGS = [];
  var _f1 = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/vp_host_events\?.*action=eq\.host_card_start/.test(String(u))) return RS(503, 'down'); return _f1(u, o); };
  var threw = null; try { await addCard(HOSTA, null, true); } catch (e) { threw = e; }
  globalThis.fetch = _f1;
  check('the start read fails: no CARD HOLD email, no told row, logged, and the webhook still saves the card (no throw)', !threw && host(HA).card_last4 === '4242' && hqMails(/CARD HOLD/).length === 0 && ev('host_card_hold_told').length === 0 && LOGS.some(function (l) { return /card hold: a read failed, nothing sent/.test(l); }), [String(threw), LOGS]);
  globalThis.fetch = function (u, o) { if (/vp_host_events\?.*action=eq\.host_card_hold_told/.test(String(u))) return RS(503, 'down'); return _f1(u, o); };
  await vphCardHoldTell(ENV, HA, Date.now());
  globalThis.fetch = _f1;
  check('the told-row read fails: nothing sent, logged', hqMails(/CARD HOLD/).length === 0 && LOGS.some(function (l) { return /host_card_hold_told: the trail could not be read, nothing sent/.test(l); }), LOGS);
  /* I4. v3 (review S1): the once row is spent only after the email goes; a short lock stops two callers sending at once. */
  world('charge'); sent.length = 0; LOGS = [];
  var _f2 = globalThis.fetch, RESEND_DOWN = true;
  globalThis.fetch = function (u, o) { if (RESEND_DOWN && /api\.resend\.com/.test(String(u))) return RS(500, {}); return _f2(u, o); };
  await addCard(HOSTA, null, true);
  check('v3: the CARD HOLD email does not go (Resend fails): NO told row, so it is not lost, and it is logged', hqMails(/CARD HOLD/).length === 0 && ev('host_card_hold_told', HA).length === 0 && LOGS.some(function (l) { return /host_card_hold_told: the email did not go/.test(l); }), LOGS);
  RESEND_DOWN = false; at('2026-12-10T01:30:00Z');
  await vphCardChargeSweep(ENV, Date.now());
  check('...the next hourly sweep sends it: one email, then the told row', hqMails(/CARD HOLD/).length === 1 && ev('host_card_hold_told', HA).length === 1);
  globalThis.fetch = _f2;
  world('charge'); sent.length = 0;
  await addCard(HOSTA, null, true);
  DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.action !== 'host_card_hold_told'; }); sent.length = 0; LOCKS = {};
  var both = await Promise.all([vphCardHoldTell(ENV, HA, Date.now()), vphCardHoldTell(ENV, HA, Date.now())]);
  check('v3: two callers at the same moment (the webhook and a sweep): ONE email, the short lock refuses the second', hqMails(/CARD HOLD/).length === 1 && both.filter(Boolean).length === 1 && ev('host_card_hold_told', HA).length === 1, both);
  world('charge'); sent.length = 0; LOGS = []; LOCK_DOWN = true;
  await addCard(HOSTA, null, true);
  check('v3: the lock cannot be taken (the counter will not answer): nothing sent, no told row, logged (fails closed)', hqMails(/CARD HOLD/).length === 0 && ev('host_card_hold_told').length === 0 && LOGS.some(function (l) { return /host_card_hold_told: busy or the lock would not answer, nothing sent/.test(l); }), LOGS);
  LOCK_DOWN = false;
  /* v3 (review S2): held in the free month keeps the free month sentence. */
  var heldFree = CW.w({ held_for_hq: true, bill_day: 14, free_until: '2099-01-14' });
  check('v3: held in the free month: the free month sentence stays, then the setting-up words',
    heldFree === 'Your first month is free: nothing is charged for the days before 14 January 2099. Your card is saved and nothing has been charged to it yet: we are still setting up your card billing. Once it is set up, each bill is charged on the 14th of each month for the month ahead, with a receipt by email.', heldFree);
  check('Worker words: no em dash in the HQ alerts, venueplay lower case in what they say', (function () { var a = SRC.indexOf('/* HQ IS TOLD (17 Dec 2026'), b = SRC.indexOf('/* POST /host-plan/card-link', a); var t = SRC.slice(a, b); return a > 0 && b > a && t.indexOf('\u2014') < 0 && !/'[^']*VenuePlay[^']*'/.test(t); })());
  console.log = _log;

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
