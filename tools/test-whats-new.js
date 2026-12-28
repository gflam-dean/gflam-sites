/* WHAT'S NEW, BY GAME: THE POP-UP, THE ACCOUNT LIST AND THE HQ EDITOR (Jobs rows 286 + 343; Dean, INBOX 137, 177, 180).
   RUN, not word-searched. The REAL billing Worker (tools/rig-billing-worker.js: fake PostgREST) answers the REAL page
   scripts venueplay/app/vp-whatsnew.js (console pop-up, account list) and venueplay/app/vp-whatsnew-hq.js (HQ editor),
   wired to each other on small fake pages, with the REAL builders' list (vwnCatalogue, kept in the Worker, never public):
     1. POST /admin/whats-new: who may call it (no login 401, a venue host 403, any HQ role reads, only owner and accounts
        change); the house rules on Dean's words (no long dashes, never Gflam, lowercase venueplay, never roster or
        "the ACT", no links, short); save, approve, a save after approval keeps the moment, take back; an audit row each;
        before migration 255 it says so and writes nothing
     2. POST /account/whats-new: off by default (WHATS_NEW not 'on': nothing, even with approved rows); on: only approved
        items; no login 401; a login with no venue 403; the table missing or down reads as off; it only reads
     3. the pop-up rules: console only, never HQ View as, never mid-game (asked again just before it paints), never to a
        venue already using it (and left out when we cannot tell), once per item per login (the login's record and this
        device's), at most one pop-up a week, only items approved after the login was made, nothing at all while off
     4. the account list: hidden while off or empty; on, every approved item by game in the house order
     5. the console: index.html loads the script, the games menu asks, whatsNewMidGame (lifted from the page and run) says
        busy for a game, a night on this device or another console window; the TV, phones and game consoles never load it
     6. the HQ editor: the builders' list with Dean's words over it, by game; Approve and Take back through the real route;
        a staff login sees the buttons greyed; the off switch and a missing migration are said at the top
     7. hq.html and the menu: script, pane, tab, goPane, Support section
     8. the builders' list and migration 255 keep the rules (no raffle "more than one" item, Dean 177.1; RLS on, service
        role only, the same five games everywhere)
   Run from the repo root:  jsc tools/test-whats-new.js */
load('tools/rig-billing-worker.js');
var CAT = { items: vwnCatalogue() };
var CAT_TXT = JSON.stringify(CAT);
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function section(t) { print(''); print(t); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

var IDX = readFile('venueplay/app/index.html');
var ACC = readFile('venueplay/app/billing.html');
var HQ = readFile('venueplay/app/hq.html');
var MENU = readFile('venueplay/app/vp-hq-menu.js');
var SQL = readFile('venueplay-backend/supabase/venueplay-255-whats-new.sql');
var WSRC = readFile('venueplay/app/vp-whatsnew.js');
var HQSRC = readFile('venueplay/app/vp-whatsnew-hq.js');

/* ---- the database's writes are watched; the table can be made missing (404) or down (503) ---- */
var WRITES = [], TABLE = 'there';
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var m = (opts || {}).method || 'GET', u = String(url);
  if (u.indexOf('/rest/v1/vp_whats_new') >= 0) {
    if (TABLE === 'missing') return Promise.resolve(resp(404, { code: '42P01', message: 'relation "public.vp_whats_new" does not exist' }));
    if (TABLE === 'down') return Promise.resolve(resp(503, 'down'));
  }
  if (m !== 'GET' && u.indexOf('/rest/v1/') >= 0) WRITES.push(m + ' ' + u.split('?')[0].split('/rest/v1/')[1]);
  return _f(url, opts);
};

/* ---- the logins: hq (owner), acc (accounts), staff (HQ staff), host (a venue's host), nobody (no venue) ---- */
var VENUE = '00000000-0000-4000-8000-0000000000a1';
tbl('vp_platform_admins').push({ auth_user_id: 'u-hq', role: 'owner', label: 'Dean' }, { auth_user_id: 'u-acc', role: 'accounts', label: 'Sam' },
                               { auth_user_id: 'u-staff', role: 'staff', label: 'Pat' });
tbl('vp_venue_staff').push({ auth_user_id: 'u-host', venue_id: VENUE, role: 'host' }, { auth_user_id: 'u-own', venue_id: VENUE, role: 'owner' });
vpaVerifyJWT = async function (tok) { return { hq: { sub: 'u-hq' }, acc: { sub: 'u-acc' }, staff: { sub: 'u-staff' }, host: { sub: 'u-host' }, own: { sub: 'u-own' }, nobody: { sub: 'u-nobody' } }[tok] || null; };
function REQA(body, tok) { return { text: function () { return Promise.resolve(JSON.stringify(body || {})); }, headers: { get: function (h) { return /^authorization$/i.test(h) && tok ? 'Bearer ' + tok : ''; } } }; }
function admin(body, tok) { return vpaHandleWhatsNew(REQA(body, tok === undefined ? 'hq' : tok), ENV, J); }
function account(tok) { return vpbWhatsNew(REQA({}, tok), ENV, J); }
function rows() { return tbl('vp_whats_new'); }
function audits(action) { return tbl('vp_admin_audit').filter(function (a) { return a.action === action; }); }
var ITEM = { id: 'trivia-double-points', game: 'trivia', title: 'Double points to finish', body: 'The last questions score double.', shipped: '2026-09-28' };
function withWords(o) { var x = clone(ITEM); for (var k in o) x[k] = o[k]; return x; }

