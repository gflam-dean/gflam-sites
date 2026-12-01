/* FORM STEP TRACKING on the offer page's no-card start and the home page's card form (Jobs row 653, monthly audit 1 Dec 2026 fix 3).
   app/vp-start.js and the home page's step block RUN in a fake browser beside the REAL app/vp-track.js, with vpTrack (GA4) caught:
   each step goes out once, in order, never twice on a double tap or a retry, carries nothing typed, and a blocked, missing, throwing
   or offline tracker never stops the form. Run from the repo root:  jsc tools/test-start-step-tracking.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var START = readFile('venueplay/app/vp-start.js'), TRACK = readFile('venueplay/app/vp-track.js'), GA = readFile('venueplay/app/vp-analytics.js');
var IDX = readFile('venueplay/index.html'), NSW = readFile('venueplay/nsw.html');
function settle() { for (var i = 0; i < 20; i++) drainMicrotasks(); }

/* What a person types: every one of these must stay out of every event. */
var TYPED = { venue: 'Kirra Beach Hotel', postcode: '4225', name: 'Kim Nguyen', mobile: '0412 345 678', email: 'kim@kirrabeach.com.au' };
var PII = ['Kirra', 'Kim', '4225', '0412', '345 678', '345678', 'kirrabeach', '@'];

function fakeEl(id) {
  /* Listeners added with capture (true) run first, as a real browser runs an ancestor's capture listener before the box's own. */
  return { id: id, value: '', hidden: false, checked: false, textContent: '', disabled: false, L: {}, C: {}, attrs: {},
    addEventListener: function (t, f, cap) { var m = cap === true ? this.C : this.L; (m[t] = m[t] || []).push(f); },
    fire: function (t, ev) { (this.L[t] || []).slice().forEach(function (f) { f(ev || { preventDefault: function () {} }); }); },
    capture: function (t, ev) { (this.C[t] || []).slice().forEach(function (f) { f(ev || { preventDefault: function () {} }); }); },
    focus: function () {}, scrollIntoView: function () {}, setAttribute: function (k, v) { this.attrs[k] = v; }, getAttribute: function (k) { return this.attrs[k]; },
    classList: { toggle: function () {}, add: function () {}, remove: function () {} }, closest: function () { return null; }, appendChild: function () {},
    parentNode: { hidden: false } };
}

/* o.track: load the real vp-track.js (default true). o.ga: 'catch' | 'throw' | 'none'. o.trackFetch: 'ok' | 'reject' | 'throw'.
   o.stepThrows: replace vpTrackStep/vpTrackWatchForm with throwing ones. o.begin / o.verify: the Worker's answers, in turn. */
