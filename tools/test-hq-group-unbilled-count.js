/* A COUNT FOR GROUP NIGHTS NOBODY HAS BILLED (Dean, 29 Oct 2026: counts on HQ's tabs; HQ review of 14 Dec 2026, fault 2,
   builds/hq-gap-faults-14dec.md). A grouped venue is invoiced by hand, so a night it went past its plan is money owed that
   only shows if somebody opens Billing and presses Show me. Now the Billing tab wears a red count of those nights (the
   last 3 months, the list's own default) and the Reporting section adds it up.

   A WRONG NUMBER IS WORSE THAN NONE. The count is shown only when the game Worker says it read every grouped venue's
   nights (unchecked: 0). Some nights not read: "N+" (at least N), or no badge when none were found. An error, no answer,
   or an older Worker that does not say unchecked: no badge at all, never a 0 or a short number.

   Runs the REAL handleGroupOverage out of the shipped game Worker on the shared fake PostgREST (tools/rig-game-worker.js),
   and the REAL badge functions lifted out of hq.html on a small fake page.
   Run from the repo root:  jsc tools/test-hq-group-unbilled-count.js */
load('tools/rig-game-worker.js');
var HQ = readFile('venueplay/app/hq.html');
var MENU_SRC = readFile('venueplay/app/vp-hq-menu.js');
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k);
}
function section(t) { print(''); print(t); }

var G1 = 'aaaaaaa1-0000-4000-8000-000000000001', G2 = 'aaaaaaa2-0000-4000-8000-000000000002', M1 = 'aaaaaaa3-0000-4000-8000-000000000003';
var NIGHT = '2026-09-10T09:00:00.000Z', OLD = '2026-01-10T09:00:00.000Z';
function players(sid, n) { var o = []; for (var i = 0; i < n; i++) o.push({ id: sid + '-p' + i, session_id: sid, device_id: sid + '-d' + i }); return o; }
function reset(role) {
  DB = {
    vp_platform_admins: role === null ? [] : [{ auth_user_id: HOST, role: role || 'owner' }],
    vp_venues: [
      { id: G1, name: 'Group pub one', slug: 'group-one', group_id: 'grp-1', founding_id: null, max_players: 10 },
      { id: G2, name: 'Group pub two', slug: 'group-two', group_id: 'grp-1', founding_id: null, max_players: 10 },
      { id: M1, name: 'Metered pub', slug: 'metered', group_id: 'grp-1', founding_id: 'f-1', max_players: 10 }
    ],
    vp_sessions: [
      { id: 's1', venue_id: G1, opened_at: NIGHT, status: 'finished' },            // 14 players on a 10 plan: 4 over
      { id: 's2', venue_id: G1, opened_at: '2026-09-11T09:00:00.000Z', status: 'finished' },   // 8: under plan
      { id: 's3', venue_id: G2, opened_at: '2026-09-12T09:00:00.000Z', status: 'finished' },   // 12: 2 over
      { id: 's4', venue_id: M1, opened_at: NIGHT, status: 'finished' },            // metered: charged the normal way, never here
      { id: 's5', venue_id: G2, opened_at: OLD, status: 'finished' }               // 8 months back: outside the 3 months
    ],
    vp_players: [].concat(players('s1', 14), players('s2', 8), players('s3', 12), players('s4', 30), players('s5', 30))
  };
}
var FAIL = {};   // which reads the fake database refuses: { sessionsOf: venue id, rosterOf: session id }
var _fetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (FAIL.sessionsOf && u.indexOf('/vp_sessions?') >= 0 && u.indexOf(FAIL.sessionsOf) >= 0) return resp(500, { message: 'down' });
  if (FAIL.rosterOf && u.indexOf('/vp_players?') >= 0 && u.indexOf('session_id=eq.' + FAIL.rosterOf + '&') >= 0) return resp(500, { message: 'down' });
  return _fetch(url, opts);
};
async function ask(months) { return (await handleGroupOverage({ url: 'https://game.example/admin/group-overage?months=' + (months || 3) }, ENV, json)); }

