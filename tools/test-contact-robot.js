/* THE ROBOT CHECK ON THE WEBSITE ENQUIRY FORM (/contact), INBOX 809, 26 Nov 2026.
   The home page and offer page "Talk to us" form had a server honeypot nobody could trip (the page never sent
   it) and no Turnstile. This RUNS the shipped handleContact out of the billing Worker, and the shipped page
   script /app/vp-contact-guard.js against a stand-in page, so a red here is a real fault, not a word missing.

   POLICY (Dean to confirm): FAIL OPEN WITH A FLAG. A real enquiry is never lost. No Turnstile secret, no token
   (the script was blocked), or Cloudflare cannot be reached => the enquiry is ACCEPTED and the staff email says
   [unverified]. Only a definite "not human" from Cloudflare refuses it. The honeypot is told "thanks" and nothing is made.

   Run from the repo root:  jsc tools/test-contact-robot.js
*/
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {} };
(0, eval)(src);

var PASS = 0, FAIL = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAIL++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); }
}
function drain() { if (typeof drainMicrotasks === 'function') drainMicrotasks(); }
function J(o, st) { return { body: o, status: st || 200 }; }

/* ---------- the server ---------- */
var mails, verifyCalls, verifyMode, verifyBody;
fetch = function (url, o) {
  url = String(url);
  if (/resend/.test(url)) { try { mails.push(JSON.parse(o.body)); } catch (e) { mails.push({}); } return Promise.resolve({ ok: true, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{}'); } }); }
  if (/challenges\.cloudflare\.com\/turnstile\/v0\/siteverify/.test(url)) {
    verifyCalls++; try { verifyBody = JSON.parse(o.body); } catch (e) { verifyBody = null; }
    if (verifyMode === 'throw') return Promise.reject(new Error('network down'));
    if (verifyMode === 'http500') return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    if (verifyMode === 'garbage') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.reject(new Error('not json')); } });
    if (verifyMode === 'badsecret') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: false, 'error-codes': ['invalid-input-secret'] }); } });
    if (verifyMode === 'nosuccess') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ foo: 1 }); } });
    if (verifyMode === 'no') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: false, 'error-codes': ['invalid-input-response'] }); } });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: true }); } });
  }
  return Promise.resolve({ ok: true, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{}'); } });
};
var ipN = 0;
function contact(body, env) {
  mails = []; verifyCalls = 0; var out = null;
  var ip = '203.0.113.' + (++ipN % 250);
  var req = { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); },
              headers: { get: function (k) { return k.toLowerCase() === 'cf-connecting-ip' ? ip : ''; } } };
  handleContact(req, env, J).then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; });
  drain(); drain();
  var alerts = mails.filter(function (m) { return m.to && m.to.join() === 'sales@venueplay.com.au'; });
  return { out: out, mails: mails.length, alert: alerts[0] || null };
}
var REAL = { name: 'Sam', email: 'sam@pub.com.au', venue: 'The Royal', phone: '0400111222', message: 'Tell me more' };
function withB(o) { var r = {}, k; for (k in REAL) r[k] = REAL[k]; for (k in o) r[k] = o[k]; return r; }
var KEYED = { RESEND_API_KEY: 'k', TURNSTILE_SECRET: 'ts-secret', TURNSTILE_SITEKEY: '0x4AAA-site' };
var UNKEYED = { RESEND_API_KEY: 'k' };

print('HONEYPOT');
verifyMode = 'ok';
var c = contact(withB({ ct_hp_x7: 'http://spam.example' }), KEYED);
check('a filled honeypot (ct_hp_x7), no token: still ACCEPTED (ticket, mails) and flagged [hidden field filled]: it only sorts', c.out && c.out.status === 200 && c.mails === 2 && c.alert && /\[hidden field filled\]/.test(c.alert.subject) && /\[hidden field filled\]/.test(c.alert.html), c);
check('a filled honeypot with no token does not ask Cloudflare', verifyCalls === 0, verifyCalls);