function page(o) {
  o = o || {};
  var ga = [], tracked = [], posted = [], timers = [], store = {}, docL = {}, winL = {}, els = {};
  ['st-form', 'st-code', 'st-done', 'st-held', 'st-go', 'st-check', 'st-err', 'st-cerr', 'st-end', 'st-find', 'st-venue', 'st-postcode', 'st-name',
    'st-mobile', 'st-email', 'st-website', 'st-kind-pub', 'st-kind-club', 'st-c1', 'st-c2', 'st-c3', 'st-c4', 'st-c5', 'st-c6', 'st-tvcode', 'st-tvline', 'st-open',
    'st-held-words', 'st-resend', 'st-change'].forEach(function (id) { els[id] = fakeEl(id); });
  els['st-code'].hidden = els['st-done'].hidden = els['st-held'].hidden = true;
  var doc = { readyState: 'complete', cookie: '', referrer: '', visibilityState: 'visible', head: { appendChild: function () {} },
    getElementById: function (id) { return els[id] || null; },
    querySelector: function (q) { if (/venue-kind/.test(q)) return els['st-kind-pub'].checked ? { value: 'pub' } : null; return null; },
    createElement: function () { return fakeEl(''); },
    addEventListener: function (t, f) { (docL[t] = docL[t] || []).push(f); }, removeEventListener: function () {}, dispatchEvent: function () { return true; } };
  var begins = (o.begin || [{ ok: true, start_id: 'st_1' }]).slice(), verifies = (o.verify || [{ ok: true, outcome: 'made', venue: 'x', tv_code: 'ABC123', go_url: '/app' }]).slice();
  function answer(j) { return Promise.resolve({ status: j._s || 200, json: function () { return Promise.resolve(j); } }); }
  var win = { document: doc, location: { pathname: '/offer-dec', protocol: 'https:', search: '', host: 'venueplay.com.au', hostname: 'venueplay.com.au' },
    navigator: { doNotTrack: o.dnt ? '1' : null, webdriver: false, userAgent: 'Mozilla/5.0 (iPhone)', sendBeacon: function (u, b) { tracked.push(JSON.parse(b.__text)); return true; } },
    sessionStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } },
    localStorage: { getItem: function () { return null; }, setItem: function () {} },
    crypto: { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; } },
    URL: function (u) { this.hostname = ''; }, Blob: function (parts) { this.__text = parts[0]; },
    CustomEvent: function (t, d) { this.type = t; this.detail = d && d.detail; },
    VP_OFFER: { month: 'December' },
    setTimeout: function (f) { timers.push(f); return timers.length; }, clearTimeout: function (i) { timers[i - 1] = null; },
    addEventListener: function (t, f) { (winL[t] = winL[t] || []).push(f); },
    fetch: function (u, opts) {
      if (/\/track$/.test(u)) {
        if (o.trackFetch === 'throw') throw new Error('blocked by the browser');
        if (o.trackFetch === 'reject') return Promise.reject(new Error('offline'));
        tracked.push(JSON.parse(opts.body)); return answer({ ok: true });
      }
      posted.push({ url: u, body: opts && opts.body ? JSON.parse(opts.body) : null });
      if (/\/start\/begin$/.test(u)) return answer(begins.length > 1 ? begins.shift() : begins[0]);
      if (/\/start\/verify$/.test(u)) return answer(verifies.length > 1 ? verifies.shift() : verifies[0]);
      return answer({});
    } };
  win.window = win;
  if (o.ga !== 'none') win.vpTrack = o.ga === 'throw' ? function () { throw new Error('ga blocked'); } : function (n, p) { ga.push({ n: n, p: p }); };
  win.VPFreeAccountEnquiry = function (d) { win.__enquiry = d; };
  if (o.track !== false) new Function('window', 'document', TRACK + '\n').call(win, win, doc);
  if (o.stepThrows) {
    win.vpTrackStep = function () { throw new Error('tracker broken'); };
    win.vpTrackWatchForm = function () { throw new Error('tracker broken'); };
  }
  new Function(START + '\n').call(win);
  var P = {
    win: win, els: els, ga: ga, posted: posted,
    run: function () { var t = timers.slice(); timers.length = 0; t.forEach(function (f) { if (f) f(); }); },
    type: function (id, v) { var inForm = /^st-(find|venue|postcode|name|mobile|email)$/.test(id); els[id].value = v; if (inForm) els['st-form'].capture('input'); els[id].fire('input'); if (inForm) els['st-form'].fire('input'); },
    fill: function () { P.type('st-venue', TYPED.venue); P.type('st-postcode', TYPED.postcode); els['st-kind-pub'].checked = true; P.type('st-name', TYPED.name); P.type('st-mobile', TYPED.mobile); P.type('st-email', TYPED.email); },
    submit: function () { els['st-form'].fire('submit'); },
    code: function () { for (var i = 1; i <= 6; i++) els['st-c' + i].value = String(i); els['st-code'].fire('submit'); },
    leave: function () { (winL.pagehide || []).forEach(function (f) { f({}); }); },
    steps: function () { P.run(); var out = []; tracked.forEach(function (b) { b.events.forEach(function (e) { out.push(e.e); }); }); return out; },
    stepEvents: function () { P.run(); var out = []; tracked.forEach(function (b) { b.events.forEach(function (e) { out.push(e); }); }); return out; },
    tracked: tracked,
    gaNames: function () { return ga.map(function (x) { return x.n; }); },
    shown: function () { return ['st-form', 'st-code', 'st-done', 'st-held'].filter(function (id) { return !els[id].hidden; }).join(); }
  };
  return P;
}
function count(a, x) { return a.filter(function (y) { return y === x; }).length; }
function only(a, names) { return a.filter(function (x) { return names.indexOf(x) >= 0; }); }
var FUNNEL = ['form_started', 'field_venue', 'field_first_name', 'field_contact', 'form_sent', 'account_made', 'form_abandon'];

