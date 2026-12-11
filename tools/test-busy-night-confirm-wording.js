/* THE BUSY-NIGHT CONFIRM SCREENS SAY WHAT THE TERMS PROMISE (INBOX 842, 26 Nov 2026).

   The Terms: each extra player on a busy night is charged for that night, and the host confirms it on
   the screen before the game starts. The trivia and musical bingo screens said instead "The extra N
   player licences will be charged ... They stay valid for the rest of your billing period." That is
   untrue (the next busy night is charged again) and "licence" is the wrong word for either game
   (musical bingo is not bingo, and trivia needs no licence). Neither screen showed a price.

   This RUNS the real confirmOverage() lifted out of each host page, with a fake modal, and asserts
   the words the host reads. The per-player amount is shown ONLY when the Worker's 402 answer carries
   it (a rate we are handed), never a number typed into the page. Bingo's own screen takes the Worker's rate from
   its /session answer, and with none says exactly what it said before ($2) (main 1157 (2), 5 Dec 2026).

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
function screen(file, cap, extra, rate, billedTo) {
  var src = readFile(file), body = '', hidden = true, go = {}, cancel = {};
  var els = { ovgBody: { set innerHTML(v) { body = v; } }, ovgModal: { classList: { remove: function () { hidden = false; }, add: function () { hidden = true; } } }, ovgGo: go, ovgCancel: cancel };
  var $ = function (id) { return els[id]; };
  var fn = new Function('$', 'Promise', lift(src, 'confirmOverage') + '; return confirmOverage;')($, Promise);
  var p = (rate === undefined) ? fn(cap, extra) : (billedTo === undefined ? fn(cap, extra, rate) : fn(cap, extra, rate, billedTo));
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
  /* A HOST PLAN venue (main 1179 (e)): the Worker says billed_to "host", the extras go on the host's next bill, never "tonight
     to your nominated card" (a host has no card here). Words for Dean's yes: "Extra players are $2 each, added to your next host bill." */
  var h = screen(f, 12, 8, 2, 'host');
  show('billed to the host: exactly "Extra players are $2 each, added to your next host bill." and $16.00', h.text.indexOf('Extra players are $2 each, added to your next host bill.') >= 0 && /\$16\.00/.test(h.text), h.text);
  show('...and never "charged tonight" or "nominated card" for a host', !/charged tonight|nominated card/.test(h.text) && /confirming this before the game starts/.test(h.text), h.text);
  var hx = screen(f, 20, 4, 2, 'venue');
  show('any other billed_to, or no rate, keeps the venue words byte for byte', hx.html === b.html && screen(f, 20, 4, undefined).html === a.html, hx.text);
  var r1 = null, c1 = screen(f, 20, 4); c1.p.then(function (v) { r1 = v; }); c1.go.onclick();
  var r2 = null, c2 = screen(f, 20, 4); c2.p.then(function (v) { r2 = v; }); c2.cancel.onclick();
  drain.push(function () { show(nm + ': Start game still resolves true and Cancel still resolves false', r1 === true && r2 === false, r1 + ' / ' + r2); });
  print('');
});
var HOSTS = ['venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html'];
HOSTS.forEach(function (f) {
  var s = readFile(f);
  show(f + ': the 402 handler hands the Worker\'s rate and who it is billed to (and only those) to the screen', /confirmOverage\(cap, ?extra, ?data\.extra_rate_dollars, ?data\.billed_to\)/.test(s));
  show(f + ': the free-month auto-yes and the ack call are untouched', s.indexOf('if(data.free_month) return ackAndGo();') > 0 && s.indexOf('apiPost("/host/overage/ack",{ session_id: body.session_id })') > 0);
});
var BING = readFile('venueplay/app/index.html');
/* Bingo's own screen: "$2 each, charged tonight" too (Dean, 5 Dec 2026). It said "on your next bill",
   untrue since every charge got its own invoice on the night (11 Sep 2026). */
/* THE BINGO SCREEN READS THE WORKER'S RATE TOO (main 1157 (2), 5 Dec 2026). It typed its own $2 and extra*2; now the
   Worker's /session answer carries extra_rate_dollars (the one figure the charge uses) and the console keeps it. RUNS the
   real showOverage() and noteOverageRate() lifted out of app/index.html. With no rate from the Worker (an older Worker) the
   words are EXACTLY the old ones, $2, byte for byte. (This replaces the old literal pin on the "$2 each, charged tonight"
   line, which asserted the same words by text: these run them, so the pin is stricter.) */
