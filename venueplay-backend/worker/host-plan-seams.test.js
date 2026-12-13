/* THE HOST PLAN'S SEAMS, RUN AND NOT WORD-SEARCHED (rehearsal/host-plan-all, 30 Nov 2026).

   Five branches built the host plan separately (sign-up, next + fix, bill ahead 1-3, manual billing, locks + plan_on).
   Each has its own suite; this one runs the places where they meet, on the REAL shipped Workers, both at once:
   the game Worker (tools/rig-game-worker.js, via host-plan-lock.test.js's own harness) and the billing Worker
   (tools/rig-billing-worker.js, via host-plan-next.test.js's own harness), each in its own JavaScriptCore realm so the
   two Workers never share a global. Both fakes hand back ONLY the columns a host plan read selects.

     a. THE TABLE: every host state (active / paused / pending / ended) x plan_on x link active / ended x the venue has
        its own founding id or not x the host has a login or not (64 rows). For each: does the venue lock hold the
        venue's own login out of trivia (game /host/game AND the console's /host/hosted-by), does the account page say
        the host pays (/account/summary host_plan_line), can HQ Record a bill (bill-preview then bill-record). The rules:
        nobody says "the host pays" or holds a venue unless HQ can bill it; an active billed host with a login is held
        and named; with no login it is named and not held (VPH_LOCK_WITHOUT_LOGIN); NO other row differs: a PENDING
        host can neither be billed nor have hand billing switched on (queue/host-plan-fixes, the seam finding closed)
     b. the catch-up line with the hand-billing switch off then on: preview works, Record refused while off, the same
        figure recorded once it is on
     c. void then re-bill: a month not started is voided and recorded again; a started month voided is named as missed
        with its money on the next bill, never charged twice
     d. sign-up makes a host with plan_on never true (the real vhsMakeHost), host-save cannot turn it on, HQ's switch
        and Record are refused while it is pending, and once HQ makes it Live the switch turns it on and Record works
     e. HQ > Hosts loads once with every button (hand billing, Record a bill, Void with reason, Give access, Take off
        the plan) and every value from the database escaped; the file writes HTML only through listHtml

   Run from the repo root:  jsc venueplay-backend/worker/host-plan-seams.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function prefix(f) { var s = readFile(f); var i = s.indexOf('\n(async function () {'); if (i < 0) throw new Error('no harness in ' + f); return s.slice(0, i); }

var A = $262.createRealm(), G = $262.createRealm();
A.evalScript(prefix('venueplay-backend/worker/host-plan-next.test.js'));
G.evalScript(prefix('venueplay-backend/worker/host-plan-lock.test.js'));
var a = A.global, g = G.global;
/* The billing fake hands back whole rows; PostgREST hands back only the selected columns. Model that for the host
   plan tables (as the lock suite does), so a column a read forgets to select reads as missing. */
A.evalScript([
  'var __seamUnder = globalThis.fetch;',
  'globalThis.fetch = function (url, opts) {',
  '  var u = String(url), sel = /\\/rest\\/v1\\/(vp_host_[a-z_]+)\\?[^#]*?[?&]?select=([a-z_,]+)/.exec(u);',
  '  var m = (opts && opts.method) || "GET";',
  '  if (m === "POST" && /\\/rest\\/v1\\/vp_host_accounts$/.test(u)) {',
  '    var o = JSON.parse(opts.body); if (!("plan_on" in o)) o.plan_on = false; if (!("billing_mode" in o)) o.billing_mode = "manual";',
  '    if (!o.id) o.id = "36000000-0000-4000-8000-9" + ("00000000000" + (DB.vp_host_accounts.length + 1)).slice(-11);',
  '    opts = Object.assign({}, opts, { body: JSON.stringify(o) });',
  '  }',
  '  if (!sel || m !== "GET" || sel[2] === "*") return __seamUnder(url, opts);',
  '  var keep = sel[2].split(",");',
  '  return __seamUnder(url, opts).then(function (r) { return r.json().then(function (rows) {',
  '    var out = Array.isArray(rows) ? rows.map(function (row) { var o = {}; keep.forEach(function (k) { if (k in row) o[k] = row[k]; }); return o; }) : rows;',
  '    return RS(r.status, out); }); });',
  '};'].join('\n'));

