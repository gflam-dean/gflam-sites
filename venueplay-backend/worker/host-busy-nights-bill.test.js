/* HOST PLAN BUSY NIGHTS ON THE HOST'S BILL, THE BILLING WORKER (main 1179 (e)). builds/row-host-busy-nights-7dec.md.

   Runs the REAL billing Worker (tools/rig-billing-worker.js: a fake PostgREST that refuses a column migration 235 does not
   make, a fake Stripe that only records) through its REAL router, with VPH_HOST_PLAN on unless a check says off, and HQ's
   real vp-hosts-hq.js for the words. The busy-night rows are the shape venueplay-backend/worker/host-busy-nights.test.js
   pins on the game Worker (action host_busy_night; detail key, link_id, session_id, night, venue_name, players_over,
   rate_cents, amount_cents, plan_teams).
     1. no busy nights: the bill is byte for byte as before (no new keys, same total)
     2. one busy night: one line on the HOST's bill at N x $2, in the total HQ must type, stored on the bill, never again
     3. two venues, one night: two lines, both on the host; another host's nights never on this bill
     4. a void bill frees its lines, once; a venue taken off mid-month: its earlier night still billed, once
     5. the month boundary: 31 Dec and 1 Jan on the next bill, each once
     6. the catch-up walk is not stopped by a busy-night line (no lost days)
     7. never Stripe; hand billing off records nothing; switch off is the unknown route
     8. (review M1, 7 Dec) ONE line per venue per month of nights, not one per night; a night closed after its month was
        billed is a top-up line, once; the bill always fits migration 235's REAL length(venues::text) limit (read from
        the migration): 60 venues with 31 busy nights each records, and lines that do not fit go on the next bill
     9. (review S1) a host with 1,200 earlier rows: its new night is still billed (the read pages); a failed page is a 503;
        a night older than the 13-month window is left off (never billed twice)

   Run from the repo root:  jsc venueplay-backend/worker/host-busy-nights-bill.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };

/* The database's own rules the rig does not model, for the host tables: return=representation on PATCH and the one live
   bill per (host, period_start) index of 235. Every request is logged. */
