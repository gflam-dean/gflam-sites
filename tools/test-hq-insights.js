/* HQ > REPORTING > INSIGHTS, RUN AND NOT WORD-SEARCHED (Jobs row 457, smallest useful version, 28 Nov 2026).
   Runs the REAL billing Worker's POST /admin/insights (tools/rig-billing-worker.js: fake PostgREST, which answers a
   HEAD count the way PostgREST does) and the REAL page script venueplay/app/vp-insights-hq.js on a small fake page:
     1. who may call it: no login 401, a venue host's login 403, a token that does not verify 401, any HQ role ok
     2. it only reads (no POST, PATCH or DELETE), and no player's name, mobile, email or postcode is in what it returns;
        players are counted by the database (HEAD), never read as rows
     3. the week's numbers: test venues, try-it demos, a lobby with no game, last week and next week left out; a 1 am
        finish is the night before; a Perth venue's night is its own; sign-ups, closures and ratings for the week
     4. one venue's 8 weeks and its trend line; the week asked for snaps to its Monday, a future or bad week is this week
     5. bounded: every session and rating read has a date window; a week over the session limit is refused in words;
        a count that fails is an error, never a short number
     6. the pure parts: vpiTally, vpiTrendWords, vpiWeekOf, and the page's weeksBack, requestFor, tiles, weekLine
     7. the page: the tiles, the venue pick, the 8 week lines, text never HTML, 44 px taps, the empty week
     8. hq.html loads the script, has the pane and the tab, goPane opens it, the menu puts it in Reporting
     12. review 457 (30 Nov 2026): an older Worker with no states or lists never says "no venue ran a night"; visits not
        people; State not set in the pick only when a real venue has none; same-named venues told apart; one country tally
   Run from the repo root:  jsc tools/test-hq-insights.js */
/* A FIXED CLOCK (Jobs clock pin, 30 Nov 2026). "This week" rows are built from now, and the Worker reads now as
   Date.now() and new Date(). In the first two hours of a Brisbane Monday those disagree on the week (the 2 am night rule),
   so this suite went red from 00:00 to 02:00 every Monday. Every reading of the clock here, the Worker's and the
   page's included, is Wednesday 25 Nov 2026 12:00 Brisbane (02:00 UTC). No product code changes. */
var VP_FIXED_NOW = Date.UTC(2026, 10, 25, 2, 0, 0);
Date = (function (Base) { class FixedDate extends Base { constructor(...a) { if (a.length === 0) super(VP_FIXED_NOW); else super(...a); } static now() { return VP_FIXED_NOW; } } return FixedDate; })(Date);
load('tools/rig-billing-worker.js');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function section(t) { print(''); print(t); }

