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
  check('... and the page itself, never an error ("No venues on your host plan yet")', /No venues on your host plan yet\. We add them with you\./.test(q1.body) && !/not available|went wrong/.test(q1.body + q1.sub), q1.body.slice(0, 300));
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
  check('it never says the host account is ready or that we set up their first venue, and says we will be in touch about their venues and nights',
    !/account is ready/i.test(SIGNUP) && !/set up your first venue/.test(SIGNUP) && /We&rsquo;ll be in touch about your venues and nights\./.test(SIGNUP));
  check('no em dash and lowercase venueplay in every new word', !/—|&mdash;/.test(HW + SIGNUP.match(/<div id="hMade"[\s\S]*?<\/div>\s*<\/div>/)[0]) &&
    !/VenuePlay|Venueplay/.test(HW.replace(/\/\*[\s\S]*?\*\//g, '') + (BILLING.match(/<p class="lede" id="hostPlanLine"[^\n]*/) || [''])[0]));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
function text0(n) { return (n.textContent || '') + n.children.map(text0).join(' '); }
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
