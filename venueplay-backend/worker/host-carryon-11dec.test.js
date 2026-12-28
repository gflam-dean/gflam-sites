/* HOST PLAN, 11 DEC 2026: THE PUB'S CARRY-ON PATH WHEN ITS HOST LEAVES (Dean: "tell the pub this host has left us, and
   ask do you want to continue, with what it would pay"; builds/host-remove-carryon-team-11dec.md piece 2).

   Every way a venue comes off a host plan (the host's own button, HQ's Take off the plan, Close host) runs
   vphVenueEndCore, which calls vphCarryOn ONCE after the link has ended:
     - who: the email on a login that runs the venue (never the host's own login), else the email HQ holds as a prospect;
     - Don't contact on: nothing sent; no email: nothing sent; a test venue or one with its own account: nothing at all;
     - the email: the host has left venueplay there, set-up and history kept, carry on with your own account at the
       standard price ($3.00 a player a month, $2.85 paid yearly), nothing charged unless you say yes and add a card;
     - ONE HQ ticket, ONE host trail row (no address in it); the end itself never fails because of any of this;
     - NOTHING charges the pub: no Stripe call, no account, no venue change.
   The Account page shows the same in one line (host_plan_line) while the venue has no host and no account.

   The REAL billing Worker (tools/rig-billing-worker.js) through its REAL router. Red on 63d747c8a (no email, no ticket,
   no carry_on, no line), green after.
   Run from the repo root:  jsc venueplay-backend/worker/host-carryon-11dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
var seed = 7; globalThis.crypto = { getRandomValues: function (b) { for (var i = 0; i < b.length; i++) { seed = (seed * 131 + 17) % 251; b[i] = seed; } return b; } };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
vpUnsubToken = async function () { return 'tok'; };   // jsc has no crypto.subtle; the link's shape is what is checked here
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var HQSRC = readFile('venueplay/app/vp-hosts-hq.js');
var PAGE = readFile('venueplay/app/host-plan.html');

var HOST_TABLES = ['vp_host_accounts', 'vp_host_venues', 'vp_host_bills', 'vp_host_events'];
var LOG = [];
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method, body: opts && opts.body });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var q = parseQ(m[2]), o2 = JSON.parse(opts.body), hit = tbl(t).filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in o2) r[k] = o2[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit)));
  }
  if (t && HOST_TABLES.indexOf(t) >= 0 && method === 'GET') return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) { return RS(r.status, JSON.parse(JSON.stringify(b))); }); });
  return rigFetch(url, opts);
};

function U(n) { return '37000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), HOSTA = U(10), MGR1 = U(12), OWN3 = U(13);
var V1 = U(101), V2 = U(102), V3 = U(103), V4 = U(104);
var HA = U(201), LA1 = U(301), LA2 = U(302), LA3 = U(303), LA4 = U(304);
function world() {
  Date.now = (function (t) { return function () { return t; }; })(Date.parse('2026-12-11T02:00:00Z'));
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; LOG = [];
  ENV.VPH_HOST_PLAN = '1'; ENV.RESEND_API_KEY = 'k';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.auth = [{ id: HOSTA, phone: '61491570001', email: 'host@quizco.example' }, { id: MGR1, phone: '61491570003', email: 'boss@tavernone.example' },
    { id: OWN3, phone: '61491570004' }];
  DB.vp_venues = [
    { id: V1, name: 'Tavern One', slug: 'tavern-one', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' },
    { id: V2, name: 'Hotel Two', slug: 'hotel-two', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' },
    { id: V3, name: 'Arms Three', slug: 'arms-three', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' },
    { id: V4, name: 'Bar Four', slug: 'bar-four', founding_id: null, group_id: null, host_account_id: HA, status: 'active', max_players: 10, created_at: '2026-11-01T00:00:00Z' }];
  DB.vp_venue_staff = [
    { id: 's1', venue_id: V1, auth_user_id: HOSTA, role: 'host' }, { id: 's1m', venue_id: V1, auth_user_id: MGR1, role: 'manager', is_account_owner: false },
    { id: 's2', venue_id: V2, auth_user_id: HOSTA, role: 'host' }, { id: 's2o', venue_id: V2, auth_user_id: HOSTA, role: 'owner' },
    { id: 's3', venue_id: V3, auth_user_id: HOSTA, role: 'host' }, { id: 's3o', venue_id: V3, auth_user_id: OWN3, role: 'owner' },
    { id: 's4', venue_id: V4, auth_user_id: HOSTA, role: 'host' }];
  DB.vp_prospects = [{ venue_id: V2, contact_name: 'Pat Publican', email: 'pat@hoteltwo.example', phone: '0491 570 099' }];
  DB.vp_venue_signing_keys = [];
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOSTA, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: true, billing_mode: 'manual' }];
  DB.vp_host_venues = [LA1, LA2, LA3, LA4].map(function (id, i) { return { id: id, host_id: HA, venue_id: [V1, V2, V3, V4][i], games: i === 1 ? ['trivia', 'musical'] : ['trivia'], nights: [],
    team_count: 10, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z', ended_at: null }; });
  DB.vp_host_events = [LA1, LA2, LA3, LA4].map(function (id, i) { return { id: 'e' + i, host_id: HA, venue_id: [V1, V2, V3, V4][i], action: 'host_venue_linked', detail: { staff_made: true, link_id: id }, at: '2026-11-01T00:00:00Z' }; });
  DB.vp_host_bills = []; DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_help_tickets = []; DB.vp_host_brands = [];
}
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
  return { status: res.status, body: parsed || {}, raw: res.body };
}
function link(id) { return DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
function carryEv() { return DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_carry_on'; }); }
function plain(h) { return String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }

(async function () {
  section('1. The host takes Tavern One off: the login that runs it is emailed, HQ gets a ticket, nothing is charged');
  world();
  var venueBefore = JSON.stringify(DB.vp_venues);
  var r1 = await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('the host\'s remove still answers 200 and the link is ended', r1.status === 200 && link(LA1).status === 'ended', r1);
  check('ONE email, to the manager login that runs the venue (never the host\'s own address)', sent.length === 1 && sent[0].to[0] === 'boss@tavernone.example', sent.map(function (m) { return m.to; }));
  var em = sent[0] || {}, txt = plain(em.html);
  check('subject: "Your trivia host has left venueplay at Tavern One"', em.subject === 'Your trivia host has left venueplay at Tavern One', em.subject);
  check('it says the host has left venueplay there, by the host\'s name, and the games', /Quiz Co A has left venueplay at Tavern One/.test(txt) && /so they no longer run trivia there on venueplay/.test(txt), txt.slice(0, 600));
  check('it says the set-up and history are kept', /Everything at Tavern One is kept: your TV address, your settings and slides, and your game history\./.test(txt), txt);
  check('it offers the carry-on at the standard price from the code: $3.00 a player a month, $2.85 paid yearly, GST included',
    /you can carry on with your own venueplay account\. It is \$3\.00 a player a month \(GST included\), based on the most players you set for one game, or \$2\.85 a player a month paid yearly\./.test(txt), txt);
  check('it says nothing is charged unless they say yes and add a card; reply or call', /Nothing is charged unless you say yes and add a card\./.test(txt) && /Just reply to this email, or give us a call/.test(txt), txt);
  check('house rules: no em dash, no "free", no "VenuePlay", no offer rate, no balance', !/\u2014/.test(em.html) && !/\bfree\b/i.test(txt) && !/VenuePlay/.test(em.html + em.subject) && !/2\.50|balance/.test(txt), txt);
  check('the reply goes to a person (hello@), a plain-text part is there', em.reply_to === 'hello@venueplay.com.au' && /Quiz Co A has left venueplay/.test(em.text || ''), [em.reply_to, (em.text || '').slice(0, 80)]);
  var tk = DB.vp_help_tickets;
  check('ONE HQ ticket on the venue, saying who was told, the contact, the price and what to do next',
    tk.length === 1 && tk[0].venue_id === V1 && tk[0].category === 'sales' && tk[0].channel === 'manual' && /Host left Tavern One/.test(tk[0].subject)
    && /Emailed them \(the login that runs the venue\)/.test(tk[0].message) && /boss@tavernone\.example/.test(tk[0].message) && /\$3\.00 a player a month/.test(tk[0].message)
    && /Nothing has been charged\./.test(tk[0].message) && /taken off by the host/.test(tk[0].message), tk);
  var ce = carryEv();
  check('ONE host trail row host_venue_carry_on: told email, source venue_login, the ticket, NO address or mobile in it',
    ce.length === 1 && ce[0].detail.told === 'email' && ce[0].detail.source === 'venue_login' && ce[0].detail.link_id === LA1 && !!ce[0].detail.ticket_id
    && !/@|0491/.test(JSON.stringify(ce[0].detail)), ce);
  check('NOTHING charges the pub: no Stripe call, no account row, the venue rows unchanged', stripeCalls.length === 0 && !(DB.venueplay_founding || []).length && JSON.stringify(DB.vp_venues) === venueBefore, stripeCalls);

  section('2. Who is told: never the host\'s own login; else the prospect email HQ holds');
  sent.length = 0;
  var r2 = await call('/host-plan/venue-remove', { link_id: LA2 }, HOSTA);
  check('Hotel Two: its only owner row is the HOST\'s login, so the prospect email is used, with their first name',
    r2.status === 200 && sent.length === 1 && sent[0].to[0] === 'pat@hoteltwo.example' && /Hi Pat,/.test(plain(sent[0].html)) && /trivia and musical bingo/.test(plain(sent[0].html)), sent.map(function (m) { return m.to; }));
  check('the host\'s own address is never written to', !sent.concat([]).some(function (m) { return m.to[0] === 'host@quizco.example'; }));
  check('the trail says source prospect', carryEv().filter(function (e) { return e.detail.link_id === LA2; })[0].detail.source === 'prospect');
  var pm = sent[0] || {};
  check('to a PROSPECT address (an offer with a price): an Unsubscribe link in the foot and List-Unsubscribe headers (review M2)',
    /Unsubscribe<\/a>/.test(pm.html || '') && /\/unsubscribe\?e=pat%40hoteltwo\.example/.test(pm.html || '') && pm.headers && /unsubscribe\?e=pat%40hoteltwo\.example/.test(pm.headers['List-Unsubscribe'] || '') && pm.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', [pm.headers, (pm.html || '').slice(-900)]);
  check('...while the email to the login that runs the venue has no marketing foot (an account notice)', !/Unsubscribe<\/a>/.test(em.html) && !em.headers, em.headers);
  world(); DB.vp_unsubscribes = [{ email: 'Pat@HotelTwo.example' }];
  var un = await call('/admin/host-plan/venue-end', { link_id: LA2 }, ADMIN);
  check('a prospect address on the unsubscribe list is never sent it: told unsubscribed, a ticket saying so', un.status === 200 && sent.length === 0 && un.body.carry_on.told === 'unsubscribed'
    && /unsubscribed from our emails/.test(DB.vp_help_tickets[0].message), un.body);
  world(); FAIL['vp_unsubscribes:GET'] = 1;
  var uf = await call('/admin/host-plan/venue-end', { link_id: LA2 }, ADMIN);
  check('the unsubscribe list cannot be read: nothing is sent (fails closed)', uf.status === 200 && sent.length === 0 && uf.body.carry_on.told === 'unsubscribed', uf.body);

  section('3. Don\'t contact, no email, test venue, own account: told nothing (and HQ told why)');
  world(); DB.vp_venue_no_contact = [{ venue_id: V1, set_at: '2026-12-01T00:00:00Z', set_by: 'Dean', reason: 'asked' }];
  var nc = await call('/admin/host-plan/venue-end', { link_id: LA1, reason: 'HQ' }, ADMIN);
  check('Don\'t contact on: no email, told no_contact, still a ticket saying so', nc.status === 200 && sent.length === 0 && nc.body.carry_on.told === 'no_contact' && !!nc.body.carry_on.ticket_no
    && /Don't contact is on/.test(DB.vp_help_tickets[0].message), [nc.body, DB.vp_help_tickets]);
  world();
  var ne = await call('/admin/host-plan/venue-end', { link_id: LA3, reason: 'HQ' }, ADMIN);
  check('no email anywhere (the owner login has none, no prospect): told no_email, a ticket to call them', ne.body.carry_on.told === 'no_email' && sent.length === 0 && DB.vp_help_tickets.length === 1
    && /We hold no email/.test(DB.vp_help_tickets[0].message), ne.body);
  /* A10 S1 (28 Dec 2026): a pub a host made signs in by mobile only. The mobile was dropped and HQ's ticket said (no phone). */
  check('A10 S1: a login with a mobile and no email: the ticket and its contact line carry the mobile, so HQ can ring',
    DB.vp_help_tickets[0].contact_phone === '0491 570 004' && /Contact: \(no name\), \(no email\), 0491 570 004/.test(DB.vp_help_tickets[0].message),
    [DB.vp_help_tickets[0].contact_phone, DB.vp_help_tickets[0].message]);
  check('A10 S1: nothing is sent to the pub: no email and no text (the words are the owner\'s to approve)',
    sent.length === 0 && !LOG.some(function (l) { return /mobilemessage|clicksend|twilio|sms/i.test(l.url); }), LOG.map(function (l) { return l.url; }));
  check('A10 S1: the trail still holds no mobile', !/0491|61491/.test(JSON.stringify(carryEv()[0].detail)), carryEv()[0].detail);
  world(); DB.vp_prospects.push({ venue_id: V3, contact_name: 'Lee', email: 'lee@armsthree.example', phone: '' });
  var mx = await call('/admin/host-plan/venue-end', { link_id: LA3 }, ADMIN);
  check('A10 S1: a phone-only login plus a prospect email: emailed at the prospect address, and the ticket keeps the login\'s mobile',
    mx.body.carry_on.told === 'email' && sent.length === 1 && sent[0].to[0] === 'lee@armsthree.example' && DB.vp_help_tickets[0].contact_phone === '0491 570 004', [mx.body, DB.vp_help_tickets[0].contact_phone]);
  world(); DB.vp_prospects.push({ venue_id: V3, contact_name: 'Lee', email: '', phone: '0491 570 088' });
  await call('/admin/host-plan/venue-end', { link_id: LA3 }, ADMIN);
  check('A10 S1: the login\'s own mobile wins over an older one HQ holds as a prospect', DB.vp_help_tickets[0].contact_phone === '0491 570 004', DB.vp_help_tickets[0].contact_phone);
  world(); DB.auth.filter(function (u) { return u.id === OWN3; })[0].phone = '';  DB.vp_prospects.push({ venue_id: V3, contact_name: 'Lee', email: '', phone: '0491 570 088' });
  await call('/admin/host-plan/venue-end', { link_id: LA3 }, ADMIN);
  check('A10 S1: no mobile on the login: the prospect\'s is used as before', DB.vp_help_tickets[0].contact_phone === '0491 570 088', DB.vp_help_tickets[0].contact_phone);
  world();
  await call('/admin/host-plan/venue-end', { link_id: LA2 }, ADMIN);
  check('A10 S1: the HOST\'s own mobile (its login on the pub\'s owner row) is never kept as the pub\'s', DB.vp_help_tickets[0].contact_phone === '0491 570 099', DB.vp_help_tickets[0].contact_phone);
  world();
  ne = await call('/admin/host-plan/venue-end', { link_id: LA3, reason: 'HQ' }, ADMIN);
  check('HQ\'s answer names the venue and the ticket number', ne.body.carry_on.venue === 'Arms Three' && ne.body.carry_on.ticket_no === DB.vp_help_tickets[0].ticket_no, ne.body);
  world(); DB.vp_admin_audit.push({ id: 'm1', action: 'venue_marked_test', target: 'venue:' + V1, created_at: '2026-11-01T00:00:00Z' });
  var tv = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('a test venue: no email, no ticket, told test (on the trail)', tv.status === 200 && tv.body.carry_on.told === 'test' && sent.length === 0 && DB.vp_help_tickets.length === 0 && carryEv().length === 1, tv.body);
  world(); DB.vp_venues[0].founding_id = 'f-own';
  var oa = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('a venue with its own account since: no email, no ticket, told own_account', oa.status === 200 && oa.body.carry_on.told === 'own_account' && sent.length === 0 && DB.vp_help_tickets.length === 0, oa.body);

  section('4. A fault never stops the end, and says so');
  world(); delete ENV.RESEND_API_KEY;
  var nf = await call('/admin/host-plan/venue-end', { link_id: LA1 }, ADMIN);
  check('the mail service refuses: told email_failed, the ticket says it did NOT go, the link still ended', nf.status === 200 && nf.body.carry_on.told === 'email_failed' && link(LA1).status === 'ended'
    && /did NOT go/.test(DB.vp_help_tickets[0].message), nf.body);
  world(); FAIL['vp_prospects:GET'] = 1;
  var rf = await call('/host-plan/venue-remove', { link_id: LA4 }, HOSTA);
  check('a read fails part way: the host\'s remove is still 200, the link ended once', rf.status === 200 && link(LA4).status === 'ended' && DB.vp_host_events.filter(function (e) { return e.action === 'host_venue_ended'; }).length === 1, rf);
  world(); FAIL['vp_prospects:GET'] = 1;
  var hf = await call('/admin/host-plan/venue-end', { link_id: LA4 }, ADMIN);
  check('...and HQ is told it failed (carry_on told failed)', hf.status === 200 && hf.body.carry_on.told === 'failed', hf.body);

  section('5. The console: the Account page says the same in one line while the venue has no host and no account');
  world();
  var before = await call('/account/summary', {}, MGR1);
  check('while the host runs it: the host plan line as before', before.status === 404 && /Your trivia host runs trivia at this venue on their venueplay host plan/.test(before.body.host_plan_line || ''), before.body);
  await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  var after = await call('/account/summary', {}, MGR1);
  var line = after.body.host_plan_line || '';
  check('after the host left: the carry-on line, naming the host, set-up kept, the price and the support number',
    after.status === 404 && /^Quiz Co A no longer runs games at this venue on venueplay\. Everything here is kept/.test(line) && /\$3\.00 a player a month \(GST included\)/.test(line) && /Call us on 07 5228 3667/.test(line), after.body);
  // 91 days after the link's OWN ended_at (date scan 15 Dec: the Worker stamps ended_at with new Date(), which world()
  // does not fake, so a fixed '2027-03-20' was under 90 days at a 1 Jan 2027 clock). 89 days: the line still shows.
  var endedMs = Date.parse(link(LA1).ended_at);
  Date.now = (function (t) { return function () { return t; }; })(endedMs + 89 * 864e5);
  var edge = await call('/account/summary', {}, MGR1);
  check('89 days later: the carry-on line still shows', edge.status === 404 && /^Quiz Co A no longer runs games at this venue/.test(edge.body.host_plan_line || ''), edge.body);
  Date.now = (function (t) { return function () { return t; }; })(endedMs + 91 * 864e5);
  var late = await call('/account/summary', {}, MGR1);
  check('more than 90 days later: no line (today\'s answer)', late.status === 404 && !late.body.host_plan_line, late.body);
  world(); delete ENV.VPH_HOST_PLAN; DB.vp_host_venues[0].status = 'ended'; DB.vp_host_venues[0].ended_at = '2026-12-10T00:00:00Z';
  var offLine = await call('/account/summary', {}, MGR1);
  check('switch off: no line', offLine.status === 404 && !offLine.body.host_plan_line, offLine.body);

  section('5b. The words follow who did it (review M1); HQ may take off without telling the pub (review S6)');
  world();
  var hqe = await call('/admin/host-plan/venue-end', { link_id: LA1, reason: 'HQ' }, ADMIN);
  var hm = sent[0] || {}, ht = plain(hm.html);
  check('HQ took it off: subject "Tavern One is no longer on a venueplay host plan" (no host name in a subject, 21 Dec d28)', hqe.status === 200 && hm.subject === 'Tavern One is no longer on a venueplay host plan', hm.subject);
  check('...the body says it neutrally, never that the host took it off', /Tavern One is no longer on Quiz Co A's venueplay host plan, so Quiz Co A no longer runs trivia there on venueplay\./.test(ht) && !/has taken|has left/.test(ht), ht.slice(0, 500));
  world();
  await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  var hh = sent[0] || {};
  check('the host took it off: "Your trivia host has left venueplay at Tavern One", "Quiz Co A has taken Tavern One off their venueplay host plan"',
    hh.subject === 'Your trivia host has left venueplay at Tavern One' && /Quiz Co A has taken Tavern One off their venueplay host plan/.test(plain(hh.html)), hh.subject);
  world(); DB.vp_host_venues[0].games = ['musical'];
  await call('/host-plan/venue-remove', { link_id: LA1 }, HOSTA);
  check('a musical bingo only host is called a musical bingo host (review N1)', (sent[0] || {}).subject === 'Your musical bingo host has left venueplay at Tavern One', (sent[0] || {}).subject);
  world();
  var q = await call('/admin/host-plan/venue-end', { link_id: LA1, notify: false, reason: 'made by mistake' }, ADMIN);
  check('notify false: taken off, nothing sent, no ticket, told hq_not_told on the trail', q.status === 200 && link(LA1).status === 'ended' && sent.length === 0 && DB.vp_help_tickets.length === 0
    && q.body.carry_on.told === 'hq_not_told' && carryEv().length === 1 && carryEv()[0].detail.told === 'hq_not_told', q.body);
  var hq2 = await call('/host-plan/venue-remove', { link_id: LA4, notify: false }, HOSTA);
  check('...a host cannot ask for that (their own button always tells the pub)', hq2.status === 200 && carryEv().filter(function (e) { return e.detail.link_id === LA4; })[0].detail.told !== 'hq_not_told', carryEv());
  check('HQ: a "Take off, don\'t tell the pub" button, asked first, sending notify false; the ordinary Take off always tells',
    /data-vph-act="endquiet"/.test(HQSRC) && /WITHOUT telling the pub\?/.test(HQSRC) && /if \(quiet === true\) a\[1\]\.notify = false;/.test(HQSRC) && /return endVenue\(hostId, link, "HQ"\);/.test(HQSRC));
  check('HQ: Close host is red when a pub was not reached (review S3)', /bad: alone\.length > 0 \|\| toldBad \}/.test(HQSRC) && /if \(carryBad\(j\)\) toldBad = true;/.test(HQSRC));
  check('the host page says the login stops working there only when it really did (review S1)', /removed = \(j\.access === "removed" \? REMOVE_DONE : REMOVE_DONE_KEPT\)/.test(PAGE) && /The access you already had at \{venue\} is unchanged\./.test(PAGE));

  section('6. The words are one copy each, and the host plan code still never names the card processor');
  check('the price is the Worker\'s own standard rate (VPA_STANDARD_RATE), never typed into the words', /monthly: VPA_STANDARD_RATE/.test(SRC) && !/'\$3\.00 a player/.test(SRC.slice(SRC.indexOf('const VPH_CARRY_ON_ACTION'), SRC.indexOf('async function vphCarryOnLine'))));
  check('HQ says how the pub was told, red when nothing reached it or no ticket was made',
    /var CARRY_WORDS = \{/.test(HQSRC) && /no_email: "We hold no email for \{venue\}, so nothing was sent: call them\."/.test(HQSRC) && /CARRY_BAD\[c\.told\] \|\| \(!c\.ticket_no && !CARRY_NO_TICKET_OK\[c\.told\]\)/.test(HQSRC) && /\|\| !!\(carry && carryBad\(j\)\) \};/.test(HQSRC));
  check('HQ\'s questions no longer say "Nothing is charged or sent" for a close or a take-off',
    /Each pub is told it can carry on with venueplay itself/.test(HQSRC) && /The pub is told it can carry on with venueplay itself\./.test(HQSRC));

  print('');
  print(bad ? bad + ' of ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL ' + e + (e && e.stack ? ' @' + String(e.stack).split('\n')[0] : '')); throw e; });
drainMicrotasks();
