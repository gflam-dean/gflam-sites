/* THE CARD SIGN-UP GETS THE WELCOME TEXT TOO (Dean, 27 Nov 2026, INBOX 915), RUN AND NOT WORD-SEARCHED.

   "you sign up on their own I'd want them to get the text and email straight away." Runs the REAL handleCheckout and
   vpaProvisionFromCheckout on tools/rig-billing-worker.js with a fake Mobile Message and the rig's fake Resend. Nothing
   real is sent. Proves:
     1. a card sign-up: ONE text to the mobile they typed, in the same words as the no-card start, AND the welcome email
     2. any hour: with the clock at 03:00 Brisbane the text still goes
     3. never twice: a second delivery, a retry, a venue the no-card start already texted
     4. an opted-out number, a landline, no mobile, no provider: no text; the sign-up and the email still succeed
     5. a provider failure never fails the sign-up
     6. a prospect (HQ or autopilot account) adding a card gets no second text; a ledger that cannot be read sends none
   Run from the repo root:  jsc tools/test-card-signup-text-915.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
var MM = [], MM_FAIL = false, AUDIT_DOWN = false, NOW = null;
var _realNow = Date.now;
Date.now = function () { return NOW === null ? _realNow() : NOW; };
var _prev = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) {
    var m = JSON.parse(opts.body).messages[0]; if (!MM_FAIL) MM.push(m);
    return Promise.resolve({ ok: !MM_FAIL, status: MM_FAIL ? 500 : 200, json: function () { return Promise.resolve(MM_FAIL ? {} : { results: [{ status: m.to === '+61499999999' ? 'blocked' : 'success', message_id: 'mm_' + MM.length }] }); } });
  }
  if (AUDIT_DOWN && method === 'GET' && u.indexOf('/rest/v1/vp_admin_audit?') !== -1 && u.indexOf('signup_ready_sent') !== -1) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); } });
  return _prev(url, opts);
};
function reset() { DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; MM = []; MM_FAIL = false; AUDIT_DOWN = false; NOW = null;
  ['vp_prospects', 'vp_admin_audit'].forEach(function (t) { DB[t] = []; });
  ENV.MOBILEMESSAGE_USERNAME = 'mm-user'; ENV.MOBILEMESSAGE_PASSWORD = 'mm-pass'; delete ENV.CLICKSEND_USERNAME; }
function toCustomer(addr) { return sent.filter(function (m) { return (m.to || [])[0] === addr; }); }
async function signup(email, mobile, venues) {
  await handleCheckout(REQ({ name: 'Bob', email: email, mobile: mobile, postcode: '2000', plan: 'monthly',
    founding_code: 'NSW-SEP-2026', venues: venues, compliance_accepted: true }), ENV, J);
  /* A checkout that refuses a landline or no mobile never reaches the webhook; a Stripe-collected row can still carry one, so make it by hand. */
  if (!(DB.venueplay_founding && DB.venueplay_founding.length)) { DB.venueplay_founding = [{ id: 'f-hand-' + Math.random().toString(16).slice(2, 8), venue_name: venues[0].name, contact_email: email, contact_name: 'Bob', mobile: mobile || null, postcode: '2000', max_seats: 80, plan: 'monthly', status: 'pending', venues_json: venues }]; }
  var rowId = DB.venueplay_founding[DB.venueplay_founding.length - 1].id;
  return { client_reference_id: rowId, metadata: { tier: 'founding', row_id: rowId }, customer: 'cus_1', subscription: 'sub_1', created: Math.floor(Date.now() / 1000) };
}
async function run(session) { try { await vpaProvisionFromCheckout(ENV, session); return 'ok'; } catch (e) { return 'threw'; } }
function ledger() { return (DB.vp_admin_audit || []).filter(function (a) { return a.action === 'signup_ready_sent'; }); }
var WORDS = /^Welcome to venueplay! Your account for (.+) is ready\. Sign in any time at venueplay\.com\.au\/app, we'll text a code to this mobile\.( We've emailed your login too, check junk\.)? Need help\? Call 07 5228 3667\.$/;   // INBOX 1012 item 4: the help line
var V = [{ name: 'Royal Hotel', seats: 80, postcode: '2000' }];

