/* EVERY TEXT THE BILLING WORKER WRITES CARRIES THE HELP LINE, RUN AND NOT WORD-SEARCHED (INBOX 1012 item 4, 2 Dec 2026).

   The 2 Dec catalogue of automatic messages (reports/all-automatic-messages-2dec.html) found six texts the Worker sends
   with no 07 5228 3667: the account-ready text (no-card start, and HQ approval), the card sign-up ready text, the HQ
   sign-in link text (now and queued), the quick sign-up sign-in link text, the card reminder texts (no-email venues)
   and the host / manager welcome text. The Tuesday host chain adds a seventh, the host sign-up ready text. Standing
   rule: the support landline 07 5228 3667 only, never anybody's mobile.

   Runs the REAL Worker functions on tools/rig-billing-worker.js (a fake Mobile Message for the staff text; nothing is
   ever sent). Proves:
     1. the support number in the Worker is 07 5228 3667, a landline (not a 04 mobile)
     2. every one of the seven texts, in each of its variants, ends its words with the help line, and no text holds a
        mobile number
     3. each stays inside the length rule it already had: the sign-in link text ONE part for the usual case (it uses
        the short form "Need help? 07 5228 3667."), the ready texts and the host welcome two parts at most, the
        reminder three at most, all GSM-7
     4. THE LINT: every place the Worker hands a text to a provider (vpaSendSms and its two direct Mobile Message
        posts) is one of the senders named here. A new text sender goes red until it is given the help line and
        added to the list below.
   Run from the repo root:  jsc tools/test-sms-help-line.js */
load('tools/rig-billing-worker.js');
load('tools/sms-parts-lib.js');
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var VP_SUPPORT_PHONE = (/const VP_SUPPORT_PHONE = '([^']+)'/.exec(SRC) || [, ''])[1];   // read from the Worker itself
var FULL = 'Need help? Call 07 5228 3667.', SHORT = 'Need help? 07 5228 3667.';
function mobileIn(t) { return /(^|[^\d])(\+?61\s?4|04)\d{2}\s?\d{3}\s?\d{3}([^\d]|$)/.test(String(t)); }
function endsHelp(t, line) { return typeof t === 'string' && (t.slice(-line.length) === line || t.indexOf(' ' + line + ' Opt out: ') !== -1 || t.indexOf(' ' + line + ' Reply STOP to opt out') !== -1); }

