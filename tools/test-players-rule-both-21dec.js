/* WHEN A HOST LEAVES A PUB, THE PUB KEEPS ITS PLAYERS AND THE HOST KEEPS ITS OWN (Dean d31 "BOTH", 21 Dec 2026, INBOX 1294 (e);
   builds/players-rule-both-terms-21dec.md for the proposed Terms words).

   THE RULE, as the code holds it. A player row belongs to the VENUE it was recorded at (vp_players via the session's venue_id,
   vp_captures.venue_id, vp_player_consents.venue_id, v_vp_player_optins.venue_id): a host-plan pub's players are the pub's, whoever
   ran the night (there is no host box at a host-plan pub since 8 Dec). The host's own are the venues it owns itself (its own
   account's venues: its manager/owner row) and its own host-box consents. The only door a host login has to a pub's players is
   the role 'host' staff row at that pub (requireStaff in the game Worker, asked on EVERY request), so "the host stops seeing the
   pub's players" is "the row is gone on every path a host leaves by". Three paths release it (HQ take off / the host's own
   button, the pub's "not our host" link, and, since this change, HQ's takeover by the pub's owner). Nothing is deleted or copied.

     1. host removes a pub: its row at the pub goes, the pub's rows are all still there untouched, its own venue is untouched
     2. the pub's own login still reads; the host's other pub still reads; an ex-host's reads at the pub are refused
     3. HQ takes it off / the pub says "not our host": the same
     4. TAKEOVER by the owner (the leak this change closes): the host's row is released with the link, the owner reads, the
        ex-host's opt-in export has none of the pub's rows and its own venue's rows only
     5. two logins at one pub: the plan host and its team host go, the pub's own (pub-made) host row stays
     6. per request: a token held from before reads nothing after (the check is the staff row, not the token)
     7. re-added later: the host regains access (a fresh link makes a fresh row)

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-players-rule-both-21dec.js */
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

/* THE GAME WORKER'S OWN GATE, the real source, run over the same fake database: staff at THIS venue, asked on every request. */
var GSRC = readFile('venueplay-backend/worker/venueplay-game.js');
var gs = GSRC.indexOf('async function requireStaff('), ge = GSRC.indexOf('/* An owner can switch OFF an individual manager');
var vs = GSRC.indexOf('async function assertVenueActive('), ve = GSRC.indexOf('/* THE SAME KILL-SWITCH ON ROWS ALREADY READ');
var GATE = (new Function('sbGet', 'enc', 'assertUuid', 'httpError', GSRC.slice(vs, ve) + '\n' + GSRC.slice(gs, ge) + '\n return requireStaff;'))(
  async function (env, table, q) { var qq = parseQ(q); return JSON.parse(JSON.stringify(tbl(table).filter(function (r) { return match(r, qq); }))); },
  encodeURIComponent, function () {}, function (status, msg) { var e = new Error(msg); e.status = status; return e; });
