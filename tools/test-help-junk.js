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

var nextNo = 1001, NO_MIG244 = false, pushes = [], THROWN = {}, ACCOUNT_GUARD_SEES_NOTHING = false;
var clock = Date.parse('2026-11-27T00:00:00Z');
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
helpNow = function () { return NOW(); };
var realFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) { pushes.push(url); return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
  /* THROWN[table] = n: the next n direct one-row reads of that table THROW (a network failure), not answer an error. */
  var th = /\/rest\/v1\/([a-z_]+)\?/.exec(url);
  if (th && THROWN[th[1]] > 0 && (opts.method || 'GET') === 'GET' && /&limit=1$/.test(url)) { THROWN[th[1]]--; return Promise.reject(new Error('network down')); }
  /* ACCOUNT_GUARD_SEES_NOTHING: the junk guard's own exact-address account read answers [] (the caller's venue match is then
     the only layer left, so a check can show that layer protects a venue account on its own). */
  if (ACCOUNT_GUARD_SEES_NOTHING && /\/rest\/v1\/venueplay_founding\?or=/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); } });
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
  DB = {}; sent.length = 0; FAIL = {}; THROWN = {}; ACCOUNT_GUARD_SEES_NOTHING = false; pushes.length = 0; nextNo = 1001; NO_MIG244 = false;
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
async function inbound(o) { return await helpInboundEmail({ to: o.to || 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw(o) }, ENV); }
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
  check('every reason code has HQ words in the Worker, and no other code exists', Object.keys(JW).sort().join() === 'auto_reply,bounce,bulk,manual,report,spam_flag' && Object.keys(JW).every(function (k) { return JW[k].length > 5; }), JW);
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
  ACCOUNT_GUARD_SEES_NOTHING = true;   // only the caller's venue match is left to protect it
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

  print('PART 2a: REVIEW FIXES (27 Nov 2026)');
  /* JUNK NEVER ALERTS (Dean, 8 Dec 2026: "I'm getting alerts and then finding stuff in junk"). Bulk and spam-flagged junk
     alerted the team from 27 Nov to 8 Dec; now every reason is silent: no staff email, no push, no thank-you. */
  function alerts() { return sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; }); }
  function thanked(addr) { return sent.some(function (m) { return String(m.to).toLowerCase().indexOf(addr) !== -1; }); }
  var WASLOUD = [
    ['a real sales email sent from HubSpot', { from: 'Kate <kate@brewcrew.com.au>', subject: 'Trivia for our 4 venues?', headers: ['X-Mailer: HubSpot'] }, 'bulk'],
    ['a real email from Salesforce Marketing Cloud', { from: 'Ops <ops@pubgroup.net.au>', subject: 'Pricing for the group', headers: ['X-Mailer: Salesforce Marketing Cloud'] }, 'bulk'],
    ['a transactional email through Postmark', { from: 'Bookings <bookings@tableapp.com.au>', subject: 'Question about your integration', headers: ['X-Mailer: Postmark'] }, 'bulk'],
    ['a web contact form sent through Amazon SES (Feedback-ID)', { from: 'Form <form@thepub.com.au>', subject: 'New enquiry from your website', headers: ['Feedback-ID: 1.ap-southeast-2.xyz:AmazonSES'] }, 'bulk'],
    ['a real "cannot sign in, urgent" the filter flagged as spam', { from: 'Mel <mel@thecornerpub.com.au>', subject: 'Cannot sign in tonight, urgent', headers: ['X-Spam-Flag: YES'] }, 'spam_flag'],
  ];
  for (var li = 0; li < WASLOUD.length; li++) {
    world();
    var lc = WASLOUD[li], laddr = /<([^>]+)>/.exec(lc[1].from)[1];
    r = await inbound(lc[1]);
    t = T(r.ticket_no);
    check('SILENT junk (' + lc[2] + '): ' + lc[0] + ': sorted into Junk, NO alert email to the team, the sender is NOT thanked',
      r.action === 'junk' && r.alerted === false && t && t.junk === lc[2] && t.status === 'closed' && alerts().length === 0 && sent.length === 0 && !thanked(laddr),
      [r, t && t.junk, sent.map(function (m) { return m.to + ' | ' + m.subject; })]);
    check('its note says no alert and no automatic reply', DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === t.id && /^Sorted into Junk: .*\. No alert and no automatic reply\. "Not junk" puts it back in Needs reply\.$/.test(n.body); }) &&
      !DB.vp_help_ticket_notes.some(function (n) { return /alerted/.test(n.body); }), DB.vp_help_ticket_notes);
  }
  var QUIET = [
    ['an out-of-office', { from: 'Away <away@example.com>', subject: 'Out of Office: your account' }, 'auto_reply'],
    ['a bounce', { from: 'Server <it@example.com>', subject: 'Undeliverable: your login' }, 'bounce'],
    ['a report', { from: 'Robot <robot@example.com>', subject: 'Read: your account', headers: [] , ct: true }, 'report'],
  ];
  for (var qi = 0; qi < QUIET.length; qi++) {
    world();
    var qc = QUIET[qi];
    r = await helpTicketFromEmail(ENV, 'support@help.venueplay.com.au', M({ email: /<([^>]+)>/.exec(qc[1].from)[1], name: 'x', subject: qc[1].subject,
      headers: qc[1].ct ? { 'content-type': 'multipart/report; report-type=x-unknown; boundary="b"' } : {} }));
    check('SILENT junk (' + qc[2] + '): ' + qc[0] + ': no alert, no thank-you, no push', r.action === 'junk' && T(r.ticket_no).junk === qc[2] && sent.length === 0 && pushes.length === 0, [r, sent.map(function (m) { return m.to + ' | ' + m.subject; })]);
  }

  /* SHOULD 1: more never-junk addresses (each one fail-closed read), and PartyPlay mail, which has no venue or prospect match. */
  var KNOWN = [
    ['a venue account\'s INVOICE address', function () { DB.venueplay_founding.push({ id: 'fI', contact_email: 'x@other.com.au', invoice_email: 'books@freshbooks-agent.com', status: 'card_on_file' }); }, 'books@freshbooks-agent.com'],
    ['a venue account\'s UNCONFIRMED new address', function () { DB.venueplay_founding.push({ id: 'fU', contact_email: 'y@other.com.au', unverified_email: 'newowner@gmail.com', status: 'card_on_file' }); }, 'newowner@gmail.com'],
    ['a group\'s BILLING address', function () { DB.vp_venue_groups = [{ id: 'g1', billing_email: 'ap@hotelgroup.com.au' }]; }, 'ap@hotelgroup.com.au'],
    ['a marketing login\'s NOTIFY address', function () { DB.vp_venue_staff.push({ auth_user_id: U(7), venue_id: VA, role: 'marketing', notify_email: 'social@agency.com.au' }); }, 'social@agency.com.au'],
    ['someone on a venue\'s MEMBERS LIST', function () { DB.vp_members = [{ id: 'm1', roster_id: 'r1', email: 'member@outlook.com' }]; }, 'member@outlook.com'],
    ['a KNOWN PLAYER', function () { DB.vp_known_players = [{ id: 'k1', email: 'known@yahoo.com' }]; }, 'known@yahoo.com'],
  ];
  for (var ki = 0; ki < KNOWN.length; ki++) {
    world(); KNOWN[ki][1]();
    r = await inbound({ from: 'Bot <' + KNOWN[ki][2].toUpperCase() + '>', subject: 'Automatic reply: hi' });
    check('never junk: ' + KNOWN[ki][0] + ' (any case)', r.action === 'ticket' && !T(r.ticket_no).junk, [r, T(r.ticket_no)]);
  }
  world();
  DB.pp_licences = [{ id: 'l1', code: 'QZXKMP', buyer_email: 'partymum@gmail.com', status: 'paid' }];
  r = await inbound({ to: 'support@help.partyplay.com.au', from: 'Mum <partymum@gmail.com>', subject: 'Automatic reply: your party' });
  check('PartyPlay: a PARTYPLAY BUYER\'s auto-reply is never junk', r.action === 'ticket' && T(r.ticket_no).brand === 'partyplay' && !T(r.ticket_no).junk, [r, T(r.ticket_no)]);
  world();
  DB.venueplay_founding.push({ id: 'fG2', contact_email: 'pubowner@gmail.com', status: 'card_on_file' });
  r = await inbound({ to: 'support@help.partyplay.com.au', from: 'Sam <PubOwner@gmail.com>', subject: 'Automatic reply: party' });
  check('PartyPlay: a venue ACCOUNT (free mail, so no domain guard) writing to PartyPlay is never junk (no venue match on that brand)', r.action === 'ticket' && T(r.ticket_no).brand === 'partyplay' && !T(r.ticket_no).junk, [r, T(r.ticket_no)]);
  world();
  r = await inbound({ to: 'support@help.partyplay.com.au', from: 'Bot <bot@robots.example>', subject: 'Automatic reply: party' });
  check('PartyPlay: a stranger\'s auto-reply IS junk there too', r.action === 'junk' && T(r.ticket_no).brand === 'partyplay' && T(r.ticket_no).junk === 'auto_reply', [r, T(r.ticket_no)]);
  world();
  FAIL['pp_licences:GET'] = 5;
  r = await inbound({ to: 'support@help.partyplay.com.au', from: 'Bot <bot@robots.example>', subject: 'Automatic reply: party' });
  check('PartyPlay: a failed buyers read means NOT junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  var GUARDTABLES = ['vp_venue_groups', 'vp_venue_staff', 'vp_members', 'vp_known_players'];
  for (var gi = 0; gi < GUARDTABLES.length; gi++) {
    world(); FAIL[GUARDTABLES[gi] + ':GET'] = 5;
    r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hi' });
    check('a failed ' + GUARDTABLES[gi] + ' read means NOT junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);
  }

  /* SHOULD 2: an earlier JUNK ticket is not a ticket history; one a person said was Not junk still is. */
  world();
  DB.vp_help_tickets.push({ id: U(502), ticket_no: 998, contact_email: 'stranger@example.com', status: 'closed', brand: 'venueplay', junk: 'auto_reply', reply_token: 'zzzzzzzzzz' });
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hello again' });
  check('a robot\'s SECOND auto-reply stays junk (its earlier ticket was junk)', r.action === 'junk' && T(r.ticket_no).junk === 'auto_reply' && sent.length === 0, [r, sent.length]);
  world();
  DB.vp_help_tickets.push({ id: U(503), ticket_no: 997, contact_email: 'stranger@example.com', status: 'open', brand: 'venueplay', junk: '', reply_token: 'zzzzzzzzzz' });
  r = await inbound({ from: 'Jo <stranger@example.com>', subject: 'Automatic reply: hello again' });
  check('a person with an earlier ticket HQ said was Not junk (junk "") is never junk', r.action === 'ticket' && !T(r.ticket_no).junk, r);

  /* SHOULD 5: a lookup that THROWS (network), not one that answers an error, also means not junk. */
  world();
  THROWN.vp_known_players = 1;
  r = await inbound({ from: 'Bot <stranger@example.com>', subject: 'Automatic reply: hi' });
  check('a lookup that THROWS (the fetch itself fails) means NOT junk: fail closed', r.action === 'ticket' && !T(r.ticket_no).junk && THROWN.vp_known_players === 0, [r, THROWN]);

  /* NICE: the alert email carries Auto-Submitted, and our own alert is still dropped if it ever comes back in.
     (An ordinary ticket now: junk sends no alert at all since 8 Dec 2026.) */
  world();
  r = await inbound({ from: 'Mel <mel@thecornerpub.com.au>', subject: 'Cannot sign in tonight, urgent' });
  var al = alerts();
  check('the staff alert email carries Auto-Submitted: auto-generated (an out-of-office cannot answer the sender)', al.length === 1 && al[0].headers['Auto-Submitted'] === 'auto-generated', al.map(function (m) { return m.headers; }));
  check('and it still carries X-VP-Help: alert, so helpIgnoreEmail drops it if it comes back in',
    al.length === 1 && al[0].headers['X-VP-Help'] === 'alert' && helpIgnoreEmail({ from: { email: 'someone@thepub.com.au' }, headers: { 'x-vp-help': 'alert', 'auto-submitted': 'auto-generated' }, title: 'x' }) !== '');

  /* SHOULD: the phone peek. A junk ticket (any reason) is never pushed or counted (8 Dec 2026); pre-244 rows (no junk field) unchanged. */
  print('PART 2c: PHONE PEEK AND JUNK');
  world();
  var PENV = Object.assign({}, ENV, { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify({ d: 'd', x: 'x', y: 'y' }) });
  async function pcall(fn, user, body) { try { return await fn(req(user, body), PENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
  var EP = 'https://fcm.googleapis.com/fcm/send/junk-device';
  var sub = await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: EP, filter: 'all', device_label: 'Dean iPhone' });
  var tok = sub.body.token;
  function addT(no, extra) { DB.vp_help_tickets.push(Object.assign({ id: U(700 + no), ticket_no: no, brand: 'venueplay', category: 'venue_support', priority: 'normal', channel: 'email', raised_by: 'venue', status: 'new', created_at: NOW() }, extra || {})); }
  async function peek(showing) { return (await pcall(helpPushPeek, null, { endpoint: EP, token: tok, showing: showing })).body; }
  DB.vp_help_push_subs[0].last_peek_at = NOW();   // the database's now() the device signed up at
  addT(2001);
  var pk = await peek();
  check('before migration 244 (rows with no junk field) the peek is unchanged: it names the ticket', pk.count === 1 && pk.ticket_no === 2001, pk);
  addT(2002, { junk: 'auto_reply', status: 'closed' }); addT(2003, { junk: 'bounce', status: 'closed' });
  pk = await peek();
  check('a SILENT junk ticket (auto-reply, bounce) is never pushed or counted: nothing new', pk.count === 0, pk);
  addT(2004);
  addT(2005, { junk: 'report', status: 'closed' });
  pk = await peek();
  check('a real ticket after silent junk is named, and "and N more" does not count the junk', pk.count === 1 && pk.ticket_no === 2004, pk);
  addT(2006); addT(2007, { junk: 'bounce', status: 'closed' });
  pk = await peek();
  check('silent junk NEWER than a real ticket does not become the named ticket', pk.count === 1 && pk.ticket_no === 2006, pk);
  addT(2008, { junk: 'bulk', status: 'closed' });
  pk = await peek();
  check('junk sorted as BULK is never pushed or counted (8 Dec 2026: no junk alerts)', pk.count === 0 && !pk.ticket_no, pk);
  addT(2009, { junk: 'spam_flag', status: 'closed' });
  pk = await peek([2008]);
  check('junk SPAM-FLAGGED is never pushed either, and a junk banner an older build put up clears (junk is closed)', pk.count === 0 && !pk.ticket_no && (pk.handled || []).indexOf(2008) >= 0, pk);
  pk = await peek([2002]);
  check('a silent junk banner the phone still shows is handled (closed): it clears', (pk.handled || []).indexOf(2002) >= 0, pk);
  addT(2010, { junk: '', status: 'open' });
  pk = await peek();
  check('a ticket HQ said was Not junk (junk "") is an ordinary ticket again: pushed', pk.count === 1 && pk.ticket_no === 2010, pk);
  check('the peek still answers nothing personal (select=* is read in memory only)', Object.keys(pk).sort().join() === 'brand,category,count,handled,label,ticket_no,urgent', pk);
  var srcW = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var peekSrc = srcW.slice(srcW.indexOf('async function helpPushPeek'), srcW.indexOf('async function helpPushHandled'));
  var peekRead = (/vpaSelect\(env, 'vp_help_tickets', 'created_at=gt\.'[^;]*;/.exec(peekSrc) || [''])[0];
  check('the peek read never NAMES junk in its select (before 244 that read would 400 and no push would go)', /select=\*/.test(peekRead) && !/junk/.test(peekRead), peekRead);

  /* 8 Dec 2026: the WHOLE path with phone alerts switched on and a phone subscribed. A bulk and a spam-flagged junk email
     send no push and no staff email; an ordinary email in the same set-up does both, so the silence is the rule, not the rig. */
  print('PART 2d: JUNK NEVER ALERTS, END TO END WITH A PHONE SUBSCRIBED');
  async function pinbound(o) { return await helpInboundEmail({ to: 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw(o) }, PENV); }
  var JQ = [
    ['bulk', { from: 'Sales <web@invensi.example>', subject: 'Venueplay.org', headers: ['X-Mailer: HubSpot'] }],
    ['spam_flag', { from: 'Account Services <notice@billing-alerts.example>', subject: 'Your account is limited due to a billing problem', headers: ['X-Spam-Flag: YES'] }],
  ];
  for (var jq = 0; jq < JQ.length; jq++) {
    world();
    await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: EP, filter: 'all', device_label: 'Dean iPhone' });
    sent.length = 0; pushes.length = 0;
    r = await pinbound(JQ[jq][1]);
    check('a ' + JQ[jq][0] + ' junk email with a phone subscribed: in Junk, NO push and NO staff email',
      r.action === 'junk' && T(r.ticket_no).junk === JQ[jq][0] && pushes.length === 0 && alerts().length === 0 && sent.length === 0,
      [r, pushes, sent.map(function (m) { return m.to + ' | ' + m.subject; })]);
  }
  world();
  await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: EP, filter: 'all', device_label: 'Dean iPhone' });
  sent.length = 0; pushes.length = 0;
  r = await pinbound({ from: 'Jo <jo@thecornerpub.com.au>', subject: 'The TV is blank' });
  check('control: an ordinary email in the same set-up DOES push and alert (so the two above are the rule, not the rig)',
    r.action === 'ticket' && pushes.length === 1 && alerts().length === 1, [r, pushes, sent.map(function (m) { return m.to + ' | ' + m.subject; })]);
  world();
  await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: EP, filter: 'all', device_label: 'Dean iPhone' });
  sent.length = 0; pushes.length = 0;
  var ann = await helpAnnounce(PENV, { id: U(801), ticket_no: 3001, brand: 'venueplay', category: 'general', channel: 'email', priority: 'normal', junk: 'spam_flag', subject: 'x' }, '');
  check('helpAnnounce itself refuses a junk ticket from ANY path: no push, no staff email', ann.mailed === false && pushes.length === 0 && sent.length === 0, [ann, pushes.length, sent.length]);
  ann = await helpAnnounce(PENV, { id: U(802), ticket_no: 3002, brand: 'venueplay', category: 'general', channel: 'email', priority: 'normal', junk: '', subject: 'x' }, '');
  check('and a ticket HQ said was Not junk (junk "") is announced as normal', pushes.length === 1 && alerts().length === 1, [ann, pushes.length, sent.length]);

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
  var sh = /function shown\(t, v, q\) \{[^\n]*\}/.exec(hq);
  var shown = sh ? eval('(' + sh[0] + ')') : function () { return null; };
  check('a SEARCH finds a junk ticket from any view (All, Needs reply, Closed); no search keeps it under Junk only',
    shown(J1, 'all', 'bounce') === true && shown(J1, 'needs', 'x') === true && shown(J1, 'closed', 'x') === true && shown(J1, 'all', '') === false && shown(J1, 'needs', '') === false && shown(J1, 'junk', '') === true);
  check('a search does not pull an ordinary ticket into the wrong view', shown(C1, 'needs', 'x') === false && shown(N1, 'closed', 'x') === false && shown(N1, 'junk', 'x') === false);
  check('the list uses that rule, and a junk ticket found outside Junk is tagged In Junk', /S\.all\.filter\(function \(t\) \{ return shown\(t, S\.view, S\.q\) && matches\(t, S\.q\); \}\)/.test(hq) && /t\.junk && S\.view !== "junk" \? '<span class="badge idle">In Junk<\/span>'/.test(hq));
  check('the chip counts still use inView (a search never changes the counts)', /var n = S\.all\.filter\(function \(t\) \{ return inView\(t, v\[0\]\); \}\)\.length/.test(hq));
  check('the HQ notice says no alert for EVERY junk reason (8 Dec 2026), never that the team was alerted', /hdEsc\(JUNK_WORDS\[t\.junk\] \|\| "automatic mail"\) \+ "\. No alert and no automatic reply went\. If a person wrote this, tap Not junk below\.<\/div>"/.test(hq) && !/team was alerted/.test(hq));
  check('a junk ticket offers Not junk in place of Reopen', /t\.junk \? '<button class="mini" id="hdNotJunk">Not junk, move to Needs reply<\/button>'/.test(hq));
  /* 4 Dec 2026 (review-hq-ticket-bar-4dec S1): the tap now goes through act() (one tap, one answer); act() posts { id: t.id } + the body. */
  check('the button posts to /admin/help/not-junk', /\$\("hdNotJunk"\)\.addEventListener\("click", function \(\) \{\s*act\(this, "\/admin\/help\/not-junk", \{\}, /.test(hq) && /function act\(btn, path, body, then\) \{[\s\S]{0,300}post\(path, Object\.assign\(\{ id: t\.id \}, body\)\)/.test(hq));
  check('the ticket says it was sorted into Junk and why', /Sorted into Junk: ' \+ hdEsc\(JUNK_WORDS\[t\.junk\]/.test(hq));
  check('the empty Junk view has its own words', /junk: "No junk\. Automatic replies and bounces land here\."/.test(hq));
  check('no em dash in the new words', !/\u2014/.test(hq) && !/\u2014/.test(JSON.stringify(JW)) && !/\u2014/.test(MIG));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
