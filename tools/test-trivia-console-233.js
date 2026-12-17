/* THE TRIVIA CONSOLE, ONE SCREEN PER MOMENT (Jobs row 233, Dean 3 Dec 2026: look A, with the press and hold to end from
   look C; main buttons at the bottom right on a phone and a tablet; on a tablet a leaderboard panel the host can hide,
   remembered on the device). Spec: venue-enrich/builds/row-233-console-3dec.md.

   This RUNS the real /app/vp-presshold.js with fake timers and a fake button, and the real dockBar, panelShown, savePanel,
   holdToEnd and placeSettings lifted out of venueplay/app/trivia/host.html over a small fake DOM, and reads the page for
   what cannot run here (the CSS of the bar, the answer hidden on the question, the control map: every control the
   console had is still on the page, once).

   Run from the repo root:  jsc tools/test-trivia-console-233.js
*/
var HOST = readFile('venueplay/app/trivia/host.html');
var HOLD = ''; try { HOLD = readFile('venueplay/app/vp-presshold.js') || ''; } catch (e) { HOLD = ''; }
function lift(name) {
  var i = HOST.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in host.html - a test that cannot find its subject cannot fail');
  var d = 0, k = HOST.indexOf('{', i);
  do { if (HOST[k] === '{') d++; else if (HOST[k] === '}') d--; k++; } while (d > 0 && k < HOST.length);
  return HOST.slice(i, k) + '\n';
}
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + extra : '')); if (!c) bad++; }

/* ---- a small fake DOM ---- */
function ClassList(el) { this.el = el; this.s = {}; }
ClassList.prototype.add = function (c) { this.s[c] = 1; };
ClassList.prototype.remove = function (c) { delete this.s[c]; };
ClassList.prototype.contains = function (c) { return !!this.s[c]; };
ClassList.prototype.toggle = function (c, on) { if (on === undefined) on = !this.s[c]; if (on) this.s[c] = 1; else delete this.s[c]; return on; };
function El(tag, cls) {
  this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this.style = {};
  this.classList = new ClassList(this); this._text = ''; this.listeners = {}; this.ownerDocument = DOC;
  if (cls) String(cls).split(/\s+/).forEach(function (c) { if (c) this.classList.add(c); }, this);
}
Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
Object.defineProperty(El.prototype, 'className', { get: function () { return Object.keys(this.classList.s).join(' '); },
  set: function (v) { this.classList.s = {}; String(v).split(/\s+/).forEach(function (c) { if (c) this.classList.s[c] = 1; }, this); } });
Object.defineProperty(El.prototype, 'textContent', { get: function () { return this.children.length ? this.children.map(function (c) { return c.textContent; }).join('') : this._text; },
  set: function (v) { this.children.forEach(function (c) { c.parentNode = null; }); this.children = []; this._text = String(v); } });
