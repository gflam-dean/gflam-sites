/* HOST NUDGES AND THE PAYMENT HEADS-UP (PRE-BUILT 18 Dec 2026, Jobs row 861; builds/host-nudges-build-18dec.md; the words are
   builds/host-nudges-words-17dec.md, NOT approved yet), RUN AND NOT WORD-SEARCHED (except where said).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL vphNudgeSweep and vphHeadsUpSweep on a fake clock, against
   the rig's fake database, fake Resend and a fake text sender. Nothing is sent anywhere.

     A. THE SWITCHES: VPH_HOST_NUDGES and VPH_CHARGE_HEADSUP each exactly '1' inside VPH_HOST_PLAN; the heads-up also needs host card
        charging; off = nothing read, nothing sent
     B. NEVER SIGNED IN (an HQ host): day 2 and day 7, email then text, stops when they sign in, the send window and the catch-up
     C. SIGNED UP, NO VENUE: day 2, once; not if a venue was added
     D. NO NIGHT IN 10 DAYS: email only, a demo is not a night, one venue or many
     E. THE HEADS-UP: 3 days before the card charge, once per period, only a charge that will happen, the amount
     F. ONCE EVER AND FAILS CLOSED, OPT-OUTS
     G. THE WORDS

   Run from the repo root:  python3 tools/jsc_sandbox.py venueplay-backend/worker/host-nudges-18dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

load('tools/rig-billing-worker.js');
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var LOG = [], DOWN = {}, FAILPOST = {}, RESEND_DOWN = false, TEXTS = [], BLOCKED = {}, MMFAIL = false, CSENT = [];
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  LOG.push({ url: u, method: method });
  if (u.indexOf('rest.clicksend.com') >= 0) { CSENT.push(JSON.parse(opts.body).messages[0]); return RS(200, { data: { messages: [{ status: 'SUCCESS', message_id: 'cs1' }] } }); }
  if (u.indexOf('api.mobilemessage.com.au') >= 0 && MMFAIL) return RS(503, 'down');
  if (u.indexOf('api.mobilemessage.com.au') >= 0) { var mb = JSON.parse(opts.body).messages[0]; if (BLOCKED[mb.to]) return RS(200, { results: [{ status: 'blocked' }] }); TEXTS.push({ to: mb.to, message: mb.message, sender: mb.sender }); return RS(200, { results: [{ status: 'success', message_id: 'mm' + TEXTS.length }] }); }
  if (u.indexOf('api.resend.com') >= 0 && RESEND_DOWN) return RS(500, { message: 'down' });
  var m = /\/rest\/v1\/([a-z_]+)\??(.*)$/.exec(u), t = m && m[1];
  if (t && DOWN[t]) return RS(503, 'down');
  if (t && FAILPOST[t] && method === 'POST') return RS(503, 'down');
  if (t === 'vp_host_events' && method === 'POST') { var oe = JSON.parse(opts.body); if (!oe.at) oe.at = new Date(Date.now()).toISOString(); opts = Object.assign({}, opts, { body: JSON.stringify(oe) }); }
  return rigFetch(url, opts);
};
function at(ms) { Date.now = function () { return ms; }; }

function U(k) { return '38000000-0000-4000-8000-' + ('000000000000' + k).slice(-12); }
/* hh:mm Brisbane on the Brisbane day d (Queensland is UTC+10 all year). */
function bne(d, hh, mm) { return Date.parse(d + 'T00:00:00Z') - 10 * 36e5 + hh * 36e5 + (mm == null ? 30 : mm) * 6e4; }
function iso(d, hh) { return new Date(bne(d, hh, 0)).toISOString(); }
function host(k, name, contact, email, mobile, status, src, created, authId) {
  return { id: U(k), auth_user_id: authId || U(500 + k), trading_name: name, contact_name: contact, email: email, mobile: mobile, status: status, plan_on: false,
    billing_mode: 'manual', bill_day: null, src: src, created_at: iso(created, 10), updated_at: iso(created, 10), ended_at: status === 'ended' ? iso(created, 11) : null, card_pm_id: null };
}
var Q = { HQ1: 1, HQ2: 2, HQ3: 3, HQ4: 4, HQP: 5, HQX: 6, HQU: 7, HQW: 8, HQN: 9, SS1: 11, SS2: 12, ND1: 21, ND2: 22, ND3: 23, ND4: 24, ND5: 25 };
/* Mon 4 Jan 2027 is day 0 for most. Day 2 is Wed 6 Jan, day 7 is Mon 11 Jan, day 10 is Thu 14 Jan. */
function world() {
  DB = {}; sent.length = 0; LOG = []; DOWN = {}; FAILPOST = {}; RESEND_DOWN = false; TEXTS = []; BLOCKED = {}; MMFAIL = false; CSENT = []; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_HOST_NUDGES = '1'; ENV.VPH_CHARGE_HEADSUP = '1'; delete ENV.VPH_HOST_CARD;
  ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p';
  DB.vp_host_accounts = [
    host(1, 'Quiz Co One', 'Amy Brown', 'amy@quiz.example', '0400 111 222', 'pending', 'hq', '2027-01-04'),    // HQ added, never signed in
    host(2, 'Quiz Co Two', 'Bob', 'bob@quiz.example', '0400 111 333', 'pending', 'hq', '2027-01-04'),         // signed in (the login says so)
    host(3, 'Quiz Co Three', 'Cat', 'cat@quiz.example', '0400 111 444', 'active', 'hq', '2027-01-04'),        // signed in (a Terms record)
    host(4, 'Quiz Co Four', 'Dan', null, '0400 111 555', 'pending', 'hq', '2027-01-07'),                     // no email, made Thu 7 Jan
    host(5, 'Quiz Co Paused', 'Pat', 'pat@quiz.example', '0400 111 666', 'paused', 'hq', '2027-01-04'),
    host(6, 'Quiz Co Ended', 'Xan', 'xan@quiz.example', '0400 111 777', 'ended', 'hq', '2027-01-04'),
    host(7, 'Quiz Co Unsub', 'Una', 'una@quiz.example', '0400 111 888', 'pending', 'hq', '2027-01-04'),       // on the unsubscribe list
    host(8, 'Quiz Co Weird', 'Wes', 'not an email', '0412 345', 'pending', 'hq', '2027-01-04'),              // no way to reach them
    host(9, 'Quiz Co Nine', 'Nat', 'nat@quiz.example', '0400 111 999', 'pending', 'hq', '2027-01-04', U(999)),  // login cannot be read
    host(11, 'Quiz Co Self', 'Sue', 'sue@quiz.example', '0400 222 111', 'pending', 'hosts', '2027-01-04'),    // signed up, no venue
    host(12, 'Quiz Co Self Two', 'Sid', 'sid@quiz.example', '0400 222 222', 'pending', 'hosts', '2027-01-04'),// signed up, added a venue
    host(21, 'Quiz Co Night One', 'Nia', 'nia@quiz.example', '0400 333 111', 'active', 'hosts', '2026-12-20'),// venue, no night
    host(22, 'Quiz Co Night Two', 'Ned', 'ned@quiz.example', '0400 333 222', 'active', 'hosts', '2026-12-20'),// a night ran
    host(23, 'Quiz Co Night Three', 'Ngo', 'ngo@quiz.example', '0400 333 333', 'active', 'hosts', '2026-12-20'),// only a demo ran
    host(24, 'Quiz Co Night Four', 'Nell', 'nell@quiz.example', '0400 333 444', 'active', 'hosts', '2026-12-20'),// two venues
    host(25, 'Quiz Co Night Five', 'Nan', 'nan@quiz.example', '0400 333 555', 'pending', 'hosts', '2026-12-20')];// not Live yet
  DB.auth = [];
  DB.vp_host_accounts.forEach(function (h) { DB.auth.push({ id: h.auth_user_id, phone: '61' + String(h.mobile || '').replace(/\D/g, '').slice(1), last_sign_in_at: null }); });
  DB.auth.filter(function (u) { return u.id === U(502); })[0].last_sign_in_at = iso('2027-01-05', 9);
  DB.auth = DB.auth.filter(function (u) { return u.id !== U(999); });
  DB.vp_venues = [];
  function venue(k, name, state) { DB.vp_venues.push({ id: U(100 + k), name: name, founding_id: null, group_id: null, status: 'active', au_state: state || 'QLD', postcode: '4000', closed_at: null }); return U(100 + k); }
  function link(hk, vid, started, status) { DB.vp_host_venues = (DB.vp_host_venues || []).concat([{ id: newId(), host_id: U(hk), venue_id: vid, games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: status || 'active', started_at: iso(started, 11), ended_at: status === 'ended' ? iso(started, 12) : null }]); }
  DB.vp_host_venues = [];
  link(12, venue(1, 'The Pelican'), '2027-01-05');
  link(21, venue(2, 'The Royal Hotel', 'QLD'), '2027-01-04');
  link(22, venue(3, 'The Grand'), '2027-01-04');
  link(23, venue(4, 'The Crown'), '2027-01-04');
  link(24, venue(5, 'The Bell'), '2027-01-04'); link(24, venue(6, 'The Anchor'), '2027-01-05');
  link(25, venue(7, 'The Wharf'), '2027-01-04');
  link(3, venue(8, 'The Dock'), '2027-01-04');   // an HQ added host, signed in, Live, a venue and no night (review M2)
  DB.vp_sessions = [{ id: newId(), venue_id: U(103), created_at: iso('2027-01-09', 19), is_demo: false },
                    { id: newId(), venue_id: U(104), created_at: iso('2027-01-09', 19), is_demo: true },
                    { id: newId(), venue_id: U(102), created_at: iso('2027-01-02', 19), is_demo: false }];   // before the link: not its night
  DB.vp_host_events = [{ id: newId(), host_id: U(3), action: 'host_terms_accepted', detail: { accepted_at: iso('2027-01-05', 9) }, at: iso('2027-01-05', 9) }];
  DB.vp_unsubscribes = [{ email: 'una@quiz.example' }]; DB.vp_admin_audit = [];
}
async function run(ms) { at(ms); return await vphNudgeSweep(ENV, ms); }
function to(addr) { return sent.filter(function (m) { return m.to && m.to[0] === addr; }); }
function texts(num) { return TEXTS.filter(function (t) { return t.to === num; }); }
function rows(action, host) { return DB.vp_host_events.filter(function (e) { return e.action === action && (!host || e.host_id === host); }); }
function text(m) { return String((m && m.text) || '').replace(/ \(https?:\/\/[^)]*\)/g, ''); }   // the plain text puts each link's address after it
var D2 = bne('2027-01-06', 10), D7 = bne('2027-01-11', 10), D10 = bne('2027-01-14', 10);

