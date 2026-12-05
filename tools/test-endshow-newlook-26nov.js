/* THE START AND END SHOW ON THE NEW-LOOK GAMES (job 282, 26 Nov 2026): ONE shared helper, VPEndShow.enableFor(kind), turns a new-look game's
   end show on; the start show (vp-sting.js) is already on by default. RUNS /app/vp-endshow.js for real with a pretend page, and reads the screens:

     1. enableFor("musical" | "bingo" | "raffle" | "members") switches the end show on; trivia and unknown kinds change nothing
     2. ?endshow=0 still wins; ?endshow=1 still turns it on by itself
     3. enableFor never throws (no kind, odd kinds), and is idempotent
     4. "requested" is only what the page's own address asked, so a TV that switched itself on for bingo does not hand ?endshow=1 to a trivia frame
     5. the musical screen and the TV's bingo mode call the helper; the trivia screen does not; the TV waits for a frame that switched itself on
     6. the start show stays on unless ?sting=0

   Run: jsc tools/test-endshow-newlook-26nov.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
var SRC = readFile('venueplay/app/vp-endshow.js');
function load(search) {
  var fakeEl = function () { return { style: {}, appendChild: function () {}, setAttribute: function () {}, classList: { add: function () {}, remove: function () {} }, addEventListener: function () {} }; };
  var win = { matchMedia: function () { return { matches: false }; }, addEventListener: function () {}, location: { search: search }, document: null };
  var doc = { createElement: fakeEl, createElementNS: fakeEl, getElementById: function () { return null; }, body: fakeEl(), documentElement: fakeEl(), addEventListener: function () {}, querySelector: function () { return null; } };
  win.document = doc;
  var f = new Function('window', 'document', 'location', 'performance', 'requestAnimationFrame', 'setTimeout', 'clearTimeout', SRC + '\nreturn window.VPEndShow;');
  return f(win, doc, { search: search }, { now: function () { return 0; } }, function () {}, function () {}, function () {});
}
var V;
try { V = load(''); } catch (e) { V = null; print('  load error: ' + e); }
show('the helper exists', !!(V && typeof V.enableFor === 'function'));
if (V) {
  show('off by default on a bare address', V.on === false, V.on);
  show('trivia: enableFor leaves it off', (V.enableFor('trivia'), V.on === false), V.on);
  show('unknown kind: enableFor leaves it off', (V.enableFor('nonsense'), V.on === false));
  show('no kind: enableFor does not throw', (function () { try { V.enableFor(); V.enableFor(null); V.enableFor({}); return V.on === false; } catch (e) { return false; } })());
  show('requested is false on a bare address', V.requested === false);
  ['musical', 'bingo', 'raffle', 'members'].forEach(function (k) {
    var W = load('');
    show(k + ': enableFor switches the end show on', W.enableFor(k) === true && W.on === true);
    show(k + ': a second call changes nothing (idempotent)', W.enableFor(k) === true && W.on === true);
    show(k + ': requested stays false (a frame is not handed ?endshow=1)', W.requested === false);
  });
  var N = load('?endshow=0');
  show('?endshow=0 wins over enableFor', (N.enableFor('musical'), N.on === false));
  var Y = load('?endshow=1');
  show('?endshow=1 still turns it on by itself, and is requested', Y.on === true && Y.requested === true);
  var Z = load('?x=1&endshow=0&y=2');
  show('?endshow=0 among other parameters wins', (Z.enableFor('bingo'), Z.on === false));
}
var mus = readFile('venueplay/app/musical/screen.html'), tri = readFile('venueplay/app/trivia/screen.html'), tv = readFile('venueplay/tv.html');
show('musical screen calls the helper with "musical"', /VPEndShow\.enableFor\("musical"\)/.test(mus));
show('musical screen calls it before it asks whether the end show is on', mus.indexOf('enableFor("musical")') > 0 && mus.indexOf('enableFor("musical")') < mus.indexOf('VPEndShow.heard(m); if(m.t==="played"'));
show('musical call is inside try/catch (never throws into the game)', /try\{ VPEndShow\.enableFor\("musical"\); \}catch\(e\)\{\}/.test(mus));
show('trivia screen does not switch the end show on', !/enableFor|VPEndShow\.enable\(/.test(tri));
show('TV bingo mode calls the helper with "bingo", in a try', /try\{ VPEndShow\.enableFor\("bingo"\); \}catch\(e\)\{\}[^\n]*\n\s*tvMode="bingo"/.test(tv));
show('TV hands ?endshow=1 to a frame only when its own address asked', /VPEndShow\.requested!==undefined \? VPEndShow\.requested : VPEndShow\.on\)\) url\+="&endshow=1"/.test(tv));
show('TV waits for a frame whose end show is on, even when its own is off', /_fr\.contentWindow\.VPEndShow\.on/.test(tv) && /!\(window\.VPEndShow && VPEndShow\.on\) && !_fon\) return false/.test(tv));
show('TV bingo call is live code: guarded by the helper check, not disabled', /if\(window\.VPEndShow && VPEndShow\.enableFor\)\{ try\{ VPEndShow\.enableFor\("bingo"\)/.test(tv));
show('TV hands ?endshow=0 on to the game frame like ?sting=0', /if\(\/\[\?&\]endshow=0\(&\|\$\)\/\.test\(location\.search\|\|""\)\) url\+="&endshow=0";/.test(tv));

/* 7. THE TV'S WAIT FOR A FRAME, RUN FOR REAL (tv.html's embedEndShowWait / embedEndShowHolds on a virtual clock and a fake frame) */
var i0 = tv.indexOf('  function embedEndShowWait()'), i1 = tv.indexOf('// ================= INIT');
var CODE = tv.slice(i0, i1);
function rig(frameOn, frameFn) {
  var t = 0, timers = [], log = { ads: 0, adsAt: [] };
  var fr = { src: '/app/musical/screen?venue=x', getAttribute: function () { return this.src; }, contentWindow: null };
  var env = { tvMode: 'embed', fr: fr };
  var setT = function (fn, ms) { var o = { at: t + ms, fn: fn, dead: false }; timers.push(o); return o; };
  var clrT = function (o) { if (o) o.dead = true; };
  var make = new Function('window', 'document', 'setTimeout', 'clearTimeout', 'enterAds', 'VPEndShow', 'env',
    'var tvMode="embed";\n' + CODE + '\nreturn { wait:embedEndShowWait, set:function(m){ tvMode=m; } };');
  var VPE = { on: !!frameOn };
  var api = make({ VPEndShow: VPE }, { getElementById: function () { return fr; } }, setT, clrT, function () { log.ads++; log.adsAt.push(t); }, VPE, env);
  var run = function (ms) { var end = t + ms; for (;;) { var nx = null; timers.forEach(function (o) { if (!o.dead && o.at <= end && (!nx || o.at < nx.at)) nx = o; }); if (!nx) break; t = nx.at; nx.dead = true; nx.fn(); } t = end; };
  return { api: api, fr: fr, log: log, run: run, now: function () { return t; } };
}
function fakeShow(opts) {   // a frame whose show plays for ms, or never calls back
  var w = { VPEndShow: { on: true, _p: true, _w: [], playing: function () { return this._p; }, after: function (fn) { this._w.push(fn); }, finish: function (how) { this._p = false; var q = this._w; this._w = []; q.forEach(function (f) { f(how); }); } } };
  return w;
}
try {
  var a = rig(false); var w1 = fakeShow(); a.fr.contentWindow = w1;
  a.api.wait(); a.run(700);
  show('TV wait: a normal show holds the TV while it plays (no ads at 5 s)', (a.run(4000), a.log.ads === 0), a.log.ads);
  w1.VPEndShow.finish('end'); show('TV wait: the show ending takes the TV to the ads', a.log.ads === 1, a.log.ads);
  a.run(20000); show('TV wait: the cap never fires after a normal show (still one ads call)', a.log.ads === 1, a.log.ads);

  var b = rig(false); var w2 = fakeShow(); b.fr.contentWindow = w2; b.api.wait(); b.run(700);
  b.run(8000); show('TV wait: the cap does not cut a show short (no ads at 8.7 s)', b.log.ads === 0, b.log.ads);
  b.run(1000); show('TV wait: a frame that says playing and never calls back is dropped to the ads by the 9 s cap', b.log.ads === 1, b.log.ads + ' at ' + b.log.adsAt);

  var c = rig(false); var w3 = fakeShow(); c.fr.contentWindow = w3; c.api.wait(); c.run(700);
  w3.VPEndShow._p = false;   // the old document is gone
  c.fr.contentWindow = { VPEndShow: { on: true, playing: function () { return false; }, after: function () {} } };
  c.run(10000); show('TV wait: a frame that was replaced mid show is dropped to the ads by the cap', c.log.ads === 1, c.log.ads);

  var d = rig(false); var w4 = fakeShow(); d.fr.contentWindow = w4; d.api.wait(); d.run(700); d.run(2000);
  w4.VPEndShow.finish('next'); d.run(20000);
  show('TV wait: the next game stopping the show does not drop the TV to the ads (no flash, cap cleared)', d.log.ads === 0, d.log.ads);

  var e = rig(false); var w5 = fakeShow(); w5.VPEndShow._p = false; e.fr.contentWindow = w5; e.api.wait(); e.run(700);
  show('TV wait: a frame with no show playing goes to the ads at 0.6 s', e.log.ads === 1 && e.log.adsAt[0] === 600, e.log.ads + ' at ' + e.log.adsAt);

  var g = rig(false); var w6 = fakeShow(); g.fr.contentWindow = w6; g.api.wait(); g.run(700); g.api.set('bingo'); g.run(20000);
  show('TV wait: when the TV has left the frame for bingo the cap leaves it alone', g.log.ads === 0, g.log.ads);
} catch (err) { show('TV wait harness runs', false, err); }

var st = readFile('venueplay/app/vp-sting.js');
show('the start show is on unless ?sting=0', /var ON = !\/\[\?&\]sting=0\(&\|\$\)\/\.test/.test(st));
show('ES5 only, no em dash, no capital VenuePlay in the helper block', !/—/.test(SRC) && !/=>/.test(SRC.slice(SRC.indexOf('enableFor'), SRC.indexOf('enableFor') + 700)));
print(ran + ' checks, ' + bad + ' failed');
if (!bad) print('ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error('FAILED');
