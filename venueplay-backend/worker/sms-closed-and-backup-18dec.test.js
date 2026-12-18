/* SIGN-IN TEXTS ON CLOSED DATES, AND THE CLICKSEND BACKUP'S OPT-OUTS, RUN (full audit 18 Dec 2026, B1 part and B14).

   B1 (part): the follow-up sign-in text (HQ's "Send them a new sign-in link", the queued sign-in text sweep and the quick
   sign-up's placeholder text) asks vpaSmsAllowedAt when it may go. It read only its hours (9am to 8pm Brisbane, never a
   Sunday) and ignored VPA_CLOSED_DATES, so with the list set a text due on Fri 25 Dec 8am still went at 9am Christmas
   morning. Every other automatic text holds on a closed date (vpaSendAllowedAt / vpaSendOpen).

   B14: when Mobile Message fails, vpaSendSms fell back to ClickSend and sent the raw words from the business name
   "venueplay", which nobody can reply to:
     - "Reply STOP to opt out" went out as a dead opt-out, and "{optout}" (Mobile Message's own link) went out literally
     - a number that opted out through Mobile Message's link is on Mobile Message's list, not ours, so it was texted again
     - the backup never looked at our own opt-out list itself, and vpaSmsOptedOut read a failed lookup as "not opted out"
   Now: the backup checks our list itself, a list that cannot be read counts as opted out (fails closed), and the backup
   never sends a text that carries an opt-out of any kind (those are the texts a person can opt out of, and the backup
   cannot see Mobile Message's list) while it is the BACKUP; "Reply STOP" and {optout} never go by ClickSend at all. Account
   texts with no opt-out line (the "your account is ready" texts) still go, and with ClickSend as the ONLY provider a text with
   our own opt-out link ("Opt out: <link>", which works from any sender) goes as before.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) with a fake Mobile Message and a fake ClickSend that record
   every call. Nothing real is texted.

   Run from the repo root:  jsc venueplay-backend/worker/sms-closed-and-backup-18dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
load('tools/rig-billing-worker.js');
if (typeof btoa === 'undefined') { btoa = function (s) { var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', o = ''; for (var i = 0; i < s.length; i += 3) { var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); var n = (a << 16) | ((b || 0) << 8) | (c || 0); o += B[(n >> 18) & 63] + B[(n >> 12) & 63] + (isNaN(b) ? '=' : B[(n >> 6) & 63]) + (isNaN(c) ? '=' : B[n & 63]); } return o; }; }

function bne(ms) { return new Date(ms + 10 * 3600000).toISOString().slice(0, 16).replace('T', ' '); }
function at(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }   // a Brisbane wall-clock time

/* ---------------------------------------------------------------------------------------------------------------- */
section('B1: the sign-in text holds on a closed date, like every other automatic text');
vpaClosedInstall({ VPA_CLOSED_DATES: '2026-12-25,2026-12-28,2027-01-01' });
check('due Fri 25 Dec 8am (closed): not Christmas, the next allowed time is Sat 26 Dec 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 25, 8))) === '2026-12-26 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 25, 8))));
check('due Fri 25 Dec 11am (closed, inside the hours): still held to Sat 26 Dec 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 25, 11))) === '2026-12-26 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 25, 11))));
check('due Thu 24 Dec 8:30pm (after hours): skips Christmas, Sat 26 Dec 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 24, 20, 30))) === '2026-12-26 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 24, 20, 30))));
check('due Mon 28 Dec 10am (closed): Tue 29 Dec 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 28, 10))) === '2026-12-29 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 28, 10))));
check('due Sat 26 Dec 8pm: Sunday is never a texting day and Mon 28 is closed, so Tue 29 Dec 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 26, 20))) === '2026-12-29 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 26, 20))));
check('due Fri 1 Jan 9am (closed): Sat 2 Jan 9am',
  bne(vpaSmsAllowedAt(at(2027, 1, 1, 9))) === '2027-01-02 09:00', bne(vpaSmsAllowedAt(at(2027, 1, 1, 9))));
check('an open time is answered with itself (Tue 22 Dec 10:15am)',
  vpaSmsAllowedAt(at(2026, 12, 22, 10, 15)) === at(2026, 12, 22, 10, 15));
