/* THE SAMPLE SLIDES AFTER THE DEMO GAME, RUN (Jobs row 285, rebuilt 30 Nov 2026; Dean 7 Nov 2026, INBOX 135 step 5;
   INBOX 412 step 6).

   Runs, in jsc:
     1. venueplay/app/vp-trial-ads.js: the TV address part from a venue's answers (known keys only) and back; the
        placeholders ("Welcome to" the demo venue Your Local, never the venue's own name or logo; What's on from the games
        ticked, trivia when none; two sample slides with no price; every one marked as a sample); one real slide and they
        all go; everything escaped; no price and no real or test venue name in any word a sample can show.
     2. venueplay/app/vp-demo.js endStep: the winner held 6 s, then the whole leaderboard brought forward, held 10 s, then
        the ads; once only; a board-only show (suspense off) straight to its 10 s.
     3. venueplay/tv.html trialMix and loopEntries, lifted and run: only with ?trial=1 on a venue's address, never on the
        sales demo, not while the venue's screen is still loading, the real loop untouched otherwise.
     4. venueplay/app/trivia/host.html demoStep, lifted and run with the real vp-trivia-finale.js plan: the demo moves its
        own show on (board, then End game to the ads), tells the page "ads", and runs nothing more; a show that did not
        load still closes at 20 s as before.
     5. venueplay/app/try.html: the TV frame asks for &trial=1 with the venue's answers; on the laptop layout the result
        goes in the side panel and Continue to setup is there the whole game; the stacked phone layout waits for the ads
        before the result covers the TV.
     6. venueplay/app/play-quick.html: the big screen holds the ads VPQuick.cfg.ADS_HOLD_MS before the choices; a phone
        moves on 8 s after the podium as before.
     7. House rules on every new word.

   Run from the repo root:  jsc tools/test-trial-ads.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
function lift(src, head) {
  var i = src.indexOf(head); if (i < 0) return '';
  var j = i, d = 0, st = false;
  for (; j < src.length; j++) { if (src[j] === '{') { d++; st = true; } else if (src[j] === '}') { d--; if (st && d === 0) break; } }
  return src.slice(i, j + 1);
}
var ADS_JS = readFile('venueplay/app/vp-trial-ads.js'), TV = readFile('venueplay/tv.html'), HOST = readFile('venueplay/app/trivia/host.html');
var TRY = readFile('venueplay/app/try.html'), QP = readFile('venueplay/app/play-quick.html'), QCFG = readFile('venueplay/app/vp-quick-config.js');
var window = this; window.location = { origin: 'https://venueplay.com.au', search: '', hash: '', pathname: '/' };
load('venueplay/app/vp-trial-ads.js'); load('venueplay/app/vp-demo.js'); load('venueplay/app/vp-trivia-finale.js');
var A = window.VPTrialAds, D = window.VPDemo, F = window.VPTriviaFinale;

section('1. The placeholders (vp-trial-ads.js)');
check('the address part from the answers: trial=1, games and nights in the house order, known keys only',
  A.query({ games: ['musical', 'trivia', '<b>', 'raffles'], nights: ['fri', 'tue', 'x'] }) === '&trial=1&tg=trivia,musical,raffles&tn=tue,fri', A.query({ games: ['musical', 'trivia', '<b>', 'raffles'], nights: ['fri', 'tue', 'x'] }));
check('no answers at all: still the demo TV (&trial=1), nothing else', A.query(null) === '&trial=1' && A.query({}) === '&trial=1');
var rd = A.read('?venue=test-alpha&intro=0&trial=1&tg=trivia,%3Cscript%3E,bingo&tn=mon,zzz');
check('read back: only known games and nights get through from the address', rd && JSON.stringify(rd.games) === '["trivia","bingo"]' && JSON.stringify(rd.nights) === '["mon"]', rd);
check('no trial=1 in the address: not the demo TV (null)', A.read('?venue=test-alpha&intro=0') === null && A.read('?venue=x&trial=10') === null);
var sl = A.slides({ name: 'The Mini Bar', logo: 'https://cdn.example/logo.png', games: ['musical', 'trivia'], nights: ['tue', 'fri'] });
check('the placeholders: "Welcome to" the demo venue Your Local first, then What\'s on, then two sample slides', sl.length === 4 && sl[0].kind === 'name' && sl[0].name === 'Your Local' && A.DEMO_NAME === 'Your Local' && sl[1].kind === 'whatson' && sl[2].kind === 'deal' && sl[3].kind === 'deal', sl);
check('What\'s on lists the games ticked in the house order (trivia first) and the nights', JSON.stringify(sl[1].games) === '["Trivia","Musical bingo"]' && JSON.stringify(sl[1].nights) === '["Tuesday","Friday"]', sl[1]);
var sn = A.slides({ name: 'Test Alpha', logo: 'javascript:alert(1)', games: [] });
check('the venue\'s own name and logo never go on a sample slide (no real venue beside made-up slides; 30 Nov 2026)', JSON.stringify(sl).indexOf('Mini Bar') < 0 && JSON.stringify(sl).indexOf('cdn.example') < 0 && JSON.stringify(sn).indexOf('Test Alpha') < 0 && JSON.stringify(sn).indexOf('javascript') < 0 && sl.concat(sn).every(function (p) { return p.kind !== 'logo'; }), sl.concat(sn));
check('no games ticked: trivia stands in (the game they just played)', JSON.stringify(sn[1].games) === '["Trivia"]', sn[1]);
check('every placeholder is marked as a sample', sl.concat(sn).every(function (p) { return p.sample === true; }), sl);
var hName = A.html(sl[0]), hDeal = A.html(sl[2]), hWo = A.html(sl[1]);
check('the welcome slide says Welcome to above Your Local', /<div class="vpta-welcome">Welcome to<\/div><div class="vpta-name">Your Local<\/div>/.test(hName), hName);
check('each placeholder slide carries the sample line', sl.every(function (p) { var h = A.html(p); return h.indexOf(A.SAMPLE_LINE) >= 0 && /class="vpta-sample"/.test(h); }), hDeal);
var evil = A.html({ kind: 'name', name: '<img src=x onerror=alert(1)>' });
check('a name is escaped on the wall', evil.indexOf('<img') < 0 && evil.indexOf('&lt;img') >= 0, evil);
/* NO PRICE AND NO REAL VENUE IN ANY SAMPLE WORD (30 Nov 2026: "don't touch a price"; "no real venue beside invented claims").
   Every word every placeholder can show, for every game and night, tags stripped, plus the sample deals' own fields. */