/* ---- the page side: the real functions out of hq.html on a fake Billing tab ---- */
function El(tag) {
  var e = { tag: tag, attrs: {}, children: [], hidden: false, textContent: '', className: '' };
  e.setAttribute = function (k, v) { e.attrs[k] = String(v); };
  e.getAttribute = function (k) { return k in e.attrs ? e.attrs[k] : null; };
  e.appendChild = function (c) { e.children.push(c); return c; };
  e.querySelector = function (sel) { return sel === '.tabcount' ? (e.children.filter(function (c) { return /\btabcount\b/.test(c.className); })[0] || null) : null; };
  return e;
}
var BILL = El('button'), ASKED = [], CAN = true, GOT = null;
var docFake = {
  querySelector: function (sel) { return sel === '#hqNav button[data-pane="billing"]' ? BILL : null; },
  createElement: function (t) { return El(t); }
};
/* The tab's own sessionStorage, as a browser gives it: strings only. STORE_MODE 'throw' is a browser that refuses it. */
var STORE = {}, STORE_MODE = '';
var storeFake = {
  getItem: function (k) { if (STORE_MODE === 'throw') throw new Error('SecurityError'); return k in STORE ? STORE[k] : null; },
  setItem: function (k, v) { if (STORE_MODE === 'throw') throw new Error('SecurityError'); STORE[k] = String(v); },
  removeItem: function (k) { if (STORE_MODE === 'throw') throw new Error('SecurityError'); delete STORE[k]; }
};
var PAGE = new Function('document', 'gameWorkerGet', 'canBilling', 'sessionStorage',
  ['GO_BADGE_MONTHS', 'GO_WHAT', 'GO_WHY'].map(function (v) { var m = new RegExp('var ' + v + '\\s*=\\s*"[^"]*";').exec(HQ); if (!m) throw new Error('cannot find ' + v); return m[0]; }).join('\n') + '\n' +
  (/var GO_CACHE_KEY = "\w+", GO_CACHE_MS = [\d*]+;/.exec(HQ) || (function () { throw new Error('cannot find the cache settings'); })())[0] + '\n' +
  ['setTabBadge', 'groupUnbilledCount', 'goCacheGet', 'goCachePut', 'paintGroupUnbilled', 'showGroupUnbilled', 'loadGroupUnbilledBadge'].map(function (f) { return lift(HQ, f); }).join('\n') +
  '\nreturn { set: setTabBadge, count: groupUnbilledCount, show: showGroupUnbilled, load: loadGroupUnbilledBadge, months: GO_BADGE_MONTHS, key: GO_CACHE_KEY };')(
  docFake,
  function (path) { ASKED.push(path); return Promise.resolve(GOT); },
  function () { return CAN; },
  storeFake);
function badge() { var sp = BILL.querySelector('.tabcount'); return (!sp || sp.hidden) ? '' : sp.textContent; }
function label() { var sp = BILL.querySelector('.tabcount'); return sp ? sp.getAttribute('aria-label') : ''; }

