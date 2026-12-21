/* THE RAFFLE ENTRANTS SEARCH NEVER REBUILDS A MOBILE (playerdata breaker S2, 20 Dec 2026).
   /host/praffle/entrants matched digits on the END of a mobile and said who matched, so a manager without "Players and
   opt-in export" ticked could put one digit at a time in front of a known ending and read back an entrant's whole number.
   Now a mobile search is for the owner, HQ, or a manager with players_optin TRUE; anyone else searches by name only.
   RUNS the real handler on tools/rig-game-worker.js. Run from the repo root:
   python3 tools/jsc_sandbox.py tools/test-pr-entrants-search-20dec.js */
load('tools/rig-game-worker.js');
var finished = false;
var OTHER = '33333333-3333-4333-8333-333333333333';
var ROLE = 'owner', STAFFID = 'staff-1', PERMS = null, ADMIN = false;
requireStaff = async function (env, uid, venueId) {
  if (ROLE === 'stranger') throw httpError(403, 'Not authorised: you are not staff at this venue');
  return { id: STAFFID, role: ROLE, venue_id: venueId, auth_user_id: uid, permissions: PERMS, is_admin: ADMIN };
};
function req() { return { url: 'https://w/x', headers: { get: function () { return ''; } } }; }
async function call(fn, body) {
  BODY = body || {};
  try { return await fn(req(), ENV, json); }
  catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
var T0 = Date.parse('2026-10-23T02:00:00.000Z');   // Friday 23 Oct, 1pm in Sydney
function world(on) {
  NOWMS = T0;
  DB = { vp_venues: [{ id: VENUE, name: 'Deepwater Hotel', slug: 'deepwater-hotel', status: 'active', timezone: 'Australia/Sydney', purchase_raffle_on: on !== false }],
         vp_venue_settings: [{ venue_id: VENUE, collect_first_name: true, collect_last_name: true, collect_email: true, collect_postcode: false, collect_marketing_optin: true }],
         vp_captures: [],
         vp_venue_groups: [], vp_venue_staff: [{ id: 'staff-1', display_name: 'Sarah' }, { id: 'staff-2', display_name: 'Tom' }],
         vp_purchase_raffles: [], vp_purchase_raffle_entrants: [], vp_purchase_raffle_entries: [], vp_purchase_raffle_draws: [],
         vp_admin_audit: [], vp_member_draws: [], vp_sessions: [], vp_bingo_draws: [] };
  ROLE = 'owner'; STAFFID = 'staff-1'; PERMS = null; ADMIN = false;
}
var SETUP = { venue_id: VENUE, name: 'Summer Purchase Raffle', starts_on: '2026-10-23', ends_on: '2027-04-23', draw_on: '2027-04-24',
  draw_time: '19:30', draw_place: 'the front bar', prizes: [{ title: 'A trip for two to Fiji', value_cents: 500000 }] };
async function setup(extra) {
  var b = Object.assign({}, SETUP, extra || {});
  var r = await call(handlePraffleSave, b);
  return r;
}
function raffle() { return DB.vp_purchase_raffles[0]; }
var BOB = { first_name: 'Bob', last_name: 'Smith', email: 'bob@example.com', marketing_opt_in: false, age_confirmed: true };
async function enter(phone, person, again) {
  return call(handlePraffleEnter, { venue_id: VENUE, raffle_id: raffle().id, phone: phone, person: person, again: again });
}
function audits(action) { return DB.vp_admin_audit.filter(function (a) { return a.action === action; }); }
function owedOf(res) { return (res && res.body && Array.isArray(res.body.weekly_owed)) ? res.body.weekly_owed : []; }   // the owed weeks a refused grand draw lists
function liveEntries() { return DB.vp_purchase_raffle_entries.filter(function (e) { return !e.voided_at; }); }

async function search(q) { return call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: q }); }
async function world2() {
  world(true); ROLE = 'owner'; await setup();
  ROLE = 'host';
  await enter('0412345678', BOB); NOWMS += 61000;
  await enter('0499000111', { first_name: 'Ann', last_name: 'Lee', email: 'ann@x.au', marketing_opt_in: false, age_confirmed: true });
}
/* the attack: a known ending, then one digit at a time in front of it, reading whether anyone matched */
async function rebuild() {
  var known = '678';
  for (var pos = 0; pos < 6; pos++) {
    var hit = null;
    for (var d = 0; d <= 9 && hit === null; d++) { var r = await search(String(d) + known); if (r.status === 200 && r.body.total > 0) hit = String(d); }
    if (hit === null) return known;
    known = hit + known;
  }
  return known;
}
(async function () {
  print('A MANAGER WITHOUT THE PLAYERS TICK CANNOT SEARCH BY MOBILE');
  await world2();
  ROLE = 'manager'; PERMS = null;
  var r = await search('678');
  show('manager, tick never set: the last three digits find nobody', r.status === 200 && r.body.total === 0, JSON.stringify(r.body));
  show('...and adding digits in front never rebuilds the number', (await rebuild()) === '678', 'rebuilt');
  PERMS = { players_optin: false, draws_raffles: true };
  r = await search('0412345678');
  show('manager, tick OFF: even the whole number finds nobody', r.status === 200 && r.body.total === 0, JSON.stringify(r.body));
  r = await search('smi');
  show('...a name search still works for them', r.status === 200 && r.body.total === 1 && r.body.entrants[0].name === 'Bob Smith', JSON.stringify(r.body));
  r = await search('');
  show('...and the list itself is unchanged (masked, both entrants)', r.status === 200 && r.body.total === 2 && JSON.stringify(r.body).indexOf('345678') < 0, JSON.stringify(r.body));

  print('THE OWNER, HQ AND A TICKED MANAGER STILL SEARCH BY MOBILE');
  PERMS = { players_optin: true };
  r = await search('678');
  show('manager with the Players tick: the last three digits find Bob', r.status === 200 && r.body.total === 1 && r.body.entrants[0].name === 'Bob Smith', JSON.stringify(r.body));
  ROLE = 'owner'; PERMS = null;
  r = await search('0111');
  show('the owner: the end of the mobile finds Ann', r.status === 200 && r.body.total === 1 && r.body.entrants[0].name === 'Ann Lee', JSON.stringify(r.body));
  ROLE = 'manager'; PERMS = null; ADMIN = true;
  r = await search('678');
  show('HQ (View as): finds Bob', r.status === 200 && r.body.total === 1, JSON.stringify(r.body));
  ADMIN = false;
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('entrants search: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
