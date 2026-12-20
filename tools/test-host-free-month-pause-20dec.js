/* A HOST WHOSE FIRST MONTH ENDS WITH NO CARD IS PAUSED LIKE A VENUE, WITH THE REMINDER FIRST (Dean's yes, 20 Dec 2026, Jobs row 860;
   builds/host-journey-audit-17dec.md gap 2). RUN AND NOT WORD-SEARCHED (except where said).

   The venue's rule, mirrored (vpaProspectReminderSweep): a venue whose first month ends with no card is paused ON TIME (the hour
   its month is over, at any hour: the pause sends nothing), and NEVER PAUSED UNWARNED: a venue that had no reminder on record is
   held for HQ with one urgent ticket (vpaPauseHeldForHq) and pauses at the next hourly check after HQ closes it.
   For a host the reminder is the first-month note (vphFreeMonthNoteSweep, host_free_month_note_sent on its trail).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL vphFreeMonthPauseSweep on a fake clock, against the rig's
   fake database. Nothing is sent or charged anywhere.

     A. THE SWITCH: VPH_FREE_MONTH_PAUSE exactly '1', only while hosts pay by card (VPH_HOST_CARD 'charge', inside VPH_HOST_PLAN)
     B. WHEN: once HQ's hand-bill window for the first billed month has shut (free_until + VPH_LATE_DAYS: a host with no card
        is still billed by hand in card mode, vphHandMissedSweep, and HQ may record that bill until then), at any hour
     C. REMINDER FIRST: warned = paused; never warned = held for HQ (one urgent ticket), paused once HQ closes it
     D. WHO: Live, switched on, no card, an active venue, a plan start on the trail, no bill made another way; once ever
     E. FAILS CLOSED: a read or ticket that fails pauses nobody
     F. A CARD LIFTS IT: vphFreeMonthUnpause, called when the host's card is saved; never a card-failure or HQ pause
     G. NOTHING CHARGED, NOTHING SENT TO THE HOST
     H. REVIEW r1 (21 Dec 2026, builds/full-audit-20dec/review-dean-yes-r1.md): M1 the hand-bill window, S1 the pause row
        claimed before the PATCH and voided truthfully when the PATCH fails, S2 one ticket even when its trail row will not
        write, NOTE-1 the switch honoured on the card path too, NOTE-2 only hosts with no card are read

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-host-free-month-pause-20dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

load('tools/rig-billing-worker.js');
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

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
    hostRow(HL, 'Quiz Co Lou', 'active', true),            // HQ bills Lou another way (a live bill)
    hostRow(HF, 'Quiz Co Fay', 'active', true)];           // the note was tried and failed: not warned
  DB.vp_venues = ALL.map(function (h, i) { return { id: U(100 + i), name: 'Pub ' + i, founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000' }; });
  DB.vp_host_venues = ALL.map(function (h, i) { return { id: U(300 + i), host_id: h, venue_id: U(100 + i), games: ['trivia'], nights: [], team_count: 10, pending_team_count: null,
    status: h === HN ? 'ended' : 'active', started_at: new Date(bne('2026-12-14', 11)).toISOString() }; });
  DB.vp_host_bills = [{ id: U(601), host_id: HL, period_start: '2027-01-14', period_end: '2027-02-14', teams: 10, rate_cents: 250, amount_cents: 2500, method: 'manual', status: 'recorded', venues: [], card_attempts: 0, stripe_invoice_id: null }];
  DB.vp_host_events = []; DB.vp_help_tickets = []; DB.vp_admin_audit = []; DB.vp_unsubscribes = [];
  ALL.forEach(function (h) { if (h !== HB) ev(h, 'host_manual_billing', '2026-12-14', { from: false, to: true, status: 'active' }); });
  [HA, HC, HP, HX, HW, HN, HL].forEach(function (h) { ev(h, 'host_free_month_note', '2027-01-08'); ev(h, 'host_free_month_note_sent', '2027-01-08'); });
  ev(HF, 'host_free_month_note', '2027-01-08'); ev(HF, 'host_free_month_note_failed', '2027-01-08');
}
function host(id) { return DB.vp_host_accounts.filter(function (h) { return h.id === id; })[0]; }
function rows(action, h) { return DB.vp_host_events.filter(function (e) { return e.action === action && (!h || e.host_id === h); }); }
function statuses() { var o = {}; DB.vp_host_accounts.forEach(function (h) { o[h.trading_name.split(' ')[2]] = h.status; }); return o; }
async function run(ms) { Date.now = function () { return ms; }; return await vphFreeMonthPauseSweep(ENV, ms); }

(async function () {
  section('A. The switch');
  world(); delete ENV.VPH_FREE_MONTH_PAUSE;
  var r0 = await run(bne('2027-01-17', 10));
  check('FMP1 VPH_FREE_MONTH_PAUSE unset: off, nothing read, nobody paused', r0 && r0.off === true && LOG.length === 0 && host(HA).status === 'active', [r0, LOG.length]);
  world(); ENV.VPH_FREE_MONTH_PAUSE = 'on';
  var r0b = await run(bne('2027-01-17', 10));
  check('FMP2 only exactly "1" turns it on ("on" does not)', r0b && r0b.off === true && host(HA).status === 'active', r0b);
  world(); delete ENV.VPH_HOST_PLAN;
  var r0c = await run(bne('2027-01-17', 10));
  check('FMP3 with VPH_HOST_PLAN off it is off too', r0c && r0c.off === true && LOG.length === 0 && host(HA).status === 'active', r0c);
  world(); delete ENV.VPH_HOST_CARD;
  var r0d = await run(bne('2027-01-17', 10));
  check('FMP4 hosts billed by hand (VPH_HOST_CARD unset): off, a host with no card is not behind', r0d && r0d.off === true && LOG.length === 0 && host(HA).status === 'active', r0d);
  world(); ENV.VPH_HOST_CARD = 'cards';
  var r0e = await run(bne('2027-01-17', 10));
  check('FMP5 VPH_HOST_CARD "cards" (cards saved, nothing charged): off', r0e && r0e.off === true && host(HA).status === 'active', r0e);
  check('FMP6 the hourly run calls it, in its own try, after the first-month note',
    SRC.indexOf('    try { await vphFreeMonthPauseSweep(env, Date.now()); } catch (') > SRC.indexOf('    try { await vphFreeMonthNoteSweep(env, Date.now()); }') &&
    SRC.indexOf('    try { await vphFreeMonthNoteSweep(env, Date.now()); }') > 0, 'scheduled()');

  section('B. When');
  world();
  await run(bne('2027-01-13', 23, 50));
  check('FMP7 Wed 13 Jan 11:50pm Brisbane (the month\'s last day): nobody paused', host(HA).status === 'active' && rows('host_free_month_paused').length === 0, statuses());
  var r1 = await run(bne('2027-01-17', 0, 10));
  check('FMP8 Sun 17 Jan 12:10am Brisbane (still 16 Jan in UTC, the hand-bill window shut): Amy is paused, at any hour', host(HA).status === 'paused' && r1.paused.indexOf(HA) >= 0, [statuses(), r1]);
  check('FMP9 ...one host_free_month_paused row on Amy\'s trail, saying she was warned', rows('host_free_month_paused', HA).length === 1 &&
    rows('host_free_month_paused', HA)[0].detail.warned === true && rows('host_free_month_paused', HA)[0].detail.free_until === '2027-01-14', rows('host_free_month_paused', HA));
  check('FMP10 ...not a card-failure pause (nonpayment_paused_at stays empty, so the pages never say a payment did not go through)', host(HA).nonpayment_paused_at == null, host(HA));
  world();
  await run(bne('2027-01-19', 3));
  check('FMP11 a missed run: the first run after (Tue 19 Jan 3:30am) pauses her', host(HA).status === 'paused', statuses());
  world();
  await run(bne('2027-01-10', 10));
  check('FMP12 Sun 10 Jan (inside the month): nobody paused, no ticket', host(HA).status === 'active' && host(HU).status === 'active' && DB.vp_help_tickets.length === 0, statuses());

  section('C. The reminder first');
  world();
  var r2 = await run(bne('2027-01-17', 10));
  check('FMP13 Una had no first-month note: NOT paused', host(HU).status === 'active' && r2.held.indexOf(HU) >= 0, [statuses(), r2]);
  check('FMP14 ...one urgent ticket for HQ, naming her and saying she has not been paused', DB.vp_help_tickets.length === 2 &&
    DB.vp_help_tickets.some(function (t) { return t.priority === 'urgent' && /Quiz Co Una/.test(t.subject) && /has NOT been paused/.test(t.message) && /Una Smith/.test(t.message); }), DB.vp_help_tickets);
  check('FMP15 ...and the ticket is on her trail (host_free_month_pause_held)', rows('host_free_month_pause_held', HU).length === 1 && !!rows('host_free_month_pause_held', HU)[0].detail.ticket_id, rows('host_free_month_pause_held', HU));
  check('FMP16 Fay\'s note was tried and failed: not warned, held too', host(HF).status === 'active' && rows('host_free_month_pause_held', HF).length === 1, statuses());
  await run(bne('2027-01-17', 11)); await run(bne('2027-01-18', 10));
  check('FMP17 later hours: still not paused, never a second ticket', host(HU).status === 'active' && DB.vp_help_tickets.length === 2 && rows('host_free_month_pause_held', HU).length === 1, DB.vp_help_tickets.length);
  var tU = DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); })[0];
  tU.status = 'closed';
  await run(bne('2027-01-18', 11));
  check('FMP18 HQ closes Una\'s ticket: the next hourly check pauses her (warned false on the trail)', host(HU).status === 'paused' && rows('host_free_month_paused', HU).length === 1 &&
    rows('host_free_month_paused', HU)[0].detail.warned === false && host(HF).status === 'active', statuses());

  section('D. Who');
  world();
  await run(bne('2027-01-17', 10));
  var s = statuses();
  check('FMP19 a card on file (Cal): not paused', s.Cal === 'active', s);
  check('FMP20 paused, ended and still-setting-up hosts: left as they were', s.Pat === 'paused' && s.Xan === 'ended' && s.Sam === 'pending' && rows('host_free_month_paused', HP).length === 0, s);
  check('FMP21 HQ\'s billing switch off (Wes): not paused', s.Wes === 'active', s);
  check('FMP22 no plan start on the trail (Bob): never guessed, not paused, no ticket', s.Bob === 'active' && !DB.vp_help_tickets.some(function (t) { return /Bob/.test(t.subject); }), s);
  check('FMP23 no active venue (Nat): not paused', s.Nat === 'active', s);
  check('FMP24 HQ bills Lou another way (a live bill): not paused', s.Lou === 'active', s);
  check('FMP25 only Amy paused, Una and Fay held', s.Amy === 'paused' && DB.vp_host_accounts.filter(function (h) { return h.status === 'paused'; }).length === 2, s);
  host(HA).status = 'active';
  await run(bne('2027-01-17', 11)); await run(bne('2027-01-20', 10));
  check('FMP26 ONCE, EVER: HQ sets Amy Live again by hand, and she is never paused again', host(HA).status === 'active' && rows('host_free_month_paused', HA).length === 1, statuses());

  section('E. Fails closed');
  world(); DOWN.vp_host_events = true;
  await run(bne('2027-01-17', 10));
  check('FMP27 the trail cannot be read: nobody paused, no ticket', DB.vp_host_accounts.filter(function (h) { return h.status === 'paused'; }).length === 1 && DB.vp_help_tickets.length === 0, statuses());
  world(); DOWN.vp_host_bills = true;
  await run(bne('2027-01-17', 10));
  check('FMP28 the bills cannot be read: nobody paused', host(HA).status === 'active' && host(HL).status === 'active', statuses());
  world(); FAILPOST.vp_help_tickets = true;
  await run(bne('2027-01-17', 10));
  check('FMP29 the ticket cannot be made: Una is still not paused (and Amy is)', host(HU).status === 'active' && host(HA).status === 'paused', statuses());
  world(); DOWN.vp_host_accounts = true;
  var r3 = await run(bne('2027-01-17', 10));
  check('FMP30 the hosts cannot be read: nothing, and it says so', r3 && r3.why === 'hosts not readable', r3);

  section('F. A card lifts it');
  world();
  await run(bne('2027-01-17', 10));
  host(HA).card_pm_id = 'pm_new';
  Date.now = function () { return bne('2027-01-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP31 Amy adds a card: Live again, with a host_free_month_unpaused row', host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, [statuses(), rows('host_free_month_unpaused', HA)]);
  world(); host(HP).nonpayment_paused_at = new Date(bne('2027-01-02', 10)).toISOString();
  await vphFreeMonthUnpause(ENV, HP);
  check('FMP32 a host paused because a card bill did not go through is not started by it', host(HP).status === 'paused', statuses());
  world(); await vphFreeMonthUnpause(ENV, HP);
  check('FMP33 a host HQ paused (no first-month pause on the trail) is not started by it', host(HP).status === 'paused', statuses());
  world();
  await run(bne('2027-01-17', 10));
  DB.vp_host_events.push({ id: newId(), host_id: HA, action: 'host_saved', detail: { change: { status: { from: 'paused', to: 'paused' } } }, at: new Date(bne('2027-01-17', 12)).toISOString() });
  Date.now = function () { return bne('2027-01-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP34 HQ set her status by hand after the pause: HQ\'s pause wins, not started', host(HA).status === 'paused', statuses());
  var fc = SRC.slice(SRC.indexOf('async function vphCardFromCheckout('), SRC.indexOf('async function vphCardFromCheckout(') + 6000);
  check('FMP35 the card page\'s saved card calls it (vphCardFromCheckout), after the card is written', fc.indexOf('await vphFreeMonthUnpause(env, host.id);') > fc.indexOf("'host_card_added'") && fc.indexOf("'host_card_added'") > 0, 'vphCardFromCheckout');

  section('G. Nothing charged, nothing sent to the host');
  world();
  await run(bne('2027-01-17', 10)); await run(bne('2027-01-18', 10));
  check('FMP36 no Stripe call and no email to any host', stripeCalls.length === 0 && !sent.some(function (m) { return m.to && /@quiz\.example/.test(String(m.to)); }), [stripeCalls.length, sent.map(function (m) { return m.to; })]);

  section('H. Review r1 (21 Dec 2026)');
  /* M1: HQ bills a no-card host by hand until free_until + VPH_LATE_DAYS (Sat 16 Jan). */
  world();
  await run(bne('2027-01-14', 0, 10)); await run(bne('2027-01-15', 10)); await run(bne('2027-01-16', 23, 50));
  check('FMP37 M1 Thu 14 to Sat 16 Jan 11:50pm (HQ can still record the first bill by hand): nobody paused, no ticket',
    host(HA).status === 'active' && host(HU).status === 'active' && rows('host_free_month_paused').length === 0 && DB.vp_help_tickets.length === 0, [statuses(), DB.vp_help_tickets.length]);
  world(); DB.vp_host_bills = [];
  await run(bne('2027-01-14', 0, 10));
  var lou14 = host(HL).status;
  DB.vp_host_bills.push({ id: U(602), host_id: HL, period_start: '2027-01-14', period_end: '2027-02-14', teams: 10, rate_cents: 250, amount_cents: 2500, method: 'manual', status: 'recorded', venues: [], card_attempts: 0, stripe_invoice_id: null });
  await run(bne('2027-01-17', 10));
  check('FMP38 M1 Lou has no bill on Thu 14 Jan: not paused; HQ records it by hand Fri 15 Jan; still Live after the window',
    lou14 === 'active' && host(HL).status === 'active' && rows('host_free_month_paused', HL).length === 0, [lou14, host(HL).status]);
  /* S1: the pause row is claimed (a write that throws) BEFORE the PATCH. */
  world(); FAILPOST.vp_host_events = true;
  await run(bne('2027-01-17', 10));
  var amyDown = host(HA).status;
  FAILPOST = {};
  await run(bne('2027-01-17', 11));
  check('FMP39 S1 the pause row cannot be written: Amy is NOT paused (never paused with no row); the next hour pauses her, one row',
    amyDown === 'active' && host(HA).status === 'paused' && rows('host_free_month_paused', HA).length === 1, [amyDown, host(HA).status, rows('host_free_month_paused', HA).length]);
  world(); FAILPATCH.vp_host_accounts = true;
  await run(bne('2027-01-17', 10));
  var amyPf = host(HA).status, voids = rows('host_free_month_pause_void', HA);
  FAILPATCH = {};
  await run(bne('2027-01-17', 11));
  var amyNext = host(HA).status;
  host(HA).status = 'active';
  await run(bne('2027-01-18', 10));
  check('FMP40 S1 the PATCH fails: the claim is voided on the trail (retry), the next hour pauses her; set Live by hand, never again',
    amyPf === 'active' && voids.length === 1 && voids[0].detail.retry === true && amyNext === 'paused' && host(HA).status === 'active' && rows('host_free_month_paused', HA).length === 2, [amyPf, voids, amyNext, host(HA).status]);
  world(); FAILPATCH.vp_host_accounts = true;
  await run(bne('2027-01-17', 10)); FAILPATCH = {}; await run(bne('2027-01-17', 11));
  host(HA).card_pm_id = 'pm_new'; Date.now = function () { return bne('2027-01-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP41 S1 ...and her own card still lifts that pause (the voided claim does not hide the real one)', host(HA).status === 'active' && rows('host_free_month_unpaused', HA).length === 1, statuses());
  world(); NOOPPATCH.vp_host_accounts = true;
  await run(bne('2027-01-17', 10)); NOOPPATCH = {};
  var v2 = rows('host_free_month_pause_void', HA);
  await run(bne('2027-01-17', 11));
  check('FMP42 S1 the PATCH moves nothing (the host changed under it): the trail says so (void, no retry), and it is not tried again',
    v2.length === 1 && v2[0].detail.retry === false && host(HA).status === 'active', [v2, host(HA).status]);
  /* S2: the held row will not write for 3 hours: still ONE ticket each. */
  world(); FAILPOST.vp_host_events = true;
  await run(bne('2027-01-17', 10)); await run(bne('2027-01-17', 11)); await run(bne('2027-01-17', 12));
  check('FMP43 S2 the held row cannot be written for 3 hours: Una and Fay each get ONE urgent ticket, not one an hour',
    DB.vp_help_tickets.length === 2 && host(HU).status === 'active' && host(HF).status === 'active', DB.vp_help_tickets.map(function (t) { return t.subject; }));
  FAILPOST = {};
  DB.vp_help_tickets.filter(function (t) { return /Una/.test(t.subject); })[0].status = 'closed';
  await run(bne('2027-01-17', 13));
  check('FMP44 S2 ...HQ closes Una\'s ticket (no held row on her trail): the next hour pauses her, no new ticket',
    host(HU).status === 'paused' && host(HF).status === 'active' && DB.vp_help_tickets.length === 2, [statuses(), DB.vp_help_tickets.length]);
  /* NOTE-1: the switch is honoured on the card path too. */
  world();
  await run(bne('2027-01-17', 10));
  delete ENV.VPH_FREE_MONTH_PAUSE; LOG = [];
  host(HA).card_pm_id = 'pm_new'; Date.now = function () { return bne('2027-01-18', 10); };
  await vphFreeMonthUnpause(ENV, HA);
  check('FMP45 NOTE-1 VPH_FREE_MONTH_PAUSE off: a saved card reads nothing and lifts nothing (HQ sets the host Live)', LOG.length === 0 && host(HA).status === 'paused', [LOG.length, host(HA).status]);
  /* NOTE-2: only hosts with no card are read. */
  world();
  await run(bne('2027-01-17', 10));
  var hr = LOG.filter(function (l) { return l.method === 'GET' && /\/rest\/v1\/vp_host_accounts\?/.test(l.url); })[0];
  check('FMP46 NOTE-2 the hourly host list asks only for hosts with no card (card_pm_id=is.null)', !!hr && /[?&]card_pm_id=is\.null(&|$)/.test(hr.url) && host(HC).status === 'active', hr && hr.url);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
