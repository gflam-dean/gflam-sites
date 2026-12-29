/* OUR WORDS NEVER GO TO A CUSTOMER AS THEIRS (2 Dec 2026, builds/FINDING-staff-text-in-reply-emails-2dec.md).

   Since 5 Nov 2026 every HQ Reply quoted the ticket's first message under the reply as "<their name> wrote:", and used
   the ticket's title as the subject. On a ticket WE made (a held self sign-up, "sign-in link ended", a restart after a
   deal or a chargeback, an SA/NT bingo review, "more info wanted", a logged call) that message is staff text: login
   and account ids, another login's email, "Approve or refuse it in HQ", Dean quoted, "Contact them before doing anything".

   Runs the REAL billing Worker on tools/rig-billing-worker.js (fake PostgREST, fake Resend that records every email):
   each real creator makes its real ticket, then HQ's real Reply (helpAdminReply) sends on it, and the email the customer
   would get is read: none of our words, subject "Re: Your request (ticket N, ref ...)". The customer's own words are
   still quoted: on their own tickets (the website form, the phone form, email in, the cancel-screen requests) and on
   ours when they write back. The prospect autopilot never lists or answers a ticket we wrote.

   THE GUARD THAT KEEPS IT FIXED: every ticket made anywhere in the three Workers that write vp_help_tickets
   (venueplay-api-FULL.js, venueplay-game.js, venueplay-sms-hook.js) is found by scanning the source, and each must be
   named below as customer-written or as ours, and each of ours must be caught by helpStaffWrote. A new creator that is
   in neither list turns this suite red.

   Run from the repo root:  jsc venueplay-backend/worker/help-thread-staff.test.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); fails++; } }

vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
vpaClosedInstall({ VPA_CLOSED_DATES: '' });
var __rnd = 11;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); },
    sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };
var URL = function (u) { var m = /^(https?:\/\/[^\/?#]+)([^?#]*)(\?[^#]*)?/.exec(String(u)); this.origin = m[1]; this.pathname = m[2] || '/'; var q = (m[3] || '').slice(1);
  this.searchParams = { get: function (k) { var hit = q.split('&').map(function (kv) { return kv.split('='); }).filter(function (kv) { return decodeURIComponent(kv[0]) === k; })[0]; return hit ? decodeURIComponent(hit[1] || '') : null; } }; };
var Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

/* ONE FIXED CLOCK (never the machine's): the database stamps rows with NOW(), the Worker reads Date.now(). */
var FIXED = Date.parse('2026-12-02T00:00:00Z'), clock = FIXED - 3600000;
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
helpNow = function () { return NOW(); };
var __shift = 0;
Date.now = function () { return FIXED + __shift; };
var realFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body); o.created_at = o.created_at || NOW(); opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  /* Auth's user list in pages, as Supabase serves it: past the last page an EMPTY one (vpaFindAuthUser strict stops only there). */
  if (/\/auth\/v1\/admin\/users\?(.*&)?page=([2-9]|\d\d)\b/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ users: [] }); } });
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) {   // the help desk's rate counter, as the SQL keeps it (migration 108)
    var a = JSON.parse(opts.body), w = Math.floor(Date.now() / 1000 / Math.max(a.p_window_secs, 1)), L = DB.vp_help_limits || (DB.vp_help_limits = []);
    var row = L.filter(function (r) { return r.key === a.p_key && r.w === w; })[0];
    if (a.p_limit <= 0) { var a0 = (row ? row.hits : 0) < Math.abs(a.p_limit); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(a0); } }); }
    if (!row) { row = { key: a.p_key, w: w, hits: 0 }; L.push(row); }
    row.hits++;
    var ans = row.hits <= a.p_limit;
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(ans); } });
  }
  return realFetch(url, opts);
};

/* The Worker's top-level consts live in its own script scope (an indirect eval keeps them there), so a const this suite
   needs is read from the same source the rig ran: its literal, by name, brackets matched. */
