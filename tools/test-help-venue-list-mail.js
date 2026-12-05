/* LIST-HEADED MAIL FROM SOMEONE WE KNOW, run for real (row listmail, 28 Nov 2026, from the row 581 review).

   A List-Unsubscribe or List-Id header used to drop an email before the venue match: a real venue owner whose mail
   system adds one got no ticket and no alert. Now a known sender (a venue account's address or business domain, a
   group's billing address, a marketing login, a PartyPlay buyer, a prospect) or a reply quoting a ticket's reference
   goes down the normal path; an unknown list sender is still dropped, and leaves one audit row (domain only); a lookup
   that fails counts as known. Instantly (row 913), blocked senders and the other ignore rules are unchanged.

   Runs the REAL helpInboundEmail of venueplay-api-FULL.js on tools/rig-billing-worker.js (fake PostgREST, fake Resend).
   Run from the repo root:  jsc tools/test-help-venue-list-mail.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
var __rnd = 7;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); },
    sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };
var realFetch = globalThis.fetch, pushes = [], THROWN = {}, clock = Date.parse('2026-11-28T00:00:00Z');
helpNow = function () { clock += 1000; return new Date(clock).toISOString(); };
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) { pushes.push(url);
    return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
  /* THROWN[table] = n: the next n one-row reads of that table THROW (a network failure), not answer an error. */
  var th = /\/rest\/v1\/([a-z_]+)\?/.exec(url);
  if (th && THROWN[th[1]] > 0 && (opts.method || 'GET') === 'GET' && /&limit=1$/.test(url)) { THROWN[th[1]]--; return Promise.reject(new Error('network down')); }
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(true); } });
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body); o.created_at = o.created_at || helpNow(); opts = Object.assign({}, opts, { body: JSON.stringify(o) }); }
  return realFetch(url, opts);
};
var VA = '60000000-0000-4000-8000-000000000101';
function world() {
  DB = {}; sent.length = 0; pushes.length = 0; FAIL = {}; THROWN = {};
  DB.vp_platform_admins = [{ auth_user_id: '60000000-0000-4000-8000-000000000009', role: 'owner', label: 'Dean' }];
  DB.venueplay_founding = [{ id: 'fA', contact_email: 'owner@royalhotel.com.au', invoice_email: 'accounts@royalbooks.com.au', unverified_email: null, status: 'card_on_file' },
    { id: 'fB', contact_email: 'pubowner@gmail.com', status: 'card_on_file' }, { id: 'fT', contact_email: 'testalpha@venueplay.com.au', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'fA', slug: 'royal', status: 'active', created_at: '2026-01-01T00:00:00Z' }];
  DB.vp_venue_groups = [{ id: 'g1', billing_email: 'ap@pubgroup.com.au' }];
  DB.vp_venue_staff = [{ venue_id: VA, role: 'marketing', notify_email: 'social@agency.com.au' }];
  DB.pp_licences = [{ id: 'l1', buyer_email: 'partymum@gmail.com' }];
  DB.vp_prospects = [{ venue_id: null, founding_id: null, email: 'gm@sirloins.com.au', created_at: '2026-11-01T00:00:00Z' }];
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = []; DB.vp_admin_audit = []; DB.vp_help_blocklist = [];
}
function mail(o) {
  return ['From: ' + o.from, 'To: ' + (o.to || 'support@venueplay.com.au')]
    .concat(['Subject: ' + (o.subject || 'The TV is blank tonight'), 'Date: Sat, 28 Nov 2026 18:05:00 +1000', 'Message-ID: ' + ('mid' in o ? o.mid : '<m@x>')])
    .concat(o.headers || []).concat(['Content-Type: text/plain; charset=utf-8', '', o.body || 'Trivia starts at 7 and the TV says waiting.']).join('\r\n');
}
async function inbound(raw, to) { return await helpInboundEmail({ to: to || 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw }, ENV); }
var LU = 'List-Unsubscribe: <mailto:unsubscribe@lists.example.net?subject=unsub>', LI = 'List-Id: Royal Hotel staff <staff.royalhotel.com.au>';
function drops() { return DB.vp_admin_audit.filter(function (r) { return r.action === 'help_list_mail_dropped'; }); }
function alerted() { return sent.some(function (m) { return /Help Desk/.test(m.from || '') && (m.headers || {})['X-VP-Help'] === 'alert'; }); }

