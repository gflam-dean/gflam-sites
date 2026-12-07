/* THE TICKET'S CONTEXT BESIDE IT IN HQ (Jobs row 208, 5 Dec 2026): POST /admin/help/ticket-context.

   Runs the REAL Worker code (venueplay-api-FULL.js on tools/rig-billing-worker.js, a fake PostgREST that honours or=(),
   ilike, in.(), order and limit) and drives helpAdminTicketContext with a fixed clock.

   Proves: which venue (the ticket's own; one by the WHOLE email address; one by the mobile; none for a stranger, our own
   addresses, PartyPlay and an address that only looks alike; two or more = 'several' with their names and NO venue picked;
   a lookup that fails = 'failed', never a guess), the venue fields are only the ones HQ > Venues shows (no card, no Stripe
   id, no email or mobile from the account), the account manager and host for owner and accounts only, history capped at
   five and newest first, what we sent them, TV last online (just now, never, very old, Brisbane time), the refusals (no
   sign-in, not an admin, a role outside the help desk, a bad id), and NO WRITE of any kind (a new ticket stays new).

   Run from the repo root:  jsc venueplay-backend/worker/help-ticket-context.test.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); fails++; } }

vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
/* Every request the Worker makes, so "no writes" and "every read capped" are checked, not assumed. */
var CALLS = [], rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) { CALLS.push({ url: String(url), method: String((opts && opts.method) || 'GET').toUpperCase() }); return rigFetch(url, opts); };

