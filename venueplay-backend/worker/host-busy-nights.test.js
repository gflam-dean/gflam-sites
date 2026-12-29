/* HOST PLAN BUSY NIGHTS, THE GAME WORKER (main 1179 (e), Dean 7 Dec 2026: "Host venues pay the $2 extra-player rule per
   venue, billed to the host. ... money check (nobody charged twice)"). builds/row-host-busy-nights-7dec.md.

   RUNS the real venueplay-game.js on tools/rig-game-worker.js (a fake PostgREST; every request that is not the database,
   i.e. Stripe, is recorded in OUT and answered "paid"). The database's own primary key on vp_host_events is modelled (a
   second row with the same id is a 409), and so is a digest that differs per key (the rig's own digest is all zeros).
     1. a host plan venue over the host's teams, host OK on the screen: ONE row on the HOST's account (vp_host_events
        host_busy_night), N x $2, never Stripe, never the venue; three nights in a row: three rows, no plan move
     2. the same night closed twice (the host's close, then the sweep): still one row
     3. a venue with its OWN paid plan and a host link: its own card, as today, and nothing on the host
     4. switch OFF: no host read, no row, the paying venue's Stripe calls identical to switch ON (differential)
     5. under the host's teams: nothing; the limit is the larger of the venue's number and the teams
     6. the month boundary: the 2am Brisbane night decides the date; two nights, two rows
     7. two venues of one host, the same night: two rows, both on the host
     8. a host that is not billing (hand billing off, paused), a lost link, a failed read, a mixed session with bingo, no
        host OK: nobody charged, an alert row where HQ must look
     9. the 402 at a host venue: the host's teams, billed_to host; switch off and paying venues unchanged
    10. (review S2) the session's games cannot be read: nobody billed, an alert; (review S3) the ONE fork on its own: a
        venue with its own account handed a host payer directly still pays on its own card and nothing goes on the host
    11. (F1, 29 Dec 2026) a pub that turns 30 days old during the night: judged when the night opened, at the start and the close

   Run from the repo root:  jsc venueplay-backend/worker/host-busy-nights.test.js */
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
async function call(fn, body) {
  BODY = body;
  try { return await fn({ headers: { get: function () { return ''; } }, url: 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}

(async function () {
  print('1. A host plan venue over the host\'s teams: one row on the HOST, $2 a player, never Stripe');
  world(true);
  var n1 = night(H1, 20);
  await close(n1);
  var r = hostRows();
  show('exactly ONE host busy night row', r.length === 1, JSON.stringify(r));
  var d = r[0] ? r[0].detail : {};
  show('...on the host\'s account (host_id is the venue\'s host), at that venue', r[0] && r[0].host_id === HA && r[0].venue_id === H1, JSON.stringify(r[0]));
  show('...20 phones on 12 teams (the venue\'s own 10 is smaller): 8 extra x $2.00 = $16.00', d.players_over === 8 && d.rate_cents === 200 && d.amount_cents === 1600 && d.plan_teams === 12, JSON.stringify(d));
  var RATE = /\nconst OVERAGE_RATE_DOLLARS = (\d+(?:\.\d+)?);/.exec(SRC);
  show('...the rate is the Worker\'s one figure, OVERAGE_RATE_DOLLARS (2)', !!RATE && +RATE[1] === 2 && d.rate_cents === Math.round(+RATE[1] * 100), RATE && RATE[1]);
  show('...the night, session and link are on the row, and the key names venue, night and session', d.night === '2026-09-19' && d.session_id === n1.id && d.link_id === 'l1' &&
    d.key === 'host_busy_night:' + H1 + ':2026-09-19:' + n1.id, JSON.stringify(d));
  var kh = await sha256Hex(d.key || '');
  show('...the row id is the key\'s own (a uuid made from it), so the database refuses a second', r[0] && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r[0].id) &&
    r[0].id === kh.slice(0, 8) + '-' + kh.slice(8, 12) + '-' + kh.slice(12, 16) + '-' + kh.slice(16, 20) + '-' + kh.slice(20, 32), r[0] && r[0].id);
  var SQL235 = readFile('venueplay-backend/supabase/venueplay-235-host-plan.sql');
  var evCols = (/create table if not exists public\.vp_host_events \(([\s\S]*?)\n  \);/.exec(SQL235) || [, ''])[1].split('\n').map(function (l) { return (/^\s*([a-z_]+)\s/.exec(l) || [])[1]; }).filter(Boolean);
  show('...the row names only migration 235\'s columns, and its detail is far under the 4,000 character check', r[0] && evCols.length === 8 &&
    Object.keys(r[0]).every(function (k) { return evCols.indexOf(k) >= 0; }) && JSON.stringify(d).length < 1000 && r[0].action.length <= 60, evCols.join(','));
  show('...ZERO calls to Stripe (no card, no invoice, no venue charge)', stripeCalls().length === 0, JSON.stringify(OUT).slice(0, 200));
  show('...the venue\'s streak is untouched (no three-in-a-row for a host venue)', !LOG.some(function (l) { return /^PATCH vp_venues/.test(l); }), LOG.filter(function (l) { return /PATCH/.test(l); }).join(';'));
  show('...no alert row (it was billed)', alerts('host_busy_night_not_billed').length === 0 && alerts('host_busy_night_record_failed').length === 0);
  var n2 = night(H1, 18, { openedAt: '2026-09-26T09:00:00.000Z' }), n3 = night(H1, 25, { openedAt: '2026-10-03T09:00:00.000Z' });
  await close(n2); await close(n3);
  r = hostRows();
  show('three busy nights in a row: three rows, $12 and $26 after the first $16', r.length === 3 && r[1].detail.amount_cents === 1200 && r[2].detail.amount_cents === 2600, JSON.stringify(r.map(function (x) { return x.detail.amount_cents; })));
  show('...the third night does not move anything up: max_players and the link\'s teams unchanged, still no Stripe', DB.vp_venues[0].max_players === 10 && DB.vp_host_venues[0].team_count === 12 && stripeCalls().length === 0);

  print('');
  print('2. The same night processed twice: still one');
  world(true);
  var t1 = night(H1, 20);
  await close(t1); await close(t1);
  show('the charge run twice for one session: ONE row', hostRows().length === 1, String(hostRows().length));
  t1.status = 'lobby';
  var cl = await call(handleSessionClose, { session_id: t1.id });
  show('...and the host\'s close path after it (it charges again): still ONE row, no Stripe', cl.status === 200 && hostRows().length === 1 && stripeCalls().length === 0, JSON.stringify(cl.body) + ' ' + hostRows().length);
  show('...no failure alert for the refused second write (it is the same night, already on the account)', alerts('host_busy_night_record_failed').length === 0);

  print('');
  print('3. A venue with its own paid plan and a host link: its own card, as today, nothing on the host');
  world(true);
  await close(night(PAY, 20));
  var items = stripeCalls().filter(function (x) { return /invoiceitems$/.test(x.url); });
  show('the venue\'s own Stripe invoice item: 10 x $2.00 on its own customer', items.length === 1 && /quantity=10/.test(items[0].body) && /unit_amount_decimal=200/.test(items[0].body) && /customer=cus_1/.test(items[0].body), JSON.stringify(items));
  show('...and NO host row (one venue night, one payer)', hostRows().length === 0);
  show('...the payer lookup stopped at the venue\'s own account: no host table read', hostReads().length === 0, hostReads().join(';'));

  print('');
  print('4. Switch OFF: today\'s behaviour, byte for byte');
  world(false); NS = 50;
  await close(night(H1, 20));
  show('host venue, switch off: no row, no alert, no Stripe ($0, as today)', hostRows().length === 0 && DB.vp_admin_audit.length === 0 && stripeCalls().length === 0);
  show('...and not one host table read', hostReads().length === 0, hostReads().join(';'));
  var offLog = LOG.slice();
  world(false);
  DB.vp_host_venues = []; DB.vp_venues[0].host_account_id = null;   // the same venue with no host at all
  NS = 50; await close(night(H1, 20));
  show('...the very same reads as a venue with no host at all (the switch reads nothing)', JSON.stringify(LOG) === JSON.stringify(offLog), JSON.stringify(LOG).slice(0, 200));
  world(false); NS = 100; await close(night(PAY, 20, { approvedCount: 20 }));
  var offOut = JSON.stringify(OUT), offPatches = LOG.filter(function (l) { return !/^GET /.test(l); }).join('|');
  world(true); NS = 100; await close(night(PAY, 20, { approvedCount: 20 }));
  show('DIFFERENTIAL: a paying venue\'s Stripe calls are identical with the switch on and off', JSON.stringify(OUT) === offOut && OUT.length > 0, JSON.stringify(OUT).slice(0, 160));
  show('...and its writes (the streak patch) identical too', LOG.filter(function (l) { return !/^GET /.test(l); }).join('|') === offPatches, offPatches);

  print('');
  print('5. Under the limit: nothing');
  world(true);
  await close(night(H1, 12));
  show('12 phones on 12 teams (over the venue\'s 10): no row, no Stripe, no alert', hostRows().length === 0 && stripeCalls().length === 0 && DB.vp_admin_audit.length === 0);
  await close(night(H2, 10, { cap: 10 }));
  show('10 phones, 8 teams, the venue\'s own 10: the larger limit counts, no row', hostRows().length === 0);
  await close(night(H2, 11, { cap: 10 }));
  show('11 phones there: 1 extra (over the larger, 10), $2.00', hostRows().length === 1 && hostRows()[0].detail.players_over === 1 && hostRows()[0].detail.amount_cents === 200, JSON.stringify(hostRows()[0] && hostRows()[0].detail));

  print('');
  print('6. The month boundary: the 2am Brisbane night decides the date');
  world(true);
  var late = night(H1, 14, { openedAt: '2026-12-31T13:30:00.000Z' });           // 11:30pm Thu 31 Dec in Brisbane
  var after2 = night(H1, 15, { openedAt: '2026-12-31T17:00:00.000Z', devPrefix: 'jan' });   // 3am Fri 1 Jan in Brisbane
  await close(late); await close(after2);
  var nights = hostRows().map(function (x) { return x.detail.night; }).sort();
  show('two nights, two rows: 31 Dec and 1 Jan', JSON.stringify(nights) === '["2026-12-31","2027-01-01"]', JSON.stringify(nights));
  show('...each once: run again, still two', (await close(late), await close(after2), hostRows().length === 2));

  print('');
  print('7. Two venues of one host, the same night: two rows, both on the host');
  world(true);
  await close(night(H1, 20)); await close(night(H2, 12, { cap: 8 }));
  r = hostRows();
  show('two rows, one per venue', r.length === 2 && r[0].venue_id !== r[1].venue_id && r[0].id !== r[1].id, JSON.stringify(r.map(function (x) { return x.venue_id; })));
  show('...both on the same host', r.every(function (x) { return x.host_id === HA; }));
  show('...each counted against ITS OWN teams: 8 x $2 at One (12 teams), 4 x $2 at Two (8 teams)', r.filter(function (x) { return x.venue_id === H1; })[0].detail.amount_cents === 1600 && r.filter(function (x) { return x.venue_id === H2; })[0].detail.amount_cents === 800);

  print('');
  print('8. Nobody charged, and HQ told where it must look');
  world(true); DB.vp_host_accounts[0].plan_on = false;
  await close(night(H1, 20));
  show('hand billing off for the host: no row, no Stripe, an alert (reason hand_billing_off)', hostRows().length === 0 && stripeCalls().length === 0 &&
    alerts('host_busy_night_not_billed').length === 1 && alerts('host_busy_night_not_billed')[0].detail.reason === 'hand_billing_off', JSON.stringify(DB.vp_admin_audit));
  world(true); DB.vp_host_accounts[0].status = 'paused';
  await close(night(H1, 20));
  show('host paused: no row, no Stripe, an alert (host_paused)', hostRows().length === 0 && stripeCalls().length === 0 && alerts('host_busy_night_not_billed')[0].detail.reason === 'host_paused');
  world(true); DB.vp_venues[0].host_account_id = HB;
  await close(night(H1, 20));
  show('the link\'s host is not the venue\'s billing parent: not billed to either, an alert (billing_parent)', hostRows().length === 0 && stripeCalls().length === 0 && alerts('host_busy_night_not_billed')[0].detail.reason === 'billing_parent');
  world(true); DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-09-10T00:00:00Z';
  await close(night(H1, 20));
  show('a venue taken off the host before the night: $0, no row, nothing to alert (as today)', hostRows().length === 0 && stripeCalls().length === 0 && DB.vp_admin_audit.length === 0);
  world(true); DOWN.vp_host_venues = true;
  await close(night(H1, 20));
  show('the host read fails: nobody charged, an alert, and the venue never charged by mistake', hostRows().length === 0 && stripeCalls().length === 0 && alerts('host_busy_night_not_billed').length === 1, JSON.stringify(DB.vp_admin_audit));
  world(true);
  await close(night(H1, 20, { formats: ['trivia', 'bingo75'] }));
  show('a session that also ran bingo (the venue\'s own game): not on the host, an alert (not_host_games)', hostRows().length === 0 && stripeCalls().length === 0 && alerts('host_busy_night_not_billed')[0].detail.reason === 'not_host_games');
  world(true);
  await close(night(H1, 20, { formats: ['musical_bingo'] }));
  show('musical bingo at a trivia-only link: not on the host, an alert', hostRows().length === 0 && alerts('host_busy_night_not_billed').length === 1);
  world(true);
  await close(night(H2, 20, { cap: 8, formats: ['trivia', 'raffle', 'musical_bingo'] }));
  show('trivia, a raffle and musical bingo at a trivia + musical link: billed to the host (a raffle bills nobody)', hostRows().length === 1 && DB.vp_admin_audit.length === 0);
  world(true);
  await close(night(H1, 20, { approved: false }));
  show('no host OK on the screen: no row, no Stripe (the venue rule)', hostRows().length === 0 && stripeCalls().length === 0);
  world(true); DOWN.vp_host_events = true;
  await close(night(H1, 20));
  show('the row cannot be written: an alert to bill it by hand, never Stripe, never the venue', hostRows().length === 0 && stripeCalls().length === 0 && alerts('host_busy_night_record_failed').length === 1 && alerts('host_busy_night_record_failed')[0].detail.amount_cents === 1600);
  world(true); DB.vp_venues[0].created_at = '2026-09-01T00:00:00Z';
  await close(night(H1, 20));
  show('a venue in its first 30 days: free, as the screen says (free_month), no row', hostRows().length === 0 && stripeCalls().length === 0);

  print('');
  print('9. The 402 before the game: the host\'s teams, and the extras go on the host\'s bill');
  world(true);
  var sH = night(H1, 20, { approved: false }); sH.status = 'lobby'; DB.vp_games = DB.vp_games.filter(function (g) { return g.session_id !== sH.id; });
  var g = await call(handleHostGame, { session_id: sH.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  show('a host venue, 20 phones, 12 teams: 402, plan_cap 12, extra 8, $2, billed_to host', g.status === 402 && g.body.plan_cap === 12 && g.body.extra === 8 && g.body.extra_rate_dollars === 2 && g.body.billed_to === 'host', JSON.stringify(g.body));
  world(true);
  var sU = night(H1, 12, { approved: false }); sU.status = 'lobby'; DB.vp_games = [];
  g = await call(handleHostGame, { session_id: sU.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  show('12 phones on 12 teams (over the venue\'s 10): no ask, the game starts', g.status === 200, JSON.stringify(g.body).slice(0, 160));
  world(false);
  var sO = night(H1, 20, { approved: false }); sO.status = 'lobby'; DB.vp_games = [];
  g = await call(handleHostGame, { session_id: sO.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  show('switch off: the host venue is not asked (it cannot be charged), as today', g.status === 200 && hostReads().length === 0, JSON.stringify(g.body).slice(0, 160));
  world(false); NS = 200;
  var p0 = night(PAY, 20, { approved: false }); p0.status = 'lobby'; DB.vp_games = [];
  var gOff = await call(handleHostGame, { session_id: p0.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  world(true); NS = 200;
  var p1 = night(PAY, 20, { approved: false }); p1.status = 'lobby'; DB.vp_games = [];
  var gOn = await call(handleHostGame, { session_id: p1.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  show('DIFFERENTIAL: a paying venue\'s 402 is byte for byte the same with the switch on and off (no billed_to)', gOff.status === 402 && JSON.stringify(gOn) === JSON.stringify(gOff), JSON.stringify(gOn.body));
  world(true); DB.vp_host_accounts[0].plan_on = false;
  var sP = night(H1, 20, { approved: false }); sP.status = 'lobby'; DB.vp_games = [];
  g = await call(handleHostGame, { session_id: sP.id, format: 'trivia', question_set_id: SET, question_count: 20 });
  show('a host that is not billing: not asked about money nobody will charge', g.status === 200, JSON.stringify(g.body).slice(0, 160));

  print('');
  print('10. A failed games read bills nobody; the fork alone keeps a paying venue off the host');
  world(true);
  var gS = night(H1, 20), gSeen = 0, fG = fetch;
  fetch = async function (url, opts) { var u = String(url); if (/\/rest\/v1\/vp_games\?/.test(u) && u.indexOf('session_id=eq.' + gS.id) >= 0 && /select=format/.test(u)) { gSeen++; return resp(503, { message: 'down' }); } return fG(url, opts); };
  await close(gS);
  fetch = fG;
  show('the session\'s games cannot be read: NO host row, no Stripe, an alert (reason unreadable) for HQ', gSeen === 1 && hostRows().length === 0 && stripeCalls().length === 0 &&
    alerts('host_busy_night_not_billed').length === 1 && alerts('host_busy_night_not_billed')[0].detail.reason === 'unreadable', JSON.stringify([gSeen, hostRows().length, DB.vp_admin_audit]));
  world(true);
  /* applyOverageCharge handed a host payer for a venue WITH its own account (the payer lookup never does this: this pins the
     fork at its own line, so a fork that let the host path run for a paying venue goes red on its own). */
  var fk = night(PAY, 20);
  await applyOverageCharge(ENV, { venueId: PAY, peak: 20, cap: 10, idemKey: 'overage_' + fk.id, approved: true, openedAt: fk.opened_at,
    host: { state: 'bill', host_id: HA, link_id: 'l3', games: ['trivia'], teams: 4, session_id: fk.id } });
  var fkItems = stripeCalls().filter(function (x) { return /invoiceitems$/.test(x.url); });
  show('a paying venue with o.host set: NO host row, its own card charged 10 x $2.00, as today', hostRows().length === 0 && fkItems.length === 1 && /quantity=10/.test(fkItems[0].body) && /customer=cus_1/.test(fkItems[0].body),
    JSON.stringify([hostRows().length, fkItems]));

  print('');
  print('11. The pub turns 30 days old DURING the night: nobody is charged for players no box ever showed (F1, 29 Dec 2026)');
  /* 30 days are up at 8:30pm Brisbane on 18 Dec. The console OKs a free_month answer by itself, with no box, so an answer
     of true at the start must still be true at the close. Real start, real OK, real close; only the clock moves. */
  var TURN = '2026-11-18T10:30:00.000Z', NOW0 = NOWMS;
  async function straddle(v, openedAt, startAt, closeAt, created) {
    world(true); NOWMS = Date.parse(startAt);
    DB.vp_venues.filter(function (x) { return x.id === v; })[0].created_at = created || TURN;
    var s = night(v, 20, { approved: false, openedAt: openedAt }); s.status = 'lobby'; DB.vp_games = [];
    var body = { session_id: s.id, format: 'trivia', question_set_id: SET, question_count: 20 };
    var ask = await call(handleHostGame, body);
    var ok = await call(handleOverageAck, { session_id: s.id });
    var go = await call(handleHostGame, body);
    NOWMS = Date.parse(closeAt);
    var row = DB.vp_sessions.filter(function (x) { return x.id === s.id; })[0];
    await close(row); await close(row);   // the host's close, then the sweep
    var v1 = DB.vp_venues.filter(function (x) { return x.id === v; })[0];
    return { asked: ask.status === 402 && ok.status === 200 && go.status === 200, free: ask.body.free_month, hostCents: hostRows().map(function (e) { return e.detail.amount_cents; }),
      items: stripeCalls().filter(function (x) { return /invoiceitems$/.test(x.url); }).map(function (x) { return (/quantity=(\d+)/.exec(x.body) || [])[1]; }), streak: v1.overage_streak, alerts: DB.vp_admin_audit.length };
  }
  var OPEN = '2026-12-18T09:00:00.000Z', T8 = '2026-12-18T10:00:00.000Z', T845 = '2026-12-18T10:45:00.000Z', T10 = '2026-12-18T12:00:00.000Z', z;
  z = await straddle(H1, OPEN, T8, T10);
  show('HOST: started before the turn (no box), closed after: no row, no Stripe, no alert', z.asked && z.free === true && !z.hostCents.length && !z.items.length && !z.alerts, JSON.stringify(z));
  z = await straddle(PAY, OPEN, T8, T10);
  show('PAYING VENUE: the same night: its card is not charged and no big night is counted', z.asked && z.free === true && !z.items.length && !z.hostCents.length && z.streak === 0, JSON.stringify(z));
  z = await straddle(H1, OPEN, T8, '2026-12-18T17:00:00.000Z');
  show('HOST: the same night left open and closed by the 3am sweep: still free', z.free === true && !z.hostCents.length, JSON.stringify(z));
  z = await straddle(H1, OPEN, T845, T10);
  show('HOST: opened before the turn, the game started after it: free at the start and at the close', z.asked && z.free === true && !z.hostCents.length, JSON.stringify(z));
  z = await straddle(PAY, OPEN, T845, T10);
  show('PAYING VENUE: the same: free at the start and at the close', z.asked && z.free === true && !z.items.length, JSON.stringify(z));
  z = await straddle(H1, T845, T845, T10);
  show('HOST: a night OPENED after the turn: the box is shown, and 8 x $2 goes on the host once', z.asked && z.free === false && JSON.stringify(z.hostCents) === '[1600]' && !z.items.length, JSON.stringify(z));
  z = await straddle(PAY, T845, T845, T10);
  show('PAYING VENUE: the same: the box is shown, and 10 x $2 is charged', z.asked && z.free === false && z.items.length > 0 && z.items.every(function (q) { return q === '10'; }) && !z.hostCents.length && z.streak === 1, JSON.stringify(z));
  z = await straddle(H1, OPEN, OPEN, T10, '2026-11-18T09:00:00.000Z');
  show('the edge: opened at exactly 30 days is not the free month: box shown, charged', z.free === false && JSON.stringify(z.hostCents) === '[1600]', JSON.stringify(z));
  /* The start said free; at the close every read of created_at ALONE fails. */
  world(true); NOWMS = Date.parse(T8); DB.vp_venues[0].created_at = '2026-12-08T00:00:00.000Z';
  var fC = fetch; fetch = async function (url, opts) { return /\/vp_venues\?.*select=created_at(&|$)/.test(String(url)) ? resp(503, { message: 'down' }) : fC(url, opts); };
  await close(night(H1, 20, { openedAt: OPEN })); fetch = fC;
  show('a free-month night whose created_at read fails at the close is still not charged', hostRows().length === 0 && stripeCalls().length === 0, JSON.stringify(hostRows().length));
  /* Never more than before: an opening time later than now, or one that cannot be read, is judged on now. */
  world(true); NOWMS = Date.parse(T8); DB.vp_venues[0].created_at = TURN;
  var fr = [await venueInFreeMonth(ENV, H1, '2026-12-20T00:00:00.000Z'), await venueInFreeMonth(ENV, H1, 'nonsense'), await venueInFreeMonth(ENV, H1, null)];
  NOWMS = Date.parse(T10);
  fr.push(await venueInFreeMonth(ENV, H1, 'nonsense'), await venueInFreeMonth(ENV, H1, null), await venueInFreeMonth(ENV, H1, OPEN));
  show('an opening time in the future or unreadable is judged on now, as before', JSON.stringify(fr) === '[true,true,true,false,false,true]', JSON.stringify(fr));
  show('paper sheets: a room in its free month at the open keeps a trivia sheet per player all night', (await paperCap(ENV, { venue_id: H1, plan_cap_at_start: 40, opened_at: OPEN }, 'trivia')) === 40 &&
    (await paperCap(ENV, { venue_id: H1, plan_cap_at_start: 40, opened_at: T845 }, 'trivia')) === 10);
  NOWMS = NOW0;

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); bad++; print('FAILED ' + bad + ' of ' + ran); });
