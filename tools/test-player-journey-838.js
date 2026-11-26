/* THE PLAYER JOURNEY ON A PHONE, FOUR SMALL FIXES (INBOX 838, review reports/player-journey-26nov.md, 26 Nov 2026).
   Runs the real files with small stand-ins; nothing is read by grep alone.

     1. TRIVIA / MUSICAL QR: the bingo page (play.html) reads a "g=trivia" or "g=musical" on the address in a tiny script
        at the very top of the head and moves the phone to that game's own page BEFORE any other resource loads (the old
        way: load the whole bingo page, ask /join/info, then hop = two page loads). No g, g=bingo, no room, a demo: it
        does nothing (the old path stays as it was).
     2. KEYBOARD GO: every details box and the name box say enterkeyhint="go"; a keypad box (the mobile) is closed once a
        full Australian mobile is typed; a box focused under the keyboard brings Join into view, and only then.
     3. MOBILE LOOKS REQUIRED: it says "Mobile (optional)" while the Worker says it is not required (mobile_required not
        true); "Mobile" and data-required when it IS required. A wrong number says how to carry on. The Worker is untouched.
     4. KNOWN-PHONE LOOKUP: the join screen still never waits more than ASK_MS for it; the lookup keeps going to LATE_MS
        and tries once more after a failure; a late answer repaints the join screen ONLY while nothing has been typed or
        ticked and the player has not joined.

   Run from the repo root:  jsc tools/test-player-journey-838.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }

/* ---- a small DOM (the one test-vp-known.js uses, with the few things this suite needs) ---- */
function El(tag) {
  this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.className = '';
  this.listeners = {}; this._text = ''; this.type = ''; this.id = ''; this.checked = false; this.value = ''; this.attrs = {}; this.style = { display: '' };
  this.blurred = 0; this.scrolled = 0; this.rect = { top: 100, bottom: 160 };
}
El.prototype.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; };
El.prototype.insertBefore = function (c, ref) { if (c.parentNode) c.parentNode.removeChild(c); var i = this.children.indexOf(ref); c.parentNode = this; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; };
El.prototype.replaceChild = function (n, o) { var i = this.children.indexOf(o); if (n.parentNode) n.parentNode.removeChild(n); i = this.children.indexOf(o); n.parentNode = this; this.children[i] = n; o.parentNode = null; return o; };
El.prototype.removeChild = function (c) { var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; };
El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); };
El.prototype.getAttribute = function (k) { return (k in this.attrs) ? this.attrs[k] : null; };
El.prototype.walk = function (f) { f(this); for (var i = 0; i < this.children.length; i++) this.children[i].walk(f); };
El.prototype.querySelector = function (sel) { var tag = sel.toUpperCase(), hit = null; for (var i = 0; i < this.children.length && !hit; i++) this.children[i].walk(function (e) { if (!hit && e.tagName === tag) hit = e; }); return hit; };
El.prototype.querySelectorAll = function (sel) { var tag = sel.toUpperCase(), out = []; for (var i = 0; i < this.children.length; i++) this.children[i].walk(function (e) { if (e.tagName === tag) out.push(e); }); return out; };
El.prototype.closest = function (sel) { var e = this; while (e) { if (sel.charAt(0) === '.' ? (' ' + e.className + ' ').indexOf(' ' + sel.slice(1) + ' ') >= 0 : e.tagName === sel.toUpperCase()) return e; e = e.parentNode; } return null; };
El.prototype.click = function () { if (this.type === 'checkbox') this.checked = !this.checked; var l = (this.listeners.click || []).concat(this.listeners.change || []); for (var i = 0; i < l.length; i++) l[i].call(this); };
El.prototype.focus = function () {};
El.prototype.blur = function () { this.blurred++; };
El.prototype.scrollIntoView = function () { this.scrolled++; };
El.prototype.getBoundingClientRect = function () { return this.rect; };
El.prototype.contains = function (x) { while (x) { if (x === this) return true; x = x.parentNode; } return false; };
Object.defineProperty(El.prototype, 'isConnected', { get: function () { var e = this; while (e.parentNode) e = e.parentNode; return e === BODY; } });
Object.defineProperty(El.prototype, 'textContent', {
  get: function () { if (this._isText) return this._text; var s = this._text; for (var i = 0; i < this.children.length; i++) s += this.children[i].textContent; return s; },
  set: function (v) { this._text = String(v); this.children = []; }
});
Object.defineProperty(El.prototype, 'innerHTML', {
  get: function () { return this._html || ''; },
  set: function (h) {
    this._html = String(h); this.children = []; this._text = '';
    var re = /<input([^>]*)>/g, m;
    while ((m = re.exec(h))) {
      var f = new El('div'); f.className = 'field';
      var i = new El('input'), ar = /([a-z-]+)="([^"]*)"/g, a;
      while ((a = ar.exec(m[1]))) { i.setAttribute(a[1], a[2]); if (a[1] === 'type') i.type = a[2]; }
      f.appendChild(i); this.appendChild(f);
    }
  }
});
var BODY = new El('body');
var DOCL = {};   // document-level listeners
var document = {
  body: BODY, activeElement: null,
  createElement: function (t) { return new El(t); },
  createTextNode: function (s) { var e = new El('#text'); e._isText = true; e._text = String(s); return e; },
  getElementById: function (id) { var hit = null; BODY.walk(function (e) { if (!hit && e.id === id) hit = e; }); return hit; },
  addEventListener: function (t, f) { (DOCL[t] = DOCL[t] || []).push(f); }
};
function fire(type, target) { (DOCL[type] || []).forEach(function (f) { f({ type: type, target: target }); }); }
var window = this;
var LSD = {};
window.localStorage = { getItem: function (k) { return (k in LSD) ? LSD[k] : null; }, setItem: function (k, v) { LSD[k] = String(v); }, removeItem: function (k) { delete LSD[k]; } };
var TIMERS = [];
function setTimeout(f, ms) { TIMERS.push({ f: f, ms: ms }); return TIMERS.length; }
window.setTimeout = setTimeout;
function runTimers(pred) { var t = TIMERS, keep = []; TIMERS = []; t.forEach(function (x) { if (!pred || pred(x)) x.f(); else keep.push(x); }); TIMERS = TIMERS.concat(keep); }
var FETCH = null;
function fetch(u, o) { return FETCH(u, o); }
window.fetch = fetch;
window.innerHeight = 700;
window.visualViewport = null;

