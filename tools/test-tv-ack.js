/* THE TV'S "GOT IT" AND "THE TV ISN'T RESPONDING" (Jobs row 277; Dean, 7 Nov 2026).

   Dean: the TV never shows connected/disconnected. The TV answers each host step with a tiny "got it";
   if the host's iPad gets no answer in a few seconds (VPTvAck.WAIT_MS, 8 s), the console says
       "No TV has answered. Check the TV is switched on and showing venueplay."
   No regular polling: only while a game runs, over the live channel, never the database.

   This RUNS (a fake channel and a virtual clock, no network):
     1. the shared timer, /app/vp-tvack.js: TV answers; TV switched off; TV comes back; an old TV (no
        replies) never makes it claim "not responding"; a flood of steps; a reply for an old step; two TVs;
        a reloaded console; a page rollback;
     2. each screen's own answer (tvGot, tvSend's ack mark, and the line that sends it) lifted out of
        tv.html and the four game screens;
     3. each console's REAL send path and tv_here handler (trivia, musical bingo, raffle, members draw,
        bingo, purchase raffle) lifted out of the page and run with the real vp-tvack.js, against a new TV,
        a switched-off TV and an old TV.

   Run from the repo root:  jsc tools/test-tv-ack.js
*/
load('tools/rig-channel.js');
var check = RIG.check;
var GLOBAL = this;
load('venueplay/app/vp-tvack.js');
var ACK = GLOBAL.VPTvAck;
var MSG = "No TV has answered. Check the TV is switched on and showing venueplay.";
var W = ACK.WAIT_MS;

