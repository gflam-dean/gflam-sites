/* NO WORKER ROUTE KEEPS A PICTURE IT IS SENT, RUN (privacy review 18 Nov 2026, FIX FIRST 1, the Worker half).

   The phone half (tools/test-paper-photo-no-upload.js) proves the marking phone never sends the photo. This is the belt to that
   brace: if a phone (an old copy, a changed page, someone with the address) DID send a picture to the paper routes, the REAL
   Worker (venueplay-game.js through tools/rig-game-worker.js) keeps none of it. Every paper route the marking phone uses is
   called with the fields it needs PLUS an image: a JPEG data: URL under "image" and "photo", pixel bytes under "pixels", and a
   picture hidden inside each pick. Afterwards not one byte of it is anywhere: not in the session's paper column, the players,
   the answers, the audit trail, the TV events, or any reply. The routes still did their job (a team added, a sheet marked),
   so the look is not blind, and a control write of the same marker shows the scan finds it when it IS kept.

   Added 18 Nov (review 1 of the tests): a rename AFTER the sheet was marked, which is the one path that also writes the team's
   player row (vp_players), sent a picture under image, photo, avatar and picture: the player row is renamed and holds nothing
   image-like. The run ends with a synchronous throw when any check failed (drainMicrotasks first), so jsc exits 3 on a failure.

   Run: jsc tools/test-paper-photo-worker-no-image.js   (from the repo root) */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var GAME = '77777777-7777-4777-8777-777777777777';
