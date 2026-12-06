/* WIN SOUNDS A/B/C (job 332, 26 Nov 2026). RUNS /app/vp-celebrate.js for real with a pretend audio context, and reads the pages:

     1. no variant (what every venue has): the default fanfare plays, same note count on the PA and the phone; the winner sound is unchanged
     2. variants a, b and c each play their own REAL RECORDING (30 Nov 2026: /app/sounds/win-a/b/c-*.mp3, in the repo, MP3,
        small), never a code-made note, on the PA and (at 0.6 of the level) on the phone
     3. an unknown or odd variant ("zzz", "constructor", "__proto__", a number) plays the default, never silence, never a throw
     4. a broken audio context never throws; a demo page stays silent even for a variant
     5. NO page passes a variant today, so the sound a venue hears tonight is unchanged; no sound file is fetched unless a
        variant is asked for (nothing new to download)

   Run: jsc tools/test-win-sounds-26nov.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
var SRC = readFile('venueplay/app/vp-celebrate.js');
function load(demo) {
  var calls = [], audio = [];
  function Au() { this.src = ''; this.volume = 1; audio.push(this); } Au.prototype.play = function () { calls.push('file'); return { catch: function () {} }; };
  function AC() {
    this.currentTime = 10; this.state = 'running'; this.destination = {};
    function node(t) { return { gain: { value: 0, setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} }, frequency: { value: 0 }, type: '', connect: function () {}, start: function () { calls.push(t); }, stop: function () {} }; }
    this.createGain = function () { return node('g'); };
    this.createOscillator = function () { return node('o'); };
    this.createDynamicsCompressor = function () { return node('c'); };
  }
  var win = { AudioContext: AC, Audio: Au, document: { documentElement: { getAttribute: function (n) { return demo && n === 'data-vp-demo' ? '1' : null; } } } };
  (new Function('window', SRC + ';return window.VPCelebrate'))(win);
  return { V: win.VPCelebrate, calls: calls, AC: AC, audio: audio };
}
function notes(opts, demo) { var L = load(demo); opts.ctx = new L.AC(); L.V.fanfare(opts); return L.calls.filter(function (x) { return x === 'o'; }).length; }
var defPa = notes({ profile: 'pa' }), defPh = notes({ profile: 'phone' }), defNone = notes({});
show('default PA fanfare plays', defPa > 0, defPa);
show('default phone fanfare plays', defPh > 0, defPh);
show('default with no options is the phone fanfare', defNone === defPh, defNone);
var want = { a: '/app/sounds/win-a-victory-fanfare.mp3', b: '/app/sounds/win-b-brass-fanfare-timpani.mp3', c: '/app/sounds/win-c-brass-fanfare.mp3' };
['a', 'b', 'c'].forEach(function (v) {
  var vol = {};
  ['pa', 'phone'].forEach(function (p) {
    var L = load(), o = { profile: p, variant: v, ctx: new L.AC() }; L.V.fanfare(o);
    var osc = L.calls.filter(function (x) { return x === 'o'; }).length, files = L.audio.filter(function (a) { return a.src === want[v]; });
    vol[p] = files.length ? files[0].volume : -1;
    show('variant ' + v + ' plays its real recording on ' + p + ' (' + want[v] + '), no code-made note', files.length === 1 && L.calls.join() === 'file' && osc === 0, L.calls.join() + ' ' + L.audio.map(function (a) { return a.src; }));
  });
  show('variant ' + v + ': the phone plays it at 0.6 of the PA level', vol.pa > 0 && Math.abs(vol.phone - vol.pa * 0.6) < 1e-9, JSON.stringify(vol));
  var f = null; try { f = readFile('venueplay' + want[v], 'binary'); } catch (e) {}
  show('variant ' + v + ': the file is in the repo, an MP3, under 200 KB', !!f && f.length > 1000 && f.length < 200000 && f[0] === 0xFF && (f[1] & 0xE0) === 0xE0, f ? f.length : 'missing');
});
['zzz', 'constructor', '__proto__', 'toString', 7, null, undefined, '', 'A'].forEach(function (v) {
  var n; try { n = notes({ profile: 'pa', variant: v }); } catch (e) { n = 'threw'; }
  show('odd variant ' + JSON.stringify(v) + ' plays the default', n === defPa, n);
});
var broke = true; try { var NA = load(); NA.V.fanfare({ ctx: { currentTime: 0, state: 'running' }, variant: 'a' }); (new Function('window', SRC + ';return window.VPCelebrate'))({ document: { documentElement: { getAttribute: function () { return null; } } } }).fanfare({ variant: 'b', profile: 'pa' }); load().V.fanfare({ ctx: { currentTime: 0, state: 'running' } }); } catch (e) { broke = false; }
show('a broken audio context, or a browser with no Audio, never throws', broke);
show('a demo page is silent for the default', notes({ profile: 'pa' }, true) === 0);
show('a demo page is silent for a variant (no recording either)', (function () { var L = load(true); L.V.fanfare({ profile: 'pa', variant: 'b', ctx: new L.AC() }); return L.calls.length === 0 && L.audio.length === 0; })());
['venueplay/play.html', 'venueplay/tv.html', 'venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html', 'venueplay/app/musical/screen.html', 'venueplay/app/members/screen.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/raffle/screen.html'].forEach(function (f) {
  var h = readFile(f);
  show(f + ' calls the fanfare and passes no variant', h.indexOf('VPCelebrate.fanfare({') > 0 && !/fanfare\([^)]*variant/.test(h));
});
var VSEC = SRC.slice(SRC.indexOf('var VARIANTS'), SRC.indexOf('/* ---- CONFETTI'));
show('the new variant code is found', VSEC.length > 500 && VSEC.indexOf('function variant') > 0, VSEC.length);
show('the variant code makes no sound of its own: no oscillator, only the recording', (function () { var f = VSEC.slice(VSEC.indexOf('function variant')); return !/createOscillator|frequency/.test(f) && /new root\.Audio\(\)/.test(f) && !/createOscillator/.test(VSEC.slice(0, VSEC.indexOf('function fanfare'))); })());
show('the default and odd variants fetch nothing (no recording asked for)', (function () { var n = 0; [{ profile: 'pa' }, { profile: 'phone' }, { profile: 'pa', variant: 'zzz' }].forEach(function (o) { var L = load(); o.ctx = new L.AC(); L.V.fanfare(o); n += L.audio.length; }); return n === 0; })());
if (bad) { print(ran + ' checks, ' + bad + ' failed'); throw new Error('win sounds test failed: ' + bad + ' of ' + ran); }
print('ALL ' + ran + ' CHECKS PASSED');
