/* A KNOWN PHONE, FIRST NAME + MOBILE AT EVERY VENUE, AND ONE CONSENT BOX PER SENDER (INBOX 416, Sunday 22 Nov 2026).

   RUNS the real venueplay-game.js on tools/rig-game-worker.js through the handlers a real night uses (/session,
   /join/info, /join/known, /join). Player data is tier one, so most of this file is about what must NOT happen:
     1. every venue asks first name + mobile (/join/info), and /join keeps both whatever the venue's switches say; the
        mobile in the one form (+614xxxxxxxx), a junk number not kept; the demo keeps its own screen
     2. a first join with a first name and a mobile makes ONE row for THIS venue, keeping only the HASH of a key the phone
        is handed once; the key is never stored
     3. the next game at the same venue (another session) sends the key and nothing else: the player row gets the first
        name and mobile from the row, server side; no second row; no new key
     4. /join/known tells the phone a first name and the NAMES of missing fields, never a value (no mobile, no email)
     5. a field the venue adds later is the only one asked; what is given is added to the row; nothing is overwritten
     6. another venue: straight in, and only the fields IT asks (Dean 16 Nov 2026); the first-game notice once per player
     6a. a DIFFERENT number (or email) typed at a venue is that venue's night only: the venue is never marked as holding
        the row's number, so its next game is never filled with a number it was not given (INBOX 445; migration 210
        later keeps each venue's own number so it can be pre-filled)
     7. before migration 202 (the tables missing) every join works exactly as today
     8. consent: THREE BOXES ON (21 Nov 2026) unless env.CONSENT_BLOCK is 'single'; each new sender's box UNTICKED
        (ticked:false, version vpc-5-22nov) unless env.CONSENT_PRETICK is exactly 'on' (ticked:true, vpc-4-22nov, the
        one setting kept for the lawyer); venueplay + the venue, plus the host only when a
        HOST login with a brand card opened the game (never the owner); each box its own row with its answer, version,
        source; the venue box is the venue's own marketing tick on the player row (only where the venue collects it);
        a known phone is not asked a box it already answered; a new host's box is still asked
     9. the 90-day purge lives in tools/test-retention-sweep.js

   Run from the repo root:  jsc tools/test-known-phone.js */
load('tools/rig-game-worker.js');

