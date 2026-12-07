/* STAFF JOIN: A REHEARSAL SEAT THAT IS NEVER COUNTED AND NEVER BILLED (INBOX 876, queue row 578, variant A; spec
   builds/staff-join-spec-26nov.md; Dean's defaults, INBOX 884 item 5: trivia and musical bingo only, seats labelled
   'venueplay staff', option A).

   RUNS the real venueplay-game.js on tools/rig-game-worker.js (a fake PostgREST; nothing leaves this process), through the
   real handlers: the mint route, /join, the claim route, the count routes and the bill.
     1. the link: made only with the admin key; bound to ONE venue; never more than 4 hours; a wrong key, a wrong venue, a
        forged or expired or too-long token, no signing key at all, and a revoked link are all REFUSED (never an ordinary seat)
     2. the seat: is_test true, named 'venueplay staff ...', NO contact (no name, mobile, email, opt-in), no known player, no
        consent rows, no member link; trivia and musical bingo only (bingo, raffle, an empty lobby and the demo refuse);
        a seat cap per link; no token = the join is exactly what it always was
     3. THE KEY RISK, bill and host count agree: with real phones plus staff phones on the same night, the BILL
        (chargeNightOverage), the number the host approves (/host/overage/ack), the host's count card (/host/bingo/seat),
        the snapshot and the join broadcast ALL say the real number, and a staff phone that answered every question changes none
     4. a staff seat can never claim a prize; before the column exists nothing breaks (the counts read again without it, a
        staff join fails closed)
   Run from the repo root:  jsc tools/test-staff-join-578.js */
load('tools/rig-game-worker.js');

sha256Hex = async function (s) {
  var out = '', h1 = 2166136261 >>> 0, h2 = 5381 >>> 0;
  for (var r = 0; r < 8; r++) {
    for (var i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i) + r; h1 = Math.imul(h1, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + s.charCodeAt(i) + r) >>> 0; }
    out += ('00000000' + ((h1 ^ h2) >>> 0).toString(16)).slice(-8);
  }
  return out;
};
/* HMAC, stood in for (the rig has no crypto.subtle.sign): a keyed mix over the key bytes and the message, so a different
   key, venue, expiry or jti gives a different signature. */
TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
crypto.subtle.importKey = async function (fmt, raw) { return { raw: raw }; };
crypto.subtle.sign = async function (alg, key, data) {
  var out = new Uint8Array(32), all = []; for (var i = 0; i < key.raw.length; i++) all.push(key.raw[i]); all.push(0); for (i = 0; i < data.length; i++) all.push(data[i]);
  for (var o = 0; o < 32; o++) { var h = (2166136261 ^ (o * 977)) >>> 0; for (var j = 0; j < all.length; j++) { h ^= all[j]; h = Math.imul(h, 16777619) >>> 0; h = (h ^ (h >>> 13)) >>> 0; } out[o] = h & 255; }
  return out.buffer;
};
var _uuid = 0;
crypto.randomUUID = function () { _uuid++; return 'c0c0c0c0-0000-4000-8000-' + ('000000000000' + _uuid).slice(-12); };

var OTHER = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
var NO_IS_TEST = false, NO_IS_TEST_INSERT = false, CHARGES = [];
var rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  /* a database BEFORE the column: a read naming is_test is refused (400), an insert carrying it too */
  if (NO_IS_TEST && /\/rest\/v1\/vp_players/.test(u)) {
    if ((!opts || !opts.method || opts.method === 'GET' || opts.method === 'HEAD') && /is_test/.test(u)) return resp(400, { code: '42703', message: 'column vp_players.is_test does not exist' });
    if (opts && opts.method === 'POST' && /"is_test"/.test(opts.body)) return resp(400, { code: 'PGRST204', message: "Could not find the 'is_test' column of 'vp_players' in the schema cache" });
  }
  if (/\/rest\/v1\/vp_players$/.test(u) && opts && opts.method === 'POST') {
    var pb = JSON.parse(opts.body); (Array.isArray(pb) ? pb : [pb]).forEach(function (r) { if (r.kicked === undefined) r.kicked = false; });
    opts = Object.assign({}, opts, { body: JSON.stringify(pb) });
  }
  return rigFetch(url, opts);
};
requireStaff = async function (env, uid, venueId) { return { id: 'staff-1', role: 'owner', venue_id: venueId, auth_user_id: uid }; };
applyOverageCharge = async function (env, a) { CHARGES.push(a); };
venueCanBeCharged = async function () { return true; };
venueInFreeMonth = async function () { return false; };

