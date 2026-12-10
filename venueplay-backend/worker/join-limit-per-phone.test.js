/* A FULL PUB OF THE SAME PHONE GETS IN (break test 10 Dec 2026, games.md MUST 1).

   handleJoin rate-limited each "device" on a hash of the user agent ALONE, 8 a minute, and not
   per venue either. Every iPhone on one iOS build sends a byte-identical user agent, so 40 of
   them joining one lobby over the pub wifi counted as ONE device: phone 9 on was told "Too many
   joins from this device". The limit now keys on the phone's own id (the pid every play page
   sends from localStorage) + network + room, and the per-network ceiling is per room, so one
   pub behind a carrier NAT does not eat another's allowance.

   This RUNS the real handleJoin and rateLimit lifted from venueplay-game.js. joinContext is the
   first thing after the limits, so reaching it means "got through the limits".

   Run: jsc venueplay-backend/worker/join-limit-per-phone.test.js
*/
function find(rel) {
  var tries = [rel, '../' + rel, '../../' + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 5000) return t; } catch (e) {}
  }
  throw new Error('cannot open ' + rel);
}
var src = find('venueplay-backend/worker/venueplay-game.js');
function lift(n) {
  var i = src.indexOf('async function ' + n + '('); if (i < 0) i = src.indexOf('function ' + n + '(');
  if (i < 0) throw new Error('cannot find ' + n + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
function constLine(n) {
  var m = new RegExp('const ' + n + ' = [^;]+;').exec(src);
  if (!m) throw new Error('cannot find ' + n);
  return m[0] + '\n';
}
var EXPECT = 8;
var bad = 0, ran = 0;
function ok(n, c, extra) {
  ran++;
  if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   ' + extra : '')); }
}

var PASSED = { passed: true };
function httpError(s, m) { var e = new Error(m); e.status = s; return e; }
async function readJson(r) { return r._body; }
async function sha256Hex(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return 'h' + (h >>> 0).toString(16) + s.length; }
async function joinContext() { throw PASSED; }
function json(o, s) { return { status: s || 200, body: o }; }
var code = [constLine('JOIN_MAX_PER_IP'), constLine('JOIN_MAX_PER_DEVICE'), 'const rlMem = new Map(); let rlSweptAt = 0;',
  constLine('JOIN_CODE_RE'), lift('assertJoinCode'), lift('rateLimit'), lift('cleanName'), lift('hasRudeWord'),
  lift('isPaperDevice'), lift('handleJoin'), 'return { handleJoin: handleJoin, perIp: JOIN_MAX_PER_IP, perDev: JOIN_MAX_PER_DEVICE };'].join('\n');
function fresh() {   // a fresh isolate: its own rate-limit memory
  return new Function('httpError', 'readJson', 'sha256Hex', 'joinContext', code)(httpError, readJson, sha256Hex, joinContext);
}

var IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
function req(o) {
  var body = { code: o.code || 'ACDEFG', name: 'Team ' + o.n };
  if (o.pid !== null) body.pid = o.pid || ('phone' + o.n + 'abcdef');
  return { _body: body, headers: { get: function (k) { return k === 'cf-connecting-ip' ? (o.ip || '203.0.113.7') : k === 'user-agent' ? IPHONE_UA : null; } } };
}
async function run(W, list) {
  var through = 0, refused = 0, first = -1;
  for (var i = 0; i < list.length; i++) {
    try { var r = await W.handleJoin(req(list[i]), {}, json); if (r.status === 429) { refused++; if (first < 0) first = i + 1; } }
    catch (e) { if (e === PASSED) through++; else throw e; }
  }
  return { through: through, refused: refused, first: first };
}
function phones(n, extra) { var a = []; for (var i = 0; i < n; i++) { var o = { n: i }; for (var k in (extra || {})) o[k] = extra[k]; a.push(o); } return a; }

(async function () {
  var W = fresh();
  var r = await run(W, phones(40));
  ok('40 different iPhones on one iOS build, one pub wifi, one minute: all 40 get through', r.through === 40 && r.refused === 0,
     'through ' + r.through + ', refused ' + r.refused + ', first refused phone #' + r.first);

  W = fresh();
  r = await run(W, phones(150));
  ok('a full pub, 150 phones on one wifi IP: none refused', r.through === 150 && r.refused === 0,
     'through ' + r.through + ', refused ' + r.refused + ', first refused #' + r.first);

  W = fresh();
  r = await run(W, phones(W.perDev + 1, { pid: 'samephone1234' }));
  ok('one phone (same pid) joining ' + (W.perDev + 1) + ' times in a minute is still stopped at ' + W.perDev,
     r.through === W.perDev && r.first === W.perDev + 1, JSON.stringify(r));

  W = fresh();
  r = await run(W, phones(W.perDev + 1, { pid: null }));
  ok('a script with no pid (one network, one UA, one room) is stopped at ' + W.perDev, r.through === W.perDev && r.refused === 1, JSON.stringify(r));

  W = fresh();
  r = await run(W, phones(40, { pid: null, ip: null }).map(function (o, i) { o.ip = '198.51.100.' + (i + 1); return o; }));
  ok('pid-less joins from 40 different networks are not one device (never the UA alone)', r.through === 40 && r.refused === 0, JSON.stringify(r));

  W = fresh();
  r = await run(W, phones(W.perIp + 1));
  ok('the per-network ceiling still holds inside one room: join ' + (W.perIp + 1) + ' is refused',
     r.through === W.perIp && r.first === W.perIp + 1, JSON.stringify(r));
  var r2 = await run(W, phones(20, { code: 'HJKMNP' }));
  ok('the same carrier IP at ANOTHER room is not refused because the first room hit its ceiling (CGNAT)',
     r2.through === 20 && r2.refused === 0, JSON.stringify(r2));

  W = fresh();
  await run(W, phones(W.perDev, { pid: 'roamingphone1' }));
  r = await run(W, phones(1, { pid: 'roamingphone1', code: 'HJKMNP' }));
  ok('a phone that used its allowance in one room can still join another room', r.through === 1, JSON.stringify(r));
})().catch(function (e) {
  bad++; print('  FAIL a chain rejected: ' + (e && (e.message + ' ' + e.stack) || e));
}).then(function () {
  print('');
  if (ran !== EXPECT) { bad++; print('  FAIL ' + ran + ' checks ran, ' + EXPECT + ' expected'); }
  if (bad) { print(bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
});
