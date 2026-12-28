/* The monthly report, RUN on a fake month and every number checked against a hand count.

   Dean, 30 to 31 Oct 2026: "make sure that we're capturing those details of how many people have
   returned", "how many times the same person came in a month", a report for the venue and one for
   us. Runs the REAL billing Worker on tools/rig-billing-worker.js (a fake PostgREST that stops at
   1,000 rows a page, the way the live one does), so the code under test is the code that ships.
   Only the token check is stood in for (a token here IS the user id), and the clock is pinned.

   THE HAND COUNT, The Royal Hotel (Brisbane, UTC+10), October 2026:
     Fri 2 Oct   trivia + musical   phones d1 d2 d3 (a test player and a kicked one left out)   3
     Fri 9 Oct   trivia + raffle    d1 d2 d4 and a paper team; d10 never showed life           4
     Fri 16 Oct  bingo, broadcast only, the host's end report said 40                         40
     Sat 31 Oct  bingo at 1:30am on 1 Nov (still the 31st's night); d1 twice, d5 in two
                 sessions, d6                                                                  3
     = 4 nights, 6 games, 50 players, 6 different phones (the paper team is not a phone).
     d1 came 3 nights, d2 came 2: 2 came back (1 twice, 1 three times), most 3.
     Seen before October: d1 (12 Sep), d4 (20 Aug) -> 2 back from before, 4 new.
   September: 12 Sep trivia (d1 d9) and a musical game at 1:30am on 1 Oct, which is 30 Sep's
   night (d7 d8): 2 nights, 4 players, 4 phones, all new (d4 from August is not in September).

   Run from the repo root:  jsc tools/test-monthly-report.js
*/
load('tools/rig-billing-worker.js');
/* jsc has no WebCrypto. The unsubscribe link is an HMAC; a stand-in that is deterministic and
   different for every input is all a link needs here (the same stand-in as test-no-workersdev-links). */
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
if (typeof crypto === 'undefined') crypto = { subtle: {
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } } };
var VA = 'a0000000-0000-4000-8000-0000000000aa', VZ = 'a0000000-0000-4000-8000-0000000000ff', VP = 'a0000000-0000-4000-8000-0000000000bb',
    VT = 'a0000000-0000-4000-8000-0000000000cc', VQ = 'a0000000-0000-4000-8000-0000000000dd';
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var REAL_NOW = Date.now;
var NOW = Date.parse('2026-11-01T22:00:00Z');          // 8am on 2 Nov in Brisbane: October is finished
Date.now = function () { return NOW; };
function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), MANAGER = U(2), HOST = U(3), MKT = U(4), OTHER_OWNER = U(8), ADMIN = U(9), STAFF_ADMIN = U(10);
function as(user, body, extra) { var h = { Authorization: 'Bearer ' + user }; for (var k in (extra || {})) h[k] = extra[k];
  return { headers: { get: function (k) { return h[k] || ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }
async function call(fn, user, body, extra) { try { return await fn(as(user, body, extra), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e) } }; } }
var READS = 0;
var RIG_FETCH = globalThis.fetch;
var NEWS_TABLE_MISSING = false, SHOWS_TABLE_MISSING = false, STORED_TABLE_MISSING = false;
globalThis.fetch = function (url, opts) {
  if (String(url).indexOf('/rest/v1/') !== -1) READS++;
  /* Before migration 133 the live database answers 404 for vp_monthly_news. */
  var u = String(url);
  if ((NEWS_TABLE_MISSING && u.indexOf('/rest/v1/vp_monthly_news') !== -1) || (SHOWS_TABLE_MISSING && u.indexOf('/rest/v1/vp_screen_shows') !== -1)
      || (STORED_TABLE_MISSING && u.indexOf('/rest/v1/vp_month_reports') !== -1))
    return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({ code: 'PGRST205' }); }, text: function () { return Promise.resolve('relation does not exist'); } });
  return RIG_FETCH(url, opts);
};