var A = '00000000-0000-4000-8000-0000000000a1', B = '00000000-0000-4000-8000-0000000000b2', C = '00000000-0000-4000-8000-0000000000c3', D = '00000000-0000-4000-8000-0000000000d4';
var ASKS = [];
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) { var m = (opts || {}).method || 'GET'; if (String(url).indexOf('/rest/v1/') >= 0) ASKS.push(m + ' ' + String(url).replace(/^.*\/rest\/v1\//, '')); return _f(url, opts); };
function writes() { return ASKS.filter(function (a) { return !/^(GET|HEAD) /.test(a); }); }

/* Fixed times, never the clock. The week is Monday 16 to Sunday 22 Nov 2026 in Brisbane (UTC+10). */
tbl('vp_venues').push(
  { id: A, name: 'The Corner Pub', slug: 'the-corner-pub', timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-09-01T00:00:00Z', closed_at: null },
  { id: B, name: '<b>Bad</b> Pub', slug: 'bad-pub', timezone: 'Australia/Perth', au_state: 'WA', created_at: '2026-11-18T02:00:00Z', closed_at: null },   // signed up this week
  { id: C, name: 'Test Alpha', slug: 'test-alpha', timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-11-17T02:00:00Z', closed_at: null },   // a test venue
  { id: D, name: 'Gone Hotel', slug: 'gone-hotel', timezone: 'Australia/Brisbane', au_state: 'NSW', created_at: '2026-08-01T00:00:00Z', closed_at: '2026-11-20T03:00:00Z' });
function sess(id, venue, at, demo) { tbl('vp_sessions').push({ id: id, venue_id: venue, opened_at: at, created_at: at, is_demo: !!demo }); }
function game(id, s, format) { tbl('vp_games').push({ id: id, session_id: s, seq: 1, format: format }); }
var PN = 0;
function players(s, n, test) { for (var i = 0; i < n; i++) { PN++; tbl('vp_players').push({ id: 'p' + PN, session_id: s, is_test: !!test, display_name: 'Zelda' + PN, first_name: 'Zelda', last_name: 'Quokka',
  email: 'zelda' + PN + '@example.com', mobile: '0412345' + ('00' + PN).slice(-3), postcode: '4221', device_id: 'dev' + PN }); } }
sess('s1', A, '2026-11-17T09:00:00Z'); game('g1', 's1', 'trivia'); game('g2', 's1', 'musical_bingo'); players('s1', 3); players('s1', 1, true);   // Tue night
sess('s2', A, '2026-11-22T15:30:00Z'); game('g3', 's2', 'bingo90'); players('s2', 2);       // 1:30 am Mon 23 in Brisbane: the night of Sun 22
sess('s3', B, '2026-11-20T12:00:00Z'); game('g4', 's3', 'raffle'); players('s3', 4);        // 8 pm Friday in Perth
sess('s4', C, '2026-11-18T09:00:00Z'); game('g5', 's4', 'trivia'); players('s4', 5);        // a test venue
sess('s5', A, '2026-11-19T09:00:00Z', true); game('g6', 's5', 'trivia'); players('s5', 6); // a try-it demo
sess('s6', A, '2026-11-21T09:00:00Z'); players('s6', 7);                                    // a lobby with no game
sess('s7', A, '2026-11-10T09:00:00Z'); game('g7', 's7', 'trivia'); players('s7', 10);       // the week before
sess('s8', A, '2026-11-23T14:30:00Z'); game('g8', 's8', 'trivia'); players('s8', 8);        // 0:30 am Tue 24: next week
sess('s9', A, '2026-11-15T16:30:00Z'); game('g9', 's9', 'trivia'); players('s9', 1);        // 2:30 am Mon 16 in Brisbane (still the 15th in UTC): this week
function fb(id, venue, rating, at) { tbl('vp_game_feedback').push({ id: id, venue_id: venue, session_id: null, game_id: null, format: 'trivia', source: 'player', rating: rating, created_at: at }); }
fb('f1', A, 3, '2026-11-17T10:00:00Z'); fb('f2', A, 1, '2026-11-22T15:40:00Z'); fb('f3', B, 2, '2026-11-20T13:00:00Z');
fb('f4', C, 3, '2026-11-18T10:00:00Z'); fb('f5', A, 3, '2026-11-10T10:00:00Z');
tbl('vp_game_feedback').push({ id: 'f6', venue_id: A, session_id: null, game_id: null, format: 'trivia', source: 'host', rating: 1, created_at: '2026-11-17T10:00:00Z' });   // not a player

tbl('vp_platform_admins').push({ auth_user_id: 'u-hq', role: 'owner', label: 'Dean' }, { auth_user_id: 'u-staff', role: 'staff', label: 'Staff' });
vpaVerifyJWT = async function (tok) { return { hq: { sub: 'u-hq' }, staff: { sub: 'u-staff' }, host: { sub: 'u-host', email: 'host@pub' } }[tok] || null; };
function REQA(body, tok) { return { text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function (h) { return /^authorization$/i.test(h) && tok ? 'Bearer ' + tok : ''; } } }; }
function route(body, tok) { return vpaHandleInsights(REQA(body, tok === undefined ? 'hq' : tok), ENV, J); }

/* ---- the page: a fake document small enough to trust ---- */
var PAGE_SRC = readFile('venueplay/app/vp-insights-hq.js');
var INNER = [];
function El(tag) {
  var e = { tagName: String(tag).toUpperCase(), children: [], attrs: {}, style: {}, className: '', _text: '', handlers: {}, value: '' };
  e.appendChild = function (c) { e.children.push(c); c.parentNode = e; return c; };
  e.insertBefore = function (c, ref) { var i = e.children.indexOf(ref); if (i < 0) e.children.push(c); else e.children.splice(i, 0, c); c.parentNode = e; return c; };
  e.setAttribute = function (k, v) { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
  e.getAttribute = function (k) { return k in e.attrs ? e.attrs[k] : null; };
  e.addEventListener = function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); };
  e.fire = function (t) { (e.handlers[t] || []).forEach(function (f) { f.call(e, { target: e }); }); };
  Object.defineProperty(e, 'textContent', { get: function () { return e._text + e.children.map(function (c) { return c.textContent; }).join(''); },
    set: function (v) { e._text = String(v); e.children = []; } });
  Object.defineProperty(e, 'innerHTML', { set: function (v) { INNER.push([e.id || e.tagName, String(v)]); e._html = String(v); if (e.id === 'paneInsights') parsePane(e, String(v)); }, get: function () { return e._html || ''; } });
  /* Like a browser's HTMLOptionsCollection: indexed, with a length, but no Array methods of its own (review 457 fix: the page
     once called options.filter, which throws in Chrome). The suite reads it through Array.from. */
  Object.defineProperty(e, 'options', { get: function () { var a = e.children.filter(function (c) { return c.tagName === 'OPTION'; }); a.filter = a.map = a.forEach = a.some = undefined; return a; } });
  return e;
}
var byId = {};
function parsePane(pane, html) {
  ['inWeek', 'inVenuePick', 'inRefresh', 'inStatus', 'inTiles', 'inRank', 'inVenue'].forEach(function (id) {
    var k = El(/^in(Week|VenuePick)$/.test(id) ? 'select' : id === 'inRefresh' ? 'button' : 'div'); k.setAttribute('id', id); byId[id] = k; pane.appendChild(k);
  });
  var sel = /<select id="inWeek"[^>]*>(.*?)<\/select>/.exec(html);
  (sel ? sel[1] : '').replace(/<option value="([^"]*)"( selected)?>/g, function (_, v, s) { var o = El('option'); o.value = v; byId.inWeek.appendChild(o); if (s) byId.inWeek.value = v; });
  var o0 = El('option'); o0.value = ''; byId.inVenuePick.appendChild(o0);
}
var doc = { getElementById: function (i) { return byId[i] || null; }, createElement: El };
var pane = El('div'); pane.setAttribute('id', 'paneInsights'); byId.paneInsights = pane;
var win = { document: doc };
(new Function('window', PAGE_SRC))(win);
var P = win.VPInsightsHQ;
var LAST = null, ASKED = [], H_POST = null;
function tileVal(k) { var t = (byId.inTiles ? byId.inTiles.children : []).filter(function (c) { return c.getAttribute('data-intile') === k; })[0]; return t ? t.children[1].textContent : null; }
function tileKeys() { return (byId.inTiles ? byId.inTiles.children : []).map(function (c) { return c.getAttribute('data-intile'); }).join(); }
function weekRows() { var out = []; (function walk(x) { if (x.getAttribute && x.getAttribute('data-inweek') !== null) out.push(x); x.children.forEach(walk); })(byId.inVenue || El('div')); return out; }
async function settle() { await LAST; for (var q = 0; q < 4; q++) await null; }

(async function () {
  try {
    section('1. who may call /admin/insights (the real vpaRequireAdmin)');
    var r = await route({ week: '2026-11-16' }, '');
    check('no login: 401, and no numbers', r.status === 401 && !r.body.total, r);
    r = await route({ week: '2026-11-16' }, 'host');
    check('a venue host\'s login (not a Gflam admin): 403, and no numbers', r.status === 403 && !r.body.total, r);
    r = await route({ week: '2026-11-16' }, 'nonsense');
    check('a token that does not verify: 401', r.status === 401 && !r.body.total, r);
    r = await route({ week: '2026-11-16' }, 'staff');
    check('an HQ staff login: allowed (any Gflam admin, no role list)', r.status === 200 && r.body.ok === true, r.status);
    check('the route is wired at POST /admin/insights to this handler', /request\.method === 'POST' && path === '\/admin\/insights'\s+&& typeof vpaHandleInsights === 'function'\)\s+return await vpaHandleInsights\(/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')));

    section('2. it only reads, players are counted by the database, and no person is in the answer');
    ASKS = [];
    r = await route({ week: '2026-11-16', venue_id: A });
    check('no POST, PATCH or DELETE while it answers', writes().length === 0, writes());
    var pa = ASKS.filter(function (a) { return / vp_players/.test(a); });
    check('vp_players is only ever asked for a count (HEAD), never read as rows', pa.length > 0 && pa.every(function (a) { return /^HEAD vp_players\?session_id=in\.\(/.test(a) && /select=id&limit=1$/.test(a); }), pa);
    var js = JSON.stringify(r.body);
    check('no name, email, mobile, postcode or device of a player in what it returns', !/Zelda|Quokka|@|0412345|4221|dev\d/.test(js), js.slice(0, 300));
    check('and no player id or session id either: counts only', !/"p\d+"|"s\d"/.test(js) && js.indexOf('session') < 0, js.slice(0, 300));
    check('no money in it (billing is the Billing tab)', !/cents|price|stripe|amount|revenue/i.test(js), js.slice(0, 300));

    section('3. the week\'s numbers, nationwide');
    r = await route({ week: '2026-11-16' });
    var t = r.body.total || {};
    check('the week is Monday 16 to Sunday 22 November', r.body.week && r.body.week.from === '2026-11-16' && r.body.week.to === '2026-11-22', r.body.week);
    check('2 venues ran a game (the test venue, the demo and the lobby left out)', t.venues_active === 2, t);
    check('4 nights: Monday (2:30 am Brisbane, the 15th in UTC), Tuesday and Sunday (a 1:30 am finish) at The Corner Pub, Friday in Perth', t.nights === 4, t);
    check('5 games, by type in the house order: trivia, musical bingo, bingo, raffle', t.games === 5 && JSON.stringify(t.by_game) === JSON.stringify([{ game: 'trivia', count: 2 }, { game: 'musical bingo', count: 1 }, { game: 'bingo', count: 1 }, { game: 'raffle', count: 1 }]), t);
    check('10 players: a test player, the demo\'s, the lobby\'s, the test venue\'s and the other weeks\' left out', t.players === 10, t.players);
    check('1 new sign-up (the test venue that signed up too is left out), 1 venue closed', t.signups === 1 && t.cancelled === 1, t);
    check('ratings: Loved it 1, Good 1, Not for me 1 (the test venue, last week and a host\'s rating left out)', JSON.stringify(t.feedback) === JSON.stringify({ loved: 1, good: 1, not_for_me: 1 }), t.feedback);
    var vl = r.body.venues || [];
    check('the venue pick list: real venues by name, with this week\'s games, no test venue', vl.map(function (v) { return v.name + ':' + v.games; }).join('|') === '<b>Bad</b> Pub:1|Gone Hotel:0|The Corner Pub:4', vl);
    check('each venue in the list carries only id, name, state, games and (row 949) whether it is a house venue', vl.every(function (v) { return Object.keys(v).sort().join() === 'games,house,id,name,state' && v.house === false; }), vl[0]);
    check('nationwide asks for no venue detail', r.body.venue === null);
    var rn = await route({ week: '2026-11-23' });
    check('next week has the 0:30 am Tuesday night and nothing else', rn.body.total.nights === 1 && rn.body.total.players === 8 && rn.body.total.signups === 0, rn.body.total);

    section('4. one venue, 8 weeks, and the week asked for');
    r = await route({ week: '2026-11-19', venue_id: A });
    var v = r.body.venue || {};
    check('a Thursday snaps to its Monday, 16 November', r.body.week.from === '2026-11-16', r.body.week);
    check('8 weeks, oldest first, the last is the week shown', (v.weeks || []).length === 8 && v.weeks[0].week === '2026-09-28' && v.weeks[7].week === '2026-11-16', (v.weeks || []).map(function (w) { return w.week; }));
    check('the week shown: 3 nights, 4 games, 6 players, Loved it 1 and Not for me 1', v.weeks[7].nights === 3 && v.weeks[7].games === 4 && v.weeks[7].players === 6 && v.weeks[7].feedback.loved === 1 && v.weeks[7].feedback.not_for_me === 1, v.weeks[7]);
    check('the week before: 1 night, 10 players', v.weeks[6].nights === 1 && v.weeks[6].players === 10, v.weeks[6]);
    check('the trend line says it is down on its usual week, with the numbers', v.trend === 'Down: 6 players this week, 10 a week on average over the one earlier week with a night.', v.trend);
    var rt = await route({ week: '2026-11-16', venue_id: C });
    check('a test venue can be looked at, and says it is one', rt.status === 200 && rt.body.venue && rt.body.venue.test === true && rt.body.venue.weeks[7].players === 5, rt.body.venue);
    var rx = await route({ week: '2026-11-16', venue_id: '00000000-0000-4000-8000-000000000999' });
    check('a venue id that is not on venueplay: 404 in words', rx.status === 404 && /not on venueplay/.test(rx.body.error), rx);
    var thisMon = P.monday(P.brisDay(Date.now()));
    var rf = await route({ week: '2099-01-05' }), rb = await route({ week: '2026-02-30' }), rq = await route({ week: "x' or 1=1" });
    check('a future week, a day that does not exist and nonsense are all this week', rf.body.week.from === thisMon && rb.body.week.from === thisMon && rq.body.week.from === thisMon, [rf.body.week, rb.body.week, rq.body.week, thisMon]);

    section('5. bounded, and fails closed');
    ASKS = [];
    await route({ week: '2026-11-16', venue_id: A });
    var timed = ASKS.filter(function (a) { return /^GET (vp_sessions|vp_game_feedback)\?/.test(a); });
    check('every session and rating read has a created_at window (2 days either side)', timed.filter(function (a) { return /^GET vp_sessions/.test(a); }).length >= 2 && timed.filter(function (a) { return /^GET vp_game_feedback/.test(a); }).length >= 2 && timed.every(function (a) { return /and=\(created_at\.gte\.\d{4}-\d{2}-\d{2}T00:00:00Z,created_at\.lt\.\d{4}-\d{2}-\d{2}T00:00:00Z\)/.test(decodeURIComponent(a)); }), timed);
    check('and every session read leaves the try-it demos out', timed.filter(function (a) { return /^GET vp_sessions/.test(a); }).every(function (a) { return a.indexOf('is_demo=not.is.true') > 0; }));
    var games = ASKS.filter(function (a) { return /^GET vp_games/.test(a); });
    check('games are read only for the sessions found, a chunk at a time', games.length > 0 && games.every(function (a) { return /^GET vp_games\?session_id=in\.\(/.test(a); }), games);
    FAIL['vp_players:HEAD'] = 1;
    var r5 = await route({ week: '2026-11-16' });
    check('a player count that fails: 503 in words, and no numbers (never a short count)', r5.status === 503 && !r5.body.total && /try again/.test(r5.body.error), r5);
    FAIL['vp_sessions:GET'] = 1;
    r5 = await route({ week: '2026-11-16' });
    check('a session read that fails: 503, no numbers', r5.status === 503 && !r5.body.total, r5);
    for (var i = 0; i < 1501; i++) tbl('vp_sessions').push({ id: 'big' + i, venue_id: A, opened_at: '2026-06-02T09:00:00Z', created_at: '2026-06-02T09:00:00Z', is_demo: false });
    ASKS = [];
    var r6 = await route({ week: '2026-06-01' });
    check('a week with over 1,500 sessions is refused in words, before any game or player is counted', r6.status === 413 && /Pick one venue/.test(r6.body.error) && !ASKS.some(function (a) { return /vp_games|vp_players/.test(a); }), [r6.status, r6.body, ASKS.length]);
    check('and that 413 still carries the venue pick list (so the page can offer "Pick one venue"), with no week numbers', r6.body.too_big === true && (r6.body.venues || []).map(function (v) { return v.name + ':' + v.games; }).join('|') === '<b>Bad</b> Pub:null|Gone Hotel:null|The Corner Pub:null' && !r6.body.total, r6.body.venues);
    sess('bq', B, '2026-06-03T12:00:00Z'); game('gbq', 'bq', 'trivia'); players('bq', 2);   // a quiet venue in the same huge week
    var r7 = await route({ week: '2026-06-01', venue_id: B });
    check('review M1: the same huge week WITH a quiet venue picked answers 200 with that venue\'s 8 weeks (1 night, 1 game, 2 players), the country total left out', r7.status === 200 && r7.body.total === null && r7.body.too_big === true && r7.body.venue && r7.body.venue.weeks.length === 8 && r7.body.venue.weeks[7].nights === 1 && r7.body.venue.weeks[7].games === 1 && r7.body.venue.weeks[7].players === 2, [r7.status, r7.body.error, r7.body.venue && r7.body.venue.weeks[7]]);
    var r8 = await route({ week: '2026-06-01', venue_id: A });
    check('the busy venue itself, over the cap on its own 8 weeks: 413 in its own words, never "Pick one venue" again', r8.status === 413 && !/Pick one venue/.test(r8.body.error) && /That venue has more sessions/.test(r8.body.error), r8);
    var r9 = await route({ week: '2026-11-16', venue_id: A });
    check('a normal week with a venue picked still has the country total and too_big false', r9.status === 200 && r9.body.too_big === false && r9.body.total && r9.body.total.nights === 4, [r9.status, r9.body.too_big]);
    DB.vp_sessions = tbl('vp_sessions').filter(function (x) { return String(x.id).indexOf('big') !== 0; });

    section('5b. every read names exactly its columns (review S4: a column added to any select turns this red)');
    ASKS = [];
    await route({ week: '2026-11-16', venue_id: A });
    /* status + suspended_reason (4 Dec 2026, INBOX 1033): a failed card is paused with a bill owing, not a closure. Its clock
       is a second, separate read (vpaWithNonpaymentClock) of exactly id,nonpayment_since,cancel_at_period_end, only when an
       ended venue exists: still no player or contact column. */
    var PIN = { vp_venues: 'id,name,slug,au_state,timezone,created_at,closed_at,status,suspended_reason', vp_admin_audit: 'action,target,created_at', vp_sessions: 'id,venue_id,opened_at,created_at',
      vp_games: 'id,session_id,format', vp_game_feedback: 'id,venue_id,rating,created_at', vp_players: 'id', vp_platform_admins: null };
    var seenT = {}, badSel = [];
    ASKS.forEach(function (a) {
      var m = /^(GET|HEAD) ([a-z_]+)\?(.*)$/.exec(a); if (!m) { badSel.push(a); return; }
      seenT[m[2]] = true;
      if (!(m[2] in PIN)) { badSel.push('unexpected table ' + a); return; }
      if (PIN[m[2]] === null) return;   // the sign-in check (vpaRequireAdmin), shared with every HQ route
      var sel = (/(?:^|&)select=([^&]*)/.exec(decodeURIComponent(m[3])) || [])[1];
      if (sel !== PIN[m[2]] && !(m[2] === 'vp_venues' && sel === 'id,nonpayment_since,cancel_at_period_end')) badSel.push(m[2] + ' select=' + sel);
    });
    check('vp_venues, vp_admin_audit, vp_sessions, vp_games, vp_game_feedback and vp_players were each read', ['vp_venues', 'vp_admin_audit', 'vp_sessions', 'vp_games', 'vp_game_feedback', 'vp_players'].every(function (k) { return seenT[k]; }), Object.keys(seenT));
    check('each select is exactly its listed columns, and no other table is read', badSel.length === 0, badSel);

    section('6. the pure parts');
    var VZ = [{ id: 'v1', timezone: 'Australia/Brisbane', created_at: '2026-11-16T00:00:00Z' }];
    var tl = vpiTally({ from: '2026-11-16', to: '2026-11-22', venues: VZ, tests: new Set(), sessions: [{ id: 'a', venue_id: 'v1', opened_at: '2026-11-16T09:00:00Z' }, { id: 'b', venue_id: 'v1', opened_at: '2026-11-16T10:00:00Z' }, { id: 'c', venue_id: 'nope', opened_at: '2026-11-16T10:00:00Z' }],
      games: [{ session_id: 'a', format: 'purchase_raffle' }, { session_id: 'b', format: 'trivia' }, { session_id: 'c', format: 'trivia' }], feedback: [] });
    check('vpiTally: two sessions on one night are one night; a session of an unknown venue is left out; an unknown game keeps its own words, last', tl.nights === 1 && tl.games === 2 && tl.signups === 1 && tl.by_game.map(function (g) { return g.game; }).join() === 'trivia,purchase raffle' && JSON.stringify(tl.night_sessions) === '{"v1|2026-11-16":["a","b"]}', tl);
    var VS = [{ id: 'v2', timezone: 'Australia/Brisbane', created_at: '2026-11-22T15:00:00Z', closed_at: '2026-11-22T15:30:00Z' }];
    var sIn = vpiTally({ from: '2026-11-23', to: '2026-11-29', venues: VS, tests: new Set(), sessions: [], games: [], feedback: [] });
    var sOut = vpiTally({ from: '2026-11-16', to: '2026-11-22', venues: VS, tests: new Set(), sessions: [], games: [], feedback: [] });
    check('review S3: a sign-up and a closure at 01:00 and 01:30 Monday Brisbane are in the NEW week (calendar days, no 2 hour night shift)', sIn.signups === 1 && sIn.cancelled === 1 && sOut.signups === 0 && sOut.cancelled === 0, [sIn.signups, sIn.cancelled, sOut.signups, sOut.cancelled]);
    check('vpiTrendWords: up, about the same, no night this week, nothing to compare', vpiTrendWords([{ nights: 1, players: 10 }, { nights: 1, players: 12 }]) === 'Up: 12 players this week, 10 a week on average over the one earlier week with a night.'
      && /^About the same: 10 players/.test(vpiTrendWords([{ nights: 1, players: 9 }, { nights: 0, players: 0 }, { nights: 1, players: 11 }, { nights: 1, players: 10 }]))
      && vpiTrendWords([{ nights: 1, players: 9 }, { nights: 0, players: 0 }]) === 'No night this week. 9 players a week on average over the one earlier week with a night.'
      && vpiTrendWords([{ nights: 0, players: 0 }, { nights: 2, players: 9 }]) === 'No earlier weeks with a night to compare with yet.' && vpiTrendWords([{ nights: 0, players: 0 }]) === 'No nights in these weeks.');
    check('vpiWeekOf: a Sunday is its own week, 1 Jan 2027 (a Friday) is the week of 28 Dec, 3 am Monday is the new week and 1 am still the old night, from a fixed now', vpiWeekOf('2026-11-22', '2027-03-01T00:00:00Z') === '2026-11-16' && vpiWeekOf('2027-01-01', '2027-03-01T00:00:00Z') === '2026-12-28' && vpiWeekOf('', '2026-11-22T17:00:00Z') === '2026-11-23' && vpiWeekOf('', '2026-11-22T15:00:00Z') === '2026-11-16');
    check('weeksBack: 12 Mondays, newest first, across a new year, from a fixed time', (function () { var w = P.weeksBack(Date.UTC(2027, 0, 6), 12); return w.length === 12 && w[0][0] === '2027-01-04' && w[1][0] === '2026-12-28' && w[0][1] === 'This week, from 4 Jan 2027' && w[1][1] === 'Week of 28 Dec 2026'; })(), P.weeksBack(Date.UTC(2027, 0, 6), 2));
    check('requestFor keeps a week and a venue id, drops anything else', JSON.stringify(P.requestFor({ week: '2026-11-16', venue: A })) === JSON.stringify({ week: '2026-11-16', venue_id: A }) && JSON.stringify(P.requestFor({ week: 'soon', venue: "x' or 1=1" })) === '{}');
    check('tiles: 9 nationwide, 6 for one venue (no venues, sign-ups or closures)', P.tiles({}, true).map(function (x) { return x.key; }).join() === 'venues,nights,empty,games,players,bygame,signups,cancelled,feedback' && P.tiles({}, false).map(function (x) { return x.key; }).join() === 'nights,empty,games,players,bygame,feedback');
    check('weekLine: words with one and many, and the bar as a share of the busiest week', (function () { var l = P.weekLine({ week: '2026-11-16', nights: 1, games: 2, players: 5 }, 10); return l.when === 'Week of 16 Nov 2026' && l.words === '1 night · 2 games · 5 players' && l.bar === 50 && P.weekLine({}, 0).bar === 0; })());

    section('7. the page shows what the route sends');
    P.init({ post: H_POST = function (path, body) { ASKED.push([path, body]); LAST = vpaHandleInsights(REQA(body, 'hq'), ENV, J).then(function (x) { return x.body; }); return LAST; } });
    P.open(); await settle();
    check('it asks POST /admin/insights for this week', ASKED.length === 1 && ASKED[0][0] === '/admin/insights' && ASKED[0][1].week === thisMon && !ASKED[0][1].venue_id, ASKED);
    P._state.week = '2026-11-16'; byId.inRefresh.fire('click'); await settle();
    check('9 tiles for the country, in order', tileKeys() === 'venues,nights,empty,games,players,bygame,signups,cancelled,feedback', tileKeys());
    check('the tiles say 2 venues, 4 nights, 5 games, 10 players, 1 sign-up, 1 closed', tileVal('venues') === '2' && tileVal('nights') === '4' && tileVal('games') === '5' && tileVal('players') === '10' && tileVal('signups') === '1' && tileVal('cancelled') === '1', tileKeys());
    check('games by type and the ratings in words', tileVal('bygame') === 'trivia 2 · musical bingo 1 · bingo 1 · raffle 1' && tileVal('feedback') === 'Loved it 1 · Good 1 · Not for me 1', [tileVal('bygame'), tileVal('feedback')]);
    check('the status line names the country and the week', byId.inStatus.textContent === 'The whole country, 16 Nov 2026 to 22 Nov 2026', byId.inStatus.textContent);
    check('the venue pick: the whole country, then each state (row 457 step 2; no State not set while every venue has a state, review 457 S2), then each venue (state), from the route', Array.from(byId.inVenuePick.options).map(function (o) { return o.textContent; }).join('|') === '|State: QLD|State: NSW|State: VIC|State: WA|State: SA|State: TAS|State: NT|State: ACT|State: NZ|<b>Bad</b> Pub (WA)|Gone Hotel (NSW)|The Corner Pub (QLD)', Array.from(byId.inVenuePick.options).map(function (o) { return o.textContent; }));
    byId.inVenuePick.value = A; byId.inVenuePick.fire('change'); await settle();
    check('picking a venue asks for it', ASKED[ASKED.length - 1][1].venue_id === A && ASKED[ASKED.length - 1][1].week === '2026-11-16', ASKED[ASKED.length - 1]);
    check('its 6 tiles: 3 nights, 4 games, 6 players', tileKeys() === 'nights,empty,games,players,bygame,feedback' && tileVal('nights') === '3' && tileVal('games') === '4' && tileVal('players') === '6', tileKeys());
    var wr = weekRows();
    check('8 week lines, newest first, with words', wr.length === 8 && wr[0].getAttribute('data-inweek') === '2026-11-16' && wr[0].children[1].textContent === '3 nights · 4 games · 6 players' && wr[1].children[1].textContent === '1 night · 1 game · 10 players', wr.map(function (w) { return w.textContent; }));
    check('the busiest week has the full bar, this week 60% of it', wr[1].children[2].style.width === '100%' && wr[0].children[2].style.width === '60%', [wr[1].children[2].style.width, wr[0].children[2].style.width]);
    check('the trend line is on the page', byId.inVenue.textContent.indexOf('Down: 6 players this week') >= 0, byId.inVenue.textContent.slice(0, 200));
    byId.inVenuePick.value = B; byId.inVenuePick.fire('change'); await settle();
    check('a venue name that is markup stays text', byId.inStatus.textContent.indexOf('<b>Bad</b> Pub (WA), ') === 0 && byId.inVenue.textContent.indexOf('at <b>Bad</b> Pub') >= 0, byId.inStatus.textContent);
    var htmlWrites = INNER.filter(function (w) { return w[0] !== 'paneInsights'; });
    check('nothing but the empty pane is ever given innerHTML, and its markup holds no venue name', htmlWrites.length === 0 && INNER.every(function (w) { return w[1].indexOf('Corner') < 0 && w[1].indexOf('<b>Bad') < 0; }), htmlWrites);
    check('no email or player name anywhere on the page', !/@|Zelda/.test(pane.textContent));
    var css = (/<style>([\s\S]*?)<\/style>/.exec(pane.innerHTML) || [])[1] || '';
    check('review S1: the players tile says Player visits (rows per session, as Monthly reports count)', P.tiles({}, true).filter(function (x) { return x.key === 'players'; })[0].label === 'Player visits' && P.tiles({}, false).filter(function (x) { return x.key === 'players'; })[0].label === 'Player visits');
    check('review S2: the one-line night rule sits right under the tiles', /<div id="inTiles"><\/div><p class="note" id="inNightNote"[^>]*>A night = a venue with at least one game and at least one real player; times up to 2 am count to the night before\.<\/p>/.test(pane.innerHTML));
    check('the week, venue and Refresh are 44 px taps; the pane never scrolls sideways', /#inFilters select,#inFilters button\{[^}]*min-height:44px/.test(css) && /#paneInsights\{max-width:100%;overflow-x:hidden\}/.test(css), css.slice(0, 200));
    check('two tiles a row on a phone, four on a laptop, and a long value wraps', /#inTiles\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css) && /min-width:760px\)\{#inTiles\{grid-template-columns:repeat\(4/.test(css) && /\.invalue\{[^}]*overflow-wrap:anywhere/.test(css));
    byId.inVenuePick.value = ''; byId.inVenuePick.fire('change'); await settle(); for (var q2 = 0; q2 < 40; q2++) await null;
    P._state.week = '2026-05-04'; byId.inRefresh.fire('click'); await settle();
    check('an empty week: every tile is 0, games by type says None, ratings all 0', tileVal('venues') === '0' && tileVal('players') === '0' && tileVal('bygame') === 'None' && tileVal('feedback') === 'Loved it 0 · Good 0 · Not for me 0', tileKeys());
    FAIL['vp_players:HEAD'] = 1; P._state.week = '2026-11-16'; byId.inRefresh.fire('click'); await settle();
    check('a failed read: the Worker\'s words, and no tiles left showing old numbers', byId.inStatus.textContent === 'Could not read the numbers just now. Please try again.' && byId.inTiles.children.length === 0, byId.inStatus.textContent);
    for (var i2 = 0; i2 < 1501; i2++) tbl('vp_sessions').push({ id: 'big' + i2, venue_id: A, opened_at: '2026-06-02T09:00:00Z', created_at: '2026-06-02T09:00:00Z', is_demo: false });
    byId.inVenuePick.children = byId.inVenuePick.children.slice(0, 11); P._state.filled = false;   // a page whose first week was the huge one: no venue list yet (the 10 state picks are fixed)
    byId.inVenuePick.value = ''; var S_ = P._state; S_.venue = ''; S_.week = '2026-06-01'; byId.inRefresh.fire('click'); await settle();
    check('a huge week, the whole country: the words say pick one venue, and the pick list is filled from the 413', /Pick one venue/.test(byId.inStatus.textContent) && byId.inVenuePick.options.length === 14 && byId.inTiles.children.length === 0, [byId.inStatus.textContent, byId.inVenuePick.options.length]);
    byId.inVenuePick.value = B; byId.inVenuePick.fire('change'); await settle();
    check('then picking a quiet venue shows its week (2 player visits) and says the country total was too big', tileVal('players') === '2' && tileVal('nights') === '1' && /The country total is too big to count this week/.test(byId.inStatus.textContent), [byId.inStatus.textContent, tileKeys()]);
    DB.vp_sessions = tbl('vp_sessions').filter(function (x) { return String(x.id).indexOf('big') !== 0; });

    section('8. hq.html and the menu');
    var HQ = readFile('venueplay/app/hq.html'), MENU = readFile('venueplay/app/vp-hq-menu.js');
    var nav = HQ.slice(HQ.indexOf('<div class="navpills" id="hqNav">'), HQ.indexOf('<!-- ============ VENUES ============ -->'));
    check('the Insights tab is a button in #hqNav, not hidden', /<button data-pane="insights">Insights<\/button>/.test(nav));
    check('the pane is on the page, empty for the script to build', /<div id="paneInsights" class="hidden"><\/div>/.test(HQ));
    check('hq.html loads vp-insights-hq.js before the menu script', HQ.indexOf('<script src="vp-insights-hq.js"></script>') > 0 && HQ.indexOf('<script src="vp-insights-hq.js"></script>') < HQ.indexOf('<script src="vp-hq-menu.js"></script>'));
    check('goPane knows the pane and opens it', /var PANES=\[[^\]]*"insights"/.test(HQ) && /if\(pane==="insights" && window\.VPInsightsHQ\) window\.VPInsightsHQ\.open\(\);/.test(HQ));
    check('it is started with hq.html\'s own signed-in workerPost', /window\.VPInsightsHQ\.init\(\{ post:workerPost \}\)/.test(HQ));
    check('the menu puts Insights in Reporting, after Monthly reports', /id: "reporting",\s+label: "Reporting",\s+panes: \["billing", "usage", "reports", "insights", "audit"\]/.test(MENU));
    check('the page script asks nothing but /admin/insights, and holds no Supabase client of its own', (PAGE_SRC.match(/H\.post\("([^"]+)"/g) || []).join() === 'H.post("/admin/insights"' && PAGE_SRC.indexOf('supabase') < 0 && PAGE_SRC.indexOf('.from(') < 0);

    section('9. row 949 (HQ numbers audit, MUST 3): a night needs a real player; empty and solo nights are counted on their own');
    var E = '00000000-0000-4000-8000-0000000000e5', HB = '00000000-0000-4000-8000-0000000000f6';
    tbl('vp_venues').push({ id: E, name: 'Empty Arms', slug: 'empty-arms', timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-08-01T00:00:00Z', closed_at: null },
                          { id: HB, name: 'The Mini Bar', slug: 'the-mini-bar', timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-08-01T00:00:00Z', closed_at: null });
    tbl('vp_admin_audit').push({ id: 'h1', action: 'venue_marked_house', target: 'venue:' + HB, created_at: '2026-10-01T00:00:00Z' });
    // The week of Monday 19 October 2026, Brisbane.
    sess('e1', E, '2026-10-20T09:00:00Z'); game('ge1', 'e1', 'trivia');                                          // Tue: a solo test, nobody joined
    sess('e2', E, '2026-10-21T09:00:00Z'); game('ge2', 'e2', 'musical_bingo'); players('e2', 1, true);         // Wed: only a test seat
    sess('e3', E, '2026-10-22T09:00:00Z'); game('ge3', 'e3', 'bingo90');                                         // Thu: only a kicked player
    tbl('vp_players').push({ id: 'pk1', session_id: 'e3', is_test: false, kicked: true, display_name: 'Kicked', device_id: 'devk' });
    sess('e4', E, '2026-10-23T09:00:00Z'); game('ge4', 'e4', 'trivia'); players('e4', 2);                       // Fri: 2 real players
    sess('e5', E, '2026-10-23T10:00:00Z'); game('ge5', 'e5', 'raffle');                                          // Fri again, same night: no one on its own, but the night had players
    sess('h1', HB, '2026-10-24T09:00:00Z'); game('gh1', 'h1', 'trivia'); players('h1', 5);                     // a house venue's real night
    sess('b20', B, '2026-10-25T12:00:00Z'); game('gb20', 'b20', 'trivia'); players('b20', 1);                  // one real player is a night (Perth)
    ASKS = [];
    var w9 = await route({ week: '2026-10-19' }), t9 = w9.body.total || {};
    check('the country: 2 venues with players and 2 nights with players (Empty Arms on Friday, Bad Pub on Sunday); the house venue left out', t9.venues_active === 2 && t9.nights === 2, t9);
    check('3 empty nights (a solo test, a test seat only, a kicked player only), their 3 games apart from Games played', t9.empty_nights === 3 && t9.empty_games === 3 && t9.games === 3, t9);
    check('Games played 3 by type: trivia 2, raffle 1 (the raffle shared a night that had players)', JSON.stringify(t9.by_game) === JSON.stringify([{ game: 'trivia', count: 2 }, { game: 'raffle', count: 1 }]), t9.by_game);
    check('3 player visits: the kicked player, the test seat and the house venue\'s 5 left out', t9.players === 3, t9.players);
    var heads = ASKS.filter(function (a) { return /^HEAD vp_players/.test(a); });
    check('one database count per night (5 nights with a game: Tue, Wed, Thu and Fri at Empty Arms, Sun at Bad Pub), each asks for real players only, never a row', heads.length === 5 && heads.every(function (a) { return /is_test=not\.is\.true&kicked=not\.is\.true&select=id&limit=1$/.test(a); }), heads);
    check('a night with two sessions is counted once, in one IN list', heads.some(function (a) { return decodeURIComponent(a).indexOf('session_id=in.(e4,e5)') > 0; }), heads);
    var hv = (w9.body.venues || []).filter(function (v) { return v.id === HB; })[0];
    check('the house venue stays in the pick list, said to be a house venue', hv && hv.house === true && hv.name === 'The Mini Bar', hv);
    var wh = await route({ week: '2026-10-19', venue_id: HB });
    check('picked, the house venue shows its own night (5 players) and says it is a house venue, not a test', wh.status === 200 && wh.body.venue.house === true && wh.body.venue.test === false && wh.body.venue.weeks[7].players === 5 && wh.body.venue.weeks[7].nights === 1, wh.body.venue);
    var we = await route({ week: '2026-10-19', venue_id: E });
    var e7 = we.body.venue.weeks[7];
    check('Empty Arms\' own week: 1 night with players, 3 empty nights, 2 games (trivia and the raffle), 2 players', e7.nights === 1 && e7.empty_nights === 3 && e7.games === 2 && e7.players === 2, e7);
    check('its week line says the empty nights', P.weekLine(e7, 2).words === '1 night · 2 games · 2 players · 3 empty nights', P.weekLine(e7, 2).words);
    check('the Empty or test-only nights tile shows the count', P.tiles(t9, true).filter(function (x) { return x.key === 'empty'; })[0].value === '3' && P.tiles(t9, true).filter(function (x) { return x.key === 'empty'; })[0].label === 'Empty or test-only nights');
    check('the tiles say Venues with players and Nights with players', P.tiles(t9, true)[0].label === 'Venues with players' && P.tiles(t9, true)[1].label === 'Nights with players');
    var pure = vpiTally({ from: '2026-11-16', to: '2026-11-22', venues: VZ, tests: new Set(), sessions: [{ id: 'a', venue_id: 'v1', opened_at: '2026-11-16T09:00:00Z' }, { id: 'b', venue_id: 'v1', opened_at: '2026-11-17T09:00:00Z' }],
      games: [{ session_id: 'a', format: 'trivia' }, { session_id: 'b', format: 'trivia' }], feedback: [], withPlayers: new Set(['v1|2026-11-17']) });
    check('vpiTally with withPlayers: only the night with a player is a night and a venue; the other is an empty night', pure.nights === 1 && pure.venues_active === 1 && pure.games === 1 && pure.empty_nights === 1 && pure.empty_games === 1, pure);
    // bounded: over 300 nights in a week is too big, refused before any player is counted
    for (var vi = 0; vi < 44; vi++) { var vid9 = '00000000-0000-4000-8000-0000000009' + ('00' + vi).slice(-2); tbl('vp_venues').push({ id: vid9, name: 'Busy ' + vi, slug: 'busy-' + vi, timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-01-01T00:00:00Z', closed_at: null });
      for (var di = 0; di < 7; di++) { var sid9 = 'n' + vi + '-' + di; sess(sid9, vid9, '2026-07-' + ('0' + (6 + di)).slice(-2) + 'T09:00:00Z'); game('g' + sid9, sid9, 'trivia'); } }   // 44 venues x 7 nights = 308
    ASKS = [];
    var big = await route({ week: '2026-07-06' });
    check('a week with over 300 nights is refused in words ("Pick one venue"), before any player count', big.status === 413 && /Pick one venue/.test(big.body.error) && !ASKS.some(function (a) { return /vp_players/.test(a); }), [big.status, big.body.error, ASKS.filter(function (a) { return /vp_players/.test(a); }).length]);

    section('10. row 457 step 2: the State level, Top 5 and Quietest 5 (the week of Monday 7 September 2026)');
    var RV = {}, rvN = 0;
    function rvenue(key, name, state, created, slug) { rvN++; var id = '00000000-0000-4000-8000-0000000007' + ('00' + rvN).slice(-2); RV[key] = id;
      tbl('vp_venues').push({ id: id, name: name, slug: slug || name.toLowerCase().replace(/[^a-z]+/g, '-'), timezone: 'Australia/Brisbane', au_state: state, created_at: created || '2026-01-01T00:00:00Z', closed_at: null }); return id; }
    var rsN = 0;
    function rnight(key, day, n, fmt) { rsN++; var sid = 'r' + rsN; sess(sid, RV[key], '2026-09-' + day + 'T09:00:00Z'); if (fmt !== null) game('g' + sid, sid, fmt || 'trivia'); players(sid, n); }
    rvenue('alpha', 'Alpha Hotel', 'QLD'); rvenue('bravo', 'Bravo Tavern', 'QLD'); rvenue('charlie', 'Charlie Inn', 'QLD'); rvenue('delta', 'Delta Arms', 'QLD');
    rvenue('echo', 'Echo Bar', 'QLD'); rvenue('fox', '<b>Foxtrot</b> Club', 'QLD'); rvenue('golf', 'Golf Pub', 'QLD'); rvenue('fresh', 'Hotel New', 'QLD', '2026-09-08T00:00:00Z');
    rvenue('idle', 'Idle Pub', 'QLD'); rvenue('nowhere', 'Nowhere Pub', null); rvenue('kiwi', 'Kiwi Bar', 'nz'); rvenue('perth', 'Perth Pub', 'WA');
    rvenue('test', 'Test Zulu', 'QLD', null, 'test-zulu'); rvenue('house', 'The House Bar', 'QLD');
    tbl('vp_admin_audit').push({ id: 'h457', action: 'venue_marked_house', target: 'venue:' + RV.house, created_at: '2026-08-01T00:00:00Z' });
    rnight('alpha', '08', 5); rnight('bravo', '09', 5, 'musical_bingo'); rnight('charlie', '08', 2); rnight('charlie', '10', 3, 'bingo90'); rnight('delta', '11', 9);
    rnight('echo', '09', 1); rnight('fox', '10', 2, 'raffle'); rnight('golf', '11', 1); rnight('fresh', '12', 1); rnight('nowhere', '09', 3); rnight('kiwi', '10', 2);
    rnight('perth', '10', 4, null);   // a lobby with no game: Perth Pub did not run a night
    rnight('test', '09', 50); rnight('house', '10', 40);
    fb('fr1', RV.alpha, 3, '2026-09-08T10:00:00Z'); fb('fr2', RV.kiwi, 2, '2026-09-10T10:00:00Z'); fb('fr3', RV.nowhere, 1, '2026-09-09T10:00:00Z');
    var rs = await route({ week: '2026-09-07' }), T = rs.body.total || {}, ST = rs.body.states || [];
    var stOf = function (c) { return ST.filter(function (x) { return x.state === c; })[0] || {}; };
    check('a row for every state in order, then State not set (a real venue has none)', ST.map(function (x) { return x.label; }).join() === 'QLD,NSW,VIC,WA,SA,TAS,NT,ACT,NZ,State not set', ST.map(function (x) { return x.label; }));
    var sumK = function (k) { return ST.reduce(function (a, x) { return a + (x[k] || 0); }, 0); };
    check('the states add up to the country: venues, nights, games, players, empty nights, sign-ups, closures',
      ['venues_active', 'nights', 'games', 'players', 'empty_nights', 'signups', 'cancelled'].every(function (k) { return sumK(k) === T[k]; }) && T.players === 34 && T.nights === 11,
      ['venues_active', 'nights', 'games', 'players', 'empty_nights', 'signups', 'cancelled'].map(function (k) { return k + ' ' + sumK(k) + '/' + T[k]; }));
    var fbSum = { loved: 0, good: 0, not_for_me: 0 }, bgSum = {};
    ST.forEach(function (x) { Object.keys(fbSum).forEach(function (k) { fbSum[k] += x.feedback[k]; }); x.by_game.forEach(function (g) { bgSum[g.game] = (bgSum[g.game] || 0) + g.count; }); });
    check('and the ratings and games by type add up too', JSON.stringify(fbSum) === JSON.stringify(T.feedback) && T.by_game.every(function (g) { return bgSum[g.game] === g.count; }) && Object.keys(bgSum).length === T.by_game.length, [fbSum, T.feedback, bgSum]);
    var Q = stOf('QLD');
    check('QLD: 8 venues with players, 9 nights, 29 player visits, 1 sign-up (Hotel New); 55 real QLD venues on the books (these 9, The Corner Pub, Empty Arms and the 44 busy ones; Test Alpha, Test Zulu, The Mini Bar and The House Bar not counted)', Q.venues_active === 8 && Q.nights === 9 && Q.players === 29 && Q.signups === 1 && Q.venues === 55, Q);
    var qSum = 0, qNights = 0;
    for (var qk of ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'fox', 'golf', 'fresh', 'idle']) { var one = await route({ week: '2026-09-07', venue_id: RV[qk] }); qSum += one.body.venue.weeks[7].players; qNights += one.body.venue.weeks[7].nights; }
    check('the QLD total is the sum of its venues, each read on its own', qSum === Q.players && qNights === Q.nights, [qSum, Q.players, qNights, Q.nights]);
    var nm = function (rows) { return (rows || []).map(function (r) { return r.name; }).join('|'); };
    check('QLD Top 5: most players, then most nights, then name (Charlie 5 over 2 nights beats Alpha and Bravo 5 over 1; Alpha before Bravo)', nm(Q.top) === 'Delta Arms|Charlie Inn|Alpha Hotel|Bravo Tavern|<b>Foxtrot</b> Club', nm(Q.top));
    check('QLD Quietest 5: the rest, fewest players, ties by name (Echo before Golf); Hotel New signed up this week and is left out; Idle Pub ran no night', nm(Q.quiet) === 'Echo Bar|Golf Pub', nm(Q.quiet));
    check('the country Top 5 and Quietest 5 take in every state', nm(T.top) === 'Delta Arms|Charlie Inn|Alpha Hotel|Bravo Tavern|Nowhere Pub' && nm(T.quiet) === 'Echo Bar|Golf Pub|<b>Foxtrot</b> Club|Kiwi Bar', [nm(T.top), nm(T.quiet)]);
    check('each listed venue carries only id, name, state, players, nights and games', T.top.concat(T.quiet).every(function (r) { return Object.keys(r).sort().join() === 'games,id,name,nights,players,state'; }) && T.top[1].players === 5 && T.top[1].nights === 2 && T.top[1].games === 2 && T.top[1].state === 'QLD', T.top[1]);
    var allLists = JSON.stringify([T.top, T.quiet, ST.map(function (x) { return [x.top, x.quiet]; })]);
    check('the test venue and the house venue are in no list and no state count', allLists.indexOf('Test Zulu') < 0 && allLists.indexOf('House Bar') < 0 && T.players === 34 && Q.players === 29, allLists.slice(0, 200));
    check('a venue with no state is under State not set; a lowercase "nz" is NZ', stOf('').players === 3 && nm(stOf('').top) === 'Nowhere Pub' && stOf('').top[0].state === '' && nm(stOf('NZ').top) === 'Kiwi Bar' && stOf('NZ').players === 2, [stOf(''), stOf('NZ')]);
    check('a state whose venues ran no game (Perth Pub a lobby only): no nights, nobody listed, 2 venues on its books (with Bad Pub)', stOf('WA').nights === 0 && stOf('WA').ran === 0 && stOf('WA').top.length === 0 && stOf('WA').quiet.length === 0 && stOf('WA').venues === 2, stOf('WA'));
    check('a state with no venue at all: zeros and empty lists', stOf('TAS').venues === 0 && stOf('TAS').nights === 0 && stOf('TAS').players === 0 && stOf('TAS').top.length === 0, stOf('TAS'));
    check('no person in the states or the lists either', !/Zelda|Quokka|@|0412345|4221|dev\d|"p\d+"/.test(JSON.stringify(rs.body)), JSON.stringify(rs.body).slice(0, 200));
    var vr0 = vpiRank({ from: '2026-09-07', tests: new Set() }, [], { per_venue: {} }, {});
    var vr1 = vpiRank({ from: '2026-09-07', tests: new Set() }, [{ id: 'x', name: 'Solo', au_state: 'SA', created_at: '2026-01-01T00:00:00Z' }], { per_venue: { x: { games: 2, nights: { '2026-09-08': true } } } }, { 'x|2026-09-08': 7 });
    check('vpiRank: nothing in, nothing out; one venue is in Top 5 and not again in Quietest 5', vr0.top.length === 0 && vr0.quiet.length === 0 && vr0.ran === 0 && vr1.top.length === 1 && vr1.top[0].players === 7 && vr1.top[0].state === 'SA' && vr1.quiet.length === 0 && vr1.ran === 1, [vr0, vr1]);
    var vr2 = vpiRank({ from: '2026-09-07', tests: new Set() }, [{ id: 'b', name: 'Same' }, { id: 'a', name: 'Same' }], { per_venue: { a: { games: 1, nights: { d: true } }, b: { games: 1, nights: { d: true } } } }, { 'a|d': 1, 'b|d': 1 });
    check('vpiRank: two venues with the same numbers and the same name are ordered by id, every time', vr2.top.map(function (r) { return r.id; }).join() === 'a,b', vr2.top);
    check('a week too big for the country sends no states (the 413 has none)', r6.body.states === undefined || r6.body.states === null);
    var nTally = 0, realTally = vpiTally; vpiTally = function (o) { nTally++; return realTally(o); };
    try { await route({ week: '2026-09-07' }); } finally { vpiTally = realTally; }
    check('the country tally is done once and handed to the states (review 457 S4): 2 for the country, 1 per state row', nTally === 2 + ST.length, [nTally, ST.length]);

    section('11. row 457 step 2 on the page: the State pick, Top 5 and Quietest 5');
    check('pickOf: the country, a state, State not set, a venue id, and a made-up state is not a state', JSON.stringify([P.pickOf(''), P.pickOf('state:QLD'), P.pickOf('state:'), P.pickOf(A), P.pickOf('state:XX')]) === JSON.stringify([{ state: null, venue: '' }, { state: 'QLD', venue: '' }, { state: '', venue: '' }, { state: null, venue: A }, { state: null, venue: '' }]));
    check('rankLines: number, name, state for the country, and the counts in words', JSON.stringify(P.rankLines([{ name: 'Delta Arms', state: 'QLD', players: 9, nights: 1, games: 1 }], true)) === JSON.stringify(['1. Delta Arms (QLD): 9 player visits · 1 night · 1 game']) && P.rankLines([{ name: 'X', state: 'QLD', players: 1, nights: 2, games: 2 }], false)[0] === '1. X: 1 player visit · 2 nights · 2 games');
    byId.inVenuePick.value = ''; byId.inVenuePick.fire('change'); await settle();
    P._state.week = '2026-09-07'; byId.inRefresh.fire('click'); await settle();
    var pickTxt = Array.from(byId.inVenuePick.options).map(function (o) { return o.textContent; });
    check('State not set joins the pick once a real venue has no state: once, after NZ, before the venues, and never "State: State not set"', pickTxt.filter(function (x) { return x === 'State not set'; }).length === 1 && pickTxt[pickTxt.indexOf('State: NZ') + 1] === 'State not set' && pickTxt.join('|').indexOf('State: State not set') < 0 && byId.inVenuePick.options[pickTxt.indexOf('State not set')].value === 'state:', pickTxt.slice(0, 13));
    var rankBox = function (k) { return (byId.inRank ? byId.inRank.children : []).filter(function (c) { return c.getAttribute('data-inrank') === k; })[0]; };
    var rankText = function (k) { var b = rankBox(k); return b ? b.children.slice(1).map(function (c) { return c.textContent; }) : null; };
    check('the country shows Top 5 venues this week and Quietest 5, each venue with its state', rankBox('top') && rankBox('top').children[0].textContent === 'Top 5 venues this week' && rankText('top')[0] === '1. Delta Arms (QLD): 9 player visits · 1 night · 1 game' && rankText('top')[4] === '5. Nowhere Pub: 3 player visits · 1 night · 1 game' && rankText('quiet').length === 4 && rankBox('quiet').children[0].textContent === 'Quietest 5', [rankText('top'), rankText('quiet')]);
    var nAsked = ASKED.length;
    byId.inVenuePick.value = 'state:QLD'; byId.inVenuePick.fire('change'); await settle();
    check('picking QLD paints from the answer already here (no new ask), with 9 tiles of QLD numbers', ASKED.length === nAsked && tileKeys() === 'venues,nights,empty,games,players,bygame,signups,cancelled,feedback' && tileVal('players') === '29' && tileVal('nights') === '9' && tileVal('venues') === '8', [ASKED.length - nAsked, tileKeys(), tileVal('players')]);
    check('the QLD status line and its lists (no state after each name)', byId.inStatus.textContent === 'QLD, 7 Sep 2026 to 13 Sep 2026' && rankText('top')[1] === '2. Charlie Inn: 5 player visits · 2 nights · 2 games' && rankText('quiet').join('|') === '1. Echo Bar: 1 player visit · 1 night · 1 game|2. Golf Pub: 1 player visit · 1 night · 1 game', [byId.inStatus.textContent, rankText('top'), rankText('quiet')]);
    check('a venue name that is markup stays text in the lists', rankText('top')[4] === '5. <b>Foxtrot</b> Club: 2 player visits · 1 night · 1 game' && INNER.filter(function (w) { return w[0] !== 'paneInsights'; }).length === 0, rankText('top'));
    byId.inVenuePick.value = 'state:WA'; byId.inVenuePick.fire('change'); await settle();
    var rankRows = function (k) { var b = rankBox(k); return b ? b.children.filter(function (c) { return c.className === 'inrankline'; }).length : -1; };
    check('a state with no nights says so in words, in both lists', rankRows('top') === 0 && rankRows('quiet') === 0 && rankBox('top').textContent.indexOf('No venue in WA ran a night with players this week.') >= 0 && rankBox('quiet').textContent.indexOf('No venue in WA ran a night with players this week.') >= 0 && tileVal('nights') === '0', [rankBox('top').textContent, rankBox('quiet').textContent]);
    byId.inVenuePick.value = 'state:'; byId.inVenuePick.fire('change'); await settle();
    check('State not set: its own words in the status line and its one venue', byId.inStatus.textContent.indexOf('Venues with no state set, ') === 0 && rankText('top')[0] === '1. Nowhere Pub: 3 player visits · 1 night · 1 game' && rankBox('quiet').textContent.indexOf('every venue that ran a night is in Top 5') >= 0, [byId.inStatus.textContent, rankBox('quiet').textContent]);
    byId.inVenuePick.value = 'state:NSW'; byId.inVenuePick.fire('change'); P._state.week = '2026-11-16'; byId.inRefresh.fire('click'); await settle();
    check('a state stays picked when the week changes, and its numbers are that week\'s (NSW 16 Nov: Gone Hotel closed, no nights)', byId.inStatus.textContent.indexOf('NSW, 16 Nov 2026') === 0 && tileVal('cancelled') === '1' && tileVal('nights') === '0', [byId.inStatus.textContent, tileVal('cancelled')]);
    FAIL['vp_players:HEAD'] = 1; byId.inRefresh.fire('click'); await settle();
    check('a failed read on a state: the words, and no tiles or lists left showing old numbers', byId.inStatus.textContent === 'Could not read the numbers just now. Please try again.' && byId.inTiles.children.length === 0 && byId.inRank.children.length === 0, [byId.inStatus.textContent, byId.inRank.children.length]);
    byId.inVenuePick.value = RV.alpha; byId.inVenuePick.fire('change'); await settle();
    check('a venue picked: no Top 5 lists, its own weeks instead', byId.inRank.children.length === 0 && weekRows().length === 8, byId.inRank.children.length);
    var css2 = (/<style>([\s\S]*?)<\/style>/.exec(pane.innerHTML) || [])[1] || '';
    check('the two lists stack on a phone and sit side by side on a laptop; a long name wraps', /#inRank\{display:grid;grid-template-columns:minmax\(0,1fr\)/.test(css2) && /min-width:760px\)\{#inRank\{grid-template-columns:repeat\(2/.test(css2) && /\.inrankline\{[^}]*overflow-wrap:anywhere/.test(css2));
    check('the rules note says how the lists are ordered and who is left out', pane.innerHTML.indexOf('Top 5 and Quietest 5 list only venues that ran a night with players this week, by player visits, then nights, then name; Quietest 5 leaves out a venue that signed up this week.') > 0);

    section('12. review 457 fixes: an older Worker (no states, no lists), visits not people, State not set only when real, same names told apart');
    var oldPost = function (path, body) { ASKED.push([path, body]); LAST = vpaHandleInsights(REQA(body, 'hq'), ENV, J).then(function (x) { var b = JSON.parse(JSON.stringify(x.body)); delete b.states; if (b.total) { delete b.total.top; delete b.total.quiet; delete b.total.ran; } return b; }); return LAST; };
    var newPost = H_POST;
    P.init({ post: oldPost });
    byId.inVenuePick.value = ''; byId.inVenuePick.fire('change'); await settle();
    P._state.week = '2026-09-07'; byId.inRefresh.fire('click'); await settle();
    check('an older Worker (no states, no lists): the country tiles are still right and no list says "No venue in the country ran a night"', tileVal('nights') === '11' && tileVal('players') === '34' && byId.inRank.children.length === 0 && pane.textContent.indexOf('ran a night with players this week') < 0, [tileVal('nights'), tileVal('players'), byId.inRank.textContent]);
    byId.inVenuePick.value = 'state:QLD'; byId.inVenuePick.fire('change'); await settle();
    check('an older Worker, a state picked: "State numbers are being updated. Reload in a few minutes.", never "No numbers for this state"', byId.inStatus.textContent === 'QLD, 7 Sep 2026 to 13 Sep 2026. State numbers are being updated. Reload in a few minutes.' && byId.inTiles.children.length === 0 && byId.inRank.children.length === 0, byId.inStatus.textContent);
    P.init({ post: newPost });
    byId.inVenuePick.value = ''; byId.inVenuePick.fire('change'); byId.inRefresh.fire('click'); await settle();
    check('the new Worker again: the lists are back', byId.inRank.children.length === 2 && tileVal('nights') === '11', byId.inRank.children.length);
    var same2 = P.sameNames([[{ id: '00000000-0000-4000-8000-000000003f2a', name: 'Royal Hotel' }], [{ id: '00000000-0000-4000-8000-0000000071bc', name: 'Royal Hotel' }, { id: 'x1', name: 'Solo Inn' }]]);
    check('two venues with the same name are told apart by the end of their id; a name on its own is left as it is', JSON.stringify(P.rankLines([{ id: '00000000-0000-4000-8000-000000003f2a', name: 'Royal Hotel', state: 'QLD', players: 4, nights: 1, games: 1 }, { id: 'x1', name: 'Solo Inn', state: 'NSW', players: 1, nights: 1, games: 1 }], true, same2)) === JSON.stringify(['1. Royal Hotel (#3f2a) (QLD): 4 player visits · 1 night · 1 game', '2. Solo Inn (NSW): 1 player visit · 1 night · 1 game']) && !same2['Solo Inn'], P.rankLines([{ id: '00000000-0000-4000-8000-000000003f2a', name: 'Royal Hotel', state: 'QLD', players: 4, nights: 1, games: 1 }], true, same2));
    check('one venue in both lists is not a "same name" (one id)', JSON.stringify(P.sameNames([[{ id: 'a', name: 'X' }], [{ id: 'a', name: 'X' }]])) === '{}');
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
drainMicrotasks();
