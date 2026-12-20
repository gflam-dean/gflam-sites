/* THE HELP FORM'S THANK-YOU CAP CANNOT BE USED UP BY ROBOTS (breaker hq-public, 20 Dec 2026; security breaker S2).

   THE FAULT. POST /help/ticket lets a message through with NO robot-check token on purpose (a person whose browser blocked the check must reach us),
   and flags it "[unverified]". The thank-you email had ONE daily cap for every ticket (150, key ack:<day>). A script posting from a few addresses
   with a fresh email each time (20 an hour per network, nothing checks the email exists) used the day's 150 thank-yous up in hours, so every real
   customer after that got none, and each thank-you went to an address the script chose.

   THE FIX under test: a ticket that went in without the robot check has its OWN small cap (30 a day, key ack-unv:<day>, never more than the
   main cap). It is still thanked, and it cannot touch the main 150.

   Runs the REAL /help/ticket through the real billing Worker on the rig (no robot token, a fresh network and email each time), counting the thank-you emails
   the rig's fake Resend was handed. Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-help-ack-unverified-20dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };
load('tools/rig-billing-worker.js');
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
var __r = 7;
if (typeof crypto === 'undefined' || !crypto.getRandomValues) crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __r = (Math.imul(__r, 1103515245) + 12345) >>> 0; a[i] = (__r >>> 16) & 255; } return a; } };

function post(ip, body, path) {
  var txt = JSON.stringify(body);
  var h = { 'cf-connecting-ip': ip };
  return _d.fetch({ method: 'POST', url: 'https://venueplay-api.example' + (path || '/help/ticket'),
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } }, ENV)
    .then(function (r) { return { status: r.status, body: JSON.parse(r.body) }; });
}
function thanks() { return sent.filter(function (m) { return /^Thanks, we've got your message/.test(String(m.subject || '')); }).length; }
var N = 0;
async function sendOne(verified) {
  N++;
  var ip = '203.0.' + Math.floor(N / 200) + '.' + (N % 200 + 1);
  var b = { brand: 'venueplay', kind: 'patron', name: 'Pat', email: 'user' + N + '@example.com', message: 'The text code did not arrive, ticket ' + N };
  if (verified) b.turnstile = 'good-token';
  return await post(ip, b);
}
async function sendContact(verified) {
  N++;
  var ip = '198.51.' + Math.floor(N / 200) + '.' + (N % 200 + 1);
  var b = { name: 'Pat', email: 'lead' + N + '@example.com', message: 'Tell me about venueplay ' + N, venue: 'The Royal ' + N, postcode: '4000' };
  if (verified) b.turnstile = 'good-token';
  return await post(ip, b, '/contact');
}
function notes(re) { return (DB.vp_help_ticket_notes || []).filter(function (n) { return re.test(String(n.body || '')); }).length; }
async function main() {
  ENV.RESEND_API_KEY = 'k'; ENV.TURNSTILE_SECRET = 'ts-secret'; ENV.HELP_ACK_DAILY_CAP = '40';
  DB = {}; sent.length = 0;
  ['vp_help_tickets', 'vp_help_ticket_notes', 'vp_venues', 'vp_admin_audit', 'vp_help_limits', 'vp_platform_admins'].forEach(function (t) { DB[t] = []; });
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {   // Cloudflare's siteverify: only 'good-token' passes
    if (String(url).indexOf('challenges.cloudflare.com') !== -1) { var ok = /good-token/.test(String(opts && opts.body)); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'] }); } }); }
    return realFetch(url, opts);
  };

  section('50 messages with no robot token, each from a new network and a new email');
  var made = 0;
  for (var i = 0; i < 50; i++) { var r = await sendOne(false); if (r.status === 200 && r.body.ok) made++; }
  check('every one still becomes a ticket (a stuck person must reach us)', made === 50, made);
  var unv = thanks();
  check('but no more than 30 are thanked (its own small cap)', unv > 0 && unv <= 30, unv);

  section('then a real customer, robot check passed, the same day');
  var before = thanks();
  var rv = await sendOne(true);
  check('the ticket is made', rv.status === 200 && rv.body.ok === true, rv);
  check('and the customer IS thanked (the main cap, 40 here, was not used up)', thanks() === before + 1, thanks() - before);
  var vf = 0;
  for (var j = 0; j < 12; j++) { var b0 = thanks(); await sendOne(true); if (thanks() === b0 + 1) vf++; }
  check('a dozen more real customers are all thanked', vf === 12, vf);

  section('the website contact form (/contact): the same rule');
  sent.length = 0; DB.vp_help_ticket_notes = []; var realDay = helpDayKey; helpDayKey = function () { return 'a-fresh-day'; };   // a fresh day for the limits
  var cm = 0;
  for (var k = 0; k < 40; k++) { var c = await sendContact(false); if (c.status === 200 && c.body.ok) cm++; }
  check('every no-token enquiry is still accepted', cm === 40, cm);
  var cu = thanks();
  check('no more than 30 of them are thanked', cu > 0 && cu <= 30, cu);
  check('each one not thanked has an internal note saying why', notes(/No auto reply: .*daily thank-you limit/) === 40 - cu, notes(/No auto reply/));
  var cb = thanks();
  var cv = await sendContact(true);
  check('a verified enquiry is accepted and IS thanked', cv.status === 200 && thanks() === cb + 1, thanks() - cb);
  var cf = 0;
  for (var m = 0; m < 5; m++) { var c0 = thanks(); await sendContact(true); if (thanks() === c0 + 1) cf++; }
  check('five more verified enquiries are all thanked', cf === 5, cf);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' checks FAILED'); throw new Error('help ack: ' + bad + ' failed'); } else print('ALL ' + ran + ' CHECKS PASSED');
}
var done = false;
main().then(function () { done = true; }, function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); done = true; });
drainMicrotasks();
if (!done) print('  FAIL the suite never finished');
