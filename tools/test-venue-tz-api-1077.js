/* EVERY DATE A VENUE SEES IS ON ITS OWN CLOCK (INBOX 1077, Dean 3 Dec 2026: "check every time a venue or player sees
   uses the venue's own time zone with daylight saving; list any that use Brisbane or a fixed +10").

   The billing Worker named a leaving venue's last WEEKDAY from the venue's clock (vpaLocalWeekday) but its DATE from
   Brisbane's (vpaFmtDate). A Perth venue whose period ends at midnight Brisbane (10pm Perth the day before) was told
   "Wednesday, 24 September" when 24 September is a Thursday; a Sydney end between 11pm and midnight Brisbane in
   daylight saving the same the other way. vpaLocalDateWords puts both words on one clock.

   AND ON THE RIGHT NIGHT (review of INBOX 1077, 3 Dec 2026): an /add-card subscription ends at 11:59:59pm BRISBANE,
   already the next day in Sydney/Melbourne/Hobart/Adelaide in daylight saving, and the venue plays on until 3am its own
   time. So every "last day" words its weekday and date from vpaLastNightTs (one second before 5 hours before the end)
   on the venue's clock: section 4. Section 5 runs it against the game Worker's real switch-off (its own clock and
   3-5am window) in 10 zones for 18 end times, the daylight saving change days included.

   RUN, not read: the shipped Worker is evaluated here (as tools/test-cancel-reason.js does) and
     1. vpaLocalDateWords itself: Perth, Brisbane, Sydney, Melbourne, Hobart, Adelaide, Darwin, Auckland, the first
        Sunday in October (daylight saving starts, 2am NSW) and the first Sunday in April (it ends, 3am back to 2am),
        no zone, a zone that cannot be read, no time stamp; and for every hour of a year in every zone, the weekday
        and the date name the SAME day
     2. vpbCancelVenue, the cancel button: the date in the answer and in the confirmation email is the venue's own,
        from its timezone, or its postcode when the row has none
     3. vpaHandleVenueDetail, HQ's venue panel: "Last day" pairs the weekday and date from one clock
     4. vpaLastNightTs: an 11:59:59pm Brisbane end and a 00:00 Brisbane end name the venue's last NIGHT in Perth,
        Brisbane, Sydney, Adelaide, Darwin and Auckland, on the daylight saving start and end days too
     5. vpaLastNightTs against the game Worker's real switch-off: 10 zones x 18 end times
     6. vpbAccountSummary + the billing page's cancelling banner: the venue's last night on its clock

   Run from the repo root:  jsc tools/test-venue-tz-api-1077.js
*/
var SRC = 'venueplay-backend/worker/venueplay-api-FULL.js';
var src = readFile(SRC)
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {}, error: function () {}, warn: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) {
  ran++;
  if (ok) print('  ok   ' + name);
  else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; }
}
function S(iso) { return Math.floor(Date.parse(iso) / 1000); }
var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function dayOfWords(words) {   // "24 September 2026" -> "Thursday", by the calendar alone
  var m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(words || ''); if (!m) return '?';
  return DAYS[new Date(Date.UTC(+m[3], MONTHS.indexOf(m[2]), +m[1])).getUTCDay()];
}

print('\n1. vpaLocalDateWords: the venue\'s own date');
check('the helper is in the Worker', typeof vpaLocalDateWords === 'function');
var BNE_MIDNIGHT_24SEP = S('2026-09-23T14:00:00Z');   // 00:00 Thu 24 Sep Brisbane = 10pm Wed 23 Sep Perth
check('Perth: a period ending at midnight Brisbane ends on Wednesday 23 September where the pub is',
      vpaLocalDateWords(BNE_MIDNIGHT_24SEP, 'Australia/Perth') === '23 September 2026', vpaLocalDateWords(BNE_MIDNIGHT_24SEP, 'Australia/Perth'));
check('...and the weekday the email names (vpaLocalWeekday) is that same day',
      vpaLocalWeekday(BNE_MIDNIGHT_24SEP, 'Australia/Perth') === dayOfWords(vpaLocalDateWords(BNE_MIDNIGHT_24SEP, 'Australia/Perth')),
      [vpaLocalWeekday(BNE_MIDNIGHT_24SEP, 'Australia/Perth'), vpaLocalDateWords(BNE_MIDNIGHT_24SEP, 'Australia/Perth')]);