section('1. the offer page start: each step once, in order');
var a = page();
a.fill(); a.submit(); settle(); a.code(); settle();
check('the start reached the done screen', a.shown() === 'st-done', a.shown());
check('GA gets start_submit, start_code_sent, start_signed_in, in that order, once each', a.gaNames().join() === 'start_submit,start_code_sent,start_signed_in', a.gaNames());
check('each GA step says the month and form "nocard" and nothing else', a.ga.every(function (x) { return JSON.stringify(x.p) === '{"offer":"december","form":"nocard"}'; }), a.ga);
var s1 = a.steps();
check('the first-party steps go form_started, field_venue, field_first_name, field_contact, form_sent, account_made',
  only(s1, FUNNEL).join() === 'form_started,field_venue,field_first_name,field_contact,form_sent,account_made', s1);
check('field_contact once although the mobile and the email both count as contact', count(s1, 'field_contact') === 1, s1);
check('start_submit goes before the Worker is asked (a slow or failed answer still counts the press)', (function () {
  var b = page({ begin: [{ ok: false, error: 'x', _s: 500 }] }); b.fill(); b.submit(); return b.gaNames().join() === 'start_submit' && b.posted.length === 1; })());
check('start_code_sent waits for the Worker to say the code went', (function () {
  var b = page(); b.fill(); b.submit(); var before = b.gaNames().join(); settle(); return before === 'start_submit' && b.gaNames().join() === 'start_submit,start_code_sent'; })());
a.leave();
check('leaving after the form was sent is not an abandon', count(a.steps(), 'form_abandon') === 0, a.steps());

section('2. never twice');
var d = page();
d.fill(); d.submit(); d.submit(); d.submit(); settle();
check('three taps on the button: one /start/begin and one start_submit', d.posted.filter(function (p) { return /begin$/.test(p.url); }).length === 1 && count(d.gaNames(), 'start_submit') === 1, d.gaNames());
d.code(); d.code(); settle(); d.code(); settle();
check('the code sent three times: start_signed_in once, account_made once', count(d.gaNames(), 'start_signed_in') === 1 && count(d.steps(), 'account_made') === 1, d.gaNames());
var r = page({ begin: [{ ok: false, error: 'Enter your mobile.', field: 'mobile', _s: 400 }, { ok: true, start_id: 'st_2' }] });
r.fill(); r.submit(); settle(); r.submit(); settle();
check('a refused send then a second press: two posts, still one start_submit and one form_sent', r.posted.length === 2 && count(r.gaNames(), 'start_submit') === 1 && count(r.steps(), 'form_sent') === 1, [r.posted.length, r.gaNames()]);
check('and the code screen after the second press', r.shown() === 'st-code' && r.gaNames().join() === 'start_submit,start_code_sent', r.gaNames());
var t = page(); t.type('st-name', 'K'); t.type('st-name', 'Ki'); t.type('st-name', 'Kim'); t.type('st-mobile', '04');
check('typing in a box many times: form_started once and field_first_name once', count(t.steps(), 'form_started') === 1 && count(t.steps(), 'field_first_name') === 1, t.steps());

section('3. nothing typed goes anywhere');
var all = JSON.stringify(a.ga) + JSON.stringify(a.tracked) + JSON.stringify(d.tracked) + JSON.stringify(r.tracked);
check('no venue, postcode, name, mobile or email in any GA step or first-party batch', PII.every(function (x) { return all.indexOf(x) < 0; }), PII.filter(function (x) { return all.indexOf(x) >= 0; }));
check('the first-party steps carry no props of their own (form_abandon only names the box)', a.stepEvents().every(function (e) { return e.e === 'form_abandon' || JSON.stringify(e.p) === '{}'; }), a.stepEvents());
check('the form still sends the Worker exactly what it always did (the five boxes, pub or club, the honeypot, Turnstile)', (function () {
  var b = a.posted.filter(function (p) { return /begin$/.test(p.url); })[0].body;
  return Object.keys(b).sort().join() === 'email,kind,mobile,name,postcode,turnstile,venue,website' && b.mobile === TYPED.mobile; })(), a.posted[0]);
