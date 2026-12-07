/* DELETE A PLAYER ON REQUEST: THEIR PROFILE AND THEIR NAME ON EVERY VENUE LIST (Jobs sheet row 624; Dean YES 27 Nov 2026,
   INBOX 923; migration 253; builds/row-624-5dec.md).
   POST /admin/player-delete RUN through the REAL API Worker (tools/rig-billing-worker.js, its real vpaRequireAdmin,
   vpaFindPerson and venue email), with migration 253's two functions modelled here on the rig's tables, with the
   database rules that matter (vp_captures.marketing_optin NOT NULL, a raise rolls the whole call back).

     1. who: HQ owner only; accounts, staff, support, a venue login and no login are refused, nothing asked or written
     2. refusals before any write: no step, a bad reason, not a mobile, a confirm with no or a bad token
     3. the look (preview) writes nothing, answers counts, venues, what is kept, a token, and never the number
     4. the delete needs the preview's token: anything changed since, or a game on now, is refused, nothing changed
     5. the delete: profile gone, every venue player and sign-up row blanked (rows kept, name Player), drawn raffle
        entrants gone, open raffle, members list and winner names kept, Coaster contact gone and its score renamed,
        a person one digit away untouched, the venue that downloaded is emailed once
     6. all or nothing: a read back that finds something left undoes it all; a lost answer is "could not confirm"
     7. twice is safe: the second look finds nothing and a second delete changes nothing
     8. the audit rows hold no number, no last digits, no name, no email, no venue
     9. venue lists show no trace: HQ's own Find (player-find) by her mobile and her email finds nothing afterwards
    10. migration 253 as text: grants, definer, pinned search_path, refusals before the first write, read back before
        the record, the venue blank and the same nine-digit match as HQ's Find
    10b. the old opt-in list (Dean 7 Dec 2026 "Delete them too"): her rows deleted (mobile or player link), a row that
        shares only her email kept and counted, another person's rows untouched, the look counts only, twice is a no-op
    11. the HQ card (venueplay/app/vp-player-delete-hq.js) on a fake page: owner only, look first, a delete only
        after a look and a second tap a second later, a changed number throws the look away, honest answers

   Run from the repo root:  jsc venueplay-backend/worker/player-delete.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 600) : '')); } }
function section(t) { print(''); print(t); }

load('tools/rig-billing-worker.js');
var NOW = Date.parse('2026-12-15T02:00:00Z');
Date.now = function () { return NOW; };
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
var LOGGED = [];
console = { log: function () { LOGGED.push([].join.call(arguments, ' ')); }, warn: function () { LOGGED.push([].join.call(arguments, ' ')); }, error: function () { LOGGED.push([].join.call(arguments, ' ')); } };

/* ---------- MIGRATION 253, MODELLED ON THE RIG'S TABLES ---------- */
var MIG = true, RPCS = [], BREAK = {}, HITS = {};
/* THE BLANK, ONE LIST PER TABLE (review M1): the model below blanks with these, section 5 reads every column back, and
   section 10 requires migration 253's two column lists to be exactly these names with these values. */
var PLAYER_BLANK = { first_name: null, last_name: null, email: null, mobile: null, postcode: null, marketing_optin: false, marketing_optin_at: null,
  display_name: 'Player', ip_hash: null, device_id: null, device_hint: null, date_of_birth: null, member_id: null, known_id: null };
var CAPTURE_BLANK = { first_name: null, last_name: null, email: null, mobile: null, postcode: null, marketing_optin: false, marketing_optin_at: null,
  source_ip_hash: null, date_of_birth: null, member_id: null, known_id: null };
function T(n) { return tbl(n); }
function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function fp(list) {   // the model's fingerprint: 32 hex from the sorted ids (the real one is md5)
  var s = list.slice().sort().join(','), h = [0x811c9dc5, 0x01000193, 0x2545f491, 0x9e3779b9];
  for (var i = 0; i < s.length; i++) for (var j = 0; j < 4; j++) { h[j] ^= s.charCodeAt(i) + j; h[j] = Math.imul(h[j], 16777619 + j * 2) >>> 0; }
  return h.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
}
function ids(rows) { return rows.map(function (r) { return r.id; }); }
function scan(mobile) {
  var tail = mobile.slice(3);
  var holds = function (m) { var d = digits(m); return [tail, '0' + tail, '61' + tail, '610' + tail, '0061' + tail, '001161' + tail].indexOf(d) >= 0; };   // 253's au_rule
  var k = ids(T('vp_known_players').filter(function (r) { return r.mobile === mobile; }));
  var inK = function (x) { return x != null && k.indexOf(x) >= 0; };
  var con = ids(T('vp_player_consents').filter(function (r) { return inK(r.known_id); }));
  var chg = ids(T('vp_number_changes').filter(function (r) { return inK(r.known_id) || r.new_mobile === mobile; }));
  var ccRows = T('vp_coaster_contacts').filter(function (r) { return r.mobile === mobile; }), cc = ids(ccRows);
  var cp = ids(T('vp_coaster_plays').filter(function (p) { return p.first_name !== 'Player' && ccRows.some(function (c) { return c.play_id === p.id; }); }));
  var pl = T('vp_players').filter(function (r) { return holds(r.mobile) || inK(r.known_id); });
  var cap = T('vp_captures').filter(function (r) { return holds(r.mobile) || inK(r.known_id); });
  var sess = function (id) { return T('vp_sessions').filter(function (s) { return s.id === id; })[0] || {}; };
  var inPlay = pl.filter(function (r) { var s = sess(r.session_id); return ['lobby', 'running', 'paused'].indexOf(s.status) >= 0 &&
    Date.parse(s.started_at || s.opened_at || s.created_at) > NOW - 12 * 3600000; }).length;
  var allRe = T('vp_purchase_raffle_entrants').filter(function (e) { return e.phone === mobile; });
  var raffle = function (id) { return T('vp_purchase_raffles').filter(function (r) { return r.id === id; })[0] || {}; };
  var re = allRe.filter(function (e) { return ['drawn', 'archived'].indexOf(raffle(e.raffle_id).status) >= 0; });
  var mem = T('vp_members').filter(function (m) { return m.mobile === mobile; });
  var wins = T('vp_purchase_raffle_draws').filter(function (d) { return d.winner_name && ids(allRe).indexOf(d.entrant_id) >= 0; }).length +
    T('vp_member_draw_results').filter(function (d) { return d.winner_name && ids(mem).indexOf(d.member_id) >= 0; }).length;
  var own = ids(pl).concat(k);
  var opt = T('vp_marketing_optins').filter(function (r) { return holds(r.mobile) || (r.player_id != null && own.indexOf(r.player_id) >= 0); });   // NEVER email
  var mail = T('vp_known_players').filter(function (r) { return inK(r.id); }).concat(pl, cap)
    .map(function (r) { return String(r.email == null ? '' : r.email).trim().toLowerCase(); }).filter(Boolean);
  var shared = T('vp_marketing_optins').filter(function (r) { return opt.indexOf(r) < 0 && r.email && mail.indexOf(String(r.email).trim().toLowerCase()) >= 0; }).length;
  var by = {};
  var add = function (vid, key) { if (!vid) return; (by[vid] = by[vid] || { venue_id: vid, players: 0, signups: 0, raffles: 0, raffles_open: 0, members: 0 })[key]++; };
  pl.forEach(function (r) { add(sess(r.session_id).venue_id, 'players'); });
  cap.forEach(function (r) { add(r.venue_id, 'signups'); });
  re.forEach(function (e) { add(e.venue_id, 'raffles'); });
  allRe.filter(function (e) { return re.indexOf(e) < 0; }).forEach(function (e) { add(e.venue_id, 'raffles_open'); });
  mem.forEach(function (m) { add((T('vp_member_rosters').filter(function (r) { return r.id === m.roster_id; })[0] || {}).venue_id, 'members'); });
  var venues = Object.keys(by).map(function (vid) { var v = T('vp_venues').filter(function (x) { return x.id === vid; })[0]; return Object.assign({ venue: v ? v.name : '' }, by[vid]); });
  return { known: k, consents: con, changes: chg, contacts: cc, plays: cp, players: ids(pl), captures: ids(cap), raffle_closed: ids(re),
    in_play: inPlay, raffles_open: allRe.length - re.length, members: mem.length, winner_names: wins, optins: ids(opt), old_optins_shared: shared, venues: venues,
    fingerprint: fp([].concat(k.map(function (x) { return 'k' + x; }), con.map(function (x) { return 'n' + x; }), chg.map(function (x) { return 'h' + x; }),
      cc.map(function (x) { return 'x' + x; }), cp.map(function (x) { return 'y' + x; }), ids(pl).map(function (x) { return 'p' + x; }),
      ids(cap).map(function (x) { return 'c' + x; }), ids(re).map(function (x) { return 'r' + x; }), ids(opt).map(function (x) { return 'o' + x; }))) };
}
function counts(sc) {
  return { profiles: sc.known.length, consents: sc.consents.length, number_changes: sc.changes.length, coaster_contacts: sc.contacts.length,
    coaster_plays: sc.plays.length, players: sc.players.length, signups: sc.captures.length, raffle_entrants: sc.raffle_closed.length,
    in_play: sc.in_play, raffles_open: sc.raffles_open, members: sc.members, winner_names: sc.winner_names, old_optins: sc.optins.length, old_optins_shared: sc.old_optins_shared,
    venues: sc.venues, fingerprint: sc.fingerprint };
}
function patch(t, list, o) { T(t).forEach(function (r) { if (list.indexOf(r.id) >= 0) for (var k in o) {
  if (t === 'vp_captures' && k === 'marketing_optin' && o[k] === null) throw new Error('null value in column "marketing_optin" violates not-null constraint');
  r[k] = o[k]; } }); }
