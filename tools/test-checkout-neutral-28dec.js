/* /checkout NEVER TELLS A STRANGER A VENUE'S NAME OR STANDING (audit 28 Dec 2026, A9-S2), AND CHECKS THE EMAIL AND MOBILE
   ITSELF (old 20 Dec signups-breaker S3, still open in A9).
   Before: the public /checkout answered anyone who typed an email that already had an account with the venue's name and
   how it pays: comp "(Royal Hotel), and it is on us", invoice "(Royal Hotel), paid by invoice", live "with billing set up
   (Royal Hotel)", and a no-card prospect got its own words plus a no_card field. The email and mobile were checked only in
   the browser ("@" and "call me maybe" got a lead row and a Stripe customer).
   Now: every existing-account kind gets VPA_ACCOUNT_NEUTRAL, 409, exactly { error, existing_account: true }; no venue name;
   no Stripe call or prospect read for the comp, invoice, no-card, held and live kinds (a CANCELLED account with a Stripe
   customer still makes one audit read and one Stripe bill check: review S-1, follow-up row; its body is still the same);
   a new email still gets its Checkout; a bad email or mobile is
   refused 400 before any lookup or write, by the same rules /start and the host sign-up use (vpaSignupEmailOk,
   vpaNormaliseMobileAU + vpaIsAuMobileE164). The card sign-up pages show a Sign in link under the words.

   Harness: tools/test-billing-audit-b-18dec.js lines 25-167, word for word. RUNS the real Worker via tools/rig-billing-worker.js.
   Run from the repo root:  jsc tools/test-checkout-neutral-28dec.js */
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

/* Every read of the prospect table (the held-prospect lookup the old no-card answer made, and only it). */
var PROSPECT_READS = 0, fetchBefore = globalThis.fetch;
globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_prospects\?/.test(String(url)) && (!opts || !opts.method || opts.method === 'GET')) PROSPECT_READS++; return fetchBefore(url, opts); };
var NEUTRAL = 'There is already a venueplay account with this email. Sign in at venueplay.com.au/app to see what to do next. If this is for a different venue, or you have moved pubs, email hello@venueplay.com.au. Nothing has been charged.';
function same(r) { return r.status === 409 && JSON.stringify(r.body) === JSON.stringify({ error: NEUTRAL, existing_account: true }); }
var NAMES = /Royal|Demo Bar|Invoice Club|Sunset Deck|Held Deck|Live Pub|Old Pub|Paid Pub/;

