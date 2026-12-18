/* HQ AUDIT, 18 DEC 2026 (builds/full-audit-18dec/C-hq.md): the Worker side of the faults that had no suite of their own.

   Runs the REAL billing Worker on tools/rig-billing-worker.js (a fake PostgREST that keeps every row) with a fake Stripe that keeps
   a customer's balance transactions. Only the admin check is stood in for (ROLE below). What is asserted is the database, the
   money and the answers, never which calls were made.

   Run from the repo root:  jsc tools/test-hq-audit-18dec.js
*/
load('tools/rig-billing-worker.js');
load('partyplay-backend/worker/_test-sha256.js');   // a real HMAC for the invite-back unsubscribe link (L3), as test-audit-search.js uses
if (typeof TextEncoder === 'undefined') globalThis.TextEncoder = function () { this.encode = function (s) { return { _s: String(s) }; }; };
if (typeof crypto === 'undefined' || !crypto.subtle) globalThis.crypto = { subtle: {
  importKey: function (fmt, k) { return Promise.resolve({ _k: k._s }); },
  sign: function (alg, key, msg) { return Promise.resolve(new Uint8Array(SHA.hmac(key._k, msg._s)).buffer); },
} };
if (typeof btoa === 'undefined') { btoa = function (s) { var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2), n = (a << 16) | ((b || 0) << 8) | (c || 0); o += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (isNaN(b) ? '=' : A[(n >> 6) & 63]) + (isNaN(c) ? '=' : A[n & 63]); } return o; }; }
var fails = 0, ran = 0, finished = false, ROLE = 'owner';
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function section(t) { print(''); print(t); }
vpaRequireAdmin = async function (request, env, roles) {
  if (!ROLE) return { error: 'This login is not a Gflam admin.', status: 403 };
  if (roles && roles.indexOf(ROLE) === -1) return { error: 'Your role (' + ROLE + ') is not permitted to do this.', status: 403 };
  return { actorId: 'admin-1', role: ROLE, label: 'Dean' };
};
async function call(fn, body) { return await fn(REQ(body), ENV, J); }

/* ---------------- the fake Stripe: one customer, its balance transactions (newest first, as Stripe lists them) ---------------- */
var ST, TXN_SEQ = 0;   // txn ids never repeat across worlds (a counter keyed on one must not meet an old one)
function stripeWorld(txns) { ST = { txns: txns.slice(), posts: [], n: 0, listFails: false }; }
function stripeBalance() { return ST.txns.reduce(function (n, t) { return n + t.amount; }, 0); }
function sres(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status,
  json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
function sform(body) { var o = {}; String(body || '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('=');
  o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); }); return o; }
var _rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (url.indexOf('api.stripe.com') === -1) return _rigFetch(url, opts);
  var method = opts.method || 'GET';
  if (/\/customers\/[^/?]+\/balance_transactions/.test(url) && method === 'GET') {
    if (ST.listFails) return sres(500, { error: { message: 'stripe is down' } });
    var newest = ST.txns.slice().reverse(), m = /starting_after=([^&]+)/.exec(url), from = 0;
    if (m) from = newest.map(function (t) { return t.id; }).indexOf(decodeURIComponent(m[1])) + 1;
    var page = newest.slice(from, from + 100);
    return sres(200, { object: 'list', data: page, has_more: from + 100 < newest.length });
  }
  if (/\/customers\/[^/?]+\/balance_transactions$/.test(url) && method === 'POST') {
    var ik = null, hh = opts.headers || {}; for (var hk in hh) if (hk.toLowerCase() === 'idempotency-key') ik = hh[hk];
    ST.idem = ST.idem || {};
    if (ik && ST.idem[ik]) return sres(200, ST.idem[ik]);   // Stripe hands back the first answer for a key it has seen
    var f = sform(opts.body); ST.posts.push(f);
    var t = { id: 'cbtxn_rev' + (++TXN_SEQ), amount: +f.amount, description: f.description, created: Math.floor(Date.now() / 1000),
              metadata: f['metadata[reverses]'] ? { reverses: f['metadata[reverses]'] } : {} }; ST.txns.push(t);
    if (ik) ST.idem[ik] = t;
    return sres(200, t);
  }
  if (/\/v1\/invoices\?/.test(url) && method === 'GET') {
    var ig = +(/created\[gte\]=(\d+)/.exec(decodeURIComponent(url)) || [0, 0])[1], il = +(/created\[lt\]=(\d+)/.exec(decodeURIComponent(url)) || [0, 9e12])[1];
    var all = (ST.invoices || []).filter(function (x) { return x.created >= ig && x.created < il; }).sort(function (x, y) { return y.created - x.created; });   // newest first
    var sa = /starting_after=([^&]+)/.exec(url), st0 = sa ? all.map(function (x) { return x.id; }).indexOf(decodeURIComponent(sa[1])) + 1 : 0;
    ST.invPages = (ST.invPages || 0) + 1;
    return sres(200, { data: all.slice(st0, st0 + 100), has_more: st0 + 100 < all.length }); }
  if (/\/v1\/refunds\?/.test(url) && method === 'GET') {
    if (ST.refundsFail) return sres(500, { error: { message: 'stripe is down' } });
    return sres(200, { data: ST.refunds || [], has_more: false }); }
  if (/\/customers\/[^/?]+$/.test(url) && method === 'GET') return ST.custFails ? sres(500, { error: { message: 'stripe is down' } }) : sres(200, { id: 'cus_1', balance: stripeBalance() });
  /* Coupons and the subscription's ONE discount slot (review r5: the percent path). Keys replay like the balance credit. */
  var ck = null, ch = opts.headers || {}; for (var ck2 in ch) if (ck2.toLowerCase() === 'idempotency-key') ck = ch[ck2];
  ST.idem = ST.idem || {}; ST.coupons = ST.coupons || {};
  if (/\/v1\/coupons$/.test(url) && method === 'POST') {
    if (ck && ST.idem[ck]) return sres(200, ST.idem[ck]);
    var cf = sform(opts.body), cp = { id: 'coup_' + (++TXN_SEQ), percent_off: +cf.percent_off }; ST.coupons[cp.id] = cp; if (ck) ST.idem[ck] = cp; return sres(200, cp); }
  if (/\/v1\/coupons\/[^/?]+$/.test(url) && method === 'DELETE') { var cdel = decodeURIComponent(url.split('/').pop()); delete ST.coupons[cdel]; return sres(200, { id: cdel, deleted: true }); }
  if (/\/subscriptions\/[^/?]+\/discount$/.test(url) && method === 'DELETE') { ST.subDiscount = null; return sres(200, { deleted: true, id: 'di_1' }); }
  /* POST subscriptions/:id with discounts: the list is REPLACED by what is sent (review r9): discounts= (empty) clears it; an entry
     [discount]=<id> keeps that existing discount; [coupon]=<id> adds that coupon. ST.subExtra holds other discounts (an offer code). */
  if (/\/subscriptions\/[^/?]+$/.test(url) && method === 'POST') { var sf = sform(opts.body);
    if (sf.discounts === '') { ST.subDiscount = null; ST.subExtra = []; return sres(200, { id: 'sub_1', discounts: [] }); }
    var keepIds = [], newCoupon = sf.coupon || null;
    Object.keys(sf).forEach(function (k) { var km = /^discounts\[(\d+)\]\[(discount|coupon)\]$/.exec(k); if (!km) return; if (km[2] === 'discount') keepIds.push(sf[k]); else newCoupon = sf[k]; });
    if (newCoupon && !ST.coupons[newCoupon]) return sres(400, { error: { type: 'invalid_request_error', message: 'No such coupon: ' + newCoupon } });
    if (newCoupon) { ST.subDiscount = newCoupon; return sres(200, { id: 'sub_1' }); }
    if (keepIds.indexOf('di_1') === -1) ST.subDiscount = null;
    ST.subExtra = (ST.subExtra || []).filter(function (x) { return keepIds.indexOf(x.id) !== -1; });
    return sres(200, { id: 'sub_1' }); }
  /* THE LIVE SHAPE (review r7): a Discount carries its coupon at source.coupon, an id unless expanded (discounts.source.coupon), as
     overage-charge.test.js read live on 11 Dec 2026. ST.oldShape = true answers the older discount.coupon object instead. */
  if (/\/subscriptions\//.test(url) && method === 'GET') {
    if (ST.subReadFails) return sres(500, { error: { type: 'api_error', message: 'stripe is down' } });
    var expandedC = /discounts\.source\.coupon/.test(decodeURIComponent(url));
    var cObj = ST.subDiscount ? { id: ST.subDiscount, name: 'venueplay: The Royal', percent_off: (ST.coupons[ST.subDiscount] || {}).percent_off } : null;
    var disc = (!ST.subDiscount ? [] : ST.oldShape ? [{ id: 'di_1', coupon: cObj }]
      : [{ object: 'discount', id: 'di_1', source: { type: 'coupon', coupon: expandedC ? cObj : ST.subDiscount } }])
      ;
    var extras = (ST.subExtra || []).map(function (x) { return { object: 'discount', id: x.id, source: { type: 'coupon', coupon: expandedC ? { id: x.coupon, name: x.coupon } : x.coupon } }; });
    disc = ST.extraFirst ? extras.concat(disc) : disc.concat(extras);
    return sres(200, { id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ id: 'si_1', price: { id: 'price_S_M' }, quantity: 40 }] }, discounts: disc }); }
  return sres(200, { id: 'x' });
};

/* HOOK(url, opts, real) may answer a Stripe or database call instead (a refusal, a lost answer): review r5's harness. */
var HOOK = null, _fHook = globalThis.fetch;
globalThis.fetch = function (url, opts) { if (HOOK) { var hr = HOOK(String(url), opts || {}, _fHook); if (hr) return hr; } return _fHook(url, opts); };
function idemOf(opts) { var h = (opts && opts.headers) || {}; for (var k in h) if (k.toLowerCase() === 'idempotency-key') return h[k]; return null; }
function discountWorld(txns) {
  DB = {}; sent.length = 0;
  DB.venueplay_founding = [{ id: 'f1', plan: 'monthly', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }];
  DB.vp_venues = [{ id: 'v1', name: 'The Royal', founding_id: 'f1' }];
  DB.vp_discounts = [{ id: 'd1', target_type: 'venue', target_id: 'v1', kind: 'credit', value_numeric: 200, stripe_txn_id: 'cbtxn_disc', stripe_coupon_id: null }];
  stripeWorld(txns);
}

