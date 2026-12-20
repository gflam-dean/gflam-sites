/* A RATING KEEPS ITS PLAYER'S ID (migration 265, Dean d25, 21 Dec 2026), AND THE 90-DAY PURGE TAKES IT BACK OFF.
   The save already existed (handleFeedback keeps vp_players.id on vp_game_feedback, fail-soft, from the 14 Dec port); this suite
   runs the REAL handleFeedback and sweepRetention out of the shipped game Worker with stubbed database calls and proves:
     - a token whose session is at the venue named, opened tonight, and is the rating's session: the id is stored;
     - a token from another venue, no token, a dead token, a failed session read, a host rating: no id, and never an error;
     - the column missing (migration 265 not run): the rating is kept without the id (the Worker works before the migration);
     - a second tap is stored as a second row, exactly as before (no one-rating-per-player rule exists: the decision d25 asks for
       the id only);
     - NO date of birth, mobile or email ever goes on the rating row;
     - the nightly sweep nulls the id on a closed venue's ratings and rating notes, only for the venues it already selects, skips
       before 265, and stamps nobody while an id is left.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-ratings-player-id-21dec.js */
var src = readFile('venueplay-backend/worker/venueplay-game.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
function J(o, st) { return { status: st || 200, body: o }; }
var V1 = '00000000-0000-4000-8000-0000000000a1', V2 = '00000000-0000-4000-8000-0000000000b2';
var S1 = '00000000-0000-4000-8000-0000000005a1', S2 = '00000000-0000-4000-8000-0000000005b2';
var P1 = '00000000-0000-4000-8000-0000000009a1';
var NOW = Date.now();
var inserts, SESSIONS, TOKEN, SESSION_READ_FAILS, NO_COLUMN;
function arm() {
  inserts = [];
  SESSIONS = {}; SESSIONS[S1] = { venue_id: V1, created_at: new Date(NOW - 3600e3).toISOString() };
  SESSIONS[S2] = { venue_id: V2, created_at: new Date(NOW - 3600e3).toISOString() };
  TOKEN = { id: P1, session_id: S1 }; SESSION_READ_FAILS = false; NO_COLUMN = false;
}
readJson = function (req) { return Promise.resolve(req.body); };
abuseIpHash = function () { return Promise.resolve(null); };
rateLimit = function () { return Promise.resolve({ ok: true }); };
venueByCode = function () { return Promise.resolve(V1); };
verifyPlayerToken = function () { return Promise.resolve(TOKEN); };
sbGet = function (env, table, q) {
  if (table === 'vp_sessions') {
    var m = /^id=eq\.([^&]+)/.exec(q);
    if (m) {
      if (SESSION_READ_FAILS) return Promise.reject(new Error('boom'));
      var s = SESSIONS[decodeURIComponent(m[1])]; return Promise.resolve(s ? [s] : []);
    }
    return Promise.resolve([{ id: S1, venue_id: V1 }]);   // the live session of the code
  }
  return Promise.resolve([]);
};
var seq = 0;
sbInsert = function (env, table, row) {
  if (NO_COLUMN && 'player_id' in row) { var e = new Error('400'); e.dbDetail = "PGRST204 Could not find the 'player_id' column of 'vp_game_feedback'"; return Promise.reject(e); }
  inserts.push({ table: table, row: row }); seq++;
  return Promise.resolve([Object.assign({ id: 'fb' + seq }, row)]);
};
function req(body, token) { return { body: body, headers: { get: function (h) { return /player-token/i.test(h) && token !== false ? 't' : null; } }, url: 'https://x/feedback' }; }
function post(body, token) {
  var out = null;
  handleFeedback(req(body, token), {}, J).then(function (r) { out = r; }).catch(function (e) { out = { threw: String(e) }; });
  drainMicrotasks();
  return out;
}
function row() { return inserts.length ? inserts[inserts.length - 1].row : null; }

print('THE RATING KEEPS THE PLAYER ONLY WHEN THE TOKEN IS THIS VENUE\'S, THIS NIGHT');
arm();
var r = post({ rating: 3, code: 'ABCDEF', format: 'bingo' });
check('a token whose session is at the venue named: the player id is stored', r.status === 200 && r.body.ok && row().player_id === P1 && row().venue_id === V1 && row().session_id === S1, [r, row()]);
check('the row holds the rating\'s own columns and the id, nothing personal', Object.keys(row()).sort().join(',') === 'format,game_id,player_id,rating,session_id,source,venue_id', Object.keys(row()));
arm(); TOKEN = { id: P1, session_id: S2 };
r = post({ rating: 2, code: 'ABCDEF' });
check('a token from another venue: the rating is kept at this venue with no player id', r.body.ok && row().venue_id === V1 && !('player_id' in row()), row());
arm(); TOKEN = { id: P1, session_id: S2 };
r = post({ rating: 2, code: 'ABCDEF', session_id: S2 });
check('another venue\'s token and another venue\'s session_id sent with this venue\'s code: still no player id', r.body.ok && !('player_id' in row()), row());
arm();
r = post({ rating: 1, code: 'ABCDEF' }, false);
check('no token: the rating is kept, no player id', r.body.ok && row().rating === 1 && !('player_id' in row()), row());
arm(); TOKEN = null;
r = post({ rating: 1, code: 'ABCDEF' });
check('a dead token (the Worker cannot verify it): kept, no player id, no error', r.body.ok && !('player_id' in row()), [r, row()]);
arm(); SESSION_READ_FAILS = true;
r = post({ rating: 3, code: 'ABCDEF' });
check('the token\'s session cannot be read: the rating is stored WITHOUT an id and the phone gets no error', r.status === 200 && r.body.ok && row().rating === 3 && !('player_id' in row()), [r, row()]);
arm(); SESSIONS[S1].created_at = new Date(NOW - 40 * 3600e3).toISOString();
r = post({ rating: 3, code: 'ABCDEF' });
check('a token from a night more than 18 hours ago: no player id', r.body.ok && !('player_id' in row()), row());

print('BEFORE MIGRATION 265, AND TWICE');
arm(); NO_COLUMN = true;
r = post({ rating: 3, code: 'ABCDEF' });
check('the column is not there: the insert is retried without it, the rating is kept and its id comes back', r.status === 200 && r.body.ok && !!r.body.id && inserts.length === 1 && !('player_id' in row()), [r, inserts.length]);
arm(); NO_COLUMN = true;
var bad = sbInsert; sbInsert = function () { var e = new Error('500'); e.dbDetail = 'connection reset'; return Promise.reject(e); };
r = post({ rating: 3, code: 'ABCDEF' });
check('any other database error is NOT swallowed as a missing column', !!r.threw || (r.status >= 500), r);
sbInsert = bad;
arm();
post({ rating: 3, code: 'ABCDEF' }); post({ rating: 3, code: 'ABCDEF' });
check('a second tap by the same player is a second row, as before (this job adds no one-rating-per-player rule)', inserts.length === 2 && inserts[0].row.player_id === P1 && inserts[1].row.player_id === P1, inserts.length);
arm(); TOKEN = { id: P1, session_id: S1, date_of_birth: '1990-01-01', mobile: '0400000000', email: 'a@b.c' };
post({ rating: 3, code: 'ABCDEF', mobile: '0400000000', email: 'a@b.c', date_of_birth: '1990-01-01' });
check('no date of birth, mobile or email ever lands on the rating row, even if the phone or token carries one', !/date_of_birth|mobile|email|dob|1990|0400/.test(JSON.stringify(row())), row());
arm();
r = post({ rating: 3, code: 'ABCDEF', source: 'host' });
check('a host rating without a host sign-in is refused (never stores a player)', !inserts.length, r);

/* ---------- the nightly sweep ---------- */
var patches, counts;
function sweepArm(opts) {
  patches = []; counts = [];
  sbGet = function (env, table, q) {
    if (table === 'vp_venues') return Promise.resolve(opts.venues || []);
    if (table === 'vp_sessions') { var off = /(?:^|&)offset=(\d+)/.exec(q), from = off ? +off[1] : 0; return Promise.resolve((opts.sessions || []).slice(from, from + 1000)); }
    return Promise.resolve([]);
  };
  sbCount = function (env, table, q) { counts.push(table + '?' + q); if (/player_id=not\.is\.null/.test(q)) return Promise.resolve(opts.idsHeld || 0); return Promise.resolve(0); };
  sbDelete = function () { return Promise.resolve(); };
  sbPatch = function (env, table, q, body) {
    patches.push({ table: table, q: q, body: body });
    if (opts.patchFails) return Promise.reject(new Error('boom'));
    if (opts.noColumn && 'player_id' in body) return Promise.reject(new Error('400'));
    return Promise.resolve({});
  };
}
var PROBE = 200;
fetch = function () { return Promise.resolve({ ok: PROBE === 200, status: PROBE, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function sweep(opts) {
  sweepArm(opts); var out = null;
  sweepRetention({}).then(function (x) { out = x; }).catch(function (e) { out = { threw: String(e) }; });
  drainMicrotasks(); return out;
}
function idPatches(t) { return patches.filter(function (p) { return p.table === t && 'player_id' in p.body; }); }
function stamped() { return patches.filter(function (p) { return p.table === 'vp_venues' && p.body && p.body.player_data_purged_at; }); }
var DUE = [{ id: 'v_due', name: 'Closed Pub', closed_at: '2026-01-01T00:00:00Z' }];

print('THE 90-DAY PURGE TAKES THE PLAYER ID OFF A CLOSED VENUE\'S RATINGS');
var sw = sweep({ venues: DUE, sessions: [{ id: 's1' }] });
var gf = idPatches('vp_game_feedback'), fn = idPatches('vp_feedback_notes');
check('its ratings lose player_id, by venue and only the rows holding one, in a patch of that column alone (no rating deleted)', gf.length === 1 && gf[0].q === 'venue_id=eq.v_due&player_id=not.is.null' && Object.keys(gf[0].body).join(',') === 'player_id' && gf[0].body.player_id === null, gf);
check('its rating notes lose player_id the same way', fn.length === 1 && fn[0].q === 'venue_id=eq.v_due&player_id=not.is.null' && Object.keys(fn[0].body).join(',') === 'player_id', fn);
check('the venue is stamped only after the database is asked whether any id is left', !sw.error && stamped().length === 1 && counts.some(function (c) { return /^vp_game_feedback\?venue_id=eq\.v_due&player_id=not\.is\.null/.test(c); }) &&
  counts.some(function (c) { return /^vp_feedback_notes\?venue_id=eq\.v_due&player_id=not\.is\.null/.test(c); }), [sw, counts]);
sw = sweep({ venues: [] });
check('no venue due: no rating is touched', patches.length === 0, patches);
PROBE = 400;
sw = sweep({ venues: DUE, sessions: [{ id: 's1' }], noColumn: true });
check('before migration 265 (the column is not there): skipped, the purge finishes and stamps', !sw.error && stamped().length === 1, [sw, stamped().length]);
PROBE = 200;
sw = sweep({ venues: DUE, sessions: [{ id: 's1' }], noColumn: true });
check('the column is there but the blanking is refused: the sweep stops and the venue is NOT stamped', !!sw.error && stamped().length === 0, [sw, stamped().length]);
sw = sweep({ venues: DUE, sessions: [{ id: 's1' }], idsHeld: 3 });
check('an id still there after the update: the sweep stops, NOT stamped', !!sw.error && /rating/.test(sw.error) && stamped().length === 0, sw);

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('ratings player id: ' + fails + ' failed'); }
