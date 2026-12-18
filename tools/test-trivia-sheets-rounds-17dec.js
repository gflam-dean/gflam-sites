/* TRIVIA ANSWER SHEETS FOLLOW TONIGHT'S ROUNDS AND QUESTIONS, AND A PHONE NIGHT'S ROUND FOLLOWS THE VENUE'S QUESTIONS A ROUND
   (Dean, 17 Dec 2026: "Print answer sheets can be reusable, however it needs to reflect the questions and the rounds"; "only ONE
   sheet number 1 per night, and sheet 1's QR must link back to the venue"; round breaks follow the saved questions a round).

   RUNS the real code:
     1. vp-papersheet.js: the sheet for 3x10, 4x10, 6x10 (A then B), 8x10, 2x20 and 3x15 (C then D): which rounds are played,
        the real question numbers on each round's header, a round not played tonight ("Not played tonight", its header and frame
        kept for the reader, no boxes), rows past the round's length unnumbered, every played box exactly where the reader looks,
        the bold one-square rule near the top of EVERY sheet (B and D too), a sheet with no shape (the photo stack) as before.
     2. vp-print.js: VPPrint.triviaSheets prints only a sheet whose QR is the venue's sealed code, and carries tonight's shape.
     3. The game Worker (tools/rig-game-worker.js): /host/paper/sheets numbers carry on from the venue's last print (a reprint never
        starts again at 1) and each code is sealed to THIS venue; /host/paper/team: one sheet number is one team a night (07-B
        joins the team that holds 07-A, a different team is refused, a rescan is the same team), a sheet from another night is
        refused; /host/game: a phone night's round is the venue's questions a round (10 when unsaid), and the double points round
        follows it; a paper round keeps its printed round.
     4. app/trivia/host.html, lifted: "Print answer sheets" with photo marking OFF asks the Worker for the night's teams
        (/host/paper/print, the contract unchanged) and the venue's sealed sheets (/host/paper/sheets), and prints tonight's
        shape from the venue's saved rounds a night and "Questions this round"; Change setup's new rounds and questions are the
        next print's; a reprint mid-night prints the same numbers and adds the new team's; a night past what the sheet holds
        prints per-round strips; the typed-score flow is still offered and every round up to the printed rounds defaults to paper;
        photo marking ON hides this panel (its own flow, unchanged); a phone night's round breaks follow the saved count.

   Run from the repo root:  jsc tools/test-trivia-sheets-rounds-17dec.js */
load('tools/rig-game-worker.js');
var window = globalThis;
load('venueplay/app/vp-paper-style.js');
load('venueplay/app/vp-papersheet.js');
window.QRCode = { create: function () { return { modules: { size: 2, data: [1, 0, 0, 1] } }; } };
window.location = { origin: 'https://venueplay.com.au' };
load('venueplay/app/vp-print.js');
var S = VPPaperSheet;
var HOST = readFile('venueplay/app/trivia/host.html');
var SETTINGS = readFile('venueplay/app/settings.html');
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + JSON.stringify(extra).slice(0, 400) : '')); if (!c) bad++; }

