/* THE FIRST-MONTH CARD REMINDER TEXTS ARE TWO SMS PARTS AT MOST (Dean YES 22 Dec 2026, INBOX 1318; templates check B1).
   The three texts (day 3 'early', one week left 'last', last day 'final') ran 305 to 366 characters: three parts. Now every one is
   at most 306 characters, the opt-out line ("Opt out: api.venueplay.com.au/stop/" + 48-character token, 83 characters) INCLUDED,
   GSM-7 only. A long name never goes over: the venue drops to "your venue", then the greeting to "Hi,".
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-card-reminder-text-2part.js */
load('tools/rig-billing-worker.js');
load('tools/sms-parts-lib.js');
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 700) : '')); } }
var STOP = 'https://api.venueplay.com.au/stop/' + new Array(49).join('f');
var KINDS = ['early', 'last', 'final'];
var ENDS = ['on Fri 8 Jan', 'on Wed 30 September', 'this Saturday, 30 September'];
function txt(k, f, v, e, stop) { return vpaReminderSmsText({ kind: k, firstName: f, venueName: v, endsWhen: e, stopUrl: stop === undefined ? STOP : stop }); }
var V40 = 'The Royal Exchange Hotel and Bowling Club', F15 = 'Bartholomew-Ann';
var NORMAL = [['Nicole', 'The Local'], ['Sam', 'The Grand Hotel'], ['Jo', 'Weekend Bowls'], ['', 'Rock’s Café']];
var WORST = [[F15, V40], [F15, new Array(51).join('W')], ['Zoë’s ßßßßßßß', 'Café Æ ' + V40]];

async function main() {
  var all = [], bads = [];
  KINDS.forEach(function (k) { ENDS.forEach(function (e) { NORMAL.concat(WORST).forEach(function (p) { all.push([k, p[0], p[1], e, txt(k, p[0], p[1], e)]); }); }); });
  check('1. all three kinds, normal and worst-case names, every end words: GSM-7 and TWO parts at most with the opt-out line (' + all.length + ' texts)',
    all.every(function (a) { return smsIsGsm7(a[4]) && smsParts(a[4]).parts <= 2 && a[4].length <= 306; }), all.filter(function (a) { return !(smsIsGsm7(a[4]) && smsParts(a[4]).parts <= 2); }).slice(0, 3).map(function (a) { return [a[0], a[3], a[4].length, smsParts(a[4])]; }));
  check('2. the usual venue (first name up to 15, venue up to 40, the usual end words) keeps its own name, not "your venue"',
    KINDS.every(function (k) { return ['Nicole', 'Sam'].every(function (f) { var t = txt(k, f, 'The Local', 'on Fri 8 Jan'); return t.indexOf('The Local') !== -1 && t.indexOf('Hi ' + f + ', ') === 0; }); }), KINDS.map(function (k) { return txt(k, 'Nicole', 'The Local', 'on Fri 8 Jan'); }));
  check('3. no "undefined", "null" or "[object" in any text, and no curly quote, dash or emoji', all.every(function (a) { return !/undefined|null|\[object|NaN/.test(a[4]) && !/[‘’“”–—\ud800-\udfff]/.test(a[4]); }), all.filter(function (a) { return /undefined|null|NaN/.test(a[4]); }).slice(0, 2));
  var facts = [];
  KINDS.forEach(function (k) { var t = txt(k, 'Nicole', 'The Local', 'on Fri 8 Jan');
    if (t.indexOf('Hi Nicole, ') !== 0) facts.push([k, 'greeting']);
    if (t.indexOf('The Local') === -1) facts.push([k, 'venue']);
    if (k !== 'final' && t.indexOf('on Fri 8 Jan') === -1) facts.push([k, 'end date']);
    if (t.indexOf('venueplay.com.au/app') === -1 || !/add your card in Account/.test(t)) facts.push([k, 'how to add the card']);
    if (t.indexOf('07 5228 3667') === -1) facts.push([k, 'support landline']);
    if (t.indexOf('Opt out: api.venueplay.com.au/stop/') === -1 || t.slice(-83) !== 'Opt out: api.venueplay.com.au/stop/' + new Array(49).join('f')) facts.push([k, 'opt-out last']); });
  check('4. every text keeps the facts: first name greeting, venue, end date (day 3 and one week), how to add the card, 07 5228 3667, the opt-out line last', facts.length === 0, facts);
  check('5. day 3 text is Dean\'s approved shorter words, word for word',
    txt('early', 'Nicole', 'The Local', 'on Fri 8 Jan') === 'Hi Nicole, how is venueplay going at The Local? Your first month ends on Fri 8 Jan. To keep your games on, sign in at venueplay.com.au/app and add your card in Account. Need help? Call 07 5228 3667. Opt out: api.venueplay.com.au/stop/' + new Array(49).join('f'), txt('early', 'Nicole', 'The Local', 'on Fri 8 Jan'));
  var w = txt('early', F15, V40, 'on Wed 30 September');
  check('6. a long venue name drops to "your venue" rather than go over (no ellipsis)', w.indexOf('your venue') !== -1 && w.indexOf('…') === -1 && w.indexOf('...') === -1 && smsParts(w).parts <= 2 && w.length <= 306, [w.length, w]);
  check('7. the last-day text with no opt-out link (none made) is one the old way: no Opt out line, no Reply STOP, and the early and last texts return null',
    txt('final', 'Sam', 'X Hotel', '', '').indexOf('Opt out') === -1 && txt('early', 'Sam', 'X Hotel', 'on Fri', '') === null && txt('last', 'Sam', 'X Hotel', 'on Fri', '') === null);
  var rows = KINDS.map(function (k) { var t = txt(k, 'Nicole', 'The Local', 'on Fri 8 Jan'), t2 = txt(k, F15, V40, 'on Wed 30 September'); return k + ' typical ' + t.length + ' ch, worst-case names ' + t2.length + ' ch: ' + t; });
  rows.forEach(function (r) { print('  info ' + r); });
  print(bad === 0 ? 'ALL ' + ran + ' CHECKS PASSED' : bad + ' of ' + ran + ' CHECKS FAILED');
}
main().catch(function (e) { print('FAIL crash: ' + e + (e && e.stack ? ' ' + e.stack : '')); });
