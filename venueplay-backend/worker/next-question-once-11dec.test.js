/* NEXT QUESTION COUNTS ONCE (break test 11 Dec 2026 on TEST, builds/break-test-live-11dec/RESULTS.md row G2).

   Two "next question" requests a moment apart (a double tap, two consoles, a retry after a lost reply) BOTH advanced:
   question seq 2 was opened and at once replaced by seq 4, and got 0 answers. The console sent only game_id, so the
   Worker could not tell a repeat from a real next. Now the console sends from_seq (the qseq it is leaving) and the Worker
   advances only while that is still current; a repeat changes nothing and is answered with the question that IS current
   (stale:true). A console with no from_seq is served as before.

   The REAL game Worker (tools/rig-game-worker.js), three ways the database can answer:
     A. migration 261 run: vp_host_question_from + vp_host_question, modelled on the SQL (the lock-then-compare is the
        database's; here the model holds the row the same way: compare with from_seq, then advance)
     B. 261 not run: PostgREST 404 for the new name; the Worker's read guard in front of the old function
     C. migration 73 not run either: the many-trip path (its PATCH filters on the from_seq it checked)
   then the console's nextQuestion (lifted from trivia/host.html) and the 261 file itself.
   Red on c22221ccb (the second Next advanced again), green after.
   Run from the repo root:  jsc venueplay-backend/worker/next-question-once-11dec.test.js */
load('tools/rig-game-worker.js');

var GAME = '0b000000-0000-4000-8000-000000000001', SESS = '0c000000-0000-4000-8000-000000000001';
var SET = '0d000000-0000-4000-8000-000000000001';
var ORDER = [2, 4, 9, 8, 10, 11, 12, 13, 14];
DB.vp_games = [{ id: GAME, session_id: SESS, status: 'running', format: 'trivia', config: { question_seqs: ORDER.slice(), time_limit_s: 20 } }];
DB.vp_trivia_games = [{ game_id: GAME, question_set_id: SET, current_seq: 0, phase: 'idle', question_ends_at: null }];
DB.vp_sessions = [{ id: SESS, venue_id: VENUE, status: 'live', state_version: 1 }];
DB.vp_questions = ORDER.map(function (s) { return { id: 'q' + s, set_id: SET, seq: s, question: 'Question ' + s, options: ['A', 'B', 'C', 'D'], correct_index: s % 4, time_limit_s: 20, points: 1, image_url: null }; });
function tg() { return DB.vp_trivia_games[0]; }

/* The RPCs as the database answers them (mode A and B). vp_host_question: next by position, compare-and-set on its own
   read, as migration 73. vp_host_question_from: as migration 261 (absent in mode B). Every advance is counted. */
var MODE = 'A', ADVANCES = [], RPCS = [];
var rigFetch = fetch;
function advanceModel() {
  var t = tg(), cur = t.current_seq || 0, pos = ORDER.indexOf(cur) + 1;
  if (pos >= ORDER.length) return { status: 'done' };
  var q = DB.vp_questions.filter(function (x) { return x.seq === ORDER[pos]; })[0];
  t.current_seq = q.seq; t.phase = 'asking'; t.question_ends_at = new Date(Date.now() + 20000).toISOString();
  ADVANCES.push(q.seq);
  var nx = pos + 1 < ORDER.length ? DB.vp_questions.filter(function (x) { return x.seq === ORDER[pos + 1]; })[0] : null;
  return { status: 'ok', qseq: q.seq, qi: pos + 1, qtotal: ORDER.length, text: q.question, options: q.options, correct_index: q.correct_index,
           ends_at: t.question_ends_at, secs: 20, image_url: null, next_preview: nx ? { qseq: nx.seq, text: nx.question, options: nx.options, correct_index: nx.correct_index } : null };
}
fetch = async function (url, opts) {
  var u = String(url), m = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(u);
  if (m && MODE !== 'C') {
    var args = JSON.parse(opts.body); RPCS.push(m[1] + ('p_from_seq' in args ? '(' + args.p_from_seq + ')' : ''));
    if (m[1] === 'vp_host_question') return resp(200, advanceModel());
    if (m[1] === 'vp_host_question_from') {
      if (MODE === 'B') return resp(404, { code: 'PGRST202', message: 'Could not find the function public.vp_host_question_from' });
      if (MODE === 'B500') return resp(500, { code: 'P0001', message: 'boom' });
      if (MODE === 'B403') return resp(403, { code: '42501', message: 'permission denied for function vp_host_question_from' });
      if ((tg().current_seq || 0) !== args.p_from_seq) return resp(200, { status: 'stale', current_seq: tg().current_seq || 0, phase: tg().phase });
      return resp(200, advanceModel());
    }
    if (m[1] === 'vp_emit_event') return resp(200, 1);
  }
  return rigFetch(url, opts);
};

