/* HELP DESK JUNK SORTING (row 581, 27 Nov 2026; migration 244, vp_help_tickets.junk).

   Part 1 runs the PURE rule (helpJunkReason) over a big set of real-looking emails: what a mail
   client or server actually puts in the headers and subject of an auto-reply, a bounce, a report,
   bulk mail and filtered spam, and the human emails that look like them and must NOT be caught.
   Part 2 runs the REAL email-in route (helpInboundEmail) and HQ routes on tools/rig-billing-worker.js:
   junk is kept as a closed ticket with a reason, nobody is alerted or thanked; a known venue, its
   domain, a player, a prospect, anyone with an earlier ticket, our own domains, and any lookup that
   fails are never junk; before migration 244 the email is an ordinary ticket, exactly as before;
   "Not junk" brings it back to Needs reply in one call, HQ only. Part 3 runs the HQ page's own
   view rule (vp-helpdesk-hq.js inView) on a fake DOM-free copy of its VIEWS logic.

   Run from the repo root:  jsc tools/test-help-junk.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var __rnd = 7;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); }, sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };
var URL = function (u) { var m = /^(https?:\/\/[^\/?#]+)([^?#]*)(\?[^#]*)?/.exec(String(u)); this.origin = m[1]; this.pathname = m[2] || '/'; var q = (m[3] || '').slice(1);
  this.searchParams = { get: function (k) { var hit = q.split('&').map(function (kv) { return kv.split('='); }).filter(function (kv) { return decodeURIComponent(kv[0]) === k; })[0]; return hit ? decodeURIComponent(hit[1] || '') : null; } }; };
var Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

var nextNo = 1001, NO_MIG244 = false, pushes = [];
var clock = Date.parse('2026-11-27T00:00:00Z');
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
helpNow = function () { return NOW(); };
var realFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) { pushes.push(url); return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(true); } });
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body);
    /* NO_MIG244: the database before migration 244 refuses a row naming junk, the way PostgREST does. */
    if (NO_MIG244 && 'junk' in o) return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"PGRST204","message":"Could not find the \'junk\' column of \'vp_help_tickets\' in the schema cache"}'); } });
    o.ticket_no = nextNo++; o.created_at = o.created_at || NOW(); o.updated_at = o.created_at;
    opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  return realFetch(url, opts);
};
function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9), OWNER_A = U(1), VA = U(101);
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body) { var h = { 'cf-connecting-ip': '203.0.113.1' }; if (user) h.Authorization = 'Bearer ' + user;
  return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
async function call(fn, user, body) { try { return await fn(req(user, body), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
function world() {
  DB = {}; sent.length = 0; FAIL = {}; pushes.length = 0; nextNo = 1001; NO_MIG244 = false;
  DB.venueplay_founding = [{ id: 'fA', contact_email: 'owner@royalhotel.com.au', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'fA', slug: 'royal', status: 'active', created_at: '2026-01-01T00:00:00Z' }];
  DB.vp_venue_staff = [{ auth_user_id: OWNER_A, venue_id: VA, role: 'owner' }];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
  DB.vp_players = [{ id: U(301), session_id: U(201), email: 'punter@gmail.com' }];
  DB.vp_prospects = [{ venue_id: null, founding_id: null, email: 'gm@sirloins.com.au', created_at: '2026-11-01T00:00:00Z' }];
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = [];
}
/* A parsed mail, as helpParseEmail hands it on (header names lower case). */
function M(o) { return { from: { email: o.email || 'stranger@example.com', name: o.name || '' }, title: o.subject || '', headers: o.headers || {}, text: o.body || '' }; }
function raw(o) {
  return ['From: ' + (o.from || '"Jo Bloggs" <jo@example.com>'), 'To: support@venueplay.com.au', 'Subject: ' + (o.subject || 'Help with the TV'),
    'Message-ID: ' + (o.mid || '<m' + (nextNo + Math.random()) + '@example.com>')].concat(o.headers || []).concat(['Content-Type: text/plain; charset=utf-8', '', o.body || 'The TV is blank.']).join('\r\n');
}
async function inbound(o) { return await helpInboundEmail({ to: 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw(o) }, ENV); }
function T(no) { return DB.vp_help_tickets.filter(function (t) { return t.ticket_no === no; })[0]; }

(async function () {
  print('PART 1: THE PURE RULE, REAL-LOOKING EMAILS');
  var JUNK = [
    ['Outlook auto reply, subject prefix only (no Auto-Submitted)', M({ subject: 'Automatic reply: Trivia night at your pub', headers: { 'x-auto-response-suppress': 'All' } }), 'auto_reply'],
    ['Outlook out of office prefix', M({ subject: 'Out of Office: Your venueplay account' }), 'auto_reply'],
    ['out of office reply prefix', M({ subject: 'Out of Office Reply: re trivia' }), 'auto_reply'],
    ['bare "Out of office" subject', M({ subject: 'Out of office' }), 'auto_reply'],
    ['Auto-Reply: prefix', M({ subject: 'Auto-Reply: Welcome to venueplay' }), 'auto_reply'],
    ['AutoReply: prefix, no space', M({ subject: 'AutoReply: hello' }), 'auto_reply'],
    ['Auto Response: prefix', M({ subject: 'Auto Response: Your sign-in link' }), 'auto_reply'],
    ['Automatic response: prefix', M({ subject: 'Automatic response: re ticket 1042' }), 'auto_reply'],
    ['Scandinavian Autosvar:', M({ subject: 'Autosvar: test' }), 'auto_reply'],
    ['OOO: prefix', M({ subject: 'OOO: back Monday' }), 'auto_reply'],
    ['Away from the office: prefix', M({ subject: 'Away from the office: Re your email' }), 'auto_reply'],
    ['Vacation reply: prefix', M({ subject: 'Vacation reply: Hi' }), 'auto_reply'],
    ['X-Autoreply header with a plain subject', M({ subject: 'Re: your venueplay account', headers: { 'x-autoreply': 'yes' } }), 'auto_reply'],
    ['X-Autorespond header', M({ subject: 'Thanks for your email', headers: { 'x-autorespond': 'Thanks for your email' } }), 'auto_reply'],
    ['X-AutoGenerated: Yes', M({ subject: 'Received', headers: { 'x-autogenerated': 'Yes' } }), 'auto_reply'],
    ['null Return-Path bounce', M({ subject: 'Your message could not be delivered', headers: { 'return-path': '<>' } }), 'bounce'],
    ['Return-Path with spaces < >', M({ subject: 'x', headers: { 'return-path': '< >' } }), 'bounce'],
    ['Exchange Undeliverable:', M({ name: 'Microsoft Outlook', email: 'exchange@pubgroup.com.au', subject: 'Undeliverable: Your venueplay login' }), 'bounce'],
    ['Undeliverable: from an ordinary-looking address', M({ email: 'it@pubgroup.com.au', subject: 'Undeliverable: re trivia' }), 'bounce'],
    ['Mail Delivery Subsystem name, Delivery Status Notification', M({ name: 'Mail Delivery Subsystem', email: 'bounces@mx.example.net', subject: 'Delivery Status Notification (Failure)' }), 'bounce'],
    ['Mail Delivery System name, Undelivered Mail', M({ name: 'Mail Delivery System', email: 'mail@mx2.example.net', subject: 'Undelivered Mail Returned to Sender' }), 'bounce'],
    ['Delivery Status Notification (Delay)', M({ subject: 'Delivery Status Notification (Delay)' }), 'bounce'],
    ['Mail delivery failed: returning message', M({ subject: 'Mail delivery failed: returning message to sender' }), 'bounce'],
    ['Returned mail: see transcript', M({ subject: 'Returned mail: see transcript for details' }), 'bounce'],
    ['Delivery has failed: (Exchange older)', M({ subject: 'Delivery has failed: Re your account' }), 'bounce'],
    ['failure notice (qmail)', M({ subject: 'failure notice' }), 'bounce'],
    ['Message not delivered:', M({ subject: 'Message not delivered: hello' }), 'bounce'],
    ['multipart/report of another type', M({ subject: 'Read: your account', headers: { 'content-type': 'multipart/report; report-type=x-unknown; boundary="b"' } }), 'report'],
    ['Feedback-ID bulk mail', M({ email: 'news@brewco.com.au', subject: 'Our summer range is here', headers: { 'feedback-id': '1.ap-southeast-2.abc:AmazonSES' } }), 'bulk'],
    ['X-Mailer MailChimp', M({ email: 'hello@kegking.com.au', subject: 'November specials', headers: { 'x-mailer': 'MailChimp Mailer - **CID1234**' } }), 'bulk'],
    ['X-Mailer Klaviyo', M({ subject: 'Last chance', headers: { 'x-mailer': 'Klaviyo' } }), 'bulk'],
    ['X-Campaign header', M({ subject: 'Hospitality expo', headers: { 'x-campaign': 'mailchimpabc.123' } }), 'bulk'],
    ['X-MC-User header', M({ subject: 'Hi', headers: { 'x-mc-user': 'abc123' } }), 'bulk'],
    ['SendGrid X-SG-EID', M({ subject: 'Webinar', headers: { 'x-sg-eid': 'xyz' } }), 'bulk'],
    ['Mailgun tag', M({ subject: 'Offer', headers: { 'x-mailgun-tag': 'promo' } }), 'bulk'],
    ['X-Spam-Flag: YES (SpamAssassin)', M({ subject: 'Grow your business today', headers: { 'x-spam-flag': 'YES' } }), 'spam_flag'],
    ['X-Spam: Yes (rspamd / Migadu)', M({ subject: 'SEO for pubs', headers: { 'x-spam': 'Yes' } }), 'spam_flag'],
    ['X-Spam-Status: Yes, score=9.1', M({ subject: 'Hello dear', headers: { 'x-spam-status': 'Yes, score=9.1 required=5.0' } }), 'spam_flag'],
  ];
  var HUMAN = [
    ['a person mentioning out of office, no colon prefix', M({ subject: 'Out of office next week, can you pause our account?' })],
    ['a reply about automatic replies', M({ subject: 'Re: Automatic replies on the TV not working' })],
    ['Automatic replies (word in the middle)', M({ subject: 'How do I turn off automatic replies to players' })],
    ['"Auto reply text for our members?" (no colon)', M({ subject: 'Auto reply text for our members?' })],
    ['Undelivered prizes (not a bounce prefix)', M({ subject: 'Undelivered prizes from last week' })],
    ['Delivery of our new TV', M({ subject: 'Delivery of our new TV is Friday' })],
    ['bounced in the middle', M({ subject: 'Our trivia night email bounced?' })],
    ['spam in the subject', M({ subject: 'Spam on our TV screen?' })],
    ['Oooh (not OOO)', M({ subject: 'Oooh love the new bingo' })],
    ['Outlook ordinary mail carries X-Auto-Response-Suppress', M({ subject: 'Question about billing', headers: { 'x-auto-response-suppress': 'All', 'x-mailer': 'Microsoft Outlook 16.0' } })],
    ['Apple Mail X-Mailer', M({ subject: 'Hi', headers: { 'x-mailer': 'Apple Mail (2.3774)' } })],
    ['iPhone Mail X-Mailer', M({ subject: 'Hi', headers: { 'x-mailer': 'iPhone Mail (21A)' } })],
    ['X-Spam-Status: No', M({ subject: 'Hi', headers: { 'x-spam-status': 'No, score=0.1' } })],
    ['X-Spam-Flag: NO', M({ subject: 'Hi', headers: { 'x-spam-flag': 'NO' } })],
    ['X-Spam: No', M({ subject: 'Hi', headers: { 'x-spam': 'No' } })],
    ['a normal Return-Path', M({ subject: 'Hi', headers: { 'return-path': '<jo@example.com>' } })],
    ['a name that is a person, delivery subject', M({ name: 'Sam Delivery', subject: 'Delivery tomorrow' })],
    ['Microsoft Outlook name, ordinary subject (test message)', M({ name: 'Microsoft Outlook', subject: 'Microsoft Outlook Test Message' })],
    ['empty headers, empty subject', M({ subject: '' })],
    ['text/plain content type', M({ subject: 'x', headers: { 'content-type': 'text/plain; charset=utf-8' } })],
    ['multipart/alternative is not a report', M({ subject: 'x', headers: { 'content-type': 'multipart/alternative; boundary=b' } })],
    ['empty X-Autoreply header value', M({ subject: 'x', headers: { 'x-autoreply': '  ' } })],
    ['X-AutoGenerated: No', M({ subject: 'x', headers: { 'x-autogenerated': 'No' } })],
    ['a person whose name contains Mail Delivery but subject is human', M({ name: 'Mail Delivery Subsystem', subject: 'hi there' })],
  ];
  JUNK.forEach(function (c) { var got = helpJunkReason(c[1]); check('JUNK ' + c[2] + ': ' + c[0], got === c[2], got); });
  HUMAN.forEach(function (c) { var got = helpJunkReason(c[1]); check('MAIN LIST: ' + c[0], got === '', got); });
  check('a mail with no headers object at all is not junk and does not throw', helpJunkReason({ from: { email: 'a@b.co' }, title: 'Hi' }) === '' && helpJunkReason(null) === '');
  var WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), WJ = /const HELP_JUNK_WORDS = (\{[\s\S]*?\n\});/.exec(WSRC);
  /* eval of the Worker's own constant from this repo (not outside input). */
  var JW = WJ ? eval('(' + WJ[1] + ')') : {};
  check('every reason code has HQ words in the Worker, and no other code exists', Object.keys(JW).sort().join() === 'auto_reply,bounce,bulk,report,spam_flag' && Object.keys(JW).every(function (k) { return JW[k].length > 5; }), JW);
  var MIG = readFile('venueplay-backend/supabase/venueplay-244-help-ticket-junk.sql');
  check('the migration CHECK allows exactly those codes plus empty', /junk in \('', 'auto_reply', 'bounce', 'report', 'bulk', 'spam_flag'\)/.test(MIG) && /add column if not exists junk text;/.test(MIG) && !/not null/i.test(MIG.split('add column')[1].split(';')[0]));

  print('PART 2: THE REAL EMAIL-IN ROUTE');
  world();
  var r = await inbound({ from: 'Away Bot <stranger@example.com>', subject: 'Automatic reply: Help with the TV' });
  var t = T(r.ticket_no);
  check('an unknown sender\'s auto-reply is KEPT as a ticket, sorted as junk', r.action === 'junk' && t && t.junk === 'auto_reply', [r, t]);
  check('it is closed, so it never sits in Needs reply or counts on the badge', t && t.status === 'closed' && !!t.closed_at, t);
  check('nobody is thanked and no staff alert email goes', sent.length === 0, sent.map(function (m) { return m.to + ' ' + m.subject; }));
  check('no push to a phone', pushes.length === 0, pushes);
  check('the ticket has a note saying why, in plain words', DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === t.id && /^Sorted into Junk: an automatic reply or out-of-office\./.test(n.body); }), DB.vp_help_ticket_notes);
  var bad = await call(helpAdminCount, ADMIN, {});
  check('the HQ badge does not count it', bad.body && bad.body.new === 0, bad.body);

  world();
  r = await inbound({ from: 'Jo <jo@example.com>', subject: 'Help with the TV' });
  check('an ordinary first email from an unknown person: a normal ticket, thanked, in Needs reply', r.action === 'ticket' && T(r.ticket_no).status === 'new' && !T(r.ticket_no).junk && sent.some(function (m) { return /jo@example.com/.test(String(m.to)); }), [r, sent.length]);

  world();
  r = await inbound({ from: 'Sam <owner@royalhotel.com.au>', subject: 'Automatic reply: your invoice' });
  check('a VENUE ACCOUNT\'s auto-reply is never junk (venue matched)', r.action === 'ticket' && !T(r.ticket_no).junk && T(r.ticket_no).venue_id === VA, [r, T(r.ticket_no)]);
  world();
  DB.venueplay_founding.push({ id: 'fG', contact_email: 'pubowner@gmail.com', status: 'card_on_file' });
  DB.vp_venues.push({ id: U(103), name: 'The Gmail Arms', founding_id: 'fG', slug: 'arms', status: 'active', created_at: '2026-01-02T00:00:00Z' });
  r = await inbound({ from: 'Owner <pubowner@gmail.com>', subject: 'Automatic reply: your invoice' });
  check('a venue account on FREE MAIL (no domain match possible) is never junk: the venue match alone protects it', r.action === 'ticket' && !T(r.ticket_no).junk && T(r.ticket_no).venue_id === U(103), [r, T(r.ticket_no)]);
  world();
  r = await inbound({ from: 'Bar Manager <bar@royalhotel.com.au>', subject: 'Out of Office: trivia' });
  check('someone else at a venue account\'s DOMAIN is never junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  r = await inbound({ from: 'Punter <punter@gmail.com>', subject: 'Automatic reply: thanks for playing' });
  check('a PLAYER\'s email is never junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  r = await inbound({ from: 'GM <gm@sirloins.com.au>', subject: 'Out of Office: venueplay' });
  check('a PROSPECT\'s email is never junk', r.action !== 'junk' && !T(r.ticket_no).junk, r);
  world();
  r = await inbound({ from: 'Other <events@sirloins.com.au>', subject: 'Out of Office: venueplay' });
  check('another address at a prospect\'s domain is never junk', r.action !== 'junk' && !T(r.ticket_no).junk, r);
  world();
  DB.vp_help_tickets.push({ id: U(501), ticket_no: 999, contact_email: 'stranger@example.com', status: 'closed', brand: 'venueplay', reply_token: 'zzzzzzzzzz' });
  r = await inbound({ from: 'Stranger <Stranger@Example.com>', subject: 'Automatic reply: hello' });
  check('anyone with an EARLIER TICKET (any case) is never junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  r = await inbound({ from: 'Staff <dean@gflam.com.au>', subject: 'Automatic reply: hi' });
  check('our own domains are never junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  FAIL['vp_players:GET'] = 5;
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hi' });
  check('a lookup that FAILS (players read refused) means NOT junk: fail closed', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  FAIL['vp_prospects:GET'] = 5;
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hi' });
  check('a failed prospects read means NOT junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  world();
  FAIL['venueplay_founding:GET'] = 9;
  r = await inbound({ from: 'Bot <bot@somecompany.com.au>', subject: 'Automatic reply: hi' });
  check('a failed venue-domain read means NOT junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);

  world();
  NO_MIG244 = true;
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hi' });
  t = T(r.ticket_no);
  check('BEFORE MIGRATION 244: the same auto-reply is an ordinary ticket, exactly as today (new, thanked)', r.action === 'ticket' && t && t.status === 'new' && !('junk' in t) && !t.closed_at && sent.some(function (m) { return /stranger@example.com/.test(String(m.to)); }), [r, t]);

  world();
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Undeliverable: your login', headers: [] });
  check('a bounce from a named server is junk (bounce)', r.action === 'junk' && T(r.ticket_no).junk === 'bounce', r);
  r = await inbound({ from: 'News <news@brewco.com.au>', subject: 'Summer range', headers: ['Feedback-ID: 1.abc:AmazonSES'] });
  check('bulk mail with Feedback-ID and no List-Unsubscribe is junk (bulk)', r.action === 'junk' && T(r.ticket_no).junk === 'bulk', r);
  r = await inbound({ from: 'Bot <seo@spammy.example>', subject: 'Rank #1 on Google', headers: ['X-Spam: Yes'] });
  check('mail the server flagged as spam is junk (spam_flag)', r.action === 'junk' && T(r.ticket_no).junk === 'spam_flag', r);
  r = await inbound({ from: 'Bot <x@other.example>', subject: 'Help', headers: ['Auto-Submitted: auto-replied'] });
  check('an Auto-Submitted reply is still IGNORED before any ticket (old rule unchanged)', r.action === 'ignored', r);

  print('PART 2b: NOT JUNK (HQ, one click)');
  world();
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: Help' });
  t = T(r.ticket_no);
  var owner = await call(helpAdminNotJunk, OWNER_A, { id: t.id });
  check('a venue login cannot use Not junk', owner.status === 403 && t.junk === 'auto_reply', owner);
  var nobody = await call(helpAdminNotJunk, null, { id: t.id });
  check('nobody signed in cannot either', nobody.status === 401 && t.junk === 'auto_reply', nobody);
  sent.length = 0;
  var nj = await call(helpAdminNotJunk, ADMIN, { id: t.id });
  check('HQ Not junk: back to open, closed_at cleared, junk set to empty (a person said so)', nj.status === 200 && t.status === 'open' && t.closed_at === null && t.junk === '', [nj, t]);
  check('Not junk sends no email', sent.length === 0, sent);
  check('Not junk is noted on the ticket with who did it, and audited', DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === t.id && n.body === 'Not junk: moved back to Needs reply by Dean'; }) &&
        (DB.vp_admin_audit || []).some(function (a) { return a.action === 'help_not_junk' && a.target === 'ticket:' + t.ticket_no && a.detail && a.detail.was === 'auto_reply'; }), DB.vp_admin_audit);
  var again = await call(helpAdminNotJunk, ADMIN, { id: t.id });
  check('a second tap changes nothing', again.status === 200 && again.body.unchanged === true, again);
  check('a ticket that is not there is a 404', (await call(helpAdminNotJunk, ADMIN, { id: U(999) })).status === 404);

  print('PART 3: THE HQ PAGE');
  var hq = readFile('venueplay/app/vp-helpdesk-hq.js');
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the Worker routes POST /admin/help/not-junk to helpAdminNotJunk', /path === '\/admin\/help\/not-junk'\)\s+return await helpAdminNotJunk\(request, env, json\)/.test(src));
  /* eval of the page's OWN two lines from this repo (not outside input), so the test runs the real view rule. */
  var views = /var VIEWS = (\[.*\]);/.exec(hq);
  var VIEWS = views ? eval(views[1]) : [];
  check('HQ has a Junk view after All', VIEWS.length === 5 && VIEWS[4][0] === 'junk' && VIEWS[4][1] === 'Junk', VIEWS);
  var iv = /function inView\(t, v\) \{[^\n]*\}/.exec(hq);
  var inView = iv ? eval('(' + iv[0] + ')') : function () { return null; };
  var J1 = { status: 'closed', junk: 'bounce' }, N1 = { status: 'new' }, C1 = { status: 'closed' }, R1 = { status: 'open', junk: '' };
  check('a junk ticket shows ONLY under Junk (not Needs reply, Closed or All)', inView(J1, 'junk') === true && inView(J1, 'needs') === false && inView(J1, 'closed') === false && inView(J1, 'all') === false);
  check('an ordinary ticket never shows under Junk, and shows where it did before', inView(N1, 'junk') === false && inView(N1, 'needs') === true && inView(N1, 'all') === true && inView(C1, 'closed') === true && inView(C1, 'junk') === false);
  check('a ticket a person said is Not junk (junk = "") is back in Needs reply', inView(R1, 'needs') === true && inView(R1, 'junk') === false);
  check('a junk ticket offers Not junk in place of Reopen', /t\.junk \? '<button class="mini" id="hdNotJunk">Not junk, move to Needs reply<\/button>'/.test(hq));
  check('the button posts to /admin/help/not-junk', /\$\("hdNotJunk"\)\.addEventListener\("click", function \(\) \{\s*post\("\/admin\/help\/not-junk", \{ id: t\.id \}\)/.test(hq));
  check('the ticket says it was sorted into Junk and why', /Sorted into Junk: ' \+ hdEsc\(JUNK_WORDS\[t\.junk\]/.test(hq));
  check('the empty Junk view has its own words', /junk: "No junk\. Automatic replies and bounces land here\."/.test(hq));
  check('no em dash in the new words', !/\u2014/.test(hq) && !/\u2014/.test(JSON.stringify(JW)) && !/\u2014/.test(MIG));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