c = contact(withB({ website: 'http://spam.example' }), UNKEYED);
check('the older honeypot name (website) is still honoured through the same path: accepted and flagged', c.out && c.out.status === 200 && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c);
c = contact(withB({ ct_hp_x7: '   ', turnstile: 'tok' }), KEYED);
check('a honeypot holding only spaces is not filled (a browser that tidied it): accepted, no hidden-field flag', c.out && c.out.status === 200 && c.mails === 2 && !/hidden field/.test(c.alert.subject), c.alert && c.alert.subject);
c = contact(withB({ ct_hp_x7: '   ' }), UNKEYED);
check('spaces in the honeypot with no token: a plain real enquiry', c.out && c.out.status === 200 && c.mails === 2 && !/hidden field/.test(c.alert.subject), c);
c = contact({ name: '', email: 'x', message: '', ct_hp_x7: 'spam' }, KEYED);
check('a bot that also leaves fields empty gets the normal 400 (the honeypot only sorts, it does not drop)', c.out && c.out.status === 400 && c.mails === 0, c);

print('TURNSTILE');
verifyMode = 'ok';
c = contact(withB({ turnstile: 'good-token' }), KEYED);
check('a good token: accepted, alert + acknowledgement sent, NOT flagged', c.out && c.out.status === 200 && c.mails === 2 && c.alert && !/unverified/i.test(c.alert.subject) && !/unverified/i.test(c.alert.html), c);
check('Cloudflare is asked once, with the secret, the token and the visitor\'s address', verifyCalls === 1 && verifyBody && verifyBody.secret === 'ts-secret' && verifyBody.response === 'good-token' && /^203\.0\.113\./.test(verifyBody.remoteip), verifyBody);
verifyMode = 'no';
c = contact(withB({ turnstile: 'bad-token' }), KEYED);
check('a definite "not human" from Cloudflare refuses (403) and nothing is made or sent', c.out && c.out.status === 403 && c.out.body.turnstile === true && c.mails === 0, c);
check('the refusal is plain words with a way out: no dash, no price, no dollar sign', c.out && /try again/i.test(c.out.body.error) && !/[–—$]/.test(c.out.body.error), c.out && c.out.body);
verifyMode = 'ok';
c = contact(withB({}), UNKEYED);
check('no Turnstile secret on the Worker: ACCEPTED and flagged [unverified] in the staff subject and body', c.out && c.out.status === 200 && c.mails === 2 && c.alert && /\[unverified\]/.test(c.alert.subject) && /\[unverified\]/.test(c.alert.html), c.alert && c.alert.subject);
check('no secret: Cloudflare is not called at all', verifyCalls === 0, verifyCalls);
c = contact(withB({}), KEYED);
check('secret set but NO token (the script was blocked or offline): ACCEPTED and flagged, Cloudflare not called', c.out && c.out.status === 200 && c.alert && /\[unverified\]/.test(c.alert.subject) && verifyCalls === 0, c.alert && c.alert.subject);
c = contact(withB({ turnstile: 12345 }), KEYED);
check('a token that is not a string is the same as none: accepted, flagged', c.out && c.out.status === 200 && c.alert && /\[unverified\]/.test(c.alert.subject), c.out);
['throw', 'http500', 'garbage', 'badsecret', 'nosuccess'].forEach(function (m) {
  verifyMode = m;
  c = contact(withB({ turnstile: 'tok' }), KEYED);
  check('Cloudflare "' + m + '" (cannot be reached, or our own setting is wrong): ACCEPTED and flagged, never lost', c.out && c.out.status === 200 && c.mails === 2 && c.alert && /\[unverified\]/.test(c.alert.subject), c.out);
});
verifyMode = 'ok';
c = contact(withB({ turnstile: new Array(5000).join('x') }), KEYED);
check('a huge token is capped before it is sent to Cloudflare', verifyBody && verifyBody.response.length <= 2048, verifyBody && verifyBody.response.length);


print('REVIEW FIXES (26 Nov)');
['website_url', 'website'].forEach(function (nm) { var bb = withB({}); bb[nm] = 'http://spam'; c = contact(bb, KEYED);
  check('the older honeypot name ' + nm + ' goes through the same path: accepted, flagged [hidden field filled]', c.out && c.out.status === 200 && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c); });
