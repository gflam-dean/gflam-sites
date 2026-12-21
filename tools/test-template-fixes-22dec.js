/* FOUR TEMPLATE FIXES (templates check B3 of 22 Dec 2026; builds/full-audit-20dec/templates-check-B3-22dec.md breaks B3, B4, B5, B6).
   B3. The payment-coming-up email (vpaFireUpcomingEmail) subject used a spaced hyphen as a dash ("... is coming up - 12 January (A$..)").
       Now the colon form the host version uses: "Your venueplay payment is coming up: 12 January ($..)".
   B4. The members list weekly reminder (vpaRenderMembersReminder) printed "every undefined." when the day was not mon..sun. Now "every week."
   B5. The prospect reminder email, the trial-end note and the reminder texts printed "undefined" ("ends undefined", "runs until .",
       "undefined days left") when no end date was handed in. Now they say "ends soon" and "Not long left", never undefined, never an empty clause.
   B6. The host carry-on heading for a host with no trading name read "is no longer on your trivia host's host plan". Now "...host's plan".
       A named host still reads "Quiz Co A's host plan".
   RUNS the real billing Worker (tools/rig-billing-worker.js). Nothing leaves this process.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-template-fixes-22dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 600) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
load('tools/rig-billing-worker.js');
function plain(h) { return String(h).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/?(b|strong)>/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); }
var chain = Promise.resolve();
function step(name, fn) { chain = chain.then(fn).then(null, function (e) { check(name + ' threw: ' + e, false); }); }

/* ---- B3: the payment coming up subject ---- */
section('== B3. payment coming up: the subject uses a colon, never a spaced hyphen ==');
var INV = { id: 'in_1', number: 'ABC-0001', customer: 'cus_1', customer_email: 'owner@pub.com', amount_paid: 0, amount_due: 12000, next_payment_attempt: 1790000000,
  hosted_invoice_url: 'https://pay.example/y', billing_reason: 'subscription_cycle', lines: { data: [{ description: '40 x Founding Membership', amount: 12000, quantity: 40 }] } };
function inv(extra) { var c = JSON.parse(JSON.stringify(INV)); for (var k in (extra || {})) c[k] = extra[k]; return c; }
step('B3 dated', function () {
  sent.length = 0;
  return vpaFireUpcomingEmail(ENV, inv()).then(function () {
    var m = sent[sent.length - 1] || {};
    check('CONTROL: the reminder was sent', !!m.html && /payment is coming up/.test(m.subject || ''), m.subject);
    check('B3: the subject is "Your venueplay payment is coming up: <date> ($120.00)"', /^Your venueplay payment is coming up: .+ \(\$120\.00\)$/.test(m.subject || ''), m.subject);
    check('B3: no spaced hyphen in the subject', !/ - /.test(m.subject || ''), m.subject);
  });
});
step('B3 no date', function () {
  sent.length = 0;
  return vpaFireUpcomingEmail(ENV, inv({ next_payment_attempt: 0, period_end: 0 })).then(function () {
    var m = sent[sent.length - 1] || {};
    check('B3: with no date the subject is "Your venueplay payment is coming up ($120.00)", no stray colon', m.subject === 'Your venueplay payment is coming up ($120.00)', m.subject);
  });
});

/* ---- B4: the members reminder day word ---- */
section('== B4. members list reminder: the day word ==');
function mr(day) { return vpaRenderMembersReminder(ENV, { venueName: 'Fyshwick Hotel', firstName: 'Sam', day: day }); }
check('CONTROL: a set day reads "every Tuesday."', plain(mr('tue').html).indexOf('every Tuesday.') >= 0, plain(mr('tue').html));
['', undefined, null, 'xyz', 'TUE '].forEach(function (d) {
  var t = plain(mr(d).html);
  check('B4: day ' + JSON.stringify(d) + ' never prints "undefined"', t.indexOf('undefined') < 0, t);
});
check('B4: an unset day reads "every week."', plain(mr(undefined).html).indexOf('every week.') >= 0, plain(mr(undefined).html));

