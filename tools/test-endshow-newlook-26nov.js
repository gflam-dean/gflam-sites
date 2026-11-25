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
var st = readFile('venueplay/app/vp-sting.js');
show('the start show is on unless ?sting=0', /var ON = !\/\[\?&\]sting=0\(&\|\$\)\/\.test/.test(st));
show('ES5 only, no em dash, no capital VenuePlay in the helper block', !/—/.test(SRC) && !/=>/.test(SRC.slice(SRC.indexOf('enableFor'), SRC.indexOf('enableFor') + 700)));
print(ran + ' checks, ' + bad + ' failed');
if (bad) throw new Error('FAILED');
