/* PUBLIC /checkout: THE ROBOT CHECK AND THE FLAGGED-SIGNUP EMAIL, INBOX 848, 26 Nov 2026 (from reports/email-exposure-26nov.md).
   /checkout is public. Besides the per-network limit (INBOX 846) it emailed Dean's own mailbox on EVERY request whose email did not
   look like a venue, so a script could spend the Resend quota that sends receipts and sign-in links, and a typed name or venue could
   reach an email sent from our domain. This RUNS the shipped handleCheckout and the Stripe webhook handler (the whole Worker, with the
   database, Stripe, Resend and Cloudflare all faked: nothing leaves this process).

   POLICY (Dean to confirm): /checkout starts a PAYMENT, so a customer is never turned away by our own robot check. FAIL OPEN WITH A FLAG:
   no Turnstile secret, no token, Cloudflare down or odd => the request goes on, one non-personal log line says unverified. The per-network
   limit stands behind it. Only a definite "not human" refuses, and only while the Worker setting CHECKOUT_TS_REFUSE is 'on' (default off).
   THE EMAIL: none at request time. A flagged signup that then completes a card gets ONE email to hello@, once, inside the shared daily
   alert cap, every field HTML-escaped, nothing the visitor typed in the subject line unescaped or with a line break.

   Run from the repo root:  jsc tools/test-checkout-email-848.js */
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
var URLSearchParams=function(){this.p=[];}; URLSearchParams.prototype.set=function(k,v){this.p.push([k,v]);}; URLSearchParams.prototype.get=function(k){var r=this.p.filter(function(x){return x[0]===k})[0];return r?r[1]:null;}; URLSearchParams.prototype.toString=function(){return this.p.map(function(x){return encodeURIComponent(x[0])+'='+encodeURIComponent(x[1])}).join('&');};
var logs = [];
console = { log: function () { logs.push([].slice.call(arguments).join(' ')); } };
(0, eval)(src);
var PASS = 0, FAIL = 0;
function show(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAIL++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); }
}
function drain() { if (typeof drainMicrotasks === 'function') { drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); } }
function J(o, st) { return { body: o, status: st || 200 }; }
function resp(o, ok) { return Promise.resolve({ ok: ok !== false, status: ok === false ? 500 : 200, json: function () { return Promise.resolve(o); }, text: function () { return Promise.resolve(JSON.stringify(o)); } }); }

