/* RUNS the product, it does not word-search it. The testing audit of 27 Oct 2026 filed this suite
   as "reads-file" because its scanner looked for load() and this file executes the shipped code
   through (0, eval)(src) instead. Its prove-checks rows break product logic, not strings, and go
   red. Read and checked by hand, 27 Oct 2026 (fix/text-match-suites-27-oct). */
/* A FAILED PAGE MUST NOT LOOK LIKE THE END OF THE LIST.

   vpaSelectAll used to be built on vpaSelect, which returns [] on any non-2xx. A paging loop
   reads [] as "no more pages", so a single transient Supabase error halfway through an opt-in
   export handed the venue a SHORT copy of its own customer list and said nothing. Before this
   fix the export returned 1 person out of 1500 and reported success.

   This RUNS vpaSelectAll and vpaOptinCsv out of the shipped Worker, against a fetch stub that
   honours limit and offset the way PostgREST does, and that can be told to fail one page.

   Run:  jsc tools/test-optin-fails-closed.js
*/
var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {} };
(0, eval)(src);

var ENV = { SUPABASE_URL: 'https://db.test' };
var VENUES = [{ id: 'v1', name: 'The Wellshot' }];

function person(i) {
  return { venue_id: 'v1', first_name: 'P' + i, last_name: 'Smith', email: 'p' + i + '@x.com',
           mobile: null, postcode: null, opted_in_at: '2026-09-17T00:00:00Z' };
}

/* The server's own max-rows must sit BELOW the page size the code asks for, or this suite
   cannot fail. It used to be 1000 against a requested 1000, so pages came back FULL and the
   one arrangement the function exists to survive was never set up: a mutant that breaks on a
   short page still returned all 2500 and stayed green. At 400 against a requested 1000 EVERY
   page is short, which is what Supabase actually does. */
var SERVER_MAX = 400;
var calls;

function armFetch(rows, failPage) {
  calls = 0;
  fetch = function (url) {
    var page = calls++;
    var off = /[?&]offset=(\d+)/.exec(url), lim = /[?&]limit=(\d+)/.exec(url);
    var start = off ? parseInt(off[1], 10) : 0;
    var size = Math.min(lim ? parseInt(lim[1], 10) : rows.length, SERVER_MAX);
    if (failPage !== undefined && page === failPage) {
      return Promise.resolve({ ok: false, status: 503,
        text: function () { return Promise.resolve('upstream timeout'); },
        json: function () { return Promise.resolve([]); } });
    }
    var slice = rows.slice(start, start + size);
    return Promise.resolve({ ok: true, status: 200,
      text: function () { return Promise.resolve(''); },
      json: function () { return Promise.resolve(slice); } });
  };
}

function settle(p) {
  var out = { done: false };
  p.then(function (r) { out.done = true; out.value = r; },
         function (e) { out.done = true; out.threw = String(e); });
  drainMicrotasks();
  return out;
}

var fails = 0, ran = 0;
function check(name, ok, saw) {
  ran++;
  if (ok) print('  ok   ' + name);
  else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; }
}

print('a failed page is not the end of the list');

/* 1. The happy path still pages all the way through a list longer than the server's cap. */
var many = []; for (var i = 0; i < 2500; i++) many.push(person(i));
armFetch(many);
var r1 = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=eq.v1'));
check('pages past the 1000-row server cap and returns every row',
      !r1.threw && r1.value && r1.value.length === 2500, r1.threw || (r1.value || []).length);

/* 2. EVERY page is short here: 1000 asked for, 400 given. Stopping on a short page would
      return 400 and call it the whole list. */
check('does not mistake a short page for the last page',
      !r1.threw && r1.value.length > SERVER_MAX, (r1.value || []).length);
check('asked for more than the server gives, and still got everything',
      !r1.threw && r1.value.length === 2500 && SERVER_MAX < 1000,
      'max ' + SERVER_MAX + ', got ' + ((r1.value || []).length));

