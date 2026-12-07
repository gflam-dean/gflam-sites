/* Subscribers by source in the monthly report (Dean 16 Nov 2026, Jobs row 452), RUN on a fake month and
   every number checked against a hand count. Runs the REAL billing Worker on tools/rig-billing-worker.js.

   A subscriber is a person on the venue's own opt-in download: ticked "Send me offers from {venue}".
   One person once (email, then mobile, the export's key), under where they FIRST ticked it.

   THE HAND COUNT, The Royal Hotel (Brisbane, UTC+10), October 2026.
     Sat 12 Sep   trivia             a@, b@, c@ tick (and a test player who is never counted)      Sep: 3 trivia
     Fri 2 Oct    trivia 9:00-10:20Z  t1..t8 join at 8:40Z and tick; a@ ticks again (not new)     8 trivia
                  musical 10:30-11:30Z m1..m6 join at 10:25Z (between games: the next one, musical),
                                       m7 joins at 10:45Z mid-game                                 7 musical bingo
                  t9 joins and does NOT tick                                                       0
     Fri 9 Oct    phone bingo        k1, k2 tick                                                   2 bingo
     Captures     broadcast bingo, during_game true: 1; no source, during_game null: 1           2 bingo (4 in all)
                  purchase raffle x2                                                               2 purchase raffle
                  Coaster Trivia with a mobile x12 (one at 1:30am on 1 Nov, still the 31st's night) 12 Coaster Trivia
                  Coaster Trivia for t1's email on 20 Oct: t1 already counted under trivia          0
                  Coaster Trivia with no email or mobile: not on the download                      0
                  a "join the list" capture with no game (nogame, during_game false): held back    0
                  a broadcast capture marked during_game false (unverified): held back             0
                  a Coaster Trivia sign-up at 2:30am on 1 Nov: November's                          0
     The Anchor Pub (another venue): 9 trivia subscribers, a@ among them. Never in the Royal's numbers.

   October new = 8 + 7 + 4 + 2 + 12 = 33. Bingo 4 and purchase raffle 2 are each under 5: added into
   Other places = 6 (5 or more, so it stands). In all = 3 + 33 = 36: Coaster Trivia 12, trivia 11,
   musical bingo 7, Other places 6. September: 3 new (under 5), 3 in all (under 5).

   Run from the repo root:  jsc tools/test-subscribers-by-source.js            (compares with the fixture)
                            jsc tools/test-subscribers-by-source.js -- write   (writes the fixture again)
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
var FIXTURE = 'tools/fixtures/subscribers-by-source/monthly-email-subscribers.html';
var WRITE = (typeof arguments !== 'undefined') && Array.prototype.indexOf.call(arguments, 'write') !== -1;
var VA = 'd0000000-0000-4000-8000-0000000000a1', VZ = 'd0000000-0000-4000-8000-0000000000a2';
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); fails++; } }
var NOW = Date.parse('2026-11-01T22:00:00Z');          // 8am on 2 Nov in Brisbane: October is finished
Date.now = function () { return NOW; };
function U(n) { return '70000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), OTHER_OWNER = U(2);
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
function as(user, body) { var h = { Authorization: 'Bearer ' + user };
  return { headers: { get: function (k) { return h[k] || ''; } }, text: function () { return Promise.resolve(JSON.stringify(body || {})); }, json: function () { return Promise.resolve(body || {}); } }; }
var RIG_FETCH = globalThis.fetch, URLS = [];
globalThis.fetch = function (url, opts) {
  var u = String(url);
  if (u.indexOf('/rest/v1/') !== -1) URLS.push(decodeURIComponent(u));
  return RIG_FETCH(url, opts);
};

var gid = 0;
function P(session, dev, joined, email, tick, extra) {
  var row = { id: 'pl' + (++gid), session_id: session, device_id: dev, is_test: false, kicked: false, joined_at: joined, played_at: null,
              first_name: 'Secret', last_name: 'Surname' + gid, email: email || null, mobile: null,
              marketing_optin: !!tick, marketing_optin_at: tick ? joined : null };
  for (var k in (extra || {})) row[k] = extra[k];
  DB.vp_players.push(row); return row;
}
var cid = 0;
function C(venue, source, at, extra) {
  var row = { id: 'cap' + (++cid), venue_id: venue, source: source, first_name: 'Hidden', last_name: 'Name', email: null, mobile: '+6141000' + ('0000' + cid).slice(-4),
              marketing_optin: true, marketing_optin_at: at, created_at: at, during_game: true };
  for (var k in (extra || {})) row[k] = extra[k];
  DB.vp_captures.push(row); return row;
}
function world(opts) {
  opts = opts || {};
  DB = {}; sent.length = 0; FAIL = {}; gid = 0; cid = 0; vprForget(); URLS.length = 0;
  DB.venueplay_founding = [{ id: 'fa', contact_email: 'owner@royalhotel.com.au', contact_name: 'Sam Smith', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_a' },
                           { id: 'fz', contact_email: 'boss@anchorpub.com.au', contact_name: 'Jo', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_z' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'fa', slug: 'royal', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' },
                  { id: VZ, name: 'The Anchor Pub', founding_id: 'fz', slug: 'anchor', status: 'active', timezone: 'Australia/Brisbane', created_at: '2026-08-01T00:00:00Z' }];
  DB.vp_platform_admins = [];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: VA, role: 'owner', permissions: null },
                       { id: 's2', auth_user_id: OTHER_OWNER, venue_id: VZ, role: 'owner', permissions: null }];
  DB.vp_admin_audit = []; DB.vp_unsubscribes = [];
  DB.vp_sessions = [
    { id: 'S0', venue_id: VA, created_at: '2026-09-12T08:30:00Z', lobby_format: 'trivia' },
    { id: 'S1', venue_id: VA, created_at: '2026-10-02T08:30:00Z', lobby_format: 'musical_bingo' },
    { id: 'S2', venue_id: VA, created_at: '2026-10-09T08:30:00Z', lobby_format: 'bingo90' },
    { id: 'Z1', venue_id: VZ, created_at: '2026-10-02T08:30:00Z', lobby_format: 'trivia' }];
  DB.vp_games = [
    { id: 'g0', session_id: 'S0', format: 'trivia', started_at: '2026-09-12T09:00:00Z', ended_at: '2026-09-12T10:00:00Z' },
    { id: 'g1', session_id: 'S1', format: 'trivia', started_at: '2026-10-02T09:00:00Z', ended_at: '2026-10-02T10:20:00Z' },
    { id: 'g2', session_id: 'S1', format: 'musical', started_at: '2026-10-02T10:30:00Z', ended_at: '2026-10-02T11:30:00Z' },
    { id: 'g2r', session_id: 'S1', format: 'raffle', started_at: '2026-10-02T11:35:00Z', ended_at: '2026-10-02T11:40:00Z' },
    { id: 'g3', session_id: 'S2', format: 'bingo90', started_at: '2026-10-09T09:00:00Z', ended_at: '2026-10-09T10:00:00Z' },
    { id: 'gZ', session_id: 'Z1', format: 'trivia', started_at: '2026-10-02T09:00:00Z', ended_at: '2026-10-02T10:00:00Z' }];
  DB.vp_players = []; DB.vp_captures = [];
  DB.v_vp_trivia_leaderboard = []; DB.vp_cards = []; DB.vp_game_reports = []; DB.v_vp_player_optins = [];
  DB.vp_game_feedback = []; DB.vp_screen_shows = []; DB.vp_venue_screen = [];
  // September: a@, b@, c@ tick at trivia; a test player ticks and is never counted
  ['a', 'b', 'c'].forEach(function (x) { P('S0', 'd' + x, '2026-09-12T08:40:00Z', x + '@example.com', true); });
  P('S0', 'dtest', '2026-09-12T08:41:00Z', 'tester@example.com', true, { is_test: true });
  if (opts.empty) return;
  // Fri 2 Oct: trivia t1..t8 tick; a@ ticks again; t9 does not tick
  for (var i = 1; i <= 8; i++) P('S1', 'dt' + i, '2026-10-02T08:40:00Z', 't' + i + '@example.com', true);
  P('S1', 'da', '2026-10-02T08:41:00Z', 'A@Example.com', true);
  P('S1', 'dt9', '2026-10-02T08:42:00Z', 't9@example.com', false);
  // musical: m1..m6 between the games, m7 in the middle of it
  for (var j = 1; j <= 6; j++) P('S1', 'dm' + j, '2026-10-02T10:25:00Z', 'm' + j + '@example.com', true);
  P('S1', 'dm7', '2026-10-02T10:45:00Z', null, true, { mobile: '+61411000777' });
  // Fri 9 Oct: phone bingo k1, k2
  P('S2', 'dk1', '2026-10-09T08:50:00Z', 'k1@example.com', true);
  P('S2', 'dk2', '2026-10-09T08:51:00Z', 'k2@example.com', true);
  // captures
  C(VA, 'bingo', '2026-10-16T09:30:00Z');
  C(VA, null, '2026-10-16T09:31:00Z', { during_game: null });
  C(VA, 'purchase-raffle', '2026-10-20T03:00:00Z');
  C(VA, 'purchase-raffle', '2026-10-21T03:00:00Z');
  for (var c = 0; c < 11; c++) C(VA, 'coaster', '2026-10-1' + (c % 9) + 'T05:00:00Z', { during_game: false });
  C(VA, 'coaster', '2026-10-31T15:30:00Z', { during_game: false });                                  // 1:30am 1 Nov: still the 31st
  C(VA, 'coaster', '2026-10-20T05:00:00Z', { during_game: false, email: 't1@example.com', mobile: null });   // t1 again
  C(VA, 'coaster', '2026-10-22T05:00:00Z', { during_game: false, email: null, mobile: null });        // no address: not on the download
  C(VA, 'nogame', '2026-10-23T05:00:00Z', { during_game: false });                                   // held back
  C(VA, 'bingo', '2026-10-23T09:00:00Z', { during_game: false });                                    // unverified: held back
  C(VA, 'coaster', '2026-10-31T16:30:00Z', { during_game: false });                                  // 2:30am 1 Nov: November
  C(VA, 'bingo', '2026-10-24T09:00:00Z', { marketing_optin: false, marketing_optin_at: null });       // no tick
  // The Anchor Pub: 9 trivia subscribers, a@ among them
  for (var z = 0; z < 8; z++) P('Z1', 'dz' + z, '2026-10-02T08:40:00Z', 'z' + z + '@example.com', true);
  P('Z1', 'dza', '2026-10-02T08:41:00Z', 'a@example.com', true);
}
function text(html) { return String(html).replace(/<\/?b>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim(); }
function sectionOf(h) { var i = h.indexOf('Your subscribers<'); if (i === -1) return ''; var s = h.lastIndexOf('<p', i);
  var j = h.indexOf('Compared with', i); if (j === -1) j = h.indexOf('See any month', i); return h.slice(s, j); }
async function mailFor(venueId, month) {
  var v = DB.vp_venues.filter(function (x) { return x.id === venueId; })[0];
  var rep = (await vprMonth(ENV, [v], month || '2026-10', NOW))[venueId];
  var mail = await vprEmailHtml(ENV, v, rep, { to: venueId === VA ? 'owner@royalhotel.com.au' : 'boss@anchorpub.com.au', contactName: 'Sam Smith' });
  return { rep: rep, s: rep.this_month.subscribers, html: mail.html, sec: sectionOf(mail.html) };
}

(async function () {
  print('the Royal Hotel\'s October, counted by hand');
  world();
  var r = await mailFor(VA), s = r.s;
  check('33 new subscribers in October', s.new_count === 33, s.new_count);
  check('36 subscribers in all by the end of October (3 from September)', s.total === 36, s.total);
  check('new by source: trivia 8, musical bingo 7, bingo 4, purchase raffle 2, Coaster Trivia 12',
    JSON.stringify(s.new_by) === JSON.stringify({ trivia: 8, musical_bingo: 7, bingo90: 4, coaster: 12, purchase_raffle: 2 }), s.new_by);
  check('in all by source: trivia 11, musical bingo 7, bingo 4, purchase raffle 2, Coaster Trivia 12',
    s.total_by.trivia === 11 && s.total_by.musical_bingo === 7 && s.total_by.bingo90 === 4 && s.total_by.purchase_raffle === 2 && s.total_by.coaster === 12, s.total_by);
  check('a@ ticking again in October is not new (first ticked in September), and "A@Example.com" is the same person', s.total_by.trivia === 11);
  check('m7 joined in the middle of musical bingo: musical, not trivia', s.new_by.musical_bingo === 7);
  check('t1 signing up on a coaster later is still one person, under trivia', s.new_by.coaster === 12 && s.new_by.trivia === 8);
  check('a coaster sign-up at 1:30am on 1 Nov counts on the 31st; one at 2:30am is November\'s', s.new_by.coaster === 12);
  check('held back as on the download: no-game sign-up, an unverified capture, a coaster with no address, no tick', s.new_by.bingo90 === 4);
  check('a test player is never a subscriber', s.total === 36);
  check('September (the month before): 3 new, 3 in all', r.rep.last_month.subscribers.new_count === 3 && r.rep.last_month.subscribers.total === 3, r.rep.last_month.subscribers);
  check('compare: new subscribers 33 now, 3 before', r.rep.compare.new_subscribers.now === 33 && r.rep.compare.new_subscribers.was === 3, r.rep.compare.new_subscribers);

  print('the email: counts by source, any group under 5 added into Other places');
  var t = text(r.sec);
  check('a "Your subscribers" section is in the email', /Your subscribers/.test(r.html), t);
  check('it sits before Compared with', r.html.indexOf('Your subscribers<') < r.html.indexOf('Compared with'));
  check('"In October you gained 33 new subscribers: 12 from Coaster Trivia, 8 from trivia, 7 from musical bingo and 6 from other places."',
    t.indexOf('In October you gained 33 new subscribers: 12 from Coaster Trivia, 8 from trivia, 7 from musical bingo and 6 from other places.') !== -1, t);
  check('"That makes 36 subscribers in all."', t.indexOf('That makes 36 subscribers in all.') !== -1, t);
  check('where all 36 came from: Coaster Trivia 12, Trivia 11, Musical bingo 7, Other places 6',
    /Where all 36 came from Coaster Trivia 12 Trivia 11 Musical bingo 7 Other places 6/.test(t), t);
  check('bingo (4) and purchase raffle (2) are never said on their own', !/Bingo 4|bingo 4|4 from bingo|2 from the purchase raffle|Purchase raffle/.test(t), t);
  check('what a subscriber is, in the venue\'s own words on the phone', t.indexOf('A subscriber is a player who ticked "Send me offers from The Royal Hotel".') !== -1, t);
  check('the compare table says New subscribers 33 (under 5): the 3 from September is never printed', /New subscribers<\/td>[\s\S]{0,200}33 <span[^>]*>\(under 5\)/.test(r.html), r.html.slice(r.html.indexOf('New subscribers'), r.html.indexOf('New subscribers') + 300));
  check('the old one-line "said yes to hearing from you" is gone', !/said yes to hearing from you/.test(r.html));

  print('never a person');
  check('no player name in the email', !/Secret|Surname|Hidden/.test(r.html));
  check('no player email or mobile in the email', !/@example\.com|\+6141/i.test(r.html));
  check('no exact count under 5 next to a source in the section', !/\b[1-4] from\b/.test(t) && !/ [1-4] (Other|Trivia|Bingo)/.test(t), t);
  var pReads = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_players?') !== -1 && /marketing_optin=is\.true/.test(u); });
  check('ticked player rows are read without a name', pReads.length > 0 && pReads.every(function (u) { return !/first_name|last_name|display_name|postcode/.test(u.split('select=')[1] || ''); }), pReads);
  var cReads = URLS.filter(function (u) { return u.indexOf('/rest/v1/vp_captures?') !== -1; });
  check('captures are read ticked only and without a name', cReads.length > 0 && cReads.every(function (u) { return /marketing_optin=is\.true/.test(u) && !/first_name|last_name|postcode/.test(u.split('select=')[1] || ''); }), cReads);
  check('nothing about a person is kept in the answer (no key, email or mobile in the subscribers part)', !/@example\.com|\+6141|"key"/.test(JSON.stringify(r.rep.this_month.subscribers) + JSON.stringify(r.rep.last_month.subscribers)), JSON.stringify(r.rep).match(/.{80}(@example\.com|\+6141|"key").{40}/));
  check('no em or en dash in the section', !/[—–]/.test(r.sec));
  check('lowercase venueplay: the section never says VenuePlay', !/VenuePlay/.test(r.sec));
  check('no fixed widths in the section (reads on a phone)', !/width:\s*\d{3,}px/.test(r.sec) && !/min-width/.test(r.sec), r.sec);

  print('the rendered email fixture');
  if (WRITE) { writeFile(FIXTURE, r.html); print('  wrote ' + FIXTURE); }
  var want = null; try { want = readFile(FIXTURE); } catch (e) {}
  check('the rendered email matches ' + FIXTURE + ' exactly', want === r.html, want == null ? 'fixture missing: run with -- write' : 'differs');

  print('only the venue\'s own data');
  var z = await mailFor(VZ);
  check('the Anchor Pub: 9 new, 9 in all, all trivia (a@ at the Royal does not move it)', z.s.new_count === 9 && z.s.total === 9 && z.s.new_by.trivia === 9, z.s);
  check('its email: "33" and Coaster Trivia from the Royal are nowhere in it', !/Coaster Trivia/.test(z.sec) && !/\b33\b/.test(text(z.sec)), text(z.sec));
  check('"In October you gained 9 new subscribers, all from trivia."', text(z.sec).indexOf('In October you gained 9 new subscribers, all from trivia.') !== -1, text(z.sec));
  check('one source only: no "where they came from" table', !/Where all/.test(z.sec));
  world();
  var both = await vprMonth(ENV, DB.vp_venues, '2026-10', NOW);
  check('two venues in one read still count apart (33 and 9)', both[VA].this_month.subscribers.new_count === 33 && both[VZ].this_month.subscribers.new_count === 9);
  /* HQ's own all-venues month skips the subscriber read (main 1190 (d), trial-merge 5h): HQ never shows the block, so it never
     waits up to 20 s for it. vprHqReport passes { noSubs: true }; a venue's own month still reads it. */
  var realSR = vprSubsRead, nSR = 0;
  vprSubsRead = function () { nSR++; return realSR.apply(null, arguments); };
  vprForget();
  var hqm = await vprMonth(ENV, DB.vp_venues, '2026-10', NOW, { noSubs: true });
  check('HQ month (noSubs): the subscriber read is never made, no block, and never marked missing',
    nSR === 0 && !('subscribers' in hqm[VA].this_month) && !hqm[VA].subscribers_missing && !('new_subscribers' in hqm[VA].compare), [nSR, Object.keys(hqm[VA].this_month), hqm[VA].subscribers_missing]);
  var hqSrc = (function () { var f = String(vprHqReport); return f; })();
  check('vprHqReport asks its month with { noSubs: true }', /vprMonth\(env, venues, month, now, \{ noSubs: true \}\)/.test(hqSrc), hqSrc.slice(0, 300));
  vprForget();
  await vprMonth(ENV, DB.vp_venues, '2026-10', NOW);
  check('and a month without noSubs still reads the subscribers (once)', nSR === 1, nSR);
  vprSubsRead = realSR; vprForget();

  print('small numbers and no subscribers');
  world();
  var sep = await mailFor(VA, '2026-09'), st = text(sep.sec);
  check('September: 3 new is "under 5 new subscribers", 3 in all is "under 5 subscribers in all"',
    st.indexOf('You gained under 5 new subscribers in September.') !== -1 && st.indexOf('That makes under 5 subscribers in all.') !== -1, st);
  check('and no breakdown, no exact number', !/Where all/.test(st) && !/\b3\b/.test(st), st);
  world({ empty: true });
  var nov = await mailFor(VA, '2026-10'), nt = text(nov.sec);
  check('no new this month: said as none, the total kept', nt.indexOf('No new subscribers joined in October.') !== -1 && nt.indexOf('That makes under 5 subscribers in all.') !== -1, nt);
  DB.vp_players = DB.vp_players.filter(function (p) { return !p.marketing_optin; }); vprForget();
  var zero = await mailFor(VA, '2026-10');
  check('a venue with no subscribers at all: no section', !/Your subscribers/.test(zero.html));
  check('the groups rule: 9 trivia, 6 musical, 3 bingo -> musical joins the pile: Trivia 9, Other places 9',
    JSON.stringify(vprSubsGroups({ trivia: 9, musical_bingo: 6, bingo90: 3 }).map(function (x) { return [x.key, x.count]; })) === JSON.stringify([['trivia', 9], ['other', 9]]));
  check('the groups rule: 2 + 2 + 1 = 5 shown only as Other places', JSON.stringify(vprSubsGroups({ trivia: 2, bingo90: 2, coaster: 1 }).map(function (x) { return [x.key, x.count]; })) === JSON.stringify([['other', 5]]));
  check('the groups rule: 6 trivia and 3 bingo -> trivia joins the pile, only Other places 9 (nothing by source)',
    JSON.stringify(vprSubsGroups({ trivia: 6, bingo90: 3 }).map(function (x) { return [x.key, x.count]; })) === JSON.stringify([['other', 9]]));
  check('the groups rule: ties in Dean\'s order (trivia, musical bingo, bingo)', JSON.stringify(vprSubsGroups({ bingo90: 5, trivia: 5, musical_bingo: 5 }).map(function (x) { return x.key; })) === JSON.stringify(['trivia', 'musical_bingo', 'bingo90']));
  var noGames = await (async function () {
    var rep = { month: '2026-10', prev_month: '2026-09', this_month: { nights: 0, subscribers: { new_count: 6, total: 6, new_by: { coaster: 6 }, total_by: { coaster: 6 } } },
                last_month: { nights: 0, player_visits: 0 }, compare: {} };
    rep.this_month.subscribers.parts = vprSubsParts(rep.this_month.subscribers, 'October', 'The Royal Hotel');
    return (await vprEmailHtml(ENV, DB.vp_venues[0], rep, { to: 'owner@royalhotel.com.au' })).html;
  })();
  check('a month with no games but coaster sign-ups still gets the section: "In October you gained 6 new subscribers, all from Coaster Trivia."', text(noGames).indexOf('In October you gained 6 new subscribers, all from Coaster Trivia.') !== -1, text(sectionOf(noGames)));

  print('the account report page gets the same words');
  world();
  var page = await vpbMonthReport(as(OWNER, { venue_id: VA, month: '2026-10' }), ENV, J);
  var ps = page.body && page.body.report && page.body.report.this_month.subscribers;
  check('/account/month-report carries the subscriber words and no raw figure (review 7 Dec: devtools would show the 1 to 4s)',
    page.status === 200 && ps && JSON.stringify(Object.keys(ps)) === '["parts"]' && !(page.body.report.last_month || {}).subscribers, page.body && (page.body.error || page.body.report));
  var pcs = page.body && page.body.report && page.body.report.compare && page.body.report.compare.new_subscribers;
  check('and its compare row is words only: 33 now, under 5 before; no now, was, diff or pct',
    pcs && pcs.now_words === '33' && pcs.was_words === 'under 5' && JSON.stringify(Object.keys(pcs).sort()) === '["now_words","was_words"]', pcs);
  var parts = (ps && ps.parts) || [];
  check('and its parts are the same words the email paints', parts.length === 4 && parts.every(function (x) { return x.p ? r.html.indexOf(x.p) !== -1 : x.rows.every(function (row) { return r.html.indexOf(row[0]) !== -1; }); }), parts);
  check('the page parts carry no name or contact either', !/Secret|Surname|Hidden|@example|\+6141/.test(JSON.stringify(page.body.report)));
  var other = await vpbMonthReport(as(OTHER_OWNER, { venue_id: VA, month: '2026-10' }), ENV, J);
  check('another venue\'s owner asking for the Royal is refused', other.status === 400 && !(other.body && other.body.report), other.status);
  var html = readFile('venueplay/app/report.html');
  check('the report page paints this_month.subscribers.parts in its Your subscribers block',
    /<div class="label">Your subscribers<\/div>/.test(html) && /a\.subscribers&&a\.subscribers\.parts/.test(html) && /\["New subscribers","new_subscribers"\]/.test(html));

  /* FAIL SOFT (follow-up 7 Dec 2026, main 1181 (e)): the subscriber reads fail or hang, and the month report still goes,
     without the block, with no new words, and every other block as it was. HQ sees subscribers_missing. */
  print('the subscriber read fails soft');
  function heads(h) { return (h.match(/text-transform:uppercase;color:[^"]*">[^<]+</g) || []).map(function (x) { return x.replace(/^.*">/, '').replace(/<$/, ''); }); }
  world();
  var good = await mailFor(VA);
  var goodHeads = heads(good.html);
  check('(the good email has Your subscribers among its sections)', goodHeads.indexOf('Your subscribers') !== -1 && goodHeads.length >= 3, goodHeads);
  world(); FAIL['vp_captures:GET'] = 99;
  var bad1 = await mailFor(VA);
  check('a captures read that errors: the report is made, with no subscribers block and no New subscribers row',
    !!bad1.rep && bad1.rep.this_month.subscribers === undefined && bad1.rep.last_month.subscribers === undefined && bad1.rep.compare.new_subscribers === undefined &&
    !/Your subscribers/.test(bad1.html) && !/New subscribers/.test(bad1.html), bad1.rep && Object.keys(bad1.rep.this_month));
  check('every other section of the email is there, in the same order (only Your subscribers is gone)',
    JSON.stringify(heads(bad1.html)) === JSON.stringify(goodHeads.filter(function (x) { return x !== 'Your subscribers'; })), [heads(bad1.html), goodHeads]);
  check('the rest of the month is the same: nights, players, compare rows', bad1.rep.this_month.nights === good.rep.this_month.nights && bad1.rep.this_month.player_visits === good.rep.this_month.player_visits &&
    JSON.stringify(Object.keys(bad1.rep.compare).sort()) === JSON.stringify(Object.keys(good.rep.compare).filter(function (k) { return k !== 'new_subscribers'; }).sort()), Object.keys(bad1.rep.compare));
  check('no new words to the venue about it: no "subscriber", "could not", "sorry" or "try again" anywhere in the email',
    !/subscriber|could not|couldn|sorry|try again/i.test(text(bad1.html)), text(bad1.html).match(/.{60}(subscriber|could not|sorry|try again).{40}/i));
  check('HQ can tell: the answer is marked subscribers_missing (a good one is not)', bad1.rep.subscribers_missing === true && good.rep.subscribers_missing === undefined);
  FAIL = {};
  var again = await mailFor(VA);
  check('a month that went without the block is not kept: the next read (the database back) has it again',
    again.s && again.s.new_count === 33 && /Your subscribers/.test(again.html) && again.rep.subscribers_missing === undefined, again.s);
  world();
  var rf = globalThis.fetch;
  globalThis.fetch = function (url, opts) {   // only the subscribers' own sessions read (it alone asks for lobby_format) answers 503
    if (/\/rest\/v1\/vp_sessions\?.*lobby_format/.test(decodeURIComponent(String(url)))) return Promise.resolve({ ok: false, status: 503, text: function () { return Promise.resolve('down'); }, json: function () { return Promise.resolve({}); } });
    return rf(url, opts); };
  var bad2;
  try { bad2 = await vprMonth(ENV, DB.vp_venues, '2026-10', NOW); } finally { globalThis.fetch = rf; }
  check('the first subscriber read (sessions) failing: both venues answered, neither with subscribers, no throw',
    !!bad2[VA] && !!bad2[VZ] && bad2[VA].this_month.subscribers === undefined && bad2[VZ].this_month.subscribers === undefined && bad2[VA].subscribers_missing === true && bad2[VA].this_month.nights > 0, Object.keys(bad2));
  world();
  var keepParts = vprSubsParts, partsCalls = 0;
  vprSubsParts = function (a, b, c) { if (++partsCalls === 2) throw new Error('boom'); return keepParts(a, b, c); };
  var bad3;
  try { bad3 = await vprMonth(ENV, DB.vp_venues, '2026-10', NOW); } finally { vprSubsParts = keepParts; }
  check('the words throwing half way (second venue): no venue keeps half a block, both marked missing, no throw',
    partsCalls === 2 && !!bad3 && bad3[VA].this_month.subscribers === undefined && bad3[VZ].this_month.subscribers === undefined &&
    bad3[VA].compare.new_subscribers === undefined && bad3[VA].subscribers_missing === true && bad3[VZ].subscribers_missing === true, bad3 && [bad3[VA].this_month.subscribers, bad3[VZ].this_month.subscribers]);
  world();
  var realFetch = globalThis.fetch, realTimeout = globalThis.setTimeout, steps = 0;
  globalThis.fetch = function (url, opts) { if (String(url).indexOf('/rest/v1/vp_captures?') !== -1) return new Promise(function () {}); return realFetch(url, opts); };
  globalThis.setTimeout = function (fn, ms) { if (ms === 250) { steps++; return realTimeout(fn, 0); } return realTimeout(fn, ms); };
  var hung;
  try { hung = await mailFor(VA); } finally { globalThis.fetch = realFetch; globalThis.setTimeout = realTimeout; }
  check('a captures read that never answers: given up after 20 seconds (80 quarter-second steps); the email is made without the block',
    !!hung && steps === 80 && !/Your subscribers/.test(hung.html) && hung.rep.subscribers_missing === true && /Compared with/.test(hung.html), [steps, hung && hung.rep.subscribers_missing]);
  var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the deadline is 20 seconds, in quarter-second steps', WSRC.indexOf('const VPR_SUBS_WAIT_MS = 20000;') !== -1 && WSRC.indexOf('const VPR_SUBS_STEP_MS = 250;') !== -1);

  print('the monthly send goes on without the block');
  world(); FAIL['vp_captures:GET'] = 99;
  var tick = await vprMonthlySweep(Object.assign({}, ENV, { MONTHLY_REPORTS: 'on' }), NOW, { anyTime: true });
  var toRoyal = sent.filter(function (m) { return [].concat(m.to).indexOf('owner@royalhotel.com.au') !== -1; });
  check('the Royal\'s October report is SENT, without Your subscribers, with Compared with', toRoyal.length === 1 && !/Your subscribers/.test(toRoyal[0].html) && /Compared with/.test(toRoyal[0].html),
    [tick, sent.map(function (m) { return m.to; })]);
  check('the Anchor\'s is sent too: one failed read never holds a venue back', sent.some(function (m) { return [].concat(m.to).indexOf('boss@anchorpub.com.au') !== -1; }) && tick.sent === 2, tick);
  var sentRows = DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent'; });
  check('HQ\'s note: each sent row says subscribers_missing, and the tick counts them', sentRows.length === 2 && sentRows.every(function (a) { return a.detail && a.detail.subscribers_missing === true; }) && tick.subscribers_missing === 2,
    [tick, sentRows.map(function (a) { return a.detail; })]);
  world();
  var tick2 = await vprMonthlySweep(Object.assign({}, ENV, { MONTHLY_REPORTS: 'on' }), NOW, { anyTime: true });
  var okRows = DB.vp_admin_audit.filter(function (a) { return a.action === 'monthly_report_sent'; });
  check('a good month: no subscribers_missing anywhere, and the Royal\'s email has the block', tick2.sent === 2 && tick2.subscribers_missing === undefined && okRows.every(function (a) { return !('subscribers_missing' in (a.detail || {})); }) &&
    sent.some(function (m) { return [].concat(m.to).indexOf('owner@royalhotel.com.au') !== -1 && /Your subscribers/.test(m.html); }), [tick2, okRows.map(function (a) { return a.detail; })]);
  world(); FAIL['vp_captures:GET'] = 99;
  var pageBad = await vpbMonthReport(as(OWNER, { venue_id: VA, month: '2026-10' }), ENV, J);
  check('the account report page answers 200 without the block (no error), its other parts there',
    pageBad.status === 200 && pageBad.body.report && pageBad.body.report.this_month.subscribers === undefined && !(pageBad.body.report.compare || {}).new_subscribers &&
    pageBad.body.report.this_month.nights === good.rep.this_month.nights, pageBad.status + ' ' + JSON.stringify(pageBad.body).slice(0, 300));
  FAIL = {};

  print('');
  print(fails ? fails + ' of ' + ran + ' checks FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('THREW ' + e + '\n' + (e && e.stack)); fails++; });