var ab = page(); ab.type('st-venue', TYPED.venue); ab.type('st-name', TYPED.name); ab.leave();
var abEv = ab.stepEvents().filter(function (e) { return e.e === 'form_abandon'; });
check('leaving half way sends one form_abandon naming the last box (first_name), never what was in it', abEv.length === 1 && abEv[0].p.field === 'first_name' && JSON.stringify(abEv).indexOf('Kim') < 0, abEv);
var held = page({ verify: [{ ok: true, outcome: 'held', message: 'Thanks' }] }); held.fill(); held.submit(); settle(); held.code(); settle();
check('a held start (the code passed, no account made) is not counted as signed in', held.shown() === 'st-held' && held.gaNames().join() === 'start_submit,start_code_sent' && count(held.steps(), 'account_made') === 0, held.gaNames());
var off = page({ begin: [{ off: true, ok: false }] }); off.fill(); off.submit(); settle();
check('the start switched off: start_submit then the Talk to us form, no start_code_sent', off.gaNames().join() === 'start_submit' && off.win.__enquiry && off.win.__enquiry.venue === TYPED.venue, off.gaNames());
var dnt = page({ dnt: true }); dnt.fill(); dnt.submit(); settle();
check('Do Not Track: the first-party tracker sends nothing at all, and the form still works', dnt.tracked.length === 0 && dnt.shown() === 'st-code', dnt.tracked);

section('4. a blocked, missing, throwing or offline tracker never stops the form');
[['both trackers missing (blocked by an ad blocker)', { track: false, ga: 'none' }],
 ['vpTrack throws', { ga: 'throw' }],
 ['vpTrackStep and vpTrackWatchForm throw', { stepThrows: true }],
 ['the /track send throws in fetch', { trackFetch: 'throw' }],
 ['the /track send fails (offline)', { trackFetch: 'reject' }]].forEach(function (c) {
  var p, threw = '';
  try { p = page(c[1]); p.fill(); p.submit(); settle(); p.run(); p.code(); settle(); p.run(); p.leave(); settle(); } catch (e) { threw = String(e); }
  check(c[0] + ': no error, the code was asked for and checked, the done screen shows',
    !threw && p.posted.filter(function (x) { return /begin$/.test(x.url); }).length === 1 && p.posted.filter(function (x) { return /verify$/.test(x.url); }).length === 1 && p.shown() === 'st-done', threw || (p && p.shown()));
});

section('5. the names are ones the trackers keep');
var gaList = /var TRACK_EVENTS = \{([^}]+)\}/.exec(GA)[1], gaParams = /var TRACK_PARAMS = \{([^}]+)\}/.exec(GA)[1];
['start_submit', 'start_code_sent', 'start_signed_in'].forEach(function (n) { check(n + ' is on vp-analytics.js TRACK_EVENTS', new RegExp('\\b' + n + ':').test(gaList)); });
check('offer and form are on TRACK_PARAMS', /\boffer:/.test(gaParams) && /\bform:/.test(gaParams), gaParams);
var steps = new Function('var w = {document: null, navigator: {}, location: {}}; w.window = w; (function(window){' + TRACK + '\n}).call(w, w); return w.__vpTrackSteps;')();
var used = ((START.match(/(?:step|mark)\("([a-z_]+)"(?:, "([a-z_]+)")?\)/g) || []).join(' ').match(/[a-z_]{4,}/g) || []).filter(function (x) { return !/^(step|mark|start_)/.test(x) || x === 'start_x'; });
check('every first-party step vp-start.js sends is on vp-track.js STEPS', used.length >= 3 && used.every(function (x) { return steps.indexOf(x) >= 0; }), used);
var wmap = ((/vpTrackWatchForm\(\{([^}]+)\}\)/.exec(START) || ['', ''])[1].match(/: "([a-z_]+)"/g) || []).map(function (x) { return 'field_' + x.slice(3, -1); });
check('every box name the offer form watches makes a field_ step the tracker keeps', wmap.length >= 3 && wmap.every(function (x) { return steps.indexOf(x) >= 0; }), wmap);

