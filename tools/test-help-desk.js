/* THE HELP DESK, run for real (migration 106, 19 Oct 2026).

   Dean: a Help link and a contact form on the phone, a Help form for venues, the website enquiry
   form, email in, phone calls logged by category, a report. VenuePlay AND PartyPlay. And then the
   rule that matters most: TICKETS ARE FOR DEAN'S STAFF ONLY. A venue, a host, a PartyPlay host, a
   patron or a guest can submit and can never read a ticket, a list or a count back.

   Runs the REAL routes of venueplay-api-FULL.js on tools/rig-billing-worker.js (a fake PostgREST
   that honours offset and limit, a fake Resend that records every email). Only three things are
   stood in for: the token check (a token here IS the user id), WebCrypto (jsc has none; the real
   VAPID signature is checked in a real browser by tools/help-desk-pages.test.py), and the push
   services, which record what they were sent.

   Run from the repo root:  jsc tools/test-help-desk.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
/* The help emails' images are the brand's own logo on its band (Dean, 29 Oct 2026: "a little prettier
   and branded") and the square logo in the signature, which copies his Outlook one (venueplay's is the
   glowing GIF). The footer is the brand and its ABN. Gflam appears once only: the Acknowledgement of
   Country in the signature, worded as Dean's own. */
var COUNTRY = ' and The Gflam Group of Companies acknowledge the Traditional Owners of the land on which we work and create. We pay our respects to Elders past and present.';
function oneLogo(html, pp) {
  var imgs = String(html || '').match(/<img\b[^>]*>/gi) || [];
  return imgs.length === 2 && imgs[0].indexOf(pp ? 'https://partyplay.com.au/logos/partyplay-email-logo.png' : 'https://venueplay.com.au/logos/venueplay-email-header-solid.png') !== -1
    && imgs[0].indexOf('alt="' + (pp ? 'PartyPlay' : 'venueplay') + '"') !== -1 && (pp ? /background:#ffffff;[^>]*><img/ : /background:#0A0A0B;[^>]*><img/).test(html) && /background:#FF1F8E/.test(html)
    && imgs[1].indexOf(pp ? 'https://partyplay.com.au/logos/email-signature-partyplay.png' : 'https://venueplay.com.au/logos/email-signature-venueplay.gif') !== -1
    && imgs[1].indexOf('width="120"') !== -1 && imgs[1].indexOf('alt="' + (pp ? 'PartyPlay' : 'venueplay') + '"') !== -1;
}
function brandFoot(html, pp) {
  /* The footer's name is lowercase since the 2 Nov release, and the Acknowledgement of Country is lowercase
     too since Dean's "just make it all lowercase" (4 Nov 2026): "venueplay and The Gflam Group of Companies". */
  var b = pp ? 'PartyPlay' : 'venueplay', c = pp ? 'PartyPlay' : 'venueplay', h = String(html || '');
  return h.indexOf(b + ' &middot; ABN 35 679 383 049.') !== -1 && h.indexOf(c + COUNTRY) !== -1
    && !/gflam/i.test(h.split(c + COUNTRY).join('')) && !/Gold Coast/.test(h) && h.indexOf('<strong>CONFIDENTIAL EMAIL:</strong>') !== -1;
}
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
/* INBOX 853 (26 Nov 2026): the acknowledgement now knows the closed dates (none by default, Dean's call) and reads the clock. This suite pins the ORDINARY
   words, so it runs with no closed dates; the closure words are pinned in tools/test-christmas-hours.js with fixed dates. */
vpaClosedInstall({ VPA_CLOSED_DATES: '' });

/* jsc has no WebCrypto. A digest that is a real function of its input (so a wrong token is a
   wrong hash), random bytes, and an ECDSA that just has to hand back 64 bytes. */
var __rnd = 7;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); },
    sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };
/* jsc has no URL either; the Worker's fetch handler only needs the path and the query. */
var URL = function (u) { var m = /^(https?:\/\/[^\/?#]+)([^?#]*)(\?[^#]*)?/.exec(String(u)); this.origin = m[1]; this.pathname = m[2] || '/'; var q = (m[3] || '').slice(1);
  this.searchParams = { get: function (k) { var hit = q.split('&').map(function (kv) { return kv.split('='); }).filter(function (kv) { return decodeURIComponent(kv[0]) === k; })[0]; return hit ? decodeURIComponent(hit[1] || '') : null; } }; };
var Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

/* The fake database knows nothing of identity columns: number tickets the way Postgres would. */
var nextNo = 1001, pushes = [], PUSH_STATUS = 201, NO_MIG129 = false;
var realFetch = globalThis.fetch;
var ALLMAIL = [];   // every email the desk handed Resend, whole suite, never cleared
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (url.indexOf('api.resend.com') !== -1) { try { ALLMAIL.push(JSON.parse(opts.body)); } catch (e) {} }
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|evil\.example)\//.test(url)) {
    pushes.push({ url: url, body: opts.body, headers: opts.headers || {} });
    return Promise.resolve({ ok: PUSH_STATUS < 300, status: PUSH_STATUS, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } });
  }
  /* vp_help_hit (migration 108), the way the SQL does it: one row per key and window, add one, say
     whether the count is within the limit. FAIL['rpc/vp_help_hit:POST'] makes it fail, so the
     in-memory fallback can be tested. */
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) {
    if (FAIL['rpc/vp_help_hit:POST'] > 0) { FAIL['rpc/vp_help_hit:POST']--; return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('blip'); } }); }
    var a = JSON.parse(opts.body), w = Math.floor(Date.now() / 1000 / Math.max(a.p_window_secs, 1)), L = DB.vp_help_limits || (DB.vp_help_limits = []);
    var row = L.filter(function (r) { return r.key === a.p_key && r.w === w; })[0];
    if (a.p_limit <= 0) { var ans0 = (row ? row.hits : 0) < Math.abs(a.p_limit); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(ans0); } }); }
    if (!row) { row = { key: a.p_key, w: w, hits: 0 }; L.push(row); }
    row.hits++;
    var ans = row.hits <= a.p_limit;
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(ans); } });
  }
  if (/\/rest\/v1\/vp_help_push_subs/.test(url) && (opts.method || 'GET') === 'POST') {
    var ps = JSON.parse(opts.body); if (!ps.last_peek_at) ps.last_peek_at = NOW();   // the column's default, now(), as the database sets it
    opts = Object.assign({}, opts, { body: JSON.stringify(ps) });
  }
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body);
    /* NO_MIG129: the database before migration 129, which refuses a row naming a column it does not have, the way PostgREST does. */
    var col129 = ['lead_venue_name', 'lead_locality', 'lead_website', 'venue_matched_by'].filter(function (c) { return c in o; })[0];
    if (NO_MIG129 && col129) return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"PGRST204","message":"Could not find the \'' + col129 + '\' column of \'vp_help_tickets\' in the schema cache"}'); } }); o.ticket_no = nextNo++; o.created_at = o.created_at || NOW(); o.updated_at = o.created_at;
    opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  return realFetch(url, opts);
};
var clock = Date.parse('2026-10-19T00:00:00Z');
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
/* ONE CLOCK FOR THE WHOLE SUITE. The Worker stamps updated_at, closed_at and the push cursor with
   helpNow(); the fake database stamps tickets with NOW(). Left on the real clock, the push checks
   passed in the morning and failed by afternoon (a ticket "older" than the phone that asked).
   Fixed time, never the machine's (CLAUDE.md: never derive a fixture from the current clock). */
helpNow = function () { return NOW(); };

