/* A HELD HOST PLAN LOGIN READS NO PLAYER NAMES AND GETS NO TV KEY (audit 28 Dec 2026, B1 and B2; migration 278;
   ~/venue-enrich/builds/held-host-reads-28dec.md). Held = paused, setting up, ended, another host's pub, a team
   host not given the pub: a pause keeps the host's staff row, so every check that asks only for a staff row lets it in.

     1. reads migration 278: guard, one transaction, the refusals, both changes, the check after, the rollback, NOT RUN;
     2. RUNS the browser's read of vp_session_events as a model built from the live grants and policies before 278 and 278's own statements, with the
        rows written by the real emitEvent; before 278 is the CONTROL (the paused host reads the names there);
     3. nothing needs that read: no page names the table or listens for database changes; the realtime trigger is definer;
     4. RUNS the real /host/trivia/board, /host/signing/private and /host/signing/mint with the real requireStaff for every kind
        of login: held is refused, everybody else answers as before;
     5. a night open before the hold began finishes (6 hours); one opened after it does not;
     6. a held host STARTS no trivia or musical bingo (28 Dec 2026, the build default): Open lobby, /host/game and the console's
        greyed button give the same words; the next round of a night already on, and everybody else, go on as before
        (a Live host whose hand billing is not switched on too: review 28 Dec M1). A held host's demo is refused with the words.
     7. nor is it a host in the pub's room (/room/ticket), nor told the running game and its answer (/host/running): A21 S3.
   Run from the repo root:  python3 tools/jsc_sandbox.py venueplay-backend/worker/held-host-reads-278.test.js */
load('tools/rig-game-worker.js');
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
function strip(sql) { return sql.replace(/--[^\n]*/g, ''); }

var SQL = readFile('venueplay-backend/supabase/venueplay-278-no-browser-reads-event-log.sql');
var BASE = JSON.parse(readFile('venueplay-backend/supabase/RLS-BASELINE.json'));
var T = 'vp_session_events';
/* The table's grants and policies on live before 278 (RLS-BASELINE.json, 25 Dec 2026), kept here because the baseline is dumped
   again once 278 has run. The baseline must say one or the other, never something in between. */
var WAS = { grants: ['anon SELECT', 'authenticated DELETE', 'authenticated INSERT', 'authenticated REFERENCES', 'authenticated SELECT', 'authenticated TRIGGER', 'authenticated TRUNCATE', 'authenticated UPDATE'],
  policies: ['vp_session_events_admin_select', 'vp_session_events_host_select'] };

/* ---------------------------------------------------------------- 1. the migration */
section('1. migration 278');
var g0 = SQL.indexOf('-- VP-STAGING-GUARD-BEGIN'), g1 = SQL.indexOf('-- VP-STAGING-GUARD-END');
check('the TEST guard comes before any statement and names the TEST project',
  g0 > 0 && g1 > g0 && SQL.slice(g0, g1).indexOf("project_ref = ''rkfaftxgzpsmmrzudlqy''") > 0 && strip(SQL.slice(0, g0)).trim() === '');
check('the header says NOT RUN and names its number', /^-- NOT RUN\. WRITTEN ONLY\./m.test(SQL) && /^-- NUMBER 278:/m.test(SQL));
var live = strip(SQL.slice(g1)).trim();
var pre = (/do \$pre\$([\s\S]*?)\$pre\$;/.exec(live) || [])[1] || '', post = (/do \$post\$([\s\S]*?)\$post\$;/.exec(live) || [])[1] || '';
var iRevoke = live.indexOf('revoke all on table'), iPost = live.indexOf('do $post$'), iCommit = live.indexOf('commit;');
check('one transaction: lock_timeout, refusals, the changes, the check, commit, schema reload',
  /^begin;\s*set local lock_timeout = '3s';\s*do \$pre\$/.test(live) && iRevoke > live.indexOf('$pre$;') && iPost > iRevoke && iCommit > iPost && /commit;\s*notify pgrst, 'reload schema';/.test(live));
