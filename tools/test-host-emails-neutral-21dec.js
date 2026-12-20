/* HOST EMAILS: A NEUTRAL SUBJECT, AND NOTHING FOR A FREE HOST (Dean, 21 Dec 2026, answers d28 and d30; hosts breaker S2 and S4).

   d28 YES. Every email that carries a HOST'S BUSINESS NAME has a FIXED, NEUTRAL SUBJECT. The name is free text a host typed (a self-signed host
   could put a phone number and a warning in it), so it is in the BODY only, capped at 60 characters, cut on a whole character (never half an emoji),
   and escaped in the HTML. Three emails go to a pub because of a host: the carry-on email (HQ took the pub off, or the host did), "added your venue"
   and "asked to be your host".
   d30 YES, STOP. A FREE host (free first month, not switched on, paused, ended, never started, or a login a pub owner added free) gets NO cancellation,
   trial-cancel or last-day email for a paying pub, and so no wrap-up stats. A PAYING host (active, plan on, first month over) is unchanged. Every
   such email gathers its addresses in vpaAccountContacts, so each send path is checked through it AND through the real sender.
   Real Worker functions lifted by tools/rig-billing-worker.js, fetch and the mail sender stubbed. Run from the repo root:
     python3 tools/jsc_sandbox.py tools/test-host-emails-neutral-21dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300))); } }
function section(t) { print(''); print(t); }
function plain(h) { return String(h || '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }

var NASTY = 'Pub Quiz Co the best trivia host in Brisbane and the Gold Coast, call 0400 111 222 or lose your games tonight';
var cap = [];
var vemail = typeof vphEmailName === 'function' ? vphEmailName : function () { return '(vphEmailName is missing)'; };
var ENV2 = { SITE_URL: 'https://venueplay.com.au', RESEND_API_KEY: 'k' };

section('1. the name helper: capped, whole characters, plain text');
check('a short name is kept as typed', vemail('Quiz Co A') === 'Quiz Co A');
check('empty gives the fallback', vemail('', 'A trivia host') === 'A trivia host' && vemail(null, 'x') === 'x' && vemail('   ', 'x') === 'x');
check('exactly 60 characters is kept whole', vemail(new Array(61).join('a')) === new Array(61).join('a'));
var capped = vemail(NASTY);
check('over 60 is cut to at most 60, on the typed words', capped.length <= 60 && capped.length >= 55 && NASTY.indexOf(capped) === 0, capped);
check('CR and LF are taken out', vemail('Quiz\r\nBcc: x@y.z') === 'Quiz Bcc: x@y.z');
var E = '🍺';   // beer mug, two UTF-16 units
var s59 = new Array(60).join('a');
check('an emoji that straddles the cap is dropped whole, no lone half left', vemail(s59 + E + E) === s59 + E && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(vemail(s59 + E + E)), vemail(s59 + E + E));
check('an emoji at 61 is dropped whole, none of it kept', vemail(new Array(61).join('a') + E) === new Array(61).join('a'));
var ZWJ = '👨‍👩‍👧';   // family: three people joined
var s58 = new Array(59).join('a');
var cutz = vemail(s58 + ZWJ + ZWJ), tail = cutz.slice(58);
check('a joined emoji that straddles the cap is dropped whole, not left as a part of the family', cutz === s58, tail.split('').map(function (c) { return c.charCodeAt(0).toString(16); }).join(' '));
check('it never ends on a joiner or a variation selector', !/[‍️]$/.test(vemail(new Array(60).join('a') + '‍👩')) && !/[‍️]$/.test(cutz));
var FLAG = '🇦🇺';   // Australian flag: two regional indicators
check('half a flag is never left', (function () { var r = vemail(s59 + FLAG + FLAG); return r === s59 || r === s59 + FLAG || r === s59 + FLAG.slice(0, 0); })(), vemail(s59 + FLAG + FLAG).slice(59));
check('a name of only emoji is capped by characters, not units', Array.from(vemail(new Array(80).join(E))).length === 60);

check('bidi override and isolate controls are stripped (a name cannot reverse the line)', vemail('\u202EQuiz Co\u202C \u2066A\u2069\u200E\u200F') === 'Quiz Co A', vemail('\u202EQuiz Co\u202C \u2066A\u2069\u200E\u200F'));
check('zero-width characters are stripped, and a name of only those takes the fallback', vemail('Qu\u200Biz\u2060 Co\uFEFF') === 'Quiz Co' && vemail('\u200B\u200C\uFEFF', 'A trivia host') === 'A trivia host', vemail('\u200B', 'fb'));
check('a joiner inside an emoji sequence is NOT stripped', vemail('a\uD83D\uDC68\u200D\uD83D\uDC69') === 'a\uD83D\uDC68\u200D\uD83D\uDC69');

check('a Persian name keeps its ZWNJ between letters', vemail('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645') === '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', vemail('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'));
check('ZWNJ and ZWJ at the start or end, or next to a space, are stripped', vemail('\u200CQuiz\u200D') === 'Quiz' && vemail('Quiz \u200C Co') === 'Quiz Co' && vemail('a\u200C\u200C') === 'a');
check('a name of only ZWNJ or ZWJ takes the fallback, not blank', vemail('\u200D', 'A trivia host') === 'A trivia host' && vemail('\u200C\u200D\u200C', 'fb') === 'fb');
check('a ZWNJ between letters is not left hanging by the cap', !/[\u200C\u200D]$/.test(vemail(new Array(60).join('a') + '\u200Cb\u200Cc')));
section('2. the carry-on email (HQ took the pub off, or the host did): fixed subject, name in the body only');
var hq = vphCarryOnEmail(ENV2, { host: NASTY, venue: 'Tavern One', games: 'trivia', price: '$99 a month', name: 'Sam Lee', via: 'hq' });
check('HQ variant: the subject is fixed words and carries no part of the name', hq.subject === 'Tavern One is no longer on a venueplay host plan' && hq.subject.indexOf('Pub Quiz') < 0 && hq.subject.indexOf('0400') < 0, hq.subject);
var hqt = plain(hq.html);
check('HQ variant: the name is in the body, capped to 60', hqt.indexOf(capped) >= 0 && hqt.indexOf(NASTY.slice(0, 61)) < 0 && hqt.indexOf('0400 111 222') < 0, hqt.slice(0, 400));
var hh = vphCarryOnEmail(ENV2, { host: NASTY, venue: 'Tavern One', games: 'trivia', price: '$99 a month', name: '', via: 'host' });
check('host variant: the subject is the same fixed words as before and has no name', hh.subject === 'Your trivia host has left venueplay at Tavern One' && hh.subject.indexOf('Pub Quiz') < 0, hh.subject);
check('host variant: the body name is capped too', plain(hh.html).indexOf('0400 111 222') < 0 && plain(hh.html).indexOf(capped) >= 0);
var tag = vphCarryOnEmail(ENV2, { host: '<script>alert(1)</script> & Co', venue: 'Tavern One', games: 'trivia', price: '$99', name: '', via: 'hq' });
check('the name is escaped in the HTML, never in the subject', tag.html.indexOf('<script>') < 0 && tag.html.indexOf('&lt;script&gt;') >= 0 && tag.subject.indexOf('&') < 0 && tag.subject.indexOf('<') < 0, tag.subject);
var pre = hq.html.match(/display:none[^>]*>([^<]*)/);
check('the hidden preview line (the inbox shows it beside the subject) has no host name either', !pre || pre[1].indexOf('Pub Quiz') < 0, pre && pre[1]);
var mp = vphCarryOnEmail(ENV2, { host: NASTY, venue: 'Tavern One', games: 'musical bingo', price: '$99', name: '', via: 'hq' }), mpre = mp.html.match(/display:none[^>]*>([^<]*)/);
check('the preview line follows the host kind: a musical bingo host is "Your musical bingo host", not "trivia host"', mpre && /^Your musical bingo host no longer runs/.test(mpre[1]) && !/trivia/.test(mpre[1]), mpre && mpre[1]);
var tpre = hq.html.match(/display:none[^>]*>([^<]*)/);
check('and a trivia host is still "Your trivia host" in the preview', tpre && /^Your trivia host no longer runs/.test(tpre[1]), tpre && tpre[1]);
check('no host name anywhere in the subject or the preview of the whole HTML head', !/Pub Quiz/.test(hq.subject) && !/<title>[^<]*Pub Quiz/.test(hq.html));

section('3. "added your venue" and "asked to be your host": fixed subjects');
vphNotOursToken = async function () { return 'tok'; };
vpaSendEmail = async function (env, to, subject, html) { cap.push({ to: to, subject: subject, html: html }); return true; };
vphRead = async function (env, t, q) { if (t === 'venueplay_founding') return [{ contact_email: 'owner@pub.example.com' }]; return []; };
vhsSlotFree = async function () { return true; };
vhsStrictHit = async function () { return true; };
vphSelfTicket = async function () { return null; };
(async function () {
  var H = { host: { id: 'h1', trading_name: NASTY } };
  cap.length = 0;
  var ok = await vphSelfTellPub(ENV2, H, 'The Brand New Inn', 'l1', 'v1', 'pub@pub.example.com');
  check('added your venue: sent', ok === true && cap.length === 1, cap.length);
  check('added your venue: fixed subject, no host name and no pub name', cap[0] && cap[0].subject === 'A trivia host has added your venue to venueplay', cap[0] && cap[0].subject);
  check('added your venue: the name is in the body, capped', cap[0] && plain(cap[0].html).indexOf(capped) >= 0 && plain(cap[0].html).indexOf('0400 111 222') < 0, cap[0] && plain(cap[0].html).slice(0, 300));
  cap.length = 0;
  var r = await vphSelfAskOwner(ENV2, H, { id: 'v2', name: 'Paying Pub', founding_id: 'f1' });
  check('asked to be your host: sent', r === 'asked' && cap.length === 1, [r, cap.length]);
  check('asked to be your host: fixed subject', cap[0] && cap[0].subject === 'A trivia host has asked to be your host on venueplay', cap[0] && cap[0].subject);
  check('asked to be your host: name capped in the body, no number in it', cap[0] && plain(cap[0].html).indexOf(capped) >= 0 && plain(cap[0].html).indexOf('0400 111 222') < 0);
  cap.length = 0;
  var Q = { host: { id: 'h1', trading_name: "Sam's Quiz & Co" } };
  await vphSelfAskOwner(ENV2, Q, { id: 'v2', name: 'Paying Pub', founding_id: 'f1' });
  check('an apostrophe and an ampersand: plain in nothing but the HTML (escaped there)', cap[0] && /Sam&#39;s Quiz &amp; Co/.test(cap[0].html) && cap[0].subject.indexOf('Sam') < 0, cap[0] && cap[0].subject);
  cap.length = 0;
  await vphSelfTellPub(ENV2, { host: { id: 'h1', trading_name: '' } }, 'X Pub', 'l1', 'v1', 'pub@pub.example.com');
  check('no business name: the body says "A trivia host", the subject is the same fixed words', cap[0] && /A trivia host/.test(plain(cap[0].html)) && cap[0].subject === 'A trivia host has added your venue to venueplay');
  var noTag = (cap[0] && cap[0].html) || '';
  check('the subjects hold no dash and no capital V in venueplay', !/[–—]/.test('A trivia host has added your venue to venueplay' + 'A trivia host has asked to be your host on venueplay') && !/VenuePlay/.test(noTag));

  section('4. the leaving, last-day and wrap-up emails: a FREE host gets none, a PAYING host is unchanged');
  load('tools/rig-billing-worker.js');   // a clean Worker again, the stubs above gone
  function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
  var OWNER = U(1), MGR = U(2), PAYH = U(3), FREEH = U(4), FREEMONTH = U(5), PAUSED = U(6), NEVER = U(7), TEAMPAY = U(8), PUBHOST = U(9), NOEMAIL = U(10), TEAMFREE = U(11);
  var NOW = Date.now(), DAY = 86400000;
  var HID = { hPay: U(101), hFree: U(102), hMonth: U(103), hPaused: U(104), hNever: U(105), hNoEmail: U(106) };
  function ago(d) { return new Date(NOW - d * DAY).toISOString(); }
  function world() {
    DB = {}; sent.length = 0; FAIL = {};
    DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royalhotel.com.au', status: 'card_on_file' }];
    DB.vp_venues = [{ id: 'vA', name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active' }];
    DB.vp_venue_staff = [[OWNER, 'owner'], [MGR, 'manager'], [PAYH, 'host'], [FREEH, 'host'], [FREEMONTH, 'host'], [PAUSED, 'host'], [NEVER, 'host'], [TEAMPAY, 'host'], [PUBHOST, 'host'], [NOEMAIL, 'host'], [TEAMFREE, 'host']]
      .map(function (p, i) { return { id: 's' + i, auth_user_id: p[0], venue_id: 'vA', role: p[1], permissions: null }; });
    var em = { }; em[OWNER] = 'owner-login@royalhotel.com.au'; em[MGR] = 'manager@royalhotel.com.au'; em[PAYH] = 'paying@host.example'; em[FREEH] = 'free@host.example';
    em[FREEMONTH] = 'freemonth@host.example'; em[PAUSED] = 'paused@host.example'; em[NEVER] = 'never@host.example'; em[TEAMPAY] = 'teampay@host.example';
    em[PUBHOST] = 'pubhost@royalhotel.com.au'; em[TEAMFREE] = 'teamfree@host.example';
    DB.auth = Object.keys(em).map(function (k) { return { id: k, email: em[k] }; }).concat([{ id: NOEMAIL, phone: '61400000010' }]);
    DB.vp_host_accounts = [
      { id: HID.hPay, auth_user_id: PAYH, status: 'active', plan_on: true, trading_name: 'Paying Quiz' },
      { id: HID.hFree, auth_user_id: FREEH, status: 'active', plan_on: false, trading_name: 'Free Quiz' },
      { id: HID.hMonth, auth_user_id: FREEMONTH, status: 'active', plan_on: true, trading_name: 'Month Quiz' },
      { id: HID.hPaused, auth_user_id: PAUSED, status: 'paused', plan_on: true, trading_name: 'Paused Quiz' },
      { id: HID.hNever, auth_user_id: NEVER, status: 'active', plan_on: true, trading_name: 'Never Quiz' },
      { id: HID.hNoEmail, auth_user_id: NOEMAIL, status: 'active', plan_on: true, trading_name: 'No Email Quiz' }];
    DB.vp_host_events = [
      { id: 'e1', host_id: HID.hPay, action: 'host_manual_billing', detail: { to: true }, at: ago(90) },
      { id: 'e2', host_id: HID.hMonth, action: 'host_manual_billing', detail: { to: true }, at: ago(5) },
      { id: 'e3', host_id: HID.hPaused, action: 'host_manual_billing', detail: { to: true }, at: ago(90) },
      { id: 'e4', host_id: HID.hNoEmail, action: 'host_manual_billing', detail: { to: true }, at: ago(90) }];
    DB.vp_host_team = [{ id: 't1', host_id: HID.hPay, auth_user_id: TEAMPAY, display_name: 'Team', venue_ids: ['vA'] },
                       { id: 't2', host_id: HID.hFree, auth_user_id: TEAMFREE, display_name: 'Team', venue_ids: ['vA'] }];
  }
  world();
  var acct = DB.venueplay_founding[0];
  var to = await vpaAccountContacts(ENV, acct, 'vA');
  check('the billing contact, the owner and the manager are unchanged', to.indexOf('owner@royalhotel.com.au') >= 0 && to.indexOf('owner-login@royalhotel.com.au') >= 0 && to.indexOf('manager@royalhotel.com.au') >= 0, to);
  check('a PAYING host (active, plan on, first month over) still gets the copy', to.indexOf('paying@host.example') >= 0, to);
  check('a paying host\'s TEAM login still gets it', to.indexOf('teampay@host.example') >= 0, to);
  check('a host with the plan OFF gets none', to.indexOf('free@host.example') < 0, to);
  check('a host still in its FREE FIRST MONTH gets none', to.indexOf('freemonth@host.example') < 0, to);
  check('a PAUSED host gets none', to.indexOf('paused@host.example') < 0, to);
  check('a host whose plan start is not on record gets none (fails closed)', to.indexOf('never@host.example') < 0, to);
  check('a host a pub owner added free (no host account at all) gets none', to.indexOf('pubhost@royalhotel.com.au') < 0, to);
  check('a free host\'s team login gets none', to.indexOf('teamfree@host.example') < 0, to);
  check('a paying host with NO email on its login: no address, nothing thrown', to.every(function (a) { return a.indexOf('@') > 0; }) && to.length === 5, to);
  FAIL['vp_host_accounts:GET'] = 50;
  var down = await vpaAccountContacts(ENV, acct, 'vA');
  FAIL = {};
  check('the host tables cannot be read: no host copy, the pub still told', down.indexOf('paying@host.example') < 0 && down.indexOf('owner@royalhotel.com.au') >= 0 && down.indexOf('manager@royalhotel.com.au') >= 0, down);
  DB.vp_venue_staff = DB.vp_venue_staff.filter(function (r) { return r.role !== 'host'; });
  var nohost = await vpaAccountContacts(ENV, acct, 'vA');
  check('a pub with no host at all: the pub\'s own people, as before', nohost.length === 3 && nohost.indexOf('manager@royalhotel.com.au') >= 0, nohost);

  section('5. each send path, through the real sender: cancel, trial cancel, last day');
  var paths = [
    { name: 'a paid venue cancels (confirmation)', run: async function () { await vpaFireCancelConfirm(ENV, { venueId: 'vA', name: 'The Royal Hotel', account: DB.venueplay_founding[0], ends: '25 December', endTs: Date.now() + 5 * DAY, timezone: 'Australia/Sydney', startMs: Date.now() }); } },
    { name: 'a free-month venue cancels (trial cancel)', run: async function () { await vpaFireTrialCancelConfirm(Object.assign({}, ENV, { CANCEL_CONFIRM_EMAIL: 'on' }), { venue: DB.vp_venues[0], prow: { email: 'owner@royalhotel.com.au', first_signin_at: ago(10) }, account: DB.venueplay_founding[0], keepMs: Date.now() + 5 * DAY, startMs: Date.now() }); } }
  ];
  for (var i = 0; i < paths.length; i++) {
    world(); sent.length = 0;
    try { await paths[i].run(); } catch (e) { print('  note: ' + paths[i].name + ' threw ' + String(e).slice(0, 120)); }
    var rcpt = sent.reduce(function (a, m) { return a.concat(m.to || []); }, []);
    check(paths[i].name + ': the pub is emailed, the PAYING host is too', rcpt.indexOf('owner@royalhotel.com.au') >= 0 && rcpt.indexOf('paying@host.example') >= 0, rcpt);
    check(paths[i].name + ': no FREE host, free-month host, paused host or pub-added host is emailed', ['free@host.example', 'freemonth@host.example', 'paused@host.example', 'never@host.example', 'pubhost@royalhotel.com.au', 'teamfree@host.example'].every(function (a) { return rcpt.indexOf(a) < 0; }), rcpt);
  }
  var W = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  function body(name) { var i = W.indexOf('async function ' + name + '('); return i < 0 ? '' : W.slice(i, i + 9000); }
  check('the goodbye (last day) sweep gathers its addresses only through vpaAccountContacts', /vpaAccountContacts\(env, acct, v\.id\)/.test(body('vpaLastDaySweep')) && !/role=in\./.test(body('vpaLastDaySweep')));
  check('the cancel confirmation and the trial cancel confirmation do too', /vpaAccountContacts\(env, opts\.account, opts\.venueId\)/.test(body('vpaFireCancelConfirm')) && /vpaAccountContacts\(env, o\.account/.test(body('vpaFireTrialCancelConfirm')));
  check('and the one gatherer gates a host row on vphHostPaying', /s\.role === 'host' && !\(await vphHostPaying\(env, s\.auth_user_id\)\)/.test(body('vpaAccountContacts')));
  /* a failed host plan read is logged (no personal data), and still sends no host copy */
  var logged = []; var oldLog = console.log; console.log = function () { logged.push(Array.prototype.join.call(arguments, ' ')); };
  world(); FAIL['vp_host_accounts:GET'] = 50;
  var downPay = await vphHostPaying(ENV, PAYH);
  FAIL = {}; console.log = oldLog;
  check('a failed read inside vphHostPaying returns false AND leaves a log line without names or addresses', downPay === false && logged.some(function (l) { return /host paying/.test(l) && !/@|Quiz/.test(l); }), logged);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); fails++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) throw new Error('host emails neutral: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