var PASS = 0, FAILN = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAILN++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); }
}
function world() {
  DB = {}; LOG.length = 0; CHARGES.length = 0; NO_IS_TEST = false;
  ENV.ADMIN_KEY = 'admin-key-for-tests'; ENV.STRIPE_SECRET_KEY = 'sk_test_x';
  delete ENV.CONSENT_BLOCK; delete ENV.STAFF_JOIN_KEY; delete ENV.ROOM_TICKET_KEY; ENV.SUPABASE_SERVICE_KEY = 'service-key-1';
  DB.vp_venues = [VENUE, OTHER].map(function (id, i) { return { id: id, name: ['The Royal', 'The Other Pub'][i], slug: 'v' + i, status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f' + i, timezone: 'Australia/Brisbane', created_at: '2026-01-01T00:00:00Z' }; });
  DB.venueplay_founding = [0, 1].map(function (i) { return { id: 'f' + i, status: 'active', stripe_customer_id: 'cus_' + i, stripe_subscription_id: 'sub_' + i, first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm' + i + '@pub.com.au' }; });
  DB.vp_sessions = []; DB.vp_players = []; DB.vp_games = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_captures = []; DB.vp_admin_audit = [];
  DB.vp_trivia_answers = []; DB.vp_cards = []; DB.vp_claims = []; DB.vp_session_events = [];
  DB.vp_venue_settings = [VENUE, OTHER].map(function (id) { return { venue_id: id, collect_first_name: true, collect_marketing_optin: true }; });
  DB.vp_venue_staff = [];
}
async function call(fn, body, headers) {
  BODY = body;
  var h = headers || {};
  try { return await fn({ headers: { get: function (k) { return h[String(k).toLowerCase()] || ''; } }, url: 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}
async function open(format, venueId) {
  var r = await call(handleCreateSession, { venue_id: venueId || VENUE, format: format || 'trivia', road: 'supabase' });
  return DB.vp_sessions.filter(function (x) { return x.id === r.body.session_id; })[0];
}
async function mint(hours, venueId, key) {
  var r = await call(handleAdminStaffLink, { key: key === undefined ? ENV.ADMIN_KEY : key, venue_id: venueId || VENUE, hours: hours });
  return r;
}
var PID = 0;
function pid() { PID++; return 'phone-' + ('00000000' + PID).slice(-8); }
function rowsOf(venueSession) { return DB.vp_players.filter(function (p) { return p.session_id === venueSession.id; }); }

(async function () {
  print('1. THE LINK');
  world();
  var m = await mint(2);
  check('the admin key mints a link: ok, a token, its expiry and its id', m.status === 200 && m.body.ok === true && /^\d{10}\.[0-9a-f]{8}\.[0-9a-f]{40}$/.test(m.body.token) && m.body.jti.length === 8, m);
  check('...it lives the hours asked (2), to the second', m.body.exp - Math.floor(Date.now() / 1000) === 7200, m.body.exp);
  check('...and never past 4 hours, however many are asked', (await mint(99)).body.exp - Math.floor(Date.now() / 1000) === 4 * 3600);
  check('the mint is written to the audit (staff_link_made, the venue, the id) and the answer is the only place the token is', DB.vp_admin_audit.some(function (a) { return a.action === 'staff_link_made' && a.target === 'venue:' + VENUE && a.detail.jti === m.body.jti; }) && JSON.stringify(DB.vp_admin_audit).indexOf(m.body.token) < 0);
  check('a wrong admin key: 401 and no audit row', (await mint(2, VENUE, 'nope')).status === 401 && DB.vp_admin_audit.filter(function (a) { return a.action === 'staff_link_made'; }).length === 2);
  check('no venue id: 400', (await call(handleAdminStaffLink, { key: ENV.ADMIN_KEY })).status === 400);
  var tok = m.body.token;
  var T = await staffTokenCheck(ENV, VENUE, tok);
  check('the token checks out for ITS venue', T.ok === true && T.jti === m.body.jti, T);
  check('...not for another venue', (await staffTokenCheck(ENV, OTHER, tok)).ok === false);
  var parts = tok.split('.');
  check('a forged signature is refused', (await staffTokenCheck(ENV, VENUE, parts[0] + '.' + parts[1] + '.' + '0'.repeat(40))).ok === false);
  check('a changed expiry is refused (it is under the signature)', (await staffTokenCheck(ENV, VENUE, (+parts[0] + 60) + '.' + parts[1] + '.' + parts[2])).ok === false);
  check('a changed id is refused', (await staffTokenCheck(ENV, VENUE, parts[0] + '.' + 'ffffffff' + '.' + parts[2])).ok === false);
  check('junk is refused', (await staffTokenCheck(ENV, VENUE, 'abc')).ok === false && (await staffTokenCheck(ENV, VENUE, '')).ok === false);
  var expd = await staffTokenMake(ENV, VENUE, 120, Date.now() - 3 * 3600 * 1000);
  check('an expired token is refused', expd && (await staffTokenCheck(ENV, VENUE, expd.token)).ok === false);
  var longT = await staffTokenMake(ENV, VENUE, 99 * 3600);   // the maker caps it; build one that is signed and too long by hand
  var exp9 = Math.floor(Date.now() / 1000) + 9 * 3600, sig9 = await staffTokenSig(ENV, VENUE, exp9, 'abcdef01');
  check('a validly signed token more than 4 hours ahead is refused (the cap is enforced on verify too)', (await staffTokenCheck(ENV, VENUE, exp9 + '.abcdef01.' + sig9)).ok === false && longT.exp - Math.floor(Date.now() / 1000) <= 4 * 3600);
  var keyA = await staffTokenSig(ENV, VENUE, 1, 'aaaaaaaa'); ENV.STAFF_JOIN_KEY = 'a-different-key'; var keyB = await staffTokenSig(ENV, VENUE, 1, 'aaaaaaaa');
  check('STAFF_JOIN_KEY, when set, is the key (a different key signs differently)', keyA !== keyB && keyA.length === 40);
  delete ENV.STAFF_JOIN_KEY; delete ENV.SUPABASE_SERVICE_KEY;
  check('NO signing key at all: no link can be made (503) and none is accepted', (await mint(2)).status === 503 && (await staffTokenCheck(ENV, VENUE, tok)).ok === false);
  ENV.SUPABASE_SERVICE_KEY = 'service-key-1';

  print('2. THE SEAT');
  world();
  var s = await open('trivia');
  m = await mint(3); tok = m.body.token;
  var before = DB.vp_players.length;
  var j = await call(handleJoin, { code: s.join_code, name: 'Dean the great and mighty', pid: pid(), staff_token: tok,
    first_name: 'Dean', last_name: 'T', mobile: '0412345678', email: 'd@x.com', postcode: '4000', marketing_optin: true, consent: { venue: true, platform: true } });
  var row = DB.vp_players[DB.vp_players.length - 1];
  check('a good link seats the phone (a token and a snapshot come back)', j.status === 200 && !!j.body.token && !!j.body.snapshot, j);
  check('the seat is marked is_test = true', row && row.is_test === true, row);
  check('it is named "venueplay staff" plus the first 12 letters of the name typed', row.display_name === 'venueplay staff Dean the gre', row.display_name);
  check('NO contact lands on the row: no first or last name, mobile, email, postcode, opt-in, consent version, member or known link', ['first_name', 'last_name', 'mobile', 'email', 'postcode', 'marketing_optin', 'consent_version', 'member_id', 'known_id', 'date_of_birth'].every(function (k) { return row[k] === undefined || row[k] === null || row[k] === false; }), row);
  check('...no known-player row, no consent rows, no capture, and no known key handed back', DB.vp_known_players.length === 0 && DB.vp_player_consents.length === 0 && DB.vp_captures.length === 0 && j.body.known_key === undefined);
  check('the join is written to the audit (staff_join: the venue, the link id, the session; no name, no number)', DB.vp_admin_audit.some(function (a) { return a.action === 'staff_join' && a.target === 'venue:' + VENUE && a.detail.jti === m.body.jti && a.detail.session_id === s.id; }) && JSON.stringify(DB.vp_admin_audit.filter(function (a) { return a.action === 'staff_join'; })).indexOf('Dean') < 0);
  var pidA = pid();
  var plain = await call(handleJoin, { code: s.join_code, name: 'Sarah', pid: pidA, first_name: 'Sarah', mobile: '0412000111', marketing_optin: true });
  var prow = DB.vp_players[DB.vp_players.length - 1];
  check('no token: an ordinary join, unchanged: not a test seat, the name as typed, the details kept', plain.status === 200 && prow.is_test === undefined && prow.display_name === 'Sarah' && prow.first_name === 'Sarah' && !!prow.mobile, prow);
  var n1 = DB.vp_players.length;
  var bad = await call(handleJoin, { code: s.join_code, name: 'Sneaky', pid: pid(), staff_token: tok.slice(0, -1) + (tok.slice(-1) === 'a' ? 'b' : 'a') });
  check('a bad token is REFUSED (403), never joined as an ordinary player: no row written', bad.status === 403 && bad.body.error === 'This rehearsal link is not valid.' && DB.vp_players.length === n1, bad);
  var elsewhere = await open('trivia', OTHER);
  var wrongV = await call(handleJoin, { code: elsewhere.join_code, name: 'Sneaky', pid: pid(), staff_token: tok });
  check('a link made for one venue does not open another venue\'s game (403, no row)', wrongV.status === 403 && DB.vp_players.length === n1, wrongV);
  var expTok = (await staffTokenMake(ENV, VENUE, 120, Date.now() - 3 * 3600 * 1000)).token;
  check('an expired link is refused (403, no row)', (await call(handleJoin, { code: s.join_code, name: 'Old', pid: pid(), staff_token: expTok })).status === 403 && DB.vp_players.length === n1);
  var again = await call(handleJoin, { code: s.join_code, name: 'Dean', pid: row.device_id, staff_token: tok });
  check('the same phone joining again keeps its one seat (still one row, still a test seat)', again.status === 200 && DB.vp_players.filter(function (p) { return p.device_id === row.device_id; }).length === 1 && DB.vp_players.filter(function (p) { return p.device_id === row.device_id; })[0].is_test === true);
  var mus = await open('musical', OTHER);
  var mt = (await mint(2, OTHER)).body.token;
  var mj = await call(handleJoin, { code: mus.join_code, name: 'Mia', pid: pid(), staff_token: mt });
  check('musical bingo: allowed', mj.status === 200 && DB.vp_players[DB.vp_players.length - 1].is_test === true && mus.lobby_format === 'musical_bingo', mj);

  print('2b. ONLY TRIVIA AND MUSICAL BINGO, A CAP, A REVOKE');
  world();
  var bingo = await open('bingo'); var bt = (await mint(2)).body.token;
  var bj = await call(handleJoin, { code: bingo.join_code, name: 'Bo', pid: pid(), staff_token: bt });
  check('a bingo night refuses a staff seat (403), and nothing is written', bj.status === 403 && DB.vp_players.length === 0 && /trivia or musical/.test(bj.body.error), bj);
  world();
  var lob = await open('trivia'); lob.lobby_format = ''; DB.vp_sessions.forEach(function (x) { if (x.id === lob.id) x.lobby_format = ''; });
  var lt = (await mint(2)).body.token;
  check('an empty lobby (no game chosen yet) refuses a staff seat', (await call(handleJoin, { code: lob.join_code, name: 'Lo', pid: pid(), staff_token: lt })).status === 403 && DB.vp_players.length === 0);
  DB.vp_sessions.forEach(function (x) { if (x.id === lob.id) { x.lobby_format = 'trivia'; x.is_demo = true; } });
  check('the try-it demo refuses a staff seat', (await call(handleJoin, { code: lob.join_code, name: 'Lo', pid: pid(), staff_token: lt })).status === 403 && DB.vp_players.length === 0);
  DB.vp_sessions.forEach(function (x) { if (x.id === lob.id) { x.is_demo = false; x.lobby_format = 'raffle'; } });
  check('a raffle session refuses a staff seat', (await call(handleJoin, { code: lob.join_code, name: 'Lo', pid: pid(), staff_token: lt })).status === 403 && DB.vp_players.length === 0);
  DB.vp_sessions.forEach(function (x) { if (x.id === lob.id) x.lobby_format = 'trivia'; });
  var okc = 0; for (var i = 0; i < 12; i++) { var r12 = await call(handleJoin, { code: lob.join_code, name: 'P' + i, pid: pid(), staff_token: lt }); if (r12.status === 200) okc++; }
  var r13 = await call(handleJoin, { code: lob.join_code, name: 'P13', pid: pid(), staff_token: lt });
  check('12 phones may use one link; the 13th is refused (a leaked link cannot flood the TV)', okc === 12 && r13.status === 403 && DB.vp_players.length === 12, [okc, r13.status]);
  var fresh = await mint(2); var ft = fresh.body.token;
  var j1 = await call(handleJoin, { code: lob.join_code, name: 'F1', pid: pid(), staff_token: ft });
  var rv = await call(handleAdminStaffLinkRevoke, { key: ENV.ADMIN_KEY, venue_id: VENUE, jti: fresh.body.jti });
  var j2 = await call(handleJoin, { code: lob.join_code, name: 'F2', pid: pid(), staff_token: ft });
  check('a revoked link is refused from then on (and the revoke is audited)', j1.status === 200 && rv.status === 200 && j2.status === 403 && DB.vp_admin_audit.some(function (a) { return a.action === 'staff_link_revoked' && a.detail.jti === fresh.body.jti; }), [j1.status, rv.status, j2.status]);
  check('revoke needs the admin key too', (await call(handleAdminStaffLinkRevoke, { key: 'bad', venue_id: VENUE, jti: fresh.body.jti })).status === 401);
  var sess2 = await open('trivia', OTHER);
  var failT = (await mint(2, OTHER)).body.token;
  var _aud = fetch; fetch = async function (url, opts) { if (/\/rest\/v1\/vp_admin_audit\?/.test(String(url))) return resp(503, { message: 'down' }); return _aud(url, opts); };
  var down = await call(handleJoin, { code: sess2.join_code, name: 'Dn', pid: pid(), staff_token: failT });
  /* 8 Dec 2026 (prove row BLIND): the seat reservation after the gate reads vp_admin_audit too and refuses on its own, so a
     gate that let an unreadable revoke list through still ended in a 403. Ask the gate itself, with the same read down. */
  var gateDown = await staffJoinGate(ENV, sess2, failT);
  fetch = _aud;
  check('the revoke list unreadable: FAIL CLOSED (refused, no seat)', down.status === 403 && DB.vp_players.filter(function (p) { return p.session_id === sess2.id; }).length === 0, down);
  check('...and the gate itself refuses when it cannot read the revoke list (not only the seat reservation after it)', gateDown && gateDown.ok === false && gateDown.status === 403, gateDown);
  var gateUp = await staffJoinGate(ENV, sess2, failT);
  check('CONTROL: the same link with the list readable passes the gate', gateUp && gateUp.ok === true, gateUp);

  print('3. THE KEY RISK: THE BILL AND THE HOST COUNT AGREE');
  world();
  var N = await open('trivia');
  DB.vp_sessions.forEach(function (x) { if (x.id === N.id) { x.plan_cap_at_start = 8; x.opened_at = new Date().toISOString(); } });
  N = DB.vp_sessions.filter(function (x) { return x.id === N.id; })[0];
  var link = (await mint(3)).body.token;
  for (i = 0; i < 10; i++) await call(handleJoin, { code: N.join_code, name: 'Real ' + i, pid: pid(), first_name: 'R' + i });
  var evBefore = (DB.__events || []).length;
  for (i = 0; i < 3; i++) await call(handleJoin, { code: N.join_code, name: 'S' + i, pid: pid(), staff_token: link });
  var jEv = (DB.__events || []).slice(evBefore).filter(function (e) { return e.type === 'player.joined'; });
  check('10 real phones and 3 staff phones are in: 13 rows, 3 of them test seats', rowsOf(N).length === 13 && rowsOf(N).filter(function (p) { return p.is_test === true; }).length === 3);
  check('the join broadcast (what the TV and the host are told) says 10 after the 3 staff joins, not 13', jEv.length === 3 && jEv.every(function (e) { return e.payload.player_count === 10; }), jEv.map(function (e) { return e.payload.player_count; }));
  var g = { id: 'aaaaaaaa-0000-4000-8000-000000000001', session_id: N.id, format: 'trivia', status: 'running', seq: 1 };
  DB.vp_games.push(g);
  rowsOf(N).forEach(function (p) { DB.vp_trivia_answers.push({ game_id: g.id, question_id: 'q1', player_id: p.id }); p.played_at = new Date().toISOString(); });
  check('every phone, staff included, has answered (the staff phones played for real)', DB.vp_trivia_answers.length === 13);
  var played = await playerIdsWhoPlayed(ENV, N.id);
  var rosterNow = await readPlayersCounted(ENV, 'session_id=eq.' + N.id + '&kicked=eq.false&select=id,device_id');
  check('the staff phones that answered may sit in the played set, and it changes nothing: of the 13 rows, only the 10 real ones are counted', played && countPlayersWhoPlayed(rosterNow, played) === 10 && playerKeysWhoPlayed(rosterNow, played).size === 10, played && played.size);
  var snap = await getPublicSnapshot(ENV, N.id);
  var seatC = await call(handleBingoSeat, { session_id: N.id, dids: [], count: true });
  var ack = await call(handleOverageAck, { session_id: N.id });
  await chargeNightOverage(ENV, DB.vp_sessions.filter(function (x) { return x.id === N.id; })[0]);
  var bill = CHARGES[0];
  check('THE BILL: 8 on the plan, 10 real = peak 10, 2 extras (the 3 staff are not in it)', CHARGES.length === 1 && bill.peak === 10 && bill.cap === 8, CHARGES);
  check('THE HOST COUNT CARD (/host/bingo/seat count): 10', seatC.body.counted === 10, seatC);
  check('THE FIGURE THE HOST APPROVES (/host/overage/ack): 10', ack.body.approved_count === 10, ack);
  check('THE SNAPSHOT every phone and the TV read: 10', snap.player_count === 10, snap.player_count);
  check('...all five are ONE number: bill, host card, approval, snapshot, join broadcast', [bill.peak, seatC.body.counted, ack.body.approved_count, snap.player_count, jEv[jEv.length - 1].payload.player_count].every(function (n) { return n === 10; }));
  /* the same night, the other way round: a real phone is never hidden. */
  var extraReal = await call(handleJoin, { code: N.join_code, name: 'Late', pid: pid(), first_name: 'Late' });
  DB.vp_trivia_answers.push({ game_id: g.id, question_id: 'q1', player_id: rowsOf(N)[rowsOf(N).length - 1].id });
  CHARGES.length = 0; await chargeNightOverage(ENV, DB.vp_sessions.filter(function (x) { return x.id === N.id; })[0]);
  var seat2 = await call(handleBingoSeat, { session_id: N.id, dids: [], count: true });
  check('an eleventh REAL phone moves the bill and the host card together, to 11', extraReal.status === 200 && CHARGES[0].peak === 11 && seat2.body.counted === 11, [CHARGES, seat2.body]);
  check('a real seat is never a test seat (a bad token cannot make one)', rowsOf(N).filter(function (p) { return p.is_test === true; }).length === 3);
  /* a staff phone on its own earlier game the same night does not raise tonight's bill */
  var S1 = DB.vp_sessions.filter(function (x) { return x.id === N.id; })[0];
  var E = { id: 'e1e1e1e1-0000-4000-8000-000000000001', venue_id: VENUE, status: 'finished', opened_at: new Date(Date.now() - 3600000).toISOString(), created_at: new Date(Date.now() - 3600000).toISOString(), plan_cap_at_start: 8, lobby_format: 'musical_bingo' };
  DB.vp_sessions.push(E);
  var EG = { id: 'bbbbbbbb-0000-4000-8000-000000000002', session_id: E.id, format: 'musical_bingo', status: 'finished', seq: 1 }; DB.vp_games.push(EG);
  DB.vp_players.push({ id: 'dddddddd-0000-4000-8000-00000000000a', session_id: E.id, device_id: 'staff-dev-earlier', is_test: true, kicked: false, token_hash: 'x', display_name: 'venueplay staff Z' });
  DB.vp_cards.push({ game_id: EG.id, player_id: 'dddddddd-0000-4000-8000-00000000000a', card_no: 1 });
  var earlier = await earlierNightPlayers(ENV, S1);
  check('a staff phone in an EARLIER game the same night is not one of the phones already in tonight', earlier instanceof Set && !earlier.has('d:staff-dev-earlier'), earlier && Array.from(earlier));
  /* pure counters */
  check('countPlayers skips a test seat; a row that does not say (an older read) counts: the billed side', countPlayers([{ id: '1', device_id: 'a', is_test: true }, { id: '2', device_id: 'b' }, { id: '3', device_id: 'c', is_test: false }]) === 2);
  check('playerKeysWhoPlayed skips a test seat', playerKeysWhoPlayed([{ id: '1', device_id: 'a', is_test: true }, { id: '2', device_id: 'b' }], null).size === 1);
  /* the other count reads, held by their text: none may read the roster raw */
  var GS = readFile('venueplay-backend/worker/venueplay-game.js');
  function fnBody(name) { var a = GS.indexOf('async function ' + name + '('); if (a < 0) a = GS.indexOf('function ' + name + '('); var b = GS.indexOf('\nasync function ', a + 10), c = GS.indexOf('\nfunction ', a + 10); var e = Math.min(b < 0 ? 1e9 : b, c < 0 ? 1e9 : c); return GS.slice(a, e); }
  var RAW = /sbGet(All)?\(env, 'vp_players',\s*'[^']*kicked=eq\.false&select=id,device_id/;
  ['handleJoin', 'handleHostGame', 'handleBingoSeat', 'handleOverageAck', 'chargeNightOverage', 'earlierNightPlayers', 'getPublicSnapshot', 'handleMetering', 'handleGroupOverage'].forEach(function (n) {
    var body = fnBody(n);
    check(n + ' reads its roster through readPlayersCounted (the one rule), not raw', body.length > 200 && !RAW.test(body) && /readPlayersCounted\(/.test(body), body.length);
  });
  check('the host start check (handleHostGame, the 402 "approve the extras" figure) is on the same read', /readPlayersCounted\(env, 'session_id=eq\.' \+ enc\(sessionId\) \+ '&kicked=eq\.false&select=id,device_id'\);\s*const count = countPlayers\(roster\)/.test(GS));

  print('4. NO PRIZE, AND BEFORE THE COLUMN EXISTS');
  world();
  var M = await open('musical'); var mtk = (await mint(2)).body.token;
  var sj = await call(handleJoin, { code: M.join_code, name: 'Stan', pid: pid(), staff_token: mtk });
  var srow = DB.vp_players[DB.vp_players.length - 1];
  var rj = await call(handleJoin, { code: M.join_code, name: 'Real', pid: pid(), first_name: 'Real' });
  var rrow = DB.vp_players[DB.vp_players.length - 1];
  var G = { id: 'cccccccc-0000-4000-8000-000000000003', session_id: M.id, format: 'musical_bingo', status: 'running', seq: 1 }; DB.vp_games.push(G);
  DB.vp_cards.push({ id: 'k1', game_id: G.id, player_id: srow.id, card_no: 1, cells: [] }, { id: 'k2', game_id: G.id, player_id: rrow.id, card_no: 2, cells: [] });
  var cl = await call(handlePlayerClaim, { game_id: G.id }, { 'x-player-token': sj.body.token });
  check('a staff seat cannot claim a prize: refused (403), no claim row written', cl.status === 403 && cl.body.error === 'Rehearsal seats cannot claim a prize.' && DB.vp_claims.length === 0, cl);
  var cl2 = await call(handlePlayerClaim, { game_id: G.id }, { 'x-player-token': rj.body.token });
  check('a real seat is NOT stopped by that rule (it gets past it to the claim itself)', cl2.status !== 403 || !/Rehearsal/.test((cl2.body && cl2.body.error) || ''), cl2);

  world();
  var Q = await open('trivia'); var qt = (await mint(2)).body.token;
  for (i = 0; i < 4; i++) await call(handleJoin, { code: Q.join_code, name: 'R' + i, pid: pid() });
  NO_IS_TEST = true;
  var cnt = await call(handleBingoSeat, { session_id: Q.id, dids: [], count: true });
  check('before the column exists: the counts read again without it (4, not an error)', cnt.status === 200 && cnt.body.counted === 4, cnt);
  var nj = await call(handleJoin, { code: Q.join_code, name: 'Stan', pid: pid(), staff_token: qt });
  check('before the column exists a staff join FAILS CLOSED: an error, and no ordinary seat is made in its place', nj.status >= 400 && DB.vp_players.length === 4, nj);
  NO_IS_TEST = false;

  print('5. THE PAGES AND THE WORDS');
  var TR = readFile('venueplay/app/trivia/play.html'), MU = readFile('venueplay/app/musical/play.html'), RT = readFile('venueplay/play.html');
  [['trivia page', TR], ['musical page', MU]].forEach(function (p) {
    check(p[0] + ' reads ?st= (the whole token shape) and sends it as staff_token with the join', /\[\?&\]st=\(\\d\{10\}\\\.\[0-9a-f\]\{8\}\\\.\[0-9a-f\]\{40\}\)/.test(p[1]) && /if\(st\) body\.staff_token=st;/.test(p[1]));
  });
  check('the trivia page\'s rename re-join carries it too (else the staff label would be lost)', /if\(st\) rj\.staff_token=st;/.test(TR));
  check('the front page keeps the token across its hop to the trivia or musical page', /url\+="&st="\+stm\[1\]/.test(RT) && /function hopToApp\(url\)\{[\s\S]*?window\.location\.replace\(url\)/.test(RT));
  function konst(n) { var m = new RegExp("^const " + n + " = '([^']*)';", 'm').exec(GS); return m ? m[1] : null; }
  var words = ['STAFF_NAME', 'STAFF_BAD_MSG', 'STAFF_FORMAT_MSG', 'STAFF_NO_CLAIM_MSG', 'STAFF_CHECK_FAIL_MSG'].map(konst).concat(['This rehearsal link has been used by enough phones.']).join(' | ');
  check('the label is lowercase "venueplay staff" (INBOX 884 item 5; the spec said "VP staff")', konst('STAFF_NAME') === 'venueplay staff' && staffSeatName('') === 'venueplay staff' && !/VP staff/.test(words));
  check('the new words carry no em dash, no phone number, no .dev link', words.indexOf('\u2014') < 0 && words.indexOf('\u2013') < 0 && !/\d{2} \d{4} \d{4}/.test(words) && !/workers\.dev/.test(words) && words.split(' | ').every(function (w) { return w && w !== 'null'; }));
  check('/join with no staff token still reads the old way (the staff gate is behind `if (staffTok)`)', /if \(staffTok\) \{\s*const gate = await staffJoinGate/.test(GS));

  print('6. REVIEW FIXES (27 Nov 2026): the seat is reserved first, a claim check that cannot read refuses, the room count and the played set skip staff');
  /* (a) the seat is reserved BEFORE the player row: the audit write comes first, a failed write refuses and no row is made */
  world();
  var R = await open('trivia'); var rt = (await mint(2)).body.token;
  var order = [];
  var _f6 = fetch;
  fetch = async function (url, opts) {
    var u = String(url), m = (opts && opts.method) || 'GET';
    if (m === 'POST' && /\/rest\/v1\/vp_admin_audit/.test(u) && /staff_join/.test(opts.body || '')) order.push('audit');
    if (m === 'POST' && /\/rest\/v1\/vp_players$/.test(u)) order.push('player');
    return _f6(url, opts);
  };
  var oj = await call(handleJoin, { code: R.join_code, name: 'Ord', pid: pid(), staff_token: rt });
  fetch = _f6;
  check('a staff join writes the reservation (audit row) BEFORE the player row', oj.status === 200 && order.join(',') === 'audit,player', order);
  var _f7 = fetch, nrows = DB.vp_players.length;
  fetch = async function (url, opts) { if (opts && opts.method === 'POST' && /\/rest\/v1\/vp_admin_audit/.test(String(url)) && /staff_join/.test(opts.body || '')) return resp(503, { message: 'down' }); return _f7(url, opts); };
  var aj = await call(handleJoin, { code: R.join_code, name: 'NoRes', pid: pid(), staff_token: rt });
  fetch = _f7;
  check('the reservation write FAILS: the join is refused (403) and no player row is made (fail closed)', aj.status === 403 && DB.vp_players.length === nrows, [aj.status, DB.vp_players.length - nrows]);
  /* the race: two phones both passed the gate when 11 seats were used; the reservation count after the write turns the 13th away */
  world();
  var R2 = await open('trivia'); var rt2 = (await mint(2)); var jt2 = rt2.body.jti; rt2 = rt2.body.token;
  for (i = 0; i < 11; i++) DB.vp_admin_audit.push({ id: 'pre' + i, action: 'staff_join', target: 'venue:' + VENUE, detail: { jti: jt2, session_id: R2.id } });
  var _f8 = fetch, gets = 0;
  fetch = async function (url, opts) {   // the gate's own count read sees 11; a rival join lands its reservation before ours is counted
    var u = String(url), m = (opts && opts.method) || 'GET';
    if (m === 'GET' && /\/rest\/v1\/vp_admin_audit\?/.test(u) && /action=eq\.staff_join/.test(u)) { gets++; if (gets === 1) { var r = await _f8(url, opts); DB.vp_admin_audit.push({ id: 'rival', action: 'staff_join', target: 'venue:' + VENUE, detail: { jti: jt2, session_id: R2.id } }); return r; } }
    return _f8(url, opts);
  };
  var rj12 = await call(handleJoin, { code: R2.join_code, name: 'Race', pid: pid(), staff_token: rt2 });
  fetch = _f8;
  check('a rival takes the 12th seat between the gate and the reservation: this join is refused (403), no player row', rj12.status === 403 && rowsOf(R2).length === 0, [rj12.status, rowsOf(R2).length]);

  /* (b) isStaffSeat fails CLOSED */
  world();
  var C = await open('musical'); var ctk = (await mint(2)).body.token;
  var cj = await call(handleJoin, { code: C.join_code, name: 'Real', pid: pid(), first_name: 'Real' });
  var cg = { id: 'cccccccc-0000-4000-8000-000000000009', session_id: C.id, format: 'musical_bingo', status: 'running', seq: 1 }; DB.vp_games.push(cg);
  var crow = DB.vp_players[DB.vp_players.length - 1]; DB.vp_cards.push({ id: 'kk1', game_id: cg.id, player_id: crow.id, card_no: 1, cells: [] });
  var _f9 = fetch;
  fetch = async function (url, opts) { var u = String(url); if ((!opts || !opts.method || opts.method === 'GET') && /\/rest\/v1\/vp_players\?/.test(u) && /select=is_test&limit=1/.test(u)) return resp(503, { message: 'down' }); return _f9(url, opts); };
  var ccl = await call(handlePlayerClaim, { game_id: cg.id }, { 'x-player-token': cj.body.token });
  fetch = _f9;
  check('the staff-seat read fails: the claim is REFUSED (503, plain words, no claim row), not filed', ccl.status === 503 && DB.vp_claims.length === 0, ccl);
  check('the read-error refusal says "We could not check that just now. Please tap again." and never the word Rehearsal or staff', ccl.body && ccl.body.error === 'We could not check that just now. Please tap again.' && !/rehearsal|staff/i.test(JSON.stringify(ccl.body)), ccl.body);
  check('isStaffSeat answers a truthy "error" when it cannot read (any other caller still treats it as staff: fail closed)', await (async function () { var f = fetch; fetch = async function () { return resp(503, {}); }; try { var v = await isStaffSeat(ENV, crow.id); return v === 'error' && !!v; } finally { fetch = f; } })());
  /* a real staff seat still gets the 403 and the staff words */
  var sj = await call(handleJoin, { code: C.join_code, name: 'Stf', pid: pid(), staff_token: ctk });
  var srow = DB.vp_players.filter(function (p) { return p.is_test === true; })[0];
  DB.vp_cards.push({ id: 'kk2', game_id: cg.id, player_id: srow.id, card_no: 2, cells: [] });
  var scl = await call(handlePlayerClaim, { game_id: cg.id }, { 'x-player-token': sj.body.token });
  check('a real staff seat still gets 403 "Rehearsal seats cannot claim a prize." and no claim row', sj.status === 200 && scl.status === 403 && scl.body.error === 'Rehearsal seats cannot claim a prize.' && DB.vp_claims.length === 0, [sj.status, scl.status, scl.body]);
  check('a real seat can still be read as not staff (isStaffSeat false)', (await isStaffSeat(ENV, crow.id)) === false);

  /* (b2) a player insert that fails AFTER the reservation gives the seat back */
  world();
  var RL = await open('trivia'); var rl = await mint(2); var jtl = rl.body.jti; rl = rl.body.token;
  for (i = 0; i < 10; i++) DB.vp_admin_audit.push({ id: 'old' + i, action: 'staff_join', target: 'venue:' + VENUE, detail: { jti: jtl, session_id: RL.id } });
  var cnt = function () { return DB.vp_admin_audit.filter(function (a) { return a.action === 'staff_join' && a.detail.jti === jtl; }).length; };
  var _fa = fetch, failIns = true;
  fetch = async function (url, opts) { if (failIns && opts && opts.method === 'POST' && /\/rest\/v1\/vp_players$/.test(String(url))) return resp(503, { message: 'down' }); return _fa(url, opts); };
  var fj = await call(handleJoin, { code: RL.join_code, name: 'Fail', pid: pid(), staff_token: rl });
  failIns = false;
  check('the player insert fails after the reservation: the join fails, no seat, and the reservation is given back (10 rows still)', fj.status >= 400 && rowsOf(RL).length === 0 && cnt() === 10, [fj.status, rowsOf(RL).length, cnt()]);
  var n1 = await call(handleJoin, { code: RL.join_code, name: 'Next1', pid: pid(), staff_token: rl });
  var n2 = await call(handleJoin, { code: RL.join_code, name: 'Next2', pid: pid(), staff_token: rl });
  var n3 = await call(handleJoin, { code: RL.join_code, name: 'Next3', pid: pid(), staff_token: rl });
  check('the next joins get the seat: 11th and 12th are admitted, the 13th is still refused (cap stays 12)', n1.status === 200 && n2.status === 200 && n3.status === 403 && cnt() === 12, [n1.status, n2.status, n3.status, cnt()]);
  /* when the delete is refused the row is relabelled and no count reads it */
  world();
  var RM = await open('trivia'); var rmm = await mint(2); var jtm = rmm.body.jti; rmm = rmm.body.token;
  for (i = 0; i < 11; i++) DB.vp_admin_audit.push({ id: 'o' + i, action: 'staff_join', target: 'venue:' + VENUE, detail: { jti: jtm, session_id: RM.id } });
  var _fb = fetch, failIns2 = true, patches = [];
  fetch = async function (url, opts) {
    var u = String(url), m2 = (opts && opts.method) || 'GET';
    if (failIns2 && m2 === 'POST' && /\/rest\/v1\/vp_players$/.test(u)) return resp(503, { message: 'down' });
    if (m2 === 'DELETE' && /vp_admin_audit/.test(u)) return resp(500, { message: 'no delete' });
    if (m2 === 'PATCH' && /vp_admin_audit/.test(u)) patches.push({ url: u, body: opts && opts.body });
    return _fb(url, opts);
  };
  await call(handleJoin, { code: RM.join_code, name: 'Fail2', pid: pid(), staff_token: rmm });
  failIns2 = false;
  var live = DB.vp_admin_audit.filter(function (a) { return a.action === 'staff_join'; }).length, rel = DB.vp_admin_audit.filter(function (a) { return a.action === 'staff_join_released'; }).length;
  var m1 = await call(handleJoin, { code: RM.join_code, name: 'Take12', pid: pid(), staff_token: rmm });
  var m2r = await call(handleJoin, { code: RM.join_code, name: 'Take13', pid: pid(), staff_token: rmm });
  fetch = _fb;
  var pb = null; try { pb = JSON.parse(patches[0].body); } catch (e) {}
  check('the delete refused: ONE relabel PATCH is sent, filtered on the row id AND action=staff_join, and its body sets action to staff_join_released', patches.length === 1 && /[?&]id=eq\./.test(patches[0].url) && /[?&]action=eq\.staff_join(&|$)/.test(patches[0].url) && pb && pb.action === 'staff_join_released', patches);
  check('the delete refused: the reservation is relabelled staff_join_released (11 live, 1 released)', live === 11 && rel === 1, [live, rel]);
  check('after the relabel the seat counts skip the row: the 12th is admitted and the 13th refused', m1.status === 200 && m2r.status === 403, [m1.status, m2r.status]);

  /* the release carries the primary key AND action=staff_join (a wrong id can never remove another kind of audit row) */
  world();
  var RD = await open('trivia'); var rdm = await mint(2); rdm = rdm.body.token;
  var _fd = fetch, delUrls = [], failIns3 = true;
  fetch = async function (url, opts) {
    var u = String(url), m3 = (opts && opts.method) || 'GET';
    if (failIns3 && m3 === 'POST' && /\/rest\/v1\/vp_players$/.test(u)) return resp(503, { message: 'down' });
    if (m3 === 'DELETE' && /vp_admin_audit/.test(u)) delUrls.push(u);
    return _fd(url, opts);
  };
  await call(handleJoin, { code: RD.join_code, name: 'FailD', pid: pid(), staff_token: rdm });
  failIns3 = false; fetch = _fd;
  check('the seat release DELETE filters on the row id AND action=staff_join', delUrls.length === 1 && /[?&]id=eq\./.test(delUrls[0]) && /[?&]action=eq\.staff_join(&|$)/.test(delUrls[0]), delUrls);

  /* (c) the trivia "of N" field and the played set skip staff */
  world();
  var T6 = await open('trivia');
  var TG = { id: 'dddddddd-0000-4000-8000-000000000001', session_id: T6.id, format: 'trivia', status: 'running', config: {}, seq: 1 }; DB.vp_games.push(TG);
  DB.v_vp_trivia_leaderboard = [];
  var realTok = null;
  for (i = 0; i < 3; i++) { var rr = await call(handleJoin, { code: T6.join_code, name: 'Team' + i, pid: pid(), first_name: 'T' }); if (i === 0) realTok = rr.body.token; }
  var tl6 = (await mint(2)).body.token;
  for (i = 0; i < 2; i++) await call(handleJoin, { code: T6.join_code, name: 'S' + i, pid: pid(), staff_token: tl6 });
  DB.vp_players.forEach(function (p) { p.played_at = '2026-11-27T09:00:00Z'; });
  globalThis.__vpScoreCache = new Map();
  var sc = await handlePlayerScore({ url: 'https://w/player/score?game=' + TG.id, headers: { get: function (k) { return k === 'X-Player-Token' ? realTok : ''; } } }, ENV, json);
  var fieldN = sc.body && (sc.body.players_count !== undefined ? sc.body.players_count : sc.body.playersCount);
  check('trivia "of N": 3 real phones and 2 staff phones that all held a question = a field of 3, not 5', sc.status === 200 && fieldN === 3, sc.body);
  DB.vp_games.push({ id: 'eeeeeeee-0000-4000-8000-000000000002', session_id: T6.id, format: 'trivia', status: 'running', seq: 2 });
  var pset = await playerIdsWhoPlayed(ENV, T6.id);
  var staffIds = DB.vp_players.filter(function (p) { return p.is_test === true; }).map(function (p) { return p.id; });
  check('the played set (who is billed) holds the 3 real phones that stamped played_at and neither staff phone', pset instanceof Set && pset.size === 3 && staffIds.length === 2 && staffIds.every(function (id) { return !pset.has(id); }), pset && Array.from(pset));
  var FULL = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function slice(a, b) { var i = FULL.indexOf(a); var j = FULL.indexOf(b, i); return i < 0 || j < 0 ? '' : FULL.slice(i, j); }
  var hq = slice('async function vpaHandleVenueHistory(', "const headcount = {};"), ow = slice('async function vpbNights(', 'const headcount = {}, devices = {};');
  check('HQ nights headcount (api-FULL) skips staff rows and still works when is_test is missing (strict read, then a plain read)', /select=id,session_id,is_test', true\)/.test(hq) && /p\.is_test !== true/.test(hq) && /catch \(e\) \{\s*players = await vpaSelect\(env, 'vp_players',\s*'session_id=in\.\(' \+ pids \+ '\)&select=id,session_id'\)/.test(hq));
  check('owner Account nights (vpbNights, api-FULL) skips staff rows in the headcount and the came-back figure, with a plain read when is_test is missing', /select=id,session_id,is_test&order=id\.asc/.test(ow) && /select=session_id,device_id' \+ \(hasTestCol \? ',is_test' : ''\)/.test(ow) && (ow.match(/p\.is_test !== true/g) || []).length === 2 && /hasTestCol = false;\s*players = await vpaSelectAll\(env, 'vp_players', 'session_id=in\.\(' \+ ids \+ '\)&select=id,session_id&order=id\.asc'\)/.test(ow));
  check('the old reservation-after-the-seat writer is gone (no staffJoinAudit); the reservation runs before the insert in /join', GS.indexOf('staffJoinAudit') < 0 && GS.indexOf('staffSeatReserve(env, session, staff)') > 0 && GS.indexOf('staffSeatReserve(env, session, staff)') < GS.indexOf("inserted = await insertKeepingPlayer(env, 'vp_players', playerRow, true); }"));
  check('a staff join never reaches knownAtJoin (the known-player row is skipped for staff)', /if \(!isDemoSession\(session\) && !staff\) \{\s*const venueYes[\s\S]{0,200}knownAtJoin\(/.test(GS));

  print('\n' + (FAILN ? 'FAILED: ' + FAILN + ' of ' + (PASS + FAILN) : 'ALL ' + PASS + ' CHECKS PASSED'));
  if (FAILN) throw new Error('staff join: ' + FAILN + ' checks failed');
})().catch(function (e) { print('  FAIL the suite stopped: ' + (e && e.stack || e)); throw e; });
drainAll = null;
