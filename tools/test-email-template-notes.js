/* NO TEMPLATE NOTE EVER REACHES A CUSTOMER (audit 28 Dec 2026, E1; also E2 text parts and E3 names with $).
   The templates under venueplay/emails/ are public files and carried notes for us in HTML comments (staff names, HQ and
   migration detail). The notes are now in venueplay-backend/EMAIL-TEMPLATE-NOTES.md; only the IF markers stay.
   welcome, welcome-group, welcome-hq and venue-onboarding sent them, and the plain-text part showed them as words.

   This RUNS the Worker's REAL send functions (tools/rig-billing-worker.js, the REAL template files, a fake Resend) and
   reads what each one hands to Resend. It fails on any '<!--' or any run of a note's own words, in html or in text,
   on a send with no text part, and on a template or a template load nobody here covers.

   Run from the repo root:  jsc tools/test-email-template-notes.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
var __rnd = 7;
URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }

/* EVERY TEMPLATE ON DISK THE WORKER SENDS. A new one goes in this list AND gets a send below. */
var SENT_TEMPLATES = ['welcome', 'welcome-group', 'welcome-hq', 'venue-onboarding', 'welcome-self', 'welcome-host', 'welcome-prospect', 'prospect-reminder'];
/* Never sent: the live payment reminder is built in the Worker (vpaFireUpcomingEmail). */
var NOT_SENT = ['upcoming-payment', 'upcoming-payment-group'];
SENT_TEMPLATES.forEach(function (n) { TPL[n + '.html'] = readFile('venueplay/emails/' + n + '.html'); });