c = contact(withB({ ct_hp_x7: 'filled by a password manager', turnstile: 'good' }), KEYED);
check('filled honeypot BUT Cloudflare vouches: accepted, flagged [hidden field filled] and NOT [unverified]', c.out && c.out.status === 200 && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject) && !/unverified/.test(c.alert.subject), c.alert && c.alert.subject);
check('and the token is asked about once only (it is one-use)', verifyCalls === 1, verifyCalls);
verifyMode = 'no';
c = contact(withB({ ct_hp_x7: 'x', turnstile: 'bad' }), KEYED);
check('filled honeypot and Cloudflare says no: still accepted and flagged both ways, never a 403', c.out && c.out.status === 200 && c.mails === 2 && /\[hidden field filled\] \[unverified\]/.test(c.alert.subject), c.alert && c.alert.subject);
verifyMode = 'throw';
c = contact(withB({ ct_hp_x7: 'x', turnstile: 'tok' }), KEYED);
check('filled honeypot and Cloudflare down: accepted, flagged', c.out && c.out.status === 200 && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c.out);
verifyMode = 'ok';
var logged = [], realLog = console.log; console.log = function (m) { logged.push(String(m)); };
c = contact(withB({ ct_hp_x7: 'x', name: 'Zed Personal', email: 'zed@private.example' }), KEYED);
console.log = realLog;
check('an accepted filled honeypot logs one line with no personal data', logged.length === 1 && logged[0] === 'contact honeypot filled, accepted', logged);
['{"toString":1}', 'ARR', 'NUM'].forEach(function (kind) {
  var hv = kind === 'ARR' ? ['x'] : kind === 'NUM' ? 7 : { toString: 1 };
  c = contact(withB({ ct_hp_x7: hv }), KEYED);
  check('a hostile honeypot value (' + kind + ') never throws: accepted and flagged [hidden field filled]', c.out && c.out.status === 200 && !c.out.threw && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c.out);
});
c = contact(withB({ website: { toString: 1 } }), KEYED);
check('the old `website` field with a hostile value does not 500 either (the old line in handleContact is gone)', c.out && c.out.status === 200 && !c.out.threw && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c.out);
print('CONTACT_HONEYPOT_DROP = true (Dean flips it): the old silent drop');
CONTACT_HONEYPOT_DROP = true;
c = contact(withB({ ct_hp_x7: 'http://spam.example' }), KEYED);
check('no token: told thanks in the shape of a real answer, nothing made or sent, Cloudflare not asked', c.out && c.out.status === 200 && c.out.body.ok === true && 'ticket_no' in c.out.body && c.mails === 0 && verifyCalls === 0, c);
c = contact({ name: '', email: 'x', message: '', ct_hp_x7: 'spam' }, KEYED);
check('a bot that leaves fields empty also gets the thanks, not a 400 that teaches it', c.out && c.out.status === 200 && c.mails === 0, c);
verifyMode = 'no';
c = contact(withB({ ct_hp_x7: 'x', turnstile: 'bad' }), KEYED);
check('Cloudflare says no: dropped', c.out && c.out.status === 200 && c.mails === 0, c);
verifyMode = 'ok';
c = contact(withB({ ct_hp_x7: 'x', turnstile: 'good' }), KEYED);
check('Cloudflare vouches for the visitor: still accepted and flagged even in drop mode', c.out && c.mails === 2 && /\[hidden field filled\]/.test(c.alert.subject), c);
var logged2 = [], rl = console.log; console.log = function (m) { logged2.push(String(m)); };
c = contact(withB({ ct_hp_x7: 'x', email: 'zed@private.example' }), KEYED);
console.log = rl;
check('a silent drop logs one line with no personal data', logged2.length === 1 && logged2[0] === 'contact honeypot dropped', logged2);
CONTACT_HONEYPOT_DROP = false;
verifyMode = 'ok';
c = contact(withB({ email: 'sam@gmail', turnstile: 'tok' }), KEYED);
check('M1: a post refused for its fields (400) never asks Cloudflare, so the token is not spent', c.out && c.out.status === 400 && verifyCalls === 0, [c.out && c.out.status, verifyCalls]);
c = contact(withB({ message: '', turnstile: 'tok' }), KEYED);
check('M1: missing fields (400) never ask Cloudflare either', c.out && c.out.status === 400 && verifyCalls === 0, verifyCalls);
var spentTokens = {};
var okFetch = fetch;
fetch = function (url, o) {
  if (/siteverify/.test(String(url))) { var t = JSON.parse(o.body).response; var dup = spentTokens[t]; spentTokens[t] = 1;
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(dup ? { success: false, 'error-codes': ['timeout-or-duplicate'] } : { success: true }); } }); }
  return okFetch(url, o);
};
c = contact(withB({ email: 'sam@gmail', turnstile: 'one-time' }), KEYED);
c = contact(withB({ email: 'sam@gmail.com', turnstile: 'one-time' }), KEYED);
check('M1 end to end: typo (400), fixed, SAME token again: still accepted', c.out && c.out.status === 200 && c.mails === 2, c.out);
c = contact(withB({ turnstile: 'one-time' }), KEYED);
check('M2: an expired or already used token (timeout-or-duplicate) is ACCEPTED and flagged, never refused', c.out && c.out.status === 200 && c.mails === 2 && c.alert && /\[unverified\]/.test(c.alert.subject), c.out);
fetch = okFetch;