(async function () {
  print('1. a card sign-up: one text, one email');
  reset();
  var s = await signup('bob@royalhotel.com.au', '0412 345 678', V);
  check('CONTROL: the sign-up is provisioned', await run(s) === 'ok' && DB.vp_venues.length === 1);
  check('ONE text, to the mobile they typed, from the venueplay sender', MM.length === 1 && MM[0].to === '+61412345678' && MM[0].sender === 'venueplay', MM);
  check('same words as the no-card start, with their venue and the emailed-too line', WORDS.test(MM[0].message) && WORDS.exec(MM[0].message)[1] === 'Royal Hotel' && /check junk\. Need help\? Call 07 5228 3667\.$/.test(MM[0].message), MM[0] && MM[0].message);
  check('no link, no em dash', !/https?:/.test(MM[0].message) && !/[—–]/.test(MM[0].message));
  check('and the welcome email went to their address', toCustomer('bob@royalhotel.com.au').length === 1, toCustomer('bob@royalhotel.com.au').length);
  check('the ledger has ONE row for the venue', ledger().length === 1 && ledger()[0].target === 'venue:' + DB.vp_venues[0].id, ledger());

  print('2. any hour');
  reset();
  NOW = Date.parse('2026-11-28T17:00:00Z');   // 03:00 Saturday, Brisbane
  var s2 = await signup('sue@anchor.com.au', '0412 345 678', V);
  await run(s2);
  check('at 03:00 the text still goes', MM.length === 1, MM.length);
  NOW = null;

  print('3. never twice');
  reset();
  var s3 = await signup('kim@pub.com.au', '0412 345 678', V);
  await run(s3); await run(s3); await run(s3);
  check('the same checkout delivered three times: ONE text', MM.length === 1, MM.length);
  reset();
  var s3b = await signup('ann@pub.com.au', '0412 345 678', V);
  FAIL['vp_venue_settings:POST'] = 1;
  var a = await run(s3b), b = await run(s3b);
  check('a provisioning that fails once and is retried: ONE text', a === 'threw' && b === 'ok' && MM.length === 1, [a, b, MM.length]);
  reset();
  var s3c = await signup('lee@pub.com.au', '0412 345 678', V);
  await run(s3c);
  var vid = DB.vp_venues[0].id; MM = [];
  DB.vp_admin_audit = DB.vp_admin_audit.filter(function (x) { return x.action !== 'welcome_email_sent'; });
  await run(s3c);
  check('the welcome email ledger lost but the text ledger kept: no second text', MM.length === 0, MM.length);
  reset();
  var s3d = await signup('joe@pub.com.au', '0412 345 678', V);
  DB.vp_venues = DB.vp_venues || []; DB.vp_venues.push({ id: 'pre', founding_id: s3d.client_reference_id, name: 'Royal Hotel', slug: 'royal-hotel' });
  DB.vp_admin_audit.push({ action: 'signup_ready_sent', target: 'venue:pre' });
  await run(s3d);
  check('a venue the no-card start already texted (its ledger row) gets no second text', MM.length === 0, MM.length);

  print('4. nothing to text');
  reset();
  DB.vp_admin_audit.push({ action: 'sms_opted_out', target: 'sms:+61412345678' });
  var s4 = await signup('opt@pub.com.au', '0412 345 678', V);
  check('an opted-out number: sign-up fine, email goes, no text', await run(s4) === 'ok' && MM.length === 0 && toCustomer('opt@pub.com.au').length === 1 && DB.vp_venues.length === 1, MM.length);
  reset();
  var s4b = await signup('land@pub.com.au', '07 5228 3667', V);
  check('a landline: no text, sign-up fine', await run(s4b) === 'ok' && MM.length === 0 && DB.vp_venues.length === 1);
  reset();
  var s4c = await signup('none@pub.com.au', '', V);
  check('no mobile: no text, sign-up fine', await run(s4c) === 'ok' && MM.length === 0 && DB.vp_venues.length === 1);
  reset(); delete ENV.MOBILEMESSAGE_USERNAME; delete ENV.MOBILEMESSAGE_PASSWORD;
  var s4d = await signup('noprov@pub.com.au', '0412 345 678', V);
  check('no text provider: no text, email still goes', await run(s4d) === 'ok' && MM.length === 0 && toCustomer('noprov@pub.com.au').length === 1);
  reset();
  DB.vp_admin_audit = []; var s4e = await signup('blk@pub.com.au', '0499 999 999', V);
  await run(s4e);
  check('a number the provider blocks is recorded as opted out', DB.vp_admin_audit.some(function (x) { return x.action === 'sms_opted_out' && x.target === 'sms:+61499999999'; }));

  print('5. a provider failure never fails the sign-up');
  reset(); MM_FAIL = true;
  var s5 = await signup('bad@pub.com.au', '0412 345 678', V);
  check('provider down: sign-up ok, venue made, email sent', await run(s5) === 'ok' && DB.vp_venues.length === 1 && toCustomer('bad@pub.com.au').length === 1);

  print('6. a prospect adding a card, and an unreadable ledger');
  reset();
  var s6 = await signup('pro@pub.com.au', '0412 345 678', V);
  DB.vp_venues = DB.vp_venues || []; DB.vp_venues.push({ id: 'prospect-v', founding_id: s6.client_reference_id, name: 'Royal Hotel', slug: 'royal-hotel' });
  DB.vp_prospects.push({ venue_id: 'prospect-v' });
  await run(s6);
  check('a venue with a prospect row (HQ or autopilot account): no text', MM.length === 0, MM.length);
  reset(); AUDIT_DOWN = true;
  var s6b = await signup('dn@pub.com.au', '0412 345 678', V);
  await run(s6b);
  check('a ledger that will not answer: no text (fails closed)', MM.length === 0, MM.length);
  print('7. the helper on its own');
  reset();
  var d1 = await vpaCardSignupReadyText(ENV, { venueId: 'v-direct-1', mobile: '+61752283667', venueName: 'X', emailed: true });
  check('a landline handed straight to the helper is not texted', MM.length === 0 && !d1.texted, MM.length);
  reset(); FAIL['vp_admin_audit:POST'] = 1;
  var d2 = await vpaCardSignupReadyText(ENV, { venueId: 'v-direct-2', mobile: '+61412345678', venueName: 'X', emailed: true });
  check('a ledger row that cannot be written means no text (it is written BEFORE the send)', MM.length === 0 && !d2.texted, [MM.length, d2]);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
Date.now = _realNow;
if (fails) throw new Error('card sign-up text: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