/* ---- a fake page, small enough to trust ---- */
function mkDoc() {
  var byId = {};
  function node(tag) {
    var n = { tagName: String(tag).toUpperCase(), style: {}, children: [], attrs: {}, _text: '', parentNode: null, listeners: {}, className: '', value: '', disabled: false, hidden: false,
      appendChild: function (c) { c.parentNode = n; n.children.push(c); return c; },
      removeChild: function (c) { n.children = n.children.filter(function (x) { return x !== c; }); c.parentNode = null; },
      setAttribute: function (k, v) { n.attrs[k] = String(v); if (k === 'id') n.id = String(v); }, getAttribute: function (k) { return k in n.attrs ? n.attrs[k] : null; },
      addEventListener: function (t, f) { (n.listeners[t] = n.listeners[t] || []).push(f); },
      focus: function () {}, get firstChild() { return n.children[0] || null; } };
    Object.defineProperty(n, 'textContent', { get: function () { return n._text + n.children.map(function (c) { return c.textContent; }).join(' '); }, set: function (v) { n._text = String(v); n.children = []; } });
    Object.defineProperty(n, 'id', { get: function () { return n._id || ''; }, set: function (v) { n._id = v; byId[v] = n; } });
    return n;
  }
  var d = { body: node('body'), createElement: node, getElementById: function (id) { var e = byId[id]; return (e && attached(e)) ? e : null; },
            addEventListener: function () {}, removeEventListener: function () {} };
  function attached(e) { while (e) { if (e === d.body) return true; e = e.parentNode; } return false; }
  return d;
}
function all(n, out) { out = out || []; out.push(n); (n.children || []).forEach(function (c) { all(c, out); }); return out; }
function tap(b) { (b.listeners.click || []).forEach(function (f) { f({ preventDefault: function () {} }); }); }
function mkStore(init) { var m = {}; for (var k in (init || {})) m[k] = init[k]; return { m: m, getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); } }; }

/* The page's fetch: /account/whats-new is answered by the REAL Worker route. Nothing else is there to fetch. */
var PAGE_CALLS = [];
function pageFetch(url, opts) {
  PAGE_CALLS.push(String(url));
  if (/\/account\/whats-new$/.test(url)) {
    var tok = String(((opts || {}).headers || {}).Authorization || '').replace(/^Bearer /, '');
    return account(tok).then(function (r) { return { ok: r.status === 200, json: function () { return Promise.resolve(r.body); } }; });
  }
  return Promise.resolve({ ok: false, json: function () { return Promise.resolve(null); } });
}
function mkClient(tok, screenRow) {
  var c = { updates: [], reads: 0,
    auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: tok } } }); },
            updateUser: function (u) { c.updates.push(u); return Promise.resolve({ data: {}, error: null }); } },
    from: function () { c.reads++; return { select: function () { return { eq: function () { return { maybeSingle: function () {
      return Promise.resolve(screenRow === 'fail' ? { data: null, error: { message: 'down' } } : { data: screenRow || null, error: null }); } }; } }; } }; } };
  return c;
}

var win = { document: mkDoc() };
(new Function('window', WSRC))(win);
var W = win.VPWhatsNew;