var API_SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
function constOf(name) {
  var at = API_SRC.indexOf('\nconst ' + name + ' = '); if (at < 0) throw new Error('no const ' + name);
  var i = API_SRC.indexOf(' = ', at) + 3, open = API_SRC[i], close = open === '[' ? ']' : open === '{' ? '}' : '';
  if (!close) return eval('(' + API_SRC.slice(i, API_SRC.indexOf(';', i)) + ')');
  for (var d = 0, j = i; j < API_SRC.length; j++) { if (API_SRC[j] === open) d++; else if (API_SRC[j] === close && --d === 0) break; }
  return eval('(' + API_SRC.slice(i, j + 1) + ')');
}
var HELP_STAFF_TITLES = constOf('HELP_STAFF_TITLES'), VPA_LINK_ENDED_TITLE = constOf('VPA_LINK_ENDED_TITLE'), VPF_LABEL = constOf('VPF_LABEL'), VPA_SHORT_FAIL_ALERT = constOf('VPA_SHORT_FAIL_ALERT');
function U(n) { return '70000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9), OWNER_A = U(1), VA = U(101), VB = U(102);
var KEY = 'k'.repeat(40);
ENV.PROSPECT_AUTOPILOT_KEY = KEY;
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body, extra) { var h = Object.assign({ 'cf-connecting-ip': '203.0.113.' + ((extra && extra.ip) || 1) }, (extra && extra.headers) || {}); if (user) h.Authorization = 'Bearer ' + user;
  return { url: (extra && extra.url) || 'https://api.venueplay.com.au/x', method: (extra && extra.method) || 'POST', headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
async function call(fn, user, body, extra) { try { return await fn(req(user, body, extra), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }

DB = {};
DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
DB.vp_venues = [{ id: VA, name: 'Example Tavern', founding_id: 'fA', slug: 'example', join_code: 'EXM234', status: 'active', postcode: '4000', created_at: '2026-11-01T00:00:00Z' },
                { id: VB, name: 'Dispute Arms', founding_id: 'fB', slug: 'dispute', join_code: 'DSP567', status: 'active', created_at: '2026-11-01T00:00:00Z' }];
DB.venueplay_founding = [{ id: 'fA', venue_name: 'Example Tavern', contact_email: 'sam@example.com', mobile: '0412345678', status: 'card_on_file' },
                         { id: 'f-2222', venue_name: 'The Other Pub', contact_email: 'other@pub.example', mobile: '0412345678', status: 'active' }];
DB.vp_venue_staff = [{ auth_user_id: OWNER_A, venue_id: VA, role: 'owner', display_name: 'Sam' }];
DB.vp_prospects = [{ id: U(301), venue_id: VA, founding_id: 'fA', contact_name: 'Sam Example', email: 'sam@example.com', phone: '0412345678', created_at: '2026-11-20T00:00:00Z' }];
DB.vp_signup_starts = [{ id: U(401), venue_name: 'Old Start Pub', mobile: '+61412345678', email: 'sam@example.com', outcome: 'made' }];
DB.auth = [{ id: U(501), phone: '61412345678', email: 'someone.else@example.com' }];
DB.vp_help_tickets = []; DB.vp_help_ticket_notes = [];

function ticketBy(pred) { return DB.vp_help_tickets.filter(pred).slice(-1)[0] || null; }
function textOf(m) { return [m.subject || '', m.html || '', m.text || ''].join('\n'); }
/* What HQ's Reply sends on this ticket: the real route, as the owner (a typed address needs no confirm), one a day waived. */
async function hqReply(t, body) {
  var before = sent.length;
  var r = await call(helpAdminReply, ADMIN, { id: t.id, body: body || 'Hi Sam, thanks for getting in touch. I have looked at this for you.', send_anyway: true });
  var mail = sent.slice(before).filter(function (m) { return /^Re: /.test(m.subject || ''); })[0] || null;
  return { r: r, mail: mail };
}
/* Our words, in every shape they took on a staff ticket. None may reach the customer's email. */
var STAFF_WORDS = ['Approve or refuse', 'Sign-up start:', '(login ', 'someone.else@example.com', 'Sign-ups to check', 'HQ &gt;', 'HQ >',
  'one chance', 'Dean, 4 Nov', 'Start a fresh', 'Sort any discount', 'special discount', 'recorded chargeback', 'Contact them before', 'Chargeback',
  'Nothing has been sent to them', 'Call or text them', 'Ask who conducts', 'licence or approval', 'Somebody may be guessing', 'Sign-up to check',
  'Sign-in link ended', 'has re-signed up', 'Number bingo review', 'More info wanted', 'Short sign-in links', 'grumpy, owes us money', 'could not be made automatically',
  '[' + VA + ']', '[' + VB + ']', 'f-2222', U(401)];
function leaks(m) { var s = textOf(m); return STAFF_WORDS.filter(function (w) { return s.indexOf(w) !== -1; }); }
function staffCase(label, t, mustHave) {
  check(label + ': the real creator made its ticket, with our words in it (so this case can fail)',
    !!t && mustHave.every(function (w) { return String(t.message || '').indexOf(w) !== -1; }), t && { subject: t.subject, message: String(t.message || '').slice(0, 300) });
  return t;
}
async function staffReplyChecks(label, t) {
  if (!t) { check(label + ': HQ Reply sends nothing of ours', false, 'no ticket'); return; }
  var x = await hqReply(t);
  check(label + ': HQ Reply sends the email', x.r.status === 200 && !!x.mail, x.r);
  if (!x.mail) return;
  check(label + ': none of our words are in the email the customer gets (subject, html or text)', leaks(x.mail).length === 0, leaks(x.mail));
  check(label + ': nothing is quoted as theirs: no "wrote:" line under the first reply', !/ wrote:/.test(textOf(x.mail)), x.mail.text);
  check(label + ': the subject is "Re: Your request" and the ticket tag', /^Re: Your request \(ticket \d+, ref [A-Za-z2-9-]{9}\)$/.test(x.mail.subject), x.mail.subject);
  check(label + ': it went to the ticket\'s own address, and HQ still has every word', x.mail.to === t.contact_email || (Array.isArray(x.mail.to) && x.mail.to[0] === t.contact_email), [x.mail.to, t.contact_email]);
}
async function customerReplyChecks(label, t, theirWords, ownSubject) {
  if (!t) { check(label + ': their own words are still quoted', false, 'no ticket'); return; }
  var x = await hqReply(t, 'Thanks for that. Here is what to do next, step by step.');
  check(label + ': HQ Reply sends the email', x.r.status === 200 && !!x.mail, x.r);
  if (!x.mail) return;
  check(label + ': their own words are still quoted under the reply, "wrote:" and all (no customer text lost)',
    / wrote:/.test(x.mail.html) && x.mail.html.indexOf(helpHtml(theirWords)) !== -1, x.mail.html.slice(-700));
  check(label + ': the subject is still their own ticket\'s', x.mail.subject.indexOf('Re: ' + ownSubject) === 0, [x.mail.subject, ownSubject]);
}

(async function () {
  print('THE HELPER, ON THE FACTS ALREADY ON A ROW (old rows covered, nothing in the database changes)');
  check('a phone or manual ticket is ours', helpStaffWrote({ channel: 'phone', subject: 'Call about the TV' }) && helpStaffWrote({ channel: 'manual', subject: 'x' }));
  check('an email-in, website, phone-form or venue-form ticket with an ordinary title is theirs',
    ['email', 'web_form', 'patron_form', 'venue_form'].every(function (c) { return !helpStaffWrote({ channel: c, subject: 'Help with the TV' }); }));
  check('every listed title is ours on a website ticket, wherever the venue name goes',
    HELP_STAFF_TITLES.every(function (p) { return helpStaffWrote({ channel: 'web_form', subject: p + 'Example Tavern (4000)' }); }) && helpStaffWrote({ channel: 'web_form', subject: 'Example Tavern has re-signed up [' + VA + ']' }));
  check('a customer\'s "Re:" of one of our old subjects is their own email, quoted as theirs',
    !helpStaffWrote({ channel: 'email', subject: 'Re: Sign-up to check: Example Tavern (4000)' }) && !helpStaffWrote({ channel: 'email', subject: 'has re-signed up [x]' }));
  check('no row, no ticket: false, never a throw', helpStaffWrote(null) === false && helpStaffWrote({}) === false);

  print('A. A HELD SELF SIGN-UP, THE MOBILE ALREADY KNOWN (vpsHoldTicket via vpsDecide, the real vpsKnown)');
  var row = { id: U(402), venue_name: 'Example Tavern', postcode: '4000', au_state: 'QLD', contact_name: 'Sam Example', email: 'sam@example.com', mobile: '+61412345678' };
  var said = await vpsKnown(ENV, row);
  await vpsHoldTicket(ENV, row, 'This mobile or email is already on venueplay (one free month per mobile and per email), so no new account or free month was made.', 'Already on venueplay: ' + said.join('; '));
  var tA = staffCase('A', ticketBy(function (t) { return /^Sign-up to check: /.test(t.subject); }), ['Approve or refuse it in HQ', 'Sign-up start: ' + U(402), '(login ' + U(501), 'someone.else@example.com', 'The Other Pub']);

  print('B. A SELF SIGN-UP WHOSE ACCOUNT COULD NOT BE MADE (vpsHoldTicket, step 2)');
  var nA = DB.vp_help_tickets.length;
  await vpsHoldTicket(ENV, row, 'The account could not be made automatically: A venue called Example Tavern at 4000 is already set up.');
  var tB = staffCase('B', DB.vp_help_tickets.length === nA + 1 ? DB.vp_help_tickets[nA] : null, ['could not be made automatically', 'Approve or refuse it in HQ']);

  print('C. SIGN-IN LINK ENDED (vpaProspectLinkEndedTicket)');
  await vpaProspectLinkEndedTicket(ENV, { venue_id: VA, venue_name: 'Example Tavern', window_end: '2026-11-30T00:00:00Z', to: 'sam@example.com' });
  var tC = staffCase('C', ticketBy(function (t) { return /^Sign-in link ended: /.test(t.subject); }), ['one chance', 'HQ > Prospects']);

  print('D. A RESTART AFTER A SPECIAL DEAL (vpbRestartDealAlert)');
  await vpbRestartDealAlert(ENV, { id: VA, name: 'Example Tavern' }, { contact_email: 'sam@example.com' }, 'a 33.3% special discount');
  var tD = staffCase('D', ticketBy(function (t) { return / has re-signed up \[/.test(t.subject); }), ['Sort any discount from HQ']);

  print('E. A CHARGEBACK ACCOUNT ASKS TO RESTART (vpbRestartRefusal -> vpbRestartAlert)');
  await vpbRestartRefusal(ENV, { account: { contact_email: 'boss@dispute.example' } }, { dispute: true, venue: { id: VB, name: 'Dispute Arms' }, status: 409 });
  var tE = staffCase('E', ticketBy(function (t) { return /^Chargeback account asked to restart: /.test(t.subject); }), ['recorded chargeback', 'Contact them before doing anything']);

  print('F. SA/NT NUMBER BINGO REVIEW (vpaBingoReviewTicket)');
  await vpaBingoReviewTicket(ENV, { contact_name: 'Sam Example', contact_email: 'sam@example.com', mobile: '+61412345678', postcode: '5000' }, { id: VA, name: 'Example Tavern' },
    { bingo_review: true, postcode: '5000', entity_type: 'for_profit' });
  var tF = staffCase('F', ticketBy(function (t) { return /^Number bingo review: /.test(t.subject); }), ['Ask who conducts the bingo']);

  print('G. MORE INFO WANTED, FROM THE QUICK GAME (the real route, vpqMoreInfo)');
  var rg = await call(vpqMoreInfo, OWNER_A, { venue_id: VA, game: 'trivia' });
  var tG = staffCase('G', ticketBy(function (t) { return /^More info wanted: /.test(t.subject); }), ['Nothing has been sent to them. Call or text them from HQ.']);
  if (!tG) print('    (route answered ' + JSON.stringify(rg).slice(0, 300) + ')');

  print('H. A CALL HQ LOGGED, WITH AN ADDRESS TYPED IN (the real route, helpAdminLogCall)');
  await call(helpAdminLogCall, ADMIN, { brand: 'venueplay', category: 'venue_support', channel: 'phone', subject: 'Call from Sam about the TV',
    message: 'Sam rang, grumpy, owes us money; check billing before helping.', contact_name: 'Sam Example', contact_email: 'sam@example.com' });
  var tH = staffCase('H', ticketBy(function (t) { return t.channel === 'phone'; }), ['grumpy, owes us money']);

  print('K. AN ALERT WITH NO ADDRESS THAT HQ LATER GIVES ONE (vpaShortLinkMiss, the burst alert)');
  for (var i = 0; i <= VPA_SHORT_FAIL_ALERT; i++) await vpaShortLinkMiss(ENV);
  var tK = staffCase('K', ticketBy(function (t) { return /^Short sign-in links: /.test(t.subject); }), ['Somebody may be guessing']);
  if (tK) tK.contact_email = 'sam@example.com';

  /* A RUN OF OURS AHEAD OF A REAL ENQUIRY (review S1): 120 alert tickets, older than the enquiry, in the same sales web_form
     listing. Filtered only after limit=100 they would hide it; left out by the query they cannot. */
  for (var q = 0; q < 120; q++) DB.vp_help_tickets.push({ id: U(7000 + q), ticket_no: 5000 + q, brand: 'venueplay', category: 'sales', channel: 'web_form',
    status: 'new', subject: (q % 2 ? 'Sign-in texts: a cap was reached (hosts)' : 'Sign-up to check: Pub ' + q + ' (4000)'), message: 'ours', created_at: NOW() });
  /* AND ONE OF OURS FOR EVERY TITLE ON THE LIST (review S2 of fix 1, 2 Dec 2026): the query must leave out each title, not
     only the two above, so the rows the query itself hands back are read below (the filter after it would hide a gap). */
  var perTitle = HELP_STAFF_TITLES.map(function (p, i) { var t = { id: U(7500 + i), ticket_no: 5500 + i, brand: 'venueplay', category: 'sales', channel: 'web_form',
    status: 'new', subject: p + 'Pub ' + i, message: 'ours', created_at: NOW() }; DB.vp_help_tickets.push(t); return t; });
  print('CONTROLS: THE CUSTOMER\'S OWN WORDS (made by the real routes)');
  var nC = DB.vp_help_tickets.length;
  await call(handleContact, null, { name: 'Lee Customer', email: 'lee@commercial.example', venue: 'The Commercial Hotel', postcode: '2484', message: 'How much is it for two venues, and can we try it first?' });
  var tWeb = DB.vp_help_tickets.length > nC ? DB.vp_help_tickets[DB.vp_help_tickets.length - 1] : null;
  var nP = DB.vp_help_tickets.length;
  await call(helpPublicTicket, null, { brand: 'venueplay', kind: 'patron', name: 'Jo', email: 'jo@example.com', message: 'My bingo tickets are not showing on my phone', code: 'EXM234', game: 'bingo', device: 'dev-1' });
  var tPat = DB.vp_help_tickets.length > nP ? DB.vp_help_tickets[DB.vp_help_tickets.length - 1] : null;
  var nE = DB.vp_help_tickets.length;
  await helpTicketFromEmail(ENV, 'support@help.venueplay.com.au', { from: { email: 'pat@pub.example', name: 'Pat Publican' }, title: 'TV will not show the code', headers: {}, text: 'Hi, our TV will not show the QR code tonight.' });
  var tEm = DB.vp_help_tickets.length > nE ? DB.vp_help_tickets[DB.vp_help_tickets.length - 1] : null;
  var tTr = await vpaTransferTicket(ENV, { id: VA, name: 'Example Tavern' }, { name: 'Sam Example', email: 'sam@example.com' }, { name: 'New Owner', email: 'new@example.com', mobile: '0400000000' });
  tTr = tTr && DB.vp_help_tickets.filter(function (t) { return t.id === tTr.id; })[0];
  check('the controls were made: website enquiry, phone form, email in, cancel-screen request', !!(tWeb && tPat && tEm && tTr) && tWeb.channel === 'web_form' && tEm.channel === 'email',
    [!!tWeb, !!tPat, !!tEm, !!tTr]);

  print('THE PROSPECT AUTOPILOT NEVER LISTS OR ANSWERS A TICKET WE WROTE');
  var queried = null, fetchBefore = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var r = fetchBefore(url, opts);
    if (/\/rest\/v1\/vp_help_tickets\?/.test(String(url)) && /category=eq\.sales/.test(String(url)) && ((opts && opts.method) || 'GET') === 'GET')
      return r.then(function (res) { return res.json().then(function (b) { queried = (queried || []).concat(Array.isArray(b) ? b : []); return res; }); });
    return r;
  };
  var lst = await call(vpaAutopilotHelpTickets, null, {}, { method: 'GET', headers: { 'X-Autopilot-Key': KEY }, url: 'https://api.venueplay.com.au/autopilot/help/sales-tickets' });
  globalThis.fetch = fetchBefore;
  var listed = ((lst.body && lst.body.tickets) || []).map(function (x) { return x.ticket_no; });
  var leakedTitles = HELP_STAFF_TITLES.filter(function (p, i) { return !queried || queried.some(function (r) { return r.id === perTitle[i].id; }); });
  check('the listing\'s query itself leaves out one of ours for EVERY title on HELP_STAFF_TITLES (' + HELP_STAFF_TITLES.length + ' titles), and still returns the enquiry',
    perTitle.length === HELP_STAFF_TITLES.length && perTitle.length >= 16 && !!queried && leakedTitles.length === 0 && !!tWeb && queried.some(function (r) { return r.id === tWeb.id; }),
    [queried ? queried.length : 'no query seen', leakedTitles]);
  var ours = [tA, tB, tC, tG, tK].filter(Boolean);
  check('the listing still carries the customer\'s website enquiry (the gate cannot pass on an empty list)', lst.status === 200 && tWeb && listed.indexOf(tWeb.ticket_no) !== -1, [lst.status, listed]);
  check('120 of ours ahead of it do not push the real enquiry off the list (the query leaves ours out, not a filter after limit=100)',
    lst.status === 200 && tWeb && listed.indexOf(tWeb.ticket_no) !== -1 && listed.filter(function (n) { return n >= 5000 && n < 5120; }).length === 0, listed.slice(0, 5));
  check('no hold, link-ended, more-info or alert ticket of ours is listed', ours.length === 5 && ours.every(function (t) { return listed.indexOf(t.ticket_no) === -1; }), [listed, ours.map(function (t) { return t.ticket_no; })]);
  var longBody = 'Hi Sam, thanks for signing up to venueplay. Here is everything you need to get your first game going tonight at the pub.';
  var one = await call(vpaAutopilotHelpTicket, null, {}, { method: 'GET', headers: { 'X-Autopilot-Key': KEY }, url: 'https://api.venueplay.com.au/autopilot/help/ticket?id=' + (tA && tA.id) });
  check('the autopilot cannot read one of ours as an enquiry', one.status === 404, one);
  var sentBefore = sent.length;
  var ap = await call(vpaAutopilotHelpReply, null, { id: tA && tA.id, body: longBody }, { headers: { 'X-Autopilot-Key': KEY } });
  check('the autopilot cannot reply on one of ours, and nothing is sent', ap.status === 404 && sent.length === sentBefore, [ap, sent.length - sentBefore]);
  var apOk = await call(vpaAutopilotHelpTicket, null, {}, { method: 'GET', headers: { 'X-Autopilot-Key': KEY }, url: 'https://api.venueplay.com.au/autopilot/help/ticket?id=' + (tWeb && tWeb.id) });
  check('the customer\'s own website enquiry is still the autopilot\'s to read', apOk.status === 200 && apOk.body.ticket && apOk.body.ticket.ticket_no === tWeb.ticket_no, apOk);

  print('THE STAFF ALERT EMAIL: REPLY ON ONE OF OURS GOES TO OUR MAILBOX, NEVER THE CUSTOMER (review S3)');
  function alertFor(t) { return t && sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert' && (m.subject || '').indexOf('#' + t.ticket_no) !== -1; })[0]; }
  var alA = alertFor(tA), alC = alertFor(tC), alEm = alertFor(tEm);
  check('the alert for a held sign-up (staff text, the customer\'s address on the ticket) has Reply-To hello@venueplay.com.au', !!alA && alA.reply_to === 'hello@venueplay.com.au', alA && [alA.subject, alA.reply_to]);
  check('the alert for a link-ended ticket too', !!alC && alC.reply_to === 'hello@venueplay.com.au', alC && [alC.subject, alC.reply_to]);
  check('the alert for a customer\'s own email still has Reply-To the customer (unchanged)', !!alEm && alEm.reply_to === 'pat@pub.example', alEm && [alEm.subject, alEm.reply_to]);

  print('HQ REPLY ON EACH OF OURS: NOTHING OF OURS IN THE EMAIL, SUBJECT "Your request"');
  await staffReplyChecks('A held sign-up', tA);
  await staffReplyChecks('B could not be made', tB);
  await staffReplyChecks('C link ended', tC);
  await staffReplyChecks('D restart after a deal', tD);
  await staffReplyChecks('E chargeback restart', tE);
  await staffReplyChecks('F bingo review', tF);
  await staffReplyChecks('G more info', tG);
  await staffReplyChecks('H logged call', tH);
  await staffReplyChecks('K alert given an address', tK);

  print('THEIR WORDS ON OUR TICKET ARE STILL QUOTED (they wrote back; our earlier reply is still shown)');
  if (tA) {
    DB.vp_help_ticket_notes.push({ id: U(601), ticket_id: tA.id, kind: 'email_in', body: 'Thanks Dean, it is a second pub for us, can you add it?', author: 'Sam Example', created_at: NOW() });
    var x2 = await hqReply(tA, 'Done, Sam: it is on your account now.');
    var s2 = x2.mail ? x2.mail.html : '';
    check('their email back on our ticket is quoted as theirs', s2.indexOf('it is a second pub for us, can you add it?') !== -1 && / wrote:/.test(s2), s2.slice(-900));
    check('our earlier reply is quoted as ours', s2.indexOf('I have looked at this for you.') !== -1, s2.slice(-900));
    check('and still nothing of the ticket\'s own staff text, nor its title', x2.mail && leaks(x2.mail).length === 0 && /^Re: Your request /.test(x2.mail.subject), x2.mail && [leaks(x2.mail), x2.mail.subject]);
  } else check('their email back on our ticket is quoted as theirs', false, 'no ticket A');

  print('CONTROLS: HQ REPLY ON THE CUSTOMER\'S OWN TICKETS QUOTES THEIR WORDS AND KEEPS THEIR SUBJECT');
  await customerReplyChecks('website enquiry (/contact)', tWeb, 'How much is it for two venues, and can we try it first?', tWeb ? helpBareSubject(tWeb.subject) : '');
  await customerReplyChecks('player help form', tPat, 'My bingo tickets are not showing on my phone', tPat ? helpBareSubject(tPat.subject) : '');
  await customerReplyChecks('email in', tEm, 'Hi, our TV will not show the QR code tonight.', 'TV will not show the code');
  await customerReplyChecks('transfer ownership (cancel screen)', tTr, 'Please move Example Tavern to its new owner.', 'Transfer ownership');

  print('THE GUARD: EVERY TICKET MADE IN THE WORKERS IS NAMED HERE, AND EACH OF OURS IS CAUGHT');
  /* CUSTOMER: the message is the customer's own words (what they typed, or their own request restated). */
  /* vrtFollowUp (Jobs row 237, 16 Dec 2026): a receipt survey "Not quite"; the message is their face and their own comment, the
     subject is neutral on purpose ("Your feedback on venueplay"), and HQ's words are an internal note, never the message. */
  var CUSTOMER = { handleContact: 1, helpPublicTicket: 1, helpVenueTicket: 1, helpTicketFromEmail: 1, vpfFeedbackMore: 1, vpaTransferTicket: 1, vpaKeepTicket: 1, vrtFollowUp: 1 };
  /* OURS: the title it starts with (as typed in the creator), or 'manual' for a creator whose channel alone marks it, or 'param'
     when the title comes from its callers (checked below). */
  var OURS = {
    'venueplay-api-FULL.js': { vpsHoldTicket: 'Sign-up to check: ', vpqMoreInfo: 'More info wanted: ', vpaProspectDay21Sweep: 'Day 21: ', vpaPauseHeldForHq: 'Not paused, could not warn: ',
      vpaShortLinkMiss: 'Short sign-in links: ', vpaProspectLinkEndedTicket: 'VPA_LINK_ENDED_TITLE', vpaBingoReviewTicket: 'Number bingo review: ', vpbRestartAlert: 'param',
      helpAdminLogCall: 'manual', vpfAlertSweep: 'VPF_LABEL[1]',
      /* 21 Dec 2026 (R13 assembly): the host free-month pause hold ticket (r13/host-free-month-pause-fix): an urgent HQ-only note, channel 'manual'. */
      vphFreeMonthPauseHeld: 'manual',
      /* HOST CHAIN (merged on host/chain-10-1dec): the scan finds vhsHold and vhsDoorShut in the source; their titles
         must be in the creator and caught. */
      vhsHold: 'Host sign-up to finish: ', vhsDoorShut: 'Host sign-up door shut: ',
      /* 11 Dec 2026: a host left a pub; the ticket holds HQ's next step and the price words (fix/host-remove-carryon-team-11dec). */
      vphCarryOn: 'Host left ',
      /* HOST SELF-SERVE (12 Dec 2026): a host's Add a venue and a venue's "not our host" file our words for HQ. */
      vphSelfTicket: 'Host plan: ',
      /* KEEP THE BASICS (21 Dec 2026, INBOX 1310 (b)): HQ's FYI and by-hand notes, channel manual, never quoted to the venue. */
      vpbKeepBasicsNote: 'manual', vpbKeepBasicsClear: 'manual',
      /* 26 Dec 2026 (Jobs row 883): a sign-up start nobody finished; HQ's words, channel manual, no contact on the ticket. */
      vpsUnfinishedSweep: 'Started sign-up, did not finish: ' },
    /* coasterPlayAlert is gone from here (Dean, 11 Dec 2026: coasters go to Sales > Coaster, not Support): it writes an audit
       alert, never a ticket. Its two old titles stay on HELP_STAFF_TITLES for the tickets it made before. */
    'venueplay-game.js': { coasterFlagTicket: 'Coaster page: ' },
    'venueplay-sms-hook.js': { smsgAlert: 'param' },
  };
  /* EVERY TICKET WRITE, IN ANY FORM (review S2, 2 Dec 2026): a helpInsertTicket call, any call that hands the ticket table a row
     (vpaInsert, sbInsert, any helper: env, 'vp_help_tickets', then a row; a helper named for a read, patch or delete is not a
     write), or a raw REST URL to it. Each is
     charged to the top-level function, const or arrow it sits in, and each creator's NUMBER of writes is pinned below, so a
     second write inside a listed creator, a direct insert, or an arrow creator turns this red until it is classified. */
  var WRITERS = { 'venueplay-api-FULL.js': { helpInsertTicket: 4 } };   // the one writer: its 4 inserts (with/without migration 129, junk)
  /* SPLIT LINES AND NAMED TABLES (review S1 of fix 1, 2 Dec 2026): the scan reads each call from the line it starts on
     through the lines after it (so `sbInsert(\n env,\n 'vp_help_tickets',\n {...})` is one write), and a const, let or var
     holding the table's name (`const TT = 'vp_help_tickets'; sbInsert(env, TT, ...)`, or '/rest/v1/' + TT) counts as the
     table. Each write is counted on the line its call starts. */
  function tableAliases(src) {
    var out = [], re = /\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*['"`]vp_help_tickets['"`]/g, m;
    while ((m = re.exec(src))) out.push(m[1]);
    return out;
  }
  function writesOn(lines, n, aliases) {
    var L = lines[n], win = lines.slice(n, n + 12).join('\n'), count = 0, m;
    var tbl = '(?:[\'"`]vp_help_tickets[\'"`]' + aliases.map(function (a) { return '|' + a.replace(/\$/g, '\\$') + '\\b'; }).join('') + ')';
    var helper = new RegExp('([A-Za-z0-9_$.]+)\\s*\\(\\s*[A-Za-z0-9_$.]+\\s*,\\s*' + tbl + '\\s*,\\s*[{\\[A-Za-z_$(]', 'g');
    while ((m = helper.exec(win)) && m.index < L.length) if (!/select|get|read|seen|patch|delete|count|head/i.test(m[1])) count++;
    var ins = /\bhelpInsertTicket\s*\(/g;
    while ((m = ins.exec(win)) && m.index < L.length) if (!/function\s+$/.test(L.slice(0, m.index)) && !/typeof\s+$/.test(L.slice(0, m.index))) count++;
    var aliasAlt = aliases.length ? '(?:' + aliases.map(function (a) { return a.replace(/\$/g, '\\$'); }).join('|') + ')' : '(?!)';
    var raw = new RegExp('\\/rest\\/v1\\/(?:vp_help_tickets\\b|[\'"`]\\s*\\+\\s*' + aliasAlt + '\\b|\\$\\{\\s*' + aliasAlt + '\\s*\\})', 'g');   // table name, '/rest/v1/' + ALIAS, or `/rest/v1/${ALIAS}`
    while ((m = raw.exec(win)) && m.index < L.length) count++;
    return count;
  }
  var sites = [];
  Object.keys(OURS).forEach(function (file) {
    var src = readFile('venueplay-backend/worker/' + file), lines = src.split('\n'), fn = '(top of file)', aliases = tableAliases(src);
    for (var n = 0; n < lines.length; n++) {
      var L = lines[n];
      var fm = /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z0-9_$]+)\s*\(/.exec(L)
        || /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\b|function\b|\(|[A-Za-z0-9_$]+\s*=>)/.exec(L)
        || /^([A-Za-z0-9_$]+)\s*=\s*(?:async\b|function\b|\([^)]*\)\s*=>|[A-Za-z0-9_$]+\s*=>)/.exec(L);
      if (fm) fn = fm[1];
      var writes = writesOn(lines, n, aliases);
      if (!writes) continue;
      var callText = lines.slice(Math.max(0, n - 6), n + 14).join('\n');   // a title built just before the call counts
      var ch = /channel: (?:[^,]*\? )?'([a-z_]+)'/.exec(callText);
      for (var w = 0; w < writes; w++) sites.push({ file: file, fn: fn, line: n + 1, channel: ch ? ch[1] : '', text: callText });
    }
  });
  /* The scan's own reach, on fixed text (so a scan that stops seeing a form is red here, not only in prove-checks). */
  var probe = ["async function probeA(env) {", "  await sbInsert(", "    env,", "    'vp_help_tickets',", "    { subject: 'x' });", "}",
    "const PROBE_TT = 'vp_help_tickets';", "  await vpaInsert(env, PROBE_TT, { subject: 'x' });", "  await fetch(env.SUPABASE_URL + '/rest/v1/' + PROBE_TT, { method: 'POST' });",
    "  await vpaPatch(env, PROBE_TT, 'id=eq.1', {});", "  await sbGet(env,\n 'vp_help_tickets', 'select=id');",
    "  await fetch(`${env.SUPABASE_URL}/rest/v1/${PROBE_TT}`, { method: 'POST' });",
    "  // rows are kept in vp_help_tickets (the table), read in HQ; no call on this line"];
  var probeAl = tableAliases(probe.join('\n')), probeHits = probe.map(function (_, i) { return writesOn(probe, i, probeAl); });
  check('the scan sees a write split over lines, a table held in a const (helper, raw URL, template URL), and not a patch, a read or a comment naming it',
    probeAl.join() === 'PROBE_TT' && probeHits.join() === '0,1,0,0,0,0,0,1,1,0,0,1,0', [probeAl, probeHits]);
  var perFn = {};
  sites.forEach(function (s) { var k = s.file + ' ' + s.fn; perFn[k] = (perFn[k] || 0) + 1; });
  var countBad = Object.keys(perFn).filter(function (k) { var f = k.split(' ')[0], fnm = k.split(' ')[1];
    var want = (WRITERS[f] && WRITERS[f][fnm]) || 1; return perFn[k] !== want; });
  check('each creator writes exactly the number of tickets pinned here (one each; helpInsertTicket 4): a second write inside a listed creator is red until classified',
    countBad.length === 0, countBad.map(function (k) { return k + ' x' + perFn[k]; }));
  sites = sites.filter(function (s) { return !(WRITERS[s.file] && WRITERS[s.file][s.fn]); });
  var api = API_SRC;
  check('the scan finds every ticket made today (20 creators on this branch; a scan that finds none proves nothing)', sites.length >= 20, sites.map(function (s) { return s.fn; }));
  var unlisted = sites.filter(function (s) { return !CUSTOMER[s.fn] && !OURS[s.file][s.fn]; });
  check('every ticket made in the three Workers is named here as the customer\'s words or ours (a new creator must be added to one list, and ours to HELP_STAFF_TITLES)',
    unlisted.length === 0, unlisted.map(function (s) { return s.file + ':' + s.line + ' ' + s.fn; }));
  var custBad = sites.filter(function (s) { return CUSTOMER[s.fn] && (s.channel === 'phone' || s.channel === 'manual'); });
  check('no customer-words creator writes a phone or manual ticket (it would lose its quote)', custBad.length === 0, custBad.map(function (s) { return s.fn; }));
  var oursBad = [];
  sites.forEach(function (s) {
    var how = OURS[s.file][s.fn]; if (!how) return;
    var title = how === 'VPA_LINK_ENDED_TITLE' ? VPA_LINK_ENDED_TITLE : how === 'VPF_LABEL[1]' ? VPF_LABEL[1] + ': ' : how;
    var literalThere = how === 'manual' || how === 'param' || s.text.indexOf(how === 'VPA_LINK_ENDED_TITLE' ? 'VPA_LINK_ENDED_TITLE +' : how === 'VPF_LABEL[1]' ? "VPF_LABEL[1] + ': '" : "'" + how) !== -1;
    var caught = how === 'param' ? s.channel === 'manual' || s.fn === 'smsgAlert' : helpStaffWrote({ channel: s.channel, subject: (how === 'manual' ? 'Anything' : title) + 'Example Tavern' });
    if (!literalThere || !caught) oursBad.push(s.file + ':' + s.line + ' ' + s.fn + ' channel=' + s.channel + ' literal=' + literalThere + ' caught=' + caught);
  });
  check('each of ours makes its ticket with the title listed here, and helpStaffWrote catches it by that title or its channel', oursBad.length === 0, oursBad);
  check('the link-ended title and the bad-feedback label are the words HELP_STAFF_TITLES lists',
    HELP_STAFF_TITLES.indexOf(VPA_LINK_ENDED_TITLE) !== -1 && HELP_STAFF_TITLES.indexOf(VPF_LABEL[1] + ': ') !== -1, [VPA_LINK_ENDED_TITLE, VPF_LABEL[1]]);
  /* The two creators whose title is a parameter: every caller's title is checked here. */
  var sms = readFile('venueplay-backend/worker/venueplay-sms-hook.js');
  var smsCalls = sms.split('\n').filter(function (l) { return /smsgAlert\(env, /.test(l) && !/function smsgAlert/.test(l); });
  var smsTitles = smsCalls.map(function (l) { var m = /, '(Sign-in texts: [^']*)/.exec(l); return m ? m[1] : l.trim(); });
  check('every sign-in text alert (venueplay-sms-hook.js) is titled "Sign-in texts: ", a title HELP_STAFF_TITLES lists',
    smsTitles.length >= 4 && smsTitles.every(function (s) { return helpStaffWrote({ channel: 'web_form', subject: s }); }), smsTitles);
  var restartCalls = (api.match(/vpbRestartAlert\(env, [^,]+, [^,]+, [^\n]*/g) || []).filter(function (c) { return !/subject, message(, priority)?\) \{/.test(c); });
  /* 29 Dec 2026 (row 685): vpbRestartPlanAlert passes its own title on to vpbRestartAlert, so its callers' titles are the ones listed. */
  var planWrapper = /^vpbRestartAlert\(env, venue, account, what \+ ': ' \+ \(venue\.name/;
  var planCalls = (api.match(/await vpbRestartPlanAlert\([^\n]*/g) || []);
  check('every restart alert (vpbRestartAlert) is a manual ticket, and each caller\'s title is listed too',
    restartCalls.length >= 2 && /channel: 'manual'/.test(api.slice(api.indexOf('async function vpbRestartAlert'), api.indexOf('async function vpbRestartAlert') + 900))
    && restartCalls.every(function (c) { return planWrapper.test(c) || /'Chargeback account asked to restart: '|' has re-signed up'|'Coming back with a bill from before: '|'Restart held, discount unreadable: '/.test(c); })
    && planCalls.length >= 1 && planCalls.every(function (c) { return /, '(Come-back held, a second plan is running|Come-back held, another pub is part way|Come-back half done|Come-back payment not confirmed|Come-back plan started, venue not switched on|Come-back plan not set right|Two come-back plans running)( \(' \+ subId \+ '\))?',/.test(c); }), restartCalls.concat(planCalls));
  /* The host sign-up chain (merged on host/chain-10-1dec) makes two more tickets of ours. The scan above finds vhsHold
     and vhsDoorShut in the source; their titles are on the closed list. */
  check('the host sign-up chain\'s two titles are already on the closed list (vhsHold, vhsDoorShut)',
    helpStaffWrote({ channel: 'web_form', subject: 'Host sign-up to finish: Quiz Co' }) && helpStaffWrote({ channel: 'web_form', subject: 'Host sign-up door shut: no more codes today' }));
  check('a coaster round never makes a help desk ticket (coasterPlayAlert writes none: Sales > Coaster, not Support)', !sites.some(function (s) { return s.fn === 'coasterPlayAlert'; }) && HELP_STAFF_TITLES.indexOf('NEW LEAD: Coaster Trivia played at ') !== -1, sites.filter(function (s) { return s.fn === 'coasterPlayAlert'; }));
  check('the coaster lead alert\'s other title is listed too', helpStaffWrote({ channel: 'web_form', subject: 'Coaster Trivia played at prospect The Pub, Town' }));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