(async function () {
  print('1. A KNOWN VENUE WITH A LIST HEADER IS A TICKET, MATCHED AND ANNOUNCED');
  world();
  var r = await inbound(mail({ from: 'Royal Owner <owner@royalhotel.com.au>', mid: '<k1@x>', headers: [LU] }));
  var t = DB.vp_help_tickets[0];
  check('venue owner with List-Unsubscribe: a ticket', r.action === 'ticket' && DB.vp_help_tickets.length === 1, r);
  check('  matched to their venue', t && t.venue_id === VA, t);
  check('  the team is alerted', alerted(), sent.map(function (m) { return m.subject; }));
  // With 856 in (T1, 28 Nov) a List-Unsubscribe / List-Id header is a STRONG no-thank-you signal (helpAckAllowed list_header):
  // the ticket, the venue match and the team alert stay; the automatic thank-you is skipped and the ticket says why.
  // If main/Dean want a known owner thanked anyway, that is a change to helpAckAllowed, not to this test.
  check('  the owner is not auto-thanked (856 list_header), and the ticket carries the "No auto reply" note', !sent.some(function (m) { return (m.to || []).join() === 'owner@royalhotel.com.au'; }) && DB.vp_admin_audit.some(function (x) { return x.action === 'help_ack_skipped' && x.detail && x.detail.reason === 'list_header'; }) && DB.vp_help_ticket_notes.some(function (n) { return t && n.ticket_id === t.id && /^No auto reply: /.test(n.body); }), [sent.map(function (m) { return m.to; }), DB.vp_admin_audit.map(function (x) { return x.action; })]);
  check('  no drop row written', drops().length === 0);
  world();
  var r2 = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<k2@x>', headers: [LI] }));
  check('venue owner with List-Id: a ticket on the venue', r2.action === 'ticket' && DB.vp_help_tickets[0].venue_id === VA, r2);
  world();
  var r3 = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<k3@x>', headers: [LU, LI] }));
  check('venue owner with both headers: a ticket', r3.action === 'ticket', r3);
  var known = [['the account invoice address', 'accounts@royalbooks.com.au'], ['a group billing address', 'ap@pubgroup.com.au'], ['a marketing login notify address', 'social@agency.com.au'],
    ['a PartyPlay buyer', 'partymum@gmail.com'], ['a prospect', 'gm@sirloins.com.au'], ['a prospect\'s colleague on their business domain', 'chef@sirloins.com.au'],
    ['a colleague on the venue account\'s business domain', 'manager@royalhotel.com.au'], ['the venue owner in capitals', 'OWNER@RoyalHotel.com.au']];
  for (var i = 0; i < known.length; i++) {
    world();
    var k = await inbound(mail({ from: known[i][1], mid: '<kk' + i + '@x>', headers: [LU] }));
    check(known[i][0] + ' with List-Unsubscribe is a ticket', k.action === 'ticket' && DB.vp_help_tickets.length === 1 && drops().length === 0, k);
  }

  print('2. AN UNKNOWN LIST SENDER IS DROPPED AS BEFORE, WITH ONE AUDIT ROW');
  world();
  var u = await inbound(mail({ from: 'Brew Co <news@brewco.com.au>', mid: '<u1@x>', subject: 'Summer range', headers: [LU, LI] }));
  check('unknown newsletter: ignored as a mailing list', u.action === 'ignored' && u.why === 'a mailing list', u);
  check('  no ticket, no note, no email, no push', DB.vp_help_tickets.length === 0 && DB.vp_help_ticket_notes.length === 0 && sent.length === 0 && pushes.length === 0);
  var d = drops()[0];
  check('  one audit row: domain, header, list id, Message-ID, date', drops().length === 1 && d.target === 'list:<u1@x>' && d.detail.domain === 'brewco.com.au' && d.detail.header === 'both'
    && /staff\.royalhotel/.test(d.detail.list_id) && d.detail.message_id === '<u1@x>' && /28 Nov 2026/.test(d.detail.date), d);
  check('  the row never holds the address, the subject or the body', JSON.stringify(d.detail).indexOf('news@') < 0 && JSON.stringify(d.detail).indexOf('Summer') < 0 && JSON.stringify(d.detail).indexOf('Trivia') < 0, d.detail);
  var again = await inbound(mail({ from: 'news@brewco.com.au', mid: '<u1@x>', headers: [LU] }));
  check('the same Message-ID again is written once', drops().length === 1 && again.action === 'ignored', drops().length);
  await inbound(mail({ from: 'news@brewco.com.au', mid: '<u2@x>', headers: [LU] }));
  check('a different Message-ID is a second row, header named list-unsubscribe', drops().length === 2 && drops()[1].detail.header === 'list-unsubscribe');
  world();
  var g = await inbound(mail({ from: 'deals@gmail.com', mid: '<u3@x>', headers: [LI] }));
  check('a free-mail sender we do not know, List-Id only: dropped (free-mail domain never counts as a venue)', g.action === 'ignored' && DB.vp_help_tickets.length === 0 && drops()[0].detail.header === 'list-id', g);
  world();
  var od = await inbound(mail({ from: 'promo@venueplay.com.au', mid: '<u4@x>', headers: [LU] }));
  check('our own domain is never a "business domain" match', od.action === 'ignored' && DB.vp_help_tickets.length === 0, od);
  world();
  var nomid = await inbound(mail({ from: 'news@brewco.com.au', mid: '', headers: [LU] }));
  check('no Message-ID: still dropped and still written down', nomid.action === 'ignored' && drops().length === 1 && drops()[0].target === 'list:no-id', drops());
  world();
  var keep = vpaAudit; vpaAudit = async function () { return false; };
  var nolog = await inbound(mail({ from: 'news@brewco.com.au', mid: '<u5@x>', headers: [LU] }));
  vpaAudit = keep;
  check('a failed audit write still drops quietly (no ticket, no bounce)', nolog.action === 'ignored' && DB.vp_help_tickets.length === 0, nolog);

  print('3. A LOOKUP THAT FAILS COUNTS AS KNOWN');
  world(); FAIL['vp_venue_groups:GET'] = 1;
  var e1 = await inbound(mail({ from: 'news@brewco.com.au', mid: '<e1@x>', headers: [LU] }));
  check('a refused read (503): a ticket, not a drop', e1.action === 'ticket' && DB.vp_help_tickets.length === 1 && drops().length === 0, e1);
  world(); THROWN.vp_prospects = 1;
  var e2 = await inbound(mail({ from: 'news@brewco.com.au', mid: '<e2@x>', headers: [LU] }));
  check('a thrown read (network): a ticket, not a drop', e2.action === 'ticket' && DB.vp_help_tickets.length === 1 && drops().length === 0, e2);
  world(); THROWN.pp_licences = 1;
  var e3 = await inbound(mail({ from: 'news@brewco.com.au', mid: '<e3@x>', headers: [LU] }));
  check('a thrown PartyPlay buyer read: a ticket', e3.action === 'ticket', e3);

  print('4. A REPLY ON A TICKET THREAD WITH A LIST HEADER IS A NOTE');
  world();
  await inbound(mail({ from: 'Jo <jo@someclub.org.au>', mid: '<t1@x>' }));
  var first = DB.vp_help_tickets[0];
  var re = await inbound(mail({ from: 'Jo <jo@someclub.org.au>', mid: '<t2@x>', subject: 'Re: The TV is blank tonight (ticket ' + first.ticket_no + ', ref ' + helpRef(first.reply_token) + ')',
    body: 'Fixed now, thanks.', headers: [LI, LU] }));
  check('a reply quoting the reference, sent through a group with List-Id: a note on that ticket', re.action === 'note' && re.ticket_no === first.ticket_no
    && DB.vp_help_ticket_notes.some(function (n) { return n.kind === 'email_in' && n.body === 'Fixed now, thanks.'; }) && DB.vp_help_tickets.length === 1, re);
  var bad = await inbound(mail({ from: 'Jo <jo@someclub.org.au>', mid: '<t3@x>', subject: 'Re: (ticket ' + first.ticket_no + ', ref ZZZZ-ZZZZ)', headers: [LI] }));
  check('a wrong reference from an unknown list sender is dropped, never written on the ticket', bad.action === 'ignored' && DB.vp_help_tickets.length === 1
    && DB.vp_help_ticket_notes.filter(function (n) { return n.kind === 'email_in'; }).length === 1, bad);

  print('5. EVERYTHING ELSE IS UNCHANGED');
  world();
  var inst = await inbound(mail({ from: 'Joseph <joseph@instantly.ai>', mid: '<i1@x>', subject: 'Your receipt', headers: [LU] }));
  check('Instantly with List-Unsubscribe is still supplier mail (row 913), no ticket, no drop row', inst.action === 'supplier' && DB.vp_help_tickets.length === 0 && drops().length === 0, inst);
  world();
  var plain = await inbound(mail({ from: 'Brew Co <news@brewco.com.au>', mid: '<p1@x>' }));
  check('no list headers: an ordinary ticket, as before, no drop row', plain.action === 'ticket' && drops().length === 0, plain);
  world();
  var empty = await inbound(mail({ from: 'news@brewco.com.au', mid: '<p2@x>', headers: ['List-Unsubscribe: ', 'List-Id: '] }));
  check('empty list headers: an ordinary ticket, as before', empty.action === 'ticket' && drops().length === 0, empty);
  world();
  var nr = await inbound(mail({ from: 'no-reply@royalhotel.com.au', mid: '<p3@x>', headers: [LU] }));
  check('a no-reply sender on a venue domain with a list header: still ignored, no ticket', nr.action === 'ignored' && DB.vp_help_tickets.length === 0, nr);
  world();
  var ooo = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<p4@x>', headers: [LU, 'Auto-Submitted: auto-replied'] }));
  check('a known venue\'s auto-reply with a list header: still ignored as an automatic reply', ooo.action === 'ignored' && ooo.why === 'automatic reply' && DB.vp_help_tickets.length === 0, ooo);
  world();
  var bulk = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<p5@x>', headers: [LU, 'Precedence: bulk'] }));
  check('a known venue\'s Precedence: bulk mail: still ignored as bulk', bulk.action === 'ignored' && bulk.why === 'bulk mail', bulk);
  world(); DB.vp_help_blocklist = [{ kind: 'domain', value: 'brewco.com.au' }];
  var blk = await inbound(mail({ from: 'news@brewco.com.au', mid: '<p6@x>', headers: [LU] }));
  check('a blocked sender with a list header: still spam, no drop row', blk.action === 'spam' && drops().length === 0, blk);
  world();
  var dupe = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<p7@x>', headers: [LU] }));
  var dupe2 = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<p7@x>', headers: [LU] }));
  check('the same known message twice is one ticket', dupe.action === 'ticket' && dupe2.action === 'duplicate' && DB.vp_help_tickets.length === 1, [dupe, dupe2]);
  world();
  var pp = await inbound(mail({ from: 'partymum@gmail.com', to: 'hello@partyplay.com.au', mid: '<p8@x>', headers: [LU] }), 'hello@help.partyplay.com.au');
  check('a PartyPlay buyer writing to PartyPlay with a list header: a partyplay ticket', pp.action === 'ticket' && DB.vp_help_tickets[0].brand === 'partyplay', pp);

  print('6. THE CODE');
  check('helpIgnoreEmail itself still names a list mail "a mailing list"', helpIgnoreEmail({ from: { email: 'a@b.com.au' }, title: '', headers: { 'list-id': 'x' } }) === 'a mailing list');
  check('helpWithoutListHeaders clears only the two list headers', (function () { var m = helpWithoutListHeaders({ from: { email: 'a@b.com.au' }, title: '', headers: { 'list-id': 'x', 'list-unsubscribe': 'y', precedence: 'bulk' } });
    return !m.headers['list-id'] && !m.headers['list-unsubscribe'] && m.headers.precedence === 'bulk'; })());
  world();
  check('helpListSenderKnown: no address is not known', (await helpListSenderKnown(ENV, '')) === false);
  check('helpListSenderKnown: a stranger is not known', (await helpListSenderKnown(ENV, 'x@stranger.example.com')) === false);
  check('helpListSenderKnown: the venue owner is known', (await helpListSenderKnown(ENV, 'owner@royalhotel.com.au')) === true);
  check('helpListSenderKnown: a stranger on gmail where a venue owner is also on gmail is not known', (await helpListSenderKnown(ENV, 'someone@gmail.com')) === false);

  print('7. v2 (review fixes): THE FREE-MAIL LIST IS COMPLETE (S1)');
  /* Each domain added on 28 Nov 2026: with a venue account AND a prospect on it, a stranger on the same domain is never
     known by domain (it would make every newsletter from that ISP a ticket); the account's own address still is. */
  var ADDED = ['westnet.com.au', 'dodo.com.au', 'iprimus.com.au', 'ozemail.com.au', 'adam.com.au', 'aapt.net.au', 'exetel.com.au', 'netspace.net.au',
    'activ8me.net.au', 'people.net.au', 'spin.net.au', 'aussiebb.com.au', 'y7mail.com', 'rocketmail.com', 'mac.com', 'hotmail.co.uk',
    'live.co.uk', 'hotmail.co.nz', 'outlook.co.nz', 'yahoo.co.nz', 'gmail.co.nz', 'xtra.co.nz', 'slingshot.co.nz', 'orcon.net.nz',
    'vodafone.co.nz', 'gmx.com', 'mail.com', 'zoho.com', 'fastmail.com'];
  for (var a = 0; a < ADDED.length; a++) {
    world();
    DB.venueplay_founding.push({ id: 'fF' + a, contact_email: 'pubowner@' + ADDED[a], status: 'card_on_file' });
    DB.vp_prospects.push({ venue_id: null, founding_id: null, email: 'gm@' + ADDED[a], created_at: '2026-11-01T00:00:00Z' });
    var strangerKnown = await helpListSenderKnown(ENV, 'deals@' + ADDED[a]), ownerKnown = await helpListSenderKnown(ENV, 'pubowner@' + ADDED[a]);
    check(ADDED[a] + ': a stranger is never known by domain; the account address still is', strangerKnown === false && ownerKnown === true, [strangerKnown, ownerKnown]);
  }
  world(); DB.vp_prospects.push({ venue_id: null, founding_id: null, email: 'gm@ozemail.com.au', created_at: '2026-11-01T00:00:00Z' });
  check('a stranger on a free-mail SUBDOMAIN (mail.ozemail.com.au) is not known by domain either', (await helpListSenderKnown(ENV, 'deals@mail.ozemail.com.au')) === false);
  world(); DB.vp_prospects.push({ venue_id: null, founding_id: null, email: 'gm@westnet.com.au', created_at: '2026-11-01T00:00:00Z' });
  var wn = await inbound(mail({ from: 'Deals <deals@westnet.com.au>', mid: '<w1@x>', headers: [LU] }));
  check('a westnet newsletter where a prospect is on westnet: dropped with one audit row, no ticket', wn.action === 'ignored' && DB.vp_help_tickets.length === 0 && drops().length === 1, wn);

  print('8. v2: PRECEDENCE: LIST (GOOGLE GROUPS, MAILMAN) IS A LIST HEADER; BULK AND JUNK UNCHANGED (S2)');
  var PL = 'Precedence: list', GG = 'List-Id: <royal-staff.googlegroups.com>';
  world();
  var gg = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g1@x>', headers: [GG, PL] }));
  check('the venue owner through a Google group (List-Id + Precedence: list): a ticket on the venue', gg.action === 'ticket' && DB.vp_help_tickets[0].venue_id === VA && drops().length === 0, gg);
  world();
  var pl = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g2@x>', headers: [PL] }));
  check('the venue owner with Precedence: list alone: a ticket', pl.action === 'ticket' && DB.vp_help_tickets.length === 1, pl);
  world();
  var plk = await inbound(mail({ from: 'ap@pubgroup.com.au', mid: '<g3@x>', headers: [PL, LU] }));
  check('a group billing address with Precedence: list + List-Unsubscribe: a ticket', plk.action === 'ticket', plk);
  world();
  var sgg = await inbound(mail({ from: 'news@brewco.com.au', mid: '<g4@x>', headers: [GG, PL] }));
  check('a stranger through a group (List-Id + Precedence: list): dropped as a mailing list, ONE audit row', sgg.action === 'ignored' && sgg.why === 'a mailing list'
    && DB.vp_help_tickets.length === 0 && drops().length === 1 && drops()[0].detail.header === 'list-id', [sgg, drops()]);
  world();
  var spl = await inbound(mail({ from: 'news@brewco.com.au', mid: '<g5@x>', headers: [PL] }));
  check('a stranger with Precedence: list alone: dropped, ONE audit row naming the header', spl.action === 'ignored' && spl.why === 'a mailing list'
    && DB.vp_help_tickets.length === 0 && drops().length === 1 && drops()[0].detail.header === 'precedence-list', [spl, drops()]);
  world();
  var pb = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g6@x>', headers: ['Precedence: bulk'] }));
  check('the venue owner with Precedence: bulk alone: still ignored as bulk mail, no drop row', pb.action === 'ignored' && pb.why === 'bulk mail' && DB.vp_help_tickets.length === 0 && drops().length === 0, pb);
  world();
  var pbg = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g7@x>', headers: [GG, 'Precedence: bulk'] }));
  check('the venue owner with List-Id + Precedence: bulk: still ignored as bulk mail', pbg.action === 'ignored' && pbg.why === 'bulk mail' && DB.vp_help_tickets.length === 0, pbg);
  world();
  var pj = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g8@x>', headers: ['Precedence: junk'] }));
  check('the venue owner with Precedence: junk: still ignored as bulk mail', pj.action === 'ignored' && pj.why === 'bulk mail' && DB.vp_help_tickets.length === 0, pj);
  world();
  var sb = await inbound(mail({ from: 'news@brewco.com.au', mid: '<g9@x>', headers: ['Precedence: bulk'] }));
  check('a stranger with Precedence: bulk: still dropped as bulk mail with no audit row (as today)', sb.action === 'ignored' && sb.why === 'bulk mail' && drops().length === 0, sb);
  world();
  var pla = await inbound(mail({ from: 'owner@royalhotel.com.au', mid: '<g10@x>', headers: [PL, 'Auto-Submitted: auto-replied'] }));
  check('the venue owner\'s auto-reply with Precedence: list: still an automatic reply', pla.action === 'ignored' && pla.why === 'automatic reply' && DB.vp_help_tickets.length === 0, pla);
  check('helpIgnoreEmail names Precedence: list "a mailing list"', helpIgnoreEmail({ from: { email: 'a@b.com.au' }, title: '', headers: { precedence: 'List' } }) === 'a mailing list');
  check('helpWithoutListHeaders clears Precedence: list but keeps bulk', (function () {
    var a1 = helpWithoutListHeaders({ from: { email: 'a@b.com.au' }, title: '', headers: { precedence: 'list' } });
    var a2 = helpWithoutListHeaders({ from: { email: 'a@b.com.au' }, title: '', headers: { precedence: 'bulk' } });
    return !a1.headers.precedence && a2.headers.precedence === 'bulk'; })());

  print('9. v2: AN ADDRESS WITH A COMMA, A BRACKET OR A QUOTE IS LOOKED UP, NOT COUNTED KNOWN BY A REFUSED READ (S4)');
  world();
  var cm = await inbound(mail({ from: 'Brew Co <news,letter@brewco.com.au>', mid: '<c1@x>', headers: [LU] }));
  check('a stranger whose address has a comma: dropped with one audit row (the read is answered, not refused)', cm.action === 'ignored' && DB.vp_help_tickets.length === 0 && drops().length === 1, cm);
  world();
  check('helpListSenderKnown: a stranger with a comma is not known', (await helpListSenderKnown(ENV, 'news,letter@gmail.com')) === false);
  check('helpListSenderKnown: a stranger with brackets is not known', (await helpListSenderKnown(ENV, 'news(1)@gmail.com')) === false);
  check('helpListSenderKnown: a stranger with a quote is not known', (await helpListSenderKnown(ENV, 'news"x@gmail.com')) === false);
  check('helpListSenderKnown: a * is not a wildcard (a gmail stranger "*" does not match the gmail owner)', (await helpListSenderKnown(ENV, '*@gmail.com')) === false);
  DB.venueplay_founding.push({ id: 'fC', contact_email: 'jo,smith@gmail.com', status: 'card_on_file' }, { id: 'fQ', invoice_email: 'books"(x)@gmail.com', status: 'card_on_file' });
  check('helpListSenderKnown: a venue contact WITH a comma is found by the lookup', (await helpListSenderKnown(ENV, 'jo,smith@gmail.com')) === true);
  check('helpListSenderKnown: a venue invoice address with a quote and brackets is found', (await helpListSenderKnown(ENV, 'books"(x)@gmail.com')) === true);
  world(); FAIL['venueplay_founding:GET'] = 1;
  check('a refused read for a comma address still counts as known (fail safe)', (await helpListSenderKnown(ENV, 'news,letter@gmail.com')) === true);

  print('\n' + (fails ? fails + ' OF ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED'));   // the one pass judge's words (tools/passwording.py)
  if (fails) throw new Error(fails + ' failed');
})().catch(function (e) { print('THREW ' + (e && e.stack || e)); throw e; });
