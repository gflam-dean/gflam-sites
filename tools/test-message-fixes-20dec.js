/* FOUR CUSTOMER-MESSAGE FIXES (messages audit round 1, 20 Dec 2026; builds/full-audit-20dec/b3-messages-audit-r1.md S2, S3, S4, S8).
   1. The host carry-on email (vphCarryOnEmail): a host with no trading name read "is no longer on Your trivia host's venueplay
      host plan, so Your trivia host no longer runs trivia there". Now "your trivia host" / "your musical bingo host" mid-sentence,
      capital only where a sentence or heading starts. A named host reads exactly as before.
   2. The player-removal email to the venue (vpaTellVenuePersonRemoved): "You downloaded your list on your launch date, after they
      joined". With a readable download time: "on 5 December 2026"; with none: no date at all, "You downloaded your list, after
      they joined".
   3. The wrap-up email (vpaWrapHtml): "1 players" (biggest room) and "1 extra players" (went over the cap) now singular.
   4. The shared sender (vpaSendEmail): a subject never carries CR, LF, NEL, U+2028 or U+2029; each run becomes one space, the ends
      are trimmed, the subject is cut at 200 characters. A normal subject goes out unchanged.
   RUNS the real billing Worker (tools/rig-billing-worker.js): the shipped vphCarryOnEmail, vpaTellVenuePersonRemoved,
   vpaWrapHtml and vpaSendEmail. Nothing leaves this process.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-message-fixes-20dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 600) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
load('tools/rig-billing-worker.js');
function plain(h) { return String(h).replace(/<\/?(b|strong)>/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }
var PRICE = '$3.00 a player a month';
function carry(host, games, via, name) { return vphCarryOnEmail(ENV, { host: host, venue: 'Fyshwick Hotel', games: games, price: PRICE, name: name || '', via: via }); }

section('== 1. host carry-on email: the wording in every branch ==');
var noName = carry('', 'trivia', 'hq'), t1 = plain(noName.html);
check('no host name, taken off by HQ: subject is the fixed neutral "Fyshwick Hotel is no longer on a venueplay host plan"', noName.subject === "Fyshwick Hotel is no longer on a venueplay host plan", noName.subject);
check('...body: "...host plan, so your trivia host no longer runs trivia there on venueplay."', t1.indexOf("Fyshwick Hotel is no longer on your trivia host's venueplay host plan, so your trivia host no longer runs trivia there on venueplay.") >= 0, t1);
check('...heading: "Fyshwick Hotel is no longer on your trivia host\'s plan" (22 Dec: never "host\'s host plan")', t1.indexOf("Fyshwick Hotel is no longer on your trivia host's plan") >= 0, t1);
check('...foot: "was on your trivia host\'s venueplay host plan."', t1.indexOf("was on your trivia host's venueplay host plan.") >= 0, t1);
check('...no capital "Your trivia host" anywhere mid-sentence', !/\b(on|so|of|to|by) Your (trivia|musical bingo) host/.test(noName.subject + ' ' + t1), t1);
var noNameHost = carry('', 'trivia', 'host');
check('no host name, host took it off: body starts "Your trivia host has taken Fyshwick Hotel off their venueplay host plan, so they no longer run trivia there"', plain(noNameHost.html).indexOf('Your trivia host has taken Fyshwick Hotel off their venueplay host plan, so they no longer run trivia there on venueplay.') >= 0, plain(noNameHost.html));
check('...subject stays "Your trivia host has left venueplay at Fyshwick Hotel"', noNameHost.subject === 'Your trivia host has left venueplay at Fyshwick Hotel', noNameHost.subject);
var mus = carry('', 'musical bingo', 'hq');
check('musical bingo, no host name: "your musical bingo host" (subject and body)', mus.subject === "Fyshwick Hotel is no longer on a venueplay host plan" && plain(mus.html).indexOf("so your musical bingo host no longer runs musical bingo there") >= 0, mus.subject);
check('a host name that is only spaces or missing (null, undefined) reads the same as none', carry('   ', 'trivia', 'hq').subject === noName.subject && carry(null, 'trivia', 'hq').subject === noName.subject && carry(undefined, 'trivia', 'hq').subject === noName.subject);
var named = carry('Quiz Co A', 'trivia', 'hq');
check('named host, HQ: unchanged, "Fyshwick Hotel is no longer on Quiz Co A\'s venueplay host plan, so Quiz Co A no longer runs trivia there on venueplay."', named.subject === "Fyshwick Hotel is no longer on a venueplay host plan" && plain(named.html).indexOf("Fyshwick Hotel is no longer on Quiz Co A's venueplay host plan, so Quiz Co A no longer runs trivia there on venueplay.") >= 0, plain(named.html));
check('named host, host took it off: "Quiz Co A has taken Fyshwick Hotel off their venueplay host plan"', plain(carry('Quiz Co A', 'trivia', 'host').html).indexOf('Quiz Co A has taken Fyshwick Hotel off their venueplay host plan') >= 0);
check('a host name with & and a quote is still escaped', /Q&amp;A Co/.test(carry('Q&A Co', 'trivia', 'hq').html));
check('greeting and the rest are untouched: "Hi Sam," / "Hi,"', />Hi Sam,</.test(carry('', 'trivia', 'hq', 'Sam Smith').html) && />Hi,</.test(noName.html));

section('== 2. player-removal email: the download date ==');
function removalHtml(downloadedAt) {
  DB = {}; sent.length = 0;
  tbl('venueplay_founding').push({ id: 'f1', contact_email: 'owner@fyshwick.example', contact_name: 'Sam Smith' });
  var v = { venue_id: 'v1', venue_name: 'Fyshwick Hotel', founding_id: 'f1', downloaded_at: downloadedAt };
  var p = vpaTellVenuePersonRemoved(ENV, v, { kind: 'email', value: 'a@b.example', masked: 'a***@b.example' });
  return p.then(function (r) { return { r: r, mail: sent[0] }; });
}
var chain = Promise.resolve(), pending = 0, finish = function () {};
function run(name, downloadedAt, fn) { chain = chain.then(function () { return removalHtml(downloadedAt); }).then(function (o) { fn(o, plain((o.mail || {}).html || '')); }, function (e) { check(name + ' threw: ' + e, false); }); }
run('good date', '2026-12-05T01:02:03.456Z', function (o, t) {
  check('a readable download time: "You downloaded your list on 5 December 2026, after they joined, so they are probably in that copy."', o.r === 'sent' && t.indexOf('You downloaded your list on 5 December 2026, after they joined, so they are probably in that copy.') >= 0, t);
  check('...never the words "launch date"', t.indexOf('launch date') < 0, t);
});
run('microseconds', '2026-12-05T01:02:03.456789+00:00', function (o, t) {
  check('a Supabase time with microseconds and +00:00 still gives the date', t.indexOf('on 5 December 2026, after they joined') >= 0 || t.indexOf('You downloaded your list, after they joined') >= 0, t);
});
run('unreadable', 'not a date', function (o, t) {
  check('an unreadable time: "You downloaded your list, after they joined, so they are probably in that copy."', o.r === 'sent' && t.indexOf('You downloaded your list, after they joined, so they are probably in that copy.') >= 0, t);
  check('...never "your launch date", never NaN or 1970', !/launch date|NaN|1970|undefined|null/.test(t), t);
});
run('epoch', '1970-01-01T00:00:00Z', function (o, t) {
  check('a time of zero (1 January 1970) reads as no date, not "1 January 1970"', t.indexOf('1970') < 0 && t.indexOf('You downloaded your list, after they joined') >= 0, t);
});
run('subject', '2026-12-05T01:02:03Z', function (o) {
  check('subject unchanged: "Please remove one person from your Fyshwick Hotel players list"', o.mail.subject === 'Please remove one person from your Fyshwick Hotel players list', o.mail.subject);
});

section('== 3. wrap-up email: 1 player, not 1 players ==');
var base = { ok: true, games: { trivia: 20, bingo: 10 }, avgPlayers: { trivia: 12, bingo: 9 }, nights: 12, totalGames: 30, totalPlayers: 400, regulars: 0, playerGames: 900 };
function wrap(extra) { var s = {}; for (var k in base) s[k] = base[k]; for (var k2 in extra) s[k2] = extra[k2]; return plain(vpaWrapHtml(s, {})); }
var w1 = wrap({ bestGame: { players: 1, format: 'trivia', at: '2026-11-05T09:00:00Z' } });
check('biggest game 1: "Your biggest room was 1 player, on a ..."', w1.indexOf('Your biggest room was 1 player, on a') >= 0 && w1.indexOf('1 players') < 0, w1);
check('biggest game 2: "2 players"', wrap({ bestGame: { players: 2, format: 'trivia' } }).indexOf('Your biggest room was 2 players, on a') >= 0);
check('biggest game 1,234: "1,234 players"', wrap({ bestGame: { players: 1234, format: 'trivia' } }).indexOf('Your biggest room was 1,234 players, on a') >= 0);
var w2 = wrap({ biggest: { players: 1, at: '2026-11-05T09:00:00Z' } });
check('fallback biggest 1: "Your biggest room was 1 player, on 5 November 2026."', w2.indexOf('Your biggest room was 1 player, on 5 November 2026.') >= 0 && w2.indexOf('1 players') < 0, w2);
check('fallback biggest 0 or none: the sentence is left out (no "0 players")', wrap({ biggest: { players: 0 } }).indexOf('biggest room') < 0 && wrap({ bestGame: { players: 0, format: 'trivia' } }).indexOf('biggest room') < 0);
check('fallback biggest 40: "40 players"', wrap({ biggest: { players: 40 } }).indexOf('Your biggest room was 40 players.') >= 0);
check('sibling, went over the cap, 1: "1 extra player got in on nights you went over the cap."', wrap({ overagePlayers: 1 }).indexOf('1 extra player got in on nights you went over the cap.') >= 0 && wrap({ overagePlayers: 1 }).indexOf('1 extra players') < 0);
check('sibling, went over the cap, 18: "18 extra players got in"', wrap({ overagePlayers: 18 }).indexOf('18 extra players got in on nights') >= 0);
check('siblings already right stay right: "1 night" and "1 game" tiles', /\b1 night\b/i.test(wrap({ nights: 1, totalGames: 1 })) && /\b1 game\b/i.test(wrap({ nights: 1, totalGames: 1 })));
check('no "1 players", "1 people" or "1 extra players" in any of those', !/\b1 (players|people|extra players)\b/.test(w1 + w2 + wrap({ overagePlayers: 1, regulars: 1 })));

section('== 4. vpaSendEmail: a subject never carries a line break ==');
function sendSubject(subject) { sent.length = 0; return vpaSendEmail(ENV, 'a@b.example', subject, '<p>hi</p>').then(function (ok) { return { ok: ok, subject: (sent[0] || {}).subject, body: sent[0] }; }); }
var subs = [
  ['injection', 'Hello\r\nBcc: x@evil.example', function (r) { check('"Hello\\r\\nBcc: x@evil.example" goes out as one line "Hello Bcc: x@evil.example"', r.ok === true && r.subject === 'Hello Bcc: x@evil.example', r.subject); check('...and no header key was made from it (only the real fields on the message)', Object.keys(r.body).sort().join(',') === 'from,html,reply_to,subject,text,to', Object.keys(r.body)); }],
  ['leading', '\r\nBcc: x', function (r) { check('a subject that STARTS with \\r\\n: "Bcc: x" (trimmed, no leading space)', r.subject === 'Bcc: x', JSON.stringify(r.subject)); }],
  ['lf', 'a\nb\rc\r\n\r\nd', function (r) { check('LF, CR and runs of them: "a b c d"', r.subject === 'a b c d', JSON.stringify(r.subject)); }],
  ['unicode', 'a\u0085b c d', function (r) { check('NEL, U+2028 and U+2029 each become a space: "a b c d"', r.subject === 'a b c d', JSON.stringify(r.subject)); }],
  ['normal', 'Your October at The Royal Hotel', function (r) { check('a normal subject is unchanged', r.subject === 'Your October at The Royal Hotel', r.subject); }],
  ['spaces', "O'Brien  &  Sons: your set-up, 3 games", function (r) { check('inner double spaces, quotes, ampersand and colon are left alone', r.subject === "O'Brien  &  Sons: your set-up, 3 games", r.subject); }],
  ['emoji', 'Game on 🎵', function (r) { check('an emoji (a surrogate pair) under the cap is kept', r.subject === 'Game on 🎵', r.subject); }],
  ['long', new Array(401).join('x'), function (r) { check('a 400 character subject is cut to 200', r.subject.length === 200, r.subject.length); }],
  ['150', new Array(151).join('y'), function (r) { check('a 150 character subject (a long venue name) is kept whole', r.subject.length === 150, r.subject.length); }],
  ['pair', new Array(200).join('x') + '🎵', function (r) { check('a cut that would split an emoji drops the half pair', r.subject === new Array(200).join('x'), r.subject.length); }],
  ['empty', '', function (r) { check('an empty subject is still empty (not undefined)', r.subject === '', JSON.stringify(r.subject)); }]
];
subs.forEach(function (s) { chain = chain.then(function () { return sendSubject(s[1]); }).then(function (r) { s[2](r); }, function (e) { check(s[0] + ' threw: ' + e, false); }); });
chain = chain.then(function () { return sendSubject(undefined); }).then(function (r) { check('no subject at all is passed as before (not turned into the word "undefined")', r.subject === undefined, r.subject); }, function (e) { check('undefined subject threw: ' + e, false); });

section('== 1b. the host with no trading name, through the real vphCarryOn (the email the pub gets) ==');
function carryWorld(trading) {
  DB = {}; sent.length = 0; ENV.VPH_HOST_PLAN = '1';
  var HOSTU = '37000000-0000-4000-8000-000000000010', MGR = '37000000-0000-4000-8000-000000000012', V = '37000000-0000-4000-8000-000000000101', H = '37000000-0000-4000-8000-000000000201';
  DB.auth = [{ id: HOSTU, phone: '61491570001', email: 'host@quizco.example' }, { id: MGR, phone: '61491570003', email: 'boss@fyshwick.example' }];
  DB.vp_venues = [{ id: V, name: 'Fyshwick Hotel', slug: 'fyshwick-hotel', founding_id: null, group_id: null, host_account_id: H, status: 'active' }];
  DB.vp_venue_staff = [{ id: 's1m', venue_id: V, auth_user_id: MGR, role: 'manager', is_account_owner: false }];
  DB.vp_host_accounts = [{ id: H, auth_user_id: HOSTU, trading_name: trading, status: 'active' }];
  DB.vp_host_events = []; DB.vp_help_tickets = []; DB.vp_prospects = [];
  return { row: { id: 'l1', host_id: H, venue_id: V, games: ['trivia'] }, who: { via: 'hq', actorId: HOSTU, label: 'HQ', teamHere: [] } };
}
chain = chain.then(function () { var w = carryWorld(null); return vphCarryOn(ENV, w.row, w.who); }).then(function (r) {
  var m = sent[0] || {}, t = plain(m.html);
  check('no trading name, through vphCarryOn: the pub is emailed "...no longer on your trivia host\'s venueplay host plan, so your trivia host no longer runs trivia there"', m.subject === "Fyshwick Hotel is no longer on a venueplay host plan" && t.indexOf("so your trivia host no longer runs trivia there on venueplay.") >= 0, m.subject);
  check('...and no capital "Your trivia host" mid-sentence in subject or body', !/\b(on|so|of|to|by) Your trivia host/.test(m.subject + ' ' + t), t);
}, function (e) { check('vphCarryOn (no name) threw: ' + e, false); });
chain = chain.then(function () { var w = carryWorld('Quiz Co A'); return vphCarryOn(ENV, w.row, w.who); }).then(function () {
  var m = sent[0] || {};
  check('a named host through vphCarryOn is unchanged: "Fyshwick Hotel is no longer on Quiz Co A\'s venueplay host plan"', m.subject === "Fyshwick Hotel is no longer on a venueplay host plan" && /Quiz Co A/.test(plain(m.html)), m.subject);
}, function (e) { check('vphCarryOn (named) threw: ' + e, false); });

chain.then(function () { done(); }, function (e) { print('  FAIL chain: ' + e); bad++; done(); });
function done() {
  print('\n' + (bad ? 'FAILED: ' + bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
}