/* ---------------------------------------------------------------- the sheet ---------------------------------------------------------------- */
var KEY0 = 'HTTPS://VENUEPLAY.COM.AU/C/TS7SF037';
var LETTER = { A: 'T', B: 'V', C: 'W', D: 'X' };
function page(layout, rounds, per, typed, extra) {
  return S.pageHtml(Object.assign({ no: 37, layout: layout, code: KEY0 + LETTER[layout] + 'XQPNMPGA', qrSvg: '', host: 'Sam', venue: 'The Mini Bar',
    tonight: rounds ? { rounds: rounds, per: per } : null, typed: typed !== false }, extra || {}));
}
function px(st, k) { var m = new RegExp(k + ':([0-9.]+)mm').exec(st); return m ? parseFloat(m[1]) : NaN; }
// what a printed page says: every round header, the boxes in each block, the number tiles
function read(h) {
  var bands = [], re = /<div class="band" data-round="(\d+)" data-played="(\d)" style="([^"]*)"><span class="r">ROUND \d+<\/span><span class="q[^"]*">([^<]*)<\/span>/g, m;
  while ((m = re.exec(h))) bands.push({ round: +m[1], played: m[2] === '1', x: px(m[3], 'left'), y: px(m[3], 'top'), words: m[4], boxes: [], tiles: [] });
  var bx = /<div class="bx dg" style="([^"]*)">/g;
  while ((m = bx.exec(h))) {
    var x = px(m[1], 'left'), y = px(m[1], 'top'), w = px(m[1], 'width'), hh = px(m[1], 'height');
    bands.forEach(function (b) { if (x >= b.x && x <= b.x + S.BLOCK.w && y >= b.y && y <= b.y + S.BLOCK.h) b.boxes.push({ x: x, y: y, w: w, h: hh }); });
  }
  var tl = /<div class="tile" data-q="(\d*)" style="([^"]*)">(\d*)<\/div>/g;
  while ((m = tl.exec(h))) { var tx = px(m[2], 'left'), ty = px(m[2], 'top'); bands.forEach(function (b) { if (tx >= b.x && tx <= b.x + S.BLOCK.w && ty >= b.y && ty <= b.y + S.BLOCK.h) b.tiles.push(m[3]); }); }
  var sub = /Rounds? \d+(?: to \d+)?(?=<)/.exec(h.replace(/<div class="ft[\s\S]*$/, ''));
  return { bands: bands, sub: sub ? sub[0] : null, played: bands.filter(function (b) { return b.played; }).map(function (b) { return b.round; }) };
}
function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
// every box of every round the sheet plays sits exactly where vp-papersheet.js says (the reader's geometry, untouched)
function boxesExact(layout, R, mark) {
  var want = [], got = [];
  uniq(R.bands.filter(function (b) { return b.played; }).map(function (b) { return b.round; })).forEach(function (r) { want = want.concat(S.boxes(layout, r, mark || 'fill', 3)); });
  R.bands.forEach(function (b) { if (b.played) got = got.concat(b.boxes); });
  if (want.length !== got.length) return false;
  return want.every(function (b) { return got.some(function (g) { return Math.abs(g.x - b.x) < 0.02 && Math.abs(g.y - b.y) < 0.02 && Math.abs(g.w - b.w) < 0.02 && Math.abs(g.h - b.h) < 0.02; }); });
}

print('\n1. the sheet shows tonight\'s rounds and questions');
var NIGHTS = [
  { r: 3, q: 10, lays: ['A'] }, { r: 4, q: 10, lays: ['A'] }, { r: 6, q: 10, lays: ['A', 'B'] }, { r: 8, q: 10, lays: ['A', 'B'] },
  { r: 2, q: 20, lays: ['C'] }, { r: 3, q: 15, lays: ['C', 'D'] }
];
NIGHTS.forEach(function (n) {
  show(n.r + ' rounds of ' + n.q + ': the sheets are ' + n.lays.join(' then '), JSON.stringify(S.layoutsFor(n.r, n.q)) === JSON.stringify(n.lays), S.layoutsFor(n.r, n.q));
});
var P = {};
NIGHTS.forEach(function (n) { n.lays.forEach(function (l) { P[n.r + 'x' + n.q + l] = read(page(l, n.r, n.q)); }); });

var a3 = P['3x10A'];
show('3x10: rounds 1, 2 and 3 are played, round 4 is not', JSON.stringify(a3.played) === '[1,2,3]' && a3.bands.length === 4 && a3.bands[3].round === 4 && !a3.bands[3].played, a3.bands);
show('3x10: each played round\'s header says Questions 1 to 10', a3.bands.slice(0, 3).every(function (b) { return b.words === 'Questions 1 to 10'; }));
show('3x10: round 4 says "Not played tonight" and has no box to colour in', a3.bands[3].words === 'Not played tonight' && a3.bands[3].boxes.length === 0 && a3.bands[3].tiles.length === 0);
show('3x10: the round 4 block keeps its black header and frame (the reader finds the page by them)', /data-round="4" data-played="0" style="[^"]*"><span class="r">ROUND 4/.test(page('A', 3, 10)) &&
  (page('A', 3, 10).match(/<div class="blk"/g) || []).length === 4);
show('3x10: the big number\'s line says Rounds 1 to 3', a3.sub === 'Rounds 1 to 3', a3.sub);
show('3x10: 120 boxes, every one exactly where the reader looks', a3.bands.reduce(function (s, b) { return s + b.boxes.length; }, 0) === 120 && boxesExact('A', a3));
var a4 = P['4x10A'];
show('4x10: all four rounds played, 160 boxes in place, Rounds 1 to 4', JSON.stringify(a4.played) === '[1,2,3,4]' && boxesExact('A', a4) && a4.sub === 'Rounds 1 to 4', a4.sub);
var a6 = P['6x10A'], b6 = P['6x10B'];
show('6x10: sheet A plays rounds 1 to 4', JSON.stringify(a6.played) === '[1,2,3,4]' && a6.sub === 'Rounds 1 to 4');
show('6x10: sheet B plays rounds 5 and 6; 7 and 8 are not played tonight', JSON.stringify(b6.played) === '[5,6]' && b6.bands.filter(function (b) { return !b.played; }).map(function (b) { return b.round; }).join() === '7,8' && b6.sub === 'Rounds 5 to 6', b6);
show('6x10: sheet B\'s rounds 7 and 8 have no boxes; 5 and 6 have theirs in place', b6.bands[2].boxes.length === 0 && b6.bands[3].boxes.length === 0 && boxesExact('B', b6));
show('6x10: sheet B\'s headers number its questions 1 to 10 (each round is its own game)', b6.bands[0].words === 'Questions 1 to 10' && b6.bands[1].words === 'Questions 1 to 10');
var b8 = P['8x10B'];
show('8x10: sheet B plays rounds 5 to 8, every box in place', JSON.stringify(b8.played) === '[5,6,7,8]' && boxesExact('B', b8) && b8.sub === 'Rounds 5 to 8');
var c2 = P['2x20C'];
show('2x20: sheet C plays rounds 1 and 2, each across a row: Questions 1 to 10, then 11 to 20',
  JSON.stringify(c2.bands.map(function (b) { return b.round + ':' + b.words; })) === JSON.stringify(['1:Questions 1 to 10', '1:Questions 11 to 20', '2:Questions 1 to 10', '2:Questions 11 to 20']) && boxesExact('C', c2), c2.bands.map(function (b) { return b.words; }));
var c3 = P['3x15C'], d3 = P['3x15D'];
show('3x15: sheet C\'s right-hand halves say Questions 11 to 15, the real end of the round', c3.bands[1].words === 'Questions 11 to 15' && c3.bands[3].words === 'Questions 11 to 15', c3.bands.map(function (b) { return b.words; }));
show('3x15: rows 16 to 20 lose their number (nothing invites an answer) but keep their boxes where the reader looks',
  c3.bands[1].tiles.join(',') === '11,12,13,14,15,,,,,' && c3.bands[1].boxes.length === 40 && boxesExact('C', c3), c3.bands[1].tiles);