var allGames = A.GAMES.map(function (g) { return g[0]; }), allNights = A.NIGHTS.map(function (n) { return n[0]; });
var shown = A.slides({ name: 'Tugun Bowls Club', logo: '/x.png', games: allGames, nights: allNights }).concat(sn).map(function (p) { return A.html(p).replace(/<[^>]*>/g, ' '); }).join(' | ') +
  ' | ' + A.DEALS.map(function (d) { return [d.head, d.line, d.big, d.price].join(' '); }).join(' | ') + ' | ' + A.SAMPLE_LINE + ' | ' + A.DEMO_NAME;
var PRICE = [/\$\s?\d/, /\d+\s?(dollars?|bucks)\b/i, /%/, /\b\d+\s?off\b/i, /half price/i, /\bfree\b/i];
check('no day on the trivia sample (it must not clash with the nights they ticked on the slide before)', !/day/i.test(A.DEALS.map(function (d) { return d.head + ' ' + d.line; }).join(' ')), A.DEALS);
check('the sample line and a sample slide wrap and fit a narrow screen (review 30 Nov SHOULD 5)', /\.vpta \.vpta-sample\{[^}]*padding:0 6cqw/.test(A.CSS) && /\.vpta \.vpta-split\{[^}]*flex-wrap:wrap/.test(A.CSS));
check('no price anywhere in the sample slides ($ and a number, dollars, bucks, %, off, half price, free)', PRICE.every(function (r) { return !r.test(shown); }) && A.DEALS.every(function (d) { return d.price === undefined; }), shown);
var REAL = ['Mini Bar', 'Tugun', 'Deepwater', 'Lunatic', 'Convent Brewery', 'Test Alpha', 'Test Beta'];
check('no real or test venue name in the sample slides (names from the repo\'s venue fixtures)', REAL.every(function (n) { return shown.toLowerCase().indexOf(n.toLowerCase()) < 0; }), shown);
var mixNone = A.mix([], { on: true, name: 'Test Alpha', games: ['trivia'] });
check('nothing of its own on the wall: the four placeholders', mixNone.length === 4 && mixNone.every(function (e) { return e.type === 'trial'; }), mixNone);
check('each sample slide on the loop is up SECS (5 s), so a whole loop of four is 20 s', A.SECS === 5 && mixNone.every(function (e) { return e.secs === 5; }), mixNone);
var ownDraws = [{ type: 'auto-draws' }];
check('ANYTHING of its own (draws, a raffle, its What\'s on): the real loop, untouched, no sample beside it (review 30 Nov MUST 1)', A.mix(ownDraws, { on: true, games: ['trivia'] }) === ownDraws && A.mix([{ type: 'auto-raffle' }, { type: 'auto-whatson' }], { on: true }).length === 2);
var real = [{ type: 'slide', slide: { head: 'Wings' } }, { type: 'auto-draws' }];
check('one real slide: the real loop, untouched, every placeholder gone', A.mix(real, { on: true, name: 'Test Alpha' }) === real);
check('not on: untouched', A.mix(real.slice(1), { on: false }).length === 1 && A.mix(real.slice(1), null).length === 1);
check('the look is put in the page once', (function () {
  var added = [], doc = { getElementById: function (id) { return added.length ? { id: id } : null; }, createElement: function () { return {}; }, head: { appendChild: function (x) { added.push(x); } } };
  return A.addStyle(doc) === true && A.addStyle(doc) === false && added.length === 1 && added[0].id === 'vpTrialAdsCss';
})());
check('the sample line is big enough to read across a room (design review 9 Nov)', /\.vpta \.vpta-sample\{[^}]*font-size:clamp\(14px,2\.2cqw,32px\)/.test(A.CSS));

