/* THE STANDING MESSAGE CHECK'S WORKER HALF (INBOX 1051, 3 Dec 2026). Run by tools/standing-message-check.py, never by hand:
     jsc standing-message-render.js -- <input.json>

   It loads the SHIPPED billing Worker (export lines stripped, nothing else changed) the way
   builds/weekly-inbox-test-2dec/work/render_emails.js and tools/email-footer-in-chrome.test.py do, sets the clock to the
   moment the check asks for (Date.now() and new Date() with no argument), stubs fetch / the database / crypto, and calls the
   SAME functions every automatic venue message goes through. A call to api.resend.com is caught and kept: that payload is
   what the live Worker would hand Resend. jsc has no network at all; nothing is sent from here.

   THE OFFER IN FORCE: the Worker's own offerInForce / vpaOfferInForce(env, nowMs) when the tree has one (INBOX 1050), else
   venueplay/app/vp-offer.js: VPOffer.forDate(now), then its SERVES map (dec -> jan since 10 Nov). Which one was used is
   printed with the answer.

   Input JSON: { worker, root, now_ms, founding_codes, samples: [ {key, first, venue, email, mobile, manager_first, sender_name,
   sender_email} ] }. Output: one line "@@" + JSON { offer: {...}, messages: [...], errors: {...} }. */
var INPUT = JSON.parse(readFile(arguments[0]));
var NOW = Number(INPUT.now_ms);
var RealDate = Date;
Date = (function () {
  function D(a, b, c, d, e, f, g) {
    if (!(this instanceof D)) return new RealDate(NOW).toString();
    var n = arguments.length;
    return n === 0 ? new RealDate(NOW) : n === 1 ? new RealDate(a) : new RealDate(a, b, c === undefined ? 1 : c, d || 0, e || 0, f || 0, g || 0);
  }
  D.prototype = RealDate.prototype;
  D.now = function () { return NOW; };
  D.UTC = RealDate.UTC; D.parse = RealDate.parse;
  return D;
})();
var src = readFile(INPUT.worker).replace(/^export default/m, 'var _d =').replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '').replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {}, warn: function () {}, error: function () {} };
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; }; AbortController.prototype.abort = function () {}; }
if (typeof clearTimeout === 'undefined') { clearTimeout = function () {}; }
if (typeof setTimeout === 'undefined') { setTimeout = function (f) { Promise.resolve().then(f); return 1; }; }
if (typeof TextEncoder === 'undefined') { TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { s = unescape(encodeURIComponent(String(s))); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }; }
function fnv(bytes, seed) { var out = new Uint8Array(32), h = (2166136261 ^ seed) >>> 0; for (var r = 0; r < 32; r++) { for (var i = 0; i < bytes.length; i++) { h ^= bytes[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return out; }
crypto = { subtle: { digest: function (a, b) { return Promise.resolve(fnv(new Uint8Array(b), 1).buffer); },
  importKey: function (f, raw) { return Promise.resolve({ k: fnv(new Uint8Array(raw), 2)[0] }); },
  sign: function (a, key, data) { return Promise.resolve(fnv(new Uint8Array(data), 3 + key.k).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; }, randomUUID: function () { return '00000000-0000-4000-8000-000000000000'; } };
(0, eval)(src + '\n;globalThis.__C = { FROM: typeof VPA_PROSPECT_FROM === \'undefined\' ? null : VPA_PROSPECT_FROM, OFFER: typeof VPA_OFFER_RATE === \'undefined\' ? 2.5 : VPA_OFFER_RATE, STANDARD: typeof VPA_STANDARD_RATE === \'undefined\' ? 3 : VPA_STANDARD_RATE };');
var C = globalThis.__C;
function drain() { if (typeof drainMicrotasks === 'function') for (var i = 0; i < 400; i++) drainMicrotasks(); }

var ROOT = INPUT.root, sent = [];
fetch = function (url, opts) {
  url = String(url);
  var m = /\/emails\/([a-z-]+\.html)$/.exec(url);
  if (m) { var t = readFile(ROOT + '/venueplay/emails/' + m[1]); return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(t); } }); }
  if (/api\.resend\.com\/emails$/.test(url)) { sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: 'caught' }); }, text: function () { return Promise.resolve('{"id":"caught"}'); } }); }
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); }, text: function () { return Promise.resolve('[]'); } });
};
var SEQ = 0;
function id(p) { SEQ++; return p + '-0000-4000-8000-' + ('000000000000' + SEQ).slice(-12); }
vpaInsert = function (env, table, row) { return Promise.resolve(Object.assign({ id: id('aaaaaaaa') }, row || {})); };
vpaPatch = function () { return Promise.resolve({}); };
vpaAudit = function () { return Promise.resolve(true); };
var DBX = {};
vpaSelect = function (env, table) { return Promise.resolve(DBX[table] || []); };
var AUDITX = [];   // the prospect_set_up audit rows the sign-in link email's offer is read from (INBOX 1113 (4)); empty elsewhere
if (typeof vpaSelectAll === 'function') vpaSelectAll = function (env, table) { return Promise.resolve(table === 'vp_admin_audit' ? AUDITX : []); };
vpaFindAuthUser = function () { return Promise.resolve(null); };
vpaUniqueSlug = function () { return Promise.resolve('sample-venue'); };
vpaProspectLogin = function () { return Promise.resolve({ id: id('bbbbbbbb'), mobile: false }); };
vpaProspectOneLink = function () { return Promise.resolve(null); };
vpaMintSigninLinkFor = function (env, uid, vid, startMs, endMs) { return Promise.resolve({ token: 'ABCDEFGHJKMN', hash: 'h', expiresAt: endMs || (NOW + 90 * 86400000), short: true, shortened: false }); };
vpaProspectWelcomeRecord = function () { return Promise.resolve({ id: id('cccccccc') }); };
vpaProspectCancelLink = function () { return Promise.resolve('https://api.venueplay.com.au/cancel?f=sample&t=sample'); };
if (typeof vpaOnbStopUrl === 'function') vpaOnbStopUrl = function () { return Promise.resolve('https://api.venueplay.com.au/stop/' + '0'.repeat(48)); };
if (typeof vpaProspectThreadLink === 'function') vpaProspectThreadLink = function () { return Promise.resolve({ url: 'https://venueplay.com.au/s/ABCDEFGHJKMN' }); };
if (typeof vpaCoasterSwitch === 'function') vpaCoasterSwitch = function () { return Promise.resolve(null); };

