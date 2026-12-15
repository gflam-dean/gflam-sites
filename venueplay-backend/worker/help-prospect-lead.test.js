/* HELP DESK: A KNOWN PROSPECT'S EMAIL IS AN "INTERESTED LEAD", NOT A SUPPORT CASE (Dean, open question 23, 16 Nov 2026).
   REBUILT ON THURSDAY 19 NOV (3958e481 already files a known prospect as Sales with no auto reply and the note); this suite proves
   what question 23 adds on top (no migration, no new column: only Thursday's note marker): the alert subject, the account-contact prospect, the customer-at-the-domain
   guard, archived and unreadable accounts.
   Runs the shipped Worker code (indirect eval of venueplay-api-FULL.js, as help-block-sender.test.js does) with a
   fake database, and drives helpTicketFromEmail with fake inbound mail.

   Proves: a prospect who has not signed up (by their own address, any letter case, or as the account contact of a
   prospect venue) gets a SALES ticket reported as an 'email' lead, the team alert, an "Interested lead" note and
   NO acknowledgement, whichever team address they wrote to; a colleague at the same company domain is a
   'domain' lead; and these are NOT leads and are handled exactly as before (acknowledged, kind by
   address): an unknown sender, an existing venue, a prospect who has since signed up (card, comp, invoice, group),
   an archived prospect, a gmail address shared with a gmail prospect, a colleague at a domain where a customer
   also is, a prospect whose account cannot be read, a partyplay inbox, and Instantly's own alert. A reply on an
   existing ticket still threads. Nothing new is stored on the ticket: the note is the only marker.

   Run from the repo root:  jsc venueplay-backend/worker/help-prospect-lead.test.js
*/
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
var logs = [];
console = { log: function (m) { logs.push(String(m)); }, warn: function () {}, error: function () {} };
(0, eval)(src);
// helpInsertTicket runs for real (its column fallback included); its reply token needs random bytes.
var _seq = 7; crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = (_seq = (_seq * 131 + 17) % 251); return a; } };

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); } }

