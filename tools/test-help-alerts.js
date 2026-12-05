/* HELP DESK ALERTS BY TEAM AND BY BRAND, run for real (Dean, 2 Nov 2026: "every different email
   needs its own notifications for different teams", then "split notifications by brand too").

   1. The kind AND the brand of an emailed ticket come from the address the customer wrote to. Every
      email reaches the Worker through a hello@ mailbox forward (envelope hello@help.<brand>), so the
      original To, then Cc, is read: To, Cc, mixed case, display names, a PartyPlay email that lands
      first on venueplay's help address, and a forged display name that must not count.
   2. Each device ticks kinds per brand. The device filter, the old saved words mapped across, the
      subscribe before and after migration 144, the HQ page's own lists equal to the Worker's.
   3. Each alert email goes to that team's own address on the ticket's brand; VP_HELP_ALERT_ROUTES
      overrides, bad JSON is ignored, X-VP-Help: alert is on every one.

   Runs the REAL venueplay-api-FULL.js on tools/rig-billing-worker.js (fake PostgREST, fake Resend).
   Run from the repo root:  jsc tools/test-help-alerts.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var __rnd = 7;
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) { __rnd = (Math.imul(__rnd, 1103515245) + 12345) >>> 0; a[i] = (__rnd >>> 16) & 255; } return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
      for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); },
    importKey: function () { return Promise.resolve({ fake: true }); },
    sign: function () { return Promise.resolve(new Uint8Array(64).buffer); } } };

/* The column's CHECK as the database holds it: 106 allowed all and urgent_sales, 137 adds bad_feedback,
   144 adds a comma list of ticks. MIG = which have been run. */
var MIG = { m137: false, m144: false }, pushes = [];
function filterAllowed(f) {
  if (f === 'all' || f === 'urgent_sales') return true;
  if (f === 'bad_feedback') return MIG.m137 || MIG.m144;
  return MIG.m144 && f.length <= 400 && /^(venueplay|partyplay):[a-z_]{3,20}(,(venueplay|partyplay):[a-z_]{3,20}){0,19}$/.test(f);
}
var HITS = null, NOWMS = Date.parse('2026-11-02T00:00:00Z');
var realFetch = globalThis.fetch, clock = Date.parse('2026-11-02T00:00:00Z');
function NOW() { clock += 1000; return new Date(clock).toISOString(); }
helpNow = function () { return NOW(); };
globalThis.fetch = function (url, opts) {
  url = String(url); opts = opts || {};
  if (/^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com)\//.test(url)) {
    pushes.push(url);
    return Promise.resolve({ ok: true, status: 201, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(''); } });
  }
  if (/\/rest\/v1\/rpc\/vp_help_hit$/.test(url)) {
    /* HITS, when a section turns it on (26 Nov 2026): the database's own counter, one count per key per window, so a
       "once an hour" or "once in 2 hours" limit is run for real on a fake clock. Off: every hit is allowed, as before. */
    var hb = JSON.parse(opts.body), hv = true;
    if (HITS) { var he = HITS[hb.p_key]; if (!he || NOWMS >= he.until) he = HITS[hb.p_key] = { n: 0, until: NOWMS + hb.p_window_secs * 1000 }; he.n++; hv = he.n <= hb.p_limit; }
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(hv); } });
  }
  if (/\/rest\/v1\/vp_help_push_subs/.test(url) && (opts.method || 'GET') === 'POST') {
    var ps = JSON.parse(opts.body);
    if (!filterAllowed(ps.filter)) return Promise.resolve({ ok: false, status: 400, json: function () { return Promise.resolve({ code: '23514' }); },
      text: function () { return Promise.resolve('{"code":"23514","message":"new row violates check constraint \\"vp_help_push_subs_filter_check\\""}'); } });
    if (!ps.last_peek_at) ps.last_peek_at = NOW();
    opts = Object.assign({}, opts, { body: JSON.stringify(ps) });
  }
  if (/\/rest\/v1\/vp_help_tickets/.test(url) && (opts.method || 'GET') === 'POST') {
    var o = JSON.parse(opts.body); o.created_at = o.created_at || NOW(); opts = Object.assign({}, opts, { body: JSON.stringify(o) });
  }
  return realFetch(url, opts);
};
var ADMIN = '60000000-0000-4000-8000-000000000009', OWNER = '60000000-0000-4000-8000-000000000001';
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body) { var h = { 'cf-connecting-ip': '203.0.113.9' }; if (user) h.Authorization = 'Bearer ' + user;
  return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
function world() {
  DB = {}; sent.length = 0; pushes.length = 0; MIG.m137 = false; MIG.m144 = false;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }];
  DB.vp_venue_staff = [{ auth_user_id: OWNER, venue_id: 'v1', role: 'owner' }];
  DB.venueplay_founding = []; DB.vp_venues = []; DB.vp_help_tickets = []; DB.vp_help_ticket_notes = []; DB.vp_help_push_subs = [];
}
function mail(o) {
  return ['From: ' + (o.from || '"Jo Bloggs" <jo@example.com>')].concat(o.to === null ? [] : ['To: ' + (o.to || 'hello@venueplay.com.au')])
    .concat(o.cc ? ['Cc: ' + o.cc] : []).concat(['Subject: ' + (o.subject || 'A question'), 'Message-ID: ' + (o.mid || '<m@x>'),
    'Content-Type: text/plain; charset=utf-8', '', 'Hello there.']).join('\r\n');
}
async function inbound(to, raw, env) { return await helpInboundEmail({ to: to, from: 'bounce@srs.migadu.com', raw: raw }, env || ENV); }
function last() { return DB.vp_help_tickets[DB.vp_help_tickets.length - 1]; }
function H(o) { return helpParseEmail(mail(o)).headers; }

