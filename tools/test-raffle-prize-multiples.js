/* TAP A PRIZE THREE TIMES, DRAW IT THREE TIMES (Erica Hotel demo, 17 Dec 2026).

   "Multiples of each raffle prize by tapping didn't work." On the raffle console's step 1 ("Tap each
   prize, in the order you will draw them") a second tap on a lit prize chip took it OFF tonight's list,
   so three meat trays could never be set up by tapping. Now every tap adds one more, the chip shows the
   count ("x3") and a minus that takes one off, and each copy is its own draw on the list with its own
   ticket once won.

   Every check RUNS the shipped code, lifted out of the page by name, against a fake page.

   Run:  jsc tools/test-raffle-prize-multiples.js
         jsc tools/test-raffle-prize-multiples.js -- /path/to/other/host.html   (to prove it goes red)
*/
var PAGE = (typeof arguments !== 'undefined' && arguments.length) ? arguments[0] : 'venueplay/app/raffle/host.html';
var H = readFile(PAGE);
if (!H || H.length < 5000) throw new Error('could not read ' + PAGE);
var PASS = 0, FAIL = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAIL++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); }
}
function block(i, what) {
  if (i < 0) throw new Error('cannot find ' + what + ' in ' + PAGE + ': a test that cannot find its subject cannot fail');
  var d = 0, k = H.indexOf('{', i);
  do { if (H[k] === '{') d++; else if (H[k] === '}') d--; k++; } while (d > 0 && k < H.length);
  return H.slice(i, k);
}
function lift(name) { return block(H.indexOf('function ' + name + '('), name) + '\n'; }
function liftMaybe(name) { return H.indexOf('function ' + name + '(') < 0 ? '' : lift(name); }

/* a fake page */
function El(id) { this.id = id; this.value = ''; this.checked = false; this._h = ''; this.textContent = ''; this.className = ''; this.kids = []; this.attrs = {}; }
Object.defineProperty(El.prototype, 'innerHTML', { get: function () { return this._h; }, set: function (v) { this._h = String(v); if (this._h === '') this.kids = []; } });   // innerHTML="" empties it, as a browser does
El.prototype.appendChild = function (k) { this.kids.push(k); };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
El.prototype.getAttribute = function (k) { return this.attrs.hasOwnProperty(k) ? this.attrs[k] : null; };
var els = {}, handlers = {};
function $(id) { if (!els[id]) els[id] = new El(id); return els[id]; }
El.prototype.addEventListener = function (ev, fn) { handlers[this.id + ':' + ev] = fn; };
var document = { createElement: function () { return new El(''); } };
var G = { prizes: [], prizeIdx: 0, savedPrizes: ['$50 bar tab', 'Meat Tray', 'Seafood Platter'], jackOn: false, results: [] };
var renders = 0, saves = 0;
function renderPrizeList() { renders++; renderPresets(); }
function saveRaffle() { saves++; }
function savePrize(p) { G.savedPrizes.unshift(p); }
function liquorBlocked() { return false; }
function hostError() {} function clearHostErrorIf() {} function show() {}

eval(lift('esc') + lift('undrawnIndex') + liftMaybe('undrawnCount') + liftMaybe('lastUndrawnIndex') + lift('renderPresets') + lift('addPrize') + lift('removePrize') + lift('wonTicket'));
var hs = H.indexOf('$("prizePresets").addEventListener("click", function(e){');
eval(block(hs, 'the prize chip tap handler') + ');');
var tapChips = handlers['prizePresets:click'];
if (!tapChips) throw new Error('the prize chip tap handler did not register');

function chip(label) { for (var i = 0; i < els.prizePresets.kids.length; i++) if (els.prizePresets.kids[i].getAttribute('data-p') === label) return els.prizePresets.kids[i]; return null; }
function tap(label, minus) {
  var b = chip(label);
  var target = { closest: function (sel) { if (sel === '[data-minus]') return minus ? {} : null; if (sel.indexOf('button[data-p]') === 0) return b; return null; } };
  tapChips({ target: target });
}
renderPresets();