var longList = []; for (var dd = 19; dd <= 31; dd++) longList.push('2026-12-' + dd); for (var dj = 1; dj <= 10; dj++) longList.push('2027-01-' + (dj < 10 ? '0' : '') + dj);
vpaClosedInstall({ VPA_CLOSED_DATES: longList.join(',') });
check('a three-week closure (19 Dec to 10 Jan) still lands on the first open day, Mon 11 Jan 9am',
  bne(vpaSmsAllowedAt(at(2026, 12, 19, 10))) === '2027-01-11 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 19, 10))));
vpaClosedInstall({});
check('no closed dates set: unchanged, Fri 25 Dec 8am goes at 9am as before',
  bne(vpaSmsAllowedAt(at(2026, 12, 25, 8))) === '2026-12-25 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 25, 8))));
check('no closed dates set: a Sunday still moves to Monday 9am as before',
  bne(vpaSmsAllowedAt(at(2026, 12, 20, 10))) === '2026-12-21 09:00', bne(vpaSmsAllowedAt(at(2026, 12, 20, 10))));

/* The queued sign-in text sweep, run on Christmas morning with the list set: it sends nothing. */
var SMSCALLS = [];
var MM_DOWN = false;
var _rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url);
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) {
    var m = JSON.parse(opts.body).messages[0]; SMSCALLS.push({ to: 'mm', msg: m });
    if (MM_DOWN) return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'success', message_id: 'mm_' + SMSCALLS.length }] }); } });
  }
  if (u.indexOf('rest.clicksend.com') !== -1) {
    var c = JSON.parse(opts.body).messages[0]; SMSCALLS.push({ to: 'cs', msg: c });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ data: { messages: [{ status: 'SUCCESS', message_id: 'cs_' + SMSCALLS.length }] } }); } });
  }
  return _rigFetch(url, opts);
};
var SMSENV = Object.assign({}, ENV, { PROSPECT_SMS_ON: 'on', MOBILEMESSAGE_USERNAME: 'mm-user', MOBILEMESSAGE_PASSWORD: 'mm-pass',
                                      CLICKSEND_USERNAME: 'cs-user', CLICKSEND_API_KEY: 'cs-key' });
var swept = null;
tbl('vp_signin_texts').push({ id: 'q1', venue_id: 'v1', auth_user_id: 'u1', to_e164: '+61400000101', status: 'queued',
  send_at: new Date(at(2026, 12, 25, 7)).toISOString(), expires_at: new Date(at(2027, 2, 1, 0)).toISOString(), detail: { first: 'Sam', venue_name: 'The Test Arms' } });
vpaClosedInstall({ VPA_CLOSED_DATES: '2026-12-25' });
vpaSigninTextSweep(SMSENV, at(2026, 12, 25, 10)).then(function (r) { swept = r; }, function (e) { swept = { threw: String(e) }; });
drainMicrotasks();
check('the queued sign-in text sweep on Christmas morning (closed) sends nothing and says it is outside the hours',
  !!swept && swept.sent === 0 && swept.hours === false && SMSCALLS.length === 0, { swept: swept, calls: SMSCALLS.length });
check('and the queued text is still queued for the next open day', tbl('vp_signin_texts')[0].status === 'queued', tbl('vp_signin_texts')[0].status);
vpaClosedInstall({});

/* ---------------------------------------------------------------------------------------------------------------- */
section('B14: the ClickSend backup never texts an opted-out number and never sends an opt-out nobody can use');
function send(env, to, body) {
  var out = null; SMSCALLS = [];
  vpaSendSms(env, to, body, 'test').then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; });
  drainMicrotasks();
  return out;
}
function cs() { return SMSCALLS.filter(function (c) { return c.to === 'cs'; }); }
var READY = vpsReadyText('The Test Arms', true);   // an account text, no opt-out line
var SIGNIN = vpaSigninTextBody('Sam', 'The Test Arms', 'venueplay.com.au/s/abc123', Date.now() + 10 * 86400000);
var OWNLINK = 'Hi Sam, how is venueplay going at The Test Arms? Need help? Call 07 5228 3667. Opt out: api.venueplay.com.au/stop/tok123';
check('fixture: the sign-in text carries "Reply STOP to opt out" (the main path turns it into Mobile Message\'s link)', /Reply STOP to opt out/.test(SIGNIN), SIGNIN);
check('fixture: the ready text carries no opt-out line', !/opt out|stop/i.test(READY), READY);

