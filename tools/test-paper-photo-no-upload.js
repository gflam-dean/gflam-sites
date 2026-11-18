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

   The Worker half (no route keeps an image it is sent) is tools/test-paper-photo-worker-no-image.js.

   Run: jsc tools/test-paper-photo-no-upload.js   (from the repo root) */
var window = this, self = this;
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra && !c ? '   -> ' + extra : '')); if (!c) bad++; }

var MARK = 'venueplay/app/trivia/mark.html';
var PHONE_FILES = [MARK, 'venueplay/app/vp-sheetread.js', 'venueplay/app/vp-papersheet.js', 'venueplay/app/vp-paperphoto.js'];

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
var markSrc = readFile(MARK);
var fetches = markSrc.match(/\bfetch\s*\(/g) || [];
show('mark.html: exactly one network call, and it posts JSON.stringify(body)', fetches.length === 1 &&
  markSrc.indexOf('return fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(body) })') >= 0, fetches.length + ' fetch call(s)');
var srcs = (markSrc.match(/<script[^>]*\ssrc="[^"]*"/g) || []).map(function (s) { return /src="([^"]*)"/.exec(s)[1]; });
var WANT_SRCS = ['/app/vendor/supabase-js-2.118.0.min.js', '/app/vp-session.js', '/app/vendor/jsQR-1.4.0.min.js', '/app/vp-papersheet.js', '/app/vp-sheetread.js'];
show('mark.html loads only its five known scripts (nothing new that could send a picture)', srcs.join('|') === WANT_SRCS.join('|'), srcs.join(', '));
var sets = markSrc.match(/\.setItem\(/g) || [];
show('mark.html writes the phone\'s storage in one place only (the marking pass)', sets.length === 1 && /\(stay \? localStorage : sessionStorage\)\.setItem\(KEY, JSON\.stringify\(o\)\)/.test(markSrc), sets.length + ' setItem');

/* ---- 2. the real page script, run in a stand-in browser ---- */
print('\n2. the real mark.html script, fed a photo both ways in');
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
load('tools/paper-sheet-sim.js');      // loads vp-papersheet.js
load('venueplay/app/vp-sheetread.js');

var SID = '33333333-3333-4333-8333-333333333333', GAME = '77777777-7777-4777-8777-777777777777';
var CASE = SIM.makeCase('clean', 0, { design: 3, mark: 'fill' });
// the drawn photo as a phone's canvas hands it over: RGBA bytes, 0..255 (the sim draws one grey channel)
var PHOTO = (function (g) { var d = new Uint8ClampedArray(g.w * g.h * 4); for (var i = 0; i < g.w * g.h; i++) { d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = g.gray[i]; d[4 * i + 3] = 255; } return { w: g.w, h: g.h, data: d }; })(CASE.img);
var FILE_NAME = 'IMG_4471-sheet-photo.jpg';

// what the stand-in browser saw
var NET = [], OTHER = [], STORE = {}, URLS = { made: [], freed: [] }, TIMERS = [];
function note(what) { OTHER.push(what); }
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
function setTimeout(f) { TIMERS.push(f); return TIMERS.length; }
function clearTimeout() {}
function requestAnimationFrame() { return 0; }
function cancelAnimationFrame() {}
var location = { search: '?s=' + SID + '&h=ONEUSECODE', pathname: '/app/trivia/mark.html' };
var history = { replaceState: function () {} };
function storage(name) { return { getItem: function (k) { return (name + k) in STORE ? STORE[name + k] : null; }, setItem: function (k, v) { STORE[name + k] = String(v); }, removeItem: function (k) { delete STORE[name + k]; } }; }
var localStorage = storage('local:'), sessionStorage = storage('session:');
var navigator = { userAgent: 'jsc', sendBeacon: function () { note('sendBeacon'); return true; }, mediaDevices: undefined };

/* A canvas: drawing a picture onto it and reading it back gives that picture's pixels, so "Take a photo instead" reads the
   drawn sheet the way a phone would. */
function Ctx(cv) { this.cv = cv; }
Ctx.prototype.drawImage = function (src) { if (src && src.__px) this.cv.__px = src.__px; else if (src && src.__fromCanvas) this.cv.__px = src.__fromCanvas; };
Ctx.prototype.getImageData = function (x, y, w, h) { var p = this.cv.__px || { w: w, h: h, data: new Uint8ClampedArray(w * h * 4) }; return { width: p.w, height: p.h, data: p.data }; };
Ctx.prototype.putImageData = function (d) { this.cv.__fromCanvas = { w: d.width, h: d.height, data: d.data }; };
['clearRect', 'fillRect', 'save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'stroke'].forEach(function (k) { Ctx.prototype[k] = function () {}; });
Ctx.prototype.toDataURL = function () { note('toDataURL'); return 'data:image/png;base64,AAAA'; };
function El(tag, id) {
  this.tagName = String(tag || 'div').toUpperCase(); this.id = id || ''; this.textContent = ''; this.innerHTML = ''; this.value = ''; this.disabled = false; this.hidden = false;
  this.checked = false; this.style = {}; this.children = []; this.h = {}; this.attrs = {}; this.clientWidth = 360; this.clientHeight = 640; this.width = 0; this.height = 0;
  var cls = {}; this.classList = { toggle: function (c, on) { if (on === undefined) on = !cls[c]; cls[c] = !!on; }, contains: function (c) { return !!cls[c]; }, add: function (c) { cls[c] = true; }, remove: function (c) { cls[c] = false; } };
}
El.prototype.addEventListener = function (t, f) { (this.h[t] = this.h[t] || []).push(f); };
El.prototype.fire = function (t, ev) { var self = this; (this.h[t] || []).forEach(function (f) { f.call(self, ev || { target: self }); }); };
El.prototype.click = function () { this.fire('click'); };
El.prototype.appendChild = function (c) { this.children.push(c); return c; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
El.prototype.getAttribute = function (k) { return k in this.attrs ? this.attrs[k] : null; };
El.prototype.closest = function () { return this; };
El.prototype.getContext = function () { return this.__ctx || (this.__ctx = new Ctx(this)); };
El.prototype.play = function () { return Promise.resolve(); };
var ELS = {};
var document = {
  getElementById: function (id) { return ELS[id] || (ELS[id] = new El('div', id)); },
  createElement: function (t) { return new El(t); },
  querySelectorAll: function () { return []; },
  head: new El('head'), body: new El('body')
};
/* A picked file: the browser opens it as a picture, then the page draws it on a canvas. */
function Image() { this.naturalWidth = 0; this.naturalHeight = 0; }
Object.defineProperty(Image.prototype, 'src', { set: function (u) {
  var it = URLS.made.filter(function (m) { return m.url === u; })[0], me = this;
  if (!it || !it.file.__px) { Promise.resolve().then(function () { me.onerror && me.onerror(); }); return; }
  me.__px = it.file.__px; me.naturalWidth = it.file.__px.w; me.naturalHeight = it.file.__px.h;
  Promise.resolve().then(function () { me.onload && me.onload(); });
} });
var supabase = { createClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: null } }); } } }; } };

/* The Worker, as far as the phone is concerned: answers by address, and records exactly what it was sent. */
var markCalls = 0;
function reply(o, status) { return Promise.resolve({ status: status || 200, json: function () { return Promise.resolve(JSON.parse(JSON.stringify(o))); } }); }
function fetch(url, opts) {
  opts = opts || {};
  NET.push({ url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body, bodyType: typeof opts.body });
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
var pageJs = inline[inline.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');

function settle() { return new Promise(function (res) { var n = 0; (function spin() { if (++n > 40) return res(); Promise.resolve().then(spin); })(); }); }
async function settled() { for (var i = 0; i < 6; i++) await settle(); }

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

  if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error('paper photo no upload: ' + bad + ' failed'); }
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('ERROR ' + (e && e.stack || e)); bad++; throw e; });
