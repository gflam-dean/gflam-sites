/* NO "HEAR FROM THE HOST" BOX AT A HOST-PLAN VENUE (Jobs row 657, Dean's yes 8 Dec 2026).

   The live Terms section 11 says players opt in to the venue, not to a third-party host, and the host section draft
   (reports/terms-host-section-DRAFT-1dec.html, Q0 and 12.8) says players are not asked to hear from the host at a host
   venue. The game shows a host box (consentParties) whenever a HOST login with a Hosted by card opened the game, and the
   host plan switches Hosted by on at every linked venue (VPH_HOSTED_BY_ON_LINK), so every host-plan venue would ask.

   RUNS the real venueplay-game.js on tools/rig-game-worker.js through /join/known (what the phone draws), /join (what is
   recorded) and POST /capture (the bingo phone), and checks:
     1. host-plan venue (VPH_HOST_PLAN '1', an ACTIVE vp_host_venues link, the venue has no account or group of its own):
        no host box on the phone; a host answer sent anyway is never recorded; the venue's box and venueplay's box are
        exactly as before (shown, recorded, the venue's tick on the player row)
     2. a known phone that ticked the host box BEFORE: its old host row is untouched, and no host box is shown
     3. NOT a host-plan venue, the switch ON: an owner-added host with Hosted by on still gets its box and its row
        (unchanged); a link that is not active, or a venue with its own account (founding_id / group_id), is not a host venue
     4. the switch OFF (VPH_HOST_PLAN unset, or anything but exactly '1'): every venue exactly as before, and the
        host-plan read is never made
     5. a game with no host makes NO host-plan read (only a game with a host box to take away asks)
     6. a host-plan read that fails: no host box (no box is better than a wrong one), the join still seats the player
     7. the bingo phone (POST /capture) by the same rule

   Run from the repo root:  jsc tools/test-host-plan-no-host-box.js */
load('tools/rig-game-worker.js');

