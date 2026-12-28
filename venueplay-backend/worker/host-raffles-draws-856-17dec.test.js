/* THE HOST RUNS THE PUB'S RAFFLES AND MEMBERS DRAWS TOO (Dean, 17 Dec 2026: "Hosts should also have raffle and members
   draw and jag access. We don't want everyone changing devices during one night." Jobs row 856;
   builds/host-raffles-draws-jag-856-17dec.md).

   Drives the REAL shipped game Worker on the rig (tools/rig-game-worker.js) with VPH_HOST_PLAN '1' at a pub with no
   venueplay account of its own, through the REAL routes: Open lobby (handleCreateSession) and /host/game for a raffle,
   the members draw's gate (membersRulesGate), and the purchase raffle (praffleGate, /host/praffle/state, draw, draw-week,
   entrants, redraw, save):
     1. the host's own login on a running plan at its own pub: raffle, members draw and purchase raffle draws go ahead; the
        purchase raffle draw answers no contact details, its state no contact details; entrants, set up and redraw refused
     2. a team host the owner gave the pub: the same; a team host NOT given it (a stale staff row): refused
     3. another host's login (a stale staff row at this pub): refused, never a purchase raffle draw
     4. paused, setting up, ended or HQ billing off: refused with the paused words, entries too; a host whose link here
        ended (the pub taken off the plan): refused
     5. the tick: raffle and members draw wait for the pub's tick (the purchase raffle does not, as for the pub)
     6. the pub's own login is unchanged: never asked, nothing extra read, still draws with contact details
     7. never asked: the switch off (nothing read, as before 17 Dec), HQ View as, a venue with its own account, a host-role
        login that is no host plan's; fails open on a failed read (and then no purchase raffle draw for the host)
     8. jag the joker stays off: no jag route answers anything but "not found" for the host, with its switch off or on, and
        no console shows a jag tile
     9. the pages: the purchase raffle page gives a host the Draw tab only, hides a winner's contact and the redraw; the
        host page says the host may run them; the words are plain (lowercase venueplay, no dashes)

    10. (review 856) a login that is its own host AND on this pub's host's team is judged per pub; a paused host gets no
        bingo start, no draw record and no purchase raffle lookup; a members draw already running when HQ pauses finishes
   Run from the repo root:  jsc venueplay-backend/worker/host-raffles-draws-856-17dec.test.js */
load('tools/rig-game-worker.js');