async function main() {
  print(''); print('1. The number');
  check('VP_SUPPORT_PHONE is 07 5228 3667, a landline (07), never a 04 mobile', VP_SUPPORT_PHONE === '07 5228 3667' && !/^04/.test(VP_SUPPORT_PHONE), VP_SUPPORT_PHONE);
  check('the help line in every text is that number, word for word (the texts write it out; this pins it to the constant)',
    FULL === 'Need help? Call ' + VP_SUPPORT_PHONE + '.' && SHORT === 'Need help? ' + VP_SUPPORT_PHONE + '.');

  print(''); print('2. Each text ends with the help line');
  var NAMES = ['The Grand Hotel', '', 'Weekend Bowls and Recreation Club Incorporated of the Coast', 'Rock’s Café'];
  var ready = [];
  NAMES.forEach(function (n) { [true, false].forEach(function (em) { ready.push(vpsReadyText(n, em)); }); });
  check('the account-ready text (no-card start, HQ approval) and the card sign-up ready text (the same vpsReadyText): the help line last, with and without the emailed line',
    ready.every(function (t) { return endsHelp(t, FULL) && t.slice(-FULL.length) === FULL; }), ready.filter(function (t) { return !endsHelp(t, FULL); }));
  check('...two SMS parts at most, GSM-7, for every name (the 50-letter cut)', ready.every(function (t) { return smsIsGsm7(t) && smsParts(t).parts <= 2; }), ready.map(function (t) { return smsParts(t); }));
  var host = [];
  NAMES.forEach(function (n) { [true, false].forEach(function (em) { host.push(vhsReadyText(n, em)); }); });
  host.push(vhsReadyText(('Rock’s ' + '&\'()-').repeat(12).slice(0, 120), true));
  check('the host sign-up ready text: the help line last, two parts at most, GSM-7 (worst case: a 120-letter curly name with the email line)',
    host.every(function (t) { return t.slice(-FULL.length) === FULL && smsIsGsm7(t) && smsParts(t).parts <= 2; }), host.map(function (t) { return [t.slice(-40), smsParts(t)]; }));
  var STOP = 'https://api.venueplay.com.au/stop/' + new Array(49).join('f');
  var rem = [];
  ['final', 'last', 'week'].forEach(function (k) { ['Sam', '', 'Bartholomew-Annabel'].forEach(function (f) { [STOP, ''].forEach(function (s) {
    var t = vpaReminderSmsText({ kind: k, firstName: f, venueName: 'The Grand Hotel', endsWhen: 'this Saturday, 30 September', stopUrl: s }); if (t !== null) rem.push(t); }); }); });
  check('the card reminder texts (day 3, one week left, last day): the help line right before the opt-out, or last when there is none (' + rem.length + ' variants)',
    rem.length === 12 && rem.every(function (t) { return endsHelp(t, FULL) && (/ Opt out: /.test(t) ? t.indexOf(FULL + ' Opt out: ') !== -1 : t.slice(-FULL.length) === FULL); }), rem.filter(function (t) { return !endsHelp(t, FULL); }));
  check('...GSM-7 and three parts at most', rem.every(function (t) { return smsIsGsm7(t) && smsParts(t).parts <= 3; }), rem.map(function (t) { return smsParts(t); }));
  var NOW = Date.now(), URL1 = 'venueplay.com.au/s/ABCDEFGHJKMN';
  var sig = [];
  [['Sam', 'Weekend Bowls'], ['', ''], ['Bartholomew', 'The Grand Hotel'], ['Jo', 'X']].forEach(function (p) { [false, true].forEach(function (noEmail) {
    sig.push(vpaSigninTextBody(p[0], p[1], URL1, NOW + 86400000 * 80, noEmail)); }); });
  check('the sign-in link text (HQ now, HQ queued, quick sign-up): the short help line right before the opt-out, for every name, with and without the emailed line',
    sig.every(function (t) { return t.indexOf(' ' + SHORT + ' Reply STOP to opt out') !== -1 && /Reply STOP to opt out$/.test(t); }), sig);
  check('...still ONE SMS part (160) on the short link, as Dean asked (6 Nov 2026): the venue, then the first name, drop first',
    sig.every(function (t) { return t.length <= 160 && smsIsGsm7(t) && smsParts(t).parts === 1; }), sig.map(function (t) { return t.length; }));
  var sigShortLife = vpaSigninTextBody('Sam', 'Weekend Bowls', URL1, NOW + 86400000 * 5, false);
  check('...a link with 31 days or fewer left ("Available for 5 days.") still carries the help line, two parts at most', sigShortLife.indexOf(' ' + SHORT + ' Reply STOP to opt out') !== -1 && smsParts(sigShortLife).parts <= 2, [sigShortLife, smsParts(sigShortLife)]);
  var sigLong = vpaSigninTextBody('Sam', 'Weekend Bowls', 'https://venueplay.com.au/app/go/#t=' + new Array(65).join('a') + '&e=sam%40example.com', NOW + 86400000 * 80, false);
  check('...the long link (before migration 175): the help line too, two parts at most', sigLong.indexOf(' ' + SHORT + ' Reply STOP to opt out') !== -1 && smsParts(sigLong).parts <= 2, smsParts(sigLong));
  /* The host / manager welcome posts straight to Mobile Message: run it against a fake one. */
  var MM = [], prev = globalThis.fetch;
  globalThis.fetch = function (url, opts) { if (String(url).indexOf('api.mobilemessage.com.au/v1/messages') !== -1) { MM.push(JSON.parse(opts.body).messages[0]); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({}); } }); } return prev(url, opts); };
  if (typeof AbortController === 'undefined') AbortController = function () { this.signal = {}; this.abort = function () {}; };
  if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; clearTimeout = function () {}; }
  if (typeof btoa === 'undefined') btoa = function (x) { return 'b64:' + x; };
  var E = Object.assign({}, ENV, { MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p' });
  await vpaSendStaffWelcomeSms(E, '+61412345678', { venueName: 'The Royal Hotel', slug: 'the-royal-hotel-4220' });
  await vpaSendStaffWelcomeSms(E, '+61412345679', { venueName: 'Weekend Bowls and Recreation Club', slug: 'x' });
  await vpaSendStaffWelcomeSms(E, '+61412345670', { venueName: 'The Royal Hotel' });
  globalThis.fetch = prev;
  var st = MM.map(function (m) { return m.message || ''; });
  check('the host / manager welcome text: the help line last, with and without the TV line (' + st.length + ' sent to the fake)', st.length === 3 && st.every(function (t) { return t.slice(-FULL.length) === FULL; }), st);
  check('...two parts at most, GSM-7 (with the TV line it is two parts; the venue is cut at 24 letters)', st.every(function (t) { return smsIsGsm7(t) && smsParts(t).parts <= 2; }), st.map(function (t) { return smsParts(t); }));
  var all = ready.concat(host, rem, sig, [sigShortLife, sigLong], st);
  check('no text (' + all.length + ' looked at) holds a mobile number, only the 07 landline', all.length > 40 && all.every(function (t) { return !mobileIn(t) && t.indexOf('07 5228 3667') !== -1; }), all.filter(function (t) { return mobileIn(t); }));

  print(''); print('3. THE LINT: every text the Worker sends is one of these');
  /* Each call that hands a text to a provider, by the function it sits in, and where its words come from. A new one goes
     red here: give it the help line, prove it above, then add it. */
  var KNOWN = {
    vpsAccountReady: 'vpsReadyText', vpaCardSignupReadyText: 'vpsReadyText', vhsAccountReady: 'vhsReadyText',
    vpaProspectReminderText: 'vpaReminderSmsText', vpaSendSigninLink: 'vpaSigninTextBody', vpaSigninTextSend: 'vpaSigninTextBody',
    vpaAutopilotProspectNudgeSms: 'the Mac\'s words (prospect_nudge.py adds "Need help? Call 07 5228 3667.")',
    /* 4 Dec 2026 (row process-ready): the prospect process day6 / save3 text (behind VPA_PROSPECT_PROCESS). The Mac's words
       (prospect_process.py HELP_SMS "Need help? Call 07 5228 3667."); the route refuses a text without the number
       (tools/test-prospect-process.js section 4 "no help line: refused", proven in prove-checks). */
    vpaAutopilotProcessSms: 'the Mac\'s words (prospect_process.py adds "Need help? Call 07 5228 3667."; the route refuses one without it)',
    vpaSendSms: 'the sender itself (Mobile Message, ClickSend as backup)', vpaSendStaffWelcomeSms: 'its own words (above)',
    /* 19 Dec 2026: the host nudges (vphNudgeText: "Need help? Call 07 5228 3667. Reply STOP to opt out."), behind VPH_HOST_NUDGES; tools via host-nudges-18dec.test.js HN77 to HN79, HN83 */
    vphNudgeDeliver: 'vphNudgeText (the help line, then the opt-out; Mobile Message only, noBackup)',
    /* 23 Dec 2026 (t17): the account-takeover warning to a host login\'s OLD number when HQ changes its mobile (VPH_MOBILE_CHANGE_SMS, default OFF). Dean\'s own words, which end "Not you? Call 07 5228 3667." (out of hours "... or email support@venueplay.com.au."): tools/test-hq-change-host-mobile-old-text-23dec.js */
    vphMobileChangeOldText: 'vphMobileChangeText ("Not you? Call 07 5228 3667", the support email out of hours; an account notice, no opt-out line)'
  };
  function fnAt(i) { var re = /(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/g, m, last = null; while ((m = re.exec(SRC)) && m.index < i) last = m[1]; return last; }
  var sites = [], re2 = /\bvpaSendSms\s*\(|api\.mobilemessage\.com\.au\/v1\/messages|rest\.clicksend\.com\/v3\/sms/g, m2;
  while ((m2 = re2.exec(SRC))) { var lineStart = SRC.lastIndexOf('\n', m2.index) + 1, line = SRC.slice(lineStart, SRC.indexOf('\n', m2.index));
    if (/^\s*(\/\/|\*|\/\*)/.test(line) || /function\s+vpaSendSms\b/.test(line)) continue; sites.push(fnAt(m2.index)); }
  var unknown = sites.filter(function (f) { return !(f in KNOWN); });
  check('every provider call (' + sites.length + ') sits in a sender named here, whatever the first argument is called; none unknown (a new text sender: add the help line to its words, prove it above, then list it in KNOWN)', sites.length >= 10 && unknown.length === 0, { sites: sites, unknown: unknown });
  var builders = ['vpsReadyText', 'vhsReadyText', 'vpaReminderSmsText', 'vpaSendStaffWelcomeSms'];
  var noLine = builders.filter(function (b) { var m = new RegExp('function\\s+' + b + '\\s*\\(').exec(SRC); if (!m) return true; var body = SRC.slice(m.index, SRC.indexOf('\n}', m.index)); return body.indexOf(FULL) === -1; });
  var sm = /function\s+vpaSigninTextBody\s*\(/.exec(SRC), sbody = sm ? SRC.slice(sm.index, SRC.indexOf('\n}', sm.index)) : '';
  check('each text builder holds the help line in its own words (vpsReadyText, vhsReadyText, vpaReminderSmsText, the staff welcome: the full line; vpaSigninTextBody: the short one)',
    noLine.length === 0 && sbody.indexOf(SHORT) !== -1, { missing: noLine, signin: sbody.indexOf(SHORT) });
  check('no text builder holds a mobile number', builders.concat(['vpaSigninTextBody']).every(function (b) { var m = new RegExp('function\\s+' + b + '\\s*\\(').exec(SRC); return m && !mobileIn(SRC.slice(m.index, SRC.indexOf('\n}', m.index))); }));
}

var done = false;
main().then(function () { done = true; }, function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); done = true; });
drainMicrotasks();
if (!done) { bad++; print('  FAIL the suite never finished'); }
print('');
if (bad) { print(bad + ' of ' + ran + ' checks FAILED'); throw new Error('sms help line: ' + bad + ' failed'); } else print('ALL ' + ran + ' CHECKS PASSED');