var seenKeys = {};
var mails, verifyCalls, verifyMode, audit, stripeCalls, limitDeny, auditRows;
fetch = function (url, o) {
  url = String(url); o = o || {};
  if (/api\.resend\.com/.test(url)) { try { mails.push(JSON.parse(o.body)); } catch (e) { mails.push({}); } return resp({ id: 'm1' }); }
  if (/turnstile\/v0\/siteverify/.test(url)) {
    verifyCalls++;
    if (verifyMode === 'throw') return Promise.reject(new Error('down'));
    if (verifyMode === 'http500') return resp({}, false);
    if (verifyMode === 'badsecret') return resp({ success: false, 'error-codes': ['invalid-input-secret'] });
    if (verifyMode === 'dup') return resp({ success: false, 'error-codes': ['timeout-or-duplicate'] });
    if (verifyMode === 'no') return resp({ success: false, 'error-codes': ['invalid-input-response'] });
    return resp({ success: true });
  }
  if (/api\.stripe\.com/.test(url)) { stripeCalls++; return resp({ url: 'https://stripe.test/s', client_secret: 'cs' }); }
  if (/rpc\/vp_help_hit/.test(url)) { var k = JSON.parse(o.body).p_key; if (/^flagmail:/.test(k)) { if (seenKeys[k]) return resp(false); seenKeys[k] = true; } return resp(!(limitDeny && k.indexOf(limitDeny) === 0)); }
  if (/vp_admin_audit/.test(url) && o.method === 'POST') { try { auditRows.push(JSON.parse(o.body)); } catch (e) {} return resp([{ id: 'a1' }]); }
  if (/vp_admin_audit/.test(url)) { return resp(audit); }
  if (/venueplay_founding/.test(url) && o.method === 'POST') return resp([{ id: 'row-1' }]);
  return resp([]);
};
/* The webhook's provisioning and bookkeeping are other suites' business: stood in here so this one sees only the alert. */
vpaProvisionFromCheckout = async function () {}; sbUpdate = async function () {}; vpqCaptureStripeEmail = async function () {}; vpaProspectCardAdded = async function () {};
helpSha256Hex = async function (t) { var h = 0, i; for (i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return ('0000000000000000000000000000000' + (h >>> 0).toString(16)).slice(-32); };   // no crypto.subtle in jsc
var ipN = 0;
var ENV = { RESEND_API_KEY: 'k', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 's', STRIPE_SECRET_KEY: 'sk', STRIPE_PRICE_MONTHLY: 'p1', STRIPE_PRICE_ANNUAL: 'p2',
            STRIPE_PRICE_STANDARD_MONTHLY: 'p3', STRIPE_PRICE_STANDARD_ANNUAL: 'p4', SITE_URL: 'https://x.test' };
function env(extra) { var e = {}, k; for (k in ENV) e[k] = ENV[k]; for (k in (extra || {})) e[k] = extra[k]; return e; }
var SIGNUP = { name: 'Sam Host', email: 'sam@trivia-host.com', mobile: '0400111222', plan: 'monthly', venue: 'The Royal', seats: 30,
               venues: [{ name: 'The Royal', seats: 30, postcode: '4000', entity_type: 'for_profit' }], compliance_accepted: true, compliance_accepted_at: '2026-11-26T00:00:00Z' };
function withB(o) { var r = {}, k; for (k in SIGNUP) r[k] = SIGNUP[k]; for (k in o) r[k] = o[k]; return r; }
function checkout(body, e) {
  mails = []; verifyCalls = 0; stripeCalls = 0; auditRows = []; logs = [];
  var out = null, ip = '198.51.100.' + (++ipN % 250);
  var req = { json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(JSON.stringify(body)); },
              headers: { get: function (k) { return k.toLowerCase() === 'cf-connecting-ip' ? ip : ''; } } };
  handleCheckout(req, e || env(), J).then(function (r) { out = r; }, function (x) { out = { threw: String(x && x.message || x) }; });
  drain();
  return { out: out, mails: mails.slice(), audit: auditRows.slice(), stripe: stripeCalls, verify: verifyCalls, logs: logs.slice() };
}
var KEYED = { TURNSTILE_SECRET: 'ts-secret', TURNSTILE_SITEKEY: '0x4AAA' };
limitDeny = null; verifyMode = 'ok'; audit = [];

print('THE REQUEST NEVER EMAILS ANYONE');
var c = checkout(withB({}));
show('a not-venue-looking signup is accepted (a Stripe page is made)', c.out && c.out.status === 200 && c.stripe === 1, c.out);
show('and sends NO email at all at request time (was one to dean@ per request)', c.mails.length === 0, c.mails.map(function (m) { return m.to; }));
show('the HQ audit row signup_flagged is still written (the flag lives in HQ)', c.audit.some(function (r) { return r.action === 'signup_flagged'; }), c.audit.length);
var f = 0; for (var i = 0; i < 12; i++) { f += checkout(withB({ email: 'x' + i + '@gmail.com' })).mails.length; }
show('twelve made-up addresses in a row: still no email (a flood cannot spend the mail quota)', f === 0, f);

