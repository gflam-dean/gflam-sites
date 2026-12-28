/* ONE TAP, ONE STEP ON THE HOST CONSOLES (touch run 27 Dec 2026, INBOX 1412, Jobs rows 884 to 887;
   venue-enrich/builds/touch-run-27dec.md items 1 to 6).

   This RUNS the real /app/vp-tapguard.js with a fake clock and a small fake DOM, the real renderPresets of the raffle console
   and the real belowLeast of /app/vp-gamesetup.js, and reads the pages for what cannot run here (the script tag and the
   install line, the CSS of the chip, the minus and the switches). The touches themselves are replayed in Chrome by
   tools/host-double-tap-in-chrome.test.py.

     1. a second finger tap within 600 ms on a trivia main button is swallowed; after 600 ms a tap works; a keyboard or a
        script click (event.detail 0) is never held back
     2. a button that has just come into the spot (Reveal answer -> Next question) ignores taps for 600 ms; a repaint with
        the same buttons does not
     3. the console installs the guard on its action areas (#runBody and #startBar) and leaves the hold to end alone
     4. the raffle prize chip keeps its size: the minus has its place on every chip, hidden and inert until the prize is on
        the list; the count sits on the corner; the minus's tap target is 44 x 44
     6. the trivia console's On/Off switches: a 44 px tall tap target, the 30 px look kept
     5. Change setup: rounds a night 0 says "Rounds a night must be at least 1" and the screen stays

   Run from the repo root:  jsc tools/test-host-double-tap.js
*/
var GUARD = readFile('venueplay/app/vp-tapguard.js');
var HOST = readFile('venueplay/app/trivia/host.html');
var RAFFLE = readFile('venueplay/app/raffle/host.html');
var SETUP = readFile('venueplay/app/vp-gamesetup.js');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + extra : '')); if (!c) bad++; }
function liftFrom(src, name, where) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + where + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}

var window = {};
(new Function('window', GUARD))(window);
var VPTapGuard = window.VPTapGuard;
show('vp-tapguard.js defines VPTapGuard with make and install, 600 ms', !!VPTapGuard && typeof VPTapGuard.make === 'function' && typeof VPTapGuard.install === 'function' && VPTapGuard.MS === 600, String(VPTapGuard && VPTapGuard.MS));

/* ---- 1. the rule, fake clock ---- */
print('\n1. a second finger tap within 600 ms is swallowed');
var NOW = 10000;
var g = VPTapGuard.make({ now: function () { return NOW; } });
var TAP = { detail: 1 }, KEY = { detail: 0 };
show('the first tap goes through', g.allow(TAP) === true);
NOW += 90;  show('a second tap 90 ms later is swallowed', g.allow(TAP) === false);
NOW += 130; show('a second tap 220 ms after the first is swallowed', g.allow(TAP) === false);
NOW += 381; show('a tap 601 ms after the first goes through', g.allow(TAP) === true);
NOW += 100; show('a keyboard or script click (detail 0) 100 ms later is never held back', g.allow(KEY) === true);
NOW += 100; show('...and it did not start a window of its own (the finger tap 200 ms after the last finger tap is still swallowed)', g.allow(TAP) === false);
NOW += 1000; show('a tap well after goes through', g.allow(TAP) === true);

/* ---- 2. a button just come into the spot ---- */
print('\n2. a button that has just come into the spot ignores taps for 600 ms');
NOW = 50000;
var g2 = VPTapGuard.make({ now: function () { return NOW; } });
g2.look([':Reveal answer', ':End round']);
NOW += 2000; g2.look([':Reveal answer', ':End round']);
show('a repaint with the same buttons makes nothing inert: a tap goes through', g2.allow(TAP) === true);
NOW += 2000; g2.look([':Next question', ':End round']);    // the automatic reveal swapped the button as the host taps
NOW += 120; show('120 ms after Reveal answer became Next question, a tap is swallowed', g2.allow(TAP) === false);
NOW += 300; show('420 ms after, still swallowed', g2.allow(TAP) === false);
NOW += 200; show('620 ms after, a tap on Next question goes through', g2.allow(TAP) === true);

