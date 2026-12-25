/* STARTED A SIGN-UP, DID NOT FINISH: ONE HQ TICKET (Jobs row 883, builds INBOX 1379, 26 Dec 2026).
   A real start (Sun 20 Dec 05:10 UTC, St Kilda Sports Club, VIC 3182) had its code texted once, never typed, outcome
   pending, no venue: nobody was told. The hourly trigger now opens ONE help desk ticket per such start:
     "Started sign-up, did not finish: <venue>, <state>"
   when VPA_SIGNUP_UNFINISHED_TICKET is exactly '1' (default OFF: ships dark). A start counts when it is pending, has no
   venue, is older than 1 hour and no older than 14 days, is not a test start (the outbox guard's test mobiles, a test email
   domain, a test-only venue name), is the newest start that person (same mobile or email) made, and is not a venue that
   person already took further on another start (made, held, approved, refused). At most 10 tickets a sweep, oldest first; the rest go next hour.
   THE ONCE: a vp_admin_audit row (action signup_unfinished_ticket, target signup_start:<id>) written BEFORE the ticket,
   the earliest claim winning when two sweeps run at once; a failed ticket takes its claim back so the next hour tries
   again. No migration. The ticket holds the venue, state, postcode, the mobile's LAST 3 digits, when it started and the
   start's id: never the full mobile, the email, the name or the code.
   REVIEW ROUND (builds/review-signup-unfinished-ticket-26dec.md), sections 14-23: any failure after the claim takes it back
   (M1); a claim still 'claimed' after 2 hours is settled by the ticket table (S1); the race loser deletes its claim (S2);
   same venue = name AND postcode (S3); "Also started: <venue>, <state>" (S4); no second ticket for the same venue (S5);
   unverified (ip_key unv|) starts are left out (S6); the reads are paged (S7) and each has an 8 second deadline (N3);
   the words say a code was REQUESTED, delivery not recorded (N1); only test-word names are tests (N2); and
   POST /admin/signup-start-contact (owner | accounts, audited) hands HQ the contact for one unfinished start (M2).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-signup-unfinished-ticket-26dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
/* jsc has no AbortSignal: a stand-in that says how long the caller asked to wait, so the reads' deadline can be checked. */
AbortSignal = { timeout: function (ms) { return { waitMs: ms }; } };
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var __rnd = 7;   // the ticket's reply token needs getRandomValues (jsc has no crypto)
if (typeof crypto === 'undefined') crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
var LOGS = [];
console.log = function () { LOGS.push([].slice.call(arguments).join(' ')); };

/* Fault switches on top of the rig's fake PostgREST. */
var STARTS_MISSING = false, AUDIT_READ_DOWN = false, AUDIT_WRITE_DOWN = false, URLS = [], SIGS = [], FIRST_READ_DOWN = 0, RIVAL = null, CONTACT_AUDIT_DOWN = false, TICKET_LOST = false, TICKET_400 = false;
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  URLS.push(method + ' ' + u);
  if (method === 'GET' && /\/rest\/v1\/(vp_signup_starts|vp_admin_audit|vp_help_tickets)\?/.test(u)) SIGS.push({ u: u, wait: opts && opts.signal ? opts.signal.waitMs : null });
  /* The earliest-claim read (target=eq.) fails FIRST_READ_DOWN times. */
  if (FIRST_READ_DOWN > 0 && method === 'GET' && /\/rest\/v1\/vp_admin_audit\?/.test(u) && /signup_unfinished_ticket/.test(u) && /target=eq\./.test(u)) { FIRST_READ_DOWN--; return RS(503, {}); }
  /* A rival sweep's claim lands just before ours (an earlier created_at), as when two sweeps run at once. */
  if (RIVAL && method === 'POST' && /\/rest\/v1\/vp_admin_audit$/.test(u) && /signup_unfinished_ticket/.test(opts.body)) {
    var ob = JSON.parse(opts.body); DB.vp_admin_audit.push({ id: 'rival-0001', action: ob.action, target: ob.target, actor_label: 'rival', detail: { state: 'claimed' }, created_at: '2026-01-01T00:00:00.000Z' }); RIVAL = null; }
  /* The ticket insert COMMITS but its reply is lost (a 500 after the write), or the database REFUSES it (400: nothing written). */
  if (TICKET_LOST && method === 'POST' && /\/rest\/v1\/vp_help_tickets$/.test(u)) { TICKET_LOST = false; return rigFetch(url, opts).then(function () { return RS(500, { message: 'reply lost' }); }); }
  if (TICKET_400 && method === 'POST' && /\/rest\/v1\/vp_help_tickets$/.test(u)) { TICKET_400 = false; return RS(400, { code: '23514', message: 'new row violates check constraint' }); }
  if (CONTACT_AUDIT_DOWN && method === 'POST' && /\/rest\/v1\/vp_admin_audit$/.test(u) && /signup_start_contact_viewed/.test(opts.body)) return RS(503, {});
  /* message=ilike as Postgres ILIKE answers it: % and * match ANY run, newlines included (the rig's regex stops at a newline). */
  if (method === 'GET' && /\/rest\/v1\/vp_help_tickets\?/.test(u) && /[?&]message=ilike\./.test(u)) {
    var q = parseQ(u.split('?')[1]), pat = q.message.replace(/^ilike\./, ''), rb = (q.raised_by || '').replace(/^eq\./, '');
    var rx = new RegExp('^' + pat.split('*').map(function (x) { return x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }).join('[\\s\\S]*') + '$', 'i');
    var off = +(q.offset || 0), lim = +(q.limit || 1000);
    return RS(200, DB.vp_help_tickets.filter(function (t) { return (!rb || t.raised_by === rb) && rx.test(String(t.message || '')); }).slice(off, off + lim).map(function (t) { return { id: t.id, ticket_no: t.ticket_no }; }));
  }
  if (STARTS_MISSING && /\/rest\/v1\/vp_signup_starts\?/.test(u)) return RS(404, { code: 'PGRST205', message: 'Could not find the table public.vp_signup_starts' });
  if (AUDIT_READ_DOWN && method === 'GET' && /\/rest\/v1\/vp_admin_audit\?/.test(u) && /signup_unfinished_ticket/.test(u)) return RS(503, {});
  if (AUDIT_WRITE_DOWN && method === 'POST' && /\/rest\/v1\/vp_admin_audit$/.test(u) && /signup_unfinished_ticket/.test(opts.body)) return RS(503, {});
  return rigFetch(url, opts);
};