(async function () {
  section('A. The switches');
  world(); delete ENV.VPH_HOST_NUDGES;
  var r0 = await run(D2);
  check('HN1 VPH_HOST_NUDGES unset: off, nothing read, nothing sent', r0 && r0.off === true && LOG.length === 0 && sent.length === 0 && TEXTS.length === 0, [r0, LOG.length]);
  world(); ENV.VPH_HOST_NUDGES = 'on';
  var r1 = await run(D2);
  check('HN2 only exactly "1" turns it on ("on" does not)', r1 && r1.off === true && sent.length === 0, r1);
  world(); delete ENV.VPH_HOST_PLAN;
  var r2 = await run(D2);
  check('HN3 with VPH_HOST_PLAN off it is off too', r2 && r2.off === true && LOG.length === 0 && sent.length === 0, r2);
  world(); delete ENV.VPH_CHARGE_HEADSUP; ENV.VPH_HOST_CARD = 'charge';
  at(bne('2027-01-11', 10)); var r3 = await vphHeadsUpSweep(ENV, bne('2027-01-11', 10));
  check('HN4 VPH_CHARGE_HEADSUP unset: the heads-up is off, nothing read', r3 && r3.off === true && LOG.length === 0 && sent.length === 0, [r3, LOG.length]);
  world(); ENV.VPH_CHARGE_HEADSUP = 'yes'; ENV.VPH_HOST_CARD = 'charge';
  var r4 = await vphHeadsUpSweep(ENV, bne('2027-01-11', 10));
  check('HN5 the heads-up switch is exactly "1" too', r4 && r4.off === true && sent.length === 0, r4);
  world(); ENV.VPH_HOST_CARD = 'cards';
  var r5 = await vphHeadsUpSweep(ENV, bne('2027-01-11', 10));
  check('HN6 with host cards saved but never charged ("cards") there is no charge to warn of: off', r5 && r5.off === true && sent.length === 0, r5);
  check('HN7 the hourly run calls both, each in its own try, after the first month note',
    SRC.indexOf("    try { await vphNudgeSweep(env, Date.now()); } catch (e15)") > SRC.indexOf('    try { await vphFreeMonthNoteSweep(env, Date.now()); }') &&
    SRC.indexOf("    try { await vphHeadsUpSweep(env, Date.now()); } catch (e16)") > SRC.indexOf("    try { await vphNudgeSweep(env, Date.now()); } catch (e15)"), 'scheduled()');

  section('B. Never signed in (an HQ host)');
  world();
  await run(bne('2027-01-05', 10));
  check('HN8 Tue 5 Jan (day 1): nothing', sent.length === 0 && TEXTS.length === 0 && rows('host_nudge_signin_d2').length === 0, sent.length);
  await run(bne('2027-01-06', 8)); await run(bne('2027-01-06', 12)); await run(bne('2027-01-06', 18));
  check('HN9 Wed 6 Jan at 8:30am, 12:30pm and 6:30pm (outside Monday to Friday 9 to 12 and 2 to 5): nothing yet', sent.length === 0 && TEXTS.length === 0, [sent.length, TEXTS.length]);
  var s2 = await run(D2);
  check('HN10 Wed 6 Jan 10:30am (day 2): ONE email and ONE text to Amy, who never signed in', to('amy@quiz.example').length === 1 && texts('+61400111222').length === 1, [to('amy@quiz.example').length, TEXTS.length]);
  check('HN11 ...a claim row on her trail BEFORE the sent row', rows('host_nudge_signin_d2', U(1)).length === 1 && rows('host_nudge_signin_d2_sent', U(1)).length === 1 &&
    DB.vp_host_events.indexOf(rows('host_nudge_signin_d2', U(1))[0]) < DB.vp_host_events.indexOf(rows('host_nudge_signin_d2_sent', U(1))[0]), DB.vp_host_events.map(function (e) { return e.action; }));
  check('HN12 never to a host who signed in (the login says so, or a Terms record), a paused or ended host, or one whose login cannot be read', to('bob@quiz.example').length === 0 && to('cat@quiz.example').length === 0 && to('pat@quiz.example').length === 0 &&
    to('xan@quiz.example').length === 0 && to('nat@quiz.example').length === 0 && rows('host_nudge_signin_d2', U(2)).length === 0 && rows('host_nudge_signin_d2', U(9)).length === 0, sent.map(function (m) { return m.to; }));
  check('HN13 never to an address on the unsubscribe list by email, but the text still goes', to('una@quiz.example').length === 0 && texts('+61400111888').length === 1, [to('una@quiz.example').length, texts('+61400111888').length]);
  check('HN14 a host with no way to reach them (not an email, not a mobile): nothing claimed', rows('host_nudge_signin_d2', U(8)).length === 0, rows('host_nudge_signin_d2', U(8)));
  await run(bne('2027-01-06', 11)); await run(bne('2027-01-07', 10)); await run(bne('2027-01-08', 15));
  check('HN15 every later hour and day: never a second day 2', to('amy@quiz.example').length === 1 && texts('+61400111222').length === 1, [to('amy@quiz.example').length, texts('+61400111222').length]);
  await run(D7);
  check('HN16 Mon 11 Jan (day 7): the day 7 email and text, and only then', to('amy@quiz.example').length === 2 && texts('+61400111222').length === 2 && rows('host_nudge_signin_d7', U(1)).length === 1, [to('amy@quiz.example').length, texts('+61400111222').length]);
  await run(bne('2027-01-11', 14)); await run(bne('2027-01-12', 10)); await run(bne('2027-01-20', 10));
  check('HN17 after day 7: nothing more, ever (a day 30 and day 60 is not built: Dean\'s call)', to('amy@quiz.example').length === 2 && texts('+61400111222').length === 2, [to('amy@quiz.example').length]);
  world(); DB.auth.filter(function (u) { return u.id === U(501); })[0].last_sign_in_at = iso('2027-01-05', 20);
  await run(D2);
  check('HN18 she signed in on Tue night: nothing on day 2 (stops the moment they sign in)', to('amy@quiz.example').length === 0 && texts('+61400111222').length === 0 && rows('host_nudge_signin_d2', U(1)).length === 0, to('amy@quiz.example').length);
  world();
  await run(bne('2027-01-09', 10)); await run(bne('2027-01-10', 10));
  check('HN19 Dan, made Thu 7 Jan, has day 2 on Sat 9 Jan: a weekend sends nothing', texts('+61400111555').length === 0, TEXTS.length);
  await run(bne('2027-01-11', 9));
  check('HN20 ...and Mon 11 Jan 9:30am (day 4) catches it up: one text, no email (he has no address)', texts('+61400111555').length === 1 && rows('host_nudge_signin_d2', U(4)).length === 1 && to('dan@quiz.example').length === 0, [TEXTS.length]);
  world();
  await run(bne('2027-01-08', 10));
  check('HN21 THE CATCH-UP ENDS: Fri 8 Jan is day 4 and still inside it, but by Mon 11 Jan (day 7) day 2 is never sent late: only the day 7 email goes', rows('host_nudge_signin_d2', U(1)).length === 1, rows('host_nudge_signin_d2', U(1)).length);
  world(); await run(D7);
  check('HN21b a host nobody ran the sweep for until Mon 11 Jan gets the day 7 words and no day 2', rows('host_nudge_signin_d2', U(1)).length === 0 && rows('host_nudge_signin_d7', U(1)).length === 1 && to('amy@quiz.example').length === 1, [rows('host_nudge_signin_d2', U(1)).length, to('amy@quiz.example').length]);
  world(); vpaClosedInstall({ VPA_CLOSED_DATES: '2027-01-06' });
  await run(D2); var closedNone = sent.length === 0 && TEXTS.length === 0;
  await run(bne('2027-01-07', 10));
  vpaClosedInstall({});
  check('HN22 a closed date (VPA_CLOSED_DATES) holds it to the next open day', closedNone && to('amy@quiz.example').length === 1, sent.length);
  world(); DB.auth.filter(function (u) { return u.id === U(501); })[0].id = U(777);
  await run(D2);
  check('HN23 THE LOGIN CANNOT BE READ (not the host\'s own login): "cannot tell" is never "never signed in": nothing', to('amy@quiz.example').length === 0 && texts('+61400111222').length === 0 && rows('host_nudge_signin_d2', U(1)).length === 0, TEXTS.length);

  section('C. Signed up, no venue');
  world();
  await run(D2);
  check('HN24 Wed 6 Jan (day 2): Sue, who added no venue, gets ONE email and ONE text', to('sue@quiz.example').length === 1 && texts('+61400222111').length === 1 && rows('host_nudge_novenue_d2', U(11)).length === 1, [to('sue@quiz.example').length, TEXTS.length]);
  check('HN25 Sid, who added a venue, gets nothing', to('sid@quiz.example').length === 0 && texts('+61400222222').length === 0 && rows('host_nudge_novenue_d2', U(12)).length === 0, to('sid@quiz.example').length);
  await run(bne('2027-01-06', 11)); await run(bne('2027-01-08', 10));
  check('HN26 once only', to('sue@quiz.example').length === 1 && texts('+61400222111').length === 1, to('sue@quiz.example').length);
  check('HN27 an HQ added host is never sent the no venue nudge (it is the never signed in one)', to('amy@quiz.example').every(function (m) { return m.subject === 'Your venueplay host login'; }), to('amy@quiz.example').map(function (m) { return m.subject; }));

  section('D. No night in 10 days');
  world();
  await run(bne('2027-01-13', 10));
  check('HN28 Wed 13 Jan (day 9 of the link): nothing', rows('host_nudge_nonight_d10').length === 0, rows('host_nudge_nonight_d10').length);
  await run(D10);
  check('HN29 Thu 14 Jan (day 10): Nia, whose venue has had no night, gets ONE email and NO text', to('nia@quiz.example').length === 1 && texts('+61400333111').length === 0 && rows('host_nudge_nonight_d10', U(21)).length === 1, [to('nia@quiz.example').length, TEXTS.length]);
  check('HN30 Ned (a night ran), Ngo\'s...: a night ran = nothing; a try-it demo is NOT a night = still told; a night before the link does not count', to('ned@quiz.example').length === 0 && to('ngo@quiz.example').length === 1, [to('ned@quiz.example').length, to('ngo@quiz.example').length]);
  check('HN31 Nan, not Live yet (pending): nothing', to('nan@quiz.example').length === 0 && rows('host_nudge_nonight_d10', U(25)).length === 0, to('nan@quiz.example').length);
  var nell = to('nell@quiz.example')[0] || {};
  check('HN32 Nell has two venues: the many venues words, no venue named', /your venues are on your host page, but no night has run on venueplay yet/.test(text(nell)) && /pick a venue/.test(text(nell)) && nell.subject === 'How is venueplay going?', text(nell));
  check('HN28b DEAN\'S CALL 5: no night in 10 days is email only: no text sent to anyone for it, and its claim says no text', TEXTS.every(function (t) { return !/no night|How is venueplay going/.test(t.message); }) && rows('host_nudge_nonight_d10').length === 4 && rows('host_nudge_nonight_d10').every(function (e) { return e.detail.text === false; }), TEXTS.map(function (t) { return t.message.slice(0, 30); }));
  await run(bne('2027-01-14', 11)); await run(bne('2027-01-15', 10));
  check('HN33 once only', to('nia@quiz.example').length === 1 && rows('host_nudge_nonight_d10', U(21)).length === 1, to('nia@quiz.example').length);
  await run(bne('2027-01-20', 10));
  check('HN34 the catch-up ends 2 days after day 10: Wed 20 Jan sends nothing new', to('nia@quiz.example').length === 1 && rows('host_nudge_nonight_d10').length === 4, rows('host_nudge_nonight_d10').length);
  world(); DB.vp_sessions.push({ id: newId(), venue_id: U(102), created_at: iso('2027-01-13', 19), is_demo: false });
  await run(D10);
  check('HN35 a night that ran the day before day 10 at Nia\'s venue: nothing for Nia', to('nia@quiz.example').length === 0, to('nia@quiz.example').length);
  world(); DOWN.vp_sessions = true;
  await run(D10);
  check('HN36 the nights cannot be read: nothing sent, nothing claimed (never "no night" on a guess)', to('nia@quiz.example').length === 0 && rows('host_nudge_nonight_d10').length === 0, rows('host_nudge_nonight_d10').length);

  section('E. The heads-up 3 days before a card charge');
  function cardWorld() {
    world(); ENV.VPH_HOST_CARD = 'charge';
    var h = U(31);
    DB.vp_host_accounts.push({ id: h, auth_user_id: U(531), trading_name: 'Quiz Co Card', contact_name: 'Cal Smith', email: 'cal@quiz.example', mobile: '0400 444 111', status: 'active', plan_on: true, billing_mode: 'manual', bill_day: null,
      src: 'hosts', created_at: iso('2026-12-01', 10), updated_at: iso('2026-12-01', 10), ended_at: null, card_pm_id: 'pm_1', card_added_by: U(531), stripe_customer_id: 'cus_1', card_added_at: iso('2026-12-20', 10) });
    DB.vp_venues.push({ id: U(131), name: 'The Mill', founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000', closed_at: null });
    DB.vp_venues.push({ id: U(132), name: 'The Quay', founding_id: null, group_id: null, status: 'active', au_state: 'QLD', postcode: '4000', closed_at: null });
    DB.vp_host_venues.push({ id: newId(), host_id: h, venue_id: U(131), games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: 'active', started_at: iso('2026-12-14', 11), ended_at: null, ended_reason: null });
    DB.vp_host_venues.push({ id: newId(), host_id: h, venue_id: U(132), games: ['trivia'], nights: [], team_count: 4, pending_team_count: null, status: 'active', started_at: iso('2026-12-14', 11), ended_at: null, ended_reason: null });
    DB.vp_host_events.push({ id: newId(), host_id: h, action: 'host_manual_billing', detail: { from: false, to: true, status: 'active' }, at: iso('2026-12-14', 10) });
    DB.vp_host_events.push({ id: newId(), host_id: h, action: 'host_card_start', detail: { period_start: '2027-01-14' }, at: iso('2026-12-21', 10) });
    return h;
  }
  async function hrun(ms) { at(ms); return await vphHeadsUpSweep(ENV, ms); }
  var H = cardWorld();
  var b1 = vphNextBill('2026-12-14', null, '2027-01-11');
  check('HN37 the setup: plan from Mon 14 Dec, first billed day Thu 14 Jan, bill day the 14th', b1.ps === '2027-01-14' && b1.bill_day === 14 && b1.due === false, b1);
  await hrun(bne('2027-01-08', 10));
  check('HN38 Fri 8 Jan (6 days before): nothing', sent.length === 0, sent.length);
  await hrun(bne('2027-01-11', 8)); await hrun(bne('2027-01-11', 12));
  check('HN39 Mon 11 Jan (3 days before) outside the send window: nothing yet', sent.length === 0, sent.length);
  var h1 = await hrun(bne('2027-01-11', 10));
  var mH = to('cal@quiz.example')[0] || {}, tH = text(mH);
  check('HN40 Mon 11 Jan 10:30am: ONE email to Cal and no text', to('cal@quiz.example').length === 1 && TEXTS.length === 0 && h1.sent.length === 1 && h1.sent[0].host === H, [sent.map(function (m) { return m.to; }), h1]);
  check('HN41 the subject names the day and the amount: 14 teams at $2.50 is $35.00', mH.subject === 'Your venueplay payment is coming up: 14 January 2027 (about $35.00)', mH.subject);
  check('HN42 the body: charge on that day to the card on file, billed a month ahead, the period, a line per venue, the total', tH.indexOf('on 14 January 2027 we\'ll charge about $35.00 to the card on file for your venueplay host plan. It\'s billed a month ahead, so this covers 14 January to 13 February 2027.') >= 0 &&
    tH.indexOf('The Mill: 10 teams at $2.50 each') >= 0 && tH.indexOf('$25.00') >= 0 && tH.indexOf('The Quay: 4 teams at $2.50 each') >= 0 && tH.indexOf('$10.00') >= 0 && /Total[\s\S]*\$35\.00/.test(tH), tH);
  check('HN43 the change line, the questions line with accounts@, the host page linked', tH.indexOf('If a team count is wrong, or you\'ve stopped hosting at a venue, change it on your host page at venueplay.com.au/app before 14 January 2027.') >= 0 &&
    tH.indexOf('Questions? Just reply here, or email accounts@venueplay.com.au.') >= 0 && mH.html.indexOf('https://www.venueplay.com.au/app/host-plan.html') >= 0, tH);
  check('HN44 the claim is on the trail before the sent row, for that period', rows('host_charge_headsup', H).length === 1 && rows('host_charge_headsup', H)[0].detail.period_start === '2027-01-14' && rows('host_charge_headsup_sent', H).length === 1, DB.vp_host_events.map(function (e) { return e.action; }));
  await hrun(bne('2027-01-11', 11)); await hrun(bne('2027-01-12', 10)); await hrun(bne('2027-01-13', 15));
  check('HN45 every later hour and day before the charge: never a second one', to('cal@quiz.example').length === 1, to('cal@quiz.example').length);
  await hrun(bne('2027-01-14', 10));
  check('HN46 on the charge day itself (the bill day has come, the charge sweep\'s): nothing from this', to('cal@quiz.example').length === 1, to('cal@quiz.example').length);
  H = cardWorld(); await hrun(bne('2027-01-13', 10));
  check('HN47 a host who missed the Mon to Wed days is still told on Wed 13 Jan (the last day before): one email', to('cal@quiz.example').length === 1, to('cal@quiz.example').length);
  H = cardWorld(); DB.vp_host_events = DB.vp_host_events.filter(function (e) { return e.action !== 'host_card_start'; });
  await hrun(bne('2027-01-11', 10));
  check('HN48 HQ has not said Start card billing: nothing will be charged, so nothing is promised', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_host_accounts.filter(function (x) { return x.id === H; })[0].card_added_by = U(999);
  await hrun(bne('2027-01-11', 10));
  check('HN49 a card the host did not add (the charge holds it): nothing', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_host_accounts.filter(function (x) { return x.id === H; })[0].card_pm_id = null;
  await hrun(bne('2027-01-11', 10));
  check('HN50 no card saved: nothing (a hand billed host has a bill, not a charge)', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_host_venues.forEach(function (l) { if (l.host_id === H) { l.status = 'ended'; l.ended_at = iso('2027-01-02', 10); } });
  await hrun(bne('2027-01-11', 10));
  check('HN51 nothing to charge ($0): nothing', sent.length === 0 && rows('host_charge_headsup').length === 0, sent.length);
  H = cardWorld(); DB.vp_host_accounts.filter(function (x) { return x.id === H; })[0].status = 'paused';
  await hrun(bne('2027-01-11', 10));
  check('HN52 a paused host: nothing', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_unsubscribes.push({ email: 'cal@quiz.example' });
  await hrun(bne('2027-01-11', 10));
  var m53 = to('cal@quiz.example')[0] || {};
  check('HN53 DEAN\'S CALL 6: the payment heads-up is a billing notice: a host on the marketing unsubscribe list still gets it', to('cal@quiz.example').length === 1 && rows('host_charge_headsup', H).length === 1, sent.length);
  check('HN53b ...with NO marketing Unsubscribe link or List-Unsubscribe header, and a billing notice line instead', !/unsubscribe/i.test(text(m53) + m53.html) && !(m53.headers && (m53.headers['List-Unsubscribe'] || m53.headers['List-Unsubscribe-Post'])) &&
    text(m53).indexOf('You are getting this billing notice because you have a venueplay host plan for Quiz Co Card.') >= 0, [m53.headers, text(m53).slice(-300)]);
  H = cardWorld(); DOWN.vp_unsubscribes = true; await hrun(bne('2027-01-11', 10));
  check('HN53c ...and the marketing list being unreadable does not hold it either', to('cal@quiz.example').length === 1, sent.length);
  H = cardWorld(); DOWN.vp_host_bills = true;
  await hrun(bne('2027-01-11', 10));
  check('HN54 the bills cannot be read: nothing sent', sent.length === 0, sent.length);
  H = cardWorld(); FAILPOST.vp_host_events = true;
  await hrun(bne('2027-01-11', 10));
  check('HN55 the claim cannot be written: nothing sent', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_host_events.push({ id: newId(), host_id: H, action: 'host_charge_headsup', detail: { period_start: '2027-01-14' }, at: iso('2027-01-11', 9) });
  await hrun(bne('2027-01-11', 10));
  check('HN56 a claim already on the trail for this period (sent, or tried): nothing', sent.length === 0, sent.length);
  H = cardWorld(); DB.vp_host_events.push({ id: newId(), host_id: H, action: 'host_charge_headsup', detail: { period_start: '2026-12-14' }, at: iso('2026-12-11', 9) });
  await hrun(bne('2027-01-11', 10));
  check('HN57 a heads-up for an EARLIER period does not stop this month\'s (once per bill period)', to('cal@quiz.example').length === 1, to('cal@quiz.example').length);
  H = cardWorld(); await hrun(bne('2027-01-11', 10)); sent.length = 0;
  DB.vp_host_bills.push({ id: newId(), host_id: H, period_start: '2027-01-14', period_end: '2027-02-14', teams: 14, rate_cents: 250, amount_cents: 3500, method: 'card', status: 'paid', reference: null,
    venues: [{ kind: 'month', venue_id: U(131), name: 'The Mill', team_count: 10, amount_cents: 2500 }, { kind: 'month', venue_id: U(132), name: 'The Quay', team_count: 4, amount_cents: 1000 }], card_attempts: 0, stripe_invoice_id: null });
  await hrun(bne('2027-02-11', 10));
  check('HN58 THE NEXT MONTH: with January\'s bill paid, the heads-up on Thu 11 Feb is for 14 February, its own claim, not blocked by January\'s', to('cal@quiz.example').length === 1 && to('cal@quiz.example')[0].subject === 'Your venueplay payment is coming up: 14 February 2027 (about $35.00)' && rows('host_charge_headsup', H).length === 2, [to('cal@quiz.example').map(function (m) { return m.subject; }), rows('host_charge_headsup', H).length]);
  H = cardWorld(); RESEND_DOWN = true; await hrun(bne('2027-01-11', 10)); RESEND_DOWN = false; await hrun(bne('2027-01-11', 11));
  check('HN59 an email that fails is written as failed and never tried again (claimed first: never two)', rows('host_charge_headsup_failed', H).length === 1 && rows('host_charge_headsup', H).length === 1 && sent.length === 0, [rows('host_charge_headsup_failed', H).length, sent.length]);

  /* review M2: an HQ added host who signed in, is Live, has a venue and ran no night */
  world(); await run(D10);
  check('HN89 M2: Cat (added by HQ, signed in, Live, a venue, no night) gets the no night email on day 10, no text', to('cat@quiz.example').length === 1 && texts('+61400111444').length === 0 && rows('host_nudge_nonight_d10', U(3)).length === 1 && /The Dock/.test(text(to('cat@quiz.example')[0])), [to('cat@quiz.example').length, TEXTS.length]);
  world(); DB.vp_sessions.push({ id: newId(), venue_id: U(108), created_at: iso('2027-01-09', 19), is_demo: false }); await run(D10);
  check('HN90 M2: ...and not when a night ran at her venue', to('cat@quiz.example').length === 0, to('cat@quiz.example').length);

  /* review M1: the amount is worded as "about" and busy nights are not in it */
  H = cardWorld();
  var realBI = vphBillInputs;
  vphBillInputs = async function (env, b) { var x = await realBI(env, b); x.bill.busy_cents = 500; x.bill.total_cents += 500; x.bill.busy_nights = [{ players_over: 2, amount_cents: 500 }]; return x; };
  await hrun(bne('2027-01-11', 10));
  vphBillInputs = realBI;
  var mB = to('cal@quiz.example')[0] || {};
  check('HN91 M1/R2-S1: with $5.00 of busy nights already on the bill the email says about $40.00 with the $5.00 as its own line, and that any more are added', /about \$40\.00/.test(mB.subject) && text(mB).indexOf('Extra players on busy nights: 2') >= 0 && /Total so far[\s\S]*\$40\.00/.test(text(mB)) &&
    text(mB).indexOf('The total so far includes 2 extra players from busy nights so far: $5.00. Any more busy nights before the charge are added.') >= 0 && !/last month|since your last bill/.test(text(mB)), text(mB));
  check('HN92 M1: the claim records the amount said', rows('host_charge_headsup', H)[0] && rows('host_charge_headsup', H)[0].detail.amount_cents === 4000, rows('host_charge_headsup', H));
  H = cardWorld(); await hrun(bne('2027-01-11', 10));
  check('HN92b R2-N1: a host with no busy nights gets no busy night line at all (and no "since your last bill")', !/busy|since your last bill/i.test(text(to('cal@quiz.example')[0])), text(to('cal@quiz.example')[0]));
  H = cardWorld(); await hrun(bne('2027-01-11', 10)); sent.length = 0;
  tbl('vp_host_bills').push({ id: newId(), host_id: H, period_start: '2027-01-14', period_end: '2027-02-14', teams: 14, rate_cents: 250, amount_cents: 3500, method: 'card', status: 'paid', reference: null,
    venues: [{ kind: 'month', venue_id: U(131), name: 'The Mill', team_count: 10, amount_cents: 2500 }, { kind: 'month', venue_id: U(132), name: 'The Quay', team_count: 4, amount_cents: 1000 }], card_attempts: 0, stripe_invoice_id: null });
  var realBI3 = vphBillInputs;
  vphBillInputs = async function (env, b) { var x = await realBI3(env, b); x.bill.busy_cents = 500; x.bill.total_cents += 500; x.bill.busy_nights = [{ players_over: 1, amount_cents: 500 }]; return x; };
  await hrun(bne('2027-02-11', 10)); vphBillInputs = realBI3;
  check('HN92c R2-N1: a later bill with a busy night says "since your last bill" (1 player, singular)', text(to('cal@quiz.example')[0]).indexOf('The total so far includes 1 extra player from busy nights since your last bill: $5.00.') >= 0, text(to('cal@quiz.example')[0]));
  /* review S3: no open day in its 3 days: the last open day before them */
  H = cardWorld(); vpaClosedInstall({ VPA_CLOSED_DATES: '2027-01-11,2027-01-12,2027-01-13' });
  await hrun(bne('2027-01-07', 10)); var s3a = sent.length;
  await hrun(bne('2027-01-08', 10));
  var s3b = to('cal@quiz.example').length;
  await hrun(bne('2027-01-08', 11)); await hrun(bne('2027-01-11', 10));
  vpaClosedInstall({});
  check('HN92d S3: 11 to 13 Jan are closed dates, so it goes on the last open day before: Fri 8 Jan (not Thu 7), once, nothing on the closed days', s3a === 0 && s3b === 1 && to('cal@quiz.example').length === 1, [s3a, s3b, to('cal@quiz.example').length]);
  H = cardWorld(); vpaClosedInstall({ VPA_CLOSED_DATES: '2027-01-12' });
  await hrun(bne('2027-01-08', 10)); var s3c = sent.length;
  await hrun(bne('2027-01-11', 10)); vpaClosedInstall({});
  check('HN92e S3: only one of the 3 days closed: the usual days (Mon 11 Jan), not the day before them', s3c === 0 && to('cal@quiz.example').length === 1, [s3c, to('cal@quiz.example').length]);

  /* round 3 R3-S1: a long closure (28 Dec to 13 Jan) must not swallow the heads-up: it goes on Fri 25 Dec, the last open day */
  H = cardWorld(); var LONG = []; for (var ld = Date.UTC(2026, 11, 28); ld <= Date.UTC(2027, 0, 13); ld += 86400000) LONG.push(new Date(ld).toISOString().slice(0, 10));
  vpaClosedInstall({ VPA_CLOSED_DATES: LONG.join(',') });
  await hrun(bne('2026-12-24', 10)); var s3f = sent.length;
  await hrun(bne('2026-12-25', 10)); await hrun(bne('2027-01-04', 10)); vpaClosedInstall({});
  check('HN92f R3-S1: a long closure (28 Dec to 13 Jan) still gets its heads-up, on Fri 25 Dec, once', s3f === 0 && to('cal@quiz.example').length === 1, [s3f, to('cal@quiz.example').length]);

  /* review S2: the heads-up never promises a charge that will be held */
  H = cardWorld(); DB.vp_host_accounts.filter(function (x) { return x.id === H; })[0].stripe_customer_id = null; await hrun(bne('2027-01-11', 10));
  check('HN93 S2: no Stripe customer (the charge holds it): no heads-up', sent.length === 0, sent.length);
  H = cardWorld(); tbl('vp_host_bills').push({ id: newId(), host_id: H, period_start: '2027-01-14', period_end: '2027-02-14', teams: 14, rate_cents: 250, amount_cents: 3500, method: 'card', status: 'void', voided_at: iso('2027-01-05', 10), venues: [], card_attempts: 0, stripe_invoice_id: null });
  await hrun(bne('2027-01-11', 10));
  check('HN94 S2: a voided bill for the month holds the charge until HQ says so: no heads-up', sent.length === 0, sent.length);
  var vid = DB.vp_host_bills.filter(function (b) { return b.status === 'void'; })[0].id;
  DB.vp_host_events.push({ id: newId(), host_id: H, action: 'host_card_reopen', detail: { period_start: '2027-01-14', after_bill: vid }, at: iso('2027-01-06', 10) });
  await hrun(bne('2027-01-11', 11));
  check('HN95 S2: ...and once HQ has said charge it again, the heads-up goes', to('cal@quiz.example').length === 1, sent.length);
  H = cardWorld(); var realBI2 = vphBillInputs;
  vphBillInputs = async function (env, b) { var x = await realBI2(env, b); x.bill.count_warnings = [{ venue_id: U(131), name: 'The Mill', words: 'count at link not found' }]; return x; };
  await hrun(bne('2027-01-11', 10)); vphBillInputs = realBI2;
  check('HN96 S2: a bill with a count warning (the charge holds it for HQ): no heads-up, nothing claimed', sent.length === 0 && rows('host_charge_headsup').length === 0, sent.length);

  /* review S1 and S5: text opt-outs */
  world(); DOWN.vp_admin_audit = true; await run(D2);
  check('HN97 S1: the text opt-out list cannot be read: no text is sent (fails closed), nothing claimed', TEXTS.length === 0 && rows('host_nudge_signin_d2', U(1)).length === 0, TEXTS.length);
  DOWN = {}; await run(bne('2027-01-06', 11));
  check('HN98 S1: ...the next hour it can: one text', texts('+61400111222').length === 1, TEXTS.length);
  world(); BLOCKED['+61400111222'] = true; await run(D2);
  var oo = DB.vp_admin_audit.filter(function (a) { return a.action === 'sms_opted_out' && a.target === 'sms:+61400111222'; });
  check('HN99 S5: a text the provider answers "blocked" (they opted out with it) is recorded as an opt-out, and the email still went', oo.length === 1 && to('amy@quiz.example').length === 1 && texts('+61400111222').length === 0, [oo.length, to('amy@quiz.example').length]);
  world(); DB.vp_host_accounts[0].contact_name = 'Bartholomew Brown'; await run(D2);
  check('HN100 N4: a first name over 10 letters is left out of the text ("Hi there,"), so it stays short', /^venueplay: Hi there, /.test((texts('+61400111222')[0] || {}).message || '') && (texts('+61400111222')[0] || { message: 'x'.repeat(200) }).message.length <= 280, texts('+61400111222'));

  section('F. Once, ever, fails closed, opt-outs');
  world(); DOWN.vp_host_events = true;
  await run(D2);
  check('HN60 the trail cannot be read: nothing sent', sent.length === 0 && TEXTS.length === 0, [sent.length, TEXTS.length]);
  DOWN = {};
  await run(bne('2027-01-06', 11));
  check('HN61 ...the next hour it can: sent once', to('amy@quiz.example').length === 1, to('amy@quiz.example').length);
  world(); FAILPOST.vp_host_events = true;
  await run(D2);
  check('HN62 the claim cannot be written: nothing sent, no text', sent.length === 0 && TEXTS.length === 0, [sent.length, TEXTS.length]);
  world(); DOWN.vp_unsubscribes = true;
  var r62 = await run(D2);
  check('HN63 the unsubscribe list cannot be read: held, nothing sent', sent.length === 0 && TEXTS.length === 0 && r62.held >= 1, [sent.length, r62]);
  world(); DOWN.vp_host_accounts = true;
  var r63 = await run(D2);
  check('HN64 the hosts cannot be read: nothing sent, said', sent.length === 0 && !!r63.why, r63);
  world(); RESEND_DOWN = true;
  await run(D2); RESEND_DOWN = false;
  check('HN65 an email that fails: the text still goes, the claim says so, and nothing is tried again', texts('+61400111222').length === 1 && rows('host_nudge_signin_d2', U(1)).length === 1, [TEXTS.length]);
  await run(bne('2027-01-06', 11));
  check('HN66 ...next hour: still one text, no email', texts('+61400111222').length === 1 && to('amy@quiz.example').length === 0, [TEXTS.length, sent.length]);
  world(); DB.vp_admin_audit.push({ id: newId(), action: 'sms_opted_out', target: 'sms:+61400111222', detail: {} });
  await run(D2);
  check('HN67 a mobile that opted out of texts: the email goes, no text', to('amy@quiz.example').length === 1 && texts('+61400111222').length === 0, [sent.length, TEXTS.length]);
  world(); DB.vp_admin_audit.push({ id: newId(), action: 'sms_opted_out', target: 'sms:+61400111888', detail: {} });
  await run(D2);
  check('HN68 on the unsubscribe list AND opted out of texts: nothing sent, nothing claimed', rows('host_nudge_signin_d2', U(7)).length === 0, rows('host_nudge_signin_d2', U(7)).length);
  world(); delete ENV.RESEND_API_KEY; delete ENV.MOBILEMESSAGE_USERNAME;
  var r68 = await run(D2); ENV.RESEND_API_KEY = 'k';
  check('HN69 no email key and no text provider: nothing claimed, nothing sent', sent.length === 0 && TEXTS.length === 0 && rows('host_nudge_signin_d2').length === 0, r68);
  world(); DB.vp_host_events.push({ id: newId(), host_id: U(1), action: 'host_nudge_signin_d2', detail: {}, at: iso('2027-01-06', 9) });
  await run(D2);
  check('HN70 a claim already on the trail (sent, or tried): nothing', to('amy@quiz.example').length === 0 && texts('+61400111222').length === 0, to('amy@quiz.example').length);
  world(); var wa = vpaBneDay(bne('2027-01-06', 9));
  await run(bne('2027-01-06', 9));
  check('HN71 THE BRISBANE DAY: Wed 6 Jan 9:30am Brisbane (still Tue 5 Jan in UTC) is day 2: sent', to('amy@quiz.example').length === 1 && wa === '2027-01-06', [wa, sent.length]);
  world(); DB.vp_venues.filter(function (v) { return v.id === U(101); })[0].au_state = 'WA'; DB.vp_host_venues.push({ id: newId(), host_id: U(1), venue_id: U(101), games: ['trivia'], nights: [], team_count: 5, pending_team_count: null, status: 'active', started_at: iso('2027-01-04', 12), ended_at: null });
  await run(D2);
  check('HN72 the host\'s first venue is in WA: 10:30am Brisbane is 8:30am in Perth, held (the host\'s own state clock)', to('amy@quiz.example').length === 0, to('amy@quiz.example').length);
  await run(bne('2027-01-06', 11));
  check('HN73 ...and 11:30am Brisbane (9:30am Perth) sends', to('amy@quiz.example').length === 1, to('amy@quiz.example').length);

  world(); delete ENV.MOBILEMESSAGE_USERNAME; delete ENV.MOBILEMESSAGE_PASSWORD; ENV.CLICKSEND_USERNAME = 'c'; ENV.CLICKSEND_API_KEY = 'k';
  await run(D2); delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
  check('HN101 DEAN\'S CALL 3: with only the backup provider (ClickSend, which cannot carry the opt-out link) no text is sent, the email still goes', TEXTS.length === 0 && to('amy@quiz.example').length === 1 && !LOG.some(function (l) { return /clicksend/.test(l.url); }), [TEXTS.length, to('amy@quiz.example').length]);
  world(); DOWN = {}; DB.vp_unsubscribes.push({ email: 'amy@quiz.example' }); await run(D2);
  check('HN102 DEAN\'S CALL 6: the three nudges keep honouring the marketing unsubscribe list (no email to Amy), a text opt-out still blocks texts', to('amy@quiz.example').length === 0 && texts('+61400111222').length === 1, [to('amy@quiz.example').length, TEXTS.length]);

  world(); ENV.CLICKSEND_USERNAME = 'c'; ENV.CLICKSEND_API_KEY = 'k'; MMFAIL = true;
  await run(D2); await run(bne('2027-01-06', 11));
  check('HN103 REVIEW S1: Mobile Message fails and ClickSend is set: NO host text goes by ClickSend (it cannot carry the opt-out link)', CSENT.length === 0 && TEXTS.length === 0, [CSENT.length, TEXTS.length]);
  check('HN104 ...handled as a failed text: claimed once, the email still went, nothing retried the next hour', rows('host_nudge_signin_d2', U(1)).length === 1 && to('amy@quiz.example').length === 1 && rows('host_nudge_signin_d2_sent', U(1)).length === 1 && rows('host_nudge_signin_d2_sent', U(1))[0].detail.text === false, [to('amy@quiz.example').length, rows('host_nudge_signin_d2_sent', U(1))]);
  world(); ENV.CLICKSEND_USERNAME = 'c'; ENV.CLICKSEND_API_KEY = 'k'; MMFAIL = true;
  /* Release 12 assembly (19 Dec 2026): an account text with no opt-out line. Since the full audit's B14 (r12/streak-and-texts-18dec)
     ClickSend never carries "Reply STOP" or {optout} (sms-closed-and-backup-18dec.test.js holds that); the fallback itself is unchanged. */
  var venueSms = await vpaSendSms(ENV, '+61400999111', 'Hi, test.', 'venue-x');
  check('HN105 a venue\'s account text (vpaSendSms with no option, no opt-out line) still falls back to ClickSend when Mobile Message fails', venueSms && venueSms.ok === true && venueSms.provider === 'clicksend' && CSENT.length === 1 && CSENT[0].body === 'Hi, test.', [venueSms, CSENT.length]);
  world(); DB.vp_host_accounts[0].trading_name = 'Quiz Co.'; delete ENV.VPH_HOST_NUDGES; ENV.VPH_HOST_NUDGES = '1';
  H = cardWorld(); DB.vp_host_accounts.filter(function (x) { return x.id === H; })[0].trading_name = 'Cal Quiz Co.';
  await hrun(bne('2027-01-11', 10));
  check('HN106 REVIEW NIT: a trading name ending in a full stop does not print two in the billing notice line', text(to('cal@quiz.example')[0]).indexOf('host plan for Cal Quiz Co.') >= 0 && text(to('cal@quiz.example')[0]).indexOf('Co..') < 0, text(to('cal@quiz.example')[0]).slice(-200));

  section('G. The words');
  world();
  await run(D2); await run(D7); await run(D10);
  var mA = to('amy@quiz.example'), a2 = mA[0] || {}, a7 = mA[1] || {}, tA2 = text(a2), tA7 = text(a7), tx = texts('+61400111222');
  check('HN74 day 2 email: the subject, who it is for, the mobile, the way in, no password', a2.subject === 'Your venueplay host login' && tA2.indexOf('Hi Amy,') >= 0 && tA2.indexOf('We\'ve made a venueplay host login for Quiz Co One so you can have a play. It\'s your mobile, 0400 111 222. Sign in at venueplay.com.au/app and we\'ll text you a code. No password, and no app to download.') >= 0, tA2);
  check('HN75 day 2 email: what happens next, and reply for a hand', tA2.indexOf('Once you\'re in, add the venues you host at on your host page. Then trivia and musical bingo run on the venue\'s TV, with players on their own phones and your name on the screen.') >= 0 && tA2.indexOf('Just reply here if you\'d like a hand.') >= 0, tA2);
  check('HN76 day 7 email: the reminder, no worries, reply', a7.subject === 'Your venueplay host login' && tA7.indexOf('Just a quick reminder that you haven\'t signed in to venueplay yet. Your login is your mobile, 0400 111 222: sign in at venueplay.com.au/app and we\'ll text you a code.') >= 0 && tA7.indexOf('If now\'s not the right time, no worries. It\'ll be here when you want it.') >= 0, tA7);
  check('HN77 the day 2 text, word for word', tx[0] && tx[0].message === 'venueplay: Hi Amy, your venueplay host login is your mobile. Sign in at venueplay.com.au/app and we\'ll text you a code. Need help? Call 07 5228 3667. {optout}', tx[0]);
  check('HN78 the day 7 text, word for word', tx[1] && tx[1].message === 'venueplay: Hi Amy, just a reminder you haven\'t signed in yet. Sign in with this mobile at venueplay.com.au/app. Need help? Call 07 5228 3667. {optout}', tx[1]);
  var sue = texts('+61400222111')[0] || {}, sueM = to('sue@quiz.example')[0] || {};
  check('HN79 the no venue text, word for word', sue.message === 'venueplay: Hi Sue, thanks for signing up. Next step: add the venues you host at on your host page at venueplay.com.au/app. Need help? Call 07 5228 3667. {optout}', sue);
  check('HN80 the no venue email: the subject and the Add a venue steps', sueM.subject === 'Adding your venues on venueplay' && text(sueM).indexOf('Thanks again for signing up as a venueplay host. We noticed you haven\'t added a venue yet.') >= 0 &&
    text(sueM).indexOf('On your host page at venueplay.com.au/app, tap Add a venue, then find the pub on venueplay or add it as a new pub.') >= 0 && text(sueM).indexOf('Do you need a hand, like a phone call or a Zoom? Just reply here.') >= 0, text(sueM));
  var nia = to('nia@quiz.example')[0] || {};
  check('HN81 the no night email names the venue in the subject and the body', nia.subject === 'How is venueplay going at The Royal Hotel?' && text(nia).indexOf('We noticed The Royal Hotel is on your host page, but no night has run on venueplay there yet.') >= 0 && text(nia).indexOf('pick The Royal Hotel to set up your trivia or musical bingo night.') >= 0, text(nia));
  var every = sent.map(function (m) { return m.subject + '\n' + text(m); }).concat(TEXTS.map(function (t) { return t.message; })).join('\n');
  var everyHtml = sent.map(function (m) { return m.html; }).join('\n');
  check('HN82 THE EMAILS HAVE NO PHONE NUMBER (Dean 10 Nov): the landline and every number pattern are out of every email', !sent.some(function (m) { return /5228|3667|\b0[2-8][\d ]{8,}/.test(text(m).replace(/0400 111 222/g, '')) || /tel:/.test(m.html); }), sent.map(function (m) { return text(m).slice(0, 60); }));
  check('HN83 THE TEXTS CARRY THE LANDLINE ONLY, once, just before the opt-out, and no link but venueplay.com.au/app', TEXTS.length >= 3 && TEXTS.every(function (t) { return /Call 07 5228 3667\. \{optout\}$/.test(t.message) && t.message.split('07 5228 3667').length === 2 && !/https?:|\.dev|\/tv\?/.test(t.message) && t.message.indexOf('venueplay.com.au/app') > 0; }), TEXTS.map(function (t) { return t.message; }));
  check('HN84 every text is at most 2 parts (the opt-out link is added by the provider) with a name of up to 10 letters, and sends from the venueplay sender', TEXTS.every(function (t) { return t.message.length <= 280 && t.sender === 'venueplay'; }), TEXTS.map(function (t) { return t.message.length + ' ' + t.sender; }));
  check('HN85 no "free", no "expires", no em or en dash, venueplay lowercase, every text opens "venueplay:"', !/\bfree\b|expire|last chance/i.test(every) && !new RegExp(String.fromCharCode(8212) + '|' + String.fromCharCode(8211)).test(every + everyHtml) && !/VenuePlay|Venueplay|VENUEPLAY/.test(every + everyHtml.replace(/<[^>]*>/g, '')) && TEXTS.every(function (t) { return t.message.indexOf('venueplay: Hi ') === 0; }), every.slice(0, 300));
  var nudgeMail = sent.filter(function (m) { return !/payment is coming up/.test(m.subject); });
  check('HN86 DEAN\'S CALL 2: every host text ends with the opt-out (Mobile Message\'s own link, the venue texts\' way); every NUDGE email has the unsubscribe line and the mail app\'s own header', TEXTS.every(function (t) { return /\{optout\}$/.test(t.message); }) && nudgeMail.length >= 5 &&
    nudgeMail.every(function (m) { return /Don't want these emails\? Unsubscribe/.test(text(m)) && !!(m.headers && m.headers['List-Unsubscribe']) && m.from === 'venueplay <hello@send.venueplay.com.au>' && m.reply_to === 'hello@venueplay.com.au'; }), nudgeMail.map(function (m) { return m.subject; }));
  check('HN87 the price is read from VPH_TEAM_RATE_CENTS, never typed (the heads-up names no figure of its own)', /VPH_TEAM_RATE_CENTS/.test(String(vphRenderHeadsUp)) && !/2\.50|250/.test(String(vphRenderHeadsUp)), 'vphRenderHeadsUp');

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