/* ---- install over a small fake DOM: the console's flow ---- */
function El(tag, id) { this.tagName = tag.toUpperCase(); this.id = id || ''; this.children = []; this.parentNode = null; this.style = {}; this._t = ''; this.cls = {}; this.listeners = {};
  var self = this; this.classList = { contains: function (c) { return !!self.cls[c]; }, add: function (c) { self.cls[c] = 1; } }; }
Object.defineProperty(El.prototype, 'textContent', { get: function () { return this.children.length ? this.children.map(function (c) { return c.textContent; }).join('') : this._t; }, set: function (v) { this._t = String(v); this.children = []; } });
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
El.prototype.clear = function () { this.children.forEach(function (c) { c.parentNode = null; }); this.children = []; };
El.prototype.querySelectorAll = function (sel) { var out = []; (function w(n) { n.children.forEach(function (c) { if (c.tagName === 'BUTTON') out.push(c); w(c); }); })(this); return out; };
El.prototype.closest = function (sel) { for (var n = this; n; n = n.parentNode) if (n.tagName === 'BUTTON') return n; return null; };
El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
var BODY = new El('div', 'runBody'), BAR = new El('div', 'startBar'), MENU = new El('div', 'menu');
var CAPTURE = [];
var DOC = { getElementById: function (id) { return { runBody: BODY, startBar: BAR, menu: MENU }[id] || null; },
  addEventListener: function (t, f, cap) { if (t === 'click' && cap === true) CAPTURE.push(f); } };
function click(btn, detail) {   // the browser: capture listeners on the document first, then the button's own unless stopped
  var ev = { target: btn, detail: detail === undefined ? 1 : detail, stopped: false, prevented: false };
  ev.preventDefault = function () { ev.prevented = true; }; ev.stopImmediatePropagation = function () { ev.stopped = true; }; ev.stopPropagation = ev.stopImmediatePropagation;
  CAPTURE.forEach(function (f) { if (!ev.stopped) f(ev); });
  if (!ev.stopped) (btn.listeners.click || []).forEach(function (f) { f(ev); });
  return ev;
}
NOW = 90000;
var LOG = [];
var gi = VPTapGuard.install(DOC, ['runBody', 'startBar'], { now: function () { return NOW; } });
show('install puts ONE capture click listener on the document', CAPTURE.length === 1, CAPTURE.length);
function paintQuestion() { BODY.clear(); var b = new El('button', 'revealBtn'); b.textContent = 'Reveal answer'; b.addEventListener('click', function () { LOG.push('/host/reveal'); paintReveal(); }); BODY.appendChild(b); var e = new El('button'); e.textContent = 'End round'; e.classList.add('vp-press'); BODY.appendChild(e); gi.relook(); return b; }
function paintReveal() { BODY.clear(); var b = new El('button'); b.textContent = 'Next question'; b.addEventListener('click', function () { LOG.push('/host/question'); paintQuestion(); }); BODY.appendChild(b); gi.relook(); return b; }
var rv = paintQuestion();
NOW += 5000;
click(rv); var nx = BODY.children[0];
show('a tap on Reveal answer sends /host/reveal and draws Next question in its place', LOG.join() === '/host/reveal' && nx.textContent === 'Next question', LOG.join());
NOW += 90; var e2 = click(nx);
show('the second tap of a 90 ms double tap lands on Next question and is swallowed: no /host/question, the answer stays up', LOG.join() === '/host/reveal' && e2.stopped && e2.prevented && BODY.children[0] === nx, LOG.join());
NOW += 130; click(nx);
show('a 220 ms second tap is swallowed too', LOG.join() === '/host/reveal', LOG.join());
NOW += 700; click(nx);
show('a deliberate tap on Next question once the 600 ms are over goes through', LOG.join() === '/host/reveal,/host/question', LOG.join());
var rv2 = BODY.children[0];
NOW += 100; var ek = click(rv2, 0);
show('Enter on the keyboard (a click with no pointer) on the fresh Reveal answer is never held back', LOG.join() === '/host/reveal,/host/question,/host/reveal' && !ek.stopped, LOG.join());
var mb = new El('button', 'menuBtn'); mb.textContent = 'Menu'; var menuHits = 0; mb.addEventListener('click', function () { menuHits++; }); MENU.appendChild(mb);
NOW += 10; click(mb); NOW += 50; click(mb);
show('a button outside the action areas (the menu) is not guarded', menuHits === 2, menuHits);
paintQuestion(); var hold = BODY.children[1], holdHits = 0; hold.addEventListener('click', function () { holdHits++; });
NOW += 5; click(hold);
show('the hold to end (.vp-press) is left alone: its click reaches it', holdHits === 1, holdHits);
/* Open lobby -> Start round: the same button, its words change */
NOW += 5000;
var sb = new El('button', 'startBtn'); sb.textContent = 'Open lobby'; BAR.appendChild(sb); gi.relook();
var starts = [];
sb.addEventListener('click', function () { if (sb.textContent === 'Open lobby') { starts.push('/session'); sb.textContent = 'Start round'; } else starts.push('/host/game'); gi.relook(); });
NOW += 2000; click(sb); NOW += 90; click(sb);
show('Open lobby double tap: the lobby opens once and the round does not start', starts.join() === '/session', starts.join());
NOW += 2000; click(sb);
show('...and Start round works on a later tap', starts.join() === '/session,/host/game', starts.join());
/* the label changed on its own (a reply landing late) and the finger taps 300 ms later */
var g3late = VPTapGuard.make({ now: function () { return NOW; } }); g3late.look(['startBtn:Opening...']); NOW += 5000; g3late.look(['startBtn:Start round']); NOW += 300;
show('a tap 300 ms after the start button changed its words on a late reply is swallowed', g3late.allow(TAP) === false);