function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER_A = U(1), HOST_A = U(2), MKT_A = U(3), OWNER_B = U(4), ADMIN = U(9), STAFF_ADMIN = U(10), NOBODY = U(11);
var VA = U(101), VB = U(102);
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body, extra) { var h = Object.assign({ 'cf-connecting-ip': '203.0.113.' + (extra && extra.ip || 1) }, extra && extra.headers || {}); if (user) h.Authorization = 'Bearer ' + user;
  return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
async function call(fn, user, body, extra) { try { return await fn(req(user, body, extra), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }

/* The rate limiter lives inside the Worker (a const the test cannot reach), so each scenario moves
   the clock on three hours: every window has expired, the way it would for real. */
var __realNow = Date.now, __shift = 0;
Date.now = function () { return __realNow() + __shift; };
function world() {
  __shift += 3 * 3600 * 1000;
  DB = {}; sent.length = 0; FAIL = {}; pushes.length = 0; PUSH_STATUS = 201; nextNo = 1001;
  DB.venueplay_founding = [{ id: 'fA', contact_email: 'owner@royalhotel.com.au', status: 'card_on_file' }, { id: 'fB', contact_email: 'boss@anchor.com.au', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'fA', slug: 'royal', join_code: 'RYL234', status: 'active', created_at: '2026-01-01T00:00:00Z' },
                  { id: VB, name: 'The Anchor', founding_id: 'fB', slug: 'anchor', join_code: 'ANC567', status: 'active', created_at: '2026-01-02T00:00:00Z' }];
  DB.vp_sessions = [{ id: U(201), venue_id: VA, join_code: 'RYL234', status: 'running' }];
  DB.vp_venue_staff = [{ auth_user_id: OWNER_A, venue_id: VA, role: 'owner', display_name: 'Sam' }, { auth_user_id: HOST_A, venue_id: VA, role: 'host', display_name: 'Hayley' },
                       { auth_user_id: MKT_A, venue_id: VA, role: 'marketing' }, { auth_user_id: OWNER_B, venue_id: VB, role: 'owner', display_name: 'Bea' }];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }, { auth_user_id: STAFF_ADMIN, role: 'staff', label: 'Support Sue' }];
  DB.auth = [{ id: HOST_A, phone: '61400000002' }];
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = [];
}
function T(no) { return DB.vp_help_tickets.filter(function (t) { return t.ticket_no === no; })[0]; }
function notesOf(t) { return DB.vp_help_ticket_notes.filter(function (n) { return n.ticket_id === t.id; }); }
var PATRON = { brand: 'venueplay', kind: 'patron', name: 'Jo', email: 'Jo@Example.com', message: 'My tickets are not showing', code: 'RYL234', game: 'bingo', device: 'dev-1' };

(async function () {
  print('A PATRON ON A PHONE');
  world();
  var r = await call(helpPublicTicket, null, PATRON);
  var t = r.body && T(r.body.ticket_no);
  check('a patron gets a ticket number back', r.status === 200 && r.body.ticket_no === 1001, r);
  check('and nothing else: no ticket data comes back to a patron', Object.keys(r.body).sort().join() === 'ok,ticket_no', Object.keys(r.body));
  check('it is player support, from the patron form, venueplay', t && t.brand === 'venueplay' && t.category === 'patron_support' && t.channel === 'patron_form' && t.status === 'new', t);
  check('the venue, the room code and the live session are attached from the code on the phone', t && t.venue_id === VA && t.room_code === 'RYL234' && t.session_id === U(201), t);
  check('the email is kept in lower case for the reply', t && t.contact_email === 'jo@example.com', t && t.contact_email);
  var alert = sent.filter(function (m) { return /HELP|\[venueplay\]|venueplay \u00b7 (Action needed|Urgent|FYI):/.test(m.subject); })[0];
  check('staff are emailed, subject starting [venueplay], the kind and the number', alert && /^venueplay \u00b7 Action needed: Player support \[#1001\]/.test(alert.subject), alert && alert.subject);
  // Changed on purpose (Dean, 2 Nov 2026): each team gets its own alert, so a player-support ticket alerts support@ (was hello@).
  check('the alert goes to the staff address, never to the patron', alert && alert.to.join() === 'support@venueplay.com.au', alert && alert.to);
  check('the alert carries the header that stops it coming back in as a ticket', alert && alert.headers && alert.headers['X-VP-Help'] === 'alert');
  /* THE ACKNOWLEDGEMENT (Dean, 23 Oct 2026). Until then this check said nothing at all was emailed to
     the address the patron typed; now exactly one thing is, and it carries nothing they wrote. */
  var acks = sent.filter(function (m) { return m.to.indexOf('jo@example.com') !== -1; });
  check('the patron gets one acknowledgement and nothing else', acks.length === 1 && sent.length === 2, sent.map(function (m) { return [m.to, m.subject]; }));
  check('it comes from venueplay Support, replies go to support@, the subject carries the number and the reply secret', acks[0] && acks[0].from === 'venueplay Support <support@send.venueplay.com.au>' && acks[0].reply_to === 'support@venueplay.com.au' && acks[0].subject === 'Thanks, we\'ve got your message (ticket 1001, ref ' + helpRef(t.reply_token) + ')' && /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(helpRef(t.reply_token)), acks[0] && [acks[0].from, acks[0].reply_to, acks[0].subject]);
  check('it says, in plain words: thanks, the number, a person replies the same business day, reply to add anything', acks[0] && acks[0].text.indexOf('Hi Jo,') === 0 && acks[0].text.indexOf('Thanks, we\'ve got your message (ticket 1001). Someone from our team will read it and reply by email, usually the same business day.') !== -1 && acks[0].text.indexOf('To add anything, just reply to this email.') !== -1 && !/What happens next|we have got it/.test(acks[0].html), acks[0] && acks[0].text);
  /* NEVER SIGNED BY A PERSON (Dean, 9 Nov 2026): "Sign it 'The venueplay team'. Only a real person's own reply carries their name." */
  check('it is signed "The venueplay team" (never a person) over the brand\'s support, with the support address, and the venueplay logo on the dark band over the pink rule and the square logo in Dean\'s Outlook signature (P, E, W)', acks[0] && /\nKind regards,\n\nThe venueplay team\nvenueplay\n\nE support@venueplay\.com\.au\nW venueplay\.com\.au\n/.test(acks[0].text) && oneLogo(acks[0].html, false), acks[0] && acks[0].text);
  check('no person\'s name is anywhere in the acknowledgement: not Dean, not the HELP_SIGNER name (Dean, 9 Nov 2026)', acks[0] && !/\bDean\b/.test(acks[0].text) && !/\bDean\b/.test(acks[0].html.replace(/Dean's Outlook/g, '')), acks[0] && acks[0].text);
  check('its footer is "venueplay \u00b7 ABN 35 679 383 049." and Gflam is nowhere in it but the Acknowledgement of Country (VenuePlay is its own business)', acks[0] && brandFoot(acks[0].html, false) && /\nvenueplay - ABN 35 679 383 049\.\n$/.test(acks[0].text), acks[0] && acks[0].text);
  check('it has a text part made from the same words as the HTML, with no tags or entities left in it', acks[0] && typeof acks[0].text === 'string' && typeof acks[0].html === 'string' && !/[<>]|&[a-z#0-9]+;/i.test(acks[0].text) && acks[0].text === helpPlainFromHtml(acks[0].html), acks[0] && acks[0].text);
  check('it never quotes what they wrote (a public form can be pointed at any address)', acks[0] && acks[0].html.indexOf('My tickets are not showing') === -1);
  check('a player is not given the venue phone line', acks[0] && acks[0].html.indexOf('07 5228 3667') === -1 && acks[0].html.indexOf('tel:') === -1);
  check('it is a document in the shared card, marked automatic so nothing on either side replies to it', acks[0] && /^<!doctype html>/i.test(acks[0].html) && acks[0].headers && acks[0].headers['X-VP-Help'] === 'ack' && acks[0].headers['Auto-Submitted'] === 'auto-replied', acks[0] && acks[0].headers);
  check('and the ticket records that it was sent', notesOf(t).some(function (n) { return n.kind === 'change' && n.body === 'Acknowledgement sent to jo@example.com'; }), notesOf(t));
  sent.length = 0;
  check('asked a second time, it is not sent again (once per enquiry)', (await helpAcknowledge(ENV, t)) === false && sent.length === 0, sent.length);

  print('A FORM A PERSON CANNOT SEE');
  world();
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { website: 'http://spam' }));
  check('the honeypot is told it worked and nothing is made', r.status === 200 && DB.vp_help_tickets.length === 0 && sent.length === 0, r);
  check('no email, no ticket', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { email: '' }))).status === 400 && DB.vp_help_tickets.length === 0);
  check('a bad email, no ticket', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { email: 'jo@nowhere' }))).status === 400);
  check('a message over 4,000 characters is refused', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { message: new Array(4002).join('x') }))).status === 400);
  check('a message of exactly 4,000 is taken', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { message: new Array(4001).join('y') }))).status === 200);
  check('a venueplay host cannot use the public form: they are signed in, so they use the console', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { kind: 'host' }))).status === 400);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { code: 'ZZZ999', slug: 'anchor', device: 'dev-x', email: 'x@example.com' }));
  check('an unknown code still makes the ticket, matched by the venue slug instead', r.status === 200 && T(r.body.ticket_no).venue_id === VB, r.body);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { code: 'ZZZ999', slug: '', device: 'dev-y', email: 'y@example.com' }));
  check('and with nothing to match it is still made, with the code the patron saw', r.status === 200 && T(r.body.ticket_no).venue_id === null && T(r.body.ticket_no).room_code === 'ZZZ999', r.body);

  print('RATE LIMITS');
  world();
  var codes = [];
  for (var i = 0; i < 4; i++) codes.push((await call(helpPublicTicket, null, Object.assign({}, PATRON, { email: 'd' + i + '@example.com' }))).status);
  check('one device: three in ten minutes, the fourth is refused', codes.join() === '200,200,200,429', codes);
  world(); codes = [];
  for (i = 0; i < 6; i++) codes.push((await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'e' + i }))).status);
  check('one email address: five an hour, the sixth is refused', codes.join() === '200,200,200,200,200,429', codes);
  world(); codes = [];
  for (i = 0; i < 21; i++) codes.push((await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'n' + i, email: 'n' + i + '@example.com' }))).status);
  check('one network: twenty an hour (a pub wifi is one address), the twenty-first is refused', codes.slice(0, 20).every(function (c) { return c === 200; }) && codes[20] === 429, codes.slice(18));
  var other = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'z', email: 'z@example.com' }), { ip: 2 });
  check('a different network is not caught by it', other.status === 200, other);
  check('refused requests made no tickets', DB.vp_help_tickets.length === 21, DB.vp_help_tickets.length);

  print('PARTYPLAY: A GUEST, A HOST, A SALES ENQUIRY');
  world();
  r = await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'patron', email: 'guest@example.com', message: 'Cannot join', code: 'kfp7qx', device: 'g1' });
  t = T(r.body.ticket_no);
  check('a PartyPlay guest makes a PartyPlay guest-support ticket with the party code', t && t.brand === 'partyplay' && t.category === 'patron_support' && t.room_code === 'KFP7QX' && t.venue_id === null, t);
  check('its alert says [PartyPlay] Guest support', sent.some(function (m) { return /^PartyPlay \u00b7 Action needed: Guest support \[#1001\]/.test(m.subject); }), sent.map(function (m) { return m.subject; }));
  r = await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'host', email: 'host@example.com', message: 'The TV is blank', code: 'KFP7QX', device: 'h1' });
  t = T(r.body.ticket_no);
  check('a PartyPlay host makes host support (venue_support underneath), PartyPlay', t && t.brand === 'partyplay' && t.category === 'venue_support' && t.channel === 'patron_form', t);
  check('and its alert says Host support, not venue', sent.some(function (m) { return /^PartyPlay \u00b7 Action needed: Host support/.test(m.subject); }));
  r = await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'sales', name: 'Pat', email: 'pat@example.com', phone: '0400 111 222', message: 'Can I book for 60?', device: 's1' });
  t = T(r.body.ticket_no);
  check('the PartyPlay site form makes a PartyPlay sales ticket from the web form', t && t.brand === 'partyplay' && t.category === 'sales' && t.channel === 'web_form' && t.contact_phone === '0400 111 222', t);
  var ppAck = sent.filter(function (m) { return m.to.join() === 'pat@example.com'; });
  check('a PartyPlay enquirer is acknowledged from PartyPlay Support, in PartyPlay branding, with no VenuePlay phone line', ppAck.length === 1 && ppAck[0].from === 'PartyPlay Support <support@send.partyplay.com.au>' && ppAck[0].reply_to === 'support@partyplay.com.au' && /\nKind regards,\n\nThe PartyPlay team\nPartyPlay\n\nE support@partyplay\.com\.au\nW partyplay\.com\.au\n/.test(ppAck[0].text) && !/VenuePlay/.test(ppAck[0].html) && ppAck[0].html.indexOf('07 5228 3667') === -1 && oneLogo(ppAck[0].html, true), ppAck[0] && [ppAck[0].from, ppAck[0].reply_to]);
  check('and its footer is "PartyPlay \u00b7 ABN 35 679 383 049." with no Gflam', ppAck[0] && brandFoot(ppAck[0].html, true) && ppAck[0].html.indexOf('#F3F0EC') !== -1, ppAck[0] && ppAck[0].text);

  print('THE PUBLIC HELP PAGE (/help): A VENUE THAT IS NOT SIGNED IN');
  world();
  var VENUE_PUB = { brand: 'venueplay', kind: 'venue', category: 'venue_support', name: 'Sam', email: 'sam@royalhotel.com.au', phone: '0400 222 333',
                    venue: 'The Royal Hotel, Tugun', message: 'The TV shows a black screen', device: 'v1' };
  r = await call(helpPublicTicket, null, VENUE_PUB);
  t = r.body && T(r.body.ticket_no);
  check('a venue on /help makes VENUE support from the web form, venueplay', r.status === 200 && t && t.brand === 'venueplay' && t.category === 'venue_support' && t.channel === 'web_form', t);
  // 29 Oct 2026: the typed venue is soft-matched now (one confident match only). "The Royal Hotel, Tugun" is one venue here.
  check('the venue it typed is on the ticket for a person to read, and its one matching venue is attached', t && /^Venue help at The Royal Hotel, Tugun: /.test(t.subject) && /^Venue \(as typed\): The Royal Hotel, Tugun\n\nThe TV/.test(t.message) && t.venue_id === VA && t.venue_matched_by === 'name', t);
  check('its alert says Venue support', sent.some(function (m) { return /^venueplay \u00b7 Action needed: Venue support \[#/.test(m.subject); }), sent.map(function (m) { return m.subject; }));
  r = await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { category: 'accounts', device: 'v2', email: 'acc@royalhotel.com.au' }));
  check('"Billing or an invoice" on /help makes an ACCOUNTS ticket', r.status === 200 && T(r.body.ticket_no).category === 'accounts', T(r.body.ticket_no));
  r = await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { category: 'sales', device: 'v3', email: 'v3@royalhotel.com.au' }));
  check('anything else the page could send as a venue category is venue support, never sales or a made-up kind', r.status === 200 && T(r.body.ticket_no).category === 'venue_support', T(r.body.ticket_no));
  r = await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { kind: 'sales', category: 'sales', device: 'v4', email: 'v4@royalhotel.com.au' }));
  check('"Bringing venueplay to my venue" is a SALES ticket from the web form, and keeps the venue it typed', r.status === 200 && T(r.body.ticket_no).category === 'sales' && T(r.body.ticket_no).channel === 'web_form' && / at The Royal Hotel, Tugun/.test(T(r.body.ticket_no).subject), T(r.body.ticket_no));
  check('PartyPlay has no venues: kind venue is refused there', (await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { brand: 'partyplay', device: 'v5', email: 'v5@example.com' }))).status === 400);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { code: '', venue: 'The Anchor', game: '', device: 'p9', email: 'p9@example.com' }));
  t = T(r.body.ticket_no);
  check('a player on /help is player support from the patron form, with the venue they typed (matched) and no game guessed', r.status === 200 && t.category === 'patron_support' && t.channel === 'patron_form' && /^Player help at The Anchor: /.test(t.subject) && t.venue_id === VB && t.venue_matched_by === 'name', t);
  check('a venue ticket from /help is still a public form: the honeypot catches a bot on it',
        (await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { website: 'x', device: 'v6' }))).body.ticket_no === null);

  /* THE DEMO PHONE'S CALL-BACK (Dean, 4 Nov 2026): the five-question demo opened by scanning the demo TV
     ends on "Want this at your venue?", a call-back form posting to this same public route as a sales
     enquiry, source demo-phone. A mobile is required, an email is not, and the ticket buzzes like any sale. */
  print('THE DEMO PHONE CALL-BACK (source demo-phone)');
  world();
  var DEMO_CB = { brand: 'venueplay', kind: 'sales', source: 'demo-phone', name: 'Kim', venue_name: 'The Commercial Hotel', locality: 'Murwillumbah',
                  phone: '0412 345 678', email: '', best_time: 'afternoon', website: '', device: 'dp1' };
  r = await call(helpPublicTicket, null, DEMO_CB);
  t = r.body && T(r.body.ticket_no);
  check('demo call-back: a mobile and no email makes a ticket', r.status === 200 && !!t, r);
  check('demo call-back: it is a venueplay SALES ticket from the web form (what HQ and the autopilot read as a sale)', t && t.brand === 'venueplay' && t.category === 'sales' && t.channel === 'web_form', t);
  check('demo call-back: the mobile is kept as digits, no email, the venue and its place as the lead fields', t && t.contact_phone === '0412345678' && t.contact_email === null && t.contact_name === 'Kim' && t.lead_venue_name === 'The Commercial Hotel' && t.lead_locality === 'Murwillumbah', t);
  check('demo call-back: tagged demo-phone in its subject, with the best time to call', t && t.subject === 'Call-back (demo-phone) from The Commercial Hotel, Murwillumbah: Kim, afternoon', t && t.subject);
  check('demo call-back: the message is the Worker\'s own, with the best time, the mobile and Source: demo-phone', t && /^Venue: The Commercial Hotel\nSuburb or postcode: Murwillumbah\n\nCall-back request from the demo phone/.test(t.message) && /\nBest time to call: afternoon\n/.test(t.message) && /\nMobile: 0412345678\n/.test(t.message) && /\nSource: demo-phone$/.test(t.message), t && t.message);
  check('demo call-back: staff are alerted like any sale', sent.some(function (m) { return /^venueplay \u00b7 Action needed: Sales \[#\d+\]/.test(m.subject) && /demo-phone/.test(m.html); }), sent.map(function (m) { return m.subject; }));
  r = await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { email: 'kim@commercial.com.au', device: 'dp2', phone: '+61 412 345 679' }));
  t = r.body && T(r.body.ticket_no);
  check('demo call-back: +61 becomes 0, and an email given is kept', r.status === 200 && t && t.contact_phone === '0412345679' && t.contact_email === 'kim@commercial.com.au', t);
  check('demo call-back: nobody is sent the "we will reply by email" acknowledgement (we call them)', !sent.some(function (m) { return m.to.join() === 'kim@commercial.com.au'; }), sent.map(function (m) { return m.to; }));
  check('demo call-back: no mobile, no ticket', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { phone: '', device: 'dp3' }))).status === 400);
  check('demo call-back: a landline is not a mobile', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { phone: '07 5555 1234', device: 'dp4' }))).status === 400);
  check('demo call-back: a best time is one of morning, afternoon, evening', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { best_time: 'midnight', device: 'dp5' }))).status === 400);
  check('demo call-back: the venue and its suburb or postcode are required', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { locality: '', device: 'dp6' }))).status === 400);
  check('demo call-back: a first name is required', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { name: '', device: 'dp7' }))).status === 400);
  check('demo call-back: a bad email is refused, not dropped', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { email: 'kim@nowhere', device: 'dp8' }))).status === 400);
  var nT = DB.vp_help_tickets.length;
  r = await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { website: 'http://spam', device: 'dp9' }));
  check('demo call-back: the honeypot is told it worked and nothing is made', r.status === 200 && r.body.ticket_no === null && DB.vp_help_tickets.length === nT, r);
  codes = [];
  for (i = 0; i < 4; i++) codes.push((await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { phone: '0499 000 111', device: 'dm' + i }))).status);
  check('demo call-back: one mobile, three an hour, then refused', codes.join() === '200,200,200,429', codes);
  world();
  codes = [];
  for (i = 0; i < 7; i++) codes.push((await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { phone: '041100000' + i, device: 'dn' + i }))).status);
  check('demo call-back: callers who gave no email do not share one limit between them', codes.join() === '200,200,200,200,200,200,200', codes);
  check('demo call-back: a sales enquiry WITHOUT the demo-phone source still needs an email', (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { source: '', device: 'dz' }))).status === 400
        && (await call(helpPublicTicket, null, Object.assign({}, DEMO_CB, { source: 'home', device: 'dx' }))).status === 400);
  check('demo call-back: the source only counts on a venueplay sale (a patron cannot drop the email with it)', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { source: 'demo-phone', email: '', phone: '0412345678', device: 'dy' }))).status === 400);

  print('THE VENUEPLAY WEBSITE ENQUIRY FORM (/contact)');
  world();
  r = await call(handleContact, null, { name: 'Lee', email: 'lee@pub.com.au', phone: '0400000000', message: 'Pricing for 3 venues?' });
  t = DB.vp_help_tickets[0];
  check('an enquiry is now a venueplay sales ticket from the web form', r.status === 200 && t && t.category === 'sales' && t.channel === 'web_form' && t.brand === 'venueplay', t);
  var enq = sent.filter(function (m) { return m.to.indexOf('sales@venueplay.com.au') !== -1; })[0];
  check('the enquiry email goes to sales@ ONLY (one copy: Dean, 30 Oct 2026), with the ticket number in its subject', !!enq && /\[#1001\]/.test(enq.subject) && enq.to.join() === 'sales@venueplay.com.au', sent.map(function (m) { return [m.to, m.subject]; }));
  var enqAck = sent.filter(function (m) { return m.to.join() === 'lee@pub.com.au'; });
  check('the enquirer gets one acknowledgement with the number, from support@, with the phone line (a venue, not a player)', sent.length === 2 && enqAck.length === 1 && /\(ticket 1001, ref /.test(enqAck[0].subject) && enqAck[0].reply_to === 'support@venueplay.com.au' && /07 5228 3667/.test(enqAck[0].html), enqAck.map(function (m) { return m.subject; }));
  /* THE VENUE AND POSTCODE FIELDS (Dean, 2 Nov 2026): so the prospect autopilot can find the venue on our lists. */
  world();
  r = await call(handleContact, null, { name: 'Lee', email: 'lee@commercial.com.au', venue: 'The Commercial Hotel', postcode: '2484', message: 'How much is it?' });
  t = DB.vp_help_tickets[0];
  check('the form\'s venue and postcode go on the ticket as its venue and place (the fields the autopilot reads)', r.status === 200 && t && t.lead_venue_name === 'The Commercial Hotel' && t.lead_locality === '2484' && t.venue_id === null, t);
  check('and into the message and the title the way the help page form writes them', t && /^Venue: The Commercial Hotel\nSuburb or postcode: 2484\n\nHow much is it\?$/.test(t.message) && t.subject === 'Website enquiry from The Commercial Hotel, 2484: How much is it?', t && [t.message, t.subject]);
  check('the sales@ email names the venue and postcode', sent.some(function (m) { return m.to.join() === 'sales@venueplay.com.au' && /<b>Venue:<\/b> The Commercial Hotel, 2484/.test(m.html); }), sent.map(function (m) { return m.to; }));
  world();
  r = await call(handleContact, null, { name: 'Ann', email: 'ann@royal.com.au', venue: 'The Royal Hotel', postcode: '42x4', message: 'Tell me more' });
  t = DB.vp_help_tickets[0];
  check('a venue already on venueplay is matched (so the autopilot asks Dean first), and a postcode that is not 4 numbers is dropped', r.status === 200 && t && t.venue_id === VA && t.venue_matched_by === 'name' && !t.lead_locality && !/Suburb or postcode/.test(t.message), t);
  world();
  r = await call(handleContact, null, { name: 'Lee', email: 'lee@pub.com.au', message: 'From a page loaded before the venue field' });
  t = DB.vp_help_tickets[0];
  check('a page from before the venue field still sends: no venue, no place, the message as typed', r.status === 200 && t && !t.lead_venue_name && t.message === 'From a page loaded before the venue field' && /^Website enquiry: /.test(t.subject), t);
  ['venueplay/index.html', 'venueplay/nsw.html'].forEach(function (pg) {
    var src = readFile(pg);
    check(pg + ': Venue name (required) and Postcode (optional, 4 numbers) on the Talk to us form, sent to /contact', /<label for="ct-venue">Venue name<\/label>/.test(src) && /<label for="ct-postcode">Postcode<\/label>/.test(src)
          && /if \(!venue\) \{ ctErr\.textContent = 'Please enter your venue name\.'/.test(src) && /if \(postcode && !\/\^\\d\{4\}\$\/\.test\(postcode\)\)/.test(src)
          && /JSON\.stringify\(\{ name: name, email: email, phone: phone, venue: venue, postcode: postcode, message: message \}\)/.test(src));
  });

  world(); FAIL['vp_help_tickets:POST'] = 1;
  r = await call(handleContact, null, { name: 'Lee', email: 'lee@pub.com.au', message: 'Before the migration' });
  check('before the migration is run (no table), the enquiry still goes out exactly as before, and the enquirer is still acknowledged, without a number', r.status === 200 && sent.length === 2 && DB.vp_help_tickets.length === 0 && sent.some(function (m) { return m.to.join() === 'lee@pub.com.au' && m.subject === 'Thanks, we\'ve got your message' && m.html.indexOf('(ticket') === -1; }), [r, sent.map(function (m) { return [m.to, m.subject]; })]);

  print('A VENUE LOGIN, FROM THE CONSOLE');
  world();
  // Dean, 21 Oct 2026: hosts sign in by phone, so a host login has no email, and HQ answers only by email.
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV not showing', message: 'Blank since 7pm' });
  check('a host whose login has no email, who leaves none, is asked for one (never answered at the owner\'s inbox)', r.status === 400 && r.body.need_email === true && DB.vp_help_tickets.length === 0, r);
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV not showing', message: 'Blank since 7pm', reply_email: 'hayley@example.com' });
  t = DB.vp_help_tickets[0];
  check('a host at the venue can raise one', r.status === 200 && t && t.venue_id === VA && t.channel === 'venue_form' && t.category === 'venue_support' && t.brand === 'venueplay', r);
  check('it answers with the number and nothing else (not even the account email it will reply to)', Object.keys(r.body).sort().join() === 'ok,ticket_no', r.body);
  check('a game is open at the venue, so it is URGENT without anyone ticking anything, and the alert says so', t.priority === 'urgent' && sent.some(function (m) { return /^venueplay \u00b7 Urgent: Venue support/.test(m.subject); }), sent.map(function (m) { return m.subject; }));
  check('and HQ is told why: a note on the ticket says a game was open', notesOf(t).some(function (n) { return /Urgent because a game was open at The Royal Hotel/.test(n.body); }), notesOf(t));
  check('the reply goes to the address the host gave; the host\'s mobile is attached', t.contact_email === 'hayley@example.com' && t.contact_phone === '+61400000002' && t.contact_name === 'Hayley', t);
  DB.auth.push({ id: MKT_A, email: 'mkt@royalhotel.com.au' });
  r = await call(helpVenueTicket, MKT_A, { venue_id: VA, subject: 'Promo', message: 'Where do ads go?' });
  check('a login that HAS an email is answered there without being asked', r.status === 200 && T(r.body.ticket_no).contact_email === 'mkt@royalhotel.com.au', r.body.ticket_no && T(r.body.ticket_no));
  DB.vp_sessions = [];
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'Quiet day', message: 'A question', reply_email: 'hayley@example.com', urgent: true });
  check('no game open: normal, even when the page says urgent (the page has no say)', r.status === 200 && T(r.body.ticket_no).priority === 'normal' && !notesOf(T(r.body.ticket_no)).filter(function (n) { return !/^Acknowledgement sent/.test(n.body); }).length, T(r.body.ticket_no));
  check('a host at the console is acknowledged at the address they gave, with the venue phone line', sent.filter(function (m) { return m.to.join() === 'hayley@example.com' && /^Thanks, we've got your message \(ticket \d+, ref /.test(m.subject) && /07 5228 3667/.test(m.html); }).length >= 1, sent.map(function (m) { return [m.to, m.subject]; }));
  DB.vp_sessions = [{ id: U(202), venue_id: VA, join_code: 'RYL234', status: 'lobby' }];
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'Lobby', message: 'Nobody can join', reply_email: 'hayley@example.com' });
  check('a lobby open counts as a game on: urgent, and the note says lobby', r.status === 200 && T(r.body.ticket_no).priority === 'urgent' && notesOf(T(r.body.ticket_no)).some(function (n) { return /a lobby was open/.test(n.body); }));
  DB.vp_sessions = [{ id: U(203), venue_id: VB, join_code: 'ANC567', status: 'running' }];
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'Other', message: 'x', reply_email: 'hayley@example.com' });
  check('a game at ANOTHER venue does not make this one urgent', r.status === 200 && T(r.body.ticket_no).priority === 'normal');
  r = await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 'Bill', message: 'Question' });
  check('the venue\'s OWNER with no login email is answered at the account\'s contact email, which is theirs', r.status === 200 && T(r.body.ticket_no).contact_email === 'owner@royalhotel.com.au', T(r.body.ticket_no));
  r = await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 'Invoice', message: 'Wrong amount', category: 'accounts', reply_email: 'books@royalhotel.com.au' });
  check('an owner can raise an accounts one, to a reply address they choose', r.status === 200 && T(r.body.ticket_no).category === 'accounts' && T(r.body.ticket_no).contact_email === 'books@royalhotel.com.au');
  check('venue A\'s owner cannot raise one in venue B\'s name', (await call(helpVenueTicket, OWNER_A, { venue_id: VB, subject: 'x', message: 'y' })).status === 403);
  check('no login, no venue ticket', (await call(helpVenueTicket, null, { venue_id: VA, subject: 'x', message: 'y' })).status === 401);
  check('a login that is nobody\'s staff is refused', (await call(helpVenueTicket, NOBODY, { venue_id: VA, subject: 'x', message: 'y' })).status === 403);

  print('WHAT WE ALREADY KNOW: THE CONSOLE FORM FILLS IN A HOST\'S OWN NAME, EMAIL AND PHONE (Dean, 4 Nov 2026)');
  world();
  DB.auth = [{ id: HOST_A, phone: '61400000002' }, { id: MKT_A, email: 'Mkt@RoyalHotel.com.au', phone: '61752283667', user_metadata: { full_name: 'Morgan Lee' } },
             { id: OWNER_A, phone: '61400000001', user_metadata: { full_name: 'Sam Royal' } }, { id: ADMIN, email: 'dean@example.com', phone: '61400000009' }];
  r = await call(helpVenueMe, HOST_A, { venue_id: VA });
  check('me: a host who signs in by phone is told their own name at this venue and their own number, written the Australian way, and no email (they are asked)',
        r.status === 200 && r.body.name === 'Hayley' && r.body.phone === '0400 000 002' && r.body.email === '', r);
  check('me: it answers name, email and phone and nothing else', Object.keys(r.body || {}).sort().join() === 'email,name,phone', r.body);
  r = await call(helpVenueMe, OWNER_A, { venue_id: VA });
  check("me: the venue's OWNER with no login email is given the account's contact email, which is theirs", r.status === 200 && r.body.email === 'owner@royalhotel.com.au' && r.body.name === 'Sam' && r.body.phone === '0400 000 001', r);
  r = await call(helpVenueMe, MKT_A, { venue_id: VA });
  check('me: a login with no name at the venue is given the name on the login, its own email in lower case, and NEVER the support line as their phone',
        r.status === 200 && r.body.name === 'Morgan Lee' && r.body.email === 'mkt@royalhotel.com.au' && r.body.phone === '', r);
  DB.vp_venue_staff.push({ auth_user_id: OWNER_A, venue_id: VB, role: 'manager', display_name: 'Manager' });
  r = await call(helpVenueMe, OWNER_A, { venue_id: VB });
  check("me: a staff name that is only a role word (\"Manager\") gives way to the person's own name, and a manager is not handed the account's email",
        r.status === 200 && r.body.name === 'Sam Royal' && r.body.email === '', r);
  r = await call(helpVenueMe, ADMIN, { venue_id: VA });
  check("me: HQ (View as, an admin login) is told NOTHING, so Dean's own details never fill a venue's form", r.status === 200 && r.body.name === '' && r.body.email === '' && r.body.phone === '', r);
  check('me: no login, nothing', (await call(helpVenueMe, null, { venue_id: VA })).status === 401);
  r = await call(helpVenueMe, OWNER_B, { venue_id: VA });
  check("me: another venue's owner asking about this venue is refused and told nothing", r.status === 403 && !/Hayley|Sam|0400|royalhotel/.test(JSON.stringify(r.body)), r);
  check('me: a login that is nobody\'s staff is refused', (await call(helpVenueMe, NOBODY, { venue_id: VA })).status === 403);
  check('me: no venue, refused', (await call(helpVenueMe, HOST_A, {})).status === 400);
  var srcMe = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('me: the route is a POST, so nothing personal is ever in an address', /request\.method === 'POST' && path === '\/help\/venue\/me'/.test(srcMe) && !/'GET'\s*&& path === '\/help\/venue\/me'/.test(srcMe));
  DB.vp_sessions = [];
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV', message: 'Blank', reply_email: 'hayley@example.com', name: 'Hayley Jones', phone: '0412 345 678' });
  t = r.body && T(r.body.ticket_no);
  check('ticket: the name and phone the host changed on the form are what the ticket keeps (the phone as +61)', r.status === 200 && t && t.contact_name === 'Hayley Jones' && t.contact_phone === '+61412345678', t);
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV', message: 'Blank', reply_email: 'hayley@example.com', name: '', phone: '' });
  t = r.body && T(r.body.ticket_no);
  check('ticket: boxes left blank fall back to what we know (the venue name and the login number)', r.status === 200 && t && t.contact_name === 'Hayley' && t.contact_phone === '+61400000002', t);
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV', message: 'Blank', reply_email: 'hayley@example.com', phone: 'call me maybe' });
  check('ticket: a phone that is not a number is refused, in words', r.status === 400 && /phone number/.test(r.body.error || ''), r);
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV', message: 'Blank', reply_email: 'hayley@example.com', phone: '07 5228 3667' });
  t = r.body && T(r.body.ticket_no);
  check('ticket: the support line typed as their phone is never kept as their contact', r.status === 200 && t && t.contact_phone === null, t);
  r = await call(helpVenueTicket, MKT_A, { venue_id: VA, subject: 'Promo', message: 'x' });
  t = r.body && T(r.body.ticket_no);
  check('ticket: a login whose number on file is the support line gets no contact phone', r.status === 200 && t && t.contact_phone === null && t.contact_name === 'Morgan Lee', t);
  r = await call(helpVenueTicket, ADMIN, { venue_id: VA, subject: 'For them', message: 'x' });
  t = r.body && T(r.body.ticket_no);
  check("ticket: from HQ View as, Dean's own mobile is never attached", r.status === 200 && t && t.contact_phone === null && /^HQ: /.test(t.contact_name), t);
  r = await call(helpVenueTicket, HOST_A, { venue_id: VA, subject: 'TV', message: 'Blank', reply_email: 'hayley@example.com', phone: '+64 21 555 0123' });
  t = r.body && T(r.body.ticket_no);
  check('ticket: an overseas number with its + is kept as typed, digits only', r.status === 200 && t && t.contact_phone === '+64215550123', t);

  print('NOBODY BUT HQ READS A TICKET (Dean, 19 Oct: tickets are for staff only)');
  world();
  await call(helpPublicTicket, null, PATRON);
  await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 'A secret', message: 'venue A only' });
  await call(helpVenueTicket, OWNER_B, { venue_id: VB, subject: 'B secret', message: 'venue B only' });
  await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'host', email: 'pphost@example.com', message: 'pp secret', code: 'KFP7QX', device: 'pp' });
  var someId = DB.vp_help_tickets[0].id;
  var READERS = { helpAdminList: helpAdminList, helpAdminCount: helpAdminCount, helpAdminGet: helpAdminGet, helpAdminUpdate: helpAdminUpdate,
    helpAdminNote: helpAdminNote, helpAdminReply: helpAdminReply, helpAdminLogCall: helpAdminLogCall, helpAdminReport: helpAdminReport,
    helpAdminPushKey: helpAdminPushKey, helpAdminPushSubscribe: helpAdminPushSubscribe, helpAdminPushUnsubscribe: helpAdminPushUnsubscribe };
  var WHO = { 'no login at all': null, 'venue A owner': OWNER_A, 'venue A host': HOST_A, 'venue A marketing login': MKT_A, 'venue B owner': OWNER_B, 'a login that is nobody\'s staff': NOBODY };
  var leaks = [];
  var before = JSON.stringify(DB.vp_help_tickets);
  for (var who in WHO) for (var name in READERS) {
    var res = await call(READERS[name], WHO[who], { id: someId, ticket_no: 1001, status: 'closed', body: 'x', category: 'sales', brand: 'venueplay', subject: 's', from: '2026-01-01', to: '2027-01-01', endpoint: 'https://fcm.googleapis.com/x' });
    var txt = JSON.stringify(res.body || {});
    if (!(res.status === 401 || res.status === 403) || /secret|jo@example|ticket_no|tickets/.test(txt)) leaks.push(who + ' > ' + name + ' ' + res.status);
  }
  check('every HQ route refuses anon, venue owners, hosts, marketing and strangers, and shows them nothing', leaks.length === 0, leaks);
  check('and none of those attempts changed a ticket', JSON.stringify(DB.vp_help_tickets) === before);
  var pubKeys = [];
  [await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'k1', email: 'k1@example.com' })),
   await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'host', email: 'k2@example.com', message: 'm', code: 'KFP7QX', device: 'k2' }),
   await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 's', message: 'm' })].forEach(function (x) { pubKeys.push(Object.keys(x.body).sort().join()); });
  check('every submit route (patron, PartyPlay host, venue) answers only ok and a number', pubKeys.every(function (k) { return k === 'ok,ticket_no'; }), pubKeys);
  check('there is no route that lists tickets for a venue (the earlier "my requests" route is gone)', typeof helpVenueMine === 'undefined');
  var routes = readFile('venueplay-backend/worker/venueplay-api-FULL.js').match(/path === '\/[a-z\/-]*help[a-z\/-]*'/g) || [];
  var publicHelp = routes.filter(function (p) { return !/'\/admin\/help\/|'\/autopilot\/help\//.test(p); }).map(function (p) { return p.replace(/path === /, ''); }).sort().join();
  check('the only non-HQ help routes: submit (ticket, venue ticket, triage answer, a player\'s feedback follow-up), the help words and settings, the closed-dates words (INBOX 853, 26 Nov 2026), the phone peek, and a login\'s own details', publicHelp === "'/help/closure','/help/config','/help/content','/help/feedback','/help/push/peek','/help/ticket','/help/triage','/help/venue-match','/help/venue/me','/help/venue/ticket'", publicHelp);
  /* THE ONE OTHER READER (2 Nov 2026): the prospect autopilot's key, for website SALES tickets only. Its four
     routes are exactly these (3 Nov 2026: + solve, which closes a sales ticket once the prospect is answered),
     and each one's first line is the autopilot key's door. */
  var apHelp = routes.filter(function (p) { return /'\/autopilot\/help\//.test(p); }).map(function (p) { return p.replace(/path === /, ''); }).sort().join();
  var srcW = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var doors = ['vpaAutopilotHelpTickets', 'vpaAutopilotHelpTicket', 'vpaAutopilotHelpReply', 'vpaAutopilotHelpSolve'].filter(function (fn) {
    var m = new RegExp('async function ' + fn + '\\(request, env, json\\) \\{\\n  const no = vpaAutopilotKeyRefusal\\(request, env, json\\);\\n  if \\(no\\) return no;').exec(srcW); return !m; });
  check('the autopilot help routes are only these four, each behind the autopilot key first', apHelp === "'/autopilot/help/reply','/autopilot/help/sales-tickets','/autopilot/help/solve','/autopilot/help/ticket'" && doors.length === 0, [apHelp, doors]);

  print('HQ: THE DESK');
  world();
  DB.vp_sessions = [];   // no game on, so the venue ticket below is normal (a game on makes it urgent; tested above)
  await call(helpPublicTicket, null, PATRON);                                                         // 1001 VP patron
  await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 'Billing', message: 'Charged twice', category: 'accounts' });   // 1002
  await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'patron', email: 'g@example.com', message: 'hi', code: 'KFP7QX', device: 'g' }); // 1003
  var L = await call(helpAdminList, STAFF_ADMIN, { status: 'not_closed' });
  check('a Gflam staff admin (the support role) can read the desk', L.status === 200 && L.body.tickets.length === 3, L.status);
  check('the list names each venue', L.body.venues && L.body.venues[VA] === 'The Royal Hotel');
  check('filter by brand', (await call(helpAdminList, ADMIN, { brand: 'partyplay' })).body.tickets.map(function (x) { return x.ticket_no; }).join() === '1003');
  check('filter by category', (await call(helpAdminList, ADMIN, { category: 'accounts' })).body.tickets.map(function (x) { return x.ticket_no; }).join() === '1002');
  check('filter by channel', (await call(helpAdminList, ADMIN, { channel: 'venue_form' })).body.tickets.length === 1);
  check('filter by venue', (await call(helpAdminList, ADMIN, { venue_id: VA })).body.tickets.length === 2);
  check('filter by dates outside every ticket finds none', (await call(helpAdminList, ADMIN, { from: '2026-10-25', to: '2026-10-30' })).body.tickets.length === 0);
  check('filter by the day they arrived (Brisbane) finds all three', (await call(helpAdminList, ADMIN, { from: '2026-10-19', to: '2026-10-19' })).body.tickets.length === 3);
  var C = await call(helpAdminCount, ADMIN, {});
  check('the HQ badge counts three new', C.status === 200 && C.body.new === 3 && C.body.urgent === 0, C.body);
  var g1 = await call(helpAdminGet, ADMIN, { ticket_no: 1001 });
  check('opening a ticket shows it, by number', g1.status === 200 && g1.body.ticket.ticket_no === 1001 && g1.body.venue_name === 'The Royal Hotel');
  check('opening a new one marks it open and says who opened it', T(1001).status === 'open' && notesOf(T(1001)).some(function (n) { return /Opened by Dean/.test(n.body); }));
  check('so the badge drops to two', (await call(helpAdminCount, ADMIN, {})).body.new === 2);
  var up = await call(helpAdminUpdate, ADMIN, { id: T(1001).id, status: 'closed', category: 'venue_support', priority: 'urgent', assigned_to: 'Support Sue' });
  check('status, kind, priority and who has it can all be changed', up.status === 200 && T(1001).status === 'closed' && T(1001).category === 'venue_support' && T(1001).priority === 'urgent' && T(1001).assigned_to === 'Support Sue');
  check('closing stamps closed_at, and the change is written on the ticket', !!T(1001).closed_at && notesOf(T(1001)).some(function (n) { return n.kind === 'change' && /Status: open to closed/.test(n.body); }));
  await call(helpAdminUpdate, ADMIN, { id: T(1001).id, status: 'open' });
  check('reopening clears closed_at', T(1001).closed_at === null);
  check('a made-up status is refused', (await call(helpAdminUpdate, ADMIN, { id: T(1001).id, status: 'deleted' })).status === 400);
  await call(helpAdminNote, ADMIN, { id: T(1002).id, body: 'Called them back' });
  check('an internal note is kept, and is not emailed to anyone', notesOf(T(1002)).some(function (n) { return n.kind === 'note' && n.body === 'Called them back'; }));

  print('HQ: REPLYING BY EMAIL, FROM THE RIGHT ADDRESS');
  sent.length = 0;
  var rp = await call(helpAdminReply, ADMIN, { id: T(1002).id, body: 'Refunded the second charge.', send_anyway: true });
  var m = sent[0];
  check('an accounts reply goes from venueplay accounts, replies to accounts@', rp.status === 200 && m && m.from === 'venueplay Accounts <accounts@send.venueplay.com.au>' && m.reply_to === 'accounts@venueplay.com.au', m && [m.from, m.reply_to]);
  check('to the contact, the subject a person would write: "Re: <their subject> (ticket 1002, ref XXXX-XXXX)", the reference made from its secret', m && m.to.join() === 'owner@royalhotel.com.au' && m.subject === 'Re: ' + T(1002).subject + ' (ticket 1002, ref ' + helpRef(T(1002).reply_token) + ')' && m.subject.indexOf(T(1002).reply_token) === -1 && T(1002).reply_token.length === 12 && helpRef(T(1002).reply_token) !== helpRef(T(1001).reply_token), m && [m.subject, T(1002).reply_token]);
  check('the reply has a text part beside the HTML, the same words, signed by the admin who sent it', m && m.text === helpPlainFromHtml(m.html) && m.text.indexOf('Refunded the second charge.') === 0 && /\nKind regards,\n\nDean\nvenueplay\n\nP 07 5228 3667, Monday to Friday, 9am to 5pm \(Brisbane time\)\nE accounts@venueplay\.com\.au\nW venueplay\.com\.au\n/.test(m.text) && oneLogo(m.html, false), m && m.text);
  /* FIRST NAME ONLY, A REAL NAME REQUIRED, AND THE THREAD UNDER EVERY REPLY (Dean, 5 Nov 2026). */
  DB.vp_platform_admins.push({ auth_user_id: 'aaaaaaaa-0000-4000-8000-00000000000k', role: 'staff', label: 'Kayla Brown' }, { auth_user_id: 'aaaaaaaa-0000-4000-8000-00000000000n', role: 'staff', label: 'kayla@venueplay.com.au' });
  var tk = T(1002), nowT = Date.now();
  DB.vp_help_ticket_notes.push({ id: 'n1', ticket_id: tk.id, kind: 'email_in', body: 'Customer follow-up: still charged twice on the 3rd', author: 'email', created_at: new Date(nowT - 3000).toISOString() },
    { id: 'n2', ticket_id: tk.id, kind: 'note', body: 'INTERNAL: check Stripe before replying', author: 'Dean', created_at: new Date(nowT - 2000).toISOString() },
    { id: 'n3', ticket_id: tk.id, kind: 'reply', body: 'Earlier reply from us: looking into it', author: 'Dean (from accounts@venueplay.com.au to x)', created_at: new Date(nowT - 4000).toISOString() },
    { id: 'n4', ticket_id: tk.id, kind: 'change', body: 'Status: new to waiting', author: 'Dean', created_at: new Date(nowT - 1000).toISOString() },
    { id: 'n5', ticket_id: tk.id, kind: 'reply', body: 'Team reply from us', author: 'Prospect autopilot, signed the venueplay team (from hello@venueplay.com.au to x)', created_at: new Date(nowT - 5000).toISOString() });
  sent.length = 0;
  var rk = await call(helpAdminReply, 'aaaaaaaa-0000-4000-8000-00000000000k', { id: tk.id, body: 'All sorted now.', send_anyway: true });
  var mk = sent[0] || {};
  check('a reply is signed with the sender\'s FIRST name only, in the text and the signature, never the surname or the team', rk.status === 200 && /\nKind regards,\n\nKayla\nvenueplay\n/.test(mk.text || '') && !/Brown/.test(mk.html || '') && !/The venueplay team/.test(mk.html || ''), mk.text);
  var th = mk.html || '', iNew = th.indexOf('Customer follow-up'), iOld = th.indexOf('Earlier reply from us'), iFirst = th.indexOf(tk.message.slice(0, 20));
  check('the earlier messages sit under the reply, newest first: the customer\'s follow-up, then our earlier reply, then their first message', iNew > th.indexOf('Kind regards,') && iNew < iOld && iOld < iFirst && /wrote:<\/p>/.test(th), [iNew, iOld, iFirst]);
  check('each is introduced "On 4 Nov 2026, Jane Smith wrote:" style and quoted in a grey left-bordered block', /On \d{1,2} [A-Z][a-z]{2} 20\d\d, [^<]+ wrote:/.test(th) && /border-left:3px solid #d9d9e0/.test(th));
  check('an internal note and a status change are never in what the customer reads', th.indexOf('INTERNAL') === -1 && th.indexOf('Status: new to waiting') === -1 && (mk.text || '').indexOf('INTERNAL') === -1);
  check('what is quoted is escaped, and the thread is in the text part too', (mk.text || '').indexOf('still charged twice on the 3rd') !== -1);
  for (var q = 0; q < 14; q++) DB.vp_help_ticket_notes.push({ id: 'q' + q, ticket_id: tk.id, kind: 'email_in', body: 'extra message number ' + q, author: 'email', created_at: new Date(nowT + q * 1000).toISOString() });
  sent.length = 0; await call(helpAdminReply, 'aaaaaaaa-0000-4000-8000-00000000000k', { id: tk.id, body: 'One more thing.', send_anyway: true });
  check('the thread is capped at about the last 10 messages', ((sent[0] || {}).html.match(/ wrote:<\/p>/g) || []).length === 10, ((sent[0] || {}).html || '').match(/ wrote:<\/p>/g));
  sent.length = 0; var nNm = DB.vp_help_ticket_notes.length;
  var rn = await call(helpAdminReply, 'aaaaaaaa-0000-4000-8000-00000000000n', { id: tk.id, body: 'Hello again.', send_anyway: true });
  check('a sender with no name on their HQ login is stopped with "add your name to your profile first": nothing sent, nothing recorded, no fallback signer', rn.status === 400 && /Add your name to your profile first/.test(rn.body.error) && sent.length === 0 && DB.vp_help_ticket_notes.length === nNm, [rn.status, rn.body]);
  check('the signature name is near-black on a light card and WHITE on a dark one (dark mode in Apple Mail and Outlook)', /<strong class="hd-ink" style="color:#0A0A0B;/.test(th) && ((/prefers-color-scheme: dark\)\{.*?\.hd-a\{[^}]*\}\}/.exec(th) || [''])[0].indexOf('.hd-ink{color:#ffffff !important}') !== -1) && /\[data-ogsc\] \.hd-ink\{color:#ffffff !important\}/.test(th), th.slice(0, 200));
  check('our own earlier reply signed by a team shows the whole team name in the thread ("the venueplay team wrote:"), never just "The"', th.indexOf('the venueplay team wrote:') !== -1 && th.indexOf('The wrote:') === -1, th.match(/[A-Za-z ]+ wrote:/g));
  check('the sign-off is "Kind regards," with no name under it, and the name is once, in the signature block, first name only', /<p style="margin:22px 0 0">Kind regards,<\/p>/.test(th) && (th.match(/>Kayla</g) || []).length === 1, (th.match(/Kayla/g) || []).length);
  /* Links look like links, and a reply that signs off itself gets no second sign-off (Dean, 29 Oct 2026). */
  var lk = helpReplyHtml(T(1002), 'On the TV, open venueplay.com.au/tv?royal-hotel. Or https://example.com/a?b=1&c=2, or email jo@example.com.\n<b>not markup</b> www.x.com.\n\nCheers,', 'support@venueplay.com.au', 'Dean');
  check('a web address or email address in a reply is a pink underlined link; what was typed stays the words; nothing typed becomes markup', lk.indexOf('<a href="https://venueplay.com.au/tv?royal-hotel" class="hd-a" style="color:#C70F69;text-decoration:underline">venueplay.com.au/tv?royal-hotel</a>.') !== -1
    && lk.indexOf('<a href="https://example.com/a?b=1&amp;c=2" class="hd-a"') !== -1 && lk.indexOf('>https://example.com/a?b=1&amp;c=2</a>,') !== -1
    && lk.indexOf('<a href="mailto:jo@example.com" class="hd-a"') !== -1 && lk.indexOf('&lt;b&gt;not markup&lt;/b&gt;') !== -1 && lk.indexOf('<a href="https://www.x.com" class="hd-a"') !== -1
    && helpPlainFromHtml(lk).indexOf('On the TV, open venueplay.com.au/tv?royal-hotel. Or https://example.com/a?b=1&c=2, or email jo@example.com.\n<b>not markup</b> www.x.com.') === 0, helpPlainFromHtml(lk).slice(0, 200));
  check('a reply ending "Cheers," gets no "Kind regards," under it; one that does not sign off gets it', lk.indexOf('Kind regards,') === -1 && /Cheers,\n\nDean\nvenueplay\n/.test(helpPlainFromHtml(lk)) && m.text.indexOf('Kind regards,') !== -1);
  /* ONE NAME UNDER AN EMAIL (Dean, 26 Nov 2026: "Harry or the venueplay team, there's no both"; the Three Monkeys reply signed "the"). */
  print('ONE SIGNER: A TEAM NAME STAYS WHOLE, A PERSON IS FIRST NAME ONLY, AND A BODY THAT SIGNS OFF ITSELF GETS NO SIGNER LINE');
  var ONE = function (body, signer, thread) { var h = helpReplyHtml(T(1002), body, 'hello@venueplay.com.au', helpSigner(ENV, signer), thread || []); return { html: h, text: helpPlainFromHtml(h) }; };
  var CNT = function (text, needle) { return text.split(needle).length - 1; };
  var SO_HEAD = 'Hi Josh,\n\nThanks for getting in touch about the Friday night trivia.\n\n';
  check('helpSigner: a team name stays whole ("the venueplay team" no longer shows as "the"), however it was typed', helpSigner(ENV, 'the venueplay team') === 'the venueplay team' && helpSigner(ENV, 'The venueplay team') === 'The venueplay team' && helpSigner(ENV, '  the   venueplay  team ') === 'the venueplay team' && helpSigner(ENV, 'venueplay support team') === 'venueplay support team', [helpSigner(ENV, 'the venueplay team'), helpSigner(ENV, 'The venueplay team')]);
  check('helpSigner: a person is still first name only (Harry Finch, a hyphenated "Anne-Marie Lee", an accented "jose garcia"), and the word team alone is not a team name', helpSigner(ENV, 'Harry Finch') === 'Harry' && helpSigner(ENV, 'Anne-Marie Lee') === 'Anne-Marie' && helpSigner(ENV, '\u00c9lise Martin') === '\u00c9lise' && helpSigner(ENV, 'team') === 'Team', [helpSigner(ENV, 'Harry Finch'), helpSigner(ENV, 'Anne-Marie Lee'), helpSigner(ENV, '\u00c9lise Martin'), helpSigner(ENV, 'team')]);
  check('helpSigner: "Mr Smith" signs "Mr" as it always did (only our own staff sign, none is a Mr); an empty or unusable label falls back to the TEAM, never Dean (INBOX 1058); a long team-looking line is not a name', helpSigner(ENV, 'Mr Smith') === 'Mr' && helpSigner(ENV, '') === 'The venueplay team' && helpSigner(ENV, 'a b c d e f team') === 'A', [helpSigner(ENV, 'Mr Smith'), helpSigner(ENV, 'a b c d e f team')]);
  var j1 = ONE(SO_HEAD + 'Cheers,\nthe venueplay team\n', 'Harry Finch');
  check('JOSH SHAPE ("Cheers," then "the venueplay team", signer Harry Finch): one name, the body\'s: no Harry, no second "Kind regards,", the team name once', CNT(j1.text, 'the venueplay team') === 1 && CNT(j1.text, 'Harry') === 0 && CNT(j1.text, 'Kind regards,') === 0 && j1.html.indexOf('<strong class="hd-ink"') === -1, j1.text.slice(-700));
  check('the same on one line "Cheers, the venueplay team", and under "Thanks," and "Regards,"', [SO_HEAD + 'Cheers, the venueplay team', SO_HEAD + 'Thanks,\nthe venueplay team', SO_HEAD + 'Regards,\n\nthe venueplay team', SO_HEAD + 'Kind regards, The venueplay team'].every(function (b) { var r = ONE(b, 'Harry Finch'); return CNT(r.text, 'Harry') === 0 && CNT(r.text, 'Kind regards,') === (/^Kind regards/m.test(b.split('\n').pop()) ? 1 : 0) && /enueplay team/.test(r.text); }));
  var j2 = ONE(SO_HEAD + 'Regards, Harry Finch', 'the venueplay team');
  check('a person in the body ("Regards, Harry Finch") and a team signer: still one name, the body\'s, no team line under it', CNT(j2.text, 'Harry Finch') === 1 && CNT(j2.text, 'the venueplay team') === 0 && CNT(j2.text, 'Kind regards,') === 0, j2.text.slice(-600));
  var j3 = ONE(SO_HEAD + 'Cheers,\nHarry', 'Harry Finch'), j4 = ONE(SO_HEAD + 'Cheers,\nAnne-Marie', 'Anne-Marie Lee');
  check('"Cheers," then a first name, and a hyphenated first name: signed once, nothing added', CNT(j3.text, 'Harry') === 1 && CNT(j4.text, 'Anne-Marie') === 1 && j3.html.indexOf('<strong class="hd-ink"') === -1 && j4.html.indexOf('<strong class="hd-ink"') === -1, [j3.text.slice(-300), j4.text.slice(-300)]);
  var j5 = ONE(SO_HEAD + 'Cheers,\nthe venueplay team  \n\n\n  \n', 'Harry Finch'), j6 = ONE(SO_HEAD + 'CHEERS,\nTHE VENUEPLAY TEAM', 'Harry Finch'), j7 = ONE(SO_HEAD + 'cheers,\r\nthe venueplay team\r\n', 'Harry Finch');
  check('trailing spaces and blank lines, capitals, lower case "cheers," and Windows line ends do not change it: one name, no signer line', [j5, j6, j7].every(function (r) { return CNT(r.text, 'Harry') === 0 && CNT(r.text, 'Kind regards,') === 0 && r.html.indexOf('<strong class="hd-ink"') === -1; }), [j5.text.slice(-250), j6.text.slice(-250)]);
  var n1 = ONE(SO_HEAD + 'Let me know how Friday goes.', 'Harry Finch'), n2 = ONE(SO_HEAD + 'Let me know how Friday goes.', 'the venueplay team');
  check('a reply that does NOT sign off gets "Kind regards," and the ONE signer: Harry (first name) or the whole team name', CNT(n1.text, 'Kind regards,') === 1 && CNT(n1.text, 'Harry') === 1 && CNT(n1.text, 'Finch') === 0 && CNT(n2.text, 'Kind regards,') === 1 && CNT(n2.text, 'the venueplay team') === 1 && /\nKind regards,\n\nthe venueplay team\nvenueplay\n/.test(n2.text), [n1.text.slice(-400), n2.text.slice(-400)]);
  var s1 = ONE(SO_HEAD + 'Cheers,', 'Harry Finch'), s2 = ONE(SO_HEAD + 'Cheers,', 'the venueplay team');
  check('a body ending only "Cheers," (no name): no "Kind regards,", the ONE signer added under it, first name or whole team', /Cheers,\n\nHarry\nvenueplay\n/.test(s1.text) && /Cheers,\n\nthe venueplay team\nvenueplay\n/.test(s2.text) && CNT(s1.text, 'Kind regards,') === 0, [s1.text.slice(-300), s2.text.slice(-300)]);
  var q1 = ONE(SO_HEAD + 'Let me know how Friday goes.', 'Harry Finch', [{ who: 'Josh Anderson', at: '2026-11-25T01:00:00Z', body: 'Thanks!\n\nCheers,\nthe venueplay team' }]);
  check('a quoted earlier thread that ends on a sign-off does not count: only the end of the reply the agent wrote is looked at', CNT(q1.text, 'Kind regards,') === 1 && /\nKind regards,\n\nHarry\nvenueplay\n/.test(q1.text), q1.text.slice(0, 700));
  var q2 = ONE(SO_HEAD + 'Cheers,\nthe venueplay team', 'Harry Finch', [{ who: 'Josh Anderson', at: '2026-11-25T01:00:00Z', body: 'Thanks, the Friday trivia sounds good.' }]);
  check('a signed-off reply with a thread under it: still no signer line, and the thread is kept', CNT(q2.text, 'Harry') === 0 && q2.text.indexOf('Josh Anderson wrote:') !== -1, q2.text.slice(-500));
  var f1 = ONE(SO_HEAD + 'Thanks,\nSee you Friday', 'Harry Finch'), f2 = ONE(SO_HEAD + 'Thanks, we will see you on Friday night', 'Harry Finch'), f3 = ONE(SO_HEAD + 'Thanks,\nsee you soon.', 'Harry Finch');
  check('a sentence after "Thanks," is NOT taken for a name: those replies still get the signer line', [f1, f2, f3].every(function (r) { return CNT(r.text, 'Harry') === 1; }), [f1.text.slice(-250), f2.text.slice(-250)]);
  var e1 = ONE(SO_HEAD + 'Cheers,\nthe venueplay team', ''), e2 = ONE(SO_HEAD + 'Done.', '');
  check('an empty signer: a signed-off body adds nothing, an unsigned one is signed "The venueplay team", never Dean (INBOX 1058, 3 Dec 2026)', CNT(e1.text, 'Dean') === 0 && CNT(e2.text, 'Dean') === 0 && CNT(e1.text, 'The venueplay team') === 0 && CNT(e2.text, 'The venueplay team') === 1, [e1.text.slice(-200), e2.text.slice(-200)]);
  check('the signed-off reply keeps the logo block, the brand, E and W, the small print and the ticket line; only the name line is gone', j1.html.indexOf('email-signature-venueplay.gif') !== -1 && /\nvenueplay\n\nP 07 5228 3667, Monday to Friday, 9am to 5pm \(Brisbane time\)\nE hello@venueplay\.com\.au\nW venueplay\.com\.au\n/.test(j1.text.replace(/\n\n/g, '\n\n')) && j1.html.indexOf('CONFIDENTIAL EMAIL') !== -1 && j1.text.indexOf('Ticket 1002') !== -1, j1.text.slice(-900));
  var ackT = helpPlainFromHtml(helpAckHtml({ brand: 'venueplay', category: 'general', contact_name: 'Sam', ticket_no: 7 }));
  /* REVIEW FIXES (26 Nov 2026): wider sign-offs, a name then a title line, a P.S., two sign-offs, a real name test, the name SHOWN. */
  var TWO = function (body, signer) { var r = ONE(body, signer || 'Harry Finch'); return { kr: CNT(r.text, 'Kind regards,'), harry: CNT(r.text, 'Harry'), html: r.html, text: r.text }; };
  check('THE AUTOPILOT\'S OWN PAST SHAPE "Cheers," / "Harry Finch" / "venueplay" (and a website line under it, or "Harry | venueplay"): one name, no Kind regards, no extra Harry line', [SO_HEAD + 'Cheers,\nHarry Finch\nvenueplay', SO_HEAD + 'Cheers,\nHarry Finch\nvenueplay\nvenueplay.com.au', SO_HEAD + 'Regards,\nHarry | venueplay'].every(function (b) { var r = TWO(b); return r.kr === 0 && r.html.indexOf('<strong class="hd-ink"') === -1 && r.harry === 1; }), TWO(SO_HEAD + 'Cheers,\nHarry Finch\nvenueplay').text.slice(-500));
  check('everyday sign-offs with a name under them: "Ta,", "Sincerely,", "Cheers!", "Cheers" with no comma, "Best,": no second name, no Kind regards', ['Ta,\nHarry', 'Sincerely,\nHarry', 'Cheers!\nHarry', 'Cheers\nHarry', 'Best,\nthe venueplay team', 'Cheers! the venueplay team'].every(function (b) { var r = TWO(SO_HEAD + b); return r.kr === 0 && r.html.indexOf('<strong class="hd-ink"') === -1 && r.harry <= 1; }));
  check('a P.S. after the name does not hide the sign-off: still one name', ['Cheers,\nHarry\n\nP.S. Bring a pen on Friday.', 'Cheers,\nthe venueplay team\nP.S. The code is on the sign.'].every(function (b) { var r = TWO(SO_HEAD + b); return r.kr === 0 && r.html.indexOf('<strong class="hd-ink"') === -1; }));
  check('a bare sign-off then a P.S.: no Kind regards, the ONE signer is added', (function () { var r = TWO(SO_HEAD + 'Cheers,\n\nP.S. Bring a pen.'); return r.kr === 0 && r.harry === 1; })());
  check('two sign-offs, one name: "Thanks," then "Talk soon" / "see you then" gets no Kind regards, the signer is still added once', ['Thanks,\nTalk soon', 'Thanks,\nsee you then'].every(function (b) { var r = TWO(SO_HEAD + b); return r.kr === 0 && r.harry === 1; }));
  check('a closing line in Title Case is not a name: "Hope That Helps" and "Friday Night Trivia" still get the signer line', ['Thanks,\nHope That Helps', 'Thanks,\nFriday Night Trivia'].every(function (b) { return TWO(SO_HEAD + b).harry === 1; }));
  check('a lowercase closing phrase under "Thanks," is not a name either: "send it over", "bring Mick along" still get the signer line', ['Thanks,\nsend it over', 'Thanks,\nbring Mick along'].every(function (b) { return TWO(SO_HEAD + b).harry === 1; }));
  check('a lone "Cheers" / "Regards" line (no comma) is a sign-off: no Kind regards, the signer is added; "Talk soon" and "Thanks again" alone are not sign-offs', TWO(SO_HEAD + 'Cheers').kr === 0 && TWO(SO_HEAD + 'Cheers').harry === 1 && TWO(SO_HEAD + 'Talk soon').kr === 1 && TWO(SO_HEAD + 'Thanks again').kr === 1);
  check('the body\'s own sign-off in the MIDDLE of the reply (more than a name and two title lines under it) does not count', TWO(SO_HEAD + 'Cheers,\nHarry\nvenueplay\nvenueplay.com.au\n07 5228 3667\nBring a pen').kr === 1);
  check('a team signer keeps venueplay in lower case: "The VenuePlay Team" signs "The venueplay Team" (only the brand word is lowered), a lone "VenuePlay" signs "venueplay"', helpSigner(ENV, 'The VenuePlay Team') === 'The venueplay Team' && helpSigner(ENV, 'VenuePlay') === 'venueplay', [helpSigner(ENV, 'The VenuePlay Team'), helpSigner(ENV, 'VenuePlay')]);
  check('helpShownSigner: the name the email shows (the body\'s team name, the body\'s first name), else the signer', helpShownSigner(SO_HEAD + 'Cheers,\nthe venueplay team', 'Harry') === 'the venueplay team' && helpShownSigner(SO_HEAD + 'Cheers,\nHarry Finch\nvenueplay', 'Dean') === 'Harry' && helpShownSigner(SO_HEAD + 'Cheers,', 'Harry') === 'Harry' && helpShownSigner(SO_HEAD + 'Done.', 'Harry') === 'Harry');
  check('the acknowledgement is unchanged: "Kind regards," and "The venueplay team" once', CNT(ackT, 'Kind regards,') === 1 && CNT(ackT, 'The venueplay team') === 1, ackT.slice(-500));
  check('every link in the signature and the acknowledgement is pink and underlined, none plain', (m.html.match(/<a\b[^>]*>/g) || []).every(function (a) { return a.indexOf('class="hd-a" style="color:#C70F69;text-decoration:underline"') !== -1; }) && (acks[0].html.match(/<a\b[^>]*>/g) || []).every(function (a) { return a.indexOf('text-decoration:underline') !== -1; }), m.html.match(/<a\b[^>]*>/g));
  check('the reply is a whole document in the VenuePlay card, ending on the ticket line and "venueplay \u00b7 ABN", with no Gflam', m && /^<!doctype html>/i.test(m.html) && brandFoot(m.html, false) && /Ticket 1002 \(ref [A-Z0-9-]+\)\. To add anything, just reply to this email\.\nvenueplay - ABN 35 679 383 049\.\n$/.test(m.text), m && m.text);
  check('it carries the ABN and a way to reach us', m && /ABN 35 679 383 049/.test(m.html) && /accounts@venueplay\.com\.au/.test(m.html));
  check('the reply is recorded on the ticket, which now waits on them', notesOf(T(1002)).some(function (n) { return n.kind === 'reply' && /Refunded/.test(n.body); }) && T(1002).status === 'waiting');
  sent.length = 0;
  await call(helpAdminReply, ADMIN, { id: T(1001).id, body: 'Fixed.', send_anyway: true });
  check('a support reply goes from venueplay support', sent[0] && sent[0].from === 'venueplay Support <support@send.venueplay.com.au>' && sent[0].reply_to === 'support@venueplay.com.au');
  sent.length = 0;
  await call(helpAdminReply, ADMIN, { id: T(1003).id, body: 'Try the code again.', send_anyway: true });
  check('a PartyPlay reply goes from PartyPlay support, in PartyPlay branding', sent[0] && sent[0].from === 'PartyPlay Support <support@send.partyplay.com.au>' && sent[0].reply_to === 'support@partyplay.com.au' && /PartyPlay/.test(sent[0].html) && !/VenuePlay/.test(sent[0].html), sent[0] && sent[0].from);
  await call(helpAdminUpdate, ADMIN, { id: T(1003).id, category: 'sales' }); sent.length = 0;
  await call(helpAdminReply, ADMIN, { id: T(1003).id, body: 'Here is the pricing.', send_anyway: true });
  check('a sales or general reply goes from hello@', sent[0] && sent[0].from === 'PartyPlay <hello@send.partyplay.com.au>' && sent[0].reply_to === 'hello@partyplay.com.au', sent[0] && sent[0].from);
  var resendDown = globalThis.fetch; var nNotes = DB.vp_help_ticket_notes.length;
  globalThis.fetch = function (u, o) { if (/resend/.test(String(u))) return Promise.resolve({ ok: false, status: 500 }); return resendDown(u, o); };
  var fail = await call(helpAdminReply, ADMIN, { id: T(1002).id, body: 'Will not arrive', send_anyway: true });
  globalThis.fetch = resendDown;
  check('if the email does not send, HQ is told and nothing is recorded as sent', fail.status === 502 && DB.vp_help_ticket_notes.length === nNotes, fail);

  /* ONE REPLY A DAY, NO SLUG OR .dev LINKS (Dean, 9 Nov 2026: Lunatic Hotel had the acknowledgement, then three
     replies in 76 minutes, one with venueplay.com.au/tv?venue=lunatic-hotel). */
  print('HQ: ONE REPLY PER CUSTOMER A DAY, AND NO LINK A CUSTOMER MUST NEVER GET');
  var lt9 = await helpInsertTicket(ENV, { brand: 'venueplay', category: 'venue_support', channel: 'venue_form', title: 'Our venue name is wrong', message: 'It says Lunatic Hotel & Motel', contact_name: 'Nicole', contact_email: 'nicole@lunatic.example' });
  var lt9b = await helpInsertTicket(ENV, { brand: 'venueplay', category: 'venue_support', channel: 'venue_form', title: 'Slides', message: 'Can you add our nights', contact_name: 'Nicole', contact_email: 'Nicole@Lunatic.example' });
  sent.length = 0;
  var g1 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Hi Nicole, all done.' });
  check('the first reply of the day goes', g1.status === 200 && sent.length === 1, g1);
  /* The fake database stamps rows with the machine's clock and this suite moves Date.now on 3 hours a scenario,
     so the reply is put at "a minute ago" on the suite's clock, which is what the live database would say. */
  notesOf(lt9).forEach(function (n) { if (n.kind === 'reply') n.created_at = new Date(Date.now() - 60000).toISOString(); });
  sent.length = 0; var nN9 = DB.vp_help_ticket_notes.length;
  var g2 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Hi Nicole, one more thing.' });
  check('a second reply to the same person within 12 hours is HELD: 409, nothing sent, nothing written, and HQ is told when the last one went', g2.status === 409 && g2.body.already_replied === true && sent.length === 0 && DB.vp_help_ticket_notes.length === nN9 && !!g2.body.last_at && /Send this one anyway\?/.test(g2.body.error), g2);
  var g3 = await call(helpAdminReply, ADMIN, { id: lt9b.id, body: 'Hi Nicole, your slides are in.' });
  check('...on ANY of their tickets, whatever case the address is in', g3.status === 409 && g3.body.already_replied === true && sent.length === 0, g3);
  var g4 = await call(helpAdminReply, ADMIN, { id: lt9b.id, body: 'Hi Nicole, your slides are in.', send_anyway: true });
  check('"Send anyway" sends it, and the note on the ticket says it was sent anyway', g4.status === 200 && sent.length === 1 && notesOf(lt9b).some(function (n) { return n.kind === 'reply' && /sent anyway after a recent reply/.test(n.author); }), g4);
  DB.vp_help_ticket_notes.forEach(function (n) { if (n.ticket_id === lt9.id || n.ticket_id === lt9b.id) n.created_at = new Date(Date.now() - 13 * 3600000).toISOString(); });
  sent.length = 0;
  var g5 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Hi Nicole, a new day.' });
  check('13 hours on, the next reply goes without asking', g5.status === 200 && sent.length === 1, g5);
  check('the hold reads replies only: their own emails in and our internal notes do not count', (await helpLastReplyTo(ENV, 'nobody-replied@x.example', Date.now())) === 0);
  var sbDown = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/vp_help_ticket_notes\?ticket_id=in/.test(String(u))) return Promise.resolve({ ok: false, status: 503, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } }); return sbDown(u, o); };
  sent.length = 0;
  var g6 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Hi Nicole.' });
  globalThis.fetch = sbDown;
  check('if the last reply cannot be looked up, it asks rather than sending blind', g6.status === 409 && g6.body.already_replied === true && sent.length === 0, g6);
  sent.length = 0;
  var g7 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Your TV: venueplay.com.au/tv?venue=lunatic-hotel', send_anyway: true });
  check('a /tv?venue= link is refused, even with send anyway, and says use /tv and their code', g7.status === 400 && g7.body.bad_link === true && /venueplay\.com\.au\/tv and their venue code/.test(g7.body.error) && sent.length === 0, g7);
  var g8 = await call(helpAdminReply, ADMIN, { id: lt9.id, body: 'Cancel here: https://venueplay-api.dean-tindale.workers.dev/prospect/cancel', send_anyway: true });
  check('a workers.dev link is refused too', g8.status === 400 && g8.body.bad_link === true && sent.length === 0, g8);
  check('plain venueplay.com.au/tv with a code is fine', helpReplyBadLink('Open venueplay.com.au/tv and type 4821') === '' && helpReplyBadLink('https://venueplay.com.au/tv/?venue=x') !== '');

  /* A ROBOT IS NEVER THANKED (9 Nov 2026 audit: 5 acknowledgements bounced, Instantly's alerts and a donotreply_ address). */
  print('THE ACKNOWLEDGEMENT NEVER GOES TO A ROBOT');
  sent.length = 0;
  var robots = ['notifications@nt1.instantly.ai', 'donotreply_ushello@secure.net', 'no-reply@x.example', 'noreply.billing@x.example', 'bounces+123@x.example'];
  for (var ri = 0; ri < robots.length; ri++) {
    var rt = await helpInsertTicket(ENV, { brand: 'venueplay', category: 'general', channel: 'email', title: 'Auto', message: 'x', contact_email: robots[ri] });
    check('no acknowledgement to ' + robots[ri], (await helpAcknowledge(ENV, rt)) === false && sent.length === 0, sent.map(function (m) { return m.to; }));
  }
  var person = await helpInsertTicket(ENV, { brand: 'venueplay', category: 'general', channel: 'email', title: 'Hello', message: 'x', contact_name: 'Rey', contact_email: 'reynolds@pub.example' });
  check('a person whose name merely contains the letters (reynolds@) is still thanked', (await helpAcknowledge(ENV, person)) === true && sent.length === 1);

  print('HQ: LOGGING A PHONE CALL');
  sent.length = 0; pushes.length = 0;
  var lc = await call(helpAdminLogCall, ADMIN, { brand: 'venueplay', category: 'sales', subject: 'Club in Toowoomba asked about price', message: 'Ring back Tues', contact_name: 'Kim', contact_phone: '0400 222 333', status: 'open' });
  check('a call becomes a phone ticket with the kind HQ picked', lc.status === 200 && lc.body.ticket.channel === 'phone' && lc.body.ticket.category === 'sales' && lc.body.ticket.status === 'open');
  check('a logged call does not alert staff (the person logging it is the alert)', sent.length === 0 && pushes.length === 0);
  var lc2 = await call(helpAdminLogCall, ADMIN, { brand: 'partyplay', category: 'general', subject: 'Sorted on the call', status: 'closed' });
  check('a call sorted there and then is logged closed', lc2.body.ticket.status === 'closed' && !!lc2.body.ticket.closed_at && lc2.body.ticket.brand === 'partyplay');
  check('a call with no kind is refused', (await call(helpAdminLogCall, ADMIN, { brand: 'venueplay', subject: 'x' })).status === 400);

  print('THE REPORT MATCHES THE ROWS');
  world();
  function row(no, brand, cat, ch, st, venue, created, closed) { DB.vp_help_tickets.push({ id: U(500 + no), ticket_no: no, brand: brand, category: cat, channel: ch, status: st, priority: 'normal', venue_id: venue, created_at: created, closed_at: closed, subject: 's' + no }); }
  row(1, 'venueplay', 'sales', 'phone', 'closed', null, '2026-10-01T00:00:00Z', '2026-10-01T02:00:00Z');        // 2h
  row(2, 'venueplay', 'venue_support', 'venue_form', 'closed', VA, '2026-10-02T00:00:00Z', '2026-10-02T10:00:00Z'); // 10h
  row(3, 'venueplay', 'patron_support', 'patron_form', 'open', VA, '2026-10-03T00:00:00Z', null);
  row(4, 'partyplay', 'patron_support', 'patron_form', 'new', null, '2026-10-04T00:00:00Z', null);
  row(5, 'venueplay', 'accounts', 'email', 'waiting', VB, '2026-10-05T00:00:00Z', null);
  row(6, 'partyplay', 'sales', 'web_form', 'closed', null, '2026-10-06T00:00:00Z', '2026-10-06T06:00:00Z');       // 6h
  row(7, 'venueplay', 'venue_support', 'venue_form', 'closed', VA, '2026-09-20T00:00:00Z', '2026-09-30T00:00:00Z'); // outside the range
  var rep = await call(helpAdminReport, ADMIN, { from: '2026-10-01', to: '2026-10-31' });
  var R = rep.body.report;
  // The expected numbers are worked out here from the same rows, independently of helpReport.
  var inRange = DB.vp_help_tickets.filter(function (x) { return x.created_at >= '2026-09-30T14:00:00Z' && x.created_at <= '2026-10-31T13:59:59.999Z'; });
  function tally(k) { var o = {}; inRange.forEach(function (x) { o[x[k]] = (o[x[k]] || 0) + 1; }); return JSON.stringify(o, Object.keys(o).sort()); }
  function same(o) { return JSON.stringify(o, Object.keys(o).sort()); }
  check('the report counts only tickets created in the range', rep.status === 200 && R.total === inRange.length && R.total === 6, R && R.total);
  check('by brand matches the rows', same(R.by_brand) === tally('brand'), R.by_brand);
  check('by category matches the rows', same(R.by_category) === tally('category'), R.by_category);
  check('by channel matches the rows', same(R.by_channel) === tally('channel'), R.by_channel);
  check('by status matches the rows', same(R.by_status) === tally('status'), R.by_status);
  check('average time to close is (2 + 10 + 6) / 3 = 6 hours', R.closed === 3 && R.avg_hours_to_close === 6, [R.closed, R.avg_hours_to_close]);
  check('longest to close is 10 hours, ticket 2', R.longest_hours_to_close === 10 && R.longest_ticket_no === 2, [R.longest_hours_to_close, R.longest_ticket_no]);
  check('top venues: the Royal twice, the Anchor once', JSON.stringify(R.top_venues.map(function (v) { return [v.name, v.count]; })) === '[["The Royal Hotel",2],["The Anchor",1]]', R.top_venues);
  check('the CSV rows are the same six tickets, with their brand', rep.body.rows.length === 6 && rep.body.rows.every(function (x) { return x.brand; }));
  var ppOnly = await call(helpAdminReport, ADMIN, { from: '2026-10-01', to: '2026-10-31', brand: 'partyplay' });
  check('the report can be split to one brand', ppOnly.body.report.total === 2 && ppOnly.body.report.by_brand.partyplay === 2);
  check('a report needs both dates', (await call(helpAdminReport, ADMIN, { from: '2026-10-01' })).status === 400);
  var many = []; for (i = 0; i < 1203; i++) many.push({ id: U(9000 + i), ticket_no: 5000 + i, brand: 'venueplay', category: 'general', channel: 'email', status: 'new', priority: 'normal', created_at: '2026-11-0' + (1 + i % 5) + 'T00:00:00Z' });
  DB.vp_help_tickets = DB.vp_help_tickets.concat(many);
  check('a month with more than 1,000 tickets is counted in full, not the first thousand', (await call(helpAdminReport, ADMIN, { from: '2026-11-01', to: '2026-11-30' })).body.report.total === 1203);

  print('EMAIL IN');
  world();
  function mail(o) { return [ 'From: ' + (o.from || '"Jo Bloggs" <jo@example.com>'), 'To: ' + (o.to || 'support@venueplay.com.au'),
      'Subject: ' + (o.subject || 'Help with the TV'), 'Message-ID: ' + (o.mid || '<m1@example.com>') ].concat(o.headers || []).concat(['Content-Type: text/plain; charset=utf-8', '', o.body || 'The TV is blank.']).join('\r\n'); }
  async function inbound(to, raw) { return await helpInboundEmail({ to: to, from: 'bounce@srs.migadu.com', raw: raw }, ENV); }
  var e1 = await inbound('support@help.venueplay.com.au', mail({}));
  t = DB.vp_help_tickets[0];
  check('support@ makes a venueplay venue-support ticket from the email', e1.action === 'ticket' && t.brand === 'venueplay' && t.category === 'venue_support' && t.channel === 'email' && t.source_address === 'support@venueplay.com.au', t);
  check('the sender comes from the From header, not the forwarded envelope', t.contact_email === 'jo@example.com' && t.contact_name === 'Jo Bloggs', t);
  check('the same email delivered twice is one ticket (Message-ID)', (await inbound('support@help.venueplay.com.au', mail({}))).action === 'duplicate' && DB.vp_help_tickets.length === 1);
  check('accounts@ is accounts', (await inbound('accounts@help.venueplay.com.au', mail({ mid: '<m2@x>' }))).action === 'ticket' && DB.vp_help_tickets[1].category === 'accounts');
  check('sales@ is sales and hello@ is general', (await inbound('sales@help.venueplay.com.au', mail({ mid: '<m3@x>' }))) && DB.vp_help_tickets[2].category === 'sales' &&
        (await inbound('hello@help.venueplay.com.au', mail({ mid: '<m4@x>', to: 'hello@venueplay.com.au' }))) && DB.vp_help_tickets[3].category === 'general');   // To: hello@ (2 Nov 2026: the hello@ feed reads the original To)
  /* (14 Nov 2026: these three carry To: hello@partyplay.com.au, as the real mail does; since the hello@ feed reads the
     team address from To/Cc (help alerts by team), a To left at the support@venueplay default would route them there.) */
  /* 3 Nov 2026: Instantly's "positive reply" alert to hello@partyplay was partyplay / general, so a
     phone set to urgent-and-sales never buzzed. It is a sales lead, and Instantly is not thanked. */
  var ackBefore = sent.length, nBefore = DB.vp_help_tickets.length;
  await inbound('hello@help.partyplay.com.au', mail({ to: 'hello@partyplay.com.au', mid: '<inst1@x>', from: 'Instantly <notifications@nt1.instantly.ai>',
    subject: 'drinks@pausebar.com.au may have sent a positive reply', body: 'Hi Dean,\r\n\r\nIt looks like you have a sales opportunity in the Unibox, go check it out!\r\n\r\nFrom: drinks@pausebar.com.au' }));
  var inst = DB.vp_help_tickets[nBefore];
  check('an Instantly positive-reply alert is a SALES ticket, so an urgent-and-sales phone buzzes', inst && inst.category === 'sales', inst && inst.category);
  check('and it is filed as VENUEPLAY, though it reached hello@partyplay (the cold campaigns are venueplay\'s)', inst && inst.brand === 'venueplay', inst && inst.brand);
  check('the HQ card still says the true inbox it was sent to', inst && inst.source_address === 'hello@partyplay.com.au', inst && inst.source_address);
  check('and no acknowledgement is mailed back to Instantly', !sent.slice(ackBefore).some(function (m) { return /instantly\.ai/.test(m.to.join()); }), sent.slice(ackBefore).map(function (m) { return m.to.join(); }));
  await inbound('hello@help.partyplay.com.au', mail({ to: 'hello@partyplay.com.au', mid: '<inst2@x>', from: 'Fake <notifications@instantly.ai.evil.example>', subject: 'x may have sent a positive reply' }));
  check('the same words from anyone else stay general', DB.vp_help_tickets[nBefore + 1].category === 'general', DB.vp_help_tickets[nBefore + 1].category);
  check('and stay partyplay', DB.vp_help_tickets[nBefore + 1].brand === 'partyplay', DB.vp_help_tickets[nBefore + 1].brand);
  await inbound('hello@help.partyplay.com.au', mail({ to: 'hello@partyplay.com.au', mid: '<pp-hello@x>', from: 'Kim <kim@example.com.au>', subject: 'Party for 30 on Saturday' }));
  check('an ordinary email to hello@partyplay stays a PARTYPLAY general ticket', DB.vp_help_tickets[nBefore + 2].brand === 'partyplay' && DB.vp_help_tickets[nBefore + 2].category === 'general', DB.vp_help_tickets[nBefore + 2]);
  DB.vp_help_tickets.splice(nBefore, 3);
  await inbound('support@help.partyplay.com.au', mail({ mid: '<m5@x>' }));
  check('a PartyPlay address makes a PartyPlay ticket', DB.vp_help_tickets[4].brand === 'partyplay' && DB.vp_help_tickets[4].source_address === 'support@partyplay.com.au', DB.vp_help_tickets[4]);
  await inbound('support@help.venueplay.com.au', mail({ mid: '<m6@x>', from: 'Sam <Owner@RoyalHotel.com.au>' }));
  check('a venue owner writing from their account email is matched to their venue', DB.vp_help_tickets[5].venue_id === VA, DB.vp_help_tickets[5].venue_id);
  // Threading.
  var first = DB.vp_help_tickets[0]; first.status = 'waiting';
  var bare = await inbound('support@help.venueplay.com.au', mail({ mid: '<r0@x>', subject: 'Re: Help with the TV [#' + first.ticket_no + ']' }));
  check('a reply quoting only the number, even from the right address, starts a new ticket: headers can be forged', bare.action === 'ticket' && notesOf(first).filter(function (x) { return x.kind === 'email_in'; }).length === 0, bare);
  var wrongTok = await inbound('support@help.venueplay.com.au', mail({ mid: '<r00@x>', subject: 'Re: [#' + first.ticket_no + '-AAAAAAAAAAAA]' }));
  check('a made-up secret starts a new ticket too', wrongTok.action === 'ticket' && notesOf(first).filter(function (x) { return x.kind === 'email_in'; }).length === 0, wrongTok);
  var re = await inbound('support@help.venueplay.com.au', mail({ mid: '<r1@x>', subject: 'Re: Help with the TV [#' + first.ticket_no + '-' + first.reply_token + ']',
    body: 'Still blank after a restart.\r\n\r\nOn Mon, 19 Oct 2026 at 10:02, venueplay Support <support@send.venueplay.com.au> wrote:\r\n> Try turning it off and on.' }));
  var n = notesOf(first).filter(function (x) { return x.kind === 'email_in'; })[0];
  check('a reply quoting the number and the secret goes onto that ticket as a note', re.action === 'note' && n && DB.vp_help_tickets.length === 8, re);
  check('a new ticket by email was acknowledged once; a reply onto a ticket is not acknowledged again', sent.filter(function (m) { return m.to.join() === 'jo@example.com' && m.subject.indexOf('Thanks, we\'ve got your message (ticket ' + first.ticket_no + ', ref ') === 0; }).length === 1, sent.filter(function (m) { return m.to.join() === 'jo@example.com'; }).map(function (m) { return m.subject; }));
  check('without the quoted history', n && n.body === 'Still blank after a restart.', n && n.body);
  check('and a ticket waiting on them is open again', first.status === 'open');
  var guess = await inbound('support@help.venueplay.com.au', mail({ mid: '<r2@x>', from: 'stranger@example.com', subject: 'Re: [#' + first.ticket_no + ']' }));
  check('a stranger quoting somebody else\'s number starts a new ticket, never writes on theirs', guess.action === 'ticket' && notesOf(first).filter(function (x) { return x.kind === 'email_in'; }).length === 1);
  var cross = await inbound('support@help.partyplay.com.au', mail({ mid: '<r3@x>', subject: 'Re: [#' + first.ticket_no + '-' + first.reply_token + ']' }));
  check('a VenuePlay ticket\'s secret quoted to a PartyPlay address does not thread across brands', cross.action === 'ticket');
  var fwd = await inbound('support@help.venueplay.com.au', mail({ mid: '<r4@x>', from: 'Jo Work <jo@work.example.com>', subject: 'Re: [#' + first.ticket_no + '-' + first.reply_token + ']', body: 'From my work address.' }));
  var fn = notesOf(first).filter(function (x) { return x.kind === 'email_in'; }).pop();
  check('the secret from another address is added, marked as not the ticket\'s address', fwd.action === 'note' && /not the address on this ticket/.test(fn.author), fn && fn.author);
  check('and its address waits for HQ: replies still go to the original', first.contact_email === 'jo@example.com' && first.contact_email_pending === 'jo@work.example.com', [first.contact_email, first.contact_email_pending]);
  var plusRe = await inbound('support+' + first.ticket_no + '-' + first.reply_token + '@help.venueplay.com.au', mail({ mid: '<r5@x>', subject: 'No tag in this subject', body: 'Via the plus address.' }));
  check('the secret in a plus-address works as well as in the subject', plusRe.action === 'note');
  /* THE NEW REFERENCE (28 Oct 2026): "(ticket 1001, ref K7QP-2XMA)" in place of "[#1001-secret]". */
  var ref = helpRef(first.reply_token);
  var nIn = function () { return notesOf(first).filter(function (x) { return x.kind === 'email_in'; }).length; };
  var before = nIn();
  var newRe = await inbound('support@help.venueplay.com.au', mail({ mid: '<n1@x>', subject: 'Re: Help with the TV (ticket ' + first.ticket_no + ', ref ' + ref + ')', body: 'Reply to the new subject.' }));
  check('a reply quoting the new "(ticket N, ref XXXX-XXXX)" subject goes onto that ticket', newRe.action === 'note' && newRe.ticket_no === first.ticket_no && nIn() === before + 1, newRe);
  var lowRe = await inbound('support@help.venueplay.com.au', mail({ mid: '<n2@x>', subject: 'RE: (ticket ' + first.ticket_no + ', ref ' + ref.toLowerCase().replace('-', '') + ')', body: 'Lower case, no hyphen.' }));
  check('the reference matches in any case, with or without its hyphen', lowRe.action === 'note' && nIn() === before + 2, lowRe);
  var bodyRe = await inbound('support@help.venueplay.com.au', mail({ mid: '<n3@x>', subject: 'I changed the subject', body: 'Body only.\r\n\r\n> Ticket ' + first.ticket_no + ' (ticket ' + first.ticket_no + ', ref ' + ref + ')' }));
  check('a reply whose subject was changed is still matched by the reference its quoted history carries', bodyRe.action === 'note' && nIn() === before + 3, bodyRe);
  var badRef = await inbound('support@help.venueplay.com.au', mail({ mid: '<n4@x>', subject: 'Re: (ticket ' + first.ticket_no + ', ref ' + (ref[0] === 'A' ? 'B' : 'A') + ref.slice(1) + ')' }));
  check('a wrong reference is refused: it starts a new ticket and writes nothing on this one', badRef.action === 'ticket' && nIn() === before + 3, badRef);
  var noRef = await inbound('support@help.venueplay.com.au', mail({ mid: '<n5@x>', subject: 'Re: (ticket ' + first.ticket_no + ')' }));
  check('the number with no reference is refused the same way', noRef.action === 'ticket' && nIn() === before + 3, noRef);
  var otherRef = await inbound('support@help.venueplay.com.au', mail({ mid: '<n6@x>', subject: 'Re: (ticket ' + first.ticket_no + ', ref ' + helpRef(DB.vp_help_tickets[1].reply_token) + ')' }));
  check('another ticket\'s reference with this ticket\'s number is refused', otherRef.action === 'ticket' && nIn() === before + 3 && helpRef(DB.vp_help_tickets[1].reply_token) !== ref, otherRef);
  var oldRe = await inbound('support@help.venueplay.com.au', mail({ mid: '<n7@x>', subject: 'Re: Help with the TV [#' + first.ticket_no + '-' + first.reply_token + ']', body: 'Old form, ticket opened before the change.' }));
  check('the old "[#N-secret]" subject on a ticket already open still threads', oldRe.action === 'note' && nIn() === before + 4, oldRe);
  var rt = await inbound('support@help.venueplay.com.au', mail({ mid: '<r6@x>', from: 'Real Person <real@example.com>', headers: ['Reply-To: elsewhere@evil.example'], subject: 'New question' }));
  var rtt = T(rt.ticket_no);
  check('a new email whose Reply-To differs from its From: the ticket answers the From, and holds the Reply-To for HQ', rtt.contact_email === 'real@example.com' && rtt.contact_email_pending === 'elsewhere@evil.example', [rtt.contact_email, rtt.contact_email_pending]);
  sent.length = 0;
  await call(helpAdminReply, ADMIN, { id: rtt.id, body: 'Hello', send_anyway: true });
  check('so an HQ reply goes to the From, never the unconfirmed Reply-To', sent.length === 1 && sent[0].to.join() === 'real@example.com', sent.map(function (x) { return x.to; }));
  check('a venue owner cannot confirm a new reply address', (await call(helpAdminContactConfirm, OWNER_A, { id: rtt.id, use: true })).status === 403 && rtt.contact_email === 'real@example.com');
  var cf = await call(helpAdminContactConfirm, ADMIN, { id: rtt.id, use: true });
  check('HQ confirming it moves replies there, and says who decided', cf.status === 200 && rtt.contact_email === 'elsewhere@evil.example' && !rtt.contact_email_pending && notesOf(rtt).some(function (x) { return /Replies now go to elsewhere@evil.example/.test(x.body) && x.author === 'Dean'; }), cf);
  var nT = DB.vp_help_tickets.length;
  check('our own alert coming back round through hello@ is ignored', (await inbound('hello@help.venueplay.com.au', mail({ mid: '<a1@x>', from: 'Help Desk <hello@send.venueplay.com.au>' }))).action === 'ignored');
  check('anything carrying X-VP-Help is ignored', (await inbound('hello@help.venueplay.com.au', mail({ mid: '<a2@x>', headers: ['X-VP-Help: alert'] }))).action === 'ignored');
  check('an out-of-office is ignored', (await inbound('support@help.venueplay.com.au', mail({ mid: '<a3@x>', headers: ['Auto-Submitted: auto-replied'] }))).action === 'ignored');
  check('a newsletter is ignored', (await inbound('hello@help.venueplay.com.au', mail({ mid: '<a4@x>', headers: ['List-Unsubscribe: <mailto:x@y>'] }))).action === 'ignored');
  check('a bounce is ignored', (await inbound('support@help.venueplay.com.au', mail({ mid: '<a5@x>', from: 'MAILER-DAEMON@mx.example.com' }))).action === 'ignored');
  check('and none of those made a ticket', DB.vp_help_tickets.length === nT);
  var mime = ['From: =?utf-8?B?Wm/DqyBCcm93bg==?= <zoe@example.com>', 'To: support@venueplay.com.au', 'Subject: =?utf-8?Q?Caf=C3=A9_night_help?=', 'Message-ID: <mime@x>',
    'Content-Type: multipart/alternative; boundary="b1"', '', '--b1', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
    'Caf=C3=A9 quiz tonight, the phones say =\r\nwaiting.', '--b1', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', 'PHA+aHRtbCB2ZXJzaW9uPC9wPg==', '--b1--', ''].join('\r\n');
  await inbound('support@help.venueplay.com.au', mime);
  t = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  check('a real-world MIME email reads properly: encoded subject and name, quoted-printable body', t.subject === 'Café night help' && t.contact_name === 'Zoë Brown' && t.message === 'Café quiz tonight, the phones say waiting.', [t.subject, t.contact_name, t.message]);
  var htmlOnly = ['From: a@example.com', 'Subject: html', 'Message-ID: <h@x>', 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', 'PHA+SGVsbG8gJmFtcDsgdGhhbmtzPC9wPjxzY3JpcHQ+YmFkKCk8L3NjcmlwdD4='].join('\r\n');
  await inbound('support@help.venueplay.com.au', htmlOnly);
  t = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  check('an HTML-only email is read as text, scripts removed', t.message === 'Hello & thanks', t.message);
  var broke = await helpInboundEmail({ to: 'support@help.venueplay.com.au', raw: null, from: 'x' }, ENV);
  check('an email that cannot be read at all never throws (Migadu still has it)', broke.action === 'failed' || broke.action === 'ignored', broke);

  print('PHONE ALERTS (Web Push)');
  world();
  var PENV = Object.assign({}, ENV, { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify({ d: 'd', x: 'x', y: 'y' }) });
  async function pcall(fn, user, body) { try { return await fn(req(user, body), PENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
  var EP_ALL = 'https://fcm.googleapis.com/fcm/send/all-device', EP_URG = 'https://web.push.apple.com/urgent-device';
  var s1 = await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: EP_ALL, filter: 'all', device_label: 'Dean iPhone' });
  var s2 = await pcall(helpAdminPushSubscribe, STAFF_ADMIN, { endpoint: EP_URG, filter: 'urgent_sales' });
  check('HQ staff can switch alerts on for a device, and get the device its own secret', s1.status === 200 && s1.body.token && s1.body.token.length >= 40 && s2.status === 200, s1);
  check('the secret is stored only as a hash', DB.vp_help_push_subs.length === 2 && DB.vp_help_push_subs.every(function (x) { return x.token_hash.length === 64 && x.token_hash !== s1.body.token; }));
  check('a push address that is not a real push service is refused', (await pcall(helpAdminPushSubscribe, ADMIN, { endpoint: 'https://evil.example/collect' })).status === 400);
  check('a venue owner cannot switch alerts on', (await pcall(helpAdminPushSubscribe, OWNER_A, { endpoint: EP_ALL })).status === 403);
  var ppat = await (async function () { try { return await helpPublicTicket(req(null, PATRON), PENV, J); } catch (e) { return { body: { error: String(e) } }; } })();
  check('a new patron ticket pushes to the all-tickets device', ppat.status === 200 && pushes.length === 1 && pushes[0].url === EP_ALL, pushes.map(function (p) { return p.url; }));
  check('and not to the urgent-and-sales device', pushes.every(function (p) { return p.url !== EP_URG; }));
  check('the push itself is EMPTY: no name, email, subject or message goes to Google or Apple', pushes[0] && pushes[0].body === '' && pushes[0].headers['Content-Length'] === '0');
  check('it is signed for the push service (VAPID) with the public key named', pushes[0] && /^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=BPub$/.test(pushes[0].headers.Authorization), pushes[0] && pushes[0].headers.Authorization);
  var jwtBody = pushes[0] && JSON.parse(decodeURIComponent(escape(helpB64(pushes[0].headers.Authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
  check('the VAPID token is for that push service and expires within a day', jwtBody && jwtBody.aud === 'https://fcm.googleapis.com' && jwtBody.exp - Date.now() / 1000 <= 86400, jwtBody);
  pushes.length = 0;
  await (async function () { await helpVenueTicket(req(OWNER_A, { venue_id: VA, subject: 'Down', message: 'All down', urgent: true }), PENV, J); })();
  check('an urgent ticket pushes to both devices, marked high urgency', pushes.length === 2 && pushes.every(function (p) { return p.headers.Urgency === 'high'; }), pushes.map(function (p) { return p.url; }));
  var peek = await pcall(helpPushPeek, null, { endpoint: EP_ALL, token: s1.body.token });
  check('the phone asks what woke it and is told brand, kind and number', peek.status === 200 && peek.body.ticket_no === 1002 && peek.body.brand === 'venueplay' && peek.body.category === 'venue_support' && peek.body.urgent === true, peek.body);
  check('and NOTHING personal: only count, number, brand, kind, label, urgency and which of its own alerts are dealt with', Object.keys(peek.body).sort().join() === 'brand,category,count,handled,label,ticket_no,urgent' && !/example|Down|All down|Royal|owner@/.test(JSON.stringify(peek.body)), peek.body);
  check('asking again with nothing new says nothing new', (await pcall(helpPushPeek, null, { endpoint: EP_ALL, token: s1.body.token })).body.count === 0);
  check('the wrong secret is refused', (await pcall(helpPushPeek, null, { endpoint: EP_ALL, token: (s1.body.token.charAt(0) === 'x' ? 'y' : 'x') + s1.body.token.slice(1) })).status === 403);
  check('another device\'s secret is refused', (await pcall(helpPushPeek, null, { endpoint: EP_URG, token: s1.body.token })).status === 403);

  print('STICKY ALERTS MOVE ON: THE PEEK SAYS WHICH ALERTS ON SCREEN ARE DEALT WITH (Dean, 3 Nov 2026)');
  async function peekShowing(showing) { return (await pcall(helpPushPeek, null, { endpoint: EP_URG, token: s2.body.token, showing: showing })).body; }
  var hp = await peekShowing([1002]);
  check('a ticket still new and nobody\'s is NOT dealt with: its alert stays up', Array.isArray(hp.handled) && hp.handled.length === 0, hp);
  await pcall(helpAdminGet, ADMIN, { ticket_no: 1002 });
  hp = await peekShowing([1002]);
  check('once HQ opens it (status past new), the phone is told its alert can go', hp.handled && hp.handled.join() === '1002', hp);
  var tA = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'assign-1', email: 'assign@example.com' }));
  var tANo = tA.body.ticket_no;
  hp = await peekShowing([tANo]);
  check('a new ticket nobody has touched stays up', hp.handled && hp.handled.length === 0, hp);
  await pcall(helpAdminUpdate, ADMIN, { id: T(tANo).id, assigned_to: 'Dean' });
  hp = await peekShowing([tANo]);
  check('assigning it (still new) also counts as dealt with', T(tANo).status === 'new' && hp.handled && hp.handled.join() === String(tANo), [T(tANo).status, hp]);
  hp = await peekShowing(['x', '1;drop', 99999, 1002, 1002, { a: 1 }]);
  check('only ticket numbers it sent come back: junk ignored, a ticket that is not there counts as gone, no repeats', hp.handled && hp.handled.slice().sort().join() === '1002,99999', hp);
  FAIL['vp_help_tickets:GET'] = 1;
  hp = await peekShowing([1002]);
  check('if the tickets cannot be read, NOTHING is cleared (every alert stays up rather than one going wrongly)', hp.handled && hp.handled.length === 0, hp);
  FAIL['vp_help_tickets:GET'] = 0;
  var tB = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'newone-1', email: 'newone@example.com', urgent: true }));
  hp = await peekShowing([1002, tB.body.ticket_no]);
  check('a peek that reports a new ticket never also tells the phone to close that same ticket', hp.handled && hp.handled.indexOf(tB.body.ticket_no) < 0, hp);
  var un = await pcall(helpAdminPushUnsubscribe, ADMIN, { endpoint: EP_ALL });
  pushes.length = 0;
  await (async function () { await helpPublicTicket(req(null, Object.assign({}, PATRON, { device: 'after', email: 'after@example.com' })), PENV, J); })();
  check('switching a device off removes it, and it gets no more pushes', un.status === 200 && un.body.removed === 1 && pushes.length === 0, [un.body, pushes.length]);
  check('a switched-off device\'s secret no longer answers', (await pcall(helpPushPeek, null, { endpoint: EP_ALL, token: s1.body.token })).status === 403);
  PUSH_STATUS = 410; pushes.length = 0;
  await (async function () { await helpVenueTicket(req(OWNER_A, { venue_id: VA, subject: 'x', message: 'y', urgent: true }), PENV, J); })();
  check('a device the push service says is gone (410) is forgotten', pushes.length === 1 && DB.vp_help_push_subs.length === 0, DB.vp_help_push_subs.length);
  PUSH_STATUS = 201; pushes.length = 0;
  await (async function () { await helpPublicTicket(req(null, Object.assign({}, PATRON, { device: 'nokeys', email: 'nk@example.com' })), ENV, J); })();
  check('with no VAPID keys set the ticket and its email still go, and no push is tried', pushes.length === 0 && sent.some(function (m) { return /\[#\d+\]/.test(m.subject); }));

  print('PARTYPLAY\'S PAGES MAY POST HERE, FOR THE HELP DESK ONLY');
  async function preflight(path, origin) { var r = await _d.fetch({ url: 'https://api.venueplay.com.au' + path, method: 'OPTIONS', headers: hdr({ Origin: origin }) }, ENV); return r.headers['Access-Control-Allow-Origin']; }
  check('partyplay.com.au may post to /help/ticket', (await preflight('/help/ticket', 'https://partyplay.com.au')) === 'https://partyplay.com.au');
  check('www.partyplay.com.au too', (await preflight('/help/ticket', 'https://www.partyplay.com.au')) === 'https://www.partyplay.com.au');
  check('but not to anything else in this Worker', (await preflight('/account/summary', 'https://partyplay.com.au')) !== 'https://partyplay.com.au');
  check('nor to /admin/help', (await preflight('/admin/help/list', 'https://partyplay.com.au')) !== 'https://partyplay.com.au');
  check('a look-alike domain is not let in', (await preflight('/help/ticket', 'https://partyplay.com.au.evil.example')) !== 'https://partyplay.com.au.evil.example');
  check('venueplay pages still are', (await preflight('/help/ticket', 'https://www.venueplay.com.au')) === 'https://www.venueplay.com.au');

  print('HELP CONTENT: THE WORDS A PANEL GETS');
  function contentWorld() {
    world();
    DB.vp_help_faq = [{ id: U(701), brand: 'venueplay', audience: 'patron', position: 20, question: 'Second?', answer: 'B', hidden: false },
                      { id: U(702), brand: 'venueplay', audience: 'patron', position: 10, question: 'First?', answer: 'A', hidden: false },
                      { id: U(703), brand: 'venueplay', audience: 'patron', position: 30, question: 'Hidden?', answer: 'H', hidden: true },
                      { id: U(704), brand: 'partyplay', audience: 'guest', position: 10, question: 'Party?', answer: 'P', hidden: false }];
    DB.vp_help_issues = [{ id: U(801), brand: 'venueplay', audience: 'patron', position: 10, title: 'My game is not showing', category: 'patron_support', hidden: false, auto_order: true },
                         { id: U(802), brand: 'venueplay', audience: 'patron', position: 20, title: 'A bill', category: 'accounts', hidden: false, auto_order: true },
                         { id: U(803), brand: 'venueplay', audience: 'patron', position: 30, title: 'Hidden issue', category: 'general', hidden: true, auto_order: true },
                         { id: U(804), brand: 'partyplay', audience: 'guest', position: 10, title: 'Cannot join', category: 'patron_support', hidden: false, auto_order: true }];
    DB.vp_help_steps = [{ id: U(901), issue_id: U(801), position: 10, body: 'Pull down to refresh the page.', pinned: false, hidden: false, tries: 0, fixes: 0 },
                        { id: U(902), issue_id: U(801), position: 20, body: 'Check the code matches the screen.', pinned: false, hidden: false, tries: 0, fixes: 0 },
                        { id: U(903), issue_id: U(801), position: 30, body: 'Check your phone is online.', pinned: false, hidden: false, tries: 0, fixes: 0 },
                        { id: U(904), issue_id: U(801), position: 40, body: 'Ask the host.', pinned: true, hidden: false, tries: 0, fixes: 0 },
                        { id: U(905), issue_id: U(801), position: 50, body: 'A hidden step.', pinned: false, hidden: true, tries: 0, fixes: 0 },
                        { id: U(906), issue_id: U(804), position: 10, body: 'Check the party code.', pinned: false, hidden: false, tries: 0, fixes: 0 }];
    DB.vp_help_triage_events = []; DB.vp_help_reorders = [];
  }
  function getReq(qs) { return { url: 'https://api.test/help/content?' + qs, headers: hdr({ 'cf-connecting-ip': '203.0.113.9' }), text: function () { return Promise.resolve(''); } }; }
  contentWorld();
  var C1 = await helpPublicContent(getReq('brand=venueplay&audience=patron'), ENV, J);
  check('a phone gets its FAQ in HQ\'s order, without the hidden one', C1.status === 200 && C1.body.faq.map(function (f) { return f.q; }).join() === 'First?,Second?', C1.body.faq);
  check('and its issues, without the hidden one', C1.body.issues.map(function (i) { return i.title; }).join() === 'My game is not showing,A bill');
  check('each issue\'s steps in order, without the hidden step', C1.body.issues[0].steps.map(function (x) { return x.body; }).join('|') === 'Pull down to refresh the page.|Check the code matches the screen.|Check your phone is online.|Ask the host.');
  check('an issue with no steps comes with none (it goes straight to the form)', C1.body.issues[1].steps.length === 0);
  check('the counts, positions, pins and categories never reach a phone', !/tries|fixes|position|pinned|category|hidden|auto_order/.test(JSON.stringify(C1.body)), JSON.stringify(C1.body).slice(0, 200));
  var C2 = await helpPublicContent(getReq('brand=partyplay&audience=guest'), ENV, J);
  check('PartyPlay guests get PartyPlay\'s words and none of VenuePlay\'s', C2.body.faq.length === 1 && C2.body.faq[0].q === 'Party?' && C2.body.issues.length === 1 && C2.body.issues[0].title === 'Cannot join');
  check('a made-up audience is refused', (await helpPublicContent(getReq('brand=venueplay&audience=guest'), ENV, J)).status === 400);

  print('GUIDED TRIAGE: EACH ANSWER');
  contentWorld();
  /* Like the real panel: an answer comes from a device that opened the issue, and sends the proof it got back. */
  var proofs = {};
  function dev(ip) { return 'tri-device-' + ('00000000' + (ip || 50)).slice(-8); }
  async function tri(body, ip) {
    var d = body.device || dev(ip), b2 = Object.assign({ brand: 'venueplay', device: d }, body);
    if (b2.kind !== 'start' && b2.proof === undefined) {
      var k = d + '|' + b2.issue_id;
      if (!proofs[k]) { var st0 = await call(helpTriageEvent, null, { brand: b2.brand, device: d, issue_id: b2.issue_id, kind: 'start' }, { ip: ip || 50 }); proofs[k] = st0.body && st0.body.proof; }
      b2.proof = proofs[k];
    }
    var r = await call(helpTriageEvent, null, b2, { ip: ip || 50 });
    if (b2.kind === 'start' && r.body && r.body.proof) proofs[d + '|' + b2.issue_id] = r.body.proof;
    return r;
  }
  await tri({ issue_id: U(801), kind: 'start' });
  await tri({ issue_id: U(801), step_id: U(901), kind: 'not_fixed' });
  await tri({ issue_id: U(801), step_id: U(902), kind: 'fixed' });
  function S(n) { return DB.vp_help_steps.filter(function (x) { return x.id === U(n); })[0]; }
  check('"Still not working" counts a try', S(901).tries === 1 && S(901).fixes === 0);
  check('"Fixed it" counts a try and a fix', S(902).tries === 1 && S(902).fixes === 1);
  check('every answer is kept for the report, with nothing about who', DB.vp_help_triage_events.length === 3 && DB.vp_help_triage_events.every(function (e) { return Object.keys(e).sort().join() === 'brand,created_at,id,issue_id,kind,step_id'; }), DB.vp_help_triage_events);
  check('a step from another issue is refused, and counts nothing', (await tri({ issue_id: U(801), step_id: U(906), kind: 'fixed' })).status === 404 && S(906).tries === 0);
  check('an issue from the other brand is refused', (await tri({ brand: 'partyplay', issue_id: U(801), kind: 'start' })).status === 404);
  check('a made-up answer is refused', (await tri({ issue_id: U(801), step_id: U(901), kind: 'bogus' })).status === 400);
  var before = DB.vp_help_triage_events.length, thr = 0;
  for (i = 0; i < 45; i++) { var rr = await tri({ issue_id: U(801), kind: 'start' }, 77); if (rr.body && rr.body.throttled) thr++; }
  check('one device opening an issue 45 times: counted once today, and past forty a minute nothing is even looked at', DB.vp_help_triage_events.length - before === 1 && thr === 5, [DB.vp_help_triage_events.length - before, thr]);
  var t0 = S(901).tries;
  var noProof = await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(81), issue_id: U(801), step_id: U(901), kind: 'fixed', proof: '' }, { ip: 81 });
  check('an answer from a device that never opened the issue is refused, and counts nothing', noProof.status === 403 && S(901).tries === t0, noProof);
  var otherIssueProof = (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(82), issue_id: U(802), kind: 'start' }, { ip: 82 })).body.proof;
  check('the proof from one issue does not count for another', (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(82), issue_id: U(801), step_id: U(901), kind: 'fixed', proof: otherIssueProof }, { ip: 82 })).status === 403 && S(901).tries === t0);
  var p83 = (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(83), issue_id: U(801), kind: 'start' }, { ip: 83 })).body.proof;
  check('nor for another device', (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(84), issue_id: U(801), step_id: U(901), kind: 'fixed', proof: p83 }, { ip: 84 })).status === 403 && S(901).tries === t0);
  await tri({ issue_id: U(801), step_id: U(901), kind: 'not_fixed' }, 85);
  var twice = await tri({ issue_id: U(801), step_id: U(901), kind: 'not_fixed' }, 85);
  check('one device answering the same step twice in a day counts once', S(901).tries === t0 + 1 && twice.body.counted === false, [S(901).tries, twice.body]);
  var yest = await helpTriageProof(ENV, dev(86), U(801), helpYesterday());
  check('yesterday\'s proof still counts (a night that crosses midnight)', (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(86), issue_id: U(801), step_id: U(901), kind: 'fixed', proof: yest }, { ip: 86 })).status === 200 && S(901).tries === t0 + 2);
  var old = await helpTriageProof(ENV, dev(87), U(801), new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10));
  check('the day before is too old', (await call(helpTriageEvent, null, { brand: 'venueplay', device: dev(87), issue_id: U(801), step_id: U(901), kind: 'fixed', proof: old }, { ip: 87 })).status === 403);
  check('no device id, no counting', (await call(helpTriageEvent, null, { brand: 'venueplay', issue_id: U(801), kind: 'start' }, { ip: 88 })).status === 400);

  print('GUIDED TRIAGE: THE ORDER LOOKS AFTER ITSELF');
  function st(id, tries, fixes, pinned) { return { id: id, tries: tries, fixes: fixes, pinned: !!pinned }; }
  check('nothing moves until every unpinned step has 20 answers', helpOrder([st('a', 19, 0), st('b', 40, 30), st('c', 40, 0)]).join() === 'a,b,c');
  check('then the step that fixes most goes first', helpOrder([st('a', 20, 2), st('b', 20, 15), st('c', 20, 8)]).join() === 'b,c,a');
  check('a pinned step keeps its place: "Ask the host" stays last', helpOrder([st('a', 20, 1), st('b', 20, 9), st('h', 20, 19, true)]).join() === 'b,a,h');
  check('a pinned step in the middle stays in the middle', helpOrder([st('a', 20, 1), st('p', 20, 0, true), st('b', 20, 9)]).join() === 'b,p,a');
  check('two steps less than 5 points apart do not swap (no flapping)', helpOrder([st('a', 100, 30), st('b', 100, 33)]).join() === 'a,b');
  check('5 points or more apart, they do', helpOrder([st('a', 100, 30), st('b', 100, 36)]).join() === 'b,a');
  contentWorld();
  for (i = 0; i < 20; i++) { await tri({ issue_id: U(801), step_id: U(901), kind: 'not_fixed' }, 100 + i); await tri({ issue_id: U(801), step_id: U(903), kind: i < 15 ? 'fixed' : 'not_fixed' }, 100 + i); }
  check('with step 2 short of 20 answers, nothing has moved yet', DB.vp_help_reorders.length === 0 && S(901).position === 10 && S(903).position === 30);
  for (i = 0; i < 20; i++) await tri({ issue_id: U(801), step_id: U(902), kind: i < 6 ? 'fixed' : 'not_fixed' }, 200 + i);
  check('once every step has 20, the one fixing 75% moves to first, 30% second, 0% third', S(903).position === 10 && S(902).position === 20 && S(901).position === 30, [S(901).position, S(902).position, S(903).position]);
  check('the pinned "Ask the host" is still last', S(904).position === 40);
  check('the hidden step was not moved', S(905).position === 50);
  var LOG = DB.vp_help_reorders[0];
  check('the move is logged with what it was before and after, and why', DB.vp_help_reorders.length === 1 && LOG.before_ids.join() === [U(901), U(902), U(903), U(904)].join() && LOG.after_ids.join() === [U(903), U(902), U(901), U(904)].join() && /75% of 20/.test(LOG.reason), LOG);
  check('the phones get the new order', (await helpPublicContent(getReq('brand=venueplay&audience=patron'), ENV, J)).body.issues[0].steps[0].body === 'Check your phone is online.');
  await tri({ issue_id: U(801), step_id: U(903), kind: 'fixed' }, 300);
  check('another answer that changes nothing logs nothing', DB.vp_help_reorders.length === 1);
  var undo = await call(helpAdminReorderUndo, ADMIN, { id: LOG.id });
  check('Undo in HQ puts the steps back where they were', undo.status === 200 && S(901).position === 10 && S(902).position === 20 && S(903).position === 30 && S(904).position === 40, [S(901).position, S(902).position, S(903).position]);
  check('and says who undid it, and stops this issue reordering itself', !!DB.vp_help_reorders[0].undone_at && DB.vp_help_reorders[0].undone_by === 'Dean' && DB.vp_help_issues[0].auto_order === false);
  for (i = 0; i < 5; i++) await tri({ issue_id: U(801), step_id: U(903), kind: 'fixed' }, 400 + i);
  check('so the next answers do not just move them again', S(901).position === 10 && DB.vp_help_reorders.length === 1);
  check('the same change cannot be undone twice', (await call(helpAdminReorderUndo, ADMIN, { id: LOG.id })).status === 409);
  check('a venue owner cannot undo anything', (await call(helpAdminReorderUndo, OWNER_A, { id: LOG.id })).status === 403);

  print('HQ: THE EDITOR');
  contentWorld();
  S(901).tries = 30; S(901).fixes = 1; S(902).tries = 29; S(902).fixes = 0; S(903).tries = 30; S(903).fixes = 2;
  var E = await call(helpAdminContentGet, STAFF_ADMIN, { brand: 'venueplay', audience: 'patron' });
  var es = E.body.issues && E.body.issues[0].steps;
  check('HQ sees everything for one brand and audience, hidden items included', E.status === 200 && E.body.faq.length === 3 && E.body.issues.length === 3 && es.length === 5);
  check('a step under 5% after 30 tries is flagged', es[0].flagged === true && es[0].rate === 3.3, es[0]);
  check('29 tries is not enough to flag, and 6.7% is not under 5%', es[1].flagged === false && es[2].flagged === false);
  var add = await call(helpAdminContentSave, ADMIN, { kind: 'faq', brand: 'venueplay', audience: 'patron', question: 'New one?', answer: 'Yes.' });
  var nf = DB.vp_help_faq.filter(function (f) { return f.question === 'New one?'; })[0];
  check('a new question goes on the end of the list', add.status === 200 && nf && nf.position === 40 && nf.updated_by === 'Dean', nf);
  await call(helpAdminContentSave, ADMIN, { kind: 'faq', id: nf.id, answer: 'Yes, edited.' });
  check('editing changes the words', nf.answer === 'Yes, edited.');
  await call(helpAdminContentMove, ADMIN, { kind: 'faq', id: nf.id, dir: 'up' });
  var hqOrder = (await call(helpAdminContentGet, ADMIN, { brand: 'venueplay', audience: 'patron' })).body.faq.map(function (f) { return f.question; }).join();
  check('moving it up swaps it with the one above in HQ\'s list (hidden ones included, as HQ shows them)', hqOrder === 'First?,Second?,New one?,Hidden?', hqOrder);
  var pub;
  await call(helpAdminContentMove, ADMIN, { kind: 'faq', id: nf.id, dir: 'up' }); await call(helpAdminContentMove, ADMIN, { kind: 'faq', id: nf.id, dir: 'up' });
  pub = (await helpPublicContent(getReq('brand=venueplay&audience=patron'), ENV, J)).body.faq.map(function (f) { return f.q; }).join();
  check('moved to the top, it is first on the phones', pub.indexOf('New one?') === 0, pub);
  await call(helpAdminContentSave, ADMIN, { kind: 'faq', id: nf.id, hidden: true });
  check('hiding it takes it off the phones, and it stays in HQ', (await helpPublicContent(getReq('brand=venueplay&audience=patron'), ENV, J)).body.faq.every(function (f) { return f.q !== 'New one?'; }) && DB.vp_help_faq.indexOf(nf) >= 0);
  var ns = await call(helpAdminContentSave, ADMIN, { kind: 'step', issue_id: U(802), body: 'Check your last invoice email.', pinned: true });
  check('a step can be added to an issue, pinned', ns.status === 200 && DB.vp_help_steps.some(function (x) { return x.issue_id === U(802) && x.pinned === true && x.position === 10; }));
  check('a step needs an issue that exists', (await call(helpAdminContentSave, ADMIN, { kind: 'step', issue_id: U(999), body: 'x' })).status === 404);
  var ni = await call(helpAdminContentSave, ADMIN, { kind: 'issue', brand: 'partyplay', audience: 'host', title: 'Refund', category: 'accounts' });
  check('an issue can be added for PartyPlay hosts, with its ticket kind', ni.status === 200 && DB.vp_help_issues.some(function (x) { return x.title === 'Refund' && x.brand === 'partyplay' && x.category === 'accounts'; }));
  check('a made-up ticket kind is refused', (await call(helpAdminContentSave, ADMIN, { kind: 'issue', id: U(801), category: 'whatever' })).status === 400);
  check('an empty question is refused', (await call(helpAdminContentSave, ADMIN, { kind: 'faq', brand: 'venueplay', audience: 'patron', question: '', answer: 'x' })).status === 400);
  var CONTENT = { helpAdminContentGet: helpAdminContentGet, helpAdminContentSave: helpAdminContentSave, helpAdminContentMove: helpAdminContentMove, helpAdminReorderUndo: helpAdminReorderUndo };
  var leaks2 = [], snap = JSON.stringify([DB.vp_help_faq, DB.vp_help_issues, DB.vp_help_steps]);
  for (who in WHO) for (name in CONTENT) {
    var rz = await call(CONTENT[name], WHO[who], { brand: 'venueplay', audience: 'patron', kind: 'faq', id: U(701), question: 'HACKED', answer: 'x', dir: 'up' });
    if (!(rz.status === 401 || rz.status === 403)) leaks2.push(who + ' > ' + name + ' ' + rz.status);
  }
  check('nobody but HQ can read or change the help words: anon, venue owners, hosts, marketing, strangers', leaks2.length === 0 && JSON.stringify([DB.vp_help_faq, DB.vp_help_issues, DB.vp_help_steps]) === snap, leaks2);

  print('A TICKET FROM THE TRIAGE');
  contentWorld();
  var tk = await call(helpPublicTicket, null, Object.assign({}, PATRON, { issue_id: U(802), message: 'Steps did not help', device: 'tk1' }));
  var tt = T(tk.body.ticket_no);
  check('the issue names the ticket and picks its kind (a bill: accounts)', tt && tt.subject.indexOf('A bill') === 0 && tt.category === 'accounts', tt && [tt.subject, tt.category]);
  check('and the report hears that this issue ended in a ticket', DB.vp_help_triage_events.some(function (e) { return e.kind === 'ticket' && e.issue_id === U(802); }));
  var tk2 = await call(helpPublicTicket, null, Object.assign({}, PATRON, { issue_id: U(804), device: 'tk2', email: 'tk2@example.com' }));
  check('an issue from the other brand is ignored: an ordinary player ticket', T(tk2.body.ticket_no).category === 'patron_support' && /^Player help/.test(T(tk2.body.ticket_no).subject));
  var vt = await call(helpVenueTicket, OWNER_A, { venue_id: VA, subject: 'My game is not showing', message: 'Still blank', issue_id: U(801) });
  check('the venue form takes the issue\'s kind too', vt.status === 200 && T(vt.body.ticket_no).category === 'patron_support');

  print('THE REPORT: SOLVED WITHOUT A TICKET');
  contentWorld();
  function ev(kind, issue, step, when) { DB.vp_help_triage_events.push({ id: 'e' + DB.vp_help_triage_events.length, brand: 'venueplay', issue_id: U(issue), step_id: step ? U(step) : null, kind: kind, created_at: when || '2026-10-10T01:00:00Z' }); }
  for (i = 0; i < 10; i++) ev('start', 801);
  for (i = 0; i < 4; i++) ev('fixed', 801, 901);
  for (i = 0; i < 2; i++) ev('fixed', 801, 903);
  for (i = 0; i < 3; i++) ev('not_fixed', 801, 902);
  ev('ticket', 801);
  ev('start', 802); ev('ticket', 802);
  ev('start', 801, null, '2026-09-01T00:00:00Z'); ev('fixed', 801, 901, '2026-09-01T00:00:00Z');
  var TR = (await call(helpAdminReport, ADMIN, { from: '2026-10-01', to: '2026-10-31' })).body.triage;
  var g801 = TR.filter(function (r) { return r.issue_id === U(801); })[0], g802 = TR.filter(function (r) { return r.issue_id === U(802); })[0];
  check('per issue: 10 picked it, 6 sorted without a ticket, 1 sent one, 3 left', g801 && g801.started === 10 && g801.solved === 6 && g801.tickets === 1 && g801.left === 3, g801);
  check('and which step did the fixing: refresh 4, phone online 2', g801 && g801.by_step['Pull down to refresh the page.'] === 4 && g801.by_step['Check your phone is online.'] === 2 && Object.keys(g801.by_step).length === 2, g801 && g801.by_step);
  check('an issue with no steps: 1 picked it, 1 ticket, none solved', g802 && g802.started === 1 && g802.tickets === 1 && g802.solved === 0 && g802.left === 0, g802);
  check('answers outside the dates are not counted', g801 && g801.started === 10);

  print('LIMITS THAT HOLD ACROSS EVERY WORKER INSTANCE (migration 108)');
  world();
  await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'dl-1', email: 'dl1@example.com' }), { ip: 31 });
  var keys = (DB.vp_help_limits || []).map(function (r) { return r.key; });
  check('a ticket\'s limits are counted in the database, not just this instance', keys.some(function (k) { return /^tk:ip:/.test(k); }) && keys.indexOf('tk:dev:dl-1') >= 0 && keys.indexOf('tk:em:dl1@example.com') >= 0, keys);
  check('and the network address is never stored, only a salted hash of it', keys.every(function (k) { return k.indexOf('203.0.113') < 0; }) && keys.some(function (k) { return /^tk:ip:[0-9a-f]{32}$/.test(k); }), keys);
  var hk = 'tk:' + (await helpIpKey(ENV, '203.0.113.32'));   // the same key helpIpLimit builds
  DB.vp_help_limits.push({ key: hk, w: Math.floor(Date.now() / 1000 / 3600), hits: 20 });   // another instance has already counted 20
  var other = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'dl-2', email: 'dl2@example.com' }), { ip: 32 });
  check('twenty counted by another Worker instance stop the twenty-first here, though this one has seen none', other.status === 429, other);
  FAIL['rpc/vp_help_hit:POST'] = 3;
  var blip = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'dl-3', email: 'dl3@example.com' }), { ip: 33 });
  check('if the database cannot be asked, the form still works on this instance\'s own count', blip.status === 200 && FAIL['rpc/vp_help_hit:POST'] === 0, blip);

  print('CLOUDFLARE TURNSTILE');
  world();
  var VERIFY = { success: true }, verifyStatus = 200, verified = [];
  var preTs = globalThis.fetch;
  globalThis.fetch = function (u, o) { if (/challenges\.cloudflare\.com/.test(String(u))) { verified.push(JSON.parse(o.body));
    return Promise.resolve({ ok: verifyStatus === 200, status: verifyStatus, json: function () { return Promise.resolve(VERIFY); } }); } return preTs(u, o); };
  var TENV = Object.assign({}, ENV, { TURNSTILE_SECRET: 'ts-secret', TURNSTILE_SITEKEY: '0x4AAA-site' });
  async function tcall(body, ip) { try { return await helpPublicTicket(req(null, body, { ip: ip }), TENV, J); } catch (e) { return { status: 'THREW', body: String(e) }; } }
  check('without the secret set, no check is asked for (today\'s forms keep working)', (await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'ts-0', email: 'ts0@example.com' }), { ip: 40 })).status === 200 && verified.length === 0);
  var t1 = await tcall(Object.assign({}, PATRON, { device: 'ts-1', email: 'ts1@example.com' }), 41);
  /* FAIL OPEN WITH A FLAG (review 1029 (b), 2 Dec 2026): a browser that blocks the check sends no token; a stuck person must
     still reach us. The ticket is made, Cloudflare is not asked, and the flag is a STAFF note, never the title (the title is
     the subject of our reply to them). */
  var t1v = verified.length;
  check('with it set, a form with NO Turnstile answer (the widget blocked) is let through: one ticket made, Cloudflare not asked', t1.status === 200 && t1.body.ok === true && DB.vp_help_tickets.length === 2 && verified.length === t1v, t1);
  var t1row = DB.vp_help_tickets[1] || {}, t1notes = (DB.vp_help_ticket_notes || []).filter(function (n) { return n.ticket_id === t1row.id; });
  check('and it carries exactly one [unverified] staff note (kind change), with no [unverified] in the title they see in our reply',
    t1notes.filter(function (n) { return n.kind === 'change' && /^\[unverified\]/.test(n.body); }).length === 1 && String(t1row.subject || t1row.title || '').indexOf('unverified') === -1, [t1row.subject, t1notes]);
  VERIFY = { success: false, 'error-codes': ['invalid-input-response'] };
  var t2 = await tcall(Object.assign({}, PATRON, { device: 'ts-2', email: 'ts2@example.com', turnstile: 'bad' }), 42);
  check('a definite NO from Cloudflare (a token that is not a person\'s) is still refused, nothing made', t2.status === 403 && t2.body.turnstile === true && DB.vp_help_tickets.length === 2, t2);
  VERIFY = { success: true };
  var t3 = await tcall(Object.assign({}, PATRON, { device: 'ts-3', email: 'ts3@example.com', turnstile: 'good-token' }), 43);
  check('a YES lets it through, and the secret and the answer went to Cloudflare, not the page', t3.status === 200 && verified.pop().secret === 'ts-secret' && verified.length >= 1, t3);
  verifyStatus = 500;
  check('if Cloudflare itself is down, the form goes through to the limits rather than locking people out', (await tcall(Object.assign({}, PATRON, { device: 'ts-4', email: 'ts4@example.com', turnstile: 'x' }), 44)).status === 200);
  globalThis.fetch = preTs;
  var cfg = await helpPublicContent({ url: 'https://api.test/help/content?brand=venueplay&audience=patron', headers: hdr({}), text: function () { return Promise.resolve(''); } }, TENV, J);
  check('the pages are handed the site key by the Worker, so no page needs editing to switch it on', cfg.body.turnstile === '0x4AAA-site');
  check('and nothing when it is not set', (await helpPublicContent({ url: 'https://api.test/help/content?brand=venueplay&audience=patron', headers: hdr({}), text: function () { return Promise.resolve(''); } }, ENV, J)).body.turnstile === null);

  print('A DAILY CAP ON ALERT EMAILS');
  world();
  var CENV = Object.assign({}, ENV, { HELP_ALERT_DAILY_CAP: '3' });
  for (i = 0; i < 5; i++) await helpPublicTicket(req(null, Object.assign({}, PATRON, { device: 'cap-' + i, email: 'cap' + i + '@example.com' }), { ip: 60 + i }), CENV, J);
  var alerts = sent.filter(function (m2) { return /^venueplay \u00b7 (Action needed|Urgent): /.test(m2.subject); }), paused = sent.filter(function (m2) { return /Alerts paused/.test(m2.subject); });
  var capAcks = sent.filter(function (m2) { return /^Thanks, we've got your message/.test(m2.subject); });
  check('five tickets on a day capped at three: three alerts, then one "alerts paused" email, three acknowledgements (their own cap), and no more', alerts.length === 3 && paused.length === 1 && capAcks.length === 3 && sent.length === 7, sent.map(function (m2) { return m2.subject; }));
  check('every one of the five tickets was still made', DB.vp_help_tickets.length === 5);
  var cc = await handleContact(req(null, { name: 'Lee', email: 'lee@pub.com.au', message: 'Over the cap' }, { ip: 70 }), CENV, J);
  /* 20 Dec 2026 (breaker hq-public): this env has no Turnstile secret, so the enquiry is flagged [unverified] and is thanked under its OWN small cap (ack-unv), not the main one the five tickets above used up. Its staff alert still waits on the shared alert cap. */
  check('the website enquiry form: its ticket is made, its staff alert waits on the shared cap, and its thank-you comes from its own small cap', cc.status === 200 && cc.body.ticket_no && sent.length === 8 && sent.filter(function (m2) { return /^venueplay \u00b7 (Action needed|Urgent): /.test(m2.subject); }).length === 3, [cc.body, sent.length]);

  print('AN ADDRESS HQ TYPED IN');
  world();
  var lcall = await call(helpAdminLogCall, STAFF_ADMIN, { brand: 'venueplay', category: 'sales', subject: 'Call', contact_email: 'someone@anywhere.example', status: 'open' });
  var lt = lcall.body.ticket;
  check('a logged call\'s address is marked as typed by HQ', lt.contact_typed === true);
  sent.length = 0;
  var r1 = await call(helpAdminReply, STAFF_ADMIN, { id: lt.id, body: 'Hi', send_anyway: true });
  check('a staff login cannot send brand mail to an address it typed in without confirming it', r1.status === 409 && r1.body.confirm_needed === true && r1.body.address === 'someone@anywhere.example' && sent.length === 0, r1);
  check('confirming a different address does not count', (await call(helpAdminReply, STAFF_ADMIN, { id: lt.id, body: 'Hi', confirm_to: 'other@x.example', send_anyway: true })).status === 409 && sent.length === 0);
  var r2 = await call(helpAdminReply, STAFF_ADMIN, { id: lt.id, body: 'Hi', confirm_to: 'Someone@Anywhere.example', send_anyway: true });
  check('confirming that exact address sends it, and the note says it was confirmed', r2.status === 200 && sent.length === 1 && notesOf(lt).some(function (x) { return x.kind === 'reply' && /typed address confirmed/.test(x.author); }), r2);
  var r3 = await call(helpAdminReply, ADMIN, { id: lt.id, body: 'From the owner', send_anyway: true });
  check('the owner role can send without the extra step', r3.status === 200 && sent.length === 2);
  var pt = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'typ-1', email: 'given@example.com' }));
  check('an address the customer gave us themselves needs no confirm, for staff either', (await call(helpAdminReply, STAFF_ADMIN, { id: T(pt.body.ticket_no).id, body: 'Hi', send_anyway: true })).status === 200);

  print('THE PHONE ALERT CURSOR IS THE DATABASE\'S CLOCK');
  world();
  var PENV2 = Object.assign({}, ENV, { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify({ d: 'd', x: 'x', y: 'y' }) });
  var sub2 = await helpAdminPushSubscribe(req(ADMIN, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock' }), PENV2, J);
  check('a new device\'s cursor is the database\'s now(), not the Worker\'s clock', !!DB.vp_help_push_subs[0].last_peek_at && !('last_peek_at' in JSON.parse(JSON.stringify(Object.assign({}, DB.vp_help_push_subs[0], { last_peek_at: undefined })))));
  var realHelpNow = helpNow;
  helpNow = function () { return '2099-01-01T00:00:00.000Z'; };   // a Worker whose clock is wildly wrong
  await helpPublicTicket(req(null, Object.assign({}, PATRON, { device: 'clk-1', email: 'clk@example.com' })), PENV2, J);
  var pk = await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J);
  check('even with the Worker\'s clock years out, the phone is told about the new ticket', pk.body.count === 1 && pk.body.ticket_no === 1001, pk.body);
  check('and the cursor moved to that ticket\'s own time, from the database', DB.vp_help_push_subs[0].last_peek_at === DB.vp_help_tickets[0].created_at, [DB.vp_help_push_subs[0].last_peek_at, DB.vp_help_tickets[0].created_at]);
  check('asking again: nothing new', (await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J)).body.count === 0);
  helpNow = realHelpNow;

  print('A NEW COASTER LEAD BUZZES WITH "COASTER", NOT A TICKET (Dean, 11 Dec 2026: coasters go to Sales > Coaster)');
  DB.vp_admin_audit = DB.vp_admin_audit || [];
  var cpAt = NOW();
  DB.vp_admin_audit.push({ id: 'cp-1', action: 'coaster_play_push', target: 'coaster-play:l:201:2026-12-11', detail: { name: 'Brand New Tavern' }, created_at: cpAt });
  var pkC = await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J);
  check('the phone is told "coaster" (urgent sales, venueplay): no ticket number, no pub name, no player',
    pkC.body.count === 1 && pkC.body.coaster === true && pkC.body.urgent === true && pkC.body.category === 'sales' && pkC.body.brand === 'venueplay' && !('ticket_no' in pkC.body) && !/Tavern|l:201/.test(JSON.stringify(pkC.body)), pkC.body);
  check('...and the cursor moved past it, on the database\'s clock', DB.vp_help_push_subs[0].last_peek_at === cpAt, DB.vp_help_push_subs[0].last_peek_at);
  check('asking again: nothing new (one buzz is one alert)', (await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J)).body.count === 0);
  /* Review 12 Dec 2026 (S4): a junk ticket landing after the push row moves the cursor; the coaster row must still be found. */
  DB.vp_admin_audit.push({ id: 'cp-1b', action: 'coaster_play_push', target: 'coaster-play:l:205:2026-12-11', detail: {}, created_at: NOW() });
  DB.vp_help_tickets.push({ id: 'junk-s4', ticket_no: 9901, brand: 'venueplay', category: 'general', channel: 'email', junk: 'bulk', priority: 'normal', status: 'closed', created_at: NOW() });
  var pkJ = await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J);
  check('S4: a junk ticket after the push row does not hide it: the phone is still told "coaster", and the cursor ends past both',
    pkJ.body.count === 1 && pkJ.body.coaster === true && DB.vp_help_push_subs[0].last_peek_at === DB.vp_help_tickets.filter(function (t) { return t.id === 'junk-s4'; })[0].created_at, [pkJ.body, DB.vp_help_push_subs[0].last_peek_at]);
  DB.vp_help_push_subs[0].filter = 'venueplay:patron_support';
  DB.vp_admin_audit.push({ id: 'cp-2', action: 'coaster_play_push', target: 'coaster-play:l:202:2026-12-11', detail: {}, created_at: NOW() });
  var pkN = await helpPushPeek(req(null, { endpoint: 'https://fcm.googleapis.com/fcm/send/clock', token: sub2.body.token }), PENV2, J);
  check('a device that takes only player help is never told about a coaster lead', pkN.body.count === 0 && !pkN.body.coaster, pkN.body);
  DB.vp_help_push_subs[0].filter = 'all';

  print('THE PHONE\'S SERVICE WORKER (venueplay/app/vp-help-sw.js), RUN');
  async function swRun(peekAnswer, peekOk, already) {
    var L = {}, shown = [], opened = [], asked = [], closed = [], up = [];
    function note(title, o) { var n = { title: title, tag: o.tag, data: o.data, opts: o, close: function () { closed.push(n.data && n.data.ticket_no); up = up.filter(function (x) { return x !== n; }); } }; return n; }
    (already || []).forEach(function (a) { up.push(note('old', { tag: a.tag || 'vp-help-' + a.ticket_no, data: { url: '/app/hq.html#help-' + a.ticket_no, ticket_no: a.ticket_no } })); });
    var self = { addEventListener: function (k, f) { L[k] = f; }, skipWaiting: function () {},
      registration: { showNotification: function (t, o) { shown.push({ title: t, opts: o });
          up = up.filter(function (x) { return x.tag !== o.tag; }); up.push(note(t, o)); return Promise.resolve(); },
        getNotifications: function (f) { return Promise.resolve(up.filter(function (x) { return !f || !f.tag || x.tag === f.tag; })); } },
      clients: { claim: function () { return Promise.resolve(); }, openWindow: function (u) { opened.push(u); return Promise.resolve(); } } };
    var caches = { open: function () { return Promise.resolve({ match: function () { return Promise.resolve({ json: function () { return Promise.resolve({ api: 'https://api.test', endpoint: 'https://fcm.googleapis.com/x', token: 'secret-token-0123456789' }); } }); } }); } };
    var fetch = function (u, o) { asked.push({ url: u, body: JSON.parse(o.body) });
      if (peekOk === 'offline') return Promise.reject(new TypeError('Failed to fetch'));   // the phone has no signal
      return Promise.resolve({ ok: peekOk, json: function () { return Promise.resolve(peekAnswer); } }); };
    (new Function('self', 'caches', 'fetch', readFile('venueplay/app/vp-help-sw.js')))(self, caches, fetch);
    var waits = []; L.push({ waitUntil: function (p) { waits.push(p); } }); await Promise.all(waits);
    var upAfterPush = up.map(function (x) { return x.data && x.data.ticket_no; });
    var closedAfterPush = closed.slice();
    var w2 = []; if (shown[0]) L.notificationclick({ notification: { close: function () {}, data: shown[0].opts.data }, waitUntil: function (p) { w2.push(p); } }); await Promise.all(w2);
    return { shown: shown, opened: opened, asked: asked, closed: closedAfterPush, upAfterPush: upAfterPush, upAfterClick: up.map(function (x) { return x.data && x.data.ticket_no; }) };
  }
  var sw = await swRun({ count: 2, ticket_no: 1042, brand: 'partyplay', category: 'venue_support', urgent: true, label: 'Host support' }, true);
  check('a push asks the Worker what arrived, with this device\'s own endpoint and secret', sw.asked.length === 1 && sw.asked[0].url === 'https://api.test/help/push/peek' && sw.asked[0].body.token === 'secret-token-0123456789', sw.asked);
  check('and shows brand, URGENT and the kind in the title', sw.shown.length === 1 && sw.shown[0].title === '[PartyPlay] URGENT Host support', sw.shown[0] && sw.shown[0].title);
  check('the ticket number in the body, and how many more', /Ticket #1042 and 1 more/.test(sw.shown[0].opts.body), sw.shown[0].opts.body);
  check('tapping it opens that ticket in HQ', sw.opened.join() === '/app/hq.html#help-1042', sw.opened);
  var sw2 = await swRun(null, false);
  check('if the Worker cannot be asked, a notification still shows (an iPhone switches alerts off otherwise)', sw2.shown.length === 1 && sw2.shown[0].title === 'Help desk', sw2.shown);
  check('and it opens the help desk', sw2.opened.join() === '/app/hq.html#helpdesk', sw2.opened);
  var sw3 = await swRun(null, 'offline').catch(function (e) { return { shown: [], err: String(e) }; });
  check('with no signal at all (the question itself fails), a notification still shows', sw3.shown.length === 1 && sw3.shown[0].title === 'Help desk', sw3);
  print('STICKY SALES AND URGENT ALERTS, IN THE SERVICE WORKER (Dean, 3 Nov 2026)');
  var o1 = sw.shown[0].opts;
  check('an URGENT alert stays on screen until dealt with (requireInteraction), under its own ticket tag', o1.requireInteraction === true && o1.tag === 'vp-help-1042', o1);
  check('and it sounds: renotify on, never silent', o1.renotify === true && o1.silent !== true, o1);
  check('it carries its ticket number, so it can be found and closed later', o1.data && o1.data.ticket_no === 1042, o1.data);
  var swS = await swRun({ count: 1, ticket_no: 2001, brand: 'venueplay', category: 'sales', urgent: false, label: 'Sales' }, true);
  var oS = swS.shown[0].opts;
  check('a SALES alert (not urgent) is sticky too: requireInteraction, its own tag, renotify, never silent', oS.requireInteraction === true && oS.tag === 'vp-help-2001' && oS.renotify === true && oS.silent !== true, oS);
  check('with a visible title and body', swS.shown[0].title === '[venueplay] Sales' && /Ticket #2001\. Tap to open it\./.test(oS.body), [swS.shown[0].title, oS.body]);
  var swP = await swRun({ count: 1, ticket_no: 2002, brand: 'venueplay', category: 'patron_support', urgent: false, label: 'Player help' }, true);
  var oP = swP.shown[0].opts;
  check('any other kind keeps today\'s alert: the one shared vp-help tag, not held on screen', oP.tag === 'vp-help' && !oP.requireInteraction && oP.renotify === true, oP);
  check('the fallback (Worker not reached) is not held on screen either', !sw2.shown[0].opts.requireInteraction && sw2.shown[0].opts.tag === 'vp-help', sw2.shown[0].opts);
  var swM = await swRun({ count: 1, ticket_no: 2010, brand: 'venueplay', category: 'sales', urgent: false, label: 'Sales', handled: [2003] }, true,
    [{ ticket_no: 2003 }, { ticket_no: 2004 }]);
  check('the push tells the Worker which alerts are still on screen', JSON.stringify(swM.asked[0].body.showing) === '[2003,2004]', swM.asked[0].body);
  check('and the ones the Worker says are dealt with close themselves ("move it on")', swM.closed.join() === '2003', swM.closed);
  check('the one still waiting stays up, beside the new one', swM.upAfterPush.slice().sort().join() === '2004,2010', swM.upAfterPush);
  check('tapping the new one opens that ticket and clears it; the other waiting one stays', swM.opened.join() === '/app/hq.html#help-2010' && swM.upAfterClick.join() === '2004', [swM.opened, swM.upAfterClick]);
  var swD = await swRun({ count: 1, ticket_no: 2011, brand: 'venueplay', category: 'sales', urgent: false, label: 'Sales' }, true, [{ ticket_no: 2011 }]);
  check('a second alert for the same ticket replaces the first (same tag), never stacks', swD.upAfterPush.join() === '2011', swD.upAfterPush);
  var swC = await swRun({ count: 2, coaster: true, brand: 'venueplay', category: 'sales', urgent: true, label: 'New coaster lead' }, true);
  var oC = swC.shown[0] && swC.shown[0].opts;
  check('a new coaster lead (Dean, 11 Dec 2026): "New coaster lead", and tapping it opens Sales > Coaster (#coaster), never the help desk',
    swC.shown.length === 1 && swC.shown[0].title === '[venueplay] New coaster lead' && /pub on our list \(2 new\)\. Tap to open Sales > Coaster\./.test(oC.body) && swC.opened.join() === '/app/hq.html#coaster', [swC.shown[0] && swC.shown[0].title, oC && oC.body, swC.opened]);
  check('...it stays up until tapped, under its own tag, and sounds', oC.tag === 'vp-coaster' && oC.requireInteraction === true && oC.silent === false && oC.renotify === true && oC.data.ticket_no === null, oC);

  print('"MOVE IT ON" FROM HQ ON THE SAME DEVICE (vp-helpdesk-hq.js, run)');
  var hqUp = [], hqClosed = [];
  [3001, 3002, 3003].forEach(function (n) { hqUp.push({ data: { ticket_no: n }, close: function () { hqClosed.push(n); } }); });
  hqUp.push({ data: { url: '/app/hq.html#helpdesk', ticket_no: null }, close: function () { hqClosed.push('generic'); } });
  var hqScope = [];
  var HW = { document: { getElementById: function () { return null; }, addEventListener: function () {}, querySelector: function () { return null; } },
    location: { hash: '' }, addEventListener: function () {},
    navigator: { serviceWorker: { getRegistration: function (sc) { hqScope.push(sc); return Promise.resolve({ getNotifications: function () { return Promise.resolve(hqUp); } }); } } } };
  (new Function('window', 'setTimeout', readFile('venueplay/app/vp-helpdesk-hq.js')))(HW, function () {});
  var HA = HW.VPHelpdesk && HW.VPHelpdesk._alerts;
  check('HQ picks out the dealt-with tickets in its list: past new, or assigned', HA && HA.handledNos([{ ticket_no: 3001, status: 'new' }, { ticket_no: 3002, status: 'open' }, { ticket_no: 3003, status: 'new', assigned_to: 'Dean' }, { ticket_no: 3004, status: 'closed' }]).join() === '3002,3003,3004');
  HA.clearAlerts(['3002', 3003]);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  check('and closes exactly those alerts on this device, through the alert worker\'s own scope', hqClosed.slice().sort().join() === '3002,3003' && hqScope.join() === '/app/help-push/', [hqClosed, hqScope]);
  var noSw = { document: HW.document, location: { hash: '' }, addEventListener: function () {}, navigator: {} };
  (new Function('window', 'setTimeout', readFile('venueplay/app/vp-helpdesk-hq.js')))(noSw, function () {});
  var threw = null; try { noSw.VPHelpdesk._alerts.clearAlerts([1]); } catch (e) { threw = e; }
  check('a browser with no service workers: nothing happens, nothing breaks', threw === null, String(threw));
  check('opening a ticket in HQ clears its alert', /var t = j\.ticket; S\.open = t;\s*\n\s*clearAlerts\(\[t\.ticket_no\]\)/.test(readFile('venueplay/app/vp-helpdesk-hq.js')));
  check('every ticket list load clears the dealt-with ones (a reply, close or assign reloads it)', /draw\(\);\s*\n\s*clearAlerts\(handledNos\(S\.all\)\);/.test(readFile('venueplay/app/vp-helpdesk-hq.js')));

  print('THE VENUE\'S TV BESIDE A TICKET: "Their TV" (Jobs row 208, vp-helpdesk-hq.js, run with a fixed clock)');
  await (async function () {
    /* The real TV type names, loaded the way hq.html loads them. NOW is 10:42 pm Sat 28 Nov 2026 in Brisbane, fixed.
       The TIME comes from vp_venues.screen_seen_at (the 25 s heartbeat, as hq.html's "Screen ok"), the KIND from vp_screen_devices. */
    var TW = { document: HW.document, location: { hash: '' }, addEventListener: function () {}, navigator: {} };
    (new Function('window', readFile('venueplay/app/vp-tvtype.js')))(TW);
    var reads = [], answers = {};
    function fakeClient() {
      return { from: function (tb) {
        var q = { calls: [] };
        ['select', 'eq', 'order', 'limit'].forEach(function (k) { q[k] = function () { q.calls.push([k].concat([].slice.call(arguments))); if (k !== 'limit') return q; reads.push({ from: tb, calls: q.calls }); return answers[tb](q.calls); }; });
        return q;
      } };
    }
    TW.VP = { getClient: fakeClient };
    (new Function('window', 'setTimeout', readFile('venueplay/app/vp-helpdesk-hq.js')))(TW, function () {});
    var TV = TW.VPHelpdesk && TW.VPHelpdesk._tv;
    check('the help desk hands its TV helpers to the test', !!(TV && TV.line && TV.fill && TV.wanted && TV.html));
    if (!TV) return;
    var NOW = Date.UTC(2026, 10, 28, 12, 42), label = TW.VPTvType.label, SAM = { kind: 'samsung', last_seen_at: '2026-11-28T08:00:00Z' };
    var l1 = TV.line('2026-11-28T09:42:00Z', SAM, NOW, label);
    check('a screen heard from 3 h ago: its Brisbane time, how long ago, and the kind of TV', l1 === 'Last heard from 7:42 pm Sat 28 Nov (3 h ago) · Samsung (Tizen)', l1);
    var l0 = TV.line('2026-11-28T12:41:35Z', SAM, NOW, label), l0b = TV.line('2026-11-28T12:40:01Z', SAM, NOW, label);
    check('heard from 25 s ago and 1 min 59 s ago: "just now" (the heartbeat is 25 s; "Screen ok" is within 2 minutes)', l0 === 'Last heard from 10:41 pm Sat 28 Nov (just now) · Samsung (Tizen)' && /\(just now\)/.test(l0b), [l0, l0b]);
    var l1b = TV.line('2026-11-28T12:40:00Z', { kind: 'firetv' }, NOW, label);
    check('two minutes ago says minutes', l1b === 'Last heard from 10:40 pm Sat 28 Nov (2 min ago) · Fire TV', l1b);
    var l1d = TV.line('2026-11-27T10:42:00Z', { kind: 'lg' }, NOW, label), l1e = TV.line('2026-11-27T13:42:00Z', null, NOW, label);
    check('47 h ago says "1 day ago", never "47 h ago"; 23 h ago says "23 h ago"', /\(1 day ago\) · LG/.test(l1d) && /\(23 h ago\)$/.test(l1e), [l1d, l1e]);
    var l1c = TV.line('2026-11-25T14:05:00Z', { kind: 'app' }, NOW, label);
    check('past midnight Brisbane is the NEXT day there (UTC+10, no daylight saving), and a few days back says days', l1c === 'Last heard from 12:05 am Thu 26 Nov (2 days ago) · venueplay app', l1c);
    var l2 = TV.line(new Date(NOW - 40 * 86400000).toISOString(), SAM, NOW, label);
    check('a heartbeat 40 days old: "No screen heartbeat in the last 30 days"', l2 === 'No screen heartbeat in the last 30 days', l2);
    var l3 = TV.line(null, null, NOW, label);
    check('a venue whose screen never polled: the same plain line, never a blank or "undefined"', l3 === 'No screen heartbeat in the last 30 days', l3);
    var l3b = TV.line('2026-11-28T11:42:00Z', null, NOW, label);
    check('a heartbeat but no device row (a page from before migration 139): the time line without a kind', l3b === 'Last heard from 9:42 pm Sat 28 Nov (1 h ago)', l3b);
    var l4 = TV.line('2026-11-28T11:42:00Z', { kind: 'weird' }, NOW, function () { throw new Error('x'); });
    check('a kind that will not name itself leaves the kind off, nothing else', l4 === 'Last heard from 9:42 pm Sat 28 Nov (1 h ago)', l4);
    var h5 = TV.html(TV.line('2026-11-28T11:42:00Z', SAM, NOW, function () { return '<img src=x onerror=alert(1)>"&'; }));
    check('the kind is HTML escaped in the panel, under "Their TV"', h5.indexOf('<img') === -1 && h5.indexOf('&lt;img src=x onerror=alert(1)&gt;&quot;&amp;') !== -1 && /^<div class="lblk">Their TV<\/div>/.test(h5), h5);

    /* The panel itself, filled from fake reads. The devices row is stamped at page open (8:00 am UTC, hours ago);
       the heartbeat is recent. The line must follow the heartbeat. */
    var VEN = '11111111-2222-3333-4444-555555555555';
    function ok(d) { return function () { return Promise.resolve({ data: d, error: null }); }; }
    var el = { innerHTML: '' };
    answers.vp_venues = ok([{ id: VEN, screen_seen_at: '2026-11-28T12:41:40Z' }]);
    answers.vp_screen_devices = ok([SAM]);
    var got = await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW);
    check('a venueplay ticket with a venue: the line follows the 25 s heartbeat, not the time the TV page opened', el.innerHTML === '<div class="lblk">Their TV</div><div class="hdwho" id="hdTvLine">Last heard from 10:41 pm Sat 28 Nov (just now) · Samsung (Tizen)</div>' && got.indexOf('(just now)') !== -1, el.innerHTML);
    var rv = reads.filter(function (x) { return x.from === 'vp_venues'; }).pop() || { calls: [] }, rk = reads.filter(function (x) { return x.from === 'vp_screen_devices'; }).pop() || { calls: [] };
    check('it reads screen_seen_at from vp_venues for THAT venue only', JSON.stringify(rv.calls) === JSON.stringify([['select', 'id,screen_seen_at'], ['eq', 'id', VEN], ['limit', 1]]), rv);
    check('and only the kind (no device id) from the newest vp_screen_devices row for that venue', JSON.stringify(rk.calls) === JSON.stringify([['select', 'kind,last_seen_at'], ['eq', 'venue_id', VEN], ['order', 'last_seen_at', { ascending: false }], ['limit', 1]]), rk);
    answers.vp_venues = ok([{ id: VEN, screen_seen_at: null }]); el.innerHTML = 'x';
    await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW);
    check('a venue whose screen never polled shows the 30-day line', el.innerHTML.indexOf('No screen heartbeat in the last 30 days') !== -1, el.innerHTML);
    answers.vp_venues = ok([{ id: VEN, screen_seen_at: '2026-11-28T11:42:00Z' }]);
    answers.vp_screen_devices = function () { return Promise.reject(new Error('down')); }; el.innerHTML = 'x';
    await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW);
    check('the kind read fails: the time line still shows, without a kind', el.innerHTML.indexOf('>Last heard from 9:42 pm Sat 28 Nov (1 h ago)</div>') !== -1, el.innerHTML);
    answers.vp_screen_devices = ok([SAM]);
    var threw = null; el.innerHTML = 'x';
    answers.vp_venues = function () { return Promise.reject(new Error('network down')); };
    try { await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW); } catch (e) { threw = e; }
    check('a rejected heartbeat read: nothing at all in the block, and the ticket does not break', threw === null && el.innerHTML === '', [String(threw), el.innerHTML]);
    answers.vp_venues = function () { return Promise.resolve({ data: null, error: { message: 'permission denied' } }); }; el.innerHTML = 'x';
    await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW);
    check('a read that answers with an error: nothing at all too', el.innerHTML === '', el.innerHTML);
    answers.vp_venues = ok([]); el.innerHTML = 'x';
    await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW);
    check('no venue row (RLS hid it from this login): nothing, never "no heartbeat"', el.innerHTML === '', el.innerHTML);
    TW.VP = { getClient: function () { throw new Error('not signed in'); } }; el.innerHTML = 'x'; threw = null;
    try { await TV.fill({ brand: 'venueplay', venue_id: VEN }, el, NOW); } catch (e) { threw = e; }
    check('no database client at all: nothing, and no throw', threw === null && el.innerHTML === '', [String(threw), el.innerHTML]);
    TW.VP = { getClient: fakeClient }; answers.vp_venues = ok([{ id: VEN, screen_seen_at: '2026-11-28T11:42:00Z' }]);
    var before = reads.length; el.innerHTML = 'untouched';
    await TV.fill({ brand: 'partyplay', venue_id: VEN }, el, NOW);
    check('a PartyPlay ticket gets no TV block and no read', !TV.wanted({ brand: 'partyplay', venue_id: VEN }) && el.innerHTML === 'untouched' && reads.length === before);
    await TV.fill({ brand: 'venueplay', venue_id: null }, el, NOW);
    check('a ticket with no venue gets no TV block and no read either', !TV.wanted({ brand: 'venueplay', venue_id: null }) && TV.wanted({ brand: 'venueplay', venue_id: VEN }) && el.innerHTML === 'untouched' && reads.length === before);

    /* THE RACE (review row 208, SHOULD 1). Ticket A opens and its read is slow; ticket B opens and redraws the panel
       (a new #hdTv); B's read answers; THEN A's answer arrives. A must land on A's old, detached node, never under B.
       Loaded into a page whose #hdTv is whatever the panel holds right now, so a fill that looks #hdTv up again goes red. */
    var cur = null, RW = { document: { getElementById: function (id) { return id === 'hdTv' ? cur : null; }, addEventListener: function () {}, querySelector: function () { return null; } },
      location: { hash: '' }, addEventListener: function () {}, navigator: {}, VPTvType: TW.VPTvType, VP: { getClient: fakeClient } };
    (new Function('window', 'setTimeout', readFile('venueplay/app/vp-helpdesk-hq.js')))(RW, function () {});
    var RTV = RW.VPHelpdesk._tv, VA = 'aaaaaaaa-0000-0000-0000-000000000001', VB = 'bbbbbbbb-0000-0000-0000-000000000002', releaseA = null;
    answers.vp_venues = function (calls) {
      if (calls[1][2] === VA) return new Promise(function (res) { releaseA = function () { res({ data: [{ id: VA, screen_seen_at: '2026-11-28T06:00:00Z' }], error: null }); }; });
      return Promise.resolve({ data: [{ id: VB, screen_seen_at: '2026-11-28T12:41:50Z' }], error: null });
    };
    var elA = { innerHTML: '' }; cur = elA;
    var pA = RTV.fill({ brand: 'venueplay', venue_id: VA }, elA, NOW);
    var elB = { innerHTML: '' }; cur = elB;
    await RTV.fill({ brand: 'venueplay', venue_id: VB }, elB, NOW);
    var bLine = elB.innerHTML;
    if (releaseA) releaseA(); await pA;
    check('a slow answer for ticket A never paints under ticket B (switching tickets fast)', bLine.indexOf('(just now)') !== -1 && elB.innerHTML === bLine && elA.innerHTML.indexOf('4:00 pm Sat 28 Nov') !== -1, [elB.innerHTML, elA.innerHTML]);

    var src = readFile('venueplay/app/vp-helpdesk-hq.js');
    check('the ticket side panel holds the TV block under Who, and fills it once the ticket is drawn', /<\/span><\/div>" \+\s*\n\s*\(tvWanted\(t\) \? '<div id="hdTv"><\/div>' : ""\) \+\s*\n\s*'<div class="lblk">Their other tickets/.test(src) && /\$\("hdtBrand"\)\.value = t\.brand;\s*\n\s*tvFill\(t, \$\("hdTv"\)\);/.test(src));
  })();

  check('the service worker has no fetch handler, so it can never get between a page and the network', !/addEventListener\(\s*["']fetch["']/.test(readFile('venueplay/app/vp-help-sw.js')));

  print('ONE WIDGET, TWO SITES; AND THE WORDS');
  check('partyplay/lib/vp-help.js is byte for byte venueplay/app/vp-help.js', readFile('partyplay/lib/vp-help.js') === readFile('venueplay/app/vp-help.js'));
  /* Every saved reply HQ starts with is lowercase venueplay, even at the start of a sentence (Dean, 4 Nov 2026). */
  (function () { var hq = readFile('venueplay/app/vp-helpdesk-hq.js') || '', bodies = hq.match(/body: "(?:[^"\\]|\\.)*"/g) || [];
    check('the saved replies HQ starts with (' + bodies.length + ') never say "VenuePlay" in capitals', bodies.length >= 5 && !bodies.some(function (x) { return /VenuePlay/.test(x); }),
          bodies.filter(function (x) { return /VenuePlay/.test(x); }).map(function (x) { return x.slice(0, 80); })); })();
  var VPF = JSON.parse(readFile('venueplay/data/help-faq.json')), PPF = JSON.parse(readFile('partyplay/data/help-faq.json'));
  check('the venueplay FAQ has its patron and venue sections', VPF.patron.items.length >= 6 && VPF.venue.items.length >= 6);
  check('the PartyPlay FAQ has its guest and host sections', PPF.guest.items.length >= 5 && PPF.host.items.length >= 5);
  function words(f) { var out = []; ['patron', 'venue', 'guest', 'host'].forEach(function (k) { (f[k] && f[k].items || []).forEach(function (i) { out.push(i.q + ' ' + i.a); }); }); return out.join('\n'); }
  var allWords = words(VPF) + '\n' + words(PPF);
  check('no long dashes anywhere in either FAQ', !/[\u2013\u2014]/.test(allWords));
  check('never "roster"; it is your members list', !/roster/i.test(allWords) && /members list/.test(words(VPF)));
  check('never "the ACT"', !/\bthe ACT\b/.test(allWords));
  var claim = VPF.patron.items.filter(function (i) { return /BINGO/.test(i.q); })[0];
  check('a bingo prize is claimed from the host, never the bar', claim && /claimed from the host, never the bar/.test(claim.a) && !/claim[^.]*from the bar/i.test(allWords.replace('never the bar', '')), claim && claim.a);
  check('each Help panel names its own support address', VPF.support_email === 'support@venueplay.com.au' && PPF.support_email === 'support@partyplay.com.au' && /support@venueplay\.com\.au/.test(words(VPF)) && /support@partyplay\.com\.au/.test(words(PPF)));

  print('WHICH VENUE: THE SOFT MATCH, AND A SALES ENQUIRY NAMES ITS VENUE (29 Oct 2026)');
  world();
  DB.vp_venues[0].postcode = '4224'; DB.vp_venues[1].postcode = '4217';
  DB.vp_venues.push({ id: U(103), name: 'The Royal Hotel', founding_id: 'fC', slug: 'royal-hotel-sydney', join_code: 'RYS111', postcode: '2000', status: 'active', created_at: '2026-01-03T00:00:00Z' });
  var VM = function (body, ip) { return call(helpVenueMatchRoute, null, Object.assign({ brand: 'venueplay', device: 'vm-' + (ip || 1) }, body), { ip: ip || 40 }); };
  r = await VM({ venue: 'ryl234' });
  check('a join code typed into the box is that venue, by name', r.status === 200 && r.body.match === 'The Royal Hotel', r);
  check('and the answer is the NAME and nothing else: no id, code or postcode', Object.keys(r.body).join() === 'match' && JSON.stringify(r.body).indexOf(VA) === -1 && !/RYL234|4224/.test(JSON.stringify(r.body)), r.body);
  check('a live session’s code finds its venue too', (await VM({ venue: 'RYL234' })).body.match === 'The Royal Hotel' && (DB.vp_sessions.push({ id: U(202), venue_id: VB, join_code: 'LIVE77', status: 'lobby' }), (await VM({ venue: 'live77' })).body.match === 'The Anchor'));
  check('a whole name, any case, is matched', (await VM({ venue: 'the ANCHOR' })).body.match === 'The Anchor');
  check('part of a name is not ("Anchor")', (await VM({ venue: 'Anchor' })).body.match === null);
  check('a name two venues share is NOT matched on its own', (await VM({ venue: 'The Royal Hotel' })).body.match === null);
  check('the postcode picks one of them', (await VM({ venue: 'The Royal Hotel', place: '2000' })).body.match === 'The Royal Hotel' && (await VM({ venue: 'The Royal Hotel', place: '4224' })).body.match === 'The Royal Hotel');
  check('so does a suburb in the venue’s link, typed in the same box', (await VM({ venue: 'The Royal Hotel, Sydney' })).body.match === 'The Royal Hotel');
  check('a postcode that matches neither is no match', (await VM({ venue: 'The Royal Hotel', place: '3000' })).body.match === null);
  check('one venue by the name, but a postcode that says otherwise: no match', (await VM({ venue: 'The Anchor', place: '4000' })).body.match === null);
  check('wildcards typed into the box match nothing ("*", "%")', (await VM({ venue: 'The*' })).body.match === null && (await VM({ venue: '%%%%' })).body.match === null && (await VM({ venue: 'The Anch_r' })).body.match === null);
  check('PartyPlay asks nothing (it has no venues)', (await VM({ venue: 'The Anchor', brand: 'partyplay' })).body.match === null);
  var vmHits = 0, vmSlow = null;
  for (var vi = 0; vi < 45; vi++) { var vr = await call(helpVenueMatchRoute, null, { brand: 'venueplay', venue: 'The Anchor', device: 'flood-' + vi }, { ip: 77 }); if (vr.status === 200 && vr.body.match) vmHits++; else if (!vmSlow) vmSlow = vr; }
  check('the lookup is rate-limited per network: 40 in ten minutes, then nothing is looked up', vmHits === 40 && vmSlow && vmSlow.status === 429 && vmSlow.body.match === null, [vmHits, vmSlow]);
  var vmDev = 0;
  for (var vd = 0; vd < 35; vd++) { var vr2 = await call(helpVenueMatchRoute, null, { brand: 'venueplay', venue: 'The Anchor', device: 'one-phone' }, { ip: 100 + vd }); if (vr2.status === 200 && vr2.body.match) vmDev++; }
  check('and per device: 30, whichever network it is on', vmDev === 30, vmDev);

  var SALES = { brand: 'venueplay', kind: 'sales', name: 'Kim', email: 'kim@commercial.com.au', phone: '', message: 'Can we try trivia on Thursdays?',
                venue_name: 'The Commercial Hotel', locality: 'Murwillumbah', venue_site: 'commercialhotel.com.au', device: 's-1' };
  r = await call(helpPublicTicket, null, SALES);
  t = r.body && T(r.body.ticket_no);
  check('a sales enquiry keeps its venue, suburb and website as FIELDS (migration 129)', r.status === 200 && t && t.category === 'sales' && t.lead_venue_name === 'The Commercial Hotel' && t.lead_locality === 'Murwillumbah' && t.lead_website === 'commercialhotel.com.au', t);
  check('and in the message and subject, for a person reading it', t && /^Venue: The Commercial Hotel\nSuburb or postcode: Murwillumbah\nWebsite: commercialhotel\.com\.au\n\nCan we try/.test(t.message) && /^Enquiry from The Commercial Hotel, Murwillumbah: /.test(t.subject), t && [t.subject, t.message]);
  check('a venue we do not have is left unmatched', t && t.venue_id === null && !('venue_matched_by' in t), t);
  var before = DB.vp_help_tickets.length;
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { locality: '', device: 's-2', email: 's2@example.com' }));
  check('the suburb or postcode is required on the enquiry form', r.status === 400 && /suburb or postcode/.test(r.body.error), r);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { venue_name: ' ', device: 's-3', email: 's3@example.com' }));
  check('and so is the venue name', r.status === 400, r);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { venue_site: 'javascript:alert(1)', device: 's-4', email: 's4@example.com' }));
  check('a website that is not a website is refused', r.status === 400 && /website/.test(r.body.error), r);
  check('refused enquiries made no tickets', DB.vp_help_tickets.length === before, DB.vp_help_tickets.length - before);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { venue_name: 'the royal hotel', locality: '4224', venue_site: '', device: 's-5', email: 's5@example.com' }));
  t = r.body && T(r.body.ticket_no);
  check('an enquiry from a venue we DO have attaches it, by name and postcode', r.status === 200 && t && t.venue_id === VA && t.venue_matched_by === 'name' && !t.lead_website, t);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { code: '', venue: 'somewhere else', venue_id: VB, game: '', device: 'p-x', email: 'px@example.com' }));
  t = r.body && T(r.body.ticket_no);
  check('a venue_id the page sends is ignored: only the Worker’s own match attaches a venue', r.status === 200 && t && t.venue_id === null, t);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'p-room', email: 'proom@example.com' }));
  t = r.body && T(r.body.ticket_no);
  check('a phone with a room code still matches by the room, and says so', t && t.venue_id === VA && t.venue_matched_by === 'room' && t.room_code === 'RYL234', t);
  NO_MIG129 = true;
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { device: 's-6', email: 's6@example.com' }));
  t = r.body && T(r.body.ticket_no);
  NO_MIG129 = false;
  check('before migration 129 runs, the enquiry is still made, without the fields, and the venue is in the message', r.status === 200 && t && !('lead_venue_name' in t) && /^Venue: The Commercial Hotel\nSuburb or postcode: Murwillumbah/.test(t.message), [r, t]);
  var srcHT = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var mig = readFile('venueplay-backend/supabase/venueplay-129-help-ticket-lead-fields.sql');
  check('every field the Worker writes is a column migration 129 adds', ['lead_venue_name', 'lead_locality', 'lead_website', 'venue_matched_by'].every(function (c) { return new RegExp('add column if not exists ' + c + '\\b').test(mig) && srcHT.indexOf('extra.' + c + ' =') !== -1; }));

  print('THE PROSPECT AUTOPILOT READS AND ANSWERS WEBSITE SALES ENQUIRIES (Dean, 2 Nov 2026)');
  world();
  /* THE WORKER'S LOOKBACK READS THE SUITE'S CLOCK, NOT THE MACHINE'S (14 Nov 2026). The fake database stamps tickets
     from the fixed fixture clock (2026-10-19), and /autopilot/help/sales-tickets reads only the last
     VPA_WEB_LOOKBACK_DAYS (30) days of Date.now(). On the machine's clock that floor passed the fixture on 14 Nov
     2026 and the section went red with no product change. For this section Date.now() is the fixture clock (plus
     the suite's own three-hour steps), so it passes on any real date; restored at the end of the section. */
  var __machineNow = Date.now;
  Date.now = function () { return clock + __shift; };
  check('this section runs on the fixture clock, not the machine\'s (the 30-day lookback is measured from the tickets\' own time)',
        Date.now() - clock === __shift, [new Date(Date.now()).toISOString(), new Date(clock).toISOString(), __shift]);
  var APKEY = 'ap-' + 'q'.repeat(40);
  ENV.PROSPECT_AUTOPILOT_KEY = APKEY;
  function apReq(path, body, key) { var h = { 'Content-Type': 'application/json' }; if (key !== null) h['X-Autopilot-Key'] = key === undefined ? APKEY : key;
    return { url: 'https://api.example' + path, method: body ? 'POST' : 'GET', headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
  async function ap(fn, path, body, key) { try { return await fn(apReq(path, body, key), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
  r = await call(handleContact, null, { name: 'Mick Jones', email: 'Mick@ShipInn.com.au', phone: '0400 111 222', message: 'Keen to hear more about trivia nights.' });
  var webT = T(r.body.ticket_no);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { device: 'ap-1', email: 'sue@commercial.com.au' }));
  var helpT = T(r.body.ticket_no);
  await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'ap-2', email: 'player@example.com' }));
  await call(helpPublicTicket, null, { brand: 'partyplay', kind: 'sales', name: 'Pat', email: 'pat2@example.com', message: 'Party for 30?', device: 'ap-3' });
  var lst = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets?since=2000-01-01T00:00:00Z');
  var nos = lst.body && lst.body.tickets ? lst.body.tickets.map(function (x) { return x.ticket_no; }) : null;
  check('the autopilot reads the venueplay website sales tickets (both forms), and no patron or PartyPlay ticket', lst.status === 200 && nos && nos.join() === [webT.ticket_no, helpT.ticket_no].join(), [lst.status, nos, lst.body && lst.body.error]);
  /* The 30-day floor itself (14 Nov 2026): a website sale from 31 days back on the same clock is not handed over,
     even though the Mac asked from the year 2000. Taken out again so the history checks below see what they did. */
  var oldSale = Object.assign({}, webT, { id: U(7777), ticket_no: 7777, created_at: new Date(Date.now() - 31 * 86400000).toISOString() });
  DB.vp_help_tickets.push(oldSale);
  var lstOld = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets?since=2000-01-01T00:00:00Z');
  var nosOld = lstOld.body && lstOld.body.tickets ? lstOld.body.tickets.map(function (x) { return x.ticket_no; }) : null;
  check('a website sale older than 30 days is not handed to the autopilot, whatever "since" the Mac asks for', lstOld.status === 200 && nosOld && nosOld.indexOf(7777) === -1 && nosOld.indexOf(webT.ticket_no) !== -1, [lstOld.status, nosOld]);
  DB.vp_help_tickets = DB.vp_help_tickets.filter(function (x) { return x !== oldSale; });
  var w0 = lst.body.tickets[0], w1 = lst.body.tickets[1];
  check('each comes with what the Mac needs: name, email, phone, message, and none replied to yet, no earlier tickets', w0 && w0.contact_name === 'Mick Jones' && w0.contact_email === 'mick@shipinn.com.au' && w0.contact_phone === '0400 111 222' && /trivia nights/.test(w0.message) && w0.staff_replies === 0 && w0.earlier_tickets.length === 0, w0);
  check('the help page form also gives the venue, the suburb and the website', w1 && w1.lead_venue_name === 'The Commercial Hotel' && /Murwillumbah/.test(w1.lead_locality), w1);
  var noKey = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets', null, null), badKey = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets', null, 'wrong-' + 'x'.repeat(40));
  var noKeyR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: webT.id, body: 'x'.repeat(100) }, null);
  check('no key, or the wrong key: refused, nothing read and nothing sent', noKey.status === 401 && badKey.status === 401 && noKeyR.status === 401 && !/mick/i.test(JSON.stringify([noKey.body, badKey.body])), [noKey.status, badKey.status, noKeyR.status]);
  var offKey = ENV.PROSPECT_AUTOPILOT_KEY; ENV.PROSPECT_AUTOPILOT_KEY = '';
  var off = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets', null, '');
  ENV.PROSPECT_AUTOPILOT_KEY = offKey;
  check('no key set on the Worker: the routes are off (503), never "any key will do"', off.status === 503, off.status);
  var one = await ap(vpaAutopilotHelpTicket, '/autopilot/help/ticket?id=' + webT.id);
  var pat = DB.vp_help_tickets.filter(function (x) { return x.category === 'patron_support'; })[0];
  var notSale = await ap(vpaAutopilotHelpTicket, '/autopilot/help/ticket?id=' + pat.id);
  check('one ticket again by id; a ticket that is not a website sale is not served', one.status === 200 && one.body.ticket.ticket_no === webT.ticket_no && notSale.status === 404, [one.status, notSale.status]);
  var REPLY = 'Hi Mick,\n\nThanks for filling in the form on our website. In short: venueplay turns the TV you already have into a games night.\n\nCheers,';
  sent.length = 0;
  var rp = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: webT.id, body: REPLY, signer: 'Dean' });
  var m = sent.filter(function (x) { return x.to && x.to.join() === 'mick@shipinn.com.au'; })[0];
  var nts = notesOf(T(webT.ticket_no)).filter(function (n) { return n.kind === 'reply'; });
  check('the reply goes through the help desk: from hello@send, Reply-To hello@, to them, with the ticket reference in the subject', rp.status === 200 && m && /<hello@send\.venueplay\.com\.au>/.test(m.from) && m.reply_to === 'hello@venueplay.com.au' && /\(ticket \d+, ref [A-Z2-9]{4}-[A-Z2-9]{4}\)$/.test(m.subject), [rp, m && [m.from, m.reply_to, m.subject]]);
  check('signed Dean in the help desk signature, with no second sign-off under its own "Cheers,"', m && /Dean<\/strong>/.test(m.html) && !/Kind regards,/.test(m.html) && m.html.indexOf('Cheers,') !== -1, m && m.html.slice(-1200));
  check('the reply is on the ticket as a reply note, written by the autopilot, and the ticket waits on them', nts.length === 1 && nts[0].body === REPLY && /^Prospect autopilot, signed Dean \(from hello@venueplay\.com\.au to mick@shipinn\.com\.au\)$/.test(nts[0].author) && T(webT.ticket_no).status === 'waiting', [nts, T(webT.ticket_no).status]);
  sent.length = 0;
  var again = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: webT.id, body: REPLY, signer: 'Dean' });
  check('a second reply on the same ticket is refused (someone has replied), and nothing is sent', again.status === 409 && again.body.answered === true && sent.length === 0, again);
  var facts = await ap(vpaAutopilotHelpTicket, '/autopilot/help/ticket?id=' + webT.id);
  check('and the ticket now says it has a staff reply, so the Mac holds anything still queued', facts.body.ticket.staff_replies === 1 && facts.body.ticket.last_staff_reply_at, facts.body.ticket);
  r = await call(handleContact, null, { name: 'Mick', email: 'mick@shipinn.com.au', message: 'Following up on my enquiry.' });
  lst = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets?since=2000-01-01T00:00:00Z');
  var w2 = lst.body.tickets.filter(function (x) { return x.ticket_no === r.body.ticket_no; })[0];
  check('a second enquiry from the same address carries the earlier ticket, so the Mac sees the history', w2 && w2.earlier_tickets.length === 1 && w2.earlier_tickets[0].ticket_no === webT.ticket_no, w2);
  sent.length = 0;
  var w2r = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: w2.id, body: REPLY.replace(/Cheers,$/, 'Cheers,\nthe venueplay team'), signer: 'Harry Finch' });
  var w2m = sent.filter(function (x) { return x.to && x.to.join() === 'mick@shipinn.com.au'; })[0];
  var w2n = notesOf(T(w2.ticket_no)).filter(function (n) { return n.kind === 'reply'; })[0];
  check('an autopilot reply signed in its own body ("Cheers," / "the venueplay team") with signer Harry Finch: the email shows ONE name, and the ticket note records the name the email SHOWED (not Harry)', w2r.status === 200 && w2m && !/Harry/.test(w2m.text) && !/Kind regards,/.test(w2m.text) && /^Prospect autopilot, signed the venueplay team \(from /.test((w2n || {}).author || ''), [w2r.status, w2n && w2n.author, w2m && w2m.text.slice(-300)]);
  var shortR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: 'Hi' });
  var dashR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: REPLY + ' — ok' });
  var fillR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: REPLY + ' {first_name}' });
  var patR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: pat.id, body: REPLY });
  check('a reply too short, with a long dash, a fill-in left in, or to a ticket that is not a website sale: refused, nothing sent', shortR.status === 400 && dashR.status === 400 && fillR.status === 400 && patR.status === 404 && notesOf(T(helpT.ticket_no)).filter(function (n) { return n.kind === 'reply'; }).length === 0, [shortR.status, dashR.status, fillR.status, patR.status]);
  T(helpT.ticket_no).status = 'closed';
  var closedR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: REPLY });
  T(helpT.ticket_no).status = 'new'; T(helpT.ticket_no).contact_typed = true;
  var typedR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: REPLY });
  T(helpT.ticket_no).contact_typed = false;
  check('a closed ticket, or an address HQ typed in: refused', closedR.status === 409 && typedR.status === 409, [closedR.status, typedR.status]);
  FAIL['vp_help_ticket_notes:GET'] = 5;
  var blip = await ap(vpaAutopilotHelpTickets, '/autopilot/help/sales-tickets?since=2000-01-01T00:00:00Z');
  var blipR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: helpT.id, body: REPLY });
  FAIL = {};
  check('a database blip is a 503, never a list that looks like "no replies yet", and no reply goes', blip.status === 503 && blipR.status === 503 && !blip.body.tickets, [blip.status, blipR.status]);
  sent.length = 0;
  var hq = await call(helpAdminReply, ADMIN, { id: helpT.id, body: 'Hi Sue, thanks for your enquiry. Happy to help.', send_anyway: true });
  check('HQ\'s own Reply still works through the same one sender, and is noted as Dean\'s', hq.status === 200 && sent.length === 1 && notesOf(T(helpT.ticket_no)).some(function (n) { return n.kind === 'reply' && /^Dean \(from hello@venueplay\.com\.au to /.test(n.author); }), [hq, notesOf(T(helpT.ticket_no))]);

  Date.now = __machineNow;   // the section above held the fixture clock; the rest of the suite is as before

  print('AUTO-SOLVE: THE SALES TICKET CLOSES ITSELF ONCE THE PROSPECT IS ANSWERED (Dean, 3 Nov 2026)');
  world();
  await inbound('hello@help.partyplay.com.au', mail({ mid: '<as1@x>', from: 'Instantly <notifications@nt1.instantly.ai>',
    subject: 'drinks@pausebar.com.au may have sent a positive reply', body: 'Hi Dean,\r\n\r\nIt looks like you have a sales opportunity in the Unibox, go check it out!' }));
  var asInst = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  await inbound('hello@help.partyplay.com.au', mail({ mid: '<as2@x>', from: 'Instantly <notifications@nt1.instantly.ai>',
    subject: 'bigdrinks@pausebar.com.au may have sent a positive reply', body: 'go check it out' }));
  var asOther = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  r = await call(handleContact, null, { name: 'Mick Jones', email: 'Mick@ShipInn.com.au', phone: '', message: 'Keen to hear more about trivia nights.' });
  var asWeb = T(r.body.ticket_no);
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { device: 'as-p', email: 'drinks@pausebar.com.au' }));
  var asPatron = T(r.body.ticket_no);
  check('set up: the Instantly alert is an open venueplay sales ticket', asInst.category === 'sales' && asInst.brand === 'venueplay' && asInst.status === 'new', [asInst.category, asInst.brand, asInst.status]);
  var asAt = new Date(Date.parse(DB.vp_help_tickets[DB.vp_help_tickets.length - 1].created_at) + 1000).toISOString();
  NOW(); NOW();
  await inbound('hello@help.partyplay.com.au', mail({ mid: '<as3@x>', from: 'Instantly <notifications@nt1.instantly.ai>',
    subject: 'drinks@pausebar.com.au may have sent a positive reply', body: 'they wrote back' }));
  var asLater = DB.vp_help_tickets[DB.vp_help_tickets.length - 1];
  var asNo = await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['drinks@pausebar.com.au'], outcome: 'sent', at: asAt }, null);
  check('no key: refused, nothing closed', asNo.status === 401 && asInst.status === 'new', asNo.status);
  check('an outcome that is not sent, no, stop or ignore is refused', (await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['drinks@pausebar.com.au'], outcome: 'maybe', at: asAt })).status === 400);
  check('Instantly\'s own address is never a prospect: refused', (await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['notifications@nt1.instantly.ai'], outcome: 'sent', at: asAt })).status === 400);
  var asOk = await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['Drinks@PauseBar.com.au', 'drinks@pausebar.com.au'], outcome: 'sent', at: asAt });
  check('the reply sent: the Instantly alert naming that prospect closes by itself', asOk.status === 200 && asOk.body.solved.join() === String(asInst.ticket_no) && T(asInst.ticket_no).status === 'closed' && !!T(asInst.ticket_no).closed_at, [asOk, T(asInst.ticket_no).status]);
  var asNote = notesOf(T(asInst.ticket_no)).filter(function (n) { return /^Solved automatically/.test(n.body); });
  check('with a note on the ticket: "Solved automatically: reply sent <time>", by the autopilot', asNote.length === 1 && /^Solved automatically: reply sent \d{1,2} [A-Z][a-z]{2} 20\d\d, \d{1,2}:\d\d[ap]m\. Status: new to closed$/.test(asNote[0].body) && asNote[0].author === 'Prospect autopilot' && asNote[0].kind === 'change', asNote);
  check('an alert for a DIFFERENT address that merely contains it (bigdrinks@) stays open', T(asOther.ticket_no).status === 'new');
  check('a player ticket from the same address stays open (only sales tickets are solved)', T(asPatron.ticket_no).status === 'new');
  check('an alert made AFTER the reply went (they wrote back) stays open, and so buzzes as usual', T(asLater.ticket_no).status === 'new', T(asLater.ticket_no).status);
  var asHandled = await helpPushHandled(ENV, [asInst.ticket_no, asOther.ticket_no]);
  check('and its phone alert moves on: the peek now reports it handled, the other one not', asHandled.join() === String(asInst.ticket_no), asHandled);
  var asTwice = await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['drinks@pausebar.com.au'], outcome: 'sent', at: asAt });
  check('solving again (a retry) closes nothing more and writes no second note', asTwice.status === 200 && asTwice.body.solved.length === 0 && notesOf(T(asInst.ticket_no)).filter(function (n) { return /^Solved automatically/.test(n.body); }).length === 1, asTwice.body);
  var asStop = await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['mick@shipinn.com.au'], outcome: 'stop', at: asAt });
  var asStopNote = notesOf(T(asWeb.ticket_no)).filter(function (n) { return /^Solved automatically/.test(n.body); })[0];
  check('Stop solves a website-form ticket by its contact address, and the note says Stop and that nothing was sent', asStop.body.solved.join() === String(asWeb.ticket_no) && asStopNote && /^Solved automatically: Dean tapped Stop \(not a venue\), nothing was sent \(/.test(asStopNote.body), [asStop.body, asStopNote]);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { device: 'as-no', email: 'no-thanks@hotel.example.com.au' }));
  var asNoT = T(r.body.ticket_no);
  r = await call(helpPublicTicket, null, Object.assign({}, SALES, { device: 'as-ig', email: 'ignore-me@hotel.example.com.au' }));
  var asIgT = T(r.body.ticket_no);
  var asNoAt = new Date(Date.parse(asIgT.created_at) + 1000).toISOString();
  await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['no-thanks@hotel.example.com.au'], outcome: 'no', at: asNoAt });
  await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['ignore-me@hotel.example.com.au'], outcome: 'ignore', at: asNoAt });
  var nNote = notesOf(T(asNoT.ticket_no)).filter(function (n) { return /^Solved automatically/.test(n.body); })[0], iNote = notesOf(T(asIgT.ticket_no)).filter(function (n) { return /^Solved automatically/.test(n.body); })[0];
  check('No and Ignore solve it too, each note saying which', T(asNoT.ticket_no).status === 'closed' && T(asIgT.ticket_no).status === 'closed' && nNote && /Dean tapped No on the autopilot review, nothing was sent/.test(nNote.body) && iNote && /Dean tapped Ignore, nothing was sent/.test(iNote.body), [nNote, iNote]);
  FAIL['vp_help_tickets:GET'] = 1;
  var asDown = await ap(vpaAutopilotHelpSolve, '/autopilot/help/solve', { emails: ['bigdrinks@pausebar.com.au'], outcome: 'sent', at: asAt });
  FAIL['vp_help_tickets:GET'] = 0;
  check('if the help desk cannot be read it says so (503, so the Mac tries again), never "nothing to solve"', asDown.status === 503 && T(asOther.ticket_no).status === 'new', asDown);
  check('a time with no zone is read as Brisbane time', vpaBneWords(Date.parse('2026-11-03T04:15:00Z')) === '3 Nov 2026, 2:15pm', vpaBneWords(Date.parse('2026-11-03T04:15:00Z')));

  print('THE AUTO REPLY WORDS (Dean, 2 Nov 2026): THE GAME-ON LINE FOR VENUES ONLY, A KNOWN PROSPECT GETS NONE');
  world();
  function ackText(cat, pp) { return helpPlainFromHtml(helpAckHtml({ brand: pp ? 'partyplay' : 'venueplay', category: cat, contact_name: 'Sam Smith', ticket_no: 1042, reply_token: 'abcdEFGH1234ijkl' })); }
  var HOURS = 'Monday to Friday, 9am to 5pm (Brisbane time)';   // INBOX 841: wherever the number is shown to a customer, the hours come with it
  /* Main 1181 (b), 7 Dec 2026 (reports/a8-mac-and-b3-7dec.md B7): the number once, in the one help line, in the ack's body; the
     game-on sentence keeps its key and points at that number, and the signature's P line is gone from the ack. */
  var ONE = 'Need a hand? Call us on 07 5228 3667, ' + HOURS + '.';
  var GAME = 'If a game is on right now and something has gone wrong, call that number and press 2.';
  function oneNumber(x) { return (x.match(/07 5228 3667/g) || []).length === 1 && x.indexOf(ONE) !== -1 && !/\nP 07 5228 3667/.test(x); }
  var aSales = ackText('sales'), aAcc = ackText('accounts'), aVen = ackText('venue_support'), aPat = ackText('patron_support'), aGen = ackText('general'), aPp = ackText('sales', true);
  check('the acknowledgement is signed "The venueplay team" for every category, never a person', [aSales, aAcc, aVen, aPat, aGen].every(function (x) { return /\nKind regards,\n\nThe venueplay team\nvenueplay\n/.test(x) && !/\bDean\b/.test(x); }), aSales);
  check('a sales enquiry (a prospect, a website form) is NOT told "if a game is on right now", and has the number once, in the one help line (no P line)', aSales.indexOf('If a game is on') === -1 && oneNumber(aSales), aSales);
  check('an accounts ticket is NOT told "if a game is on right now", and has the number once, in the one help line', aAcc.indexOf('If a game is on') === -1 && oneNumber(aAcc), aAcc);
  check('venue support (an existing venue) still gets the game-on line, under the one help line, and the number ONCE (it was twice: the game-on sentence and the P line)', aVen.indexOf(GAME) > aVen.indexOf(ONE) && aVen.indexOf(ONE) !== -1 && oneNumber(aVen), aVen);
  check('every place the ack or the signature shows the number also says the hours, and an HQ reply signature too', [aSales, aAcc, aVen].every(function (x) { return (x.match(/07 5228 3667/g) || []).length === (x.match(/Monday to Friday, 9am to 5pm \(Brisbane time\)/g) || []).length; }) && helpPlainFromHtml(helpSignatureHtml({ brand: 'venueplay', category: 'venue_support' }, 'Harry', 'support@venueplay.com.au', true)).indexOf('9am to 5pm (Brisbane time)') !== -1, [aVen]);
  check('a player, a general hello@ email and PartyPlay get no game-on line', [aPat, aGen, aPp].every(function (x) { return x.indexOf('If a game is on') === -1; }), [aPat, aGen]);
  check('main 1181: an HQ typed reply to a player (Player support) or from PartyPlay carries no number in its signature either (the ack lost its P line; a hand reply keeps the rule)',
    [helpReplyHtml({ brand: 'venueplay', category: 'patron_support', ticket_no: 1 }, 'Ask the host.', 'support@venueplay.com.au', 'Kayla'),
     helpReplyHtml({ brand: 'partyplay', category: 'venue_support', ticket_no: 2 }, 'Sorted.', 'support@partyplay.com.au', 'Kayla')].every(function (h) { return h.indexOf('5228') === -1 && h.indexOf('tel:') === -1; })
    && helpReplyHtml({ brand: 'venueplay', category: 'venue_support', ticket_no: 3 }, 'Sorted.', 'support@venueplay.com.au', 'Kayla').indexOf('tel:+61752283667') !== -1);
  check('a player (Player support), a General email from a sender we do not know and PartyPlay are shown NO number at all (main 1181: the number lives in the ack\'s help line now)', [aPat, aGen, aPp].every(function (x) { return x.indexOf('5228') === -1 && x.indexOf('Need a hand?') === -1; }), [aPat, aGen]);

  print('THE FORM, AND A KNOWN PROSPECT BY EMAIL');
  world();
  r = await call(handleContact, null, { name: 'Sam', email: 'sam@newpub.com.au', phone: '0400000000', message: 'How much is it?' });
  var formAck = sent.filter(function (m) { return m.to.join() === 'sam@newpub.com.au'; });
  check('a website FORM sales enquiry IS acknowledged, signed "The venueplay team", with no game-on line', r.status === 200 && formAck.length === 1 && formAck[0].text.indexOf('If a game is on') === -1 && /\nThe venueplay team\n/.test(formAck[0].text), formAck.map(function (m) { return m.text; }));
  sent.length = 0;
  r = await call(helpPublicTicket, null, Object.assign({}, VENUE_PUB, { device: 'v-ack', email: 'sam2@royalhotel.com.au' }));
  var venAck = sent.filter(function (m) { return m.to.join() === 'sam2@royalhotel.com.au'; });
  check('a venue_support ticket is acknowledged WITH the game-on line', venAck.length === 1 && venAck[0].text.indexOf(GAME) !== -1, venAck.map(function (m) { return m.text; }));

  var VP_ = U(150), VS_ = U(151);
  function coldWorld() {
    world();
    DB.vp_venues.push({ id: VP_, name: 'The Sirloin Club', founding_id: U(160), slug: 'sirloin', status: 'active', created_at: '2026-10-30T00:00:00Z' },
                      { id: VS_, name: 'The Signed Inn', founding_id: U(161), slug: 'signed', status: 'active', created_at: '2026-10-30T00:00:00Z' },
                      { id: U(152), name: 'Gmail Pub', founding_id: U(162), slug: 'gmailpub', status: 'active', created_at: '2026-10-30T00:00:00Z' });
    DB.venueplay_founding.push({ id: U(160), contact_email: 'owner@sirloinclub.com.au', status: 'pending' }, { id: U(161), contact_email: 'owner@signedinn.com.au', status: 'card_on_file' }, { id: U(162), contact_email: 'pubguy@gmail.com', status: 'pending' });
    DB.vp_prospects = [{ venue_id: VP_, founding_id: U(160), email: 'manager@sirloins.com.au', created_at: '2026-10-30T00:00:00Z' },
                       { venue_id: VS_, founding_id: U(161), email: 'boss@signedinn.com.au', created_at: '2026-10-30T00:00:00Z' },
                       { venue_id: U(152), founding_id: U(162), email: 'pubguy@gmail.com', created_at: '2026-10-30T00:00:00Z' }];
  }
  function toSender(addr) { return sent.filter(function (m) { return m.to.join().toLowerCase().indexOf(addr) !== -1; }); }
  function lastT() { return DB.vp_help_tickets[DB.vp_help_tickets.length - 1]; }
  function hasNote(tk, body) { return notesOf(tk).some(function (n) { return n.kind === 'change' && n.body.indexOf(body) === 0; }); }

  coldWorld();
  await inbound('support@help.venueplay.com.au', mail({ from: '"Manager" <Manager@Sirloins.com.au>', subject: 'Question', body: 'How do the slides work?', mid: '<c3@x>' }));
  t = lastT();
  check('a known prospect writing in (their address on HQ > Prospects) gets NO auto reply, even at support@', toSender('manager@sirloins.com.au').length === 0, sent.map(function (m) { return m.to; }));
  check('and it is a Sales ticket, new for HQ, on their prospect venue, noted "No auto reply: prospect"', t.category === 'sales' && t.status === 'new' && t.venue_id === VP_ && hasNote(t, 'No auto reply: prospect') && !hasNote(t, 'Acknowledgement sent'), [t, notesOf(t)]);
  check('HQ still hears about it (the staff alert goes to sales@, our own address, never to them), and the alert names their venue', sent.length === 1 && sent[0].to.join() === 'sales@venueplay.com.au' && (sent[0].subject + sent[0].text).indexOf('The Sirloin Club') !== -1, sent.map(function (m) { return [m.to, m.subject]; }));
  var lst = await call(helpAdminList, ADMIN, {});
  var got = await call(helpAdminGet, ADMIN, { id: t.id });
  check('HQ\'s list and the ticket itself say lead (shown as Interested lead); other tickets do not', lst.body.tickets.filter(function (x) { return x.id === t.id; })[0].lead === true && got.body.ticket.lead === true && lst.body.tickets.filter(function (x) { return x.id !== t.id; }).every(function (x) { return x.lead === false; }), [lst.body.tickets.map(function (x) { return [x.ticket_no, x.lead]; }), got.body.ticket && got.body.ticket.lead]);
  sent.length = 0;
  check('asked again, the prospect is still sent nothing and the note is not written twice', (await helpAcknowledge(ENV, Object.assign({}, t, { lead: { venue_id: VP_ } }))) === false && sent.length === 0 && notesOf(t).filter(function (n) { return n.body === 'No auto reply: prospect'; }).length === 1);

  coldWorld();
  await inbound('hello@help.venueplay.com.au', mail({ from: 'Bob <bob@sirloins.com.au>', to: 'hello@venueplay.com.au', subject: 'Re: quiet nights', body: 'Tell me more', mid: '<c4@x>' }));
  t = lastT();
  check('a colleague at a prospect\'s company domain is a known prospect too: nothing sent, a Sales lead, on the prospect venue', toSender('bob@sirloins.com.au').length === 0 && t.category === 'sales' && t.venue_id === VP_ && hasNote(t, 'No auto reply: prospect'), [sent.map(function (m) { return m.to; }), t]);

  coldWorld();
  await inbound('sales@help.venueplay.com.au', mail({ from: 'Kim <kim@freshpub.com.au>', subject: 'Pricing', body: 'What does it cost?', mid: '<c6@x>' }));
  t = lastT();
  var kimAck = toSender('kim@freshpub.com.au');
  check('a sales@ email from somebody who is NOT a known prospect is acknowledged, without the game-on line', kimAck.length === 1 && kimAck[0].text.indexOf('If a game is on') === -1 && !hasNote(t, 'No auto reply'), kimAck.map(function (m) { return m.text; }));

  coldWorld();
  await inbound('support@help.venueplay.com.au', mail({ from: 'Boss <boss@signedinn.com.au>', subject: 'TV blank', body: 'The TV is blank tonight', mid: '<c7@x>' }));
  t = lastT();
  check('a prospect who has SIGNED UP is a customer: support@ is acknowledged as before, with the game-on line', toSender('boss@signedinn.com.au').length === 1 && toSender('boss@signedinn.com.au')[0].text.indexOf(GAME) !== -1 && t.category === 'venue_support' && !hasNote(t, 'No auto reply'), [sent.map(function (m) { return m.to; }), t.category]);

  coldWorld();
  await inbound('support@help.venueplay.com.au', mail({ from: 'Other <someoneelse@gmail.com>', subject: 'Help', body: 'Cannot see my tickets', mid: '<c8@x>' }));
  check('a free-mail domain is never matched as a company (a prospect on gmail does not make every gmail sender one)', toSender('someoneelse@gmail.com').length === 1 && !hasNote(lastT(), 'No auto reply'), sent.map(function (m) { return m.to; }));
  coldWorld();
  await inbound('support@help.venueplay.com.au', mail({ from: 'Pub Guy <PubGuy@gmail.com>', subject: 'Hi', body: 'Interested', mid: '<c9@x>' }));
  check('but the prospect\'s own free-mail address is matched whole: no auto reply, a Sales lead', toSender('pubguy@gmail.com').length === 0 && lastT().category === 'sales' && hasNote(lastT(), 'No auto reply: prospect'), sent.map(function (m) { return m.to; }));

  coldWorld();
  r = await call(handleContact, null, { name: 'Manager', email: 'manager@sirloins.com.au', message: 'Can I see a demo?' });
  check('the website FORM is not email-in: even a known prospect who fills it in gets the acknowledgement, without the game-on line', toSender('manager@sirloins.com.au').length === 1 && toSender('manager@sirloins.com.au')[0].text.indexOf('If a game is on') === -1, sent.map(function (m) { return m.to; }));
  print('SIGNATURES (Dean, 2 Nov 2026): A CAPITAL D, AND THE SMALL PRINT SMALLER');
  world();
  check('helpSigner("dean") signs "Dean"', helpSigner(ENV, 'dean') === 'Dean', helpSigner(ENV, 'dean'));
  check('a first name after a hyphen gets its capital too: "mary-jane o\'neil" signs "Mary-Jane" (first name only, 5 Nov rule)', helpSigner(ENV, "mary-jane o'neil") === 'Mary-Jane', helpSigner(ENV, "mary-jane o'neil"));
  check('the rest of a name is left as typed ("McKenzie" stays McKenzie) and a surname is still dropped', helpSigner(ENV, 'McKenzie smith') === 'McKenzie', helpSigner(ENV, 'McKenzie smith'));
  check('a label that is not a name falls back to the team of the ticket\'s brand, never Dean, and the old HELP_SIGNER setting is not read (INBOX 1058)', helpSigner(ENV, 'dean@venueplay.com.au') === 'The venueplay team' && helpSigner(ENV, '<b>x</b>', 'partyplay') === 'The PartyPlay team' && helpSigner({ HELP_SIGNER: 'Dean' }, '') === 'The venueplay team' && helpSigner({ HELP_SIGNER: 'sue' }, '', 'venueplay') === 'The venueplay team', [helpSigner(ENV, 'dean@venueplay.com.au'), helpSigner(ENV, '<b>x</b>', 'partyplay'), helpSigner({ HELP_SIGNER: 'Dean' }, '')]);
  DB.vp_platform_admins[0].label = 'dean';
  DB.vp_help_tickets.push({ id: U(700), ticket_no: 1700, brand: 'venueplay', category: 'sales', channel: 'web_form', status: 'open', priority: 'normal', subject: 'Pricing', contact_email: 'sam@pub.com.au', contact_name: 'Sam', reply_token: 'tok12345678abcd', created_at: NOW() });
  sent.length = 0;
  r = await call(helpAdminReply, ADMIN, { id: U(700), body: 'Happy to help, Sam.' });
  check('a real HQ reply from the login labelled "dean" is signed "Dean"', r.status === 200 && sent.length === 1 && /\nKind regards,\n\nDean\nvenueplay\n/.test(sent[0].text) && !/\ndean\n/.test(sent[0].text), sent[0] && sent[0].text);
  var sigH = sent[0] ? sent[0].html : '';
  check('the small print (confidential note and the Acknowledgement of Country) is 10px, line-height 1.45, the same grey', /font-size:10px;line-height:1\.45;color:#8a8a95"><strong>CONFIDENTIAL EMAIL:/.test(sigH) && /font-size:10px;line-height:1\.45;color:#8a8a95">venueplay and The Gflam Group of Companies acknowledge/.test(sigH) && sigH.indexOf('font-size:11px;line-height:1.55') === -1, sigH.slice(-700));
  var ackH = helpAckHtml({ brand: 'venueplay', category: 'venue_support', contact_name: 'Sam', ticket_no: 1 });
  check('the acknowledgement carries the same smaller small print', /font-size:10px;line-height:1\.45;color:#8a8a95">venueplay and The Gflam/.test(ackH) && ackH.indexOf('font-size:11px;line-height:1.55') === -1);

  print('HQ TEAM: EDIT NAME (POST /admin/staff-name)');
  world();
  r = await call(vpaHandleStaffName, STAFF_ADMIN, { auth_user_id: STAFF_ADMIN, name: '  Support   Sue  ' });
  check('any admin may rename themselves (spaces tidied)', r.status === 200 && r.body.label === 'Support Sue' && DB.vp_platform_admins[1].label === 'Support Sue', r);
  r = await call(vpaHandleStaffName, STAFF_ADMIN, { auth_user_id: ADMIN, name: 'Hacked' });
  check('a staff admin may NOT rename somebody else', r.status === 403 && DB.vp_platform_admins[0].label === 'Dean', r);
  r = await call(vpaHandleStaffName, ADMIN, { auth_user_id: STAFF_ADMIN, name: 'Sue Smith', role: 'owner' });
  check('an Owner may rename anyone, and only the name changes, never the role', r.status === 200 && DB.vp_platform_admins[1].label === 'Sue Smith' && DB.vp_platform_admins[1].role === 'staff', DB.vp_platform_admins[1]);
  check('the rename is in the audit log, old and new name', (DB.vp_admin_audit || []).some(function (a) { return a.action === 'staff_renamed' && a.target === 'admin:' + STAFF_ADMIN && a.detail && a.detail.from === 'Support Sue' && a.detail.to === 'Sue Smith'; }), DB.vp_admin_audit);
  check('nobody signed in, and a login that is not HQ, are refused', (await call(vpaHandleStaffName, null, { auth_user_id: ADMIN, name: 'X' })).status === 401 && (await call(vpaHandleStaffName, OWNER_A, { auth_user_id: OWNER_A, name: 'X' })).status === 403);
  check('an empty, over-long or tag-shaped name is refused', (await call(vpaHandleStaffName, ADMIN, { auth_user_id: ADMIN, name: ' ' })).status === 400 && (await call(vpaHandleStaffName, ADMIN, { auth_user_id: ADMIN, name: new Array(42).join('a') })).status === 400 && (await call(vpaHandleStaffName, ADMIN, { auth_user_id: ADMIN, name: '<b>Dean</b>' })).status === 400 && DB.vp_platform_admins[0].label === 'Dean');
  check('a login that is not there any more is a 404, and nothing is written', (await call(vpaHandleStaffName, ADMIN, { auth_user_id: U(999), name: 'Ghost' })).status === 404 && DB.vp_platform_admins.length === 2);

  print('NEVER SIGNED "DEAN" BY DEFAULT (INBOX 1058, Dean 3 Dec 2026): no name = the team of the ticket\'s brand');
  world();
  var ppT = { brand: 'partyplay', category: 'general', ticket_no: 1500, reply_token: 'tok12345678abcd' }, vpT = { brand: 'venueplay', category: 'sales', ticket_no: 1501, reply_token: 'tok12345678abcd' };
  var ppH = helpPlainFromHtml(helpReplyHtml(ppT, 'Hi Kim,\n\nAll booked in.', 'hello@partyplay.com.au', '', [])), vpH = helpPlainFromHtml(helpReplyHtml(vpT, 'Hi Sam,\n\nDone.', 'hello@venueplay.com.au', null, []));
  check('a PartyPlay reply with no signer is signed "The PartyPlay team", never Dean', /\nThe PartyPlay team\nPartyPlay\n/.test(ppH) && !/\bDean\b/.test(ppH), ppH.slice(0, 400));
  check('a venueplay reply with no signer is signed "The venueplay team", never Dean', /\nThe venueplay team\nvenueplay\n/.test(vpH) && !/\bDean\b/.test(vpH), vpH.slice(0, 400));
  check('helpSigner with no usable name: the brand\'s team (venueplay by default, PartyPlay for a PartyPlay ticket)', helpSigner(ENV, '') === 'The venueplay team' && helpSigner(ENV, undefined, 'partyplay') === 'The PartyPlay team' && helpSigner(ENV, '   ', 'venueplay') === 'The venueplay team', [helpSigner(ENV, ''), helpSigner(ENV, undefined, 'partyplay')]);
  check('a KNOWN sender still signs with their own first name: Dean replying from HQ signs "Dean", Kayla signs "Kayla"', helpSigner(ENV, 'Dean', 'venueplay') === 'Dean' && helpSigner(ENV, 'kayla smith', 'partyplay') === 'Kayla', [helpSigner(ENV, 'Dean', 'venueplay'), helpSigner(ENV, 'kayla smith', 'partyplay')]);
  ENV.PROSPECT_AUTOPILOT_KEY = APKEY;
  r = await call(handleContact, null, { name: 'Lou Reed', email: 'lou@riverinn.com.au', message: 'Can we try trivia?' });
  var nsT = T(r.body.ticket_no); sent.length = 0;
  var nsR = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: nsT.id, body: 'Hi Lou,\n\nThanks for filling in the form on our website. venueplay turns the TV you already have into a games night.\n\nKind regards,' });
  var nsM = sent.filter(function (x) { return x.to && x.to.join() === 'lou@riverinn.com.au'; })[0], nsN = notesOf(nsT).filter(function (n) { return n.kind === 'reply'; })[0];
  check('the autopilot\'s reply with NO signer named is signed "The venueplay team", never Dean, and the note says the same', nsR.status === 200 && nsM && /The venueplay team<\/strong>/.test(nsM.html) && !/\bDean\b/.test(nsM.text) && nsN && /^Prospect autopilot, signed The venueplay team \(/.test(nsN.author), [nsR.status, nsM && nsM.text.slice(0, 300), nsN && nsN.author]);
  var srcNoComments = readFile('venueplay-backend/worker/venueplay-api-FULL.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
  var deanDefaults = srcNoComments.split('\n').filter(function (l) { return /(\|\||\?\?|\?)\s*['"`]Dean['"`]|HELP_SIGNER/.test(l); });
  check('LINT: no "|| \'Dean\'" (or ?? / ? \'Dean\') default and no HELP_SIGNER read anywhere in the billing Worker\'s code', deanDefaults.length === 0, deanDefaults);

  print('AN INSTANTLY ALERT IS AN FYI, NEVER A REPLY BOX (INBOX 1059, ticket #1070 Tottenham Hotel, 3 Dec 2026)');
  world();
  var iBefore = DB.vp_help_tickets.length;
  await inbound('hello@help.partyplay.com.au', mail({ to: 'hello@partyplay.com.au', mid: '<tott1@x>', from: 'Instantly <notifications@nt1.instantly.ai>',
    subject: 'rob@tottenhamhotel.com.au may have sent a positive reply', body: 'Hi Dean,\r\n\r\nIt looks like you have a sales opportunity in the Unibox, go check it out!\r\n\r\nFrom: rob@tottenhamhotel.com.au' }));
  var tott = DB.vp_help_tickets[iBefore];
  var fyi = tott ? notesOf(tott).filter(function (n) { return n.kind === 'change' && n.body.indexOf('Instantly alert, not the venue: ') === 0; }) : [];
  check('it is still a venueplay SALES ticket (the phone still buzzes), and it gets ONE FYI note naming the lead and where to answer them', tott && tott.brand === 'venueplay' && tott.category === 'sales' && fyi.length === 1 && fyi[0].body.indexOf('rob@tottenhamhotel.com.au replied to a cold email') !== -1 && /in Instantly or through the autopilot action email/.test(fyi[0].body) && !/[\u2014\u2013]/.test(fyi[0].body), [tott && tott.category, fyi.map(function (n) { return n.body; })]);
  var ordT = DB.vp_help_tickets.length;
  await inbound('support@help.venueplay.com.au', mail({ mid: '<ordinary-fyi@x>', from: 'Jo <jo@pub.example>' }));
  check('an ordinary email gets no Instantly note', DB.vp_help_tickets[ordT] && notesOf(DB.vp_help_tickets[ordT]).every(function (n) { return n.body.indexOf('Instantly alert') === -1; }), DB.vp_help_tickets[ordT] && notesOf(DB.vp_help_tickets[ordT]));
  sent.length = 0;
  var iR = await call(helpAdminReply, ADMIN, { id: tott.id, body: 'Hi Rob, thanks for getting back to us.' });
  var iR2 = await call(helpAdminReply, ADMIN, { id: tott.id, body: 'Hi Rob, thanks.', send_anyway: true, close: true });
  check('HQ Reply on it is REFUSED server side (409, a plain message naming the lead and Instantly), even with send anyway and close: nothing sent, no reply note, the ticket not closed',
    iR.status === 409 && iR.body.instantly_alert === true && iR.body.lead_email === 'rob@tottenhamhotel.com.au' && /a reply here would go to Instantly, not the venue\. Reply to rob@tottenhamhotel\.com\.au in Instantly or through the autopilot action email\. Nothing was sent\./.test(iR.body.error)
    && iR2.status === 409 && sent.length === 0 && notesOf(tott).every(function (n) { return n.kind !== 'reply'; }) && tott.status !== 'closed', [iR, iR2.status, sent.length, tott.status]);
  var direct = await helpSendTicketReply(ENV, tott, 'Hello', 'Dean', 'Dean', '', null);
  check('and the one send function refuses it too, whoever calls: nothing goes to notifications@nt1.instantly.ai', direct === '' && sent.length === 0 && !ALLMAIL.some(function (m2) { return /instantly\.(ai|com)/i.test((m2.to || []).join()); }), [direct, sent.length]);
  var iTyped = { id: U(901), ticket_no: 1901, brand: 'venueplay', category: 'sales', contact_email: 'joseph@support.instantly.com', subject: 'Re: chat' };
  check('any instantly.ai / instantly.com address is refused (a real subdomain too); a look-alike is not', helpReplyRefusal(iTyped) !== '' && helpIsInstantlyAddress('notifications@nt1.instantly.ai') && helpIsInstantlyAddress('a@instantly.ai')
    && !helpIsInstantlyAddress('a@notinstantly.ai') && !helpIsInstantlyAddress('a@instantly.ai.evil.example') && !helpIsInstantlyAddress('instantly.ai') && helpReplyRefusal({ contact_email: 'rob@tottenhamhotel.com.au' }) === '', helpReplyRefusal(iTyped));
  check('the lead is read from "<lead> may have sent a positive reply", else the first address that is not Instantly\'s or ours', helpInstantlyLeadEmail('rob@tottenhamhotel.com.au may have sent a positive reply', '') === 'rob@tottenhamhotel.com.au'
    && helpInstantlyLeadEmail('New lead interested', 'From notifications@nt1.instantly.ai to hello@partyplay.com.au: lead is Kim@Pub.example.') === 'kim@pub.example' && helpInstantlyLeadEmail('Lead!', 'nothing here') === '',
    [helpInstantlyLeadEmail('New lead interested', 'From notifications@nt1.instantly.ai to hello@partyplay.com.au: lead is Kim@Pub.example.')]);
  check('with no lead to name, the FYI note still says where to answer', helpInstantlyFyiNote('') === 'Instantly alert, not the venue: a lead replied to a cold email. Reply to them in Instantly or through the autopilot action email. The help desk cannot reply on this ticket: it would go to Instantly.', helpInstantlyFyiNote(''));

  print('A VENDOR\'S STATUS EMAIL IS ONE FYI, NEVER THANKED (INBOX 1070: Mobile Message, 30 Nov, tickets #1063-1068, six acknowledgements)');
  world();
  var vB = DB.vp_help_tickets.length, MM = 'Mobile Message <hello@mobilemessage.com.au>';
  var MM_NEW = '[Mobile Message Status] New Incident: Delayed delivery reports for Telstra numbers', MM_UPD = '[Mobile Message Status] Update: Delayed delivery reports for Telstra numbers';
  var vAct = [];
  /* As it really came: two notices, each mailed by their status page to three of our addresses SEPARATELY (one message per address,
     each its own Message-ID), all reaching the hello@ feed with the true To. */
  var mmTo = ['sales@venueplay.com.au', 'support@venueplay.com.au', 'hello@venueplay.com.au'];
  for (var vi = 0; vi < 3; vi++) vAct.push((await inbound('hello@help.venueplay.com.au', mail({ to: mmTo[vi], mid: '<mm-new-' + vi + '@mobilemessage.com.au>', from: MM, subject: MM_NEW, body: 'We are investigating delayed delivery reports for Telstra numbers.' }))).action);
  for (vi = 0; vi < 3; vi++) vAct.push((await inbound('hello@help.venueplay.com.au', mail({ to: mmTo[vi], mid: '<mm-upd-' + vi + '@mobilemessage.com.au>', from: MM, subject: MM_UPD, body: 'Delivery reports are now arriving; we are monitoring.' }))).action);
  var mmT = DB.vp_help_tickets.slice(vB), mmAll = ALLMAIL.filter(function (m2) { return /mobilemessage/i.test((m2.to || []).join()); });
  check('the 30 Nov scenario (2 notices x 3 addresses) is ONE ticket, venueplay Support, and NO email of any kind goes back to Mobile Message (was 6 tickets, 6 acknowledgements)',
    mmT.length === 1 && mmT[0].brand === 'venueplay' && mmT[0].category === 'venue_support' && mmT[0].status === 'new' && mmAll.length === 0 && vAct.join() === 'ticket,duplicate,duplicate,note,duplicate,duplicate',
    [mmT.length, mmT.map(function (x) { return x.category; }), mmAll.length, vAct]);
  var mmAlerts = sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'alert'; }), mmAcks = sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'ack'; });
  check('it buzzes ONCE (one staff alert for the first copy; the copies and the update raise none) and 0 acknowledgements are sent', mmAlerts.length === 1 && mmAcks.length === 0, [mmAlerts.length, mmAcks.length]);
  var mmN = mmT[0] ? notesOf(mmT[0]) : [], mmFyi = mmN.filter(function (n) { return n.kind === 'change' && n.body.indexOf('Vendor notice from Mobile Message (our SMS provider)') === 0; }), mmIn = mmN.filter(function (n) { return n.kind === 'email_in'; });
  check('it carries ONE FYI note (information only, no automatic reply) and the update is ONE note on it with the update\'s subject, no second ticket', mmFyi.length === 1 && /nobody to reply to/.test(mmFyi[0].body) && /No automatic reply was sent/.test(mmFyi[0].body) && !/[\u2014\u2013]/.test(mmFyi[0].body)
    && mmIn.length === 1 && mmIn[0].body.indexOf(MM_UPD) === 0 && /now arriving/.test(mmIn[0].body) && mmN.every(function (n) { return !/^Acknowledgement sent/.test(n.body); }), mmN.map(function (n) { return [n.kind, n.body.slice(0, 60)]; }));
  check('the same copy delivered again is a duplicate too (nothing new)', (await inbound('hello@help.venueplay.com.au', mail({ to: mmTo[0], mid: '<mm-new-0@mobilemessage.com.au>', from: MM, subject: MM_NEW }))).action === 'duplicate'
    && DB.vp_help_tickets.length === vB + 1 && notesOf(mmT[0]).length === mmN.length, [DB.vp_help_tickets.length - vB, notesOf(mmT[0]).length]);
  sent.length = 0;
  var vR = await call(helpAdminReply, ADMIN, { id: mmT[0].id, body: 'Thanks for letting us know.', send_anyway: true, close: true });
  check('HQ Reply on it is REFUSED (409 vendor_notice, plain words), even with send anyway and close: nothing sent, no reply note, not closed', vR.status === 409 && vR.body.vendor_notice === true && !vR.body.instantly_alert
    && vR.body.error === 'This ticket is a notice from Mobile Message (our SMS provider), not a person: a reply would go to their system. Nothing was sent.' && sent.length === 0 && notesOf(mmT[0]).every(function (n) { return n.kind !== 'reply'; }) && mmT[0].status !== 'closed', [vR.status, vR.body, sent.length]);
  check('and the one send function refuses it too, whoever calls', (await helpSendTicketReply(ENV, mmT[0], 'Hello', 'Dean', 'Dean', '', null)) === '' && sent.length === 0);
  var vG = await call(helpAdminGet, ADMIN, { id: mmT[0].id });
  check('HQ is told by the Worker: ticket.vendor_notice = "Mobile Message (our SMS provider)" (an ordinary ticket: empty)', vG.status === 200 && vG.body.ticket.vendor_notice === 'Mobile Message (our SMS provider)', vG.body && vG.body.ticket && vG.body.ticket.vendor_notice);
  /* UNCHANGED: a real venue writing ONE email to three of our addresses (one Message-ID, delivered three times) is one ticket and
     one acknowledgement, as before; three SEPARATE emails from a person with the same subject are three tickets (only vendors fold). */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  var vVen = [];
  for (vi = 0; vi < 3; vi++) vVen.push((await inbound('hello@help.venueplay.com.au', mail({ to: 'sales@venueplay.com.au, support@venueplay.com.au, hello@venueplay.com.au', mid: '<kim-3addr@thepub.example>', from: 'Kim <kim@thepub.example>', subject: 'Status of our delayed sign-in texts' }))).action);
  check('UNCHANGED: a venue\'s one email to 3 of our addresses = 1 ticket (Sales, as its first team address), 1 acknowledgement to the venue, no vendor note', vVen.join() === 'ticket,duplicate,duplicate' && DB.vp_help_tickets.length === vB + 1
    && DB.vp_help_tickets[vB].category === 'sales' && sent.filter(function (m2) { return m2.to.join() === 'kim@thepub.example' && m2.headers['X-VP-Help'] === 'ack'; }).length === 1 && notesOf(DB.vp_help_tickets[vB]).every(function (n) { return n.body.indexOf('Vendor notice') === -1; }), [vVen, DB.vp_help_tickets.length - vB]);
  vB = DB.vp_help_tickets.length;
  for (vi = 0; vi < 3; vi++) await inbound('hello@help.venueplay.com.au', mail({ to: mmTo[vi], mid: '<kim-sep-' + vi + '@thepub.example>', from: 'Kim <kim@thepub.example>', subject: 'Status update: our trivia night' }));
  check('UNCHANGED: three separate emails from a person, same status-like subject, stay three tickets (only a listed vendor is folded)', DB.vp_help_tickets.length === vB + 3, DB.vp_help_tickets.length - vB);
  /* The generic robot signals were already handled before 1070 (helpIgnoreEmail): pinned here so a vendor change cannot loosen them. */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  var vNo = await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<nr1@x>', from: 'Status <noreply@statuspage.example>', subject: 'Incident: API degraded' }));
  var vAs = await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<as1@x>', from: 'Ops <ops@vendor.example>', subject: 'Incident: API degraded', headers: ['Auto-Submitted: auto-generated'] }));
  check('a no-reply sender and an Auto-Submitted message make no ticket and get no acknowledgement', vNo.action === 'ignored' && vAs.action === 'ignored' && DB.vp_help_tickets.length === vB && sent.length === 0, [vNo, vAs, sent.length]);
  /* FALSE-POSITIVE GUARDS: a venue address that merely CONTAINS "notifications", a domain that contains it, and the vendor's NAME on
     a stranger's address are ordinary tickets, thanked, Reply open. */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<fp1@x>', from: 'Events <events-notifications@thepub.example>', subject: 'Status of our booking' }));
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<fp2@x>', from: 'Bookings <bookings@notificationsbar.example>', subject: 'Incident at trivia last night' }));
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<fp3@x>', from: 'Mobile Message <hello@mobilemessage-status.example>', subject: MM_NEW }));
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<fp4@x>', from: 'Mobile Message <hello@mobilemessage.com.au.evil.example>', subject: MM_NEW }));
  var fpT = DB.vp_help_tickets.slice(vB), fpAck = sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'ack'; }).map(function (m2) { return m2.to.join(); }).sort();
  check('NOT silenced: events-notifications@thepub, bookings@notificationsbar, a spoofed "Mobile Message" display name and a look-alike domain: 4 ordinary tickets, 4 acknowledgements, no vendor note, Reply allowed',
    fpT.length === 4 && fpAck.join() === 'bookings@notificationsbar.example,events-notifications@thepub.example,hello@mobilemessage-status.example,hello@mobilemessage.com.au.evil.example'
    && fpT.every(function (x) { return helpReplyRefusal(x) === '' && notesOf(x).every(function (n) { return n.body.indexOf('Vendor notice') === -1; }); }), [fpT.length, fpAck]);
  /* A PERSON at the vendor (not a notice: a reply, or no status words) is an ordinary ticket, Reply open, but never auto-thanked. */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<mmp1@x>', from: 'Sarah <sarah@mobilemessage.com.au>', subject: 'Re: your sender ID question' }));
  var mmP = DB.vp_help_tickets[vB];
  check('a person at Mobile Message answering us: an ordinary ticket (Reply allowed, no FYI), and no acknowledgement (helpAckAllowed vendor_domain)', mmP && DB.vp_help_tickets.length === vB + 1 && helpReplyRefusal(mmP) === ''
    && notesOf(mmP).every(function (n) { return n.body.indexOf('Vendor notice') === -1; }) && sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'ack'; }).length === 0
    && helpAckAllowed('sarah@mobilemessage.com.au', {}).reason === 'vendor_domain' && helpAckAllowed('kim@thepub.example', {}).ok === true, [mmP && mmP.category, sent.length]);
  vG = await call(helpAdminGet, ADMIN, { id: mmP.id });
  check('and HQ is told it is NOT a vendor notice (vendor_notice empty)', vG.status === 200 && vG.body.ticket.vendor_notice === '', vG.body && vG.body.ticket && vG.body.ticket.vendor_notice);
  /* Review of 1070 (S1, 3 Dec 2026): a PERSON at Mobile Message whose subject merely contains status / resolved / delayed / maintenance
     is NOT a notice: only a subject that STARTS with the status page's tag "[... Status]" is. Before, "Your sender ID application
     status" from jess@ was folded into a vendor FYI, Reply refused 409 even with send anyway. */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<mmj1@x>', from: 'Jess <jess@mobilemessage.com.au>', subject: 'Your sender ID application status', body: 'Hi Dean, your sender ID is approved.' }));
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<mmj2@x>', from: 'Jess <jess@mobilemessage.com.au>', subject: 'Your sender ID application status', body: 'One more thing on the sender ID.' }));
  var mmJ = DB.vp_help_tickets.slice(vB), vJG = mmJ[0] ? await call(helpAdminGet, ADMIN, { id: mmJ[0].id }) : null;
  check('review of 1070 (S1): "Your sender ID application status" from jess@mobilemessage.com.au is an ORDINARY ticket (two emails = two tickets, not folded), Reply open, no FYI, HQ told vendor_notice empty, and not acknowledged',
    mmJ.length === 2 && mmJ.every(function (x) { return helpReplyRefusal(x) === '' && notesOf(x).every(function (n) { return n.body.indexOf('Vendor notice') === -1; }); })
    && !!vJG && vJG.status === 200 && vJG.body.ticket.vendor_notice === '' && sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'ack'; }).length === 0,
    [mmJ.length, mmJ[0] && helpReplyRefusal(mmJ[0]), vJG && vJG.body && vJG.body.ticket && vJG.body.ticket.vendor_notice, sent.length]);
  var vJR = mmJ[0] ? await call(helpAdminReply, ADMIN, { id: mmJ[0].id, body: 'Thanks Jess, all good.' }) : null;
  check('review of 1070 (S1): HQ Reply to Jess is SENT (200), to jess@mobilemessage.com.au', !!vJR && vJR.status === 200 && sent.some(function (m2) { return m2.to.join() === 'jess@mobilemessage.com.au'; }), vJR && [vJR.status, vJR.body]);
  check('review of 1070 (S1): a person\'s subjects with status words are not notices; only "[... Status] ..." at the start is (the 30 Nov Telstra notice still is)',
    ['Your sender ID application status', 'Account status: action needed', 'Scheduled maintenance this Sunday', 'Your support request has been resolved', 'Quick question about delayed messages', 'Status update', 'About the [Mobile Message Status] emails']
      .every(function (x) { return !helpVendorNotice('jess@mobilemessage.com.au', x); })
    && !!helpVendorNotice('hello@mobilemessage.com.au', MM_NEW) && !!helpVendorNotice('hello@mobilemessage.com.au', MM_UPD) && !!helpVendorNotice('hello@mobilemessage.com.au', '  [Mobile Message Status] Resolved: Delayed delivery reports for Telstra numbers')
    && !!helpVendorNotice('hello@mobilemessage.com.au', '[mobile message status] Scheduled maintenance: API') && !helpVendorNotice('hello@mobilemessage.com.au', 'Re: [Mobile Message Status] Update: x'),
    ['Your sender ID application status', 'Account status: action needed'].map(function (x) { return !!helpVendorNotice('jess@mobilemessage.com.au', x); }));
  /* Review of 1058/1059 (rebase note): helpVendorOf reads the BARE address (helpBareAddress), like the Instantly test, so a display name
     or a trailing dot is handled the same way; the look-alikes and a vendor name on a stranger's address stay unmatched. */
  check('the vendor test reads the bare address: "Mobile Message <hello@mobilemessage.com.au>", a trailing dot and upper case match; look-alikes and a quoted vendor address before a stranger\'s do not',
    !!helpVendorOf('Mobile Message <hello@mobilemessage.com.au>') && !!helpVendorOf('x@mobilemessage.com.au.') && !!helpVendorOf('  Jess <X@MobileMessage.COM.AU.>  ') && !!helpVendorOf('a@status.mobilemessage.com.au.')
    && !helpVendorOf('"hello@mobilemessage.com.au" <x@evil.example>') && !helpVendorOf('x@mobilemessage.com.au.evil.com') && !helpVendorOf('x@evilmobilemessage.com.au') && !helpVendorOf('mobilemessage.com.au@evil.com')
    && !helpVendorOf('x@mobilemessage.com') && !helpVendorOf('Mobile Message <x@mobilemessage.com.au.evil.example>')
    && !!helpVendorNotice('Mobile Message <hello@mobilemessage.com.au>', MM_NEW) && helpReplyRefusal({ contact_email: 'Mobile Message <hello@mobilemessage.com.au.>', subject: MM_NEW }).indexOf('notice from Mobile Message') !== -1,
    [!!helpVendorOf('Mobile Message <hello@mobilemessage.com.au>'), !!helpVendorOf('x@mobilemessage.com.au.')]);
  check('the vendor list is the From address only, exact domain or a real subdomain; the incident is the subject without the status tag and words',
    !!helpVendorOf('hello@mobilemessage.com.au') && !!helpVendorOf('a@status.mobilemessage.com.au') && !helpVendorOf('a@notmobilemessage.com.au') && !helpVendorOf('a@mobilemessage.com.au.evil.example') && !helpVendorOf('mobilemessage.com.au')
    && helpVendorIncident(MM_NEW) === 'Delayed delivery reports for Telstra numbers' && helpVendorIncident(MM_UPD) === 'Delayed delivery reports for Telstra numbers' && helpVendorIncident('Status Update: Delayed delivery reports') === 'Delayed delivery reports'
    && helpVendorIncident('Delayed delivery reports') === 'Delayed delivery reports' && !helpVendorNotice('hello@mobilemessage.com.au', 'Re: [Mobile Message Status] Update: x') && !helpVendorNotice('hello@mobilemessage.com.au', 'Your invoice for November'),
    [helpVendorIncident(MM_NEW), helpVendorIncident('Status Update: Delayed delivery reports')]);
  sent.length = 0; vB = DB.vp_help_tickets.length;
  await inbound('hello@help.partyplay.com.au', mail({ to: 'hello@partyplay.com.au', mid: '<mm-pp@mobilemessage.com.au>', from: MM, subject: '[Mobile Message Status] New Incident: API outage' }));
  check('a Mobile Message notice that reached hello@partyplay is filed VENUEPLAY Support (the SMS account is venueplay\'s), not thanked', DB.vp_help_tickets.length === vB + 1 && DB.vp_help_tickets[vB].brand === 'venueplay' && DB.vp_help_tickets[vB].category === 'venue_support'
    && sent.filter(function (m2) { return m2.headers && m2.headers['X-VP-Help'] === 'ack'; }).length === 0, DB.vp_help_tickets[vB] && [DB.vp_help_tickets[vB].brand, DB.vp_help_tickets[vB].category]);
  world(); vB = DB.vp_help_tickets.length;   // a fresh desk: no earlier Mobile Message ticket, so the junk sorter would treat it as a stranger
  await inbound('hello@help.venueplay.com.au', mail({ to: 'support@venueplay.com.au', mid: '<mm-bulk@mobilemessage.com.au>', from: MM, subject: '[Mobile Message Status] New Incident: Portal login errors', headers: ['Feedback-ID: 1:status:mm'] }));
  check('a vendor notice that carries bulk-mail headers (Feedback-ID) is still the one FYI in Support, open, never sorted into Junk', DB.vp_help_tickets.length === vB + 1 && !DB.vp_help_tickets[vB].junk && DB.vp_help_tickets[vB].status === 'new'
    && notesOf(DB.vp_help_tickets[vB]).some(function (n) { return n.body.indexOf('Vendor notice from Mobile Message') === 0; }), DB.vp_help_tickets[vB] && [DB.vp_help_tickets[vB].junk, DB.vp_help_tickets[vB].status]);
  /* Two copies arriving at the same moment both see no ticket; the vendor key in email_message_id (unique) lets one in and the other's
     insert is refused 23505: that copy is a DUPLICATE (no ticket, no alert, no ack), even when the copy carries no Message-ID. */
  sent.length = 0; vB = DB.vp_help_tickets.length;
  var preRace = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/vp_help_tickets(\?|$)/.test(String(url)) && opts && opts.method === 'POST') { globalThis.fetch = preRace;
      return Promise.resolve({ ok: false, status: 409, text: function () { return Promise.resolve('{"code":"23505","message":"duplicate key value violates unique constraint"}'); }, json: function () { return Promise.resolve({ code: '23505' }); } }); }
    return preRace(url, opts);
  };
  var raceRaw = ['From: ' + MM, 'To: support@venueplay.com.au', 'Subject: [Mobile Message Status] New Incident: Sender ID delays', 'Content-Type: text/plain; charset=utf-8', '', 'Investigating.'].join('\r\n');
  var vRace = await inbound('hello@help.venueplay.com.au', raceRaw);
  globalThis.fetch = preRace;
  check('a copy that loses the race (its insert refused 23505 on the vendor key, and it has no Message-ID) is a duplicate: no ticket, no alert, no ack', vRace.action === 'duplicate' && DB.vp_help_tickets.length === vB && sent.length === 0, [vRace, sent.length]);
  check('Stripe and Link are NOT on the vendor-notice list (a dispute or a failed payment may need a person)', !helpVendorOf('notifications@stripe.com') && !helpVendorOf('notifications@link.com') && !helpVendorOf('notifications@nt1.instantly.ai'));

  print('THE RESEND ID OF EACH REPLY (INBOX 1059): one audit row per reply, keyed by the reply note');
  world();
  DB.vp_help_tickets.push({ id: U(950), ticket_no: 1950, brand: 'venueplay', category: 'venue_support', channel: 'email', status: 'open', priority: 'normal', subject: 'TV', contact_email: 'kim@pub.example', contact_name: 'Kim', reply_token: 'tok12345678abcd', created_at: NOW() });
  r = await call(helpAdminReply, ADMIN, { id: U(950), body: 'Sorted, Kim.' });
  var rnote = DB.vp_help_ticket_notes.filter(function (n) { return n.ticket_id === U(950) && n.kind === 'reply'; })[0];
  var raud = (DB.vp_admin_audit || []).filter(function (a) { return a.action === 'help_reply_sent'; });
  check('a sent reply: its note, and ONE audit row help_reply_sent for that note with Resend\'s id, the ticket number and the address\'s domain only', r.status === 200 && rnote && rnote.id && raud.length === 1 && raud[0].target === 'help_note:' + rnote.id
    && raud[0].detail.resend_id === 'em' && raud[0].detail.ticket_no === 1950 && raud[0].detail.to_domain === 'pub.example' && JSON.stringify(raud[0].detail).indexOf('kim@') === -1 && raud[0].actor_label === 'Dean', [r.status, rnote, raud]);
  FAIL['vp_admin_audit:POST'] = 5;
  r = await call(helpAdminReply, ADMIN, { id: U(950), body: 'And one more.', send_anyway: true });
  check('an audit write that fails never costs the reply: sent and noted all the same', r.status === 200 && DB.vp_help_ticket_notes.filter(function (n) { return n.ticket_id === U(950) && n.kind === 'reply'; }).length === 2, r);
  FAIL = {};
  var rrid = await helpSendEmailId(ENV, { to: 'a@b.example', from: 'x', subject: 's', html: '<p>x</p>' });
  check('helpSendEmailId hands back Resend\'s id; helpSendEmail is still a plain yes/no', rrid.ok === true && rrid.id === 'em' && (await helpSendEmail(ENV, { to: 'a@b.example', from: 'x', subject: 's', html: '<p>x</p>' })) === true, rrid);

  print('HQ: THE INSTANTLY FYI AND THE ONE-REPLY-A-DAY HOLD (vp-helpdesk-hq.js, run)');
  var RW = { document: HW.document, location: { hash: '' }, addEventListener: function () {}, navigator: {} };
  (new Function('window', 'setTimeout', readFile('venueplay/app/vp-helpdesk-hq.js')))(RW, function () {});
  var RP = RW.VPHelpdesk && RW.VPHelpdesk._reply;
  check('the help desk hands its reply helpers to the test', !!(RP && RP.instantlyAlert && RP.holdHtml && RP.fyiHtml));
  if (RP) {
    check('HQ knows an Instantly alert by its contact (any instantly.ai / instantly.com address), and an ordinary ticket is not one', RP.instantlyAlert({ contact_email: 'notifications@nt1.instantly.ai' }) && RP.instantlyAlert({ contact_email: 'A@Instantly.com' }) && !RP.instantlyAlert({ contact_email: 'rob@tottenhamhotel.com.au' }) && !RP.instantlyAlert({ contact_email: 'a@notinstantly.ai' }) && !RP.instantlyAlert({}));
    var fy = RP.fyiHtml({ contact_email: 'notifications@nt1.instantly.ai', subject: 'rob@tottenhamhotel.com.au may have sent a positive reply' });
    check('the FYI in place of the Reply box names the lead, says where to answer, and has no Send button or textarea', /id="hdFyi"/.test(fy) && fy.indexOf('rob@tottenhamhotel.com.au') !== -1 && /in Instantly/.test(fy) && /autopilot action email/.test(fy) && !/<textarea|<button/.test(fy), fy);
    var vfy = RP.fyiHtml({ contact_email: 'hello@mobilemessage.com.au', subject: 'x', vendor_notice: 'Mobile Message <b>(our SMS provider)</b>' });
    check('INBOX 1070: a vendor notice (the Worker\'s vendor_notice) gets its own FYI: who it is from, information only, nobody to reply to; escaped; no Send button or textarea', /id="hdFyi"/.test(vfy) && vfy.indexOf('Vendor notice from Mobile Message &lt;b&gt;') !== -1
      && /nobody to reply to/.test(vfy) && /No automatic reply was sent/.test(vfy) && !/<textarea|<button|Instantly/.test(vfy) && !/[\u2014\u2013]/.test(vfy), vfy);
    var HNOW = Date.UTC(2026, 11, 3, 5, 0);
    var hh = RP.holdHtml({ already_replied: true, last_at: new Date(HNOW - 3 * 3600000).toISOString(), address: 'kim@pub.example', error: 'x' }, HNOW);
    check('the hold is a full-width banner with the reason in words ("One reply a day: kim@pub.example had a reply from us 3 h ago") and a BIG Send anyway button', /id="hdAgain"/.test(hh) && /width:100%/.test(hh) && hh.indexOf('One reply a day') !== -1 && hh.indexOf('kim@pub.example had a reply from us 3 h ago') !== -1
      && /<button class="btn pink" id="hdAgainGo"[^>]*>Send anyway<\/button>/.test(hh) && /min-height:48px/.test(hh) && /role="alert"/.test(hh), hh);
    var hq = RP.holdHtml({ already_replied: true, last_at: new Date(HNOW - 40 * 60000).toISOString(), address: 'kim@pub.example' }, HNOW), hu = RP.holdHtml({ already_replied: true, last_at: null, address: 'kim@pub.example' }, HNOW);
    check('40 minutes ago says minutes; a check that could not be made says so, and still offers Send anyway', hq.indexOf('40 min ago') !== -1 && hu.indexOf('Could not check when kim@pub.example last heard from us') !== -1 && /id="hdAgainGo"/.test(hu), [hq, hu]);
    var hx = RP.holdHtml({ already_replied: true, last_at: new Date(HNOW - 3600000).toISOString(), address: '<b>x</b>@y' }, HNOW);
    check('the address is escaped, never HTML', hx.indexOf('<b>x</b>') === -1 && hx.indexOf('&lt;b&gt;') !== -1, hx);
  }
  var hqSrc = readFile('venueplay/app/vp-helpdesk-hq.js');
  check('the hold banner goes at the TOP of the reply box, scrolled into view, and the Instantly FYI replaces the reply box\'s controls', /\$\("hdReplyBox"\)\.insertBefore\(box3, \$\("hdReplyBox"\)\.firstChild\)/.test(hqSrc) && /scrollIntoView/.test(hqSrc) && /inst \? fyiHtml\(t\)/.test(hqSrc));
  check('INBOX 1070: HQ treats the Worker\'s vendor_notice as an FYI (the reply box hidden) and badges it "Vendor notice"', /inst = instantlyAlert\(t\) \|\| !!t\.vendor_notice;/.test(hqSrc) && /\(t\.vendor_notice \? "Vendor notice" : "Instantly alert"\)/.test(hqSrc));

  print('REVIEW FIXES FOR 1058 + 1059 (3 Dec 2026): bracketed and dotted Instantly addresses, our cold boxes, role names, the blind rows');
  world();
  check('an Instantly address written "Name <x@instantly.ai>", or with a trailing dot, is still Instantly (Worker): refused', helpIsInstantlyAddress('Instantly <notifications@nt1.instantly.ai>') && helpIsInstantlyAddress('x@instantly.ai.') && helpIsInstantlyAddress('  X@INSTANTLY.AI.. ') && helpIsInstantlyAddress('"Instantly" <a@instantly.com>')
    && helpReplyRefusal({ contact_email: 'Instantly <notifications@nt1.instantly.ai>' }) !== '' && helpReplyRefusal({ contact_email: 'x@instantly.ai.' }) !== '',
    [helpIsInstantlyAddress('Instantly <notifications@nt1.instantly.ai>'), helpIsInstantlyAddress('x@instantly.ai.')]);
  check('look-alikes stay allowed (instantly.ai.evil.com, instantly.com.au, a bracketed venue), and a venue forwarding an alert is answered as the venue', !helpIsInstantlyAddress('a@instantly.ai.evil.com') && !helpIsInstantlyAddress('a@instantly.com.au') && !helpIsInstantlyAddress('Rob <rob@tottenhamhotel.com.au>') && !helpIsInstantlyAddress('a@notinstantly.ai.')
    && helpReplyRefusal({ contact_email: 'rob@tottenhamhotel.com.au', subject: 'Fwd: rob@tottenhamhotel.com.au may have sent a positive reply', message: 'From: notifications@nt1.instantly.ai' }) === '');
  if (RP) {
    check('HQ knows the same bracketed and dotted Instantly addresses, and the same look-alikes are not alerts', RP.instantlyAlert({ contact_email: 'Instantly <notifications@nt1.instantly.ai>' }) && RP.instantlyAlert({ contact_email: 'x@instantly.ai.' })
      && !RP.instantlyAlert({ contact_email: 'a@instantly.ai.evil.com' }) && !RP.instantlyAlert({ contact_email: 'a@instantly.com.au' }) && !RP.instantlyAlert({ contact_email: 'Rob <rob@tottenhamhotel.com.au>' }));
  }
  var coldBody = 'Mailbox: harry@venueplaytrivia.com.au\nAlso: kayla@venueplaymusicalbingo.com.au, dean.t@venueplaygames.com.au, sue@getpartyplay.com.au, rhys@getvenueplay.com.au, hello@help.venueplay.com.au\nLead: Kim@Pub.example';
  check('the lead read from an alert never names one of OUR cold mailboxes (venueplaytrivia, venueplaymusicalbingo, venueplaygames, getpartyplay, getvenueplay, help.venueplay)', helpInstantlyLeadEmail('New lead interested', coldBody) === 'kim@pub.example'
    && helpInstantlyLeadEmail('Lead', 'harry@venueplaytrivia.com.au only') === '' && helpOurAddress('Harry <harry@venueplayhq.com>') && !helpOurAddress('rob@tottenhamhotel.com.au') && !helpOurAddress('jo@playvenue.com.au'),
    [helpInstantlyLeadEmail('New lead interested', coldBody), helpInstantlyLeadEmail('Lead', 'harry@venueplaytrivia.com.au only')]);
  check('a role is not a name: admin, administrator, root, hq, owner, staff never sign a reply (the team signs a no-name reply instead)', ['admin', 'Administrator', 'ROOT', 'hq', 'Admin User', 'owner', 'staff'].every(function (w) { return helpFirstName(w) === '' && helpSigner(ENV, w) === 'The venueplay team'; })
    && helpFirstName('Adam') === 'Adam' && helpFirstName('Hayley') === 'Hayley', ['admin', 'hq', 'Admin User'].map(function (w) { return helpSigner(ENV, w); }));
  DB.vp_help_tickets.push({ id: U(955), ticket_no: 1955, brand: 'venueplay', category: 'venue_support', channel: 'email', status: 'open', priority: 'normal', subject: 'TV', contact_email: 'kim@pub.example', contact_name: 'Kim', reply_token: 'tok12345678abcd', created_at: NOW() });
  DB.vp_platform_admins[0].label = 'admin'; sent.length = 0;
  r = await call(helpAdminReply, ADMIN, { id: U(955), body: 'Sorted, Kim.' });
  check('an HQ login labelled "admin" is asked for its name (need_name), like an email label: nothing sent, never signed "Admin"', r.status === 400 && r.body.need_name === true && sent.length === 0 && notesOf(T(1955)).every(function (n) { return n.kind !== 'reply'; }), [r.status, r.body, sent.length]);
  DB.vp_platform_admins[0].label = 'Dean';
  ENV.PROSPECT_AUTOPILOT_KEY = APKEY;
  DB.vp_help_tickets.push({ id: U(956), ticket_no: 1956, brand: 'venueplay', category: 'sales', channel: 'web_form', status: 'new', priority: 'normal', subject: 'Website enquiry', message: 'Trivia please', contact_email: 'notifications@nt1.instantly.ai', contact_name: 'Instantly', reply_token: 'tok12345678abcd', created_at: NOW() });
  sent.length = 0;
  var apI = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: U(956), signer: 'Harry Finch', body: 'Hi there,\n\nThanks for filling in the form on our website. venueplay turns the TV you already have into a games night.\n\nKind regards,' });
  check('the autopilot\'s reply route refuses an Instantly contact with a plain 409 (instantly_alert), not a 502 "did not send": nothing sent', apI.status === 409 && apI.body.instantly_alert === true && /would go to Instantly/.test(apI.body.error || '') && sent.length === 0, [apI.status, apI.body, sent.length]);
  /* Review of 1070 (S2): the same route refuses a VENDOR NOTICE with its own 409 (vendor_notice), sending nothing. In real use a notice is
     Support/email and vpaWebTicketIsSale stops it first, so this ticket is forced to a website sales one to reach the 409. */
  DB.vp_help_tickets.push({ id: U(957), ticket_no: 1957, brand: 'venueplay', category: 'sales', channel: 'web_form', status: 'new', priority: 'normal', subject: '[Mobile Message Status] New Incident: Delayed delivery reports for Telstra numbers', message: 'Investigating.', contact_email: 'hello@mobilemessage.com.au', contact_name: 'Mobile Message', reply_token: 'tok12345678abcd', created_at: NOW() });
  sent.length = 0;
  var apV = await ap(vpaAutopilotHelpReply, '/autopilot/help/reply', { id: U(957), signer: 'Harry Finch', body: 'Hi there,\n\nThanks for filling in the form on our website. venueplay turns the TV you already have into a games night.\n\nKind regards,' });
  check('review of 1070 (S2): the autopilot\'s reply route refuses a vendor notice with a plain 409 (vendor_notice, not instantly_alert): nothing sent, no reply note, not closed',
    apV.status === 409 && apV.body.vendor_notice === true && !apV.body.instantly_alert && /notice from Mobile Message \(our SMS provider\)/.test(apV.body.error || '') && sent.length === 0
    && notesOf(T(1957)).every(function (n) { return n.kind !== 'reply'; }) && T(1957).status !== 'closed', [apV.status, apV.body, sent.length]);
  var actA = hqSrc.indexOf('\'<div class="hdacts"><button class="btn pink" id="hdtReplyClose"'), actEnd = hqSrc.indexOf('(inst ? "</div>" : "")', actA);
  var actsFn = null; try { actsFn = (actA > 0 && actEnd > actA) ? new Function('t', 'inst', 'return ' + hqSrc.slice(actA, actEnd + '(inst ? "</div>" : "")'.length) + ';') : null; } catch (e) { actsFn = null; }
  var actAlert = actsFn ? actsFn({ contact_email: 'notifications@nt1.instantly.ai', status: 'new' }, true) : '', actOrd = actsFn ? actsFn({ contact_email: 'kim@pub.example', status: 'open' }, false) : '';
  check('HQ RENDERS both Send buttons disabled on an Instantly alert (and closes the hidden div), and enabled on an ordinary ticket', !!actsFn && /id="hdtReplyClose" disabled>/.test(actAlert) && /id="hdtReplyGo" disabled>/.test(actAlert) && /<\/div><\/div>$/.test(actAlert)
    && /id="hdtReplyClose">/.test(actOrd) && /id="hdtReplyGo">/.test(actOrd) && !/<\/div><\/div>$/.test(actOrd), [actAlert, actOrd]);
  if (RP) {
    var hz = RP.holdHtml({ already_replied: true, last_at: null, address: 'a-very-long-address-with-no-spaces-at-all-0123456789@pub.example' }), fz = RP.fyiHtml({ contact_email: 'notifications@nt1.instantly.ai', subject: 'x' });
    check('the hold\'s Send anyway is HQ\'s deep pink (white on it 5.67:1, AA), 48px tall, and a long address wraps in the hold and the FYI', /id="hdAgainGo" style="[^"]*background:var\(--pink-deep\)/.test(hz) && /min-height:48px/.test(hz) && /id="hdAgain"[^>]*overflow-wrap:anywhere/.test(hz) && /id="hdFyi"[^>]*overflow-wrap:anywhere/.test(fz), [hz, fz]);
  }

  /* A14-15 F3 (28 Dec 2026): HQ answered from the Junk tab without pressing Not junk, and the customer's answer stayed in Junk. */
  print('A REPLY FROM THE JUNK TAB TAKES THE TICKET OUT OF JUNK');
  world();
  await inbound('support@help.venueplay.com.au', mail({ mid: '<jk1@x>', headers: ['X-Spam-Flag: yes'] }));
  var jk = DB.vp_help_tickets[0];
  check('F3 fixture: a spam-flagged first email is a closed ticket in Junk', !!jk.junk && jk.status === 'closed', [jk.junk, jk.status]);
  var keyF3 = ENV.RESEND_API_KEY; delete ENV.RESEND_API_KEY;
  var jf = await call(helpAdminReply, ADMIN, { id: jk.id, body: 'Hi Jo, try the TV code again.', send_anyway: true, held_at: 'a' });
  ENV.RESEND_API_KEY = keyF3;
  check('F3: a reply that did not go leaves the ticket in Junk', jf.status === 502 && !!T(jk.ticket_no).junk, [jf.status, jf.body, T(jk.ticket_no).junk]);
  var jr = await call(helpAdminReply, ADMIN, { id: jk.id, body: 'Hi Jo, try the TV code again please.', send_anyway: true, held_at: 'b' });
  check('F3: HQ replies from a Junk ticket: we answered it, so junk is cleared ("" = a person said so) and it is waiting on them',
    jr.status === 200 && T(jk.ticket_no).junk === '' && T(jk.ticket_no).status === 'waiting', [jr.status, T(jk.ticket_no).junk, T(jk.ticket_no).status]);
  await call(helpAdminReply, ADMIN, { id: jk.id, body: 'Closing this one.', send_anyway: true, held_at: 'c', close: true });
  check('F3: Send and close from a ticket already out of Junk closes it as before', T(jk.ticket_no).status === 'closed' && !T(jk.ticket_no).junk, [T(jk.ticket_no).status, T(jk.ticket_no).junk]);
  world();
  await inbound('support@help.venueplay.com.au', mail({ mid: '<jk1@x>', headers: ['X-Spam-Flag: yes'] }));
  jk = DB.vp_help_tickets[0];
  var jc = await call(helpAdminReply, ADMIN, { id: jk.id, body: 'All sorted.', send_anyway: true, held_at: 'd', close: true });
  check('F3: Send and close FROM Junk: out of Junk and still closed', jc.status === 200 && T(jk.ticket_no).junk === '' && T(jk.ticket_no).status === 'closed', [jc.status, T(jk.ticket_no).junk, T(jk.ticket_no).status]);
  world();
  await inbound('support@help.venueplay.com.au', mail({ mid: '<jk1@x>', headers: ['X-Spam-Flag: yes'] }));
  jk = DB.vp_help_tickets[0];
  await call(helpAdminReply, ADMIN, { id: jk.id, body: 'Hi Jo, try again.', send_anyway: true, held_at: 'e' });
  await inbound('support@help.venueplay.com.au', mail({ mid: '<jk2@x>', subject: 'Re: Help with the TV (ticket ' + jk.ticket_no + ', ref ' + helpRef(jk.reply_token) + ')', body: 'Still blank.' }));
  check('F3: the customer\'s answer is an open ticket out of Junk, so HQ sees it in Needs reply',
    DB.vp_help_tickets.length === 1 && T(jk.ticket_no).status === 'open' && !T(jk.ticket_no).junk, [DB.vp_help_tickets.length, T(jk.ticket_no).status, T(jk.ticket_no).junk]);

  print('EVERY HELP DESK EMAIL HAS A TEXT PART (28 Oct 2026: HTML-only mail scores towards junk)');
  var kinds = {};
  ALLMAIL.forEach(function (m2) { var k = (m2.headers && m2.headers['X-VP-Help']) || (/^Re: /.test(m2.subject) ? 'reply' : 'other'); kinds[k] = (kinds[k] || 0) + 1; });
  var noText = ALLMAIL.filter(function (m2) { return /send\.(venueplay|partyplay)\.com\.au/.test(m2.from) && /help|Support|Accounts|<hello@/i.test(m2.from) && !(typeof m2.text === 'string' && m2.text.trim().length > 20 && typeof m2.html === 'string' && m2.html.length > 20); });
  check('every staff alert, acknowledgement and HQ reply this suite sent carries both text and html', ALLMAIL.length > 40 && kinds.ack > 5 && kinds.alert > 5 && kinds.reply >= 3 && noText.length === 0, [ALLMAIL.length, kinds, noText.slice(0, 2).map(function (m2) { return m2.subject; })]);
  var tagLeft = ALLMAIL.filter(function (m2) { return /(^|\n)(Thanks, we've got your message|Re: )/.test(m2.subject) && /\[#\d+-/.test(m2.subject); });
  check('no customer email still ends its subject in the old random "[#N-secret]" tag', tagLeft.length === 0, tagLeft.map(function (m2) { return m2.subject; }));
  check('the text part turns a link into its words and address, and leaves no tag behind', helpPlainFromHtml('<p>Hi &amp; bye<br><a href="https://x.example/a">Open it</a> <a href="mailto:s@x.au">s@x.au</a></p><div style="display:none">pre</div>') === 'Hi & bye\nOpen it (https://x.example/a) s@x.au\n', helpPlainFromHtml('<p>Hi &amp; bye<br><a href="https://x.example/a">Open it</a> <a href="mailto:s@x.au">s@x.au</a></p><div style="display:none">pre</div>'));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
