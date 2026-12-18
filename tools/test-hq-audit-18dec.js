/* HQ AUDIT, 18 DEC 2026 (builds/full-audit-18dec/C-hq.md): the Worker side of the faults that had no suite of their own.

   Runs the REAL billing Worker on tools/rig-billing-worker.js (a fake PostgREST that keeps every row) with a fake Stripe that keeps
   a customer's balance transactions. Only the admin check is stood in for (ROLE below). What is asserted is the database, the
   money and the answers, never which calls were made.

   Run from the repo root:  jsc tools/test-hq-audit-18dec.js
*/
load('tools/rig-billing-worker.js');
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
var ST;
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
    var f = sform(opts.body); ST.posts.push(f);
    var t = { id: 'cbtxn_rev' + (++ST.n), amount: +f.amount, description: f.description }; ST.txns.push(t);
    return sres(200, t);
  }
  if (/\/customers\/[^/?]+$/.test(url) && method === 'GET') return sres(200, { id: 'cus_1', balance: stripeBalance() });
  if (/\/subscriptions\//.test(url) && method === 'GET') return sres(200, { id: 'sub_1', customer: 'cus_1', status: 'active', items: { data: [{ id: 'si_1', price: { id: 'price_S_M' }, quantity: 40 }] } });
  return sres(200, { id: 'x' });
};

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
        if (path === '/admin/help/reply') return new Promise(function () {});   // on its way, and stays there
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
    return { wired: wired, replies: asks.filter(function (a) { return a === '/admin/help/reply'; }).length, closeOff: closeOff };
  })().catch(function (e) { return { threw: String(e && e.stack || e) }; });
  check('M2: HQ ticket opened on the fake page and its two send buttons listen', HD.wired === true, HD);
  check('M2: Send, then Send and close, then Send again while the first is on its way: ONE reply request', HD.replies === 1, HD);
  check('M2: and Send and close is greyed out while Send is on its way', HD.closeOff === true, HD);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) throw new Error('hq audit 18 dec: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