function post(body) {
  BODY = body; var out = null;
  handleHostQuestion({ headers: { get: function () { return null; } } }, ENV, json).then(function (r) { out = r; }, function (e) { out = { status: e.status || 'threw', body: { error: String(e && e.message) } }; });
  for (var i = 0; i < 60; i++) drainMicrotasks();
  return out;
}
function s(o) { return JSON.stringify(o); }

/* ------------------------------------------------------------ A. migration 261 run */
print('== A. vp_host_question_from in place ==');
var a1 = post({ game_id: GAME, from_seq: 0 });
var a2 = post({ game_id: GAME, from_seq: 0 });
show('A: the first Next (from 0) opens question seq 2', a1.status === 200 && a1.body.qseq === 2 && !a1.body.stale, s(a1));
show('A: the same Next again (from 0, a double tap) does NOT advance: one advance, current_seq still 2', s(ADVANCES) === '[2]' && tg().current_seq === 2, s(ADVANCES) + ' cur ' + tg().current_seq);
show('A: the repeat is answered 200 stale:true with the question that is current (seq 2, asking, its text and answer)',
     a2.status === 200 && a2.body.stale === true && a2.body.qseq === 2 && a2.body.qi === 1 && a2.body.phase === 'asking' && a2.body.text === 'Question 2' && a2.body.correct_index === 2 && a2.body.qtotal === ORDER.length, s(a2));
show('A: the repeat carries the next question to read (seq 4) and the deadline the room has', a2.body.next_preview && a2.body.next_preview.qseq === 4 && a2.body.ends_at === tg().question_ends_at, s(a2.body.next_preview));
show('A: the Worker asked vp_host_question_from with the from_seq both times', s(RPCS) === s(['vp_host_question_from(0)', 'vp_host_question_from(0)']), s(RPCS));
var a3 = post({ game_id: GAME, from_seq: 2 });
show('A: a real second Next a moment later (from 2, after the first completed) still advances, to seq 4', a3.status === 200 && a3.body.qseq === 4 && !a3.body.stale && s(ADVANCES) === '[2,4]', s(a3));
RPCS = [];
var a4 = post({ game_id: GAME });
show('A: an older console with no from_seq still works as today (the old function, advances to seq 9)', a4.status === 200 && a4.body.qseq === 9 && s(RPCS) === s(['vp_host_question']), s(a4) + ' ' + s(RPCS));
var a5 = post({ game_id: GAME, from_seq: 'x' });
show('A: a from_seq that is not a whole number is refused 400 and moves nothing', a5.status === 400 && tg().current_seq === 9, s(a5));
tg().phase = 'revealed';
var a6 = post({ game_id: GAME, from_seq: 4 });
show('A: a stale Next while the current question is revealed: stale:true, phase revealed, seq 9, nothing moves', a6.status === 200 && a6.body.stale === true && a6.body.phase === 'revealed' && a6.body.qseq === 9 && tg().current_seq === 9, s(a6));
tg().phase = 'asking';
/* Review 11 Dec S2: the stale reply carries correct_index, so a login that is not staff at THIS game's venue must be
   refused before anything is read back (requireStaff in hostQuestionNow), even though 261's stale word comes before it. */
var OTHER = '33333333-3333-4333-8333-333333333333', realStaff = requireStaff, realJwt = verifyHostJwt, staffAsked = [];
requireStaff = async function (env, uid, venueId) { staffAsked.push(uid); if (uid !== HOST) throw httpError(403, 'Not authorised: you are not staff at this venue'); return realStaff(env, uid, venueId); };
verifyHostJwt = async function () { return OTHER; };
var a7 = post({ game_id: GAME, from_seq: 999 });
verifyHostJwt = realJwt;
show('A: a login from another venue sending a stale from_seq is refused 403: no question, no correct_index, nothing moves',
     a7.status === 403 && !('correct_index' in (a7.body || {})) && !('text' in (a7.body || {})) && staffAsked.indexOf(OTHER) >= 0 && tg().current_seq === 9, s(a7));
requireStaff = realStaff;

/* ------------------------------------------------------------ B. 261 not run yet */
print('== B. vp_host_question_from not there (PostgREST 404): the read guard ==');
MODE = 'B'; RPCS = []; ADVANCES = [];
var b1 = post({ game_id: GAME, from_seq: 9 });
var b2 = post({ game_id: GAME, from_seq: 9 });
show('B: the first Next (from 9) opens seq 8 through the old function', b1.status === 200 && b1.body.qseq === 8 && !b1.body.stale, s(b1));
show('B: the double Next does NOT advance (one advance, current_seq 8) and is answered stale with seq 8', s(ADVANCES) === '[8]' && tg().current_seq === 8 && b2.body.stale === true && b2.body.qseq === 8, s(ADVANCES) + ' ' + s(b2));
show('B: the new name is asked once, then not again inside five minutes', s(RPCS) === s(['vp_host_question_from(9)', 'vp_host_question']), s(RPCS));
var b3 = post({ game_id: GAME, from_seq: 8 });
show('B: a real second Next still advances (seq 10)', b3.body.qseq === 10 && s(ADVANCES) === '[8,10]', s(b3));
NOWMS += 300001; RPCS = [];
var b4 = post({ game_id: GAME, from_seq: 10 });
show('B: after five minutes the new name is asked again (261 may have been run since)', RPCS[0] === 'vp_host_question_from(10)' && b4.body.qseq === 11, s(RPCS) + ' ' + s(b4));

