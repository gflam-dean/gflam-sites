/* Member insights in the monthly report (Dean 16 Nov 2026, Jobs row 446), RUN on a fake month and
   every number checked against a hand count. Runs the REAL billing Worker on tools/rig-billing-worker.js.

   THE HAND COUNT, The Bowlo Club (Brisbane, UTC+10), October 2026. Its members list: 40 rows, 38 valid
   (2 excluded). mN is a member of the list, linked by the mobile they gave (vp_players.member_id,
   migration 200); dnN is a phone that is not a member.
     Thu 1 Oct   trivia    m1..m6 (phones dm1..dm6), dn1..dn7                 all on the trivia board
     Thu 8 Oct   musical   m1..m5, m6 on a NEW phone dm6b, dn1..dn3, a paper team   all hold a card
     Thu 15 Oct  bingo     m1..m3, dm4 WITHOUT a member link (still m4: linked on other nights), dn1, dn2
     Sat 31 Oct  trivia    m1, dn9
     Seen before October: dn1, dn2 (12 Sep), dm1 (12 Sep).
   Members who played: m1 (4 nights), m2, m3, m4 (3 each), m5, m6 (2 each)    = 6; 3 or more = 4
   Not members: dn1..dn7, dn9 and the paper team                               = 9
   New faces not members: dn3..dn7, dn9 (dn1/dn2 seen before; paper never new) = 6; back again: dn3 = 1
   Weeks (Monday start): w/c 28 Sep 6, 5 Oct 6, 12 Oct 4, 26 Oct 1
   Games: trivia 6 members / 8 not; musical 6 / 4; bingo 4 / 2
   Members draw: 2 Oct rolled + claimed (one night), 9 Oct claimed, 16 Oct rolled, 23 Oct still waiting
   on its claim; 25 Sep claimed is September's. = 4 nights, 2 claimed, 2 rolled.

   Rule: any group of 1 to 4 is said as "under 5"; where members + not members add up, a side under 5
   hides the other number too. No name, member number, mobile or email ever in the email.

   Run from the repo root:  jsc tools/test-member-insights.js            (compares with the fixture)
                            jsc tools/test-member-insights.js -- write   (writes the fixture again)
*/
load('tools/rig-billing-worker.js');
/* The greeting ('Good morning' / 'Good afternoon') reads the REAL clock (vpaLocalHour: new Date()), which the Date.now pin does not
   reach: pinned to 8am so the fixture is the same at any hour, the overnight gate included (5h review M1). */
vpaLocalHour = function () { return 8; };
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
if (typeof crypto === 'undefined') crypto = { subtle: {
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } } };
var FIXTURE = 'tools/fixtures/member-insights/monthly-email-members.html';
var WRITE = (typeof arguments !== 'undefined') && Array.prototype.indexOf.call(arguments, 'write') !== -1;
var VC = 'c0000000-0000-4000-8000-0000000000c1', VN = 'c0000000-0000-4000-8000-0000000000c2';
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); fails++; } }
var NOW = Date.parse('2026-11-01T22:00:00Z');          // 8am on 2 Nov in Brisbane: October is finished
Date.now = function () { return NOW; };
function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1);
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
function as(user, body) { var h = { Authorization: 'Bearer ' + user };
  return { headers: { get: function (k) { return h[k] || ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }

/* The database, before migration 200 (MEMBER_COL_MISSING): a select naming member_id is refused with a 400,
   as PostgREST refuses a column that is not there. Every read's URL is kept to prove what was asked for. */
var RIG_FETCH = globalThis.fetch, URLS = [], MEMBER_COL_MISSING = false;
globalThis.fetch = function (url, opts) {
  var u = String(url);
  if (u.indexOf('/rest/v1/') !== -1) URLS.push(decodeURIComponent(u));
  if (MEMBER_COL_MISSING && u.indexOf('/rest/v1/vp_players') !== -1 && /select=[^&]*member_id/.test(decodeURIComponent(u)))
    return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({ code: '42703' }); }, text: function () { return Promise.resolve('column vp_players.member_id does not exist'); } });
  return RIG_FETCH(url, opts);
};

