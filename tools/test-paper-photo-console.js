/* PAPER SHEETS MARKED BY PHOTO, THE BAR COMPUTER'S WORDS AND RULES, RUN under jsc (INBOX 276 F, 371; 13 Nov 2026).

   Runs the REAL /app/vp-paperphoto.js and /app/vp-papersheet.js (no DOM: their pure halves):
     - what to print for a night (one sheet up to 4 rounds of 10, two sheets for 5 to 8, C/D for rounds of 11 to 20), and the
       plain refusal when paper cannot take the night
     - the wait panel: sheets in n of m, Reveal answers locked until every sheet is in or a team is marked as left
     - Dean's speed bonus pop-up words, exactly (228.2)
   And reads the console, TV and settings pages for the wiring a static look can honestly see: the TV's PENS DOWN layer and its
   words, the console sends paper:true only with a paper team in and never the typed-score panel in photo mode, the switch is OFF
   unless the venue turns it on.

   Run: jsc tools/test-paper-photo-console.js   (from the repo root) */
var window = this;
load('venueplay/app/vp-papersheet.js');
load('venueplay/app/vp-paperphoto.js');
var P = VPPaperPhoto, ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra && !c ? '   -> ' + extra : '')); if (!c) bad++; }
function fnBody(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  var j = src.indexOf('\n  function ', i + 10);
  return src.slice(i, j < 0 ? i + 4000 : j);
}

print('\nwhat to print for a night');
var p = P.plan(4, 10);
show('4 rounds of 10: one sheet (A), rounds 1 to 4 on it', p.layouts && p.layouts.join() === 'A' && p.perTeam === 1 && p.words === 'Each team gets one sheet with rounds 1 to 4 on it.', JSON.stringify(p));
p = P.plan(6, 10);
show('6 rounds of 10: two sheets, the second at the break', p.layouts && p.layouts.join() === 'A,B' && /two sheets: rounds 1 to 4, then rounds 5 to 8 at the break/.test(p.words), JSON.stringify(p));
p = P.plan(2, 20);
show('2 rounds of 20: one sheet (C)', p.layouts && p.layouts.join() === 'C', JSON.stringify(p));
p = P.plan(3, 15);
show('3 rounds of 15: two sheets (C, D)', p.layouts && p.layouts.join() === 'C,D', JSON.stringify(p));
p = P.plan(9, 10);
show('9 rounds of 10: refused in plain words', !p.layouts && /up to 8 rounds of 10 questions, or 4 rounds of 20/.test(p.error), JSON.stringify(p));
p = P.plan(2, 25);
show('25 questions a round: refused, says the 20 limit', !p.layouts && /up to 20 questions a round/.test(p.error), JSON.stringify(p));
show('no rounds set: asks for them first', /Set the rounds/.test(P.plan(0, 10).error || ''));

print('\nthe wait: Reveal answers locked until every sheet is in');
var m = P.waitModel({ teams: [{ key: '3', name: "Nan's Army", no: 3, in: true }, { key: '7', name: 'The Quizzly Bears', no: 7, in: false }, { key: '8', name: 'Bowls Ladies', no: 8, in: false, dropped: false }] });
show('1 of 3 in, Reveal locked', m['in'] === 1 && m.of === 3 && m.canReveal === false && m.missing.length === 2);
show('each team says Photo in or Waiting', m.rows[0].state === 'in' && m.rows[1].state === 'waiting');
m = P.waitModel({ teams: [{ key: '3', name: 'A', no: 3, in: true }, { key: '7', name: 'B', no: 7, in: true }, { key: '8', name: 'C', no: 8, in: false, dropped: true }] });
show('a team that left counts as in: Reveal unlocks', m['in'] === 3 && m.canReveal === true && m.rows[2].state === 'left');
show('no paper teams at all: nothing to reveal from here', P.waitModel({ teams: [] }).canReveal === false);
show('a team with no name shows its sheet number', P.waitModel({ teams: [{ key: '4', no: 4 }] }).rows[0].name === 'Sheet 04');