(async function () {
  section('1. the game Worker says how many group nights it could not read (unchecked)');
  reset(); FAIL = {};
  var r = await ask(3);
  show('every night read: unchecked is 0', r.status === 200 && r.body.unchecked === 0, JSON.stringify(r.body).slice(0, 200));
  show('the two grouped nights over plan are listed (4 over and 2 over), newest first',
    r.body.rows.length === 2 && r.body.rows[0].session === 's3' && r.body.rows[1].session === 's1' && r.body.rows[1].over === 4 && r.body.rows[0].over === 2,
    JSON.stringify(r.body.rows.map(function (x) { return x.session + ':' + x.over; })));
  show('a metered venue (its own account) is never in it, and a night past the window is not either',
    !r.body.rows.some(function (x) { return x.session === 's4' || x.session === 's5'; }));
  show('nights is the number of rows', r.body.nights === 2);

  reset(); FAIL = { sessionsOf: G2 };
  r = await ask(3);
  show('a venue whose nights cannot be read counts as unchecked, never as a venue with nothing owed',
    r.body.unchecked === 1 && r.body.rows.length === 1 && r.body.rows[0].session === 's1', JSON.stringify(r.body).slice(0, 200));

  reset(); FAIL = { rosterOf: 's3' };
  r = await ask(3);
  show('a night whose players cannot be read counts as unchecked, never as a night under plan',
    r.body.unchecked === 1 && r.body.rows.length === 1, JSON.stringify(r.body).slice(0, 200));

  reset(); FAIL = {};
  for (var i = 0; i < 199; i++) DB.vp_sessions.push({ id: 'b' + i, venue_id: G2, opened_at: '2026-08-0' + (1 + i % 9) + 'T09:00:00.000Z', status: 'finished' });
  r = await ask(3);
  show('a venue with exactly 200 nights in the window was read whole: nothing unchecked (review N1)',
    r.body.unchecked === 0 && r.body.rows.length === 2, JSON.stringify({ unchecked: r.body.unchecked, rows: r.body.rows.length }));
  DB.vp_sessions.push({ id: 'b199', venue_id: G2, opened_at: '2026-08-01T08:00:00.000Z', status: 'finished' });
  r = await ask(3);
  show('201 nights: more than one read takes, so the oldest were not read and it is unchecked',
    r.body.unchecked === 1, JSON.stringify({ unchecked: r.body.unchecked, rows: r.body.rows.length }));

  reset(); FAIL = {}; DB.vp_venues = DB.vp_venues.filter(function (v) { return !v.group_id || v.founding_id; });
  r = await ask(3);
  show('no grouped venues at all: 0 nights, an empty list and nothing unchecked (a real nought, so no badge)',
    r.body.nights === 0 && Array.isArray(r.body.rows) && r.body.rows.length === 0 && r.body.unchecked === 0, JSON.stringify(r.body));

  reset('staff');
  r = await ask(3);
  show('a staff HQ login is refused: owner and accounts only, no rows', r.status === 403 && !r.body.rows, JSON.stringify(r));
  reset(null);
  r = await ask(3);
  show('a login that is not an HQ admin is refused, no rows', r.status === 403 && !r.body.rows, JSON.stringify(r));

  section('2. the Billing tab count: a number only when the whole list was read');
  var P = PAGE;
  show('the badge counts the same window the list opens on (3 months)', P.months === '3' &&
    /<select id="goMonths"[^>]*>[\s\S]*?<option value="3" selected>3 months<\/option>/.test(HQ), P.months);
  var full = { ok: true, venues: 2, nights: 4, rows: [{}, {}, {}, {}], total_cents: 1600, unchecked: 0 };
  P.show(full);
  show('every night read, 4 not billed: the Billing tab says 4', badge() === '4', badge());
  show('and says what the 4 is, and never "not billed" (nothing marks a night billed yet: review S2)',
    label() === '4 group nights over plan in the last 3 months, to check against invoices' && !/not billed/.test(label()), label());
  P.show({ ok: true, venues: 2, nights: 0, rows: [], total_cents: 0, unchecked: 0 });
  show('every night read, none over plan: no badge (nothing to chase)', badge() === '', badge());
  P.show(full);
  P.show({ ok: true, venues: 2, nights: 2, rows: [{}, {}], total_cents: 800, unchecked: 1 });
  show('some nights not read and 2 found: "2+" (at least 2), never a bare 2', badge() === '2+', badge());
  show('and the screen reader hears "at least 2", and that it is nights that could not be read (review N3)',
    /^at least 2 group nights .*: some nights could not be read$/.test(label()), label());
  P.show(full);
  P.show({ ok: true, venues: 2, nights: 0, rows: [], total_cents: 0, unchecked: 3 });
  show('some nights not read and none found: no badge, never a 0 that means nothing is owed', badge() === '', badge());
  P.show(full);
  P.show({ ok: true, venues: 2, nights: 4, rows: [{}, {}, {}, {}], total_cents: 1600 });
  show('an older Worker that does not say unchecked: no badge (it cannot say it read every night)', badge() === '', badge());
  P.show(full);
  P.show({ error: 'Could not reach the game service. Please try again.' });
  show('an error: no badge, and the 4 from before does not stay up', badge() === '', badge());
  P.show(full); P.show(null);
  show('no answer at all: no badge', badge() === '', badge());
  P.show(full); P.show({ ok: true, unchecked: 0, rows: 'x' });
  show('a list that is not a list: no badge', badge() === '', badge());
  P.show({ ok: true, unchecked: 0, rows: new Array(140).join('.').split('.') });
  show('a big list says "99+", the other tabs\' style', badge() === '99+', badge());

  show('the list\'s heading says what it is: nights over plan to check against the invoices, not "nobody has billed"',
    HQ.indexOf('<div class="lblk" style="margin-top:0">Group nights over plan: check them against your invoices</div>') > 0 && HQ.indexOf('nobody has billed') < 0);

  section('3. who asks, and when');
  STORE = {}; ASKED = []; CAN = true; GOT = full; BILL.children = [];
  await P.load();
  show('owner and accounts: HQ asks the game Worker for 3 months of group nights as the page loads', ASKED.join() === '/admin/group-overage?months=3' && badge() === '4', ASKED.join() + ' ' + badge());
  ASKED = []; CAN = false; BILL.children = [];
  await P.load();
  show('any other HQ login asks nothing and shows nothing', ASKED.length === 0 && badge() === '', ASKED.join());
  CAN = true;

  /* Not on every load (review S1): a good count is kept in the tab for 10 minutes. The rig's clock is NOWMS. */
  STORE = {}; ASKED = []; GOT = full; BILL.children = [];
  await P.load(); ASKED = []; BILL.children = [];
  await P.load();
  show('loaded again within 10 minutes: nothing asked, and the kept 4 is shown', ASKED.length === 0 && badge() === '4', ASKED.join() + ' ' + badge());
  var t0 = NOWMS; NOWMS += 9 * 60 * 1000; ASKED = [];
  await P.load();
  show('9 minutes on: still the kept count, nothing asked', ASKED.length === 0 && badge() === '4', ASKED.join());
  NOWMS = t0 + 10 * 60 * 1000; ASKED = [];
  await P.load();
  show('10 minutes on: asked again', ASKED.join() === '/admin/group-overage?months=3', ASKED.join());
  NOWMS = t0;
  STORE = {}; GOT = { ok: true, venues: 2, nights: 2, rows: [{}, {}], total_cents: 800, unchecked: 1 }; ASKED = [];
  await P.load(); ASKED = []; BILL.children = [];
  await P.load();
  show('an "N+" is kept as "N+", never as a bare number', badge() === '2+' && ASKED.length === 0, badge());
  STORE = {}; GOT = { error: 'down' }; ASKED = [];
  await P.load(); await P.load();
  show('an error is never kept: the next load asks again', ASKED.length === 2 && badge() === '' && Object.keys(STORE).length === 0, ASKED.length);
  STORE = {}; GOT = full; await P.load(); GOT = { error: 'down' }; P.show(GOT); ASKED = []; GOT = full;
  await P.load();
  show('a failed Show me throws the kept count away, so the next load asks', ASKED.length === 1, ASKED.length);
  STORE = {}; STORE[P.key] = '{"n":"lots","at":' + NOWMS + '}'; ASKED = [];
  await P.load();
  show('a kept value that is not a count is not trusted: asked again', ASKED.length === 1 && badge() === '4', ASKED.join());
  STORE = {}; STORE[P.key] = JSON.stringify({ n: 7, unsure: false, at: NOWMS + 60000 }); ASKED = [];
  await P.load();
  show('a kept value from the future (a clock moved back) is not trusted', ASKED.length === 1 && badge() === '4', ASKED.join());
  STORE = {}; STORE_MODE = 'throw'; ASKED = []; BILL.children = [];
  await P.load(); await P.load();
  show('a browser that refuses sessionStorage still gets its count, it just asks each time', ASKED.length === 2 && badge() === '4', ASKED.length + ' ' + badge());
  STORE_MODE = ''; STORE = {};
  CAN = false; STORE[P.key] = JSON.stringify({ n: 5, unsure: false, at: NOWMS }); ASKED = []; BILL.children = [];
  await P.load();
  show('a kept count is never shown to a login that is not owner or accounts', badge() === '' && ASKED.length === 0, badge());
  CAN = true; STORE = {};
  show('loadTabBadges starts it, inside the owner and accounts check', /function loadTabBadges\(\)\{\s*if\(canBilling\(\)\)\{\s*loadGroupUnbilledBadge\(\);/.test(HQ));
  show('pressing Show me on 3 months puts the badge right from that answer too', /if\(months===GO_BADGE_MONTHS\) showGroupUnbilled\(r\);/.test(lift(HQ, 'runGroupOverage')));
  show('the list says when some nights could not be read, so a short list is not read as all of it',
    /r\.unchecked>0/.test(lift(HQ, 'runGroupOverage')) && /could not be read/.test(lift(HQ, 'runGroupOverage')));

  section('4. the Reporting section adds it up');
  var M = (new Function('window', MENU_SRC + '\nreturn window.VPHQMenu;'))({});
  var rep = M.GROUPS.filter(function (g) { return g.id === 'reporting'; })[0];
  show('Reporting counts the Billing tab, and only that', rep && rep.counts.join() === 'billing', rep && rep.counts);

  print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
  if (bad) throw new Error(bad + ' group unbilled count checks failed');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