section('6. the real vp-analytics.js keeps form and drops typed text');
function gaRun() {
  var human = [], win = { navigator: { webdriver: false, userAgent: 'Mozilla/5.0 (iPhone) Safari' }, location: { pathname: '/offer-dec', host: 'venueplay.com.au', hostname: 'venueplay.com.au', search: '' },
    localStorage: { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} } };
  win.addEventListener = function (t, f) { human.push(f); }; win.removeEventListener = function () {}; win.window = win;
  var doc = { head: { appendChild: function () {} }, createElement: function () { return {}; }, addEventListener: function () {} };
  new Function('window', 'document', 'navigator', 'location', 'localStorage', GA)(win, doc, win.navigator, win.location, win.localStorage);
  human.slice().forEach(function (h) { h({ type: 'pointermove' }); });
  return win;
}
var g = gaRun();
g.vpTrack('start_code_sent', { offer: 'december', form: 'nocard' });
var last = g.dataLayer[g.dataLayer.length - 1];
check('start_code_sent goes to GA with page_path, offer and form', last[0] === 'event' && last[1] === 'start_code_sent' && JSON.stringify(last[2]) === '{"page_path":"/offer-dec","offer":"december","form":"nocard"}', last && last[2]);
g.vpTrack('start_signed_in', { form: TYPED.email, offer: TYPED.name });
last = g.dataLayer[g.dataLayer.length - 1];
check('an email or a name put in form or offer is dropped', JSON.stringify(last[2]) === '{"page_path":"/offer-dec"}', last[2]);

section('7. the home page card form');
var HB = /<script>\n(\/\* HOME FORM STEPS[\s\S]*?)<\/script>/.exec(IDX);
check('index.html has the HOME FORM STEPS block', !!HB);
HB = HB ? HB[1] : '';
function home(o) {
  o = o || {};
  var tracked = [], timers = [], store = {}, winL = {}, els = {}, rowName = fakeEl('');
  ['vp-form', 'vp-name', 'vp-email', 'vp-mobile'].forEach(function (id) { els[id] = fakeEl(id); });
  var doc = { readyState: 'complete', cookie: '', referrer: '', visibilityState: 'visible',
    getElementById: function (id) { return els[id] || (id && id === rowName.id ? rowName : null); },
    querySelector: function (q) { return q === '#vp-venue-list .v-name' ? rowName : null; }, addEventListener: function () {}, removeEventListener: function () {} };
  var win = { document: doc, location: { pathname: '/', protocol: 'https:', search: '' },
    navigator: { doNotTrack: null, webdriver: false, userAgent: 'Mozilla/5.0 (iPhone)', sendBeacon: function (u, b) { tracked.push(JSON.parse(b.__text)); return true; } },
    sessionStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } },
    localStorage: { getItem: function () { return null; }, setItem: function () {} },
    crypto: { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = i; return a; } },
    URL: function () { this.hostname = ''; }, Blob: function (p) { this.__text = p[0]; },
    setTimeout: function (f) { timers.push(f); return timers.length; }, clearTimeout: function (i) { timers[i - 1] = null; },
    addEventListener: function (t, f) { (winL[t] = winL[t] || []).push(f); },
    fetch: function (u, opts) { if (o.trackFetch === 'throw') throw new Error('blocked'); tracked.push(JSON.parse(opts.body)); return Promise.resolve({}); } };
  win.window = win;
  if (o.track !== false) new Function('window', 'document', TRACK + '\n').call(win, win, doc);
  if (o.stepThrows) { win.vpTrackStep = function () { throw new Error('x'); }; win.vpTrackWatchForm = function () { throw new Error('x'); }; }
  new Function('window', 'document', HB).call(win, win, doc);
  var H = { win: win, rowName: rowName,
    type: function (e, v) { e.value = v; els['vp-form'].capture('input'); e.fire('input'); els['vp-form'].fire('input'); },
    els: els, leave: function () { (winL.pagehide || []).forEach(function (f) { f({}); }); },
    stepEvents: function () { var t = timers.slice(); timers.length = 0; t.forEach(function (f) { if (f) f(); }); var out = []; tracked.forEach(function (b) { b.events.forEach(function (e) { out.push(e); }); }); return out; } };
  H.steps = function () { return H.stepEvents().map(function (e) { return e.e; }); };
  return H;
}
var h = home();
check('the first venue name box gets an id so it can be named', h.rowName.id === 'vp-venue-1', h.rowName.id);
h.type(h.els['vp-name'], TYPED.name); h.type(h.els['vp-email'], TYPED.email); h.type(h.els['vp-mobile'], TYPED.mobile); h.type(h.rowName, TYPED.venue);
var hfs = h.win.vpHomeFormStep || function () {}; hfs('form_sent'); hfs('form_sent');
var hs = h.steps();
check('home: form_started, field_first_name, field_contact, field_venue, form_sent, each once and in order',
  only(hs, FUNNEL).join() === 'form_started,field_first_name,field_contact,field_venue,form_sent', hs);
