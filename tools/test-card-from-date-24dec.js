/* THE FIRST CARD CHARGE DAY IN THE HOST'S FIRST MONTH NOTE (R14, 24 Dec 2026; builds/review-t8-host-pause-line-24dec.md
   MUST (b) / SHOULD S1).

   Terms 12.4 and VPH_CARD_FIRST_DAY (2027-02-01): no card bill starts before that day (vphCardStart refuses one,
   vphCardChargeOne holds one); every bill before it goes by hand. The first month note (vphRenderFreeMonthNote) said
   "From <free_until> we charge it on <bill day>" in both card wordings, which is FALSE for a host whose free_until is
   before the guard (a 14 January host was told its card is charged from 14 January). The fix is ONE helper,
   vphCardFrom(freeUntil, billDay): the first bill day on or after BOTH free_until and VPH_CARD_FIRST_DAY, by the same
   vphAnnivAfter loop as the CARD HOLD email, and the two card sentences take their date from it. A host whose
   free_until is on or after the guard gets the same words, byte for byte. Only when the date moves does "Nothing is
   charged before then" become "Nothing is charged to your card before then" (the earlier bills are invoices).

   Runs the REAL billing Worker (tools/rig-billing-worker.js, the real constant). The guard's other values (unset,
   garbage, earlier, later) are run on the helper's own source with the constant swapped, nothing else changed.

   Run from the repo root:  jsc tools/test-card-from-date-24dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }

load('tools/rig-billing-worker.js');
/* The unsubscribe header's signing, as host-free-month-reminder-17dec.test.js does it (jsc has no WebCrypto). */
var __rnd = 7;
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');

/* The helper's own source, by brace count, so it can be run with the guard swapped. */
function fnSource(name) {
  var a = SRC.indexOf('\nfunction ' + name + '(');
  if (a < 0) return '';
  var b = SRC.indexOf('{', a), d = 0;
  for (var i = b; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}') { d--; if (d === 0) return SRC.slice(a + 1, i + 1); } }
  return '';
}
var HELPER = fnSource('vphCardFrom');
function helperWith(guard) {
  if (!HELPER) return function () { throw new Error('no vphCardFrom in the Worker'); };
  return new Function('VPH_CARD_FIRST_DAY', HELPER + '\nreturn vphCardFrom;')(guard);
}
function tryRun(f) { try { return { v: f() }; } catch (e) { return { threw: String(e && e.message || e) }; } }
var real = (typeof vphCardFrom === 'function') ? vphCardFrom : function () { throw new Error('no vphCardFrom'); };
function long(d) { return vpaBneLongDate(vpaBneDayStartMs(d)); }

