/* SAVED REPLIES AND THE EASIER HELP DESK, run for real (Dean, 29 Oct 2026; migration 126).

   Dean: "helpdesk needs to be easier to use with templates we can use to reply and just all round
   easier to use tbh". This suite runs:

     - the starter replies BUILT INTO the HQ page (venueplay/app/vp-helpdesk-hq.js, loaded here as
       the browser would load it) against the rows migration 126 seeds: one answer, both places
     - the house rules on every one of them: no long dashes, the support line only in a reply for
       venues, the host never the bar, never "roster", only fill-ins the page knows how to fill
     - the page's own fill-in function on real ticket shapes (a venue with its TV address, a player,
       a PartyPlay party), and which replies each kind of ticket is offered
     - the billing Worker's REAL /admin/help/replies/* routes on tools/rig-billing-worker.js: HQ only,
       before the table exists (the page falls back, editing is refused and says why), add, change,
       delete, reorder, and the phone rule on save
     - the Worker's reply route: a fill-in left in or the support line on a player's or PartyPlay
       ticket is refused with no email sent; "Send and close" closes in one step and says so in the
       history; a plain send still leaves the ticket waiting on them
     - the ticket and the list now carry the venue's slug, so {tv_link} is that venue's TV address

   Run from the repo root:  jsc tools/test-help-saved-replies.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; },
  subtle: { digest: function (alg, data) { var b = new Uint8Array(data), out = new Uint8Array(32), h = 2166136261;
    for (var r = 0; r < 32; r++) { for (var i = 0; i < b.length; i++) { h ^= b[i] + r; h = Math.imul(h, 16777619) >>> 0; } out[r] = h & 255; } return Promise.resolve(out.buffer); } } };

/* ---------------------------------------------------------------- the page, loaded as a browser would */
var window = { document: { getElementById: function () { return null; }, addEventListener: function () {}, querySelector: function () { return null; } },
               location: { hash: '' }, addEventListener: function () {} };
var setTimeout = function () {};
load('venueplay/app/vp-helpdesk-hq.js');
var P = window.VPHelpdeskReplies || {};
var SEED = P.SEED || [];

/* ---------------------------------------------------------------- the migration's rows, parsed */
var SQL = readFile('venueplay-backend/supabase/venueplay-126-help-saved-replies.sql');
function sqlStrings(s) {   // every E'...' literal, in order, unescaped the way Postgres reads them
  var out = [], re = /E'((?:[^'\\]|\\.)*)'/g, m;
  while ((m = re.exec(s))) out.push(m[1].replace(/\\(.)/g, function (_, c) { return c === 'n' ? '\n' : c; }));
  return out;
}
var ins = SQL.slice(SQL.indexOf('insert into public.vp_help_saved_replies'), SQL.indexOf('on conflict (seed_key) do nothing'));
var lits = sqlStrings(ins), rows = [];
for (var i = 0; i + 3 < lits.length; i += 4) rows.push({ key: lits[i], audience: lits[i + 1], title: lits[i + 2], body: lits[i + 3] });
/* Later word-only updates, applied as Postgres would (126, then 156): each sets one seed row's body only if it
   still holds the words it replaces (Dean, 4 Nov 2026: the name is lowercase in all customer text). */
var LATER = ['venueplay-backend/supabase/venueplay-156-saved-reply-lowercase-name.sql', 'venueplay-backend/supabase/venueplay-232-help-claims-26nov.sql'];
var laterApplied = 0;
LATER.forEach(function (f) {
  var u = readFile(f);
  var re = /update public\.vp_help_saved_replies\s+set body = (E'(?:[^'\\]|\\.)*')[\s\S]*?where seed_key = (E'(?:[^'\\]|\\.)*')\s+and body = (E'(?:[^'\\]|\\.)*');/g, m;
  while ((m = re.exec(u))) {
    var nb = sqlStrings(m[1])[0], key = sqlStrings(m[2])[0], ob = sqlStrings(m[3])[0];
    rows.forEach(function (r) { if (r.key === key && r.body === ob) { r.body = nb; laterApplied++; } });
  }
});
var positions = (ins.match(/E'[^']*', E'[^']*', (\d+),/g) || []).map(function (x) { return +/(\d+),$/.exec(x)[1]; });

print('THE STARTER REPLIES: THE PAGE AND THE MIGRATION ARE ONE ANSWER');
check('the page carries a starter set of at least 12 saved replies', SEED.length >= 12, SEED.length);
check('the migration seeds exactly the same rows, in the same order, word for word',
      SEED.length > 0 && JSON.stringify(rows) === JSON.stringify(SEED.map(function (r) { return { key: r.key, audience: r.audience, title: r.title, body: r.body }; })),
      rows.length + ' vs ' + SEED.length);
check('migrations 156 and 232 change the one prize reply and the four replies they were written for (126\'s words first)', laterApplied === 5, laterApplied);
check('the seed places are 10, 20, 30... in that order', positions.length === SEED.length && positions.every(function (p, n) { return p === (n + 1) * 10; }), positions);
check('every seed key is different', SEED.every(function (r, n) { return SEED.filter(function (x) { return x.key === r.key; }).length === 1; }));
['venue', 'player', 'partyplay'].forEach(function (a) {
  check('there are replies for ' + a + ' tickets', SEED.filter(function (r) { return r.audience === a; }).length >= 3);
});
var titles = SEED.map(function (r) { return r.title; }).join(' | ');
['TV not showing the game', "Players can't join", 'How billing works', 'Signing in', 'Refund or cancel request', "We'll call you", 'PartyPlay: lost party code or email', "All sorted, I'll close this"]
  .forEach(function (t) { check('the starter set has "' + t + '"', titles.indexOf(t) !== -1, titles); });