// ---- ids --------------------------------------------------------------------------------
function uid(n) { return '00000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var V_PROSPECT = uid(1), F_PROSPECT = uid(101);      // The Crown Hotel: a prospect, not signed up
var V_CUSTOMER = uid(2), F_CUSTOMER = uid(102);      // Pubco: a paying venue, never a prospect
var V_SIGNED = uid(3), F_SIGNED = uid(103);          // The Royal: was a prospect, added a card since
var V_ARCH = uid(4), F_ARCH = uid(104);              // Old Mill: a prospect who left (archived)
var V_GMAIL = uid(5), F_GMAIL = uid(105);            // a prospect on a gmail address
var V_MIXP = uid(6), F_MIXP = uid(106);              // Groupco: a prospect venue in a group with a customer
var V_MIXC = uid(7), F_MIXC = uid(107);              //   ...and that group's paying venue
var V_CONTACT = uid(8), F_CONTACT = uid(108);        // a prospect known only by its account contact
var V_NOACCT = uid(9), F_NOACCT = uid(109);          // a prospect whose account row cannot be read
var V_YUK = uid(10), F_YUK = uid(110);               // a prospect on yahoo.co.uk: free mail that only VPS_FREE_MAILBOX_RE knows (rebase, 9 Dec 2026)
var V_NOROW = uid(11), F_NOROW = uid(111);           // an account not signed up, its contact known, and NO vp_prospects row (11 Dec 2026)

// ---- a fake database ------------------------------------------------------------------------
var db, inserted, patched, prospectsDown, foundingDown, venuesDown, foundingByContactDown, venuesByFoundingDown;
function reset() {
  db = {
    prospects: [
      { venue_id: V_PROSPECT, email: 'sam@crownhotel.com.au' },
      { venue_id: V_SIGNED, email: 'kim@royalhotel.com.au' },
      { venue_id: V_ARCH, email: 'lee@oldmill.com.au' },
      { venue_id: V_GMAIL, email: 'jo.prospect@gmail.com' },
      { venue_id: V_MIXP, email: 'new@groupco.com.au' },
      { venue_id: V_CONTACT, email: null },
      { venue_id: V_NOACCT, email: 'ann@lostrow.com.au' },
      { venue_id: V_YUK, email: 'pat.prospect@yahoo.co.uk' },
    ],
    venues: [
      { id: V_PROSPECT, founding_id: F_PROSPECT, group_id: null, suspended_reason: null },
      { id: V_CUSTOMER, founding_id: F_CUSTOMER, group_id: null, suspended_reason: null },
      { id: V_SIGNED, founding_id: F_SIGNED, group_id: null, suspended_reason: null },
      { id: V_ARCH, founding_id: F_ARCH, group_id: null, suspended_reason: 'archived' },
      { id: V_GMAIL, founding_id: F_GMAIL, group_id: null, suspended_reason: null },
      { id: V_MIXP, founding_id: F_MIXP, group_id: null, suspended_reason: null },
      { id: V_MIXC, founding_id: F_MIXC, group_id: null, suspended_reason: null },
      { id: V_CONTACT, founding_id: F_CONTACT, group_id: null, suspended_reason: null },
      { id: V_NOACCT, founding_id: F_NOACCT, group_id: null, suspended_reason: null },
      { id: V_YUK, founding_id: F_YUK, group_id: null, suspended_reason: null },
      { id: V_NOROW, founding_id: F_NOROW, group_id: null, suspended_reason: null },
    ],
    founding: [
      { id: F_PROSPECT, contact_email: 'sam@crownhotel.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_CUSTOMER, contact_email: 'boss@pubco.com.au', status: 'card_on_file', stripe_subscription_id: 'sub_1', bill_by_invoice: false },
      { id: F_SIGNED, contact_email: 'kim@royalhotel.com.au', status: 'card_on_file', stripe_subscription_id: 'sub_2', bill_by_invoice: false },
      { id: F_ARCH, contact_email: 'lee@oldmill.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_GMAIL, contact_email: 'jo.prospect@gmail.com', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_MIXP, contact_email: 'new@groupco.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_MIXC, contact_email: 'gm@groupco.com.au', status: 'card_on_file', stripe_subscription_id: 'sub_3', bill_by_invoice: false },
      { id: F_CONTACT, contact_email: 'owner@contactonly.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_YUK, contact_email: 'pat.prospect@yahoo.co.uk', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      { id: F_NOROW, contact_email: 'owner@norowhotel.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false },
      // F_NOACCT deliberately missing: the read comes back without it
    ],
    tickets: [],
  };
  inserted = []; patched = []; prospectsDown = false; foundingDown = false; venuesDown = false; logs = [];
  foundingByContactDown = false; venuesByFoundingDown = false;   // only the colleague step's two customer reads (15 Dec 2026)
}
function ilikeMatch(pattern, value) {
  var p = decodeURIComponent(pattern).toLowerCase();
  var re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/_/g, '.') + '$');
  return re.test(String(value || '').toLowerCase());
}
function inList(q, key) { var m = new RegExp('(?:^|&)' + key + '=in\\.\\(([^)]*)\\)').exec(q); return m ? m[1].split(',').map(decodeURIComponent) : null; }
function eqOf(q, key) { var m = new RegExp('(?:^|&)' + key + '=eq\\.([^&]+)').exec(q); return m ? decodeURIComponent(m[1]) : null; }
function ilikeOf(q, key) { var m = new RegExp('(?:^|&)' + key + '=ilike\\.([^&]+)').exec(q); return m ? m[1] : null; }
var reads = [];
vpaSelect = async function (env, table, q, strict) {
  /* the real vpaSelect: an HTTP error is [] unless the caller asked for strict, then it throws (9 Dec 2026, row 478 SHOULD-1) */
  function down() { if (strict) { var e = new Error('read ' + table + ': 503'); e.status = 503; throw e; } return []; }
  reads.push(table + '?' + q);
  if (table === 'vp_help_blocklist') return [];
  if (table === 'vp_help_ticket_notes') return [];
  if (table === 'vp_help_tickets') {
    var no = /ticket_no=eq\.(\d+)/.exec(q);
    return no ? db.tickets.filter(function (t) { return String(t.ticket_no) === no[1]; }) : [];
  }
  if (table === 'vp_prospects') {
    if (prospectsDown) return down();   // [] on a database error, unless the read is strict (it is since 11 Dec 2026)
    var pe = ilikeOf(q, 'email'), pv = eqOf(q, 'venue_id');
    return db.prospects.filter(function (r) { return (pe ? r.email && ilikeMatch(pe, r.email) : true) && (pv ? r.venue_id === pv : true); });
  }
  if (table === 'vp_venues') {
    if (venuesDown) return down();
    var ids = inList(q, 'id'), fin = inList(q, 'founding_id'), feq = eqOf(q, 'founding_id');
    if (venuesByFoundingDown && fin) return down();
    return db.venues.filter(function (v) {
      return (ids ? ids.indexOf(v.id) >= 0 : true) && (fin ? fin.indexOf(v.founding_id) >= 0 : true) && (feq ? v.founding_id === feq : true);
    });
  }
  if (table === 'venueplay_founding') {
    if (foundingDown) return down();
    var fids = inList(q, 'id'), ce = ilikeOf(q, 'contact_email');
    if (foundingByContactDown && ce) return down();
    return db.founding.filter(function (f) { return (fids ? fids.indexOf(f.id) >= 0 : true) && (ce ? ilikeMatch(ce, f.contact_email) : true); });
  }
  return [];
};
vpaInsert = async function (env, table, row) {
  inserted.push({ table: table, row: row });
  return Object.assign({ id: 'tk' + inserted.length, ticket_no: 4000 + inserted.length }, row);
};
vpaPatch = async function (env, table, filter, patch) { patched.push({ table: table, filter: filter, patch: patch }); return []; };
var alerts, acks, alerted;
helpAnnounce = async function (env, t) { alerts++; alerted = t; };
helpNotifyStaff = async function () { alerts++; };
var realAck = helpAcknowledge;
var ackSends;
helpSendEmail = async function (env, m) { ackSends.push(m); return true; };
helpAcknowledge = async function (env, t) { acks++; return realAck(env, t); };
helpLimit = async function () { return true; };
helpVenueName = async function () { return ''; };
vpaAudit = async function () { return true; };
function run(promise) { var out, err, done = false; promise.then(function (v) { out = v; done = true; }, function (e) { err = e; done = true; }); drainMicrotasks(); if (err) throw err; if (!done) throw new Error('did not settle'); return out; }
function mail(fromName, fromEmail, title, extra) {
  return Object.assign({ headers: {}, title: title, from: { name: fromName, email: fromEmail }, reply_to: null, message_id: '<m' + Math.random() + '@x>', text: 'Hello there' }, extra || {});
}
var ENV = { SUPABASE_URL: 'https://x.test', SUPABASE_SERVICE_KEY: 'k', RESEND_API_KEY: 're_test' };
function ingest(m, to) { alerts = 0; acks = 0; alerted = null; ackSends = []; inserted = []; reads = []; return run(helpTicketFromEmail(ENV, to || 'hello@help.venueplay.com.au', m)); }
function ticket() { var t = inserted.filter(function (i) { return i.table === 'vp_help_tickets'; }); return t.length === 1 ? t[0].row : null; }
function notes() { return inserted.filter(function (i) { return i.table === 'vp_help_ticket_notes'; }).map(function (i) { return i.row; }); }
function leadNote() { return notes().filter(function (n) { return n.body === 'No auto reply: prospect'; })[0] || null; }
function ackSent() { return ackSends.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'ack'; }).length; }
function normal(name, r, wantVenue) {
  var t = ticket();
  check(name + ': a ticket is made', r.action === 'ticket' && !!t, r);
  check(name + ': NOT a lead (no "No auto reply" note, no alert subject)', t && !leadNote() && !r.lead && !(alerted && alerted.lead), t);
  check(name + ': the acknowledgement goes, as before', ackSent() === 1, ackSends.length);
  check(name + ': the team is alerted', alerts === 1, alerts);
  if (wantVenue !== undefined) check(name + ': matched to its venue as before', t && t.venue_id === wantVenue, t && t.venue_id);
}
function lead(name, r, reason, venue) {
  var t = ticket();
  check(name + ': a ticket is made', r.action === 'ticket' && !!t, r);
  check(name + ': filed as Sales', t && t.category === 'sales', t && t.category);
  check(name + ': reported as a lead by "' + reason + '"', t && r.lead === reason, r.lead);
  check(name + ': linked to the prospect venue', t && t.venue_id === venue, t && t.venue_id);
  check(name + ': NO automatic reply', ackSent() === 0, [ackSends.length, acks]);
  check(name + ': the team is alerted, as a lead', alerts === 1 && alerted && alerted.lead && alerted.lead.by === reason, alerts);
  check(name + ': the "No auto reply: prospect" note says why (HQ shows it as Interested lead)', !!leadNote(), notes());
}