var gid = 0;
function P(session, dev, joined, extra) {
  var row = { id: 'pl' + (++gid), session_id: session, device_id: dev, is_test: false, kicked: false, joined_at: joined, played_at: null,
              email: 'person' + gid + '@example.com', first_name: 'Private', last_name: 'Person', mobile: '04000000' + ('0' + gid).slice(-2) };
  for (var k in (extra || {})) row[k] = extra[k];
  DB.vp_players.push(row); return row;
}
function world() {
  DB = {}; sent.length = 0; FAIL = {}; gid = 0; vprForget();
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royalhotel.com.au', contact_name: 'Sam Smith', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1' },
                           { id: 'f2', contact_email: 'boss@anchorpub.com.au', contact_name: 'Jo', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_2' },
                           { id: 'f3', contact_email: 'big@bigclub.com.au', plan: 'monthly', status: 'card_on_file' },
                           { id: 'f4', contact_email: 'dean@test.com.au', plan: 'monthly', status: 'card_on_file' },
                           { id: 'f5', contact_email: 'quiet@quietinn.com.au', plan: 'monthly', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' },
                  { id: VZ, name: 'The Anchor Pub', founding_id: 'f2', slug: 'anchor', status: 'active', timezone: 'Australia/Sydney', created_at: '2026-08-01T00:00:00Z' },
                  { id: VP, name: 'The Big Club', founding_id: 'f3', slug: 'big-club', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' },
                  { id: VT, name: 'Test Alpha', founding_id: 'f4', slug: 'test-alpha', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' },
                  { id: VQ, name: 'The Quiet Inn', founding_id: 'f5', slug: 'quiet-inn', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' }];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }, { auth_user_id: STAFF_ADMIN, role: 'staff', label: 'Helper' }];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: VA, role: 'owner', permissions: null },
                       { id: 's2', auth_user_id: MANAGER, venue_id: VA, role: 'manager', permissions: { players_optin: false } },
                       { id: 's3', auth_user_id: HOST, venue_id: VA, role: 'host', permissions: null },
                       { id: 's4', auth_user_id: MKT, venue_id: VA, role: 'marketing', permissions: { players_optin: false } },
                       { id: 's8', auth_user_id: OTHER_OWNER, venue_id: VZ, role: 'owner', permissions: null }];
  DB.vp_admin_audit = []; DB.vp_unsubscribes = [];
  DB.vp_sessions = [
    { id: 'S1', venue_id: VA, created_at: '2026-10-02T08:30:00Z', opened_at: '2026-10-02T08:30:00Z', ended_at: '2026-10-02T12:00:00Z' },
    { id: 'S2', venue_id: VA, created_at: '2026-10-09T08:30:00Z', opened_at: '2026-10-09T08:30:00Z', ended_at: '2026-10-09T12:00:00Z' },
    { id: 'S3', venue_id: VA, created_at: '2026-10-31T09:00:00Z', opened_at: '2026-10-31T09:00:00Z', ended_at: '2026-10-31T11:30:00Z' },
    { id: 'S3b', venue_id: VA, created_at: '2026-10-31T12:00:00Z', opened_at: '2026-10-31T12:00:00Z', ended_at: '2026-10-31T16:00:00Z' },
    { id: 'S4', venue_id: VA, created_at: '2026-09-30T14:00:00Z', opened_at: '2026-09-30T14:00:00Z', ended_at: '2026-09-30T16:00:00Z' },
    { id: 'S5', venue_id: VA, created_at: '2026-09-12T08:30:00Z', opened_at: '2026-09-12T08:30:00Z', ended_at: '2026-09-12T12:00:00Z' },
    { id: 'S6', venue_id: VA, created_at: '2026-08-20T08:30:00Z', opened_at: '2026-08-20T08:30:00Z', ended_at: '2026-08-20T12:00:00Z' },
    // The Anchor (Sydney, UTC+11 in October): three nights of 10 in September, one of 4 in October.
    { id: 'Z1', venue_id: VZ, created_at: '2026-09-04T08:00:00Z' }, { id: 'Z2', venue_id: VZ, created_at: '2026-09-11T08:00:00Z' },
    { id: 'Z3', venue_id: VZ, created_at: '2026-09-18T08:00:00Z' }, { id: 'Z4', venue_id: VZ, created_at: '2026-10-31T13:30:00Z' },
    { id: 'P1', venue_id: VP, created_at: '2026-10-10T08:00:00Z' },
    { id: 'T1', venue_id: VT, created_at: '2026-10-10T08:00:00Z' },
    { id: 'Q1', venue_id: VQ, created_at: '2026-09-05T08:00:00Z' }];
  DB.vp_games = [
    { id: 'g01', session_id: 'S1', format: 'trivia', started_at: '2026-10-02T09:00:00Z' },
    { id: 'g02', session_id: 'S1', format: 'musical', started_at: '2026-10-02T10:30:00Z' },
    { id: 'g03', session_id: 'S2', format: 'trivia', started_at: '2026-10-09T09:00:00Z' },
    { id: 'g04', session_id: 'S2', format: 'raffle', started_at: '2026-10-09T11:00:00Z' },
    { id: 'g05', session_id: 'S3b', format: 'bingo90', started_at: '2026-10-31T15:30:00Z' },      // 1:30am Sun 1 Nov in Brisbane
    { id: 'g06', session_id: 'S4', format: 'musical_bingo', started_at: '2026-09-30T15:30:00Z' }, // 1:30am Thu 1 Oct
    { id: 'g07', session_id: 'S5', format: 'trivia', started_at: '2026-09-12T09:00:00Z' },
    { id: 'gZ1', session_id: 'Z1', format: 'trivia', started_at: '2026-09-04T08:30:00Z' }, { id: 'gZ2', session_id: 'Z2', format: 'trivia', started_at: '2026-09-11T08:30:00Z' },
    { id: 'gZ3', session_id: 'Z3', format: 'trivia', started_at: '2026-09-18T08:30:00Z' },
    // 1:30am on 1 Nov in SYDNEY (UTC+11) is 14:30Z on the 31st: still October's last night.
    { id: 'gZ4', session_id: 'Z4', format: 'bingo90', started_at: '2026-10-31T14:30:00Z' },
    { id: 'gP1', session_id: 'P1', format: 'bingo90', started_at: '2026-10-10T09:00:00Z' },
    { id: 'gT1', session_id: 'T1', format: 'bingo90', started_at: '2026-10-10T09:00:00Z' },
    { id: 'gQ1', session_id: 'Q1', format: 'trivia', started_at: '2026-09-05T09:00:00Z' }];
  DB.vp_players = [];
  var d1a = P('S1', 'd1', '2026-10-02T08:40:00Z'), d2a = P('S1', 'd2', '2026-10-02T08:41:00Z'), d3a = P('S1', 'd3', '2026-10-02T08:42:00Z');
  var tst = P('S1', 'dT', '2026-10-02T08:43:00Z', { is_test: true }); P('S1', 'dK', '2026-10-02T08:44:00Z', { kicked: true });
  var t = '2026-10-09T08:50:00Z', pa = '2026-10-09T09:01:00Z';
  var d1b = P('S2', 'd1', t, { played_at: pa }), d2b = P('S2', 'd2', t, { played_at: pa }), d4b = P('S2', 'd4', t, { played_at: pa });
  var pap = P('S2', 'paper-ab12cd', t, { played_at: pa }); P('S2', 'd10', t);
  P('S3', 'd1', '2026-10-31T09:10:00Z'); P('S3', 'd1', '2026-10-31T09:20:00Z'); P('S3', 'd5', '2026-10-31T09:11:00Z');
  P('S3b', 'd5', '2026-10-31T12:05:00Z'); P('S3b', 'd6', '2026-10-31T12:06:00Z');
  var d7 = P('S4', 'd7', '2026-09-30T15:00:00Z'), d8 = P('S4', 'd8', '2026-09-30T15:01:00Z');
  var d1s = P('S5', 'd1', '2026-09-12T08:40:00Z'), d9 = P('S5', 'd9', '2026-09-12T08:41:00Z');
  P('S6', 'd4', '2026-08-20T08:40:00Z');
  ['Z1', 'Z2', 'Z3'].forEach(function (s, i) { for (var n = 0; n < 10; n++) P(s, 'z' + n, DB.vp_sessions.filter(function (x) { return x.id === s; })[0].created_at); });
  for (var n = 0; n < 4; n++) P('Z4', 'z' + n, '2026-10-31T13:40:00Z');
  for (var m = 0; m < 1500; m++) P('P1', 'big' + m, '2026-10-10T08:30:00Z');
  for (var q = 0; q < 7; q++) P('T1', 'tt' + q, '2026-10-10T08:30:00Z');
  for (var r = 0; r < 5; r++) P('Q1', 'q' + r, '2026-09-05T08:30:00Z');
  DB.v_vp_trivia_leaderboard = [
    { game_id: 'g01', player_id: d1a.id, display_name: 'The Quizzards', points: 30 },
    { game_id: 'g01', player_id: d2a.id, display_name: 'Pub Legends', points: 20 },
    { game_id: 'g01', player_id: d3a.id, display_name: 'Trivia Newbies', points: 10 },
    { game_id: 'g01', player_id: tst.id, display_name: 'Dean Testing', points: 99 },          // a test player: not a team, not a win
    { game_id: 'g03', player_id: d1b.id, display_name: 'the  quizzards ', points: 25 },
    { game_id: 'g03', player_id: d2b.id, display_name: 'Pub Legends', points: 25 },
    { game_id: 'g03', player_id: pap.id, display_name: 'Paper Tigers', points: 15 },
    { game_id: 'g03', player_id: d4b.id, display_name: 'Late Crew', points: 5 },
    { game_id: 'g07', player_id: d1s.id, display_name: 'September Team', points: 12 },
    { game_id: 'g07', player_id: d9.id, display_name: 'Other September', points: 8 },
    { game_id: 'gZ1', player_id: 'zz', display_name: 'Anchor Secret Team', points: 50 }];
  DB.vp_cards = [{ id: 'c1', game_id: 'g02', player_id: d1a.id }, { id: 'c2', game_id: 'g02', player_id: d2a.id },
                 { id: 'c3', game_id: 'g06', player_id: d7.id }, { id: 'c4', game_id: 'g06', player_id: d8.id }];
  DB.vp_game_reports = [{ id: 'rep1', venue_id: VA, format: 'bingo', players: 40, tickets: 80, started_at: '2026-10-16T09:00:00Z', ended_at: '2026-10-16T10:00:00Z', created_at: '2026-10-16T10:00:00Z' },
                        // inside S1's window: already S1's game, must not be counted twice
                        { id: 'rep2', venue_id: VA, format: 'bingo', players: 99, started_at: '2026-10-02T09:30:00Z', created_at: '2026-10-02T09:30:00Z' }];
  DB.vp_bingo_tickets = [];
  /* Slides counted by the TVs (migration 135): the Royal's two screens, October and September. Running
     totals per screen per night, so the month is the sum of the rows. */
  DB.vp_venue_screen = [{ venue_id: VA, slides: [{ head: 'Parma night, $22', image_url: 'https://db/storage/v1/object/public/vp/royal/parma-1.jpg' }, { tag: 'Live', head: 'Live music Saturday' }] }];
  DB.vp_screen_shows = [
    { venue_id: VA, night: '2026-10-02', screen_id: 'tvAAAAAA', slide_key: 'i:parma-1.jpg', shows: 120, seconds: 840 },
    { venue_id: VA, night: '2026-10-02', screen_id: 'tvBBBBBB', slide_key: 'i:parma-1.jpg', shows: 100, seconds: 700 },
    { venue_id: VA, night: '2026-10-02', screen_id: 'tvAAAAAA', slide_key: 't:Live music Saturday', shows: 80, seconds: 560 },
    { venue_id: VA, night: '2026-10-09', screen_id: 'tvAAAAAA', slide_key: 'auto:draws', shows: 50, seconds: 500 },
    { venue_id: VA, night: '2026-10-09', screen_id: 'tvAAAAAA', slide_key: 'i:old-promo.jpg', shows: 10, seconds: 70 },
    { venue_id: VA, night: '2026-09-20', screen_id: 'tvAAAAAA', slide_key: 'i:parma-1.jpg', shows: 40, seconds: 280 },
    { venue_id: VZ, night: '2026-10-05', screen_id: 'tvZZZZZZ', slide_key: 't:Anchor Secret Promo', shows: 999, seconds: 9990 }];
  DB.v_vp_player_optins = [{ venue_id: VA, first_name: 'Opted', email: 'optedin1@example.com', mobile: '0411111111', opted_in_at: '2026-10-05T10:00:00Z' },
                           { venue_id: VA, first_name: 'Opted', email: 'optedin2@example.com', mobile: '0411111112', opted_in_at: '2026-10-20T10:00:00Z' },
                           { venue_id: VA, first_name: 'Opted', email: 'optedin3@example.com', mobile: '0411111113', opted_in_at: '2026-10-31T15:00:00Z' },  // 1am on 1 Nov: October's night
                           { venue_id: VA, first_name: 'Opted', email: 'optedin4@example.com', mobile: '0411111114', opted_in_at: '2026-09-10T10:00:00Z' },
                           { venue_id: VZ, first_name: 'Not', email: 'notyours@example.com', mobile: '0422222222', opted_in_at: '2026-10-05T10:00:00Z' }];
  for (var o = 0; o < 1200; o++) DB.v_vp_player_optins.push({ venue_id: VP, email: 'p' + o + '@example.com', opted_in_at: '2026-10-10T10:00:00Z' });
}

(async function () {
  world();
  print('the 2am boundary, where the venue is');
  check('1:30am on 1 Nov in Brisbane is the 31st\'s night', vprNightKey('2026-10-31T15:30:00Z', 'Australia/Brisbane') === '2026-10-31');
  check('2:30am on 1 Nov in Brisbane is the 1st\'s night', vprNightKey('2026-10-31T16:30:00Z', 'Australia/Brisbane') === '2026-11-01');
  check('1:30am on 1 Nov in Sydney (daylight saving, UTC+11) is the 31st\'s night', vprNightKey('2026-10-31T14:30:00Z', 'Australia/Sydney') === '2026-10-31');
  check('the same instant in Brisbane is still before 2am too, and in Perth it is the 31st at 10:30pm', vprNightKey('2026-10-31T14:30:00Z', 'Australia/Perth') === '2026-10-31');
  check('the month the 1st reports on is the month before, on Brisbane\'s clock (at 1am it is still the 31st\'s night)', vprLastMonth(Date.parse('2026-11-02T00:00:00Z')) === '2026-10' && vprLastMonth(Date.parse('2026-10-31T15:00:00Z')) === '2026-09');

  print('one venue\'s month, counted by hand');
  var A = DB.vp_venues[0];
  var rep = (await vprMonth(ENV, [A], '2026-10', NOW))[VA], o = rep.this_month, s = rep.last_month;
  check('4 nights: 2, 9, 16 and 31 October', o.nights === 4 && o.night_list.map(function (n) { return n.night; }).join() === '2026-10-02,2026-10-09,2026-10-16,2026-10-31', o.night_list);
  check('6 games: two trivia, a musical, a raffle, two bingo (the report inside a session is not a second game)', o.games === 6, o.games);
  check('a night of games is not a drawn night', o.night_list.every(function (n) { return n.drawn === false; }));
  check('players a night: 3, 4, 40, 3', o.night_list.map(function (n) { return n.players; }).join() === '3,4,40,3', o.night_list);
  check('a test player and a kicked player are not players', o.night_list[0].players === 3);
  check('a phone that never showed life, in a session where others did, is not a player', o.night_list[1].players === 4);
  check('one phone twice in a night, or in two sessions on one night, is one player', o.night_list[3].players === 3);
  check('the game at 1:30am on 1 Nov is on Saturday 31 October\'s night', o.night_list[3].weekday === 'Saturday' && o.night_list[3].formats.join() === 'bingo90');
  check('50 players across the month, 13 a night (50 / 4, rounded)', o.player_visits === 50 && o.avg_per_night === 13, [o.player_visits, o.avg_per_night]);
  check('6 different phones: the paper team is a player, not a phone', o.unique_phones === 6, o.unique_phones);
  check('2 came back: one twice, one three times, most nights by one phone 3',
        o.returning === 2 && o.returning_times.two === 1 && o.returning_times.three === 1 && o.returning_times.four_plus === 0 && o.most_nights_one_phone === 3, [o.returning, o.returning_times, o.most_nights_one_phone]);
  check('across weeks: d4 last seen in August and d1 in September are back from before, 4 are new', o.back_from_before === 2 && o.new_phones === 4, [o.back_from_before, o.new_phones]);
  check('per game: trivia 3 and 4 (teams on the board), musical 2 (cards), bingo 40 and 3, raffle not a played game',
        o.formats.trivia.avg_players === 4 && o.formats.musical_bingo.avg_players === 2 && o.formats.bingo90.avg_players === 22 && o.formats.raffle.avg_players === null, o.formats);
  check('nights per game: trivia 2, bingo 2, musical 1, raffle 1', o.formats.trivia.nights === 2 && o.formats.bingo90.nights === 2 && o.formats.musical_bingo.nights === 1 && o.formats.raffle.nights === 1, o.formats);
  check('average a game 10 ((3 + 2 + 4 + 40 + 3) / 5, the raffle left out)', o.avg_per_game === 10, o.avg_per_game);
  check('busiest night Friday 16 October with 40, busiest game that bingo', o.busiest_night.night === '2026-10-16' && o.busiest_night.weekday === 'Friday' && o.busiest_night.players === 40
        && o.busiest_game.format === 'bingo90' && o.busiest_game.players === 40, [o.busiest_night, o.busiest_game]);
  var tt = o.top_teams.map(function (x) { return x.name + ':' + x.wins + ':' + x.points; }).join('|');
  check('top teams: The Quizzards 2 wins (however it was typed), Pub Legends 1 (a tie is a win each), then points',
        tt === 'The Quizzards:2:55|Pub Legends:1:45|Paper Tigers:0:15|Trivia Newbies:0:10|Late Crew:0:5', tt);
  check('a test player\'s team is not a team and its 99 is not the winning score', tt.indexOf('Dean Testing') === -1);
  check('3 opt-ins in October (the one at 1am on 1 Nov is October\'s night), 1 in September', o.optins === 3 && s.optins === 1, [o.optins, s.optins]);
  check('slides shown: 360 times over 2 nights, on up to 2 screens, 45 minutes (2,670 seconds)', o.ads && o.ads.shows === 360 && o.ads.nights === 2 && o.ads.screens === 2 && o.ads.minutes === 45, o.ads);
  var sl = (o.ads.slides || []).map(function (x) { return x.label + ':' + x.shows; }).join('|');
  check('per slide, named in the venue\'s own words: the Parma picture 220 (two screens add up), Live music 80, the draws board 50, a removed picture 10',
        sl === 'Parma night, $22:220|Live music Saturday:80|Members draws board:50|A picture slide no longer on your screen:10', sl);
  check('September\'s 40 are September\'s, and the comparison says so', s.ads.shows === 40 && rep.compare.ad_shows.now === 360 && rep.compare.ad_shows.was === 40);
  check('another venue\'s slides are not in it', JSON.stringify(rep).indexOf('Anchor Secret Promo') === -1);
  /* ROW 168, per ad: where each slide ran. HAND COUNT first (October 2026; night keys are the stored ones, the venue clock is the database's).
     a.jpg   10-30 tvA 10 (120 s) | 10-31 tvA 30 (600 s) + tvB 20 (300 s)   = 60 plays, 1,020 s = 17 min, 2 nights, most screens one night 2
             (11-01 tvC 99 and 09-30 tvC 77 are the neighbours' months and are not in October)
     Happy Hour (text)  10-30 tvA 40 (900 s) = 40 plays, 15 min, 1 night, 1 screen (tvB's row has 0 plays: not a screen)
     b.jpg   10-15 tvA 5 + tvB 5 + tvC 5 (60 s each) | 10-16 tvA 5 (60 s)  = 20 plays, 240 s = 4 min, 2 nights, 3 screens
     draws board (auto) 10-15 tvA 15 (180 s) = 15 plays, 3 min, 1 night
     Total 135 plays, 2,340 s = 39 min, 4 nights (15, 16, 30, 31), 3 screens (the 15th). Per ad plays add up to the total. */
  var R168 = [
    { night: '2026-10-31', screen_id: 'tvA', slide_key: 'i:a.jpg', shows: 30, seconds: 600 }, { night: '2026-10-31', screen_id: 'tvB', slide_key: 'i:a.jpg', shows: 20, seconds: 300 },
    { night: '2026-10-30', screen_id: 'tvA', slide_key: 'i:a.jpg', shows: 10, seconds: 120 }, { night: '2026-10-30', screen_id: 'tvA', slide_key: 't:Happy Hour', shows: 40, seconds: 900 },
    { night: '2026-10-30', screen_id: 'tvB', slide_key: 't:Happy Hour', shows: 0, seconds: 0 },
    { night: '2026-11-01', screen_id: 'tvC', slide_key: 'i:a.jpg', shows: 99, seconds: 999 }, { night: '2026-09-30', screen_id: 'tvC', slide_key: 'i:a.jpg', shows: 77, seconds: 777 },
    { night: '2026-10-15', screen_id: 'tvA', slide_key: 'auto:draws', shows: 15, seconds: 180 },
    { night: '2026-10-15', screen_id: 'tvA', slide_key: 'i:b.jpg', shows: 5, seconds: 60 }, { night: '2026-10-15', screen_id: 'tvB', slide_key: 'i:b.jpg', shows: 5, seconds: 60 },
    { night: '2026-10-15', screen_id: 'tvC', slide_key: 'i:b.jpg', shows: 5, seconds: 60 }, { night: '2026-10-16', screen_id: 'tvA', slide_key: 'i:b.jpg', shows: 5, seconds: 60 }];
  var ad168 = vprAds({ shows: R168, labels: { 'i:a.jpg': 'Alpha', 'i:b.jpg': 'Beta', 't:Happy Hour': 'Happy Hour' } }, '2026-10');
  var by168 = {}; ad168.slides.forEach(function (x) { by168[x.key] = x; });
  check('row 168: per ad, a.jpg 60 plays 17 min on 2 nights, up to 2 screens (11-01 and 09-30 are not October)', by168['i:a.jpg'].shows === 60 && by168['i:a.jpg'].minutes === 17 && by168['i:a.jpg'].nights === 2 && by168['i:a.jpg'].screens === 2, by168['i:a.jpg']);
  check('row 168: Happy Hour 40 plays on 1 night on 1 screen (a row with 0 plays is not a screen)', by168['t:Happy Hour'].shows === 40 && by168['t:Happy Hour'].nights === 1 && by168['t:Happy Hour'].screens === 1, by168['t:Happy Hour']);
  check('row 168: b.jpg 20 plays 4 min on 2 nights, 3 screens on one night; the draws board 15 plays 1 night', by168['i:b.jpg'].shows === 20 && by168['i:b.jpg'].minutes === 4 && by168['i:b.jpg'].nights === 2 && by168['i:b.jpg'].screens === 3 && by168['auto:draws'].shows === 15 && by168['auto:draws'].nights === 1, by168);
  check('row 168: the totals a venue already saw do not move: 135 plays, 39 min, 4 nights, 3 screens, and the per ad plays add up to 135',
        ad168.shows === 135 && ad168.minutes === 39 && ad168.nights === 4 && ad168.screens === 3 && ad168.slides.reduce(function (t, x) { return t + x.shows; }, 0) === 135, ad168);
  /* The same answer a second way: no Sets, no per night maps, just filters over the raw rows. */
  var inOct = R168.filter(function (r) { return r.shows > 0 && r.night.indexOf('2026-10') === 0; });
  function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
  var indep = uniq(inOct.map(function (r) { return r.slide_key; })).every(function (k) {
    var rs = inOct.filter(function (r) { return r.slide_key === k; }), ns = uniq(rs.map(function (r) { return r.night; }));
    var most = 0; ns.forEach(function (n) { var c = uniq(rs.filter(function (r) { return r.night === n; }).map(function (r) { return r.screen_id; })).length; if (c > most) most = c; });
    var sum = 0; rs.forEach(function (r) { sum += r.shows; });
    return by168[k].shows === sum && by168[k].nights === ns.length && by168[k].screens === most;
  });
  check('row 168: an independent recount over the raw rows gives the same plays, nights and screens for every ad', indep);
  check('row 168: the same screen on two nights is 1 screen, two screens on one night are 2 (a.jpg: tvA on both nights, tvB on one)', by168['i:a.jpg'].screens === 2 && by168['i:a.jpg'].nights === 2);
  check('row 168: before migration 135 (null) or with no rows, no per ad counts and no screens', vprAds({ shows: null }, '2026-10') === null && vprAds({ shows: [] }, '2026-10').shows === 0 && vprAds({ shows: [] }, '2026-10').slides.length === 0);
  check('row 168: words per ad say the days only: a.jpg "on 2 days", Happy Hour "on 1 day", the draws board nothing, an old stored copy nothing',
        vprSlideWhere(by168['i:a.jpg']) === 'on 2 days' && vprSlideWhere(by168['t:Happy Hour']) === 'on 1 day' && vprSlideWhere(by168['auto:draws']) === '' && vprSlideWhere({ key: 'i:x.jpg', label: 'X', shows: 4, minutes: 1 }) === '' && vprSlideWhere(null) === '');
  check('row 168: the words say days, never screens or people (no viewers, reach, seen by, dashes)', !/screen|TV|device|viewer|reach|seen by|people|-|–|—/i.test(vprSlideWhere(by168['i:a.jpg']) + vprSlideWhere(by168['i:b.jpg'])));
  /* ONE TV, closed and reopened the same night: its tally id is new, so the data reads 2 screens. That is why a venue is never told a screen count. */
  var re168 = vprAds({ shows: [{ night: '2026-10-12', screen_id: 'before-reopen', slide_key: 'i:a.jpg', shows: 20, seconds: 240 }, { night: '2026-10-12', screen_id: 'after-reopen', slide_key: 'i:a.jpg', shows: 30, seconds: 360 }], labels: { 'i:a.jpg': 'Alpha' } }, '2026-10').slides[0];
  check('row 168: one TV reopened the same night: 50 plays on 1 day, the data holds 2 ids, and the venue reads only "on 1 day"',
        re168.shows === 50 && re168.nights === 1 && re168.screens === 2 && vprSlideWhere(re168) === 'on 1 day', [re168, vprSlideWhere(re168)]);
  var pageSrc = read('venueplay/app/report.html');
  var whereSrc = (/function where\(x\)\{[\s\S]*?\n    \}/.exec(pageSrc) || [''])[0];
  var pageWhere = whereSrc ? (0, eval)('(' + whereSrc + ')') : function () { return 'no where() on the page'; };
  check('row 168: the venue page says the same days and no screen count, auto slides left out',
        pageWhere(by168['i:a.jpg']) === ', on 2 days' && pageWhere(re168) === ', on 1 day' && pageWhere(by168['auto:draws']) === '' && /on screen"\+where\(x\)/.test(pageSrc), [pageWhere(by168['i:a.jpg']), pageWhere(re168)]);
  var drawnOnly = vprFigures({ id: 'x', timezone: 'Australia/Brisbane' }, { sessions: [{ id: 'R1', created_at: '2026-10-07T08:00:00Z' }],
    games: [{ id: 'gr', session_id: 'R1', format: 'raffle', started_at: '2026-10-07T09:00:00Z' }], players: [], boards: [], cards: [], reports: [], optins: [] }, '2026-10');
  check('a night of only a raffle is a night, said as drawn for the room, and in no per-game average', drawnOnly.nights === 1 && drawnOnly.night_list[0].drawn === true && drawnOnly.avg_per_game === 0, drawnOnly.night_list);
  vprForget(); SHOWS_TABLE_MISSING = true;
  var noTable = (await vprMonth(ENV, [A], '2026-10', NOW))[VA].this_month;
  check('before migration 135 the report still adds up, and adverts say not counted (null), never 0', noTable.ads === null && noTable.player_visits === 50 && noTable.ad_shows === 0, noTable.ads);
  SHOWS_TABLE_MISSING = false;
  print('the month before, from the same reads');
  check('September: 12 Sep and the musical at 1:30am on 1 Oct (30 Sep\'s night)', s.nights === 2 && s.night_list.map(function (n) { return n.night; }).join() === '2026-09-12,2026-09-30', s.night_list);
  check('September: 4 players, 4 phones, nobody back twice, all 4 new (August\'s d4 did not play in September)', s.player_visits === 4 && s.unique_phones === 4 && s.returning === 0 && s.new_phones === 4, [s.player_visits, s.unique_phones, s.returning, s.new_phones]);
  check('the comparison: nights 4 from 2 (+100%), players 50 from 4', rep.compare.nights.diff === 2 && rep.compare.nights.pct === 100 && rep.compare.player_visits.was === 4 && rep.compare.player_visits.now === 50, rep.compare.nights);
  check('a finished month is marked finished', rep.finished === true);

  print('pages past the 1,000-row ceiling');
  var big = (await vprMonth(ENV, [DB.vp_venues[2]], '2026-10', NOW))[VP].this_month;
  check('a night of 1,500 phones counts 1,500, not the first page', big.player_visits === 1500 && big.unique_phones === 1500, [big.player_visits, big.unique_phones]);
  check('1,200 opt-ins count 1,200', big.optins === 1200, big.optins);

  print('a finished month is kept, so a second look costs nothing');
  READS = 0; await vprMonth(ENV, [A], '2026-10', NOW);
  check('the second ask for the same finished month reads nothing', READS === 0, READS);
  READS = 0; await vprMonth(ENV, [A], '2026-11', NOW);
  check('a month still running is read every time', READS > 0, READS);

  /* "PAPER TEAM 3" IS A TABLE NUMBER, NOT A TEAM (live fault found in the Jobs row 266 review, 18 Nov 2026).
     A paper team the host scores without typing a name is labelled "Paper team <n>" (ensurePaperPlayer, game
     Worker). The report merged teams by name, so table 3 on four different nights added up to one "Paper team 3"
     that topped the month. The Paper Venue, Brisbane, October, by hand:
       Thu 8 Oct   Paper team 3 40, Brainiacs 30, Paper Tigers 25 (a named paper team, kept)
       Thu 15 Oct  "paper  TEAM 3 " 45, Brainiacs 35, Paper card 2 5
       Thu 22 Oct  Brainiacs 20, Paper Team 7 Legends 18 (a name, kept), Paper team 3 10
       Thu 29 Oct  1,100 named teams on 1 point each, then Paper team 3 50 and Brainiacs 2: past the 1,000-row page
     = Brainiacs 1 win (22 Oct; the paper rows still set the top score on the other nights), 87 points. Before the fix
     "Paper team 3" came first with 3 wins and 145 points. */
  print('a paper team with no name is a table number, never a top team');
  var VX = 'a0000000-0000-4000-8000-0000000000ee', X = { id: VX, name: 'The Paper Venue', slug: 'paper-venue', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' };
  var xboard = [];
  [['X1', '2026-10-08', [['Paper team 3', 40], ['Brainiacs', 30], ['Paper Tigers', 25]]],
   ['X2', '2026-10-15', [['paper  TEAM 3 ', 45], ['Brainiacs', 35], ['Paper card 2', 5]]],
   ['X3', '2026-10-22', [['Brainiacs', 20], ['Paper Team 7 Legends', 18], ['Paper team 3', 10]]],
   ['X4', '2026-10-29', (function () { var a = []; for (var f = 0; f < 1100; f++) a.push(['Filler ' + ('000' + f).slice(-4), 1]); return a.concat([['Paper team 3', 50], ['Brainiacs', 2]]); })()]
  ].forEach(function (n) {
    DB.vp_sessions.push({ id: n[0], venue_id: VX, created_at: n[1] + 'T08:30:00Z', opened_at: n[1] + 'T08:30:00Z', ended_at: n[1] + 'T12:00:00Z' });
    DB.vp_games.push({ id: 'g' + n[0], session_id: n[0], format: 'trivia', started_at: n[1] + 'T09:00:00Z' });
    n[2].forEach(function (row, i) {
      var paper = /^paper/i.test(row[0]);
      var pl = P(n[0], (paper ? 'paper-' : 'x') + n[0] + '-' + i, n[1] + 'T08:40:00Z', { played_at: n[1] + 'T09:01:00Z' });
      xboard.push({ game_id: 'g' + n[0], player_id: pl.id, display_name: row[0], points: row[1] });
    });
  });
  Array.prototype.push.apply(DB.v_vp_trivia_leaderboard, xboard);
  var xo = (await vprMonth(ENV, [X], '2026-10', NOW))[VX].this_month;
  var xt = xo.top_teams.map(function (x) { return x.name + ':' + x.wins + ':' + x.points; }).join('|');
  check('top teams: Brainiacs 1 win and 87 points, then the named paper teams, then the 1-point teams by name',
        xt === 'Brainiacs:1:87|Paper Tigers:0:25|Paper Team 7 Legends:0:18|Filler 0000:0:1|Filler 0001:0:1', xt);
  check('no "Paper team <n>" or "Paper card <n>" is ever listed, however it was typed',
        xo.top_teams.every(function (x) { return !/^paper (team|card) \d+$/i.test(x.name.replace(/\s+/g, ' ').trim()); }), xt);
  check('table 3 on four nights did not add up into one team that topped the month', xo.top_teams[0].name === 'Brainiacs' && xt.toLowerCase().indexOf('paper team 3') === -1, xt);
  check('a paper row still sets its night\'s top score: Brainiacs did not win 8, 15 or 29 October', xo.top_teams[0].wins === 1, xo.top_teams[0]);
  check('the scores past the first 1,000 board rows are read (29 Oct: Brainiacs 2 is in the 87)', xo.top_teams[0].points === 87, xo.top_teams[0]);
  check('an unnamed paper team is still a player on its night (3, 3, 3 and 1,102)', xo.night_list.map(function (n) { return n.players; }).join() === '3,3,3,1102', xo.night_list);
  /* ONE RULE: the source file vp-team-tally.js and the billing Worker's copy give the same answer on a paper board. */
  var srcTally = new Function(read('venueplay-backend/worker/vp-team-tally.js') + '\nreturn vpTeamTally;')();
  var pb = [[{ display_name: 'Paper team 3', points: 40 }, { display_name: 'Brainiacs', points: 30 }, { display_name: 'Paper Card 9', points: 2 }],
            [{ display_name: 'Brainiacs', points: 20 }, { display_name: ' paper team  3', points: 10 }, { display_name: 'Paper team 3s', points: 5 }]];
  var srcOut = JSON.stringify(srcTally(pb)), workerOut = JSON.stringify(vpTeamTally(pb));
  check('the source file and the billing Worker\'s copy agree on a paper board', srcOut === workerOut, [srcOut, workerOut]);
  check('and the answer is Brainiacs (1 win, 50) and "Paper team 3s" (a name, kept), nothing else',
        workerOut === JSON.stringify([{ name: 'Brainiacs', wins: 1, games: 2, points: 50, best: 30 }, { name: 'Paper team 3s', wins: 0, games: 1, points: 5, best: 5 }]), workerOut);

  print('the venue sees its own, and only its own');
  world();
  var r1 = await call(vpbMonthReport, OWNER, { venue_id: VA, month: '2026-10' });
  check('the owner gets their month', r1.status === 200 && r1.body.report.this_month.player_visits === 50, r1.body.error || r1.status);
  var j1 = JSON.stringify(r1.body);
  check('nothing of any other venue is in it: no Anchor, no Big Club, no other team', !/Anchor|Big Club|Test Alpha|Secret Team|notyours/.test(j1));
  check('and not one player name, email or mobile', !/Private|Person|example\.com|04000000|0411111|Opted/.test(j1));
  check('it lists the months they can pick, newest first, back to when they joined', r1.body.months[0] === '2026-11' && r1.body.months.indexOf('2026-08') !== -1 && r1.body.months.indexOf('2026-07') === -1, r1.body.months);
  /* Dean, 3 Nov 2026: with no nights yet, the report said "pick a venue". No venue named is the login's first venue. */
  var VB2 = 'a0000000-0000-4000-8000-0000000000b2';
  DB.vp_venues.push({ id: VB2, name: 'The Royal Annex', founding_id: 'f1', slug: 'royal-annex', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-02T00:00:00Z' });
  DB.vp_venue_staff.push({ id: 's1b', auth_user_id: OWNER, venue_id: VB2, role: 'owner', permissions: null });
  var r0 = await call(vpbMonthReport, OWNER, { month: '2026-10' });
  check('CONTROL: this owner has two venues on the account', (r0.body.venues || []).length === 2, r0.body.venues || r0.body);
  DB.vp_venues = DB.vp_venues.filter(function (v) { return v.id !== VB2; });
  DB.vp_venue_staff = DB.vp_venue_staff.filter(function (x) { return x.id !== 's1b'; });
  check('no venue named: the report opens on one of their own venues, never "Pick one of your venues"',
    r0.status === 200 && !!r0.body.venue && (r0.body.venues || []).some(function (v) { return v.id === r0.body.venue.id; }) && !/Pick one/.test(JSON.stringify(r0.body)), r0.body.error || r0.status);
  var r2 = await call(vpbMonthReport, OWNER, { venue_id: VZ, month: '2026-10' });
  check('another account\'s venue id is refused, not answered', r2.status === 400 && !r2.body.report, r2.body);
  check('the other owner sees their own, and none of the Royal', (await call(vpbMonthReport, OTHER_OWNER, { venue_id: VZ, month: '2026-10' })).body.report.venue_name === 'The Anchor Pub');
  check('a manager sees the counts', (await call(vpbMonthReport, MANAGER, { venue_id: VA, month: '2026-10' })).status === 200);
  var mk = await call(vpbMonthReport, MKT, { venue_id: VA, month: '2026-10' });
  check('a marketing login sees the counts, the same numbers', mk.status === 200 && mk.body.report.this_month.player_visits === 50, mk.body);
  var hr = await call(vpbMonthReport, HOST, { venue_id: VA, month: '2026-10' });
  check('a host is refused, and told who the report is for', hr.status === 403 && /owner, managers and marketing/.test(hr.body.error) && !hr.body.report, hr.body);
  check('a stranger is refused', (await call(vpbMonthReport, U(77), { venue_id: VA, month: '2026-10' })).status === 403);
  var va = await call(vpbMonthReport, ADMIN, { venue_id: VZ, month: '2026-10' }, { 'X-VP-Venue': VZ });
  check('HQ through View as gets the venue it is viewing', va.status === 200 && va.body.report.venue_id === VZ, va.body);
  check('and View as one venue cannot ask for another', (await call(vpbMonthReport, ADMIN, { venue_id: VA, month: '2026-10' }, { 'X-VP-Venue': VZ })).status === 400);
  check('a month that has not started is refused', (await call(vpbMonthReport, OWNER, { venue_id: VA, month: '2026-12' })).status === 400);
  check('nonsense for a month is refused', (await call(vpbMonthReport, OWNER, { venue_id: VA, month: '2026-13' })).status === 400);
  FAIL['vp_players:GET'] = 2;
  var down = await call(vpbMonthReport, OWNER, { venue_id: VA, month: '2026-09' });
  check('a failed page is an error to try again, never a short report', down.status === 503 && !down.body.report, down.body);
  FAIL = {};

  print('HQ: every venue, the totals and who is trending down');
  world();
  check('a venue login cannot open it', (await call(vpaHandleMonthReport, OWNER, { month: '2026-10' })).status === 403);
  var first = await call(vpaHandleMonthReport, ADMIN, { month: '2026-10' });
  check('opening HQ with no stored copy says so and adds nothing up', first.status === 200 && first.body.stored === false && !first.body.totals && /Refresh/.test(first.body.note), first.body);
  check('an HQ staff login cannot refresh it', (await call(vpaHandleMonthReport, STAFF_ADMIN, { month: '2026-10', refresh: true })).status === 403);
  var hq = await call(vpaHandleMonthReport, ADMIN, { month: '2026-10', refresh: true });
  var hb = hq.body || {};
  check('an owner\'s Refresh works it out and keeps it', hq.status === 200 && hb.ok && hb.stored === true && DB.vp_month_reports.length === 1 && hb.made_by === 'Dean', hb.error || hb.note);
  var byId = {}; (hb.venues || []).forEach(function (v) { byId[v.venue_id] = v; });
  check('a row for every venue that ran something, test venues marked', byId[VA] && byId[VZ] && byId[VP] && byId[VT] && byId[VT].test === true && byId[VA].test === false, Object.keys(byId));
  check('totals leave the test venue out: 50 + 4 + 1,500 players, 4 + 1 + 1 nights', hb.totals.player_visits === 1554 && hb.totals.nights === 6 && hb.totals.venues_with_nights === 3, hb.totals);
  check('the per-venue row agrees with the venue\'s own report', byId[VA].player_visits === 50 && byId[VA].returning === 2 && byId[VA].new_phones === 4 && byId[VA].top_team === 'The Quizzards', byId[VA]);
  var churn = (hb.churn || []).map(function (c) { return c.venue_id + ':' + c.level; }).join();
  check('the Quiet Inn stopped (a night in September, none in October) and the Anchor is down (30 to 4)', churn === VQ + ':stopped,' + VZ + ':down', hb.churn);
  check('the Sydney venue\'s 1:30am bingo is on its October night', byId[VZ].nights === 1 && byId[VZ].player_visits === 4, byId[VZ]);
  check('slides shown in the totals: 360 at the Royal, the Anchor\'s 999, test venues out', hb.totals.ad_shows === 1359 && hb.totals.ad_venues === 2 && byId[VA].ads.shows === 360, [hb.totals.ad_shows, hb.totals.ad_venues]);
  READS = 0;
  var again = await call(vpaHandleMonthReport, ADMIN, { month: '2026-10' });
  check('row 168: HQ carries the screens too (the Royal 2), the same number the venue sees', byId[VA].ads.screens === 2 && byId[VA].ads.nights === 2, byId[VA].ads);
  check('opening HQ again reads the login and ONE stored row, and it is the same answer', READS === 2 && again.body.stored === true && again.body.totals.player_visits === 1554, [READS, again.body.stored]);
  check('a staff login can open the stored copy', (await call(vpaHandleMonthReport, STAFF_ADMIN, { month: '2026-10' })).body.totals.player_visits === 1554);
  vprForget();
  DB.vp_admin_audit.push({ id: 'a1', action: 'venue_marked_test', target: 'venue:' + VP, created_at: '2026-10-01T00:00:00Z' });
  vprForget();
  var hq2 = (await call(vpaHandleMonthReport, ADMIN, { month: '2026-10', refresh: true })).body;
  check('a venue marked test in HQ comes out of the totals too, and Refresh replaced the one stored row', hq2.totals.player_visits === 54 && DB.vp_month_reports.length === 1 && DB.vp_month_reports[0].data.totals.player_visits === 54, hq2.totals.player_visits);
  print('the stored copy is made on the 1st, once, and nothing is read outside those hours');
  world();
  READS = 0;
  check('mid month: nothing read', (await vprStoreHqMonth(ENV, Date.parse('2026-11-12T17:00:00Z'))).waiting === true && READS === 0, READS);
  check('the 1st at 8pm: nothing read', (await vprStoreHqMonth(ENV, Date.parse('2026-11-01T10:00:00Z'))).waiting === true && READS === 0, READS);
  var made = await vprStoreHqMonth(ENV, Date.parse('2026-10-31T17:00:00Z'));
  check('3am on the 1st: October is made and kept, with the MONTHLY_REPORTS switch off', made.made === '2026-10' && DB.vp_month_reports.length === 1 && DB.vp_month_reports[0].data.totals.player_visits === 1554 && sent.length === 0, made);
  READS = 0;
  check('the next tick reads one row and adds nothing up', (await vprStoreHqMonth(ENV, Date.parse('2026-10-31T18:00:00Z'))).already === true && READS === 1, READS);
  world(); STORED_TABLE_MISSING = true;
  check('before migration 136 the 1st does nothing more than one read', (await vprStoreHqMonth(ENV, Date.parse('2026-10-31T17:00:00Z'))).missing === true);
  var nostore = await call(vpaHandleMonthReport, ADMIN, { month: '2026-10' });
  check('and HQ says the stored copy needs migration 136', nostore.body.stored === false && /migration 136/.test(nostore.body.note), nostore.body);
  var ref136 = await call(vpaHandleMonthReport, ADMIN, { month: '2026-10', refresh: true });
  check('Refresh still works it out, and says it could not keep it', ref136.status === 200 && ref136.body.stored === false && ref136.body.totals.player_visits === 1554 && /136/.test(ref136.body.note), ref136.body.note);
  STORED_TABLE_MISSING = false;

  print('the email');
  world();
  var repA = (await vprMonth(ENV, [DB.vp_venues[0]], '2026-10', NOW))[VA];
  var mail = await vprEmailHtml(ENV, DB.vp_venues[0], repA, { to: 'owner@royalhotel.com.au', contactName: 'Sam Smith' });
  var h = mail.html;
  check('subject: Your October at The Royal Hotel', mail.subject === 'Your October at The Royal Hotel', mail.subject);
  check('first name only in the greeting', /Good (morning|afternoon|evening), Sam\./.test(h) && h.indexOf('Smith') === -1);
  check('the four numbers are the counted ones: 4 nights, 50 players, 6 phones, 2 came back',
        />4<\/div>[\s\S]{0,120}nights with a game on/.test(h) && />50<\/div>/.test(h) && />6<\/div>[\s\S]{0,80}different phones/.test(h) && />2<\/div>[\s\S]{0,80}came back/.test(h));
  check('how many times: 1 came twice, 1 came three times', /1 came twice, 1 came three times/.test(h));
  check('the busiest night in words', /Friday 16 October<\/b>, with <b>40 players/.test(h));
  check('top team, by name, which the TV already showed', /1\. The Quizzards/.test(h));
  /* 18 Nov 2026 (Jobs row 452): the one-line "said yes to hearing from you" is replaced by "Your subscribers", by source,
     counted by hand in tools/test-subscribers-by-source.js. This world ticks nobody's box, so neither is in its email. */
  check('opt-ins as a count', !/said yes to hearing from you/.test(h) && !/Your subscribers/.test(h));
  var slideRows = h.slice(h.indexOf('<table', h.indexOf('on screen <b>')), h.indexOf('What players thought') > 0 ? h.indexOf('What players thought') : h.indexOf('Compared with'));
  check('row 168: in the email the days sit on a small line under the slide name, the right side is only the plays, no screen count',
        /Parma night, \$22<br><span style="[^"]*font-size:12\.5px">on 1 day<\/span>[\s\S]{0,200}<b>220 times<\/b>/.test(h) && /Live music Saturday<br><span[^>]*>on 1 day<\/span>[\s\S]{0,200}<b>80 times<\/b>/.test(h) && /Members draws board<\/td>[\s\S]{0,200}<b>50 times<\/b>/.test(h) && !/up to|screens/i.test(slideRows), slideRows);
  check('the screen: 360 times, 45 minutes, 2 nights, 2 screens, the Parma picture first', /on screen <b>360 times<\/b>, about <b>45 minutes<\/b> in all, across 2 days and up to 2 screens/.test(h) && /Parma night, \$22[\s\S]{0,200}220 times/.test(h));
  var noName = await vprEmailHtml(ENV, DB.vp_venues[0], repA, { to: 'owner@royalhotel.com.au', contactName: 'Manager' });
  check('with no first name the greeting still reads naturally', /Good (morning|afternoon|evening), team at The Royal Hotel\./.test(noName.html));
  var emptyNight = JSON.parse(JSON.stringify(repA)); emptyNight.this_month.night_list[0].players = 0;
  var en = await vprEmailHtml(ENV, DB.vp_venues[0], emptyNight, { to: 'owner@royalhotel.com.au' });
  check('a night nobody joined says so in grey, not "0 players"', /no players joined/.test(en.html) && !/>0 players</.test(en.html));
  check('compared with September', /Compared with September/.test(h) && /50 <span[^>]*>\(4\)/.test(h));
  check('no player\'s name, email or mobile anywhere in it', !/Private|Person|example\.com|04000000|0411111|Opted/.test(h));
  check('no em dash', h.indexOf('\u2014') === -1 && mail.subject.indexOf('\u2014') === -1);
  check('venueplay, ABN, and never Gflam', /venueplay, ABN 35 679 383 049/.test(h) && !/gflam/i.test(h));
  var links = (h.match(/href="[^"]+"/g) || []).map(function (x) { return x.slice(6, -1); });
  check('every link is our own domain, none .dev', links.length >= 3 && links.every(function (l) { return /^(https:\/\/(www\.)?venueplay\.com\.au\/|https:\/\/api\.venueplay\.com\.au\/|tel:)/.test(l); }) && !/\.dev\b|workers\.dev/.test(h), links);
  check('the button opens that month for that venue in their account', h.indexOf('https://www.venueplay.com.au/app/report.html?venue=' + VA + '&amp;month=2026-10') !== -1);
  check('it has an unsubscribe link', /unsubscribe\?e=owner%40royalhotel\.com\.au/.test(h));
  var quiet = await vprEmailHtml(ENV, DB.vp_venues[4], (await vprMonth(ENV, [DB.vp_venues[4]], '2026-10', NOW))[VQ], { to: 'quiet@quietinn.com.au' });
  check('a venue with no October nights is told plainly, with last month\'s numbers', /No games ran in October\. In September you ran 1 night with 5 players/.test(quiet.html), quiet.html.slice(0, 200));

  print('the sender: off until Dean switches it on');
  world();
  READS = 0;
  var off = await vprMonthlySweep(ENV, Date.parse('2026-11-02T00:00:00Z'));
  check('with no switch it sends nothing and reads nothing', off.off === true && sent.length === 0 && READS === 0, [off, READS]);
  var ENVON = Object.assign({}, ENV, { MONTHLY_REPORTS: 'on', VP_UNSUB_SECRET: 'u' });
  check('anything but exactly "on" is off', (await vprMonthlySweep(Object.assign({}, ENV, { MONTHLY_REPORTS: 'yes' }), Date.parse('2026-11-02T00:00:00Z'))).off === true && sent.length === 0);
  check('switched on, mid month: nothing', (await vprMonthlySweep(ENVON, Date.parse('2026-11-12T17:00:00Z'))).waiting === true && sent.length === 0);
  check('switched on, the 1st at 8pm: nothing (a game night)', (await vprMonthlySweep(ENVON, Date.parse('2026-11-01T10:00:00Z'))).waiting === true && sent.length === 0);
  /* DEAN'S SEND WINDOW (9 Nov 2026 audit): never 2am, never a weekend, never past the first week. */
  check('switched on, Tue 1 Dec at 2am Brisbane: nothing (it used to send 2am to 7am)', (await vprMonthlySweep(ENVON, Date.parse('2026-11-30T16:00:00Z'))).waiting === true && sent.length === 0);
  check('switched on, Sun 1 Nov 10am: nothing (a weekend waits for Monday)', (await vprMonthlySweep(ENVON, Date.parse('2026-11-01T00:00:00Z'))).waiting === true && sent.length === 0);
  check('switched on, Mon 2 Nov 12:30pm (the lunch gap) and 5pm: nothing', (await vprMonthlySweep(ENVON, Date.parse('2026-11-02T02:30:00Z'))).waiting === true && (await vprMonthlySweep(ENVON, Date.parse('2026-11-02T07:00:00Z'))).waiting === true && sent.length === 0);
  check('the window, read alone: Tue 1 Dec 9am and 2pm yes; the 8th at 10am no', vprInSendWindow(Date.parse('2026-11-30T23:00:00Z')) && vprInSendWindow(Date.parse('2026-12-01T04:00:00Z')) && !vprInSendWindow(Date.parse('2026-12-08T00:00:00Z')));
  DB.vp_unsubscribes.push({ email: 'boss@anchorpub.com.au' });
  var run1 = await vprMonthlySweep(ENVON, Date.parse('2026-11-02T00:00:00Z'));    // 10am Mon 2 Nov in Brisbane (the window, 9 Nov 2026)
  var tos = sent.map(function (m) { return m.to[0]; }).sort().join();
  check('3am on the 1st: the Royal, the Big Club and the Quiet Inn get October', run1.month === '2026-10' && tos === 'big@bigclub.com.au,owner@royalhotel.com.au,quiet@quietinn.com.au', [run1, tos]);
  var why = {}; DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_skipped'; }).forEach(function (a) { why[a.target] = a.detail.why; });
  check('the test venue and the unsubscribed contact are skipped, and the reason is recorded', why['month-report:' + VT + ':2026-10'] === 'test venue' && why['month-report:' + VZ + ':2026-10'] === 'unsubscribed', why);
  var royal = sent.filter(function (m) { return m.to[0] === 'owner@royalhotel.com.au'; })[0];
  check('the email sent is the counted one, with the one-click unsubscribe headers', royal && royal.subject === 'Your October at The Royal Hotel' && />50<\/div>/.test(royal.html)
        && royal.headers && /api\.venueplay\.com\.au\/unsubscribe/.test(royal.headers['List-Unsubscribe'] || '') && royal.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', royal && royal.headers);
  check('each send is recorded', DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent'; }).length === 3);
  var run2 = await vprMonthlySweep(ENVON, Date.parse('2026-11-02T01:00:00Z'));
  check('the next tick sends nobody twice', sent.length === 3 && run2.sent === 0, run2);
  world();
  var ENV1 = Object.assign({}, ENVON, { MONTHLY_REPORTS_BATCH: '1' });
  await vprMonthlySweep(ENV1, Date.parse('2026-11-02T00:00:00Z'));
  var afterOne = sent.length + DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_skipped'; }).length;
  check('a batch of one does one venue a tick', afterOne === 1, afterOne);
  await vprMonthlySweep(ENV1, Date.parse('2026-11-02T01:00:00Z'));
  var afterTwo = sent.length + DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_skipped'; }).length;
  check('and the next tick moves on to the NEXT venue, not the one already done (the batch is taken from the venues not yet done)', afterTwo === 2, afterTwo);
  /* EACH VENUE ON ITS OWN CLOCK (review of INBOX 1077, 3 Dec 2026; Dean's send window is venue local time, 7 Nov). The
     window was 9 to 12 and 2 to 5 BRISBANE for everyone, so a Perth pub got its report at 7am Perth. */
  check('the window on the venue\'s state clock: 10am Mon 2 Nov Brisbane is 8am in Perth (shut); noon Brisbane is 10am Perth (open), shut in Brisbane',
        vprInSendWindow(Date.parse('2026-11-02T00:00:00Z'), 'QLD') && !vprInSendWindow(Date.parse('2026-11-02T00:00:00Z'), 'WA')
        && vprInSendWindow(Date.parse('2026-11-02T02:00:00Z'), 'WA') && !vprInSendWindow(Date.parse('2026-11-02T02:00:00Z'), 'QLD'));
  check('Sydney in daylight saving: 8am Brisbane on Mon 2 Nov is 9am in Sydney (open), and no state is Brisbane\'s clock',
        vprInSendWindow(Date.parse('2026-11-01T22:00:00Z'), 'NSW') && !vprInSendWindow(Date.parse('2026-11-01T22:00:00Z'), null) && !vprInSendWindow(Date.parse('2026-11-01T22:00:00Z')));
  world();
  DB.vp_venues[0].au_state = 'WA'; DB.vp_venues[0].timezone = 'Australia/Perth';   // The Royal Hotel, in Perth for this check
  var w1 = await vprMonthlySweep(ENVON, Date.parse('2026-11-02T00:00:00Z'));          // 10am Brisbane, 8am Perth
  var w1to = sent.map(function (m) { return m.to[0]; }).sort().join();
  check('10am Brisbane (8am Perth): the Brisbane venues get theirs, the Perth venue waits for its own window',
        w1to === 'big@bigclub.com.au,boss@anchorpub.com.au,quiet@quietinn.com.au' && w1.left >= 1, [w1to, w1.left]);
  var w2 = await vprMonthlySweep(ENVON, Date.parse('2026-11-02T02:00:00Z'));          // 12 noon Brisbane, 10am Perth
  var w2to = sent.map(function (m) { return m.to[0]; }).sort().join();
  check('12 noon Brisbane (10am Perth, Brisbane\'s lunch gap): the Perth venue gets its report, nobody twice',
        w2to === 'big@bigclub.com.au,boss@anchorpub.com.au,owner@royalhotel.com.au,quiet@quietinn.com.au' && w2.sent === 1, [w2to, w2.sent]);


  print('what\'s new at venueplay: written once in HQ, in every venue\'s one email');
  world();
  var GOOD = [{ title: 'Custom bingo patterns', text: 'Draw your own pattern for the last game.', link: 'https://venueplay.com.au/help' },
              { title: 'Melbourne Cup is on 3 November', text: 'Run a sweep with a raffle.' }];
  check('good news is kept as typed', !vprNewsClean(GOOD).error && vprNewsClean(GOOD).items.length === 2);
  check('a long dash is refused', /dashes/.test(vprNewsClean([{ title: 'New \u2014 bingo' }]).error || ''));
  check('Gflam is refused', /Gflam/.test(vprNewsClean([{ title: 'From the Gflam team' }]).error || ''));
  check('a .dev address is refused', /\.dev/.test(vprNewsClean([{ title: 'Try it', text: 'at venueplay.pages.dev' }]).error || ''));
  check('a link to anywhere but venueplay.com.au is refused', /venueplay\.com\.au/.test(vprNewsClean([{ title: 'x', link: 'https://example.com' }]).error || ''));
  check('five items is too many for one email', /Four/.test(vprNewsClean([1, 2, 3, 4, 5].map(function (i) { return { title: 'Item ' + i }; })).error || ''));
  check('an item with no heading is refused', /heading/.test(vprNewsClean([{ text: 'words' }]).error || ''));
  check('a venue login cannot write the news', (await call(vpaHandleMonthNews, OWNER, { action: 'save', month: '2026-10', items: GOOD, ready: true })).status === 403);
  check('an HQ staff login can read it but not change it', (await call(vpaHandleMonthNews, STAFF_ADMIN, { action: 'save', month: '2026-10', items: GOOD, ready: true })).status === 403
        && (await call(vpaHandleMonthNews, STAFF_ADMIN, { action: 'get', month: '2026-10' })).status === 200);
  var sv = await call(vpaHandleMonthNews, ADMIN, { action: 'save', month: '2026-10', items: GOOD, ready: false });
  check('HQ saves it for the October email, not ready yet', sv.status === 200 && DB.vp_monthly_news.length === 1 && DB.vp_monthly_news[0].ready === false, sv.body);
  var sv2 = await call(vpaHandleMonthNews, ADMIN, { action: 'save', month: '2026-10', items: GOOD.concat([{ title: '<script>x</script>Tips' }]), ready: true });
  check('saving again changes the one row, now ready', sv2.status === 200 && DB.vp_monthly_news.length === 1 && DB.vp_monthly_news[0].ready === true && DB.vp_monthly_news[0].items.length === 3, DB.vp_monthly_news);
  check('reading it back gives what was saved', (await call(vpaHandleMonthNews, ADMIN, { action: 'get', month: '2026-10' })).body.items.length === 3);
  var pv = await call(vpaHandleMonthNews, ADMIN, { action: 'preview', month: '2026-10', items: GOOD });
  check('the preview is the real email for Test Alpha, with the words as typed', pv.status === 200 && pv.body.venue_name === 'Test Alpha' && /What's new at venueplay/.test(pv.body.html) && /Custom bingo patterns/.test(pv.body.html), pv.body.error);
  var ENVON2 = Object.assign({}, ENV, { MONTHLY_REPORTS: 'on', VP_UNSUB_SECRET: 'u' });
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  var rm = sent.filter(function (m) { return m.to[0] === 'owner@royalhotel.com.au'; })[0];
  check('one email: the report first, then the news', rm && rm.html.indexOf('Compared with September') !== -1 && rm.html.indexOf('What\'s new at venueplay') > rm.html.indexOf('Compared with September'), rm && rm.subject);
  check('the same news in every venue\'s email (four venues: the test venue is left out)', sent.every(function (m) { return m.html.indexOf('Melbourne Cup is on 3 November') !== -1; }) && sent.length === 4);
  check('what HQ typed is escaped, never run', rm.html.indexOf('<script>') === -1 && rm.html.indexOf('&lt;script&gt;') !== -1);
  check('it says it is the one email a month, and the report is always in the account', /the one news email we send you each month/.test(rm.html) && /always in your account/.test(rm.html));
  check('the send records that news went with it', DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent' && a.detail.news === 3; }).length === 4);
  world();
  DB.vp_monthly_news = [{ month: '2026-10', items: GOOD, ready: false }];
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  check('news not marked ready stays out; the report still goes', sent.length === 4 && sent.every(function (m) { return m.html.indexOf('What\'s new') === -1 && /Here is how October went/.test(m.html); }));
  world();
  NEWS_TABLE_MISSING = true;
  var miss = await call(vpaHandleMonthNews, ADMIN, { action: 'save', month: '2026-10', items: GOOD, ready: true });
  check('before migration 133, Save says why and keeps nothing', miss.status === 409 && /migration 133/.test(miss.body.error), miss.body);
  check('and Get says so too', (await call(vpaHandleMonthNews, ADMIN, { action: 'get', month: '2026-10' })).body.missing === true);
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  check('before migration 133 the reports still go, without news', sent.length === 4 && sent.every(function (m) { return m.html.indexOf('What\'s new') === -1; }));
  NEWS_TABLE_MISSING = false;

  /* CLAIM, THEN SEND (INBOX 720, 19 Nov 2026 hourly cron audit). The 'sent' row used to be written AFTER the email,
     so a row that failed to write left the venue looking unsent and the next hourly tick in the window emailed it
     again. Now the row is the claim, written first; a claim that cannot be written sends nothing. */
  print('the monthly report: the record is the claim, written before the email');
  var BEFORE_CLAIM = globalThis.fetch, CLAIM_FAILS = 0, CLAIMS_SEEN = 0;
  globalThis.fetch = function (url, opts) {
    var u = String(url), o = opts || {};
    if (u.indexOf('/rest/v1/vp_admin_audit') !== -1 && o.method === 'POST' && /"monthly_report_sent"/.test(String(o.body || ''))) {
      CLAIMS_SEEN++;
      if (CLAIM_FAILS > 0) { CLAIM_FAILS--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('upstream blip'); } }); }
    }
    return BEFORE_CLAIM(url, opts);
  };
  world();
  CLAIM_FAILS = 99;
  var c1 = null; try { c1 = await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z')); } catch (e) { c1 = { threw: String(e) }; }
  check('a sent row that cannot be written: no report goes at all', sent.length === 0, [c1, sent.map(function (m) { return m.to[0]; })]);
  CLAIM_FAILS = 0;
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T01:00:00Z'));
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T02:00:00Z'));
  var per = {}; sent.forEach(function (m) { per[m.to[0]] = (per[m.to[0]] || 0) + 1; });
  check('the next ticks, once the database answers: every venue once, nobody twice', Object.keys(per).length === 4 && Object.keys(per).every(function (k) { return per[k] === 1; }), per);
  world();
  var claimedFirst = true, RS = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('api.resend.com') !== -1) {
      var to = JSON.parse(opts.body).to[0], v = DB.vp_venues.filter(function (x) { return (DB.venueplay_founding.filter(function (f) { return f.id === x.founding_id; })[0] || {}).contact_email === to; })[0];
      if (!v || !DB.vp_admin_audit || !DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_report_sent' && a.target === 'month-report:' + v.id + ':2026-10'; })) claimedFirst = false;
    }
    return RS(url, opts);
  };
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  globalThis.fetch = RS;
  check('every report goes only after its sent row is written', sent.length === 4 && claimedFirst, [sent.length, claimedFirst]);
  check('the row says the email was accepted, after the send', DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent' && a.detail.accepted === true && a.detail.nights >= 0; }).length === 4,
        DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent'; }).map(function (a) { return a.detail; }));
  /* A claim already there (another run got it first) is never sent again, even if this run read the list before it. */
  world();
  var ORIG_SEL = vpaSelectAll, raced = false;
  vpaSelectAll = async function (env, table, q) {
    var r = await ORIG_SEL(env, table, q);
    if (!raced && table === 'vp_admin_audit' && /monthly_report_sent/.test(q)) {
      raced = true;
      DB.vp_admin_audit = DB.vp_admin_audit || [];
      DB.vp_admin_audit.push({ id: 'other-run', action: 'monthly_report_sent', target: 'month-report:' + VA + ':2026-10', detail: { month: '2026-10', accepted: null } });
    }
    return r;
  };
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  vpaSelectAll = ORIG_SEL;
  check('a venue another run claimed after this run read the list is not sent twice', raced && sent.filter(function (m) { return m.to[0] === 'owner@royalhotel.com.au'; }).length === 0 && sent.length === 3,
        sent.map(function (m) { return m.to[0]; }));
  /* Review 1 (SHOULD 2 and 4): a look that fails sends nothing to that venue; one venue's failure does not hold up the rest. */
  var LOOK_FAILS = 0, CLAIM_FAIL_ONE = 0, ONE_LOOK = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url), o = opts || {};
    if (LOOK_FAILS > 0 && u.indexOf('/rest/v1/vp_admin_audit') !== -1 && (o.method || 'GET') === 'GET' && u.indexOf('target=eq.') !== -1 && u.indexOf('month-report') !== -1) {
      LOOK_FAILS--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('blip'); } });
    }
    if (CLAIM_FAIL_ONE > 0 && u.indexOf('/rest/v1/vp_admin_audit') !== -1 && o.method === 'POST' && /"monthly_report_sent"/.test(String(o.body || ''))) {
      CLAIM_FAIL_ONE--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('blip'); } });
    }
    return ONE_LOOK(url, opts);
  };
  world();
  LOOK_FAILS = 99;
  var lk = await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  LOOK_FAILS = 0;
  check('the look again fails: no report goes, and the tick says it held', sent.length === 0 && lk.held >= 1 && !DB.vp_admin_audit.some(function (a) { return a.action === 'monthly_report_sent'; }), [sent.length, lk.held]);
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T01:00:00Z'));
  check('the next tick, the database back: each venue once', sent.length === 4, sent.length);
  /* Review 2 SHOULD 3: the scheduler keeps what was held, so the monthly check can find a venue that never got a row. */
  world();
  LOOK_FAILS = 99;
  var lk2 = await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  check('the sweep names the venues it held', (lk2.held_ids || []).length === lk2.held && lk2.held >= 4 && lk2.held_ids.indexOf(VA) !== -1, lk2);
  var NOWS = Date.now; Date.now = function () { return Date.parse('2026-11-02T00:00:00Z'); };
  try { await _d.scheduled({ cron: '0 * * * *', scheduledTime: Date.now() }, ENVON2, { waitUntil: function () {} }); } catch (e) {} finally { Date.now = NOWS; }
  LOOK_FAILS = 0;
  var heldRow = DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_held'; })[0];
  check('the hourly scheduler records the held venues in one audit row (monthly_report_held), and sends no report', !!heldRow && heldRow.target === 'month-report:2026-10' && (heldRow.detail.venues || []).indexOf(VA) !== -1 && heldRow.detail.held >= 4
        && !sent.some(function (m) { return /Your October at/.test(m.subject || ''); }), heldRow);
  world();
  CLAIM_FAIL_ONE = 1;
  var one = await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T00:00:00Z'));
  check('one venue\'s claim fails: that venue waits, the other three still get theirs this tick', sent.length === 3 && one.held === 1, [sent.length, one.held]);
  await vprMonthlySweep(ENVON2, Date.parse('2026-11-02T01:00:00Z'));
  var per2 = {}; sent.forEach(function (m) { per2[m.to[0]] = (per2[m.to[0]] || 0) + 1; });
  check('and gets it the next tick, once; nobody twice', sent.length === 4 && Object.keys(per2).every(function (k) { return per2[k] === 1; }), per2);
  globalThis.fetch = ONE_LOOK;
  globalThis.fetch = BEFORE_CLAIM;
  Date.now = REAL_NOW;
  print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + e + '\n' + (e && e.stack)); print('1 of 1 checks FAILED'); });
