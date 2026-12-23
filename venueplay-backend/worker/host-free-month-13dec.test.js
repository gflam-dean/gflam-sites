/* THE HOST'S FREE FIRST MONTH AND ITS BILL DAY, AND A DISPUTED HOST CHARGE (Dean, Sun 13 Dec 2026:
     "The [bill day] has never been the 20th. So they still get one month free, it's exactly the same as the other thing."
     "A disputed charge should come directly to us. Do not pause it as they will have more than one customer."
   builds/host-free-month-13dec.md), RUN AND NOT WORD-SEARCHED.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through its REAL router, its REAL Stripe webhook handler and its
   REAL card sweep, against the fake Stripe of host-card-billing.test.js (here it also keeps charges, for a dispute):

     A. THE FREE MONTH: a host whose plan started on 14 Dec is billed nothing for 14 Dec to 13 Jan, by hand or by card
     B. THE BILL DAY: the day of the month the plan started, every month (29th to 31st: the last day of a shorter month,
        Stripe's rule for a venue), a bill from one bill day to the next, made ahead from the bill day before it, charged on
        the day (or up to 2 days late, a venue linked after the period started billed from its own day)
     C. HOSTS BILLED BY HAND BEFORE: no bill made is changed or refunded, no day is billed twice, the next bill starts where
        the last live one ends (a short bill to the bill day, worked out by the day)
     D. A DISPUTE ON A HOST'S CARD CHARGE: written for HQ (trail row, audit row, accounts@ email, HQ > Hosts), once; the host
        is NEVER paused and nothing on its account or bills moves; a venue's dispute goes where it always went
     E. THE WORDS: the host page and HQ say the true day, from the Worker; HQ can no longer set a bill day by hand

   Run from the repo root:  jsc venueplay-backend/worker/host-free-month-13dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

/* Terms 12.4's first card bill day (VPH_CARD_FIRST_DAY, 2027-02-01) moved back for this suite only: its first card bill is 14 January 2027, written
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
    if (method === 'GET' && p === 'invoices') { var cus = /customer=([^&]+)/.exec(path); return [200, { data: Object.keys(ST.invoices).map(function (k) { return ST.invoices[k]; }).filter(function (i) { return !cus || i.customer === decodeURIComponent(cus[1]); }).map(J) }]; }
    if (method === 'POST' && p === 'invoices') { var inv = { id: sid('in'), status: 'draft', customer: f.customer, currency: f.currency, description: f.description, collection_method: f.collection_method, auto_advance: f.auto_advance, pending: f.pending_invoice_items_behavior, metadata: mdOf(f), total: 0, lines: [], attempt_count: 0 }; ST.invoices[inv.id] = inv; return [200, CL(inv)]; }
    if (seg[0] === 'invoices' && seg[1]) {
      var iv = ST.invoices[seg[1]]; if (!iv) return [404, { error: { message: 'no invoice' } }];
      if (method === 'GET' && seg.length === 2) return [200, CL(Object.assign({}, iv, { lines: { data: iv.lines } }, ST.TOTAL_OFF ? { total: iv.total + ST.TOTAL_OFF } : {}))];   // TOTAL_OFF: every invoice reads back not the bill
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
    if (method === 'GET' && seg[0] === 'charges') return ST.charges && ST.charges[seg[1]] ? [200, CL(ST.charges[seg[1]])] : [404, { error: { message: 'no charge' } }];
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
var LOG = [], DOWN = {}, FAILPOST = {}, FAILAFTER = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body ? String(opts.body) : '' });
  if (u.indexOf('api.stripe.com') >= 0) return stripe(u, opts);
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && FAILPOST[t] && method === 'POST') return RS(503, 'down');
  if (t && FAILAFTER[t] != null && method === 'POST') { if (FAILAFTER[t] <= 0) return RS(503, 'down'); FAILAFTER[t]--; }   // the Nth write fails   // a write that fails while reads work (review N5)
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
var ADMIN = U(1), HOSTE = U(20), HOSTF = U(21), HOSTG = U(22), HOSTN = U(23);
var VE1 = U(121), VE2 = U(122), VF1 = U(123), VG1 = U(124), VN1 = U(125);
var HE = U(221), HF = U(222), HG = U(223), HN = U(224);
/* ONE CLOCK (date scan 15 Dec 2026). at() used to move Date.now only, but the Worker also reads "now" as new Date() (the
   card's card_added_at, HQ > Hosts' today), so those followed the Mac's real clock: green while the real day was before the
   14 Jan 2027 bill day, red from a 31 Jan clock (FM11, FM23, FM28, FM41). Here new Date() with no arguments, and Date(),
   follow Date.now as well, so the whole suite runs at the day at() names. Live they are one clock already. */