/* ---- 2b. the same words for a NEW step (review 28 Dec 2026, SHOULD 1) ---- */
print('\n2b. a new step whose button has the same words (a paper round, slow reply) is still a new button');
var BODY2 = new El('div', 'runBody'), BAR2 = new El('div', 'startBar'), CAP2 = [], KEY2 = [];
var DOC2 = { getElementById: function (id) { return { runBody: BODY2, startBar: BAR2 }[id] || null; },
  addEventListener: function (t, f, cap) { if (cap === true) (t === 'click' ? CAP2 : KEY2).push(f); } };
var STEP = { st: 'reveal', q: 1 }, LOG2 = [];
var g2b = VPTapGuard.install(DOC2, ['runBody', 'startBar'], { now: function () { return NOW; }, moment: function () { return STEP.st + ':' + STEP.q; } });
function click2(btn, detail) { var ev = { target: btn, detail: detail === undefined ? 1 : detail, stopped: false };
  ev.preventDefault = function () { ev.prevented = true; }; ev.stopImmediatePropagation = function () { ev.stopped = true; };
  CAP2.forEach(function (f) { if (!ev.stopped) f(ev); }); if (!ev.stopped) (btn.listeners.click || []).forEach(function (f) { f(ev); }); return ev; }
function paperNext() { BODY2.clear(); var b = new El('button'); b.textContent = 'Next question'; b.addEventListener('click', function () { LOG2.push('/host/question ' + STEP.q); }); BODY2.appendChild(b); g2b.relook(); return b; }
NOW = 200000; var pn = paperNext(); NOW += 3000;
click2(pn);                                          // tap 1: the Worker is slow
NOW += 900; STEP.q = 2; pn = paperNext();            // the reply lands at 900 ms: question 2, the SAME words on an id-less button
NOW += 50; var e950 = click2(pn);                    // the impatient tap at 950 ms
show('paper round, reply at 900 ms, a tap at 950 ms on the new "Next question" (same words, no id) is swallowed: question 2 is not skipped', LOG2.length === 1 && e950.stopped, LOG2.join());
NOW += 700; click2(pn);
show('...and a tap once its 600 ms are over goes through', LOG2.length === 2 && LOG2[1] === '/host/question 2', LOG2.join());
NOW += 2000; g2b.relook(); g2b.relook(); NOW += 10; var pn2 = BODY2.children[0], ee = click2(pn2);
show('a repaint of the same step (same words, same moment) makes nothing inert', !ee.stopped && LOG2.length === 3, LOG2.join());

