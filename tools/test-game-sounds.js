/* GAME SOUNDS, PER GAME (Dean, 12 Nov 2026, INBOX 316 and 317; built 13 Nov 2026), RUN AND NOT WORD-SEARCHED.

   venueplay/app/vp-celebrate.js runs here in a small fake page with a fake Audio, and the game Worker's own key list
   (GAME_PREFS_KEYS, lifted out of venueplay-game.js and run) cleans what a console saves:

     1. THE SLOTS: timesup, podium and answerup hold Dean's Mixkit files, every file is on disk and small; the two paid
        picks (rafflesuspense, crowdcheer) are named EMPTY slots and play nothing
     2. THE SWITCH: nothing plays until the game's "Game sounds" is told ON; OFF again silences it; one game's switch
        never turns another game on; a non-boolean never turns it on (absent means OFF, so no existing venue changes)
     3. THE OLD RULES STILL HOLD: a phone needs a tap and the mute button; a TV (wall) needs neither; a demo page is silent
     4. THE SETTING: trivia, musical bingo and bingo each keep a boolean "sounds" through the Worker; junk is dropped;
        the shared settings panel lists "Game sounds" for those three, default Off, with a "?" line
     5. TODAY'S VENUES: no default anywhere says ON

   Run from the repo root:  jsc tools/test-game-sounds.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)) : '')); } }
function section(t) { print(''); print(t); }

var CEL = readFile('venueplay/app/vp-celebrate.js');
function page(demo, tapped) {
  var played = [], listeners = {};
  var doc = { documentElement: { getAttribute: function (k) { return (k === 'data-vp-demo' && demo) ? '1' : null; } }, body: {},
              addEventListener: function (ev, fn) { listeners[ev] = fn; }, removeEventListener: function () {} };
  function Audio() { var self = this; this.src = ''; this.volume = 1; this.play = function () { if (self.src.indexOf('data:') !== 0) played.push({ src: self.src, volume: self.volume }); return { catch: function () {} }; }; }
  var store = {};
  var root = { document: doc, Audio: Audio, localStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } }, navigator: {} };
  (new Function('window', CEL + ';'))(root);
  if (tapped && listeners.pointerdown) listeners.pointerdown({});
  return { C: root.VPCelebrate, played: played, store: store };
}

section('1. THE SLOTS');
var P0 = page(false, false), S = P0.C.SOUNDS;
['timesup', 'podium', 'answerup'].forEach(function (k) {
  var f = S[k].replace(/^\//, '');
  var ok = true, size = 0; try { var d = readFile('venueplay/' + f, 'binary'); size = d.length; } catch (e) { ok = false; }
  check(k + ' is filled with a file on disk, under 250 KB (' + S[k] + ')', S[k].indexOf('/app/sounds/') === 0 && ok && size > 1000 && size < 250000, [S[k], size]);
});
check('rafflesuspense and crowdcheer are named, empty slots for the paid picks', S.hasOwnProperty('rafflesuspense') && S.rafflesuspense === '' && S.hasOwnProperty('crowdcheer') && S.crowdcheer === '');
var P1 = page(false, true); P1.C.setGameSounds('trivia', true); P1.C.setGameSounds('raffle', true); P1.C.setGameSounds('bingo', true);
check('an empty slot plays nothing even with its game ON', P1.C.sound('rafflesuspense') === false && P1.C.sound('crowdcheer') === false && P1.played.length === 0, P1.played);
check('an unknown slot plays nothing', P1.C.sound('nope') === false);

section('2. THE PER-GAME SWITCH');
var P2 = page(false, true);
check('nothing plays before anything says ON (a venue that never touched it)', P2.C.sound('timesup') === false && P2.C.sound('podium') === false && P2.played.length === 0, P2.played);
P2.C.setGameSounds('trivia', true);
check('trivia ON: time\'s up plays its file', P2.C.sound('timesup') === true && P2.played.length === 1 && P2.played[0].src === '/app/sounds/times-up.mp3', P2.played);
check('and the podium and the answer chime', P2.C.sound('podium') === true && P2.C.sound('answerup', { wall: true }) === true && P2.played[1].src === '/app/sounds/podium.mp3' && P2.played[2].src === '/app/sounds/answer-up.mp3', P2.played);
check('each plays at a moderate volume, never full scale', P2.played.every(function (p) { return p.volume > 0 && p.volume < 1; }), P2.played);
P2.C.setGameSounds('trivia', false);
var n2 = P2.played.length;
check('trivia OFF again: silent', P2.C.sound('timesup') === false && P2.C.sound('podium') === false && P2.played.length === n2);
P2.C.setGameSounds('trivia', 'yes'); P2.C.setGameSounds('trivia', 1);
check('anything that is not true turns it OFF, never on', P2.C.gameSounds('trivia') === false && P2.C.sound('timesup') === false);
P2.C.setGameSounds('bingo', true); P2.C.setGameSounds('musical', true);
check('another game ON never turns trivia on', P2.C.gameSounds('trivia') === false && P2.C.sound('timesup') === false);

section('3. THE OLD RULES STILL HOLD');
var P3 = page(false, false); P3.C.setGameSounds('trivia', true);
check('a phone that has not been tapped stays silent', P3.C.sound('timesup') === false);
check('a TV (wall) needs no tap', P3.C.sound('answerup', { wall: true }) === true);
var P4 = page(false, true); P4.C.setGameSounds('trivia', true); P4.C.setMuted(true);
check('a muted phone stays silent', P4.C.sound('timesup') === false && P4.C.sound('podium') === false);
var P5 = page(true, true); P5.C.setGameSounds('trivia', true);
check('a demo page is never heard', P5.C.sound('timesup') === false && P5.C.sound('answerup', { wall: true }) === false && P5.played.length === 0);

section('4. THE SETTING, THROUGH THE WORKER AND THE PANEL');
var GAMEW = readFile('venueplay-backend/worker/venueplay-game.js');
var lift = GAMEW.slice(GAMEW.indexOf('const GAME_PREFS_MAX_CHARS'), GAMEW.indexOf('async function handleGamePrefs'));
var WK = (new Function(lift + '; return { KEYS: GAME_PREFS_KEYS, clean: cleanGamePrefs };'))();
['trivia', 'musical', 'bingo'].forEach(function (g) {
  var on = WK.clean(g, { sounds: true }), off = WK.clean(g, { sounds: false }), junk = WK.clean(g, { sounds: 'yes' }), junk2 = WK.clean(g, { sounds: 1 });
  check(g + ': the Worker keeps sounds true and false', on.sounds === true && off.sounds === false, [on, off]);
  check(g + ': and drops anything that is not a boolean', !('sounds' in junk) && !('sounds' in junk2), [junk, junk2]);
});
['raffle', 'members'].forEach(function (g) { check(g + ' keeps no sounds key yet (no slot is wired to it)', !(WK.KEYS[g] && WK.KEYS[g].sounds)); });
var HELP = readFile('venueplay/app/vp-setup-help.js');
var H = (new Function('window', 'var root = window; ' + HELP + '; return window.VPSetupHelp || root.VPSetupHelp;'))({});
if (!H) { H = null; }
check('the shared settings panel loads', !!H && !!H.GAMES, typeof H);
if (H && H.GAMES) {
  ['trivia', 'musical', 'bingo'].forEach(function (g) {
    var game = H.GAMES.filter(function (x) { return x.key === g; })[0], st = game && game.settings.filter(function (s) { return s.key === 'sounds'; })[0];
    check(g + ' lists "Game sounds", an On/Off switch, default Off, with a help line', !!st && st.label === 'Game sounds' && st.kind === 'seg' && st.def === false && !!st.help, st);
  });
  check('today\'s defaults say nothing is ON (no sounds key is true)', ['trivia', 'musical', 'bingo', 'raffles', 'members'].every(function (g) { return H.defaults(g).sounds !== true; }));
  check('the defaults pass the Worker\'s own cleaning to OFF for every game that lists it', ['trivia', 'musical', 'bingo'].every(function (g) { return H.defaults(g).sounds === false && WK.clean(g, H.defaults(g)).sounds === false; }));
}

section('5. WIRED INTO THE PAGES');
var TRI = readFile('venueplay/app/trivia/host.html'), TV = readFile('venueplay/app/trivia/screen.html'), PH = readFile('venueplay/app/trivia/play.html');
check('the trivia console has the Game sounds switch and saves and applies it', /id="cfgSounds"/.test(TRI) && /p\.sounds\s*=\s*G\.sounds\s*===\s*true/.test(TRI) && /typeof p\.sounds\s*===\s*"boolean"/.test(TRI));
check('every question, start, lobby and podium the console sends carries the switch', (TRI.match(/sounds:G\.sounds===true/g) || []).length === 9);
check('the TV and the phone take the switch from the host\'s messages', /setGameSounds\("trivia", m\.sounds\)/.test(TV) && /setGameSounds\("trivia", m\.sounds\)/.test(PH));

section('6. NO WARM-UP WHERE NOTHING SOUNDS (Dean, 8 Dec 2026: "It also cuts my music out when I go to login")');
/* On an iPhone or iPad ANY audio played (even vp-celebrate's silent clip at volume 0) or any AudioContext made takes the audio
   session and stops Spotify or Apple Music. RUN here: the module's own first-press warm-up in a fake page that records every
   play, the silent one included, and every listener removed; then index.html's own gate and unlockAudio in a fake DOM. */
