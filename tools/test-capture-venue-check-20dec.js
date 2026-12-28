/* /capture VOUCHES FOR A PLAYER TOKEN ONLY AT THE TOKEN'S OWN VENUE (game Worker breaker, review r1 M1, 20 Dec 2026).

   /capture marks a row during_game:true ("proved in the room", so it goes into the venue's marketing export) for any valid
   player token. One join at any venue, even a free one an attacker opened, gives a token, so that token could put a
   during_game:true marketing opt-in for a stranger on ANOTHER venue's list. Now the token's session must belong to the venue the
   code names (the rule /join/list uses) and, since the audit of 28 Dec 2026 (B5), must have opened within 18 hours (the /feedback
   night limit): a token kept from a night months ago vouched for anybody's opt-in. Otherwise the row is still stored, as unverified
   (during_game:false, no player_id), and writes no consent row for that player.
     1. venue A's token, venue B's code: stored unverified, no player_id; no consent row names the player
     2. CONTROL: the same venue's token: during_game:true, player_id set, consent row names the player and session
     3. a token whose session row is gone / a read that fails: stored unverified
     4. a CLOSED session of tonight still counts (a player may fill the form after the night); one from an earlier night, or
        with no readable opening time, is stored unverified
     5. no token: unverified as before; missing or unknown venue code: nothing written
     6. the body names venue B, the token is A's: B's id is the one stored, A's is never written
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-capture-venue-check-20dec.js */
var src = readFile('venueplay-backend/worker/venueplay-game.js');
function lift(n) {
  var i = src.indexOf('async function ' + n + '('); if (i < 0) i = src.indexOf('function ' + n + '(');
  if (i < 0) throw new Error('cannot find ' + n);
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
var ran = 0, bad = 0;
function check(n, ok, saw) { ran++; if (ok) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw === undefined ? '' : '   saw: ' + (typeof saw === 'string' ? saw : JSON.stringify(saw)))); } }
var VENUE_A = '11111111-1111-1111-1111-111111111111', VENUE_B = '22222222-2222-2222-2222-222222222222';
var nm = /\nconst FEEDBACK_PLAYER_NIGHT_MS = (\d+) \* 3600 \* 1000;/.exec(src), NIGHT_MS = nm ? +nm[1] * 3600000 : NaN;   // the shipped limit, not a copy
var inserted = [], consents = [], sessions = {}, tokenSession = null, sbFail = false, reads = [];
var stubs = {
  CAPTURE_MAX_PER_IP: 120, FEEDBACK_PLAYER_NIGHT_MS: NIGHT_MS,
  enc: function (s) { return encodeURIComponent(s); },
  readJson: async function (r) { return r._body; },
  abuseIpHash: async function () { return 'iphash'; },
  rateLimit: async function () { return { ok: true }; },
  verifyPlayerToken: async function () { if (!tokenSession) throw new Error('no token'); return { id: 'p-1', session_id: tokenSession, display_name: 'x', kicked: false }; },
  venueByCode: async function (env, code) { return code === 'VENUEB' ? VENUE_B : code === 'VENUEA' ? VENUE_A : null; },
  venueCollectCfg: async function () { return { collect_email: true, collect_marketing_optin: true }; },
  consentMode: function () { return 'three'; },
  joinCapture: function (cfg, b) { return { first_name: b.first_name, email: b.email, marketing_optin: b.marketing_optin === true, marketing_optin_at: 'now' }; },
  knownAtJoin: async function () { return { knownId: null, key: null }; },
  knownKeysFrom: function () { return []; },
  optinAfterFill: function () {},
  consentWordsVersion: function () { return 'v1'; },
  memberIdByMobile: async function () { return null; },
  insertKeepingPlayer: async function (env, t, row) { inserted.push({ table: t, row: JSON.parse(JSON.stringify(row)) }); },
  consentParties: async function (env, sess) { return { parties: [{ sess: sess && sess.id }] }; },
  writeConsents: async function (env, o) { consents.push(o); },
  sbGet: async function (env, t, q) {
    reads.push(q);
    if (sbFail) throw new Error('db down');
    if (t === 'vp_sessions') {
      var id = /id=eq\.([^&]+)/.exec(q); var v = /venue_id=eq\.([^&]+)/.exec(q);
      var s = id && sessions[decodeURIComponent(id[1])];
      if (!s || (v && decodeURIComponent(v[1]) !== s.venue_id)) return [];
      return [{ id: s.id, venue_id: s.venue_id, created_by: 'u', created_at: s.created_at }];
    }
    return [];
  },
  knownIdColumnMissing: function () { return false; }, knownIdMissingWarn: function () {},
};
var names = Object.keys(stubs);
var handleCapture = new Function(names.join(','), lift('handleCapture') + 'return handleCapture;').apply(null, names.map(function (n) { return stubs[n]; }));
function json(o, s) { return { status: s || 200, body: o }; }
function go(token, body) {
  inserted = []; consents = []; reads = []; tokenSession = token;
  var out = null;
  handleCapture({ _body: body, headers: { get: function () { return null; } } }, {}, json).then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; });
  for (var i = 0; i < 30; i++) drainMicrotasks();
  return out;
}
function body(code) { return { code: code, first_name: 'Jane', email: 'stranger@example.com', marketing_optin: true, consent: { venue: true } }; }
function ago(h) { return new Date(Date.now() - h * 3600000).toISOString(); }
sessions['sess-A'] = { id: 'sess-A', venue_id: VENUE_A, created_at: ago(2) };
sessions['sess-B'] = { id: 'sess-B', venue_id: VENUE_B, created_at: ago(2) };
sessions['sess-B-closed'] = { id: 'sess-B-closed', venue_id: VENUE_B, created_at: ago(17), closed: true };
sessions['sess-B-last'] = { id: 'sess-B-last', venue_id: VENUE_B, created_at: ago(19), closed: true };
sessions['sess-B-old'] = { id: 'sess-B-old', venue_id: VENUE_B, created_at: ago(24 * 150), closed: true };
sessions['sess-B-nodate'] = { id: 'sess-B-nodate', venue_id: VENUE_B };