var LOG = [];
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t === 'vp_host_bills' && method === 'POST') {
    var o = JSON.parse(opts.body);
    /* 235's vp_host_bills_shape: length(venues::text) <= LIMIT, on the text Postgres makes of the jsonb (pgText). */
    if (pgText(o.venues).length > VENUES_LIMIT) return RS(400, { code: '23514', message: 'new row for relation "vp_host_bills" violates check constraint "vp_host_bills_shape"' });
    if (tbl(t).some(function (r) { return r.host_id === o.host_id && r.period_start === o.period_start && r.status !== 'void'; })) return RS(409, { code: '23505', message: 'duplicate key' });
  }
  if (t && /^vp_host_/.test(t) && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && /^vp_host_/.test(t) && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

/* THE REAL LIMIT, read from migration 235 itself (not copied), and the text Postgres makes of a jsonb value: keys in its
   own order (shorter first, then bytewise), ', ' between items and ': ' after a key. Written here, apart from the Worker's
   own counter, so the Worker is held to the database's rule, not to itself. */
var SQL235 = readFile('venueplay-backend/supabase/venueplay-235-host-plan.sql');
var LIM_M = /and jsonb_typeof\(venues\) = 'array' and length\(venues::text\) <= (\d+)\n/.exec(SQL235);
var VENUES_LIMIT = LIM_M ? +LIM_M[1] : -1;
function pgText(v) {
  if (Array.isArray(v)) return '[' + v.map(pgText).join(', ') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(function (k) { return v[k] !== undefined; })
    .sort(function (a, b) { return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); })
    .map(function (k) { return JSON.stringify(k) + ': ' + pgText(v[k]); }).join(', ') + '}';
  return JSON.stringify(v);
}
function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11);
var V1 = U(101), V2 = U(102), V3 = U(103);
var HA = U(201), HB = U(202), LA1 = U(301), LA2 = U(302), LB1 = U(303), LA3 = U(304);
function onDay(d) { var t = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t; }; }
function world() {
  onDay('2026-11-20');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = [];
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, status: 'active' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, status: 'active' },
    { id: V3, name: 'Shell Arms Three', founding_id: null, group_id: null, status: 'active' }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LA2, host_id: HA, venue_id: V2, games: ['trivia'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LB1, host_id: HB, venue_id: V3, games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_admin_audit = [];
  /* The link rows, so the catch-up counts at link are found (vphLinkCounts). */
  DB.vp_host_events = [LA1, LA2, LB1].map(function (id, i) {
    var l = DB.vp_host_venues[i];
    return { id: U(900 + i), host_id: l.host_id, venue_id: l.venue_id, action: 'host_venue_linked', detail: { link_id: id, row: { team_count: l.team_count } }, at: l.started_at };
  });
  /* When the plan started (13 Dec 2026, the free month): every host switched on started on 1 Sep 2026, so its bill day is the
     1st and its free month (to 1 Oct) is long over: the calendar-month bills below are its bills. */
  DB.vp_host_accounts.forEach(function (h) { if (h.plan_on === true) DB.vp_host_events.push({ id: 'plan-on-' + h.id, host_id: h.id, action: 'host_created', detail: { row: { plan_on: true } }, at: '2026-08-31T14:30:00Z' }); });
}
var EN = 0;
/* A busy night as the game Worker writes it (host-busy-nights.test.js pins the shape). */
function busy(host, venue, link, nightDate, over, name) {
  var key = 'host_busy_night:' + venue + ':' + nightDate + ':s' + (++EN);
  var row = { id: U(5000 + EN), host_id: host, venue_id: venue, action: 'host_busy_night', actor: null, actor_label: 'system', at: nightDate + 'T12:00:00Z',
    detail: { key: key, link_id: link, session_id: 's' + EN, night: nightDate, venue_name: name || '', players_over: over, rate_cents: 200, amount_cents: over * 200, plan_teams: 12 } };
  DB.vp_host_events.push(row);
  return row;
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body) {
  var res = await _d.fetch(req(path, body, { Authorization: 'Bearer ' + ADMIN }), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function pv(host, ps, pe) { return call('/admin/host-plan/bill-preview', { host_id: host, period_start: ps, period_end: pe }); }
function rec(host, ps, pe, cents) { return call('/admin/host-plan/bill-record', { host_id: host, period_start: ps, period_end: pe, amount_cents: cents }); }
/* The busy lines a stored bill carries: the rows of its one packed 'busy_nights' entry (cols names them), as objects. */
function busyLines(b) {
  var out = [];
  (b && b.venues || []).forEach(function (x) {
    if (x && x.kind === 'busy_nights') (x.lines || []).forEach(function (r) { var o = {}; x.cols.forEach(function (c, i) { o[c] = r[i]; }); out.push(o); });
    else if (x && x.kind === 'busy_night') out.push(x);
  });
  return out;
}

/* HQ's real words (vp-hosts-hq.js), with no page around it. */
globalThis.document = { readyState: 'complete', getElementById: function () { return null; }, querySelector: function () { return null; } };
globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: null } }); } } }; } };
(0, eval)(readFile('venueplay/app/vp-hosts-hq.js'));
var T = VPHostsHQ._t;

