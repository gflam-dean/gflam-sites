/* THE BILLING WORKER'S /health SAYS WHETHER EACH DEAN-DECIDED SWITCH IS ON, AND NOTHING MORE (7 Dec 2026, R1 of
 * ~/venue-enrich/builds/cloudflare-settings-answers-2dec.md).
 *
 * Drives the REAL venueplay-api-FULL.js fetch handler (the whole file, routing included) with a GET /health for
 * each switch on and off, and checks: switches.{offer_start, sms_hook_binding, turnstile_secret, closed_dates} are
 * true/false only and follow their settings; every answer the gate already reads (worker, build, ok, missing, can,
 * warning, the 503) is unchanged; no setting's value (the hook URL, the hook secret, the Turnstile secret, a closed
 * date) is anywhere in the public body; /health makes no network call. tools/health-switches.test.py proves the
 * --live judge that reads this answer; the hook's half (caps, caps_store) is in sms-hook-failover.test.js.
 *
 *   jsc venueplay-backend/worker/health-switches.test.js
 */
var pass = 0, fail = 0;
function ok(label, good, detail) {
  if (typeof good !== 'boolean') throw new Error('condition must be a boolean: ' + label);
  if (good) { pass++; print('  ok   ' + label); }
  else { fail++; print('  FAIL ' + label + (detail ? '   ' + detail : '')); }
}
function findFile(rel) {
  var tries = [rel, '../' + rel, '../../' + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 500) return tries[i]; } catch (e) {}
  }
  throw new Error('cannot find ' + rel);
}
var src = readFile(findFile('venueplay-backend/worker/venueplay-api-FULL.js'));
if (src.indexOf("worker: 'venueplay-api'") < 0) throw new Error('that is not the billing Worker');

globalThis.Response = function (body, init) {
  this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {};
};
globalThis.URL = function (u) {
  var m = String(u).match(/^https?:\/\/([^\/]+)(\/[^?]*)?(\?(.*))?$/);
  this.hostname = m ? m[1] : ''; this.pathname = m && m[2] ? m[2] : '/';
  this.searchParams = { get: function () { return null; } };
};
var CALLS = [];
globalThis.fetch = function (url) { CALLS.push(String(url)); return Promise.reject(new Error('no network in this test')); };

var worker;
eval(src.replace('export default {', 'worker = {').replace(/\};\s*$/, '};'));
ok('the real billing Worker loaded, fetch handler and all', !!(worker && typeof worker.fetch === 'function'));

