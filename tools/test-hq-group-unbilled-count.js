/* A COUNT FOR GROUP NIGHTS NOBODY HAS BILLED (Dean, 29 Oct 2026: counts on HQ's tabs; HQ review of 14 Dec 2026, fault 2,
   builds/hq-gap-faults-14dec.md). A grouped venue is invoiced by hand, so a night it went past its plan is money owed that
   only shows if somebody opens Billing and presses Show me. Now the Billing tab wears a red count of those nights (the
   last 3 months, the list's own default) and the Reporting section adds it up.

   A WRONG NUMBER IS WORSE THAN NONE. The count is shown only when the game Worker says it read every grouped venue's
   nights (unchecked: 0). Some nights not read: "N+" (at least N), or no badge when none were found. An error, no answer,
   or an older Worker that does not say unchecked: no badge at all, never a 0 or a short number.

   MARK BILLED (15 Dec 2026, waits on Dean's yes): each night on the list has "Mark billed" and an "Undo billed" undo, a
   vp_admin_audit row through POST /admin/audit like Quiet's Contacted. The count leaves out a night marked billed (for at
   least the money it shows now); marks that cannot be read mean no badge. Only owner and accounts may write the mark.

   Runs the REAL handleGroupOverage out of the shipped game Worker on the shared fake PostgREST (tools/rig-game-worker.js),
   the REAL badge and Mark billed functions lifted out of hq.html on a small fake page, and the REAL POST /admin/audit
   handler (with its role check) lifted out of the API Worker, writing to the table the page then reads back.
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
/* THE REAL API Worker, in a scope of its own so its names do not meet the game Worker rig's. Only the three things that
   reach outside are swapped: the sign-in check (a token names an HQ login), the admins read, and the audit insert. */
var API_ADMINS = [], AUDIT = [], AUDIT_SEQ = 0;
var API = (new Function('STUB', readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '') +
  '\nvpaVerifyJWT = STUB.verify; vpaSelect = STUB.select; vpaInsert = STUB.insert;' +
  '\nreturn { audit: vpaHandleAudit, sentence: vpaAuditSentence, actions: VPA_HQ_AUDIT_ACTIONS };'))({
  verify: async function (token) { return token ? { sub: token, email: token + '@example.com' } : null; },
  select: async function (env, table, qs) {
    if (table !== 'vp_platform_admins') throw new Error('the audit route read ' + table);
    var m = /auth_user_id=eq\.([^&]+)/.exec(qs), id = m && decodeURIComponent(m[1]);
    return API_ADMINS.filter(function (a) { return a.auth_user_id === id; });
  },
  insert: async function (env, table, row) {
    if (table !== 'vp_admin_audit') throw new Error('the audit route wrote ' + table);
    AUDIT_SEQ++;
    var r = JSON.parse(JSON.stringify(row)); r.created_at = new Date(NOWMS + AUDIT_SEQ * 1000).toISOString(); AUDIT.push(r); MARKS.push(r);
    return null;
  }
});
function API_POST(path, body) {
  if (path !== '/admin/audit') return Promise.resolve({ error: 'not this route' });
  var req = { headers: { get: function (h) { return /^authorization$/i.test(h) && LOGIN ? 'Bearer ' + LOGIN : ''; } },
              text: function () { return Promise.resolve(JSON.stringify(body)); } };
  return API.audit(req, ENV, json).then(function (r) { return r.status === 200 ? r.body : Object.assign({ status: r.status }, r.body); });
}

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
/* The marks table as HQ's browser reads it (vp_admin_audit through the Supabase client): MARKS is the table, MARKS_FAIL
   makes the read answer an error, MARKQ records each query HQ built. */
