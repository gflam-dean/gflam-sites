/* THE GAME SIDE ON THE VENUE'S OWN CLOCK (INBOX 1077, Dean 3 Dec 2026: "check every time a venue or player sees uses
   the venue's own time zone with daylight saving; list any that use Brisbane or a fixed +10").

   Two faults, each RUN here rather than read:
   1. "Your next trivia night is available from ..." (the once-a-week rule) named the day on Brisbane's calendar, in the
      game Worker (checkWeeklyFormatLimit) and in the console's mirror (venueplay/app/vp-weekly.js). A Perth night
      started after 10pm, or a Sydney one after midnight in daylight saving, was told the wrong day.
   2. The TV took its clock ONLY from a members draw row (VENUE_TZ, default Brisbane). A venue with no members draw
      kept Brisbane's clock, so in Perth What's on and tonight's raffle turned to tomorrow at 10pm. /screen now hands
      the TV the venue's own zone, and tv.html takes it.

   Runs the REAL game Worker on tools/rig-game-worker.js, the REAL vp-weekly.js, and tv.html's REAL loadScreen()
   (lifted, every page global it touches answered by a stand-in that records what it was given).

   Run from the repo root:  jsc tools/test-venue-tz-game-1077.js
*/
load('tools/rig-game-worker.js');
load('venueplay/app/vp-weekly.js');

var HOUR = 3600 * 1000, DAY = 24 * HOUR;
var SESSION = '33333333-3333-4333-8333-333333333333', OTHER = '44444444-4444-4444-8444-444444444444';
function iso(ms) { return new Date(ms).toISOString(); }
function world(venue) {
  DB = {
    vp_venues: [Object.assign({ id: VENUE, name: 'The Pub', slug: 'the-pub', status: 'active', weekly_limit_off: false,
      last_trivia_session_id: OTHER, last_musical_session_id: OTHER,
      night_pass_format: null, night_pass_until: null, night_pass_granted_at: null, night_pass_granted_by: null,
      night_pass_used_at: null, night_pass_used_format: null, night_pass_used_session: null }, venue)],
    vp_sessions: [{ id: SESSION, venue_id: VENUE, status: 'lobby', opened_at: iso(NOWMS - 600000) }],
    vp_games: [], vp_players: [], vp_admin_audit: [], vp_venue_settings: [], vp_venue_screen: [], v_vp_screen_draws: [],
  };
  LOG.length = 0;
}
async function refusal(venue) {
  world(venue);
  var s = Object.assign({}, DB.vp_sessions[0]);
  return await checkWeeklyFormatLimit(ENV, s, true);
}
function dayIn(msg) { var m = /available from (\d{4}-\d{2}-\d{2})/.exec(msg || ''); return m ? m[1] : null; }