/* 2b. A list that never ends must THROW at the page cap, not hand back what it has.
       The guard used to ask "was the last page full?", which is unanswerable when every
       page is short, so the cap truncated in silence. */
var endless = 0;
fetch = function () {
  endless++;
  var slice = [];
  for (var i = 0; i < SERVER_MAX; i++) slice.push(person(i));
  return Promise.resolve({ ok: true, status: 200,
    text: function () { return Promise.resolve(''); },
    json: function () { return Promise.resolve(slice); } });
};
var r2b = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=eq.v1'));
check('a list that never ends throws at the page cap instead of truncating quietly',
      !!r2b.threw && /page cap/.test(r2b.threw), r2b.threw || (r2b.value || []).length);

/* 2c. A list that ends EXACTLY on a page boundary is complete, not an error. At a cap of 40
       an export of exactly 40,000 rows used to throw on a perfectly good list. */
var exact = [];
for (var e = 0; e < SERVER_MAX * 3; e++) exact.push(person(e));
armFetch(exact);
var r2c = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=eq.v1'));
check('a list ending exactly on a page boundary is returned, not refused',
      !r2c.threw && r2c.value && r2c.value.length === SERVER_MAX * 3,
      r2c.threw || (r2c.value || []).length);

/* 3. THE BUG. One page fails mid-list. It must throw, not return a short list. */
armFetch(many, 1);
var r3 = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=eq.v1'));
check('a non-2xx page THROWS instead of reading as no-more-pages', !!r3.threw, r3.value ? r3.value.length : r3.threw);
check('and the error names the table, the status and where it stopped',
      !!r3.threw && /v_vp_player_optins/.test(r3.threw) && /503/.test(r3.threw) && /offset/.test(r3.threw), r3.threw);

/* 4. The very first page failing must throw too, not return an empty list that reads as
      "this venue has no opt-ins". An empty file is at least noticeable; a wrong one is not. */
armFetch(many, 0);
var r4 = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=eq.v1'));
check('the first page failing throws rather than looking like an empty venue', !!r4.threw, r4.value);

/* 5. The export as a whole refuses rather than handing over a short customer list. */
armFetch(many, 1);
var r5 = settle(vpaOptinCsv(ENV, VENUES));
check('the opt-in export refuses rather than producing a short CSV',
      !!r5.threw || (r5.value && r5.value.count === 2500),
      r5.threw || (r5.value && r5.value.count));

/* 6. The export orders by more than opted_in_at, or offset paging can skip a row when
      timestamps tie. */
var sawUrl = '';
armFetch(many);
fetch = (function (inner) {
  return function (url) { if (!sawUrl) sawUrl = String(url); return inner(url); };
})(fetch);
settle(vpaOptinCsv(ENV, VENUES));
check('the export asks for a total order, not just opted_in_at',
      /order=opted_in_at\.desc%2Cemail\.asc|order=opted_in_at\.desc,email\.asc/.test(sawUrl), sawUrl.slice(0, 260));

/* 7. A TOTAL ORDER, NOT JUST A LONGER ONE (30 Nov 2026, review of final4 section 2, migration 246).
      v_vp_player_optins is a UNION ALL of players and captures. opted_in_at, email and mobile can ALL tie (the same
      person as a player and a capture, or two people who gave neither an email nor a mobile), and Postgres may hand
      tied rows back in a different order on each page's query. This fake does the worst case of that on purpose: it
      sorts by the order= it is asked for, and inside a run of rows the order cannot tell apart it rotates the run so
      the SAME row sits at whatever offset is asked for (a different plan per query). A total order has no such run,
      so it cannot be fooled. It also refuses a column the view does not have (42703), as PostgREST does. Fixture rows are made up; no real
      person is in them. */
