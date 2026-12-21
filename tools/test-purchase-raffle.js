/* THE PURCHASE RAFFLE (migration 115, Deepwater Hotel, 22 Oct 2026), RUN, NOT READ.

   Loads the REAL shipped venueplay-game.js on the rig (tools/rig-game-worker.js: a fake PostgREST
   that honours filters, order, offset and limit and stops at 1,000 rows like the real one) and
   calls the real /host/praffle/* handlers: the HQ switch, who may set up, one entry per purchase,
   the 60 second "add another?", the daily cap, the 18+ and marketing ticks, undo, the masked list,
   the draw weighted by entries (counted over thousands of draws, past the 1,000-row ceiling), one
   prize per person, the redraw, and the draw record.

   Run from the repo root:  jsc tools/test-purchase-raffle.js */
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
/* A database that answers one kind of read with a fault (review 2 Dec, MUST 1): a GET whose URL matches gets the status and
   body given; everything else goes to the rig's fake PostgREST as normal. */
var RIG_FETCH = fetch;
function faultReads(match, status, body) {
  fetch = async function (url, opts) {
    var m = ((opts && opts.method) || 'GET').toUpperCase();
    if (m === 'GET' && match.test(String(url))) return resp(status, body);
    return RIG_FETCH(url, opts);
  };
}
function faultOff() { fetch = RIG_FETCH; }
var COLUMN_MISSING = { code: '42703', message: 'column vp_purchase_raffles.shape does not exist' };