check('Brisbane: the same instant is 24 September, as before', vpaLocalDateWords(BNE_MIDNIGHT_24SEP, 'Australia/Brisbane') === '24 September 2026');
check('the old Brisbane words beside a Perth weekday named two different days (the fault)',
      dayOfWords(vpaFmtDate(BNE_MIDNIGHT_24SEP)) !== vpaLocalWeekday(BNE_MIDNIGHT_24SEP, 'Australia/Perth'));

// Daylight saving in summer: 11:30pm Thursday 10 December Brisbane is 12:30am Friday 11 December in Sydney.
var DEC = S('2026-12-10T13:30:00Z');
check('Sydney in daylight saving: the INSTANT 11:30pm Brisbane on the 10th is the 11th on the Sydney calendar (the helper is a plain clock)', vpaLocalDateWords(DEC, 'Australia/Sydney') === '11 December 2026', vpaLocalDateWords(DEC, 'Australia/Sydney'));
check('...but a period ending then leaves Sydney its last NIGHT on Thursday the 10th (off at 3am Friday): vpaLastNightTs',
      vpaLocalDateWords(vpaLastNightTs(DEC), 'Australia/Sydney') === '10 December 2026' && vpaLocalWeekday(vpaLastNightTs(DEC), 'Australia/Sydney') === 'Thursday',
      [vpaLocalWeekday(vpaLastNightTs(DEC), 'Australia/Sydney'), vpaLocalDateWords(vpaLastNightTs(DEC), 'Australia/Sydney')]);
check('Brisbane vs Sydney, same instant: Brisbane still the 10th', vpaLocalDateWords(DEC, 'Australia/Brisbane') === '10 December 2026');
check('Melbourne and Hobart in summer: the 11th too', vpaLocalDateWords(DEC, 'Australia/Melbourne') === '11 December 2026' && vpaLocalDateWords(DEC, 'Australia/Hobart') === '11 December 2026');
check('Adelaide in summer (+10:30): midnight passed half an hour ago, the 11th', vpaLocalDateWords(DEC, 'Australia/Adelaide') === '11 December 2026');
check('Darwin (+9:30, no daylight saving): still the 10th', vpaLocalDateWords(DEC, 'Australia/Darwin') === '10 December 2026');
check('Perth (+8, no daylight saving): still the 10th', vpaLocalDateWords(DEC, 'Australia/Perth') === '10 December 2026');
check('Auckland in summer (+13): the 11th', vpaLocalDateWords(DEC, 'Pacific/Auckland') === '11 December 2026');
// The same instant in winter: 11:30pm Brisbane is 11:30pm Sydney, no gap.
var JUN = S('2026-06-10T13:30:00Z');
check('winter: Sydney and Brisbane name the same day at 11:30pm', vpaLocalDateWords(JUN, 'Australia/Sydney') === '10 June 2026' && vpaLocalDateWords(JUN, 'Australia/Brisbane') === '10 June 2026');

// Daylight saving starts: first Sunday in October, 4 Oct 2026, 2am AEST -> 3am AEDT (16:00Z on the 3rd).
check('DST start: 11:30pm Sat 3 Oct Sydney (13:30Z, still +10) is the 3rd in Sydney and Brisbane',
      vpaLocalDateWords(S('2026-10-03T13:30:00Z'), 'Australia/Sydney') === '3 October 2026' && vpaLocalDateWords(S('2026-10-03T13:30:00Z'), 'Australia/Brisbane') === '3 October 2026');
check('DST start: 1:59am Sunday 4 Oct Sydney (15:59Z), one minute before the change, is the 4th',
      vpaLocalDateWords(S('2026-10-03T15:59:00Z'), 'Australia/Sydney') === '4 October 2026');
check('the first night after it starts: 13:30Z on the 4th is 12:30am the 5th in Sydney, 11:30pm the 4th in Brisbane',
      vpaLocalDateWords(S('2026-10-04T13:30:00Z'), 'Australia/Sydney') === '5 October 2026' && vpaLocalDateWords(S('2026-10-04T13:30:00Z'), 'Australia/Brisbane') === '4 October 2026');
// Daylight saving ends: first Sunday in April, 4 Apr 2027, 3am AEDT -> 2am AEST (16:00Z on the 3rd).
check('DST end: 13:30Z on 3 Apr 2027 is 12:30am the 4th in Sydney (still +11), 11:30pm the 3rd in Brisbane',
      vpaLocalDateWords(S('2027-04-03T13:30:00Z'), 'Australia/Sydney') === '4 April 2027' && vpaLocalDateWords(S('2027-04-03T13:30:00Z'), 'Australia/Brisbane') === '3 April 2027');