h.leave();
check('home: leaving after form_sent is not an abandon', count(h.steps(), 'form_abandon') === 0);
check('home: nothing typed in any batch', (function () { var s = JSON.stringify(h.stepEvents()) + JSON.stringify(hs); return PII.every(function (x) { return s.indexOf(x) < 0; }); })());
var h2 = home(); h2.type(h2.els['vp-name'], TYPED.name); h2.type(h2.els['vp-mobile'], TYPED.mobile); h2.leave();
var h2a = h2.stepEvents().filter(function (e) { return e.e === 'form_abandon'; });
check('home: leaving half way: one form_abandon naming contact, nothing typed', h2a.length === 1 && h2a[0].p.field === 'contact' && JSON.stringify(h2a).indexOf('0412') < 0, h2a);
[['home: no tracker at all', { track: false }], ['home: the tracker throws', { stepThrows: true }], ['home: the send throws', { trackFetch: 'throw' }]].forEach(function (c) {
  var threw = '';
  try { var x = home(c[1]); x.type(x.els['vp-name'], 'K'); if (x.win.vpHomeFormStep) x.win.vpHomeFormStep('form_sent'); x.leave(); x.stepEvents(); } catch (e) { threw = String(e); }
  check(c[0] + ': no error reaches the page', !threw, threw);
});
var CLICK = IDX.slice(IDX.indexOf("submitBtn.addEventListener('click'"), IDX.indexOf("/* ---------- Embedded checkout: mount"));
var iSent = CLICK.indexOf("window.vpHomeFormStep('form_sent')"), iFetch = CLICK.indexOf("fetch(VP_WORKER + '/checkout'"), iLastReturn = CLICK.lastIndexOf('return; }', iFetch);
check('home: form_sent is called after the last check that can stop the press and before the card form is asked for', iSent > iLastReturn && iSent < iFetch && iLastReturn > 0, [iLastReturn, iSent, iFetch]);
check('home: that call is wrapped so it can never stop the press', /try \{ if \(typeof window\.vpHomeFormStep === 'function'\) window\.vpHomeFormStep\('form_sent'\); \} catch \(e\) \{\}/.test(CLICK));
check('home: the step block sits after the form script (the venue row exists) and the page loads vp-track.js before both', IDX.indexOf('HOME FORM STEPS') > IDX.indexOf("addVenueRow(); // start with one venue") && IDX.indexOf('<script src="/app/vp-track.js">') < IDX.indexOf("addVenueRow(); // start with one venue"));
check('home: still never calls the GA offer events (vpTrack)', !/\bvpTrack\s*\(/.test(IDX));
check('home: watches its three boxes and the first venue name', /vpTrackWatchForm\(\{ 'vp-name': 'first_name', 'vp-email': 'contact', 'vp-mobile': 'contact', 'vp-venue-1': 'venue' \}\)/.test(HB));

section('8. nothing new on screen');
check('vp-start.js: the step code writes no words (no textContent or innerHTML in it)', (function () {
  var blk = START.slice(START.indexOf('/* ---- funnel steps'), START.indexOf('/* ---- Cloudflare Turnstile'));
  return blk.length > 200 && !/textContent|innerHTML|\$\s*\d/.test(blk); })());
check('the home step block writes no words and no price', HB.length > 200 && !/textContent|innerHTML|\$\s*\d/.test(HB.replace(/\/\*[\s\S]*?\*\//g, '')));
check('nsw.html loads vp-analytics.js and vp-track.js before vp-start.js', NSW.indexOf('/app/vp-analytics.js') < NSW.indexOf('/app/vp-start.js') && NSW.indexOf('/app/vp-track.js') < NSW.indexOf('/app/vp-start.js'));
check('no em dash in the new code', START.indexOf('—') < 0 && HB.indexOf('—') < 0);

settle();
print(''); print(bad ? (bad + ' FAILED of ' + ran + ' checks') : ('ALL ' + ran + ' CHECKS PASSED'));