/* ---- 2c. a key held down (review 28 Dec 2026, SHOULD 3) ---- */
print('\n2c. a held Enter never fires the step twice');
function key2(btn, key, repeat) { var ev = { target: btn, key: key, repeat: repeat, stopped: false, prevented: false };
  ev.preventDefault = function () { ev.prevented = true; }; ev.stopImmediatePropagation = function () { ev.stopped = true; };
  KEY2.forEach(function (f) { if (!ev.stopped) f(ev); }); return ev; }
show('install puts ONE capture keydown listener on the document', KEY2.length === 1, KEY2.length);
var k1 = key2(pn2, 'Enter', false), k2 = key2(pn2, 'Enter', true), k3 = key2(pn2, ' ', true), k4 = key2(pn2, 'a', true);
show('one press of Enter is never held back', !k1.prevented && !k1.stopped);
show('Enter held down (auto-repeat) is swallowed: no second step', k2.prevented && k2.stopped);
show('Space held down is swallowed too; any other key is left alone', k3.prevented && !k4.prevented);
var outB = new El('button'); outB.textContent = 'Menu';
show('a held key on a button outside the action areas is left alone', !key2(outB, 'Enter', true).prevented);

/* ---- 2d. labelsIn leaves out a hidden button (review 28 Dec 2026, NIT 5) ---- */
var LB = new El('div', 'runBody'), lb1 = new El('button', 'a'), lb2 = new El('button', 'b'); lb1.textContent = 'Shown'; lb2.textContent = 'Hidden'; lb2.style.display = 'none'; LB.appendChild(lb1); LB.appendChild(lb2);
var lbl = VPTapGuard.labelsIn({ getElementById: function (id) { return id === 'runBody' ? LB : null; } }, ['runBody'], function () { return 'question:3'; });
show('labelsIn: the step first, then the shown buttons, never one hidden with display:none', lbl.join('|') === '@question:3|a:Shown', lbl.join('|'));

/* ---- 2e. the clock still running: Reveal needs two taps, a moment apart (Dean 6 Nov 2026; review SHOULD 2) ---- */
print('\n2e. clock running: Tap again to reveal now');
var TQ = [], REV = [];
function fst(f, ms) { TQ.push({ at: NOW + ms, f: f }); return TQ.length; }
function fct(id) { if (id && TQ[id - 1]) TQ[id - 1].f = null; }
function runTimers() { TQ.forEach(function (t) { if (t.f && t.at <= NOW) { var f = t.f; t.f = null; f(); } }); }
var revealTap = (new Function('remainingSecs', 'allAnswered', 'reveal', 'setTimeout', 'clearTimeout',
  'var REVEAL_ARM_MS=' + (HOST.match(/var REVEAL_ARM_MS=(\d+);/) || [0, 'NaN'])[1] + ';\n' + liftFrom(HOST, 'revealTap', 'trivia/host.html') + 'return revealTap;'))(
  function () { return 20; }, function () { return false; }, function () { REV.push(NOW); }, function (f, ms) { return fst(function () { f(); g2b.relook(); }, ms); }, fct);
function armBtn() { BODY2.clear(); var b = new El('button', 'revealBtn'); b.textContent = 'Reveal answer';
  b.attrs = {}; b.setAttribute = function (k, v) { this.attrs[k] = String(v); }; b.getAttribute = function (k) { return this.attrs.hasOwnProperty(k) ? this.attrs[k] : null; }; b.removeAttribute = function (k) { delete this.attrs[k]; };
  b.addEventListener('click', function () { revealTap(b); g2b.relook(); }); BODY2.appendChild(b); g2b.relook(); return b; }
