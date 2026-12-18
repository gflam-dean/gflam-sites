/* PAPER TRIVIA MARKED FROM A PHOTO, RUN, not read (INBOX 276 F, 371; 13 Nov 2026).

   Drives the REAL shipped Worker (venueplay-game.js) through tools/rig-game-worker.js:
     - the code on a sheet: made, parsed, an edited number, another venue's sheet, a made-up code
     - printing a stack: numbers carry on per venue, every layout of a number, the "has printed" flag, the wrap after 999
     - the venue's switch (OFF unless switched on), a sheet joining the night, a sheet used on another night refused
     - marking a round from the phone's read: refused before the round's last question is shut, the wrong sheet for the round,
       right and wrong worked out by the Worker, two boxes and nothing coloured score nothing, double points, a retake replaces
     - the reveal held until every sheet is in or dropped; the phones told nothing about the round until then
     - billing (228.3): a paper team is a player only once photographed in two rounds (one on a one-round night)
     - "Scan with your phone": a one-use ten-minute code, a four-hour pass for this night only, never able to reveal

   Run: jsc tools/test-paper-trivia-photo.js   (from the repo root) */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var SESSION_OLD = '55555555-5555-4555-8555-555555555555';
var OTHER_VENUE = '66666666-6666-4666-8666-666666666666';
var GAME = '77777777-7777-4777-8777-777777777777';
ENV.PAPER_CARD_KEY = 'unit-test-key';
var KEY = pvKey(ENV);
var AUTH = 'Bearer host-jwt';
function req(url, auth) { return { url: 'https://x.test' + (url || '/'), method: 'POST', headers: { get: function (h) { return /authorization/i.test(h) ? (auth === undefined ? AUTH : auth) : null; } } }; }
async function call(fn, body, auth) { BODY = body; try { return await fn(req('/', auth), ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }

function qid(i) { return 'aaaaaaaa-aaaa-4aaa-8aaa-' + ('000000000000' + i).slice(-12); }
function reset(opts) {
  opts = opts || {};
  var qs = [], ids = [], seqs = [];
  for (var i = 1; i <= 40; i++) { qs.push({ id: qid(i), correct_index: i % 4 }); ids.push(qid(i)); seqs.push(i); }
  DB = {
    vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ABCDEF', status: 'running', plan_cap_at_start: 0, paper: null, created_at: '2026-11-13T08:00:00Z' }],
    vp_venues: [{ id: VENUE, name: 'The Mini Bar', slug: 'the-mini-bar', timezone: 'Australia/Brisbane', status: 'active' }],
    vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: opts.off ? {} : { paper_photo: true } } }],
    vp_venue_staff: [{ id: 'staff-1', display_name: 'Sam' }],
    vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: qs, vp_admin_audit: []
  };
  DB.__ids = ids; DB.__seqs = seqs;
}
function sess() { return DB.vp_sessions[0]; }
// A running photo-marked trivia game: `rounds` rounds of 10, the host on question `at` (1-based), phase as given.
function startGame(rounds, at, phase, extra) {
  var cfg = Object.assign({ question_ids: DB.__ids.slice(0, rounds * 10), question_seqs: DB.__seqs.slice(0, rounds * 10), round_size: 10,
    defer_reveal: true, paper_photo: true, paper_closed: [], base_points: 100 }, extra || {});
  DB.vp_games = [{ id: GAME, session_id: SESSION, seq: 1, format: 'trivia', status: 'running', config: cfg }];
  DB.vp_trivia_games = [{ game_id: GAME, current_seq: at, phase: phase || 'revealed' }];
}
function at(q, phase) { DB.vp_trivia_games[0].current_seq = q; DB.vp_trivia_games[0].phase = phase || 'revealed'; }
function code(no, layout, venue) { return ptCodeUrl(ptMakeCode(KEY, venue || VENUE, no, layout || 'A')); }
// round r's picks: an array of 10 values (0..3, -1, 'two')
function picks(arr) { return arr.map(function (v, i) { return { q: i + 1, pick: v }; }); }
function right(r) { var a = []; for (var i = 1; i <= 10; i++) a.push(((r - 1) * 10 + i) % 4); return a; }   // every answer right in round r

/* The fake PostgREST: vp_set_game_prefs merges, like migration 121's function; the jsonb path filter on paper.trivia.pt.used is
   answered by scanning the rows the way Postgres would. */
var _rigFetch = fetch;
var SESSION_PATCH_HOOK = null, PT_PATCHES = 0;
// another request's write, landing on the row: change pt the way ptUpdate would (the version moves on)
function otherWrite(fn) { var row = sess(); var paper = JSON.parse(JSON.stringify(row.paper || {})); paper.trivia = paper.trivia || {}; paper.trivia.pt = paper.trivia.pt || {};
  fn(paper); paper.trivia.pt.v = (parseInt(paper.trivia.pt.v, 10) || 0) + 1; row.paper = paper; }
fetch = async function (url, opts) {
  var u = String(url);
  if (/\/rest\/v1\/rpc\/vp_set_game_prefs$/.test(u)) {
    var a = JSON.parse(opts.body), row = DB.vp_venue_settings.filter(function (r) { return r.venue_id === a.p_venue_id; })[0];
    if (!row) { row = { venue_id: a.p_venue_id, game_prefs: {} }; DB.vp_venue_settings.push(row); }
    var gp = Object.assign({}, row.game_prefs || {}); gp[a.p_game] = Object.assign({}, gp[a.p_game] || {}, a.p_prefs); row.game_prefs = gp;
    return resp(200, gp);
  }
  /* The compare-and-set on paper.trivia.pt.v (ptUpdate, review 18 Nov): a PATCH whose filter says which version it read changes
     the row only if the row still holds that version, as Postgres would (->> gives text). SESSION_PATCH_HOOK, when set, runs
     once just before the write lands: another request writing in between. */
  if (opts && opts.method === 'PATCH' && /\/rest\/v1\/vp_sessions\?/.test(u) && /paper->trivia->pt->>v=/.test(u)) {
    PT_PATCHES++;
    if (SESSION_PATCH_HOOK) { var hk = SESSION_PATCH_HOOK; SESSION_PATCH_HOOK = null; await hk(); }
    var im = /[?&]id=eq\.([^&]+)/.exec(u), fm = /paper->trivia->pt->>v=(?:eq\.(\d+)|(is\.null))/.exec(u);
    var srow = DB.vp_sessions.filter(function (r) { return r.id === decodeURIComponent(im[1]); })[0];
    var cv = srow && srow.paper && srow.paper.trivia && srow.paper.trivia.pt ? srow.paper.trivia.pt.v : null;
    var cvs = (cv == null) ? null : String(cv);
    if (!srow || !fm || (fm[1] ? cvs !== fm[1] : cvs !== null)) return resp(200, []);
    var patch = JSON.parse(opts.body); Object.keys(patch).forEach(function (k2) { srow[k2] = patch[k2]; });
    return resp(200, [srow]);
  }
  if (/paper->trivia->pt->>used=not\.is\.null/.test(u)) {
    var vm = /venue_id=eq\.([^&]+)/.exec(u), nm = /id=neq\.([^&]+)/.exec(u);
    return resp(200, DB.vp_sessions.filter(function (r) { return r.venue_id === decodeURIComponent(vm[1]) && r.id !== decodeURIComponent(nm[1]) &&
      r.paper && r.paper.trivia && r.paper.trivia.pt && r.paper.trivia.pt.used; }));
  }
  return _rigFetch(url, opts);
};
function prefs() { return (DB.vp_venue_settings[0].game_prefs || {}).trivia || {}; }
function player(key) { return DB.vp_players.filter(function (p) { return p.device_id === 'paper-t-s' + key; })[0]; }