section('2. The demo\'s end of the game (vp-demo.js endStep, with the real finale plan)');
var rows3 = [{ name: 'A', points: 30 }, { name: 'B', points: 20 }, { name: 'C', points: 10 }];
var plan3 = F.plan(true, rows3), w3 = F.stageStart(plan3, 'winner'), b3 = F.stageStart(plan3, 'board');
check('the finale plan has a winner step and a board 60 s later (what a real night does)', typeof w3 === 'number' && b3 - w3 === 60000, [w3, b3]);
check('before the winner has had 6 s: wait', D.endStep(plan3, w3, false) === '' && D.endStep(plan3, w3 + 5999, false) === '');
check('the winner held 6 s: bring the whole leaderboard forward', D.endStep(plan3, w3 + D.WINNER_HOLD_MS, false) === 'board' && D.WINNER_HOLD_MS === 6000);
check('the board up under 10 s: wait', D.endStep(plan3, b3 + 9999, false) === '');
check('the board held 10 s ("about 10 s"): the ads', D.endStep(plan3, b3 + D.BOARD_HOLD_MS, false) === 'ads' && D.BOARD_HOLD_MS === 10000);
check('already on the ads: nothing more, ever', D.endStep(plan3, b3 + 999999, true) === '');
var planB = F.plan(false, rows3);
check('suspense off (the board first): the ads 10 s after it, no winner step', D.endStep(planB, 9999, false) === '' && D.endStep(planB, 10000, false) === 'ads');
check('no plan or a broken clock: wait, never a throw', D.endStep(null, 5000, false) === '' && D.endStep(plan3, NaN, false) === '');