print('THE HOUSE RULES, ON EVERY STARTER REPLY');
var bad = [];
SEED.forEach(function (r) {
  var all = r.title + '\n' + r.body;
  if (/[–—]/.test(all)) bad.push(r.key + ': a long dash');
  if (/roster/i.test(all)) bad.push(r.key + ': roster');
  if (/(claim|collect)[^.]{0,30}\bfrom the bar\b/i.test(all)) bad.push(r.key + ': claim from the bar');
  if (r.title.length > 80 || r.body.length > 4000) bad.push(r.key + ': too long for the table');
  (all.match(/\{[^}]*\}/g) || []).forEach(function (f) { if (['{first_name}', '{venue}', '{ticket_no}', '{tv_link}', '{party_code}'].indexOf(f) === -1) bad.push(r.key + ': unknown fill-in ' + f); });
  if (!/^Hi \{first_name\},\n\n/.test(r.body)) bad.push(r.key + ': does not open "Hi {first_name},"');
  if (!/\n\nCheers,$/.test(r.body)) bad.push(r.key + ': does not end "Cheers," (the signature follows)');
});
check('no long dashes, no "roster", nobody told to claim from the bar, the fill-ins are all known ones, each opens Hi {first_name}, and ends Cheers,', bad.length === 0, bad);
var phoneIn = SEED.filter(function (r) { return P.hasPhone && P.hasPhone(r.body); });
check('the support line is in some venue replies (so the rule below is not checked against nothing)', phoneIn.length >= 2, phoneIn.map(function (r) { return r.key; }));
check('...and ONLY in replies for venues: never a player, never PartyPlay, never "everyone"', phoneIn.every(function (r) { return r.audience === 'venue'; }), phoneIn.map(function (r) { return r.key + ':' + r.audience; }));
check('where it is written, it is written "07 5228 3667"', phoneIn.every(function (r) { return r.body.indexOf('07 5228 3667') !== -1; }));
var prize = SEED.filter(function (r) { return /prize/i.test(r.title); })[0];
check('the prize reply says prizes are claimed from the host, and never mentions the bar (the gate reads any "claim ... bar" as a breach)', !!prize && /claimed from the host/.test(prize.body) && !/\bbar\b/i.test(prize.body), prize && prize.body);
var billing = SEED.filter(function (r) { return r.key === 'venue-billing'; })[0];
check('the billing reply uses the site\'s own words: priced per player on max players per session, $2 an extra player that night, the host OKs it first',
      !!billing && /priced per player/.test(billing.body) && /max players per session/.test(billing.body) && /\$2 for that night/.test(billing.body) && /OK it on screen first/.test(billing.body));
var faq = readFile('venueplay/data/help-faq.json'), site = readFile('venueplay/index.html');
check('...and the site really says those things (so the reply cannot drift from the price page unnoticed)',
      /max players per session/.test(site) && /\$2 per extra player/.test(site) && /each extra player is \$2 for that night/.test(faq));