(async function () {
  section('1. Every kind of account already on the email gets the one answer, byte for byte');
  var KINDS = [
    ['comp (on us)', function () { acct({ venue_name: 'Demo Bar', status: 'comp', stripe_subscription_id: null }); }],
    ['paid by invoice', function () { acct({ venue_name: 'Invoice Club', status: 'active', stripe_subscription_id: null, bill_by_invoice: true }); }],
    ['prospect, no card yet', function () { acct({ venue_name: 'Sunset Deck', created_at: daysAgo(5), status: 'active', stripe_subscription_id: null }); }],
    ['prospect on hold past 90 days', function () { ENV.VPB_SELF_RESTART = '1'; var hf = acct({ venue_name: 'Held Deck', status: 'active', stripe_subscription_id: null });
      var hv = { id: newId(), name: 'Held Deck', founding_id: hf.id, status: 'suspended', closed_at: daysAgo(120), player_data_purged_at: daysAgo(20) }; DB.vp_venues.push(hv);
      DB.vp_prospects.push({ id: newId(), venue_id: hv.id, founding_id: hf.id, paused_at: daysAgo(130), cancelled_at: null, first_signin_at: daysAgo(170), free_month_ends_at: daysAgo(140) }); }],
    ['live, card on file (billing set up)', function () { acct({ venue_name: 'The Live Pub', status: 'card_on_file', stripe_subscription_id: 'sub_live' }); }],
    ['active paying', function () { acct({ venue_name: 'Paid Pub', status: 'active', stripe_subscription_id: 'sub_paid' }); }],
    ['ended unpaid', function () { acct({ venue_name: 'The Old Pub', status: 'ended_unpaid', stripe_subscription_id: 'sub_u', stripe_customer_id: 'cus_u' }); }],
    ['cancelled with a bill open', function () { acct({ venue_name: 'The Old Pub', status: 'cancelled', stripe_subscription_id: 'sub_o', stripe_customer_id: 'cus_owes' });
      INVOICES.cus_owes = [{ id: 'in_old', status: 'open', customer: 'cus_owes', amount_remaining: 4000, created: 1 }]; }],
  ];
  var seen = [];
  for (var i = 0; i < KINDS.length; i++) {
    world(); delete ENV.VPB_SELF_RESTART; PROSPECT_READS = 0; KINDS[i][1]();
    var r = await signup({});
    seen.push(JSON.stringify([r.status, r.body]));
    check(KINDS[i][0] + ': 409, exactly { error: the neutral line, existing_account: true }, nothing written, no Checkout',
      same(r) && r.rowsAdded === 0 && !r.form, [r.status, r.body, r.rowsAdded]);
    check(KINDS[i][0] + ': no venue name, no plan word (on us, invoice, billing set up, card, hold, owe)',
      !NAMES.test(r.body.error || '') && !/on us|invoice|billing set up|add your card|no card|hold|owe|owing/i.test(r.body.error || ''), r.body.error);
    if (i < 6) check(KINDS[i][0] + ': Stripe never asked and the prospect table never read (no lookup one kind makes and another does not)',
      STRIPE_HDRS.length === 0 && !PROSPECT_READS, [STRIPE_HDRS.length, PROSPECT_READS]);
  }
  check('all ' + KINDS.length + ' kinds: one status and one body between them (cannot be told apart from the answer)',
    seen.every(function (s) { return s === seen[0]; }), seen.filter(function (s, k) { return seen.indexOf(s) === k; }));
  check('the neutral line: venueplay lower case, no long dash, no phone, the sign-in address and hello@',
    houseOk(NEUTRAL) && /venueplay\.com\.au\/app/.test(NEUTRAL) && /hello@venueplay\.com\.au/.test(NEUTRAL) && !/\d{2} \d{4} \d{4}/.test(NEUTRAL), NEUTRAL);
  check('the Worker constant is that line', readFile('venueplay-backend/worker/venueplay-api-FULL.js').indexOf("const VPA_ACCOUNT_NEUTRAL = '" + NEUTRAL + "';") !== -1, 'VPA_ACCOUNT_NEUTRAL');

  section('2. A new email still gets its Checkout, as before');
  world();
  var n1 = await signup({ email: 'new@freshpub.example' });
  check('a new email: 200, one pending row, a Stripe Checkout made with a trial', n1.status === 200 && n1.rowsAdded === 1 && !!n1.form && n1.trialDays > 0, [n1.status, n1.rowsAdded, n1.trialDays, n1.body]);
  check('a new email: no existing_account in the answer', !('existing_account' in n1.body) && !n1.body.error, n1.body);
  world();
  acct({ venue_name: 'Other Pub', contact_email: 'someone@else.example', mobile: '0412345678', status: 'active', stripe_subscription_id: 'sub_x' });
  var n2 = await signup({ email: 'new@freshpub.example', mobile: '0412 345 678' });
  check('a new email whose mobile sits on another venue (moved pubs): still signed up, never refused', n2.status === 200 && !!n2.form && n2.rowsAdded === 1, [n2.status, n2.body]);
  world();
  var n3 = await signup({ email: 'new@freshpub.example', mobile: '+61 412 345 678' });
  check('+61 412 345 678 is a mobile: let in', n3.status === 200 && !!n3.form, [n3.status, n3.body]);

  section('3. A bad email or mobile is refused by the Worker, before any lookup or write');
  var BAD = [
    ['email "@"', { email: '@' }, /valid contact email/],
    ['email "pat@pub" (no dot)', { email: 'pat@pub' }, /valid contact email/],
    ['email with a space', { email: 'pat smith@pub.example' }, /valid contact email/],
    ['email with a comma', { email: 'pat,x@pub.example' }, /valid contact email/],
    ['email over 200 characters', { email: new Array(200).join('a') + '@pub.example' }, /valid contact email/],
    ['mobile "call me maybe"', { mobile: 'call me maybe' }, /Australian mobile/],
    ['mobile missing', { mobile: '' }, /Australian mobile/],
    ['mobile a landline (07 5555 1234)', { mobile: '07 5555 1234' }, /Australian mobile/],
    ['mobile a UK number (+44 7700 900123)', { mobile: '+44 7700 900123' }, /Australian mobile/],
    ['mobile too short (0412 345)', { mobile: '0412 345' }, /Australian mobile/],
  ];
  for (var j = 0; j < BAD.length; j++) {
    world(); PRIOR_Q = [];
    acct({ venue_name: 'Royal Hotel', status: 'active', stripe_subscription_id: 'sub_r' });   // even with an account there, the format is checked first
    var bres = await signup(BAD[j][1]);
    check(BAD[j][0] + ': 400 with the page\'s words, nothing written, no lookup, Stripe never asked',
      bres.status === 400 && BAD[j][2].test(bres.body.error || '') && bres.rowsAdded === 0 && !bres.form && PRIOR_Q.length === 0 && STRIPE_HDRS.length === 0 && !NAMES.test(bres.body.error || ''), [bres.status, bres.body, PRIOR_Q.length]);
  }
  check('the shared rule: vpaSignupEmailOk takes a plain address and refuses the bad ones',
    vpaSignupEmailOk('pat@thepub.example') && !vpaSignupEmailOk('@') && !vpaSignupEmailOk('a@b') && !vpaSignupEmailOk('a"b@c.d') && !vpaSignupEmailOk('a\\b@c.d') && !vpaSignupEmailOk(''), 'helper');
  check('/start and the host sign-up use that same rule, with their own words unchanged',
    vpsStartFields({ venue: 'The Pub', postcode: '4000', kind: 'pub', name: 'Pat', mobile: '0412345678', email: 'pat@pub' }).field === 'email'
    && vpsStartFields({ venue: 'The Pub', postcode: '4000', kind: 'pub', name: 'Pat', mobile: '0412345678', email: 'pat@pub' }).error === 'Enter your email.'
    && !vpsStartFields({ venue: 'The Pub', postcode: '4000', kind: 'pub', name: 'Pat', mobile: '0412345678', email: 'Pat@Pub.example' }).error
    && vhsFields({ name: 'Sam', mobile: '0412345678', business: 'Rock', email: 'sam@(rock).example' }).field === 'email'
    && !vhsFields({ name: 'Sam', mobile: '0412345678', business: 'Rock', email: 'sam@rock.example' }).error, 'fields');

  section('4. The card sign-up pages: an existing account is shown the words and a Sign in link');
  ['venueplay/index.html', 'venueplay/nsw.html'].forEach(function (p) {
    var h = readFile(p);
    var at = h.indexOf("data.existing_account === true");
    var blk = at >= 0 ? h.slice(at - 400, at + 600) : '';
    check(p + ': after showing the Worker\'s words, an existing_account answer adds a Sign in link to /app/',
      at > 0 && /showErr\(\(data && data\.error\)/.test(blk) && /si\.href = '\/app\/'/.test(blk) && /si\.textContent = 'Sign in'/.test(blk) && /errEl\.appendChild\(si\)/.test(blk), blk.slice(0, 300));
    check(p + ': the page keys on nothing but existing_account (no no_card, no plan words)', !/no_card|billing set up|paid by invoice/.test(h), p);
  });

  if (bad) throw new Error('checkout neutral: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
