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
var AUTH = [], SUBS = {}, STRIPE_HDRS = [], PRIOR_Q = [];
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
  if (/\/rest\/v1\/venueplay_founding\?or=/.test(u)) PRIOR_Q.push(u);
  if (u.indexOf('api.stripe.com') !== -1) {
    STRIPE_HDRS.push({ url: u, method: String(method).toUpperCase(), headers: (opts && opts.headers) || {} });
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
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; SUBS = {}; STRIPE_HDRS = [];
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
  section('B3. A venue that left can sign up again with the same email');
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(200), status: 'cancelled', stripe_subscription_id: 'sub_old_cancelled' });
  var b3a = await signup({});
  check('cancelled 200 days ago, OLD subscription id still on the row: let in (200, a Checkout is made), not "billing set up"',
    b3a.status === 200 && !!b3a.form && !/billing set up/.test(String(b3a.body.error || '')), [b3a.status, b3a.body]);
  check('returning inside 12 months: a 3 day trial, flagged returning (no second free month)',
    b3a.trialDays === 3 && b3a.form && b3a.form['subscription_data[metadata][returning]'] === '1', b3a.form && [b3a.trialDays, b3a.form['subscription_data[metadata][returning]']]);
  world();
  acct({ venue_name: 'The Old Pub', created_at: daysAgo(500), status: 'ended_unpaid', stripe_subscription_id: 'sub_old_unpaid' });
  var b3b = await signup({});
  check('ended unpaid, first signed up 500 days ago: let in with the full free month', b3b.status === 200 && b3b.trialDays === 30 && b3b.form['subscription_data[metadata][returning]'] === '0', [b3b.status, b3b.trialDays, b3b.body]);
  world();
  acct({ venue_name: 'The Live Pub', created_at: daysAgo(40), status: 'card_on_file', stripe_subscription_id: 'sub_live' });
  var b3c = await signup({});
  check('a LIVE account (card on file, subscription) on that email is still refused: 409, nothing written, no Checkout',
    b3c.status === 409 && b3c.rowsAdded === 0 && !b3c.form && /The Live Pub/.test(b3c.body.error || ''), [b3c.status, b3c.rowsAdded, b3c.body]);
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
  check('the words name the account and say to add the card to it, not "billing set up", not a free month',
    /Sunset Deck/.test(b4a.body.error || '') && /add your card/i.test(b4a.body.error || '') && !/billing set up/.test(b4a.body.error || '') && !/free month|first month/i.test(b4a.body.error || ''), b4a.body.error);
  check('the words are house words, and name no phone number on this public page (an email address only)',
    houseOk(b4a.body.error) && !/\d{2} \d{4} \d{4}/.test(b4a.body.error || '') && /hello@venueplay\.com\.au/.test(b4a.body.error || ''), b4a.body.error);
  check('the answer says what it is (existing_account, no_card) so the page can tell', b4a.body.existing_account === true && b4a.body.no_card === true, b4a.body);
  world();
  acct({ venue_name: 'Demo Bar', created_at: daysAgo(30), status: 'comp', stripe_subscription_id: null });
  var b4b = await signup({});
  check('a comp / demo account on that email: refused, nothing written, no Checkout, told it is on us',
    b4b.status === 409 && b4b.rowsAdded === 0 && !b4b.form && /Demo Bar/.test(b4b.body.error || '') && /on us/.test(b4b.body.error || '') && houseOk(b4b.body.error), [b4b.status, b4b.body]);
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
  var orInner = (function (u) { var m = /[?&]or=([^&]*)/.exec(u || ''); var d = m ? decodeURIComponent(m[1]) : ''; return d.replace(/^\(|\)$/g, ''); })(PRIOR_Q[0]);
  var unq = orInner.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  check('the or=() filter sent to the database has no raw bracket or extra comma from the mobile (two parts, both well formed)',
    !!PRIOR_Q[0] && !/[()]/.test(unq) && unq.split(',').length === 2 && /mobile\.(eq|ilike)\./.test(orInner), orInner);
  check('"(0412) 345,678" with an email that already has billing: still refused (the filter did not break and hide it)',
    b8a.status === 409 && !b8a.form && b8a.rowsAdded === 0, [b8a.status, b8a.body]);
  PRIOR_Q = [];
  var b8s = await signup({ mobile: '(07) 55,2' });
  var orShort = (function (u) { var m = /[?&]or=([^&]*)/.exec(u || ''); var d = m ? decodeURIComponent(m[1]) : ''; return d.replace(/^\(|\)$/g, ''); })(PRIOR_Q[0]);
  check('too few digits for a mobile ("(07) 55,2"): sent quoted, so the filter still holds and the live account is still seen (409)',
    b8s.status === 409 && !/[()]/.test(orShort.replace(/"(?:[^"\\]|\\.)*"/g, '""')) && orShort.replace(/"(?:[^"\\]|\\.)*"/g, '""').split(',').length === 2, [b8s.status, orShort]);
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