function bingoScreen(rate, answers) {
  var body = '', hidden = true, go = {}, cancel = {}, started = 0;
  var els = { ovgBody: { set innerHTML(v) { body = v; } }, ovgModal: { classList: { remove: function () { hidden = false; }, add: function () { hidden = true; } } }, ovgGo: go, ovgCancel: cancel };
  var api = new Function('$', 'ovgNames', 'G', 'VP', 'RATE',
    'var overageAcked=false, overageApproved=0, overageRate=RATE;\n' + lift(BING, 'noteOverageRate') + '\n' + lift(BING, 'showOverage') +
    '; return { show: showOverage, note: noteOverageRate, rate: function () { return overageRate; }, acked: function () { return [overageAcked, overageApproved]; } };')(
    function (id) { return els[id]; }, function () { return ''; }, {}, null, rate === undefined ? null : rate);
  (answers || []).forEach(function (a) { api.note(a); });
  api.show(24, 20, function () { started++; });
  return { html: body, text: body.replace(/<[^>]+>/g, ''), shown: !hidden, go: go, api: api, started: function () { return started; } };
}
var OLD_BINGO = 'You have <b>24</b> playing and your plan includes <b>20</b>. ' +
  'Extra players are <b>$2 each, charged tonight</b>, so right now that is <b>$' + (4 * 2).toFixed(2) + '</b>. ' +
  'Tap Start game and <b>anyone who joins from here is added too</b>, at the same $2. ' +
  'The final number is whoever actually plays tonight. ' +
  'Go over three nights in a row and we adjust your plan to fit, at your normal rate.';
print('bingo, the rate from the Worker');
var bo = bingoScreen(undefined, [{ session_id: 's1', plan_cap: 20 }]);
show('an older Worker (no extra_rate_dollars in the /session answer): the old words exactly, "$2 each, charged tonight", $8.00, "at the same $2."', bo.shown && bo.html === OLD_BINGO && bo.api.rate() === null, bo.text);
var b2 = bingoScreen(undefined, [{ session_id: 's1', plan_cap: 20, extra_rate_dollars: 2 }]);
show('the Worker sends 2: "$2 each, charged tonight" (whole dollars, never "$2.00 each"), the same words byte for byte', b2.html === OLD_BINGO && b2.api.rate() === 2 && b2.text.indexOf('$2.00 each') < 0, b2.text);
var b3 = bingoScreen(undefined, [{ session_id: 's1', plan_cap: 20, extra_rate_dollars: 3 }]);
show('the Worker sends 3: "$3 each, charged tonight", $12.00 for 4 extra, "at the same $3.", and no $2 anywhere',
     b3.text.indexOf('Extra players are $3 each, charged tonight, so right now that is $12.00. ') >= 0 && b3.text.indexOf('at the same $3. ') >= 0 && b3.text.indexOf('$2') < 0, b3.text);
var b25 = bingoScreen(undefined, [{ extra_rate_dollars: 2.5 }]);
show('a rate with cents keeps its cents: "$2.50 each", $10.00, "at the same $2.50."', b25.text.indexOf('$2.50 each, charged tonight') >= 0 && /\$10\.00/.test(b25.text) && b25.text.indexOf('at the same $2.50. ') >= 0, b25.text);
['2', 0, -1, NaN, null, Infinity].forEach(function (badRate) {
  var bb = bingoScreen(undefined, [{ extra_rate_dollars: badRate }]);
  show('a Worker rate of ' + (typeof badRate === 'string' ? '"' + badRate + '" (text)' : String(badRate)) + ' is not taken: the old $2 words exactly', bb.html === OLD_BINGO && bb.api.rate() === null, bb.text);
});
var bk = bingoScreen(undefined, [{ extra_rate_dollars: 3 }, { session_id: 's2' }, null]);
show('a later answer with no rate (or none at all) keeps the rate the Worker already sent', bk.api.rate() === 3 && bk.text.indexOf('$3 each, charged tonight') >= 0, bk.text);
bk.go.onclick();
show('Start game on the bingo screen still records the OK for the count shown and starts the game', bk.started() === 1 && bk.api.acked()[0] === true && bk.api.acked()[1] === 24, JSON.stringify(bk.api.acked()));
show('both /session answers in the bingo console go through noteOverageRate, and the screen has no typed (extra*2) left',
     (BING.match(/noteOverageRate\(r\);/g) || []).length === 2 && BING.indexOf('(extra*2)') < 0 && BING.indexOf('<b>$"+(extra*per).toFixed(2)+"</b>') > 0, (BING.match(/noteOverageRate\(r\);/g) || []).length);
var GW = readFile('venueplay-backend/worker/venueplay-game.js');
show('the game Worker\'s /session answers (a reused room, a demo room, a new room) all carry extra_rate_dollars from OVERAGE_RATE_DOLLARS, as the 402 does',
     (GW.match(/extra_rate_dollars: OVERAGE_RATE_DOLLARS/g) || []).length === 4 &&
     /* 11 Dec 2026 (no player limit): plan_cap is null where nothing can be charged; the rate is carried all the same. */
     /plan_cap: \(reusedNoLimit \? null : \(liveNow\[0\]\.plan_cap_at_start != null \? liveNow\[0\]\.plan_cap_at_start : null\)\), reused: true,\n\s*extra_rate_dollars: OVERAGE_RATE_DOLLARS,/.test(GW) &&
     /plan_cap: \(planCap != null \? planCap : null\), extra_rate_dollars: OVERAGE_RATE_DOLLARS,\n\s*demo: true,/.test(GW) &&
     /tv_pairing_code: session\.tv_pairing_code, plan_cap: \(noLimit \? null : \(planCap != null \? planCap : null\)\),\n\s*extra_rate_dollars: OVERAGE_RATE_DOLLARS, \.\.\.\(noLimit \? \{ no_player_limit: true \} : \{\}\) \}\);/.test(GW) &&
     /const OVERAGE_RATE_DOLLARS = 2;/.test(GW));
print('');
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
