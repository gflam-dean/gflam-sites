/* A VENUE'S REPLY IS A VENUE'S TICKET (INBOX 1005, 1 Dec 2026).

   Dean, replying to ticket 1062 (Erica Hotel, a venue) in HQ, was told "This is a player ticket, so the support
   phone line cannot go in it." The venue had answered our "How is venueplay going?" email; that answer reaches
   hello@, hello@ files as General, and HQ called every VenuePlay ticket that cannot take the support line a
   player's. This suite runs the shipped code for all three parts of the fix:

     1. the Worker (venueplay-api-FULL.js, indirect eval with a fake database, as help-block-sender.test.js):
        a sender we know as a venue (an account's contact, invoice or unconfirmed address, a group's billing
        address, a marketing login's notify address, a prospect's address) writing to hello@ is filed as
        Venue support at creation; a stranger stays General as today; support@, accounts@ and sales@ keep their
        kind; a prospect stays Sales; a remittance stays Accounts; PartyPlay is never touched; our own domains,
        a same-domain colleague and a failed read are not a venue.
     2. the HQ page (venueplay/app/vp-helpdesk-hq.js, loaded as the browser loads it): the hint under the reply
        never calls a ticket a player's and says what to do; it shows only when the support line cannot go in.
     3. the one-tap "This is a venue" on the ticket: shown only on a VenuePlay ticket that cannot take the line;
        it sends the same /admin/help/update a Save sends with Kind = Venue support and nothing else, the ticket
        opens again as Venue support (the hint and the button gone, the support line allowed, the reply being
        typed kept), and a refusal leaves the ticket as it was and says why.

   Run from the repo root:  jsc venueplay-backend/worker/help-venue-reply.test.js
*/
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 300))); } }
function settle() { for (var i = 0; i < 20; i++) drainMicrotasks(); }

/* ================================================================ part 2 and 3: the HQ page, in a small fake DOM */
var elsById = {}, owners = {}, fetched = [], server = null;
function makeEl(id) {
  var el = {
    id: id, value: '', disabled: false, hidden: false, textContent: '', style: {}, _h: {}, _html: '',
    classList: { _s: {}, add: function (c) { this._s[c] = 1; }, remove: function (c) { delete this._s[c]; },
                 toggle: function (c, on) { if (on === undefined) on = !this._s[c]; if (on) this._s[c] = 1; else delete this._s[c]; return on; },
                 contains: function (c) { return !!this._s[c]; } },
    addEventListener: function (type, fn) { (this._h[type] = this._h[type] || []).push(fn); },
    click: function () { var self = this; (this._h.click || []).forEach(function (fn) { fn.call(self, { target: self }); }); },
    querySelectorAll: function () { return []; }, querySelector: function () { return null; }, closest: function () { return null; },
    getAttribute: function () { return null; }, setAttribute: function () {}, focus: function () {}, appendChild: function () {},
    getBoundingClientRect: function () { return { top: 0 }; }, insertBefore: function () {}
  };
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return this._html; },
    set: function (h) {
      var self = this; this._html = String(h);
      (owners[id] || []).forEach(function (k) { delete elsById[k]; });   // a fresh render: the old children are gone
      owners[id] = [];
      var re = /\bid="([^"]+)"/g, m;
      while ((m = re.exec(self._html))) { elsById[m[1]] = makeEl(m[1]); owners[id].push(m[1]); }
    }
  });
  return el;
}
/* An id a render owns exists only while that render is up; any other id is a quiet stand-in (the HQ shell). */
var OWNED = /^(hdIsVenue|hdtReply|hdtCat|hdtSave|hdBack|hdPast|hdMode|hdtPick|hdtMsg|hdtStatus|hdtPri|hdtBrand|hdtWho|hdtNoteGo|hdtReplyGo|hdtReplyClose)$/;
var shell = {};
function byId(id) {
  if (elsById[id]) return elsById[id];
  if (OWNED.test(id)) return null;
  return shell[id] || (shell[id] = makeEl(id));
}
var window = {
  document: { getElementById: byId, addEventListener: function () {}, querySelector: function () { return null; }, querySelectorAll: function () { return []; },
              createElement: function () { return makeEl(''); }, hidden: false },
  location: { hash: '', pathname: '/app/hq.html', search: '' }, addEventListener: function () {},
  history: { state: null, pushState: function () {}, replaceState: function () {}, back: function () {} },
  navigator: {}, innerHeight: 800, pageYOffset: 0, scrollTo: function () {},
  VP: { getClient: function () { throw new Error('no client in the test'); } },
  fetch: function (url, opts) {
    var body = JSON.parse(opts.body || '{}'), path = String(url).replace(/^https?:\/\/[^/]+/, '');
    fetched.push({ path: path, body: body });
    var out = server(path, body);
    return Promise.resolve({ status: out.status || 200, ok: (out.status || 200) < 400, json: function () { return Promise.resolve(out.json); } });
  }
};
var setTimeout = function () {}, setInterval = function () {};
load('venueplay/app/vp-helpdesk-hq.js');
var R = window.VPHelpdeskReplies || {}, HD = window.VPHelpdesk || {};

/* With the 1063 phone rule (Dean 3 Dec 2026: "venue emails should have the phone by default") a VenuePlay General
   ticket carries the support line, so the 1005 "This is a venue" tap had no purpose and was dropped (review-1063-2dec:
   drop it, do not repoint it; Kind decides). What this part now pins: General is never called a player's ticket and
   takes the line; only Player support and PartyPlay are told why the line cannot go in; a General ticket with no
   venue matched is told how to keep the line out if a player sent it; no tap anywhere; Kind is changed with Save. */
print('The words under the reply box (one line per kind of ticket)');
function tk(brand, cat, venue) { return { brand: brand, category: cat, venue_id: venue || null }; }
function why(brand, cat, venue) { return R.phoneWhyNot ? R.phoneWhyNot(tk(brand, cat, venue)) : 'phoneWhyNot missing'; }
function kindOf(brand, cat, venue) { return R.kindHint ? R.kindHint(tk(brand, cat, venue)) : 'kindHint missing'; }
check('a VenuePlay General ticket (the Erica Hotel case) takes the support line and is told nothing about a player',
  R.phoneOk && R.phoneOk(tk('venueplay', 'general')) === true && why('venueplay', 'general') === '', why('venueplay', 'general'));
['venue_support', 'accounts', 'sales'].forEach(function (c) {
  check('a VenuePlay ' + c + ' ticket: the support line can go in, no words', R.phoneOk(tk('venueplay', c)) === true && why('venueplay', c) === '', why('venueplay', c));
});
var PLAYER_WHY = why('venueplay', 'patron_support');
check('a VenuePlay Player support ticket: the line cannot go in, and a venue filed there by mistake is told to change Kind',
  R.phoneOk(tk('venueplay', 'patron_support')) === false && /Player support ticket/.test(PLAYER_WHY) && /change Kind to Venue support/.test(PLAYER_WHY), PLAYER_WHY);
