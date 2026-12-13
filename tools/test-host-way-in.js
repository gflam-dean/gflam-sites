/* A HOST'S WAY IN, RUN AND NOT WORD-SEARCHED (30 Nov 2026; claims audit S-6 and E2-4, builds/row-host-way-in-30nov.md).

   The host page (/app/host-plan.html) was linked from nowhere, and a host who signed in with no venue yet was told
   "This login is not linked to a venue yet. Ask your venue owner to add you as staff". Everything here is OFF unless
   the API Worker's VPH_HOST_PLAN is exactly '1': while it is off, POST /host-plan/me answers 404 before reading
   anything, and every page shows exactly what it showed before.

     1. venueplay/app/vp-hostway.js in a fake window: who counts as a host (200, ok, setting up / live / paused only),
        and every other answer (404 switched off, 403 no host or closed, 401, 5xx, a network fault, junk, a slow reply,
        no session) is "not a host"
     2. the sign-in page (index.html, the real applyRoute / noVenue / hostPlanAsk / updateAccountLink lifted out): the
        no-venue screen word for word when off, the host page for a host when on, the venue landing kept for an owner
        who is also a host, and the console's Host plan button only for a host at the venue it is on
     3. Your account (billing.html): the "See your host plan" line hidden in the markup, shown only for a host
     4. the host page (host-plan.html, its whole script in a fake page): a host still setting up is told so, never an
        error; paused says so; switched off still says "not available yet"
     5. the sign-up done screen never says "Your host account is ready"
     6. setup reuse (1 Dec 2026): "Same as..." on each venue card copies another of the host's OWN venues' games and
        nights through the one venue save, asked on the page first, and never sends a team count

   Run from the repo root:  jsc tools/test-host-way-in.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
async function settle() { for (var i = 0; i < 40; i++) await Promise.resolve(); }

var HW = rd('venueplay/app/vp-hostway.js');
var INDEX = rd('venueplay/app/index.html');
var BILLING = rd('venueplay/app/billing.html');
var PLAN = rd('venueplay/app/host-plan.html');
var SIGNUP = rd('venueplay/host-signup.html');

/* ---- a fake API Worker: what POST /host-plan/me answers ---- */
var OFF = function () { return { status: 404, body: { error: 'not found' } }; };
function hostAns(st) { return function () { return { status: 200, body: { ok: true, host: { trading_name: 'Rock Trivia', contact_name: 'Sam', status: st, plan_on: false }, venues: [], total_teams: 0, brand: null, bills: [] } }; }; }
var NOHOST = function () { return { status: 403, body: { error: 'This login has no host account.' } }; };
var CLOSED = function () { return { status: 403, body: { error: 'This host account has closed. Call us if that is not right.' } }; };

function win(answer, opts) {
  opts = opts || {};
  var W = { calls: [], timers: [], replaced: null };
  W.fetch = function (u, o) {
    W.calls.push({ url: u, method: o && o.method, auth: o && o.headers && o.headers.Authorization, body: o && o.body });
    if (opts.hang) return new Promise(function () {});
    if (opts.defer) return new Promise(function (res) { W.release = function () { var d = answer(u, o); res({ status: d.status, json: function () { return Promise.resolve(d.body); } }); }; });
    var a = answer(u, o);
    if (a.network) return Promise.reject(new Error('offline'));
    return Promise.resolve({ status: a.status, json: function () { return a.junk ? Promise.reject(new Error('not json')) : Promise.resolve(a.body); } });
  };
  W.setTimeout = function (f, ms) { W.timers.push(ms); if (opts.fireTimers) f(); return 1; };
  W.location = { replace: function (h) { W.replaced = h; }, search: '' };
  (new Function('window', HW))(W);
  return W;
}
function client(tok) { return { auth: { getSession: function () { return Promise.resolve({ data: { session: tok === null ? null : { access_token: tok || 'tok-1' } } }); } } }; }

