/* THE OLD OPT-IN LIST GOES WITH A CLOSED VENUE'S PLAYER LIST (playerdata breaker S5, 20 Dec 2026).
   vp_marketing_optins (venue_id, name, email, mobile: the venue's old opt-in list, still deleted per person by migration
   253's player delete) was never touched by the 90-day purge, so a closed venue's opted-in players kept their names,
   emails and mobiles there for ever. Now the same sweep deletes that venue's rows, by venue, with the consent boxes
   (purgeKnownPlayers: the same delete, the same "a missing table is skipped", the same look before the stamp).
   Promise and notes: ~/venue-enrich/builds/full-audit-20dec/playerdata-s5-promise.md
   RUNS sweepRetention out of the shipped Worker (the harness of tools/test-retention-sweep.js).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-purge-old-optins-20dec.js */
var src = readFile('venueplay-backend/worker/venueplay-game.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {} };
(0, eval)(src);

var gets, patches, counts, deletes;
function arm(opts) {
  gets = []; patches = [];
  /* OFFSET THEN LIMIT, WITH MAX-ROWS 1000, the way PostgREST does it. The sweep pages its
     reads now, and a fake that ignores offset hands back the same rows for ever, which is
     how four suites in this repo stayed green over a read that stopped at a thousand. */
  function page(all, q) {
    var off = /(?:^|&)offset=(\d+)/.exec(q), lim = /(?:^|&)limit=(\d+)/.exec(q);
    var from = off ? +off[1] : 0, want = Math.min(lim ? +lim[1] : 1000, 1000);
    return all.slice(from, from + want);
  }
  sbGet = function (env, table, q) {
    gets.push(table + '?' + q);
    /* Before migration 233 PostgREST refuses ANY read that names the column, in a filter or in an or=(...). */
    if (table === 'vp_venues' && opts.noClockColumn && /nonpayment_since/.test(q)) return Promise.reject(new Error('42703 column vp_venues.nonpayment_since does not exist'));
    /* opts.table: a REAL venue table, and the fake applies the query's own filters to it the way PostgREST does, so a
       check reads WHO the sweep selects, not what string it sent (section 10). */
    if (table === 'vp_venues' && opts.table) return Promise.resolve(pgFilter(opts.table, q));
    if (table === 'vp_venues' && /nonpayment_since=lt\./.test(q)) return Promise.resolve(opts.nonpaymentVenues || []);
    if (table === 'vp_venues') return Promise.resolve(opts.venues || []);
    if (table === 'vp_sessions' && opts.table) { var vs = /venue_id=eq\.([^&]+)/.exec(q); return Promise.resolve(page((opts.sessionsByVenue || {})[vs ? decodeURIComponent(vs[1]) : ''] || [], q)); }
    if (table === 'vp_sessions') return Promise.resolve(page(opts.sessions || [], q));
    if (table === 'vp_member_rosters') return Promise.resolve(page(opts.rosters || [], q));
    if (table === 'vp_member_draws') return Promise.resolve(page(opts.draws || [], q));
    if (table === 'vp_members' && opts.noContactColumns) return Promise.reject(new Error('42703 column vp_members.email does not exist'));
    return Promise.resolve([]);
  };
  /* The look-before-stamping count. opts.stillHeld says how many players the database
     reports as still holding a contact detail AFTER the update. */
  counts = [];
  sbCount = function (env, table, q) { counts.push(table + '?' + q); if (table === 'vp_marketing_optins') return Promise.resolve(opts.oldLeft || 0); return Promise.resolve(table === 'vp_members' ? (opts.membersHeld || 0) : (opts.stillHeld || 0)); };
  /* The known phones and their consent boxes (migration 202, INBOX 416) are DELETED, by venue. opts.knownMissing: a
     database before 202 (the delete is refused and the table answers no read). */
  deletes = [];
  sbDelete = function (env, table, q) {
    deletes.push({ table: table, q: q });
    if (opts.knownMissing && /^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01'));
    if (opts.oldMissing && table === 'vp_marketing_optins') return Promise.reject(new Error('42P01'));
    if (opts.oldDeleteFails && table === 'vp_marketing_optins') return Promise.reject(new Error('503'));
    return Promise.resolve();
  };
  if (opts.oldMissing) { var _g0 = sbGet; sbGet = function (env, table, q) { if (table === 'vp_marketing_optins') return Promise.reject(new Error('42P01')); return _g0(env, table, q); }; }
  if (opts.knownMissing) { var _g = sbGet; sbGet = function (env, table, q) { if (/^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01')); return _g(env, table, q); }; }
  sbPatch = function (env, table, q, body) {
    patches.push({ table: table, q: q, body: body });
    if (opts.patchFails) return Promise.reject(new Error('boom'));
    /* before migration 200 PostgREST refuses a PATCH naming a column it does not have */
    if (table === 'vp_members' && (opts.noContactColumns || opts.membersRefused) && 'email' in body) return Promise.reject(new Error('502'));
    return Promise.resolve({});
  };
}
/* PostgREST's filters, the ones the sweep uses, applied to rows: col=lt.<time>, col=eq.<v>, col=neq.<v>, col=in.(a,b),
   col=is.null, and or=(a,b) of the same (each term col.op.value). ANY other filter throws, so a new filter in the sweep
   cannot be silently ignored by this fake (the weak-negative trap). select/limit/order/offset are not filters. */
function pgTerm(row, col, op, val) {
  var have = row[col];
  if (!(col in row)) throw new Error('pgFilter: the fixture row has no column ' + col);
  if (op === 'is' && val === 'null') return have === null;
  if (op === 'eq') return have !== null && String(have) === val;
  if (op === 'neq') return have !== null && String(have) !== val;   // SQL: null <> x is not true
  if (op === 'in') return have !== null && val.replace(/^\(|\)$/g, '').split(',').indexOf(String(have)) >= 0;
  if (op === 'lt') return have !== null && Date.parse(have) < Date.parse(val);
  throw new Error('pgFilter: unknown op ' + op);
}
function pgFilter(rows, q) {
  var parts = q.split('&');
  return rows.filter(function (row) {
    return parts.every(function (part) {
      var eqAt = part.indexOf('='), col = part.slice(0, eqAt), rest = decodeURIComponent(part.slice(eqAt + 1));
      if (/^(select|limit|order|offset)$/.test(col)) return true;
      if (col === 'or') {
        var inner = rest.replace(/^\(|\)$/g, ''), terms = [], depth = 0, cur = '';
        for (var i = 0; i < inner.length; i++) { var ch = inner[i]; if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { terms.push(cur); cur = ''; } else cur += ch; }
        terms.push(cur);
        return terms.some(function (t) { var m = /^([a-z_]+)\.([a-z]+)\.(.*)$/.exec(t); if (!m) throw new Error('pgFilter: bad or term ' + t); return pgTerm(row, m[1], m[2], m[3]); });
      }
      var m = /^([a-z]+)\.(.*)$/.exec(rest);
      if (!m) throw new Error('pgFilter: bad filter ' + part);
      return pgTerm(row, col, m[1], m[2]);
    });
  }).map(function (r) { return { id: r.id, name: r.name, closed_at: r.closed_at }; });
}
function run(opts) {
  arm(opts);
  var out = null;
  sweepRetention(opts.switchOn ? { VPB_PURGE_FAILED_CARD: opts.switchOn } : {}).then(function (r) { out = r; }).catch(function (e) { out = { threw: String(e) }; });
  drainMicrotasks();
  return out;
}
var fails = 0, ran = 0;
function check(name, ok, saw) {
  ran++;
  if (ok) print('  ok   ' + name);
  else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; }
}

/* the missing-table probe is a raw fetch (review r1 S1): PROBE is its status; 0 = the probe itself fails */
var PROBE = 200;
fetch = function () { if (!PROBE) return Promise.reject(new Error('network')); return Promise.resolve({ ok: PROBE === 200, status: PROBE, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function stamped() { return patches.filter(function (p) { return p.table === 'vp_venues' && p.body && p.body.player_data_purged_at; }).map(function (p) { return p.q; }); }
function oldDeletes() { return deletes.filter(function (d) { return d.table === 'vp_marketing_optins'; }).map(function (d) { return d.q; }); }
var DUE = [{ id: 'v_due', name: 'Closed Pub', closed_at: '2026-01-01T00:00:00Z' }, { id: 'v_two', name: 'Second Pub', closed_at: '2026-02-01T00:00:00Z' }];

print('A CLOSED VENUE PAST 90 DAYS: ITS ROWS ON THE OLD OPT-IN LIST GO');
var r = run({ venues: DUE, sessions: [{ id: 's1' }] });
check('each purged venue\'s old opt-in rows are deleted, by venue', JSON.stringify(oldDeletes().sort()) === JSON.stringify(['venue_id=eq.v_due', 'venue_id=eq.v_two']), oldDeletes());
check('it looks that none is left before the stamp', counts.some(function (c) { return c === 'vp_marketing_optins?venue_id=eq.v_due&select=id'; }) && stamped().length === 2, [counts, stamped()]);

print('ONLY THE VENUES THE PURGE ALREADY SELECTS');
r = run({ venues: [] });
check('no venue due: the old list is not touched', oldDeletes().length === 0, deletes);

print('BEFORE THE TABLE, AND WHEN A STEP FAILS');
PROBE = 404;
r = run({ venues: DUE, sessions: [{ id: 's1' }], oldMissing: true });
check('no such table: skipped, the purge finishes and stamps', !r.error && stamped().length === 2, [r, stamped()]);
PROBE = 200;
r = run({ venues: DUE, sessions: [{ id: 's1' }], oldDeleteFails: true });
check('the table is there and the delete fails: the sweep stops, nothing stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 0;
r = run({ venues: DUE, sessions: [{ id: 's1' }], oldMissing: true, oldLeft: 5 });
check('review r1 S1: the delete fails AND the probe fails (a blip): never "no table", nothing stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 500;
r = run({ venues: DUE, sessions: [{ id: 's1' }], oldMissing: true, oldLeft: 5 });
check('the delete fails and the probe answers 500: nothing stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 200;
r = run({ venues: DUE, sessions: [{ id: 's1' }], oldLeft: 1 });
check('a row left after the delete: the sweep stops, nothing stamped', !!r.error && stamped().length === 0, r);

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('old opt-ins: ' + fails + ' failed'); }