var ENV = { RESEND_API_KEY: 'caught-here-never-used', SITE_URL: 'https://venueplay.com.au', CARD_LINK_SECRET: 'standing-check-not-a-secret',
            VP_UNSUB_SECRET: 'standing-check-not-a-secret', FOUNDING_CODES: INPUT.founding_codes || '', SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_KEY: 'none' };
var MSG = [], ERR = {};
function keep(o) { MSG.push(o); }
function caughtTo(to) { return sent.filter(function (m) { return [].concat(m.to || []).indexOf(to) !== -1; }); }

/* THE OFFER IN FORCE, and where it came from. */
function smcOfferInForce() {
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var dayOf = function (code) { return typeof vpaOfferDayWords === 'function' ? vpaOfferDayWords(code) : ''; };
  var fn = (typeof vpaOfferInForce === 'function') ? ['vpaOfferInForce', vpaOfferInForce] : (typeof offerInForce === 'function') ? ['offerInForce', offerInForce] : null;
  if (fn) {
    try {
      var r = fn[1](ENV, NOW);
      var code = typeof r === 'string' ? r : (r && (r.code || r.offer_code)) || null;
      if (code) return { code: code, day: (r && r.day) || dayOf(code), source: 'Worker ' + fn[0] + '(env, now)' };
    } catch (e) { ERR.offer_worker = String(e); }
  }
  var vp = smcVpOffer();
  return { code: vp.code, day: vp.day, source: vp.source };
}
/* vp-offer.js's own answer: VPOffer.inForce(now) once it has one (row 1050), else forDate(now) then its SERVES map. */
function smcVpOffer() {
  var w = {}; (function () { var window = w; eval(readFile(ROOT + '/venueplay/app/vp-offer.js').replace('typeof window !== \'undefined\' ? window : this', 'w')); })();
  var V = w.VPOffer;
  if (!V) return { code: null, day: '', source: 'vp-offer.js did not load' };
  if (typeof V.inForce === 'function') {
    var c = V.inForce(NOW), r0 = null;
    for (var k0 in V.OFFERS) if (V.OFFERS[k0].code === c && !V.OFFERS[k0].endsOn) r0 = r0 || V.OFFERS[k0];
    return { code: c || null, day: r0 ? r0.day : '', source: 'venueplay/app/vp-offer.js inForce(now)' };
  }
  var key = V.forDate(NOW);
  if (key && V.SERVES && V.SERVES[key]) key = V.SERVES[key];
  var row = key ? V.OFFERS[key] : null;
  return row ? { code: row.code, day: row.day, source: 'venueplay/app/vp-offer.js forDate(now) + SERVES (' + key + ')' } : { code: null, day: '', source: 'vp-offer.js: no offer this month' };
}

