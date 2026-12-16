/* THE SIGN-IN TEXT GOES TO AUSTRALIAN MOBILES ONLY, AND A NEW NUMBER CANNOT BE TEXTED WITHOUT END.

   18 Nov 2026 (builds/sms-hook-cap-plan-18nov.md and its review). Anyone with the public anon key can ask Supabase
   for a phone code, and Supabase hands every one to the SMS hook, which texted any number on Earth with no count.
   The hook now refuses anything that is not an Australian mobile (SMS_COUNTRY) and counts codes to NEW numbers per
   number and per source (SMS_CAPS: off, watch, on). What must never happen, and what most of this suite is about:
   a real host or PartyPlay admin refused. Supabase keeps a number WITHOUT its "+", so both shapes are tested; a
   known login (it has signed in before) is never refused on a count, so a stranger who knows a host's number
   cannot lock them out; and a counter store that fails refuses new numbers only.

   This runs the REAL Worker (the whole file, its fetch handler included) against a fake network and a fake
   counter store that does what vp_help_hit (migration 108) does. Nothing here reaches a provider or a database.
   The clock is FIXED (never derived from the real one), so a window boundary cannot make it flaky.

   Run: jsc venueplay-backend/worker/sms-hook-caps.test.js */
/* jsc has no WebCrypto and no TextEncoder. The shim below is the one sms-hook-secrets.test.js proves against
   RFC 4231 before trusting it; the same proof is the first check here. */
function _sha256(bytes) {
  var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
           0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
           0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
           0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
           0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
           0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
           0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
           0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var l = bytes.length, withOne = l + 1, padTo = ((withOne + 8 + 63) >> 6) << 6;
  var m = new Uint8Array(padTo); m.set(bytes); m[l] = 0x80;
  var bits = l * 8;
  m[padTo-4] = (bits >>> 24) & 255; m[padTo-3] = (bits >>> 16) & 255;
  m[padTo-2] = (bits >>> 8) & 255;  m[padTo-1] = bits & 255;
  var w = new Array(64);
  function rr(x,n){ return (x>>>n)|(x<<(32-n)); }
  for (var off = 0; off < padTo; off += 64) {
    for (var i = 0; i < 16; i++)
      w[i] = (m[off+i*4]<<24)|(m[off+i*4+1]<<16)|(m[off+i*4+2]<<8)|m[off+i*4+3];
    for (i = 16; i < 64; i++) {
      var s0 = rr(w[i-15],7) ^ rr(w[i-15],18) ^ (w[i-15]>>>3);
      var s1 = rr(w[i-2],17) ^ rr(w[i-2],19) ^ (w[i-2]>>>10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
    for (i = 0; i < 64; i++) {
      var S1 = rr(e,6) ^ rr(e,11) ^ rr(e,25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      var S0 = rr(a,2) ^ rr(a,13) ^ rr(a,22);
      var mj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + mj) | 0;
      h=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
    }
    H[0]=(H[0]+a)|0; H[1]=(H[1]+b)|0; H[2]=(H[2]+c)|0; H[3]=(H[3]+d)|0;
    H[4]=(H[4]+e)|0; H[5]=(H[5]+f)|0; H[6]=(H[6]+g)|0; H[7]=(H[7]+h)|0;
  }
  var out = new Uint8Array(32);
  for (var j = 0; j < 8; j++) {
    out[j*4]=(H[j]>>>24)&255; out[j*4+1]=(H[j]>>>16)&255;
    out[j*4+2]=(H[j]>>>8)&255; out[j*4+3]=H[j]&255;
  }
  return out;
}
function _hmac(keyBytes, msgBytes) {
  var block = 64, k = keyBytes;
  if (k.length > block) k = _sha256(k);
  var pad = new Uint8Array(block); pad.set(k);
  var ip = new Uint8Array(block), op = new Uint8Array(block);
  for (var i = 0; i < block; i++) { ip[i] = pad[i] ^ 0x36; op[i] = pad[i] ^ 0x5c; }
  var inner = new Uint8Array(block + msgBytes.length);
  inner.set(ip); inner.set(msgBytes, block);
  var ih = _sha256(inner);
  var outer = new Uint8Array(block + 32);
  outer.set(op); outer.set(ih, block);
  return _sha256(outer);
}
function _utf8(str) {
  var out = [], s = unescape(encodeURIComponent(String(str)));
  for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 255);
  return new Uint8Array(out);
}
TextEncoder = function () {};
TextEncoder.prototype.encode = function (s) { return _utf8(s); };
var RAND = 7;
crypto = {
  subtle: {
    importKey: function (fmt, bytes) { return Promise.resolve({ _k: bytes }); },
    sign: function (alg, key, data) { return Promise.resolve(_hmac(key._k, data).buffer); },
    digest: function (alg, data) { return Promise.resolve(_sha256(data).buffer); }
  },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { RAND = (RAND * 73 + 41) % 251; a[i] = RAND; } return a; }
};

var bad = 0, ran = 0;
function pass(n, c, x) {
  if (typeof n !== "string") throw new Error("name first");
  if (typeof c !== "boolean") throw new Error("condition must be a boolean: " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (x ? "   " + x : "")); if (!c) bad++;
}
function find(rel) {
  var t = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < t.length; i++) { try { var s = readFile(t[i]); if (s && s.length > 500) return s; } catch (e) {} }
  throw new Error("cannot open " + rel);
}

/* ---- what jsc lacks, faked just enough ---- */
var LOGS = [];
console = {
  log:   function () { LOGS.push(Array.prototype.join.call(arguments, " ")); },
  warn:  function () { LOGS.push(Array.prototype.join.call(arguments, " ")); },
  error: function () { LOGS.push(Array.prototype.join.call(arguments, " ")); }
};
var DELAYS = [], FIRE_TIMERS = false;
setTimeout = function (fn, ms) { DELAYS.push(ms); if (FIRE_TIMERS) Promise.resolve().then(fn); return DELAYS.length; };
clearTimeout = function () {};
AbortController = function () {
  var self = this; this._fns = [];
  this.signal = { aborted: false, addEventListener: function (n, f) { self._fns.push(f); } };
  this.abort = function () { self.signal.aborted = true; self._fns.forEach(function (f) { f(); }); };
};
function Resp(status, body) {
  return { ok: status >= 200 && status < 300, status: status,
           text: function () { return Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)); } };
}
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
URL = function (u) { this.pathname = String(u).replace(/^https?:\/\/[^\/]+/, "").split("?")[0] || "/"; };
/* A FIXED clock: 18 Nov 2026 09:30 UTC. */
var NOW = Date.UTC(2026, 10, 18, 9, 30, 0);
Date.now = function () { return NOW; };