var r;
print('1. A known prospect');
reset(); r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Can we try bingo too?'));
lead('prospect to hello@', r, 'email', V_PROSPECT);
reset(); r = ingest(mail('Sam', 'Sam@CrownHotel.com.au'.toLowerCase(), 'Question', { headers: { to: 'support@venueplay.com.au' } }));
lead('prospect to support@ (address in any case)', r, 'email', V_PROSPECT);
reset(); r = ingest(mail('Owner', 'owner@contactonly.com.au', 'Hi'));
lead('prospect known by its account contact only', r, 'email', V_CONTACT);
check('the alert subject says Interested lead', /Interested lead/.test(helpAlertSubject(Object.assign({ ticket_no: 4001, subject: 'Hi', brand: 'venueplay', category: 'sales' }, { lead: { by: 'email' } }))));
check('a plain sales ticket\'s alert subject is unchanged', !/Interested lead/.test(helpAlertSubject({ ticket_no: 4001, subject: 'Hi', brand: 'venueplay', category: 'sales' })));

print('');
print('2. A colleague at the same company domain');
reset(); r = ingest(mail('Jo', 'jo@crownhotel.com.au', 'Following up for Sam'));
lead('colleague of a prospect', r, 'domain', V_PROSPECT);
reset(); r = ingest(mail('Not Jo', 'jo@notcrownhotel.com.au', 'Hello'));
normal('a domain that only ends the same way', r);

