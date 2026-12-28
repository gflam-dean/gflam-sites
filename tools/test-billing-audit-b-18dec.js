/* THE 18 DEC AUDIT, PART B: SIGN-UPS, MONEY PATHS AND THE WORDS THAT GO WITH THEM (B3 B4 B5 B6 B7 B8 B11).
   builds/full-audit-18dec/B-signups-billing-messages.md found each one; this suite was written red against origin/main
   7567d17f8 first, then the Worker was fixed. builds/full-audit-18dec/fix-B-billing.md has the red and green runs.

     B3  a cancelled (or ended unpaid) account keeps its OLD stripe_subscription_id, and that alone turned a returning
         venue away for good. Only an account that is still live (not cancelled, not ended unpaid) blocks a sign-up.
         Returning inside 12 months: 3 days, no second free month (as before). Over 12 months: a full month (as before).
     B4  a prospect, comp or demo account (live, no subscription) signing up on the public page got a SECOND account, a
         3 day trial and "You had your first month on us with your earlier account". Now: refused, nothing written,
         Stripe never asked, and told to add the card to the account it already has (comp: it is on us).
     B5  /add-card: the Checkout create carries an Idempotency-Key; a second completed Checkout for an account whose
         subscription is still live is REFUSED at the webhook (the new subscription is cancelled at Stripe, the account
         keeps its first one, HQ is told). The same for a second /checkout tab on the same email.
     B6  the failed-card email on the try that pauses the games says they are paused and how to fix it, never "running
         as normal" (the venue words mirror the host version).
     B7  the plan-moved-up preview line says the difference is charged today for an annual plan (pro rata now).
     B8  the mobile inside the or=() duplicate filter is matched as its nine digits, so brackets, commas, spaces and +61
         neither break the filter (which used to hide every earlier account) nor miss the same number.
     B11 HQ's Resend welcome to a PAUSED prospect says the card is charged when it is added, at the rate /add-card charges.

   RUNS the real billing Worker (tools/rig-billing-worker.js): handleCheckout, vpaAddCardRedirect, vpaHandleStripeEvent,
   vpaFirePlanUpliftEmail and the /admin/resend-welcome route. Nothing leaves this process.

   Run from the repo root:  jsc tools/test-billing-audit-b-18dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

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
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }

/* Around the rig: Auth logins by email (a prospect's owner), the per-network limit (always under), every Stripe call's
   headers (the Idempotency-Key), and a subscription read answered from SUBS (missing = Stripe's 404). */