/* ---- the fake counter store: vp_help_limits and vp_help_hit, as migration 108 defines them ---- */
var TABLE = {}, TICKETS = [], STORE = "ok";
function win(secs) { return Math.floor(NOW / 1000 / secs) * secs * 1000; }
function pgTime(ms) { return new Date(ms).toISOString().replace(".000Z", "+00:00"); }
function storeFetch(url, init) {
  if (STORE === "throw") return Promise.reject(new TypeError("store down"));
  if (STORE === "500") return Promise.resolve(Resp(500, { message: "boom" }));
  if (STORE === "hang") return new Promise(function (res, rej) {
    if (init && init.signal) init.signal.addEventListener("abort", function () { var e = new Error("aborted"); e.name = "AbortError"; rej(e); });
  });
  var hdr = (init && init.headers) || {};
  if (hdr.apikey !== "svc-test-key" || hdr.Authorization !== "Bearer svc-test-key") return Promise.resolve(Resp(401, { message: "no key" }));
  var path = url.replace("https://store.example", "");
  if (/^\/rest\/v1\/vp_help_limits\?/.test(path) && (!init.method || init.method === "GET")) {
    var m = /key=in\.([^&]+)/.exec(path);
    var list = decodeURIComponent(m ? m[1] : "()").replace(/^\(|\)$/g, "").split(",").map(function (k) { return k.replace(/^"|"$/g, ""); });
    var rows = [];
    Object.keys(TABLE).forEach(function (tk) {
      var p = tk.split("|");
      if (list.indexOf(p[0]) >= 0) rows.push({ key: p[0], window_start: pgTime(+p[1]), hits: TABLE[tk] });
    });
    return Promise.resolve(Resp(200, rows));
  }
  if (path === "/rest/v1/rpc/vp_help_hit") {
    var b = JSON.parse(init.body), w = win(b.p_window_secs), tk = b.p_key + "|" + w;
    if (b.p_limit <= 0) return Promise.resolve(Resp(200, JSON.stringify((TABLE[tk] || 0) < Math.abs(b.p_limit))));
    TABLE[tk] = (TABLE[tk] || 0) + 1;
    return Promise.resolve(Resp(200, JSON.stringify(TABLE[tk] <= b.p_limit)));
  }
  if (path === "/rest/v1/vp_help_tickets") { TICKETS.push(JSON.parse(init.body)); return Promise.resolve(Resp(201, "")); }
  return Promise.resolve(Resp(404, "no such path " + path));
}
/* Seed a count straight into the table, as if earlier requests had made it. */
function seed(key, secs, n) { TABLE[key + "|" + win(secs)] = n; }

/* ---- the fake network ---- */
var CALLS = [];
var MM_OK = Resp(200, { status: "complete", results: [{ status: "success", message_id: "m1" }] });
fetch = function (url, init) {
  var which = /store\.example/.test(url) ? "store" : (/mobilemessage/.test(url) ? "mm" : (/clicksend/.test(url) ? "cs" : "other"));
  CALLS.push({ which: which, url: url, method: (init && init.method) || "GET", body: init && init.body ? String(init.body) : "" });
  if (which === "store") return storeFetch(url, init);
  if (which === "mm") return Promise.resolve(MM_OK);
  return Promise.resolve(Resp(500, "unexpected"));
};