(async function () {
  print('\nthe code on a sheet');
  var c7 = ptMakeCode(KEY, VENUE, 7, 'A');
  show('17 characters: T, venue tag, sheet number, layout, seal', c7.length === 17 && c7[0] === 'T' && c7.slice(5, 9) === '007A', c7);
  var p7 = ptParseCode(ptCodeUrl(c7));
  show('the scanned address parses back to sheet 7, layout A', p7 && p7.no === 7 && p7.layout === 'A');
  show('and checks out at its own venue', ptCheckCode(KEY, VENUE, p7) === 'ok');
  show('lower case and a trailing query still parse (a camera, a typed copy)', ptCheckCode(KEY, VENUE, ptParseCode(' https://venueplay.com.au/c/' + c7.toLowerCase() + '?x=1 ')) === 'ok');
  show('the QR text is capitals only (the small QR mode)', /^[0-9A-Z:\/.]+$/.test(ptCodeUrl(c7)));
  var forged = c7.slice(0, 5) + '003' + c7.slice(8);
  show('an edited sheet number fails the seal', ptCheckCode(KEY, VENUE, ptParseCode(forged)) === 'bad');
  var flipped = c7.slice(0, 8) + 'B' + c7.slice(9);
  show('an edited layout fails the seal', ptCheckCode(KEY, VENUE, ptParseCode(flipped)) === 'bad');
  show('another venue\'s sheet is told apart from a made-up code', ptCheckCode(KEY, VENUE, ptParseCode(ptMakeCode(KEY, OTHER_VENUE, 7, 'A'))) === 'other_venue');
  show('a made-up code with this venue\'s tag fails', ptCheckCode(KEY, VENUE, ptParseCode(c7.slice(0, 9) + 'ABCDEFGH')) === 'bad');
  show('a different key fails (the seal is the Worker\'s alone)', ptCheckCode(pvKey({ PAPER_CARD_KEY: 'other' }), VENUE, p7) === 'bad');
  show('a musical card code is not a trivia sheet', ptParseCode(pvCodeUrl(pvMakeCode(KEY, 'K7Q2MX', 7, 'PC4F'))) === null);
  show('sheet 0 and a letter no sheet uses are refused', ptParseCode('T' + c7.slice(1, 5) + '000A' + c7.slice(9)) === null && ptParseCode(c7.slice(0, 8) + 'U' + c7.slice(9)) === null);

  print('\nthe letter: the rounds, the design and the mark, sealed (INBOX 379)');
  var cj = ptMakeCode(KEY, VENUE, 7, 'J'), pj = ptParseCode(ptCodeUrl(cj));
  show('a tick sheet for rounds 1 to 4 (J) parses to layout A, design 2, mark tick, and checks out', pj && pj.layout === 'A' && pj.design === 2 && pj.mark === 'tick' && ptCheckCode(KEY, VENUE, pj) === 'ok', JSON.stringify(pj));
  show('a 13 Nov sheet (A) still parses: layout A, design 1, colour in', p7.layout === 'A' && p7.design === 1 && p7.mark === 'fill');
  show('turning a colour-in sheet into a tick sheet (E to J) fails the seal', ptCheckCode(KEY, VENUE, ptParseCode(ptMakeCode(KEY, VENUE, 7, 'E').slice(0, 8) + 'J' + ptMakeCode(KEY, VENUE, 7, 'E').slice(9))) === 'bad');
  load('venueplay/app/vp-papersheet.js');
  // the Worker's table, read back through its own parser for every letter there is
  var wt = [], ab = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (var li = 0; li < ab.length; li++) { var pl = ptParseCode(ptMakeCode(KEY, VENUE, 7, ab[li])); if (pl) wt.push(ab[li] + ':' + [pl.layout, pl.design, pl.mark].join()); }
  var ph = Object.keys(VPPaperSheet.LETTERS).map(function (k) { return k + ':' + VPPaperSheet.LETTERS[k].join(); });
  show('the Worker and the phone read the letters from the same table (PT_LETTERS = VPPaperSheet.LETTERS)', wt.sort().join('|') === ph.sort().join('|'), wt.join('|'));
  // INBOX 394 (Dean 14 Nov): the pen the phone reads best, said on the printed sheet itself (designs 2 and 3, every mark)
  var PENLINE = 'Use a dark pen, not pencil or a light or grey marker.';
  [['E', 'design 2 colour in', 'One answer per question: colour in the box or tick it.'], ['J', 'design 2 tick', 'One answer per question: tick the box or colour it in.'], ['P', 'design 2 small box', 'One answer per question: fill the small box or tick it.'],
   ['T', 'design 3 colour in', 'One answer per question: colour in the square or tick it.'], ['Y', 'design 3 tick', 'One answer per question: tick the box or colour it in.']].forEach(function (L) {
    var html = VPPaperSheet.pageHtml({ layout: 'A', no: 7, code: 'HTTPS://VENUEPLAY.COM.AU/C/TS7SF007' + L[0] + 'XQPNMPGA', host: 'Sam', venue: 'The Mini Bar', qrSvg: '' }).replace(/<[^>]+>/g, '');
    show('the printed ' + L[1] + ' sheet says: dark pen, not pencil or a light or grey marker; one answer per question; fill it or tick it', html.indexOf(PENLINE) >= 0 && html.indexOf(L[2]) >= 0 && html.indexOf('no rubbing out') >= 0, html.slice(0, 200));
  });
  show('every layout has a letter for each mark on design 2', ['A', 'B', 'C', 'D'].every(function (l) { return ['fill', 'tick', 'small'].every(function (m) { return !!ptLetterFor(l, 2, m); }); }));

  print('\nthe layouts a night needs');
  show('4 rounds of 10: one sheet (A)', JSON.stringify(ptLayoutsFor(4, 10)) === '["A"]');
  show('6 rounds of 10: two sheets a team (A, B)', JSON.stringify(ptLayoutsFor(6, 10)) === '["A","B"]');
  show('2 rounds of 20: C; 4 rounds of 20: C, D', JSON.stringify(ptLayoutsFor(2, 20)) === '["C"]' && JSON.stringify(ptLayoutsFor(4, 20)) === '["C","D"]');
  show('9 rounds of 10, or 21 a round: paper cannot take it', ptLayoutsFor(9, 10) === null && ptLayoutsFor(2, 21) === null);
  show('round 5 of 10 is on sheet B; round 3 of 20 on D', ptLayoutOfRound(5, 10) === 'B' && ptLayoutOfRound(3, 20) === 'D');

  print('\nprinting a stack: numbers carry on, the "has printed" flag');
  reset({ off: true });
  var r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'], host: 'Sam' });
  show('1 sheet: sheet 1, layout A, a code that checks out', r.status === 200 && r.body.sheets.length === 1 && r.body.sheets[0].no === 1 &&
    ptCheckCode(KEY, VENUE, ptParseCode(r.body.sheets[0].code)) === 'ok', JSON.stringify(r.body).slice(0, 160));
  show('the first print sets the venue\'s "has printed" flag and says so', prefs().paper_printed === true && r.body.first_print === true);
  show('printing does NOT switch photo marking on (the switch stays the venue\'s)', prefs().paper_photo !== true);
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 5, layouts: ['A', 'B'], host: 'Sam' });
  var nos = r.body.sheets.map(function (s) { return s.no + s.layout; }).join(',');
  show('5 more, two sheets a team: sheets 2 to 6, each as A and B', nos === '2A,2B,3A,3B,4A,4B,5A,5B,6A,6B,7A,7B'.split(',').slice(0, 10).join(','), nos);
  show('the counter is now 7, and it is not the first print', prefs().paper_next === 7 && r.body.first_print === false);
  show('the host\'s name is cleaned (no markup) and kept short', (await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'], host: '<b>Sam</b> the ' + 'x'.repeat(80) })).body.host.indexOf('<') < 0);
  DB.vp_venue_settings[0].game_prefs.trivia.paper_next = 999;
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 2, layouts: ['A'] });
  show('after 999 the numbers start again at 1', r.body.sheets.map(function (s) { return s.no; }).join(',') === '999,1' && prefs().paper_next === 2);
  show('no host name: the venue\'s own name comes back for the header', r.body.venue === 'The Mini Bar');
  DB.vp_venue_screen = [{ venue_id: VENUE, logo_url: 'https://cdn.example.test/minibar.png' }];
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'], host: 'Sam' });
  show('the pub\'s own logo (the one its TV shows) and name come back for the footer, host or not (INBOX 384)', r.body.logo_url === 'https://cdn.example.test/minibar.png' && r.body.venue === 'The Mini Bar' && r.body.host === 'Sam', JSON.stringify(r.body).slice(0, 200));
  DB.vp_venue_screen[0].logo_url = 'http://plain.example.test/x.png';
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'] });
  show('a logo that is not https is not handed to the print (its name prints instead)', r.body.logo_url === '');
  delete DB.vp_venue_screen;
  show('a layout pair that is not a night is refused (A with C)', (await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A', 'C'] })).status === 400);
  show('0 sheets, or more than 60 at once, is refused', (await call(handlePaperSheets, { venue_id: VENUE, count: 0, layouts: ['A'] })).status === 400 &&
    (await call(handlePaperSheets, { venue_id: VENUE, count: 61, layouts: ['A'] })).status === 400);
  show('new sheets print in design 3 (INBOX 384), colour in, until a mark is picked (letter T for rounds 1 to 4)', r.body.mark === 'fill' && ptParseCode(r.body.sheets[0].code).letter === 'T' && ptParseCode(r.body.sheets[0].code).design === 3);
  DB.vp_venue_settings[0].game_prefs.trivia.paper_mark = 'tick';
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A', 'B'] });
  show('a venue on ticks prints tick sheets (Y, Z), and each still says its layout', r.body.mark === 'tick' && r.body.sheets.map(function (s) { return ptParseCode(s.code).letter + s.layout + s.mark; }).join(',') === 'YAtick,ZBtick', JSON.stringify(r.body.sheets));
  DB.vp_venue_settings[0].game_prefs.trivia.paper_mark = 'small';
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'] });
  show('design 3 has no separate small box (its colour-in squares ARE small): a venue on "small" prints colour in (T)', ptParseCode(r.body.sheets[0].code).letter === 'T');
  DB.vp_venue_settings[0].game_prefs.trivia.paper_mark = 'crayon';
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['C'] });
  show('a mark that is not one of the three prints colour in (W)', r.body.mark === 'fill' && ptParseCode(r.body.sheets[0].code).letter === 'W');
  delete DB.vp_venue_settings[0].game_prefs.trivia.paper_mark;
  show('the console may save paper_mark, one of fill, tick, small only', JSON.stringify(cleanGamePrefs('trivia', { paper_mark: 'small' })) === '{"paper_mark":"small"}' && JSON.stringify(cleanGamePrefs('trivia', { paper_mark: 'crayon' })) === '{}');
  show('every print is written to the audit trail', DB.vp_admin_audit.filter(function (a) { return a.action === 'paper_sheets_printed'; }).length === 9);
  var st = await call(handlePaperSheetState, { venue_id: VENUE });
  show('sheet-state: the switch is off, the venue has printed', st.body.on === false && st.body.printed === true);

  print('\nthe switch: game_prefs.trivia.paper_photo, OFF unless the venue switches it on');
  show('the console may save paper_photo (a boolean only)', JSON.stringify(cleanGamePrefs('trivia', { paper_photo: true })) === '{"paper_photo":true}' &&
    JSON.stringify(cleanGamePrefs('trivia', { paper_photo: 'yes' })) === '{}');
  show('the console may NOT write the counter or the printed flag', JSON.stringify(cleanGamePrefs('trivia', { paper_next: 1, paper_printed: false, paper_speed: 'keep' })) === '{}');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  show('switch OFF: a sheet cannot join the night', r.status === 409 && r.body.code === 'pt_off');

  print('\na sheet joins the night (switch ON)');
  reset();
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army', round_size: 10 });
  show('sheet 07 joins as Nan\'s Army, the first paper team of the night', r.status === 200 && r.body.state === 'added' && r.body.first_team === true, JSON.stringify(r.body));
  show('no speed bonus choice saved yet: the console asks', r.body.speed_choice === null);
  show('the night is now a photo paper night with 1 team', sess().paper.trivia.photo === true && sess().paper.trivia.teams === 1);
  show('no player row yet: nothing is billed for a name in the lobby', DB.vp_players.length === 0);
  show('the TV hears a paper team arrive (its name only)', (DB.__events || []).some(function (e) { return e.type === 'trivia.paper_team' && e.payload.name === 'Nan\'s Army'; }));
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(8), name: 'Bowls Ladies' });
  show('the second team is not "first" (the pop-up shows once a night)', r.body.state === 'added' && r.body.first_team === false);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'The Nans' });
  show('the same sheet again only renames the team', r.body.state === 'known' && sess().paper.trivia.pt.teams['7'].name === 'The Nans');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(9) });
  show('a new sheet with no name: the phone is asked which team, with tonight\'s list', r.body.state === 'needs_name' && r.body.teams.length === 2);
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7, 'B'), team: '7' });
  // 18 Dec 2026 (paper second sheet, audit S2): a second sheet for a team the host picked answers known + second_sheet,
  // not 'added', so the TV does not announce the same team twice.
  show('sheet 07-B joins team 7 (the second sheet of a long night), as its second sheet, not a new team', r.body.state === 'known' && r.body.second_sheet === true && sess().paper.trivia.pt.teams['7'].sheets.join() === '007A,007B');
  r = await call(handlePaperTeam, { session_id: SESSION, code: ptCodeUrl(ptMakeCode(KEY, OTHER_VENUE, 3, 'A')), name: 'Ring-ins' });
  show('another venue\'s sheet is refused', r.status === 409 && r.body.state === 'other_venue');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(3).slice(0, -8) + 'ABCDEFGH', name: 'Fakes' });
  show('a made-up code is refused', r.status === 409 && r.body.state === 'not_sheet');
  DB.vp_sessions.push({ id: SESSION_OLD, venue_id: VENUE, status: 'finished', created_at: '2026-11-06T08:00:00Z', paper: { trivia: { pt: { used: ['012A'] } } } });
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(12), name: 'Last Week' });
  show('a sheet filled in on another night is refused, with the day it was used', r.status === 409 && r.body.state === 'used' && /Fri 6 Nov/.test(r.body.error), r.body.error);
  for (var k = 20; k < 30; k++) await call(handlePaperTeam, { session_id: SESSION, code: code(k), name: 'T' + k });
  show('no more paper teams than tonight allows (ten, more in the free month)', Object.keys(sess().paper.trivia.pt.teams).length === 10);
  r = await call(handlePaperSpeed, { venue_id: VENUE, choice: 'off' });
  show('the speed bonus answer is remembered for the venue', prefs().paper_speed === 'off');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'The Nans' });
  r = await call(handlePaperSheetState, { venue_id: VENUE, session_id: SESSION });
  show('sheet-state: switch on, the remembered choice, tonight\'s teams', r.body.on === true && r.body.speed_choice === 'off' && r.body.teams.length === 10);

  print('\nmarking a round from the phone');
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  await call(handlePaperTeam, { session_id: SESSION, code: code(8), name: 'Bowls Ladies' });
  startGame(2, 5, 'revealed');
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('round 1 cannot be marked while its questions are still being asked', r.status === 409 && r.body.state === 'early');
  at(10, 'asking');
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('nor while its last question is open', r.status === 409 && r.body.state === 'early');
  at(10, 'revealed');
  var p1 = right(1); p1[2] = (p1[2] + 1) % 4; p1[4] = 'two'; p1[6] = -1;
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(p1), commit: false });
  show('a check (commit:false): right or wrong per question, worked out by the Worker', r.status === 200 && r.body.state === 'read' && r.body.right === 7 &&
    r.body.results[0].right === true && r.body.results[2].right === false && r.body.results[4].right === false && r.body.results[6].right === false, JSON.stringify(r.body).slice(0, 200));
  show('a check writes nothing', DB.vp_trivia_answers.length === 0 && DB.vp_players.length === 0);
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(p1), commit: true });
  show('confirmed: saved, 7 right, 700 points (100 a question, no speed bonus on paper)', r.body.state === 'saved' && r.body.right === 7 && r.body.points === 700);
  show('two boxes and nothing coloured store no answer, so no point', DB.vp_trivia_answers.filter(function (a) { return a.player_id === player('7').id; }).length === 8);
  show('one ordinary player row for the team, named for the team', DB.vp_players.length === 1 && player('7').display_name === 'Nan\'s Army');
  show('BILLING: after round 1 only, the team is NOT yet a counted player (228.3)', player('7').played_at == null);
  show('the room hears 1 of 2 sheets in (counts only, no names, no scores)', (DB.__events || []).filter(function (e) { return e.type === 'trivia.paper_progress'; }).pop().payload.of === 2);
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('a retake before the reveal replaces the round, it does not add to it', r.body.retake === true && r.body.right === 10 &&
    DB.vp_trivia_answers.filter(function (a) { return a.player_id === player('7').id; }).length === 10);
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7, 'B'), picks: picks(right(1)), commit: true });
  show('the rounds 5 to 8 sheet is refused for round 1, in words', r.status === 409 && r.body.state === 'wrong_sheet' && /rounds 5 to 8/.test(r.body.error));
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(30), picks: picks(right(1)), commit: true });
  show('a sheet the lobby never saw: the phone asks which team', r.body.state === 'needs_team');
  r = await call(handlePaperMark, { game_id: GAME, round: 1, no: 8, picks: picks(right(1)), commit: false });
  show('the code would not read: the host types the sheet number and it is marked as that team', r.body.state === 'read' && r.body.name === 'Bowls Ladies');
  r = await call(handlePaperMark, { game_id: GAME, round: 1, no: 31, picks: picks(right(1)), commit: false });
  show('a typed number that is not one of tonight\'s teams is refused (nothing new comes in by typing)', r.status === 409 && r.body.state === 'unknown_sheet');

  print('\nthe reveal waits for every sheet');
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'close' });
  show('Reveal answers is refused while Bowls Ladies\' sheet is not in', r.status === 409 && r.body.state === 'waiting' && r.body.missing.length === 1 && /Bowls Ladies/.test(r.body.error));
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'status' });
  show('status: 1 of 2 in, open', r.body.in === 1 && r.body.of === 2 && r.body.state === 'open');
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'drop', team: '8' });
  show('"A team left early?": dropped teams count as in', r.body.in === 2 && r.body.of === 2);
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'undrop', team: '8' });
  show('and can be put back', r.body.in === 1);
  await call(handlePaperMark, { game_id: GAME, round: 1, no: 8, picks: picks([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), commit: true });
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'close' });
  show('every sheet in: the round closes, with the leaderboard for the TV', r.status === 200 && r.body.state === 'closed' && DB.vp_games[0].config.paper_closed.join() === '1');
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('a closed round is locked: no photo can change it now', r.status === 409 && r.body.state === 'locked');

  print('\nbilling: a team is a player once photographed in two rounds (228.3)');
  at(20, 'revealed');
  await call(handlePaperMark, { game_id: GAME, round: 2, code: code(7), picks: picks(right(2)), commit: true });
  show('round 2 photographed: Nan\'s Army is now a counted player', player('7').played_at != null);
  show('Bowls Ladies (round 1 only so far) is still not counted', player('8').played_at == null);
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Solo' });
  startGame(1, 10, 'revealed');
  await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('a one-round night: counted at its only photo', player('7').played_at != null);

  print('\nthe phones are told nothing about a paper round until it is revealed');
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  startGame(2, 10, 'revealed');
  var PH = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  DB.vp_players.push({ id: PH, session_id: SESSION, token_hash: 'h-tok', display_name: 'Phone', kicked: false });
  DB.vp_trivia_answers.push({ game_id: GAME, question_id: qid(1), player_id: PH, answer_index: 1, is_correct: true, points_awarded: 150, answered_at: '2026-09-19T09:29:00Z' });
  DB.v_vp_trivia_leaderboard = [{ game_id: GAME, player_id: PH, points: 150 }];
  var _sha = sha256Hex; sha256Hex = async function (x) { return 'h-' + x; };
  function score() { globalThis.__vpScoreCache = new Map(); return handlePlayerScore({ url: 'https://w/player/score?game=' + GAME, headers: { get: function (k) { return k === 'X-Player-Token' ? 'tok' : ''; } } }, ENV, json); }
  r = await score();
  show('pens down, sheets still on the tables: a phone gets no total and no right or wrong', r.body.deferred === true && r.body.total === null, JSON.stringify(r.body));
  DB.vp_games[0].config.paper_closed = [1];
  r = await score();
  show('once the host reveals (round closed), the phone gets its score', r.body.total === 150 && !r.body.deferred, JSON.stringify(r.body));
  DB.vp_games[0].config.paper_photo = false; DB.vp_games[0].config.paper_closed = [];
  r = await score();
  show('control: the typed-score paper night is unchanged (answers at the round\'s last question)', r.body.total === 150);
  sha256Hex = _sha;

  print('\n"Scan with your phone"');
  reset();
  r = await call(handlePaperHandoff, { session_id: SESSION });
  var h = /[?&]h=([0-9A-Z]{12})/.exec(r.body.url || '');
  show('a one-use code in the QR address, for this night', !!h && r.body.url.indexOf('/app/trivia/mark?h=') > 0 && r.body.url.indexOf(SESSION) > 0, r.body.url);
  show('the code itself is not kept, only its hash', JSON.stringify(sess().paper).indexOf(h && h[1]) < 0);
  r = await call(handlePaperPhone, { session_id: SESSION, h: h[1] }, '');
  show('the phone swaps it for a pass, signed in as Sam at The Mini Bar', r.status === 200 && /^vpmark\./.test(r.body.token) && r.body.host === 'Sam' && r.body.venue === 'The Mini Bar');
  var TOK = r.body.token;
  show('the pass ends in four hours (the console\'s compliance rule)', r.body.exp - Math.floor(Date.now() / 1000) === 4 * 3600);
  r = await call(handlePaperPhone, { session_id: SESSION, h: h[1] }, '');
  show('the code works once only', r.status === 401);
  var r2 = await call(handlePaperHandoff, { session_id: SESSION });
  NOWMS += 11 * 60 * 1000;
  r = await call(handlePaperPhone, { session_id: SESSION, h: /[?&]h=([0-9A-Z]{12})/.exec(r2.body.url)[1] }, '');
  show('an unused code is dead after ten minutes', r.status === 401);
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  startGame(1, 10, 'revealed');
  var realVerify = verifyHostJwt; verifyHostJwt = async function () { throw httpError(401, 'no host token'); };
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true }, 'Bearer ' + TOK);
  show('the phone\'s pass marks a sheet without the host\'s own sign-in', r.body.state === 'saved', JSON.stringify(r.body));
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'close' }, 'Bearer ' + TOK);
  show('but it cannot reveal: Reveal answers is the bar computer\'s', r.status === 403);
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'drop', team: '7' }, 'Bearer ' + TOK);
  show('nor drop a team', r.status === 403);
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true }, 'Bearer ' + TOK.slice(0, -1) + (TOK.slice(-1) === 'A' ? 'B' : 'A'));
  show('an edited pass is refused', r.status === 401);
  var other = ptMarkToken(KEY, SESSION_OLD, HOST, Math.floor(Date.now() / 1000) + 3600);
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true }, 'Bearer ' + other);
  show('a pass for another night is refused here', r.status === 401);
  NOWMS += 4 * 3600 * 1000;
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true }, 'Bearer ' + TOK);
  show('after four hours the pass is dead', r.status === 401);
  verifyHostJwt = realVerify;
  r = await call(handlePaperNow, { session_id: SESSION });
  show('the phone asks which round is waiting: round 1 photos, 1 of 1 in', r.body.state === 'photos' && r.body.round === 1 && r.body.in === 1 && r.body.of === 1, JSON.stringify(r.body));

  print('\nreview 18 Nov: two writes at once (SHOULD 1, 2)');
  reset();
  r = await call(handlePaperHandoff, { session_id: SESSION });
  var hc = /[?&]h=([0-9A-Z]{12})/.exec(r.body.url)[1];
  var both = await Promise.all([call(handlePaperPhone, { session_id: SESSION, h: hc }, ''), call(handlePaperPhone, { session_id: SESSION, h: hc }, '')]);
  show('SHOULD 1: two phones send the same code at the same moment: exactly one gets a pass', both.filter(function (x) { return x.status === 200 && x.body.token; }).length === 1 &&
    both.filter(function (x) { return x.status === 401; }).length === 1, JSON.stringify(both.map(function (x) { return x.status; })));
  show('and only one sign-in is written to the audit trail', DB.vp_admin_audit.filter(function (a) { return a.action === 'paper_phone_signed_in'; }).length === 1);
  r = await call(handlePaperHandoff, { session_id: SESSION });
  hc = /[?&]h=([0-9A-Z]{12})/.exec(r.body.url)[1];
  SESSION_PATCH_HOOK = function () { otherWrite(function (pp) { pp.trivia.pt.handoff = Object.assign({}, pp.trivia.pt.handoff, { used: true }); }); };
  r = await call(handlePaperPhone, { session_id: SESSION, h: hc }, '');
  show('SHOULD 1: the code spent by another phone between the read and the write: refused, no pass', r.status === 401 && !r.body.token, JSON.stringify(r.body));

  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  startGame(2, 10, 'revealed');
  sess().paper.musical = { set: 'K7Q2MX', cards: [{ no: 1 }] };
  SESSION_PATCH_HOOK = function () { otherWrite(function (pp) { pp.trivia.pt.teams['8'] = { name: 'Bowls Ladies', no: 8, sheets: ['008A'], from_round: 1 }; }); };
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  var tms = sess().paper.trivia.pt.teams;
  show('SHOULD 2: the bar computer adds a team while the phone saves a sheet: the new team is kept', r.body.state === 'saved' && !!tms['8'] && tms['8'].name === 'Bowls Ladies', JSON.stringify(tms));
  show('and the marked team keeps its player row id', !!tms['7'].pid && tms['7'].pid === player('7').id);
  show('and the paper musical cards in the same column are left as they were', sess().paper.musical && sess().paper.musical.set === 'K7Q2MX');
  SESSION_PATCH_HOOK = function () { otherWrite(function (pp) { var t7 = pp.trivia.pt.teams['7']; t7.name = 'The Nans'; }); };
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(9), name: 'Quizzly Bears' });
  tms = sess().paper.trivia.pt.teams;
  show('SHOULD 2: a team added while another write lands: both are kept (the rename and the new team)', r.body.state === 'added' && tms['9'] && tms['9'].name === 'Quizzly Bears' && tms['7'].name === 'The Nans' && !!tms['7'].pid, JSON.stringify(tms));
  SESSION_PATCH_HOOK = function () { otherWrite(function (pp) { pp.trivia.pt.teams['10'] = { name: 'Late Ones', no: 10, sheets: ['010A'], from_round: 1 }; }); };
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'drop', team: '8' });
  var dr = sess().paper.trivia.pt.dropped;
  show('SHOULD 2: a drop while a team is added: the drop and the team both stay', dr && dr['1'] && dr['1'].indexOf('8') >= 0 && !!sess().paper.trivia.pt.teams['10'], JSON.stringify(sess().paper.trivia.pt));
  var par = await Promise.all([call(handlePaperTeam, { session_id: SESSION, code: code(11), name: 'Eleven' }),
    call(handlePaperTeam, { session_id: SESSION, code: code(12), name: 'Twelve' }),
    call(handlePaperMark, { game_id: GAME, round: 1, code: code(9), picks: picks(right(1)), commit: true })]);
  tms = sess().paper.trivia.pt.teams;
  show('SHOULD 2: two teams added and a sheet marked at the same moment: all three writes are there', par.every(function (x) { return x.status === 200; }) && !!tms['11'] && !!tms['12'] && !!tms['9'].pid, JSON.stringify(par.map(function (x) { return x.status + ':' + (x.body.state || x.body.error); })));
  var keep = SESSION_PATCH_HOOK;
  var bump = function () { otherWrite(function (pp) { pp.trivia.pt.n = (pp.trivia.pt.n || 0) + 1; }); SESSION_PATCH_HOOK = bump; };
  SESSION_PATCH_HOOK = bump;
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(13), name: 'Never Lands' });
  SESSION_PATCH_HOOK = null;
  show('somebody writes before every try: the save gives up after six tries and says try again, nothing half written', r.status === 409 && /Try that again/.test(r.body.error) && !sess().paper.trivia.pt.teams['13'], JSON.stringify(r.body));

  print('\nreview 18 Nov: marks after the game ended (SHOULD 3)');
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  startGame(2, 10, 'revealed');
  DB.vp_games[0].status = 'finished';
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('SHOULD 3: the game has ended: a sheet is not saved, and nobody is billed for it', r.status === 409 && r.body.state === 'ended' && DB.vp_trivia_answers.length === 0 && DB.vp_players.length === 0, JSON.stringify(r.body));
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: false });
  show('it can still be read (commit:false), so the host sees what the sheet says', r.status === 200 && r.body.state === 'read');
  DB.vp_games[0].status = 'running';
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  show('control: the same sheet while the game runs is saved', r.body.state === 'saved');

  print('\nreview 18 Nov: team keys are own keys only (SHOULD 4)');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(8), team: 'constructor' });
  show('SHOULD 4: team "constructor" is not a team: the phone is asked for a name', r.body.state === 'needs_name' && !ptHas(sess().paper.trivia.pt.teams, 'constructor'), JSON.stringify(r.body));
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(8), team: 'toString', name: 'Bowls Ladies' });
  var tk = Object.keys(sess().paper.trivia.pt.teams);
  show('team "toString" with a name: a new team keyed by its sheet number, no junk team', r.body.state === 'added' && r.body.team === '8' && tk.indexOf('toString') < 0, JSON.stringify(tk));
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'drop', team: 'constructor' });
  show('dropping team "constructor" is refused: no such team', r.status === 400);
  r = await call(handlePaperRound, { game_id: GAME, round: 1, action: 'drop', team: '__proto__' });
  show('nor "__proto__"', r.status === 400);

  print('\nreview 18 Nov: the word list (SHOULD 5)');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(21), name: 'Quiz Shitheads' });
  show('SHOULD 5: a rude team name is refused with words, and no team is added', r.status === 400 && r.body.state === 'bad_name' && !ptHas(sess().paper.trivia.pt.teams, '21'), JSON.stringify(r.body));
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'FUCKERS' });
  show('a rude rename is refused too, the old name stays', r.status === 400 && sess().paper.trivia.pt.teams['7'].name === 'Nan\'s Army');
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(22), name: 'Dickheads United' });
  show('the same list as the phone join (cleanName gives "Player" for this name too)', r.status === 400 && cleanName('Dickheads United') === 'Player');
  // 11 Dec (break test games SHOULD 5): ordinary names the old substring match caught now pass, on paper and phone alike
  r = await call(handlePaperTeam, { session_id: SESSION, code: code(23), name: 'Dickens Fans' });
  show('an ordinary pub name (Dickens Fans) is a team on paper and on the phone', r.status === 200 && cleanName('Dickens Fans') === 'Dickens Fans', JSON.stringify(r.body));
  show('the phone join is unchanged: a fine name stays, a rude one is "Player"', cleanName('Nan\'s Army') === 'Nan\'s Army' && cleanName('bitchin') === 'Player');
  r = await call(handlePaperSheets, { venue_id: VENUE, count: 1, layouts: ['A'], host: 'Shit Host' });
  show('a rude host name is left off the printed sheets', r.status === 200 && r.body.host === '', JSON.stringify(r.body.host));

  print('\nstarting a paper photo night');
  var SET = '44444444-4444-4444-8444-444444444444';
  function night(rounds, per, extra) {
    reset();
    DB.vp_sessions[0].status = 'lobby';
    DB.vp_question_sets = [{ id: SET, title: 'Set', owner_venue_id: null, visibility: 'library', question_count: 100 }];
    DB.vp_questions = []; DB.vp_asked_questions = []; DB.v_vp_trivia_leaderboard = [];
    for (var i = 1; i <= 100; i++) DB.vp_questions.push({ id: qid(i), set_id: SET, seq: i, question: 'Q' + i, options: ['A', 'B', 'C', 'D'], correct_index: i % 4, points: 100, time_limit_s: 20 });
    sess().paper = { trivia: { photo: true, teams: 1, round_size: per, pt: { teams: { '7': { name: 'Nan', no: 7, sheets: ['007A'], from_round: 1 } } } } };
    return call(handleHostGame, Object.assign({ session_id: SESSION, format: 'trivia', question_set_id: SET, question_count: rounds * per, round_size: per, paper: true, speed_bonus: false }, extra || {}));
  }
  venueInFreeMonth = async function () { return false; };
  checkWeeklyFormatLimit = async function () { return null; };
  stampWeeklyFormat = async function () {};
  r = await night(4, 10);
  var gcfg = (DB.vp_games[DB.vp_games.length - 1] || {}).config || {};
  show('4 rounds of 10 with paper teams in: a photo paper round, answers held, round size 10', r.status === 200 && gcfg.paper_photo === true && gcfg.defer_reveal === true && gcfg.round_size === 10 && JSON.stringify(gcfg.paper_closed) === '[]', JSON.stringify(r.body).slice(0, 160));
  r = await night(9, 10);
  show('9 rounds of 10 (more than two sheets hold) is refused before anything starts', r.status === 400 && r.body.code === 'pt_too_long' && DB.vp_games.length === 0, JSON.stringify(r.body));
  r = await night(5, 20);
  show('5 rounds of 20 is refused the same way', r.status === 400 && r.body.code === 'pt_too_long', JSON.stringify(r.body));
  /* Review games-sun6dec 30 Nov 2026, S1 and S3 (before photo ON): a photo night of ONE round of 20 doubling "the last round"
     doubled questions 11 to 20 and called it Round 2, while every sheet says round 1 of 1. The photo round is the round. */
  r = await night(1, 20, { double_points: true, double_round: 0 });
  gcfg = (DB.vp_games[DB.vp_games.length - 1] || {}).config || {};
  show('one photo round of 20, the last round doubles: all 20 questions, Round 1, from question 1', r.status === 200 && (gcfg.double_seqs || []).length === 20 && gcfg.double_round === 1 && gcfg.double_first_qi === 1, JSON.stringify({ n: (gcfg.double_seqs || []).length, round: gcfg.double_round, first: gcfg.double_first_qi }));
  r = await night(2, 10, { double_points: true, double_round: 0 });
  gcfg = (DB.vp_games[DB.vp_games.length - 1] || {}).config || {};
  show('two photo rounds of 10, the last round doubles: questions 11 to 20, Round 2 (unchanged)', r.status === 200 && (gcfg.double_seqs || []).length === 10 && gcfg.double_round === 2 && gcfg.double_first_qi === 11, JSON.stringify({ n: (gcfg.double_seqs || []).length, round: gcfg.double_round, first: gcfg.double_first_qi }));
  r = await night(2, 10, { double_points: true, double_round: 1 });
  gcfg = (DB.vp_games[DB.vp_games.length - 1] || {}).config || {};
  show('two photo rounds of 10, round 1 doubles: questions 1 to 10', r.status === 200 && (gcfg.double_seqs || []).length === 10 && gcfg.double_round === 1 && gcfg.double_first_qi === 1, JSON.stringify({ n: (gcfg.double_seqs || []).length, round: gcfg.double_round, first: gcfg.double_first_qi }));

  /* Review G2-r9fri 30 Nov 2026, S2 (before photo ON): the photo write path's points_awarded on a double question was held by
     no check (dropping the double stayed green). A doubled question stores 2 x base, and what is stored is what the host saw. */
  print('\nreview G2 S2: a double points question marked from a photo stores double');
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  startGame(1, 10, 'revealed', { double_ids: DB.__ids.slice(0, 3) });
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: false });
  var dblRead = r.body.points;
  r = await call(handlePaperMark, { game_id: GAME, round: 1, code: code(7), picks: picks(right(1)), commit: true });
  var dRows = DB.vp_trivia_answers.filter(function (a) { return a.player_id === player('7').id; });
  var dById = {}; dRows.forEach(function (a) { dById[a.question_id] = a.points_awarded; });
  show('the 3 doubled questions store 200 each, the other 7 store 100', dRows.length === 10 && dById[qid(1)] === 200 && dById[qid(3)] === 200 && dById[qid(4)] === 100 && dById[qid(10)] === 100, JSON.stringify(dById));
  var dSum = dRows.reduce(function (t, a) { return t + a.points_awarded; }, 0);
  show('what is stored (1300) is what the check showed and what the confirm said', dSum === 1300 && dblRead === 1300 && r.body.points === 1300, dSum + ' / ' + dblRead + ' / ' + r.body.points);


  print('\nreview 2, 18 Nov: a trivia reprint on a photo night keeps the paper teams');
  reset();
  await call(handlePaperTeam, { session_id: SESSION, code: code(7), name: 'Nan\'s Army' });
  await call(handlePaperTeam, { session_id: SESSION, code: code(8), name: 'Bowls Ladies' });
  var ptBefore = JSON.stringify(sess().paper.trivia.pt);
  r = await call(handlePaperPrint, { session_id: SESSION, kind: 'trivia', count: 4 });
  var trp = sess().paper.trivia;
  show('a trivia reprint keeps every paper team, the sheets and the version (pt)', r.status === 200 && trp.pt && JSON.stringify(trp.pt) === ptBefore, JSON.stringify(trp).slice(0, 200));
  show('and keeps the night\'s photo switch', trp.photo === true, JSON.stringify(trp).slice(0, 200));
  show('and still writes the print (teams, round size, printed at)', trp.teams >= 4 && trp.round_size === 10 && !!trp.printed_at, JSON.stringify(r.body));
  SESSION_PATCH_HOOK = function () { otherWrite(function (pp) { pp.trivia.pt.teams['9'] = { name: 'Quizzly Bears', no: 9, sheets: ['009A'], from_round: 1 }; }); };
  r = await call(handlePaperPrint, { session_id: SESSION, kind: 'trivia', count: 5 });
  trp = sess().paper.trivia;
  show('a team added while the reprint saves: the team and the reprint are both kept', r.status === 200 && trp.pt.teams['9'] && trp.pt.teams['9'].name === 'Quizzly Bears' && trp.pt.teams['7'] && trp.teams >= 5, JSON.stringify(trp).slice(0, 240));

  /* OPEN TO EVERY VENUE (Dean, 11 Dec 2026, Jobs row 387): the HQ-or-test-venue lock of review G2 M1 is gone. A venue's own
     login switches photo marking on through /host/game-prefs like any other trivia switch; it is still OFF until it does,
     and only a real true turns it on. */
  print('\nphoto marking is open to every venue: a real venue switches it on itself (Dean, 11 Dec 2026, row 387)');
  var _rs = requireStaff;
  requireStaff = async function (env, uid, venueId) { return { id: 'staff-1', role: 'owner', venue_id: venueId, auth_user_id: uid }; };
  function gpReq(method, qs) { return { url: 'https://x.test/host/game-prefs' + (qs || ''), method: method, headers: { get: function (h) { return /authorization/i.test(h) ? AUTH : null; } } }; }
  async function gpPost(body) { BODY = body; try { return await handleGamePrefs(gpReq('POST'), ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
  async function gpGet() { try { return await handleGamePrefs(gpReq('GET', '?venue_id=' + VENUE + '&game=trivia'), ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
  reset({ off: true });
  DB.vp_venue_settings[0].game_prefs.trivia = { end_suspense: true, round_board: false };   // an existing venue's row, saved before photo marking
  DB.vp_platform_admins = [];
  var g0 = await gpGet();
  show('an existing venue\'s saved row reads photo marking OFF (no paper_photo key at all)', g0.status === 200 && g0.body.prefs && g0.body.prefs.paper_photo === undefined && g0.body.prefs.end_suspense === true, JSON.stringify(g0));
  var st0 = await call(handlePaperSheetState, { venue_id: VENUE });
  show('and sheet-state says the switch is off for it', st0.status === 200 && st0.body.on === false, JSON.stringify(st0.body));
  var f1 = await gpPost({ venue_id: VENUE, game: 'trivia', prefs: { paper_photo: true, end_suspense: true, round_board: false } });
  show('a real venue\'s owner (The Mini Bar, no HQ row, not a test venue) switches photo marking on: saved', f1.status === 200 && prefs().paper_photo === true && prefs().end_suspense === true, JSON.stringify(f1));
  var st1 = await call(handlePaperSheetState, { venue_id: VENUE });
  show('and sheet-state now says the switch is on', st1.status === 200 && st1.body.on === true, JSON.stringify(st1.body));
  var f2 = await gpPost({ venue_id: VENUE, game: 'trivia', prefs: { paper_photo: false } });
  show('switching it OFF saves', f2.status === 200 && prefs().paper_photo === false, JSON.stringify(f2));
  var f3 = await gpPost({ venue_id: VENUE, game: 'trivia', prefs: { end_suspense: false, round_board: true } });
  show('the other trivia switches save as before and leave it OFF', f3.status === 200 && prefs().end_suspense === false && prefs().round_board === true && prefs().paper_photo === false, JSON.stringify(f3));
  var f4 = await gpPost({ venue_id: VENUE, game: 'trivia', prefs: { paper_photo: 'true' } });
  show('a string "true" is dropped, never read as on', f4.status === 400 && prefs().paper_photo === false, JSON.stringify(f4));
  DB.vp_venues[0].slug = 'contest-hotel'; DB.vp_venues[0].name = 'The Contest Hotel';
  var f5 = await gpPost({ venue_id: VENUE, game: 'trivia', prefs: { paper_photo: true } });
  show('any other real venue (The Contest Hotel) switches it on too', f5.status === 200 && prefs().paper_photo === true, JSON.stringify(f5));
  show('the Worker no longer has the lock (no ptMaySwitchOn, no pt_not_open refusal)', !/function ptMaySwitchOn\(|code: 'pt_not_open'/.test(SRC));
  requireStaff = _rs;

  if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper trivia photo: ' + bad + ' failed'); }
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('ERROR ' + (e && e.stack || e)); bad++; });
