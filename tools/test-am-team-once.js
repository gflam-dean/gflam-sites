/* THE TEAM IS READ ONCE PER SWEEP, NEVER ACROSS SWEEPS (Tue 15 row new-02; review S2 of process-ready-5c, 4 Dec 2026).

   The voice (vpaProspectVoice -> vpaAmSenderForVenue -> vpaAmVenueChoice) used to read the whole HQ team (logins + sending
   names, 4 fetches with vpaSelectAll's closing empty page) and the venue's choice (2 fetches) on EVERY email it signed. In a
   sweep that sends 30 emails that is the same team read 30 times. (This Worker is on Workers Paid: 10,000 subrequests per
   invocation, INBOX 696 and 702; the 1,000 figure is the Free / Bundled limit only, so a sweep is nowhere near it and the
   per-sweep memo below is hygiene: fewer reads of the same rows, not a fix for a limit.) Now:
     - the team is read ONCE per sweep (vpaAmSweepEnv / vpaAmTeamOnce), the choice still once per venue, in ONE fetch
       (vp_account_managers is keyed by venue_id, so one id = at most one row: vpaAmChoiceRowsOne);
     - the emails are IDENTICAL to reading the team every time (manager Harry / Kayla / Dean / none / left / a failed read);
     - a failed team read is NOT kept: the next send tries again, at most 3 reads a sweep;
     - nothing survives the sweep: a manager who leaves between two sweeps is honoured by the second.

   Runs the REAL billing Worker (tools/rig-billing-worker.js) and its REAL sweeps (vpaTrialEndNoteSweep, vpaProspectReminderSweep)
   on a fake clock and a fake database. "Before" is the same Worker with vpaAmSweepEnv made a pass-through (no memo): exactly what
   every send did before this row. Nothing is sent anywhere.

   Run from the repo root:  jsc tools/test-am-team-once.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
var __rnd = 7;

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };

load('tools/rig-billing-worker.js');
MIG175 = false;
vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: {
  digest: function (alg, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (fmt, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (alg, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; } };
if (typeof atob === 'undefined') { var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; atob = function (s) { s = s.replace(/=+$/, ''); var o = '', bits = 0, acc = 0; for (var i = 0; i < s.length; i++) { var v = B64.indexOf(s[i]); if (v < 0) throw new Error('bad base64'); acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((acc >> bits) & 255); } } return o; }; }
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; this.abort = function () {}; }; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }

var AUTH = [];
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
/* THE SUBREQUEST COUNTER: every fetch the Worker makes, by table for the database. */
var READS = {}, FETCHES = 0;
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  FETCHES++;
  var mt = /\/rest\/v1\/([a-zA-Z_]+)/.exec(u); if (mt && method === 'GET') READS[mt[1]] = (READS[mt[1]] || 0) + 1;
  if (/api\.resend\.com\/emails\/[^/]+\/cancel$/.test(u)) return RS(200, { object: 'email', id: 'x' });
  if (u.indexOf('api.resend.com/emails') !== -1 && method === 'POST') { sent.push(JSON.parse(opts.body)); return RS(200, { id: 're_' + sent.length }); }
  if (u.indexOf('/auth/v1/admin/users') !== -1) {
    var one = /\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(u);
    if (method === 'POST') { var b = JSON.parse(opts.body); var nu = { id: newId(), email: b.email || '', phone: b.phone ? b.phone.replace('+', '') : '' }; AUTH.push(nu); return RS(200, nu); }
    if (one) { var hit = AUTH.filter(function (x) { return x.id === one[1]; })[0]; return hit ? RS(200, hit) : RS(404, {}); }
    return RS(200, { users: AUTH });
  }
  return rigFetch(url, opts);
};
function resetCount() { READS = {}; FETCHES = 0; }
function U(nn) { return '53000000-0000-4000-8000-' + ('000000000000' + nn).slice(-12); }
var ADMIN = U(9), HARRY = U(701), KAYLA = U(702);
ENV.CARD_LINK_SECRET = 'card-link-secret-for-tests-only-0123456789';
var DAY = 86400000;
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }
function withClock(ms, fn) { var real = Date.now; Date.now = function () { return ms; }; return Promise.resolve().then(fn).then(function (r) { Date.now = real; return r; }, function (e) { Date.now = real; throw e; }); }

/* The world: the HQ logins (Dean is the owner), two sending names (Harry, Kayla), and n prospects set up by Kayla's mailbox. */
var REAL_SWEEP_ENV = vpaAmSweepEnv, REAL_ONE = vpaAmChoiceRowsOne;
var MEMO_KEY = '__vpaAmSweep';   // the Worker's VPA_AM_SWEEP_KEY (a const there; pinned in section 5)
/* BEFORE, exactly: no memo (every send reads the team) and the one venue's choice read through vpaSelectAll (2 fetches with a row). */
function beforeMode(on) {
  vpaAmSweepEnv = on ? function (e) { return e; } : REAL_SWEEP_ENV;
  vpaAmChoiceRowsOne = on ? function (env, query) { return vpaSelectAll(env, 'vp_account_managers', query); } : REAL_ONE;
}
function world() {
  DB = {}; sent.length = 0; stripeCalls.length = 0; FAIL = {}; AUTH = []; uid = 0; __rnd = 7;
  ENV.FOUNDING_CODES = 'OFFER-NOV-2026'; ENV.VPB_SELF_RESTART = '1'; ENV.TRIAL_END_NOTE = 'on';
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }, { auth_user_id: U(8), label: 'Accounts', role: 'accounts' }];
  DB.vp_hq_team_names = [
    { id: HARRY, kind: 'sender', display_name: 'Harry Finch', mailboxes: ['harry@venueplayhq.com.au'], active: true, created_at: '2026-12-01T00:00:00Z', created_label: 'Dean' },
    { id: KAYLA, kind: 'sender', display_name: 'Kayla Prentice', mailboxes: ['kayla@venueplayhq.com.au'], active: true, created_at: '2026-12-01T00:00:01Z', created_label: 'Dean' }];
  DB.vp_account_managers = []; DB.vp_onboarding_stops = []; DB.vp_unsubscribes = [];
  DB.vp_venues = []; DB.venueplay_founding = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_venue_settings = [];
  DB.vp_signin_links = []; DB.vp_prospect_welcomes = []; DB.vp_prospects = [];
}
/* One prospect, as the database holds it: venue, founding row (no card), prospect row, and the prospect_set_up audit row
   that says Kayla set it up (the voice's fallback when no manager counts). kind 'note' = cancelled part way, month ends 10 Dec
   (the trial-end note is due Fri 4 Dec 9am Sydney); kind 'rem' = signed in Fri 6 Nov, day 3 reminder due Mon 9 Nov. */
