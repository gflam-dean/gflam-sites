/* A CUSTOMER'S REPLY ON AN OLD TICKET IS SEEN (audit 28 Dec 2026, A14-15 F1, the 1062 class).

   Mick replied on ticket 1062, made 3 weeks earlier, asking for a demo. The reply was stored as an email_in note; the badge
   counted status=new only, no phone buzzed (only a capped email), and Needs reply sorted by when the ticket was MADE, so it
   sat at the bottom saying "3 weeks ago". Nobody saw it for 2 days.

   This runs the REAL email-in route (helpInboundEmail), the HQ badge (helpAdminCount), the list (helpAdminList), HQ reply
   and note (helpAdminReply, helpAdminNote), the phone push and peek (helpPushNew, helpPushPeek) on tools/rig-billing-worker.js,
   and the HQ page's own sort and row lines (vp-helpdesk-hq.js), and checks:
     - a reply on a 3-week-old waiting ticket counts on the badge, buzzes the phone, the peek names it, and it sorts FIRST;
     - the row says "replied N min ago", not the ticket's age;
     - an HQ reply clears it (badge, list flag, phone banner); a later customer reply brings it back;
     - an INTERNAL note never clears it, staff or machine (review 29 Dec: that was the 1062 miss again), and never counts
       as a customer reply; setting the ticket to Waiting or Closed takes it off the badge;
     - a reply on a Log a call (phone channel) ticket or a still-new ticket is named by the peek and its banner stays up;
     - five emails in a row buzz once, but a new question after OUR reply buzzes again;
     - a tagged reply is the customer whatever its headers (spam flag, SES, HubSpot, a typed "OOO:"): it always counts;
     - a junk ticket's reply does not push and does not count;
     - the badge keeps its role checks (no login 401, a venue login 403).

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-help-reply-seen-28dec.js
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

var nextNo = 2001, pushes = [];
/* One clock for everything (tickets, notes, the peek cursor): the database's, one second a step. */
var clock = Date.parse('2026-12-28T00:00:00Z');
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
function AGO(days) { return new Date(clock - days * 86400000).toISOString(); }
helpNow = function () { return NOW(); };
var realFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) { pushes.push(url); return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } }); }
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(true); } });
  var m = /\/rest\/v1\/(vp_help_tickets|vp_help_ticket_notes)/.exec(url);
  if (m && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body);
    if (m[1] === 'vp_help_tickets') { o.ticket_no = nextNo++; }
    o.created_at = o.created_at || NOW(); if (m[1] === 'vp_help_tickets') o.updated_at = o.created_at;
    opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  return realFetch(url, opts);
};
function U(n) { return '61000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9), OWNER_A = U(1), VA = U(101);
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body) { var h = { 'cf-connecting-ip': '203.0.113.1' }; if (user) h.Authorization = 'Bearer ' + user;
  return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
var PENV = Object.assign({}, ENV, { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify({ d: 'd', x: 'x', y: 'y' }) });
async function call(fn, user, body) { try { return await fn(req(user, body), PENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
var EP = 'https://fcm.googleapis.com/fcm/send/dean-iphone', TOK = null;
async function world() {
  DB = {}; sent.length = 0; FAIL = {}; pushes.length = 0; nextNo = 2001;
  DB.venueplay_founding = [{ id: 'fA', contact_email: 'mick@thecornerpub.com.au', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VA, name: 'The Corner Pub', founding_id: 'fA', slug: 'corner', status: 'active', created_at: '2026-01-01T00:00:00Z' }];
  DB.vp_venue_staff = [{ auth_user_id: OWNER_A, venue_id: VA, role: 'owner' }];
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
  DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = [];
  /* Ticket 1062: made 21 days ago, answered by HQ 20 days ago, now waiting on them. */
  DB.vp_help_tickets.push({ id: U(1062), ticket_no: 1062, brand: 'venueplay', category: 'sales', priority: 'normal', channel: 'email', status: 'waiting',
    subject: 'Trivia demo', message: 'Can we see it?', contact_name: 'Mick', contact_email: 'mick@thecornerpub.com.au', venue_id: VA,
    reply_token: 'sc_s3W4TIcTU1062', created_at: AGO(21), updated_at: AGO(20) });
  DB.vp_help_ticket_notes.push({ id: U(5001), ticket_id: U(1062), kind: 'reply', body: 'Hi Mick, here is how it works.', author: 'Dean', author_id: ADMIN, created_at: AGO(20) });
  /* Five newer open tickets in Needs reply, made over the last two weeks, none replied to by the customer. */
  for (var i = 0; i < 5; i++) DB.vp_help_tickets.push({ id: U(1100 + i), ticket_no: 1100 + i, brand: 'venueplay', category: 'venue_support', priority: 'normal', channel: 'email',
    status: 'open', subject: 'Newer ' + i, contact_email: 'p' + i + '@pub.com.au', created_at: AGO(14 - 2 * i), updated_at: AGO(14 - 2 * i) });
  var sub = await call(helpAdminPushSubscribe, ADMIN, { endpoint: EP, filter: 'all', device_label: 'Dean iPhone' });
  TOK = sub.body.token;
  DB.vp_help_push_subs[0].last_peek_at = NOW();
}
function raw(o) {
  return ['From: ' + o.from, 'To: support@venueplay.com.au', 'Subject: ' + o.subject, 'Message-ID: <m' + (nextNo + Math.random()) + '@example.com>',
    'Content-Type: text/plain; charset=utf-8', '', o.body || 'Can we do a demo Thursday?'].join('\r\n');
}
async function inbound(o) { return await helpInboundEmail({ to: 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: raw(o) }, PENV); }
function T(no) { return DB.vp_help_tickets.filter(function (t) { return t.ticket_no === no; })[0]; }
function alerts() { return sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; }); }
async function count() { return (await call(helpAdminCount, ADMIN, {})).body; }
async function list() { return (await call(helpAdminList, ADMIN, {})).body.tickets || []; }
async function peek(showing) { return (await call(helpPushPeek, null, { endpoint: EP, token: TOK, showing: showing || [] })).body; }
async function micksReply(body) { return await inbound({ from: 'Mick <mick@thecornerpub.com.au>', subject: 'Re: Trivia demo ' + helpReplyTag(T(1062)), body: body }); }

/* The HQ page's own sort and lastIn, from this repo's file (not outside input), run on the Worker's list. eval is safe here:
   it runs lines of our own checked-in page, the same pattern as test-help-junk.js PART 3. */
var hq = readFile('venueplay/app/vp-helpdesk-hq.js');
var li = /function lastIn\(t\) \{[^\n]*\}/.exec(hq);
var lastIn = li ? eval('(' + li[0] + ')') : function (t) { return t.created_at; };
var srt = /list\.sort\((function \(a, b\) \{\n[\s\S]*?\n    \})\);/.exec(hq);
var S = { view: 'needs' };
var cmp = srt ? eval('(' + srt[1] + ')') : function () { return 0; };
var iv = /function inView\(t, v\) \{[^\n]*\}/.exec(hq);
var VIEWS = eval(/var VIEWS = (\[.*\]);/.exec(hq)[1]);
var inView = eval('(' + iv[0] + ')');
function needs(rows) { return rows.filter(function (t) { return inView(t, 'needs'); }).sort(cmp).map(function (t) { return t.ticket_no; }); }

(async function () {
  check('the HQ page\'s own sort, lastIn and inView were found and are the ones run here', !!srt && !!li && !!iv, [!!srt, !!li, !!iv]);
  print('1. BEFORE THE REPLY: 1062 is handled and old');
  await world();
  var c0 = await count();
  check('the badge counts nothing waiting (no new ticket, no reply)', c0.new === 0 && !c0.replied, c0);
  var n0 = needs(await list());
  check('1062 (waiting on them) is not in Needs reply', n0.indexOf(1062) < 0, n0);

  print('2. MICK REPLIES ON THE 3-WEEK-OLD TICKET');
  sent.length = 0; pushes.length = 0;
  var r = await micksReply('Can we do a demo Thursday?');
  check('the reply threads as a note on 1062 (no new ticket)', r.action === 'note' && r.ticket_no === 1062 && DB.vp_help_tickets.length === 6, r);
  check('1062 moves from waiting to open (as before)', T(1062).status === 'open', T(1062).status);
  check('the team alert email still goes (as before)', alerts().length === 1, alerts().map(function (m) { return m.subject; }));
  check('the phone is BUZZED, the same push a new ticket sends', pushes.length === 1 && pushes[0] === EP, pushes);
  var c1 = await count();
  check('the badge counts it: replied 1 (new stays 0)', c1.new === 0 && c1.replied === 1, c1);
  var pk = await peek();
  check('the phone peek names 1062 as "Customer replied"', pk.count === 1 && pk.ticket_no === 1062 && pk.label === 'Customer replied' && pk.brand === 'venueplay', pk);
  check('the peek still answers nothing personal (same fields as a new ticket)', Object.keys(pk).sort().join() === 'brand,category,count,handled,label,ticket_no,urgent', Object.keys(pk));
  check('a second peek with nothing new names nothing (the cursor moved past the reply)', (await peek()).count === 0);
  var pk2 = await peek([1062]);
  check('its banner stays up while it waits on us (it is open, but not answered)', (pk2.handled || []).indexOf(1062) < 0, pk2);
  var L = await list(), t62 = L.filter(function (t) { return t.ticket_no === 1062; })[0];
  check('the list marks 1062 awaiting_us with the time Mick wrote', t62 && t62.awaiting_us === true && t62.last_in_at && Date.parse(t62.last_in_at) > Date.parse(t62.created_at) + 20 * 86400000, t62);
  check('the five newer tickets are not marked awaiting_us', L.filter(function (t) { return t.ticket_no !== 1062 && t.awaiting_us; }).length === 0);
  var n1 = needs(L);
  check('Needs reply puts 1062 FIRST, above every newer ticket', n1[0] === 1062 && n1.length === 6, n1);
  check('the row says "replied <when>" from the reply, not the ticket age',
    /t\.awaiting_us && t\.last_in_at \? '<span class="hdreplied" title="' \+ hdEsc\(when\(t\.last_in_at\)\) \+ '">' \+ hdEsc\("replied " \+ ago\(t\.last_in_at\)\)/.test(hq));
  var A = { priority: 'urgent', created_at: AGO(1), status: 'open' }, B = { priority: 'normal', created_at: AGO(30), last_in_at: AGO(0), status: 'open' };
  check('urgent still sorts above a fresh reply', [B, A].sort(cmp)[0] === A);
  check('the HQ page keeps the banner of a ticket waiting on us (handledNos)', /\(t\.status !== "new" && !t\.awaiting_us\) \|\| t\.assigned_to/.test(hq));

  print('3. HQ REPLIES: IT CLEARS');
  var rep = await call(helpAdminReply, ADMIN, { id: U(1062), body: 'Thursday 2pm works, Mick.' });
  check('HQ reply goes', rep.status === 200, rep.body);
  var c2 = await count();
  check('the badge drops back to 0 replied', c2.replied === 0, c2);
  var t62b = (await list()).filter(function (t) { return t.ticket_no === 1062; })[0];
  check('the list no longer marks 1062 awaiting_us', t62b && t62b.awaiting_us === false, t62b);
  var pk3 = await peek([1062]);
  check('and its phone banner is now handled (it clears)', (pk3.handled || []).indexOf(1062) >= 0, pk3);
  sent.length = 0; pushes.length = 0;
  clock += 10 * 60000;   // ten minutes on: not the same burst
  await micksReply('Great, see you then.');
  var c3 = await count();
  check('a LATER customer reply brings it back (count 1, pushed again)', c3.replied === 1 && pushes.length === 1, [c3, pushes.length]);

  print('4. AN INTERNAL NOTE IS NOT AN ANSWER; WAITING OR CLOSED TAKES IT OFF');
  DB.vp_help_ticket_notes.push({ id: U(5100), ticket_id: U(1062), kind: 'note', author: 'receipt survey', body: 'survey answer', created_at: NOW() });
  check('a machine note (no author_id) does not clear a waiting reply', (await count()).replied === 1);
  var nt = await call(helpAdminNote, ADMIN, { id: U(1062), body: 'Need Dean to confirm Thursday before we answer.' });
  check('an HQ staff INTERNAL note does NOT clear it (the customer has had no answer): still on the badge', nt.status === 200 && (await count()).replied === 1);
  var t62c = (await list()).filter(function (t) { return t.ticket_no === 1062; })[0];
  check('and the list still marks it awaiting_us', t62c && t62c.awaiting_us === true, t62c);
  var pk4 = await peek([1062]);
  check('and its phone banner stays up', (pk4.handled || []).indexOf(1062) < 0, pk4);
  var wt = await call(helpAdminUpdate, ADMIN, { id: U(1062), status: 'waiting' });
  check('setting it to Waiting (handled by phone) takes it off the badge', wt.status === 200 && T(1062).status === 'waiting' && (await count()).replied === 0, [wt.status, wt.body, T(1062).status]);
  var t62d = (await list()).filter(function (t) { return t.ticket_no === 1062; })[0];
  check('and the list no longer marks it awaiting_us', t62d && t62d.awaiting_us === false, t62d);
  clock += 10 * 60000;
  await micksReply('One more question.');
  check('a fresh reply after Waiting brings it back', T(1062).status === 'open' && (await count()).replied === 1);
  var cl = await call(helpAdminUpdate, ADMIN, { id: U(1062), status: 'closed' });
  check('setting it to Closed takes it off the badge too', cl.status === 200 && T(1062).status === 'closed' && (await count()).replied === 0, [cl.status, T(1062).status]);
  sent.length = 0; pushes.length = 0;
  var nt2 = await call(helpAdminNote, ADMIN, { id: U(1101), body: 'Checked their TV.' });
  check('an HQ note on a ticket the customer never replied on does not count as a reply, and buzzes nothing',
    nt2.status === 200 && (await count()).replied === 0 && pushes.length === 0, [nt2.status, pushes.length]);
  check('and it is not marked awaiting_us in the list', (await list()).filter(function (t) { return t.awaiting_us; }).length === 0);

  print('4b. A REPLY ON A LOG A CALL TICKET OR A STILL-NEW TICKET IS NAMED');
  await world();
  T(1062).channel = 'phone';
  sent.length = 0; pushes.length = 0;
  await micksReply('Following up on our call.');
  var pp = await peek();
  check('a reply on a phone-channel (Log a call) ticket pushes and the peek names it', pushes.length === 1 && pp.count === 1 && pp.ticket_no === 1062 && pp.label === 'Customer replied', [pushes.length, pp]);
  check('and its banner stays up until HQ writes back', ((await peek([1062])).handled || []).indexOf(1062) < 0);
  await world();
  T(1062).status = 'new';
  sent.length = 0; pushes.length = 0;
  await micksReply('Anyone there?');
  var pn = await peek();
  check('a reply on a ticket still NEW pushes and the peek names it', pushes.length === 1 && pn.count === 1 && pn.ticket_no === 1062, [pushes.length, pn]);
  check('and it is counted once (as new), never twice', (await count()).new === 1 && (await count()).replied === 0);

  print('4c. FIVE EMAILS IN A ROW BUZZ ONCE; A NEW QUESTION AFTER OUR REPLY BUZZES');
  await world();
  sent.length = 0; pushes.length = 0;
  for (var k = 0; k < 5; k++) await micksReply('msg ' + k);
  check('five replies inside 5 minutes: ONE push (the banner is already up)', pushes.length === 1, pushes.length);
  check('all five are kept on the ticket and it counts once', DB.vp_help_ticket_notes.filter(function (n) { return n.ticket_id === U(1062) && n.kind === 'email_in'; }).length === 5 && (await count()).replied === 1);
  clock += 10 * 60000; pushes.length = 0;
  await micksReply('later');
  check('a reply 10 minutes later buzzes again', pushes.length === 1, pushes.length);
  /* X1 (round 2): Mick writes, HQ answers a minute later, Mick asks something new inside 5 minutes: that buzzes. */
  await world();
  sent.length = 0; pushes.length = 0;
  await micksReply('Demo Thursday?');
  var xr = await call(helpAdminReply, ADMIN, { id: U(1062), body: 'Thursday 2pm works.' });
  pushes.length = 0;
  await micksReply('Actually can we make it 3pm?');
  check('a new question 1 minute after OUR reply still buzzes (the burst rule restarts at our reply) and counts', xr.status === 200 && pushes.length === 1 && (await count()).replied === 1, [xr.status, pushes.length]);

  print('4d. A TAGGED REPLY IS THE CUSTOMER, WHATEVER ITS HEADERS (round 2 MUST: no junk sorting on a reply)');
  var H = [
    ['a typed "OOO:" subject from a person', 'OOO: back Monday, Tuesday works TAG', []],
    ['a server spam flag (X-Spam: Yes) on a real reply', 'Re: Trivia demo TAG', ['X-Spam: Yes']],
    ['X-Spam-Status: Yes, score=5.2', 'Re: Trivia demo TAG', ['X-Spam-Status: Yes, score=5.2']],
    ['a reply relayed via Amazon SES (Feedback-ID)', 'Re: Trivia demo TAG', ['Feedback-ID: 1.us-east-1.abc:AmazonSES']],
    ['a reply sent from HubSpot (X-Mailer: HubSpot)', 'Re: Trivia demo TAG', ['X-Mailer: HubSpot']],
  ];
  for (var h = 0; h < H.length; h++) {
    await world();
    sent.length = 0; pushes.length = 0;
    var hr = await helpInboundEmail({ to: 'support@help.venueplay.com.au', from: 'bounce@srs.migadu.com', raw: ['From: Mick <mick@thecornerpub.com.au>', 'To: support@venueplay.com.au',
      'Subject: ' + H[h][1].replace('TAG', helpReplyTag(T(1062))), 'Message-ID: <h' + h + '@example.com>'].concat(H[h][2]).concat(['Content-Type: text/plain; charset=utf-8', '', 'Yes Thursday 2pm please.']).join('\r\n') }, PENV);
    var hc = await count();
    check('MUST COUNT: ' + H[h][0] + ': threads as the customer, reopens, alerts, pushes, counts',
      hr.action === 'note' && !hr.machine && T(1062).status === 'open' && pushes.length === 1 && alerts().length === 1 && hc.replied === 1 &&
      DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === U(1062) && n.kind === 'email_in'; }), [hr, T(1062).status, pushes.length, alerts().length, hc]);
  }

  print('5. JUNK TICKETS DO NOT PUSH OR COUNT');
  await world();
  T(1062).junk = 'auto_reply'; T(1062).status = 'closed';
  sent.length = 0; pushes.length = 0;
  r = await micksReply('Are you there?');
  check('a reply on a junk ticket threads (as before) but sends NO push', r.action === 'note' && pushes.length === 0, [r, pushes]);
  var cj = await count();
  check('and does not count on the badge', !cj.replied, cj);
  var pj = await peek();
  check('and the peek does not name it', pj.count === 0 && !pj.ticket_no, pj);
  T(1062).junk = '';
  check('once HQ said Not junk (junk "") it counts like any reply', (await count()).replied === 1);

  print('6. ROLE CHECKS KEPT');
  var c401 = await call(helpAdminCount, null, {}), c403 = await call(helpAdminCount, OWNER_A, {});
  check('no login: the badge count is refused 401', c401.status === 401, c401);
  check('a venue login: refused 403, no counts leak', c403.status === 403 && c403.body.replied === undefined, c403);
  var l403 = await call(helpAdminList, OWNER_A, {});
  check('a venue login cannot read the list (with its new fields)', l403.status === 403 && !l403.body.tickets, l403.status);

  print('7. THE BADGE ON THE PAGE');
  check('the badge shows new + replied, and the app icon badge too', /tot = nw \+ rp/.test(hq) && /b\.hidden = !tot;/.test(hq) && /setAppBadge\(tot\)/.test(hq));
  check('the badge text keeps the "N (M urgent)" form HQ home reads', /b\.textContent = tot \+ \(ur \? " \(" \+ ur \+ " urgent\)" : ""\);/.test(hq));
  check('no em dash in the new words', !/\u2014/.test(hq));

  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print('1 FAILED'); });
