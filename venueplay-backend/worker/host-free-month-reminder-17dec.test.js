/* THE HOST'S FIRST MONTH IS ENDING: ONE EMAIL A FEW DAYS BEFORE (Dean, 17 Dec 2026; builds/host-free-month-reminder-17dec.md),
   RUN AND NOT WORD-SEARCHED (except where said).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL vphFreeMonthNoteSweep on a fake clock, against the
   rig's fake database and fake Resend. Nothing is sent anywhere.

     A. THE SWITCH: VPH_FREE_MONTH_REMINDER exactly '1' inside VPH_HOST_PLAN; off = nothing read, nothing sent
     B. WHEN: the venue note's days (3 days before the month's last day, a weekend moved back), Dean's send window at the
        host's first venue (its state's clock), never after the month has ended
     C. WHO: Live, switched on, an active venue, a plan start on the trail, a real email; never paused, ended, setting up
     D. ONCE, EVER, AND FAILS CLOSED: a claim before the send; a read or claim that fails sends nothing
     E. THE WORDS: the dates, the rate from VPH_TEAM_RATE_CENTS, how to pay by VPH_HOST_CARD, the host page, the number once,
        no "free", no em dash, venueplay lowercase, from the venue note's sender

   Run from the repo root:  jsc venueplay-backend/worker/host-free-month-reminder-17dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

load('tools/rig-billing-worker.js');
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var LOG = [], DOWN = {}, FAILPOST = {}, RESEND_DOWN = false;
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  if (u.indexOf('api.resend.com') >= 0 && RESEND_DOWN) return RS(500, { message: 'down' });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && FAILPOST[t] && method === 'POST') return RS(503, 'down');
  if (t === 'vp_host_events' && method === 'POST') { var oe = JSON.parse(opts.body); if (!oe.at) oe.at = new Date(Date.now()).toISOString(); opts = Object.assign({}, opts, { body: JSON.stringify(oe) }); }
  return rigFetch(url, opts);
};

function U(k) { return '37000000-0000-4000-8000-' + ('000000000000' + k).slice(-12); }
var HA = U(1), HB = U(2), HP = U(3), HX = U(4), HS = U(5), HN = U(6), HW = U(7), HL = U(8), HV = U(9);
var VA = U(101), VB = U(102), VP = U(103), VX = U(104), VS = U(105), VN = U(106), VW = U(107), VL = U(108), VV = U(109);
/* hh:mm Brisbane on the Brisbane day d (Queensland is UTC+10 all year). */
function bne(d, hh, mm) { return Date.parse(d + 'T00:00:00Z') - 10 * 36e5 + hh * 36e5 + (mm == null ? 30 : mm) * 6e4; }
function planOn(host, d) { DB.vp_host_events.push({ id: newId(), host_id: host, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: new Date(bne(d, 10)).toISOString() }); }
function hostRow(id, name, contact, email, status, on) {
  return { id: id, auth_user_id: null, trading_name: name, contact_name: contact, email: email, mobile: null, status: status, plan_on: on, billing_mode: 'manual', bill_day: null, src: 'hq',
    created_at: '2026-11-01T00:00:00Z', ended_at: status === 'ended' ? '2026-12-20T00:00:00Z' : null, card_pm_id: null };
}
function world() {
  DB = {}; sent.length = 0; LOG = []; DOWN = {}; FAILPOST = {}; RESEND_DOWN = false;
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_FREE_MONTH_REMINDER = '1'; delete ENV.VPH_HOST_CARD;
  /* Every plan started Mon 14 Dec 2026, so the first month runs to Wed 13 Jan 2027 and the first billed day is Thu 14 Jan.
     Three days before the last day is Sun 10 Jan: a weekend, so the note's first day is Fri 8 Jan (the venue's rule). */
  DB.vp_host_accounts = [
    hostRow(HA, 'Quiz Co A', 'Amy Brown', 'amy@quiz.example', 'active', true),
    hostRow(HB, 'Quiz Co B', 'Bob', 'bob@quiz.example', 'active', true),        // no plan start on its trail
    hostRow(HP, 'Quiz Co P', 'Pat', 'pat@quiz.example', 'paused', true),
    hostRow(HX, 'Quiz Co X', 'Xan', 'xan@quiz.example', 'ended', true),
    hostRow(HS, 'Quiz Co S', 'Sam', 'sam@quiz.example', 'pending', false),
    hostRow(HN, 'Quiz Co N', 'Nat', 'nat@quiz.example', 'active', true),        // its only venue has ended
    hostRow(HW, 'Quiz Co W', 'Wes', 'wes@quiz.example', 'active', false),       // Live, but HQ's billing switch is off
    hostRow(HL, 'Quiz Co L', 'Lou', 'lou@quiz.example', 'active', true),        // billed by hand for December before 13 Dec
    hostRow(HV, 'Quiz Co V', 'Viv', 'not an email', 'active', true)];
  DB.vp_venues = [VA, VB, VP, VX, VS, VN, VW, VL, VV].map(function (v, i) { return { id: v, name: 'Pub ' + i, founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000' }; });
  DB.vp_host_venues = [[HA, VA], [HB, VB], [HP, VP], [HX, VX], [HS, VS], [HN, VN], [HW, VW], [HL, VL], [HV, VV]].map(function (p, i) {
    return { id: U(300 + i), host_id: p[0], venue_id: p[1], games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: p[0] === HN ? 'ended' : 'active', started_at: new Date(bne('2026-12-14', 11)).toISOString() }; });
  DB.vp_host_bills = [{ id: U(601), host_id: HL, period_start: '2026-12-01', period_end: '2027-01-01', teams: 10, rate_cents: 250, amount_cents: 2500, method: 'manual', status: 'paid', venues: [], card_attempts: 0, stripe_invoice_id: null }];
  DB.vp_host_events = []; DB.vp_unsubscribes = []; DB.vp_admin_audit = [];
  [HA, HP, HX, HN, HW, HL, HV].forEach(function (h) { planOn(h, '2026-12-14'); });
}
async function run(ms) { return await vphFreeMonthNoteSweep(ENV, ms); }
function to(addr) { return sent.filter(function (m) { return m.to && m.to[0] === addr; }); }
function rows(action, host) { return DB.vp_host_events.filter(function (e) { return e.action === action && (!host || e.host_id === host); }); }
function text(m) { return String((m && m.text) || ''); }

(async function () {
  section('A. The switch');
  world(); delete ENV.VPH_FREE_MONTH_REMINDER;
  var r0 = await run(bne('2027-01-08', 10));
  check('FMR1 VPH_FREE_MONTH_REMINDER unset: off, nothing read, nothing sent', r0 && r0.off === true && LOG.length === 0 && sent.length === 0, [r0, LOG.length]);
  world(); ENV.VPH_FREE_MONTH_REMINDER = 'on';
  var r0b = await run(bne('2027-01-08', 10));
  check('FMR2 only exactly "1" turns it on ("on" does not)', r0b && r0b.off === true && sent.length === 0, r0b);
  world(); delete ENV.VPH_HOST_PLAN;
  var r0c = await run(bne('2027-01-08', 10));
  check('FMR3 with VPH_HOST_PLAN off it is off too', r0c && r0c.off === true && LOG.length === 0 && sent.length === 0, r0c);
  check('FMR4 the hourly run calls it, in its own try, after the hand billing check',
    SRC.indexOf("    try { await vphFreeMonthNoteSweep(env, Date.now()); } catch (e14) {") > SRC.indexOf('    try { await vphHandMissedSweep(env, Date.now()); }'), 'scheduled()');

  section('B. When');
  world();
  await run(bne('2027-01-07', 10));
  check('FMR5 Thu 7 Jan (before the note\'s first day): nothing', sent.length === 0 && rows('host_free_month_note').length === 0, sent.length);
  await run(bne('2027-01-08', 8));
  check('FMR6 Fri 8 Jan 8:30am: outside the send window, nothing yet', sent.length === 0, sent.length);
  await run(bne('2027-01-08', 12));
  check('FMR7 Fri 8 Jan 12:30pm (lunch, outside the window): nothing yet', sent.length === 0, sent.length);
  var r1 = await run(bne('2027-01-08', 10));
  check('FMR8 Fri 8 Jan 10:30am: ONE email, to Amy (the one host that should get it)', sent.length === 1 && to('amy@quiz.example').length === 1 && r1.sent.length === 1 && r1.sent[0] === HA, [sent.map(function (m) { return m.to; }), r1]);
  check('FMR9 ...and one claim row on Amy\'s trail before the sent row', rows('host_free_month_note', HA).length === 1 && rows('host_free_month_note_sent', HA).length === 1 &&
    DB.vp_host_events.indexOf(rows('host_free_month_note', HA)[0]) < DB.vp_host_events.indexOf(rows('host_free_month_note_sent', HA)[0]), DB.vp_host_events.map(function (e) { return e.action; }));
  await run(bne('2027-01-08', 11)); await run(bne('2027-01-11', 10)); await run(bne('2027-01-13', 15));
  check('FMR10 every later hour and day: never a second one', to('amy@quiz.example').length === 1 && rows('host_free_month_note', HA).length === 1, to('amy@quiz.example').length);
  world();
  await run(bne('2027-01-09', 10)); await run(bne('2027-01-10', 10));
  check('FMR11 a weekend (Sat 9, Sun 10 Jan): nothing', sent.length === 0, sent.length);
  await run(bne('2027-01-13', 16));
  check('FMR12 the last day itself (Wed 13 Jan 4:30pm) still sends, if not sent before', to('amy@quiz.example').length === 1, sent.length);
  world();
  await run(bne('2027-01-14', 10)); await run(bne('2027-01-20', 10));
  check('FMR13 after the month has ended (Thu 14 Jan on): never', sent.length === 0, sent.length);
  world(); DB.vp_venues.filter(function (v) { return v.id === VA; })[0].au_state = 'WA';
  await run(bne('2027-01-08', 10));
  check('FMR14 the host\'s venue is in WA: 10:30am Brisbane is 8:30am in Perth, held', sent.length === 0, sent.length);
  await run(bne('2027-01-08', 11));
  check('FMR15 ...and 11:30am Brisbane (9:30am Perth) sends', to('amy@quiz.example').length === 1, sent.length);
  world(); vpaClosedInstall({ VPA_CLOSED_DATES: '2027-01-08' });
  await run(bne('2027-01-08', 10));
  var closedNone = sent.length === 0;
  await run(bne('2027-01-11', 10));
  vpaClosedInstall({});
  check('FMR16 a closed date (VPA_CLOSED_DATES) holds it to the next open day', closedNone && to('amy@quiz.example').length === 1, sent.length);
  check('FMR17 the days are the venue note\'s own rule (vpaTrialEndNoteDay(end, 3)): 31 Jan last day (a Sunday) is told from Thu 28 Jan',
    JSON.stringify(vphFreeMonthNoteDays('2027-02-01')) === JSON.stringify({ last: '2027-01-31', from: '2027-01-28' }), vphFreeMonthNoteDays('2027-02-01'));

  world();
  await run(bne('2027-01-14', 9));
  check('FMR49 THE BRISBANE DAY: Thu 14 Jan 9:30am Brisbane (still Wed 13 Jan in UTC) is after the month has ended: nothing', sent.length === 0, sent.length);
  world();
  await run(bne('2027-01-08', 9));
  check('FMR50 THE BRISBANE DAY: Fri 8 Jan 9:30am Brisbane (still Thu 7 Jan in UTC) is the note\'s first day: sent', to('amy@quiz.example').length === 1, sent.length);

  section('C. Who');
  world();
  await run(bne('2027-01-08', 10));
  ['bob', 'pat', 'xan', 'sam', 'nat', 'wes', 'lou'].forEach(function (n, i) {
    var why = ['no plan start on its trail (never guessed)', 'paused', 'ended', 'still setting up', 'no active venue', 'HQ\'s billing switch off', 'already billed by hand for a day of its first month'][i];
    check('FMR' + (18 + i) + ' never to a host with ' + why, to(n + '@quiz.example').length === 0 && rows('host_free_month_note', [HB, HP, HX, HS, HN, HW, HL][i]).length === 0, to(n + '@quiz.example').length);
  });
  check('FMR25 never to an address that is not an email', !sent.some(function (m) { return /not an email/.test(m.to[0]); }) && rows('host_free_month_note', HV).length === 0, sent.map(function (m) { return m.to; }));
  world(); DB.vp_unsubscribes = [{ email: 'amy@quiz.example' }];
  await run(bne('2027-01-08', 10));
  check('FMR26 an address on the unsubscribe list: nothing (the venue note\'s rule)', sent.length === 0, sent.length);

  section('D. Once, ever, and fails closed');
  world(); DOWN.vp_host_events = true;
  await run(bne('2027-01-08', 10));
  check('FMR27 the trail cannot be read: nothing sent', sent.length === 0, sent.length);
  DOWN = {};
  await run(bne('2027-01-08', 11));
  check('FMR28 ...the next hour it can: sent once', to('amy@quiz.example').length === 1, sent.length);
  world(); FAILPOST.vp_host_events = true;
  await run(bne('2027-01-08', 10));
  check('FMR29 the claim cannot be written: nothing sent', sent.length === 0, sent.length);
  world(); DOWN.vp_host_venues = true;
  await run(bne('2027-01-08', 10));
  check('FMR30 the venues cannot be read: nothing sent', sent.length === 0, sent.length);
  world(); DOWN.vp_host_bills = true;
  await run(bne('2027-01-08', 10));
  check('FMR31 the bills cannot be read: nothing sent', sent.length === 0, sent.length);
  world(); DOWN.vp_unsubscribes = true;
  var r31 = await run(bne('2027-01-08', 10));
  check('FMR32 the unsubscribe list cannot be read: held, nothing sent', sent.length === 0 && r31.held >= 1, [sent.length, r31]);
  world(); DOWN.vp_host_accounts = true;
  var r32 = await run(bne('2027-01-08', 10));
  check('FMR33 the hosts cannot be read: nothing sent, said', sent.length === 0 && !!r32.why, r32);
  world(); RESEND_DOWN = true;
  await run(bne('2027-01-08', 10));
  RESEND_DOWN = false;
  await run(bne('2027-01-08', 11));
  check('FMR34 a send that fails is written as failed and never tried again (claimed: never two)', rows('host_free_month_note_failed', HA).length === 1 && rows('host_free_month_note', HA).length === 1 && sent.length === 0, [rows('host_free_month_note_failed', HA).length, sent.length]);
  world(); DB.vp_host_events.push({ id: newId(), host_id: HA, action: 'host_free_month_note', detail: {}, at: new Date(bne('2027-01-08', 9)).toISOString() });
  await run(bne('2027-01-08', 10));
  check('FMR35 a claim already on the trail (sent, or tried): nothing', sent.length === 0, sent.length);
  world(); delete ENV.RESEND_API_KEY;
  var r35 = await run(bne('2027-01-08', 10));
  ENV.RESEND_API_KEY = 'k';
  check('FMR36 no Resend key: nothing claimed, nothing sent', sent.length === 0 && rows('host_free_month_note').length === 0 && !!r35.why, r35);

  section('E. The words');
  world();
  await run(bne('2027-01-08', 10));
  var mA = to('amy@quiz.example')[0] || {}, tA = text(mA);
  check('FMR37 from the venue note\'s sender (plain venueplay on hello@), replies to hello@', mA.from === 'venueplay <hello@send.venueplay.com.au>' && mA.reply_to === 'hello@venueplay.com.au' && SRC.indexOf("const VPA_PROSPECT_FROM = 'venueplay <hello@send.venueplay.com.au>';") >= 0, [mA.from, mA.reply_to]);
  check('FMR38 the subject is the venue note\'s: "Your first month ends 13 January"', mA.subject === 'Your first month ends 13 January', mA.subject);
  check('FMR39 it says the last day and the first billed day', tA.indexOf('Your first month runs until Wednesday 13 January.') >= 0 && tA.indexOf('From Thursday 14 January it is $2.50 a team a month, for the teams you have set at each venue, billed a month ahead.') >= 0, tA);
  check('FMR40 the price is read from VPH_TEAM_RATE_CENTS, never typed (the render names no figure of its own)',
    /VPH_TEAM_RATE_CENTS/.test(String(vphRenderFreeMonthNote)) && !/2\.50|250/.test(String(vphRenderFreeMonthNote)), 'vphRenderFreeMonthNote');
  check('FMR41 by hand (VPH_HOST_CARD unset): the host page\'s own words, no card', tA.indexOf("We send each month's bill before that month starts, and it shows on your host page.") >= 0 && !/card/i.test(tA), tA);
  check('FMR42 how to change teams or take a venue off: the host page, linked', tA.indexOf('To change a team count or take a venue off, use your host page') >= 0 && mA.html.indexOf('https://www.venueplay.com.au/app/host-plan.html') >= 0, tA);
  check('FMR43 questions: reply, or the number, which is in the foot ONCE with its hours', tA.indexOf('Questions? Just reply to this email, or call us on the number below.') >= 0 &&
    tA.split('07 5228 3667').length === 2 && tA.indexOf('Monday to Friday, 9am to 5pm (Brisbane time)') >= 0, tA);
  check('FMR44 no "free" anywhere, no em dash, "venueplay" lowercase, says Hi Amy', !/free/i.test(tA + mA.subject) && !/\u2014/.test(mA.html + tA) && !/VenuePlay|Venueplay/.test(mA.html) && tA.indexOf('Hi Amy,') >= 0, tA);
  check('FMR45 the mail app\'s own Unsubscribe header, as the venue note', !!(mA.headers && mA.headers['List-Unsubscribe']), mA.headers);
  world(); ENV.VPH_HOST_CARD = 'cards';
  await run(bne('2027-01-08', 10));
  check('FMR46 VPH_HOST_CARD "cards" (nothing is ever charged): still the hand words', text(to('amy@quiz.example')[0]).indexOf("We send each month's bill before that month starts") >= 0 && !/card/i.test(text(to('amy@quiz.example')[0])), text(to('amy@quiz.example')[0]));
  world(); ENV.VPH_HOST_CARD = 'charge';
  await run(bne('2027-01-08', 10));
  var tC = text(to('amy@quiz.example')[0]), hC = (to('amy@quiz.example')[0] || {}).html || '';
  /* R14 (24 Dec 2026, review-t8 MUST (b)): a 14 January free_until is before VPH_CARD_FIRST_DAY (1 Feb 2027), so the January
     bill goes by hand and the card is first charged on 14 February (vphCardFrom). The old pin here ("From Thursday 14 January
     we charge it") pinned a false sentence. */
  check('FMR47 VPH_HOST_CARD "charge", no card yet: add one on the host page, charged on the 14th from 14 February (Terms 12.4), nothing on the card before',
    tC.indexOf('To pay by card, add one on your host page before then. From Sunday 14 February we charge it on the 14th of each month for the month ahead, for the teams you have set, with a receipt by email. Nothing is charged to your card before then.') >= 0 && tC.indexOf('From Thursday 14 January we charge') < 0 && /Add your card/.test(hC), tC);
  world(); ENV.VPH_HOST_CARD = 'charge'; DB.vp_host_accounts[0].card_pm_id = 'pm_1';
  await run(bne('2027-01-08', 10));
  var tD = text(to('amy@quiz.example')[0]);
  check('FMR48 ...a card already saved: "Your card is saved", no Add button', tD.indexOf('Your card is saved. From Sunday 14 February we charge it on the 14th of each month for the month ahead') >= 0 && tD.indexOf('From Thursday 14 January we charge') < 0 && !/Add your card/.test((to('amy@quiz.example')[0] || {}).html || ''), tD);
  delete ENV.VPH_HOST_CARD;

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
