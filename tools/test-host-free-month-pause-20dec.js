/* A HOST WHOSE FIRST MONTH ENDS WITH NO CARD IS PAUSED LIKE A VENUE, WITH THE REMINDER FIRST (Dean's yes, 20 Dec 2026, Jobs row 860;
   builds/host-journey-audit-17dec.md gap 2). RUN AND NOT WORD-SEARCHED (except where said).

   The venue's rule, mirrored (vpaProspectReminderSweep): a venue whose first month ends with no card is paused ON TIME (the hour
   its month is over, at any hour: the pause sends nothing), and NEVER PAUSED UNWARNED: a venue that had no reminder on record is
   held for HQ with one urgent ticket (vpaPauseHeldForHq) and pauses at the next hourly check after HQ closes it.
   For a host the reminder is the first-month note (vphFreeMonthNoteSweep, host_free_month_note_sent on its trail).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL vphFreeMonthPauseSweep on a fake clock, against the rig's
   fake database. Nothing is sent or charged anywhere.

     A. THE SWITCH: VPH_FREE_MONTH_PAUSE exactly '1', only while hosts pay by card (VPH_HOST_CARD 'charge', inside VPH_HOST_PLAN)
     B. WHEN: from 3am (section K) on the first day after the host's first CARD bill day + VPH_LATE_DAYS (the day our own first-month note gives
        them to add a card, vphCardFrom), and only with a hand bill SENT and past its due date (section J)
     C. REMINDER FIRST: warned = paused; never warned = held for HQ (one urgent ticket), paused once HQ closes it
     D. WHO: Live, switched on, no card, an active venue, a plan start on the trail, an overdue hand bill; once ever
     E. FAILS CLOSED: a read or ticket that fails pauses nobody
     F. A CARD LIFTS IT: vphFreeMonthUnpause, called when the host's card is saved; never a card-failure or HQ pause
     G. NOTHING CHARGED, NOTHING SENT TO THE HOST
     J. AUDIT A11-M1 (28 Dec 2026, builds/audit-28dec/A11-billing-r1.md): this suite used to say a host is paused 3 days after
        its first month for having no card. Terms 12.4 bills a host with no card by invoice, 12.10 pauses only for a bill not
        paid by its due date, and our own note says nothing is charged to a card before 14 February.
     H. REVIEW r1 (21 Dec 2026, builds/full-audit-20dec/review-dean-yes-r1.md): M1 the hand-bill window, S1 the pause row
        claimed before the PATCH and voided truthfully when the PATCH fails, S2 one ticket even when its trail row will not
        write, NOTE-1 the switch honoured on the card path too, NOTE-2 only hosts with no card are read
     I. REVIEW r2 (21 Dec 2026, builds/full-audit-20dec/review-host-free-month-pause-r2.md): M2 only a first-month note sent
        in the CARD wording (its claim row's detail.wording 'card', written at send time) is the warning; a note in the hand
        wording ("We send each month's bill") or from before the marker is not, so that host is held for HQ. S3 a host's
        card lifts this pause whatever the switch (the switch gates the pause only). The reviewer's held break tests.

     K. THE VENUES' OWN CLOCK (28 Dec 2026, review of A11-M2, S1): the day was Brisbane's, so a WA host was paused at 10pm
        Perth, mid-game. Now from 3am on the clock of whichever of its active venues is furthest behind.

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-host-free-month-pause-20dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

load('tools/rig-billing-worker.js');
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
/* A stand-in hash for the unsubscribe link (the first-month note, section I), as host-free-month-reminder-17dec.test.js. */
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var LOG = [], DOWN = {}, FAILPOST = {}, FAILPATCH = {}, NOOPPATCH = {};
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && FAILPOST[t] && method === 'POST') return RS(503, 'down');
  if (t && FAILPATCH[t] && method === 'PATCH') return RS(503, 'down');
  if (t && NOOPPATCH[t] && method === 'PATCH') return RS(200, []);   // the row changed under it: PostgREST moves nothing
  if (t === 'vp_host_events' && method === 'POST') { var oe = JSON.parse(opts.body); if (!oe.at) oe.at = new Date(Date.now()).toISOString(); opts = Object.assign({}, opts, { body: JSON.stringify(oe) }); }
  /* PostgREST answers a PATCH with Prefer return=representation with the rows it changed; the rig answers 204, so the rows
     are found first and read back after. */
  if (method === 'PATCH' && /return=representation/.test(((opts && opts.headers) || {}).Prefer || '')) {
    var before = null;
    return rigFetch(u + '&select=id', { method: 'GET', headers: {} }).then(function (r) { return r.json(); }).then(function (rows) {
      before = (rows || []).map(function (x) { return x.id; });
      return rigFetch(url, opts);
    }).then(function () { return RS(200, DB[t].filter(function (x) { return before.indexOf(x.id) >= 0; })); });
  }
  return rigFetch(url, opts);
};