/* A stand-in SHA-256 that is a real function of its input (the rig's digest answers zeros for everything). */
sha256Hex = async function (s) {
  var out = '', h1 = 2166136261 >>> 0, h2 = 5381 >>> 0;
  for (var r = 0; r < 8; r++) {
    for (var i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i) + r; h1 = Math.imul(h1, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + s.charCodeAt(i) + r) >>> 0; }
    out += ('00000000' + ((h1 ^ h2) >>> 0).toString(16)).slice(-8);
  }
  return out;
};
var LOGGED = [];
(function () { var c = (typeof console === 'object' && console) || (globalThis.console = {}); var was = c.log; c.log = function () { LOGGED.push([].slice.call(arguments).join(' ')); }; void was; })();
var OTHER = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
var rigFetch = fetch, MISSING = false;
fetch = async function (url, opts) {
  var u = String(url);
  if (MISSING && /\/rest\/v1\/vp_(known_players|player_consents)/.test(u)) return resp(404, { code: '42P01', message: 'relation does not exist' });
  if (/\/rest\/v1\/vp_players$/.test(u) && opts && opts.method === 'POST') {
    var pb = JSON.parse(opts.body); (Array.isArray(pb) ? pb : [pb]).forEach(function (r) { if (r.kicked === undefined) r.kicked = false; });
    opts = Object.assign({}, opts, { body: JSON.stringify(pb) });
  }
  return rigFetch(url, opts);
};
var STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' };
requireStaff = async function (env, uid, venueId) { return { id: STAFF.id, role: STAFF.role, venue_id: venueId, auth_user_id: uid }; };
function world(cfg) {
  DB = {}; LOG.length = 0; MISSING = false; STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' }; delete ENV.CONSENT_BLOCK; delete ENV.CONSENT_PRETICK;
  DB.vp_venues = [
    { id: VENUE, name: 'The Royal', slug: 'royal', status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f1', timezone: 'Australia/Brisbane', created_at: '2026-01-01T00:00:00Z' },
    { id: OTHER, name: 'The Other Pub', slug: 'other', status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f2', timezone: 'Australia/Brisbane', created_at: '2026-01-01T00:00:00Z' }];
  DB.venueplay_founding = [
    { id: 'f1', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm@royal.com.au' },
    { id: 'f2', status: 'active', stripe_customer_id: 'cus_2', stripe_subscription_id: 'sub_2', first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm@other.com.au' }];
  DB.vp_sessions = []; DB.vp_players = []; DB.vp_games = []; DB.vp_known_players = []; DB.vp_player_consents = [];
  DB.vp_venue_settings = [Object.assign({ venue_id: VENUE }, cfg || { collect_first_name: true }), { venue_id: OTHER, collect_first_name: true }];
  DB.vp_venue_staff = [{ id: '5a5a5a5a-0000-4000-8000-000000000001', venue_id: VENUE, role: 'owner', auth_user_id: 'u-owner', hosted_by: { trivia: true } },
                       { id: '5a5a5a5a-0000-4000-8000-000000000011', venue_id: VENUE, role: 'host', auth_user_id: 'u-host', hosted_by: { trivia: true } },
                       { id: '5a5a5a5a-0000-4000-8000-000000000033', venue_id: VENUE, role: 'host', auth_user_id: 'u-plain', hosted_by: null }];
  DB.vp_host_brands = [{ auth_user_id: 'u-host', name: 'Quiz Masters Co' }, { auth_user_id: 'u-owner', name: 'Owner Brand' }];
}
async function call(fn, body) {
  BODY = body;
  try { return await fn({ headers: { get: function () { return ''; } }, url: 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}
async function open(venueId, fmt) {
  var r = await call(handleCreateSession, { venue_id: venueId || VENUE, format: fmt || 'trivia', road: 'supabase' });
  var s = DB.vp_sessions.filter(function (x) { return x.id === r.body.session_id; })[0];
  if (s && !s.created_at) s.created_at = new Date().toISOString();   // Postgres's default: /capture asks the night's age (audit 28 Dec B5)
  return s;
}
function close(s) { s.status = 'finished'; s.ended_at = new Date().toISOString(); }
function player(id) { return DB.vp_players.filter(function (p) { return p.id === id; })[0]; }
function lastPlayer() { return DB.vp_players[DB.vp_players.length - 1]; }
var PID = 0;
function pid() { PID++; return 'phone-' + ('00000000' + PID).slice(-8); }

(async function () {
  print('1. FIRST NAME + MOBILE AT EVERY VENUE');
  world();
  var s1 = await open();
  var ji = await call(handleJoinInfo, { code: s1.join_code, fresh: 1 });
  var c = ji.body.collect || {};
  show('a venue that collects nothing: /join/info asks first name and mobile (mobile not required until Dean says)', c.first_name === true && c.mobile === true && c.mobile_required === false && !c.email && !c.marketing_optin, JSON.stringify(c));
  var j = await call(handleJoin, { code: s1.join_code, name: 'Quiz Kids', pid: pid(), first_name: 'Alan', mobile: '0412 345 678' });
  var p = lastPlayer();
  show('/join keeps the first name and the mobile there, the mobile in the one form +614xxxxxxxx', j.status === 200 && p.first_name === 'Alan' && p.mobile === '+61412345678', JSON.stringify(p));
  show('...and still nothing the venue does not collect (an email sent is not kept)', (await call(handleJoin, { code: s1.join_code, name: 'B', pid: pid(), first_name: 'Bea', mobile: '0412000111', email: 'bea@x.com' })).status === 200 && lastPlayer().email === undefined, JSON.stringify(lastPlayer()));
  await call(handleJoin, { code: s1.join_code, name: 'C', pid: pid(), first_name: 'Cal', mobile: '12ab' });
  show('a junk mobile is not kept', lastPlayer().mobile === undefined && lastPlayer().first_name === 'Cal', JSON.stringify(lastPlayer()));
  world({ collect_first_name: false });
  s1 = await open();
  await call(handleJoin, { code: s1.join_code, name: 'Team', pid: pid(), first_name: 'Dee', mobile: '0412999888' });
  show('a venue that had first name switched OFF still keeps it now (asked at every venue)', lastPlayer().first_name === 'Dee' && lastPlayer().mobile === '+61412999888', JSON.stringify(lastPlayer()));

  print('2. THE FIRST JOIN MAKES ONE ROW FOR THIS VENUE, BY HASH');
  world();
  s1 = await open();
  j = await call(handleJoin, { code: s1.join_code, name: 'Alan', pid: pid(), first_name: 'Alan', mobile: '0412345678' });
  var KEY = j.body.known_key;
  show('the phone is handed a 64-character key once', typeof KEY === 'string' && /^[0-9a-f]{64}$/.test(KEY), JSON.stringify(j.body.known_key));
  var kr = DB.vp_known_players;
  show('ONE row (venueplay\'s, begun at this venue), with the first name and mobile', kr.length === 1 && kr[0].first_venue_id === VENUE && kr[0].venue_id === undefined && kr[0].first_name === 'Alan' && kr[0].mobile === '+61412345678', JSON.stringify(kr));
  show('the key itself is never stored, only its hash', JSON.stringify(DB).indexOf(KEY) === -1 && kr[0].key_hash === (await sha256Hex('vpk:' + KEY)));
  await call(handleJoin, { code: s1.join_code, name: 'Nomob', pid: pid(), first_name: 'Nomob' });
  show('no mobile, no row (nothing to remember them by)', DB.vp_known_players.length === 1);

  print('3. THE NEXT GAME AT THE SAME VENUE ASKS NOTHING');
  close(s1);
  var s2 = await open(VENUE, 'musical_bingo');
  var jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('/join/known: known, hello is the first name, nothing needed', jk.body.known && jk.body.known.hello === 'Alan' && jk.body.known.need.length === 0 && jk.body.known.ix === 0, JSON.stringify(jk.body));
  show('...and never a value we hold: no mobile, no number, no email in the answer', JSON.stringify(jk.body).indexOf('412345678') === -1 && JSON.stringify(jk.body).indexOf('@') === -1 && !('mobile' in jk.body.known) && !('first_name' in jk.body.known), JSON.stringify(jk.body));
  show('the venue name is the organiser for the join line', jk.body.organiser === 'The Royal', JSON.stringify(jk.body.organiser));
  var before = DB.vp_known_players.length;
  j = await call(handleJoin, { code: s2.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  p = lastPlayer();
  show('the join sends only the key: the player row gets the first name and mobile from this venue\'s row', j.status === 200 && p.session_id === s2.id && p.first_name === 'Alan' && p.mobile === '+61412345678', JSON.stringify(p));
  show('...no second row and no new key', DB.vp_known_players.length === before && !j.body.known_key, JSON.stringify(j.body.known_key));
  show('...and the answer to the phone carries no detail', JSON.stringify(j.body).indexOf('412345678') === -1);
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: ['f'.repeat(64), KEY] });
  show('the matching key is named by its place in the list (for Not me)', jk.body.known && jk.body.known.ix === 1, JSON.stringify(jk.body.known));
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: ['f'.repeat(64)] });
  show('a key nobody holds: not known', jk.body.known === null, JSON.stringify(jk.body));
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: ['not-a-key', 12, null] });
  show('junk keys: not known, no error', jk.status === 200 && jk.body.known === null, JSON.stringify(jk));

  print('4. A FIELD THE VENUE ADDS LATER IS THE ONLY ONE ASKED');
  DB.vp_venue_settings[0].collect_email = true;
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('the venue now collects email: need is ["email"] and nothing else', jk.body.known && JSON.stringify(jk.body.known.need) === '["email"]', JSON.stringify(jk.body.known));
  j = await call(handleJoin, { code: s2.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], email: 'alan@example.com', first_name: 'Alfred', mobile: '0400000000' });
  p = lastPlayer();
  show('the email is kept on the player and added to the row', p.email === 'alan@example.com' && DB.vp_known_players[0].email === 'alan@example.com', JSON.stringify(DB.vp_known_players[0]));
  show('what the row already held is never overwritten', DB.vp_known_players[0].first_name === 'Alan' && DB.vp_known_players[0].mobile === '+61412345678', JSON.stringify(DB.vp_known_players[0]));
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('asked once: nothing needed after', jk.body.known && jk.body.known.need.length === 0, JSON.stringify(jk.body.known));

  print('5. ANOTHER VENUE: ONLY WHAT IT ASKS; A CONTACT DETAIL ONLY ON ONE TAP AND ITS OWN TICK (Dean 16 Nov 2026)');
  var so = await open(OTHER);
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  var cf = (jk.body.known && jk.body.known.confirm) || [];
  show('another venue: known, nothing to type; the mobile we hold is a one-tap row, masked to its last three digits', jk.body.known && jk.body.known.need.length === 0 && cf.length === 1 && cf[0].field === 'mobile' && cf[0].masked === '04\u2022\u2022 \u2022\u2022\u2022 678', JSON.stringify(jk.body.known));
  show('...the email the first venue collected is never shown (this venue does not ask it)', JSON.stringify(jk.body).indexOf('example.com') < 0 && JSON.stringify(jk.body).indexOf('412345') < 0, JSON.stringify(jk.body));
  DB.vp_known_players[0].last_name = 'Smith';   // as if the first venue had asked it
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  p = lastPlayer();
  show('fields we hold that this venue does not ask (a last name) are never sent to it', p.last_name === undefined, JSON.stringify(p));
  show('no tap: the first name fills silently, the mobile is NOT passed to this venue', p.session_id === so.id && p.first_name === 'Alan' && p.mobile === undefined && p.email === undefined, JSON.stringify(p));
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], use_fields: ['mobile'] });
  show('Use this, but this venue\'s offers box NOT ticked: still not passed', lastPlayer().mobile === undefined, JSON.stringify(lastPlayer()));
  DB.vp_venue_settings[1].collect_marketing_optin = true;
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], use_fields: ['mobile'], marketing_optin: true });
  show('Use this AND its box ticked: this venue gets the mobile, and its tick', lastPlayer().mobile === '+61412345678' && lastPlayer().marketing_optin === true && lastPlayer().email === undefined, JSON.stringify(lastPlayer()));
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  show('...after that this venue has it: no row next time, it fills silently', jk.body.known && jk.body.known.confirm.length === 0, JSON.stringify(jk.body.known));
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  show('...the next game at this venue carries the mobile without a tap', lastPlayer().mobile === '+61412345678', JSON.stringify(lastPlayer()));
  show('...one row still, not a copy per venue', DB.vp_known_players.length === 1);
  DB.vp_venue_settings[1].collect_postcode = true;
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  show('this venue asks for MORE (postcode): only the postcode is asked', jk.body.known && JSON.stringify(jk.body.known.need) === '["postcode"]', JSON.stringify(jk.body.known));
  DB.vp_venue_settings[1].collect_postcode = false; DB.vp_venue_settings[1].collect_marketing_optin = false;
  DB.vp_venue_settings[1].collect_email = true;
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  cf = jk.body.known.confirm;
  show('this venue starts asking email: a one-tap row, first letter and domain only', cf.length === 1 && cf[0].field === 'email' && cf[0].masked === 'a\u2022\u2022\u2022@example.com', JSON.stringify(cf));
  DB.vp_venue_settings[1].collect_email = false;
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], mobile: '0499 888 777', marketing_optin: false });
  show('Different number: the number typed is this venue\'s; what we held is not overwritten', lastPlayer().mobile === '+61499888777' && DB.vp_known_players[0].mobile === '+61412345678', JSON.stringify(lastPlayer()));
  show('...and the venue a DIFFERENT number was typed at is NOT marked as having the held number (17 Nov fault)', (DB.vp_known_players[0].shared[OTHER] || []).indexOf('mobile') < 0, JSON.stringify(DB.vp_known_players[0].shared));
  j = await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  show('...so its next game is NEVER silently filled with the OLD number', lastPlayer().mobile !== '+61412345678', JSON.stringify(lastPlayer()));
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  show('...the phone is asked again instead (the one-tap row, the held number masked)', jk.body.known && jk.body.known.confirm.some(function (x) { return x.field === 'mobile'; }), JSON.stringify(jk.body.known));
  j = await call(handleJoin, { code: s2.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], mobile: '0412345678' });
  show('the SAME number typed again where it is held still marks the venue as having it', (DB.vp_known_players[0].shared[VENUE] || []).indexOf('mobile') >= 0, JSON.stringify(DB.vp_known_players[0].shared));

  print('5a. DIFFERENT NUMBER AT A VENUE: ITS NEXT GAME IS NEVER FILLED WITH THE NUMBER IT WAS NOT GIVEN (INBOX 445)');
  world();
  s1 = await open();
  j = await call(handleJoin, { code: s1.join_code, name: 'Alan', pid: pid(), first_name: 'Alan', mobile: '0412345678' });
  var DK = j.body.known_key;
  close(s1);
  var sb1 = await open(OTHER);
  jk = await call(handleJoinKnown, { code: sb1.join_code, keys: [DK] });
  show('venue B first time: the one-tap row for the number held (venue A\'s), masked', jk.body.known && jk.body.known.confirm.length === 1 && jk.body.known.confirm[0].field === 'mobile', JSON.stringify(jk.body.known));
  j = await call(handleJoin, { code: sb1.join_code, name: 'Alan', pid: pid(), known_keys: [DK], mobile: '0499 888 777' });
  show('Different number at B: B\'s player row has the NEW number typed there', lastPlayer().mobile === '+61499888777', JSON.stringify(lastPlayer()));
  show('...what venueplay held is not overwritten', DB.vp_known_players[0].mobile === '+61412345678', JSON.stringify(DB.vp_known_players[0]));
  show('...and B is NOT marked as holding the number the row holds (it was never given it)', !sharedWith(DB.vp_known_players[0], OTHER, 'mobile'), JSON.stringify(DB.vp_known_players[0].shared));
  close(sb1);
  var sb2 = await open(OTHER, 'musical_bingo');
  jk = await call(handleJoinKnown, { code: sb2.join_code, keys: [DK] });
  show('B next game: the one-tap row again (the player chooses), nothing silent', jk.body.known && jk.body.known.confirm.length === 1 && jk.body.known.confirm[0].field === 'mobile', JSON.stringify(jk.body.known));
  j = await call(handleJoin, { code: sb2.join_code, name: 'Alan', pid: pid(), known_keys: [DK] });
  show('B next game, key only: the OLD number (venue A\'s) is NEVER filled in at B', j.status === 200 && lastPlayer().mobile === undefined && lastPlayer().first_name === 'Alan', JSON.stringify(lastPlayer()));
  j = await call(handleJoin, { code: sb2.join_code, name: 'Alan', pid: pid(), known_keys: [DK], mobile: '0499888777' });
  show('B next game, Different number again: B gets its own number, still not marked', lastPlayer().mobile === '+61499888777' && !sharedWith(DB.vp_known_players[0], OTHER, 'mobile'), JSON.stringify(lastPlayer()));
  var bRows = DB.vp_players.filter(function (x) { return DB.vp_sessions.some(function (s) { return s.id === x.session_id && s.venue_id === OTHER; }); });
  show('no player row at B ever carries the number B was never given', bRows.length === 3 && bRows.every(function (x) { return x.mobile !== '+61412345678'; }), JSON.stringify(bRows.map(function (x) { return x.mobile; })));
  var sa2 = await open(VENUE, 'musical_bingo');
  jk = await call(handleJoinKnown, { code: sa2.join_code, keys: [DK] });
  show('venue A (which only ever got the first number) still asks nothing', jk.body.known && jk.body.known.need.length === 0 && jk.body.known.confirm.length === 0, JSON.stringify(jk.body.known));
  await call(handleJoin, { code: sa2.join_code, name: 'Alan', pid: pid(), known_keys: [DK] });
  show('...and A still holds its own number, never the one typed at B', lastPlayer().mobile === '+61412345678', JSON.stringify(lastPlayer()));
  close(sa2);
  var sb3 = await open(OTHER);
  j = await call(handleJoin, { code: sb3.join_code, name: 'Alan', pid: pid(), known_keys: [DK], mobile: '0412 345 678' });
  show('typing the SAME number the row holds at B: B has it now (marked), and fills silently next game', sharedWith(DB.vp_known_players[0], OTHER, 'mobile') && lastPlayer().mobile === '+61412345678', JSON.stringify(DB.vp_known_players[0].shared));
  close(sb3);
  DB.vp_venue_settings[1].collect_postcode = true;
  var sb4 = await open(OTHER);
  jk = await call(handleJoinKnown, { code: sb4.join_code, keys: [DK] });
  show('a returning player is asked ONLY the new field B now asks (postcode)', jk.body.known && JSON.stringify(jk.body.known.need) === '["postcode"]' && jk.body.known.confirm.length === 0, JSON.stringify(jk.body.known));
  DB.vp_venue_settings[1].collect_postcode = false;
  close(sb4);
  /* the same for email: venue A collected one, venue B is typed another */
  DB.vp_venue_settings[0].collect_email = true; DB.vp_venue_settings[1].collect_email = true;
  var sa3 = await open();
  await call(handleJoin, { code: sa3.join_code, name: 'Alan', pid: pid(), known_keys: [DK], email: 'alan@example.com' });
  show('an email typed at A when the row held none: added to the row, and A has it', DB.vp_known_players[0].email === 'alan@example.com' && sharedWith(DB.vp_known_players[0], VENUE, 'email'), JSON.stringify(DB.vp_known_players[0]));
  close(sa3);
  var sb5 = await open(OTHER);
  await call(handleJoin, { code: sb5.join_code, name: 'Alan', pid: pid(), known_keys: [DK], email: 'al@work.com.au' });
  show('Different email at B: B gets the one typed, is not marked as holding the row\'s', lastPlayer().email === 'al@work.com.au' && !sharedWith(DB.vp_known_players[0], OTHER, 'email'), JSON.stringify(DB.vp_known_players[0].shared));
  close(sb5);
  var sb6 = await open(OTHER);
  await call(handleJoin, { code: sb6.join_code, name: 'Alan', pid: pid(), known_keys: [DK] });
  show('...B next game, key only: venue A\'s email is never filled in at B', lastPlayer().email === undefined, JSON.stringify(lastPlayer()));
  await call(handleJoin, { code: sb6.join_code, name: 'Alan', pid: pid(), known_keys: [DK], email: ' Alan@Example.com ' });
  show('...the same email typed in other capitals: B is not marked (letters compared exactly), so it is asked again, never filled', !sharedWith(DB.vp_known_players[0], OTHER, 'email'), JSON.stringify(DB.vp_known_players[0].shared));
  await call(handleJoin, { code: sb6.join_code, name: 'Alan', pid: pid(), known_keys: [DK] });
  show('...and B\'s next key-only join still never carries venue A\'s email', lastPlayer().email === undefined, JSON.stringify(lastPlayer()));
  DB.vp_venue_settings[0].collect_email = false; DB.vp_venue_settings[1].collect_email = false;
  /* the bingo phone (/capture) goes through the same knownAtJoin */
  world();
  var sa4 = await open();
  j = await call(handleJoin, { code: sa4.join_code, name: 'Bo', pid: pid(), first_name: 'Bo', mobile: '0412333444' });
  var BK2 = j.body.known_key;
  var sbb = await open(OTHER, 'bingo');
  DB.vp_players.push({ id: 'bbbbbbbb-0000-4000-8000-000000000002', session_id: sbb.id, token_hash: await sha256Hex('tokB2'), display_name: 'Bo', kicked: false });
  async function capB(body) {
    BODY = body; var h = { 'x-player-token': 'tokB2' };
    try { return await handleCapture({ headers: { get: function (k) { return h[String(k).toLowerCase()] || ''; } }, url: 'https://game.example/capture' }, ENV, json); }
    catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
  }
  await capB({ code: fnvVenueCode('other'), first_name: 'Bo', known_keys: [BK2], mobile: '0499 111 222' });
  await capB({ code: fnvVenueCode('other'), first_name: 'Bo', known_keys: [BK2] });
  var bcap = DB.vp_captures[DB.vp_captures.length - 1];
  show('bingo phone at B: Different number, then the key only: never the number venue A was given', bcap && bcap.mobile === undefined && !sharedWith(DB.vp_known_players[0], OTHER, 'mobile') && DB.vp_captures.every(function (x) { return x.mobile !== '+61412333444'; }), JSON.stringify(DB.vp_captures));

  print('5b. THE FIRST-GAME NOTICE, ONCE PER PLAYER');
  world();
  s1 = await open();
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  show('a new phone: the notice, one constant with its version and the privacy link', jk.body.notice && jk.body.notice.version === 'vpn-1-19nov' && jk.body.notice.text === "By playing you agree to venueplay's terms and privacy policy. If you give a first name and mobile, venueplay keeps them so you are not asked again." && jk.body.notice.link === "venueplay's terms and privacy policy" && jk.body.notice.href === '/privacy', JSON.stringify(jk.body.notice));
  /* M2 (19 Nov 2026, INBOX 677): one box ships, so the notice never speaks of "a ticked box" or "that sender". The offers
     sentence is its own part (box), drawn by the phone ONLY when the offers tick is on the screen (tools/test-vp-known.js 5b). */
  show('...the offers sentence is its own part, for the phone to add only beside the offers tick', jk.body.notice.box === ' Tick the offers box and this venue can send you offers.' && jk.body.notice.text.indexOf('tick') < 0, JSON.stringify(jk.body.notice));
  show('...never the three-box words ("a ticked box", "that sender")', !/ticked box|that sender/i.test(jk.body.notice.text + jk.body.notice.box), JSON.stringify(jk.body.notice));
  show('...no em dash in it', (jk.body.notice.text + jk.body.notice.box).indexOf('\u2014') < 0);
  show('...the version fits the column (notice_version, 20 characters at most, migration 202)', jk.body.notice.version.length <= 20);
  j = await call(handleJoin, { code: s1.join_code, name: 'Alan', pid: pid(), first_name: 'Alan', mobile: '0412345678', notice_version: 'vpn-1-19nov' });
  var NK = j.body.known_key;
  show('the join that showed it records the version seen on the row', DB.vp_known_players[0].notice_version === 'vpn-1-19nov' && !!DB.vp_known_players[0].notice_at, JSON.stringify(DB.vp_known_players[0]));
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [NK] });
  show('the next game: no notice', jk.body.notice === null, JSON.stringify(jk.body.notice));
  var so2 = await open(OTHER);
  jk = await call(handleJoinKnown, { code: so2.join_code, keys: [NK] });
  show('...and not at another venue either', jk.body.notice === null, JSON.stringify(jk.body.notice));
  DB.vp_known_players[0].notice_version = 'vpn-3-16nov';   // saw the 16 Nov three-box words
  jk = await call(handleJoinKnown, { code: so2.join_code, keys: [NK] });
  show('a NEW notice version: shown again, once (a player who saw the 16 Nov words sees the 19 Nov ones)', jk.body.notice && jk.body.notice.version === 'vpn-1-19nov');
  await call(handleJoin, { code: so2.join_code, name: 'Alan', pid: pid(), known_keys: [NK], notice_version: 'vpn-3-16nov' });
  show('...a phone still on the old words does not record the new version as seen', DB.vp_known_players[0].notice_version === 'vpn-3-16nov');
  await call(handleJoin, { code: so2.join_code, name: 'Alan', pid: pid(), known_keys: [NK], notice_version: 'vpn-1-19nov' });
  show('...and recorded again when seen', DB.vp_known_players[0].notice_version === 'vpn-1-19nov');
  world(); s1 = await open();
  j = await call(handleJoin, { code: s1.join_code, name: 'Zed', pid: pid(), first_name: 'Zed', mobile: '0412000222' });
  show('a join that never showed the notice records no version (it is shown next time)', DB.vp_known_players[0] && !DB.vp_known_players[0].notice_version, JSON.stringify(DB.vp_known_players[0]));
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [j.body.known_key] });
  show('...so the next game shows it', !!jk.body.notice);

  print('6. BEFORE MIGRATION 202');
  world();
  MISSING = true;
  s1 = await open();
  j = await call(handleJoin, { code: s1.join_code, name: 'Old', pid: pid(), first_name: 'Olive', mobile: '0412111222', known_keys: ['a'.repeat(64)] });
  show('a join works exactly as today (seat, first name, mobile) and no key is handed out', j.status === 200 && !!j.body.token && !j.body.known_key && lastPlayer().first_name === 'Olive', JSON.stringify(j.body.known_key));
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: ['a'.repeat(64)] });
  show('/join/known says not known, no error', jk.status === 200 && jk.body.known === null, JSON.stringify(jk));
  MISSING = false;

  print('7. CONSENT: ONE BOX PER SENDER');
  world({ collect_first_name: true, collect_marketing_optin: true });
  s1 = await open();
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  var parties = (jk.body.consent && jk.body.consent.parties) || [];
  show('ON by default (no CONSENT_BLOCK), the owner opened the game: venueplay and the venue, no host box', jk.body.consent.mode === 'three' && parties.length === 2 && parties[0].party === 'venueplay' && parties[1].party === 'venue' && parties[1].name === 'The Royal', JSON.stringify(jk.body.consent));
  show('...each new box starts UNTICKED (ticked false), with the unticked wording version vpc-5-22nov', jk.body.consent.ticked === false && jk.body.consent.version === 'vpc-5-22nov' && parties.every(function (p) { return !('current' in p); }), JSON.stringify(jk.body.consent));
  ENV.CONSENT_PRETICK = 'yes';
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  show('CONSENT_PRETICK anything but exactly "on" (here "yes"): still unticked, vpc-5-22nov', jk.body.consent.ticked === false && jk.body.consent.version === 'vpc-5-22nov', JSON.stringify(jk.body.consent));
  var loose = [];
  for (var lv of ['ON', ' on', 'on ', 'on\n', 'On']) {
    ENV.CONSENT_PRETICK = lv;
    jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
    if (!(jk.body.consent.ticked === false && jk.body.consent.version === 'vpc-5-22nov')) loose.push(JSON.stringify(lv));
  }
  show('CONSENT_PRETICK must be EXACTLY "on": "ON", " on", "on ", "on\\n" and "On" all stay unticked, vpc-5-22nov', loose.length === 0, loose.join());
  var logs0 = LOGGED.length;
  delete ENV.CONSENT_PRETICK; ENV.CONSENT_BLOCK = 'off';
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  show('CONSENT_BLOCK "off" (a near miss) leaves the boxes on and says so in the Worker log', jk.body.consent.mode === 'three' && LOGGED.slice(logs0).some(function (l) { return l.indexOf('CONSENT_BLOCK: unknown value') >= 0; }), LOGGED.slice(logs0));
  delete ENV.CONSENT_BLOCK;
  ENV.CONSENT_PRETICK = 'on';
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  show('the ONE setting CONSENT_PRETICK "on" (only after the lawyer): ticked true, the pre-ticked version vpc-4-22nov', jk.body.consent.ticked === true && jk.body.consent.version === 'vpc-4-22nov', JSON.stringify(jk.body.consent));
  delete ENV.CONSENT_PRETICK;
  ENV.CONSENT_BLOCK = 'single';
  jk = await call(handleJoinKnown, { code: s1.join_code, keys: [] });
  show('the way back without a release: CONSENT_BLOCK "single" gives the one tick, as before', jk.body.consent && jk.body.consent.mode === 'single', JSON.stringify(jk.body.consent));
  delete ENV.CONSENT_BLOCK;
  close(s1);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000011', role: 'host' };
  var sh = await open();
  jk = await call(handleJoinKnown, { code: sh.join_code, keys: [] });
  parties = jk.body.consent.parties;
  show('a HOST with a brand card (switched on) opened it: a third box with the host\'s brand', parties.length === 3 && parties[2].party === 'host' && parties[2].name === 'Quiz Masters Co', JSON.stringify(parties));
  show('...and the host box never carries the login id to the phone', JSON.stringify(jk.body).indexOf('u-host') === -1);
  close(sh);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000033', role: 'host' };
  var sp = await open();
  jk = await call(handleJoinKnown, { code: sp.join_code, keys: [] });
  show('a staff host with no card switched on: no host box', jk.body.consent.parties.length === 2, JSON.stringify(jk.body.consent.parties));
  close(sp);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000011', role: 'host' };
  sh = await open();
  j = await call(handleJoin, { code: sh.join_code, name: 'Alan', pid: pid(), first_name: 'Alan', mobile: '0412345678', consent: { venueplay: true, venue: false, host: true } });
  KEY = j.body.known_key;
  var rows = DB.vp_player_consents;
  var by = function (pt) { return rows.filter(function (r) { return r.party === pt; })[0]; };
  show('three rows, one per box, each with its own answer', rows.length === 3 && by('venueplay').granted === true && by('venue').granted === false && by('host').granted === true, JSON.stringify(rows));
  show('...each with the UNTICKED wording version, the source game and the session', rows.every(function (r) { return r.wording_version === 'vpc-5-22nov' && r.source === 'trivia' && r.session_id === sh.id && r.venue_id === VENUE; }), JSON.stringify(rows));
  show('...the host box names the host login and the brand shown; the others carry no host', by('host').host_auth_user_id === 'u-host' && by('host').party_name === 'Quiz Masters Co' && by('venue').host_auth_user_id === null && by('venueplay').host_auth_user_id === null);
  show('...tied to the known row', rows.every(function (r) { return r.known_id === DB.vp_known_players[0].id; }));
  show('the venue box unticked: the venue\'s own marketing tick is NOT on the player row', lastPlayer().marketing_optin !== true, JSON.stringify(lastPlayer()));
  jk = await call(handleJoinKnown, { code: sh.join_code, keys: [KEY] });
  var cps = jk.body.consent.parties;
  show('a known phone sees every box with THAT sender\'s current answer (venueplay yes, the venue no, the host yes)', cps.length === 3 && cps[0].current === true && cps[1].current === false && cps[2].current === true && cps[2].name === 'Quiz Masters Co', JSON.stringify(jk.body.consent));
  show('...names and answers only, never the host login', JSON.stringify(jk.body.consent).indexOf('u-host') === -1);
  close(sh);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' };
  DB.vp_venue_staff.push({ id: '5a5a5a5a-0000-4000-8000-000000000022', venue_id: VENUE, role: 'host', auth_user_id: 'u-host2', hosted_by: { musical: true } });
  DB.vp_host_brands.push({ auth_user_id: 'u-host2', name: 'Bingo Belles' });
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000022', role: 'host' };
  var sh2 = await open(VENUE, 'musical_bingo');
  jk = await call(handleJoinKnown, { code: sh2.join_code, keys: [KEY] });
  cps = jk.body.consent.parties;
  show('a NEW host at the same venue: its box is fresh (no answer yet, so unticked), the others keep their answers', cps.length === 3 && cps[2].party === 'host' && cps[2].name === 'Bingo Belles' && !('current' in cps[2]) && cps[0].current === true && cps[1].current === false, JSON.stringify(jk.body.consent));
  var nOther = await open(OTHER);
  jk = await call(handleJoinKnown, { code: nOther.join_code, keys: [KEY] });
  cps = jk.body.consent.parties;
  show('a NEW venue: its box is fresh (a new sender), venueplay keeps its yes; venue A\'s no is never venue B\'s', cps[0].current === true && cps[1].name === 'The Other Pub' && !('current' in cps[1]), JSON.stringify(cps));
  close(nOther);
  var nBefore = DB.vp_player_consents.length;
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' };
  var sSame = await open();
  await call(handleJoin, { code: sSame.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], consent: { venueplay: true, venue: false } });
  show('the same answers again write nothing (one row per sender until it changes)', DB.vp_player_consents.length === nBefore, DB.vp_player_consents.length - nBefore);
  await call(handleJoin, { code: sSame.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], consent: { venueplay: true, venue: true } });
  show('a changed answer is a new row, the latest wins', DB.vp_player_consents.length === nBefore + 1 && DB.vp_player_consents[DB.vp_player_consents.length - 1].party === 'venue' && DB.vp_player_consents[DB.vp_player_consents.length - 1].granted === true);
  close(sSame);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000022', role: 'host' };
  close(sh2);
  STAFF = { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner' };
  s1 = await open();
  rows.length = 0;
  j = await call(handleJoin, { code: s1.join_code, name: 'Bo', pid: pid(), first_name: 'Bo', mobile: '0412555666', consent: { venueplay: false, venue: true, host: true } });
  show('the venue box ticked: the venue\'s marketing tick is on the player row, as the single tick always was', lastPlayer().marketing_optin === true && !!lastPlayer().marketing_optin_at && lastPlayer().consent_version === 'vpc-5-22nov', JSON.stringify(lastPlayer()));
  show('no host on this game: a host answer sent anyway is not kept', DB.vp_player_consents.length === 2 && !DB.vp_player_consents.some(function (r) { return r.party === 'host'; }), JSON.stringify(DB.vp_player_consents));
  DB.vp_venue_settings[0].collect_marketing_optin = false;
  j = await call(handleJoin, { code: s1.join_code, name: 'Cy', pid: pid(), first_name: 'Cy', mobile: '0412777888', consent: { venueplay: true, venue: true } });
  show('a venue not approved to collect the tick: its box is kept as a consent row, never as the venue\'s marketing tick', lastPlayer().marketing_optin !== true && DB.vp_player_consents.some(function (r) { return r.party === 'venue' && r.granted === true && r.player_id === lastPlayer().id; }), JSON.stringify(lastPlayer()));
  DB.vp_venue_settings[0].collect_marketing_optin = true;
  ENV.CONSENT_PRETICK = 'on';
  rows.length = 0;
  await call(handleJoin, { code: s1.join_code, name: 'Pe', pid: pid(), first_name: 'Pe', mobile: '0412000555', consent: { venueplay: true, venue: true } });
  show('with CONSENT_PRETICK "on" each row carries the PRE-TICKED version vpc-4-22nov (the record says what was shown)', rows.length === 2 && rows.every(function (r) { return r.wording_version === 'vpc-4-22nov'; }) && lastPlayer().consent_version === 'vpc-4-22nov', JSON.stringify(rows));
  delete ENV.CONSENT_PRETICK;
  rows.length = 0;
  await call(handleJoin, { code: s1.join_code, name: 'Ul', pid: pid(), first_name: 'Ul', mobile: '0412000444', consent: { venueplay: false, venue: false } });
  show('a new player who leaves every box unticked: one granted:false row per sender shown, the venue tick NOT on the player row', rows.length === 2 && rows.every(function (r) { return r.granted === false && r.wording_version === 'vpc-5-22nov'; }) && lastPlayer().marketing_optin !== true, JSON.stringify(rows));
  ENV.CONSENT_BLOCK = 'single';
  var n0 = DB.vp_player_consents.length;
  await call(handleJoin, { code: s1.join_code, name: 'Di', pid: pid(), first_name: 'Di', mobile: '0412000999', consent: { venueplay: true, venue: true } });
  show('switched back (CONSENT_BLOCK single): a consent object sent by a page is ignored, nothing written', DB.vp_player_consents.length === n0);
  delete ENV.CONSENT_BLOCK;

  print('8. THE DEMO KEEPS ITS OWN SCREEN');
  world();
  var dm = await call(handleCreateSession, { venue_id: VENUE, format: 'trivia', road: 'supabase', demo: true });
  var dcode = DB.vp_sessions.filter(function (x) { return x.id === dm.body.session_id; })[0].join_code;
  jk = await call(handleJoinKnown, { code: dcode, keys: [] });
  show('/join/known on a demo: not known, single', jk.body.known === null && jk.body.consent.mode === 'single', JSON.stringify(jk.body));
  j = await call(handleJoin, { code: dcode, name: 'Demo', pid: pid(), first_name: 'Demo', mobile: '0412000000', email: 'demo@example.com', marketing_optin: true });
  show('a demo join (ticked, with a mobile) makes no known row and hands out no key', lastPlayer().mobile && DB.vp_known_players.length === 0 && !j.body.known_key, JSON.stringify([lastPlayer(), j.body.known_key]));

  print('9. THE BINGO PHONE (POST /capture) BY THE SAME RULES');
  world();
  var VC = fnvVenueCode('royal');
  var sb = await open(VENUE, 'bingo');
  DB.vp_players.push({ id: 'bbbbbbbb-0000-4000-8000-000000000001', session_id: sb.id, token_hash: await sha256Hex('tokB'), display_name: 'Bo', kicked: false });
  async function cap(body, tok) {
    BODY = body; var h = { 'x-player-token': tok || '' };
    try { return await handleCapture({ headers: { get: function (k) { return h[String(k).toLowerCase()] || ''; } }, url: 'https://game.example/capture' }, ENV, json); }
    catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
  }
  var cr = await cap({ code: VC, first_name: 'Bo', mobile: '0412 333 444' }, 'tokB');
  var cc = DB.vp_captures[DB.vp_captures.length - 1];
  show('a venue that collects nothing: the bingo capture keeps the first name and mobile (+614...)', cr.body.stored === true && cc && cc.first_name === 'Bo' && cc.mobile === '+61412333444', JSON.stringify(cc));
  var BK = cr.body.known_key;
  show('...and hands the phone a key, with one known row begun at this venue', /^[0-9a-f]{64}$/.test(BK || '') && DB.vp_known_players.length === 1 && DB.vp_known_players[0].first_venue_id === VENUE, JSON.stringify(cr.body));
  cr = await cap({ code: VC, first_name: 'Bo', known_keys: [BK] }, 'tokB');
  cc = DB.vp_captures[DB.vp_captures.length - 1];
  show('next time the key alone fills the mobile, server side; no new row, no new key', cc.mobile === '+61412333444' && DB.vp_known_players.length === 1 && !cr.body.known_key, JSON.stringify(cr.body));
  await cap({ code: VC, first_name: 'Bo', known_keys: [BK], consent: { venueplay: true, venue: true } }, 'tokB');
  await cap({ code: VC, first_name: 'Bo', known_keys: [BK], consent: { venueplay: true, venue: true } }, 'tokB');
  var bc = DB.vp_player_consents;
  show('three mode: one row per box, source bingo, the session from the token; sent twice the same night, kept once', bc.length === 2 && bc.every(function (r) { return r.source === 'bingo' && r.session_id === sb.id && r.known_id === DB.vp_known_players[0].id; }), JSON.stringify(bc));
  
  print('10. NOBODY ELSE READS IT: no host route, no venue page (Dean 16 Nov 2026: hosts see counts only, from their own nights)');
  /* every place the shipped Worker names the two tables, by the function it sits in */
  function where(table) {
    var out = [], re = new RegExp("'" + table + "'", 'g'), m;
    while ((m = re.exec(SRC))) {
      var head = SRC.lastIndexOf('\nasync function ', m.index), h2 = SRC.lastIndexOf('\nfunction ', m.index), at = Math.max(head, h2);
      var nm = /function\s+([A-Za-z0-9_]+)/.exec(SRC.slice(at, at + 80));
      out.push(nm ? nm[1] : '?');
    }
    return out.filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
  }
  var kw = where('vp_known_players'), cw = where('vp_player_consents');
  show('vp_known_players is read and written ONLY by knownFor and knownAtJoin (no host route, no export, no report)', kw.join() === 'knownAtJoin,knownFor', kw);
  show('vp_player_consents ONLY by consentParties, writeConsents and the purge', cw.join() === 'consentParties,purgeKnownPlayers,writeConsents', cw);
  var sites = readFile('venueplay/app/vp-known.js') + readFile('venueplay/app/hq.html') + readFile('venueplay/app/billing.html') + readFile('venueplay/app/index.html');
  show('no page reads either table (the phone module, HQ, the account page, the bingo console)', sites.indexOf('vp_known_players') < 0 && sites.indexOf('vp_player_consents') < 0);

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error('known phone: ' + bad + ' failed');
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); bad++; print('FAILED'); });
drainMicrotasks();
