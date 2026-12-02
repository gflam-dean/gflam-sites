/* THE ROBOT CHECK FAILS OPEN WITH A FLAG ON THE PUBLIC FORMS (review 1029 (b), 2 Dec 2026; Dean's rule: sign-up is
   never blocked by a slow or blocked widget; memory signup-signin-card-is-the-goal).

   With TURNSTILE_SECRET set, a browser whose ad-blocker, corporate filter or slow wifi never loads Cloudflare's check
   sends NO token. Before this change the free start, Play a quick game, the help desk (incl. PartyPlay help and the
   trivia call-back) and the newsletter answered 403 every press, for ever. Now (helpTurnstile { emptyOk: true }):
     no token, a stale token ('timeout-or-duplicate'), Cloudflare erroring, or not answering within 4 s  -> let through,
       logged "<form> unverified" (a help ticket also gets a STAFF note, never a title they see);
     a token Cloudflare answers with a definite "not human"                                        -> STILL 403;
     the free start and quick game (they send a text): a per-network cap of 3 an hour on unverified starts, shared,
       on the same durable counter, on top of the 8 an hour per network and 3 an hour per mobile, which still apply;
     the start's off switch is checked BEFORE the robot check (a rolled-back start always reaches Talk to us).
   And the page (venueplay/app/vp-start.js): a second 403 bot:true hands the details to the Talk to us form.

   Runs the REAL billing Worker through its REAL router (tools/rig-billing-worker.js), a FAKE Cloudflare siteverify
   (never the network) and a fake AbortSignal.timeout as the clock. Exact counts: siteverify calls, texts, rows, tickets.

   Run from the repo root:  jsc tools/test-turnstile-failopen.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 17;

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
var LOGS = [];
console.log = function (m) { LOGS.push(String(m)); };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };

/* THE FAKE CLOUDFLARE. TS_MODE: 'answer' (by token: 'human' = yes, 'robot' = a definite no with Cloudflare's real code,
   'robot-bare' = success:false with no codes, 'stale' = timeout-or-duplicate), 'throw' (network error), 'http' (a 500),
   'hang' (never answers: with a timeout signal the call ends as a TimeoutError, which is what the 4 s timer does; without
   one the rig ends it at once as 'NoTimeoutAskedFor' and the checks below see no timer was asked for). */
