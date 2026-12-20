/* THE STAFF WELCOME TEXT GOES ONCE, TO A NUMBER THAT MAY BE TEXTED (breaker of 20 Dec 2026, messages area, finding S2).

   vpbAddHost and vpbAddManager texted "<venue> has set you up on venueplay..." on EVERY call, including when the person was already on
   every venue asked for, and there was no limit per mobile or per account. So any venue owner (a free-month prospect too) could press
   Add host again and again with the same, or any, Australian mobile: a text each press, paid for by venueplay, with an owner-typed
   venue name in it. The text also ignored our own opt-out list and never read Mobile Message's "blocked" answer.

   Now: the text goes only when a new staff row was written in this call, at most ONE staff welcome per mobile per 24 hours (a row in
   vp_admin_audit, written BEFORE the text goes, so two presses cannot both send), never to a mobile on our opt-out list, and a read
   of either that fails sends nothing (the row is already there, the owner can tell them).

   RUNS the real Worker (tools/rig-billing-worker.js): vpbAddHost and vpbAddManager over the fake database, with Mobile Message faked
   (nothing is ever sent). Run from the repo root:  jsc tools/test-staff-welcome-once-20dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
function settle() { for (var i = 0; i < 20; i++) drainMicrotasks(); }
function U(n) { return '68000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var VD = '68000000-0000-4000-8000-00000000000f', VE = '68000000-0000-4000-8000-0000000000e1', OWNER = U(1);
function rq(who, body) {
  var h = { authorization: who ? 'Bearer ' + who : '', 'x-vp-venue': '' };
  return { url: 'https://api.venueplay.com.au/x', method: 'POST', headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
           json: function () { return Promise.resolve(body || {}); }, text: function () { return Promise.resolve(JSON.stringify(body || {})); } };
}
(async function () {
  vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
  var MM = [], MMANSWER = 'success', BREAK_RB = false, GATE = { on: false, reads: 0, readbacks: 0, claims: 0, ids: false };
  var rigFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url);
    var pg = /\/auth\/v1\/admin\/users\?per_page=(\d+)&page=(\d+)/.exec(u);
    if (pg) { var per = +pg[1], pgn = +pg[2]; return Promise.resolve(resp(200, { users: tbl('auth').slice((pgn - 1) * per, pgn * per) })); }
    if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) {
      var m = JSON.parse(opts.body).messages[0]; MM.push(m);
      return Promise.resolve(resp(200, { results: [{ status: MMANSWER, message_id: 'm' + MM.length }] }));
    }
    if (BREAK_RB && /vp_admin_audit\?[^ ]*staff_welcome_sms[^ ]*order=/.test(u) && !(opts && opts.method && opts.method !== 'GET')) return Promise.resolve(resp(503, {}));
    /* RACE GATE (section 11): hold each claim write until BOTH presses have read the cap, so both see "no row" as two real simultaneous presses would. */
    if (GATE.on && /vp_admin_audit/.test(u)) {
      if (!opts || !opts.method || opts.method === 'GET') { if (/staff_welcome_sms/.test(u)) { GATE.reads++; if (/order=/.test(u)) GATE.readbacks++; } }
      else if (/staff_welcome_sms/.test(opts.body || '')) {
        if (GATE.ids) {   /* uuid-like ids that fall as time goes on (the newest claim has the LOWEST id) and a time that rises: id order alone would crown the wrong press */
          var cb = JSON.parse(opts.body), k = ++GATE.claims; cb.id = 'ffffffff-0000-4000-8000-' + ('000000000000' + (999999 - k)).slice(-12); cb.created_at = new Date(Date.now() - 60000 + k * 1000).toISOString();   // relative to now (date-scan, R12 assembly 20 Dec): a fixed 20 Dec stamp fell outside the Worker's 24 h read from 21 Dec
          opts = Object.assign({}, opts, { body: JSON.stringify(cb) });
          if (k === 2) return new Promise(function (go) { var n = 0; (function w2() { if (GATE.readbacks >= 1 || ++n > 300) go(rigFetch(url, opts)); else Promise.resolve().then(w2); })(); });
          return new Promise(function (go) { var n = 0; (function w1() { if (GATE.reads >= 2 || ++n > 300) go(rigFetch(url, opts)); else Promise.resolve().then(w1); })(); });
        }
        return new Promise(function (go) { var n = 0; (function wait() { if (GATE.reads >= 2 || ++n > 200) go(rigFetch(url, opts)); else Promise.resolve().then(wait); })(); });
      }
    }
    return rigFetch(url, opts);
  };
  function fresh() {
    DB = {}; FAIL = {}; MM.length = 0; MMANSWER = 'success';
    DB.venueplay_founding = [{ id: 'FD', plan: 'monthly', contact_email: 'gm@pub.example', status: 'card_on_file' }];
    DB.vp_venues = [{ id: VD, name: 'Deepwater Hotel', founding_id: 'FD', status: 'active', slug: 'deepwater', created_at: '2026-01-01T00:00:00Z' },
                    { id: VE, name: 'The Anchor', founding_id: 'FD', status: 'active', slug: 'anchor', created_at: '2026-01-01T00:00:00Z' }];
    DB.vp_platform_admins = [];
    DB.vp_venue_staff = [{ id: 'd1', auth_user_id: OWNER, venue_id: VD, role: 'manager', permissions: null, is_account_owner: true },
                         { id: 'd2', auth_user_id: OWNER, venue_id: VE, role: 'manager', permissions: null, is_account_owner: true }];
    DB.auth = [{ id: OWNER, phone: '61400000001' }];
  }
  var ENVX = Object.assign({}, ENV, { MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p' });

  section('1. a host pressed Add host three times with the same mobile and venue: ONE text');
  fresh();
  var r1 = await vpbAddHost(rq(OWNER, { label: 'Sam', mobile: '0412 345 678', venue_ids: [VD] }), ENVX, J);
  var r2 = await vpbAddHost(rq(OWNER, { label: 'Sam', mobile: '0412 345 678', venue_ids: [VD] }), ENVX, J);
  var r3 = await vpbAddHost(rq(OWNER, { label: 'Sam', mobile: '0412 345 678', venue_ids: [VD] }), ENVX, J);
  check('all three presses answer ok (nothing about the answers changed)', r1.status === 200 && r2.status === 200 && r3.status === 200, [r1.status, r2.status, r3.status]);
  check('only one staff row was written', tbl('vp_venue_staff').filter(function (x) { return x.role === 'host'; }).length === 1);
  check('ONE welcome text went, not three', MM.length === 1, MM.length);
  check('ONE claim row was written, not three (the early look stops a repeat press before it writes)', tbl('vp_admin_audit').filter(function (x) { return x.action === 'staff_welcome_sms'; }).length === 1, tbl('vp_admin_audit').length);
  check('it names the venue and the sign-in address (the words are unchanged)', MM.length === 1 && /^Deepwater Hotel has set you up on venueplay\. To sign in visit venueplay\.com\.au\/app\./.test(MM[0].message), MM[0] && MM[0].message);

  section('2. one number added at venue after venue: still ONE text a day');
  fresh();
  await vpbAddHost(rq(OWNER, { label: 'Pat', mobile: '0412 000 111', venue_ids: [VD] }), ENVX, J);
  await vpbAddHost(rq(OWNER, { label: 'Pat', mobile: '0412 000 111', venue_ids: [VE] }), ENVX, J);
  check('a second venue for the same mobile on the same day sends no second text', MM.length === 1, MM.length);
  check('ONE claim row, not two: the early look stops the second press before it writes a claim', tbl('vp_admin_audit').filter(function (x) { return x.action === 'staff_welcome_sms'; }).length === 1, tbl('vp_admin_audit'));
  check('...though the second venue row was written', tbl('vp_venue_staff').filter(function (x) { return x.role === 'host'; }).length === 2);

  section('3. the same cap holds for a manager');
  fresh();
  await vpbAddManager(rq(OWNER, { label: 'Kim', mobile: '0412 222 333', venue_ids: [VD], permissions: {} }), ENVX, J);
  await vpbAddManager(rq(OWNER, { label: 'Kim', mobile: '0412 222 333', venue_ids: [VD], permissions: {} }), ENVX, J);
  check('one text for a manager pressed twice', MM.length === 1, MM.length);

  section('4. a number that opted out of our texts is never texted');
  fresh();
  DB.vp_admin_audit = [{ id: 'o1', action: 'sms_opted_out', target: 'sms:+61412999000', created_at: '2026-12-01T00:00:00Z' }];
  var ro = await vpbAddHost(rq(OWNER, { label: 'Opt', mobile: '0412 999 000', venue_ids: [VD] }), ENVX, J);
  check('the host is still added (access is not a message)', ro.status === 200 && tbl('vp_venue_staff').some(function (x) { return x.role === 'host'; }), ro);
  check('no text went to the opted-out number', MM.length === 0, MM.length);

  section('5. Mobile Message says blocked: written down as an opt-out, no second try');
  fresh(); MMANSWER = 'blocked';
  await vpbAddHost(rq(OWNER, { label: 'Blk', mobile: '0412 888 777', venue_ids: [VD] }), ENVX, J);
  check('one attempt was made', MM.length === 1, MM.length);
  check('the number is now on our opt-out list', (tbl('vp_admin_audit') || []).some(function (x) { return x.action === 'sms_opted_out' && x.target === 'sms:+61412888777'; }), tbl('vp_admin_audit'));

  section('6. the read that guards the cap fails: nothing is sent, the host is still added');
  fresh(); FAIL['vp_admin_audit:GET'] = 5;
  var rf = await vpbAddHost(rq(OWNER, { label: 'Fl', mobile: '0412 111 999', venue_ids: [VD] }), ENVX, J);
  check('the host is added', rf.status === 200 && tbl('vp_venue_staff').some(function (x) { return x.role === 'host'; }), rf);
  check('no text went on a failed read', MM.length === 0, MM.length);

  section('7. a different mobile the same day is texted (the cap is per number)');
  fresh();
  await vpbAddHost(rq(OWNER, { label: 'A', mobile: '0412 555 001', venue_ids: [VD] }), ENVX, J);
  await vpbAddHost(rq(OWNER, { label: 'B', mobile: '0412 555 002', venue_ids: [VD] }), ENVX, J);
  check('two different numbers, two texts', MM.length === 2, MM.length);
  section('8. a person already on the venue, pressed again a week later (no cap row any more): not texted, nothing was added');
  fresh();
  DB.auth.push({ id: U(7), phone: '61412777666' });
  DB.vp_venue_staff.push({ id: 'h1', auth_user_id: U(7), venue_id: VD, role: 'host', display_name: 'Old' });
  var rw = await vpbAddHost(rq(OWNER, { label: 'Old', mobile: '0412 777 666', venue_ids: [VD] }), ENVX, J);
  check('answers ok and writes no second row', rw.status === 200 && tbl('vp_venue_staff').filter(function (x) { return x.role === 'host'; }).length === 1, rw);
  check('no text for someone who was already there', MM.length === 0, MM.length);
  section('9. Add manager for someone who was ALREADY a manager there (cap long gone): no text');
  fresh();
  DB.auth.push({ id: U(8), phone: '61412333444' });
  DB.vp_venue_staff.push({ id: 'm1', auth_user_id: U(8), venue_id: VD, role: 'manager', permissions: { advertising: true, draws_raffles: false, players_optin: false, add_hosts: false }, display_name: 'Old Mgr' });
  var rm = await vpbAddManager(rq(OWNER, { label: 'Old Mgr', mobile: '0412 333 444', venue_ids: [VD], permissions: { advertising: true } }), ENVX, J);
  check('answers ok', rm.status === 200, rm);
  check('no text for a manager who was already there', MM.length === 0, MM.length);

  section('10. a host made a manager IS texted (their role really changed)');
  fresh();
  DB.auth.push({ id: U(9), phone: '61412444555' });
  DB.vp_venue_staff.push({ id: 'h9', auth_user_id: U(9), venue_id: VD, role: 'host', display_name: 'Hst' });
  var rh = await vpbAddManager(rq(OWNER, { label: 'Hst', mobile: '0412 444 555', venue_ids: [VD], permissions: {} }), ENVX, J);
  check('answers ok and the role became manager', rh.status === 200 && tbl('vp_venue_staff').some(function (x) { return x.auth_user_id === U(9) && x.role === 'manager'; }), rh);
  check('one text', MM.length === 1, MM.length);

  section('11. two presses at the same moment for the same number: ONE text');
  fresh(); GATE.on = true; GATE.reads = 0;
  var pair = await Promise.all([vpbAddHost(rq(OWNER, { label: 'Sim', mobile: '0412 600 700', venue_ids: [VD] }), ENVX, J),
                                vpbAddHost(rq(OWNER, { label: 'Sim', mobile: '0412 600 700', venue_ids: [VE] }), ENVX, J)]);
  check('both answer ok and both rows were written', pair[0].status === 200 && pair[1].status === 200 && tbl('vp_venue_staff').filter(function (x) { return x.role === 'host'; }).length === 2, [pair[0].status, pair[1].status]);
  GATE.on = false;
  check('both presses read the cap before either wrote (a real race)', GATE.reads >= 2, GATE.reads);
  check('only one text went (the cap is claimed, then the claim is checked to be the first)', MM.length === 1, MM.length);
  section('12. ids that are uuids (a later claim can have the LOWER id): the OLDEST by time still wins');
  fresh(); GATE.on = true; GATE.ids = true; GATE.reads = 0; GATE.readbacks = 0; GATE.claims = 0;
  var pr2 = await Promise.all([vpbAddHost(rq(OWNER, { label: 'Uu', mobile: '0412 610 710', venue_ids: [VD] }), ENVX, J),
                               vpbAddHost(rq(OWNER, { label: 'Uu', mobile: '0412 610 710', venue_ids: [VE] }), ENVX, J)]);
  GATE.on = false; GATE.ids = false;
  check('both claims were written, the second with the lower id', GATE.claims === 2 && pr2[0].status === 200 && pr2[1].status === 200, GATE.claims);
  check('one text, not two', MM.length === 1, MM.length);
  section('13. the read-back fails (5xx): our own claim is taken away, so the owner pressing again can text');
  fresh(); BREAK_RB = true;
  await vpbAddHost(rq(OWNER, { label: 'Rb', mobile: '0412 620 720', venue_ids: [VD] }), ENVX, J);
  check('no text on a failed read-back', MM.length === 0, MM.length);
  check('the claim row is gone (it would block the next press for 24 hours)', tbl('vp_admin_audit').filter(function (x) { return x.action === 'staff_welcome_sms'; }).length === 0, tbl('vp_admin_audit'));
  BREAK_RB = false;
  await vpbAddHost(rq(OWNER, { label: 'Rb', mobile: '0412 620 720', venue_ids: [VE] }), ENVX, J);
  check('the next press texts', MM.length === 1, MM.length);
  finished = true;
})().catch(function (e) { fails++; print('  FAIL threw: ' + (e && e.stack || e)); });
settle();
if (!finished) { fails++; print('  FAIL the run did not finish'); }
print('');
print(fails ? (fails + ' of ' + ran + ' CHECKS FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error(fails + ' failed');