MM_DOWN = false;
var r0 = send(SMSENV, '+61400000201', SIGNIN);
check('Mobile Message up: the sign-in text goes there once, with its own opt-out link, and ClickSend is not called',
  !!r0 && r0.ok && SMSCALLS.length === 1 && SMSCALLS[0].to === 'mm' && /\{optout\}/.test(SMSCALLS[0].msg.message) && !/Reply STOP/.test(SMSCALLS[0].msg.message), SMSCALLS);

MM_DOWN = true;
var r1 = send(SMSENV, '+61400000202', SIGNIN);
check('Mobile Message down: a sign-in text ("Reply STOP to opt out") is NOT sent by ClickSend', cs().length === 0, cs());
check('and the send says it failed (so HQ is told no text went)', !!r1 && r1.ok === false && !r1.blocked, r1);

var r2 = send(SMSENV, '+61400000203', 'Hi Sam, your venueplay link: x.y/z {optout}');
check('Mobile Message down: a text with {optout} is NOT sent by ClickSend (it would go out literally)', cs().length === 0 && !!r2 && r2.ok === false, cs());

var r3 = send(SMSENV, '+61400000204', OWNLINK);
check('Mobile Message down: a text with our own opt-out link is NOT sent by ClickSend either (Mobile Message\'s opt-out list cannot be seen from there)',
  cs().length === 0 && !!r3 && r3.ok === false, cs());

var r4 = send(SMSENV, '+61400000205', READY);
check('Mobile Message down: an account text with no opt-out still goes by ClickSend, once', cs().length === 1 && !!r4 && r4.ok === true, { calls: SMSCALLS, r: r4 });
check('word for word as written', cs().length === 1 && cs()[0].msg.body === READY, cs()[0] && cs()[0].msg.body);

tbl('vp_admin_audit').push({ id: 'oo1', target: 'sms:+61400000206', action: 'sms_opted_out', detail: {} });
var r5 = send(SMSENV, '+61400000206', READY);
check('Mobile Message down: a number on our opt-out list is never texted by ClickSend', cs().length === 0 && !!r5 && r5.ok === false, cs());

FAIL['vp_admin_audit:GET'] = 1;
var r6 = send(SMSENV, '+61400000207', READY);
check('Mobile Message down and the opt-out list cannot be read: ClickSend sends nothing (fails closed)', cs().length === 0 && !!r6 && r6.ok === false, cs());
FAIL['vp_admin_audit:GET'] = 0;

var oo = null;
FAIL['vp_admin_audit:GET'] = 1;
vpaSmsOptedOut(SMSENV, '+61400000208').then(function (v) { oo = v; }); drainMicrotasks();
FAIL['vp_admin_audit:GET'] = 0;
check('vpaSmsOptedOut: a lookup that fails counts as opted out (every caller then sends nothing)', oo === true, oo);
var oo2 = null;
vpaSmsOptedOut(SMSENV, '+61400000208').then(function (v) { oo2 = v; }); drainMicrotasks();
check('vpaSmsOptedOut: a lookup that answers with no row is "not opted out", as before', oo2 === false, oo2);

var CSONLY = Object.assign({}, SMSENV); delete CSONLY.MOBILEMESSAGE_USERNAME; delete CSONLY.MOBILEMESSAGE_PASSWORD;
var r7 = send(CSONLY, '+61400000209', SIGNIN);
check('ClickSend as the only provider: still never sends a "Reply STOP" text', cs().length === 0 && !!r7 && r7.ok === false, cs());
var r8 = send(CSONLY, '+61400000210', READY);
check('ClickSend as the only provider: an account text goes', cs().length === 1 && !!r8 && r8.ok === true, cs());
var r9 = send(CSONLY, '+61400000211', OWNLINK);
check('ClickSend as the only provider: a text with our own opt-out link goes (that link works from any sender), word for word', cs().length === 1 && !!r9 && r9.ok === true && cs()[0].msg.body === OWNLINK, cs());
var r10 = send(CSONLY, '+61400000206', OWNLINK);
check('ClickSend as the only provider: a number on our opt-out list is never texted', cs().length === 0 && !!r10 && r10.ok === false, cs());
FAIL['vp_admin_audit:GET'] = 1;
var r11 = send(CSONLY, '+61400000212', OWNLINK);
FAIL['vp_admin_audit:GET'] = 0;
check('ClickSend as the only provider, opt-out list unreadable: nothing sent (fails closed)', cs().length === 0 && !!r11 && r11.ok === false, cs());

print('');
print(bad ? bad + ' OF ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED');