print('THE MIGRATION');
check('one new table, vp_help_saved_replies, made only if missing', /create table if not exists public\.vp_help_saved_replies \(/.test(SQL));
check('who a reply is for is one of venue, player, partyplay, any', /audience\s+text not null check \(audience in \('venue', 'player', 'partyplay', 'any'\)\)/.test(SQL));
check('locked: RLS on, revoked from public, anon AND authenticated, service role only',
      /alter table public\.vp_help_saved_replies enable row level security;/.test(SQL) && /revoke all on public\.vp_help_saved_replies from public, anon, authenticated;/.test(SQL)
      && /grant select, insert, update, delete on public\.vp_help_saved_replies to service_role;/.test(SQL) && !/create policy/i.test(SQL));
check('safe to run twice: the seed skips a key already there, so HQ\'s own edits are never overwritten', /seed_key\s+text unique/.test(SQL) && /on conflict \(seed_key\) do nothing;/.test(SQL));
check('it says it has NOT been run, and how to roll back', /NOT RUN\./.test(SQL) && /drop table if exists public\.vp_help_saved_replies;/.test(SQL));
var manifest = readFile('venueplay-backend/supabase/MIGRATIONS.md');
check('MIGRATIONS.md records 126', manifest.indexOf('venueplay-126-help-saved-replies.sql') !== -1);
check('MIGRATIONS.md records 156', manifest.indexOf('venueplay-156-saved-reply-lowercase-name.sql') !== -1);

print('THE PAGE FILLS A REPLY FROM THE TICKET');
var tvRow = SEED.filter(function (r) { return r.key === 'venue-tv'; })[0] || { body: '' };
var venueT = { brand: 'venueplay', category: 'venue_support', contact_name: 'Sam Smith', ticket_no: 1042 };
var filled = P.fillReply ? P.fillReply(tvRow.body, venueT, { venue_name: 'The Royal Hotel', venue_slug: 'royal' }) : '';
check('a venue ticket: their first name, the venue, and that venue\'s own TV address', /^Hi Sam,/.test(filled) && filled.indexOf('the TV at The Royal Hotel') !== -1 && filled.indexOf('open venueplay.com.au/tv (then type the six-character screen code from your phone or host console).') !== -1 && filled.indexOf('/tv?') === -1, filled.slice(0, 200));
check('...and nothing is left in braces', !/\{[a-z_]+\}/.test(filled));
var noSlug = P.fillReply ? P.fillReply(tvRow.body, { brand: 'venueplay', category: 'venue_support', contact_name: '' }, {}) : '';
check('no name and no known venue: "Hi there", "your venue", and the same bare TV address and screen-code words', /^Hi there,/.test(noSlug) && noSlug.indexOf('the TV at your venue') !== -1 && noSlug.indexOf('open venueplay.com.au/tv (then type the six-character screen code from your phone or host console).') !== -1 && noSlug.indexOf('/tv?') === -1, noSlug.slice(0, 220));
var pp = SEED.filter(function (r) { return r.key === 'pp-join'; })[0] || { body: '' };
check('a PartyPlay ticket: its party code', (P.fillReply ? P.fillReply(pp.body, { brand: 'partyplay', category: 'venue_support', contact_name: 'Pat', room_code: 'KFP7QX' }, {}) : '').indexOf('type the party code KFP7QX') !== -1);
check('{ticket_no} is the ticket\'s number', (P.fillReply ? P.fillReply('ticket {ticket_no}', venueT, {}) : '') === 'ticket 1042');
check('a fill-in the page does not know is left as it is, for the send check to catch', (P.fillReply ? P.fillReply('{nope}', venueT, {}) : '') === '{nope}');
check('which replies a ticket is offered: a player ticket is a player, PartyPlay is PartyPlay, the rest are venues',
      P.audienceFor && P.audienceFor({ brand: 'venueplay', category: 'patron_support' }) === 'player' && P.audienceFor({ brand: 'partyplay', category: 'venue_support' }) === 'partyplay'
      && P.audienceFor({ brand: 'venueplay', category: 'accounts' }) === 'venue' && P.audienceFor({ brand: 'venueplay', category: 'sales' }) === 'venue');
check('the phone line may go to a venue, a bill, a sale or a General ticket, never a player or PartyPlay (the signature\'s rule)',
      P.phoneOk && P.phoneOk({ brand: 'venueplay', category: 'venue_support' }) && P.phoneOk({ brand: 'venueplay', category: 'sales' }) && !P.phoneOk({ brand: 'venueplay', category: 'patron_support' })
      && !P.phoneOk({ brand: 'partyplay', category: 'accounts' }) && P.phoneOk({ brand: 'venueplay', category: 'general' }));
check('"Hotel:" is not a phone link; "tel:" and the number written any way are', P.hasPhone && !P.hasPhone('The Royal Hotel: all good') && P.hasPhone('tel:+61752283667') && P.hasPhone('(07) 5228-3667') && P.hasPhone('+61 7 5228 3667'));

/* INBOX 1063 (Dean, 3 Dec 2026): Hotel Cecil's ticket 1069, a venue filed as General, went without the phone line and
   HQ called it "a player ticket". The line is ON by default; only Player support and PartyPlay leave it out. */
print('THE PHONE LINE IS ON BY DEFAULT (INBOX 1063)');
var VP1063 = { brand: 'venueplay' }, V1063 = '70000000-0000-4000-8000-000000001063';
function T1063(o) { var t = {}; for (var k in VP1063) t[k] = VP1063[k]; for (var k2 in o) t[k2] = o[k2]; return t; }
var CASES1063 = [
  ['Hotel Cecil (a venue, kind General, ticket 1069)', T1063({ category: 'general', venue_id: V1063, contact_email: 'manager@hotelcecil.example', ticket_no: 1069 }), true],
  ['a prospect writing in (Interested lead, kind General)', T1063({ category: 'general', lead: true, contact_email: 'gm@newpub.example' }), true],
  ['a founding venue writing in (kind General, no other flag)', T1063({ category: 'general', venue_id: V1063, contact_email: 'owner@founding.example' }), true],
  ['kind Accounts', T1063({ category: 'accounts' }), true],
  ['kind Sales', T1063({ category: 'sales' }), true],
  ['kind Venue support', T1063({ category: 'venue_support' }), true],
  ['a sender we do not know, kind General', T1063({ category: 'general', contact_email: 'someone@unknown.example' }), true],
  ['a player ticket (Player support, from the phone form)', T1063({ category: 'patron_support', channel: 'patron_form' }), false],
  ['Player support that names a venue (the venue they PLAYED at) and is even a lead: still no (Kind decides)', T1063({ category: 'patron_support', venue_id: V1063, lead: true }), false],
  ['PartyPlay, kind General', { brand: 'partyplay', category: 'general' }, false]];
CASES1063.forEach(function (c) { check('1063 phone line: ' + c[0] + ' -> ' + (c[2] ? 'yes' : 'no'), !!(P.phoneOk && P.phoneOk(c[1])) === c[2], c[1]); });
check('1063 phone line follows who the replies are for: every ticket offered venue replies may carry it, no other', CASES1063.every(function (c) { return !!(P.phoneOk && P.phoneOk(c[1])) === (P.audienceFor && P.audienceFor(c[1]) === 'venue'); }));
var why = P.phoneWhyNot ? [P.phoneWhyNot(CASES1063[0][1]), P.phoneWhyNot(CASES1063[7][1]), P.phoneWhyNot(CASES1063[9][1])] : ['x', '', ''];
check('1063 the hint: nothing on a General ticket; a Player support ticket says why and how to move a venue; PartyPlay says PartyPlay',
      why[0] === '' && /Player support ticket, so the support phone line cannot go in it\. If a venue sent it, change Kind to Venue support/.test(why[1]) && /^This is a PartyPlay ticket/.test(why[2]), why);
/* Review 1063: a General ticket with no venue matched may be a player; the reply box says how to keep the line out. */
var KH = P.kindHint ? CASES1063.map(function (c) { return P.kindHint(c[1]); }) : null;
check('kind 1063 hint: a General ticket with no venue says "If a player sent it, change Kind to Player support"',
      !!KH && KH[6] === 'No venue is matched to this ticket. If a player sent it, change Kind to Player support under Ticket details and save, so the support phone line stays out of your reply.' && KH[1] === KH[6], KH);
check('kind 1063 hint: nothing on a General ticket WITH a venue (Hotel Cecil, founding), Accounts, Sales, Venue support, Player support or PartyPlay',
      !!KH && [0, 2, 3, 4, 5, 7, 8, 9].every(function (i) { return KH[i] === ''; }), KH);
check('kind 1063 hint has no long dash', !!KH && KH.every(function (w) { return !/[\u2013\u2014]/.test(w); }), KH);
check('1063 the hint never calls a ticket "a player ticket", and has no long dash', why.every(function (w) { return w.indexOf('a player ticket') === -1 && !/[\u2013\u2014]/.test(w); }), why);
check('1063 a General ticket is offered the venue replies that carry the line ("We\'ll call you", "TV not showing")',
      SEED.filter(function (r) { return P.hasPhone(r.body) && r.audience === 'venue'; }).every(function (r) { return P.phoneOk(CASES1063[0][1]) && P.audienceFor(CASES1063[0][1]) === r.audience; }));

/* ---------------------------------------------------------------- the Worker */
function U(n) { return '70000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(1), STAFF = U(2), VENUE_OWNER = U(3), VA = U(10);
function hdr(h) { return { get: function (k) { var f = Object.keys(h).filter(function (x) { return x.toLowerCase() === String(k).toLowerCase(); })[0]; return f ? h[f] : ''; } }; }
function req(user, body) { var h = { 'cf-connecting-ip': '203.0.113.9' }; if (user) h.Authorization = 'Bearer ' + user; return { headers: hdr(h), text: function () { return Promise.resolve(JSON.stringify(body || {})); } }; }
async function call(fn, user, body) { try { return await fn(req(user, body), ENV, J); } catch (e) { return { status: 'THREW', body: { error: String(e && e.stack || e) } }; } }
/* A table that is not there answers the way live PostgREST did on 29 Oct 2026 (read-only check):
   404, code PGRST205. MISSING turns that on for the saved replies table. */
var MISSING = false, _f = globalThis.fetch, URLS = [];
globalThis.fetch = function (url, opts) {
  URLS.push(String(url));
  if (MISSING && /\/rest\/v1\/vp_help_saved_replies/.test(String(url))) {
    var b = { code: 'PGRST205', message: "Could not find the table 'public.vp_help_saved_replies' in the schema cache" };
    return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve(b); }, text: function () { return Promise.resolve(JSON.stringify(b)); } });
  }
  return _f(url, opts);
};
var clock = Date.parse('2026-10-29T00:00:00Z');
helpNow = function () { clock += 1000; return new Date(clock).toISOString(); };
function world() {
  DB = {}; sent.length = 0; FAIL = {}; MISSING = false;
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, role: 'owner', label: 'Dean' }, { auth_user_id: STAFF, role: 'staff', label: 'Support Sue' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', slug: 'royal', status: 'active' }];
  DB.vp_venue_staff = [{ auth_user_id: VENUE_OWNER, venue_id: VA, role: 'owner' }];
  DB.vp_help_ticket_notes = [];
  DB.vp_help_tickets = [
    { id: U(101), ticket_no: 1001, brand: 'venueplay', category: 'venue_support', channel: 'venue_form', status: 'open', priority: 'normal', venue_id: VA, subject: 'TV blank', contact_name: 'Sam', contact_email: 'sam@royal.example', reply_token: 'abcdefghijklmnop', created_at: '2026-10-28T09:00:00Z' },
    { id: U(102), ticket_no: 1002, brand: 'venueplay', category: 'patron_support', channel: 'patron_form', status: 'new', priority: 'normal', venue_id: VA, subject: 'Cannot join', contact_name: 'Jo', contact_email: 'jo@example.com', reply_token: 'bcdefghijklmnopq', created_at: '2026-10-28T10:00:00Z' },
    { id: U(103), ticket_no: 1003, brand: 'partyplay', category: 'venue_support', channel: 'patron_form', status: 'open', priority: 'normal', room_code: 'KFP7QX', subject: 'Lost my code', contact_name: 'Pat', contact_email: 'pat@example.com', reply_token: 'cdefghijklmnopqr', created_at: '2026-10-28T11:00:00Z' }];
}
function T(no) { return DB.vp_help_tickets.filter(function (t) { return t.ticket_no === no; })[0]; }
function notesOf(no) { var t = T(no); return DB.vp_help_ticket_notes.filter(function (n) { return n.ticket_id === t.id; }); }
function stored() { return (DB.vp_help_saved_replies || []).slice().sort(function (a, b) { return a.position - b.position; }); }