print('');
print('3. An unknown sender');
reset(); r = ingest(mail('Pat', 'pat@somewherepub.com.au', 'How much is it?'));
normal('unknown sender', r, null);
check('unknown sender: kind is still by address (General)', ticket() && ticket().category === 'general', ticket());
reset(); r = ingest(mail('Pat', 'pat@somewherepub.com.au', 'Help', { headers: { to: 'support@venueplay.com.au' } }));
check('unknown sender to support@ is still Venue support', ticket() && ticket().category === 'venue_support', ticket());

print('');
print('4. An existing venue (a customer, never a prospect)');
reset(); r = ingest(mail('Boss', 'boss@pubco.com.au', 'The TV is black', { headers: { to: 'support@venueplay.com.au' } }));
normal('existing venue', r, V_CUSTOMER);
check('existing venue: Venue support, not Sales', ticket() && ticket().category === 'venue_support', ticket());
reset(); db.prospects.push({ venue_id: uid(10), email: 'boss@pubco.com.au' });
db.venues.push({ id: uid(10), founding_id: uid(110), group_id: null, suspended_reason: null });
db.founding.push({ id: uid(110), contact_email: 'other@elsewhere.com.au', status: 'prospect', stripe_subscription_id: null, bill_by_invoice: false });
r = ingest(mail('Boss', 'boss@pubco.com.au', 'Second pub question'));
normal('a customer who is also the contact on a new prospect venue', r, V_CUSTOMER);
reset(); r = ingest(mail('Bar', 'bar@pubco.com.au', 'Question'));
normal('a colleague of a customer (no prospect at that domain)', r);

print('');
print('5. A prospect who has since signed up');
reset(); r = ingest(mail('Kim', 'kim@royalhotel.com.au', 'How do I add a manager?', { headers: { to: 'support@venueplay.com.au' } }));
normal('signed up with a card', r, V_SIGNED);
check('signed up: Venue support, not Sales', ticket() && ticket().category === 'venue_support', ticket());
['comp', 'invoice', 'group'].forEach(function (how) {
  reset();
  var f = db.founding.filter(function (x) { return x.id === F_PROSPECT; })[0], v = db.venues.filter(function (x) { return x.id === V_PROSPECT; })[0];
  if (how === 'comp') f.status = 'comp';
  if (how === 'invoice') f.bill_by_invoice = true;
  if (how === 'group') v.group_id = uid(900);
  r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Hello again'));
  normal('signed up by ' + how, r, V_PROSPECT);
  reset();
  f = db.founding.filter(function (x) { return x.id === F_PROSPECT; })[0]; v = db.venues.filter(function (x) { return x.id === V_PROSPECT; })[0];
  if (how === 'comp') f.status = 'comp';
  if (how === 'invoice') f.bill_by_invoice = true;
  if (how === 'group') v.group_id = uid(900);
  r = ingest(mail('Jo', 'jo@crownhotel.com.au', 'Hello'));
  normal('a colleague once they signed up by ' + how, r);
});