var TEXTS = [], HITS = {}, TS_CALLS = 0, TS_MODE = 'answer', TS_SIGNAL = null, WAITS = [];
var rigFetch = globalThis.fetch;
function RS(st, b) { return Promise.resolve({ ok: st < 300, status: st, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('sms-hook.example') !== -1) { TEXTS.push(JSON.parse(opts.body)); return RS(200, {}); }
  if (u.indexOf('/rest/v1/rpc/vp_help_hit') !== -1) { var hb = JSON.parse(opts.body); HITS[hb.p_key] = (HITS[hb.p_key] || 0) + 1; return RS(200, HITS[hb.p_key] <= hb.p_limit); }
  if (u.indexOf('challenges.cloudflare.com') !== -1) {
    TS_CALLS++; TS_SIGNAL = opts && opts.signal;
    if (TS_MODE === 'throw') return Promise.reject(new Error('network'));
    if (TS_MODE === 'http') return RS(500, {});
    if (TS_MODE === 'hang') return Promise.reject({ name: (opts && opts.signal && opts.signal.waitMs) ? 'TimeoutError' : 'NoTimeoutAskedFor' });
    var tok = JSON.parse(opts.body).response;
    if (tok === 'human') return RS(200, { success: true, 'error-codes': [] });
    if (tok === 'stale') return RS(200, { success: false, 'error-codes': ['timeout-or-duplicate'] });
    if (tok === 'robot-bare') return RS(200, { success: false });
    if (tok === 'badsecret') return RS(200, { success: false, 'error-codes': ['invalid-input-secret'] });   // TURNSTILE_SECRET mistyped
    if (tok === 'nosecret') return RS(200, { success: false, 'error-codes': ['missing-input-secret'] });
    return RS(200, { success: false, 'error-codes': ['invalid-input-response'] });
  }
  if (method === 'PATCH' && /\/rest\/v1\/vp_signup_starts\?/.test(u) && /return=representation/.test(JSON.stringify((opts && opts.headers) || {}))) {
    var qs = u.split('?')[1].split('&'), want = {}; qs.forEach(function (p) { var i = p.indexOf('='); var k = p.slice(0, i), v = decodeURIComponent(p.slice(i + 1)); if (/^eq\./.test(v)) want[k] = v.slice(3); });
    var ch = JSON.parse(opts.body), hit2 = (DB.vp_signup_starts || []).filter(function (r) { for (var k in want) if (String(r[k]) !== want[k]) return false; return true; });
    hit2.forEach(function (r) { for (var k in ch) r[k] = ch[k]; });
    return RS(200, hit2.map(function (r) { return { id: r.id }; }));
  }
  return rigFetch(url, opts);
};
/* The clock: AbortSignal.timeout records the wait asked for (jsc has none; the Worker asks for it when it exists). */
AbortSignal = { timeout: function (ms) { WAITS.push(ms); return { waitMs: ms }; } };

function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; TEXTS = []; HITS = {}; TS_CALLS = 0; TS_MODE = 'answer'; TS_SIGNAL = null; WAITS = []; LOGS = [];
  ['vp_venues', 'venueplay_founding', 'vp_venue_staff', 'vp_admin_audit', 'vp_venue_settings', 'vp_signin_links', 'vp_prospects', 'vp_help_tickets',
   'vp_help_ticket_notes', 'vp_signup_starts', 'vp_licensed_venues', 'vp_subscribers', 'vp_unsubscribes'].forEach(function (t) { DB[t] = []; });
  ENV.SEND_SMS_HOOK_URL = 'https://sms-hook.example/'; ENV.SEND_SMS_HOOK_SECRET = 'dGVzdC1zZWNyZXQtb25seQ==';
  ENV.TURNSTILE_SECRET = 'ts-secret'; ENV.TURNSTILE_SITEKEY = '0x4AAA-site';
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
async function call(path, body, ip) {
  var res = await _d.fetch(req(path, body, { 'cf-connecting-ip': ip || NET() }), ENV);
  var parsed = null; try { parsed = res.body ? JSON.parse(res.body) : null; } catch (e) { parsed = res.body; }
  return { status: res.status, body: parsed || {} };
}
var IPN = 0; function NET() { IPN++; return '10.9.' + (IPN >> 8) + '.' + (IPN & 255); }
var MOB = 0; function mobile() { MOB++; return '0412 ' + ('000' + MOB).slice(-3) + ' 678'; }
function five(o) { var b = { venue: 'the grand hotel', postcode: '4217', kind: 'pub', name: 'Sam Jones', mobile: mobile(), email: 'sam' + (MOB) + '@grandhotel.example' };
  for (var k in (o || {})) b[k] = o[k]; return b; }
function quick(o) { var b = { name: 'Sam', mobile: mobile(), venue: 'The Grand Hotel', postcode: '4217' }; for (var k in (o || {})) b[k] = o[k]; return b; }
function n(t) { return (DB[t] || []).length; }
function logs(re) { return LOGS.filter(function (l) { return re.test(l); }).length; }
function unvHits() { return Object.keys(HITS).filter(function (k) { return /^start:unv:/.test(k); }).reduce(function (a, k) { return a + HITS[k]; }, 0); }
var BOT403 = 'Please let the check finish (the box above the button), then press the button again.';

async function main() {
  section('1. The free start (/start/begin): what is let through and what is refused');
  world();
  var a = await call('/start/begin', five());
  check('NO token (the widget blocked): 200 with a start, exactly 1 text sent, 1 start row, 0 siteverify calls',
    a.status === 200 && !!a.body.start_id && TEXTS.length === 1 && n('vp_signup_starts') === 1 && TS_CALLS === 0, [a, TEXTS.length, TS_CALLS]);
  check('and logged exactly once as "start unverified", counted once on the unverified cap', logs(/^start unverified$/) === 1 && unvHits() === 1, [LOGS, HITS]);
  world();
  var r1 = await call('/start/begin', five({ turnstile: 'robot' }));
  check('a token Cloudflare says is NOT a person (invalid-input-response): 403 the bot words, 1 siteverify call, 0 texts, 0 rows',
    r1.status === 403 && r1.body.bot === true && r1.body.error === BOT403 && TS_CALLS === 1 && TEXTS.length === 0 && n('vp_signup_starts') === 0, [r1, TS_CALLS, TEXTS.length]);
  var r1b = await call('/start/begin', five({ turnstile: 'robot-bare' }));
  check('success:false with no codes at all is a no as well: 403, still 0 texts', r1b.status === 403 && TEXTS.length === 0 && TS_CALLS === 2, [r1b, TS_CALLS]);
  check('a refusal is not logged as unverified and does not touch the unverified cap', logs(/unverified/) === 0 && unvHits() === 0, [LOGS, HITS]);
  world();
  var st = await call('/start/begin', five({ turnstile: 'stale' }));
  check('a STALE token (timeout-or-duplicate: a slow form fill): 200, 1 text, 1 siteverify call, logged unverified',
    st.status === 200 && TEXTS.length === 1 && TS_CALLS === 1 && logs(/^start unverified$/) === 1, [st, TEXTS.length, TS_CALLS, LOGS]);
  world(); TS_MODE = 'throw';
  var ne = await call('/start/begin', five({ turnstile: 'human' }));
  check('token present but siteverify has a NETWORK error: 200, 1 text, 1 siteverify call, logged unverified',
    ne.status === 200 && TEXTS.length === 1 && TS_CALLS === 1 && logs(/^start unverified$/) === 1, [ne, TEXTS.length, TS_CALLS]);
  world(); TS_MODE = 'http';
  var he = await call('/start/begin', five({ turnstile: 'human' }));
  check('siteverify answers 500: 200, 1 text, logged unverified', he.status === 200 && TEXTS.length === 1 && logs(/^start unverified$/) === 1, [he, LOGS]);
  world(); TS_MODE = 'hang';
  var sl = await call('/start/begin', five({ turnstile: 'human' }));
  check('SLOW siteverify: the call carries a 4 s timer (4000 ms exactly, on the call itself)', !!TS_SIGNAL && TS_SIGNAL.waitMs === 4000 && WAITS.indexOf(4000) !== -1, [TS_SIGNAL, WAITS]);
  check('and when the timer fires: 200, 1 text, 1 siteverify call, logged unverified', sl.status === 200 && TEXTS.length === 1 && TS_CALLS === 1 && logs(/^start unverified$/) === 1, [sl, TEXTS.length, TS_CALLS]);
  world();
  var hu = await call('/start/begin', five({ turnstile: 'human' }));
  check('a token Cloudflare vouches for: 200, 1 text, NOT logged unverified, the unverified cap untouched',
    hu.status === 200 && TEXTS.length === 1 && TS_CALLS === 1 && logs(/unverified/) === 0 && unvHits() === 0, [hu, LOGS, HITS]);
  world(); delete ENV.TURNSTILE_SECRET;
  var ns = await call('/start/begin', five());
  check('no TURNSTILE_SECRET (today): 200, 1 text, 0 siteverify calls, NOT logged unverified, the unverified cap untouched',
    ns.status === 200 && TEXTS.length === 1 && TS_CALLS === 0 && logs(/unverified/) === 0 && unvHits() === 0, [ns, LOGS, HITS]);

  section('2. The off switch comes BEFORE the robot check');
  world(); delete ENV.SEND_SMS_HOOK_URL;
  var o1 = await call('/start/begin', five());
  var o2 = await call('/start/begin', five({ turnstile: 'robot' }));
  check('start switched off with the secret set: no token AND a robot token both answer 503 off:true (the page falls back to Talk to us), 0 siteverify calls',
    o1.status === 503 && o1.body.off === true && o2.status === 503 && o2.body.off === true && TS_CALLS === 0 && TEXTS.length === 0, [o1, o2, TS_CALLS]);
  var q1 = await call('/quick/begin', quick({ turnstile: 'robot' }));
  check('Play a quick game switched off: 503 off:true, 0 siteverify calls', q1.status === 503 && q1.body.off === true && TS_CALLS === 0, [q1, TS_CALLS]);

  section('3. The limits still apply to what is let through (the abuse brake)');
  world();
  var ip = NET(), cap = [];
  for (var i = 0; i < 4; i++) cap.push(await call('/start/begin', five(), ip));
  check('one network: 3 unverified starts go (3 texts), the 4th is 429 busy with no text',
    cap[0].status === 200 && cap[1].status === 200 && cap[2].status === 200 && cap[3].status === 429 && TEXTS.length === 3 && n('vp_signup_starts') === 3, [cap.map(function (x) { return x.status; }), TEXTS.length]);
  var hv = await call('/start/begin', five({ turnstile: 'human' }), ip);
  check('the same network with Cloudflare\'s yes still starts (the unverified cap only stops the unverified): 4 texts in all', hv.status === 200 && TEXTS.length === 4, [hv, TEXTS.length]);
  var qv = await call('/quick/begin', quick(), ip);
  check('the cap is SHARED with Play a quick game: an unverified quick game from that network is 429, no text', qv.status === 429 && TEXTS.length === 4, [qv, TEXTS.length]);
  world();
  var m = mobile(), per = [];
  for (var j = 0; j < 4; j++) per.push(await call('/start/begin', five({ mobile: m, email: 'm' + j + '@x.example' })));
  check('one mobile from 4 networks, unverified: 3 texts, the 4th 429 (the per-mobile cap still applies)',
    per[3].status === 429 && TEXTS.length === 3 && per.slice(0, 3).every(function (x) { return x.status === 200; }), [per.map(function (x) { return x.status; }), TEXTS.length]);
  world();
  var ip2 = NET(), all = [];
  for (var k = 0; k < 9; k++) all.push(await call('/start/begin', five({ turnstile: 'human' }), ip2));
  check('the 8 an hour per network still applies to verified starts: 8 texts, the 9th 429', all[8].status === 429 && TEXTS.length === 8, [all.map(function (x) { return x.status; }), TEXTS.length]);

  section('4. Play a quick game (/quick/begin)');
  world();
  var qa = await call('/quick/begin', quick());
  check('no token: 200, 1 text, 0 siteverify calls, logged "quick unverified"', qa.status === 200 && !!qa.body.start_id && TEXTS.length === 1 && TS_CALLS === 0 && logs(/^quick unverified$/) === 1, [qa, TEXTS.length, LOGS]);
  var qr = await call('/quick/begin', quick({ turnstile: 'robot' }));
  check('a definite no: 403 bot:true quick:true, still 1 text, 1 siteverify call', qr.status === 403 && qr.body.bot === true && qr.body.quick === true && TEXTS.length === 1 && TS_CALLS === 1, [qr, TS_CALLS]);
  TS_MODE = 'throw';
  var qn = await call('/quick/begin', quick({ turnstile: 'human' }));
  check('a network error: 200, 2 texts', qn.status === 200 && TEXTS.length === 2 && TS_CALLS === 2, [qn, TEXTS.length]);

  section('5. The help desk (/help/ticket): venueplay, PartyPlay help and the trivia call-back');
  var HELP = { brand: 'venueplay', kind: 'patron', name: 'Jo', email: 'jo@example.com', message: 'My tickets are not showing', code: 'RYL234', game: 'bingo', device: 'tfo-1' };
  function notes(t) { return DB.vp_help_ticket_notes.filter(function (x) { return x.ticket_id === t.id && x.kind === 'change' && /^\[unverified\]/.test(x.body); }); }
  world();
  var h1 = await call('/help/ticket', HELP);
  var t1 = DB.vp_help_tickets[0] || {};
  check('no token: 200, exactly 1 ticket, 0 siteverify calls, logged "help ticket unverified"', h1.status === 200 && h1.body.ok === true && n('vp_help_tickets') === 1 && TS_CALLS === 0 && logs(/^help ticket unverified$/) === 1, [h1, TS_CALLS, LOGS]);
  check('the flag is exactly ONE staff note (kind change), and the title (the subject of our reply to them) has no [unverified]',
    notes(t1).length === 1 && String(t1.subject || '').indexOf('unverified') === -1, [t1.subject, DB.vp_help_ticket_notes]);
  var h2 = await call('/help/ticket', Object.assign({}, HELP, { device: 'tfo-2', email: 'jo2@example.com', turnstile: 'robot' }));
  check('a definite no: 403 turnstile:true, still 1 ticket', h2.status === 403 && h2.body.turnstile === true && n('vp_help_tickets') === 1 && TS_CALLS === 1, [h2, TS_CALLS]);
  TS_MODE = 'hang';
  var h3 = await call('/help/ticket', Object.assign({}, HELP, { device: 'tfo-3', email: 'jo3@example.com', turnstile: 'human' }));
  check('Cloudflare too slow (the 4 s timer fires): 200, 2 tickets, the second with its staff note', h3.status === 200 && n('vp_help_tickets') === 2 && notes(DB.vp_help_tickets[1]).length === 1 && TS_SIGNAL && TS_SIGNAL.waitMs === 4000, [h3, TS_SIGNAL]);
  TS_MODE = 'answer';
  var h4 = await call('/help/ticket', Object.assign({}, HELP, { device: 'tfo-4', email: 'jo4@example.com', turnstile: 'human' }));
  check('Cloudflare\'s yes: 200, 3 tickets, and that one has NO unverified note', h4.status === 200 && n('vp_help_tickets') === 3 && notes(DB.vp_help_tickets[2]).length === 0, h4);
  world();
  var pp = await call('/help/ticket', { brand: 'partyplay', kind: 'patron', name: 'Al', email: 'al@example.com', message: 'The party code will not work', code: 'PARTY1', device: 'pp-1' });
  check('PartyPlay help with no token (partyplay.com.au not on the widget, or blocked): 200, 1 ticket, brand partyplay',
    pp.status === 200 && n('vp_help_tickets') === 1 && DB.vp_help_tickets[0].brand === 'partyplay' && TS_CALLS === 0, [pp, DB.vp_help_tickets[0] && DB.vp_help_tickets[0].brand]);
  var cb = await call('/help/ticket', { brand: 'venueplay', kind: 'sales', source: 'demo-phone', name: 'Kim', venue_name: 'The Commercial Hotel', locality: 'Murwillumbah',
    phone: '0412 345 678', email: '', best_time: 'afternoon', website: '', device: 'dp-1' });
  check('the trivia call-back with no token: 200, 2 tickets', cb.status === 200 && n('vp_help_tickets') === 2 && TS_CALLS === 0, cb);
  var cbr = await call('/help/ticket', { brand: 'venueplay', kind: 'sales', source: 'demo-phone', name: 'Kim', venue_name: 'The Royal', locality: 'Tugun',
    phone: '0412 345 679', email: '', best_time: 'morning', website: '', device: 'dp-2', turnstile: 'robot' });
  check('the trivia call-back with a definite no: 403, still 2 tickets', cbr.status === 403 && n('vp_help_tickets') === 2 && TS_CALLS === 1, cbr);

  section('6. The newsletter (/subscribe), as checkout');
  world();
  var s1 = await call('/subscribe', { email: 'news1@pub.com.au', venue: 'The Grand', postcode: '4217' });
  check('no token: 200, 1 subscriber kept, 0 siteverify calls, logged "subscribe unverified"', s1.status === 200 && n('vp_subscribers') === 1 && TS_CALLS === 0 && logs(/^subscribe unverified$/) === 1, [s1, n('vp_subscribers'), LOGS]);
  var s2 = await call('/subscribe', { email: 'news2@pub.com.au', venue: 'The Grand', postcode: '4217', turnstile: 'robot' });
  check('a definite no: 403, still 1 subscriber', s2.status === 403 && s2.body.turnstile === true && n('vp_subscribers') === 1 && TS_CALLS === 1, s2);

  section('7. helpTurnstile itself: the option is explicit');
  world();
  var plain = await helpTurnstile(ENV, '', '1.2.3.4');
  var open = await helpTurnstile(ENV, '', '1.2.3.4', { emptyOk: true });
  check('without { emptyOk: true } no token is still refused; with it, let through as unverified; neither asks Cloudflare',
    plain.ok === false && open.ok === true && open.unverified === true && TS_CALLS === 0, [plain, open]);
  var plainStale = await helpTurnstile(ENV, 'stale', '1.2.3.4');
  check('without the option a stale token is still a no (no caller relies on that now, but the default did not move)', plainStale.ok === false && TS_CALLS === 1, plainStale);
  var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var calls = SRC.match(/helpTurnstile\(env, b\.turnstile, ip(, \{ emptyOk: true \})?\)/g) || [];
  check('all four public callers pass { emptyOk: true } (start, quick, help ticket, subscribe) and none goes without',
    calls.length === 4 && calls.every(function (c) { return c.indexOf('emptyOk') !== -1; }), calls);
  /* Host sign-up (queue/ticket-guard-s1-2dec) REFUSES on purpose when the check fails. A tree without host sign-up (the
     Friday v8 line) has nothing to keep strict: there the check is that no host sign-up door exists at all. */
  var hasHost = SRC.indexOf('async function vhsBegin(') !== -1;
  var vb = hasHost ? SRC.slice(SRC.indexOf('async function vhsBegin('), SRC.indexOf('/* THE HOST ACCOUNT (migration 235)')) : '';
  check(hasHost ? 'host sign-up still uses only its own fail-closed check (vhsTurnstile), never the fail-open one' : 'no host sign-up door on this tree (nothing to keep fail-closed)',
    hasHost ? (vb.length > 100 && vb.indexOf('vhsTurnstile(') !== -1 && vb.indexOf('helpTurnstile(') === -1) : (SRC.indexOf("'/host-signup/begin'") === -1 && SRC.indexOf('async function vhsTurnstile(') === -1), vb.length);

  section('8. The page (vp-start.js): a second robot refusal hands the details to Talk to us');
  await pageChecks();

  section('9. A WRONG TURNSTILE_SECRET is let through, but LOUDLY (review of 1029 (b))');
  var SECRET = /^\[turnstile\] SECRET WRONG: every check is being let through/;
  world();
  var ws1 = await call('/start/begin', five({ turnstile: 'badsecret' }));
  check('Cloudflare says invalid-input-secret (the secret mistyped): the free start still goes, 200, 1 text, 1 siteverify call',
    ws1.status === 200 && !!ws1.body.start_id && TEXTS.length === 1 && TS_CALLS === 1, [ws1, TEXTS.length, TS_CALLS]);
  check('and the log has exactly ONE "[turnstile] SECRET WRONG" line naming invalid-input-secret, beside the start unverified line',
    logs(SECRET) === 1 && LOGS.some(function (l) { return SECRET.test(l) && l.indexOf('invalid-input-secret') !== -1; }) && logs(/^start unverified$/) === 1, LOGS);
  world();
  var ws2 = await call('/help/ticket', { brand: 'venueplay', kind: 'patron', name: 'Jo', email: 'jo@example.com', message: 'Help', code: 'RYL234', game: 'bingo', device: 'sw-1', turnstile: 'nosecret' });
  check('missing-input-secret: a help ticket still goes (200, 1 ticket) and the SECRET WRONG line names missing-input-secret',
    ws2.status === 200 && n('vp_help_tickets') === 1 && logs(SECRET) === 1 && LOGS.some(function (l) { return SECRET.test(l) && l.indexOf('missing-input-secret') !== -1; }), [ws2, LOGS]);
  world();
  await call('/start/begin', five());
  await call('/start/begin', five({ turnstile: 'stale' }));
  await call('/start/begin', five({ turnstile: 'robot' }));
  await call('/start/begin', five({ turnstile: 'human' }));
  TS_MODE = 'http'; await call('/start/begin', five({ turnstile: 'human' }));
  check('a blocked widget, a stale token, a definite no, a yes and a Cloudflare 500 never write the SECRET WRONG line (it means one thing only)',
    logs(SECRET) === 0 && logs(/^start unverified$/) === 3, LOGS);

  section('10. A network is an IPv6 /64, not one address (IPv4 unchanged)');
  check('the same /64 written five ways (full, compressed, upper case, leading zeros, different last half) is one network',
    ['2001:db8:abcd:12::1', '2001:0db8:abcd:0012:0000:0000:0000:0001', '2001:DB8:ABCD:12:ffff:1:2:3', '2001:db8:abcd:12:a::b', '[2001:db8:abcd:12::99]']
      .every(function (x) { return helpNetOf(x) === '2001:db8:abcd:12::/64'; }), ['2001:db8:abcd:12::1', '2001:DB8:ABCD:12:ffff:1:2:3'].map(helpNetOf));
  check('a different /64 is a different network (2001:db8:abcd:13::1, 2001:db8::1, ::1)',
    helpNetOf('2001:db8:abcd:13::1') === '2001:db8:abcd:13::/64' && helpNetOf('2001:db8::1') === '2001:db8:0:0::/64' && helpNetOf('::1') === '0:0:0:0::/64', [helpNetOf('2001:db8::1'), helpNetOf('::1')]);
  check('IPv4 is the plain address as before; IPv4 written as IPv6 (::ffff:203.0.113.7, ::ffff:cb00:7107, 0:0:0:0:0:ffff:203.0.113.7) is that IPv4',
    helpNetOf('203.0.113.7') === '203.0.113.7' && helpNetOf('::ffff:203.0.113.7') === '203.0.113.7' && helpNetOf('::FFFF:cb00:7107') === '203.0.113.7' && helpNetOf('0:0:0:0:0:ffff:203.0.113.7') === '203.0.113.7',
    ['::ffff:203.0.113.7', '::ffff:cb00:7107', '0:0:0:0:0:ffff:203.0.113.7'].map(helpNetOf));
  check('nonsense is taken as given (never thrown, never merged with a real network)', helpNetOf('not-an-ip') === 'not-an-ip' && helpNetOf('1:2:3') === '1:2:3' && helpNetOf('1::2::3') === '1::2::3' && helpNetOf('') === '', [helpNetOf('1:2:3')]);
  var k4 = await helpIpKey(ENV, '203.0.113.7'), k4old = 'ip:' + (await helpSha256Hex((ENV.HELP_LIMIT_SALT || ENV.SUPABASE_SERVICE_KEY || 'vp-help') + '|203.0.113.7')).slice(0, 32);
  var k6a = await helpIpKey(ENV, '2001:db8:abcd:12::1'), k6b = await helpIpKey(ENV, '2001:db8:abcd:12:9:8:7:6'), k6c = await helpIpKey(ENV, '2001:db8:abcd:13::1');
  check('the stored key: IPv4 the very same salted hash as before (the counters on vp_help_hit keep their meaning); one /64 one key; another /64 another key',
    k4 === k4old && k6a === k6b && k6a !== k6c && /^ip:[0-9a-f]{32}$/.test(k6a) && (await helpIpKey(ENV, '::ffff:203.0.113.7')) === k4, [k4, k4old, k6a, k6b, k6c]);
  world();
  var v6 = [];
  for (var w = 1; w <= 4; w++) v6.push(await call('/start/begin', five(), '2001:db8:77:1:' + w + '::' + w));
  var v6other = await call('/start/begin', five(), '2001:db8:77:2::1');
  check('a bot stepping through four addresses of ONE /64, unverified: 3 texts, the 4th 429; a neighbour on another /64 still starts',
    v6[0].status === 200 && v6[1].status === 200 && v6[2].status === 200 && v6[3].status === 429 && v6other.status === 200 && TEXTS.length === 4, [v6.map(function (x) { return x.status; }), v6other.status, TEXTS.length]);
  world();
  var v6all = [];
  for (var w2 = 1; w2 <= 9; w2++) v6all.push(await call('/start/begin', five({ turnstile: 'human' }), '2001:db8:88:1::' + w2));
  check('the 8 an hour per network (every start) counts the /64 too: 8 texts, the 9th 429', v6all[8].status === 429 && TEXTS.length === 8, [v6all.map(function (x) { return x.status; }), TEXTS.length]);

  section('11. The quick game page (vp-quick.js): too many tries points to Talk to us');
  await quickPageChecks();

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}

/* vp-start.js run against a small fake page: the real begin() on a real-shaped form, answers queued per press. */
async function pageChecks() {
  var src = readFile('venueplay/app/vp-start.js');
  function boot() {
    var els = {}, handlers = {};
    function el(id) {
      if (!els[id]) els[id] = { id: id, value: '', hidden: false, textContent: '', disabled: false, classList: { toggle: function () {}, add: function () {}, remove: function () {} },
        addEventListener: function (ev, fn) { handlers[id + ':' + ev] = fn; }, focus: function () {}, scrollIntoView: function () {}, setAttribute: function () {}, removeAttribute: function () {},
        querySelector: function () { return null; }, querySelectorAll: function () { return []; }, appendChild: function () {}, closest: function () { return null; } };
      return els[id];
    }
    ['st-form', 'st-code', 'st-done', 'st-held', 'st-go', 'st-err', 'st-venue', 'st-postcode', 'st-name', 'st-mobile', 'st-email', 'st-website', 'st-end', 'st-c1', 'st-ts'].forEach(el);
    els['st-venue'].value = 'The Grand Hotel'; els['st-postcode'].value = '4217'; els['st-name'].value = 'Sam'; els['st-mobile'].value = '0412 345 678'; els['st-email'].value = 'sam@grand.example';
    var ANSWERS = [], POSTS = [], FALLBACK = [];
    var root = {
      document: { getElementById: function (id) { return els[id] || null; }, querySelector: function (q) { return /venue-kind/.test(q) ? { value: 'pub' } : null; },
        querySelectorAll: function () { return []; }, addEventListener: function () {}, createElement: function () { return el('x' + Math.random()); }, head: { appendChild: function () {} },
        dispatchEvent: function () {} },
      fetch: function (u, o) {
        if (/\/help\/config/.test(u)) return Promise.resolve({ json: function () { return Promise.resolve({ turnstile: null }); } });
        POSTS.push(u); var a = ANSWERS.shift() || { status: 500, body: {} };
        return Promise.resolve({ status: a.status, json: function () { return Promise.resolve(a.body); } });
      },
      setTimeout: function () { return 0; }, clearTimeout: function () {},
      VPFreeAccountEnquiry: function (d) { FALLBACK.push(d); }
    };
    (new Function(src)).call(root);
    return { els: els, handlers: handlers, ANSWERS: ANSWERS, POSTS: POSTS, FALLBACK: FALLBACK, press: async function () {
      handlers['st-form:submit']({ preventDefault: function () {} });
      for (var i = 0; i < 6; i++) await Promise.resolve();
    } };
  }
  var BOT = { status: 403, body: { error: BOT403, bot: true } };
  var p = boot();
  check('the page booted and wired the form', typeof p.handlers['st-form:submit'] === 'function', Object.keys(p.handlers));
  p.ANSWERS.push(BOT); await p.press();
  check('FIRST 403 bot: the words are shown, NO hand-over yet (one more press may pass the check)', p.FALLBACK.length === 0 && p.els['st-err'].textContent === BOT403 && p.POSTS.length === 1, [p.FALLBACK, p.els['st-err'].textContent]);
  p.ANSWERS.push(BOT); await p.press();
  check('SECOND 403 bot: exactly one hand-over to the Talk to us form, with what they typed',
    p.FALLBACK.length === 1 && p.FALLBACK[0].venue === 'The Grand Hotel' && p.FALLBACK[0].mobile === '0412 345 678' && p.FALLBACK[0].email === 'sam@grand.example' && p.POSTS.length === 2, p.FALLBACK);
  var q = boot();
  q.ANSWERS.push({ status: 403, body: { error: 'Something else', field: 'mobile' } }, { status: 403, body: { error: 'Something else' } }); await q.press(); await q.press();
  check('a 403 that is not the robot check never hands over', q.FALLBACK.length === 0 && q.POSTS.length === 2, q.FALLBACK);
  var r = boot();
  r.ANSWERS.push({ status: 503, body: { error: 'off', off: true } }); await r.press();
  check('switched off (503 off:true): the hand-over on the first press, as before', r.FALLBACK.length === 1, r.FALLBACK);
  var t = boot();
  t.ANSWERS.push({ status: 429, body: { error: 'Too many tries from here. Please try again in an hour.' } }); await t.press();
  check('TOO MANY TRIES (429, the unverified cap of a blocked office): the hand-over to Talk to us on the first press, with what they typed',
    t.FALLBACK.length === 1 && t.FALLBACK[0].name === 'Sam' && t.FALLBACK[0].postcode === '4217' && t.POSTS.length === 1, [t.FALLBACK, t.els['st-err'].textContent]);
  var s = boot();
  s.ANSWERS.push({ status: 200, body: { ok: true, start_id: 'x' } }); await s.press();
  check('a start that goes: no hand-over, the code step shows', s.FALLBACK.length === 0 && s.els['st-code'].hidden === false && s.els['st-form'].hidden === true, [s.FALLBACK, s.els['st-code'].hidden]);
}

/* vp-quick.js run against a small fake page: the real begin(), answers queued per press. */
async function quickPageChecks() {
  var src = readFile('venueplay/app/vp-quick.js');
  function boot() {
    var els = {}, handlers = {};
    function mk(tag) {
      var e = { tag: tag, value: '', hidden: false, disabled: false, children: [], href: '', _text: '', classList: { toggle: function () {}, add: function () {}, remove: function () {} },
        addEventListener: function (ev, fn) { handlers[(e.id || tag) + ':' + ev] = fn; }, focus: function () {}, setAttribute: function () {}, removeAttribute: function () {},
        appendChild: function (c) { e.children.push(c); return c; }, closest: function () { return null; } };
      Object.defineProperty(e, 'textContent', { get: function () { return e._text + e.children.map(function (c) { return c.textContent; }).join(''); },
        set: function (v) { e._text = String(v); e.children = []; } });
      return e;
    }
    function el(id) { if (!els[id]) { els[id] = mk('div'); els[id].id = id; } return els[id]; }
    ['qForm', 'qCode', 'qHeld', 'qMade', 'qGo', 'qErr', 'qName', 'qMobile', 'qVenue', 'qPost', 'qSuburb', 'qWeb', 'qTs', 'qPick', 'qPostRow', 'qSuburbRow', 'qEnd', 'qc1',
     'qc2', 'qc3', 'qc4', 'qc5', 'qc6', 'qResend', 'qChange', 'qCerr', 'qCheck'].forEach(el);
    els.qName.value = 'Sam'; els.qMobile.value = '0412 345 678'; els.qVenue.value = 'The Grand Hotel'; els.qPost.value = '4217';
    var ANSWERS = [];
    var root = {
      document: { readyState: 'complete', getElementById: function (id) { return els[id] || null; }, querySelector: function () { return null; },
        querySelectorAll: function () { return []; }, addEventListener: function () {}, createElement: function (t) { return mk(t); },
        createTextNode: function (t) { return { textContent: String(t) }; }, head: { appendChild: function () {} } },
      location: { search: '', href: '' }, localStorage: { setItem: function () {} },
      VPQuick: { cfg: { API: '' }, countTaps: function () {}, leave: function () {} }, vpTrackStep: function () {},
      fetch: function (u) {
        if (/\/help\/config/.test(u)) return Promise.resolve({ json: function () { return Promise.resolve({ turnstile: null }); } });
        var a = ANSWERS.shift() || { status: 500, body: {} };
        return Promise.resolve({ status: a.status, json: function () { return Promise.resolve(a.body); } });
      },
      setTimeout: function () { return 0; }, clearTimeout: function () {}
    };
    (new Function(src)).call(root);
    return { els: els, ANSWERS: ANSWERS, press: async function () { handlers['qForm:submit']({ preventDefault: function () {} }); for (var i = 0; i < 6; i++) await Promise.resolve(); } };
  }
  var a = boot();
  a.ANSWERS.push({ status: 429, body: { error: 'Too many tries from here. Please try again in an hour.' } }); await a.press();
  var link = a.els.qErr.children.filter(function (c) { return c.tag === 'a'; })[0];
  check('429 on /quick: the words say Talk to us, with a link to the Talk to us form on the home page (/#contact), not only "in an hour"',
    !!link && link.href === '/#contact' && link.textContent === 'Talk to us' && /^Too many tries from here\. Talk to us and we’ll set you up, or try again in an hour\.$/.test(a.els.qErr.textContent),
    [a.els.qErr.textContent, link && link.href]);
  check('and no em dash, and no "call us" (the Talk to us form is the route)', !/\u2014|call us/i.test(a.els.qErr.textContent), a.els.qErr.textContent);
  var b = boot();
  b.ANSWERS.push({ status: 400, body: { error: 'Enter your first name.', field: 'name' } }); await b.press();
  check('any other refusal on /quick keeps its own words, no Talk to us link', b.els.qErr.textContent === 'Enter your first name.' && b.els.qErr.children.length === 0, b.els.qErr.textContent);
}

main().catch(function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); print(bad + ' of ' + ran + ' checks FAILED'); });