async function mayReadVenue(uid, venue) { try { var s = await GATE({}, uid, venue); return !!s; } catch (e) { return e.status === 403 ? false : 'ERR ' + e.message; } }

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTT = U(11), HOSTP = U(12), PUBLOGIN = U(13), OWNER2 = U(14);
var A = U(101), B = U(102), H = U(103);                 // pub A, pub B (the host's other pub), the host's OWN venue H
var HA = U(201), F1 = U(401), F2 = U(402), LA = U(301), LB = U(302), TEAM1 = U(501);
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-21T02:00:00Z'));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; ERRS = [];
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }];
  DB.venueplay_founding = [{ id: F1, contact_email: 'hosta@example.invalid', status: 'active', plan: 'standard' }, { id: F2, contact_email: 'pub2@example.invalid', status: 'active', plan: 'standard' }];
  DB.vp_venues = [
    { id: A, name: 'Pub A', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: null, status: 'active', max_players: 10 },
    { id: B, name: 'Pub B', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: null, status: 'active', max_players: 10 },
    { id: H, name: 'Host Own Bar', founding_id: F1, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 40 }];
  DB.vp_venue_staff = [
    { id: 's-a', venue_id: A, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true } },
    { id: 's-b', venue_id: B, auth_user_id: HOSTA, role: 'host', hosted_by: { trivia: true } },
    { id: 's-h', venue_id: H, auth_user_id: HOSTA, role: 'manager', is_account_owner: true },
    { id: 's-t', venue_id: A, auth_user_id: HOSTT, role: 'host' },
    { id: 's-p', venue_id: A, auth_user_id: HOSTP, role: 'host' },
    { id: 's-pl', venue_id: A, auth_user_id: PUBLOGIN, role: 'manager', is_account_owner: false }];
  DB.vp_venue_signing_keys = [{ venue_id: A, k: 'oldA' }, { venue_id: B, k: 'oldB' }];
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA, host_id: HA, venue_id: A, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null },
    { id: LB, host_id: HA, venue_id: B, games: ['trivia'], nights: [], team_count: 6, pending_team_count: null, status: 'active', started_at: '2026-11-03T00:00:00Z', ended_at: null }];
  DB.vp_host_events = [
    { id: 'e1', host_id: HA, venue_id: A, action: 'host_venue_linked', detail: { staff_made: true, link_id: LA }, at: '2026-11-01T00:00:00Z' },
    { id: 'e2', host_id: HA, venue_id: B, action: 'host_venue_linked', detail: { staff_made: true, link_id: LB }, at: '2026-11-03T00:00:00Z' }];
  DB.vp_host_team = [{ id: TEAM1, host_id: HA, auth_user_id: HOSTT, display_name: 'Sam', mobile: '0491570011', venue_ids: [A], staff_made: [A], can_see_bills: false, can_remove_venues: false, created_at: '2026-11-05T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_host_brands = [];
  /* THE PLAYERS: the pub's, and the host's own bar's. Each carries its venue id. */
  DB.vp_players = [{ id: 'pl-a1', session_id: 'se-a', first_name: 'Pat', mobile: '+61400000001', marketing_optin: true }, { id: 'pl-h1', session_id: 'se-h', first_name: 'Hal', mobile: '+61400000009', marketing_optin: true }];
  DB.vp_sessions = [{ id: 'se-a', venue_id: A, status: 'ended' }, { id: 'se-h', venue_id: H, status: 'ended' }];
  DB.vp_captures = [{ id: 'cp-a1', venue_id: A, first_name: 'Cat', mobile: '+61400000002', marketing_optin: true }];
  DB.vp_player_consents = [{ id: 'co-a1', venue_id: A, party: 'venue', granted: true }, { id: 'co-h1', venue_id: H, party: 'venue', granted: true }];
  DB.v_vp_player_optins = [
    { venue_id: A, first_name: 'Pat', last_name: 'Pub', email: 'pat-pub@example.invalid', mobile: '+61400000001', postcode: '4000', opted_in_at: '2026-12-01T00:00:00Z', src: 'player', row_id: 'pl-a1' },
    { venue_id: H, first_name: 'Hal', last_name: 'Own', email: 'hal-own@example.invalid', mobile: '+61400000009', postcode: '4000', opted_in_at: '2026-12-02T00:00:00Z', src: 'player', row_id: 'pl-h1' }];
}
function playerData() { return JSON.stringify([DB.vp_players, DB.vp_sessions, DB.vp_captures, DB.vp_player_consents, DB.v_vp_player_optins]); }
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
function exportOf(uid, venue) { return call('/account/optin-export', {}, uid, venue ? { 'X-VP-Venue': venue } : {}); }
function csvHas(r, s) { return r.status === 200 && String(r.body.csv || '').indexOf(s) >= 0; }
function link(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function hasRow(uid, v) { return DB.vp_venue_staff.some(function (s) { return s.auth_user_id === uid && s.venue_id === v; }); }

(async function () {
  section('0. BEFORE: what a host login reads');
  world();
  check('the host reads pub A, pub B and its own bar H (staff there)', (await mayReadVenue(HOSTA, A)) === true && (await mayReadVenue(HOSTA, B)) === true && (await mayReadVenue(HOSTA, H)) === true);
  var pre = await exportOf(HOSTA, A);
  check('the host\'s opt-in export is its OWN account only: its bar\'s list, never the pub\'s (the host row is not an owner or manager row)',
    csvHas(pre, 'hal-own@example.invalid') && !csvHas(pre, 'pat-pub@example.invalid'), pre);

  section('1. THE HOST REMOVES PUB A (its own button): its access to the pub\'s players goes, nothing else does');
  world(); var before = playerData();
  var rm = await call('/host-plan/venue-remove', { link_id: LA }, HOSTA);
  check('removed (200) and the link has ended', rm.status === 200 && rm.body.ok === true && link(LA).status === 'ended', rm);
  check('the ex-host\'s reads at pub A are refused (403), on the very next request', (await mayReadVenue(HOSTA, A)) === false);
  check('its reads at its other pub B and its own bar H are fine', (await mayReadVenue(HOSTA, B)) === true && (await mayReadVenue(HOSTA, H)) === true);
  check('the pub\'s own login still reads pub A', (await mayReadVenue(PUBLOGIN, A)) === true);
  check('nothing was deleted or copied: every player, capture, consent and opt-in row is byte for byte as before', playerData() === before);
  check('the host\'s own venue H and its row there are untouched', hasRow(HOSTA, H) && hasRow(HOSTA, B) && !hasRow(HOSTA, A));
  var post = await exportOf(HOSTA, A);
  check('the ex-host\'s opt-in export (naming pub A) never has the pub\'s rows; its own bar\'s rows are all it gets', csvHas(post, 'hal-own@example.invalid') && !csvHas(post, 'pat-pub@example.invalid'), post);

  section('2. HQ TAKES IT OFF: the same');
  world(); before = playerData();
  var hq = await call('/admin/host-plan/venue-end', { link_id: LA, reason: 'test' }, ADMIN);
  check('HQ take off: 200, host row gone, pub login stays, no data moved', hq.status === 200 && !hasRow(HOSTA, A) && hasRow(PUBLOGIN, A) && playerData() === before, hq);
  check('HQ take off: the ex-host reads nothing at A, still reads B and H', (await mayReadVenue(HOSTA, A)) === false && (await mayReadVenue(HOSTA, B)) === true && (await mayReadVenue(HOSTA, H)) === true);

  section('3. TAKEOVER BY THE PUB\'S OWNER (the old code left the host row, so the ex-host kept the pub\'s live console and lookups)');
  world(); before = playerData();
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  var tk = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'owner took it back' }, ADMIN);
  check('moved to the owner\'s account (200)', tk.status === 200 && tk.body.ok === true && DB.vp_venues.filter(function (v) { return v.id === A; })[0].founding_id === F2, tk);
  check('the ex-host\'s row at the pub is released with the link; the answer says so', !hasRow(HOSTA, A) && tk.body.host_login_kept === false, [tk.body, DB.vp_venue_staff.filter(function (s) { return s.venue_id === A; })]);
  check('the ex-host reads nothing at pub A; its other pub B and its own bar H are fine', (await mayReadVenue(HOSTA, A)) === false && (await mayReadVenue(HOSTA, B)) === true && (await mayReadVenue(HOSTA, H)) === true);
  check('the pub\'s owner reads pub A (its manager row was made) and its pub login still does', (await mayReadVenue(OWNER2, A)) === true && (await mayReadVenue(PUBLOGIN, A)) === true);
  check('nothing was deleted or copied by the takeover', playerData() === before);
  var ownerExp = await exportOf(OWNER2, A), exExp = await exportOf(HOSTA, A);
  check('the pub owner\'s opt-in export has the pub\'s opt-ins', csvHas(ownerExp, 'pat-pub@example.invalid') && !csvHas(ownerExp, 'hal-own@example.invalid'), ownerExp);
  check('the ex-host\'s opt-in export, taken after, has none of the pub\'s opt-ins (only its own bar\'s)', csvHas(exExp, 'hal-own@example.invalid') && !csvHas(exExp, 'pat-pub@example.invalid'), exExp);
  check('the takeover record says what happened to the host\'s access', DB.vp_host_events.some(function (e) { return e.action === 'host_venue_taken_over' && e.detail && e.detail.host_access === 'removed'; }), DB.vp_host_events);
  /* A retry (the link already ended, the first try stopped half way) still releases the row. */
  world();
  DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-12-21T01:00:00Z';
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  var tk2 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'retry' }, ADMIN);
  check('a retry after the link ended releases the host row too', tk2.status === 200 && !hasRow(HOSTA, A), [tk2, DB.vp_venue_staff.filter(function (s) { return s.venue_id === A; })]);
  /* THE RETRY WHOSE ENDED-LINK READ FAILS must stop (503), not answer "taken off" and leave the row (review r1 M1). */
  world();
  DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-12-21T01:00:00Z';
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  FAIL['vp_host_venues:GET'] = 1;
  var tk4 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'flaky retry' }, ADMIN);
  check('a failed ended-link read answers 503, moves nothing (the pub stays the host\'s shell) and never says the host was taken off',
    tk4.status === 503 && DB.vp_venues.filter(function (v) { return v.id === A; })[0].founding_id === null && tk4.body.host_login_kept !== false, tk4);
  FAIL = {};
  var tk5 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'retry again' }, ADMIN);
  check('the next retry finishes it: the row is gone and the answer says the TV links were reset', tk5.status === 200 && !hasRow(HOSTA, A) && tk5.body.host_login_kept === false && /TV links were reset/.test((tk5.body.next || []).join(' ')), tk5);
  /* what HQ is told is what is there: a plan-made row that survives a release stops the move */
  world();
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var r = realFetch(url, opts);
    if (opts && opts.method === 'DELETE' && /vp_venue_staff/.test(String(url))) { DB.vp_venue_staff.push({ id: 's-ghost', venue_id: A, auth_user_id: HOSTA, role: 'host' }); }
    return r;
  };
  var tk6 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'row reappears' }, ADMIN);
  globalThis.fetch = realFetch;
  check('a host row still there after the release answers 503 and the pub is not moved', tk6.status === 503 && DB.vp_venues.filter(function (v) { return v.id === A; })[0].founding_id === null, tk6);

  /* THE EX-HOST ALSO HOLDS A ROW THE PUB MADE (any role): the plan's host row goes, the other stays, and the answer says so plainly (review r2 S1). */
  world(); DB.vp_venue_staff = DB.vp_venue_staff.filter(function (s) { return !(s.venue_id === A && s.auth_user_id === HOSTA); });
  DB.vp_venue_staff.push({ id: 's-hm', venue_id: A, auth_user_id: HOSTA, role: 'manager', is_account_owner: false });
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  var tk7 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'also manager' }, ADMIN);
  check('a manager row the pub made stays, the answer says host_login_kept with the role and "made by the pub", and does not say the login was taken off',
    tk7.status === 200 && hasRow(HOSTA, A) && tk7.body.host_login_kept === true && tk7.body.host_login_role === 'manager' && /manager/.test((tk7.body.next || []).join(' ')) && /made by the pub/.test((tk7.body.next || []).join(' ')) && !/has been taken off/.test((tk7.body.next || []).join(' ')), tk7.body);
  /* The row the host plan did NOT make is not ours to take. */
  world(); DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.venue_id !== A; });
  DB.vp_venue_staff.push({ id: 's-o2', venue_id: U(105), auth_user_id: OWNER2, role: 'owner', is_account_owner: true });
  DB.vp_venues.push({ id: U(105), name: 'Owner Two Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active', max_players: 10 });
  var tk3 = await call('/admin/host-plan/venue-takeover', { venue_id: A, host_id: HA, founding_id: F2, reason: 'not ours' }, ADMIN);
  check('a host row the plan did not make stays (the pub made it) and the answer says the login stays', tk3.status === 200 && hasRow(HOSTA, A) && tk3.body.host_login_kept === true && /login stays/.test((tk3.body.next || []).join(' ')), tk3.body);

  section('4. TWO LOGINS AT ONE PUB: the plan host and its team host go with the link, the pub\'s own host row stays');
  world(); before = playerData();
  var rm2 = await call('/host-plan/venue-remove', { link_id: LA }, HOSTA);
  check('removed', rm2.status === 200, rm2);
  check('the plan host and its team host are refused at A', (await mayReadVenue(HOSTA, A)) === false && (await mayReadVenue(HOSTT, A)) === false);
  check('the host row the PUB made (HOSTP) and the pub\'s login stay: the pub decides who else it lets in', (await mayReadVenue(HOSTP, A)) === true && (await mayReadVenue(PUBLOGIN, A)) === true);
  check('no data moved', playerData() === before);

  section('5. PER REQUEST: a token held from before leaves no access (the gate reads the staff row each time)');
  world();
  var held = HOSTA;   // the same signed-in login, no cached venue claim anywhere
  check('before: reads A', (await mayReadVenue(held, A)) === true);
  await call('/host-plan/venue-remove', { link_id: LA }, HOSTA);
  check('after: the same token is refused at A on the next call, and again on a repeat', (await mayReadVenue(held, A)) === false && (await mayReadVenue(held, A)) === false);
  var inflight = await exportOf(held, A);
  check('an opt-in export started with that token after the leave has none of the pub\'s rows', !csvHas(inflight, 'pat-pub@example.invalid'), inflight);

  section('6. RE-ADDED LATER: a fresh link makes a fresh row and the host reads the pub again');
  world();
  await call('/host-plan/venue-remove', { link_id: LA }, HOSTA);
  check('left: refused', (await mayReadVenue(HOSTA, A)) === false);
  var re = await call('/admin/host-plan/venue-link', { host_id: HA, venue_id: A, games: ['trivia'], nights: [], team_count: 12 }, ADMIN);
  check('HQ links it again (200)', re.status === 200, re);
  check('the host reads pub A again, and still does not get the pub\'s opt-in export', (await mayReadVenue(HOSTA, A)) === true && !csvHas(await exportOf(HOSTA, A), 'pat-pub@example.invalid'));

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