print('TURNSTILE: FAIL OPEN WITH A FLAG');
verifyMode = 'ok';
c = checkout(withB({ turnstile: 'good' }), env(KEYED));
show('a good token: goes on, Cloudflare asked once', c.out && c.out.status === 200 && c.verify === 1 && c.stripe === 1, c);
c = checkout(withB({}), env());
show('no secret on the Worker: goes on, Cloudflare not asked, one log line says unverified', c.out && c.out.status === 200 && c.verify === 0 && c.logs.some(function (l) { return /checkout unverified/.test(l); }), c.logs);
c = checkout(withB({}), env(KEYED));
show('secret set but no token (script blocked): goes on, flagged, not asked', c.out && c.out.status === 200 && c.verify === 0 && c.logs.some(function (l) { return /checkout unverified/.test(l); }), c);
verifyMode = 'throw'; c = checkout(withB({ turnstile: 't' }), env(KEYED));
show('Cloudflare unreachable: the customer still goes on to pay', c.out && c.out.status === 200 && c.stripe === 1, c.out);
verifyMode = 'http500'; c = checkout(withB({ turnstile: 't' }), env(KEYED));
show('Cloudflare answers 500: still goes on', c.out && c.out.status === 200 && c.stripe === 1, c.out);
verifyMode = 'badsecret'; c = checkout(withB({ turnstile: 't' }), env(KEYED));
show('our own wrong secret: still goes on', c.out && c.out.status === 200 && c.stripe === 1, c.out);
verifyMode = 'dup'; c = checkout(withB({ turnstile: 't' }), env(KEYED));
show('an expired or reused token (what real people hit): still goes on', c.out && c.out.status === 200 && c.stripe === 1, c.out);
verifyMode = 'no'; c = checkout(withB({ turnstile: 'bad' }), env(KEYED));
show('a definite "not human" with the shipped setting (setting off): goes on, flagged', c.out && c.out.status === 200 && c.stripe === 1 && c.logs.some(function (l) { return /checkout unverified/.test(l); }), c);
c = checkout(withB({ turnstile: 'bad' }), env({ TURNSTILE_SECRET: 'ts-secret', TURNSTILE_SITEKEY: '0x4AAA', CHECKOUT_TS_REFUSE: 'on' }));
show('with the setting on: 403, plain words with an email way out and no phone number, nothing made', c.out && c.out.status === 403 && c.out.body.turnstile === true && c.stripe === 0 && /try again/i.test(c.out.body.error) && !/[–—$]/.test(c.out.body.error) && /hello@venueplay\.com\.au/.test(c.out.body.error) && !/\d{2} \d{4} \d{4}|\b07\b/.test(c.out.body.error), c.out);
CHECKOUT_TS_REFUSE = false;
verifyMode = 'ok'; var timeouts = [];
AbortSignal = { timeout: function (ms) { timeouts.push(ms); return { t: ms }; } };
c = checkout(withB({ turnstile: 'good' }), env(KEYED));
show('the Cloudflare question has a 4 second timeout, so a hung answer cannot hold a sign-up', timeouts.length === 1 && timeouts[0] === 4000, timeouts);
c = checkout(withB({ co_hp_k3: 'http://spam.example' }), env(KEYED));
show('a filled hidden field only sorts: goes on, flagged hidden field', c.out && c.out.status === 200 && c.logs.some(function (l) { return /checkout hidden field/.test(l); }), c);
c = checkout(withB({ co_hp_k3: '   ' }), env(KEYED));
show('spaces in the hidden field are not a fill', c.out && c.out.status === 200 && !c.logs.some(function (l) { return /hidden field/.test(l); }), c.logs);
c = checkout({ name: '', email: 'x', venues: [], turnstile: 'good' }, env(KEYED));
show('a refused post (400, bad fields) never spends the token: Cloudflare not asked', c.out && c.out.status === 400 && c.verify === 0, c);

print('THE LIMIT STILL STANDS BEHIND IT');
limitDeny = 'checkout-min'; c = checkout(withB({ turnstile: 'good' }), env(KEYED));
show('over the per-minute limit: 429 before Cloudflare is asked or anything is made', c.out && c.out.status === 429 && c.verify === 0 && c.stripe === 0, c.out);
limitDeny = null;

