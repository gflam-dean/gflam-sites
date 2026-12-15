/* "NOT MY NUMBER" CODES THROUGH THE venueplay-sms HOOK (15 Dec 2026, agreed-but-off row 10: change number by text, Dean
   types nothing). RUN, both Workers at once, each in its own JavaScriptCore realm:
     G = the REAL venueplay-game.js on tools/rig-game-worker.js (tools/test-one-number.js's own harness)
     H = the REAL venueplay-sms-hook.js (sms-hook-caps.test.js's own harness: its RFC 4231-proven HMAC, its fake store)
   The game Worker's SMS_HOOK service binding is a fake whose fetch hands the very request (headers, body, signature) to
   the hook Worker's fetch, so every signature here is checked by the hook's own verifySignature.

     1. the road: hook settings on the game Worker = the code goes through the hook (vpnum_ id, signed), never through a
        Mobile Message login on the game Worker even when one is there; the code the hook texts is the one the game
        Worker checks; the number is swapped. No hook settings and no login = still off
     2. fail closed: the hook without NUMBER_HOOK_SECRET, or a different secret, refuses (401) and the player is told,
        nothing is texted; staging never uses the binding
     3. what the game secret can do, and nothing more: only a vpnum_ id; only a six-digit code; only user.phone; only an
        Australian mobile, whatever SMS_COUNTRY says; a body that claims "signed in before" is still new to the caps;
        ALLOW_UNSIGNED never opens the door; the number source has its own caps and spends nobody else's
     4. the security review (builds/review-change-number-text-15dec.md): M1 the sign-in secret is refused on vpnum_; N3 the
        game Worker's setting is NUMBER_HOOK_SECRET (an outbox-guard send key); S1 the door is counted first whatever
        SMS_CAPS says, and refused with no store or a guard fault; S2 its own per-number count (3), never a sign-up's,
        and the game Worker counts texts, Send again included; N1 one send per signed id (round 2: across any clock
        window and midnight); N2 "Didn't ask for it?"
     5. review-r8-whole-15dec N1: NUMBER_HOOK_SECRET with the sign-in secret's value shuts the number door on both Workers
   Run from the repo root:  jsc venueplay-backend/worker/sms-number-door.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function prefix(f, marker) { var s = readFile(f); var i = s.indexOf(marker || '\n(async function () {'); if (i < 0) throw new Error('no harness in ' + f); return s.slice(0, i); }

var H = $262.createRealm(), G = $262.createRealm();
H.evalScript('var print = function () {};');   // the harness's own two proof lines stay quiet; its checks are re-made below
H.evalScript(prefix('venueplay-backend/worker/sms-hook-caps.test.js'));
G.evalScript(prefix('tools/test-one-number.js'));
var h = H.global, g = G.global;
check('both real Workers loaded (the hook\'s fetch, the game\'s number routes)', !!(h.WORKER && typeof h.WORKER.fetch === 'function') && typeof g.handleNumberStart === 'function' && typeof g.numberChangeHookSend === 'function');
check('the hook harness\'s HMAC is the RFC 4231 one (its own proof ran green in its realm)', h.bad === 0 && h.ran === 2, [h.ran, h.bad]);

/* G gets a real HMAC (the hook harness's) and real base64, so its signatures are real ones */
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
g.btoa = function (s) { var o = '', i = 0; while (i < s.length) { var a = s.charCodeAt(i++), b = s.charCodeAt(i++), c = s.charCodeAt(i++);
  var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (isNaN(b) ? '=' : B64[(n >> 6) & 63]) + (isNaN(c) ? '=' : B64[n & 63]); } return o; };