function U(n) { return '70000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), STAFF = U(2), ACCTS = U(3), VIEWER = U(4), NOBODY = U(5);
var NOW = Date.UTC(2026, 11, 5, 11, 30);   // 9:30 pm Sat 5 Dec 2026 in Brisbane
function req(user, body) {
  return { url: 'https://api.venueplay.com.au/admin/help/ticket-context', method: 'POST',
    headers: { get: function (k) { return /^authorization$/i.test(k) && user ? 'Bearer ' + user : ''; } },
    text: function () { return Promise.resolve(JSON.stringify(body || {})); } };
}
function reset() {
  DB = {}; FAIL = {}; CALLS = [];
  tbl('vp_platform_admins').push({ auth_user_id: OWNER, role: 'owner', label: 'Dean' }, { auth_user_id: STAFF, role: 'staff', label: 'Kayla' },
    { auth_user_id: ACCTS, role: 'accounts', label: 'Sarah' }, { auth_user_id: VIEWER, role: 'viewer', label: 'Guest' });
}
var tno = 2000;
function ticket(o) { var t = Object.assign({ id: U(9000 + (++tno)), ticket_no: tno, brand: 'venueplay', status: 'open', subject: 'Help', contact_email: '', contact_phone: '', venue_id: null,
  created_at: '2026-12-05T01:00:00Z' }, o); tbl('vp_help_tickets').push(t); return t; }
function venue(n, o) { var v = Object.assign({ id: U(100 + n), name: 'Venue ' + n, au_state: 'QLD', status: 'active', suspended_reason: null, created_at: '2026-10-03T02:00:00Z',
  founding_id: null, group_id: null, max_players: 80, included_players: null, screen_seen_at: null, stripe_customer_id: 'cus_SECRET' + n, slug: 'v' + n }, o); tbl('vp_venues').push(v); return v; }
function account(n, o) { var a = Object.assign({ id: U(500 + n), contact_email: '', invoice_email: '', unverified_email: '', mobile: '', stripe_customer_id: 'cus_ACC' + n, card_last4: '4242' }, o); tbl('venueplay_founding').push(a); return a; }
async function ask(user, body, env) { CALLS = []; var r = await helpAdminTicketContext(req(user, body), env || ENV, J, NOW); return r; }
function writes() { return CALLS.filter(function (c) { return c.method !== 'GET' && c.method !== 'HEAD'; }); }

(async function () {
  print('WHICH VENUE');
  reset();
  var a1 = account(1, { contact_email: 'Boss@TheLocal.com.au', mobile: '0412 345 678' }), v1 = venue(1, { founding_id: a1.id, screen_seen_at: '2026-12-05T11:29:20Z' });
  var t1 = ticket({ contact_email: 'boss@thelocal.com.au', status: 'new' });
  var r = await ask(STAFF, { id: t1.id }), c = r.body.context;
  check('the whole email address of a venue account (any letter case) matches its one venue', r.status === 200 && c.match === 'email' && c.venue && c.venue.name === 'Venue 1', r.body);
  check('a new ticket stays new: the context is a read, not an open', t1.status === 'new' && writes().length === 0, writes());
  /* The sign-in check (vpaRequireAdmin, shared by every HQ route) reads one login by its unique auth_user_id: the one read without a limit. */
  check('every read the context makes is capped (a limit on each one)', CALLS.length > 3 && CALLS.filter(function (x) { return !/vp_platform_admins\?auth_user_id=eq\./.test(x.url); })
    .every(function (x) { return /[?&]limit=\d+/.test(x.url); }), CALLS.map(function (x) { return x.url; }));

  var tv = ticket({ venue_id: v1.id, contact_email: 'someone@else.com' });
  r = await ask(STAFF, { id: tv.id });
  check('a ticket with a venue on it is that venue, whatever the address', r.body.context.match === 'ticket' && r.body.context.venue.name === 'Venue 1', r.body);

  var v2 = venue(2); tbl('vp_venue_staff').push({ venue_id: v2.id, notify_email: 'promo@pub2.com.au', role: 'marketing' });
  r = await ask(STAFF, { id: ticket({ contact_email: 'promo@pub2.com.au' }).id });
  check('a marketing login\'s notify address matches its venue', r.body.context.match === 'email' && r.body.context.venue.name === 'Venue 2', r.body);

  r = await ask(STAFF, { id: ticket({ contact_phone: '+61 412 345 678' }).id });
  check('the mobile alone (last nine digits, exact) matches the account\'s one venue', r.body.context.match === 'mobile' && r.body.context.venue.name === 'Venue 1', r.body);

  var v3 = venue(3); tbl('vp_prospects').push({ venue_id: v3.id, email: 'owner@pub3.com.au', phone: '0498 765 432' });
  /* A different number that holds those nine digits in order: the ilike over-asks, the exact last-nine compare refuses it. */
  var v3b = venue(31); tbl('vp_prospects').push({ venue_id: v3b.id, email: 'x@pub31.com.au', phone: '0498 7165 432' });
  r = await ask(STAFF, { id: ticket({ contact_phone: '0498765432' }).id });
  check('a prospect\'s phone matches their venue, and says Prospect', r.body.context.match === 'mobile' && r.body.context.venue.name === 'Venue 3' && r.body.context.venue.prospect === true, r.body);

  r = await ask(STAFF, { id: ticket({ contact_email: 'stranger@gmail.com', contact_phone: '0400 000 001' }).id });
  check('a stranger gets no venue: none, nothing guessed', r.body.context.match === 'none' && r.body.context.venue === null && r.body.context.possible.length === 0 && r.body.context.tv === null, r.body);

  account(9, { contact_email: 'axb@thelocal.com.au' }); venue(9, { founding_id: U(509) });
  r = await ask(STAFF, { id: ticket({ contact_email: 'a_b@thelocal.com.au' }).id });
  check('an address that only matches by a wildcard is not a match', r.body.context.match === 'none' && r.body.context.venue === null, r.body);

  account(10, { contact_email: 'help@venueplay.com.au' }); venue(10, { founding_id: U(510) });
  r = await ask(STAFF, { id: ticket({ contact_email: 'help@venueplay.com.au' }).id });
  check('our own address is never a venue', r.body.context.match === 'none', r.body);

  r = await ask(STAFF, { id: ticket({ brand: 'partyplay', contact_email: 'boss@thelocal.com.au' }).id });
  check('a PartyPlay ticket is never matched to a venue', r.body.context.match === 'none' && r.body.context.venue === null, r.body);

  print('');
  print('TWO OR MORE: NEVER PICKED');
  var a4 = account(4, { contact_email: 'group@pubs.com.au' }); venue(41, { founding_id: a4.id, name: 'Pub North' }); venue(42, { founding_id: a4.id, name: 'Pub South', au_state: 'NSW' });
  r = await ask(OWNER, { id: ticket({ contact_email: 'group@pubs.com.au' }).id }); c = r.body.context;
  check('one address on an account with two venues: several, no venue, no TV', c.match === 'several' && c.venue === null && c.tv === null, c);
  check('and both names are listed for HQ to choose by eye', c.possible.map(function (p) { return p.name + '/' + p.state; }).join() === 'Pub North/QLD,Pub South/NSW', c.possible);
  check('the list carries names and states only, never an id', c.possible.every(function (p) { return Object.keys(p).sort().join() === 'name,state'; }), c.possible);
  r = await ask(STAFF, { id: ticket({ contact_email: 'promo@pub2.com.au', contact_phone: '0412345678' }).id });
  check('the email naming one venue and the mobile another: several, not either', r.body.context.match === 'several' && r.body.context.venue === null && r.body.context.possible.length === 2, r.body.context);

  print('');
  print('A LOOKUP THAT FAILS: NO GUESS');
  FAIL['vp_venue_staff:GET'] = 1;
  r = await ask(STAFF, { id: ticket({ contact_email: 'boss@thelocal.com.au' }).id });
  check('one source cannot be read: failed, no venue (it might have named a second one)', r.status === 200 && r.body.context.match === 'failed' && r.body.context.venue === null, r.body.context);
  FAIL = {}; FAIL['vp_venues:GET'] = 1;
  r = await ask(STAFF, { id: tv.id });
  check('the venue read fails: failed, no venue, no TV, and still an answer', r.status === 200 && r.body.context.match === 'failed' && r.body.context.venue === null && r.body.context.tv === null, r.body.context);
  FAIL = {};

  print('');
  print('WHAT IS SHOWN, AND TO WHOM');
  tbl('vp_hq_team_names').push({ id: U(700), kind: 'sender', display_name: 'Harry Smith', mailboxes: ['harry@venueplay.com.au'], active: true, created_at: '2026-12-01T00:00:00Z' });
  tbl('vp_account_managers').push({ venue_id: v1.id, manager_kind: 'sender', manager_id: U(700), changed_label: 'Dean', changed_at: '2026-12-02T00:00:00Z' });
  tbl('vp_host_accounts').push({ id: U(800), trading_name: 'Quiz Kings', status: 'active', email: 'kings@quiz.com', mobile: '0411111111' });
  tbl('vp_host_venues').push({ id: U(801), host_id: U(800), venue_id: v1.id, status: 'active', started_at: '2026-11-01T00:00:00Z', team_count: 2 });
  r = await ask(STAFF, { id: tv.id }); var vs = r.body.context.venue;
  check('staff see the HQ > Venues fields only', Object.keys(vs).sort().join() === 'billing,name,plan_cap,prospect,since,state,status', Object.keys(vs));
  check('the fields read right: state, Active, Independent, plan cap 80, since', vs.state === 'QLD' && vs.status === 'Active' && vs.billing === 'Independent' && vs.plan_cap === 80 && vs.since === '2026-10-03T02:00:00Z', vs);
  var body = JSON.stringify(r.body);
  check('no card, no Stripe id, no account email or mobile anywhere in the answer', !/cus_|4242|stripe|thelocal|0412|card/i.test(body), body);
  r = await ask(OWNER, { id: tv.id }, Object.assign({}, ENV, { VPH_HOST_PLAN: '1' }));
  check('owner also sees the account manager and the host (host plan on)', r.body.context.venue.account_manager === 'Harry Smith' && r.body.context.venue.host === 'Quiz Kings', r.body.context.venue);
  check('and still no host email or mobile', !/kings@|0411/.test(JSON.stringify(r.body)), r.body);
  r = await ask(ACCTS, { id: tv.id });
  check('accounts sees the account manager; no host key with the host plan off', r.body.context.venue.account_manager === 'Harry Smith' && !('host' in r.body.context.venue), r.body.context.venue);
  venue(5, { status: 'suspended', suspended_reason: 'nonpayment', founding_id: U(505) }); venue(6, { founding_id: U(505) });
  r = await ask(STAFF, { id: ticket({ venue_id: U(105) }).id });
  check('a paused venue for an unpaid bill on a two-venue account reads so', r.body.context.venue.status === 'Paused, bill owing' && r.body.context.venue.billing === 'One account, 2 venues', r.body.context.venue);
  tbl('vp_venue_groups').push({ id: U(900), name: 'Big <Group>', billing_email: 'x@y.com' });
  venue(7, { group_id: U(900), status: 'suspended', suspended_reason: 'archived' });
  r = await ask(STAFF, { id: ticket({ venue_id: U(107) }).id });
  check('a group venue names its group (text as stored; the page escapes), archived reads Archived', r.body.context.venue.billing === 'Group: Big <Group>' && r.body.context.venue.status === 'Archived', r.body.context.venue);

  print('');
  print('TV LAST ONLINE');
  r = await ask(STAFF, { id: tv.id });
  check('heard from 40 s ago: just now, with Brisbane time', JSON.stringify(r.body.context.tv) === JSON.stringify({ never: false, at: '9:29 pm Sat 5 Dec 2026', ago: 'just now', old: false }), r.body.context.tv);
  v2.screen_seen_at = null;
  r = await ask(STAFF, { id: ticket({ venue_id: v2.id }).id });
  check('a venue whose TV never connected says so', r.body.context.tv && r.body.context.tv.never === true && r.body.context.tv.at === '', r.body.context.tv);
  v2.screen_seen_at = '2026-10-26T02:05:00Z';
  r = await ask(STAFF, { id: ticket({ venue_id: v2.id }).id });
  check('one heard from 40 days ago is old, with its date', r.body.context.tv.old === true && r.body.context.tv.ago === '40 days ago' && r.body.context.tv.at === '12:05 pm Mon 26 Oct 2026', r.body.context.tv);
  check('past midnight UTC is the next Brisbane day', helpCtxBne(Date.UTC(2026, 11, 5, 14, 10)) === '12:10 am Sun 6 Dec 2026');
  check('the age steps: 1 min 59 s just now, 2 min, 23 h, 47 h is 1 day', helpCtxAgo(NOW - 119000, NOW) === 'just now' && helpCtxAgo(NOW - 120000, NOW) === '2 min ago' &&
    helpCtxAgo(NOW - 23 * 3600000 - 59 * 60000, NOW) === '23 h ago' && helpCtxAgo(NOW - 47 * 3600000, NOW) === '1 day ago');
  check('a bad date is never connected, not a crash', helpCtxTv('not a date', NOW).never === true);

  print('');
  print('HISTORY');
  reset();
  var hv = venue(20, { screen_seen_at: null });
  var mine = ticket({ contact_email: 'pat@pub20.com.au', venue_id: hv.id, created_at: '2026-12-05T09:00:00Z' });
  var older = [];
  for (var i = 1; i <= 7; i++) older.push(ticket({ contact_email: i === 4 ? 'other@pub20.com.au' : 'PAT@pub20.com.au', venue_id: i === 4 ? hv.id : null, subject: 'Old ' + i,
    status: i % 2 ? 'closed' : 'waiting', created_at: '2026-11-0' + i + 'T01:00:00Z' }));
  ticket({ contact_email: 'pat@elsewhere.com.au', subject: 'Not theirs', created_at: '2026-11-30T01:00:00Z' });
  /* The author as the real reply writer stores it: "Name (from <our address> to <their address>)". */
  tbl('vp_help_ticket_notes').push({ ticket_id: older[6].id, kind: 'reply', author: 'Kayla (from support@venueplay.com.au to pat@pub20.com.au)', created_at: '2026-11-07T03:00:00Z', body: 'Sorted' },
    { ticket_id: older[5].id, kind: 'note', author: 'Kayla', created_at: '2026-11-06T03:00:00Z', body: 'internal' },
    { ticket_id: older[5].id, kind: 'reply', author: 'Dean', created_at: '2026-11-06T04:00:00Z', body: 'Hi' });
  /* Sign-in texts as the audit holds them (every one actually sent, now or held for later): a failed one and another venue's do not count. */
  tbl('vp_admin_audit').push({ action: 'signin_text_sent', target: 'venue:' + hv.id, actor_label: 'Sarah', created_at: '2026-11-20T00:00:00Z', detail: { name: 'Venue 20', to_last3: '987' } },
    { action: 'signin_text_failed', target: 'venue:' + hv.id, actor_label: 'Sarah', created_at: '2026-11-21T00:00:00Z', detail: { to_last3: '987' } },
    { action: 'signin_text_sent', target: 'venue:' + U(999), actor_label: 'Other', created_at: '2026-11-22T00:00:00Z', detail: {} });
  r = await ask(STAFF, { id: mine.id }); var h = r.body.context.history;
  check('five earlier tickets at most, newest first, never this one', h.tickets.length === 5 && h.tickets.map(function (x) { return x.subject; }).join() === 'Old 7,Old 6,Old 5,Old 4,Old 3', h.tickets);
  check('the venue\'s ticket from another address counts; another venue\'s look-alike does not', h.tickets.some(function (x) { return x.subject === 'Old 4'; }) && !h.tickets.some(function (x) { return x.subject === 'Not theirs'; }), h.tickets);
  check('each earlier ticket is number, subject, status and date only', h.tickets.every(function (x) { return Object.keys(x).sort().join() === 'created_at,status,subject,ticket_no'; }), h.tickets[0]);
  check('what we sent: the sign-in text and the two replies, newest first, no internal note, no failed text',
    h.sent.map(function (s) { return s.what + ':' + s.by; }).join() === 'text:Sarah,email:Kayla,email:Dean' && h.sent[1].ticket_no === older[6].ticket_no, h.sent);
  check('what we sent never carries the words or the number', !/Sorted|"Hi"|\+614|987/.test(JSON.stringify(h.sent)), h.sent);
  check('a reply\'s author is the name only, never the "(from ... to ...)" addresses', h.sent[1].by === 'Kayla' && !/@|from/.test(JSON.stringify(h.sent)), h.sent);
  tbl('vp_admin_audit').push({ action: 'signin_text_sent', target: 'venue:' + hv.id, actor_label: 'automatic (queued sign-in text)', created_at: '2026-11-22T00:00:00Z', detail: { queued: true, to_last3: '987' } },
    { action: 'signin_text_sent', target: 'venue:' + hv.id, actor_label: 'Boss.Lady@VenuePlay.com.au', created_at: '2026-11-23T00:00:00Z', detail: { to_last3: '987' } });
  r = await ask(STAFF, { id: mine.id }); h = r.body.context.history;
  check('a text sent by an HQ login named only by its email: the address is hidden', h.sent[0].what === 'text' && h.sent[0].by === '(address hidden)' && h.sent[0].queued === false, h.sent);
  check('a text held for the morning and sent by the sweep says queued', h.sent[1].what === 'text' && h.sent[1].queued === true && h.sent[1].by === 'automatic (queued sign-in text)', h.sent);
  check('and none of it wrote anything', writes().length === 0, writes());
  var noAddr = ticket({ contact_email: '', venue_id: null });
  r = await ask(STAFF, { id: noAddr.id });
  check('no address and no venue: an empty history, nothing read for it', r.body.context.history && r.body.context.history.tickets.length === 0 && r.body.context.history.sent.length === 0 &&
    !CALLS.some(function (x) { return /vp_help_tickets\?or=/.test(x.url); }), r.body.context.history);
  FAIL['vp_help_ticket_notes:GET'] = 1;
  r = await ask(STAFF, { id: mine.id });
  check('a history read that fails gives no history (null), the venue still shows', r.body.context.history === null && r.body.context.venue && r.body.context.venue.name === 'Venue 20', r.body.context);
  FAIL = {};

  print('');
  print('NO ADDRESS ANYWHERE IN THE ANSWER');
  reset();
  tbl('vp_venue_groups').push({ id: U(910), name: 'Pubs Co (accounts@pubsco.com.au)' });
  var lv = venue(60, { name: 'The Local, bookings@thelocal.com.au', group_id: U(910), screen_seen_at: '2026-12-05T11:00:00Z' });
  tbl('vp_hq_team_names').push({ id: U(710), kind: 'sender', display_name: 'harry@venueplay.com.au', mailboxes: ['harry@venueplay.com.au'], active: true, created_at: '2026-12-01T00:00:00Z' });
  tbl('vp_account_managers').push({ venue_id: lv.id, manager_kind: 'sender', manager_id: U(710), changed_label: 'Dean', changed_at: '2026-12-02T00:00:00Z' });
  tbl('vp_host_accounts').push({ id: U(810), trading_name: 'Quiz Kings quiz.kings@gmail.com', status: 'active' });
  tbl('vp_host_venues').push({ id: U(811), host_id: U(810), venue_id: lv.id, status: 'active', started_at: '2026-11-01T00:00:00Z', team_count: 1 });
  var lt = ticket({ venue_id: lv.id, contact_email: 'pat@thelocal.com.au', channel: 'email', created_at: '2026-12-05T09:00:00Z' });
  ['Re: PAT+promo@TheLocal.COM.AU wants a call', 'Write to pat\uFF20thelocal.com.au', 'Try pat [at] thelocal [dot] com [dot] au', 'or pat at thelocal dot com dot au please']
    .forEach(function (sj, i) { ticket({ contact_email: 'pat@thelocal.com.au', subject: sj, created_at: '2026-11-1' + i + 'T01:00:00Z' }); });
  var lold = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  tbl('vp_help_ticket_notes').push({ ticket_id: lold.id, kind: 'reply', author: 'Kayla (from support@venueplay.com.au to pat@thelocal.com.au)', created_at: '2026-11-14T03:00:00Z' });
  tbl('vp_admin_audit').push({ action: 'signin_text_sent', target: 'venue:' + lv.id, actor_label: 'sarah@venueplay.com.au', created_at: '2026-11-20T00:00:00Z', detail: {} });
  r = await ask(OWNER, { id: lt.id }, Object.assign({}, ENV, { VPH_HOST_PLAN: '1' })); body = JSON.stringify(r.body); c = r.body.context;
  check('addresses in a venue, group and host name, a manager label, four subjects, a reply author and a text label: no @ in the whole answer',
    c.venue && c.history && c.history.tickets.length === 4 && c.history.sent.length === 2 && !/[@\uFF20]|\[at\]|\bat thelocal\b|dot com/i.test(body), body);
  check('the words around an address are kept', c.venue.name === 'The Local, (address hidden)' && c.venue.billing === 'Group: Pubs Co ((address hidden))' &&
    c.venue.host === 'Quiz Kings (address hidden)' && c.venue.account_manager === '(address hidden)' && c.history.tickets.map(function (x) { return x.subject; }).join('|') === 'or (address hidden) please|Try (address hidden)|Write to (address hidden)|Re: (address hidden) wants a call', [c.venue, c.history.tickets]);
  var a8 = account(8, { contact_email: 'two@pubs8.com.au' }); venue(81, { founding_id: a8.id, name: 'North info@north.com' }); venue(82, { founding_id: a8.id, name: 'South' });
  r = await ask(STAFF, { id: ticket({ contact_email: 'two@pubs8.com.au' }).id });
  check('two venues: an address in a listed name is hidden too', r.body.context.match === 'several' && !/@/.test(JSON.stringify(r.body.context.possible)), r.body.context.possible);
  check('ordinary words are left alone (at 7.30, at the pub, an empty one gets its stand-in)', helpCtxClean('Trivia at 7.30 at the pub') === 'Trivia at 7.30 at the pub' &&
    helpCtxClean('', 'staff') === 'staff' && helpCtxWho('x@y.com') === '(address hidden)' && helpCtxWho(' (from a@b.com to c@d.com)') === 'staff');

  print('');
  print('HOW THE VENUE WAS FOUND, HONESTLY');
  var hw = venue(70, { founding_id: U(570) }); account(70, { id: U(570), contact_email: 'me@pub70.com.au', mobile: '0433 222 111' });
  function how(o) { return ask(STAFF, { id: ticket(o).id }).then(function (x) { return x.body.context.how; }); }
  var hows = [await how({ contact_email: 'me@pub70.com.au', channel: 'web_form' }), await how({ contact_email: 'me@pub70.com.au', channel: 'email' }),
    await how({ contact_phone: '0433222111', channel: 'web_form' }), await how({ venue_id: hw.id, venue_matched_by: 'room', channel: 'patron_form' }),
    await how({ venue_id: hw.id, venue_matched_by: 'name', channel: 'web_form' }), await how({ venue_id: hw.id, channel: 'venue_form' }),
    await how({ venue_id: hw.id, channel: 'manual' }), await how({ venue_id: hw.id, channel: 'email' }), await how({ venue_id: hw.id, channel: 'web_form' }),
    await how({ contact_email: 'nobody@nowhere.com.au' })];
  check('what they typed is said to be not checked; the venue\'s own sign-in and HQ are said plainly', JSON.stringify(hows) === JSON.stringify([
    'Matched by the email address they typed. Not checked.', 'Matched by the address they emailed from.', 'Matched by the mobile they gave. Not checked.',
    'They typed this game\'s code. Not checked.', 'They typed this venue\'s name. Not checked.', 'Sent from the venue\'s own sign-in.', 'Set by HQ on this ticket.',
    'Linked to a prospect by their email address or domain. Not checked.', 'From their form. Not checked.', '']), hows);

  print('');
  print('REFUSALS');
  r = await ask(null, { id: mine.id });
  check('no sign-in: 401, no context', r.status === 401 && !r.body.context, r);
  r = await ask(NOBODY, { id: mine.id });
  check('a login that is not HQ: 403', r.status === 403 && !r.body.context, r);
  r = await ask(VIEWER, { id: mine.id });
  check('an HQ role outside the help desk: 403', r.status === 403 && !r.body.context, r);
  r = await ask(STAFF, { id: 'not-a-uuid' });
  check('a bad id: 400 before any ticket is read', r.status === 400 && !CALLS.some(function (x) { return /vp_help_tickets/.test(x.url); }), [r, CALLS]);
  r = await ask(STAFF, { id: U(1) });
  check('a ticket that is not there: 404', r.status === 404, r);
  r = await ask(STAFF, { ticket_no: mine.ticket_no });
  check('a ticket number alone is not enough (the id only)', r.status === 400, r);

  print('');
  print('WIRING');
  var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the route is POST /admin/help/ticket-context, through helpAdmin', /path === '\/admin\/help\/ticket-context'\) return await helpAdminTicketContext\(request, env, json\);/.test(SRC) &&
    /async function helpAdminTicketContext\(request, env, json, nowMs\) \{\n  const g = await helpAdmin\(request, env, json\); if \(g\.res\) return g\.res;/.test(SRC));
  var fn = SRC.slice(SRC.indexOf('async function helpCtxMatch'), SRC.indexOf('async function helpAdminUpdate'));
  check('the context code calls no write helper', fn.length > 1000 && !/vpaInsert|vpaPatch|vpaDelete|vpaUpsert|method:\s*'(POST|PATCH|DELETE)'/.test(fn));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
