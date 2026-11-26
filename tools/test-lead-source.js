/* WHERE EACH WEBSITE LEAD CAME FROM (job list 25 Nov 2026, migration 230). Harness copied from test-help-desk.js. Header of that file follows:
   THE HELP DESK, run for real.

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
var nextNo = 1001, pushes = [], PUSH_STATUS = 201, NO_MIG230 = false;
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
    /* NO_MIG230: the database before migration 230, which refuses a row naming a column it does not have, the way PostgREST does. */
    var col129 = ['lead_source'].filter(function (c) { return c in o; })[0];
    if (NO_MIG230 && col129) return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"PGRST204","message":"Could not find the \'' + col129 + '\' column of \'vp_help_tickets\' in the schema cache"}'); } }); o.ticket_no = nextNo++; o.created_at = o.created_at || NOW(); o.updated_at = o.created_at;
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
var SRC = { form: 'contact', page: '/offer-nov', utm_source: 'facebook', utm_medium: 'paid-social', utm_campaign: 'nov-offer', referrer: 'https://l.facebook.com/l.php?u=x', offer_code: 'offer-nov-2026' };
function enq(extra) { return Object.assign({ name: 'Lee', email: 'lee@pub.com.au', phone: '0400000000', venue: 'The Commercial Hotel', postcode: '2484', message: 'How much?' }, extra || {}); }
function salesMail() { return sent.filter(function (m) { return m.to.join() === 'sales@venueplay.com.au'; })[0]; }
(async function () {
  print('1. /contact keeps where the lead came from');
  world();
  var r = await call(handleContact, null, enq({ source: SRC })), m;
  var t = DB.vp_help_tickets[0], ls = t && t.lead_source;
  check('the enquiry is accepted and the ticket carries lead_source', r.status === 200 && !!ls, t);
  check('page, utm source/medium/campaign, referrer host, offer code, form are all kept', ls && ls.page === '/offer-nov' && ls.utm_source === 'facebook' && ls.utm_medium === 'paid-social' && ls.utm_campaign === 'nov-offer' && ls.referrer_host === 'l.facebook.com' && ls.offer_code === 'OFFER-NOV-2026' && ls.form === 'contact', ls);
  check('the referrer is a host only: no path, no query', ls && !/[\/?=]/.test(ls.referrer_host), ls);
  var m = salesMail();
  check('the New enquiry email has a Came from line with the page and the campaign', !!m && /<b>Came from:<\/b>[^<]*\/offer-nov[^<]*facebook/.test(m.html) && /Came from:/.test(m.text), m && m.html);
  check('no IP address is stored anywhere in the lead source', ls && !/203\.0\.113/.test(JSON.stringify(ls)) && !('ip' in ls), ls);

  print('2. never trust the page: every field is checked');
  world();
  var long = new Array(400).join('x');
  r = await call(handleContact, null, enq({ source: { page: '/a b/' + long + '<x>?secret=1#frag', form: 'Bad Form<script>', utm_source: 'goo\x00gle\n<b>', utm_medium: long, utm_campaign: 'ok campaign', utm_content: 7, referrer: 'javascript:alert(1)', offer_code: 'x y;drop', ip: '1.2.3.4', evil: 'x' } }));
  t = DB.vp_help_tickets[0]; ls = t && t.lead_source;
  check('a hostile source never blocks the enquiry', r.status === 200 && !!t, r);
  check('the page is a path only: query and fragment cut, capped at 120', ls && (ls.page && ls.page.indexOf('?') === -1 && ls.page.indexOf('#') === -1 && ls.page.length <= 120), ls);
  check('a utm value with control characters or angle brackets is dropped, never kept cleaned', ls && !('utm_source' in ls) && !/[\x00-\x1f<>]/.test(JSON.stringify(ls)), ls);
  check('every value is length capped (80) and a non-string is dropped', ls && (Object.keys(ls).every(function (k) { return String(ls[k]).length <= 120; }) && !('utm_content' in ls)), ls);
  check('a javascript: referrer, a spaced offer code, a bad form name and unknown keys are dropped', ls && (!ls.referrer_host && !ls.offer_code && (!ls.form || /^[a-z0-9-]+$/.test(ls.form)) && !('ip' in ls) && !('evil' in ls)), ls);
  check('nothing the caller sends can be HTML in the staff email', salesMail() && !/<script|<b>$/.test(salesMail().html.replace(/<b>[^<]*<\/b>/g, '')), salesMail() && salesMail().html);

  world();
  r = await call(handleContact, null, enq({ source: { page: 'https://evil.example/offer-nov?email=a@b.com#x', utm_source: 'g' } }));
  check('a full address in page is cut to its path, with no host, query or fragment', r.status === 200 && DB.vp_help_tickets[0].lead_source && DB.vp_help_tickets[0].lead_source.page === '/offer-nov', DB.vp_help_tickets[0]);

  print('2b. review fixes: addresses and tokens are not attribution; a referrer host is a host');
  world();
  r = await call(handleContact, null, enq({ source: { page: '/offer-nov', utm_source: 'facebook', utm_content: 'https://venueplay.com.au/s/abc?token=SECRET123&email=jo@x.com', utm_term: 'jo.bloggs@example.com', utm_campaign: 'jo%40example.com', utm_medium: 'a%2f%2fb', utm_id: 'x' } }));
  ls = DB.vp_help_tickets[0].lead_source;
  check('a utm value holding a link, a token or an email address is dropped, not cleaned up', r.status === 200 && ls && ls.utm_source === 'facebook' && !('utm_content' in ls) && !('utm_term' in ls) && !('utm_campaign' in ls) && !('utm_medium' in ls) && !/@|token|secret|example/i.test(JSON.stringify(ls)), ls);
  world();
  r = await call(handleContact, null, enq({ source: { page: '/x', utm_source: new Array(90).join('a') } }));
  check('a utm value over the cap is dropped, not cut', r.status === 200 && !DB.vp_help_tickets[0].lead_source.utm_source, DB.vp_help_tickets[0].lead_source);
  world();
  r = await call(handleContact, null, enq({ source: { page: '/x', referrer: 'https://user.name:p4ss@evil.example:8443/path?a=1' } }));
  check('a referrer with a username and port stores the host only', r.status === 200 && DB.vp_help_tickets[0].lead_source.referrer_host === 'evil.example', DB.vp_help_tickets[0].lead_source);
  world();
  r = await call(handleContact, null, enq({ source: SRC }));
  m = salesMail();
  check('the staff email line carries the utm trio, the offer code and the form, not just the referrer', m && /utm facebook \/ paid-social \/ nov-offer/.test(m.html) && /code OFFER-NOV-2026/.test(m.html) && /form contact/.test(m.html), m && m.html);


  print('2c. review 2: an ALLOW-LIST on the raw utm value; every shape the reviewer found stored is now dropped');
  var BAD = ['password=hunter2', 'pw=hunter2', 'otp=482913', 'secret=abc', 'signin=abc', 'auth=xyz123', 'sid=abc123', 'session=abc123', 'jwt=abc.def', 'tok%65n=abc', 'token%3Dabc', 'jo%2540x.com',
    '＠x.com'.replace(/^/, 'jo'), 'https：／／x.com', 'x[at]y.com', 'jo (at) x com', 'jo.bloggs.at.example.com', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123',
    'a8Fk29sLq0Zx71Mn45Vb83Hd62Jc90Wp11Rt55Yu', 'sk_live_51Habc123', '/s/abc123def456', '123456', '+61412345678', '0412 345 678', 'a=b&token=c', 'jo@x.com', 'https://x.com/s', 'café', 'a  b', 'x;y', 'a(b)'];
  BAD.forEach(function (bv) {
    var one = vplLeadSource({ page: '/offer-nov', utm_source: 'facebook', utm_content: bv, utm_term: bv }, 'contact');
    check('utm value ' + JSON.stringify(bv).slice(0, 50) + ' is dropped (nothing stored), the good tag stays', one && one.utm_source === 'facebook' && !('utm_content' in one) && !('utm_term' in one), one);
  });
  ['facebook', 'paid-social', 'nov-offer', 'spring_2026', 'Google Ads', 'cpc', 'gflam.com.au', 'email-1'].forEach(function (gv) {
    var one = vplLeadSource({ page: '/x', utm_source: gv }, 'contact');
    check('a real campaign word "' + gv + '" is kept (lowercased)', one && one.utm_source === gv.toLowerCase(), one);
  });
  var pageSide = readFile('venueplay/index.html') + readFile('venueplay/nsw.html') + readFile('venueplay/app/vp-help.js');
  check('the pages copy a utm value only when it matches the same allow-list (the Worker stays authoritative)', (pageSide.match(/\/\^\[A-Za-z0-9 _\.\+-\]\{1,80\}\$\/\.test\(/g) || []).length === 6, (pageSide.match(/\/\^\[A-Za-z0-9 _\.\+-\]\{1,80\}\$\/\.test\(/g) || []).length);

  print('3. no source, or junk source: the enquiry still goes through unchanged');
  world();
  r = await call(handleContact, null, enq());
  t = DB.vp_help_tickets[0];
  check('an old page (no source) still makes the ticket, with no lead_source and no Came from line', r.status === 200 && t && !t.lead_source && salesMail() && !/Came from/.test(salesMail().html), t);
  world();
  r = await call(handleContact, null, enq({ source: 'a string' }));
  check('a source that is not an object is ignored', r.status === 200 && DB.vp_help_tickets.length === 1 && !DB.vp_help_tickets[0].lead_source, r);
  world();
  r = await call(handleContact, null, enq({ source: [1, 2] }));
  check('a source that is an array is ignored', r.status === 200 && DB.vp_help_tickets.length === 1 && !DB.vp_help_tickets[0].lead_source, r);
  world();
  r = await call(handleContact, null, enq({ source: {} }));
  check('an empty source stores nothing', r.status === 200 && !DB.vp_help_tickets[0].lead_source, r);

  print('4. works before migration 230 is run');
  world(); NO_MIG230 = true;
  r = await call(handleContact, null, enq({ source: SRC }));
  t = DB.vp_help_tickets[0];
  check('the column is missing: the ticket is still made, without lead_source, and the venue fields stay', r.status === 200 && t && !t.lead_source && t.lead_venue_name === 'The Commercial Hotel', r);
  check('and the staff email still says where it came from', salesMail() && /Came from:/.test(salesMail().html), salesMail() && salesMail().html);
  NO_MIG230 = false;

  print('5. the public help form (/help/ticket) sales enquiry');
  world();
  r = await call(helpPublicTicket, null, { brand: 'venueplay', kind: 'sales', name: 'Ann', email: 'ann@pub.com.au', message: 'Tell me more', venue_name: 'The Anchor Bar', locality: '4000', device: 'd1', source: { form: 'help', page: '/help', utm_source: 'google', utm_medium: 'cpc' } });
  t = DB.vp_help_tickets[0];
  check('a sales enquiry from the help form records its source too', r.status === 200 && t && t.lead_source && t.lead_source.utm_source === 'google' && t.lead_source.form === 'help', t);
  world();
  r = await call(helpPublicTicket, null, Object.assign({}, PATRON, { source: { page: '/play', utm_source: 'x' } }));
  check('a player help message does not store a lead source (not a lead)', r.status === 200 && DB.vp_help_tickets[0] && !DB.vp_help_tickets[0].lead_source, DB.vp_help_tickets[0]);

  print('6. HQ shows it, read only; the pages send it');
  var hq = readFile('venueplay/app/vp-helpdesk-hq.js');
  check('the HQ ticket side panel has a Came from line built from lead_source', /Came from ' \+ hdEsc\(cameFrom\(t\.lead_source\)\)/.test(hq), null);
  ['venueplay/index.html', 'venueplay/nsw.html'].forEach(function (f) {
    var s = readFile(f);
    check(f + ' sends the source inside a try/catch, so it can never stop an enquiry', /source: \(function \(\) \{ try \{ return vpLeadSource\('contact'\); \} catch \(e\) \{ return null; \} \}\)\(\)/.test(s), null);
    check(f + ' captures the first page on LOAD, not only at submit', /\n  try \{ vpLeadSource\('contact'\); \} catch \(e\) \{\}\n/.test(s), null);
    /* Run the page's own function with a fake browser: the tags the first page had must reach the enquiry sent from another page. */
    var m = /\n(    function vpLeadSource\(form\) \{[\s\S]*?\n    \}\n)/.exec(s);
    check(f + ': the page function is found', !!m, null);
    if (!m) return;
    function run(loc, ref, store, offer) {
      var fake = new Function('location', 'document', 'sessionStorage', 'window', 'URLSearchParams', 'URL', m[1] + '; return vpLeadSource("contact");');
      var QS = function (qs) { var o = {}; String(qs || '').replace(/^\?/, '').split('&').forEach(function (kv) { if (kv) { var p = kv.split('='); o[p[0]] = decodeURIComponent(p[1] || ''); } }); this.get = function (k) { return o[k] === undefined ? null : o[k]; }; };
      var U = function (u) { this.hostname = /^https?:\/\/([^\/]+)/.exec(u)[1]; };
      var ss = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } };
      return fake(loc, { referrer: ref || '' }, ss, { VP_OFFER: offer }, QS, U);
    }
    var store = {};
    var first = run({ pathname: '/offer-nov', search: '?utm_source=facebook&utm_medium=paid&utm_campaign=nov', hostname: 'venueplay.com.au' }, 'https://l.facebook.com/x', store, { code: 'OFFER-NOV-2026' });
    check(f + ': landing page sees its utm tags, referrer host and offer code', first.utm_source === 'facebook' && first.referrer === 'l.facebook.com' && first.offer_code === 'OFFER-NOV-2026' && first.page === '/offer-nov', first);
    var second = run({ pathname: '/', search: '', hostname: 'venueplay.com.au' }, 'https://venueplay.com.au/offer-nov', store, null);
    check(f + ': an enquiry sent from another page still carries the FIRST page\'s tags (saved at load)', second.utm_source === 'facebook' && second.utm_campaign === 'nov' && second.referrer === 'l.facebook.com' && second.page === '/', second);
    var viaSubscribe = run({ pathname: '/', search: '', hostname: 'venueplay.com.au' }, '', { vpsUtm: JSON.stringify({ utm_source: 'gflam.com.au', utm_medium: 'banner' }) }, null);
    check(f + ': falls back to the tags vp-subscribe.js saved at load (vpsUtm)', viaSubscribe.utm_source === 'gflam.com.au' && viaSubscribe.utm_medium === 'banner', viaSubscribe);
    var broken = run({ pathname: '/', search: '', hostname: 'venueplay.com.au' }, '', { vp_lead_src: '{not json', vpsUtm: '{{' }, null);
    check(f + ': broken saved values never throw', broken && broken.page === '/', broken);
  });
  var hs = readFile('venueplay/app/vp-help.js');
  check('venueplay/app/vp-help.js sends the sales source inside a try/catch and falls back to vpsUtm', /try \{ body\.source = leadSource\("help"\); \} catch \(e\) \{\}/.test(hs) && /getItem\("vpsUtm"\)/.test(hs), null);
  check('partyplay/lib/vp-help.js stays a copy of venueplay/app/vp-help.js', readFile('partyplay/lib/vp-help.js') === readFile('venueplay/app/vp-help.js'), null);
  var mig = readFile('venueplay-backend/supabase/venueplay-230-lead-source.sql');
  check('migration 230 exists, adds lead_source jsonb if not exists, carries the TEST guard, and has a rollback', /add column if not exists lead_source jsonb/i.test(mig) && /not \(lead_source \? 'ip'\)/.test(mig) && /-- VP-STAGING-GUARD-BEGIN/.test(mig) && /-- VP-STAGING-GUARD-END/.test(mig) && /vp_staging_marker/.test(mig) && /Rollback/i.test(mig), null);

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