(async function () {
  section('H2  removing a used-up dollar discount must not take back other credits on the balance');
  /* September: a $200 discount. October's invoice used all of it. November: a $300 yearly-cut credit lands. Dean tidies the old row. */
  discountWorld([
    { id: 'cbtxn_disc', amount: -20000, created: 1 },
    { id: 'cbtxn_inv_oct', amount: 20000, created: 2, type: 'applied_to_invoice' },
    { id: 'cbtxn_cut', amount: -30000, created: 3 }]);
  var r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('the used-up discount is removed and nothing is taken back', r.status === 200 && ST.posts.length === 0 && /nothing to take back/.test(r.body.reversed || ''), [r, ST.posts]);
  check('the $300.00 yearly-cut credit is still all there', stripeBalance() === -30000, stripeBalance());

  /* Two credits before one invoice: the $200 discount (1 Sept), a $300 yearly-cut credit (20 Sept), and October's $200 invoice. The oldest
     credit is used first, so the discount is the one used up, and tidying it away takes nothing from the $300. */
  discountWorld([
    { id: 'cbtxn_disc', amount: -20000, created: 1 },
    { id: 'cbtxn_cut', amount: -30000, created: 2 },
    { id: 'cbtxn_inv_oct', amount: 20000, created: 3 }]);
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('the older discount is the credit October used: nothing is taken back, the $300.00 stays whole', r.status === 200 && ST.posts.length === 0 && stripeBalance() === -30000, [r.body, ST.posts]);

  /* Half used: $200 discount, a $120 invoice used part of it, then a $300 free-month credit. Only the $80 left of the discount comes back. */
  discountWorld([
    { id: 'cbtxn_disc', amount: -20000, created: 1 },
    { id: 'cbtxn_inv', amount: 12000, created: 2 },
    { id: 'cbtxn_free', amount: -30000, created: 3 }]);
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('a half-used discount takes back only its own $80.00, never the $300.00 free month', r.status === 200 && ST.posts.length === 1 && +ST.posts[0].amount === 8000 && stripeBalance() === -30000, [r.body, ST.posts]);

  /* Untouched: the whole $200 comes back, as before. */
  discountWorld([{ id: 'cbtxn_cut', amount: -30000, created: 0 }, { id: 'cbtxn_disc', amount: -20000, created: 1 }]);
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('an unused discount is taken back in full ($200.00), the other credit stays', r.status === 200 && ST.posts.length === 1 && +ST.posts[0].amount === 20000 && stripeBalance() === -30000, [r.body, ST.posts]);

  /* Stripe will not list the transactions: take nothing rather than another credit's money. */
  discountWorld([{ id: 'cbtxn_disc', amount: -20000, created: 1 }]);
  ST.listFails = true;
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('if the transactions cannot be read, nothing is taken back', ST.posts.length === 0 && stripeBalance() === -20000, [r.body, ST.posts]);
  check('R1-2: and the discount row is KEPT, HQ is told to try again (502), never "already used"', r.status === 502 && DB.vp_discounts.length === 1 && !/already been used/.test(JSON.stringify(r.body)), r);
  discountWorld([{ id: 'cbtxn_other', amount: -20000, created: 1 }]);   // the discount's own credit is not on the list
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('R1-2, R2-3: a credit that cannot be found on the list is not "already used": row kept, nothing taken, and the words say to check Stripe by hand (not "try again")',
    r.status === 409 && DB.vp_discounts.length === 1 && ST.posts.length === 0 && /in Stripe/.test(r.body.error) && !/Try again/.test(r.body.error), r);
  discountWorld([{ id: 'cbtxn_disc', amount: -20000, created: 1 }]); ST.custFails = true;
  r = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('R1-2: a customer balance Stripe will not give is not a balance of 0: row kept, 502', r.status === 502 && DB.vp_discounts.length === 1 && ST.posts.length === 0, r);


  section('H3b  Remove a player acts on the person whose rows are on screen, never a newer search');
  /* The REAL Remove a player block lifted out of hq.html, on a small fake page. workerPost answers only when the test says so. */
  var HQ = readFile('venueplay/app/hq.html');
  var a0 = HQ.indexOf('/* Remove a player who has asked.'), a1 = HQ.indexOf('/* Our own marketing list.');
  check('found the Remove a player block in hq.html', a0 > 0 && a1 > a0);
  var RP = HQ.slice(a0, a1);
  function el(id) { return { id: id, value: '', innerHTML: '', textContent: '', disabled: false, h: {}, addEventListener: function (t, f) { this.h[t] = f; } }; }
  var PAGE = { rpFind: el('rpFind'), rpResults: el('rpResults'), rpMsg: el('rpMsg'), rpQuery: el('rpQuery') };
  var POSTS = [];
  function fakePost(path, body) { var d = {}; d.p = new Promise(function (res) { d.res = res; }); POSTS.push({ path: path, body: body, answer: d.res }); return d.p; }
  (new Function('$', 'workerPost', 'esc', 'fmtWhen', 'loadAuditOnly', 'setTimeout', RP))(
    function (id) { return PAGE[id]; }, fakePost, function (x) { return String(x); }, function (x) { return String(x); }, function () {}, function () {});
  function settle() { drainMicrotasks(); }
  function rowButton(vid) {   // a button exists only while its row is painted
    if (PAGE.rpResults.innerHTML.indexOf('data-rpvenue="' + vid + '"') === -1) return null;
    var attrs = { 'data-rpvenue': vid };
    var b = { textContent: '', disabled: false, getAttribute: function (k) { return k in attrs ? attrs[k] : null; },
      setAttribute: function (k, v) { attrs[k] = v; }, removeAttribute: function (k) { delete attrs[k]; } };
    b.closest = function () { return b; };
    return b;
  }
  function tap(b) { PAGE.rpResults.h.click({ target: b }); }
  PAGE.rpQuery.value = 'a@example.com'; PAGE.rpFind.h.click(); settle();
  POSTS[0].answer({ ok: true, venues: [{ venue_id: 'vA', venue_name: 'Pub A', records: 1 }] }); settle();
  PAGE.rpQuery.value = 'b@example.com'; PAGE.rpFind.h.click(); settle();   // B's answer is still on its way
  var stale = rowButton('vA');
  if (stale) { tap(stale); tap(stale); settle(); }
  var removes = POSTS.filter(function (p) { return p.path === '/admin/player-remove'; });
  check('H3b: searching B clears A\'s rows at once, so nothing can be removed from a stale row', !stale && removes.length === 0, removes.map(function (p) { return p.body; }));
  check('H3b: and no remove is ever sent with B\'s address for A\'s venue', !removes.some(function (p) { return p.body.q === 'b@example.com' && p.body.venue_id === 'vA'; }), removes.map(function (p) { return p.body; }));
  POSTS[1].answer({ ok: true, venues: [{ venue_id: 'vB', venue_name: 'Pub B', records: 1 }] }); settle();
  var bb = rowButton('vB'); if (bb) { tap(bb); tap(bb); settle(); }
  removes = POSTS.filter(function (p) { return p.path === '/admin/player-remove'; });
  check('H3b: B\'s own row removes B at B\'s venue', removes.length === 1 && removes[0].body.q === 'b@example.com' && removes[0].body.venue_id === 'vB', removes.map(function (p) { return p.body; }));
  /* Two searches in flight, answered out of order: the newer search's rows stay. */
  var n0 = POSTS.length;
  PAGE.rpQuery.value = 'c@example.com'; PAGE.rpFind.h.click(); settle();
  PAGE.rpQuery.value = 'd@example.com'; PAGE.rpQuery.h.keydown({ key: 'Enter' }); settle();
  POSTS[n0 + 1].answer({ ok: true, venues: [{ venue_id: 'vD', venue_name: 'Pub D', records: 1 }] }); settle();
  POSTS[n0].answer({ ok: true, venues: [{ venue_id: 'vC', venue_name: 'Pub C', records: 1 }] }); settle();
  check('H3b: an older search answering late does not paint over the newer one', !!rowButton('vD') && !rowButton('vC'), PAGE.rpResults.innerHTML.slice(0, 200));
  PAGE.rpQuery.value = 'e@example.com';   // typed, not yet searched: D's rows are still the ones on screen
  var db = rowButton('vD'); if (db) { tap(db); tap(db); settle(); }
  var last = POSTS[POSTS.length - 1];
  check('H3b: and D\'s row removes D, even with another address typed in the box but not searched', last.path === '/admin/player-remove' && last.body.q === 'd@example.com' && last.body.venue_id === 'vD', last.body);

  section('M1  Mark as test / Mark as house: owner only, on a venue that exists');
  DB = {}; DB.vp_venues = [{ id: 'v1', name: 'The Royal' }];
  function marks() { return (DB.vp_admin_audit || []).filter(function (a) { return /^venue_(un)?marked_(test|house)$/.test(a.action); }); }
  var roles = ['staff', 'accounts'];
  for (var ri = 0; ri < roles.length; ri++) {
    ROLE = roles[ri];
    var m1 = await call(vpaHandleAudit, { action: 'venue_marked_test', target: 'venue:v1' });
    var m2 = await call(vpaHandleAudit, { action: 'venue_marked_house', target: 'venue:v1' });
    check('M1: ' + (ROLE === 'accounts' ? 'an ' : 'a ') + ROLE + ' login cannot mark a venue test or house (403, nothing written)', m1.status === 403 && m2.status === 403 && marks().length === 0, [m1, m2, marks()]);
  }
  ROLE = 'owner';
  var mo = await call(vpaHandleAudit, { action: 'venue_marked_test', target: 'venue:v1', detail: { name: 'The Royal' } });
  check('M1: the owner can, and the mark is written', mo.status === 200 && marks().length === 1 && marks()[0].target === 'venue:v1', [mo, marks()]);
  var mx = await call(vpaHandleAudit, { action: 'venue_marked_house', target: 'venue:nope' });
  var mz = await call(vpaHandleAudit, { action: 'venue_marked_house', target: 'coaster-play:x' });
  check('M1: a mark on a venue that is not there, or on something that is not a venue, is refused', mx.status === 404 && mz.status === 400 && marks().length === 1, [mx, mz]);
  FAIL['vp_venues:GET'] = 1;
  var mf = await call(vpaHandleAudit, { action: 'venue_unmarked_test', target: 'venue:v1' });
  FAIL['vp_venues:GET'] = 0;
  check('M1: if the venue cannot be checked, nothing is written (503)', mf.status === 503 && marks().length === 1, mf);
  ROLE = 'staff';
  var vs = await call(vpaHandleAudit, { action: 'view_as', target: 'venue:v1' });
  check('M1: a staff login still logs View as and the other marks it always could', vs.status === 200, vs);
  ROLE = 'owner';
  var rowHtml = HQ.slice(HQ.indexOf('// Marks it ours. Off every count and chase list'), HQ.indexOf('<a class="mini" href="settings.html?venue='));
  check('M1: hq.html shows Mark as a test venue and Mark as a house venue to an owner login only',
    /\(S\.adminRole==="owner" \? '<button class="mini" data-testflag=/.test(rowHtml) && /\(S\.adminRole==="owner" \? '<button class="mini" data-houseflag=/.test(rowHtml), rowHtml.slice(0, 300));

  section('M2  a help desk reply goes to the customer once');
  async function safe(fn, body) { try { return await call(fn, body); } catch (e) { return { status: 500, threw: String(e && e.message || e) }; } }
  function tkt(id, email) { return { id: id, ticket_no: 2001, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', subject: 'TV will not connect',
    message: 'Help please', contact_name: 'Kim', contact_email: email, channel: 'email', created_at: '2026-12-18T00:00:00Z' }; }
  var T1 = '11111111-1111-4111-8111-111111111111', T2 = '22222222-2222-4222-8222-222222222222';
  DB = {}; sent.length = 0; ROLE = 'owner';
  DB.vp_help_tickets = [tkt(T1, 'kim@royal.example'), tkt(T2, 'lee@anchor.example')];
  function mailsTo(a) { return sent.filter(function (m) { return (m.to || []).indexOf(a) !== -1; }).length; }
  /* "Send" and "Send and close" (or two tabs) at the same moment: both pass the one-a-day check before either reply is written down. */
  var both = await Promise.all([safe(helpAdminReply, { id: T1, body: 'Hi Kim, try turning the TV off and on.' }),
                                safe(helpAdminReply, { id: T1, body: 'Hi Kim, try turning the TV off and on.', close: true })]);
  check('M2: two sends of one reply at once email the customer ONCE', mailsTo('kim@royal.example') === 1, [mailsTo('kim@royal.example'), both.map(function (r) { return r.status + ' ' + JSON.stringify(r.body || r.threw).slice(0, 120); })]);
  check('M2: and the one held back says a reply is already on its way, sending nothing', both.filter(function (r) { return r.status === 409 && r.body && r.body.in_flight; }).length === 1, both.map(function (r) { return r.status; }));
  /* R1-3 (review r1): two tabs both on the one-a-day hold both press Send anyway. */
  var T3 = '33333333-3333-4333-8333-333333333334';
  DB.vp_help_tickets.push(tkt(T3, 'kim@royal.example'));
  var held3 = await safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.' });
  var k0 = mailsTo('kim@royal.example');
  var any3 = await Promise.all([safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.', send_anyway: true }),
                                safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.', send_anyway: true })]);
  check('R1-3: the second reply to Kim is held first (one a day)', held3.status === 409 && held3.body.already_replied === true, held3);
  check('R1-3: two Send anyway taps at once (two tabs) email her ONCE', mailsTo('kim@royal.example') === k0 + 1, [mailsTo('kim@royal.example') - k0, any3.map(function (r) { return r.status; })]);
  /* R1-3, round 2: a Send anyway is keyed on the hold it answers (held_at, the last reply the hold showed). A NEW hold (after the reply
     that just went) is a new decision and goes, even with the same words inside the minute; the same hold from two tabs goes once. */
  var heldA = await safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.' });
  var k1 = mailsTo('kim@royal.example');
  var anyB = await Promise.all([safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.', send_anyway: true, held_at: heldA.body.last_at }),
                                safe(helpAdminReply, { id: T3, body: 'Hi Kim, one more thing about the TV.', send_anyway: true, held_at: heldA.body.last_at })]);
  check('R1-3: Send anyway on a NEW hold goes (once), though the same words went a moment ago', heldA.status === 409 && !!heldA.body.last_at && mailsTo('kim@royal.example') === k1 + 1, [heldA.body.last_at, mailsTo('kim@royal.example') - k1, anyB.map(function (r) { return r.status; })]);
  /* The email goes, then the note will not write. "Try again" here would email them a second time. */
  FAIL['vp_help_ticket_notes:POST'] = 1;
  var nf = await safe(helpAdminReply, { id: T2, body: 'Hi Lee, the code is on the TV.' });
  FAIL['vp_help_ticket_notes:POST'] = 0;
  check('M2: when the note fails after the email went, HQ is told it SENT (ok, not_saved), never "did not send, try again"',
    mailsTo('lee@anchor.example') === 1 && nf.status === 200 && nf.body.ok === true && nf.body.not_saved === true && /Do not send it again/.test(nf.body.warning || ''), nf);
  check('M2: and the send is still on the audit trail (help_reply_sent)', (DB.vp_admin_audit || []).some(function (a) { return a.action === 'help_reply_sent' && a.detail && a.detail.to_domain === 'anchor.example'; }), (DB.vp_admin_audit || []).map(function (a) { return a.action; }));

  /* The REAL vp-helpdesk-hq.js on a small fake HQ: one ticket open, "Send" then "Send and close" tapped while the first is on its way. */
  var HD = await (async function () {
    var made = [], byId = {}, asks = [];
    function El(id) {
      var cls = {}, e = { id: id || '', style: {}, value: '', textContent: '', innerHTML: '', disabled: false, handlers: {}, parentNode: null,
        classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
                     toggle: function (c, f) { var w = f === undefined ? !cls[c] : !!f; if (w) cls[c] = 1; else delete cls[c]; return w; } },
        addEventListener: function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); },
        fire: function (t, ev) { (e.handlers[t] || []).forEach(function (f) { f.call(e, ev || {}); }); },
        setAttribute: function () {}, getAttribute: function () { return null; }, querySelectorAll: function () { return []; }, querySelector: function () { return null; },
        appendChild: function (c) { c.parentNode = e; return c; }, insertBefore: function (c) { c.parentNode = e; return c; }, removeChild: function () {},
        getBoundingClientRect: function () { return { top: 0 }; }, focus: function () {}, click: function () {}, scrollIntoView: function () {} };
      return e;
    }
    var NOT_YET = { hdTab: 1, paneHelpdesk: 1, showTestWrap: 1, hdAgain: 1, hdConfirm: 1 };
    var app = El('app'); app.style.display = 'block'; byId.app = app; byId.paneVenues = El('paneVenues'); byId.paneVenues.parentNode = El('main');
    byId.hdListWrap = El('hdListWrap'); byId.hdTicket = El('hdTicket'); byId.hdTicket.classList.add('hidden');
    var doc = { getElementById: function (i) {
        for (var k = 0; k < made.length; k++) if (made[k].id === i) return made[k];
        if (NOT_YET[i]) return null; return byId[i] || (byId[i] = El(i)); },
      createElement: function () { var e = El(''); made.push(e); return e; },
      querySelector: function () { return null; }, querySelectorAll: function () { return []; }, addEventListener: function () {}, hidden: false, body: El('body') };
    var TK = { id: 'T2001', ticket_no: 2001, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', subject: 'TV will not connect', contact_name: 'Kim', contact_email: 'kim@royal.example', venue_id: 'V10' };
    var W = { document: doc, navigator: {}, innerHeight: 800, pageYOffset: 0, scrollTo: function () {},
      location: { hash: '#helpdesk', pathname: '/app/hq.html', search: '' }, addEventListener: function () {},
      history: { state: null, pushState: function (st, t, u) { W.history.state = st; W.location.hash = u; }, replaceState: function () {}, back: function () {} },
      fetch: function (url, o) { var path = String(url).replace(/^.*(\/admin\/)/, '$1'); asks.push(path);
        if (path === '/admin/help/reply' || path === '/admin/help/note' || path === '/admin/help/block') return new Promise(function () {});   // on its way, and stays there
        var j = path === '/admin/help/get' ? { ticket: TK, notes: [] } : { error: 'stand-in' };
        return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve(j); } }); } };
    (new Function('window', 'setTimeout', 'setInterval', readFile('venueplay/app/vp-helpdesk-hq.js')))(W, function () {}, function () {});
    async function settle() { for (var q = 0; q < 12; q++) await null; }
    doc.getElementById('hdRows').fire('click', { target: { closest: function () { return { getAttribute: function () { return 'T2001'; } }; } } });
    await settle();
    doc.getElementById('hdtReply').value = 'Hi Kim, try turning the TV off and on.';
    var go = doc.getElementById('hdtReplyGo'), cl = doc.getElementById('hdtReplyClose');
    var wired = (go.handlers.click || []).length > 0 && (cl.handlers.click || []).length > 0;
    go.fire('click'); await settle();
    var closeOff = cl.disabled === true;
    cl.fire('click'); await settle();
    go.fire('click'); await settle();
    var nt = doc.getElementById('hdtNoteGo'); doc.getElementById('hdtNote').value = 'Called them back';
    nt.fire('click'); await settle(); nt.fire('click'); await settle();
    var be = doc.getElementById('hdBlockEmail'); be.fire('click'); await settle(); be.fire('click'); await settle();
    return { wired: wired, replies: asks.filter(function (a) { return a === '/admin/help/reply'; }).length, closeOff: closeOff,
             notes: asks.filter(function (a) { return a === '/admin/help/note'; }).length, blocks: asks.filter(function (a) { return a === '/admin/help/block'; }).length };
  })().catch(function (e) { return { threw: String(e && e.stack || e) }; });
  check('M2: HQ ticket opened on the fake page and its two send buttons listen', HD.wired === true, HD);
  check('M2: Send, then Send and close, then Send again while the first is on its way: ONE reply request', HD.replies === 1, HD);
  check('M2: and Send and close is greyed out while Send is on its way', HD.closeOff === true, HD);
  check('L4: Add note tapped twice while the first is on its way: ONE note', HD.notes === 1, HD);
  check('L4: Block tapped twice while the first is on its way: ONE block', HD.blocks === 1, HD);

  section('M3  two tabs record one dollar credit as ONE discount row');
  discountWorld([]); DB.vp_discounts = []; ROLE = 'owner';
  var d3 = { target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 50, note: 'sorry about Friday', attempt: 'att-m3-00000001' };   // one press, sent twice
  var two3 = await Promise.all([call(vpaHandleDiscount, d3), call(vpaHandleDiscount, d3)]);
  var applied3 = (DB.vp_admin_audit || []).filter(function (a) { return a.action === 'discount_applied'; });
  check('M3: one $50.00 credit in Stripe, ONE vp_discounts row and ONE discount_applied audit row', ST.posts.length === 1 && DB.vp_discounts.length === 1 && applied3.length === 1, [ST.posts.length, DB.vp_discounts.length, applied3.length, two3.map(function (r) { return r.status; })]);
  check('M3: neither tap is told it failed in a way that invites a third (ok, or "already being recorded")', two3.every(function (r) { return r.status === 200 || (r.status === 409 && r.body.in_flight); }), two3);
  var again3 = await call(vpaHandleDiscount, d3);
  check('M3: the same tap again later the same day answers the row already there, no new row', again3.status === 200 && again3.body.already === true && again3.body.discount.id === DB.vp_discounts[0].id && DB.vp_discounts.length === 1, again3);

  section('M11  a coaster venue cannot be added twice from two tabs');
  DB = {}; DB.vp_coaster_venues = []; DB.vp_venues = []; ROLE = 'owner';
  var c11 = { name: 'The Breakfast Creek Hotel', suburb: 'Albion', postcode: '4010' };
  var two11 = await Promise.all([call(vpaCoasterAdd, c11), call(vpaCoasterAdd, c11)]);
  check('M11: two adds of one pub at once make ONE board', DB.vp_coaster_venues.length === 1 && two11.filter(function (r) { return r.status === 200; }).length === 1, [DB.vp_coaster_venues.length, two11.map(function (r) { return r.status; })]);
  FAIL['vp_venues:GET'] = 1;
  var blip11 = await call(vpaCoasterAdd, { name: 'The Norman Hotel', suburb: 'Woolloongabba', postcode: '4102' });
  FAIL['vp_venues:GET'] = 0;
  check('M11: if the "already on venueplay?" read fails, nothing is added (503), never taken as "not there"', blip11.status === 503 && DB.vp_coaster_venues.length === 1, blip11);

  section('M4, M5  Flagged sign-ups: an Approve stays approved; a failed read is said, never "none waiting"');
  function liftFn(src, name) {
    var i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('cannot find ' + name + ' in hq.html');
    var d = 0, k = src.indexOf('{', i);
    do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
    return src.slice(i, k);
  }
  var fi0 = HQ.indexOf('(function(){\n    var fr=$("flaggedRows")'), fi1 = HQ.indexOf('})();', fi0) + 5;
  check('found the Flagged sign-ups click handler in hq.html', fi0 > 0 && fi1 > fi0);
  function flagPage() {
    var P = { rows: [], badge: null, posts: [], reloads: 0 };
    P.tbody = { _h: '', rows: P.rows, h: {}, addEventListener: function (t, f) { this.h[t] = f; }, appendChild: function (tr) { P.rows.push(tr); return tr; },
      querySelectorAll: function () { return []; } };
    Object.defineProperty(P.tbody, 'innerHTML', { get: function () { return this._h; }, set: function (v) { this._h = v; P.rows.length = 0; } });
    P.S = { accounts: [], venues: [], audit: [] };
    var doc = { createElement: function () {
      var tr = { innerHTML: '', btns: [] };
      tr.querySelectorAll = function () {
        if (!tr.btns.length) { var re = /data-(appr|lock)="([^"]*)"/g, m; while ((m = re.exec(tr.innerHTML))) {
          (function (kind, id) { var b = { disabled: false, kind: kind, id: id, getAttribute: function (k) { return k === 'data-' + kind ? id : null; } };
            b.closest = function (sel) { if (sel === 'tr') return tr; return sel.indexOf('data-' + kind) !== -1 ? b : null; }; tr.btns.push(b); })(m[1], m[2]); } }
        return tr.btns; };
      return tr; } };
    var post = function (path, body) { var d = {}; d.p = new Promise(function (res) { d.res = res; }); P.posts.push({ path: path, body: body, answer: d.res }); return d.p; };
    var VPstub = { getClient: function () { var q = { from: function () { return q; }, select: function () { return q; }, order: function () { return q; }, limit: function () { return q; }, in: function () { return q; },
      then: function (cb) { cb({ data: [] }); } }; return q; } };
    var src = liftFn(HQ, 'flaggedAccounts') + '\n' + liftFn(HQ, 'renderFlagged') + '\n' + HQ.slice(fi0, fi1) + '\nreturn renderFlagged;';
    P.render = (new Function('S', '$', 'setTabBadge', 'esc', 'fmtWhen', 'document', 'renderPaperFlags', 'workerPost', 'vpTell', 'VP', 'loadAuditOnly', 'renderAudit', src))(
      P.S, function (id) { return id === 'flaggedRows' ? P.tbody : null; }, function (pane, n, unsure) { P.badge = { n: n, unsure: !!unsure }; },
      function (x) { return String(x == null ? '' : x); }, function (x) { return String(x); }, doc, function () {}, post, function () {}, VPstub,
      function () { P.reloads++; }, function () {});
    return P;
  }
  var FP = flagPage();
  FP.S.flagAudit = [{ action: 'signup_flagged', target: 'account:f1', created_at: '2026-12-17T01:00:00Z', detail: { email: 'host@gmail.com', venue: 'Pub One' } }];
  FP.render();
  check('M4: the flagged sign-up is listed with Approve and No opt-ins', FP.rows.length === 1 && FP.badge && FP.badge.n === 1, [FP.rows.length, FP.badge]);
  var tr4 = FP.rows[0], bts = tr4.querySelectorAll(), appr = bts.filter(function (b) { return b.kind === 'appr'; })[0], lock = bts.filter(function (b) { return b.kind === 'lock'; })[0];
  FP.tbody.h.click({ target: appr }); settle();
  check('M4: while Approve is on its way, No opt-ins on the same row is off too', appr.disabled === true && lock.disabled === true, [appr.disabled, lock.disabled]);
  FP.posts[0].answer({ ok: true }); settle();
  check('M4: after Approve, the row is gone and the badge says 0 (it does not come back with live buttons)', FP.rows.length === 0 && FP.badge.n === 0 && /No signups waiting/.test(FP.tbody.innerHTML), [FP.rows.length, FP.badge]);
  var FP5 = flagPage();
  FP5.S.flagAudit = null; FP5.S.flagAuditFailed = true;
  FP5.S.audit = [{ action: 'view_as', target: 'venue:x', created_at: '2026-12-17T00:00:00Z' }];
  FP5.render();
  check('M5: a failed flagged read says it could not read, never "No signups waiting"', /Could not read the flagged sign-ups/.test(FP5.tbody.innerHTML) && !/No signups waiting/.test(FP5.tbody.innerHTML), FP5.tbody.innerHTML.slice(0, 160));
  check('M5: and the tab badge shows "?" (unsure), not a 0', FP5.badge && FP5.badge.unsure === true, FP5.badge);

  section('M10, R1-1  HQ group credit: a failed read is said, asked ONCE (no request storm), never by a login that cannot read it');
  function gcPage(role, answer) {
    var P = { S: { gcLoaded: false, groupCredits: null, adminRole: role }, posts: 0 };
    var gsrc = liftFn(HQ, 'loadGroupCredits') + '\n' + liftFn(HQ, 'groupCreditPanel') + '\nfunction renderGroups(){ loadGroupCredits(); }\nreturn { load: loadGroupCredits, panel: groupCreditPanel, render: renderGroups };';
    P.f = (new Function('S', 'workerPost', 'esc', 'aud', 'canBilling', gsrc))(P.S,
      function () { P.posts++; if (P.posts > 50) throw new Error('request storm'); return answer(); },
      function (x) { return String(x == null ? '' : x); }, function (x) { return '$' + x; },
      function () { return P.S.adminRole === 'owner' || P.S.adminRole === 'accounts'; });
    return P;
  }
  async function spin(n) { for (var q = 0; q < (n || 200); q++) await null; }
  /* renderGroups (as in hq.html) asks loadGroupCredits first, every time it draws. */
  var g500 = gcPage('owner', function () { return Promise.resolve({ error: 'Could not read the groups\' held credit just now. This is not the same as none held.' }); });
  try { g500.f.render(); await spin(); } catch (e) {}
  check('R1-1: a failed answer makes exactly ONE request, though the redraw asks again', g500.posts === 1, g500.posts);
  var pan = g500.f.panel({ id: 'g1', billing_term: 'yearly', term_renewal: '2027-06-01' }, []);
  check('M10: the group panel says the held credit could not be read', /Could not read the groups/.test(pan) && /not the same as none held/.test(pan), pan.slice(0, 300));
  var gDrop = gcPage('accounts', function () { return Promise.resolve({ degraded: true, error: 'Could not reach the server.' }); });
  try { gDrop.f.render(); await spin(); } catch (e) {}
  check('R1-1: a dropped line also makes exactly one request', gDrop.posts === 1, gDrop.posts);
  var gStaff = gcPage('staff', function () { return Promise.resolve({ error: 'Your role (staff) is not permitted to do this.' }); });
  try { gStaff.f.render(); await spin(); } catch (e) {}
  check('R1-1: a staff login (the route is owner and accounts only) never asks at all', gStaff.posts === 0, gStaff.posts);

  section('M13, L1, L2  HQ\'s Worker calls: a real 404 is its own words; a dropped line is said honestly');
  var NEXT = null;
  function fres(status, body) { return Promise.resolve({ status: status, ok: status >= 200 && status < 300,
    json: function () { return body === undefined ? Promise.reject(new Error('not json')) : Promise.resolve(body); } }); }
  var wsrc = liftFn(HQ, 'humanHttp') + '\n' + liftFn(HQ, 'workerGet') + '\n' + liftFn(HQ, 'workerPost') + '\nreturn { get: workerGet, post: workerPost };';
  var WK = (new Function('fetch', 'authToken', 'VP_WORKER', wsrc))(function () { return NEXT(); }, function () { return Promise.resolve('tok'); }, 'https://w');
  async function wk(fn, path, answer) { NEXT = answer; try { return await fn(path, {}); } catch (e) { return { threw: String(e) }; } }
  var r404 = await wk(WK.post, '/admin/coaster/remove', function () { return fres(404, { error: 'That coaster venue is not there any more.' }); });
  check('M13: workerPost hands back the Worker\'s own 404 words, not "not deployed yet"', r404.error === 'That coaster venue is not there any more.' && !r404.degraded, r404);
  var g404 = await wk(WK.get, '/admin/team-logins', function () { return fres(404, { error: 'That staff login is not there any more.' }); });
  check('M13: workerGet does the same', g404.error === 'That staff login is not there any more.', g404);
  var bare = await wk(WK.post, '/admin/new-thing', function () { return fres(404, undefined); });
  check('M13: a 404 with no words of its own (a route not deployed) still says not deployed, nothing changed', bare.degraded === true && /not deployed yet/.test(bare.error), bare);
  var drop = await wk(WK.post, '/admin/discount', function () { return Promise.reject(new Error('network')); });
  check('L1: a dropped line on a POST never says "Nothing was changed" (it may have landed)', drop.degraded === true && !/Nothing was changed/.test(drop.error) && /not known/.test(drop.error), drop);
  var gdrop = await wk(WK.get, '/admin/billing-health', function () { return Promise.reject(new Error('network')); });
  check('L2: a dropped line on a GET answers an error instead of a promise that never settles', !!gdrop.error && !gdrop.threw, gdrop);

  section('M14  the test-mark read failing is said on the headline, never silently counted');
  function statsRun(readFail) {
    var E = {}; ['stVenues', 'stVenuesD', 'stVenuesPay', 'stVenuesOut', 'stSusp', 'stLive', 'stGroups'].forEach(function (k) { E[k] = { textContent: '' }; });
    var SS = { loaded: true, prospectsKnown: true, venues: [{ id: 'v1', name: 'Pub', status: 'active' }, { id: 'v2', name: 'Mini Bar', status: 'active' }], groups: [], live: {}, readFail: readFail };
    var f = (new Function('S', '$', 'hasLeft', 'isProspect', 'notCustomer', 'isCancelling', 'ownVenue', 'hideAsTest', 'hideAsTestId', 'billLoadFor', 'payWords',
      liftFn(HQ, 'renderStats') + '\nreturn renderStats;'))(SS, function (id) { return E[id]; }, function () { return false; }, function () { return false; },
      function () { return false; }, function () { return false; }, function () { return false; }, function () { return false; }, function () { return false; },
      function () {}, function () { return ''; });
    f(); return E;
  }
  var okE = statsRun({});
  check('M14: with the marks read, the headline says what is not counted, as before', /^Not counted: 0 cancelled/.test(okE.stVenuesOut.textContent), okE.stVenuesOut.textContent);
  var badE = statsRun({ marks: true });
  check('M14: with the marks read failed, the headline says test venues may be counted', /test venues may be counted/.test(badE.stVenuesOut.textContent), badE.stVenuesOut.textContent);
  var ld0 = HQ.indexOf('S.readFail = { venues: venuesFailed');
  var ldSrc = HQ.slice(ld0, HQ.indexOf(';', HQ.indexOf('S.readFail.marks', ld0)) + 1);
  function rfFor(slot12) { var settled = []; for (var q = 0; q < 21; q++) settled.push({ status: 'fulfilled', value: { data: [] } }); settled[12] = slot12;
    var r = settled.map(function (x) { return x.status === 'fulfilled' ? x.value : null; }), SS = {};
    try { (new Function('S', 'settled', 'r', 'venuesFailed', 'function readFailed(i){ return settled[i].status!=="fulfilled" || !r[i] || !!r[i].error; }\n' + ldSrc))(SS, settled, r, false); } catch (e) { return {}; }
    return SS.readFail || {}; }
  var full = []; for (var q2 = 0; q2 < 500; q2++) full.push({ action: 'venue_marked_test', target: 'venue:t' + q2 });
  check('M14: the load sets the flag on a failed marks read, and (L8) on a read that came back full at 500',
    rfFor({ status: 'fulfilled', value: { data: null, error: { message: '500' } } }).marks === true && rfFor({ status: 'rejected' }).marks === true
    && rfFor({ status: 'fulfilled', value: { data: full } }).marks === true && rfFor({ status: 'fulfilled', value: { data: [] } }).marks === false, ldSrc.slice(0, 200));

  section('M15  Team and login search: a failed read is said, never "none"');
  var TB = { innerHTML: '', kids: [], appendChild: function (x) { this.kids.push(x); return x; } };
  var TS = { admins: [], adminsFailed: true, ctx: null };
  var renderTeam = (new Function('S', '$', 'document', 'esc', 'canTeam', 'show', 'flash', 'vpTell', 'vpAskText', 'workerPost', liftFn(HQ, 'renderTeam') + '\nreturn renderTeam;'))(TS, function (id) { return id === 'teamRows' ? TB : { addEventListener: function () {}, style: {}, classList: { add: function () {}, remove: function () {} } }; },
    { createElement: function () { return { innerHTML: '', querySelector: function () { return null; }, querySelectorAll: function () { return []; } }; } },
    function (x) { return String(x == null ? '' : x); }, function () { return true; }, function () {}, function () {}, function () {}, function () {}, function () { return Promise.resolve({}); });
  try { renderTeam(); } catch (e) { TB.innerHTML = 'threw ' + e; }
  check('M15: a failed Team read says it could not read, never "No staff logins found"', /Could not read the Team list/.test(TB.innerHTML) && !/No staff logins found/.test(TB.innerHTML), TB.innerHTML.slice(0, 160));
  ROLE = 'owner'; DB = {}; DB.auth = [{ id: 'u-1', email: 'someone@pub.example' }];
  var AUTHDOWN = true, _f15 = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (AUTHDOWN && /\/auth\/v1\/admin\/users\?/.test(String(url))) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); return _f15(url, opts); };
  var lf = await call(vpaHandleLoginFind, { email: 'someone@pub.example' });
  AUTHDOWN = false;
  var lf2 = await call(vpaHandleLoginFind, { email: 'nobody@pub.example' });
  globalThis.fetch = _f15;
  check('M15: login search with Auth down answers an error (503), never "no login has that email"', lf.status === 503 && !!lf.body.error, lf);
  check('M15: with Auth up, an address with no login still answers login null', lf2.status === 200 && lf2.body.login === null, lf2);

  section('M12  help desk: an older list or ticket answer never paints over a newer one');
  var M12 = await (async function () {
    var made = [], byId = {}, pend = [];
    function El(id) {
      var cls = {}, e = { id: id || '', style: {}, value: '', textContent: '', innerHTML: '', disabled: false, handlers: {}, parentNode: null,
        classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
                     toggle: function (c, f) { var w = f === undefined ? !cls[c] : !!f; if (w) cls[c] = 1; else delete cls[c]; return w; } },
        addEventListener: function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); },
        fire: function (t, ev) { (e.handlers[t] || []).forEach(function (f) { f.call(e, ev || {}); }); },
        setAttribute: function () {}, getAttribute: function () { return null; }, querySelectorAll: function () { return []; }, querySelector: function () { return null; },
        appendChild: function (c) { c.parentNode = e; return c; }, insertBefore: function (c) { c.parentNode = e; return c; }, removeChild: function () {},
        getBoundingClientRect: function () { return { top: 0 }; }, focus: function () {}, click: function () {}, scrollIntoView: function () {} };
      return e;
    }
    var NOT_YET = { hdTab: 1, paneHelpdesk: 1, showTestWrap: 1, hdAgain: 1, hdConfirm: 1 };
    var app = El('app'); app.style.display = 'block'; byId.app = app; byId.paneVenues = El('paneVenues'); byId.paneVenues.parentNode = El('main');
    byId.hdListWrap = El('hdListWrap'); byId.hdTicket = El('hdTicket'); byId.hdTicket.classList.add('hidden');
    var doc = { getElementById: function (i) {
        for (var k = 0; k < made.length; k++) if (made[k].id === i) return made[k];
        if (NOT_YET[i]) return null; return byId[i] || (byId[i] = El(i)); },
      createElement: function () { var e = El(''); made.push(e); return e; },
      querySelector: function () { return null; }, querySelectorAll: function () { return []; }, addEventListener: function () {}, hidden: false, body: El('body') };
    function tk(id, no, subj) { return { id: id, ticket_no: no, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', subject: subj, contact_name: 'Kim', contact_email: 'kim@royal.example', created_at: '2026-12-18T00:00:00Z' }; }
    var W = { document: doc, navigator: {}, innerHeight: 800, pageYOffset: 0, scrollTo: function () {},
      location: { hash: '#helpdesk', pathname: '/app/hq.html', search: '' }, addEventListener: function () {},
      history: { state: null, pushState: function () {}, replaceState: function () {}, back: function () {} },
      fetch: function (url, o) { var path = String(url).replace(/^.*(\/admin\/)/, '$1'), b = JSON.parse((o && o.body) || '{}');
        if (path === '/admin/help/get' || path === '/admin/help/list') { var d = { path: path, body: b }; d.p = new Promise(function (res) { d.res = function (j) { res({ status: 200, ok: true, json: function () { return Promise.resolve(j); } }); }; }); pend.push(d); return d.p; }
        return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ error: 'stand-in' }); } }); } };
    (new Function('window', 'setTimeout', 'setInterval', readFile('venueplay/app/vp-helpdesk-hq.js')))(W, function () {}, function () {});
    async function settle2() { for (var q = 0; q < 12; q++) await null; }
    var out = {};
    var rows = doc.getElementById('hdRows');
    function opener(id) { rows.fire('click', { target: { closest: function () { return { getAttribute: function () { return id; } }; } } }); }
    opener('TA'); await settle2(); opener('TB'); await settle2();
    var gets = pend.filter(function (d) { return d.path === '/admin/help/get'; });
    out.gets = gets.length;
    gets[1].res({ ticket: tk('TB', 3002, 'Newer ticket B'), notes: [] }); await settle2();
    gets[0].res({ ticket: tk('TA', 3001, 'Older ticket A'), notes: [] }); await settle2();
    var box = doc.getElementById('hdTicket').innerHTML;
    out.ticket = { b: box.indexOf('Newer ticket B') !== -1, a: box.indexOf('Older ticket A') !== -1 };
    doc.getElementById('hdfBrand').fire('change'); await settle2();
    doc.getElementById('hdfBrand').fire('change'); await settle2();
    var lists = pend.filter(function (d) { return d.path === '/admin/help/list'; });
    out.lists = lists.length;
    if (lists.length >= 2) {
      lists[lists.length - 1].res({ tickets: [tk('TN', 4002, 'From the newer filter')], venues: {}, assignees: [] }); await settle2();
      lists[lists.length - 2].res({ tickets: [tk('TO', 4001, 'From the older filter')], venues: {}, assignees: [] }); await settle2();
    }
    out.list = { n: rows.innerHTML.indexOf('From the newer filter') !== -1, o: rows.innerHTML.indexOf('From the older filter') !== -1 };
    return out;
  })().catch(function (e) { return { threw: String(e && e.stack || e) }; });
  check('M12: two tickets opened quickly, answered out of order: the one opened LAST is shown', M12.gets === 2 && M12.ticket && M12.ticket.b && !M12.ticket.a, M12);
  check('M12: two list loads answered out of order: the newer filter\'s list stays', M12.lists >= 2 && M12.list && M12.list.n && !M12.list.o, M12);

  section('M17  GST: never overstated when the refunds cannot be read; counted by the day it was paid');
  ROLE = 'owner'; stripeWorld([]);
  function gst(body) { var rq = REQ(body); rq.json = function () { return Promise.resolve(body); }; return vpaHandleGst(rq, ENV, J); }
  var AEST17 = 10 * 3600 * 1000, nb17 = new Date(Date.now() + AEST17), qi17 = Math.floor(nb17.getUTCMonth() / 3);
  var qFrom = Math.floor((Date.UTC(nb17.getUTCFullYear(), qi17 * 3, 1) - AEST17) / 1000);
  ST.invoices = [
    { id: 'in_1', amount_paid: 11000, created: qFrom + 86400, status_transitions: { paid_at: qFrom + 86400 } },              // in the quarter
    { id: 'in_0', amount_paid: 22000, created: qFrom - 3 * 86400, status_transitions: { paid_at: qFrom + 2 * 86400 } },     // raised before it, PAID in it
    { id: 'in_old', amount_paid: 5500, created: qFrom - 200 * 86400, status_transitions: { paid_at: qFrom + 3 * 86400 } }]; // R1-9: long terms, paid late in it
  ST.refunds = [{ id: 're_1', amount: 1100, status: 'succeeded' }, { id: 're_2', amount: 5500, status: 'failed' }, { id: 're_3', amount: 2200, status: 'canceled' }];
  var g17 = await gst({ back: 0 });
  check('M17, R1-9: invoices raised last quarter, or 200 days before on long terms, and paid in this one count in this one ($385.00 received)', g17.status === 200 && g17.body.gross_cents === 38500 && g17.body.invoices === 3, g17.body);
  check('M17: only the refund that went through comes off ($11.00), not the failed or cancelled ones', g17.body.refunds_cents === 1100 && g17.body.gst_cents === Math.round((38500 - 1100) / 11), g17.body);
  /* R2-4 (review r2): a busy year of old invoices (2,100 raised and paid before the quarter) must not use up the page budget and
     flag a complete quarter as short. */
  var old24 = []; for (var q24 = 0; q24 < 2100; q24++) old24.push({ id: 'in_o' + q24, amount_paid: 100, created: qFrom - 30 * 86400 - q24, status_transitions: { paid_at: qFrom - 86400 } });
  ST.invoices = ST.invoices.concat(old24); ST.refundsFail = false;
  var g24 = await gst({ back: 0 });
  check('R2-4: 2,100 old invoices paid before the quarter: the quarter is still whole ($385.00) and NOT flagged short', g24.status === 200 && g24.body.gross_cents === 38500 && g24.body.truncated === false, [g24.body.gross_cents, g24.body.truncated]);
  ST.invoices = ST.invoices.filter(function (x) { return !/^in_o/.test(x.id); });
  ST.refundsFail = true;
  var g17b = await gst({ back: 0 });
  check('M17: when Stripe will not list the refunds, HQ gets an error, never a GST figure with the refunds left out', g17b.status === 502 && !!g17b.body.error && g17b.body.gst_cents === undefined, g17b);

  section('M7  the welcome emails waiting panel shows a failed read instead of hiding');
  var PW = { ppWaitingWrap: { shown: null }, ppWaiting: { innerHTML: '', querySelectorAll: function () { return []; } } };
  var ppLoad = (new Function('workerPost', 'show', '$', 'esc', 'ppWaitingRow', 'ppChange', 'vpAsk', liftFn(HQ, 'ppLoadWaiting') + '\nreturn ppLoadWaiting;'))(
    function () { return Promise.resolve({ error: 'Could not read the welcome emails waiting just now. This is not the same as none waiting.' }); },
    function (id, on) { PW[id].shown = on; }, function (id) { return PW[id]; }, function (x) { return String(x); }, function () { return ''; }, function () {}, function () {});
  ppLoad(); settle();
  check('M7: the panel stays up and says the read failed', PW.ppWaitingWrap.shown === true && /Could not read the welcome emails waiting/.test(PW.ppWaiting.innerHTML), [PW.ppWaitingWrap.shown, PW.ppWaiting.innerHTML]);

  section('L3  Reactivate (invite back) from two tabs emails once');
  ROLE = 'owner'; DB = {}; sent.length = 0;
  var VB = '33333333-3333-4333-8333-333333333333';
  DB.vp_venues = [{ id: VB, name: 'The Left Arms', founding_id: 'f9', group_id: null, status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: false }];
  DB.venueplay_founding = [{ id: 'f9', contact_email: 'boss@leftarms.example', contact_name: 'Pat Left' }];
  var two3l = await Promise.all([call(vpaHandleInviteBack, { venue_id: VB }), call(vpaHandleInviteBack, { venue_id: VB })]);
  var inv = sent.filter(function (m) { return (m.to || []).indexOf('boss@leftarms.example') !== -1; });
  check('L3: two Reactivate taps at once send ONE invite; the other is told one has just gone', inv.length === 1 && two3l.filter(function (r) { return r.status === 409 && r.body.in_flight; }).length === 1, [inv.length, two3l.map(function (r) { return r.status + ' ' + JSON.stringify(r.body).slice(0, 100); })]);

  section('L6  Ads back on: owner and accounts only, and audited only when the screen took it');
  var audits6 = [], ans6 = null;
  var ads = (new Function('venueById', 'vpTell', 'vpAsk', 'gameWorkerPost', 'auditBestEffort', liftFn(HQ, 'adsBackOn') + '\nreturn adsBackOn;'))(
    function () { return { id: 'v1', name: 'The Royal', slug: 'royal' }; }, function () {}, function () { return Promise.resolve(true); },
    function () { return Promise.resolve(ans6); }, function (a, t) { audits6.push(a + ' ' + t); });
  ans6 = { error: 'not allowed' }; ads('v1', { disabled: false, textContent: 'Ads back on' }); settle();
  check('L6: a refused Ads back on writes no screen_ads audit row', audits6.length === 0, audits6);
  ans6 = { ok: true }; ads('v1', { disabled: false, textContent: 'Ads back on' }); settle();
  check('L6: one the screen took writes one', audits6.length === 1 && audits6[0] === 'screen_ads venue:v1', audits6);
  var adsBtn = HQ.slice(HQ.indexOf('data-tvads="\'+esc(v.id)') - 80, HQ.indexOf('data-tvads="\'+esc(v.id)'));
  check('L6: the Ads back on button is drawn for owner and accounts only (canBilling), as the game Worker allows', /v\.slug && canBilling\(\) \? '<button class="mini" $/.test(adsBtn), adsBtn);

  section('L14  the group nights table scrolls on its own at phone width, so Mark billed can be reached');
  var goTag = (/<div id="goRows"[^>]*>/.exec(HQ) || [''])[0];
  check('L14: #goRows is a .tscroll (overflow-x:auto) box for its 560px table', /class="tscroll"/.test(goTag) && /\.tscroll\{overflow-x:auto\}/.test(HQ), goTag);

  section('L9  Prospects and Coaster badges: a failed read is "?", never a 0 that rolls up as nothing to do');
  function tabFake() { var t = { kids: [], appendChild: function (c) { this.kids.push(c); return c; }, querySelector: function () { return this.kids[0] || null; } }; return t; }
  function spanFake() { return { textContent: '', hidden: true, className: '', attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } }; }
  async function badgeAfterFail(file, tabId, name) {
    var tab = tabFake();
    var W9 = { VP: { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't' } } }); } } }; } },
      fetch: function () { return Promise.resolve({ status: 500, ok: false, json: function () { return Promise.resolve({ error: 'database down' }); } }); },
      setTimeout: function () {}, CustomEvent: function () {} };
    W9.document = { readyState: 'loading', getElementById: function (id) { return id === tabId ? tab : null; }, addEventListener: function () {}, createElement: function () { return spanFake(); },
      querySelector: function () { return null; }, querySelectorAll: function () { return []; }, dispatchEvent: function () {} };
    (new Function('window', readFile(file)))(W9);
    try { await W9[name]._t ? (name === 'VPCoaster' ? W9.VPCoaster._t.loadAlerts({}) : W9.VPProspects.load()) : null; } catch (e) { return { threw: String(e) }; }
    for (var q = 0; q < 20; q++) await null;
    var sp = tab.kids[0] || {}; return { text: sp.textContent, hidden: sp.hidden };
  }
  var pb = await badgeAfterFail('venueplay/app/vp-prospects-hq.js', 'prTab', 'VPProspects');
  check('L9: Prospects badge shows "?" when its lists could not be read', pb.text === '?' && pb.hidden === false, pb);
  var cb = await badgeAfterFail('venueplay/app/vp-coaster-hq.js', 'cqTab', 'VPCoaster');
  check('L9: Coaster badge shows "?" when its alerts could not be read', cb.text === '?' && cb.hidden === false, cb);

  section('R1-5  a one-at-a-time counter is given back when the thing it guarded did not happen');
  var RESEND_DOWN = 0, _f5 = globalThis.fetch;
  var RESEND_CODE = 422, RESEND_THROW = 0;   // 422: Resend refused it (it did not go); a throw: not known (R2-5)
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('api.resend.com') !== -1) {
      if (RESEND_THROW > 0) { RESEND_THROW--; return Promise.reject(new Error('timed out')); }
      if (RESEND_DOWN > 0) { RESEND_DOWN--; return Promise.resolve({ ok: false, status: RESEND_CODE, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
    }
    return _f5(url, opts); };
  ROLE = 'owner'; DB = {}; sent.length = 0;
  var VB5 = '55555555-5555-4555-8555-555555555555';
  DB.vp_venues = [{ id: VB5, name: 'The Gone Arms', founding_id: 'f5', group_id: null, status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: false }];
  DB.venueplay_founding = [{ id: 'f5', contact_email: 'boss@gonearms.example', contact_name: 'Jo Gone' }];
  RESEND_DOWN = 1;
  var ib1 = await call(vpaHandleInviteBack, { venue_id: VB5 });
  var ib2 = await call(vpaHandleInviteBack, { venue_id: VB5 });
  check('R1-5: an invite back whose email failed can be retried at once, and the retry sends', ib1.status === 502 && ib2.status === 200 && sent.filter(function (m) { return (m.to || []).indexOf('boss@gonearms.example') !== -1; }).length === 1, [ib1.status, ib2.status]);
  var T5 = '55555555-5555-4555-8555-555555555556';
  DB.vp_help_tickets = [tkt(T5, 'lou@pub5.example')];
  RESEND_DOWN = 1;
  var rp1 = await safe(helpAdminReply, { id: T5, body: 'Hi Lou, here is the fix.' });
  var rp2 = await safe(helpAdminReply, { id: T5, body: 'Hi Lou, here is the fix.' });
  check('R1-5: a help desk reply that did not send can be sent again at once', rp1.status === 502 && rp2.status === 200 && sent.filter(function (m) { return (m.to || []).indexOf('lou@pub5.example') !== -1; }).length === 1, [rp1.status, rp2.status, rp2.body]);
  /* R2-5 (review r2): a result that is NOT known (Resend answered 5xx for a reply; the invite's send threw, a timeout) keeps the
     counter, so a retry inside the window is held instead of possibly emailing twice, and the words say it is not known. */
  var T6 = '55555555-5555-4555-8555-555555555557';
  DB.vp_help_tickets.push(tkt(T6, 'max@pub6.example'));
  RESEND_CODE = 503; RESEND_DOWN = 1;
  var rq1 = await safe(helpAdminReply, { id: T6, body: 'Hi Max, sorted.' });
  var rq2 = await safe(helpAdminReply, { id: T6, body: 'Hi Max, sorted.' });
  RESEND_CODE = 422;
  check('R2-5: a reply Resend answered 5xx to says "could not tell", and a retry inside the minute is held, not sent', rq1.status === 502 && rq1.body.unknown === true && rq2.status === 409 && rq2.body.in_flight === true, [rq1, rq2.status]);
  var T7 = '55555555-5555-4555-8555-555555555559';
  DB.vp_help_tickets.push(tkt(T7, 'kay@pub7.example'));
  var keyWas = ENV.RESEND_API_KEY; delete ENV.RESEND_API_KEY;
  var rk1 = await safe(helpAdminReply, { id: T7, body: 'Hi Kay.' });
  var rk2 = await safe(helpAdminReply, { id: T7, body: 'Hi Kay.' });
  ENV.RESEND_API_KEY = keyWas;
  check('R3 LOW: with no Resend key nothing can have gone: "did not send" (not "could not tell"), and the retry is not held', rk1.status === 502 && !rk1.body.unknown && /did not send/.test(rk1.body.error) && rk2.status === 502 && !rk2.body.in_flight, [rk1, rk2]);
  var T8 = '55555555-5555-4555-8555-55555555555a';
  DB.vp_help_tickets.push(tkt(T8, 'ned@pub8.example'));
  RESEND_THROW = 1;
  var rt1 = await safe(helpAdminReply, { id: T8, body: 'Hi Ned.' });
  var rt2 = await safe(helpAdminReply, { id: T8, body: 'Hi Ned.' });
  check('R5-10: a reply whose send threw (maybe taken) says "could not tell", and a retry inside the minute is held', rt1.status === 502 && rt1.body.unknown === true && rt2.status === 409, [rt1, rt2.status]);
  var VB6 = '55555555-5555-4555-8555-555555555558';
  DB.vp_venues.push({ id: VB6, name: 'The Slow Arms', founding_id: 'f6', group_id: null, status: 'suspended', suspended_reason: 'cancelled', cancel_at_period_end: false });
  DB.venueplay_founding.push({ id: 'f6', contact_email: 'boss@slowarms.example', contact_name: 'Al Slow' });
  RESEND_THROW = 1;
  var iq1 = await call(vpaHandleInviteBack, { venue_id: VB6 });
  var iq2 = await call(vpaHandleInviteBack, { venue_id: VB6 });
  check('R2-5: an invite whose send threw (maybe taken) says "could not tell", and a retry is held, not sent', iq1.status === 502 && iq1.body.unknown === true && iq2.status === 409, [iq1, iq2.status]);
  globalThis.fetch = _f5;
  DB.vp_coaster_venues = []; DB.vp_venues = [];
  FAIL['vp_coaster_venues:POST'] = 1;
  var ca1 = await call(vpaCoasterAdd, { name: 'The Retry Hotel', suburb: 'Albion', postcode: '4010' });
  var ca2 = await call(vpaCoasterAdd, { name: 'The Retry Hotel', suburb: 'Albion', postcode: '4010' });
  check('R1-5: a coaster venue whose save failed can be added again at once', ca1.status === 500 && ca2.status === 200 && DB.vp_coaster_venues.length === 1, [ca1.status, ca2.status]);

  section('R4-1  one Apply press = one attempt id: a credit is undone only by the attempt that made it, and a retry makes a fresh one');
  /* HQ (hq.html) makes one attempt id per Apply press and keeps it for that form until it succeeds; a double click reuses it; after
     "undone" it makes a NEW one. These checks stand in for HQ by choosing the attempt ids the same way. */
  function dApply(attempt, value, note) { return call(vpaHandleDiscount, { target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: value, note: note || 'x', attempt: attempt }); }
  function rowsFor(cents) { return DB.vp_discounts.filter(function (r) { return Math.round(r.value_numeric * 100) === cents; }); }
  function liveCredit(id) { var t = ST.txns.filter(function (x) { return x.id === id; })[0]; var undone = ST.txns.some(function (x) { return x.metadata && x.metadata.reverses === id; });
    return !!t && t.amount < 0 && !undone; }

  /* R4-1 (one tab): the first Apply saves; Apply again with the SAME attempt (a double click arriving late) while the row read blips. */
  discountWorld([]); DB.vp_discounts = []; ROLE = 'owner';
  var a1 = await dApply('att-r41-aaaa', 60);
  FAIL['vp_discounts:GET'] = 1;
  var a2 = await dApply('att-r41-aaaa', 60);
  FAIL['vp_discounts:GET'] = 0;
  check('R4-1: a replay of a recorded credit whose row read fails NEVER undoes it: balance stays -$60.00, one row, HQ told it is not sure (no "undone")',
    a1.status === 200 && stripeBalance() === -6000 && DB.vp_discounts.length === 1 && a2.status !== 200 && !(a2.body && a2.body.undone) && !/undone/.test(JSON.stringify(a2.body)), [a1.status, a2, stripeBalance()]);

  /* R4-1 (two tabs, one attempt): the first try is still on its way when the double click lands. One credit, one row, nothing undone. */
  discountWorld([]); DB.vp_discounts = [];
  var two41 = await Promise.all([dApply('att-r41-bbbb', 70), dApply('att-r41-bbbb', 70)]);
  check('R4-1: a double click (one attempt, both at once): ONE live $70.00 credit and ONE row, nothing undone', stripeBalance() === -7000 && DB.vp_discounts.length === 1 && liveCredit(DB.vp_discounts[0].stripe_txn_id), [two41.map(function (r) { return r.status; }), stripeBalance(), DB.vp_discounts.length]);

  /* A fresh attempt whose row read fails: nothing is undone (the credit is real and may be what Dean wants), HQ says check, and the SAME
     attempt again (HQ keeps it after "not sure") records it, with no second credit. */
  discountWorld([]); DB.vp_discounts = [];
  FAIL['vp_discounts:GET'] = 1;
  var u1 = await dApply('att-r41-cccc', 25);
  FAIL['vp_discounts:GET'] = 0;
  var u2 = await dApply('att-r41-cccc', 25);
  check('R4-1: a failed read never undoes: "not sure", the same attempt again records that ONE credit', u1.status === 503 && u1.body.unsure === true && u2.status === 200 && DB.vp_discounts.length === 1 && stripeBalance() === -2500, [u1, u2.status, stripeBalance()]);

  section('R3-1, R2-1  the row will not save: that attempt\'s credit is undone, and the next press (a NEW attempt) makes a fresh one');
  discountWorld([]); DB.vp_discounts = [];
  FAIL['vp_discounts:POST'] = 1;
  var f1 = await dApply('att-r31-dddd', 40);
  FAIL['vp_discounts:POST'] = 0;
  check('R3-1: the row would not save: the credit is undone (balance $0), no row, and HQ is told to press again (undone: true)', f1.status === 500 && f1.body.undone === true && stripeBalance() === 0 && DB.vp_discounts.length === 0, [f1, stripeBalance()]);
  var undoneTxn = ST.txns.filter(function (t) { return t.amount === -4000; })[0] || {};
  check('R3-1: the reversal in Stripe names the credit it undid (metadata reverses), so Stripe alone shows what happened', ST.txns.some(function (t) { return t.amount === 4000 && t.metadata && t.metadata.reverses === undoneTxn.id; }), ST.txns);
  var f2 = await dApply('att-r31-eeee', 40);   // 30 seconds later: HQ has made a new attempt id
  check('R3-1: Apply again straight away: ONE live $40.00 credit and ONE row pointing at it, never at the undone one', f2.status === 200 && DB.vp_discounts.length === 1 && stripeBalance() === -4000 && liveCredit(DB.vp_discounts[0].stripe_txn_id), [f2.status, stripeBalance(), DB.vp_discounts]);
  discountWorld([]); DB.vp_discounts = [];
  FAIL['vp_discounts:POST'] = 1;
  await dApply('att-r21-ffff', 50);
  FAIL['vp_discounts:POST'] = 0;
  ST.txns.forEach(function (t) { t.created -= 3600; });   // an hour later
  var h2 = await dApply('att-r21-gggg', 50);
  check('R2-1: an hour later, the same: ONE live $50.00 credit and ONE row pointing at it', h2.status === 200 && DB.vp_discounts.length === 1 && stripeBalance() === -5000 && liveCredit(DB.vp_discounts[0].stripe_txn_id), [h2.status, stripeBalance()]);
  var h3 = await dApply('att-r21-gggg', 50);
  check('R2-1: and that press replayed (a late double click) adds nothing', DB.vp_discounts.length === 1 && stripeBalance() === -5000, [h3.status, stripeBalance()]);
  var noAtt = await call(vpaHandleDiscount, { target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 10, note: 'old page' });
  check('R4-1: a dollar credit with no attempt id (an HQ page older than this Worker) is refused before Stripe, nothing made', noAtt.status === 400 && stripeBalance() === -5000, noAtt);


  section('R4-1  HQ: one attempt id per Apply press, kept only for "not sure"');
  var hq0 = HQ.indexOf('  function dcAttemptId(){'), hq1 = HQ.indexOf('  $("billingRows").addEventListener("click"');
  check('found the discount Apply handler in hq.html', hq0 > 0 && hq1 > hq0);
  var DL = {}, DPOSTS = [], DANS = [];
  function attrBag() { var a = {}; return { getAttribute: function (k) { return k in a ? a[k] : null; }, setAttribute: function (k, v) { a[k] = String(v); }, removeAttribute: function (k) { delete a[k]; } }; }
  var dform = attrBag(); dform.setAttribute('data-target', 'venue'); dform.setAttribute('data-id', 'v1');
  var dfields = { '.dcType': { value: 'dollar' }, '.dcValue': { value: '40' }, '.dcMonths': { value: '' }, '.dcNote': { value: 'sorry' }, '.dcMsg': { style: {}, textContent: '' } };
  dform.querySelector = function (q) { return dfields[q] || null; };
  var dap = { disabled: false, closest: function (q) { return q === '.dform' ? dform : null; } };
  var DCX = (new Function('document', 'window', 'workerPost', 'vpAsk', 'reloadDiscounts', HQ.slice(hq0, hq1) + '\nreturn { dcPress: dcPress };'))(
    { addEventListener: function (t, f) { (DL[t] = DL[t] || []).push(f); } },
    { crypto: { getRandomValues: function (a) { for (var q = 0; q < a.length; q++) a[q] = (DPOSTS.length * 37 + q * 11 + 5) & 255; return a; } } },
    function (path, body) { DPOSTS.push(body); return Promise.resolve(DANS.shift() || { ok: true }); }, function () { return Promise.resolve(false); }, function () {});
  function press() { DL.click.forEach(function (f) { f({ target: { closest: function (q) { return q === '.dcApply' ? dap : null; } } }); }); }
  DANS = [{ error: 'Could not record that discount, so it has been undone', undone: true }]; press(); settle();
  DANS = [{ error: 'not sure', unsure: true }]; press(); settle();
  DANS = [{ ok: true }]; press(); settle();
  DANS = [{ ok: true }]; press(); settle();
  var atts = DPOSTS.map(function (b) { return b.attempt; });
  check('R4-1: every press sends an attempt id', atts.length === 4 && atts.every(function (x) { return /^att-[0-9a-f]{24}$/.test(x); }), atts);
  check('R4-1: after "undone" the next press is a NEW attempt; after "not sure" the SAME one; after success a new one', atts[1] !== atts[0] && atts[2] === atts[1] && atts[3] !== atts[2], atts);
  /* R5-2: a dropped line, or an answer that does not read, is not a clear answer: the same press goes again. */
  DPOSTS.length = 0;
  DANS = [{ degraded: true, error: 'Could not reach the server, so it is not known whether that went through.' }]; press(); settle();
  DANS = [{ error: 'Unexpected response from the server.' }]; press(); settle();
  DANS = [{ error: 'The server had a problem, so nothing was changed. Try again in a minute.' }]; press(); settle();
  DANS = [{ ok: true }]; press(); settle();
  var a52 = DPOSTS.map(function (b) { return b.attempt; });
  check('R5-2: after a dropped line, an unreadable answer or a 5xx with no word, the next press is the SAME attempt (never a second credit)', a52.length === 4 && a52[1] === a52[0] && a52[2] === a52[0] && a52[3] === a52[0], a52);
  /* R5-5: kept in memory, not on the form (a redraw rebuilt it), and tied to the values: changing the amount after "not sure" does not
     silently make a second credit. */
  DPOSTS.length = 0;
  DANS = [{ error: 'not sure', unsure: true }]; press(); settle();
  dform.removeAttribute('data-attempt');   // a redraw
  dfields['.dcValue'].value = '45';
  press(); settle();
  var blockedMsg = dfields['.dcMsg'].textContent, postsAfterChange = DPOSTS.length;
  dfields['.dcValue'].value = '40';
  DANS = [{ ok: true }]; press(); settle();
  check('R5-5: after "not sure", a different amount is NOT sent: Dean is told the first may have gone through', postsAfterChange === 1 && /may have gone through/.test(blockedMsg), [postsAfterChange, blockedMsg]);
  check('R5-5: and the same values again (after a redraw) finish the SAME attempt', DPOSTS.length === 2 && DPOSTS[1].attempt === DPOSTS[0].attempt, DPOSTS.map(function (b) { return b.attempt; }));
  /* R6-1: the retention Apply and the billing form share ONE pending press per venue. */
  DPOSTS.length = 0;
  var retRes = null;
  DCX.dcPress('venue:v1', { kind: 'percent', value: 10, months: 3, note: 'Retention', all: false }, '10% for 3 months', function (att) { DPOSTS.push({ attempt: att }); return Promise.resolve({ error: 'not sure', unsure: true }); }).then(function (r) { retRes = r; }); settle();
  dfields['.dcValue'].value = '40'; press(); settle();
  check('R6-1: a retention 10% left "not sure" holds the venue: the billing form\'s Apply is not sent and says the first may have gone through', DPOSTS.length === 1 && /may have gone through/.test(dfields['.dcMsg'].textContent), [DPOSTS.length, dfields['.dcMsg'].textContent]);
  /* LOW (r6): a pending press older than a day is let go with a clear word, and the next press starts afresh. */
  var realNow = Date.now; Date.now = function () { return realNow() + 25 * 3600000; };
  press(); settle();
  var expiredMsg = dfields['.dcMsg'].textContent, n0 = DPOSTS.length;
  DANS = [{ ok: true }]; press(); settle();
  Date.now = realNow;
  check('R6 LOW: a press pending for over a day is dropped with a note to check Stripe, then the next press is sent fresh', /over a day ago/.test(expiredMsg) && n0 === 1 && DPOSTS.length === 2 && DPOSTS[1].attempt !== DPOSTS[0].attempt, [expiredMsg, DPOSTS.length]);

  section('R5-1..R5-4  the discount money and its rows always agree, and HQ is told the truth');
  function pApply(attempt, pct) { return call(vpaHandleDiscount, { target_type: 'venue', target_id: 'v1', kind: 'percent', value_numeric: pct, months: 3, note: 'retention', attempt: attempt }); }
  /* R5-1: the undo itself is refused by Stripe (429). Never "undone"; the same press again ends with one credit, one row. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  FAIL['vp_discounts:POST'] = 1;
  HOOK = function (u, o) { if (/balance_transactions$/.test(u) && /^discrb:/.test(idemOf(o) || '')) return Promise.resolve({ ok: false, status: 429, json: function () { return Promise.resolve({ error: { type: 'invalid_request_error', message: 'rate limited' } }); } }); };
  var s1 = await dApply('att-r51-aaaaaaaa', 80);
  HOOK = null; FAIL['vp_discounts:POST'] = 0;
  check('R5-1: a refused undo is NEVER "undone": HQ is told action needed (unsure), the credit is still there', s1.status === 503 && s1.body.unsure === true && !s1.body.undone && s1.body.action_needed === true && stripeBalance() === -8000, [s1, stripeBalance()]);
  var s1b = await dApply('att-r51-aaaaaaaa', 80);   // HQ kept the id
  check('R5-1: the same press again records that ONE credit (no second credit)', s1b.status === 200 && DB.vp_discounts.length === 1 && stripeBalance() === -8000, [s1b.status, stripeBalance(), DB.vp_discounts.length]);
  /* R5-1: the undo LANDED but its answer was lost: "action needed"; the same press again finds the reversal and ends as undone, no row. */
  discountWorld([]); DB.vp_discounts = [];
  FAIL['vp_discounts:POST'] = 1;
  HOOK = function (u, o, real) { if (/balance_transactions$/.test(u) && /^discrb:/.test(idemOf(o) || '')) { HOOK = null; return real(u, o).then(function () { return { ok: false, status: 502, json: function () { return Promise.reject(new Error('not json')); } }; }); } };
  var s1c = await dApply('att-r51-cccccccc', 30);
  HOOK = null; FAIL['vp_discounts:POST'] = 0;
  var s1d = await dApply('att-r51-cccccccc', 30);
  check('R5-1: an undo that went through but whose answer was lost: "action needed", then the same press ends as undone with no row and no money', s1c.body.action_needed === true && s1d.body.undone === true && DB.vp_discounts.length === 0 && stripeBalance() === 0, [s1c.body, s1d.body, stripeBalance()]);
  /* R5-1 percent: the save fails and removing the discount from the subscription fails: the coupon is NOT deleted, HQ told unsure. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  FAIL['vp_discounts:POST'] = 1;
  HOOK = function (u, o) { if (/\/subscriptions\/[^/]+\/discount$/.test(u) && o.method === 'DELETE') return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({ error: { type: 'api_error', message: 'boom' } }); } }); };
  var p1 = await pApply('att-r51-pppppppp', 10);
  HOOK = null; FAIL['vp_discounts:POST'] = 0;
  check('R5-1: percent, the detach fails: never "undone", the coupon is kept (it is still on the subscription), HQ told unsure', p1.status === 503 && p1.body.unsure === true && !p1.body.undone && !!ST.subDiscount && !!ST.coupons[ST.subDiscount], [p1, ST.subDiscount]);
  var p1b = await pApply('att-r51-pppppppp', 10);
  check('R5-7: the same press again finds its OWN coupon on the subscription and records it ("applied", not "remove the existing one")', p1b.status === 200 && DB.vp_discounts.length === 1 && DB.vp_discounts[0].stripe_coupon_id === ST.subDiscount, [p1b, DB.vp_discounts]);
  /* R5-6: percent undone cleanly, then a NEW press the same day works. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  FAIL['vp_discounts:POST'] = 1;
  var p6 = await pApply('att-r56-aaaaaaaa', 15);
  FAIL['vp_discounts:POST'] = 0;
  var p6b = await pApply('att-r56-bbbbbbbb', 15);
  check('R5-6: a percent discount undone after a failed save can be applied again the same day (a new press makes a new coupon)', p6.body.undone === true && p6b.status === 200 && DB.vp_discounts.length === 1 && ST.subDiscount === DB.vp_discounts[0].stripe_coupon_id, [p6.body, p6b, ST.subDiscount]);
  /* R5-2: Stripe made the credit but the answer was lost. Never "Nothing was changed"; unsure; the same press records the one credit. */
  discountWorld([]); DB.vp_discounts = [];
  HOOK = function (u, o, real) { if (/balance_transactions$/.test(u) && o.method === 'POST') { HOOK = null; return real(u, o).then(function () { throw new Error('socket hang up'); }); } };
  var s2 = await dApply('att-r52-aaaaaaaa', 90);
  HOOK = null;
  check('R5-2: a lost Stripe answer is "unsure" (press again, it will not be added twice), never "Nothing was changed"', s2.body.unsure === true && !/Nothing was changed/.test(s2.body.error || ''), s2);
  var s2b = await dApply('att-r52-aaaaaaaa', 90);
  check('R5-2: the same press again: ONE $90.00 credit and ONE row', s2b.status === 200 && DB.vp_discounts.length === 1 && stripeBalance() === -9000, [s2b.status, stripeBalance()]);
  /* R5-3: the row insert committed but its answer was lost: it is a success, never undone. */
  discountWorld([]); DB.vp_discounts = [];
  HOOK = function (u, o, real) { if (/rest\/v1\/vp_discounts/.test(u) && o.method === 'POST') { HOOK = null; return real(u, o).then(function () { return { ok: false, status: 504, text: function () { return Promise.resolve('gateway timeout'); }, json: function () { return Promise.resolve({}); } }; }); } };
  var s3 = await dApply('att-r53-aaaaaaaa', 70);
  HOOK = null;
  check('R5-3: a row that landed though its answer was lost counts as applied: credit kept, one row, never "undone"', s3.status === 200 && !s3.body.undone && stripeBalance() === -7000 && DB.vp_discounts.length === 1, [s3, stripeBalance()]);
  /* R5-4: removing discounts in any order takes back exactly what each one still holds. */
  discountWorld([{ id: 'cbtxn_d1', amount: -10000, created: 1 }, { id: 'cbtxn_d2', amount: -5000, created: 2 }]);
  DB.vp_discounts = [{ id: 'd1', target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 100, stripe_txn_id: 'cbtxn_d1' },
                     { id: 'd2', target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 50, stripe_txn_id: 'cbtxn_d2' }];
  await call(vpaHandleDiscountRemove, { discount_id: 'd2' });
  await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('R5-4: D1 $100 and D2 $50, remove D2 then D1: no rows and nothing left in Stripe (balance $0)', DB.vp_discounts.length === 0 && stripeBalance() === 0, stripeBalance());
  discountWorld([{ id: 'cbtxn_d1', amount: -10000, created: 1 }]);
  DB.vp_discounts = [{ id: 'd1', target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 100, stripe_txn_id: 'cbtxn_d1' }];
  FAIL['vp_discounts:POST'] = 1; await dApply('att-r54-aaaaaaaa', 40); FAIL['vp_discounts:POST'] = 0;
  await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('R5-4: a $40 press undone after a failed save, then remove D1: no rows, balance $0', DB.vp_discounts.length === 0 && stripeBalance() === 0, stripeBalance());

  section('R6  percent races, the remove path, and Stripe\'s idempotency answers');
  function R6(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); } }); }
  /* R6-1: two presses of 10% for one venue at once (two tabs, or the retention Apply and the billing form). */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  var two6 = await Promise.all([pApply('att-r61-aaaaaaaa', 10), pApply('att-r61-bbbbbbbb', 10)]);
  var oks6 = two6.filter(function (r) { return r.status === 200; });
  check('R6-1: two percent presses at once: ONE row, and it is the coupon on the subscription; the other is told another discount went on at the same time',
    DB.vp_discounts.length === 1 && oks6.length === 1 && DB.vp_discounts[0].stripe_coupon_id === ST.subDiscount
    && two6.some(function (r) { return r.status !== 200 && /at the same time/.test((r.body && r.body.error) || ''); }), [two6.map(function (r) { return [r.status, r.body.error]; }), DB.vp_discounts, ST.subDiscount]);
  var loser6 = two6.filter(function (r) { return r.status !== 200; })[0] || {};
  var loserAtt6 = two6[0] === loser6 ? 'att-r61-aaaaaaaa' : 'att-r61-bbbbbbbb';
  var again6 = await pApply(loserAtt6, 10);   // HQ kept the press (in_flight) and Dean presses again
  check('R6-1: the other press, sent again, is told the account already has a discount; its own coupon is deleted, the winner\'s untouched',
    again6.status === 409 && again6.body.refused === true && /already has a discount/.test(again6.body.error) && DB.vp_discounts.length === 1
    && Object.keys(ST.coupons).length === 1 && !!ST.coupons[ST.subDiscount], [again6, ST.coupons]);
  var rm6 = await call(vpaHandleDiscountRemove, { discount_id: (DB.vp_discounts[0] || {}).id });
  check('R6-1: and removing it works (nothing stuck)', rm6.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount, rm6);
  /* R6-1: both presses read an empty slot, A attaches and records, THEN B's attach lands: only the one-at-a-time counter stops two rows. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  var holdA = null, holdB = null, seenA = false, bP6 = null, bDone6 = null;
  HOOK = function (u, o, real) {
    if (/\/subscriptions\/[^/?]+$/.test(u) && o.method === 'POST') {
      if (!seenA) { seenA = true; bP6 = pApply('att-r61-eeeeeeee', 20).then(function (r) { bDone6 = r; return r; });
        return new Promise(function (res) { holdA = function () { res(real(u, o)); }; }); }
      return new Promise(function (res) { holdB = function () { res(real(u, o)); }; });
    } };
  var aP6 = pApply('att-r61-dddddddd', 20);
  for (var w6 = 0; w6 < 400 && !(holdA && (holdB || bDone6)); w6++) await null;
  if (holdA) holdA();
  var aRes6 = await aP6;
  if (holdB) holdB();
  var bRes6 = await bP6;
  HOOK = null;
  check('R6-1: two presses that both saw an empty slot: the second is held (in_flight) before attaching, so ONE row and it is the coupon on the subscription',
    aRes6.status === 200 && bRes6 && bRes6.status === 409 && bRes6.body.in_flight === true && DB.vp_discounts.length === 1 && DB.vp_discounts[0].stripe_coupon_id === ST.subDiscount, [aRes6.status, bRes6 && bRes6.body, DB.vp_discounts.length, ST.subDiscount]);
  /* R6-1: a coupon put on by something else between our attach and our look: ours backs out, theirs stays, nothing recorded. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  HOOK = function (u, o, real) { if (/\/subscriptions\/[^/?]+$/.test(u) && o.method === 'POST') { HOOK = null; return real(u, o).then(function (r) { ST.coupons.coup_theirs = { id: 'coup_theirs' }; ST.subDiscount = 'coup_theirs'; return r; }); } };
  var r61c = await pApply('att-r61-cccccccc', 12);
  HOOK = null;
  check('R6-1: someone else\'s coupon in the slot after our attach: ours backs out (deleted, no row), theirs stays, told "at the same time"',
    r61c.status === 409 && r61c.body.refused === true && /at the same time/.test(r61c.body.error) && DB.vp_discounts.length === 0 && ST.subDiscount === 'coup_theirs' && Object.keys(ST.coupons).length === 1, [r61c, ST.coupons]);
  /* R6-2: remove a percent discount while Stripe will not take it off the subscription. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  await pApply('att-r62-aaaaaaaa', 15);
  HOOK = function (u, o) { if ((/\/subscriptions\/[^/]+\/discount$/.test(u) && o.method === 'DELETE') || (/\/subscriptions\/[^/?]+$/.test(u) && o.method === 'POST')) return R6(500, { error: { type: 'api_error', message: 'boom' } }); };
  var r62 = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  HOOK = null;
  check('R6-2: a detach Stripe did not confirm keeps the row and says it was not removed (never "coupon removed")', r62.status !== 200 && DB.vp_discounts.length === 1 && !!ST.subDiscount && /not removed/i.test(r62.body.error || '') && /did not answer clearly about their subscription|would not take the discount off/.test(r62.body.error || ''), [r62, DB.vp_discounts.length]);
  var r62b = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  check('R6-2: Remove again once Stripe answers: removed, row gone, subscription clear', r62b.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount, r62b);
  /* R6-3: Stripe's idempotency errors mean the same press may be under way: "not sure", never "refused". */
  discountWorld([]); DB.vp_discounts = [];
  HOOK = function (u, o) { if (/balance_transactions$/.test(u) && o.method === 'POST') return R6(409, { error: { type: 'idempotency_error', message: 'There is currently another in-progress request using this Idempotent Key' } }); };
  var r63a = await dApply('att-r63-aaaaaaaa', 30);
  HOOK = function (u, o) { if (/balance_transactions$/.test(u) && o.method === 'POST') return R6(400, { error: { type: 'idempotency_error', message: 'Keys for idempotent requests can only be used with the same parameters they were first used with.' } }); };
  var r63b = await dApply('att-r63-bbbbbbbb', 30);
  HOOK = null;
  check('R6-3: a 409 or 400 idempotency_error is "unsure" (keep the press), never "refused"', r63a.body.unsure === true && !r63a.body.refused && r63b.body.unsure === true && !r63b.body.refused, [r63a.body, r63b.body]);
  /* R6-4: a removal reversal that posted but answered 500: say it may have gone, and Remove again tidies. */
  discountWorld([{ id: 'cbtxn_d1', amount: -10000, created: 1 }]);
  DB.vp_discounts = [{ id: 'd1', target_type: 'venue', target_id: 'v1', kind: 'dollar', value_numeric: 100, stripe_txn_id: 'cbtxn_d1' }];
  HOOK = function (u, o, real) { if (/balance_transactions$/.test(u) && o.method === 'POST') { HOOK = null; return real(u, o).then(function () { return R6(500, { error: { type: 'api_error', message: 'api error' } }); }); } };
  var r64 = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  HOOK = null;
  check('R6-4: a reversal Stripe may have taken says so ("may have been taken back, press Remove again"), never "left in place"', /may have been taken back/.test(r64.body.error || '') && !/left in place/.test(r64.body.error || '') && DB.vp_discounts.length === 1, r64);
  var r64b = await call(vpaHandleDiscountRemove, { discount_id: 'd1' });
  check('R6-4: Remove again tidies: row gone, balance $0 (nothing taken twice)', r64b.status === 200 && DB.vp_discounts.length === 0 && stripeBalance() === 0, [r64b.status, stripeBalance()]);

  section('R7  the live Stripe shape (discount.source.coupon), and a subscription read that fails on Remove');
  /* S10: apply 25% with the live shape (the default fake now): applied and recorded, never "backed out". */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  var r710 = await pApply('att-r71-aaaaaaaa', 25);
  check('R7-1: a percent discount on the live shape is applied AND recorded (one row, the coupon on the subscription), never backed out', r710.status === 200 && DB.vp_discounts.length === 1 && DB.vp_discounts[0].stripe_coupon_id === ST.subDiscount && !!ST.coupons[ST.subDiscount], [r710, DB.vp_discounts, ST.subDiscount]);
  var r710r = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0] && DB.vp_discounts[0].id });
  check('R7-2: and Remove takes it OFF the subscription (live shape), then deletes the row', r710r.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount, [r710r, ST.subDiscount]);
  /* The older shape still works. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null; ST.oldShape = true;
  var r7old = await pApply('att-r71-oooooooo', 20);
  var r7oldr = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0] && DB.vp_discounts[0].id });
  ST.oldShape = false;
  check('R7: the older discount.coupon shape: applied, recorded, and removed cleanly', r7old.status === 200 && r7oldr.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount, [r7old.status, r7oldr]);
  /* R7-1: a held discount whose coupon cannot be identified (an unexpanded discount id) is "unsure", never a back-out. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  HOOK = function (u, o, real) { if (/\/subscriptions\/[^/?]+\?/.test(u) && (o.method || 'GET') === 'GET' && ST.subDiscount) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'sub_1', discounts: ['di_unexpanded'] }); } }); };
  var r71u = await pApply('att-r71-uuuuuuuu', 30);
  HOOK = null;
  check('R7-1: after attaching, a discount that cannot be identified is "unsure" (press kept), and our coupon is NOT deleted while attached', r71u.body.unsure === true && !r71u.body.refused && !!ST.subDiscount && !!ST.coupons[ST.subDiscount], [r71u, ST.coupons, ST.subDiscount]);
  /* R7-1: a discount ALREADY there that cannot be identified: not sure whose, so nothing is attached (unsure), never "refused". */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  HOOK = function (u, o) { if (/\/subscriptions\/[^/?]+\?/.test(u) && (o.method || 'GET') === 'GET') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'sub_1', discounts: ['di_unexpanded'] }); } }); };
  var r71b = await pApply('att-r71-bbbbbbbb', 30);
  HOOK = null;
  check('R7-1: a discount already on the subscription that cannot be identified: nothing attached, "unsure"', r71b.body.unsure === true && !ST.subDiscount && DB.vp_discounts.length === 0, [r71b, ST.subDiscount]);
  check('R7: the other Discount readers see the coupon in live Stripe\'s shape (vpbDealWords: "a 25% special discount")',
    vpbDealWords({ discounts: [{ object: 'discount', source: { type: 'coupon', coupon: { id: 'c1', percent_off: 25 } } }] }, false) === 'a 25% special discount'
    && vpbDealWords({ discounts: [{ coupon: { id: 'c1', percent_off: 25 } }] }, false) === 'a 25% special discount', vpbDealWords({ discounts: [{ source: { coupon: { percent_off: 25 } } }] }, false));
  /* S9: Remove while the subscription read fails: nothing removed, row kept. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  await pApply('att-r72-aaaaaaaa', 15);
  ST.subReadFails = true;
  var r79 = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  ST.subReadFails = false;
  check('R7-2: a subscription read that fails on Remove removes nothing: row kept, discount still on, "not removed"', r79.status !== 200 && DB.vp_discounts.length === 1 && !!ST.subDiscount && /nothing was removed|not removed/i.test(r79.body.error || ''), [r79, DB.vp_discounts.length]);
  /* R7-2: a held discount that cannot be identified is refused on Remove, never deleted around. */
  HOOK = function (u, o) { if (/\/subscriptions\/[^/?]+\?/.test(u) && (o.method || 'GET') === 'GET') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'sub_1', discounts: ['di_unexpanded'] }); } }); };
  var r79u = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  HOOK = null;
  check('R7-2: a discount on the subscription that cannot be identified: Remove refuses (409), row kept', r79u.status === 409 && DB.vp_discounts.length === 1 && !!ST.subDiscount, r79u);

  section('R8  Remove proves the discount is gone; billing reads survive a refused expand; the price words');
  /* S13: the DELETE answers 404 "no discount" while discounts[] still holds ours (a newer API version). */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  await pApply('att-r81-aaaaaaaa', 25);
  var cleared813 = 0;
  HOOK = function (u, o) { if (/\/subscriptions\/[^/]+\/discount$/.test(u) && o.method === 'DELETE') return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No active discount' } }); } }); };
  var r813 = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  HOOK = null;
  check('R8-1 (S13): a 404 from the old DELETE while ours is still listed: cleared with discounts= and checked, then the row goes', r813.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount, [r813, ST.subDiscount]);
  /* Neither way clears it: keep the row, say not sure. */
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null;
  await pApply('att-r81-bbbbbbbb', 25);
  HOOK = function (u, o) {
    if (/\/subscriptions\/[^/]+\/discount$/.test(u) && o.method === 'DELETE') return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No active discount' } }); } });
    if (/\/subscriptions\/[^/?]+$/.test(u) && o.method === 'POST') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'sub_1' }); } });   // says ok, clears nothing
  };
  var r813b = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  HOOK = null;
  check('R8-1: a discount still listed after both ways of taking it off: row kept, "not sure", never "removed"', r813b.status !== 200 && r813b.body.unsure === true && DB.vp_discounts.length === 1 && !!ST.subDiscount, [r813b, ST.subDiscount]);
  /* R8-5: Stripe refuses the coupon expand: billing reads still work, flagged. */
  discountWorld([]); ST.subDiscount = null;
  HOOK = function (u, o) { if (/\/subscriptions\//.test(u) && /source\.coupon/.test(decodeURIComponent(u)) && (o.method || 'GET') === 'GET') return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({ error: { type: 'invalid_request_error', message: 'This property cannot be expanded (discounts.source).' } }); } }); };
  var info85 = await vpbSubItem(ENV, 'sub_1');
  HOOK = null;
  check('R8-5: a refused coupon expand: the subscription is read again without it, so billing reads stay up (flagged couponUnread)', !!info85 && info85.itemId === 'si_1' && info85.couponUnread === true, info85);
  /* R8-3, R8-4: the billing page's price after a discount. */
  var full = 100;
  check('R8-3: a once-only coupon comes off the NEXT bill, not every month', vpbAfterDiscount({ amount_off: 2000, duration: 'once' }, full, true) === 100 && vpbAfterDiscount({ amount_off: 2000, duration: 'once' }, full, false) === 80
    && vpbAfterDiscount({ percent_off: 10, duration: 'forever' }, full, true) === 90, [vpbAfterDiscount({ amount_off: 2000, duration: 'once' }, full, true), vpbAfterDiscount({ amount_off: 2000, duration: 'once' }, full, false)]);
  check('R8-4: a coupon limited to some products is not taken off the whole price', vpbAfterDiscount({ percent_off: 50, applies_to: { products: ['prod_X'] } }, full, true) === 100 && vpbAfterDiscount({ percent_off: 50, applies_to: { products: ['prod_X'] } }, full, false) === 100);

  section('R9  Remove takes off only our discount; the page price on a yearly plan and a repeating coupon');
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null; ST.subExtra = [];
  await pApply('att-r92-aaaaaaaa', 10);
  ST.subExtra = [{ id: 'di_offer', coupon: 'OFFER10' }];   // an offer code redeemed later, beside ours
  HOOK = function (u, o) { if (/\/subscriptions\/[^/]+\/discount$/.test(u) && o.method === 'DELETE') return R6(404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No active discount' } }); };   // t9 S15
  var r92 = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  HOOK = null;
  check('R9-2: [ours, OFFER10]: Remove takes off ours only; OFFER10 stays; the row goes', r92.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount && ST.subExtra.length === 1 && ST.subExtra[0].coupon === 'OFFER10', [r92, ST.subDiscount, ST.subExtra]);
  check('R9-3: on a yearly plan an amount-off coupon is not taken off the MONTHLY figure (it comes off the yearly bill)', vpbAfterDiscount({ amount_off: 12000, duration: 'forever' }, 100, true, true) === 100 && vpbAfterDiscount({ amount_off: 12000, duration: 'forever' }, 1200, false, true) === 1080, [vpbAfterDiscount({ amount_off: 12000, duration: 'forever' }, 100, true, true)]);
  check('R9-4: a repeating coupon says when it ends', /until 1 March 2027/.test(vpbDiscountLabel({ percent_off: 20, duration: 'repeating' }, { end: Math.floor(Date.UTC(2027, 2, 1, 3) / 1000) })), vpbDiscountLabel({ percent_off: 20, duration: 'repeating' }, { end: Math.floor(Date.UTC(2027, 2, 1, 3) / 1000) }));

  section('R10-3  Remove finds ours anywhere in the discounts list');
  discountWorld([]); DB.vp_discounts = []; ST.subDiscount = null; ST.subExtra = [];
  await pApply('att-r103-aaaaaaa', 10);
  ST.subExtra = [{ id: 'di_offer', coupon: 'OFFER10' }]; ST.extraFirst = true;   // the offer listed BEFORE ours (t10 S17)
  var r103 = await call(vpaHandleDiscountRemove, { discount_id: DB.vp_discounts[0].id });
  ST.extraFirst = false;
  check('R10-3: [OFFER10, ours]: Remove takes off ours, OFFER10 stays, the row goes', r103.status === 200 && DB.vp_discounts.length === 0 && !ST.subDiscount && ST.subExtra.length === 1, [r103, ST.subExtra]);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) throw new Error('hq audit 18 dec: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