print('THE ONE EMAIL, ON A COMPLETED CARD');
var hostile = { email: 'a@b.com', venue: '<a href="https://evil.example">Click</a>', name: 'x"><img src=x onerror=1>', seats: 12, plan: 'annual' };
audit = [{ detail: { reason: 'email_not_venue', email: 'a@b.com', venue: hostile.venue, is_group: false, seats: 12, plan: 'annual' } }];
function done(rowId, e) {
  mails = []; var fin = false, err = null;
  vpaHandleStripeEvent(e || env(), { id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_1', client_reference_id: rowId, customer: 'cus_1', subscription: 'sub_1', metadata: { row_id: rowId } } } })
    .then(function () { fin = true; }, function (x) { err = String(x); fin = true; });
  drain(); return { mails: mails.slice(), fin: fin, err: err };
}
seenKeys = {};
var d = done('row-1');
var flagMail = d.mails.filter(function (m) { return /flagged/i.test(m.subject || '') || /Signup flagged/.test(m.html || ''); });
show('completed card on a flagged signup: exactly ONE flagged email', flagMail.length === 1, d.mails.map(function (m) { return m.subject; }));
show('it goes to hello@venueplay.com.au, never to dean@', flagMail[0] && flagMail[0].to.join() === 'hello@venueplay.com.au', flagMail[0] && flagMail[0].to);
show('the typed venue and name reach the email only HTML-escaped (no live link, no live tag)', flagMail[0] && !/<a href="https:\/\/evil/.test(flagMail[0].html) && !/<img src=x/.test(flagMail[0].html) && !/<a href="https:\/\/evil/.test(flagMail[0].html) && /&lt;a href=/.test(flagMail[0].html), flagMail[0] && flagMail[0].html.slice(0, 400));
show('the subject is one line with no raw angle bracket or line break', flagMail[0] && !/[<>\r\n]/.test(flagMail[0].subject), flagMail[0] && flagMail[0].subject);
show('it carries who and which plan, and no card data', flagMail[0] && /a@b\.com/.test(flagMail[0].html) && /annual/.test(flagMail[0].html) && !/\b\d{13,16}\b/.test(flagMail[0].html));
d = done('row-1');
show('Stripe sends the same completion again: no second email for that account', d.mails.filter(function (m) { return /Signup flagged/.test(m.html || ''); }).length === 0, d.mails.length);
audit = [{ detail: { reason: 'email_not_venue', email: '<img src=x onerror=1>@a.com', venue: 'V', is_group: false, seats: 12, plan: 'monthly' } }];
d = done('row-5'); var em = d.mails.filter(function (m) { return /Signup flagged/.test(m.html || ''); })[0];
show('a typed email that is itself a tag (it has an @) reaches the email only escaped', em && !/<img src=x/.test(em.html) && /&lt;img src=x onerror=1&gt;@a\.com/.test(em.html), em && em.html.slice(em.html.indexOf('Email:'), em.html.indexOf('Email:') + 120));
audit = [{ detail: { reason: 'email_not_venue', email: 'a@b.com\r\nBcc: victim@example.com', venue: 'V\nSubject: pwned <script>alert(1)</script>', is_group: false, seats: 12, plan: 'monthly' } }];
d = done('row-2'); var hm = d.mails.filter(function (m) { return /Signup flagged/.test(m.html || ''); })[0];
show('a hostile email/venue with line breaks and a script tag: one line subject, no Bcc header, no live script, one recipient', hm && !/[\r\n<>]/.test(hm.subject) && !hm.bcc && !hm.cc && hm.to.length === 1 && !/<script>/.test(hm.html) && !/\r\nBcc/.test(hm.html), hm && hm.subject);
audit = [];
d = done('row-3');
show('a completed card on an UNflagged signup: no flagged email', d.mails.filter(function (m) { return /Signup flagged/.test(m.html || ''); }).length === 0, d.mails.length);
audit = [{ detail: { reason: 'email_not_venue', email: 'a@b.com', venue: 'V', is_group: false, seats: 12, plan: 'monthly' } }];
limitDeny = 'alert:'; d = done('row-4');
show('past the shared daily alert cap: the signup still completes, no email', d.fin && !d.err && d.mails.filter(function (m) { return /Signup flagged/.test(m.html || ''); }).length === 0, d);
limitDeny = null;
var dea = (readFile('venueplay-backend/worker/venueplay-api-FULL.js').split('function handleCheckoutBody')[0]);
var body = (function () { var s = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), i = s.indexOf('async function handleCheckout('); return s.slice(i, s.indexOf('\n}\n', i)); })();
show('the source of handleCheckout names no mailbox at all', !/dean@|api\.resend\.com/.test(body));

print('THE PAGE: vp-checkout-guard.js, run against a stand-in page');
['venueplay/index.html', 'venueplay/nsw.html'].forEach(function (pg) {
  var h = readFile(pg);
  show(pg + ': the guard script is loaded after the sign-up script it wraps', /<script src="\/app\/vp-subscribe\.js"><\/script>\s*<script src="\/app\/vp-checkout-guard\.js"><\/script>/.test(h));
  show(pg + ': Turnstile is not loaded by the page itself (only by the guard, on first typing)', h.indexOf('challenges.cloudflare.com') === -1);
});
var guardSrc = readFile('venueplay/app/vp-checkout-guard.js');
show('no em dash, no price, no mobile number in the guard', !/[—–]/.test(guardSrc) && !/\$\d/.test(guardSrc) && !/\b04\d{2}\s?\d{3}\s?\d{3}\b/.test(guardSrc));
function makeEl(tag) { var e = { tag: tag, style: {}, attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; }, listeners: {}, addEventListener: function (n, f) { this.listeners[n] = f; } }; return e; }
function stage(opts) {
  var posted = [], inserted = [], btn = makeEl('button'), form = makeEl('div');
  btn.parentNode = { insertBefore: function (n) { inserted.push(n); } };
  var win = { VP_SUBSCRIBE_API: 'https://api.test', document: { getElementById: function (id) { return id === 'vp-form' ? form : id === 'vp-submit' ? btn : null; }, createElement: makeEl, head: { appendChild: function (n) { opts.added = (opts.added || 0) + 1; } }, querySelector: opts.existing ? function () { return {}; } : undefined },
              setTimeout: function (f) { f(); } };
  win.fetch = function (url, o) { posted.push({ url: String(url), body: o && o.body }); if (/help\/config/.test(url)) return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ turnstile: opts.key || null }); } }); return Promise.resolve({ ok: true, json: function () { return Promise.resolve({}); } }); };
  new Function('window', guardSrc + '\n;')(win);
  return { win: win, posted: posted, inserted: inserted, form: form };
}
var st = stage({});
show('it adds a hidden field and an empty widget holder in front of the button', st.inserted.length === 2 && st.inserted[1].name === 'co_hp_k3' && st.inserted[1].style.cssText.indexOf('-10000px') >= 0 && st.inserted[1].tabIndex === -1);
st.win.fetch('https://api.test/checkout', { method: 'POST', body: JSON.stringify({ email: 'a@b.com' }) }); drain();
var sent = st.posted[st.posted.length - 1], sb = sent && JSON.parse(sent.body);
show('a /checkout post carries the hidden field (empty) and an empty token when there is no key: fail open, nothing waited for', sb && sb.co_hp_k3 === '' && sb.turnstile === '' && sb.email === 'a@b.com', sent);
st.win.fetch('https://api.test/other', { method: 'POST', body: '{"x":1}' }); drain();
show('any other request goes through unchanged', st.posted[st.posted.length - 1].body === '{"x":1}');
st.win.fetch('https://api.test/checkout', { method: 'GET' }); drain();
show('a GET /checkout is untouched', st.posted[st.posted.length - 1].body === undefined);
var before = st.posted.length; st.form.listeners.focusin(); drain();
show('first touch of the form asks the Worker for the key (one request, the same one the contact form makes)', st.posted.length === before + 1 && /help\/config/.test(st.posted[before].url));
var st2 = stage({ key: '0x4AAA', existing: true }); st2.form.listeners.focusin(); drain(); drain();
var o3 = { key: '0x4AAA', existing: false }, st3 = stage(o3); st3.form.listeners.focusin(); drain(); drain();
var o4 = { key: '0x4AAA', existing: true }, st4 = stage(o4); st4.form.listeners.focusin(); drain(); drain();
show('no key-holding page adds a second script tag when one exists, and does add one when none does', (o4.added || 0) === 0 && (o3.added || 0) === 1, [o3.added, o4.added]);
if (FAIL) throw new Error('checkout email 848: ' + FAIL + ' of ' + (PASS + FAIL) + ' failed');
print('ALL ' + PASS + ' CHECKS PASSED');