['general', 'patron_support', 'venue_support', 'accounts', 'sales'].forEach(function (c) {
  check('a PartyPlay ' + c + ' ticket: says it is PartyPlay, never "player"', why('partyplay', c) === 'This is a PartyPlay ticket, so the support phone line cannot go in it.', why('partyplay', c));
});
check('a VenuePlay General ticket with no venue matched: told how to keep the line out if a player sent it',
  /change Kind to Player support/.test(kindOf('venueplay', 'general')), kindOf('venueplay', 'general'));
check('a VenuePlay General ticket with a venue matched (Erica Hotel): no kind hint', kindOf('venueplay', 'general', 'v-erica') === '', kindOf('venueplay', 'general', 'v-erica'));
check('no kind hint on any other kind or on PartyPlay', ['venue_support', 'accounts', 'sales', 'patron_support'].every(function (c) { return kindOf('venueplay', c) === ''; }) && kindOf('partyplay', 'general') === '');
var everyWord = ['venueplay', 'partyplay'].map(function (b) { return ['general', 'patron_support', 'venue_support', 'accounts', 'sales'].map(function (c) { return why(b, c) + kindOf(b, c); }).join('|'); }).join('|');
check('no long dashes in the words', !/[–—]/.test(everyWord));
check('the page file no longer builds the words "player ticket"', !/player"\) \+ " ticket|"player ticket/.test(readFile('venueplay/app/vp-helpdesk-hq.js')));
check('the "This is a venue" tap is gone: no venueTapFor, no VENUE_PATCH, no hdIsVenue in the page',
  !R.venueTapFor && !R.VENUE_PATCH && readFile('venueplay/app/vp-helpdesk-hq.js').indexOf('hdIsVenue') < 0);

print('');
print('A rendered General ticket (the Erica Hotel shape)');
var T = { id: 'tk1062', ticket_no: 1062, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', channel: 'email', venue_id: 'v-erica',
          subject: 'Re: How is venueplay going at Erica Hotel?', message: 'Going well thanks', contact_name: 'Erica Manager', contact_email: 'manager@ericahotel.test' };
server = function (path, body) {
  if (path === '/admin/help/get') return { json: { ticket: Object.assign({}, T), notes: [], venue_name: 'Erica Hotel' } };
  if (path === '/admin/help/update') { if (body.category) T.category = body.category; return { json: { ok: true, ticket: T } }; }
  if (path === '/admin/help/list') return { json: { tickets: [], venues: {}, assignees: [] } };
  return { json: {} };
};
check('the page gives the test a way in (VPHelpdesk.openHash)', typeof HD.openHash === 'function');
HD.openHash('#help-1062'); settle();
var box = byId('hdTicket');
check('the ticket rendered', /#1062/.test(box.innerHTML), box.innerHTML.slice(0, 120));
check('no "This is a venue" button, no "player ticket", no "cannot go in" words on a General ticket',
  !byId('hdIsVenue') && box.innerHTML.indexOf('This is a venue') < 0 && !/player ticket/i.test(box.innerHTML) && box.innerHTML.indexOf('cannot go in') < 0);
check('a reply with the support line goes through to the Worker on a General ticket (phone by default)', (function () {
  byId('hdtReply').value = 'Call us on 07 5228 3667'; fetched = []; byId('hdtReplyGo').click(); settle();
  return fetched.filter(function (f) { return f.path === '/admin/help/reply'; }).length === 1;
})(), fetched.map(function (f) { return f.path; }));
HD.openHash('#help-1062'); settle();
byId('hdtCat').value = 'patron_support'; fetched = [];
byId('hdtSave').click(); settle();
var upd = fetched.filter(function (f) { return f.path === '/admin/help/update'; });
check('Kind is changed with Save: ONE /admin/help/update for this ticket carrying the new Kind',
  upd.length === 1 && upd[0].body.id === 'tk1062' && upd[0].body.category === 'patron_support', upd);
box = byId('hdTicket');
check('after Save as Player support: the ticket opens again and says the line cannot go in', /Player support ticket, so the support phone line cannot go in it/.test(box.innerHTML), box.innerHTML.slice(0, 200));
check('after Save as Player support: a reply with the support line is refused on the page', (function () {
  byId('hdtReply').value = 'Call us on 07 5228 3667'; fetched = []; byId('hdtReplyGo').click(); settle();
  return fetched.filter(function (f) { return f.path === '/admin/help/reply'; }).length === 0 && /venues only/.test(byId('hdtMsg').textContent);
})(), byId('hdtMsg') && byId('hdtMsg').textContent);

print('');
print('PartyPlay and Player support tickets: no tap, their own words');
T = { id: 'tkpp', ticket_no: 2001, brand: 'partyplay', category: 'general', status: 'open', priority: 'normal', channel: 'email', subject: 'Party', contact_email: 'a@b.test' };
HD.openHash('#help-2001'); settle();
check('no "This is a venue" on PartyPlay, and its own words', !byId('hdIsVenue') && byId('hdTicket').innerHTML.indexOf('This is a PartyPlay ticket') >= 0);
T = { id: 'tkpl', ticket_no: 2002, brand: 'venueplay', category: 'patron_support', status: 'open', priority: 'normal', channel: 'email', subject: 'My bingo card', contact_email: 'player@b.test' };
HD.openHash('#help-2002'); settle();
check('a VenuePlay Player support ticket: no "This is a venue", says it is Player support', !byId('hdIsVenue') && /Player support ticket, so the support phone line cannot go in it\./.test(byId('hdTicket').innerHTML),
  byId('hdTicket').innerHTML.slice(0, 200));

/* ================================================================ part 1: the Worker files a venue's email */
print('');
print('The Worker: who wrote to hello@ decides Venue support');
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
var logs = [];
console = { log: function (m) { logs.push(String(m)); }, warn: function () {}, error: function () {} };
(0, eval)(src);
var REAL_PROSPECT_FOR = helpProspectFor, REAL_INBOUND_FAILED = helpInboundFailed;   // kept: the tests below swap them out

var db, inserted, reads, failReads, fault, superset;
function reset() { db = { founding: [], groups: [], staff: [], prospects: [], venues: [] }; inserted = []; reads = []; failReads = false; fault = {}; superset = false; }
function rowsWith(rows, k, q) {
  return rows.filter(function (r) { var v = String(r[k] || '').toLowerCase(); return v && decodeURIComponent(q).toLowerCase().indexOf(v) >= 0; });
}
/* PostgREST's error as vpaInsert throws it: the table, then the WHOLE JSON answer. A check failure (23514) echoes the
   failing row in "details" (each value cut to 64 characters), so words the sender wrote can appear in it. */
function pgErr(table, code, row) {
  var vals = Object.keys(row || {}).map(function (k) { return String(row[k] == null ? 'null' : row[k]).slice(0, 64); }).join(', ');
  var body = code === '23505'
    ? { code: '23505', details: 'Key (email_message_id)=(' + (row && row.email_message_id) + ') already exists.', hint: null, message: 'duplicate key value violates unique constraint "' + table + '_email_message_id_key"' }
    : { code: '23514', details: 'Failing row contains (' + vals + ').', hint: null, message: 'new row for relation "' + table + '" violates check constraint "' + table + '_author_check"' };
  return new Error(table + ' insert failed: ' + JSON.stringify(body));
}
var older = {}, tagTicket = null;   // row 658: the OLDER reads in helpTicketFromEmail, each able to throw on its own
function olderRead(table, q) {
  if (table === 'vp_help_tickets' && /^email_message_id=/.test(q)) return 'dup_tickets';
  if (table === 'vp_help_ticket_notes' && /^email_message_id=/.test(q)) return 'dup_notes';
  if (table === 'vp_help_tickets' && /^ticket_no=/.test(q)) return 'tag';
  if (table === 'venueplay_founding' && /^contact_email=/.test(q)) return 'account';
  if (table === 'vp_venues' && /^founding_id=/.test(q)) return 'first_venue';
  if (table === 'vp_prospects' && /select=venue_id,email/.test(q)) return 'prospect';   // the Q23 reads (select=venue_id,email) and the older shape (row 478 rebase, 9 Dec 2026)
  return '';
}
vpaSelect = function (env, table, q) {
  reads.push(table + '?' + q);
  var which = olderRead(table, q);
  if (which && older[which]) return Promise.reject(new Error('network (' + which + ')'));
  if (which === 'tag' && tagTicket) return Promise.resolve([Object.assign({}, tagTicket)]);
  /* fault[table]: what the matcher's read of that table does (the founding fault hits only the matcher's or= read,
     never the older account-contact match): 'throw' rejects as a dropped connection does, 'now' throws before any
     promise, 'hang' never answers, 'junk' answers something that is not a list of rows. */
  var how = (table !== 'venueplay_founding' || /^or=/.test(q)) ? fault[table] : '';
  if (how === 'now') throw new Error('network (at once)');
  if (how === 'throw') return Promise.reject(new Error('network'));
  if (how === 'hang') return new Promise(function () {});
  if (how === 'junk') return Promise.resolve({ message: 'not rows' });
  return fakeSelect(table, q);
};
var fakeSelect = async function (table, q) {
  if (failReads) return [];   // vpaSelect fails open: an error reads as no rows
  /* superset: every row of the table, as a wider read (ilike's _ wildcard) can return; only the whole-address test stands */
  if (superset && SUPERSET_OF[table]) return db[SUPERSET_OF[table]].slice();
  if (table === 'vp_help_blocklist' || table === 'vp_help_tickets' || table === 'vp_help_ticket_notes') return [];
  if (table === 'venueplay_founding' && /^id=(in|eq)\./.test(q)) return db.founding.filter(function (r) { return r.id && decodeURIComponent(q).indexOf(r.id) >= 0; });   // Q23's read of a prospect venue's account by id
  if (table === 'venueplay_founding') return db.founding.filter(function (r) {
    return ['contact_email', 'invoice_email', 'unverified_email'].some(function (k) { return r[k] && decodeURIComponent(q).toLowerCase().indexOf(r[k].toLowerCase()) >= 0; });
  });
  if (table === 'vp_venue_groups') return rowsWith(db.groups, 'billing_email', q);
  if (table === 'vp_venue_staff') return rowsWith(db.staff, 'notify_email', q);
  if (table === 'vp_prospects') {
    if (/email=ilike\.\*?%2A|email=ilike\.%2A|\*@/.test(q) || /%2A%40/.test(q)) {   // helpProspectFor's domain read
      var dom = /(?:%2A|\*)(?:%40|@)([^&]+)/.exec(q); dom = dom ? decodeURIComponent(dom[1]).toLowerCase() : '';
      return db.prospects.filter(function (p) { return p.email.toLowerCase().slice(-(dom.length + 1)) === '@' + dom; });
    }
    return rowsWith(db.prospects, 'email', q);
  }
  if (table === 'vp_venues') return db.venues.slice();
  return [];
};
var SUPERSET_OF = { venueplay_founding: 'founding', vp_venue_groups: 'groups', vp_venue_staff: 'staff', vp_prospects: 'prospects' };
vpaInsert = async function (env, table, row) { inserted.push({ table: table, row: row }); return Object.assign({ id: 'id' + inserted.length }, row); };
vpaPatch = async function () { return []; };
helpInsertTicket = async function (env, t) { inserted.push({ table: 'vp_help_tickets', row: t }); return Object.assign({ id: 'tk' + inserted.length, ticket_no: 3000 + inserted.length, reply_token: 'tok' }, t); };
helpAnnounce = async function () {}; helpAcknowledge = async function () {}; helpNotifyStaff = async function () {};
helpVenueName = async function () { return ''; }; vpaAudit = async function () { return true; };
helpJunkSafe = async function () { return true; };   // junk is test-help-junk.js's; here nothing is junk unless a rule says so
helpListSeen = async function () { return true; };
function run(promise) { var out, err, done = false; promise.then(function (v) { out = v; done = true; }, function (e) { err = e; done = true; }); settle(); if (err) throw err; if (!done) throw new Error('did not settle'); return out; }
var ENV = { SUPABASE_URL: 'https://x.test', SUPABASE_SERVICE_KEY: 'k' };
function mail(fromEmail, title, extra) {
  return Object.assign({ headers: {}, title: title || 'Re: How is venueplay going at Erica Hotel?', from: { name: 'Someone', email: fromEmail }, reply_to: null,
    message_id: '<m' + Math.random() + '@x>', text: 'Going well thanks, the trivia night was packed.' }, extra || {});
}
function filed(fromEmail, to, extra) {
  inserted = [];
  var r = run(helpTicketFromEmail(ENV, to || 'hello@venueplay.com.au', mail(fromEmail, null, extra)));
  var t = inserted.filter(function (i) { return i.table === 'vp_help_tickets'; })[0];
  return { action: r.action, category: t ? t.row.category : null, brand: t ? t.row.brand : null, venue_id: t ? t.row.venue_id : null };
}

reset(); db.founding.push({ id: 'f1', contact_email: 'manager@ericahotel.test' }); db.venues.push({ id: '11111111-1111-4111-8111-111111111111' });
var f = filed('manager@ericahotel.test');
check('a venue account\'s contact writing to hello@ (the Erica Hotel reply) is Venue support, on its venue', f.action === 'ticket' && f.category === 'venue_support' && f.venue_id === '11111111-1111-4111-8111-111111111111', f);

reset(); db.founding.push({ id: 'f2', contact_email: 'owner@pub.test', invoice_email: 'books@pub.test' });
f = filed('books@pub.test');
check('the account\'s invoice address is a venue too', f.category === 'venue_support', f);
reset(); db.founding.push({ id: 'f3', contact_email: 'x@pub.test', unverified_email: 'new@pub.test' });
check('the account\'s unconfirmed address is a venue too', filed('new@pub.test').category === 'venue_support');
reset(); db.groups.push({ billing_email: 'accounts@pubgroup.test' });
check('a group\'s billing address is a venue', filed('accounts@pubgroup.test').category === 'venue_support');
reset(); db.staff.push({ notify_email: 'marketing@pub.test' });
check('a marketing login\'s notify address is a venue', filed('marketing@pub.test').category === 'venue_support');

reset(); db.prospects.push({ email: 'gm@signedup.test', venue_id: null, founding_id: 'fx' });
helpProspectFor = (function (orig) { return async function () { return null; }; })(helpProspectFor);   // signed up: not a prospect any more
check('a prospect who has since signed up (no longer a lead) is a venue', filed('gm@signedup.test').category === 'venue_support');

print('');
print('The Worker: everyone else is filed exactly as before');
reset();
f = filed('stranger@example.test');
check('an unknown sender to hello@ stays General (as today)', f.action === 'ticket' && f.category === 'general', f);
reset(); db.founding.push({ id: 'f4', contact_email: 'boss@pub.test' });
check('a colleague at the same domain is NOT taken for the venue (whole address only)', filed('barstaff@pub.test').category === 'general');
reset(); db.founding.push({ id: 'f5', contact_email: 'person@gmail.com' });
check('another gmail user is not the venue that uses gmail', filed('someoneelse@gmail.com').category === 'general');
reset(); db.founding.push({ id: 'f6', contact_email: 'dean@venueplay.com.au' });
check('our own domains are never a venue sender', filed('dean@venueplay.com.au').category === 'general');
reset(); db.founding.push({ id: 'f7', contact_email: 'manager@ericahotel.test' }); failReads = true;
check('a failed database read files as General (never lost, never guessed)', filed('manager@ericahotel.test').category === 'general');
reset(); db.founding.push({ id: 'f8', contact_email: 'manager@ericahotel.test' });
check('a known venue writing to support@ stays Venue support', filed('manager@ericahotel.test', 'support@venueplay.com.au').category === 'venue_support');
check('a known venue writing to accounts@ stays Accounts', filed('manager@ericahotel.test', 'accounts@venueplay.com.au').category === 'accounts');
check('a known venue writing to sales@ stays Sales', filed('manager@ericahotel.test', 'sales@venueplay.com.au').category === 'sales');
check('a known venue address writing to PartyPlay\'s hello@ is PartyPlay General, untouched', (function () { var x = filed('manager@ericahotel.test', 'hello@partyplay.com.au'); return x.brand === 'partyplay' && x.category === 'general'; })());
reset(); db.founding.push({ id: 'f9', contact_email: 'manager@ericahotel.test' });
check('a remittance from a venue stays Accounts', filed('manager@ericahotel.test', null, { title: 'Remittance advice', text: 'Remittance advice: payment of $33.00 has been made to VenuePlay' }).category === 'accounts');
reset();
helpProspectFor = async function () { return { venue_id: null, why: 'their address' }; };
check('a prospect (not signed up) stays Sales', filed('lead@newpub.test').category === 'sales');

print('');
print('The Worker: the venue lookup can never cost the ticket (review 1 Dec: a thrown read lost it)');
var timers = [];
setTimeout = function (fn, ms) { timers.push({ fn: fn, ms: ms, cleared: false }); return timers.length; };
clearTimeout = function (id) { if (timers[id - 1]) timers[id - 1].cleared = true; };
function fireTimers() { timers.slice().forEach(function (t) { if (!t.cleared) { t.cleared = true; t.fn(); } }); settle(); }
helpProspectFor = async function () { return null; };
/* start: filing begins, the microtasks run, no timer is fired; .done says whether it finished without waiting */
function start(fromEmail) {
  inserted = []; timers = [];
  var st = { done: false };
  var p;
  try { p = helpTicketFromEmail(ENV, 'hello@venueplay.com.au', mail(fromEmail)); } catch (e) { st.done = true; st.err = e; return st; }
  p.then(function (v) { st.out = v; st.done = true; }, function (e) { st.err = e; st.done = true; });
  settle();
  return st;
}
function result(st) {
  var t = inserted.filter(function (i) { return i.table === 'vp_help_tickets'; })[0];
  return { done: st.done, err: st.err ? String(st.err.message || st.err) : null, action: st.out && st.out.action, category: t ? t.row.category : null };
}
function filedGeneral(r) { return r.done && !r.err && r.action === 'ticket' && r.category === 'general'; }
function matcher(addr) {   // the matcher on its own, timers not fired
  var st = { done: false };
  timers = [];
  helpKnownVenueSender(ENV, addr).then(function (v) { st.out = v; st.done = true; }, function (e) { st.err = e; st.done = true; });
  settle();
  return st;
}

reset(); db.founding.push({ id: 'g1', contact_email: 'manager@ericahotel.test' });
var realKnown = helpKnownVenueSender;
helpKnownVenueSender = function () { return Promise.reject(new Error('network')); };
var r = result(start('manager@ericahotel.test'));
helpKnownVenueSender = realKnown;
check('a venue lookup that throws as a whole still files a General ticket (and does not throw)', filedGeneral(r), r);

['venueplay_founding', 'vp_venue_groups', 'vp_venue_staff', 'vp_prospects'].forEach(function (tb) {
  reset(); fault[tb] = 'throw';
  r = result(start('stranger@example.test'));
  check('one read (' + tb + ') throwing: a General ticket, at once (no waiting out the time limit)', filedGeneral(r), r);
});
reset(); fault = { venueplay_founding: 'throw', vp_venue_groups: 'throw', vp_venue_staff: 'throw', vp_prospects: 'throw' };
r = result(start('manager@ericahotel.test'));
check('every read throwing: a General ticket, at once, nothing thrown', filedGeneral(r), r);
reset(); fault = { venueplay_founding: 'now', vp_venue_groups: 'now', vp_venue_staff: 'now', vp_prospects: 'now' };
r = result(start('manager@ericahotel.test'));
check('every read throwing before it even starts: a General ticket, nothing thrown', filedGeneral(r), r);
reset(); fault = { venueplay_founding: 'junk', vp_venue_groups: 'junk', vp_venue_staff: 'junk', vp_prospects: 'junk' };
r = result(start('manager@ericahotel.test'));
check('every read answering nonsense: a General ticket, nothing thrown', filedGeneral(r), r);

reset(); db.groups.push({ billing_email: 'accounts@pubgroup.test' }); fault.venueplay_founding = 'throw';
r = result(start('accounts@pubgroup.test'));
check('a failed read does not hide a match from another read (account read throws, group billing matches)', r.done && r.category === 'venue_support', r);
reset(); db.prospects.push({ email: 'gm@signedup.test' }); fault.venueplay_founding = 'now';
r = result(start('gm@signedup.test'));
check('a read that throws at once does not stop the others (account read, prospect matches)', r.done && r.category === 'venue_support', r);
reset(); db.founding.push({ id: 'g2', contact_email: 'x@pub.test', invoice_email: 'books@pub.test' }); fault.vp_prospects = 'throw'; fault.vp_venue_staff = 'junk';
r = result(start('books@pub.test'));
check('a match from a read that worked counts while other reads fail', r.done && r.category === 'venue_support', r);

print('');
print('The Worker: a read that hangs files General when the time is up');
reset(); fault.vp_venue_groups = 'hang';
var st = start('stranger@example.test');
var budget = timers.filter(function (t) { return !t.cleared; }).map(function (t) { return t.ms; });
check('while a read hangs, the matcher holds one time limit of at most 1500 ms', budget.length === 1 && budget[0] > 0 && budget[0] <= 1500, budget);
fireTimers();
r = result(st);
check('when the time is up: a General ticket, nothing thrown', filedGeneral(r), r);
reset(); fault = { venueplay_founding: 'hang', vp_venue_groups: 'hang', vp_venue_staff: 'hang', vp_prospects: 'hang' };
st = start('manager@ericahotel.test'); fireTimers(); r = result(st);
check('every read hanging: a General ticket when the time is up', filedGeneral(r), r);
reset(); db.staff.push({ notify_email: 'marketing@pub.test' }); fault.vp_prospects = 'hang';
st = start('marketing@pub.test'); r = result(st);
check('a match does not wait for a read that hangs (Venue support at once)', r.done && r.category === 'venue_support', r);
reset(); var m = matcher('stranger@example.test');
check('the matcher with nothing found answers no at once and leaves no timer running', m.done && m.out === false && timers.every(function (t) { return t.cleared; }), [m, timers]);

print('');
print('The Worker: whole address only, even when a read returns near misses');
var NEAR = [['xboss@pub.test', 'boss@pub.test', 'a longer address that ends with the stored one'],
            ['a_b@pub.test', 'axb@pub.test', 'an address that only matches with ilike\'s _ wildcard'],
            ['barstaff@pub.test', 'boss@pub.test', 'the same domain only'],
            ['boss@pub.test.au', 'boss@pub.test', 'a longer domain that starts with the stored one']];
var SOURCES = [['founding', 'contact_email'], ['founding', 'invoice_email'], ['founding', 'unverified_email'],
               ['groups', 'billing_email'], ['staff', 'notify_email'], ['prospects', 'email']];
SOURCES.forEach(function (src) {
  NEAR.forEach(function (n) {
    reset(); superset = true;
    var row = { id: 'n1' }; row[src[1]] = n[1]; db[src[0]].push(row);
    var got = result(start(n[0]));
    check(src[0] + '.' + src[1] + ' = ' + n[1] + ', sender ' + n[0] + ' (' + n[2] + '): General', filedGeneral(got), got);
  });
  reset(); superset = true;
  var exact = { id: 'n2' }; exact[src[1]] = 'Boss@Pub.test'; db[src[0]].push(exact);
  var hit = result(start('boss@pub.test'));
  check(src[0] + '.' + src[1] + ': the exact address (any case) among near misses is still the venue', hit.done && hit.category === 'venue_support', hit);
});

print('');
print('The Worker: none of our own domains is ever a venue (the list read from the code, and the ones it must hold)');
var listed = /const HELP_OWN_DOMAINS = (\[[^\]]*\]);/.exec(src);
listed = listed ? JSON.parse(listed[1].replace(/'/g, '"')) : [];
var MUST_HOLD = ['venueplay.com.au', 'partyplay.com.au', 'gflam.com.au', 'gflam.com'];
check('the code\'s list holds every domain we send from', MUST_HOLD.every(function (d) { return listed.indexOf(d) >= 0; }), listed);
MUST_HOLD.concat(listed.filter(function (d) { return MUST_HOLD.indexOf(d) < 0; })).forEach(function (d) {
  ['dean@' + d, 'hello@send.' + d].forEach(function (a) {
    reset(); db.founding.push({ id: 'o1', contact_email: a }); db.groups.push({ billing_email: a }); db.staff.push({ notify_email: a }); db.prospects.push({ email: a });
    var mm = matcher(a);
    check(a + ' is never a venue, though it sits on every list', mm.done && mm.out === false, mm);
  });
});

/* ================================================================ row 658: an older read that throws never costs the mail */
print('');
print('The Worker: an older read that throws never costs the mail (row 658)');
var OLDER = ['dup_tickets', 'dup_notes', 'tag', 'account', 'first_venue', 'prospect'];
var acked, skipped;
helpAcknowledge = async function (env, t) { if (!t.lead) acked.push(t); return !t.lead; };   // a lead is never thanked (helpAcknowledge's first rule)
var REAL_ACK_SKIPPED = helpAckSkipped;
helpAckSkipped = async function (env, t, to, reason) { skipped.push(reason); };
function reset658() { reset(); older = {}; tagTicket = null; acked = []; skipped = []; timers = []; helpProspectFor = REAL_PROSPECT_FOR; }
/* file one mail, never letting a rejection escape the check */
function file658(fromEmail, to, extra) {
  inserted = []; acked = []; skipped = []; timers = [];
  var st = { done: false };
  var m = mail(fromEmail, null, extra);
  try { helpTicketFromEmail(ENV, to || 'hello@venueplay.com.au', m).then(function (v) { st.out = v; st.done = true; }, function (e) { st.err = e; st.done = true; }); }
  catch (e) { st.err = e; st.done = true; }
  settle(); if (!st.done) { fireTimers(); }
  var tk = inserted.filter(function (i) { return i.table === 'vp_help_tickets'; });
  return { done: st.done, err: st.err ? String(st.err.message || st.err) : null, action: st.out && st.out.action, tickets: tk.length,
           category: tk[0] ? tk[0].row.category : null, venue_id: tk[0] ? tk[0].row.venue_id : null, junk: tk[0] ? tk[0].row.junk : undefined,
           acked: acked.length, skipped: skipped.slice(), notes: inserted.filter(function (i) { return i.table === 'vp_help_ticket_notes'; }).length };
}
function ticketed(x) { return x.done && !x.err && x.action === 'ticket' && x.tickets === 1; }

OLDER.forEach(function (k) {
  reset658(); older[k] = true;
  var x = file658('stranger@example.test');
  check('the ' + k + ' read throwing: a stranger\'s mail is still a ticket (General), nothing thrown', ticketed(x) && x.category === 'general', x);
});
reset658(); OLDER.forEach(function (k) { older[k] = true; });
fault = { venueplay_founding: 'throw', vp_venue_groups: 'throw', vp_venue_staff: 'throw', vp_prospects: 'throw' };
var x = file658('manager@ericahotel.test');
check('EVERY read throwing (the older six and the venue lookup\'s four): still one General ticket, nothing thrown', ticketed(x) && x.category === 'general', x);
check('every read throwing: the sender is still thanked (a stranger as far as anyone can tell)... unless the prospect read failed, which it did: no auto reply, a note', x.acked === 0 && x.skipped.join() === 'prospect_unknown', x);

print('');
print('The duplicate check failing: not a duplicate, and the unique Message-ID still stops a second copy');
reset658(); older.dup_tickets = true; older.dup_notes = true;
var stored = {};
var fakeInsert = helpInsertTicket;
helpInsertTicket = async function (env, t) {
  if (t.email_message_id && stored[t.email_message_id]) throw pgErr('vp_help_tickets', '23505', t);
  stored[t.email_message_id] = 1; return fakeInsert(env, t);
};
var again = mail('stranger@example.test');
inserted = [];
var first = run(helpTicketFromEmail(ENV, 'hello@venueplay.com.au', again));
var second = run(helpTicketFromEmail(ENV, 'hello@venueplay.com.au', again));
helpInsertTicket = fakeInsert;
check('first delivery, duplicate check down: filed', first.action === 'ticket', first);
check('the same mail again, duplicate check still down: "duplicate", not a second ticket (the insert refused it)', second.action === 'duplicate', second);
reset658(); var midSeen = mail('stranger@example.test');
var SELECT_658 = vpaSelect;
vpaSelect = (function (orig) { return function (env, table, q) { if (table === 'vp_help_tickets' && /^email_message_id=/.test(q)) return Promise.resolve([{ ticket_no: 1 }]); return orig(env, table, q); }; })(vpaSelect);
var dupOk = run(helpTicketFromEmail(ENV, 'hello@venueplay.com.au', midSeen));
check('a duplicate check that WORKS still answers duplicate (the guard changes only the failure)', dupOk.action === 'duplicate', dupOk);
vpaSelect = SELECT_658;

print('');
print('The reply-tag read failing: the reply becomes a new ticket, never lost');
var TAGGED = { title: 'Re: your question [#1042-abcdefgh12]' };
reset658(); tagTicket = { id: 'tk1042', ticket_no: 1042, reply_token: 'abcdefgh12', brand: 'venueplay', status: 'open', contact_email: 'stranger@example.test' };
x = file658('stranger@example.test', null, TAGGED);
check('tag read works: the reply goes on #1042 as a note (as today)', x.action === 'note' && x.tickets === 0 && x.notes === 1, x);
older.tag = true;
x = file658('stranger@example.test', null, TAGGED);
check('tag read throws: a new ticket instead (not a note on a ticket we could not read, not lost)', ticketed(x) && x.notes === 0, x);

print('');
print('The account match failing');
reset658(); db.founding.push({ id: 'h1', contact_email: 'manager@ericahotel.test' }); db.venues.push({ id: '22222222-2222-4222-8222-222222222222' });
older.account = true;
x = file658('manager@ericahotel.test');
check('the account read throws: still a ticket; the venue lookup (its own reads) still finds the venue: Venue support, no venue on it', ticketed(x) && x.category === 'venue_support' && !x.venue_id, x);
reset658(); db.founding.push({ id: 'h2', contact_email: 'manager@ericahotel.test' }); db.venues.push({ id: '22222222-2222-4222-8222-222222222222' });
older.first_venue = true;
var prospectAsked = 0; helpProspectFor = async function () { prospectAsked++; return null; };
x = file658('manager@ericahotel.test');
check('the account matched but its venue read throws: still a customer, Venue support, no venue on it, thanked as one', ticketed(x) && x.category === 'venue_support' && !x.venue_id && x.acked === 1, x);
check('... and never looked up as a prospect (an account holder is a customer)', prospectAsked === 0, prospectAsked);
var realPhish = helpPhishing; helpPhishing = function () { return 'brand name from an outside domain'; };
x = file658('manager@ericahotel.test');
helpPhishing = realPhish;
check('... and never dropped as phishing (a venue we know is never dropped)', ticketed(x), x);

print('');
print('The prospect read failing: unknown fails CLOSED for the support line and the auto reply, OPEN for the ticket');
/* an unsigned prospect: on the venue lookup's list too. Q23 (row 478) counts a prospect row as a lead only through its venue and that venue's
   unsigned account, so the fixture has both (a pending account, contact address not the sender's). */
var LEADPUB = { prospect: { email: 'leadpub.gm@gmail.com', venue_id: '33333333-3333-4333-8333-333333333333', founding_id: '44444444-4444-4444-8444-444444444444' },
  venue: { id: '33333333-3333-4333-8333-333333333333', founding_id: '44444444-4444-4444-8444-444444444444' },
  founding: { id: '44444444-4444-4444-8444-444444444444', status: 'pending', contact_email: 'owner@leadpub.test' } };
reset658(); db.prospects.push(LEADPUB.prospect); db.venues.push(LEADPUB.venue); db.founding.push(LEADPUB.founding);
x = file658('leadpub.gm@gmail.com');
check('prospect read works: Sales, no auto reply (as today)', ticketed(x) && x.category === 'sales' && x.acked === 0, x);
older.prospect = true;
x = file658('leadpub.gm@gmail.com');
check('prospect read throws: still a ticket', ticketed(x), x);
check('... NOT Venue support though the venue lookup knows the address (no support line for a maybe-prospect)', x.category === 'general', x);
check('... no automatic reply (it may be a lead, Dean 2 Nov); the skip is written on the ticket', x.acked === 0 && x.skipped.join() === 'prospect_unknown', x);
var realJunk = helpJunkReason; helpJunkReason = function () { return 'bulk'; };
x = file658('leadpub.gm@gmail.com');
helpJunkReason = realJunk;
check('... never sorted into Junk (a person sees it in Needs reply)', ticketed(x) && !x.junk, x);
reset658(); older.prospect = true;
x = file658('stranger@example.test', 'support@venueplay.com.au');
check('a stranger to support@ while the prospect read is down: filed by the address\'s kind, no auto reply (so no "call us" line)', ticketed(x) && x.category === 'venue_support' && x.acked === 0, x);
/* ROW 478 REBASE (9 Dec 2026): Q23 now asks the prospect check about a KNOWN ACCOUNT too (is its venue an unsigned prospect?).
   When that read throws, the account holder is handled as before Q23: a customer, Venue support, thanked; never "unknown". */
reset658(); db.founding.push({ id: 'h3', contact_email: 'manager@ericahotel.test' }); db.venues.push({ id: '22222222-2222-4222-8222-222222222222' });
older.prospect = true;
x = file658('manager@ericahotel.test');
check('a known account while the prospect read is down: still a customer, Venue support on its venue, thanked, no "prospect_unknown" skip',
  ticketed(x) && x.category === 'venue_support' && x.venue_id === '22222222-2222-4222-8222-222222222222' && x.acked === 1 && x.skipped.length === 0, x);
reset658(); helpProspectFor = REAL_PROSPECT_FOR;
var skipWords = /\bprospect_unknown: '([^']+)'/.exec(src);
check('the skip reason has its words for the ticket note (HELP_ACK_SKIP_WORDS.prospect_unknown)', !!skipWords && /prospect check could not be read/.test(skipWords[1]) && !/[–—]/.test(skipWords[1]), skipWords && skipWords[1]);

print('');
print('The last resort: the ticket write itself failing still alerts staff (and nothing is sent to the sender)');
var failedInfo = [], alerts = [];
helpInboundFailed = async function (env, info) { failedInfo.push(info); return REAL_INBOUND_FAILED(env, info); };
var realLimit = helpLimit, realSend = helpSendEmail, realRead = helpReadRaw, realParse = helpParseEmail, realFwd = helpForwardFailed;
helpLimit = async function () { return true; };
helpSendEmail = async function (env, m) { alerts.push(m); return true; };
helpReadRaw = async function () { return 'raw'; };
reset658(); older = { dup_tickets: true, dup_notes: true, account: true, prospect: true };
var lost = mail('stranger@example.test');
helpParseEmail = function () { return lost; };
helpInsertTicket = async function () { throw new Error('database down'); };
var inb, inbErr = null;
helpInboundEmail({ to: 'hello@help.venueplay.com.au', from: 'stranger@example.test', headers: { get: function () { return ''; } } }, ENV)
  .then(function (v) { inb = v; }, function (e) { inbErr = e; }); settle();
helpInsertTicket = fakeInsert; helpLimit = realLimit; helpSendEmail = realSend; helpReadRaw = realRead; helpParseEmail = realParse; helpInboundFailed = REAL_INBOUND_FAILED;
check('the handler does not throw and answers "failed"', !inbErr && inb && inb.action === 'failed', [inb, inbErr && String(inbErr)]);
check('the failure is reported once, stage "file", with the sender', failedInfo.length === 1 && failedInfo[0].stage === 'file' && failedInfo[0].from === 'stranger@example.test', failedInfo);
check('ONE staff alert goes out, to the staff address only (never the sender)', alerts.length === 1 && alerts[0].to !== 'stranger@example.test' && /could not be filed/.test(alerts[0].subject), alerts.map(function (a) { return [a.to, a.subject]; }));

/* ================================================================ note duplicate (1 Dec 2026, review of row 658) */
print('');
print('A reply already stored as a note, redelivered while the notes duplicate check is down: a duplicate, never an alert');
var REAL_INSERT_ND = vpaInsert, REAL_NOTIFY_ND = helpNotifyStaff, notesStored = {}, noteFault = null, notified = 0;
vpaInsert = async function (env, table, row) {
  if (table === 'vp_help_ticket_notes' && noteFault) throw (noteFault === '23514' ? pgErr(table, '23514', row) : new Error(noteFault));
  if (table === 'vp_help_ticket_notes' && String(row.author || '').length > 200) throw pgErr(table, '23514', row);   // migration 106: author <= 200
  if (table === 'vp_help_ticket_notes' && row.email_message_id) {
    if (notesStored[row.email_message_id]) throw pgErr(table, '23505', row);
    notesStored[row.email_message_id] = 1;
  }
  return REAL_INSERT_ND(env, table, row);
};
helpNotifyStaff = async function () { notified++; };
var TAGGED_ND = { title: 'Re: your question [#1042-abcdefgh12]' };
function tag1042() { tagTicket = { id: 'tk1042', ticket_no: 1042, reply_token: 'abcdefgh12', brand: 'venueplay', status: 'open', contact_email: 'stranger@example.test' }; }
reset658(); tag1042(); notesStored = {}; noteFault = null; older.dup_notes = true;
var replyND = mail('stranger@example.test', null, TAGGED_ND);
var nd = [], ndInserts = [];
[0, 1].forEach(function () {
  inserted = []; notified = 0;
  var st = {}; helpTicketFromEmail(ENV, 'hello@venueplay.com.au', replyND).then(function (v) { st.out = v; }, function (e) { st.err = e; }); settle();
  nd.push({ action: st.out && st.out.action, err: st.err ? String(st.err.message || st.err) : null, notified: notified,
    notes: inserted.filter(function (i) { return i.table === 'vp_help_ticket_notes'; }).length,
    tickets: inserted.filter(function (i) { return i.table === 'vp_help_tickets'; }).length });
});
check('first delivery (notes check down, tag read works): the reply is a note on #1042', nd[0].action === 'note' && nd[0].notes === 1 && nd[0].tickets === 0 && !nd[0].err, nd[0]);
check('the same reply redelivered, notes check still down: "duplicate", nothing thrown (so no "could not be filed" alert)', nd[1].action === 'duplicate' && !nd[1].err, nd[1]);
check('... exactly ONE note on file in all, no second note and no new ticket', Object.keys(notesStored).length === 1 && nd[1].notes === 0 && nd[1].tickets === 0, [notesStored, nd[1]]);
check('... and the staff are not told about a "reply" a second time', nd[1].notified === 0, nd[1]);

print('');
print('A note insert failing for any OTHER reason still fails loudly (alert, "failed"), never a silent duplicate');
reset658(); tag1042(); notesStored = {}; noteFault = 'connection reset by peer'; older.dup_notes = true;
var failedND = [], alertsND = [];
helpInboundFailed = async function (env, info) { failedND.push(info); return REAL_INBOUND_FAILED(env, info); };
var realLimitND = helpLimit, realSendND = helpSendEmail, realReadND = helpReadRaw, realParseND = helpParseEmail;
helpLimit = async function () { return true; };
helpSendEmail = async function (env, m) { alertsND.push(m); return true; };
helpReadRaw = async function () { return 'raw'; };
helpParseEmail = function () { return mail('stranger@example.test', null, TAGGED_ND); };
var inbND, inbNDErr = null;
helpInboundEmail({ to: 'hello@help.venueplay.com.au', from: 'stranger@example.test', headers: { get: function () { return ''; } } }, ENV)
  .then(function (v) { inbND = v; }, function (e) { inbNDErr = e; }); settle();
helpLimit = realLimitND; helpSendEmail = realSendND; helpReadRaw = realReadND; helpParseEmail = realParseND; helpInboundFailed = REAL_INBOUND_FAILED;
check('a non-unique note insert error: the handler answers "failed" (not "duplicate")', !inbNDErr && inbND && inbND.action === 'failed', [inbND, inbNDErr && String(inbNDErr)]);
check('... one failure record and ONE staff alert, never to the sender', failedND.length === 1 && alertsND.length === 1 && alertsND[0].to !== 'stranger@example.test', [failedND.length, alertsND.map(function (a) { return a.to; })]);

print('');
print('The known edge (documented, not handled): notes check AND tag read both down');
reset658(); tag1042(); notesStored = {}; noteFault = null; older.dup_notes = true; older.tag = true;
x = file658('stranger@example.test', null, TAGGED_ND);
check('both down: the redelivered reply becomes ONE new ticket (no throw, no alert; staff can merge it). Written on the code', ticketed(x) && x.notes === 0, x);
reset658(); tag1042(); older.dup_notes = true;
x = file658('stranger@example.test', null, TAGGED_ND);
check('... while with only the notes check down and the tag read working there is NO extra ticket', x.tickets === 0 && x.action === 'note', x);

/* ================================================================ fix 1 (2 Dec 2026): the duplicate is read from the CODE */
print('');
print('A check failure whose row mentions "duplicate" or "unique" is NOT a duplicate (fix 1): failed, one alert, never silent');
function inboundOnce(m) {
  var fl = [], al = [], out, err = null;
  helpInboundFailed = async function (env, info) { fl.push(info); return REAL_INBOUND_FAILED(env, info); };
  var rl = helpLimit, rs = helpSendEmail, rr = helpReadRaw, rp = helpParseEmail;
  helpLimit = async function () { return true; };
  helpSendEmail = async function (env, mm) { al.push(mm); return true; };
  helpReadRaw = async function () { return 'raw'; };
  helpParseEmail = function () { return m; };
  helpInboundEmail({ to: 'hello@help.venueplay.com.au', from: m.from.email, headers: { get: function () { return ''; } } }, ENV)
    .then(function (v) { out = v; }, function (e) { err = e; }); settle();
  helpLimit = rl; helpSendEmail = rs; helpReadRaw = rr; helpParseEmail = rp; helpInboundFailed = REAL_INBOUND_FAILED;
  return { action: out && out.action, err: err ? String(err.message || err) : null, failed: fl.length, alerts: al.length, alertTo: al.map(function (a) { return a.to; }) };
}
[['the reply text', { text: 'Hi, is this a duplicate charge on our invoice? It looks unique to us.' }],
 ['the display name', { from: { name: 'Unique Duplicate Hospitality Group', email: 'stranger@example.test' } }],
 ['the Message-ID', { message_id: '<unique.duplicate.123@mailer.x>' }]].forEach(function (c) {
  reset658(); tag1042(); notesStored = {}; noteFault = '23514';
  var y = inboundOnce(mail('stranger@example.test', null, Object.assign({}, TAGGED_ND, c[1])));
  var probe = pgErr('vp_help_ticket_notes', '23514', { body: c[1].text || '', author: c[1].from ? c[1].from.name : '', email_message_id: c[1].message_id || '' });
  check('note insert: a 23514 with "duplicate" in ' + c[0] + ' (the error text does carry the word) = "failed" + ONE staff alert, never "duplicate"',
    /duplicate/i.test(probe.message) && y.action === 'failed' && !y.err && y.failed === 1 && y.alerts === 1 && y.alertTo[0] !== 'stranger@example.test', y);
});
noteFault = null;

print('');
print('A long From display name never fails the reply (fix 1: the note author is capped to the column\'s 200)');
reset658(); tag1042(); notesStored = {}; noteFault = null;
var longName = 'Duplicate Hospitality ' + new Array(40).join('Group ');
x = file658('other@example.test', null, Object.assign({}, TAGGED_ND, { from: { name: longName, email: 'other@example.test' } }));
var noteRow = (inserted.filter(function (i) { return i.table === 'vp_help_ticket_notes'; })[0] || {}).row || {};
check('a 230-character display name from an address that is not the ticket\'s: still a note on #1042, nothing thrown', x.action === 'note' && !x.err && x.notes === 1 && x.tickets === 0, x);
check('... its author fits the column (<= 200) and still shows the address', String(noteRow.author || '').length <= 200 && /<other@example\.test>/.test(noteRow.author || ''), noteRow.author);

print('');
print('The TICKET insert reads the code too (fix 1; pre-existing on live main): a 23514 is a failed mail, not a duplicate');
var REAL_HIT = helpInsertTicket;
helpInsertTicket = async function (env, t) { throw pgErr('vp_help_tickets', '23514', { message: t.message, contact_name: t.contact_name, email_message_id: t.email_message_id }); };
reset658();
var yt = inboundOnce(mail('stranger@example.test', null, { text: 'Is this a duplicate invoice? We are a unique venue.' }));
helpInsertTicket = REAL_HIT;
check('ticket insert: a 23514 whose row says "duplicate" = "failed" + ONE staff alert (the mail is never dropped silently)', yt.action === 'failed' && !yt.err && yt.failed === 1 && yt.alerts === 1, yt);
reset658();
var dupT = mail('stranger@example.test'), seenT = {};
helpInsertTicket = async function (env, t) { if (seenT[t.email_message_id]) throw pgErr('vp_help_tickets', '23505', t); seenT[t.email_message_id] = 1; return REAL_HIT(env, t); };
older.dup_tickets = true; older.dup_notes = true;
var t1 = file658('stranger@example.test', null, { message_id: dupT.message_id });
var t2 = file658('stranger@example.test', null, { message_id: dupT.message_id });
helpInsertTicket = REAL_HIT;
check('ticket insert: a real 23505 (PostgREST\'s JSON) on a redelivery is still "duplicate", no second ticket', t1.action === 'ticket' && t2.action === 'duplicate' && t2.tickets === 0, [t1, t2]);
check('the duplicate test reads the code field: a bare 23505 in words is not it, the JSON field is', !vpaIsUniqueViolation(new Error('x insert failed: duplicate key value violates unique constraint (23505)')) && vpaIsUniqueViolation(pgErr('x', '23505', {})) && !vpaIsUniqueViolation(pgErr('x', '23514', { body: '"code":"23505"' })), null);
vpaInsert = REAL_INSERT_ND; helpNotifyStaff = REAL_NOTIFY_ND; noteFault = null;

print('');
print(ran + ' checks, ' + fails + ' failed');
if (fails) print('FAILED');
/* 5 Dec 2026: "N checks, 0 failed" is not a line the ONE pass judge reads (tools/passwording.py), so prove-checks called this
   suite red even unbroken and every row on it was "proven" whatever it broke. The house line, last, only on a clean run. */
if (!fails) print('ALL ' + ran + ' CHECKS PASSED');