check('the first night after it ends: 13:30Z on the 4th is 11:30pm the 4th in both',
      vpaLocalDateWords(S('2027-04-04T13:30:00Z'), 'Australia/Sydney') === '4 April 2027' && vpaLocalDateWords(S('2027-04-04T13:30:00Z'), 'Australia/Brisbane') === '4 April 2027');

check('no zone: Brisbane\'s words, exactly as vpaFmtDate', vpaLocalDateWords(DEC, null) === vpaFmtDate(DEC) && vpaLocalDateWords(DEC, '') === vpaFmtDate(DEC));
check('a zone that cannot be read: Brisbane\'s words, never blank', vpaLocalDateWords(DEC, 'Mars/Olympus') === vpaFmtDate(DEC), vpaLocalDateWords(DEC, 'Mars/Olympus'));
check('no time stamp: the same words vpaFmtDate gives ("your launch date"), never 1 January 1970',
      vpaLocalDateWords(0, 'Australia/Perth') === vpaFmtDate(0) && vpaLocalDateWords(null, 'Australia/Perth') === vpaFmtDate(null));
check('a time stamp passed as a string reads the same', vpaLocalDateWords(String(DEC), 'Australia/Sydney') === '11 December 2026');

var ZONES = ['Australia/Brisbane', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Hobart', 'Australia/Adelaide',
             'Australia/Darwin', 'Australia/Perth', 'Pacific/Auckland'];
var mismatch = [], from = S('2026-07-01T00:00:00Z');
ZONES.forEach(function (z) {
  for (var h = 0; h < 366 * 24; h++) {
    var t = from + h * 3600 + 1800;
    if (vpaLocalWeekday(t, z) !== dayOfWords(vpaLocalDateWords(t, z))) { mismatch.push(z + ' ' + new Date(t * 1000).toISOString()); if (mismatch.length > 3) break; }
  }
});
check('every hour of a year, in all eight zones (both daylight saving changes inside): weekday and date name the same day',
      mismatch.length === 0, mismatch);

