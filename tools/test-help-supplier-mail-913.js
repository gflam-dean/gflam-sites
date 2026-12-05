/* SUPPLIER MAIL IS NOT SUPPORT, run for real (row 913, Dean 27 Nov 2026: "Can I stop getting instantly stuff
   in support?").

   Mail from instantly.ai / instantly.com (and real subdomains) goes to the audit log and nowhere else: no ticket,
   no Needs reply, no acknowledgement, no alert. It is kept whole, once per Message-ID. Everyone else, including
   look-alike domains and a customer whose display name says Instantly, is a ticket exactly as before. Instantly's
   positive-reply alert stays a sales lead.

   Runs the REAL helpInboundEmail of venueplay-api-FULL.js on tools/rig-billing-worker.js (fake PostgREST, fake Resend).
   Run from the repo root:  jsc tools/test-help-supplier-mail-913.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
var __rnd = 7;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); },
    sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };
var realFetch = globalThis.fetch, calls = [], pushes = [], clock = Date.parse('2026-11-27T00:00:00Z');
helpNow = function () { clock += 1000; return new Date(clock).toISOString(); };
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {}; calls.push(url);
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) { pushes.push(url);
    return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(true); } });
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body); o.created_at = o.created_at || helpNow(); opts = Object.assign({}, opts, { body: JSON.stringify(o) }); }
  return realFetch(url, opts);
};
var ADMIN = '60000000-0000-4000-8000-000000000009';
function world() {
  DB = {}; sent.length = 0; pushes.length = 0; calls.length = 0;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
  DB.vp_venue_staff = []; DB.venueplay_founding = []; DB.vp_venues = []; DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = []; DB.vp_admin_audit = [];
}
function mail(o) {
  return ['From: ' + o.from, 'To: ' + (o.to || 'support@venueplay.com.au')].concat(o.replyTo ? ['Reply-To: ' + o.replyTo] : [])
    .concat(['Subject: ' + (o.subject || 'Your receipt'), 'Date: Fri, 20 Nov 2026 09:55:00 +1000', 'Message-ID: ' + (o.mid || '<m@x>'),
    'Content-Type: text/plain; charset=utf-8', '', o.body || 'Thanks for your payment of $107.']).join('\r\n');
}
async function inbound(raw) { return await helpInboundEmail({ to: 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw }, ENV); }
function stored() { return (DB.vp_admin_audit || []).filter(function (r) { return r.action === 'help_supplier_mail'; }); }
function quiet() { return DB.vp_help_tickets.length === 0 && DB.vp_help_ticket_notes.length === 0 && sent.length === 0 && pushes.length === 0; }

(async function () {
  print('1. INSTANTLY MAIL IS KEPT AND NOBODY IS WOKEN');
  var senders = ['Joseph <joseph@instantly.ai>', 'support@instantly.ai', '"Amy" <amy@instantly.ai>', 'billing@instantly.com', 'Instantly <notifications@nt1.instantly.ai>',
    'Hector <HECTOR@Instantly.AI>', 'Receipts <invoice+statements@mail.instantly.ai>'];
  for (var i = 0; i < senders.length; i++) {
    world();
    var r = await inbound(mail({ from: senders[i], mid: '<s' + i + '@x>', subject: 'Payment failed ' + i }));
    check('"' + senders[i] + '" is filed as supplier mail', r.action === 'supplier' && r.supplier === 'instantly', r);
    check('  no ticket, no note, no acknowledgement, no push (' + senders[i] + ')', quiet(), { t: DB.vp_help_tickets.length, sent: sent.length, pushes: pushes.length });
    check('  one audit row holds it whole (' + senders[i] + ')', stored().length === 1 && stored()[0].detail.subject === 'Payment failed ' + i && stored()[0].detail.body.indexOf('$107') >= 0
      && stored()[0].detail.message_id === '<s' + i + '@x>' && /instantly/.test(stored()[0].detail.from) && stored()[0].detail.date.indexOf('20 Nov 2026') >= 0, stored()[0]);
    check('  no email left the Worker at all (' + senders[i] + ')', calls.filter(function (u) { return u.indexOf('api.resend.com') !== -1; }).length === 0, calls);
  }
  world();
  await inbound(mail({ from: 'Joseph <joseph@instantly.ai>', mid: '<dup@x>' }));
  var again = await inbound(mail({ from: 'Joseph <joseph@instantly.ai>', mid: '<dup@x>' }));
  check('the same Message-ID twice is stored once', stored().length === 1 && again.action === 'supplier' && again.duplicate === true, stored().length);
  await inbound(mail({ from: 'Joseph <joseph@instantly.ai>', mid: '<dup2@x>' }));
  check('a different Message-ID is a second row', stored().length === 2);
  world();
  var t1 = await inbound(mail({ from: 'joseph@instantly.ai', mid: '' }));
  check('mail with no Message-ID is still kept', stored().length === 1 && t1.action === 'supplier', t1);
  world();
  await inbound(mail({ from: 'joseph@instantly.ai', mid: '<big@x>', body: new Array(30000).join('x') }));
  check('a very long body is cut at 20,000 characters, not refused', stored().length === 1 && stored()[0].detail.body.length <= 20000, stored().length && stored()[0].detail.body.length);
  world();
  await inbound(mail({ from: 'joseph@instantly.ai', mid: '<rt@x>', subject: 'Re: hello (ticket 1050, ref ABCD-EFGH)', replyTo: 'someone@gmail.com' }));
  check('a ticket-tag subject or a Reply-To elsewhere changes nothing: still just stored', quiet() && stored().length === 1);
  world();
  var failed = await (async function () { var keep = vpaAudit; vpaAudit = async function () { return false; };
    var x = await inbound(mail({ from: 'joseph@instantly.ai', mid: '<f@x>' })); vpaAudit = keep; return x; })();
  // With 841 (help desk journey) a failed inbound email also sends ONE team alert ("An email could not be filed"); the sender still gets nothing.
  var failAlerts = sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; });
  check('if the store write fails the mail is not lost to a ticket-less silence: logged as failed, never acknowledged (the only mail is the team alert from 841)', failed.action === 'failed' && DB.vp_help_tickets.length === 0 && DB.vp_help_ticket_notes.length === 0 && pushes.length === 0 && sent.length === 1 && failAlerts.length === 1 && String(failAlerts[0].to).indexOf('instantly') === -1 && /could not be filed/.test(failAlerts[0].subject), [failed, sent.map(function (m) { return [m.to, m.subject]; })]);

  print('2. EVERYONE ELSE IS A TICKET, AS BEFORE');
  var others = [['Joe <joe@notinstantly.ai>', 'notinstantly.ai'], ['x@instantly.ai.evil.com', 'instantly.ai.evil.com'], ['x@evilinstantly.com', 'evilinstantly.com'],
    ['"Instantly Support" <pub@gmail.com>', 'display name'], ['"joseph@instantly.ai" <pub@gmail.com>', 'address inside the display name'],
    ['Instantly <x@instantly.net>', 'instantly.net'], ['x@instantly.ai.au', 'instantly.ai.au'], ['x@sub.notinstantly.com', 'sub.notinstantly.com']];
  for (var j = 0; j < others.length; j++) {
    world();
    var q = await inbound(mail({ from: others[j][0], mid: '<o' + j + '@x>', subject: 'Help with trivia ' + j, body: 'Our TV is stuck.' }));
    check(others[j][1] + ' is an ordinary ticket', q.action === 'ticket' && DB.vp_help_tickets.length === 1 && stored().length === 0, q);
  }
  world();
  var rp = await inbound(mail({ from: 'Pub <pub@gmail.com>', replyTo: 'joseph@instantly.ai', mid: '<rpl@x>', subject: 'Trivia question' }));
  check('a customer whose Reply-To says instantly.ai is still a ticket (From decides)', rp.action === 'ticket' && stored().length === 0, rp);

  print('3. THE LEAD STAYS A LEAD');
  world();
  var lead = await inbound(mail({ from: 'Instantly <notifications@nt1.instantly.ai>', mid: '<lead@x>', subject: 'kadmus may have sent a positive reply', body: 'You have a sales opportunity in the Unibox' }));
  check('an Instantly positive-reply alert is still a sales ticket, nothing stored as supplier', lead.action === 'ticket' && DB.vp_help_tickets[0].category === 'sales' && stored().length === 0, lead);
  world();
  var notlead = await inbound(mail({ from: 'Instantly <notifications@nt1.instantly.ai>', mid: '<nl@x>', subject: 'Your weekly summary', body: 'Sent 400 emails.' }));
  check('an Instantly notice that is not a lead is kept, not ignored away', notlead.action === 'supplier' && stored().length === 1, notlead);

  print('4. THE CODE');
  check('helpIsSupplierMail is false for an empty sender and for a normal customer', !helpIsSupplierMail({ from: { email: '' } }) && !helpIsSupplierMail({ from: { email: 'a@pub.com.au' } }));
  check('only instantly.ai and instantly.com (and their subdomains) are suppliers', ['a@instantly.ai', 'a@instantly.com', 'a@x.instantly.com'].every(function (e) { return helpSupplierOf({ from: { email: e } }) === 'instantly'; })
    && ['a@instantly.org', 'a@notinstantly.com', 'a@instantly.com.evil.io', 'a@gmail.com'].every(function (e) { return helpSupplierOf({ from: { email: e } }) === ''; }));
  print('5. THE ADDRESS IS THE LAST <...> PAIR');
  world();
  var hid = await inbound(mail({ from: '"a<b@instantly.ai>" <pub@gmail.com>', mid: '<hid@x>', subject: 'Trivia help', body: 'Our TV is stuck.' }));
  check('an angle bracket in the display name does not hide a customer (ticket from pub@gmail.com)', hid.action === 'ticket' && DB.vp_help_tickets.length === 1 && stored().length === 0 && DB.vp_help_tickets[0].contact_email === 'pub@gmail.com', { r: hid, t: DB.vp_help_tickets[0] });
  world();
  var mir = await inbound(mail({ from: '"x<y@gmail.com>" <b@instantly.ai>', mid: '<mir@x>', subject: 'Payment failed' }));
  check('the mirror case: real address b@instantly.ai is Instantly, stored not ticketed', mir.action === 'supplier' && mir.supplier === 'instantly' && quiet() && stored().length === 1, mir);
  var ha = { 'Name <a@b.com>': ['a@b.com', 'Name'], 'a@b.com': ['a@b.com', ''], '<a@b.com>': ['a@b.com', ''], '"Last, First" <a@b.com>': ['a@b.com', 'Last, First'],
    '"a<b@instantly.ai>" <pub@gmail.com>': ['pub@gmail.com', 'a<b@instantly.ai>'], '"x<y@gmail.com>" <b@instantly.ai>': ['b@instantly.ai', 'x<y@gmail.com>'], '': ['', ''] };
  Object.keys(ha).forEach(function (k) { var a = helpAddress(k); check('helpAddress(' + JSON.stringify(k) + ') = ' + ha[k][0], a.email === ha[k][0] && a.name === ha[k][1], a); });
  check('helpAddress of missing is empty, no throw', helpAddress(undefined).email === '' && helpAddress(null).email === '');

  print('\n' + (fails ? fails + ' OF ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED'));   // the one pass judge's words (tools/passwording.py)
  if (fails) throw new Error(fails + ' failed');
})().catch(function (e) { print('THREW ' + (e && e.stack || e)); throw e; });
