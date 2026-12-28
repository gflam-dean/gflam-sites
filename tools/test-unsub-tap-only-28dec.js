/* THE SIGNED /unsubscribe PAGE WRITES NOTHING UNTIL THE BUTTON IS PRESSED (A12-4, 28 Dec 2026 audit, r16/unsub-tap-only-28dec).
   The api Worker's GET /unsubscribe page used to POST the unsubscribe from its own script as soon as it loaded (the button was
   only inside <noscript>). Link-scanning mail security (Microsoft Safe Links, Mimecast) opens every link and runs the page's
   JavaScript, so it unsubscribed people who never asked: the fault venueplay/unsubscribe.html fixed on 14 Oct. The older
   "GET writes nothing" check (winback-unsubscribe.test.js) could not see it, because the server never runs the page's script.
   THIS suite RUNS the page's own script against a fake DOM and a fake fetch, then presses the button.
   Drives the REAL venueplay-api-FULL.js (routing included), harness from winback-unsubscribe.test.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-unsub-tap-only-28dec.js */
var pass = 0, fail = 0, steps = [];
function ok(label, good, detail) {
  if (typeof good !== 'boolean') throw new Error('condition must be a boolean: ' + label);
  if (good) { pass++; print('  PASS  ' + label + (detail ? '  (' + detail + ')' : '')); }
  else { fail++; print('  FAIL  ' + label + (detail ? '  (' + detail + ')' : '')); }
}
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
if (src.indexOf('vpHandleUnsubscribe') < 0) throw new Error('not the billing Worker with the unsubscribe');
load('partyplay-backend/worker/_test-sha256.js');
globalThis.TextEncoder = function () { this.encode = function (s) { return { _s: String(s) }; }; };
globalThis.crypto = { subtle: {
  importKey: function (fmt, k) { return Promise.resolve({ _k: k._s }); },
  sign: function (alg, key, msg) { return Promise.resolve(new Uint8Array(SHA.hmac(key._k, msg._s)).buffer); },
  digest: function () { return Promise.resolve(new Uint8Array(32).buffer); },
} };
globalThis.Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
globalThis.URL = function (u) {
  var m = String(u).match(/^https?:\/\/[^\/]+(\/[^?]*)(\?(.*))?$/);
  this.pathname = m ? m[1] : '/';
  var qs = m && m[3] ? m[3] : '';
  this.searchParams = { get: function (k) {
    var parts = qs.split('&');
    for (var i = 0; i < parts.length; i++) { var kv = parts[i].split('='); if (decodeURIComponent(kv[0]) === k) return decodeURIComponent(kv[1] || ''); }
    return null; } };
};
var UNSUB = [], calls = [];
function respond(status, body) {
  var text = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
  return Promise.resolve({ ok: status < 400, status: status, text: function () { return Promise.resolve(text); }, json: function () { return Promise.resolve(JSON.parse(text)); } });
}
globalThis.fetch = function (url, init) {
  url = String(url); init = init || {};
  var method = init.method || 'GET';
  calls.push({ url: url, method: method, body: init.body });
  if (/\/rest\/v1\/vp_unsubscribes/.test(url) && method === 'POST') {
    var row = JSON.parse(init.body);
    for (var i = 0; i < UNSUB.length; i++) if (UNSUB[i].email === row.email) return respond(409, { code: '23505' });
    UNSUB.push(row); return respond(201, null);
  }
  if (/\/rest\/v1\/vp_admin_audit/.test(url)) return respond(201, []);
  return respond(404, { message: 'not stubbed: ' + method + ' ' + url });
};
var worker;
eval(src.replace('export default {', 'worker = {').replace(/\};\s*$/, '};'));
var SECRET = 'vector-secret-26oct', VECTOR = 'ec1cd32e1edc8fdd2c5d190e1b0ed1a7', API = 'https://api.venueplay.com.au';
var ENV = { STRIPE_SECRET_KEY: 'x', STRIPE_WEBHOOK_SECRET: 'x', STRIPE_PRICE_MONTHLY: 'x', STRIPE_PRICE_ANNUAL: 'x',
            SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_KEY: 'k', RESEND_API_KEY: 're_x',
            MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p', CARD_LINK_SECRET: 'c', VP_UNSUB_SECRET: SECRET };
function req(method, path, body) { return { method: method, url: API + path, headers: { get: function () { return null; } }, text: function () { return Promise.resolve(body || ''); } }; }
function link(email, tok, extra) { return '/unsubscribe?e=' + encodeURIComponent(email) + '&t=' + tok + (extra || ''); }
function step(fn) { steps.push(fn); }

/* A browser, as little of one as the page's script touches. pageFetches is what the PAGE posts (kept apart from the Worker's
   own Supabase calls). Every element answers getElementById; submit listeners are kept so the test can press the button. */
var pageFetches = [], listeners = [], els = {};
function el(id) { return els[id] || (els[id] = { id: id, innerHTML: '', style: {}, addEventListener: function (ev, fn) { listeners.push({ id: id, ev: ev, fn: fn }); } }); }
function runPageScript(html) {
  pageFetches = []; listeners = []; els = {};
  var scripts = [], re = /<script>([\s\S]*?)<\/script>/g, m;
  while ((m = re.exec(html))) scripts.push(m[1]);
  var doc = { getElementById: el };
  var pf = function (u, init) { pageFetches.push({ url: String(u), method: (init && init.method) || 'GET', body: init && init.body }); return respond(200, 'unsubscribed'); };
  scripts.forEach(function (s) { (new Function('document', 'fetch', s))(doc, pf); });
  return scripts.length;
}
function drain() { return new Promise(function (r) { r(); }).then(function () {}).then(function () {}).then(function () {}); }
var PAGE = '';

// 1. GET: the page loads and its script runs, the way a scanner's headless browser runs it. Nothing is posted, nothing written.
step(function () {
  UNSUB = []; calls = [];
  return worker.fetch(req('GET', link('queen@example.com', VECTOR, '&c=winback')), ENV).then(function (r) {
    PAGE = r.body;
    ok('GET valid link answers 200', r.status === 200, String(r.status));
    var n = runPageScript(r.body);
    ok('the page has its script', n === 1, n + ' scripts');
    return drain().then(function () {
      ok('LOADING THE PAGE AND RUNNING ITS SCRIPT POSTS NOTHING (link scanners)', pageFetches.length === 0, JSON.stringify(pageFetches));
      ok('the GET wrote nothing to the database', calls.length === 0 && UNSUB.length === 0, calls.length + ' calls');
      ok('the button is a real button, not only inside <noscript>', /<button type="submit">Yes, take me off the list<\/button>/.test(r.body) && r.body.indexOf('<noscript>') < 0);
      ok('the page asks, it does not say it is already happening', /Take me off the list\?/.test(r.body) && r.body.indexOf('One moment') < 0);
      ok('the page names the address', r.body.indexOf('queen@example.com') >= 0);
      ok('the only listener is the form submit', listeners.length === 1 && listeners[0].id === 'f' && listeners[0].ev === 'submit', JSON.stringify(listeners.map(function (l) { return l.id + ':' + l.ev; })));
    });
  });
});

// 2. Pressing the button posts once, to the same signed URL, and that POST lands a row.
step(function () {
  var prevented = false;
  listeners[0].fn({ preventDefault: function () { prevented = true; } });
  return drain().then(function () {
    ok('the button posts exactly once', pageFetches.length === 1 && pageFetches[0].method === 'POST', JSON.stringify(pageFetches));
    var p = pageFetches[0] || {};
    ok('to the same signed URL, campaign kept', p.url === link('queen@example.com', VECTOR, '&c=winback'), p.url);
    ok('the body says via=page', p.body === 'via=page', p.body);
    ok('the form does not also submit natively', prevented === true);
    ok('after the post the page says you are off the list', /You&#39;re off the list/.test(els.msg && els.msg.innerHTML || ''));
    return worker.fetch(req('POST', p.url, p.body), ENV).then(function (r) {
      ok('the button POST answers 200', r.status === 200 && r.body === 'unsubscribed', r.status + ' ' + r.body);
      ok('a row is in vp_unsubscribes, source link:winback', UNSUB.length === 1 && UNSUB[0].email === 'queen@example.com' && UNSUB[0].source === 'link:winback', JSON.stringify(UNSUB));
    });
  });
});

// 3. RFC 8058 one-click, straight from a mail app (no page): still unsubscribes.
step(function () {
  var who = 'oneclick@example.org';
  return vpUnsubToken(ENV, who).then(function (t) {
    return worker.fetch(req('POST', link(who, t, '&c=monthly-report'), 'List-Unsubscribe=One-Click'), ENV).then(function (r) {
      ok('one-click POST answers 200, no page', r.status === 200 && !/<html/i.test(r.body), r.status + ' ' + r.body);
      ok('the one-click row is there, source one-click:monthly-report', UNSUB.length === 2 && UNSUB[1].email === who && UNSUB[1].source === 'one-click:monthly-report', JSON.stringify(UNSUB[1]));
    });
  });
});

// 4. The headers still offer one-click: List-Unsubscribe names this Worker's signed URL, List-Unsubscribe-Post says One-Click.
step(function () {
  return vpUnsubHeaders(ENV, 'queen@example.com', 'winback').then(function (h) {
    ok('List-Unsubscribe-Post is List-Unsubscribe=One-Click', h['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', JSON.stringify(h));
    ok('List-Unsubscribe carries the signed /unsubscribe URL', /<https:\/\/[^>]*\/unsubscribe\?e=queen%40example\.com&t=[0-9a-f]{32}/.test(h['List-Unsubscribe'] || ''), h['List-Unsubscribe']);
  });
});

// 5. A bad signature is refused, GET and POST, and nothing is written.
step(function () {
  UNSUB = []; calls = [];
  var bad = VECTOR.slice(0, 31) + (VECTOR.slice(31) === '0' ? '1' : '0');
  return worker.fetch(req('GET', link('queen@example.com', bad)), ENV).then(function (r) {
    ok('GET with a wrong token: 403, "That link looks wrong"', r.status === 403 && /That link looks wrong/.test(r.body), String(r.status));
    ok('the refused page has no form and no script', r.body.indexOf('<form') < 0 && r.body.indexOf('<script>') < 0);
    return worker.fetch(req('POST', link('queen@example.com', bad), 'List-Unsubscribe=One-Click'), ENV);
  }).then(function (r) {
    ok('one-click POST with a wrong token: 403', r.status === 403 && r.body === 'that link is not valid', r.status + ' ' + r.body);
    return worker.fetch(req('POST', link('queen@example.com', bad), 'via=page'), ENV);
  }).then(function (r) {
    ok('button POST with a wrong token: 403', r.status === 403, String(r.status));
    ok('nothing written on any refused request', UNSUB.length === 0 && calls.length === 0, calls.length + ' calls');
  });
});

// 6. Wording: venueplay lowercase, no em dash, every state the page can show.
step(function () {
  var all = PAGE + JSON.stringify(Object.keys(els).map(function (k) { return els[k].innerHTML; }));
  var visible = PAGE.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
  ok('no em dash or en dash on the page or its done/failed messages', !/[\u2014\u2013]/.test(all));
  ok('no "VenuePlay" or "Venueplay" (lowercase venueplay)', !/VenuePlay|Venueplay|VENUEPLAY/.test(visible), (visible.match(/VenuePlay|Venueplay|VENUEPLAY/) || [''])[0]);
  ok('the failed message is in the page script, with the by-hand route', /That did not go through/.test(PAGE) && /hello@venueplay\.com\.au/.test(PAGE));
});

var finished = false;
(function run(i) {
  if (i >= steps.length) { finished = true; return; }
  Promise.resolve().then(steps[i]).then(function () { run(i + 1); }, function (e) { fail++; print('  FAIL  step ' + (i + 1) + ' threw: ' + e); run(i + 1); });
})(0);
drainMicrotasks();
if (!finished) { print('  FAIL  the test did not run to the end'); fail++; }
if (fail) { print(fail + ' of ' + (pass + fail) + ' checks FAILED'); throw new Error(fail + ' failed'); }
print('ALL ' + pass + ' CHECKS PASSED');
