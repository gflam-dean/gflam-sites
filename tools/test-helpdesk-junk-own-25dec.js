/* HELP DESK: "MARK AS JUNK" IN PLACE OF "BLOCK SENDER" WHEN THE TICKET'S FROM IS ONE OF OUR OWN ADDRESSES
   (INBOX 1362b, 25 Dec 2026: ticket #1085, a fake American Express email spoofed as sales@venueplay.com.au).

   Block sender is (rightly) never offered for our own domains, so staff had NO way to dispose of a spoof. Now:
     PART 1  the page's own rule (VPHelpdeskBar.ownAddress / barActs): our domains, their subdomains, upper case, plus-addressing,
             "Name <address>" forms show Mark as junk and not Block sender; look-alikes (venueplay.com.au.evil.com, venueplay-com.au,
             a display-name spoof whose real address is elsewhere) do NOT count as ours; anyone else keeps Block sender as before;
             the page's own-domain list is the Worker's (no drift)
     PART 2  the Worker route POST /admin/help/mark-junk: closes the ticket as junk (junk = 'manual'), notes and audits it, sends NO
             email and writes NO block-list row (never blocks our own domain), refuses a ticket from anyone else (Block sender is
             for them), HQ staff roles only (the same as Block sender), answers plainly before migration 244, a second tap changes nothing
     PART 3  the page wiring: the button, its confirm words, the one-tap guard, no new customer wording

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-helpdesk-junk-own-25dec.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var realFetch = globalThis.fetch, blocklistWrites = 0, NO_MIG244 = false, MIG275 = true, outbound = [];
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/api\.resend\.com|mobilemessage|fcm\.googleapis|push\.apple\.com|migadu|smtp/i.test(url)) { outbound.push(url); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({}); } }); }
  if (/\/rest\/v1\/vp_help_blocklist/.test(url) && (opts.method || 'GET') === 'POST') blocklistWrites++;
  /* NO_MIG244: the database before migration 244 refuses a patch naming the junk column. */
  if (NO_MIG244 && /\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'PATCH' && /"junk"/.test(String(opts.body || '')))
    return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"PGRST204","message":"Could not find the \'junk\' column of \'vp_help_tickets\' in the schema cache"}'); } });
  /* The CHECK from migration 244 (junk in '', the five codes) refuses 'manual' until migration 275 has run. */
  if (!MIG275 && /\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'PATCH' && /"junk":"manual"/.test(String(opts.body || '')))
    return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"23514","message":"new row for relation \\"vp_help_tickets\\" violates check constraint \\"vp_help_tickets_junk_check\\""}'); } });
  return realFetch(url, opts);
};
function U(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9), STAFF = U(10), NOROLE = U(11), OWNER_A = U(1);
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body) { var h = { 'cf-connecting-ip': '203.0.113.1' }; if (user) h.Authorization = 'Bearer ' + user;
  return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
async function call(fn, user, body) { try { return await fn(req(user, body), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
function world() {
  DB = {}; sent.length = 0; FAIL = {}; blocklistWrites = 0; NO_MIG244 = false; MIG275 = false; outbound.length = 0;
  DB.venueplay_founding = []; DB.vp_venues = []; DB.vp_venue_staff = [{ auth_user_id: OWNER_A, venue_id: U(101), role: 'owner' }];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }, { auth_user_id: STAFF, role: 'staff', label: 'Sam' }, { auth_user_id: NOROLE, role: 'viewer', label: 'Vi' }];
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_blocklist = []; DB.vp_admin_audit = [];
}
function mk(no, email, kw) {
  var t = { id: U(500 + no), ticket_no: no, brand: 'venueplay', category: 'general', channel: 'email', status: 'open', priority: 'normal', subject: 'Your American Express card', contact_email: email, contact_name: 'American Express', message: 'Verify your card now.', junk: '' };
  for (var k in (kw || {})) t[k] = kw[k];
  DB.vp_help_tickets.push(t); return t;
}

/* The page, started on a bare fake window only to read what it hands out. */
var HQ = readFile('venueplay/app/vp-helpdesk-hq.js'), WSRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var PW = { document: { getElementById: function () { return null; }, addEventListener: function () {}, querySelector: function () { return null; } }, location: { hash: '' }, addEventListener: function () {} };
(new Function('window', 'setTimeout', 'setInterval', HQ))(PW, function () {}, function () {});
var B = PW.VPHelpdeskBar || {};
function words(t, inst) { return B.barActs ? B.barActs(t, inst || false, 'venueplay.com.au').map(function (x) { return x[0] + '=' + x[1]; }).join(' | ') : 'NO barActs'; }
function tk(email, kw) { var t = { id: 'T1', ticket_no: 1085, status: 'open', category: 'general', contact_email: email, junk: '' }; for (var k in (kw || {})) t[k] = kw[k]; return t; }

(async function () {
  print('PART 1: THE PAGE RULE');
  check('the page hands out ownAddress', typeof B.ownAddress === 'function');
  var own = function (e) { return typeof B.ownAddress === 'function' ? B.ownAddress(e) : null; };
  var OURS = ['sales@venueplay.com.au', 'SALES@VenuePlay.com.AU', 'Sales@VENUEPLAY.COM.AU', 'sales+amex@venueplay.com.au', 'hello@mail.venueplay.com.au', 'x@help.venueplay.com.au',
    'a@partyplay.com.au', 'a@gflam.com.au', 'a@gflam.com', 'a@getvenueplay.com.au', 'a@venueplayhq.com', 'Sales <sales@venueplay.com.au>', '"American Express" <sales@venueplay.com.au>',
    'sales@venueplay.com.au.', '  sales@venueplay.com.au  ', '"sales@evil.com" <sales@venueplay.com.au>',
    '<a@venueplay.com.au> (Amex)', 'American Express <sales@venueplay.com.au> (card team)'];
  OURS.forEach(function (e) {
    check('ours: ' + JSON.stringify(e), own(e) === true);
    check('ours shows Mark as junk and NOT Block sender: ' + JSON.stringify(e), /hdJunkT=Mark as junk/.test(words(tk(e))) && !/hdBlockT/.test(words(tk(e))), words(tk(e)));
  });
  var NOT = ['<a@evil.com> (sales@venueplay.com.au)', 'x@evil.com', 'sales@venueplay.com.au.evil.com', 'sales@venueplay-com.au', 'sales@venueplaycom.au', 'sales@notvenueplay.com.au', 'sales@evilvenueplay.com.au', 'sales@venueplay.com.au.au',
    'sales@venueplay.co', 'venueplay.com.au@evil.com', 'sales@venueplay.com.au <x@evil.com>', '"sales@venueplay.com.au" <x@evil.com>', 'sales@venueplay.com.au x@evil.com', 'sales@gmail.com',
    'kim@hotelcecil.example', 'sales@xvenueplay.com.au', 'sales@gflam.com.au.evil.com', 'sales@partyplay.com.au.example.org', '', null, undefined, 'no-at-sign', '@venueplay.com.au'];
  NOT.forEach(function (e) {
    check('not ours: ' + JSON.stringify(e), own(e) === false);
    check('not ours keeps Block sender and has no Mark as junk: ' + JSON.stringify(e), /hdBlockT=Block sender/.test(words(tk(e))) && !/hdJunkT/.test(words(tk(e))), words(tk(e)));
  });
  check('not ours: no Mark as junk anywhere in the bar for an ordinary sender', !/hdJunkT/.test(words(tk('kim@hotelcecil.example'))), words(tk('kim@hotelcecil.example')));
  check('ordinary sender: the bar is exactly as before (Send and close, Close, Waiting, Block sender)', words(tk('kim@hotelcecil.example')) === 'hdtReplyClose=Send and close | hdCloseT=Close ticket without replying | hdWaitT=Waiting on them | hdBlockT=Block sender', words(tk('kim@hotelcecil.example')));
  check('own ticket: Mark as junk sits where Block sender sat', words(tk('sales@venueplay.com.au')) === 'hdtReplyClose=Send and close | hdCloseT=Close ticket without replying | hdWaitT=Waiting on them | hdJunkT=Mark as junk', words(tk('sales@venueplay.com.au')));
  check('own ticket, even if an old caller still passes a block domain, never Block sender', !/hdBlockT/.test(words(tk('sales@venueplay.com.au'))));
  check('own ticket already junk: Not junk is offered, Mark as junk is not', /hdNotJunk/.test(words(tk('sales@venueplay.com.au', { junk: 'manual', status: 'closed' }))) && !/hdJunkT/.test(words(tk('sales@venueplay.com.au', { junk: 'manual', status: 'closed' }))), words(tk('sales@venueplay.com.au', { junk: 'manual', status: 'closed' })));
  check('own ticket, closed: Reopen and Mark as junk', words(tk('sales@venueplay.com.au', { status: 'closed' })) === 'hdReopen=Reopen | hdJunkT=Mark as junk', words(tk('sales@venueplay.com.au', { status: 'closed' })));
  check('own ticket with no email field: no Mark as junk', !/hdJunkT/.test(words(tk('', {}))));
  var pageList = /var OWN_DOMAINS = (\[[^\]]*\]);/.exec(HQ), pl = pageList ? eval(pageList[1]) : [];
  var wl = [/const HELP_OWN_DOMAINS = (\[[^\]]*\]);/, /const VPA_OUR_MAIL_DOMAINS = (\[[^\]]*\]);/].map(function (re) { var m = re.exec(WSRC); return m ? eval(m[1]) : []; });
  var want = wl[0].concat(wl[1]).sort().filter(function (x, i, a) { return a.indexOf(x) === i; });
  check('the page\'s own-domain list is the Worker\'s HELP_OWN_DOMAINS plus VPA_OUR_MAIL_DOMAINS, no drift', pl.length > 0 && pl.slice().sort().join() === want.join(), [pl, want]);
  check('the Worker has a pure helpIsOwnSender over those two lists', typeof helpIsOwnSender === 'function' && helpIsOwnSender('sales@venueplay.com.au') === true && helpIsOwnSender('SALES+x@Mail.VenuePlay.com.au') === true && helpIsOwnSender('x@evil.com') === false && helpIsOwnSender('sales@venueplay.com.au.evil.com') === false && helpIsOwnSender('sales@venueplay-com.au') === false && helpIsOwnSender('sales@venueplay.com.au <x@evil.com>') === false && helpIsOwnSender('') === false);

  print('PART 2: THE WORKER ROUTE');
  check('the Worker routes POST /admin/help/mark-junk to helpAdminMarkJunk', /path === '\/admin\/help\/mark-junk'\)\s+return await helpAdminMarkJunk\(request, env, json\)/.test(WSRC));
  check('helpAdminMarkJunk exists', typeof helpAdminMarkJunk === 'function');
  if (typeof helpAdminMarkJunk !== 'function') { print(fails + ' FAILED, ' + ran + ' run'); return; }
  world(); MIG275 = true; var t = mk(1085, 'sales@venueplay.com.au');
  var r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('owner login: 200 ok', r.status === 200 && r.body && r.body.ok === true, r);
  check('the ticket is closed as junk (junk = manual), closed_at set', t.status === 'closed' && t.junk === 'manual' && !!t.closed_at, t);
  check('a note says who and that nothing was sent', DB.vp_help_ticket_notes.length === 1 && DB.vp_help_ticket_notes[0].ticket_id === t.id && /^Marked as junk by Dean/.test(DB.vp_help_ticket_notes[0].body) && /Nothing was sent/.test(DB.vp_help_ticket_notes[0].body), DB.vp_help_ticket_notes);
  check('it is audited as help_mark_junk with the ticket number', DB.vp_admin_audit.some(function (a) { return a.action === 'help_mark_junk' && a.target === 'ticket:1085'; }), DB.vp_admin_audit);
  check('NO email, text or push went to anyone (never to the spoofed From)', sent.length === 0 && outbound.length === 0, [sent, outbound]);
  check('NOTHING was written to the block list: our own domain is never blocked', blocklistWrites === 0 && DB.vp_help_blocklist.length === 0, DB.vp_help_blocklist);
  var again = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('a second tap changes nothing (one note, one audit row)', again.status === 200 && again.body.unchanged === true && DB.vp_help_ticket_notes.length === 1 && DB.vp_admin_audit.filter(function (a) { return a.action === 'help_mark_junk'; }).length === 1, again);

  world(); MIG275 = true; t = mk(1086, 'SALES+AmEx@Mail.VenuePlay.com.au');
  r = await call(helpAdminMarkJunk, STAFF, { id: t.id });
  check('a staff login may (same roles as Block sender); upper case, plus address and subdomain are ours', r.status === 200 && t.junk === 'manual', r);
  var blockStaff = await call(helpAdminBlock, STAFF, { id: mk(1087, 'x@evil.com').id, scope: 'email' });
  check('(parity) a staff login may Block an outside sender', blockStaff.status === 200, blockStaff);

  world(); t = mk(1088, 'sales@venueplay.com.au');
  var cases = [['nobody signed in', null], ['a venue login', OWNER_A], ['a login with no help desk role', NOROLE]];
  for (var i = 0; i < cases.length; i++) {
    var a = await call(helpAdminMarkJunk, cases[i][1], { id: t.id }), b = await call(helpAdminBlock, cases[i][1], { id: mk(2000 + i, 'x@evil.com').id, scope: 'email' });
    check(cases[i][0] + ': refused, and with the same status as Block sender (' + b.status + ')', a.status === b.status && a.status >= 401 && a.status <= 403 && t.junk === '' && t.status === 'open', [a.status, b.status]);
  }

  world(); t = mk(1089, 'x@evil.com');
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('a ticket from anyone else is refused (they get Block sender), left open', r.status === 400 && /Block sender/.test(r.body.error) && t.status === 'open' && t.junk === '' && sent.length === 0, [r, t]);
  [['sales@venueplay.com.au.evil.com'], ['sales@venueplay-com.au'], ['sales@venueplay.com.au <x@evil.com>']].forEach(function () {});
  for (var j = 0; j < 3; j++) {
    var em = ['sales@venueplay.com.au.evil.com', 'sales@venueplay-com.au', 'sales@venueplay.com.au <x@evil.com>'][j];
    var lt = mk(3000 + j, em), lr = await call(helpAdminMarkJunk, ADMIN, { id: lt.id });
    check('look-alike ' + em + ' is refused by the Worker too', lr.status === 400 && lt.junk === '' && lt.status === 'open', lr);
  }
  r = await call(helpAdminMarkJunk, ADMIN, { id: U(999) });
  check('a ticket that is not there is a 404', r.status === 404, r);
  r = await call(helpAdminMarkJunk, ADMIN, { id: 'not-an-id' });
  check('a bad id is a 404, nothing touched', r.status === 404, r);

  world(); t = mk(1090, 'sales@venueplay.com.au'); MIG275 = true; NO_MIG244 = true;
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('before migration 244: a plain 503 that says so, the ticket stays open, no note, no email', r.status === 503 && /migration 244/.test(r.body.error) && t.status === 'open' && t.junk === '' && DB.vp_help_ticket_notes.length === 0 && sent.length === 0, [r, t]);
  world(); t = mk(1093, 'sales@venueplay.com.au');
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('migration 244 run but 275 NOT run (the CHECK refuses manual): a 503 that says migration 275, not 244; ticket open, no note, no email', r.status === 503 && /migration 275/.test(r.body.error) && !/244/.test(r.body.error) && t.status === 'open' && t.junk === '' && DB.vp_help_ticket_notes.length === 0 && sent.length === 0, [r, t]);
  world(); t = mk(1091, 'sales@venueplay.com.au', { junk: 'bounce', status: 'closed' });
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('a ticket the Worker already sorted into Junk is left as it is', r.status === 200 && r.body.unchanged === true && t.junk === 'bounce', r);
  check('migration 275 exists, drops and re-adds the 244 CHECK with manual, idempotent, rollback written', (function () { var m = readFile('venueplay-backend/supabase/venueplay-275-help-junk-manual.sql'); return /drop constraint if exists vp_help_tickets_junk_check/.test(m) && /'spam_flag', 'manual'\)/.test(m) && /WRITTEN, NOT RUN/.test(m) && /ROLLBACK/.test(m); })());

  /* r15 review SHOULD 1: the 23514 / PGRST204 / 42703 tests read the JSON code field only, never digits inside echoed customer text. */
  world(); MIG275 = true; t = mk(1096, 'sales@venueplay.com.au');
  var realF2 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    opts = opts || {};
    if (/\/rest\/v1\/vp_help_tickets/.test(String(url)) && opts.method === 'PATCH' && /"junk":"manual"/.test(String(opts.body || '')))
      return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve('{"code":"XX000","message":"boom","details":"Failing row contains (subject \\"Invoice 23514 PGRST204 42703 violates check constraint vp_help_tickets_junk_check\\")"}'); } });
    return realF2(url, opts);
  };
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  globalThis.fetch = realF2;
  check('a failure whose echoed customer text merely CONTAINS 23514, PGRST204, 42703 is NOT read as a missing migration (not a 503 saying migration 275 or 244)', !(r.status === 503 && /migration 2(75|44)/.test(String(r.body && r.body.error))) && t.status === 'open', r);

  /* r15 review SHOULD 2: a note that failed after the PATCH is written on the retry. */
  world(); MIG275 = true; t = mk(1097, 'sales@venueplay.com.au');
  FAIL['vp_help_ticket_notes:POST'] = 3;
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('(setup) the note write failed after the PATCH: ticket is junk + closed, no note', t.junk === 'manual' && t.status === 'closed' && DB.vp_help_ticket_notes.length === 0, [r, t]);
  FAIL = {};
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('the retry writes the missing note and the audit row (once), still unchanged for the ticket', r.status === 200 && DB.vp_help_ticket_notes.length === 1 && /^Marked as junk by Dean/.test(DB.vp_help_ticket_notes[0].body) && DB.vp_admin_audit.filter(function (a) { return a.action === 'help_mark_junk'; }).length === 1, [r, DB.vp_help_ticket_notes]);
  r = await call(helpAdminMarkJunk, ADMIN, { id: t.id });
  check('a third tap adds nothing', r.status === 200 && DB.vp_help_ticket_notes.length === 1 && DB.vp_admin_audit.filter(function (a) { return a.action === 'help_mark_junk'; }).length === 1, r);
  check('the Worker matches the JSON code field, not bare digits', /\/"code"\\s\*:\\s\*"23514"\|violates check constraint/.test(WSRC) && /\/"code"\\s\*:\\s\*"\(\?:PGRST204\|42703\)"\//.test(WSRC));
  check('a From with text after the angle bracket is ours in the Worker', helpIsOwnSender('<a@venueplay.com.au> (Amex)') === true && helpIsOwnSender('<a@evil.com> (a@venueplay.com.au)') === false && helpIsOwnSender('sales@venueplay.com.au <x@evil.com>') === false);
  check('migration 275 runs in one transaction (begin ... commit)', /^begin;/m.test(readFile('venueplay-backend/supabase/venueplay-275-help-junk-manual.sql')) && /^commit;/m.test(readFile('venueplay-backend/supabase/venueplay-275-help-junk-manual.sql')));
  world(); t = mk(1094, 'x@getvenueplay.com');
  r = await call(helpAdminBlock, ADMIN, { id: t.id, scope: 'email' });
  check('API Block of a VPA-only own domain (getvenueplay.com) is refused, nothing written', r.status === 400 && /our own addresses/.test(r.body.error) && blocklistWrites === 0 && t.status === 'open', r);
  t = mk(1095, 'x@venueplay.com.au.');
  r = await call(helpAdminBlock, ADMIN, { id: t.id, scope: 'email' });
  check('API Block of x@venueplay.com.au. (trailing dot) is refused too', r.status === 400 && blocklistWrites === 0 && t.status === 'open', r);
  check('manual is a known junk reason (HQ words, no alert), and still silent', /manual: 'marked as junk by HQ',/.test(WSRC) && helpJunkIsSilent({ junk: 'manual' }) === true);
  check('Not junk on a manual one puts it back in Needs reply, no email', await (async function () { world(); var q = mk(1092, 'sales@venueplay.com.au', { junk: 'manual', status: 'closed' }); var x = await call(helpAdminNotJunk, ADMIN, { id: q.id }); return x.status === 200 && q.junk === '' && q.status === 'open' && sent.length === 0; })());

  check('the retry read of the change notes is ordered (paged reads must be, or a page can repeat or skip rows)', WSRC.indexOf("'&kind=eq.change&select=body,created_at&order=created_at.asc,id.asc')") !== -1);

  print('PART 3: THE PAGE WIRING AND WORDS');
  check('the bottom row has Mark as junk (own addresses only), the confirm box, and no Block box for them', /\(own && !t\.junk \? '<button class="mini" id="hdJunkT">Mark as junk<\/button>' : ""\)/.test(HQ) && /id="hdJunkBox" class="hidden restrict"/.test(HQ) && /\(blockDomain \? '<button class="mini" id="hdBlockT">Block sender<\/button>' : ""\)/.test(HQ));
  check('the confirm words', HQ.indexOf('Mark this as junk and close the ticket? Nothing is sent to them, and our own address is not blocked.') !== -1 && HQ.indexOf('id="hdJunkGo">Mark as junk and close</button>') !== -1 && HQ.indexOf('id="hdJunkNo">Cancel</button>') !== -1);
  check('the tap goes through act() (one tap, one answer) to /admin/help/mark-junk and nowhere else', /\$\("hdJunkGo"\)\.addEventListener\("click", function \(\) \{\s*act\(this, "\/admin\/help\/mark-junk", \{\}, /.test(HQ) && (HQ.match(/mark-junk/g) || []).length === 1);
  check('the bar\'s Mark as junk opens the confirm and scrolls to it', /reveal\(id === "hdBlockT" \? \$\("hdBlockBox"\) : id === "hdJunkT" \? \$\("hdJunkBox"\)/.test(HQ));
  check('HQ words for a manual junk ticket', /manual: "Marked as junk by HQ"/.test(HQ));
  check('no dash or em dash in the new words', !/—/.test(HQ) && !/Mark(ed)? (as )?junk[^"']*[–-] /.test(HQ));
  check('no customer-facing wording: nothing in the Worker route sends mail', (function () { var m = /async function helpAdminMarkJunk[\s\S]*?\n\}\n/.exec(WSRC); return !!m && !/helpSend|sendEmail|resend|vpaSendSms|fetch\(/i.test(m[0]); })());

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
