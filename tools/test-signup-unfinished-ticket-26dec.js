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
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-signup-unfinished-ticket-26dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
load('tools/rig-billing-worker.js');
var __rnd = 7;   // the ticket's reply token needs getRandomValues (jsc has no crypto)
if (typeof crypto === 'undefined') crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
var LOGS = [];
console.log = function () { LOGS.push([].slice.call(arguments).join(' ')); };

/* Fault switches on top of the rig's fake PostgREST. */
var STARTS_MISSING = false, AUDIT_READ_DOWN = false, AUDIT_WRITE_DOWN = false, URLS = [];
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  URLS.push(method + ' ' + u);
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
  DB = {}; sent.length = 0; FAIL = {}; LOGS = []; URLS = [];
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
    attempts: 0, venue_id: o.venue_id || null, verified_at: null };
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
    'Someone started a venueplay sign-up and did not finish it: the text code went to their mobile (1 time) and was never typed in, so no account was made. Nobody has been in touch with them yet.',
    '',
    'Venue: St Kilda Sports Club',
    'State: VIC',
    'Postcode: 3182',
    'Mobile ending: 678 (last 3 digits only)',
    'Started: Sun 20 Dec 2026, 3:10 pm Brisbane (05:10 UTC)',
    'Door: free start',
    '',
    'Nothing has been sent to them. Their full details are on the sign-up start below.',
    'Sign-up start: ' + sk.id ].join('\n');
  check('the message, word for word', t.message === want, t.message);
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
  start({ venue: 'Demo Venue' });
  var r5 = await sweep();
  check('none of the eleven test starts is ticketed', tks().length === 0, tks().map(tTitle));
  world('1');
  start({ venue: 'Test Match Hotel' });
  start({ venue: 'The Testing Room Bar' });
  start({ email: 'manager@example-hotel.com.au' });
  await sweep();
  check('a real "Test Match Hotel", "The Testing Room Bar" and an example-hotel.com.au email ARE ticketed', tks().length === 3, tks().map(tTitle));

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
  check('three codes sent reads "(3 times)"', /\(3 times\)/.test((tks()[0] || {}).message || ''), (tks()[0] || {}).message);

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

  section('11. A ticket that fails gives its claim back; the next hour makes it once');
  world('1'); start({ venue: 'Blip Inn' }); FAIL['vp_help_tickets:POST'] = 1;
  threw = null; try { await sweep(); } catch (e) { threw = e; }
  check('no ticket, no throw', !threw && tks().length === 0, String(threw));
  check('the claim is taken back', claims().length === 0, claims());
  check('a log line says the ticket was not made', LOGS.some(function (l) { return /\[unfinished sign-up\] ticket not made/.test(l); }), LOGS);
  await sweep(NOW + H);
  check('the next hour: one ticket, one claim', tks().length === 1 && claims().length === 1, { t: tks().length, c: claims().length });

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
}
suite().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