function memStore() { var m = {}; return { getItem: function (k) { return m.hasOwnProperty(k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, _m: m }; }
function newTv(step) { return { t: 'tv_here', got: step, ack: 1 }; }

/* ---------------------------------------------------------------- 1. the shared timer */
print('\n1. the shared timer (/app/vp-tvack.js)');
check('the line is the one in the design, word for word', ACK && ACK.MSG === MSG, ACK && ACK.MSG);
check('ONE WORDING: the line is the same sentence /app/vp-tvclaim.js says for the same fault',
      readFile('venueplay/app/vp-tvclaim.js').indexOf('"' + MSG + '"') > 0);
check('Dean\'s own sheet words are kept beside it, for his choice', ACK.MSG_DEAN === "TV isn't responding: check it's on and showing venueplay");
check('the wait is ONE named constant, 8 seconds (the review\'s advice; Dean\'s sheet says about 5: his call)', ACK.WAIT_MS === 8000 && W === 8000);
check('no em dash or en dash in either wording', !/[—–]/.test(MSG + ACK.MSG_DEAN));
(function () {
  var shown = [], hidden = [], store = memStore();
  var a = ACK.make({ steps: { question: 1, reveal: 1 }, key: 'ABCDEF', store: store,
                     show: function (m) { shown.push(m); }, hide: function (m) { hidden.push(m); } });
  var q = { t: 'question', qseq: 1 };
  var s1 = a.stamp(q);
  check('a step goes out with a step number', s1.step === 1 && s1.t === 'question' && s1.qseq === 1, s1);
  check('the page\'s own object is not changed (the phones\' copy carries no number)', q.step === undefined);
  check('housekeeping is not a step: host_here, players and session go out untouched',
        a.stamp({ t: 'host_here' }).step === undefined && a.stamp({ t: 'players', count: 3 }).step === undefined && a.stamp({ t: 'session' }).step === undefined);
  a.sent(s1); RIG.advance(W + 1000);
  check('NO TV HEARD YET: a console that has never heard a TV says nothing (a night with no screen is fine)', shown.length === 0 && a.pending() === 0, shown);
  a.heard({ t: 'tv_here', hello: true, ack: 1 });
  check('a new TV\'s hello alone does not arm it (only a real got does)', a.armed() === false);

  var s2 = a.stamp({ t: 'reveal' }); a.sent(s2);
  a.heard(newTv(s2.step));
  check('THE FIRST got ARMS IT', a.armed() === true);
  check('...and is remembered for this tab and screen code, with the time it was heard', +store.getItem('vpTvAck:ABCDEF') === RIG.now(), store._m);

  var s3 = a.stamp({ t: 'question' }); a.sent(s3);
  check('a sent step has one timer', a.pending() === 1);
  RIG.advance(1200); a.heard(newTv(s3.step));
  check('TV ANSWERS IN TIME: the timer is cancelled and nothing is shown', a.pending() === 0 && shown.length === 0);
  RIG.advance(W + 1000);
  check('...and still nothing a wait later', shown.length === 0);

  /* the TV is switched off */
  var s4 = a.stamp({ t: 'question' }); a.sent(s4);
  RIG.advance(W - 100);
  check('TV OFF: 7.9 seconds with no answer: not yet', shown.length === 0);
  RIG.advance(200);
  check('TV OFF: 8 SECONDS WITH NO ANSWER: the line, once', shown.length === 1 && shown[0] === MSG && a.showing(), shown);
  var s5 = a.stamp({ t: 'reveal' }); a.sent(s5); RIG.advance(W + 1000);
  check('a second missed step does not put it up again on top of itself', shown.length === 1, shown.length);
  a.heard({ t: 'tv_here', ack: 1 });
  check('ANY word from a new TV takes it down (a got lost while the iPad was locked does not leave it up)', a.showing() === false && hidden.length === 1 && a.silent() === false);

  /* the TV comes back */
  a.sent(a.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('missed again: shown again', shown.length === 2 && a.showing());
  var s6 = a.stamp({ t: 'question' }); a.sent(s6); RIG.advance(300);
  a.heard(newTv(s6.step));
  check('TV BACK: the next answer takes it down, by itself', a.showing() === false && hidden.length === 2 && hidden[1] === MSG, hidden);
  a.sent(a.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('missed again: shown a third time', shown.length === 3 && a.showing());
  a.heard({ t: 'tv_here', hello: true, ack: 1 });
  check('a TV saying hello after a reload takes it down too, and drops the old timers', a.showing() === false && a.pending() === 0 && hidden.length === 3);
  a.sent(a.stamp({ t: 'question' })); a.sent(a.stamp({ t: 'reveal' }));
  a.heard({ t: 'tv_here', hello: true, ack: 1 });
  check('a hello drops the timers of steps sent just before it (the console replays the night as new steps)', a.pending() === 0, a.pending());

  /* a reply for an old step */
  var s7 = a.stamp({ t: 'question' }), s8 = a.stamp({ t: 'reveal' }); a.sent(s7); a.sent(s8);
  a.heard(newTv(s7.step));
  check('A REPLY FOR AN OLDER STEP settles that step only: the newer one still waits', a.pending() === 1);
  RIG.advance(W + 100);
  check('...and the newer one, unanswered, puts the line up', a.showing() === true && shown.length === 4);
  a.heard(newTv(s7.step));
  check('a late answer for an older step takes the line down: any got proves the TV is hearing this console', a.showing() === false && a.pending() === 0);
  var s9 = a.stamp({ t: 'question' }), s10 = a.stamp({ t: 'reveal' }); a.sent(s9); a.sent(s10);
  a.heard(newTv(s10.step));
  check('an answer to a LATER step settles the earlier one too (its own answer was lost on the way)', a.pending() === 0);

  /* a flood */
  var first = 0, last = 0;
  for (var i = 0; i < 200; i++) { var sx = a.stamp({ t: 'question' }); if (!first) first = sx.step; last = sx.step; a.sent(sx); }
  check('A FLOOD: 200 steps in a moment are 200 timers, nothing sent but the steps themselves', a.pending() === 200);
  a.heard(newTv(last));
  check('...one answer to the last settles all 200 (a TV at its 20 a second cap can drop answers in a burst)', a.pending() === 0 && a.showing() === false);
  RIG.advance(W + 1000);
  check('...so nothing is shown after the flood', a.showing() === false);

  var sq = a.stamp({ t: 'question' });
  check('a step that never left this console (its own link down, still queued) starts no timer', a.pending() === 0 && sq.step > 0);
  RIG.advance(W + 1000);
  check('...so a console\'s own drop is never blamed on the TV', a.showing() === false);
  a.sent(sq); a.sent(sq);
  check('the same step sent twice keeps ONE timer', a.pending() === 1);
  a.heard(newTv(sq.step));

  a.sent(a.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('shown before the console pairs with another screen', a.showing() === true);
  a.pair('ZZZZZZ');
  check('pairing with another screen takes it down and forgets the old timers', a.showing() === false && a.pending() === 0);
  check('the new screen code has not been heard on this device: not armed', a.armed() === false);
  var b = ACK.make({ steps: { question: 1 }, key: 'ABCDEF', store: store, show: function () {}, hide: function () {} });
  check('A RELOADED CONSOLE still warns: the same screen code is armed from the start', b.armed() === true);
  var c = ACK.make({ steps: { question: 1 }, key: 'ABCDEF', store: null, show: function () {}, hide: function () {} });
  check('with no storage it simply waits for the first got', c.armed() === false);
  check('heard() says false for anything that is not the TV', a.heard({ t: 'join' }) === false && a.heard(null) === false);
  check('a got that is not a whole positive number arms nothing',
        (function () { var d = ACK.make({ steps: { question: 1 }, key: 'Q', store: null }); d.heard({ t: 'tv_here', ack: 1, got: '3' }); d.heard({ t: 'tv_here', ack: 1, got: -1 }); d.heard({ t: 'tv_here', ack: 1, got: 1.5 }); return d.armed() === false; })());
})();
(function () {
  print('\n1b. an OLD TV page (from before this change, or after a rollback) is never called silent');
  var shown = [], store = memStore();
  var a = ACK.make({ steps: { question: 1 }, key: 'OLDTV1', store: store, show: function (m) { shown.push(m); }, hide: function () {} });
  a.heard({ t: 'tv_here', hello: true });
  for (var i = 0; i < 5; i++) { a.sent(a.stamp({ t: 'question' })); RIG.advance(W / 2); a.heard({ t: 'tv_here' }); RIG.advance(W / 2 + 1000); }
  check('OLD TV, NEW CONSOLE: a whole round of steps with only old-style answers: never "not responding"', shown.length === 0 && a.armed() === false, shown);
  /* armed by a new TV, then the pages roll back and the TV reloads as an old page */
  var s = a.stamp({ t: 'question' }); a.sent(s); a.heard(newTv(s.step));
  check('a new TV arms it', a.armed() === true && +store.getItem('vpTvAck:OLDTV1') > 0);
  a.sent(a.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('...that TV goes quiet: the line', shown.length === 1);
  a.heard({ t: 'tv_here', hello: true });
  check('ROLLBACK: the old page\'s hello (no ack mark) disarms, forgets, and takes the line down', a.armed() === false && a.showing() === false && store.getItem('vpTvAck:OLDTV1') === null);
  a.sent(a.stamp({ t: 'question' })); RIG.advance(W + 1000);
  check('...and from then on the console is quiet, as it was before this change', shown.length === 1);
  var b = ACK.make({ steps: { question: 1 }, key: 'OLDTV1', store: store });
  check('...and a reloaded console is not armed either', b.armed() === false);

  print('\n1c. two TVs on one screen code');
  shown = [];
  var t2 = ACK.make({ steps: { question: 1 }, key: 'TWOTV1', store: memStore(), show: function (m) { shown.push(m); }, hide: function () {} });
  var s1 = t2.stamp({ t: 'question' }); t2.sent(s1); t2.heard(newTv(s1.step)); t2.heard(newTv(s1.step));
  check('TWO NEW TVs both answering: nothing shown', shown.length === 0 && t2.pending() === 0);
  var s2 = t2.stamp({ t: 'question' }); t2.sent(s2); t2.heard(newTv(s2.step)); RIG.advance(W + 1000);
  check('ONE OF TWO switched off: the other still answers, so nothing is shown (the line means NO TV answered)', shown.length === 0);
  var s3 = t2.stamp({ t: 'question' }); t2.sent(s3); RIG.advance(W + 100);
  check('BOTH off: the line', shown.length === 1);
  var s4 = t2.stamp({ t: 'question' }); t2.sent(s4); t2.heard({ t: 'tv_here', ack: 1 }); t2.heard(newTv(s4.step));
  check('one comes back: down', t2.showing() === false);
  var s5 = t2.stamp({ t: 'question' }); t2.sent(s5); t2.heard({ t: 'tv_here', hello: true }); t2.heard(newTv(s5.step));
  check('a new TV and an OLD TV together: the old one disarms (quiet), the new one re-arms; never a false line', t2.showing() === false && t2.armed() === true);
})();
(function () {
  var src = readFile('venueplay/app/vp-tvack.js');
  var code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check('NO POLLING: the timer file never repeats anything by itself and never calls the network',
        !/setInterval|fetch\(|XMLHttpRequest|\.send\(|supabase/i.test(code));
  check('the stand-in when the file did not load is today\'s behaviour (never armed, never shows)',
        ACK.NONE.armed() === false && ACK.NONE.stamp({ t: 'question' }).step === undefined && ACK.NONE.heard({ t: 'tv_here' }) === false);
})();

/* ---------------------------------------------------------------- 2. the screens answer */
print('\n2. the screens answer each step with its number, and mark every tv_here');
var SCREENS = { tv: 'venueplay/tv.html', trivia: 'venueplay/app/trivia/screen.html', musical: 'venueplay/app/musical/screen.html',
                raffle: 'venueplay/app/raffle/screen.html', members: 'venueplay/app/members/screen.html' };
var SRC = {};
Object.keys(SCREENS).forEach(function (k) { SRC[k] = readFile(SCREENS[k]); });
Object.keys(SCREENS).forEach(function (k) {
  var fn = RIG.lift(SRC[k], 'tvGot');
  check(k + ': has tvGot', !!fn);
  if (!fn) return;
  var tvGot = new Function(fn + '; return tvGot;')();
  check(k + ': a step is answered with its own number', tvGot({ t: 'question', step: 7 }, { t: 'tv_here' }).got === 7);
  check(k + ': no step, no number (an old console\'s message is answered as before)', tvGot({ t: 'host_here' }, { t: 'tv_here' }).got === undefined);
  check(k + ': a number that is not a step number is ignored', tvGot({ step: '7' }).got === undefined && tvGot({ step: -1 }).got === undefined && tvGot({ step: 1.5 }).got === undefined && tvGot(null).got === undefined);
  check(k + ': what else the answer carries is kept', tvGot({ step: 2 }, { t: 'tv_here', audio: 'ok' }).audio === 'ok');
  var ts = RIG.lift(SRC[k], 'tvSend');
  var sent = [];
  var tvSend = new Function('tvSubscribed', 'ch', ts + '; return tvSend;')(true, { send: function (e) { sent.push(e.payload); } });
  tvSend({ t: 'tv_here', hello: true }); tvSend({ t: 'tv_audio_blocked' });
  check(k + ': tvSend marks every tv_here with ack:1 and nothing else', sent[0].ack === 1 && sent[1].ack === undefined, sent);
});
function lineAt(src, start) {
  var i = src.indexOf(start); if (i < 0) return null;
  return src.slice(i, src.indexOf('\n', i));
}
[['trivia', 'if(HOST_TYPES[m.t]){ state.hostSeen=true; noteHost(); tvSend(', { question: 1 }],
 ['musical', 'if(HOST_TYPES[m.t]){ state.hostSeen=true; noteHost(); tvSend(', { played: 1 }],
 ['raffle', 'if(HOST_TYPES[m.t]){ S.hostSeen=true; tvSend(', { drawing: 1 }]].forEach(function (row) {
  var game = row[0], line = lineAt(SRC[game], row[1]);
  check(game + ': the answer line is where it was', !!line);
  if (!line) return;
  var said = [];
  var f = new Function('m', 'HOST_TYPES', 'state', 'S', 'noteHost', 'tvSend', 'window', 'audioState', 'soundBarIfBlocked', '$', RIG.lift(SRC[game], 'tvGot') + '\n' + line);
  var types = row[2], t = Object.keys(types)[0];
  f({ t: t, step: 41 }, types, {}, {}, function () {}, function (o) { said.push(o); }, {}, function () { return 'ok'; }, function () {}, function () { return {}; });
  check(game + ': a ' + t + ' step is answered "got 41" on the channel it already uses', said.length === 1 && said[0].t === 'tv_here' && said[0].got === 41, said);
});
check('members: answers every host message, with the step number when there is one',
      SRC.members.indexOf('    tvSend(tvGot(m, { t:"tv_here", showing:"members" }));') > 0);
check('members: its own hello (sent without tvSend) carries the ack mark',
      SRC.members.indexOf('payload:{ t:"tv_here", hello:true, showing:"members", ack:1 }') > 0);
check('tv.html: the game-channel hello (sent without tvSend) carries the ack mark',
      SRC.tv.indexOf('payload:{ t:"tv_here", hello:true, ack:1 }') > 0);
(function () {
  var line = lineAt(SRC.tv, 'if(HOST_TYPES[m.t]){ markHostConnected();');
  check('tv.html (bingo, its own channel): the answer line is where it was', !!line);
  if (!line) return;
  var said = [], now = 100000;
  var D = { now: function () { return now; } };
  var f = new Function('m', 'Date', 'HOST_TYPES', 'markHostConnected', 'noteHostAlive', 'tvSend', 'box',
    'var lastTvHereAt = box.v; ' + RIG.lift(SRC.tv, 'tvGot') + line + ' box.v = lastTvHereAt;');
  var box = { v: 0 }, HT = { host_here: 1, state: 1, ball: 1 };
  f({ t: 'state' }, D, HT, function () {}, function () {}, function (o) { said.push(o); }, box);
  for (var k = 0; k < 10; k++) { now += 500; f({ t: 'ball', n: k + 1, step: 100 + k }, D, HT, function () {}, function () {}, function (o) { said.push(o); }, box); }
  var gots = said.filter(function (o) { return o.got; }).map(function (o) { return o.got; });
  check('tv.html: EVERY ball is answered with its number, even ten in five seconds', gots.length === 10 && gots[0] === 100 && gots[9] === 109, gots);
  now += 500; f({ t: 'state' }, D, HT, function () {}, function () {}, function (o) { said.push(o); }, box);
  check('tv.html: routine traffic is still not answered more than once in ten seconds (an OLD console sees exactly today\'s chatter)', said.length === 11, said.length);
})();
(function () {
  /* tv.html on its slides (or before the game screen has loaded): the game channels answer for it. */
  var i = SRC.tv.indexOf('if(tvGot(m).got || (HOST_TYPES[m.t] && m.t!=="mode"');
  check('tv.html (game channels): the answer block is where it was', i > 0);
  if (i < 0) return;
  var blk = SRC.tv.slice(i, RIG.braceEnd(SRC.tv, SRC.tv.indexOf('{', SRC.tv.indexOf(')){', i) + 2)) + 1);
  var said = [], now = 200000;
  var f = new Function('m', 'Date', 'HOST_TYPES', 'saidShowing', 'game', 'c', 'showingNow', RIG.lift(SRC.tv, 'tvGot') + blk);
  var HT = { host_here: 1, state: 1 }, ss = {}, c = { send: function (e) { said.push(e.payload); } };
  var D = { now: function () { return now; } };
  f({ t: 'question', step: 5 }, D, HT, ss, 'trivia', c, function () { return 'ads'; });
  f({ t: 'question', step: 6 }, D, HT, ss, 'trivia', c, function () { return 'ads'; });
  check('tv.html: a trivia question while the TV shows its slides is answered with its number, every time', said.length === 2 && said[0].got === 5 && said[1].got === 6 && said[1].ack === 1, said);
  f({ t: 'state' }, D, HT, ss, 'trivia', c, function () { return 'ads'; });
  check('tv.html: and routine traffic keeps its ten second limit', said.length === 2, said.length);
})();

/* ---------------------------------------------------------------- 3. the consoles, end to end */
print('\n3. each console: numbered steps out, the line only on a miss from a TV that answers, never for an old TV');
function el(id) { var cls = {}, at = {}; return { id: id, textContent: '', innerHTML: '', style: {}, hidden: false, _cls: cls, _at: at,
  classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, toggle: function (c, on) { if (on === undefined) on = !cls[c]; if (on) cls[c] = 1; else delete cls[c]; }, contains: function (c) { return !!cls[c]; } },
  setAttribute: function (k, v) { at[k] = String(v); }, getAttribute: function (k) { return at.hasOwnProperty(k) ? at[k] : null; }, addEventListener: function () {} }; }
function liftFn(src, name) { var f = RIG.lift(src, name); if (!f) throw new Error('no function ' + name); return f + '\n'; }
var TVA_END = 'armed:function(){ return false; } };\n';
function liftTva(src) {
  var a = src.indexOf('  var TVA = window.VPTvAck ? VPTvAck.make(');
  var end = src.indexOf(TVA_END, a);
  if (a < 0 || end < 0) throw new Error('no TVA block');
  return src.slice(a, end + TVA_END.length);
}
function block(src, start) {   // the { ... } that follows `start`, with `start` in front
  var i = src.indexOf(start); if (i < 0) throw new Error('cannot find ' + start);
  var e = RIG.braceEnd(src, src.indexOf('{', i));
  return src.slice(i, e + 1) + '\n';
}

var CONSOLES = [
  { name: 'trivia', file: 'venueplay/app/trivia/host.html', step: { t: 'question', qseq: 1 },
    sendFns: ['rawSend', 'send', 'flushQueue'], hear: function (S) { return block(S, '    if(m.t==="tv_here"){\n      $("statusText").textContent=""; $("statusText").setAttribute("data-conn","tv"); tvHint(false);'); }, problem: 'hostErrText' },
  { name: 'musical bingo', file: 'venueplay/app/musical/host.html', step: { t: 'played', title: 'Song' },
    sendFns: ['rawSend', 'send', 'flushQueue'], hear: function (S) { return liftFn(S, 'tvHere') + 'tvHere(m);\n'; }, problem: 'hostErrText' },
  { name: 'raffle', file: 'venueplay/app/raffle/host.html', step: { t: 'drawing' },
    sendFns: ['rawSend', 'send', 'flushQueue'], hear: function (S) { return liftFn(S, 'onPair') + 'onPair(m);\n'; }, problem: 'hostErrText' },
  { name: 'members draw', file: 'venueplay/app/members/host.html', step: { t: 'drawing' },
    sendFns: ['rawSend', 'send', 'flushQueue'], hear: function (S) { return liftFn(S, 'onPair') + 'onPair(m);\n'; }, problem: 'hostErrText' },
  { name: 'bingo', file: 'venueplay/app/index.html', step: { t: 'ball', n: 17 },
    sendFns: ['rawSend', 'send', 'flushQueue'], hear: function (S) { return liftFn(S, 'connQuiet') + liftFn(S, 'tvHere') + 'tvHere(m);\n'; }, problem: 'tvWarn' },
  { name: 'purchase raffle', file: 'venueplay/app/purchase-raffle/index.html', step: { t: 'drawing', kind: 'entries' },
    sendFns: ['rawSend', 'wallSend', 'toAds'], hear: function (S) { return block(S, '      if(m.t==="tv_here"){'); }, problem: 'tvText' }
];

CONSOLES.forEach(function (C) {
  print('  -- ' + C.name);
  var S = readFile(C.file);
  check(C.name + ': the page loads /app/vp-tvack.js in a real script tag', RIG.loadsScript(S, 'vp-tvack.js'));
  var els = {};
  function $(id) { return els[id] || (els[id] = el(id)); }
  var errKeyBox = { v: '' };
  var env = {
    $: $, document: { getElementById: $, body: el('body'), querySelector: function () { return null; }, querySelectorAll: function () { return []; } },
    window: { VPTvAck: ACK, VP_ONETAB: null, VPSign: null, VPHostedBy: null, scrollTo: function () {} },
    VPTvAck: ACK,
    hostError: function (msg, key) { errKeyBox.v = key || ''; $('hostErrText').textContent = msg; $('hostErrBar').classList.add('show'); },
    clearHostError: function () { errKeyBox.v = ''; $('hostErrBar').classList.remove('show'); $('hostErrText').textContent = ''; },
    tvHint: function () {}, attachPats: function (o) { return o; }, previewFeed: function () {}, sendMoments: function (o) { return o; },
    replayState: function () {}, sendState: function () {}, padWidth: function () { return 3; }, winShownWid: function () { return ''; },
    reassertToTv: function () {}, tvDrawing: function () {}, tvWinner: function () {}, syncMonitorBtn: function () {},
    standingDown: function () { return false; }, tvBuzz: function () { return false; }, playerCount: function () { return 0; },
    bcast: function () {}, VP_PICKUP: null, TVC: { heard: function () {}, onAir: function () { return true; }, release: function () {}, render: function () {}, whenShowing: function () {} }, VPSign: null, VPHostedBy: null,
    noteTvAudio: function () {}, sendClaimPending: function () {}, showConfirmedWin: function () {}, callerSendWin: function () {},
    lostClear: function () {}, lostArm: function () {},   // games-G2/G2b's lost bar (836): absent here, called once merged
    tvCountdown: function () { return false; }, tvSound: function () { return false; },   // 254/283's countdown switch: trivia's TV hello replays it once merged
    cdLive: function () { return false; }   // main 97a10ea2f: the raffle send() asks cdLive() (was G.cdOn, undefined here: the same answer)
  };
  var names = Object.keys(env);
  var src;
  try {
    src = 'var ch=null, subscribed=false, sendQueue=[], queue=[], _room=null, _errKey="", HQ_LABEL="", _tvApp="", _tvAudio="", G={ consoleId:"c1", status:"setup", claims:[] }, _lastHelloReplay=0;\n' +
          C.sendFns.map(function (n) { return liftFn(S, n); }).join('') + liftTva(S) +
          'var _setErr=hostError; hostError=function(m,k){ _setErr(m,k); _errKey=k||""; };\n' +
          'TVA.pair("SCREEN-' + C.name.replace(/\W/g, '') + '");\n' +
          'return { TVA: TVA, toAds: (typeof toAds === "function" ? toAds : null), send: (typeof wallSend === "function" ? wallSend : send), setCh: function(c){ ch=c; subscribed=true; }, setRoom: function(r){ _room=r; },\n' +
          '  hear: function(m){ ' + C.hear(S) + ' } };';
  } catch (e) { check(C.name + ': the send path, the TVA block and the tv_here handler can be lifted', false, e.message); return; }
  var page;
  try { page = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; })); }
  catch (e) { check(C.name + ': the lifted code runs', false, e.message); return; }
  var out = [];
  page.setCh({ send: function (m) { out.push(m.payload); } });
  function problemText() { return $(C.problem).textContent; }
  var lineBefore = problemText();

  /* an OLD TV first */
  page.hear({ t: 'tv_here', hello: true });
  for (var i = 0; i < 3; i++) { page.send(C.step); RIG.advance(W + 1000); page.hear({ t: 'tv_here' }); }
  check(C.name + ': OLD TV (answers without got): three missed-looking steps, the line NEVER goes up', problemText() !== MSG, problemText());

  /* a NEW TV */
  out.length = 0;
  page.send(C.step);
  var p = out[out.length - 1];
  check(C.name + ': a ' + C.step.t + ' goes to the TV with a step number', !!p && p.t === C.step.t && typeof p.step === 'number' && p.step > 0, p);
  RIG.advance(1000);
  page.hear({ t: 'tv_here', got: p && p.step, ack: 1 });
  RIG.advance(W + 1000);
  check(C.name + ': NEW TV answered in a second: nothing is shown (not even "TV connected.": row 276 C1)', problemText() === lineBefore, problemText());

  out.length = 0;
  page.send(C.step);
  RIG.advance(W + 100);
  check(C.name + ': TV SWITCHED OFF: no answer in WAIT_MS: the line, where this console shows problems', problemText() === MSG, problemText());
  check(C.name + ': and there is no "connected" dot left to stay lit (the stuck "TV connected" fix; row 276: no dot in the page at all), the TV marked silent', S.indexOf('statusDot') < 0 && S.indexOf('tvDot') < 0 && page.TVA.silent() === true);
  if (C.problem === 'tvWarn') check(C.name + ': and the line is visible', $('tvWarn').style.display === '', $('tvWarn').style.display);
  out.length = 0;
  page.send(C.step);
  var p2 = out[out.length - 1];
  page.hear({ t: 'tv_here', got: p2 && p2.step, ack: 1 });
  check(C.name + ': TV BACK: the next answer takes the line down by itself', problemText() !== MSG, problemText());
  if (C.problem === 'tvText') check(C.name + ': and its TV line goes back to what it said', problemText() === lineBefore, problemText());
  check(C.name + ': and the header still says nothing', $('statusText').textContent === '');

  out.length = 0;
  page.send({ t: 'host_here' });
  check(C.name + ': housekeeping (host_here) carries no step number', out.length === 1 && out[0].step === undefined, out);

  /* MUST 1 (review 30 Nov 2026): THE HOST'S OWN WI-FI IS NEVER REPORTED AS THE TV */
  var L = { up: true, pong: true, queued: false, pings: 0 };
  function confirmFake(ms, cb) { L.pings++; var ok = L.pong; RIG.setTimeout(function () { cb(ok); }, ok ? 60 : ms); }
  if (C.name === 'bingo') page.setRoom({ send: function (p) { out.push(p); return !L.queued; }, linked: function () { return L.up; }, confirm: confirmFake, state: function () { return L.up ? 'open' : 'reconnecting'; } });
  else page.setCh({ send: function (m) { out.push(m.payload); }, linked: function () { return L.up; }, confirm: confirmFake, vpRoom: true });
  function tvAgain() { page.hear({ t: 'tv_here', got: 999999999, ack: 1 }); }
  var LONG = W + ACK.CONFIRM_MS + 1000;
  L.up = false; page.send(C.step);
  check(C.name + ': OWN LINK DOWN when the step goes (the room only queued it): no timer', page.TVA.pending() === 0, page.TVA.pending());
  RIG.advance(LONG);
  check(C.name + ': ...and no "No TV has answered" for the host\'s own drop', problemText() !== MSG, problemText());
  L.up = true;
  if (C.name === 'bingo') {
    L.queued = true; page.send(C.step);
    check('bingo: _room.send said it only QUEUED the step (socket not open): no timer', page.TVA.pending() === 0, page.TVA.pending());
    RIG.advance(LONG);
    check('bingo: ...and no line', problemText() !== MSG, problemText());
    L.queued = false;
  }
  page.send(C.step); RIG.advance(W + 500);
  check(C.name + ': console online, TV silent, the room answers its one ping: the line', problemText() === MSG, problemText());
  tvAgain();
  check(C.name + ': (the TV answers: down)', problemText() !== MSG, problemText());
  var pings0 = L.pings;
  page.send(C.step); RIG.advance(W / 2); L.up = false; RIG.advance(LONG);
  check(C.name + ': ...no ping is sent for it either (the console\'s own reconnect owns the line)', L.pings === pings0, L.pings - pings0);
  check(C.name + ': CONSOLE DROPS MID-WAIT: the timer is cancelled, no line', problemText() !== MSG && page.TVA.pending() === 0, problemText());
  check(C.name + ': ...and the TV is not marked silent for the host\'s own drop', page.TVA.silent() === false);
  L.up = true; tvAgain();
  L.pong = false; page.send(C.step); RIG.advance(LONG);
  check(C.name + ': Wi-Fi dead but the socket still looks open (no pong to the one ping): no line', problemText() !== MSG, problemText());
  L.pong = true; tvAgain();
  page.send(C.step); RIG.advance(W + 500);
  check(C.name + ': (line up again for a silent TV)', problemText() === MSG, problemText());
  L.up = false; RIG.advance(W + 100);
  check(C.name + ': the console\'s own link goes while the line is up: it comes down, so the console\'s own "lost" message can be read', problemText() !== MSG, problemText());
  L.up = true; tvAgain();
  if (C.problem === 'tvText') {
    /* SHOULD 1 (review 277-fix): the purchase raffle's other two status lines are not messages either */
    var first = (/<span id="tvText">([^<]*)<\/span>/.exec(S) || [])[1];
    check(C.name + ': (the TV line\'s first words, from the page)', first === 'The TV shows the draw when you press Draw.', first);
    $('tvText').textContent = first;
    page.send(C.step); RIG.advance(W + 500);
    check(C.name + ': A CONSOLE RELOADED WITH THE TV OFF still warns after Draw (the line may replace "' + first + '")', problemText() === MSG, problemText());
    tvAgain();
    check(C.name + ': (the TV answers: down)', problemText() !== MSG, problemText());
    page.toAds();
    check(C.name + ': (back to the ads: the page says so)', problemText() === 'The ads are back on the TV.', problemText());
    page.send(C.step); RIG.advance(W + 500);
    check(C.name + ': AFTER GOING BACK TO THE ADS, a silent TV still warns on the next Draw', problemText() === MSG, problemText());
    tvAgain();
    check(C.name + ': ...and the TV answering takes it down (back to "The ads are back on the TV.", never "TV connected.")', problemText() === 'The ads are back on the TV.', problemText());
  }
});

/* every step type a console numbers must be one its screen answers, or a working TV is called silent */
print('\n4. every numbered step is a message its screen answers');
function typesOf(src, varStart) {
  var i = src.indexOf(varStart); if (i < 0) return null;
  var a = src.indexOf('{', i), b = src.indexOf('}', a), o = {};
  src.slice(a + 1, b).split(',').forEach(function (kv) { var k = kv.split(':')[0].replace(/\s/g, ''); if (k) o[k] = 1; });
  return o;
}
function stepsOf(file) { var src = readFile(file), i = src.indexOf('VPTvAck.make({ steps:{ '); return i < 0 ? null : typesOf(src.slice(i + 'VPTvAck.make('.length), 'steps:{ '); }
var SCREEN_TYPES = { trivia: typesOf(SRC.trivia, 'var HOST_TYPES='), musical: typesOf(SRC.musical, 'var HOST_TYPES='),
                     raffle: typesOf(SRC.raffle, 'var HOST_TYPES='), tv: typesOf(SRC.tv, 'var HOST_TYPES=') };
[['trivia', 'venueplay/app/trivia/host.html', 'trivia'], ['musical bingo', 'venueplay/app/musical/host.html', 'musical'],
 ['raffle', 'venueplay/app/raffle/host.html', 'raffle'], ['bingo', 'venueplay/app/index.html', 'tv']].forEach(function (r) {
  var st = stepsOf(r[1]), ht = SCREEN_TYPES[r[2]], missing = [];
  for (var k in st) if (!ht[k]) missing.push(k);
  check(r[0] + ': every numbered step is a type its screen answers', !!st && missing.length === 0 && Object.keys(st).length > 0, missing);
});
check('members draw + purchase raffle: the members screen answers EVERY message (no HOST_TYPES gate before its answer)',
      /state\.hostSeen=true;[\s\S]{0,700}tvSend\(tvGot\(m, \{ t:"tv_here", showing:"members" \}\)\);/.test(SRC.members));

/* ---------------------------------------------------------------- 5. never over another message */
print('\n5. MUST 2 (review 30 Nov 2026): the line never writes over another message in the red bar, and never clears one');
var BARS = [
  { name: 'trivia', file: 'venueplay/app/trivia/host.html', step: { t: 'question', qseq: 1 },
    errFns: ['friendlyMsg', 'placeErrBar', 'hostError', 'clearHostError'], errVars: 'var _errSticky=false;',
    other: ['Trivia runs once a week at this venue. The next one is available from Tuesday.'], state: '_errSticky', want: true,
    hear: function (S) { return block(S, '    if(m.t==="tv_here"){\n      $("statusText").textContent=""; $("statusText").setAttribute("data-conn","tv"); tvHint(false);'); } },
  { name: 'musical bingo', file: 'venueplay/app/musical/host.html', step: { t: 'played', title: 'Song' },
    errFns: ['hostError', 'clearHostError'], errVars: '',
    other: ['The TV has no sound yet, so the songs are coming out of this device. Click once on the TV screen to turn its sound on.'], state: '', want: '',
    hear: function (S) { return liftFn(S, 'tvHere') + 'tvHere(m);\n'; } },
  { name: 'raffle', file: 'venueplay/app/raffle/host.html', step: { t: 'drawing' },
    errFns: ['hostError', 'clearHostError', 'clearHostErrorIf'], errVars: 'var _errKey="";',
    other: ['That win is not saved as claimed yet. Tap Claimed again.', 'claim'], state: '_errKey', want: 'claim',
    hear: function (S) { return liftFn(S, 'onPair') + 'onPair(m);\n'; } },
  { name: 'members draw', file: 'venueplay/app/members/host.html', step: { t: 'drawing' },
    errFns: ['hostError', 'clearHostError', 'clearHostErrorIf'], errVars: 'var _errKey="";',
    other: ['That win is not recorded yet. Tap Claimed again.', 'claim'], state: '_errKey', want: 'claim',
    hear: function (S) { return liftFn(S, 'onPair') + 'onPair(m);\n'; } }
];
BARS.forEach(function (C) {
  print('  -- ' + C.name);
  var S = readFile(C.file);
  var els = {};
  function $(id) { return els[id] || (els[id] = el(id)); }
  var body = el('body'); body.firstChild = null;
  body.insertBefore = function (x) { x.parentNode = body; }; body.appendChild = function (x) { x.parentNode = body; };
  /* every scroll the console's REAL hostError makes, and every time our line is written into the bar */
  var SC = { scrolls: 0, ours: 0 };
  (function () { var t = $('hostErrText'), v = ''; Object.defineProperty(t, 'textContent', { get: function () { return v; }, set: function (x) { v = String(x); if (v === MSG) SC.ours++; } }); })();
  var env = {
    $: $, document: { getElementById: $, body: body, querySelector: function () { return null; }, querySelectorAll: function () { return []; } },
    window: { VPTvAck: ACK, VP_ONETAB: null, VPSign: null, VPHostedBy: null, scrollTo: function () { SC.scrolls++; } },
    VPTvAck: ACK, VPWeekly: undefined,
    tvHint: function () {}, previewFeed: function () {}, sendMoments: function (o) { return o; },
    replayState: function () {}, sendState: function () {}, reassertToTv: function () {}, syncMonitorBtn: function () {},
    standingDown: function () { return false; }, tvBuzz: function () { return false; }, bcast: function () {},
    TVC: { heard: function () {}, onAir: function () { return true; }, release: function () {}, render: function () {}, whenShowing: function () {} },
    VPSign: null, VPHostedBy: null, noteTvAudio: function () {}, lostClear: function () {}, lostArm: function () {},
    cdLive: function () { return false; }   // main 97a10ea2f: the raffle send() asks cdLive()
  };
  var names = Object.keys(env), page;
  try {
    var src = 'var ch=null, subscribed=false, sendQueue=[], G={ consoleId:"c1", status:"setup", claims:[] }, _tvApp="", _lastHelloReplay=0;\n' + C.errVars + '\n' +
      C.errFns.map(function (n) { return liftFn(S, n); }).join('') +
      ['rawSend', 'send', 'flushQueue'].map(function (n) { return liftFn(S, n); }).join('') + liftTva(S) +
      'TVA.pair("BAR-' + C.name.replace(/\W/g, '') + '");\n' +
      'return { TVA: TVA, send: send, setCh: function(c){ ch=c; subscribed=true; }, err: hostError, x: clearHostError,\n' +
      '  state: function(){ return ' + (C.state || '""') + '; }, hear: function(m){ ' + C.hear(S) + ' } };';
    page = new Function(names.join(','), src).apply(null, names.map(function (k) { return env[k]; }));
  } catch (e) { check(C.name + ': the real red bar, send path and TVA block can be lifted and run', false, e.message); return; }
  page.setCh({ send: function () {} });
  function bar() { return $('hostErrBar').classList.contains('show') ? $('hostErrText').textContent : ''; }
  var n = 0;
  function step() { page.send(C.step); return ++n; }
  page.send(C.step); page.hear({ t: 'tv_here', got: 999999999, ack: 1 });   // a new TV, armed
  check(C.name + ': (armed by a new TV)', page.TVA.armed() === true);
  /* another message is up first */
  page.err.apply(null, C.other);
  step(); RIG.advance(W + 100);
  check(C.name + ': ANOTHER MESSAGE UP, TV SILENT: the line does NOT write over it', bar() === C.other[0], bar());
  if (C.state) check(C.name + ': ...and its own state is untouched (' + C.state + ')', page.state() === C.want, page.state());
  RIG.advance(W * 3);
  check(C.name + ': ...still not, however long the TV stays silent', bar() === C.other[0], bar());
  page.hear({ t: 'tv_here', got: 999999999, ack: 1 });
  check(C.name + ': the TV answers: the OTHER message stays (our hide never clears someone else\'s)', bar() === C.other[0], bar());
  if (C.state) check(C.name + ': ...with its state intact', page.state() === C.want, page.state());
  /* the host clears it, the TV is silent: our line can go up now */
  page.x();
  step(); RIG.advance(W + 100);
  check(C.name + ': bar free, TV silent: the line goes up', bar() === MSG, bar());
  /* a later message replaces ours, then the next got must not clear it */
  page.err.apply(null, C.other);
  check(C.name + ': a later message replaces our line', bar() === C.other[0], bar());
  RIG.advance(W + 100);
  check(C.name + ': ...and our line does not come back over it while it is up', bar() === C.other[0], bar());
  page.hear({ t: 'tv_here', got: 999999999, ack: 1 });
  check(C.name + ': OUR LINE REPLACED, THEN THE NEXT got: the later message is NOT cleared', bar() === C.other[0], bar());
  if (C.state) check(C.name + ': ...and keeps its state (' + C.state + ')', page.state() === C.want, page.state());
  page.x();
  /* THE X (review 277-fix, 30 Nov 2026, MUST): after the host taps X with the TV really off, the line stays down
     until the NEXT missed step. Only waiting behind another message looks again every WAIT_MS. */
  var s0 = SC.scrolls, o0 = SC.ours;
  step(); RIG.advance(W + 100);
  check(C.name + ': (line up for a missed step)', bar() === MSG, bar());
  check(C.name + ': the first show for a missed step writes it once and scrolls once (SCROLL_ON_SHOW, as before)', SC.ours - o0 === 1 && SC.scrolls - s0 === (ACK.SCROLL_ON_SHOW ? 1 : 0), [SC.ours - o0, SC.scrolls - s0]);
  page.x();
  check(C.name + ': the host taps the X: gone', bar() === '', bar());
  s0 = SC.scrolls; o0 = SC.ours;
  for (var t60 = 0; t60 < 60; t60++) RIG.advance(1000);
  check(C.name + ': X, THEN 60 s WITH THE TV STILL OFF AND NO NEW STEP: zero re-shows, zero scrolls', bar() === '' && SC.ours === o0 && SC.scrolls === s0, [bar(), SC.ours - o0, SC.scrolls - s0]);
  var xs = 0;
  for (var xi = 0; xi < 8; xi++) { RIG.advance(W + 100); if (bar() === MSG) { xs++; page.x(); } }
  check(C.name + ': ...nor in 8 more waits (no re-show storm, no pull to the top)', xs === 0 && SC.scrolls === s0, [xs, SC.scrolls - s0]);
  step(); RIG.advance(W + 100);
  check(C.name + ': X, THEN A NEW MISSED STEP: one show', bar() === MSG && SC.ours - o0 === 1, [bar(), SC.ours - o0]);
  RIG.advance(W * 4);
  check(C.name + ': ...and only one, however long the TV stays silent', SC.ours - o0 === 1, SC.ours - o0);
  /* another message replaces our line, then goes: ours returns ONCE, and that return does not scroll */
  page.err.apply(null, C.other); RIG.advance(W + 100);
  check(C.name + ': (another message replaced our line)', bar() === C.other[0], bar());
  page.x();
  s0 = SC.scrolls; o0 = SC.ours;
  RIG.advance(W + 100);
  check(C.name + ': AFTER ANOTHER MESSAGE REPLACED IT AND THAT ONE WENT: our line returns', bar() === MSG && SC.ours - o0 === 1, [bar(), SC.ours - o0]);
  check(C.name + ': ...and that return does NOT scroll the console', SC.scrolls === s0, SC.scrolls - s0);
  RIG.advance(W * 4);
  check(C.name + ': ...and returns once only', SC.ours - o0 === 1, SC.ours - o0);
  page.x();
  s0 = SC.scrolls; o0 = SC.ours;
  RIG.advance(W * 5);
  check(C.name + ': an X on the returned line: down until the next missed step', bar() === '' && SC.ours === o0 && SC.scrolls === s0, [bar(), SC.ours - o0]);
  /* replaced and cleared inside one wait (no look happened while it was up): still a replacement, not an X */
  step(); RIG.advance(W + 100);
  page.err.apply(null, C.other); page.x();
  s0 = SC.scrolls; o0 = SC.ours;
  RIG.advance(W + 100);
  check(C.name + ': replaced and gone inside one wait: our line returns once, no scroll', bar() === MSG && SC.ours - o0 === 1 && SC.scrolls === s0, [bar(), SC.ours - o0, SC.scrolls - s0]);
  page.hear({ t: 'tv_here', got: 999999999, ack: 1 });
  check(C.name + ': and the TV answering takes it down', bar() === '', bar());
});
(function () {
  /* the generic rule, on its own */
  var B = { on: true, words: '' };
  var bar = ACK.bar({ bar: function () { return B; }, text: function () { return { textContent: B.words }; }, on: function () { return B.on; },
                      write: function (m) { B.words = m; }, clear: function () { B.words = ''; }, free: ['TV connected.'] });
  B.words = 'TV connected.';
  check('bar(): words listed as free are not a message: the line may go over them', bar.show(MSG) === true && B.words === MSG);
  B.words = 'Something else'; 
  check('bar(): any other words: show() refuses and changes nothing', bar.show(MSG) === false && B.words === 'Something else' && bar.busy() === true);
  bar.hide(MSG);
  check('bar(): hide() leaves someone else\'s words alone', B.words === 'Something else');
  /* show(msg, false): the console's own hostError runs, but its scroll to the top does not */
  var W2 = { n: 0, scrollTo: function () { W2.n++; } }, orig = W2.scrollTo;
  var b2 = ACK.bar({ bar: function () { return B; }, text: function () { return { textContent: B.words }; }, on: function () { return B.on; }, win: W2,
                     write: function (m) { B.words = m; W2.scrollTo(0, 0); }, clear: function () { B.words = ''; } });
  B.words = '';
  check('bar(): show(msg, false) writes the line without the console\'s scroll to the top', b2.show(MSG, false) === true && B.words === MSG && W2.n === 0, W2.n);
  check('bar(): ...and the console\'s scrollTo is put back afterwards', W2.scrollTo === orig);
  B.words = '';
  check('bar(): show(msg, true) scrolls as the console always did', b2.show(MSG, true) === true && W2.n === 1, W2.n);
  /* the timer over a bar whose X empties its words, and a new miss while another message is on top */
  var Bx = { on: false, words: '' }, sx = { n: 0, ours: 0 };
  var bx = ACK.bar({ bar: function () { return Bx; }, text: function () { return { textContent: Bx.words }; }, on: function () { return Bx.on; },
                     win: { scrollTo: function () {} }, write: function (m, x) { Bx.words = m; Bx.on = true; if (m === MSG) sx.ours++; }, clear: function () { Bx.on = false; Bx.words = ''; } });
  var ow = bx.show; bx.show = function (m, sc) { if (sc !== false) sx.n++; return ow(m, sc); };
  var tx = ACK.make({ steps: { question: 1 }, key: 'XEMPTY', store: null, bar: bx });
  var px = tx.stamp({ t: 'question' }); tx.sent(px); tx.heard(newTv(px.step));
  tx.sent(tx.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('make(): (line up, one scrolling show)', Bx.on && Bx.words === MSG && sx.ours === 1 && sx.n === 1, sx);
  Bx.on = false; Bx.words = '';
  RIG.advance(60000);
  check('make(): an X that also empties the bar\'s words: still down 60 s later', !Bx.on && sx.ours === 1, sx);
  tx.sent(tx.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('make(): the next missed step: one show, and it may scroll (the first show for that miss)', Bx.on && sx.ours === 2 && sx.n === 2, sx);
  Bx.words = 'Something else';
  RIG.advance(W + 100);
  tx.sent(tx.stamp({ t: 'question' })); RIG.advance(W + 100);
  check('make(): another message on top, a new step missed meanwhile: ours still waits', Bx.words === 'Something else', Bx.words);
  Bx.on = false;
  RIG.advance(W + 100);
  check('make(): when that message goes, ours returns once WITHOUT a scroll (not a first show)', Bx.on && Bx.words === MSG && sx.ours === 3 && sx.n === 2, sx);
  check('SCROLL_ON_SHOW is ONE named constant, the old behaviour by default (first show for a missed step scrolls; Dean has not decided)', ACK.SCROLL_ON_SHOW === true);
})();

/* ---------------------------------------------------------------- 6. one night, not for ever */
print('\n6. SHOULD: "a new TV answered here" lasts one night in this tab, not for ever');
(function () {
  var ss = memStore(), ls = memStore();
  GLOBAL.sessionStorage = ss; GLOBAL.localStorage = ls;
  var a = ACK.make({ steps: { played: 1 }, key: 'NIGHT1' });
  var p = a.stamp({ t: 'played' }); a.sent(p); a.heard(newTv(p.step));
  check('remembered in sessionStorage (this tab: a reload keeps it)', !!ss.getItem('vpTvAck:NIGHT1'));
  check('...and NOT in localStorage (a new tab next week starts clean)', ls.getItem('vpTvAck:NIGHT1') === null);
  var b = ACK.make({ steps: { played: 1 }, key: 'NIGHT1' });
  check('a reload in the same tab tonight is still armed', b.armed() === true);
  ss.setItem('vpTvAck:OLD1', String(RIG.now() - ACK.KEEP_MS - 1));
  var c = ACK.make({ steps: { played: 1 }, key: 'OLD1' });
  check('a mark older than one night arms nothing, and is forgotten', c.armed() === false && ss.getItem('vpTvAck:OLD1') === null);
  var shown = [];
  var d = ACK.make({ steps: { played: 1 }, key: 'TAB1', store: memStore(), show: function (m) { shown.push(m); } });
  var q = d.stamp({ t: 'played' }); d.sent(q); d.heard(newTv(q.step));
  RIG.advance(ACK.KEEP_MS + 1000);
  for (var i = 0; i < 10; i++) { d.sent(d.stamp({ t: 'played' })); RIG.advance(30000); }
  check('A TAB LEFT OPEN SINCE LAST NIGHT, A NO-SCREEN MUSICAL BINGO NIGHT TONIGHT: never the line', shown.length === 0 && d.armed() === false, shown);
  var e = ACK.make({ steps: { played: 1 }, key: 'NONE1', show: function (m) { shown.push(m); } });
  for (var j = 0; j < 30; j++) { e.sent(e.stamp({ t: 'played' })); RIG.advance(30000); }
  check('"none ever (no-TV night)": a console that has never heard a new TV says nothing all night', shown.length === 0);
  var f = ACK.make({ steps: { played: 1 }, key: 'LONG1', store: memStore(), show: function (m) { shown.push(m); } });
  for (var k = 0; k < 40; k++) { var r = f.stamp({ t: 'played' }); f.sent(r); RIG.advance(500); f.heard(newTv(r.step)); RIG.advance(20 * 60 * 1000); }
  f.sent(f.stamp({ t: 'played' })); RIG.advance(W + 100);
  check('a long night with the TV answering all along stays armed (each got renews it): a TV switched off at 1am is still reported', shown.length === 1, shown.length);
  delete GLOBAL.sessionStorage; delete GLOBAL.localStorage;
})();

/* ---------------------------------------------------------------- 7. tv.html's game channels, run */
print('\n7. SHOULD: tv.html\'s game-channel answer, RUN (not where-it-is)');
(function () {
  var fn = RIG.lift(SRC.tv, 'onGameMsg');
  check('tv.html: has its game-channel handler', !!fn);
  if (!fn) return;
  var said = [], now = 300000;
  var D = { now: function () { return now; } };
  var make = new Function('Date', 'vpGate', 'noteHostAlive', 'tvMode', 'state', 'bingoFinished', 'bingoWinUp', 'enterEmbed', 'onGameMode', 'onAir', 'HOST_TYPES', 'saidShowing', 'game', 'c', 'showingNow',
    'function embedRetryWants(){ return false; }\n' +   /* 10 Dec 2026: no failed embed here (tv-slow-embed.test.js holds that path) */
    RIG.lift(SRC.tv, 'tvGot') + '\n' + fn + '\nreturn onGameMsg;');
  var c = { send: function (e) { said.push(e.payload); } };
  var h = make(D, function (p, cb) { cb(p); }, function () {}, 'ads', null, function () { return false; }, function () { return false; },
               function () {}, function () {}, function () { return false; }, { host_here: 1, state: 1, question: 1 }, {}, 'trivia', c, function () { return 'ads'; });
  for (var i = 0; i < 5; i++) { now += 400; h({ payload: { t: 'question', step: 50 + i } }); }
  var gots = said.map(function (o) { return o.got; });
  check('tv.html: five steps in two seconds on a game channel: five answers, each with its own number', gots.join(',') === '50,51,52,53,54', gots);
  check('tv.html: each answer is marked ack:1 and says what is on the wall', said.every(function (o) { return o.t === 'tv_here' && o.ack === 1 && o.showing === 'ads'; }), said);
  said.length = 0;
  h({ payload: { t: 'state' } }); h({ payload: { t: 'state' } });
  check('tv.html: routine traffic keeps its once in ten seconds', said.length === 0, said.length);
  h({ payload: { t: 'reveal_other_game_type', step: 77 } });
  check('tv.html: a step of a type tv.html does not know is still answered', said.length === 1 && said[0].got === 77, said);
})();

/* ---------------------------------------------------------------- 8. vp-room: the page's own line */
print('\n8. vp-room.js: linked() and confirm() (what MUST 1 asks of the room), RUN against a fake socket');
(function () {
  var sockets = [], NET = { up: true };
  function FakeWS(url) {
    this.url = url; this.readyState = 0; this.silent = false; sockets.push(this);
    var self = this;
    RIG.setTimeout(function () { if (!NET.up) { self.readyState = 3; if (self.onclose) self.onclose({ code: 1006 }); return; } self.readyState = 1; if (self.onopen) self.onopen(); }, 120);
  }
  FakeWS.prototype.send = function (s) {
    if (this.readyState !== 1) throw new Error('not open');
    var self = this;
    if (s === 'ping') RIG.setTimeout(function () { if (!self.silent && self.readyState === 1 && self.onmessage) self.onmessage({ data: 'pong' }); }, 40);
  };
  FakeWS.prototype.close = function () { this.readyState = 3; };
  function drain() { if (typeof drainMicrotasks === 'function') drainMicrotasks(); }
  function run(ms) { for (var t = 0; t < ms; t += 50) { drain(); RIG.advance(50); drain(); } }
  var saved = { window: GLOBAL.window, document: GLOBAL.document, navigator: GLOBAL.navigator, WebSocket: GLOBAL.WebSocket, location: GLOBAL.location, fetch: GLOBAL.fetch, sessionStorage: GLOBAL.sessionStorage };
  GLOBAL.window = { addEventListener: function () {}, console: { log: function () {} } };
  GLOBAL.document = { visibilityState: 'visible', addEventListener: function () {}, documentElement: { setAttribute: function () {} } };
  GLOBAL.navigator = { onLine: true };
  GLOBAL.WebSocket = FakeWS;
  GLOBAL.location = { search: '?roomserver=1' };
  GLOBAL.sessionStorage = { getItem: function () { return '1'; }, setItem: function () {} };
  GLOBAL.fetch = function () {
    return new Promise(function (res) { RIG.setTimeout(function () { res({ status: 200, ok: true, json: function () { return Promise.resolve({ total: 2, host: 1, tv: 1, phone: 0, answers: true, handover: true, pong: true }); } }); }, 100); });
  };
  try {
    (new Function('window', 'document', 'navigator', 'WebSocket', 'location', 'fetch', 'sessionStorage', readFile('venueplay/app/vp-room.js')))(
      GLOBAL.window, GLOBAL.document, GLOBAL.navigator, FakeWS, GLOBAL.location, GLOBAL.fetch, GLOBAL.sessionStorage);
    var V = GLOBAL.window.VPRoom; V.wanted();
    var r = V.connect('https://game.test', 'vp-ABC234', 'host', function () {}, {});
    run(1500);
    check('vp-room: (the room opened)', r.state() === 'open', r.state());
    check('vp-room: linked() is true while the socket is open', r.linked() === true);
    var ans = [];
    r.confirm(3000, function (ok) { ans.push(ok); }); run(500);
    check('vp-room: confirm(): ONE ping, the pong comes back: yes, at once', ans.join() === 'true', ans);
    var ws = sockets[sockets.length - 1]; ws.silent = true;
    ans = []; r.confirm(3000, function (ok) { ans.push(ok); }); run(2500);
    check('vp-room: a socket that looks open but hears nothing: no answer yet at 2.5 s', ans.length === 0, ans);
    run(1000);
    check('vp-room: ...and "no" when its time is up (the host\'s own Wi-Fi, not the TV)', ans.join() === 'false', ans);
    ws.readyState = 3;
    check('vp-room: a closed socket: linked() is false, send() says it only queued', r.linked() === false && r.send({ t: 'ball', step: 1 }) === false);
    ans = []; r.confirm(3000, function (ok) { ans.push(ok); });
    check('vp-room: confirm() on a closed socket: "no" straight away, nothing sent', ans.join() === 'false', ans);
    r.close();
    var g = V.venue('https://game.test', 'test-venue');
    var shim = g.channel('vp-XYZ234', 'host', function () { return null; }, { mark: false });
    check('vp-room channel: linked() before it is subscribed is false', shim.linked() === false);
    shim.subscribe(function () {}); run(1500);
    check('vp-room channel: linked() once its room is open', shim.linked() === true);
    var an2 = []; shim.confirm(3000, function (ok) { an2.push(ok); }); run(500);
    check('vp-room channel: confirm() asks its room', an2.join() === 'true', an2);
    shim.unsubscribe();
    check('vp-room channel: after unsubscribe, linked() is false', shim.linked() === false);
    /* SHOULD 2 (review 277-fix): in the room the page hears SUBSCRIBED when the socket opens and NOTHING while it
       reconnects, so its own `subscribed` flag stays true through a drop. Our line does not lean on that flag alone:
       link() asks the shim's linked(), which reads the socket. (G2b's lost bar listens for the status: see the row file.) */
    var heardS = [], subFlag = false;
    var sh3 = g.channel('vp-DRP234', 'host', function () { return null; }, { mark: false });
    sh3.subscribe(function (st) { heardS.push(st); if (st === 'SUBSCRIBED') subFlag = true; if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') subFlag = false; });
    run(1500);
    var lk = ACK.link(function () { return sh3; }, function () { return subFlag; });
    check('room drop: (open, the page told SUBSCRIBED, our link up)', heardS.join() === 'SUBSCRIBED' && sh3.linked() === true && lk.up() === true, heardS);
    var dropShown = [];
    var tvd = ACK.make({ steps: { question: 1 }, key: 'DROP1', store: null, link: lk, show: function (m) { dropShown.push(m); } });
    var pd = tvd.stamp({ t: 'question' }); tvd.sent(pd); tvd.heard(newTv(pd.step));
    NET.up = false;
    var wsd = sockets[sockets.length - 1]; wsd.readyState = 3; if (wsd.onclose) wsd.onclose({ code: 1006 });
    run(300);
    check('room drop: the page is told nothing, so its own subscribed flag is still true (the gap G2b\'s lost bar has)', heardS.join() === 'SUBSCRIBED' && subFlag === true, heardS);
    check('room drop: ...but the shim\'s linked() reads the socket: false, so our link() says down', sh3.linked() === false && lk.up() === false);
    tvd.sent(tvd.stamp({ t: 'question' }));
    check('room drop: a step during the drop starts no timer (the host\'s own drop)', tvd.pending() === 0, tvd.pending());
    NET.up = true; run(W + ACK.CONFIRM_MS + 1000);
    check('room drop: ...and no TV line for it, a whole wait later', dropShown.length === 0, dropShown.length);
    check('room drop: the room comes back: SUBSCRIBED again and linked() true', heardS[heardS.length - 1] === 'SUBSCRIBED' && heardS.length >= 2 && sh3.linked() === true, heardS);
    sh3.unsubscribe();
    /* a venue that has gone to Supabase: the shim is on the page's own channel (raffle/members: a VPChannel.keep handle) */
    var g2 = V.venue('https://game.test', 'fallen-venue'); g2.fallen('test');
    var cur = { state: 'joined', socket: { isConnected: function () { return true; } } };
    var keep = { on: function () { return keep; }, subscribe: function () { return keep; }, send: function () { return Promise.resolve('ok'); }, unsubscribe: function () {}, current: function () { return cur; } };
    var s2 = g2.channel('vp-FAL234', 'host', function () { return keep; }, { mark: false });
    s2.subscribe(function () {});
    check('vp-room channel on Supabase: linked() while the channel it is on now is joined', s2.linked() === true);
    cur.state = 'errored';
    check('vp-room channel on Supabase: linked() is false when that channel errored (judged through the keep handle)', s2.linked() === false);
    cur = null;
    check('vp-room channel on Supabase: no channel between a drop and its rebuild: not linked', s2.linked() === false);
  } catch (e) { check('vp-room: the room client runs here', false, String(e)); }
  for (var k in saved) { if (saved[k] === undefined) delete GLOBAL[k]; else GLOBAL[k] = saved[k]; }
})();
(function () {
  /* the console's link helper over each road */
  var l1 = ACK.link(function () { return { linked: function () { return false; } }; }, function () { return true; });
  var l2 = ACK.link(function () { return { state: 'errored' }; }, function () { return true; });
  var l3 = ACK.link(function () { return { state: 'joined', socket: { isConnected: function () { return false; } } }; }, function () { return true; });
  var l4 = ACK.link(function () { return { state: 'joined', socket: { isConnected: function () { return true; } } }; }, function () { return true; });
  var l5 = ACK.link(function () { return { state: 'joined' }; }, function () { return false; });
  var l6 = ACK.link(function () { return { current: function () { return { state: 'joined' }; } }; }, function () { return true; });
  var l7 = ACK.link(function () { return { current: function () { return null; } }; }, function () { return true; });
  check('link(): room says not linked -> down; Supabase channel errored -> down; its socket not connected -> down', l1.up() === false && l2.up() === false && l3.up() === false);
  check('link(): joined on a connected socket -> up; the page not subscribed -> down', l4.up() === true && l5.up() === false);
  check('link(): a VPChannel.keep handle is judged by the channel it is on now (none: down)', l6.up() === true && l7.up() === false);
  GLOBAL.navigator = { onLine: false };
  check('link(): the iPad says it is offline -> down, whatever the channel says', l4.up() === false);
  delete GLOBAL.navigator;
  var said = []; l4.confirm(function (ok) { said.push(ok); });
  check('link(): a road with no ping to ask (Supabase) says yes: up() already said what it can', said.join() === 'true');
})();

RIG.done('tv ack');

