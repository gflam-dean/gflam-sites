/* THE 4 HOUR SIGN-IN LIMIT, ENFORCED BY BOTH WORKERS (security breaker, 20 Dec 2026; open since the 13 Nov audit, A4).

   Dean, 7 Aug 2026: a host or venue login holds opt-in player data, so it must time out and sign in again (memory
   venueplay-host-login-timeout: compliance, keep it). Until now only the browser enforced it (vp-session.js, the
   vpShiftStart clock in localStorage). Both Workers took ANY unexpired Supabase access token, and the refresh token
   keeps minting new ones, so a sign-in kept alive past 4 hours (a page with vpShiftStart deleted or reset, a copied
   session, a script) read the player opt-in export days later. Proven on the rig before this fix: a token whose
   sign-in (amr) was 30 days old downloaded the venue's players' emails and mobiles through /account/optin-export.

   THE RULE NOW. Supabase puts the sign-in itself in every access token as amr: [{ method, timestamp }], and a refresh
   keeps it. The earliest amr timestamp is when this sign-in began. Both verifiers (vpaVerifyJWT in the billing Worker,
   verifyJwtHS256 in the game Worker) refuse a token whose sign-in began more than VP_SIGNIN_MAX_S ago: 4 hours plus
   15 minutes, so the browser's own 4 hour sign-out (and its 15 minute warning) always comes first for an honest page.
   A token with no amr, or none that reads as a time, is judged as before: the rule can only ever take access away
   from an old sign-in, never break a fresh one.

   Runs the REAL vpaVerifyJWT, vpbRequireOwner, vpbOptinGate and vpbOptinExport on tools/rig-billing-worker.js, and the
   REAL verifyJwtHS256 lifted from venueplay-game.js. Only the signature check is stood in for (it says "good"): what
   is tested is what each Worker does with a GOOD token. Run from the repo root:  jsc tools/test-signin-4h-server.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 300))); fails++; } }
if (typeof TextDecoder === 'undefined') { TextDecoder = function () {}; TextDecoder.prototype.decode = function (b) { var s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return decodeURIComponent(escape(s)); }; }
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(s)); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
globalThis.crypto = globalThis.crypto || {};
crypto.subtle = { importKey: async function () { return {}; }, verify: async function () { return true; } };
function b64u(s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', o = '', i = 0; s = unescape(encodeURIComponent(s));
  while (i < s.length) { var a = s.charCodeAt(i++), b = s.charCodeAt(i++), c = s.charCodeAt(i++);
    o += B[a >> 2] + B[((a & 3) << 4) | (b >> 4)] + (isNaN(b) ? '' : B[((b & 15) << 2) | (c >> 6)]) + (isNaN(c) ? '' : B[c & 63]); } return o; }
var OWNER = '11111111-1111-4111-8111-111111111111';
var NOW = Math.floor(Date.now() / 1000);
/* amr: an array of [method, seconds ago], or a raw value (anything else) to put in the claim as it is. */
function tok(amr, extra) {
  var claim = Array.isArray(amr) ? amr.map(function (a) { return { method: a[0], timestamp: NOW - a[1] }; }) : amr;
  var p = { sub: OWNER, role: 'authenticated', aud: 'authenticated', iat: NOW - 60, exp: NOW + 3000, session_id: 's-1' };
  if (claim !== undefined) p.amr = claim;
  for (var k in (extra || {})) p[k] = extra[k];
  return b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify(p)) + '.c2ln';
}
ENV.SUPABASE_JWT_SECRET = 'rig';
function world() {
  DB = {};
  DB.vp_platform_admins = [];
  DB.vp_venue_staff = [{ venue_id: 'v1', auth_user_id: OWNER, role: 'owner', is_account_owner: true }];
  DB.vp_venues = [{ id: 'v1', name: 'The Royal', founding_id: 'f1', status: 'active', slug: 'royal', created_at: '2026-01-01T00:00:00Z' }];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royal.com.au', status: 'active', plan: 'monthly', optin_release_approved: true }];
  DB.vp_sessions = [{ id: 's1', venue_id: 'v1' }];
  DB.vp_captures = []; DB.vp_known_players = []; DB.vp_admin_audit = [];
  DB.v_vp_player_optins = [{ venue_id: 'v1', first_name: 'Jane', last_name: 'Citizen', email: 'jane@example.com.au', mobile: '0400000001', postcode: '4000', opted_in_at: '2026-12-01T09:00:00Z' }];
}
function req(t) { return { url: 'https://api/account/optin-export', method: 'POST', text: function () { return Promise.resolve('{}'); }, json: function () { return Promise.resolve({}); },
  headers: { get: function (k) { return k === 'Authorization' ? 'Bearer ' + t : (k === 'cf-connecting-ip' ? '1.2.3.4' : ''); } } }; }