/* Review 11 Dec S1: a BROKEN 261 (a lost grant 403, an error inside it 500), not only a missing one, never stops Next. */
MODE = 'B500'; RPCS = []; ADVANCES = []; NOWMS += 300001;
var e1 = post({ game_id: GAME, from_seq: 11 });
var e2 = post({ game_id: GAME, from_seq: 11 });
show('B: vp_host_question_from answering 500: Next still works through the read guard and the old function (seq 12), the double is stale',
     e1.status === 200 && e1.body.qseq === 12 && e2.body.stale === true && e2.body.qseq === 12 && s(ADVANCES) === '[12]' && s(RPCS) === s(['vp_host_question_from(11)', 'vp_host_question']), s(e1) + ' ' + s(e2) + ' ' + s(RPCS));
MODE = 'B403'; RPCS = []; NOWMS += 300001;
var e3 = post({ game_id: GAME, from_seq: 12 });
show('B: vp_host_question_from answering 403 (the grant lost): Next still advances (seq 13)', e3.status === 200 && e3.body.qseq === 13 && s(ADVANCES) === '[12,13]', s(e3));
tg().current_seq = 11; tg().phase = 'asking';   // back where C starts

/* ------------------------------------------------------------ C. the many-trip path */
print('== C. migration 73 not there either: the many-trip path ==');
MODE = 'C'; DB.__events = [];
var c1 = post({ game_id: GAME, from_seq: 11 });
var c2 = post({ game_id: GAME, from_seq: 11 });
show('C: the first Next (from 11) opens seq 12 and broadcasts it once', c1.status === 200 && c1.body.qseq === 12 && DB.__events.length === 1, s(c1) + ' ' + s(DB.__events));
show('C: the double Next does NOT advance or broadcast; answered stale with seq 12', tg().current_seq === 12 && DB.__events.length === 1 && c2.body.stale === true && c2.body.qseq === 12 && c2.body.text === 'Question 12', s(c2));
var c3 = post({ game_id: GAME, from_seq: 12 });
show('C: a real second Next still advances (seq 13)', c3.body.qseq === 13 && DB.__events.length === 2, s(c3));
var c4 = post({ game_id: GAME });
show('C: an older console with no from_seq still advances (seq 14)', c4.body.qseq === 14 && tg().current_seq === 14, s(c4));
tg().current_seq = 0; tg().phase = 'idle';
var c5 = post({ game_id: GAME, from_seq: 13 });
show('C: a stale Next on a game with nothing asked yet: stale:true, qseq 0, nothing moves', c5.status === 200 && c5.body.stale === true && c5.body.qseq === 0 && tg().current_seq === 0, s(c5));

/* ------------------------------------------------------------ D. the console */
print('== D. the console sends from_seq and catches up on a stale reply ==');
var HOSTP = readFile('venueplay/app/trivia/host.html');
function liftH(name) {
  var i = HOSTP.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in trivia/host.html - a test that cannot find its subject cannot fail');
  var d = 0, k = HOSTP.indexOf('{', i);
  do { if (HOSTP[k] === '{') d++; else if (HOSTP[k] === '}') d--; k++; } while (d > 0 && k < HOSTP.length);
  return HOSTP.slice(i, k) + '\n';
}
var CON = { sent: [], bcast: [], calls: [], reply: null };
var conApi = (new Function('CON',
  'var G={ gameId:"g1", busy:false, current:null, status:"ready", qtotal:9, board:[] };\n' +
  'function introDue(){ return false; } function clearErrForAction(){} function clearTick(){} function renderRun(){ CON.calls.push("renderRun"); } function renderConsole(){ CON.calls.push("renderConsole"); }\n' +
  'function saveTrivia(){} function scheduleAutoReveal(){} function finish(){ CON.calls.push("finish"); } function hostError(m){ CON.calls.push("error:"+m); } function updateLive(){} function remainingSecs(){ return 10; }\n' +
  'function isDouble(){ return false; } function dRound(){ return 0; } function tvCountdown(){ return false; } function rebuildBoard(){ CON.calls.push("rebuildBoard"); }\n' +
  'function bcast(m){ CON.bcast.push(m); } function setInterval(){ return 1; } function clearTimeout(){}\n' +
  'function apiPost(path, body){ CON.sent.push({ path:path, body:body }); return Promise.resolve(CON.reply); }\n' +
  liftH('nextQuestion') + liftH('catchUpQuestion') +
  'return { G:G, next:function(){ nextQuestion(); } };'))(CON);
