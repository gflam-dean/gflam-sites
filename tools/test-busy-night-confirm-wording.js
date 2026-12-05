/* THE BUSY-NIGHT CONFIRM SCREENS SAY WHAT THE TERMS PROMISE (INBOX 842, 26 Nov 2026).

   The Terms: each extra player on a busy night is charged for that night, and the host confirms it on
   the screen before the game starts. The trivia and musical bingo screens said instead "The extra N
   player licences will be charged ... They stay valid for the rest of your billing period." That is
   untrue (the next busy night is charged again) and "licence" is the wrong word for either game
   (musical bingo is not bingo, and trivia needs no licence). Neither screen showed a price.

   This RUNS the real confirmOverage() lifted out of each host page, with a fake modal, and asserts
   the words the host reads. The per-player amount is shown ONLY when the Worker's 402 answer carries
   it (a rate we are handed), never a number typed into the page. Bingo's own screen is pinned unchanged.

   Run from the repo root:  jsc tools/test-busy-night-confirm-wording.js */
var ran = 0, bad = 0, drain = [];
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
function screen(file, cap, extra, rate) {
  var src = readFile(file), body = '', hidden = true, go = {}, cancel = {};
  var els = { ovgBody: { set innerHTML(v) { body = v; } }, ovgModal: { classList: { remove: function () { hidden = false; }, add: function () { hidden = true; } } }, ovgGo: go, ovgCancel: cancel };
  var $ = function (id) { return els[id]; };
  var fn = new Function('$', 'Promise', lift(src, 'confirmOverage') + '; return confirmOverage;')($, Promise);
  var p = (rate === undefined) ? fn(cap, extra) : fn(cap, extra, rate);
  return { text: body.replace(/<[^>]+>/g, ''), html: body, shown: !hidden, go: go, cancel: cancel, p: p };
}
['venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html'].forEach(function (f) {
  var nm = f.indexOf('trivia') >= 0 ? 'trivia' : 'musical bingo';
  var a = screen(f, 20, 4);
  print(nm + ', no rate handed over');
  show('the screen opens', a.shown);
  show('the word licence is gone (' + nm + ' needs none)', !/licen[cs]e/i.test(a.html), a.text);
  show('the untrue "valid for the rest of your billing period" is gone', !/billing period|stay valid/i.test(a.html), a.text);
  show('says the extra players are charged to the card', /charged to your nominated card/.test(a.text), a.text);
  show('says it is for tonight only', /tonight only/.test(a.text), a.text);
  show('says the host confirms before the game starts', /confirming this before the game starts/.test(a.text), a.text);
  show('names the real numbers: 24 playing, plan 20, 4 extra', /24/.test(a.text) && /20/.test(a.text) && /\b4 extra\b/.test(a.text), a.text);
  show('with no rate it types NO dollar figure of its own', a.text.indexOf('$') < 0, a.text);
  show('does not promise anything about who joins later (Dean has not decided)', !/joins|joined|later|from here/i.test(a.text), a.text);
  var one = screen(f, 20, 1);
  show('one extra player reads in the singular', /\b1 extra player\b/.test(one.text) && !/1 extra players/.test(one.text), one.text);
  var b = screen(f, 20, 4, 2);
  /* Was "$2.00 each" until 5 Dec 2026. Dean (INBOX 1143 (6)): all three screens say "$2 each, charged tonight". */
  show('with the Worker\'s $2 it says exactly "$2 each, charged tonight" and the total for the extras', b.text.indexOf('Extra players are $2 each, charged tonight to your nominated card.') >= 0 && /\$8\.00/.test(b.text), b.text);
  show('and never "$2.00 each", "next bill" or "half"', b.text.indexOf('$2.00 each') < 0 && !/next bill|half/i.test(b.text), b.text);
  show('still says the host confirms before the game starts', /confirming this before the game starts/.test(b.text), b.text);
  var c25 = screen(f, 20, 4, 2.5);
  show('a rate with cents is shown with its cents, from the Worker (never typed here)', c25.text.indexOf('$2.50 each, charged tonight') >= 0 && /\$10\.00/.test(c25.text), c25.text);
  ['x', 0, -1, NaN, null, Infinity].forEach(function (bad) {
    var c = screen(f, 20, 4, bad);
    show('a rate of ' + String(bad) + ' is not shown as money', c.text.indexOf('$') < 0, c.text);
  });
  var r1 = null, c1 = screen(f, 20, 4); c1.p.then(function (v) { r1 = v; }); c1.go.onclick();
  var r2 = null, c2 = screen(f, 20, 4); c2.p.then(function (v) { r2 = v; }); c2.cancel.onclick();
  drain.push(function () { show(nm + ': Start game still resolves true and Cancel still resolves false', r1 === true && r2 === false, r1 + ' / ' + r2); });
  print('');
});
var HOSTS = ['venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html'];
HOSTS.forEach(function (f) {
  var s = readFile(f);
  show(f + ': the 402 handler hands the Worker\'s rate (and only that) to the screen', /confirmOverage\(cap, ?extra, ?data\.extra_rate_dollars\)/.test(s));
  show(f + ': the free-month auto-yes and the ack call are untouched', s.indexOf('if(data.free_month) return ackAndGo();') > 0 && s.indexOf('apiPost("/host/overage/ack",{ session_id: body.session_id })') > 0);
});
var BING = readFile('venueplay/app/index.html');
/* Bingo's own screen: "$2 each, charged tonight" too (Dean, 5 Dec 2026). It said "on your next bill",
   untrue since every charge got its own invoice on the night (11 Sep 2026). */
show('bingo\'s confirm says "$2 each, charged tonight", with the total and the joins-later line', BING.indexOf('"Extra players are <b>$2 each, charged tonight</b>, so right now that is <b>$"+(extra*2).toFixed(2)+"</b>. "') > 0 && BING.indexOf('anyone who joins from here is added too</b>, at the same $2.') > 0);
show('bingo\'s confirm no longer says "on your next bill"', BING.indexOf('<b>$2 each</b> on your next bill') < 0);
var BILL = readFile('venueplay/app/billing.html');
show('failed-card banner: no vague "a couple of failed attempts"', BILL.indexOf('after a couple of failed attempts') < 0);
show('failed-card banner: says the games are paused if the payment still fails, and to update the card today', /Your games keep running for now\. If we still cannot take the payment[^"]*the venue is paused until it is paid, so please update your card today\./.test(BILL));
show('failed-card banner: still opens with the date and amount sentence the Chrome suite pins', BILL.indexOf('" did not go through. Update your card and we will try it again. "') > 0);
var done = new Promise(function (r) { r(); }).then(function () {}).then(function () {}).then(function () { drain.forEach(function (f) { f(); }); });
done.then(function () {
  print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
  if (bad) throw new Error(bad + ' busy-night confirm checks failed');
});