(async function () {
  print('THE SAVED REPLIES ROUTES ARE HQ ONLY');
  world();
  DB.vp_help_saved_replies = [{ id: U(201), audience: 'venue', title: 'A', body: 'Hi', position: 10 }];
  var who = [[null, 401, 'nobody signed in'], [VENUE_OWNER, 403, 'a venue owner']];
  for (var w = 0; w < who.length; w++) {
    var codes = [];
    codes.push((await call(helpAdminRepliesList, who[w][0], {})).status);
    codes.push((await call(helpAdminRepliesSave, who[w][0], { title: 'X', audience: 'any', body: 'Y' })).status);
    codes.push((await call(helpAdminRepliesDelete, who[w][0], { id: U(201) })).status);
    codes.push((await call(helpAdminRepliesMove, who[w][0], { id: U(201), dir: 'down' })).status);
    check(who[w][2] + ' is refused list, save, delete and move (' + who[w][1] + ')', codes.every(function (c) { return c === who[w][1]; }), codes);
  }
  check('...and nothing was changed by them', stored().length === 1 && stored()[0].title === 'A');
  var sl = await call(helpAdminRepliesList, STAFF, {});
  check('HQ staff (the support role) can read them', sl.status === 200 && sl.body.replies.length === 1 && sl.body.missing === false, sl.body);

  print('BEFORE MIGRATION 126: THE PAGE FALLS BACK, NOTHING IS HALF-WRITTEN');
  world(); MISSING = true;
  var l0 = await call(helpAdminRepliesList, ADMIN, {});
  check('the list answers 200 with missing: true and no rows (the page then uses its built-in starter set)', l0.status === 200 && l0.body.missing === true && l0.body.replies.length === 0, l0);
  var s0 = await call(helpAdminRepliesSave, ADMIN, { title: 'New', audience: 'any', body: 'Hi {first_name},' });
  check('saving says the migration has to run first, and flags it missing', s0.status === 409 && s0.body.missing === true && /migration 126/.test(s0.body.error), s0);
  var d0 = await call(helpAdminRepliesDelete, ADMIN, { id: U(201) }), m0 = await call(helpAdminRepliesMove, ADMIN, { id: U(201), dir: 'up' });
  check('so do delete and move', d0.status === 409 && m0.status === 409, [d0.status, m0.status]);
  MISSING = false; FAIL['vp_help_saved_replies:GET'] = 1;
  var l1 = await call(helpAdminRepliesList, ADMIN, {});
  check('a database fault is NOT read as "no table": it is an error, not an empty list', l1.status !== 200 || !!(l1.body && l1.body.error), l1);

  print('ADD, CHANGE, DELETE, REORDER');
  world(); DB.vp_help_saved_replies = [];
  var a1 = await call(helpAdminRepliesSave, ADMIN, { title: 'First', audience: 'venue', body: 'Hi {first_name},\n\nOne.\n\nCheers,' });
  var a2 = await call(helpAdminRepliesSave, STAFF, { title: 'Second', audience: 'player', body: 'Two' });
  var a3 = await call(helpAdminRepliesSave, ADMIN, { title: 'Third', audience: 'any', body: 'Three' });
  check('three added, each at the end of the list, with who saved it', a1.status === 200 && a2.status === 200 && a3.status === 200
        && JSON.stringify(stored().map(function (r) { return [r.title, r.position, r.updated_by]; })) === JSON.stringify([['First', 10, 'Dean'], ['Second', 20, 'Support Sue'], ['Third', 30, 'Dean']]), stored());
  check('the words keep their line breaks', stored()[0].body === 'Hi {first_name},\n\nOne.\n\nCheers,');
  var e1 = await call(helpAdminRepliesSave, ADMIN, { id: a2.body.id, title: 'Second, changed', audience: 'any', body: 'Two, changed' });
  var r2 = stored().filter(function (r) { return r.id === a2.body.id; })[0];
  check('a change is saved to that reply only', e1.status === 200 && r2.title === 'Second, changed' && r2.audience === 'any' && r2.body === 'Two, changed' && stored().length === 3, r2);
  var mv = await call(helpAdminRepliesMove, ADMIN, { id: a3.body.id, dir: 'up' });
  check('Third moves up one: First, Third, Second, renumbered 10, 20, 30', mv.status === 200
        && JSON.stringify(stored().map(function (r) { return [r.title, r.position]; })) === JSON.stringify([['First', 10], ['Third', 20], ['Second, changed', 30]]), stored().map(function (r) { return [r.title, r.position]; }));
  var mv2 = await call(helpAdminRepliesMove, ADMIN, { id: a1.body.id, dir: 'up' });
  check('the top one cannot go higher: nothing changes', mv2.status === 200 && mv2.body.unchanged === true && stored()[0].title === 'First');
  var mv3 = await call(helpAdminRepliesMove, ADMIN, { id: a1.body.id, dir: 'down' });
  check('First moves down: Third, First, Second', mv3.status === 200 && stored().map(function (r) { return r.title; }).join() === 'Third,First,Second, changed');
  var del = await call(helpAdminRepliesDelete, ADMIN, { id: a1.body.id });
  check('delete removes that one and only that one', del.status === 200 && stored().map(function (r) { return r.title; }).join() === 'Third,Second, changed');
  var del2 = await call(helpAdminRepliesDelete, ADMIN, { id: a1.body.id });
  check('deleting it again says it is not there', del2.status === 404);
  var gone = await call(helpAdminRepliesSave, ADMIN, { id: a1.body.id, title: 'x', audience: 'any', body: 'y' });
  check('changing a deleted one says it is not there, and adds nothing', gone.status === 404 && stored().length === 2);

  print('WHAT A SAVED REPLY MAY SAY');
  world(); DB.vp_help_saved_replies = [];
  var bads = [
    [{ title: '', audience: 'any', body: 'x' }, 'no name'],
    [{ title: 'x', audience: 'any', body: '   ' }, 'no words'],
    [{ title: 'x', audience: 'staff', body: 'y' }, 'an audience that is not one of the four'],
    [{ title: new Array(82).join('a'), audience: 'any', body: 'y' }, 'a name over 80 letters'],
    [{ title: 'x', audience: 'player', body: 'Call us on 07 5228 3667.' }, 'the support line in a reply for players'],
    [{ title: 'x', audience: 'partyplay', body: 'Ring (07) 5228-3667' }, 'the support line, written another way, in a PartyPlay reply'],
    [{ title: 'x', audience: 'any', body: '<a href="tel:+61752283667">us</a>' }, 'a tel: link in a reply for everyone']];
  for (var k = 0; k < bads.length; k++) {
    var rb = await call(helpAdminRepliesSave, ADMIN, bads[k][0]);
    check('refused: ' + bads[k][1], rb.status === 400 && !!rb.body.error, rb);
  }
  check('...and none of them was stored', stored().length === 0, stored());
  var okv = await call(helpAdminRepliesSave, ADMIN, { title: 'Call us', audience: 'venue', body: 'Call 07 5228 3667 and press 2.' });
  check('the support line IS allowed in a reply for venues', okv.status === 200 && stored().length === 1, okv);

  print('SENDING: A FILL-IN LEFT IN, AND THE SUPPORT LINE');
  world();
  var r1 = await call(helpAdminReply, ADMIN, { id: U(101), body: 'Hi Sam, open {tv_link} on the TV.' });
  check('a reply with a fill-in still in braces is refused, naming it, and no email goes', r1.status === 400 && /\{tv_link\}/.test(r1.body.error) && sent.length === 0, r1);
  var r2b = await call(helpAdminReply, ADMIN, { id: U(102), body: 'Hi Jo, call us on 07 5228 3667.' });
  check('the support line on a PLAYER\'s ticket is refused, and no email goes', r2b.status === 400 && /venues only/.test(r2b.body.error) && sent.length === 0, r2b);
  var r3 = await call(helpAdminReply, ADMIN, { id: U(103), body: 'Hi Pat, ring +61 7 5228 3667' });
  check('the support line on a PARTYPLAY ticket is refused, and no email goes', r3.status === 400 && sent.length === 0, r3);
  check('...and those tickets are as they were (no status change, no history line)', T(1001).status === 'open' && T(1002).status === 'new' && T(1003).status === 'open' && DB.vp_help_ticket_notes.length === 0);
  var r4 = await call(helpAdminReply, ADMIN, { id: U(102), body: 'Hi Jo, the Royal Hotel: try reloading. Cheers,' });
  check('a player reply without the number goes ("Hotel:" is not a phone link)', r4.status === 200 && sent.length === 1 && String(sent[0].to) === 'jo@example.com', r4);
  var r5 = await call(helpAdminReply, ADMIN, { id: U(101), body: 'Hi Sam, call us on 07 5228 3667 and press 2.\n\nCheers,' });
  check('a venue reply WITH the number goes', r5.status === 200 && sent.length === 2 && sent[1].html.indexOf('07 5228 3667') !== -1, r5);

  print('SENDING TO A GENERAL TICKET: THE WORKER AGREES (INBOX 1063)');
  world();
  DB.vp_help_tickets.push(
    { id: U(104), ticket_no: 1069, brand: 'venueplay', category: 'general', channel: 'email', status: 'open', priority: 'normal', venue_id: VA, subject: 'Re: How is venueplay going?', contact_name: 'Kim', contact_email: 'manager@hotelcecil.example', reply_token: 'defghijklmnopqrs', created_at: '2026-12-03T01:00:00Z' },
    { id: U(105), ticket_no: 1070, brand: 'venueplay', category: 'general', channel: 'email', status: 'open', priority: 'normal', venue_id: null, subject: 'Hello', contact_name: 'Lee', contact_email: 'lee@unknown.example', reply_token: 'efghijklmnopqrst', created_at: '2026-12-03T01:05:00Z' },
    { id: U(106), ticket_no: 1071, brand: 'venueplay', category: 'patron_support', channel: 'patron_form', status: 'open', priority: 'normal', venue_id: VA, subject: 'Cannot join', contact_name: 'Max', contact_email: 'max@example.com', reply_token: 'fghijklmnopqrstu', created_at: '2026-12-03T01:10:00Z' });
  var TEL = 'tel:+61752283667', NUM = '07 5228 3667';
  var w1 = await call(helpAdminReply, ADMIN, { id: U(104), body: 'Hi Kim, thanks for the kind words.\n\nCheers,' });
  check('1063 Hotel Cecil (General): a plain reply goes, and its signature carries the P line', w1.status === 200 && sent.length === 1 && sent[0].html.indexOf(TEL) !== -1 && sent[0].html.indexOf(NUM) !== -1, [w1, sent[0] && sent[0].html.slice(0, 80)]);
  var w2 = await call(helpAdminReply, ADMIN, { id: U(105), body: 'Hi Lee, call us on 07 5228 3667 if easier.\n\nCheers,' });
  check('1063 a sender we do not know (General): the number typed in the reply is NOT refused, and the signature has it', w2.status === 200 && sent.length === 2 && sent[1].html.indexOf(TEL) !== -1, w2);
  var w3 = await call(helpAdminReply, ADMIN, { id: U(106), body: 'Hi Max, call us on 07 5228 3667.' });
  check('1063 Player support that names a venue: the number is still refused, nothing goes', w3.status === 400 && /venues only/.test(w3.body.error) && sent.length === 2, w3);
  var w4 = await call(helpAdminReply, ADMIN, { id: U(106), body: 'Hi Max, try reloading.\n\nCheers,' });
  check('1063 ...and a plain reply to it goes WITHOUT the P line in the signature', w4.status === 200 && sent.length === 3 && sent[2].html.indexOf(TEL) === -1 && sent[2].html.indexOf(NUM) === -1, w4);
  check('1063 the Worker and the page give one answer on every case', CASES1063.every(function (c) { return helpPhoneAllowed(c[1]) === c[2] && !!helpSignatureHtml(c[1], 'Dean', 'x@y', false).match(/tel:\+61752283667/) === c[2]; }),
        CASES1063.map(function (c) { return [c[0], helpPhoneAllowed(c[1])]; }));

  /* Review 1063 (3 Dec 2026): the AUTOMATIC acknowledgement leaves the P line off a General ticket with no venue_id.
     A player who emails hello@ to delete their profile (privacy.html) is filed General, and so is a stranger.
     A matched venue (Hotel Cecil) still gets it; Venue support, Accounts and Sales always; Player support and PartyPlay never.
     HQ's typed replies are unchanged: Dean's own General reply keeps the line. */
  print('THE AUTOMATIC ACKNOWLEDGEMENT: NO PHONE FOR A GENERAL SENDER WE DO NOT KNOW (REVIEW 1063)');
  var ACKNOW = Date.parse('2026-12-03T01:00:00Z');
  function ackT(brand, cat, venue) { return { ticket_no: 1080, brand: brand, category: cat, venue_id: venue, contact_name: 'Alex Player', contact_email: 'alex@example.com' }; }
  function ackHas(t) { var h = helpAckHtml(t, ACKNOW); return h.indexOf(TEL) !== -1 || h.indexOf(NUM) !== -1; }
  var ACKCASES = [
    ['General, no venue_id (a player emailing hello@)', ackT('venueplay', 'general', null), false],
    ['General, no venue_id field at all', { ticket_no: 1081, brand: 'venueplay', category: 'general', contact_name: 'Sam' }, false],
    ['General with a venue_id (Hotel Cecil)', ackT('venueplay', 'general', VA), true],
    ['Venue support, no venue_id', ackT('venueplay', 'venue_support', null), true],
    ['Venue support with a venue_id', ackT('venueplay', 'venue_support', VA), true],
    ['Accounts, no venue_id', ackT('venueplay', 'accounts', null), true],
    ['Sales, no venue_id', ackT('venueplay', 'sales', null), true],
    ['Player support with a venue_id', ackT('venueplay', 'patron_support', VA), false],
    ['Player support, no venue_id', ackT('venueplay', 'patron_support', null), false],
    ['PartyPlay General with a venue_id', ackT('partyplay', 'general', VA), false],
    ['PartyPlay Venue support', ackT('partyplay', 'venue_support', null), false]];
  ACKCASES.forEach(function (c) { check('ack 1063 phone in the acknowledgement: ' + c[0] + ' -> ' + (c[2] ? 'yes' : 'no'), ackHas(c[1]) === c[2], helpAckHtml(c[1], ACKNOW).slice(-1400)); });
  check('ack 1063 the General acknowledgement with no venue_id still has its E and W lines and the team name', (function () { var h = helpAckHtml(ackT('venueplay', 'general', null), ACKNOW); return h.indexOf('mailto:support@venueplay.com.au') !== -1 && h.indexOf('https://venueplay.com.au') !== -1 && h.indexOf('The venueplay team') !== -1; })());
  check('ack 1063 a HAND reply to the same General ticket with no venue_id keeps the P line (Dean\'s own replies, unchanged)',
        helpSignatureHtml(ackT('venueplay', 'general', null), 'Dean', 'support@venueplay.com.au', false).indexOf(TEL) !== -1
        && helpSignatureHtml(ackT('venueplay', 'general', null), 'Dean', 'support@venueplay.com.au', false, false).indexOf(TEL) !== -1);
  /* Main 1181 (b), 7 Dec 2026 (reports/a8-mac-and-b3-7dec.md B7): the acknowledgement shows the number in its BODY as the one help
     line, so the auto signature carries NO P line on any ticket (it used to carry it on every ticket 1063 allowed: the number twice
     on venue support). The ack cases above still decide WHO is shown the number; this holds WHERE and HOW OFTEN. */
  check('ack 1181 the auto signature carries no P line on any ticket (the number is in the ack body, once)', CASES1063.every(function (c) {
          return helpSignatureHtml(c[1], '', 'x@y', false, false, true).indexOf(TEL) === -1 && helpSignatureHtml(c[1], '', 'x@y', false, false, true).indexOf(NUM) === -1; }),
        CASES1063.map(function (c) { return [c[0], helpSignatureHtml(c[1], '', 'x@y', false, false, true).indexOf(TEL) !== -1]; }));
  var ONE_LINE = 'Need a hand? Call us on ' + NUM + ', Monday to Friday, 9am to 5pm (Brisbane time).';
  function ackVis(h) { return String(h || '').replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/\s+/g, ' '); }
  ACKCASES.forEach(function (c) {
    var h = helpAckHtml(c[1], ACKNOW), v = ackVis(h), n = v.split(NUM).length - 1;
    check('ack 1181 ' + c[0] + ': ' + (c[2] ? 'the number ONCE, in the one help line, tappable once' : 'no number at all'),
      c[2] ? (n === 1 && v.indexOf(ONE_LINE) !== -1 && h.split('href="' + TEL + '"').length - 1 === 1 && v.indexOf('P ' + NUM) === -1) : n === 0, v.slice(-700));
  });

  print('SEND AND CLOSE');
  world();
  var c1 = await call(helpAdminReply, ADMIN, { id: U(101), body: 'All sorted. Cheers,', close: true });
  var n1 = notesOf(1001);
  check('"Send and close": the email goes, and the ticket is closed with the time it closed', c1.status === 200 && c1.body.status === 'closed' && sent.length === 1 && T(1001).status === 'closed' && !!T(1001).closed_at, [c1, T(1001)]);
  check('the history has the reply, then a line saying it was sent and closed, by who', n1.length === 2 && n1[0].kind === 'reply' && n1[1].kind === 'change' && /open to closed \(sent and closed\)/.test(n1[1].body) && n1[1].author === 'Dean', n1);
  var c2 = await call(helpAdminReply, ADMIN, { id: U(102), body: 'Thanks Jo. Cheers,' });
  check('a plain Send still leaves it waiting on them, not closed', c2.status === 200 && c2.body.status === 'waiting' && T(1002).status === 'waiting' && !T(1002).closed_at, c2);
  var c3 = await call(helpAdminReply, ADMIN, { id: U(103), body: 'Hi', close: 'yes' });
  check('only close: true closes ("yes" does not)', c3.status === 200 && T(1003).status === 'waiting', T(1003));

  print('THE VENUE\'S TV ADDRESS REACHES THE PAGE');
  world();
  var g = await call(helpAdminGet, ADMIN, { id: U(101) });
  check('opening a venue\'s ticket gives its name and its slug', g.status === 200 && g.body.venue_name === 'The Royal Hotel' && g.body.venue_slug === 'royal', g.body && { n: g.body.venue_name, s: g.body.venue_slug });
  var g2 = await call(helpAdminGet, ADMIN, { id: U(103) });
  check('a PartyPlay ticket has no venue: both empty', g2.status === 200 && g2.body.venue_name === '' && g2.body.venue_slug === '');
  URLS.length = 0;
  var li = await call(helpAdminList, ADMIN, { with_venues: true });
  check('the list\'s venue picker carries each venue\'s slug', li.status === 200 && li.body.all_venues && li.body.all_venues[0].slug === 'royal', li.body && li.body.all_venues);
  /* The rig's fake database hands back whole rows whatever select= asks for, so the line above
     cannot see a dropped column. This one reads what the Worker really asked PostgREST for. */
  var pick = URLS.filter(function (u) { return /\/rest\/v1\/vp_venues\?/.test(u) && /order=name\.asc/.test(u); });
  check('...because the Worker really asks the database for slug in the picker\'s select', pick.length > 0 && pick.every(function (u) { var m = decodeURIComponent(u).match(/select=([^&]*)/); return !!m && m[1].split(',').indexOf('slug') !== -1; }), pick);
  check('the list answers every status when none is asked for (the page counts each chip itself)', li.body.tickets.length === 3);

  /* INBOX 1064(2) (Dean, 3 Dec 2026): the "Tickets" tab did nothing while a ticket was open; only "Back to tickets" left it.
     The REAL vp-helpdesk-hq.js, started on a small fake HQ: every element keeps its class list and its click handlers. */
  print('THE TICKETS TAB GOES BACK TO THE LIST (INBOX 1064)');
  var TK = await (async function () {
    var made = [], byId = {}, on = {}, backs = 0, replaced = [], asks = [];
    function El(id) {
      var cls = {}, e = { id: id || '', style: {}, value: '', textContent: '', innerHTML: '', disabled: false, handlers: {}, parentNode: null,
        classList: { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
                     toggle: function (c, f) { var w = f === undefined ? !cls[c] : !!f; if (w) cls[c] = 1; else delete cls[c]; return w; } },
        addEventListener: function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); },
        fire: function (t, ev) { (e.handlers[t] || []).forEach(function (f) { f.call(e, ev || {}); }); },
        setAttribute: function () {}, getAttribute: function () { return null; }, querySelectorAll: function () { return []; }, querySelector: function () { return null; },
        appendChild: function (c) { c.parentNode = e; return c; }, insertBefore: function (c) { c.parentNode = e; return c; }, removeChild: function () {},
        getBoundingClientRect: function () { return { top: 0 }; }, focus: function () {}, click: function () {} };
      return e;
    }
    var NOT_YET = { hdTab: 1, paneHelpdesk: 1, showTestWrap: 1, hdAgain: 1, hdConfirm: 1 };
    var app = El('app'); app.style.display = 'block'; byId.app = app; byId.paneVenues = El('paneVenues'); byId.paneVenues.parentNode = El('main');
    byId.hdListWrap = El('hdListWrap'); byId.hdTicket = El('hdTicket'); byId.hdTicket.classList.add('hidden');
    var doc = { getElementById: function (i) {
        for (var k = 0; k < made.length; k++) if (made[k].id === i) return made[k];
        if (NOT_YET[i]) return null; return byId[i] || (byId[i] = El(i)); },
      createElement: function () { var e = El(''); made.push(e); return e; },
      querySelector: function () { return null; }, querySelectorAll: function () { return []; }, addEventListener: function () {}, hidden: false, body: El('body') };
    var TICKETS = { '1069': { id: 'T1069', ticket_no: 1069, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', subject: 'Re: How is venueplay going?', contact_name: 'Kim', contact_email: 'manager@hotelcecil.example', venue_id: 'V10' },
                    '1072': { id: 'T1072', ticket_no: 1072, brand: 'venueplay', category: 'general', status: 'open', priority: 'normal', venue_id: null, subject: 'Please delete my profile', contact_name: 'Alex', contact_email: 'alex@example.com' },
                    '1071': { id: 'T1071', ticket_no: 1071, brand: 'venueplay', category: 'patron_support', status: 'open', priority: 'normal', subject: 'Cannot join', contact_name: 'Max', contact_email: 'max@example.com' } };
    var W = { document: doc, navigator: {}, innerHeight: 800, pageYOffset: 0, scrollTo: function () {},
      location: { hash: '#helpdesk', pathname: '/app/hq.html', search: '' },
      addEventListener: function (t, f) { (on[t] = on[t] || []).push(f); },
      history: { state: null,
        pushState: function (st, t, u) { W.history.state = st; W.location.hash = u; },
        replaceState: function (st, t, u) { W.history.state = st; W.location.hash = String(u).replace(/^[^#]*/, ''); replaced.push(W.location.hash); },
        back: function () { backs++; W.history.state = null; W.location.hash = '#helpdesk'; (on.popstate || []).forEach(function (f) { f({}); }); } },
      fetch: function (url, o) { var path = String(url).replace(/^.*(\/admin\/)/, '$1'), b = JSON.parse((o && o.body) || '{}'); asks.push(path);
        var j = path === '/admin/help/get' ? { ticket: TICKETS[String(b.ticket_no || '').trim()] || TICKETS[String(b.id).replace('T', '')], notes: [] } : { error: 'stand-in' };
        return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve(j); } }); } };
    (new Function('window', 'setTimeout', 'setInterval', readFile('venueplay/app/vp-helpdesk-hq.js')))(W, function () {}, function () {});
    async function settle() { for (var q = 0; q < 12; q++) await null; }
    var secs = doc.getElementById('hdSecs'), rows = doc.getElementById('hdRows'), list = doc.getElementById('hdListWrap'), box = doc.getElementById('hdTicket');
    function tab(name) { secs.fire('click', { target: { closest: function () { return { getAttribute: function () { return name; } }; } } }); }
    function openFromList(no) { rows.fire('click', { target: { closest: function () { return { getAttribute: function () { return TICKETS[no].id; } }; } } }); }
    var out = {};
    out.started = (secs.handlers.click || []).length === 1 && (rows.handlers.click || []).length === 1;
    openFromList('1069'); await settle();
    out.openList = [list.classList.contains('hidden'), box.classList.contains('hidden'), W.location.hash];
    out.cecilHint = box.innerHTML;
    var b0 = backs; tab('tickets'); await settle();
    out.afterTab = [list.classList.contains('hidden'), box.classList.contains('hidden'), box.innerHTML, W.location.hash, backs - b0];
    var b1 = backs, r1 = replaced.length; tab('tickets'); await settle();
    out.noOpen = [list.classList.contains('hidden'), backs - b1, replaced.length - r1];
    W.location.hash = '#help-1071'; (on.hashchange || []).forEach(function (f) { f(); }); await settle();
    out.openHash = [list.classList.contains('hidden'), box.classList.contains('hidden'), box.innerHTML];
    tab('replies'); await settle();
    out.otherTab = [list.classList.contains('hidden'), box.innerHTML.length > 0];
    var b2 = backs; tab('tickets'); await settle();
    out.hashTab = [list.classList.contains('hidden'), box.classList.contains('hidden'), W.location.hash, backs - b2];
    W.location.hash = '#help-1072'; (on.hashchange || []).forEach(function (f) { f(); }); await settle();
    out.unknownHint = box.innerHTML;
    return out;
  })().catch(function (e) { return { threw: String(e && e.stack || e) }; });
  check('1064 the help desk started on the fake HQ (its section tabs and ticket rows listen)', TK.started === true, TK);
  check('1064 a ticket opened from the list hides the list and puts #help-1069 in the address bar', TK.openList && TK.openList.join() === 'true,false,#help-1069', TK.openList);
  check('1063 in HQ, Hotel Cecil\'s General ticket says nothing about the phone line being left out', !!TK.cecilHint && TK.cecilHint.indexOf('Goes to manager@hotelcecil.example') !== -1 && TK.cecilHint.indexOf('cannot go in it') === -1 && TK.cecilHint.indexOf('player ticket') === -1);
  check('1064 "Tickets" while that ticket is open: back to the list, the ticket cleared, the address #helpdesk, by one history Back',
        TK.afterTab && TK.afterTab[0] === false && TK.afterTab[1] === true && TK.afterTab[2] === '' && TK.afterTab[3] === '#helpdesk' && TK.afterTab[4] === 1, TK.afterTab);
  check('1064 "Tickets" with no ticket open changes nothing (no Back, no address change)', TK.noOpen && TK.noOpen.join() === 'false,0,0', TK.noOpen);
  check('kind 1063 in HQ, a General ticket with no venue tells Dean to change Kind to Player support if a player sent it',
        !!TK.unknownHint && TK.unknownHint.indexOf('Goes to alex@example.com') !== -1 && TK.unknownHint.indexOf('If a player sent it, change Kind to Player support under Ticket details and save') !== -1, TK.unknownHint && TK.unknownHint.slice(0, 300));
  check('kind 1063 in HQ, Hotel Cecil (General, venue matched) has no Kind hint', !!TK.cecilHint && TK.cecilHint.indexOf('If a player sent it') === -1);
  check('1063 in HQ, a Player support ticket says why the line is left out and how to move a venue', TK.openHash && TK.openHash[0] === true && TK.openHash[2].indexOf('This is a Player support ticket, so the support phone line cannot go in it. If a venue sent it, change Kind to Venue support') !== -1, TK.openHash && TK.openHash.slice(0, 2));
  check('1064 another section tab (Saved replies) leaves the open ticket as it was', TK.otherTab && TK.otherTab.join() === 'true,true', TK.otherTab);
  check('1064 a ticket opened from its link (no history entry of its own): "Tickets" goes to the list and the address becomes #helpdesk, with no Back',
        TK.hashTab && TK.hashTab.join() === 'false,true,#helpdesk,0', TK.hashTab);

  print(fails ? (ran - fails) + ' of ' + ran + ' checks passed' : 'ALL ' + ran + ' CHECKS PASSED');
})();
