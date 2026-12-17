/* THE VENUE SHELL AND ADD HOST (builds/HOST-VENUE-SHELL-DESIGN-1DEC.md; claims audit E2-2, E2-8, E3-5, S-7, W-6).

   After migration 247 a host plan can only link a venue that is ALREADY billed by that host (vp_venues.host_account_id),
   and nothing in the product made one. These two HQ routes do:
     /admin/host-plan/venue-shell   make the host's pub (billed by the host) and put it on their plan, in one tap
     /admin/host-plan/host-add      make the host account, and its sign-in by mobile, for someone who asked to be set up

   The fake database enforces 247 exactly as host-billing-parent.test.js does (exactly one payer per venue; an active
   link only where that host bills the venue; no change of payer under an active link; before 247 the column is a 400),
   so a shell the real database would refuse cannot pass here. Then the REAL billing Worker (tools/rig-billing-worker.js)
   through its REAL router, and the REAL HQ page (venueplay/app/vp-hosts-hq.js):
     1. switched off: both routes are the unknown-route 404 and read nothing ('0', 'true' and unset too)
     2. Add host: the login is made once, the host starts Setting up, nothing is sent; a retry is the same host; a mobile
        that is another host is refused; a mobile that already signs in is that login, never a second one
     3. the shell: the row (247's rule, the prospect defaults, paid entry off, real or test), its settings and screen, the
        link, the host's access and card, the audit; it shows on the host's own page and in HQ
     4. one pub once: the same name in the same suburb is refused (409), the same request again is the same venue; a paying
        or group venue is never made or moved; before 247 nothing is made
     5. real vs test in the numbers: a real shell is a customer venue for Insights (vprTestVenueIds), a test one is not;
        a real one with a test-looking name is refused
     6. HQ > Hosts: the two forms, real or test with no default, every make asked on the page, the words, the request id
     6b. after the review (builds/review-host-venue-shell-1dec.md): the twin found as LIVE rows are (postcode, suburb NULL;
        vpVenueMatch 'same' and 'unsure'; Hotel vs Tavern asked), two makes at once = one venue, the venue id in every
        refusal, Real/Test and held tags in HQ, the bill preview with shells, a double tap on the page sends once, one
        request id per filled form

   Run from the repo root:  jsc venueplay-backend/worker/host-venue-shell.test.js */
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

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');