function U(k) { return '38000000-0000-4000-8000-' + ('000000000000' + k).slice(-12); }
var HA = U(1), HU = U(2), HC = U(3), HP = U(4), HX = U(5), HS = U(6), HW = U(7), HB = U(8), HN = U(9), HL = U(10), HF = U(11);
var ALL = [HA, HU, HC, HP, HX, HS, HW, HB, HN, HL, HF];
/* hh:mm Brisbane on the Brisbane day d (Queensland is UTC+10 all year). */
function bne(d, hh, mm) { return Date.parse(d + 'T00:00:00Z') - 10 * 36e5 + hh * 36e5 + (mm == null ? 30 : mm) * 6e4; }
function ev(host, action, d, detail) { DB.vp_host_events.push({ id: newId(), host_id: host, action: action, detail: detail || {}, at: new Date(bne(d, 10)).toISOString() }); }
function hostRow(id, name, status, on, pm) {
  return { id: id, auth_user_id: null, trading_name: name, contact_name: name.split(' ')[2] + ' Smith', email: name.split(' ')[2].toLowerCase() + '@quiz.example', mobile: '0400000000',
    status: status, plan_on: on, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z', ended_at: null,
    card_pm_id: pm || null, nonpayment_paused_at: null, stripe_customer_id: null };
}
function janBill(h, i, st) { return { id: U(620 + i), host_id: h, period_start: '2027-01-14', period_end: '2027-02-14', teams: 10, rate_cents: 250, amount_cents: 2500, method: 'manual', status: st, venues: [], card_attempts: 0, stripe_invoice_id: null }; }
function billOf(h) { return DB.vp_host_bills.filter(function (b) { return b.host_id === h; })[0]; }
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; LOG = []; DOWN = {}; FAILPOST = {}; FAILPATCH = {}; NOOPPATCH = {};
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_HOST_CARD = 'charge'; ENV.VPH_FREE_MONTH_PAUSE = '1';
  /* Every plan started Mon 14 Dec 2026: the first month runs to Wed 13 Jan 2027; the first billed day is Thu 14 Jan. */
  DB.vp_host_accounts = [
    hostRow(HA, 'Quiz Co Amy', 'active', true),            // warned (the note went): paused on time
    hostRow(HU, 'Quiz Co Una', 'active', true),            // never warned: held for HQ
    hostRow(HC, 'Quiz Co Cal', 'active', true, 'pm_1'),    // a card on file
    hostRow(HP, 'Quiz Co Pat', 'paused', true),
    hostRow(HX, 'Quiz Co Xan', 'ended', true),
    hostRow(HS, 'Quiz Co Sam', 'pending', false),
    hostRow(HW, 'Quiz Co Wes', 'active', false),           // HQ's billing switch is off
    hostRow(HB, 'Quiz Co Bob', 'active', true),            // no plan start on its trail
    hostRow(HN, 'Quiz Co Nat', 'active', true),            // its only venue has ended
    hostRow(HL, 'Quiz Co Lou', 'active', true),            // Lou's bill was recorded but never marked sent
    hostRow(HF, 'Quiz Co Fay', 'active', true)];           // the note was tried and failed: not warned
  DB.vp_venues = ALL.map(function (h, i) { return { id: U(100 + i), name: 'Pub ' + i, founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000' }; });
  DB.vp_host_venues = ALL.map(function (h, i) { return { id: U(300 + i), host_id: h, venue_id: U(100 + i), games: ['trivia'], nights: [], team_count: 10, pending_team_count: null,
    status: h === HN ? 'ended' : 'active', started_at: new Date(bne('2026-12-14', 11)).toISOString() }; });
  DB.vp_host_bills = [{ id: U(601), host_id: HL, period_start: '2027-01-14', period_end: '2027-02-14', teams: 10, rate_cents: 250, amount_cents: 2500, method: 'manual', status: 'recorded', venues: [], card_attempts: 0, stripe_invoice_id: null }];
  /* Every host but Lou: the 14 Jan bill was sent (invoiced) on 13 Jan and is not paid. Lou's was recorded, never marked sent. */
  ALL.forEach(function (h, i) { if (h !== HL) DB.vp_host_bills.push(janBill(h, i, 'invoiced')); });
  DB.vp_host_events = []; DB.vp_help_tickets = []; DB.vp_admin_audit = []; DB.vp_unsubscribes = [];
  ALL.forEach(function (h) { if (h !== HB) ev(h, 'host_manual_billing', '2026-12-14', { from: false, to: true, status: 'active' }); });
  ALL.forEach(function (h, i) { if (h !== HL) ev(h, 'host_bill_invoiced', '2027-01-13', { bill_id: U(620 + i) }); });
  /* The notes went in the CARD wording (asked for a card): the claim row says so (wording 'card', 21 Dec 2026, review r2 M2). */
  [HA, HC, HP, HX, HW, HN, HL].forEach(function (h) { ev(h, 'host_free_month_note', '2027-01-08', { free_until: '2027-01-14', pay: 'card', wording: 'card' }); ev(h, 'host_free_month_note_sent', '2027-01-08'); });
  ev(HF, 'host_free_month_note', '2027-01-08', { free_until: '2027-01-14', pay: 'card', wording: 'card' }); ev(HF, 'host_free_month_note_failed', '2027-01-08');
}
function host(id) { return DB.vp_host_accounts.filter(function (h) { return h.id === id; })[0]; }
function rows(action, h) { return DB.vp_host_events.filter(function (e) { return e.action === action && (!h || e.host_id === h); }); }
function statuses() { var o = {}; DB.vp_host_accounts.forEach(function (h) { o[h.trading_name.split(' ')[2]] = h.status; }); return o; }
/* The host's card page, saved (vphCardFromCheckout), with Stripe answered here. */
function cardWorld(h) { var x = host(h); x.auth_user_id = U(900); x.stripe_customer_id = 'cus_t'; LOG = []; }
function cardSession(h) { return { id: 'cs_t', mode: 'setup', customer: 'cus_t', setup_intent: 'seti_t', metadata: { vp_host_id: h, vp_host_login: U(900) } }; }
vpbStripeGet = function () { return Promise.resolve({ id: 'seti_t', status: 'succeeded', payment_method: { id: 'pm_t', card: { brand: 'visa', last4: '4242', exp_month: 1, exp_year: 2030 } } }); };
async function run(ms) { Date.now = function () { return ms; }; return await vphFreeMonthPauseSweep(ENV, ms); }

(async function () {
  section('A. The switch');
  world(); delete ENV.VPH_FREE_MONTH_PAUSE;
  var r0 = await run(bne('2027-02-17', 10));
  check('FMP1 VPH_FREE_MONTH_PAUSE unset: off, nothing read, nobody paused', r0 && r0.off === true && LOG.length === 0 && host(HA).status === 'active', [r0, LOG.length]);
  world(); ENV.VPH_FREE_MONTH_PAUSE = 'on';
  var r0b = await run(bne('2027-02-17', 10));
  check('FMP2 only exactly "1" turns it on ("on" does not)', r0b && r0b.off === true && host(HA).status === 'active', r0b);
  world(); delete ENV.VPH_HOST_PLAN;
  var r0c = await run(bne('2027-02-17', 10));
  check('FMP3 with VPH_HOST_PLAN off it is off too', r0c && r0c.off === true && LOG.length === 0 && host(HA).status === 'active', r0c);
  world(); delete ENV.VPH_HOST_CARD;
  var r0d = await run(bne('2027-02-17', 10));
  check('FMP4 hosts billed by hand (VPH_HOST_CARD unset): off, a host with no card is not behind', r0d && r0d.off === true && LOG.length === 0 && host(HA).status === 'active', r0d);
  world(); ENV.VPH_HOST_CARD = 'cards';
  var r0e = await run(bne('2027-02-17', 10));
  check('FMP5 VPH_HOST_CARD "cards" (cards saved, nothing charged): off', r0e && r0e.off === true && host(HA).status === 'active', r0e);
  check('FMP6 the hourly run calls it, in its own try, after the first-month note',
    SRC.indexOf('    try { await vphFreeMonthPauseSweep(env, Date.now()); } catch (') > SRC.indexOf('    try { await vphFreeMonthNoteSweep(env, Date.now()); }') &&
    SRC.indexOf('    try { await vphFreeMonthNoteSweep(env, Date.now()); }') > 0, 'scheduled()');

  section('B. When');
  world();
  await run(bne('2027-01-13', 23, 50));
  check('FMP7 Wed 13 Jan 11:50pm Brisbane (the month\'s last day): nobody paused', host(HA).status === 'active' && rows('host_free_month_paused').length === 0, statuses());
  var r1 = await run(bne('2027-02-17', 3, 10));
  check('FMP8 Wed 17 Feb 3:10am Brisbane (still 16 Feb in UTC; card day 14 Feb + 2 days gone, the 14 Jan bill sent and unpaid): Amy is paused', host(HA).status === 'paused' && r1.paused.indexOf(HA) >= 0, [statuses(), r1]);
  check('FMP9 ...one host_free_month_paused row on Amy\'s trail, saying she was warned', rows('host_free_month_paused', HA).length === 1 &&
    rows('host_free_month_paused', HA)[0].detail.warned === true && rows('host_free_month_paused', HA)[0].detail.free_until === '2027-01-14', rows('host_free_month_paused', HA));
  check('FMP10 ...not a card-failure pause (nonpayment_paused_at stays empty, so the pages never say a payment did not go through)', host(HA).nonpayment_paused_at == null, host(HA));
  world();
  await run(bne('2027-02-19', 3));
  check('FMP11 a missed run: the first run after (Fri 19 Feb 3:30am) pauses her', host(HA).status === 'paused', statuses());
  world();
  await run(bne('2027-01-10', 10));
  check('FMP12 Sun 10 Jan (inside the month): nobody paused, no ticket', host(HA).status === 'active' && host(HU).status === 'active' && DB.vp_help_tickets.length === 0, statuses());

  section('C. The reminder first');
  world();
  var r2 = await run(bne('2027-02-17', 10));
  check('FMP13 Una had no first-month note: NOT paused', host(HU).status === 'active' && r2.held.indexOf(HU) >= 0, [statuses(), r2]);
  check('FMP14 ...one urgent ticket for HQ, naming her and saying she has not been paused', DB.vp_help_tickets.length === 2 &&
    DB.vp_help_tickets.some(function (t) { return t.priority === 'urgent' && /Quiz Co Una/.test(t.subject) && /has NOT been paused/.test(t.message) && /Una Smith/.test(t.message); }), DB.vp_help_tickets);
  check('FMP15 ...and the ticket is on her trail (host_free_month_pause_held)', rows('host_free_month_pause_held', HU).length === 1 && !!rows('host_free_month_pause_held', HU)[0].detail.ticket_id, rows('host_free_month_pause_held', HU));
  check('FMP16 Fay\'s note was tried and failed: not warned, held too', host(HF).status === 'active' && rows('host_free_month_pause_held', HF).length === 1, statuses());
  await run(bne('2027-02-17', 11)); await run(bne('2027-02-18', 10));
  check('FMP17 later hours: still not paused, never a second ticket', host(HU).status === 'active' && DB.vp_help_tickets.length === 2 && rows('host_free_month_pause_held', HU).length === 1, DB.vp_help_tickets.length);
  var tU = DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); })[0];
  tU.status = 'closed';
  await run(bne('2027-02-18', 11));
  check('FMP18 HQ closes Una\'s ticket: the next hourly check pauses her (warned false on the trail)', host(HU).status === 'paused' && rows('host_free_month_paused', HU).length === 1 &&
    rows('host_free_month_paused', HU)[0].detail.warned === false && host(HF).status === 'active', statuses());

  section('D. Who');
  world();
  await run(bne('2027-02-17', 10));
  var s = statuses();
  check('FMP19 a card on file (Cal): not paused', s.Cal === 'active', s);
  check('FMP20 paused, ended and still-setting-up hosts: left as they were', s.Pat === 'paused' && s.Xan === 'ended' && s.Sam === 'pending' && rows('host_free_month_paused', HP).length === 0, s);
  check('FMP21 HQ\'s billing switch off (Wes): not paused', s.Wes === 'active', s);
  check('FMP22 no plan start on the trail (Bob): never guessed, not paused, no ticket', s.Bob === 'active' && !DB.vp_help_tickets.some(function (t) { return /Bob/.test(t.subject); }), s);
  check('FMP23 no active venue (Nat): not paused', s.Nat === 'active', s);
  check('FMP24 Lou\'s bill was recorded but never marked sent: not paused', s.Lou === 'active', s);
  check('FMP25 only Amy paused, Una and Fay held', s.Amy === 'paused' && DB.vp_host_accounts.filter(function (h) { return h.status === 'paused'; }).length === 2, s);
  host(HA).status = 'active';
  await run(bne('2027-02-17', 11)); await run(bne('2027-02-20', 10));
  check('FMP26 ONCE, EVER: HQ sets Amy Live again by hand, and she is never paused again', host(HA).status === 'active' && rows('host_free_month_paused', HA).length === 1, statuses());

  section('E. Fails closed');
  world(); DOWN.vp_host_events = true;
  await run(bne('2027-02-17', 10));
  check('FMP27 the trail cannot be read: nobody paused, no ticket', DB.vp_host_accounts.filter(function (h) { return h.status === 'paused'; }).length === 1 && DB.vp_help_tickets.length === 0, statuses());
  world(); DOWN.vp_host_bills = true;
  await run(bne('2027-02-17', 10));
  check('FMP28 the bills cannot be read: nobody paused', host(HA).status === 'active' && host(HL).status === 'active', statuses());
  world(); FAILPOST.vp_help_tickets = true;
  await run(bne('2027-02-17', 10));
  check('FMP29 the ticket cannot be made: Una is still not paused (and Amy is)', host(HU).status === 'active' && host(HA).status === 'paused', statuses());
  world(); DOWN.vp_host_accounts = true;
  var r3 = await run(bne('2027-02-17', 10));
  check('FMP30 the hosts cannot be read: nothing, and it says so', r3 && r3.why === 'hosts not readable', r3);

  section('F. A card lifts it');
  world();
  await run(bne('2027-02-17', 10));
  host(HA).card_pm_id = 'pm_new';
  Date.now = function () { return bne('2027-02-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP31 Amy adds a card: Live again, with a host_free_month_unpaused row', host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, [statuses(), rows('host_free_month_unpaused', HA)]);
  world(); host(HP).nonpayment_paused_at = new Date(bne('2027-01-02', 10)).toISOString();
  await vphFreeMonthUnpause(ENV, HP);
  check('FMP32 a host paused because a card bill did not go through is not started by it', host(HP).status === 'paused', statuses());
  world(); await vphFreeMonthUnpause(ENV, HP);
  check('FMP33 a host HQ paused (no first-month pause on the trail) is not started by it', host(HP).status === 'paused', statuses());
  world();
  await run(bne('2027-02-17', 10));
  DB.vp_host_events.push({ id: newId(), host_id: HA, action: 'host_saved', detail: { change: { status: { from: 'paused', to: 'paused' } } }, at: new Date(bne('2027-02-17', 12)).toISOString() });
  Date.now = function () { return bne('2027-02-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP34 HQ set her status by hand after the pause: HQ\'s pause wins, not started', host(HA).status === 'paused', statuses());
  var fc = SRC.slice(SRC.indexOf('async function vphCardFromCheckout('), SRC.indexOf('async function vphCardFromCheckout(') + 6000);
  check('FMP35 the card page\'s saved card calls it (vphCardFromCheckout), after the card is written', fc.indexOf('await vphFreeMonthUnpause(env, host.id);') > fc.indexOf("'host_card_added'") && fc.indexOf("'host_card_added'") > 0, 'vphCardFromCheckout');

  section('G. Nothing charged, nothing sent to the host');
  world();
  await run(bne('2027-02-17', 10)); await run(bne('2027-02-18', 10));
  check('FMP36 no Stripe call and no email to any host', stripeCalls.length === 0 && !sent.some(function (m) { return m.to && /@quiz\.example/.test(String(m.to)); }), [stripeCalls.length, sent.map(function (m) { return m.to; })]);

  section('H. Review r1 (21 Dec 2026)');
  /* M1, as changed by A11-M1: never before the first card bill day (Sun 14 Feb) + VPH_LATE_DAYS (Tue 16 Feb). */
  world();
  await run(bne('2027-02-14', 0, 10)); await run(bne('2027-02-15', 10)); await run(bne('2027-02-16', 23, 50));
  check('FMP37 M1 Sun 14 to Tue 16 Feb 11:50pm (the first card bill day and the two days after): nobody paused, no ticket',
    host(HA).status === 'active' && host(HU).status === 'active' && rows('host_free_month_paused').length === 0 && DB.vp_help_tickets.length === 0, [statuses(), DB.vp_help_tickets.length]);
  world(); DB.vp_host_bills = DB.vp_host_bills.filter(function (b) { return b.host_id !== HL; });
  await run(bne('2027-02-17', 10));
  check('FMP38 M1 HQ never made Lou a bill at all: HQ\'s miss, not his, so he is not paused and there is no ticket about him',
    host(HL).status === 'active' && rows('host_free_month_paused', HL).length === 0 && !DB.vp_help_tickets.some(function (t) { return /Lou/.test(t.subject); }), statuses());
  /* S1: the pause row is claimed (a write that throws) BEFORE the PATCH. */
  world(); FAILPOST.vp_host_events = true;
  await run(bne('2027-02-17', 10));
  var amyDown = host(HA).status;
  FAILPOST = {};
  await run(bne('2027-02-17', 11));
  check('FMP39 S1 the pause row cannot be written: Amy is NOT paused (never paused with no row); the next hour pauses her, one row',
    amyDown === 'active' && host(HA).status === 'paused' && rows('host_free_month_paused', HA).length === 1, [amyDown, host(HA).status, rows('host_free_month_paused', HA).length]);
  world(); FAILPATCH.vp_host_accounts = true;
  await run(bne('2027-02-17', 10));
  var amyPf = host(HA).status, voids = rows('host_free_month_pause_void', HA);
  FAILPATCH = {};
  await run(bne('2027-02-17', 11));
  var amyNext = host(HA).status;
  host(HA).status = 'active';
  await run(bne('2027-02-18', 10));
  check('FMP40 S1 the PATCH fails: the claim is voided on the trail (retry), the next hour pauses her; set Live by hand, never again',
    amyPf === 'active' && voids.length === 1 && voids[0].detail.retry === true && amyNext === 'paused' && host(HA).status === 'active' && rows('host_free_month_paused', HA).length === 2, [amyPf, voids, amyNext, host(HA).status]);
  world(); FAILPATCH.vp_host_accounts = true;
  await run(bne('2027-02-17', 10)); FAILPATCH = {}; await run(bne('2027-02-17', 11));
  host(HA).card_pm_id = 'pm_new'; Date.now = function () { return bne('2027-02-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP41 S1 ...and her own card still lifts that pause (the voided claim does not hide the real one)', host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, statuses());
  world(); NOOPPATCH.vp_host_accounts = true;
  await run(bne('2027-02-17', 10)); NOOPPATCH = {};
  var v2 = rows('host_free_month_pause_void', HA);
  await run(bne('2027-02-17', 11));
  check('FMP42 S1 the PATCH moves nothing (the host changed under it): the trail says so (void, no retry), and it is not tried again',
    v2.length === 1 && v2[0].detail.retry === false && host(HA).status === 'active', [v2, host(HA).status]);
  /* S2: the held row will not write for 3 hours: still ONE ticket each. */
  world(); FAILPOST.vp_host_events = true;
  await run(bne('2027-02-17', 10)); await run(bne('2027-02-17', 11)); await run(bne('2027-02-17', 12));
  check('FMP43 S2 the held row cannot be written for 3 hours: Una and Fay each get ONE urgent ticket, not one an hour',
    DB.vp_help_tickets.length === 2 && host(HU).status === 'active' && host(HF).status === 'active', DB.vp_help_tickets.map(function (t) { return t.subject; }));
  FAILPOST = {};
  DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); })[0].status = 'closed';
  await run(bne('2027-02-17', 13));
  check('FMP44 S2 ...HQ closes Una\'s ticket (no held row on her trail): the next hour pauses her, no new ticket',
    host(HU).status === 'paused' && host(HF).status === 'active' && DB.vp_help_tickets.length === 2, [statuses(), DB.vp_help_tickets.length]);
  /* NOTE-1 (as changed by review r2 S3): a LIVE host's saved card reads nothing of this feature, switch on or off. */
  world(); delete ENV.VPH_FREE_MONTH_PAUSE; cardWorld(HA);
  Date.now = function () { return bne('2027-02-18', 10); };
  await vphCardFromCheckout(ENV, cardSession(HA)); 
  check('FMP45 NOTE-1 a Live host saves a card: the first-month pause trail is never read', host(HA).card_pm_id === 'pm_t' &&
    !LOG.some(function (l) { return l.method === 'GET' && (/host_free_month_pause/.test(decodeURIComponent(l.url)) || /vp_host_accounts\?.*select=status,nonpayment_paused_at/.test(decodeURIComponent(l.url))); }), [host(HA).card_pm_id, LOG.filter(function (l) { return /host_free_month/.test(decodeURIComponent(l.url)); }).map(function (l) { return l.url; })]);
  /* NOTE-2: only hosts with no card are read. */
  world();
  await run(bne('2027-02-17', 10));
  var hr = LOG.filter(function (l) { return l.method === 'GET' && /\/rest\/v1\/vp_host_accounts\?/.test(l.url); })[0];
  check('FMP46 NOTE-2 the hourly host list asks only for hosts with no card (card_pm_id=is.null)', !!hr && /[?&]card_pm_id=is\.null(&|$)/.test(hr.url) && host(HC).status === 'active', hr && hr.url);

  section('I. Review r2 (21 Dec 2026)');
  /* M2: only a note in the card wording is the warning. */
  world();
  DB.vp_host_events.filter(function (e) { return e.host_id === HA && e.action === 'host_free_month_note'; })[0].detail = { free_until: '2027-01-14', pay: 'hand', wording: 'hand' };
  await run(bne('2027-02-17', 10));
  check('FMP47 M2 Amy\'s note went in the hand wording ("We send each month\'s bill", no card asked): NOT paused, held for HQ with one ticket',
    host(HA).status === 'active' && rows('host_free_month_paused', HA).length === 0 && rows('host_free_month_pause_held', HA).length === 1 &&
    DB.vp_help_tickets.filter(function (t) { return /Quiz Co Amy/.test(t.subject); }).length === 1, [statuses(), DB.vp_help_tickets.map(function (t) { return t.subject; })]);
  world();
  DB.vp_host_events.filter(function (e) { return e.host_id === HA && e.action === 'host_free_month_note'; })[0].detail = { free_until: '2027-01-14', pay: 'card' };
  await run(bne('2027-02-17', 10));
  check('FMP48 M2 a note from before the wording marker (pay card, no wording on the row): not the warning, held for HQ',
    host(HA).status === 'active' && rows('host_free_month_pause_held', HA).length === 1, statuses());
  world();
  DB.vp_host_events.filter(function (e) { return e.host_id === HA && e.action === 'host_free_month_note'; })[0].detail = { free_until: '2027-01-14', pay: 'card', wording: 'card_saved' };
  await run(bne('2027-02-17', 10));
  check('FMP49 M2 a note that said "Your card is saved" (the card since removed) never asked for one: held for HQ',
    host(HA).status === 'active' && rows('host_free_month_pause_held', HA).length === 1, statuses());
  world();
  DB.vp_host_events.filter(function (e) { return e.host_id === HL && e.action === 'host_free_month_note'; })[0].detail = { free_until: '2027-01-14', pay: 'hand', wording: 'hand' };
  billOf(HL).status = 'invoiced'; ev(HL, 'host_bill_invoiced', '2027-01-14', { bill_id: billOf(HL).id });
  await run(bne('2027-02-17', 10));
  check('FMP50 M2 mixed: Amy (card wording) paused; Lou (hand wording) and Una (none) and Fay (failed) held, one ticket each',
    host(HA).status === 'paused' && host(HL).status === 'active' && host(HU).status === 'active' && host(HF).status === 'active' && DB.vp_help_tickets.length === 3, [statuses(), DB.vp_help_tickets.length]);
  /* M2: the first-month note writes the marker at send time, for the wording it sent. */
  world(); DB.vp_host_events = []; ALL.forEach(function (h) { if (h !== HB) ev(h, 'host_manual_billing', '2026-12-14', { from: false, to: true, status: 'active' }); });
  ENV.VPH_FREE_MONTH_REMINDER = '1';
  Date.now = function () { return bne('2027-01-08', 10); };
  await vphFreeMonthNoteSweep(ENV, bne('2027-01-08', 10));
  var wA = rows('host_free_month_note', HA)[0], wC = rows('host_free_month_note', HC)[0];
  world(); DB.vp_host_events = []; ALL.forEach(function (h) { if (h !== HB) ev(h, 'host_manual_billing', '2026-12-14', { from: false, to: true, status: 'active' }); });
  ENV.VPH_HOST_CARD = 'cards';
  await vphFreeMonthNoteSweep(ENV, bne('2027-01-08', 10));
  var wH = rows('host_free_month_note', HA)[0];
  delete ENV.VPH_FREE_MONTH_REMINDER;
  check('FMP51 M2 the note\'s claim row says the wording it sent: card (asked), card_saved, hand (card switch not on charge)',
    !!wA && wA.detail.wording === 'card' && !!wC && wC.detail.wording === 'card_saved' && !!wH && wH.detail.wording === 'hand' &&
    sent.some(function (m) { return /amy@quiz/.test(String(m.to)) && /We send each month/.test(m.html); }), [wA && wA.detail, wC && wC.detail, wH && wH.detail]);
  /* S3: a card lifts this pause whatever the switch. */
  world();
  await run(bne('2027-02-17', 10));
  delete ENV.VPH_FREE_MONTH_PAUSE; cardWorld(HA);
  Date.now = function () { return bne('2027-02-18', 10); };
  await vphCardFromCheckout(ENV, cardSession(HA));
  check('FMP52 S3 paused while the switch was on, then the switch goes off: her own card still lifts it',
    host(HA).card_pm_id === 'pm_t' && host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, [host(HA).status, host(HA).card_pm_id]);
  world();
  await run(bne('2027-02-17', 10)); cardWorld(HA);
  Date.now = function () { return bne('2027-02-18', 10); };
  await vphCardFromCheckout(ENV, cardSession(HA));
  check('FMP53 S3 ...and with the switch on, the card page lifts it too (the real webhook path)', host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, statuses());
  /* The reviewer's held break tests (r2). */
  world();
  await run(bne('2027-02-17', 2, 59)); var e1 = host(HA).status;
  await run(bne('2027-02-17', 3, 0));
  check('FMP54 the night of Tue 16 Feb: Wed 2:59am Live, 3:00am paused', e1 === 'active' && host(HA).status === 'paused', [e1, host(HA).status]);
  world(); billOf(HA).status = 'paid';
  await run(bne('2027-02-17', 10));
  check('FMP55 Amy paid her January bill by invoice and has no card: never paused, no ticket', host(HA).status === 'active' && !DB.vp_help_tickets.some(function (t) { return /Amy/.test(t.subject); }), statuses());
  world(); host(HU).trading_name = 'Quiz, Co: (Una) "B" & *'; FAILPOST.vp_host_events = true;
  await run(bne('2027-02-17', 10)); await run(bne('2027-02-17', 11)); await run(bne('2027-02-17', 12));
  check('FMP56 an odd trading name (comma, colon, brackets, quotes, &, *) with the held row failing 3 hours: one ticket',
    DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); }).length === 1, DB.vp_help_tickets.map(function (t) { return t.subject; }));
  world(); host(HU).email = null; FAILPOST.vp_host_events = true;
  await run(bne('2027-02-17', 10)); await run(bne('2027-02-17', 11));
  check('FMP57 a host with no email (looked up by contact_email is null): one ticket', DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); }).length === 1, DB.vp_help_tickets.length);
  world();
  DB.vp_host_events = DB.vp_host_events.filter(function (e) { return !(e.host_id === HA && e.action === 'host_manual_billing'); });
  DB.vp_host_events.push({ id: newId(), host_id: HA, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: new Date(bne('2027-01-31', 10)).toISOString() });
  billOf(HA).period_start = '2027-02-28'; billOf(HA).period_end = '2027-03-31';
  await run(bne('2027-03-02', 10)); var e31 = host(HA).status;
  await run(bne('2027-03-03', 10));
  check('FMP58 a plan started 31 Jan (first billed day 28 Feb): Live on Tue 2 Mar, paused on Wed 3 Mar', e31 === 'active' && host(HA).status === 'paused', [e31, host(HA).status]);

  section('J. Audit A11-M1: no card is never a reason on its own (Terms 12.4, 12.10)');
  world();
  var j17 = await run(bne('2027-01-17', 0, 10)); await run(bne('2027-01-31', 10)); await run(bne('2027-02-13', 23, 50));
  check('FMP59 the audit\'s own case: 17 Jan, 31 Jan and 13 Feb, no card: NOBODY is paused or held (our note says nothing is charged to a card before 14 February)',
    j17.paused.length === 0 && j17.held.length === 0 && host(HA).status === 'active' && host(HU).status === 'active' && DB.vp_help_tickets.length === 0, [j17, statuses()]);
  world(); DB.vp_host_bills = [];
  await run(bne('2027-01-17', 0, 10)); await run(bne('2027-02-17', 10)); await run(bne('2027-06-17', 10));
  check('FMP60 no hand bill was ever made (HQ\'s miss, the audit\'s case): nobody is paused or held on 17 Jan, in February or in June', DB.vp_host_accounts.filter(function (h) { return h.status === 'paused'; }).length === 1 && DB.vp_help_tickets.length === 0, statuses());
  world(); billOf(HA).status = 'void'; billOf(HU).status = 'recorded';
  await run(bne('2027-02-17', 10));
  check('FMP61 a void bill, or one recorded but never marked sent, is not owed: Amy and Una stay Live, no ticket for Una', host(HA).status === 'active' && host(HU).status === 'active' && !DB.vp_help_tickets.some(function (t) { return /Una/.test(t.subject); }), statuses());
  world(); DB.vp_host_events.filter(function (e) { return e.host_id === HA && e.action === 'host_bill_invoiced'; })[0].at = new Date(bne('2027-02-16', 15)).toISOString();
  await run(bne('2027-02-19', 2, 50)); var jl = host(HA).status;
  await run(bne('2027-02-19', 3, 10));
  check('FMP62 the bill was sent late (Tue 16 Feb): due that day (Terms 12.4), so Live through the night of Thu 18 Feb, paused Fri 19 Feb', jl === 'active' && host(HA).status === 'paused', [jl, host(HA).status]);
  world(); DB.vp_host_events = DB.vp_host_events.filter(function (e) { return !(e.host_id === HA && e.action === 'host_bill_invoiced'); });
  await run(bne('2027-02-17', 10));
  check('FMP63 the day the bill was sent is not on the trail: never guessed, not paused', host(HA).status === 'active', statuses());
  world(); billOf(HA).method = 'card';
  await run(bne('2027-02-17', 10));
  check('FMP64 an open CARD bill is the card sweep\'s own pause (12.4, the second try), never this one', host(HA).status === 'active', statuses());
  world(); await run(bne('2027-02-17', 10));
  check('FMP65 the pause row names the overdue bill', (rows('host_free_month_paused', HA)[0] || { detail: {} }).detail.bill_ids + '' === billOf(HA).id, rows('host_free_month_paused', HA));
  Date.now = function () { return bne('2027-02-18', 10); };
  DB.vp_host_bills.push(Object.assign(janBill(HA, 60, 'invoiced'), { period_start: '2027-02-14', period_end: '2027-03-14' })); ev(HA, 'host_bill_invoiced', '2027-02-13', { bill_id: U(680) });
  billOf(HA).status = 'paid';
  await vphFreeMonthSettled(ENV, HA); var j1 = host(HA).status;
  DB.vp_host_bills.forEach(function (b) { if (b.host_id === HA) b.status = 'paid'; });
  await vphFreeMonthSettled(ENV, HA);
  check('FMP66 HQ marks January paid with February still overdue: still paused; February paid too: Live again, one row', j1 === 'paused' && host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, [j1, host(HA).status]);
  world(); await vphFreeMonthSettled(ENV, HP);
  check('FMP67 a paid bill never starts a host HQ paused itself', host(HP).status === 'paused', statuses());
  world(); await run(bne('2027-02-17', 10)); billOf(HA).status = 'paid'; DOWN.vp_host_bills = true;
  await vphFreeMonthSettled(ENV, HA);
  check('FMP68 the bills cannot be read: the pause is not lifted on a guess, and nothing throws', host(HA).status === 'paused', statuses());
  var bs = SRC.slice(SRC.indexOf('async function vphAdminBillStatus('), SRC.indexOf('async function vphAdminBillStatus(') + 5000);
  check('FMP69 HQ\'s Paid and Void buttons both call it, after the bill has moved', (bs.match(/await vphFreeMonthSettled\(env, row\.host_id\);/g) || []).length === 2 && /if \(to === 'paid'\) await vphFreeMonthSettled/.test(bs), 'vphAdminBillStatus');

  section('K. The venues\' own clock');
  function pub(h) { var l = DB.vp_host_venues.filter(function (x) { return x.host_id === h; })[0]; return DB.vp_venues.filter(function (v) { return v.id === l.venue_id; })[0]; }
  function where(h, st, pc, tz) { var v = pub(h); v.au_state = st; v.postcode = pc; v.timezone = tz || null; }
  async function at(ms) { await run(ms); return host(HA).status; }
  var UTC = function (t) { return Date.parse(t); };
  world(); where(HA, 'WA', '6000', 'Australia/Perth');
  var k1 = await at(bne('2027-02-17', 0, 10)), k2 = await at(bne('2027-02-17', 3, 10)), k3 = await at(UTC('2027-02-16T18:59:00Z')), k4 = await at(UTC('2027-02-16T19:00:00Z'));
  check('FMP70 a Perth host: Live at 10:10pm Tue 16 Feb Perth (12:10am Wed in Brisbane), 1:10am and 2:59am; paused at 3:00am Perth', k1 === 'active' && k2 === 'active' && k3 === 'active' && k4 === 'paused', [k1, k2, k3, k4]);
  world(); where(HA, 'WA', '6000');
  var k5 = await at(UTC('2027-02-16T18:59:00Z')), k6 = await at(UTC('2027-02-16T19:00:00Z'));
  check('FMP71 no timezone on the venue: its postcode decides, the same', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world(); where(HA, 'WA', null);
  k5 = await at(UTC('2027-02-16T18:59:00Z')); k6 = await at(UTC('2027-02-16T19:00:00Z'));
  check('FMP72 no timezone or postcode: its state decides, the same', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world(); where(HA, 'NSW', '2000', 'Australia/Sydney');
  k5 = await at(UTC('2027-02-16T15:59:00Z')); k6 = await at(UTC('2027-02-16T16:00:00Z'));
  check('FMP73 a Sydney host in daylight saving: 3am Sydney, which is 2am in Brisbane', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world();
  DB.vp_venues.push({ id: U(190), name: 'Pub Perth', founding_id: null, group_id: null, status: 'active', au_state: 'WA', postcode: '6000', timezone: 'Australia/Perth' });
  DB.vp_host_venues.push(Object.assign({}, DB.vp_host_venues[0], { id: U(390), venue_id: U(190), status: 'active' }));
  k5 = await at(UTC('2027-02-16T18:59:00Z')); k6 = await at(UTC('2027-02-16T19:00:00Z'));
  check('FMP74 a host at a Brisbane pub and a Perth pub waits for the Perth one', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world();
  DB.vp_venues.push({ id: U(190), name: 'Pub Perth', founding_id: null, group_id: null, status: 'active', au_state: 'WA', postcode: '6000', timezone: 'Australia/Perth' });
  DB.vp_host_venues.push(Object.assign({}, DB.vp_host_venues[0], { id: U(390), venue_id: U(190), status: 'ended' }));
  k6 = await at(bne('2027-02-17', 3, 0));
  check('FMP75 a Perth pub it has left does not count', k6 === 'paused', k6);
  world(); where(HA, 'WA', '6000', 'Australia/Perth');
  DB.vp_host_events.forEach(function (e) { if (e.host_id === HA && e.action === 'host_bill_invoiced') e.at = new Date(bne('2027-02-18', 10)).toISOString(); });
  k5 = await at(UTC('2027-02-20T18:59:00Z')); k6 = await at(UTC('2027-02-20T19:00:00Z'));
  check('FMP76 a bill sent late (Thu 18 Feb): overdue on the Perth clock too, 3am Sun 21 Feb there', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world(); where(HA, 'WA', '6000', 'Not/AZone');
  k5 = await at(bne('2027-02-17', 2, 59)); k6 = await at(bne('2027-02-17', 3, 0));
  check('FMP77 a timezone nobody can read: Brisbane, as everywhere else, never stuck', k5 === 'active' && k6 === 'paused', [k5, k6]);
  world(); DOWN.vp_venues = true;
  k5 = await at(bne('2027-02-17', 10));
  check('FMP78 the venues cannot be read: nobody is paused on a guess', k5 === 'active' && !DB.vp_help_tickets.length, k5);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