var NOW = Date.parse('2026-12-26T01:00:00.000Z');   // Sat 26 Dec 2026, 11 am Brisbane
var H = 3600000, D = 86400000, SEQ = 0;
function sid(n) { return '5a000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function iso(ms) { return new Date(ms).toISOString(); }
function world(on) {
  DB = {}; sent.length = 0; FAIL = {}; LOGS = []; URLS = []; SIGS = []; FIRST_READ_DOWN = 0; RIVAL = null; CONTACT_AUDIT_DOWN = false; TICKET_LOST = false; TICKET_400 = false;
  ['vp_signup_starts', 'vp_admin_audit', 'vp_help_tickets', 'vp_help_ticket_notes', 'vp_help_push_subs'].forEach(function (t) { DB[t] = []; });
  STARTS_MISSING = false; AUDIT_READ_DOWN = false; AUDIT_WRITE_DOWN = false;
  if (on === false) delete ENV.VPA_SIGNUP_UNFINISHED_TICKET; else ENV.VPA_SIGNUP_UNFINISHED_TICKET = on || '1';
  delete ENV.VPA_SIGNUP_PACK;
}
function start(o) {
  o = o || {}; var n = ++SEQ;
  var r = { id: o.id || sid(n), created_at: o.created_at || iso(NOW - (o.ageMin != null ? o.ageMin * 60000 : 2 * H)),
    venue_name: o.venue || ('Royal Hotel ' + n), venue_key: o.venue ? String(o.venue).toLowerCase() : 'royal hotel ' + n, postcode: o.postcode || '4000', au_state: o.state || 'QLD',
    contact_name: o.name || 'Pat Owner', email: o.email || ('pat' + n + '@royal' + n + '.com.au'),
    mobile: o.mobile || ('+6141' + ('0000000' + (2000000 + n * 7)).slice(-8)), outcome: o.outcome || 'pending',
    code_hash: 'ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12', code_sent_count: o.sent != null ? o.sent : 1,
    attempts: o.attempts || 0, venue_id: o.venue_id || null, verified_at: null, ip_key: o.ip_key === undefined ? 'k' + n : o.ip_key };
  DB.vp_signup_starts.push(r);
  return r;
}
function tks() { return DB.vp_help_tickets; }
function tTitle(t) { return t.subject || t.title || ''; }
function claims() { return DB.vp_admin_audit.filter(function (a) { return a.action === 'signup_unfinished_ticket'; }); }
async function sweep(ms) { return await vpsUnfinishedSweep(ENV, ms == null ? NOW : ms); }
function allText(t) { return [t.subject, t.message, t.contact_name, t.contact_email, t.contact_phone, t.lead_venue_name, t.lead_locality].join(' | '); }

async function suite() {
  section('1. The switch: off (unset, "0", "on", " 1", "true") makes nothing and reads nothing');
  var offs = [false, '0', 'on', ' 1', 'true', '1 '];
  for (var i = 0; i < offs.length; i++) {
    world(offs[i]); start({ ageMin: 120 });
    var r1 = await sweep();
    check('switch ' + JSON.stringify(offs[i]) + ': no ticket, no claim', tks().length === 0 && claims().length === 0, { t: tks().length, c: claims().length });
    check('switch ' + JSON.stringify(offs[i]) + ': not one database read', URLS.length === 0 && r1 && r1.off === true, URLS);
  }

  section('2. On: the St Kilda start (20 Dec 05:10 UTC, VIC 3182) makes ONE ticket in the exact words');
  world('1');
  var sk = start({ venue: 'St Kilda Sports Club', postcode: '3182', state: 'VIC', created_at: '2026-12-20T05:10:00.000Z', mobile: '+61412345678',
    email: 'manager@stkildasports.com.au', name: 'Jo Manager', sent: 1 });
  var r2 = await sweep();
  check('one ticket', tks().length === 1, tks().map(tTitle));
  var t = tks()[0] || {};
  check('the title, word for word', tTitle(t) === 'Started sign-up, did not finish: St Kilda Sports Club, VIC', tTitle(t));
  var want = [
    'Someone started a venueplay sign-up and did not finish it: a code was requested 1 time (delivery is not recorded) and was never typed in, so no account was made. Nobody has been in touch with them yet.',
    '',
    'Venue: St Kilda Sports Club',
    'State: VIC',
    'Postcode: 3182',
    'Mobile ending: 678 (last 3 digits only)',
    'Started: Sun 20 Dec 2026, 3:10 pm Brisbane (05:10 UTC)',
    'Door: free start',
    '',
    'Nothing has been sent to them.',
    'Sign-up start: ' + sk.id + ' (an HQ owner or accounts login can look the contact up)' ].join('\n');
  check('the message, word for word', t.message === want, t.message);
  check('the title is on HELP_STAFF_TITLES and helpStaffWrote says it is OUR words (never quoted to anyone as theirs)', helpStaffWrote(t) === true && helpStaffWrote({ channel: 'web_form', subject: tTitle(t) }) === true, tTitle(t));
  check('a sales ticket, raised by the sweep, channel manual, normal priority', t.category === 'sales' && t.channel === 'manual' && t.priority === 'normal' && t.raised_by === 'automatic (unfinished sign-up)' && t.brand === 'venueplay', t);
  check('the venue and postcode on the lead columns', t.lead_venue_name === 'St Kilda Sports Club' && t.lead_locality === '3182', t);
  check('NO contact: no phone, no email, no name on the ticket (nothing can be sent from it by mistake)', t.contact_phone == null && t.contact_email == null && t.contact_name == null, t);
  var txt = allText(t);
  check('the full mobile is nowhere on the ticket (+61, 04 or nine digits)', txt.indexOf('412345678') === -1 && txt.indexOf('0412') === -1 && txt.indexOf('345678') === -1, txt);
  check('the email and the name are nowhere on the ticket', txt.indexOf('stkildasports') === -1 && txt.indexOf('Jo Manager') === -1, txt);
  check('the code hash is nowhere on the ticket, nor any run of 6 or more digits outside the start id', txt.indexOf(sk.code_hash) === -1 && !/\d{6,}/.test(txt.replace(sk.id, '')), txt);
  check('one claim row for the start', claims().length === 1 && claims()[0].target === 'signup_start:' + sk.id, claims());
  check('the sweep says 1', r2 && r2.ticketed === 1, r2);
  check('the start row is not changed (still pending, no venue)', sk.outcome === 'pending' && sk.venue_id === null, sk);
  check('staff are told (the normal new-ticket email)', sent.length >= 1, sent.length);

  section('3. Idempotent: a second and third sweep make no second ticket');
  var r3 = await sweep(); var r3b = await sweep(NOW + 5 * H);
  check('still one ticket', tks().length === 1, tks().map(tTitle));
  check('still one claim', claims().length === 1, claims().length);
  check('the sweeps say 0', r3.ticketed === 0 && r3b.ticketed === 0, [r3, r3b]);

  section('4. Not yet, not any more, not a lead');
  world('1');
  start({ ageMin: 30 });                                       // 30 minutes: too young
  start({ ageMin: 59 });                                       // 59 minutes: too young
  start({ ageMin: 120, outcome: 'made', venue_id: sid(900) }); // finished
  start({ ageMin: 120, outcome: 'held_unlisted' });           // held for HQ: already a ticket
  start({ ageMin: 120, outcome: 'held_known' });
  start({ ageMin: 120, outcome: 'approved', venue_id: sid(901) });
  start({ ageMin: 120, outcome: 'refused' });
  start({ ageMin: 120, venue_id: sid(902) });                 // pending but a venue is set
  start({ created_at: iso(NOW - 14 * D - 60000) });           // just past 14 days
  start({ created_at: iso(NOW - 30 * D) });
  var r4 = await sweep();
  check('none of them makes a ticket', tks().length === 0 && r4.ticketed === 0, { t: tks().map(tTitle), r: r4 });
  check('and none is claimed', claims().length === 0, claims());
  world('1');
  var edge = start({ created_at: iso(NOW - 14 * D + 60000) }); // just inside 14 days
  var hr = start({ ageMin: 61 });                               // just past an hour
  await sweep();
  check('just inside 14 days and just past 1 hour: both ticketed', tks().length === 2, tks().map(tTitle));

  section('5. Test starts make no ticket');
  world('1');
  start({ mobile: '+61491570157' });                          // the outbox guard's test range (+61 491 57x)
  start({ email: 'qa@venue.example.invalid' });
  start({ email: 'sam@rocktrivia.example' });
  start({ email: 'owner@test.local' });
  start({ email: 'pat@example.com' });
  start({ email: 'pat@sub.example.org' });
  start({ email: 'pat@thing.test' });
  start({ venue: 'Test' });
  start({ venue: 'TEST VENUE' });
  start({ venue: 'test pub 3' });
  start({ venue: 'Demo' });
  start({ venue: 'qa 2' });
  var r5 = await sweep();
  check('none of the twelve test starts is ticketed', tks().length === 0, tks().map(tTitle));
  world('1');
  start({ venue: 'Test Match Hotel' });
  start({ venue: 'The Testing Room Bar' });
  start({ email: 'manager@example-hotel.com.au' });
  start({ venue: 'Demo Pub' });
  start({ venue: 'QA Club' });
  start({ venue: 'Demo Venue' });
  await sweep();
  check('a real "Test Match Hotel", "The Testing Room Bar", "Demo Pub", "QA Club", "Demo Venue" and an example-hotel.com.au email ARE ticketed', tks().length === 6, tks().map(tTitle));

  section('6. One person, many starts: only the newest, and none once they finished another way');
  world('1');
  var old1 = start({ mobile: '+61413000001', ageMin: 300, venue: 'Old Try Inn' });
  var new1 = start({ mobile: '+61413000001', ageMin: 120, venue: 'New Try Inn' });
  var e1 = start({ email: 'same@pub.com.au', ageMin: 300, venue: 'Email Old Inn' });
  var e2 = start({ email: 'same@pub.com.au', ageMin: 20, venue: 'Email New Inn' });   // the newer one is still young
  var f1 = start({ mobile: '+61413000002', ageMin: 300, venue: 'Finished Later Inn' });
  start({ mobile: '+61413000002', ageMin: 200, venue: 'Finished Later Inn', outcome: 'made', venue_id: sid(903) });
  var f2 = start({ email: 'held@pub.com.au', ageMin: 300, venue: 'Held Later Inn' });
  start({ email: 'held@pub.com.au', ageMin: 200, venue: 'Held Later Inn', outcome: 'held_known' });
  await sweep();
  check('only the newer of two starts on one mobile is ticketed', tks().length === 1 && tTitle(tks()[0]).indexOf('New Try Inn') >= 0, tks().map(tTitle));
  check('a start whose person started again (still under an hour) waits for that newer one', !tks().some(function (x) { return /Email (Old|New) Inn/.test(tTitle(x)); }), tks().map(tTitle));
  check('a start whose person finished (made) or was held on another start is not ticketed', !tks().some(function (x) { return /Later Inn/.test(tTitle(x)); }), tks().map(tTitle));
  await sweep(NOW + 2 * H);
  check('an hour on, the newer email start is ticketed once and the older stays quiet', tks().filter(function (x) { return /Email New Inn/.test(tTitle(x)); }).length === 1 && !tks().some(function (x) { return /Email Old Inn/.test(tTitle(x)); }), tks().map(tTitle));

  world('1');
  start({ mobile: '+61413000003', ageMin: 3 * 24 * 60, venue: 'First Venue Inn', outcome: 'made', venue_id: sid(904) });
  start({ mobile: '+61413000003', ageMin: 120, venue: 'Second Venue Inn' });
  start({ email: 'again@pub.com.au', ageMin: 3 * 24 * 60, venue: 'Same Again Inn', outcome: 'made', venue_id: sid(905) });
  start({ email: 'again@pub.com.au', ageMin: 120, venue: 'Same Again Inn' });
  start({ mobile: '+61413000004', ageMin: 3 * 24 * 60, venue: 'Held Before Inn', outcome: 'held_unlisted' });
  start({ mobile: '+61413000004', ageMin: 120, venue: 'Held Before Inn' });
  await sweep();
  check('an earlier account for ANOTHER venue does not stop a new venue\'s ticket (a second venue is a lead)', tks().filter(function (x) { return /Second Venue Inn/.test(tTitle(x)); }).length === 1, tks().map(tTitle));
  check('a venue the person already made, or that is held for HQ, on an earlier start is not ticketed again', !tks().some(function (x) { return /Same Again Inn|Held Before Inn/.test(tTitle(x)); }), tks().map(tTitle));

  section('7. A quick game start is a lead too (the door says so)');
  world('1');
  start({ email: '61412000111@phone.venueplay.com.au', mobile: '+61412000111', venue: 'Quick Pub', state: 'NSW', postcode: '2000' });
  await sweep();
  check('one ticket, Door: quick game', tks().length === 1 && /\nDoor: quick game\n/.test(tks()[0].message), tks().map(function (x) { return x.message; }));
  check('the placeholder email is not on it', allText(tks()[0]).indexOf('phone.venueplay') === -1, allText(tks()[0]));
  world('1');
  start({ sent: 3, venue: 'Thrice Inn' });
  await sweep();
  check('three codes reads "a code was requested 3 times (delivery is not recorded)"', /a code was requested 3 times \(delivery is not recorded\)/.test((tks()[0] || {}).message || ''), (tks()[0] || {}).message);
  check('no ticket ever says the code went or was delivered', !/code went|was delivered|went to their mobile/.test(tks().map(function (x) { return x.message; }).join(' ')), null);

  section('8. At most 10 a sweep, oldest first; the rest the next hour');
  world('1');
  for (var k = 0; k < 13; k++) start({ ageMin: 200 + (13 - k) * 10, venue: 'Cap Inn ' + (k + 1) });   // Cap Inn 1 is the oldest
  var r8 = await sweep();
  check('first sweep: 10 tickets', tks().length === 10 && r8.ticketed === 10, r8);
  check('...the ten oldest', tks().every(function (x) { var n = +/Cap Inn (\d+)/.exec(tTitle(x))[1]; return n <= 10; }), tks().map(tTitle));
  check('...and it says 3 are waiting', r8.waiting === 3, r8);
  var r8b = await sweep(NOW + H);
  check('next sweep: the other 3', tks().length === 13 && r8b.ticketed === 3, r8b);
  var r8c = await sweep(NOW + 2 * H);
  check('then nothing', tks().length === 13 && r8c.ticketed === 0, r8c);

  section('9. THE FIRST RUN on a plausible week: exactly 3 tickets');
  /* The rule: count = starts that are pending, have no venue, are 1 hour to 14 days old, are not test starts, are their
     person's newest start, and are not a venue that person took further on another start; at most 10. Here: St Kilda, the newer of a pair,
     one quick game = 3. */
  world('1');
  start({ venue: 'St Kilda Sports Club', postcode: '3182', state: 'VIC', created_at: '2026-12-20T05:10:00.000Z', mobile: '+61412345678' });
  start({ ageMin: 3 * 24 * 60, outcome: 'made', venue_id: sid(910), venue: 'Made Hotel' });
  start({ ageMin: 4 * 24 * 60, outcome: 'held_unlisted', venue: 'Held Hotel' });
  start({ ageMin: 30, venue: 'Young Hotel' });
  start({ created_at: iso(NOW - 15 * D), venue: 'Ancient Hotel' });
  start({ mobile: '+61491570157', venue: 'Rig Hotel' });
  start({ email: 'x@venue.example.invalid', venue: 'Guard Hotel' });
  start({ venue: 'Test Venue' });
  start({ mobile: '+61413999001', ageMin: 6 * 60, venue: 'Retry Hotel' });
  start({ mobile: '+61413999001', ageMin: 5 * 60, venue: 'Retry Hotel' });
  start({ mobile: '+61413999002', ageMin: 6 * 60, venue: 'Came Back Hotel' });
  start({ mobile: '+61413999002', ageMin: 5 * 60, venue: 'Came Back Hotel', outcome: 'made', venue_id: sid(911) });
  start({ email: '61412000222@phone.venueplay.com.au', mobile: '+61412000222', ageMin: 3 * 60, venue: 'Quick Hotel' });
  var r9 = await sweep();
  check('exactly 3 tickets', tks().length === 3 && r9.ticketed === 3, tks().map(tTitle));
  check('St Kilda, Retry Hotel and Quick Hotel', ['St Kilda Sports Club', 'Retry Hotel', 'Quick Hotel'].every(function (v) { return tks().filter(function (x) { return tTitle(x).indexOf(v) >= 0; }).length === 1; }), tks().map(tTitle));

  section('10. The database not ready or not answering: nothing made, a log line, no throw');
  world('1'); start({}); STARTS_MISSING = true;
  var r10, threw = null;
  try { r10 = await sweep(); } catch (e) { threw = e; }
  check('vp_signup_starts missing (404): no throw, no ticket, no claim', !threw && tks().length === 0 && claims().length === 0, String(threw));
  check('...and a log line says so', LOGS.some(function (l) { return /\[unfinished sign-up\]/.test(l) && /not readable/.test(l); }), LOGS);
  world('1'); start({}); FAIL['vp_signup_starts:GET'] = 9;
  threw = null; try { await sweep(); } catch (e) { threw = e; }
  check('vp_signup_starts 503: no throw, no ticket', !threw && tks().length === 0, String(threw));
  world('1'); start({}); AUDIT_READ_DOWN = true;
  threw = null; try { await sweep(); } catch (e) { threw = e; }
  check('the once (audit) read refused: NO ticket (never one without its once), no throw, a log', !threw && tks().length === 0 && LOGS.some(function (l) { return /\[unfinished sign-up\]/.test(l); }), { t: tks().length, logs: LOGS });
  var r10c = await sweep();
  check('...and every hour after while it stays down: still none (no spam)', tks().length === 0, tks().length);
  AUDIT_READ_DOWN = false;
  await sweep();
  check('...and once it answers, the one ticket', tks().length === 1, tks().length);
  world('1'); start({}); AUDIT_WRITE_DOWN = true;
  threw = null; try { await sweep(); } catch (e) { threw = e; }
  check('the claim cannot be written: NO ticket, no throw', !threw && tks().length === 0, String(threw));
  AUDIT_WRITE_DOWN = false; await sweep();
  check('...and the next hour, the one ticket', tks().length === 1, tks().length);

  section('11. A ticket the database REFUSES (4xx) gives its claim back; one it may have written (5xx) keeps it (review r2 S1)');
  world('1'); start({ venue: 'Refused Inn', created_at: iso(Date.now() - 2 * H) }); TICKET_400 = true;
  threw = null; try { await sweep(Date.now()); } catch (e) { threw = e; }
  check('a refused ticket (400): no ticket, no throw', !threw && tks().length === 0, String(threw));
  check('...the claim is taken back (nothing was written)', claims().length === 0, claims());
  check('...a log line says it was refused', LOGS.some(function (l) { return /\[unfinished sign-up\] ticket refused, our claim is taken back/.test(l); }), LOGS);
  await sweep(Date.now() + H);
  check('...the next hour: one ticket, one claim', tks().length === 1 && claims().length === 1, { t: tks().length, c: claims().length });
  /* These two run on the real clock: the claim's created_at is the fake database's own now(). */
  world('1'); start({ venue: 'Blip Inn', created_at: iso(Date.now() - 2 * H) }); FAIL['vp_help_tickets:POST'] = 1;
  threw = null; try { await sweep(Date.now()); } catch (e) { threw = e; }
  check('a 503 on the ticket: no ticket, no throw', !threw && tks().length === 0, String(threw));
  check('...the claim STAYS (the ticket may have been written)', claims().length === 1 && claims()[0].detail.state === 'claimed', claims());
  check('...a log line says the ticket table settles it', LOGS.some(function (l) { return /\[unfinished sign-up\] ticket not confirmed, the claim stays/.test(l); }), LOGS);
  await sweep(Date.now() + H);
  check('...the next hour (claim in flight): still none', tks().length === 0, tks().length);
  await sweep(Date.now() + 3 * H);
  check('...past 2 hours, no ticket in the table: the claim is cleared and ONE ticket made', tks().length === 1 && claims().length === 1 && claims()[0].detail.state === 'ticketed', { t: tks().length, c: claims() });
  world('1'); start({ venue: 'Lost Reply Inn', created_at: iso(Date.now() - 2 * H) }); TICKET_LOST = true;
  await sweep(Date.now());
  check('the ticket WRITTEN but its reply lost: one ticket in the table, the claim stays', tks().length === 1 && claims().length === 1 && claims()[0].detail.state === 'claimed', { t: tks().length, c: claims() });
  await sweep(Date.now() + H);
  check('...the next hour: still ONE ticket (review r2 probe P1 made two)', tks().length === 1, tks().length);
  await sweep(Date.now() + 3 * H);
  check('...past 2 hours the ticket table settles it: ONE ticket, the claim ticketed', tks().length === 1 && claims().length === 1 && claims()[0].detail.state === 'ticketed', { t: tks().length, c: claims() });

  section('12. Two sweeps at once: one ticket');
  world('1'); start({ venue: 'Twin Inn' });
  await Promise.all([sweep(), sweep()]);
  check('one ticket for the start', tks().length === 1, tks().map(tTitle));

  section('13. In the hourly trigger, in its own try: a throw in it never stops the sweeps after it');
  var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var sch = SRC.slice(SRC.indexOf('  async scheduled(event, env, ctx) {'), SRC.indexOf('\n  },\n};', SRC.indexOf('  async scheduled(event, env, ctx) {')));
  check('scheduled() calls the sweep in its own try', /\n    try \{ await vpsUnfinishedSweep\(env, Date\.now\(\)\); \} catch \(e19\) \{/.test(sch), sch.slice(-600));
  check('...before the signup pack give-up', sch.indexOf('vpsUnfinishedSweep(') >= 0 && sch.indexOf('vpsUnfinishedSweep(') < sch.indexOf('vpaSignupPackGiveUpSweep('), null);
  world('1'); ENV.VPA_SIGNUP_PACK = '1';
  var realSweep = vpsUnfinishedSweep, called = 0;
  vpsUnfinishedSweep = function () { called++; throw new Error('boom inside the unfinished sweep'); };
  threw = null; try { await _d.scheduled({}, ENV, { waitUntil: function () {} }); } catch (e) { threw = e; }
  vpsUnfinishedSweep = realSweep;
  check('the trigger ran the throwing sweep and did not throw', called === 1 && !threw, { called: called, threw: String(threw) });
  check('...and the signup pack give-up after it still ran', URLS.some(function (x) { return /^PATCH .*\/rest\/v1\/vp_signup_pack_queue\?/.test(x); }), URLS.filter(function (x) { return /signup_pack/.test(x); }));
  world('1'); start({ venue: 'Hourly Inn', created_at: iso(Date.now() - 2 * H) });
  await _d.scheduled({}, ENV, { waitUntil: function () {} });
  check('the real trigger, switch on: the start is ticketed', tks().filter(function (x) { return /Hourly Inn/.test(tTitle(x)); }).length === 1, tks().map(tTitle));
  world(false); start({ venue: 'Dark Inn', created_at: iso(Date.now() - 2 * H) });
  await _d.scheduled({}, ENV, { waitUntil: function () {} });
  check('the real trigger, switch off: nothing', !tks().some(function (x) { return /Dark Inn/.test(tTitle(x)); }), tks().map(tTitle));

  section('14. Review M1: the earliest-claim read failing once gives our claim back; the next hour makes the ticket');
  world('1'); start({ venue: 'Blip Read Inn' }); FIRST_READ_DOWN = 1;
  threw = null; try { await sweep(); } catch (e) { threw = e; }
  check('no ticket, no throw, and NO claim left behind', !threw && tks().length === 0 && claims().length === 0, { t: tks().length, c: claims() });
  check('the log says our claim was taken back', LOGS.some(function (l) { return /\[unfinished sign-up\] ticket not made, our claim is taken back/.test(l); }), LOGS);
  await sweep(NOW + H);
  check('the next hour: one ticket, one claim', tks().length === 1 && claims().length === 1, { t: tks().length, c: claims().length });

  section('15. Review S1: a claim the Worker left behind (claimed, no ticket) is settled by the ticket table');
  world('1'); var st1 = start({ venue: 'Stranded Inn' });
  DB.vp_admin_audit.push({ id: 'old-claim-1', action: 'signup_unfinished_ticket', target: 'signup_start:' + st1.id, detail: { state: 'claimed' }, created_at: iso(NOW - 3 * H) });
  await sweep();
  check('a claim 3 hours old with no ticket: the ticket is made once', tks().length === 1 && /Stranded Inn/.test(tTitle(tks()[0])), tks().map(tTitle));
  check('...the old claim is gone and ours says ticketed with the number', claims().length === 1 && claims()[0].id !== 'old-claim-1' && claims()[0].detail.state === 'ticketed' && claims()[0].detail.ticket_no === tks()[0].ticket_no, claims());
  await sweep(NOW + H);
  check('...and no second ticket after', tks().length === 1, tks().length);
  world('1'); var st2 = start({ venue: 'Made Before Inn' });
  DB.vp_help_tickets.push({ id: 'tk-old', ticket_no: 4321, raised_by: 'automatic (unfinished sign-up)', subject: 'Started sign-up, did not finish: Made Before Inn, QLD', message: 'x\nSign-up start: ' + st2.id + ' (an HQ owner or accounts login can look the contact up)' });
  DB.vp_admin_audit.push({ id: 'old-claim-2', action: 'signup_unfinished_ticket', target: 'signup_start:' + st2.id, detail: { state: 'claimed' }, created_at: iso(NOW - 3 * H) });
  await sweep();
  check('a claim 3 hours old WITH its ticket: no second ticket', tks().length === 1, tks().map(tTitle));
  check('...and the claim is marked ticketed with that number', claims().length === 1 && claims()[0].detail.state === 'ticketed' && claims()[0].detail.ticket_no === 4321, claims());
  world('1'); var st3 = start({ venue: 'In Flight Inn' });
  DB.vp_admin_audit.push({ id: 'new-claim-3', action: 'signup_unfinished_ticket', target: 'signup_start:' + st3.id, detail: { state: 'claimed' }, created_at: iso(NOW - 30 * 60000) });
  await sweep();
  check('a claim 30 minutes old (another sweep at work): left alone, no ticket', tks().length === 0 && claims().length === 1 && claims()[0].id === 'new-claim-3', { t: tks().length, c: claims() });
  world('1'); var st4 = start({ venue: 'Patch Fail Inn', created_at: iso(Date.now() - 2 * H) }); FAIL['vp_admin_audit:PATCH'] = 1;
  await sweep(Date.now());
  check('the ticketed mark failing to write: one ticket, the claim still claimed', tks().length === 1 && claims().length === 1 && claims()[0].detail.state === 'claimed', claims());
  await sweep(Date.now() + 3 * H);
  check('...3 hours on, the ticket table settles it: still ONE ticket, the claim now ticketed', tks().length === 1 && claims().length === 1 && claims()[0].detail.state === 'ticketed', { t: tks().length, c: claims() });

  section('16. Review S2: the sweep that loses the race takes its own claim back');
  world('1'); start({ venue: 'Rival Inn' }); RIVAL = true;
  await sweep();
  check('the rival (earlier) claim wins: we make no ticket', tks().length === 0, tks().map(tTitle));
  check('...and only the rival claim is left (ours is gone)', claims().length === 1 && claims()[0].id === 'rival-0001', claims());

  section('17. Review S3: the same venue is the same name AND postcode');
  world('1');
  start({ mobile: '+61413000777', ageMin: 3 * 24 * 60, venue: 'Royal Hotel', postcode: '4000', outcome: 'made', venue_id: sid(920) });
  start({ mobile: '+61413000777', ageMin: 120, venue: 'Royal Hotel', postcode: '2000', state: 'NSW' });
  start({ mobile: '+61413000778', ageMin: 3 * 24 * 60, venue: 'Grand Hotel', postcode: '4000', outcome: 'made', venue_id: sid(921) });
  start({ mobile: '+61413000778', ageMin: 120, venue: 'The Grand Hotel', postcode: '4000' });
  await sweep();
  check('Royal Hotel 2000 after an account for Royal Hotel 4000: ticketed (another pub of the same name)', tks().filter(function (x) { return tTitle(x) === 'Started sign-up, did not finish: Royal Hotel, NSW'; }).length === 1, tks().map(tTitle));
  check('"The Grand Hotel" 4000 after an account for "Grand Hotel" 4000: the same venue, not ticketed', !tks().some(function (x) { return /Grand Hotel/.test(tTitle(x)); }), tks().map(tTitle));

  section('18. Review S4: the newest start names the person\'s other unfinished venues');
  world('1');
  start({ mobile: '+61413000880', ageMin: 300, venue: 'Alpha Tavern', postcode: '3000', state: 'VIC' });
  start({ mobile: '+61413000880', ageMin: 280, venue: 'Alpha Tavern', postcode: '3000', state: 'VIC' });   // a retry of Alpha
  start({ mobile: '+61413000880', ageMin: 120, venue: 'Bravo Tavern', postcode: '4220' });
  await sweep();
  check('one ticket, for Bravo (the newest)', tks().length === 1 && tTitle(tks()[0]) === 'Started sign-up, did not finish: Bravo Tavern, QLD', tks().map(tTitle));
  check('...naming Alpha once: "Also started: Alpha Tavern, VIC"', ((tks()[0] || {}).message || '').split('\n').filter(function (l) { return l === 'Also started: Alpha Tavern, VIC'; }).length === 1, (tks()[0] || {}).message);
  check('...on its own line after the door', /\nDoor: free start\nAlso started: Alpha Tavern, VIC\n\nNothing has been sent/.test((tks()[0] || {}).message || ''), (tks()[0] || {}).message);
  world('1');
  start({ mobile: '+61413000881', ageMin: 300, venue: 'Bravo Tavern', postcode: '4220' });
  start({ mobile: '+61413000881', ageMin: 120, venue: 'Bravo Tavern', postcode: '4220' });
  start({ mobile: '+61413000881', ageMin: 200, venue: 'Charlie Inn', postcode: '4000', outcome: 'made', venue_id: sid(922) });
  await sweep();
  check('a retry of the same venue, or a venue that was made, is not "Also started"', tks().length === 1 && !/Also started/.test(tks()[0].message), (tks()[0] || {}).message);

  section('19. Review S5: a person coming back to the same venue is not ticketed twice');
  world('1');
  var ag1 = start({ mobile: '+61413000990', venue: 'Again Inn', created_at: iso(NOW - 5 * H) });
  await sweep();
  check('the first start is ticketed', tks().length === 1, tks().map(tTitle));
  start({ mobile: '+61413000990', venue: 'Again Inn', created_at: iso(NOW - 2 * H) });
  await sweep(NOW + H);
  check('a later start for the same venue (not finished either): no second ticket', tks().length === 1, tks().map(tTitle));
  start({ mobile: '+61413000990', venue: 'Other Again Inn', postcode: '4101', created_at: iso(NOW) });
  await sweep(NOW + 2 * H);
  check('...but a NEW venue from that person is ticketed', tks().length === 2 && /Other Again Inn/.test(tTitle(tks()[1])), tks().map(tTitle));

  section('20. Review S6: a start that had no Cloudflare yes (ip_key unv|) makes no ticket');
  world('1');
  start({ venue: 'Bot One Inn', ip_key: 'unv|abc' });
  start({ venue: 'Bot Two Inn', ip_key: 'unv|' });
  start({ venue: 'Human Inn', ip_key: 'abc123' });
  start({ venue: 'No Key Inn', ip_key: null });
  await sweep();
  check('only the two verified starts are ticketed', tks().length === 2 && tks().every(function (x) { return /Human Inn|No Key Inn/.test(tTitle(x)); }), tks().map(tTitle));
  check('...and the read asks the database to leave the unverified out', URLS.some(function (x) { return /vp_signup_starts\?and=/.test(x) && x.indexOf('or=(ip_key.is.null,ip_key.not.like.unv%7C*)') >= 0; }), URLS.filter(function (x) { return /signup_starts\?and/.test(x); }));
  world('1');
  start({ mobile: '+61413000991', ageMin: 300, venue: 'Bot Alpha Inn', ip_key: 'unv|x' });
  start({ mobile: '+61413000991', ageMin: 120, venue: 'Real Bravo Inn' });
  await sweep();
  check('an unverified start is not named "Also started" either', tks().length === 1 && !/Also started/.test(tks()[0].message), (tks()[0] || {}).message);

  section('21. Review S7: more than one page of starts in the window: the oldest UNCLAIMED is still reached');
  world('1');
  for (var j = 0; j < 1150; j++) {
    var old = start({ venue: 'Done Inn ' + j, created_at: iso(NOW - 10 * D + j * 60000) });
    DB.vp_admin_audit.push({ id: 'done-' + j, action: 'signup_unfinished_ticket', target: 'signup_start:' + old.id, detail: { state: 'ticketed', ticket_no: 5000 + j }, created_at: iso(NOW - 9 * D) });
  }
  start({ venue: 'Page Two Inn', created_at: iso(NOW - 3 * H) });
  var r21 = await sweep();
  check('1,150 ticketed starts first, then a new one: the new one is ticketed', tks().length === 1 && /Page Two Inn/.test(tTitle(tks()[0])), { t: tks().map(tTitle), r: r21 });

  section('22. Review N3: every read the sweep makes gives up after ' + 8 + ' seconds');
  world('1'); start({ venue: 'Clock Inn', mobile: '+61413000992' }); start({ mobile: '+61413000992', venue: 'Clock Inn', ageMin: 300 });
  await sweep();
  var sweepReads = SIGS.filter(function (x) { return /vp_signup_starts|signup_unfinished_ticket|raised_by=/.test(x.u); });
  check('the sweep read several times, and every read asked for an 8 second deadline', sweepReads.length >= 4 && sweepReads.every(function (x) { return x.wait === 8000; }), sweepReads);

  section('23. Review M2: POST /admin/signup-start-contact: the contact for ONE unfinished start, owner or accounts only, audited');
  var OWN = 'a0000000-0000-4000-8000-000000009001', ACC = 'a0000000-0000-4000-8000-000000009002', STF = 'a0000000-0000-4000-8000-000000009003', NOBODY = 'a0000000-0000-4000-8000-000000009004';
  function adminWorld() { world('1'); DB.vp_platform_admins = [{ auth_user_id: OWN, label: 'Dean', role: 'owner' }, { auth_user_id: ACC, label: 'Accounts', role: 'accounts' }, { auth_user_id: STF, label: 'Helper', role: 'staff' }]; }
  function rq(body, who) { var h = { authorization: who ? 'Bearer ' + who : null }, txt = JSON.stringify(body);
    return { method: 'POST', url: 'https://venueplay-api.example/admin/signup-start-contact', headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
      text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } }; }
  async function look(body, who) { var res = await _d.fetch(rq(body, who), ENV); var b = null; try { b = JSON.parse(res.body); } catch (e) { b = res.body; } return { status: res.status, body: b || {} }; }
  function views() { return DB.vp_admin_audit.filter(function (a) { return a.action === 'signup_start_contact_viewed'; }); }
  adminWorld();
  function ticketedClaim(id, state) { DB.vp_admin_audit.push({ id: 'tc-' + id, action: 'signup_unfinished_ticket', target: 'signup_start:' + id, detail: { state: state || 'ticketed', ticket_no: 1201 }, created_at: iso(NOW - H) }); }
  var cs = start({ venue: 'St Kilda Sports Club', postcode: '3182', state: 'VIC', mobile: '+61412345678', email: 'manager@stkildasports.com.au', name: 'Jo Manager', sent: 1, attempts: 2, created_at: '2026-12-20T05:10:00.000Z' });
  ticketedClaim(cs.id);
  var c1 = await look({ start_id: cs.id }, OWN);
  check('an owner gets 200 with the full mobile, the email and the name', c1.status === 200 && c1.body.ok === true && /412.?345.?678/.test(String(c1.body.start.mobile)) && c1.body.start.email === 'manager@stkildasports.com.au' && c1.body.start.contact_name === 'Jo Manager', c1);
  check('...and the venue, postcode, state, when, codes requested and tries', c1.body.start && c1.body.start.venue_name === 'St Kilda Sports Club' && c1.body.start.postcode === '3182' && c1.body.start.au_state === 'VIC' &&
    c1.body.start.created_at === '2026-12-20T05:10:00.000Z' && c1.body.start.code_sent_count === 1 && c1.body.start.attempts === 2 && c1.body.start.door === 'free start', c1.body.start);
  check('...and says who opened it (viewed_by, for the page note)', c1.body.viewed_by === 'Dean', c1.body.viewed_by);
  check('...never the code hash', JSON.stringify(c1.body).indexOf(cs.code_hash) === -1 && !('code_hash' in (c1.body.start || {})), c1.body);
  check('...and one audit row: signup_start_contact_viewed, target signup_start:<id>, who', views().length === 1 && views()[0].target === 'signup_start:' + cs.id && views()[0].actor_admin === OWN && views()[0].actor_label === 'Dean', views());
  var c2 = await look({ start_id: cs.id }, ACC);
  check('an accounts login gets it too (and a second audit row)', c2.status === 200 && views().length === 2 && views()[1].actor_admin === ACC, { s: c2.status, v: views().length });
  var c3 = await look({ start_id: cs.id }, STF);
  check('a staff (help desk) login is refused, 403, nothing shown, no audit row', c3.status === 403 && !c3.body.start && views().length === 2, c3);
  var c4 = await look({ start_id: cs.id }, NOBODY);
  check('a login that is not HQ is refused, 403', c4.status === 403 && !c4.body.start, c4);
  var c5 = await look({ start_id: cs.id }, null);
  check('no login: 401', c5.status === 401 && !c5.body.start, c5);
  var c6 = await look({ start_id: sid(99999) }, OWN);
  check('an unknown id: 404', c6.status === 404 && !c6.body.start, c6);
  var c6b = await look({ start_id: 'not-a-uuid' }, OWN);
  check('a malformed id: 404', c6b.status === 404 && !c6b.body.start, c6b);
  var heldS = start({ outcome: 'held_unlisted', venue: 'Held Inn' }), madeS = start({ outcome: 'made', venue_id: sid(930), venue: 'Made Inn' });
  ticketedClaim(heldS.id); ticketedClaim(madeS.id);   // ticketed while pending, then they finished: no longer this route's
  var c7 = await look({ start_id: heldS.id }, OWN), c8 = await look({ start_id: madeS.id }, OWN);
  check('a held start and a made start (ticketed earlier, then they went on): 404 (not unfinished)', c7.status === 404 && c8.status === 404 && !c7.body.start && !c8.body.start, [c7, c8]);
  check('...and no audit row for any refused look', views().length === 2, views().length);
  var qs = start({ email: '61412000111@phone.venueplay.com.au', mobile: '+61412000111', venue: 'Quick Pub' });
  ticketedClaim(qs.id);
  var c9 = await look({ start_id: qs.id }, OWN);
  check('a quick game start: the placeholder email is never handed out (email null), door quick game', c9.status === 200 && c9.body.start.email === null && c9.body.start.door === 'quick game', c9.body);
  CONTACT_AUDIT_DOWN = true;
  var c10 = await look({ start_id: cs.id }, OWN);
  check('the look cannot be written down: 503 and NOTHING shown', c10.status === 503 && !c10.body.start && JSON.stringify(c10.body).indexOf('345') === -1, c10);
  CONTACT_AUDIT_DOWN = false; FAIL['vp_signup_starts:GET'] = 1;
  var c11 = await look({ start_id: cs.id }, OWN);
  check('the start cannot be read: 503, never "not here"', c11.status === 503 && !c11.body.start, c11);


  section('24. Review r2 S3 and N4: the contact route answers only for a start the sweep TICKETED, and only a string id');
  adminWorld();
  var n1 = start({ venue: 'No Ticket Inn' }), n2 = start({ venue: 'Claimed Only Inn' }), n3 = start({ venue: 'Test Venue' }), n4 = start({ venue: 'Bot Door Inn', ip_key: 'unv|z' });
  var n5 = start({ venue: 'Fresh Inn', ageMin: 10 }), n6 = start({ venue: 'Old Inn', created_at: iso(NOW - 40 * D) }), okS = start({ venue: 'Ticketed Inn' });
  ticketedClaim(n2.id, 'claimed'); ticketedClaim(okS.id);
  var looks = [];
  for (var q = 0; q < 6; q++) looks.push(await look({ start_id: [n1, n2, n3, n4, n5, n6][q].id }, OWN));
  check('no claim, a claim not yet ticketed, a test start, an unverified start, a 10 minute and a 40 day old start: all 404, nothing shown',
    looks.every(function (x) { return x.status === 404 && !x.body.start; }), looks.map(function (x) { return x.status; }));
  check('...and no look is written down for any of them', views().length === 0, views().length);
  var okL = await look({ start_id: okS.id }, OWN);
  check('the ticketed one: 200', okL.status === 200 && okL.body.start && okL.body.start.venue_name === 'Ticketed Inn', okL);
  AUDIT_READ_DOWN = true;
  var dn = await look({ start_id: okS.id }, OWN);
  AUDIT_READ_DOWN = false;
  check('the ticket mark cannot be read: 503, nothing shown', dn.status === 503 && !dn.body.start, dn);
  var arr = await look({ start_id: [okS.id] }, OWN), num = await look({ start_id: 12345 }, OWN), obj = await look({ start_id: { id: okS.id } }, OWN);
  check('a list, a number or an object as start_id: 404, nothing shown (review r2 N4)', arr.status === 404 && num.status === 404 && obj.status === 404 && !arr.body.start, [arr.status, num.status, obj.status]);

  section('25. Review r2 S2: only a newer start that can itself be ticketed hides an older one');
  world('1');
  start({ mobile: '+61413001001', ageMin: 300, venue: 'Retry Arms' });
  start({ mobile: '+61413001001', ageMin: 120, venue: 'Retry Arms', ip_key: 'unv|q' });
  await sweep();
  check('a verified start, then a retry through the unverified door: the verified one IS ticketed (probe P2 gave 0)', tks().filter(function (x) { return /Retry Arms/.test(tTitle(x)); }).length === 1, tks().map(tTitle));
  world('1');
  start({ mobile: '+61413001002', ageMin: 600, venue: 'Venue A', postcode: '4000' });
  start({ mobile: '+61413001002', ageMin: 120, venue: 'Venue B', postcode: '4001', outcome: 'made', venue_id: sid(940) });
  await sweep();
  check('an unfinished Venue A, then Venue B made later: A IS ticketed (a second venue is a lead; probe P3 gave 0)', tks().filter(function (x) { return /Venue A/.test(tTitle(x)); }).length === 1, tks().map(tTitle));
  world('1');
  start({ mobile: '+61413001003', ageMin: 600, venue: 'Real Arms' });
  start({ mobile: '+61413001003', ageMin: 120, venue: 'Test' });
  start({ email: 'same3@pub.com.au', ageMin: 600, venue: 'Email Arms' });
  start({ email: 'same3@pub.com.au', ageMin: 120, venue: 'Email Arms Too', outcome: 'refused' });
  await sweep();
  check('a newer test start, or a newer start that was refused, does not hide the older real one', ['Real Arms', 'Email Arms, QLD'].every(function (v) { return tks().filter(function (x) { return tTitle(x).indexOf(v) >= 0; }).length === 1; }), tks().map(tTitle));
  world('1');
  start({ mobile: '+61413001004', ageMin: 600, venue: 'Same Arms' });
  start({ mobile: '+61413001004', ageMin: 120, venue: 'Same Arms', outcome: 'made', venue_id: sid(941) });
  await sweep();
  check('...but a newer start that went on for the SAME venue still stops it', tks().length === 0, tks().map(tTitle));

  section('26. Review r2 N2: a venue that already has its own ticket is not "Also started" again');
  world('1');
  var al = start({ mobile: '+61413001005', ageMin: 600, venue: 'Alpha Tavern', state: 'VIC', postcode: '3000' });
  DB.vp_admin_audit.push({ id: 'al-1', action: 'signup_unfinished_ticket', target: 'signup_start:' + al.id, detail: { state: 'ticketed', ticket_no: 777 }, created_at: iso(NOW - 8 * H) });
  start({ mobile: '+61413001005', ageMin: 400, venue: 'Alpha Tavern', state: 'VIC', postcode: '3000' });
  start({ mobile: '+61413001005', ageMin: 120, venue: 'Bravo Tavern', postcode: '4220' });
  await sweep();
  check('Bravo is ticketed and does not name Alpha (Alpha has its own ticket, retries included)', tks().length === 1 && /Bravo Tavern/.test(tTitle(tks()[0])) && !/Also started/.test(tks()[0].message), tks().map(function (x) { return x.message; }));

}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