var MARKS = [], MARKS_FAIL = false, MARKQ = [];
var VPFake = { getClient: function () { return { from: function (t) {
  var q = { table: t, ins: null, gte: null, order: null, limit: null };
  var b = {
    select: function () { return b; },
    in: function (c, l) { q.ins = [c, l.slice()]; return b; },
    gte: function (c, v) { q.gte = [c, v]; return b; },
    order: function (c, o) { q.order = [c, o && o.ascending]; return b; },
    limit: function (n) { q.limit = n; return b; },
    then: function (ok, no) {
      MARKQ.push(q);
      if (MARKS_FAIL) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok, no);
      var rows = MARKS.filter(function (a) { return (!q.ins || q.ins[1].indexOf(a.action) >= 0) && (!q.gte || a.created_at >= q.gte[1]); })
        .sort(function (x, y) { return x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : 0; })
        .slice(0, q.limit || 1000);
      return Promise.resolve({ data: rows, error: null }).then(ok, no);
    }
  };
  return b;
} }; } };
var POSTS = [], POST_ANSWER = null, TOLD = [];
/* workerPost: what HQ sends to the API Worker. By default it goes to the REAL /admin/audit handler (section 6) as LOGIN. */
var LOGIN = null;
var IDS = {};
function $fake(id) { if (!IDS[id]) { IDS[id] = El('div'); IDS[id].style = {}; IDS[id].innerHTML = ''; } return IDS[id]; }
/* HQ's venue list (S.venues, loaded with the page): the mark looks the night's venue id up in it by slug (review S7). */
var SFAKE = { venues: [{ id: G1, name: 'Group pub one', slug: 'group-one' }, { id: M1, name: 'Metered pub', slug: 'metered' }] };
var PAGE = new Function('document', 'gameWorkerGet', 'canBilling', 'sessionStorage', 'VP', 'workerPost', '$', 'vpTell', 'S',
  ['GO_BADGE_MONTHS', 'GO_WHAT', 'GO_WHY'].map(function (v) { var m = new RegExp('var ' + v + '\\s*=\\s*"[^"]*";').exec(HQ); if (!m) throw new Error('cannot find ' + v); return m[0]; }).join('\n') + '\n' +
  (/var GO_CACHE_KEY = "\w+", GO_CACHE_MS = [\d*]+;/.exec(HQ) || (function () { throw new Error('cannot find the cache settings'); })())[0] + '\n' +
  (/var GO_BILLED_ACTIONS = \[[^\]]*\];\s*var GO_MARKS_MAX = \d+;\s*var goLastMarks = null, goLastMonths = null;[\s\S]*?var goBusy = false, goReadSeq = 0;/.exec(HQ) || (function () { throw new Error('cannot find the Mark billed settings'); })())[0] + '\n' +
  'var goLast = null;\n' +
  ['esc', 'cxWhen', 'goMoney', 'setTabBadge', 'goMarksFrom', 'loadGroupBilled', 'goBilledMark', 'goCovered', 'groupUnbilledCount', 'goCacheGet', 'goCachePut',
   'paintGroupUnbilled', 'showGroupUnbilled', 'loadGroupUnbilledBadge', 'runGroupOverage', 'drawGroupOverage', 'goVenueIdOf', 'setGroupBilled', 'goAfterMark',
   'goRowBySession', 'goRowsClick'].map(function (f) { return lift(HQ, f); }).join('\n') +
  '\nreturn { set: setTabBadge, count: groupUnbilledCount, show: showGroupUnbilled, load: loadGroupUnbilledBadge, months: GO_BADGE_MONTHS, key: GO_CACHE_KEY,' +
  ' run: runGroupOverage, draw: drawGroupOverage, click: goRowsClick, setBilled: setGroupBilled, marksFrom: goMarksFrom, max: GO_MARKS_MAX };')(
  docFake,
  function (path) { ASKED.push(path); return Promise.resolve(GOT); },
  function () { return CAN; },
  storeFake, VPFake,
  function (path, body) { POSTS.push({ path: path, body: JSON.parse(JSON.stringify(body)) }); return POST_ANSWER ? Promise.resolve(POST_ANSWER) : API_POST(path, body); },
  $fake,
  function (t) { TOLD.push(t); },
  SFAKE);