print('');
print('6. Not leads: gone, free mail, mixed domain, unreadable');
reset(); r = ingest(mail('Lee', 'lee@oldmill.com.au', 'Hi'));
normal('an archived prospect', r);
reset(); r = ingest(mail('Someone', 'someone.else@gmail.com', 'Hi'));
normal('a gmail sender when a prospect is on gmail', r);
reset(); r = ingest(mail('Jo', 'jo.prospect@gmail.com', 'Hi'));
lead('the gmail prospect themself', r, 'email', V_GMAIL);
/* yahoo.co.uk is not on HELP_FREE_MAIL (the help desk's own list), only on VPS_FREE_MAILBOX_RE: helpLeadDomainOk must still refuse it. */
reset(); r = ingest(mail('Someone', 'someone.else@yahoo.co.uk', 'Hi'));
normal('a yahoo.co.uk sender when a prospect is on yahoo.co.uk (free mail only the venue-sender list knows)', r);
reset(); r = ingest(mail('Pat', 'pat.prospect@yahoo.co.uk', 'Hi'));
lead('the yahoo.co.uk prospect themself', r, 'email', V_YUK);
reset(); r = ingest(mail('Ops', 'ops@groupco.com.au', 'Hi'));
normal('a domain with a prospect AND a paying customer', r);
reset(); r = ingest(mail('Ann', 'ann@lostrow.com.au', 'Hi'));
normal('a prospect whose account row cannot be read', r);
reset(); prospectsDown = true; r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Hi'));
normal('the prospects table cannot be read (or 125 not run)', r, V_PROSPECT);
/* 11 Dec 2026 (row 802): an account contact whose venue has no vp_prospects row is not a lead, with the prospects table UP
   (the old proof of this rode on the prospects-down case, which is now "unknown" for a sender we do not know) */
reset(); r = ingest(mail('Owner', 'owner@norowhotel.com.au', 'Hi'));
check('an account contact whose venue has NO prospect row (table readable): NOT a lead, acknowledged as before', r.action === 'ticket' && !!ticket() && !leadNote() && !r.lead && ackSent() === 1, [r.lead, ackSends.length]);
/* 11 Dec 2026 (row 802, review of 55b0d9c18 NIT): the vp_prospects read is strict too, so for a sender we do not know a 5xx
   there is UNKNOWN (row 658), never "not a prospect" + an acknowledgement */
reset(); prospectsDown = true; r = ingest(mail('Jo', 'jo@crownhotel.com.au', 'Hi'));
check('the prospects table cannot be read, a sender we do not know: a ticket, NO automatic reply (unknown), not a lead', r.action === 'ticket' && !!ticket() && ackSent() === 0 && !leadNote(), ackSends.length);
reset(); foundingDown = true; r = ingest(mail('Jo', 'jo@crownhotel.com.au', 'Hi'));
/* 9 Dec 2026 (row 478 SHOULD-1): the judge reads are strict, so a database error is UNKNOWN (row 658), never "not a lead" + auto reply */
check('the accounts cannot be read: a ticket is still made', r.action === 'ticket' && !!ticket(), r);
check('the accounts cannot be read: NO automatic reply (unknown, row 658), never "not a lead" + an acknowledgement', ackSent() === 0, ackSends.length);
check('the accounts cannot be read: not marked a lead either', !leadNote(), ticket());
reset(); venuesDown = true; r = ingest(mail('Jo', 'jo@crownhotel.com.au', 'Hi'));
check('the venues cannot be read: a ticket is still made, with NO automatic reply (unknown)', r.action === 'ticket' && !!ticket() && ackSent() === 0 && !leadNote(), ackSends.length);
/* 15 Dec 2026 (row 814 open point): the colleague step's two "is there a customer at this domain?" reads are strict too. Groupco has a
   prospect (new@) AND a paying customer (gm@), found only through these two reads, so ops@ is a customer's colleague. Either read
   failing used to be "no customer here", and ops@ became a Sales lead; now it is UNKNOWN (row 658): a ticket, no auto reply, not a lead. */