print('1. venue A\'s token, venue B\'s code');
var r = go('sess-A', body('VENUEB')); var row = inserted[0] && inserted[0].row;
check('a. the capture is still stored (a real punter is never lost)', r && r.status === 200 && r.body.stored === true && inserted.length === 1, r);
check('b. on venue B, marked unverified: during_game false', row && row.venue_id === VENUE_B && row.during_game === false, row);
check('c. no player_id from the foreign token', row && row.player_id === undefined, row);
check('d. no consent row carries the foreign player or session', consents.length === 1 && !consents[0].playerId && !consents[0].sessionId, consents);
check('e. nothing is ever written for venue A', inserted.every(function (x) { return x.row.venue_id !== VENUE_A; }) && consents.every(function (c) { return c.venueId !== VENUE_A; }));

print('2. CONTROL: the same venue\'s token');
r = go('sess-B', body('VENUEB')); row = inserted[0] && inserted[0].row;
check('f. stored, during_game true, player_id set', row && row.venue_id === VENUE_B && row.during_game === true && row.player_id === 'p-1', row);
check('g. the consent row names the player and the session', consents.length === 1 && consents[0].playerId === 'p-1' && consents[0].sessionId === 'sess-B', consents);

print('3. A token whose session is not there, or a read that fails');
r = go('sess-gone', body('VENUEB')); row = inserted[0] && inserted[0].row;
check('h. a token with no session row: stored, unverified, no player_id', row && row.during_game === false && row.player_id === undefined && inserted.length === 1, row);
sbFail = true; r = go('sess-B', body('VENUEB')); row = inserted[0] && inserted[0].row; sbFail = false;
check('i. the session read fails: stored, unverified, not a 5xx', r && r.status === 200 && row && row.during_game === false && row.player_id === undefined, r);

print('4. Only that night (audit 28 Dec 2026, B5)');
check('j. the shipped limit is 18 hours, the one /feedback uses', NIGHT_MS === 18 * 3600000, NIGHT_MS);
r = go('sess-B-closed', body('VENUEB')); row = inserted[0] && inserted[0].row;
check('k. a session of tonight, closed, opened 17 hours ago: still vouches', row && row.during_game === true && row.player_id === 'p-1', row);
[['sess-B-last', 'l. opened 19 hours ago'], ['sess-B-old', 'm. a night five months ago (the finding)'], ['sess-B-nodate', 'n. no readable opening time']].forEach(function (c) {
  r = go(c[0], body('VENUEB')); row = inserted[0] && inserted[0].row;
  check(c[1] + ': stored, unverified, no player_id, no consent row names the player', r && r.body.stored === true && inserted.length === 1 && row.during_game === false && row.player_id === undefined
    && consents.length === 1 && !consents[0].playerId && !consents[0].sessionId, [row, consents]);
});

print('5. No token, no venue');
r = go(null, body('VENUEB')); row = inserted[0] && inserted[0].row;
check('o. no token: stored unverified, as before', row && row.during_game === false && row.player_id === undefined, row);
r = go('sess-A', { first_name: 'Jane', email: 'x@example.com', marketing_optin: true });
check('p. no venue code: nothing written', r && r.body.stored === false && inserted.length === 0 && consents.length === 0, r);
r = go('sess-A', body('NOSUCH'));
check('q. an unknown code: nothing written', r && r.body.stored === false && inserted.length === 0 && consents.length === 0, r);

print('6. The body names B, the token is A\'s');
r = go('sess-A', body('VENUEB'));
check('r. only B\'s id is stored, and unverified', inserted.length === 1 && inserted[0].row.venue_id === VENUE_B && inserted[0].row.during_game === false);
print(''); print(bad ? 'FAILED ' + bad + ' of ' + ran + ' checks' : 'ALL ' + ran + ' CHECKS PASSED');
