/* HOST PLAN, BREAK TEST 10 DEC 2026: A HOST-PLAN PUB IS NOT HELD BY THE ONCE-A-WEEK RULE (builds/break-test-10dec/hosts.md
   M2, M3; the proof was hosts-tests/game-break.test.js G2 and G2b).

   The once-a-week rule (checkWeeklyFormatLimit) is a rolling 7 x 24 hours from last week's START. Host pubs never had
   weekly_limit_off, so a host's Tue AND Thu trivia at one pub (which the host page saves) was refused on Thursday, and the
   same night next week started 15 minutes earlier was refused with "available from" today. Now venueHostPlanUnlimited lets
   a pub through when VPH_HOST_PLAN is '1', it has an ACTIVE vp_host_venues link to a Live host (status active) and no
   account or group of its own. Ordinary venues, paying venues with an old link, hosts not Live, the switch off and a read
   that fails all keep the rule EXACTLY as before; a venue the rule lets through reads nothing more.

   The REAL game Worker (tools/rig-game-worker.js). Red on f231afe52, green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-weekly-limit-10dec.test.js */
load('tools/rig-game-worker.js');

/* A digest that differs per input (the rig's returns 32 zero bytes, so every key would look the same). */
TextEncoder.prototype.encode = function (s) { s = String(s); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
globalThis.crypto.subtle.digest = async function (alg, bytes) {
  var out = new Uint8Array(32);
  for (var r = 0; r < 32; r++) { var h = (2166136261 ^ (r * 16777619)) >>> 0; for (var i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; }
  return out.buffer;
};

/* jsc has no URLSearchParams; the Worker builds every Stripe body with one (as overage-charge.test.js). */
URLSearchParams = function () { this._p = []; };
URLSearchParams.prototype.set = function (k, v) { this._p = this._p.filter(function (kv) { return kv[0] !== k; }); this._p.push([k, String(v)]); };
URLSearchParams.prototype.toString = function () { return this._p.map(function (kv) { return encodeURIComponent(kv[0]) + '=' + encodeURIComponent(kv[1]); }).join('&'); };
var OUT = [], DOWN = {}, ERRS = [];
console = { log: function () {}, warn: function () {}, error: function (m) { ERRS.push(String(m)); } };
var rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (u.indexOf('/rest/v1/') < 0) {
    OUT.push({ url: u, body: String((opts && opts.body) || '') });
    // A fake Stripe that answers like the real one for the venue path (an active standard plan, a card on it).
    if (/\/subscriptions\//.test(u)) return resp(200, { id: 'sub_1', status: 'active', metadata: { tier: 'standard' }, default_payment_method: 'pm_1', items: { data: [] } });
    if (/\/invoiceitems$/.test(u)) return resp(200, { id: 'ii_1', object: 'invoiceitem' });
    if (/\/invoices$/.test(u)) return resp(200, { id: 'in_test', status: 'draft' });
    if (/\/finalize$/.test(u)) return resp(200, { id: 'in_test', status: 'open' });
    return resp(200, { id: 'in_test', status: 'paid' });
  }
  var t = /\/rest\/v1\/([a-z_]+)/.exec(u)[1];
  if (DOWN[t]) return resp(503, { message: 'down' });
  if (t === 'vp_host_events' && opts && opts.method === 'POST') {
    var row = JSON.parse(opts.body);
    if ((DB.vp_host_events || []).some(function (e) { return e.id === row.id; })) return resp(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_events_pkey"' });
  }
  return rigFetch(url, opts);
};

var HA = 'a0000000-0000-4000-8000-0000000000a1', HB = 'a0000000-0000-4000-8000-0000000000b2';
var H1 = 'b0000000-0000-4000-8000-000000000001', H2 = 'b0000000-0000-4000-8000-000000000002';
var PAY = 'b0000000-0000-4000-8000-000000000003', BARE = 'b0000000-0000-4000-8000-000000000004';
var SET = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
var OLD = '2026-01-01T00:00:00Z';
function venueRow(id, name, extra) {
  return Object.assign({ id: id, name: name, slug: name.toLowerCase().replace(/ /g, '-'), status: 'active', au_state: 'QLD', entity_type: 'for_profit',
    terms_required: false, max_players: 10, founding_id: null, group_id: null, host_account_id: null, join_code: 'C' + id.slice(-5),
    timezone: 'Australia/Brisbane', created_at: OLD, overage_streak: 0, overage_streak_peaks: [], overage_streak_day: null,
    last_trivia_at: null, last_trivia_session_id: null }, extra || {});
}
function world(switchOn) {
  DB = {}; LOG.length = 0; OUT.length = 0; DOWN = {}; ERRS.length = 0;
  DB.vp_venues = [
    venueRow(H1, 'Shell Tavern One', { host_account_id: HA }),
    venueRow(H2, 'Shell Hotel Two', { host_account_id: HA }),
    venueRow(PAY, 'Paying Pub', { founding_id: 'f1' }),
    venueRow(BARE, 'Bare Pub')];
  DB.venueplay_founding = [{ id: 'f1', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', created_at: OLD }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOST, trading_name: 'Quiz Co A', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: null, trading_name: 'Quiz Co B', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: 'l1', host_id: HA, venue_id: H1, games: ['trivia'], team_count: 12, pending_team_count: null, status: 'active', started_at: OLD },
    { id: 'l2', host_id: HA, venue_id: H2, games: ['trivia', 'musical'], team_count: 8, pending_team_count: null, status: 'active', started_at: OLD },
    // a venue with its own account AND a host link (247 refuses this; the code must still never charge the host for it)
    { id: 'l3', host_id: HA, venue_id: PAY, games: ['trivia'], team_count: 4, pending_team_count: null, status: 'active', started_at: OLD }];
  DB.vp_host_events = []; DB.vp_admin_audit = [];
  DB.vp_sessions = []; DB.vp_players = []; DB.vp_games = []; DB.vp_venue_settings = []; DB.vp_asked_questions = []; DB.vp_trivia_games = [];
  DB.vp_question_sets = [{ id: SET, owner_venue_id: null, visibility: 'library', title: 'General knowledge', question_count: 20, status: 'active' }];
  DB.vp_questions = [];
  for (var i = 1; i <= 20; i++) DB.vp_questions.push({ id: 'qqqqqqqq-qqqq-4qqq-8qqq-' + ('000000000000' + i).slice(-12), set_id: SET, seq: i, parked_at: null });
  ENV.STRIPE_SECRET_KEY = 'k' + 'ey';
  if (switchOn) ENV.VPH_HOST_PLAN = '1'; else delete ENV.VPH_HOST_PLAN;
}
var NS = 0;
/* A night: a session at venue v, `phones` players, the games (formats) it ran, the host's OK (count) or none. */
function night(v, phones, o) {
  o = o || {};
  var id = 'c0000000-0000-4000-8000-' + ('000000000000' + (++NS)).slice(-12);
  var s = { id: id, venue_id: v, plan_cap_at_start: o.cap != null ? o.cap : 10, status: 'running', opened_at: o.openedAt || '2026-09-19T09:00:00.000Z',
    overage_approved: o.approved !== false, overage_approved_count: o.approved === false ? null : (o.approvedCount || phones) };
  DB.vp_sessions.push(s);
  (o.formats || ['trivia']).forEach(function (f, k) { DB.vp_games.push({ id: id.slice(0, -2) + 'g' + k, session_id: id, seq: k + 1, format: f, status: 'finished' }); });
  for (var p = 0; p < phones; p++) DB.vp_players.push({ id: id + '-p' + p, session_id: id, device_id: (o.devPrefix || id) + '-dev' + p, kicked: false });
  return s;
}
function hostRows() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_busy_night'; }); }
function alerts(a) { return DB.vp_admin_audit.filter(function (r) { return r.action === a; }); }
function stripeCalls() { return OUT.filter(function (x) { return /stripe\.com/.test(x.url); }); }
function hostReads() { return LOG.filter(function (l) { return /^GET vp_host_/.test(l); }); }
async function close(s) { try { await chargeNightOverage(ENV, JSON.parse(JSON.stringify(s))); } catch (e) { show('the charge path did not throw', false, String(e && e.message)); } }
function hostReadsLog() { return LOG.filter(function (l) { return /vp_host_/.test(l); }); }
var DAY = 86400000;
function lastWeekAt(v, col, at, sid) { v['last_' + col + '_at'] = at; v['last_' + col + '_session_id'] = sid || 'earlier-session'; }
async function tryStart(venueId, isTrivia, sid) { return await checkWeeklyFormatLimit(ENV, { id: sid || 'c0000000-0000-4000-8000-0000000000ff', venue_id: venueId, status: 'lobby' }, isTrivia); }
var REFUSED = /runs once a week per venue\. Your next (trivia|musical bingo) night is available from \d{4}-\d\d-\d\d\./;

(async function () {
  print('1. A second trivia night in a week at a host pub (Tue then Thu): allowed');
  world(true);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');   // Thursday 7pm Brisbane
  lastWeekAt(DB.vp_venues[0], 'trivia', new Date(NOWMS - 2 * DAY).toISOString(), 'tuesday-session');
  var m1 = await tryStart(H1, true);
  show('Thursday trivia at the host pub is allowed (no refusal)', m1 === null, m1);
  show('...without any data fix: the pub still has no weekly_limit_off', DB.vp_venues[0].weekly_limit_off !== true);

  print('');
  print('2. Same night next week, started 15 minutes earlier: allowed');
  world(true);
  NOWMS = Date.parse('2026-12-16T09:15:00.000Z');   // Wed 16 Dec 7:15pm Brisbane
  lastWeekAt(DB.vp_venues[0], 'trivia', '2026-12-09T09:30:00.000Z', 'last-week');   // Wed 9 Dec 7:30pm
  var m2 = await tryStart(H1, true);
  show('next Wednesday at 7:15pm is allowed', m2 === null, m2);

  print('');
  print('3. Musical bingo too, at the host pub that runs both');
  world(true);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
  lastWeekAt(DB.vp_venues[1], 'musical', new Date(NOWMS - 2 * DAY).toISOString());
  var m3 = await tryStart(H2, false);
  show('a second musical bingo night in the week at the host pub is allowed', m3 === null, m3);

  print('');
  print('4. Ordinary venues keep the rule EXACTLY as before');
  world(true);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
  lastWeekAt(DB.vp_venues[3], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
  var m4 = await tryStart(BARE, true);
  show('a venue with no host link: Thursday after Tuesday is refused with the same words', REFUSED.test(m4 || '') && /2026-12-22/.test(m4), m4);
  lastWeekAt(DB.vp_venues[2], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
  var m5 = await tryStart(PAY, true);
  show('a paying venue (its own account) with an old host link: still refused', REFUSED.test(m5 || ''), m5);
  world(true);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
  lastWeekAt(DB.vp_venues[3], 'trivia', new Date(NOWMS - 8 * DAY).toISOString());
  LOG.length = 0;
  var m6 = await tryStart(BARE, true);
  show('a venue the rule lets through (8 days on): allowed, and no host-plan table is read', m6 === null && hostReadsLog().length === 0, JSON.stringify([m6, hostReadsLog()]));

  print('');
  print('5. The host must be on the plan: Live host, active link, switch on');
  var states = ['pending', 'paused', 'ended'];
  for (var i = 0; i < states.length; i++) {
    world(true);
    NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
    DB.vp_host_accounts[0].status = states[i];
    lastWeekAt(DB.vp_venues[0], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
    var ms = await tryStart(H1, true);
    show('host ' + states[i] + ' (not Live): refused as before', REFUSED.test(ms || ''), ms);
  }
  world(true);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
  DB.vp_host_venues[0].status = 'ended';
  lastWeekAt(DB.vp_venues[0], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
  var me = await tryStart(H1, true);
  show('the link ended (host left the pub): refused as before', REFUSED.test(me || ''), me);
  world(false);
  NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
  lastWeekAt(DB.vp_venues[0], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
  LOG.length = 0;
  var mo = await tryStart(H1, true);
  show('VPH_HOST_PLAN off: refused as before, and no host-plan table is read', REFUSED.test(mo || '') && hostReadsLog().length === 0, JSON.stringify([mo, hostReadsLog()]));

  print('');
  print('6. A read that fails keeps the rule (fails closed)');
  var tables = ['vp_host_venues', 'vp_host_accounts'];
  for (var j = 0; j < tables.length; j++) {
    world(true);
    NOWMS = Date.parse('2026-12-17T09:00:00.000Z');
    lastWeekAt(DB.vp_venues[0], 'trivia', new Date(NOWMS - 2 * DAY).toISOString());
    DOWN[tables[j]] = true;
    var mf = await tryStart(H1, true);
    show(tables[j] + ' down: refused as before, no throw', REFUSED.test(mf || ''), mf);
  }

  print('');
  print('7. Wiring');
  var SRCG = readFile('venueplay-backend/worker/venueplay-game.js');
  show('the start route still asks checkWeeklyFormatLimit', /const limitMsg = await checkWeeklyFormatLimit\(env, session, isTrivia\);/.test(SRCG));
  show('the host-plan question sits after the night pass and before the refusal words',
    /nightPassWaiting\(v, fmt, Date\.now\(\)\)\) \{ session\.__nightPass = fmt; return null; \}\s*\/\/[^\n]*\n\s*if \(await venueHostPlanUnlimited\(env, session\.venue_id\)\) return null;[\s\S]{0,600}runs once a week per venue/.test(SRCG));

  print('');
  if (bad) { print(bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