/* ---- B5: no end date ---- */
section('== B5. no end date: never "undefined", never "runs until ." ==');
function bad5(t) { return /undefined|null|NaN|until \.|ends \.| on \.|ends on\s*[.<]/.test(t); }
['early', 'last', 'final'].forEach(function (kind) {
  step('B5 reminder ' + kind, function () {
    return vpaRenderProspectReminder(ENV, { kind: kind, email: 'a@b.example', firstName: 'Sam', venueName: 'Fyshwick Hotel', endsWhen: '', endsWords: '', cardUrl: 'https://venueplay.com.au/c', cancelUrl: 'https://venueplay.com.au/x', stopUrl: 'https://venueplay.com.au/s' }).then(function (r) {
      var t = r ? plain(r.html) + ' | ' + r.subject : '';
      check('B5: reminder "' + kind + '", empty date: still renders', !!r, r);
      check('B5: reminder "' + kind + '", empty date: the subject does not end on a bare "ends"', !!r && !/\bends\s*$/.test(r.subject), r && r.subject);
      check('B5: reminder "' + kind + '", empty date: subject and body have no undefined or empty date clause', !!r && !bad5(t), t.slice(0, 900));
    });
  });
});
step('B5 reminder last no daysLeft', function () {
  return vpaRenderProspectReminder(ENV, { kind: 'early', email: 'a@b.example', venueName: 'Fyshwick Hotel', endsWhen: '', endsWords: '', cardUrl: 'c', cancelUrl: 'd' }).then(function (r) {
    var t = r ? plain(r.html) : '';
    check('B5: a missing days-left count never prints "undefined days left"', !!r && !/undefined|NaN/.test(t), t.slice(0, 600));
    return Promise.all(['early', 'mid', 'last'].map(function (k) { return vpaRenderProspectReminder(ENV, { kind: k, email: 'a@b.example', venueName: 'Fyshwick Hotel', endsWhen: '', endsWords: '', cardUrl: 'c', cancelUrl: 'd' }).then(function (q) { return q ? plain(q.html) : ''; }); })).then(function (all) {
      var joined = all.join(' | ');
      check('B5: no reminder says "Not long left of your" (reviewer SHOULD, 22 Dec), and the heading reads "Not long left in your first month" where it has one', !/Not long left of your/.test(joined) && /Not long left in your first month/.test(joined), joined.slice(0, 500));
    });
  });
});
step('B5 reminder with a date', function () {
  return vpaRenderProspectReminder(ENV, { kind: 'last', email: 'a@b.example', venueName: 'Fyshwick Hotel', endsWhen: 'this Sunday, 27 December', endsWords: 'Sun 27 Dec', daysLeft: 8, cardUrl: 'c', cancelUrl: 'd' }).then(function (r) {
    var t = plain(r.html);
    check('CONTROL: with a date the subject is unchanged: "Your first month at Fyshwick Hotel ends this Sunday, 27 December"', r.subject === 'Your first month at Fyshwick Hotel ends this Sunday, 27 December', r.subject);
    check('CONTROL: ...and the body says "ends this Sunday, 27 December" and "One week left"', t.indexOf('ends this Sunday, 27 December') >= 0 && t.indexOf('One week left') >= 0, t.slice(0, 500));
  });
});
step('B5 trial end', function () {
  var n = vpaRenderTrialEndNote(ENV, { venueName: 'Fyshwick Hotel', firstName: 'Sam', email: 'a@b.example', endsLong: '', endsShort: '', cardUrl: 'https://venueplay.com.au/c' });
  var t = plain(n.html) + ' | ' + n.subject;
  check('B5: trial-end note with no date: no undefined, no "runs until .", no "ends on ."', !bad5(t) && !/ends on\s*\./.test(t), t.slice(0, 900));
  check('B5: ...the subject is still a sentence', /^Your first month ends \S+/.test(n.subject) && n.subject.indexOf('undefined') < 0, n.subject);
  var g = vpaRenderTrialEndNote(ENV, { venueName: 'Fyshwick Hotel', firstName: 'Sam', email: 'a@b.example', endsLong: '29 December 2026', endsShort: '29 December', cardUrl: 'c' });
  check('CONTROL: trial-end note with a date: subject "Your first month ends 29 December", body "runs until 29 December 2026"', g.subject === 'Your first month ends 29 December' && plain(g.html).indexOf('runs until 29 December 2026') >= 0, g.subject);
});
['early', 'last', 'final'].forEach(function (kind) {
  var s = vpaReminderSmsText({ kind: kind, firstName: 'Sam', venueName: 'Fyshwick Hotel', endsWhen: '', stopUrl: 'https://venueplay.com.au/s' });
  check('B5: reminder text "' + kind + '", empty date: no undefined, no "ends ."', !!s && !/undefined|null|NaN/.test(s) && !/ends \./.test(s), s);
});
var un = vpaRenderUnsubNote(ENV, { venueName: 'Fyshwick Hotel', firstName: 'Sam', email: 'a@b.example', endsLong: '', endsShort: '', cardUrl: 'c' }), unt = plain(un.html) + ' | ' + un.subject;
check('B5: the unsubscribe note with no date: no undefined, no "runs until ."', !bad5(unt) && !/ends on\s*\./.test(unt) && /^Your first month ends \S+/.test(un.subject), unt.slice(0, 700));
var sd = vpaReminderSmsText({ kind: 'last', firstName: 'Sam', venueName: 'Fyshwick Hotel', endsWhen: 'on Sun 27 Dec', stopUrl: 'https://venueplay.com.au/s' });
check('CONTROL: reminder text with a date: "ends on Sun 27 Dec."', !!sd && sd.indexOf('ends on Sun 27 Dec.') >= 0, sd);

/* ---- B6: carry-on heading ---- */
section('== B6. host carry-on heading: "host\'s plan", never "host\'s host plan" ==');
function carry(host, via) { return vphCarryOnEmail(ENV, { host: host, venue: 'Fyshwick Hotel', games: 'trivia', price: '$3.00 a player a month', name: 'Sam Smith', via: via || 'hq' }); }
var h1 = plain(carry('').html), h2 = plain(carry('Quiz Co A').html), h3 = plain(carry('', 'host').html);
check('B6: no trading name, heading: "Fyshwick Hotel is no longer on your trivia host\'s plan"', h1.indexOf("Fyshwick Hotel is no longer on your trivia host's plan") >= 0, h1);
check('B6: no trading name: never "host\'s host plan"', h1.indexOf("host's host plan") < 0, h1);
check('CONTROL: named host heading is unchanged: "Fyshwick Hotel is no longer on Quiz Co A\'s host plan"', h2.indexOf("Fyshwick Hotel is no longer on Quiz Co A's host plan") >= 0, h2);
check('CONTROL: the body line still says "venueplay host plan" (no name)', h1.indexOf("is no longer on your trivia host's venueplay host plan, so your trivia host no longer runs") >= 0, h1);
check('CONTROL: host took it off: heading unchanged', h3.indexOf('Your trivia host has left venueplay at Fyshwick Hotel') >= 0, h3);

chain.then(function () { done(); }, function (e) { print('  FAIL chain: ' + e); bad++; done(); });
function done() {
  print('\n' + (bad ? 'FAILED: ' + bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error(bad + ' failed');
}