check('it refuses if a trigger on the table runs with the caller\'s rights', /pg_trigger t join pg_proc p on p\.oid = t\.tgfoid[\s\S]*?not p\.prosecdef;\s*if found is not null then\s*raise exception 'REFUSED/.test(pre));
check('it refuses if a function a login can run reads the table with the login\'s rights', /not p\.prosecdef\s+and p\.prosrc ilike '%vp_session_events%' and has_function_privilege\('authenticated', p\.oid, 'execute'\);\s*if found is not null then\s*raise exception 'REFUSED/.test(pre));
check('it refuses if a security_invoker view a login can read uses the table', /has_table_privilege\('authenticated', c\.oid, 'select'\)[\s\S]*?security_invoker=\(true\|on\|yes\|1\)';\s*if found is not null then\s*raise exception 'REFUSED/.test(pre));
check('it refuses if another table\'s policy reads the table', /from pg_policies[\s\S]*?ilike '%vp_session_events%';\s*if found is not null then\s*raise exception 'REFUSED/.test(pre));
check('it refuses unless service_role (the Workers) holds its own select and insert, before and after',
  [pre, post].every(function (b) { return /if not \(has_table_privilege\('service_role', 'public\.vp_session_events', 'select'\)\s+and has_table_privilege\('service_role', 'public\.vp_session_events', 'insert'\)\) then\s*raise exception 'REFUSED/.test(b); }));
check('after the change, still inside the transaction: anon and authenticated hold no read (columns included), or it is undone',
  /if has_any_column_privilege\('anon', 'public\.vp_session_events', 'select'\)\s+or has_any_column_privilege\('authenticated', 'public\.vp_session_events', 'select'\)[\s\S]*?raise exception 'REFUSED/.test(post));
var stmts = live.slice(live.indexOf('$pre$;') + 6, iPost).split(';').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
check('exactly two changes: the revoke and the host policy dropped; HQ\'s policy, row security and service_role untouched',
  stmts.length === 2 && /^revoke all on table public\.vp_session_events from /.test(stmts[0]) && stmts[0].indexOf('service_role') < 0 && /^drop policy if exists /.test(stmts[1]), stmts);
var back = SQL.slice(SQL.indexOf('-- ROLLBACK'));
check('the rollback puts back the baseline\'s grants and the host policy',
  /grant select on public\.vp_session_events to anon;/.test(back) && /grant select, insert, update, delete, truncate, references, trigger on public\.vp_session_events to authenticated;/.test(back)
  && /create policy vp_session_events_host_select on public\.vp_session_events for select to authenticated/.test(back));

/* ---------------------------------------------------------------- logins, pubs */
function U(n) { return 'aaaaaaaa-0000-4000-8000-' + ('000000000000' + n.toString(16)).slice(-12); }
var OWNER = U(1), HQ = U(2), RUN = U(10), PAUSE = U(11), PEND = U(12), ENDED = U(13), OFF = U(14), B = U(15), BOTH = U(16), MATE = U(20), MATENOT = U(21), MATEP = U(22), PLAIN = U(30), MKT = U(31), STRANGER = U(32);
var A = { run: U(110), pause: U(111), pend: U(112), end: U(113), off: U(114), b: U(115), both: U(116) };
var V = { run: U(210), pause: U(211), pend: U(212), end: U(213), off: U(214), b: U(215), own: U(216), both: U(217), run2: U(218) };
var KEYS = Object.keys(V), S = {}, G = {};
KEYS.forEach(function (k, i) { S[k] = U(400 + i); G[k] = U(500 + i); });
var NOW0 = Date.parse('2026-12-28T10:00:00.000Z');
function ago(h) { return new Date(NOW0 - h * 3600000).toISOString(); }
function fixture(heldH, openH) {   // heldH: hours since the held hosts' rows were written; openH: hours since every night opened
  NOWMS = NOW0;
  var staff = []; function row(u, v, r) { staff.push({ id: 's' + staff.length, venue_id: V[v], auth_user_id: u, role: r || 'host', permissions: null }); }
  KEYS.forEach(function (k) { row(OWNER, k, 'owner'); });
  row(RUN, 'run'); row(RUN, 'run2'); row(RUN, 'b'); row(PAUSE, 'pause'); row(PAUSE, 'own'); row(PEND, 'pend'); row(ENDED, 'end'); row(OFF, 'off'); row(B, 'b');
  row(BOTH, 'both'); row(BOTH, 'both', 'manager'); row(MATE, 'run'); row(MATENOT, 'run2'); row(MATEP, 'pause'); row(PLAIN, 'pause'); row(MKT, 'pause', 'marketing');
  function acct(id, u, st, on) { return { id: id, auth_user_id: u, status: st, plan_on: on, updated_at: ago(heldH) }; }
  function link(h, v, st) { return { id: h + v, host_id: h, venue_id: V[v], status: st || 'active', games: ['trivia', 'musical'] }; }
  return {
    vp_venues: KEYS.map(function (k) { return { id: V[k], name: k, slug: 'pub-' + k, status: 'active', founding_id: k === 'own' ? U(900) : null, group_id: null, broadcast_enforce: true, compliance_accepted_at: null }; }),
    vp_venue_staff: staff, vp_platform_admins: [{ auth_user_id: HQ, role: 'owner' }],
    vp_host_accounts: [acct(A.run, RUN, 'active', true), acct(A.pause, PAUSE, 'paused', true), acct(A.pend, PEND, 'pending', false), acct(A.end, ENDED, 'ended', false), acct(A.off, OFF, 'active', false), acct(A.b, B, 'active', true), acct(A.both, BOTH, 'paused', true)],
    vp_host_venues: [link(A.run, 'run'), link(A.run, 'run2'), link(A.b, 'b'), link(A.pause, 'pause'), link(A.pause, 'own'), link(A.pend, 'pend'), link(A.end, 'end', 'ended'), link(A.off, 'off'), link(A.both, 'both')],
    vp_host_team: [{ host_id: A.run, auth_user_id: MATE, venue_ids: [V.run] }, { host_id: A.run, auth_user_id: MATENOT, venue_ids: [V.run] }, { host_id: A.pause, auth_user_id: MATEP, venue_ids: [V.pause] }],
    vp_sessions: KEYS.map(function (k) { return { id: S[k], venue_id: V[k], status: 'running', join_code: 'ABC234', created_at: ago(openH) }; }),
    vp_games: KEYS.map(function (k) { return { id: G[k], session_id: S[k], seq: 1, format: 'trivia', status: 'running', config: {}, started_at: ago(openH) }; }),
    v_vp_trivia_leaderboard: KEYS.map(function (k) { return { game_id: G[k], player_id: 'p-' + k, display_name: 'Alan Smith', points: 900 }; }),
    vp_venue_signing_keys: KEYS.map(function (k) { return { venue_id: V[k], public_jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' }, private_jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'PRIVATE' } }; }),
    vp_member_draws: [{ id: U(600), venue_id: V.pause }], vp_member_draw_results: []
  };
}

/* The real gate, not the rig's stub. */
['requireStaff', 'emitEvent'].forEach(function (n) {
  var m = new RegExp('\\nasync function ' + n + '\\([\\s\\S]*?\\n\\}\\n').exec(SRC);
  globalThis[n] = (0, eval)('(' + m[0].trim() + ')');
});
validJwk = function () { return true; };
var WHO = null; verifyHostJwt = async function () { return WHO; };
readJson = async function (q) { return q.body; };
ENV.VPH_HOST_PLAN = '1';
async function ask(f, uid, body) { WHO = uid; try { return await f({ body: body, headers: { get: function () { return null; } } }, ENV, json); } catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
async function three(uid, k) {
  var jwk = { kty: 'EC', crv: 'P-256', x: 'n', y: 'n', d: 'n' };
  return { board: await ask(handleHostTriviaBoard, uid, { game_id: G[k] }), key: await ask(handleSigningPrivate, uid, { slug: 'pub-' + k }),
    mint: await ask(handleSigningMint, uid, { slug: 'pub-' + k, public_jwk: jwk, private_jwk: jwk }) };
}
function codes(r) { return [r.board, r.key, r.mint].map(function (x) { return x.status + (x.body && x.body.code ? ' ' + x.body.code : ''); }); }
function allRefused(r, code) { return codes(r).every(function (c) { return c === '403 ' + code; }) && JSON.stringify(r).indexOf('Alan Smith') < 0 && JSON.stringify(r).indexOf('PRIVATE') < 0; }
function allGiven(r) { return r.board.status === 200 && r.board.body.leaderboard[0].name === 'Alan Smith' && [r.key, r.mint].every(function (x) { return x.status === 200 && x.body.private_jwk.d === 'PRIVATE'; }); }

(async function () {
  /* ---------------------------------------------------------------- 2. the browser's read */
  section('2. who reads the event log with their own token (before 278 is the control)');
  DB = fixture(48, 1);
  var EV = []; sbRpc = async function (e, fn, a) { if (fn !== 'vp_emit_event') throw new Error('no ' + fn); EV.push({ session_id: a.p_session, type: a.p_type, payload: a.p_payload }); return 1; };
  for (var i = 0; i < KEYS.length; i++) await emitEvent(ENV, { id: S[KEYS[i]] }, 'player.joined', { display_name: 'Alan Smith' }, 'system');
  var revoked = (/^revoke all on table public\.vp_session_events from (.*)$/.exec(stmts[0] || '') || ['', ''])[1].split(',').map(function (x) { return x.trim(); });
  var dropped = (/^drop policy if exists (\w+) on public\.vp_session_events$/.exec(stmts[1] || '') || [])[1];
  function read(uid, role, after) {   // PostgREST: the grant first, then the policies
    if (WAS.grants.indexOf(role + ' SELECT') < 0 || (after && revoked.indexOf(role) >= 0)) return null;
    var host = WAS.policies.indexOf('vp_session_events_host_select') >= 0 && role === 'authenticated' && !(after && dropped === 'vp_session_events_host_select');
    var mine = DB.vp_venue_staff.filter(function (s) { return s.auth_user_id === uid; }).map(function (s) { return s.venue_id; });
    return EV.filter(function (e) { return (host && mine.indexOf(DB.vp_sessions.filter(function (s) { return s.id === e.session_id; })[0].venue_id) >= 0) || (role === 'authenticated' && uid === HQ); });
  }
  var bg = BASE.grants.filter(function (g) { return g.indexOf(T + ' ') === 0 && !/ service_role /.test(g); }).map(function (g) { return g.slice(T.length + 1); }).sort().join();
  var bp = Object.keys(BASE.policies).filter(function (k) { return k.indexOf(T + '.') === 0; }).map(function (k) { return k.slice(T.length + 1); }).sort().join();
  check('RLS-BASELINE.json says what 278 found, or what it leaves', (bg === WAS.grants.slice().sort().join() && bp === WAS.policies.join()) || (bg === '' && bp === 'vp_session_events_admin_select'), [bg, bp]);
  check('CONTROL, before 278: the paused host reads the names typed at its pub (the hole)', (read(PAUSE, 'authenticated', false) || []).some(function (e) { return e.payload.display_name === 'Alan Smith'; }));
  check('CONTROL, before 278: a marketing login reads them too', (read(MKT, 'authenticated', false) || []).length === 1);
  [['the paused host', PAUSE], ['a host setting up', PEND], ['a host with HQ billing off', OFF], ['the paused host\'s team host', MATEP], ['a marketing login', MKT], ['a running host', RUN], ['the pub\'s owner', OWNER], ['HQ', HQ]].forEach(function (c) {
    check('after 278, ' + c[0] + ': refused, no row', read(c[1], 'authenticated', true) === null);
  });
  check('after 278, signed out: refused', read(null, 'anon', true) === null);
  check('and the host policy is gone, so a grant given back by mistake opens nothing to a venue', dropped === 'vp_session_events_host_select');

  /* ---------------------------------------------------------------- 3. nothing needs it */
  section('3. nothing needs the browser read');
  var pages = ['venueplay/play.html', 'venueplay/tv.html', 'venueplay/app/index.html', 'venueplay/app/hq.html', 'venueplay/app/billing.html', 'venueplay/app/host-plan.html', 'venueplay/app/vp-session.js',
    'venueplay/app/trivia/host.html', 'venueplay/app/trivia/play.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/host.html', 'venueplay/app/musical/play.html', 'venueplay/app/musical/screen.html',
    'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html', 'venueplay/app/members/screen.html', 'venueplay/app/purchase-raffle/index.html'];
  var hits = pages.filter(function (p) { return /session_events|postgres_changes/.test(readFile(p)); });
  check('no console, phone or TV page names the event log or listens for database changes (' + pages.length + ' files)', hits.length === 0, hits);
  check('the realtime trigger\'s function and vp_emit_event are SECURITY DEFINER in the baseline', !!BASE.security_definer_functions['vp_broadcast_session_event()'] && Object.keys(BASE.security_definer_functions).some(function (k) { return k.indexOf('vp_emit_event(') === 0; }));
  check('no other table\'s policy in the baseline reads the event log', Object.keys(BASE.policies).every(function (k) { var p = BASE.policies[k]; return k.indexOf(T + '.') === 0 || (p.using + p.with_check).indexOf(T) < 0; }));

  /* ---------------------------------------------------------------- 4. the Worker routes */
  section('4. the trivia board and the TV key, asked by every kind of login (held for 2 days)');
  var held = [['the paused host', PAUSE, 'pause', 'host_plan_not_running'], ['the paused host\'s team host', MATEP, 'pause', 'host_plan_not_running'], ['a host setting up', PEND, 'pend', 'host_plan_not_running'],
    ['an ended host, staff row left behind', ENDED, 'end', 'host_pub_not_on_plan'],
    ['a running host at another host\'s pub', RUN, 'b', 'host_pub_not_on_plan'], ['a team host not given the pub', MATENOT, 'run2', 'host_pub_not_on_plan']];
  for (i = 0; i < held.length; i++) { DB = fixture(48, 1); var h = await three(held[i][1], held[i][2]); check(held[i][0] + ': board, key and mint refused, no name and no key in the answer', allRefused(h, held[i][3]), codes(h)); }
  var open = [['the running host', RUN, 'run'], ['its team host given the pub', MATE, 'run'], ['a Live host whose hand billing HQ has not switched on', OFF, 'off'], ['host B at its own pub', B, 'b'], ['the pub\'s owner at the paused host\'s pub', OWNER, 'pause'], ['HQ (View as)', HQ, 'pause'],
    ['a host-role login that is no host plan\'s', PLAIN, 'pause'], ['the paused host at a venue with its own account', PAUSE, 'own'], ['a paused host who is also the pub\'s manager', BOTH, 'both']];
  for (i = 0; i < open.length; i++) { DB = fixture(48, 1); var o = await three(open[i][1], open[i][2]); check(open[i][0] + ': all three answer as before', allGiven(o), codes(o)); }
  DB = fixture(48, 1); var x = await three(STRANGER, 'pause');
  check('CONTROL: a login with no staff row is refused by the staff check, as before', codes(x).join() === '403,403,403', codes(x));
  DB = fixture(48, 1); DB.vp_venue_signing_keys = []; x = await ask(handleSigningMint, PAUSE, { slug: 'pub-pause', public_jwk: { x: 'n', y: 'n' }, private_jwk: { x: 'n', y: 'n' } });
  check('a held host cannot store a key of its own where the pub has none', x.status === 403 && DB.vp_venue_signing_keys.length === 0, x);
  ENV.VPH_HOST_PLAN = ''; DB = fixture(48, 1); x = await three(PAUSE, 'pause'); ENV.VPH_HOST_PLAN = '1';
  check('the host plan switch off: nothing is held, as before', allGiven(x), codes(x));

  /* ---------------------------------------------------------------- 5. mid-night */
  section('5. a night already on when the hold began finishes');
  var mid = [['the paused host', PAUSE, 'pause'], ['its team host', MATEP, 'pause']];
  for (i = 0; i < mid.length; i++) { DB = fixture(1, 3); var m = await three(mid[i][1], mid[i][2]); check(mid[i][0] + ', held 1 hour ago, night opened 3 hours ago: all three still answer', allGiven(m), codes(m)); }
  DB = fixture(5.9, 8); x = await three(PAUSE, 'pause'); check('5 h 54 min after the hold: still finishing', allGiven(x), codes(x));
  DB = fixture(6.1, 8); x = await three(PAUSE, 'pause'); check('6 h 6 min after the hold: refused', allRefused(x, 'host_plan_not_running'), codes(x));
  DB = fixture(3, 1); x = await three(PAUSE, 'pause'); check('a night the paused host opens AFTER the hold began opens nothing', allRefused(x, 'host_plan_not_running'), codes(x));
  DB = fixture(1, 3); DB.vp_sessions.forEach(function (s) { s.status = 'finished'; }); x = await three(PAUSE, 'pause');
  check('that night closed: refused', allRefused(x, 'host_plan_not_running'), codes(x));
  DB = fixture(1, 3); DB.vp_sessions.push({ id: U(700), venue_id: V.pause, status: 'finished', created_at: ago(48) }); DB.vp_games.push({ id: U(701), session_id: U(700), seq: 1, format: 'trivia', status: 'finished' });
  DB.v_vp_trivia_leaderboard.push({ game_id: U(701), player_id: 'old', display_name: 'Last Week', points: 1 });
  x = await ask(handleHostTriviaBoard, PAUSE, { game_id: U(701) });
  check('while tonight finishes, the board of an EARLIER night is still refused', x.status === 403 && x.body.code === 'host_plan_not_running', x);
  DB = fixture(1, 3); x = await three(PEND, 'pend'); check('a host setting up has no night to finish: refused', allRefused(x, 'host_plan_not_running'), codes(x));
  DB = fixture(1, 3); x = await three(RUN, 'b'); check('another host\'s pub: a night on there opens nothing', allRefused(x, 'host_pub_not_on_plan'), codes(x));
  /* a members draw opens no session */
  DB = fixture(1, 3); DB.vp_sessions = []; DB.vp_member_draw_results = [{ draw_id: U(600), drawn_at: ago(2) }];
  x = await ask(handleSigningPrivate, PAUSE, { slug: 'pub-pause' }); check('a members draw picked from before the hold: the key still answers, so the TV takes the rest of it', x.status === 200 && x.body.has_key, x);
  DB.vp_member_draw_results = [{ draw_id: U(600), drawn_at: ago(30) }];
  x = await ask(handleSigningPrivate, PAUSE, { slug: 'pub-pause' }); check('last night\'s members draw does not', x.status === 403, x);
  /* a number bingo game with no open session (review 28 Dec S3) */
  async function bingo(row) { DB = fixture(1, 3); DB.vp_sessions = []; DB.vp_bingo_draws = [Object.assign({ id: U(800), venue_id: V.pause, finished_at: null, created_at: ago(2) }, row)]; return ask(handleSigningPrivate, PAUSE, { slug: 'pub-pause' }); }
  x = await bingo({}); check('a bingo game drawn from before the hold, unfinished, no open session: the key still answers', x.status === 200 && x.body.has_key, x);
  x = [await bingo({ finished_at: ago(1.5) }), await bingo({ created_at: ago(0.5) }), await bingo({ created_at: ago(30) }), await bingo({ venue_id: V.run })];
  check('one finished, one opened after the hold, one left open from last night, one at another pub: refused', x.every(function (z) { return z.status === 403; }), x);
  DB = fixture(1, 3); DB.vp_host_accounts.forEach(function (a) { a.updated_at = null; }); x = await three(PAUSE, 'pause');
  check('no readable time on the host row: refused', allRefused(x, 'host_plan_not_running'), codes(x));

  /* ---------------------------------------------------------------- 6. starts */
  section('6. starting trivia and musical bingo');
  var NOTHERE = (/\nconst HOST_PUB_NOT_HERE_MSG = '([^']*)';/.exec(SRC) || [])[1];
  var PAUSED = 'Your host plan is paused, so nothing can be changed just now. Call us to start it again.', PENDING = 'Your host plan is still being set up. We\'ll be in touch.';
  check('the words are the ones already in use: the billing Worker\'s paused refusal and the host page\'s setting-up line',
    readFile('venueplay-backend/worker/venueplay-api-FULL.js').indexOf("error: '" + PAUSED + "'") > 0 && readFile('venueplay/app/host-plan.html').indexOf('pending: "' + PENDING + '"') > 0);
  function clear() { DB.vp_sessions = []; DB.vp_games = []; DB.vp_venue_settings = []; DB.vp_players = []; DB.vp_host_brands = []; }
  async function lobby(uid, k, fmt, more) { var b = { venue_id: V[k], format: fmt }; for (var q in (more || {})) b[q] = more[q]; return ask(handleCreateSession, uid, b); }
  async function game(uid, k, fmt) { return ask(handleHostGame, uid, { session_id: S[k], format: fmt }); }
  async function button(uid, k) { WHO = uid; try { return await handleHostedBy({ url: 'https://game.example/host/hosted-by?venue_id=' + V[k], headers: { get: function () { return null; } } }, ENV, json); } catch (e) { return { status: e.status, body: { error: String(e.message) } }; } }
  function holdCode(q) { return q.status === 403 && /^host_(plan_not_running|pub_not_on_plan)$/.test(String(q.body && q.body.code)); }
  for (i = 0; i < held.length; i++) {
    var want = held[i][2] === 'pend' ? PENDING : held[i][3] === 'host_plan_not_running' ? PAUSED : NOTHERE, got = [];
    if (held[i][1] === RUN) continue;   // at another host's pub the lock refuses first, as before (host-plan-lock.test.js)
    DB = fixture(48, 1); clear(); got.push(await lobby(held[i][1], held[i][2], 'trivia'), await lobby(held[i][1], held[i][2], 'musical'));
    var made = DB.vp_sessions.length;
    DB = fixture(48, 1); DB.vp_games = []; got.push(await game(held[i][1], held[i][2], 'trivia'), await game(held[i][1], held[i][2], 'musical'));
    made += DB.vp_games.length;
    DB = fixture(48, 1); var btn = await button(held[i][1], held[i][2]);
    if (held[i][1] === MATENOT || held[i][1] === ENDED) { check(held[i][0] + ': Open lobby and Start refused, nothing made', got.every(function (q) { return q.status === 403; }) && made === 0, got.map(function (q) { return [q.status, q.body.code]; })); continue; }   // an older rule answers first: the lock (that pub has a running host), or the pub's own (its host has gone)
    check(held[i][0] + ': Open lobby and Start refused for both games with the held words, nothing made', got.every(function (q) { return holdCode(q) && q.body.error === want; }) && made === 0, [got.map(function (q) { return [q.status, q.body]; }), made]);
    check(held[i][0] + ': the console\'s button is grey with the same words', btn.status === 200 && !!btn.body.held && btn.body.held.trivia === want && btn.body.held.musical === want, btn);
  }
  var starts = open.filter(function (c) { return !(c[1] === OWNER || c[1] === BOTH || c[1] === PLAIN); });   // the pub's own login at a paused host's pub: the pub's rule, below
  for (i = 0; i < starts.length; i++) {
    DB = fixture(48, 1); clear(); var l1 = await lobby(starts[i][1], starts[i][2], 'trivia'), l2;
    DB = fixture(48, 1); clear(); l2 = await lobby(starts[i][1], starts[i][2], 'musical');
    DB = fixture(48, 1); DB.vp_games = []; var g1 = await game(starts[i][1], starts[i][2], 'trivia');
    DB = fixture(48, 1); var b1 = await button(starts[i][1], starts[i][2]);
    check(starts[i][0] + ': both lobbies open, Start is past the hold, no grey button', l1.status === 200 && l2.status === 200 && g1.status !== 403 && b1.status === 200 && !b1.body.held, [l1, l2, g1, b1]);
  }
  DB = fixture(48, 1); clear(); x = await lobby(OWNER, 'run', 'trivia');
  check('the pub\'s owner is never asked this rule (the pub\'s own rules answer, as before)', !holdCode(x), x);
  var plainAt = open.filter(function (c) { return c[1] === PLAIN; })[0][2];
  DB = fixture(48, 1); clear(); x = [await lobby(PLAIN, plainAt, 'trivia'), await button(PLAIN, plainAt)];
  check('a host-role login that is no host plan\'s is never asked it either', !holdCode(x[0]) && !(x[1].body.held && x[1].body.held.trivia === PAUSED), x);
  DB = fixture(1, 3); x = [await lobby(PAUSE, 'pause', 'trivia'), await button(PAUSE, 'pause')]; DB.vp_games = []; x.push(await game(PAUSE, 'pause', 'trivia'));
  check('paused an hour ago in the middle of its night: the next round\'s lobby opens, Start is past the hold, the button works', x[0].status === 200 && x[0].body.session_id === S.pause && !x[1].body.held && !holdCode(x[2]), x);
  DB = fixture(1, 3); clear(); x = await lobby(PAUSE, 'pause', 'trivia');
  check('paused an hour ago, that night closed: a new night is refused', holdCode(x) && DB.vp_sessions.length === 0, x);
  DB = fixture(48, 1); clear(); x = await lobby(PEND, 'pend', 'trivia', { demo: true });
  check('a host setting up asks for the demo: refused with the words (its TV would get no key), nothing made', holdCode(x) && x.body.error === PENDING && DB.vp_sessions.length === 0, x);
  DB = fixture(48, 1); clear(); x = await lobby(RUN, 'run', 'trivia', { demo: true });
  check('a running host\'s demo opens as before', x.status === 200, x);
  DB = fixture(48, 1); clear(); x = [await lobby(OFF, 'off', 'raffle')];
  check('a Live host with hand billing off: the pub\'s raffle is still held, as before', x[0].status === 403 && x[0].body.code === 'host_plan_not_running', x);
  ENV.VPH_HOST_PLAN = ''; DB = fixture(48, 1); clear(); x = await lobby(PAUSE, 'pause', 'trivia'); ENV.VPH_HOST_PLAN = '1';
  check('the host plan switch off: the lobby opens as before', x.status === 200, x);

  /* ---------------------------------------------------------------- 7. the room ticket and the running game */
  section('7. the room ticket and the running game (A21 S3)');
  ENV.ROOM = {}; roomTicketMake = async function (e, name) { return { ticket: 'TICKET ' + name, exp: 1 }; };
  async function pair(uid, k, open) {   // a live question at every pub: the running game's answer carries its correct index
    DB.vp_trivia_games = KEYS.map(function (q) { return { game_id: G[q], question_set_id: U(700), current_seq: 1, phase: 'asking' }; });
    DB.vp_questions = [{ id: U(701), set_id: U(700), seq: 1, correct_index: 2 }]; DB.vp_trivia_answers = []; DB.vp_players = [];
    WHO = uid; var t;
    try { t = await handleRoomTicket({ url: 'https://game.example/room/ticket?room=' + roomVenueRooms('pub-' + k)[0] + '&venue=pub-' + k, headers: { get: function () { return null; } } }, ENV, json); } catch (e) { t = { status: e.status || 500, body: { error: String(e.message || e) } }; }
    return [t, await ask(handleHostRunning, uid, { venue_id: V[k], format: 'trivia' })];
  }
  function neither(q, code) { return q.every(function (z) { return z.status === 403 && z.body.code === code; }) && JSON.stringify(q).indexOf('TICKET') < 0 && JSON.stringify(q).indexOf('"ci"') < 0; }
  function both(q) { return q[0].status === 200 && /^TICKET vp-/.test(q[0].body.ticket) && q[1].status === 200 && !!q[1].body.running && q[1].body.running.current.ci === 2; }
  for (i = 0; i < held.length; i++) { DB = fixture(48, 1); x = await pair(held[i][1], held[i][2]); check(held[i][0] + ': no room ticket, no running game', neither(x, held[i][3]), x); }
  for (i = 0; i < open.length; i++) {
    DB = fixture(48, 1); x = await pair(open[i][1], open[i][2]);
    check(open[i][0] + ': both, as before', both(x), x);
  }
  DB = fixture(1, 3); x = await pair(PAUSE, 'pause'); check('paused an hour ago mid-night: the tablet can reload, both answer', both(x), x);
  DB = fixture(7, 9); x = await pair(PAUSE, 'pause'); check('7 hours after the hold: neither', neither(x, 'host_plan_not_running'), x);
  DB = fixture(48, 1); x = await pair(STRANGER, 'run'); check('a stranger is refused by the staff check, as before', x[0].status === 403 && x[1].status === 403 && !x[0].body.code, x);
  ENV.VPH_HOST_PLAN = ''; DB = fixture(48, 1); x = await pair(PAUSE, 'pause'); ENV.VPH_HOST_PLAN = '1'; check('the host plan switch off: both, as before', both(x), x);
})().catch(function (e) { bad++; print('  FAIL crashed: ' + e + '\n' + (e && e.stack)); }).then(function () {
  print('');
  if (bad) print(bad + ' of ' + ran + ' CHECKS FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
});