/* THE ACCOUNT MANAGER'S VOICE (INBOX 1119 (3), review S2 of process-ready-5b): the sign-in link email, the day-3 email, the card
   reminders and the "first month ends" note are signed by the REAL vpaProspectVoice (no stub), over a stub database: the venue,
   its prospect row, its prospect_set_up audit row (who set it up) and its account manager (vpaAmVenueChoice). A venue set up by one
   person whose account manager is ANOTHER must be signed by the manager; a manager who is Dean is signed "the venueplay team". */
var AM_CHOICE_REAL = (typeof vpaAmVenueChoice === 'function') ? vpaAmVenueChoice : null;
var VOICE_OTHER = { Harry: ['Kayla Prentice', 'kayla@venueplay.com.au'], Kayla: ['Harry Finch', 'harry@venueplay.com.au'] };
function smcOther(s) { return VOICE_OTHER[String(s.sender_name).split(' ')[0]] || ['Sarah James', 'sarah@venueplay.com.au']; }
/* THE SAMPLE'S ACCOUNT MANAGER, or null when it has none (7 Dec 2026, audit A8-1/A8-2). The A8 matrix's no-manager samples carry
   sender_name ''. Handed on as ['', ''] that was a manager row with an EMPTY name, which the Worker reads as "not set" and signs by
   the setup's sender, while the judge expected "the venueplay team": 24 to 30 MUST rows of harness noise that would also have hidden
   a real fault. A venue with no account manager is null here, the way vpaAmVenueChoice says "really not set". */
function smcMgr(s) { return s.sender_name ? [s.sender_name, s.sender_email] : null; }
/* Who a manager-or-setup message must be signed by: the manager; a manager who is Dean = '' ("the venueplay team"); NO manager =
   the setup's sender (vpaProspectVoice on a GOOD read: "not set ... = the setup's sender"), never the team by default. A FAILED
   read is plain "venueplay" since main 1174: the rows below set that apart (manager_is '' for the Worker's own words). */
function smcSignerWant(mgr, setupBy) { return !mgr ? setupBy[0] : (mgr[0] === 'Dean Tindale' ? '' : mgr[0]); }
/* The world vpaProspectVoice reads for venue vid: mgr / setupBy = [name, mailbox] (mgr null = no account manager). */
/* failRead (Tue 15 new-01): the manager read FAILS at send time. The REAL vpaAmVenueChoice over a database whose team tables cannot be
   read (a 503). Since main 1174 (row 733, 7 Dec 2026) the voice is then plain "venueplay" (no name): the Worker's own words are signed
   "the venueplay team", while the Mac's words keep the sign-off of the manager it synced (the From is plain either way). */
var SELECT_ALL_STUB = (typeof vpaSelectAll === 'function') ? vpaSelectAll : null;
function smcVoiceWorld(vid, venueName, mgr, setupBy, failRead) {
  DBX.vp_venues = [{ id: vid, name: venueName, group_id: null, founding_id: null }];
  DBX.vp_prospects = DBX.vp_prospects || [{ venue_id: vid, created_at: new RealDate(NOW - 3 * 86400000).toISOString(), link_from: null }];
  DBX.vp_admin_audit = [{ detail: { sender_name: setupBy[0], sender_email: setupBy[1] }, created_at: new RealDate(NOW - 3 * 86400000).toISOString() }];
  vpaAmVenueChoice = function () { return Promise.resolve(mgr ? { team_id: 'ffffffff-0000-4000-8000-0000000000b1', kind: 'sender', display_name: mgr[0], first_name: mgr[0].split(' ')[0], mailboxes: [mgr[1]] } : null); };
  if (failRead) {
    vpaAmVenueChoice = AM_CHOICE_REAL || function () { return Promise.resolve(undefined); };
    if (SELECT_ALL_STUB) vpaSelectAll = function (env, table) {
      if (/^(vp_platform_admins|vp_hq_team_names|vp_account_managers)$/.test(table)) return Promise.reject(new Error('read ' + table + ' page 0 at offset 0: 503 unavailable'));
      return SELECT_ALL_STUB.apply(this, arguments); };
  }
}
function smcVoiceDone() { DBX = {}; if (AM_CHOICE_REAL) vpaAmVenueChoice = AM_CHOICE_REAL; if (SELECT_ALL_STUB) vpaSelectAll = SELECT_ALL_STUB; }
async function smcVoice(vid, s, mgr, setupBy) {
  DBX = {}; smcVoiceWorld(vid, s.venue, mgr, setupBy);
  try { return await vpaProspectVoice(ENV, vid); } finally { smcVoiceDone(); }
}