(async function () {
  print('\n1. the once-a-week rule names the venue\'s own day');
  // Spring: NOWMS 19 Sep 2026 (rig). Last trivia 17 Sep 14:30Z = 10:30pm Thu Perth = 12:30am Fri Brisbane.
  NOWMS = Date.parse('2026-09-19T09:30:00.000Z');
  var last = Date.parse('2026-09-17T14:30:00.000Z');
  var perth = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Perth' });
  show('Perth, trivia started 10:30pm Thursday: next night from Thursday 24 September (not Brisbane\'s Friday 25th)',
       dayIn(perth) === '2026-09-24', perth);
  show('the venue row is read WITH its timezone',
       LOG.some(function (l) { return /^GET vp_venues\?/.test(l) && /select=[^&]*timezone/.test(l); }), LOG.filter(function (l) { return /vp_venues/.test(l); }).join(' | '));
  var bris = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Brisbane' });
  show('Brisbane, the same instant: Friday 25 September, as before', dayIn(bris) === '2026-09-25', bris);
  var none = await refusal({ last_trivia_at: iso(last), timezone: null });
  show('no zone saved: Brisbane\'s day, as before', dayIn(none) === '2026-09-25', none);
  var badz = await refusal({ last_trivia_at: iso(last), timezone: 'Mars/Olympus' });
  show('a zone that cannot be read: Brisbane\'s day, and the refusal still stands', dayIn(badz) === '2026-09-25', badz);

  // Summer: last trivia 3 Dec 13:30Z = 12:30am Fri 4 Dec Sydney (daylight saving) = 11:30pm Thu 3 Dec Brisbane.
  NOWMS = Date.parse('2026-12-05T09:30:00.000Z');
  last = Date.parse('2026-12-03T13:30:00.000Z');
  var syd = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Sydney' });
  show('Sydney in daylight saving, a night that started 12:30am Friday: next from Friday 11 December, not Brisbane\'s Thursday 10th',
       dayIn(syd) === '2026-12-11', syd);
  var bris2 = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Brisbane' });
  show('Brisbane vs Sydney, same instant: Brisbane says Thursday 10 December', dayIn(bris2) === '2026-12-10', bris2);
  var adl = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Adelaide' });
  show('Adelaide in summer (+10:30): 12:00am Friday, so Friday 11 December', dayIn(adl) === '2026-12-11', adl);
  var nz = await refusal({ last_trivia_at: iso(last), timezone: 'Pacific/Auckland' });
  show('Auckland in summer (+13): 2:30am Friday, so Friday 11 December', dayIn(nz) === '2026-12-11', nz);
  var dwn = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Darwin' });
  show('Darwin (+9:30): 11pm Thursday, so Thursday 10 December', dayIn(dwn) === '2026-12-10', dwn);

  // Daylight saving starts in the week: last trivia Sat 3 Oct 2026 13:30Z = 11:30pm Sat Sydney (+10). Seven days on is
  // 10 Oct 13:30Z = 12:30am Sun 11 Oct Sydney (+11, saving began 4 Oct 2am) but 11:30pm Sat 10 Oct Brisbane.
  NOWMS = Date.parse('2026-10-05T09:30:00.000Z');
  last = Date.parse('2026-10-03T13:30:00.000Z');
  var dstOn = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Sydney' });
  show('daylight saving starts inside the week (first Sunday in October): Sydney\'s day is Sunday 11 October',
       dayIn(dstOn) === '2026-10-11', dstOn);
  // Daylight saving ends in the week: last trivia Sat 3 Apr 2027 13:30Z = 12:30am Sun 4 Apr Sydney (+11). Seven days on
  // is 10 Apr 13:30Z = 11:30pm Sat 10 Apr Sydney (+10 again, saving ended 4 Apr 3am) and Brisbane.
  NOWMS = Date.parse('2027-04-05T09:30:00.000Z');
  last = Date.parse('2027-04-03T13:30:00.000Z');
  var dstOff = await refusal({ last_trivia_at: iso(last), timezone: 'Australia/Sydney' });
  show('daylight saving ends inside the week (first Sunday in April): Saturday 10 April in Sydney, the same as Brisbane',
       dayIn(dstOff) === '2027-04-10', dstOff);

  print('\n2. the console\'s mirror (vp-weekly.js) says the same day');
  var W = globalThis.VPWeekly;
  function nextIso(lastIso, tz, nowIso) {
    var r = W.check({ last_trivia_at: lastIso, timezone: tz }, 'trivia', Date.parse(nowIso));
    return r && r.nextIso;
  }
  show('Perth, 10:30pm Thursday: Thursday 24 September', nextIso('2026-09-17T14:30:00.000Z', 'Australia/Perth', '2026-09-19T09:30:00.000Z') === '2026-09-24',
       nextIso('2026-09-17T14:30:00.000Z', 'Australia/Perth', '2026-09-19T09:30:00.000Z'));
  show('Brisbane, the same instant: Friday 25 September', nextIso('2026-09-17T14:30:00.000Z', 'Australia/Brisbane', '2026-09-19T09:30:00.000Z') === '2026-09-25');
  show('Sydney in daylight saving, 12:30am Friday: Friday 11 December', nextIso('2026-12-03T13:30:00.000Z', 'Australia/Sydney', '2026-12-05T09:30:00.000Z') === '2026-12-11');
  show('no zone: Brisbane\'s Thursday 10 December, as before', nextIso('2026-12-03T13:30:00.000Z', null, '2026-12-05T09:30:00.000Z') === '2026-12-10');
  show('a zone this device cannot read: Brisbane\'s day', nextIso('2026-12-03T13:30:00.000Z', 'Mars/Olympus', '2026-12-05T09:30:00.000Z') === '2026-12-10');
  show('daylight saving starts inside the week: Sunday 11 October in Sydney', nextIso('2026-10-03T13:30:00.000Z', 'Australia/Sydney', '2026-10-05T09:30:00.000Z') === '2026-10-11');
  var cw = W.check({ last_trivia_at: '2026-12-03T13:30:00.000Z', timezone: 'Australia/Sydney' }, 'trivia', Date.parse('2026-12-05T09:30:00.000Z'));
  show('and the words the host reads name that day', !!cw && cw.nextDay === 'Friday 11 December', cw && cw.nextDay);
  show('the Worker and the console agree for every zone tried',
       ['Australia/Perth', 'Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Pacific/Auckland', null].every(function (z) {
         return W.localDay(Date.parse('2026-12-10T13:30:00.000Z'), z) === venueLocalYmd(Date.parse('2026-12-10T13:30:00.000Z'), z);
       }));

  print('\n3. /screen hands the TV the venue\'s own zone');
  NOWMS = Date.parse('2026-12-05T09:30:00.000Z');
  function screenReq(slug) { return { url: 'https://g.invalid/screen?venue=' + slug, method: 'GET', headers: { get: function () { return null; } } }; }
  world({ slug: 'perth-pub', timezone: 'Australia/Perth', join_code: 'ABC123' });
  DB.vp_venue_screen = [{ slug: 'perth-pub', venue_id: VENUE, slides: [], raffle: null, logo_url: '', events: [] }];
  var sc = await handleScreen(screenReq('perth-pub'), ENV, json);
  show('a venue with a screen row and NO members draw: timezone is Perth', sc && sc.body && sc.body.timezone === 'Australia/Perth', JSON.stringify(sc && sc.body && sc.body.timezone));
  show('...and the venue row was asked for it', LOG.some(function (l) { return /^GET vp_venues\?/.test(l) && /select=[^&]*timezone/.test(l); }));
  world({ slug: 'new-pub', timezone: 'Australia/Sydney', join_code: 'XYZ789' });
  var sc2 = await handleScreen(screenReq('new-pub'), ENV, json);
  show('a venue with no screen row yet (the venue row only): timezone is Sydney', sc2 && sc2.body && sc2.body.exists === true && sc2.body.timezone === 'Australia/Sydney',
       JSON.stringify(sc2 && sc2.body && [sc2.body.exists, sc2.body.timezone]));
  show('...read from the venue row by its address, with its timezone', LOG.some(function (l) { return /^GET vp_venues\?slug=/.test(l) && /select=[^&]*timezone/.test(l); }),
       LOG.filter(function (l) { return /vp_venues/.test(l); }).join(' | '));
  world({ slug: 'no-zone', timezone: null, join_code: 'NNN111' });
  DB.vp_venue_screen = [{ slug: 'no-zone', venue_id: VENUE, slides: [], raffle: null, logo_url: '', events: [] }];
  var sc3 = await handleScreen(screenReq('no-zone'), ENV, json);
  show('no zone saved: an empty timezone (the TV keeps its Brisbane default)', sc3 && sc3.body && sc3.body.timezone === '', JSON.stringify(sc3 && sc3.body && sc3.body.timezone));

  print('\n4. tv.html takes the zone /screen gives it');
  var TV = readFile('venueplay/tv.html');
  var i = TV.indexOf('function loadScreen(){'), d = 0, j = i, started = false;
  for (; j < TV.length; j++) { if (TV[j] === '{') { d++; started = true; } else if (TV[j] === '}') { d--; if (started && d === 0) break; } }
  var FN = i > 0 ? TV.slice(i, j + 1) : '';
  show('tv.html has loadScreen', !!FN);
  function tvLoad(answer) {
    var vars = { VENUE_TZ: 'Australia/Brisbane', ADS: {}, VP_GAME_API: 'https://g.invalid', slug: 'the-pub', CODE_RE: /^[A-Z0-9]{6}$/,
      Array: Array, Object: Object, JSON: JSON, String: String, Math: Math, Number: Number, Date: Date, encodeURIComponent: encodeURIComponent,
      undefined: undefined,
      fetch: function () {
        var r = { ok: true, json: function () { return answer; } };
        return { then: function (f) { var x = f(r); return { then: function (g) { g(x); return { catch: function () {} }; }, catch: function () {} }; } };
      } };
    var scope = new Proxy(vars, {
      has: function () { return true; },
      get: function (t, k) { if (k === Symbol.unscopables) return undefined; if (k in t) return t[k]; return function () { return undefined; }; },
      set: function (t, k, v) { t[k] = v; return true; } });
    try { (new Function('scope', 'with (scope) { ' + FN + '; loadScreen(); }'))(scope); } catch (e) { vars.__threw = String(e); }
    return vars;
  }
  var t1 = tvLoad({ exists: true, timezone: 'Australia/Perth', draws: [], slides: [] });
  show('no members draw, /screen says Perth: the TV\'s clock is Perth', t1.VENUE_TZ === 'Australia/Perth', t1.VENUE_TZ + (t1.__threw ? ' THREW ' + t1.__threw : ''));
  var t2 = tvLoad({ exists: true, draws: [{ draw_day: 'friday', timezone: 'Australia/Melbourne' }], slides: [] });
  show('an older Worker (no timezone field) with a members draw: the draw\'s zone, as before', t2.VENUE_TZ === 'Australia/Melbourne', t2.VENUE_TZ);
  var t3 = tvLoad({ exists: true, timezone: '', draws: [], slides: [] });
  show('no zone anywhere: Brisbane, as before', t3.VENUE_TZ === 'Australia/Brisbane', t3.VENUE_TZ);
  var t4 = tvLoad({ exists: true, timezone: 'Australia/Adelaide', draws: [{ draw_day: 'friday', timezone: 'Australia/Adelaide' }], slides: [] });
  show('both agree: that zone', t4.VENUE_TZ === 'Australia/Adelaide', t4.VENUE_TZ);
  // What the TV then shows: VPWhatsOn.todayIn(VENUE_TZ) at 10:30pm Perth on Thursday 10 December.
  var WS = readFile('venueplay/app/vp-whatson.js'); var win = {}; (new Function('window', 'globalThis', WS))(win, win);
  var WO = win.VPWhatsOn || globalThis.VPWhatsOn;
  var at = new Date(Date.parse('2026-12-10T14:30:00.000Z'));
  show('at 10:30pm Thursday in Perth the TV\'s "today" is Thursday (Brisbane\'s clock had already said Friday)',
       !!WO && WO.todayIn(t1.VENUE_TZ, at) === '2026-12-10' && WO.todayIn('Australia/Brisbane', at) === '2026-12-11', WO && [WO.todayIn(t1.VENUE_TZ, at), WO.todayIn('Australia/Brisbane', at)].join());

  print('');
  print(bad ? (bad + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + e + '\n' + (e && e.stack)); });
drainMicrotasks();
