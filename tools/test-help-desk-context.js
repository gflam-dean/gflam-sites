/* THE TICKET'S CONTEXT BOX IN HQ (Jobs row 208, 5 Dec 2026): venueplay/app/vp-helpdesk-hq.js, run.

   "Venue and history" beside a ticket, filled from POST /admin/help/ticket-context (the Worker side is
   venueplay-backend/worker/help-ticket-context.test.js). Runs the page's own ctxHtml / ctxFill with a fake post:
   the three parts for a matched venue, "No venue matched", two or more venues listed and none picked, a failed check,
   every word escaped, the TV part only when the side panel's "Their TV" is not shown, an error or a Worker without
   the route leaves no box, a late answer never paints on the next ticket's box, and the wiring in openTicket.

   Run from the repo root:  jsc tools/test-help-desk-context.js
*/
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); fails++; } }
var SRC = readFile('venueplay/app/vp-helpdesk-hq.js');
var W = { document: { getElementById: function () { return null; }, addEventListener: function () {}, querySelector: function () { return null; } },
  location: { hash: '' }, addEventListener: function () {}, navigator: {} };
(new Function('window', 'setTimeout', SRC))(W, function () {});
var C = W.VPHelpdesk && W.VPHelpdesk._ctx;
function el() { var e = { innerHTML: '', hidden: true, classList: { remove: function (c) { if (c === 'hidden') e.hidden = false; } } }; return e; }
function settle() { for (var i = 0; i < 8; i++) drainMicrotasks(); }
function text(h) { return String(h).replace(/<[^>]*>/g, ' ').replace(/&middot;/g, '·').replace(/\s+/g, ' ').trim(); }

var FULL = { match: 'email', how: 'Matched by the email address they typed. Not checked.', possible: [],
  venue: { name: 'The <b>Local</b>', state: 'QLD', status: 'Active', prospect: false, billing: 'Group: Pubs & Co', plan_cap: 80, since: '2026-10-03T02:00:00Z', account_manager: 'Harry Smith', host: 'Quiz <Kings>' },
  tv: { never: false, at: '9:29 pm Sat 5 Dec 2026', ago: 'just now', old: false },
  history: { tickets: [{ ticket_no: 1042, subject: 'TV <script>alert(1)</script>', status: 'waiting', created_at: '2026-11-30T23:30:00Z' }],
    sent: [{ what: 'text', ticket_no: null, by: 'Sarah', at: '2026-11-20T00:00:00Z' }, { what: 'text', ticket_no: null, by: 'automatic', at: '2026-11-19T00:00:00Z', queued: true }, { what: 'email', ticket_no: 1042, by: 'Kayla "K"', at: '2026-11-07T03:00:00Z' }] } };