section('3. tv.html: only the demo\'s own TV shows them');
var TV_FNS = ['function trialMix(arr){', 'function loopEntries(){', 'function hasRaffle(r){', 'function rafflesOnWall(){', 'function setupSlideWanted(){', 'function withPromo(arr){'].map(function (h) { return lift(TV, h); });
check('tv.html has trialMix and loopEntries', TV_FNS.every(function (f) { return f.length > 20; }));
var trialLine = /var TRIAL_ADS=\(function\(\)\{ try\{ return \(([^)]*)\) \? VPTrialAds\.read\(window\.location\.search\) : null; \}catch\(e\)\{ return null; \} \}\)\(\);/.exec(TV);
check('TRIAL_ADS is read once from the address, never on the sales demo, only on a venue\'s address and only inside the demo page\'s frame', !!trialLine && trialLine[1] === '!VP_DEMO && VENUE_SLUG && window.VPTrialAds && window.top!==window', trialLine && trialLine[1]);
function tvWorld(o) {
  var src = 'var VP_DEMO=' + !!o.demo + ', VENUE_SLUG=' + JSON.stringify(o.slug === undefined ? 'test-alpha' : o.slug) + ', VPTrialAds=window.VPTrialAds, venueScreenKnown=true, venueLogoUrl=' + JSON.stringify(o.logo || '') +
    ', holdVenueName="Test Alpha", screenLoadingNow=' + !!o.loading + ', ADS=' + JSON.stringify(o.ads || { slides: [] }) + ', BAD_IMG={};' +
    'var TRIAL_ADS=(function(){ try{ return (' + (trialLine ? trialLine[1] : 'false') + ') ? VPTrialAds.read(' + JSON.stringify(o.search || '') + ') : null; }catch(e){ return null; } })();' +
    'var SCREEN_LAPSED_QR=false, PROMO_EVERY=5; function screenLoading(){return screenLoadingNow;} function venuePending(){return false;} function slideVisible(){return true;}' + TV_FNS.join('\n') + '; return loopEntries();';
  var w = { VPTrialAds: window.VPTrialAds };
  w.top = o.top ? w : {};   // framed by the demo page unless o.top (opened on its own)
  return (new Function('window', src))(w);
}
var tvA = tvWorld({ search: '?venue=test-alpha&intro=0&trial=1&tg=trivia,bingo', logo: 'https://cdn.example/l.png' });
check('the demo TV with no slides: Welcome to Your Local (not its own logo or name), What\'s on, two samples', tvA.length === 4 && tvA[0].type === 'trial' && tvA[0].p.kind === 'name' && tvA[0].p.name === 'Your Local' && JSON.stringify(tvA[1].p.games) === '["Trivia","Bingo"]', tvA);
check('a TV without trial=1 (a venue\'s real TV, opened by its code): no samples, the holding card as before', (function () { var e = tvWorld({ search: '?venue=test-alpha' }); return e.length === 1 && e[0].type === 'holding'; })());
check('the sales demo (?demo=1): never', (function () { var e = tvWorld({ demo: true, search: '?demo=1&venue=test-alpha&trial=1' }); return !e.some(function (x) { return x.type === 'trial'; }); })());
check('no venue address: never', (function () { var e = tvWorld({ slug: '', search: '?trial=1' }); return !e.some(function (x) { return x.type === 'trial'; }); })());
check('while the venue\'s screen is still loading: not yet (its name, logo and real slides answer first)', (function () { var e = tvWorld({ loading: true, search: '?venue=test-alpha&trial=1' }); return !e.some(function (x) { return x.type === 'trial'; }); })());
check('a ?trial=1 address opened on its own (not inside the demo page, e.g. copied to a pub\'s real TV): no samples', (function () { var e = tvWorld({ top: true, search: '?venue=test-alpha&trial=1' }); return !e.some(function (x) { return x.type === 'trial'; }); })());
check('the demo TV of a venue with its own draws, raffle or nights: no samples beside its real ones (review 30 Nov MUST 1)', (function () {
  var a = tvWorld({ search: '?venue=test-alpha&trial=1', ads: { slides: [], draws: [{ name: 'Members' }] } });
  var b = tvWorld({ search: '?venue=test-alpha&trial=1', ads: { slides: [], raffle: { label: 'Meat Raffle', day: 'Friday', time: '6:30pm' } } });
  return !a.concat(b).some(function (x) { return x.type === 'trial'; }) && a.some(function (x) { return x.type === 'auto-draws'; });
})());
check('tv.html asks for the samples only when nothing else is on the wall (after slides, draws, raffles and What\'s on)', /\n    if\(!arr\.length\) arr=trialMix\(arr\);/.test(lift(TV, 'function loopEntries(){')) && (lift(TV, 'function loopEntries(){').match(/trialMix\(/g) || []).length === 1 && lift(TV, 'function loopEntries(){').indexOf('arr=trialMix(arr)') > lift(TV, 'function loopEntries(){').indexOf('auto-whatson'));
check('tv.html loads vp-trial-ads.js only on a ?trial=1 address (a real TV never fetches it)', /<script>if\(\/\[\?&\]trial=1\(&\|\$\)\/\.test\(location\.search\)\) document\.write\('<script src="\/app\/vp-trial-ads\.js"><\\\/script>'\);<\/script>/.test(TV) && !/\n<script src="\/app\/vp-trial-ads\.js"><\/script>/.test(TV));
check('a venue with a real slide on the demo TV: its own slide, no samples', (function () { var e = tvWorld({ search: '?venue=test-alpha&trial=1', ads: { slides: [{ head: 'Wings Wednesday' }] } }); return e.length === 1 && e[0].type === 'slide'; })());
check('tv.html hands the samples no name and no logo (only the games and nights)', /VPTrialAds\.mix\(arr, \{ on:true, games:TRIAL_ADS\.games, nights:TRIAL_ADS\.nights \}\)/.test(lift(TV, 'function trialMix(arr){')), lift(TV, 'function trialMix(arr){'));
check('tv.html draws a trial entry with its own class and html', 
  /if\(e\.type==="trial"\)\{ try\{ VPTrialAds\.addStyle\(document\); \}catch\(x\)\{\} return VPTrialAds\.cls\(e\.p\); \}/.test(lift(TV, 'function entryClass(e){')) &&
  /if\(e\.type==="trial"\)\{ try\{ return VPTrialAds\.html\(e\.p\); \}catch\(x\)\{ return ""; \} \}/.test(lift(TV, 'function entryInner(e){')));

section('4. host.html: the demo console moves its own show on, then End game to the ads');
var DS = lift(HOST, 'function demoStep(){');
check('demoStep is in host.html', DS.length > 200);
function hostWorld(o) {
  var log = [], t0 = 1000000, G = { status: 'ended', finale: o.finale === false ? null : { s: true, runAt: t0, auto: true, phones: false, st: '' }, board: rows3, busy: false, qtotal: 5, current: { qi: 5 } };
  var env = { now: t0, G: G, log: log, said: [] };
  var src = 'var _demo={ last:"", at:0, start:false, told:false, closed:false, opened:true, ads:false }, DEMO_N=1, DEMO_HOLD=6000;' +
    'var Date={ now:function(){ return env.now; } };' +
    'function playerCount(){return 1;} function answeredCount(){return 1;} function remainingSecs(){return 0;} function $(){return null;}' +
    'function demoSay(m){ env.said.push(m); } function openLobby(){} function startRound(){} function firstQuestion(){} function reveal(){} function finish(){} function nextQuestion(){}' +
    'function closeNight(){ env.log.push("closeNight"); } function finSteps(){ return VPTriviaFinale.plan(G.finale.s, G.board); }' +
    'function sendFinale(){ env.log.push("sendFinale@"+(Date.now()-G.finale.runAt)); } function finTick(){ env.log.push("finTick"); } function saveTrivia(){ env.log.push("save"); } function endGameToAds(){ env.log.push("endGameToAds"); }' +
    DS + '; return demoStep;';
  env.step = (new Function('env', 'G', 'VPDemo', 'VPTriviaFinale', src))(env, G, D, F);
  return env;
}
var H = hostWorld({});
H.step();
check('the first tick on the podium tells the page "done", once', H.said.filter(function (m) { return m.status === 'done'; }).length === 1);
H.now = 1000000 + w3 + 6000; H.step();
var bAt = F.stageStart(F.plan(true, rows3), 'board');
check('the winner held 6 s: the whole leaderboard is brought forward on the TV (the show\'s clock moved to the board, saved, sent, ticked)', H.log.join(',') === 'save,sendFinale@' + bAt + ',finTick' && H.now - H.G.finale.runAt === bAt, H.log);
H.now += 9000; H.step();
check('under 10 s of the board: nothing yet', H.log.indexOf('endGameToAds') < 0, H.log);
H.now += 1000; H.step();
check('the board held 10 s: End game to the ads (the show stopped, the session closed, to_ads), and the page is told "ads"', H.log.filter(function (x) { return x === 'endGameToAds'; }).length === 1 && H.said[H.said.length - 1].status === 'ads', H.log);
H.G.status = 'setup'; H.now += 5000; var nSaid = H.said.length; H.step(); H.step();
check('after the ads the demo runs nothing more (no new lobby, no second End game) and keeps saying "ads"', H.log.filter(function (x) { return x === 'endGameToAds'; }).length === 1 && H.said.length === nSaid + 2 && H.said[H.said.length - 1].status === 'ads');
var H2 = hostWorld({ finale: false });
H2.step(); H2.now += 20000; H2.step();
check('no show to move on (the finale did not load): the session still closes at 20 s, as before', H2.log.join(',') === 'closeNight', H2.log);
check('a real night never runs this: demoStep runs only from demoDrive, which only a framed ?demo=auto console starts', /if\(DEMO==="auto" && demoFramed\(\)\) demoDrive\(\);/.test(HOST) && /setInterval\(demoStep, 500\)/.test(lift(HOST, 'function demoDrive(){')));

section('5. try.html: the TV stays in view for the ads');
check('try.html loads vp-trial-ads.js and asks for the demo TV with the venue\'s own answers', /<script src="\/app\/vp-trial-ads\.js"><\/script>/.test(TRY) &&
  /frame\(VPDemo\.tvUrl\(S\.slug\)\+\(window\.VPTrialAds \? VPTrialAds\.query\(S\.answers\) : ""\), "", "Your TV screen"\)/.test(TRY) && /S\.answers=\(ctx\.settings && ctx\.settings\.setup_answers\) \|\| \{\};/.test(TRY));
check('the laptop layout puts the result in the side panel (never over the TV) and shows Continue to setup there the whole game',
  /if\(!p\.stacked\)\{ var dn=\$\("done"\); dn\.removeAttribute\("aria-modal"\); dn\.setAttribute\("role","region"\); \$\("side"\)\.insertBefore\(dn, \$\("toSetup"\)\); \$\("toSetup"\)\.hidden=false; \}/.test(TRY) &&
  /<a class="btn ghost" id="toSetup" href="\/app\/" data-next="console" hidden>Continue to setup<\/a>/.test(TRY) && /\.side \.done\{ position:static;/.test(TRY));
function tryWorld(plan) {
  var els = {}, timers = [];
  function el(id) { if (!els[id]) els[id] = { id: id, hidden: true, textContent: '', on: false, focused: false, classList: { add: function (c) { if (c === 'on') els[id].on = true; }, contains: function (c) { return c === 'on' && els[id].on; } }, focus: function () { els[id].focused = true; } }; return els[id]; }
  var S = { plan: plan };
  var src = 'var ADS_WAIT_MS=60000, ADS_SEEN_MS=22000, _adsSeen=false;' + ['function finished(board){', 'function showDone(){', 'function toAds(){', 'function say(t){'].map(function (h) { return lift(TRY, h); }).join('\n') +
    '; return { finished:finished, toAds:toAds };';
  var doc = { createElement: function () { return { textContent: '' }; } };
  el('doneBoard').appendChild = function () {}; el('doneBoard').innerHTML = '';
  var api = (new Function('S', '$', 'document', 'setTimeout', 'clearTimeout', src))(S, el, doc, function (f, ms) { timers.push({ f: f, ms: ms, live: true }); return timers.length; }, function (n) { if (timers[n - 1]) timers[n - 1].live = false; });
  return { api: api, el: el, timers: timers, S: S, fire: function () { timers.filter(function (t) { return t.live; }).forEach(function (t) { t.live = false; t.f(); }); } };
}
var T1 = tryWorld({ tv: true, stacked: false });
T1.api.finished([{ name: 'A', points: 3 }]);
check('laptop: the result 6 s after the podium, as before (it sits beside the TV)', T1.timers.length === 1 && T1.timers[0].ms === 6000);
T1.api.toAds();
check('laptop: on the ads, one line says the TV is on their slides (samples until they add their own)', T1.el('doneAds').hidden === false && /on your slides/.test(T1.el('playStatus').textContent), T1.el('playStatus').textContent);
var T2 = tryWorld({ tv: true, stacked: true });
T2.api.finished([]);
check('stacked phone: the result waits for the ads (60 s at the most), it does not cover the small TV after 6 s', T2.timers.length === 1 && T2.timers[0].ms === 60000);
T2.api.toAds();
check('stacked phone: once on the ads, the result one whole sample loop later (22 s, the first timer called off)', T2.timers[0].live === false && T2.timers[1] && T2.timers[1].ms === 22000 && T2.timers[1].live);
check('try.html holds at least one whole loop of the sample slides', /var ADS_WAIT_MS=60000, ADS_SEEN_MS=22000, _adsSeen=false;/.test(TRY) && 22000 >= A.SECS * 4 * 1000);
T2.fire();
check('  and then it shows, once', T2.el('done').on === true && T2.el('toConsole').focused === true);
var T3 = tryWorld({ player: true, tvCode: true });
T3.api.finished([]); T3.api.toAds();
check('their real TV by code (no TV on this page): 6 s as before, and no "on your slides" line', T3.timers.length === 1 && T3.timers[0].ms === 6000 && T3.el('doneAds').hidden === true);
check('the "ads" message reaches toAds', /else if\(d\.status==="ads"\) toAds\(\);/.test(TRY));

section('6. play-quick.html: the big screen holds the ads, then the choices');
var cfgWin = { location: { search: '' }, VP_START_API: 'https://api.example' }; (new Function('window', 'root', 'var self=window;' + QCFG.replace('typeof window !== "undefined" ? window : this', 'window')))(cfgWin, cfgWin);
var QC = cfgWin.VPQuick && cfgWin.VPQuick.cfg;
check('ADS_HOLD_MS is one setting in vp-quick-config.js: 22 s, at least one whole loop of the 4 sample slides', QC && QC.ADS_HOLD_MS === 22000 && QC.ADS_HOLD_MS >= A.SECS * 4 * 1000 && (QCFG.match(/ADS_HOLD_MS:/g) || []).length === 1, QC && QC.ADS_HOLD_MS);
check('play-quick loads vp-trial-ads.js and asks for the demo TV with the games they just ticked', /<script src="\/app\/vp-trial-ads\.js"><\/script>/.test(QP) &&
  /frame\(VPDemo\.tvUrl\(S\.slug\)\+trialQuery\(\), "screen", "Your TV screen"\)/.test(QP) && /VPTrialAds\.query\(\{ games: Array\.isArray\(picks\) \? picks : \[\] \}\)/.test(lift(QP, 'function trialQuery(){')));
function qpWorld(plan, hold) {
  var timers = [], log = [];
  var src = 'var _endT=null, _adsOn=false, ADS_WAIT_MS=60000;' + ['function adsHold(){', 'function endSoon(ms){', 'function finished(){', 'function onAds(){'].map(function (h) { return lift(QP, h); }).join('\n') + '; return { finished:finished, onAds:onAds };';
  var api = (new Function('S', 'VPQuick', 'qtrack', 'endDemo', 'setTimeout', 'clearTimeout', '$', src))({ plan: plan }, { cfg: { ADS_HOLD_MS: hold } }, function (s) { log.push(s); }, function () { log.push('endDemo'); },
    function (f, ms) { timers.push({ f: f, ms: ms, live: true }); return timers.length; }, function (n) { if (n && timers[n - 1]) timers[n - 1].live = false; }, function () { return { hidden: true }; });
  return { api: api, timers: timers, log: log, live: function () { return timers.filter(function (t) { return t.live; }); } };
}
var Q1 = qpWorld({ tv: true, driver: true }, 22000);
Q1.api.finished();
check('big screen: the podium is counted once and the choices wait for the ads (60 s at the most)', Q1.log.join(',') === 'podium_seen' && Q1.live().length === 1 && Q1.live()[0].ms === 60000);
Q1.api.onAds(); Q1.api.onAds();
check('big screen: on the ads, the choices ADS_HOLD_MS later, once', Q1.live().length === 1 && Q1.live()[0].ms === 22000);
Q1.live()[0].f();
check('  and then the demo ends (the choices)', Q1.log[Q1.log.length - 1] === 'endDemo');
var Q2 = qpWorld({ player: true, driver: true, phoneOnly: true }, 10000);
Q2.api.finished(); Q2.api.onAds();
check('a phone: 8 s after the podium, as before; the ads message changes nothing', Q2.live().length === 1 && Q2.live()[0].ms === 8000);
var Q3 = qpWorld({ tv: true, driver: true }, 0);
Q3.api.finished();
check('ADS_HOLD_MS 0: the big screen goes back to 8 s after the podium', Q3.live().length === 1 && Q3.live()[0].ms === 8000);
check('the "ads" message reaches onAds, and endDemo calls off a pending move on', /if\(d\.status==="ads"\) onAds\(\);/.test(QP) && /function endDemo\(\)\{ if\(_endT\)\{ clearTimeout\(_endT\); _endT=null; \}/.test(QP));

section('7. House rules on the new words');
var words = [A.SAMPLE_LINE, 'Welcome to', A.DEMO_NAME, 'Your TV is now on your slides, the way it will be between games. If you have none yet, it shows sample slides.', 'Continue to setup', 'Your TV is on your slides now.'];
A.DEALS.forEach(function (d) { words.push(d.head, d.line, d.big); });
check('no em or en dash in any new word or in the files', !/[—–]/.test(words.join(' ') + ADS_JS) && words.every(function (w) { return TRY.indexOf(w) >= 0 || ADS_JS.indexOf(w) >= 0 || w === 'Welcome to'; }));
check('no capital VenuePlay, no "roster", no support number in the new words', !/VenuePlay|VENUEPLAY|[Rr]oster|07 5228/.test(words.join(' ') + ADS_JS));

print('');
print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