(function () {
  var R = Date;
  function D() {
    if (!(this instanceof D)) return new R(D.now()).toString();
    return arguments.length === 0 ? new R(D.now()) : Reflect.construct(R, arguments);
  }
  D.prototype = R.prototype; D.now = function () { return R.now(); }; D.UTC = R.UTC; D.parse = R.parse;
  Object.defineProperty(R.prototype, 'constructor', { value: D, writable: true, configurable: true });
  Date = D; globalThis.Date = D;
})();
function at(iso) { var t = Date.parse(iso); Date.now = function () { return t; }; }
/* hh:30 Brisbane on the Brisbane day d (Queensland is UTC+10 all year). */
function bne(d, hh) { return new Date(Date.parse(d + 'T00:00:00Z') - 10 * 36e5 + hh * 36e5 + 30 * 6e4).toISOString(); }
function planOn(id, host, d) { DB.vp_host_events.push({ id: U(700 + id), host_id: host, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: bne(d, 10) }); }
function world(mode) {
  at(bne('2026-12-20', 10));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; DOWN = {}; stripeReset(); ST.charges = {};
  ENV.VPH_HOST_PLAN = '1';
  if (mode) ENV.VPH_HOST_CARD = mode; else delete ENV.VPH_HOST_CARD;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTE, phone: '61491570021' }, { id: HOSTF, phone: '61491570022' }, { id: HOSTG, phone: '61491570023' }, { id: HOSTN, phone: '61491570024' }];
  DB.venueplay_founding = [{ id: 'f-1', contact_email: 'pay@pub.example', plan: 'monthly', status: 'card_on_file', stripe_customer_id: 'cus_VENUE1', stripe_subscription_id: 'sub_1' }];
  DB.vp_venues = [
    { id: VE1, name: 'Shell Tavern East', founding_id: null, group_id: null, host_account_id: HE, status: 'active', slug: 'east' },
    { id: VE2, name: 'Shell Arms Late', founding_id: null, group_id: null, host_account_id: null, status: 'active', slug: 'late' },
    { id: VF1, name: 'Shell Hotel Fore', founding_id: null, group_id: null, host_account_id: HF, status: 'active', slug: 'fore' },
    { id: VG1, name: 'Shell Inn Gee', founding_id: null, group_id: null, host_account_id: HG, status: 'active', slug: 'gee' },
    { id: VN1, name: 'Shell Bar None', founding_id: null, group_id: null, host_account_id: HN, status: 'active', slug: 'none' },
    { id: U(126), name: 'Paying Pub', founding_id: 'f-1', group_id: null, status: 'active', slug: 'pay' }];
  DB.vp_venue_staff = [];
  /* E: HQ's old bill_day 25 is on the row, and is not the bill day any more (its plan started on the 14th). */
  DB.vp_host_accounts = [
    { id: HE, auth_user_id: HOSTE, trading_name: 'Quiz Co E', contact_name: 'Eve', email: 'eve@quiz.example', mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: 25, src: 'hq', created_at: '2026-11-01T00:00:00Z' },
    { id: HF, auth_user_id: HOSTF, trading_name: 'Quiz Co F', contact_name: 'Fay', email: 'fay@quiz.example', mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z' },
    { id: HG, auth_user_id: HOSTG, trading_name: 'Quiz Co G', contact_name: 'Gus', email: 'gus@quiz.example', mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z' },
    { id: HN, auth_user_id: HOSTN, trading_name: 'Quiz Co N', contact_name: 'Ned', email: 'ned@quiz.example', mobile: null, status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z' }];
  DB.vp_host_accounts.forEach(function (h) { CARD_COLS.slice(0, 8).forEach(function (c) { h[c] = null; }); });
  DB.vp_host_venues = [
    { id: U(321), host_id: HE, venue_id: VE1, games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: 'active', started_at: bne('2026-12-14', 11) },
    { id: U(323), host_id: HF, venue_id: VF1, games: ['trivia'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: bne('2026-12-02', 11) },
    { id: U(324), host_id: HG, venue_id: VG1, games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: bne('2026-12-10', 11) },
    { id: U(325), host_id: HN, venue_id: VN1, games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' }];
  /* F and G were billed BY HAND before this change (calendar months): F for January, G for December, which reaches into its
     free month. These rows are never changed. */
  DB.vp_host_bills = [
    { id: U(601), host_id: HF, period_start: '2027-01-01', period_end: '2027-02-01', teams: 8, rate_cents: 250, amount_cents: 2000, method: 'manual', status: 'paid', reference: 'INV-F1',
      venues: [{ kind: 'month', venue_id: VF1, name: 'Shell Hotel Fore', team_count: 8, amount_cents: 2000 }], card_attempts: 0, stripe_invoice_id: null, paid_at: '2026-12-05T00:00:00Z' },
    { id: U(602), host_id: HG, period_start: '2026-12-01', period_end: '2027-01-01', teams: 4, rate_cents: 250, amount_cents: 1000, method: 'manual', status: 'recorded', reference: 'INV-G1',
      venues: [{ kind: 'month', venue_id: VG1, name: 'Shell Inn Gee', team_count: 4, amount_cents: 1000 }], card_attempts: 0, stripe_invoice_id: null }];
  DB.vp_host_brands = []; DB.vp_admin_audit = [];
  DB.vp_host_events = [U(401), U(402)].map(function (id, i) { return { id: id, host_id: [HE, HF][i], action: 'host_terms_accepted', detail: { accepted_at: '2026-12-01T00:00:00Z' }, at: '2026-12-01T00:00:00Z' }; });
  // the link rows, so a catch-up count at link is found
  DB.vp_host_venues.forEach(function (l, i) { DB.vp_host_events.push({ id: U(800 + i), host_id: l.host_id, venue_id: l.venue_id, action: 'host_venue_linked', detail: { link_id: l.id, row: { team_count: l.team_count } }, at: l.started_at }); });
  // When each plan started (HQ's "billing on"): E 14 Dec, F 2 Dec, G 10 Dec. N has none on its trail.
  planOn(1, HE, '2026-12-14'); planOn(2, HF, '2026-12-02'); planOn(3, HG, '2026-12-10');
}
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
function live(id) { return bills(id).filter(function (b) { return b.status !== 'void'; }); }
function invs() { return Object.keys(ST.invoices).map(function (k) { return ST.invoices[k]; }); }
async function hook(event) { await vpaHandleStripeEvent(ENV, event); }
async function addCard(login, hostId, noStart) {
  var r = await call('/host-plan/card-link', {}, login);
  var s = ST.sessions[Object.keys(ST.sessions).filter(function (k) { return ST.sessions[k].url === r.body.card_url; })[0]];
  var done = completeSession(s);
  await hook(done.event);
  if (!noStart) await call('/admin/host-plan/card-start', { host_id: hostId, period_start: (await vphNextBillFor(ENV, hostId, Date.now())).ps }, ADMIN);
  return done.pm;
}
function addD(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
/* Every venue-day the host's live bills charge, counted: a day on two bills is the bug. */
function dayCounts(id) {
  var c = {};
  live(id).forEach(function (b) { (b.venues || []).forEach(function (x) {
    if (x.kind !== 'month' && x.kind !== 'part_month') return;
    var from = x.kind === 'part_month' ? x.from : (x.from || b.period_start), to = x.kind === 'part_month' ? x.to : (x.to || b.period_end);   // a folded short line says its own end
    for (var d = from; d < to; d = addD(d, 1)) { var k = x.venue_id + ' ' + d; c[k] = (c[k] || 0) + 1; }
  }); });
  return c;
}
function twice(id) { var c = dayCounts(id); return Object.keys(c).filter(function (k) { return c[k] > 1; }); }
function freeDays(id, from, to) { var c = dayCounts(id); return Object.keys(c).filter(function (k) { var d = k.split(' ')[1]; return d >= from && d < to; }); }

(async function () {
  /* ======================================================================================================== */
  section('A. THE FREE FIRST MONTH: a plan that started on 14 Dec is billed nothing for 14 Dec to 13 Jan, by hand or by card');
  world(null);
  var pv = await call('/admin/host-plan/bill-preview', { host_id: HE }, ADMIN);
  check('FM1 on 20 Dec the next bill for a host whose plan started on 14 Dec is 14 January to 13 February 2027 ($25.00), bill day the 14th (HQ\'s old bill_day 25 is not read)',
    pv.status === 200 && pv.body.period_start === '2027-01-14' && pv.body.period_end === '2027-02-14' && pv.body.bill_day === 14 && pv.body.free_until === '2027-01-14' &&
    pv.body.plan_start === '2026-12-14' && pv.body.period_words === '14 January to 13 February 2027' && pv.body.total_cents === 2500, pv.body);
  var rDec = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 2500 }, ADMIN);
  var rJan = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2027-01-01', period_end: '2027-02-01', amount_cents: 2500 }, ADMIN);
  var pJan = await call('/admin/host-plan/bill-preview', { host_id: HE, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('FM2 HQ\'s hand bill can never cover the free month: December and January as calendar months are refused (400, naming the bill that can be made), nothing recorded',
    rDec.status === 400 && rJan.status === 400 && pJan.status === 400 && /14 January to 13 February 2027/.test(rJan.body.error) && /free \(to the end of 13 January 2027\)/.test(rJan.body.error) && bills(HE).length === 0, [rDec, rJan]);
  var rOk = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2027-01-14', period_end: '2027-02-14', amount_cents: 2500 }, ADMIN);
  check('FM3 the bill from the end of the free month records ahead (on 20 Dec), and no bill covers a day before 14 Jan',
    rOk.status === 200 && live(HE).length === 1 && live(HE)[0].period_start === '2027-01-14' && freeDays(HE, '2026-12-14', '2027-01-14').length === 0, rOk.body);
  // The card path, on its own host world.
  world('charge');
  var pmE = await addCard(HOSTE, HE);
  var free = [];
  for (var fd of ['2026-12-14', '2026-12-20', '2027-01-01', '2027-01-13']) { at(bne(fd, 10)); var sw = await vphCardChargeSweep(ENV, Date.now()); free.push(sw.charged.length); }
  check('FM4 the card sweep charges nothing all through the free month (14 Dec, 20 Dec, 1 Jan, 13 Jan), card and HQ\'s yes on file',
    !!pmE && host(HE).card_pm_id === pmE && ev('host_card_start', HE).length === 1 && ev('host_card_start', HE)[0].detail.period_start === '2027-01-14' && free.join() === '0,0,0,0' && bills(HE).length === 0 && invs().length === 0, [free, ev('host_card_start', HE)]);
  at(bne('2027-01-14', 10));
  var s14 = await vphCardChargeSweep(ENV, Date.now());
  var b14 = bills(HE)[0], i14 = invs()[0];
  check('FM5 on 14 Jan, its bill day after the free month, ONE card bill for 14 January to 13 February 2027 ($25.00), paid; the invoice names the period',
    s14.charged.length === 1 && bills(HE).length === 1 && b14.method === 'card' && b14.period_start === '2027-01-14' && b14.period_end === '2027-02-14' && b14.amount_cents === 2500 && b14.status === 'paid' &&
    i14.lines.length === 1 && i14.lines[0].description === 'Shell Tavern East: 10 teams at $2.50, 14 January to 13 February 2027' && i14.description === 'venueplay host plan, 14 January to 13 February 2027', [s14, b14, i14 && i14.lines]);
  var mid = [];
  for (var md of ['2027-01-15', '2027-01-31', '2027-02-01', '2027-02-13']) { at(bne(md, 10)); mid.push((await vphCardChargeSweep(ENV, Date.now())).charged.length); }
  at(bne('2027-02-14', 10)); var s214 = await vphCardChargeSweep(ENV, Date.now());
  check('FM6 nothing between (15 Jan to 13 Feb, the 1st included); on 14 Feb the next month ahead, 14 February to 13 March',
    mid.join() === '0,0,0,0' && s214.charged.length === 1 && bills(HE).length === 2 && bills(HE)[1].period_start === '2027-02-14' && bills(HE)[1].period_end === '2027-03-14' && twice(HE).length === 0, [mid, bills(HE).map(function (b) { return b.period_start + '..' + b.period_end; })]);

  /* ======================================================================================================== */
  section('B. THE BILL DAY: the day the plan started, every month; 29th to 31st as Stripe does for a venue');
  function seq(start, today, n) { var out = [], last = null; for (var i = 0; i < n; i++) { var nb = vphNextBill(start, last, today); out.push(nb.ps + '>' + nb.pe); last = nb.pe; today = nb.ps; } return out; }
  var n31 = vphNextBill('2027-01-31', null, '2027-02-20');
  check('FM7 a plan started on 31 Jan 2027: free to the end of 27 Feb, then billed on the 28th, the 31st, the 30th, the 31st (the last day of a shorter month)',
    n31.free_until === '2027-02-28' && seq('2027-01-31', '2027-02-20', 4).join() === '2027-02-28>2027-03-31,2027-03-31>2027-04-30,2027-04-30>2027-05-31,2027-05-31>2027-06-30', seq('2027-01-31', '2027-02-20', 4));
  check('FM8 a 30 Jan start (28 Feb, then 30 Mar), a 29 Jan 2028 start (29 Feb in a leap year), a 31 Dec start (31 Jan, 28 Feb, 31 Mar) and a 1st (the 1st)',
    seq('2027-01-30', '2027-02-10', 2).join() === '2027-02-28>2027-03-30,2027-03-30>2027-04-30' && seq('2028-01-29', '2028-02-10', 2).join() === '2028-02-29>2028-03-29,2028-03-29>2028-04-29' &&
    seq('2026-12-31', '2027-01-10', 3).join() === '2027-01-31>2027-02-28,2027-02-28>2027-03-31,2027-03-31>2027-04-30' && seq('2026-12-01', '2026-12-20', 2).join() === '2027-01-01>2027-02-01,2027-02-01>2027-03-01',
    [seq('2027-01-30', '2027-02-10', 2), seq('2028-01-29', '2028-02-10', 2), seq('2026-12-31', '2027-01-10', 3)]);
  var nMid = vphNextBill('2026-12-14', null, '2026-12-14'), nNext = vphNextBill('2026-12-14', '2027-02-14', '2027-01-20'), nAhead = vphNextBill('2026-12-14', '2027-03-14', '2027-01-20');
  check('FM9 a mid-month start: made ahead from the bill day before it (14 Dec for 14 Jan; 20 Jan for 14 Feb), never two ahead (with 14 Feb to 13 Mar billed on 20 Jan, 14 Mar waits for 14 Feb)',
    nMid.ps === '2027-01-14' && nMid.billable === true && nMid.due === false && nNext.ps === '2027-02-14' && nNext.billable === true && nAhead.ps === '2027-03-14' && nAhead.billable === false && nAhead.from === '2027-02-14' &&
    vphNextBill('2026-12-14', '2027-03-14', '2027-02-14').billable === true, [nMid, nNext, nAhead]);
  // Late: the sweep could not run on the bill day; a venue linked after the period started is billed from its own day.
  world('charge');
  await addCard(HOSTE, HE);
  DB.vp_host_venues.push({ id: U(322), host_id: HE, venue_id: VE2, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: bne('2027-01-15', 11) });
  DB.vp_host_events.push({ id: U(809), host_id: HE, venue_id: VE2, action: 'host_venue_linked', detail: { link_id: U(322), row: { team_count: 6 } }, at: bne('2027-01-15', 11) });
  at(bne('2027-01-16', 10));
  var sLate = await vphCardChargeSweep(ENV, Date.now());
  var bl = bills(HE)[0] || {}, late = (bl.venues || []).filter(function (x) { return x.venue_id === VE2; })[0] || {};
  check('FM10 two days late (16 Jan): the period that started on 14 Jan is still charged once; a venue linked on 15 Jan pays from 15 Jan only (30 of 31 days, 6 x $2.50 x 30 / 31 = $14.52)',
    sLate.charged.length === 1 && bills(HE).length === 1 && bl.period_start === '2027-01-14' && late.from === '2027-01-15' && late.days === 30 && late.of_days === 31 && late.amount_cents === 1452 && bl.amount_cents === 2500 + 1452, bl);
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-01-17', 10)); sent.length = 0;
  var sGone = await vphCardChargeSweep(ENV, Date.now());
  var nc = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); });
  check('FM11 three days late (17 Jan) it is missed, never charged: HQ is told once (HOST NOT CHARGED, the period named), and the next bill is 14 February',
    sGone.charged.length === 0 && bills(HE).length === 0 && nc.length === 1 && /14 January to 13 February 2027/.test(nc[0].subject) && ev('host_card_missed', HE).length === 1 && ev('host_card_missed', HE)[0].detail.period_start === '2027-01-14' &&
    (await vphNextBillFor(ENV, HE, Date.now())).ps === '2027-02-14', [sGone, nc.map(function (m) { return m.subject; })]);

  /* ======================================================================================================== */
  section('C. HOSTS BILLED BY HAND BEFORE: nothing made is changed or refunded, no day twice');
  world('charge');
  var fBefore = JSON.stringify(bills(HF)), gBefore = JSON.stringify(bills(HG));
  at(bne('2027-01-20', 10));
  var pF = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN);
  var fl = (pF.body.venues || [])[0] || {};
  check('FM12 F (plan started 2 Dec, January billed by hand 1st to 1st): the next bill runs from where it ends, 1 February, to its bill day, the 2nd: one day, worked out by the day (8 x $2.50 x 1 / 31 = $0.65)',
    pF.status === 200 && pF.body.period_start === '2027-02-01' && pF.body.period_end === '2027-02-02' && pF.body.bill_day === 2 && fl.days === 1 && fl.of_days === 31 && fl.amount_cents === 65 && pF.body.total_cents === 65, pF.body);
  var rF = await call('/admin/host-plan/bill-record', { host_id: HF, period_start: '2027-02-01', period_end: '2027-02-02', amount_cents: 65 }, ADMIN);
  var pF2 = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN);
  check('FM13 ...then its bill day from then on (2 February to 1 March, $20.00), and the January bill made by hand is exactly as it was (never changed, never refunded, no Stripe call)',
    rF.status === 200 && pF2.status === 200 && pF2.body.period_start === '2027-02-02' && pF2.body.period_end === '2027-03-02' && pF2.body.total_cents === 2000 &&
    JSON.stringify(bills(HF).filter(function (b) { return b.id === U(601); })) === JSON.stringify(JSON.parse(fBefore)) && ST.calls.length === 0 && twice(HF).length === 0, [pF2.body, bills(HF)]);
  at(bne('2026-12-20', 10));
  var pG = await call('/admin/host-plan/bill-preview', { host_id: HG }, ADMIN);
  check('FM14 G (plan started 10 Dec, December billed by hand, reaching into its free month): that bill stays as made, and the next bill starts at the end of the free month (10 Jan), never 1 to 9 Jan',
    pG.status === 200 && pG.body.period_start === '2027-01-10' && pG.body.period_end === '2027-02-10' && pG.body.total_cents === 1000 && JSON.stringify(bills(HG)) === gBefore && (pG.body.part_month || []).length === 0, pG.body);
  // A catch-up line off a hand bill never reaches back into the free month: F's second pub, linked on 20 Dec (inside F's free
  // month, which ends 1 Jan... the end of 1 Jan: F started on 2 Dec) and not on the January hand bill.
  world(null);
  DB.vp_venues.push({ id: U(127), name: 'Shell Two Fore', founding_id: null, group_id: null, host_account_id: HF, status: 'active', slug: 'fore2' });
  DB.vp_host_venues.push({ id: U(326), host_id: HF, venue_id: U(127), games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: bne('2026-12-20', 11) });
  DB.vp_host_events.push({ id: U(810), host_id: HF, venue_id: U(127), action: 'host_venue_linked', detail: { link_id: U(326), row: { team_count: 6 } }, at: bne('2026-12-20', 11) });
  at(bne('2027-01-20', 10));
  var pF3 = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN);
  var cu = (pF3.body.part_month || [])[0] || {};
  check('FM25 the catch-up for a pub linked in the free month and not on the hand bill starts when the free month ends (2 to 31 January, 30 of 31 days, $14.52), never 1 January',
    pF3.status === 200 && (pF3.body.part_month || []).length === 1 && cu.from === '2027-01-02' && cu.to === '2027-02-01' && cu.days === 30 && cu.of_days === 31 && cu.amount_cents === 1452, pF3.body.part_month);
  world('charge');
  check('FM15 a plan start that is not on the trail is never guessed: HQ\'s preview is refused (409, words) and the card sweep holds it, no bill',
    await (async function () {
      var pN = await call('/admin/host-plan/bill-preview', { host_id: HN }, ADMIN);
      Object.assign(host(HN), { stripe_customer_id: 'cus_N', card_pm_id: 'pm_N', card_last4: '4242', card_added_at: '2026-12-01T00:00:00Z', card_added_by: HOSTN });
      at(bne('2027-01-01', 10)); var sN = await vphCardChargeSweep(ENV, Date.now());
      return pN.status === 409 && pN.body.code === 'no_plan_start' && /not on record/.test(pN.body.error) && bills(HN).length === 0 && sN.held.some(function (x) { return x.host_id === HN && /not on record/.test(x.why); });
    })());

  /* ======================================================================================================== */
  section('D. A DISPUTE ON A HOST\'S CARD CHARGE COMES TO US; THE HOST IS NEVER PAUSED');
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-01-14', 10)); await vphCardChargeSweep(ENV, Date.now());
  var dInv = invs()[0], dCus = host(HE).stripe_customer_id;
  ST.charges.ch_HOST1 = { id: 'ch_HOST1', customer: dCus, invoice: dInv.id };
  var hostBefore = JSON.stringify(host(HE)), billsBefore = JSON.stringify(bills(HE));
  sent.length = 0; LOG = [];
  var dEvt = { id: 'evt_d1', type: 'charge.dispute.created', data: { object: { id: 'dp_HOST1', charge: 'ch_HOST1', amount: 2500, reason: 'fraudulent', status: 'needs_response', evidence_details: { due_by: 1800000000 } } } };
  await hook(dEvt);
  var dRow = ev('host_card_disputed', HE), dAud = DB.vp_admin_audit.filter(function (r) { return r.action === 'payment_disputed'; }), dMail = sent.filter(function (m) { return /HOST CARD DISPUTED/.test(m.subject); });
  check('FM16 written for HQ: a host_card_disputed row on the host\'s trail (amount, reason, the dispute), a payment_disputed audit row against host:<id> (as a venue\'s), and accounts@ is emailed',
    dRow.length === 1 && dRow[0].detail.dispute === 'dp_HOST1' && dRow[0].detail.amount === '$25.00' && dRow[0].detail.reason === 'fraudulent' && dAud.length === 1 && dAud[0].target === 'host:' + HE &&
    dMail.length === 1 && dMail[0].to[0] === 'accounts@venueplay.com.au' && /Quiz Co E/.test(dMail[0].subject) && /NOT been paused/.test(dMail[0].html), [dRow, dAud, sent.map(function (m) { return m.subject; })]);
  check('FM17 the host is NOT paused: its row (status, nonpayment pause) and every bill are exactly as before, and nothing is written to either',
    JSON.stringify(host(HE)) === hostBefore && JSON.stringify(bills(HE)) === billsBefore && host(HE).status === 'active' && !LOG.some(function (l) { return l.method === 'PATCH' && /vp_host_(accounts|bills)/.test(l.url); }), host(HE));
  await hook(dEvt);
  check('FM18 Stripe sending the same event again writes nothing more (one trail row, one audit row, one email)',
    ev('host_card_disputed', HE).length === 1 && DB.vp_admin_audit.filter(function (r) { return r.action === 'payment_disputed'; }).length === 1 && sent.filter(function (m) { return /HOST CARD DISPUTED/.test(m.subject); }).length === 1);
  await hook({ id: 'evt_d2', type: 'charge.dispute.closed', data: { object: { id: 'dp_HOST1', charge: 'ch_HOST1', amount: 2500, reason: 'fraudulent', status: 'lost' } } });
  var lst = await call('/admin/host-plan/list', {}, ADMIN), lh = (lst.body.hosts || []).filter(function (h) { return h.id === HE; })[0] || {};
  var dl = ((lh.card_billing || {}).disputes || [])[0] || {};
  check('FM19 closed (lost): written, the host still untouched, and HQ > Hosts lists the dispute with its outcome',
    ev('host_card_dispute_closed', HE).length === 1 && JSON.stringify(host(HE)) === hostBefore && dl.dispute === 'dp_HOST1' && dl.closed === true && dl.status === 'lost' && dl.amount === '$25.00', lh.card_billing);
  sent.length = 0;
  await hook({ id: 'evt_v', type: 'charge.dispute.created', data: { object: { id: 'dp_V1', customer: 'cus_VENUE1', amount: 3000, reason: 'general', status: 'needs_response' } } });
  var vAud = DB.vp_admin_audit.filter(function (r) { return r.action === 'payment_disputed' && r.target === 'account:f-1'; });
  check('FM20 a venue\'s dispute goes where it always went (its account), with no host row and no host email',
    vAud.length === 1 && ev('host_card_disputed').length === 1 && !sent.some(function (m) { return /HOST CARD/.test(m.subject); }), vAud);

  /* ======================================================================================================== */
  section('E. THE WORDS SAY THE TRUE DAY; NO BILL DAY BY HAND');
  world('charge');
  await addCard(HOSTE, HE);
  var me = await call('/host-plan/me', {}, HOSTE);
  check('FM21 the host page is told the bill day (14) and the first day charged for (14 Jan), never a fixed 20th',
    me.status === 200 && me.body.card_billing.bill_day === 14 && me.body.card_billing.free_until === '2027-01-14' && me.body.card_billing.next_bill.period_start === '2027-01-14', me.body.card_billing);
  var PAGE = readFile('venueplay/app/host-plan.html'), HQSRC = readFile('venueplay/app/vp-hosts-hq.js'), SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('FM22 the host page words name the Worker\'s day ("on {day} of each month", the 29th to 31st saying the last day of a shorter month), and say the first month is free',
    /Your first month is free/.test(PAGE) && /we charge your card on \{day\} of each month for the month ahead/.test(PAGE) && PAGE.indexOf('on the {day}') < 0 && /function billDayWords\(d\)\{ return "the " \+ nth\(d\) \+ \(d > 28 \? " \(the last day of a shorter month\)" : ""\); \}/.test(PAGE) && PAGE.indexOf('bill_day || 20') < 0 &&
    vphBillDayWords(14) === 'the 14th of each month' && vphBillDayWords(31) === 'the 31st of each month (the last day of a shorter month)' && SRC.indexOf('VPH_CARD_BILL_DAY') < 0);
  var l = await call('/admin/host-plan/list', {}, ADMIN), le = (l.body.hosts || []).filter(function (h) { return h.id === HE; })[0] || {};
  check('FM23 HQ > Hosts shows when the plan started, the free month, the bill day and the next bill, and fills the period boxes with it',
    le.billing && le.billing.plan_start === '2026-12-14' && le.billing.bill_day === 14 && le.billing.next.period_start === '2027-01-14' && le.billing.next.words === '14 January to 13 February 2027' &&
    /termsLine\(h\) \+ billingLine\(h\) \+ cardLine\(h\)/.test(HQSRC) && /" · billed on " \+ esc\(b\.bill_day_words \|\| ""\)/.test(HQSRC) && /aria-label="Period start"' \+ \(nextStart\(h\) \? ' value="' \+ esc\(nextStart\(h\)\)/.test(HQSRC), le.billing);
  var bd = await call('/admin/host-plan/host-save', { id: HE, bill_day: 5 }, ADMIN), bd0 = await call('/admin/host-plan/host-save', { id: HE, bill_day: null }, ADMIN);
  check('FM24 HQ can no longer set a host\'s bill day by hand (400, words, nothing changed); clearing the old one is allowed',
    bd.status === 400 && /day of the month their host plan started/.test(bd.body.error) && bd0.status === 200 && host(HE).bill_day === null, [bd, bd0.status]);

  /* ======================================================================================================== */
  section('F. REVIEW 13 DEC (M1, M2, S1, S3, S5, N2, N5)');
  // M1: a pub linked during F's 1 to 2 Feb short bill pays 1/31 of a month for that day on the 2 Feb bill, never a whole month.
  world(null);
  at(bne('2027-01-20', 10));
  await call('/admin/host-plan/bill-record', { host_id: HF, period_start: '2027-02-01', period_end: '2027-02-02', amount_cents: 65 }, ADMIN);
  DB.vp_venues.push({ id: U(128), name: 'Shell Pub Bee', founding_id: null, group_id: null, host_account_id: HF, status: 'active', slug: 'bee' });
  DB.vp_host_venues.push({ id: U(327), host_id: HF, venue_id: U(128), games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: bne('2027-02-01', 15) });
  DB.vp_host_events.push({ id: U(811), host_id: HF, venue_id: U(128), action: 'host_venue_linked', detail: { link_id: U(327), row: { team_count: 6 } }, at: bne('2027-02-01', 15) });
  at(bne('2027-02-01', 16));
  var pM1 = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN), m1 = ((pM1.body.part_month || [])[0]) || {};
  check('FM26 (M1) a pub linked on 1 Feb, during the 1 to 2 Feb short bill, pays 1 of 31 days (6 x $2.50 / 31 = $0.48) on the 2 Feb bill, not a whole month',
    pM1.status === 200 && pM1.body.period_start === '2027-02-02' && m1.from === '2027-02-01' && m1.to === '2027-02-02' && m1.days === 1 && m1.of_days === 31 && m1.amount_cents === 48, pM1.body.part_month);
  // S3: a short bill under the card minimum is folded into the next bill (one card charge), no day lost or doubled.
  world('charge');
  DB.vp_host_venues.filter(function (l) { return l.venue_id === VF1; })[0].team_count = 1;
  await addCard(HOSTF, HF);
  at(bne('2027-02-01', 10));
  var sF = await vphCardChargeSweep(ENV, Date.now()), fb = bills(HF).filter(function (b) { return b.method === 'card'; })[0] || {}, fi = invs()[0] || { lines: [] };
  check('FM27 (S3) 1 team for the 1 day short bill ($0.08, under the $0.50 a card can be charged) is folded: ONE card charge, 1 February to 1 March, $0.08 + $2.50, two lines saying their days',
    sF.charged.length === 1 && fb.period_start === '2027-02-01' && fb.period_end === '2027-03-02' && fb.amount_cents === 258 && invs().length === 1 && fi.lines.length === 2 &&
    fi.lines[0].amount === 8 && fi.lines[0].description === 'Shell Hotel Fore: 1 team at $2.50, 1 February 2027 (1 of 31 days)' && fi.lines[1].amount === 250 && fi.lines[1].description === 'Shell Hotel Fore: 1 team at $2.50, 2 February to 1 March 2027' &&
    twice(HF).length === 0 && (await vphNextBillFor(ENV, HF, Date.now())).ps === '2027-03-02', [fi.lines.map(function (l) { return l.amount + ' ' + l.description; }), twice(HF), invs().length]);
  // M2: every missed period is told, not only the first.
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-01-17', 10)); sent.length = 0; await vphCardChargeSweep(ENV, Date.now());
  var m2a = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); }).length;
  at(bne('2027-02-17', 10)); sent.length = 0; await vphCardChargeSweep(ENV, Date.now()); await vphCardChargeSweep(ENV, Date.now());
  var m2b = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); });
  check('FM28 (M2) the second missed period in a row is told too (14 Feb to 13 Mar on 17 Feb): its own trail row and email, once',
    m2a === 1 && m2b.length === 1 && /14 February to 13 March 2027/.test(m2b[0].subject) && ev('host_card_missed', HE).length === 2 && ev('host_card_missed', HE)[1].detail.period_start === '2027-02-14', [m2a, m2b.map(function (m) { return m.subject; }), ev('host_card_missed', HE).map(function (e) { return e.detail.period_start; })]);
  // S1: a card bill stuck at recorded is told once and never stalls the host's later bills.
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-01-14', 10)); ST.FAIL['POST invoices/[^/]+/finalize'] = 1; await vphCardChargeSweep(ENV, Date.now());
  var stuck = bills(HE)[0]; ST.invoices[stuck.stripe_invoice_id].total = 1;   // the draft no longer adds up to the bill
  at(bne('2027-01-14', 11)); sent.length = 0; await vphCardChargeSweep(ENV, Date.now()); at(bne('2027-01-14', 12)); await vphCardChargeSweep(ENV, Date.now());
  var stuckMail = sent.filter(function (m) { return /HOST CARD BILL STUCK/.test(m.subject); }).length;
  at(bne('2027-02-14', 10)); var sFeb = await vphCardChargeSweep(ENV, Date.now());
  check('FM29 (S1) a card bill that cannot be finished is told once (HOST CARD BILL STUCK) and the next bill (14 February) is still charged',
    stuck.status === 'recorded' && stuckMail === 1 && ev('host_card_stuck', HE).length === 1 && sFeb.charged.length === 1 && bills(HE).some(function (b) { return b.period_start === '2027-02-14' && b.status === 'paid'; }), [stuckMail, sFeb, bills(HE).map(function (b) { return b.period_start + ' ' + b.status; })]);
  // S5: a hand-billed host whose bill day passes with no bill: HQ is told once per period.
  world(null);
  at(bne('2027-01-13', 10)); sent.length = 0;
  var hm1 = await vphHandMissedSweep(ENV, Date.now()), hm2 = await vphHandMissedSweep(ENV, Date.now());
  var hmm = sent.filter(function (m) { return /HOST NOT BILLED/.test(m.subject); });
  check('FM30 (S5) G (billed by hand, bill day the 10th) has no bill for 10 January by 13 Jan: one host_bill_missed row and one HOST NOT BILLED email, once; E, F and N are not told',
    hm1.missed.length === 1 && hm1.missed[0] === HG && hm2.missed.length === 0 && hmm.length === 1 && /Quiz Co G/.test(hmm[0].subject) && /10 January to 9 February 2027/.test(hmm[0].subject) &&
    ev('host_bill_missed').length === 1 && ev('host_bill_missed')[0].detail.period_start === '2027-01-10', [hm1, hm2, hmm.map(function (m) { return m.subject; })]);
  // N5: the dispute trail write failing still tells accounts@ (and says so).
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-01-14', 10)); await vphCardChargeSweep(ENV, Date.now());
  ST.charges.ch_HOST2 = { id: 'ch_HOST2', customer: host(HE).stripe_customer_id };
  sent.length = 0; FAILPOST.vp_host_events = true;
  await hook({ id: 'evt_d9', type: 'charge.dispute.created', data: { object: { id: 'dp_HOST2', charge: 'ch_HOST2', amount: 2500, reason: 'fraudulent', status: 'needs_response' } } });
  FAILPOST = {};
  var n5 = sent.filter(function (m) { return /HOST CARD DISPUTED/.test(m.subject); });
  check('FM31 (N5) the host\'s trail row failing does not lose the dispute: the audit row and the accounts@ email still go, saying HQ > Hosts will not show it',
    n5.length === 1 && /could not be written on the host/.test(n5[0].html) && DB.vp_admin_audit.some(function (r) { return r.action === 'payment_disputed' && r.target === 'host:' + HE; }) && host(HE).status === 'active', sent.map(function (m) { return m.subject; }));
  check('FM33 (S5) the hand-billed missed-bill check rides the hourly trigger, in its own try, right after the card sweep',
    SRC.indexOf("    try { await vphCardChargeSweep(env, Date.now()); } catch (e12) { /* the next tick looks again */ }\n    try { await vphHandMissedSweep(env, Date.now()); } catch (e13)") > 0);
  check('FM32 (N2) HQ\'s "card billing from" names the real day (dayWords), not only a month', /" · card billing from " \+ esc\(dayWords\(cb\.started_from\) \|\| monthName\(cb\.started_from\)\)/.test(HQSRC));

  /* ======================================================================================================== */
  section('G. REVIEW ROUND 2 (R2-M1, R2-S1, R2-S2, the NITs, the deploy floor)');
  // R2-M1: a cause that repeats (every invoice reads back not the bill): January AND February stuck: both told, both retried.
  world('charge');
  await addCard(HOSTE, HE); ST.TOTAL_OFF = 7; sent.length = 0;
  for (var hr of [10, 11]) { at(bne('2027-01-14', hr)); await vphCardChargeSweep(ENV, Date.now()); }
  at(bne('2027-02-14', 10)); await vphCardChargeSweep(ENV, Date.now());
  var febTold = sent.filter(function (m) { return /HOST CARD BILL STUCK.*14 February/.test(m.subject); }).length, callsAt = ST.calls.length;
  for (var hr2 of [11, 12]) { at(bne('2027-02-14', hr2)); await vphCardChargeSweep(ENV, Date.now()); }
  var febBill = bills(HE).filter(function (b) { return b.period_start === '2027-02-14'; })[0] || {};
  var febRetries = ST.calls.slice(callsAt).filter(function (c) { return c.method === 'GET' && c.path === 'invoices/' + febBill.stripe_invoice_id; }).length;
  var stuck2 = sent.filter(function (m) { return /HOST CARD BILL STUCK/.test(m.subject); });
  check('FM34 (R2-M1) two stuck card bills (14 Jan and 14 Feb): each is told once (two emails, two host_card_stuck rows), neither charged twice',
    stuck2.length === 2 && /14 January to 13 February 2027/.test(stuck2[0].subject) && /14 February to 13 March 2027/.test(stuck2[1].subject) && ev('host_card_stuck', HE).length === 2 &&
    bills(HE).length === 2 && bills(HE).every(function (b) { return b.status === 'recorded'; }), [stuck2.map(function (m) { return m.subject; }), bills(HE).map(function (b) { return b.period_start + ' ' + b.status; })]);
  check('FM40 (R2-M1) the second stuck bill is told the hour it is made, and every stuck bill (not only the oldest) is tried again each hour',
    febTold === 1 && !!febBill.stripe_invoice_id && febRetries >= 2, [febTold, febRetries]);
  check('FM36 (R2-S2) the stuck email gives the real last day to bill it again (14 Jan + 2 days), never "record it by hand" as if always possible',
    stuck2.length >= 1 && /by the end of 16 January 2027 \(Brisbane\)/.test(stuck2[0].html) && /After that it can no longer be billed/.test(stuck2[0].html), stuck2[0] && stuck2[0].html.slice(0, 600));
  ST.TOTAL_OFF = 0;
  // R2-S1: a card on file but HQ never pressed Start card billing: still a hand bill, so its missed bill day is told.
  world('charge');
  await addCard(HOSTE, HE, true);
  at(bne('2027-01-17', 10)); sent.length = 0;
  await vphCardChargeSweep(ENV, Date.now()); var hs1 = await vphHandMissedSweep(ENV, Date.now());
  var nb1 = sent.filter(function (m) { return /HOST NOT BILLED: Quiz Co E/.test(m.subject); }), nc1 = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); });
  await call('/admin/host-plan/card-start', { host_id: HE, period_start: (await vphNextBillFor(ENV, HE, Date.now())).ps }, ADMIN);
  at(bne('2027-02-17', 10)); sent.length = 0;
  await vphCardChargeSweep(ENV, Date.now()); await vphHandMissedSweep(ENV, Date.now());
  var nb2 = sent.filter(function (m) { return /HOST NOT BILLED: Quiz Co E/.test(m.subject); }), nc2 = sent.filter(function (m) { return /HOST NOT CHARGED/.test(m.subject); });
  check('FM35 (R2-S1) a host with a card HQ never started: its missed 14 Jan is told by the hand check (HOST NOT BILLED), not lost; once HQ starts the card, 14 Feb is the card sweep\'s (HOST NOT CHARGED) and the hand check says nothing',
    hs1.missed.indexOf(HE) >= 0 && nb1.length === 1 && /Quiz Co E/.test(nb1[0].subject) && nc1.length === 0 && nc2.length === 1 && /14 February to 13 March 2027/.test(nc2[0].subject) && nb2.length === 0,
    [nb1.map(function (m) { return m.subject; }), nc1.length, nc2.map(function (m) { return m.subject; }), nb2.map(function (m) { return m.subject; })]);
  // NIT: the hand rows say they are the hand check's, not the card's.
  var hrow = ev('host_bill_missed', HE)[0] || {};
  check('FM37 (NIT) a missed hand bill\'s trail row is labelled as the hand billing check, not "automatic (card)"', hrow.actor_label === 'automatic (hand billing check)', hrow);
  // NIT: a later row write failing still emails the periods already written.
  world(null);
  at(bne('2027-02-13', 10)); sent.length = 0; FAILAFTER.vp_host_events = 4;   // E's one row and F's two, then G's first: G's second fails
  var pw1 = await vphHandMissedSweep(ENV, Date.now()); FAILAFTER = {};
  var pm1 = sent.filter(function (m) { return /HOST NOT BILLED: Quiz Co G/.test(m.subject); });
  sent.length = 0; await vphHandMissedSweep(ENV, Date.now());
  var pm2 = sent.filter(function (m) { return /HOST NOT BILLED: Quiz Co G/.test(m.subject); });
  check('FM38 (NIT) G misses 10 Jan and 10 Feb; the second row write fails: 10 Jan is still emailed at once, and 10 Feb is told the next hour (each once)',
    pm1.length === 1 && /10 January to 9 February 2027/.test(pm1[0].subject) && !/10 February/.test(pm1[0].subject) && pm2.length === 1 && /10 February to 9 March 2027/.test(pm2[0].subject) && !/10 January/.test(pm2[0].subject) &&
    ev('host_bill_missed', HG).length === 2, [pw1, pm1.map(function (m) { return m.subject; }), pm2.map(function (m) { return m.subject; })]);
  // Deploy floor: never a period before hand billing opened (30 Nov 2026).
  world(null);
  planOn(9, HN, '2026-09-01');   // N: switched on 1 Sep, never billed
  at(bne('2026-12-13', 10)); sent.length = 0;
  await vphHandMissedSweep(ENV, Date.now());
  var fl = ev('host_bill_missed', HN).map(function (e) { return e.detail.period_start; });
  check('FM39 (deploy) a host switched on 1 Sep and never billed is told only of periods from 30 Nov 2026 (December), never October or November',
    fl.join() === '2026-12-01' && sent.filter(function (m) { return /HOST NOT BILLED: Quiz Co N/.test(m.subject); }).length === 1, fl);

  /* ======================================================================================================== */
  section('H. REVIEW ROUND 3 (R3-S1, R3-N1)');
  // R3-S1: the host changes card after HQ was told: the other check never tells the same periods again.
  world('charge');
  await addCard(HOSTE, HE);
  at(bne('2027-02-17', 10)); sent.length = 0;
  await vphCardChargeSweep(ENV, Date.now()); await vphHandMissedSweep(ENV, Date.now());
  var told1 = sent.filter(function (m) { return /HOST NOT (CHARGED|BILLED): Quiz Co E/.test(m.subject); }).map(function (m) { return m.subject; });
  at(bne('2027-02-20', 10)); await addCard(HOSTE, HE, true);   // a new card: card_added_at is 20 Feb now
  sent.length = 0; await vphCardChargeSweep(ENV, Date.now()); await vphHandMissedSweep(ENV, Date.now());
  host(HE).card_pm_id = null; sent.length = 0; await vphHandMissedSweep(ENV, Date.now());   // and then no card at all
  var again = sent.filter(function (m) { return /HOST NOT (CHARGED|BILLED): Quiz Co E/.test(m.subject); });
  check('FM41 (R3-S1) 14 Jan and 14 Feb told once by the card sweep; the host then changes card (and later has none): the hand check never tells them again',
    told1.length === 1 && /HOST NOT CHARGED/.test(told1[0]) && /14 January to 13 February 2027; 14 February to 13 March 2027/.test(told1[0]) && again.length === 0 &&
    ev('host_bill_missed', HE).length === 0 && ev('host_card_missed', HE).length === 2, [told1, again.map(function (m) { return m.subject; })]);
  // R3-N1: two stuck bills retried every hour write one held row each, not one per hour.
  world('charge');
  await addCard(HOSTE, HE); ST.TOTAL_OFF = 7;
  at(bne('2027-01-14', 10)); await vphCardChargeSweep(ENV, Date.now());
  for (var h3 of [10, 11, 12, 13, 14]) { at(bne('2027-02-14', h3)); await vphCardChargeSweep(ENV, Date.now()); }
  ST.TOTAL_OFF = 0;
  var heldRows = ev('host_card_held', HE);
  check('FM42 (R3-N1) two stuck bills retried for five hours: one host_card_held row per bill (2), not a row each hour',
    bills(HE).length === 2 && heldRows.length === 2 && heldRows[0].detail.period_start !== heldRows[1].detail.period_start, heldRows.map(function (e) { return e.detail.period_start; }));

  /* ======================================================================================================== */
  section('I. A RAISE THEN A DECREASE ACROSS THE FREE MONTH END (break test 13 Dec S3 with the bill day, 14 Dec 2026)');
  function lineAt(b, v) { return ((b && b.venues) || []).filter(function (x) { return x.kind === 'month' && x.venue_id === v; })[0] || {}; }
  function linkOf(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
  async function noteOf(login, linkId) { var me = await call('/host-plan/me', {}, login); return ((me.body.venues || []).filter(function (v) { return v.link_id === linkId; })[0]) || {}; }
  world(null);   // E: plan started 14 Dec, linked 14 Dec at 10 teams; today 20 Dec, in its free month
  var iu = await call('/host-plan/venue-save', { link_id: U(321), team_count: 30 }, HOSTE);
  var idn = await call('/host-plan/venue-save', { link_id: U(321), team_count: 10 }, HOSTE);
  var iv1 = await noteOf(HOSTE, U(321));
  check('FM43 set-up: in the free month E raises 10 to 30 teams for a busy night and lowers to 10 next morning (10 waits); the host page is told the drop is one bill later (pending_after_next)',
    iu.status === 200 && idn.status === 200 && linkOf(U(321)).team_count === 30 && linkOf(U(321)).pending_team_count === 10 && iv1.pending_team_count === 10 && iv1.pending_after_next === true, [iu.body, idn.body, iv1]);
  var ip1 = await call('/admin/host-plan/bill-preview', { host_id: HE }, ADMIN);
  check('FM44 the first bill after the free month (14 January to 13 February 2027) uses the raised 30 teams ($75.00), not the 10 asked for after it',
    ip1.status === 200 && ip1.body.period_start === '2027-01-14' && lineAt(ip1.body, VE1).team_count === 30 && ip1.body.total_cents === 7500, [ip1.status, ip1.body.period_start, lineAt(ip1.body, VE1)]);
  var ir1 = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2027-01-14', period_end: '2027-02-14', amount_cents: 7500 }, ADMIN);
  var iv2 = await noteOf(HOSTE, U(321));
  check('FM45 recorded: the 10 still waits (the month paid at 30 keeps 30), and the host page now says it drops from the next bill (no pending_after_next)',
    ir1.status === 200 && linkOf(U(321)).team_count === 30 && linkOf(U(321)).pending_team_count === 10 && iv2.pending_team_count === 10 && iv2.pending_after_next === undefined, [ir1.body, linkOf(U(321)), iv2]);
  at(bne('2027-01-20', 10));
  var ip2 = await call('/admin/host-plan/bill-preview', { host_id: HE }, ADMIN);
  var iu2 = await call('/host-plan/venue-save', { link_id: U(321), team_count: 40 }, HOSTE);
  var idn2 = await call('/host-plan/venue-save', { link_id: U(321), team_count: 10 }, HOSTE);
  var ip3 = await call('/admin/host-plan/bill-preview', { host_id: HE }, ADMIN);
  check('FM46 the next bill (14 February to 13 March) is at the 10 that waited ($25.00); raised again to 40 and lowered to 10 before it is made, it uses 40 ($100.00)',
    ip2.status === 200 && ip2.body.period_start === '2027-02-14' && lineAt(ip2.body, VE1).team_count === 10 && ip2.body.total_cents === 2500 &&
    iu2.status === 200 && idn2.status === 200 && ip3.status === 200 && lineAt(ip3.body, VE1).team_count === 40 && ip3.body.total_cents === 10000, [lineAt(ip2.body, VE1), lineAt(ip3.body, VE1)]);
  var ir2 = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2027-02-14', period_end: '2027-03-14', amount_cents: 10000 }, ADMIN);
  at(bne('2027-02-20', 10));
  var ip4 = await call('/admin/host-plan/bill-preview', { host_id: HE }, ADMIN);
  var ir3 = await call('/admin/host-plan/bill-record', { host_id: HE, period_start: '2027-03-14', period_end: '2027-04-14', amount_cents: 2500 }, ADMIN);
  check('FM47 ...the bill after that (14 March to 13 April) drops to 10 ($25.00), and recording it applies the waiting 10; no day billed twice',
    ir2.status === 200 && ip4.status === 200 && ip4.body.period_start === '2027-03-14' && lineAt(ip4.body, VE1).team_count === 10 && ip4.body.total_cents === 2500 &&
    ir3.status === 200 && linkOf(U(321)).team_count === 10 && linkOf(U(321)).pending_team_count === null && twice(HE).length === 0, [lineAt(ip4.body, VE1), linkOf(U(321))]);
  // The card: the same raise in the free month is charged on the 14 Jan bill day; the drop comes on 14 Feb.
  world('charge');
  await addCard(HOSTE, HE);
  await call('/host-plan/venue-save', { link_id: U(321), team_count: 30 }, HOSTE);
  await call('/host-plan/venue-save', { link_id: U(321), team_count: 10 }, HOSTE);
  at(bne('2027-01-14', 10)); var ic1 = await vphCardChargeSweep(ENV, Date.now());
  var icb1 = bills(HE)[0] || {}, icl1 = CL(linkOf(U(321)));
  at(bne('2027-02-14', 10)); var ic2 = await vphCardChargeSweep(ENV, Date.now());
  var icb2 = bills(HE)[1] || {};
  check('FM48 by card: the 14 Jan charge is at the raised 30 teams ($75.00) and the 10 waits; the 14 Feb charge is at 10 ($25.00) and applies it',
    ic1.charged.length === 1 && icb1.amount_cents === 7500 && icl1.team_count === 30 && icl1.pending_team_count === 10 &&
    ic2.charged.length === 1 && icb2.period_start === '2027-02-14' && icb2.amount_cents === 2500 && linkOf(U(321)).team_count === 10 && linkOf(U(321)).pending_team_count === null,
    [ic1, icb1.amount_cents, icl1, ic2, icb2.amount_cents, linkOf(U(321))]);
  // A short bill folded into the next (F: January billed by hand at 1 team, bill day the 2nd): a raise lowered before it is on both parts.
  world(null);
  linkOf(U(323)).team_count = 1;
  bills(HF)[0].teams = 1; bills(HF)[0].amount_cents = 250; bills(HF)[0].venues[0].team_count = 1; bills(HF)[0].venues[0].amount_cents = 250;
  at(bne('2027-01-20', 10));
  await call('/host-plan/venue-save', { link_id: U(323), team_count: 3 }, HOSTF);
  await call('/host-plan/venue-save', { link_id: U(323), team_count: 1 }, HOSTF);
  var ipf = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN);
  var ifl = (ipf.body.venues || []).filter(function (x) { return x.kind === 'month'; });
  check('FM49 F raised 1 to 3 teams and lowered to 1 before its 1 to 2 Feb short bill ($0.24 at 3, under the card minimum): folded, BOTH parts at 3 ($0.24 + $7.50)',
    ipf.status === 200 && !!ipf.body.folded && ipf.body.period_end === '2027-03-02' && ifl.length === 2 && ifl[0].team_count === 3 && ifl[1].team_count === 3 && ipf.body.total_cents === 774, [ipf.status, ifl, ipf.body.total_cents]);
  var irf = await call('/admin/host-plan/bill-record', { host_id: HF, period_start: '2027-02-01', period_end: '2027-03-02', amount_cents: 774 }, ADMIN);
  at(bne('2027-02-20', 10));
  var ipf2 = await call('/admin/host-plan/bill-preview', { host_id: HF }, ADMIN);
  check('FM50 ...recorded, the 1 waits, and the next bill (2 March to 1 April) drops to 1 team ($2.50)',
    irf.status === 200 && linkOf(U(323)).team_count === 3 && linkOf(U(323)).pending_team_count === 1 && ipf2.status === 200 && ipf2.body.period_start === '2027-03-02' &&
    lineAt(ipf2.body, VF1).team_count === 1 && ipf2.body.total_cents === 250, [irf.body, linkOf(U(323)), lineAt(ipf2.body, VF1)]);
  check('FM51 the host page names the right bill: after a raise the drop is "from the bill after the next one we make", and says why; a plain decrease keeps "from the next bill we make"',
    PAGE.indexOf('(v.pending_after_next ? " from the bill after the next one we make (now " : " from the next bill we make (now ") + teams(v.team_count) + ")." +') >= 0 &&
    PAGE.indexOf('(v.pending_after_next ? " You raised it since the last bill, so the next bill uses " + teams(v.team_count) + "." : "")') >= 0, 'see host-plan.html, the venue card');

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