/* Values that must never be in the public answer. Assembled at run time: no key-shaped literal in the repo. */
var HOOK_URL = 'https://hook-' + 'zq7x.example/sms', HOOK_SECRET = 'v1,whsec_' + 'Qm9vbVNlY3JldA', TS_SECRET = '0x4AAAA' + 'SeCrEtTsKey99';
var BASE = { STRIPE_SECRET_KEY: 'x', STRIPE_WEBHOOK_SECRET: 'x', STRIPE_PRICE_MONTHLY: 'x', STRIPE_PRICE_ANNUAL: 'x',
             SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_KEY: 'k', RESEND_API_KEY: 're_x',
             MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p', CARD_LINK_SECRET: 'c', VP_UNSUB_SECRET: 's' };
var ALL_ON = { SEND_SMS_HOOK_URL: HOOK_URL, SEND_SMS_HOOK_SECRET: HOOK_SECRET, SMS_HOOK: { fetch: function () {} },
               TURNSTILE_SECRET: TS_SECRET, VPA_CLOSED_DATES: '2026-12-25', WHATS_NEW: 'on', CANCEL_CONFIRM_EMAIL: 'on' };
function env(over) { var e = {}, k; for (k in BASE) e[k] = BASE[k]; for (k in (over || {})) e[k] = over[k]; return e; }
function health(e) {
  return worker.fetch({ method: 'GET', url: 'https://api.venueplay.com.au/health', headers: { get: function () { return null; } } }, e);
}
function keys(o) { return Object.keys(o || {}).sort().join(','); }
var SWITCH_KEYS = 'cancel_confirm_email,closed_dates,monthly_email,offer_start,sms_hook_binding,turnstile_secret,video_slides,whats_new';   // monthly_email (28 Dec 2026, row 677)   // video_slides (15 Dec 2026, R7): one word, never an id   // + the two Tue 15 switches (trial-merge 5h)
var VIDEO_WORDS = ['no_bucket', 'off', 'pilot', 'on'];
function onlyBooleans(s) { return !!s && keys(s) === SWITCH_KEYS && Object.keys(s).every(function (k) { return k === 'video_slides' ? VIDEO_WORDS.indexOf(s[k]) >= 0 : (s[k] === true || s[k] === false); }); }

(async function () {
  var r, b;

  /* ---- 1. all off: today's live ---- */
  CALLS = [];
  r = await health(env()); b = JSON.parse(r.body);
  ok('nothing set: 200, ok true, missing [] (the answer the gate reads is unchanged)', r.status === 200 && b.ok === true && Array.isArray(b.missing) && b.missing.length === 0, r.body);
  ok('the top-level keys are the old ones plus switches only', keys(b) === 'build,can,missing,ok,switches,worker', keys(b));
  ok('worker and build are still there', b.worker === 'venueplay-api' && typeof b.build === 'string' && b.build.length > 5, r.body);
  ok('can is unchanged: the same four, all true', keys(b.can) === 'cardLinks,email,sms,unsubscribe' && b.can.sms === true && b.can.email === true && b.can.cardLinks === true && b.can.unsubscribe === true, JSON.stringify(b.can));
  ok('switches names the four, true/false only', onlyBooleans(b.switches), JSON.stringify(b.switches));
  ok('every switch is off', b.switches.offer_start === false && b.switches.sms_hook_binding === false && b.switches.turnstile_secret === false && b.switches.closed_dates === false && b.switches.whats_new === false && b.switches.cancel_confirm_email === false, JSON.stringify(b.switches));
  ok('/health made no network call', CALLS.length === 0, CALLS.join(' '));

  /* ---- 2. all on ---- */
  CALLS = [];
  r = await health(env(ALL_ON)); b = JSON.parse(r.body);
  ok('everything set: every switch on, still true/false only', onlyBooleans(b.switches) && b.switches.offer_start === true && b.switches.sms_hook_binding === true && b.switches.turnstile_secret === true && b.switches.closed_dates === true && b.switches.whats_new === true && b.switches.cancel_confirm_email === true, JSON.stringify(b.switches));
  ok('switches on do not change ok, missing or the status', r.status === 200 && b.ok === true && b.missing.length === 0 && !('warning' in b), r.body);
  ok('the body holds none of the values: hook URL, hook secret, Turnstile secret, the closed date', r.body.indexOf(HOOK_URL) < 0 && r.body.indexOf('zq7x') < 0 && r.body.indexOf(HOOK_SECRET) < 0 && r.body.indexOf('whsec') < 0 && r.body.indexOf(TS_SECRET) < 0 && r.body.indexOf('SeCrEt') < 0 && r.body.indexOf('2026-12-25') < 0 && r.body.indexOf('12-25') < 0, r.body);
  ok('and no setting NAME either (names live in the table, not the answer)', !/SEND_SMS_HOOK|TURNSTILE_SECRET|VPA_CLOSED_DATES|SMS_HOOK|WHATS_NEW|CANCEL_CONFIRM_EMAIL/.test(r.body), r.body);
  ok('still no network call', CALLS.length === 0, CALLS.join(' '));

  /* ---- 3. one at a time: each switch follows its own setting and no other ---- */
  r = await health(env({ SEND_SMS_HOOK_URL: HOOK_URL })); b = JSON.parse(r.body);
  ok('the hook URL alone: offer_start off (it needs the secret too)', b.switches.offer_start === false, JSON.stringify(b.switches));
  r = await health(env({ SEND_SMS_HOOK_SECRET: HOOK_SECRET })); b = JSON.parse(r.body);
  ok('the hook secret alone: offer_start off', b.switches.offer_start === false, JSON.stringify(b.switches));
  r = await health(env({ SEND_SMS_HOOK_URL: HOOK_URL, SEND_SMS_HOOK_SECRET: HOOK_SECRET })); b = JSON.parse(r.body);
  ok('both: offer_start on, the others off', b.switches.offer_start === true && b.switches.sms_hook_binding === false && b.switches.turnstile_secret === false && b.switches.closed_dates === false, JSON.stringify(b.switches));
  r = await health(env({ SMS_HOOK: { fetch: function () {} } })); b = JSON.parse(r.body);
  ok('the SMS_HOOK binding alone: sms_hook_binding on, offer_start off', b.switches.sms_hook_binding === true && b.switches.offer_start === false, JSON.stringify(b.switches));
  r = await health(env({ TURNSTILE_SECRET: TS_SECRET })); b = JSON.parse(r.body);
  ok('TURNSTILE_SECRET alone: turnstile_secret on, the others off', b.switches.turnstile_secret === true && b.switches.offer_start === false && b.switches.closed_dates === false, JSON.stringify(b.switches));
  r = await health(env({ TURNSTILE_SECRET: '   ' })); b = JSON.parse(r.body);
  ok('a TURNSTILE_SECRET of spaces reads as off (as the host door, vhsDoorOn, reads it)', b.switches.turnstile_secret === false, JSON.stringify(b.switches));
  r = await health(env({ TURNSTILE_SITEKEY: '0x4AAAAsitekeyonly' })); b = JSON.parse(r.body);
  ok('the SITEKEY alone is not the secret: turnstile_secret off', b.switches.turnstile_secret === false, JSON.stringify(b.switches));
  r = await health(env({ VPA_CLOSED_DATES: '2026-12-25,2027-01-01' })); b = JSON.parse(r.body);
  ok('VPA_CLOSED_DATES set: closed_dates on (one true, not the dates or how many)', b.switches.closed_dates === true && r.body.indexOf('2027-01-01') < 0, r.body);
  r = await health(env({ VPA_CLOSED_DATES: '' })); b = JSON.parse(r.body);
  ok('VPA_CLOSED_DATES empty: closed_dates off', b.switches.closed_dates === false, JSON.stringify(b.switches));
  r = await health(env({ VPA_CLOSED_DATES: 'Christmas' })); b = JSON.parse(r.body);
  ok('VPA_CLOSED_DATES with no valid date: closed_dates off (the Worker closes nothing then)', b.switches.closed_dates === false && r.body.indexOf('Christmas') < 0, r.body);
  /* The closed list is per request: a later request without the setting must not inherit the earlier one's dates. */
  r = await health(env()); b = JSON.parse(r.body);
  ok('a request after a closed-date one, with none set: off again', b.switches.closed_dates === false, JSON.stringify(b.switches));
  /* trial-merge 5h: the two Tue 15 switches, each alone, and only exactly 'on' (as vwnOn and vpaCancelConfirmOn read them). */
  r = await health(env({ WHATS_NEW: 'on' })); b = JSON.parse(r.body);
  ok('WHATS_NEW on alone: whats_new on, cancel_confirm_email and offer_start off', b.switches.whats_new === true && b.switches.cancel_confirm_email === false && b.switches.offer_start === false, JSON.stringify(b.switches));
  r = await health(env({ WHATS_NEW: 'ON' })); b = JSON.parse(r.body);
  ok("WHATS_NEW 'ON' (not exactly on): off, as the Worker treats it", b.switches.whats_new === false, JSON.stringify(b.switches));
  r = await health(env({ CANCEL_CONFIRM_EMAIL: 'on' })); b = JSON.parse(r.body);
  ok('CANCEL_CONFIRM_EMAIL on alone: cancel_confirm_email on, whats_new off', b.switches.cancel_confirm_email === true && b.switches.whats_new === false, JSON.stringify(b.switches));
  r = await health(env({ CANCEL_CONFIRM_EMAIL: 'yes' })); b = JSON.parse(r.body);
  ok("CANCEL_CONFIRM_EMAIL 'yes': off, true/false only", b.switches.cancel_confirm_email === false && onlyBooleans(b.switches), JSON.stringify(b.switches));
  /* 28 Dec 2026 (Jobs row 677): MONTHLY_EMAIL, exactly '1' (vpmeOn), alone; 'on' is off; never the setting's name. */
  r = await health(env({ MONTHLY_EMAIL: '1' })); b = JSON.parse(r.body);
  ok("MONTHLY_EMAIL '1' alone: monthly_email on, whats_new and cancel_confirm_email off, no setting name", b.switches.monthly_email === true && b.switches.whats_new === false && b.switches.cancel_confirm_email === false && r.body.indexOf('MONTHLY_EMAIL') < 0, r.body);
  r = await health(env({ MONTHLY_EMAIL: 'on' })); b = JSON.parse(r.body);
  ok("MONTHLY_EMAIL 'on' (not exactly 1): off, true/false only", b.switches.monthly_email === false && onlyBooleans(b.switches), JSON.stringify(b.switches));

  /* ---- 4. a vital secret missing: the 503 and its words are unchanged, the switches still answer ---- */
  var e = env(ALL_ON); delete e.STRIPE_SECRET_KEY; delete e.RESEND_API_KEY;
  r = await health(e); b = JSON.parse(r.body);
  ok('STRIPE_SECRET_KEY missing: still 503, ok false, missing names it', r.status === 503 && b.ok === false && b.missing.length === 1 && b.missing[0] === 'STRIPE_SECRET_KEY', r.body);
  ok('the quiet-fail warning is unchanged', b.can.email === false && /These are not set and fail silently: email\./.test(b.warning || ''), b.warning);
  ok('and the switches still say on, with no value', onlyBooleans(b.switches) && b.switches.turnstile_secret === true && r.body.indexOf(TS_SECRET) < 0, r.body);
})().catch(function (e) { ok('the suite threw', false, String(e && e.stack || e)); }).then(function () {
  print('');
  print(fail ? (fail + ' OF ' + (pass + fail) + ' FAILED') : ('ALL ' + pass + ' CHECKS PASSED'));
});