STEP.st = 'question'; STEP.q = 5; NOW += 5000; var ab = armBtn(); NOW += 2000;
click2(ab);
show('the first tap with time on the clock arms it ("Tap again to reveal now"), nothing revealed', ab.textContent === 'Tap again to reveal now' && REV.length === 0, ab.textContent);
NOW += 90; click2(ab);
show('a fast double tap stops there: the 90 ms second tap is swallowed, still "Tap again", nothing revealed', ab.textContent === 'Tap again to reveal now' && REV.length === 0, [ab.textContent, REV.length]);
NOW += 610; runTimers(); click2(ab);
show('a third tap 700 ms after the first reveals', REV.length === 1, REV.length);
NOW += 5000; ab = armBtn(); NOW += 2000; click2(ab);
NOW += 4100; runTimers();
show('the arming runs out after 4 s: the button says Reveal answer again', ab.textContent === 'Reveal answer' && ab.getAttribute('data-armed') === null, ab.textContent);
NOW += 300; var e43 = click2(ab);
show('a tap 300 ms after it ran out is swallowed (the words just changed: 4.0 to 4.6 s, NIT 1, documented)', e43.stopped && REV.length === 1, REV.length);
NOW += 400; click2(ab);
show('a tap after 4.6 s needs arming again: it arms, it does not reveal', ab.textContent === 'Tap again to reveal now' && REV.length === 1, [ab.textContent, REV.length]);