(function () {
  print('THE BOX, DRAWN');
  check('the page hands its context helpers to the test', !!(C && C.html && C.fill && C.day));
  if (!C) { print('1 FAILED'); return; }
  var h = C.html(FULL, true), t = text(h);
  check('three parts for a matched venue: Venue, History, TV last online', /<div class="lblk">Venue<\/div>[\s\S]*<div class="lblk">History<\/div>[\s\S]*<div class="lblk">TV last online<\/div>/.test(h), h);
  check('the venue lines: name, state and status, billing and plan cap, since, manager, host, how it matched',
    t.indexOf('QLD · Active') > 0 && t.indexOf('plan cap 80 players') > 0 && t.indexOf('With us since 3 Oct 2026') > 0 && t.indexOf('Account manager: Harry Smith') > 0 &&
    t.indexOf('Matched by the email address they typed. Not checked.') > 0, t);
  check('history: the earlier ticket with its status and Brisbane day, what we sent', t.indexOf('#1042') > 0 && t.indexOf('Waiting on them · 1 Dec 2026') > 0 &&
    t.indexOf('Sign-in link texted · Sarah · 20 Nov 2026') > 0 && t.indexOf('You emailed them on #1042') > 0, t);
  check('a text held for the morning says so', t.indexOf('Sign-in link texted, held for the morning · automatic · 19 Nov 2026') > 0 && t.indexOf('Sign-in link texted · Sarah') > 0, t);
  var hb = JSON.parse(JSON.stringify(FULL)); hb.how = 'Set by <HQ>';
  check('the how words come from the Worker, escaped; none given, none drawn', C.html(hb, true).indexOf('Set by &lt;HQ&gt;') > 0 &&
    (function () { var x = JSON.parse(JSON.stringify(FULL)); x.how = ''; return !/Matched|Not checked/.test(C.html(x, true)); })());
  check('TV: last heard from, Brisbane time and how long ago', t.indexOf('Last heard from 9:29 pm Sat 5 Dec 2026 (just now)') > 0, t);
  check('every word from the Worker is escaped (name, group, host, subject, who sent)', h.indexOf('<script>') < 0 && h.indexOf('<b>Local') < 0 && h.indexOf('Quiz <Kings>') < 0 &&
    h.indexOf('The &lt;b&gt;Local&lt;/b&gt;') > 0 && h.indexOf('Pubs &amp; Co') > 0 && h.indexOf('Kayla &quot;K&quot;') > 0, h);
  check('an earlier ticket opens like the side panel\'s (data-no)', /<button class="hdpast" data-no="1042">/.test(h), h);
  check('no em or en dash in the box', !/[–—]/.test(h));
  var noTv = C.html(FULL, false);
  check('the TV part is left out when the side panel already shows Their TV', noTv.indexOf('TV last online') < 0 && noTv.indexOf('History') > 0, noTv);
  var staffV = JSON.parse(JSON.stringify(FULL)); delete staffV.venue.account_manager; delete staffV.venue.host;
  check('staff (no manager or host in the answer): those lines are not drawn', !/Account manager|Hosted by/.test(C.html(staffV, true)));
  var never = JSON.parse(JSON.stringify(FULL)); never.tv = { never: true, at: '', ago: '', old: false };
  check('a TV that never connected says Never connected', text(C.html(never, true)).indexOf('TV last online Never connected') >= 0, text(C.html(never, true)));

  print('');
  print('NO MATCH, SEVERAL, FAILED, EMPTY');
  var none = { match: 'none', venue: null, possible: [], tv: null, history: { tickets: [], sent: [] } };
  var hn = C.html(none, true), tn = text(hn);
  check('a stranger: No venue matched, an empty history said plainly, no TV part', tn.indexOf('No venue matched.') > 0 && tn.indexOf('No earlier tickets and nothing sent before.') > 0 && hn.indexOf('TV last online') < 0, tn);
  var sev = { match: 'several', venue: null, possible: [{ name: 'Pub <North>', state: 'QLD' }, { name: 'Pub South', state: null }], tv: null, history: null };
  var hs = C.html(sev, true), ts = text(hs);
  check('two or more: both names listed, none picked, escaped', ts.indexOf('Two or more venues use this email or mobile, so none is picked:') > 0 && hs.indexOf('Pub &lt;North&gt; &middot; QLD') > 0 &&
    ts.indexOf('Pub South') > 0 && ts.indexOf('Matched by') < 0, ts);
  check('history null (its read failed): no History part', hs.indexOf('History') < 0);
  check('a failed check says so and names no venue', text(C.html({ match: 'failed', venue: null, possible: [], tv: null, history: null }, true)).indexOf('Could not check for a venue just now.') > 0);
  check('a bad date draws no date', C.day('nope') === '' && C.day(null) === '');

  print('');
  print('FILLING IT');
  var asked = [], e1 = el(), r1;
  C.fill({ id: 'T1', venue_id: null, brand: 'venueplay' }, e1, function (p, b) { asked.push([p, b]); return Promise.resolve({ ok: true, context: FULL }); }).then(function (x) { r1 = x; });
  settle();
  check('it asks the read-only route for this ticket by id', asked.length === 1 && asked[0][0] === '/admin/help/ticket-context' && JSON.stringify(asked[0][1]) === '{"id":"T1"}', asked);
  check('it fills the box and shows it, with the TV part (no venue on the ticket)', !e1.hidden && e1.innerHTML.indexOf('TV last online') > 0 && r1 === FULL, e1);
  var e1b = el();
  C.fill({ id: 'T1b', venue_id: 'V', brand: 'venueplay' }, e1b, function () { return Promise.resolve({ ok: true, context: FULL }); }); settle();
  check('a ticket with a venue (Their TV shown in the side panel): no second TV line', !e1b.hidden && e1b.innerHTML.indexOf('TV last online') < 0, e1b.innerHTML);
  [['an error answer', function () { return Promise.resolve({ error: 'Your role (viewer) is not permitted to do this.' }); }],
   ['a Worker without the route (404)', function () { return Promise.resolve({ error: 'The help desk is not on the Worker yet', notThere: true }); }],
   ['no answer at all', function () { return Promise.reject(new Error('offline')); }],
   ['a post that throws', function () { throw new Error('boom'); }],
   ['an answer with no context', function () { return Promise.resolve({ ok: true }); }]].forEach(function (c) {
    var e = el(); C.fill({ id: 'T2' }, e, c[1]); settle();
    check(c[0] + ': no box, nothing drawn', e.hidden && e.innerHTML === '', e);
  });
  var holdA, eA = el(), eB = el();
  C.fill({ id: 'A' }, eA, function () { return new Promise(function (res) { holdA = res; }); });
  C.fill({ id: 'B' }, eB, function () { return Promise.resolve({ ok: true, context: none }); }); settle();
  holdA({ ok: true, context: FULL }); settle();
  check('a late answer for ticket A lands on A\'s own box, never on B\'s', text(eB.innerHTML).indexOf('No venue matched.') > 0 && eB.innerHTML.indexOf('Local') < 0 && eA.innerHTML.indexOf('Local') > 0);

  print('');
  print('WIRING');
  check('the box is the ticket grid\'s third part, after the side panel, hidden until filled, open on a wide screen',
    /"<\/div><\/div>" \+\s*\n\s*'<details class="panel pad hdvbox hidden" id="hdCtx"' \+ \(ctxWide\(\) \? " open" : ""\) \+ "><\/details>" \+/.test(SRC));
  check('openTicket fills it after Their TV, and its earlier tickets open', /tvFill\(t, \$\("hdTv"\)\);[^\n]*\n\s*ctxFill\(t, \$\("hdCtx"\)\);[^\n]*\n\s*\$\("hdCtx"\)\.addEventListener\("click"/.test(SRC));
  check('the layout: under the side panel on a wide screen, under the reply on a phone',
    SRC.indexOf("'.hdtk>div:first-child{grid-row:1 / span 2}.hdtk>.hdvbox{grid-column:2;margin:0}'") > 0 &&
    SRC.indexOf("'@media (max-width:900px){.hdtk>div:first-child{grid-row:auto}.hdtk>.hdvbox{grid-column:auto}}'") > 0);
  check('long words wrap inside the box, and the summary shows a tap cue that turns when open',
    SRC.indexOf("'.hdvbox{min-width:0}.hdvbox .hdpast,.hdvbox .hdvl{overflow-wrap:anywhere}") > 0 &&
    SRC.indexOf('.hdvbox .hdcue::before{content:"\\\\25B8"') > 0 && SRC.indexOf('.hdvbox[open] .hdcue::before{content:"\\\\25BE"}') > 0 &&
    /<summary><span class="hdcue" aria-hidden="true"><\/span>Venue and history<\/summary>/.test(C.html(FULL, true)));
  check('ctxFill never looks #hdCtx up again (the race rule)', (function () { var f = SRC.slice(SRC.indexOf('function ctxFill('), SRC.indexOf('function ctxWide(')); return f.length > 100 && f.indexOf('$("hdCtx")') < 0 && f.indexOf('getElementById') < 0; })());

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