(async function () {
  print('mobiles: every way a person says one, and nothing that is not one');
  show('0412 345 678 is +61412345678', praffleNormPhone('0412 345 678') === '+61412345678');
  show('+61 412-345-678 is +61412345678', praffleNormPhone('+61 412-345-678') === '+61412345678');
  show('61412345678 and 412345678 are too', praffleNormPhone('61412345678') === '+61412345678' && praffleNormPhone('412345678') === '+61412345678');
  show('a landline, a short number and letters are refused', praffleNormPhone('0755551234') === null && praffleNormPhone('041234567') === null && praffleNormPhone('04123456ab') === null);
  show('masked shows only the last three', praffleMaskPhone('+61412345678') === '04xx xxx 678');

  print('the venue calendar: Sydney in daylight saving, not UTC and not Brisbane');
  show('midnight 23 Oct in Sydney is 13:00 UTC the day before', praffleLocalToIso('2026-10-23', '00:00', 'Australia/Sydney') === '2026-10-22T13:00:00.000Z', praffleLocalToIso('2026-10-23', '00:00', 'Australia/Sydney'));
  show('7:30 pm 24 Apr 2027 (after daylight saving ends) is 09:30 UTC', praffleLocalToIso('2027-04-24', '19:30', 'Australia/Sydney') === '2027-04-24T09:30:00.000Z', praffleLocalToIso('2027-04-24', '19:30', 'Australia/Sydney'));
  show('11:30 pm UTC is already the next day in Sydney', praffleLocalDay('Australia/Sydney', Date.parse('2026-10-23T23:30:00Z')) === '2026-10-24');

  print('OFF until HQ switches it on, for every route');
  world(false);
  var off = await call(handlePraffleState, { venue_id: VENUE });
  show('state answers 409 "not switched on"', off.status === 409 && /not switched on/.test(off.body.error), JSON.stringify(off));
  off = await setup();
  show('set up is refused and nothing is written', off.status === 409 && DB.vp_purchase_raffles.length === 0);
  DB.vp_venues[0].purchase_raffle_on = 'true';
  off = await setup();
  show('a stray string is not on', off.status === 409 && DB.vp_purchase_raffles.length === 0);
  ROLE = 'stranger'; world(true); ROLE = 'stranger';
  off = await call(handlePraffleState, { venue_id: VENUE });
  show('a login that is not staff here is refused before anything is read', off.status === 403);

  print('set up: owner or manager only, terms written from the settings, audited');
  world(true); ROLE = 'host';
  var s = await setup();
  show('a host cannot set it up', s.status === 403 && DB.vp_purchase_raffles.length === 0);
  ROLE = 'manager'; PERMS = { draws_raffles: false };
  s = await setup();
  show('a manager with draws and raffles switched off cannot', s.status === 403);
  PERMS = null;
  s = await setup({ prizes: [] });
  show('no prize, no raffle', s.status === 400);
  s = await setup({ ends_on: '2026-10-01' });
  show('an end before the start is refused', s.status === 400);
  s = await setup({ draw_on: '2027-04-23', draw_time: '12:00' });
  show('a draw before entries close is refused', s.status === 400);
  s = await setup({ daily_cap: 0 });
  show('a manager sets it up', s.status === 200 && raffle() && raffle().status === 'open', JSON.stringify(s.body).slice(0, 200));
  var r0 = raffle();
  show('no daily cap unless the venue sets one', r0.daily_cap === null);
  show('starts at midnight Sydney, closes 11:59 pm Sydney on the end date', r0.starts_at === '2026-10-22T13:00:00.000Z' && r0.closes_at === '2027-04-23T13:59:59.000Z', r0.starts_at + ' ' + r0.closes_at);
  var terms = r0.terms_text;
  show('terms: one entry per purchase transaction', /Each purchase transaction .* earns one entry/.test(terms));
  show('terms: never per drink or by the amount of alcohol', /not earned per drink or by the amount of alcohol/.test(terms));
  show('terms: 18 or over', /aged 18 or over/.test(terms));
  show('terms: the draw date, time and place (the place from the venue record, not the request)', /takes place at Deepwater Hotel on Saturday 24 April 2027 at 7:30\s?pm/i.test(terms) && terms.indexOf('the front bar') < 0, (terms.match(/7\. .*/) || [''])[0]);
  show('terms: how winners are told', /contacted by phone, and by email if they gave one, within 2 business days/.test(terms));
  show('terms: the prize and its value', /A trip for two to Fiji \(valued at \$5,000\)/.test(terms));
  show('terms: no limit stated as no limit', /no limit on the number of entries/.test(terms));
  show('terms: never "at" a date (closes on, draw on)', !/(closes|place) at (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/.test(terms.replace(/Deepwater Hotel/g, '')) && /closes on /.test(terms));
  show('terms: no em dash', terms.indexOf(String.fromCharCode(0x2014)) < 0);
  show('creation is audited with who did it', audits('purchase_raffle_created').length === 1 && audits('purchase_raffle_created')[0].actor_label === 'host:staff-1');
  s = await setup({ raffle_id: r0.id, daily_cap: 3 });
  show('the start date has passed, so a venue manager cannot change it now', s.status === 409 && /locked/.test(s.body.error) && raffle().daily_cap === null, JSON.stringify(s.body));
  ADMIN = true;
  s = await setup({ raffle_id: r0.id, daily_cap: 3, reason: 'venue asked: cap was wrong' });
  show('a change rewrites the terms', s.status === 200 && /no more than 3 entries a day/.test(raffle().terms_text));
  show('and the change is audited with from and to', audits('purchase_raffle_updated').length === 1 && JSON.stringify(audits('purchase_raffle_updated')[0].detail.changes.daily_cap) === '{"from":null,"to":3}', JSON.stringify(audits('purchase_raffle_updated')[0] && audits('purchase_raffle_updated')[0].detail.changes));
  s = await setup({ raffle_id: r0.id, daily_cap: '', reason: 'put back' });
  ADMIN = false;

  print('at the bar: a new mobile, then one tap per purchase');
  ROLE = 'host'; STAFFID = 'staff-2';
  var e = await enter('0412 345 678', null);
  show('a new mobile asks for their details', e.status === 400 && e.body.needs_details === true && DB.vp_purchase_raffle_entrants.length === 0);
  e = await enter('0412345678', Object.assign({}, BOB, { email: 'not-an-email' }));
  show('an email that is not an email is refused', e.status === 400 && DB.vp_purchase_raffle_entrants.length === 0);
  e = await enter('0400000099', { first_name: 'Zed', last_name: 'Young', email: 'zed@example.com', marketing_opt_in: false });
  show('no 18+ tick is asked or refused: a new entrant with no such field is added, and age_confirmed_at holds the entry time', e.status === 200 && DB.vp_purchase_raffle_entrants.length === 1 && DB.vp_purchase_raffle_entrants[0].age_confirmed_at === new Date(NOWMS).toISOString(), JSON.stringify(e.body));
  DB.vp_purchase_raffle_entrants.length = 0; DB.vp_purchase_raffle_entries.length = 0; NOWMS += 61000;
  e = await enter('0412345678', Object.assign({}, BOB, { marketing_opt_in: 'on' }));
  show('a new entrant gets their first entry', e.status === 200 && e.body.new_entrant === true && e.body.entries === 1, JSON.stringify(e.body));
  show('the confirm reads like a person', e.body.message === "Thanks Bob, you're in. 1 entry so far. Good luck!", e.body.message);
  var bob = DB.vp_purchase_raffle_entrants[0];
  show('stored as +61412345678', bob.phone === '+61412345678');
  show('the marketing tick is false unless it was a real yes', bob.marketing_opt_in === false && bob.opted_in_at === null);
  show('the 18+ confirmation is timestamped', !!bob.age_confirmed_at);
  show('the entry names the staff login that added it', DB.vp_purchase_raffle_entries[0].created_by === 'host:staff-2' && DB.vp_purchase_raffle_entries[0].created_by_name === 'Tom');
  show('the entry records the venue day', DB.vp_purchase_raffle_entries[0].venue_day === '2026-10-23');
  NOWMS += 20000;
  e = await enter('0412 345 678', null);
  show('the same mobile 20 seconds later asks "add another?" and adds nothing', e.status === 409 && e.body.needs_confirm === true && liveEntries().length === 1, JSON.stringify(e.body));
  e = await enter('0412 345 678', null, true);
  show('"yes, a new purchase" adds exactly one', e.status === 200 && e.body.entries === 2 && liveEntries().length === 2);
  NOWMS += 61000;
  e = await enter('+61412345678', null);
  show('a minute later it adds without asking', e.status === 200 && e.body.entries === 3 && e.body.message === "Thanks Bob, you're in. 3 entries so far. Good luck!", e.body.message);
  var l = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412345678' });
  show('lookup: known, first name and count, mobile masked', l.status === 200 && l.body.known && l.body.first_name === 'Bob' && l.body.entries === 3 && l.body.phone_masked === '04xx xxx 678' && JSON.stringify(l.body).indexOf('345678') < 0, JSON.stringify(l.body));
  show('lookup gives the name as first name and last initial, with the count, for the confirm card', l.body.name === 'Bob S.' || l.body.name === 'Bob S', l.body.name);
  l = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0499 000 111' });
  show('lookup: a new mobile is not known', l.status === 200 && l.body.known === false);
  NOWMS += 61000;
  e = await enter('0499000111', { first_name: 'Ann', last_name: 'Lee', email: 'ANN@Example.com', marketing_opt_in: true, age_confirmed: true });
  show('a second entrant who ticked marketing themselves', e.status === 200 && DB.vp_purchase_raffle_entrants[1].marketing_opt_in === true && !!DB.vp_purchase_raffle_entrants[1].opted_in_at && DB.vp_purchase_raffle_entrants[1].email === 'ann@example.com');

  print('undo: your own for ten minutes, a manager any time, audited');
  var annEntry = DB.vp_purchase_raffle_entries[DB.vp_purchase_raffle_entries.length - 1];
  STAFFID = 'staff-1';
  var u = await call(handlePraffleUndo, { venue_id: VENUE, entry_id: annEntry.id });
  show('another host cannot take back Tom\'s entry', u.status === 403 && !annEntry.voided_at);
  STAFFID = 'staff-2';
  u = await call(handlePraffleUndo, { venue_id: VENUE, entry_id: annEntry.id });
  show('Tom can, inside ten minutes, and it is kept as voided', u.status === 200 && !!annEntry.voided_at && DB.vp_purchase_raffle_entries.indexOf(annEntry) >= 0);
  var first = DB.vp_purchase_raffle_entries[0];
  NOWMS += 11 * 60000;
  u = await call(handlePraffleUndo, { venue_id: VENUE, entry_id: first.id });
  show('after ten minutes Tom cannot', u.status === 403 && !first.voided_at);
  ROLE = 'manager';
  u = await call(handlePraffleUndo, { venue_id: VENUE, entry_id: first.id, reason: 'double scanned' });
  show('a manager can, and it is audited with the reason', u.status === 200 && !!first.voided_at && audits('purchase_raffle_entry_voided').length === 1 && audits('purchase_raffle_entry_voided')[0].detail.reason === 'double scanned');
  ROLE = 'host';
  l = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412345678' });
  show('a voided entry no longer counts', l.body.entries === 2);

  print('the daily cap counts the venue day');
  ROLE = 'owner'; ADMIN = true;
  await setup({ raffle_id: raffle().id, daily_cap: 2, reason: 'test cap' });
  ROLE = 'host'; ADMIN = false;
  NOWMS = Date.parse('2026-10-24T00:00:00Z');   // 11am Saturday in Sydney
  e = await enter('0412345678', null); NOWMS += 70000;
  e = await enter('0412345678', null); NOWMS += 70000;
  show('two today are fine', e.status === 200);
  e = await enter('0412345678', null);
  show('the third today is refused and says why', e.status === 409 && e.body.capped === true && /2 entries today/.test(e.body.error), JSON.stringify(e.body));
  NOWMS = Date.parse('2026-10-24T13:30:00Z');   // 12:30am Sunday in Sydney, still Saturday in UTC
  e = await enter('0412345678', null);
  show('after midnight Sydney it is a new day, whatever UTC says', e.status === 200, JSON.stringify(e.body));

  print('the list: owner or manager, masked, searchable, counted');
  ROLE = 'host';
  var li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id });
  show('a host cannot list the entrants', li.status === 403);
  ROLE = 'manager';
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id });
  show('a manager sees both, newest first', li.status === 200 && li.body.total === 2 && li.body.entrants[0].name === 'Ann Lee');
  var flat = JSON.stringify(li.body).replace(/\s/g, '');   // "0412 345 678" with its spaces is still the whole number
  show('no full mobile anywhere in the reply, spaced or not', flat.indexOf('412345678') < 0 && flat.indexOf('499000111') < 0);
  var bobRow = li.body.entrants.filter(function (x) { return x.name === 'Bob Smith'; })[0];
  show('entries counted without the voided one', bobRow && bobRow.entries === 5 && li.body.entrants[0].entries === 0, JSON.stringify(li.body.entrants));
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: 'smi' });
  show('search by name', li.body.total === 1 && li.body.entrants[0].name === 'Bob Smith');
  PERMS = { players_optin: true };   // a mobile search needs the Players tick (S2, 20 Dec 2026)
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: '0111' });
  show('search by the end of the mobile', li.body.total === 1 && li.body.entrants[0].name === 'Ann Lee');
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: '0412345678' });
  show('search by the FULL mobile as typed (0412345678) finds Bob, with his entry count', li.body.total === 1 && li.body.entrants[0].name === 'Bob Smith' && li.body.entrants[0].entries === 5, JSON.stringify(li.body.entrants));
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: '678' });
  show('search by the last three digits (678) finds Bob, with his count', li.body.total === 1 && li.body.entrants[0].name === 'Bob Smith' && li.body.entrants[0].entries === 5, JSON.stringify(li.body.entrants));
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: 'Bob' });
  show('search by first name (Bob) finds Bob, with his count', li.body.total === 1 && li.body.entrants[0].name === 'Bob Smith' && li.body.entrants[0].entries === 5, JSON.stringify(li.body.entrants));
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: raffle().id, q: '4123' });
  show('the search box says LAST digits: digits from the middle of a mobile find nobody', li.status === 200 && li.body.total === 0, JSON.stringify(li.body.total));
  PERMS = null;
  var st = await call(handlePraffleState, { venue_id: VENUE });
  show('state: totals of entrants and live entries', st.status === 200 && st.body.totals.entrants === 2 && st.body.totals.entries === 5, JSON.stringify(st.body.totals));
  show('state: recent entries masked, with who added them', st.body.recent.length > 0 && st.body.recent[0].by === 'Tom' && JSON.stringify(st.body.recent).indexOf('345678') < 0);

  print('venue isolation');
  DB.vp_purchase_raffles.push({ id: '44444444-4444-4444-8444-444444444444', venue_id: OTHER, name: 'Theirs', status: 'open', prizes: [], starts_at: '2026-01-01T00:00:00Z', closes_at: '2027-01-01T00:00:00Z', draw_at: '2027-01-02T00:00:00Z' });
  e = await call(handlePraffleEnter, { venue_id: VENUE, raffle_id: '44444444-4444-4444-8444-444444444444', phone: '0412345678' });
  show('staff here cannot add to another venue\'s raffle', e.status === 404 && DB.vp_purchase_raffle_entries.every(function (x) { return x.raffle_id !== '44444444-4444-4444-8444-444444444444'; }));
  li = await call(handlePraffleEntrants, { venue_id: VENUE, raffle_id: '44444444-4444-4444-8444-444444444444' });
  show('or list it', li.status === 404);
  DB.vp_purchase_raffles.pop();

  print('the draw: not while entries are open, then fair, on the server, recorded');
  ROLE = 'manager';
  var d = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('refused while entries are open', d.status === 409 && /still open/.test(d.body.error));
  ROLE = 'host';
  var c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id });
  show('a host cannot close entries', c.status === 403);
  ROLE = 'manager';
  c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id, reason: 'wrong date' });
  show('an owner or manager cannot close early either, and is told who to ring', c.status === 403 && c.body.error === 'Entries close on the end date in your terms. To close early, contact venueplay. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).' && Date.parse(raffle().closes_at) > NOWMS, JSON.stringify(c));
  ROLE = 'owner';
  c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id });
  show('venue owner close refused (403), nothing changed, nothing audited', c.status === 403 && Date.parse(raffle().closes_at) > NOWMS && audits('purchase_raffle_closed_early').length === 0);
  ROLE = 'manager'; ADMIN = true;
  c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id });
  show('HQ close without a reason is refused', c.status === 400 && Date.parse(raffle().closes_at) > NOWMS && audits('purchase_raffle_closed_early').length === 0, JSON.stringify(c));
  c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id, reason: 'ab' });
  show('HQ close with a 2 character reason is refused', c.status === 400);
  c = await call(handlePraffleClose, { venue_id: VENUE, raffle_id: raffle().id, reason: 'Venue put the wrong end date in' });
  show('HQ close with a reason works and is audited with the reason', c.status === 200 && Date.parse(raffle().closes_at) <= NOWMS && audits('purchase_raffle_closed_early').length === 1 && audits('purchase_raffle_closed_early')[0].detail.reason === 'Venue put the wrong end date in', JSON.stringify(audits('purchase_raffle_closed_early')));
  ADMIN = false;
  e = await call(handlePraffleEnter, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412345678' });
  show('no entries after close', e.status === 409 && /closed/.test(e.body.error));
  ROLE = 'host';
  d = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('a host cannot draw', d.status === 403 && DB.vp_purchase_raffle_draws.length === 0);
  ROLE = 'manager';
  NOWMS += 1000;
  d = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('a manager draws', d.status === 200 && DB.vp_purchase_raffle_draws.length === 1, JSON.stringify(d.body).slice(0, 300));
  var rec = DB.vp_purchase_raffle_draws[0];
  show('the winner is Bob, the only one with live entries', d.body.draw.winner_name === 'Bob S' && d.body.draw.phone_last3 === '678');
  show('the record keeps the pool, the index and who drew', rec.entries_total === 5 && rec.pick_index >= 0 && rec.pick_index < 5 && rec.drawn_by_name === 'Tom' && rec.drawn_by === 'host:staff-2', JSON.stringify(rec));
  show('the manager gets the contact details to ring the winner', d.body.draw.contact && d.body.draw.contact.phone === '0412 345 678' && d.body.draw.contact.email === 'bob@example.com');
  show('a single prize: the raffle is drawn', raffle().status === 'drawn' && d.body.all_drawn === true);
  show('the draw is audited', audits('purchase_raffle_drawn').length === 1 && audits('purchase_raffle_drawn')[0].detail.entries_total === 5);
  d = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('a double tap does not draw twice', (d.status === 429 || d.status === 409) && DB.vp_purchase_raffle_draws.length === 1);
  var x = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: rec.id });
  show('a redraw needs a reason', x.status === 400 && rec.outcome === 'drawn');
  x = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: rec.id, reason: 'no answer for 14 days' });
  show('the redraw keeps the draw as redrawn and reopens the prize', x.status === 200 && rec.outcome === 'redrawn' && rec.redraw_reason === 'no answer for 14 days' && raffle().status === 'open');
  NOWMS += 11000;
  d = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('the next draw cannot pick the redrawn winner, and Ann has no live entries', d.status === 409 && /no entries left/.test(d.body.error), JSON.stringify(d.body));
  e = await call(handlePraffleSave, Object.assign({}, SETUP, { raffle_id: raffle().id }));
  show('settings can still change while a prize is open again', e.status === 200 || e.status === 409);

  print('the draw record download carries it, with no mobile');
  var ex = await call(function (rq, env, j) { return handleDrawsExport({ url: 'https://w/host/draws/export?venue_id=' + VENUE + '&format=csv', headers: rq.headers }, env, j, {}); });
  var csv = ex._b || '';
  show('a purchase raffle line per draw', /purchase raffle,Summer Purchase Raffle/.test(csv) && /redrawn at/.test(csv), csv.split('\r\n').slice(2, 4).join(' | '));
  show('the mobile is never in it beyond the last three', csv.indexOf('412345678') < 0 && csv.indexOf('0412') < 0);

  print('weighted by entries, over thousands of draws, past the 1,000-row ceiling');
  world(true); ROLE = 'owner';
  await setup({ prizes: [{ title: 'First' }, { title: 'Second' }] });
  var R = raffle();
  function person(id, phone, first) { DB.vp_purchase_raffle_entrants.push({ id: id, raffle_id: R.id, venue_id: VENUE, phone: phone, first_name: first, last_name: 'X', email: first + '@x.au', marketing_opt_in: false, created_at: '2026-10-23T03:00:00Z' }); }
  var A = '0aaaaaaa-0000-4000-8000-000000000001', B = '0bbbbbbb-0000-4000-8000-000000000002', C = '0ccccccc-0000-4000-8000-000000000003';
  person(A, '+61400000001', 'Alf'); person(B, '+61400000002', 'Bea'); person(C, '+61400000003', 'Cat');
  var n = 0;
  function addEntries(who, k) { for (var i = 0; i < k; i++) { n++; DB.vp_purchase_raffle_entries.push({ id: 'e' + ('000000' + n).slice(-6), raffle_id: R.id, entrant_id: who, venue_id: VENUE, venue_day: '2026-10-23', created_at: '2026-10-23T03:00:00Z', voided_at: null }); } }
  addEntries(A, 1000); addEntries(B, 2000); addEntries(C, 1000);   // B's are ids 1001..3000: behind the ceiling
  R.closes_at = new Date(NOWMS - 1000).toISOString();
  var wins = {}; wins[A] = 0; wins[B] = 0; wins[C] = 0;
  var RUNS = 4000;
  for (var k = 0; k < RUNS; k++) {
    DB.vp_purchase_raffle_draws = []; R.status = 'open'; NOWMS += 20000;
    var w = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: R.id });
    if (w.status !== 200) { show('draw ' + k + ' ran', false, JSON.stringify(w)); break; }
    wins[DB.vp_purchase_raffle_draws[0].entrant_id]++;
  }
  var pb = wins[B] / RUNS, pa = wins[A] / RUNS, pc = wins[C] / RUNS;
  show('Bea, with half the entries, all past row 1,000, wins about half the time', pb > 0.46 && pb < 0.54, (pb * 100).toFixed(1) + '%');
  show('Alf and Cat, a quarter each, about a quarter each', pa > 0.21 && pa < 0.29 && pc > 0.21 && pc < 0.29, (pa * 100).toFixed(1) + '% / ' + (pc * 100).toFixed(1) + '%');
  DB.vp_purchase_raffle_draws = []; R.status = 'open'; NOWMS += 20000;
  var d1 = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: R.id });
  NOWMS += 20000;
  var d2 = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: R.id });
  show('two prizes go to two different people, in order', d1.status === 200 && d2.status === 200 && DB.vp_purchase_raffle_draws[0].entrant_id !== DB.vp_purchase_raffle_draws[1].entrant_id && DB.vp_purchase_raffle_draws[0].prize_index === 0 && DB.vp_purchase_raffle_draws[1].prize_index === 1);
  show('the second pool leaves out the first winner\'s entries', DB.vp_purchase_raffle_draws[1].entries_total === 4000 - DB.vp_purchase_raffle_draws[0].winner_entries, DB.vp_purchase_raffle_draws[1].entries_total + '');
  show('both prizes drawn: the raffle is drawn', R.status === 'drawn' && d2.body.all_drawn === true);
  NOWMS += 20000;
  var d3 = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: R.id });
  show('no third draw for two prizes', d3.status === 409);
  var sv = await call(handlePraffleSave, Object.assign({}, SETUP, { raffle_id: R.id, name: 'Changed' }));
  show('a drawn raffle\'s settings cannot change', sv.status === 409 && R.name !== 'Changed');

  print('terms are locked once the raffle starts or has an entry; HQ can still change them, with a reason');
  world(true); ROLE = 'owner';
  var FUT = { starts_on: '2026-10-30', ends_on: '2027-04-23', draw_on: '2027-04-24' };
  s = await setup(FUT);
  show('before the start with no entries: created', s.status === 200 && raffle().starts_at > new Date(NOWMS).toISOString());
  s = await setup(Object.assign({ raffle_id: raffle().id, name: 'Renamed', prizes: [{ title: 'A Harley' }] }, FUT));
  show('before the start with no entries: the venue edits freely', s.status === 200 && raffle().name === 'Renamed' && raffle().prizes[0].title === 'A Harley', JSON.stringify(s.body));
  DB.vp_purchase_raffle_entries.push({ id: 'ev1', raffle_id: raffle().id, entrant_id: 'x', venue_id: VENUE, voided_at: '2026-10-23T02:00:00Z', venue_day: '2026-10-23' });
  s = await setup(Object.assign({ raffle_id: raffle().id, name: 'Again' }, FUT));
  show('before the start but with an entry (even a voided one): the venue is refused with the exact words', s.status === 409 && s.body.error === 'This raffle has started, so its dates, prizes and terms are locked. To change them, contact venueplay. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).' && raffle().name === 'Renamed', JSON.stringify(s.body));
  DB.vp_purchase_raffle_entries.length = 0;
  NOWMS = Date.parse('2026-10-30T05:00:00Z');
  s = await setup(Object.assign({ raffle_id: raffle().id, name: 'Late' }, FUT));
  show('after the start date: the venue is refused', s.status === 409 && /locked/.test(s.body.error) && raffle().name === 'Renamed');
  ADMIN = true;
  s = await setup(Object.assign({ raffle_id: raffle().id, name: 'HQ no reason' }, FUT));
  show('after the start: HQ without a reason is refused', s.status === 400 && raffle().name === 'Renamed');
  s = await setup(Object.assign({ raffle_id: raffle().id, name: 'Fixed by HQ', reason: 'Venue typed the wrong name' }, FUT));
  show('after the start: HQ with a reason works and the reason is audited', s.status === 200 && raffle().name === 'Fixed by HQ' && audits('purchase_raffle_updated').slice(-1)[0].detail.reason === 'Venue typed the wrong name', JSON.stringify(s.body));
  ADMIN = false;

  print('set-up asks only what is needed (Dean, 2 Dec 2026): a closing time, the place and the promoter from the venue record, no venue-written terms, terms shown before the start');
  world(true); ROLE = 'owner';
  DB.vp_venues[0].au_state = 'NSW'; DB.vp_venues[0].postcode = '2371';
  s = await setup({ ends_on: '2027-04-23', ends_time: '21:30', draw_on: '2027-04-23', draw_time: '22:00' });
  show('entries close at the time the venue chose, in the venue zone (9:30 pm Sydney standard time is 11:30 UTC)', s.status === 200 && raffle() && raffle().closes_at === '2027-04-23T11:30:00.000Z', JSON.stringify(s.body).slice(0, 200) + ' ' + (raffle() && raffle().closes_at));
  show('the draw can be later the same evening as the close', s.status === 200 && raffle().draw_at === '2027-04-23T12:00:00.000Z', raffle() && raffle().draw_at);
  show('the terms state the closing time', /closes on Friday 23 April 2027 at 9:30\s?pm/i.test(raffle().terms_text), (raffle().terms_text.match(/3\. .*/) || [''])[0]);
  world(true); ROLE = 'owner'; DB.vp_venues[0].au_state = 'NSW'; DB.vp_venues[0].postcode = '2371';
  s = await setup({ ends_on: '2027-01-15', ends_time: '21:30', draw_on: '2027-01-16' });
  show('daylight saving: 9:30 pm Sydney in January is 10:30 UTC', s.status === 200 && raffle().closes_at === '2027-01-15T10:30:00.000Z', raffle() && raffle().closes_at);
  world(true); ROLE = 'owner'; DB.vp_venues[0].au_state = 'NSW'; DB.vp_venues[0].postcode = '2371';
  s = await setup({ starts_on: '2026-10-20', ends_on: '2026-10-23', ends_time: '12:00', draw_on: '2026-10-24' });
  show('a closing time that has already passed is refused and nothing is written', s.status === 400 && /already passed/.test(s.body.error) && DB.vp_purchase_raffles.length === 0, JSON.stringify(s.body));
  s = await setup({ ends_time: '25:99' });
  show('a closing time that is not a time is refused', s.status === 400 && DB.vp_purchase_raffles.length === 0, JSON.stringify(s.body));
  s = await setup({ ends_on: '2027-04-23', ends_time: '21:30', draw_on: '2027-04-23', draw_time: '21:00' });
  show('a draw before the closing time is refused', s.status === 400 && DB.vp_purchase_raffles.length === 0, JSON.stringify(s.body));
  s = await setup({ preview: true, promoter: 'Somebody Else Pty Ltd', draw_place: 'the front bar', description: 'Extra words the venue wrote' });
  show('a preview answers with the terms and writes nothing, not even an audit row', s.status === 200 && s.body.preview === true && /Each purchase transaction/.test(s.body.terms_text || '') && DB.vp_purchase_raffles.length === 0 && DB.vp_admin_audit.length === 0, JSON.stringify(s.body).slice(0, 200));
  show('the preview is the same text the save will store', s.body.terms_text && s.body.terms_text.indexOf('1. The promoter is Deepwater Hotel.') >= 0);
  var pv = await setup({ preview: true, prizes: [] });
  show('a preview with no prize says what is missing and writes nothing', pv.status === 400 && DB.vp_purchase_raffles.length === 0);
  s = await setup({ promoter: 'Somebody Else Pty Ltd', draw_place: 'the front bar', description: 'Extra words the venue wrote' });
  var rv = raffle();
  show('the promoter is the venue record, whatever the request says', s.status === 200 && rv.promoter === 'Deepwater Hotel' && /1\. The promoter is Deepwater Hotel\./.test(rv.terms_text), rv && rv.promoter);
  show('the draw place is filled from the venue record (name, state, postcode), never asked', rv.draw_place === 'Deepwater Hotel, NSW 2371' && /The draw takes place at Deepwater Hotel, NSW 2371 on /.test(rv.terms_text), rv.draw_place);
  show('a new raffle carries no venue-written words in its terms', rv.description === null && rv.terms_text.indexOf('Extra words') < 0, String(rv.description));
  world(true); ROLE = 'owner';
  s = await setup();
  show('a venue with no postcode on record: the place is its name alone', s.status === 200 && raffle().draw_place === 'Deepwater Hotel', raffle() && raffle().draw_place);
  world(true); ROLE = 'owner';
  DB.vp_purchase_raffles.push({ id: '44444444-4444-4444-8444-444444444444', venue_id: VENUE, name: 'Old Raffle', promoter: 'Old Promoter Pty Ltd', description: 'Words written before 2 Dec',
    prizes: [{ title: 'A Harley', value_cents: null }], starts_at: '2026-11-01T13:00:00.000Z', closes_at: '2027-04-23T13:59:59.000Z', draw_at: '2027-04-24T09:30:00.000Z',
    draw_place: 'the front bar', daily_cap: null, terms_text: 'stored terms', status: 'open', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' });
  s = await setup({ raffle_id: '44444444-4444-4444-8444-444444444444', name: 'Old Raffle renamed', starts_on: '2026-11-02', ends_on: '2027-04-23', draw_on: '2027-04-24' });
  rv = raffle();
  show('a raffle set up before this change keeps its promoter, place and words when edited before its start', s.status === 200 && rv.promoter === 'Old Promoter Pty Ltd' && rv.draw_place === 'the front bar' && rv.description === 'Words written before 2 Dec' && /Words written before 2 Dec/.test(rv.terms_text), JSON.stringify(s.body).slice(0, 200));
  NOWMS = Date.parse('2026-11-05T00:00:00Z');
  s = await setup({ raffle_id: rv.id, name: 'Changed', ends_on: '2027-04-23', draw_on: '2027-04-24' });
  show('once it has started its stored terms do not move for the venue', s.status === 409 && raffle().name === 'Old Raffle renamed' && raffle().promoter === 'Old Promoter Pty Ltd');
  ADMIN = true;
  s = await setup({ raffle_id: rv.id, name: 'Fixed', starts_on: '2026-11-02', ends_on: '2027-04-23', draw_on: '2027-04-24', reason: 'venue asked', promoter: 'New Pty Ltd', draw_place: 'elsewhere' });
  show('an HQ change to a started raffle keeps its promoter and place', s.status === 200 && raffle().promoter === 'Old Promoter Pty Ltd' && raffle().draw_place === 'the front bar', JSON.stringify(s.body).slice(0, 200));
  ADMIN = false;

  print('a weekly prize draw plus a grand prize at the end, from the same entries (Stewart, Dean 2 Dec 2026)');
  world(true); ROLE = 'owner'; DB.vp_venues[0].au_state = 'NSW'; DB.vp_venues[0].postcode = '2371';
  var WK = { starts_on: '2026-10-23', ends_on: '2026-11-20', ends_time: '21:30', draw_on: '2026-11-21', draw_time: '19:30',
    shape: 'weekly_grand', weekly_dow: 5, weekly_time: '19:30', weekly_prize: { title: '$50 bar tab', value_cents: 5000 },
    prizes: [{ title: 'A Harley', value_cents: 2500000 }] };
  s = await setup(Object.assign({}, WK, { weekly_dow: '' }));
  show('weekly: no day chosen is refused', s.status === 400 && /day of the week/.test(s.body.error) && DB.vp_purchase_raffles.length === 0, JSON.stringify(s.body));
  s = await setup(Object.assign({}, WK, { weekly_prize: { title: '' } }));
  show('weekly: no weekly prize is refused', s.status === 400 && /weekly prize/.test(s.body.error) && DB.vp_purchase_raffles.length === 0);
  s = await setup(Object.assign({}, WK, { starts_on: '2026-10-26', ends_on: '2026-10-27', draw_on: '2026-10-28' }));
  show('weekly: a period with no such weekday (no weekly draw at all) is refused', s.status === 400 && /No Friday falls/.test(s.body.error) && DB.vp_purchase_raffles.length === 0, JSON.stringify(s.body));
  s = await setup(WK);
  var W1 = raffle();
  show('weekly: set up with the schedule stored', s.status === 200 && W1.shape === 'weekly_grand' && W1.weekly_dow === 5 && W1.weekly_time === '19:30' && W1.weekly_winners_stay_in === true, JSON.stringify(s.body).slice(0, 200));
  var wt = W1.terms_text;
  show('weekly terms: the weekly prize, the day and time, the first and last week and how many', /weekly prize of \$50 bar tab \(valued at \$50\), drawn every Friday at 7:30 pm from Friday 23 October 2026 to Friday 20 November 2026 \(5 weekly draws\)/.test(wt), (wt.match(/6\. .*/) || [''])[0]);
  show('weekly terms: the grand prize at the end, and weekly winners stay in', /a grand prize of A Harley/.test(wt) && /Weekly winners remain in the draw for later weekly draws and the grand prize/.test(wt) && /up to that time/.test(wt), (wt.match(/7\. .*/) || [''])[0]);
  show('weekly terms: no em dash', wt.indexOf(String.fromCharCode(0x2014)) < 0);
  show('weekly terms: clause 9 says how a weekly prize is redrawn, that every weekly draw with entries is made before the grand draw, and what happens to a week with no entries (Dean, INBOX 1040)', /9\. If the winner of a weekly draw or of the grand prize draw cannot be contacted within 14 days, or is not eligible, that prize is redrawn at the same place, at the same time of day, 14 days after that draw, from the entries that were in that draw\. Each weekly draw with entries is made before the grand prize draw\. A weekly draw made after its set time is drawn from the entries earned up to its set time\. If there are no entries in a week's draw, there is no draw that week and that week's prize is not given\.$/m.test(wt), (wt.match(/9\. .*/) || [''])[0]);
  show('weekly terms: the old "a weekly draw not made by then is not made" is gone', !/not made/.test(wt) && !/until the grand prize draw/.test(wt), (wt.match(/9\. .*/) || [''])[0]);
  show('NSW, $25,000 grand plus 5 x $50 weekly: the save works and the console is told to check the rules (a note, not a block)', s.status === 200 && JSON.stringify(s.body.notes) === '["Check the rules for prizes over $10,000."]', JSON.stringify(s.body.notes));
  var st = await call(handlePraffleState, { venue_id: VENUE });
  show('the manager sees the five weekly draws, the first one still upcoming', st.status === 200 && st.body.weekly && st.body.weekly.length === 5 && st.body.weekly[0].week === '2026-10-23' && st.body.weekly[0].at === '2026-10-23T08:30:00.000Z' && st.body.weekly[0].status === 'upcoming' && st.body.weekly[4].week === '2026-11-20', JSON.stringify(st.body.weekly));
  ROLE = 'host';
  e = await enter('0412000101', { first_name: 'Bob', last_name: 'Ng', email: 'bob@x.au' }); NOWMS += 61000;
  e = await enter('0412000101', null); NOWMS += 61000;
  e = await enter('0412000102', { first_name: 'Amy', last_name: 'Ng', email: 'amy@x.au' });
  ROLE = 'owner';
  var dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-23' });
  show('a weekly draw cannot be made before its time', dw.status === 409 && /opens at/.test(dw.body.error) && DB.vp_purchase_raffle_draws.length === 0, JSON.stringify(dw.body));
  NOWMS = Date.parse('2026-10-23T08:40:00Z');   // 7:40 pm: Cal buys after the draw time, before anyone presses Draw
  ROLE = 'host'; e = await enter('0412000103', { first_name: 'Cal', last_name: 'Ng', email: 'cal@x.au' }); ROLE = 'owner';
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-22' });
  show('a day that is not one of the weekly draws is refused', dw.status === 404);
  ROLE = 'host';
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-23' });
  show('a host cannot make a weekly draw', dw.status === 403);
  ROLE = 'owner';
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-23' });
  var wd1 = DB.vp_purchase_raffle_draws[0];
  show('the weekly draw is made while entries are still open', dw.status === 200 && wd1 && wd1.round === 'w:2026-10-23' && wd1.prize_text === '$50 bar tab (valued at $50)', JSON.stringify(dw.body).slice(0, 300));
  show('the weekly pool is cut at the draw time: Cal\'s later entry is not in it (3 entries, 2 people)', wd1.entries_total === 3 && wd1.entrants_total === 2 && wd1.pool_cut_at === '2026-10-23T08:30:00.000Z' && /^(Bob|Amy) N/.test(wd1.winner_name), JSON.stringify(wd1));
  show('the raffle stays open after a weekly draw', raffle().status === 'open');
  show('the weekly draw is audited with its round and cut time', audits('purchase_raffle_weekly_drawn').length === 1 && audits('purchase_raffle_weekly_drawn')[0].detail.round === 'w:2026-10-23');
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-23' });
  show('one winner a week: a second draw for the same week is refused', dw.status === 409 && dw.body.already_drawn === true && DB.vp_purchase_raffle_draws.length === 1);
  var rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: wd1.id, reason: 'no answer after 14 days' });
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-23' });
  var wd1b = DB.vp_purchase_raffle_draws[1];
  show('a weekly redraw opens that week again, without the redrawn winner, still cut at the same time', rd.status === 200 && dw.status === 200 && wd1b.round === 'w:2026-10-23' && wd1b.entrant_id !== wd1.entrant_id && wd1b.entries_total === 3 - wd1.winner_entries && wd1b.pool_cut_at === wd1.pool_cut_at && raffle().status === 'open', JSON.stringify(dw.body).slice(0, 200));
  NOWMS = Date.parse('2026-10-30T09:00:00Z'); 
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-30' });
  var wd2 = DB.vp_purchase_raffle_draws[2];
  show('week two draws from every entry since the start (entries add up): 4 entries, 3 people, weekly winners stay in', dw.status === 200 && wd2.entries_total === 4 && wd2.entrants_total === 3 && wd2.round === 'w:2026-10-30', JSON.stringify(wd2));
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('the schedule shows weeks one and two drawn with their winners, week three upcoming', st.body.weekly[0].status === 'drawn' && st.body.weekly[0].winner === wd1b.winner_name && st.body.weekly[1].status === 'drawn' && st.body.weekly[2].status === 'upcoming', JSON.stringify(st.body.weekly.slice(0, 3)));
  print('weekly: a started weekly raffle keeps its shape and schedule (review 2 Dec, MUST 2)');
  var NOSHAPE = { raffle_id: W1.id, name: 'Summer Purchase Raffle', starts_on: WK.starts_on, ends_on: WK.ends_on, ends_time: WK.ends_time, draw_on: WK.draw_on, draw_time: WK.draw_time, prizes: WK.prizes };
  var keptWeekly = function () { var x = raffle(); return x.shape === 'weekly_grand' && x.weekly_dow === 5 && x.weekly_time === '19:30' && x.weekly_prize && x.weekly_prize.title === '$50 bar tab'; };
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, weekly_dow: 4 }));
  show('a venue login cannot edit a started weekly raffle (the weekly day stays Friday)', s.status === 409 && /locked/.test(s.body.error) && keptWeekly(), JSON.stringify(s.body));
  ADMIN = true;
  s = await setup(Object.assign({}, NOSHAPE, { name: 'Summer Raffle (HQ fix)', reason: 'venue asked: name typo' }));
  show('an HQ save that does not send the shape keeps it weekly, with its day, time and prize', s.status === 200 && raffle().name === 'Summer Raffle (HQ fix)' && keptWeekly() && /weekly prize of \$50 bar tab/.test(raffle().terms_text), JSON.stringify(s.body).slice(0, 200));
  s = await setup(Object.assign({}, NOSHAPE, { shape: 'single', reason: 'make it one draw' }));
  show('HQ cannot turn a started weekly raffle into a single draw', s.status === 409 && /cannot change/.test(s.body.error) && keptWeekly(), JSON.stringify(s.body));
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, weekly_dow: 4, reason: 'move to Thursday' }));
  show('once a weekly draw is made, HQ cannot move the weekly day', s.status === 409 && /weekly draw day, time and start date/.test(s.body.error) && keptWeekly(), JSON.stringify(s.body));
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, weekly_time: '20:00', reason: 'later' }));
  show('nor the weekly time', s.status === 409 && keptWeekly());
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, starts_on: '2026-10-22', reason: 'started a day early' }));
  show('nor the start date', s.status === 409 && raffle().starts_at === '2026-10-22T13:00:00.000Z' && keptWeekly(), raffle().starts_at);
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, name: 'Summer Purchase Raffle', reason: 'put the name back' }));
  show('HQ with the same schedule and a reason still saves', s.status === 200 && raffle().name === 'Summer Purchase Raffle' && keptWeekly(), JSON.stringify(s.body).slice(0, 200));
  s = await setup(Object.assign({}, NOSHAPE, WK, { raffle_id: W1.id, weekly_winners_stay_in: false, reason: 'winners out' }));
  show('once a weekly draw exists, HQ cannot change "weekly winners stay in"', s.status === 409 && /whether weekly winners stay in/.test(s.body.error) && raffle().weekly_winners_stay_in === true, JSON.stringify(s.body));
  ADMIN = false;
  var gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  show('the grand prize still waits for entries to close', gd.status === 409);
  NOWMS = Date.parse('2026-11-21T08:31:00Z');
  print('weekly: a failed read is refused, never read as a single draw (review 2 Dec, MUST 1)');
  var drawsBefore = DB.vp_purchase_raffle_draws.length, auditsBefore = DB.vp_admin_audit.length;
  faultReads(/vp_purchase_raffles\?.*select=shape/, 500, { message: 'upstream timeout' });
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  faultOff();
  show('the weekly settings read answers 500: the grand draw is refused with "try again" and nothing is recorded', gd.status === 503 && /Try again/.test(gd.body.error) && DB.vp_purchase_raffle_draws.length === drawsBefore && DB.vp_admin_audit.length === auditsBefore && raffle().status === 'open', JSON.stringify(gd));
  faultReads(/vp_purchase_raffle_draws\?.*select=[^&]*,round/, 500, { message: 'upstream timeout' });
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  faultOff();
  show('the draws read (with the round) answers 500: refused, nothing recorded, no weekly row read as grand', gd.status === 503 && DB.vp_purchase_raffle_draws.length === drawsBefore && raffle().status === 'open', JSON.stringify(gd));
  faultReads(/vp_purchase_raffles\?.*select=shape/, 500, { message: 'upstream timeout' });
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-11-06' });
  faultOff();
  show('a weekly draw is refused the same way', dw.status === 503 && DB.vp_purchase_raffle_draws.length === drawsBefore, JSON.stringify(dw));
  print('weekly: every weekly prize is drawn before the grand prize (Dean, INBOX 1040: clause 9 has no "not made")');
  auditsBefore = DB.vp_admin_audit.length;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  var owedWeeks = owedOf(gd).map(function (w) { return w.week; }).join(',');
  show('three weekly draws are owed: the grand draw is refused (409) and lists them by week', gd.status === 409 && owedWeeks === '2026-11-06,2026-11-13,2026-11-20' && owedOf(gd)[0].at === '2026-11-06T08:30:00.000Z' && owedOf(gd)[0].prize === '$50 bar tab (valued at $50)', JSON.stringify(gd.body));
  show('the refusal names the dates and the prize, in plain words', /^Draw the weekly prizes first\. Still to be drawn: the week of Friday 6 November 2026 \(\$50 bar tab \(valued at \$50\)\); the week of Friday 13 November 2026 /.test(gd.body.error || '') && /The grand prize can be drawn once every weekly prize has been drawn\.$/.test(gd.body.error || ''), gd.body.error);
  show('nothing was drawn, written or audited, and the raffle is still open', DB.vp_purchase_raffle_draws.length === drawsBefore && DB.vp_admin_audit.length === auditsBefore && raffle().status === 'open');
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('the console sees weeks 3, 4 and 5 as due (owed), weeks 1 and 2 drawn', st.body.weekly.map(function (w) { return w.status; }).join(',') === 'drawn,drawn,due,due,due', JSON.stringify(st.body.weekly));
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-11-06' });
  var wd3 = DB.vp_purchase_raffle_draws[3];
  show('a late weekly draw (after entries closed, before the grand) is made, cut at its own time', dw.status === 200 && wd3 && wd3.round === 'w:2026-11-06' && wd3.pool_cut_at === '2026-11-06T08:30:00.000Z' && wd3.entries_total === 4, JSON.stringify(dw.body).slice(0, 200));
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  show('two still owed: the grand draw is still refused, and lists only those two', gd.status === 409 && owedOf(gd).map(function (w) { return w.week; }).join(',') === '2026-11-13,2026-11-20' && DB.vp_purchase_raffle_draws.length === 4, JSON.stringify(gd.body));
  NOWMS += 20000;
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-11-13' });
  NOWMS += 20000;
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-11-20' });
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W1.id });
  var gdr = DB.vp_purchase_raffle_draws[6] || {};
  show('every week drawn: the grand prize is drawn from every entry, weekly winners included', gd.status === 200 && DB.vp_purchase_raffle_draws.length === 7 && (gdr.round == null || gdr.round === 'grand') && gdr.prize_index === 0 && gdr.entries_total === 4 && gdr.entrants_total === 3 && /A Harley/.test(gdr.prize_text), JSON.stringify(gdr));
  show('one grand prize drawn: the raffle is drawn', raffle().status === 'drawn' && gd.body.all_drawn === true);
  show('the grand answer carries no "weekly draws not made" warning any more', gd.body.warning === undefined && gd.body.weekly_owed === undefined, JSON.stringify(gd.body).slice(0, 200));
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-11-06' });
  show('a drawn week cannot be drawn again after the grand prize draw', dw.status === 409 && dw.body.already_drawn === true && DB.vp_purchase_raffle_draws.length === 7, JSON.stringify(dw.body));
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: wd2.id, reason: 'not eligible' });
  show('redrawing a weekly prize after the grand draw leaves the raffle drawn (only that week reopens)', rd.status === 200 && raffle().status === 'drawn' && wd2.outcome === 'redrawn');
  wd2.outcome = 'drawn'; delete wd2.redraw_reason; delete wd2.redrawn_at;
  var rows = await praffleRecordRows(ENV, VENUE);
  show('the draw record names each weekly draw by its week, and the grand draw plainly', rows.length === 7 && /\(weekly draw, 2026-10-23\)/.test(rows[0].name) && /\(weekly draw, 2026-10-30\)/.test(rows[2].name) && /\(weekly draw, 2026-11-20\)/.test(rows[5].name) && !/weekly/.test(rows[6].name), JSON.stringify(rows.map(function (x) { return x.name; })));
  NOWMS += 20000;
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: wd2.id, reason: 'no answer after 14 days' });
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W1.id, week: '2026-10-30' });
  show('after the grand draw, a weekly prize that was redrawn (winner not contacted) can still be drawn again, from the same cut', rd.status === 200 && dw.status === 200 && (DB.vp_purchase_raffle_draws[7] || {}).round === 'w:2026-10-30' && (DB.vp_purchase_raffle_draws[7] || {}).pool_cut_at === wd2.pool_cut_at, JSON.stringify(dw.body).slice(0, 200));

  print('weekly: a week with nobody to draw has no draw, is never owed, and never holds up the grand prize (clause 9)');
  world(true); ROLE = 'owner';
  s = await setup(WK);
  var W3 = raffle();
  NOWMS = Date.parse('2026-10-23T09:00:00Z');   // 8 pm on week 1's Friday: nobody has entered yet
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('week 1 passed with no entries: "none" (no draw), not "due"', st.body.weekly[0].status === 'none' && st.body.weekly[1].status === 'upcoming', JSON.stringify(st.body.weekly.slice(0, 2)));
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W3.id, week: '2026-10-23' });
  show('and it cannot be drawn: "no entries before this week\'s draw time"', dw.status === 409 && /no entries before this week's draw time/.test(dw.body.error) && DB.vp_purchase_raffle_draws.length === 0, JSON.stringify(dw.body));
  ROLE = 'host';
  e = await enter('0412000601', { first_name: 'Kim', last_name: 'Ng', email: 'kim@x.au' }); NOWMS += 61000;
  e = await enter('0412000602', { first_name: 'Lou', last_name: 'Ng', email: 'lou@x.au' });
  ROLE = 'owner';
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('entries made after week 1\'s time do not make week 1 owed', st.body.weekly[0].status === 'none', JSON.stringify(st.body.weekly[0]));
  NOWMS = Date.parse('2026-10-30T09:00:00Z');
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('week 2, with entries before its time, is "due"', st.body.weekly[1].status === 'due', JSON.stringify(st.body.weekly[1]));
  var wks = ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'];
  for (var wi = 0; wi < wks.length; wi++) { NOWMS = Date.parse(wks[wi] + 'T09:00:00Z'); await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W3.id, week: wks[wi] }); }
  show('weeks 2 to 5 drawn', DB.vp_purchase_raffle_draws.length === 4 && DB.vp_purchase_raffle_draws.every(function (d) { return d.outcome === 'drawn'; }), JSON.stringify(DB.vp_purchase_raffle_draws.map(function (d) { return d.round; })));
  NOWMS = Date.parse('2026-11-21T08:31:00Z');
  var w5 = DB.vp_purchase_raffle_draws[3] || {};
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: w5.id, reason: 'not eligible' });
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W3.id });
  show('a weekly winner redrawn before the grand: that week is owed again, and the grand waits for it', rd.status === 200 && gd.status === 409 && owedOf(gd).map(function (w) { return w.week; }).join(',') === '2026-11-20', JSON.stringify(gd.body));
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W3.id, week: '2026-11-20' });
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W3.id });
  show('week 5 drawn again: the grand prize is drawn, with week 1 (no entries) never owed', dw.status === 200 && gd.status === 200 && raffle().status === 'drawn', JSON.stringify(gd.body).slice(0, 200));
  NOWMS += 20000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W3.id, week: '2026-10-23' });
  show('after the grand draw, a week that had no draw stays with no draw: "The grand prize has been drawn"', dw.status === 409 && /grand prize has been drawn/.test(dw.body.error) && DB.vp_purchase_raffle_draws.length === 6, JSON.stringify(dw.body));

  print('weekly: an entry made at the exact second of the draw time is out');
  world(true); ROLE = 'owner';
  s = await setup(WK);
  ROLE = 'host';
  e = await enter('0412000301', { first_name: 'Gus', last_name: 'Ng', email: 'gus@x.au' });
  NOWMS = Date.parse('2026-10-23T08:30:00.000Z');
  e = await enter('0412000302', { first_name: 'Hal', last_name: 'Ng', email: 'hal@x.au' });
  ROLE = 'owner'; NOWMS += 60000;
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: raffle().id, week: '2026-10-23' });
  show('Hal entered at 7:30:00 pm on the dot: only Gus is in the 7:30 pm draw', dw.status === 200 && DB.vp_purchase_raffle_draws[0].entries_total === 1 && /^Gus/.test(DB.vp_purchase_raffle_draws[0].winner_name), JSON.stringify(DB.vp_purchase_raffle_draws[0]));

  print('weekly: a long raffle keeps every week (review 2 Dec: a 400-day loop dropped them)');
  world(true); ROLE = 'owner';
  s = await setup(Object.assign({}, WK, { ends_on: '2028-10-20', draw_on: '2028-10-21', prizes: [{ title: 'A Harley', value_cents: 500000 }], weekly_prize: { title: '$5 voucher', value_cents: 500 } }));
  st = await call(handlePraffleState, { venue_id: VENUE });
  var lw = st.body.weekly || [];
  show('two years of Fridays: 105 weekly draws, in the terms and on the list', s.status === 200 && lw.length === 105 && /\(105 weekly draws\)/.test(raffle().terms_text), lw.length + ' ' + ((raffle() && raffle().terms_text.match(/\(\d+ weekly draws?\)/)) || [''])[0]);
  show('the last week is 7:30 pm Sydney daylight time on Friday 20 October 2028, and a winter week is standard time', lw.length && lw[lw.length - 1].week === '2028-10-20' && lw[lw.length - 1].at === '2028-10-20T08:30:00.000Z' && lw.filter(function (w) { return w.week === '2027-06-04'; })[0].at === '2027-06-04T09:30:00.000Z', JSON.stringify(lw[lw.length - 1]));
  show('no NSW note without a state on the venue record', JSON.stringify(s.body.notes) === '[]', JSON.stringify(s.body.notes));

  print('which errors count as "migration 251 is not there": the error CODE decides (review 2 Dec)');
  var BODIES = [
    [400, '{"code":"42703","message":"column vp_purchase_raffles.shape does not exist"}', true],
    [400, '{"code":"PGRST204","message":"Could not find the \'round\' column of \'vp_purchase_raffle_draws\' in the schema cache"}', true],
    [404, '{"code":"PGRST205","message":"Could not find the table \'public.vp_purchase_raffles\' in the schema cache (shape)"}', false],
    [404, '{"code":"42883","message":"function round(text) does not exist"}', false],
    [503, '<html>503 gateway: shape does not exist, Could not find</html>', false],
    [500, '{"code":"42703","message":"column vp_purchase_raffles.shape does not exist"}', false],
    [400, '{"code":"42703","message":"column vp_purchase_raffles.name does not exist"}', false],
    [404, '{"code":"42P01","message":"relation \"vp_round_x\" does not exist"}', false],
    [404, '{"code":"42883","message":"operator does not exist: text = integer","hint":"round"}', false],
    [400, '{"code":"22P02","message":"invalid input syntax for type uuid: shape does not exist"}', false],
    [400, '{"code":"PGRST100","message":"weekly_dow: Could not find"}', false],
    [400, 'column vp_purchase_raffles.shape does not exist', true]   // no code at all: the words are the fallback
  ];
  BODIES.forEach(function (c) {
    show('status ' + c[0] + ' ' + c[1].slice(0, 60) + (c[2] ? ' falls back' : ' is refused'), praffle251Missing(c[0], c[1]) === c[2]);
  });

  print('the draw record download: a failed read fails the download, never a partial record (review 2 Dec)');
  var exportFn = function (rq, env, j) { return handleDrawsExport({ url: 'https://w/host/draws/export?venue_id=' + VENUE + '&format=csv', headers: rq.headers }, env, j, {}); };
  world(true); ROLE = 'owner';
  await setup();
  ROLE = 'host';
  e = await enter('0412000501', { first_name: 'Kit', last_name: 'Ng', email: 'kit@x.au' });
  ROLE = 'owner';
  NOWMS = Date.parse('2027-04-24T09:31:00Z');
  await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  var exOk = await call(exportFn);
  show('with every read working, the download holds the purchase raffle draw', exOk.status === 200 && /purchase raffle,Summer Purchase Raffle/.test(exOk._b || ''), JSON.stringify(exOk).slice(0, 160));
  faultReads(/vp_purchase_raffle_draws\?.*select=round/, 500, { message: 'upstream timeout' });
  var exBad = await call(exportFn);
  faultOff();
  show('the probe read fails: 503 "Try again", no file', exBad.status === 503 && /Try again/.test(exBad.body.error) && !exBad._b, JSON.stringify(exBad).slice(0, 200));
  faultReads(/vp_purchase_raffle_draws\?.*order=drawn_at/, 500, { message: 'upstream timeout' });
  exBad = await call(exportFn);
  faultOff();
  show('the draws read fails: 503 "Try again", no file', exBad.status === 503 && /Try again/.test(exBad.body.error) && !exBad._b, JSON.stringify(exBad).slice(0, 200));

  print('before migration 251 (the columns are not there): the raffle is a single draw, as before');
  world(true); ROLE = 'owner';
  faultReads(/select=(shape|[^&]*,round|round)/, 400, COLUMN_MISSING);
  s = await setup();
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('set up and state work, with no weekly list', s.status === 200 && st.status === 200 && !st.body.weekly && st.body.raffle && st.body.raffle.shape === 'single', JSON.stringify(st.body).slice(0, 160));
  ADMIN = true;
  s = await setup(Object.assign({}, SETUP, { raffle_id: raffle().id, shape: 'single', name: 'Renamed by HQ', reason: 'typo in the name' }));
  ADMIN = false;
  show('an edit that says shape single saves, and never names a weekly column', s.status === 200 && !('weekly_dow' in raffle()) && !('weekly_prize' in raffle()), JSON.stringify(s.body).slice(0, 160));
  ROLE = 'host';
  e = await enter('0412000401', { first_name: 'Ivy', last_name: 'Ng', email: 'ivy@x.au' }); NOWMS += 61000;
  e = await enter('0412000402', { first_name: 'Jo', last_name: 'Ng', email: 'jo@x.au' });
  ROLE = 'owner';
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: raffle().id, week: '2026-10-23' });
  show('a weekly draw answers "one draw at the end"', dw.status === 409 && /one draw at the end/.test(dw.body.error));
  NOWMS = Date.parse('2027-04-24T09:31:00Z');
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('the draw is the one-draw draw, from every entry', gd.status === 200 && DB.vp_purchase_raffle_draws.length === 1 && DB.vp_purchase_raffle_draws[0].entries_total === 2 && gd.body.weekly_owed === undefined, JSON.stringify(gd.body).slice(0, 200));
  rows = await praffleRecordRows(ENV, VENUE);
  show('and the draw record reads without the round', rows.length === 1 && !/weekly/.test(rows[0].name), JSON.stringify(rows));
  faultOff();

  print('weekly: a week whose only entrant was redrawn has nobody left to draw, so it is not owed');
  world(true); ROLE = 'owner';
  s = await setup(WK);
  ROLE = 'host'; e = await enter('0412000701', { first_name: 'Mo', last_name: 'Ng', email: 'mo@x.au' }); ROLE = 'owner';
  NOWMS = Date.parse('2026-10-23T09:00:00Z');
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: raffle().id, week: '2026-10-23' });
  NOWMS += 20000;
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: (DB.vp_purchase_raffle_draws[0] || {}).id, reason: 'not eligible' });
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('Mo (the only entry before week 1) redrawn: week 1 is "none", not "due"', rd.status === 200 && st.body.weekly[0].status === 'none', JSON.stringify(st.body.weekly[0]));
  NOWMS = Date.parse('2026-11-21T08:31:00Z');
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: raffle().id });
  show('so the grand waits only for weeks 2 to 5 (Mo is in those)', gd.status === 409 && owedOf(gd).map(function (w) { return w.week; }).join(',') === '2026-10-30,2026-11-06,2026-11-13,2026-11-20', JSON.stringify(gd.body));

  print('weekly: a venue that says weekly winners do NOT stay in');
  world(true); ROLE = 'owner';
  s = await setup(Object.assign({}, WK, { weekly_winners_stay_in: false }));
  var W2 = raffle();
  show('the terms say a weekly winner leaves the draw', s.status === 200 && W2.weekly_winners_stay_in === false && /A weekly winner's entries leave the draw for later weekly draws and the grand prize/.test(W2.terms_text));
  ROLE = 'host';
  e = await enter('0412000201', { first_name: 'Dot', last_name: 'Ng', email: 'dot@x.au' }); NOWMS += 61000;
  e = await enter('0412000202', { first_name: 'Eli', last_name: 'Ng', email: 'eli2@x.au' }); NOWMS += 61000;
  e = await enter('0412000203', { first_name: 'Fay', last_name: 'Ng', email: 'fay2@x.au' });
  ROLE = 'owner';
  NOWMS = Date.parse('2026-10-23T09:00:00Z');
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W2.id, week: '2026-10-23' });
  NOWMS = Date.parse('2026-10-30T09:00:00Z');
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W2.id, week: '2026-10-30' });
  var x1 = DB.vp_purchase_raffle_draws[0], x2 = DB.vp_purchase_raffle_draws[1];
  show('week two leaves out week one\'s winner', x2 && x2.entrant_id !== x1.entrant_id && x2.entries_total === 2, JSON.stringify(x2));
  NOWMS = Date.parse('2026-11-20T09:00:00Z');   // 8 pm on the last Friday, after its 7:30 pm draw time: Gil's entry is in no weekly draw
  ROLE = 'host'; e = await enter('0412000204', { first_name: 'Gil', last_name: 'Ng', email: 'gil@x.au' }); ROLE = 'owner';
  NOWMS = Date.parse('2026-11-21T09:00:00Z');
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W2.id });
  show('winners out: Fay is still there to draw, so weeks 3 to 5 are owed and the grand waits', gd.status === 409 && owedOf(gd).length === 3 && DB.vp_purchase_raffle_draws.length === 2, JSON.stringify(gd.body));
  await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: W2.id, week: '2026-11-06' });
  var x3w = DB.vp_purchase_raffle_draws[2];
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('week 3 drawn (Fay, the last one left): weeks 4 and 5 have nobody left to draw, so "none", not owed', x3w && x3w.entries_total === 1 && st.body.weekly.map(function (w) { return w.status; }).join(',') === 'drawn,drawn,drawn,none,none', JSON.stringify(st.body.weekly));
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W2.id });
  var x3 = DB.vp_purchase_raffle_draws[3] || {};
  show('the grand prize leaves out all three weekly winners (Gil only)', gd.status === 200 && x3.entries_total === 1 && /^Gil/.test(x3.winner_name) && [x1, x2, x3w].every(function (x) { return x.entrant_id !== x3.entrant_id; }), JSON.stringify(x3));
  /* Review 2 Dec 2026 SHOULD 1: week 1's winner redrawn AFTER the grand puts them back in weeks 4 and 5's pools. Those weeks have no
     row and the grand is made, so they had no draw (draw-week refuses them): never owed, and a later grand redraw is not blocked. */
  NOWMS += 20000;
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: x1.id, reason: 'not eligible' });
  st = await call(handlePraffleState, { venue_id: VENUE });
  show('winners out, week 1 redrawn after the grand: weeks 4 and 5 (no row) stay "none", not owed', rd.status === 200 && st.body.weekly.map(function (w) { return w.status; }).join(',') === 'none,drawn,drawn,none,none', JSON.stringify(st.body.weekly));
  NOWMS += 20000;
  rd = await call(handlePraffleRedraw, { venue_id: VENUE, draw_id: x3.id, reason: 'not eligible' });
  NOWMS += 20000;
  gd = await call(handlePraffleDraw, { venue_id: VENUE, raffle_id: W2.id });
  show('and the grand prize can then be redrawn (no week owed for ever)', rd.status === 200 && gd.status === 200 && owedOf(gd).length === 0, JSON.stringify(gd.body).slice(0, 300));

  print('weekly routes leave a one-draw raffle alone');
  world(true); ROLE = 'owner';
  s = await setup();
  NOWMS = Date.parse('2026-10-23T09:00:00Z');
  dw = await call(handlePraffleDrawWeek, { venue_id: VENUE, raffle_id: raffle().id, week: '2026-10-23' });
  show('a one-draw raffle has no weekly draw', dw.status === 409 && /one draw at the end/.test(dw.body.error));
  show('and its state carries no weekly list', !(await call(handlePraffleState, { venue_id: VENUE })).body.weekly);

  print('members list: matched by mobile at THIS venue only, details and opt-in carried over, never invented');
  world(true); ROLE = 'owner'; await setup(); ROLE = 'host';
  DB.vp_captures.push(
    { id: 'c-alan', venue_id: VENUE, first_name: 'Alan', last_name: 'Smith', email: 'alan@x.au', mobile: '0497605423', marketing_optin: true, marketing_optin_at: '2026-09-01T00:00:00.000Z', created_at: '2026-09-01T00:00:00Z' },
    { id: 'c-bea', venue_id: VENUE, first_name: 'Bea', last_name: 'Jones', email: 'bea@x.au', mobile: '+61498111222', marketing_optin: false, marketing_optin_at: null, created_at: '2026-09-01T00:00:00Z' },
    { id: 'c-cat', venue_id: VENUE, first_name: 'Cat', last_name: 'Lee', email: null, mobile: '0499333444', marketing_optin: null, created_at: '2026-09-01T00:00:00Z' },
    { id: 'c-spaced', venue_id: VENUE, first_name: 'Dot', last_name: 'Spaced', email: null, mobile: '0412 345 678', marketing_optin: false, created_at: '2026-09-01T00:00:00Z' },
    { id: 'c-other', venue_id: OTHER, first_name: 'Olly', last_name: 'Other', email: 'olly@x.au', mobile: '0411999888', marketing_optin: true, marketing_optin_at: '2026-09-01T00:00:00.000Z', created_at: '2026-09-01T00:00:00Z' });
  ROLE = 'manager';   // the venue's own manager sees names from its list (S1, 20 Dec 2026: never a host login)
  var lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0497 605 423' });
  show('a mobile on the members list is found, as first name and last initial', lk.status === 200 && lk.body.known === false && lk.body.member === true && /^Alan S\.?$/.test(lk.body.name), JSON.stringify(lk.body));
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '+61 498 111 222' });
  show('the match is on the NORMALISED mobile (stored +61, typed 04)', lk.body.member === true && lk.body.first_name === 'Bea', JSON.stringify(lk.body));
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412345678' });
  show('a member stored with spaces (0412 345 678) still matches', lk.body.member === true && lk.body.first_name === 'Dot', JSON.stringify(lk.body));
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0411999888' });
  show('a member of ANOTHER venue is not matched', lk.status === 200 && lk.body.member === false, JSON.stringify(lk.body));
  ROLE = 'host';
  e = await enter('0411999888', null);
  show('and entering that mobile asks for details, nothing carried from the other venue', e.status === 400 && e.body.needs_details === true && DB.vp_purchase_raffle_entrants.length === 0, JSON.stringify(e.body));
  e = await enter('0497605423', null);
  var alan = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Alan'; })[0];
  show('Yes on a member adds them from their own details, no form', e.status === 200 && e.body.new_entrant === true && alan && alan.last_name === 'Smith' && alan.email === 'alan@x.au' && alan.phone === '+61497605423', JSON.stringify(e.body));
  show('the member link is recorded', alan && alan.member_capture_id === 'c-alan');
  show('opt-in carried over when the member gave it (true, with their own time)', alan && alan.marketing_opt_in === true && alan.opted_in_at === '2026-09-01T00:00:00.000Z', JSON.stringify(alan));
  NOWMS += 61000;
  e = await enter('0498111222', null);
  var bea = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Bea'; })[0];
  show('opt-in carried over when the member did not give it (false, never invented)', bea && bea.marketing_opt_in === false && bea.opted_in_at === null, JSON.stringify(bea));
  NOWMS += 61000;
  e = await enter('0499333444', { first_name: 'Hacker', marketing_opt_in: true });
  var cat = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Cat'; })[0];
  show('a request cannot give a member an opt-in they never ticked, or swap their name', e.status === 200 && cat && cat.marketing_opt_in === false && DB.vp_purchase_raffle_entrants.every(function (x) { return x.first_name !== 'Hacker'; }), JSON.stringify(e.body));
  show('nothing was written to the other venue\'s list', DB.vp_captures.filter(function (c) { return c.venue_id === OTHER; }).length === 1 && DB.vp_captures.filter(function (c) { return c.id === 'c-other'; })[0].mobile === '0411999888');
  /* review r2 N1 (optin-withdrawn, 20 Dec 2026): a member opted in with no time on record keeps NO time, never "now", so the
     raffle file cannot pass them off as a yes newer than a later untick at this venue */
  DB.vp_captures.push({ id: 'c-notime', venue_id: VENUE, first_name: 'Nat', last_name: 'Time', email: 'nat@x.au', mobile: '0497000111', marketing_optin: true, marketing_optin_at: null, created_at: '2026-09-01T00:00:00Z' });
  NOWMS += 61000;
  e = await enter('0497000111', null);
  var nat = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Nat'; })[0];
  show('a member opted in with no time on record: opt-in carried, time left empty (never stamped now)', e.status === 200 && nat && nat.marketing_opt_in === true && nat.opted_in_at === null, JSON.stringify(nat));

  print('the new-customer form asks only what the venue collects');
  world(true); ROLE = 'owner'; await setup(); ROLE = 'host';
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: true, collect_last_name: false, collect_email: false, collect_postcode: false, collect_marketing_optin: false }];
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412000001' });
  show('first name only: the form fields say so', JSON.stringify(lk.body.form) === '{"first_name":true,"last_name":false,"email":false,"postcode":false,"marketing_optin":false}', JSON.stringify(lk.body.form));
  e = await enter('0412000001', { first_name: 'Cy', last_name: 'Sneaky', email: 'cy@x.au', postcode: '4000', marketing_opt_in: true });
  var cy = DB.vp_purchase_raffle_entrants[0];
  show('fields the venue does not collect are dropped on the server, and no tick without the setting', e.status === 200 && cy.first_name === 'Cy' && cy.last_name === '' && cy.email === null && !cy.postcode && cy.marketing_opt_in === false && DB.vp_captures.length === 0, JSON.stringify(cy));
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: false, collect_last_name: false }]; NOWMS += 61000;
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412000002' });
  show('no name collected at all: the first name is still asked (the winner is named on the TV)', lk.body.form.first_name === true && lk.body.form.last_name === false);
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: false, collect_last_name: true }];
  lk = await call(handlePraffleLookup, { venue_id: VENUE, raffle_id: raffle().id, phone: '0412000003' });
  show('only a last name switched on: the first name is still asked, always', lk.body.form.first_name === true && lk.body.form.last_name === true, JSON.stringify(lk.body.form));
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: false, collect_last_name: false }];
  e = await enter('0412000002', { last_name: 'NoFirst' });
  show('and a first name is required by the server too', e.status === 400 && e.body.needs_details === true && DB.vp_purchase_raffle_entrants.length === 1, JSON.stringify(e.body));
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: true, collect_last_name: true, collect_email: true, collect_postcode: true, collect_marketing_optin: true }]; NOWMS += 61000;
  e = await enter('0412000003', { first_name: 'Di', last_name: 'Full', email: 'bad' });
  show('a collected email must work', e.status === 400 && e.body.needs_details === true);
  e = await enter('0412000003', { first_name: 'Di', last_name: 'Full', email: 'di@x.au', postcode: '4000', marketing_opt_in: false });
  var di = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Di'; })[0];
  show('everything collected is kept, and no 18+ tick is needed', e.status === 200 && di.last_name === 'Full' && di.email === 'di@x.au' && di.postcode === '4000');

  print('ticking offers joins the members list; not ticking does not; an email match fills an empty mobile only');
  show('no tick, no list: Di did not join', DB.vp_captures.length === 0);
  NOWMS += 61000;
  e = await enter('0412000004', { first_name: 'Eli', last_name: 'Tick', email: 'eli@x.au', postcode: '4001', marketing_opt_in: true });
  var cap = DB.vp_captures[0], eli = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.first_name === 'Eli'; })[0];
  show('a ticked new entrant joins this venue\'s members list, from the purchase raffle, with consent time', DB.vp_captures.length === 1 && cap.venue_id === VENUE && cap.marketing_optin === true && !!cap.marketing_optin_at && cap.source === 'purchase-raffle' && cap.mobile === '+61412000004' && cap.email === 'eli@x.au', JSON.stringify(cap));
  show('the tick records the words they saw: vpc-3-14nov, no age words in the offers text', cap.consent_version === 'vpc-3-14nov' && !/18/.test(String(cap.consent_version)));
  show('and the entrant is linked to that member', eli.member_capture_id === cap.id && eli.marketing_opt_in === true);
  DB.vp_captures.push({ id: 'c-dee', venue_id: VENUE, first_name: 'Dee', email: 'dee@x.au', mobile: null, marketing_optin: false, created_at: '2026-09-01T00:00:00Z' },
                      { id: 'c-eve', venue_id: VENUE, first_name: 'Eve', email: 'eve@x.au', mobile: '+61411222333', marketing_optin: false, created_at: '2026-09-01T00:00:00Z' },
                      { id: 'c-fay', venue_id: OTHER, first_name: 'Fay', email: 'fay@x.au', mobile: null, marketing_optin: false, created_at: '2026-09-01T00:00:00Z' });
  NOWMS += 61000;
  e = await enter('0412000005', { first_name: 'Dee', last_name: 'Lee', email: 'dee@x.au', postcode: '4000', marketing_opt_in: false });
  var dee = DB.vp_purchase_raffle_entrants.filter(function (x) { return x.phone === '+61412000005'; })[0];
  show('an email that matches a member with no mobile fills the mobile in and links them', e.status === 200 && DB.vp_captures.filter(function (c) { return c.id === 'c-dee'; })[0].mobile === '+61412000005' && dee.member_capture_id === 'c-dee', JSON.stringify(DB.vp_captures.filter(function (c) { return c.id === 'c-dee'; })[0]));
  show('and a member who did not tick stays off the offers list', DB.vp_captures.filter(function (c) { return c.id === 'c-dee'; })[0].marketing_optin === false && DB.vp_captures.length === 4);
  NOWMS += 61000;
  e = await enter('0412000006', { first_name: 'Eve', last_name: 'Lee', email: 'eve@x.au', postcode: '4000', marketing_opt_in: false });
  show('a mobile that is already there is never overwritten, and no link is made', DB.vp_captures.filter(function (c) { return c.id === 'c-eve'; })[0].mobile === '+61411222333' && DB.vp_purchase_raffle_entrants.filter(function (x) { return x.phone === '+61412000006'; })[0].member_capture_id === null);
  NOWMS += 61000;
  e = await enter('0412000007', { first_name: 'Fay', last_name: 'Lee', email: 'fay@x.au', postcode: '4000', marketing_opt_in: false });
  show('another venue\'s member with the same email is not touched or linked', DB.vp_captures.filter(function (c) { return c.id === 'c-fay'; })[0].mobile === null && DB.vp_purchase_raffle_entrants.filter(function (x) { return x.phone === '+61412000007'; })[0].member_capture_id === null);

  // THE THREE PAGE FIXES (2 Dec, onto the weekly line): read the shipped page, because the page is not run here.
  var PAGE = readFile('venueplay/app/purchase-raffle/index.html');
  show('removing a prize refreshes the terms preview straight away', /if\(x && \$\("prizes"\)\.children\.length>1\)\{ x\.parentNode\.remove\(\); previewSoon\(\); \}/.test(PAGE));
  show('Copy the terms copies the terms on screen (the preview), and is switched off when there are none', /var t=_termsShown; if\(!t\) return;/.test(PAGE) && /\$\("copyTerms"\)\.disabled=!_termsShown;/.test(PAGE) && PAGE.indexOf('G.raffle&&G.raffle.terms_text)||""; if(!t) return;') < 0);
  show('dates and times on the page use the same venue zone as the set-up fields (Brisbane if blank, like the Worker), never Sydney', /var tz=venueTz\(\), o=/.test(PAGE) && /function venueTz\(\)\{ return \(G\.venue&&G\.venue\.timezone\)\|\|"Australia\/Brisbane"; \}/.test(PAGE) && PAGE.indexOf('||"Australia/Sydney"') < 0);
  /* THE NUMBER ONCE (4 Dec, INBOX 1123 (1)): a message that ends with the help line does not also name the number itself. */
  var prLines = PAGE.split('\n'), prTwice = [], prWith = 0;
  prLines.forEach(function (l, i) { if (/\+\s*SUPPORT_HOURS_LINE/.test(l)) { prWith++; if (l.indexOf('5228 3667') !== -1) prTwice.push(i + 1); } });
  show('the number once: no message on the page names 07 5228 3667 and then adds the help line (which names it again)', prWith === 2 && prTwice.length === 0 && (PAGE.match(/5228 3667/g) || []).length === 1, JSON.stringify({ withLine: prWith, twice: prTwice }));
  show('the started raffle says, with the number once: "...To change them, contact venueplay. Need a hand? Call us on 07 5228 3667, ..."', PAGE.indexOf('(started ? "Started. The dates, prizes and terms are locked. To change them, contact venueplay. "+SUPPORT_HOURS_LINE : "")') !== -1);
  show('entries still open says, with the number once: "...To draw early, contact venueplay. Need a hand? Call us on 07 5228 3667, ..."', PAGE.indexOf('The draw unlocks when they close. To draw early, contact venueplay. "+SUPPORT_HOURS_LINE;') !== -1);
  show('the raffle page never says "press 2" (it is not a game-night line)', PAGE.indexOf('press 2') === -1 && PAGE.indexOf('press two') === -1);

  print('the weekly draw dates in Perth, Brisbane and Adelaide (2 Dec, INBOX 1043): the venue\'s day and time, daylight saving included');
  var tzW = function (tz, from, to, dow, hhmm) {
    return praffleWeeks({ shape: 'weekly_grand', weekly_dow: dow, weekly_time: hhmm, starts_at: praffleLocalToIso(from, '00:00', tz), closes_at: praffleLocalToIso(to, '21:30', tz) }, tz);
  };
  var wkP = tzW('Australia/Perth', '2026-12-01', '2026-12-31', 5, '23:00');
  show('Perth, Fridays at 11 pm: the weeks are the Perth Fridays (4, 11, 18, 25 Dec) at 15:00Z, though that is Saturday in Brisbane', JSON.stringify(wkP.map(function (w) { return w.week; })) === '["2026-12-04","2026-12-11","2026-12-18","2026-12-25"]' && wkP[0].at === '2026-12-04T15:00:00.000Z', JSON.stringify(wkP));
  var wkB = tzW('Australia/Brisbane', '2026-12-01', '2026-12-31', 5, '19:00');
  show('Brisbane, Fridays at 7 pm: 09:00Z each week', wkB.length === 4 && wkB[0].week === '2026-12-04' && wkB[0].at === '2026-12-04T09:00:00.000Z' && wkB[3].at === '2026-12-25T09:00:00.000Z', JSON.stringify(wkB));
  var wkA = tzW('Australia/Adelaide', '2027-03-26', '2027-04-16', 5, '19:00');
  show('Adelaide across the end of daylight saving (4 Apr 2027): 7 pm is 08:30Z (UTC+10:30) before and 09:30Z (UTC+9:30) after', JSON.stringify(wkA.map(function (w) { return w.at; })) === '["2027-03-26T08:30:00.000Z","2027-04-02T08:30:00.000Z","2027-04-09T09:30:00.000Z","2027-04-16T09:30:00.000Z"]', JSON.stringify(wkA));
  show('the close time: 9:30 pm on 31 Dec is 13:30Z in Perth, 11:30Z in Brisbane, 11:00Z in Adelaide', praffleLocalToIso('2026-12-31', '21:30', 'Australia/Perth') === '2026-12-31T13:30:00.000Z' && praffleLocalToIso('2026-12-31', '21:30', 'Australia/Brisbane') === '2026-12-31T11:30:00.000Z' && praffleLocalToIso('2026-12-31', '21:30', 'Australia/Adelaide') === '2026-12-31T11:00:00.000Z');
  var sp2 = function (x) { return String(x).replace(/[\s  ]+/g, ' '); };
  show('the terms words for that close read 9:30 pm on Thursday 31 December 2026 in each venue\'s own zone', ['Australia/Perth', 'Australia/Brisbane', 'Australia/Adelaide'].every(function (tz) { var w = sp2(praffleLocalWords(praffleLocalToIso('2026-12-31', '21:30', tz), tz, true)); return /Thursday,? 31 December 2026/.test(w) && /9:30 pm/.test(w); }), sp2(praffleLocalWords('2026-12-31T13:30:00.000Z', 'Australia/Perth', true)));
  show('the week\'s draw date label is the venue\'s date ("Friday 4 December 2026" for the Perth week at 15:00Z), whatever the server clock\'s zone', praffleWeekWords(wkP[0].week) === 'Friday 4 December 2026', praffleWeekWords(wkP[0].week));
  show('no time zone saved: the weeks are worked out in Brisbane (the page falls back to Brisbane too)', tzW(null, '2026-12-01', '2026-12-31', 5, '19:00')[0].at === '2026-12-04T09:00:00.000Z');

  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('purchase raffle: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