['accounts by contact email', 'venues by account'].forEach(function (which) {
  reset();
  if (which === 'accounts by contact email') foundingByContactDown = true; else venuesByFoundingDown = true;
  r = ingest(mail('Ops', 'ops@groupco.com.au', 'Hi'));
  var hit = reads.some(function (q) { return which === 'accounts by contact email' ? /^venueplay_founding\?contact_email=ilike\./.test(q) : /^vp_venues\?founding_id=in\./.test(q); });
  check('a customer\'s colleague, ' + which + ' cannot be read: the read was tried', hit, reads);
  check('a customer\'s colleague, ' + which + ' cannot be read: a ticket is still made', r.action === 'ticket' && !!ticket(), r);
  check('a customer\'s colleague, ' + which + ' cannot be read: NOT a lead (no Sales, no lead note, no lead alert)',
    !r.lead && !leadNote() && !!ticket() && ticket().category !== 'sales' && !(alerted && alerted.lead), [r.lead, ticket() && ticket().category]);
  check('a customer\'s colleague, ' + which + ' cannot be read: NO automatic reply (unknown, row 658)', ackSent() === 0, ackSends.length);
});
reset(); r = ingest(mail('Hello', 'hello@venueplay.com.au', 'Test'));
check('our own domain is never a domain lead', !(ticket() && ticket().category === 'sales' && leadNote()), ticket());

print('');
print('7. Unchanged paths');
reset(); r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Party booking'), 'hello@help.partyplay.com.au');
check('a partyplay inbox is never a venueplay lead', ticket() && !leadNote() && ticket().brand === 'partyplay' && ackSent() === 1, ticket());
reset(); r = ingest(mail('Instantly', 'notifications@instantly.ai', 'New positive reply from sam@crownhotel.com.au', { text: 'Interested lead' }));
check('Instantly\'s own alert stays a Sales ticket without the lead note, never acknowledged',
  ticket() && ticket().category === 'sales' && !leadNote() && ackSent() === 0, ticket());
reset();
db.tickets.push({ id: 'old', ticket_no: 1600, reply_token: 'abcdefabcdef', brand: 'venueplay', contact_email: 'sam@crownhotel.com.au', status: 'waiting' });
r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Re: hello (ticket 1600, ref ' + helpRef('abcdefabcdef') + ')'));
check('a prospect\'s reply on an open ticket still threads onto it', r.action === 'note' && !ticket() && ackSent() === 0, r);
reset(); r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Remittance advice 123'));
check('Thursday\'s rule kept: a remittance subject is filed away as Accounts, not a lead', ticket() && !leadNote() && ticket().category === 'accounts', ticket());

print('');
print('8. Nothing new is stored');
reset(); r = ingest(mail('Sam', 'sam@crownhotel.com.au', 'Hi'));
check('the ticket row carries only Thursday\'s columns (Sales, no extra column)', ticket() && ticket().category === 'sales' && !(('lead_' + 'reason') in ticket()), ticket());
check('no automatic reply, and the note is the marker', ackSent() === 0 && !!leadNote(), [ackSends.length, notes()]);
check('the alert says Interested lead', alerted && alerted.lead && /Interested lead/.test(helpAlertSubject(alerted)));

print('');
print('9. The pure parts');
check('free mail is never a lead domain', !helpLeadDomainOk('gmail.com') && !helpLeadDomainOk('bigpond.net.au') && !helpLeadDomainOk('optusnet.com.au') && !helpLeadDomainOk('ozemail.com.au'));
check('our own domains are never lead domains', !helpLeadDomainOk('venueplay.com.au') && !helpLeadDomainOk('help.venueplay.com.au'));
check('a company domain is', helpLeadDomainOk('crownhotel.com.au'));
(function () {
  // HQ (Thursday's badge, kept): the list and the ticket carry lead, from the note alone.
  var hq = readFile('venueplay/app/vp-helpdesk-hq.js');
  check('HQ still shows Interested lead from t.lead (list row and open ticket)', (hq.match(/t\.lead \? '<span class="badge lead">Interested lead<\/span>'/g) || []).length === 2);
  var w = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the Worker stores no separate lead reason', w.indexOf('lead_' + 'reason') < 0);
})();

print('');
if (fails) { print(fails + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(fails + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