/* ---- THE FAKE DATABASE'S RULES (247), on top of the rig (as host-billing-parent.test.js) ---- */
var LOG = [], MIG247 = true;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
function payers(r) { return (r.founding_id != null ? 1 : 0) + (r.group_id != null ? 1 : 0) + (r.host_account_id != null ? 1 : 0); }
function activeLink(venueId) { return tbl('vp_host_venues').filter(function (l) { return l.venue_id === venueId && l.status === 'active'; })[0] || null; }
var CHECK_FAIL = { code: '23514', message: 'new row for relation "vp_venues" violates check constraint "vp_venues_one_billing_parent"' };
function parentFail(what) { return { code: '23514', message: 'VP_BILLING_PARENT: ' + what }; }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  // The auth list has pages; past the first, nobody (the rig hands back the same page whatever is asked).
  if (/\/auth\/v1\/admin\/users\?/.test(u) && /[?&]page=([2-9]|\d\d)/.test(u)) return RS(200, { users: [] });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u);
  var t = m && m[1], q = m ? parseQ(m[2]) : {};
  if (t === 'vp_venues') {
    var named = (q.select || '') + ',' + Object.keys(q).join(',') + ',' + (opts && opts.body ? Object.keys(JSON.parse(opts.body)).join(',') : '');
    if (!MIG247 && /host_account_id/.test(named)) return RS(400, { code: '42703', message: 'column vp_venues.host_account_id does not exist' });
  }
  if (t === 'vp_venues' && method === 'PATCH') {
    var patch = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    for (var i = 0; i < hit.length; i++) {
      var after = Object.assign({}, hit[i], patch);
      var moved = ['founding_id', 'group_id', 'host_account_id'].some(function (k) { return (hit[i][k] || null) !== (after[k] || null); });
      var al = activeLink(after.id);
      if (MIG247 && moved && al && al.host_id !== (after.host_account_id || null)) return RS(400, parentFail('venue ' + after.id + ' has an active host plan link'));
      if (MIG247 && payers(after) !== 1) return RS(400, CHECK_FAIL);
    }
  }
  if (t === 'vp_venues' && method === 'POST') {
    var nv = JSON.parse(opts.body);
    if (MIG247 && payers(nv) !== 1) return RS(400, CHECK_FAIL);
    if (tbl('vp_venues').some(function (v) { return v.slug === nv.slug; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_venues_slug_key"' });
  }
  if (t === 'vp_host_venues' && (method === 'POST' || method === 'PATCH')) {
    var o = JSON.parse(opts.body);
    var rows = method === 'POST' ? [Object.assign({ status: 'active' }, o)] : tbl(t).filter(function (r) { return match(r, q); }).map(function (r) { return Object.assign({}, r, o); });
    for (var j = 0; j < rows.length; j++) {
      if (rows[j].status !== 'active' || !MIG247) continue;
      var v = tbl('vp_venues').filter(function (x) { return x.id === rows[j].venue_id; })[0];
      if (v && (v.host_account_id || null) !== rows[j].host_id) return RS(400, parentFail('venue ' + v.id + ' is not billed by host ' + rows[j].host_id));
      if (method === 'POST' && activeLink(rows[j].venue_id)) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_venues_one_active_per_venue"' });
    }
    if (method === 'POST') { o.status = o.status || 'active'; o.started_at = o.started_at || new Date().toISOString(); o.pending_team_count = o.pending_team_count == null ? null : o.pending_team_count; opts = Object.assign({}, opts, { body: JSON.stringify(o) }); }
    if (method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
      var hit2 = tbl(t).filter(function (r) { return match(r, q); });
      hit2.forEach(function (r) { for (var k in o) r[k] = o[k]; });
      return RS(200, hit2);
    }
  }
  if (t === 'vp_host_accounts' && method === 'POST') {
    var ha = JSON.parse(opts.body);
    if (tbl('vp_host_accounts').some(function (h) { return h.auth_user_id === ha.auth_user_id; })) return RS(409, { code: '23505', message: 'duplicate key value violates unique constraint "vp_host_accounts_auth_user_id_key"' });
  }
  return rigFetch(url, opts);
};

function U(n) { return '48000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), HOSTB = U(11), STAFFER = U(12);
var HA = U(201), HB = U(202), HEND = U(203), HPEND = U(204);
var VPAY = U(104), VGRP = U(105);
var RQ1 = U(901), RQ2 = U(902);
function onDay(d) { var t0 = Date.parse(d + 'T02:00:00Z'); Date.now = function () { return t0; }; }
function world() {
  onDay('2026-12-02');
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = []; MIG247 = true;
  ENV.VPH_HOST_PLAN = '1';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001' }, { id: HOSTB, phone: '61491570002' }, { id: STAFFER, phone: '61491570009' }];
  DB.vp_venues = [
    { id: VPAY, name: 'Paying Pub', slug: 'paying-pub', suburb: 'Burleigh Heads', postcode: '4220', au_state: 'QLD', founding_id: 'f-1', group_id: null, host_account_id: null, status: 'active' },
    { id: VGRP, name: 'Group Pub', slug: 'group-pub', suburb: 'Broadbeach', postcode: '4218', au_state: 'QLD', founding_id: null, group_id: 'g-1', host_account_id: null, status: 'active' }];
  DB.vp_venue_settings = []; DB.vp_screens = []; DB.vp_venue_staff = [];
  DB.vp_host_accounts = [
    { id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HB, auth_user_id: HOSTB, trading_name: 'Quiz Co B', contact_name: 'Bo', status: 'active', plan_on: true, billing_mode: 'manual' },
    { id: HEND, auth_user_id: null, trading_name: 'Closed Quiz', status: 'ended', plan_on: false, billing_mode: 'manual' },
    { id: HPEND, auth_user_id: null, trading_name: 'New Quiz', status: 'pending', plan_on: false, billing_mode: 'manual' }];
  DB.vp_host_venues = []; DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = [];
}

/* THE HQ ALERT LOCK (17 Dec 2026 v3, vphTellHqOnce): the durable counter (vp_help_hit, migration 108) for 'hqtell:' keys only,
   counted in its window as migration 108 counts them; LOCK_DOWN = the counter will not answer. Reset with every world. */
var LOCKS = {}, LOCK_DOWN = false;
(function () { var f0 = globalThis.fetch; globalThis.fetch = function (u, o) {
  if (String(u).indexOf('/rest/v1/rpc/vp_help_hit') >= 0) { var hb = JSON.parse(o.body); if (/^hqtell:/.test(hb.p_key)) {
    if (LOCK_DOWN) return RS(503, {}); var lk = LOCKS[hb.p_key]; if (!lk || Date.now() >= lk.until) lk = LOCKS[hb.p_key] = { n: 0, until: Date.now() + hb.p_window_secs * 1000 };
    lk.n++; return RS(200, lk.n <= hb.p_limit); } }
  return f0(u, o); }; })();
var _worldBase = world; world = function () { LOCKS = {}; LOCK_DOWN = false; return _worldBase(); };
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = body === undefined ? '' : JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, who) {
  var res = await _d.fetch(req(path, body, who ? { Authorization: 'Bearer ' + who } : {}), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {}, raw: String(res.body || '') };
}
function shellBody(over) {
  return Object.assign({ host_id: HA, name: 'The Shell Tavern', suburb: 'Miami', state: 'QLD', postcode: '4220', kind: 'pub', real: true,
    games: ['trivia', 'musical'], team_count: 8, request_id: RQ1 }, over || {});
}
function shell(over, who) { return call('/admin/host-plan/venue-shell', shellBody(over), who === undefined ? ADMIN : who); }
function hostAdd(over, who) { return call('/admin/host-plan/host-add', Object.assign({ contact_name: 'Cass Quiz', trading_name: 'Cass Trivia', mobile: '0491 570 005' }, over || {}), who === undefined ? ADMIN : who); }
function venuesNamed(n) { return DB.vp_venues.filter(function (v) { return v.name === n; }); }
function active(id) { return DB.vp_host_venues.filter(function (l) { return l.venue_id === id && l.status === 'active'; }); }
function ev(action) { return DB.vp_host_events.filter(function (e) { return e.action === action; }); }
function audit(action) { return DB.vp_admin_audit.filter(function (e) { return e.action === action; }); }
function writes() { return LOG.filter(function (l) { return l.method !== 'GET' && l.method !== 'HEAD' && (/\/rest\/v1\//.test(l.url) || /\/auth\/v1\//.test(l.url)); }); }
function noRaw(r) { return !/VP_BILLING_PARENT|23514|42703|check constraint|violates/.test(r.raw); }
function texts() { return LOG.filter(function (l) { return /sms|twilio|messagemedia|send-sms|hook/i.test(l.url); }); }

(async function () {
  section('1. SWITCHED OFF: both routes are the unknown-route 404 and read nothing');
  var offs = [undefined, '', '0', 'true', '1 '];
  for (var oi = 0; oi < offs.length; oi++) {
    world(); ENV.VPH_HOST_PLAN = offs[oi]; LOG = [];
    var o1 = await shell(), o2 = await hostAdd();
    check('VPH_HOST_PLAN ' + JSON.stringify(offs[oi]) + ': venue-shell and host-add answer 404 "not found" with zero requests',
      o1.status === 404 && o2.status === 404 && o1.body.error === 'not found' && o2.body.error === 'not found' && LOG.length === 0 && DB.vp_venues.length === 2 && DB.vp_host_accounts.length === 4, [o1, o2, LOG.length]);
  }
  delete ENV.VPH_HOST_PLAN;

  section('2. ADD HOST: the login made once, Setting up, nothing sent');
  world();
  var na = await hostAdd(undefined, null);
  check('not signed in: 401, nothing made', na.status === 401 && DB.vp_host_accounts.length === 4 && DB.auth.length === 3, na);
  var nb = await hostAdd(undefined, HOSTA);
  check('a host (not HQ owner or accounts): refused, nothing made', (nb.status === 401 || nb.status === 403) && DB.vp_host_accounts.length === 4 && DB.auth.length === 3, nb);
  LOG = [];
  var h1 = await hostAdd();
  var made = DB.vp_host_accounts.filter(function (h) { return h.trading_name === 'Cass Trivia'; });
  var newLogin = DB.auth.filter(function (u) { return u.phone === '61491570005'; });
  check('Add host: 200, one new login on that mobile, one host account linked to it', h1.status === 200 && h1.body.ok === true && h1.body.login === 'made'
    && newLogin.length === 1 && made.length === 1 && made[0].auth_user_id === newLogin[0].id, [h1, made, newLogin]);
  check('...the host starts Setting up (pending), hand billing off, from HQ, with the name and the mobile as a person writes it',
    made[0].status === 'pending' && made[0].plan_on === undefined && made[0].src === 'hq' && made[0].contact_name === 'Cass Quiz' && made[0].mobile === '0491 570 005' && made[0].created_by === ADMIN, made[0]);
  check('...the login is made by mobile with the phone confirmed, as sign-up and Add a manager make one',
    LOG.some(function (l) { return l.method === 'POST' && /\/auth\/v1\/admin\/users$/.test(l.url) && /"phone":"\+61491570005"/.test(l.body) && /"phone_confirm":true/.test(l.body); }), LOG.filter(function (l) { return /auth/.test(l.url); }));
  /* HQ's own NEW HOST email (17 Dec 2026, vphNewHostTell) goes to HQ's inbox; nothing goes to the host. */
  check('...nothing is sent to the host: no email to them, no text (the one email is HQ\'s NEW HOST)', sent.length === 1 && sent[0].to[0] === 'hello@venueplay.com.au' && /NEW HOST: Cass Trivia/.test(sent[0].subject) && texts().length === 0, [sent, texts()]);
  check('...one audit row host_created via host-add (no mobile or email in it beyond the host row\'s own audit shape)',
    ev('host_created').length === 1 && ev('host_created')[0].detail.via === 'host-add' && ev('host_created')[0].detail.login === 'made' && ev('host_created')[0].actor === ADMIN, ev('host_created'));
  var h2 = await hostAdd({ mobile: '0491570005', trading_name: 'cass trivia' });
  check('the same mobile and business again (a retry): the same host, already, no second login or row',
    h2.status === 200 && h2.body.already === true && h2.body.host.id === made[0].id && DB.auth.filter(function (u) { return u.phone === '61491570005'; }).length === 1
    && DB.vp_host_accounts.filter(function (h) { return h.auth_user_id === newLogin[0].id; }).length === 1 && ev('host_created').length === 1, h2);
  var h3 = await hostAdd({ trading_name: 'Other Biz' });
  check('the same mobile with another business: 409 naming the host it already is, nothing made',
    h3.status === 409 && h3.body.code === 'host_exists' && /already the host Cass Trivia/.test(h3.body.error) && DB.vp_host_accounts.length === 5, h3);
  var h4 = await hostAdd({ mobile: '0491570009', trading_name: 'Staffer Quiz' });
  check('a mobile that already signs in (a venue login, no host account): that login, never a second one',
    h4.status === 200 && h4.body.login === 'existing' && DB.vp_host_accounts.filter(function (h) { return h.auth_user_id === STAFFER; }).length === 1 && DB.auth.length === 4, [h4, DB.auth.length]);
  var h5 = await hostAdd({ mobile: '0491570001', trading_name: 'Quiz Co A' });
  check('a mobile that is already this host: already, the same host', h5.status === 200 && h5.body.already === true && h5.body.host.id === HA, h5);
  LOG = [];
  var e1 = await hostAdd({ mobile: '07 5228 3667' }), e2 = await hostAdd({ contact_name: '' }), e3 = await hostAdd({ trading_name: '  ' }), e4 = await hostAdd({ email: 'nope' });
  check('a landline, no name, no business, a bad email: 400 each with plain words, nothing read or made',
    e1.status === 400 && /landline cannot work/.test(e1.body.error) && e2.status === 400 && e2.body.field === 'contact_name' && e3.status === 400 && e3.body.field === 'trading_name'
    && e4.status === 400 && e4.body.field === 'email' && writes().length === 0 && /Nothing was made\.$/.test(e1.body.error), [e1, e2, e3, e4]);
  world(); FAIL['vp_host_accounts:GET'] = 1; LOG = [];
  var e5 = await hostAdd();
  check('host accounts cannot be read (235 not there or a blip): 503, no login made', e5.status === 503 && DB.auth.length === 3 && writes().length === 0, e5);

  section('2b. NEW HOST: HQ is told the way a new venue is (17 Dec 2026, host journey audit gap 3, vphNewHostTell)');
  var LOGS = [], _log = console.log; console.log = function () { LOGS.push([].slice.call(arguments).join(' ')); };
  function hqMails(re) { return sent.filter(function (m) { return re.test(m.subject || ''); }); }
  function textOf(m) { return String((m && m.html) || '').replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/\s+/g, ' '); }
  function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
  /* The venue's NEW VENUE email (vpaNotifyNewSignup), run, is what the host one is held to: same sender, inbox, reply-to rule. */
  world(); sent.length = 0;
  await vpaNotifyNewSignup(ENV, { customer_details: { email: 'pub@venue.example', name: 'Pat' }, metadata: {} }, { contact_email: 'pub@venue.example', postcode: '4000' }, [{ name: 'The Venue Hotel', seats: 30 }], false);
  var NV = sent[0] || {};
  world(); sent.length = 0;
  var add1 = await hostAdd({ contact_name: 'Fran Quiz', trading_name: 'Fran Trivia', mobile: '0491 570 777', email: 'fran@quiz.example' });
  var nh = hqMails(/NEW HOST/), nht = textOf(nh[0]);
  check('Add host: ONE email to HQ, "NEW HOST: <trading name>", from the NEW VENUE email\'s sender, to its inbox, its reply-to rule (the contact\'s email)',
    add1.status === 200 && sent.length === 1 && nh.length === 1 && nh[0].subject === 'venueplay · FYI: NEW HOST: Fran Trivia' && nh[0].from === NV.from && JSON.stringify(nh[0].to) === JSON.stringify(NV.to) && NV.reply_to === 'pub@venue.example' && nh[0].reply_to === 'fran@quiz.example', [nh, NV.from, NV.to]);
  check('...the words: the host, the contact, the mobile in full as a tel: link (as NEW VENUE), how they came (HQ, by whom), pending, and the button to HQ > Hosts',
    /New host Fran Trivia Host Fran Trivia Contact Fran Quiz Mobile 0491 570 777 How Added in HQ by Dean Status Pending \(setting up\)/.test(nht) && /href="tel:\+61491570777"/.test(nh[0].html) && nht.indexOf('fran@quiz.example') < 0 && /href="https:\/\/www\.venueplay\.com\.au\/app\/hq\.html#hosts"/.test(nh[0].html) && /Open HQ > Hosts/.test(nht), nht);
  check('...one host_new_told row on the host\'s own trail (how: hq), written before the email', ev('host_new_told').length === 1 && ev('host_new_told')[0].host_id === add1.body.host.id && ev('host_new_told')[0].detail.how === 'hq');
  var add2 = await hostAdd({ contact_name: 'Fran Quiz', trading_name: 'Fran Trivia', mobile: '0491 570 777' });
  check('...a double tap (already) sends nothing more', add2.body.already === true && hqMails(/NEW HOST/).length === 1 && ev('host_new_told').length === 1, add2);
  ENV.VP_INTERNAL_EMAIL = 'inbox@venueplay.com.au';
  await hostAdd({ contact_name: 'Gus', trading_name: 'Gus Quiz', mobile: '0491 570 778' });
  var g1 = hqMails(/NEW HOST: Gus Quiz/)[0] || {};
  check('...VP_INTERNAL_EMAIL moves it, as it moves NEW VENUE; no email on file: the reply goes to hello@', g1.to && g1.to[0] === 'inbox@venueplay.com.au' && g1.reply_to === 'hello@venueplay.com.au', g1);
  delete ENV.VP_INTERNAL_EMAIL;
  /* the trail cannot be read, or will not take the row: the host is still made, nothing is sent, it is logged */
  sent.length = 0; LOGS = [];
  var _f0 = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/vp_host_events\?.*action=eq\.host_new_told/.test(String(u))) return RS(503, 'down'); return _f0(u, o); };
  var add3 = await hostAdd({ contact_name: 'Hal', trading_name: 'Hal Quiz', mobile: '0491 570 779' });
  check('...the trail read fails: FAILS CLOSED (no email), the host is still made (200), and it is logged', add3.status === 200 && add3.body.ok === true && sent.length === 0 && LOGS.some(function (l) { return /host_new_told: the trail could not be read, nothing sent/.test(l); }), [add3, LOGS]);
  globalThis.fetch = function (u, o) { if (o && o.method === 'POST' && /vp_host_events$/.test(String(u)) && /host_new_told/.test(o.body)) return RS(503, 'down'); return _f0(u, o); };
  var add4 = await hostAdd({ contact_name: 'Ida', trading_name: 'Ida Quiz', mobile: '0491 570 780' });
  check('...v3: the told row will not write AFTER the email went: one email (never lost), the host still made, logged', add4.status === 200 && sent.length === 1 && LOGS.some(function (l) { return /host_new_told: sent, but the trail would not take the row/.test(l); }), add4);
  globalThis.fetch = _f0;

  console.log = _log;

  section('3. THE SHELL: made billed by the host, linked, the host\'s access and card, audited');
  world(); LOG = [];
  var s1 = await shell();
  var sv = venuesNamed('The Shell Tavern');
  check('venue-shell: 200, one venue made and linked', s1.status === 200 && s1.body.ok === true && s1.body.linked === true && sv.length === 1, s1);
  var v = sv[0] || {};
  check('247: billed by this host only (host_account_id set, no account, no group): exactly one payer',
    v.host_account_id === HA && v.founding_id == null && v.group_id == null && payers(v) === 1, v);
  check('the prospect defaults: 10 players, the clock from the postcode, state, suburb, postcode, pub',
    v.max_players === 10 && v.timezone === 'Australia/Brisbane' && v.au_state === 'QLD' && v.suburb === 'Miami' && v.postcode === '4220' && v.venue_kind === 'pub' && v.entity_type === 'for_profit', v);
  check('...paid entry off, and a real shell is NOT held for section 6 (Dean Q1 (b), builds/row-host-q1-3dec: terms_required false, no acceptance)', v.paid_entry_enabled === false && v.terms_required === false && v.compliance_accepted_at === null, v);
  check('...a real TV address (no test- in it)', v.slug === 'the-shell-tavern' && s1.body.shell.slug === 'the-shell-tavern', v.slug);
  check('...its default settings row and one Main screen', DB.vp_venue_settings.filter(function (r) { return r.venue_id === v.id; }).length === 1
    && DB.vp_screens.filter(function (r) { return r.venue_id === v.id && r.name === 'Main screen'; }).length === 1, [DB.vp_venue_settings, DB.vp_screens]);
  check('...NO owner login, no account record, no prospect row, no card, nothing sent', DB.auth.length === 3 && !(DB.venueplay_founding || []).length
    && !(DB.vp_prospects || []).length && stripeCalls.length === 0 && sent.length === 0
    && DB.vp_venue_staff.filter(function (r) { return r.venue_id === v.id && r.role !== 'host'; }).length === 0, DB.vp_venue_staff);
  var ln = active(v.id);
  check('...on this host\'s plan: one active link, the games and the team count', ln.length === 1 && ln[0].host_id === HA && ln[0].team_count === 8 && ln[0].games.join() === 'trivia,musical', ln);
  var st = DB.vp_venue_staff.filter(function (r) { return r.venue_id === v.id && r.auth_user_id === HOSTA; });
  check('...the host\'s OWN login is its operator: a host row with Hosted by on for both games', st.length === 1 && st[0].role === 'host' && st[0].hosted_by.trivia === true && st[0].hosted_by.musical === true, st);
  check('...the Hosted by card made from the trading name, and the answer says so', s1.body.brand === 'made' && DB.vp_host_brands.length === 1 && DB.vp_host_brands[0].name === 'Quiz Co A' && s1.body.access === 'made', s1.body);
  var mk = ev('host_venue_shell_made');
  check('...audited once: host_venue_shell_made with the request id, real, the slug; HQ\'s audit host_shell_venue_made; no test mark',
    mk.length === 1 && mk[0].venue_id === v.id && mk[0].detail.request_id === RQ1 && mk[0].detail.real === true && mk[0].detail.slug === v.slug && mk[0].actor === ADMIN
    && audit('host_shell_venue_made').length === 1 && audit('host_shell_venue_made')[0].target === 'venue:' + v.id && audit('venue_marked_test').length === 0, [mk, DB.vp_admin_audit]);
  check('...and the link\'s own audit row (venue-link\'s one copy)', ev('host_venue_linked').length === 1 && ev('host_venue_linked')[0].venue_id === v.id, ev('host_venue_linked'));
  check('...the answer does not say its games wait (not held, no held words: Q1 (b))', s1.body.shell.held === false && s1.body.held_words === undefined, s1.body);
  var me = await call('/host-plan/me', {}, HOSTA);
  check('the venue is on the host\'s OWN page', me.status === 200 && me.body.venues.length === 1 && me.body.venues[0].venue_id === v.id && me.body.venues[0].name === 'The Shell Tavern', me.body);
  var ls = await call('/admin/host-plan/list', {}, ADMIN);
  var lha = (ls.body.hosts || []).filter(function (h) { return h.id === HA; })[0] || {};
  check('...and on the host\'s card in HQ > Hosts with its teams', ls.status === 200 && (lha.venues || []).length === 1 && lha.venues[0].name === 'The Shell Tavern' && lha.total_teams === 8, lha);
  check('every venue still has exactly one payer', DB.vp_venues.every(function (x) { return payers(x) === 1; }), DB.vp_venues);

  // A club in NSW: vpaPaidEntryDefault would switch paid entry ON; a shell never does.
  var s2 = await shell({ name: 'Ettalong RSL Club', suburb: 'Ettalong Beach', state: 'NSW', postcode: '2257', kind: 'club', request_id: RQ2 });
  var cv = venuesNamed('Ettalong RSL Club')[0] || {};
  check('a club in NSW: non-profit, Sydney clock, paid entry still OFF', s2.status === 200 && cv.entity_type === 'non_profit' && cv.venue_kind === 'club' && cv.timezone === 'Australia/Sydney' && cv.paid_entry_enabled === false
    && vpaPaidEntryDefault('non_profit', 'NSW') === true, [s2, cv]);
  // A host still setting up may have a pub made (venue-link allows it): no login yet, so no access, said plainly.
  var s3 = await shell({ host_id: HPEND, name: 'Pending Arms', suburb: 'Tugun', postcode: '4224', request_id: null });
  check('a host still setting up: made and linked, access "no_login" with the Give access words', s3.status === 200 && s3.body.access === 'no_login' && /Give access/.test(s3.body.warning || ''), s3);

  section('4. ONE PUB ONCE, a retry is the same venue, never a paying or group venue, never before 247');
  world();
  await shell();
  var before = DB.vp_venues.length; LOG = [];
  var d1 = await shell({ name: 'THE SHELL TAVERN', request_id: RQ2 });
  check('the same name (any case) in the same suburb, another request: 409 shell_exists, plain words, nothing made',
    d1.status === 409 && d1.body.code === 'shell_exists' && /^The Shell Tavern already exists for this host \(venue id [0-9a-f-]{36}, TV address the-shell-tavern\)\. If it is not on the plan yet, link it from HQ > Hosts > Add venue\.$/.test(d1.body.error) && d1.body.error.indexOf(d1.body.venue_id) > 0 && DB.vp_venues.length === before && writes().length === 0 && noRaw(d1), d1);
  var d1b = await shell({ request_id: null });
  check('...and with no request id at all: the same 409', d1b.status === 409 && d1b.body.code === 'shell_exists' && DB.vp_venues.length === before, d1b);
  var d2 = await shell({ host_id: HB, request_id: RQ1 });
  check('another host, even with the first request\'s id: 409 "on another host\'s plan", nothing made or moved',
    d2.status === 409 && /on another host's plan/.test(d2.body.error) && DB.vp_venues.length === before && venuesNamed('The Shell Tavern')[0].host_account_id === HA, d2);
  var r1 = await shell();
  check('THE SAME REQUEST AGAIN (same request id): 200 already, the same venue, still one link and one make',
    r1.status === 200 && r1.body.already === true && r1.body.linked === true && r1.body.shell.id === venuesNamed('The Shell Tavern')[0].id && venuesNamed('The Shell Tavern').length === 1
    && active(venuesNamed('The Shell Tavern')[0].id).length === 1 && ev('host_venue_shell_made').length === 1 && DB.vp_venues.length === before, r1);
  // The link fails after the venue is made: the venue stands billed by the host, unlinked; the same request finishes it.
  world(); FAIL['vp_host_venues:POST'] = 1;
  var f1 = await shell();
  var fv = venuesNamed('The Shell Tavern')[0] || {};
  check('the link fails after the make: an answer that says made but not on the plan, tap again; the venue billed by the host, no link',
    f1.status !== 200 && f1.body.linked === false && /^Made The Shell Tavern, but it is not on the plan yet/.test(f1.body.error) && fv.host_account_id === HA && active(fv.id).length === 0 && payers(fv) === 1, f1);
  var f2 = await shell();
  check('...the same request again: the SAME venue linked, never a second one (nor a second settings row or screen)', f2.status === 200 && f2.body.already === true && f2.body.linked === true && venuesNamed('The Shell Tavern').length === 1 && active(fv.id).length === 1
    && DB.vp_screens.filter(function (r) { return r.venue_id === fv.id; }).length === 1 && DB.vp_venue_settings.filter(function (r) { return r.venue_id === fv.id; }).length === 1, [f2, DB.vp_screens]);
  // The settings write fails: half made, finished by the same request.
  world(); FAIL['vp_screens:POST'] = 1;
  var g1 = await shell();
  var gv = venuesNamed('The Shell Tavern')[0] || {};
  check('the screen write fails: 503 shell_half, the venue made, not linked yet', g1.status === 503 && g1.body.code === 'shell_half' && active(gv.id).length === 0, g1);
  var g2 = await shell();
  check('...the same request finishes it: one settings row, one screen, linked, one venue', g2.status === 200 && g2.body.linked === true && DB.vp_screens.filter(function (r) { return r.venue_id === gv.id; }).length === 1
    && DB.vp_venue_settings.filter(function (r) { return r.venue_id === gv.id; }).length === 1 && venuesNamed('The Shell Tavern').length === 1, g2);
  // Never a paying or group venue.
  world(); LOG = [];
  var p1 = await shell({ name: 'Paying Pub', suburb: 'Burleigh Heads', postcode: '4220' });
  check('a pub already on venueplay with its OWN account: 409, "added free from that account", nothing made, its payer untouched',
    p1.status === 409 && /^Looks like Paying Pub \(4220, TV address paying-pub\) is already on venueplay with its own venueplay account/.test(p1.body.error) && /Venue id 48000000-0000-4000-8000-000000000104\.$/.test(p1.body.error) && /Account > People/.test(p1.body.error)
    && writes().length === 0 && DB.vp_venues.filter(function (x) { return x.id === VPAY; })[0].founding_id === 'f-1' && DB.vp_venues.filter(function (x) { return x.id === VPAY; })[0].host_account_id === null, p1);
  var p2 = await shell({ name: 'Group Pub', suburb: 'Broadbeach', postcode: '4218' });
  check('a pub in a group: 409, nothing made', p2.status === 409 && /in a group/.test(p2.body.error) && writes().length === 0 && DB.vp_venues.length === 2, p2);
  // Before 247.
  world(); MIG247 = false; LOG = [];
  var b1 = await shell();
  check('before 247: 503 "needs database change 247", nothing made', b1.status === 503 && b1.body.error === 'Making a pub for a host needs database change 247 (one billing parent) first. Nothing was made.' && writes().length === 0 && DB.vp_venues.length === 2, b1);
  MIG247 = true;
  // The database itself refuses (a hand-made rule change, a race): a plain 409, never its words.
  world();
  var savedFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_venues$/.test(String(url)) && opts && opts.method === 'POST') return RS(400, parentFail('refused')); return savedFetch(url, opts); };
  var b2 = await shell();
  globalThis.fetch = savedFetch;
  check('the database refuses the venue: 409 billing_parent in plain words, nothing linked', b2.status === 409 && b2.body.code === 'billing_parent' && noRaw(b2) && DB.vp_host_venues.length === 0, b2);
  // A closed host; no such host; validation.
  world(); LOG = [];
  var c1 = await shell({ host_id: HEND }), c2 = await shell({ host_id: U(299) });
  check('a closed host: 409; no such host: 404; nothing made', c1.status === 409 && /closed/.test(c1.body.error) && c2.status === 404 && DB.vp_venues.length === 2 && writes().length === 0, [c1, c2]);
  var bads = [[{ state: '' }, 'state'], [{ state: 'XX' }, 'state'], [{ postcode: '' }, 'postcode'], [{ postcode: '2000' }, 'postcode'], [{ suburb: '' }, 'suburb'], [{ suburb: '<b>x' }, 'suburb'],
    [{ name: '' }, 'name'], [{ kind: 'bar' }, 'kind'], [{ real: undefined }, 'real'], [{ real: 'yes' }, 'real']];
  var allBad = true, seen = [];
  for (var bi = 0; bi < bads.length; bi++) { var rb = await shell(bads[bi][0]); seen.push(rb.status + ':' + rb.body.field); if (!(rb.status === 400 && rb.body.field === bads[bi][1] && /Nothing was made\.$/.test(rb.body.error))) allBad = false; }
  check('missing or wrong state, postcode (or one in another state), suburb, name, pub/club, real-or-test: 400 naming the box, nothing written', allBad && DB.vp_venues.length === 2 && writes().length === 0, seen);
  var pc = await shell({ postcode: '2000' });
  check('...a postcode in another state says which', /That postcode is in NSW, not QLD/.test(pc.body.error), pc.body);
  var gm = await shell({ games: ['bingo'] }), tm = await shell({ team_count: 0 }), rq = await shell({ request_id: 'x' });
  check('...no allowed game, 0 teams, a bad request id: 400, nothing made', gm.status === 400 && tm.status === 400 && rq.status === 400 && DB.vp_venues.length === 2, [gm, tm, rq]);

  section('5. REAL OR TEST IN THE NUMBERS (HQ > Insights: vprTestVenueIds, row 949)');
  world();
  await shell();
  var t1 = await shell({ name: 'Rehearsal Pub', suburb: 'Burleigh Heads', postcode: '4220', real: false, request_id: RQ2 });
  var realV = venuesNamed('The Shell Tavern')[0], testV = venuesNamed('Rehearsal Pub')[0] || {};
  check('a test shell: a test- TV address, HQ\'s own test mark, not held (ours), billed by the host and linked',
    t1.status === 200 && /^test-rehearsal-pub/.test(testV.slug) && testV.terms_required === false && testV.host_account_id === HA && active(testV.id).length === 1
    && audit('venue_marked_test').length === 1 && audit('venue_marked_test')[0].target === 'venue:' + testV.id && !t1.body.held_words, [t1, testV]);
  var ids = await vprTestVenueIds(ENV, DB.vp_venues.map(function (x) { return { id: x.id, name: x.name, slug: x.slug }; }), new Set());
  check('Insights counts the REAL shell as a customer venue and leaves the test one out', !ids.has(realV.id) && ids.has(testV.id), Array.from(ids));
  var t2 = await shell({ name: 'Test Night Pub', suburb: 'Tugun', postcode: '4224', request_id: null });
  check('a REAL shell named like a test venue is refused (it would be left out of every count): pick test or rename',
    t2.status === 400 && t2.body.field === 'name' && /read as a test venue/.test(t2.body.error) && venuesNamed('Test Night Pub').length === 0, t2);

  section('6. HQ > HOSTS: the two forms, asked on the page, the words, one request id per filled form');
  world();
  var ELS = { vphTab: { hidden: true }, vphBody: { innerHTML: '' } };
  var FORM = {};
  globalThis.document = { readyState: 'complete', getElementById: function (id) { return ELS[id] || null; },
    querySelector: function (sel) { return FORM[sel] || null; } };
  globalThis.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } };
  globalThis.VP_HOSTS_API = 'https://hq.example';
  var ASKED = [], ANSWER = true;
  globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(ANSWER); };
  var SENT = [];
  function sentMade() { return SENT.filter(function (x) { return x.path !== '/admin/host-plan/list'; }); }
  var underFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('https://hq.example/') !== 0) return underFetch(url, opts);
    SENT.push({ path: u.slice('https://hq.example'.length), body: JSON.parse(opts.body) });
    var h = (opts && opts.headers) || {};
    return _d.fetch(req(u.slice('https://hq.example'.length), JSON.parse(opts.body), h.Authorization ? { Authorization: h.Authorization } : {}), ENV).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(JSON.parse(r.body)); } };
    });
  };
  (0, eval)(HQSRC);
  var T = VPHostsHQ._t;
  await VPHostsHQ.load();
  var page = ELS.vphBody.innerHTML;
  check('HQ shows Add host once, above the hosts, with name, business, mobile, email', (page.match(/data-vph-addhost/g) || []).length === 1 && /data-vph-hname/.test(page) && /data-vph-hbiz/.test(page) && /data-vph-hmob/.test(page) && /data-vph-hemail/.test(page)
    && page.indexOf('data-vph-addhost') < page.indexOf('data-vph-host='), page.slice(0, 300));
  check('...and "Add a pub for this host" on every host card', (page.match(/data-vph-shell="/g) || []).length === DB.vp_host_accounts.filter(function (h) { return h.status !== 'ended'; }).length && /Add a pub for this host/.test(page), (page.match(/data-vph-shell="/g) || []).length);
  var sh = T.shellHtml({ id: HA, trading_name: 'Quiz Co A' });
  check('...real or test has NO default (its first choice is the question), and neither do state and pub or club',
    /<select data-vph-sreal="[^"]+" aria-label="Real or test"><option value="">Real or test\?<\/option>/.test(sh) && !/selected/.test(sh)
    && /<option value="">State<\/option>/.test(sh) && /<option value="">Pub or club<\/option>/.test(sh), sh);
  check('...a name with markup is escaped on the button', /data-name="&lt;b&gt;Q&quot;/.test(T.shellHtml({ id: HA, trading_name: '<b>Q"' })));
  function fill(hostId, f, games, n) {
    FORM['[data-vph-sname="' + hostId + '"]'] = { value: f.name }; FORM['[data-vph-ssub="' + hostId + '"]'] = { value: f.suburb };
    FORM['[data-vph-sstate="' + hostId + '"]'] = { value: f.state }; FORM['[data-vph-spc="' + hostId + '"]'] = { value: f.postcode };
    FORM['[data-vph-skind="' + hostId + '"]'] = { value: f.kind }; FORM['[data-vph-sreal="' + hostId + '"]'] = { value: f.real };
    FORM['[data-vph-sgame="trivia"][data-host="' + hostId + '"]'] = { checked: games.indexOf('trivia') >= 0 };
    FORM['[data-vph-sgame="musical"][data-host="' + hostId + '"]'] = { checked: games.indexOf('musical') >= 0 };
    FORM['[data-vph-steams="' + hostId + '"]'] = { value: String(n) };
  }
  function btn(attrs, hostId) {
    return { getAttribute: function (k) { return attrs[k] == null ? null : attrs[k]; }, id: '',
      closest: function (s) { if (s === 'button') return this; if (s === '[data-vph-host]') return hostId ? { getAttribute: function () { return hostId; } } : null; return null; } };
  }
  async function click(attrs, hostId) { var b = btn(attrs, hostId); var r = T.onClick({ target: b }); if (r && r.then) await r; }
  var F0 = { name: 'Page Pub', suburb: 'Palm Beach', state: 'QLD', postcode: '4221', kind: 'pub', real: '' };
  fill(HA, F0, ['trivia'], 6); ASKED = []; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('real or test not chosen: the page says so in red, asks nothing and sends nothing', ASKED.length === 0 && SENT.length === 0 && T.S.msg[HA].text === 'Choose real or test.' && T.S.msg[HA].bad === true, T.S.msg[HA]);
  F0.real = 'real'; fill(HA, F0, ['trivia'], 6); ANSWER = false;
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('a REAL pub: asked on the page (vpAsk) in words that say REAL and that it counts as a customer; "no" sends nothing',
    ASKED.length === 1 && /^Make Page Pub, Palm Beach QLD as a REAL pub billed by Quiz Co A, and put it on their plan\? It counts as a customer venue\. Nothing is sent to anyone\.$/.test(ASKED[0]) && SENT.length === 0 && venuesNamed('Page Pub').length === 0, ASKED);
  ANSWER = true; ASKED = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var pv = venuesNamed('Page Pub')[0] || {};
  check('"yes": the page sends exactly the form (real true, the games, the teams, a request id) and the pub is made and linked',
    sentMade().length === 1 && SENT[0].path === '/admin/host-plan/venue-shell' && SENT[0].body.real === true && SENT[0].body.postcode === '4221' && SENT[0].body.games.join() === 'trivia'
    && SENT[0].body.team_count === 6 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(SENT[0].body.request_id) && active(pv.id).length === 1, SENT);
  check('...and says what was made, its TV address and the card, and NO "games wait" line (a real shell is not held: Q1 (b))',
    /^Made Page Pub \(Palm Beach, TV address page-pub\) and put it on the plan\. Hosted by card made\.$/.test(T.S.msg[HA].text) && !/section 6/.test(T.S.msg[HA].text) && T.S.msg[HA].bad === false, T.S.msg[HA]);
  var firstReq = SENT[0].body.request_id; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('a second tap on the same filled form: a NEW request id (the first went through), refused as the same pub, red',
    SENT.length === 1 && SENT[0].body.request_id !== firstReq && T.S.msg[HA].bad === true && /already exists for this host/.test(T.S.msg[HA].text) && venuesNamed('Page Pub').length === 1, [SENT, T.S.msg[HA]]);
  var keptReq = SENT[0].body.request_id; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('...after a refusal the request id is KEPT (a retry of the same form is the same request)', SENT.length === 1 && SENT[0].body.request_id === keptReq, SENT);
  var F1 = { name: 'Rehearsal Page Pub', suburb: 'Tugun', state: 'QLD', postcode: '4224', kind: 'pub', real: 'test' };
  fill(HB, F1, ['trivia', 'musical'], 4); ASKED = []; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HB, 'data-name': 'Quiz Co B' }, HB);
  check('a TEST pub: the ask says TEST and left out of every count; real false is sent; no section 6 words',
    /as a TEST pub \(ours, left out of every count\) billed by Quiz Co B/.test(ASKED[0] || '') && SENT[0] && SENT[0].body.real === false && /test-rehearsal-page-pub/.test(T.S.msg[HB].text) && !/section 6/.test(T.S.msg[HB].text), [ASKED, SENT, T.S.msg[HB]]);
  // Add host from the page.
  FORM['[data-vph-hname]'] = { value: 'Dee' }; FORM['[data-vph-hbiz]'] = { value: 'Dee Quiz' }; FORM['[data-vph-hmob]'] = { value: '0491 570 007' }; FORM['[data-vph-hemail]'] = { value: '' };
  ASKED = []; SENT = [];
  await click({ 'data-vph-act': 'hostadd' }, null);
  check('Add host: asked on the page first, then one host-add with the boxes, and the words say Setting up and nothing sent',
    /^Add Dee Quiz as a host, signing in with 0491 570 007\? They start as Setting up\. Nothing is sent to them\.$/.test(ASKED[0] || '') && sentMade().length === 1 && SENT[0].path === '/admin/host-plan/host-add'
    && SENT[0].body.mobile === '0491 570 007' && /^Added Dee Quiz, Setting up\. Their sign-in is that mobile\. Make them Live when ready\. Nothing is sent yet\. When they sign in the first time they get the welcome and accept the Terms\.$/.test(T.S.msg['host-add'].text)
    && DB.vp_host_accounts.filter(function (h) { return h.trading_name === 'Dee Quiz'; }).length === 1, [ASKED, SENT, T.S.msg['host-add']]);
  FORM['[data-vph-hmob]'] = { value: '' }; SENT = []; ASKED = [];
  await click({ 'data-vph-act': 'hostadd' }, null);
  check('...a box left empty: red words, nothing asked or sent', SENT.length === 0 && ASKED.length === 0 && T.S.msg['host-add'].bad === true, T.S.msg['host-add']);
  check('the page asks nothing with the browser\'s own dialogs', !/\b(confirm|alert|prompt)\s*\(/.test(HQSRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));
  check('no em dash, lowercase venueplay in the new page words', !/—/.test(T.shellHtml({ id: HA, trading_name: 'x' }) + T.addHostHtml()) && !/VenuePlay|Venueplay/.test(T.shellHtml({ id: HA, trading_name: 'x' }) + T.addHostHtml() + T.shellAsk('h', F0)));

  section('6b. AFTER REVIEW (review-host-venue-shell-1dec): the twin as LIVE rows are, two taps at once, ids in the words, HQ tags, the bill');
  // LIVE rows: no Worker path writes vp_venues.suburb, so a real venue has a postcode and suburb NULL (M1).
  var VROY = U(120), VMILL = U(121), VSEED = U(122), VFAR = U(123);
  function liveWorld() {
    world();
    DB.vp_venues.push(
      { id: VROY, name: 'Royal Hotel', slug: 'royal-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-2', group_id: null, host_account_id: null, status: 'active', created_at: '2026-10-01T00:00:00Z' },
      { id: VMILL, name: 'Old Mill Hotel', slug: 'old-mill-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-3', group_id: null, host_account_id: null, status: 'active', closed_at: '2026-11-01T00:00:00Z', created_at: '2026-09-01T00:00:00Z' },
      { id: VSEED, name: 'Seed Arms', slug: 'seed-arms', suburb: null, postcode: null, au_state: 'QLD', founding_id: 'f-4', group_id: null, host_account_id: null, status: 'active', created_at: '2026-08-01T00:00:00Z' },
      { id: VFAR, name: 'Far Pub', slug: 'far-pub', suburb: null, postcode: '4551', au_state: 'QLD', founding_id: 'f-5', group_id: null, host_account_id: null, status: 'active', created_at: '2026-08-01T00:00:00Z' });
  }
  liveWorld(); DB.vp_venues.filter(function (x) { return x.id === VPAY; })[0].suburb = null; LOG = [];
  var m1 = await shell({ name: 'Paying Pub', suburb: 'Burleigh Heads', postcode: '4220' });
  check('M1 THE REVIEWER\'S CASE: a paying pub with suburb NULL (as on LIVE) and the same postcode: 409 with its own account, nothing written',
    m1.status === 409 && m1.body.code === 'shell_exists' && /with its own venueplay account/.test(m1.body.error) && m1.body.venue_id === VPAY && writes().length === 0 && DB.vp_venues.length === 6, m1);
  var m2 = await shell({ name: 'Paying Pub', suburb: 'Miami', postcode: '4220' });
  check('...the same name and postcode typed with ANOTHER suburb: still 409, nothing written (TEST step 1)', m2.status === 409 && m2.body.venue_id === VPAY && writes().length === 0, m2);
  var vars = ['THE ROYAL HOTEL', 'the royal hotel', 'Royal Hotél', ' Royal  Hotel ', "The Royal Hotel"], varsOk = true, varsSeen = [];
  for (var vi = 0; vi < vars.length; vi++) { var rv = await shell({ name: vars[vi], suburb: 'Burleigh Heads', postcode: '4220', request_id: null }); varsSeen.push(rv.status + ':' + rv.body.code); if (!(rv.status === 409 && rv.body.code === 'shell_exists' && rv.body.venue_id === VROY)) varsOk = false; }
  check('...case, "The ", an accent, extra spaces: the same pub, 409 naming Royal Hotel with its id and TV address, nothing written',
    varsOk && writes().length === 0 && DB.vp_venues.length === 6, varsSeen);
  var m3 = await shell({ name: 'Royal Tavern', suburb: 'Burleigh Heads', postcode: '4220', request_id: null });
  check('...Royal TAVERN at that postcode (Hotel vs Tavern): 409 shell_looks_like "Looks like Royal Hotel ... If Royal Hotel is a different pub, say so", nothing written',
    m3.status === 409 && m3.body.code === 'shell_looks_like' && m3.body.looks_like === 'Royal Hotel' && /^Looks like Royal Hotel \(4220, TV address royal-hotel\) is already on venueplay with its own venueplay account/.test(m3.body.error)
    && /If Royal Hotel is a different pub, say so and make it\.$/.test(m3.body.error) && writes().length === 0, m3);
  var m4 = await shell({ name: 'Royal Tavern', suburb: 'Burleigh Heads', postcode: '4220', request_id: null, not_same: true });
  check('...and when HQ says it is a different pub (not_same): made, billed by the host', m4.status === 200 && venuesNamed('Royal Tavern').length === 1 && venuesNamed('Royal Tavern')[0].host_account_id === HA, m4);
  var m4b = await shell({ name: 'Royal Hotel', suburb: 'Burleigh Heads', postcode: '4220', request_id: null, not_same: true });
  check('...not_same never gets past the SAME name (only the kind-of-place look-alike)', m4b.status === 409 && m4b.body.code === 'shell_exists' && venuesNamed('Royal Hotel').length === 1, m4b);
  var m5 = await shell({ name: 'Far Pub', suburb: 'Miami', postcode: '4220', request_id: null });
  check('the same name in ANOTHER postcode (4551, suburb unknown): allowed, made', m5.status === 200 && venuesNamed('Far Pub').length === 2, m5);
  var m6 = await shell({ name: 'Old Mill Hotel', suburb: 'Miami', postcode: '4220', request_id: null });
  check('a CLOSED venue with the same name: 409 "closed ... ask Dean before opening it again" with its id, nothing made',
    m6.status === 409 && /^Looks like Old Mill Hotel \(4220, TV address old-mill-hotel\) is on venueplay, closed\. It is not made again: ask Dean before opening it again\. Venue id /.test(m6.body.error) && venuesNamed('Old Mill Hotel').length === 1, m6);
  LOG = [];
  var m7 = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: null });
  check('an old row with no postcode and no suburb, same name: "unsure" is ASKED (409 shell_unsure), nothing made, and the words never say to link that venue (fix 2, S-B)',
    m7.status === 409 && m7.body.code === 'shell_unsure' && m7.body.venue_id === VSEED && m7.body.looks_like === 'Seed Arms' && venuesNamed('Seed Arms').length === 1
    && m7.body.error === 'This may be the same pub as Seed Arms (venue id ' + VSEED + ', TV address seed-arms, no postcode on file). If it is a different pub, say so and make it.'
    && !/Add venue|Link that venue/.test(m7.body.error), m7);
  var twinRead = LOG.filter(function (l) { return l.method === 'GET' && /\/rest\/v1\/vp_venues\?or=/.test(l.url); })[0];
  check('the twin read asks by postcode OR suburb OR neither (not suburb alone)', twinRead && /postcode\.eq\.4220/.test(decodeURIComponent(twinRead.url)) && /suburb\.ilike\."Miami"/.test(decodeURIComponent(twinRead.url))
    && /,postcode\.is\.null\)/.test(decodeURIComponent(twinRead.url)) && !/and\(postcode\.is\.null/.test(decodeURIComponent(twinRead.url)), twinRead && decodeURIComponent(twinRead.url));

  // S1: two identical requests at the same moment (a double tap that got through): one venue.
  world();
  var both = await Promise.all([shell(), shell()]);
  var codes = both.map(function (x) { return x.status + ':' + (x.body.code || 'ok'); }).sort();
  check('S1 two identical requests at once: ONE venue, one 200, the other 409 shell_race "made a moment ago by another tap" with its id',
    venuesNamed('The Shell Tavern').length === 1 && codes.join() === '200:ok,409:shell_race' && both.some(function (x) { return /was made a moment ago by another tap\. Nothing more was made\. Venue id /.test(x.body.error || ''); })
    && DB.vp_host_venues.filter(function (l) { return l.status === 'active'; }).length === 1 && DB.vp_screens.length === 1, [both, DB.vp_venues.map(function (x) { return x.slug; })]);
  // The other order: the second read "no twin" BEFORE the first was made, but chose its TV address after (so no clash).
  world();
  var STALE = 0, raceFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (STALE > 0 && /\/rest\/v1\/vp_venues\?or=/.test(String(url)) && (!opts || !opts.method || opts.method === 'GET')) { STALE--; return RS(200, []); } return raceFetch(url, opts); };
  var ra = await shell();
  STALE = 1;
  var rb = await shell();
  globalThis.fetch = raceFetch;
  check('...a second make that read "no twin" too early and got its own TV address: it sees the first after making, takes itself away, 409 shell_race; one venue, one link, one screen',
    ra.status === 200 && rb.status === 409 && rb.body.code === 'shell_race' && rb.body.venue_id === ra.body.shell.id && venuesNamed('The Shell Tavern').length === 1
    && DB.vp_host_venues.length === 1 && DB.vp_screens.length === 1 && DB.vp_venue_settings.length === 1 && ev('host_venue_shell_made').length === 1, [rb, DB.vp_venues.map(function (x) { return x.slug; })]);

  // REVIEWER: both insert BEFORE either re-reads (different TV addresses, same pub key).
  async function interleave(names) {
    world();
    var base = globalThis.fetch, posts = 0, waiters = [], reads = 0;
    globalThis.fetch = function (url, opts) {
      var u = String(url), m = (opts && opts.method) || 'GET';
      if (/\/rest\/v1\/vp_venues\?or=/.test(u) && m === 'GET') {
        reads++;
        if (reads <= names.length) return base(url, opts);            // the first twin reads: all before any insert
        return new Promise(function (res) { var go = function () { res(base(url, opts)); }; if (posts >= names.length) go(); else waiters.push(go); });
      }
      var p = base(url, opts);
      if (/\/rest\/v1\/vp_venues(\?|$)/.test(u) && m === 'POST') return p.then(function (r) { posts++; if (posts >= names.length) waiters.splice(0).forEach(function (w) { w(); }); return r; });
      return p;
    };
    var gate = []; var firstReads = 0;
    var out = await Promise.all(names.map(function (n, i) { return shell({ name: n, request_id: null }); }));
    globalThis.fetch = base;
    return { out: out.map(function (x) { return x.status + ':' + (x.body.code || 'ok'); }), venues: DB.vp_venues.filter(function (v) { return /shell-tavern/.test(v.slug); }).map(function (v) { return v.slug + '@' + (v.created_at || '-'); }), links: DB.vp_host_venues.length };
  }
  var I2 = await interleave(['The Shell Tavern', 'Shell Tavern']);
  print('REVIEWER interleave 2: ' + JSON.stringify(I2));
  check('REVIEWER 2 at once, both inserted before either re-read: exactly one venue', I2.venues.length === 1, I2);
  var I3 = await interleave(['The Shell Tavern', 'Shell Tavern', 'THE  SHELL TAVERN!']);
  print('REVIEWER interleave 3: ' + JSON.stringify(I3));
  check('REVIEWER 3 at once: exactly one venue', I3.venues.length === 1, I3);

  section('6c. FIX 2 (re-review S-B to S-E): "unsure" asked, the name with the suburb on it, every row read, a failed re-read');
  // S-B: the same name on an old row with no postcode is an ASK; only an exact true makes it; 'same' stays a hard stop.
  liveWorld(); LOG = [];
  var b1 = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: null, confirm_different: 'true' });
  var b1b = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: null, confirm_different: 1 });
  check('S-B "unsure": confirm_different must be exactly true ("true" and 1 are still asked, nothing made)',
    b1.status === 409 && b1.body.code === 'shell_unsure' && b1b.status === 409 && b1b.body.code === 'shell_unsure' && venuesNamed('Seed Arms').length === 1 && writes().length === 0, [b1, b1b]);
  var b2 = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: RQ2, confirm_different: true });
  var made2 = venuesNamed('Seed Arms').filter(function (v) { return v.id !== VSEED; })[0] || {};
  check('...HQ says it is a different pub (confirm_different: true): made as a new pub, billed by this host, linked; the old postcode-less row untouched',
    b2.status === 200 && venuesNamed('Seed Arms').length === 2 && made2.host_account_id === HA && made2.postcode === '4220'
    && DB.vp_host_venues.filter(function (l) { return l.venue_id === made2.id && l.status === 'active'; }).length === 1
    && venuesNamed('Seed Arms').filter(function (v) { return v.id === VSEED; })[0].founding_id === 'f-4', [b2, made2]);
  check('...and it does not take ITSELF away after the make (the old postcode-less row is not "made earlier" of the same pub)', !!made2.id && b2.body.code !== 'shell_race', b2.body);
  var b3 = await shell({ name: 'Paying Pub', suburb: 'Miami', postcode: '4220', request_id: null, confirm_different: true, not_same: true });
  check('...confirm_different never gets past a SAME pub (same name, same postcode): 409 shell_exists', b3.status === 409 && b3.body.code === 'shell_exists' && b3.body.venue_id === VPAY && venuesNamed('Paying Pub').length === 1, b3);
  liveWorld();
  var VNONE = U(124);
  DB.vp_venues.push({ id: VNONE, name: 'Lone Hotel', slug: 'lone-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: null, status: 'active', created_at: '2026-07-01T00:00:00Z' });
  var b4 = await shell({ name: 'Lone Hotel', suburb: 'Miami', postcode: '4220', request_id: null });
  check('S-B words: a CLEAR twin with no payer says "<X> already exists (venue id, TV address). Link that venue to this host from HQ > Hosts > Add venue, or ask Dean."',
    b4.status === 409 && b4.body.code === 'shell_exists' && b4.body.error === 'Lone Hotel already exists (venue id ' + VNONE + ', TV address lone-hotel). Link that venue to this host from HQ > Hosts > Add venue, or ask Dean.', b4);
  var b5 = await shell({ name: 'Lone Tavern', suburb: 'Miami', postcode: '4220', request_id: null });
  check('...a LOOK-ALIKE of a venue with no payer never tells HQ to link that venue (asked, no "Add venue" or "venue id X" instruction)',
    b5.status === 409 && b5.body.code === 'shell_looks_like' && !/Add venue|Link that venue|put it on/.test(b5.body.error) && b5.body.error.indexOf(VNONE) > 0, b5);
  var b6 = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: null });
  check('...the "unsure" words never tell HQ to link that venue either', b6.body.code === 'shell_unsure' && !/Add venue|Link that venue|put it on/.test(b6.body.error), b6);

  // S-C: "Royal Hotel Tugun" beside "Royal Hotel" at one postcode is asked, never made silently.
  liveWorld();
  var c1 = await shell({ name: 'Royal Hotel Tugun', suburb: 'Tugun', postcode: '4220', request_id: null });
  var c2 = await shell({ name: 'Royal Hotel Kirra', suburb: 'Burleigh Heads', postcode: '4220', request_id: null });
  var c3 = await shell({ name: 'The Royal Hotel Burleigh Heads', suburb: 'Burleigh Heads', postcode: '4220', request_id: null });
  check('S-C a name with a suburb on it beside "Royal Hotel" at the same postcode: asked (409 shell_looks_like naming Royal Hotel), nothing made',
    [c1, c2, c3].every(function (x) { return x.status === 409 && x.body.code === 'shell_looks_like' && x.body.venue_id === VROY; }) && DB.vp_venues.length === 6, [c1, c2, c3].map(function (x) { return x.status + ':' + x.body.code; }));
  var c4 = await shell({ name: 'Royal Hotel Tugun', suburb: 'Tugun', postcode: '4220', request_id: null, not_same: true });
  check('...yes, a different pub (not_same): made', c4.status === 200 && venuesNamed('Royal Hotel Tugun').length === 1, c4);
  var c5 = await shell({ name: 'Royal Hotel', suburb: 'Currumbin', postcode: '4223', request_id: null });
  check('...the other way round is not a twin at ANOTHER postcode: "Royal Hotel" in Currumbin 4223 is made (a core inside a name is asked only at one postcode or suburb)', c5.status === 200, c5);
  liveWorld();
  DB.vp_venues.push({ id: U(125), name: 'Grand Hotel Tugun', slug: 'grand-hotel-tugun', suburb: null, postcode: '4224', au_state: 'QLD', founding_id: 'f-9', group_id: null, host_account_id: null, status: 'active', created_at: '2026-07-01T00:00:00Z' });
  var c6 = await shell({ name: 'Grand Hotel', suburb: 'Tugun', postcode: '4224', request_id: null });
  check('...and the reverse: "Grand Hotel" typed beside an existing "Grand Hotel Tugun" at its postcode is asked', c6.status === 409 && c6.body.code === 'shell_looks_like' && c6.body.venue_id === U(125), c6);
  liveWorld();
  var c7 = await shell({ name: 'Seed Arms Miami', suburb: 'Miami', postcode: '4220', request_id: null });
  check('...the typed suburb comes off the end of the name: "Seed Arms Miami" in Miami beside an old "Seed Arms" with no postcode is asked like Seed Arms itself', c7.status === 409 && c7.body.code === 'shell_looks_like' && c7.body.venue_id === VSEED, c7);
  // The reviewer's fixture style: 200 LIVE-shaped rows (10 postcodes x 20 names, suburb NULL), each typed back with a suburb on it.
  var NAMES20 = ['Royal Hotel', 'Grand Hotel', 'Commercial Hotel', 'Railway Hotel', 'Exchange Hotel', 'Criterion Hotel', 'Imperial Hotel', 'Federal Hotel', 'Court House Hotel', 'Kings Arms',
    'Queens Arms', 'Lord Nelson', 'Shamrock Hotel', 'Victoria Hotel', 'Albion Hotel', 'Crown Hotel', 'Bridge Hotel', 'Star Hotel', 'Golden Fleece', 'Plough Inn'];
  var PCS10 = ['4220', '4221', '4223', '4224', '4225', '4226', '4227', '4228', '4209', '4211'];
  world(); var fx = 0;
  PCS10.forEach(function (pc) { NAMES20.forEach(function (nm) { fx++; DB.vp_venues.push({ id: U(3000 + fx), name: nm, slug: vpaSlugify(nm) + '-' + pc, suburb: null, postcode: pc, au_state: 'QLD', founding_id: 'f-x' + fx, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' }); }); });
  var made200 = 0, asked200 = 0, seen200 = {};
  for (var pi = 0; pi < PCS10.length; pi++) for (var ni = 0; ni < NAMES20.length; ni++) {
    var r200 = await shell({ name: NAMES20[ni] + ' Tugun', suburb: 'Tugun', postcode: PCS10[pi], request_id: null });
    seen200[r200.status + ':' + (r200.body.code || 'ok')] = (seen200[r200.status + ':' + (r200.body.code || 'ok')] || 0) + 1;
    if (r200.status === 200) made200++; else if (r200.body.code === 'shell_looks_like') asked200++;
  }
  check('S-C FIXTURE: 200 LIVE-shaped rows (suburb NULL), each typed again as "<name> Tugun" at its postcode: 0 of 200 made silently, 200 of 200 asked', made200 === 0 && asked200 === 200, seen200);
  var free200 = 0;
  for (var fi = 0; fi < NAMES20.length; fi++) { var rf = await shell({ name: NAMES20[fi], suburb: 'Noosa Heads', postcode: '4567', request_id: null }); if (rf.status === 200) free200++; }
  check('...and the same 20 names at a postcode none of them is at (4567): all 20 made, nothing asked (no false asks)', free200 === 20, free200);

  // S-D: every possible twin is read: a row with no postcode but a suburb set, and past the first 1000 rows.
  liveWorld();
  DB.vp_venues.push({ id: U(126), name: 'Suburb Only Arms', slug: 'suburb-only-arms', suburb: 'Coolangatta', postcode: null, au_state: 'QLD', founding_id: 'f-10', group_id: null, host_account_id: null, status: 'active', created_at: '2026-07-01T00:00:00Z' });
  var d1x = await shell({ name: 'Suburb Only Arms', suburb: 'Miami', postcode: '4220', request_id: null });
  check('S-D a row with NO postcode but another suburb set (seeds, hand SQL), same name: found and asked (it was missed)', d1x.status === 409 && d1x.body.code === 'shell_unsure' && d1x.body.venue_id === U(126), d1x);
  world();
  for (var fz = 0; fz < 1200; fz++) DB.vp_venues.push({ id: U(5000 + fz), name: 'Filler ' + fz, slug: 'filler-' + fz, suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-z' + fz, group_id: null, host_account_id: null, status: 'active', created_at: '2026-01-01T00:00:00Z' });
  DB.vp_venues.push({ id: U(6999), name: 'Newest Pub', slug: 'newest-pub', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-new', group_id: null, host_account_id: null, status: 'active', created_at: '2026-11-30T00:00:00Z' });
  DB.vp_venues.unshift(DB.vp_venues.pop());
  LOG = [];
  var d2x = await shell({ name: 'Newest Pub', suburb: 'Miami', postcode: '4220', request_id: null });
  var pages = LOG.filter(function (l) { return l.method === 'GET' && /\/rest\/v1\/vp_venues\?or=/.test(l.url); });
  check('S-D past 1000 possible twins: the NEWEST is still found (read newest first, page by page), 409, nothing made',
    d2x.status === 409 && d2x.body.code === 'shell_exists' && d2x.body.venue_id === U(6999) && venuesNamed('Newest Pub').length === 1 && pages.length === 2
    && /order=created_at\.desc,id\.desc&limit=1000&offset=0$/.test(pages[0].url) && /&offset=1000$/.test(pages[1].url), [d2x, pages.map(function (l) { return l.url.slice(-60); })]);
  world();
  var endless = globalThis.fetch, fake1000 = []; for (var fk = 0; fk < 1000; fk++) fake1000.push({ id: 'x' + fk, name: 'Other ' + fk, postcode: '4220' });
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_venues\?or=/.test(String(url))) return RS(200, fake1000); return endless(url, opts); };
  var d3x = await shell({ name: 'Endless Pub', suburb: 'Miami', postcode: '4220', request_id: null });
  globalThis.fetch = endless;
  check('...more possible twins than it will read (20 pages): fails closed, 503, nothing made', d3x.status === 503 && venuesNamed('Endless Pub').length === 0, d3x);

  // S-E: the re-read after the make fails: the venue is taken away, nothing half made.
  world();
  var rr = 0, eBase = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (/\/rest\/v1\/vp_venues\?or=/.test(String(url)) && (!opts || !opts.method || opts.method === 'GET') && ++rr === 2) return RS(500, { message: 'blip' }); return eBase(url, opts); };
  var e1 = await shell();
  globalThis.fetch = eBase;
  check('S-E the re-read after the make throws: the made venue is taken away and HQ reads "Nothing was made: try again." (503); no audit, settings, screen or link',
    e1.status === 503 && e1.body.error === 'Nothing was made: try again.' && venuesNamed('The Shell Tavern').length === 0 && DB.vp_venue_settings.length === 0 && DB.vp_screens.length === 0
    && DB.vp_host_venues.length === 0 && ev('host_venue_shell_made').length === 0, [e1, venuesNamed('The Shell Tavern').length]);
  var e2 = await shell();
  check('...and trying again makes it once, whole', e2.status === 200 && venuesNamed('The Shell Tavern').length === 1 && DB.vp_screens.length === 1 && DB.vp_host_venues.length === 1, e2);
  world(); rr = 0;
  globalThis.fetch = function (url, opts) { var u = String(url), m = (opts && opts.method) || 'GET';
    if (/\/rest\/v1\/vp_venues\?or=/.test(u) && m === 'GET' && ++rr === 2) return RS(500, { message: 'blip' });
    if (/\/rest\/v1\/vp_venues\?id=eq\./.test(u) && m === 'DELETE') return RS(500, { message: 'blip' });
    return eBase(url, opts); };
  var e3 = await shell();
  globalThis.fetch = eBase;
  var e3v = venuesNamed('The Shell Tavern')[0] || {};
  check('...if taking it away fails too: 503 that names the venue id to close (never "Nothing was made"), nothing else written for it',
    e3.status === 503 && e3.body.code === 'shell_unchecked' && e3.body.venue_id === e3v.id && e3.body.error.indexOf(e3v.id) > 0 && !/Nothing was made/.test(e3.body.error)
    && DB.vp_screens.length === 0 && DB.vp_host_venues.length === 0, e3);

  // S4: the made-audit write failed, so a retry cannot be matched to its request: the 409 now names the venue id.
  world(); FAIL['vp_host_events:POST'] = 1;
  var s4a = await shell();
  var s4b = await shell();
  var s4v = venuesNamed('The Shell Tavern')[0] || {};
  check('S4 the made-audit write fails, then a retry: 409 that SHOWS the venue id in its words (use Add venue with it), one venue',
    s4a.status === 200 && s4b.status === 409 && s4b.body.error.indexOf(s4v.id) > 0 && /If it is not on the plan yet, link it from HQ > Hosts > Add venue\.$/.test(s4b.body.error) && venuesNamed('The Shell Tavern').length === 1, [s4a.status, s4b]);

  // S8: the bill preview for a host with a shell.
  world();
  await shell();
  await shell({ name: 'Test Bill Pub', suburb: 'Tugun', postcode: '4224', real: false, request_id: RQ2, team_count: 5 });
  // Quiz Co A's plan started on 1 Sep 2026 (13 Dec 2026: the bill day and free month come from it): its next bill is a whole month.
  DB.vp_host_events.push({ id: 'plan-on-a', host_id: HA, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: '2026-08-31T14:30:00Z' });
  var pv8 = await call('/admin/host-plan/bill-preview', { host_id: HA }, ADMIN);   // the host's own next bill (no dates: the server's)
  check('S8 bill preview for a host with shells: both of its pubs billed at their teams (8 + 5), nothing else',
    pv8.status === 200 && pv8.body.teams === 13 && (pv8.body.venues || []).length === 2 && !(pv8.body.venues || []).some(function (x) { return x.venue_id === VPAY; }), pv8.body);

  // S6: HQ's list says real/test and held on each venue row.
  var ls8 = await call('/admin/host-plan/list', {}, ADMIN);
  var vs8 = (((ls8.body.hosts || []).filter(function (h) { return h.id === HA; })[0] || {}).venues || []);
  var realRow = vs8.filter(function (x) { return x.name === 'The Shell Tavern'; })[0] || {}, testRow = vs8.filter(function (x) { return x.name === 'Test Bill Pub'; })[0] || {};
  check('S6 HQ list: the real shell is Real and NOT held (Q1 (b)), the test shell is Test and not held',
    realRow.test === false && realRow.held === false && testRow.test === true && testRow.held === false, vs8);
  // A shell made BEFORE Q1 (b) still carries terms_required true (main clears those by hand): HQ still tags it held.
  DB.vp_venues.forEach(function (x) { if (x.name === 'The Shell Tavern') x.terms_required = true; });
  var ls8o = await call('/admin/host-plan/list', {}, ADMIN);
  var oldRow = ((((ls8o.body.hosts || []).filter(function (h) { return h.id === HA; })[0] || {}).venues || []).filter(function (x) { return x.name === 'The Shell Tavern'; })[0] || {});
  check('...a shell made before Q1 (b) (terms_required still true, nothing accepted) is still tagged held in HQ', oldRow.test === false && oldRow.held === true, oldRow);
  DB.vp_venues.forEach(function (x) { if (x.name === 'The Shell Tavern') x.terms_required = false; });
  var me8 = await call('/host-plan/me', {}, HOSTA);
  check('...the host\'s own page carries no tags (HQ only)', me8.status === 200 && me8.body.venues.every(function (x) { return x.test === undefined && x.held === undefined; }), me8.body.venues);
  var tg = T.venueTags({ test: false, held: true }) + '|' + T.venueTags({ test: true, held: false }) + '|' + T.venueTags({});
  check('...and the page shows them as badges: Real + "Games wait for Terms section 6", Test, nothing when unknown',
    /class="badge" data-vph-vtest="real">Real</.test(tg) && /data-vph-vheld[^>]*>Games wait for Terms section 6</.test(tg) && /data-vph-vtest="test">Test</.test(tg) && /\|$/.test(tg) && !/—/.test(tg), tg);

  // S1 on the page: a second tap while the first is on its way sends nothing.
  world(); await VPHostsHQ.load();
  var F8 = { name: 'Busy Pub', suburb: 'Palm Beach', state: 'QLD', postcode: '4221', kind: 'pub', real: 'test' };
  fill(HA, F8, ['trivia'], 6); ASKED = []; SENT = []; ANSWER = true;
  var b8 = btn({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var p1 = T.onClick({ target: b8 }), p2 = T.onClick({ target: b8 });
  var offDuring = b8.disabled === true && T.BUSY[HA] === true;
  if (p1 && p1.then) await p1; if (p2 && p2.then) await p2;
  check('S1 page: a double tap on Make it and add it asks once and sends ONE request; the button is off while it is on its way, on again after',
    offDuring && ASKED.length === 1 && sentMade().length === 1 && venuesNamed('Busy Pub').length === 1 && b8.disabled === false && T.BUSY[HA] === false, [ASKED, sentMade().length, b8.disabled]);
  check('...the button is drawn off (and says Making it...) while busy', /disabled>Making it\.\.\.<\/button>/.test((T.BUSY[HA] = true, T.shellHtml({ id: HA, trading_name: 'x' }))) && (T.BUSY[HA] = false, true));
  var hb8 = btn({ 'data-vph-act': 'hostadd' }, null);
  FORM['[data-vph-hname]'] = { value: 'Ed' }; FORM['[data-vph-hbiz]'] = { value: 'Ed Quiz' }; FORM['[data-vph-hmob]'] = { value: '0491 570 008' }; FORM['[data-vph-hemail]'] = { value: '' };
  SENT = []; ASKED = [];
  var q1 = T.onClick({ target: hb8 }), q2 = T.onClick({ target: hb8 }); if (q1 && q1.then) await q1; if (q2 && q2.then) await q2;
  check('...and on Add host: one ask, one request', ASKED.length === 1 && sentMade().length === 1, [ASKED, sentMade()]);

  // S5: one request id per FILLED form: a changed box after a refusal is a new request.
  fill(HA, F8, ['trivia'], 6); SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var idA = SENT[0] && SENT[0].body.request_id; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var idA2 = SENT[0] && SENT[0].body.request_id;
  check('...a refusal keeps what was typed in the form (redrawn with its values, not emptied)',
    T.S.msg[HA].bad === true && /data-vph-sname="[^"]+"[^>]*value="Busy Pub"/.test(T.shellHtml({ id: HA, trading_name: 'x' })) && /<option value="test" selected>/.test(T.shellHtml({ id: HA, trading_name: 'x' }))
    && /value="6" data-vph-steams/.test(T.shellHtml({ id: HA, trading_name: 'x' })) && !/data-vph-sgame="musical"[^>]*checked/.test(T.shellHtml({ id: HA, trading_name: 'x' })), T.S.msg[HA]);
  F8.name = 'Busy Pub Two'; fill(HA, F8, ['trivia'], 6); SENT = [];
  ANSWER = false; await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA); ANSWER = true;
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var idB = SENT[0] && SENT[0].body.request_id;
  check('S5 after a refusal the same form keeps its id; a CHANGED box is a new request id', idA && idA === idA2 && idB && idB !== idA && venuesNamed('Busy Pub Two').length === 1, [idA, idA2, idB]);
  check('...and after it goes through the form is empty for the next pub', !/value="Busy Pub/.test(T.shellHtml({ id: HA, trading_name: 'x' })));

  // The look-alike on the page: HQ is asked whether it is a different pub; yes makes it, no makes nothing.
  liveWorld(); await VPHostsHQ.load();
  var F9 = { name: 'Royal Tavern', suburb: 'Burleigh Heads', state: 'QLD', postcode: '4220', kind: 'pub', real: 'real' };
  fill(HA, F9, ['trivia'], 6); ASKED = []; SENT = []; ANSWER = true;
  var looksAnswers = [true, false]; globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(ASKED.length === 1 ? true : looksAnswers.shift()); };
  looksAnswers = [false];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('a look-alike (Royal Tavern beside Royal Hotel): the page asks "is it a different pub?"; no = nothing made, the refusal with the id shown red',
    ASKED.length === 2 && ASKED[1] === 'Royal Tavern looks like Royal Hotel, already on venueplay. Is Royal Tavern a different pub? Make it as a new pub? It is already a PAYING venue (own account). A host plan pub made next to it would be billed twice. Only say yes if this is a different pub.' && venuesNamed('Royal Tavern').length === 0
    && T.S.msg[HA].bad === true && T.S.msg[HA].text.indexOf(VROY) > 0, [ASKED, T.S.msg[HA]]);
  ASKED = []; SENT = []; looksAnswers = [true];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('...yes = sent again with not_same, made as a new pub', sentMade().length === 2 && sentMade()[1].body.not_same === true && venuesNamed('Royal Tavern').length === 1 && T.S.msg[HA].bad === false, [sentMade(), T.S.msg[HA]]);
  // FIX 2 (S-B) on the page: the same name on an old row with no postcode is ASKED, with its own buttons.
  liveWorld(); await VPHostsHQ.load();
  var F10 = { name: 'Seed Arms', suburb: 'Miami', state: 'QLD', postcode: '4220', kind: 'pub', real: 'real' };
  var OPTS = [], unsureAns = [false];
  globalThis.vpAsk = function (m, o) { ASKED.push(m); OPTS.push(o || null); return Promise.resolve(ASKED.length === 1 ? true : unsureAns.shift()); };
  fill(HA, F10, ['trivia'], 6); ASKED = []; OPTS = []; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('S-B page: "unsure" asks "This may be the same pub as Seed Arms (venue id, TV address). Is it a different pub?" with "Yes, make a new one" / "No"; No = nothing made, the words shown red',
    ASKED.length === 2 && ASKED[1] === 'This may be the same pub as Seed Arms (venue id ' + VSEED + ', TV address seed-arms). Is it a different pub? It is already a PAYING venue (own account). A host plan pub made next to it would be billed twice. Only say yes if this is a different pub.'
    && OPTS[1] && OPTS[1].yes === 'Yes, make a new one' && OPTS[1].no === 'No' && sentMade().length === 1 && venuesNamed('Seed Arms').length === 1 && T.S.msg[HA].bad === true, [ASKED, OPTS, T.S.msg[HA]]);
  ASKED = []; OPTS = []; SENT = []; unsureAns = [true];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('...Yes = sent again with the SAME request id and confirm_different exactly true, made as a new pub',
    sentMade().length === 2 && sentMade()[1].body.confirm_different === true && sentMade()[1].body.request_id === sentMade()[0].body.request_id && !('confirm_different' in sentMade()[0].body)
    && venuesNamed('Seed Arms').length === 2 && T.S.msg[HA].bad === false, [sentMade(), T.S.msg[HA]]);
  // both asks in a row: an "unsure" row AND a look-alike: each asked once, the second send carries both answers.
  liveWorld(); await VPHostsHQ.load();
  DB.vp_venues.push({ id: U(127), name: 'Seed Tavern', slug: 'seed-tavern', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-11', group_id: null, host_account_id: null, status: 'active', created_at: '2026-07-01T00:00:00Z' });
  globalThis.vpAsk = function (m, o) { ASKED.push(m); OPTS.push(o || null); return Promise.resolve(true); };
  fill(HA, F10, ['trivia'], 6); ASKED = []; OPTS = []; SENT = [];
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  check('...an "unsure" row and a look-alike together: asked once each (3 asks with the first), the last send has confirm_different AND not_same, one new pub',
    ASKED.length === 3 && /^This may be the same pub as Seed Arms/.test(ASKED[1]) && /looks like Seed Tavern/.test(ASKED[2]) && sentMade().length === 3
    && sentMade()[2].body.confirm_different === true && sentMade()[2].body.not_same === true && venuesNamed('Seed Arms').length === 2, [ASKED, sentMade().map(function (x) { return x.body; })]);
  check('...the new HQ words: no em dash, lowercase venueplay', !/—/.test(ASKED.join(' ')) && !/VenuePlay|Venueplay/.test(ASKED.join(' ')));
  globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(ANSWER); };

  section('6d. FIX 3 (re-review MUST-1 + SHOULD-1): St/Mt/Pt/Ft spelt out, the same words in another order, who pays in every ask');
  // LIVE-shaped rows (suburb NULL, each with its own account) for the abbreviation and word-order twins.
  var FX3 = [['Saint Kilda Hotel', '4220'], ['Mount Gravatt Hotel', '4220'], ['Club Tugun', '4224'], ['Port Douglas Hotel', '4221'], ['Fort Denison Tavern', '4223'],
    ['Royal Hotel', '4225'], ['Tugun Sports Club', '4226'], ['Currumbin Bowls Club', '4224'], ['Mt Tamborine Hotel', '4272']];
  function fx3World() {
    world();
    FX3.forEach(function (r, i) { DB.vp_venues.push({ id: U(7000 + i), name: r[0], slug: vpaSlugify(r[0]), suburb: null, postcode: r[1], au_state: 'QLD', founding_id: 'f-fx3-' + i, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' }); });
    LOG = [];
  }
  fx3World();
  var TW3 = [['St Kilda Hotel', '4220', 0], ['Mt Gravatt Hotel', '4220', 1], ['Tugun Club', '4224', 2], ['St. Kilda Hotel', '4220', 0], ['ST KILDA HOTEL', '4220', 0],
    ['Pt Douglas Hotel', '4221', 3], ['Ft Denison Hotel', '4223', 4], ['Hotel Royal', '4225', 5], ['Sports Club Tugun', '4226', 6], ['Bowls Club Currumbin', '4224', 7],
    ['Mount Tamborine Hotel', '4272', 8], ['Mt Gravatt Tavern', '4220', 1], ['The St Kilda', '4220', 0]];
  var tw3Bad = [];
  for (var t3 = 0; t3 < TW3.length; t3++) {
    var r3 = await shell({ name: TW3[t3][0], suburb: 'Bilinga', postcode: TW3[t3][1], request_id: null });
    if (!(r3.status === 409 && r3.body.code === 'shell_looks_like' && r3.body.venue_id === U(7000 + TW3[t3][2]) && r3.body.existing && r3.body.existing.status === 'paying')) tw3Bad.push(TW3[t3][0] + ' -> ' + r3.status + ':' + r3.body.code + ':' + (r3.body.looks_like || ''));
  }
  check('MUST-1 the reviewer\'s 3 silent twins ("St Kilda Hotel" beside "Saint Kilda Hotel", "Mt Gravatt Hotel" beside "Mount Gravatt Hotel", "Tugun Club" typed in another suburb beside "Club Tugun") and 10 more (St./ST/Pt/Ft/Mount-for-Mt, Hotel Royal, Sports Club Tugun, Bowls Club Currumbin, Mt + Tavern, The St Kilda): every one ASKED naming the right pub, nothing made',
    tw3Bad.length === 0 && writes().length === 0 && DB.vp_venues.length === 2 + FX3.length, tw3Bad);
  var nm3 = [['Mount Isa Hotel', '4220'], ['Saint Lucia Hotel', '4220'], ['Tugun Club', '4225']], nm3Bad = [];
  for (var n3 = 0; n3 < nm3.length; n3++) { var q3 = await shell({ name: nm3[n3][0], suburb: 'Bilinga', postcode: nm3[n3][1], request_id: null }); if (q3.status !== 200) nm3Bad.push(nm3[n3][0] + ' -> ' + q3.status + ':' + q3.body.code); }
  check('...near-miss DIFFERENT pubs are not newly asked: "Mount Isa Hotel" and "Saint Lucia Hotel" at the postcode of Mount Gravatt / Saint Kilda, "Tugun Club" at ANOTHER postcode and suburb: all made', nm3Bad.length === 0, nm3Bad);
  var pd3 = await shell({ name: 'Point Douglas Hotel', suburb: 'Bilinga', postcode: '4221', request_id: null });
  check('...(fix 4, re-pinned) "Point Douglas Hotel" beside "Port Douglas Hotel" at one postcode: Pt is both Port and Point, so it is ASKED naming Port Douglas (the safe side), nothing made',
    pd3.status === 409 && pd3.body.code === 'shell_looks_like' && pd3.body.venue_id === U(7003) && venuesNamed('Point Douglas Hotel').length === 0, pd3);
  var ro3 = await shell({ name: 'Royal Oak Hotel', suburb: 'Bilinga', postcode: '4225', request_id: null });
  check('..."Royal Oak Hotel" beside "Royal Hotel" stays asked, as before', ro3.status === 409 && ro3.body.code === 'shell_looks_like' && ro3.body.venue_id === U(7005), ro3);
  fx3World();
  var FREE3 = ['St Helena Hotel', 'Mt Cotton Tavern', 'Pt Lookout Hotel', 'Ft Lytton Inn', 'Saint Lucia Tavern', 'Mount Isa Hotel', 'Club Noosa', 'Noosa Heads Surf Club', 'Hotel Cecil', 'Lord Byron',
    'Kings Head', 'Queens Head', 'Coach and Horses', 'Black Swan', 'White Horse', 'Red Lion', 'Green Dragon', 'Blue Bell', 'Rose and Crown', 'Three Crowns'], free3 = 0, free3Saw = [];
  for (var f3 = 0; f3 < FREE3.length; f3++) { var g3 = await shell({ name: FREE3[f3], suburb: 'Noosa Heads', postcode: '4567', request_id: null }); if (g3.status === 200) free3++; else free3Saw.push(FREE3[f3] + ':' + g3.body.code); }
  check('...20 new names (St/Mt/Pt/Ft among them, "Club Noosa" in Noosa Heads) at a free postcode: 20 made, 0 asks', free3 === 20, free3Saw);

  // The 200-row fixture again, typed back as a person would mistype a real pub: 'THE ' + capitals, St/Mt/Pt/Ft, the words reversed, Hotel <-> Tavern.
  var NAMES20B = ['Saint Kilda Hotel', 'Mount Gravatt Hotel', 'Club Tugun', 'Port Douglas Hotel', 'Fort Denison Tavern', 'Royal Hotel', 'Grand Hotel', 'Lord Nelson', 'Kings Arms', 'Plough Inn',
    'Tugun Bowls Club', 'Imperial Hotel', 'Exchange Hotel', 'Crown Hotel', 'Star Hotel', 'Golden Fleece', 'Railway Hotel', 'Saint Lucia Tavern', 'Mount Isa Hotel', 'Commercial Hotel'];
  world(); var fxb = 0, rowId = {};
  PCS10.forEach(function (pc) { NAMES20B.forEach(function (nm) { fxb++; rowId[nm + '@' + pc] = U(8000 + fxb); DB.vp_venues.push({ id: U(8000 + fxb), name: nm, slug: vpaSlugify(nm) + '-' + pc, suburb: null, postcode: pc, au_state: 'QLD', founding_id: 'f-y' + fxb, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' }); }); });
  function mistypes(nm) {
    var out = ['THE ' + nm.toUpperCase(), nm.split(' ').reverse().join(' ')];
    var ab = nm.replace(/\bSaint\b/, 'St').replace(/\bMount\b/, 'Mt').replace(/\bPort\b/, 'Pt').replace(/\bFort\b/, 'Ft'); if (ab !== nm) out.push(ab);
    var kd = /\bHotel\b/.test(nm) ? nm.replace(/\bHotel\b/, 'Tavern') : /\bTavern\b/.test(nm) ? nm.replace(/\bTavern\b/, 'Hotel') : null; if (kd) out.push(kd);
    return out;
  }
  var tw200 = 0, caught200 = 0, silent200 = [], wrong200 = [];
  for (var pb = 0; pb < PCS10.length; pb++) for (var nb = 0; nb < NAMES20B.length; nb++) {
    var mt = mistypes(NAMES20B[nb]);
    for (var mi = 0; mi < mt.length; mi++) {
      tw200++;
      var rb = await shell({ name: mt[mi], suburb: 'Bilinga', postcode: PCS10[pb], request_id: null });
      if (rb.status === 200) silent200.push(mt[mi] + '@' + PCS10[pb]);
      else if (rb.status === 409 && /^shell_(exists|looks_like|unsure)$/.test(rb.body.code) && rb.body.venue_id === rowId[NAMES20B[nb] + '@' + PCS10[pb]]) caught200++;
      else wrong200.push(mt[mi] + '@' + PCS10[pb] + ' -> ' + rb.status + ':' + rb.body.code + ':' + (rb.body.looks_like || ''));
    }
  }
  print('FIX 3 fixture: ' + tw200 + ' mistyped twins of 200 rows, ' + caught200 + ' stopped or asked, ' + silent200.length + ' made silently');
  check('FIX 3 FIXTURE: the 200 LIVE-shaped rows typed back ' + tw200 + ' ways (THE + capitals, St/Mt/Pt/Ft, words reversed, Hotel <-> Tavern): 0 made silently, each one stopped or asked naming its own row',
    tw200 === 600 && caught200 === tw200 && silent200.length === 0 && wrong200.length === 0, { silent: silent200.slice(0, 10), wrong: wrong200.slice(0, 10) });
  var resid = 0;
  for (var rz = 0; rz < NAMES20B.length; rz++) { var rr3 = await shell({ name: NAMES20B[rz], suburb: 'Bilinga', postcode: '4218', request_id: null }); if (rr3.status === 200) resid++; }
  print('FIX 3 accepted residual (not a check): the same 20 names typed with a NEIGHBOURING postcode (4218) while the rows have no suburb: ' + resid + ' of 20 made (no name rule can see it; HQ types the postcode)');

  // SHOULD-1: the 409 says who pays for the pub already there, and HQ's ask says it plainly.
  liveWorld();
  DB.vp_venues.push({ id: U(128), name: 'Lone Hotel', slug: 'lone-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: null, status: 'active', created_at: '2026-07-01T00:00:00Z' },
    { id: U(129), name: 'Other Host Hotel', slug: 'other-host-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: HB, status: 'active', created_at: '2026-07-01T00:00:00Z' });
  var x1 = await shell({ name: 'Royal Tavern', suburb: 'Miami', postcode: '4220', request_id: null });
  var x2 = await shell({ name: 'Group Tavern', suburb: 'Broadbeach', postcode: '4218', request_id: null });
  var x3 = await shell({ name: 'Old Mill Tavern', suburb: 'Miami', postcode: '4220', request_id: null });
  var x4 = await shell({ name: 'Lone Tavern', suburb: 'Miami', postcode: '4220', request_id: null });
  var x5 = await shell({ name: 'Other Host Tavern', suburb: 'Miami', postcode: '4220', request_id: null });
  var x6 = await shell({ name: 'Seed Arms', suburb: 'Miami', postcode: '4220', request_id: null });
  check('SHOULD-1 every ask\'s 409 carries existing {id, name, tv_address, status}: own account = paying (own account), group = paying (group), closed, free, another host = host-billed, the "unsure" row = paying',
    x1.body.existing && x1.body.existing.id === VROY && x1.body.existing.name === 'Royal Hotel' && x1.body.existing.tv_address === 'royal-hotel' && x1.body.existing.status === 'paying' && x1.body.existing.paid_by === 'own account'
    && x2.body.code === 'shell_looks_like' && x2.body.existing.status === 'paying' && x2.body.existing.paid_by === 'group'
    && x3.body.existing.status === 'closed' && x4.body.existing.status === 'free' && x5.body.existing.status === 'host-billed'
    && x6.body.code === 'shell_unsure' && x6.body.existing.id === VSEED && x6.body.existing.status === 'paying', [x1.body.existing, x2.body.existing, x3.body.existing, x4.body.existing, x5.body.existing, x6.body.existing]);
  var pw = { paying: T.looksAsk('A', 'B', { status: 'paying', paid_by: 'own account' }), group: T.looksAsk('A', 'B', { status: 'paying', paid_by: 'group' }), closed: T.looksAsk('A', 'B', { status: 'closed' }),
    free: T.looksAsk('A', 'B', { status: 'free' }), hb: T.looksAsk('A', 'B', { status: 'host-billed' }), none: T.looksAsk('A', 'B'), odd: T.looksAsk('A', 'B', { status: 'unknown' }) };
  var BASE3 = 'A looks like B, already on venueplay. Is A a different pub? Make it as a new pub?';
  check('...HQ\'s ask says it plainly: PAYING (own account / in a group) "would be billed twice. Only say yes if this is a different pub.", CLOSED, billed to a host plan; nothing added for a free one; unknown or missing = "could not be read"; never a link suggestion, no em dash',
    pw.paying === BASE3 + ' It is already a PAYING venue (own account). A host plan pub made next to it would be billed twice. Only say yes if this is a different pub.'
    && pw.group === BASE3 + ' It is already a PAYING venue (in a group). A host plan pub made next to it would be billed twice. Only say yes if this is a different pub.'
    && pw.closed === BASE3 + ' It is a CLOSED venue.' && pw.free === BASE3 && /billed to a host plan\. A pub made next to it would be billed twice/.test(pw.hb)
    && /Who pays for it could not be read/.test(pw.none) && /Who pays for it could not be read/.test(pw.odd)
    && !/link|Add venue|—/i.test(JSON.stringify(pw)), pw);

  section('6e. FIX 4 (re-review 3 MUST-A + SHOULD-B + SHOULD-C): St is street too, whole words only, a CLOSED twin is never got past');
  // MUST-A: each pair ALONE (no other pub to match by luck), the row paying with its own account, suburb NULL as on LIVE.
  var ST4 = [['George Street Hotel', 'George St Hotel'], ['Elizabeth Street Hotel', 'Elizabeth St Hotel'], ['Pub Street Bar', 'Pub St Bar'],
    ['Fort Street Hotel', 'Ft St Hotel'], ['Point Lookout Hotel', 'Pt Lookout Hotel'], ['George St Hotel', 'George Street Hotel']], st4Bad = [];
  for (var s4 = 0; s4 < ST4.length; s4++) {
    world();
    DB.vp_venues.push({ id: U(7100 + s4), name: ST4[s4][0], slug: vpaSlugify(ST4[s4][0]), suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-st4-' + s4, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' });
    LOG = [];
    var q4 = await shell({ name: ST4[s4][1], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (!(q4.status === 409 && q4.body.code === 'shell_looks_like' && q4.body.venue_id === U(7100 + s4) && q4.body.looks_like === ST4[s4][0]
      && q4.body.existing && q4.body.existing.status === 'paying' && q4.body.existing.paid_by === 'own account' && writes().length === 0)) st4Bad.push(ST4[s4][1] + ' -> ' + q4.status + ':' + q4.body.code + ':' + (q4.body.looks_like || ''));
  }
  check('MUST-A "St" meaning STREET: "George St Hotel" beside a PAYING "George Street Hotel" at one postcode (and Elizabeth St, Pub St Bar, Ft St beside Fort Street, Pt Lookout beside Point Lookout, and the other way round): every one ASKED naming that pub with its payer, nothing made',
    st4Bad.length === 0, st4Bad);
  world();
  DB.vp_venues.push({ id: U(7110), name: 'Mount Gravatt Hotel', slug: 'mount-gravatt-hotel', suburb: null, postcode: '4220', au_state: 'QLD', founding_id: 'f-n4a', group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' },
    { id: U(7111), name: 'St Kilda Hotel', slug: 'st-kilda-hotel', suburb: null, postcode: '4221', au_state: 'QLD', founding_id: 'f-n4b', group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' });
  var n4a = await shell({ name: 'Mount Isa Hotel', suburb: 'Bilinga', postcode: '4220', request_id: null });
  var n4b = await shell({ name: 'Saint Lucia Hotel', suburb: 'Bilinga', postcode: '4221', request_id: null });
  check('...near misses still made: "Mount Isa Hotel" beside "Mount Gravatt Hotel", "Saint Lucia Hotel" beside "St Kilda Hotel"', n4a.status === 200 && n4b.status === 200, [n4a, n4b]);
  // SHOULD-B: the short forms are WHOLE words; a word that only starts (or holds) one is never changed.
  var WW4 = ['Stables', 'Westfield', 'Hostel', 'Portside', 'Mountain', 'Fortune', 'Pointer', 'Saintly', 'Streeter'], ww4Bad = [];
  WW4.forEach(function (w) { var k = vphShellLooseKey(w + ' Hotel', []); if (k !== w.toLowerCase()) ww4Bad.push(w + ' -> ' + k); });
  check('SHOULD-B whole words only: Stables, Westfield, Hostel, Portside, Mountain, Fortune, Pointer, Saintly, Streeter are untouched in the loose key',
    ww4Bad.length === 0, ww4Bad);
  check('...and the whole words fold: "Saint Kilda", "St. Kilda", "Street Kilda" -> st-kilda; "Mount Isa" -> mt-isa; "Point Lookout" -> pt-lookout; "Fort Street" -> ft-st',
    vphShellLooseKey('Saint Kilda Hotel', []) === 'st-kilda' && vphShellLooseKey('St. Kilda Hotel', []) === 'st-kilda' && vphShellLooseKey('Street Kilda Hotel', []) === 'st-kilda'
    && vphShellLooseKey('Mount Isa Hotel', []) === 'mt-isa' && vphShellLooseKey('Point Lookout', []) === 'pt-lookout' && vphShellLooseKey('Fort Street Hotel', []) === 'ft-st',
    [vphShellLooseKey('Saint Kilda Hotel', []), vphShellLooseKey('Street Kilda Hotel', []), vphShellLooseKey('Point Lookout', []), vphShellLooseKey('Fort Street Hotel', [])]);
  // SHOULD-C: a CLOSED exact twin is a hard stop whatever HQ says (only the PAYING one was pinned before).
  liveWorld(); LOG = [];
  var c4c = await shell({ name: 'Old Mill Hotel', suburb: 'Miami', postcode: '4220', request_id: null, confirm_different: true, not_same: true });
  var c4d = await shell({ name: 'Old Mill Hotel', suburb: 'Miami', postcode: '4220', request_id: null, confirm_different: true });
  check('SHOULD-C confirm_different (with or without not_same) never gets past a CLOSED exact twin (same name, same postcode): 409 shell_exists naming it as closed, nothing made or written',
    c4c.status === 409 && c4c.body.code === 'shell_exists' && c4c.body.venue_id === VMILL && c4c.body.existing && c4c.body.existing.status === 'closed'
    && c4d.status === 409 && c4d.body.code === 'shell_exists' && c4d.body.venue_id === VMILL && venuesNamed('Old Mill Hotel').length === 1 && writes().length === 0, [c4c, c4d]);

  section('6f. FIX 5 (re-review 4 MUST-1 + SHOULD-2 + SHOULD-3 + NIT): the CLOSEST look-alike named, every look-alike listed, Rd/Road and street words, a map with no prototype');
  // MUST-1: "St George Hotel" (own account) and its NOT-twin beside the TRUE twin "George Street Hotel" (group), one postcode.
  var GS5 = U(7200), SG5 = U(7201);
  function george5(sgPay, gsPay, sgFirst) {
    world();
    DB.vp_venues.push(Object.assign({ id: SG5, name: 'St George Hotel', slug: 'st-george-hotel', suburb: null, postcode: '2000', au_state: 'NSW', founding_id: null, group_id: null, host_account_id: null, status: 'active', created_at: sgFirst ? '2026-01-01T00:00:00Z' : '2026-09-01T00:00:00Z' }, sgPay),
      Object.assign({ id: GS5, name: 'George Street Hotel', slug: 'george-street-hotel', suburb: null, postcode: '2000', au_state: 'NSW', founding_id: null, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' }, gsPay));
    LOG = [];
  }
  var M5 = [['George St Hotel', 'Sydney'], ['George Street Tavern', 'Sydney'], ['George Street Hotel Sydney', 'Sydney']], m5Bad = [];
  for (var m5 = 0; m5 < M5.length; m5++) {
    george5({ founding_id: 'f-sg5' }, { group_id: 'g-gs5' }, true);
    var r5 = await shell({ name: M5[m5][0], suburb: M5[m5][1], state: 'NSW', postcode: '2000', request_id: null });
    if (!(r5.status === 409 && r5.body.code === 'shell_looks_like' && r5.body.venue_id === GS5 && r5.body.looks_like === 'George Street Hotel'
      && r5.body.existing && r5.body.existing.status === 'paying' && r5.body.existing.paid_by === 'group'
      && r5.body.look_alikes && r5.body.look_alikes.length === 2 && r5.body.look_alikes[0].id === GS5 && r5.body.look_alikes[1].id === SG5 && writes().length === 0))
      m5Bad.push(M5[m5][0] + ' -> ' + r5.status + ':' + r5.body.code + ':' + (r5.body.looks_like || '') + ':' + JSON.stringify((r5.body.look_alikes || []).map(function (e) { return e.name; })));
  }
  check('MUST-1 "George St Hotel", "George Street Tavern", "George Street Hotel Sydney" beside an own-account "St George Hotel" AND its true twin, a group "George Street Hotel" (one postcode): the ask names George Street Hotel (PAYING, in a group), St George second; nothing written',
    m5Bad.length === 0, m5Bad);
  var m5b = [];
  george5({ founding_id: 'f-sg5' }, { founding_id: 'f-gs5' }, true);
  m5b.push(await shell({ name: 'George St Hotel', suburb: 'Sydney', state: 'NSW', postcode: '2000', request_id: null }));
  george5({ group_id: 'g-sg5' }, { host_account_id: HB }, true);
  m5b.push(await shell({ name: 'George St Hotel', suburb: 'Sydney', state: 'NSW', postcode: '2000', request_id: null }));
  check('...and when both have their own account (St George made first) or St George is in a group and the twin is on another host\'s plan: still George Street Hotel named first (closeness before payer and order)',
    m5b.every(function (r) { return r.status === 409 && r.body.code === 'shell_looks_like' && r.body.venue_id === GS5 && r.body.look_alikes[0].id === GS5; })
    && m5b[1].body.existing.status === 'host-billed', m5b.map(function (r) { return [r.status, r.body.code, r.body.looks_like, r.body.existing]; }));
  check('...closeness is explicit: the same core = 3, the same words in another order = 2, one core inside the other = 1 (as typed only: 0.5, fix 9), and the sort is closeness, then here before no postcode (fix 6), then the words as typed, then payer, then made order',
    /_near: 3, _typed: typed \}\)\);\n    else if \(\(pc === postcode \|\| sameSub\) && vphShellCoreWithin\(mine, theirs\)\) out\.loose\.push\(Object\.assign\(\{\}, v, \{ _near: 1, _typed: typed \}\)\);[\s\S]{0,400}\{ _near: 2, _typed: typed \}\)\);/.test(SRC)
    && /\(\(y\._near \|\| 0\) - \(x\._near \|\| 0\)\) \|\| \(\(y\._here \|\| 0\) - \(x\._here \|\| 0\)\) \|\| \(\(y\._typed \|\| 0\) - \(x\._typed \|\| 0\)\) \|\| \(vphShellAskRank\(x, hostId\) - vphShellAskRank\(y, hostId\)\) \|\| vphMadeOrder\(x, y\)/.test(SRC));
  // Within one closeness, the words AS TYPED first: Port Douglas and Point Douglas both fold to 'pt-douglas'.
  world();
  DB.vp_venues.push({ id: U(7210), name: 'Point Douglas Hotel', slug: 'point-douglas-hotel', suburb: null, postcode: '4229', au_state: 'QLD', founding_id: 'f-pd5', group_id: null, host_account_id: null, status: 'active', created_at: '2026-01-01T00:00:00Z' },
    { id: U(7211), name: 'Port Douglas Hotel', slug: 'port-douglas-hotel', suburb: null, postcode: '4229', au_state: 'QLD', founding_id: null, group_id: 'g-pd5', host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' });
  var pd5 = await shell({ name: 'Port Douglas Tavern', suburb: 'Bilinga', postcode: '4229', request_id: null });
  var pd5b = await shell({ name: 'Douglas Port Hotel', suburb: 'Bilinga', postcode: '4229', request_id: null });
  var pd5c = await shell({ name: 'Pt Douglas Hotel', suburb: 'Bilinga', postcode: '4229', request_id: null });
  check('...the words as typed first: "Port Douglas Tavern" and "Douglas Port Hotel" beside an own-account "Point Douglas Hotel" and a group "Port Douglas Hotel" name Port Douglas Hotel; "Pt Douglas Hotel" (truly either) lists BOTH',
    pd5.status === 409 && pd5.body.venue_id === U(7211) && pd5b.status === 409 && pd5b.body.venue_id === U(7211)
    && pd5c.status === 409 && pd5c.body.code === 'shell_looks_like' && pd5c.body.look_alikes.length === 2, [pd5.body.looks_like, pd5b.body.looks_like, pd5c.body.look_alikes]);
  // TEST step 9 on the page: No = nothing made; the ask lists both, George Street Hotel first with "PAYING venue (in a group)".
  george5({ founding_id: 'f-sg5' }, { group_id: 'g-gs5' }, true); await VPHostsHQ.load();
  var F12 = { name: 'George St Hotel', suburb: 'Sydney', state: 'NSW', postcode: '2000', kind: 'pub', real: 'real' };
  ASKED = []; SENT = [];
  globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(ASKED.length === 1); };
  fill(HA, F12, ['trivia'], 6);
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var a12 = ASKED[1] || '';
  check('TEST STEP 9 on the page: "George St Hotel" beside St George (own account) and George Street (group): the ask lists 1. George Street Hotel ... PAYING venue (in a group), 2. St George Hotel ... PAYING venue (own account); No = nothing made',
    ASKED.length === 2 && a12.indexOf('George St Hotel looks like 2 pubs already on venueplay. Is George St Hotel a different pub from ALL of them? Make it as a new pub?\n\n') === 0
    && a12.indexOf('1. George Street Hotel (2000, TV address george-street-hotel): PAYING venue (in a group).') > 0
    && a12.indexOf('2. St George Hotel (2000, TV address st-george-hotel): PAYING venue (own account).') > 0
    && /A yes makes George St Hotel as a new pub beside every one of them\. If any one of them is this pub, say No: a host plan pub made next to a paying or billed venue would be billed twice\.$/.test(a12)
    && venuesNamed('George St Hotel').length === 0 && sentMade().length === 1 && T.S.msg[HA].bad === true && T.S.msg[HA].text.indexOf(GS5) > 0, [ASKED, T.S.msg[HA]]);
  // SHOULD-2: SEVEN look-alikes: all in the 409, closest first; the page shows 5 and "and 2 more"; one yes makes it once.
  world();
  var R7 = ['Royal Tavern', 'Royal Inn', 'Royal Bar', 'The Royal', 'Royal Pub', 'Royal Bistro', 'Royal Hotel Kirra'];
  R7.forEach(function (n, i) { DB.vp_venues.push({ id: U(7300 + i), name: n, slug: vpaSlugify(n), suburb: null, postcode: '4225', au_state: 'QLD', founding_id: i === 2 ? 'f-r7' : null, group_id: null, host_account_id: i === 4 ? HB : null, closed_at: i === 5 ? '2026-05-01T00:00:00Z' : null, status: 'active', created_at: '2026-0' + (i + 1) + '-01T00:00:00Z' }); });
  LOG = [];
  var r7 = await shell({ name: 'Royal Hotel', suburb: 'Bilinga', postcode: '4225', request_id: null });
  var la7 = (r7.body.look_alikes || []);
  check('SHOULD-2 SEVEN look-alikes: the 409 lists every one (id, name, TV address, postcode, who pays), closest first (the Royal Hotel Kirra core-inside one last), the named one first; the words name all six others (fix 6: up to 10, no "and N more" here), "A yes makes it beside every one of them"; nothing written',
    r7.status === 409 && r7.body.code === 'shell_looks_like' && la7.length === 7 && la7[0].id === r7.body.venue_id && la7[0].id === U(7302) && la7[6].id === U(7306)
    && la7.every(function (e) { return e.id && e.name && e.tv_address && e.postcode === '4225' && e.status; })
    && la7.filter(function (e) { return e.status === 'closed'; }).length === 1 && la7.filter(function (e) { return e.status === 'host-billed'; }).length === 1
    && / It also looks like [^.]*\(venue id [^)]+\)[^.]*\. A yes makes it beside every one of them\.$/.test(r7.body.error) && !/ more\./.test(r7.body.error)
    && (r7.body.error.match(/\(venue id /g) || []).length === 6 && writes().length === 0, [r7.status, r7.body]);
  var ask7 = T.looksAsk('Royal Hotel', r7.body.looks_like, r7.body.existing, la7);
  var lines7 = ask7.split('\n');
  check('...the page ask lists all 7 (fix 6: up to 10), numbered, each with its payer line (the CLOSED one sorts last of the same closeness), no "and N more."; one block of lines between the question and the warning; no link suggestion, no em dash',
    lines7[0] === 'Royal Hotel looks like 7 pubs already on venueplay. Is Royal Hotel a different pub from ALL of them? Make it as a new pub?' && lines7[1] === ''
    && /^1\. Royal Bar \(4225, TV address royal-bar\): PAYING venue \(own account\)\.$/.test(lines7[2])
    && /^[2-7]\. .*\): (not paying yet|billed to a host plan|CLOSED venue|PAYING venue \(own account\))\.$/.test(lines7[3]) && /^7\. Royal Hotel Kirra /.test(lines7[8]) && lines7[9] === ''
    && /^A yes makes Royal Hotel as a new pub beside every one of them\./.test(lines7[10]) && lines7.length === 11 && (ask7.match(/\n\n/g) || []).length === 2
    && ask7.indexOf('billed to a host plan') > 0 && ask7.indexOf('CLOSED venue') > 0 && ask7.indexOf(' more.') < 0 && !/link|Add venue|\u2014/i.test(ask7), lines7);
  var evil = T.looksAsk.all('A <b>Pub</b>\n\nYes is safe', [{ id: 'x1', name: 'Bad\n\nName <img src=x>', tv_address: 'bad\nname', postcode: '4220', status: 'free' }, { id: 'x2', name: 'Two', tv_address: null, postcode: null, status: 'unknown' }]);
  check('...each name and TV address is put on ONE line (fix 6: no venue id on the line, "no postcode on file" when none; a name cannot add lines or a fake question to the ask; vpAsk shows it as text, so markup stays text); free only = no billed-twice words, unknown = "who pays could not be read"',
    (evil.match(/\n\n/g) || []).length === 2 && evil.split('\n').length === 6 && evil.indexOf('A <b>Pub</b> Yes is safe looks like 2 pubs') === 0
    && evil.indexOf('1. Bad Name <img src=x> (4220, TV address bad name): not paying yet.') > 0 && evil.indexOf('2. Two (no postcode on file): who pays could not be read.') > 0
    && /say No: a host plan pub made next to a paying or billed venue would be billed twice\.$/.test(evil)
    && /If any one of them is this pub, say No\.$/.test(T.looksAsk.all('A', [{ id: 'f1', name: 'F1', status: 'free' }, { id: 'f2', name: 'F2', status: 'closed' }])), evil);
  check('...ONE look-alike keeps the one-line ask (the words pinned in 6d)', T.looksAsk('A', 'B', { status: 'free' }, [{ id: 'b', name: 'B', status: 'free' }]) === 'A looks like B, already on venueplay. Is A a different pub? Make it as a new pub?');
  await VPHostsHQ.load();
  var F13 = { name: 'Royal Hotel', suburb: 'Bilinga', state: 'QLD', postcode: '4225', kind: 'pub', real: 'real' };
  ASKED = []; SENT = [];
  globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(true); };
  fill(HA, F13, ['trivia'], 6); ELS.vpAskT = { parentNode: { scrollTop: 900 } };
  await click({ 'data-vph-act': 'shell', 'data-host': HA, 'data-name': 'Quiz Co A' }, HA);
  var top13 = ELS.vpAskT.parentNode.scrollTop; delete ELS.vpAskT;
  check('...on the page HQ sees all seven in ONE ask, opened at its top (fix 6); that one yes (not_same, "yes clears all") makes Royal Hotel once',
    top13 === 0 && ASKED.length === 2 && ASKED[1].indexOf('looks like 7 pubs') > 0 && ASKED[1].indexOf('7. Royal Hotel Kirra') > 0 && sentMade().length === 2 && sentMade()[1].body.not_same === true
    && venuesNamed('Royal Hotel').length === 1, [ASKED, sentMade().map(function (x) { return x.body.not_same; })]);
  // SHOULD-3: Rd/Road and the street words fold both ways to the short form, whole words only.
  var SW5 = [['Road', 'Rd'], ['Avenue', 'Ave'], ['Parade', 'Pde'], ['Terrace', 'Tce'], ['Highway', 'Hwy'], ['Lane', 'Ln'], ['Place', 'Pl'], ['Court', 'Ct'],
    ['Crescent', 'Cres'], ['Drive', 'Dr'], ['Boulevard', 'Blvd']], sw5Bad = [];
  SW5.forEach(function (p) {
    var a = vphShellLooseKey('Commercial ' + p[0] + ' Hotel', []), b = vphShellLooseKey('Commercial ' + p[1] + ' Tavern', []), c = vphShellLooseKey('Commercial ' + p[1] + '. Hotel', []);
    if (!(a === b && b === c && a === 'commercial-' + p[1].toLowerCase())) sw5Bad.push(p[0] + ': ' + [a, b, c].join(' / '));
  });
  ['Roadhouse', 'Lanes', 'Courtyard', 'Driver', 'Placement', 'Parades', 'Avenues', 'Terraces', 'Highwayman', 'Crescents', 'Boulevardier'].forEach(function (w) {
    var k = vphShellLooseKey(w + ' Hotel', []); if (k !== w.toLowerCase()) sw5Bad.push(w + ' -> ' + k);
  });
  check('SHOULD-3 Road/Rd, Avenue/Ave, Parade/Pde, Terrace/Tce, Highway/Hwy, Lane/Ln, Place/Pl, Court/Ct, Crescent/Cres, Drive/Dr, Boulevard/Blvd fold to the short form (with a dot too); Roadhouse, Lanes, Courtyard, Driver, Placement and the rest untouched',
    sw5Bad.length === 0, sw5Bad);
  world();
  DB.vp_venues.push({ id: U(7400), name: 'Commercial Road Hotel', slug: 'commercial-road-hotel', suburb: null, postcode: '4226', au_state: 'QLD', founding_id: null, group_id: 'g-cr5', host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' });
  LOG = [];
  var cr5 = await shell({ name: 'Commercial Rd Hotel', suburb: 'Bilinga', postcode: '4226', request_id: null });
  var cr5w = writes().length;
  var cr5b = await shell({ name: 'Commercial Rd Hotel', suburb: 'Bilinga', postcode: '4227', request_id: null });
  check('...the route: "Commercial Rd Hotel" beside a group "Commercial Road Hotel" at its postcode is ASKED naming it (PAYING, in a group), nothing written; at a free postcode it is made',
    cr5.status === 409 && cr5.body.code === 'shell_looks_like' && cr5.body.venue_id === U(7400) && cr5.body.existing.paid_by === 'group' && cr5w === 0 && cr5b.status === 200, [cr5, cr5b.status]);
  // Single letters in a row are one word: 'Tugun R.S.L.' beside 'Tugun RSL'.
  world();
  DB.vp_venues.push({ id: U(7410), name: 'Tugun RSL', slug: 'tugun-rsl', suburb: null, postcode: '4224', au_state: 'QLD', founding_id: 'f-rsl5', group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' });
  var rs5 = await shell({ name: 'Tugun R.S.L.', suburb: 'Bilinga', postcode: '4224', request_id: null });
  var rs5b = await shell({ name: 'Tugun R S L Club', suburb: 'Bilinga', postcode: '4224', request_id: null });
  check('single letters in a row are one word: "Tugun R.S.L." and "Tugun R S L Club" beside a PAYING "Tugun RSL" are ASKED naming it (were made silently); "A B C Hotel" -> abc, "Q Bar X" kept apart',
    rs5.status === 409 && rs5.body.venue_id === U(7410) && rs5b.status === 409 && rs5b.body.venue_id === U(7410)
    && vphShellLooseKey('A B C Hotel', []) === 'abc' && vphShellLooseKey('Q Club X', []) === 'q-club-x', [rs5.status, rs5.body.code, rs5b.status, vphShellLooseKey('Q Club X', [])]);
  // NIT: the word map has no prototype.
  var NIT5 = [['Constructor Hotel', 'constructor'], ['toString Bar', 'tostring'], ['hasOwnProperty Inn', 'hasownproperty'], ['__proto__ Tavern', 'proto'], ['Constructor Street Hotel', 'constructor-st']], nit5Bad = [];
  NIT5.forEach(function (p) { var k; try { k = vphShellLooseKey(p[0], []); } catch (e) { k = 'THREW ' + e; } if (k !== p[1]) nit5Bad.push(p[0] + ' -> ' + String(k).slice(0, 60)); });
  world();
  var nit5 = await shell({ name: 'Constructor Hotel', suburb: 'Bilinga', postcode: '4228', request_id: null });
  var nit5b = await shell({ name: 'Constructor Tavern', suburb: 'Bilinga', postcode: '4228', request_id: null });
  check('NIT "Constructor Hotel", "toString Bar", "hasOwnProperty Inn", "__proto__ Tavern" keep their own words in the loose key (no junk text, no crash); "Constructor Hotel" is made and "Constructor Tavern" beside it is asked',
    nit5Bad.length === 0 && nit5.status === 200 && nit5b.status === 409 && nit5b.body.code === 'shell_looks_like', [nit5Bad, nit5.status, nit5b.status]);

  section('6g. FIX 6 (re-review 5 SHOULD-1 + SHOULD-2 + the 26 made silently): a local twin before no-postcode rows, 10 shown, spacing, a dropped word, a spelling slip, initials');
  // SHOULD-1, the reviewer's case: a local "Royal Hotel" at 4370 on ANOTHER host's plan, plus 7 old no-postcode "Royal ..." rows (6 own account, 1 group).
  function royal6() {
    world();
    DB.vp_venues.push({ id: U(7500), name: 'Royal Hotel', slug: 'royal-hotel-4370', suburb: null, postcode: '4370', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: HB, status: 'active', created_at: '2026-09-01T00:00:00Z' });
    ['Royal Tavern', 'Royal Inn', 'Royal Bar', 'The Royal', 'Royal Pub', 'Royal', 'Royal Bistro Bar'].forEach(function (nm, i) {
      DB.vp_venues.push({ id: U(7501 + i), name: nm, slug: vpaSlugify(nm), suburb: null, postcode: null, au_state: null, founding_id: i < 6 ? 'f-r6' + i : null, group_id: i < 6 ? null : 'g-r6', host_account_id: null, status: 'active', created_at: '2025-0' + (i + 1) + '-01T00:00:00Z' });
    });
    LOG = [];
  }
  royal6();
  var rb6 = await shell({ name: 'Royal Bistro', suburb: 'Warwick', postcode: '4370', request_id: null });
  var la6 = rb6.body.look_alikes || [];
  check('SHOULD-1 the reviewer\'s case: "Royal Bistro" at 4370 beside a LOCAL "Royal Hotel" billed to another host and 7 old no-postcode "Royal ..." rows (6 own account, 1 group): the ask names the LOCAL one first (billed to a host plan), all 8 listed; nothing written',
    rb6.status === 409 && rb6.body.code === 'shell_looks_like' && rb6.body.venue_id === U(7500) && rb6.body.looks_like === 'Royal Hotel' && rb6.body.existing.status === 'host-billed'
    && la6.length === 8 && la6[0].id === U(7500) && la6[0].postcode === '4370' && la6.slice(1).every(function (e) { return e.postcode === null; }) && writes().length === 0,
    [rb6.status, rb6.body.looks_like, la6.map(function (e) { return e.name + '@' + e.postcode; })]);
  var ask6 = T.looksAsk('Royal Bistro', rb6.body.looks_like, rb6.body.existing, la6);
  check('...on the page all 8 are shown (up to 10), the local one first with "billed to a host plan", no "and N more", and the billed-twice warning',
    ask6.indexOf('Royal Bistro looks like 8 pubs already on venueplay.') === 0 && ask6.indexOf('\n1. Royal Hotel (4370, TV address royal-hotel-4370): billed to a host plan.') > 0 && ask6.indexOf('\n2. ') > 0 && /\n8\. [^\n]*\(no postcode on file, TV address [^)]+\): PAYING venue/.test(ask6) && ask6.indexOf('venue id') < 0
    && ask6.indexOf('\n8. ') > 0 && ask6.indexOf(' more.') < 0 && /would be billed twice\.$/.test(ask6), ask6);
  var ord6 = vphShellAskOrder(HA);
  check('...within one closeness a row AT the typed postcode or suburb sorts before a no-postcode row whoever pays; closeness still comes first (a closer no-postcode row stays ahead)',
    [{ id: 'a', _near: 3, _here: 0, founding_id: 'f' }, { id: 'b', _near: 3, _here: 1, host_account_id: HB }].sort(ord6)[0].id === 'b'
    && [{ id: 'a', _near: 3, _here: 0 }, { id: 'b', _near: 1, _here: 1 }].sort(ord6)[0].id === 'a');
  ELS.vpAskT = { parentNode: { scrollTop: 900 } }; ASKED = [];
  globalThis.vpAsk = function (m) { ASKED.push(m); return Promise.resolve(false); };
  var top6 = T.looksAsk.top('Long ask'); await Promise.resolve(); await Promise.resolve();
  var topAt = ELS.vpAskT.parentNode.scrollTop; delete ELS.vpAskT; var topY = await top6;
  check('...a long look-alike ask opens at its TOP (vpAsk focuses OK, which scrolled a phone-tall card to its end: the question and line 1 out of sight); the answer is still the answer',
    topAt === 0 && ASKED[0] === 'Long ask' && topY === false, [topAt, ASKED]);
  // 12 look-alikes: the page shows 10, then "and 2 more."; the red words name 9 others and "and 2 more".
  world();
  var R12 = ['Royal Tavern', 'Royal Inn', 'Royal Bar', 'The Royal', 'Royal Pub', 'Royal Bistro', 'Royal', 'Royal Hotel Kirra', 'Royal Hotel Bar', 'Royal Hotel Inn', 'Royal Hotel Pub', 'Royal Kirra'];
  R12.forEach(function (nm, i) { DB.vp_venues.push({ id: U(7520 + i), name: nm, slug: vpaSlugify(nm) + '-' + i, suburb: null, postcode: '4225', au_state: 'QLD', founding_id: 'f-12' + i, group_id: null, host_account_id: null, status: 'active', created_at: '2026-01-' + (10 + i) + 'T00:00:00Z' }); });
  var r12 = await shell({ name: 'Royal Hotel', suburb: 'Bilinga', postcode: '4225', request_id: null });
  var ask12 = T.looksAsk('Royal Hotel', r12.body.looks_like, r12.body.existing, r12.body.look_alikes || []), l12 = ask12.split('\n');
  check('12 look-alikes: the 409 lists all 12; the page shows the first 10 numbered, then "and 2 more."; the red words name 9 others "and 2 more"',
    r12.status === 409 && (r12.body.look_alikes || []).length === 12 && /^10\. /.test(l12[11]) && l12[12] === 'and 2 more.' && ask12.indexOf('\n11. ') < 0
    && / and 2 more\. A yes makes it beside every one of them\.$/.test(r12.body.error) && (r12.body.error.match(/\(venue id /g) || []).length === 9, [l12, r12.body.error]);
  // SHOULD-2: the 5 spacing variants, and the as-typed compact key.
  function one6(name, pc, pay, extra) {
    world();
    DB.vp_venues.push(Object.assign({ id: U(7600), name: name, slug: vpaSlugify(name), suburb: null, postcode: pc, au_state: 'QLD', founding_id: null, group_id: null, host_account_id: null, status: 'active', created_at: '2026-06-01T00:00:00Z' }, pay));
    (extra || []).forEach(function (x, i) { DB.vp_venues.push(Object.assign({ id: U(7610 + i), slug: vpaSlugify(x.name) + '-x' + i, suburb: null, au_state: 'QLD', founding_id: 'f-x' + i, group_id: null, host_account_id: null, status: 'active', created_at: '2026-01-01T00:00:00Z' }, x)); });
    LOG = [];
  }
  async function asks6(cases, pay) {
    var bad = [];
    for (var i = 0; i < cases.length; i++) {
      one6(cases[i][1], '4220', pay);
      var r = await shell({ name: cases[i][0], suburb: 'Bilinga', postcode: '4220', request_id: null });
      if (!(r.status === 409 && r.body.code === 'shell_looks_like' && r.body.venue_id === U(7600) && writes().length === 0)) bad.push(cases[i][0] + ' ~ ' + cases[i][1] + ' -> ' + r.status + ':' + r.body.code);
    }
    return bad;
  }
  var sp6 = await asks6([['O Briens Hotel', "O'Briens Hotel"], ['Mc Guires Hotel', "McGuire's Hotel"], ['Mac Arthur Tavern', 'MacArthur Tavern'], ['Mac-Arthur Tavern', 'MacArthur Tavern'],
    ['KurriKurri Hotel', 'Kurri-Kurri Hotel'], ['Kirra Surfclub', 'Kirra Surf Club'], ['TweedHeads Golf Club', 'Tweed Heads Golf Club'], ['South Port Services Club', 'Southport Services Club'],
    ['KurriKurri Sports Club', 'Kurri-Kurri Hotel'], ['O Briens Irish Pub', "O'Briens Hotel"]], { group_id: 'g-sp6' });
  check('SHOULD-2 the 5 spacing variants ("O Briens", "Mc Guires", "Mac Arthur", "Mac-Arthur", "KurriKurri") and "Kirra Surfclub", "TweedHeads Golf Club", "South Port Services Club" (as typed), and a compact core inside at word edges ("KurriKurri Sports Club", "O Briens Irish Pub") beside their PAYING twin at one postcode: ASKED naming it, nothing written',
    sp6.length === 0, sp6);
  one6("O'Briens Hotel", null, { founding_id: 'f-np6' });
  var np6 = await shell({ name: 'O Briens Hotel', suburb: 'Bilinga', postcode: '4220', request_id: null });
  one6("O'Briens Hotel", '4221', { founding_id: 'f-np6' });
  var op6 = await shell({ name: 'O Briens Hotel', suburb: 'Bilinga', postcode: '4220', request_id: null });
  check('...like the same core, the compact key also asks about a no-postcode row (it may be this pub), and never about a row at ANOTHER postcode (made)',
    np6.status === 409 && np6.body.code === 'shell_looks_like' && op6.status === 200, [np6.status, np6.body.code, op6.status]);
  // The reviewer's silent list, by class: a word dropped or added, a spelling slip, Hds/Svcs/Vic, initials.
  var cl6 = await asks6([['Tweed Golf Club', 'Tweed Heads Golf Club'], ['Southport Returned Services Club', 'Southport Services Club'], ['Kirra Surf Life Saving Club', 'Kirra Surf Club'],
    ['Duke Edinburgh Hotel', 'Duke of Edinburgh Hotel'], ['Edinburgh Duke', 'Duke of Edinburgh Hotel'], ['Sundowner Motor Inn', 'Sundowner Hotel Motel'],
    ['Cafe Royal', 'Cafe Royale'], ['Maguires Hotel', "McGuire's Hotel"], ['MacGuires Hotel', "McGuire's Hotel"], ['McArthur Tavern', 'MacArthur Tavern'], ['Cricketers Arm', 'Cricketers Arms'],
    ['Sir Joseph Bank Hotel', 'Sir Joseph Banks Hotel'], ['Ships Inn', 'Ship Inn'], ['Brennan Hotel', "Brennan's Hotel"], ['O Brien Hotel', "O'Briens Hotel"],
    ['Tweed Hds Golf Club', 'Tweed Heads Golf Club'], ['Southport Svcs Club', 'Southport Services Club'], ['Vic Parade Hotel', 'Victoria Parade Hotel'], ['Vic Pde', 'Victoria Parade Hotel'],
    ['Currumbin Returned Services League', 'Currumbin RSL'], ['RSL Currumbin', 'Currumbin RSL']], { founding_id: 'f-cl6' });
  check('the re-review 5 silent list, ASKED naming the twin: a word dropped or added (Tweed Golf Club, Southport Returned Services Club, Kirra Surf Life Saving Club, Duke Edinburgh, Edinburgh Duke, Sundowner Motor Inn), a spelling slip (Cafe Royal, Maguires, MacGuires, McArthur, Cricketers Arm, Sir Joseph Bank, Ships Inn, Brennan, O Brien), Hds/Svcs/Vic, initials (Currumbin Returned Services League), RSL Currumbin',
    cl6.length === 0, cl6);
  var far6 = [];
  for (var f6 = 0; f6 < 4; f6++) {
    var pr6 = [['Tweed Golf Club', 'Tweed Heads Golf Club'], ['Cafe Royal', 'Cafe Royale'], ['Ships Inn', 'Ship Inn'], ['Currumbin Returned Services League', 'Currumbin RSL']][f6];
    one6(pr6[1], null, { founding_id: 'f-far6' });
    var fr = await shell({ name: pr6[0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (fr.status !== 200) far6.push(pr6[0] + ':' + fr.status);
  }
  check('...those weaker rules (word dropped, spelling slip, initials, compact core inside) ask only at the typed postcode or suburb: beside a NO-postcode row they are made', far6.length === 0, far6);
  // The false-ask guard: different pubs sharing a short compact core, or a core inside a longer WORD.
  var GUARD6 = [['Bridgewater Inn', 'Bridge Hotel'], ['Anchorage Bar', 'Anchor Inn'], ['Crowne Plaza Bar', 'Crown Hotel'], ['Starfish Bar', 'Star Hotel'], ['Lionheart Bar', 'Red Lion'],
    ['Kingsford Arms', 'Kings Arms'], ['Royale Bar', 'Royal Oak'], ['Club Noosa', 'Noosa Heads Surf Club'], ['Seagull Bar', 'Seaview Hotel']], g6 = [];
  for (var gi = 0; gi < GUARD6.length; gi++) {
    one6(GUARD6[gi][1], '4220', { founding_id: 'f-g6' });
    var gr = await shell({ name: GUARD6[gi][0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (gr.status !== 200) g6.push(GUARD6[gi][0] + ' ~ ' + GUARD6[gi][1] + ':' + gr.body.code);
  }
  check('false-ask guard: different pubs at ONE postcode sharing a short compact core or a core inside a longer word (Bridgewater/Bridge, Anchorage/Anchor, Crowne Plaza/Crown, Starfish/Star, Lionheart/Red Lion, Kingsford/Kings Arms, Royale/Royal Oak, Club Noosa/Noosa Heads Surf Club, Seagull/Seaview): all MADE (Marina/Marine moved to an ASK in fix 8, section 6i)',
    g6.length === 0, g6);
  var ACC6 = [['Kirra SLSC', 'Kirra Surf Club'], ['Espy', 'Esplanade Hotel'], ['The Espy', 'Esplanade Hotel'], ['Sir Joe Banks Hotel', 'Sir Joseph Banks Hotel'], ['Hotel Eighteen Eighty Eight', 'Hotel 1888']], acc6 = [];
  for (var ai = 0; ai < ACC6.length; ai++) {
    one6(ACC6[ai][1], '4220', { founding_id: 'f-a6' });
    var ar = await shell({ name: ACC6[ai][0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    acc6.push(ACC6[ai][0] + ':' + ar.status);
  }
  check('ACCEPTED residual (nicknames, initials of a name not typed, numbers in words; builds/row-host-venue-shell-1dec.md Fix 6): Kirra SLSC, Espy, The Espy, Sir Joe Banks Hotel, Hotel Eighteen Eighty Eight are still made beside their twin. A human must also check the HQ list: the ask is a safety net, not a guarantee',
    acc6.every(function (x) { return /:200$/.test(x); }), acc6);
  check('...the helpers on their own: compact inside needs 6 letters and word edges; one edit needs 8 letters (a plural s needs 4); a dropped word keeps 2 words or 7 letters; initials need 3 words',
    vphShellCompactWithin('kurri-kurri', 'kurrikurri-sports') && !vphShellCompactWithin('bridge', 'bridgewater') && !vphShellCompactWithin('royal', 'royal-oak')
    && vphShellOneEdit('cafe-royal', 'cafe-royale') && !vphShellOneEdit('pelican', 'pelicans-x') && vphShellOneEdit('ship', 'ships') && !vphShellOneEdit('tug', 'tugs') && !vphShellOneEdit('caxon', 'caxtin')
    && vphShellWordSubset('duke-edinburgh', 'duke-of-edinburgh') && vphShellWordSubset('sundowner-motor', 'sundowner-motel') && !vphShellWordSubset('noosa', 'noosa-hds-surf') && !vphShellWordSubset('club-noosa', 'noosa-hds-surf-club')
    && vphShellInitials('currumbin-returned-svcs-league', 'currumbin-rsl') && !vphShellInitials('ab-cd', 'ac'));

  section('6h. FIX 7 (re-review 6 SHOULD-1 + NOTE-1 + NOTE-2): the fold no longer hides a slip, Service/Creek/Beach/Bridge short forms, one letter from 6, the club-word guard, the suburb half of _here');
  // SHOULD-1 (a): the spelling and compact-inside rules also as typed.
  var raw7 = await asks6([['Burleigh Head Hotel', 'Burleigh Heads Hotel'], ['Burleigh Head Tavern', 'Burleigh Heads Hotel'], ['Breakfast Creak Hotel', 'Breakfast Creek Hotel'], ['Kirra Beech Hotel', 'Kirra Beach Hotel'],
    ['Story Brige Hotel', 'Story Bridge Hotel'], ['KirraBeach Surf Club', 'Kirra Beach Hotel']], { founding_id: 'f-raw7' });
  check('SHOULD-1 the fold no longer hides a slip: "Burleigh Head Hotel" / "Burleigh Head Tavern" beside "Burleigh Heads Hotel" (heads folds to hds, head stays), "Breakfast Creak", "Kirra Beech", "Story Brige" beside their Creek/Beach/Bridge twin, and "KirraBeach Surf Club" beside "Kirra Beach Hotel" (as typed, run together): ASKED naming the PAYING twin, nothing written',
    raw7.length === 0, raw7);
  // SHOULD-1 (b): Service/Svcs, Creek/Crk/Ck, Beach/Bch, Bridge/Brdg/Bdge/Br, whole words only.
  one6('Twin Towns Services Club', '2485', { group_id: 'g-tt7' }, [{ name: 'Club Hotel', postcode: '2485' }]);
  var tt7 = await shell({ name: 'Twin Towns Service Club', suburb: 'Tweed Heads', state: 'NSW', postcode: '2485', request_id: null });
  check('NOTE-1 "Twin Towns Service Club" beside a PAYING "Twin Towns Services Club" and a "Club Hotel" at 2485: the ask names Twin Towns Services Club FIRST (it named only Club Hotel), nothing written',
    tt7.status === 409 && tt7.body.code === 'shell_looks_like' && tt7.body.venue_id === U(7600) && (tt7.body.look_alikes || [])[0].id === U(7600) && writes().length === 0,
    [tt7.status, tt7.body.code, (tt7.body.look_alikes || []).map(function (e) { return e.name; })]);
  var sf7 = await asks6([['Twin Towns Svcs Club', 'Twin Towns Service Club'], ['Breakfast Ck Hotel', 'Breakfast Creek Hotel'], ['Breakfast Crk Hotel', 'Breakfast Creek Hotel'], ['Kirra Bch Hotel', 'Kirra Beach Hotel'],
    ['Mermaid Bch Tavern', 'Mermaid Beach Tavern'], ['Story Br Hotel', 'Story Bridge Hotel'], ['Story Bdge Hotel', 'Story Bridge Hotel'], ['Story Brdg Hotel', 'Story Bridge Hotel'], ['Currumbin Ck', 'Currumbin Creek Tavern']], { founding_id: 'f-sf7' });
  check('Service/Svcs, Creek/Crk/Ck, Beach/Bch, Bridge/Brdg/Bdge/Br folded to one short form: each typing beside its spelt-out PAYING twin at one postcode is ASKED naming it',
    sf7.length === 0, sf7);
  check('...whole words only: Creekside, Beaches, Bridgewater, Brew, Servicemen keep their own words in the loose key',
    vphShellLooseKey('Creekside Hotel', []) === 'creekside' && vphShellLooseKey('Beaches Bar', []) === 'beaches' && vphShellLooseKey('Bridgewater Inn', []) === 'bridgewater'
    && vphShellLooseKey('Brew Bar', []) === 'brew' && vphShellLooseKey('Servicemen Club', []) === 'servicemen-club' && vphShellLooseKey('Story Bridge Hotel', []) === 'story-br' && vphShellLooseKey('Kirra Beach Hotel', []) === 'kirra-bch',
    [vphShellLooseKey('Creekside Hotel', []), vphShellLooseKey('Story Bridge Hotel', [])]);
  // SHOULD-1 (c): one letter added or dropped from 6 letters, changed from 7; the fix 6 guard (Marina/Marine) holds.
  var oe7 = await asks6([['Regata Hotel', 'Regatta Hotel'], ['Waterlo Hotel', 'Waterloo Hotel'], ['Regetta Hotel', 'Regatta Hotel'], ['Clocktowr Hotel', 'Clocktower Hotel'], ['Marina Hotel', 'Marine Hotel']], { founding_id: 'f-oe7' });
  var ng7 = [];
  for (var n7 = 0; n7 < 2; n7++) {
    var pr7 = [['Crowne Bar', 'Crown Hotel'], ['Caxon Hotel', 'Caxton Hotel']][n7];
    one6(pr7[1], '4220', { founding_id: 'f-ng7' });
    var nr7 = await shell({ name: pr7[0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (nr7.status !== 200) ng7.push(pr7[0] + ':' + nr7.status);
  }
  check('one letter added or dropped from 6 letters ("Regata", "Waterlo"), changed from 7 ("Regetta"), and since fix 8 changed at 6 ("Marina" beside "Marine"): ASKED naming the twin; "Crowne" beside "Crown" and "Caxon" beside "Caxton" (5 letters) are MADE',
    oe7.length === 0 && ng7.length === 0, [oe7, ng7]);
  check('...the helper on its own: regata/regatta and waterlo/waterloo yes, regetta/regatta yes, marina/marine yes (fix 8), caxon/caxton no, crowne/crown no',
    vphShellOneEdit('regata', 'regatta') && vphShellOneEdit('waterlo', 'waterloo') && vphShellOneEdit('regetta', 'regatta') && vphShellOneEdit('marina', 'marine') && !vphShellOneEdit('caxon', 'caxton') && !vphShellOneEdit('crowne', 'crown'));
  // SHOULD-1 (d): the club-word guard on a word dropped or added.
  var cg7 = [];
  for (var c7 = 0; c7 < 3; c7++) {
    var pc7 = [['Wynnum Manly Leagues', 'Leagues Club'], ['Kedron Wavell Services', 'Services Club'], ['Brothers Leagues', 'Leagues Club']][c7];
    one6(pc7[1], '4220', { founding_id: 'f-cg7' });
    var cr7 = await shell({ name: pc7[0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (cr7.status !== 200) cg7.push(pc7[0] + ':' + cr7.status + ':' + cr7.body.code);
  }
  var ct7 = await asks6([['Wynnum Leagues', 'Wynnum Manly Leagues Club'], ['Tweed Golf Club', 'Tweed Heads Golf Club'], ['Sundowner Motor Inn', 'Sundowner Hotel Motel']], { founding_id: 'f-ct7' });
  check('club-word guard: "Wynnum Manly Leagues" beside "Leagues Club", "Kedron Wavell Services" beside "Services Club", "Brothers Leagues" beside "Leagues Club" at one postcode are MADE (one word left that only says what kind of club); "Wynnum Leagues" beside "Wynnum Manly Leagues Club", "Tweed Golf Club", "Sundowner Motor Inn" still ASKED',
    cg7.length === 0 && ct7.length === 0, [cg7, ct7]);
  // NOTE-2: the suburb half of _here. The local row has a suburb (Kirra) and another postcode; the old row has no postcode and pays.
  world();
  DB.vp_venues.push({ id: U(7700), name: 'Kirra Beach Hotel', slug: 'kirra-beach-hotel', suburb: 'Kirra', postcode: '4225', au_state: 'QLD', founding_id: null, group_id: null, host_account_id: HB, status: 'active', created_at: '2026-09-01T00:00:00Z' });
  DB.vp_venues.push({ id: U(7701), name: 'Kirra Beach Tavern', slug: 'kirra-beach-tavern', suburb: null, postcode: null, au_state: null, founding_id: 'f-h7', group_id: null, host_account_id: null, status: 'active', created_at: '2025-01-01T00:00:00Z' });
  LOG = [];
  var h7 = await shell({ name: 'Kirra Beach Pub', suburb: 'Kirra', postcode: '4226', request_id: null });
  var hl7 = (h7.body.look_alikes || []).map(function (e) { return e.id; });
  check('NOTE-2 the suburb half of _here: "Kirra Beach Pub" typed in Kirra at 4226 beside a row IN Kirra (4225, billed to another host) and an old no-postcode PAYING row of the same core: the Kirra row is named FIRST (here by suburb), both listed, nothing written',
    h7.status === 409 && h7.body.code === 'shell_looks_like' && hl7.length === 2 && hl7[0] === U(7700) && hl7[1] === U(7701) && writes().length === 0, [h7.status, h7.body.code, hl7]);

  section('6i. FIX 8 (re-review 7 MUST-1 + SHOULD-1): one core inside the other AS TYPED too; every short form keeps chain-3\'s asks; one letter changed at 6');
  // MUST-1: 'creek' folds to 'ck' (2 letters, under the core-inside 3), and 'creek' is under the as-typed compact 6.
  var ck8 = await asks6([['Creek Tavern', 'Currumbin Creek Tavern'], ['Currumbin Creek Tavern', 'Creek Tavern'], ['Creek Hotel', 'Mudgeeraba Creek Tavern'], ['Mudgeeraba Creek Hotel', 'Creek Tavern']], { founding_id: 'f-ck8' });
  check('MUST-1 "Creek Tavern" beside "Currumbin Creek Tavern" and the other way round, "Creek Hotel" / "Mudgeeraba Creek Hotel" beside the other (one postcode): ASKED naming the PAYING row (fix 7 made them: creek folds to 2 letters), nothing written',
    ck8.length === 0, ck8);
  one6('Mudgeeraba Creek Tavern', '4220', { founding_id: 'f-md8' }, [{ name: 'Creek Hotel', postcode: '4220' }]);
  var md8 = await shell({ name: 'Mdugeeraba Creek Tavern', suburb: 'Bilinga', postcode: '4220', request_id: null });
  check('...the reviewer\'s "Mdugeeraba Creek Tavern" beside "Mudgeeraba Creek Tavern" and a "Creek Hotel": ASKED again (as on chain-3), nothing written',
    md8.status === 409 && md8.body.code === 'shell_looks_like' && writes().length === 0, [md8.status, md8.body.code, (md8.body.look_alikes || []).map(function (e) { return e.name; })]);
  // The table: EVERY short form, long and short spellings of 3 letters or more, 'X Tavern' beside 'Currumbin X Tavern' both ways.
  var SF8 = ['saint', 'street', 'mount', 'port', 'point', 'fort', 'road', 'avenue', 'ave', 'parade', 'pde', 'terrace', 'tce', 'highway', 'hwy', 'lane', 'place', 'court', 'crescent', 'cres', 'drive', 'boulevard', 'blvd',
    'heads', 'hds', 'services', 'svcs', 'victoria', 'vic', 'service', 'creek', 'crk', 'beach', 'bch', 'bridge', 'brdg', 'bdge'];
  var sfSrc8 = (/const VPH_SHELL_SHORT_WORDS = Object\.freeze\(Object\.assign\(Object\.create\(null\), \{([\s\S]*?)\}\)\);/.exec(SRC) || [, ''])[1];
  var keys8 = (sfSrc8.match(/([a-z]+):/g) || []).map(function (x) { return x.slice(0, -1); }), tbl8 = [], miss8 = keys8.filter(function (k) { return SF8.indexOf(k) < 0; });
  SF8.forEach(function (w) { var X = w[0].toUpperCase() + w.slice(1); tbl8.push([X + ' Tavern', 'Currumbin ' + X + ' Tavern'], ['Currumbin ' + X + ' Tavern', X + ' Tavern']); });
  var tb8 = await asks6(tbl8, { founding_id: 'f-tb8' });
  check('the short-form TABLE: for every word the fold maps (saint ... bdge) and every short form of 3 letters or more (ave, pde, tce, hwy, cres, blvd, hds, svcs, vic, crk, bch, brdg, bdge), "X Tavern" beside "Currumbin X Tavern" at one postcode, both ways: ASKED naming the PAYING row (' + tbl8.length + ' pairs; no fold may take an ask away); every word in the map is in the table',
    tb8.length === 0 && keys8.length === 27 && miss8.length === 0 && tbl8.length === 74, [tb8, miss8, keys8.length]);
  check('...the 2-letter short forms typed as such ("St Tavern", "Ck Tavern", "Br Tavern" beside "Currumbin St / Ck / Br Tavern") are too thin to ask about, as they were on chain-3: vphShellCoreWithin still needs 3 letters',
    !vphShellCoreWithin('st', 'currumbin-st') && !vphShellCoreWithin('ck', 'currumbin-ck') && vphShellCoreWithin('creek', 'currumbin-creek') && vphShellCoreWithin('ck-bar', 'currumbin-ck-bar'));
  // SHOULD-1: one letter CHANGED at 6 letters.
  var ch8 = await asks6([['Albian Hotel', 'Albion Hotel'], ['Empore Hotel', 'Empire Hotel'], ['Anchir Inn', 'Anchor Inn'], ['Oxfird Tavern', 'Oxford Tavern'], ['Regant Hotel', 'Regent Hotel'], ['Normam Hotel', 'Norman Hotel'],
    ['Tivili Bar', 'Tivoli Bar'], ['Oriant Hotel', 'Orient Hotel'], ['Exiter Hotel', 'Exeter Hotel'], ['Palice Hotel', 'Palace Hotel'], ['Marime Hotel', 'Marine Hotel']], { founding_id: 'f-ch8' });
  check('SHOULD-1 one letter CHANGED at 6 letters: Albian, Empore, Anchir, Oxfird, Regant, Normam, Tivili, Oriant, Exiter, Palice, Marime beside their PAYING twin at one postcode: ASKED naming it, nothing written',
    ch8.length === 0, ch8);
  var mo8 = await asks6([['Marina Hotel', 'Marine Hotel'], ['Orange Hotel', 'Grange Hotel']], { founding_id: 'f-mo8' });
  var far8 = [];
  for (var f8 = 0; f8 < 2; f8++) {
    one6(['Albion Hotel', 'Grange Hotel'][f8], null, { founding_id: 'f-far8' });
    var fr8 = await shell({ name: ['Albian Hotel', 'Orange Hotel'][f8], suburb: 'Bilinga', postcode: '4220', request_id: null });
    if (fr8.status !== 200) far8.push(fr8.status);
  }
  check('...the price, by decision (an ask costs HQ one tap, a missed twin a double bill): "Marina" beside "Marine" and "Orange" beside "Grange" at ONE postcode are now ASKED; beside a NO-postcode row a change at 6 is still made (here only)',
    mo8.length === 0 && far8.length === 0, [mo8, far8]);

  section('6j. FIX 9 (re-review 8 SHOULD-1): a row matched ONLY by the as-typed core-inside rule sorts after every real closeness');
  // The twin (U(7600), own account) beside a pub that shares only a short word ('Mount Hotel', 'Port Hotel'; older, paying).
  // On fix 8 the decoy got _near 1 and _typed 1, the twin (a spelling slip) _near 1 and _typed 0: the decoy was named first.
  var tf9 = [['Mount Lawly Tavern', 'Mount Lawley Tavern', 'Mount Hotel'], ['Mount Lawlley Tavern', 'Mount Lawley Tavern', 'Mount Hotel'],
    ['Port Adelaid Football Club', 'Port Adelaide Football Club', 'Port Hotel'], ['Port Adelaide Fotball Club', 'Port Adelaide Football Club', 'Port Hotel'],
    ['Port Adelaide Footbal Club', 'Port Adelaide Football Club', 'Port Hotel'], ['Port Adelaide Club', 'Port Adelaide Football Club', 'Port Hotel']], tb9 = [];
  for (var t9 = 0; t9 < tf9.length; t9++) {
    one6(tf9[t9][1], '4220', { founding_id: 'f-tw9' }, [{ name: tf9[t9][2], postcode: '4220' }]);
    var rt9 = await shell({ name: tf9[t9][0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    var lt9 = (rt9.body.look_alikes || []).map(function (e) { return e.id; });
    if (!(rt9.status === 409 && rt9.body.code === 'shell_looks_like' && rt9.body.venue_id === U(7600) && lt9.length === 2 && lt9[0] === U(7600) && lt9[1] === U(7610) && writes().length === 0))
      tb9.push(tf9[t9][0] + ' -> ' + rt9.status + ':' + rt9.body.code + ':' + JSON.stringify((rt9.body.look_alikes || []).map(function (e) { return e.name; })));
  }
  check('SHOULD-1 the closest first: "Mount Lawly / Lawlley Tavern" beside "Mount Lawley Tavern" and a paying "Mount Hotel", "Port Adelaid / Fotball / Footbal Football Club" and "Port Adelaide Club" beside "Port Adelaide Football Club" and a paying "Port Hotel" (one postcode): the ask names the TWIN first, the pub sharing a short word second, nothing written',
    tb9.length === 0, tb9);
  // The 4 typings that list only the pub sharing a word (a transposition or a nickname misses the twin): still ASKED, never made.
  var ka9 = [['Mount Lalwey Tavern', 'Mount Lawley Tavern', 'Mount Hotel'], ['Port Adelaide Footy Club', 'Port Adelaide Football Club', 'Port Hotel'],
    ['Port Adelaide FC', 'Port Adelaide Football Club', 'Port Hotel'], ['Victoira Point Tavern', 'Victoria Point Tavern', 'Point Hotel']], kb9 = [];
  for (var k9 = 0; k9 < ka9.length; k9++) {
    one6(ka9[k9][1], '4220', { founding_id: 'f-ka9' }, [{ name: ka9[k9][2], postcode: '4220' }]);
    var rk9 = await shell({ name: ka9[k9][0], suburb: 'Bilinga', postcode: '4220', request_id: null });
    var lk9 = (rk9.body.look_alikes || []).map(function (e) { return e.id; });
    if (!(rk9.status === 409 && rk9.body.code === 'shell_looks_like' && lk9.indexOf(U(7610)) >= 0 && writes().length === 0)) kb9.push(ka9[k9][0] + ' -> ' + rk9.status + ':' + rk9.body.code);
  }
  check('...and no ask lost: "Mount Lalwey Tavern" ~ Mount Hotel, "Port Adelaide Footy Club" and "Port Adelaide FC" ~ Port Hotel, "Victoira Point Tavern" ~ Point Hotel are still ASKED (listing the pub sharing the word), nothing written',
    kb9.length === 0, kb9);
  check('...the as-typed-only core-inside test is the LAST branch of the chain at closeness 0.5 (after every real closeness); the folded core-inside line is chain-3\'s again',
    /\{ _near: 1, _typed: typed \}\)\);\n  \}\);\n/.test(SRC) === false
    && /else if \(here && vphShellInitials\(mine, theirs\)\) out\.loose\.push\(Object\.assign\(\{\}, v, \{ _near: 1, _typed: typed \}\)\);\n[\s\S]{0,600}else if \(\(pc === postcode \|\| sameSub\) && vphShellCoreWithin\(rawMine, rawTheirs\)\) out\.loose\.push\(Object\.assign\(\{\}, v, \{ _near: 0\.5, _typed: typed \}\)\);\n  \}\);/.test(SRC));

  section('7. THE WORKER\'S SHAPE: one link path, routes behind the switch');
  check('venue-link and the shell share ONE link core (vphVenueLinkCore), so every refusal is the same',
    /async function vphAdminVenueLink\(request, env, json\) \{[\s\S]{0,300}return await vphVenueLinkCore\(env, a, _b\.body, json\);/.test(SRC) && (SRC.match(/vphVenueLinkCore\(env, a, Object\.assign\(\{\}, linkBody/g) || []).length === 2);
  check('both new routes sit inside vphRoute (after its switch check)', /if \(!vphOn\(env\) \|\| request\.method !== 'POST'\) return json\(\{ error: 'not found' \}, 404\);[\s\S]{0,4000}'\/admin\/host-plan\/venue-shell'\)[\s\S]{0,200}'\/admin\/host-plan\/host-add'\)/.test(SRC));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