/* The game Worker's verifier, lifted by counting braces, with its own two decoders and httpError. */
var GAME = readFile('venueplay-backend/worker/venueplay-game.js');
function cut(src, name) {
  var m = new RegExp('\\n(?:async\\s+)?function\\s+' + name + '\\s*\\(').exec(src);
  if (!m) return null;
  var i = src.indexOf('{', m.index), d = 0;
  for (var j = i; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) return src.slice(m.index, j + 1); } }
  return null;
}
function httpError(status, msg) { var e = new Error(msg); e.status = status; return e; }
var G = {};
(function () {
  var parts = ['b64urlToString', 'b64urlToBytes', 'verifyJwtHS256'].map(function (n) { return cut(GAME, n); });
  var helper = cut(GAME, 'signInTooOld');
  var consts = (GAME.match(/\nconst VP_SIGNIN_MAX_S = [^\n]*/) || [''])[0];
  G.ok = parts.every(Boolean);
  if (G.ok) G.verify = new Function('httpError', 'fetchJwks', '_gameJwks', consts + '\n' + (helper || '') + '\n' + parts.join('\n') + '\nreturn verifyJwtHS256;')(httpError, async function () { return []; }, null);
})();
async function gameSays(t) {
  try { var p = await G.verify(t, 'rig', null); return p && p.sub ? 'ok' : 'none'; }
  catch (e) { return (e.status || 0) + ' ' + e.message; }
}