async function main() {
  section('1. vp-hostway.js: who is a host, and every other answer is "not a host"');
  var W = win(OFF);
  check('the module loads and names the host page', W.VPHostWay && W.VPHostWay.PAGE === '/app/host-plan.html', W.VPHostWay && W.VPHostWay.PAGE);
  var IH = W.VPHostWay.isHost, okb = function (st) { return { ok: true, host: { status: st } }; };
  check('setting up, live and paused are hosts', IH(200, okb('pending')) && IH(200, okb('active')) && IH(200, okb('paused')));
  check('closed (ended), an unknown status, no status, no host, not ok, or any status but 200 are not',
    !IH(200, okb('ended')) && !IH(200, okb('live')) && !IH(200, { ok: true, host: {} }) && !IH(200, { ok: true }) &&
    !IH(200, { ok: false, host: { status: 'active' } }) && !IH(201, okb('active')) && !IH(404, okb('active')) && !IH(200, null));

  var a = await W.VPHostWay.ask(client());
  check('switched off (404): not a host', a.host === false, a);
  check('it asks the API Worker POST /host-plan/me with the session as a Bearer token, once',
    W.calls.length === 1 && W.calls[0].url === 'https://api.venueplay.com.au/host-plan/me' && W.calls[0].method === 'POST' && W.calls[0].auth === 'Bearer tok-1', W.calls);
  var cases = [['no host account (403)', NOHOST], ['closed host (403)', CLOSED],
    ['signed out (401)', function () { return { status: 401, body: { error: 'Not signed in.' } }; }],
    ['a fault (503)', function () { return { status: 503, body: { error: 'x' } }; }],
    ['a network fault', function () { return { network: true }; }],
    ['an answer that is not JSON', function () { return { status: 200, junk: true }; }],
    ['200 but a closed status in it', hostAns('ended')]];
  for (var i = 0; i < cases.length; i++) { var Wc = win(cases[i][1]); var r = await Wc.VPHostWay.ask(client()); check(cases[i][0] + ': not a host', r.host === false, r); }
  var st = ['pending', 'active', 'paused'];
  for (var j = 0; j < st.length; j++) { var Wh = win(hostAns(st[j])); var rh = await Wh.VPHostWay.ask(client()); check('switched on, host ' + st[j] + ': a host', rh.host === true && rh.status === st[j], rh); }
  var Wn = win(hostAns('active')); var rn = await Wn.VPHostWay.ask(client(null));
  check('no session: not a host, and nothing is asked', rn.host === false && Wn.calls.length === 0, [rn, Wn.calls]);
  var Wt = win(hostAns('active'), { hang: true, fireTimers: true }); var rt = await Wt.VPHostWay.ask(client());
  check('a reply slower than the wait: not a host (the old screen, never a hang)', rt.host === false && Wt.timers[0] === 4000, [rt, Wt.timers]);

  section('2. the sign-in page (index.html): the no-venue screen, the host page, the console button');
  var NV = INDEX.match(/<div id="vNoVenue"[\s\S]*?<span class="skiplink" id="noVenueOut"/);
  NV = NV ? NV[0] : '';
  check('the no-venue screen keeps its words exactly',
    NV.indexOf('<p style="font-size:14px;color:var(--text);line-height:1.6">This login is not linked to a venue yet.</p>') > 0 &&
    NV.indexOf('<p class="note" style="margin-top:12px">Ask your venue owner to add you as staff, then sign in again.</p>') > 0 &&
    NV.indexOf('<div class="authbig">You are signed in</div>') > 0, NV.slice(-400));
  var tagAt = INDEX.indexOf('<script src="/app/vp-hostway.js"></script>'), routeAt = INDEX.indexOf('function applyRoute(');
  check('the page loads vp-hostway.js before its own script runs', tagAt > 0 && routeAt > tagAt, [tagAt, routeAt]);
  check('the console Host plan button starts hidden and goes to the host page',
    /<a id="hostPlanLink" class="hact" href="host-plan\.html" style="display:none">Host plan<\/a>/.test(INDEX));

  var SRC = ['applyRoute', 'noVenue', 'hostPlanAsk', 'updateAccountLink', 'hostHasChoice'].map(function (n) { return lift(INDEX, n); }).join('\n');
  var VARS = (INDEX.match(/\n\s*var __hostPlanOn=false, __hostPlanAsked=false;/) || [''])[0];
  var HOLDVAR = (INDEX.match(/\n\s*var __vbHold=null;/) || [''])[0];
  check('the button state is page-wide (found)', VARS.length > 0 && HOLDVAR.length > 0, [VARS, HOLDVAR]);
  VARS += HOLDVAR;
  function page(answer, opts) {
    var Wp = win(answer, opts);
    var els = {}, P = { views: [], proceeded: 0, Wp: Wp };
    function $(id) { return els[id] || (els[id] = { id: id, style: { display: id === 'hostPlanLink' ? 'none' : '' }, disabled: false, textContent: id === 'verifyBtn' ? 'Verify' : '', classList: { toggle: function () {}, add: function () {}, remove: function () {} } }); }
    P.$ = $;
    Wp.VP = { getClient: function () { return client(); }, afterSignIn: function () { return null; }, homeHref: function () { return '/app/'; } };
    var f = new Function('window', 'VP', '$', 'go', 'praffleTile', 'greetOnce', 'proceedVenue', 'impFlag', 'clearImp', 'showImpBanner', 'applyNumberBingo', 'HQ_LABEL', '__ctx',
      VARS + '\n' + SRC + '\nreturn { applyRoute: applyRoute, setCtx: function(c){ __ctx = c; } };');
    P.fns = f(Wp, Wp.VP, $, function (v) { P.views.push(v); }, function () {}, function () {}, function () { P.proceeded++; },
      function () { return null; }, function () {}, function () {}, function () {}, '', null);
    return P;
  }
  var NOVENUE = { authed: true, isAdmin: false, scope: 'none', staff: [], user: {} };
  function staffCtx(role) { return { authed: true, isAdmin: false, scope: 'staff', role: role, staff: [{ venue_id: 'v1', role: role }], venue: { id: 'v1', name: 'The Pub' }, user: {} }; }

  var P1 = page(OFF); P1.fns.applyRoute(NOVENUE); await settle();
  check('OFF: a login with no venue sees the no-venue screen, once, and is sent nowhere', JSON.stringify(P1.views) === '["vNoVenue"]' && P1.Wp.replaced === null, [P1.views, P1.Wp.replaced]);
  var P2 = page(NOHOST); P2.fns.applyRoute(NOVENUE); await settle();
  check('ON, no host account: still the no-venue screen ("not linked", ask your venue owner)', JSON.stringify(P2.views) === '["vNoVenue"]' && P2.Wp.replaced === null, [P2.views, P2.Wp.replaced]);
  var P2b = page(CLOSED); P2b.fns.applyRoute(NOVENUE); await settle();
  check('ON, a closed host: the no-venue screen', JSON.stringify(P2b.views) === '["vNoVenue"]' && P2b.Wp.replaced === null, [P2b.views]);
  var P2c = page(function () { return { network: true }; }); P2c.fns.applyRoute(NOVENUE); await settle();
  check('a network fault: the no-venue screen', JSON.stringify(P2c.views) === '["vNoVenue"]' && P2c.Wp.replaced === null, [P2c.views]);
  for (var k = 0; k < st.length; k++) {
    var P3 = page(hostAns(st[k])); P3.fns.applyRoute(NOVENUE); await settle();
    check('ON, a host ' + st[k] + ' with no venue goes to the host page, never the "not linked" screen', P3.Wp.replaced === '/app/host-plan.html' && P3.views.indexOf('vNoVenue') < 0, [P3.views, P3.Wp.replaced]);
  }
  var P4 = page(hostAns('active')); delete P4.Wp.VPHostWay; P4.fns.applyRoute(NOVENUE);
  check('vp-hostway.js missing: the no-venue screen at once', JSON.stringify(P4.views) === '["vNoVenue"]', P4.views);

  var P5 = page(hostAns('active')); var oc = staffCtx('owner'); P5.fns.setCtx(oc); P5.fns.applyRoute(oc); await settle();
  check('ON, an owner who is also a host keeps the venue landing (console), with no question asked of the host plan',
    P5.proceeded === 1 && P5.Wp.replaced === null && P5.views.length === 0 && P5.Wp.calls.length === 0, [P5.proceeded, P5.views, P5.Wp.calls]);
  check('... and gets no console Host plan button (theirs is on Your account)', P5.$('hostPlanLink').style.display === 'none');
  var P6 = page(OFF); var hc = staffCtx('host'); P6.fns.setCtx(hc); P6.fns.applyRoute(hc); await settle();
  check('OFF, a venue host: the console as before, the Host plan button stays hidden', P6.proceeded === 1 && P6.$('hostPlanLink').style.display === 'none' && P6.Wp.replaced === null, [P6.$('hostPlanLink').style]);
  var P7 = page(hostAns('active')); var hc2 = staffCtx('host'); P7.fns.setCtx(hc2); P7.fns.applyRoute(hc2); await settle();
  check('ON, a host-plan host at a linked venue: the console, plus the Host plan button (Account stays hidden)',
    P7.proceeded === 1 && P7.$('hostPlanLink').style.display === '' && P7.$('billingLink').style.display === 'none', [P7.$('hostPlanLink').style, P7.$('billingLink').style]);
  var P8 = page(NOHOST); var hc3 = staffCtx('host'); P8.fns.setCtx(hc3); P8.fns.applyRoute(hc3); await settle();
  check('ON, a venue host with no host account: no Host plan button', P8.$('hostPlanLink').style.display === 'none');
  var P9 = page(hostAns('active')); P9.fns.applyRoute({ authed: true, isAdmin: true, scope: 'admin', staff: [] }); await settle();
  check('HQ: nothing asked of the host plan', P9.Wp.calls.length === 0, P9.Wp.calls);

  section('2b. THE KEY RISK (review M1): a /host-plan/me that never answers never holds a venue landing');
  /* Checked straight after applyRoute and BEFORE any settle(): a console that waits on the Worker would only count as
     "proceeded" once the answer came, and here the answer never comes (no timer fires either). */
  var roles = ['host', 'owner', 'manager', 'marketing'];
  for (var ri = 0; ri < roles.length; ri++) {
    var Ph = page(hostAns('active'), { hang: true }); var rc = staffCtx(roles[ri]); Ph.fns.setCtx(rc); Ph.fns.applyRoute(rc);
    check('the Worker hangs, a venue ' + roles[ri] + ': the console opens at once, in the same tick, nothing else shown or moved',
      Ph.proceeded === 1 && Ph.views.length === 0 && Ph.Wp.replaced === null, [Ph.proceeded, Ph.views, Ph.Wp.replaced]);
    check('... and the ' + roles[ri] + '\'s Verify button is never touched', Ph.$('verifyBtn').disabled === false && Ph.$('verifyBtn').textContent === 'Verify', [Ph.$('verifyBtn').disabled, Ph.$('verifyBtn').textContent]);
  }

  section('2c. the wait for a login with no venue (review S2 and S3)');
  var Pw = page(NOHOST, { defer: true }); Pw.fns.applyRoute(NOVENUE);
  check('S2: while the host plan is asked, Verify stays on "Verifying..." and cannot be tapped, and no screen is shown yet',
    Pw.$('verifyBtn').disabled === true && Pw.$('verifyBtn').textContent === 'Verifying...' && Pw.views.length === 0, [Pw.$('verifyBtn').disabled, Pw.$('verifyBtn').textContent, Pw.views]);
  await settle(); Pw.Wp.release(); await settle();
  check('S2: the answer (not a host): the no-venue screen, and Verify is back as it was',
    JSON.stringify(Pw.views) === '["vNoVenue"]' && Pw.$('verifyBtn').disabled === false && Pw.$('verifyBtn').textContent === 'Verify', [Pw.views, Pw.$('verifyBtn').disabled, Pw.$('verifyBtn').textContent]);
  var Pr = page(hostAns('active'), { defer: true }); Pr.fns.applyRoute(NOVENUE);
  var ro = staffCtx('owner'); Pr.fns.applyRoute(ro);
  check('S3: a venue landing after a no-venue one still opens the console at once', Pr.proceeded === 1, Pr.proceeded);
  await settle(); Pr.Wp.release(); await settle();
  check('S3: the late "a host" answer for the earlier no-venue landing never moves the venue landing to the host page',
    Pr.Wp.replaced === null && Pr.views.length === 0 && Pr.$('verifyBtn').disabled === false, [Pr.Wp.replaced, Pr.views, Pr.$('verifyBtn').disabled]);
  var Pq = page(NOHOST, { defer: true }); Pq.fns.applyRoute(NOVENUE);
  var rq = staffCtx('manager'); Pq.fns.applyRoute(rq); await settle(); Pq.Wp.release(); await settle();
  check('S3: the late "not a host" answer never covers the console with the no-venue screen', Pq.proceeded === 1 && Pq.views.indexOf('vNoVenue') < 0, [Pq.proceeded, Pq.views]);

  section('2d. the 4 s cap on the no-venue wait, and two no-venue routes (re-review S1 and N1)');
  /* A /host-plan/me that never answers, the timers fired: the cap alone decides. With no cap (or wait 0, or a long one)
     Verify would stay on "Verifying..." over the code screen for ever. */
  var Pc = page(hostAns('active'), { hang: true, fireTimers: true }); Pc.fns.applyRoute(NOVENUE); await settle();
  check('S1: the Worker hangs for a login with no venue: after ONE 4000 ms wait the no-venue screen, once, and nothing moved',
    JSON.stringify(Pc.views) === '["vNoVenue"]' && JSON.stringify(Pc.Wp.timers) === '[4000]' && Pc.Wp.calls.length === 1 && Pc.Wp.replaced === null, [Pc.views, Pc.Wp.timers, Pc.Wp.calls.length, Pc.Wp.replaced]);
  check('S1: ... and Verify is freed (enabled, "Verify"), never left on "Verifying..."', Pc.$('verifyBtn').disabled === false && Pc.$('verifyBtn').textContent === 'Verify', [Pc.$('verifyBtn').disabled, Pc.$('verifyBtn').textContent]);
  var Pn = page(NOHOST, { defer: true }), NV1 = { authed: true, isAdmin: false, scope: 'none', staff: [], user: {} }, NV2 = { authed: true, isAdmin: false, scope: 'none', staff: [], user: {} };
  Pn.fns.applyRoute(NV1); await settle(); var relA = Pn.Wp.release;
  Pn.fns.applyRoute(NV2); await settle(); var relB = Pn.Wp.release;
  relA(); await settle();
  check('N1: two no-venue routes inside 4 s: the first (stale) answer neither shows a screen nor frees Verify early',
    relA !== relB && Pn.views.length === 0 && Pn.$('verifyBtn').disabled === true && Pn.$('verifyBtn').textContent === 'Verifying...', [relA !== relB, Pn.views, Pn.$('verifyBtn').disabled, Pn.$('verifyBtn').textContent]);
  relB(); await settle();
  check('N1: the second answer: the no-venue screen, and Verify back to enabled "Verify" (never stuck under it)',
    JSON.stringify(Pn.views) === '["vNoVenue"]' && Pn.$('verifyBtn').disabled === false && Pn.$('verifyBtn').textContent === 'Verify', [Pn.views, Pn.$('verifyBtn').disabled, Pn.$('verifyBtn').textContent]);

  section('3. Your account (billing.html): the host plan line');
  check('the line is hidden in the markup and links to the host page',
    /<p class="lede" id="hostPlanLine" hidden>You also have a venueplay host plan\. <a href="host-plan\.html" id="hostPlanLineLink"[^>]*>See your host plan<\/a><\/p>/.test(BILLING));
  check('the Account page loads vp-hostway.js', BILLING.indexOf('<script src="/app/vp-hostway.js"></script>') > 0);
  check('it is asked only for a login that is not HQ (never HQ View as)', /if \(window\.VPHostWay && !ctx\.isAdmin\) \{ try \{ VPHostWay\.reveal\(\$\("hostPlanLine"\), VP\.getClient\(\)\); \} catch \(e\) \{\} \}/.test(BILLING));
  var Wb = win(OFF), line = { hidden: true }; await Wb.VPHostWay.reveal(line, client());
  check('OFF: the line stays hidden', line.hidden === true);
  var Wb2 = win(NOHOST), line2 = { hidden: true }; await Wb2.VPHostWay.reveal(line2, client());
  check('an owner with no host account: the line stays hidden', line2.hidden === true);
  var Wb3 = win(hostAns('pending')), line3 = { hidden: true }; await Wb3.VPHostWay.reveal(line3, client());
  check('ON, an owner who is a host: the line shows', line3.hidden === false);

  section('4. the host page (host-plan.html): setting up and paused say so, never an error');
  async function planPage(answer, ctx) {
    var Wq = win(answer), nodes = [];
    function node(tag) {
      var n = { tag: tag, children: [], className: '', id: '', textContent: '', style: {}, attrs: {},
        appendChild: function (c) { this.children.push(c); c.parentNode = this; return c; },
        removeChild: function () {}, setAttribute: function (k, v) { this.attrs[k] = v; }, removeAttribute: function () {} };
      nodes.push(n); return n;
    }
    var sub = node('p'), body = node('div');
    var hide = { on: true }, play = { classList: { remove: function (c) { if (c === 'hide') hide.on = false; }, add: function () {} } };
    var so = { on: {}, addEventListener: function (e, f) { this.on[e] = f; } }, signedOut = { n: 0 };
    Object.defineProperty(body, 'textContent', { get: function () { return ''; }, set: function () { this.children = []; } });
    Wq.document = { getElementById: function (id) { return id === 'hpSub' ? sub : id === 'hpBody' ? body : id === 'hpPlay' ? play : id === 'hpSignout' ? so : null; },
      createElement: function (t) { return node(t); }, createTextNode: function (t) { var n = node('#text'); n.textContent = t; return n; } };
    Wq.VP = { getClient: function () { return client(); }, signOut: function () { signedOut.n++; return Promise.resolve(); },
      ready: function () { return Promise.resolve(ctx || { authed: true, scope: 'none', staff: [] }); } };
    var js = PLAN.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/)[1];
    (new Function('window', 'document', 'VP', 'fetch', 'FileReader', js))(Wq, Wq.document, Wq.VP, Wq.fetch, function () {});
    await settle();
    function text(n) { return (n.textContent || '') + ' ' + n.children.map(text).join(' '); }
    return { sub: sub.textContent, body: text(body), status: body.children.filter(function (c) { return c.id === 'hpStatus'; })[0], playHidden: hide.on, so: so, signedOut: signedOut };
  }
  var q1 = await planPage(hostAns('pending'));
  check('a host still setting up: told it is being set up, at the top', q1.status && /^Your host plan is still being set up\. We'll be in touch\.\s*$/.test(text0(q1.status)) && q1.sub === 'Rock Trivia: 0 teams across 0 venues.', [q1.sub, q1.status && text0(q1.status)]);
  check('... and the page itself, never an error ("No venues on your host plan yet")', /No venues on your host plan yet\. Add the venues you host at below\./.test(q1.body) && /Add a venue/.test(q1.body) && !/not available|went wrong/.test(q1.body + q1.sub), q1.body.slice(0, 300));
  /* NO BILLS YET (claims audit H-4, INBOX 1006 item 2): the old line "We send your bill each month." promised a send no code
     does. The words now say the month ahead (Dean 30 Nov) and that the bill shows here; a host WITH a bill never sees them. */
  check('no bills yet: the page says each month\'s bill comes before that month starts and shows here (never the old "We send your bill each month.")',
    /No bills yet\. We send each month's bill before that month starts, and it shows here\./.test(q1.body) && !/We send your bill each month/.test(PLAN), q1.body.slice(0, 400));
  var qB = await planPage(function () { var a = hostAns('active')(); a.body.bills = [{ period_start: '2027-01-01', period_end: '2027-02-01', teams: 12, amount_cents: 3000, status: 'recorded', reference: null }]; return a; });
  check('...and a host with a recorded bill sees the bill ("January 2027 \u00b7 12 teams", in words since the design pass of 12 Dec 2026, $30.00, Due), not the no-bills words',
    /January 2027 \u00b7 12 teams/.test(qB.body) && !/2027-01-01/.test(qB.body) && /\$30\.00/.test(qB.body) && /\$30\.00\s*Due/.test(qB.body) && !/No bills yet/.test(qB.body), qB.body.slice(0, 400));
  /* DESIGN PASS 12 Dec 2026: a paid bill says Paid; a bill that is not a whole month gives both days in words. */
  var qP = await planPage(function () { var a = hostAns('active')(); a.body.bills = [{ period_start: '2027-01-15', period_end: '2027-02-01', teams: 4, amount_cents: 600, status: 'paid', reference: null }]; return a; });
  /* 13 Dec 2026: a period that is not a whole calendar month names its LAST day (the end day is not counted), as the
     Worker's vphPeriodWords and the card invoice do, so a bill from the 14th never reads as overlapping the next one. */
  check('a part-month paid bill reads "15 January 2027 to 31 January 2027 \u00b7 4 teams" and "$6.00 Paid"',
    /15 January 2027 to 31 January 2027 \u00b7 4 teams/.test(qP.body) && /\$6\.00\s*Paid/.test(qP.body) && !/Due/.test(qP.body), qP.body.slice(0, 400));
  check('a new host (no card on the TV yet): the TV name box is filled with the business name from sign-up, and the page says it is not on the TV until Save',
    /Not on the TV yet\. Check it and press Save\./.test(q1.body) && /placeholder = "Your name or business name"/.test(PLAN) && /if \(!inp\.value && host && host\.trading_name\)\{ inp\.value = String\(host\.trading_name\)/.test(PLAN), q1.body.slice(0, 600));
  check('a new host: welcomed by name with the three steps, and ONE way in (the Add a venue card, no second button)',
    /Welcome, Rock Trivia/.test(q1.body) && /Add your first venue/.test(q1.body) && /Put your name on the TV/.test(q1.body) && /Pick your games and nights/.test(q1.body) && !/Find your first venue/.test(PLAN), q1.body.slice(0, 600));
  check('the team steppers use a real minus sign, never a hyphen', (PLAN.match(/minus = el\("button", null, "\\u2212"\)/g) || []).length === 2 && !/el\("button", null, "-"\)/.test(PLAN));
  var q2 = await planPage(hostAns('active'));
  check('a live host: no setting-up line', !q2.status && q2.sub === 'Rock Trivia: 0 teams across 0 venues.', [q2.sub, q2.status]);
  var q3 = await planPage(hostAns('paused'));
  check('a paused host: told it is paused before they try to change anything', q3.status && /Your host plan is paused, so nothing can be changed just now\./.test(text0(q3.status)), q3.status && text0(q3.status));
  check('S5: paused gives the number to call, the support landline (07 5228 3667) and never a mobile',
    q3.status && /Call us on 07\u00a05228\u00a03667 to start it again\./.test(text0(q3.status)) && !/04\d\d ?\d{3} ?\d{3}/.test(PLAN), q3.status && text0(q3.status));
  var q4 = await planPage(OFF);
  check('switched off: "The host plan is not available yet." as before', q4.sub === 'The host plan is not available yet.' && !q4.status, q4.sub);

  section('4b. the host page has a way out (review S4)');
  check('the header has "Sign out" and a "Play" pill back to /app, hidden in the markup, the same as Your account',
    /<a href="\/app" class="hact hback hide" id="hpPlay" title="Back to Play">&#8592; Play<\/a>/.test(PLAN) && /<button type="button" class="hact" id="hpSignout">Sign out<\/button>/.test(PLAN), (PLAN.match(/<header>[\s\S]*?<\/header>/) || [''])[0]);
  check('Sign out signs out the same way every app page does (VP.signOut)', q1.so.on.click && (q1.so.on.click(), q1.signedOut.n === 1), q1.signedOut.n);
  check('a host with no venue: no Play (it would only send them back here)', q1.playHidden === true);
  var q5 = await planPage(hostAns('active'), { authed: true, scope: 'staff', staff: [{ venue_id: 'v1', role: 'host' }] });
  check('a host who also has a venue: Play shows, back to their console', q5.playHidden === false);

  section('5. the sign-up done screen');
  check('it never says the host account is ready or that we set up their first venue, and (12 Dec 2026, one code then in) its sign-in fallback says one more step: sign in with your mobile to open the host page',
    !/account is ready/i.test(SIGNUP) && !/set up your first venue/.test(SIGNUP) && /<p id="hMadeWords">One more step: sign in with your mobile to open your host page\. We&rsquo;ll text you a code\.<\/p>/.test(SIGNUP) && !/We&rsquo;ll be in touch about your venues and nights/.test(SIGNUP));
  check('no em dash and lowercase venueplay in every new word', !/—|&mdash;/.test(HW + SIGNUP.match(/<div id="hMade"[\s\S]*?<\/div>\s*<\/div>/)[0]) &&
    !/VenuePlay|Venueplay/.test(HW.replace(/\/\*[\s\S]*?\*\//g, '') + (BILLING.match(/<p class="lede" id="hostPlanLine"[^\n]*/) || [''])[0]));

  section('6. SETUP REUSE (host item 2, INBOX 999 (e), 1 Dec 2026): "Same as..." copies games and nights, NEVER the team count');
  var L1 = '11111111-1111-4111-8111-111111111111', L2 = '22222222-2222-4222-8222-222222222222', L3 = '33333333-3333-4333-8333-333333333333',
      FOREIGN = '99999999-9999-4999-8999-999999999999';
  function vRow(id, name, games, nights, tc, ptc, st) { return { link_id: id, venue_id: 'v-' + id.slice(0, 4), name: name, games: games, nights: nights, team_count: tc, pending_team_count: ptc == null ? null : ptc, status: st || 'active', started_at: '2026-12-01T00:00:00Z' }; }
  /* a fake Worker that keeps state the way vphVenueSave does: games/nights only when sent, the team count ONLY when team_count is sent */
  function worker(venues, opts) {
    opts = opts || {};
    var S = { venues: JSON.parse(JSON.stringify(venues)), saves: [], status: opts.status || 'active' };
    S.answer = function (u, o) {
      if (opts.off) return { status: 404, body: { error: 'not found' } };
      var b = JSON.parse((o && o.body) || '{}');
      if (/\/host-plan\/me$/.test(u)) return { status: 200, body: { ok: true, host: { trading_name: 'Rock Trivia', contact_name: 'Sam', status: S.status, plan_on: true }, venues: JSON.parse(JSON.stringify(S.venues)),
        total_teams: S.venues.reduce(function (s, v) { return s + v.team_count; }, 0), brand: null, bills: [] } };
      if (/\/host-plan\/venue-save$/.test(u)) {
        S.saves.push(b);
        if (opts.saveFault) return opts.saveFault;
        var mine = S.venues.filter(function (v) { return v.link_id === b.link_id; })[0];
        if (!mine) return { status: 404, body: { error: 'That venue is not on your host plan.' } };
        if (b.games !== undefined) mine.games = b.games;
        if (b.nights !== undefined) mine.nights = b.nights;
        if (b.team_count !== undefined) mine.team_count = b.team_count;
        return { status: 200, body: { ok: true, venue: mine } };
      }
      return { status: 404, body: { error: 'not found' } };
    };
    return S;
  }
  async function reusePage(S, wopts) {
    var Wq = win(S.answer, wopts), all = [];
    if (wopts && wopts.holdSave) {   // the save stays on its way until released; /me answers at once
      var f0 = Wq.fetch; Wq.held = [];
      Wq.fetch = function (u, o) { if (!/venue-save$/.test(u)) return f0(u, o); Wq.calls.push({ url: u, method: o && o.method, body: o && o.body }); return new Promise(function (res) { Wq.held.push(function () { var d = S.answer(u, o); res({ status: d.status, json: function () { return Promise.resolve(d.body); } }); }); }); };
    }
    function node(tag) {
      var n = { tag: tag, children: [], className: '', id: '', textContent: '', style: {}, attrs: {}, disabled: false,
        appendChild: function (c) { this.children.push(c); c.parentNode = this; return c; },
        removeChild: function () {}, setAttribute: function (k, v) { this.attrs[k] = v; }, removeAttribute: function () {} };
      if (tag === 'select') Object.defineProperty(n, 'value', { get: function () { return this._v !== undefined ? this._v : (this.children[0] ? this.children[0].value : ''); }, set: function (x) { this._v = x; } });
      if (tag === 'option') Object.defineProperty(n, 'innerHTML', { get: function () { return this._h || ''; }, set: function (x) { this._h = x; this.htmlUsed = true; } });
      all.push(n); return n;
    }
    var sub = node('p'), body = node('div');
    Object.defineProperty(body, 'textContent', { get: function () { return ''; }, set: function () { this.children = []; } });
    var play = { classList: { remove: function () {}, add: function () {} } }, so = { addEventListener: function () {} };
    Wq.document = { getElementById: function (id) { return id === 'hpSub' ? sub : id === 'hpBody' ? body : id === 'hpPlay' ? play : id === 'hpSignout' ? so : null; },
      createElement: function (t) { return node(t); }, createTextNode: function (t) { var n = node('#text'); n.textContent = t; return n; } };
    Wq.asks = [];
    Wq.answerAsk = 'hold';
    Wq.vpAsk = function (m, o) { var a = { m: m, o: o }; Wq.asks.push(a); if (Wq.answerAsk === 'hold') return new Promise(function (r) { a.answer = r; }); return Promise.resolve(Wq.answerAsk); };
    if (wopts && wopts.noAsk) delete Wq.vpAsk;
    Wq.VP = { getClient: function () { return client(); }, signOut: function () {}, ready: function () { return Promise.resolve({ authed: true, scope: 'none' }); } };
    var js = PLAN.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/)[1];
    (new Function('window', 'document', 'VP', 'fetch', 'FileReader', js))(Wq, Wq.document, Wq.VP, Wq.fetch, function () {});
    await settle();
    function walk(n, f) { f(n); (n.children || []).forEach(function (c) { walk(c, f); }); }
    Wq.cards = function () {
      return body.children.filter(function (c) { return c.className === 'card' && c.children[0] && c.children[0].tag === 'h2' && c.children[0].textContent !== 'Your name on the TV' && c.children[0].textContent !== 'Your bills' && c.children[0].textContent !== 'Add a venue' && c.children[0].textContent !== 'Your team' && c.children[0].textContent !== 'Need a hand?'; }).map(function (c) {
        var o = { node: c, name: c.children[0].textContent, select: null, copy: null, save: null, msg: null, label: null, block: null, copyMsg: null, cardMsg: null };
        c.children.forEach(function (k) { if (k.className === 'reuse') o.block = k; if (/^msg/.test(k.className)) o.cardMsg = k; });
        if (o.block) o.block.children.forEach(function (k) { if (/^msg/.test(k.className)) o.copyMsg = k; });
        walk(c, function (n) {
          if (n.tag === 'select' && !o.select && n.attrs['aria-label'] === 'Copy the games and nights from') o.select = n;
          if (n.tag === 'button' && n.textContent === 'Copy setup') o.copy = n;
          if (n.tag === 'button' && n.textContent === 'Save') o.save = n;
          if (n.tag === 'span' && n.textContent === 'Same as') o.label = n;
          if (n.className && /^msg/.test(n.className) && !o.msg) o.msg = n;
        });
        o.options = o.select ? o.select.children.map(function (x) { return { value: x.value, text: x.textContent, html: !!x.htmlUsed }; }) : [];
        return o;
      });
    };
    Wq.saveCalls = function () { return Wq.calls.filter(function (c) { return /venue-save$/.test(c.url); }); };
    return Wq;
  }
  var TWO = [vRow(L1, 'The Royal', ['trivia', 'musical'], [{ day: 'tue', time: '19:00', game: 'trivia' }, { day: 'thu', time: '19:30', game: 'musical' }], 8, null),
             vRow(L2, 'Kings Arms', ['trivia'], [{ day: 'wed', time: '18:30', game: 'trivia' }], 5, 3)];

  var S1 = worker(TWO), P1 = await reusePage(S1), c1 = P1.cards();
  check('two venues: each card has "Same as" with a list of the OTHER venue only, and a "Copy setup" button',
    c1.length === 2 && c1.every(function (c) { return c.label && c.select && c.copy && c.options.length === 1; })
    && c1[0].options[0].value === L2 && c1[0].options[0].text === 'Kings Arms' && c1[1].options[0].value === L1 && c1[1].options[0].text === 'The Royal'
    && !c1[0].copy.disabled && !c1[0].select.disabled, c1.map(function (c) { return [c.name, c.options]; }));
  c1[1].copy.onclick(); await settle();
  check('Copy setup asks on the page first (vpAsk, the page\'s own question), nothing is sent until the answer',
    P1.asks.length === 1 && P1.saveCalls().length === 0 && P1.asks[0].o && P1.asks[0].o.yes === 'Copy setup' && P1.asks[0].o.no === 'Not now' && P1.asks[0].o.id === 'vpCopySetup', P1.asks);
  check('the question names both venues, NAMES the games and nights being copied, and says the team count stays as it is',
    P1.asks[0].m === 'Copy the games and nights from The Royal?\n\nKings Arms will run the same games on the same nights as The Royal.\nGames: Trivia, Musical bingo\nNights: Tuesday 7pm (Trivia), Thursday 7:30pm (Musical bingo)\nIts team count stays as it is, and anything not saved on this card is replaced.', P1.asks[0].m);
  check('...the old words that could read as the pub\'s actual teams are gone from the page', !/teams stay as they are/i.test(PLAN));
  check('while the question is open the button and the list are off (a second tap cannot start a second copy)', c1[1].copy.disabled === true && c1[1].select.disabled === true);
  c1[1].copy.onclick(); await settle();
  check('a second tap while the question is open asks nothing more and sends nothing', P1.asks.length === 1 && P1.saveCalls().length === 0, P1.asks.length);
  P1.asks[0].answer(true); await settle();
  var sv = P1.saveCalls(), sb = sv[0] && JSON.parse(sv[0].body);
  check('yes: ONE save, through /host-plan/venue-save (the same save as the card\'s Save), for THIS venue\'s link, signed in',
    sv.length === 1 && sv[0].url === 'https://api.venueplay.com.au/host-plan/venue-save' && sv[0].method === 'POST' && sv[0].auth === 'Bearer tok-1' && sb.link_id === L2, sv);
  check('it sends the chosen venue\'s games and nights exactly', sb && JSON.stringify(sb.games) === '["trivia","musical"]'
    && JSON.stringify(sb.nights) === JSON.stringify([{ day: 'tue', time: '19:00', game: 'trivia' }, { day: 'thu', time: '19:30', game: 'musical' }]), sb);
  check('THE BILL: it sends NO team count at all (no team_count key), so the Worker leaves the count as it is', sb && !('team_count' in sb) && !('pending_team_count' in sb) && Object.keys(sb).sort().join() === 'games,link_id,nights', sb && Object.keys(sb));
  var k2 = S1.venues[1];
  check('...after the copy Kings Arms has The Royal\'s games and nights, and still 5 teams going down to 3 (not The Royal\'s 8)',
    k2.team_count === 5 && k2.pending_team_count === 3 && JSON.stringify(k2.games) === '["trivia","musical"]' && k2.nights.length === 2 && S1.venues[0].team_count === 8, k2);
  var c1b = P1.cards();
  check('the page reloads and says "Copied from The Royal. Team count not changed." on Kings Arms, plainly, and nothing on The Royal',
    P1.calls.filter(function (c) { return /\/me$/.test(c.url); }).length === 2 && c1b[1].msg.textContent === 'Copied from The Royal. Team count not changed.' && c1b[1].msg.className === 'msg good' && c1b[0].msg.textContent === '', [c1b[1].msg.textContent, c1b[0].msg.textContent]);
  check('...the words go once: the next reload does not say it again', (await (async function () { c1b[0].save.onclick(); await settle(); var c = P1.cards(); return c[1].msg.textContent === ''; })()));
  check('the card\'s own Save still sends its team count, through the same one save (nothing else changed)', (function () { var s = P1.saveCalls(), b = JSON.parse(s[s.length - 1].body); return s.length === 2 && b.link_id === L1 && b.team_count === 8; })(), P1.saveCalls().map(function (c) { return c.body; }));

  var S2 = worker(TWO), P2 = await reusePage(S2); P2.answerAsk = false; var c2 = P2.cards();
  c2[0].copy.onclick(); await settle();
  check('"Not now": nothing is sent, and the button and list work again', P2.asks.length === 1 && P2.saveCalls().length === 0 && c2[0].copy.disabled === false && c2[0].select.disabled === false);

  var S3 = worker(TWO), P3x = await reusePage(S3, { holdSave: true }); P3x.answerAsk = true; var c3 = P3x.cards();
  c3[0].copy.onclick(); c3[0].copy.onclick(); await settle();
  c3[0].copy.onclick(); c3[0].copy.onclick(); await settle();
  check('DOUBLE TAP: two quick taps, then two more while the save is on its way: ONE question, ONE save', P3x.asks.length === 1 && P3x.saveCalls().length === 1 && P3x.held.length === 1 && c3[0].copy.disabled === true, [P3x.asks.length, P3x.saveCalls().length]);
  P3x.held[0](); await settle();
  check('...and when it lands the page says Copied (one reload)', P3x.cards()[0].msg.textContent === 'Copied from Kings Arms. Team count not changed.' && P3x.calls.filter(function (c) { return /\/me$/.test(c.url); }).length === 2, P3x.cards()[0].msg.textContent);

  var S4 = worker(TWO), P4 = await reusePage(S4), c4 = P4.cards();
  c4[0].select.value = FOREIGN; c4[0].copy.onclick(); await settle();
  check('ONLY OWN VENUES: a list value that is not one of this host\'s venues (another host\'s link) is refused on the page: no question, nothing sent',
    P4.asks.length === 0 && P4.saveCalls().length === 0 && c4[0].msg.textContent === 'Pick one of your other venues to copy from.' && c4[0].msg.className === 'msg bad', [P4.asks.length, c4[0].msg.textContent]);
  c4[0].select.value = L1; c4[0].copy.onclick(); await settle();
  check('...nor this venue itself', P4.asks.length === 0 && P4.saveCalls().length === 0, [P4.asks.length, P4.saveCalls().length, c4[0].msg.textContent]);

  var THREE = TWO.concat([vRow(L3, 'Duke St', ['musical'], [], 4, null)]);
  var P5 = await reusePage(worker(THREE)), c5 = P5.cards();
  check('three venues: each list holds exactly the other two, from the host\'s own list', c5.length === 3 && c5.every(function (c, i) { return c.options.length === 2 && c.options.every(function (o) { return o.value !== THREE[i].link_id && [L1, L2, L3].indexOf(o.value) >= 0; }); }), c5.map(function (c) { return c.options; }));

  var S6 = worker(THREE), P6 = await reusePage(S6); P6.answerAsk = true; var c6 = P6.cards();
  c6[0].select.value = L3; c6[0].copy.onclick(); await settle();
  var b6 = P6.saveCalls()[0] && JSON.parse(P6.saveCalls()[0].body);
  check('a venue with NO nights: copies its games and an empty nights list (the copy really is "the same as"), no team count',
    b6 && b6.link_id === L1 && JSON.stringify(b6.games) === '["musical"]' && JSON.stringify(b6.nights) === '[]' && !('team_count' in b6) && S6.venues[0].team_count === 8, b6);
  var P6b = await reusePage(worker(THREE)); P6b.answerAsk = true; var c6b = P6b.cards();
  c6b[2].select.value = L2; c6b[2].copy.onclick(); await settle();
  var b6b = P6b.saveCalls()[0] && JSON.parse(P6b.saveCalls()[0].body);
  check('...and copying INTO a venue with no nights gives it the other venue\'s nights', b6b && b6b.link_id === L3 && b6b.nights.length === 1 && b6b.nights[0].day === 'wed' && !('team_count' in b6b), b6b);

  var NOGAMES = [vRow(L1, 'The Royal', [], [], 8, null), TWO[1]];
  var P7 = await reusePage(worker(NOGAMES)), c7 = P7.cards();
  c7[1].copy.onclick(); await settle();
  check('a venue with no games yet: "nothing to copy", no question, nothing sent', P7.asks.length === 0 && P7.saveCalls().length === 0 && c7[1].msg.textContent === 'The Royal has no games set yet, so there is nothing to copy.', c7[1].msg.textContent);

  var P8 = await reusePage(worker(TWO, { saveFault: { status: 400, body: { error: 'Each night needs a day, a time and one of the games you run there.' } } })); P8.answerAsk = true; var c8 = P8.cards();
  c8[1].copy.onclick(); await settle();
  check('ERROR: the Worker\'s refusal is shown plainly on the card, no "Copied", no reload, and the button works again',
    c8[1].msg.textContent === 'Each night needs a day, a time and one of the games you run there.' && c8[1].msg.className === 'msg bad' && P8.calls.filter(function (c) { return /\/me$/.test(c.url); }).length === 1 && c8[1].copy.disabled === false, c8[1].msg.textContent);
  var P8b = await reusePage(worker(TWO, { saveFault: { network: true } })); P8b.answerAsk = true; var c8b = P8b.cards();
  c8b[0].copy.onclick(); await settle();
  check('...a network fault says check your connection, plainly', c8b[0].msg.textContent === 'Something went wrong. Please check your connection and try again.' && c8b[0].msg.className === 'msg bad' && c8b[0].copy.disabled === false, c8b[0].msg.textContent);
  var P8c = await reusePage(worker(TWO), { noAsk: true }), c8c = P8c.cards();
  c8c[0].copy.onclick(); await settle();
  check('...vp-ask.js missing: nothing is sent (no question = no), and it says so', P8c.saveCalls().length === 0 && c8c[0].msg.textContent === 'That did not open. Reload the page and try again.', c8c[0].msg.textContent);

  var P9 = await reusePage(worker(TWO, { status: 'paused' })), c9 = P9.cards();
  c9[0].copy.onclick(); await settle();
  check('a PAUSED host plan: the list and Copy setup are off, and a tap sends nothing (the Worker would refuse the change)',
    c9.length === 2 && c9.every(function (c) { return c.copy && c.copy.disabled === true && c.select.disabled === true; }) && P9.asks.length === 0 && P9.saveCalls().length === 0);
  var P9b = await reusePage(worker(TWO, { status: 'pending' })), c9b = P9b.cards();
  check('a host still being set up can copy (the Worker lets a pending host change things)', c9b.every(function (c) { return c.copy && c.copy.disabled === false; }));
  var HELD = [TWO[0], vRow(L2, 'Kings Arms', ['trivia'], [], 5, null, 'ended')];
  var P9c = await reusePage(worker(HELD)), c9c = P9c.cards();
  check('a venue whose link is not active: offered to no one, and its own Copy setup is off', c9c[0].options.length === 0 && !c9c[0].copy && c9c[1].copy && c9c[1].copy.disabled === true, c9c.map(function (c) { return [c.options, c.copy && c.copy.disabled]; }));

  var P10 = await reusePage(worker([TWO[0]]));
  check('ONE venue: no "Same as" at all', P10.cards().length === 1 && !P10.cards()[0].label && !P10.cards()[0].copy);
  var P11 = await reusePage(worker(TWO, { off: true }));
  check('SWITCHED OFF (/host-plan/me 404): "not available yet", no card, no "Same as", and only /me was asked', P11.cards().length === 0 && P11.calls.length === 1 && /\/me$/.test(P11.calls[0].url), P11.calls);

  /* review SHOULD 2 and 3 (fix after review, 1 Dec 2026) */
  var P13 = await reusePage(worker(THREE)), c13 = P13.cards();
  c13[0].select.value = L3; c13[0].copy.onclick(); await settle();
  check('the question names a musical-only venue\'s game and says it has no nights (the host sees what the copy does to the venue lock)',
    P13.asks[0] && P13.asks[0].m.indexOf('\nGames: Musical bingo\nNights: none\nIts team count stays as it is') > 0, P13.asks[0] && P13.asks[0].m);
  var P14 = await reusePage(worker(NOGAMES)), c14 = P14.cards();
  c14[1].copy.onclick(); await settle();
  var blk = c14[1].block, kids = c14[1].node.children;
  check('WHERE THE WORDS GO: the copy\'s message sits in the "Same as" block, straight under the Copy setup row, right after the venue name and its summary line (not under Save at the bottom)',
    /* kids[1]: the venue's one summary line (design pass 12 Dec 2026), then the Same as block */
    !!blk && kids[1].className === 'sum' && kids[2] === blk && blk.children.length === 2 && blk.children[0].children.indexOf(c14[1].copy) >= 0 && blk.children[1] === c14[1].copyMsg
    && c14[1].copyMsg.textContent === 'The Royal has no games set yet, so there is nothing to copy.' && c14[1].copyMsg.className === 'msg bad'
    && c14[1].cardMsg && c14[1].cardMsg !== c14[1].copyMsg && c14[1].cardMsg.textContent === '',
    [!!blk, blk && kids.indexOf(blk), c14[1].copyMsg && c14[1].copyMsg.textContent, c14[1].cardMsg && c14[1].cardMsg.textContent]);
  var P15 = await reusePage(worker(TWO, { saveFault: { status: 400, body: { error: 'That venue is not on your host plan.' } } })); P15.answerAsk = true; var c15 = P15.cards();
  c15[1].copy.onclick(); await settle();
  check('...a Worker refusal of a copy also shows in that block under Copy setup, and the card\'s msg under Save stays empty',
    c15[1].copyMsg && c15[1].copyMsg.textContent === 'That venue is not on your host plan.' && c15[1].cardMsg.textContent === '', [c15[1].copyMsg && c15[1].copyMsg.textContent, c15[1].cardMsg && c15[1].cardMsg.textContent]);
  var S16 = worker(TWO), P16 = await reusePage(S16, { holdSave: true }); P16.answerAsk = true; var c16 = P16.cards();
  c16[1].copy.onclick(); await settle();
  check('ONE SAVE AT A TIME: while a copy is sending, the card\'s Save is off too, and a Save tap sends nothing',
    P16.held.length === 1 && c16[1].save.disabled === true && c16[1].copy.disabled === true && (c16[1].save.onclick(), P16.saveCalls().length === 1), [P16.held.length, c16[1].save.disabled, P16.saveCalls().length]);
  P16.held[0](); await settle();
  var c16b = P16.cards();
  check('...when the copy lands both work again', c16b[1].save.disabled === false && c16b[1].copy.disabled === false, [c16b[1].save.disabled, c16b[1].copy.disabled]);
  c16b[0].save.onclick(); await settle();
  check('...and while the card\'s Save is sending, Copy setup and the list are off, and a Copy tap asks nothing and sends nothing',
    P16.held.length === 2 && c16b[0].copy.disabled === true && c16b[0].select.disabled === true && c16b[0].save.disabled === true && (c16b[0].copy.onclick(), P16.asks.length === 1 && P16.saveCalls().length === 2),
    [P16.held.length, c16b[0].copy.disabled, c16b[0].save.disabled, P16.asks.length, P16.saveCalls().length]);
  P16.held[1](); await settle();
  check('...and after that Save lands, Copy setup works again', P16.cards()[0].copy.disabled === false && P16.cards()[0].save.disabled === false);
  var P17 = await reusePage(worker(TWO, { status: 'paused' })), c17 = P17.cards();
  c17[0].save.onclick(); await settle();
  check('...a paused host: after a Save lands, Copy setup stays off (the gate gives back only what was on)', c17[0].copy.disabled === true && c17[0].select.disabled === true, [c17[0].copy.disabled]);

  /* fix 2 after review (1 Dec 2026): a synchronous throw never leaves the card gate shut; Save clears an old copy error */
  var P18 = await reusePage(worker(TWO)), c18 = P18.cards();
  P18.vpAsk = function () { throw new Error('vp-ask broke'); };
  try { c18[1].copy.onclick(); } catch (e) { print('  (the tap threw: ' + e.message + ')'); } await settle();
  check('SYNC THROW: vpAsk throwing inside Copy setup frees the gate (Save, Copy setup and the list work again), says so, sends nothing',
    c18[1].save.disabled === false && c18[1].copy.disabled === false && c18[1].select.disabled === false && P18.saveCalls().length === 0
    && c18[1].copyMsg.textContent === 'That did not open. Reload the page and try again.' && c18[1].copyMsg.className === 'msg bad',
    [c18[1].save.disabled, c18[1].copy.disabled, c18[1].select.disabled, c18[1].copyMsg.textContent]);
  var P19 = await reusePage(worker(TWO)); P19.answerAsk = true; var c19 = P19.cards();
  P19.VP.getClient = function () { throw new Error('client broke'); };
  try { c19[1].copy.onclick(); } catch (e) { print('  (the tap threw: ' + e.message + ')'); } await settle();
  check('SYNC THROW: VP.getClient throwing inside a copy\'s save is the connection words under Copy setup, and the gate is free',
    c19[1].copyMsg.textContent === 'Something went wrong. Please check your connection and try again.' && c19[1].save.disabled === false && c19[1].copy.disabled === false && c19[1].select.disabled === false,
    [c19[1].copyMsg.textContent, c19[1].save.disabled, c19[1].copy.disabled]);
  try { c19[0].save.onclick(); } catch (e) { print('  (the tap threw: ' + e.message + ')'); } await settle();
  check('...and inside the card\'s Save: the connection words under Save, and Save and Copy setup work again',
    c19[0].cardMsg.textContent === 'Something went wrong. Please check your connection and try again.' && c19[0].save.disabled === false && c19[0].copy.disabled === false,
    [c19[0].cardMsg.textContent, c19[0].save.disabled, c19[0].copy.disabled]);
  var P20 = await reusePage(worker(TWO, { saveFault: { status: 400, body: { error: 'COPY-ERR' } } })); P20.answerAsk = true; var c20 = P20.cards();
  c20[1].copy.onclick(); await settle();
  var copyErrShown = c20[1].copyMsg.textContent === 'COPY-ERR';
  c20[1].save.onclick(); await settle();
  check('A LATER SAVE CLEARS AN OLD COPY ERROR: the copy\'s words under Copy setup go on the Save tap, and only Save\'s own answer shows',
    copyErrShown && c20[1].copyMsg.textContent === '' && c20[1].copyMsg.className === 'msg' && c20[1].cardMsg.textContent === 'COPY-ERR' && c20[1].cardMsg.className === 'msg bad',
    [copyErrShown, c20[1].copyMsg.textContent, c20[1].cardMsg.textContent]);

  var ODD = '<img src=x onerror=alert(1)> & "Bob\'s" Bar';
  var P12 = await reusePage(worker([vRow(L1, ODD, ['trivia'], [], 4, null), TWO[1]])); var c12 = P12.cards();
  c12[1].copy.onclick(); await settle();
  check('ESCAPING: a venue name with markup is shown in the list as plain text (textContent, never HTML)', c12[1].options[0].text === ODD && c12[1].options[0].html === false, c12[1].options);
  check('...and asked about as plain text (vpAsk writes the question with textContent)', P12.asks[0] && P12.asks[0].m.indexOf('Copy the games and nights from ' + ODD + '?') === 0
    && /h\.textContent = title;/.test(rd('venueplay/app/vp-ask.js')) && /p\.textContent = detail;/.test(rd('venueplay/app/vp-ask.js')));
  check('the page loads vp-ask.js, calls no native confirm(), and still writes no HTML', PLAN.indexOf('<script src="/app/vp-ask.js"></script>') > 0 && !/[^.\w]confirm\(|alert\(|prompt\(/.test(PLAN.replace(/\/\*[\s\S]*?\*\//g, '')) && !/innerHTML/.test(PLAN));
  check('there is ONE venue save call in the page (Save and Copy setup share it)', (PLAN.match(/"\/host-plan\/venue-save"/g) || []).length === 1);
  var API = rd('venueplay-backend/worker/venueplay-api-FULL.js'), vs = lift(API, 'vphVenueSave');
  check('the real Worker changes the team count ONLY when team_count is sent (so a copy without it leaves the bill alone)',
    /if \(b\.team_count !== undefined\) \{\n    const want = vphTeams\(b\.team_count\);/.test(vs) && vs.indexOf('Object.assign(patch, vphTeamChange(link, want));') > 0);
  check('no em dash and lowercase venueplay in the new words', !/—/.test(PLAN) && !/VenuePlay|Venueplay/.test(PLAN.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
function text0(n) { return (n.textContent || '') + n.children.map(text0).join(' '); }
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