function drop(t, list) { DB[t] = T(t).filter(function (r) { return list.indexOf(r.id) < 0; }); }
function rpcDelete(a) {
  if (!/^\+614[0-9]{8}$/.test(String(a.p_mobile || ''))) return { ok: false, why: 'bad_mobile' };
  if (['player_request', 'carer_request', 'legal_request', 'test'].indexOf(a.p_reason) < 0) return { ok: false, why: 'bad_reason' };
  if (!/^[0-9a-f]{32}$/.test(String(a.p_fingerprint || ''))) return { ok: false, why: 'no_preview' };
  var sc = scan(a.p_mobile);
  if (sc.in_play > 0) return { ok: false, why: 'in_play' };
  if (sc.fingerprint !== a.p_fingerprint) return { ok: false, why: 'changed' };
  var c = counts(sc), before = JSON.stringify(DB);
  try {
    patch('vp_players', sc.players, PLAYER_BLANK);
    patch('vp_captures', sc.captures, Object.assign({}, CAPTURE_BLANK, BREAK.captureNull ? { marketing_optin: null } : {}));
    drop('vp_purchase_raffle_entrants', sc.raffle_closed);
    T('vp_purchase_raffle_draws').forEach(function (d) { if (sc.raffle_closed.indexOf(d.entrant_id) >= 0) d.entrant_id = null; });
    if (!BREAK.optKeep) drop('vp_marketing_optins', sc.optins);
    patch('vp_coaster_plays', sc.plays, { first_name: 'Player' });
    drop('vp_coaster_contacts', sc.contacts);
    drop('vp_number_changes', sc.changes); drop('vp_player_consents', sc.consents); drop('vp_known_players', sc.known);
    var back = scan(a.p_mobile);
    var left = back.known.length + back.consents.length + back.changes.length + back.contacts.length + back.plays.length + back.players.length + back.captures.length + back.raffle_closed.length + back.optins.length;
    if (BREAK.readback) left++;
    if (left > 0) throw new Error('VP_PLAYER_DELETE_READBACK: ' + left + ' row(s) still hold the number after the delete, so nothing was changed.');
    var id = '53000000-0000-4000-8000-' + ('000000000000' + (T('vp_profile_deletions').length + 1)).slice(-12);
    T('vp_profile_deletions').push({ id: id, reason: a.p_reason, actor_admin: a.p_actor_admin, actor_label: a.p_actor_label, profiles: c.profiles,
      consents: c.consents, number_changes: c.number_changes, coaster_contacts: c.coaster_contacts, players_blanked: c.players, signups_blanked: c.signups,
      raffle_entrants_deleted: c.raffle_entrants, coaster_plays_blanked: c.coaster_plays, venues_touched: c.venues.length,
      optins_deleted: c.old_optins, optins_shared_kept: c.old_optins_shared });
    var out = Object.assign({ ok: true, id: id }, c); delete out.fingerprint; return out;
  } catch (e) { DB = JSON.parse(before); return { raise: String(e.message) }; }
}
var rigFetch = globalThis.fetch;
function RS(status, body, badJson) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status,
  json: function () { return badJson ? Promise.reject(new SyntaxError('bad')) : Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), m = /\/rest\/v1\/rpc\/(vp_player_delete(?:_preview)?)$/.exec(u);
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(u)) {   // the durable limiter: one count per key per world
    var h = JSON.parse(opts.body); HITS[h.p_key] = (HITS[h.p_key] || 0) + 1; return RS(200, HITS[h.p_key] <= h.p_limit);
  }
  if (!m) return rigFetch(url, opts);
  var a = JSON.parse(opts.body); RPCS.push({ fn: m[1], args: a });
  if (!MIG) return RS(404, { code: 'PGRST202', message: 'Could not find the function' });
  if (m[1] === 'vp_player_delete_preview') {
    if (!/^\+614[0-9]{8}$/.test(String(a.p_mobile || ''))) return RS(200, { ok: false, why: 'bad_mobile' });
    return RS(200, Object.assign({ ok: true }, counts(scan(a.p_mobile))));
  }
  if (BREAK.throwBefore) return Promise.reject(new Error('network down'));
  var out = rpcDelete(a);
  if (BREAK.throwAfter) return Promise.reject(new Error('connection reset after commit'));
  if (BREAK.gateway) return RS(504, 'gateway timeout');
  if (BREAK.badJson) return RS(200, null, true);
  if (out.raise) return RS(400, { code: 'P0001', message: out.raise });
  return RS(200, out);
};