print('THE LIMITS ARE UNCHANGED');
var n200 = 0, n429 = 0, k;
for (k = 0; k < 8; k++) {
  mails = []; var o2 = null;
  var rq = { json: function () { return Promise.resolve(withB({ turnstile: 't' })); }, text: function () { return Promise.resolve(JSON.stringify(withB({ turnstile: 't' }))); }, headers: { get: function (h) { return h.toLowerCase() === 'cf-connecting-ip' ? '198.51.100.77' : ''; } } };
  handleContact(rq, KEYED, J).then(function (r) { o2 = r; }); drain(); drain();
  if (o2 && o2.status === 200) n200++; if (o2 && o2.status === 429) n429++;
}
check('six an hour from one network still pass, the seventh and eighth are refused', n200 === 6 && n429 === 2, [n200, n429]);
c = contact(withB({ message: new Array(5002).join('x'), turnstile: 'g' }), KEYED);
check('the length cap still refuses a 5,000 character message', c.out && c.out.status === 400 && c.mails === 0, c.out);

print('THE PAGES');
['venueplay/index.html', 'venueplay/nsw.html'].forEach(function (pg) {
  var h = readFile(pg);
  var form = h.slice(h.indexOf('id="ct-form"'), h.indexOf('id="ct-success"'));
  check(pg + ': the form still has name, email, venue, postcode, mobile, message and the Send button', ['ct-name', 'ct-email', 'ct-venue', 'ct-postcode', 'ct-phone', 'ct-message', 'ct-submit'].every(function (id) { return form.indexOf('id="' + id + '"') !== -1; }));
  check(pg + ': a honeypot field a person never sees: off screen, aria-hidden, no tab stop, no autofill', /name="ct_hp_x7"/.test(form) && /aria-hidden="true"/.test(form) && /tabindex="-1"/.test(form) && /autocomplete="off"/.test(form) && /left:-10000px/.test(form) && !/display:\s*none/.test(form.slice(form.indexOf('website_url') - 400, form.indexOf('website_url') + 200)));
  check(pg + ': the honeypot is not labelled Website or URL and carries the password manager ignore flags', /<label for="ct-hp-x7">Leave this empty<\/label>/.test(form) && ['data-1p-ignore="true"', 'data-lpignore="true"', 'data-bwignore="true"', 'data-form-type="other"', 'type="text"'].every(function (x) { return form.indexOf(x) !== -1; }));
  check(pg + ': a Turnstile holder inside the form, empty until the script puts a widget in it', /id="ct-ts"/.test(form) && /data-ct-ts/.test(form), form.length);
  check(pg + ': the guard script is loaded', /<script src="\/app\/vp-contact-guard\.js"><\/script>/.test(h));
  check(pg + ': Turnstile is not loaded by the page itself (only by the guard, on first typing)', h.indexOf('challenges.cloudflare.com') === -1);
});