/* ---- 3. the console loads it ---- */
print('\n3. the trivia console installs it');
show('trivia/host.html loads /app/vp-tapguard.js', /<script src="\/app\/vp-tapguard\.js"><\/script>/.test(HOST));
show('trivia/host.html installs the guard on #runBody and #startBar, with the step it is on (tapMoment: status, game, question seq; Punters Reckon adds its round and board) as its moment', /if\(window\.VPTapGuard\) G\.tapGuard=VPTapGuard\.install\(document, \["runBody","startBar"\], \{ moment:tapMoment \}\)/.test(HOST) && /var k=G\.status\+":"\+\(G\.gameId\|\|""\)\+":"\+\(\(G\.current && G\.current\.qseq\)\|\|0\);/.test(HOST));
show('vp-tapguard.js skips the press and hold (.vp-press)', /classList\.contains\("vp-press"\)\) return;/.test(GUARD));
show('vp-tapguard.js listens in the capture phase and swallows the whole click', /doc\.addEventListener\("click", function \(e\) \{[\s\S]*?e\.preventDefault\(\); e\.stopImmediatePropagation\(\);\s*\}, true\);/.test(GUARD));
show('the main buttons do not wait on a double-tap zoom (touch-action:manipulation), the hold keeps touch-action:none', /#runBody button:not\(\.vp-press\),#startBar button\{touch-action:manipulation\}/.test(HOST) && /\.btn\.vp-press\{[^}]*touch-action:none/.test(HOST));

/* ---- 4. the raffle chip ---- */
print('\n4. the raffle prize chip keeps its size; the minus is 44 x 44');
var G = { savedPrizes: ['Meat Tray', '$100 Bar Tab', 'Seafood Platter'], prizes: ['Meat Tray', 'Meat Tray', 'Meat Tray', '$100 Bar Tab'], prizeIdx: 0 };
function RE(tag) { this.tagName = tag; this.kids = []; this.attrs = {}; this.innerHTML = ''; this.className = ''; this.type = ''; this.textContent = ''; }
RE.prototype.appendChild = function (c) { this.kids.push(c); return c; };
RE.prototype.setAttribute = function (k, v) { this.attrs[k] = v; };
var PW = new RE('div');
var rdoc = { createElement: function (t) { return new RE(t); } };
var rsrc = liftFrom(RAFFLE, 'undrawnCount', 'raffle/host.html') + liftFrom(RAFFLE, 'renderPresets', 'raffle/host.html') + 'return renderPresets;';
var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
var renderPresets = (new Function('G', '$', 'document', 'esc', rsrc))(G, function (id) { return PW; }, rdoc, esc);
PW.innerHTML = ''; renderPresets = (function (f) { return function () { PW.kids = []; f(); }; })(renderPresets);
renderPresets();
function chipOf(p) { return PW.kids.filter(function (b) { return b.attrs['data-p'] === p; })[0]; }
var meat = chipOf('Meat Tray'), tab = chipOf('$100 Bar Tab'), sea = chipOf('Seafood Platter');
show('a prize not on the list still has the minus\'s place, hidden and with no minus action', /<span class="pm off" aria-hidden="true"><\/span>$/.test(sea.innerHTML) && !/data-minus/.test(sea.innerHTML), sea.innerHTML);
show('a prize on the list once: the minus, live, and no count', /<span class="pm" data-minus="1" aria-hidden="true"><\/span>$/.test(tab.innerHTML) && !/class="pn"/.test(tab.innerHTML), tab.innerHTML);
show('Meat Tray x3: the count and the live minus', /<span class="pn" data-n="3"><\/span><span class="pm" data-minus="1"/.test(meat.innerHTML), meat.innerHTML);
show('every chip has exactly one minus place, whatever its count (so it is the same width at x0, x1 and x5)', [meat, tab, sea].every(function (b) { return (b.innerHTML.match(/class="pm/g) || []).length === 1; }));
function cssRule(sel) { var i = RAFFLE.indexOf('  ' + sel + '{'); if (i < 0) return ''; return RAFFLE.slice(i, RAFFLE.indexOf('}', i) + 1); }
var pmR = cssRule('.presets button .pm'), offR = cssRule('.presets button .pm.off'), pnR = cssRule('.presets button .pn'), chipR = (RAFFLE.match(/  \.presets button\{position:relative\}/) || [''])[0];
show('the minus\'s tap target is 44 x 44 px', /width:44px/.test(pmR) && /height:44px/.test(pmR), pmR);
show('...and it takes the 22 px the pill always took in the chip (negative margins), so the chip is no taller', /margin:-11px -11px -11px -4px/.test(pmR), pmR);
show('the pill drawn inside stays 22 px', /\.presets button \.pm::before\{content:"\\2212";[^}]*min-width:22px;height:22px/.test(RAFFLE));
show('the hidden minus keeps its place (visibility:hidden, not display:none)', /visibility:hidden/.test(offR) && !/display:none/.test(offR), offR);
show('the count sits on the chip\'s corner (absolute), so it never widens the chip, and never takes a tap', /position:absolute/.test(pnR) && /pointer-events:none/.test(pnR) && /position:relative/.test(chipR), pnR + ' | ' + chipR);

/* ---- 5. rounds 0 ---- */
print('\n5. Change setup: rounds a night 0 is said, the screen stays');
var belowLeast = (new Function(liftFrom(SETUP, 'belowLeast', 'vp-gamesetup.js') + 'return belowLeast;'))();
function row(label, v, min, kind) { var box = { value: v, getClientRects: function () { return [1]; } }; return { s: { kind: kind || 'number', label: label, min: min }, input: function () { return box; } }; }
show('rounds a night 0: "Rounds a night must be at least 1"', belowLeast([row('Rounds a night', '0', 1), row('Questions a round', '10', 1)]) === 'Rounds a night must be at least 1', belowLeast([row('Rounds a night', '0', 1)]));
show('questions a round 0 says its own name', belowLeast([row('Rounds a night', '2', 1), row('Questions a round', '0', 1)]) === 'Questions a round must be at least 1');
show('2 rounds of 8 says nothing', belowLeast([row('Rounds a night', '2', 1), row('Questions a round', '8', 1)]) === '');
show('an empty box is left to the usual rules', belowLeast([row('Rounds a night', '', 1)]) === '');
show('a text box is never judged as a number', belowLeast([row('Name', '0', 1, 'text')]) === '');
var saveFn = SETUP.slice(SETUP.indexOf('var save = F.btn(saveWords'), SETUP.indexOf('var vals = collect(), send'));
show('Save asks it before anything is saved or closed, says it in the message line and returns', /var low = belowLeast\(rows\); if \(low\) \{ msg\.textContent = low;[^\n]*?\} return; \}[^\n]*\n\s*save\.disabled = true;/.test(saveFn), saveFn.slice(0, 400));

/* ---- 6. switches ---- */
print('\n6. the trivia console\'s switches');
show('the On/Off switches (.seg.mini) keep their compact 30 px look (game-sounds pins the row at 44) and get a 44 px tall tap target (30 + 7 + 7)',
  /\.seg\.mini button\{flex:none;min-height:30px;/.test(HOST) && /\.seg\.mini button\{position:relative\}\.seg\.mini button::after\{content:"";position:absolute;left:0;right:0;top:-7px;bottom:-7px\}/.test(HOST));

print('\n' + (bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