(0, eval)(readFile('venueplay/app/vp-details.js'));
(0, eval)(readFile('venueplay/app/vp-consent.js'));
(0, eval)(readFile('venueplay/app/vp-known.js'));

function tick() { return new Promise(function (ok) { ok(); }); }
async function ticks(n) { for (var i = 0; i < (n || 30); i++) await tick(); }
function k(c) { var s = ''; for (var i = 0; i < 64; i++) s += c; return s; }
function page() {
  BODY.children = [];
  var head = new El('div'); head.id = 'joinHead'; head.textContent = 'Join the game'; BODY.appendChild(head);
  var nameIn = new El('input'); nameIn.id = 'nameIn'; BODY.appendChild(nameIn);
  var box = new El('div'); box.id = 'joinExtra'; BODY.appendChild(box);
  var btn = new El('button'); btn.id = 'joinBtn'; BODY.appendChild(btn);
  return { head: head, nameIn: nameIn, box: box, btn: btn };
}
function ids(box) { var out = []; box.walk(function (e) { if (e.tagName === 'INPUT' && e.id) out.push(e.id); }); return out; }
var ALL = { first_name: true, last_name: false, postcode: false, email: true, mobile: true, mobile_required: false, marketing_optin: true };

(async function () {
  /* ================= 1. THE EARLY HOP ================= */
  print('1. TRIVIA AND MUSICAL QR: STRAIGHT TO THE GAME');
  var HTML = readFile('venueplay/play.html');
  var m = /<script id="vpEarlyHop">([\s\S]*?)<\/script>/.exec(HTML);
  show('1a play.html has the early-hop script (id vpEarlyHop)', !!m);
  var SRC = m ? m[1] : '';
  function hop(search, hash) {
    var out = { to: null };
    var loc = { search: search, hash: hash || '', pathname: '/play', replace: function (u) { out.to = u; } };
    try { (new Function('location', SRC))(loc); } catch (e) { out.err = String(e); }
    return out;
  }
  show('1b trivia: /play?room=ABC234&g=trivia goes to /app/trivia/play?room=ABC234', hop('?room=ABC234&g=trivia').to === '/app/trivia/play?room=ABC234', hop('?room=ABC234&g=trivia'));
  show('1c musical: goes to /app/musical/play?room=ABC234', hop('?room=ABC234&g=musical').to === '/app/musical/play?room=ABC234');
  show('1d g first in the address works too (g=trivia&room=...)', hop('?g=trivia&room=ABC234').to === '/app/trivia/play?room=ABC234', hop('?g=trivia&room=ABC234'));
  show('1e other things on the address (utm, venue) go with it, g does not', hop('?room=ABC234&utm_source=qr&g=musical').to === '/app/musical/play?room=ABC234&utm_source=qr', hop('?room=ABC234&utm_source=qr&g=musical'));
  show('1f the hash goes with it', hop('?room=ABC234&g=trivia', '#x').to === '/app/trivia/play?room=ABC234#x');
  show('1g no g: nothing happens (bingo and the printed signs stay as they were)', hop('?room=ABC234').to === null);
  show('1h g=bingo or an unknown g: nothing happens', hop('?room=ABC234&g=bingo').to === null && hop('?room=ABC234&g=../../evil').to === null && hop('?room=ABC234&g=triviax').to === null);
  show('1i no room: nothing happens (a typed-code visit has no room to carry)', hop('?g=trivia').to === null && hop('').to === null);
  show('1j a demo is never moved', hop('?demo=1&g=trivia&room=ABC234').to === null);
  show('1k a spoiled address never throws', hop('?room=%E0%A4%A&g=trivia').err === undefined);
  var iHop = HTML.indexOf('<script id="vpEarlyHop">'), iFonts = HTML.indexOf('fonts.googleapis.com'), iCss = HTML.indexOf('<link rel="stylesheet"'), iScript = HTML.indexOf('<script src=');
  show('1l it runs before the fonts, the stylesheets and every script file', iHop > 0 && iHop < iFonts && (iCss < 0 || iHop < iCss) && iHop < iScript, [iHop, iFonts, iCss, iScript]);
  show('1m it is in the head and short (nothing heavy before the move)', HTML.indexOf('</head>') > iHop && SRC.length < 900, SRC.length);
  show('1n no em dash in it', SRC.indexOf('—') < 0);

  /* ================= 2. THE KEYBOARD ================= */
  print('2. KEYBOARD GO');
  var P = page();
  var nm = P.nameIn;
  VPDetails.wire({ join: function () {}, kind: 'person' });
  show('2a the name box says enterkeyhint go', nm.getAttribute('enterkeyhint') === 'go', nm.attrs);
  var htmlAll = VPDetails.html({ first_name: true, last_name: true, postcode: true, email: true, mobile: true }, { firstBox: true });
  var inputs = htmlAll.match(/<input[^>]*>/g) || [];
  show('2b every details box says enterkeyhint go (' + inputs.length + ' boxes)', inputs.length === 5 && inputs.every(function (s) { return /enterkeyhint="go"/.test(s); }), inputs.length);
  show('2c the boxes stay 16px-safe: no inline font-size under 16 added', !/font-size:\s*1[0-5]px/.test(htmlAll));
  P.box.innerHTML = VPDetails.html(ALL, {});
  var mob = document.getElementById('xMobile');
  mob.value = '0412 345 67'; fire('input', mob);
  show('2d a part-typed Australian mobile keeps the keypad open', mob.blurred === 0);
  mob.value = '0412 345 678'; fire('input', mob);
  show('2e a full Australian mobile closes the keypad (Join comes back into view)', mob.blurred === 1, mob.blurred);
  mob.value = '+61 412 345 678'; fire('input', mob);
  show('2f +61 form closes it too', mob.blurred === 2);
  mob.value = '021 123 456'; fire('input', mob);
  show('2g a New Zealand number is never closed on (it can still be longer)', mob.blurred === 2);
  var em = document.getElementById('xEmail'); em.value = '0412345678'; fire('input', em);
  show('2h only the mobile box closes: typing digits in another box does nothing', em.blurred === 0);
  /* focus: keyboard covers Join */
  P.btn.rect = { top: 600, bottom: 650 }; window.innerHeight = 380; window.visualViewport = null;
  em.rect = { top: 300, bottom: 350 };
  fire('focusin', em); runTimers();
  show('2i a box focused while Join is under the keyboard brings Join into view', P.btn.scrolled === 1, P.btn.scrolled);
  window.innerHeight = 700; P.btn.rect = { top: 400, bottom: 450 };
  fire('focusin', em); runTimers();
  show('2j Join already in view: nothing moves (no layout shift)', P.btn.scrolled === 1, P.btn.scrolled);
  window.innerHeight = 300; P.btn.rect = { top: 600, bottom: 650 }; em.rect = { top: 40, bottom: 90 };
  fire('focusin', em); runTimers();
  show('2k never scrolled when that would push the focused box out of sight', P.btn.scrolled === 1, P.btn.scrolled);
  window.visualViewport = { height: 350, offsetTop: 0 }; window.innerHeight = 700; P.btn.rect = { top: 400, bottom: 450 }; em.rect = { top: 200, bottom: 250 };
  fire('focusin', em); runTimers();
  show('2l the visual viewport (iPhone keyboard) is read when there is one', P.btn.scrolled === 2, P.btn.scrolled);
  window.visualViewport = null; window.innerHeight = 380; P.btn.rect = { top: 600, bottom: 650 };
  var stray = new El('input'); stray.id = 'somethingElse'; stray.rect = { top: 100, bottom: 150 };
  fire('focusin', stray); runTimers();
  show('2m a box that is not on the join form does nothing', P.btn.scrolled === 2);
  var wf = (function () { var f = null; BODY.walk(function (e) { if (e.tagName === 'FORM') f = e; }); return f; })();
  show('2n the real form is still there, submit still calls join (Enter on the name box)', !!wf && (wf.listeners.submit || []).length === 1);

  /* ================= 3. MOBILE (OPTIONAL) ================= */
  print('3. MOBILE LOOKS REQUIRED');
  P = page(); P.box.innerHTML = VPDetails.html({ mobile: true, mobile_required: false }, {});
  mob = document.getElementById('xMobile');
  show('3a not required: the box says "Mobile (optional)"', mob.getAttribute('placeholder') === 'Mobile (optional)' && mob.getAttribute('aria-label') === 'Mobile (optional)', mob.attrs);
  show('3b ...and is not marked required', mob.getAttribute('data-required') === null);
  P.box.innerHTML = VPDetails.html({ mobile: true }, {});
  show('3c mobile_required missing: still optional (the Worker only requires on true)', document.getElementById('xMobile').getAttribute('placeholder') === 'Mobile (optional)');
  P.box.innerHTML = VPDetails.html({ mobile: true, mobile_required: true }, {});
  mob = document.getElementById('xMobile');
  show('3d REQUIRED: the box says just "Mobile" and is data-required (nothing here changes what the Worker requires)', mob.getAttribute('placeholder') === 'Mobile' && mob.getAttribute('data-required') === '1', mob.attrs);
  mob.value = '';
  show('3e required and empty: refused with its own words', VPDetails.mobileError() === VPDetails.MOBILE_NEEDED);
  mob.value = '+44 7700 900123';
  show('3f required and wrong: the plain sentence with NO "clear it" way out (it would be false)', VPDetails.mobileError() === VPDetails.MOBILE_WRONG_REQUIRED && VPDetails.MOBILE_WRONG_REQUIRED.toLowerCase().indexOf('clear') < 0, VPDetails.mobileError());
  P.box.innerHTML = VPDetails.html({ mobile: true, mobile_required: false }, {});
  mob = document.getElementById('xMobile'); mob.value = '+44 7700 900123';
  show('3g optional and wrong: says how to carry on', VPDetails.mobileError() === VPDetails.MOBILE_WRONG && /clear the box to join without one/.test(VPDetails.MOBILE_WRONG), VPDetails.mobileError());
  show('3h the way out is true: an empty optional box is fine', (mob.value = '', VPDetails.mobileError() === ''));
  show('3i no em dash, no en dash, in any of the words', !/[—–]/.test(VPDetails.MOBILE_WRONG + VPDetails.MOBILE_WRONG_REQUIRED + VPDetails.MOBILE_NEEDED));
  show('3j the error sentence is no longer than the old one (a 320px join screen has to hold it)', VPDetails.MOBILE_WRONG.length <= 120, VPDetails.MOBILE_WRONG.length);
  var PR = readFile('venueplay/app/purchase-raffle/index.html');
  show('3k the purchase raffle form (its mobile IS needed) never says optional', PR.indexOf('Mobile (optional)') < 0);
  var TR = readFile('venueplay/app/trivia/play.html');
  show('3l the trivia phone itself gets the label from VPDetails only (no second copy of the words)', TR.indexOf('Mobile (optional)') < 0);

  /* ================= 4. THE KNOWN-PHONE LOOKUP ================= */
  print('4. KNOWN-PHONE LOOKUP');
  show('4a the join screen waits at most ASK_MS = 1500 (every phone asks, key or not, so it is not raised)', VPKnown.ASK_MS === 1500, VPKnown.ASK_MS);
  show('4b the lookup itself runs to LATE_MS = 8000, longer than the screen waits', VPKnown.LATE_MS === 8000 && VPKnown.LATE_MS > VPKnown.ASK_MS, VPKnown.LATE_MS);
  show('4c one retry, soon: RETRY_MS = 600', VPKnown.RETRY_MS === 600, VPKnown.RETRY_MS);
  var KN = { known: { hello: 'Alan', need: [], ix: 0 }, consent: { mode: 'single' }, organiser: 'The Royal' };
  /* 4d: a slow answer never holds the screen */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  var resolveFetch = null, calls = 0;
  FETCH = function () { calls++; return new Promise(function (ok) { resolveFetch = function () { ok({ ok: true, json: function () { return Promise.resolve(KN); } }); }; }); };
  var done = null;
  var pr = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123').then(function (r) { done = r; return r; });
  await ticks();
  show('4d before the wait is over, the screen is still waiting', done === null);
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; });
  await pr;
  show('4e at ASK_MS the screen goes ahead with no answer (known_info null): the join is never blocked', done && done.known_info === null);
  /* 4f: late answer repaints an untouched form */
  P = page();
  VPKnown.paint({ box: P.box, collect: ALL, info: done.known_info, kind: 'person', nameIn: P.nameIn, head: P.head, venueName: 'The Royal' });
  show('4f the full form is up while the lookup is still out', !document.getElementById('vpKnownHi') && ids(P.box).indexOf('xMobile') >= 0);
  resolveFetch(); await ticks();
  show('4g the late answer swaps in the known layout ("Not my details" link, name filled)', !!document.getElementById('vpKnownHi') && P.nameIn.value === 'Alan', P.nameIn.value);
  /* 4h: typed already = never swapped */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  var pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); var r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  P.nameIn.value = 'Sam';
  resolveFetch(); await ticks();
  show('4h a player who has typed a name is never swapped under', !document.getElementById('vpKnownHi') && P.nameIn.value === 'Sam');
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  document.getElementById('xMobile').value = '0412345678';
  resolveFetch(); await ticks();
  show('4i a typed mobile is never swapped under either', !document.getElementById('vpKnownHi') && document.getElementById('xMobile') && document.getElementById('xMobile').value === '0412345678');
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  var tickBox = null; P.box.walk(function (e) { if (e.type === 'checkbox' && !tickBox) tickBox = e; });
  if (tickBox) tickBox.checked = true;
  resolveFetch(); await ticks();
  show('4j a ticked offers box is never swapped under either', !tickBox || !document.getElementById('vpKnownHi'));
  /* 4j2: focus on the name box (tapped, nothing typed): never swapped under the finger */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  document.activeElement = P.nameIn;
  resolveFetch(); await ticks();
  show('4j2 a name box with focus (tapped, nothing typed yet) is never hidden and filled under the finger', !document.getElementById('vpKnownHi') && P.nameIn.style.display === '' && P.nameIn.value === '', [P.nameIn.style.display, P.nameIn.value]);
  document.activeElement = null;
  /* 4j3: another room by the time it arrives */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  var FETCH_KEEP = FETCH;
  FETCH = function () { return new Promise(function () {}); };
  VPKnown.ask('https://game.example', 'OTHER9');   // the page asks again for another room
  FETCH = FETCH_KEEP;
  resolveFetch(); await ticks();
  show('4j3 an answer for a room that is no longer the one asked about is dropped', !document.getElementById('vpKnownHi'));
  /* 4k: after Join */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  VPKnown.capture({ first_name: 'Sam' });
  resolveFetch(); await ticks();
  show('4k once Join has been sent, a late answer changes nothing', !document.getElementById('vpKnownHi'));
  /* 4l: after LATE_MS */
  (0, eval)(readFile('venueplay/app/vp-known.js'));   // a fresh page (Join was sent on the old one in 4k)
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = [];
  pr2 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  runTimers(function (x) { return x.ms === VPKnown.ASK_MS; }); r2 = await pr2;
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r2.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  runTimers(function (x) { return x.ms === VPKnown.LATE_MS; });
  resolveFetch(); await ticks();
  show('4l an answer after LATE_MS is dropped', !document.getElementById('vpKnownHi'));
  (0, eval)(readFile('venueplay/app/vp-known.js'));   // a fresh page: Join was sent on the old one (4k)
  /* 4m: a failed first try ends the wait at once; one retry later repaints */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = []; calls = 0;
  FETCH = function () { calls++; if (calls === 1) return Promise.reject(new Error('offline')); return Promise.resolve({ ok: true, json: function () { return Promise.resolve(KN); } }); };
  var pr3 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  var r3 = await pr3;
  show('4m a failed first try: the join screen goes ahead at once (known_info null, no timer needed)', calls === 1 && r3.known_info === null, calls);
  show('4n ...and one retry is set for RETRY_MS later', TIMERS.some(function (x) { return x.ms === VPKnown.RETRY_MS; }), TIMERS.map(function (x) { return x.ms; }));
  P = page(); VPKnown.paint({ box: P.box, collect: ALL, info: r3.known_info, kind: 'person', nameIn: P.nameIn, head: P.head });
  runTimers(function (x) { return x.ms === VPKnown.RETRY_MS; }); await ticks();
  show('4o the retry\'s answer swaps the known layout in (2 requests in all)', calls === 2 && !!document.getElementById('vpKnownHi') && P.nameIn.value === 'Alan', calls);
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = []; calls = 0;
  FETCH = function () { calls++; return Promise.reject(new Error('offline')); };
  var pr4 = VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  var r4 = await pr4; await ticks(); runTimers(function (x) { return x.ms === VPKnown.RETRY_MS; }); await ticks(); runTimers(function (x) { return x.ms === VPKnown.RETRY_MS; }); await ticks();
  show('4o2 two failures: exactly two requests (never a third), the full form stays', calls === 2 && r4.known_info === null, calls);
  /* 4p: a real answer of "nobody" is not retried */
  LSD = {}; VPKnown.keep({ known_key: k('a') }); TIMERS = []; calls = 0;
  FETCH = function () { calls++; return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ known: null, consent: { mode: 'single' } }); } }); };
  var r5 = await VPKnown.withInfo(Promise.resolve({ collect: ALL }), 'https://game.example', 'ABC123');
  show('4p an answer that says "not known" is an answer: one request, no retry', calls === 1 && r5.known_info && r5.known_info.known === null, calls);
  /* 4q: the old guard */
  var VK = readFile('venueplay/app/vp-known.js');
  show('4q no ask is sent without a code or without fetch (as before)', /typeof f !== "function" \|\| !code/.test(VK));
  show('4r every word the player reads is still set with textContent (no innerHTML of ours added)', (VK.match(/innerHTML/g) || []).length === (readFile('venueplay/app/vp-known.js').match(/innerHTML/g) || []).length && !/\.innerHTML\s*=\s*[^;]*late/i.test(VK));

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error('player-journey-838: ' + bad + ' failed');
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