var T = '2026-11-20T09:00:00Z';
var VIEW_NEW = ['venue_id', 'first_name', 'last_name', 'email', 'mobile', 'postcode', 'opted_in_at', 'date_of_birth', 'src', 'row_id'];
var VIEW_OLD = VIEW_NEW.slice(0, 8);
function vrow(src, id, first, email, at) {
  return { venue_id: 'v1', first_name: first, last_name: 'Test', email: email, mobile: null, postcode: null,
           opted_in_at: at, date_of_birth: null, src: src, row_id: id };
}
var tieCalls;
function armTieFetch(rows, viewCols) {
  tieCalls = 0;
  fetch = function (url) {
    url = String(url);
    tieCalls++;
    var table = /\/rest\/v1\/([a-z_]+)\?/.exec(url)[1];
    var q = url.slice(url.indexOf('?') + 1).split('&');
    var P = {};
    q.forEach(function (kv) { var i = kv.indexOf('='); P[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    var reply = function (ok, status, body) {
      return Promise.resolve({ ok: ok, status: status,
        text: function () { return Promise.resolve(JSON.stringify(body)); },
        json: function () { return Promise.resolve(body); } });
    };
    if (table !== 'v_vp_player_optins') return reply(true, 200, []);   // the coaster and held-back reads: nothing here
    var order = (P.order || '').split(',').filter(Boolean).map(function (o) { var b = o.split('.'); return { c: b[0], d: b[1] }; });
    var named = (P.select || '').split(',').concat(order.map(function (o) { return o.c; }));
    for (var k = 0; k < named.length; k++) {
      if (named[k] && viewCols.indexOf(named[k]) < 0) return reply(false, 400, { code: '42703', message: 'column does not exist' });
    }
    var cmp = function (a, b) {
      for (var j = 0; j < order.length; j++) {
        var x = a[order[j].c], y = b[order[j].c], desc = order[j].d === 'desc';
        if (x === y) continue;
        if (x == null) return desc ? -1 : 1;              // PostgREST: asc nulls last, desc nulls first
        if (y == null) return desc ? 1 : -1;
        return (x < y ? -1 : 1) * (desc ? -1 : 1);
      }
      return 0;
    };
    var sorted = rows.map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return cmp(a.r, b.r) || a.i - b.i; }).map(function (o) { return o.r; });
    var off = parseInt(P.offset || '0', 10), lim = Math.min(parseInt(P.limit || '1000', 10), SERVER_MAX);
    for (var k0 = 0; k0 < sorted.length; ) {            // each run the order cannot split: rotate it so its first
      var k1 = k0 + 1;                                    // row lands at the offset this query asked for
      while (k1 < sorted.length && cmp(sorted[k0], sorted[k1]) === 0) k1++;
      var m = k1 - k0;
      if (m > 1 && off >= k0 && off < k1) {
        var run = sorted.slice(k0, k1), sh = off - k0;
        for (var q2 = 0; q2 < m; q2++) sorted[k0 + q2] = run[(q2 - sh + m) % m];
      }
      k0 = k1;
    }
    var sel = (P.select || '').split(',');
    return reply(true, 200, sorted.slice(off, off + lim).map(function (r) {
      var o = {}; sel.forEach(function (c) { o[c] = r[c]; }); return o; }));
  };
}
function idsOnce(list, want) {
  var n = {}; list.forEach(function (r) { n[r.row_id] = (n[r.row_id] || 0) + 1; });
  return want.every(function (id) { return n[id] === 1; }) && list.length === want.length;
}

/* The order the shipped export asks for, read off its own request. */
var exportOrder = '';
armTieFetch([vrow('player', 'a1', 'Ann', 'same@example.invalid', T)], VIEW_NEW);
fetch = (function (inner) {
  return function (url) { var m = /[?&]order=([^&]+)/.exec(String(url));
    if (!exportOrder && /v_vp_player_optins/.test(String(url)) && m) exportOrder = decodeURIComponent(m[1]); return inner(url); };
})(fetch);
settle(vpaOptinCsv(ENV, VENUES));
check('the export orders the view by a unique key last (src, then row_id)', /,src\.asc,row_id\.asc$/.test(exportOrder), exportOrder);

/* 7a. The fake can show the fault: the old order, page size 1, two rows identical but for src and row_id. */
SERVER_MAX = 1;
var pair = [vrow('player', 'a1', 'Ann', 'same@example.invalid', T), vrow('capture', 'b2', 'Ann', 'same@example.invalid', T)];
armTieFetch(pair, VIEW_NEW);
var r7a = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=in.(v1)&select=row_id&order=opted_in_at.desc,email.asc,mobile.asc', 1));
var r7aIds = (r7a.value || []).map(function (r) { return r.row_id; });
check('the fake reproduces the fault: the old order repeats one tied row and skips the other at a page of 1',
      !r7a.threw && r7aIds.length === 2 && r7aIds[0] === r7aIds[1], r7a.threw || r7aIds);

/* 7b. The shipped order over the same pair: each row exactly once. */
armTieFetch(pair, VIEW_NEW);
var r7b = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=in.(v1)&select=row_id&order=' + exportOrder, 1));
check('the shipped order returns each tied row exactly once at a page of 1',
      !r7b.threw && idsOnce(r7b.value || [], ['a1', 'b2']), r7b.threw || (r7b.value || []).map(function (r) { return r.row_id; }));

/* 7c. Two PLAYERS who tie on everything but row_id (same src): src alone is not enough, row_id must be there. Plus
       untied rows around them, read at pages of 1 and 2. */
var crowd = [vrow('player', 'p3', 'Cat', null, T), vrow('player', 'p4', 'Dot', null, T), vrow('capture', 'c5', 'Eve', null, T),
             vrow('player', 'p6', 'Fay', 'fay@example.invalid', '2026-11-21T09:00:00Z'),
             vrow('capture', 'c7', 'Gus', 'gus@example.invalid', '2026-11-19T09:00:00Z'), vrow('player', 'p8', 'Hal', null, null)];
var everyId = crowd.map(function (r) { return r.row_id; });
[1, 2].forEach(function (ps) {
  SERVER_MAX = ps;
  armTieFetch(crowd, VIEW_NEW);
  var rc = settle(vpaSelectAll(ENV, 'v_vp_player_optins', 'venue_id=in.(v1)&select=row_id&order=' + exportOrder, ps));
  check('three-way tie plus untied rows: every row exactly once at a page of ' + ps,
        !rc.threw && idsOnce(rc.value || [], everyId), rc.threw || (rc.value || []).map(function (r) { return r.row_id; }));
});

/* 7d. THE EXPORT ITSELF, server max-rows 1: three people who tie on time, email and mobile (none given) are three
       people in the file, not two with one of them twice. Dedup keys them by name, so a repeat collapses and a skip
       is a person missing from the venue's list. */
SERVER_MAX = 1;
armTieFetch(crowd, VIEW_NEW);
var r7d = settle(vpaOptinCsv(ENV, VENUES));
var csv7 = (r7d.value && r7d.value.csv) || '';
var once = function (name) { return csv7.split('\n').filter(function (l) { return l.split(',')[1] === name; }).length === 1; };
check('the paged export has every tied person exactly once (6 people, 6 rows)',
      !r7d.threw && r7d.value.count === 6 && ['Cat', 'Dot', 'Eve', 'Fay', 'Gus', 'Hal'].every(once),
      r7d.threw || (r7d.value && r7d.value.count));

/* 7e. DEPLOY ORDER. Before migration 246 the view has no src or row_id: the export must be REFUSED (an error the
       venue sees), never a short or empty list handed over as if complete. */
armTieFetch(crowd, VIEW_OLD);
var r7e = settle(vpaOptinCsv(ENV, VENUES));
check('before migration 246 is live the export is refused, never a short list', !!r7e.threw && /400/.test(r7e.threw),
      r7e.threw || (r7e.value && r7e.value.count));
armTieFetch(crowd, VIEW_OLD);
var r7f = settle(vpaOptinCsv(ENV, VENUES, { withDob: true }));
check('and the venue\'s own download (with date of birth) is refused the same way', !!r7f.threw && /400/.test(r7f.threw),
      r7f.threw || (r7f.value && r7f.value.count));
SERVER_MAX = 400;

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('optin fails closed: ' + fails + ' failed'); }