function pageW(gate) {
  var plays = [], listeners = {}, removed = [];
  var doc = { documentElement: { getAttribute: function () { return null; } }, body: {},
              addEventListener: function (ev, fn) { listeners[ev] = fn; }, removeEventListener: function (ev) { removed.push(ev); } };
  function Audio() { var self = this; this.src = ''; this.volume = 1; this.play = function () { plays.push(self.src); return { catch: function () {} }; }; }
  var root = { document: doc, Audio: Audio, localStorage: { getItem: function () { return null; }, setItem: function () {} }, navigator: {} };
  if (gate !== undefined) root.VP_AUDIO_WARM_OK = gate;
  (new Function('window', CEL + ';'))(root);
  return { C: root.VPCelebrate, plays: plays, listeners: listeners, removed: removed, root: root };
}
var W0 = pageW();
W0.listeners.pointerdown({});
check('a page that never sets VP_AUDIO_WARM_OK (a TV, a Fire Stick, a phone in a game) warms on its first press, as before', W0.plays.length === 1 && /^data:audio\/wav/.test(W0.plays[0]) && W0.removed.indexOf('pointerdown') >= 0 && W0.removed.indexOf('keydown') >= 0, [W0.plays, W0.removed]);
var W0k = pageW(); W0k.listeners.keydown({});
check('and a TV remote\'s key press warms it too (kiosk browsers need a gesture)', W0k.plays.length === 1 && /^data:audio\/wav/.test(W0k.plays[0]), W0k.plays);
var showing = false, W1 = pageW(function () { return showing; });
W1.C.setGameSounds('trivia', true);
W1.listeners.pointerdown({}); W1.listeners.keydown({});
check('while the page says no game screen is showing (the sign-in), a press plays NOTHING, not even the silent clip', W1.plays.length === 0, W1.plays);
check('the listeners stay on for a later press', W1.removed.length === 0, W1.removed);
check('and that press does not count as the tap a phone sound needs', W1.C.sound('timesup') === false && W1.plays.length === 0, W1.plays);
showing = true; W1.listeners.pointerdown({});
check('the first press once the game screen shows still unlocks: the silent clip plays once and the listeners go', W1.plays.length === 1 && /^data:audio\/wav/.test(W1.plays[0]) && W1.removed.indexOf('pointerdown') >= 0, [W1.plays, W1.removed]);
var W2 = pageW(function () { throw new Error('page broke'); }); W2.listeners.pointerdown({});
var W3 = pageW(function () { return 'yes'; }); W3.listeners.pointerdown({});
check('a gate that throws, or answers anything but true, warms nothing', W2.plays.length === 0 && W3.plays.length === 0, [W2.plays, W3.plays]);