function tap(reply) { CON.reply = reply; CON.bcast = []; CON.calls = []; conApi.next(); for (var i = 0; i < 20; i++) drainMicrotasks(); return CON.sent[CON.sent.length - 1]; }
var G = conApi.G;
var d1 = tap({ qseq: 2, qi: 1, qtotal: 9, text: 'Q2', options: ['a', 'b'], correct_index: 1, ends_at: '2026-09-19T09:30:20.000Z', secs: 20 });
show('D: the first Next of a game sends from_seq 0 with the game_id', d1.path === '/host/question' && d1.body.game_id === 'g1' && d1.body.from_seq === 0, s(d1));
show('D: and shows and sends question 2 as before', G.current && G.current.qseq === 2 && G.status === 'question' && CON.bcast.length === 1 && CON.bcast[0].t === 'question', s(CON.bcast));
var d2 = tap({ stale: true, phase: 'asking', qseq: 4, qi: 2, qtotal: 9, text: 'Q4', options: ['a', 'b'], correct_index: 0, ends_at: '2026-09-19T09:30:20.000Z', secs: 20 });
show('D: the next Next sends from_seq 2 (the question it is leaving)', d2.body.from_seq === 2, s(d2));
show('D: stale, the current question still open: shown here and sent again with its own qseq (phones keep answers by qseq)', G.current.qseq === 4 && G.status === 'question' && CON.bcast.length === 1 && CON.bcast[0].qseq === 4, s(CON.bcast));
tap({ stale: true, phase: 'revealed', qseq: 9, qi: 3, qtotal: 9, text: 'Q9', options: ['a', 'b'], correct_index: 1, ends_at: null, secs: 20 });
show('D: stale, the current question already revealed: this console catches up (reveal, its answer, the board) and sends NOTHING',
     G.current.qseq === 9 && G.current.correctIndex === 1 && G.status === 'reveal' && CON.bcast.length === 0 && CON.calls.indexOf('rebuildBoard') >= 0, s(G.current) + ' ' + s(CON.calls));
var d4 = tap({ stale: true, phase: 'idle', qseq: 0 });
show('D: stale with nothing asked yet: between questions, nothing sent, and the next tap leaves from 0', G.current === null && G.status === 'ready' && CON.bcast.length === 0 && d4.body.from_seq === 9, s(d4));
var d5 = tap({ done: true });
show('D: done still finishes the round, from_seq 0 after the catch-up', CON.calls.indexOf('finish') >= 0 && d5.body.from_seq === 0, s(d5) + ' ' + s(CON.calls));

/* ------------------------------------------------------------ E. the migration file */
print('== E. migration 261 ==');
var SQL = readFile('venueplay-backend/supabase/venueplay-261-next-question-once.sql');
var CODE = SQL.split('\n').filter(function (l) { return !/^\s*--/.test(l); }).join('\n');
show('261: locks the trivia row ONLY while current_seq is still p_from_seq (for update), else stale with nothing changed',
     /perform 1 from public\.vp_trivia_games t\s+where t\.game_id = p_game_id and coalesce\(t\.current_seq, 0\) = coalesce\(p_from_seq, 0\)\s+for update;\s+if not found then/.test(CODE) &&
     /return jsonb_build_object\('status', 'stale', 'current_seq', v_cur, 'phase', v_phase\);/.test(CODE));
show('261: the advance itself is the existing vp_host_question, in the same call; no update, delete, drop or truncate of its own',
     (CODE.match(/return public\.vp_host_question\(p_game_id, p_auth_user_id\);/g) || []).length === 2 && !/\b(update|delete|drop|truncate|insert)\b/i.test(CODE.replace(/for update/g, '')));
show('261: service_role only (revoked from public, anon, authenticated), search_path public, pg_temp, PostgREST told to reload, the staging guard first',
     /revoke all on function public\.vp_host_question_from\(uuid, uuid, int\) from public, anon, authenticated;/.test(CODE) &&
     /grant execute on function public\.vp_host_question_from\(uuid, uuid, int\) to service_role;/.test(CODE) &&
     /security definer\s+set search_path = public, pg_temp\s+as \$\$/.test(CODE) && /notify pgrst, 'reload schema';/.test(CODE) &&
     SQL.indexOf('-- VP-STAGING-GUARD-BEGIN') > 0 && SQL.indexOf('-- VP-STAGING-GUARD-END') < SQL.indexOf('create or replace function'));

print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
if (bad) throw new Error(bad + ' failed');