g.atob = function (s) { s = String(s).replace(/=+$/, ''); if (/[^A-Za-z0-9+\/]/.test(s)) throw new Error('bad base64'); var o = '', bits = 0, n = 0;
  for (var i = 0; i < s.length; i++) { n = (n << 6) | B64.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; };
g.TextEncoder = function () {}; g.TextEncoder.prototype.encode = function (s) { return h._utf8(s); };
g.crypto.subtle.importKey = function (fmt, bytes) { return Promise.resolve({ _k: bytes }); };
g.crypto.subtle.sign = function (alg, key, data) { return Promise.resolve(h._hmac(key._k, data).buffer); };

var S_SIGNIN = g.btoa('the-sign-in-secret-0123456789ab'), S_NUMBER = g.btoa('the-game-number-secret-987654321');
var HOOK_ENV = null, BIND = [];
function hookEnv(extra) { var e = h.capsEnv('on'); delete e.ALLOW_UNSIGNED; e.SEND_SMS_HOOK_SECRET = S_SIGNIN; e.NUMBER_HOOK_SECRET = S_NUMBER; for (var k in (extra || {})) { if (extra[k] === null) delete e[k]; else e[k] = extra[k]; } return e; }
/* the service binding: the game Worker's request, as sent, into the hook Worker */
var binding = { fetch: async function (url, init) {
  var hd = {}; Object.keys(init.headers || {}).forEach(function (k) { hd[k.toLowerCase()] = init.headers[k]; });
  BIND.push({ url: String(url), headers: hd, body: String(init.body) });
  h.NOW = g.Date.now(); h.CALLS = []; h.LOGS = []; h.PENDING = [];
  var req = { method: 'POST', url: String(url), headers: { get: function (k) { return hd[String(k).toLowerCase()] || null; } }, text: function () { return Promise.resolve(String(init.body)); } };
  var r = await h.WORKER.fetch(req, HOOK_ENV, h.CTX);
  await Promise.all(h.PENDING);
  return { ok: r.status >= 200 && r.status < 300, status: r.status };
} };
function hookTexts() { return h.CALLS.filter(function (c) { return c.which === 'mm'; }).map(function (c) { return JSON.parse(c.body).messages[0]; }); }
function gameOn(extra) {
  var E = g.ENV; delete E.MOBILEMESSAGE_USERNAME; delete E.MOBILEMESSAGE_PASSWORD; delete E.VP_ENV;
  E.NUMBER_CHANGE_SMS_ON = 'on'; delete E.SEND_SMS_HOOK_SECRET; E.SEND_SMS_HOOK_URL = 'https://venueplay-sms.example/'; E.NUMBER_HOOK_SECRET = S_NUMBER; E.SMS_HOOK = binding;
  for (var k in (extra || {})) { if (extra[k] === null) delete E[k]; else E[k] = extra[k]; }
}
function gameHookOff() { ['SEND_SMS_HOOK_URL', 'SEND_SMS_HOOK_SECRET', 'NUMBER_HOOK_SECRET', 'SMS_HOOK', 'VP_ENV'].forEach(function (k) { delete g.ENV[k]; }); }
async function hookDirect(env, id, body, secret, tsAt) {
  /* a request straight at the hook, signed by the hook harness's HMAC with the secret given (null = unsigned) */
  h.CALLS = []; h.LOGS = []; h.PENDING = [];
  var ts = String(Math.floor((tsAt || h.NOW) / 1000));
  var hd = { 'webhook-id': id, 'webhook-timestamp': ts };
  if (secret) hd['webhook-signature'] = 'v1,' + g.btoa(String.fromCharCode.apply(null, Array.prototype.slice.call(h._hmac(h._utf8(g.atob(secret)), h._utf8(id + '.' + ts + '.' + body)))));
  var req = { method: 'POST', url: 'https://venueplay-sms.example/', headers: { get: function (k) { return hd[String(k).toLowerCase()] || null; } }, text: function () { return Promise.resolve(body); } };
  var r = await h.WORKER.fetch(req, env, h.CTX);
  await Promise.all(h.PENDING);
  return { status: r.status, sent: hookTexts(), logs: h.LOGS.join(' | ') };
}
function nb(phone, otp, extraUser) { var u = { phone: phone }; for (var k in (extraUser || {})) u[k] = extraUser[k]; return JSON.stringify({ user: u, sms: { otp: otp } }); }

(async function () {
  print('1. THE ROAD: THROUGH THE HOOK');
  g.world(); gameHookOff(); h.TABLE = {}; h.TICKETS = [];
  HOOK_ENV = hookEnv();
  var s1 = await g.open(g.VENUE);
  var j = await g.call(g.handleJoin, { code: s1.join_code, name: 'Sarah', pid: g.pid(), first_name: 'Sarah', mobile: '0412345123', marketing_optin: true });
  var KEY = j.body.known_key;
  g.ENV.NUMBER_CHANGE_SMS_ON = 'on';
  var jk = await g.call(g.handleJoinKnown, { code: s1.join_code, keys: [KEY] });
  check('switch on, but no hook settings and no Mobile Message login: still off (no "Not my number", start 503)', jk.body.known.change_number === false && (await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000456' })).status === 503 && BIND.length === 0);
  gameOn({ MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p' });
  delete g.ENV.NUMBER_CHANGE_SMS_ON;
  check('hook settings but the switch off: still off', (await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000456' })).status === 503 && BIND.length === 0);
  g.ENV.NUMBER_CHANGE_SMS_ON = 'on';
  jk = await g.call(g.handleJoinKnown, { code: s1.join_code, keys: [KEY] });
  check('switch on with the hook settings: "Not my number" offered', jk.body.known.change_number === true, JSON.stringify(jk.body.known));
  var st = await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412 000 456' });
  var T = hookTexts();
  check('start: ok, ONE request through the binding, and the game Worker\'s own Mobile Message login is not used even though it is there', st.status === 200 && BIND.length === 1 && g.TEXTS.length === 0, JSON.stringify([st, BIND.length, g.TEXTS.length]));
  check('the hook texted it once, to the NEW number, from venueplay', T.length === 1 && T[0].to === '+61412000456' && T[0].sender === 'venueplay', JSON.stringify(T));
  check('the signed id starts vpnum_ and the hook counted it as source number, a new number', /^vpnum_[0-9a-f]{32}$/.test(BIND[0].headers['webhook-id']) && /source=number known=no/.test(h.LOGS.join(' ')), BIND[0].headers['webhook-id'] + ' ' + h.LOGS.join(' | '));
  var sent = JSON.parse(BIND[0].body);
  check('the body is the new number and a six-digit code, nothing else (no name, no old number)', JSON.stringify(Object.keys(sent.user)) === '["phone"]' && sent.user.phone === '+61412000456' && /^[0-9]{6}$/.test(sent.sms.otp) && BIND[0].body.indexOf('345123') < 0, BIND[0].body);
  var CODE = g.codeIn(T[0]);
  check('the text carries that same code', CODE === sent.sms.otp, [CODE, sent.sms.otp]);
  var ch = g.DB.vp_number_changes[0];
  check('only a hash of the code is kept', JSON.stringify(g.DB.vp_number_changes).indexOf(CODE) < 0 && ch.code_hash === (await g.sha256Hex('vpnc:' + ch.id + ':' + CODE)));
  var v = await g.call(g.handleNumberVerify, { keys: [KEY], change_id: ch.id, sms_code: CODE });
  check('the code from the hook\'s text changes the number', v.status === 200 && g.DB.vp_known_players[0].mobile === '+61412000456', JSON.stringify(v));

  print('2. FAIL CLOSED');
  g.later(31000); BIND.length = 0;
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: null });
  st = await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000789' });
  check('the hook without NUMBER_HOOK_SECRET refuses (401): the player is told, nothing texted', st.status === 502 && !st.body.change_id && hookTexts().length === 0 && BIND.length === 1, JSON.stringify(st));
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: g.btoa('some-other-secret-entirely-xyz') });
  g.later(31000);
  st = await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000788' });
  check('a different secret: refused, nothing texted', st.status === 502 && hookTexts().length === 0, JSON.stringify(st));
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: null, ALLOW_UNSIGNED: 'true', SEND_SMS_HOOK_SECRET: null });
  var x = await hookDirect(HOOK_ENV, 'vpnum_aa', nb('+61412000787', '123456'), null);
  check('ALLOW_UNSIGNED=true never opens the number door (an unsigned vpnum_ is refused)', x.status === 401 && x.sent.length === 0, x.status);
  HOOK_ENV = hookEnv();
  gameOn({ NUMBER_HOOK_SECRET: 'not base64 at all!' });
  g.later(31000); BIND.length = 0;
  st = await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000786' });
  check('a broken secret on the game Worker: nothing sent, the player is told', st.status === 502 && BIND.length === 0, JSON.stringify(st));
  gameOn({ VP_ENV: 'staging', NUMBER_HOOK_SECRET: 'staging-' + S_NUMBER });
  var WIRE = [], under = g.fetch;
  g.fetch = function (url, opts) { if (/venueplay-sms\.example/.test(String(url))) { WIRE.push(String(url)); return Promise.resolve({ ok: true, status: 200 }); } return under(url, opts); };
  g.later(31000); BIND.length = 0;
  st = await g.call(g.handleNumberStart, { keys: [KEY], mobile: '0412000785' });
  g.fetch = under;
  check('staging: the binding is never used (the URL fetch, which the outbox guard holds, instead)', BIND.length === 0 && WIRE.length === 1, JSON.stringify([BIND.length, WIRE.length, st.status]));
  gameOn();
  g.world();   // the old road is tools/test-one-number.js's: with no hook settings, a Mobile Message login on this Worker
  g.on(); gameHookOff();
  var s2 = await g.open(g.VENUE);
  var j2 = await g.call(g.handleJoin, { code: s2.join_code, name: 'Ann', pid: g.pid(), first_name: 'Ann', mobile: '0412345999' });
  BIND.length = 0;
  st = await g.call(g.handleNumberStart, { keys: [j2.body.known_key], mobile: '0412000111' });
  check('no hook settings: the old road (this Worker\'s Mobile Message login), nothing through the binding', st.status === 200 && g.TEXTS.length === 1 && BIND.length === 0, JSON.stringify(st));

  print('3. WHAT THE GAME SECRET CAN DO, AND NOTHING MORE');
  HOOK_ENV = hookEnv(); h.TABLE = {}; h.TICKETS = [];
  x = await hookDirect(HOOK_ENV, 'vpnum_ok1', nb('+61412000201', '654321'), S_NUMBER);
  check('control: a vpnum_ request signed with the game secret is sent', x.status === 200 && x.sent.length === 1 && /code is 654321/.test(x.sent[0].message), JSON.stringify(x));
  x = await hookDirect(HOOK_ENV, 'msg_abc', nb('+61412000202', '654321'), S_NUMBER);
  check('the game secret cannot sign a Supabase-shaped id (401)', x.status === 401 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vpstart_abc', nb('+61412000203', '654321'), S_NUMBER);
  check('nor a venue sign-up id (vpstart_)', x.status === 401 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vphost_abc', nb('+61412000204', '654321'), S_NUMBER);
  check('nor a host sign-up id (vphost_)', x.status === 401 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vpnum_t1', nb('+61412000205', 'Visit evil.example now'), S_NUMBER);
  check('the code must be six digits: words are refused, nothing sent', x.status === 400 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vpnum_t2', nb('+61412000206', '1234567'), S_NUMBER);
  check('...seven digits too', x.status === 400 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vpnum_t3', JSON.stringify({ user: { new_phone: '+61412000207' }, sms: { otp: '123456' } }), S_NUMBER);
  check('only user.phone: a number in new_phone is not texted', x.status === 400 && x.sent.length === 0, x.status);
  x = await hookDirect(hookEnv({ SMS_COUNTRY: 'off' }), 'vpnum_t4', nb('+447700900123', '123456'), S_NUMBER);
  check('only an Australian mobile, even with SMS_COUNTRY off', x.status === 400 && x.sent.length === 0, x.status);
  x = await hookDirect(HOOK_ENV, 'vpnum_t5', nb('+61412000208', '123456', { last_sign_in_at: '2026-11-01T00:00:00Z', phone_confirmed_at: '2026-11-01T00:00:00Z' }), S_NUMBER);
  check('a body that claims "signed in before" is still new to the caps', x.status === 200 && /source=number known=no/.test(x.logs) && /fields=phone /.test(x.logs + ' '), x.logs);
  h.seed('sms:src:number:h', 3600, 30);
  x = await hookDirect(HOOK_ENV, 'vpnum_t6', nb('+61412000209', '123456'), S_NUMBER);
  check('the number source has its own hourly cap (30): over it, refused', x.status === 429 && /source=number/.test(x.logs) && /rule=sourceHour/.test(x.logs), x.logs);
  h.TABLE = {}; h.seed('sms:src:number:d', 86400, 120);
  x = await hookDirect(HOOK_ENV, 'vpnum_t7', nb('+61412000210', '123456'), S_NUMBER);
  check('...and its own daily cap (120)', x.status === 429 && /rule=sourceDay/.test(x.logs), x.logs);
  x = await hookDirect(HOOK_ENV, 'vphost_t8', nb('+61412000211', '123456'), S_SIGNIN);
  check('a spent number source spends nobody else\'s: a host sign-up code still goes', x.status === 200 && /source=host/.test(x.logs), x.logs);
  h.TABLE = {}; h.seed('sms:src:auth:h', 3600, 120);
  x = await hookDirect(HOOK_ENV, 'vpnum_t9', nb('+61412000212', '123456'), S_NUMBER);
  check('and a spent Supabase sign-in source does not stop a number code', x.status === 200 && /source=number/.test(x.logs), x.logs);
  x = await hookDirect(HOOK_ENV, 'vpnum_t10', nb('+61412000213', '123456'), S_SIGNIN);
  check('M1: a vpnum_ signed with the SIGN-IN secret is refused (401): the number door takes NUMBER_HOOK_SECRET only', x.status === 401 && x.sent.length === 0, x.status);
  check('no log line holds a number or a code', !/412000|123456|654321/.test(h.LOGS.join(' ')), h.LOGS.join(' | '));


  print('4. REVIEW FIXES (15 Dec 2026, builds/review-change-number-text-15dec.md)');
  /* M1: the sign-in secret copied onto the game Worker by mistake fails closed */
  g.world(); h.TABLE = {}; h.TICKETS = []; BIND.length = 0;
  HOOK_ENV = hookEnv();
  var s4 = await g.open(g.VENUE);
  var k4 = (await g.call(g.handleJoin, { code: s4.join_code, name: 'Bo', pid: g.pid(), first_name: 'Bo', mobile: '0412345444' })).body.known_key;
  gameOn({ NUMBER_HOOK_SECRET: S_SIGNIN });
  st = await g.call(g.handleNumberStart, { keys: [k4], mobile: '0412000301' });
  check('M1: the sign-in secret put on the game Worker by mistake: refused at the hook, the player told, nothing texted', st.status === 502 && BIND.length === 1 && hookTexts().length === 0, JSON.stringify(st));
  /* N3: the game Worker's setting is NUMBER_HOOK_SECRET; the sign-in secret's name does nothing here */
  gameOn({ NUMBER_HOOK_SECRET: null, SEND_SMS_HOOK_SECRET: S_NUMBER });
  jk = await g.call(g.handleJoinKnown, { code: s4.join_code, keys: [k4] });
  check('N3: SEND_SMS_HOOK_SECRET on the game Worker is not the number road (still off: no "Not my number")', jk.body.known.change_number === false, JSON.stringify(jk.body.known));
  gameOn();
  check('N3: NUMBER_HOOK_SECRET is an outbox-guard send key in every copy (staging needs "staging-" on it)', ['venueplay-backend/worker/venueplay-game.js', 'venueplay-backend/worker/venueplay-sms-hook.js', 'venueplay-backend/worker/venueplay-api-FULL.js', 'venueplay-backend/worker/vp-outbox-guard.js'].every(function (f) { return /sendKeys: \[[^\]]*'NUMBER_HOOK_SECRET'/.test(readFile(f)); }));
  /* S1: the number door is counted first whatever SMS_CAPS says */
  var modes = ['watch', 'off', 'onn'];
  for (var mi = 0; mi < modes.length; mi++) {
    h.TABLE = {}; h.seed('sms:src:number:h', 3600, 30);
    x = await hookDirect(hookEnv({ SMS_CAPS: modes[mi] }), 'vpnum_s1' + mi, nb('+6141200040' + mi, '123456'), S_NUMBER);
    check('S1: SMS_CAPS=' + modes[mi] + ': the number door is still counted first and refused over its hourly cap', x.status === 429 && x.sent.length === 0, x.status + ' ' + x.logs);
  }
  h.TABLE = {};
  x = await hookDirect(hookEnv({ SUPABASE_URL: null }), 'vpnum_s1n', nb('+61412000410', '123456'), S_NUMBER);
  check('S1: no caps store: the number door refuses (503), never sends uncounted', x.status === 503 && x.sent.length === 0, x.status + ' ' + x.logs);
  var realCheck = h.smsgCheck;
  h.smsgCheck = function () { throw new Error('guard fault'); };
  x = await hookDirect(HOOK_ENV, 'vpnum_s1f', nb('+61412000411', '123456'), S_NUMBER);
  var xs = await hookDirect(HOOK_ENV, 'vpstart_s1f', nb('+61412000412', '123456'), S_SIGNIN);
  h.smsgCheck = realCheck;
  check('S1: a fault inside the guard refuses a number-door text (503)', x.status === 503 && x.sent.length === 0, x.status);
  check('S1: ...while a sign-up code still falls back to the country rule and goes, as before', xs.status === 200 && xs.sent.length === 1, xs.status);
  /* S2: the number door's own per-number count; a stranger's sign-up allowance is never spent */
  h.TABLE = {};
  var codes = [];
  for (var q = 0; q < 4; q++) { x = await hookDirect(HOOK_ENV, 'vpnum_s2' + q, nb('+61412000420', '123456'), S_NUMBER); codes.push(x.status); }
  check('S2: three number-door codes a day to one number, the fourth refused', codes.join(',') === '200,200,200,429', codes.join(','));
  x = await hookDirect(HOOK_ENV, 'vpstart_s2', nb('+61412000420', '123456'), S_SIGNIN);
  var xh = await hookDirect(HOOK_ENV, 'vphost_s2', nb('+61412000420', '123456'), S_SIGNIN);
  check('S2: that person\'s own venue and host sign-up codes still go (the number door never spends sms:nd:)', x.status === 200 && xh.status === 200, x.status + ' ' + xh.status);
  check('S2: the door counts under its own key (sms:nnd:), not the sign-up one', Object.keys(h.TABLE).some(function (k) { return k.indexOf('sms:nnd:') === 0; }), Object.keys(h.TABLE).join(' '));
  /* S2 game side: texts, not changes, per new number per day */
  g.world(); h.TABLE = {}; BIND.length = 0; gameOn(); HOOK_ENV = hookEnv();
  var s5 = await g.open(g.VENUE);
  var ka = (await g.call(g.handleJoin, { code: s5.join_code, name: 'Al', pid: g.pid(), first_name: 'Al', mobile: '0412345551' })).body.known_key;
  var kb = (await g.call(g.handleJoin, { code: s5.join_code, name: 'Cy', pid: g.pid(), first_name: 'Cy', mobile: '0412345552' })).body.known_key;
  st = await g.call(g.handleNumberStart, { keys: [ka], mobile: '0412000500' });
  for (q = 0; q < 2; q++) { g.later(31000); await g.call(g.handleNumberStart, { keys: [ka], mobile: '0412000500', change_id: st.body.change_id }); }
  var sentA = BIND.length;
  var stb = await g.call(g.handleNumberStart, { keys: [kb], mobile: '0412000500' });
  check('S2: one change with two Send agains is three texts to that number; another player\'s start to it is refused (texts are counted, not changes)', sentA === 3 && stb.status === 429 && BIND.length === 3, JSON.stringify([sentA, stb.status, BIND.length]));
  BIND.length = 0;
  var sb = await g.call(g.handleNumberStart, { keys: [kb], mobile: '0412000600' });
  var sa = await g.call(g.handleNumberStart, { keys: [ka], mobile: '0412000600' });
  g.later(31000); await g.call(g.handleNumberStart, { keys: [ka], mobile: '0412000600', change_id: sa.body.change_id });
  g.later(31000); var sa3 = await g.call(g.handleNumberStart, { keys: [ka], mobile: '0412000600', change_id: sa.body.change_id });
  check('S2: Send again counts too: two players\' changes to one number, the fourth text that day is refused', sb.status === 200 && sa.status === 200 && sa3.status === 429 && BIND.length === 3, JSON.stringify([sb.status, sa.status, sa3.status, BIND.length]));
  /* N1: one send per signed id */
  h.TABLE = {};
  x = await hookDirect(HOOK_ENV, 'vpnum_n1', nb('+61412000430', '123456'), S_NUMBER);
  var x2 = await hookDirect(HOOK_ENV, 'vpnum_n1', nb('+61412000430', '123456'), S_NUMBER);
  check('N1: the same signed request twice: sent once, the replay refused', x.status === 200 && x2.status === 429 && x2.sent.length === 0, x.status + ' ' + x2.status);
  /* R2-N1 (round 2): the replay block outlives the signature window, across any clock window and across midnight */
  var NOW0 = h.NOW, edge10 = Math.ceil(NOW0 / 600000) * 600000 + 600000;
  h.TABLE = {}; h.NOW = edge10 - 30000;
  x = await hookDirect(HOOK_ENV, 'vpnum_r2a', nb('+61412000440', '123456'), S_NUMBER);
  var tsA = h.NOW; h.NOW = edge10 + 60000;
  x2 = await hookDirect(HOOK_ENV, 'vpnum_r2a', nb('+61412000440', '123456'), S_NUMBER, tsA);
  check('R2-N1: a replay 90 seconds later, across a 10-minute clock boundary (still inside the 5-minute signature window), is refused', x.status === 200 && x2.status !== 200 && x2.sent.length === 0, x.status + ' ' + x2.status);
  var midnight = Math.ceil(NOW0 / 86400000) * 86400000 + 86400000;
  h.TABLE = {}; h.NOW = midnight - 30000;
  x = await hookDirect(HOOK_ENV, 'vpnum_r2b', nb('+61412000441', '123456'), S_NUMBER);
  tsA = h.NOW; h.NOW = midnight + 60000;
  x2 = await hookDirect(HOOK_ENV, 'vpnum_r2b', nb('+61412000441', '123456'), S_NUMBER, tsA);
  check('R2-N1: a replay across 00:00 UTC (signed the day before) is refused', x.status === 200 && x2.status !== 200 && x2.sent.length === 0, x.status + ' ' + x2.status);
  x = await hookDirect(HOOK_ENV, 'vpnum_r2c', nb('+61412000442', '123456'), S_NUMBER);
  check('R2-N1: a fresh request just after midnight is sent', x.status === 200 && x.sent.length === 1, x.status);
  h.NOW = NOW0; h.TABLE = {};
  x = await hookDirect(HOOK_ENV, 'vpnum_n2', nb('+61412000430', '123456'), S_NUMBER);
  /* N2: the safety line */
  check('N2: the number-door text says "Didn\'t ask for it? Ignore this text."', /^Your venueplay code is 123456\. It expires in a few minutes\. Didn't ask for it\? Ignore this text\.$/.test(x.sent[0] && x.sent[0].message) && x.sent[0].message.length <= 160, x.sent[0] && x.sent[0].message);
  xs = await hookDirect(HOOK_ENV, 'vpstart_n2', nb('+61412000431', '123456'), S_SIGNIN);
  check('N2: a sign-in code keeps its own words', xs.sent[0] && xs.sent[0].message === 'Your venueplay code is 123456. It expires in a few minutes.', xs.sent[0] && xs.sent[0].message);

  print('5. THE SAME VALUE IN BOTH SECRETS (review-r8-whole-15dec N1)');
  /* the hook: NUMBER_HOOK_SECRET pasted with the sign-in value shuts the number door, logs once, and sign-in goes on */
  h.NOW = NOW0; h.TABLE = {};
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: S_SIGNIN });
  var e1 = await hookDirect(HOOK_ENV, 'vpnum_eq1', nb('+61412000450', '123456'), S_SIGNIN);
  check('N1 hook: NUMBER_HOOK_SECRET equal to the sign-in secret: a vpnum_ signed with it is refused (401), nothing texted', e1.status === 401 && e1.sent.length === 0, e1.status);
  check('N1 hook: ...and the log says why', /NUMBER_HOOK_SECRET is the same as SEND_SMS_HOOK_SECRET/.test(e1.logs), e1.logs);
  var e2 = await hookDirect(HOOK_ENV, 'vpnum_eq2', nb('+61412000451', '123456'), S_SIGNIN);
  check('N1 hook: a second refusal is still 401 but the why line is logged once per isolate', e2.status === 401 && e2.sent.length === 0 && !/NUMBER_HOOK_SECRET is the same as SEND_SMS_HOOK_SECRET/.test(e2.logs), e2.status + ' ' + e2.logs);
  var e3 = await hookDirect(HOOK_ENV, 'vpstart_eq3', nb('+61412000452', '123456'), S_SIGNIN);
  check('N1 hook: sign-in codes go on as before with the two equal', e3.status === 200 && e3.sent.length === 1, e3.status);
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: 'v1,whsec_' + S_SIGNIN });
  e1 = await hookDirect(HOOK_ENV, 'vpnum_eq4', nb('+61412000453', '123456'), S_SIGNIN);
  check('N1 hook: the same value pasted as Supabase shows it ("v1,whsec_...") is caught too', e1.status === 401 && e1.sent.length === 0, e1.status);
  HOOK_ENV = hookEnv({ SEND_SMS_HOOK_SECRET: g.btoa('old-project-secret-xyz-0123') + ',whsec_' + S_NUMBER.replace(/=+$/, '') });
  e1 = await hookDirect(HOOK_ENV, 'vpnum_eq5', nb('+61412000454', '123456'), S_NUMBER);
  check('N1 hook: one entry of a sign-in list equal to it (padding trimmed): refused', e1.status === 401 && e1.sent.length === 0, e1.status);
  HOOK_ENV = hookEnv({ NUMBER_HOOK_SECRET: 'v1,' + S_NUMBER, SEND_SMS_HOOK_SECRET: 'v1,' + S_SIGNIN });
  e1 = await hookDirect(HOOK_ENV, 'vpnum_eq7', nb('+61412000456', '123456'), S_NUMBER);
  check('N1 hook: two DIFFERENT values both pasted "v1,<base64>": the shared "v1" is not taken for a match, the door works', e1.status === 200 && e1.sent.length === 1, e1.status);
  HOOK_ENV = hookEnv();
  e1 = await hookDirect(HOOK_ENV, 'vpnum_eq6', nb('+61412000455', '123456'), S_NUMBER);
  check('N1 hook: two different values: the number door works as before', e1.status === 200 && e1.sent.length === 1, e1.status);
  /* the game Worker: with the sign-in value in both, "Not my number" stays off and nothing is signed */
  var GERR = []; g.console.error = function () { GERR.push(Array.prototype.join.call(arguments, ' ')); };
  g.world(); gameHookOff(); BIND.length = 0;
  var s5 = await g.open(g.VENUE);
  var k5 = (await g.call(g.handleJoin, { code: s5.join_code, name: 'Cy', pid: g.pid(), first_name: 'Cy', mobile: '0412345555' })).body.known_key;
  var tx0 = g.TEXTS.length;
  gameOn({ NUMBER_HOOK_SECRET: S_SIGNIN, SEND_SMS_HOOK_SECRET: S_SIGNIN, MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p' });
  jk = await g.call(g.handleJoinKnown, { code: s5.join_code, keys: [k5] });
  st = await g.call(g.handleNumberStart, { keys: [k5], mobile: '0412000460' });
  check('N1 game: NUMBER_HOOK_SECRET equal to SEND_SMS_HOOK_SECRET: off (no "Not my number", start 503), no request, no fallback to its own login',
    jk.body.known.change_number === false && st.status === 503 && BIND.length === 0 && g.TEXTS.length === tx0, JSON.stringify([jk.body.known, st.status, BIND.length, g.TEXTS.length - tx0]));
  check('N1 game: ...logged once with the why, no secret in it', GERR.filter(function (l) { return /NUMBER_HOOK_SECRET is the same as SEND_SMS_HOOK_SECRET/.test(l); }).length === 1 && GERR.join(' ').indexOf(S_SIGNIN) < 0, GERR.join(' | '));
  gameOn({ NUMBER_HOOK_SECRET: 'v1,whsec_' + S_SIGNIN, SEND_SMS_HOOK_SECRET: S_SIGNIN });
  check('N1 game: the same value in another shape ("v1,whsec_...") is off too', g.numberChangeVia(g.ENV) === '' && (await g.numberChangeHookSend(g.ENV, '+61412000461', '123456')).ok === false && BIND.length === 0);
  gameOn({ NUMBER_HOOK_SECRET: 'v1,' + S_NUMBER, SEND_SMS_HOOK_SECRET: 'v1,' + S_SIGNIN });
  check('N1 game: two DIFFERENT values both pasted "v1,<base64>": not taken for a match', g.numberChangeVia(g.ENV) === 'hook');
  gameOn({ SEND_SMS_HOOK_SECRET: S_SIGNIN });
  jk = await g.call(g.handleJoinKnown, { code: s5.join_code, keys: [k5] });
  check('N1 game: two different values: on through the hook as before', g.numberChangeVia(g.ENV) === 'hook' && jk.body.known.change_number === true, JSON.stringify(jk.body.known));
  gameOn();

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error('number door: ' + bad + ' failed');
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); bad++; print('FAILED'); });
drainMicrotasks();