var IDX = readFile('venueplay/app/index.html');
var gateSrc = (/window\.VP_AUDIO_WARM_OK=function\(\)\{[^\n]*\};/.exec(IDX) || [''])[0];
var unlockSrc = (/function unlockAudio\(\)\{[^\n]*\}\n/.exec(IDX) || [''])[0];
check('index.html sets the gate and its own unlockAudio reads it first', gateSrc !== '' && /^function unlockAudio\(\)\{ if\(!window\.VP_AUDIO_WARM_OK\(\)\) return;/.test(unlockSrc), [gateSrc, unlockSrc.slice(0, 120)]);
function idxPage(visible) {
  var made = 0, els = {};
  ['vConsole', 'bingoView', 'vSignIn', 'vAdmin', 'gameSelect'].forEach(function (id) { els[id] = { classList: { contains: function (c) { return c === 'hidden' && visible.indexOf(id) < 0; } } }; });
  var win = { AudioContext: function () { made++; this.state = 'running'; this.resume = function () {}; } };
  var api = (new Function('window', '$', 'var _ac = null;\n' + gateSrc + '\n' + unlockSrc + '\nreturn { unlock: unlockAudio, gate: window.VP_AUDIO_WARM_OK };'))(win, function (id) { return els[id] || null; });
  return { api: api, made: function () { return made; } };
}
var ISI = idxPage(['vSignIn']); ISI.api.unlock();
check('/app on the SIGN-IN: a tap makes no AudioContext and the gate says no', ISI.made() === 0 && ISI.api.gate() === false);
var IAD = idxPage(['vAdmin']); IAD.api.unlock();
check('/app on the HQ landing (signed in as admin): no AudioContext', IAD.made() === 0 && IAD.api.gate() === false);
var IGS = idxPage(['vConsole', 'gameSelect']); IGS.api.unlock();
check('/app on the games menu (console, no game open): no AudioContext', IGS.made() === 0 && IGS.api.gate() === false);
var IBG = idxPage(['vConsole', 'bingoView']); IBG.api.unlock();
check('/app with the bingo console showing: the tap makes the AudioContext (the claim chime and fanfare still work)', IBG.made() === 1 && IBG.api.gate() === true);
var HQ = readFile('venueplay/app/hq.html');
check('HQ loads no sound player and makes no audio at all', !/vp-celebrate\.js/.test(HQ) && !/AudioContext|new Audio\(/.test(HQ));
var TVP = ['venueplay/tv.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html', 'venueplay/app/raffle/screen.html', 'venueplay/app/members/screen.html'];
check('no TV screen sets the gate, so the TV and Fire Stick warm-up is unchanged', TVP.every(function (f) { return !/VP_AUDIO_WARM_OK/.test(readFile(f)); }));
check('navigator.audioSession is left alone (ambient would silence a host\'s chimes on a muted iPad)', !/audioSession/.test(CEL) && !/audioSession/.test(IDX));

print(''); print(bad ? ('FAIL ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error('failed');