ENV.PAPER_CARD_KEY = 'unit-test-key';
var KEY = pvKey(ENV);
var AUTH = 'Bearer host-jwt';
function req() { return { url: 'https://x.test/', method: 'POST', headers: { get: function (h) { return /authorization/i.test(h) ? AUTH : null; } } }; }
async function call(fn, body) { BODY = body; try { return await fn(req(), ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function qid(i) { return 'aaaaaaaa-aaaa-4aaa-8aaa-' + ('000000000000' + i).slice(-12); }
function code(no) { return ptCodeUrl(ptMakeCode(KEY, VENUE, no, 'A')); }

// the picture: a marker that cannot occur by chance in anything the Worker writes
var MARK = 'Q0xBVURFLVBIT1RPLU1BUktFUi1EQVRBLTE4Tk9W';
var DATAURL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ' + MARK + 'AAAQABAAD';
var PIXELS = []; for (var i = 0; i < 400; i++) PIXELS.push((i * 37 + 211) & 255);
var PIXRUN = PIXELS.slice(0, 24).join(',');
var FINISHED = false;
function withPhoto(b) { return Object.assign({ image: DATAURL, photo: DATAURL, pixels: PIXELS, blob: { type: 'image/jpeg', data: DATAURL } }, b); }

function world() {
  var qs = [], ids = [], seqs = [];
  for (var i = 1; i <= 20; i++) { qs.push({ id: qid(i), correct_index: i % 4 }); ids.push(qid(i)); seqs.push(i); }
  DB = {
    vp_sessions: [{ id: SESSION, venue_id: VENUE, join_code: 'ABCDEF', status: 'running', plan_cap_at_start: 0, paper: null, created_at: '2026-11-13T08:00:00Z' }],
    vp_venues: [{ id: VENUE, name: 'The Mini Bar', slug: 'the-mini-bar', timezone: 'Australia/Brisbane', status: 'active' }],
    vp_venue_settings: [{ venue_id: VENUE, game_prefs: { trivia: { paper_photo: true } } }],
    vp_venue_staff: [{ id: 'staff-1', display_name: 'Sam' }],
    vp_players: [], vp_games: [], vp_trivia_games: [], vp_trivia_answers: [], vp_questions: qs, vp_admin_audit: []
  };
  DB.__ids = ids; DB.__seqs = seqs;
}
function startGame() {
  DB.vp_games = [{ id: GAME, session_id: SESSION, seq: 1, format: 'trivia', status: 'running', config: { question_ids: DB.__ids.slice(0, 20),
    question_seqs: DB.__seqs.slice(0, 20), round_size: 10, defer_reveal: true, paper_photo: true, paper_closed: [], base_points: 100 } }];
  DB.vp_trivia_games = [{ game_id: GAME, current_seq: 10, phase: 'revealed' }];
}
// every place the Worker could have kept it: the whole fake database, the TV events, and the replies
var REPLIES = [];
function everything() { return JSON.stringify(DB) + JSON.stringify(REPLIES); }
function leaked() {
  var s = everything(), why = [];
  if (s.indexOf(MARK) >= 0) why.push('the data: URL');
  if (/data:image/i.test(s)) why.push('a data:image');
  if (s.indexOf(PIXRUN) >= 0) why.push('the pixel bytes');
  if (/"(image|pixels|blob|crop)"\s*:/.test(s) || /"photo"\s*:\s*[^tf\s]/.test(s)) why.push('an image key');   // paper.trivia.photo is the night's true/false flag
  return why;
}
function where() {
  var out = [];
  Object.keys(DB).forEach(function (t) { var s = JSON.stringify(DB[t]); if (s && (s.indexOf(MARK) >= 0 || s.indexOf(PIXRUN) >= 0 || /"(image|pixels|blob|crop)"\s*:/.test(s) || /"photo"\s*:\s*[^tf\s]/.test(s))) out.push(t); });
  if (JSON.stringify(REPLIES).indexOf(MARK) >= 0) out.push('a reply');
  return out.join(', ');
}

(async function () {
  print('\nthe paper routes, each sent a picture it did not ask for');
  world();
  var r = await call(handlePaperTeam, withPhoto({ session_id: SESSION, code: code(7), round: 1, name: 'Nan\'s Army', round_size: 10 }));
  REPLIES.push(r.body);
  show('/host/paper/team with an image attached: the team is still added', r.status === 200 && r.body.state === 'added', JSON.stringify(r.body).slice(0, 160));
  r = await call(handlePaperTeam, withPhoto({ session_id: SESSION, code: code(7), round: 1, name: 'The Nans' }));
  REPLIES.push(r.body);
  show('and a rename of the same sheet, image attached, still renames', r.body.state === 'known' && DB.vp_sessions[0].paper.trivia.pt.teams['7'].name === 'The Nans', JSON.stringify(r.body).slice(0, 160));
  startGame();
  var picks = []; for (var q = 1; q <= 10; q++) picks.push({ q: q, pick: q % 4, crop: DATAURL, pixels: PIXELS.slice(0, 64) });
  r = await call(handlePaperMark, withPhoto({ game_id: GAME, round: 1, code: code(7), picks: picks, commit: false }));
  REPLIES.push(r.body);
  show('/host/paper/mark (check only) with an image and a picture in every pick: it reads the marks', r.status === 200 && r.body.state === 'read' && r.body.right === 10, JSON.stringify(r.body).slice(0, 160));
  r = await call(handlePaperMark, withPhoto({ game_id: GAME, round: 1, code: code(7), picks: picks, commit: true }));
  REPLIES.push(r.body);
  show('/host/paper/mark (save) the same: the marks are saved', r.status === 200 && r.body.state === 'saved' && DB.vp_trivia_answers.length === 10, JSON.stringify(r.body).slice(0, 160));
  r = await call(handlePaperMark, withPhoto({ game_id: GAME, round: 1, no: 7, picks: picks, commit: true }));
  REPLIES.push(r.body);
  show('a typed sheet number (the code would not read), image attached: saved as a retake', r.status === 200 && r.body.state === 'saved' && r.body.retake === true, JSON.stringify(r.body).slice(0, 160));
  var team = DB.vp_sessions[0].paper.trivia.pt.teams['7'], pid = team && team.pid;
  r = await call(handlePaperTeam, withPhoto({ session_id: SESSION, code: code(7), round: 1, name: 'Nan Squad', avatar: DATAURL, picture: DATAURL, avatar_url: DATAURL }));
  REPLIES.push(r.body);
  var prow = DB.vp_players.filter(function (p) { return p.id === pid; })[0];
  show('a rename AFTER the sheet was marked, image attached: the team and its player row are both renamed (the one path that writes vp_players)',
    !!pid && r.body.state === 'known' && team && DB.vp_sessions[0].paper.trivia.pt.teams['7'].name === 'Nan Squad' && !!prow && prow.display_name === 'Nan Squad',
    'pid ' + pid + ', ' + JSON.stringify(r.body).slice(0, 120) + ', row ' + JSON.stringify(prow || null).slice(0, 120));
  show('and that player row holds nothing image-like: no data: URL, base64, pixel bytes, or an image, photo, avatar or picture value',
    !!prow && !/data:|base64|Q0xBVURF/i.test(JSON.stringify(prow)) && JSON.stringify(prow).indexOf(PIXRUN) < 0 &&
    Object.keys(prow).every(function (k) { return !/image|photo|avatar|picture|pixel|blob/i.test(k) || prow[k] == null || prow[k] === '' || prow[k] === false; }),
    JSON.stringify(prow || null).slice(0, 200));
  show('an audit row was written for the marking (so the audit trail was looked at, not skipped)', DB.vp_admin_audit.some(function (a) { return a.action === 'paper_sheet_marked'; }));
  show('the TV events were written (so they were looked at too)', (DB.__events || []).length >= 2);

  print('\nwhere the picture went');
  var w = leaked();
  show('not one byte of it kept anywhere: paper column, players, answers, audit, TV events or a reply', w.length === 0, w.join(', ') + ' in ' + where());
  var s = DB.vp_sessions[0].paper.trivia.pt.teams['7'];
  show('the paper team holds its name, number, sheets and times only', Object.keys(s).every(function (k) { return ['name', 'no', 'sheets', 'from_round', 'at', 'pid'].indexOf(k) >= 0; }), Object.keys(s).join());
  show('each answer row is the ordinary answer columns only', DB.vp_trivia_answers.every(function (a) { return Object.keys(a).sort().join() === 'answer_index,answered_at,game_id,id,is_correct,player_id,points_awarded,question_id'; }),
    DB.vp_trivia_answers[0] && Object.keys(DB.vp_trivia_answers[0]).sort().join());

  print('\nthe look itself can see a picture when one is kept (control)');
  DB.vp_admin_audit.push({ action: 'control', detail: { image: DATAURL } });
  show('a data: URL written into the audit trail is found', leaked().length > 0);
  DB.vp_admin_audit.pop();
  DB.vp_sessions[0].paper.trivia.pt.teams['7'].px = PIXELS;
  show('pixel bytes written into the paper column are found', leaked().indexOf('the pixel bytes') >= 0);
  delete DB.vp_sessions[0].paper.trivia.pt.teams['7'].px;
  show('and with both taken out again, clean', leaked().length === 0);

  if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper photo worker no image: ' + bad + ' failed'); }
  FINISHED = true;
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('ERROR ' + (e && e.stack || e)); bad++; throw e; });
/* jsc exits 0 on a rejected promise: run every microtask now, then throw at the top level on any failure (jsc exits 3). */
if (typeof drainMicrotasks === 'function') drainMicrotasks();
if (bad || !FINISHED) throw new Error('paper photo worker no image: FAILED (' + bad + ' failed' + (FINISHED ? '' : ', the run never finished') + ')');