var NOMARKS = { ok: true, by: {} };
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
  P.show(full, NOMARKS);
  show('every night read, 4 not billed: the Billing tab says 4', badge() === '4', badge());
  show('and says what the 4 is: not marked billed yet, never a bare "not billed" (review of 14 Dec S2, review of 15 Dec S5)',
    label() === '4 group nights over plan in the last 3 months not marked billed yet' && !/not billed/.test(label()), label());
  P.show({ ok: true, venues: 2, nights: 0, rows: [], total_cents: 0, unchecked: 0 }, NOMARKS);
  show('every night read, none over plan: no badge (nothing to chase)', badge() === '', badge());
  P.show(full, NOMARKS);
  P.show({ ok: true, venues: 2, nights: 2, rows: [{}, {}], total_cents: 800, unchecked: 1 }, NOMARKS);
  show('some nights not read and 2 found: "2+" (at least 2), never a bare 2', badge() === '2+', badge());
  show('and the screen reader hears "at least 2", and that it is nights that could not be read (review N3)',
    /^at least 2 group nights .*: some nights could not be read$/.test(label()), label());
  P.show(full, NOMARKS);
  P.show({ ok: true, venues: 2, nights: 0, rows: [], total_cents: 0, unchecked: 3 }, NOMARKS);
  show('some nights not read and none found: no badge, never a 0 that means nothing is owed', badge() === '', badge());
  P.show(full, NOMARKS);
  P.show({ ok: true, venues: 2, nights: 4, rows: [{}, {}, {}, {}], total_cents: 1600 }, NOMARKS);
  show('an older Worker that does not say unchecked: no badge (it cannot say it read every night)', badge() === '', badge());
  P.show(full, NOMARKS);
  P.show({ error: 'Could not reach the game service. Please try again.' }, NOMARKS);
  show('an error: no badge, and the 4 from before does not stay up', badge() === '', badge());
  P.show(full, NOMARKS); P.show(null);
  show('no answer at all: no badge', badge() === '', badge());
  P.show(full, NOMARKS); P.show({ ok: true, unchecked: 0, rows: 'x' }, NOMARKS);
  show('a list that is not a list: no badge', badge() === '', badge());
  P.show({ ok: true, unchecked: 0, rows: new Array(140).join('.').split('.') }, NOMARKS);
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
  STORE = {}; GOT = full; await P.load(); GOT = { error: 'down' }; P.show(GOT, NOMARKS); ASKED = []; GOT = full;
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
  show('pressing Show me on 3 months puts the badge right from that answer too', /if\(months===GO_BADGE_MONTHS\) showGroupUnbilled\(r, marks\);/.test(lift(HQ, 'runGroupOverage')));
  show('the list says when some nights could not be read, so a short list is not read as all of it',
    /r\.unchecked>0/.test(lift(HQ, 'drawGroupOverage')) && /could not be read/.test(lift(HQ, 'drawGroupOverage')));

  section('5. Mark billed: the count leaves out a night marked billed (HQ side)');
  var R4 = { ok: true, venues: 2, nights: 4, total_cents: 2400, unchecked: 0, rows: [
    { session: 'sA', venue: 'Group pub one', slug: 'group-one', night: '2026-09-12', plan_cap: 10, players: 14, over: 4, cents: 800 },
    { session: 'sB', venue: 'Group pub two', slug: 'group-two', night: '2026-09-11', plan_cap: 10, players: 12, over: 2, cents: 400 },
    { session: 'sC', venue: 'Group pub one', slug: 'group-one', night: '2026-09-10', plan_cap: 10, players: 13, over: 3, cents: 600 },
    { session: 'sD', venue: 'Group pub two', slug: 'group-two', night: '2026-09-09', plan_cap: 10, players: 13, over: 3, cents: 600 } ] };
  function mk(action, sid, cents, at, who) { return { action: action, target: 'session:' + sid, created_at: at, actor_label: who || 'Dean', detail: { cents: cents } }; }
  var T1 = '2026-09-15T01:00:00.000Z', T2 = '2026-09-16T01:00:00.000Z';
  var mm = P.marksFrom({ data: [mk('group_night_billed', 'sA', 800, T2), mk('group_night_unbilled', 'sA', 800, T1)], error: null });
  P.show(R4, mm);
  show('a night marked billed leaves the count: 4 nights over plan, 1 marked, the badge says 3', badge() === '3', badge());
  mm = P.marksFrom({ data: [mk('group_night_unbilled', 'sA', 800, T2), mk('group_night_billed', 'sA', 800, T1)], error: null });
  P.show(R4, mm);
  show('Undo billed (newer than the mark) puts it back: 4 (newest of billed and not billed wins)', badge() === '4', badge());
  mm = P.marksFrom({ data: [mk('group_night_billed', 'sA', 600, T1)], error: null });
  P.show(R4, mm);
  show('a mark for less than the night now shows (it grew after it was marked) does not cover it: still 4', badge() === '4', badge());
  mm = P.marksFrom({ data: [{ action: 'group_night_billed', target: 'session:sA', created_at: T1, detail: {} }], error: null });
  P.show(R4, mm);
  show('a mark that says no amount covers nothing: still 4', badge() === '4', badge());
  P.show(R4, NOMARKS); P.show(R4, P.marksFrom({ data: null, error: { message: 'down' } }));
  show('the marks cannot be read: no badge (never a count that ignores the marks), and nothing kept', badge() === '' && Object.keys(STORE).length === 0, badge());
  P.show(R4, NOMARKS);
  var many = []; for (var q2 = 0; q2 <= P.max; q2++) many.push(mk('group_night_unbilled', 'z' + q2, 0, T1));
  P.show(R4, P.marksFrom({ data: many, error: null }));
  show('the marks read came back full (' + (P.max + 1) + ' rows, maybe cut short): no badge', badge() === '', badge());
  P.show(R4, NOMARKS); P.show(R4);
  show('no marks answer at all: no badge', badge() === '', badge());
  P.show({ ok: true, venues: 2, nights: 2, total_cents: 1400, unchecked: 1, rows: R4.rows.slice(0, 2) },
    P.marksFrom({ data: [mk('group_night_billed', 'sA', 800, T1)], error: null }));
  show('some nights not read and 1 of 2 marked billed: "1+"', badge() === '1+', badge());
  P.show({ ok: true, venues: 2, nights: 1, total_cents: 800, unchecked: 1, rows: R4.rows.slice(0, 1) },
    P.marksFrom({ data: [mk('group_night_billed', 'sA', 800, T1)], error: null }));
  show('some nights not read and every night found marked: no badge, never 0', badge() === '', badge());

  STORE = {}; ASKED = []; MARKQ = []; GOT = R4; MARKS = [mk('group_night_billed', 'sB', 400, '2026-09-18T01:00:00.000Z')]; BILL.children = [];
  await P.load();
  show('the page load reads the marks too, and the badge leaves out the marked night: 3', badge() === '3' && ASKED.join() === '/admin/group-overage?months=3', badge());
  var mq = MARKQ[0] || {};
  show('it asks for both actions, newest first, inside the 3 month window (93 days and a day spare), one row more than it trusts',
    MARKQ.length === 1 && mq.ins && mq.ins[0] === 'action' && mq.ins[1].join() === 'group_night_billed,group_night_unbilled' &&
    mq.order && mq.order[0] === 'created_at' && mq.order[1] === false && mq.limit === P.max + 1 &&
    mq.gte && mq.gte[0] === 'created_at' && mq.gte[1] === new Date(NOWMS - 94 * 86400000).toISOString(), JSON.stringify(mq));
  show('it reads vp_admin_audit (where /admin/audit writes)', /VP\.getClient\(\)\.from\("vp_admin_audit"\)/.test(lift(HQ, 'loadGroupBilled')));
  STORE = {}; MARKS_FAIL = true; BILL.children = [];
  await P.load();
  show('page load with the marks read failing: no badge, and nothing kept to show later', badge() === '' && Object.keys(STORE).length === 0, badge());
  MARKS_FAIL = false;

  section('6. Mark billed and Undo billed on the list, through the REAL POST /admin/audit');
  API_ADMINS = [{ auth_user_id: 'u-owner', role: 'owner', label: 'Dean' }, { auth_user_id: 'u-acc', role: 'accounts', label: 'Accounts' },
                { auth_user_id: 'u-staff', role: 'staff', label: 'Help desk' }];
  MARKS = []; AUDIT = []; STORE = {}; IDS = {}; POSTS = []; POST_ANSWER = null; TOLD = []; LOGIN = 'u-owner'; GOT = R4; CAN = true; BILL.children = [];
  $fake('goMonths').value = '3';
  P.run(); for (var w = 0; w < 50; w++) await null;
  var html = $fake('goRows').innerHTML, outT = $fake('goOut').innerHTML;
  show('Show me lists every night with a Mark billed button keyed by its session',
    ['sA', 'sB', 'sC', 'sD'].every(function (k) { return html.indexOf('data-gobill="' + k + '">Mark billed</button>') > 0; }) && html.indexOf('<th>Billed</th>') > 0, html.slice(0, 300));
  show('and says how many are not marked billed yet, and for how much', /<b>4<\/b> not marked billed yet \(\$24\.00\)/.test(outT), outT);
  function btn(attr, sid) { var b = { attrs: {}, disabled: false, textContent: '' }; b.attrs[attr] = sid;
    b.getAttribute = function (k) { return k in b.attrs ? b.attrs[k] : null; };
    return { closest: function (sel) { var m = /button\[([\w-]+)\]/.exec(sel); return m && m[1] in b.attrs ? b : null; }, b: b }; }
  var e1 = btn('data-gobill', 'sA');
  await P.click({ target: e1 });
  var last = POSTS[POSTS.length - 1] || { body: {} };
  show('Mark billed posts one group_night_billed row for that night to /admin/audit, with the amount it covers',
    POSTS.length === 1 && last.path === '/admin/audit' && last.body.action === 'group_night_billed' && last.body.target === 'session:sA' &&
    last.body.detail.cents === 800 && last.body.detail.venue === 'Group pub one' && last.body.detail.night === '2026-09-12', JSON.stringify(POSTS));
  show('and the venue\'s id from HQ\'s own venue list, so the Audit tab\'s venue filter finds the mark (review S7)', last.body.detail.venue_id === G1, JSON.stringify(last.body.detail));
  show('the real API Worker wrote it, with who did it', AUDIT.length === 1 && AUDIT[0].action === 'group_night_billed' && AUDIT[0].actor_label === 'Dean' && AUDIT[0].target === 'session:sA', JSON.stringify(AUDIT));
  html = $fake('goRows').innerHTML;
  show('the list reads the marks back: that night now says Billed, by whom, with an Undo billed button (as Quiet\'s Undo contacted), and no Mark billed',
    /Billed [^<]* by Dean<\/span> <button class="mini" data-gounbill="sA">Undo billed<\/button>/.test(html) && html.indexOf('data-gobill="sA"') < 0, html);
  show('and the Billing badge drops to 3 at once (the kept count was thrown away)', badge() === '3' && JSON.parse(STORE[P.key]).n === 3, badge() + ' ' + STORE[P.key]);
  show('the audit log says it in words', API.sentence(AUDIT[0], 'a venue') === "Marked Group pub one's group night of 2026-09-12 billed ($8.00).", API.sentence(AUDIT[0], 'a venue'));
  var e2 = btn('data-gounbill', 'sA');
  await P.click({ target: e2 });
  last = POSTS[POSTS.length - 1];
  show('Undo billed posts group_night_unbilled for that night, and the night is back with its Mark billed button and in the count',
    last.body.action === 'group_night_unbilled' && last.body.target === 'session:sA' && $fake('goRows').innerHTML.indexOf('data-gobill="sA"') > 0 && badge() === '4',
    JSON.stringify(last) + ' ' + badge());
  show('the undo is in words too', API.sentence(AUDIT[1], 'a venue') === 'Took back "billed" on Group pub one\'s group night of 2026-09-12.', API.sentence(AUDIT[1], 'a venue'));
  LOGIN = 'u-acc';
  await P.click({ target: btn('data-gobill', 'sB') });
  show('an accounts login can mark a night billed', AUDIT.length === 3 && AUDIT[2].actor_label === 'Accounts' && badge() === '3', JSON.stringify(AUDIT[2]));
  show('a venue HQ\'s list does not hold: venue_id is null and the mark is still written', AUDIT[2].detail.venue_id === null && AUDIT[2].target === 'session:sB', JSON.stringify(AUDIT[2].detail));
  LOGIN = 'u-staff'; var before = AUDIT.length;
  var e3 = btn('data-gobill', 'sC');
  await P.click({ target: e3 });
  show('a help desk (staff) login is refused by the Worker: nothing written, the button comes back, and HQ says why',
    AUDIT.length === before && e3.b.disabled === false && e3.b.textContent === 'Mark billed' && /owner and accounts/.test(TOLD.join()) && badge() === '3', TOLD.join());
  var st1 = await API_POST('/admin/audit', { action: 'group_night_unbilled', target: 'session:sB' });
  show('and cannot undo one either', st1.status === 403 && AUDIT.length === before, JSON.stringify(st1));
  var st2 = await API_POST('/admin/audit', { action: 'venue_quiet_contacted', target: 'venue:x' });
  show('control: the same staff login can still mark a quiet venue Contacted', st2.ok === true && AUDIT.length === before + 1, JSON.stringify(st2));
  LOGIN = 'u-owner';
  var st3 = await API_POST('/admin/audit', { action: 'group_night_billed', target: 'venue:' + G1, detail: { cents: 800 } });
  var st4 = await API_POST('/admin/audit', { action: 'group_night_billed', detail: { cents: 800 } });
  show('a mark that does not name a night (session:<id>) is refused, even from the owner', st3.status === 400 && st4.status === 400 && AUDIT.length === before + 1, JSON.stringify([st3, st4]));
  LOGIN = null;
  var st5 = await API_POST('/admin/audit', { action: 'group_night_billed', target: 'session:sD', detail: { cents: 600 } });
  LOGIN = 'u-nobody';
  var st6 = await API_POST('/admin/audit', { action: 'group_night_billed', target: 'session:sD', detail: { cents: 600 } });
  show('not signed in, or not an HQ admin: refused, nothing written', st5.status === 401 && st6.status === 403 && AUDIT.length === before + 1, JSON.stringify([st5, st6]));
  LOGIN = 'u-owner';
  show('both actions are on the API Worker\'s list of marks HQ may write by hand', API.actions.indexOf('group_night_billed') >= 0 && API.actions.indexOf('group_night_unbilled') >= 0);
  POST_ANSWER = { error: 'The server had a problem, so nothing was changed.' }; TOLD = []; var n0 = POSTS.length, q0 = MARKQ.length;
  var e4 = btn('data-gobill', 'sD');
  await P.click({ target: e4 });
  show('a save that fails: the button comes back as Mark billed, HQ says it did not save, and the list is not redrawn as if it had',
    POSTS.length === n0 + 1 && e4.b.disabled === false && e4.b.textContent === 'Mark billed' && /^That did not save: /.test(TOLD[0] || '') && MARKQ.length === q0, TOLD.join());
  TOLD = []; var e5 = btn('data-gounbill', 'sB');
  await P.click({ target: e5 });
  show('an undo that fails: the button comes back as Undo billed (the words it had), and HQ says it did not save',
    e5.b.disabled === false && e5.b.textContent === 'Undo billed' && /^That did not save: /.test(TOLD[0] || ''), e5.b.textContent + ' ' + TOLD.join());
  POST_ANSWER = null;
  CAN = false; n0 = POSTS.length;
  var sb = await P.setBilled(R4.rows[3], true);
  show('HQ never sends a mark from a login that is not owner or accounts', !!sb.error && POSTS.length === n0, JSON.stringify(sb));
  CAN = true;
  MARKS_FAIL = true;
  P.run(); for (w = 0; w < 50; w++) await null;
  html = $fake('goRows').innerHTML; outT = $fake('goOut').innerHTML;
  show('the marks cannot be read: the list still shows, with "?" and no buttons, says why, and the badge goes',
    html.indexOf('<td>?</td>') > 0 && html.indexOf('data-gobill') < 0 && html.indexOf('data-gounbill') < 0 && /Could not read which nights are marked billed/.test(outT) && badge() === '', outT);
  MARKS_FAIL = false;
  show('the click handler is wired to the list', /var g=\$\("goRows"\); if\(g\) g\.addEventListener\("click", goRowsClick\);/.test(HQ));
  show('the CSV says which nights are marked billed', /"Night,Venue,Slug,Plan cap,Players,Over,Amount AUD,Marked billed"/.test(lift(HQ, 'groupOverageCsv')) &&
    /goCovered\(x, goLastMarks\) \? "yes" : "no"/.test(lift(HQ, 'groupOverageCsv')));

  section('7. review of 15 Dec: one save at a time, other windows, escaping');
  MARKS = []; AUDIT = []; STORE = {}; IDS = {}; POSTS = []; LOGIN = 'u-owner'; GOT = R4; BILL.children = [];
  $fake('goMonths').value = '6';
  P.run(); for (w = 0; w < 50; w++) await null;
  STORE[P.key] = JSON.stringify({ n: 9, unsure: false, at: NOWMS }); ASKED = [];
  await P.click({ target: btn('data-gobill', 'sA') });
  show('marking on the 6 month list throws the kept count away and asks the 3 month count again (3, not the kept 9)',
    ASKED.join() === '/admin/group-overage?months=3' && badge() === '3', ASKED.join() + ' ' + badge());
  var hold = null; POST_ANSWER = null; var n1 = POSTS.length;
  var slow = new Promise(function (res) { hold = res; });
  var realPost = API_POST; API_POST = function (p, b) { return slow.then(function () { return realPost(p, b); }); };
  var c1 = P.click({ target: btn('data-gobill', 'sB') }), eSecond = btn('data-gobill', 'sC');
  var c2 = P.click({ target: eSecond }); for (w = 0; w < 20; w++) await null;
  show('a second tap while a save is in flight sends nothing (one save at a time)', POSTS.length === n1 + 1 && eSecond.b.disabled === false, POSTS.length - n1);
  hold(); await c1; await c2; API_POST = realPost;
  await P.click({ target: btn('data-gobill', 'sC') });
  show('once the first save lands, the next tap saves', POSTS.length === n1 + 2 && AUDIT.filter(function (a) { return a.target === 'session:sC'; }).length === 1, POSTS.length - n1);
  $fake('goMonths').value = '3';
  GOT = { ok: true, venues: 1, nights: 1, total_cents: 200, unchecked: 0, rows: [{ session: 'x<b>', venue: 'Pub <i>', slug: 's', night: '2026-09-12', plan_cap: 1, players: 2, over: 1, cents: 200 }] };
  MARKS = [{ action: 'group_night_billed', target: 'session:x<b>', created_at: '2026-09-18T01:00:00.000Z', actor_label: '<script>x</script>', detail: { cents: 200 } }];
  P.run(); for (w = 0; w < 50; w++) await null;
  html = $fake('goRows').innerHTML;
  show('a session id, venue name and login label are escaped in the list (no HTML from the data)',
    html.indexOf('<script>') < 0 && html.indexOf('x<b>') < 0 && html.indexOf('<i>') < 0 && html.indexOf('&lt;script&gt;') > 0 && html.indexOf('data-gounbill="x&lt;b&gt;"') > 0, html);
  GOT = R4;

  section('3c. audit 18 Dec M16: the badge leaves out our own venues\' nights, and a night is its Brisbane date');
  reset('owner');
  DB.vp_sessions.push({ id: 's6', venue_id: G2, opened_at: '2026-09-10T22:30:00.000Z', status: 'finished' });   // 8:30am Fri 11 Sep in Brisbane
  DB.vp_players = DB.vp_players.concat(players('s6', 13));
  var r16 = (await ask(3)).body || {};
  var n16 = (r16.rows || []).filter(function (x) { return x.session === 's6'; })[0] || {};
  show('M16: a night opened at 8:30am Brisbane on 11 Sep is the 11th, not the UTC 10th', n16.night === '2026-09-11', n16);
  var OURS = (new Function('S', 'ownVenue', ['goOurs', 'goBilledMark', 'goCovered', 'groupUnbilledCount'].map(function (f) { return lift(HQ, f); }).join('\n') + '\nreturn groupUnbilledCount;'))(
    { venues: [{ id: G1, slug: 'group-one', name: 'Group pub one' }, { id: G2, slug: 'group-two', name: 'Group pub two' }] },
    function (v) { return v.slug === 'group-two'; });   // Group pub two is marked test (or house)
  var c16 = OURS({ ok: true, unchecked: 0, rows: [{ session: 'a', slug: 'group-one', cents: 400 }, { session: 'b', slug: 'group-two', cents: 200 }] }, { ok: true, by: {} });
  show('M16: a test or house venue\'s night over plan is not counted on the Billing badge', c16 && c16.n === 1 && c16.unsure === false, c16);

  /* Review r1 R1-8: the group nights table and its totals leave our own venues out too, and say how many. */
  var E8 = { goOut: { textContent: '', innerHTML: '' }, goRows: { innerHTML: '' }, goCsv: { style: {} } };
  var draw8 = (new Function('S', 'ownVenue', '$', 'esc', 'goMoney', 'cxWhen', 'var goLast = null, goLastMarks = null;\n' +
    ['goOurs', 'goBilledMark', 'goCovered', 'drawGroupOverage'].map(function (f) { return lift(HQ, f); }).join('\n') +
    '\nreturn function (r, m) { goLast = r; goLastMarks = m; drawGroupOverage(); };'))(
    { venues: [{ id: G1, slug: 'group-one' }, { id: G2, slug: 'group-two' }] }, function (v) { return v.slug === 'group-two'; },
    function (id) { return E8[id]; }, function (x) { return String(x == null ? '' : x); }, function (c) { return '$' + (c / 100).toFixed(2); }, function (x) { return String(x); });
  draw8({ ok: true, venues: 2, unchecked: 0, total_cents: 600, rows: [{ session: 'a', slug: 'group-one', venue: 'Group pub one', night: '2026-09-10', plan_cap: 10, players: 14, over: 4, cents: 400 },
    { session: 'b', slug: 'group-two', venue: 'Group pub two', night: '2026-09-11', plan_cap: 10, players: 11, over: 1, cents: 200 }] }, { ok: true, by: {} });
  show('R1-8: the table leaves the test or house venue\'s night out, the total is $4.00 not $6.00, and it says one was left out',
    E8.goRows.innerHTML.indexOf('Group pub two') === -1 && E8.goRows.innerHTML.indexOf('Group pub one') !== -1 && /\$4\.00/.test(E8.goOut.innerHTML) && !/\$6\.00/.test(E8.goOut.innerHTML)
    && /1 night at test or house venues not shown/.test(E8.goOut.innerHTML), E8.goOut.innerHTML);

  section('4. the Reporting section adds it up');
  var M = (new Function('window', MENU_SRC + '\nreturn window.VPHQMenu;'))({});
  var rep = M.GROUPS.filter(function (g) { return g.id === 'reporting'; })[0];
  show('Reporting counts the Billing tab, and only that', rep && rep.counts.join() === 'billing', rep && rep.counts);

  print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
  if (bad) throw new Error(bad + ' group unbilled count checks failed');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