print('');
print('tapping a saved prize several times adds it several times');
tap('Meat Tray'); tap('Meat Tray'); tap('Meat Tray');
check('three taps on Meat Tray put three Meat Trays on tonight\'s list (it used to take the lit one off on the second tap)',
  G.prizes.length === 3 && G.prizes.every(function (p) { return p === 'Meat Tray'; }), G.prizes);
tap('$50 bar tab'); tap('Meat Tray');
check('taps in any order go on in tap order, each a draw of its own', G.prizes.join('|') === 'Meat Tray|Meat Tray|Meat Tray|$50 bar tab|Meat Tray', G.prizes);
var mt = chip('Meat Tray');
check('the Meat Tray chip is lit and shows x4', mt.className === 'on' && /data-n="4"/.test(mt.innerHTML) && /class="pn"/.test(mt.innerHTML), mt.innerHTML);
check('a chip on the list once is lit with no count shown', chip('$50 bar tab').className === 'on' && !/class="pn"/.test(chip('$50 bar tab').innerHTML), chip('$50 bar tab').innerHTML);
check('a chip not on the list is not lit and has no minus', chip('Seafood Platter').className !== 'on' && !/data-minus/.test(chip('Seafood Platter').innerHTML), chip('Seafood Platter').innerHTML);
check('the chip\'s text stays the prize alone (the count and minus are drawn by CSS)', /^Meat Tray(<span|$)/.test(mt.innerHTML), mt.innerHTML);
check('the count and minus are drawn by the page\'s CSS', /\.presets button \.pn::before\{content:"x" attr\(data-n\)\}/.test(H) && /\.presets button \.pm::before\{content:/.test(H));
check('the chips do not wait on a double-tap zoom on an iPad (touch-action:manipulation)', /\.presets button\{[^}]*touch-action:manipulation/.test(H));

print('');
print('the minus takes one off, the last one still to draw');
tap('Meat Tray', true);
check('the minus on Meat Tray takes one Meat Tray off, the last on the list', G.prizes.join('|') === 'Meat Tray|Meat Tray|Meat Tray|$50 bar tab', G.prizes);
tap('$50 bar tab', true);
check('the minus on a single prize takes it off the list', G.prizes.join('|') === 'Meat Tray|Meat Tray|Meat Tray', G.prizes);
check('and its chip goes dark', chip('$50 bar tab').className !== 'on', chip('$50 bar tab').className);

print('');
print('drawn copies stay, each with its own ticket');
G.prizeIdx = 1; G.results = [{ prize: 'Meat Tray', numText: '017', outcome: 'claimed' }];
renderPresets();
check('with one Meat Tray drawn, the chip counts the two still to draw', /data-n="2"/.test(chip('Meat Tray').innerHTML), chip('Meat Tray').innerHTML);
tap('Meat Tray', true); tap('Meat Tray', true);
check('the minus never takes off a Meat Tray already drawn', G.prizes.length === 1 && G.prizeIdx === 1, G.prizes);
G.prizes = ['Meat Tray', 'Meat Tray', 'Meat Tray']; G.prizeIdx = 2;
G.results = [{ prize: 'Meat Tray', numText: '042', outcome: 'claimed' }, { prize: 'Meat Tray', numText: '009', outcome: 'no_show' }, { prize: 'Meat Tray', numText: '017', outcome: 'claimed' }];   // newest first
check('the first Meat Tray drawn shows its own ticket', wonTicket('Meat Tray', 0) === '017', wonTicket('Meat Tray', 0));
check('the second Meat Tray drawn shows its own ticket, not the first one\'s', wonTicket('Meat Tray', 1) === '042', wonTicket('Meat Tray', 1));

print('');
if (FAIL) { print(PASS + ' passed, ' + FAIL + ' failed'); throw new Error(FAIL + ' failed'); }
print('ALL ' + PASS + ' CHECKS PASSED');