/* ---- load the real Worker ---- */
var SRC = find("venueplay-backend/worker/venueplay-sms-hook.js");
var WORKER = null;
(0, eval)(SRC.replace(/^export default /m, "WORKER = "));
pass("the real Worker loaded, fetch handler and all", !!(WORKER && typeof WORKER.fetch === "function"));
(function () {
  function hex(u8) { var s = ""; for (var i = 0; i < u8.length; i++) { var h = u8[i].toString(16); s += h.length < 2 ? "0" + h : h; } return s; }
  var key = new Uint8Array(20); for (var i = 0; i < 20; i++) key[i] = 0x0b;
  pass("the HMAC under this suite matches RFC 4231, so its signatures mean something",
       hex(_hmac(key, _utf8("Hi There"))) === "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
})();

var OTP = "482913";
var PENDING = [];
var CTX = { waitUntil: function (p) { PENDING.push(p); } };
/* One request. Returns what the hook answered and what it did BEFORE answering, then lets the after-reply work run. */
async function run(env, user, opts) {
  opts = opts || {};
  CALLS = []; LOGS = []; DELAYS = []; PENDING = []; FIRE_TIMERS = !!opts.fireTimers;
  var body = opts.body || JSON.stringify({ user: user, sms: { otp: OTP } });
  var h = opts.headers || { "webhook-id": opts.id || "msg_abc123" };
  var req = { method: "POST", url: "https://venueplay-sms.example/", headers: { get: function (k) { return h[k.toLowerCase()] || null; } },
              text: function () { return Promise.resolve(body); } };
  var r = await WORKER.fetch(req, env, opts.noCtx ? undefined : CTX);
  var before = CALLS.slice();
  var firstSend = -1;
  for (var i = 0; i < before.length; i++) if (before[i].which === "mm" || before[i].which === "cs") { firstSend = i; break; }
  var storeBeforeSend = before.slice(0, firstSend < 0 ? before.length : firstSend).filter(function (c) { return c.which === "store"; });
  if (!opts.fireTimers) await Promise.all(PENDING);   // a hung store never finishes its after-reply writes
  else for (var t = 0; t < 50; t++) await null;        // so let the after-reply read reach its deadline instead
  return { status: r.status, body: r.body, sent: before.filter(function (c) { return c.which === "mm"; }),
           storeBefore: storeBeforeSend, storeAll: CALLS.filter(function (c) { return c.which === "store"; }), logs: LOGS.join(" | ") };
}
function sentTo(x) { try { return JSON.parse(x.sent[0].body).messages[0].to; } catch (e) { return null; } }
function wellFormedRefusal(x, status) {
  var j = null; try { j = JSON.parse(x.body); } catch (e) {}
  return !!(j && j.error && j.error.http_code === status && typeof j.error.message === "string" && j.error.message.length > 10
            && j.error.message.indexOf("07 5228 3667") >= 0 && j.error.message.indexOf("\u2014") < 0) && x.status === status;
}

var MM = { ALLOW_UNSIGNED: "true", MOBILEMESSAGE_USERNAME: "mmuser", MOBILEMESSAGE_PASSWORD: "mmpass" };
function env(extra) { var e = {}; Object.keys(MM).forEach(function (k) { e[k] = MM[k]; }); Object.keys(extra || {}).forEach(function (k) { e[k] = extra[k]; }); return e; }
var STORE_ENV = { SUPABASE_URL: "https://store.example", SUPABASE_SERVICE_KEY: "svc-test-key" };
function capsEnv(mode, extra) { var e = env(STORE_ENV); e.SMS_CAPS = mode; Object.keys(extra || {}).forEach(function (k) { e[k] = extra[k]; }); return e; }
var KNOWN = { id: "host-1", last_sign_in_at: "2026-11-10T08:00:00Z", phone_confirmed_at: "2026-10-01T08:00:00Z" };
function known(phone) { var u = JSON.parse(JSON.stringify(KNOWN)); u.phone = phone; return u; }
function fresh(phone) { return { id: "new-1", phone: phone }; }
var ALL_NUMBER_TEXT = [];   // every number used, so the log check below can look for any of them
function noNumbersOrCode(text) {
  if (text.indexOf(OTP) >= 0) return false;
  for (var i = 0; i < ALL_NUMBER_TEXT.length; i++) {
    var d = ALL_NUMBER_TEXT[i].replace(/[^0-9]/g, "");
    if (d.length >= 8 && text.indexOf(d.slice(-8)) >= 0) return false;
  }
  return true;
}

(async function () {
  var x, i;

  /* ---- 1. THE 20-NUMBER TABLE, country rule at its default (on), caps off (no store) ----
     Supabase hands the hook DIGITS with no "+": rows 1 and 9 are the shape every host and PartyPlay admin arrives in. */
  var TABLE20 = [
    ["61412345678", true, "Supabase shape, no +"],
    ["+61412345678", true, "the API Worker's shape, with +"],
    ["+61 412 345 678", true, "spaces"],
    ["0412345678", true, "04..."],
    ["0412 345 678", true, "04 with spaces"],
    ["412345678", false, "a bare 4 and eight digits (no 0, no 61): refused, the provider would read it as international (28 Nov)"],
    ["0061412345678", true, "0061..."],
    ["61-4-1234-5678", true, "dashes"],
    ["61491570001", true, "the fiction range (the live guard fakes the send)"],
    ["  +61412345678  ", true, "spaces round it"],
    ["6141234567", false, "one digit short"],
    ["614123456789", false, "one digit long"],
    ["61712345678", false, "an 07 landline"],
    ["0298765432", false, "an 02 landline"],
    ["+61 (0)412 345 678", false, "+61 (0)4..., never what Supabase stores"],
    ["64211234567", false, "New Zealand (AU only for now)"],
    ["+64 21 123 4567", false, "New Zealand with +"],
    ["447700900123", false, "United Kingdom"],
    ["+12025550123", false, "United States"],
    ["61412345678,447700900123", false, "two numbers in one string"]
  ];
  for (i = 0; i < TABLE20.length; i++) {
    var row = TABLE20[i]; ALL_NUMBER_TEXT.push(row[0]);
    x = await run(env(), fresh(row[0]));
    if (row[1]) {
      var expectTo = row[0].trim(), fake = /^61491570/.test(row[0]);
      pass("country on: " + row[2] + " (" + (i + 1) + ") is SENT, to exactly the number given",
           x.status === 200 && (fake || (x.sent.length === 1 && sentTo(x) === expectTo)), x.status + " " + sentTo(x));
    } else {
      pass("country on: " + row[2] + " (" + (i + 1) + ") is refused with nothing sent",
           x.status === 400 && x.sent.length === 0 && wellFormedRefusal(x, 400), x.status + " " + x.body);
    }
  }
  /* The real callers, by name. */
  x = await run(env(), known("61412345678"));
  pass("a host signing in (Supabase: digits, no +, signed in before) is sent", x.status === 200 && x.sent.length === 1);
  x = await run(env(), known("61498765432"));
  pass("a PartyPlay admin (same project, same hook, the page only asks for 04 mobiles) is sent", x.status === 200 && x.sent.length === 1);
  x = await run(env(), { phone: "+61412345678" }, { id: "vpstart_abc" });
  pass("a /start or /quick code from the API Worker (+614..., no user id) is sent", x.status === 200 && x.sent.length === 1);
  x = await run(env(), { id: "u9", phone: "", new_phone: "61452510904", last_sign_in_at: "2026-11-10T08:00:00Z" });
  pass("a login adding its first mobile (new_phone, no +) is sent", x.status === 200 && sentTo(x) === "61452510904");
  x = await run(env(), { id: "u9", phone: "", new_phone: "447700900123", last_sign_in_at: "2026-11-10T08:00:00Z" });
  pass("a login asking to add a UK mobile is refused", x.status === 400 && x.sent.length === 0);
  x = await run(env(), { id: "u9", phone: "61412345678", new_phone: "447700900123", last_sign_in_at: "2026-11-10T08:00:00Z" });
  pass("a login WITH an AU mobile and a foreign pending one: the code still goes to its AU mobile", x.status === 200 && sentTo(x) === "61412345678");
  x = await run(env(), {}, { body: JSON.stringify({ phone: "+447700900123", otp: OTP }) });
  pass("the defensive payload.phone shape gets the same rule", x.status === 400 && x.sent.length === 0);
  x = await run(env(), fresh("+61412345678;x"));
  pass("an AU mobile with other characters stuck on is refused (the string checked is the string sent)", x.status === 400 && x.sent.length === 0);

  /* THE BARE 4-AND-EIGHT-DIGITS SHAPE (28 Nov 2026, review 118 SHOULD 2 = 18 Nov review 2 SHOULD 8). The provider is handed
     the string as typed, and digits with no "+" are read as international: "491234567" would go to +49. No caller sends it,
     so it is refused, and every string that passes is one a provider reads as Australian as typed. */
  var BARE = ["491234567", "412345678", "4 1234 5678", " 491234567 "];
  for (i = 0; i < BARE.length; i++) {
    ALL_NUMBER_TEXT.push(BARE[i]);
    x = await run(env(), fresh(BARE[i]));
    pass("country on: the bare shape '" + BARE[i] + "' is refused (400) with nothing sent", x.status === 400 && x.sent.length === 0 && wellFormedRefusal(x, 400), x.status + " " + sentTo(x));
  }
  x = await run(env(), known("491234567"));
  pass("a KNOWN login with that bare shape is refused all the same (the country rule has no known-login exemption)", x.status === 400 && x.sent.length === 0, x.status);
  x = await run(env({ SMS_COUNTRY: "watch" }), fresh("491234567"));
  pass("SMS_COUNTRY=watch: the bare shape is sent as typed (watch is the old hook) and logged would-refuse", x.status === 200 && sentTo(x) === "491234567" && /would-refuse=country/.test(x.logs), x.status + " " + x.logs);
  var AU_SHAPES = ["61412345678", "+61412345678", "0412345678", "+61 4 1234 5678", "0412 345 678", "0061412345678"];
  var auAll = true, auSaw = [];
  for (i = 0; i < AU_SHAPES.length; i++) {
    x = await run(env(), known(AU_SHAPES[i]));
    if (!(x.status === 200 && x.sent.length === 1 && sentTo(x) === AU_SHAPES[i].trim())) { auAll = false; auSaw.push(AU_SHAPES[i] + "=" + x.status); }
  }
  pass("every Australian shape a caller sends still goes, to exactly the string given", auAll, auSaw.join(", "));

  /* THE REFUSAL WORDS CARRY THE SUPPORT HOURS (INBOX 884): the hook's copy of the line is the 884 line, word for word,
     and each of the three refusals ends in it, once. (The billing Worker builds its line from parts; the game Worker, which cannot
     import either, keeps a literal copy, as the hook now does.) */
  var HOURS = "Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).";
  var hl = /^const VP_SUPPORT_HOURS_LINE = '([^']+)';/m.exec(SRC), game = /^const VP_SUPPORT_HOURS_LINE = '([^']+)';/m.exec(find("venueplay-backend/worker/venueplay-game.js"));
  pass("the hook's VP_SUPPORT_HOURS_LINE is the line test-support-hours-884 holds (the cancel page's words) and the game Worker's copy, word for word", !!hl && !!game && hl[1] === game[1] && hl[1] === HOURS, hl && hl[1]);
  x = await run(env(), fresh("447700900123"));
  var refMsg = function (y) { try { return JSON.parse(y.body).error.message; } catch (e) { return ""; } };
  var m400 = refMsg(x);
  pass("the country refusal (400) a caller gets ends in the hours line, once, with the number once", m400.slice(-HOURS.length) === HOURS && m400.split("07 5228 3667").length === 2 && m400.split("Monday to Friday").length === 2, m400);
  pass("all three refusal words in the source end in the hours line (none types the number bare)",
       /refuseCountry: '[^'\n]+\. ' \+ VP_SUPPORT_HOURS_LINE,/.test(SRC) && /refuseCap: '[^'\n]+\. ' \+ VP_SUPPORT_HOURS_LINE,/.test(SRC) && /refuseStore: '[^'\n]+\. ' \+ VP_SUPPORT_HOURS_LINE\n/.test(SRC)
       && SRC.slice(SRC.indexOf("const SMSG = {"), SRC.indexOf("function smsgDigits")).indexOf("5228") < 0);

  /* ---- 2. THE COUNTRY SWITCH ---- */
  x = await run(env({ SMS_COUNTRY: "watch" }), fresh("447700900123"));
  pass("SMS_COUNTRY=watch: a UK number is SENT", x.status === 200 && x.sent.length === 1);
  pass("and the log says it would have been refused", /would-refuse=country/.test(x.logs), x.logs);
  x = await run(env({ SMS_COUNTRY: "watch" }), fresh("61412345678"));
  pass("watch: an AU number logs no would-refuse", x.status === 200 && !/would-refuse/.test(x.logs), x.logs);
  x = await run(env({ SMS_COUNTRY: "off" }), fresh("447700900123"));
  pass("SMS_COUNTRY=off: a UK number is sent and no country decision is logged", x.status === 200 && x.sent.length === 1 && !/country\b.*refuse|rule=country/.test(x.logs), x.logs);
  x = await run(env({ SMS_COUNTRY: " ON " }), fresh("447700900123"));
  pass("' ON ' (case, spaces) is on", x.status === 400);
  x = await run(env({ SMS_COUNTRY: "yes" }), fresh("447700900123"));
  pass("a typo ('yes') is on, the safe side for money; it cannot refuse an AU host", x.status === 400);
  x = await run(env({ SMS_COUNTRY: "yes" }), fresh("61412345678"));
  pass("and with the typo an AU host is still sent", x.status === 200 && x.sent.length === 1);
  x = await run(env(), fresh("447700900123"));
  pass("the refusal names the country prefix in the log and nothing more of the number",
       /country=\+44 len=12/.test(x.logs) && /decision=refuse rule=country/.test(x.logs) && noNumbersOrCode(x.logs), x.logs);
  pass("the refusal is well-formed JSON in the hook error shape, with the support phone (format NOT CHECKED against Supabase's docs)",
       wellFormedRefusal(x, 400), x.body);

  /* ---- 3. CAPS: no store, off, and the fiction range ---- */
  x = await run(env({ SMS_CAPS: "on" }), fresh("61412345678"));
  pass("caps on but no SUPABASE_URL/SUPABASE_SERVICE_KEY: sent, no store call, logged as store=none",
       x.status === 200 && x.storeAll.length === 0 && /store=none/.test(x.logs), x.logs);
  x = await run(env({ SMS_CAPS: "on", SUPABASE_URL: "https://store.example" }), fresh("61412345678"));
  pass("half a store setup (URL, no key) is no store", x.status === 200 && x.storeAll.length === 0);
  x = await run(env({ SMS_CAPS: "on", SUPABASE_URL: "https://store.example" }), fresh("447700900123"));
  pass("and the country rule still runs without a store", x.status === 400);
  TABLE = {}; TICKETS = [];
  for (i = 0; i < 9; i++) x = await run(capsEnv("off"), fresh("61411111111"));
  pass("SMS_CAPS=off: the 9th code to one new number is sent and the store is never asked", x.status === 200 && x.storeAll.length === 0 && Object.keys(TABLE).length === 0);
  for (i = 0; i < 9; i++) x = await run(capsEnv("on"), fresh("61491570123"));
  pass("the fiction range is never counted (tests and prove-checks cannot trip a cap)", x.status === 200 && x.storeAll.length === 0 && Object.keys(TABLE).length === 0);

  /* ---- 4. A NEW NUMBER, caps on ---- */
  TABLE = {}; TICKETS = []; ALL_NUMBER_TEXT.push("61422222222");
  var statuses = [];
  for (i = 0; i < 7; i++) { x = await run(capsEnv("on"), fresh("61422222222")); statuses.push(x.status); }
  pass("on: a new number gets 6 codes in a day", statuses.slice(0, 6).every(function (s) { return s === 200; }), statuses.join(","));
  pass("and the 7th is refused (429) with nothing sent", statuses[6] === 429 && x.sent.length === 0, statuses.join(","));
  pass("the cap refusal is well-formed JSON with the support phone", wellFormedRefusal(x, 429), x.body);
  pass("the log names the cap that was hit", /decision=refuse rule=number/.test(x.logs), x.logs);
  pass("one HQ ticket was filed, urgent, sales, with the source and no number or code",
       TICKETS.length === 1 && TICKETS[0].priority === "urgent" && TICKETS[0].category === "sales" && /auth/.test(TICKETS[0].message)
       && noNumbersOrCode(JSON.stringify(TICKETS[0])), JSON.stringify(TICKETS));
  x = await run(capsEnv("on"), fresh("61422222222"));
  pass("an 8th refusal in the same hour files no second ticket", x.status === 429 && TICKETS.length === 1, TICKETS.length);
  pass("the count keys are hashed: no stored key holds the number",
       Object.keys(TABLE).every(function (k) { return k.indexOf("22222222") < 0; }) && Object.keys(TABLE).some(function (k) { return /^sms:nd:[0-9a-f]{32}\|/.test(k); }), Object.keys(TABLE).join(" "));
  x = await run(capsEnv("on"), fresh("+61 422 222 222"));
  pass("the same number written another way is the same count (normalised before hashing)", x.status === 429);
  x = await run(capsEnv("on"), fresh("61433333333"));
  pass("a different new number is not affected", x.status === 200 && x.sent.length === 1);

  /* ---- 5. TIME: the count is made before a new number's text, nothing before a known login's ----
     10 Dec 2026 (break test #1): "on" used to READ the counts, send, and write them after the reply, so a burst all read the
     same count and all went. Now the three vp_help_hit counts (atomic add-and-compare) are made BEFORE the text. */
  TABLE = {}; TICKETS = [];
  x = await run(capsEnv("on"), fresh("61444444444"));
  pass("a new number: the 3 counts (vp_help_hit, POST) are made BEFORE the text, and there is no separate read",
       x.status === 200 && x.storeBefore.length === 3 && x.storeBefore.every(function (c) { return c.method === "POST" && /vp_help_hit/.test(c.url); }),
       x.storeBefore.map(function (c) { return c.method + " " + c.url; }).join(" ; "));
  pass("those counts have one deadline under a second", DELAYS.indexOf(800) >= 0, "delays " + DELAYS);
  pass("and nothing is counted twice (3 hits in all, none after the reply)",
       x.storeAll.filter(function (c) { return /vp_help_hit/.test(c.url); }).length === 3, x.storeAll.length);
  x = await run(capsEnv("on"), known("61455555555"));
  pass("a known login: ZERO store calls before its text", x.status === 200 && x.storeBefore.length === 0, x.storeBefore.length);
  pass("and its count is still written after the reply", x.storeAll.length === 1 && /vp_help_hit/.test(x.storeAll[0].url), x.storeAll.length);
  x = await run(capsEnv("on"), fresh("61466666666"), { noCtx: true });
  pass("with no ctx (an old caller) the hook still answers and sends", x.status === 200 && x.sent.length === 1);

  /* ---- 6. A KNOWN LOGIN IS NEVER REFUSED ON A COUNT ---- */
  TABLE = {}; TICKETS = []; ALL_NUMBER_TEXT.push("61477777777");
  var allSent = true;
  for (i = 0; i < 40; i++) { x = await run(capsEnv("on"), known("61477777777")); if (x.status !== 200 || x.sent.length !== 1) allSent = false; }
  pass("on: 40 codes in a day to a host who has signed in before: all 40 sent", allSent);
  pass("and past 10 it files ONE HQ ticket (somebody may know the host's number), no number in it",
       TICKETS.length === 1 && /known login/.test(TICKETS[0].message) && noNumbersOrCode(JSON.stringify(TICKETS[0])), JSON.stringify(TICKETS));
  TABLE = {}; TICKETS = [];
  seed("sms:src:auth:h", 3600, 5000); seed("sms:src:auth:d", 86400, 5000);
  x = await run(capsEnv("on"), known("61478888888"));
  pass("auth source far over its caps: a known host is still sent", x.status === 200 && x.sent.length === 1);
  x = await run(capsEnv("on"), { id: "h2", phone: "61478888899", phone_confirmed_at: "2026-10-01T00:00:00Z" });
  pass("known by a confirmed mobile alone (no last_sign_in_at) is known too", x.status === 200 && x.sent.length === 1 && /known=yes/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), { id: "h3", phone: "", new_phone: "61478888877", last_sign_in_at: "2026-11-01T00:00:00Z" });
  pass("a login adding its first mobile, signed in by its link, is known", x.status === 200 && /known=yes/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61478888866"));
  pass("while a NEW number on the same full source is refused", x.status === 429 && /rule=sourceHour\+sourceDay/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), known("61478888899"), { body: JSON.stringify({ user: { phone: "61478888899", phone_confirmed_at: null, last_sign_in_at: null }, sms: { otp: OTP } }) });
  pass("null sign-in fields are NOT known", x.status === 429 && /known=no/.test(x.logs), x.logs);

  /* ---- 7. EACH SOURCE HAS ITS OWN CAPS ---- */
  TABLE = {}; TICKETS = [];
  var tryStatuses = [];
  for (i = 0; i < 21; i++) { var n = "614" + String(50000000 + i); x = await run(capsEnv("on"), fresh(n), { id: "vptry_" + i }); tryStatuses.push(x.status); }
  pass("tryit: 20 new numbers in an hour are sent, the 21st refused",
       tryStatuses.slice(0, 20).every(function (s) { return s === 200; }) && tryStatuses[20] === 429, tryStatuses.join(","));
  x = await run(capsEnv("on"), fresh("61460000001"), { id: "vpquick_1" });
  pass("tryit spent does not stop quick", x.status === 200 && /source=quick/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61460000002"), { id: "vpstart_1" });
  pass("nor start", x.status === 200 && /source=start/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61460000003"));
  pass("nor a Supabase sign-in (auth)", x.status === 200 && /source=auth/.test(x.logs), x.logs);
  seed("sms:src:quick:h", 3600, 60);
  x = await run(capsEnv("on"), fresh("61460000004"), { id: "vpquick_2" });
  pass("quick over its hourly cap refuses a new number", x.status === 429 && /rule=sourceHour/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), known("61460000005"), { id: "vpquick_3" });
  pass("but sends to a known login", x.status === 200);
  x = await run(capsEnv("on"), fresh("61460000006"), { id: "vpstart_2" });
  pass("and start is still open", x.status === 200);
  seed("sms:src:start:d", 86400, 400);
  x = await run(capsEnv("on"), fresh("61460000007"), { id: "vpstart_3" });
  pass("start over its DAILY cap refuses a new number", x.status === 429 && /rule=sourceDay/.test(x.logs), x.logs);
  pass("each spent source filed its own ticket (tryit, quick, start)",
       TICKETS.length === 3 && /tryit/.test(TICKETS[0].subject) && /quick/.test(TICKETS[1].subject) && /start/.test(TICKETS[2].subject), TICKETS.map(function (t) { return t.subject; }).join(" / "));
  x = await run(capsEnv("on"), fresh("61460000008"), { id: "msg_vptry_x" });
  pass("only a webhook-id that STARTS with a prefix picks the source", /source=auth/.test(x.logs), x.logs);
  /* host sign-up (30 Nov 2026, review SHOULD 7): its own source, so it never spends venue sign-up's allowance */
  TABLE = {}; TICKETS = [];
  x = await run(capsEnv("on"), fresh("61460000009"), { id: "vphost_1" });
  pass("host: a vphost_ code counts as source host, and is sent", x.status === 200 && /source=host/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61460000012"), { id: "msg_vphost_x" });
  pass("host: only a webhook-id that STARTS with vphost_ is host (msg_vphost_x stays auth)", /source=auth/.test(x.logs) && !/source=host/.test(x.logs), x.logs);
  seed("sms:src:host:d", 86400, 200);
  x = await run(capsEnv("on"), fresh("61460000010"), { id: "vphost_2" });
  pass("host over its DAILY cap (200) refuses a new number", x.status === 429 && /source=host/.test(x.logs) && /rule=sourceDay/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61460000011"), { id: "vpstart_4" });
  pass("while start (venue sign-up) is still open: host never spends its allowance", x.status === 200 && /source=start/.test(x.logs), x.logs);
  /* pub login codes (15 Dec 2026, builds/pub-login-text-code-15dec.md): their own source, so they never spend host sign-up's */
  TABLE = {}; TICKETS = [];
  x = await run(capsEnv("on"), fresh("61460000013"), { id: "vppub_1" });
  pass("pub: a vppub_ code counts as source pub, and is sent", x.status === 200 && /source=pub/.test(x.logs), x.logs);
  seed("sms:src:pub:d", 86400, 60);
  x = await run(capsEnv("on"), fresh("61460000014"), { id: "vppub_2" });
  pass("pub over its DAILY cap (60) refuses a new number", x.status === 429 && /source=pub/.test(x.logs) && /rule=sourceDay/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61460000015"), { id: "vphost_3" });
  pass("while host sign-up is still open: pub never spends its allowance", x.status === 200 && /source=host/.test(x.logs), x.logs);

  /* ---- 8. WATCH: counts and alerts, refuses nothing on a count ---- */
  TABLE = {}; TICKETS = [];
  statuses = [];
  for (i = 0; i < 8; i++) { x = await run(capsEnv("watch"), fresh("61488888888")); statuses.push(x.status); }
  pass("watch: the 7th and 8th codes to one new number are SENT", statuses.every(function (s) { return s === 200; }), statuses.join(","));
  pass("and logged as would-refuse", /decision=send would-refuse=number/.test(x.logs), x.logs);
  pass("and the alert still fires once", TICKETS.length === 1 && /watch/.test(TICKETS[0].message), TICKETS.length);
  x = await run(capsEnv(""), fresh("61488888888"));
  pass("SMS_CAPS absent: watch (sent, would-refuse logged)", x.status === 200 && /caps=watch/.test(x.logs) && /would-refuse/.test(x.logs), x.logs);
  x = await run(capsEnv("yes"), fresh("61488888888"));
  pass("SMS_CAPS typo: watch, never on", x.status === 200 && /caps=watch/.test(x.logs), x.logs);
  x = await run(capsEnv("watch"), fresh("447700900123"));
  pass("watch caps do not weaken the country rule (still refused)", x.status === 400);
  /* WATCH READS AFTER THE REPLY (plan review SHOULD 1): watch cannot refuse on a count, so a new number's text waits
     on no store call at all; the read, the log line, any alert and the counts all come after the send. */
  TABLE = {}; TICKETS = [];
  x = await run(capsEnv("watch"), fresh("61487777777"));
  pass("watch: a NEW number has ZERO store calls before its text (the read is not awaited)",
       x.status === 200 && x.sent.length === 1 && x.storeBefore.length === 0, x.storeBefore.map(function (c) { return c.method; }).join(","));
  pass("and the read still happens, after the send: one GET then the 3 hits",
       x.storeAll.length === 4 && x.storeAll[0].method === "GET" && x.storeAll.slice(1).every(function (c) { return /vp_help_hit/.test(c.url); }),
       x.storeAll.map(function (c) { return c.method + " " + c.url.replace("https://store.example", ""); }).join(" ; "));
  pass("and its decision line is still logged", /caps=watch number=0\/6 .*decision=send/.test(x.logs), x.logs);
  for (i = 0; i < 6; i++) x = await run(capsEnv("watch"), fresh("61487777777"));
  pass("watch over the per-number cap: sent, nothing awaited before it, would-refuse logged after",
       x.status === 200 && x.sent.length === 1 && x.storeBefore.length === 0 && /decision=send would-refuse=number/.test(x.logs), x.logs);
  x = await run(capsEnv("on"), fresh("61487777766"));
  pass("while ON still counts BEFORE the send (3 vp_help_hit, no GET), because only on can refuse",
       x.storeBefore.length === 3 && x.storeBefore.every(function (c) { return c.method === "POST"; }), x.storeBefore.length);
  TABLE = {}; TICKETS = []; STORE = "hang";
  x = await run(capsEnv("watch"), fresh("61487777755"), { fireTimers: true });
  pass("watch with a hung store: the text goes with no wait on the store", x.status === 200 && x.sent.length === 1 && x.storeBefore.length === 0, x.storeBefore.length);
  STORE = "ok";

  /* ---- 9. THE STORE FAILS: closed for new numbers, open for known logins ---- */
  var modes = ["500", "throw", "hang"];
  for (i = 0; i < modes.length; i++) {
    TABLE = {}; TICKETS = []; STORE = modes[i];
    x = await run(capsEnv("on"), fresh("61499999999"), { fireTimers: modes[i] === "hang" });
    pass("store " + modes[i] + ", on: a NEW number is refused (fail closed, 503) with nothing sent",
         x.status === 503 && x.sent.length === 0 && wellFormedRefusal(x, 503) && /rule=store/.test(x.logs), x.status + " " + x.logs);
    x = await run(capsEnv("on"), known("61499999998"), { fireTimers: modes[i] === "hang" });
    pass("store " + modes[i] + ", on: a KNOWN login is sent (fail open)", x.status === 200 && x.sent.length === 1, x.status + " " + x.logs);
    x = await run(capsEnv("watch"), fresh("61499999997"), { fireTimers: modes[i] === "hang" });
    pass("store " + modes[i] + ", watch: a new number is sent and logged", x.status === 200 && /would-refuse=store/.test(x.logs), x.logs);
  }
  STORE = "ok";
  TABLE = {}; TICKETS = [];
  x = await run(capsEnv("on", { SUPABASE_SERVICE_KEY: "wrong-key" }), fresh("61499999996"));
  pass("a wrong service key is a store fault: new number refused", x.status === 503);
  x = await run(capsEnv("on", { SUPABASE_SERVICE_KEY: "wrong-key" }), known("61499999995"));
  pass("and a known login still sent", x.status === 200 && x.sent.length === 1);
  /* A fault INSIDE the guard (a bug, not the store) never stops a host's code: country rule only. */
  var realDigest = crypto.subtle.digest;
  crypto.subtle.digest = function () { throw new TypeError("digest broke"); };
  x = await run(capsEnv("on"), known("61499999994"));
  pass("the count key cannot be made: a host is still sent", x.status === 200 && x.sent.length === 1, x.status + " " + x.logs);
  crypto.subtle.digest = realDigest;
  var realCheck = smsgCheck;
  smsgCheck = function () { return Promise.reject(new TypeError("guard bug")); };
  x = await run(capsEnv("on"), known("61499999993"));
  pass("a throw inside the guard: a host is still sent", x.status === 200 && x.sent.length === 1 && /fault, country rule only/.test(x.logs), x.status + " " + x.logs);
  x = await run(capsEnv("on"), fresh("447700900123"));
  pass("and a UK number is still refused by the country rule alone", x.status === 400 && x.sent.length === 0, x.status);
  smsgCheck = realCheck;

  /* ---- 10. THE SIGNATURE IS UNCHANGED, AND BOTH SECRETS GET THE SAME RULES ---- */
  var SINGAPORE = bytesToBase64(new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24]));
  var SYDNEY    = bytesToBase64(new Uint8Array([201,202,203,204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224]));
  var STRANGER  = bytesToBase64(new Uint8Array([99,98,97,96,95,94,93,92,91,90,89,88,87,86,85,84,83,82,81,80,79,78,77,76]));
  async function signed(secret, phone) {
    var body = JSON.stringify({ user: { phone: phone, last_sign_in_at: "2026-11-01T00:00:00Z" }, sms: { otp: OTP } });
    var id = "msg_sig", ts = String(Math.floor(NOW / 1000));
    var sig = bytesToBase64(_hmac(base64ToBytes(secret), _utf8(id + "." + ts + "." + body)));
    return { body: body, headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + sig } };
  }
  var SIGENV = { SEND_SMS_HOOK_SECRET: SYDNEY + "," + SINGAPORE, MOBILEMESSAGE_USERNAME: "mmuser", MOBILEMESSAGE_PASSWORD: "mmpass" };
  var s = await signed(SYDNEY, "61412345678");
  x = await run(SIGENV, null, s);
  pass("signed by the Sydney (live) secret, no +: sent", x.status === 200 && x.sent.length === 1, x.status);
  s = await signed(SINGAPORE, "61412345678");
  x = await run(SIGENV, null, s);
  pass("signed by the OLD Singapore secret, still accepted (main: check that project's hook)", x.status === 200 && x.sent.length === 1, x.status);
  s = await signed(SINGAPORE, "447700900123");
  x = await run(SIGENV, null, s);
  pass("and a UK number signed by the Singapore secret is refused all the same", x.status === 400 && x.sent.length === 0, x.status);
  s = await signed(STRANGER, "61412345678");
  x = await run(SIGENV, null, s);
  pass("a stranger's signature: 401 before any guard work or store call", x.status === 401 && x.sent.length === 0 && CALLS.length === 0 && !/sms-guard/.test(x.logs), x.status + " " + x.logs);
  x = await run({ SEND_SMS_HOOK_SECRET: SYDNEY, MOBILEMESSAGE_USERNAME: "a", MOBILEMESSAGE_PASSWORD: "b" }, fresh("61412345678"));
  pass("an unsigned request with a secret set: 401", x.status === 401 && x.sent.length === 0);

  /* ---- 11. LOGS AND TICKETS, ACROSS THE WHOLE RUN ---- */
  TABLE = {}; TICKETS = []; var everything = [];
  for (i = 0; i < TABLE20.length; i++) { x = await run(capsEnv("on"), fresh(TABLE20[i][0])); everything.push(x.logs); }
  for (i = 0; i < 12; i++) { x = await run(capsEnv("on"), known("61477777777")); everything.push(x.logs); }
  for (i = 0; i < 8; i++) { x = await run(capsEnv("on"), fresh("61422222222")); everything.push(x.logs); }
  everything.push(JSON.stringify(TICKETS));
  pass("no log line and no ticket holds any test number (last 8 digits) or the code", noNumbersOrCode(everything.join("\n")), "");
  pass("the log lists the user's field NAMES (to check Supabase's payload), never their values",
       /fields=id,last_sign_in_at,phone,phone_confirmed_at/.test(everything.join("\n")) && everything.join("\n").indexOf("2026-11-10T08") < 0, "");
  pass("tickets were filed for the country and the caps", TICKETS.some(function (t) { return /outside Australia/.test(t.subject); }) && TICKETS.some(function (t) { return /cap was reached/.test(t.subject); }) && TICKETS.some(function (t) { return /host mobile/.test(t.subject); }),
       TICKETS.map(function (t) { return t.subject; }).join(" / "));
  pass("a country ticket says the prefix only", TICKETS.filter(function (t) { return /outside Australia/.test(t.subject); }).every(function (t) { return /starting \+\d\d \(/.test(t.message); }), "");
  pass("no em dash in anything a person reads", SRC.slice(SRC.indexOf("SMS GUARD BEGIN"), SRC.indexOf("SMS GUARD END")).indexOf("\u2014") < 0);

  /* ---- 12. A BURST AT ONCE (break test 10 Dec 2026, builds/break-test-10dec/signups.md #1) ----
     The proof: 40 new numbers at the same moment with one place left in the hour, and 10 at once to one new number with one
     of its 6 left. Read-then-send-then-write let ALL of them through (40 and 10 texts). Count-first lets exactly one. */
  function oneReq(e, user, id) {
    var body = JSON.stringify({ user: user, sms: { otp: OTP } }), h = { "webhook-id": id };
    return WORKER.fetch({ method: "POST", url: "https://venueplay-sms.example/", headers: { get: function (k) { return h[k.toLowerCase()] || null; } },
      text: function () { return Promise.resolve(body); } }, e, CTX);
  }
  function mmSends() { return CALLS.filter(function (c) { return c.which === "mm"; }).length; }
  var START_HOUR = +(/perSourceHour: \{[^}]*\bstart: (\d+)/.exec(SRC) || [0, 0])[1];
  TABLE = {}; TICKETS = []; CALLS = []; PENDING = []; LOGS = [];
  seed("sms:src:start:h", 3600, START_HOUR - 1);
  var burst = [];
  for (i = 0; i < 40; i++) { var bph = "+614" + String(10000000 + i * 7919).slice(-8); ALL_NUMBER_TEXT.push(bph); burst.push(oneReq(capsEnv("on"), fresh(bph), "vpstart_b" + i)); }
  var bAnswers = await Promise.all(burst); await Promise.all(PENDING);
  pass("burst: 40 new numbers AT ONCE with 1 place left in start's hour: exactly 1 texted, 39 refused 429",
       START_HOUR > 0 && mmSends() === 1 && bAnswers.filter(function (r) { return r.status === 429; }).length === 39, "start hour " + START_HOUR + ", sent " + mmSends());
  pass("burst: the refusals say the cap in the log (rule=sourceHour), no number or code", /decision=refuse rule=sourceHour/.test(LOGS.join(" | ")) && noNumbersOrCode(LOGS.join(" | ")), "");
  TABLE = {}; CALLS = []; PENDING = [];
  var bone = "+61498765432"; ALL_NUMBER_TEXT.push(bone);
  seed("sms:nd:" + (await smsgHash(capsEnv("on"), smsgDigits(bone))), 86400, 5);
  var b2 = []; for (i = 0; i < 10; i++) b2.push(oneReq(capsEnv("on"), fresh(bone), "vpstart_one" + i));
  await Promise.all(b2); await Promise.all(PENDING);
  pass("burst: 10 AT ONCE to one new number with 5 of its 6 spent today: exactly 1 texted", mmSends() === 1, "sent " + mmSends());
  pass("burst: a refusal by the number's own cap spends none of the source's allowance (only the 1 that went is counted)",
       (TABLE["sms:src:start:h|" + win(3600)] || 0) === 1 && (TABLE["sms:src:start:d|" + win(86400)] || 0) === 1, JSON.stringify(TABLE));
  TABLE = {}; CALLS = []; PENDING = [];
  var kb = []; for (i = 0; i < 12; i++) kb.push(oneReq(capsEnv("on"), known("61477777700"), "msg_k" + i));
  await Promise.all(kb); await Promise.all(PENDING);
  pass("burst: 12 at once to a KNOWN login are all sent (never refused on a count)", mmSends() === 12, "sent " + mmSends());

  print("");
  print(bad ? (bad + " OF " + ran + " FAILED") : ("ALL " + ran + " CHECKS PASSED"));
})();