(async function () {
  section('1. No busy nights: the bill is exactly as before');
  world();
  var p0 = await pv(HA, '2026-12-01', '2027-01-01');
  check('December for host A: $50.00 (20 teams), no busy-night keys at all', p0.status === 200 && p0.body.total_cents === 5000 && !('busy_nights' in p0.body) && !('busy_cents' in p0.body), p0.body);
  check('...the HQ words say nothing about busy nights', !/Busy nights/.test(T.previewWords(p0.body)) && T.busyWords(p0.body) === '', T.previewWords(p0.body));

  section('2. One busy night: one line on the HOST\'s bill, in the total, never again');
  world();
  var e1 = busy(HA, V1, LA1, '2026-11-14', 8, 'Shell Tavern One');
  var p1 = await pv(HA, '2026-12-01', '2027-01-01');
  var bl = p1.body.busy_nights || [];
  check('preview: one busy-night line (Shell Tavern One, November 2026, 1 night), 8 x $2.00 = $16.00, on host A', p1.status === 200 && bl.length === 1 && bl[0].kind === 'busy_nights' && bl[0].month === '2026-11' &&
    bl[0].nights === 1 && bl[0].amount_cents === 1600 && bl[0].players_over === 8 && bl[0].rate_cents === 200 && bl[0].venue_id === V1 && bl[0].name === 'Shell Tavern One', p1.body);
  check('...total $66.00 = $50.00 for the month ahead + $16.00, and HQ is told to type $66.00', p1.body.total_cents === 6600 && p1.body.busy_cents === 1600 && p1.body.suggested_cents === 6600 && p1.body.month_cents === 5000, p1.body);
  check('...HQ\'s words, exactly', T.busyWords(p1.body) === ' Busy nights, extra players at $2.00 each: Shell Tavern One (November 2026), 1 night, 8 extra players, $16.00.' &&
    /\$50\.00 at \$2\.50 a team\. Busy nights, extra players at \$2\.00 each: .* Total \$66\.00\. To record it, type \$66\.00\.$/.test(T.previewWords(p1.body)), T.previewWords(p1.body));
  var w = await rec(HA, '2026-12-01', '2027-01-01', 5000);
  check('recording the month without the busy night is refused (the amount must be the server\'s own)', w.status === 409 && w.body.total_cents === 6600 && DB.vp_host_bills.length === 0, w.body);
  var r1 = await rec(HA, '2026-12-01', '2027-01-01', 6600);
  var pk1 = DB.vp_host_bills[0] ? DB.vp_host_bills[0].venues.filter(function (x) { return x.kind === 'busy_nights'; }) : [];
  check('recorded at $66.00: the bill carries ONE busy entry, one short row for the venue and month (no name, no key, no event id: the rows are the audit)', r1.status === 200 && pk1.length === 1 &&
    JSON.stringify(pk1[0]) === JSON.stringify({ kind: 'busy_nights', cols: ['venue_id', 'month', 'nights', 'players_over', 'amount_cents', 'rate_cents'], lines: [[V1, '2026-11', 1, 8, 1600, 200]] }) &&
    !('venue_id' in pk1[0]) && DB.vp_host_bills[0].amount_cents === 6600, DB.vp_host_bills[0]);
  check('...the bill\'s teams are still the month\'s teams (20), the busy night is money, not teams', DB.vp_host_bills[0].teams === 20);
  onDay('2026-12-20');
  var p2 = await pv(HA, '2027-01-01', '2027-02-01');
  check('January\'s bill: the November night is NOT on it again (billed once)', p2.status === 200 && !('busy_nights' in p2.body) && p2.body.total_cents === 5000, p2.body);
  check('...Stripe was never called by any of it', stripeCalls.length === 0, stripeCalls);

  section('3. Two venues, one night: two lines on the host; another host\'s nights stay off');
  world();
  busy(HA, V1, LA1, '2026-11-14', 8, 'Shell Tavern One'); busy(HA, V2, LA2, '2026-11-14', 4, 'Shell Hotel Two'); busy(HB, V3, LB1, '2026-11-14', 9, 'Shell Arms Three');
  var p3 = await pv(HA, '2026-12-01', '2027-01-01');
  check('host A: two lines, one per venue, $16.00 + $8.00', (p3.body.busy_nights || []).length === 2 && p3.body.busy_cents === 2400 && p3.body.total_cents === 7400 &&
    p3.body.busy_nights.map(function (x) { return x.venue_id; }).sort().join() === [V1, V2].sort().join(), p3.body);
  check('...host B\'s night at its own venue is not on host A\'s bill', !(p3.body.busy_nights || []).some(function (x) { return x.venue_id === V3; }));
  var p3b = await pv(HB, '2026-12-01', '2027-01-01');
  check('host B: its own one line, $18.00', (p3b.body.busy_nights || []).length === 1 && p3b.body.busy_cents === 1800, p3b.body);
  check('HQ words for two venues: one sentence, both venues, by name', T.busyWords(p3.body) === ' Busy nights, extra players at $2.00 each: Shell Hotel Two (November 2026), 1 night, 4 extra players, $8.00; Shell Tavern One (November 2026), 1 night, 8 extra players, $16.00.', T.busyWords(p3.body));
  world();
  var dup = busy(HA, V1, LA1, '2026-11-14', 8, 'Shell Tavern One');
  DB.vp_host_events.push(Object.assign({}, dup, { id: U(7777) }));   // the same key on a second row (the primary key forbids it; belt and braces)
  busy(HA, V1, LA1, '2026-11-15', 1.5, 'Shell Tavern One');           // not a whole number: never billed
  var p3c = await pv(HA, '2026-12-01', '2027-01-01');
  check('the same key twice is ONE line; a row with a broken count is never billed', (p3c.body.busy_nights || []).length === 1 && p3c.body.busy_cents === 1600, p3c.body);

  section('4. A void bill frees its lines once; a venue taken off mid-month still owes its earlier night, once');
  world();
  busy(HA, V1, LA1, '2026-11-14', 8, 'Shell Tavern One');
  await rec(HA, '2026-12-01', '2027-01-01', 6600);
  var vd = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[0].id, status: 'void', reason: 'typed the wrong reference' });
  var p4 = await pv(HA, '2026-12-01', '2027-01-01');
  check('after a void, December again: the busy night is back, once', vd.status === 200 && (p4.body.busy_nights || []).length === 1 && p4.body.total_cents === 6600, [vd.body, p4.body]);
  var r4 = await rec(HA, '2026-12-01', '2027-01-01', 6600);
  check('...recorded again: exactly one LIVE bill carries it', r4.status === 200 && DB.vp_host_bills.filter(function (b) { return b.status !== 'void' && busyLines(b).length; }).length === 1);
  world();
  busy(HA, V2, LA2, '2026-11-12', 3, 'Shell Hotel Two');
  var end = await call('/admin/host-plan/venue-end', { link_id: LA2, reason: 'left' });
  var p5 = await pv(HA, '2026-12-01', '2027-01-01');
  check('Shell Hotel Two taken off on 20 Nov: its 12 Nov night is still on host A\'s next bill, by its name ($6.00)', end.status === 200 &&
    (p5.body.busy_nights || []).length === 1 && p5.body.busy_nights[0].name === 'Shell Hotel Two' && p5.body.busy_cents === 600 && p5.body.month_cents === 3000, [end.body, p5.body]);
  await rec(HA, '2026-12-01', '2027-01-01', 3600);
  onDay('2026-12-20');
  var p6 = await pv(HA, '2027-01-01', '2027-02-01');
  check('...and not on the bill after (once)', !('busy_nights' in p6.body), p6.body);

  section('5. The month boundary: 31 Dec and 1 Jan, each once');
  world();
  await rec(HA, '2026-12-01', '2027-01-01', 5000);
  onDay('2026-12-20'); await rec(HA, '2027-01-01', '2027-02-01', 5000);
  busy(HA, V1, LA1, '2026-12-31', 2, 'Shell Tavern One'); busy(HA, V1, LA1, '2027-01-01', 3, 'Shell Tavern One');
  onDay('2027-01-05');
  var pf = await pv(HA, '2027-02-01', '2027-03-01');
  check('February\'s bill (made 5 Jan): both nights, one line per month, $4.00 and $6.00', (pf.body.busy_nights || []).map(function (x) { return x.month + ':' + x.amount_cents; }).join() === '2026-12:400,2027-01:600' && pf.body.total_cents === 6000, pf.body);
  check('...HQ words name both months', T.busyWords(pf.body) === ' Busy nights, extra players at $2.00 each: Shell Tavern One (December 2026), 1 night, 2 extra players, $4.00; Shell Tavern One (January 2027), 1 night, 3 extra players, $6.00.', T.busyWords(pf.body));
  await rec(HA, '2027-02-01', '2027-03-01', 6000);
  onDay('2027-02-05');
  var pm = await pv(HA, '2027-03-01', '2027-04-01');
  check('March: neither again', !('busy_nights' in pm.body) && pm.body.total_cents === 5000, pm.body);

  section('6. A busy-night line never stops the catch-up walk (no lost days)');
  world();
  onDay('2026-11-20');
  /* December is recorded on 20 Nov carrying a busy night at Shell Arms Three (it was another host's venue then, moved to A
     later). Shell Arms Three joins host A on 10 Dec, after December was billed: January must carry 10 to 31 Dec for it. */
  DB.vp_host_venues = DB.vp_host_venues.filter(function (l) { return l.venue_id !== V3; });
  DB.vp_host_bills.push({ id: U(8001), host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', teams: 20, rate_cents: 250, amount_cents: 5200, method: 'manual', status: 'recorded',
    venues: [{ kind: 'month', venue_id: V1, team_count: 12, amount_cents: 3000 }, { kind: 'month', venue_id: V2, team_count: 8, amount_cents: 2000 },
             { kind: 'busy_night', event_id: U(8002), key: 'k', venue_id: V3, night: '2026-11-14', players_over: 1, rate_cents: 200, amount_cents: 200 },
             { kind: 'busy_nights', cols: ['venue_id', 'month', 'nights', 'players_over', 'amount_cents', 'rate_cents'], lines: [[V3, '2026-10', 1, 1, 200, 200]] }] });
  DB.vp_host_venues.push({ id: LA3, host_id: HA, venue_id: V3, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-12-10T00:00:00Z' });
  DB.vp_host_events.push({ id: U(8003), host_id: HA, venue_id: V3, action: 'host_venue_linked', detail: { link_id: LA3, row: { team_count: 6 } }, at: '2026-12-10T00:00:00Z' });
  onDay('2026-12-20');
  var pc = await pv(HA, '2027-01-01', '2027-02-01');
  var cu = (pc.body.part_month || []).filter(function (x) { return x.venue_id === V3; });
  check('January carries Shell Arms Three\'s 10 to 31 Dec catch-up line (a busy line of either shape never stops the walk) (6 teams, 22 of 31 days, $10.65)', cu.length === 1 && cu[0].from === '2026-12-10' && cu[0].days === 22 && cu[0].amount_cents === 1065, pc.body);

  section('7. Never Stripe, never with hand billing off, never with the switch off');
  world();
  busy(HA, V1, LA1, '2026-11-14', 8, 'Shell Tavern One');
  DB.vp_host_accounts[0].plan_on = false;
  var off = await rec(HA, '2026-12-01', '2027-01-01', 6600);
  check('hand billing off for the host: nothing recorded (the existing rule holds with a busy night waiting)', off.status === 409 && DB.vp_host_bills.length === 0, off.body);
  DB.vp_host_accounts[0].plan_on = true;
  delete ENV.VPH_HOST_PLAN; LOG = [];
  var sw = await pv(HA, '2026-12-01', '2027-01-01');
  check('switch off: the unknown route (404), nothing read', sw.status === 404 && !LOG.some(function (l) { return /vp_host_events/.test(l.url); }), sw.body);
  ENV.VPH_HOST_PLAN = '1';
  check('no request in this whole suite went to Stripe', stripeCalls.length === 0 && !LOG.some(function (l) { return /stripe/i.test(l.url); }));
  var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var fn = (/\nasync function vphBusyNightRows\([\s\S]*?\n\}\n/.exec(SRC) || [''])[0] + (/\nasync function vphBusyNightLines\([\s\S]*?\n\}\n/.exec(SRC) || [''])[0];
  check('vphBusyNightLines reads only the host\'s own rows (host_id=eq.) and only LIVE bills (status=neq.void)', /const q = 'host_id=eq\.' \+ encodeURIComponent\(hostId\) \+ '&action=eq\.' \+ VPH_BUSY_NIGHT_ACTION/.test(fn) && /vphRead\(env, 'vp_host_events', q \+/.test(fn) && /'vp_host_bills', 'host_id=eq\.' \+ encodeURIComponent\(hostId\) \+ '&status=neq\.void/.test(fn), fn.slice(0, 200));

  section('8. One line per venue per month; a late night is a top-up, once; the bill always fits 235\'s real limit (review M1)');
  world();
  for (var dd = 1; dd <= 16; dd++) busy(HA, V1, LA1, '2026-11-' + ('0' + dd).slice(-2), 3, 'Shell Tavern One');
  var q1 = await pv(HA, '2026-12-01', '2027-01-01');
  check('16 busy nights at one venue in November: ONE line, 16 nights, 48 extra players, $96.00', (q1.body.busy_nights || []).length === 1 && q1.body.busy_nights[0].nights === 16 &&
    q1.body.busy_nights[0].players_over === 48 && q1.body.busy_cents === 9600 && q1.body.total_cents === 14600, q1.body);
  await rec(HA, '2026-12-01', '2027-01-01', 14600);
  busy(HA, V1, LA1, '2026-11-30', 5, 'Shell Tavern One');   // a November night closed AFTER November's busy line was billed (the 3am sweep)
  onDay('2026-12-20');
  var q2 = await pv(HA, '2027-01-01', '2027-02-01');
  check('...a November night closed after November was billed: January carries ONLY it, 1 night, 5 extra players, $10.00 (a top-up, the 16 not again)', (q2.body.busy_nights || []).length === 1 &&
    q2.body.busy_nights[0].month === '2026-11' && q2.body.busy_nights[0].nights === 1 && q2.body.busy_nights[0].players_over === 5 && q2.body.busy_cents === 1000, q2.body);
  await rec(HA, '2027-01-01', '2027-02-01', 6000);
  onDay('2027-01-20');
  var q3 = await pv(HA, '2027-02-01', '2027-03-01');
  check('...and February carries none of November (each dollar once: $96.00 + $10.00 = the rows\' $106.00)', !('busy_nights' in q3.body) && q3.body.total_cents === 5000, q3.body);
  var vd8 = await call('/admin/host-plan/bill-status', { bill_id: DB.vp_host_bills[1].id, status: 'void', reason: 'wrong amount' });
  var q4 = await pv(HA, '2027-02-01', '2027-03-01');
  check('...void January\'s bill: only ITS top-up comes back ($10.00), December\'s $96.00 stays billed', vd8.status === 200 && (q4.body.busy_nights || []).length === 1 && q4.body.busy_cents === 1000, q4.body);

  check('the REAL limit is read from migration 235 (length(venues::text) <= 20000)', VENUES_LIMIT === 20000, VENUES_LIMIT);
  /* 60 venues on one host, each with 31 busy nights (1,860 nights, so the read pages too): one bill, one line per venue.
     Stored one line per night (the first build, ~354 characters a night), this was far past the limit and no bill could
     ever record. */
  function bigHost(nV, nN, months) {
    world();
    DB.vp_host_venues = DB.vp_host_venues.filter(function (l) { return l.host_id !== HA; });
    DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.host_id !== HA || e.id.indexOf('plan-on-') === 0; });
    for (var i = 0; i < nV; i++) {
      var v = U(20000 + i), l = U(30000 + i), nm = 'Shell Venue With A Long Enough Name Number ' + (i + 1);
      DB.vp_venues.push({ id: v, name: nm, founding_id: null, group_id: null, status: 'active' });
      DB.vp_host_venues.push({ id: l, host_id: HA, venue_id: v, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-09-01T00:00:00Z' });
      DB.vp_host_events.push({ id: U(40000 + i), host_id: HA, venue_id: v, action: 'host_venue_linked', detail: { link_id: l, row: { team_count: 12 } }, at: '2026-09-01T00:00:00Z' });
      months.forEach(function (mo) { for (var dn = 1; dn <= nN; dn++) busy(HA, v, l, mo + '-' + ('0' + dn).slice(-2), 2, nm); });
    }
  }
  bigHost(60, 30, ['2026-11']);
  DB.vp_venues.filter(function (v) { return /Number/.test(v.name); }).forEach(function (v, i) { busy(HA, v.id, U(30000 + i), '2026-10-31', 2, v.name); });   // the 31st night (November has 30)
  var g1 = await pv(HA, '2026-12-01', '2027-01-01');
  check('60 venues x 31 busy nights: 60 November lines + 60 October lines (one per venue and month), $7,440.00, nothing carried', g1.status === 200 && (g1.body.busy_nights || []).length === 120 &&
    g1.body.busy_cents === 60 * 31 * 2 * 200 && !g1.body.busy_carried && g1.body.busy_nights.filter(function (x) { return x.month === '2026-11' && x.nights === 30; }).length === 60, [g1.status, g1.body.busy_cents, g1.body.busy_carried, (g1.body.busy_nights || []).length]);
  var gr = await rec(HA, '2026-12-01', '2027-01-01', g1.body.total_cents);
  var glen = DB.vp_host_bills[0] ? pgText(DB.vp_host_bills[0].venues).length : -1;
  check('...it RECORDS (the database\'s check holds): ' + glen + ' characters as Postgres stores it, under 20,000', gr.status === 200 && DB.vp_host_bills.length === 1 && glen > 0 && glen <= VENUES_LIMIT, [gr.status, gr.body, glen]);
  /* Three months of 5 at 60 venues: 180 busy lines do not all fit beside the 60 month lines. The bill still records, the
     rest is carried (HQ is told), and the next bill carries exactly what is left: every dollar once, never a failed INSERT. */
  bigHost(60, 5, ['2026-09', '2026-10', '2026-11']);
  var h1 = await pv(HA, '2026-12-01', '2027-01-01');
  var allCents = 60 * 3 * 5 * 2 * 200;
  check('60 venues x 3 months x 5 nights: some lines carried, and HQ is told how many and how much', h1.status === 200 && h1.body.busy_carried && h1.body.busy_carried.lines > 0 &&
    h1.body.busy_cents + h1.body.busy_carried.amount_cents === allCents && (h1.body.busy_nights || []).length + h1.body.busy_carried.lines === 180 &&
    / more busy-night lines \(\$[0-9,.]+\) did not fit on this bill and go on the next one\.$/.test(T.busyWords(h1.body)), [h1.status, h1.body.busy_carried, (h1.body.busy_nights || []).length, T.busyWords(h1.body).slice(-120)]);
  check('...September first (the oldest lines go on, the newest are carried)', (h1.body.busy_nights || []).every(function (x, i, a) { return i === 0 || a[i - 1].month <= x.month; }) && h1.body.busy_nights[0].month === '2026-09', (h1.body.busy_nights || []).map(function (x) { return x.month; }).join().slice(0, 120));
  var hr = await rec(HA, '2026-12-01', '2027-01-01', h1.body.total_cents);
  var hlen = DB.vp_host_bills[0] ? pgText(DB.vp_host_bills[0].venues).length : -1;
  check('...it RECORDS under the real limit (' + hlen + ' characters), packed close to it (over 18,000: the carry is the limit, not a guess)', hr.status === 200 && hlen > 18000 && hlen <= VENUES_LIMIT, [hr.status, hr.body, hlen]);
  check('...the Worker counts the stored lines exactly as Postgres\' text does (its counter is not looser than the database)', DB.vp_host_bills[0] && vphPgJsonLen(DB.vp_host_bills[0].venues) === hlen, DB.vp_host_bills[0] && vphPgJsonLen(DB.vp_host_bills[0].venues));
  onDay('2026-12-20');
  var h2 = await pv(HA, '2027-01-01', '2027-02-01');
  check('...January carries exactly the carried lines: December + January = every busy dollar, once', h2.status === 200 && h2.body.busy_cents === h1.body.busy_carried.amount_cents &&
    (h2.body.busy_nights || []).length === h1.body.busy_carried.lines && !h2.body.busy_carried, [h2.body.busy_cents, h1.body.busy_carried]);
  var h2r = await rec(HA, '2027-01-01', '2027-02-01', h2.body.total_cents);
  var h2len = DB.vp_host_bills[1] ? pgText(DB.vp_host_bills[1].venues).length : -1;
  onDay('2027-01-20');
  var h3 = await pv(HA, '2027-02-01', '2027-03-01');
  check('...recorded (' + h2len + ' characters), and February carries none of it', h2r.status === 200 && h2len > 0 && h2len <= VENUES_LIMIT && !('busy_nights' in h3.body) && !h3.body.busy_carried, h3.body.busy_cents);
  /* 130 venues with long names: their MONTH lines alone pass 20,000 (not a busy-night limit; the host plan's own). HQ is
     told in words and nothing is written, instead of a database error. */
  bigHost(130, 0, []);
  var big = await pv(HA, '2026-12-01', '2027-01-01');
  var bigR = await rec(HA, '2026-12-01', '2027-01-01', big.body.total_cents);
  check('month lines alone past 20,000 characters: the record is refused in words (409), nothing written', bigR.status === 409 && /too many lines to record/.test(bigR.body.error || '') && DB.vp_host_bills.length === 0, [bigR.status, bigR.body]);

  section('9. A long-lived host: 1,200 earlier busy rows, and the new night is still billed (review S1)');
  world();
  onDay('2026-11-20');
  for (var k = 0; k < 1200; k++) {   // June to November, all billed on December's bill below
    var mo = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'][k % 6], dy = ('0' + (1 + (Math.floor(k / 6) % 28))).slice(-2);
    busy(HA, k % 2 ? V1 : V2, k % 2 ? LA1 : LA2, mo + '-' + dy, 1, k % 2 ? 'Shell Tavern One' : 'Shell Hotel Two');
  }
  var o1 = await pv(HA, '2026-12-01', '2027-01-01');
  check('1,200 rows: all read (two pages), $2,400.00 of busy nights on December\'s bill', o1.status === 200 && o1.body.busy_cents === 240000 && (o1.body.busy_nights || []).length === 6, [o1.status, o1.body.busy_cents, (o1.body.busy_nights || []).length]);
  var o1r = await rec(HA, '2026-12-01', '2027-01-01', o1.body.total_cents);
  var newN = busy(HA, V1, LA1, '2026-12-05', 7, 'Shell Tavern One');
  newN.at = '2026-12-05T12:00:00Z';
  onDay('2026-12-20');
  var o2 = await pv(HA, '2027-01-01', '2027-02-01');
  check('...a NEW night after the 1,200 (the 1,201st row): on January\'s bill, 7 extra players, $14.00, and nothing of the 1,200 again', o1r.status === 200 && o2.status === 200 &&
    (o2.body.busy_nights || []).length === 1 && o2.body.busy_nights[0].month === '2026-12' && o2.body.busy_cents === 1400, [o1r.status, o2.status, o2.body.busy_nights]);
  var fW = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/vp_host_events\?.*action=eq\.host_busy_night.*offset=1000/.test(String(url))) return RS(503, 'down'); return fW(url, opts); };
  var o3 = await pv(HA, '2027-01-01', '2027-02-01');
  globalThis.fetch = fW;
  check('...the SECOND page of the read fails: 503, nothing worked out (never a bill from a short count)', o3.status === 503, o3.status);
  world();
  busy(HA, V1, LA1, '2025-10-31', 4, 'Shell Tavern One');   // October 2025, 13 months before the bill is made (20 Nov 2026): outside the window
  busy(HA, V1, LA1, '2025-11-02', 3, 'Shell Tavern One');   // November 2025: the oldest month still read
  var o4 = await pv(HA, '2026-12-01', '2027-01-01');
  check('a night in November 2025 is billed; one in October 2025 (outside the 13 months) is left off', (o4.body.busy_nights || []).length === 1 && o4.body.busy_nights[0].month === '2025-11' && o4.body.busy_cents === 600, o4.body.busy_nights);

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL suite threw: ' + e + '\n' + (e && e.stack)); bad++; print('FAILED ' + bad + ' of ' + ran); });