/* ---------- THE WORLD ---------- */
function U(n) { return '62400000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), ACCTS = U(2), STAFF = U(3), SUPPORT = U(4), VENUELOGIN = U(5);
var VR = U(101), VA = U(102), VC = U(103), F1 = U(201), F2 = U(202), F3 = U(203);
var K1 = U(301), K2 = U(302), KOTHER = U(303);
var NUM = '0412 345 678', E164 = '+61412345678', EMAIL = 'margaret@example.com.au';
function world() {
  DB = {}; sent.length = 0; RPCS = []; BREAK = {}; HITS = {}; FAIL = {}; MIG = true; LOGGED = [];
  DB.vp_platform_admins = [{ auth_user_id: OWNER, label: 'Dean', role: 'owner' }, { auth_user_id: ACCTS, label: 'Accounts', role: 'accounts' },
    { auth_user_id: STAFF, label: 'Helper', role: 'staff' }, { auth_user_id: SUPPORT, label: 'Desk', role: 'support' }];
  DB.venueplay_founding = [{ id: F1, contact_email: 'owner@royal.com.au', contact_name: 'Sam Smith' }, { id: F2, contact_email: 'boss@anchor.com.au', contact_name: 'Kim' }, { id: F3, contact_email: 'me@crown.com.au', contact_name: 'Lee' }];
  DB.vp_venues = [{ id: VR, name: 'The Royal', founding_id: F1 }, { id: VA, name: 'The Anchor', founding_id: F2 }, { id: VC, name: 'The Crown', founding_id: F3 }];
  DB.vp_sessions = [{ id: 's1', venue_id: VR, status: 'finished', started_at: '2026-12-01T09:00:00Z' }, { id: 's2', venue_id: VA, status: 'finished', started_at: '2026-12-02T09:00:00Z' },
    { id: 's3', venue_id: VC, status: 'running', opened_at: '2026-12-10T09:00:00Z' },                       // left open five days ago: not a game on now
    { id: 's4', venue_id: VA, status: 'running', started_at: '2026-12-15T01:00:00Z' }];                    // on now
  DB.vp_known_players = [{ id: K1, first_name: 'Margaret', last_name: 'Jones', email: EMAIL, mobile: E164, postcode: '2000' },
    { id: KOTHER, first_name: 'Meg', last_name: 'Other', email: 'meg@example.com.au', mobile: '+61412345679', postcode: '2000' }];
  DB.vp_player_consents = [{ id: 'pc1', known_id: K1, venue_id: VR, party: 'venueplay' }, { id: 'pc2', known_id: K1, venue_id: VA, party: 'venue' }, { id: 'pc9', known_id: KOTHER, venue_id: VR, party: 'venue' }];
  DB.vp_number_changes = [{ id: 'nc1', known_id: K1, new_mobile: '+61499999999' }, { id: 'nc2', known_id: KOTHER, new_mobile: E164 }, { id: 'nc9', known_id: KOTHER, new_mobile: '+61488888888' }];
  DB.vp_players = [
    { id: 'p1', session_id: 's1', display_name: 'Marg', first_name: 'Margaret', last_name: 'Jones', email: EMAIL, mobile: '0412 345 678', postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', device_id: 'dev1', known_id: K1 },
    { id: 'p2', session_id: 's2', display_name: 'Marg J', first_name: 'Margaret', last_name: 'Jones', email: EMAIL, mobile: null, postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', known_id: K1 },
    { id: 'p3', session_id: 's3', display_name: 'Margaret', first_name: 'Margaret', mobile: '+61 412 345 678', marketing_optin: false },
    { id: 'p9', session_id: 's1', display_name: 'Meg', first_name: 'Meg', last_name: 'Other', email: 'meg@example.com.au', mobile: '0412 345 679', postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', known_id: KOTHER }];
  DB.vp_trivia_answers = [{ id: 'ta1', player_id: 'p1', points_awarded: 900 }, { id: 'ta2', player_id: 'p2', points_awarded: 450 }];
  DB.vp_captures = [{ id: 'c1', venue_id: VC, first_name: 'Margaret', last_name: 'Jones', email: EMAIL, mobile: '61412345678', postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z' },
    { id: 'c9', venue_id: VC, first_name: 'Meg', last_name: 'Other', email: 'meg@example.com.au', mobile: '0412345679', postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z' }];
  DB.vp_purchase_raffles = [{ id: 'r1', venue_id: VR, status: 'drawn' }, { id: 'r2', venue_id: VA, status: 'open' }];
  DB.vp_purchase_raffle_entrants = [{ id: 'e1', raffle_id: 'r1', venue_id: VR, phone: E164, first_name: 'Margaret', last_name: 'Jones', email: EMAIL },
    { id: 'e2', raffle_id: 'r2', venue_id: VA, phone: E164, first_name: 'Margaret', last_name: 'Jones', email: EMAIL },
    { id: 'e9', raffle_id: 'r1', venue_id: VR, phone: '+61412345679', first_name: 'Meg', last_name: 'Other' }];
  DB.vp_purchase_raffle_draws = [{ id: 'd1', raffle_id: 'r1', entrant_id: 'e1', winner_name: 'Margaret J', phone_last3: '678' }];
  DB.vp_member_rosters = [{ id: 'ro1', venue_id: VR }];
  DB.vp_members = [{ id: 'm1', roster_id: 'ro1', member_number: '1001', first_name: 'Margaret', last_name: 'Jones', mobile: E164 }];
  DB.vp_member_draw_results = [];
  DB.vp_coaster_plays = [{ id: 'cp1', first_name: 'Marg', points: 70 }, { id: 'cp9', first_name: 'Meg', points: 40 }];
  DB.vp_coaster_contacts = [{ id: 'cc1', play_id: 'cp1', first_name: 'Marg', mobile: E164 }, { id: 'cc9', play_id: 'cp9', first_name: 'Meg', mobile: '+61412345679' }];
  DB.vp_admin_audit = [{ id: 'a1', action: 'optin_exported', target: 'account:' + F1, created_at: '2026-09-01T09:00:00Z' },     // The Royal downloaded AFTER she opted in
                       { id: 'a2', action: 'optin_exported', target: 'account:' + F2, created_at: '2026-08-01T09:00:00Z' }];    // The Anchor BEFORE
  /* The old opt-in list (no repo migration; COLUMNS-BASELINE: id, venue_id, player_id, name, email, mobile, consent_at, ...). */
  DB.vp_marketing_optins = [
    { id: 'o1', venue_id: VR, player_id: null, name: 'Margaret Jones', email: EMAIL, mobile: '0412 345 678' },          // hers: her mobile
    { id: 'o2', venue_id: VA, player_id: 'p2', name: 'Marg', email: null, mobile: null },                               // hers: her player row
    { id: 'o3', venue_id: VC, player_id: null, name: 'Tom Jones', email: ' Margaret@Example.com.au ', mobile: '0412 999 111' },   // SHARED email, his mobile
    { id: 'o4', venue_id: VR, player_id: null, name: 'M Jones', email: EMAIL, mobile: null },                           // email only: cannot tell whose
    { id: 'o9', venue_id: VR, player_id: 'p9', name: 'Meg Other', email: 'meg@example.com.au', mobile: '0412 345 679' }]; // Meg, one digit away
  DB.vp_profile_deletions = [];
}
function AREQ(who, body) { return { method: 'POST', text: function () { return Promise.resolve(JSON.stringify(body)); },
  headers: { get: function (k) { return /^authorization$/i.test(k) && who ? 'Bearer ' + who : ''; } } }; }
async function call(who, body) { return vpaHandlePlayerDelete(AREQ(who, body), ENV, J); }
function look(extra) { return call(OWNER, Object.assign({ step: 'preview', phone: NUM, reason: 'player_request' }, extra || {})); }
function snap() { var d = JSON.parse(JSON.stringify(DB)); delete d.vp_admin_audit; return JSON.stringify(d); }
function row(t, id) { return T(t).filter(function (r) { return r.id === id; })[0]; }
function named(r) { return !!(r && (r.email || r.mobile || r.first_name || r.last_name || r.postcode)); }
function leaks(x) { var s = JSON.stringify(x); return /412\s*345\s*678|412345678|margaret@|Margaret|Jones|\b678\b/.test(s); }
function personalWrites() { return RPCS.filter(function (r) { return r.fn === 'vp_player_delete'; }).length; }

(async function () {
  section('1. WHO MAY USE IT');
  world(); var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the Worker routes POST /admin/player-delete to the handler',
    /path === '\/admin\/player-delete'[^\n]*return await vpaHandlePlayerDelete\(request, env, json\)/.test(src));
  var who = [['', 'no login', 401], [VENUELOGIN, 'a venue login', 403], [ACCTS, 'HQ accounts', 403], [STAFF, 'HQ staff', 403], [SUPPORT, 'HQ support', 403]];
  for (var i = 0; i < who.length; i++) {
    world(); var before = snap();
    var rr = await call(who[i][0], { step: 'preview', phone: NUM, reason: 'player_request' });
    var rc = await call(who[i][0], { step: 'confirm', phone: NUM, reason: 'player_request', token: 'a'.repeat(32) });
    check(who[i][1] + ': refused (' + who[i][2] + ') for a look and a delete; the database is never asked and nothing changes',
      rr.status === who[i][2] && rc.status === who[i][2] && RPCS.length === 0 && snap() === before && T('vp_admin_audit').length === 2, [rr, rc, RPCS.length]);
  }

  section('2. REFUSALS BEFORE ANY WRITE');
  var refusals = [
    [{ phone: NUM, reason: 'player_request' }, 'no step'],
    [{ step: 'delete', phone: NUM, reason: 'player_request' }, 'a step that is not preview or confirm'],
    [{ step: 'preview', phone: NUM, reason: 'because' }, 'a reason not on the list'],
    [{ step: 'preview', phone: NUM }, 'no reason'],
    [{ step: 'preview', phone: '07 5228 3667', reason: 'player_request' }, 'a landline'],
    [{ step: 'preview', phone: '0412 345 67', reason: 'player_request' }, 'nine digits'],
    [{ step: 'preview', phone: '+64212345678', reason: 'player_request' }, 'a New Zealand number'],
    [{ step: 'confirm', phone: NUM, reason: 'player_request' }, 'a delete with no token'],
    [{ step: 'confirm', phone: NUM, reason: 'player_request', token: 'not-a-token' }, 'a delete with a token that is not one']];
  for (var j = 0; j < refusals.length; j++) {
    world(); var b0 = snap();
    var rf = await call(OWNER, refusals[j][0]);
    check(refusals[j][1] + ': 400 "Nothing was changed", the database never asked, nothing written',
      rf.status === 400 && /Nothing was changed/.test(rf.body.error) && RPCS.length === 0 && snap() === b0 && T('vp_admin_audit').length === 2, [rf, RPCS]);
  }
  world(); MIG = false; var b1 = snap();
  var ns = await look();
  check('before migration 253 runs: "not set up yet", nothing changed', ns.status === 503 && /not set up yet/.test(ns.body.error) && /Nothing was changed/.test(ns.body.error) && snap() === b1, ns);
  world(); var spaced = [['0412-345-678', 'hyphens'], ['+61 412 345 678', '+61 and spaces'], ['61412345678', '61 with no plus'], ['412345678', 'no leading 0']];
  RPCS = [];
  for (var s2 = 0; s2 < spaced.length; s2++) await look({ phone: spaced[s2][0] });
  check('the number typed four other ways reaches the database as ' + E164 + ' each time (the join screen\'s reading)',
    RPCS.length === 4 && RPCS.every(function (r) { return r.args.p_mobile === E164; }), RPCS);

  section('3. THE LOOK WRITES NOTHING');
  world(); var b2 = snap();
  var pv = await look();
  var pvb = pv.body, venues = {}; (pvb.venues || []).forEach(function (v) { venues[v.venue] = v; });
  check('a look writes nothing at all (no row changed, no audit, no email) and calls only the read-only function',
    snap() === b2 && T('vp_admin_audit').length === 2 && sent.length === 0 && RPCS.length === 1 && RPCS[0].fn === 'vp_player_delete_preview', [RPCS, sent.length]);
  check('it answers what goes: 1 profile, 2 consents, 2 number changes (hers and one TO her number), 1 Coaster contact and score, 3 player rows, 1 sign-up, 1 drawn raffle entry',
    pv.status === 200 && pvb.step === 'preview' && pvb.found === true && pvb.profiles === 1 && pvb.consents === 2 && pvb.number_changes === 2 && pvb.coaster_contacts === 1 &&
    pvb.coaster_plays === 1 && pvb.players === 3 && pvb.signups === 1 && pvb.raffle_entrants === 1, pvb);
  check('per venue, by name: The Royal (player row, raffle entry, a members list row kept), The Anchor (player row, an open raffle entry kept), The Crown (player row, sign-up)',
    venues['The Royal'] && venues['The Royal'].players === 1 && venues['The Royal'].raffles === 1 && venues['The Royal'].members === 1 &&
    venues['The Anchor'] && venues['The Anchor'].players === 1 && venues['The Anchor'].raffles_open === 1 &&
    venues['The Crown'] && venues['The Crown'].players === 1 && venues['The Crown'].signups === 1, pvb.venues);
  check('it says which venue downloaded its list since she opted in (The Royal only), so HQ knows who will be emailed',
    venues['The Royal'].downloaded === true && venues['The Anchor'].downloaded === false && venues['The Crown'].downloaded === false, pvb.venues);
  check('it says what is kept and why, in plain words: the open raffle, the club\'s members list, the winner name, the help desk ticket',
    /still open/.test(pvb.kept.join(' ')) && /members list/.test(pvb.kept.join(' ')) && /winner name/.test(pvb.kept.join(' ')) && /help desk ticket/.test(pvb.kept.join(' ')) &&
    pvb.kept.join(' ').indexOf('\u2014') < 0, pvb.kept);
  check('it hands back a 32-letter token and can_delete true (no game on now for her)', /^[0-9a-f]{32}$/.test(pvb.token) && pvb.can_delete === true, pvb);
  check('the number, her name and email are not in the answer', !leaks(pvb), pvb);

  section('4. THE DELETE NEEDS THE LOOK');
  world(); var tok = (await look()).body.token;
  T('vp_captures').push({ id: 'c2', venue_id: VR, first_name: 'Margaret', email: EMAIL, mobile: E164, marketing_optin: true, marketing_optin_at: '2026-12-14T10:00:00Z' });
  var b3 = snap(); RPCS = [];
  var ch = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: tok });
  check('a new sign-up after the look: the delete is refused (409 "Look them up again"), nothing changed, no email, no audit',
    ch.status === 409 && ch.body.code === 'changed' && /Look them up again/.test(ch.body.error) && /Nothing was changed/.test(ch.body.error) && snap() === b3 && sent.length === 0 && T('vp_admin_audit').length === 2, ch);
  world(); T('vp_players').push({ id: 'p4', session_id: 's4', display_name: 'Marg', first_name: 'Margaret', mobile: E164, marketing_optin: false });
  var ip = await look();
  check('in a game that is on now: the look says can_delete false and gives no way to delete', ip.body.in_play === 1 && ip.body.can_delete === false, ip.body);
  var b4 = snap();
  var ipc = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: ip.body.token });
  check('...and a delete sent anyway is refused (409 in_play), nothing changed', ipc.status === 409 && ipc.body.code === 'in_play' && /Nothing was changed/.test(ipc.body.error) && snap() === b4, ipc);
  check('a game left "running" five days ago is not a game on now (The Crown\'s row is deletable)', (await look()).body.in_play === 1 && row('vp_sessions', 's3').status === 'running');

  section('5. THE DELETE');
  world(); var t5 = (await look()).body.token; RPCS = [];
  var dl = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: t5 });
  var db = dl.body;
  check('done: one call to vp_player_delete with the number, the reason, the token and the owner', dl.status === 200 && db.ok === true && db.step === 'done' &&
    RPCS.length === 1 && RPCS[0].args.p_mobile === E164 && RPCS[0].args.p_reason === 'player_request' && RPCS[0].args.p_fingerprint === t5 && RPCS[0].args.p_actor_admin === OWNER, [dl.status, RPCS]);
  check('the venueplay profile, its consents and number changes (incl. the one TO her number) are gone; Meg\'s stay',
    !row('vp_known_players', K1) && !row('vp_player_consents', 'pc1') && !row('vp_player_consents', 'pc2') && !row('vp_number_changes', 'nc1') && !row('vp_number_changes', 'nc2') &&
    row('vp_known_players', KOTHER) && row('vp_player_consents', 'pc9') && row('vp_number_changes', 'nc9'));
  check('every venue player row of hers is BLANKED, not deleted: no name, email, mobile, postcode, opt-in or device, shown as Player',
    ['p1', 'p2', 'p3'].every(function (id) { var r = row('vp_players', id); return r && !named(r) && r.display_name === 'Player' && r.marketing_optin === false && r.device_id == null && r.known_id == null; }) &&
    T('vp_players').length === 4, ['p1', 'p2', 'p3'].map(function (id) { return row('vp_players', id); }));
  check('her scores stay (the leaderboard shows Player with the same points); the night\'s head count is unchanged',
    T('vp_trivia_answers').length === 2 && row('vp_trivia_answers', 'ta1').player_id === 'p1' && row('vp_players', 'p1').display_name === 'Player');
  check('the venue sign-up row is blanked (row kept, opt-in false: the column is NOT NULL)', row('vp_captures', 'c1') && !named(row('vp_captures', 'c1')) && row('vp_captures', 'c1').marketing_optin === false, row('vp_captures', 'c1'));
  check('read back, every column of the blank on every row of hers: null, display_name Player, opt-in false (review M1)',
    ['p1', 'p2', 'p3'].every(function (id) { var r = row('vp_players', id); return Object.keys(PLAYER_BLANK).every(function (k) { return r[k] === PLAYER_BLANK[k]; }); }) &&
    Object.keys(CAPTURE_BLANK).every(function (k) { return row('vp_captures', 'c1')[k] === CAPTURE_BLANK[k]; }), [row('vp_players', 'p1'), row('vp_captures', 'c1')]);
  check('the drawn raffle entry is deleted; the OPEN raffle entry, the members list row and the draw\'s winner name are kept',
    !row('vp_purchase_raffle_entrants', 'e1') && row('vp_purchase_raffle_entrants', 'e2') && row('vp_members', 'm1').first_name === 'Margaret' && row('vp_purchase_raffle_draws', 'd1').winner_name === 'Margaret J');
  check('Coaster Trivia: her contact is deleted and her score renamed Player with its points; Meg\'s untouched',
    !row('vp_coaster_contacts', 'cc1') && row('vp_coaster_plays', 'cp1').first_name === 'Player' && row('vp_coaster_plays', 'cp1').points === 70 && row('vp_coaster_contacts', 'cc9') && row('vp_coaster_plays', 'cp9').first_name === 'Meg');
  check('MEG, one digit away, is untouched everywhere', row('vp_players', 'p9').mobile === '0412 345 679' && row('vp_captures', 'c9').email === 'meg@example.com.au' && row('vp_purchase_raffle_entrants', 'e9'));
  check('exactly ONE venue is emailed: The Royal, which downloaded its list after she opted in; the answer says so',
    sent.length === 1 && sent[0].to[0] === 'owner@royal.com.au' && db.venues.filter(function (v) { return v.venue === 'The Royal'; })[0].emailed === 'sent' && !db.warning, [sent.map(function (m) { return m.to; }), db.venues]);
  var vmail = sent[0] ? String(sent[0].html) : '';
  check('the venue email says it word for word (privacy: "we tell the venue"): who asked, the venue, and to delete them from their copy',
    vmail.indexOf('has asked to be removed from your players list: <strong>the mobile number ending 678</strong>.') > 0 &&
    vmail.indexOf('<p>We have removed them from venueplay, so they will not be in any list you download from now on.</p>') > 0 &&
    vmail.indexOf('<strong>Please delete them from that file and from anything you loaded it into</strong> (your email or SMS tool, a spreadsheet, a CRM), and do not contact them again. ') > 0 &&
    /played at <strong>The Royal<\/strong>/.test(vmail), vmail.slice(0, 400));
  check('the answer has the counts and what was kept, never the number, her name or email', db.players === 3 && db.signups === 1 && db.profiles === 1 && Array.isArray(db.kept) && !leaks(db), db);

  world(); T('vp_players').push({ id: 'p8', session_id: 's1', display_name: 'Ann', first_name: 'Ann', mobile: '+1 541 234 5678', marketing_optin: false });
  T('vp_captures').push({ id: 'c8', venue_id: VC, first_name: 'Ann', mobile: '15412345678', marketing_optin: true });
  T('vp_players').push({ id: 'p7', session_id: 's2', display_name: 'Marg', first_name: 'Margaret', mobile: '0061 412 345 678', marketing_optin: false });
  T('vp_captures').push({ id: 'c7', venue_id: VC, first_name: 'Margaret', email: EMAIL, mobile: '0011 61 412 345 678', marketing_optin: true });
  var t5b = (await look()).body.token; await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: t5b });
  check('an overseas number that ends the same (+1 541 234 5678) is another person: her rows are untouched (review S3)',
    row('vp_players', 'p8').first_name === 'Ann' && row('vp_players', 'p8').mobile === '+1 541 234 5678' && row('vp_captures', 'c8').first_name === 'Ann' && !named(row('vp_players', 'p1')), [row('vp_players', 'p8'), row('vp_captures', 'c8')]);
  check('her rows stored as dialled from overseas (0061 412 345 678, 0011 61 412 345 678) ARE blanked, as HQ\'s Find finds them (re-check SHOULD 1)',
    row('vp_players', 'p7') && !named(row('vp_players', 'p7')) && row('vp_players', 'p7').display_name === 'Player' && !named(row('vp_captures', 'c7')), [row('vp_players', 'p7'), row('vp_captures', 'c7')]);

  section('6. ALL OR NOTHING, AND HONEST WHEN UNSURE');
  world(); var t6 = (await look()).body.token; BREAK.readback = true; var b6 = snap();
  var rb = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: t6 });
  check('a read back that finds something left raises: EVERY step is undone, 500 "Nothing was changed", no email, no audit line',
    rb.status === 500 && /Nothing was changed/.test(rb.body.error) && snap() === b6 && sent.length === 0 && T('vp_admin_audit').length === 2, rb);
  world(); t6 = (await look()).body.token; BREAK.captureNull = true; b6 = snap();
  var cn = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: t6 });
  check('a NOT NULL refusal half way (after the player rows were blanked) undoes the player rows too', cn.status === 500 && snap() === b6 && row('vp_players', 'p1').first_name === 'Margaret', cn);
  var lost = [['throwAfter', 'the connection drops after the database committed'], ['gateway', 'a 504 from the gateway'], ['badJson', 'a 200 that does not read']];
  for (var l = 0; l < lost.length; l++) {
    world(); var tl = (await look()).body.token; BREAK[lost[l][0]] = true;
    var lr = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: tl });
    check(lost[l][1] + ': 502 "could not confirm", unconfirmed, never "Nothing was changed"',
      lr.status === 502 && lr.body.unconfirmed === true && /could not confirm/.test(lr.body.error) && !/Nothing was changed/.test(lr.body.error), lr);
  }
  world(); var tb = (await look()).body.token; BREAK.throwBefore = true;
  var lb = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: tb });
  check('a fetch that throws is unconfirmed too (the Worker cannot know whether it arrived)', lb.status === 502 && lb.body.unconfirmed === true, lb);
  world(); tb = (await look()).body.token; FAIL['vp_players:GET'] = 1; var bf = snap(); RPCS = [];
  var ff = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: tb });
  check('the venues-that-downloaded check fails: 503 "Nothing was changed" and the delete is never sent (we must tell those venues)',
    ff.status === 503 && /Nothing was changed/.test(ff.body.error) && personalWrites() === 0 && snap() === bf, [ff, RPCS]);

  section('7. TWICE IS SAFE');
  world(); var ta = (await look()).body.token; await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: ta });
  var sentOnce = sent.length, again = await look();
  check('a second look finds nothing to delete (found false, every count 0); only the kept items are listed (open raffle, members list)',
    again.body.found === false && again.body.players === 0 && again.body.profiles === 0 &&
    again.body.venues.every(function (v) { return v.players + v.signups + v.raffles === 0 && v.raffles_open + v.members > 0; }), again.body);
  var b7 = snap();
  var dd = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: again.body.token });
  var d7 = JSON.parse(b7); delete d7.vp_profile_deletions; var n7 = JSON.parse(snap()); delete n7.vp_profile_deletions;
  check('a second delete changes no row, emails nobody, and answers found false', dd.status === 200 && dd.body.found === false && JSON.stringify(n7) === JSON.stringify(d7) && sent.length === sentOnce, dd.body);

  section('8. THE RECORDS NAME NOBODY');
  world(); var t8 = (await look()).body.token; await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: t8 });
  var aud = T('vp_admin_audit').filter(function (a) { return a.action === 'player_deleted'; });
  check('one HQ audit line, player_deleted, with counts and the deletion id', aud.length === 1 && aud[0].detail.players === 3 && aud[0].detail.venues_told === 1 && /^[0-9a-f-]{36}$/.test(aud[0].detail.deletion_id), aud);
  check('the HQ audit line holds no number, no last digits, no name, no email and no venue', !leaks(aud) && JSON.stringify(aud).indexOf(VR) < 0 && JSON.stringify(aud).indexOf('Royal') < 0, aud);
  check('the database\'s own line (vp_profile_deletions) holds counts and the reason only', T('vp_profile_deletions').length === 1 && !leaks(T('vp_profile_deletions')), T('vp_profile_deletions'));
  check('nothing the Worker logged holds the number', !leaks(LOGGED), LOGGED);

  section('9. VENUE LISTS SHOW NO TRACE');
  var fm = await vpaHandlePlayerFind(AREQ(OWNER, { q: NUM }), ENV, J), fe = await vpaHandlePlayerFind(AREQ(OWNER, { q: EMAIL }), ENV, J);
  check('HQ\'s own Find, by her mobile and by her email, finds her at no venue afterwards', fm.status === 200 && fm.body.venues.length === 0 && fe.body.venues.length === 0, [fm.body, fe.body]);
  check('no venue player or sign-up row anywhere still carries her name, number or email',
    !T('vp_players').concat(T('vp_captures')).some(function (r) { return /Margaret|412345678|412 345 678|margaret@/i.test(JSON.stringify(r)); }));

  section('10. MIGRATION 253 AS TEXT');
  var sql = readFile('venueplay-backend/supabase/venueplay-253-player-delete.sql');
  var noCom = sql.replace(/--[^\n]*/g, '');
  function fnBody(name) { var m = new RegExp('create or replace function public\\.' + name + '\\(([\\s\\S]*?)\\$fn\\$;').exec(noCom); return m ? m[0] : ''; }
  var del = fnBody('vp_player_delete'), pre = fnBody('vp_player_delete_preview'), scn = fnBody('vp_player_delete_scan');
  check('the preview and the delete are for service_role only; the scan for nobody',
    /revoke all on function public\.vp_player_delete\(text, text, text, uuid, text\) from public, anon, authenticated;/.test(noCom) &&
    /grant execute on function public\.vp_player_delete\(text, text, text, uuid, text\) to service_role;/.test(noCom) &&
    /revoke all on function public\.vp_player_delete_preview\(text\) from public, anon, authenticated;/.test(noCom) &&
    /revoke all on function public\.vp_player_delete_scan\(text\) from public, anon, authenticated, service_role;/.test(noCom) && !/grant [^;]*vp_player_delete_scan/.test(noCom));
  check('all three are security definer with search_path pinned', [del, pre, scn].every(function (b) { return /security definer\s+set search_path = public, pg_temp/.test(b); }));
  check('the audit table: RLS on, revoked, and no column that could hold a phone, a hash, a name, an email or a venue',
    /alter table public\.vp_profile_deletions enable row level security;/.test(noCom) && /revoke all on public\.vp_profile_deletions from public, anon, authenticated;/.test(noCom) &&
    !/vp_profile_deletions[^;]*\b(phone|mobile|email|first_name|last_name|hash|venue_id)\b/.test(noCom.replace(/comment on table[^;]*;/g, '')));
  var firstWrite = del.search(/\n\s*(execute 'update|execute 'delete|delete from|update public|insert into)/);
  check('in the delete, every refusal (number, reason, no look, game on, changed since the look) comes BEFORE the first write',
    firstWrite > 0 && ['bad_mobile', 'bad_reason', 'no_preview', 'in_play', 'changed'].every(function (w) { var i = del.indexOf("'why', '" + w + "'"); return i > 0 && i < firstWrite; }), firstWrite);
  check('the read back RAISES (an exception, which undoes the whole call) BEFORE the record is written',
    /if left_n > 0 then\s+raise exception 'VP_PLAYER_DELETE_READBACK/.test(del) && del.indexOf('VP_PLAYER_DELETE_READBACK') < del.indexOf('insert into public.vp_profile_deletions'));
  check('the delete compares the scan\'s fingerprint with the look\'s token, and a game on now refuses',
    /if sc ->> 'fingerprint' <> p_fingerprint then\s+return jsonb_build_object\('ok', false, 'why', 'changed'\);/.test(del) &&
    /if coalesce\(\(sc ->> 'in_play'\)::int, 0\) > 0 then\s+return jsonb_build_object\('ok', false, 'why', 'in_play'\);/.test(del));
  function inList(table) { var m = new RegExp("c\\.table_name = '" + table + "'\\s+and c\\.column_name in \\(([^)]*)\\)").exec(del);
    return m ? m[1].split(',').map(function (x) { return x.trim().replace(/^'|'$/g, ''); }).sort() : []; }
  var wantP = Object.keys(PLAYER_BLANK).sort(), wantC = Object.keys(CAPTURE_BLANK).sort();
  check('the vp_players blank list in 253 is EXACTLY the ' + wantP.length + ' columns the suite reads back (review M1)', JSON.stringify(inList('vp_players')) === JSON.stringify(wantP), inList('vp_players'));
  check('the vp_captures blank list in 253 is EXACTLY the ' + wantC.length + ' columns the suite reads back (review M1)', JSON.stringify(inList('vp_captures')) === JSON.stringify(wantC), inList('vp_captures'));
  check('the values: vp_players display_name Player, opt-in false, every other column null; vp_captures opt-in false, the rest null',
    /case c\.column_name when 'display_name' then '''Player'''\s+when 'marketing_optin' then 'false' else 'null' end\), ', '\)\s+into setp/.test(del) &&
    /case c\.column_name when 'marketing_optin' then 'false' else 'null' end\), ', '\)\s+into setc/.test(del) &&
    PLAYER_BLANK.display_name === 'Player' && PLAYER_BLANK.marketing_optin === false && CAPTURE_BLANK.marketing_optin === false &&
    Object.keys(PLAYER_BLANK).filter(function (k) { return PLAYER_BLANK[k] !== null; }).length === 2 && Object.keys(CAPTURE_BLANK).filter(function (k) { return CAPTURE_BLANK[k] !== null; }).length === 1);
  check('venue rows match only an Australian shape of the mobile (412.., 0412.., 61412.., 610412.., 0061412.., 001161412..), for players, sign-ups and the old list (review S3)',
    scn.indexOf("au_rule   constant text := $q$(%1$s in ($1, '0' || $1, '61' || $1, '610' || $1, '0061' || $1, '001161' || $1))$q$;") > 0 &&
    ['p', 'c', 'o'].every(function (x) { return scn.indexOf("format(au_rule, format(digits, '" + x + "'))") > 0; }) && scn.indexOf('right(') < 0);
  check('only drawn or archived raffle entrants are deleted', /r\.status in \('drawn', 'archived'\)/.test(scn));
  check('the file says rollback-safe and parses as one migration with no VP-STAGING guard (the TEST copy carries it)',
    /^-- rollback-safe: \S/m.test(sql) && sql.indexOf('VP-STAGING-GUARD-BEGIN') < 0);
  world(); var lim = []; for (var q = 0; q < 21; q++) lim.push((await look()).status);
  check('20 calls an hour per HQ login: the 21st is refused (429, "Nothing was changed")', lim.slice(0, 20).every(function (x) { return x === 200; }) && lim[20] === 429, lim);

  section('10b. THE OLD OPT-IN LIST (Dean 7 Dec 2026: "Delete them too")');
  world(); var o0 = JSON.stringify(T('vp_marketing_optins')), ol = await look(), olb = ol.body;
  check('the look (the dry run) only counts: 2 of her rows on the old opt-in list to delete, 2 that share her email kept; not one opt-in row changed',
    ol.status === 200 && olb.old_optins === 2 && olb.old_optins_shared === 2 && JSON.stringify(T('vp_marketing_optins')) === o0, olb);
  check('the look says what is kept on that list and why (a shared email may be someone else), and no longer says the list is not cleared',
    /old opt-in list with the same email but not this mobile: kept, because it may be someone else/.test(olb.kept.join(' ')) && !/does not clear that list/.test(olb.kept.join(' ')) && !leaks(olb), olb.kept);
  var od = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: olb.token });
  check('the delete: her row matched on her mobile (0412 345 678) and her row linked to her player row are GONE, name, email and mobile with them',
    od.status === 200 && !row('vp_marketing_optins', 'o1') && !row('vp_marketing_optins', 'o2'), T('vp_marketing_optins'));
  check('a SHARED email is not a match: Tom\'s row (her email, his own mobile) and the email-only row are kept exactly as they were',
    JSON.stringify(row('vp_marketing_optins', 'o3')) === JSON.stringify(JSON.parse(o0)[2]) && JSON.stringify(row('vp_marketing_optins', 'o4')) === JSON.stringify(JSON.parse(o0)[3]), [row('vp_marketing_optins', 'o3'), row('vp_marketing_optins', 'o4')]);
  check('another player\'s row (Meg, one digit away, linked to her own player row) is untouched', JSON.stringify(row('vp_marketing_optins', 'o9')) === JSON.stringify(JSON.parse(o0)[4]), row('vp_marketing_optins', 'o9'));
  check('the answer and both records say DELETED with the count: 2 old opt-in rows (HQ audit, vp_profile_deletions), 2 shared kept',
    od.body.old_optins === 2 && od.body.old_optins_shared === 2 &&
    T('vp_admin_audit').filter(function (a) { return a.action === 'player_deleted'; })[0].detail.old_optins === 2 &&
    T('vp_admin_audit').filter(function (a) { return a.action === 'player_deleted'; })[0].detail.old_optins_shared_kept === 2 &&
    T('vp_profile_deletions')[0].optins_deleted === 2 && T('vp_profile_deletions')[0].optins_shared_kept === 2, [od.body, T('vp_profile_deletions')]);
  var o2nd = await look(), ob = snap();
  check('a second run is a no-op: the look finds 0 opt-in rows to delete (found false) and the second delete changes nothing',
    o2nd.body.old_optins === 0 && o2nd.body.found === false && (await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: o2nd.body.token })).body.found === false &&
    JSON.stringify(T('vp_marketing_optins')) === JSON.stringify(JSON.parse(ob).vp_marketing_optins), o2nd.body);
  world(); DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_number_changes = []; DB.vp_players = []; DB.vp_captures = [];
  DB.vp_purchase_raffle_entrants = []; DB.vp_members = []; DB.vp_coaster_contacts = [];
  var oo = await look();
  check('a number found ONLY on the old opt-in list still counts as found, so the delete is offered (1 row)', oo.body.found === true && oo.body.old_optins === 1, oo.body);
  await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: oo.body.token });
  check('...and that delete removes it', !row('vp_marketing_optins', 'o1') && row('vp_marketing_optins', 'o4'), T('vp_marketing_optins'));
  world(); var oc = (await look()).body.token;
  T('vp_marketing_optins').push({ id: 'o5', venue_id: VC, player_id: null, name: 'Margaret', email: null, mobile: '+61412345678' }); var ocb = snap();
  var ocr = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: oc });
  check('a new opt-in row of hers after the look: the delete is refused (changed), nothing changed', ocr.status === 409 && ocr.body.code === 'changed' && snap() === ocb, ocr);
  world(); var ok2 = (await look()).body.token; BREAK.optKeep = true; var okb = snap();
  var okr = await call(OWNER, { step: 'confirm', phone: NUM, reason: 'player_request', token: ok2 });
  check('if her opt-in rows were left, the read back raises and EVERY step is undone (500, nothing changed)', okr.status === 500 && snap() === okb, okr);
  check('253 runs as ONE transaction: begin before the first statement, commit as the last (all of it lands, or none of it)',
    /\nbegin;\n/.test(noCom) && noCom.indexOf('\nbegin;\n') < noCom.indexOf('create table if not exists public.vp_profile_deletions') && /\ncommit;\s*$/.test(noCom) &&
    noCom.split(/\n(?:begin|commit);/).length === 3);
  /* migration 253 as text: the same rules */
  var optSel = (/execute 'select coalesce\(array_agg\(o\.id::text[\s\S]*?into opt_ids using tail, own_ids;/.exec(scn) || [''])[0];
  check('253: the old opt-in rows are matched by her mobile (au_rule) or her player rows / profile (player_id), and the match never reads email',
    optSel.indexOf("then format(au_rule, format(digits, 'o')) else 'false' end") > 0 && optSel.indexOf("then ' or o.player_id::text = any($2)' else '' end") > 0 &&
    scn.indexOf('own_ids := array(select x::text from unnest(pl_ids || k_ids) x);') > 0 && !/email/.test(optSel), optSel);
  check('253: the shared-email count leaves out the rows it deletes and only counts',
    scn.indexOf("execute 'select count(*) from public.vp_marketing_optins o where not (o.id::text = any($1)) and lower(btrim(o.email)) = any($2)'") > 0 &&
    !/delete from public\.vp_marketing_optins/.test(scn));
  check('253: the look\'s fingerprint covers the opt-in ids, so a row added after the look refuses the delete', scn.indexOf("union all select 'o' || unnest(opt_ids)) z;") > 0);
  check('253: the delete removes exactly the look\'s opt-in ids, after the refusals and before the read back, and the read back counts them',
    /tids := array\(select jsonb_array_elements_text\(sc -> 'optins'\)\);\s+if coalesce\(array_length\(tids, 1\), 0\) > 0 then\s+execute 'delete from public\.vp_marketing_optins where id::text = any\(\$1\)' using tids;/.test(del) &&
    del.indexOf('delete from public.vp_marketing_optins') > del.indexOf("'why', 'changed'") && del.indexOf('delete from public.vp_marketing_optins') < del.indexOf('VP_PLAYER_DELETE_READBACK') &&
    /\+ public\.vp_player_delete_n\(back, 'optins'\);/.test(del));
  check('253: the counts say old_optins (deleted) and old_optins_shared (kept), and the record stores both',
    noCom.indexOf("'old_optins', public.vp_player_delete_n(sc, 'optins'), 'old_optins_shared', coalesce((sc ->> 'old_optins_shared')::int, 0)") > 0 &&
    /raffles_open_kept, members_kept, winner_names_kept, optins_deleted, optins_shared_kept\)/.test(del) && /\(cnt ->> 'old_optins'\)::int, \(cnt ->> 'old_optins_shared'\)::int\)/.test(del));

  var privPage = readFile('venueplay/privacy.html'), privRaffle = (/<p><strong>Purchase raffles\.<\/strong>[^\n]*<\/p>/.exec(privPage) || [''])[0];
  check('the privacy page (Dean 7 Dec "Add it") says, in the purchase raffles paragraph, what a delete keeps: an open raffle entry until the draw, and a past winners list\'s name',
    privRaffle.indexOf("If we delete a player's details, a raffle they are still in keeps their entry until it is drawn, and a past winners list keeps their name as the record of the prize.</p>") > 0 &&
    privPage.split("If we delete a player's details").length === 2, privRaffle.slice(-300));

  section('11. THE HQ CARD');
  var dialogs = [], stored = [];
  confirm = function (m) { dialogs.push(m); return true; }; alert = function (m) { dialogs.push(m); };
  window = { localStorage: { setItem: function (k, v) { stored.push(k + v); } }, sessionStorage: { setItem: function (k, v) { stored.push(k + v); } } };
  function Fake(key) { this.key = key; this.value = ''; this.textContent = ''; this.innerHTML = ''; this.disabled = false; this.style = {}; }
  Fake.prototype.getAttribute = function (a) { return a === 'data-pd' ? this.key : null; };
  Fake.prototype.closest = function () { return this; };
  function Mount() { this.innerHTML = ''; this.style = { display: 'none' }; this.els = {}; this.handlers = {}; }
  Mount.prototype.addEventListener = function (t, fn) { (this.handlers[t] = this.handlers[t] || []).push(fn); };
  Mount.prototype.querySelector = function (sel) { var m = /\[data-pd="([a-z]+)"\]/.exec(sel); if (!m) return null; if (this.html !== this.innerHTML) this.parse(); return this.els[m[1]] || null; };
  Mount.prototype.parse = function () { this.html = this.innerHTML; this.els = {}; var re = /data-pd="([a-z]+)"/g, m; while ((m = re.exec(this.innerHTML))) this.els[m[1]] = new Fake(m[1]); };
  Mount.prototype.fire = function (type, key) { var t = this.querySelector('[data-pd="' + key + '"]'); (this.handlers[type] || []).forEach(function (h) { h({ target: t }); }); };
  (0, eval)(readFile('venueplay/app/vp-player-delete-hq.js'));
  var P = window.VPPlayerDelete, holder, posts, role, clock, answer;
  function card(r) {
    role = r || 'owner'; posts = []; clock = 1000; holder = new Mount();
    answer = function (p, b) { return b.step === 'preview'
      ? { ok: true, step: 'preview', found: true, token: 'f'.repeat(32), can_delete: true, profiles: 1, players: 2, signups: 1, old_optins: 2, venues: [{ venue: 'The Royal 0412 345 678', players: 1, downloaded: true }], kept: ['The help desk ticket that asked: kept as our record of the request.'] }
      : { ok: true, step: 'done', found: true, profiles: 1, players: 2, old_optins: 2, venues: [{ venue: 'The Royal', players: 1, emailed: 'sent' }], kept: [] }; };
    P.init({ post: function (p, b) { posts.push({ p: p, b: JSON.parse(JSON.stringify(b)) }); return Promise.resolve(answer(p, b)); }, mount: holder,
             isOwner: function () { return role === 'owner'; }, now: function () { return clock; } });
    P.refresh();
    if (el('reason')) el('reason').value = 'player_request';   // a real select starts on its first option
  }
  function el(k) { return holder.querySelector('[data-pd="' + k + '"]'); }
  function tap(k) { holder.fire('click', k); drainMicrotasks(); }
  function out() { return el('out') ? el('out').innerHTML : ''; }
  ['accounts', 'staff', 'support'].forEach(function (r) { card(r);
    check(r + ': no card is drawn (hidden and empty)', holder.innerHTML === '' && holder.style.display === 'none'); });
  card(); role = 'accounts'; el('phone').value = NUM; tap('look');
  check('a role that changed after drawing sends nothing', posts.length === 0);
  card();
  var codes = (holder.innerHTML.match(/<option value="([a-z_]+)"/g) || []).map(function (x) { return /"([a-z_]+)"/.exec(x)[1]; });
  check('the reasons are the route\'s own list, read from the Worker', JSON.stringify(codes) === JSON.stringify(/VPA_PLAYER_DELETE_REASONS = \[([^\]]*)\]/.exec(src)[1].replace(/[' ]/g, '').split(',')), codes);
  check('owner: the card is drawn, the number box has autocomplete off, and no Delete button shows before a look',
    holder.style.display === '' && /id="pdPhone"[^>]*autocomplete="off"/.test(holder.innerHTML) && el('del').style.display !== 'inline-block');
  el('phone').value = NUM; tap('look');
  check('Look them up sends ONE preview with the number as typed and the reason', posts.length === 1 && posts[0].p === '/admin/player-delete' && posts[0].b.step === 'preview' && posts[0].b.phone === NUM && posts[0].b.reason === 'player_request', posts);
  check('the look is shown with the Delete button; a number the server echoes is hidden', el('del').style.display === 'inline-block' && /This is what goes/.test(out()) && !/412/.test(out()), out());
  check('the look lists the old opt-in list rows to delete (Dean 7 Dec)', /2 rows on the old opt-in list \(name, email, mobile\) to delete/.test(out()), out());
  tap('del');
  check('the first Delete tap only arms ("Yes, delete for good") and sends nothing', posts.length === 1 && el('del').textContent === 'Yes, delete for good');
  clock += 300; tap('del');
  check('a second tap within a second (a double click) sends nothing', posts.length === 1);
  clock += 1000; tap('del');
  check('a second tap a second later sends ONE confirm carrying the look\'s token', posts.length === 2 && posts[1].b.step === 'confirm' && posts[1].b.token === 'f'.repeat(32) && posts[1].b.phone === NUM, posts[1]);
  check('the answer says Deleted, names the emailed venue, and the number box is cleared', /Deleted\./.test(out()) && /Emailed/.test(out()) && el('phone').value === '', out());
  check('the done answer says the old opt-in list rows were deleted', /2 rows on the old opt-in list \(name, email, mobile\) deleted/.test(out()), out());
  card(); el('phone').value = NUM; tap('look'); holder.fire('input', 'phone'); tap('del'); clock += 2000; tap('del');
  check('changing the number after a look throws the look away: no delete is sent', posts.length === 1 && el('del').style.display === 'none', posts.length);
  card(); el('phone').value = NUM; tap('look'); tap('del'); clock += 2000;
  answer = function () { return { unconfirmed: true, error: 'We could not confirm the delete.' }; }; tap('del');
  check('a lost answer says "could not confirm", never "Nothing was changed", and clears the box', /could not confirm/.test(out()) && !/Nothing was changed/.test(out()) && el('phone').value === '', out());
  card(); el('phone').value = NUM; tap('look'); tap('del'); clock += 2000;
  answer = function () { return { error: 'Something changed since you looked (a new game, sign-up or entry). Look them up again. Nothing was changed.', code: 'changed' }; }; tap('del');
  check('a refusal is shown as the route words it, and the look must be done again', /Look them up again/.test(out()) && el('del').style.display === 'none', out());
  card(); answer = function () { return { ok: true, step: 'preview', found: true, token: 'f'.repeat(32), can_delete: false, in_play: 1, venues: [], kept: [] }; };
  el('phone').value = NUM; tap('look');
  check('a player in a game on now: the look says so and offers no Delete', /game that is on now/.test(out()) && el('del').style.display !== 'inline-block');
  var noteWords = P.NOTE.split(/\s+/).filter(Boolean).length;
  check('the card note is at most 30 words, venueplay lowercase, no long dash, no browser dialogs, nothing stored',
    noteWords <= 30 && /venueplay/.test(P.NOTE) && !/VenuePlay|\u2014|\u2013/.test(holder.innerHTML + out()) && dialogs.length === 0 && stored.length === 0, noteWords);
  var hq = readFile('venueplay/app/hq.html'), priv = hq.slice(hq.indexOf('<div id="panePrivacy"'), hq.indexOf('<!-- ============ FLAGGED SIGNUPS'));
  check('hq.html: the holder sits in Players & privacy, the script is loaded, and it starts for the Owner only',
    /<div id="pdMount" style="display:none"><\/div>/.test(priv) && /<script src="vp-player-delete-hq\.js"><\/script>/.test(hq) &&
    /window\.VPPlayerDelete\.init\(\{ post:workerPost, mount:document\.getElementById\("pdMount"\), isOwner:function\(\)\{ return S\.adminRole==="owner"; \} \}\)/.test(hq) &&
    /window\.VPPlayerDelete\.refresh\(\)/.test(hq));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