print('\n2. vpbCancelVenue: the cancel button\'s date is the venue\'s own');
var ENV = { SUPABASE_URL: 'https://example.invalid' };
var row, calls;
function arm(extra, periodEnd) {
  row = { id: 'v1', name: 'The Royal Hotel', slug: 'the-royal', status: 'active', suspended_reason: null,
          cancel_at_period_end: false, max_players: 100, postcode: '4220', created_at: '2026-01-01T00:00:00Z' };
  for (var k in (extra || {})) row[k] = extra[k];
  calls = [];
  vpbRequireOwner = function () {
    var v = {}; for (var k2 in row) v[k2] = row[k2];
    return Promise.resolve({ account: { id: 'acct_1', plan: 'monthly', stripe_subscription_id: 'sub_1', contact_name: 'Jo' },
                             venues: [v], perms: null, owner: true, adminActor: null, authUserId: 'user_1' });
  };
  vpbOwnerOnly = function () { return null; };
  vpaSelect = function () { return Promise.resolve([]); };
  vpaPatch = function (env, table, q, body) { if (table === 'vp_venues') for (var k3 in body) row[k3] = body[k3]; return Promise.resolve({}); };
  vpaSyncAccountQuantity = function () {
    return Promise.resolve({ periodEnd: periodEnd, monthly: '$250.00', priceId: 'price_x', sub: { items: { data: [{ price: { unit_amount: 250 } }] } } });
  };
  vpaInsert = function () { return Promise.resolve({}); };
  vpaFireCancelAlert = function (env, o) { calls.push(['alert', o.ends]); return Promise.resolve(); };
  vpaFireCancelConfirm = function (env, o) { calls.push(['confirm', o.ends, o.endTs, o.timezone]); return Promise.resolve(); };
}
function cancelWith(extra, periodEnd) {
  arm(extra, periodEnd);
  var req = { json: function () { return Promise.resolve({ venue_id: 'v1' }); }, text: function () { return Promise.resolve('{"venue_id":"v1"}'); } };
  var out = null;
  vpbCancelVenue(req, ENV, function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  drainMicrotasks();
  var conf = calls.filter(function (c) { return c[0] === 'confirm'; })[0] || [];
  return { ends: out && out.body && out.body.ends, confirm: conf };
}
var perth = cancelWith({ postcode: '6000' }, BNE_MIDNIGHT_24SEP);   // no timezone on the row: from the postcode
check('Perth (postcode 6000, no zone saved): the answer says 23 September', perth.ends === '23 September 2026', perth);
check('...the confirmation email is handed the same date, with Perth as its clock for the weekday',
      perth.confirm[1] === '23 September 2026' && perth.confirm[3] === 'Australia/Perth', perth.confirm);
check('...and that weekday (named from the last night) and date are one day', dayOfWords(perth.confirm[1]) === vpaLocalWeekday(vpaLastNightTs(perth.confirm[2]), perth.confirm[3]),
      [perth.confirm[1], vpaLocalWeekday(vpaLastNightTs(perth.confirm[2]), perth.confirm[3])]);
var bris = cancelWith({ postcode: '4220' }, BNE_MIDNIGHT_24SEP);
check('Brisbane (4220), period ending at 00:00 Thursday 24 September: off at 3am that morning, so the last night is Wednesday 23 September',
      bris.ends === '23 September 2026' && bris.confirm[1] === '23 September 2026', bris);
var syd = cancelWith({ postcode: '2000', timezone: 'Australia/Sydney' }, DEC);
check('Sydney in daylight saving, period ending 11:30pm Brisbane on the 10th (12:30am Friday in Sydney): the last night is 10 December, a Thursday',
      syd.ends === '10 December 2026' && vpaLocalWeekday(vpaLastNightTs(syd.confirm[2]), syd.confirm[3]) === 'Thursday', syd);
// A checkout end at 4:00am Thursday 24 December PERTH (6:00am Brisbane; off at Perth's 4am sweep): Perth's last night is Wednesday 23, while on
// Brisbane's clock that same night is already the 24th. No zone saved: the postcode must give Perth.
var PERTH_0230 = S('2026-12-23T20:00:00Z');   // 4:00am Perth (name kept)
var perthNight = cancelWith({ postcode: '6000' }, PERTH_0230);
check('Perth (6000, no zone saved), an end at 4:00am Thu 24 Dec Perth: 23 December from the postcode\'s clock, not Brisbane\'s 24th',
      perthNight.ends === '23 December 2026' && perthNight.confirm[3] === 'Australia/Perth', perthNight);
var savedTz = cancelWith({ postcode: '4220', timezone: 'Australia/Perth' }, BNE_MIDNIGHT_24SEP);
check('a saved timezone wins over the postcode', savedTz.ends === '23 September 2026', savedTz);

print('\n3. vpaHandleVenueDetail: HQ\'s "Last day" is one day, not two');
if (typeof URL === 'undefined') {   // jsc has none: enough of one for a ?venue_id= read
  URL = function (u) { var q = u.indexOf('?'), sp = {}; if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
    this.searchParams = { get: function (k) { return sp[k] == null ? null : sp[k]; } }; };
}
vpaRequireAdmin = function () { return Promise.resolve({ actorId: 'a1', label: 'Dean' }); };
var DETAIL_TZ = 'Australia/Perth';
vpaSelect = function (env, table, q) {
  if (table === 'vp_venues' && /^id=eq\./.test(q)) return Promise.resolve([{ id: 'v1', name: 'The Pub', slug: 'the-pub', status: 'active',
    cancel_at_period_end: true, created_at: '2026-01-01T00:00:00Z', max_players: 40, founding_id: 'f1', timezone: DETAIL_TZ, postcode: '6000' }]);
  if (table === 'venueplay_founding') return Promise.resolve([{ id: 'f1', stripe_subscription_id: 'sub_1' }]);
  return Promise.resolve([]);
};
vpbStripeGet = function (env, path) {
  if (/^subscriptions\//.test(path)) return Promise.resolve({ id: 'sub_1', current_period_end: BNE_MIDNIGHT_24SEP, items: { data: [{ price: { id: 'p', unit_amount: 300 }, quantity: 40 }] } });
  return Promise.resolve({ data: [] });
};
vpaVenueStats = function () { return Promise.resolve(null); };
function detail() {
  var out = null;
  vpaHandleVenueDetail({ url: 'https://x.invalid/admin/venue-detail?venue_id=v1', headers: { get: function () { return null; } } }, ENV,
    function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  drainMicrotasks();
  return out;
}
var d1 = detail();
var ld = d1 && d1.body && d1.body.last_day;
check('Perth: "Wednesday, 23 September 2026", weekday and date from one clock',
      !!ld && ld.day === 'Wednesday' && ld.date === '23 September 2026', d1 && d1.body && (d1.body.last_day || d1.body.error));
DETAIL_TZ = 'Australia/Brisbane';
var d2 = detail(), ld2 = d2 && d2.body && d2.body.last_day;
check('Brisbane, period ending 00:00 Thursday 24 September: "Wednesday, 23 September 2026", the last night (off at 3am Thursday)',
      !!ld2 && ld2.day === 'Wednesday' && ld2.date === '23 September 2026', ld2);
DETAIL_TZ = 'Australia/Sydney';
var DETAIL_END = S('2026-12-24T13:59:59Z');   // 11:59:59pm Thursday 24 December Brisbane = 12:59:59am Friday in Sydney
vpbStripeGet = function (env, path) {
  if (/^subscriptions\//.test(path)) return Promise.resolve({ id: 'sub_1', current_period_end: DETAIL_END, items: { data: [{ price: { id: 'p', unit_amount: 300 }, quantity: 40 }] } });
  return Promise.resolve({ data: [] });
};
var d3 = detail(), ld3 = d3 && d3.body && d3.body.last_day;
check('Sydney in summer, an /add-card end at 11:59:59pm Brisbane: "Thursday, 24 December 2026", never Friday the 25th',
      !!ld3 && ld3.day === 'Thursday' && ld3.date === '24 December 2026', ld3);

DETAIL_TZ = 'Australia/Perth';
DETAIL_END = S('2026-12-23T20:00:00Z');   // 4:00am Thursday 24 December Perth = 6:00am Brisbane (off at Perth's 4am sweep)
var d4 = detail(), ld4 = d4 && d4.body && d4.body.last_day;
check('Perth, a checkout end at 4:00am Thu 24 Dec Perth: "Wednesday, 23 December 2026" on Perth\'s clock, never Brisbane\'s 24th',
      !!ld4 && ld4.day === 'Wednesday' && ld4.date === '23 December 2026', ld4);

print('\n4. vpaLastNightTs: the venue\'s last NIGHT, on every clock');
check('the helper is in the Worker', typeof vpaLastNightTs === 'function');
function night(endIso, tz) { var t = vpaLastNightTs(S(endIso)); return vpaLocalWeekday(t, tz) + ' ' + vpaLocalDateWords(t, tz); }
var SIX = ['Australia/Perth', 'Australia/Brisbane', 'Australia/Sydney', 'Australia/Adelaide', 'Australia/Darwin', 'Pacific/Auckland'];
// 11:59:59pm Brisbane Thursday 24 December 2026 (the /add-card end): every zone's last night is that Thursday.
SIX.forEach(function (z) {
  check('11:59:59pm Brisbane Thu 24 Dec, ' + z + ': Thursday 24 December', night('2026-12-24T13:59:59Z', z) === 'Thursday 24 December 2026', night('2026-12-24T13:59:59Z', z));
});
// 00:00 Brisbane Friday 25 December (a midnight end): every zone is off at 3am that morning, so Thursday 24.
SIX.forEach(function (z) {
  check('00:00 Brisbane Fri 25 Dec, ' + z + ': Thursday 24 December', night('2026-12-24T14:00:00Z', z) === 'Thursday 24 December 2026', night('2026-12-24T14:00:00Z', z));
});
// Daylight saving STARTS Sunday 4 Oct 2026 (Sydney/Adelaide +1 at 2am; Auckland started 27 Sep).
check('DST start day: an 11:59:59pm Brisbane end on Sunday 4 October is Sunday 4 October in Sydney and Adelaide (12:59:59am / 12:29:59am Monday there)',
      night('2026-10-04T13:59:59Z', 'Australia/Sydney') === 'Sunday 4 October 2026' && night('2026-10-04T13:59:59Z', 'Australia/Adelaide') === 'Sunday 4 October 2026',
      [night('2026-10-04T13:59:59Z', 'Australia/Sydney'), night('2026-10-04T13:59:59Z', 'Australia/Adelaide')]);
check('DST start: an 11:59:59pm Brisbane end on Saturday 3 October (before the change) is Saturday 3 October in Sydney, Perth and Darwin',
      night('2026-10-03T13:59:59Z', 'Australia/Sydney') === 'Saturday 3 October 2026' && night('2026-10-03T13:59:59Z', 'Australia/Perth') === 'Saturday 3 October 2026'
      && night('2026-10-03T13:59:59Z', 'Australia/Darwin') === 'Saturday 3 October 2026');
// Daylight saving ENDS Sunday 4 Apr 2027 (Sydney 3am back to 2am, 16:00Z on the 3rd).
check('DST end: an 11:59:59pm Brisbane end on Saturday 3 April 2027 (12:59:59am Sunday Sydney, still summer time) is Saturday 3 April',
      night('2027-04-03T13:59:59Z', 'Australia/Sydney') === 'Saturday 3 April 2027' && night('2027-04-03T13:59:59Z', 'Australia/Adelaide') === 'Saturday 3 April 2027',
      [night('2027-04-03T13:59:59Z', 'Australia/Sydney'), night('2027-04-03T13:59:59Z', 'Australia/Adelaide')]);
check('DST end: a 00:00 Brisbane end on Monday 5 April 2027 (winter again) is Sunday 4 April in Sydney and Brisbane',
      night('2027-04-04T14:00:00Z', 'Australia/Sydney') === 'Sunday 4 April 2027' && night('2027-04-04T14:00:00Z', 'Australia/Brisbane') === 'Sunday 4 April 2027');
check('a checkout end at 10:19am Wednesday 9 December Brisbane: Wednesday in Brisbane and Sydney',
      night('2026-12-09T00:19:00Z', 'Australia/Brisbane') === 'Wednesday 9 December 2026' && night('2026-12-09T00:19:00Z', 'Australia/Sydney') === 'Wednesday 9 December 2026');
check('no time stamp: passed through untouched (the words stay "your launch date")', vpaLastNightTs(0) === 0 && vpaLastNightTs(null) === null);
// An end between 3am and 5am on the venue's clock (checkout path only): the 4am sweep switches it off THAT morning.
check('a checkout end at 03:00 Brisbane Thu 24 Dec (4:00am Sydney summer): Sydney is off at the 4am sweep that morning, so its last night is Wednesday 23',
      night('2026-12-23T17:00:00Z', 'Australia/Sydney') === 'Wednesday 23 December 2026', night('2026-12-23T17:00:00Z', 'Australia/Sydney'));
check('...and an end at 4:59am Sydney (03:59 Brisbane) is Wednesday 23 too, an end at 6:30am Sydney is Thursday 24 (played that night)',
      night('2026-12-23T17:59:00Z', 'Australia/Sydney') === 'Wednesday 23 December 2026' && night('2026-12-23T19:30:00Z', 'Australia/Sydney') === 'Thursday 24 December 2026',
      [night('2026-12-23T17:59:00Z', 'Australia/Sydney'), night('2026-12-23T19:30:00Z', 'Australia/Sydney')]);

print('\n5. The helper against the REAL switch-off: the game Worker\'s own clock and window, 10 zones x 18 ends');
/* The game Worker's sweepEndingVenues switches a marked venue off at the first hourly cron run (crons "0 * * * *",
   about 42 seconds past the hour) where venueLocalHour(sweepEndingTz(v)) is in its window (a readable v.timezone is used as it is). Both are LIFTED from the shipped
   game Worker (venueLocalHour run on a pinned clock, the window bounds read from the filter), so a change to either
   turns these red. The venue's true last night = the calendar day before the morning it is switched off, on its clock. */
var GSRC = readFile('venueplay-backend/worker/venueplay-game.js');
var vlhSrc = (/\nfunction venueLocalHour\(tz\) \{[\s\S]*?\n\}\n/.exec(GSRC) || [''])[0];
var win = /const h = venueLocalHour\(sweepEndingTz\(v\)\);\s*return h >= (\d+) && h <= (\d+);/.exec(GSRC);
check('the game Worker\'s venueLocalHour and its 3-5 window are found', !!vlhSrc && !!win && win[1] === '3' && win[2] === '5', win && [win[1], win[2]]);
var PIN = 0;
function PinnedDate(a) { return arguments.length ? new Date(a) : new Date(PIN * 1000); }
var gameHourAt = new Function('Date', vlhSrc + '\nreturn venueLocalHour;')(PinnedDate);
var WLO = win ? +win[1] : 3, WHI = win ? +win[2] : 5;
function trueNight(endTs, tz) {
  for (var k = Math.floor(endTs / 3600); k < Math.floor(endTs / 3600) + 50; k++) {
    var tick = k * 3600 + 42;
    if (tick < endTs) continue;
    PIN = tick;
    var h = gameHourAt(tz);
    if (h >= WLO && h <= WHI) return vpaAddDays(vpaLocalDate(tick, tz), -1);
  }
  return '?';
}
var TEN = ['Australia/Perth', 'Australia/Darwin', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Sydney', 'Australia/Melbourne',
           'Australia/Hobart', 'Pacific/Auckland', 'Australia/Broken_Hill', 'Australia/Lord_Howe'];
var ENDS = [
  ['11:59:59pm Bne Thu 24 Dec', '2026-12-24T13:59:59Z'], ['00:00 Bne Thu 24 Dec', '2026-12-23T14:00:00Z'],
  ['03:00 Bne Thu 24 Dec', '2026-12-23T17:00:00Z'], ['10:19am Bne Wed 23 Dec', '2026-12-23T00:19:00Z'],
  ['DST start instant (2am Sydney Sun 4 Oct)', '2026-10-03T16:00:00Z'],
  ['00:00 Bne Sat 3 Oct', '2026-10-02T14:00:00Z'], ['00:00 Bne Sun 4 Oct', '2026-10-03T14:00:00Z'], ['00:00 Bne Mon 5 Oct', '2026-10-04T14:00:00Z'],
  ['11:59:59pm Bne Sat 3 Oct', '2026-10-03T13:59:59Z'], ['11:59:59pm Bne Sun 4 Oct', '2026-10-04T13:59:59Z'], ['11:59:59pm Bne Mon 5 Oct', '2026-10-05T13:59:59Z'],
  ['DST end instant (3am Sydney Sun 5 Apr)', '2026-04-04T16:00:00Z'],
  ['00:00 Bne Sat 4 Apr', '2026-04-03T14:00:00Z'], ['00:00 Bne Sun 5 Apr', '2026-04-04T14:00:00Z'], ['00:00 Bne Mon 6 Apr', '2026-04-05T14:00:00Z'],
  ['11:59:59pm Bne Sat 4 Apr', '2026-04-04T13:59:59Z'], ['11:59:59pm Bne Sun 5 Apr', '2026-04-05T13:59:59Z'], ['11:59:59pm Bne Mon 6 Apr', '2026-04-06T13:59:59Z']];
var cells = 0, misses = [], bneRowsRight = 0, bneRows = 0;
ENDS.forEach(function (e) {
  TEN.forEach(function (z) {
    var t = S(e[1]), said = vpaLocalDate(vpaLastNightTs(t), z), real = trueNight(t, z);
    cells++;
    if (/^(11:59:59pm|00:00) Bne/.test(e[0])) { bneRows++; if (said === real) bneRowsRight++; }
    if (said !== real) misses.push(e[0] + ' ' + z + ': said ' + said + ', last night ' + real);
  });
});
check('every one of the ' + cells + ' cells names the night the venue really gets (was 8 wrong at 3 hours: ends 3:00:01 to 5:00 local)', misses.length === 0, misses);
check('every 11:59:59pm and 00:00 Brisbane end (both daylight saving change days included) is right in all 10 zones', bneRows === 140 && bneRowsRight === 140, [bneRowsRight, bneRows]);
check('an /add-card end (11:59:59pm Bne Thu 24 Dec) in Auckland (2:59:59am Fri there, off at 3am): Thursday 24 December',
      vpaLocalDate(vpaLastNightTs(S('2026-12-24T13:59:59Z')), 'Pacific/Auckland') === '2026-12-24' && trueNight(S('2026-12-24T13:59:59Z'), 'Pacific/Auckland') === '2026-12-24');


print('\n6. The billing page\'s "set to cancel. It stays live until X": the venue\'s last night, on its clock');
/* vpbAccountSummary (/account/summary) RUN with a stubbed owner and Stripe; then the billing.html banner lines LIFTED and
   run on its answer, so the page and the Worker are checked together. */
var SUM_END = 0, SUM_VENUES = [];
vpbRequireOwner = function () { return Promise.resolve({ account: { id: 'f1', plan: 'monthly', stripe_subscription_id: 'sub_1', status: 'active' }, venues: SUM_VENUES, otherAccounts: [] }); };
vpbStripeGet = function (env, path) {
  if (/^subscriptions\//.test(path)) return Promise.resolve({ id: 'sub_1', status: 'active', customer: null, current_period_end: SUM_END, items: { data: [{ id: 'si_1', price: { id: 'p', unit_amount: 300 }, quantity: 40 }] } });
  return Promise.resolve({ data: [] });
};
function summary(end, venues) {
  SUM_END = end; SUM_VENUES = venues; var out = null;
  vpbAccountSummary({ url: 'https://x.invalid/account/summary', headers: { get: function () { return null; } }, json: function () { return Promise.resolve({}); } }, ENV,
    function (b, status) { return { body: b, status: status || 200 }; })
    .then(function (r) { out = r; }, function (e) { out = { body: { error: 'THREW ' + e }, status: 0 }; });
  drainMicrotasks();
  return out && out.body;
}
function venue(id, tz, pc, cancelling) { return { id: id, name: 'Pub ' + id, max_players: 40, pending_players: null, status: 'active', cancel_at_period_end: cancelling, timezone: tz, postcode: pc }; }
var BILLSRC = readFile('venueplay/app/billing.html');
var banner = /\n(\s*var lastNight = [^\n]*\n\s*var until = [^\n]*)\n/.exec(BILLSRC);
check('the billing page\'s banner lines are found', !!banner, null);
var bannerUntil = new Function('v', 'd', 'esc', (banner ? banner[1] : 'var until = "?";') + '\nreturn until;');
function escH(x) { return String(x == null ? '' : x); }
// Sydney summer checkout end at 12:30am Fri 25 Dec Sydney (11:30pm Thu 24 Brisbane): Brisbane's date is the 24th, the night is the 24th.
// Perth: a checkout end at 4:00am Thu 24 Dec Perth (6:00am Brisbane): Brisbane's date is the 24th, Perth's last night is Wednesday 23.
var PERTH_END = S('2026-12-23T20:00:00Z');
var s1 = summary(PERTH_END, [venue('w1', 'Australia/Perth', '6000', true), venue('w2', null, '6000', true), venue('w3', 'Australia/Perth', '6000', false)]);
var sv = (s1 && s1.venues) || [];
check('Perth, an end at 4:00am Thu 24 Dec Perth: the Worker sends "23 December 2026" for the cancelling venue (Brisbane\'s next_charge is the 24th)',
      sv[0] && sv[0].last_night_words === '23 December 2026' && s1.next_charge === '24 December 2026', s1 && (s1.error || [sv[0], s1.next_charge]));
check('...from the postcode when no zone is saved', sv[1] && sv[1].last_night_words === '23 December 2026', sv[1]);
check('...and nothing for a venue that is not cancelling', sv[2] && sv[2].last_night_words === null, sv[2]);
check('the page\'s banner says "It stays live until midnight on 23 December 2026", the emails\' date, not Brisbane\'s 24th',
      bannerUntil(sv[0] || {}, s1 || {}, escH) === ' until midnight on 23 December 2026', bannerUntil(sv[0] || {}, s1 || {}, escH));
// A Sydney checkout end at 1:30am Fri 25 Dec Sydney (12:30am Fri 25 Brisbane): Brisbane says 25th; the night is Thursday 24.
var s2 = summary(S('2026-12-24T14:30:00Z'), [venue('n1', 'Australia/Sydney', '2000', true)]);
check('Sydney, a checkout end at 1:30am Fri 25 Dec Sydney: banner "until midnight on 24 December 2026" (Brisbane\'s 25th before)',
      s2 && s2.next_charge === '25 December 2026' && bannerUntil(s2.venues[0], s2, escH) === ' until midnight on 24 December 2026', s2 && (s2.error || [s2.next_charge, s2.venues[0]]));
// The /add-card end at 11:59:59pm Brisbane Thu 24 Dec: the same date as before, everywhere.
var s3 = summary(S('2026-12-24T13:59:59Z'), [venue('a1', 'Australia/Sydney', '2000', true), venue('a2', 'Australia/Perth', '6000', true), venue('a3', 'Australia/Brisbane', '4000', true)]);
check('an /add-card end (11:59:59pm Brisbane): every zone\'s banner names 24 December, as it did',
      s3 && s3.venues.every(function (v) { return bannerUntil(v, s3, escH) === ' until midnight on 24 December 2026'; }), s3 && (s3.error || s3.venues));
check('an older Worker with no last_night_words: the banner still names next_charge', bannerUntil({}, { next_charge: '24 December 2026' }, escH) === ' until midnight on 24 December 2026');
/* MIDNIGHT ON THE NAMED DAY (Dean 4 Dec 2026, INBOX 1106/1113): the reply after Cancel says the same as the banner. */
check('MIDNIGHT: the page\'s reply after Cancel says "It stays live until midnight on <the night>."',
      BILLSRC.indexOf('var when = r.ends ? (" It stays live until midnight on " + r.ends + ".") : "";') !== -1, null);

print('');
print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
