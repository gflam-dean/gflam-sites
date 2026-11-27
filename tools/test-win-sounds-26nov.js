/* WIN SOUNDS A/B/C (job 332, 26 Nov 2026). RUNS /app/vp-celebrate.js for real with a pretend audio context, and reads the pages:

     1. no variant (what every venue has): the default fanfare plays, same note count on the PA and the phone; the winner sound is unchanged
     2. variants a, b and c each play their one note set (8, 5, 5 notes) on the PA and on the phone
     3. an unknown or odd variant ("zzz", "constructor", "__proto__", a number) plays the default, never silence, never a throw
     4. a broken audio context never throws; a demo page stays silent even for a variant
     5. NO page passes a variant today, so the sound a venue hears tonight is unchanged; no sound file is fetched (nothing new to download)

   Run: jsc tools/test-win-sounds-26nov.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
var SRC = readFile('venueplay/app/vp-celebrate.js');
function load(demo) {
  var calls = [];
  function AC() {
    this.currentTime = 10; this.state = 'running'; this.destination = {};
    function node(t) { return { gain: { value: 0, setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} }, frequency: { value: 0 }, type: '', connect: function () {}, start: function () { calls.push(t); }, stop: function () {} }; }
    this.createGain = function () { return node('g'); };
    this.createOscillator = function () { return node('o'); };
    this.createDynamicsCompressor = function () { return node('c'); };
  }
  var win = { AudioContext: AC, document: { documentElement: { getAttribute: function (n) { return demo && n === 'data-vp-demo' ? '1' : null; } } } };
  (new Function('window', SRC + ';return window.VPCelebrate'))(win);
  return { V: win.VPCelebrate, calls: calls, AC: AC };
}
function notes(opts, demo) { var L = load(demo); opts.ctx = new L.AC(); L.V.fanfare(opts); return L.calls.filter(function (x) { return x === 'o'; }).length; }
var defPa = notes({ profile: 'pa' }), defPh = notes({ profile: 'phone' }), defNone = notes({});
show('default PA fanfare plays', defPa > 0, defPa);
show('default phone fanfare plays', defPh > 0, defPh);
show('default with no options is the phone fanfare', defNone === defPh, defNone);
var want = { a: 8, b: 5, c: 5 };
['a', 'b', 'c'].forEach(function (v) {
  ['pa', 'phone'].forEach(function (p) {
    var n = notes({ profile: p, variant: v });
    show('variant ' + v + ' plays on ' + p + ' (' + want[v] + ' notes)', n === want[v], n);
  });
});
['zzz', 'constructor', '__proto__', 'toString', 7, null, undefined, '', 'A'].forEach(function (v) {
  var n; try { n = notes({ profile: 'pa', variant: v }); } catch (e) { n = 'threw'; }
  show('odd variant ' + JSON.stringify(v) + ' plays the default', n === defPa, n);
});
var broke = true; try { load().V.fanfare({ ctx: { currentTime: 0, state: 'running' }, variant: 'a' }); load().V.fanfare({ ctx: { currentTime: 0, state: 'running' } }); } catch (e) { broke = false; }
show('a broken audio context never throws', broke);
show('a demo page is silent for the default', notes({ profile: 'pa' }, true) === 0);
show('a demo page is silent for a variant', notes({ profile: 'pa', variant: 'b' }, true) === 0);
['venueplay/play.html', 'venueplay/tv.html', 'venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html', 'venueplay/app/musical/screen.html', 'venueplay/app/members/screen.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/raffle/screen.html'].forEach(function (f) {
  var h = readFile(f);
  show(f + ' calls the fanfare and passes no variant', h.indexOf('VPCelebrate.fanfare({') > 0 && !/fanfare\([^)]*variant/.test(h));
});
var VSEC = SRC.slice(SRC.indexOf('var VARIANTS'), SRC.indexOf('/* ---- CONFETTI'));
show('the new variant code is found', VSEC.length > 500 && VSEC.indexOf('function variant') > 0, VSEC.length);
show('the new variant code fetches nothing (no Audio, fetch, XHR, src, decode)', !/Audio|fetch\(|XMLHttpRequest|\.src|decodeAudioData/.test(VSEC));
if (bad) { print(ran + ' checks, ' + bad + ' failed'); throw new Error('win sounds test failed: ' + bad + ' of ' + ran); }
print('ALL ' + ran + ' CHECKS PASSED');