var N = 0;
function prospect(kind) {
  N++;
  var vid = newId(), fid = newId();
  DB.vp_venues.push({ id: vid, name: 'Team Once Hotel ' + N, status: 'active', suspended_reason: null, closed_at: null, group_id: null, founding_id: fid, au_state: 'NSW', postcode: '2065' });
  DB.venueplay_founding.push({ id: fid, status: 'pending', stripe_subscription_id: null, bill_by_invoice: false, contact_email: 'sam' + N + '@teamonce.example', contact_name: 'Sam' });
  var p = { venue_id: vid, founding_id: fid, email: 'sam' + N + '@teamonce.example', contact_name: 'Sam', phone: null, source: 'hq', no_contact: false,
    first_signin_at: null, free_month_ends_at: null, card_choice: null, card_choice_at: null, paused_at: null, cancelled_at: null, offer_rate: null, reminders_sent: [],
    created_at: new Date(bne(2026, 11, 2, 9, 0)).toISOString() };
  if (kind === 'note') { p.first_signin_at = new Date(bne(2026, 11, 9, 23, 25)).toISOString(); p.free_month_ends_at = '2026-12-10T13:59:59Z'; p.cancelled_at = '2026-11-11T01:42:00Z'; }
  else { p.first_signin_at = new Date(bne(2026, 11, 6, 10, 0)).toISOString(); p.free_month_ends_at = new Date(vpaFreeMonthEnd(bne(2026, 11, 6, 10, 0))).toISOString(); }
  DB.vp_prospects.push(p);
  DB.vp_admin_audit.push({ id: newId(), actor_admin: null, actor_label: 'autopilot', action: 'prospect_set_up', target: 'venue:' + vid,
    detail: { sender_name: 'Kayla Prentice', sender_email: 'kayla@venueplay.com.au' }, created_at: '2026-11-02T00:00:00Z' });
  return vid;
}
function manage(vid, who) {
  DB.vp_account_managers = DB.vp_account_managers.filter(function (x) { return x.venue_id !== vid; });
  if (!who) return;
  DB.vp_account_managers.push({ venue_id: vid, manager_kind: who === ADMIN ? 'admin' : 'sender', manager_id: who, changed_label: 'Dean', changed_at: '2026-12-02T00:00:00Z' });
}
var SYD_FRI_9AM = Date.parse('2026-12-03T22:00:00Z');   // Fri 4 Dec 9am Sydney: the note is due
var DAY3 = bne(2026, 11, 9, 10, 0);                     // Mon 9 Nov 10am Brisbane (11am Sydney): day 3 reminder due
var mail = function () { return sent.filter(function (m) { return !/^venueplay · /.test(m.subject || ''); }); };
var PLAIN = 'venueplay <hello@send.venueplay.com.au>';
var at = function (f) { return f ? f + ' at venueplay <hello@send.venueplay.com.au>' : PLAIN; };
var signoff = function (m) { var h = String(m.html || ''); var i = h.lastIndexOf('Cheers,'); return i === -1 ? '' : h.slice(i, i + 60); };

/* One sweep over a fresh world of n venues, each managed by `who` (or set up by `setup` per case). mode 'before' = no memo. */
async function run(sweep, n, who, mode, failTeam, between) {
  world(); N = 0;
  var kind = sweep === 'note' ? 'note' : 'rem', ids = [];
  for (var i = 0; i < n; i++) { var v = prospect(kind); manage(v, who === 'left' ? HARRY : who); ids.push(v); }
  if (who === 'left') DB.vp_hq_team_names[0].active = false;
  if (failTeam) FAIL['vp_platform_admins:GET'] = failTeam;
  beforeMode(mode === 'before');
  resetCount();
  var t = sweep === 'note' ? SYD_FRI_9AM : DAY3;
  var out = await withClock(t, function () { return sweep === 'note' ? vpaTrialEndNoteSweep(ENV, t) : vpaProspectReminderSweep(ENV, t); });
  beforeMode(false);
  return { out: out, mail: mail().map(function (m) { return JSON.stringify({ to: m.to, from: m.from, subject: m.subject, html: m.html, text: m.text, reply_to: m.reply_to }); }),
    froms: mail().map(function (m) { return m.from; }), signs: mail().map(signoff), reads: JSON.parse(JSON.stringify(READS)), fetches: FETCHES, ids: ids };
}