(async function () {
  try {
    section('1. POST /admin/whats-new: who, the house rules, save / approve / take back');
    var r = await admin({ action: 'list' }, '');
    check('no login: 401', r.status === 401, r.status);
    r = await admin({ action: 'list' }, 'host');
    check('a venue host is not an HQ login: 403', r.status === 403, r.status);
    r = await admin({ action: 'list' }, 'staff');
    check('an HQ staff login reads the list, told it cannot edit', r.status === 200 && r.body.can_edit === false && Array.isArray(r.body.rows), r.body);
    r = await admin({ action: 'list' });
    check('the owner reads it, can edit, and is told venues see nothing yet (WHATS_NEW off)', r.status === 200 && r.body.can_edit === true && r.body.venues_see === false, r.body);
    WRITES.length = 0;
    r = await admin(withWords({ action: 'approve' }), 'staff');
    check('an HQ staff login cannot approve: 403, nothing written', r.status === 403 && WRITES.length === 0 && rows().length === 0, [r.status, WRITES]);
    var bad = [
      ['a long dash', { title: 'Double points \u2014 to finish' }], ['an en dash', { body: 'Score 1 \u2013 2' }], ['Gflam', { body: 'From the Gflam team' }],
      ['VenuePlay in capitals', { title: 'New in VenuePlay' }], ['roster', { body: 'Import your roster' }], ['"the ACT"', { body: 'Now in the ACT' }],
      ['a link', { body: 'See https://example.com' }], ['a .dev address', { body: 'at venueplay.pages.dev' }], ['no heading', { title: '   ' }],
      ['a heading over 80', { title: new Array(82).join('x') }], ['words over 400', { body: new Array(402).join('x') }],
      ['a game that is not one of the five', { game: 'poker' }], ['a bad item name', { id: 'Bad Name!' }]];
    var refusals = [];
    for (var i = 0; i < bad.length; i++) {
      WRITES.length = 0;
      r = await admin(withWords(Object.assign({ action: 'save' }, bad[i][1])));
      check('refused with ' + bad[i][0] + ': 400 and nothing written', r.status === 400 && !!r.body.error && WRITES.length === 0, [r.status, r.body.error, WRITES]);
      refusals.push(String(r.body.error || ''));
    }
    // The refusals are words HQ reads, so they keep the same house rules they enforce (release-check "never roster in copy",
    // "never the ACT", "no em dashes"; 5o, 7 Dec 2026: the first wording quoted both banned words back).
    var rude = refusals.filter(function (e) { return /\broster\b/i.test(e) || /\bthe ACT\b/.test(e) || /[\u2014\u2013]/.test(e); });
    check('every refusal keeps the house rules itself (no roster, no "the ACT", no long dash), and the roster one says "your members list"',
      refusals.length === bad.length && rude.length === 0 && refusals.some(function (e) { return e.indexOf('your members list') >= 0; }), rude);
    r = await admin(withWords({ action: 'save', title: 'Double points <b>to</b> finish' }));
    check('a tag in the words is not kept as a tag', r.status === 200 && rows()[0].title.indexOf('<') < 0, rows()[0] && rows()[0].title);
    rows().length = 0; tbl('vp_admin_audit').length = 0;
    r = await admin(withWords({ action: 'save', title: 'all in venueplay now' }), 'acc');
    check('accounts saves words: kept, NOT approved, saved by Sam', r.status === 200 && rows().length === 1 && rows()[0].approved_at == null && rows()[0].updated_by === 'Sam', rows());
    check('the save is audited', audits('whats_new_saved').length === 1 && audits('whats_new_saved')[0].target === 'whats-new:trivia-double-points');
    r = await admin(withWords({ action: 'approve' }));
    var at1 = rows()[0].approved_at;
    check('approve: approved now, by Dean, with the words sent', r.status === 200 && !!at1 && rows()[0].approved_by === 'Dean' && rows()[0].title === ITEM.title, rows()[0]);
    check('one row still (approve updates, never a second row)', rows().length === 1);
    check('the approval is audited', audits('whats_new_approved').length === 1);
    rows()[0].approved_at = '2026-12-01T00:00:00.000Z'; at1 = rows()[0].approved_at;
    r = await admin(withWords({ action: 'save', body: 'Fixed a typo.' }), 'acc');
    check('a save after approval keeps it approved, at the same moment (a typo fix never pops it up again)', r.status === 200 && rows()[0].approved_at === at1 && rows()[0].body === 'Fixed a typo.' && r.body.row.approved_at === at1, rows()[0]);
    r = await admin(withWords({ action: 'approve' }), 'acc');
    check('approving again keeps the first moment and who approved it', rows()[0].approved_at === at1 && rows()[0].approved_by === 'Dean', rows()[0]);
    r = await admin(withWords({ action: 'withdraw' }));
    check('take back: no longer approved', r.status === 200 && rows()[0].approved_at === null && rows()[0].approved_by === null, rows()[0]);
    check('the take back is audited', audits('whats_new_withdrawn').length === 1);
    r = await admin(withWords({ action: 'withdraw', id: 'never-saved' }));
    check('taking back an item never saved: 404', r.status === 404, r.status);
    r = await admin(withWords({ action: 'shout' }));
    check('an unknown action: 400', r.status === 400, r.status);
    TABLE = 'missing'; WRITES.length = 0;
    r = await admin({ action: 'list' });
    check('before migration 255: the list says so (missing, a note naming 255)', r.status === 200 && r.body.missing === true && /255/.test(r.body.note), r.body);
    r = await admin(withWords({ action: 'approve' }));
    check('before migration 255: approve answers 409 naming 255 and writes nothing', r.status === 409 && /255/.test(r.body.error) && WRITES.length === 0, [r.status, r.body, WRITES]);
    TABLE = 'down';
    r = await admin({ action: 'list' });
    check('the database down: 503, never an empty list that looks real', r.status === 503, r.status);
    TABLE = 'there';

    section('2. POST /account/whats-new: off by default, approved items only, read only');
    rows().length = 0;
    rows().push({ id: 'trivia-double-points', game: 'trivia', title: 'Double points to finish', body: 'Words.', shipped: '2026-09-28', approved_at: '2026-12-02T00:00:00.000Z', approved_by: 'Dean' },
                { id: 'bingo-draft', game: 'bingo', title: 'A draft', body: '', shipped: null, approved_at: null });
    delete ENV.WHATS_NEW;
    r = await account('host');
    check('WHATS_NEW not set: on false and NO items, though one is approved', r.status === 200 && r.body.on === false && r.body.items.length === 0, r.body);
    ENV.WHATS_NEW = 'yes';
    r = await account('host');
    check('WHATS_NEW anything but exactly "on": still off', r.body.on === false && r.body.items.length === 0, r.body);
    ENV.WHATS_NEW = 'on';
    WRITES.length = 0;
    r = await account('host');
    check('on: a host gets the approved item only', r.status === 200 && r.body.on === true && r.body.items.length === 1 && r.body.items[0].id === 'trivia-double-points', r.body);
    check('it only reads (no write of any kind)', WRITES.length === 0, WRITES);
    check('it hands out no one\'s name (no approved_by or updated_by)', JSON.stringify(r.body).indexOf('Dean') < 0, r.body);
    check('it carries the builders\' used_if with the approved item, so the console can tell who already uses it', !!r.body.items[0].used_if && r.body.items[0].used_if[0].key === 'double_points', r.body.items[0]);
    check('the venue gets Dean\'s words, never the builders\' draft words', JSON.stringify(r.body).indexOf(CAT.items[0].body) < 0 && r.body.items[0].body === 'Words.', r.body);
    rows()[0].approved_at = null;
    r = await account('host');
    check('a DRAFT (saved, not approved) never reaches the venue route: no item, none of its words', r.body.items.length === 0 && JSON.stringify(r.body).indexOf('Double points to finish') < 0 && JSON.stringify(r.body).indexOf(CAT.items[0].body) < 0, r.body);
    rows()[0].approved_at = '2026-12-02T00:00:00.000Z';
    r = await account('');
    check('no login: 401', r.status === 401, r.status);
    r = await account('nobody');
    check('a login with no venue: 403', r.status === 403, r.status);
    TABLE = 'missing'; r = await account('host');
    check('before migration 255: reads as off, never an error on the console', r.status === 200 && r.body.on === false, r.body);
    TABLE = 'down'; r = await account('host');
    check('the database down: reads as off', r.status === 200 && r.body.on === false, r.body);
    TABLE = 'there';

    section('3. the pop-up rules (vp-whatsnew.js against the real route)');
    var NOW = Date.UTC(2026, 11, 7, 2, 0, 0);
    var OLD_LOGIN = '2026-10-01T00:00:00Z';
    function ctxFor(role, extra) {
      var c = { role: role, currentVenueId: VENUE, settings: { game_prefs: {} }, user: { id: 'u-' + role, created_at: OLD_LOGIN, user_metadata: {} } };
      for (var k in (extra || {})) c[k] = extra[k];
      return c;
    }
    async function run(o) {
      W._reset(); PAGE_CALLS.length = 0;
      var d = mkDoc(), store = o.store || mkStore(), client = o.client || mkClient(o.tok || 'host');
      var shown = await W.maybeShow({ ctx: o.ctx || ctxFor('host'), client: client, surface: o.surface || 'console', midGame: o.midGame || function () { return false; },
                                      doc: d, store: store, now: o.now || NOW, fetch: pageFetch });
      var pop = d.getElementById('vpWhatsNew');
      return { shown: shown, doc: d, store: store, client: client, pop: pop, text: pop ? pop.textContent : '' };
    }
    r = await run({});
    check('on, approved, not used, never seen: the host gets the pop-up', r.shown === true && !!r.pop, r.shown);
    check('it names the game and the words Dean approved', /Trivia/.test(r.text) && /Double points to finish/.test(r.text) && /What's new in venueplay/.test(r.text), r.text);
    check('the draft (not approved) is not in it', r.text.indexOf('A draft') < 0);
    check('it is marked seen on the login (user_metadata.vp_whats_new: ids and when)', r.client.updates.length === 1 && r.client.updates[0].data.vp_whats_new.ids[0] === 'trivia-double-points' && r.client.updates[0].data.vp_whats_new.last === new Date(NOW).toISOString(), r.client.updates);
    check('and on this device', /trivia-double-points/.test(r.store.getItem('vpWhatsNew:u-host') || ''), r.store.m);
    check('a host gets no See everything link (the account list is the owner\'s page)', !r.doc.getElementById('vpWhatsNewAll'));
    tap(r.doc.getElementById('vpWhatsNewOk'));
    check('Got it closes it', !r.doc.getElementById('vpWhatsNew'));
    var seenStore = r.store;
    r = await run({ store: seenStore, now: NOW + 8 * 86400000 });
    check('the same item never shows twice on this device, even a week later', r.shown === false && !r.pop);
    var meta = { vp_whats_new: { ids: ['trivia-double-points'], last: '2026-11-01T00:00:00Z' } };
    r = await run({ ctx: ctxFor('host', { user: { id: 'u-host', created_at: OLD_LOGIN, user_metadata: meta } }) });
    check('nor on a second device (the login\'s own record)', r.shown === false);
    r = await run({ ctx: ctxFor('owner') });
    check('an owner gets it, with See everything new to the account list', r.shown === true && !!r.doc.getElementById('vpWhatsNewAll') && /billing\.html#settings/.test(r.doc.getElementById('vpWhatsNewAll').href));
    r = await run({ ctx: ctxFor('admin') });
    check('HQ View as (role admin) never gets it, and asks nothing', r.shown === false && PAGE_CALLS.length === 0, PAGE_CALLS);
    r = await run({ surface: 'tv' });
    check('anywhere but the console: never', r.shown === false && PAGE_CALLS.length === 0);
    r = await run({ midGame: function () { return true; } });
    check('mid-game: never, and nothing is read', r.shown === false && PAGE_CALLS.length === 0 && r.client.updates.length === 0);
    var calls = 0;
    r = await run({ midGame: function () { calls++; return calls > 1; } });
    check('a game that opens while the list is read: not shown, not marked seen', r.shown === false && !r.pop && r.client.updates.length === 0 && calls >= 2, [r.shown, calls]);
    r = await run({ midGame: function () { throw new Error('x'); } });
    check('cannot tell whether a game is on: treated as mid-game', r.shown === false);
    r = await run({ ctx: ctxFor('host', { settings: { game_prefs: { trivia: { double_points: true } } } }) });
    check('a venue already using it (game_prefs) is never told about it', r.shown === false && r.client.updates.length === 0);
    r = await run({ ctx: ctxFor('host', { settings: { trivia_double_points: true } }) });
    check('nor when an older saved column says it is on', r.shown === false);
    r = await run({ ctx: ctxFor('host', { settings: null }) });
    check('cannot tell (the venue settings did not load): left out', r.shown === false);
    var weekMeta = { vp_whats_new: { ids: ['something-else'], last: new Date(NOW - 3 * 86400000).toISOString() } };
    r = await run({ ctx: ctxFor('host', { user: { id: 'u-host', created_at: OLD_LOGIN, user_metadata: weekMeta } }) });
    check('a pop-up 3 days ago: this one waits (one a week per login)', r.shown === false && PAGE_CALLS.length === 0);
    weekMeta.vp_whats_new.last = new Date(NOW - 8 * 86400000).toISOString();
    r = await run({ ctx: ctxFor('host', { user: { id: 'u-host', created_at: OLD_LOGIN, user_metadata: weekMeta } }) });
    check('8 days after the last one: it shows', r.shown === true);
    var wkStore = mkStore({ 'vpWhatsNew:u-host': JSON.stringify({ ids: [], last: new Date(NOW - 86400000).toISOString() }) });
    r = await run({ store: wkStore });
    check('the week also counts from this device\'s record', r.shown === false);
    r = await run({ ctx: ctxFor('host', { user: { id: 'u-host', created_at: '2026-12-05T00:00:00Z', user_metadata: {} } }) });
    check('a login made after the item was approved is not handed the history', r.shown === false);
    check('the pages fetched nothing but the venue route (no public file of drafts to read)', PAGE_CALLS.every(function (u) { return /\/account\/whats-new$/.test(u); }), PAGE_CALLS);
    ENV.WHATS_NEW = 'off';
    r = await run({});
    check('WHATS_NEW off: no pop-up, nothing marked, the builders\' list not even fetched', r.shown === false && r.client.updates.length === 0 && PAGE_CALLS.filter(function (u) { return /whats-new\.json/.test(u); }).length === 0, PAGE_CALLS);
    ENV.WHATS_NEW = 'on';
    W._reset();
    var d2 = mkDoc(), c2 = mkClient('host');
    await W.maybeShow({ ctx: ctxFor('host'), client: c2, surface: 'console', midGame: function () { return false; }, doc: d2, store: mkStore(), now: NOW, fetch: pageFetch });
    var again = await W.maybeShow({ ctx: ctxFor('host'), client: c2, surface: 'console', midGame: function () { return false; }, doc: mkDoc(), store: mkStore(), now: NOW, fetch: pageFetch });
    check('asked once per page load (going back to the games menu does not ask again)', again === false);
    rows().push({ id: 'raffle-new-look', game: 'raffle', title: 'A new raffle look', body: '', approved_at: '2026-12-03T00:00:00.000Z' },
                { id: 'musical-thing', game: 'musical', title: 'A musical bingo thing', body: '', approved_at: '2026-12-04T00:00:00.000Z' });
    r = await run({});
    check('approved items no longer in the builders\' list are left out of the pop-up (nothing can say a venue already uses them)', r.shown === true && /Double points to finish/.test(r.text) && r.text.indexOf('A new raffle look') < 0 && r.text.indexOf('A musical bingo thing') < 0, r.text);
    var grp = W.byGame([{ id: 'r', game: 'raffle', title: 'R', approved_at: '2026-12-03T00:00:00Z' }, { id: 'm', game: 'musical', title: 'M', approved_at: '2026-12-04T00:00:00Z' }, { id: 't', game: 'trivia', title: 'T', approved_at: '2026-12-02T00:00:00Z' }]);
    check('several new items group trivia, musical bingo, then raffles', grp.map(function (g) { return g.name; }).join(',') === 'Trivia,Musical bingo,Raffles', grp.map(function (g) { return g.name; }));
    var listUsed = W.popupItems([{ id: 'x', game: 'raffle', title: 't', approved_at: '2026-12-01T00:00:00Z', used_if: { kind: 'list', column: 'raffles', min: 2 } }], { ids: {} },
                               { settings: {}, screen: { raffles: [1, 2] }, device: function () { return null; } }, OLD_LOGIN);
    check('used_if list: a venue with two raffles is left out', listUsed.length === 0);
    var dev = W.popupItems([{ id: 'x', game: 'trivia', title: 't', approved_at: '2026-12-01T00:00:00Z', used_if: { kind: 'device', key: 'k:{venue}', equals: 'all' } }], { ids: {} },
                           { venueId: VENUE, settings: {}, device: function (k) { return k === 'k:' + VENUE ? 'all' : null; } }, OLD_LOGIN);
    check('used_if device: this device says it is on, left out', dev.length === 0);
    rows().length = 1;

    section('4. the account list (Game settings)');
    function acct(tok) { var d = mkDoc(), card = d.createElement('div'), box = d.createElement('div'); d.body.appendChild(card); card.appendChild(box); card.hidden = false;
      return W.paintAccount({ client: mkClient(tok || 'own'), doc: d, card: card, box: box, fetch: pageFetch }).then(function (n) { return { n: n, card: card, box: box }; }); }
    ENV.WHATS_NEW = 'off';
    var a = await acct();
    check('off: the card stays hidden', a.card.hidden === true && a.n === 0);
    ENV.WHATS_NEW = 'on';
    rows().push({ id: 'members-x', game: 'members', title: 'Members thing', body: 'b', approved_at: '2026-12-03T00:00:00.000Z' },
                { id: 'bingo-x', game: 'bingo', title: 'Bingo thing', body: 'b', approved_at: '2026-12-03T00:00:00.000Z' });
    a = await acct();
    check('on: shown, every approved item by game in the house order', a.card.hidden === false && a.n === 3 && /Trivia[\s\S]*Bingo[\s\S]*Members draws/.test(a.box.textContent), a.box.textContent);
    check('each with the day Dean approved it', /Added 2 Dec 2026/.test(a.box.textContent), a.box.textContent);
    check('the draft is not on the list', a.box.textContent.indexOf('A draft') < 0);
    rows().push({ id: 'trivia-early', game: 'trivia', title: 'Early approval', body: 'line one\nline two', approved_at: '2026-12-01T22:30:00.000Z' });
    a = await acct();
    check('a 8:30am Brisbane approval is dated that day in Brisbane (2 Dec), not the UTC day before', /Early approval[\s\S]*?Added 2 Dec 2026/.test(a.box.textContent) && !/Added 1 Dec 2026/.test(a.box.textContent), a.box.textContent);
    rows().pop();

    rows().length = 0;
    a = await acct();
    check('on but nothing approved: hidden', a.card.hidden === true);
    check('billing.html: the card starts hidden, loads the script and paints on Game settings',
          /<div class="scard" id="whatsNewCard"[^>]*hidden>/.test(ACC) && ACC.indexOf('<script src="/app/vp-whatsnew.js"></script>') >= 0 &&
          /VPWhatsNew\.paintAccount\(\{ client:VP\.getClient\(\), card:\$\("whatsNewCard"\), box:\$\("whatsNewList"\) \}\)/.test(ACC));

    section('5. the console');
    check('index.html loads the script', IDX.indexOf('<script src="/app/vp-whatsnew.js"></script>') >= 0);
    var sg = /function showGameSelect\(\)\{[\s\S]*?\n  \}\n/.exec(IDX);
    check('the games menu asks (showGameSelect calls whatsNewMaybe)', !!sg && /\n    whatsNewMaybe\(\);\n  \}\n$/.test(sg[0]));
    check('it asks for the console, with the page\'s own mid-game test', /VPWhatsNew\.maybeShow\(\{ ctx:__ctx, client:VP\.getClient\(\), surface:"console", midGame:whatsNewMidGame \}\)/.test(IDX));
    var mg = /function whatsNewMidGame\(\)\{[\s\S]*?\n  \}\n/.exec(IDX);
    check('index.html has whatsNewMidGame', !!mg);
    if (mg) {
      var st = { cg: '', open: false, night: null, ids: {} };
      var fn = (new Function('st', 'var document={getElementById:function(i){return st.ids[i]?{}:null;}};' +
        'function gameOpenHere(){return st.open;} function liveNightElsewhere(){return st.night;}' +
        'var currentGame; return function(){ currentGame=st.cg; return (' + mg[0].replace(/^function whatsNewMidGame/, 'function') + ')(); };'))(st);
      check('whatsNewMidGame: the games menu with nothing on is free', fn() === false);
      st.cg = 'bingo'; check('a game picked here is busy', fn() === true); st.cg = '';
      st.open = true; check('a game open here is busy', fn() === true); st.open = false;
      st.night = 'trivia night'; check('a night live on this device is busy', fn() === true); st.night = null;
      ['vpAboutYou', 'vpAboutEmail', 'vpFirstRun', 'vpUpdatesOptin', 'vpAsk'].forEach(function (id) { st.ids = {}; st.ids[id] = 1; check('another console window up (' + id + ') is busy', fn() === true); });
      st.ids = {};
    }
    var screens = ['venueplay/tv.html', 'venueplay/play.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/trivia/play.html',
                   'venueplay/app/musical/screen.html', 'venueplay/app/musical/play.html', 'venueplay/app/raffle/screen.html', 'venueplay/app/members/screen.html',
                   'venueplay/app/topanswers/screen.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/raffle/host.html', 'venueplay/app/members/host.html'];
    var loads = screens.filter(function (p) { var t = ''; try { t = readFile(p); } catch (e) {} return t.indexOf('vp-whatsnew') >= 0; });
    check('the TV, the phones and the in-game consoles never load it', loads.length === 0, loads);

    section('6. the HQ editor (vp-whatsnew-hq.js against the real route)');
    var HQ_CALLS = [];
    function hqPost(tok) { return function (path, body) { HQ_CALLS.push(body.action); return admin(body, tok).then(function (x) { return x.body; }); }; }
    function hqFetch(url) { return pageFetch(url); }
    async function hqOpen(tok) {
      var hw = { document: mkDoc() }; (new Function('window', HQSRC))(hw);
      var d = hw.document, pane = d.createElement('div'); pane.setAttribute('id', 'paneWhatsnew'); d.body.appendChild(pane);
      hw.VPWhatsNewHQ.init({ post: hqPost(tok), fetch: hqFetch, doc: d });
      await hw.VPWhatsNewHQ.open();
      return { H: hw.VPWhatsNewHQ, d: d, cards: function () { return all(d.body).filter(function (n) { return n.getAttribute('data-wn'); }); } };
    }
    function btn(card, act) { return all(card).filter(function (n) { return n.getAttribute('data-wnact') === act; })[0]; }
    function field(card, f) { return all(card).filter(function (n) { return n.getAttribute('data-wnf') === f; })[0]; }
    ENV.WHATS_NEW = 'off'; HQ_CALLS.length = 0;
    var h = await hqOpen('hq');
    var cs = h.cards();
    // the HQ list holds several items (drafts first, newest first in each game): the card under test is found by its id
    function dpCard(l) { return l.filter(function (c) { return c.getAttribute('data-wn') === ITEM.id; })[0]; }
    var c0 = dpCard(cs);
    var CAT_DP = CAT.items.filter(function (x) { return x.id === ITEM.id; })[0];   // the builders' draft the card opens with
    check('every item in the builders\' list is a card, with the draft words', cs.length === CAT.items.length && cs.every(function (c) { var it = CAT.items.filter(function (x) { return x.id === c.getAttribute('data-wn'); })[0]; return !!it && field(c, 'title').value === it.title; }), cs.length);
    check('the top says venues see nothing yet (WHATS_NEW off)', /Switched off: no venue sees anything yet/.test(h.d.getElementById('wnSwitch').textContent));
    check('a draft says no venue sees it; Approve on, Take back greyed', /Not approved/.test(c0.textContent) && !btn(c0, 'approve').disabled && btn(c0, 'withdraw').disabled);
    field(c0, 'body').value = 'Dean\'s own words.';
    tap(btn(c0, 'approve')); await null; for (var q = 0; q < 20; q++) await null;
    check('Approve posts through the route with the words typed', HQ_CALLS.indexOf('approve') >= 0 && rows().length === 1 && !!rows()[0].approved_at && rows()[0].body === 'Dean\'s own words.', rows());
    cs = h.cards(); c0 = dpCard(cs);
    check('the card then says approved, by Dean, and Approve is greyed', /Approved .* by Dean\. Venues see it\./.test(c0.textContent) && btn(c0, 'approve').disabled && !btn(c0, 'withdraw').disabled, c0.textContent);
    field(c0, 'title').value = 'New \u2014 thing';
    tap(btn(c0, 'save')); for (q = 0; q < 20; q++) await null;
    check('a refused save says why, and keeps the stored words', /long dashes/.test(h.d.getElementById('wnMsg').textContent) && rows()[0].title === CAT_DP.title, h.d.getElementById('wnMsg').textContent);
    check('and Dean\'s typing stays in the box, with Save words back on', field(c0, 'title').value === 'New \u2014 thing' && !btn(c0, 'save').disabled && btn(c0, 'approve').disabled && !btn(c0, 'withdraw').disabled, [field(c0, 'title').value]);
    cs = h.cards(); c0 = dpCard(cs); field(c0, 'title').value = CAT_DP.title;
    tap(btn(c0, 'withdraw')); for (q = 0; q < 20; q++) await null;
    check('Take back: no longer approved, and the card says so', rows()[0].approved_at === null && /Not approved/.test(dpCard(h.cards()).textContent));
    rows().push({ id: 'gone-item', game: 'bingo', title: 'Old saved thing', body: '', approved_at: null });
    h = await hqOpen('staff');
    cs = h.cards();
    check('a stored item the list no longer names is still shown, and says so', cs.some(function (c) { return /No longer in the builders' list/.test(c.textContent); }));
    var ids = cs.map(function (c) { return c.getAttribute('data-wn'); });
    function gameOf(c) { var id = c.getAttribute('data-wn'), it = CAT.items.filter(function (x) { return x.id === id; })[0]; return ['trivia', 'musical', 'bingo', 'raffle', 'members'].indexOf(it ? it.game : (id === 'gone-item' ? 'bingo' : '')); }
    check('every card sits in the house order of games (all of trivia, then musical bingo, then bingo)', cs.length === CAT.items.length + 1 && cs.every(function (c, k) { if (gameOf(c) < 0) return false; if (k === 0) return true;
      return gameOf(c) >= gameOf(cs[k - 1]); }), cs.map(gameOf));
    check('in the house order: trivia, then musical bingo, then bingo', ids.indexOf('trivia-double-points') >= 0 && ids.lastIndexOf('trivia-double-points') < ids.indexOf('musical-winner-pin') && ids.indexOf('musical-winner-pin') < ids.indexOf('gone-item') && ids.indexOf('gone-item') === ids.length - 1, ids);
    check('an HQ staff login sees every button and field greyed', cs.every(function (c) { return btn(c, 'approve').disabled && btn(c, 'save').disabled && field(c, 'title').disabled; }));
    TABLE = 'missing';
    h = await hqOpen('hq');
    check('before migration 255 the top says so, and nothing can be pressed', /255/.test(h.d.getElementById('wnTop').textContent) && h.cards().every(function (c) { return btn(c, 'approve').disabled; }));
    TABLE = 'there'; ENV.WHATS_NEW = 'on';
    h = await hqOpen('hq');
    check('WHATS_NEW on: the top says venues can see approved items', /Venues can see approved items now/.test(h.d.getElementById('wnSwitch').textContent));
    var g = h.H.grouped(h.H.merged({ items: [{ id: 'a1', game: 'members', title: 'm' }, { id: 'a2', game: 'trivia', title: 't' }, { id: 'a3', game: 'musical', title: 'mu' }] }, []));
    check('grouped in the house order: trivia, musical bingo, members draws', g.map(function (x) { return x.name; }).join(',') === 'Trivia,Musical bingo,Members draws', g.map(function (x) { return x.name; }));

    section('7. hq.html and the menu');
    check('hq.html loads vp-whatsnew-hq.js', HQ.indexOf('<script src="vp-whatsnew-hq.js"></script>') >= 0);
    check('hq.html starts it with its own workerPost', /window\.VPWhatsNewHQ\.init\(\{ post:workerPost \}\)/.test(HQ));
    check('hq.html has the pane and the tab', HQ.indexOf('<div id="paneWhatsnew" class="hidden"></div>') >= 0 && HQ.indexOf('<button data-pane="whatsnew">What\'s new</button>') >= 0);
    check('goPane knows the pane and opens it', /var PANES=\[[^\]]*"whatsnew"/.test(HQ) && /if\(pane==="whatsnew" && window\.VPWhatsNewHQ\) window\.VPWhatsNewHQ\.open\(\);/.test(HQ));
    check('the menu puts it in Support', /id: "support",\s+label: "Support",\s+panes: \[[^\]]*"whatsnew"/.test(MENU));

    section('8. the builders\' list (never public) and migration 255');
    // Whether a whats-new.json FILE is on the site is release-check's ("D286. there is no public whats-new.json"): jsc's readFile
    // prints "Could not open file" on stderr for every missing path, and the gate refused this suite on that line (5o, 7 Dec 2026).
    var PAGES = ['venueplay/app/vp-whatsnew.js', 'venueplay/app/vp-whatsnew-hq.js', 'venueplay/app/index.html', 'venueplay/app/billing.html', 'venueplay/app/hq.html'];
    var asks = PAGES.filter(function (p) { return /whats-new\.json/.test(readFile(p)); });
    check('no page or page script asks for a whats-new.json (the list comes from the billing Worker)', asks.length === 0, asks);
    var leaks = PAGES.filter(function (p) { var t = readFile(p); return CAT.items.some(function (it) { return t.indexOf(it.body) >= 0 || t.indexOf(it.title) >= 0; }); });
    check('no page or page script carries a draft\'s words', leaks.length === 0, leaks);
    check('the HQ list route hands the builders\' list to HQ logins only (a venue host 403, no login 401)', (await admin({ action: 'list' }, 'host')).status === 403 && (await admin({ action: 'list' }, '')).status === 401);
    check('and to an HQ login it does', ((await admin({ action: 'list' }, 'staff')).body.catalogue || []).length === CAT.items.length);
    var games = ['trivia', 'musical', 'bingo', 'raffle', 'members'];
    check('every item has a proper id, one of the five games, a heading', CAT.items.every(function (it) { return /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(it.id) && games.indexOf(it.game) >= 0 && !!it.title; }));
    check('no id twice', CAT.items.map(function (it) { return it.id; }).filter(function (x, i, l) { return l.indexOf(x) !== i; }).length === 0);
    check('no long dashes, no Gflam, venueplay only in lowercase', !/[\u2014\u2013]/.test(CAT_TXT) && !/gflam/i.test(CAT_TXT) && !/VenuePlay|Venueplay/.test(CAT_TXT));
    check('no "more than one raffle" item (Dean, 177.1: never admit an old limit)', !CAT.items.some(function (it) { return /more than one/i.test(it.title + ' ' + it.body) || it.id === 'raffle-more-than-one'; }));
    check('the list approves nothing by itself (no approved or popup_month in it)', !CAT.items.some(function (it) { return 'approved' in it || 'popup_month' in it; }));
    check('255 makes the table with RLS on', /create table if not exists public\.vp_whats_new \(/.test(SQL) && /alter table public\.vp_whats_new enable row level security;/.test(SQL));
    check('255 takes every right away from anon and authenticated, service role only', /revoke all on public\.vp_whats_new from public, anon, authenticated;/.test(SQL) && /grant select, insert, update, delete on public\.vp_whats_new to service_role;/.test(SQL) && !/create policy/i.test(SQL));
    check('255 carries the TEST guard', /-- VP-STAGING-GUARD-BEGIN[\s\S]*-- VP-STAGING-GUARD-END/.test(SQL));
    check('the five games are the same in 255, the Worker and both pages', /game in \('trivia', 'musical', 'bingo', 'raffle', 'members'\)/.test(SQL) &&
          games.every(function (x) { return !vwnClean(withWords({ game: x })).error; }) && !!vwnClean(withWords({ game: 'darts' })).error && JSON.stringify(W.GAMES.map(function (x) { return x[0]; })) === JSON.stringify(games));

    section('9. the builders\' list holds the live features venues already have (INBOX 1390, row 286, 26 Dec 2026), each as a draft for Dean');
    var GW = readFile('venueplay-backend/worker/venueplay-game.js');
    var SET = readFile('venueplay/app/settings.html');
    var CONSOLES = SET + readFile('venueplay/app/trivia/host.html') + readFile('venueplay/app/musical/host.html') + IDX;
    var WANT = { 'trivia-double-points': 'trivia', 'trivia-paper-photo': 'trivia', 'trivia-double-sweep': 'trivia', 'trivia-change-setup': 'trivia', 'musical-winner-pin': 'musical' };
    function byId(id) { return CAT.items.filter(function (x) { return x.id === id; })[0] || null; }
    function words(it) { return it.title + ' ' + it.body; }
    check('5 to 7 items in the list (one pop-up is thin)', CAT.items.length >= 5 && CAT.items.length <= 7, CAT.items.length);
    var missing = Object.keys(WANT).filter(function (id) { var it = byId(id); return !it || it.game !== WANT[id]; });
    check('each live feature is there, under its own game', missing.length === 0, missing);
    var dirty = CAT.items.filter(function (it) { var c = vwnClean(it); return c.error || c.item.title !== it.title || c.item.body !== it.body || c.item.id !== it.id || c.item.game !== it.game || c.item.shipped !== it.shipped; });
    check('every item\'s draft words pass the house rules HQ holds Dean\'s words to, unchanged (dashes, Gflam, lowercase venueplay, roster, the ACT, links, 80 and 400 characters)', dirty.length === 0, dirty.map(function (it) { return [it.id, vwnClean(it).error || 'changed']; }));
    check('every item says when it went live (a real date, not after today)', CAT.items.every(function (it) { return /^\d{4}-\d{2}-\d{2}$/.test(it.shipped || '') && it.shipped <= '2026-12-26'; }), CAT.items.map(function (it) { return it.shipped; }));
    function testOk(t) {
      if (!t || typeof t !== 'object') return false;
      if (t.kind === 'pref') return games.indexOf(t.game) >= 0 && typeof t.key === 'string' && /^[a-z_]+$/.test(t.key) && typeof t.equals === 'boolean';
      if (t.kind === 'column') return typeof t.column === 'string' && /^[a-z_]+$/.test(t.column) && typeof t.equals === 'boolean';
      if (t.kind === 'device') return typeof t.key === 'string' && t.key.length > 0 && 'equals' in t;
      if (t.kind === 'list') return t.column === 'raffles' && (t.min === undefined || (t.min | 0) >= 1);   // the console reads vp_venue_screen.raffles only
      return false;
    }
    var badUse = CAT.items.filter(function (it) { return !Array.isArray(it.used_if) || !it.used_if.every(testOk); });
    check('every used_if is a list of tests the console can read (pref, column, device, list), [] for a feature every venue has', badUse.length === 0, badUse.map(function (it) { return it.id; }));
    var noKey = []; CAT.items.forEach(function (it) { (it.used_if || []).forEach(function (t) {
      if (t.kind === 'pref' && !new RegExp('\\n\\s+' + t.key + ':\\s+').test(GW)) noKey.push(it.id + ': game Worker never saves ' + t.game + '.' + t.key);
      if (t.kind === 'pref' && CONSOLES.indexOf('data-tk="' + t.key + '"') < 0 && CONSOLES.indexOf(t.key) < 0) noKey.push(it.id + ': no page switches ' + t.key + ' on');
    }); });
    check('every pref the used_if reads is one the game Worker saves and a venue page switches on', noKey.length === 0, noKey);
    var PP = byId('trivia-paper-photo'), DS = byId('trivia-double-sweep'), CS = byId('trivia-change-setup'), PIN = byId('musical-winner-pin');
    function setts(p) { return { settings: { game_prefs: { trivia: p } } }; }
    check('paper photo: a venue with paper_photo on already uses it, one with it off does not', !!PP && W.isUsed(PP, setts({ paper_photo: true })) === true && W.isUsed(PP, setts({ paper_photo: false })) === false && W.isUsed(PP, {}) === null);
    check('pink sweep: a venue with double_sweep on already uses it, one with it off does not', !!DS && W.isUsed(DS, setts({ double_sweep: true })) === true && W.isUsed(DS, setts({})) === false);
    check('Change setup and the winner PIN have nothing to switch on: no venue counts as already using them', !!CS && !!PIN && W.isUsed(CS, setts({ paper_photo: true })) === false && W.isUsed(PIN, {}) === false);
    check('every item is listed and the Worker hands the console its own used_if', CAT.items.every(function (it) { return vwnListed(it.id) && JSON.stringify(vwnUsedIf(it.id)) === JSON.stringify(it.used_if); }));
    var rule = CAT.items.filter(function (it) { var t = words(it); return /\bAI\b/.test(t) || /[\u{1F300}-\u{1FAFF}☀-➿]/u.test(t) || /!/.test(t) ||
      /\b(no longer|used to|now you can|finally|at last|amazing|game.?changer|revolutionary|seamless|unlock|powerful|effortless)\b/i.test(t) || /\bmusical\b(?! bingo)/i.test(t) || / - /.test(t) || /\bcolor/i.test(t) || /claim[^.]*\bbar\b/i.test(t); });
    check('plain words: no AI, no emoji, no spaced hyphen for a dash, no hype, never admits an old limit, musical bingo in full, Australian spelling, winners claim from the host', rule.length === 0, rule.map(function (it) { return it.id; }));
    var order = CAT.items.filter(function (it) { var t = it.body.toLowerCase(), at = [t.indexOf('trivia'), t.search(/musical bingo/), t.search(/(^|[^l] )bingo\b/)].filter(function (i) { return i >= 0; });
      return at.some(function (i, k) { return k > 0 && i < at[k - 1]; }); });
    check('games named in the words come in the house order (trivia, musical bingo, bingo)', order.length === 0, order.map(function (it) { return it.id; }));
    var DP = byId('trivia-double-points'), TH = readFile('venueplay/app/trivia/host.html');
    check('double points says one round doubles, never every round or the last N questions (INBOX 1398a), and names the console\'s real labels',
          !!DP && /one round/.test(DP.body) && !/every round|last questions|how many/i.test(words(DP)) &&
          /Last round counts double/.test(DP.body) && TH.indexOf('<label>Last round counts double</label>') >= 0 &&
          /Advanced settings/.test(DP.body) && TH.indexOf('<summary><span>Advanced settings<small') >= 0, DP && DP.body);
    var gi = CAT.items.map(function (it) { return games.indexOf(it.game); });
    check('the list itself is in the house order of games', gi.every(function (g, k) { return k === 0 || g >= gi[k - 1]; }), gi);
    var OFF = /signup pack|keep the basics|\$10|free month|pause|mobile change|lapsed|purchase raffle|monthly report|what's new|VPA_SIGNUP_PACK|VPH_MOBILE_CHANGE_SMS|VPH_FREE_MONTH_PAUSE|VPB_KEEP_PLAN|LAPSED_SCREENS|WHATS_NEW|MONTHLY_REPORTS/i;
    var off = CAT.items.filter(function (it) { return OFF.test(words(it)) || OFF.test(it.id) || (it.used_if || []).some(function (t) { return OFF.test(JSON.stringify(t)); }) || 'switch' in it; });
    check('nothing promotes a feature behind a switch that is off (signup pack, keep the basics, host pause, mobile change text, lapsed screens, purchase raffle, monthly reports)', off.length === 0, off.map(function (it) { return it.id; }));
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
drainMicrotasks();