var HOSTLOGIN = '55555555-5555-4555-8555-555555555555', HOSTID = '66666666-6666-4666-8666-666666666666';
var OTHERLOGIN = '55555555-5555-4555-8555-555555555556', OTHERID = '66666666-6666-4666-8666-666666666667';
var PUBLOGIN = '77777777-7777-4777-8777-777777777777', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
var MATE = '88888888-8888-4888-8888-888888888888', MATE2 = '88888888-8888-4888-8888-888888888889', LONE = '88888888-8888-4888-8888-888888888890';
var V2 = '22222222-2222-4222-8222-222222222299';
var S_LOBBY = '33333333-3333-4333-8333-333333333311', MDRAW = '99999999-9999-4999-8999-999999999901';
var PR = '12121212-1212-4212-8212-121212121201';
function wordsOf(name) { var m = new RegExp('const ' + name + " = ('(?:[^'\\\\]|\\\\.)*');").exec(SRC); if (!m) return '(no ' + name + ' in the Worker)'; return (0, eval)(m[1]); }
var NOTHERE = wordsOf('HOST_PUB_NOT_HERE_MSG'), PAUSED = wordsOf('HOST_PUB_PAUSED_MSG'), TICK = wordsOf('HOST_PUB_TICK_MSG');
var STAFF = {};
STAFF[HOSTLOGIN] = { id: 'host-1', role: 'host' };
STAFF[OTHERLOGIN] = { id: 'other-1', role: 'host' };
STAFF[PUBLOGIN] = { id: 'pub-1', role: 'manager', permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: false } };
STAFF[MATE] = { id: 'mate-1', role: 'host' };
STAFF[MATE2] = { id: 'mate-2', role: 'host' };
STAFF[LONE] = { id: 'lone-1', role: 'host' };
var WHO = HOSTLOGIN, ERRS = [];
verifyHostJwt = async function () { return WHO; };
requireStaff = async function (env, uid, venueId) {
  if (uid === ADMIN) return { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
  var s = STAFF[uid]; if (!s) throw httpError(403, 'Not authorised: you are not staff at this venue');
  return Object.assign({ venue_id: venueId, auth_user_id: uid }, s);
};
venueInFreeMonth = async function () { return false; };
checkWeeklyFormatLimit = async function () { return null; };
stampWeeklyFormat = async function () {};
chargeNightOverage = async function () {};
abuseIpHash = async function () { return null; };
console = { log: function () {}, warn: function () {}, error: function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); } };
var DOWN = null, rigFetch = fetch;
fetch = async function (url, opts) {
  if (DOWN && DOWN.test(String(url))) return resp(503, { message: 'down' });
  return rigFetch(url, opts);
};
var PAST = '2026-09-18T09:00:00.000Z', LONGAGO = '2026-09-01T00:00:00.000Z';
function reset() {
  DB = {
    vp_venues: [{ id: VENUE, name: 'Shell Tavern', slug: 'shell', status: 'active', au_state: 'NSW', postcode: '2000', timezone: 'Australia/Sydney', founding_id: null, group_id: null,
      terms_required: false, compliance_accepted_at: '2026-09-10T01:00:00Z', compliance_accepted_by: 'Pat Pub', purchase_raffle_on: true, created_at: '2026-01-01T00:00:00Z' }],
    vp_venue_staff: [{ id: 'host-1', venue_id: VENUE, auth_user_id: HOSTLOGIN, role: 'host' }, { id: 'other-1', venue_id: VENUE, auth_user_id: OTHERLOGIN, role: 'host' },
      { id: 'pub-1', venue_id: VENUE, auth_user_id: PUBLOGIN, role: 'manager', display_name: 'Pat' }, { id: 'mate-1', venue_id: VENUE, auth_user_id: MATE, role: 'host' },
      { id: 'mate-2', venue_id: VENUE, auth_user_id: MATE2, role: 'host' }, { id: 'lone-1', venue_id: VENUE, auth_user_id: LONE, role: 'host' }],
    vp_sessions: [{ id: S_LOBBY, venue_id: VENUE, join_code: 'ACDEFG', status: 'lobby', created_by: 'pub-1', lobby_format: 'raffle', plan_cap_at_start: 0, paper: null,
      console_holders: null, opened_at: new Date(NOWMS).toISOString(), created_at: new Date(NOWMS).toISOString() }],
    vp_games: [], vp_players: [], vp_venue_settings: [], vp_admin_audit: [], vp_host_events: [], vp_game_reports: [], vp_raffle_results: [],
    vp_member_draws: [{ id: MDRAW, venue_id: VENUE }],
    vp_gaming_declarations: [{ venue_id: VENUE, format: 'members', declared_at: new Date(NOWMS - 3600000).toISOString(), category_claimed: 'members draw' }],
    vp_host_venues: [{ id: 'l1', host_id: HOSTID, venue_id: VENUE, games: ['trivia'], status: 'active', started_at: LONGAGO, ended_at: null },
      { id: 'l2', host_id: OTHERID, venue_id: V2, games: ['trivia'], status: 'active', started_at: LONGAGO, ended_at: null }],
    vp_host_accounts: [{ id: HOSTID, auth_user_id: HOSTLOGIN, status: 'active', plan_on: true }, { id: OTHERID, auth_user_id: OTHERLOGIN, status: 'active', plan_on: true }],
    vp_host_team: [{ host_id: HOSTID, auth_user_id: MATE, venue_ids: [VENUE] }, { host_id: HOSTID, auth_user_id: MATE2, venue_ids: [V2] }],
    vp_purchase_raffles: [{ id: PR, venue_id: VENUE, name: 'Christmas hamper', promoter: 'Shell Tavern', description: '', prizes: [{ title: 'Hamper' }, { title: 'Meat tray' }],
      starts_at: LONGAGO, closes_at: PAST, draw_at: PAST, draw_place: 'Shell Tavern, NSW 2000', daily_cap: null, terms_text: 'terms', status: 'open', created_at: LONGAGO, updated_at: LONGAGO }],
    vp_purchase_raffle_entrants: [{ id: 'e1', raffle_id: PR, first_name: 'Mia', last_name: 'Wilson', phone: '+61491570111', email: 'mia@example.com', marketing_opt_in: false, created_at: LONGAGO },
      { id: 'e2', raffle_id: PR, first_name: 'Ben', last_name: 'Ng', phone: '+61491570222', email: 'ben@example.com', marketing_opt_in: true, created_at: LONGAGO }],
    vp_purchase_raffle_entries: [{ id: 'n1', raffle_id: PR, entrant_id: 'e1', created_at: LONGAGO, created_by: 'host:pub-1', created_by_name: 'Pat', voided_at: null },
      { id: 'n2', raffle_id: PR, entrant_id: 'e2', created_at: LONGAGO, created_by: 'host:pub-1', created_by_name: 'Pat', voided_at: null }],
    vp_purchase_raffle_draws: [], vp_purchase_raffle_audit: []
  };
  LOG = []; ERRS = []; DOWN = null; ENV.VPH_HOST_PLAN = '1'; WHO = HOSTLOGIN;
}
function host(p) { for (var k in p) DB.vp_host_accounts[0][k] = p[k]; }
function hostReads() { return LOG.filter(function (l) { return /^GET vp_host_/.test(l); }); }
/* This rule's own reads (the host's lock and venuePubGameHold read the link and the team their own way). */
function ruleReads() { return LOG.filter(function (l) { return /^GET vp_host_accounts\?auth_user_id=|^GET vp_host_team\?auth_user_id=[^&]+&select=host_id,venue_ids|^GET vp_venue_staff\?auth_user_id=/.test(l); }); }
async function call(fn, body, as) {
  if (as) WHO = as; BODY = body;
  try { return await fn({ url: 'https://game.example/x', headers: { get: function () { return ''; } } }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
}
async function gate(as) { WHO = as || WHO; try { return (await membersRulesGate(ENV, json, WHO, MDRAW)) || { status: 200, body: { gate: 'passed' } }; } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
/* The three starts this row is about (the raffle's Open lobby, the raffle's /host/game, the members draw) and the purchase
   raffle's draw, each one call as who. */
async function starts(who) {
  var out = {};
  out.lobby = await call(handleCreateSession, { venue_id: VENUE, format: 'raffle' }, who);
  out.raffle = await call(handleHostGame, { session_id: S_LOBBY, format: 'raffle', range_min: 1, range_max: 100, prize: 'Meat tray' }, who);
  out.members = await gate(who);
  DB.vp_purchase_raffle_draws = [];
  out.praffle = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: PR }, who);
  return out;
}
var NEW_CODES = /^(host_pub_not_on_plan|host_plan_not_running|host_pub_terms_first)$/;
function code(r) { return String((r && r.body && r.body.code) || ''); }
function startedAll(o) { return o.lobby.status === 200 && !!o.lobby.body.session_id && o.raffle.status === 200 && !!o.raffle.body.game_id && o.members.body.gate === 'passed' && o.praffle.status === 200 && o.praffle.body.ok === true; }
function refusedAll(o, words, c) {
  return ['lobby', 'raffle', 'members'].every(function (k) { return o[k].status === 403 && code(o[k]) === c && o[k].body.error === words; }) &&
    o.praffle.status === 403 && o.praffle.body.error === words;
}
/* With Dean's pick A (pub-games-option-a-15dec, in the stack) the pub hold answers pub_host_gone FIRST at the three starts
   once the link or the whole plan has ended, whoever asks; refused either way. The purchase raffle is this rule's alone. */
function refusedOrGone(o, words, c) {
  return ['lobby', 'raffle', 'members'].every(function (k) { return o[k].status === 403 && ((code(o[k]) === c && o[k].body.error === words) || code(o[k]) === 'pub_host_gone'); }) &&
    o.praffle.status === 403 && o.praffle.body.error === words;
}
function brief(o) { return JSON.stringify(Object.keys(o).map(function (k) { return k + ':' + o[k].status + ':' + (o[k].body && (o[k].body.code || o[k].body.error || o[k].body.gate || '')); })).slice(0, 500); }

function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
async function front(method, path, body, env) {
  BODY = body || {};
  var req = { method: method, url: 'https://game.test' + path, headers: { get: function (k) { return k === 'Authorization' ? 'Bearer tok' : ''; } } };
  var r = await __worker.fetch(req, env || ENV);
  return { status: r.status, body: JSON.parse(r._b || 'null') };
}

(async function () {
  section('1. the host\'s own login, plan running, its own pub: raffle, members draw and purchase raffle draws');
  reset();
  var o = await starts(HOSTLOGIN);
  check('Open lobby (raffle), /host/game (raffle), the members draw and the purchase raffle draw all go ahead', startedAll(o), brief(o));
  check('none of the new refusals on any of them', ['lobby', 'raffle', 'members', 'praffle'].every(function (k) { return !NEW_CODES.test(code(o[k])); }), brief(o));
  check('the purchase raffle draw answers the winner (name, last 3 digits) and NO contact details', !!o.praffle.body.draw && !!o.praffle.body.draw.winner_name && !!o.praffle.body.draw.phone_last3 && !('contact' in o.praffle.body.draw), o.praffle.body);
  check('the draw is on the record as drawn by the host', DB.vp_purchase_raffle_draws.length === 1 && DB.vp_purchase_raffle_draws[0].drawn_by === 'host:host-1', DB.vp_purchase_raffle_draws);
  var st = await call(handlePraffleState, { venue_id: VENUE }, HOSTLOGIN);
  check('state: can_draw true, can_manage false', st.status === 200 && st.body.can_draw === true && st.body.can_manage === false, st.body);
  check('state: the draw list is there for the host, with no contact details on any draw', Array.isArray(st.body.draws) && st.body.draws.length === 1 && st.body.draws.every(function (d) { return !('contact' in d); }), st.body.draws);
  check('state: no email anywhere in the answer, and the mobiles are masked', !/@example\.com/.test(JSON.stringify(st.body)) && !/491570111|491570222/.test(JSON.stringify(st.body)), JSON.stringify(st.body).slice(0, 300));
  var en = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: PR }, HOSTLOGIN);
  check('the entrants list (names and mobiles) stays the pub\'s: 403', en.status === 403, en);
  var rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: DB.vp_purchase_raffle_draws[0].id, reason: 'no answer' }, HOSTLOGIN);
  check('a redraw stays the pub\'s: 403, the draw still stands', rd.status === 403 && DB.vp_purchase_raffle_draws[0].outcome === 'drawn', rd);
  var sv = await call(handlePraffleSave, { venue_id: VENUE, name: 'Mine now' }, HOSTLOGIN);
  check('the set up (prizes, dates, terms) stays the pub\'s: 403', sv.status === 403 && DB.vp_purchase_raffles[0].name === 'Christmas hamper', sv);
  var dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: PR, week: '2026-09-01' }, HOSTLOGIN);
  check('draw-week lets the host through the gate (it answers about the raffle, not 403)', dw.status !== 403, dw);

  section('2. a team host: given this pub, the same; not given it, refused');
  reset();
  o = await starts(MATE);
  check('a team host the owner gave this pub: all four go ahead', startedAll(o), brief(o));
  check('and its purchase raffle draw has no contact details either', o.praffle.body.draw && !('contact' in o.praffle.body.draw), o.praffle.body);
  reset();
  o = await starts(MATE2);
  check('a team host NOT given this pub (a staff row left behind): all four refused, the not-on-your-plan words', refusedAll(o, NOTHERE, 'host_pub_not_on_plan'), brief(o));
  check('nothing written: no game, no session, no draw', DB.vp_games.length === 0 && DB.vp_sessions.length === 1 && DB.vp_purchase_raffle_draws.length === 0, LOG.filter(function (l) { return /^(POST|PATCH)/.test(l); }));

  section('3. another host\'s login (a staff row left behind at this pub)');
  reset();
  o = await starts(OTHERLOGIN);
  check('refused on all four with the not-on-your-plan words', refusedAll(o, NOTHERE, 'host_pub_not_on_plan'), brief(o));
  var st2 = await call(handlePraffleState, { venue_id: VENUE }, OTHERLOGIN);
  check('it cannot even read the purchase raffle here', st2.status === 403 && st2.body.error === NOTHERE, st2);
  reset(); DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = PAST;
  o = await starts(HOSTLOGIN);
  check('the host\'s OWN login once this pub is off its plan (link ended): refused, not-on-your-plan', refusedOrGone(o, NOTHERE, 'host_pub_not_on_plan'), brief(o));

  section('4. a plan that is not running: paused, setting up, ended, HQ billing off');
  var states = [['paused', { status: 'paused' }], ['setting up', { status: 'pending' }], ['ended', { status: 'ended' }], ['HQ billing off', { plan_on: false }], ['plan_on null', { plan_on: null }]];
  for (var i = 0; i < states.length; i++) {
    reset(); host(states[i][1]);
    o = await starts(HOSTLOGIN);
    check(states[i][0] + ': the host\'s own login refused on all four, the paused words', (states[i][0] === 'ended' ? refusedOrGone : refusedAll)(o, PAUSED, 'host_plan_not_running'), brief(o));
  }
  reset(); host({ status: 'paused' });
  o = await starts(MATE);
  check('paused: its team host refused too', refusedAll(o, PAUSED, 'host_plan_not_running'), brief(o));
  var add = await call(handlePraffleEnter, { venue_id: VENUE, raffle_id: PR, phone: '0491 570 333', first_name: 'Al', last_name: 'Bo' }, HOSTLOGIN);
  check('paused: not even an entry at the bar (a paused host gets nothing here)', add.status === 403 && add.body.error === PAUSED, add);
  check('paused: nothing written', DB.vp_games.length === 0 && DB.vp_purchase_raffle_draws.length === 0 && DB.vp_purchase_raffle_entries.length === 2, '');

  section('5. the tick: the pub\'s regulated games wait for the pub to tick the Terms, whoever presses Draw');
  reset(); DB.vp_venues[0].compliance_accepted_at = null;
  o = await starts(HOSTLOGIN);
  check('raffle (lobby and start) and members draw: refused with the tick words, code host_pub_terms_first',
    ['lobby', 'raffle', 'members'].every(function (k) { return o[k].status === 403 && code(o[k]) === 'host_pub_terms_first' && o[k].body.error === TICK; }), brief(o));
  check('the purchase raffle draw is not held by the tick (the pub\'s own login is not either)', o.praffle.status === 200 && o.praffle.body.ok === true, o.praffle);
  reset(); DB.vp_venues[0].compliance_accepted_at = null; host({ status: 'paused' });
  o = await starts(HOSTLOGIN);
  check('paused AND unticked: the paused words come first (the tick would not help)', o.raffle.status === 403 && code(o.raffle) === 'host_plan_not_running', brief(o));

  section('6. the pub\'s own login is unchanged');
  reset();
  o = await starts(PUBLOGIN);
  check('all four go ahead for the pub\'s login', startedAll(o), brief(o));
  check('it is never asked: none of this rule\'s reads (host account or team by its login) on any of the four', ruleReads().filter(function (l) { return !/vp_venue_staff/.test(l); }).length === 0, ruleReads());
  check('its purchase raffle draw still answers the winner\'s contact details (the pub contacts them)', o.praffle.body.draw && o.praffle.body.draw.contact && o.praffle.body.draw.contact.email === (o.praffle.body.draw.winner_name.indexOf('Mia') === 0 ? 'mia@example.com' : 'ben@example.com'), o.praffle.body);
  st = await call(handlePraffleState, { venue_id: VENUE }, PUBLOGIN);
  check('its state: can_manage and can_draw, draws with contact', st.body.can_manage === true && st.body.can_draw === true && st.body.draws.length === 1 && !!st.body.draws[0].contact, st.body);
  reset(); host({ status: 'paused' });
  o = await starts(PUBLOGIN);
  check('a paused host changes nothing new for the pub\'s login (none of this row\'s refusals)', ['lobby', 'raffle', 'members', 'praffle'].every(function (k) { return !NEW_CODES.test(code(o[k])); }), brief(o));

  section('7. never asked, and fails open');
  reset(); delete ENV.VPH_HOST_PLAN;
  o = await starts(OTHERLOGIN);
  check('switch off: another host\'s stale row starts the raffle and members draw as before 17 Dec', o.lobby.status === 200 && o.raffle.status === 200 && o.members.body.gate === 'passed', brief(o));
  check('switch off: no host plan table read at all', hostReads().length === 0, hostReads());
  check('switch off: and no purchase raffle draw for a host-role login (as before)', o.praffle.status === 403 && /Only the owner or a manager/.test(o.praffle.body.error), o.praffle);
  reset();
  o = await starts(ADMIN);
  check('HQ View as: all four, and never a host account or team read (at most the members gate asks whose staff row it is: none)', startedAll(o) && ruleReads().filter(function (l) { return !/vp_venue_staff/.test(l); }).length === 0, brief(o) + ' ' + ruleReads());
  reset(); DB.vp_venues[0].founding_id = 'f-own';
  o = await starts(OTHERLOGIN);
  check('a venue with its own account: never this rule (its owner\'s people), no host plan table read', o.lobby.status === 200 && o.raffle.status === 200 && o.members.body.gate === 'passed' && ruleReads().length === 0, brief(o) + ' ' + ruleReads());
  reset();
  o = await starts(LONE);
  check('a host-role login that is no host plan\'s: raffle and members draw as before, no purchase raffle draw (as before)',
    o.lobby.status === 200 && o.raffle.status === 200 && o.members.body.gate === 'passed' && o.praffle.status === 403 && !NEW_CODES.test(code(o.praffle)), brief(o));
  reset(); DOWN = /vp_host_accounts/;
  o = await starts(OTHERLOGIN);
  check('a failed read: fails open for the raffle and members draw (as every host plan hold), and the log says why with no id',
    o.lobby.status === 200 && o.raffle.status === 200 && o.members.body.gate === 'passed' && ERRS.some(function (e) { return /host pub games read failed \([\w-]+\); the game starts as before/.test(e) && !/[0-9a-f]{8}-/.test(e); }), brief(o) + ' ' + ERRS.join(' | '));
  check('a failed read never gives a host the purchase raffle draw', o.praffle.status === 403 && DB.vp_purchase_raffle_draws.length === 0, o.praffle);
  reset();
  var r0 = await call(handleHostGame, { session_id: S_LOBBY, format: 'raffle', range_min: 1, range_max: 100, prize: 'Meat tray' }, HOSTLOGIN);
  DB.vp_host_accounts[0].status = 'paused'; LOG = [];
  var running = DB.vp_games.filter(function (g) { return g.status === 'running'; }).length;
  check('a running game is never cut: the raffle the host started stays running after a pause', r0.status === 200 && running === 1, r0);
  var callers = [];
  SRC.replace(/\n(async )?function (\w+)\([^)]*\) \{[\s\S]*?\n\}/g, function (all, a, nm) { if (nm !== 'venueHostPubGameHold' && /venueHostPubGameHold\(/.test(all)) callers.push(nm); return all; });
  check('only starts ask the rule: Open lobby, /host/game, the bingo draw start, the members draw gate, the purchase raffle gate and the draw record; and the read hold (trivia board, TV key: audit 28 Dec B2)',
    callers.sort().join(',') === ['handleCreateSession', 'handleHostGame', 'handleBingoDrawStartForVenue', 'handleDrawsExport', 'membersRulesGate', 'praffleGate', 'venueHostReadHold'].sort().join(','), callers);
  check('Open lobby asks it for a raffle (with the tick) and bingo (without), /host/game for a raffle only (never trivia or musical bingo)',
    /\(lobbyFormat\(b\.format\) === 'raffle' \|\| lobbyFormat\(b\.format\) === 'bingo90'\)\) \{ const hp = await venueHostPubGameHold\(env, venueId, authUserId, staff, _vrow\.row, \{ tick: lobbyFormat\(b\.format\) === 'raffle' \}\)/.test(SRC) && /isRaffle\) \{ const hp = await venueHostPubGameHold/.test(SRC), '');

  section('10. review 856: a login that is its own host AND on this pub\'s host\'s team; bingo, the draw record and lookups while paused; a running members draw');
  reset(); DB.vp_host_team.push({ host_id: HOSTID, auth_user_id: OTHERLOGIN, venue_ids: [VENUE] });
  o = await starts(OTHERLOGIN);
  check('its own host (another pub) AND on this pub\'s host\'s team, given this pub: all four go ahead (Dean 14 Dec, keep both)', startedAll(o), brief(o));
  var stD = await call(handlePraffleState, { venue_id: VENUE }, OTHERLOGIN);
  check('and the bar tablet works for it (state 200, can_draw)', stD.status === 200 && stD.body.can_draw === true, stD.body);
  reset(); DB.vp_host_team.push({ host_id: '66666666-6666-4666-8666-666666666670', auth_user_id: OTHERLOGIN, venue_ids: [V2] }, { host_id: HOSTID, auth_user_id: OTHERLOGIN, venue_ids: [VENUE] });
  o = await starts(OTHERLOGIN);
  check('on TWO teams (another host\'s first, then this pub\'s host\'s, given this pub): judged on this pub\'s host\'s row, all four go ahead', startedAll(o), brief(o));
  reset(); DB.vp_host_team.push({ host_id: HOSTID, auth_user_id: OTHERLOGIN, venue_ids: [V2] });
  o = await starts(OTHERLOGIN);
  check('the same login on the team but NOT given this pub: refused, not-on-your-plan', refusedAll(o, NOTHERE, 'host_pub_not_on_plan'), brief(o));
  reset(); DB.vp_host_team.push({ host_id: HOSTID, auth_user_id: OTHERLOGIN, venue_ids: [VENUE] }); host({ status: 'paused' });
  o = await starts(OTHERLOGIN);
  check('given this pub, but this pub\'s host is paused: refused with the paused words (its own plan running does not count here)', refusedAll(o, PAUSED, 'host_plan_not_running'), brief(o));
  reset(); host({ status: 'paused' });
  var bl = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, HOSTLOGIN);
  var bd = await call(handleBingoDrawStartForVenue, { venue_id: VENUE }, HOSTLOGIN);
  check('paused: no bingo lobby and no bingo draw start for the host (paused words)', bl.status === 403 && code(bl) === 'host_plan_not_running' && bd.status === 403 && code(bd) === 'host_plan_not_running' && bd.body.error === PAUSED, brief({ lobby: bl, draw: bd }));
  reset();
  bl = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, OTHERLOGIN);
  check('another host\'s stale row: no bingo lobby (not-on-your-plan)', bl.status === 403 && code(bl) === 'host_pub_not_on_plan', bl);
  reset(); DB.vp_venues[0].compliance_accepted_at = null;
  bl = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, HOSTLOGIN);
  check('a running host keeps bingo exactly as before: a bingo lobby even before the pub ticks (no tick asked for bingo)', bl.status === 200 && !!bl.body.session_id, bl);
  reset(); bl = await call(handleCreateSession, { venue_id: VENUE, format: 'bingo90' }, LONE);
  check('a host-role login that is no host plan\'s: bingo as before', bl.status === 200, bl);
  async function exportAs(who) { WHO = who; try { var r = await handleDrawsExport({ url: 'https://game.example/host/draws/export?venue_id=' + VENUE + '&format=csv', headers: { get: function () { return ''; } } }, ENV, json, {}); return { status: r.status, body: r.body || {} }; } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
  reset();
  var ex = await exportAs(HOSTLOGIN);
  check('the draw record download: a running host gets it as before', ex.status === 200, ex);
  host({ status: 'paused' }); ex = await exportAs(HOSTLOGIN);
  check('paused: no draw record download (paused words)', ex.status === 403 && ex.body.error === PAUSED, ex);
  ex = await exportAs(PUBLOGIN);
  check('the pub\'s own login still downloads it while the host is paused', ex.status === 200, ex);
  var lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: PR, phone: '0491 570 111' }, HOSTLOGIN);
  check('paused: no purchase raffle lookup by mobile', lk.status === 403 && lk.body.error === PAUSED, lk);
  reset(); host({ status: 'paused' });
  DB.vp_member_draw_results = [{ draw_id: MDRAW, drawn_at: new Date(NOWMS - 3600000).toISOString(), outcome: 'claimed' }];
  var mg = await gate(HOSTLOGIN);
  check('paused MID-NIGHT: a members draw with a pick in the last hours finishes (the next pick goes ahead)', mg.body.gate === 'passed', mg);
  DB.vp_member_draw_results = [{ draw_id: MDRAW, drawn_at: new Date(NOWMS - 7 * 3600000).toISOString(), outcome: 'claimed' }];
  mg = await gate(HOSTLOGIN);
  check('but a pick 7 hours ago is not tonight\'s running draw: refused, paused words', mg.status === 403 && code(mg) === 'host_plan_not_running', mg);
  reset(); DB.vp_member_draw_results = [{ draw_id: MDRAW, drawn_at: new Date(NOWMS - 3600000).toISOString(), outcome: 'claimed' }];
  mg = await gate(OTHERLOGIN);
  check('a running draw never lets another host\'s stale row in (only a pause mid-night is let finish)', mg.status === 403 && code(mg) === 'host_pub_not_on_plan', mg);
  var IDX = readFile('venueplay/app/index.html');
  check('the bingo console takes the host codes like the tick\'s answer (back to the setup, the Worker\'s words) and never halts a running game on them',
    (IDX.match(/host_pub_not_on_plan\|host_plan_not_running/g) || []).length >= 4, (IDX.match(/host_pub_not_on_plan\|host_plan_not_running/g) || []).length);

  section('8. jag the joker stays off for the host');
  reset();
  var jag = [['GET', '/host/jag?venue_id=' + VENUE], ['POST', '/host/jag/start'], ['POST', '/host/jag/turn'], ['POST', '/host/jag/close']];
  var saw = [];
  for (var j = 0; j < jag.length; j++) {
    var a = await front(jag[j][0], jag[j][1], { venue_id: VENUE }, ENV), b = await front(jag[j][0], jag[j][1], { venue_id: VENUE }, Object.assign({}, ENV, { JAG_ON: '1' }));
    saw.push(a.status + ' ' + (a.body && a.body.error) + ' / ' + b.status + ' ' + (b.body && b.body.error));
  }
  check('every jag route answers 404 "not found" to the host\'s login, switch off and even switch on', saw.every(function (x) { return x === '404 not found / 404 not found'; }), saw);
  var CON = readFile('venueplay/app/index.html');
  check('the console the host uses shows no jag tile and no route to a jag page', !/data-game="jag"|jagTile|\/app\/jag\//.test(CON), '');
  check('this row opens no jag handler or table in the Worker', !/handleJag|vp_jag_/.test(SRC), '');

  section('9. the pages and the words');
  var PR_PAGE = readFile('venueplay/app/purchase-raffle/index.html');
  check('purchase raffle page: the Draw tab is its own class (drw), shown on can_draw; Entries and Set up stay manager tabs',
    /data-tab="draw" class="drw"/.test(PR_PAGE) && /data-tab="list" class="mgr"/.test(PR_PAGE) && /data-tab="setup" class="mgr"/.test(PR_PAGE) &&
    /querySelectorAll\("#tabs \.drw"\)\.forEach\(function\(b\)\{ b\.classList\.toggle\("hidden", !G\.canDraw\); \}\)/.test(PR_PAGE), '');
  check('can_draw is read from the Worker and a manager always can', /G\.canDraw=G\.canManage \|\| d\.can_draw===true;/.test(PR_PAGE), '');
  check('the draw tab renders on canDraw; Redraw only for canManage', /var r=G\.raffle; if\(!r \|\| !G\.canDraw\) return;/.test(PR_PAGE) && /d\.outcome==="drawn" && G\.canManage\?'<button type="button" class="undo" data-redraw=/.test(PR_PAGE), '');
  /* runDraw's winner card, run on a fake page: with no contact (a host) the box is hidden and the note says the pub contacts them. */
  var els = {}; function E(id) { return els[id] || (els[id] = { id: id, textContent: '', innerHTML: '', classList: { h: false, toggle: function (c, on) { this.h = !!on; } }, style: {} }); }
  var showFn = function (id, on) { E(id).classList.toggle('hidden', !on); };
  var cardSrc = /var c=d\.contact\|\|\{\};[\s\S]*?show\("winnerCard",true\);/.exec(PR_PAGE);
  check('the winner card code is found', !!cardSrc, '');
  if (cardSrc) {
    var run = new Function('d', '$', 'show', 'esc', cardSrc[0]);
    run({ winner_name: 'Mia W', phone_last3: '111' }, E, showFn, function (x) { return String(x); });
    check('a host\'s winner card: contact box hidden, the note says the pub contacts the winner', E('wContact').classList.h === true && /The pub contacts the winner/.test(E('wContactNote').textContent), E('wContactNote').textContent);
    run({ winner_name: 'Mia W', contact: { first_name: 'Mia', last_name: 'Wilson', phone: '0491 570 111', email: 'mia@example.com' } }, E, showFn, function (x) { return String(x); });
    check('the pub\'s winner card: contact box shown, as before', E('wContact').classList.h === false && /mia@example\.com/.test(E('wContact').innerHTML) && /Contact them by phone and email/.test(E('wContactNote').textContent), '');
  }
  var HP = readFile('venueplay/app/host-plan.html');
  var hw = /var HOST_DRAWS_WORDS = "([^"]+)";/.exec(HP);
  check('the host page tells the owner it may run the pub\'s raffles and members draws, under the pub login words', !!hw && /w\.appendChild\(el\("p", "note", PUB_WORDS\)\);\n    w\.appendChild\(el\("p", "note", HOST_DRAWS_WORDS\)\);/.test(HP), '');
  var all = [NOTHERE, PAUSED, TICK, hw ? hw[1] : ''];
  check('the words: lowercase venueplay, no em or en dash, never "section 6"', all.every(function (w) { return w && !/VenuePlay|Venueplay|—|–|section 6/.test(w); }), all);
  check('the words name what the host can do and who does it instead', /bingo, raffles or members draws/.test(NOTHERE) && /bingo, raffles or members draws/.test(PAUSED) && /own login/.test(PAUSED) && /tick/.test(TICK) && /venueplay\.com\.au\/app/.test(TICK), '');

  print('');
  if (bad) print(bad + ' of ' + ran + ' CHECKS FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('FAIL crashed: ' + e + '\n' + (e && e.stack)); bad++; });
function section(t) { print(''); print(t); }
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
