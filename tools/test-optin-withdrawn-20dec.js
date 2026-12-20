/* A PLAYER WHO UNTICKS THE VENUE'S BOX IS OFF THAT VENUE'S LIST (playerdata breaker, 20 Dec 2026, M1).
   A returning phone sees the venue's offers box with its CURRENT answer (ticked, vp-consent.js) and can untick it. The game
   Worker keeps that "no" as a vp_player_consents row (party venue, granted false) and the new vp_players row has no opt-in,
   but the OLD row still says marketing_optin true, and v_vp_player_optins (migration 246) lists every opted-in row. So the
   venue's export (and HQ's) kept handing over a person whose latest answer for that venue was NO.
   Now vpaOptinCsv leaves out, per venue, anyone whose LATEST venue answer there is no, for every opt-in row older than that
   answer (matched by the profile's mobile or email). A newer yes (a re-tick, a coaster or raffle opt-in after it) counts.
   A failed consent or profile read refuses the file (never a list with a "no" in it); a missing table (before 202) is as before.
   RUNS the real vpaOptinCsv and vpaHandleAdminOptinExport on tools/rig-billing-worker.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-optin-withdrawn-20dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
/* jsc has no URL; HQ's route reads venue_id / founding_id from the query (the shim tools/test-account-manager.js uses). */
if (typeof URL === 'undefined') URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (x) { var i = x.indexOf('='); sp[decodeURIComponent(x.slice(0, i))] = decodeURIComponent(x.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
vpaRequireAdmin = async function () { return { id: 'admin-1', label: 'Dean', role: 'owner' }; };
var A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
var VEN = [{ id: A, name: 'The Royal' }, { id: B, name: 'The Anchor' }];
var T1 = '2026-11-01T10:00:00Z', T2 = '2026-11-08T10:00:00Z', T3 = '2026-11-15T10:00:00Z';
var p = 0;
function pl(venue, f) { p++; var sid = 's-' + venue; return Object.assign({ id: 'p' + p, session_id: sid, marketing_optin: true }, f); }
function world() {
  DB = {}; p = 0;
  DB.vp_sessions = [{ id: 's-' + A, venue_id: A }, { id: 's-' + B, venue_id: B }, { id: 's-' + C, venue_id: C }];
  DB.vp_players = [
    pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin_at: T1, known_id: 'k-alan' }),
    pl(A, { first_name: 'Alan', email: 'alan@example.com.au', mobile: '+61412000001', marketing_optin: false, marketing_optin_at: null, known_id: 'k-alan' }),
    pl(A, { first_name: 'Bea', email: 'bea@example.com.au', mobile: '+61412000002', marketing_optin_at: T1, known_id: 'k-bea' }),
    pl(A, { first_name: 'Cy', email: null, mobile: '+61412000003', marketing_optin_at: T1, known_id: 'k-cy' }),
    pl(A, { first_name: 'Cy', email: null, mobile: '+61412000003', marketing_optin_at: T3, known_id: 'k-cy' }),
    pl(A, { first_name: 'Dee', email: 'dee@example.com.au', mobile: '+61412000004', marketing_optin_at: T1, known_id: 'k-dee' }),
    pl(B, { first_name: 'Dee', email: 'dee@example.com.au', mobile: '+61412000004', marketing_optin_at: T1, known_id: 'k-dee' }),
    pl(A, { first_name: 'Fay', email: 'fay@example.com.au', mobile: '+61412000006', marketing_optin_at: T1, known_id: 'k-fay' }),
    pl(A, { first_name: 'Gus', email: 'gus@example.com.au', mobile: '+61412000007', marketing_optin_at: T1, known_id: 'k-gus' }),
    /* Ida: yes at T1, no at T2, yes again at T3 on a night the venue had its offers tick switched off, so the re-tick made a
       consent row and no new opt-in row: her latest answer is yes and her T1 row stays */
    pl(A, { first_name: 'Ida', email: 'ida@example.com.au', mobile: '+61412000009', marketing_optin_at: T1, known_id: 'k-ida' })];
  /* a sign-up without a profile link, typed with spaces: the same person as Alan by number */
  DB.vp_captures = [
    { id: 'c1', venue_id: A, first_name: 'Alan', email: null, mobile: '0412 000 001', marketing_optin: true, marketing_optin_at: T1, during_game: true },
    /* Hal: an email-only sign-up, the profile has his email */
    { id: 'c2', venue_id: A, first_name: 'Hal', email: 'HAL@example.com.au', mobile: null, marketing_optin: true, marketing_optin_at: T1, during_game: true },
    /* Eve: said no at T2, then signed up on a coaster with the tick at T3: a newer yes */
    { id: 'c3', venue_id: A, first_name: 'Eve', email: 'eve@example.com.au', mobile: '+61412000005', marketing_optin: true, marketing_optin_at: T3, during_game: false, source: 'coaster' }];
  DB.vp_known_players = [
    { id: 'k-alan', mobile: '+61412000001', email: 'alan@example.com.au' }, { id: 'k-bea', mobile: '+61412000002', email: 'bea@example.com.au' },
    { id: 'k-cy', mobile: '+61412000003', email: null }, { id: 'k-dee', mobile: '+61412000004', email: 'dee@example.com.au' },
    { id: 'k-eve', mobile: '+61412000005', email: 'eve@example.com.au' }, { id: 'k-fay', mobile: '+61412000006', email: 'fay@example.com.au' },
    { id: 'k-gus', mobile: '+61412000007', email: 'gus@example.com.au' }, { id: 'k-hal', mobile: '+61412000008', email: 'hal@example.com.au' },
    { id: 'k-ida', mobile: '+61412000009', email: 'ida@example.com.au' }];
  var c = 0;
  function cs(venue, known, party, granted, at) { c++; return { id: 'cs' + c, venue_id: venue, known_id: known, party: party, granted: granted, created_at: at }; }
  DB.vp_player_consents = [
    cs(A, 'k-alan', 'venue', true, T1), cs(A, 'k-alan', 'venue', false, T2),           // Alan: yes, then NO
    cs(A, 'k-bea', 'venue', true, T1),                                                  // Bea: yes, never changed
    cs(A, 'k-cy', 'venue', true, T1), cs(A, 'k-cy', 'venue', false, T2), cs(A, 'k-cy', 'venue', true, T3),   // Cy: yes, no, yes again
    cs(A, 'k-dee', 'venue', false, T2),                                                 // Dee: NO at the Royal only
    cs(A, 'k-eve', 'venue', false, T2),                                                 // Eve: no, then a coaster yes at T3
    cs(A, 'k-fay', 'venueplay', false, T2), cs(A, 'k-fay', 'host', false, T2),          // Fay: no to venueplay and the host, never to the venue
    cs(C, 'k-gus', 'venue', false, T2),                                                 // Gus: no at ANOTHER venue
    cs(A, 'k-hal', 'venue', false, T2),                                                 // Hal: no, matched by email (any case)
    cs(A, 'k-ida', 'venue', true, T1), cs(A, 'k-ida', 'venue', false, T2), cs(A, 'k-ida', 'venue', true, T3)];   // Ida: yes, no, yes (consent only)                                                // Hal: no, matched by email (any case)
  view();
}
/* v_vp_player_optins as migration 246 defines it */
function view() {
  var out = [];
  DB.vp_players.forEach(function (r) { if (r.marketing_optin !== true) return; var s = DB.vp_sessions.filter(function (x) { return x.id === r.session_id; })[0];
    out.push({ venue_id: s.venue_id, first_name: r.first_name, last_name: r.last_name || null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'player', row_id: r.id }); });
  DB.vp_captures.forEach(function (r) { if (r.marketing_optin !== true || r.during_game === false) return;
    out.push({ venue_id: r.venue_id, first_name: r.first_name, last_name: null, email: r.email, mobile: r.mobile, postcode: null, opted_in_at: r.marketing_optin_at, date_of_birth: null, src: 'capture', row_id: r.id }); });
  DB.v_vp_player_optins = out;
}
function names(res, venue) { return (res.csv || '').trim().split('\n').slice(1).filter(function (l) { return !venue || l.indexOf(venue + ',') === 0; }).map(function (l) { return l.split(',')[1]; }).sort(); }
async function csv(venues, opts) { try { return await vpaOptinCsv(ENV, venues || VEN, opts); } catch (e) { return { threw: String(e && e.message || e) }; } }
var rigFetch = fetch;
(async function () {
  print('THE VENUE\'S OWN LIST');
  world();
  var r = await csv();
  check('Alan said NO to the Royal after his yes: he is not on the Royal\'s list (player row and his number on a sign-up)', names(r, 'The Royal').indexOf('Alan') === -1, names(r, 'The Royal'));
  check('Bea never changed her yes: on the list', names(r, 'The Royal').indexOf('Bea') >= 0, names(r, 'The Royal'));
  check('Cy said yes, no, then yes again: the newest answer counts, he is on the list', names(r, 'The Royal').indexOf('Cy') >= 0, names(r, 'The Royal'));
  check('Dee said no at the Royal only: off the Royal\'s list, still on the Anchor\'s', names(r, 'The Royal').indexOf('Dee') === -1 && names(r, 'The Anchor').indexOf('Dee') >= 0, [names(r, 'The Royal'), names(r, 'The Anchor')]);
  check('Eve said no, then ticked a coaster sign-up AFTER it: that newer yes is on the list', names(r, 'The Royal').indexOf('Eve') >= 0, names(r, 'The Royal'));
  check('Fay said no to venueplay and to the host, never to the venue: still on the venue\'s list', names(r, 'The Royal').indexOf('Fay') >= 0, names(r, 'The Royal'));
  check('Gus said no at ANOTHER venue: still on the Royal\'s list', names(r, 'The Royal').indexOf('Gus') >= 0, names(r, 'The Royal'));
  check('Ida said yes, no, then yes again with no new opt-in row: her LATEST answer is yes, her first row stays', names(r, 'The Royal').indexOf('Ida') >= 0, names(r, 'The Royal'));
  check('Hal said no and his sign-up has only an email (other case): matched by email, not on the list', names(r, 'The Royal').indexOf('Hal') === -1, names(r, 'The Royal'));
  check('the count is the rows in the file (Bea, Cy, Eve, Fay, Gus, Ida at the Royal; Dee at the Anchor)', r.count === 7 && names(r).length === 7, [r.count, names(r)]);
  var own = await csv(VEN, { withDob: true });
  check('the venue\'s own download (with the date column) leaves Alan out too', own.count === 7 && names(own, 'The Royal').indexOf('Alan') === -1, names(own));

  print('HQ\'S DOWNLOAD OF ANY VENUE');
  world();
  DB.vp_venues = [{ id: A, name: 'The Royal', founding_id: 'f1' }, { id: B, name: 'The Anchor', founding_id: 'f1' }];
  var h = await vpaHandleAdminOptinExport({ url: 'https://api.example/admin/optin-export?founding_id=f1', headers: { get: function () { return ''; } } }, ENV, J);
  check('HQ\'s file leaves Alan out as well (the same builder)', h.status === 200 && h.body.ok && h.body.csv.indexOf('Alan') === -1 && h.body.count === 7, h.body);

  print('A READ THAT FAILS REFUSES THE FILE');
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp(503, 'upstream timeout')); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('the consent read fails: no file at all (never a list with a "no" in it)', !!r.threw && !r.csv, r);
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_known_players/.test(String(url))) return Promise.resolve(resp(500, 'boom')); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('the profile read fails: no file at all', !!r.threw && !r.csv, r);
  world();
  fetch = function (url, opts) { if (/\/rest\/v1\/vp_player_consents/.test(String(url))) return Promise.resolve(resp(404, { code: 'PGRST205', message: 'Could not find the table' })); return rigFetch(url, opts); };
  r = await csv(); fetch = rigFetch;
  check('before migration 202 (no consent table): the file is exactly as before, everyone who ticked', !r.threw && r.count === 10 && names(r, 'The Royal').indexOf('Alan') >= 0, r);
  world();
  DB.vp_player_consents = [];
  r = await csv();
  check('nobody ever said no: every opted-in person, as before', r.count === 10, [r.count, names(r)]);

  print(fails ? (fails + ' of ' + ran + ' checks FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
  if (fails) throw new Error(fails + ' failed');
})().catch(function (e) { print('CRASH ' + (e && e.message || e)); throw e; });