var gid = 0;
function P(session, dev, joined, member, extra) {
  var row = { id: 'pl' + (++gid), session_id: session, device_id: dev, is_test: false, kicked: false, joined_at: joined, played_at: null,
              member_id: member || null, first_name: 'Private', last_name: 'Person', mobile: '04000000' + ('0' + gid).slice(-2) };
  for (var k in (extra || {})) row[k] = extra[k];
  DB.vp_players.push(row); return row;
}
var MEM = {};
function world(opts) {
  opts = opts || {};
  DB = {}; sent.length = 0; FAIL = {}; gid = 0; vprForget(); URLS.length = 0;
  DB.venueplay_founding = [{ id: 'fc', contact_email: 'gm@bowloclub.com.au', contact_name: 'Pat Lee', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_c' },
                           { id: 'fn', contact_email: 'boss@nolistpub.com.au', contact_name: 'Jo', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_n' }];
  DB.vp_venues = [{ id: VC, name: 'The Bowlo Club', founding_id: 'fc', slug: 'bowlo', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' },
                  { id: VN, name: 'The No List Pub', founding_id: 'fn', slug: 'nolist', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' }];
  DB.vp_platform_admins = [];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: VC, role: 'owner', permissions: null }];
  DB.vp_admin_audit = []; DB.vp_unsubscribes = [];
  DB.vp_member_rosters = [{ id: 'R1', venue_id: VC, name: 'Members' }];
  DB.vp_members = [];
  for (var i = 1; i <= 40; i++) {
    var row = { id: 'mem' + i, roster_id: 'R1', member_number: 987650 + i, first_name: 'Zelda' + i, last_name: 'Quixote', status: i > 38 ? 'excluded' : 'valid',
                email: 'zelda' + i + '@example.com', mobile: '+614123456' + ('0' + i).slice(-2) };
    DB.vp_members.push(row); MEM['m' + i] = row.id;
  }
  if (opts.noList) { DB.vp_member_rosters = []; DB.vp_members = []; }
  DB.vp_sessions = [
    { id: 'S0', venue_id: VC, created_at: '2026-09-12T08:30:00Z' },
    { id: 'S1', venue_id: VC, created_at: '2026-10-01T08:30:00Z' },
    { id: 'S2', venue_id: VC, created_at: '2026-10-08T08:30:00Z' },
    { id: 'S3', venue_id: VC, created_at: '2026-10-15T08:30:00Z' },
    { id: 'S4', venue_id: VC, created_at: '2026-10-31T08:30:00Z' },
    { id: 'N1', venue_id: VN, created_at: '2026-10-01T08:30:00Z' }];
  DB.vp_games = [
    { id: 'g0', session_id: 'S0', format: 'trivia', started_at: '2026-09-12T09:00:00Z' },
    { id: 'g1', session_id: 'S1', format: 'trivia', started_at: '2026-10-01T09:00:00Z' },
    { id: 'g2', session_id: 'S2', format: 'musical', started_at: '2026-10-08T09:00:00Z' },
    { id: 'g3', session_id: 'S3', format: 'bingo90', started_at: '2026-10-15T09:00:00Z' },
    { id: 'g4', session_id: 'S4', format: 'trivia', started_at: '2026-10-31T09:00:00Z' },
    { id: 'gN', session_id: 'N1', format: 'trivia', started_at: '2026-10-01T09:00:00Z' }];
  DB.vp_players = []; DB.v_vp_trivia_leaderboard = []; DB.vp_cards = [];
  var t0 = '2026-09-12T08:40:00Z', t1 = '2026-10-01T08:40:00Z', t2 = '2026-10-08T08:40:00Z', t3 = '2026-10-15T08:40:00Z', t4 = '2026-10-31T08:40:00Z';
  var m = opts.members || { m1: 1, m2: 1, m3: 1, m4: 1, m5: 1, m6: 1 };
  var mid = function (k) { return MEM[k]; };
  // September: dn1, dn2 and m1's phone
  ['dn1', 'dn2', 'dm1'].forEach(function (d) { P('S0', d, t0, d === 'dm1' ? mid('m1') : null); });
  // Thu 1 Oct, trivia: everyone on the board
  var s1 = [];
  for (var a = 1; a <= 6; a++) if (m['m' + a]) s1.push(P('S1', 'dm' + a, t1, mid('m' + a)));
  for (var b = 1; b <= (opts.nonCount || 7); b++) s1.push(P('S1', 'dn' + b, t1, null));
  s1.forEach(function (p, i) { DB.v_vp_trivia_leaderboard.push({ game_id: 'g1', player_id: p.id, display_name: 'Team ' + i, points: 10 + i }); });
  // Thu 8 Oct, musical: m1..m5, m6 on a new phone, dn1..dn3, a paper team; all hold a card
  var s2 = [];
  for (var c = 1; c <= 5; c++) if (m['m' + c]) s2.push(P('S2', 'dm' + c, t2, mid('m' + c)));
  if (m.m6) s2.push(P('S2', 'dm6b', t2, mid('m6')));
  if (!opts.nonCount) { ['dn1', 'dn2', 'dn3'].forEach(function (d) { s2.push(P('S2', d, t2, null)); }); s2.push(P('S2', 'paper-xy12', t2, null)); }
  s2.forEach(function (p, i) { DB.vp_cards.push({ id: 'c' + i, game_id: 'g2', player_id: p.id }); });
  // Thu 15 Oct, bingo: m1..m3, dm4 with no link, dn1, dn2
  for (var e = 1; e <= 3; e++) if (m['m' + e]) P('S3', 'dm' + e, t3, mid('m' + e));
  if (m.m4) P('S3', 'dm4', t3, null);
  if (!opts.nonCount) { P('S3', 'dn1', t3, null); P('S3', 'dn2', t3, null); }
  // Sat 31 Oct, trivia: m1, dn9
  var s4 = [];
  if (m.m1) s4.push(P('S4', 'dm1', t4, mid('m1')));
  if (!opts.nonCount) s4.push(P('S4', 'dn9', t4, null));
  s4.forEach(function (p, i) { DB.v_vp_trivia_leaderboard.push({ game_id: 'g4', player_id: p.id, display_name: 'Late ' + i, points: 5 + i }); });
  // a test player and a kicked one who are members: never counted
  P('S1', 'dmT', t1, mid('m7'), { is_test: true }); P('S1', 'dmK', t1, mid('m8'), { kicked: true });
  // The No List Pub: players, no members list
  for (var q = 0; q < 8; q++) P('N1', 'nl' + q, t1, null);
  DB.vp_game_reports = []; DB.v_vp_player_optins = []; DB.vp_game_feedback = []; DB.vp_screen_shows = []; DB.vp_venue_screen = [];
  DB.vp_member_draws = [{ id: 'D1', venue_id: VC, roster_id: 'R1', name: 'Thursday members draw' }];
  DB.vp_member_draw_results = [
    { id: 'r1', draw_id: 'D1', member_id: MEM.m20, member_number: 987670, winner_name: 'Winnie Winner', outcome: 'jackpot_rolled', amount_cents: 0, drawn_at: '2026-10-02T09:00:00Z' },
    { id: 'r2', draw_id: 'D1', member_id: MEM.m21, member_number: 987671, winner_name: 'Winnie Winner', outcome: 'claimed', amount_cents: 50000, drawn_at: '2026-10-02T09:05:00Z' },
    { id: 'r3', draw_id: 'D1', member_id: MEM.m22, member_number: 987672, winner_name: 'Winnie Winner', outcome: 'claimed', amount_cents: 30000, drawn_at: '2026-10-09T09:00:00Z' },
    { id: 'r4', draw_id: 'D1', member_id: MEM.m23, member_number: 987673, winner_name: 'Winnie Winner', outcome: 'jackpot_rolled', amount_cents: 0, drawn_at: '2026-10-16T09:00:00Z' },
    { id: 'r5', draw_id: 'D1', member_id: MEM.m24, member_number: 987674, winner_name: 'Winnie Winner', outcome: 'drawn', amount_cents: 0, drawn_at: '2026-10-23T09:00:00Z' },
    { id: 'r6', draw_id: 'D1', member_id: MEM.m25, member_number: 987675, winner_name: 'Winnie Winner', outcome: 'claimed', amount_cents: 10000, drawn_at: '2026-09-25T09:00:00Z' }];
  if (opts.noDraws) DB.vp_member_draw_results = [];
}
function text(html) { return String(html).replace(/<\/?b>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
function section(html) { var t = text(html); var i = t.indexOf('YOUR MEMBERS') !== -1 ? t.indexOf('YOUR MEMBERS') : t.indexOf('Your members');
  if (i === -1) return ''; var j = t.indexOf('Top trivia teams', i); if (j === -1) j = t.indexOf('Your list', i); if (j === -1) j = t.indexOf('Compared with', i); return t.slice(i, j === -1 ? undefined : j); }
async function mailFor(venueId, opts) {
  var v = DB.vp_venues.filter(function (x) { return x.id === venueId; })[0];
  var rep = (await vprMonth(ENV, [v], '2026-10', NOW, { members: true }))[venueId];
  var mail = await vprEmailHtml(ENV, v, rep, { to: v.id === VC ? 'gm@bowloclub.com.au' : 'boss@nolistpub.com.au', contactName: 'Pat Lee' });
  return { rep: rep, mf: rep.this_month.members, mail: mail, html: mail.html, sec: (function () { var h = mail.html; var i = h.indexOf('Your members<'); return i === -1 ? '' : h.slice(h.lastIndexOf('<p', i), h.indexOf('Top trivia teams') !== -1 ? h.indexOf('Top trivia teams') : h.indexOf('Compared with')); })() };
}

(async function () {
  print('the Bowlo Club\'s October, counted by hand');
  world();
  var r = await mailFor(VC), mf = r.mf;
  check('the section is worked out for a venue with a members list', mf && mf.has_list === true && mf.linked === true, mf);
  check('38 valid members on the list (2 excluded left out)', mf.list_size === 38, mf.list_size);
  check('6 members played (m6 on two phones is one member; dm4 unlinked on the 15th is still m4)', mf.played === 6, mf.played);
  check('9 players were not members (the paper team is one)', mf.not_members === 9, mf.not_members);
  check('4 members came 3 or more times (m1 4 nights; m2, m3, m4 3)', mf.three_plus === 4, mf.three_plus);
  check('6 new faces are not members (dn1/dn2 seen in September; a paper team is never new)', mf.newcomers === 6, mf.newcomers);
  check('1 of them came back for another night (dn3)', mf.newcomer_regulars === 1, mf.newcomer_regulars);
  check('weeks: w/c 28 Sep 6, 5 Oct 6, 12 Oct 4, 26 Oct 1', JSON.stringify(mf.weeks) === JSON.stringify([{ week: '2026-09-28', members: 6 }, { week: '2026-10-05', members: 6 }, { week: '2026-10-12', members: 4 }, { week: '2026-10-26', members: 1 }]), mf.weeks);
  check('trivia 6 members, 8 not', mf.formats.trivia && mf.formats.trivia.members === 6 && mf.formats.trivia.not_members === 8, mf.formats);
  check('musical bingo 6 members, 4 not', mf.formats.musical_bingo && mf.formats.musical_bingo.members === 6 && mf.formats.musical_bingo.not_members === 4, mf.formats);
  check('bingo 4 members, 2 not', mf.formats.bingo90 && mf.formats.bingo90.members === 4 && mf.formats.bingo90.not_members === 2, mf.formats);
  check('members draw: 4 nights, 2 claimed, 2 rolled (a waiting claim counts neither; September left out)', JSON.stringify(mf.draws) === JSON.stringify({ nights: 4, claimed: 2, rolled: 2 }), mf.draws);
  check('test and kicked members are never counted', mf.played === 6);

  print('the email: counts, "under 5" for any group of 1 to 4');
  var s = text(r.sec);
  check('a "Your members" section is in the email', /Your members/.test(r.html), s);
  check('it sits after Your regulars and before Compared with', r.html.indexOf('Your regulars') < r.html.indexOf('Your members<') && r.html.indexOf('Your members<') < r.html.indexOf('Compared with'));
  check('"6 members played in October, and 9 players were not members."', s.indexOf('6 members played in October, and 9 players were not members.') !== -1, s);
  check('4 members came 3+ times is said as "Under 5 members came back 3 or more times"', s.indexOf('Under 5 members came back 3 or more times.') !== -1, s);
  check('weekly rows: 6, 6, under 5, under 5', /Week of Monday 28 September 6 Week of Monday 5 October 6 Week of Monday 12 October under 5 Week of Monday 26 October under 5/.test(s), s);
  check('games in Dean\'s order: trivia, musical bingo, bingo', s.indexOf('Trivia') < s.indexOf('Musical bingo') && s.indexOf('Musical bingo') < s.indexOf('Bingo (everyone in the room) under'), s);
  check('trivia: 6 members, 8 not members', /Trivia 6 members 8 not members/.test(s), s);
  check('musical bingo: 4 not members is under 5, so "almost all members" (no numbers)', /Musical bingo almost all members/.test(s), s);
  check('bingo: 4 members is under 5, and the 2 is hidden with it', /Bingo \(everyone in the room\) under 5 members/.test(s) && !/under 5 members 2/.test(s), s);
  // Follow-up 7 Dec 2026 (main 1181 (e)): bingo's count is everyone in the room that night, not who held a card, and the row says so.
  check('the bingo row is labelled "Bingo (everyone in the room)"; trivia and musical bingo rows are not',
    /Bingo \(everyone in the room\) under 5 members/.test(s) && !/Trivia \(everyone/.test(s) && !/Musical bingo \(everyone/.test(s) && (s.match(/everyone in the room/g) || []).length === 1, s);
  check('the draw: 4 nights, 38 in the draw, under 5 claimed, rolled over a few times (under 5)',
    s.indexOf('Your members draw ran on 4 nights, with 38 members in the draw. Under 5 winners claimed a prize. The jackpot rolled over a few times (under 5) when the member drawn was not there.') !== -1, s);
  check('the nudge: 6 new faces not members yet, under 5 came back, and the invite line',
    s.indexOf('6 new faces played with you for the first time and are not members yet, and under 5 of them came back for another night. A members sign-up form on the tables, or a quick word from your host, is an easy way to invite them in.') !== -1, s);

  print('never a person');
  var all = r.html;
  check('no member name in the email', !/Zelda|Quixote|Winnie/.test(all));
  check('no member number in the email', !/98765\d|98767\d/.test(all));
  check('no member mobile or email in the email', !/\+614123456|zelda\d+@/.test(all));
  check('no exact count under 5 anywhere in the section', !/\b[1-4] (member|members|winner|winners|time|times|new face|new faces|player|players)\b/.test(s), s);
  var memReads = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_members?') !== -1; });
  check('vp_members is read for roster_id and status only', memReads.length > 0 && memReads.every(function (u) { return /select=roster_id,status&/.test(u); }), memReads);
  var drReads = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_member_draw_results?') !== -1; });
  check('draw results are read for draw_id, outcome and drawn_at only (never who)', drReads.length > 0 && drReads.every(function (u) { return /select=draw_id,outcome,drawn_at&/.test(u); }), drReads);
  check('no em or en dash in the section', !/[—–]/.test(r.sec));
  check('lowercase venueplay: the section never says VenuePlay', !/VenuePlay/.test(r.sec));
  check('no fixed widths in the section (reads on a phone)', !/width:\s*\d{3,}px/.test(r.sec) && !/min-width/.test(r.sec), r.sec);

  print('the rendered email fixture');
  if (WRITE) { writeFile(FIXTURE, r.html); print('  wrote ' + FIXTURE); }
  var want = null; try { want = readFile(FIXTURE); } catch (e) {}
  check('the rendered email matches ' + FIXTURE + ' exactly', want === r.html, want == null ? 'fixture missing: run with -- write' : 'differs');

  print('only when the venue has a members list');
  var nl = await mailFor(VN);
  check('a venue with no list: members.has_list false', nl.mf && nl.mf.has_list === false, nl.mf);
  check('and no Your members section in its email', !/Your members/.test(nl.html));
  world({ noList: true });
  var nl2 = await mailFor(VC);
  check('the club with its list removed: no section, the rest of the report unchanged', !/Your members/.test(nl2.html) && /Your regulars/.test(nl2.html));

  print('HQ\'s every-venue month never reads members');
  world(); URLS.length = 0;
  var hq = await vprMonth(ENV, DB.vp_venues, '2026-10', NOW);
  check('vprMonth without members: no members read at all', !URLS.some(function (u) { return /vp_member_rosters|vp_members\?|vp_member_draw_results|member_id/.test(u); }), URLS.filter(function (u) { return /member/.test(u); }));
  check('and members is null on every venue', hq[VC].this_month.members === null && hq[VN].this_month.members === null);

  print('before migration 200: no member link, the draw still said');
  world(); MEMBER_COL_MISSING = true;
  var pre = await mailFor(VC);
  MEMBER_COL_MISSING = false;
  check('linked false, nothing guessed', pre.mf.linked === false && pre.mf.played === 0 && pre.mf.not_members === 0, pre.mf);
  check('the report still adds up the month (players read again without member_id)', pre.rep.this_month.nights === 4 && pre.rep.this_month.unique_phones > 0, pre.rep.this_month.nights);
  var ps = text(pre.sec);
  check('the section says only the draw', /Your members draw ran on 4 nights/.test(ps) && !/members played/.test(ps) && !/new faces/.test(ps), ps);
  world({ noDraws: true }); MEMBER_COL_MISSING = true;
  var pre2 = await mailFor(VC);
  MEMBER_COL_MISSING = false;
  check('no link and no draw this month: no section at all', !/Your members/.test(pre2.html));

  print('small numbers');
  world({ members: { m1: 1, m2: 1, m3: 1 } });
  var sm = await mailFor(VC), ss = text(sm.sec);
  check('3 members and 9 not: "Under 5 members played", the 9 is hidden', /Under 5 members played in October\./.test(ss) && !/not members\./.test(ss.split('Your members draw')[0]), ss);
  check('no weekly or games table when under 5 members played', !/Week of/.test(ss) && !/Which games your members play/.test(ss), ss);
  world({ nonCount: 2 });
  var al = await mailFor(VC), as_ = text(al.sec);
  check('6 members and 2 not: "Almost everyone who played in October was one of your members."', /Almost everyone who played in October was one of your members\./.test(as_) && !/\b2 players\b/.test(as_), as_);
  world({ members: {} });
  var none = await mailFor(VC), ns = text(none.sec);
  check('no members played: said as none (zero picks out nobody)', /None of your members played on their phone in October\./.test(ns), ns);

  print('the account report page gets the same counts');
  world();
  var page = await vpbMonthReport(as(OWNER, { venue_id: VC, month: '2026-10' }), ENV, J);
  check('/account/month-report carries no members figures at all, only the words (review 7 Dec: devtools would show the 1 to 4s)',
    page.status === 200 && !('members' in page.body.report.this_month) && !('members' in (page.body.report.last_month || {})), page.body && (page.body.error || page.body.report.this_month));
  var parts = page.body.members_parts || [];
  check('and members_parts, the same words the email paints', parts.length >= 4 && parts.every(function (x) { return x.p ? r.html.indexOf(x.p) !== -1 : x.rows.every(function (row) { return r.html.indexOf(row[0]) !== -1; }); }), parts);
  check('the page parts carry no name, number or contact either', !/Zelda|Quixote|Winnie|98765\d|\+614123456|@/.test(JSON.stringify(parts)));
  check('the report page paints members_parts in its own Your members block', /id="membersWrap"/.test(readFile('venueplay/app/report.html')) && /d\.members_parts/.test(readFile('venueplay/app/report.html')));

  print('');
  print(fails ? fails + ' of ' + ran + ' checks FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('THREW ' + e + '\n' + (e && e.stack)); fails++; });
