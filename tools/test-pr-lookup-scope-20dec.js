/* THE PURCHASE RAFFLE LOOKUP NEVER READS THE VENUE'S LIST TO A HOST (playerdata breaker S1, 20 Dec 2026).
   /host/praffle/lookup named anybody on the venue's player list (vp_captures) by mobile, first name and last initial,
   to ANY staff login (a travelling or host-plan host included), whatever state the raffle was in. Now: a drawn or
   archived raffle answers 409; a name from the list only to the venue's own owner or manager (or HQ) while entries are
   open; entrants of THIS raffle by name to any staff as before; Add entry still carries a member over server side.
   RUNS the real handlers on tools/rig-game-worker.js. Run from the repo root:
   python3 tools/jsc_sandbox.py tools/test-pr-lookup-scope-20dec.js */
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
/* (harness above lifted word for word from tools/test-purchase-raffle.js) */
function addList() {
  DB.vp_captures.push(
    { id: 'c-alan', venue_id: VENUE, first_name: 'Alan', last_name: 'Smith', email: 'alan@x.au', mobile: '0497605423', marketing_optin: true, marketing_optin_at: '2026-09-01T00:00:00.000Z', created_at: '2026-09-01T00:00:00Z' });
}
async function look(phone) { return call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: phone }); }
(async function () {
  print('A HOST LOGIN NEVER READS THE VENUE\'S PLAYER LIST BY MOBILE');
  world(true); ROLE = 'owner'; await setup(); addList();
  ROLE = 'host';
  var lk = await look('0497 605 423');
  show('host, raffle open, a mobile on the venue\'s list but NOT in the raffle: no name, no "member"', lk.status === 200 && lk.body.member === false && JSON.stringify(lk.body).indexOf('Alan') < 0, JSON.stringify(lk.body));
  var e = await call(handlePraffleEnter, { venue_id: VENUE, raffle_id: raffle().id, phone: '0497605423', person: null });
  show('...Add entry still carries the member over from the server (the tablet works as before)', e.status === 200 && DB.vp_purchase_raffle_entrants.length === 1 && DB.vp_purchase_raffle_entrants[0].member_capture_id === 'c-alan', JSON.stringify(e.body));
  lk = await look('0497 605 423');
  show('host: someone who HAS entered this raffle is named, with the count', lk.status === 200 && lk.body.known === true && /^Alan S/.test(lk.body.name) && lk.body.entries === 1, JSON.stringify(lk.body));
  ROLE = 'marketing';
  world(true); ROLE = 'owner'; await setup(); addList(); ROLE = 'marketing';
  lk = await look('0497605423');
  show('any other non-manager login: no name from the list either', lk.status !== 200 || (lk.body.member === false && JSON.stringify(lk.body).indexOf('Alan') < 0), JSON.stringify(lk.body));

  print('THE VENUE\'S OWN OWNER OR MANAGER KEEPS THE CONFIRM (Dean 14 Nov) WHILE ENTRIES ARE OPEN');
  world(true); ROLE = 'owner'; await setup(); addList();
  lk = await look('0497605423');
  show('owner, entries open: "Alan S.? On your members list"', lk.status === 200 && lk.body.member === true && /^Alan S/.test(lk.body.name), JSON.stringify(lk.body));
  ROLE = 'manager';
  lk = await look('0497605423');
  show('manager, entries open: the same', lk.status === 200 && lk.body.member === true, JSON.stringify(lk.body));
  raffle().closes_at = new Date(T0 - 60000).toISOString();
  lk = await look('0497605423');
  show('entries closed: no name from the list, even for a manager', lk.status === 200 && lk.body.member === false && JSON.stringify(lk.body).indexOf('Alan') < 0, JSON.stringify(lk.body));
  world(true); ROLE = 'owner'; await setup({ starts_on: '2026-11-01' }); addList();
  lk = await look('0497605423');
  show('entries not open yet: no name from the list', lk.status === 200 && lk.body.member === false, JSON.stringify(lk.body));

  print('A DRAWN RAFFLE ANSWERS NOBODY');
  world(true); ROLE = 'owner'; await setup(); addList();
  await call(handlePraffleEnter, { venue_id: VENUE, raffle_id: raffle().id, phone: '0497605423', person: null });
  raffle().status = 'drawn';
  lk = await look('0497605423');
  show('a drawn raffle: 409, no name, no count', lk.status === 409 && JSON.stringify(lk.body).indexOf('Alan') < 0, JSON.stringify(lk.body));
  raffle().status = 'archived';
  lk = await look('0412000999');
  show('an archived raffle: 409 too', lk.status === 409, JSON.stringify(lk.body));
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('lookup scope: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
