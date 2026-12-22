/* HOST AND PUB ARE BOTH OWNERS (Dean, t11, 22 Dec 2026, INBOX 1318: "host and pub are BOTH owners of the account. If the host
   cancels, the pub gets everything; if the pub cancels, the host gets everything; a change of ownership takes 30 days. Build
   exactly that rule; no extra."). Run through the REAL billing Worker (tools/rig-billing-worker.js) and the game Worker's own
   staff gate (requireStaff, the real source) over one fake database.

     1. the pub takes its own account (HQ's takeover): the host's login STAYS (a co-owner); the record says kept_co_owner; the
        pub's TV key is not reset; nothing of the players moves
     2. the pub's owner takes the co-owner host off (Account > People, host-remove): NOT now. The ask is recorded with a date 30
        days on, the answer is a 202 that never says "removed", the host still runs the pub; a second tap keeps the same date
     3. both can see it: the owner's People list (ownership_change) and the host's own page (ownership_changes)
     4. the 30 days: the hourly trigger finishes nothing early, and everything on the day: the login goes, the key rotates, the
        finish is recorded once; the lists stop showing it
     5. or the owner's next tap after the date finishes it (200, removed)
     6. un-ticking the pub in Edit venues (staff-set-venues) is the same ask
     7. a host who is NOT a co-owner (added free by an own-account pub) is removed at once, as before
     8. a read that fails refuses the removal (503): nothing removed, nothing recorded
     9. the host cancels (takes the pub off its plan, before any takeover): the pub keeps everything and the host goes, as before

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-both-owners-22dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var ERRS = []; console.error = function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); };

var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); }, headers: { get: function () { return null; } } }); }
var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events', 'vp_host_team'];
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && (t === 'vp_venues' || HOST_TABLES.indexOf(t) >= 0) && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  return rigFetch(url, opts);
};

var GSRC = readFile('venueplay-backend/worker/venueplay-game.js');
var gs = GSRC.indexOf('async function requireStaff('), ge = GSRC.indexOf('/* An owner can switch OFF an individual manager');
var vs = GSRC.indexOf('async function assertVenueActive('), ve = GSRC.indexOf('/* THE SAME KILL-SWITCH ON ROWS ALREADY READ');
var GATE = (new Function('sbGet', 'enc', 'assertUuid', 'httpError', GSRC.slice(vs, ve) + '\n' + GSRC.slice(gs, ge) + '\n return requireStaff;'))(
  async function (env, table, q) { var qq = parseQ(q); return JSON.parse(JSON.stringify(tbl(table).filter(function (r) { return match(r, qq); }))); },
  encodeURIComponent, function () {}, function (status, msg) { var e = new Error(msg); e.status = status; return e; });
async function mayRun(uid, venue) { try { var s = await GATE({}, uid, venue); return !!s; } catch (e) { return e.status === 403 ? false : 'ERR ' + e.message; } }

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTT = U(11), PUBLOGIN = U(13), OWNER2 = U(14), FREEHOST = U(15);
var A = U(101), B = U(102), O2V = U(105);
var HA = U(201), F2 = U(402), LA = U(301), LB = U(302), TEAM1 = U(501);
var T0 = Date.parse('2026-12-22T02:00:00Z'), DAY = 864e5;
function at(ms) { Date.now = function () { return ms; }; }
function world() {
  at(T0);
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; ERRS = [];
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: OWNER2, phone: '61491570002' }, { id: FREEHOST, phone: '61491570003' }];
  DB.venueplay_founding = [{ id: F2, contact_email: 'pub2@example.invalid', status: 'active', plan: 'standard' }];
  DB.vp_venues = [
    { id: A, name: 'Pub A', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 },
    { id: B, name: 'Pub B', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: null, status: 'active', max_players: 10 },
    { id: O2V, name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 }];
  DB.vp_venue_staff = [
    { id: 's-a', venue_id: A, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (Quiz Co A)' },
    { id: 's-b', venue_id: B, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (Quiz Co A)' },
    { id: 's-pl', venue_id: A, auth_user_id: PUBLOGIN, role: 'manager', is_account_owner: false, permissions: { players: true } },
    { id: 's-o2', venue_id: O2V, auth_user_id: OWNER2, role: 'owner', is_account_owner: true },
    { id: 's-fh', venue_id: O2V, auth_user_id: FREEHOST, role: 'host', display_name: 'Free host' }];
  DB.vp_venue_signing_keys = [{ venue_id: A, k: 'oldA' }, { venue_id: B, k: 'oldB' }, { venue_id: O2V, k: 'oldO' }];
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA, host_id: HA, venue_id: A, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null },
    { id: LB, host_id: HA, venue_id: B, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z', ended_at: null }];
  DB.vp_host_events = [
    { id: 'e1', host_id: HA, venue_id: A, action: 'host_venue_linked', detail: { staff_made: true, link_id: LA }, at: '2026-11-01T00:00:00Z' },
    { id: 'e2', host_id: HA, venue_id: B, action: 'host_venue_linked', detail: { staff_made: true, link_id: LB }, at: '2026-11-03T00:00:00Z' }];
  DB.vp_host_team = [];
  world2();
}
function team() {
  DB.vp_venue_staff.push({ id: 's-t', venue_id: A, auth_user_id: HOSTT, role: 'host' });
  DB.vp_host_team = [{ id: TEAM1, host_id: HA, auth_user_id: HOSTT, display_name: 'Sam', mobile: '0491570011', venue_ids: [A], staff_made: [A], can_see_bills: false, can_remove_venues: false, created_at: '2026-11-05T00:00:00Z' }];
}
function world2() {
  DB.vp_host_bills = []; DB.vp_admin_audit = []; DB.vp_host_brands = [];
  DB.vp_players = [{ id: 'pl-a1', session_id: 'se-a', first_name: 'Pat', mobile: '+61400000001', marketing_optin: true }];
  DB.vp_sessions = [{ id: 'se-a', venue_id: A, status: 'ended' }];
  DB.vp_captures = [{ id: 'cp-a1', venue_id: A, first_name: 'Cat', mobile: '+61400000002', marketing_optin: true }];
  DB.vp_player_consents = [{ id: 'co-a1', venue_id: A, party: 'venue', granted: true }];
  DB.vp_venue_screen = [{ venue_id: A, slides: [{ kind: 'text', text: 'Trivia Tuesday' }] }];
}
function playerData() { return JSON.stringify([DB.vp_players, DB.vp_sessions, DB.vp_captures, DB.vp_player_consents, DB.vp_venue_screen]); }
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who, extra) {
  var hd = Object.assign({}, extra || {}); if (who) hd.Authorization = 'Bearer ' + who;
  var res = await _d.fetch(req(path, body, hd), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
function hasRow(uid, v) { return DB.vp_venue_staff.some(function (s) { return s.auth_user_id === uid && s.venue_id === v; }); }
function evs(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function keyOf(v) { var k = DB.vp_venue_signing_keys.filter(function (x) { return x.venue_id === v; })[0]; return k ? k.k : null; }
function takeover() { return call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'the pub has its own account now' }, ADMIN); }
function hostIn(list, uid) { return ((list && list.hosts) || []).filter(function (h) { return h.auth_user_id === uid; })[0] || null; }

(async function () {
  section('1. THE PUB TAKES ITS OWN ACCOUNT: the host stays an owner (its login is kept)');
  world(); var before = playerData();
  var tk = await takeover();
  check('moved to the pub\'s own account (200)', tk.status === 200 && tk.body.moved === true && DB.vp_venues.filter(function (v) { return v.id === A; })[0].founding_id === F2, tk);
  check('the host\'s own login is STILL at the pub and the answer says so (host_login_kept, role host)', hasRow(HOSTA, A) && tk.body.host_login_kept === true && tk.body.host_login_role === 'host', [tk.body, DB.vp_venue_staff]);
  check('the host still runs the pub (the game Worker\'s gate lets it in)', (await mayRun(HOSTA, A)) === true);
  check('the pub\'s owner and the pub\'s own login run it too', (await mayRun(OWNER2, A)) === true && (await mayRun(PUBLOGIN, A)) === true);
  check('the takeover record says the host was kept as a co-owner (host_access kept_co_owner), never removed',
    evs('host_venue_taken_over').length === 1 && evs('host_venue_taken_over')[0].detail.host_access === 'kept_co_owner', evs('host_venue_taken_over'));
  check('the pub\'s TV key is NOT reset by the takeover', keyOf(A) === 'oldA', DB.vp_venue_signing_keys);
  check('HQ is told the host stays an owner and that taking it off takes 30 days (and not that it was taken off)',
    /both owners/.test((tk.body.next || []).join(' ')) && /30 days/.test((tk.body.next || []).join(' ')) && !/taken off the pub/.test((tk.body.next || []).join(' ')), tk.body.next);
  check('nothing of the players, captures, consents or screen moved', playerData() === before);
  /* the host's TEAM hosts there still go at the takeover, as before 21 Dec (only the host itself is the co-owner) */
  world(); team();
  var tkT = await takeover();
  check('with a team host at the pub: the team host goes (as before), the host itself stays', tkT.status === 200 && !hasRow(HOSTT, A) && hasRow(HOSTA, A), DB.vp_venue_staff);

  section('2. THE PUB\'S OWNER TAKES THE CO-OWNER HOST OFF: it takes 30 days');
  world(); await takeover(); before = playerData();
  var rm = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('the answer is 202, pending, never ok: the page shows the sentence and not "has been removed"', rm.status === 202 && rm.body.pending === true && rm.body.ok !== true && typeof rm.body.error === 'string', rm);
  var due = new Date(T0 + 30 * DAY).toISOString();
  check('the ask names the pub and the date 30 days on', rm.body.ownership_change && rm.body.ownership_change.length === 1 && rm.body.ownership_change[0].venue_id === A && rm.body.ownership_change[0].takes_effect === due, rm.body);
  check('the sentence names the host, the pub and the day, with no dash', /Ann \(Quiz Co A\)/.test(rm.body.error) && /Pub A/.test(rm.body.error) && /30 days/.test(rm.body.error) && rm.body.error.indexOf(vpaPlainDateWords(T0 + 30 * DAY)) >= 0 && !/[—–]/.test(rm.body.error), rm.body.error);
  check('the host\'s login is still at the pub and still runs it', hasRow(HOSTA, A) && (await mayRun(HOSTA, A)) === true);
  check('the pub\'s TV key is not reset by the ask', keyOf(A) === 'oldA');
  var ask = evs('co_owner_change_pending');
  check('ONE ask recorded on the host trail: the host, the pub, the login, the date, who asked', ask.length === 1 && ask[0].host_id === HA && ask[0].venue_id === A && ask[0].detail.login === HOSTA && ask[0].detail.takes_effect === due && ask[0].detail.asked_by === OWNER2, ask);
  check('and on HQ\'s audit', DB.vp_admin_audit.some(function (r) { return r.action === 'co_owner_change_pending' && r.target === 'venue:' + A; }), DB.vp_admin_audit);
  check('nothing of the players moved and nobody was emailed', playerData() === before && sent.length === 0, sent);
  at(T0 + 3 * DAY);
  var rm2 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('a second tap three days later: the SAME date, no second ask, still there', rm2.status === 202 && rm2.body.ownership_change[0].takes_effect === due && evs('co_owner_change_pending').length === 1 && hasRow(HOSTA, A), rm2);

  section('3. BOTH CAN SEE IT');
  var ol = await call('/account/hosts', {}, OWNER2);
  check('the owner\'s People list carries the date on the host (ownership_change)', ol.status === 200 && hostIn(ol.body, HOSTA) && hostIn(ol.body, HOSTA).ownership_change && hostIn(ol.body, HOSTA).ownership_change[A] === due, ol.body);
  check('the free host on the owner\'s other pub carries none', hostIn(ol.body, FREEHOST) && !hostIn(ol.body, FREEHOST).ownership_change, hostIn(ol.body, FREEHOST));
  var me = await call('/host-plan/me', {}, HOSTA);
  check('the host\'s own page carries it (ownership_changes: the pub, its name and the date)', me.status === 200 && Array.isArray(me.body.ownership_changes) && me.body.ownership_changes.length === 1 &&
    me.body.ownership_changes[0].venue_id === A && me.body.ownership_changes[0].venue_name === 'Pub A' && me.body.ownership_changes[0].takes_effect === due, me.body.ownership_changes || me);

  section('4. THE 30 DAYS: the hourly trigger');
  at(T0 + 30 * DAY - 60000);
  var n0 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('a minute before the date: nothing finished, the host still runs the pub', n0 === 0 && hasRow(HOSTA, A) && (await mayRun(HOSTA, A)) === true, n0);
  at(T0 + 30 * DAY + 60000);
  var n1 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('on the date: finished (1), the login is off the pub and refused there', n1 === 1 && !hasRow(HOSTA, A) && (await mayRun(HOSTA, A)) === false, [n1, DB.vp_venue_staff]);
  check('the pub\'s TV key rotated with it', keyOf(A) !== 'oldA', DB.vp_venue_signing_keys);
  check('the finish is recorded once; the host\'s other pub B is untouched', evs('co_owner_change_done').length === 1 && evs('co_owner_change_done')[0].detail.login === HOSTA && hasRow(HOSTA, B) && (await mayRun(HOSTA, B)) === true);
  var n2 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('the next tick finishes nothing more (once only)', n2 === 0 && evs('co_owner_change_done').length === 1, n2);
  var me2 = await call('/host-plan/me', {}, HOSTA);
  check('after the finish the host\'s page carries no ask', !me2.body.ownership_changes, me2.body.ownership_changes);
  check('the pub\'s owner and its own login still run it; nothing of the players moved', (await mayRun(OWNER2, A)) === true && (await mayRun(PUBLOGIN, A)) === true && playerData() === before);

  section('5. OR THE OWNER\'S NEXT TAP AFTER THE DATE FINISHES IT');
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 31 * DAY);
  var rm3 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('a tap after the date: 200 ok, the login is gone, the finish recorded', rm3.status === 200 && rm3.body.ok === true && !hasRow(HOSTA, A) && evs('co_owner_change_done').length === 1, [rm3, DB.vp_venue_staff]);
  check('the hourly trigger then has nothing to do', (await vphCoOwnerDueSweep(ENV, Date.now())) === 0 && evs('co_owner_change_done').length === 1);
  /* the pub adds the same login back later as a plain free host: no longer a co-owner, so Remove is at once */
  DB.vp_venue_staff.push({ id: 's-back', venue_id: A, auth_user_id: HOSTA, role: 'host', display_name: 'Ann again' });
  var rm4 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('the same login added back later as a free host is removed at once (200), no new ask', rm4.status === 200 && !hasRow(HOSTA, A) && evs('co_owner_change_pending').length === 1, rm4);

  section('5b. THE HOURLY TRIGGER ITSELF (the Worker\'s scheduled run) finishes a due ask');
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 3600000);
  var waits = [];
  await _d.scheduled({ cron: '0 * * * *' }, ENV, { waitUntil: function (p) { waits.push(p); } });
  await Promise.all(waits);
  check('the scheduled run finished it: the login is off the pub, the finish recorded once', !hasRow(HOSTA, A) && evs('co_owner_change_done').length === 1, DB.vp_venue_staff);

  section('6. UN-TICKING THE PUB IN EDIT VENUES IS THE SAME ASK');
  world(); await takeover();
  var sv = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [O2V] }, OWNER2);
  check('202 pending, the login is still at Pub A, one ask recorded', sv.status === 202 && sv.body.pending === true && hasRow(HOSTA, A) && evs('co_owner_change_pending').length === 1, [sv, DB.vp_venue_staff]);
  check('the newly ticked pub was added as asked', hasRow(HOSTA, O2V), DB.vp_venue_staff);

  section('7. A HOST WHO IS NOT A CO-OWNER GOES AT ONCE, AS BEFORE');
  world(); await takeover();
  var fr = await call('/account/host-remove', { auth_user_id: FREEHOST, all_venues: true }, OWNER2);
  check('a host the own-account pub added free: 200 ok, removed now, no ask', fr.status === 200 && fr.body.ok === true && !hasRow(FREEHOST, O2V) && evs('co_owner_change_pending').length === 0, [fr, DB.vp_venue_staff]);
  /* a takeover from BEFORE this change (no host_access in the record) kept the host too: still a co-owner */
  world(); await takeover(); evs('host_venue_taken_over')[0].detail = { venue_name: 'Pub A', from_host: HA };
  var old = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('a takeover recorded before 21 Dec (no host_access) is a co-owner too: 202 pending', old.status === 202 && hasRow(HOSTA, A), old);
  /* a takeover that recorded the host as removed (the 21 Dec players-rule build, never live) is not */
  world(); await takeover(); evs('host_venue_taken_over')[0].detail.host_access = 'removed';
  var rmd = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('a takeover recorded as host_access removed is not a co-owner: removed now (200)', rmd.status === 200 && !hasRow(HOSTA, A), rmd);

  section('8. A READ THAT FAILS REFUSES THE REMOVAL');
  world(); await takeover(); var staffBefore = JSON.stringify(DB.vp_venue_staff), evBefore = DB.vp_host_events.length;
  FAIL['vp_host_events:GET'] = 1;
  var f1 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('503, nothing removed anywhere, nothing recorded', f1.status === 503 && JSON.stringify(DB.vp_venue_staff) === staffBefore && DB.vp_host_events.length === evBefore, f1);
  FAIL = {}; FAIL['vp_host_events:POST'] = 1;
  var f2 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('the ask cannot be recorded: 503, the login stays', f2.status === 503 && hasRow(HOSTA, A) && evs('co_owner_change_pending').length === 0, f2);
  FAIL = {};

  section('9. THE HOST CANCELS (takes the pub off its plan): the pub gets everything, as before');
  world(); before = playerData();
  var hr = await call('/host-plan/venue-remove', { link_id: LB }, HOSTA);
  check('200, the host is off Pub B at once; Pub B keeps its row, its players and its set-up', hr.status === 200 && !hasRow(HOSTA, B) && (await mayRun(HOSTA, B)) === false && DB.vp_venues.some(function (v) { return v.id === B; }) && playerData() === before, hr);

  section('10. REVIEW r1 S3: EDIT VENUES, A READ THAT FAILS PART WAY CHANGES NOTHING');
  world(); await takeover();
  var V3 = U(106);
  DB.vp_venues.push({ id: V3, name: 'Pub Three', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  DB.vp_venue_staff.push({ id: 's-v3', venue_id: V3, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (Quiz Co A)' });
  DB.vp_venue_staff.push({ id: 's-v3o', venue_id: V3, auth_user_id: OWNER2, role: 'manager', display_name: 'Pub Three manager' });   // the owner's own row (as vpbAddVenue makes it)
  DB.vp_venue_signing_keys.push({ venue_id: V3, k: 'old3' });
  var staff10 = JSON.stringify(DB.vp_venue_staff), ev10 = DB.vp_host_events.length;
  var f10 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {   // the co-owner trail read answers; the PENDING read (asks and finishes) fails
    if ((!opts || !opts.method || opts.method === 'GET') && /vp_host_events\?host_id=eq\./.test(String(url)) && /co_owner_change_pending/.test(decodeURIComponent(String(url)))) return RS(503, 'down');
    return f10(url, opts);
  };
  var sv10 = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [O2V] }, OWNER2);
  globalThis.fetch = f10;
  check('503, and truly nothing changed: no new row at the ticked pub, the plain pub\'s row is still there, nothing recorded',
    sv10.status === 503 && JSON.stringify(DB.vp_venue_staff) === staff10 && DB.vp_host_events.length === ev10 && !hasRow(HOSTA, O2V) && hasRow(HOSTA, V3), [sv10, DB.vp_venue_staff]);
  var sv10b = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [O2V] }, OWNER2);
  check('the same tap again: the plain pub\'s login goes and ITS key rotates; the co-owner pub waits 30 days; the ticked pub is added',
    sv10b.status === 202 && !hasRow(HOSTA, V3) && keyOf(V3) !== 'old3' && hasRow(HOSTA, A) && hasRow(HOSTA, O2V), [sv10b.status, hasRow(HOSTA, V3), keyOf(V3), hasRow(HOSTA, A), hasRow(HOSTA, O2V)]);

  section('11. REVIEW r1 S1: THE HOURLY TRIGGER STILL SEES A NEW ASK AFTER 250 FINISHED ONES');
  world(); await takeover();
  for (var i = 0; i < 250; i++) {
    var lg = '37000000-0000-4000-8000-' + ('000000000000' + i).slice(-12), vv = '38000000-0000-4000-8000-' + ('000000000000' + i).slice(-12);
    DB.vp_host_events.push({ id: 'old-a' + i, host_id: HA, venue_id: vv, action: 'co_owner_change_pending', detail: { login: lg, takes_effect: '2026-10-01T00:00:00Z' }, at: '2026-09-01T00:00:' + ('0' + (i % 60)).slice(-2) + 'Z' });
    DB.vp_host_events.push({ id: 'old-d' + i, host_id: HA, venue_id: vv, action: 'co_owner_change_done', detail: { login: lg }, at: '2026-10-02T00:00:' + ('0' + (i % 60)).slice(-2) + 'Z' });
  }
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  var n11 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('the new ask is finished (1): the login is off the pub', n11 === 1 && !hasRow(HOSTA, A), [n11, hasRow(HOSTA, A)]);

  section('12. REVIEW r1 S2: THE FINISH WAITS WHILE A GAME IS RUNNING');
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  DB.vp_sessions.push({ id: 'se-live', venue_id: A, status: 'running', created_at: new Date(Date.now() - 3600000).toISOString() });
  var n12 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('a game on at the pub: nothing finished this hour, the host still runs it, the key is not rotated', n12 === 0 && hasRow(HOSTA, A) && (await mayRun(HOSTA, A)) === true && keyOf(A) === 'oldA', [n12, DB.vp_venue_signing_keys]);
  DB.vp_sessions.filter(function (x) { return x.id === 'se-live'; })[0].status = 'ended';
  at(T0 + 30 * DAY + 3600000 + 60000);
  var n12b = await vphCoOwnerDueSweep(ENV, Date.now());
  check('the next hour, the game over: finished', n12b === 1 && !hasRow(HOSTA, A), n12b);
  /* the game check cannot be read: wait too */
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  FAIL['vp_sessions:GET'] = 1;
  var n12c = await vphCoOwnerDueSweep(ENV, Date.now());
  FAIL = {};
  check('the game check fails: nothing finished this hour', n12c === 0 && hasRow(HOSTA, A), n12c);

  section('13. REVIEW r1 S5: CO-OWNERSHIP IS NOT LOST WHEN THE TAKEOVER RECORD FAILS ONCE');
  world(); FAIL['vp_host_events:POST'] = 1;
  var tk13 = await takeover(); FAIL = {};
  check('the record write is tried again: the takeover record is there', tk13.status === 200 && evs('host_venue_taken_over').length === 1, [tk13.body, DB.vp_host_events]);
  var rm13 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('so the host is still a co-owner: removing it waits 30 days (202)', rm13.status === 202 && hasRow(HOSTA, A), rm13);
  world(); FAIL['vp_host_events:POST'] = 5;
  var tk13b = await takeover(); FAIL = {};
  check('the record cannot be saved at all: moved, and HQ is told plainly that the 30-day protection is missing', tk13b.status === 200 && /30 days/.test(tk13b.body.warning || '') && /record/.test(tk13b.body.warning || ''), tk13b.body);

  section('14. REVIEW r1 S7: THE PAGE\'S WORDS (billing.html, the real functions)');
  var BH = readFile('venueplay/app/billing.html'); var BS = BH.split('<script>'); BS = BS[BS.length - 1]; BS = BS.slice(0, BS.indexOf('</script>'));
  function liftB(name) { var at0 = BS.indexOf('\n  function ' + name + '('); if (at0 < 0) return null; return BS.slice(at0 + 1, BS.indexOf('\n  }\n', at0) + 4); }
  var la = liftB('hostRemoveAsk'), ls = liftB('hostRemoveSaid');
  check('the page has hostRemoveAsk and hostRemoveSaid', !!la && !!ls);
  if (la && ls) {
    var PG = (new Function(la + '\n' + ls + '\nreturn { ask: hostRemoveAsk, said: hostRemoveSaid };'))();
    var vs2 = [{ id: A, name: 'Pub A' }, { id: O2V, name: 'Owner Two Pub' }];
    var plainAsk = PG.ask({ label: 'Sam' }, vs2), coAsk = PG.ask({ label: 'Ann', co_owner_venues: [A] }, vs2);
    check('a plain host: the dialog is exactly as before ("lose their sign-in straight away")', plainAsk === 'Remove Sam from every venue on this account?\n\nThey lose their sign-in straight away. You can add them again anytime.', plainAsk);
    check('a co-owner host: the dialog says 30 days and names the pub, and does not say "straight away" for that pub', /30 days/.test(coAsk) && /Pub A/.test(coAsk) && !/^[\s\S]*They lose their sign-in straight away\. You can add/.test(coAsk) && !/[—–]/.test(coAsk), coAsk);
    var pend = PG.said({ label: 'Ann' }, { ok: false, pending: true, error: 'Ann is an owner of Pub A with you, so taking them off takes 30 days.' });
    check('the 202 answer shows as a normal notice (ok), its own sentence, never "has been removed"', pend.ok === true && /30 days/.test(pend.text) && !/has been removed/.test(pend.text), pend);
    var done = PG.said({ label: 'Sam' }, { ok: true });
    check('a plain removal still says "has been removed" (as before)', done.ok === true && done.text === 'Sam has been removed. Their login no longer works. Your TV screens reconnect by themselves within a few minutes.', done);
    var err = PG.said({ label: 'Sam' }, { error: 'Could not check that login just now. Nothing was changed.' });
    check('an error still shows as an error', err.ok === false && /Could not check/.test(err.text), err);
  }
  check('Edit venues shows the 30-day answer as a notice and reloads (the ticked venues were saved)', /if \(r\.pending\)\{ showMsg\(r\.error, true\); reloadFn\(\); return; \}/.test(BS));
  world(); await takeover();
  var ol14 = await call('/account/hosts', {}, OWNER2);
  check('the People list says which pubs a host co-owns (co_owner_venues), so the page can pick the words', hostIn(ol14.body, HOSTA) && JSON.stringify(hostIn(ol14.body, HOSTA).co_owner_venues) === JSON.stringify([A]) && !hostIn(ol14.body, FREEHOST).co_owner_venues, hostIn(ol14.body, HOSTA));

  section('15. NIT: the takeover\'s running-game words');
  world(); DB.vp_sessions.push({ id: 'se-on', venue_id: A, status: 'running', created_at: new Date(Date.now() - 600000).toISOString() });
  var tk15 = await takeover();
  check('refused while a game runs, with no ",." in the words', tk15.status === 409 && !/,\./.test(tk15.body.error) && /Wait until it finishes/.test(tk15.body.error), tk15.body);

  section('16. REVIEW r2 N1: SKIPPED ASKS NEVER CROWD OUT A REAL ONE');
  world(); await takeover();
  for (var j = 0; j < 60; j++) {
    var sv16 = '39000000-0000-4000-8000-' + ('000000000000' + j).slice(-12), lg16 = '39100000-0000-4000-8000-' + ('000000000000' + j).slice(-12);
    DB.vp_venues.push({ id: sv16, name: 'Back on a plan ' + j, founding_id: null, group_id: null, host_account_id: HA, status: 'active' });
    DB.vp_host_events.push({ id: 'sk' + j, host_id: HA, venue_id: sv16, action: 'co_owner_change_pending', detail: { login: lg16, takes_effect: '2026-12-01T00:00:00Z' }, at: '2026-11-01T00:00:' + ('0' + (j % 60)).slice(-2) + 'Z' });
  }
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  var n16 = await vphCoOwnerDueSweep(ENV, Date.now());
  check('60 due asks that must wait (their pubs are back on a host plan) and one real one: the real one is finished on the first tick', n16 === 1 && !hasRow(HOSTA, A), [n16, hasRow(HOSTA, A)]);

  section('17. REVIEW r2 W1: THE NOTICE AFTER REMOVE IS TRUE');
  world(); await takeover();
  DB.vp_venue_staff.push({ id: 's-ao', venue_id: O2V, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (Quiz Co A)' });
  var w1 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('co-owned Pub A waits, Owner Two Pub goes now: the notice says both, never "Nothing else has changed"', w1.status === 202 && !hasRow(HOSTA, O2V) && hasRow(HOSTA, A) &&
    /Pub A/.test(w1.body.error) && /At your other venues their sign-in has stopped/.test(w1.body.error) && !/Nothing else has changed/.test(w1.body.error), w1.body.error);
  world(); await takeover();
  var w1b = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('only the co-owned pub: the notice ends "Nothing else has changed."', w1b.status === 202 && /Nothing else has changed\.$/.test(w1b.body.error) && !/other venues/.test(w1b.body.error), w1b.body.error);
  /* two co-owned pubs: both named */
  world(); await takeover();
  var V4 = U(107);
  DB.vp_venues.push({ id: V4, name: 'Pub Four', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  DB.vp_venue_staff.push({ id: 's-v4', venue_id: V4, auth_user_id: HOSTA, role: 'host', display_name: 'Ann (Quiz Co A)' }, { id: 's-v4o', venue_id: V4, auth_user_id: OWNER2, role: 'manager' });
  DB.vp_host_events.push({ id: 'tk4', host_id: HA, venue_id: V4, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-12-01T00:00:00Z' });
  var w1c = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  check('two co-owned pubs: the notice names both', w1c.status === 202 && /Pub A/.test(w1c.body.error) && /Pub Four/.test(w1c.body.error) && w1c.body.ownership_change.length === 2, w1c.body);
  /* Edit venues: another venue added in the same save */
  world(); await takeover();
  var w1d = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [O2V] }, OWNER2);
  check('Edit venues with another venue added: the notice says the other changes are saved, never "Nothing else has changed"', w1d.status === 202 && /Your other changes are saved/.test(w1d.body.error) && !/Nothing else has changed/.test(w1d.body.error), w1d.body.error);

  section('18. REVIEW r2 W2: THE REMOVE QUESTION\'S TAIL ONLY WHEN THE HOST HAS OTHER VENUES');
  var BH2 = readFile('venueplay/app/billing.html'); var BS2 = BH2.split('<script>'); BS2 = BS2[BS2.length - 1]; BS2 = BS2.slice(0, BS2.indexOf('</script>'));
  var la2 = BS2.slice(BS2.indexOf('\n  function hostRemoveAsk(') + 1); la2 = la2.slice(0, la2.indexOf('\n  }\n') + 4);
  var ASK2 = (new Function(la2 + '\nreturn hostRemoveAsk;'))();
  var vs3 = [{ id: A, name: 'Pub A' }, { id: O2V, name: 'Owner Two Pub' }];
  var only = ASK2({ label: 'Ann', venue_ids: [A], co_owner_venues: [A] }, vs3), both = ASK2({ label: 'Ann', venue_ids: [A, O2V], co_owner_venues: [A] }, vs3);
  check('the host is only on the co-owned pub: no "other venues" tail', !/other venues/.test(only), only);
  check('the host is on another venue too: the tail is there', /At your other venues they lose their sign-in straight away\./.test(both), both);

  section('19. REVIEW r2 NIT: A PARTLY DONE TAP SAYS SO');
  world(); await takeover();
  var V5 = U(108);
  DB.vp_venues.push({ id: V5, name: 'Pub Five', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  DB.vp_venue_staff.push({ id: 's-v5', venue_id: V5, auth_user_id: HOSTA, role: 'host' }, { id: 's-v5o', venue_id: V5, auth_user_id: OWNER2, role: 'manager' });
  DB.vp_host_events.push({ id: 'tk5', host_id: HA, venue_id: V5, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-12-01T00:00:00Z' });
  DB.vp_host_events.push({ id: 'ask-a', host_id: HA, venue_id: A, action: 'co_owner_change_pending', detail: { login: HOSTA, takes_effect: '2026-12-20T00:00:00Z' }, at: '2026-11-20T00:00:00Z' });   // Pub A's 30 days are up
  var f19 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u19 = decodeURIComponent(String(url));
    if ((!opts || !opts.method || opts.method === 'GET') && /vp_host_events\?host_id=eq\./.test(u19) && u19.indexOf(V5) >= 0 && /co_owner_change_pending/.test(u19)) return RS(503, 'down');
    return f19(url, opts);
  };
  var p19 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  globalThis.fetch = f19;
  check('Pub A was finished before Pub Five\'s read failed: 503, and the words never say "Nothing was changed"', p19.status === 503 && !hasRow(HOSTA, A) && !/Nothing was changed/.test(p19.body.error || ''), [p19, hasRow(HOSTA, A)]);

  section('20. REVIEW r3 S1: THE FINISH ALWAYS CHANGES THE KEY, AND EVERY RETRY IS SAFE');
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  FAIL['vp_host_events:POST'] = 1;
  await vphCoOwnerDueSweep(ENV, Date.now());
  FAIL = {};
  DB.vp_venue_signing_keys.push({ venue_id: A, k: 'fresh-after-first' });
  at(T0 + 30 * DAY + 3600000 + 60000);
  await vphCoOwnerDueSweep(ENV, Date.now());
  check('the finish record failed once: the next tick changes the key again (harmless) and records the finish once', !hasRow(HOSTA, A) && keyOf(A) !== 'fresh-after-first' && evs('co_owner_change_done').length === 1, [DB.vp_venue_signing_keys, evs('co_owner_change_done').length]);
  /* E1: the staff delete goes through but its answer is lost */
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  var f20 = globalThis.fetch, lost20 = true;
  globalThis.fetch = function (url, opts) {
    if (lost20 && opts && opts.method === 'DELETE' && /vp_venue_staff/.test(String(url))) { lost20 = false; return f20(url, opts).then(function () { return RS(502, 'bad gateway'); }); }
    return f20(url, opts);
  };
  await vphCoOwnerDueSweep(ENV, Date.now());
  globalThis.fetch = f20;
  check('E1 first tick: the row went but the answer was lost: nothing recorded yet', !hasRow(HOSTA, A) && evs('co_owner_change_done').length === 0, evs('co_owner_change_done'));
  at(T0 + 30 * DAY + 3600000 + 60000);
  await vphCoOwnerDueSweep(ENV, Date.now());
  check('E1 next tick: the key IS changed (the removed host keeps no key) and the finish is recorded once', keyOf(A) !== 'oldA' && evs('co_owner_change_done').length === 1, [DB.vp_venue_signing_keys, evs('co_owner_change_done').length]);
  /* E2: the key delete itself fails */
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 30 * DAY + 60000);
  FAIL['vp_venue_signing_keys:DELETE'] = 1;
  await vphCoOwnerDueSweep(ENV, Date.now());
  FAIL = {};
  check('E2 the key delete fails: the finish is NOT recorded and the old key is still there (to be retried)', keyOf(A) === 'oldA' && evs('co_owner_change_done').length === 0, [DB.vp_venue_signing_keys, evs('co_owner_change_done')]);
  at(T0 + 30 * DAY + 3600000 + 60000);
  await vphCoOwnerDueSweep(ENV, Date.now());
  check('E2 next tick: the key is changed and the finish recorded once', keyOf(A) !== 'oldA' && evs('co_owner_change_done').length === 1, [DB.vp_venue_signing_keys, evs('co_owner_change_done').length]);
  /* the takeover record's second try never writes a second row when the first landed and only its answer was lost */
  world();
  var f20b = globalThis.fetch, lostT = true;
  globalThis.fetch = function (url, opts) {
    if (lostT && opts && opts.method === 'POST' && /vp_host_events/.test(String(url)) && /host_venue_taken_over/.test(String(opts.body))) { lostT = false; return f20b(url, opts).then(function () { return RS(502, 'bad gateway'); }); }
    return f20b(url, opts);
  };
  var tk20 = await takeover();
  globalThis.fetch = f20b;
  check('a takeover record that landed with its answer lost is not written twice, and is not reported as missing', tk20.status === 200 && evs('host_venue_taken_over').length === 1 && !/30 days/.test(tk20.body.warning || ''), [evs('host_venue_taken_over').length, tk20.body.warning]);

  section('21. REVIEW r3 NIT 1: A NEW ASK WRITTEN BEFORE A FAILED READ SAYS SO (both routes)');
  function twoCo() {
    world();
    var V6 = U(109);
    DB.vp_venues.push({ id: V6, name: 'Pub Six', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
    DB.vp_venue_staff.push({ id: 's-v6', venue_id: V6, auth_user_id: HOSTA, role: 'host' }, { id: 's-v6o', venue_id: V6, auth_user_id: OWNER2, role: 'manager' });
    DB.vp_host_events.push({ id: 'tk6', host_id: HA, venue_id: V6, action: 'host_venue_taken_over', detail: { host_access: 'kept_co_owner' }, at: '2026-12-01T00:00:00Z' });
    return V6;
  }
  function failPendingAt(v) { var f = globalThis.fetch; globalThis.fetch = function (url, opts) { var u = decodeURIComponent(String(url));
    if ((!opts || !opts.method || opts.method === 'GET') && /vp_host_events\?host_id=eq\./.test(u) && u.indexOf(v) >= 0 && /co_owner_change_pending/.test(u)) return RS(503, 'down');
    return f(url, opts); }; return function () { globalThis.fetch = f; }; }
  var V6a = twoCo(); await takeover(); var undo21 = failPendingAt(V6a);
  var p21 = await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2); undo21();
  check('host-remove: Pub A\'s ask was written, then Pub Six\'s read failed: 503 that says part of it went through', p21.status === 503 && evs('co_owner_change_pending').length === 1 && /Part of it went through/.test(p21.body.error || ''), [p21, evs('co_owner_change_pending').length]);
  var V6b = twoCo(); await takeover(); var undo21b = failPendingAt(V6b);
  var p21b = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [O2V] }, OWNER2); undo21b();
  check('Edit venues: the same', p21b.status === 503 && /Part of it went through/.test(p21b.body.error || ''), p21b);

  section('22. REVIEW r3 NIT 2: RE-TICKING THE PUB DURING THE 30 DAYS ANSWERS HONESTLY (no undo is built)');
  world(); await takeover();
  await call('/account/host-remove', { auth_user_id: HOSTA, all_venues: true }, OWNER2);
  at(T0 + 5 * DAY);
  var rt = await call('/account/staff-set-venues', { auth_user_id: HOSTA, venue_ids: [A] }, OWNER2);
  check('the pub ticked again: never a plain ok; the 30-day notice with the date it still ends on', rt.status === 202 && rt.body.pending === true && /21 January/.test(rt.body.error) && rt.body.ownership_change[0].venue_id === A, rt);

  section('23. REVIEW r3 NIT 3: AN ASK WHOSE PUB IS BACK ON A HOST PLAN (or gone) IS RETIRED, NOT RE-READ FOR EVER');
  world();
  var SKV = '39000000-0000-4000-8000-000000000999';
  DB.vp_venues.push({ id: SKV, name: 'Back on a plan', founding_id: null, group_id: null, host_account_id: HA, status: 'active' });
  DB.vp_host_events.push({ id: 'sk', host_id: HA, venue_id: SKV, action: 'co_owner_change_pending', detail: { login: HOSTA, takes_effect: '2026-12-01T00:00:00Z' }, at: '2026-11-01T00:00:00Z' });
  var n23 = await vphCoOwnerDueSweep(ENV, Date.now());
  var ret = DB.vp_host_events.filter(function (e) { return e.venue_id === SKV && e.action === 'co_owner_change_done'; });
  check('retired with a record that says why (not counted as a finish), nothing deleted', n23 === 0 && ret.length === 1 && ret[0].detail.retired === 'not_own_account', ret);
  var reads23 = 0, f23 = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/vp_venues\?id=eq\./.test(String(url)) && String(url).indexOf(SKV) >= 0) reads23++; return f23(url, opts); };
  await vphCoOwnerDueSweep(ENV, Date.now()); globalThis.fetch = f23;
  check('the next tick does not read that pub again', reads23 === 0, reads23);

  section('24. REVIEW r3 NIT 4: THE REMOVE QUESTION WITH NO NAME STARTS WITH A CAPITAL');
  var BH3 = readFile('venueplay/app/billing.html'); var BS3 = BH3.split('<script>'); BS3 = BS3[BS3.length - 1]; BS3 = BS3.slice(0, BS3.indexOf('</script>'));
  var la3 = BS3.slice(BS3.indexOf('\n  function hostRemoveAsk(') + 1); la3 = la3.slice(0, la3.indexOf('\n  }\n') + 4);
  var q24 = (new Function(la3 + '\nreturn hostRemoveAsk;'))()({ venue_ids: [A], co_owner_venues: [A] }, [{ id: A, name: 'Pub A' }]);
  check('no label: "This person is an owner of Pub A"', /\n\nThis person is an owner of Pub A/.test(q24), q24);

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
