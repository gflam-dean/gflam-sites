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

print('The hint under the reply box (one line per kind of ticket)');
function hint(brand, cat) { return R.replyHint ? R.replyHint({ brand: brand, category: cat }) : 'replyHint missing'; }
var VENUE_HINT = 'To add the support number, change Kind to Venue support.';
check('a VenuePlay General ticket (the Erica Hotel case): says what to do, never "player"', hint('venueplay', 'general') === VENUE_HINT, hint('venueplay', 'general'));
check('a VenuePlay Player support ticket: the same short line, never "player ticket"', hint('venueplay', 'patron_support') === VENUE_HINT, hint('venueplay', 'patron_support'));
['venue_support', 'accounts', 'sales'].forEach(function (c) {
  check('a VenuePlay ' + c + ' ticket: no hint at all (the support line can go in)', hint('venueplay', c) === '', hint('venueplay', c));
});
['general', 'patron_support', 'venue_support', 'accounts', 'sales'].forEach(function (c) {
  check('a PartyPlay ' + c + ' ticket: says it is PartyPlay, never "player"', hint('partyplay', c) === 'This is a PartyPlay ticket, so the support phone line cannot go in it.', hint('partyplay', c));
});
var everyHint = ['venueplay', 'partyplay'].map(function (b) { return ['general', 'patron_support', 'venue_support', 'accounts', 'sales'].map(function (c) { return hint(b, c); }).join('|'); }).join('|');
check('no hint for any kind calls the ticket a player\'s', !/player/i.test(everyHint), everyHint);
check('no long dashes in the hint', !/[–—]/.test(everyHint));
check('the page file no longer builds the words "player ticket"', !/player"\) \+ " ticket|"player ticket/.test(readFile('venueplay/app/vp-helpdesk-hq.js')));

print('');
print('The "This is a venue" tap: who gets it');
function tap(brand, cat) { return R.venueTapFor ? R.venueTapFor({ brand: brand, category: cat }) : 'venueTapFor missing'; }
check('a VenuePlay General ticket gets it', tap('venueplay', 'general') === true);
check('a VenuePlay Player support ticket gets it (a venue may have used the player form)', tap('venueplay', 'patron_support') === true);
check('Venue support, Accounts and Sales do not (already allowed the line)', tap('venueplay', 'venue_support') === false && tap('venueplay', 'accounts') === false && tap('venueplay', 'sales') === false);
check('PartyPlay never does (a PartyPlay host never gets the support line)', tap('partyplay', 'general') === false && tap('partyplay', 'patron_support') === false);
check('the tap sets Kind = Venue support and nothing else', JSON.stringify(R.VENUE_PATCH) === '{"category":"venue_support"}', R.VENUE_PATCH);

print('');
print('The tap, run on a rendered ticket (the Erica Hotel shape)');
var T = { id: 'tk1062', ticket_no: 1062, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', channel: 'email',
          subject: 'Re: How is venueplay going at Erica Hotel?', message: 'Going well thanks', contact_name: 'Erica Manager', contact_email: 'manager@ericahotel.test' };
var refuse = false;
server = function (path, body) {
  if (path === '/admin/help/get') return { json: { ticket: Object.assign({}, T), notes: [], venue_name: 'Erica Hotel' } };
  if (path === '/admin/help/update') {
    if (refuse) return { status: 400, json: { error: 'That is not one of the choices.' } };
    if (body.category) T.category = body.category;
    return { json: { ok: true, ticket: T } };
  }
  if (path === '/admin/help/list') return { json: { tickets: [], venues: {}, assignees: [] } };
  return { json: {} };
};
check('the page gives the test a way in (VPHelpdesk.openHash)', typeof HD.openHash === 'function');
HD.openHash('#help-1062'); settle();
var box = byId('hdTicket');
check('the ticket rendered', /#1062/.test(box.innerHTML), box.innerHTML.slice(0, 120));
check('the hint says what to do, and never "player ticket"', box.innerHTML.indexOf(VENUE_HINT) >= 0 && !/player ticket/i.test(box.innerHTML));
check('the "This is a venue" button is on the ticket, beside the hint', !!byId('hdIsVenue') && /This is a venue<\/button><\/div>/.test(box.innerHTML));
check('a reply with the support line is refused on the page before the tap', (function () {
  byId('hdtReply').value = 'Call us on 07 5228 3667'; fetched = []; byId('hdtReplyGo').click(); settle();
  return fetched.filter(function (f) { return f.path === '/admin/help/reply'; }).length === 0 && /venues only/.test(byId('hdtMsg').textContent);
})(), byId('hdtMsg') && byId('hdtMsg').textContent);
byId('hdtReply').value = 'Hi Erica, glad it is going well.';
refuse = true; fetched = [];
byId('hdIsVenue').click(); settle();
check('a refused tap: the ticket is not re-opened and the reason is shown', fetched.length === 1 && T.category === 'general' && /not one of the choices/.test(byId('hdtMsg').textContent) && byId('hdIsVenue').disabled === false,
  [fetched, T.category, byId('hdtMsg').textContent]);
refuse = false; fetched = [];
byId('hdIsVenue').click(); settle();
var upd = fetched.filter(function (f) { return f.path === '/admin/help/update'; });
check('one tap sends ONE /admin/help/update (the Save path), for this ticket, with Kind = Venue support only',
  upd.length === 1 && JSON.stringify(upd[0].body) === '{"id":"tk1062","category":"venue_support"}', upd);
check('then the ticket opens again from the server', fetched.some(function (f) { return f.path === '/admin/help/get' && f.body.id === 'tk1062'; }), fetched.map(function (f) { return f.path; }));
box = byId('hdTicket');
check('after the tap: no hint, no button', box.innerHTML.indexOf(VENUE_HINT) < 0 && !byId('hdIsVenue') && box.innerHTML.indexOf('This is a venue') < 0);
check('after the tap: Kind shows Venue support', byId('hdtCat').value === 'venue_support', byId('hdtCat').value);
check('after the tap: the reply being typed is kept', byId('hdtReply').value === 'Hi Erica, glad it is going well.', byId('hdtReply').value);
check('after the tap: the reply now goes from support@ (venue support)', /from support@venueplay\.com\.au/.test(box.innerHTML));
check('after the tap: the support line is allowed (phoneOk) and the page lets it through to the Worker', (function () {
  byId('hdtReply').value = 'Call us on 07 5228 3667'; fetched = []; byId('hdtReplyGo').click(); settle();
  return R.phoneOk(T) === true && fetched.filter(function (f) { return f.path === '/admin/help/reply'; }).length === 1;
})(), fetched.map(function (f) { return f.path; }));

print('');
print('A PartyPlay ticket is shown no tap');
T = { id: 'tkpp', ticket_no: 2001, brand: 'partyplay', category: 'general', status: 'open', priority: 'normal', channel: 'email', subject: 'Party', contact_email: 'a@b.test' };
HD.openHash('#help-2001'); settle();
check('no "This is a venue" on PartyPlay, and its own words', !byId('hdIsVenue') && byId('hdTicket').innerHTML.indexOf('This is a PartyPlay ticket') >= 0);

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

var db, inserted, reads, failReads;
function reset() { db = { founding: [], groups: [], staff: [], prospects: [], venues: [] }; inserted = []; reads = []; failReads = false; }
function rowsWith(rows, k, q) {
  return rows.filter(function (r) { var v = String(r[k] || '').toLowerCase(); return v && decodeURIComponent(q).toLowerCase().indexOf(v) >= 0; });
}
vpaSelect = async function (env, table, q) {
  reads.push(table + '?' + q);
  if (failReads) return [];   // vpaSelect fails open: an error reads as no rows
  if (table === 'vp_help_blocklist' || table === 'vp_help_tickets' || table === 'vp_help_ticket_notes') return [];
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
print(ran + ' checks, ' + fails + ' failed');
if (fails) print('FAILED');