(async function () {
  try {
    world();
    print('THE BILLING WORKER (vpaVerifyJWT)');
    check('a sign-in 10 minutes old is accepted', !!(await vpaVerifyJWT(tok([['otp', 600]]), 'rig', ENV)));
    check('a sign-in 3 h 59 min old is accepted', !!(await vpaVerifyJWT(tok([['otp', 4 * 3600 - 60]]), 'rig', ENV)));
    check('a sign-in 4 h 10 min old is still accepted (the browser signs out at 4 h; this is its 15 minute grace)', !!(await vpaVerifyJWT(tok([['otp', 4 * 3600 + 600]]), 'rig', ENV)));
    check('a sign-in 4 h 16 min old is REFUSED', (await vpaVerifyJWT(tok([['otp', 4 * 3600 + 960]]), 'rig', ENV)) === null);
    check('a sign-in 10 hours old is REFUSED', (await vpaVerifyJWT(tok([['otp', 10 * 3600]]), 'rig', ENV)) === null);
    check('the EARLIEST amr is the sign-in: a refresh or re-check stamped later does not make an old sign-in new',
      (await vpaVerifyJWT(tok([['otp', 6 * 3600], ['token_refresh', 60]]), 'rig', ENV)) === null);
    /* AMR ORDER (review r1 S3): GoTrue lists amr NEWEST first, so a check that read amr[0] would see the refresh or re-check
       and pass an old sign-in. Every order must come to the same answer: the earliest time decides. */
    check('newest-first (as Supabase sends it): a fresh claim listed first and a 6 h old sign-in second is REFUSED',
      (await vpaVerifyJWT(tok([['token_refresh', 60], ['otp', 6 * 3600]]), 'rig', ENV)) === null);
    check('mixed order: the old sign-in in the middle is still found and REFUSED',
      (await vpaVerifyJWT(tok([['totp', 2 * 3600], ['otp', 6 * 3600], ['token_refresh', 60]]), 'rig', ENV)) === null);
    check('newest-first, all inside 4 h: accepted (the order never makes a fresh sign-in old)',
      !!(await vpaVerifyJWT(tok([['token_refresh', 60], ['otp', 1800]]), 'rig', ENV)));
    check('a token with no amr is judged as before (accepted while unexpired)', !!(await vpaVerifyJWT(tok(undefined), 'rig', ENV)));
    check('an amr that is not a list, or holds no time, is judged as before', !!(await vpaVerifyJWT(tok('otp'), 'rig', ENV)) && !!(await vpaVerifyJWT(tok([{ method: 'otp' }]), 'rig', ENV)));
    check('a sign-in time in the future (a skewed clock) is not refused', !!(await vpaVerifyJWT(tok([['otp', -300]]), 'rig', ENV)));
    check('an expired token is still refused, whatever its sign-in', (await vpaVerifyJWT(tok([['otp', 60]], { exp: NOW - 5 }), 'rig', ENV)) === null);

    print('THE PLAYER EXPORT, END TO END');
    var o = await vpbRequireOwner(req(tok([['otp', 10 * 3600]])), ENV);
    check('vpbRequireOwner: a 10-hour-old sign-in is told to sign in again (401), never handed the account', o.status === 401 && !o.venues, o);
    var r = await vpbOptinExport(req(tok([['otp', 30 * 86400]])), ENV, J);
    check('/account/optin-export: a 30-day-old sign-in gets a 401 and NO player details', r.status === 401 && !/jane@example|0400000001/.test(JSON.stringify(r.body)), r);
    var fresh = await vpbOptinExport(req(tok([['otp', 1800]])), ENV, J);
    check('/account/optin-export: the owner 30 minutes into their sign-in still gets the file', fresh.status === 200 && /jane@example\.com\.au/.test(String(fresh.body && fresh.body.csv)), fresh);
    DB.vp_platform_admins = [{ auth_user_id: OWNER, role: 'owner', label: 'Dean' }];
    var hq = await vpaRequireAdmin(req(tok([['otp', 5 * 3600]])), ENV, ['owner']);
    check('HQ (vpaRequireAdmin) is held to the same 4 hours: HQ reaches every venue\'s players', hq.status === 401, hq);

    print('THE GAME WORKER (verifyJwtHS256, the gate in front of every /host route)');
    check('the game Worker\'s verifier is still there to lift', G.ok);
    check('a sign-in 10 minutes old is accepted', (await gameSays(tok([['otp', 600]]))) === 'ok');
    check('a sign-in 4 h 10 min old is accepted (grace)', (await gameSays(tok([['otp', 4 * 3600 + 600]]))) === 'ok');
    var old = await gameSays(tok([['otp', 4 * 3600 + 960]]));
    check('a sign-in 4 h 16 min old is refused with a 401 that says sign in again', /^401 /.test(old) && /sign in again/i.test(old), old);
    check('the earliest amr decides here too', /^401 /.test(await gameSays(tok([['otp', 9 * 3600], ['token_refresh', 60]]))));
    check('newest-first (as Supabase sends it) is refused here too', /^401 /.test(await gameSays(tok([['token_refresh', 60], ['otp', 9 * 3600]]))));
    check('mixed order: the old sign-in in the middle is found here too', /^401 /.test(await gameSays(tok([['totp', 2 * 3600], ['otp', 9 * 3600], ['token_refresh', 60]]))));
    check('newest-first, all inside 4 h: accepted here too', (await gameSays(tok([['token_refresh', 60], ['otp', 1800]]))) === 'ok');
    check('no amr: judged as before', (await gameSays(tok(undefined))) === 'ok');

    print('A NIGHT CLOSED AFTER THE LIMIT IS KEPT FOR THE NEXT SIGN-IN (review r1 S2)');
    /* vp-session.js closeOpenSessions read any answer below 500 as final. A tablet that wakes past 4 h 15 and sends the close
       gets the Worker's sign-in-age 401: the id was dropped, and the night stayed open until the 3am sweep. Now that one 401
       keeps the id flagged closing, so the next sign-in's retryPendingCloses closes it with a fresh token. Any other 401
       (a bad or foreign token) stays final, as before. Run from the shipped file against stubs. */
    var SESS = readFile('venueplay/app/vp-session.js');
    function liftS(name) { var i = SESS.indexOf('function ' + name + '('); if (i < 0) throw new Error('vp-session.js lost ' + name);
      var d = 0, k = SESS.indexOf('{', i); do { if (SESS[k] === '{') d++; else if (SESS[k] === '}') d--; k++; } while (d > 0 && k < SESS.length); return SESS.slice(i, k) + '\n'; }
    function closeWorld(status, words) {
      var W = { store: {}, sent: 0, status: status, words: words, uid: 'u1', now: 5000000 };
      var src = ['readOpenSessions', 'writeOpenSessions', 'currentUid', 'noteOpenSession', 'stampMine', 'heldByAnotherPage', 'closeOpenSessions', 'closeSession', 'retryPendingCloses'].map(liftS).join('\n');
      W.api = new Function('W', 'var OPEN_KEY="vpOpenSessions", LEGACY_KEY="vpOpenSession", GAME_API="https://w", HELD_FOR_MS=60000, STAMP_EVERY_MS=20000;' +
        'var _mine={}, _stampIv=null, _ctx={ user:{ id:W.uid } };' +
        'var localStorage={ getItem:function(k){ return k in W.store ? W.store[k] : null; }, setItem:function(k,v){ W.store[k]=String(v); }, removeItem:function(k){ delete W.store[k]; } };' +
        'var Date={ now:function(){ return W.now; } }; function setInterval(){ return 1; } function clearInterval(){}' +
        'function getClient(){ return { auth:{ getSession:function(){ return Promise.resolve({ data:{ session:{ access_token:"t", user:{ id:W.uid } } } }); } } }; }' +
        'function fetch(u, o){ W.sent++; var st=W.status, w=W.words; return Promise.resolve({ status:st, ok:st<300, text:function(){ return Promise.resolve(JSON.stringify({ error:w })); }, json:function(){ return Promise.resolve({ error:w }); } }); }' +
        src + ';return { note:noteOpenSession, closeOne:closeSession, retry:retryPendingCloses, list:readOpenSessions };')(W);
      return W;
    }
    async function closeFlow(status, words) {
      var W = closeWorld(status, words);
      W.api.note('S9', 'v1');
      await W.api.closeOne('S9');
      var kept = W.api.list().filter(function (r) { return r.id === 'S9' && r.closing; }).length === 1;
      W.status = 200; W.words = '';
      await W.api.retry();
      return { kept: kept, retried: W.sent === 2, gone: W.api.list().length === 0 };
    }
    var aged = await closeFlow(401, 'Your sign-in has timed out after 4 hours. Sign in again.');
    check('a close refused for an old sign-in is KEPT, flagged closing (not dropped)', aged.kept, aged);
    check('...and the next sign-in\'s retry sends it again and it is closed', aged.retried && aged.gone, aged);
    var foreign = await closeFlow(401, 'Bad token signature');
    check('any other 401 is still final: the id is dropped and never resent', !foreign.kept && !foreign.retried, foreign);
    var done = await closeFlow(200, '');
    check('a close that worked is dropped as before', !done.kept && !done.retried, done);
    var sick = await closeFlow(503, 'down');
    check('a 5xx is kept and retried as before', sick.kept && sick.retried && sick.gone, sick);
    var GW = readFile('venueplay-backend/worker/venueplay-game.js');
    check('the page matches the Worker\'s own words for the sign-in-age refusal', /throw httpError\(401, 'Your sign-in has timed out after 4 hours\. Sign in again\.'\)/.test(GW) && /sign-in has timed out/.test(SESS));
    print('ONE LIMIT, ONE NUMBER');
    var API = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
    var a = (API.match(/\nconst VP_SIGNIN_MAX_S = ([^;]+);/) || [])[1], g = (GAME.match(/\nconst VP_SIGNIN_MAX_S = ([^;]+);/) || [])[1];
    check('both Workers say the same limit, 4 h 15 min', !!a && a === g && eval(a) === 4 * 3600 + 15 * 60, [a, g]);
    var sess = readFile('venueplay/app/vp-session.js');
    check('the browser still signs out at 4 hours, before the Workers would refuse', /var SHIFT_MAX\s*=\s*4 \* 3600 \* 1000;/.test(sess));
  } catch (e) { fails++; print('  FAIL threw: ' + (e && e.stack || e)); }
  print(fails ? (fails + ' OF ' + ran + ' CHECKS FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