/* A NOTE'S OWN WORDS: every run of 7 words from every comment in every template. The IF markers are not notes. */
function norm(s) { return String(s).toLowerCase().replace(/&#39;/g, "'").replace(/[^a-z0-9']+/g, ' ').trim(); }
var GRAMS = [];
/* The templates are PUBLIC files, so their notes live in this unpublished one. */
var NOTES = readFile('venueplay-backend/EMAIL-TEMPLATE-NOTES.md');
[NOTES].forEach(function () {
  (NOTES.match(/<!--[\s\S]*?-->/g) || []).forEach(function (c) {
    if (/^<!--((END)?IF:|OVERAGE_)/.test(c) || c.length < 12) return;
    var w = norm(c.slice(4, -3).replace(/<[a-z\/][^<>]*>/gi, ' | ')).split(' ');   // a note's sample markup is not its words
    for (var i = 0; i + 7 <= w.length; i++) GRAMS.push(w.slice(i, i + 7).join(' '));
  });
});
/* a note may quote the email's own words: a run that is in a template's visible words is not proof of a leak */
var VISIBLE = SENT_TEMPLATES.map(function (n) { return norm(readFile('venueplay/emails/' + n + '.html').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')); }).join(' | ');
GRAMS = GRAMS.filter(function (g) { return VISIBLE.indexOf(g) === -1; });
var MARKS = /Merge fields|HQ onboarding|demo venue|transactional email|DESIGN REFERENCE|\bmigration \d|\bINBOX \d|Dean[,']|<!--|-->|\bIF:[a-z]|ENDIF:/;

function clean(label, m) {
  var html = String((m && m.html) || ''), text = String((m && m.text) || '');
  var nh = norm(html), nt = norm(text);
  var leak = GRAMS.filter(function (g) { return nh.indexOf(g) !== -1 || nt.indexOf(g) !== -1; })[0];
  check(label + ': html has no comment and no template note', html.length > 200 && html.indexOf('<!--') === -1 && !MARKS.test(html) && !leak, leak || (html.match(MARKS) || [])[0] || html.length);
  check(label + ': has a plain-text part with no comment and no template note', text.length > 100 && !MARKS.test(text) && !leak && !/<\/?(p|div|table|td|tr|a)\b/i.test(text), leak || (text.match(MARKS) || [])[0] || text.slice(0, 80));
}
/* run one real send, then judge everything it sent to the customer */
async function sends(label, fn, want) {
  sent.length = 0;
  await fn();
  var mail = sent.filter(function (m) { return !/@venueplay\.com\.au$/.test(String([].concat(m.to)[0])); });
  check(label + ': sends the customer ' + (want || 1) + ' email', mail.length === (want || 1), sent.map(function (m) { return m.subject; }));
  mail.forEach(function (m) { clean(label, m); });
  return mail[0] || {};
}
function world() {
  DB = {}; sent.length = 0; FAIL = {};
  ['vp_venues', 'venueplay_founding', 'vp_venue_staff', 'vp_admin_audit', 'vp_venue_settings', 'vp_screens', 'vp_venue_screen', 'vp_signin_links', 'vp_prospect_welcomes', 'vp_prospects'].forEach(function (t) { DB[t] = []; });
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
}
function req(path, body, headers) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = JSON.stringify(body);
  return { method: 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
var ADMIN = '53000000-0000-4000-8000-000000000009';
var AS = function (who, venue) { var h = { Authorization: 'Bearer ' + who }; if (venue) h['X-VP-Venue'] = venue; return h; };
function bne(y, mo, d, h) { return Date.UTC(y, mo - 1, d, h - 10); }
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
var F = { contact_email: 'owner@pub.com', contact_name: 'Sam', plan: 'monthly', max_seats: 40 };
var ONE = [{ name: 'The Royal Hotel', seats: 40, slug: 'royal' }];
var TWO = [{ name: 'The Anchor', seats: 30, slug: 'anchor' }, { name: 'The Crown', seats: 50, slug: 'crown' }];
var NOWS = Math.floor(Date.now() / 1000);
var SESSION = { metadata: { tier: 'founding', trial_end: String(NOWS + 30 * 86400) } };
var INV = { id: 'in_1', number: 'V-1', customer: 'cus_1', customer_email: 'owner@pub.com', amount_paid: 10000, amount_due: 10000, total: 10000, subtotal: 10000,
  status: 'paid', billing_reason: 'subscription_cycle', period_end: NOWS + 30 * 86400, next_payment_attempt: NOWS + 3 * 86400,
  hosted_invoice_url: 'https://invoice.stripe.com/i/x', lines: { data: [{ description: 'venueplay', amount: 10000, quantity: 40, period: { start: NOWS, end: NOWS + 30 * 86400 } }] } };

(async function () {
  world();
  print('Every email made from a template');
  await sends('welcome, one venue', function () { return vpaFireWelcome(ENV, SESSION, F, ONE, false); });
  await sends('welcome, annual, charged today', function () { return vpaFireWelcome(ENV, { metadata: { tier: 'founding' }, amount_total: 9200, payment_status: 'paid' }, { contact_email: 'owner@pub.com', contact_name: 'Sam', plan: 'annual', max_seats: 40 }, ONE, false); });
  await sends('welcome, group', function () { return vpaFireWelcome(ENV, SESSION, F, TWO, true); });
  await sends('welcome, SA pub', function () { return vpaFireWelcome(ENV, SESSION, { contact_email: 'owner@pub.com', contact_name: 'Sam', plan: 'monthly', max_seats: 40, postcode: '5000', entity_type: 'for_profit' }, ONE, false); });
  var hq = { email: 'owner@pub.com', venueName: 'The Crown', seats: 40, plan: 'monthly', foundingId: 'f1', postcode: '4000', venueKind: 'pub' };
  function w(o) { var x = {}; for (var k in hq) x[k] = hq[k]; for (var j in o) x[j] = o[j]; return x; }
  await sends('HQ welcome, add your card', function () { return vpaFireHqWelcome(ENV, w({})); });
  await sends('HQ welcome, card charged on the day, SA pub', function () { return vpaFireHqWelcome(ENV, w({ chargeNow: true, postcode: '5000' })); });
  await sends('HQ welcome, on the house', function () { return vpaFireHqWelcome(ENV, w({ comp: true })); });
  await sends('venue added, one venue', function () { return vpbFireVenueOnboarding(ENV, { email: 'owner@pub.com', venueName: 'The Crown', loginVenues: 1 }); });
  await sends('venue added, two venues', function () { return vpbFireVenueOnboarding(ENV, { email: 'owner@pub.com', venueName: 'The Crown', loginVenues: 2 }); });
  world();
  await sends('no-card start, ready email', function () { return vpsAccountReady(ENV, { id: 's1', venue_name: 'The Crown', contact_name: 'Sam', mobile: '0400000001', email: 'owner@pub.com' }, 'v1', { venue: 'The Crown', tv_code: 'ABC234' }); });
  await sends('host sign-up, ready email', function () { return vhsAccountReady(ENV, { m: '0400000002', e: 'host@quiz.com', nm: 'Sam', b: 'Quiz Co' }, 'auth-1'); });
  world(); ENV.FOUNDING_CODES = 'OFFER-NOV-2099'; ENV.PROSPECT_AUTOPILOT_KEY = 'k3y-abcdefghijklmnopqrstuvwxyz0123456789';
  var made = null;
  await sends('prospect welcome', async function () {
    made = await _d.fetch(req('/admin/prospect', { name: 'Walk Hotel', first_name: 'Sam', email: 'sam@walk.example', postcode: '4000', entity_type: 'for_profit' }, AS(ADMIN)), ENV);
  });
  var pr = DB.vp_prospects[0] || {}, v = DB.vp_venues[0] || {};
  if (!v.status) v.status = 'active'; if (!('suspended_reason' in v)) v.suspended_reason = null;
  ['card_choice', 'card_choice_at', 'paused_at', 'cancelled_at'].forEach(function (k) { if (!(k in pr)) pr[k] = null; });
  var st = DB.vp_venue_staff[0] || {};
  await _d.fetch(req('/account/compliance-accept', { venue_id: v.id, accepted: true, by: 'Sam' }, AS(st.auth_user_id, v.id)), ENV);
  var start = bne(2026, 11, 2, 10);
  pr.first_signin_at = new Date(start).toISOString(); pr.free_month_ends_at = new Date(vpaFreeMonthEnd(start)).toISOString(); pr.offer_rate = 2.5; pr.reminders_sent = [];
  var days = [['day 3', bne(2026, 11, 5, 10)], ['one week left', bne(2026, 11, 25, 10)], ['last day', bne(2026, 12, 2, 10)]];
  for (var i = 0; i < days.length; i++) await sends('card reminder, ' + days[i][0], function () { return vpaProspectReminderSweep(ENV, days[i][1]); });

  print('');
  print('Money emails (built in the Worker): a plain-text part, E2');
  world();
  await sends('receipt', function () { return vpaFireInvoiceEmail(ENV, INV); });
  await sends('payment coming up', function () { return vpaFireUpcomingEmail(ENV, INV); });
  await sends('payment failed', function () { return vpaFirePaymentFailedEmail(ENV, INV, null, { code: 'card_declined' }, null); });
  var hf = await sends('host card failed', function () { return vphCardFailedEmail(ENV, INV, { id: 'b1', host_id: 'h1', period_start: '2027-02-01', period_end: '2027-03-01' }, false); });
  check('the text part keeps a link a person can use, and table cells are not run together', /https:\/\/invoice\.stripe\.com\/i\/x/.test(hf.text || '') && !/Amount paid\$/.test(hf.text || ''), hf.text);

  print('');
  print('A venue name with $ signs in it is printed as typed, E3');
  world();
  var ODD = "Ca$' \"Bar\" $& $` Inn";
  var shown = vpaEsc(ODD);
  async function odd(label, fn) {
    var m = await sends(label, fn);
    check(label + ': the name is whole and no {{token}} is left', String(m.html).indexOf(shown) !== -1 && !/\{\{[^}]*\}\}/.test(String(m.html)), (String(m.html).match(/.{0,40}Ca\$.{0,60}/) || [])[0]);
  }
  await odd('odd name, group welcome', function () { return vpaFireWelcome(ENV, SESSION, F, [{ name: ODD, seats: 30 }, TWO[1]], true); });
  await odd('odd name, HQ welcome', function () { return vpaFireHqWelcome(ENV, w({ venueName: ODD })); });
  await odd('odd name, venue added', function () { return vpbFireVenueOnboarding(ENV, { email: 'owner@pub.com', venueName: ODD, loginVenues: 2 }); });
  await odd('odd name, no-card ready', function () { return vpsAccountReady(ENV, { id: 's2', venue_name: ODD, contact_name: 'Sam', mobile: '0400000003', email: 'owner@pub.com' }, 'v2', { venue: ODD }); });
  await odd('odd name, host ready', function () { return vhsAccountReady(ENV, { m: '0400000004', e: 'host@quiz.com', nm: 'Sam', b: ODD }, 'auth-2'); });
  await odd('odd name, prospect welcome', function () { return vpaFireProspectWelcome(ENV, { email: 'sam@walk.example', firstName: 'Sam', venueName: ODD }); });
  var rem = await vpaRenderProspectReminder(ENV, { kind: 'early', email: 'a@b.example', firstName: 'Sam', venueName: ODD, endsWords: '2 December', daysLeft: 27, cardUrl: 'https://c', cancelUrl: 'https://x' });
  check('odd name, card reminder: the name is whole', !!rem && rem.html.indexOf(shown) !== -1 && rem.html.indexOf('<!--') === -1);

  print('');
  print('Nothing gets round this suite');
  var covered = SENT_TEMPLATES.concat(NOT_SENT);
  var loads = RIG_API_SRC.match(/fetch\(site \+ '\/emails\/[\s\S]{0,420}/g) || [];
  var named = [];
  (RIG_API_SRC.match(/'\/emails\/' \+ \([^)]*\)|'\/emails\/[a-z-]+\.html'/g) || []).forEach(function (s) { (s.match(/[a-z-]+(?=\.html)/g) || []).forEach(function (n) { named.push(n); }); });
  check('every template the Worker loads is one this suite sends', named.length >= SENT_TEMPLATES.length && named.every(function (n) { return SENT_TEMPLATES.indexOf(n) !== -1; }), named);
  check('every template load goes through vpaStripNotes', loads.length === 7 && loads.every(function (s) { return /vpaStripNotes\(/.test(s); }), loads.length);
  var noted = covered.filter(function (n) { return (readFile('venueplay/emails/' + n + '.html').match(/<!--[\s\S]*?(-->|$)/g) || []).some(function (c) { return !/^<!--((END)?IF:[a-zA-Z0-9_-]+|OVERAGE_(START|END))-->$/.test(c); }); });
  check('no public template file carries a note (they are in venueplay-backend/EMAIL-TEMPLATE-NOTES.md)', noted.length === 0, noted);
  check('the notes are still read for leaked words', GRAMS.length > 500, GRAMS.length);
  check('vpaStripNotes keeps only the IF markers', vpaStripNotes('<!-- a > b -->\n<p>x</p><!-- in -->\n<!--IF:a--><p>y</p><!--ENDIF:a--><!--IF: a note -->') === '<p>x</p>\n<!--IF:a--><p>y</p><!--ENDIF:a-->', vpaStripNotes('<!-- a > b -->\n<p>x</p><!-- in -->\n<!--IF:a--><p>y</p><!--ENDIF:a--><!--IF: a note -->'));
  check('the text part drops a note whole, even one with ">" in it', helpPlainFromHtml('<!-- People (x > y) tick. Merge fields: --><p>Hi</p>') === 'Hi\n', helpPlainFromHtml('<!-- People (x > y) tick. Merge fields: --><p>Hi</p>'));

  print('');
  print(bad ? bad + ' FAILED, ' + (ran - bad) + ' passed' : 'ALL ' + ran + ' CHECKS PASSED');
  if (bad) throw new Error(bad + ' failed');
})().catch(function (e) { print('  FAIL the suite threw: ' + e + ' ' + (e && e.stack)); throw e; });