var GAME_SRC = readFile('venueplay-backend/worker/venueplay-game.js');
var API_SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HOLD = /\nconst HOST_PLAN_HOLD_MSG = '([^'\n]+)';\n/.exec(GAME_SRC)[1];
var V3 = a.V3, HA = a.HA, ADMIN = a.ADMIN, V3OWNER = a.U(15), HLOGIN = a.U(16);

/* ---- one host state, set up the same way on both Workers ---- */
function apiState(st) {
  a.world();
  var h = a.DB.vp_host_accounts[0];   // HA, Quiz Co A
  h.status = st.status; h.plan_on = st.plan_on; h.auth_user_id = st.login ? HLOGIN : null;
  a.DB.vp_host_venues = [{ id: a.U(303), host_id: HA, venue_id: V3, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null,
    status: st.link, started_at: '2026-11-03T00:00:00Z' }];
  a.DB.vp_venues[2].founding_id = st.founding ? 'f-9' : null;
  a.DB.vp_venue_staff.push({ id: 's3', venue_id: V3, auth_user_id: V3OWNER, role: 'owner' });
  a.LOG = [];
}
function gameState(st) {
  g.reset(); g.ENV.VPH_HOST_PLAN = '1';
  g.DB.vp_host_accounts = [{ id: g.HOSTID, auth_user_id: st.login ? g.HOSTLOGIN : null, status: st.status, plan_on: st.plan_on }];
  g.DB.vp_host_venues = [{ id: 'l1', host_id: g.HOSTID, venue_id: g.VENUE, games: ['trivia'], status: st.link }];
  g.DB.vp_venues[0].founding_id = st.founding ? 'f-9' : null; g.DB.vp_venues[0].group_id = null;
}
async function summary(who) {
  var res = await a._d.fetch(a.req('/account/summary', {}, { Authorization: 'Bearer ' + who }), a.ENV);
  var p = null; try { p = JSON.parse(res.body); } catch (e) { p = {}; }
  return { status: res.status, body: p || {} };
}
async function previewAndRecord(hostId, ps, pe, ref) {
  var pv = await a.call('/admin/host-plan/bill-preview', { host_id: hostId, period_start: ps, period_end: pe }, ADMIN);
  var amt = pv.status === 200 ? pv.body.total_cents : 1;
  var rc = await a.call('/admin/host-plan/bill-record', { host_id: hostId, period_start: ps, period_end: pe, amount_cents: amt, reference: ref || '' }, ADMIN);
  return { pv: pv, rc: rc };
}
function hostedBy() {
  return g.call(function (rq, env, j) { return g.handleHostedBy({ method: 'GET', url: 'https://game.test/host/hosted-by?venue_id=' + g.VENUE, headers: { get: function () { return ''; } } }, env, j); }, {});
}