sha256Hex = async function (s) {
  var out = '', h1 = 2166136261 >>> 0, h2 = 5381 >>> 0;
  for (var r = 0; r < 8; r++) {
    for (var i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i) + r; h1 = Math.imul(h1, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + s.charCodeAt(i) + r) >>> 0; }
    out += ('00000000' + ((h1 ^ h2) >>> 0).toString(16)).slice(-8);
  }
  return out;
};
(function () { var c = (typeof console === 'object' && console) || (globalThis.console = {}); c.log = function () {}; c.error = function () {}; })();
var rigFetch = fetch, HV_READS = 0, HV_FAIL = false;
fetch = async function (url, opts) {
  var u = String(url);
  if (/\/rest\/v1\/vp_host_venues/.test(u)) { HV_READS++; if (HV_FAIL) return resp(500, { message: 'boom' }); }
  if (/\/rest\/v1\/vp_players$/.test(u) && opts && opts.method === 'POST') {
    var pb = JSON.parse(opts.body); (Array.isArray(pb) ? pb : [pb]).forEach(function (r) { if (r.kicked === undefined) r.kicked = false; });
    opts = Object.assign({}, opts, { body: JSON.stringify(pb) });
  }
  return rigFetch(url, opts);
};
var HOST_STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000011', role: 'host' };
var OWNER_STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' };
var STAFF = OWNER_STAFF;
requireStaff = async function (env, uid, venueId) { return { id: STAFF.id, role: STAFF.role, venue_id: venueId, auth_user_id: uid }; };
/* plan: true = VENUE is a host-plan venue (an active link, no founding_id or group_id) */
function world(plan) {
  DB = {}; LOG.length = 0; HV_READS = 0; HV_FAIL = false; STAFF = OWNER_STAFF; delete ENV.CONSENT_BLOCK; delete ENV.CONSENT_PRETICK; delete ENV.VPH_HOST_PLAN;
  DB.vp_venues = [{ id: VENUE, name: 'The Royal', slug: 'royal', status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f1', timezone: 'Australia/Brisbane', created_at: '2026-01-01T00:00:00Z' }];
  DB.venueplay_founding = [{ id: 'f1', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm@royal.com.au' }];
  DB.vp_sessions = []; DB.vp_players = []; DB.vp_games = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_captures = [];
  DB.vp_venue_settings = [{ venue_id: VENUE, collect_first_name: true, collect_marketing_optin: true }];
  DB.vp_venue_staff = [{ id: OWNER_STAFF.id, venue_id: VENUE, role: 'owner', auth_user_id: 'u-owner', hosted_by: { trivia: true } },
                       { id: HOST_STAFF.id, venue_id: VENUE, role: 'host', auth_user_id: 'u-host', hosted_by: { trivia: true, musical: true } }];
  DB.vp_host_brands = [{ auth_user_id: 'u-host', name: 'Quiz Masters Co' }];
  DB.vp_host_accounts = [{ id: 'h1', auth_user_id: 'u-host', status: 'active', plan_on: true }];
  DB.vp_host_venues = plan ? [{ id: 'l1', venue_id: VENUE, host_id: 'h1', status: 'active', games: ['trivia', 'musical'] }] : [];
}
/* the session is opened while the venue still has its account (the rig's start checks), then the venue is made a host venue */
function makeHostVenue() { DB.vp_venues[0].founding_id = null; DB.vp_venues[0].group_id = null; }
async function call(fn, body) {
  BODY = body;
  try { return await fn({ headers: { get: function () { return ''; } }, url: 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}
async function open(fmt) {
  var r = await call(handleCreateSession, { venue_id: VENUE, format: fmt || 'trivia', road: 'supabase' });
  var s = DB.vp_sessions.filter(function (x) { return x.id === r.body.session_id; })[0];
  if (s && !s.created_at) s.created_at = new Date().toISOString();   // Postgres's default: /capture asks the night's age (audit 28 Dec B5)
  return s;
}
function lastPlayer() { return DB.vp_players[DB.vp_players.length - 1]; }
function parties(jk) { return ((jk.body.consent && jk.body.consent.parties) || []).map(function (p) { return p.party; }).join(); }
function rowsOf(pt) { return DB.vp_player_consents.filter(function (r) { return r.party === pt; }); }
var PID = 0;
function pid() { PID++; return 'phone-' + ('00000000' + PID).slice(-8); }

(async function () {
  print('1. HOST-PLAN VENUE, THE SWITCH ON: NO HOST BOX, NOTHING RECORDED FOR THE HOST');
  world(true); STAFF = HOST_STAFF;
  var s = await open(); makeHostVenue(); ENV.VPH_HOST_PLAN = '1';
  var jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('/join/known: venueplay and the venue only, no host box', jk.status === 200 && jk.body.consent.mode === 'three' && parties(jk) === 'venueplay,venue', JSON.stringify(jk.body.consent));
  show('...the venue box still names the venue, venueplay\'s box unchanged', jk.body.consent.parties[1].name === 'The Royal' && jk.body.consent.parties[0].name === 'venueplay');
  show('...and the host\'s brand name is nowhere in the answer', JSON.stringify(jk.body).indexOf('Quiz Masters') < 0);
  var j = await call(handleJoin, { code: s.join_code, name: 'Alan', pid: pid(), first_name: 'Alan', mobile: '0412345678', consent: { venueplay: true, venue: true, host: true } });
  show('/join with host:true sent anyway: the player is seated', j.status === 200 && !!j.body.token, JSON.stringify(j.body).slice(0, 120));
  show('...NO host row recorded', rowsOf('host').length === 0, JSON.stringify(DB.vp_player_consents));
  show('...venueplay\'s row and the venue\'s row recorded as before', rowsOf('venueplay').length === 1 && rowsOf('venueplay')[0].granted === true && rowsOf('venue').length === 1 && rowsOf('venue')[0].granted === true);
  show('...the venue\'s own tick on the player row, as before', lastPlayer().marketing_optin === true, JSON.stringify(lastPlayer()));
  var s2 = await open('musical_bingo');
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [] });
  show('musical bingo at the same host venue: no host box either', parties(jk) === 'venueplay,venue', parties(jk));

  print('2. AN OLD HOST OPT-IN IS UNTOUCHED');
  world(false); STAFF = HOST_STAFF;
  s = await open();
  j = await call(handleJoin, { code: s.join_code, name: 'Bea', pid: pid(), first_name: 'Bea', mobile: '0412000111', consent: { venueplay: true, venue: false, host: true } });
  var KEY = j.body.known_key, old = JSON.stringify(rowsOf('host'));
  show('before the venue joins the host plan: the host box was asked and its tick recorded', rowsOf('host').length === 1 && rowsOf('host')[0].granted === true && rowsOf('host')[0].host_auth_user_id === 'u-host', old);
  DB.vp_host_venues.push({ id: 'l1', venue_id: VENUE, host_id: 'h1', status: 'active', games: ['trivia'] }); makeHostVenue(); ENV.VPH_HOST_PLAN = '1';
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [KEY] });
  show('now a host-plan venue: the known phone sees no host box (and no old answer for it)', parties(jk) === 'venueplay,venue' && JSON.stringify(jk.body.consent).indexOf('Quiz Masters') < 0, JSON.stringify(jk.body.consent));
  await call(handleJoin, { code: s.join_code, name: 'Bea', pid: pid(), known_keys: [KEY], consent: { venueplay: true, venue: false, host: false } });
  show('a host:false sent now writes nothing; the old host row is exactly as it was', JSON.stringify(rowsOf('host')) === old, JSON.stringify(rowsOf('host')));

  print('3. NOT A HOST-PLAN VENUE, THE SWITCH ON: UNCHANGED');
  world(false); STAFF = HOST_STAFF; ENV.VPH_HOST_PLAN = '1';
  s = await open();
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('an owner-added host with Hosted by on, no host-plan link: the host box shows, as before', parties(jk) === 'venueplay,venue,host' && jk.body.consent.parties[2].name === 'Quiz Masters Co', JSON.stringify(jk.body.consent));
  await call(handleJoin, { code: s.join_code, name: 'Cal', pid: pid(), first_name: 'Cal', mobile: '0412000222', consent: { venueplay: true, venue: true, host: true } });
  show('...and its tick is recorded, as before', rowsOf('host').length === 1 && rowsOf('host')[0].granted === true && rowsOf('host')[0].host_auth_user_id === 'u-host', JSON.stringify(rowsOf('host')));
  world(true); STAFF = HOST_STAFF; ENV.VPH_HOST_PLAN = '1';
  s = await open();
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('an active link at a venue WITH its own account (founding_id): not a host venue, the host box shows', parties(jk) === 'venueplay,venue,host', parties(jk));
  DB.vp_venues[0].founding_id = null; DB.vp_venues[0].group_id = 'g1';
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('...a venue in a group (group_id): not a host venue, the host box shows', parties(jk) === 'venueplay,venue,host', parties(jk));
  makeHostVenue(); DB.vp_host_venues[0].status = 'ended';
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('...a link that is not active (ended): not a host venue, the host box shows', parties(jk) === 'venueplay,venue,host', parties(jk));
  DB.vp_host_venues[0].status = 'active'; DB.vp_host_accounts[0].status = 'paused'; DB.vp_host_accounts[0].plan_on = false;
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('...but an ACTIVE link whose host is paused (plan off) is still a host venue: no host box', parties(jk) === 'venueplay,venue', parties(jk));

  print('4. THE SWITCH OFF: EVERY VENUE EXACTLY AS BEFORE, NO READ');
  var offOk = true, offWhy = [];
  for (var v of [undefined, '', '0', 'true', 'yes', ' 1', '1 ']) {
    world(true); STAFF = HOST_STAFF;
    s = await open(); makeHostVenue();
    if (v === undefined) delete ENV.VPH_HOST_PLAN; else ENV.VPH_HOST_PLAN = v;
    HV_READS = 0;
    jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
    if (parties(jk) !== 'venueplay,venue,host' || HV_READS !== 0) { offOk = false; offWhy.push(JSON.stringify(v) + ':' + parties(jk) + ':' + HV_READS); }
  }
  show('VPH_HOST_PLAN unset, "", "0", "true", "yes", " 1", "1 ": the host box shows as today and vp_host_venues is never read', offOk, offWhy.join(' '));

  print('5. A GAME WITH NO HOST MAKES NO HOST-PLAN READ');
  world(true); STAFF = OWNER_STAFF;
  s = await open(); makeHostVenue(); ENV.VPH_HOST_PLAN = '1'; HV_READS = 0;
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  await call(handleJoin, { code: s.join_code, name: 'Di', pid: pid(), first_name: 'Di', mobile: '0412000333', consent: { venueplay: true, venue: true } });
  show('the owner opened it: venueplay and the venue, ZERO vp_host_venues reads on /join/known and /join', parties(jk) === 'venueplay,venue' && HV_READS === 0, parties(jk) + ' reads=' + HV_READS);

  print('6. A FAILED HOST-PLAN READ: NO HOST BOX, THE JOIN STILL WORKS');
  world(false); STAFF = HOST_STAFF;
  s = await open(); ENV.VPH_HOST_PLAN = '1'; HV_FAIL = true;
  jk = await call(handleJoinKnown, { code: s.join_code, keys: [] });
  show('vp_host_venues answers 500: no host box, the other two shown', jk.status === 200 && parties(jk) === 'venueplay,venue', JSON.stringify(jk.body.consent));
  j = await call(handleJoin, { code: s.join_code, name: 'Ed', pid: pid(), first_name: 'Ed', mobile: '0412000444', consent: { venueplay: true, venue: true, host: true } });
  show('...the player is seated, venueplay and the venue recorded, no host row', j.status === 200 && !!j.body.token && rowsOf('host').length === 0 && rowsOf('venue').length === 1 && rowsOf('venueplay').length === 1, JSON.stringify(DB.vp_player_consents));

  print('7. THE BINGO PHONE (POST /capture) BY THE SAME RULE');
  async function cap(body, tok) {
    BODY = body; var h = { 'x-player-token': tok || '' };
    try { return await handleCapture({ headers: { get: function (k) { return h[String(k).toLowerCase()] || ''; } }, url: 'https://game.example/capture' }, ENV, json); }
    catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
  }
  world(true); STAFF = HOST_STAFF;
  var sb = await open('bingo'); makeHostVenue(); ENV.VPH_HOST_PLAN = '1';
  DB.vp_players.push({ id: 'bbbbbbbb-0000-4000-8000-000000000001', session_id: sb.id, token_hash: await sha256Hex('tokB'), display_name: 'Bo', kicked: false });
  var cr = await cap({ code: fnvVenueCode('royal'), first_name: 'Bo', mobile: '0412 333 444', consent: { venueplay: true, venue: true, host: true } }, 'tokB');
  show('host-plan venue: the bingo capture stores, venueplay and the venue recorded, NO host row', cr.body.stored === true && rowsOf('host').length === 0 && rowsOf('venue').length === 1 && rowsOf('venueplay').length === 1, JSON.stringify(DB.vp_player_consents));
  world(false); STAFF = HOST_STAFF; ENV.VPH_HOST_PLAN = '1';
  sb = await open('bingo');
  DB.vp_players.push({ id: 'bbbbbbbb-0000-4000-8000-000000000002', session_id: sb.id, token_hash: await sha256Hex('tokC'), display_name: 'Cy', kicked: false });
  cr = await cap({ code: fnvVenueCode('royal'), first_name: 'Cy', mobile: '0412 333 555', consent: { venueplay: true, venue: true, host: true } }, 'tokC');
  show('not a host-plan venue: the bingo capture records the host row as before', cr.body.stored === true && rowsOf('host').length === 1 && rowsOf('host')[0].source === 'bingo', JSON.stringify(DB.vp_player_consents));

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error('host plan no host box: ' + bad + ' failed');
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); bad++; print('FAILED'); });
drainMicrotasks();