var AUTH = [], SUBS = {}, STRIPE_HDRS = [], PRIOR_Q = [], INVOICES = {}, INV_FAIL = {}, DELETE_FAIL = {}, PATCH_FAIL_IDS = [], LOCK_DOWN = false, BARRIER = false, BARRIER_Q = [], INV_OBJ = {}, REFUNDS = [], REFUND_CALLS = [], REFUND_FAIL = false, INV_PAYS = {}, INV_EXPAND = true, INV_LISTOK = true, REFUND_STATUS = 'succeeded';
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) return RS(200, true);
  /* vp_stripe_events has a primary key on event_id: an insert with resolution=ignore-duplicates answers no row when it is taken
     (the per-email attach claim, review round 2). */
  if (/\/rest\/v1\/vp_stripe_events/.test(u) && LOCK_DOWN) return RS(503, 'down');
  /* BARRIER: hold each account attach (the compare-and-set PATCH) until two are waiting, so both completions have passed their
     checks before either writes: the worst order two simultaneous deliveries can take. */
  if (BARRIER && method === 'PATCH' && /\/rest\/v1\/venueplay_founding\?id=eq\.[^&]+&or=\(stripe_subscription_id/.test(u)) {
    return new Promise(function (res) { BARRIER_Q.push(function () { res(rigFetch(url, opts)); }); if (BARRIER_Q.length >= 2) { var q = BARRIER_Q.splice(0); BARRIER = false; q.forEach(function (f) { f(); }); } });
  }   // the claim table at fault: the claim fails open
  if (/\/rest\/v1\/vp_stripe_events$/.test(u) && method === 'POST') {
    var eb = JSON.parse(opts.body); var had = tbl('vp_stripe_events').filter(function (r) { return r.event_id === eb.event_id; })[0];
    if (had) return RS(201, []);
    var er = { event_id: eb.event_id, event_type: eb.event_type || null, claimed_at: new Date(Date.now()).toISOString(), completed_at: null, attempts: 1 };
    tbl('vp_stripe_events').push(er); return RS(201, [er]);
  }
  if (/\/rest\/v1\/vp_venues\?id=eq\./.test(u) && method === 'PATCH' && PATCH_FAIL_IDS.some(function (x) { return u.indexOf(x) !== -1; })) return RS(503, 'blip');
  if (/\/rest\/v1\/venueplay_founding\?or=/.test(u)) PRIOR_Q.push(u);
  if (u.indexOf('api.stripe.com') !== -1) {
    STRIPE_HDRS.push({ url: u, method: String(method).toUpperCase(), headers: (opts && opts.headers) || {} });
    /* Stripe's list of a customer's open / uncollectible invoices (vpbOwingBills): from INVOICES, or a fault when the customer is in INV_FAIL. */
    /* One invoice (INV_OBJ) and a refund (recorded in REFUNDS with its Idempotency-Key; Stripe hands back the same refund for a key it
       has seen; REFUND_FAIL answers a fault). */
    var io = /\/v1\/invoices\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    /* The current (Basil) shape: an invoice lists its payments only when asked (?expand[]=payments, from INV_PAYS when INV_EXPAND), or
       through /invoice_payments?invoice= (from INV_PAYS). */
    if (io && String(method).toUpperCase() === 'GET') {
      if (!INV_OBJ[io[1]]) return RS(404, { error: { code: 'resource_missing', message: 'No such invoice' } });
      var iv = JSON.parse(JSON.stringify(INV_OBJ[io[1]]));
      if (/expand(\[\]|%5B%5D)=payments/.test(u) && INV_EXPAND && INV_PAYS[io[1]]) iv.payments = { object: 'list', data: INV_PAYS[io[1]] };
      return RS(200, iv);
    }
    var ip = /\/v1\/invoice_payments\?invoice=([A-Za-z0-9_]+)/.exec(u);
    if (ip && String(method).toUpperCase() === 'GET') return RS(200, { object: 'list', has_more: false, data: (INV_LISTOK && INV_PAYS[ip[1]]) || [] });
    if (/\/v1\/refunds$/.test(u) && String(method).toUpperCase() === 'POST') {
      var rk = ((opts && opts.headers) || {})['Idempotency-Key'] || '';
      var rb = parseQ(String(opts.body || ''));
      REFUND_CALLS.push({ key: rk, body: rb });
      if (REFUND_FAIL) return RS(500, { error: { message: 'Stripe is having a moment' } });
      var seenR = REFUNDS.filter(function (r) { return r.key && r.key === rk; })[0];
      if (seenR) return RS(200, seenR.obj);
      var robj = { id: 're_' + (REFUNDS.length + 1), object: 'refund', status: REFUND_STATUS, amount: 7500, payment_intent: rb.payment_intent || null, charge: rb.charge || null };
      REFUNDS.push({ key: rk, obj: robj }); return RS(200, robj);
    }
    var im = /\/v1\/invoices\?customer=([^&]+)&status=([a-z]+)/.exec(u);
    if (im && String(method).toUpperCase() === 'GET') {
      var ic = decodeURIComponent(im[1]);
      if (INV_FAIL[ic]) return RS(500, { error: { message: 'Stripe is having a moment' } });
      return RS(200, { object: 'list', has_more: false, data: (INVOICES[ic] || []).filter(function (x) { return x.status === im[2]; }) });
    }
    var dm = /\/v1\/subscriptions\/([A-Za-z0-9_]+)$/.exec(u);
    if (dm && String(method).toUpperCase() === 'DELETE' && DELETE_FAIL[dm[1]]) { stripeCalls.push({ url: u, body: '', method: 'DELETE' }); return RS(500, { error: { message: 'Stripe is having a moment' } }); }
    var sm = /\/v1\/subscriptions\/([A-Za-z0-9_]+)(\?|$)/.exec(u);
    if (sm && String(method).toUpperCase() === 'GET') {
      stripeCalls.push({ url: u, body: '', method: 'GET' });
      return SUBS[sm[1]] ? RS(200, SUBS[sm[1]]) : RS(404, { error: { code: 'resource_missing', message: 'No such subscription' } });
    }
  }
  return rigFetch(url, opts);
};
function U(nn) { return '58000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9);
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; SUBS = {}; STRIPE_HDRS = []; INVOICES = {}; INV_FAIL = {}; DELETE_FAIL = {}; PATCH_FAIL_IDS = []; BARRIER_Q = []; INV_OBJ = {}; REFUNDS = []; REFUND_CALLS = []; REFUND_FAIL = false; INV_PAYS = {}; INV_EXPAND = true; INV_LISTOK = true; REFUND_STATUS = 'succeeded';   /* LOCK_DOWN and BARRIER are set and cleared by tabsRaceNoLock around its own world() */
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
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
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString(); }
function words(html) { return String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<\/(p|td|tr|h1|div)>|<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
/* The house words every customer sentence here keeps: no long dash, venueplay in lower case, no mobile number. */
function houseOk(t) { t = String(t || ''); return !/[–—]/.test(t) && !/VenuePlay/.test(t) && !/\b04\d{2}\s?\d{3}\s?\d{3}\b/.test(t); }

/* ---- the public sign-up, run for real ---- */
var IPN = 0;
async function signup(o) {
  o = o || {};
  var body = { email: o.email || 'pat@thepub.example', name: 'Pat', mobile: ('mobile' in o) ? o.mobile : '0412345678', founding_code: '', plan: o.plan || 'monthly',
    venues: [{ name: o.venue || 'The Pub', seats: 40, postcode: '4000', entity_type: 'for_profit' }], compliance_accepted: true };
  var ip = '198.51.100.' + (++IPN);
  var before = DB.venueplay_founding.length;
  stripeCalls.length = 0; STRIPE_HDRS = [];
  var r = await handleCheckout({ text: function () { return Promise.resolve(JSON.stringify(body)); }, json: function () { return Promise.resolve(body); },
    headers: { get: function (k) { return String(k).toLowerCase() === 'cf-connecting-ip' ? ip : null; } } }, ENV, J);
  var co = stripeCalls.filter(function (c) { return /checkout\/sessions/.test(c.url); })[0];
  var form = co ? parseQ(co.body) : null;
  return { status: r.status, body: r.body, rowsAdded: DB.venueplay_founding.length - before, form: form,
    trialDays: form ? Math.round((Number(form['subscription_data[trial_end]']) - Date.now() / 1000) / 86400) : null };
}
function acct(o) { var r = Object.assign({ id: newId(), venue_name: 'The Pub', contact_email: 'pat@thepub.example', mobile: '0412345678', created_at: daysAgo(200),
  status: 'card_on_file', stripe_subscription_id: null, plan: 'monthly', max_seats: 40 }, o || {}); DB.venueplay_founding.push(r); return r; }

(async function () {
  section('B3. A venue that left can sign up again with the same email (a plain cancel only: review round 1, M1)');
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(200), status: 'cancelled', stripe_subscription_id: 'sub_old_cancelled', stripe_customer_id: 'cus_old' });
  var b3a = await signup({});
  check('cancelled 200 days ago, OLD subscription id still on the row, nothing owing, no chargeback: let in (200, a Checkout is made)',
    b3a.status === 200 && !!b3a.form && !/billing set up/.test(String(b3a.body.error || '')), [b3a.status, b3a.body]);
  check('returning inside 12 months: a 3 day trial, flagged returning (no second free month)',
    b3a.trialDays === 3 && b3a.form && b3a.form['subscription_data[metadata][returning]'] === '1', b3a.form && [b3a.trialDays, b3a.form['subscription_data[metadata][returning]']]);
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(400), status: 'cancelled', stripe_subscription_id: 'sub_old_c2', stripe_customer_id: 'cus_old2' });
  var b3e = await signup({});
  check('a plain cancel first signed up 400 days ago: the 12-month rule as on main (a full month)', b3e.status === 200 && b3e.trialDays === 30, [b3e.status, b3e.trialDays, b3e.body]);
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(500), status: 'ended_unpaid', stripe_subscription_id: 'sub_old_unpaid', stripe_customer_id: 'cus_unpaid' });
  var b3b = await signup({});
  /* PRIVACY (review round 2): the public page says only that an account exists; the reason is for the account's own Account page. */
  /* RE-PINNED (A9-S2, 28 Dec 2026): the neutral line now also says "different venue, or moved pubs: email hello@". */
  var NEUTRAL = /^There is already a venueplay account with this email\. Sign in at venueplay\.com\.au\/app to see what to do next\. If this is for a different venue, or you have moved pubs, email hello@venueplay\.com\.au\. Nothing has been charged\.$/;
  function saysNothing(b) { var e = String(b && b.error || ''); return NEUTRAL.test(e) && !('left' in (b || {})) && !/bill|owe|owing|charge ?back|dispute|hold|Old Pub|Held Deck/i.test(e.replace('Nothing has been charged', '')); }
  check('ENDED UNPAID: still refused (409), nothing written, no Checkout; the public answer is the neutral line (sign in, or email hello@), never "a bill to pay"',
    b3b.status === 409 && b3b.rowsAdded === 0 && !b3b.form && saysNothing(b3b.body) && houseOk(b3b.body.error), [b3b.status, b3b.body]);
  world();
  var dsp = acct({ venue_name: 'The Old Pub', created_at: daysAgo(400), status: 'cancelled', stripe_subscription_id: 'sub_old_d', stripe_customer_id: 'cus_d0' });
  DB.vp_admin_audit.push({ id: newId(), action: 'payment_disputed', target: 'account:' + dsp.id, created_at: daysAgo(100), detail: {} });
  var b3f = await signup({});
  check('a cancel with a CHARGEBACK on record: refused (409), no Checkout; the same neutral line, nothing about a chargeback, no phone',
    b3f.status === 409 && !b3f.form && saysNothing(b3f.body) && houseOk(b3f.body.error) && !/\d{2} \d{4} \d{4}/.test(b3f.body.error || ''), [b3f.status, b3f.body]);
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(200), status: 'cancelled', stripe_subscription_id: 'sub_old_o', stripe_customer_id: 'cus_owes' });
  INVOICES.cus_owes = [{ id: 'in_old', status: 'open', customer: 'cus_owes', amount_remaining: 4000, created: 1 }];
  var b3g = await signup({});
  check('a cancel with a bill still OPEN at Stripe: refused (409), the same neutral line', b3g.status === 409 && !b3g.form && saysNothing(b3g.body), [b3g.status, b3g.body]);
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(200), status: 'cancelled', stripe_subscription_id: 'sub_old_f', stripe_customer_id: 'cus_fail' });
  INV_FAIL.cus_fail = true;
  var b3h = await signup({});
  check('Stripe cannot be read for the old bill: refused with "try again" (503), never let through', b3h.status === 503 && !b3h.form && b3h.rowsAdded === 0, [b3h.status, b3h.body]);
  world();
  acct({ venue_name: 'The Live Pub', created_at: daysAgo(40), status: 'card_on_file', stripe_subscription_id: 'sub_live' });
  var b3c = await signup({});
  check('a LIVE account (card on file, subscription) on that email is still refused: 409, nothing written, no Checkout',
    b3c.status === 409 && b3c.rowsAdded === 0 && !b3c.form && saysNothing(b3c.body) && !/Live Pub/.test(b3c.body.error || ''), [b3c.status, b3c.rowsAdded, b3c.body]);   /* RE-PINNED A9-S2: neutral, no venue name */
  world();
  acct({ venue_name: 'The Live Pub', created_at: daysAgo(400), status: 'active', stripe_subscription_id: 'sub_live2' });
  var b3d = await signup({});
  check('an active paying account is still refused', b3d.status === 409 && !b3d.form, [b3d.status, b3d.body]);

  section('B4. A prospect, comp or demo account signing up on the public page');
  world();
  acct({ venue_name: 'Sunset Deck', created_at: daysAgo(5), status: 'active', stripe_subscription_id: null });
  var b4a = await signup({});
  check('a prospect (live, no subscription) on that email: refused (409), no second account row, Stripe never asked',
    b4a.status === 409 && b4a.rowsAdded === 0 && !b4a.form, [b4a.status, b4a.rowsAdded, b4a.body]);
  /* RE-PINNED (A9-S2, 28 Dec 2026): the public page no longer names the account or its plan; the Account page says what to do. */
  check('the words are the neutral line: no venue name, not "billing set up", not "add your card", not a free month',
    saysNothing(b4a.body) && !/Sunset Deck/.test(b4a.body.error || '') && !/add your card/i.test(b4a.body.error || '') && !/billing set up/.test(b4a.body.error || '') && !/free month|first month/i.test(b4a.body.error || ''), b4a.body.error);
  check('the words are house words, and name no phone number on this public page (an email address only)',
    houseOk(b4a.body.error) && !/\d{2} \d{4} \d{4}/.test(b4a.body.error || '') && /hello@venueplay\.com\.au/.test(b4a.body.error || ''), b4a.body.error);
  /* RE-PINNED (A9-S2): no_card is gone, it told a stranger the account has no card. The page keys on existing_account alone. */
  check('the answer says existing_account (the page shows Sign in) and nothing more: no no_card field', b4a.body.existing_account === true && !('no_card' in b4a.body) && Object.keys(b4a.body).sort().join() === 'error,existing_account', b4a.body);
  world();
  acct({ venue_name: 'Demo Bar', created_at: daysAgo(30), status: 'comp', stripe_subscription_id: null });
  var b4b = await signup({});
  /* RE-PINNED (A9-S2): a comp account is no longer named or called "on us" to whoever typed the email. */
  check('a comp / demo account on that email: refused, nothing written, no Checkout, the neutral line (no name, never "on us")',
    b4b.status === 409 && b4b.rowsAdded === 0 && !b4b.form && saysNothing(b4b.body) && !/Demo Bar/.test(b4b.body.error || '') && !/on us/.test(b4b.body.error || '') && houseOk(b4b.body.error), [b4b.status, b4b.body]);
  world();
  acct({ venue_name: 'Invoice Club', created_at: daysAgo(90), status: 'active', stripe_subscription_id: null, bill_by_invoice: true });
  var b4i = await signup({});
  /* RE-PINNED (A9-S2): still never told to add a card (review S1), and no longer told it pays by invoice or named. */
  check('an account paid BY INVOICE: refused, never told to add a card, never "paid by invoice", no name: the neutral line',
    b4i.status === 409 && !b4i.form && saysNothing(b4i.body) && !/invoice/i.test(b4i.body.error || '') && !/Invoice Club/.test(b4i.body.error || '') && !/add your card/i.test(b4i.body.error || '') && houseOk(b4i.body.error), [b4i.status, b4i.body]);
  world();
  ENV.VPB_SELF_RESTART = '1';
  var hf = acct({ venue_name: 'Held Deck', created_at: daysAgo(200), status: 'active', stripe_subscription_id: null });
  var hv = { id: newId(), name: 'Held Deck', founding_id: hf.id, status: 'suspended', closed_at: daysAgo(120), player_data_purged_at: daysAgo(20) };
  DB.vp_venues.push(hv);
  DB.vp_prospects.push({ id: newId(), venue_id: hv.id, founding_id: hf.id, paused_at: daysAgo(130), cancelled_at: null, first_signin_at: daysAgo(170), free_month_ends_at: daysAgo(140) });
  var b4h = await signup({});
  delete ENV.VPB_SELF_RESTART;
  check('a prospect ON HOLD past 90 days (purged), which /add-card would answer "on hold": the neutral line (sign in, or email hello@), never "add your card", its hold not told (review S1, round 2)',
    b4h.status === 409 && !b4h.form && saysNothing(b4h.body) && !/add your card/i.test(b4h.body.error || ''), [b4h.status, b4h.body]);
  world();
  acct({ venue_name: 'Sunset Deck', contact_email: 'someone@else.example', created_at: daysAgo(5), status: 'active', stripe_subscription_id: null });
  var b4c = await signup({});
  check('a prospect on a DIFFERENT email with the same mobile does not block (a mobile never blocks)', b4c.status === 200 && b4c.trialDays === 30, [b4c.status, b4c.body]);

  section('B8. The mobile in the duplicate filter: brackets, commas, spaces and +61');
  world();
  acct({ venue_name: 'Bracket Pub', mobile: '0412 345 678', created_at: daysAgo(40), status: 'card_on_file', stripe_subscription_id: 'sub_live' });
  SUBS.sub_live = { id: 'sub_live', status: 'trialing' };
  PRIOR_Q = [];
  var b8a = await signup({ mobile: '(0412) 345,678' });
  /* PostgREST decodes the value, then reads or=(...) by its brackets and commas: a raw "(", ")" or "," in a value breaks the list
     (a 400 the sign-up swallowed as "no earlier accounts"). The fake here is more forgiving, so the query itself is read. */
  function orParts(list) { return list.map(function (u) { var m = /[?&]or=([^&]*)/.exec(u || ''); var d = m ? decodeURIComponent(m[1]) : ''; return d.replace(/^\(|\)$/g, ''); }); }
  function wellFormed(parts) { return parts.length >= 1 && parts.every(function (d) { var unq = d.replace(/"(?:[^"\\]|\\.)*"/g, '""'); return !/[()]/.test(unq) && unq.split(',').length === 1; }); }
  var orAll = orParts(PRIOR_Q);
  check('every or=() filter sent to the database is one well-formed condition (no raw bracket or extra comma from the mobile), and the mobile is asked',
    wellFormed(orAll) && orAll.some(function (d) { return /^mobile\.(eq|ilike)\./.test(d); }) && orAll.some(function (d) { return /^contact_email\.ilike\./.test(d); }), orAll);
  check('"(0412) 345,678" with an email that already has billing: still refused (the filter did not break and hide it)',
    b8a.status === 409 && !b8a.form && b8a.rowsAdded === 0, [b8a.status, b8a.body]);
  PRIOR_Q = [];
  var b8s = await signup({ mobile: '(07) 55,2' });
  var orShort = orParts(PRIOR_Q);
  /* RE-PINNED (A9, 28 Dec 2026; old 20 Dec S3): /checkout now checks the mobile itself, so "(07) 55,2" is refused (400) before any
     lookup or write. vpaMobileOr's quoting for a short value is still pinned directly below. */
  check('too few digits for a mobile ("(07) 55,2"): refused at the door (400), no database lookup, nothing written, Stripe never asked',
    b8s.status === 400 && orShort.length === 0 && b8s.rowsAdded === 0 && !b8s.form && /Australian mobile/.test(b8s.body.error || ''), [b8s.status, orShort, b8s.body]);
  check('vpaMobileOr still quotes a short value, so any other caller keeps a well-formed filter',
    vpaMobileOr('(07) 55,2') === 'mobile.eq.' + encodeURIComponent('"(07) 55,2"'), vpaMobileOr('(07) 55,2'));
  /* S6: ten NEWER accounts on the same mobile under other emails must not push this email's own live account off the page. */
  world();
  acct({ venue_name: 'Own Pub', contact_email: 'pat@thepub.example', mobile: '0499 111 222', created_at: daysAgo(300), status: 'active', stripe_subscription_id: 'sub_own' });
  for (var mi = 0; mi < 12; mi++) acct({ venue_name: 'Group Pub ' + mi, contact_email: 'mgr' + mi + '@group.example', mobile: '0412 345 678', created_at: daysAgo(10 + mi), status: 'active', stripe_subscription_id: 'sub_g' + mi });
  var b8m = await signup({ mobile: '0412345678' });
  check('twelve newer accounts on the same mobile do not hide the email\'s own live account: still refused (409) (review S6)', b8m.status === 409 && !b8m.form && b8m.body.existing_account === true && !/Own Pub|Group Pub/.test(b8m.body.error || ''), [b8m.status, b8m.body]);   /* RE-PINNED A9-S2: refused, no venue named */
  world();
  acct({ venue_name: 'Plus Pub', contact_email: 'other@pub.example', mobile: '+61 412 345 678', created_at: daysAgo(40), status: 'card_on_file', stripe_subscription_id: 'sub_x' });
  var b8b = await signup({ mobile: '0412345678' });
  check('the same number stored as "+61 412 345 678" on another account is seen (noted for us, never blocks)',
    b8b.status === 200 && b8b.form && b8b.form['subscription_data[metadata][mobile_on_other_accounts]'] === '1', b8b.form && b8b.form['subscription_data[metadata][mobile_on_other_accounts]']);
  var b8c = await signup({ mobile: '(04) 1234-5678' });
  check('and typed "(04) 1234-5678": seen too, and the sign-up goes on', b8c.status === 200 && b8c.form && b8c.form['subscription_data[metadata][mobile_on_other_accounts]'] === '1', [b8c.status, b8c.form && b8c.form['subscription_data[metadata][mobile_on_other_accounts]']]);
  world();
  acct({ venue_name: 'Plus Pub', created_at: daysAgo(40), status: 'cancelled', stripe_subscription_id: null });
  var b8d = await signup({ mobile: '0412,345)678' });
  check('a returning venue typing commas and brackets is still seen as returning (3 days, not a second free month)', b8d.status === 200 && b8d.trialDays === 3, [b8d.status, b8d.trialDays]);

  section('B5. Two payment pages for one account give ONE live subscription');
  world();
  var fid = U(501), vid = U(502);
  acct({ id: fid, venue_name: 'Card Pub', contact_email: 'card@pub.example', status: 'active', stripe_subscription_id: null, created_at: daysAgo(3) });
  DB.vp_venues.push({ id: vid, name: 'Card Pub', slug: 'card-pub', founding_id: fid, status: 'active', compliance_accepted_at: daysAgo(3), compliance_accepted_by: 'Pat' });
  var link = 'https://api.example/add-card?f=' + fid + '&t=' + (await vpaCardToken(ENV, fid));
  STRIPE_HDRS = [];
  var o1 = await vpaAddCardRedirect({ url: link, method: 'GET', headers: { get: function () { return null; } } }, ENV);
  var o2 = await vpaAddCardRedirect({ url: link, method: 'GET', headers: { get: function () { return null; } } }, ENV);
  var cs = STRIPE_HDRS.filter(function (c) { return /checkout\/sessions/.test(c.url) && c.method === 'POST'; });
  var k1 = cs[0] && (cs[0].headers['Idempotency-Key'] || cs[0].headers['idempotency-key']), k2 = cs[1] && (cs[1].headers['Idempotency-Key'] || cs[1].headers['idempotency-key']);
  check('/add-card: both opens went to Stripe Checkout', !!(o1 && o1.redirect) && !!(o2 && o2.redirect) && cs.length === 2, [o1, o2, cs.length]);
  check('/add-card: the Checkout create carries an Idempotency-Key naming the account', !!k1 && String(k1).indexOf(fid) !== -1, k1);
  check('/add-card: two opens of the same link with the same terms send the SAME key (Stripe hands back one page)', !!k1 && k1 === k2, [k1, k2]);

  /* the first page is finished: the account has its subscription */
  var row = DB.venueplay_founding.filter(function (r) { return r.id === fid; })[0];
  row.status = 'card_on_file'; row.stripe_subscription_id = 'sub_first'; row.stripe_customer_id = 'cus_first';
  SUBS.sub_first = { id: 'sub_first', status: 'trialing', customer: 'cus_first' };
  SUBS.sub_second = { id: 'sub_second', status: 'trialing', customer: 'cus_second' };
  sent.length = 0; stripeCalls.length = 0;
  var ev2 = { id: 'evt_b5_2', type: 'checkout.session.completed', data: { object: { id: 'cs_second', object: 'checkout.session', mode: 'subscription',
    client_reference_id: fid, customer: 'cus_second', subscription: 'sub_second', amount_total: 0, metadata: { row_id: fid, hq_onboarded: '1', venue: 'Card Pub' },
    customer_details: { email: 'card@pub.example' } } } };
  var threw = null; try { await vpaHandleStripeEvent(ENV, ev2); } catch (e) { threw = String(e && e.message || e); }
  check('the second page completing (old tab) does not throw', threw === null, threw);
  check('the account KEEPS its first subscription (was overwritten by the second)', row.stripe_subscription_id === 'sub_first' && row.stripe_customer_id === 'cus_first', [row.stripe_subscription_id, row.stripe_customer_id]);
  check('the second subscription is cancelled at Stripe at once (nothing left billing with no account)',
    stripeCalls.some(function (c) { return c.method === 'DELETE' && /subscriptions\/sub_second/.test(c.url); }), stripeCalls.map(function (c) { return c.method + ' ' + c.url; }));
  check('HQ has an audit row and one email saying so', DB.vp_admin_audit.some(function (a) { return a.action === 'second_subscription_refused' && a.target === 'account:' + fid; })
    && sent.filter(function (m) { return /second subscription/i.test(m.subject || ''); }).length === 1, [DB.vp_admin_audit.map(function (a) { return a.action; }), sent.map(function (m) { return m.subject; })]);
  check('no second venue was made', DB.vp_venues.filter(function (v) { return v.founding_id === fid; }).length === 1, DB.vp_venues.length);
  sent.length = 0; stripeCalls.length = 0;
  var again = null; try { await vpaHandleStripeEvent(ENV, ev2); } catch (e) { again = String(e && e.message || e); }
  check('the same event again: the account still on its first subscription', again === null && row.stripe_subscription_id === 'sub_first', [again, row.stripe_subscription_id]);

  /* the stored subscription has ENDED: a new card page is the real one and is attached as before */
  SUBS.sub_first = { id: 'sub_first', status: 'canceled', customer: 'cus_first' };
  stripeCalls.length = 0;
  var ev3 = JSON.parse(JSON.stringify(ev2)); ev3.id = 'evt_b5_3'; ev3.data.object.subscription = 'sub_third'; ev3.data.object.customer = 'cus_third';
  SUBS.sub_third = { id: 'sub_third', status: 'trialing' };
  var t3 = null; try { await vpaHandleStripeEvent(ENV, ev3); } catch (e) { t3 = String(e && e.message || e); }
  check('when the first subscription has ended, a new completed page IS the account\'s subscription (not refused)',
    t3 === null && row.stripe_subscription_id === 'sub_third' && !stripeCalls.some(function (c) { return c.method === 'DELETE'; }), [t3, row.stripe_subscription_id]);

  /* /checkout in two tabs: two pending rows on one email; the first finished and is live, the second finishes later */
  world();
  var rowA = acct({ id: U(601), venue_name: 'Tab Pub', contact_email: 'tabs@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_A', stripe_customer_id: 'cus_A', created_at: daysAgo(0) });
  var rowB = acct({ id: U(602), venue_name: 'Tab Pub', contact_email: 'tabs@pub.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(0) });
  SUBS.sub_A = { id: 'sub_A', status: 'trialing' }; SUBS.sub_B = { id: 'sub_B', status: 'trialing' };
  stripeCalls.length = 0; sent.length = 0;
  var evB = { id: 'evt_b5_tab', type: 'checkout.session.completed', data: { object: { id: 'cs_B', object: 'checkout.session', mode: 'subscription',
    client_reference_id: rowB.id, customer: 'cus_B', subscription: 'sub_B', amount_total: 0, metadata: { row_id: rowB.id, venue: 'Tab Pub' }, customer_details: { email: 'tabs@pub.example' } } } };
  var tB = null; try { await vpaHandleStripeEvent(ENV, evB); } catch (e) { tB = String(e && e.message || e); }
  check('/checkout second tab on the same email: refused (its row is not given the subscription, no venue made for it)',
    tB === null && !rowB.stripe_subscription_id && rowB.status === 'pending' && DB.vp_venues.filter(function (v) { return v.founding_id === rowB.id; }).length === 0, [tB, rowB.status, rowB.stripe_subscription_id]);
  check('/checkout second tab: its subscription is cancelled at Stripe, the first account untouched',
    stripeCalls.some(function (c) { return c.method === 'DELETE' && /subscriptions\/sub_B/.test(c.url); }) && rowA.stripe_subscription_id === 'sub_A', stripeCalls.map(function (c) { return c.method + ' ' + c.url; }));

  section('B5 review round 1: a steady key (S2), one winner at the same moment (S3), the payer told (S4)');
  function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }
  async function keyAt(link, ms) { return withClock(ms, async function () { STRIPE_HDRS = [];
    await vpaAddCardRedirect({ url: link, method: 'GET', headers: { get: function () { return null; } } }, ENV);
    var c = STRIPE_HDRS.filter(function (x) { return /checkout\/sessions/.test(x.url) && x.method === 'POST'; })[0];
    return c ? (c.headers['Idempotency-Key'] || null) : null; }); }
  /* a prospect in the LAST 3 DAYS of its month: the trial is the 3-day floor, now-relative */
  world();
  var T0 = Date.UTC(2026, 11, 10, 1, 5, 0);   // 11:05am Brisbane, fixed
  var pf = U(701), pv2 = U(702);
  acct({ id: pf, venue_name: 'Last Days Deck', contact_email: 'last@deck.example', status: 'active', stripe_subscription_id: null, created_at: new Date(T0 - 40 * 86400000).toISOString() });
  DB.vp_venues.push({ id: pv2, name: 'Last Days Deck', slug: 'last-days-deck', founding_id: pf, status: 'active', compliance_accepted_at: daysAgo(30), compliance_accepted_by: 'Pat' });
  DB.vp_prospects.push({ id: newId(), venue_id: pv2, founding_id: pf, first_signin_at: new Date(T0 - 28 * 86400000).toISOString(), free_month_ends_at: new Date(T0 + 86400000).toISOString(),
    paused_at: null, cancelled_at: null, offer_rate: null, reminders_sent: [3, 23] });
  var plink = 'https://api.example/add-card?f=' + pf + '&t=' + (await vpaCardToken(ENV, pf));
  var kA = await keyAt(plink, T0), kB = await keyAt(plink, T0 + 5000), kC = await keyAt(plink, T0 + 20 * 60000);
  check('a prospect in its last 3 days: two opens 5 seconds apart send the SAME key (was a new key every second)', !!kA && kA === kB, [kA, kB]);
  check('and 20 minutes later in the same hour: still the same key', !!kA && kA === kC, [kA, kC]);
  /* a paused prospect inside the 5-day offer grace: no trial, and an expires_at that was now + 23 hours */
  world();
  var gf = U(711), gv = U(712);
  acct({ id: gf, venue_name: 'Grace Deck', contact_email: 'grace@deck.example', status: 'active', stripe_subscription_id: null, created_at: new Date(T0 - 40 * 86400000).toISOString() });
  DB.vp_venues.push({ id: gv, name: 'Grace Deck', slug: 'grace-deck', founding_id: gf, status: 'suspended', suspended_reason: 'prospect_month', compliance_accepted_at: daysAgo(30), compliance_accepted_by: 'Pat' });
  DB.vp_prospects.push({ id: newId(), venue_id: gv, founding_id: gf, first_signin_at: new Date(T0 - 32 * 86400000).toISOString(), free_month_ends_at: new Date(T0 - 2 * 86400000).toISOString(),
    paused_at: new Date(T0 - 2 * 86400000).toISOString(), cancelled_at: null, offer_rate: 2.5, reminders_sent: [3, 23, 30] });
  var glink = 'https://api.example/add-card?f=' + gf + '&t=' + (await vpaCardToken(ENV, gf));
  STRIPE_HDRS = [];
  var gA = await keyAt(glink, T0), gB = await keyAt(glink, T0 + 7000);
  check('a paused prospect in the offer grace (no trial, a page that expires): two opens 7 seconds apart send the SAME key', !!gA && gA === gB, [gA, gB]);

  /* S3: two completions for ONE account handled at the same moment */
  world();
  var rf = U(721);
  var rrow = acct({ id: rf, venue_name: 'Race Pub', contact_email: 'race@pub.example', status: 'active', stripe_subscription_id: null, created_at: daysAgo(3) });
  DB.vp_venues.push({ id: U(722), name: 'Race Pub', slug: 'race-pub', founding_id: rf, status: 'active', compliance_accepted_at: daysAgo(3), compliance_accepted_by: 'Pat' });
  SUBS.sub_r1 = { id: 'sub_r1', status: 'trialing' }; SUBS.sub_r2 = { id: 'sub_r2', status: 'trialing' };
  function done(id, sub, cus, rowId, meta, amt) { return { id: id, type: 'checkout.session.completed', data: { object: { id: 'cs_' + id, object: 'checkout.session', mode: 'subscription',
    client_reference_id: rowId, customer: cus, subscription: sub, amount_total: amt || 0, metadata: meta, customer_details: { email: 'race@pub.example' } } } }; }
  stripeCalls.length = 0; sent.length = 0;
  var rr = await Promise.all([vpaHandleStripeEvent(ENV, done('evt_r1', 'sub_r1', 'cus_r1', rf, { row_id: rf, hq_onboarded: '1', venue: 'Race Pub' })).then(function () { return null; }, function (e) { return String(e && e.message || e); }),
                              vpaHandleStripeEvent(ENV, done('evt_r2', 'sub_r2', 'cus_r2', rf, { row_id: rf, hq_onboarded: '1', venue: 'Race Pub' })).then(function () { return null; }, function (e) { return String(e && e.message || e); })]);
  var dels = stripeCalls.filter(function (c) { return c.method === 'DELETE'; }).map(function (c) { return c.url.replace(/.*subscriptions\//, ''); });
  check('two completions at the same moment: exactly ONE subscription stays on the account, the other is cancelled at Stripe (was: last write wins, one left billing)',
    (rrow.stripe_subscription_id === 'sub_r1' || rrow.stripe_subscription_id === 'sub_r2') && dels.length === 1 && dels[0] !== rrow.stripe_subscription_id, [rr, rrow.stripe_subscription_id, dels]);
  /* two /checkout tabs on one email at the same moment */
  world();
  var tA = acct({ id: U(731), venue_name: 'Tab Pub', contact_email: 'tabs@pub.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(1) });
  var tB2 = acct({ id: U(732), venue_name: 'Tab Pub', contact_email: 'tabs@pub.example', status: 'pending', stripe_subscription_id: null, created_at: new Date(Date.now() - 3600000).toISOString() });
  SUBS.sub_tA = { id: 'sub_tA', status: 'trialing' }; SUBS.sub_tB = { id: 'sub_tB', status: 'trialing' };
  stripeCalls.length = 0;
  var tr = await Promise.all([vpaHandleStripeEvent(ENV, done('evt_tA', 'sub_tA', 'cus_tA', tA.id, { row_id: tA.id, venue: 'Tab Pub' })).then(function () { return null; }, function (e) { return String(e && e.message || e); }),
                              vpaHandleStripeEvent(ENV, done('evt_tB', 'sub_tB', 'cus_tB', tB2.id, { row_id: tB2.id, venue: 'Tab Pub' })).then(function () { return null; }, function (e) { return String(e && e.message || e); })]);
  /* one of the two finds the email's claim held and throws (round 2): Stripe sends it again */
  if (tr[1]) await vpaHandleStripeEvent(ENV, done('evt_tB', 'sub_tB', 'cus_tB', tB2.id, { row_id: tB2.id, venue: 'Tab Pub' })).catch(function () {});
  if (tr[0]) await vpaHandleStripeEvent(ENV, done('evt_tA', 'sub_tA', 'cus_tA', tA.id, { row_id: tA.id, venue: 'Tab Pub' })).catch(function () {});
  var liveRows = DB.venueplay_founding.filter(function (r) { return r.contact_email === 'tabs@pub.example' && r.stripe_subscription_id; });
  var tdels = stripeCalls.filter(function (c) { return c.method === 'DELETE'; }).map(function (c) { return c.url.replace(/.*subscriptions\//, ''); });
  check('two /checkout tabs on one email at the same moment: ONE account keeps a subscription (the older), the other is put back and its subscription cancelled',
    liveRows.length === 1 && liveRows[0].id === tA.id && tdels.length === 1 && tdels[0] === 'sub_tB' && tB2.status === 'pending', [tr, liveRows.map(function (r) { return r.id + ':' + r.stripe_subscription_id; }), tdels, tB2.status]);
  check('and only the older account got a venue', DB.vp_venues.filter(function (v) { return v.founding_id === tB2.id; }).length === 0, DB.vp_venues.map(function (v) { return v.founding_id; }));

  /* S4: the payer is told; a charged page and a DIFFERENT venue */
  world();
  var kf = acct({ id: U(741), venue_name: 'Card Pub', contact_email: 'card@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_k1', stripe_customer_id: 'cus_k1', created_at: daysAgo(5) });
  SUBS.sub_k1 = { id: 'sub_k1', status: 'active' }; SUBS.sub_k2 = { id: 'sub_k2', status: 'active' };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, done('evt_k2', 'sub_k2', 'cus_k2', kf.id, { row_id: kf.id, hq_onboarded: '1', venue: 'Card Pub' }, 7500));
  var payer = sent.filter(function (m) { return /payment page was not used/.test(m.subject || '') && JSON.stringify(m.to).indexOf('race@pub.example') !== -1; })[0];
  var pw = words(payer && payer.html);
  var hq = sent.filter(function (m) { return /second subscription was refused/.test(m.subject || ''); })[0];
  check('a charged refused page: the payer gets ONE plain email: nothing changes, and the $75.00 will be refunded',
    !!payer && /already has its card set up with us/.test(pw) && /We will refund the \$75\.00 taken on that page/.test(pw) && houseOk(pw), [sent.map(function (m) { return m.subject + ' -> ' + JSON.stringify(m.to); }), pw.slice(0, 400)]);
  check('and HQ is told "Action needed" with the refund line', !!hq && /Action needed/.test(hq.subject) && /refund it in Stripe/.test(hq.html), hq && hq.subject);
  world();
  var gA0 = acct({ id: U(751), venue_name: 'The First Pub', contact_email: 'owner@group.example', status: 'card_on_file', stripe_subscription_id: 'sub_g1', created_at: daysAgo(2) });
  var gB0 = acct({ id: U(752), venue_name: 'The Second Pub', contact_email: 'owner@group.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(3) });
  SUBS.sub_g1 = { id: 'sub_g1', status: 'trialing' }; SUBS.sub_g2 = { id: 'sub_g2', status: 'trialing' };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_g2', type: 'checkout.session.completed', data: { object: { id: 'cs_g2', object: 'checkout.session', mode: 'subscription', client_reference_id: gB0.id,
    customer: 'cus_g2', subscription: 'sub_g2', amount_total: 0, metadata: { row_id: gB0.id, venue: 'The Second Pub' }, customer_details: { email: 'owner@group.example' } } } });
  var gp = sent.filter(function (m) { return /payment page was not used/.test(m.subject || ''); })[0], gpw = words(gp && gp.html);
  var ghq = sent.filter(function (m) { return /second subscription was refused/.test(m.subject || ''); })[0];
  check('a DIFFERENT venue (an old tab for The Second Pub): the payer is told it was not set up and to use Add a venue',
    !!gp && /did not set The Second Pub up as a second account/.test(gpw) && /use Add a venue/.test(gpw) && /Nothing was taken on that page/.test(gpw) && houseOk(gpw), gpw.slice(0, 400));
  check('and HQ is told "Action needed" (a venue is waiting), not FYI', !!ghq && /Action needed/.test(ghq.subject) && /DIFFERENT venue/.test(ghq.html), ghq && ghq.subject);

  section('Review round 2: one winner per email in either order (R2-S1), the words follow the cancel (R2-S2), a group (R2-L1)');
  async function tabsRace(order) {
    world();
    var A = acct({ id: U(781), venue_name: 'Race Tab', contact_email: 'race2@pub.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(1) });
    var B = acct({ id: U(782), venue_name: 'Race Tab', contact_email: 'race2@pub.example', status: 'pending', stripe_subscription_id: null, created_at: new Date(Date.now() - 3600000).toISOString() });
    SUBS.sub_rA = { id: 'sub_rA', status: 'trialing' }; SUBS.sub_rB = { id: 'sub_rB', status: 'trialing' };
    var ev = { A: done('evt_rA', 'sub_rA', 'cus_rA', A.id, { row_id: A.id, venue: 'Race Tab' }), B: done('evt_rB', 'sub_rB', 'cus_rB', B.id, { row_id: B.id, venue: 'Race Tab' }) };
    stripeCalls.length = 0;
    var first = await Promise.all(order.map(function (k) { return vpaHandleStripeEvent(ENV, ev[k]).then(function () { return null; }, function (e) { return k; }); }));
    /* Stripe sends a thrown event again: once more for each */
    for (var i = 0; i < first.length; i++) if (first[i]) await vpaHandleStripeEvent(ENV, ev[first[i]]).catch(function () {});
    var live = DB.venueplay_founding.filter(function (r) { return r.contact_email === 'race2@pub.example' && r.stripe_subscription_id; });
    var dl = stripeCalls.filter(function (c) { return c.method === 'DELETE'; }).length;
    return { live: live.map(function (r) { return r.id + ':' + r.stripe_subscription_id; }), dels: dl, thrown: first, venues: DB.vp_venues.length, lock: tbl('vp_stripe_events').filter(function (r) { return /^vp-attach:/.test(r.event_id); }).length };
  }
  var o1 = await tabsRace(['A', 'B']), o2 = await tabsRace(['B', 'A']);
  check('two /checkout tabs at the same moment, older first: ONE live subscription on the email, the other cancelled, one venue, the claim handed back', o1.live.length === 1 && o1.dels === 1 && o1.venues === 1 && o1.lock === 0, o1);
  check('the same, newer first: ONE live subscription, the other cancelled, one venue (either order, one winner)', o2.live.length === 1 && o2.dels === 1 && o2.venues === 1 && o2.lock === 0, o2);
  /* the claim table at fault (it fails open): the after-check is the backstop, and the OLDER account keeps its subscription */
  async function tabsRaceNoLock(order) { var r; LOCK_DOWN = true; BARRIER = true; try { r = await tabsRace(order); } finally { LOCK_DOWN = false; BARRIER = false; BARRIER_Q = []; } return r; }
  var o3 = await tabsRaceNoLock(['A', 'B']), o4 = await tabsRaceNoLock(['B', 'A']);
  check('with the claim table down (fails open) and both checks passed before either write: ONE live subscription, the older account\'s (the after-check backstop)',
    o3.live.length === 1 && o3.live[0].indexOf(U(781)) === 0 && o3.dels === 1, o3);
  check('the same, the newer delivered first: still the older account\'s', o4.live.length === 1 && o4.live[0].indexOf(U(781)) === 0 && o4.dels === 1, o4);
  /* the exact round 2 order: the older one is mid-check (holds the email's claim) when the newer one completes */
  world();
  var oA = acct({ id: U(791), venue_name: 'Order Tab', contact_email: 'order@pub.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(1) });
  var oB = acct({ id: U(792), venue_name: 'Order Tab', contact_email: 'order@pub.example', status: 'pending', stripe_subscription_id: null, created_at: new Date(Date.now() - 3600000).toISOString() });
  SUBS.sub_oA = { id: 'sub_oA', status: 'trialing' }; SUBS.sub_oB = { id: 'sub_oB', status: 'trialing' };
  tbl('vp_stripe_events').push({ event_id: 'vp-attach:order@pub.example', claimed_at: new Date().toISOString(), completed_at: null, attempts: 1 });
  var heldErr = null; try { await vpaHandleStripeEvent(ENV, done('evt_oB', 'sub_oB', 'cus_oB', oB.id, { row_id: oB.id, venue: 'Order Tab' })); } catch (e) { heldErr = String(e && e.message || e); }
  check('while the older completion holds the email\'s claim, the newer one does NOTHING and throws (Stripe sends it again)', !!heldErr && !oB.stripe_subscription_id && DB.vp_venues.length === 0, [heldErr, oB.stripe_subscription_id]);
  DB.vp_stripe_events = [];
  await vpaHandleStripeEvent(ENV, done('evt_oA', 'sub_oA', 'cus_oA', oA.id, { row_id: oA.id, venue: 'Order Tab' }));
  stripeCalls.length = 0;
  await vpaHandleStripeEvent(ENV, done('evt_oB', 'sub_oB', 'cus_oB', oB.id, { row_id: oB.id, venue: 'Order Tab' }));
  check('then the older attaches, and the newer one sent again is refused and cancelled: one winner', oA.stripe_subscription_id === 'sub_oA' && !oB.stripe_subscription_id && stripeCalls.some(function (c) { return c.method === 'DELETE' && /sub_oB/.test(c.url); }), [oA.stripe_subscription_id, oB.stripe_subscription_id]);
  /* R2-S2: Stripe will not cancel the second plan */
  world();
  var cf = acct({ id: U(801), venue_name: 'Cancel Pub', contact_email: 'cancel@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_c1', created_at: daysAgo(5) });
  SUBS.sub_c1 = { id: 'sub_c1', status: 'trialing' }; SUBS.sub_c2 = { id: 'sub_c2', status: 'trialing' }; DELETE_FAIL.sub_c2 = true;
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_c2', type: 'checkout.session.completed', data: { object: { id: 'cs_c2', object: 'checkout.session', mode: 'subscription', client_reference_id: cf.id,
    customer: 'cus_c2', subscription: 'sub_c2', amount_total: 0, metadata: { row_id: cf.id, hq_onboarded: '1', venue: 'Cancel Pub' }, customer_details: { email: 'cancel@pub.example' } } } });
  var cw = words((sent.filter(function (m) { return /payment page was not used/.test(m.subject || ''); })[0] || {}).html);
  check('the Stripe cancel FAILED: the payer is told we are stopping the second plan and they will not be charged for it, never "Nothing changes" (R2-S2)',
    /We are stopping the payment plan that page started, and you will not be charged for it/.test(cw) && cw.indexOf('Nothing changes') === -1 && houseOk(cw), cw.slice(0, 400));
  check('and HQ is told "Action needed": cancel it by hand', sent.some(function (m) { return /Action needed/.test(m.subject || '') && /NOT cancelled at Stripe/.test(m.html || ''); }), sent.map(function (m) { return m.subject; }));
  section('Dean, 19 Dec 2026: a refused page that took money is refunded AUTOMATICALLY');
  async function chargedRefusal(opts) {
    world();
    var kf2 = acct({ id: U(841), venue_name: 'Refund Pub', contact_email: 'refund@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_keep', stripe_customer_id: 'cus_keep', created_at: daysAgo(5) });
    SUBS.sub_keep = { id: 'sub_keep', status: 'active', latest_invoice: 'in_keep' }; SUBS.sub_dup = { id: 'sub_dup', status: 'active', latest_invoice: 'in_dup' };
    INV_OBJ.in_keep = { id: 'in_keep', object: 'invoice', subscription: 'sub_keep', customer: 'cus_keep', status: 'paid', amount_paid: 7500, payment_intent: 'pi_keep', charge: 'ch_keep' };
    INV_OBJ.in_dup = opts.basil
      /* the current shape: no top-level subscription, payment_intent or charge */
      ? { id: 'in_dup', object: 'invoice', customer: 'cus_dup', status: 'paid', amount_paid: 7500, parent: { type: 'subscription_details', subscription_details: { subscription: opts.invSub || 'sub_dup' } } }
      : { id: 'in_dup', object: 'invoice', subscription: opts.invSub || 'sub_dup', customer: 'cus_dup', status: 'paid', amount_paid: 7500, payment_intent: 'pi_dup', charge: 'ch_dup' };
    /* the paid payment first, a cancelled attempt after it: only the PAID one may be refunded */
    if (opts.basil) INV_PAYS.in_dup = [{ id: 'inpay_1', object: 'invoice_payment', status: 'paid', payment: { type: 'payment_intent', payment_intent: 'pi_dup' } },
                                        { id: 'inpay_0', object: 'invoice_payment', status: 'canceled', payment: { type: 'payment_intent', payment_intent: 'pi_dead' } }];
    /* basil: true answers only through ?expand[]=payments; basil: 'list' only through /invoice_payments */
    INV_EXPAND = opts.basil !== 'list'; INV_LISTOK = opts.basil === 'list';
    if (opts.keptStatus) SUBS.sub_keep.status = opts.keptStatus;
    REFUND_STATUS = opts.pending ? 'pending' : 'succeeded';
    REFUND_FAIL = !!opts.fail;
    var ev = { id: 'evt_dup', type: 'checkout.session.completed', data: { object: { id: 'cs_dup', object: 'checkout.session', mode: 'subscription', client_reference_id: kf2.id,
      customer: 'cus_dup', subscription: 'sub_dup', invoice: opts.noInvoice ? null : 'in_dup', amount_total: opts.amount == null ? 7500 : opts.amount,
      metadata: { row_id: kf2.id, hq_onboarded: '1', venue: 'Refund Pub' }, customer_details: { email: 'refund@pub.example' } } } };
    sent.length = 0;
    await vpaHandleStripeEvent(ENV, ev);
    var mails = sent.slice();
    if (opts.retry) { sent.length = 0; await vpaHandleStripeEvent(ENV, ev); await vpaHandleStripeEvent(ENV, ev); }
    var payer = mails.filter(function (m) { return /payment page was not used/.test(m.subject || ''); })[0];
    var hq = mails.filter(function (m) { return /second subscription was refused/.test(m.subject || ''); })[0];
    return { row: kf2, payer: words(payer && payer.html), hq: hq, calls: REFUND_CALLS.slice(), refunds: REFUNDS.slice(), audit: DB.vp_admin_audit.filter(function (a) { return a.action === 'second_subscription_refused'; }) };
  }
  var rf1 = await chargedRefusal({ retry: true });
  check('a refused page that took $75.00: ONE refund at Stripe, on the payment of THAT page\'s invoice (pi_dup), keyed to the session id',
    rf1.refunds.length === 1 && rf1.calls[0] && rf1.calls[0].body.payment_intent === 'pi_dup' && /cs_dup/.test(rf1.calls[0].key), rf1.calls);
  check('the same event delivered twice more: still ONE refund (never a double refund)', rf1.refunds.length === 1 && rf1.calls.every(function (c) { return c.key === rf1.calls[0].key; }), rf1.calls);
  check('the kept subscription\'s payment (pi_keep / ch_keep) is never refunded', rf1.calls.every(function (c) { return c.body.payment_intent !== 'pi_keep' && c.body.charge !== 'ch_keep'; }) && rf1.row.stripe_subscription_id === 'sub_keep', rf1.calls);
  check('the payer is told "We have refunded the $75.00 ... it shows on your card in a few days", only once Stripe answered',
    /We have refunded the \$75\.00 taken on that page\. It shows on your card in a few days\./.test(rf1.payer) && rf1.payer.indexOf('We will refund') === -1 && houseOk(rf1.payer), rf1.payer.slice(0, 500));
  check('HQ gets an FYI with the refund id (re_1), not "Action needed"', !!rf1.hq && /FYI/.test(rf1.hq.subject) && /re_1/.test(rf1.hq.html) && !/refund it in Stripe/.test(rf1.hq.html), rf1.hq && [rf1.hq.subject, rf1.hq.html]);
  check('the audit row records the refund', rf1.audit.length === 1 && rf1.audit[0].detail && rf1.audit[0].detail.refund_id === 're_1', rf1.audit.map(function (a) { return a.detail; }));
  var rf2 = await chargedRefusal({ fail: true });
  check('the refund FAILS at Stripe: the payer is told it will be refunded (never "we have refunded")',
    /We will refund the \$75\.00 taken on that page/.test(rf2.payer) && rf2.payer.indexOf('We have refunded') === -1, rf2.payer.slice(0, 400));
  check('and HQ gets "Action needed: refund by hand"', !!rf2.hq && /Action needed/.test(rf2.hq.subject) && /refund it in Stripe by hand/.test(rf2.hq.html), rf2.hq && rf2.hq.subject);
  var rf3 = await chargedRefusal({ amount: 0 });
  check('nothing taken on the page: no refund at all, and "Nothing was taken"', rf3.calls.length === 0 && /Nothing was taken on that page/.test(rf3.payer), [rf3.calls, rf3.payer.slice(0, 300)]);
  var rf4 = await chargedRefusal({ invSub: 'sub_keep' });
  check('the page\'s invoice turns out to belong to the KEPT subscription: no refund (unsure), HQ refunds by hand',
    rf4.calls.length === 0 && /We will refund/.test(rf4.payer) && !!rf4.hq && /Action needed/.test(rf4.hq.subject), [rf4.calls, rf4.hq && rf4.hq.subject]);
  var rf5 = await chargedRefusal({ noInvoice: true });
  check('the session names no invoice: the refused subscription\'s own latest invoice is refunded (pi_dup), once', rf5.refunds.length === 1 && rf5.calls[0].body.payment_intent === 'pi_dup', rf5.calls);

  /* Round 4 (R4-M1): live's invoices are the current (Basil) shape: the payment is found the way vpaLookupDecline finds it */
  var rb1 = await chargedRefusal({ basil: true });
  check('a current-shape invoice (no top-level payment_intent): the PAID payment is found through ?expand[]=payments and refunded once (pi_dup, never the cancelled attempt)',
    rb1.refunds.length === 1 && rb1.calls[0].body.payment_intent === 'pi_dup' && /We have refunded the \$75\.00/.test(rb1.payer), [rb1.calls, rb1.payer.slice(0, 200)]);
  var rb2 = await chargedRefusal({ basil: 'list' });
  check('the same when only /invoice_payments answers: refunded once, pi_dup', rb2.refunds.length === 1 && rb2.calls[0].body.payment_intent === 'pi_dup', rb2.calls);
  var rb3 = await chargedRefusal({ basil: true, invSub: 'sub_keep' });
  check('a current-shape invoice that belongs to the KEPT subscription (parent.subscription_details): no refund', rb3.calls.length === 0 && !!rb3.hq && /Action needed/.test(rb3.hq.subject), rb3.calls);
  /* R4-L2: a pending refund is "we are refunding", not "we have refunded" */
  var rb4 = await chargedRefusal({ pending: true });
  check('a refund Stripe answers PENDING: "We are refunding the $75.00 ... It shows on your card in a few days", never "We have refunded" (R4-L2)',
    /We are refunding the \$75\.00 taken on that page\. It shows on your card in a few days\./.test(rb4.payer) && rb4.payer.indexOf('We have refunded') === -1, rb4.payer.slice(0, 300));
  /* R4-L1: the kept plan is incomplete (a debit still clearing): the paid page's money is NOT refunded; HQ decides */
  var rb5 = await chargedRefusal({ keptStatus: 'incomplete' });
  check('the kept plan is only INCOMPLETE: the paid page is not refunded, HQ gets "Action needed" naming both, the payer is told we are checking which to keep (R4-L1)',
    rb5.calls.length === 0 && !!rb5.hq && /Action needed/.test(rb5.hq.subject) && /incomplete/.test(rb5.hq.html) && /checking which payment to keep/.test(rb5.payer) && rb5.payer.indexOf('We have refunded') === -1 && rb5.payer.indexOf('We are refunding') === -1, [rb5.calls, rb5.hq && rb5.hq.subject, rb5.payer.slice(0, 300)]);

  /* R3-L3: a CHARGED page whose cancel failed: one true sentence about the money (stopping it, and the refund), never "you will not be charged" */
  world();
  var cg = acct({ id: U(805), venue_name: 'Charged Pub', contact_email: 'charged@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_h1', created_at: daysAgo(5) });
  SUBS.sub_h1 = { id: 'sub_h1', status: 'active' }; SUBS.sub_h2 = { id: 'sub_h2', status: 'active' }; DELETE_FAIL.sub_h2 = true;
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_h2', type: 'checkout.session.completed', data: { object: { id: 'cs_h2', object: 'checkout.session', mode: 'subscription', client_reference_id: cg.id,
    customer: 'cus_h2', subscription: 'sub_h2', amount_total: 7500, metadata: { row_id: cg.id, hq_onboarded: '1', venue: 'Charged Pub' }, customer_details: { email: 'charged@pub.example' } } } });
  var chw = words((sent.filter(function (m) { return /payment page was not used/.test(m.subject || ''); })[0] || {}).html);
  check('charged AND the cancel failed: says the plan is being stopped and the $75.00 refunded, never also "you will not be charged" (R3-L3)',
    /We are stopping the payment plan that page started/.test(chw) && /We will refund the \$75\.00 taken on that page/.test(chw) && chw.indexOf('will not be charged') === -1 && houseOk(chw), chw.slice(0, 500));
  /* R2-L1: a group sign-up ("2 venues") whose first venue IS the kept account's venue is the same venue, not a different one */
  world();
  acct({ id: U(811), venue_name: 'Group Pub', contact_email: 'group@pub.example', status: 'card_on_file', stripe_subscription_id: 'sub_gk', created_at: daysAgo(2) });
  var gr = acct({ id: U(812), venue_name: 'Group Pub', contact_email: 'group@pub.example', status: 'pending', stripe_subscription_id: null, created_at: daysAgo(3), is_group: true,
    venues_json: [{ name: 'Group Pub', seats: 40 }, { name: 'Group Bowls', seats: 30 }] });
  SUBS.sub_gk = { id: 'sub_gk', status: 'trialing' }; SUBS.sub_gn = { id: 'sub_gn', status: 'trialing' };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_gn', type: 'checkout.session.completed', data: { object: { id: 'cs_gn', object: 'checkout.session', mode: 'subscription', client_reference_id: gr.id,
    customer: 'cus_gn', subscription: 'sub_gn', amount_total: 0, metadata: { row_id: gr.id, venue: '2 venues', is_group: '1' }, customer_details: { email: 'group@pub.example' } } } });
  var grw = words((sent.filter(function (m) { return /payment page was not used/.test(m.subject || ''); })[0] || {}).html);
  var grh = sent.filter(function (m) { return /second subscription was refused/.test(m.subject || ''); })[0];
  check('a group sign-up is never called "2 venues" in the words, and holding the kept venue it is not "a different venue" (R2-L1)',
    !!grw && grw.indexOf('2 venues') === -1 && !/did not set .* up as a second account/.test(grw) && !!grh && !/DIFFERENT venue/.test(grh.html), [grw.slice(0, 300), grh && grh.subject]);

  section('B6. The failed-card email on the try that pauses the games');
  async function failedCard(tries, plan) {
    world();
    var f = acct({ id: U(700 + tries), venue_name: 'Declined Pub', contact_email: 'dec@pub.example', status: 'active', stripe_subscription_id: 'sub_d', stripe_customer_id: 'cus_d', plan: plan || 'monthly' });
    var v = { id: U(800 + tries), name: 'Declined Pub', founding_id: f.id, status: 'active', suspended_reason: null };
    DB.vp_venues.push(v);
    SUBS.sub_d = { id: 'sub_d', status: 'past_due' };
    sent.length = 0;
    var ev = { id: 'evt_fail_' + tries, type: 'invoice.payment_failed', data: { object: { id: 'in_d' + tries, object: 'invoice', customer: 'cus_d', customer_email: 'dec@pub.example',
      amount_due: 10000, attempt_count: tries, billing_reason: 'subscription_cycle', subscription: 'sub_d', hosted_invoice_url: 'https://invoice.stripe.com/i/x', lines: { data: [] } } } };
    var th = null; try { await vpaHandleStripeEvent(ENV, ev); } catch (e) { th = String(e && e.message || e); }
    var m = sent.filter(function (x) { return /did not go through/.test(x.subject || ''); })[0];
    return { threw: th, v: v, mail: m, w: words(m && m.html) };
  }
  var f1 = await failedCard(1);
  check('monthly, first try: games still on, the email says they are running as normal (as before)',
    f1.threw === null && f1.v.status === 'active' && !!f1.mail && /running as normal/.test(f1.w) && !/paused until/i.test(f1.w), [f1.threw, f1.v.status, f1.w.slice(0, 300)]);
  var f2 = await failedCard(2);
  check('monthly, second try: the games are switched off', f2.threw === null && f2.v.status === 'suspended', [f2.threw, f2.v.status]);
  check('and the email NEVER says "running as normal" or "Nothing has changed"', !!f2.mail && !/running as normal/.test(f2.w) && !/Nothing has changed/.test(f2.w), f2.w.slice(0, 500));
  check('it says the games are paused until it is paid, and that paying now starts them again straight away',
    /Your games are paused until/.test(f2.w) && /start again straight away/.test(f2.w) && /Pay now/.test(f2.w), f2.w.slice(0, 600));
  check('the email is house words', houseOk(f2.w) && houseOk(f2.mail && f2.mail.subject), f2.w.slice(0, 200));
  var fa3 = await failedCard(3, 'annual');
  check('annual, third try: still on, still "running as normal"', fa3.v.status === 'active' && /running as normal/.test(fa3.w), [fa3.v.status, fa3.w.slice(0, 200)]);
  var fa4 = await failedCard(4, 'annual');
  check('annual, fourth try: switched off, and the email says paused (never running as normal)', fa4.v.status === 'suspended' && /Your games are paused until/.test(fa4.w) && !/running as normal/.test(fa4.w), [fa4.v.status, fa4.w.slice(0, 300)]);
  check('the audit row records that the email said paused', DB.vp_admin_audit.some(function (a) { return a.action === 'payment_failed_email' && a.detail && a.detail.paused === true; }), DB.vp_admin_audit.filter(function (a) { return a.action === 'payment_failed_email'; }).map(function (a) { return a.detail; }));

  /* S5: the switch-off fails -> the email says what is true (running) and HQ is told; L4: a venue already off for another reason */
  world();
  var ff = acct({ id: U(761), venue_name: 'Stuck Pub', contact_email: 'stuck@pub.example', status: 'active', stripe_subscription_id: 'sub_s', stripe_customer_id: 'cus_s', plan: 'monthly' });
  var fv = { id: U(762), name: 'Stuck Pub', founding_id: ff.id, status: 'active', suspended_reason: null };
  DB.vp_venues.push(fv); SUBS.sub_s = { id: 'sub_s', status: 'past_due' };
  FAIL['vp_venues:PATCH'] = 6;
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_sf', type: 'invoice.payment_failed', data: { object: { id: 'in_sf', object: 'invoice', customer: 'cus_s', customer_email: 'stuck@pub.example',
    amount_due: 5000, attempt_count: 2, billing_reason: 'subscription_cycle', subscription: 'sub_s', hosted_invoice_url: 'https://invoice.stripe.com/i/y', lines: { data: [] } } } }).catch(function () {});
  FAIL = {};
  var sm2 = sent.filter(function (x) { return /did not go through/.test(x.subject || ''); })[0], sw2 = words(sm2 && sm2.html);
  check('the switch-off FAILED (games still on): the email says running as normal, never paused (review S5)', fv.status === 'active' && !!sm2 && /running as normal/.test(sw2) && !/paused/.test(sw2), [fv.status, sw2.slice(0, 300)]);
  check('and HQ is told it could not switch the games off', sent.some(function (m) { return /could not switch the games off/.test(m.subject || ''); }), sent.map(function (m) { return m.subject; }));
  world();
  var of = acct({ id: U(771), venue_name: 'Off Pub', contact_email: 'off@pub.example', status: 'active', stripe_subscription_id: 'sub_o', stripe_customer_id: 'cus_o', plan: 'monthly' });
  DB.vp_venues.push({ id: U(772), name: 'Off Pub', founding_id: of.id, status: 'suspended', suspended_reason: 'admin' });
  SUBS.sub_o = { id: 'sub_o', status: 'past_due' };
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_of', type: 'invoice.payment_failed', data: { object: { id: 'in_of', object: 'invoice', customer: 'cus_o', customer_email: 'off@pub.example',
    amount_due: 5000, attempt_count: 2, billing_reason: 'subscription_cycle', subscription: 'sub_o', hosted_invoice_url: 'https://invoice.stripe.com/i/z', lines: { data: [] } } } });
  var ow = words((sent.filter(function (x) { return /did not go through/.test(x.subject || ''); })[0] || {}).html);
  check('a venue already off for ANOTHER reason (HQ): paused, but no promise that paying starts the games again (review L4)',
    /Your games are paused/.test(ow) && !/start again straight away/.test(ow) && /reply to this email so we can switch your games back on/.test(ow), ow.slice(0, 400));

  /* R2-L2: two venues, the second's switch-off fails: never "running as normal" while one is off */
  world();
  var pf2 = acct({ id: U(821), venue_name: 'Two Pubs', contact_email: 'two@pub.example', status: 'active', stripe_subscription_id: 'sub_p', stripe_customer_id: 'cus_p', plan: 'monthly' });
  var pv1 = { id: U(822), name: 'Pub One', founding_id: pf2.id, status: 'active', suspended_reason: null }, pv3 = { id: U(823), name: 'Pub Two', founding_id: pf2.id, status: 'active', suspended_reason: null };
  DB.vp_venues.push(pv1, pv3); SUBS.sub_p = { id: 'sub_p', status: 'past_due' }; PATCH_FAIL_IDS = [pv3.id];
  sent.length = 0;
  await vpaHandleStripeEvent(ENV, { id: 'evt_pp', type: 'invoice.payment_failed', data: { object: { id: 'in_pp', object: 'invoice', customer: 'cus_p', customer_email: 'two@pub.example',
    amount_due: 5000, attempt_count: 2, billing_reason: 'subscription_cycle', subscription: 'sub_p', hosted_invoice_url: 'https://invoice.stripe.com/i/p', lines: { data: [] } } } }).catch(function () {});
  PATCH_FAIL_IDS = [];
  var ppw = words((sent.filter(function (x) { return /did not go through/.test(x.subject || ''); })[0] || {}).html);
  var pph = sent.filter(function (m) { return /could not switch the games off/.test(m.subject || ''); })[0];
  check('and HQ\'s urgent email says what the venue was told: some venues off, some on, told some are paused, never "running as normal" (R3-L2)',
    !!pph && /some of its venues are paused/.test(pph.html) && pph.html.indexOf('running as normal') === -1, pph && pph.html);
  check('one venue switched off, the other\'s switch-off failed: the email says some venues are paused, never "running as normal" (R2-L2)',
    pv1.status === 'suspended' && pv3.status === 'active' && /Some of your venues are paused until it is paid\./.test(ppw) && /Some of your venues are paused until this is paid, so their game nights will not start/.test(ppw) && !/running as normal/.test(ppw), [pv1.status, pv3.status, ppw.slice(0, 300)]);

  section('B7. The plan-moved-up email for an annual plan');
  async function uplift(effective) {
    world();
    var f = acct({ id: U(900), venue_name: 'Big Night Pub', contact_email: 'big@pub.example', status: 'active', stripe_subscription_id: 'sub_u', stripe_customer_id: 'cus_u', plan: effective === 'pro_rata_now' ? 'annual' : 'monthly' });
    var v = { id: U(901), name: 'Big Night Pub', founding_id: f.id, status: 'active' };
    DB.vp_venues.push(v);
    DB.vp_admin_audit.push({ id: newId(), action: 'plan_uplift_after_three_big_nights', target: 'venue:' + v.id, created_at: new Date(Date.now() - 60000).toISOString(),
      detail: { from: 50, to: 75, nights: [60, 70, 80], effective: effective } });
    sent.length = 0;
    await vpaFirePlanUpliftEmail(ENV, 'cus_u');
    return sent.filter(function (m) { return /plan has moved up/.test(m.subject || ''); })[0];
  }
  var ua = await uplift('pro_rata_now');
  check('annual (pro rata now): the email is sent', !!ua, sent.map(function (m) { return m.subject; }));
  check('annual: NOWHERE does it say "Nothing extra is charged today" (the preview line said it)', !!ua && ua.html.indexOf('Nothing extra is charged today') === -1, ua && ua.html.slice(0, 400));
  check('annual: the preview line says the difference is charged today', !!ua && /moved from 50 to 75 players\. The difference for the rest of your year is charged today/.test(ua.html), ua && ua.html.slice(0, 600));
  /* L2: the annual charge could not be taken on the day (prorata.collected false): never "charged today" */
  world();
  var lf = acct({ id: U(902), venue_name: 'Late Pub', contact_email: 'late@pub.example', status: 'active', stripe_subscription_id: 'sub_l', stripe_customer_id: 'cus_l', plan: 'annual' });
  var lv = { id: U(903), name: 'Late Pub', founding_id: lf.id, status: 'active' }; DB.vp_venues.push(lv);
  DB.vp_admin_audit.push({ id: newId(), action: 'plan_uplift_after_three_big_nights', target: 'venue:' + lv.id, created_at: new Date(Date.now() - 60000).toISOString(),
    detail: { from: 50, to: 75, nights: [60, 70, 80], effective: 'pro_rata_now', prorata: { cents: 1000, collected: false } } });
  sent.length = 0; await vpaFirePlanUpliftEmail(ENV, 'cus_l');
  var ul = sent.filter(function (m) { return /plan has moved up/.test(m.subject || ''); })[0];
  check('annual, the pro rata charge NOT taken on the day: the preview says it is added to the next invoice, not charged today (review L2)',
    !!ul && /added to your next invoice/.test(ul.html) && ul.html.indexOf('charged today') === -1, ul && ul.html.slice(0, 300));
  var um = await uplift('next_invoice');
  check('monthly (next invoice): still "Nothing extra is charged today", as before', !!um && /moved from 50 to 75 players\. Nothing extra is charged today\./.test(um.html), um && um.html.slice(0, 400));
  check('the receipt notice no longer says the new plan only takes effect from the next invoice for every plan',
    /annual plan/.test(vpaUpliftNoticeHtml({ lines: { data: [{ description: 'Pub - Extra Player - 01/12/2026 (3rd big night, plan moved up)' }] } })), vpaUpliftNoticeHtml({ lines: { data: [{ description: 'x (3rd big night, plan moved up)' }] } }));
  check('both are house words', houseOk(words(ua && ua.html)) && houseOk(words(um && um.html)));

  section('B11. HQ Resend welcome to a PAUSED prospect');
  world();
  ENV.FOUNDING_CODES = 'OFFER-NOV-2099';   // the deal is open TODAY, but a pause took this prospect's offer away
  var pr = await call('/admin/prospect', { name: 'Paused Deck', first_name: 'Sam', email: 'sam@pauseddeck.example', postcode: '4000', entity_type: 'for_profit', send_welcome: false }, AS(ADMIN));
  check('set up: a prospect', pr.status === 200, pr.body);
  var pv = DB.vp_venues.filter(function (x) { return x.id === (pr.body.venue && pr.body.venue.id); })[0];
  var prow = DB.vp_prospects.filter(function (p) { return p.venue_id === pv.id; })[0];
  ['first_signin_at', 'free_month_ends_at', 'card_choice', 'card_choice_at', 'paused_at', 'cancelled_at'].forEach(function (k) { if (!(k in prow)) prow[k] = null; });
  prow.first_signin_at = daysAgo(60); prow.free_month_ends_at = daysAgo(30); prow.paused_at = daysAgo(29); prow.offer_rate = 2.5; prow.reminders_sent = [3, 23, 30];
  sent.length = 0;
  var rw = await call('/admin/resend-welcome', { venue_id: pv.id }, AS(ADMIN));
  var wm = sent.filter(function (m) { return /account is ready/.test(m.subject || ''); })[0];
  var ww = words(wm && wm.html);
  check('the card email goes (a paused prospect needs a card to come back on)', rw.status === 200 && rw.body.template === 'card' && !!wm, [rw.status, rw.body, sent.map(function (m) { return m.subject; })]);
  check('it never promises a free month: no "first month is on us", no "Nothing is charged when you add your card"',
    !/first month is on us/i.test(ww) && ww.indexOf('Nothing is charged when you add your card') === -1 && ww.indexOf('Your first payment is a month later') === -1, ww.slice(ww.indexOf('Your plan'), ww.indexOf('Your plan') + 400));
  check('it says the first payment is taken when the card is added', /first payment is taken when you add your card/.test(ww), ww.slice(ww.indexOf('Your plan'), ww.indexOf('Your plan') + 400));
  check('it quotes the rate /add-card will charge ($3.00, the pause took the offer), not today\'s deal ($2.50)', /at \$3\.00 each/.test(ww) && !/at \$2\.50 each/.test(ww), ww.slice(ww.indexOf('Your plan'), ww.indexOf('Your plan') + 300));
  check('no raw {{token}} or <!--IF left in it, and house words', !/\{\{[^}]+\}\}/.test(wm && wm.html) && !/<!--(IF|ENDIF):/.test(wm && wm.html) && houseOk(ww), (wm && wm.html || '').match(/\{\{[^}]+\}\}|<!--(IF|ENDIF):[a-z]+-->/g));
  /* the HQ welcome to a venue in its month (not a prospect, not paused) is word for word as before */
  sent.length = 0;
  await vpaFireHqWelcome(ENV, { foundingId: U(990), email: 'new@hq.example', venueName: 'Fresh Pub', slug: 'fresh-pub', seats: 40, plan: 'monthly', postcode: '4000' });
  var fw = words(sent[0] && sent[0].html);
  check('a new HQ venue (not paused) keeps "Your first month is on us" and "Nothing is charged when you add your card" at the deal rate',
    /Your first month is on us/.test(fw) && fw.indexOf('Nothing is charged when you add your card. Your first payment is a month later.') !== -1 && /at \$2\.50 each/.test(fw) && !/first payment is taken when you add your card/.test(fw), fw.slice(fw.indexOf('Your plan'), fw.indexOf('Your plan') + 400));

  if (bad) throw new Error('billing audit B: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
