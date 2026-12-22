/* A HOST PUB TAKEN OVER BY ITS OWNER (new-05, Fri 4 Dec 2026; builds/row-host-q1-3dec/TAKEOVER-RULE-SPEC.md,
   builds/row-tue15-takeover-4dec.md). POST /admin/host-plan/venue-takeover, RUN through the REAL billing Worker
   (tools/rig-billing-worker.js) and its real router, with the database rules the rig does not model added here:
   PATCH return=representation, migration 247's guard (who bills a venue cannot change while a host link is active)
   and its one-billing-parent rule.

     1. route auth: HQ owner or accounts only; switch off = the unknown-route answer; nothing written for anyone else
     2. refusals: not a host pub, another host's pub, an unknown host, an unknown owner account, no reason, a game on;
        each changes nothing
     3. the same-write rule: the move is ONE PATCH carrying founding_id, host_account_id null and terms_required true;
        a pub that already has its own acceptance keeps its flag (never re-held)
     4. failure order: the hold is written FIRST, so a failure at any later step leaves the pub held, and a retry
        finishes the job
     5. the record: one vp_host_events host_venue_taken_over row and one vp_admin_audit row (who, from host, to
        account, reason, held, when)
     6. billing untouched: no Stripe call, no bill, no host account, no owner account, no other link
     7. review fixes (builds/review-tue15-takeover-4dec.md): M1 the owner's login gets the pub and can accept the Terms;
        M2/S1 a read back that fails or does not match is recorded and answered as moved, with a warning; M3 the reason
        fits 235's ended_reason rule (modelled here); S2 the answer says nobody bills the pub and the host login stays;
        S6 an account that is not open is refused

   Run from the repo root:  jsc venueplay-backend/worker/host-takeover.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 600) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var ERRS = []; console.error = function () { ERRS.push(Array.prototype.join.call(arguments, ' ')); };

/* THE DATABASE'S OWN RULES, for the two tables this route writes. */
var LOG = [], BREAK = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  LOG.push({ url: u, method: method, table: t, body: opts && opts.body ? JSON.parse(opts.body) : null });
  var bk = t && BREAK[t + ':' + method];
  if (bk && bk.n > 0 && (!bk.when || bk.when(JSON.parse(opts.body || 'null')))) { bk.n--; return RS(503, 'down'); }
  if (t && (t === 'vp_venues' || t === 'vp_host_venues') && method === 'PATCH') {
    var q = parseQ(m[2]), o = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    // 235's vp_host_venues_shape: ended_reason at most 200 letters (review M3).
    if (t === 'vp_host_venues' && o.ended_reason != null && String(o.ended_reason).length > 200)
      return RS(400, { code: '23514', message: 'new row for relation "vp_host_venues" violates check constraint "vp_host_venues_shape"' });
    if (t === 'vp_venues') {
      for (var i = 0; i < hit.length; i++) {
        var after = Object.assign({}, hit[i], o);
        var payerChange = ['founding_id', 'group_id', 'host_account_id'].some(function (k) { return (hit[i][k] || null) !== (after[k] || null); });
        // 247: one billing parent, and no change of payer under an ACTIVE link of another host.
        if ([after.founding_id, after.group_id, after.host_account_id].filter(function (x) { return x != null; }).length !== 1)
          return RS(400, { code: '23514', message: 'new row violates check constraint "vp_venues_one_billing_parent"' });
        if (payerChange && tbl('vp_host_venues').some(function (l) { return l.venue_id === hit[i].id && l.status === 'active' && l.host_id !== (after.host_account_id || null); }))
          return RS(400, { code: '23514', message: 'VP_BILLING_PARENT: venue has an active host plan link, so who bills it cannot change.' });
      }
    }
    hit.forEach(function (r) { for (var k in o) r[k] = o[k]; });
    return /return=representation/.test(((opts && opts.headers) || {}).Prefer || '') ? RS(200, JSON.parse(JSON.stringify(hit))) : RS(204, '');
  }
  return rigFetch(url, opts);
};

