/* A CLOSE THE TABLET COULD NOT WRITE DOWN STILL GOES OUT (games breaker, review r2 S5 of r13/raffle-keeps-game-20dec, 20 Dec 2026).

   VP.closeSession(id, format) flags the night's record "closing" in localStorage and closeOpenSessions(true) sends
   every flagged record. The bingo End game and the raffle End game go only through it. Two shapes sent NOTHING:
     - localStorage throws on write (private mode, a full or blocked store): the record is never stored, so never sent;
     - a shared bar tablet already holds 10 older records: the list keeps the OLDEST 10 (on purpose: an old id is the one
       most likely still open and unbilled), so the new record is cut off and never sent.
   The night then stayed live until the 3am sweep. Now a close whose record did not make it into storage is posted
   straight away, with its format, and the stored ones go as before.

   The shipped vp-session.js functions are lifted and run against stubs (localStorage, getClient, fetch).
   Run: jsc tools/test-close-not-stored-20dec.js   (from the repo root) */
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }
var vs = readFile('venueplay/app/vp-session.js');
function liftFrom(text, name) {
  var m = new RegExp('function ' + name + '\\s*\\(').exec(text); if (!m) throw new Error('no ' + name);
  var i = text.indexOf('{', m.index), d = 0, j, q = null;
  for (j = i; j < text.length; j++) { var c = text[j], n = text[j + 1];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '/') { j = text.indexOf('\n', j); continue; }
    if (c === '/' && n === '*') { j = text.indexOf('*/', j + 2) + 1; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) break; } }
  return text.slice(m.index, j + 1);
}
var store = {}, sent = [], throwOnSet = false, status = 200;
var localStorage = { getItem: function (k) { return store[k] == null ? null : store[k]; },
                     setItem: function (k, v) { if (throwOnSet) throw new Error('QuotaExceededError'); store[k] = String(v); },
                     removeItem: function (k) { delete store[k]; } };
var OPEN_KEY = 'vpOpenSessions', LEGACY_KEY = 'vpOpenSession', GAME_API = 'https://game', HELD_FOR_MS = 60000, STAMP_EVERY_MS = 20000, _mine = {}, _ctx = null, _stampIv = 1;
var getClient = function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't', user: { id: 'u' } } } }); } } }; };
var fetch = function (u, o) { sent.push([u, JSON.parse(o.body), o.keepalive === true]); return Promise.resolve({ status: status }); };
var names = ['readOpenSessions', 'writeOpenSessions', 'currentUid', 'heldByAnotherPage', 'noteOpenSession', 'closeOpenSessions', 'closeSession'];
if (/function closeNotStored\s*\(/.test(vs)) names.push('closeNotStored');
['closeBody', 'consoleDevice'].forEach(function (n) { if (new RegExp('function ' + n + '\\s*\\(').test(vs)) names.push(n); });   // who is closing (29 Dec 2026)
names.forEach(function (n) { eval(liftFrom(vs, n).replace(/^function (\w+)/, '$1 = function')); });   // the shipped functions, run here with the stubs above (test harness, not product code)
function run(p) { var out = null; p.then(function (v) { out = v; }, function (e) { out = 'threw ' + e; }); drainMicrotasks(); return out; }

print('1. localStorage throws on every write (the reviewer\'s check 6)');
store = {}; sent = []; throwOnSet = true;
var n = run(closeSession('S-NEW', 'bingo'));
show('a. the bingo End game close still goes out, as bingo', sent.length === 1 && sent[0][1].session_id === 'S-NEW' && sent[0][1].format === 'bingo', JSON.stringify(sent));
show('b. ...keepalive, so it survives the page going, and it counts as sent', sent.length === 1 && sent[0][2] === true && n === 1, 'resolved ' + n);
throwOnSet = false;

print('2. A shared tablet already holds 10 older records (the reviewer\'s check 7)');
store = {}; sent = [];
var old = []; for (var i = 0; i < 10; i++) old.push({ id: 'OLD-' + i, venue: 'v', uid: 'u', closing: false, seen: 1 });
store[OPEN_KEY] = JSON.stringify(old);
n = run(closeSession('S-NEW', 'raffle'));
show('c. the 11th record (cut off by the keep-the-oldest-10 rule) is posted straight away, as raffle', sent.length === 1 && sent[0][1].session_id === 'S-NEW' && sent[0][1].format === 'raffle', JSON.stringify(sent));
show('d. ...and the 10 older records are left exactly as they were (not closed, not dropped)', JSON.parse(store[OPEN_KEY]).length === 10 && JSON.parse(store[OPEN_KEY]).every(function (r) { return /^OLD-/.test(r.id) && !r.closing; }), store[OPEN_KEY]);

print('3. Nothing else changes');
store = {}; sent = [];
n = run(closeSession('S-1', 'bingo'));
show('e. CONTROL: a close that IS stored is sent once (no second post), its record gone with the answer', sent.length === 1 && sent[0][1].format === 'bingo' && !store[OPEN_KEY] && n === 1, JSON.stringify(sent) + ' store ' + store[OPEN_KEY]);
store = {}; sent = []; status = 503;
n = run(closeSession('S-2', 'bingo'));
show('f. CONTROL: a stored close that gets a 5xx is kept flagged for the retry, as before', sent.length === 1 && JSON.parse(store[OPEN_KEY])[0].closing === true && n === 0, store[OPEN_KEY]);
status = 200; store = {}; sent = [];
n = run(closeSession('S-3'));
show('g. CONTROL: no format: the body is exactly { session_id }', sent.length === 1 && JSON.stringify(sent[0][1]) === '{"session_id":"S-3"}', JSON.stringify(sent));
store = {}; sent = []; throwOnSet = true; status = 503;
n = run(closeSession('S-4', 'bingo'));
show('h. not stored AND the Worker answers 5xx: counted as not sent (0), nothing thrown', sent.length === 1 && n === 0, 'resolved ' + n);
throwOnSet = false; status = 200; store = {}; sent = [];
getClient = function () { throw new Error('no supabase yet'); };
n = run(closeSession('S-5', 'bingo'));
show('i. no client yet (the CDN script missing): nothing thrown back into End game', n === 0 && sent.length === 0, 'resolved ' + n);

if (bad) throw new Error('close not stored: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