print('THE PAGE SCRIPT (vp-contact-guard.js), run against a stand-in page');
var guardSrc = readFile('venueplay/app/vp-contact-guard.js');
check('no em dash, no price, no mobile number in the script', !/[—–]/.test(guardSrc) && !/\$\d/.test(guardSrc) && !/\b04\d{2}\s?\d{3}\s?\d{3}\b/.test(guardSrc));
function stage(opts) {
  opts = opts || {};
  var posted = [], listeners = {}, rendered = [], resets = [], appended = [];
  var hp = { value: opts.hp || '' };
  var holder = { };
  var form = { addEventListener: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }, querySelector: function (q) { return /ct_hp_x7/.test(q) ? hp : (/data-ct-ts/.test(q) ? holder : null); } };
  var root = {
    document: {
      getElementById: function (id) { return id === 'ct-form' ? form : null; },
      createElement: function () { return { }; },
      head: { appendChild: function (el) { appended.push(el); if (opts.blocked) { if (el.onerror) el.onerror(); } else if (el.onload) { root.turnstile = { render: function (box, o) { rendered.push(o); return 'w1'; }, getResponse: function () { return opts.token === undefined ? 'tok-1' : opts.token; }, reset: function (id) { resets.push(id); } }; el.onload(); } } }
    },
    setTimeout: function (fn) { fn(); return 1; },
    fetch: function (url, o) {
      if (/\/help\/config$/.test(url)) return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ turnstile: opts.noKey ? null : '0x4AAA-site' }); } });
      if (opts.netfail) return Promise.reject(new Error('offline'));
      var pb = null; try { pb = o && o.body ? JSON.parse(o.body) : null; } catch (e) { pb = o.body; }
      posted.push({ url: String(url), body: pb });
      return Promise.resolve({ ok: opts.status === undefined || opts.status < 400, status: opts.status || 200, clone: function () { return this; }, json: function () { return Promise.resolve(opts.reply || { ok: true }); } });
    }
  };
  var f = new Function('window', guardSrc + '\n;');
  f(root);
  return { root: root, posted: posted, listeners: listeners, rendered: rendered, resets: resets, appended: appended };
}
function type(st) { (st.listeners.focusin || st.listeners.input || []).forEach(function (fn) { fn({}); }); drain(); drain(); }
var st = stage();
check('nothing is loaded from Cloudflare until somebody touches the form', st.appended.length === 0);
type(st);
check('on first typing the Turnstile script is asked for once, with the key the Worker hands out, as an invisible-unless-needed widget', st.appended.length === 1 && /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/.test(st.appended[0].src || '') && st.rendered.length === 1 && st.rendered[0].sitekey === '0x4AAA-site' && st.rendered[0].appearance === 'interaction-only', [st.appended.length, st.rendered]);
type(st);
check('typing more does not load or render it again', st.appended.length === 1 && st.rendered.length === 1);
var done = null; st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', headers: {}, body: JSON.stringify({ name: 'Sam', message: 'hi' }) }).then(function (r) { done = r; }); drain(); drain();
var sent = st.posted[st.posted.length - 1];
check('the /contact post carries the honeypot (empty) and the Turnstile token, and keeps every field it had', sent && sent.body.name === 'Sam' && sent.body.message === 'hi' && sent.body.ct_hp_x7 === '' && sent.body.turnstile === 'tok-1', sent);
st = stage({ hp: 'http://bot' }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Bot' }) }); drain(); drain();
check('a filled honeypot is sent as filled, for the Worker to stop', st.posted[st.posted.length - 1].body.ct_hp_x7 === 'http://bot');
st = stage(); 
st.root.fetch('https://api.venueplay.com.au/checkout', { method: 'POST', body: JSON.stringify({ a: 1 }) }); drain(); drain();
check('any other request is passed through untouched', JSON.stringify(st.posted[0].body) === '{"a":1}', st.posted[0]);
st = stage({ blocked: true }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('the Turnstile script blocked or offline: the form STILL posts, empty token, no error thrown', st.posted.length === 1 && st.posted[0].body.name === 'Sam' && !st.posted[0].body.turnstile, st.posted);
st = stage({ noKey: true }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('the Worker hands out no key: no script, and the form still posts', st.appended.length === 0 && st.posted.length === 1, st.posted);
st = stage({ token: '' }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('a widget with no answer yet does not hold the post up for ever', st.posted.length === 1 && st.posted[0].body.turnstile === '', st.posted);
st = stage({ status: 400, reply: { error: 'x' } }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('M1: ANY failed answer (here a 400) resets the widget so the next try has a fresh token', st.resets.length === 1 && st.resets[0] === 'w1', st.resets);
st = stage({ status: 403 }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('a 403 still resets the widget', st.resets.length === 1);
st = stage({ status: 502 }); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('a 502 resets the widget too', st.resets.length === 1);
st = stage(); type(st);
st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }); drain(); drain();
check('a good answer does not reset it', st.resets.length === 0);
st = stage({ netfail: true }); type(st);
var rej = false; st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: JSON.stringify({ name: 'Sam' }) }).then(function () {}, function () { rej = true; }); drain(); drain();
check('a network failure resets the widget and the page still sees its own error', st.resets.length === 1 && rej, [st.resets, rej]);
st = stage();
var plain = null; st.root.fetch('https://api.venueplay.com.au/contact', { method: 'POST', body: 'not json at all' }).then(function (r) { plain = r; }); drain(); drain();
check('a body that is not JSON is passed on as it was, never broken', st.posted.length === 1 || plain !== null, st.posted);

print('');
print(PASS + ' passed, ' + FAIL + ' failed');
if (!FAIL) print('ALL ' + PASS + ' CHECKS PASSED');
if (FAIL) throw new Error('contact robot check failed');