show('3x15: sheet D plays round 3 (Questions 1 to 10, 11 to 15); round 4 is not played tonight',
  d3.bands[0].round === 3 && d3.bands[0].played && d3.bands[1].words === 'Questions 11 to 15' && !d3.bands[2].played && !d3.bands[3].played && d3.bands[2].boxes.length === 0 && d3.sub === 'Round 3', d3);
var c11 = read(page('C', 2, 11));
show('2x11: a round of 11 says "Question 11" on its second half, one numbered row', c11.bands[1].words === 'Question 11' && c11.bands[1].tiles.join(',') === '11,,,,,,,,,');

print('\n2. one square per question, said first and in bold, on EVERY sheet');
var ONE = 'Colour in ONE square per question. Two squares coloured = no point.';
['A', 'B', 'C', 'D'].forEach(function (l) {
  var h = page(l, 8, l > 'B' ? 20 : 10), i = h.indexOf('<b class="one3" data-one="1">' + ONE + '</b>');
  show('sheet ' + l + ': "' + ONE + '" in bold, above every round', i > 0 && i < h.indexOf('class="band"') && h.indexOf('class="rule3"') < i, h.slice(h.indexOf('rule3'), h.indexOf('rule3') + 300));
});
var pl = S.pageHtml({ no: 7, layout: 'A', code: KEY0 + 'TXQPNMPGA', qrSvg: '' });
show('the photo stack\'s sheet (no shape given) says it too', pl.indexOf(ONE) > 0);
var tk = S.pageHtml({ no: 7, layout: 'A', code: KEY0 + 'YXQPNMPGA', qrSvg: '' });
show('a tick sheet says "Tick ONE box per question. Two boxes ticked = no point."', tk.indexOf('Tick ONE box per question. Two boxes ticked = no point.') > 0);
show('no dash of any kind in what the sheet says', !/[\u2013\u2014]/.test(page('A', 3, 10).replace(/<[^>]+>/g, '')));
show('a typed-score night: hand it to the host after each round, get it back', page('A', 3, 10).indexOf('Give it to the host after each round; you get it back for the next.') > 0 && page('A', 3, 10).indexOf('photographs') < 0);
show('a photo night: keep it all night, the host photographs it', pl.indexOf('Keep this sheet; the host photographs it each round and the photo stays on their phone.') > 0);
var plr = read(pl);
show('the photo stack\'s sheet (no shape) is the sheet it always was: four rounds, Questions 1 to 10, 160 boxes', JSON.stringify(plr.played) === '[1,2,3,4]' && plr.bands.every(function (b) { return b.words === 'Questions 1 to 10'; }) && boxesExact('A', plr));
show('no date and no venue code on the sheet: a stack stays good for every night of the same shape', !/\b20\d\d\b|\bDec\b|Printed/.test(page('A', 3, 10).replace(/<[^>]+>/g, ' ')));

print('\n3. past what the sheet holds');
show('9 rounds of 10: no sheet holds it', S.layoutsFor(9, 10) === null);
show('5 rounds of 15: no sheet holds it', S.layoutsFor(5, 15) === null);
show('3 rounds of 25: no sheet holds it', S.layoutsFor(3, 25) === null);

print('\n4. VPPrint.triviaSheets prints only the venue\'s sealed sheet');
function fakeWin() { var w = { closed: false, html: '', focus: function () {}, print: function () {} }; w.document = { open: function () { w.html = ''; }, write: function (s) { w.html += s; }, close: function () {}, images: [], fonts: null, body: {} }; return w; }
var w1 = fakeWin();
var okp = VPPrint.triviaSheets(w1, [{ no: 41, layout: 'A', code: KEY0.replace('037', '041') + 'TXQPNMPGA' }], { host: 'Sam', tonight: { rounds: 3, per: 10 }, typed: true });
show('a sheet with the venue\'s code prints, with tonight\'s shape on it', okp === true && /data-round="4" data-played="0"/.test(w1.html) && w1.html.indexOf('Give it to the host after each round') > 0);
var w2 = fakeWin();
var nop = VPPrint.triviaSheets(w2, [{ no: 1, layout: 'A', code: '' }], { tonight: { rounds: 3, per: 10 } });
show('a sheet with no code is never printed (no venue-less QR)', nop === false && w2.html === '');
var w3 = fakeWin();
show('nor one with a code that is not a venueplay sheet code', VPPrint.triviaSheets(w3, [{ no: 1, layout: 'A', code: 'https://example.com/1' }], {}) === false && w3.html === '');

