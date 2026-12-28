/* A HELD HOST PLAN LOGIN READS NO PLAYER NAMES AND GETS NO TV KEY (audit 28 Dec 2026, B1 and B2; migration 278;
   ~/venue-enrich/builds/held-host-reads-28dec.md). Held = paused, setting up, ended, HQ billing off, another host's pub, a team
   host not given the pub: a pause keeps the host's staff row, so every check that asks only for a staff row lets it in.

     1. reads migration 278: guard, one transaction, the refusals, both changes, the check after, the rollback, NOT RUN;
     2. RUNS the browser's read of vp_session_events as a model built from the live grants and policies before 278 and 278's own statements, with the
        rows written by the real emitEvent; before 278 is the CONTROL (the paused host reads the names there);
     3. nothing needs that read: no page names the table or listens for database changes; the realtime trigger is definer;
     4. RUNS the real /host/trivia/board, /host/signing/private and /host/signing/mint with the real requireStaff for every kind
        of login: held is refused, everybody else answers as before;
     5. a night open before the hold began finishes (6 hours); one opened after it does not.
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
    ['a host with HQ billing off', OFF, 'off', 'host_plan_not_running'], ['an ended host, staff row left behind', ENDED, 'end', 'host_pub_not_on_plan'],
    ['a running host at another host\'s pub', RUN, 'b', 'host_pub_not_on_plan'], ['a team host not given the pub', MATENOT, 'run2', 'host_pub_not_on_plan']];
  for (i = 0; i < held.length; i++) { DB = fixture(48, 1); var h = await three(held[i][1], held[i][2]); check(held[i][0] + ': board, key and mint refused, no name and no key in the answer', allRefused(h, held[i][3]), codes(h)); }
  var open = [['the running host', RUN, 'run'], ['its team host given the pub', MATE, 'run'], ['host B at its own pub', B, 'b'], ['the pub\'s owner at the paused host\'s pub', OWNER, 'pause'], ['HQ (View as)', HQ, 'pause'],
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
  var mid = [['the paused host', PAUSE, 'pause'], ['its team host', MATEP, 'pause'], ['a host whose billing HQ switched off', OFF, 'off']];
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
  DB = fixture(1, 3); DB.vp_host_accounts.forEach(function (a) { a.updated_at = null; }); x = await three(PAUSE, 'pause');
  check('no readable time on the host row: refused', allRefused(x, 'host_plan_not_running'), codes(x));
})().catch(function (e) { bad++; print('  FAIL crashed: ' + e + '\n' + (e && e.stack)); }).then(function () {
  print('');
  if (bad) print(bad + ' of ' + ran + ' CHECKS FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
});