(async function () {
  section('1. The subrequest counter: 3 sends in one sweep read the team ONCE; the choice once per venue, in one fetch');
  var nb = await run('note', 3, HARRY, 'before'), na = await run('note', 3, HARRY, 'after');
  check('the cancelled-month note sweep sends 3 notes both ways (the counter counts a real sweep)', nb.mail.length === 3 && na.mail.length === 3, [nb.mail.length, na.mail.length]);
  check('BEFORE (the team per send): 3 sends read the HQ logins 6 times and the sending names 6 times (2 pages each, every send)',
    nb.reads.vp_platform_admins === 6 && nb.reads.vp_hq_team_names === 6, nb.reads);
  check('AFTER: the HQ logins read twice and the sending names twice for the WHOLE sweep (one read, its 2 pages)',
    na.reads.vp_platform_admins === 2 && na.reads.vp_hq_team_names === 2, na.reads);
  check('the venue\'s choice is still read once per send (it is per venue): 3 reads, one fetch each (before: 6, a closing empty page each)',
    na.reads.vp_account_managers === 3 && nb.reads.vp_account_managers === 6, [na.reads.vp_account_managers, nb.reads.vp_account_managers]);
  check('every other read is unchanged, table by table (only the three manager tables move)',
    Object.keys(nb.reads).every(function (k) { return /^vp_(platform_admins|hq_team_names|account_managers)$/.test(k) || nb.reads[k] === na.reads[k]; }) &&
    Object.keys(na.reads).every(function (k) { return k in nb.reads; }), [nb.reads, na.reads]);
  check('3 sends: ' + (nb.fetches - na.fetches) + ' fewer subrequests in all (before ' + nb.fetches + ', after ' + na.fetches + '; 3 x 6 - (4 + 3) = 11)', nb.fetches - na.fetches === 11, [nb.fetches, na.fetches]);
  var rb = await run('rem', 3, KAYLA, 'before'), ra = await run('rem', 3, KAYLA, 'after');
  check('the card reminder sweep (day 3): 3 reminders both ways', rb.mail.length === 3 && ra.mail.length === 3, [rb.mail.length, ra.mail.length, ra.out]);
  check('...and the team is read once for the sweep there too (before 6 + 6, after 2 + 2), the choice 3 times in one fetch each',
    rb.reads.vp_platform_admins === 6 && rb.reads.vp_hq_team_names === 6 && ra.reads.vp_platform_admins === 2 && ra.reads.vp_hq_team_names === 2 && ra.reads.vp_account_managers === 3,
    [rb.reads, ra.reads]);
  var n5 = await run('rem', 5, null, 'after');
  check('no manager on any venue: 5 sends, the team still read once (2 + 2), the choice 5 times (an empty answer is one fetch, as before)',
    n5.mail.length === 5 && n5.reads.vp_platform_admins === 2 && n5.reads.vp_hq_team_names === 2 && n5.reads.vp_account_managers === 5, n5.reads);
  var z = await run('rem', 0, null, 'after');
  check('a sweep that sends nothing reads no team at all (the read happens only on a send)', !z.reads.vp_platform_admins && !z.reads.vp_hq_team_names && !z.reads.vp_account_managers, z.reads);

  section('2. The SAME emails, byte for byte (From, subject, words, sign-off), before and after, across 3 sends per case');
  var CASES = [['Harry', HARRY, 'Harry'], ['Kayla', KAYLA, 'Kayla'], ['Dean', ADMIN, null], ['none (not set)', null, 'Kayla'], ['left the team (Harry switched off)', 'left', 'Kayla']];
  for (var ci = 0; ci < CASES.length; ci++) {
    for (var sw = 0; sw < 2; sw++) {
      var sweep = sw ? 'rem' : 'note', b = await run(sweep, 3, CASES[ci][1], 'before'), a = await run(sweep, 3, CASES[ci][1], 'after'), want = CASES[ci][2];
      check('manager ' + CASES[ci][0] + ', ' + (sw ? 'card reminders' : 'cancelled-month notes') + ': 3 emails, identical to before, all From "' + at(want) + '"' + (want === null ? ' (never Dean)' : ''),
        a.mail.length === 3 && JSON.stringify(a.mail) === JSON.stringify(b.mail) && a.froms.every(function (f) { return f === at(want) && !/Dean/.test(f); }), [a.froms, b.froms]);
    }
  }
  var dn = await run('note', 3, ADMIN, 'after');
  check('Dean as manager: signed "the venueplay team", no Dean and no Kayla in the sign-off', dn.signs.length === 3 && dn.signs.every(function (s) { return s.indexOf('the venueplay team') !== -1 && !/Dean|Kayla/.test(s); }), dn.signs);

  section('3. A failed team read is NOT kept: the next send tries again (at most 3 reads a sweep), the emails as before');
  var f1b = await run('note', 3, HARRY, 'before', 1), f1a = await run('note', 3, HARRY, 'after', 1);
  check('the team cannot be read for the FIRST send only: that note goes plain "venueplay" (main 1174: never the setup\'s sender), the next two from Harry, exactly as before',
    JSON.stringify(f1a.mail) === JSON.stringify(f1b.mail) && f1a.froms.join('|') === [PLAIN, at('Harry'), at('Harry')].join('|'), [f1a.froms, f1b.froms]);
  check('...one failed fetch, then ONE good team read (2 pages) kept for the third send: 3 HQ-login fetches in all (before: 5)',
    f1a.reads.vp_platform_admins === 3 && f1b.reads.vp_platform_admins === 5, [f1a.reads.vp_platform_admins, f1b.reads.vp_platform_admins]);
  var f2b = await run('rem', 3, HARRY, 'before', 2), f2a = await run('rem', 3, HARRY, 'after', 2);
  check('two failed reads in a row, then good: plain, plain, Harry: identical to before', JSON.stringify(f2a.mail) === JSON.stringify(f2b.mail) && f2a.froms.join('|') === [PLAIN, PLAIN, at('Harry')].join('|'), [f2a.froms, f2b.froms]);
  var fxb = await run('note', 5, HARRY, 'before', 99), fxa = await run('note', 5, HARRY, 'after', 99);
  check('the team cannot be read at all: all 5 notes plain "venueplay", identical to before (main 1174: never the setup\'s sender, never Dean, never blank)',
    fxa.mail.length === 5 && JSON.stringify(fxa.mail) === JSON.stringify(fxb.mail) && fxa.froms.every(function (f) { return f === PLAIN; }), [fxa.froms, fxb.froms]);
  check('...and the reads are bounded: 3 tries for the sweep (before: one per send, 5)', fxa.reads.vp_platform_admins === 3 && fxb.reads.vp_platform_admins === 5, [fxa.reads.vp_platform_admins, fxb.reads.vp_platform_admins]);
  FAIL = {}; world(); N = 0; var fv = []; for (var q = 0; q < 3; q++) { fv.push(prospect('note')); manage(fv[q], HARRY); }
  FAIL['vp_hq_team_names:GET'] = 1; resetCount();
  await withClock(SYD_FRI_9AM, function () { return vpaTrialEndNoteSweep(ENV, SYD_FRI_9AM); });
  check('a blip on the SENDING NAMES (not the logins) is not kept either: plain for the first, then Harry, Harry',
    mail().map(function (m) { return m.from; }).join('|') === [PLAIN, at('Harry'), at('Harry')].join('|'), mail().map(function (m) { return m.from; }));

  section('4. Nothing survives a sweep: a manager who leaves between two sweeps is honoured by the second');
  world(); N = 0;
  var s1 = [prospect('note'), prospect('note')], s2 = [prospect('note'), prospect('note')];
  s1.concat(s2).forEach(function (v) { manage(v, HARRY); });
  var lateRow = function (v) { var p = DB.vp_prospects.filter(function (x) { return x.venue_id === v; })[0]; p.free_month_ends_at = '2026-12-17T13:59:59Z'; };   // the second pair's note is due a week later
  s2.forEach(lateRow);
  await withClock(SYD_FRI_9AM, function () { return vpaTrialEndNoteSweep(ENV, SYD_FRI_9AM); });
  var first = mail().map(function (m) { return m.from; });
  DB.vp_hq_team_names[0].active = false;   // Harry leaves the team between the sweeps
  sent.length = 0; resetCount();
  var NEXT = SYD_FRI_9AM + 7 * DAY;
  await withClock(NEXT, function () { return vpaTrialEndNoteSweep(ENV, NEXT); });
  var second = mail().map(function (m) { return m.from; });
  check('sweep 1 (Harry on the team): 2 notes from Harry', first.length === 2 && first.every(function (f) { return f === at('Harry'); }), first);
  check('sweep 2, after Harry left: 2 notes from the setup\'s sender (Kayla), NOT Harry: the second sweep read the team afresh',
    second.length === 2 && second.every(function (f) { return f === at('Kayla'); }), second);
  check('...and it did read it (2 + 2 fetches), it did not reuse the first sweep\'s', READS.vp_platform_admins === 2 && READS.vp_hq_team_names === 2, READS);
  check('the Worker\'s own env never carries the memo (a reused isolate cannot sign with yesterday\'s team)', !Object.prototype.hasOwnProperty.call(ENV, MEMO_KEY) && !ENV[MEMO_KEY], Object.keys(ENV));
  var e1 = vpaAmSweepEnv(ENV), e2 = vpaAmSweepEnv(ENV);
  check('two sweeps get two different memos; one sweep wrapped again shares its own', e1 !== e2 && e1[MEMO_KEY] !== e2[MEMO_KEY] && vpaAmSweepEnv(e1) === e1, null);
  check('a wrapped env still reads every Worker setting (SUPABASE_URL, RESEND_API_KEY) and lists no extra key', e1.SUPABASE_URL === ENV.SUPABASE_URL && e1.RESEND_API_KEY === ENV.RESEND_API_KEY && Object.keys(e1).indexOf(MEMO_KEY) === -1, null);

  section('5. Outside a sweep (HQ, a single send) the team is read every time, as before; the choice for one venue is one fetch');
  world(); N = 0; var hv = prospect('rem'); manage(hv, HARRY); resetCount();
  var v1 = await vpaProspectVoice(ENV, hv), v2 = await vpaProspectVoice(ENV, hv);
  check('two single sends outside a sweep: Harry both times, the team read for each (4 + 4 fetches), not memoised', v1.from === at('Harry') && v2.from === at('Harry') &&
    READS.vp_platform_admins === 4 && READS.vp_hq_team_names === 4, [v1, READS]);
  check('...and the one venue\'s choice is one fetch each (2, was 4)', READS.vp_account_managers === 2, READS.vp_account_managers);
  FAIL['vp_account_managers:GET'] = 1;
  var vb = await vpaProspectVoice(ENV, hv);
  check('a failed choice read (one fetch now) is plain "venueplay" with no name (main 1174: never the setup\'s sender, never a guess)', vb.from === PLAIN && vb.name === null && vb.amUnread === true, vb);
  var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var ONE = /async function vpaAmChoiceRowsOne\(env, query\) \{[\s\S]*?\n\}/.exec(WSRC)[0];
  check('the one-fetch read fails CLOSED with vpaSelectAll\'s message shape (vpaAmMissing still tells a missing table from a blip)',
    /if \(!res\.ok\)[\s\S]*throw new Error\('read vp_account_managers page 0 at offset 0: ' \+ res\.status/.test(ONE) && /!Array\.isArray\(rows\)\) throw/.test(ONE) &&
    vpaAmMissing(new Error('read vp_account_managers page 0 at offset 0: 404 {"code":"PGRST205"}')) && !vpaAmMissing(new Error('read vp_account_managers page 0 at offset 0: 503 upstream blip')), ONE.length);
  check('it is used ONLY for exactly one venue id (vp_account_managers is keyed by venue_id: migration 248 says so)',
    /venueIds && venueIds\.length === 1\) \? await vpaAmChoiceRowsOne/.test(WSRC) && /const VPA_AM_SWEEP_KEY = '__vpaAmSweep';/.test(WSRC) && /venue_id\s+uuid primary key/.test(readFile('venueplay-backend/supabase/venueplay-248-account-managers.sql')), null);
  var big = []; for (var bi = 0; bi < 3; bi++) { var bv = prospect('rem'); manage(bv, KAYLA); big.push({ venue_id: bv }); }
  resetCount(); await vpaAmAttach(ENV, big);
  check('a LIST of venues (the Prospects page) still pages through vpaSelectAll (closing empty page), every row filled', READS.vp_account_managers === 2 &&
    big.every(function (r) { return r.account_manager && r.account_manager.first_name === 'Kayla'; }), [READS, big]);

  section('6. Row 733: ONE team read for the whole hourly run (the cancelled-month notes AND the card reminders), and a failed read');
  /* The hourly run = vpaProspectReminderSweep, which runs the note sweep first. Fri 4 Dec 11am Sydney: a cancelled prospect's note is
     due (month ends 10 Dec) and a prospect who signed in Tue 1 Dec 10am Brisbane is on day 3. "Separate" = the code before row 733:
     the note sweep called without the run's memo (its own), exactly what vpaTrialEndNoteSweep(env, nowMs) did. */
  var RUN_AT = Date.parse('2026-12-04T00:00:00Z'), REAL_NOTE = vpaTrialEndNoteSweep;
  function separate(on) { vpaTrialEndNoteSweep = on ? function (e, n) { return REAL_NOTE(e, n); } : REAL_NOTE; }
  async function hourly(who, mode, failTeam, throwTeam, each) {
    world(); N = 0; var ids = []; each = each || 2;
    for (var i = 0; i < each; i++) { var nv = prospect('note'); manage(nv, who); ids.push(nv); }
    for (var j = 0; j < each; j++) { var rv = prospect('rem'); manage(rv, who); ids.push(rv);
      var pr = DB.vp_prospects.filter(function (x) { return x.venue_id === rv; })[0];
      pr.first_signin_at = new Date(bne(2026, 12, 1, 10, 0)).toISOString(); pr.free_month_ends_at = new Date(vpaFreeMonthEnd(bne(2026, 12, 1, 10, 0))).toISOString(); }
    if (failTeam) FAIL['vp_platform_admins:GET'] = failTeam;
    separate(mode === 'separate'); beforeMode(mode === 'before');
    var thrown = 0, realF = globalThis.fetch;
    if (throwTeam) globalThis.fetch = function (u, o) { if (/\/rest\/v1\/vp_platform_admins/.test(String(u)) && thrown < throwTeam) { thrown++; FETCHES++; return Promise.reject(new Error('network lost')); } return realF(u, o); };
    resetCount(); var out, crashed = null;
    try { out = await withClock(RUN_AT, function () { return vpaProspectReminderSweep(ENV, RUN_AT); }); } catch (e) { crashed = String(e); }
    globalThis.fetch = realF; separate(false); beforeMode(false);
    var ms = mail();
    return { out: out, crashed: crashed, thrown: thrown, n: ms.length, froms: ms.map(function (m) { return m.from; }), signs: ms.map(signoff),
      mail: ms.map(function (m) { return JSON.stringify({ to: m.to, from: m.from, subject: m.subject, html: m.html, text: m.text, reply_to: m.reply_to }); }),
      raw: ms, reads: JSON.parse(JSON.stringify(READS)), fetches: FETCHES };
  }
  /* One person on an email: the From's first name is the sign-off's, or the From is plain and the sign-off names no person. Never Dean. */
  function onePerson(r) {
    return r.froms.every(function (f, i) { var s = r.signs[i] || '', m = /^([A-Za-z][A-Za-z'-]*) at venueplay /.exec(f);
      if (/Dean|Tindale/i.test(f + s) || !f || !s) return false;
      return m ? s.indexOf(m[1]) !== -1 : (f === PLAIN && /the venueplay team/.test(s) && !/Harry|Kayla/.test(s)); });
  }
  var hs = await hourly(HARRY, 'separate'), ha = await hourly(HARRY, 'after');
  check('the hourly run sends 2 cancelled-month notes AND 2 day-3 card reminders (the counter counts both sweeps of one run)',
    ha.n === 4 && hs.n === 4 && ha.out && ha.out.end_note && ha.out.end_note.sent.length === 2, [ha.n, hs.n, ha.out && ha.out.end_note, ha.crashed]);
  check('BEFORE row 733 (a memo per sweep): the run read the team twice (logins 4, sending names 4)',
    hs.reads.vp_platform_admins === 4 && hs.reads.vp_hq_team_names === 4, hs.reads);
  check('AFTER: ONE team read for the whole run (logins 2, sending names 2: one read, its 2 pages), the choice still once per venue (4)',
    ha.reads.vp_platform_admins === 2 && ha.reads.vp_hq_team_names === 2 && ha.reads.vp_account_managers === 4, ha.reads);
  check('...4 fewer subrequests a run (before ' + hs.fetches + ', after ' + ha.fetches + '), every other table read the same',
    hs.fetches - ha.fetches === 4 && Object.keys(hs.reads).every(function (k) { return /^vp_(platform_admins|hq_team_names)$/.test(k) || hs.reads[k] === ha.reads[k]; }), [hs.reads, ha.reads]);
  check('...and the 4 emails are byte-identical to before, all From "Harry at venueplay", signed Harry', JSON.stringify(ha.mail) === JSON.stringify(hs.mail) &&
    ha.froms.every(function (f) { return f === at('Harry'); }) && onePerson(ha), [ha.froms, ha.signs]);
  var hd = await hourly(ADMIN, 'after');
  check('Dean as manager, the whole run: 4 emails From plain "venueplay", signed "the venueplay team", never Dean', hd.n === 4 &&
    hd.froms.every(function (f) { return f === PLAIN; }) && onePerson(hd), [hd.froms, hd.signs]);
  check('the Worker\'s own env carries no memo after a run (the next hour reads the team afresh)', !Object.prototype.hasOwnProperty.call(ENV, MEMO_KEY) && !ENV[MEMO_KEY], null);
  check('the run makes its memo ONCE, before the note sweep, and hands it in; the note sweep reuses a memo it is given (else its own)',
    /const amEnv = \(typeof vpaAmSweepEnv === 'function'\) \? vpaAmSweepEnv\(env\) : env;\n  out\.end_note = await vpaTrialEndNoteSweep\(env, nowMs, amEnv\)/.test(WSRC.replace(/\n *\/\*[\s\S]*?\*\/(?=\n)/g, '')) &&
    /vpaAmSweepEnv\(amShared \|\| env\)/.test(WSRC) && (WSRC.match(/\? vpaAmSweepEnv\(env\) : env/g) || []).length === 1, null);

  /* A FAILED READ (row 733 S1 side; main 1174, 7 Dec 2026): plain "venueplay" signed "the venueplay team" (no person; was the setup's
     sender, 5c's fallback); never Dean, never blank, no crash; and the notes' failures do not use up the reminders' own tries. */
  var xs = await hourly(HARRY, 'separate', 99, 0, 4), xa = await hourly(HARRY, 'after', 99, 0, 4);
  check('the team cannot be read all run: all 8 emails still go, identical to before, From plain "venueplay" signed "the venueplay team": nobody named, never Dean, never blank',
    xa.n === 8 && !xa.crashed && JSON.stringify(xa.mail) === JSON.stringify(xs.mail) && xa.froms.every(function (f) { return f === PLAIN; }) && onePerson(xa), [xa.froms, xa.signs, xa.crashed]);
  check('...the reads stay bounded: 3 tries for the notes + 3 for the reminders, as before (the notes\' failures are not held against the reminders)',
    xa.reads.vp_platform_admins === xs.reads.vp_platform_admins && xa.reads.vp_platform_admins === 6, [xa.reads.vp_platform_admins, xs.reads.vp_platform_admins]);
  var ys = await hourly(HARRY, 'separate', 1), ya = await hourly(HARRY, 'after', 1);
  check('a blip on the first note, then the team reads: plain, then Harry for the other note AND both reminders; identical to before',
    ya.froms.join('|') === [PLAIN, at('Harry'), at('Harry'), at('Harry')].join('|') && JSON.stringify(ya.mail) === JSON.stringify(ys.mail) && onePerson(ya), [ya.froms, ys.froms]);
  check('...and the notes\' good read is the reminders\' too: 3 login fetches in the run (1 blip + 1 read of 2 pages; before 5: the reminders read again)',
    ya.reads.vp_platform_admins === 3 && ys.reads.vp_platform_admins === 5, [ya.reads.vp_platform_admins, ys.reads.vp_platform_admins]);
  var ts = await hourly(HARRY, 'separate', 0, 99, 4), ta = await hourly(HARRY, 'after', 0, 99, 4);
  check('the team read THROWS (network lost, not a 503) all run: no crash, all 8 emails go, plain and signed the team, identical to before',
    !ta.crashed && ta.n === 8 && ta.thrown > 0 && JSON.stringify(ta.mail) === JSON.stringify(ts.mail) && onePerson(ta) && ta.froms.every(function (f) { return f === PLAIN; }), [ta.froms, ta.crashed, ta.thrown]);
  check('...and the throws are bounded the same way (3 + 3 tries in the run)', ta.thrown === 6 && ts.thrown === 6, [ta.thrown, ts.thrown]);
  var fd = await hourly(ADMIN, 'after', 99);
  check('Dean is the manager but the team cannot be read: plain "venueplay", signed "the venueplay team", NEVER Dean (and not Kayla)',
    fd.n === 4 && fd.froms.every(function (f) { return f === PLAIN; }) && onePerson(fd), [fd.froms, fd.signs]);


  section('7. Main 1174 (row 733\'s question, 7 Dec 2026): a failed team read = plain "venueplay", signed "the venueplay team", on every email the Worker writes itself');
  /* The card reminders and the cancelled-month notes (the hourly run), HQ's "Send them a new sign-in link" and the HQ Resend welcome.
     OLD = the Worker before this change, rebuilt from the real source by putting back the three lines it changed (each must match once);
     NEW = the Worker as it is. A GOOD read: OLD and NEW send the same bytes. A FAILED read (503 / thrown / a blip): NEW is plain. */
  var VOICE_SRC = (/async function vpaProspectVoice\(env, venueId\) \{[\s\S]*?\n\}/.exec(WSRC) || [''])[0];
  var RESEND_SRC = (/async function vpaResendProspectWelcome\(env, actor, venue, f, which, b, json\) \{[\s\S]*?\n\}/.exec(WSRC) || [''])[0];
  var NEW_LINE = /\n    \/\* Main 1174 \(row 733's question, 7 Dec 2026\)[^\n]*\n[^\n]*\n    if \(am\.unread\) return plain;/;
  var NEW_RET = "    return { from: from, name: from.split(' at venueplay')[0] };";
  var NEW_IF = /  if \(!am\.set && !am\.unread\) \{[^\n]*/;
  var OLD_VOICE_SRC = VOICE_SRC.replace(NEW_LINE, '\n    const named = (o) => (am.unread ? Object.assign(o, { amUnread: true }) : o);')
    .replace(NEW_RET, "    return named({ from: from, name: from.split(' at venueplay')[0] });");
  var OLD_RESEND_SRC = RESEND_SRC.replace(NEW_IF, '  if (!am.set) {');
  check('OLD is rebuilt from the real source: each changed line found exactly once and put back (voice 2, resend 1)',
    VOICE_SRC.length > 1500 && RESEND_SRC.length > 3000 && (VOICE_SRC.match(NEW_LINE) || []).length === 1 && VOICE_SRC.split(NEW_RET).length === 2 &&
    (RESEND_SRC.match(NEW_IF) || []).length === 1 && OLD_VOICE_SRC !== VOICE_SRC && OLD_RESEND_SRC !== RESEND_SRC &&
    OLD_VOICE_SRC.indexOf('am.unread) return plain') === -1 && OLD_RESEND_SRC.indexOf('!am.unread') === -1, [VOICE_SRC.length, RESEND_SRC.length]);
  var NEW_VOICE = vpaProspectVoice, NEW_RESEND = vpaResendProspectWelcome;
  /* The Worker's top-level consts live in the rig's eval scope, not on the global object, so OLD is built with every const it names
     (and the consts those name) copied from the real source, one line each. */
  function withConsts(src) {
    var have = {}, lines = [], todo = [src];
    while (todo.length) { var t = todo.shift(), ids = t.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) || [];
      ids.forEach(function (id) { if (have[id]) return; have[id] = 1; var m = new RegExp('^const ' + id + ' = [^\\n]*;[^\\n]*$', 'm').exec(WSRC); if (m) { lines.unshift(m[0]); todo.push(m[0]); } }); }
    return '(function () {\n' + lines.join('\n') + '\nreturn (' + src + ');\n})()';
  }
  var OLD_VOICE = (0, eval)(withConsts(OLD_VOICE_SRC)), OLD_RESEND = (0, eval)(withConsts(OLD_RESEND_SRC));
  function oldMode(on) { vpaProspectVoice = on ? OLD_VOICE : NEW_VOICE; vpaResendProspectWelcome = on ? OLD_RESEND : NEW_RESEND; }
  var ACTOR = { actorId: ADMIN, label: 'Dean', role: 'owner' };
  /* The two single sends (no sweep: each reads the team itself): HQ's sign-in link email, then HQ's Resend welcome, to one prospect
     set up by Kayla with its own login. fail: '503' (every team read), 'throw' (network lost), 'blip' (the first read only), 'choice'. */
  async function singles(who, mode, fail) {
    world(); N = 0;
    var v = prospect('rem'); manage(v, who === 'left' ? HARRY : who);
    if (who === 'left') DB.vp_hq_team_names[0].active = false;
    var lid = newId(); AUTH.push({ id: lid, email: 'sam1@teamonce.example', phone: '', user_metadata: { full_name: 'Sam Jones' } });
    DB.vp_venue_staff.push({ venue_id: v, auth_user_id: lid, role: 'owner' });
    if (fail === '503') FAIL['vp_platform_admins:GET'] = 99;
    if (fail === 'blip') FAIL['vp_platform_admins:GET'] = 1;
    if (fail === 'choice') FAIL['vp_account_managers:GET'] = 99;
    var thrown = 0, realF = globalThis.fetch;
    if (fail === 'throw') globalThis.fetch = function (u, o) { if (/\/rest\/v1\/vp_platform_admins/.test(String(u))) { thrown++; return Promise.reject(new Error('network lost')); } return realF(u, o); };
    oldMode(mode === 'old');
    var res = {}, crashed = null;
    try {
      await withClock(RUN_AT, async function () {
        res.link = await vpaSendSigninLink(ENV, lid, v, { hq: true });
        var venue = DB.vp_venues.filter(function (x) { return x.id === v; })[0], f = DB.venueplay_founding.filter(function (x) { return x.id === venue.founding_id; })[0];
        var which = await vpaResendWhich(ENV, venue, f);
        res.kind = which.kind;
        res.welcome = await vpaResendProspectWelcome(ENV, ACTOR, venue, f, which, {}, J);
      });
    } catch (e) { crashed = String(e); }
    globalThis.fetch = realF; oldMode(false); FAIL = {};
    var ms = mail();
    return { res: res, crashed: crashed, thrown: thrown, n: ms.length, froms: ms.map(function (m) { return m.from; }), signs: ms.map(signoff), subjects: ms.map(function (m) { return m.subject; }),
      raw: ms, mail: ms.map(function (m) { return JSON.stringify({ to: m.to, from: m.from, subject: m.subject, html: m.html, text: m.text, reply_to: m.reply_to }); }) };
  }
  async function hourlyOld(who, mode, failTeam, throwTeam) { oldMode(mode === 'old'); try { return await hourly(who, 'after', failTeam, throwTeam); } finally { oldMode(false); } }
  var TEAM_SIGN = 'Cheers,<br>the venueplay team';
  var isPlainTeam = function (r) { return r.froms.every(function (f) { return f === PLAIN; }) && r.signs.every(function (x) { return x.indexOf(TEAM_SIGN) === 0 && !/Harry|Kayla|Dean|Tindale/.test(x); }); };
  /* OLD vs NEW on a failed read: the ONLY bytes that differ are the From line and the one name line of the sign-off. */
  var onlyVoice = function (o, n) { return o.raw.length === n.raw.length && o.raw.every(function (m, i) { var w = n.raw[i];
    var oh = String(m.html || '').split('Cheers,<br>Kayla<br>the venueplay team').join(TEAM_SIGN), ot = String(m.text || '').split('Cheers,\nKayla\nthe venueplay team').join('Cheers,\nthe venueplay team');
    return m.from === at('Kayla') && w.from === PLAIN && oh === String(w.html || '') && ot === String(w.text || '') && JSON.stringify([m.to, m.subject, m.reply_to]) === JSON.stringify([w.to, w.subject, w.reply_to]) && oh !== String(m.html || ''); }); };

  // A GOOD READ: byte-identical, every manager case, all four emails
  var GOOD = [['Harry', HARRY, 'Harry'], ['Kayla', KAYLA, 'Kayla'], ['Dean', ADMIN, null], ['none (not set)', null, 'Kayla'], ['left the team', 'left', 'Kayla']];
  for (var gi = 0; gi < GOOD.length; gi++) {
    var ho = await hourlyOld(GOOD[gi][1], 'old'), hn = await hourlyOld(GOOD[gi][1], 'new');
    var so = await singles(GOOD[gi][1], 'old'), sn = await singles(GOOD[gi][1], 'new');
    check('good read, manager ' + GOOD[gi][0] + ': the 2 notes + 2 card reminders, the sign-in link and the welcome are byte-identical OLD vs NEW (full JSON), From "' + at(GOOD[gi][2]) + '"',
      ho.n === 4 && sn.n === 2 && !sn.crashed && sn.res.kind === 'prospect' && JSON.stringify(ho.mail) === JSON.stringify(hn.mail) && JSON.stringify(so.mail) === JSON.stringify(sn.mail) &&
      JSON.stringify(so.res) === JSON.stringify(sn.res) && hn.froms.concat(sn.froms).every(function (f) { return f === at(GOOD[gi][2]); }), [hn.froms, sn.froms, sn.res, sn.crashed]);
  }
  var sd = await singles(ADMIN, 'new');
  check('Dean as the manager (good read): the sign-in link and the welcome are plain "venueplay", signed "the venueplay team"; HQ is told "The venueplay team"',
    sd.n === 2 && isPlainTeam(sd) && sd.res.welcome.body.sender === 'The venueplay team', [sd.froms, sd.signs, sd.res.welcome && sd.res.welcome.body]);

  // A FAILED READ: plain, signed the team; OLD named the setup's sender
  var h5o = await hourlyOld(HARRY, 'old', 99), h5n = await hourlyOld(HARRY, 'new', 99);
  check('team read 503 all run: the 2 cancelled-month notes and 2 card reminders go plain "venueplay", signed "the venueplay team" (OLD: Kayla at venueplay, signed Kayla)',
    h5n.n === 4 && isPlainTeam(h5n) && h5o.froms.every(function (f) { return f === at('Kayla'); }), [h5n.froms, h5n.signs, h5o.froms]);
  check('...and against OLD only the From line and the sign-off\'s name line differ (every other byte of all 4 emails the same)', onlyVoice(h5o, h5n), [h5o.signs, h5n.signs]);
  var s5o = await singles(HARRY, 'old', '503'), s5n = await singles(HARRY, 'new', '503');
  check('team read 503: HQ\'s sign-in link email and the Resend welcome both go, plain "venueplay", signed "the venueplay team" (OLD: Kayla)',
    s5n.n === 2 && !s5n.crashed && s5n.res.link.ok && s5n.res.welcome.body.sent === true && isPlainTeam(s5n) && s5o.froms.every(function (f) { return f === at('Kayla'); }), [s5n.froms, s5n.signs, s5o.froms, s5n.crashed]);
  check('...only the From and the sign-off name line differ from OLD; HQ is told "The venueplay team" (OLD: "Kayla Prentice")',
    onlyVoice(s5o, s5n) && s5n.res.welcome.body.sender === 'The venueplay team' && s5o.res.welcome.body.sender === 'Kayla Prentice', [s5n.res.welcome.body.sender, s5o.res.welcome.body.sender]);
  var htn = await hourlyOld(HARRY, 'new', 0, 99), stn = await singles(HARRY, 'new', 'throw');
  check('team read THROWS (network lost): no crash, all 4 sweep emails and both single sends go plain, signed "the venueplay team"',
    !htn.crashed && htn.n === 4 && isPlainTeam(htn) && !stn.crashed && stn.n === 2 && stn.thrown > 0 && isPlainTeam(stn), [htn.froms, stn.froms, stn.crashed]);
  var hbn = await hourlyOld(HARRY, 'new', 1), sbn = await singles(HARRY, 'new', 'blip');
  check('a blip (the first team read only): that one email plain and signed the team, the next read is good and names Harry (sweep: plain, Harry x3; singles: link plain, welcome Harry)',
    hbn.froms.join('|') === [PLAIN, at('Harry'), at('Harry'), at('Harry')].join('|') && hbn.signs[0].indexOf(TEAM_SIGN) === 0 && hbn.signs[1].indexOf('Cheers,<br>Harry<br>') === 0 &&
    sbn.froms.join('|') === [PLAIN, at('Harry')].join('|') && sbn.signs[0].indexOf(TEAM_SIGN) === 0 && sbn.signs[1].indexOf('Cheers,<br>Harry<br>') === 0, [hbn.froms, sbn.froms, sbn.signs]);
  var scn = await singles(HARRY, 'new', 'choice');
  check('the venue\'s choice cannot be read (the team can): the same, plain and signed the team, both single sends', scn.n === 2 && isPlainTeam(scn), [scn.froms, scn.signs]);
  var dfn = await hourlyOld(ADMIN, 'new', 99), dsn = await singles(ADMIN, 'new', '503');
  check('Dean as the manager AND a failed read: still plain, signed "the venueplay team", never Dean, never Kayla (all 6 emails)',
    dfn.n === 4 && isPlainTeam(dfn) && dsn.n === 2 && isPlainTeam(dsn), [dfn.froms, dsn.froms]);
  check('source: the voice returns plain on a failed read BEFORE the setup\'s sender is looked up; the resend skips the original sender on a failed read',
    VOICE_SRC.indexOf('if (am.unread) return plain;') > VOICE_SRC.indexOf('vpaAmSenderForVenue(env, venueId)') && VOICE_SRC.indexOf('if (am.unread) return plain;') < VOICE_SRC.indexOf('action=eq.prospect_set_up') &&
    VOICE_SRC.indexOf('named(') === -1 && /let sender = am\.sender;\n  if \(!am\.set && !am\.unread\) \{/.test(RESEND_SRC), null);

  print(''); print(ran + ' checks, ' + bad + ' failed');
  /* 5 Dec 2026: "N checks, 0 failed" is not a line the ONE pass judge reads (tools/passwording.py), so prove-checks called this
     suite red even unbroken and every row on it was "proven" whatever it broke. The house line, last, only on a clean run. */
  if (!bad) print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('FAIL crashed: ' + e + '\n' + (e && e.stack)); });
