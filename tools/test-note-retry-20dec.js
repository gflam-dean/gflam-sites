/* A ONCE-EVER NOTE IS NOT LOST ON ONE RESEND REFUSAL (breaker of 20 Dec 2026, messages S1).

   The "your first month ends" note after a cancel (vpaTrialEndNoteSweep) and the weekly members list reminder (vpaMembersReminderSweep) write
   their claim row BEFORE the email (so two hourly runs can never send twice), and then, when Resend answered 5xx or 429, left the claim in
   place: the note was marked done and never tried again. One bad minute at Resend = a venue that is switched off at its month end with the
   note never sent, or a week with no reminder, and only an audit row says so.

   Now a DEFINITE refusal (Resend answered, not ok) writes a "released" row; the next hour tries again, at most 3 tries in all. A call that
   threw (no answer: it may have been delivered) is NOT retried, so nothing is ever sent twice. Runs the real Worker (tools/rig-billing-worker.js)
   with Resend faked. Run from the repo root:  jsc tools/test-note-retry-20dec.js */
load('tools/rig-billing-worker.js');
var __rnd = 12345;
/* the same WebCrypto stand-in tools/test-trial-end-note.js uses (jsc has none; the card link is signed) */
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
if (typeof atob === 'undefined') { atob = function (s) { s = s.replace(/=+$/, ''); var o = '', bits = 0, acc = 0; for (var i = 0; i < s.length; i++) { var v = B64.indexOf(s[i]); if (v < 0) throw new Error('bad base64'); acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((acc >> bits) & 255); } } return o; }; }
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
function settle() { for (var i = 0; i < 40; i++) drainMicrotasks(); }
var VID = '11111111-1111-4111-8111-111111111111';
var KEYS = [], RESEND = [], RESEND_MODE = 'ok', BREAK_REL = false;   // 'ok' | 500 | 429 | 'throw'
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url);
  if (u.indexOf('api.resend.com/emails') !== -1 && opts && opts.method === 'POST') {
    RESEND.push(JSON.parse(opts.body)); KEYS.push((opts.headers || {})['Idempotency-Key'] || null);
    if (RESEND_MODE === 'throw') return Promise.reject(new Error('network'));
    if (RESEND_MODE !== 'ok') return Promise.resolve(resp(RESEND_MODE, { message: 'busy' }));
    return Promise.resolve(resp(200, { id: 're_' + RESEND.length }));
  }
  if (BREAK_REL && /\/rest\/v1\/vp_admin_audit\?[^ ]*_released/.test(u) && !(opts && opts.method && opts.method !== 'GET')) return Promise.resolve(resp(503, {}));
  /* The rig stamps a new audit row with the REAL clock; the sweeps here run on a made-up Friday, so each audit row takes that Friday's time. */
  if (/\/rest\/v1\/vp_admin_audit(\?|$)/.test(u) && opts && opts.method === 'POST') { var ab = JSON.parse(opts.body); ab.created_at = new Date(SIM).toISOString(); opts = Object.assign({}, opts, { body: JSON.stringify(ab) }); }
  return rigFetch(url, opts);
};
var SIM = 0;
var E = Object.assign({}, ENV, { RESEND_API_KEY: 'rk', TRIAL_END_NOTE: 'on', CARD_LINK_SECRET: 'card-link-secret-for-tests-only-0123456789', VP_UNSUB_SECRET: 'unsub-secret-for-tests-only-0123456789' });
function world(settings) {
  DB = {}; FAIL = {}; RESEND.length = 0; RESEND_MODE = 'ok';
  DB.vp_venues = [{ id: VID, name: 'The Pub', status: 'active', founding_id: 'f1', au_state: 'QLD' }];
  DB.venueplay_founding = [{ id: 'f1', status: 'pending', contact_email: 'pub@example.com', contact_name: 'Sam' }];
  DB.vp_unsubscribes = []; DB.vp_venue_no_contact = []; DB.vp_admin_audit = [];
  if (settings) {
    DB.vp_prospects = [];
    DB.vp_venue_settings = [{ venue_id: VID, setup_answers: { members_reminder: { how: 'email', day: 'fri', time: '09:00', since: '2026-12-01' } } }];
  } else {
    DB.vp_prospects = [{ venue_id: VID, email: 'pub@example.com', contact_name: 'Sam', cancelled_at: '2027-01-02T00:00:00Z', free_month_ends_at: '2027-01-14T13:59:00Z', paused_at: null, founding_id: 'f1' }];
    DB.vp_venue_settings = [];
  }
}
var HOUR = 3600000;
var FRI = Date.UTC(2027, 0, 7, 23, 30);   // Fri 8 Jan 2027 09:30 Brisbane: the day the note is due and the day of the reminder
var HRS = [0, 1, 2, 5, 6, 7];   // 9:30, 10:30, 11:30, 14:30, 15:30, 16:30 Brisbane: every one inside the send window
(async function () {
  section('1. the first-month note: a 429 (Resend did not take it) does not lose it');
  world(false); RESEND_MODE = 429;
  var a = (SIM = FRI, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('first hour: Resend said 429 (not taken), nothing sent', a.sent.length === 0 && RESEND.length === 1, a);
  RESEND_MODE = 'ok';
  var b = (SIM = FRI + HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('next hour: tried again and sent', b.sent.length === 1 && RESEND.length === 2, b);
  var c = (SIM = FRI + 2 * HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('the hour after: not sent a third time (once, ever, once it has gone)', c.sent.length === 0 && RESEND.length === 2, c);

  section('2. at most three tries, then it stays unsent (no hourly loop)');
  world(false); RESEND_MODE = 429;
  for (var i = 0; i < 5; i++) (SIM = FRI + HRS[i] * HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('five hours of refusals: three calls to Resend, no more', RESEND.length === 3, RESEND.length);
  RESEND_MODE = 'ok';
  (SIM = FRI + HRS[5] * HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('after the third refusal it is left (HQ can see the rows), even when Resend is back', RESEND.length === 3, RESEND.length);

  section('3. a call that threw may have been delivered: never retried (no double send)');
  world(false); RESEND_MODE = 'throw';
  (SIM = FRI, await vpaTrialEndNoteSweep(E, SIM, undefined));
  RESEND_MODE = 'ok';
  (SIM = FRI + HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('one call only', RESEND.length === 1, RESEND.length);

  section('4. the weekly members reminder: the same');
  world(true); RESEND_MODE = 429;
  var m1 = (SIM = FRI, await vpaMembersReminderSweep(E, SIM));
  check('first hour: Resend said 429 (not taken), nothing sent', m1.sent.length === 0 && RESEND.length === 1, m1);
  RESEND_MODE = 'ok';
  var m2 = (SIM = FRI + HOUR, await vpaMembersReminderSweep(E, SIM));
  check('next hour: tried again and sent', m2.sent.length === 1 && RESEND.length === 2, m2);
  var m3 = (SIM = FRI + 2 * HOUR, await vpaMembersReminderSweep(E, SIM));
  check('once it has gone, not again this week', m3.sent.length === 0 && RESEND.length === 2, m3);
  world(true); RESEND_MODE = 429;
  for (var j = 0; j < 5; j++) (SIM = FRI + HRS[j] * HOUR, await vpaMembersReminderSweep(E, SIM));
  check('three tries at most', RESEND.length === 3, RESEND.length);
  world(true); RESEND_MODE = 'throw';
  (SIM = FRI, await vpaMembersReminderSweep(E, SIM)); RESEND_MODE = 'ok'; (SIM = FRI + HOUR, await vpaMembersReminderSweep(E, SIM));
  check('a call that threw is not retried', RESEND.length === 1, RESEND.length);
  section('5. a 5xx or a timeout MAY have been taken by Resend: never retried (a double send is worse than a late note)');
  [500, 502, 503, 504].forEach(function () {});
  for (var q = 0; q < 4; q++) {
    var code = [500, 502, 503, 504][q];
    world(false); RESEND_MODE = code; (SIM = FRI, await vpaTrialEndNoteSweep(E, SIM, undefined)); RESEND_MODE = 'ok'; (SIM = FRI + HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
    check('first-month note: ' + code + ' then OK is ONE call to Resend', RESEND.length === 1, RESEND.length);
    world(true); RESEND_MODE = code; (SIM = FRI, await vpaMembersReminderSweep(E, SIM)); RESEND_MODE = 'ok'; (SIM = FRI + HOUR, await vpaMembersReminderSweep(E, SIM));
    check('members reminder: ' + code + ' then OK is ONE call to Resend', RESEND.length === 1, RESEND.length);
  }

  section('6. every call carries an Idempotency-Key, the same for the same try, new for the next try');
  world(false); KEYS.length = 0; RESEND_MODE = 429; (SIM = FRI, await vpaTrialEndNoteSweep(E, SIM, undefined)); RESEND_MODE = 'ok'; (SIM = FRI + HOUR, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('first-month note: a key on both tries, and the keys differ (try 1, try 2)', KEYS.length === 2 && KEYS[0] && KEYS[1] && KEYS[0] !== KEYS[1], KEYS);
  world(true); KEYS.length = 0; RESEND_MODE = 429; (SIM = FRI, await vpaMembersReminderSweep(E, SIM)); RESEND_MODE = 'ok'; (SIM = FRI + HOUR, await vpaMembersReminderSweep(E, SIM));
  check('members reminder: a key on both tries, and the keys differ', KEYS.length === 2 && KEYS[0] && KEYS[1] && KEYS[0] !== KEYS[1], KEYS);
  /* TWO OVERLAPPING RUNS: both read the claim as free before either writes. They must send the SAME key, so Resend delivers once. */
  world(false); KEYS.length = 0; SIM = FRI;
  await Promise.all([vpaTrialEndNoteSweep(E, FRI, undefined), vpaTrialEndNoteSweep(E, FRI, undefined)]);
  check('first-month note: two runs at the same moment send the same key', KEYS.length >= 1 && KEYS.every(function (k) { return k && k === KEYS[0]; }), KEYS);
  world(true); KEYS.length = 0; SIM = FRI;
  await Promise.all([vpaMembersReminderSweep(E, FRI), vpaMembersReminderSweep(E, FRI)]);
  check('members reminder: two runs at the same moment send the same key', KEYS.length >= 1 && KEYS.every(function (k) { return k && k === KEYS[0]; }), KEYS);

  section('7. the look at the released rows fails: nothing is sent that hour');
  world(false); BREAK_REL = true;
  (SIM = FRI, await vpaTrialEndNoteSweep(E, SIM, undefined));
  check('first-month note: unreadable releases, nothing sent', RESEND.length === 0, RESEND.length);
  world(true);
  (SIM = FRI, await vpaMembersReminderSweep(E, SIM));
  check('members reminder: unreadable releases, nothing sent', RESEND.length === 0, RESEND.length);
  BREAK_REL = false;
  finished = true;
})().catch(function (e) { fails++; print('  FAIL threw: ' + (e && e.stack || e)); });
settle();
if (!finished) { fails++; print('  FAIL the run did not finish'); }
print('');
print(fails ? (fails + ' of ' + ran + ' CHECKS FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error(fails + ' failed');