El.prototype.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; };
El.prototype.insertBefore = function (c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; var i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; };
El.prototype.removeChild = function (c) { var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
El.prototype.getAttribute = function (k) { return this.attrs.hasOwnProperty(k) ? this.attrs[k] : null; };
El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
El.prototype.fire = function (t, ev) { ev = ev || {}; ev.preventDefault = ev.preventDefault || function () {}; (this.listeners[t] || []).slice().forEach(function (f) { f(ev); }); };
El.prototype.querySelector = function (sel) {
  var cls = sel.charAt(0) === '.' ? sel.slice(1) : null, out = null;
  (function walk(n) { n.children.forEach(function (c) { if (out) return; if (cls && c.classList.contains(cls)) out = c; else walk(c); }); })(this);
  return out;
};
El.prototype.getBoundingClientRect = function () { return this.rect || { left: 0, right: 200, top: 0, bottom: 60 }; };
var DOC = { createElement: function (t) { return new El(t); } };
El.prototype.ownerDocument = DOC;

/* ---- fake clock ---- */
var NOW = 1000, TIMERS = [], TID = 0;
function fakeSetTimeout(f, ms) { TID++; TIMERS.push({ id: TID, at: NOW + (ms || 0), f: f, every: 0 }); return TID; }
function fakeSetInterval(f, ms) { TID++; TIMERS.push({ id: TID, at: NOW + ms, f: f, every: ms }); return TID; }
function fakeClear(id) { TIMERS = TIMERS.filter(function (t) { return t.id !== id; }); }
function advance(ms) {
  var end = NOW + ms;
  for (;;) {
    var due = TIMERS.filter(function (t) { return t.at <= end; }).sort(function (a, b) { return a.at - b.at; })[0];
    if (!due) break;
    NOW = due.at;
    if (due.every) due.at += due.every; else fakeClear(due.id);
    due.f();
  }
  NOW = end;
}
var VIBES = 0;
var WDOC = { hidden: false, on: {}, addEventListener: function (t, f) { (this.on[t] = this.on[t] || []).push(f); } };
var NAV_VIBES = 0;   // a direct navigator.vibrate call: must stay 0 (only VPCelebrate.buzz may, and it asks about a demo first)
var WIN = { navigator: { vibrate: function () { NAV_VIBES++; } }, VPCelebrate: { buzz: function () { VIBES++; } }, document: WDOC, on: {}, addEventListener: function (t, f) { (this.on[t] = this.on[t] || []).push(f); } };
function pageHides() { WDOC.hidden = true; (WDOC.on.visibilitychange || []).forEach(function (f) { f({}); }); WDOC.hidden = false; }
(new Function('window', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', HOLD))(
  WIN, fakeSetTimeout, fakeSetInterval, fakeClear, fakeClear, { now: function () { return NOW; } });
var VPPressHold = WIN.VPPressHold;

print('\n1. /app/vp-presshold.js: a hold of 1.5 s ends it, nothing else does');
try { (function () {
show('VPPressHold is defined, hold 1500 ms, a tap is under 400 ms', !!VPPressHold && VPPressHold.HOLD_MS === 1500 && VPPressHold.TAP_MS === 400, VPPressHold && VPPressHold.HOLD_MS);
function mk(opts) {
  var b = new El('button', 'btn ghost'); b.textContent = 'End round';
  var hint = new El('div', 'vp-presshint');
  var log = { done: 0, ask: 0 };
  var h = VPPressHold.attach(b, { label: 'End round', holding: opts && opts.holding, done: function () { log.done++; }, ask: function () { log.ask++; }, hint: function () { return hint; } });
  return { b: b, h: h, log: log, hint: hint, fill: b.querySelector('.vp-press-fill'), txt: b.querySelector('.vp-press-txt') };
}
var A = mk();
show('the button still reads "End round" (suites and people find it by its words); a fill and a label span inside', A.b.textContent === 'End round' && !!A.fill && !!A.txt && A.b.classList.contains('vp-press'), A.b.textContent);
A.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1400);
show('held 1.4 s: not ended yet, the label says "Keep holding..."', A.log.done === 0 && A.txt.textContent === 'Keep holding...', [A.log.done, A.txt.textContent]);
show('held 1.4 s: the fill is most of the way across', parseInt(A.fill.style.width, 10) >= 85, A.fill.style.width);
advance(150);
show('held 1.5 s: it ends, once, and the phone buzzes once', A.log.done === 1 && VIBES === 1, [A.log.done, VIBES]);
show('the buzz goes through VPCelebrate.buzz, never navigator.vibrate directly', NAV_VIBES === 0 && VIBES === 1, [NAV_VIBES, VIBES]);
A.b.fire('pointerup'); A.b.fire('click', { detail: 1 });
show('the release and the click after a finished hold do not end it a second time or ask', A.log.done === 1 && A.log.ask === 0, A.log);
advance(400);
show('after it fired the fill goes back to empty and the words back to "End round"', A.fill.style.width === '0%' && A.txt.textContent === 'End round', [A.fill.style.width, A.txt.textContent]);

var B = mk();
B.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1000); B.b.fire('pointerup'); B.b.fire('click', { detail: 1 }); advance(2000);
show('let go at 1 s: nothing ends, nothing asks, the fill runs back', B.log.done === 0 && B.log.ask === 0 && B.fill.style.width === '0%', [B.log, B.fill.style.width]);
show('let go at 1 s: the hint says how ("Hold the button"), not only after a quick tap (review 3 Dec, S5)', B.hint.classList.contains('on'), B.hint.className);

var C = mk();
C.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(150); C.b.fire('pointerup'); C.b.fire('click', { detail: 1 });
show('a quick tap: nothing ends, the hint "Hold the button" shows', C.log.done === 0 && C.log.ask === 0 && C.hint.classList.contains('on'), [C.log, C.hint.className]);
advance(3100);
show('the hint goes after 3 s', !C.hint.classList.contains('on'));

var D = mk();
D.b.fire('click', { detail: 0 });
show('a click with no pointer (Enter, a switch, a screen reader, a script) asks "Are you sure?" and does not end by itself', D.log.ask === 1 && D.log.done === 0, D.log);

var E = mk();
E.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(500); E.b.fire('pointerdown', { clientX: 20, clientY: 10 }); advance(1500);
show('a second finger cancels the hold', E.log.done === 0, E.log);

var F = mk();
F.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(500); F.b.fire('pointermove', { clientX: 260, clientY: 30 }); advance(1500);
show('sliding the finger off the button cancels (a touch keeps its pointer, so it is measured)', F.log.done === 0, F.log);
var F2 = mk();
F2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(500); F2.b.fire('pointermove', { clientX: 150, clientY: 40 }); advance(1100);
show('moving inside the button does not cancel', F2.log.done === 1, F2.log);
var F3 = mk();
F3.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(700); F3.b.fire('pointercancel'); advance(1500);
show('the browser taking the touch (pointercancel) cancels', F3.log.done === 0, F3.log);

var running = false;
var G1 = mk({ holding: function () { return running; } });
G1.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(2000); G1.b.fire('pointerup'); G1.b.fire('click', { detail: 1 }); advance(300);   // a press held 2 s acts on the release, a moment later (17 Dec 2026)
show('End game with nothing running: a plain tap ends it at once, no hold, no question', G1.log.done === 1 && G1.log.ask === 0, G1.log);
G1.b.fire('click', { detail: 0 });
show('... and a keyboard click too', G1.log.done === 2 && G1.log.ask === 0, G1.log);
running = true; G1.b.fire('click', { detail: 0 });
show('End game with a quiz running: a keyboard click asks', G1.log.ask === 1 && G1.log.done === 2, G1.log);
G1.b.fire('click', { detail: 1 });
show('End game with a quiz running: a pointer tap does nothing', G1.log.ask === 1 && G1.log.done === 2, G1.log);
// RE-CHECK 3 DEC 2026 (NIT a): a hold on End game that fired and ended with no click (finger slid off), then the quiz is
// over: the next plain tap on End game must act at once, not be swallowed by the leftover finished hold
var live2 = true;
var G2 = mk({ holding: function () { return live2; } });
G2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1600); G2.b.fire('pointermove', { clientX: 400, clientY: 300 }); G2.b.fire('pointerup');
live2 = false;
G2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); G2.b.fire('pointerup'); G2.b.fire('click', { detail: 1 });
show('NIT: End game held to the end with no click, then nothing live: the next plain tap ends it at once (not swallowed)', G2.log.done === 2 && G2.log.ask === 0, G2.log);


// REVIEW 3 DEC 2026, M1: a hold whose button leaves the page mid-touch (the moment repainted) never ends anything
var M = mk();
M.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(600);
M.b.isConnected = false;                                   // the repaint took this button off the page
var M2 = mk();                                             // ... and drew a new one in its place
M2.b.fire('pointerup'); M2.b.fire('click', { detail: 1 }); // the finger lifts on the NEW button; the old one never hears it
advance(3000);
show('M1: held, the button repainted away, let go on the new button: nothing ends (old timer silent, new button idle)', M.log.done === 0 && M2.log.done === 0 && M2.log.ask === 0, [M.log, M2.log]);
show('M1: ... and no hold is left running', VPPressHold.busy() === false);
var M3 = mk();
M3.b.isConnected = false; M3.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(2000);
show('M1: a press on a button that is no longer on the page starts nothing', M3.log.done === 0 && VPPressHold.busy() === false, M3.log);
var M4 = mk(), later = 0;
M4.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(300);
show('busy() while a finger holds', VPPressHold.busy() === true);
VPPressHold.whenIdle(function () { later++; }); VPPressHold.whenIdle(function () { later++; });
show('whenIdle waits while the hold runs', later === 0, later);
M4.b.fire('pointerup');
show('whenIdle runs once the hold is let go, each waiting job once', later === 2 && VPPressHold.busy() === false, later);
var idleNow = 0; VPPressHold.whenIdle(function () { idleNow++; });
show('whenIdle with no hold running runs at once', idleNow === 1, idleNow);
var M5 = mk(), afterFire = 0;
M5.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(200); VPPressHold.whenIdle(function () { afterFire = M5.log.done; }); advance(1400);
show('a finished hold: the end runs first, then the waiting repaint', M5.log.done === 1 && afterFire === 1, [M5.log.done, afterFire]);

// REVIEW 3 DEC 2026, S2: the page going to the background cancels; a keyboard click is never swallowed
var V = mk();
V.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(700); pageHides(); advance(2000);
show('S2: the page hidden mid-hold (visibilitychange) cancels it: nothing ends, no hold left', V.log.done === 0 && VPPressHold.busy() === false, V.log);
var P = mk();
P.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(700); (WIN.on.pagehide || []).forEach(function (f) { f({}); }); advance(2000);
show('S2: pagehide mid-hold cancels it too', P.log.done === 0, P.log);
var K = mk();
K.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1600); K.b.fire('pointermove', { clientX: 400, clientY: 300 }); K.b.fire('pointerup');
show('S2: a finished hold that ends with the finger slid off (no click): it ended once', K.log.done === 1, K.log);
K.b.fire('click', { detail: 0 });
show('S2: ... the next keyboard Enter still asks "Are you sure?" (not swallowed by the leftover hold)', K.log.ask === 1 && K.log.done === 1, K.log);
var K2 = mk();
K2.b.fire('pointerdown', { clientX: 10, clientY: 10 }); advance(1600); pageHides(); K2.b.fire('click', { detail: 1 }); K2.b.fire('click', { detail: 0 });
show('S2: after the page was hidden the leftover hold swallows nothing: the keyboard click asks', K2.log.done === 1 && K2.log.ask === 1, K2.log);
show('the hint stays up 3 s (HINT_MS 3000)', VPPressHold.HINT_MS === 3000, VPPressHold.HINT_MS);
var CM = mk(), cmStopped = false;
CM.b.fire('contextmenu', { preventDefault: function () { cmStopped = true; } });
show('(h) the page\'s part: a long press\'s contextmenu on the hold is prevented (no copy/look-up menu) and ends nothing (the real iPhone look is OWED: row 233 (h))',
  cmStopped === true && CM.log.done === 0 && CM.log.ask === 0, [cmStopped, CM.log]);

})(); } catch (e) { show('section 1 ran to the end (the hold script is there and works)', false, e); }
print('\n2. The console: the bar, the hold to end, the leaderboard panel, the menu');
try {
var els = {};
function $(id) { return els[id] || null; }
function el(tag, cls, html) { var e = new El(tag, cls); if (html != null) e.textContent = html; return e; }
var asked = 0, ended = 0;
function vpAsk() { asked++; return { then: function (f) { f(false); } }; }
function endEarly() { ended++; }
var window = { VPPressHold: VPPressHold };
var src = ['holdBusy', 'renderRun', 'renderRunMoment', 'dockBar', 'holdToEnd', 'endBtn', 'endRoundBtn', 'panelShown', 'savePanel', 'placeSettings'].map(lift).join('\n') + '\n var _setLive=null; var _panelMem=null;';
var LS = {}, LSBROKEN = false;
var localStorage = { getItem: function (k) { if (LSBROKEN) throw new Error('blocked'); return LS.hasOwnProperty(k) ? LS[k] : null; },
                     setItem: function (k, v) { if (LSBROKEN) throw new Error('blocked'); LS[k] = String(v); } };
var document = { body: new El('body') };
var paints = 0; function paintPanel() { paints++; }
eval(src);

// the reveal moment as renderRunMoment draws it: card, the button row (Next question + End round), the next up card
var body = new El('div'); body.id = 'runBody'; els.runBody = body;
var card = el('div', 'qwrap'); body.appendChild(card);
var row = el('div', 'btnrow'); var next = el('button', 'btn pink big', 'Next question'); row.appendChild(next); var endb = endRoundBtn(); row.appendChild(endb); body.appendChild(row);
var nu = el('div', 'nextup'); body.appendChild(nu);
dockBar();
var bar = body.children[body.children.length - 1];
show('dockBar: one bar (#runBar) at the end of the run, the stage keeps the card and the next up card in order',
  bar.id === 'runBar' && bar.classList.contains('vp-runbar') && body.children[0] === card && body.children[1] === nu, body.children.map(function (c) { return c.className; }));
show('dockBar: both buttons are in the bar, the button row is gone (nothing left behind)', next.parentNode === bar && endb.parentNode === bar && row.parentNode === null);
var hh = bar.children.filter(function (c) { return c.id === 'holdHint'; })[0];
show('dockBar: the bar carries the hold hint, in these words: "Hold the button to end the round"', !!hh && hh.textContent === 'Hold the button to end the round', hh && hh.textContent);
var body2 = new El('div'); els.runBody = body2; body2.appendChild(el('div', 'qwrap')); dockBar();
show('dockBar: a moment with no button draws no bar', body2.children.length === 1);
var body3 = new El('div'); els.runBody = body3; var fb = el('button', 'btn pink big', 'First question'); body3.appendChild(el('div', 'qwrap')); body3.appendChild(fb); var eb = endBtn('End round'); body3.appendChild(eb); dockBar();
show('dockBar: the Round armed moment: First question and End round in the bar', fb.parentNode && fb.parentNode.id === 'runBar' && eb.parentNode === fb.parentNode);

show('End round (endRoundBtn) is a press and hold that keeps its words', endb.classList.contains('vp-press') && endb.textContent === 'End round' && /press and hold/.test(endb.getAttribute('aria-label')), endb.getAttribute('aria-label'));
endb.fire('click', { detail: 0 });
show('End round, keyboard click: the same "End the whole quiz now?" box, nothing ended without its OK', asked === 1 && ended === 0, [asked, ended]);
endb.fire('pointerdown', { clientX: 5, clientY: 5 }); advance(1600);
show('End round, held 1.5 s: endEarly runs (the same end as before: winners crowned when there are scores)', ended === 1, ended);
eb.fire('pointerdown', { clientX: 5, clientY: 5 }); advance(300); eb.fire('pointerup'); eb.fire('click', { detail: 1 });
show('End round (endBtn), a tap: nothing ends', ended === 1, ended);
show('endBtn("Finish Punters Reckon") keeps its words and holds too', (function () { var p = endBtn('Finish Punters Reckon'); return p.textContent === 'Finish Punters Reckon' && p.classList.contains('vp-press'); })());
window.VPPressHold = null; asked = 0;
var plain = endBtn('End round'); plain.fire('click', { detail: 1 });
show('without /app/vp-presshold.js the button falls back to the "Are you sure?" box on any click', asked === 1 && !plain.classList.contains('vp-press'), asked);
window.VPPressHold = VPPressHold;

show('panel: shown on a device that never chose', panelShown() === true);
savePanel(false);
show('panel: hidden is remembered on this device (vpTriviaBoardPanel=hidden)', LS.vpTriviaBoardPanel === 'hidden' && panelShown() === false, LS.vpTriviaBoardPanel);
savePanel(true);
show('panel: shown again is remembered', LS.vpTriviaBoardPanel === 'shown' && panelShown() === true);
LS.vpTriviaBoardPanel = 'banana';
show('panel: a value it does not know means shown', panelShown() === true);
LSBROKEN = true; _panelMem = null;
show('panel: a browser that blocks storage shows the panel to begin with', panelShown() === true);
var threw = false; try { savePanel(false); } catch (e) { threw = true; }
show('panel: a browser that blocks storage: Hide scores still hides for this visit, and nothing throws (review 3 Dec, S4)', panelShown() === false && !threw);
savePanel(true);
show('panel: ... and Show scores brings it back', panelShown() === true);
LSBROKEN = false;

var rp = new El('div'); rp.id = 'runPanel'; var hs = new El('details'); hs.id = 'hostSettings'; rp.appendChild(hs); rp.appendChild(new El('div'));
var slot = new El('div'); slot.id = 'menuSettingsSlot';
els.runPanel = rp; els.hostSettings = hs; els.menuSettingsSlot = slot;
document.body.classList.add('sheet-open');
placeSettings(true);
show('placeSettings(live): the same Settings box moves into the menu, closed', hs.parentNode === slot && hs.open === false && document.body.classList.contains('vp-live'));
placeSettings(false);
show('placeSettings(setup): it comes back to the top of the setup panel, open, and the phone sheet closes',
  hs.parentNode === rp && rp.children[0] === hs && hs.open === true && !document.body.classList.contains('sheet-open') && !document.body.classList.contains('vp-live'));
show('placeSettings repaints the panel switch', paints >= 2, paints);


// REVIEW 3 DEC 2026, M1 + M2: the real renderRun / renderRunMoment on the end of the night, each finale stage
Object.defineProperty(El.prototype, 'innerHTML', { get: function () { return ''; }, set: function (v) { this.textContent = ''; } });
var G = { status: 'ended', finale: true, roundType: '', defer: false, sessionId: '' }, STG = 'wait', newRounds = 0;
function finStage() { return { stage: STG }; }
function previewShow() {} function paintFinLine() {} function paintEndPin() {} function endTop() { return null; } function finTap() {} function finSkip() {}
function endRound() { newRounds++; }
var rb2 = new El('div'); els.runBody = rb2;
function find(n, id) { if (n.id === id) return n; for (var i = 0; i < n.children.length; i++) { var f = find(n.children[i], id); if (f) return f; } return null; }
function barOf() { return find(rb2, 'runBar'); }
['wait', 'cover', 'third', 'second', 'drum', 'winner', 'board', 'ads'].forEach(function (st) {
  STG = st; renderRun();
  var b = barOf(), again = find(rb2, 'finAgain'), late = (st === 'board' || st === 'ads');
  var lastBtn = b ? b.children.filter(function (c) { return c.tagName === 'BUTTON'; }).slice(-1)[0] : null;
  if (late) show('M2: finale ' + st + ': "Start a new round" is the main button, in the bar, at its right', !!again && again.parentNode === b && lastBtn === again && again.classList.contains('pink'), b && b.children.map(function (c) { return c.id; }));
  else show('M2: finale ' + st + ': "Start a new round" (one tap ends the night) is NOT in the bar; it stays at the end of the stage',
    !!again && (!b || again.parentNode !== b) && find(rb2, 'finAgain') === again && again.classList.contains('ghost'), b && b.children.map(function (c) { return c.id; }));
});
STG = 'drum'; renderRun();
var bd = barOf();
show('M2: during the reveal nothing that ends the night is in the bar (only "Show the whole leaderboard now")',
  !!bd && bd.children.filter(function (c) { return c.tagName === 'BUTTON'; }).map(function (c) { return c.id; }).join() === 'finSkip', bd && bd.children.map(function (c) { return c.id; }));

// M1 in the console: a hold on End round while the moment wants to repaint
G.status = 'ready'; G.setTitle = ''; G.questionCount = 3;
function introHolding() { return 0; } function firstQuestion() {}
function esc(x) { return String(x); }
renderRun();
var er = find(rb2, 'runBar').children.filter(function (c) { return c.textContent === 'End round'; })[0];
ended = 0;
er.fire('pointerdown', { clientX: 5, clientY: 5 }); advance(500);
var kidsBefore = rb2.children.slice(); G.status = 'ended'; STG = 'wait';
renderRun(); renderRun();
show('M1: while a finger holds End round the moment is not repainted (the held button stays on the page)', rb2.children.length === kidsBefore.length && rb2.children.every(function (c, i) { return c === kidsBefore[i]; }) && er.parentNode && er.parentNode.id === 'runBar');
er.fire('pointerup'); advance(2000);
show('M1: let go early: nothing ends, and the waiting repaint runs (the end of the night is drawn)', ended === 0 && !!find(rb2, 'finGo'), [ended, rb2.children.map(function (c) { return c.id || c.className; })]);
G.status = 'ready'; renderRun();
var er2 = find(rb2, 'runBar').children.filter(function (c) { return c.textContent === 'End round'; })[0];
er2.fire('pointerdown', { clientX: 5, clientY: 5 }); advance(1600);
show('M1: a full hold still ends the round once', ended === 1, ended);

// RE-CHECK 3 DEC 2026 (M3): the real renderRunMoment on the question and the reveal. The question's Next up card carries
// nu-q (the CSS does not draw it on a phone under 700 high); the reveal's does not (the host reads the next one there).
eval(lift('nextUpPanel'));
var LETTERS = ['A', 'B', 'C', 'D'];
function answeredCount() { return 0; } function playerCount() { return 2; } function remainingSecs() { return 30; } function isDouble() { return false; }
// MERGE-SAFE (re-check 3 Dec 2026): the Sunday games line (g2, and hide-countdown-sound which carries it) draws the
// question's line with dblTag(), which calls dRound / dRoundIsLast / isDouble. When host.html has them, the real dblTag,
// dRound and dRoundIsLast are lifted as global assignments (a function declaration in this eval would clash with the
// isDouble stub above in jsc; the stub and the real isDouble both say false here, as G has no double round). On a tree
// without them nothing is lifted.
if (HOST.indexOf('function dblTag(') >= 0)
  eval(['dRoundIsLast', 'dRound', 'dblTag'].map(function (n) { return n + ' = (' + lift(n).trim() + ');'; }).join('\n'));
function peekStrip() { var d = el('div', 'peekstrip'); d.id = 'peekBtn'; return d; } function revealTap() {} function nextQuestion() {}
G.status = 'question'; G.qtotal = 3; G.autoReveal = false; G.noPlayersNote = false; G.split = [1, 1, 0, 0];
G.current = { qi: 1, qseq: 1, text: 'Which city hosted the 2000 Olympics?', options: ['Melbourne', 'Sydney', 'Brisbane', 'Perth'], correctIndex: 1 };
G.nextUp = { text: 'In which country is Lough Neagh?', options: ['Northern Ireland', 'Scotland', 'Wales', 'Republic of Ireland'], correct_index: 0 };
renderRun();
var nq = rb2.children.filter(function (c) { return c.classList.contains('nextup'); })[0];
show('M3: the question moment draws its Next up card marked nu-q (not drawn on a phone under 700 high)', !!nq && nq.classList.contains('nu-q'), rb2.children.map(function (c) { return c.className; }));
G.status = 'reveal'; renderRun();
var nr = rb2.children.filter(function (c) { return c.classList.contains('nextup'); })[0];
show('M3: the reveal draws its Next up card WITHOUT nu-q (shown on every phone, one line under 700 high)', !!nr && !nr.classList.contains('nu-q'), rb2.children.map(function (c) { return c.className; }));

} catch (e) { show('section 2 ran to the end (the console functions are there and work)', false, e); }
print('\n3. The page: the bar at the bottom right, the answer hidden, nothing lost');
function liftOr(name) { try { return lift(name); } catch (e) { return ''; } }
function cssHas(re) { return re.test(HOST); }
show('the bar is fixed to the bottom of the window, with the safe-area insets',
  cssHas(/\.vp-runbar,#startBar\.vp-actionbar\{position:fixed;left:0;right:0;bottom:0;/) && cssHas(/calc\(12px \+ env\(safe-area-inset-bottom,0px\)\)/) && cssHas(/env\(safe-area-inset-right,0px\)/));
show('the bar is full width under 767 px too (max-width:none beats vp-actionbar.css\'s 640 px cap while held)',
  cssHas(/\.vp-runbar,#startBar\.vp-actionbar\{position:fixed;left:0;right:0;bottom:0;z-index:30;margin:0;max-width:none;display:flex;/));
show('(h) the page\'s part: the hold (.btn.vp-press) takes the touch (touch-action none) and selects no text (user-select none, no callout)',
  cssHas(/\.btn\.vp-press\{[^}]*touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;/));
show('the bar lines up at the right; the main button is last (order 2), a quiet one and the hold at its left',
  cssHas(/justify-content:flex-end;align-items:stretch;gap:10px;/) && cssHas(/\.vp-runbar>\.btn:not\(\.ghost\),#startBar\.vp-actionbar>#startBtn\{order:2;flex:0 1 58%\}/) && cssHas(/\.vp-runbar>\.btn\.ghost,#startBar\.vp-actionbar>#cancelLobbyBtn\{order:1;/));
show('bar buttons are 60 px tall on a phone, 64 on a tablet (never under 56 on a short phone)',
  cssHas(/min-height:60px;padding:10px 14px/) && cssHas(/\.vp-runbar>\.btn,#startBar\.vp-actionbar>\.btn\{min-height:64px/) && cssHas(/#startBar\.vp-actionbar>\.btn\{min-height:56px\}/));
show('the page leaves room at its end for the bar', cssHas(/\.wrap\{padding-bottom:calc\(120px \+ env\(safe-area-inset-bottom,0px\)\)\}/));
show('renderRun draws the moment and then docks its buttons', /function renderRun\(\)\{ renderRunMoment\(\); dockBar\(\); \}/.test(HOST));
show('Close lobby goes into the start bar, at its left', /sb\.insertBefore\(cl, sb\.firstChild\)/.test(HOST));
var qb = HOST.slice(HOST.indexOf('if(G.status==="question"){'), HOST.indexOf('if(G.status==="reveal"){'));
show('the question moment no longer marks the right answer "correct" on screen; it is "ans", hidden until peek',
  /el\("div","opt"\+\(correct\?" ans":""\)\)/.test(qb) && !/opt"\+\(correct\?" correct"/.test(qb) && /w\.appendChild\(peekStrip\(\)\)/.test(qb));
show('the CSS keeps the tick hidden unless the host is holding to peek', cssHas(/#runBody \.opt\.ans \.ck\{display:none\}/) && cssHas(/#runBody\.peeking \.opt\.ans \.ck\{display:inline\}/));
show('the next question\'s right answer is not marked either until peek', cssHas(/#runBody:not\(\.peeking\) \.nuo\.ok\{color:var\(--muted\)/));
var rb = HOST.slice(HOST.indexOf('if(G.status==="reveal"){'), HOST.indexOf('if(G.status==="ended"){'));
show('after Reveal the right answer shows as before', /el\("div","opt split"\+\(isC\?" correct":""\)\)/.test(rb));
show('renderRunMoment starts with the answer hidden again', /body\.innerHTML=""; body\.classList\.remove\("peeking"\);/.test(HOST));
show('the peek strip: role button, keyboard Enter shows it for 4 s', /function peekStrip\(\)/.test(HOST) && /d\.setAttribute\("role","button"\); d\.setAttribute\("tabindex","0"\);/.test(HOST) && /d\._t=setTimeout\(off, 4000\)/.test(HOST));
var eb2 = HOST.slice(HOST.indexOf('if(G.status==="ended"){'), HOST.indexOf('function endBtn('));
show('the end of the game shows the winner check PIN big (endPin) and the top three', /pb\.id="endPin"/.test(eb2) && /endTop\(\)/.test(eb2));
show('showRoundPin paints the big PIN too', /if\(typeof paintEndPin==="function"\) paintEndPin\(\);/.test(liftOr('showRoundPin')));
show('the PIN is never put in a message: paintEndPin only writes the page', (function () { var f = liftOr('paintEndPin'); return !!f && !/send\(|bcast\(|gsend\(/.test(f); })());
show('the press-and-hold script is loaded before the console script', HOST.indexOf('<script src="/app/vp-presshold.js"></script>') > 0 && HOST.indexOf('<script src="/app/vp-presshold.js"></script>') < HOST.indexOf('<script>\n(function(){'));
show('the panel switch and the menu button are in the header with their aria wiring',
  /id="boardToggle" aria-controls="sidePanel" aria-expanded="true">Hide scores</.test(HOST) && /id="menuBtn" aria-controls="hostMenu" aria-expanded="false" aria-label="Menu: all games, settings, end game"/.test(HOST));
var menu = HOST.slice(HOST.indexOf('<div class="vp-menu hidden" id="hostMenu"'), HOST.indexOf('<div class="wrap">'));
show('the menu holds End game (same id, same words), All games (the same link, renamed by Dean 17 Dec 2026) and the Settings slot',
  /id="toAdsBtn"[^>]*>End game</.test(menu) && /<a class="vp-navlink" href="\/app" title="Back to all games">&#8592; All games<\/a>/.test(menu) && /id="menuSettingsSlot"/.test(menu));
show('End game holds only while a quiz is running, and asks the old question from a keyboard',
  /VPPressHold\.attach\(b, \{ label:"End game", holding:liveNow, done:toAds, ask:ask \}\)/.test(HOST) && /function liveNow\(\)\{ return G\.status==="question" \|\| G\.status==="reveal" \|\| G\.status==="ready"; \}/.test(HOST));
show('a tablet panel hides by a class on the console, a phone gets a sheet during a game',
  cssHas(/#consoleView\.board-hidden #sidePanel\{display:none\}/) && cssHas(/body\.vp-live\.sheet-open #sidePanel\{display:block;position:fixed;/));

// THE CONTROL MAP: every control the console had before row 233 is still on the page, once.
var IDS = ['toAdsBtn', 'statusText', 'hostErrBar', 'hostErrText', 'hostErrX', 'signinView', 'connectView', 'codeIn', 'connectBtn', 'consoleView', 'overBanner', 'runPanel',
  'hostSettings', 'buzzerRow', 'cfgBuzzer', 'cfgBuzzWhere', 'soundsRow', 'cfgSounds', 'autoRevealRow', 'cfgAutoReveal', 'cfgAutoSecs', 'tvHint', 'tvSoundNote', 'setupBlock',
  'setSel', 'triviaPrize', 'cfgCount', 'setupQs', 'lobbyWait', 'prField', 'cfgRoundType', 'paperField', 'paperPrintBtn', 'paperRound', 'triviaAdv', 'cfgTime', 'cfgBase',
  'cfgSpeed', 'cfgDouble', 'cfgDoubleLast', 'weekBanner', 'startBar', 'startBtn', 'planHold', 'cancelLobbyBtn', 'liveBlock', 'tvPreview', 'tvPreviewFrame', 'runBody',
  'playerCount', 'playerList', 'roundPin', 'hostBoard', 'ovgModal', 'paperModal'];
var missing = IDS.filter(function (id) { return (HOST.match(new RegExp('id="' + id + '"', 'g')) || []).length !== 1; });
show('control map: all ' + IDS.length + ' controls and areas of the old console are on the page, each once', missing.length === 0, missing.join(','));
var IDS_JS = ['firstQBtn', 'revealBtn', 'nobodyAgain', 'finGo', 'finSkip', 'finAgain', 'autoRevealNote', 'finLine', 'triviaLoved'];
var missingJs = IDS_JS.filter(function (id) { return HOST.indexOf('id="' + id + '"') < 0 && HOST.indexOf('.id="' + id + '"') < 0; });
show('control map: the moment buttons keep their ids (First question, Reveal, Start a new round, Reveal leaderboard, skip)', missingJs.length === 0, missingJs.join(','));
var words = ['"Open lobby"', '"Start round"', '>Close lobby<', '"First question"', '"Reveal answer"', '"Close the question"', '"Next question"', '"Reveal leaderboard"', '"Start a new round"', '"End round"', 'End game', '"Show the whole leaderboard now"'];
var lostW = words.filter(function (w) { return HOST.indexOf(w) < 0; });
show('the buttons keep their words (suites and hosts find them by them)', lostW.length === 0, lostW.join(','));
show('M3: a phone under 700 high shows the Next up card as one line, "Next up: <question>" (re-check: 360x640 too)',
  /@media \(max-width:767px\) and \(max-height:700px\)\{\n    body\.vp-live \.nextup\{padding:6px 10px;margin-top:6px\}\n    body\.vp-live \.nextup \.nuh\{display:none\}/.test(HOST) && cssHas(/body\.vp-live \.nextup \.nut::before\{content:"Next up: "/));
show('M3: a phone up to 660 high (320x568, 360x640) does not draw Next up on the question (the peek strip took its room); 375x667 shows it as one line',
  /@media \(max-width:767px\) and \(max-height:660px\)\{\n    body\.vp-live \.nextup\.nu-q\{display:none\}\n  \}/.test(HOST) && !/and \(max-height:700px\)\{\n    body\.vp-live \.nextup\.nu-q\{display:none\}/.test(HOST));
show('M3 (re-check 3): the hold in the bar is in plain words on every moment (the reveal\'s End round is a .btn.big: no uppercase, no letter spacing), so the bar does not grow to three lines',
  cssHas(/\n  \.vp-runbar>\.btn\.vp-press\{text-transform:none;letter-spacing:0\}\n/) && HOST.indexOf('.vp-runbar>.btn.vp-press{text-transform:none') > HOST.indexOf('.btn.big{width:100%;padding:16px;font-size:16px;text-transform:uppercase'));
show('M3 (re-check 3): 360 wide and under the right answer is marked by the tick alone, so a two-word answer keeps one line on the reveal',
  /@media \(max-width:360px\)\{\n    body\.vp-live \.opt \.ck\{font-size:0\}\n    body\.vp-live \.opt \.ck::before\{content:"\\2713";font-size:14px\}\n  \}/.test(HOST));
show('M3: a phone 701 to 860 high (390x844) shows the question\'s Next up as one line, no answer chips',
  /@media \(max-width:767px\) and \(min-height:701px\) and \(max-height:860px\)\{\n    body\.vp-live \.nextup\.nu-q \.nut\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}\n    body\.vp-live \.nextup\.nu-q \.nuopts,body\.vp-live \.nextup\.nu-q \.qimg-h\{display:none\}/.test(HOST));
show('M3: under 600 high the gutters, card and answer rows give back a few px (text stays 15 px and up)',
  /@media \(max-width:767px\) and \(max-height:600px\)\{\n    body\.vp-live \.wrap\{padding-top:8px\}\n    body\.vp-live \.runpanel\{padding:10px\}\n    body\.vp-live \.qwrap\{padding:9px 12px;margin-bottom:6px\}\n    body\.vp-live \.qtext-h\{line-height:1\.18;margin-bottom:6px\}\n    body\.vp-live \.qmeta\{margin-bottom:4px\}\n    body\.vp-live \.opt\{padding:5px 10px;margin-bottom:4px\}/.test(HOST));
var small360 = HOST.indexOf('@media (max-width:360px){\n    .vp-runbar>.btn,#startBar.vp-actionbar>.btn{padding:8px;font-size:15px;letter-spacing:0}');
show('M3: the 360-wide bar block comes AFTER the bar\'s own rules (before them it never applied and "Press and hold" wrapped at 320)',
  small360 > 0 && small360 > HOST.indexOf('.vp-runbar>.btn,#startBar.vp-actionbar>.btn{width:auto!important;margin:0!important;min-height:60px;'));
show('a phone during a game keeps 120 px under the stage too (a page that scrolls, the paper scores form, never ends under the bar)',
  cssHas(/body\.vp-live \.wrap\{padding:10px 16px calc\(120px \+ env\(safe-area-inset-bottom,0px\)\)\}/) && !cssHas(/body\.vp-live \.wrap\{padding:10px 16px 22px\}/));
show('the reveal\'s "Show the whole leaderboard now" is small and at the LEFT of the bar, never stretched into the bottom right',
  cssHas(/\.vp-runbar>#finSkip\{flex:0 0 auto;margin-right:auto!important\}/));
show('M3: a tap on the Next up card opens it in full', /d\.addEventListener\("click", function\(\)\{ d\.classList\.toggle\("open"\); \}\);/.test(liftOr('nextUpPanel')) && cssHas(/body\.vp-live \.nextup\.open \.nut\{white-space:normal\}/));
show('S3: Close lobby sits 24 px from Start round in the start bar', cssHas(/#startBar\.vp-actionbar\{column-gap:24px\}/));
var added = HOST.slice(HOST.indexOf('/* ---- ONE SCREEN PER MOMENT'), HOST.indexOf('</style>'));
show('no em dash in the new rules', added.indexOf('\u2014') < 0 && HOLD.indexOf('\u2014') < 0);

print(bad ? ('\n' + bad + ' of ' + ran + ' checks failed') : ('\nALL ' + ran + ' CHECKS PASSED'));