print("\nDean's speed bonus pop-up (228.2)");
show('exactly his words for one team', P.speedWords(1) === "Just so you know, there's 1 paper team in the room. Speed bonus is off tonight so it's fair for everyone.", P.speedWords(1));
show('and for two', P.speedWords(2) === "Just so you know, there's 2 paper teams in the room. Speed bonus is off tonight so it's fair for everyone.");

print('\nthe wiring');
var host = readFile('venueplay/app/trivia/host.html'), tv = readFile('venueplay/app/trivia/screen.html'), set = readFile('venueplay/app/settings.html');
var ptr = fnBody(host, 'paperThisRound');
show('photo mode: a round is on paper only with a paper team in', /G\.paperPhoto\) return !!\(window\.VPPaperPhoto && VPPaperPhoto\.teamCount\(\)>0\)/.test(ptr));
var rps = fnBody(host, 'renderPaperSetup');
show('photo mode: the typed-score setup panel is hidden and the photo panel shown', /\$\("paperField"\)\.style\.display = G\.paperPhoto \? "none" : ""/.test(rps) && /if\(G\.paperPhoto\) return;/.test(rps));
var rpr = fnBody(host, 'renderPaperRun');
show('photo mode: the end of a round is Pens down, not "ask for the paper sheets"', /roundEnds\(qn\) && G\.paperPhoto/.test(rpr) && /ptPensDown/.test(rpr));
show('photo mode: the wait panel is drawn while waiting', /G\.status==="ptwait" && window\.VPPaperPhoto/.test(rpr) && /VPPaperPhoto\.renderWait\(body\)/.test(rpr));
show('the answers go up only from the Worker\'s yes (close), never from a tap alone', /O\.post\("\/host\/paper\/round", \{ game_id: O\.gameId\(\), round: round, action: "close" \}\)\.then\(function \(r\) \{\s*stopWait\(\);\s*O\.revealed\(r\);/.test(readFile('venueplay/app/vp-paperphoto.js')));
var srt = fnBody(host, 'startRound');
show('a night paper sheets cannot hold is refused before it starts', /var _pl=VPPaperPhoto\.plan\(Math\.max\(1, G\.nightRounds\|\|4\), ptRoundSize\(\)\);\s*if\(_pl\.error\)\{ hostError\(_pl\.error\); return; \}/.test(srt));
var apt = fnBody(host, 'applyTriviaPrefs');
show('the switch is read as on only when the venue saved true', /var _pp = p\.paper_photo===true;/.test(apt));
show('the speed bonus goes off for the night only after the pop-up says OK', /speed_bonus:\(\(G\.paperPhoto && G\.ptSpeedOff && paperThisRound\(\)\) \? false : G\.speedBonus\)/.test(host));
show('the TV knows paperwait and draws PENS DOWN', /else if\(m\.t==="paperwait"\)\{[\s\S]{0,80}renderPens\(m\);/.test(tv) && /<div class="pnbig">Pens down<\/div>/.test(tv));
var rpn = fnBody(tv, 'renderPens');
show('the TV says leave your sheet face up for the host, by name when there is one', /"Paper teams: leave your sheet face up for "\+\(host \|\| "the host"\)\+"\."/.test(rpn));
show('the TV counts Sheets photographed n of m and fills the bar', /\$\("tvPensCount"\)\.textContent = Math\.min\(n, of\)\+" of "\+of;/.test(rpn) && /tvPensFill/.test(rpn));
show('the TV wall takes paperwait as a host message (not ads)', /roundanswers:1,paperwait:1,/.test(tv));
show('settings: the switch starts OFF', /<div class="sw" data-tk="paper_photo" role="switch" tabindex="0" aria-checked="false"/.test(set) && /var paperPhoto=false[,;]/.test(set));
show('settings: only true turns it on', /paperPhoto=!!\(p && p\.paper_photo===true\)/.test(set));
var words = readFile('venueplay/app/vp-paperphoto.js') + rpn;
show('no em dash, no "VenuePlay", no "counts as a player" in the new words', !/—|VenuePlay|counts as a player/.test(words));

print('\nthe marking phone, RUN (review 18 Nov, SHOULD 6 and 8)');
var markSrc = readFile('venueplay/app/trivia/mark.html');
// the phone's own photoFromFile and drawWait, lifted out of mark.html and run against a stand-in page
function runPhone(name, src, stubs) {
  var keys = Object.keys(stubs), f = new Function(keys.join(','), src + '\nreturn ' + name + ';');
  return f.apply(null, keys.map(function (k) { return stubs[k]; }));
}
var pfSrc = fnBody(markSrc, 'photoFromFile');
show('mark.html has photoFromFile (the picked file path)', pfSrc.length > 0);
var seenMsg = null, revoked = [], stopped = 0, readWith = null, lastImg = null;
function FakeImage() { lastImg = this; this.naturalWidth = 4000; this.naturalHeight = 3000; }
var phoneStubs = {
  M: {}, Image: FakeImage,
  URL: { createObjectURL: function () { return 'blob:sheet-1'; }, revokeObjectURL: function (u) { revoked.push(u); } },
  document: { createElement: function () { return { getContext: function () { return { drawImage: function () {}, getImageData: function (x, y, w, h) { return { width: w, height: h, data: [] }; } }; } }; } },
  stopCam: function () { stopped++; }, readImage: function (img) { readWith = img; },
  msg: function (h, p, btns) { seenMsg = { h: h, p: p, btns: btns.map(function (b) { return b[0]; }) }; },
  camera: function () {}, backToWait: function () {}
};
var photoFromFile = runPhone('photoFromFile', pfSrc, phoneStubs);
photoFromFile({ name: 'sheet.pdf' });
show('SHOULD 6: a file the browser cannot open as a picture has an onerror', lastImg && typeof lastImg.onerror === 'function');
if (lastImg && lastImg.onerror) lastImg.onerror();
show('SHOULD 6: it says "That file is not a photo. Take a photo of the sheet." with a way back', !!seenMsg && seenMsg.p === 'That file is not a photo. Take a photo of the sheet.' && seenMsg.btns.join() === 'Take a photo,Back', JSON.stringify(seenMsg));
show('SHOULD 6: and the file is let go (the object URL revoked)', revoked.join() === 'blob:sheet-1', JSON.stringify(revoked));
show('no em dash in the message', !/\u2014/.test(seenMsg ? seenMsg.h + seenMsg.p : '\u2014'));
seenMsg = null; revoked = [];
photoFromFile({ name: 'sheet.jpg' });
lastImg.onload();
show('control: a real photo is drawn at most 2400 px and read, the URL revoked, no message', readWith && readWith.w === 2400 && readWith.h === 1800 && revoked.join() === 'blob:sheet-1' && seenMsg === null, JSON.stringify(readWith && { w: readWith.w, h: readWith.h }));

var dwSrc = fnBody(markSrc, 'drawWait'); dwSrc = dwSrc.slice(0, dwSrc.indexOf('\n  }\n') + 4);   // the function alone, not the lines after it
var kaw = /var PT_KEEP_AWAY = "([^"]*)";/.exec(markSrc);
show('mark.html has drawWait and the keep-away line', dwSrc.length > 0 && !!kaw);
var els = {};
function $(id) { return els[id] || (els[id] = { textContent: '', innerHTML: '', disabled: false }); }
var drawWait = runPhone('drawWait', (kaw ? kaw[0] : '') + '\n' + dwSrc, { $: $, esc: function (x) { return String(x); }, pad: function (n) { return String(n); } });
drawWait({ state: 'photos', round: 1, rounds: 4, 'in': 0, of: 2, teams: [] });
show('SHOULD 8: while sheets are photographed the phone says to keep it away from the tables (it shows the answers first)', $('waitFoot').textContent === 'Keep this phone away from the tables: it shows the answers before the TV does.', $('waitFoot').textContent);
drawWait({ state: 'asking', round: 1, rounds: 4 });
show('and not while the round is still being asked', $('waitFoot').textContent === 'This page checks every few seconds.');

/* OPEN TO EVERY VENUE (Dean, 11 Dec 2026, Jobs row 387): the HQ-or-test-venue look of review G2 M1 is gone. The settings
   row is in the page as served for every venue, OFF until flipped; nothing in the page start hides it again. The game
   Worker's side (a real venue's switch-on saves) is pinned in tools/test-paper-trivia-photo.js. */
print('\nsettings: every venue sees the photo switch (Dean, 11 Dec 2026, row 387)');
show('the row is shown in the page as served, not hidden', /<div class="row" id="trPaperRow"><div class="t"><div class="n">Paper answer sheets, marked by photo<\/div>/.test(set));
show('the page start has no gate that hides it again (no gatePaperPhoto, no paperPhotoAllowed, no test-venue rule)', !/gatePaperPhoto|paperPhotoAllowed|PAPER_TEST_SLUG_RE/.test(set));
show('nothing else in the page toggles the row by id', (set.match(/trPaperRow/g) || []).length === 1);
show('the switch is still OFF as served and says so', /data-tk="paper_photo" role="switch" tabindex="0" aria-checked="false"/.test(set) && /Off unless you turn it on\.<\/div><\/div><div class="sw" data-tk="paper_photo"/.test(set));

/* Review games-sun6dec 30 Nov 2026, S1 and S3: on a photo night the console's double-round words use the host's own round
   size, as the Worker does, so one photo round of 20 reads "every question scores double", not "questions 11 to 20". */
print('\nthe console: double points on a one-round photo night (review games-sun6dec S1, S3)');
var HC = readFile('venueplay/app/trivia/host.html');
function liftH(name) { var m = new RegExp('\\n  function ' + name + '\\(').exec(HC); if (!m) return ''; var i = HC.indexOf('{', m.index), d = 0, j = i; for (; j < HC.length; j++) { if (HC[j] === '{') d++; else if (HC[j] === '}') { d--; if (!d) break; } } return HC.slice(m.index + 1, j + 1); }
var DC = { G: { paperPhoto: true, doublePoints: true, doubleMode: 'round', doubleRound: 0, doubleLast: 10 }, n: 20, rs: 20, paper: true, typedRs: 20 };
function dbl(name) {
  var src = liftH('dblRoundLen') + '\n' + liftH('dblRoundsTonight') + '\n' + liftH('dblRange') + '\n' + liftH('doubleWords') + '\nreturn ' + name + ';';
  /* Release 12 assembly (19 Dec 2026): trivia rounds x questions made the night gameQs() and asks roundsSet() / phoneRoundSize();
     stood in here as a venue with no saved rounds (the old path), so the night is still DC.n. */
  return new Function('G', 'effectiveCount', 'paperPrintedInfo', 'paperThisRound', 'ptRoundSize', 'gameQs', 'roundsSet', 'phoneRoundSize', src)(DC.G, function () { return DC.n; },
    function () { return { roundSize: DC.typedRs }; }, function () { return DC.paper; }, function () { return DC.rs; },
    function () { return DC.n; }, function () { return false; }, function () { return 10; });
}
show('host.html has dblRoundLen, dblRoundsTonight, dblRange and doubleWords', !!(liftH('dblRoundLen') && liftH('dblRoundsTonight') && liftH('dblRange') && liftH('doubleWords')));
show('one photo round of 20: a round is 20 questions', dbl('dblRoundLen')() === 20, String(dbl('dblRoundLen')()));
show('and the words say every question scores double', dbl('doubleWords')() === 'This game is one round of 20 questions, so every question scores double, speed bonus included.', dbl('doubleWords')());
DC.n = 20; DC.rs = 10;
show('two photo rounds of 10: the last round is questions 11 to 20', dbl('doubleWords')() === 'The last round (questions 11 to 20) scores double, speed bonus included. A round is 10 questions.', dbl('doubleWords')());
DC.G.paperPhoto = false; DC.typedRs = 20; DC.n = 20;
show('a typed paper strip as long as the night is still not a round (rounds stay 10)', dbl('dblRoundLen')() === 10, String(dbl('dblRoundLen')()));

if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper photo console: ' + bad + ' failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