async function setup(kind, s, via, extra) {
  sent = [];
  var to = kind + '.' + s.email;
  var body = Object.assign({ name: s.venue, first_name: s.first, email: to, postcode: '4000', entity_type: 'for_profit' }, extra || {});
  var cap = null;
  await vpaProspectSetUp(ENV, { actorId: null, label: via ? 'autopilot' : 'HQ' }, body, function (o, st) { cap = { body: o, status: st || 200 }; return cap; }, via ? { via: via } : {});
  var hits = caughtTo(to);
  if (hits.length !== 1) { ERR[kind + '|' + s.key] = 'set-up handed Resend ' + hits.length + ' email(s) (answer ' + JSON.stringify(cap).slice(0, 200) + ')'; return null; }
  return hits[0];
}
function email(kind, s, m, extra) {
  keep(Object.assign({ id: kind, sample: s.key, channel: 'email', from: m.from, subject: m.subject, text: m.text || '', html: m.html || '' }, extra || {}));
}
async function main() {
  var I = INPUT, OF = smcOfferInForce();
  OF.vp_offer = smcVpOffer().code;   // the second source, compared by the check (INBOX 1051 review MUST 3)
  for (var k = 0; k < I.samples.length; k++) {
    var s = I.samples[k];
    // 1. HQ > Set up a prospect (by hand: no sender, no offer code: the Worker picks the offer). A venue it has just made has no
    //    account manager yet, so it is signed "the venueplay team" (judged that way in standing-message-check.py, INBOX 1118).
    try { var m = await setup('hq_welcome', s, null, {}); if (m) email('hq_welcome', s, m, { signer_rule: 'account_manager', manager: s.sender_name }); } catch (e) { ERR['hq_welcome|' + s.key] = String(e) + ' ' + String(e && e.stack).slice(0, 200); }
    // 1b. HQ > Prospects > Resend welcome for a venue whose account manager IS set (the Prospects row's dropdown): the same email,
    //     signed by that manager (INBOX 1113 (4), 1118). The setup's own welcome above is a brand new venue: no manager yet, the team.
    try {
      sent = [];
      var rto = 'hq_welcome_resend.' + s.email, ruid = 'dddddddd-0000-4000-8000-0000000000a' + k, rvid = 'eeeeeeee-0000-4000-8000-0000000000a' + k;
      var was = { c: vpaAmVenueChoice, u: vpaAuthGetUser, r: vpbReadScreen, m: (typeof vpaMintSigninLink === 'function') ? vpaMintSigninLink : null };
      vpaAmVenueChoice = function () { return Promise.resolve({ team_id: 'ffffffff-0000-4000-8000-00000000000' + k, kind: 'sender', display_name: s.sender_name, first_name: String(s.sender_name).split(' ')[0], mailboxes: [s.sender_email] }); };
      vpaAuthGetUser = function () { return Promise.resolve({ id: ruid, email: rto, phone: '' }); };
      vpbReadScreen = function () { return Promise.resolve({ ok: true, row: { slides: [] } }); };
      vpaMintSigninLink = function () { return Promise.resolve('ABCDEFGHJKMN'); };
      DBX = { vp_venue_staff: [{ auth_user_id: ruid, role: 'owner' }] };
      var rr = null;
      try { await vpaResendProspectWelcome(ENV, { actorId: null, label: 'HQ' }, { id: rvid, name: s.venue, slug: 'sample-venue', au_state: 'QLD', entity_type: 'for_profit' },
              { id: 'f-' + k, contact_email: rto, max_seats: 10 }, { setup: {}, last: {}, prow: { contact_name: s.first } }, {}, function (o, st) { rr = { body: o, status: st || 200 }; return rr; }); }
      finally { vpaAmVenueChoice = was.c; vpaAuthGetUser = was.u; vpbReadScreen = was.r; if (was.m) vpaMintSigninLink = was.m; DBX = {}; }
      var rh = caughtTo(rto);
      if (rh.length !== 1) ERR['hq_welcome_resend|' + s.key] = 'the resend handed Resend ' + rh.length + ' email(s) (' + JSON.stringify(rr).slice(0, 200) + ')';
      else email('hq_welcome_resend', s, rh[0], { signer_rule: 'account_manager', manager: s.sender_name });
    } catch (e) { ERR['hq_welcome_resend|' + s.key] = String(e) + ' ' + String(e && e.stack).slice(0, 200); }
    // 2. The Instantly reply's account (the autopilot: sender = the mailbox they wrote to, offer = their campaign's code)
    try { var m2 = await setup('autopilot_welcome', s, 'autopilot_prospect', { sender_name: s.sender_name, sender_email: s.sender_email, offer_code: OF.code || '' });
          if (m2) email('autopilot_welcome', s, m2, { signer_rule: 'account_manager', manager: s.sender_name }); } catch (e) { ERR['autopilot_welcome|' + s.key] = String(e) + ' ' + String(e && e.stack).slice(0, 200); }
    // 3. The website: a self sign-up (the same set-up, via self_signup, then the "Welcome to venueplay" email and its text)
    try { var m3 = await setup('website_welcome', s, 'self_signup', { mobile: s.mobile }); if (m3) email('website_welcome', s, m3, { signer_rule: 'met_or_team', met: '' }); } catch (e) { ERR['website_welcome|' + s.key] = String(e) + ' ' + String(e && e.stack).slice(0, 200); }
    try {
      var r = await vpsRenderReady(ENV, { venueName: s.venue, contactName: s.first, mobileWords: s.mobile, tvCode: 'ABC123', email: 'ready.' + s.email });
      if (r) keep({ id: 'website_ready_email', sample: s.key, channel: 'email', from: C.FROM, subject: r.subject, text: helpPlainFromHtml(r.html), html: r.html, signer_rule: 'met_or_team', met: '' });
      keep({ id: 'website_ready_text', sample: s.key, channel: 'sms', text: vpsReadyText(s.venue, true), with_email: true, junk_rule: 'any_junk' });
    } catch (e) { ERR['website_ready|' + s.key] = String(e); }
    // 4. The sign-in text (HQ's "Send them a new sign-in link": the email and this text go together)
    try { keep({ id: 'signin_text', sample: s.key, channel: 'sms', text: vpaSigninTextBody(s.first, s.venue, vpaShortSigninUrl(ENV.SITE_URL, 'ABCDEFGHJKMN'), NOW + 90 * 86400000, false), with_email: true }); }
    catch (e) { ERR['signin_text|' + s.key] = String(e); }
    // 5. The card reminders (Worker sweep: day 3 'early', one week left 'last', last day 'final'), email and text, a deal venue and not
    var ends = NOW + 7 * 86400000;
    var VME = { from: null, name: null }, VAM = { from: null, name: null };
    try { VME = await smcVoice('eeeeeeee-0000-4000-8000-0000000000c' + k, s, smcMgr(s), [s.sender_name, s.sender_email]);
          VAM = await smcVoice('eeeeeeee-0000-4000-8000-0000000000d' + k, s, smcMgr(s), smcOther(s)); }
    catch (e) { ERR['voice|' + s.key] = String(e); }
    var kinds = [['early', 26], ['last', 8], ['final', 1]];
    for (var j = 0; j < kinds.length; j++) {
      for (var d = 0; d < 2; d++) {
        try {
          var rate = d ? C.OFFER : C.STANDARD;
          var rr = await vpaRenderProspectReminder(ENV, { kind: kinds[j][0], firstName: s.first, venueName: s.venue, endsWhen: 'on ' + vpaPlainDateWords(ends), endsWords: vpaPlainDateWords(ends),
            daysLeft: kinds[j][1], offerRate: rate, cardUrl: 'https://api.venueplay.com.au/add-card?f=x&t=y', cancelUrl: 'https://api.venueplay.com.au/cancel?f=x&t=y',
            stopUrl: 'https://api.venueplay.com.au/stop/' + '0'.repeat(48), email: 'rem.' + s.email, senderFirst: VME.name, stats: null });
          if (rr) keep({ id: 'card_reminder_' + kinds[j][0] + (d ? '_deal' : ''), sample: s.key, channel: 'email', from: VME.from, subject: rr.subject, text: helpPlainFromHtml(rr.html), html: rr.html,
                         signer_rule: 'met_or_team', met: String(s.sender_name || '').split(' ')[0], deal: d ? { rate: '$' + C.OFFER.toFixed(2), standard: '$' + C.STANDARD.toFixed(2) } : null });
        } catch (e) { ERR['card_reminder_' + kinds[j][0] + '|' + s.key] = String(e); }
      }
      if (j === 0) try {   // INBOX 1119 (3): the same reminder for a venue set up by another person: signed by the account manager
        var ra = await vpaRenderProspectReminder(ENV, { kind: 'early', firstName: s.first, venueName: s.venue, endsWhen: 'on ' + vpaPlainDateWords(ends), endsWords: vpaPlainDateWords(ends),
          daysLeft: 26, offerRate: C.STANDARD, cardUrl: 'https://api.venueplay.com.au/add-card?f=x&t=y', cancelUrl: 'https://api.venueplay.com.au/cancel?f=x&t=y',
          stopUrl: 'https://api.venueplay.com.au/stop/' + '0'.repeat(48), email: 'rem.' + s.email, senderFirst: VAM.name, stats: null });
        if (ra) keep({ id: 'card_reminder_early_am', sample: s.key, channel: 'email', from: VAM.from, subject: ra.subject, text: helpPlainFromHtml(ra.html), html: ra.html,
                       signer_rule: 'account_manager', manager_is: smcSignerWant(smcMgr(s), smcOther(s)), set_up_by: smcOther(s)[0] });
      } catch (e) { ERR['card_reminder_early_am|' + s.key] = String(e); }
      try { var t = vpaReminderSmsText({ kind: kinds[j][0], firstName: s.first, venueName: s.venue, endsWhen: 'on ' + vpaPlainDateWords(ends), stopUrl: 'https://api.venueplay.com.au/stop/' + '0'.repeat(48) });
            if (t) keep({ id: 'card_reminder_text_' + kinds[j][0], sample: s.key, channel: 'sms', text: t, with_email: false }); }
      catch (e) { ERR['card_reminder_text|' + s.key] = String(e); }
    }
    // 7. The sign-in link EMAIL (vpaSendSigninLink): HQ's "Send them a new sign-in link" (it adds the offer's sign-in sentence for a
    //    prospect not signed in yet, from THEIR recorded code: rendered with the code in force AND with an older one, OFFER-DEC-2026),
    //    and the day-3 hello@ email as the Worker sends it (opts.nudge: the Mac's words, the Worker's button, junk line and foot).
    //    The offer is read the Worker's own way (vpaProspectOfferCode over their prospect_set_up audit row, recorded 3 days ago):
    //    signin_link_email_older_code is a prospect HQ set up with OFFER-DEC-2026 while OFFER-JAN-2027 was in force (row 1050,
    //    INBOX 1113 (4)): the Worker reads it as the offer in force when it was recorded, so their email names 31 January.
    var REAL_OFFER_CODE = typeof vpaProspectOfferCode === 'function' ? vpaProspectOfferCode : null;   // a bare test Worker has none
    var DAY3 = 'Hi ' + s.first + ',\n\nWe noticed you haven\'t signed in yet, so we thought we\'d send you the link again.\n\nSing out if you need a hand: call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).\n\nDon\'t want these reminders? {stop}\n\nCheers,\n\u0001SIGNER\u0001\nvenueplay\nvenueplay.com.au';
    // The Mac's words carry the name of whoever the venue deals with (7 Dec 2026, A8-1/A8-2): the manager, or with NO manager
    // the setup's sender, the same person vpaProspectVoice puts on the From line on a GOOD read (on a failed read the From is plain
    // "venueplay", main 1174, and the Mac's words keep this name). Filled per row below; the sample's own sender
    // name stays the fallback, so a stand-in is never signed by a blank line.
    function smcDay3(nudge, mgr, setupBy) { return nudge.replace('\u0001SIGNER\u0001', smcSignerWant(mgr, setupBy) || s.sender_name); }
    var SIGN = [['signin_link_email', OF.code || 'OFFER-JAN-2027', null], ['signin_link_email_older_code', 'OFFER-DEC-2026', null],
                ['day3_hello_as_sent', OF.code || 'OFFER-JAN-2027', DAY3]];
    // INBOX 1119 (3): set up by one person (the setup's sender), account manager ANOTHER (the sample's sender): signed by the manager;
    // and a manager who is Dean: "the venueplay team", never Dean, never the setup's sender. [id, code, nudge, manager, set up by]
    var ME = [s.sender_name, s.sender_email], OTHER = smcOther(s), DEAN = ['Dean Tindale', 'dean@venueplay.com.au'];
    SIGN.forEach(function (r) { r.push(smcMgr(s), ME); });
    SIGN.push(['signin_link_email_am', OF.code || 'OFFER-JAN-2027', null, smcMgr(s), OTHER], ['day3_hello_am', OF.code || 'OFFER-JAN-2027', DAY3, smcMgr(s), OTHER],
              ['signin_link_email_am_dean', OF.code || 'OFFER-JAN-2027', null, DEAN, OTHER]);
    // Tue 15 new-01: the Worker cannot read the manager at send time (set up by the OTHER person; the Mac's words signed by the manager
    // it synced): never "<setup's sender> at venueplay" over the manager's sign-off; since main 1174 never any name on the From. [.., failRead]
    // trial-merge-5d (7 Dec): smcMgr(s), not ME: a no-manager sample is null here too (A8-1/A8-2), never a manager with an empty name.
    SIGN.push(['day3_hello_am_failed_read', OF.code || 'OFFER-JAN-2027', DAY3, smcMgr(s), OTHER, true]);
    // trial-merge-5f (review of 733-plain (d)): the same failed read where the manager ALSO set the venue up, so the Mac signs the very
    // person the old fallback named. split cannot hide a revert of vpaProspectVoice's `if (am.unread) return plain;` here (voice and
    // signer agree), so the standing check's "must be plain" rule is what goes red. A sample with a manager only (no manager is A8's
    // no-manager copy of the row above; a manager who is Dean is signed by the team, never the Mac's Dean).
    if (smcMgr(s) && smcMgr(s)[0] !== DEAN[0]) SIGN.push(['day3_hello_am_failed_read_same', OF.code || 'OFFER-JAN-2027', DAY3, smcMgr(s), ME, true]);
    // Main 1174 (row 733, trial-merge-5e, 7 Dec 2026): the Worker's OWN sign-in link email when the manager cannot be read: plain
    // "venueplay", signed "the venueplay team" (never the setup's sender, never the manager it could not read). Its manager_is is
    // '' below (the team); the Mac's words on a failed read (day3_hello_am_failed_read) keep the manager they carry.
    SIGN.push(['signin_link_email_failed_read', OF.code || 'OFFER-JAN-2027', null, smcMgr(s), OTHER, true]);
    for (var q = 0; q < SIGN.length; q++) {
      try {
        sent = [];
        var to = SIGN[q][0] + '.' + s.email, uid = 'dddddddd-0000-4000-8000-00000000000' + q, vid = 'eeeeeeee-0000-4000-8000-00000000000' + q, codeQ = SIGN[q][1];
        DBX = { vp_venue_staff: [{ venue_id: vid, role: 'owner' }], vp_signin_links: [], vp_venues: [{ id: vid, name: s.venue }],
                vp_prospects: [{ venue_id: vid, created_at: new RealDate(NOW - 3 * 86400000).toISOString(), link_from: null }] };
        smcVoiceWorld(vid, s.venue, SIGN[q][3], SIGN[q][4], SIGN[q][5]);   // the REAL vpaProspectVoice signs it (INBOX 1119 (3): no stub)
        vpaAuthGetUser = function () { return Promise.resolve({ id: uid, email: to, phone: '', user_metadata: { full_name: s.first } }); };
        vpaProspectLinkWindow = function () { return Promise.resolve({ from: NOW - 3 * 86400000, end: NOW + 87 * 86400000, ended: false }); };
        vpaOnbRefusal = function () { return Promise.resolve('ok'); };
        vpaProspectRowFor = function () { return Promise.resolve({ venue_id: vid, first_signin_at: null, paused_at: null, cancelled_at: null }); };
        vpaProspectOfferCode = REAL_OFFER_CODE;
        AUDITX = [{ target: 'venue:' + vid, detail: { offer_code: codeQ }, created_at: new RealDate(NOW - 3 * 86400000).toISOString() }];
        var rq = await vpaSendSigninLink(ENV, uid, vid, SIGN[q][2] ? { hqCap: true, nudge: smcDay3(SIGN[q][2], SIGN[q][3], SIGN[q][4]), subject: 'Your venueplay sign-in link', junkLine: true } : { hq: true });
        smcVoiceDone(); AUDITX = [];
        var hq = caughtTo(to);
        if (hq.length !== 1) { ERR[SIGN[q][0] + '|' + s.key] = 'vpaSendSigninLink handed Resend ' + hq.length + ' email(s) (' + JSON.stringify(rq).slice(0, 160) + ')'; continue; }
        keep({ id: SIGN[q][0], sample: s.key, channel: 'email', from: hq[0].from, subject: hq[0].subject, text: hq[0].text || helpPlainFromHtml(hq[0].html || ''), html: hq[0].html || '',
               signer_rule: SIGN[q][2] ? 'account_manager' : 'met_or_team', manager: s.sender_name, met: String(s.sender_name || '').split(' ')[0], price_rule: 'offer', code: codeQ,
               manager_is: (SIGN[q][5] && !SIGN[q][2]) ? '' : smcSignerWant(SIGN[q][3], SIGN[q][4]), set_up_by: SIGN[q][4][0], manager_read: SIGN[q][5] ? 'failed' : undefined });
      } catch (e) { smcVoiceDone(); AUDITX = []; ERR[SIGN[q][0] + '|' + s.key] = String(e) + ' ' + String(e && e.stack).slice(0, 200); }
    }
    // 8. The "your first month ends" note to a venue that cancelled with a month left (vpaRenderTrialEndNote; TRIAL_END_NOTE switch)
    try {
      if (typeof vpaRenderTrialEndNote === 'function') {
        var te = vpaRenderTrialEndNote(ENV, { venueName: s.venue, firstName: s.first, endsLong: vpaPlainDateWords(NOW + 6 * 86400000), endsShort: vpaPlainDateWords(NOW + 6 * 86400000),
          cardUrl: 'https://api.venueplay.com.au/add-card?f=x&t=y', senderFirst: VME.name, email: 'te.' + s.email });
        keep({ id: 'cancel_month_ends_note', sample: s.key, channel: 'email', from: VME.from, subject: te.subject, text: helpPlainFromHtml(te.html), html: te.html, signer_rule: 'met_or_team', met: String(s.sender_name || '').split(' ')[0] });
        var ta = vpaRenderTrialEndNote(ENV, { venueName: s.venue, firstName: s.first, endsLong: vpaPlainDateWords(NOW + 6 * 86400000), endsShort: vpaPlainDateWords(NOW + 6 * 86400000),
          cardUrl: 'https://api.venueplay.com.au/add-card?f=x&t=y', senderFirst: VAM.name, email: 'te.' + s.email });
        keep({ id: 'cancel_month_ends_note_am', sample: s.key, channel: 'email', from: VAM.from, subject: ta.subject, text: helpPlainFromHtml(ta.html), html: ta.html, signer_rule: 'account_manager',
               manager_is: smcSignerWant(smcMgr(s), smcOther(s)), set_up_by: smcOther(s)[0] });
      }
    } catch (e) { ERR['cancel_month_ends_note|' + s.key] = String(e); }
    // 6. Cancel (the cancel link's page words: before, and done with and without a month to keep)
    try {
      var prow = { venue_id: 'v', first_signin_at: new RealDate(NOW - 5 * 86400000).toISOString(), free_month_ends_at: new RealDate(NOW + 25 * 86400000).toISOString() };
      keep({ id: 'cancel_page', sample: s.key, channel: 'page', text: vpaTrialCancelText(prow, NOW) });
      keep({ id: 'cancel_done', sample: s.key, channel: 'page', text: vpaTrialCancelledText(s.venue, NOW + 25 * 86400000) + ' ' + vpaTrialCancelledText(s.venue, NaN) });
    } catch (e) { ERR['cancel|' + s.key] = String(e); }
  }
  print('@@' + JSON.stringify({ offer: OF, messages: MSG, errors: ERR }));
}
main().then(function () {}, function (e) { print('@@' + JSON.stringify({ offer: null, messages: MSG, errors: { main: String(e) + ' ' + String(e && e.stack).slice(0, 300) } })); });
drain();