function U(n) { return '36000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), ACCTS = U(2), STAFFADM = U(3), HOSTA = U(10), VENUELOGIN = U(12);
var V1 = U(101), V2 = U(102), VPAY = U(104), VGRP = U(105), VACC = U(106), VNOHOST = U(107), VGHOST = U(108);
var HA = U(201), HB = U(202), HGONE = U(299), LA1 = U(301), LB2 = U(302), LA3 = U(303);
var F1 = U(401), F2 = U(402), F3 = U(403), F4 = U(404), F5 = U(405), FNONE = U(499);
var OWNER1 = U(20), OWNER5A = U(21), OWNER5B = U(22), VOWN1 = U(111), VOWN3 = U(113), VOWN4 = U(114), VOWN5 = U(115);
var REASON = 'The owner signed up and asked for the pub on their own account';
function world() {
  Date.now = function () { return Date.parse('2026-12-15T02:00:00Z'); };
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; BREAK = {}; ERRS = [];
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' }, { auth_user_id: STAFFADM, label: 'Helper', role: 'staff' }];
  DB.venueplay_founding = [{ id: F1, contact_email: 'owner1@example.invalid', status: 'active' }, { id: F2, contact_email: 'owner2@example.invalid', status: 'card_on_file' },
    { id: F3, contact_email: 'owner3@example.invalid', status: 'comp' }, { id: F4, contact_email: 'owner4@example.invalid', status: 'cancelled' },
    { id: F5, contact_email: 'owner5@example.invalid', status: 'active' }];
  DB.vp_venues = [
    { id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, host_account_id: HB, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VACC, name: 'Ticked Inn', founding_id: null, group_id: null, host_account_id: HA, terms_required: false, compliance_accepted_at: '2026-11-10T01:00:00Z', status: 'active' },
    { id: VPAY, name: 'Paying Pub', founding_id: F2, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VGRP, name: 'Group Pub', founding_id: null, group_id: 'g-1', host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VNOHOST, name: 'Nobody Arms', founding_id: null, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VGHOST, name: 'Ghost Hotel', founding_id: null, group_id: null, host_account_id: HGONE, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VOWN1, name: 'Owner One Bowls', founding_id: F1, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: '2026-10-01T00:00:00Z', status: 'active' },
    { id: VOWN3, name: 'Comp Club', founding_id: F3, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VOWN4, name: 'Closed Club', founding_id: F4, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' },
    { id: VOWN5, name: 'Two Owners Club', founding_id: F5, group_id: null, host_account_id: null, terms_required: false, compliance_accepted_at: null, status: 'active' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: VPAY, auth_user_id: VENUELOGIN, role: 'owner', is_account_owner: true },
    { id: 's2', venue_id: V1, auth_user_id: HOSTA, role: 'host' },
    { id: 's3', venue_id: VOWN1, auth_user_id: OWNER1, role: 'manager', is_account_owner: true },
    { id: 's4', venue_id: VOWN3, auth_user_id: U(23), role: 'manager', is_account_owner: false },
    { id: 's5', venue_id: VOWN5, auth_user_id: OWNER5A, role: 'owner', is_account_owner: true },
    { id: 's6', venue_id: VOWN5, auth_user_id: OWNER5B, role: 'manager', is_account_owner: true }];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: U(11), trading_name: 'Quiz Co B', contact_name: 'Bob', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: LA1, host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: LB2, host_id: HB, venue_id: V2, games: ['musical'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' },
    { id: LA3, host_id: HA, venue_id: VACC, games: ['trivia'], nights: [], team_count: 5, pending_team_count: 4, status: 'active', started_at: '2026-11-03T00:00:00Z' }];
  DB.vp_host_bills = [{ id: 'b1', host_id: HA, period_start: '2026-12-01', period_end: '2027-01-01', amount_cents: 4250, status: 'recorded' }];
  DB.vp_host_events = []; DB.vp_admin_audit = []; DB.vp_sessions = [];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(body, who) {
  var res = await _d.fetch(req('/admin/host-plan/venue-takeover', body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function V(id) { return DB.vp_venues.filter(function (v) { return v.id === id; })[0]; }
function L(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function writes() { return LOG.filter(function (l) { return l.method !== 'GET' && l.method !== 'HEAD'; }); }
function snap() { return JSON.stringify([DB.vp_venues, DB.vp_host_venues, DB.vp_host_events, DB.vp_admin_audit, DB.vp_host_bills, DB.vp_host_accounts, DB.venueplay_founding, DB.vp_venue_staff]); }
function ask(over) { return Object.assign({ venue_id: V1, host_id: HA, founding_id: F1, reason: REASON }, over || {}); }

(async function () {
  section('1. ROUTE AUTH: HQ owner or accounts only, and nothing written for anyone else');
  world();
  var before = snap();
  delete ENV.VPH_HOST_PLAN;
  var unknown = await _d.fetch(req('/no-such-route-at-all', {}, { Authorization: 'Bearer ' + ADMIN }), ENV);
  var off = await call(ask(), ADMIN);
  check('switch OFF: the unknown-route answer, word for word', off.status === 404 && off.raw === unknown.body, off);
  ENV.VPH_HOST_PLAN = '1'; LOG = [];
  var nob = await call(ask(), null), vl = await call(ask(), VENUELOGIN), host = await call(ask(), HOSTA), st = await call(ask(), STAFFADM);
  check('nobody signed in 401; a venue login, the host itself and a staff HQ admin 403', nob.status === 401 && vl.status === 403 && host.status === 403 && st.status === 403, [nob.status, vl.status, host.status, st.status]);
  check('none of them wrote anything, and no venue or host table was even read', writes().length === 0 && snap() === before &&
    !LOG.some(function (l) { return /vp_venues|vp_host_/.test(l.table || ''); }), LOG.map(function (l) { return l.method + ' ' + l.table; }));
  var acc = await call(ask(), ACCTS);
  check('an HQ accounts admin may (the same roles as every host plan HQ route)', acc.status === 200 && acc.body.ok === true && V(V1).founding_id === F1, acc);

  section('2. REFUSALS: each one changes nothing');
  var cases = [
    ['a pub with its own account', ask({ venue_id: VPAY }), 409, 'not_host_venue'],
    ['a group pub', ask({ venue_id: VGRP }), 409, 'not_host_venue'],
    ['a pub with no host', ask({ venue_id: VNOHOST }), 409, 'not_host_venue'],
    ['another host\'s pub', ask({ venue_id: V2 }), 409, 'other_host'],
    ['an unknown host', ask({ venue_id: VGHOST, host_id: HGONE }), 404, 'unknown_host'],
    ['an unknown owner account', ask({ founding_id: FNONE }), 404, 'unknown_account'],
    ['no such pub', ask({ venue_id: U(777) }), 404, null],
    ['no reason', ask({ reason: '   ' }), 400, null],
    ['a host id that is not an id', ask({ host_id: 'Quiz Co A' }), 400, null]];
  for (var c = 0; c < cases.length; c++) {
    world(); before = snap(); LOG = [];
    var r = await call(cases[c][1], ADMIN);
    check('refused: ' + cases[c][0] + ' (' + cases[c][2] + ', "Nothing was changed" or a question), and nothing written',
      r.status === cases[c][2] && (cases[c][3] == null || r.body.code === cases[c][3]) && writes().length === 0 && snap() === before, [r, writes()]);
  }
  world(); DB.vp_sessions = [{ id: 'g1', venue_id: V1, status: 'running', created_at: '2026-12-15T01:30:00Z' }]; before = snap(); LOG = [];
  var run = await call(ask(), ADMIN);
  check('a game running there: 409 with running: true, nothing written; HQ must say running_ok to go on', run.status === 409 && run.body.running === true && writes().length === 0 && snap() === before, run);
  world(); FAIL['vp_sessions:GET'] = 1; before = snap(); LOG = [];
  var unk = await call(ask(), ADMIN);
  check('the game check cannot be read: 503 "Nothing was changed", nothing written (never read as "no game on")', unk.status === 503 && /Nothing was changed/.test(unk.body.error) && writes().length === 0 && snap() === before, unk);
  world(); DB.vp_sessions = [{ id: 'g1', venue_id: V1, status: 'running', created_at: '2026-12-15T01:30:00Z' }];
  var runOk = await call(ask({ running_ok: true }), ADMIN);
  check('running_ok: true goes on', runOk.status === 200 && V(V1).founding_id === F1, runOk);

  section('3. THE SAME-WRITE RULE');
  world(); LOG = [];
  var ok = await call(ask(), ADMIN);
  var v1 = V(V1);
  check('moved: the owner\'s account bills it, no host, and HELD (terms_required true, no acceptance yet)',
    ok.status === 200 && ok.body.ok === true && ok.body.held === true && v1.founding_id === F1 && v1.host_account_id === null && v1.group_id === null && v1.terms_required === true && v1.compliance_accepted_at === null, [ok, v1]);
  var moves = writes().filter(function (l) { return l.table === 'vp_venues' && l.body && 'founding_id' in l.body; });
  check('the move is ONE PATCH with founding_id, host_account_id null AND terms_required true in the same body, conditional on the row being the host\'s shell with no acceptance',
    moves.length === 1 && moves[0].method === 'PATCH' && moves[0].body.founding_id === F1 && moves[0].body.host_account_id === null && moves[0].body.terms_required === true &&
    /host_account_id=eq\./.test(moves[0].url) && /founding_id=is\.null/.test(moves[0].url) && /group_id=is\.null/.test(moves[0].url) && /compliance_accepted_at=is\.null/.test(moves[0].url), moves);
  check('the host\'s link has ended (the host stops being billed for it); a host row the plan did NOT make (this rig has no link event) is kept for the owner to remove',
    L(LA1).status === 'ended' && /taken over by its owner/.test(L(LA1).ended_reason) && DB.vp_venue_staff.some(function (s) { return s.venue_id === V1 && s.role === 'host'; }), [L(LA1), DB.vp_venue_staff]);
  world(); LOG = [];
  var acc2 = await call(ask({ venue_id: VACC }), ADMIN);
  var va = V(VACC);
  check('a pub with its own acceptance on record: moved, flag UNCHANGED (false), never re-held, and no write ever sets terms_required on it',
    acc2.status === 200 && acc2.body.held === false && va.founding_id === F1 && va.host_account_id === null && va.terms_required === false &&
    !writes().some(function (l) { return l.table === 'vp_venues' && l.body && l.body.terms_required === true && LOG.indexOf(l) >= 0 && va.terms_required !== false; }) &&
    writes().filter(function (l) { return l.table === 'vp_venues' && l.body && 'founding_id' in l.body; }).every(function (l) { return !('terms_required' in l.body) || /compliance_accepted_at=is\.null/.test(l.url); }), [acc2, va]);
  world(); LOG = [];
  /* The row changes under it: another tab moved it to a group a moment ago (after the read, before the move). */
  BREAK = {}; var once = true;
  var raceFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (once && /vp_host_venues/.test(String(url)) && (opts && opts.method) === 'PATCH') { once = false; V(V1).host_account_id = HB; }
    return raceFetch(url, opts);
  };
  var race = await call(ask(), ADMIN);
  globalThis.fetch = raceFetch;
  check('the row changed under it (another host now): 409, not moved, and nothing set its founding_id', race.status === 409 && V(V1).founding_id === null && V(V1).host_account_id === HB, [race, V(V1)]);

  section('4. FAILURE ORDER: the hold is FIRST, so any failure leaves the pub held; a retry finishes');
  world(); LOG = [];
  await call(ask(), ADMIN);
  var order = writes().map(function (l) { return l.table + (l.body && 'founding_id' in l.body ? ':move' : l.body && l.body.terms_required === true ? ':hold' : ''); });
  check('order: hold, then end the link, then the move, then the record', order.slice(0, 3).join(' > ') === 'vp_venues:hold > vp_host_venues > vp_venues:move' &&
    order.indexOf('vp_host_events') > 2 && order.indexOf('vp_admin_audit') > 2, order);
  world(); BREAK['vp_venues:PATCH'] = { n: 1, when: function (b) { return b && b.terms_required === true && !('founding_id' in b); } }; before = snap(); LOG = [];
  var h1 = await call(ask(), ADMIN);
  check('the hold fails: 503 "Nothing was moved", nothing else written', h1.status === 503 && /Nothing was moved/.test(h1.body.error) && snap() === before && V(V1).host_account_id === HA, [h1, writes()]);
  world(); BREAK['vp_host_venues:PATCH'] = { n: 1 }; LOG = [];
  var e1 = await call(ask(), ADMIN);
  check('ending the link fails: 503, the pub is HELD and still on the host (never a pub that runs with nobody on record)',
    e1.status === 503 && e1.body.held === true && V(V1).terms_required === true && V(V1).host_account_id === HA && V(V1).founding_id === null && L(LA1).status === 'active', [e1, V(V1)]);
  var e2 = await call(ask(), ADMIN);
  check('the retry finishes the job', e2.status === 200 && V(V1).founding_id === F1 && V(V1).terms_required === true && L(LA1).status === 'ended', e2);
  world(); BREAK['vp_venues:PATCH'] = { n: 1, when: function (b) { return b && 'founding_id' in b; } }; LOG = [];
  var m1 = await call(ask(), ADMIN);
  check('the move fails: 503, link ended, pub HELD and still the host\'s row (no payer change), no record written yet',
    m1.status === 503 && m1.body.held === true && m1.body.link_ended === true && V(V1).terms_required === true && V(V1).host_account_id === HA && V(V1).founding_id === null &&
    DB.vp_host_events.length === 0, [m1, V(V1)]);
  var m2 = await call(ask(), ADMIN);
  check('the retry finishes (no active link left is fine), and the record says no link was ended this time',
    m2.status === 200 && V(V1).founding_id === F1 && V(V1).host_account_id === null && V(V1).terms_required === true && m2.body.link_ended === false &&
    DB.vp_host_events.length === 1, [m2, DB.vp_host_events]);
  world(); LOG = [];
  /* 247 itself: a move attempted while the link is still active is refused by the database (the Worker never tries). */
  var g247 = await fetch(ENV.SUPABASE_URL + '/rest/v1/vp_venues?id=eq.' + V1, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ founding_id: F1, host_account_id: null }) });
  check('(the rig models 247: a payer change under an active link is refused, so the link MUST end before the move)', g247.status === 400 && V(V1).founding_id === null, g247.status);

  section('5. THE RECORD: one host event and one HQ audit row');
  world(); LOG = [];
  var rec = await call(ask(), ADMIN);
  var he = DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_taken_over'; }), au = DB.vp_admin_audit.filter(function (e) { return e.action === 'host_venue_taken_over'; });
  check('vp_host_events: ONE host_venue_taken_over row on the host and the pub: who (HQ id + label), from host, to account, reason, held, links ended, when',
    he.length === 1 && he[0].host_id === HA && he[0].venue_id === V1 && he[0].actor === ADMIN && he[0].actor_label === 'Dean' &&
    he[0].detail.from_host === HA && he[0].detail.from_host_name === 'Quiz Co A' && he[0].detail.to_founding_id === F1 && he[0].detail.reason === REASON &&
    he[0].detail.held === true && he[0].detail.links_ended.join() === LA1 && he[0].detail.at === '2026-12-15T02:00:00.000Z', he);
  check('vp_admin_audit: ONE row, target venue:<id>, the same detail, by Dean', au.length === 1 && au[0].target === 'venue:' + V1 && au[0].actor_admin === ADMIN &&
    au[0].actor_label === 'Dean' && au[0].detail.to_founding_id === F1 && au[0].detail.from_host === HA && rec.body.recorded === true, au);
  world(); BREAK['vp_host_events:POST'] = { n: 2 }; LOG = [];   // tried twice since review r1 S5 (both owners): both fail here
  var nr = await call(ask(), ADMIN);
  check('the host event cannot be written: the move stands (never undone), the answer says recorded false with a warning, it is logged, the HQ audit row is still written',
    nr.status === 200 && nr.body.recorded === false && /did not save/.test(nr.body.warning) && V(V1).founding_id === F1 &&
    ERRS.some(function (l) { return /\[host-takeover\] EVENT NOT RECORDED/.test(l); }) && DB.vp_admin_audit.length === 1, [nr, ERRS]);

  section('6. BILLING UNTOUCHED');
  world(); before = JSON.stringify([DB.vp_host_bills, DB.vp_host_accounts, DB.venueplay_founding, DB.vp_venue_staff.slice(), L(LB2)]); LOG = [];
  await call(ask(), ADMIN); await call(ask({ venue_id: VACC }), ADMIN);
  var tables = writes().map(function (l) { return l.table; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
  var staffWrites = writes().filter(function (l) { return l.table === 'vp_venue_staff'; });
  check('no Stripe call, no email; writes only vp_venues, vp_host_venues, vp_host_events, vp_admin_audit, and vp_venue_staff only to ADD the owner\'s row (one per pub, never a change or a delete)',
    stripeCalls.length === 0 && sent.length === 0 && tables.join() === 'vp_admin_audit,vp_host_events,vp_host_venues,vp_venue_staff,vp_venues' &&
    staffWrites.length === 2 && staffWrites.every(function (l) { return l.method === 'POST' && l.body.auth_user_id === OWNER1 && l.body.role === 'manager'; }), [stripeCalls.length, sent.length, tables, staffWrites]);
  check('bills, host accounts, owner accounts, staff rows and the other host\'s link are byte for byte the same; the ended links keep their team counts',
    JSON.stringify([DB.vp_host_bills, DB.vp_host_accounts, DB.venueplay_founding, DB.vp_venue_staff.filter(function (x) { return x.auth_user_id !== OWNER1 || x.venue_id === VOWN1; }), L(LB2)]) === before && L(LA1).team_count === 12 && L(LA3).team_count === 5,
    [DB.vp_host_bills, L(LA1), L(LA3)]);
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var fn = /\nasync function vphAdminVenueTakeover\([\s\S]*?\n\}\n/.exec(src);
  check('the route\'s own code names no Stripe, bill, plan or card (read from the Worker)', !!fn && !/stripe|vp_host_bills|vpb[A-Z]|plan_on|card|\bteam_count/i.test(fn[0].replace(/\/\*[\s\S]*?\*\//g, '')), fn && fn[0].length);

  section('7. REVIEW FIXES: the owner can reach the pub (M1), the record is never lost (M2, S1), the reason fits (M3), the answer is honest (S2), a closed account is refused (S6)');
  function acceptAs(who, venueId) { return _d.fetch(req('/account/compliance-accept', { venue_id: venueId, accepted: true, by: 'Owner One' }, { Authorization: 'Bearer ' + who }), ENV); }
  world(); LOG = [];
  var o1 = await call(ask(), ADMIN);
  var orow = DB.vp_venue_staff.filter(function (x) { return x.venue_id === V1 && x.auth_user_id === OWNER1; });
  check('M1: the account\'s owner login (its is_account_owner row) gets the pub, as an owner adding a venue does (role manager, "<pub> manager"), and the answer says owner_access made',
    o1.status === 200 && o1.body.owner_access === 'made' && orow.length === 1 && orow[0].role === 'manager' && orow[0].display_name === 'Shell Tavern One manager' && !orow[0].permissions, [o1.body, orow]);
  var acc1 = await acceptAs(OWNER1, V1);
  check('M1: that owner can now accept section 6 for the pub (/account/compliance-accept), and the hold clears', acc1.status === 200 && !!V(V1).compliance_accepted_at, acc1.body);
  var accH = await acceptAs(HOSTA, V1);
  check('M1: the former host\'s kept login still cannot accept for the owner', accH.status >= 400, accH.body);
  world(); DB.vp_venue_staff.push({ id: 's9', venue_id: V1, auth_user_id: OWNER1, role: 'manager' }); LOG = [];
  var o2 = await call(ask(), ADMIN);
  check('M1: an owner who already has a manager row there keeps it (owner_access had, no staff write)', o2.status === 200 && o2.body.owner_access === 'had' &&
    !writes().some(function (l) { return l.table === 'vp_venue_staff'; }) && DB.vp_venue_staff.filter(function (x) { return x.venue_id === V1 && x.auth_user_id === OWNER1; }).length === 1, o2.body);
  var refuse7 = [
    ['an account with no owner login (only a non-owner manager)', ask({ founding_id: F3 }), 409, 'no_owner_login'],
    ['an account with two owner logins', ask({ founding_id: F5 }), 409, 'owner_login_unclear'],
    ['S6: a cancelled owner account', ask({ founding_id: F4 }), 409, 'account_not_open']];
  for (var r7 = 0; r7 < refuse7.length; r7++) {
    world(); before = snap(); LOG = [];
    var rr = await call(refuse7[r7][1], ADMIN);
    check('refused before anything is written: ' + refuse7[r7][0], rr.status === refuse7[r7][2] && rr.body.code === refuse7[r7][3] && /Nothing was changed/.test(rr.body.error) && writes().length === 0 && snap() === before, rr);
  }
  world(); DB.vp_venue_staff.push({ id: 's9', venue_id: V1, auth_user_id: OWNER1, role: 'host' }); before = snap(); LOG = [];
  var oh = await call(ask(), ADMIN);
  check('refused before anything is written: the owner\'s login has host access at the pub (changed by hand first)', oh.status === 409 && oh.body.code === 'owner_other_role' && writes().length === 0 && snap() === before, oh);
  world(); BREAK['vp_venue_staff:POST'] = { n: 1 }; LOG = [];
  var sf = await call(ask(), ADMIN);
  check('M1: the owner\'s row cannot be written: moved and held, owner_access failed, a warning naming what to do, and it is on the record',
    sf.status === 200 && sf.body.owner_access === 'failed' && /owner's access/.test(sf.body.warning) && V(V1).founding_id === F1 && V(V1).terms_required === true &&
    DB.vp_host_events.length === 1 && DB.vp_host_events[0].detail.owner_access === 'failed', [sf.body, DB.vp_host_events]);
  world(); LOG = [];
  var fRb = globalThis.fetch, sawMove = false;
  globalThis.fetch = function (url, opts) { var u = String(url), mm = (opts && opts.method) || 'GET';
    if (mm === 'PATCH' && /vp_venues/.test(u) && opts.body && /founding_id/.test(opts.body)) sawMove = true;
    if (sawMove && mm === 'GET' && /vp_venues\?id=eq\./.test(u) && /compliance_accepted_at/.test(u)) return RS(503, 'down');
    return fRb(url, opts); };
  var rbf = await call(ask(), ADMIN); globalThis.fetch = fRb;
  check('M2: the read back fails after the move: answered as MOVED (never "Nothing was changed") with a warning, and BOTH record rows are written (readback failed)',
    rbf.status === 200 && rbf.body.moved === true && rbf.body.readback === 'failed' && /could not be read back/.test(rbf.body.warning) && !/Nothing was changed/.test(JSON.stringify(rbf.body)) &&
    V(V1).founding_id === F1 && DB.vp_host_events.length === 1 && DB.vp_host_events[0].detail.readback === 'failed' && DB.vp_admin_audit.length === 1, [rbf.body, DB.vp_host_events.length, DB.vp_admin_audit.length]);
  world(); LOG = []; sawMove = false;
  globalThis.fetch = function (url, opts) { var u = String(url), mm = (opts && opts.method) || 'GET';
    if (mm === 'PATCH' && /vp_venues/.test(u) && opts.body && /founding_id/.test(opts.body)) sawMove = true;
    if (sawMove && mm === 'GET' && /vp_venues\?id=eq\./.test(u) && /compliance_accepted_at/.test(u)) return RS(200, [{ founding_id: F2, group_id: null, host_account_id: null, terms_required: true, compliance_accepted_at: null }]);
    return fRb(url, opts); };
  var rbm = await call(ask(), ADMIN); globalThis.fetch = fRb;
  check('S1: the read back does not match: answered as moved with a warning, and recorded (readback mismatch)',
    rbm.status === 200 && rbm.body.readback === 'mismatch' && /did not read back/.test(rbm.body.warning) && DB.vp_host_events.length === 1 && DB.vp_host_events[0].detail.readback === 'mismatch' && DB.vp_admin_audit.length === 1, [rbm.body, DB.vp_host_events]);
  world(); before = snap(); LOG = [];
  var long7 = await call(ask({ reason: new Array(152).join('x') }), ADMIN);
  check('M3: a reason over 150 letters is refused with a 400 BEFORE anything is written (the pub is never held on its host by it)',
    long7.status === 400 && /150 letters/.test(long7.body.error) && writes().length === 0 && snap() === before, long7);
  world(); LOG = [];
  var max7 = await call(ask({ reason: new Array(151).join('y') }), ADMIN);
  check('M3: a 150-letter reason passes 235\'s ended_reason rule (modelled in this fake): moved, the ended reason is at most 200 letters',
    max7.status === 200 && V(V1).founding_id === F1 && L(LA1).status === 'ended' && L(LA1).ended_reason.length <= 200, [max7.status, L(LA1).ended_reason && L(LA1).ended_reason.length]);
  world(); LOG = [];
  var hon = await call(ask(), ADMIN);
  check('S2: the answer says nobody bills the pub now (owner_billing not set) and the host\'s login stays on the pub (both owners, Dean t11: taking it off takes 30 days), in plain words',
    hon.body.owner_billing === 'not set' && hon.body.host_login_kept === true && Array.isArray(hon.body.next) &&
    /Nobody bills this pub now/.test(hon.body.next.join(' ')) && /host's login stays on the pub/.test(hon.body.next.join(' ')) && /30 days/.test(hon.body.next.join(' ')) && !/\u2014/.test(hon.body.next.join(' ')), hon.body);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