section('1. THE HELPER, THE REAL GUARD (VPH_CARD_FIRST_DAY ' + (/\nconst VPH_CARD_FIRST_DAY = '([^']*)';/.exec(SRC) || [])[1] + ')');
check('CF01 the guard is still one constant, 2027-02-01, and vphCardFrom is defined once', /\nconst VPH_CARD_FIRST_DAY = '2027-02-01';/.test(SRC) && SRC.split('\nfunction vphCardFrom(').length === 2 && typeof vphCardFrom === 'function');
check('CF02 the helper reads the real guard and the real vphAnnivAfter loop (no second guard, no second loop rule)',
  /VPH_CARD_FIRST_DAY/.test(HELPER) && /vphAnnivAfter\(/.test(HELPER) && !/'20\d\d-\d\d-\d\d'/.test(HELPER), HELPER);
var CASES = [
  ['2027-01-01', 1, '2027-02-01', 'free_until 1 Jan -> 1 Feb'],
  ['2027-01-14', 14, '2027-02-14', 'free_until 14 Jan -> 14 Feb'],
  ['2027-01-31', 31, '2027-02-28', 'free_until 31 Jan, bill day 31 -> 28 Feb (the short month\'s last day)'],
  ['2027-01-30', 30, '2027-02-28', 'free_until 30 Jan, bill day 30 -> 28 Feb'],
  ['2026-12-31', 31, '2027-02-28', 'Dec year end: free_until 31 Dec 2026 -> past 31 Jan to 28 Feb 2027 (two steps)'],
  ['2026-12-14', 14, '2027-02-14', 'Dec year end: free_until 14 Dec 2026 -> 14 Feb 2027'],
  ['2027-02-01', 1, '2027-02-01', 'free_until 1 Feb (the guard day itself): unchanged'],
  ['2027-02-20', 20, '2027-02-20', 'free_until 20 Feb: unchanged'],
  ['2027-02-28', 31, '2027-02-28', 'free_until 28 Feb, bill day 31: unchanged'],
  ['2028-02-29', 29, '2028-02-29', 'leap day free_until 29 Feb 2028: unchanged'],
  ['2027-12-31', 31, '2027-12-31', 'free_until 31 Dec 2027: unchanged']];
CASES.forEach(function (c, i) {
  var r = tryRun(function () { return real(c[0], c[1]); });
  check('CF' + (10 + i) + ' ' + c[3], r.v === c[2], r);
});

section('2. THE GUARD MOVED (the helper\'s own source, only the constant swapped)');
var r;
r = tryRun(function () { return helperWith('2026-01-01')('2027-01-14', 14); });
check('CF30 guard earlier (2026-01-01, as good as off): free_until itself', r.v === '2027-01-14', r);
r = tryRun(function () { return helperWith('2026-01-01')('2026-12-31', 31); });
check('CF31 guard earlier: a December free_until is itself too', r.v === '2026-12-31', r);
r = tryRun(function () { return helperWith('2028-03-01')('2028-01-31', 29); });
check('CF32 leap year: guard 1 Mar 2028, bill day 29 from 31 Jan... -> 29 Feb is before it, so 29 Mar', r.v === '2028-03-29', r);
r = tryRun(function () { return helperWith('2028-02-01')('2028-01-31', 31); });
check('CF33 leap year: guard 1 Feb 2028, bill day 31 from 31 Jan -> 29 Feb 2028', r.v === '2028-02-29', r);
r = tryRun(function () { return helperWith('2028-01-01')('2027-12-14', 14); });
check('CF34 year end: guard 1 Jan 2028, free_until 14 Dec 2027 -> 14 Jan 2028', r.v === '2028-01-14', r);
r = tryRun(function () { return helperWith('')('2027-01-14', 14); });
check('CF35 guard unset (empty): throws (the note\'s words are made before its claim, so nothing is sent)', !!r.threw, r);
r = tryRun(function () { return helperWith(undefined)('2027-01-14', 14); });
check('CF36 guard undefined: throws', !!r.threw, r);
r = tryRun(function () { return helperWith('soon')('2027-01-14', 14); });
check('CF37 guard garbage ("soon", which sorts after every date): throws, never a date 13 months out', !!r.threw, r);
r = tryRun(function () { return helperWith('2027-2-1')('2027-01-14', 14); });
check('CF38 guard garbage (2027-2-1, not YYYY-MM-DD): throws', !!r.threw, r);
r = tryRun(function () { return helperWith('2031-01-01')('2027-01-14', 14); });
check('CF39 guard more than a year past free_until: throws (no card day to name)', !!r.threw, r);
r = tryRun(function () { return real('', 14); });
check('CF40 no free_until: throws', !!r.threw, r);
r = tryRun(function () { return real('2027-01-14', 0); });
check('CF41 no bill day (0): throws', !!r.threw, r);
r = tryRun(function () { return real('2027-01-14', 32); });
check('CF42 bill day 32: throws', !!r.threw, r);

section('3. THE WORDS (the real vphRenderFreeMonthNote, html and plain text)');
ENV.VPH_HOST_PLAN = '1';
function note(fu, bd, pay) {
  var m = vphRenderFreeMonthNote(ENV, { firstName: 'Amy', tradingName: 'Quiz Co', last: vphAddDays(fu, -1), freeUntil: fu, billDay: bd, pay: pay, email: 'amy@quiz.example' });
  return { html: m.html, subject: m.subject, text: helpPlainFromHtml(m.html) };
}
function oldCard(fu, bd) { return 'To pay by card, add one on your host page before then. From ' + long(fu) + ' we charge it on ' + vphBillDayWords(bd) + ' for the month ahead, for the teams you have set, with a receipt by email. Nothing is charged before then.'; }
function oldSaved(fu, bd) { return 'Your card is saved. From ' + long(fu) + ' we charge it on ' + vphBillDayWords(bd) + ' for the month ahead, for the teams you have set. You get a receipt by email.'; }
var t;
t = note('2027-01-14', 14, 'card').text;
check('CF50 14 Jan host, no card: "From Sunday 14 February we charge it on the 14th ... Nothing is charged to your card before then."',
  t.indexOf('To pay by card, add one on your host page before then. From Sunday 14 February we charge it on the 14th of each month for the month ahead, for the teams you have set, with a receipt by email. Nothing is charged to your card before then.') >= 0, t);
check('CF51 ...and never "From Thursday 14 January we charge it" (the false sentence)', t.indexOf('From Thursday 14 January we charge') < 0 && t.indexOf('Nothing is charged before then') < 0, t);
check('CF52 ...the first month and the rate still say 14 January (only the card date moves)', t.indexOf('Your first month runs until Wednesday 13 January. From Thursday 14 January it is ') >= 0, t);
t = note('2027-01-14', 14, 'card_saved').text;
check('CF53 14 Jan host, card saved: "Your card is saved. From Sunday 14 February we charge it on the 14th"',
  t.indexOf('Your card is saved. From Sunday 14 February we charge it on the 14th of each month for the month ahead, for the teams you have set. You get a receipt by email.') >= 0 && t.indexOf('From Thursday 14 January we charge') < 0, t);
t = note('2027-01-01', 1, 'card').text;
check('CF54 1 Jan host: "From Monday 1 February we charge it on the 1st"', t.indexOf('From Monday 1 February we charge it on the 1st of each month') >= 0 && t.indexOf('Nothing is charged to your card before then.') >= 0, t);
t = note('2027-01-31', 31, 'card').text;
check('CF55 31 Jan host, bill day 31: "From Sunday 28 February we charge it on the 31st of each month (the last day of a shorter month)"',
  t.indexOf('From Sunday 28 February we charge it on the 31st of each month (the last day of a shorter month)') >= 0, t);
t = note('2026-12-31', 31, 'card_saved').text;
check('CF56 31 Dec 2026 host (year end): "From Sunday 28 February we charge it"', t.indexOf('Your card is saved. From Sunday 28 February we charge it on the 31st') >= 0, t);
/* Every date shown is the helper's date (a change to one side alone goes red). */
check('CF57 the date in the card sentence is long(vphCardFrom(...)) for every case above',
  CASES.every(function (c) { var q = tryRun(function () { return note(c[0], c[1], 'card').text.indexOf('From ' + long(real(c[0], c[1])) + ' we charge it on ' + vphBillDayWords(c[1])) >= 0; }); return q.v === true; }));

section('4. ON OR AFTER THE GUARD: UNCHANGED, BYTE FOR BYTE');
['2027-02-01:1', '2027-02-20:20', '2027-02-28:31', '2028-02-29:29', '2027-12-31:31'].forEach(function (s, i) {
  var fu = s.split(':')[0], bd = +s.split(':')[1];
  var c = note(fu, bd, 'card'), d = note(fu, bd, 'card_saved');
  check('CF' + (60 + i) + ' free_until ' + fu + ': the old card and card saved sentences exactly, in html and text, no "to your card"',
    c.text.indexOf(oldCard(fu, bd)) >= 0 && c.html.indexOf(oldCard(fu, bd)) >= 0 && d.text.indexOf(oldSaved(fu, bd)) >= 0 && d.html.indexOf(oldSaved(fu, bd)) >= 0 &&
    c.html.indexOf('to your card') < 0 && d.html.indexOf('to your card') < 0, [c.text, d.text]);
});
var e1 = note('2027-02-20', 20, 'card').html;
check('CF66 free_until 20 Feb, html pinned: the whole card paragraph exactly as the old code made it',
  e1.indexOf('<p style="margin:14px 0 0;font-size:16px;line-height:1.6;color:#3a3a44">' + oldCard('2027-02-20', 20) + '</p>') >= 0, e1);

section('5. THE HAND WORDING NEVER ASKS THE HELPER');
r = tryRun(function () { return note('2027-01-14', null, 'hand').text; });
check('CF70 hand wording with no bill day: no throw, the host page\'s own words, no card', !r.threw && r.v.indexOf("We send each month's bill before that month starts, and it shows on your host page.") >= 0 && !/card/i.test(r.v), r);
r = tryRun(function () { return note('2027-01-14', 0, 'card').text; });
check('CF71 card wording with no bill day: throws (the sweep then claims nothing and sends nothing)', !!r.threw, r);

section('6. THE SWEEP, END TO END (a 14 January host and a 20 February host, VPH_HOST_CARD charge)');
function bne(d, hh) { return Date.parse(d + 'T00:00:00Z') - 10 * 36e5 + hh * 36e5 + 30 * 6e4; }
function world(start, pm) {
  DB = {}; sent.length = 0;
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_FREE_MONTH_REMINDER = '1'; ENV.VPH_HOST_CARD = 'charge';
  DB.vp_host_accounts = [{ id: '38000000-0000-4000-8000-000000000001', auth_user_id: null, trading_name: 'Quiz Co', contact_name: 'Amy Brown', email: 'amy@quiz.example', mobile: null,
    status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null, src: 'hq', created_at: '2026-11-01T00:00:00Z', ended_at: null, card_pm_id: pm || null }];
  DB.vp_venues = [{ id: '38000000-0000-4000-8000-000000000101', name: 'Pub', founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000' }];
  DB.vp_host_venues = [{ id: '38000000-0000-4000-8000-000000000301', host_id: '38000000-0000-4000-8000-000000000001', venue_id: '38000000-0000-4000-8000-000000000101', games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: 'active', started_at: new Date(bne(start, 11)).toISOString() }];
  DB.vp_host_bills = []; DB.vp_unsubscribes = []; DB.vp_admin_audit = [];
  DB.vp_host_events = [{ id: newId(), host_id: '38000000-0000-4000-8000-000000000001', action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: new Date(bne(start, 10)).toISOString() }];
}
(async function () {
  world('2026-12-14');
  await vphFreeMonthNoteSweep(ENV, bne('2027-01-08', 10));
  var m = sent[0] || {}, tx = String(m.text || '');
  check('CF80 the 14 January host\'s note, as sent: card from Sunday 14 February, nothing charged to the card before then',
    sent.length === 1 && tx.indexOf('From Sunday 14 February we charge it on the 14th of each month') >= 0 && tx.indexOf('Nothing is charged to your card before then.') >= 0 && tx.indexOf('From Thursday 14 January we charge') < 0, tx);
  world('2027-01-20');
  await vphFreeMonthNoteSweep(ENV, bne('2027-02-17', 10));
  m = sent[0] || {}; tx = String(m.text || '');
  check('CF81 the 20 February host\'s note, as sent: the old sentence exactly', sent.length === 1 && tx.indexOf(oldCard('2027-02-20', 20)) >= 0, [sent.length, tx]);
  delete ENV.VPH_HOST_CARD; delete ENV.VPH_FREE_MONTH_REMINDER;

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
