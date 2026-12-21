/* THE 90-DAY PURGE ALSO CUTS THE LINK BACK TO THE PERSON (playerdata breaker S3, 20 Dec 2026).
   sweepRetention blanked a closed venue's players' and sign-ups' names and contacts but kept vp_players.known_id and
   member_id, and vp_captures.known_id and member_id: every blanked row still pointed at the person's venueplay profile
   (first name, mobile) or the club's member row, so "this person played at this closed venue on these nights" stayed
   answerable. Now the same venues, the same rows, the same night: known_id and member_id are blanked too, and looked at
   before the venue is stamped. Before migrations 200 / 215 (no such column) it is skipped, as the date of birth is.
   Promise and notes: ~/venue-enrich/builds/full-audit-20dec/playerdata-s3-promise.md
   RUNS sweepRetention out of the shipped Worker (the harness of tools/test-retention-sweep.js).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-purge-profile-link-20dec.js */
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
  sbCount = function (env, table, q) { counts.push(table + '?' + q); if (/(known_id|member_id)\.not\.is\.null/.test(q)) return Promise.resolve(opts.linksHeld || 0); return Promise.resolve(table === 'vp_members' ? (opts.membersHeld || 0) : (opts.stillHeld || 0)); };
  /* The known phones and their consent boxes (migration 202, INBOX 416) are DELETED, by venue. opts.knownMissing: a
     database before 202 (the delete is refused and the table answers no read). */
  deletes = [];
  sbDelete = function (env, table, q) {
    deletes.push({ table: table, q: q });
    if (opts.knownMissing && /^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01'));
    return Promise.resolve();
  };
  if (opts.knownMissing) { var _g = sbGet; sbGet = function (env, table, q) { if (/^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01')); return _g(env, table, q); }; }
  sbPatch = function (env, table, q, body) {
    patches.push({ table: table, q: q, body: body });
    if (opts.patchFails) return Promise.reject(new Error('boom'));
    /* before migrations 200 / 215 PostgREST refuses a PATCH naming member_id / known_id */
    if (opts.linksRefused && ('known_id' in body || 'member_id' in body)) return Promise.reject(new Error('400'));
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

var PROBE = 0;   // the status the column probe answers (400 = the column is not there)
fetch = function () { return Promise.resolve({ ok: PROBE === 200, status: PROBE || 500, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
function linkPatches(table) { return patches.filter(function (p) { return p.table === table && ('known_id' in p.body || 'member_id' in p.body); }); }
function stamped() { return patches.filter(function (p) { return p.table === 'vp_venues' && p.body && p.body.player_data_purged_at; }).map(function (p) { return p.q; }); }
var DUE = [{ id: 'v_due', name: 'Closed Pub', closed_at: '2026-01-01T00:00:00Z' }];
var SESS = [{ id: 's1' }, { id: 's2' }];

print('A CLOSED VENUE PAST 90 DAYS: THE LINKS GO WITH THE NAMES');
PROBE = 200;
var r = run({ venues: DUE, sessions: SESS });
var lp = linkPatches('vp_players'), lc = linkPatches('vp_captures');
check('its players\' rows lose known_id and member_id (blanked, the rows kept)', lp.length === 1 && lp[0].body.known_id === null && lp[0].body.member_id === null && /session_id=in\.\(s1,s2\)/.test(lp[0].q), lp);
check('its sign-ups lose known_id and member_id', lc.length === 1 && lc[0].body.known_id === null && lc[0].body.member_id === null && lc[0].q === 'venue_id=eq.v_due', lc);
check('the venue is stamped after the links are looked at and gone', !r.error && stamped().length === 1 && counts.some(function (c) { return /vp_players\?session_id=in\.\(s1,s2\)&or=\(known_id\.not\.is\.null,member_id\.not\.is\.null\)/.test(c); }), [r, counts]);
check('nothing else is in those PATCHes (no row deleted, no other column)', lp.concat(lc).every(function (p) { return Object.keys(p.body).sort().join(',') === 'known_id,member_id'; }), lp.concat(lc));

print('ONLY THE VENUES THE PURGE ALREADY SELECTS');
r = run({ venues: [] });
check('no venue due: no link is touched anywhere', linkPatches('vp_players').length === 0 && linkPatches('vp_captures').length === 0 && patches.length === 0, patches);

print('BEFORE THE COLUMNS EXIST, AND WHEN A STEP FAILS');
PROBE = 400;
r = run({ venues: DUE, sessions: SESS, linksRefused: true });
check('before migrations 200 / 215 (the column is not there): skipped, the purge finishes and stamps', !r.error && stamped().length === 1, [r, stamped()]);
PROBE = 200;
r = run({ venues: DUE, sessions: SESS, linksRefused: true });
check('the column is there and the blanking is refused: the sweep stops, the venue is NOT stamped (tomorrow tries again)', !!r.error && stamped().length === 0, [r, stamped()]);
r = run({ venues: DUE, sessions: SESS, linksHeld: 2 });
check('a link still there after the update: the sweep stops, NOT stamped', !!r.error && /link/.test(r.error) && stamped().length === 0, r);

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('purge links: ' + fails + ' failed'); }