(async function () {
  print('\na. THE TABLE: lock, account line and Record a bill agree, across 64 host states');
  var rows = [], open = [];
  var STATUSES = ['active', 'paused', 'pending', 'ended'];
  for (var si = 0; si < 4; si++) for (var pi = 0; pi < 2; pi++) for (var li = 0; li < 2; li++) for (var fi = 0; fi < 2; fi++) for (var gi = 0; gi < 2; gi++) {
    var st = { status: STATUSES[si], plan_on: pi === 0, link: li === 0 ? 'active' : 'ended', founding: fi === 1, login: gi === 0 };
    gameState(st);
    var start = await g.trivia();
    var lock = start.status === 403 && start.body.code === 'host_plan_game';
    gameState(st);
    var hb = await hostedBy();
    var grey = !!(hb.body && hb.body.held && hb.body.held.trivia);
    apiState(st);
    var s = await summary(V3OWNER);
    var line = typeof s.body.host_plan_line === 'string' && s.body.host_plan_line.length > 0;
    apiState(st);
    var rec = (await previewAndRecord(HA, '2026-12-01', '2027-01-01')).rc.status === 200;
    rows.push({ st: st, lock: lock, grey: grey, line: line, rec: rec });
  }
  function yn(b) { return b ? 'yes' : ' - '; }
  print('  status   plan_on link    own-acct login | lock grey line record');
  rows.forEach(function (r) {
    var s = r.st;
    print('  ' + (s.status + '       ').slice(0, 8) + ' ' + (String(s.plan_on) + '     ').slice(0, 7) + ' ' + (s.link + '   ').slice(0, 7) + ' ' + (s.founding ? 'yes' : 'no ') + '      ' + (s.login ? 'yes' : 'no ') + '   | '
      + yn(r.lock) + '  ' + yn(r.grey) + '  ' + yn(r.line) + '  ' + yn(r.rec));
  });
  check('the console\'s greying and the game start agree in every row (one lock function)', rows.every(function (r) { return r.lock === r.grey; }),
    rows.filter(function (r) { return r.lock !== r.grey; }).map(function (r) { return r.st; }));
  check('nobody says "the host pays for it" unless HQ can record a bill for that host and venue', rows.every(function (r) { return !r.line || r.rec; }),
    rows.filter(function (r) { return r.line && !r.rec; }).map(function (r) { return r.st; }));
  check('the lock never holds a venue HQ cannot bill the host for', rows.every(function (r) { return !r.lock || r.rec; }),
    rows.filter(function (r) { return r.lock && !r.rec; }).map(function (r) { return r.st; }));
  check('an ACTIVE host HQ can bill, with a login: held, greyed and named on the account page', rows.every(function (r) {
    return !(r.rec && r.st.status === 'active' && r.st.login) || (r.lock && r.grey && r.line); }));
  check('an ACTIVE host HQ can bill, with NO login: named, but the venue\'s own login runs the games (VPH_LOCK_WITHOUT_LOGIN false)', rows.every(function (r) {
    return !(r.rec && r.st.status === 'active' && !r.st.login) || (!r.lock && r.line); }));
  check('Record a bill only for plan_on true, a live link and a venue with no account of its own', rows.every(function (r) {
    return !r.rec || (r.st.plan_on && r.st.link === 'active' && !r.st.founding); }));
  open = rows.filter(function (r) { return r.rec && !(r.lock && r.line) && !(r.st.status === 'active' && !r.st.login); });
  check('the four agree in EVERY row: no row is billable without being held and named (or named, with no login)',
    open.length === 0, open.map(function (r) { return r.st; }));
  check('a PENDING host is never billable, held or named in any of its 16 rows (even with hand billing on)', rows.filter(function (r) { return r.st.status === 'pending'; })
    .every(function (r) { return !r.rec && !r.lock && !r.grey && !r.line; }), rows.filter(function (r) { return r.st.status === 'pending' && (r.rec || r.lock || r.line); }).map(function (r) { return r.st; }));
  check('...and the billable rows are exactly the 2 ACTIVE + hand billing on + live link + no own account rows', rows.filter(function (r) { return r.rec; }).length === 2 &&
    rows.filter(function (r) { return r.rec; }).every(function (r) { return r.st.status === 'active'; }), rows.filter(function (r) { return r.rec; }).map(function (r) { return r.st; }));
  print('  ' + open.length + ' row(s) disagree. A PENDING host: Record a bill, the preview and the hand-billing switch (on) all say');
  print('  "This host is still setting up: make them Live first." (409); the lock and the account line need active too.');

  print('\nb. THE CATCH-UP LINE WITH THE HAND-BILLING SWITCH OFF, THEN ON');
  a.world();
  a.DB.vp_host_venues = [{ id: a.U(301), host_id: HA, venue_id: a.V1, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' }];
  a.onDay('2026-11-20'); var dec = await previewAndRecord(HA, '2026-12-01', '2027-01-01', 'INV-DEC');
  a.onDay('2026-12-05'); var jan = await previewAndRecord(HA, '2027-01-01', '2027-02-01', 'INV-JAN');
  check('December and January recorded ahead ($15.00 each: 6 teams)', dec.rc.status === 200 && jan.rc.status === 200 && dec.pv.body.total_cents === 1500 && jan.pv.body.total_cents === 1500, [dec.rc.body, jan.rc.body]);
  /* V3 goes on the plan through HQ's own Add venue (venue-link), so the count at link is kept as the Worker keeps it. */
  a.onDay('2026-12-10');
  var lk = await a.call('/admin/host-plan/venue-link', { host_id: HA, venue_id: V3, games: ['trivia'], team_count: 6 }, ADMIN);
  var l3 = a.DB.vp_host_venues.filter(function (l) { return l.venue_id === V3; })[0];
  if (l3) l3.started_at = '2026-12-10T03:00:00Z';   // the fake's insert stamps the real clock; the Worker's day is 10 Dec
  check('V3 (6 teams) linked on 10 Dec through venue-link', lk.status === 200 && !!l3, lk.body);
  a.onDay('2027-01-05');
  var off = await a.call('/admin/host-plan/manual-billing', { host_id: HA, on: false }, ADMIN);
  check('HQ turns hand billing off with its own switch', off.status === 200 && off.body.plan_on === false && a.DB.vp_host_accounts[0].plan_on === false, off.body);
  var pvOff = await a.call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  var part = (pvOff.body.part_month || []).map(function (x) { return x.amount_cents; }).sort(function (x, y) { return x - y; });
  check('switch off: the preview still works and carries the catch-up line ($55.65: V1 February $15.00, V3 February $15.00, plus V3 10 to 31 Dec $10.65 and V3 January $15.00)',
    pvOff.status === 200 && pvOff.body.plan_on === false && pvOff.body.total_cents === 5565 && part.join() === '1065,1500', pvOff.body);
  var rcOff = await a.call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 5565 }, ADMIN);
  check('switch off: Record a bill refused in plain words, nothing recorded', rcOff.status === 409 && /Hand billing is off/.test(rcOff.body.error) && a.DB.vp_host_bills.length === 2, rcOff.body);
  var on = await a.call('/admin/host-plan/manual-billing', { host_id: HA, on: true }, ADMIN);
  var rcOn = await a.call('/admin/host-plan/bill-record', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01', amount_cents: 5565 }, ADMIN);
  check('switch on again: the SAME figure records once, the catch-up days with it', on.status === 200 && rcOn.status === 200 && a.DB.vp_host_bills.length === 3 && a.DB.vp_host_bills[2].amount_cents === 5565, rcOn.body);
  var evs = a.DB.vp_host_events.filter(function (e) { return e.action === 'host_manual_billing'; });
  check('two switch audit rows (off, on), no name, email or mobile in them', evs.length === 2 && evs.every(function (e) { return JSON.stringify(e.detail || {}).indexOf('Quiz Co') < 0 && JSON.stringify(e.detail || {}).indexOf('@') < 0; }), evs);
  a.onDay('2027-02-05');
  var mar = await a.call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-03-01', period_end: '2027-04-01' }, ADMIN);
  check('March after that: the month only, no catch-up again (no day charged twice)', mar.status === 200 && mar.body.total_cents === 3000 && (mar.body.part_month || []).length === 0, mar.body);

  print('\nc. VOID, THEN BILL AGAIN');
  a.world();
  a.DB.vp_host_venues = [{ id: a.U(301), host_id: HA, venue_id: a.V1, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' }];
  a.onDay('2026-11-20');
  var d1 = await previewAndRecord(HA, '2026-12-01', '2027-01-01', 'INV-1');
  var bid = a.DB.vp_host_bills[0] && a.DB.vp_host_bills[0].id;
  var v1 = await a.call('/admin/host-plan/bill-status', { bill_id: bid, status: 'void', reason: 'wrong <b>count</b>' }, ADMIN);
  check('a month not started yet: voided with its reason', d1.rc.status === 200 && v1.status === 200 && a.DB.vp_host_bills[0].status === 'void', v1.body);
  var d2 = await previewAndRecord(HA, '2026-12-01', '2027-01-01', 'INV-2');
  check('...and recorded again for the same month, the same $15.00, one live bill', d2.rc.status === 200 && d2.pv.body.total_cents === 1500 &&
    a.DB.vp_host_bills.filter(function (b) { return b.status !== 'void'; }).length === 1, d2.rc.body);
  a.onDay('2026-12-05');
  var j1 = await previewAndRecord(HA, '2027-01-01', '2027-02-01', 'INV-3');
  a.onDay('2027-01-04');   // 13 Dec 2026: a period can still be billed 2 days after it starts; on the 4th January is past that
  var jb = a.DB.vp_host_bills.filter(function (b) { return b.period_start === '2027-01-01'; })[0];
  var v2 = await a.call('/admin/host-plan/bill-status', { bill_id: jb && jb.id, status: 'void', reason: 'host left for the month' }, ADMIN);
  var feb = await a.call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-02-01', period_end: '2027-03-01' }, ADMIN);
  check('January voided after it started: February\'s preview names it as missed, with its money, and does not charge it',
    j1.rc.status === 200 && v2.status === 200 && feb.status === 200 && feb.body.total_cents === 1500 && feb.body.missed && feb.body.missed.amount_cents === 1500 &&
    /January 2027/.test(feb.body.missed.words) && /voided/.test(feb.body.missed.words), feb.body);
  var janAgain = await a.call('/admin/host-plan/bill-preview', { host_id: HA, period_start: '2027-01-01', period_end: '2027-02-01' }, ADMIN);
  check('...and the voided started month cannot be billed again', janAgain.status === 409, janAgain.body);
  var list = await a.call('/admin/host-plan/list', {}, ADMIN);
  var hb2 = (list.body.hosts || []).filter(function (h) { return h.id === HA; })[0];
  var voids = (hb2 && hb2.bills || []).filter(function (b) { return b.status === 'void'; });
  check('HQ\'s list gives both void bills their reasons', voids.length === 2 && voids.every(function (b) { return !!b.void_reason; }), voids);

  print('\nd. SIGN-UP MAKES A HOST WITH HAND BILLING OFF; ONLY HQ\'S SWITCH TURNS IT ON');
  a.world();
  var SIGNUP = a.U(40);
  var made = await a.vhsMakeHost(a.ENV, SIGNUP, { b: 'Rock Trivia', nm: 'Sam Host', e: 'sam@rocktrivia.example', m: '61412345678', s: 'hosts' });
  var row = a.DB.vp_host_accounts.filter(function (h) { return h.auth_user_id === SIGNUP; })[0];
  check('the real vhsMakeHost makes a PENDING host whose plan_on is false (235\'s default; the insert never names it)', made.ok && made.created && row && row.status === 'pending' && row.plan_on === false, [made, row]);
  var ins = /async function vhsMakeHost\([\s\S]*?\n\}\n/.exec(API_SRC)[0];
  check('...the sign-up insert body names no plan_on, no billing_mode, and status only as pending', !/plan_on|billing_mode/.test(ins) && /status: 'pending'/.test(ins) && !/status: 'active'/.test(ins));
  var hs = await a.call('/admin/host-plan/host-save', { id: row.id, plan_on: true }, ADMIN);
  check('host-save cannot turn hand billing on (one door)', hs.status === 400 && row.plan_on === false, hs.body);
  a.DB.vp_host_venues.push({ id: a.U(309), host_id: row.id, venue_id: V3, games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z' });
  var r1 = await previewAndRecord(row.id, '2026-12-01', '2027-01-01');
  var sw0 = await a.call('/admin/host-plan/manual-billing', { host_id: row.id, on: true }, ADMIN);
  check('while the new host is PENDING: no preview, no Record a bill, and HQ\'s switch will not turn hand billing on (409, plain words)',
    r1.pv.status === 409 && r1.rc.status === 409 && /^This host is still setting up: make them Live first\./.test(r1.rc.body.error) &&
    sw0.status === 409 && sw0.body.error === 'This host is still setting up: make them Live first. Nothing was changed.' && row.plan_on === false && a.DB.vp_host_bills.length === 0, [r1.rc.body, sw0.body]);
  var act0 = await a.call('/admin/host-plan/host-save', { id: row.id, status: 'active' }, ADMIN);
  /* 13 Dec 2026, THE FREE FIRST MONTH: never switched on, the host is previewed as if its plan started today (20 Nov): free
     to the end of 19 Dec, so its first bill runs from its bill day, 20 December to 19 January. */
  var r1b = await previewAndRecord(row.id, '2026-12-20', '2027-01-20');
  check('HQ makes the host Live: the preview works, Record is still refused until hand billing is on', act0.status === 200 && row.status === 'active' &&
    r1b.pv.status === 200 && r1b.rc.status === 409 && /Hand billing is off/.test(r1b.rc.body.error) && a.DB.vp_host_bills.length === 0, [act0.body, r1b.rc.body]);
  var sw = await a.call('/admin/host-plan/manual-billing', { host_id: row.id, on: true }, ADMIN);
  var r2dec = await previewAndRecord(row.id, '2026-12-01', '2027-01-01');
  var r2 = await previewAndRecord(row.id, '2026-12-20', '2027-01-20');
  check('HQ\'s switch on (host Live): its plan starts today, December (inside the free month) is refused, and the first bill from its bill day records ($10.00, 4 teams)',
    sw.status === 200 && r2dec.pv.status === 400 && r2dec.rc.status === 400 && r2.rc.status === 200 && r2.pv.body.total_cents === 1000 && r2.pv.body.bill_day === 20 && a.DB.vp_host_bills.length === 1, [sw.body, r2dec.rc.body, r2.rc.body]);
  check('the host\'s own page says hand billing is on only after the switch', (await a.call('/host-plan/me', {}, SIGNUP)).body.host.plan_on === true);

  print('\ne. HQ > HOSTS LOADS ONCE WITH EVERY NEW BUTTON, EVERY VALUE ESCAPED');
  a.world();
  var evil = '<img src=x onerror=alert(1)>"\'&';
  a.DB.vp_host_accounts[0].trading_name = evil; a.DB.vp_host_accounts[0].contact_name = evil;
  a.DB.vp_venues[0].name = evil;
  a.onDay('2026-11-20'); await previewAndRecord(HA, '2026-12-01', '2027-01-01', evil);
  await a.call('/admin/host-plan/bill-status', { bill_id: a.DB.vp_host_bills[0].id, status: 'void', reason: evil }, ADMIN);
  await previewAndRecord(HA, '2026-12-01', '2027-01-01', 'INV-ok');
  A.evalScript([
    'var ELS = {}, CUR = ADMIN, LISTS = 0;',
    'globalThis.document = { readyState: "complete", getElementById: function (id) { return ELS[id] || null; }, querySelector: function () { return null; } };',
    'globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: CUR } } }); } } }; } };',
    'globalThis.VP_HOSTS_API = "https://hq.example";',
    'var __hqUnder = globalThis.fetch;',
    'globalThis.fetch = function (url, opts) { var u = String(url); if (u.indexOf("https://hq.example/") !== 0) return __hqUnder(url, opts);',
    '  if (u === "https://hq.example/admin/host-plan/list") LISTS++;',
    '  var h = (opts && opts.headers) || {};',
    '  return _d.fetch(req(u.slice("https://hq.example".length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {',
    '    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } }; }); };',
    '(0, eval)(readFile("venueplay/app/vp-hosts-hq.js"));',
    'ELS.vphTab = { hidden: true }; ELS.vphBody = { innerHTML: "" };'].join('\n'));
  var ld = await a.VPHostsHQ.load();
  var html = a.ELS.vphBody.innerHTML;
  check('one load = one list call, the tab shows', ld.ok === true && a.LISTS === 1 && a.ELS.vphTab.hidden === false, [ld.ok, a.LISTS]);
  check('every new button is there: hand billing switch, Record a bill, Void, Give access, Take off the plan (venue-end)',
    /data-vph-act="plan"[^>]*>Turn hand billing off</.test(html) && /data-vph-act="record"[^>]*>Record a bill</.test(html) &&
    /data-vph-act="bstatus"[^>]*data-to="void">Void</.test(html) && /data-vph-act="access"[^>]*>Give access</.test(html) && /data-vph-act="end"[^>]*>Take off the plan</.test(html), html.slice(0, 300));
  check('no raw markup from the database anywhere (host, contact, venue, reference, void reason)', html.indexOf('<img') < 0 && html.indexOf('onerror=alert(1)>') < 0, html.slice(0, 400));
  var escd = '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;';
  /* The Worker's vphText already drops < and > from a reference and a void reason; what is left is still escaped. */
  var stripped = 'img src=x onerror=alert(1)&quot;&#39;&amp;';
  check('...each drawn escaped: the name and contact, the venue; the reference and "voided: {reason}" (markup dropped by the Worker, quotes escaped)',
    html.split(escd).length - 1 >= 3 && html.indexOf('voided: ' + stripped) >= 0 && html.indexOf(' · ' + stripped + ' · voided') >= 0, html.slice(html.indexOf('void') - 200, html.indexOf('void') + 200));
  var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
  var sinks = HQSRC.match(/\.innerHTML\s*=[^;]*/g) || [];
  check('the file writes HTML in exactly two places: its own fixed pane, and listHtml (whose values go through esc)',
    sinks.length === 2 && /innerHTML = "<style>/.test(sinks[0]) && /innerHTML = listHtml\(S\.data\)/.test(sinks[1]) && !/insertAdjacentHTML|outerHTML|document\.write/.test(HQSRC), sinks);
  var T = a.VPHostsHQ._t;
  check('the preview words HQ sees as a message are escaped too (a venue name in a part-month line)', (function () {
    T.S.msg[HA] = { text: T.previewWords({ teams: 1, venues: [1], month_cents: 250, rate_cents: 250, total_cents: 250, plan_on: true, part_month: [{ name: evil, from: '2026-12-29', days: 3, of_days: 31, team_count: 1, amount_cents: 24 }] }), bad: false };
    var h2 = T.listHtml(a.VPHostsHQ._t.S.data); return h2.indexOf('<img') < 0 && h2.indexOf(escd + ' 29 to 31 December 2026, 1 team, 3 of 31 days') >= 0; })());

  /* f. EVERY QUESTION ON THE PAGE (queue/host-plan-fixes): HQ > Hosts never calls the browser's own confirm(), prompt()
     or alert() (a native dialog stops the page; a kiosk browser answers it no without a word). Read with comments taken
     out, the way the gate's own line reads every page; then the click flows run against the real Worker. */
  print('\nf. HQ > HOSTS ASKS ON THE PAGE (vpAsk / vpAskText), NEVER WITH A NATIVE DIALOG');
  var code = HQSRC.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[\s;{}()])\/\/[^\n]*/g, '$1');
  var nat = code.match(/(^|[^\w$])(confirm|prompt|alert)\s*\(|\[\s*['"](confirm|prompt|alert)['"]\s*\]/g) || [];
  check('vp-hosts-hq.js calls no confirm(), prompt() or alert() (bare, root., window. or by name), and asks with vpAsk / vpAskText',
    nat.length === 0 && /root\.vpAsk\(m\)/.test(code) && /root\.vpAskText\(m, v\)/.test(code), nat);
  var HQHTML = readFile('venueplay/app/hq.html');
  check('hq.html loads /app/vp-ask.js before vp-hosts-hq.js', HQHTML.indexOf('<script src="/app/vp-ask.js"></script>') >= 0 &&
    HQHTML.indexOf('<script src="/app/vp-ask.js"></script>') < HQHTML.indexOf('<script src="vp-hosts-hq.js"></script>'));
  function hqBtn(attrs) {
    var row = { getAttribute: function (k) { return k === 'data-vph-host' ? HA : null; } };
    var b = { id: '', getAttribute: function (k) { return k in attrs ? attrs[k] : null; }, closest: function (sel) { return sel === 'button' ? b : row; } };
    return { target: b };
  }
  a.world();
  a.DB.vp_host_venues = [{ id: a.U(301), host_id: HA, venue_id: a.V1, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' }];
  a.onDay('2026-11-20');
  await previewAndRecord(HA, '2026-12-01', '2027-01-01', 'INV-F');
  var FB = a.DB.vp_host_bills[0];
  a.confirm = a.prompt = a.alert = function () { throw new Error('a native browser dialog was called'); };
  delete a.vpAsk; delete a.vpAskText;
  a.FORM = { 'data-vph-ps': '2026-12-01', 'data-vph-pe': '2027-01-01', 'data-vph-amt': '15.00', 'data-vph-ref': 'X' };
  A.evalScript('document.querySelector = function (sel) { var m = /^\\[([a-z\\-]+)="/.exec(sel); return m && m[1] in FORM ? { value: FORM[m[1]] } : null; };');
  await a.VPHostsHQ.load();
  var evN = a.DB.vp_host_events.length, planWas = a.DB.vp_host_accounts[0].plan_on;
  var noHelper = [];
  noHelper.push(await T.onClick(hqBtn({ 'data-vph-act': 'plan', 'data-on': planWas ? '0' : '1', 'data-name': 'Quiz Co A' })));
  noHelper.push(await T.onClick(hqBtn({ 'data-vph-act': 'end', 'data-link': a.U(301), 'data-name': 'V1' })));
  noHelper.push(await T.onClick(hqBtn({ 'data-vph-act': 'bstatus', 'data-bill': FB.id, 'data-to': 'void' })));
  noHelper.push(await T.onClick(hqBtn({ 'data-vph-act': 'record', 'data-host': HA })));
  check('no vp-ask.js on the page: every asking button (hand billing, Take off the plan, Void, Record) answers no and sends nothing',
    noHelper.every(function (x) { return x === undefined; }) && a.DB.vp_host_events.length === evN && a.DB.vp_host_accounts[0].plan_on === planWas &&
    a.DB.vp_host_venues[0].status === 'active' && FB.status === 'recorded' && a.DB.vp_host_bills.length === 1, [noHelper, a.DB.vp_host_events.length - evN]);
  A.evalScript('var ASKS = [], ANS = [];' +
    'globalThis.vpAsk = function (m) { ASKS.push(["ask", m]); var y = ANS.length ? ANS.shift() : true; return new Promise(function (res) { setTimeout(function () { res(y); }, 0); }); };' +
    'globalThis.vpAskText = function (m, v) { ASKS.push(["text", m, v]); var y = ANS.length ? ANS.shift() : null; return new Promise(function (res) { setTimeout(function () { res(y); }, 0); }); };');
  a.ANS = [false];
  await T.onClick(hqBtn({ 'data-vph-act': 'plan', 'data-on': '0', 'data-name': 'Quiz Co A' }));
  check('hand billing: asked on the page in the same words; Cancel changes nothing',
    a.ASKS.length === 1 && a.ASKS[0][1] === T.billingAskWords('Quiz Co A', false) && a.DB.vp_host_accounts[0].plan_on === true && a.DB.vp_host_events.length === evN, a.ASKS);
  a.ASKS.length = 0; a.ANS = [true];
  await T.onClick(hqBtn({ 'data-vph-act': 'plan', 'data-on': '0', 'data-name': 'Quiz Co A' }));
  check('...OK turns it off through the real Worker, after the answer (async), and the tab says so', a.DB.vp_host_accounts[0].plan_on === false && /Hand billing is off for this host\./.test(T.S.msg[HA].text), T.S.msg[HA]);
  await a.call('/admin/host-plan/manual-billing', { host_id: HA, on: true }, ADMIN);
  a.onDay('2026-12-05');
  await a.VPHostsHQ.load();
  a.ASKS.length = 0; a.ANS = [true, null];
  await T.onClick(hqBtn({ 'data-vph-act': 'bstatus', 'data-bill': FB.id, 'data-to': 'void' }));
  a.ASKS.length = 0; a.ANS = [true, '   '];
  await T.onClick(hqBtn({ 'data-vph-act': 'bstatus', 'data-bill': FB.id, 'data-to': 'void' }));
  check('Void: Cancel on the reason, or a reason of only spaces, voids nothing', FB.status === 'recorded' && a.ASKS.length === 2, [FB.status, a.ASKS]);
  a.ASKS.length = 0; a.ANS = [true, '  wrong count  '];
  await T.onClick(hqBtn({ 'data-vph-act': 'bstatus', 'data-bill': FB.id, 'data-to': 'void' }));
  check('Void of a started month: the warning, then the reason, both on the page in the same words; the bill is void with the reason trimmed',
    a.ASKS.length === 2 && a.ASKS[0][0] === 'ask' && a.ASKS[0][1] === 'Voiding this bill means December 2026 cannot be billed again. $15.00 will not be charged. Continue?' &&
    a.ASKS[1][0] === 'text' && a.ASKS[1][1] === 'Void this bill? It stays on record as void and cannot be undone. Say why:' && a.ASKS[1][2] === '' &&
    FB.status === 'void' && a.DB.vp_host_events.some(function (e) { return e.action === 'host_bill_void' && e.detail && e.detail.reason === 'wrong count'; }), [a.ASKS, FB.status]);
  a.onDay('2026-12-20');
  a.FORM['data-vph-ps'] = '2027-01-01'; a.FORM['data-vph-pe'] = '2027-02-01';
  a.ASKS.length = 0; a.ANS = [true];
  await T.onClick(hqBtn({ 'data-vph-act': 'record', 'data-host': HA }));
  var janB = a.DB.vp_host_bills.filter(function (b) { return b.period_start === '2027-01-01'; });
  check('Record a bill: asked on the page with the amount and period; OK records it once', a.ASKS.length === 1 &&
    a.ASKS[0][1].indexOf('Record a bill of $15.00 for 2027-01-01 to 2027-02-01? Nothing is charged or sent.') === 0 && janB.length === 1 && /Recorded \$15\.00/.test(T.S.msg[HA].text), [a.ASKS, T.S.msg[HA]]);
  a.ASKS.length = 0; a.ANS = [false];
  await T.onClick(hqBtn({ 'data-vph-act': 'end', 'data-link': a.U(301), 'data-name': 'V1' }));
  var endNo = a.DB.vp_host_venues[0].status;
  a.ASKS.length = 0; a.ANS = [true];
  await T.onClick(hqBtn({ 'data-vph-act': 'end', 'data-link': a.U(301), 'data-name': 'V1' }));
  check('Take off the plan: asked on the page; Cancel leaves the venue on, OK takes it off', endNo === 'active' && a.ASKS.length === 1 &&
    a.ASKS[0][1] === 'Take V1 off this host\'s plan? Their access there goes too. The pub is told it can carry on with venueplay itself.' && a.DB.vp_host_venues[0].status === 'ended', [endNo, a.ASKS]);

  print('\n' + (bad ? bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('FAIL the suite threw: ' + (e && e.stack || e)); });
