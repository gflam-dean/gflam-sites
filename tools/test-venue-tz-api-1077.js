/* EVERY DATE A VENUE SEES IS ON ITS OWN CLOCK (INBOX 1077, Dean 3 Dec 2026: "check every time a venue or player sees
   uses the venue's own time zone with daylight saving; list any that use Brisbane or a fixed +10").

   The billing Worker named a leaving venue's last WEEKDAY from the venue's clock (vpaLocalWeekday) but its DATE from
   Brisbane's (vpaFmtDate). A Perth venue whose period ends at midnight Brisbane (10pm Perth the day before) was told
   "Wednesday, 24 September" when 24 September is a Thursday; a Sydney end between 11pm and midnight Brisbane in
   daylight saving the same the other way. vpaLocalDateWords puts both words on one clock.

   RUN, not read: the shipped Worker is evaluated here (as tools/test-cancel-reason.js does) and
     1. vpaLocalDateWords itself: Perth, Brisbane, Sydney, Melbourne, Hobart, Adelaide, Darwin, Auckland, the first
        Sunday in October (daylight saving starts, 2am NSW) and the first Sunday in April (it ends, 3am back to 2am),
        no zone, a zone that cannot be read, no time stamp; and for every hour of a year in every zone, the weekday
        and the date name the SAME day
     2. vpbCancelVenue, the cancel button: the date in the answer and in the confirmation email is the venue's own,
        from its timezone, or its postcode when the row has none
     3. vpaHandleVenueDetail, HQ's venue panel: "Last day" pairs the weekday and date from one clock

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
check('Sydney in daylight saving: 11:30pm Brisbane on the 10th is the 11th in Sydney', vpaLocalDateWords(DEC, 'Australia/Sydney') === '11 December 2026', vpaLocalDateWords(DEC, 'Australia/Sydney'));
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
check('...and that weekday and date are one day', dayOfWords(perth.confirm[1]) === vpaLocalWeekday(perth.confirm[2], perth.confirm[3]),
      [perth.confirm[1], vpaLocalWeekday(perth.confirm[2], perth.confirm[3])]);
var bris = cancelWith({ postcode: '4220' }, BNE_MIDNIGHT_24SEP);
check('Brisbane (4220): 24 September, unchanged', bris.ends === '24 September 2026' && bris.confirm[1] === '24 September 2026', bris);
var syd = cancelWith({ postcode: '2000', timezone: 'Australia/Sydney' }, DEC);
check('Sydney in daylight saving, period ending 11:30pm Brisbane on the 10th: 11 December, a Friday',
      syd.ends === '11 December 2026' && vpaLocalWeekday(syd.confirm[2], syd.confirm[3]) === 'Friday', syd);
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
check('Brisbane: "Thursday, 24 September 2026", as before', !!ld2 && ld2.day === 'Thursday' && ld2.date === '24 September 2026', ld2);

print('');
print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
