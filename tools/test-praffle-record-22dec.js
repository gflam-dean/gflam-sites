/* THE VENUE DOWNLOADS ITS OWN RAFFLE DRAW RECORDS (Dean, 22 Dec 2026, INBOX 1318 t16: "venues download their own draw
   records, with the download first warning"; builds/raffle-record-keeping-law-21dec.md: the duty to keep the record is the
   venue's, 5 years in Queensland for a raffle over $2,000).
   GET /host/praffle/record?venue_id=&from=&to=&draw_id=&raffle_id= answers a CSV, one row per draw, from what the database
   already holds: raffle, organiser, draw date and time in the venue's own time, prize, the entry picked, entries and
   entrants at the draw, the winner's name and contact, redraws. Owner, or a manager with Draws and raffles; the mobile and
   email only for who may read player contacts. Only THIS venue's draws. A venue that has left (ended, cancelled...) can
   still download; a venue HQ has switched off for another reason cannot.
   The warning box on the cancel screen and on the "you have left" card, and the shared download helper, are checked against
   the shipped files. RUNS the real handler on tools/rig-game-worker.js. Run from the repo root:
   python3 tools/jsc_sandbox.py tools/test-praffle-record-22dec.js */
load('tools/rig-game-worker.js');
var finished = false;
var OTHER = '33333333-3333-4333-8333-333333333333';
var ROLE = 'owner', PERMS = null, ADMIN = false, LEFT = false;
requireStaff = async function (env, uid, venueId) {
  if (ROLE === 'stranger') throw httpError(403, 'Not authorised: you are not staff at this venue');
  if (LEFT) {   // the REAL requireStaff's order: a staff row, else an HQ admin row, then the venue and group kill-switch (assertVenueActive, the real one)
    var rows = DB.vp_venue_staff.filter(function (x) { return x.auth_user_id === uid && x.venue_id === venueId && ['owner', 'manager', 'host'].indexOf(x.role) >= 0; });
    var staffRow = rows[0] || null;
    if (!staffRow) {
      if (!DB.vp_platform_admins.some(function (a) { return a.auth_user_id === uid && (a.role === 'owner' || a.role === 'accounts'); })) throw httpError(403, 'Not authorised: you are not staff at this venue');
    }
    await assertVenueActive(env, venueId, 'host');
    return staffRow ? Object.assign({ auth_user_id: uid }, staffRow) : { id: null, role: 'owner', venue_id: venueId, is_admin: true, auth_user_id: uid };
  }
  return { id: 'staff-1', role: ROLE, venue_id: venueId, auth_user_id: uid, permissions: PERMS, is_admin: ADMIN };
};
function req(qs) { return { url: 'https://game.example/host/praffle/record?' + qs, headers: { get: function () { return ''; } } }; }
async function get(qs) {
  try {
    var r = await handlePraffleRecord(req(qs), ENV, json, {});
    if (r && r._b !== undefined) return { status: r.status, text: String(r._b), body: null };
    return { status: r.status, text: '', body: r.body };
  } catch (e) { return { status: (e && e.status) || 500, text: '', body: { error: String(e && e.message) } }; }
}
function lines(r) { return r.text.split('\r\n').filter(function (x) { return x !== ''; }); }
var RA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', RB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
var D1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', D2 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', D3 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3', DX = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9';
var E1 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', E2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', EX = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9';
function world() {
  NOWMS = Date.parse('2027-05-01T02:00:00.000Z');
  DB = { vp_venues: [{ id: VENUE, name: 'Deepwater Hotel', slug: 'deepwater-hotel', status: 'active', suspended_reason: null, timezone: 'Australia/Sydney', purchase_raffle_on: true },
                     { id: OTHER, name: 'Other Pub', slug: 'other-pub', status: 'active', timezone: 'Australia/Perth', purchase_raffle_on: true }],
    vp_venue_groups: [], vp_platform_admins: [],
    vp_venue_staff: [{ id: 'm1', auth_user_id: HOST, venue_id: VENUE, role: 'manager', permissions: null }],
    vp_purchase_raffles: [
      { id: RA, venue_id: VENUE, name: 'Summer Purchase Raffle', promoter: 'Deepwater Hotel Social Club', starts_at: '2026-10-23T14:00:00Z', closes_at: '2027-04-23T13:59:59Z', draw_at: '2027-04-24T09:30:00Z', status: 'drawn' },
      { id: RB, venue_id: OTHER, name: 'Other Pub Meat Tray', promoter: null, starts_at: '2026-10-23T14:00:00Z', closes_at: '2027-04-23T13:59:59Z', draw_at: '2027-04-24T09:30:00Z', status: 'drawn' }],
    vp_purchase_raffle_entrants: [
      { id: E1, raffle_id: RA, venue_id: VENUE, phone: '+61412345678', first_name: 'Bob', last_name: 'Smith', email: 'bob@example.com' },
      { id: E2, raffle_id: RA, venue_id: VENUE, phone: '+61499000111', first_name: '=SUM(1+1)', last_name: 'Lee', email: '@evil.example' },
      { id: EX, raffle_id: RB, venue_id: OTHER, phone: '+61455555555', first_name: 'Zed', last_name: 'Zane', email: 'zed@other.example' }],
    vp_purchase_raffle_entries: [],
    vp_purchase_raffle_draws: [
      { id: D1, raffle_id: RA, venue_id: VENUE, prize_index: 0, prize_text: 'A trip for two to Fiji', entrant_id: E1, winner_name: 'Bob S', phone_last3: '678', winner_entries: 3, entries_total: 40, entrants_total: 12, pick_index: 6, outcome: 'drawn', drawn_at: '2027-04-24T09:30:00Z', drawn_by_name: 'Sarah', round: 'grand' },
      { id: D2, raffle_id: RA, venue_id: VENUE, prize_index: 0, prize_text: 'Meat tray', entrant_id: E2, winner_name: '=SUM(1+1) L', phone_last3: '111', winner_entries: 1, entries_total: 20, entrants_total: 9, pick_index: 2, outcome: 'redrawn', redraw_reason: 'winner not in the room', redrawn_at: '2027-03-01T10:00:00Z', drawn_at: '2027-02-27T09:30:00Z', drawn_by_name: 'Tom', round: 'w:2027-02-27' },
      { id: D3, raffle_id: RA, venue_id: VENUE, prize_index: 0, prize_text: 'Wine pack', entrant_id: E1, winner_name: 'Bob S', phone_last3: '678', winner_entries: 2, entries_total: 22, entrants_total: 10, pick_index: 0, outcome: 'drawn', drawn_at: '2027-03-06T09:30:00Z', drawn_by_name: 'Tom', round: 'w:2027-03-06' },
      { id: DX, raffle_id: RB, venue_id: OTHER, prize_index: 0, prize_text: 'SECRET OTHER PRIZE', entrant_id: EX, winner_name: 'Zed Z', phone_last3: '555', winner_entries: 1, entries_total: 5, entrants_total: 5, pick_index: 1, outcome: 'drawn', drawn_at: '2027-04-24T09:30:00Z', drawn_by_name: 'Other', round: 'grand' }],
    vp_admin_audit: [] };
  ROLE = 'owner'; PERMS = null; ADMIN = false; LEFT = false;
}
(async function () {
  print('THE ROUTE AND THE HANDLER EXIST');
  show('the game Worker routes GET /host/praffle/record', SRC.indexOf("path === '/host/praffle/record'") > 0);
  show('handlePraffleRecord is defined', typeof handlePraffleRecord === 'function');
  if (typeof handlePraffleRecord !== 'function') { finished = true; return; }

  print('THE OWNER DOWNLOADS ALL OF ITS DRAWS');
  world();
  var r = await get('venue_id=' + VENUE);
  var L = lines(r);
  show('200 and a CSV', r.status === 200 && L.length >= 4, r.status + ' ' + r.text.slice(0, 80));
  var head = L.filter(function (x) { return x.charAt(0) !== '#'; })[0] || '';
  show('a header row naming raffle, organiser, draw date, draw time, prize, entry picked, winner name, mobile, email (plain words, R13 23 Dec)',
    ['Raffle', 'Organiser', 'Draw date (venue time)', 'Draw time (venue time)', 'Prize', 'Entry picked', 'Winner\'s name', 'Winner\'s mobile', 'Winner\'s email'].every(function (c) { return head.split(',').indexOf(c) >= 0; }), head);
  var body = L.filter(function (x) { return x.charAt(0) !== '#' && x !== head; });
  show('one row per draw of THIS venue (3), oldest first', body.length === 3 && body[0].indexOf('Meat tray') >= 0 && body[2].indexOf('A trip for two to Fiji') >= 0, String(body.length));
  var grand = body[2];
  show('the raffle name and the organiser as held', grand.indexOf('Summer Purchase Raffle') >= 0 && grand.indexOf('Deepwater Hotel Social Club') >= 0, grand);
  show('the draw date and time are the VENUE\'s own (09:30 UTC = 7:30 pm 24 April in Sydney)', grand.indexOf('2027-04-24') >= 0 && grand.indexOf('19:30') >= 0 && grand.indexOf('09:30') < 0, grand);
  show('the entry picked and the totals at the draw (entry 7 of 40, 12 people)', grand.indexOf('entry 7 of 40') >= 0 && grand.indexOf(',40,') >= 0 && grand.indexOf(',12,') >= 0, grand);
  show('the winner name and contact as held', grand.indexOf('Bob Smith') >= 0 && grand.indexOf('0412 345 678') >= 0 && grand.indexOf('bob@example.com') >= 0, grand);
  show('the weekly draw says so and the redraw keeps its reason', body[0].indexOf('weekly') >= 0 && body[0].indexOf('winner not in the room') >= 0 && body[0].indexOf('redrawn') >= 0, body[0]);
  show('a note line says the times are the venue\'s own', L[0].charAt(0) === '#' && L[0].indexOf('Australia/Sydney') >= 0, L[0]);
  show('NEVER another venue\'s draw, prize, name or mobile', r.text.indexOf('SECRET OTHER PRIZE') < 0 && r.text.indexOf('Zed') < 0 && r.text.indexOf('0455') < 0 && r.text.indexOf('Other Pub') < 0);

  print('A SPREADSHEET CANNOT RUN A NAME');
  show('a name starting with = is written with a leading apostrophe', body[0].indexOf("'=SUM(1+1) Lee") >= 0 && body[0].indexOf(',=SUM') < 0, body[0]);
  show('an email starting with @ too', body[0].indexOf("'@evil.example") >= 0, body[0]);

  print('A DATE RANGE, IN THE VENUE\'S OWN DAYS');
  r = await get('venue_id=' + VENUE + '&from=2027-03-01&to=2027-03-31');
  var b2 = lines(r).filter(function (x) { return x.charAt(0) !== '#'; }).slice(1);
  show('March only: the one March draw (6 March), not February\'s redraw, not April\'s', r.status === 200 && b2.length === 1 && b2[0].indexOf('Wine pack') >= 0, JSON.stringify(b2));
  r = await get('venue_id=' + VENUE + '&from=2027-04-24&to=2027-04-24');
  show('the last day counts whole: 7:30 pm on 24 April is on 24 April', r.status === 200 && lines(r).join('').indexOf('A trip for two to Fiji') >= 0, r.text.slice(0, 60));
  r = await get('venue_id=' + VENUE + '&from=2030-01-01&to=2030-12-31');
  show('a range with no draws says so (404), no empty file', r.status === 404 && /no raffle draws/i.test(r.body.error), JSON.stringify(r.body));
  r = await get('venue_id=' + VENUE + '&from=24-04-2027');
  show('a date that is not a date is refused (400)', r.status === 400, r.status);
  r = await get('venue_id=' + VENUE + '&from=2027-05-01&to=2027-01-01');
  show('a range back to front is refused (400)', r.status === 400, r.status);

  print('ONE FILE PER DRAW');
  r = await get('venue_id=' + VENUE + '&draw_id=' + D3);
  var b3 = lines(r).filter(function (x) { return x.charAt(0) !== '#'; }).slice(1);
  show('draw_id gives that one draw', r.status === 200 && b3.length === 1 && b3[0].indexOf('Wine pack') >= 0, JSON.stringify(b3));
  r = await get('venue_id=' + VENUE + '&raffle_id=' + RA);
  show('raffle_id gives that raffle\'s draws (3)', r.status === 200 && lines(r).filter(function (x) { return x.charAt(0) !== '#'; }).length === 4);

  print('ONLY THE VENUE\'S OWN (the IDOR)');
  r = await get('venue_id=' + VENUE + '&draw_id=' + DX);
  show('another venue\'s draw id returns nothing (404) and none of its words', r.status === 404 && JSON.stringify(r).indexOf('SECRET') < 0 && JSON.stringify(r).indexOf('Zed') < 0, r.status + ' ' + r.text.slice(0, 60));
  r = await get('venue_id=' + VENUE + '&raffle_id=' + RB);
  show('another venue\'s raffle id returns nothing (404)', r.status === 404 && r.text.indexOf('SECRET') < 0, r.status);
  ROLE = 'stranger';
  r = await get('venue_id=' + OTHER);
  show('a login that is staff nowhere there gets 403 and no rows', r.status === 403 && r.text.indexOf('SECRET') < 0, r.status);
  ROLE = 'owner';
  r = await get('venue_id=not-a-uuid');
  show('a venue_id that is not a uuid is refused', r.status >= 400 && r.status < 500, r.status);
  r = await get('');
  show('no venue_id is refused', r.status >= 400 && r.status < 500, r.status);

  print('WHO MAY DOWNLOAD, AND WHO MAY READ A CONTACT');
  ROLE = 'host';
  r = await get('venue_id=' + VENUE);
  show('a host login (not owner or manager) is refused (403)', r.status === 403, r.status);
  ROLE = 'manager'; PERMS = { draws_raffles: false };
  r = await get('venue_id=' + VENUE);
  show('a manager with Draws and raffles switched off is refused (403)', r.status === 403, r.status);
  PERMS = { draws_raffles: true, players_optin: false };
  r = await get('venue_id=' + VENUE);
  show('a manager without the players tick downloads, but no full mobile and no email', r.status === 200 && r.text.indexOf('0412 345 678') < 0 && r.text.indexOf('bob@example.com') < 0 && r.text.indexOf('678') >= 0 && r.text.indexOf('Bob S') >= 0, r.text.slice(0, 40));
  PERMS = { players_optin: true };
  r = await get('venue_id=' + VENUE);
  show('a manager with the players tick gets the contacts', r.status === 200 && r.text.indexOf('0412 345 678') >= 0 && r.text.indexOf('bob@example.com') >= 0);
  ROLE = 'manager'; PERMS = null; ADMIN = true;
  r = await get('venue_id=' + VENUE);
  show('HQ (View as) gets the contacts', r.status === 200 && r.text.indexOf('0412 345 678') >= 0);
  ADMIN = false; ROLE = 'owner';

  print('A VENUE THAT HAS LEFT CAN STILL DOWNLOAD');
  LEFT = true;
  DB.vp_venues[0].status = 'suspended'; DB.vp_venues[0].suspended_reason = 'ended';
  DB.vp_venue_staff = [{ id: 'o1', auth_user_id: HOST, venue_id: VENUE, role: 'owner', permissions: null }];
  r = await get('venue_id=' + VENUE);
  show('ended: the owner still gets the file', r.status === 200 && r.text.indexOf('A trip for two to Fiji') >= 0, r.status);
  DB.vp_venues[0].suspended_reason = 'nonpayment';
  r = await get('venue_id=' + VENUE);
  show('a failed card: the owner still gets the file (the 90 days run for them too)', r.status === 200, r.status);
  DB.vp_venues[0].suspended_reason = 'hq_hold';
  r = await get('venue_id=' + VENUE);
  show('switched off by HQ for another reason: still refused (403)', r.status === 403, r.status);
  DB.vp_venues[0].suspended_reason = 'ended';
  DB.vp_venue_staff = [{ id: 'h1', auth_user_id: HOST, venue_id: VENUE, role: 'host', permissions: null }];
  r = await get('venue_id=' + VENUE);
  show('a host login at a venue that has left: refused', r.status === 403, r.status);
  DB.vp_venue_staff = [{ id: 'o2', auth_user_id: HOST, venue_id: OTHER, role: 'owner', permissions: null }];
  r = await get('venue_id=' + VENUE);
  show('an owner of ANOTHER venue, asking for a venue that has left: refused', r.status === 403 && r.text.indexOf('Fiji') < 0, r.status);
  LEFT = false;

  print('REVIEW 22 DEC: HQ VIEW AS, A GROUP HQ SWITCHED OFF, NAMES');
  LEFT = true;
  DB.vp_venues[0].status = 'suspended'; DB.vp_venues[0].suspended_reason = 'ended';
  DB.vp_venue_staff = [];
  DB.vp_platform_admins = [{ auth_user_id: HOST, role: 'owner' }];
  r = await get('venue_id=' + VENUE);
  show('HQ View as (owner admin) downloads for a venue that has left, with contacts', r.status === 200 && r.text.indexOf('0412 345 678') >= 0, r.status);
  DB.vp_platform_admins = [{ auth_user_id: HOST, role: 'staff' }];
  r = await get('venue_id=' + VENUE);
  show('an HQ staff-role login is refused, as requireStaff refuses it', r.status === 403, r.status);
  DB.vp_platform_admins = [];
  r = await get('venue_id=' + VENUE);
  show('a login that is neither staff nor HQ is refused at a venue that has left', r.status === 403, r.status);
  DB.vp_venue_staff = [{ id: 'o1', auth_user_id: HOST, venue_id: VENUE, role: 'owner', permissions: null }];
  DB.vp_venues[0].suspended_reason = 'cancelled'; DB.vp_venues[0].group_id = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
  DB.vp_venue_groups = [{ id: 'ffffffff-ffff-4fff-8fff-fffffffffff1', status: 'suspended' }];
  r = await get('venue_id=' + VENUE);
  show('a venue that has left in a group HQ switched off: refused (403)', r.status === 403 && r.text.indexOf('Fiji') < 0, r.status);
  DB.vp_venue_groups[0].status = 'active';
  r = await get('venue_id=' + VENUE);
  show('...and with the group active again it downloads', r.status === 200, r.status);
  LEFT = false; DB.vp_venues[0].status = 'active'; DB.vp_venues[0].suspended_reason = null; DB.vp_venues[0].group_id = null;
  DB.vp_purchase_raffle_entrants[0].last_name = null;
  r = await get('venue_id=' + VENUE + '&draw_id=' + D1);
  show('a missing last name prints the first name alone, never "null"', r.status === 200 && r.text.indexOf('null') < 0 && /,Bob,/.test(r.text), r.text.split('\r\n')[2]);
  DB.vp_purchase_raffle_entrants[0].last_name = 'Smith';
  DB.vp_purchase_raffle_entrants[1].first_name = '\t=1+1';
  r = await get('venue_id=' + VENUE + '&draw_id=' + D2);
  show('a name starting with a tab is guarded too', r.status === 200 && r.text.indexOf("'\t=1+1") >= 0, JSON.stringify(r.text.split('\r\n')[2]));
  var HSLICE = SRC.slice(SRC.indexOf('async function handlePraffleRecord'), SRC.indexOf('async function handlePraffleRecord') + 6000);
  show('the response exposes Content-Disposition so the page can read the file name', HSLICE.indexOf("'Access-Control-Expose-Headers': 'Content-Disposition'") >= 0);
  var BILL2 = readFile('venueplay/app/billing.html');
  show('the left card has one button for each venue that has left, naming it when there are two', BILL2.indexOf('function leftRecordButtons(d)') > 0 && BILL2.indexOf('vs.length > 1 ? \' for \'') > 0 && BILL2.indexOf('data-venue="') > 0);
  show('...each button downloads its own venue', BILL2.indexOf('recordsDownload(lrb.getAttribute("data-venue")') > 0 && BILL2.indexOf('filter(function(x){ return x.left; })[0]') < 0);

  print('THE FILE NAME CARRIES THE DATE');
  show('praffleRecordFilename exists', typeof praffleRecordFilename === 'function');
  if (typeof praffleRecordFilename === 'function') {
    var fn = praffleRecordFilename(DB.vp_venues[0], '2027-03-01', '2027-03-31', null, Date.parse('2027-05-01T02:00:00Z'));
    show('range file: venue, range, and the day it was made', /^venueplay-raffle-record-deepwater-hotel-2027-03-01-to-2027-03-31-made-2027-05-01\.csv$/.test(fn), fn);
    var fn2 = praffleRecordFilename(DB.vp_venues[0], null, null, D3, Date.parse('2027-05-01T02:00:00Z'));
    show('one-draw file names the draw', /^venueplay-raffle-draw-dddddddd-made-2027-05-01\.csv$/.test(fn2), fn2);
    var fn3 = praffleRecordFilename({ slug: '../x"y', timezone: 'Australia/Sydney' }, null, null, null, Date.parse('2027-05-01T02:00:00Z'));
    show('a slug can never break the header', /^[A-Za-z0-9._-]+$/.test(fn3), fn3);
  }

  print('THE WARNING BOXES AND THE SHARED HELPER (shipped files)');
  var BILL = readFile('venueplay/app/billing.html');
  var HELP = readFile('venueplay/app/vp-drawrecord.js');
  var WORDS = 'Download your draw records first';
  show('the helper can fetch another route, with a file name from the server', HELP.indexOf('opts.api + (opts.path || (') >= 0 && HELP.indexOf('Content-Disposition') >= 0);
  show('billing.html loads the helper', BILL.indexOf('<script src="/app/vp-drawrecord.js"></script>') >= 0);
  var iCancel = BILL.indexOf('id="whyMore"');
  var iBox = BILL.indexOf('id="whyRecords"');
  show('the cancel dialog carries a records box with a button', iBox > 0 && BILL.indexOf('id="whyRecordsBtn"') > 0);
  show('...above the buttons that cancel (before "Cancel this venue")', iBox > 0 && iBox < BILL.indexOf('id="whyGo"'));
  show('...says the words', BILL.indexOf(WORDS) >= 0);
  show('the "you have left" card carries the box while the 90 days run', BILL.indexOf("(st.kept_until ? '<div id=\"leftRecords\"") > 0 && BILL.indexOf('leftRecordsBtn') > 0);
  show('the button reads the game Worker\'s /host/praffle/record', BILL.indexOf('/host/praffle/record') >= 0);
  var ALLTEXT = BILL.slice(BILL.indexOf('id="whyRecords"') - 200, BILL.indexOf('id="whyRecords"') + 900);
  show('no dash and no capital V in the new words', !/venueplay[^<]{0,0}—/.test(ALLTEXT) && ALLTEXT.indexOf('VenuePlay') < 0 && ALLTEXT.indexOf('—') < 0 && ALLTEXT.indexOf('–') < 0);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('raffle record download: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