/* ---------------------------------------------------------------- the Worker ---------------------------------------------------------------- */
var SESSION = '33333333-3333-4333-8333-333333333333', SESSION2 = '34343434-3434-4343-8343-343434343434';
var OTHER_VENUE = '66666666-6666-4666-8666-666666666666';
var SET = '44444444-4444-4444-8444-444444444444';
ENV.PAPER_CARD_KEY = 'unit-test-key';
var KEY = pvKey(ENV);
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
var _rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (/\/rest\/v1\/rpc\/vp_set_game_prefs$/.test(u)) {
    var a = JSON.parse(opts.body), row = DB.vp_venue_settings.filter(function (r) { return r.venue_id === a.p_venue_id; })[0];
    if (!row) { row = { venue_id: a.p_venue_id, game_prefs: {} }; DB.vp_venue_settings.push(row); }
    var gp = Object.assign({}, row.game_prefs || {}); gp[a.p_game] = Object.assign({}, gp[a.p_game] || {}, a.p_prefs); row.game_prefs = gp;
    return resp(200, gp);
  }
  return _rigFetch(url, opts);
};
function wreset(next) {
  DB = {
    vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', plan_cap_at_start: 0, paper: null, created_at: '2026-12-17T08:00:00Z' }],
    vp_venues: [{ id: VENUE, name: 'The Mini Bar', slug: 'the-mini-bar', timezone: 'Australia/Brisbane', status: 'active', created_at: '2026-01-01T00:00:00Z' }],
    vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: { paper_photo: true, paper_next: next || 41, paper_printed: true } } }],
    vp_venue_screen: [], vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: [], vp_admin_audit: [], vp_asked_questions: [],
    v_vp_trivia_leaderboard: [], vp_question_sets: [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 30 }]
  };
  for (var i = 1; i <= 30; i++) DB.vp_questions.push({ id: 'q-' + i, set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
}
async function call(fn, body) { BODY = body; try { return await fn({ url: 'https://x.test/', method: 'POST', headers: { get: function () { return null; } } }, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function code(no, layout, venue) { return ptCodeUrl(ptMakeCode(KEY, venue || VENUE, no, ptLetterFor(layout || 'A', 3, 'fill'))); }
function sess() { return DB.vp_sessions[0]; }
function game() { return DB.vp_games[DB.vp_games.length - 1]; }

(async function () {
  print('\n5. the venue\'s sealed sheets, numbered on (Worker /host/paper/sheets)');
  wreset(41);
  var r = await call(handlePaperSheets, { venue_id: VENUE, count: 3, layouts: ['A', 'B'], host: 'Sam' });
  var nos = (r.body.sheets || []).map(function (s) { return s.no + s.layout; }).join();
  show('a 6-round night of 3 teams: sheets 41, 42 and 43, each an A and a B', r.status === 200 && nos === '41A,41B,42A,42B,43A,43B', nos);
  show('each QR is the venue\'s own sealed code (venue tag, number, layout, seal): it checks for THIS venue',
    r.body.sheets.every(function (s) { var p = ptParseCode(s.code); return p && p.no === s.no && p.layout === s.layout && ptCheckCode(KEY, VENUE, p) === 'ok'; }));
  show('and is "another venue" anywhere else', r.body.sheets.every(function (s) { return ptCheckCode(KEY, OTHER_VENUE, ptParseCode(s.code)) === 'other_venue'; }));
  show('every code prints (VPPrint takes the Worker\'s own codes)', VPPrint.triviaSheets(fakeWin(), r.body.sheets, { tonight: { rounds: 6, per: 10 }, typed: true }) === true);
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 2, layouts: ['A'], host: 'Sam' });
  show('a reprint carries on at 44 and 45, never back at 1', (r.body.sheets || []).map(function (s) { return s.no; }).join() === '44,45', r.body.sheets);

  print('\n6. one sheet number, one team, a night (Worker /host/paper/team)');
  wreset(41); sess().status = 'running';
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7, 'A'), name: 'Nan\'s Army' });
  show('sheet 07-A joins as Nan\'s Army', r.status === 200 && r.body.state === 'added', r.body);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7, 'B'), name: 'Ring-ins' });
  var teams = sess().paper.trivia.pt.teams;
  show('sheet 07-B with a new name is NOT a second team 7: it joins Nan\'s Army as its second sheet',
    r.status === 200 && r.body.state === 'known' && r.body.second_sheet === true && Object.keys(teams).length === 1 && teams['7'].sheets.join() === '007A,007B', [r.body, teams]);
  var evBefore = (DB.__events || []).filter(function (e) { return e.type === 'trivia.paper_team'; }).length;
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7, 'C'), team: '7' });
  show('a second sheet where the host picks the SAME team is a second sheet too (known, second_sheet), not "added"',
    r.status === 200 && r.body.state === 'known' && r.body.second_sheet === true && r.body.team === '7' && sess().paper.trivia.pt.teams['7'].sheets.join() === '007A,007B,007C', r.body);
  show('and the TV is not told the team joined a second time', (DB.__events || []).filter(function (e) { return e.type === 'trivia.paper_team'; }).length === evBefore, DB.__events);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(8, 'A'), name: 'Bowls Ladies' });
  show('sheet 08-A is a team of its own', r.body.state === 'added' && Object.keys(sess().paper.trivia.pt.teams).length === 2);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(8, 'B'), team: '7' });
  show('sheet 08-B handed to Nan\'s Army is refused: 8 is the Bowls Ladies\' number tonight', r.status === 409 && r.body.state === 'taken' && /Bowls Ladies/.test(r.body.error), r.body);
  show('and nothing was written', sess().paper.trivia.pt.teams['7'].sheets.join() === '007A,007B,007C' && sess().paper.trivia.pt.teams['8'].sheets.join() === '008A');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7, 'A') });
  show('a rescan of 07-A is the same team', r.body.state === 'known' && r.body.team === '7' && r.body.name === 'Nan\'s Army');
  r = await call(handlePaperTeam, { session_id: SESSION, no: 7, layout: 'A', name: 'Copycats' });
  show('typing 7 with another name renames team 7, it never makes a second 7', Object.keys(sess().paper.trivia.pt.teams).filter(function (k) { return sess().paper.trivia.pt.teams[k].no === 7; }).length === 1);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(3, 'A', OTHER_VENUE), name: 'Visitors' });
  show('another venue\'s sheet 3 is refused here', r.status === 409 && r.body.state === 'other_venue');
  // next week, the same venue: sheet 7 was filled tonight, sheet 9 never was
  DB.vp_sessions[0].status = 'finished';
  DB.vp_sessions.push({ id: SESSION2, venue_id: VENUE, join_code: 'BCDEFG', status: 'running', plan_cap_at_start: 0, paper: null, created_at: '2026-12-24T08:00:00Z' });
  BODY = null;
  r = await call(handlePaperTeam, { session_id: SESSION2, code: code(9, 'A'), name: 'New Faces' });
  show('next week a sheet from the same stack that was never filled in joins as normal', r.status === 200 && r.body.state === 'added', r.body);
  r = await call(handlePaperTeam, { session_id: SESSION2, code: code(7, 'A'), name: 'Nan\'s Army' });
  show('a sheet filled in last week is refused (a fresh sheet, never one brought back)', r.status === 409 && r.body.state === 'used', r.body);

  print('\n7. a phone night\'s round is the venue\'s questions a round (Worker /host/game)');
  wreset();
  r = await call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 30, double_points: true, double_round: 0, phone_round_size: 15 });
  show('30 questions, the venue\'s 15 a round: the game\'s round is 15 and the console is told', r.status === 200 && game().config.round_size === 15 && r.body.round_size === 15, [r.status, r.body]);
  var sq = game().config.question_seqs;
  show('the double points LAST round is questions 16 to 30', JSON.stringify(game().config.double_seqs) === JSON.stringify(sq.slice(15, 30)) && r.body.double_first_qi === 16 && r.body.double_round === 2, [r.body.double_first_qi, r.body.double_round]);
  show('and it is still a phone night (no answers held back)', r.body.paper === false && game().config.defer_reveal !== true);
  wreset();
  r = await call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 30, double_points: true, double_round: 2, phone_round_size: 15 });
  show('double points on round 2 of 15 a round: questions 16 to 30', r.body.double_first_qi === 16 && game().config.double_seqs.length === 15);
  wreset();
  r = await call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 30, double_points: true, double_round: 0 });
  show('an older console that says nothing: rounds of 10, the last round 21 to 30', game().config.round_size === 10 && r.body.double_first_qi === 21 && game().config.double_seqs.length === 10, r.body);
  wreset();
  r = await call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 12, double_points: true, double_round: 0, phone_round_size: 12 });
  show('12 questions, 12 a round: one round, the double round is the whole game', game().config.round_size === 12 && r.body.double_first_qi === 1 && game().config.double_seqs.length === 12, r.body);
  show('the pure rule: doubleRoundRange(30, no paper, last, 15) is 16 to 30', JSON.stringify(doubleRoundRange(30, null, 0, 15)) === JSON.stringify({ round: 2, rounds: 2, size: 15, from: 15, to: 30 }));
  wreset();
  await call(handlePaperPrint, { session_id: SESSION, kind: 'trivia', count: 2, round_size: 30, questions: 30 });
  r = await call(handleHostGame, { session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: 30, round_size: 30, paper: true, phone_round_size: 15 });
  show('a paper round keeps its printed round (30), whatever the phone round says', r.body.paper === true && game().config.round_size === 30 && r.body.round_size === 30, r.body);

  /* ---------------------------------------------------------------- the console ---------------------------------------------------------------- */
  function liftFrom(src, name) {
    var i = src.indexOf('function ' + name + '(');
    if (i < 0) return '';
    var d = 0, k = src.indexOf('{', i);
    do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
    return src.slice(i, k) + '\n';
  }
  function handlerOf(src, head) {
    var i = src.indexOf(head);
    if (i < 0) return '';
    var j = src.indexOf('function', i), d = 0, k = src.indexOf('{', j);
    do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
    return src.slice(j, k);
  }
  var NAMES = ['paperKey', 'paperTeams', 'paperPrintedInfo', 'renderPaperSetup', 'paperThisRound', 'effectiveCount', 'readSettings', 'sheetShape', 'paperNight',
    'paperLayouts', 'paperSheetsFor', 'paperSheetNos', 'paperSlotName', 'needQRLib', 'printProblem', 'phoneRoundSize', 'roundOf', 'roundEnds', 'ptHostName', 'roundsSet', 'perWant', 'nightTotal', 'gameQs'];
  var LIFTED = NAMES.map(function (n) { return liftFrom(HOST, n); }).join('');
  show('every console function this suite runs is in host.html', NAMES.every(function (n) { return HOST.indexOf('function ' + n + '(') >= 0; }), NAMES.filter(function (n) { return HOST.indexOf('function ' + n + '(') < 0; }));
  var CLICK = handlerOf(HOST, '$("paperPrintBtn").addEventListener("click", ');
  // the two prefs lines applyTriviaPrefs runs, exactly as written
  var PREFL = (/\n(\s*var _pr=parseInt\(p\.rounds,10\);[^\n]*\n\s*var _pc=parseInt\(p\.count,10\);[^\n]*)/.exec(HOST) || [])[1] || '';
  show('the console reads the venue\'s rounds a night and questions a round from its saved prefs', PREFL.indexOf('G.prefRounds') > 0 && PREFL.indexOf('G.prefCount') > 0, PREFL);
  var STARTL = (/\n(\s*G\.defer = \(r\.paper===true\); G\.rs = [^\n]*)/.exec(HOST) || [])[1] || '';

  function Elt(id) { this.id = id; this.value = ''; this.textContent = ''; this.innerHTML = ''; this.style = {}; this.checked = false; this.options = []; this.selectedIndex = 0;
    var cls = {}; this.classList = { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; }, contains: function (c) { return !!cls[c]; } }; }
  Elt.prototype.focus = function () {}; Elt.prototype.select = function () {}; Elt.prototype.getAttribute = function () { return null; };
  function Console(o) {
    o = o || {};
    var C = { els: {}, posts: [], printed: null, strips: null, errors: [], LS: {} };
    var $ = function (id) { return C.els[id] || (C.els[id] = new Elt(id)); };
    $('cfgCount').value = String(o.count || 10); $('cfgTime').value = '30'; $('cfgBase').value = '100'; $('setSel').value = SET;
    $('setSel').options = [{ getAttribute: function () { return 'Set'; } }];
    var G = { sessionId: 'sess-1', venueId: VENUE, status: 'setup', venue: { name: 'The Mini Bar' }, paperPhoto: !!o.photo, prefRounds: 0, prefCount: 0, questionCount: 0, gameId: o.gameId || '' };
    var p = o.prefs || {};
    (new Function('G', 'p', PREFL))(G, p);
    var ls = { getItem: function (k) { return C.LS[k] == null ? null : C.LS[k]; }, setItem: function (k, v) { C.LS[k] = String(v); } };
    var VPP = { open: function () { return { closed: false }; }, fail: function () {}, prepLogo: function () { return Promise.resolve(null); },
      triviaSheets: function (w, sheets, opt) { C.printed = { sheets: sheets, opt: opt }; return true; },
      trivia: function (w, opt) { C.strips = opt; return true; } };
    var api = function (path, body) {
      C.posts.push({ path: path, body: JSON.parse(JSON.stringify(body)) });
      if (path === '/host/paper/print') {
        var prev = JSON.parse(C.LS['vpPaperT-sess-1'] || '{}');
        var teams = (o.running && prev.teams) ? Math.max(body.count, prev.teams) : body.count;
        return Promise.resolve({ kind: 'trivia', cap: 10, teams: teams, round_size: body.round_size, questions: body.questions });
      }
      if (path === '/host/paper/sheets') {
        var out = [];
        for (var i = 0; i < body.count; i++) body.layouts.forEach(function (l) { out.push({ no: C.next + i, layout: l, code: code(C.next + i, l) }); });
        C.next += body.count;
        return Promise.resolve({ sheets: out, host: body.host, venue: 'The Mini Bar', logo_url: '' });
      }
      return Promise.resolve({});
    };
    C.next = o.next || 41;
    var win = { VPPrint: VPP, VPPaperSheet: S, QRCode: { create: function () {} }, VPPaperPhoto: null, VPHostedBy: { _cards: function () { return { trivia: { name: 'Sam' } }; } } };
    var env = { $: $, G: G, DEMO: false, localStorage: ls, window: win, VPPrint: VPP, VPPaperSheet: S, VPPaperPhoto: undefined, VPHostedBy: win.VPHostedBy,
      apiPost: api, openSession: function () { return Promise.resolve(); }, hostError: function (m) { C.errors.push(m); }, setTimeout: function (f) { f(); },
      document: { activeElement: null, createElement: function () { return {}; }, head: { appendChild: function () {} } }, esc: function (s) { return String(s); } };
    var names = Object.keys(env);
    var fn = new Function(names.join(','), 'var _paperDone=null;\n' + LIFTED + '\nvar __click=' + CLICK + ';\nreturn { click:__click, done:function(n){ var f=_paperDone; _paperDone=null; if(f) f(n); }, ' +
      NAMES.map(function (n) { return n + ':' + n; }).join(',') + ' };');
    C.f = fn.apply(null, names.map(function (n) { return env[n]; }));
    C.G = G; C.$ = $;
    C.print = async function (n) { C.f.click(); C.f.done(n); for (var i = 0; i < 20; i++) await Promise.resolve(); };
    C.info = function () { return JSON.parse(C.LS['vpPaperT-sess-1'] || '{}'); };
    return C;
  }

  print('\n8. "Print answer sheets" with photo marking OFF prints the reusable sheet for tonight');
  var K = Console({ prefs: { rounds: 3, count: 10 }, count: 10 });
  await K.print(3);
  var pp = K.posts.filter(function (x) { return x.path === '/host/paper/print'; })[0], ps = K.posts.filter(function (x) { return x.path === '/host/paper/sheets'; })[0];
  show('the night\'s paper teams go to /host/paper/print as before (count, round_size, questions)', pp && pp.body.count === 3 && pp.body.round_size === 10 && pp.body.questions === 10 && pp.body.kind === 'trivia', pp);
  show('the sheets come from /host/paper/sheets for this venue: 3 teams, layout A for 3 rounds of 10', ps && ps.body.venue_id === VENUE && ps.body.count === 3 && ps.body.layouts.join() === 'A' && ps.body.host === 'Sam', ps);
  show('printed: sheets 41, 42, 43, each with its sealed code, tonight\'s shape 3 x 10, the typed-score words',
    K.printed && K.printed.sheets.map(function (s) { return s.no; }).join() === '41,42,43' && K.printed.sheets.every(function (s) { return ptCheckCode(KEY, VENUE, ptParseCode(s.code)) === 'ok'; }) &&
    JSON.stringify(K.printed.opt.tonight) === '{"rounds":3,"per":10}' && K.printed.opt.typed === true, K.printed && K.printed.opt);
  show('the old per-night strips are not printed', K.strips === null);
  var inf = K.info();
  show('the console remembers the sheets for tonight: 3 teams, 3 rounds, their numbers', inf.teams === 3 && inf.rounds === 3 && inf.layouts.join() === 'A' && inf.sheets.length === 3, inf);
  show('the typed scores name each row by the number on its sheet: "Sheet 41"', K.f.paperSlotName(1) === 'Sheet 41' && K.f.paperSlotName(3) === 'Sheet 43');
  show('the dialog says what each team gets: one sheet for rounds 1 to 3', K.f.sheetShape() === 'Each team gets one sheet for rounds 1 to 3 (10 questions a round).', K.f.sheetShape());

  print('\n9. the typed-score flow is still offered, round after round');
  K.f.renderPaperSetup();
  show('photo marking off: the Paper teams panel shows, the photo panel does not', K.$('paperField').style.display === '' && K.$('ptField').classList.contains('hidden'));
  show('"Play this round on paper" is offered before the round', K.$('paperRoundRow').style.display === 'flex');
  show('round 1 is on paper', K.f.paperThisRound() === true);
  var LSK = 'vpPaperT-sess-1', i0 = K.info(); i0.usedBy = 'g1'; i0.played = ['g1']; K.LS[LSK] = JSON.stringify(i0); K.G.paperRound = null;
  show('round 2 is on paper too: the sheet has its Round 2 block (no tick needed)', K.f.paperThisRound() === true);
  i0.played = ['g1', 'g2', 'g3']; K.LS[LSK] = JSON.stringify(i0);
  show('after the three rounds printed, a fourth is not on paper unless the host ticks it', K.f.paperThisRound() === false);
  i0.played = ['g1']; K.LS[LSK] = JSON.stringify(i0); K.$('cfgCount').value = '12';
  show('a round of a different number of questions than printed is not on paper by default', K.f.paperThisRound() === false);
  var OLD = Console({ count: 10 }); OLD.LS[LSK] = JSON.stringify({ teams: 2, roundSize: 10, questions: 10, usedBy: 'g-old' });
  show('an older print (no rounds) keeps the old rule: once played, not reused unless ticked', OLD.f.paperThisRound() === false);

  print('\n10. tonight\'s shape follows the venue\'s setup, and Change setup');
  var K6 = Console({ prefs: { rounds: 6, count: 10 }, count: 10 });
  await K6.print(2);
  show('6 rounds of 10: sheets A and B for each team, B printed for rounds 5 and 6', K6.posts[1].body.layouts.join() === 'A,B' && K6.printed.sheets.map(function (s) { return s.no + s.layout; }).join() === '41A,41B,42A,42B' &&
    JSON.stringify(K6.printed.opt.tonight) === '{"rounds":6,"per":10}');
  show('the dialog says two sheets, the second at the break', K6.f.sheetShape() === 'Each team gets two sheets: rounds 1 to 4, then rounds 5 to 6 (10 questions a round).', K6.f.sheetShape());
  var K8 = Console({ prefs: { rounds: 8, count: 10 } }); await K8.print(1);
  show('8 rounds of 10: A and B, all eight rounds', K8.posts[1].body.layouts.join() === 'A,B' && K8.printed.opt.tonight.rounds === 8);
  var K4 = Console({ prefs: { rounds: 4, count: 10 } }); await K4.print(1);
  show('4 rounds of 10: one A sheet', K4.posts[1].body.layouts.join() === 'A' && K4.printed.opt.tonight.rounds === 4);
  var K2 = Console({ prefs: { rounds: 2, count: 20 }, count: 20 }); await K2.print(1);
  show('2 rounds of 20: one C sheet, 20 a round', K2.posts[1].body.layouts.join() === 'C' && JSON.stringify(K2.printed.opt.tonight) === '{"rounds":2,"per":20}');
  var K15 = Console({ prefs: { rounds: 3, count: 15 }, count: 15 }); await K15.print(2);
  show('3 rounds of 15: C and D, 15 a round', K15.posts[1].body.layouts.join() === 'C,D' && JSON.stringify(K15.printed.opt.tonight) === '{"rounds":3,"per":15}');
  var KN = Console({ prefs: {}, count: 10 }); await KN.print(1);
  show('nothing saved for rounds: 3 rounds, the setup wizard\'s default', KN.printed.opt.tonight.rounds === 3);
  // Change setup saves and reloads the console: the next load reads the new rounds and questions
  var KC = Console({ prefs: { rounds: 4, count: 12 }, count: 12 });
  await KC.print(2);
  show('after Change setup to 4 rounds of 12, the next print is 4 x 12 on sheets C and D', KC.posts[1].body.layouts.join() === 'C,D' && JSON.stringify(KC.printed.opt.tonight) === '{"rounds":4,"per":12}', KC.printed && KC.printed.opt);
  K.G.prefRounds = 4; K.$('cfgCount').value = '10'; i0.played = []; K.LS[LSK] = JSON.stringify(i0); K.f.renderPaperSetup();
  show('sheets printed for 3 rounds while the venue now plays 4: the console says print again, before the lobby', /Printed for 3 rounds, but tonight is now 4\. Tap Print again/.test(K.$('paperNote').textContent), K.$('paperNote').textContent);

  print('\n11. a reprint tonight carries on the numbers');
  var KR = Console({ prefs: { rounds: 3, count: 10 }, running: true, gameId: 'g1' });
  await KR.print(2);
  var r1 = KR.info(); r1.played = ['g1']; r1.usedBy = 'g1'; KR.LS[LSK] = JSON.stringify(r1);
  KR.posts = [];
  await KR.print(3);
  var ask = KR.posts.filter(function (x) { return x.path === '/host/paper/sheets'; })[0];
  show('an extra team mid-night: the Worker is asked for ONE new sheet', ask && ask.body.count === 1, KR.posts);
  show('the print is sheets 41, 42 (the same codes) and the new 43', KR.printed.sheets.map(function (s) { return s.no; }).join() === '41,42,43' && KR.printed.sheets[0].code === r1.sheets[0].code);
  show('the rounds already played on them stay played', JSON.stringify(KR.info().played) === '["g1"]');
  KR.posts = []; await KR.print(3);
  show('printing again for the same teams asks for no new numbers', KR.posts.filter(function (x) { return x.path === '/host/paper/sheets'; }).length === 0 && KR.printed.sheets.map(function (s) { return s.no; }).join() === '41,42,43');

  print('\n12. a night past what the sheet holds prints strips');
  var KX = Console({ prefs: { rounds: 10, count: 10 } }); await KX.print(2);
  show('10 rounds of 10: no sheet request, a strip per round (questions numbered from 1 each round)', KX.posts.every(function (x) { return x.path !== '/host/paper/sheets'; }) && KX.strips && KX.strips.questions === 100 && KX.strips.roundSize === 10 && KX.strips.restart === true && KX.printed === null, KX.strips);
  show('the dialog says so', KX.f.sheetShape() === 'Each team gets 10 strips to tear off, one per round of 10 questions.', KX.f.sheetShape());
  var KY = Console({ prefs: { rounds: 3, count: 25 }, count: 25 }); await KY.print(1);
  show('3 rounds of 25: strips too', KY.strips && KY.strips.questions === 75 && KY.printed === null);

  print('\n13. photo marking ON: its own panel, unchanged');
  var KP = Console({ photo: true, prefs: { rounds: 3, count: 10 } });
  KP.f.renderPaperSetup();
  show('the typed-score panel is hidden and the photo panel shows', KP.$('paperField').style.display === 'none' && !KP.$('ptField').classList.contains('hidden'));
  var PP = readFile('venueplay/app/vp-paperphoto.js');
  show('the photo print still sends /host/paper/sheets with its plan\'s layouts and prints the full reusable stack (no shape)',
    /O\.post\("\/host\/paper\/sheets", \{ venue_id: O\.venueId\(\), count: n, layouts: p\.layouts, host: O\.hostName\(\) \|\| "" \}\)/.test(PP) &&
    /VPPrint\.triviaSheets\(w, r\.sheets \|\| \[\], \{ host: r\.host \|\| "", venue: r\.venue \|\| "", logo: y\.logo \}\)/.test(PP));

  print('\n14. a phone night\'s round: the questions a round when the venue saved its rounds, else every 10 (18 Dec 2026)');
  var KQ = Console({ prefs: { rounds: 3, count: 15 }, count: 15 });
  show('rounds saved, 15 a round: the phone round is 15 (rounds x questions a round, test-trivia-rounds-x-questions-18dec.js)', KQ.f.phoneRoundSize() === 15 && KQ.f.gameQs() === 45, [KQ.f.phoneRoundSize(), KQ.f.gameQs()]);
  show('nothing saved: 10', Console({ prefs: {} }).f.phoneRoundSize() === 10);
  var KL = Console({ prefs: { count: 30 }, count: 30 });
  show('Questions 30 with no rounds saved (an older venue): the whole night, a round every 10', KL.f.phoneRoundSize() === 10 && KL.f.gameQs() === 30);
  var g2 = { prefCount: 15, roundSize: 30 };
  var start = new Function('G', 'r', 'phoneRoundSize', 'savePaperRound', STARTL.replace(/savePaperRound\(\);[\s\S]*$/, '') + '; return G;');
  var res = start(g2, { paper: false }, KL.f.phoneRoundSize, function () {});
  show('a game started with no round from the Worker (an older Worker): rounds of 10', res.rs === 10, res);
  res = start({ roundSize: 15 }, { paper: false }, KQ.f.phoneRoundSize, function () {});
  show('and with the venue\'s rounds saved, rounds of its 15', res.rs === 15, res);
  res = start({ roundSize: 30 }, { paper: false, round_size: 12 }, KL.f.phoneRoundSize, function () {});
  show('the Worker\'s round wins when it says one', res.rs === 12);
  res = start({ roundSize: 30 }, { paper: true }, KL.f.phoneRoundSize, function () {});
  show('a paper round from an older Worker: its printed round', res.rs === 30);
  var rf = new Function('G', liftFrom(HOST, 'roundEnds') + liftFrom(HOST, 'roundOf') + 'return { e: roundEnds, o: roundOf };')({ rs: 15, qtotal: 30 });
  show('with rounds of 15: question 10 is not a round end, 15 is, and 16 is in round 2', rf.e(10) === false && rf.e(15) === true && rf.o(16) === 2 && rf.o(15) === 1);
  show('the console tells the Worker the phone round when a game starts', /phone_round_size:phoneRoundSize\(\),/.test(liftFrom(HOST, 'startRound')));
  show('Game settings no longer says "every 10 questions"', SETTINGS.indexOf('every 10 questions') < 0 && SETTINGS.indexOf('At the end of each round the TV shows the top three, then everyone\'s scores.') > 0);

  if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('\nCRASH ' + (e && e.stack || e)); throw e; });
