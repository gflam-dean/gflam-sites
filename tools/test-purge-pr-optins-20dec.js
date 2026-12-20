/* A CLOSED VENUE'S PURCHASE RAFFLE OPT-INS END WITH ITS PLAYER LIST (playerdata breaker S6, 20 Dec 2026).
   privacy.html:154: "An entrant who asks for offers from the venue joins that venue's list. Entry details are kept for the
   venue's records". privacy.html:162: after a venue closes "we delete the names and contact details on its player list";
   "purchase raffle entries are kept with the venue's records". The 90-day purge blanked the vp_captures copy of a raffle
   opt-in but left vp_purchase_raffle_entrants.marketing_opt_in true, so /account/purchase-raffle-export could hand the old
   opted-in entrants (name, email, mobile) to the same venue row if HQ reopened it. Now the same sweep, for the same
   venues, ends that list membership: marketing_opt_in false, opted_in_at null. The ENTRY (name, phone, email, entries,
   draws, winners) is kept, as the page says. Missing table skipped; a refusal or an opt-in left stops the stamp.
   Notes: ~/venue-enrich/builds/full-audit-20dec/playerdata-s6-promise.md
   RUNS sweepRetention out of the shipped Worker (the harness of tools/test-retention-sweep.js).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-purge-pr-optins-20dec.js */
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
  sbCount = function (env, table, q) { counts.push(table + '?' + q); if (table === 'vp_purchase_raffle_entrants') return Promise.resolve(opts.prLeft || 0); return Promise.resolve(table === 'vp_members' ? (opts.membersHeld || 0) : (opts.stillHeld || 0)); };
  /* The known phones and their consent boxes (migration 202, INBOX 416) are DELETED, by venue. opts.knownMissing: a
     database before 202 (the delete is refused and the table answers no read). */
  deletes = [];
  sbDelete = function (env, table, q) {
    deletes.push({ table: table, q: q });
    if (opts.knownMissing && /^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01'));
    return Promise.resolve();
  };
  if (opts.prMissing) { var _g0 = sbGet; sbGet = function (env, table, q) { if (table === 'vp_purchase_raffle_entrants') return Promise.reject(new Error('42P01')); return _g0(env, table, q); }; }
  if (opts.knownMissing) { var _g = sbGet; sbGet = function (env, table, q) { if (/^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01')); return _g(env, table, q); }; }
  sbPatch = function (env, table, q, body) {
    patches.push({ table: table, q: q, body: body });
    if (opts.patchFails) return Promise.reject(new Error('boom'));
    if (table === 'vp_purchase_raffle_entrants' && (opts.prMissing || opts.prFails)) return Promise.reject(new Error('refused'));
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

/* the missing-table probe is a raw fetch (review r1 M1): PROBE is its status; 0 = the probe itself fails */
var PROBE = 200;
fetch = function () { if (!PROBE) return Promise.reject(new Error('network')); return Promise.resolve({ ok: PROBE === 200, status: PROBE, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function stamped() { return patches.filter(function (p) { return p.table === 'vp_venues' && p.body && p.body.player_data_purged_at; }).map(function (p) { return p.q; }); }
function prPatches() { return patches.filter(function (p) { return p.table === 'vp_purchase_raffle_entrants'; }); }
var DUE = [{ id: 'v_due', name: 'Closed Pub', closed_at: '2026-01-01T00:00:00Z' }];

print('A CLOSED VENUE PAST 90 DAYS: ITS RAFFLE ENTRANTS COME OFF ITS LIST, THE ENTRIES STAY');
var r = run({ venues: DUE, sessions: [{ id: 's1' }] });
var pp = prPatches();
check('one PATCH, this venue\'s opted-in entrants only: the opt-in and its time cleared', pp.length === 1 && pp[0].q === 'venue_id=eq.v_due&marketing_opt_in=is.true' && pp[0].body.marketing_opt_in === false && pp[0].body.opted_in_at === null, pp);
check('...and nothing else on the entry is touched (name, phone, email kept for the record)', pp.length === 1 && Object.keys(pp[0].body).sort().join(',') === 'marketing_opt_in,opted_in_at', pp);
check('nothing is deleted from the raffle tables', deletes.every(function (d) { return !/purchase_raffle/.test(d.table); }), deletes);
check('it looks that no opt-in is left before the stamp', counts.some(function (c) { return c === 'vp_purchase_raffle_entrants?venue_id=eq.v_due&marketing_opt_in=is.true&select=id'; }) && stamped().length === 1, [counts, stamped()]);

print('ONLY THE VENUES THE PURGE ALREADY SELECTS');
r = run({ venues: [] });
check('no venue due: no raffle entrant is touched', prPatches().length === 0, patches);

print('BEFORE THE TABLE, AND WHEN A STEP FAILS');
PROBE = 404;
r = run({ venues: DUE, sessions: [{ id: 's1' }], prMissing: true });
check('no raffle tables (before migration 115): skipped, the purge finishes and stamps', !r.error && stamped().length === 1, [r, stamped()]);
PROBE = 200;
r = run({ venues: DUE, sessions: [{ id: 's1' }], prFails: true });
check('the table is there and the PATCH is refused: the sweep stops, not stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 0;
r = run({ venues: DUE, sessions: [{ id: 's1' }], prMissing: true, prLeft: 7 });
check('review r1 M1: the PATCH fails AND the probe fails (a blip): never "no table", not stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 500;
r = run({ venues: DUE, sessions: [{ id: 's1' }], prMissing: true, prLeft: 7 });
check('the PATCH fails and the probe answers 500: not stamped', !!r.error && stamped().length === 0, [r, stamped()]);
PROBE = 200;
r = run({ venues: DUE, sessions: [{ id: 's1' }], prLeft: 3 });
check('an opt-in left after the PATCH: the sweep stops, not stamped', !!r.error && stamped().length === 0, r);

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('raffle opt-ins: ' + fails + ' failed'); }