(async function () {
  /* The HQ page's own tick lists, run (its ALERT_ROWS to alertPreset block). */
  var hq = readFile('venueplay/app/vp-helpdesk-hq.js');
  var HQ = (new Function(hq.slice(hq.indexOf('  var ALERT_BRANDS'), hq.indexOf('  function setTicks')).replace(/catLabel\([^)]*\)/g, '""') +
    '; return { all: alertAllTicks(), preset: alertPreset };'))();
  function sameSet(a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
  print('1. THE ADDRESS THE CUSTOMER WROTE TO');
  var VPH = 'hello@help.venueplay.com.au', PPH = 'hello@help.partyplay.com.au';
  check('To: support@ through the hello@ feed is that address', helpOriginalAddress(VPH, H({ to: 'support@venueplay.com.au' })) === 'support@venueplay.com.au');
  check('To with a display name and mixed case', helpOriginalAddress(VPH, H({ to: '"VenuePlay Sales" <Sales@VenuePlay.com.au>' })) === 'sales@venueplay.com.au');
  check('Cc is read when To has no team address', helpOriginalAddress(VPH, H({ to: 'hello@venueplay.com.au', cc: 'Bob <bob@example.com>, Accounts <ACCOUNTS@venueplay.com.au>' })) === 'accounts@venueplay.com.au');
  check('To wins over Cc', helpOriginalAddress(VPH, H({ to: 'sales@venueplay.com.au', cc: 'accounts@venueplay.com.au' })) === 'sales@venueplay.com.au');
  check('several in To, a quoted comma in a name: the team address is found', helpOriginalAddress(VPH, H({ to: '"Smith, Jo" <jo@pub.com.au>, "Support, VP" <support@venueplay.com.au>' })) === 'support@venueplay.com.au');
  check('a display name that LOOKS like a team address does not count', helpOriginalAddress(VPH, H({ to: '"support@venueplay.com.au" <hello@venueplay.com.au>' })) === 'hello@venueplay.com.au');
  check('a look-alike domain does not count', helpOriginalAddress(VPH, H({ to: 'support@venueplay.com.au.evil.example, sales@xvenueplay.com.au' })) === VPH);
  check('a PartyPlay team address is that brand', helpOriginalAddress(VPH, H({ to: 'support@partyplay.com.au' })) === 'support@partyplay.com.au');
  check('PartyPlay hello@ arriving on venueplay\'s help address: PartyPlay, General', helpOriginalAddress(VPH, H({ to: 'hello@partyplay.com.au' })) === 'hello@partyplay.com.au');
  check('no To and no Cc: the envelope, unchanged', helpOriginalAddress(VPH, H({ to: null })) === VPH);
  check('an encoded name is decoded before the address is read', helpOriginalAddress(VPH, H({ to: '=?utf-8?Q?Caf=C3=A9_Sales?= <sales@venueplay.com.au>' })) === 'sales@venueplay.com.au');
  check('a direct envelope is left as it came, headers not read', helpOriginalAddress('accounts@help.venueplay.com.au', H({ to: 'sales@venueplay.com.au' })) === 'accounts@help.venueplay.com.au');
  check('a direct envelope keeps its case (a +secret is case-sensitive)', helpOriginalAddress('support+1042-AbCdEfGh12@help.venueplay.com.au', H({})) === 'support+1042-AbCdEfGh12@help.venueplay.com.au');

  world();
  await inbound(VPH, mail({ to: 'Support <support@venueplay.com.au>', mid: '<a1@x>' }));
  var t = last();
  check('an email to support@ through the hello@ feed is a venueplay Venue support ticket', t.brand === 'venueplay' && t.category === 'venue_support' && t.source_address === 'support@venueplay.com.au', t);
  await inbound(VPH, mail({ to: 'hello@venueplay.com.au', cc: 'ACCOUNTS@VENUEPLAY.COM.AU', mid: '<a2@x>' }));
  check('Cc accounts@ is Accounts', last().category === 'accounts', last());
  await inbound(VPH, mail({ to: 'hello@venueplay.com.au', mid: '<a3@x>' }));
  check('plain hello@ stays General', last().category === 'general' && last().brand === 'venueplay', last());
  await inbound(VPH, mail({ to: 'Pat <hello@partyplay.com.au>', mid: '<pp1@x>' }));
  check('the same PartyPlay email landing FIRST on venueplay\'s help address makes a PartyPlay ticket', last().brand === 'partyplay' && last().category === 'general', last());
  var n = DB.vp_help_tickets.length;
  var dup = await inbound(PPH, mail({ to: 'Pat <hello@partyplay.com.au>', mid: '<pp1@x>' }));
  check('its second copy, on PartyPlay\'s own help address, is a duplicate (Message-ID kept)', dup.action === 'duplicate' && DB.vp_help_tickets.length === n, dup);
  await inbound(PPH, mail({ to: 'hello@partyplay.com.au', mid: '<pp2@x>' }));
  await inbound(VPH, mail({ to: 'hello@partyplay.com.au', mid: '<pp2@x>' }));
  check('raced the other way round, the brand comes out the same', DB.vp_help_tickets.filter(function (x) { return x.email_message_id === '<pp2@x>'; }).map(function (x) { return x.brand; }).join() === 'partyplay');
  await inbound(PPH, mail({ to: 'sales@partyplay.com.au', mid: '<pp3@x>' }));
  check('PartyPlay sales@ copied into PartyPlay hello@ is PartyPlay Sales', last().brand === 'partyplay' && last().category === 'sales', last());
  await inbound('sales@help.venueplay.com.au', mail({ to: 'hello@venueplay.com.au', mid: '<d1@x>' }));
  check('a direct envelope to sales@help keeps working as before', last().category === 'sales' && last().source_address === 'sales@venueplay.com.au', last());
  var ig = await inbound(VPH, mail({ to: 'support@venueplay.com.au', mid: '<al@x>', from: 'Help Desk <hello@send.venueplay.com.au>' }));
  check('our own alert copied round to hello@ is still ignored', ig.action === 'ignored', ig);

  print('2. WHICH TICKETS BUZZ WHICH DEVICE');
  var TK = {
    vpVenue: { brand: 'venueplay', category: 'venue_support', priority: 'normal' },
    vpPlayer: { brand: 'venueplay', category: 'patron_support', priority: 'normal' },
    vpAcc: { brand: 'venueplay', category: 'accounts', priority: 'normal' },
    vpSales: { brand: 'venueplay', category: 'sales', priority: 'normal' },
    vpGen: { brand: 'venueplay', category: 'general', priority: 'normal' },
    vpUrgent: { brand: 'venueplay', category: 'venue_support', priority: 'urgent' },
    vpBad: { brand: 'venueplay', category: 'patron_support', priority: 'normal', bad_feedback: true },
    ppHost: { brand: 'partyplay', category: 'venue_support', priority: 'normal' },
    ppGuest: { brand: 'partyplay', category: 'patron_support', priority: 'normal' },
    ppSales: { brand: 'partyplay', category: 'sales', priority: 'normal' },
    ppUrgent: { brand: 'partyplay', category: 'general', priority: 'urgent' },
  };
  function wants(f) { return Object.keys(TK).filter(function (k) { return helpPushWants({ filter: f }, TK[k]); }).join(); }
  check('"all" (every device saved before today) gets every ticket', wants('all') === Object.keys(TK).join(), wants('all'));
  check('an empty or missing filter gets every ticket (never no alerts)', wants('') === Object.keys(TK).join() && wants(null) === Object.keys(TK).join());
  check('"urgent_sales" maps to urgent and sales on both brands, and bad player feedback', wants('urgent_sales') === 'vpSales,vpUrgent,vpBad,ppSales,ppUrgent', wants('urgent_sales'));
  check('"bad_feedback" is bad player feedback only', wants('bad_feedback') === 'vpBad', wants('bad_feedback'));
  check('PartyPlay support only: host and guest support on PartyPlay, nothing venueplay', wants('partyplay:venue_support,partyplay:patron_support') === 'ppHost,ppGuest', wants('partyplay:venue_support,partyplay:patron_support'));
  check('venueplay accounts only', wants('venueplay:accounts') === 'vpAcc', wants('venueplay:accounts'));
  check('urgent ones always, per brand: venueplay urgent does not wake a PartyPlay-only device', wants('partyplay:sales,partyplay:urgent') === 'ppSales,ppUrgent', wants('partyplay:sales,partyplay:urgent'));
  check('an urgent ticket of an unticked kind still buzzes when Urgent is ticked', wants('venueplay:general,venueplay:urgent') === 'vpGen,vpUrgent', wants('venueplay:general,venueplay:urgent'));
  check('bad player feedback is its own tick: Player support alone does not take it', wants('venueplay:patron_support') === 'vpPlayer', wants('venueplay:patron_support'));
  check('ticks in mixed case and with spaces still read', wants(' VenuePlay:Sales , partyplay:SALES ') === 'vpSales,ppSales', wants(' VenuePlay:Sales , partyplay:SALES '));
  check('a list of nothing this desk knows reads as every ticket', wants('rubbish,venueplay:nope') === Object.keys(TK).join());
  check('the "Not for me" alert ticket (its raised_by) is bad feedback, and a Player support device without the tick does not get it',
    helpPushWants({ filter: 'bad_feedback' }, { brand: 'venueplay', category: 'general', raised_by: 'automatic (player feedback)' }) &&
    !helpPushWants({ filter: 'venueplay:general' }, { brand: 'venueplay', category: 'general', raised_by: 'automatic (player feedback)' }));
  var wk = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), vpf = /const VPF_ALERT_BY = '([^']+)'/.exec(wk);
  check('the raised_by it reads is the feedback alert\'s own (when that work is in this file)', !vpf || vpf[1] === 'automatic (player feedback)', vpf && vpf[1]);

  print('   what is stored');
  check('every tick stores "all"', helpAlertFilter(helpAlertSet('all').slice()) === 'all');
  check('the urgent-and-sales ticks store "urgent_sales", in any order', helpAlertFilter(['partyplay:urgent', 'venueplay:bad_feedback', 'venueplay:sales', 'partyplay:sales', 'venueplay:urgent']) === 'urgent_sales');
  check('bad feedback alone stores "bad_feedback"', helpAlertFilter(['venueplay:bad_feedback']) === 'bad_feedback');
  check('anything else stores a comma list in one fixed order', helpAlertFilter(['partyplay:patron_support', 'venueplay:accounts']) === 'venueplay:accounts,partyplay:patron_support', helpAlertFilter(['partyplay:patron_support', 'venueplay:accounts']));
  check('nothing ticked, or ticks nobody offers, store "all"', helpAlertFilter([]) === 'all' && helpAlertFilter(['x:y']) === 'all' && helpAlertFilter('everything-please') === 'all');
  check('the old words store as themselves', helpAlertFilter('all') === 'all' && helpAlertFilter('urgent_sales') === 'urgent_sales' && helpAlertFilter('bad_feedback') === 'bad_feedback');
  check('the longest list fits the migration\'s 400 characters and its pattern', (function () { var l = helpAlertSet('all').slice(0, -1).join(','); MIG.m144 = true; var okk = filterAllowed(l); MIG.m144 = false; return okk && l.length <= 400; })());

  print('   subscribe, before and after migration 144');
  world();
  var EP = 'https://fcm.googleapis.com/fcm/send/dev-1';
  async function sub(body) { try { return await helpAdminPushSubscribe(req(ADMIN, Object.assign({ endpoint: EP }, body)), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e) } }; } }
  var r1 = await sub({ ticks: ['partyplay:venue_support', 'partyplay:patron_support'] });
  check('before 144: a team choice keeps the device on every ticket, one row, and says why', r1.body.ok && r1.body.filter === 'all' && DB.vp_help_push_subs.length === 1 && DB.vp_help_push_subs[0].filter === 'all' && /needs migration 144/.test(r1.body.note || ''), r1.body);
  check('and hands HQ back the ticks it really has (all of them)', r1.body.ticks && r1.body.ticks.length === helpAlertSet('all').length, r1.body.ticks);
  var r1b = await sub({ ticks: HQ.preset('urgent_sales') });
  check('before 144: the urgent-and-sales ticks store as "urgent_sales", no note', r1b.body.filter === 'urgent_sales' && !r1b.body.note && DB.vp_help_push_subs[0].filter === 'urgent_sales', r1b.body);
  var r1c = await sub({ filter: 'bad_feedback' });
  check('before 137 and 144: "Only bad player feedback" keeps every ticket and names 137', r1c.body.filter === 'all' && /needs migration 137/.test(r1c.body.note || ''), r1c.body);
  MIG.m144 = true;
  var r2 = await sub({ ticks: ['partyplay:venue_support', 'partyplay:patron_support'] });
  check('after 144: stored as the list, one row for the device, no note', r2.body.filter === 'partyplay:venue_support,partyplay:patron_support' && DB.vp_help_push_subs.length === 1 && DB.vp_help_push_subs[0].filter === r2.body.filter && !r2.body.note, r2.body);
  pushes.length = 0;
  var PENV = Object.assign({}, ENV, { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify({ d: 'd', x: 'x', y: 'y' }) });
  await helpPushNew(PENV, { ticket_no: 1, brand: 'venueplay', category: 'venue_support', priority: 'normal' });
  await helpPushNew(PENV, { ticket_no: 2, brand: 'partyplay', category: 'venue_support', priority: 'normal' });
  check('a PartyPlay-support device is buzzed for the PartyPlay host ticket only', pushes.length === 1 && pushes[0] === EP, pushes);
  var mine = await helpAdminPushMine(req(ADMIN, { endpoint: EP }), ENV, J);
  check('HQ reads this device\'s ticks back', mine.body.on === true && mine.body.ticks.join() === 'partyplay:venue_support,partyplay:patron_support', mine.body);
  DB.vp_help_push_subs[0].filter = 'urgent_sales';
  mine = await helpAdminPushMine(req(ADMIN, { endpoint: EP }), ENV, J);
  check('an old "urgent_sales" device reads back as its ticks', mine.body.ticks.slice().sort().join() === 'partyplay:sales,partyplay:urgent,venueplay:bad_feedback,venueplay:sales,venueplay:urgent', mine.body);
  check('a device with no alerts reads as off, every tick offered', (await helpAdminPushMine(req(ADMIN, { endpoint: 'https://fcm.googleapis.com/fcm/send/none' }), ENV, J)).body.on === false);
  check('a venue owner cannot read a device\'s alerts', (await helpAdminPushMine(req(OWNER, { endpoint: EP }), ENV, J)).status === 403);
  check('the route is wired, HQ only', /path === '\/admin\/help\/push\/mine'\)\s+return await helpAdminPushMine/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')));

  print('   the HQ page offers the same ticks the Worker knows');
  check('every tick on the page is one the Worker knows, and none is missing', sameSet(HQ.all, helpAlertSet('all')), [HQ.all, helpAlertSet('all')]);
  check('the page\'s "Only urgent ones and sales" and "Only bad player feedback" are the Worker\'s sets', sameSet(HQ.preset('urgent_sales'), helpAlertSet('urgent_sales')) && sameSet(HQ.preset('bad_feedback'), helpAlertSet('bad_feedback')));
  check('the page sends ticks, not the old radio choice', /post\("\/admin\/help\/push\/subscribe", \{ endpoint: sub\.endpoint, ticks: ticks/.test(hq) && !/name="hdaF"/.test(hq));
  check('two columns, venueplay and PartyPlay', /data-hda-brand="' \+ b \+ '"/.test(hq) && /grid-template-columns:1fr 1fr/.test(hq));
  check('the old words are still offered as quick picks', /value="all">Every ticket/.test(hq) && /value="urgent_sales">/.test(hq) && /value="bad_feedback"> Only bad player feedback/.test(hq));

  print('3. EACH TEAM\'S OWN ALERT EMAIL');
  function to(brand, cat, env) { return helpAlertTo(env || ENV, { brand: brand, category: cat }); }
  check('venueplay: accounts, sales, both supports, general to their own mailboxes',
    to('venueplay', 'accounts') === 'accounts@venueplay.com.au' && to('venueplay', 'sales') === 'sales@venueplay.com.au' &&
    to('venueplay', 'venue_support') === 'support@venueplay.com.au' && to('venueplay', 'patron_support') === 'support@venueplay.com.au' && to('venueplay', 'general') === 'hello@venueplay.com.au');
  check('PartyPlay: support to support@, and accounts and sales to PartyPlay hello@ (it has only hello@ and support@)',
    to('partyplay', 'venue_support') === 'support@partyplay.com.au' && to('partyplay', 'patron_support') === 'support@partyplay.com.au' &&
    to('partyplay', 'accounts') === 'hello@partyplay.com.au' && to('partyplay', 'sales') === 'hello@partyplay.com.au' && to('partyplay', 'general') === 'hello@partyplay.com.au');
  check('VP_HELP_ALERT_EMAIL no longer sends every alert to one place', to('venueplay', 'sales', Object.assign({}, ENV, { VP_HELP_ALERT_EMAIL: 'one@venueplay.com.au', VP_INTERNAL_EMAIL: 'two@venueplay.com.au' })) === 'sales@venueplay.com.au');
  var RENV = Object.assign({}, ENV, { VP_HELP_ALERT_ROUTES: JSON.stringify({ sales: 'Dean@Gflam.com.au', 'partyplay:sales': 'pp-sales@partyplay.com.au', general: 'not an address', accounts: 42 }) });
  check('VP_HELP_ALERT_ROUTES: a kind overrides on both brands', to('venueplay', 'sales', RENV) === 'dean@gflam.com.au');
  check('VP_HELP_ALERT_ROUTES: a brand and kind wins over the kind', to('partyplay', 'sales', RENV) === 'pp-sales@partyplay.com.au');
  check('VP_HELP_ALERT_ROUTES: a value that is not an address is ignored', to('venueplay', 'general', RENV) === 'hello@venueplay.com.au' && to('venueplay', 'accounts', RENV) === 'accounts@venueplay.com.au');
  check('VP_HELP_ALERT_ROUTES: bad JSON is ignored, the default stands', to('venueplay', 'sales', Object.assign({}, ENV, { VP_HELP_ALERT_ROUTES: '{sales: dean@' })) === 'sales@venueplay.com.au' &&
    to('venueplay', 'sales', Object.assign({}, ENV, { VP_HELP_ALERT_ROUTES: '["a@b.com"]' })) === 'sales@venueplay.com.au');

  world();
  await inbound(PPH, mail({ to: 'support@partyplay.com.au', mid: '<e1@x>' }));
  await inbound(VPH, mail({ to: 'accounts@venueplay.com.au', mid: '<e2@x>' }));
  var alerts = sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; });
  check('a PartyPlay support email alerts PartyPlay support@, subject starting PartyPlay, from PartyPlay', alerts[0] && alerts[0].to.join() === 'support@partyplay.com.au' && /^PartyPlay \u00b7 Action needed: Host support \[#/.test(alerts[0].subject) && /@send\.partyplay\.com\.au>$/.test(alerts[0].from), alerts[0]);
  check('a venueplay accounts email alerts accounts@, subject starting venueplay', alerts[1] && alerts[1].to.join() === 'accounts@venueplay.com.au' && /^venueplay \u00b7 Action needed: Accounts \[#/.test(alerts[1].subject), alerts[1]);
  check('every alert email carries X-VP-Help: alert, and goes to nobody else', alerts.length === 2 && sent.filter(function (m) { return /^\[(venueplay|PartyPlay)\]/.test(m.subject); }).every(function (m) { return m.headers['X-VP-Help'] === 'alert' && m.to.length === 1; }), sent.map(function (m) { return [m.to, m.subject, m.headers]; }));
  var back = await inbound(VPH, ['From: venueplay Help Desk <hello@send.venueplay.com.au>', 'To: accounts@venueplay.com.au', 'X-VP-Help: alert', 'Subject: ' + alerts[1].subject, 'Message-ID: <back@x>', '', 'x'].join('\r\n'));
  check('that alert, copied from accounts@ into hello@ and back in, never makes a ticket', back.action === 'ignored', back);

  print('4. PARTYPLAY MAIL GOES VIA PARTYPLAY (Dean, 2 Nov 2026: "return mail has to go via partyplay")');
  function fromFor(c, b) { var f = helpFromFor(c, b); return f.from.replace(/^.*</, '').replace('>', '') + ' / ' + f.reply_to; }
  check('PartyPlay accounts and sales answer from hello@send.partyplay.com.au, Reply-To hello@partyplay.com.au (it has no accounts@ that threads back)',
    fromFor('accounts', 'partyplay') === 'hello@send.partyplay.com.au / hello@partyplay.com.au' && fromFor('sales', 'partyplay') === 'hello@send.partyplay.com.au / hello@partyplay.com.au', [fromFor('accounts', 'partyplay'), fromFor('sales', 'partyplay')]);
  check('PartyPlay support answers from support@send.partyplay.com.au, General from hello@',
    fromFor('venue_support', 'partyplay') === 'support@send.partyplay.com.au / support@partyplay.com.au' && fromFor('patron_support', 'partyplay') === 'support@send.partyplay.com.au / support@partyplay.com.au' &&
    fromFor('general', 'partyplay') === 'hello@send.partyplay.com.au / hello@partyplay.com.au');
  check('venueplay accounts still answers from accounts@', fromFor('accounts', 'venueplay') === 'accounts@send.venueplay.com.au / accounts@venueplay.com.au');
  world();
  await inbound(VPH, mail({ to: 'Accounts <accounts@partyplay.com.au>', from: 'Pat <pat@example.com>', mid: '<ppa@x>' }));
  var ppt = last();
  check('a PartyPlay accounts email landing on venueplay\'s help address is a PartyPlay Accounts ticket', ppt.brand === 'partyplay' && ppt.category === 'accounts', ppt);
  sent.length = 0;
  var rp = await helpAdminReply(req(ADMIN, { id: ppt.id, body: 'All sorted, thanks.' }), ENV, J);
  var out = sent.filter(function (m) { return m.to.join() === 'pat@example.com'; });
  check('HQ\'s reply on it goes from hello@send.partyplay.com.au with Reply-To hello@partyplay.com.au', rp.status === 200 && out.length === 1 && /<hello@send\.partyplay\.com\.au>$/.test(out[0].from) && out[0].reply_to === 'hello@partyplay.com.au', [rp.body, out.map(function (m) { return [m.from, m.reply_to]; })]);
  world();
  await inbound(VPH, mail({ to: 'hello@partyplay.com.au', from: 'Pat <pat@example.com>', mid: '<ppb@x>' }));
  await inbound(PPH, mail({ to: 'support@partyplay.com.au', from: 'Lee <lee@example.com>', mid: '<ppc@x>' }));
  await inbound(VPH, mail({ to: 'sales@partyplay.com.au', from: 'Kim <kim@example.com>', mid: '<ppd@x>' }));
  check('three PartyPlay tickets made', DB.vp_help_tickets.length === 3 && DB.vp_help_tickets.every(function (t) { return t.brand === 'partyplay'; }), DB.vp_help_tickets.map(function (t) { return t.brand; }));
  check('every email for a PartyPlay ticket (alerts and acknowledgements) goes from the partyplay send domain, never venueplay',
    sent.length >= 6 && sent.every(function (m) { return /@send\.partyplay\.com\.au>$/.test(m.from) && !/venueplay/i.test(m.from + ' ' + (m.reply_to || '')); }), sent.map(function (m) { return [m.from, m.reply_to, m.subject]; }));
  check('and every PartyPlay alert subject starts PartyPlay (the staff subject, 6 Nov 2026: "PartyPlay \u00b7 Action needed: ...")', sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; }).every(function (m) { return /^PartyPlay \u00b7 (Action needed|Urgent|FYI): /.test(m.subject); }) &&
    sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; }).length === 3);

  print('5. AUTOMATED MAIL TO hello@ OPENS NO TICKET (reports, service notices), A REMITTANCE IS FILED CLOSED');
  function why(o) { return helpIgnoreEmail(helpParseEmail(mail(o))); }
  function rawWhy(lines) { return helpIgnoreEmail(helpParseEmail(lines.join('\r\n'))); }
  check('a Google DMARC aggregate report (its sender) is ignored', why({ from: 'noreply-dmarc-support@google.com', subject: 'Report domain: venueplay.com.au Submitter: google.com Report-ID: 1234' }) !== '');
  check('a DMARC report from any dmarc@ sender is ignored', why({ from: 'dmarcreport@microsoft.com', subject: 'Report Domain: venueplay.com.au Submitter: protection.outlook.com Report-ID: <a1>' }) === 'a DMARC report');
  check('and by its sender alone, whatever the subject says (a dmarc@ mailbox never writes to a person)', why({ from: 'dmarcreport@microsoft.com', subject: 'Weekly summary' }) === 'a DMARC report');
  check('a "Report domain:" subject is a DMARC report whoever sent it', why({ from: 'reports@mail.yahoo.com', subject: 'Report Domain: partyplay.com.au' }) === 'a DMARC report');
  check('"Submitter: ... Report-ID:" is a DMARC report', why({ from: 'rua@example.net', subject: 'Submitter: example.net Report-ID: 99' }) === 'a DMARC report');
  check('a delivery or feedback report (multipart/report) is ignored', rawWhy(['From: abuse@isp.example', 'To: hello@venueplay.com.au', 'Subject: Delivery Status Notification', 'Message-ID: <r@x>',
    'Content-Type: multipart/report; report-type=delivery-status; boundary="b"', '', '--b', 'Content-Type: text/plain', '', 'x', '--b--']) === 'an automatic report');
  check('no-reply senders in their many spellings are ignored', ['no-reply@accounts.google.com', 'noreply-billing@resend.com', 'no_reply@migadu.com', 'do-not-reply@instantly.ai', 'donotreply@bank.example', 'no.reply@x.example']
    .every(function (f) { return why({ from: f }) !== ''; }), ['no-reply@accounts.google.com', 'noreply-billing@resend.com', 'no_reply@migadu.com', 'do-not-reply@instantly.ai', 'donotreply@bank.example', 'no.reply@x.example'].map(function (f) { return [f, why({ from: f })]; }));
  check('service notices from Stripe, Resend, Google, Meta, Instantly and Migadu are ignored', ['notifications@stripe.com', 'notifications@resend.com', 'security@accounts.google.com', 'notification@facebookmail.com', 'alerts@instantly.ai', 'notifications@migadu.com']
    .every(function (f) { return why({ from: 'Service <' + f + '>' }) === 'a service notice'; }));
  check('a REAL PERSON is never dropped: a person at Stripe, a pub\'s own notifications@, a dmarc question in a subject, a gmail sender',
    why({ from: 'Ana from Stripe <ana@stripe.com>' }) === '' && why({ from: 'support@stripe.com' }) === '' && why({ from: 'notifications@royalhotel.com.au' }) === '' &&
    why({ from: 'jo@gmail.com', subject: 'Question about our DMARC report' }) === '' && why({ from: 'jo@gmail.com', subject: 'Can you report on my domain please' }) === '' &&
    why({ from: 'reply@pub.com.au' }) === '' && why({ from: 'Noreen <noreen@pub.com.au>' }) === '');
  world();
  var dm = await inbound(VPH, mail({ from: 'noreply-dmarc-support@google.com', subject: 'Report domain: venueplay.com.au Submitter: google.com Report-ID: 77', mid: '<dm@x>' }));
  check('a DMARC report through the hello@ feed opens no ticket and sends nothing', dm.action === 'ignored' && DB.vp_help_tickets.length === 0 && sent.length === 0, dm);
  var rm = await inbound(VPH, mail({ from: 'Accounts Payable <ap@bigclub.com.au>', to: 'hello@venueplay.com.au', subject: 'Remittance Advice 4471', mid: '<rm@x>' }));
  var rt = last();
  check('a remittance is filed as Accounts, already closed', rm.action === 'filed' && rt && rt.category === 'accounts' && rt.status === 'closed' && !!rt.closed_at, [rm, rt]);
  check('with no alert and no acknowledgement', sent.length === 0, sent.map(function (m) { return [m.to, m.subject]; }));
  await inbound(PPH, mail({ from: 'ap@party.example', to: 'support@partyplay.com.au', subject: 'Payment advice for invoice 12', mid: '<rm2@x>' }));
  check('"payment advice" is filed the same, on its own brand', last().category === 'accounts' && last().status === 'closed' && last().brand === 'partyplay' && sent.length === 0, last());
  await inbound(VPH, mail({ from: 'ap@bigclub.com.au', to: 'accounts@venueplay.com.au', subject: 'Question about our last invoice', mid: '<rm3@x>' }));
  check('an ordinary accounts question still opens a ticket that needs a reply, with its alert', last().status === 'new' && last().category === 'accounts' && sent.some(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert'; }), last());

  /* ================================================================================================
     INBOX 841 (26 Nov 2026): THE HELP DESK JOURNEY. Part 1: an email that cannot become a ticket is never lost silently.
     Cloudflare Email Routing gives the Worker no retry (a throw would bounce the sender), and Migadu keeps its own copy, so
     the right behaviour is: never throw, never answer the sender, write one trimmed audit row (no body), and tell hello@ once
     an hour per reason. */
  print('6. AN EMAIL THAT CANNOT BECOME A TICKET IS NEVER LOST SILENTLY (INBOX 841 part 1)');
  var realNow = Date.now; HITS = {};
  function setNow(ms) { NOWMS = ms; Date.now = function () { return NOWMS; }; }
  setNow(Date.parse('2026-11-26T01:00:00Z'));
  function failAlerts() { return sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert' && /could not be filed/i.test(m.subject); }); }
  function auditRows(a) { return (DB.vp_admin_audit || []).filter(function (r) { return r.action === a; }); }
  world(); DB.vp_admin_audit = [];
  FAIL['vp_help_tickets:POST'] = 1;
  var f1;
  try { f1 = await inbound(VPH, mail({ from: '"Pat Venue" <pat@royalhotel.com.au>', to: 'support@venueplay.com.au', subject: 'Our TV is black', mid: '<f1@x>' })); } catch (e) { f1 = { threw: String(e) }; }
  check('a database failure on the ticket insert never throws and is reported as failed', f1 && f1.action === 'failed' && !f1.threw, f1);
  check('no ticket was made', DB.vp_help_tickets.length === 0);
  var al = failAlerts();
  check('ONE alert email goes to hello@venueplay.com.au', al.length === 1 && al[0].to.join() === 'hello@venueplay.com.au', sent.map(function (m) { return [m.to, m.subject]; }));
  check('it names the sender and the subject and says what failed', al[0] && /pat@royalhotel\.com\.au/.test(al[0].html) && /Our TV is black/.test(al[0].html) && /ticket/i.test(al[0].html), al[0] && al[0].html.slice(0, 600));
  check('it says where the original should be, that a straight-to-help.* mail skips Migadu, and gives the Message-ID', al[0] && /should be in the Migadu mailbox/i.test(al[0].html) && /may skip|skips Migadu/i.test(al[0].html) && /&lt;f1@x&gt;/.test(al[0].html));
  check('it carries the X-VP-Help header and comes from the send. domain (so it can never come back in as a ticket)', al[0] && al[0].headers['X-VP-Help'] === 'alert' && /@send\.venueplay\.com\.au>?$/.test(al[0].from), al[0] && al[0].from);
  check('nothing at all went to the sender', sent.every(function (m) { return m.to.join().indexOf('royalhotel') === -1; }), sent.map(function (m) { return m.to; }));
  var ar = auditRows('help_inbound_email_failed');
  check('one audit row: from, subject, reason and time, no body', ar.length === 1 && ar[0].detail.from === 'pat@royalhotel.com.au' && ar[0].detail.subject === 'Our TV is black' && !!ar[0].detail.reason && !!ar[0].detail.at && JSON.stringify(ar[0]).indexOf('Hello there') === -1, ar[0]);
  check('the audit row holds exactly these fields and no others (never a body)', ar[0] && Object.keys(ar[0].detail).sort().join() === 'at,error,from,message_id,reason,stage,subject,to', ar[0] && Object.keys(ar[0].detail));
  check('the audit row is an automatic one (no actor)', ar[0] && !ar[0].actor_admin && /automatic/i.test(ar[0].actor_label), ar[0]);
  FAIL['vp_help_tickets:POST'] = 1; sent.length = 0;
  await inbound(VPH, mail({ from: 'Sam <sam@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Second failure', mid: '<f2@x>' }));
  check('a second failure for the same reason within the hour: audit row yes, second email no', failAlerts().length === 0 && auditRows('help_inbound_email_failed').length === 2, [failAlerts().length, auditRows('help_inbound_email_failed').length]);
  setNow(Date.parse('2026-11-26T02:05:00Z')); FAIL['vp_help_tickets:POST'] = 1;
  await inbound(VPH, mail({ from: 'Sam <sam@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Third failure', mid: '<f3@x>' }));
  check('an hour later the same reason alerts again', failAlerts().length === 1, failAlerts().length);
  sent.length = 0;
  var rd; var realResponse = globalThis.Response; globalThis.Response = function () { throw new Error('stream broke'); };
  try { rd = await helpInboundEmail({ to: VPH, from: 'bounce@srs.migadu.com', raw: {} }, ENV); } catch (e) { rd = { threw: String(e) }; }
  globalThis.Response = realResponse;
  check('a message that cannot be read is another reason: it alerts at once (even inside the hour), never throws', rd && rd.action === 'failed' && failAlerts().length === 1 && /could not be read/i.test(failAlerts()[0].html), [rd, failAlerts().length]);
  check('with no subject known it still says so, and names the envelope sender', failAlerts()[0] && /unknown/i.test(failAlerts()[0].html) && /bounce@srs\.migadu\.com/.test(failAlerts()[0].html), failAlerts()[0] && failAlerts()[0].html.slice(0, 500));
  sent.length = 0; var realParse = helpParseEmail; helpParseEmail = function () { throw new Error('bad mime'); };
  var rp2; try { rp2 = await inbound(VPH, mail({ mid: '<p1@x>' })); } catch (e) { rp2 = { threw: String(e) }; }
  helpParseEmail = realParse;
  check('a parse error is its own reason, alerted, and the envelope sender is still named', rp2 && rp2.action === 'failed' && failAlerts().length === 1 && /bounce@srs\.migadu\.com/.test(failAlerts()[0].html), [rp2, failAlerts().length]);
  sent.length = 0;
  var ns = await inbound(VPH, ['From: ', 'To: support@venueplay.com.au', 'Subject: Hi I need help', 'Message-ID: <ns@x>', 'Content-Type: text/plain', '', 'Hello'].join('\r\n'));
  check('an email with no readable sender is not made a ticket, is alerted and audited (a real person may be behind it)', ns.action === 'ignored' && DB.vp_help_tickets.length === 0 && failAlerts().length === 1 && auditRows('help_inbound_email_failed').some(function (r) { return /no readable sender/i.test(r.detail.reason) && r.detail.to === VPH && r.detail.message_id === '<ns@x>'; }) && failAlerts()[0].html.indexOf(VPH) !== -1, [ns, failAlerts().length]);
  world(); DB.vp_admin_audit = []; sent.length = 0; setNow(Date.parse('2026-11-26T05:00:00Z'));
  FAIL['vp_help_tickets:POST'] = 1; FAIL['vp_admin_audit:POST'] = 1;
  var f4 = await inbound(VPH, mail({ from: 'Kim <kim@club.com.au>', subject: 'Both down', mid: '<f4@x>' }));
  check('with the audit table failing too, the email alert still goes and nothing throws', f4.action === 'failed' && failAlerts().length === 1, [f4, failAlerts().length]);
  world(); DB.vp_admin_audit = []; sent.length = 0; setNow(Date.parse('2026-11-26T08:00:00Z'));
  var nokey = Object.assign({}, ENV); delete nokey.RESEND_API_KEY; FAIL['vp_help_tickets:POST'] = 1;
  var f5; try { f5 = await inbound(VPH, mail({ mid: '<f5@x>' }), nokey); } catch (e) { f5 = { threw: String(e) }; }
  check('with the email service down (no key) the failure still never throws and is still audited', f5.action === 'failed' && auditRows('help_inbound_email_failed').length === 1 && sent.length === 0, [f5, sent.length]);
  world(); sent.length = 0;
  var okm = await inbound(VPH, mail({ from: 'Ana <ana@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Fine', mid: '<ok1@x>' }));
  check('a good email still makes its ticket and sends no failure alert', okm.action === 'ticket' && failAlerts().length === 0);

  print('7. OTHER SILENT DROPS ARE WRITTEN DOWN (INBOX 841 part 2)');
  world(); DB.vp_admin_audit = []; sent.length = 0; HITS = {};
  var li = await helpInboundEmail({ to: VPH, from: 'x@y.z', raw: ['From: Jo <jo@pub.com.au>', 'To: support@venueplay.com.au', 'Subject: Re: our order', 'Message-ID: <l1@x>', 'List-Id: <team.pub.com.au>', 'Content-Type: text/plain', '', 'SECRETBODY'].join('\r\n') }, ENV);
  var ir = auditRows('help_inbound_email_ignored'), lr = auditRows('help_list_mail_dropped');
  check('an unknown list mail writes exactly ONE audit row: listmail\'s help_list_mail_dropped, domain only, and no help_inbound_email_ignored row (T1 review)', li.action === 'ignored' && li.why === 'a mailing list' && DB.vp_admin_audit.length === 1 && lr.length === 1 && ir.length === 0 && lr[0].detail.domain === 'pub.com.au', [li, DB.vp_admin_audit]);
  check('  the full sender address and the subject are nowhere in the audit (listmail keeps the domain only)', JSON.stringify(DB.vp_admin_audit).indexOf('jo@pub.com.au') === -1 && JSON.stringify(DB.vp_admin_audit).indexOf('our order') === -1, DB.vp_admin_audit);
  check('and sends nobody anything', sent.length === 0);
  check('no audit row carries the message body', JSON.stringify(DB.vp_admin_audit).indexOf('SECRETBODY') === -1);
  DB.vp_admin_audit = [];
  var nl = await helpInboundEmail({ to: VPH, from: 'x@y.z', raw: ['From: Shop <no-reply@newsy.example>', 'To: hello@venueplay.com.au', 'Subject: Big sale', 'Message-ID: <nl1@x>', 'List-Unsubscribe: <https://newsy.example/u>', 'Content-Type: text/plain', '', 'Sale'].join('\r\n') }, ENV);
  check('a no-reply newsletter WITH a list header is dropped as an automatic sender and written down once by 841, no list row', nl.action === 'ignored' && nl.why === 'an automatic sender' && auditRows('help_list_mail_dropped').length === 0 && auditRows('help_inbound_email_ignored').length === 1 && auditRows('help_inbound_email_ignored')[0].detail.reason === 'an automatic sender', [nl, DB.vp_admin_audit]);
  DB.vp_admin_audit = [];
  await helpInboundEmail({ to: VPH, from: 'x@y.z', raw: ['From: Promo <promo@bulky.example>', 'To: hello@venueplay.com.au', 'Subject: Deals', 'Message-ID: <bk1@x>', 'Precedence: bulk', 'Content-Type: text/plain', '', 'Deals'].join('\r\n') }, ENV);
  check('bulk mail (Precedence: bulk) is still written down by 841', auditRows('help_inbound_email_ignored').length === 1 && auditRows('help_inbound_email_ignored')[0].detail.reason === 'bulk mail' && auditRows('help_list_mail_dropped').length === 0, DB.vp_admin_audit);
  await inbound(VPH, mail({ from: 'no-reply@shop.example', mid: '<nr@x>' }));
  check('an automatic sender is written down too', auditRows('help_inbound_email_ignored').some(function (r) { return r.detail.reason === 'an automatic sender'; }));
  await inbound(VPH, mail({ from: 'Help Desk <hello@send.venueplay.com.au>', mid: '<own@x>' }));
  check('our own mail coming round again is NOT written down (it would be one row per alert)', !auditRows('help_inbound_email_ignored').some(function (r) { return /our own/.test(r.detail.reason); }));
  await inbound(VPH, mail({ from: 'reports@mail.yahoo.com', subject: 'Report Domain: venueplay.com.au Submitter: x Report-ID: 1', mid: '<dm9@x>' }));
  check('a DMARC report is not written down either', !auditRows('help_inbound_email_ignored').some(function (r) { return /DMARC/.test(r.detail.reason); }));
  await inbound(VPH, mail({ from: '"American Express" <phish@evil.example>', subject: 'Verify your account', mid: '<ph@x>' }));
  check('a phishing filing is written down', auditRows('help_inbound_email_ignored').some(function (r) { return r.detail.action === 'spam'; }), auditRows('help_inbound_email_ignored'));
  HITS['ign-audit:' + helpDayKey()] = { n: 9999, until: NOWMS + 1e9 };
  var before = auditRows('help_inbound_email_ignored').length;
  await inbound(VPH, mail({ from: 'no-reply@shop2.example', mid: '<nr2@x>' }));
  check('past the daily cap the ignored rows stop (a flood cannot fill the audit)', auditRows('help_inbound_email_ignored').length === before, [before, auditRows('help_inbound_email_ignored').length]);

  print('8. A REPLY THREADS ONTO ITS TICKET (INBOX 841 part 3)');
  world(); sent.length = 0; HITS = null;
  await inbound('accounts@help.venueplay.com.au', mail({ from: 'Fran <fran@bigclub.com.au>', to: 'accounts@venueplay.com.au', subject: 'Invoice question', mid: '<th1@x>' }));
  var tk = last(); tk.reply_token = tk.reply_token || 'sc_s3W4TIcTU';
  var refSubj = 'Re: Invoice question ' + helpReplyTag(tk);
  var n0 = DB.vp_help_tickets.length;
  var r1 = await inbound('accounts@help.venueplay.com.au', mail({ from: 'Fran <fran@bigclub.com.au>', to: 'accounts@venueplay.com.au', subject: refSubj, mid: '<th2@x>' }));
  check('a reply to accounts@ with the ticket reference threads as a note (as before)', r1.action === 'note' && DB.vp_help_tickets.length === n0, r1);
  var r2 = await inbound(VPH, mail({ from: 'Fran <fran@bigclub.com.au>', to: 'hello@venueplay.com.au', subject: refSubj, mid: '<th3@x>' }));
  check('the same reply arriving through the hello@ feed (category General) still threads', r2.action === 'note' && DB.vp_help_tickets.length === n0, r2);
  var r3 = await inbound(VPH, mail({ from: 'Fran <fran@bigclub.com.au>', to: 'hello@partyplay.com.au', subject: refSubj, mid: '<th4@x>' }));
  check('the brand boundary stays: a VenuePlay reference sent to a PartyPlay address does not write on the VenuePlay ticket (a new PartyPlay ticket)', r3.action === 'ticket' && DB.vp_help_ticket_notes.filter(function (x) { return x.ticket_id === tk.id && x.kind === 'email_in'; }).length === 2, r3);
  var r4 = await inbound(VPH, mail({ from: 'Fran <fran@bigclub.com.au>', to: 'hello@venueplay.com.au', subject: 'Re: Invoice question (ticket ' + tk.ticket_no + ', ref ZZZZ-ZZZZ)', mid: '<th5@x>' }));
  check('a WRONG secret still never writes on the ticket (a new ticket instead)', r4.action === 'ticket', r4);
  var notesOn = DB.vp_help_ticket_notes.filter(function (x) { return x.ticket_id === tk.id && x.kind === 'email_in'; }).length;
  check('the two genuine replies are notes on the one ticket', notesOn === 2, notesOn);
  var f = helpFromFor('accounts', 'venueplay');
  check('default: an accounts reply is From accounts@send, Reply-To accounts@ (unchanged)', f.from.indexOf('accounts@send.venueplay.com.au') !== -1 && f.reply_to === 'accounts@venueplay.com.au', f);
  var f2 = helpFromFor('accounts', 'venueplay', { HELP_ACCOUNTS_REPLY_TO: 'hello' });
  check('HELP_ACCOUNTS_REPLY_TO=hello: still From accounts@send, but the answer goes to the hello@ mailbox, the feed that always reaches the desk', f2.from.indexOf('accounts@send.venueplay.com.au') !== -1 && f2.reply_to === 'hello@venueplay.com.au', f2);
  check('any other setting value is ignored', helpFromFor('accounts', 'venueplay', { HELP_ACCOUNTS_REPLY_TO: 'dean@evil.example' }).reply_to === 'accounts@venueplay.com.au');
  check('the setting never changes another kind or PartyPlay', helpFromFor('venue_support', 'venueplay', { HELP_ACCOUNTS_REPLY_TO: 'hello' }).reply_to === 'support@venueplay.com.au' && helpFromFor('accounts', 'partyplay', { HELP_ACCOUNTS_REPLY_TO: 'hello' }).reply_to === 'hello@partyplay.com.au');

  sent.length = 0;
  var tkAcc = Object.assign({}, tk, { contact_email: 'fran@bigclub.com.au', subject: 'Invoice question' });
  await helpSendTicketReply(ENV, tkAcc, 'Thanks Fran.', 'Dean', 'Dean');
  await helpSendTicketReply(Object.assign({}, ENV, { HELP_ACCOUNTS_REPLY_TO: 'hello' }), tkAcc, 'Thanks Fran.', 'Dean', 'Dean');
  check('an HQ reply on an accounts ticket uses the setting when the Worker has it, and not otherwise', sent.length === 2 && sent[0].reply_to === 'accounts@venueplay.com.au' && sent[1].reply_to === 'hello@venueplay.com.au' && /accounts@send\.venueplay\.com\.au/.test(sent[1].from), sent.map(function (m) { return [m.from, m.reply_to]; }));

  print('9. A TICKET THAT WAITS PAST THE REPLY RULE IS RAISED (INBOX 841 part 4)');
  /* Brisbane is UTC+10 all year. Window: Monday to Friday 8am to 6pm, Saturday and Sunday 9am to 3pm. Overdue = 2 hours of OPEN window time with no reply. */
  function B(s) { return Date.parse(s + ':00+10:00'); }   // a Brisbane wall clock, "2026-11-23T09:00"
  check('the window: Monday 9am yes, Monday 7:59am no, Monday 6pm no, Saturday 9am yes, Saturday 3pm no, Sunday 2:59pm yes', typeof helpInReplyWindow === 'function' && helpInReplyWindow(B('2026-11-23T09:00')) && !helpInReplyWindow(B('2026-11-23T07:59')) && !helpInReplyWindow(B('2026-11-23T18:00')) && helpInReplyWindow(B('2026-11-28T09:00')) && !helpInReplyWindow(B('2026-11-28T15:00')) && helpInReplyWindow(B('2026-11-29T14:59')));
  check('window minutes within one weekday morning', typeof helpWindowMinutes === 'function' && helpWindowMinutes(B('2026-11-23T08:30'), B('2026-11-23T10:30')) === 120);
  check('overnight does not count: Mon 5pm to Tue 9am is 60 + 60', typeof helpWindowMinutes === 'function' && helpWindowMinutes(B('2026-11-23T17:00'), B('2026-11-24T09:00')) === 120);
  check('a weekend: Fri 5pm to Sat 11am = 60 + 120', typeof helpWindowMinutes === 'function' && helpWindowMinutes(B('2026-11-27T17:00'), B('2026-11-28T11:00')) === 180);
  check('Sat 3pm to Mon 8am: only Sunday counts, 9 to 3', typeof helpWindowMinutes === 'function' && helpWindowMinutes(B('2026-11-28T15:00'), B('2026-11-30T08:00')) === 360);
  check('backwards or equal is 0', typeof helpWindowMinutes === 'function' && helpWindowMinutes(B('2026-11-24T10:00'), B('2026-11-23T10:00')) === 0);
  function tkt(no, createdIso, o) { var id = 'T' + no; DB.vp_help_tickets.push(Object.assign({ id: id, ticket_no: no, brand: 'venueplay', category: 'venue_support', status: 'new', channel: 'email', subject: 'Subject ' + no, contact_email: 'secret' + no + '@private.example', contact_name: 'Private Person' + no, message: 'PRIVATE BODY ' + no, created_at: new Date(B(createdIso)).toISOString() }, o || {})); return id; }
  function note(tid, kind, iso) { DB.vp_help_ticket_notes.push({ id: 'N' + DB.vp_help_ticket_notes.length, ticket_id: tid, kind: kind, body: 'PRIVATE NOTE', created_at: new Date(B(iso)).toISOString() }); }
  function digests() { return sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'alert' && /waiting for a reply/i.test(m.subject); }); }
  async function sweep(iso) { setNow(B(iso)); try { return await helpOverdueSweep(ENV, NOWMS); } catch (e) { return { threw: String(e) }; } }
  world(); HITS = {}; sent.length = 0;
  tkt(1101, '2026-11-23T07:30'); tkt(1102, '2026-11-23T09:00'); tkt(1103, '2026-11-23T07:00', { status: 'waiting' }); tkt(1104, '2026-11-23T07:00', { status: 'closed' }); tkt(1105, '2026-11-23T07:00', { channel: 'phone' });
  var rep = tkt(1106, '2026-11-23T07:00'); note(rep, 'reply', '2026-11-23T08:30');
  var again = tkt(1107, '2026-11-23T07:00'); note(again, 'reply', '2026-11-23T08:10'); note(again, 'email_in', '2026-11-23T08:20');
  tkt(1108, '2026-10-01T09:00');   // far too old: not chased
  var sw = await sweep('2026-11-23T10:00');
  var d1 = digests();
  var nos = ((sw && sw.overdue) || []).map(function (x) { return x.ticket_no; }).sort().join();
  check('overdue = exactly 1101 (2 h of window time, nobody answered); not 1102 (1 h), 1103 waiting, 1104 closed, 1105 phone, 1106 answered, 1107 (only 100 min since the new email), 1108 (too old)', nos === '1101', [nos, sw]);
  check('one digest email, to hello@venueplay.com.au, naming ticket 1101, its age and its subject', d1.length === 1 && d1[0].to.join() === 'hello@venueplay.com.au' && /1101/.test(d1[0].html) && /Subject 1101/.test(d1[0].html) && /2 h/.test(d1[0].html), d1[0] && d1[0].html.slice(0, 700));
  check('the digest has no customer address, name or message', d1[0] && !/private\.example|Private Person|PRIVATE/.test(d1[0].html + d1[0].text));
  check('it is marked as an alert (never comes back in as a ticket) and is action-needed', d1[0] && d1[0].headers['X-VP-Help'] === 'alert' && /Action needed/.test(d1[0].subject), d1[0] && d1[0].subject);
  sent.length = 0;
  var sw2 = await sweep('2026-11-23T11:00');
  check('an hour later: still overdue but no second email (at most one per 2 hours)', digests().length === 0 && sw2 && sw2.overdue && sw2.overdue.length >= 1, [digests().length, sw2]);
  var sw3 = await sweep('2026-11-23T12:05');
  var d3 = digests();
  check('two hours later it is raised again, now listing 1101, 1102 and 1107', d3.length === 1 && /1101/.test(d3[0].html) && /1102/.test(d3[0].html) && /1107/.test(d3[0].html), d3[0] && d3[0].html.slice(0, 900));
  sent.length = 0; HITS = {};
  await sweep('2026-11-23T20:00');
  check('outside the window (Monday 8pm) nothing is sent, however overdue', digests().length === 0, digests().length);
  await sweep('2026-11-28T08:00');
  check('Saturday 8am (before the weekend window) nothing is sent', digests().length === 0);
  await sweep('2026-11-28T09:30');
  check('Saturday 9:30am it is sent', digests().length === 1);
  world(); HITS = {}; sent.length = 0;
  tkt(1201, '2026-11-23T09:30');
  var sw5 = await sweep('2026-11-23T10:00');
  check('nothing overdue: nothing sent', digests().length === 0 && sw5 && sw5.overdue && sw5.overdue.length === 0, sw5);
  tkt(1202, '2026-11-23T07:00');
  var sw5b = await sweep('2026-11-23T10:05');
  check('and the 2 hour limit was not used up by the empty run: the next overdue ticket is raised at once', digests().length === 1, [sw5b, digests().length]);
  sent.length = 0; HITS = {}; FAIL['vp_help_tickets:GET'] = 1;
  var sw6 = await sweep('2026-11-23T10:10');
  check('a failed read never throws (the hourly job goes on) and sends nothing', sw6 && !sw6.threw && digests().length === 0, sw6);
  world(); HITS = {}; sent.length = 0; for (var q = 0; q < 30; q++) tkt(1300 + q, '2026-11-23T07:00');
  await sweep('2026-11-23T10:30');
  check('a long list is cut to 20 lines and says how many more', digests().length === 1 && (digests()[0].html.match(/#13\d\d/g) || []).length <= 20 && /and 10 more/.test(digests()[0].html), digests()[0] && digests()[0].html.slice(0, 300));
  world(); HITS = {}; sent.length = 0; tkt(1401, '2026-11-23T07:00');
  setNow(B('2026-11-23T10:30'));
  try { await _d.scheduled({}, ENV, {}); } catch (e) { check('the hourly trigger runs without throwing', false, String(e)); }
  check('the hourly trigger raises an overdue ticket (the sweep is wired into scheduled())', digests().length === 1 && /1401/.test(digests()[0].html), digests().length);

  print('10. REVIEW FIXES (INBOX 841 review): hostile text, customer tickets only, forward on failure');
  world(); DB.vp_admin_audit = []; sent.length = 0; HITS = {}; setNow(Date.parse('2026-11-27T01:00:00Z'));
  var HOST = '<img src=x onerror=1>\r\nBcc: x@evil.example\u2028\u2029Subject: boo ' + new Array(400).join('z');
  await helpInboundFailed(ENV, { stage: 'file', from: 'a@b.example\r\nBcc: x@evil.example<script>', to: 'hello@help.venueplay.com.au\r\nBcc: y@evil.example', subject: HOST, message_id: '<m@x>\r\nBcc: z@evil.example', error: 'oops\r\n<b>' });
  var ha = failAlerts()[0];
  check('hostile subject, from, to and message id: the alert is still one email to staff only', failAlerts().length === 1 && ha.to.join() === 'hello@venueplay.com.au', ha && ha.to);
  check('no line break, U+2028 or U+2029 reaches the subject line', ha && !/[\r\n\u2028\u2029]/.test(ha.subject), ha && ha.subject);
  check('the subject is cut short (80 characters of the sender\'s subject)', ha && ha.subject.length < 200, ha && ha.subject.length);
  check('no sender-written tag reaches the HTML unescaped', ha && ha.html.indexOf('<img src=x') === -1 && ha.html.indexOf('&lt;img src=x') !== -1 && ha.html.indexOf('<script') === -1 && ha.html.indexOf('<b>oops') === -1, ha && ha.html.slice(0, 900));
  check('no sender-written header ends up in the headers sent', ha && Object.keys(ha.headers).join() === 'X-VP-Help' && !/Bcc/i.test(JSON.stringify(Object.keys(ha))), ha && ha.headers);
  var hr = auditRows('help_inbound_email_failed')[0];
  check('the audit row has no line break or tag-carrying field longer than its limit', hr && !/[\r\n\u2028\u2029]/.test(JSON.stringify(hr.detail).replace(/\\r|\\n/g, '')) && hr.detail.subject.length <= 200, hr && hr.detail.subject.length);
  /* the digest */
  world(); HITS = {}; sent.length = 0;
  tkt(1501, '2026-11-23T07:00', { subject: HOST });
  await sweep('2026-11-23T10:00');
  var hd = digests()[0];
  check('a hostile ticket subject in the overdue digest: escaped, one line, staff only', hd && hd.html.indexOf('<img src=x') === -1 && hd.html.indexOf('&lt;img src=x') !== -1 && !/[\r\n\u2028\u2029]/.test(hd.subject) && hd.to.join() === 'hello@venueplay.com.au', hd && hd.html.slice(0, 500));
  /* customer tickets only */
  world(); HITS = {}; sent.length = 0;
  tkt(1601, '2026-11-23T07:00');
  tkt(1602, '2026-11-23T07:00', { contact_email: null });
  tkt(1603, '2026-11-23T07:00', { raised_by: 'automatic (player feedback)' });
  tkt(1604, '2026-11-23T07:00', { contact_email: 'notifications@instantly.ai' });
  tkt(1605, '2026-11-23T07:00', { contact_email: 'no-reply@shop.example' });
  var cs = await sweep('2026-11-23T10:00');
  check('only a ticket with a real customer address and no HQ raiser is chased: not no-address HQ tickets, raised_by tickets, Instantly leads or robots', cs.overdue.map(function (x) { return x.ticket_no; }).join() === '1601', cs.overdue);
  /* forward on failure */
  function fakeMsg(extraHeaders) { var m = { to: VPH, from: 'bounce@srs.migadu.com', raw: mail({ mid: '<fw@x>' }), headers: hdr(extraHeaders || {}), forwarded: [], forward: function (a, h) { m.forwarded.push([a, h]); return Promise.resolve(); } }; return m; }
  world(); HITS = {}; sent.length = 0; DB.vp_admin_audit = [];
  var m1 = fakeMsg(); FAIL['vp_help_tickets:POST'] = 1;
  await helpInboundEmail(m1, ENV);
  check('OFF by default: nothing is forwarded without the setting', m1.forwarded.length === 0);
  var FW = Object.assign({}, ENV, { HELP_FORWARD_ON_FAILURE: 'Rescue@Example.com' });
  var m2 = fakeMsg(); FAIL['vp_help_tickets:POST'] = 1;
  var r2f = await helpInboundEmail(m2, FW);
  check('with the setting, a failed mail is forwarded once to that address, and the desk still answers "failed"', r2f.action === 'failed' && m2.forwarded.length === 1 && m2.forwarded[0][0] === 'rescue@example.com', m2.forwarded);
  var m3 = fakeMsg({ 'X-VP-Help-Failed': 'file' }); FAIL['vp_help_tickets:POST'] = 1;
  await helpInboundEmail(m3, FW);
  check('a mail that already carries X-VP-Help-Failed is never forwarded again', m3.forwarded.length === 0);
  var refused = ['hello@venueplay.com.au', 'support@partyplay.com.au', 'x@help.venueplay.com.au', 'me@gflam.com.au', 'a@mail.venueplay.com.au', 'not an address', 'x@gflam.com'];
  var anyFwd = 0;
  for (var ri = 0; ri < refused.length; ri++) { var mm = fakeMsg(); FAIL['vp_help_tickets:POST'] = 1; await helpInboundEmail(mm, Object.assign({}, ENV, { HELP_FORWARD_ON_FAILURE: refused[ri] })); anyFwd += mm.forwarded.length; }
  check('never forwarded to our own domains (it would loop through the desk) or to something that is not an address', anyFwd === 0, anyFwd);
  var m4 = fakeMsg(); m4.forward = function () { return Promise.reject(new Error('not verified')); }; FAIL['vp_help_tickets:POST'] = 1;
  var r4f; try { r4f = await helpInboundEmail(m4, FW); } catch (e) { r4f = { threw: String(e) }; }
  check('a forward that fails (destination not verified) never throws and the alert still goes', r4f.action === 'failed' && failAlerts().length >= 1, r4f);
  var m5 = fakeMsg(); m5.raw = ['From: ', 'To: x@y.z', 'Subject: s', 'Message-ID: <nsf@x>', '', 'hi'].join('\r\n');
  await helpInboundEmail(m5, FW);
  check('a mail with no readable sender is forwarded too', m5.forwarded.length === 1, m5.forwarded);
  var g = fakeMsg(); g.raw = mail({ mid: '<good@x>', from: 'Ana <ana@pub.com.au>', to: 'support@venueplay.com.au' }); world(); await helpInboundEmail(g, FW);
  check('and a good mail is never forwarded', g.forwarded.length === 0 && DB.vp_help_tickets.length === 1, g.forwarded);
  HITS = null; Date.now = realNow;

  /* ================================================================================================
     INBOX 856 first piece (26 Nov 2026): A ROBOT IS NEVER THANKED. The ticket is still made (never dropped); only the
     automatic "Thanks, we've got your message" is skipped, and the reason is written on the ticket and in the audit. */
  print('11. NO AUTO ACKNOWLEDGEMENT TO A ROBOT, NO-REPLY OR SYSTEM SENDER (INBOX 856 first piece)');
  var AA = (typeof helpAckAllowed === 'function') ? helpAckAllowed : function () { return { ok: null, reason: 'helpAckAllowed missing' }; };
  /* [address, headers, expected ok, reason (when skipped)] */
  var ACKTABLE = [
    // robots by ADDRESS
    ['no-reply@shop.example', {}, false, 'robot_address'],
    ['noreply@bank.example', {}, false, 'robot_address'],
    ['donotreply@pub.example', {}, false, 'robot_address'],
    ['do-not-reply@pub.example', {}, false, 'robot_address'],
    ['mailer-daemon@mx.example', {}, false, 'robot_address'],
    ['postmaster@pub.example', {}, false, 'robot_address'],
    ['bounce@mail.example', {}, false, 'robot_address'],
    ['bounces+123@mail.example', {}, false, 'robot_address'],
    ['notifications@email.link.com', {}, false, 'robot_address'],
    ['notifications@nt1.instantly.ai', {}, false, 'robot_address'],
    ['notify@service.example', {}, false, 'robot_address'],
    ['alerts@monitor.example', {}, false, 'robot_address'],
    ['system@tool.example', {}, true, ''],
    ['marketing@pub.com.au', {}, true, ''],
    ['news@hotelgroup.com.au', {}, true, ''],
    ['automated@tool.example', {}, false, 'robot_address'],
    ['updates@vendor.example', {}, true, ''],
    ['newsletter@vendor.example', {}, false, 'robot_address'],
    // robots by DOMAIN (the vendors whose system mail becomes tickets)
    ['invoice+statements+acct_1ABC@stripe.com', {}, false, 'vendor_domain'],
    ['receipts@mail.stripe.com', {}, false, 'vendor_domain'],
    ['billing@resend.com', {}, false, 'vendor_domain'],
    ['team@supabase.com', {}, false, 'vendor_domain'],
    ['hello@supabase.io', {}, false, 'vendor_domain'],
    ['noreply@github.com', {}, false, 'robot_address'],
    ['support@cloudflare.com', {}, false, 'vendor_domain'],
    ['amy@instantly.ai', {}, false, 'robot_address'],
    ['support@instantly.ai', {}, false, 'robot_address'],
    ['bounce+x@amazonses.com', {}, false, 'robot_address'],
    // robots by HEADER, from an address that looks human
    ['jo@pub.com.au', { 'auto-submitted': 'auto-generated' }, false, 'auto_submitted'],
    ['jo@pub.com.au', { 'auto-submitted': 'auto-replied' }, false, 'auto_submitted'],
    ['jo@pub.com.au', { 'precedence': 'bulk' }, false, 'precedence'],
    ['jo@pub.com.au', { 'precedence': 'junk' }, false, 'precedence'],
    ['jo@pub.com.au', { 'precedence': 'list' }, false, 'precedence'],
    ['jo@pub.com.au', { 'list-unsubscribe': '<mailto:u@x.example>' }, false, 'list_header'],
    ['jo@pub.com.au', { 'list-id': '<team.pub.com.au>' }, false, 'list_header'],
    ['jo@pub.com.au', { 'x-autoreply': 'yes' }, false, 'autoreply_header'],
    ['jo@pub.com.au', { 'x-autorespond': 'yes' }, false, 'autoreply_header'],
    ['jo@pub.com.au', { 'return-path': '<>' }, false, 'null_return_path'],
    ['jo@pub.com.au', { 'content-type': 'multipart/report; report-type=delivery-status; boundary=b' }, false, 'delivery_report'],
    ['jo@pub.com.au', { 'feedback-id': '1:camp:news:esp' }, false, 'feedback_id'],
    ['jo@pub.com.au', { 'x-mailer': 'MailChimp Mailer - **CID1**' }, false, 'bulk_mailer'],
    // our own domains: never thanked (loop guard)
    ['dean@venueplay.com.au', {}, false, 'own_domain'],
    ['support@partyplay.com.au', {}, false, 'own_domain'],
    ['x@gflam.com.au', {}, false, 'own_domain'],
    ['hello@send.venueplay.com.au', {}, false, 'own_domain'],
    ['x@mail.partyplay.com.au', {}, false, 'own_domain'],
    // humans: thanked exactly as before
    ['sarah.jones@gmail.com', {}, true, ''],
    ['mike@outlook.com', {}, true, ''],
    ['pat@royalhotel.com.au', {}, true, ''],
    ['manager@theminibar.com.au', {}, true, ''],
    ['jo@pub.com.au', {}, true, ''],
    ['hello@pub.com.au', {}, true, ''],
    ['support@pub.com.au', {}, true, ''],
    ['student@uni.edu.au', {}, true, ''],
    ['jo@google.com.au', {}, true, ''],
    ['jo@notgoogle.com', {}, true, ''],
    ['owner@workspace-hotel.com.au', { 'x-google-smtp-source': 'AGHT', 'received-spf': 'pass' }, true, ''],
    ['jo@gmail.com', { 'auto-submitted': 'no' }, true, ''],
    ['bouncer@pub.com.au', {}, true, ''],
    ['replyall@gmail.com', {}, true, ''],
    ['dan@yahoo.com.au', { 'auto-submitted': 'no' }, true, ''],
    ['dan@yahoo.com.au', { 'precedence': 'first-class' }, true, ''],
    ['info@littlepub.com.au', {}, true, ''],
    ['admin@club.org.au', {}, true, ''],
    ['billing@bigclub.com.au', {}, true, ''],
    ['accounts@hotelgroup.com.au', {}, true, ''],
    ['ping@skycommand.io', {}, true, ''],
    ['jo@pub.com.au', { 'x-auto-response-suppress': 'DR, RN, NRN, OOF, AutoReply' }, true, ''],
    ['jo@pub.com.au', { 'x-mailer': 'Microsoft Outlook 16.0' }, true, ''],
    ['jo@pub.com.au', { 'return-path': '<jo@pub.com.au>' }, true, ''],
    ['jo@pub.com.au', { 'content-type': 'multipart/alternative; boundary=b' }, true, ''],
    ['jo@pub.com.au', { 'content-type': 'multipart/report; report-type=disposition-notification' }, false, 'delivery_report'],
    ['support@stripe.com.au.evil.example', {}, true, ''],
    ['jo@notstripe.com', {}, true, ''],
    ['jo@instantly.ai.evil.example', {}, true, ''],
    ['', {}, false, 'no_address'],
  ];
  var aaBad = [];
  ACKTABLE.forEach(function (row) {
    var d = AA(row[0], row[1]);
    if (d.ok !== row[2] || (row[2] === false && d.reason !== row[3])) aaBad.push([row[0], JSON.stringify(row[1]), d.ok, d.reason, 'want', row[2], row[3]].join(' | '));
  });
  check('the decision table (' + ACKTABLE.length + ' senders and headers, robots and humans) gives the expected decision and reason code for every row', aaBad.length === 0, aaBad.slice(0, 6));
  check('a weak signal alone (a billing@ alias, Exchange X-Auto-Response-Suppress) never skips: a human costs more than a slower reply', AA('billing@pub.com.au', { 'x-auto-response-suppress': 'All' }).ok === true);
  check('one strong signal on top of weak ones skips', AA('billing@pub.com.au', { 'precedence': 'bulk' }).ok === false);
  check('the decision never reads a subject or a body (it takes an address and headers only)', typeof helpAckAllowed === 'function' && helpAckAllowed.length === 2, typeof helpAckAllowed);
  check('headers it does not know (null, undefined, a string) are no signal, never a throw', AA('jo@pub.com.au', null).ok === true && AA('jo@pub.com.au', undefined).ok === true && AA('jo@pub.com.au', 'x').ok === true);

  // The sample from the spec: sender shapes of the 27 open tickets, through the real inbound handler.
  function ackTo(addr) { return sent.filter(function (m) { return m.headers && m.headers['X-VP-Help'] === 'ack' && String(m.to).toLowerCase() === addr; }); }
  function withHeader(raw, line) { return raw.replace('Subject:', line + '\r\nSubject:'); }
  var SPEC = [
    ['notifications@email.link.com', 'sys'], ['notifications@link.com', 'sys'], ['invoice+statements+acct_1TEST@stripe.com', 'sys'],
    // Since row 913 (in L10) instantly.ai mail is supplier mail: one audit row, no ticket, nothing sent. Kept in the sample as 'supplier'.
    ['amy@instantly.ai', 'supplier'], ['support@instantly.ai', 'supplier'],
    ['ping@skycommand.io', 'weak'], ['info@ecoeficiencia.fundemas.org', 'weak'], ['a21x@mu.uphsl.edu.ph', 'weak'], ['268n@itstb.edu.mx', 'weak'],
    ['kadmus@pub.com.au', 'human'], ['pat@royalhotel.com.au', 'human'],
  ];
  world(); DB.vp_admin_audit = []; sent.length = 0; HITS = {}; var sn = 0;
  for (var si = 0; si < SPEC.length; si++) {
    sn++; var before856 = DB.vp_help_tickets.length;
    var rs = await inbound(VPH, mail({ from: SPEC[si][0], to: 'support@venueplay.com.au', subject: 'Spec sample ' + sn, mid: '<spec' + sn + '@x>' }));
    var made = DB.vp_help_tickets.length === before856 + 1 && rs.action === 'ticket';
    var acked = ackTo(SPEC[si][0]).length;
    if (SPEC[si][1] === 'supplier') check('spec sample ' + SPEC[si][0] + ': supplier mail (row 913): no ticket, NO acknowledgement', rs.action === 'supplier' && DB.vp_help_tickets.length === before856 && acked === 0, [rs, acked]);
    else if (SPEC[si][1] === 'sys') check('spec sample ' + SPEC[si][0] + ': ticket made, NO acknowledgement', made && acked === 0, [rs, acked]);
    else check('spec sample ' + SPEC[si][0] + ' (' + SPEC[si][1] + '): ticket made, acknowledged as before', made && acked === 1, [rs, acked]);
  }
  var skipRows = auditRows('help_ack_skipped');
  check('one audit row help_ack_skipped per skipped acknowledgement (3 system senders in the sample; the donotreply ones are already dropped before a ticket by helpIgnoreEmail; the 2 instantly.ai ones are supplier mail since row 913)', skipRows.length === 3, skipRows.length);
  check('the audit row holds the ticket number, the reason code and the sender DOMAIN only: no address, no subject, no body', skipRows.length > 0 && skipRows.every(function (r) { var k = Object.keys(r.detail).sort().join(','); return k === 'at,from_domain,reason,ticket_no' && /^[a-z0-9.-]+$/.test(r.detail.from_domain) && r.detail.reason; }) && JSON.stringify(skipRows).indexOf('Spec sample') === -1 && JSON.stringify(skipRows).indexOf('acct_1TEST') === -1 && JSON.stringify(skipRows).indexOf('@') === -1, skipRows[0]);
  var robotTickets = DB.vp_help_tickets.filter(function (t2) { return /link\.com|stripe\.com|instantly\.ai|info\.net/.test(t2.contact_email); });
  check('every skipped ticket carries a note saying no auto reply was sent and why (HQ sees it on the ticket), with no address in it', robotTickets.length === 3 && robotTickets.every(function (t2) { return DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === t2.id && n.kind === 'change' && /^No auto reply: /.test(n.body) && n.body.indexOf('@') === -1; }); }), robotTickets.length);
  check('no note says "Acknowledgement sent" for a robot, and each of the 6 others got exactly one', DB.vp_help_ticket_notes.filter(function (n) { return /^Acknowledgement sent to .*(link\.com|stripe\.com|instantly\.ai)/.test(n.body); }).length === 0 && DB.vp_help_ticket_notes.filter(function (n) { return /^Acknowledgement sent to/.test(n.body); }).length === 6);
  check('tickets are still created for every one of the 9 non-supplier senders (never dropped)', DB.vp_help_tickets.length === 9, DB.vp_help_tickets.length);

  // Header-only robots that the ignore list does not drop: ticket yes, thanks no.
  // With 581 (help desk junk) an UNKNOWN sender with these headers is filed as a closed Junk ticket before any
  // thank-you is tried (test-help-junk.js covers that). So the senders here are KNOWN (players), which 581 never
  // junks: this keeps 856's header decision on the real inbound path.
  world(); DB.vp_admin_audit = []; sent.length = 0; HITS = {};
  var keepPlayers = DB.vp_players;
  DB.vp_players = [{ id: 'pl1', email: 'jo1@pub.com.au' }, { id: 'pl2', email: 'jo2@pub.com.au' }, { id: 'pl3', email: 'jo3@pub.com.au' }];
  var HDRS = [['X-Autoreply: yes', 'autoreply_header'], ['Return-Path: <>', 'null_return_path'], ['Feedback-ID: 1:c:n:esp', 'feedback_id']];
  for (var hi = 0; hi < HDRS.length; hi++) {
    var hn = hi + 1, rh = await inbound(VPH, withHeader(mail({ from: 'Jo <jo' + hn + '@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Header ' + hn, mid: '<hd' + hn + '@x>' }), HDRS[hi][0]));
    check('a person-looking address (a known player, never junk) with the header "' + HDRS[hi][0] + '": ticket made, no thank-you, reason ' + HDRS[hi][1], rh.action === 'ticket' && ackTo('jo' + hn + '@pub.com.au').length === 0 && auditRows('help_ack_skipped').some(function (r) { return r.detail.reason === HDRS[hi][1]; }), [rh, auditRows('help_ack_skipped').length]);
  }
  DB.vp_players = keepPlayers;
  var rw = await inbound(VPH, withHeader(mail({ from: 'Jo <jo9@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Weak', mid: '<hw@x>' }), 'X-Auto-Response-Suppress: All'));
  check('Exchange\'s X-Auto-Response-Suppress alone is a weak signal: still thanked', rw.action === 'ticket' && ackTo('jo9@pub.com.au').length === 1);

  // Web form and the other tickets: the same decision on the address (no headers).
  world(); DB.vp_admin_audit = []; sent.length = 0; HITS = {};
  var wf = await helpAcknowledge(ENV, { id: 'tt1', ticket_no: 5001, brand: 'venueplay', category: 'sales', channel: 'web_form', contact_name: 'Ana', contact_email: 'ana@pub.com.au' });
  check('a web form from a human is thanked as before', wf === true && ackTo('ana@pub.com.au').length === 1, wf);
  var wr = await helpAcknowledge(ENV, { id: 'tt2', ticket_no: 5002, brand: 'venueplay', category: 'sales', channel: 'web_form', contact_name: 'Bot', contact_email: 'noreply@bot.example' });
  check('a web form typed with a no-reply address is not thanked and says why', wr === false && ackTo('noreply@bot.example').length === 0 && auditRows('help_ack_skipped').some(function (r) { return r.detail.ticket_no === 5002 && r.detail.reason === 'robot_address'; }));
  var wo = await helpAcknowledge(ENV, { id: 'tt3', ticket_no: 5003, brand: 'venueplay', category: 'sales', channel: 'web_form', contact_name: 'Dean', contact_email: 'dean@venueplay.com.au' });
  check('an address on our own domain is never thanked (loop guard)', wo === false && ackTo('dean@venueplay.com.au').length === 0 && auditRows('help_ack_skipped').some(function (r) { return r.detail.reason === 'own_domain'; }));
  var wl = await helpAcknowledge(ENV, { id: 'tt4', ticket_no: 5004, brand: 'venueplay', category: 'sales', channel: 'email', contact_name: 'Lead', contact_email: 'owner@newpub.com.au', lead: { venue_id: null, why: 'their address' } });
  check('a known prospect still gets the "No auto reply: prospect" note, not the robot note', wl === false && DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === 'tt4' && n.body === 'No auto reply: prospect'; }) && !DB.vp_help_ticket_notes.some(function (n) { return n.ticket_id === 'tt4' && /^No auto reply: (?!prospect)/.test(n.body); }));
  HITS['ack-skip:' + helpDayKey()] = { n: 9999, until: NOWMS + 1e9 };
  var beforeCap = auditRows('help_ack_skipped').length;
  await helpAcknowledge(ENV, { id: 'tt5', ticket_no: 5005, brand: 'venueplay', category: 'sales', channel: 'web_form', contact_name: 'B', contact_email: 'noreply@b.example' });
  check('past the daily audit cap the thank-you is still skipped (only the audit row is capped)', ackTo('noreply@b.example').length === 0 && auditRows('help_ack_skipped').length === beforeCap);
  HITS = null;
  world(); sent.length = 0; HITS = {};
  var dn = await inbound(VPH, mail({ from: '"No Reply - Do Not Reply" <jo@pub.com.au>', to: 'support@venueplay.com.au', subject: 'Display name', mid: '<dn1@x>' }));
  check('a display name that says no-reply does not matter: the decision is on the address and the headers, so a person with that name is thanked', dn.action === 'ticket' && ackTo('jo@pub.com.au').length === 1, dn);
  HITS = null;
  // The 2-hour overdue digest uses the same address rules (review S2): a vendor or robot sender is never chased, a customer and our own staff ticket still are.
  world(); HITS = {}; sent.length = 0;
  tkt(1801, '2026-11-23T07:30', { contact_email: 'notifications@link.com' }); tkt(1802, '2026-11-23T07:30', { contact_email: 'invoice+statements+acct_1@stripe.com' });
  tkt(1803, '2026-11-23T07:30', { contact_email: 'ana@pub.com.au' }); tkt(1804, '2026-11-23T07:30', { contact_email: 'dean@venueplay.com.au' });
  tkt(1805, '2026-11-23T07:30', { contact_email: 'billing@bigclub.com.au' });
  var swr = await sweep('2026-11-23T10:00');
  check('the overdue digest lists a customer (1803), an own-domain staff ticket (1804) and a billing@ company mailbox (1805), and NOT notifications@link.com or a Stripe ticket', ((swr && swr.overdue) || []).map(function (x) { return x.ticket_no; }).sort().join() === '1803,1804,1805', swr);
  Date.now = realNow;
  check('the skip only removes a send: nothing in this section was sent from a person or as Dean', sent.every(function (m) { return !/dean|tindale/i.test(String(m.from)); }), sent.map(function (m) { return m.from; }));

  print('\n' + (fails ? fails + ' OF ' + ran + ' CHECKS FAILED' : 'ALL ' + ran + ' CHECKS PASSED'));   // the one pass judge's words (tools/passwording.py)
  if (fails) throw new Error(fails + ' failed');
})().catch(function (e) { print('THREW ' + (e && e.stack || e)); throw e; });
