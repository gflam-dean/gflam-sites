/* RUNS the product, it does not word-search it. The testing audit of 27 Oct 2026 filed this suite
   as "reads-file" because its scanner looked for load() and this file executes the shipped code
   through (0, eval)(src) instead. Its prove-checks rows break product logic, not strings, and go
   red. Read and checked by hand, 27 Oct 2026 (fix/text-match-suites-27-oct). */
/* The 90-day deletion promise, actually kept.

   privacy.html says in writing: "When a venue's account is closed, its player list is deleted
   within 90 days." Nothing did it. It could not have been written either, because nothing
   recorded WHEN a venue closed.

   The failure mode here is deleting the wrong venue's customers, and there is no undo, so most
   of this file is about what the sweep must REFUSE to touch.

   This RUNS sweepRetention out of the shipped Worker.

   Run:  jsc tools/test-retention-sweep.js
*/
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
  sbCount = function (env, table, q) { counts.push(table + '?' + q); return Promise.resolve(table === 'vp_members' ? (opts.membersHeld || 0) : (opts.stillHeld || 0)); };
  /* The known phones and their consent boxes (migration 202, INBOX 416) are DELETED, by venue. opts.knownMissing: a
     database before 202 (the delete is refused and the table answers no read). */
  deletes = [];
  sbDelete = function (env, table, q) {
    deletes.push({ table: table, q: q });
    if (opts.knownMissing && /^vp_(known_players|player_consents)$/.test(table)) return Promise.reject(new Error('42P01'));
    return Promise.resolve();
  };
  /* the missing-table probe is a raw PostgREST read (review r1 S1, 20 Dec 2026): 404 before migration 202, 200 after */
  fetch = function () { return Promise.resolve({ ok: !opts.knownMissing, status: opts.knownMissing ? 404 : 200, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve([]); } }); };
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

print('the 90-day promise, kept');

/* 1. Nothing due: nothing touched. The ordinary night, and it must be silent. */
var r0 = run({ venues: [] });
check('no venue is due: nothing patched at all', patches.length === 0 && r0.venues === 0, [r0, patches]);

/* 2. WHAT IT ASKS FOR is the whole safety story. Get this query wrong and it empties a
      paying customer's list. */
run({ venues: [] });
var q = gets[0] || '';
check('asks only for venues closed BEFORE the cutoff', /closed_at=lt\./.test(q), q);
/* A DATE ALONE MUST NOT BE ENOUGH, because this delete has no undo. Until 20 Sep 2026 the
   HQ reactivation path forgot to clear closed_at, which left a live customer one failed
   card away from this list: status suspended (non-payment), closed date ancient. The reason
   has to say the account is CLOSED as well. */
/* free_month_ended joined the list on 5 Nov 2026 (INBOX item 33): a prospect paused for want of a card has
   left, and its pause stamps closed_at like every other way of leaving. */
check('and only for venues whose REASON says closed, never non-payment or manual',
      /suspended_reason=in\.\(ended,cancelled,archived,archived_cancelling,free_month_ended\)/.test(q), q);
check('non-payment is not in that list', !/suspended_reason=(eq|in)\.[^&]*(nonpayment|manual)/.test(q) && !/nonpayment_since=lt\./.test(q), q);
/* Review M1 of INBOX 1033 (2 Dec 2026): an 'ended' venue still carrying its failed-card stamp is NOT a closing. */
check('an ended venue counts as closed only with NO failed-card stamp (nonpayment_since null); every other closed reason as before',
      /&or=\(suspended_reason\.neq\.ended,nonpayment_since\.is\.null\)(&|$)/.test(q), q);
check('asks only for SUSPENDED venues', /status=eq\.suspended/.test(q), q);
check('skips venues already purged', /player_data_purged_at=is\.null/.test(q), q);
var days = /const RETENTION_DAYS = (\d+);/.exec(src);
check('the code waits 90 days after a venue closes, as the cancellation email says (the privacy page gives no day count since 21 Nov)', days && days[1] === '90', days && days[1]);

/* 3. A due venue: the people go, the metering stays. */
var r1 = run({ venues: [{ id: 'v1', name: 'The Old Pub', closed_at: '2026-01-01T00:00:00Z' }],
               sessions: [{ id: 's1' }, { id: 's2' }] });
/* DATE OF BIRTH (Jobs 529) is blanked by its OWN patch, so the sweep still works before migration 229; the contact patch is the one these checks read */
function isDobPatch(p) { return p.body && Object.keys(p.body).length === 1 && 'date_of_birth' in p.body; }
/* the profile-link blanking (S3, 20 Dec 2026: known_id, member_id) is its own PATCH, like the date of birth: not the main clear */
function isLinkPatch(p) { return p.body && Object.keys(p.body).sort().join(',') === 'known_id,member_id'; }
var pp = patches.filter(function (p) { return p.table === 'vp_players' && !isDobPatch(p) && !isLinkPatch(p); });
check('DATE OF BIRTH: the players\' dates are blanked too, by the same session filter, in a patch of their own',
  patches.some(function (p) { return p.table === 'vp_players' && isDobPatch(p) && p.body.date_of_birth === null && /session_id=in\.\(s1,s2\)/.test(p.q); }), patches);
check('DATE OF BIRTH: the captures\' dates are blanked by venue',
  patches.some(function (p) { return p.table === 'vp_captures' && isDobPatch(p) && p.body.date_of_birth === null && /venue_id=eq\.v1/.test(p.q); }), patches);
check('DATE OF BIRTH: it LOOKS that none is left before going on', counts.some(function (c) { return /^vp_players\?session_id=in\.\(s1,s2\)&date_of_birth=not\.is\.null/.test(c); }), counts);
check('a due venue: its players are cleared', pp.length === 1, patches);
check('cleared BY SESSION, so it cannot reach another venue', /session_id=in\.\(s1,s2\)/.test(pp[0].q), pp[0].q);
['first_name','last_name','email','mobile','postcode','marketing_optin','marketing_optin_at'].forEach(function (f) {
  check('the person goes: ' + f + ' is nulled', pp[0].body[f] === null, pp[0].body);
});
check('the row itself is NOT deleted, because it is what they were billed on',
  Object.keys(pp[0].body).indexOf('id') === -1 && Object.keys(pp[0].body).indexOf('session_id') === -1, pp[0].body);
/* What the first version LEFT BEHIND, found by audit 20 Sep 2026. */
check('the name the player TYPED goes too', pp[0].body.display_name === 'Player', pp[0].body.display_name);
['ip_hash','device_id','device_hint'].forEach(function (f) {
  check('the device goes: ' + f + ' is nulled', pp[0].body[f] === null, pp[0].body);
});
var cap = patches.filter(function (p) { return p.table === 'vp_captures' && !isDobPatch(p); })[0];
check('captures: marketing_optin is FALSE, not null (the column is NOT NULL, null was refused)',
      cap && cap.body.marketing_optin === false, cap && cap.body);
check('captures: the ip hash goes', cap && cap.body.source_ip_hash === null, cap && cap.body);
check('it LOOKS before stamping: the database is asked who still holds a contact detail',
      counts.length >= 1 && counts.some(function (c) { return /^vp_players\?/.test(c) && /email\.not\.is\.null/.test(c); }), counts);

check('broadcast bingo captures are cleared too, by venue',
  patches.some(function (p) { return p.table === 'vp_captures' && /venue_id=eq\.v1/.test(p.q); }), patches);

check('this venue\'s consent boxes are deleted with it, by venue (migration 202)',
  deletes.some(function (d) { return d.table === 'vp_player_consents' && /venue_id=eq\.v1/.test(d.q); }), deletes);
check('the known phone\'s row is venueplay\'s, not the venue\'s: never deleted by a venue leaving (Dean 16 Nov 2026)',
  !deletes.some(function (d) { return d.table === 'vp_known_players'; }), deletes);
check('and it LOOKS that no consent box is left before stamping',
  counts.some(function (c) { return /^vp_player_consents\?venue_id=eq\.v1/.test(c); }), counts);

/* 4. The record that we did it, in its own column, and closed_at left alone. */
var stamp = patches.filter(function (p) { return p.table === 'vp_venues'; })[0];
check('it is stamped so it does not run again every night', stamp && !!stamp.body.player_data_purged_at, stamp);
check('and closed_at is NOT cleared, or we lose when they closed',
  stamp && !('closed_at' in stamp.body), stamp && stamp.body);
check('the count comes back', r1.venues === 1 && r1.captures === 1, r1);

/* 4b. THE MEMBERS LIST. Never touched before: every club member's name kept for ever. */
var rm = run({ venues: [{ id: 'v1', name: 'The Old Club', closed_at: '2026-01-01T00:00:00Z' }],
               sessions: [], rosters: [{ id: 'r1' }], draws: [{ id: 'd1' }] });
var mem = patches.filter(function (p) { return p.table === 'vp_members'; })[0];
check('members: names are blanked, by roster', !!mem && /roster_id=in\.\(r1\)/.test(mem.q)
      && mem.body.first_name === null && mem.body.last_name === null, mem);
check('members: BLANKED not deleted, the number stays', !!mem && !('member_number' in mem.body), mem && mem.body);
/* WHO WON STAYS (29 Dec 2026): privacy.html keeps "who won" with the venue's records. The venue is still cleared and stamped. */
var res = patches.filter(function (p) { return p.table === 'vp_member_draw_results' || 'winner_name' in p.body; });
check('draw results: who won STAYS, and the venue is still cleared and stamped', res.length === 0 && rm.venues === 1
      && patches.some(function (p) { return p.table === 'vp_venues' && !!p.body.player_data_purged_at; }), [rm, res]);

/* 4b2. MIGRATION 200 (Dean, 16 Nov 2026, Jobs row 445): the member's email, mobile, postcode and offers consent go with the
        names, the list's remembered column headings go, and the database is ASKED afterwards before the venue is stamped. */
['email', 'mobile', 'postcode', 'marketing_optin', 'marketing_optin_at', 'marketing_optin_source', 'note'].forEach(function (f) {
  check('members: ' + f + ' is blanked in the same update as the names', !!mem && f in mem.body && mem.body[f] === null, mem && mem.body);
});
var rmap = patches.filter(function (p) { return p.table === 'vp_member_rosters'; })[0];
check('the remembered column headings (import_map) go, for this venue\'s lists only', !!rmap && rmap.body.import_map === null && /id=in\.\(r1\)/.test(rmap.q), rmap);
var mcount = counts.filter(function (c) { return c.indexOf('vp_members?') === 0; })[0] || '';
check('it LOOKS: the database is asked which members still hold an email, mobile, postcode or name', /roster_id=in\.\(r1\)/.test(mcount) && /email\.not\.is\.null/.test(mcount) && /mobile\.not\.is\.null/.test(mcount) && /postcode\.not\.is\.null/.test(mcount), counts);
var rmh = run({ venues: [{ id: 'v1', name: 'Club', closed_at: '2026-01-01T00:00:00Z' }], sessions: [], rosters: [{ id: 'r1' }], membersHeld: 2 });
check('members still holding a detail after the update: an error, and the venue is NOT stamped', !!(rmh && rmh.error) && !patches.some(function (p) { return p.table === 'vp_venues'; }), [rmh, patches.map(function (p) { return p.table; })]);
var rpre = run({ venues: [{ id: 'v1', name: 'Club', closed_at: '2026-01-01T00:00:00Z' }], sessions: [], rosters: [{ id: 'r1' }], noContactColumns: true });
var mp = patches.filter(function (p) { return p.table === 'vp_members'; });
check('before migration 200 (no email column): the names are still blanked and the venue stamped', mp.length === 2 && !('email' in mp[1].body) && mp[1].body.first_name === null && rpre.venues === 1, [rpre, mp]);
var rref = run({ venues: [{ id: 'v1', name: 'Club', closed_at: '2026-01-01T00:00:00Z' }], sessions: [], rosters: [{ id: 'r1' }], membersRefused: true });
check('a refusal for any OTHER reason (the columns are there): an error, no names-only fallback, not stamped',
      !!(rref && rref.error) && patches.filter(function (p) { return p.table === 'vp_members'; }).length === 1 && !patches.some(function (p) { return p.table === 'vp_venues'; }), [rref, patches.map(function (p) { return p.table; })]);

/* 4c. MORE THAN A THOUSAND SESSIONS. The read was limit=1000 with no order, and the venue
       was stamped as done for ever with the rest untouched. */
var lots = []; for (var i = 0; i < 1300; i++) lots.push({ id: 's' + i });
var rbig = run({ venues: [{ id: 'v1', name: 'Busy', closed_at: '2026-01-01T00:00:00Z' }], sessions: lots });
var touched = {};
patches.filter(function (p) { return p.table === 'vp_players'; }).forEach(function (p) {
  (/in\.\(([^)]*)\)/.exec(p.q) || ['', ''])[1].split(',').forEach(function (id) { touched[id] = 1; });
});
check('1,300 sessions: every one is purged, not the first 1,000', Object.keys(touched).length === 1300, Object.keys(touched).length);

/* 4d. IF THE DATABASE SAYS SOMEBODY IS STILL THERE, DO NOT STAMP. The stamp is permanent. */
var rheld = run({ venues: [{ id: 'v1', name: 'Stuck', closed_at: '2026-01-01T00:00:00Z' }],
                  sessions: [{ id: 's1' }], stillHeld: 3 });
check('players still held after the update: reported as an error', !!(rheld && rheld.error), rheld);
check('and the venue is NOT stamped as purged',
      !patches.some(function (p) { return p.table === 'vp_venues'; }), patches);

/* 5. A venue with no sessions still gets its captures cleared. Broadcast bingo has no session
      at all, so skipping on "no sessions" would leave exactly the bingo data behind. */
var r2 = run({ venues: [{ id: 'v9', name: 'Bingo Only', closed_at: '2026-01-01T00:00:00Z' }], sessions: [] });
check('no sessions: still clears the captures',
  patches.some(function (p) { return p.table === 'vp_captures'; }), patches);
check('no sessions: and does not patch players with an empty list',
  !patches.some(function (p) { return p.table === 'vp_players'; }), patches);

/* 6. A thousand sessions must not become one enormous URL, and half a purge is worse than none. */
var many = []; for (var i = 0; i < 120; i++) many.push({ id: 's' + i });
var r3 = run({ venues: [{ id: 'v1', name: 'Busy', closed_at: '2026-01-01T00:00:00Z' }], sessions: many });
var pcount = patches.filter(function (p) { return p.table === 'vp_players' && !isDobPatch(p) && !isLinkPatch(p); }).length;
check('120 sessions are done in batches, not one giant request', pcount === 3, pcount);
check('and every one of them is accounted for', r3.players === 120, r3.players);

/* 6b. Before migration 202 the two tables do not exist: the sweep carries on and stamps. */
var r5 = run({ venues: [{ id: 'v1', name: 'Old', closed_at: '2026-01-01T00:00:00Z' }], sessions: [{ id: 's1' }], knownMissing: true });
check('before migration 202 the sweep still completes (no known tables to purge)', r5 && r5.venues === 1, r5);

/* 7. It stops rather than carrying on half-done. */
var r4 = run({ venues: [{ id: 'v1', name: 'X', closed_at: '2026-01-01T00:00:00Z' }], sessions: [{ id: 's1' }], patchFails: true });
check('a failed write stops the sweep and reports it', !!r4.error && !r4.threw, r4);
check('and does NOT claim it purged anything', r4.venues === undefined, r4);

/* 8. A FAILED CARD THAT NEVER CAME BACK (INBOX 843, migration 233): the SAME purge, on its own clock, and only a venue
      that is still suspended for non-payment. */
var rnp = run({ switchOn: '1', venues: [], nonpaymentVenues: [{ id: 'vnp', name: 'Dead Card Pub', closed_at: null }], sessions: [{ id: 'sn1' }] });
var npq = gets.filter(function (g) { return /nonpayment_since=lt\./.test(g); })[0] || '';
check('failed card: its own query asks nonpayment_since BEFORE the 90-day cutoff', /nonpayment_since=lt\./.test(npq), npq);
check('failed card: only SUSPENDED venues whose reason is nonpayment, or ended with the stamp still on (review M1)', /status=eq\.suspended/.test(npq) && /suspended_reason=in\.\(nonpayment,ended\)(&|$)/.test(npq), npq);
check('failed card: never one already purged', /player_data_purged_at=is\.null/.test(npq), npq);
/* Open question 21 (kept by INBOX 1032, 2 Dec 2026): the failed card waits 30 days off, THEN its 90 days run: exactly
   30 x 24 hours earlier than the closed venue's cutoff in the same run. */
check('failed card: the cutoff is the closed venue\'s 90-day cutoff less exactly 30 days (q21: the clock after 30 days off)',
      Date.parse(decodeURIComponent((/closed_at=lt\.([^&]+)/.exec(gets[0]) || [])[1] || '')) - Date.parse(decodeURIComponent((/nonpayment_since=lt\.([^&]+)/.exec(npq) || [])[1] || '')) === 30 * 86400000, [gets[0], npq]);
check('failed card: a due venue is purged like a closed one (players blanked by session, stamped)',
      rnp.venues === 1 && patches.some(function (p) { return p.table === 'vp_players' && /session_id=in\.\(sn1\)/.test(p.q) && p.body.email === null; })
      && patches.some(function (p) { return p.table === 'vp_venues' && /id=eq\.vnp/.test(p.q) && !!p.body.player_data_purged_at; }), [rnp, patches]);
check('failed card: closed_at is NOT written by the purge (Your account keeps saying update your card until then)',
      !patches.some(function (p) { return p.table === 'vp_venues' && 'closed_at' in p.body; }), patches);
var rnp0 = run({ switchOn: '1', venues: [], nonpaymentVenues: [] });
check('no failed-card venue is due: nothing touched', patches.length === 0 && rnp0.venues === 0, [rnp0, patches]);
var rdup = run({ switchOn: '1', venues: [{ id: 'vx', name: 'Both', closed_at: '2026-01-01T00:00:00Z' }], nonpaymentVenues: [{ id: 'vx', name: 'Both' }], sessions: [{ id: 's1' }] });
check('a venue named by both lists is purged once', rdup.venues === 1 && patches.filter(function (p) { return p.table === 'vp_venues'; }).length === 1, [rdup, patches]);
/* BEFORE MIGRATION 233 (live since 27 Nov 2026): the closed list now names the column too (review M1), so without it the
   sweep cannot tell a failed card from an owner's ending. It STOPS for the night and deletes nothing: never a guess. */
var rcol = run({ switchOn: '1', venues: [{ id: 'v1', name: 'Closed', closed_at: '2026-01-01T00:00:00Z' }], sessions: [{ id: 's1' }], noClockColumn: true });
check('before migration 233 the sweep stops with an error and touches nothing (it cannot tell a failed card from a closing)', !!rcol.error && !rcol.venues && patches.length === 0 && deletes.length === 0, [rcol, patches]);
var rcol0 = run({ switchOn: '1', venues: [], noClockColumn: true });
check('before 233 with nothing due it says why, and touches nothing', !!rcol0.error && /nonpayment_since/.test(rcol0.error) && patches.length === 0, rcol0);

/* 9. HELD UNTIL DEAN SAYS YES: the switch VPB_PURGE_FAILED_CARD is OFF by default. */
var roff = run({ venues: [], nonpaymentVenues: [{ id: 'vnp', name: 'Dead Card Pub' }, { id: 'vnp2', name: 'Another' }], sessions: [{ id: 'sn1' }] });
check('switch OFF (the default): nothing is purged, nothing patched at all', roff.venues === 0 && patches.length === 0 && deletes.length === 0, [roff, patches]);
check('switch OFF: it COUNTS who would be purged, so the log can say so', roff.nonpayment_held === 2, roff);
var roff2 = run({ switchOn: '0', venues: [{ id: 'v1', name: 'Closed', closed_at: '2026-01-01T00:00:00Z' }], nonpaymentVenues: [{ id: 'vnp', name: 'Dead Card Pub' }], sessions: [{ id: 's1' }] });
check('switch OFF: a closed venue is still purged exactly as before, the failed-card one is not',
      roff2.venues === 1 && roff2.nonpayment_held === 1 && !patches.some(function (p) { return /vnp/.test(p.q); }), [roff2, patches]);
['true', '1 ', ' 1', 'yes', '01', ''].forEach(function (val) {
  var rv = run({ switchOn: val, venues: [], nonpaymentVenues: [{ id: 'vnp', name: 'Dead Card Pub' }], sessions: [{ id: 'sn1' }] });
  check("switch value '" + val + "' keeps the purge OFF (only exactly '1' turns it on)", rv.venues === 0 && patches.length === 0 && rv.nonpayment_held === 1, rv);
});
var ron = run({ switchOn: '1', venues: [], nonpaymentVenues: [{ id: 'vnp', name: 'Dead Card Pub' }], sessions: [{ id: 'sn1' }] });
check('switch ON: the failed-card venue is purged and nothing is held', ron.venues === 1 && !ron.nonpayment_held, ron);
var cut = Date.parse(decodeURIComponent(/nonpayment_since=lt\.([^&]+)/.exec(gets.filter(function (g) { return /nonpayment_since=lt\./.test(g); })[0])[1]));
var want = Date.now() - (30 + 90) * 86400000;
check('switch ON: only a stamp STRICTLY OLDER than (30 + 90) x 24 hours is asked for (lt, cutoff within a minute of now minus 120 days)', Math.abs(cut - want) < 60000, [cut, want]);
check('the cron logs the held count', /failed-card venue\(s\) past 90 days, NOT purged/.test(src), 'log line');

/* 10. WHO IS ACTUALLY SELECTED (review M1 of INBOX 1033, 2 Dec 2026). A failed card that Stripe gave up on becomes 'ended'
       with closed_at, like an owner's own ending, but keeps its nonpayment_since stamp. It was purged by the CLOSED list 90
       days after Stripe gave up, with VPB_PURGE_FAILED_CARD OFF. Here the fake database applies the sweep's own filters to
       a real table, and the checks count exactly whose players went: positive controls first (an owner's ending and the
       other closed reasons are STILL purged at 90 days, exactly as before), then the failed card held. */
function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString(); }
function V(id, status, reason, closedDays, npDays, purged) {
  return { id: id, name: id, status: status, suspended_reason: reason, closed_at: closedDays == null ? null : daysAgo(closedDays),
           nonpayment_since: npDays == null ? null : daysAgo(npDays), player_data_purged_at: purged ? daysAgo(1) : null };
}
var TABLE = [
  V('own_due',   'suspended', 'ended',     100, null),        // the owner ended it 100 days ago: purged (positive control)
  V('own_wait',  'suspended', 'ended',      80, null),        // the owner ended it 80 days ago: not yet
  V('own_done',  'suspended', 'ended',     100, null, true),  // already purged: never again
  V('cx_due',    'suspended', 'cancelled', 100, null),        // other closed reasons: unchanged (positive controls)
  V('arch_due',  'suspended', 'archived',  100, null),
  V('fmx_due',   'suspended', 'free_month_ended', 100, null),
  V('fc_old',    'suspended', 'ended',      95, 125),         // failed card, Stripe ended it 95 days ago, off 125 days: q21 due
  V('fc_young',  'suspended', 'ended',     100, 110),         // failed card ended 100 days ago, off 110 days: NOT due even with the switch on
  V('np_old',    'suspended', 'nonpayment', null, 125),       // failed card still unpaid, off 125 days
  V('np_young',  'suspended', 'nonpayment', null, 100),       // off 100 days: inside q21's 30 + 90
  V('live',      'active',    null,        null, null)        // a paying venue
];
var SBV = {}; TABLE.forEach(function (v) { SBV[v.id] = [{ id: 's_' + v.id + '_1' }, { id: 's_' + v.id + '_2' }]; });
function purgedSet() {
  var out = {};
  patches.forEach(function (p) {
    if (p.table === 'vp_venues' && p.body.player_data_purged_at) { var m = /id=eq\.([^&]+)/.exec(p.q); if (m) out[decodeURIComponent(m[1])] = (out[decodeURIComponent(m[1])] || 0) + 1; }
  });
  return out;
}
function playerSessions() {
  var ids = {};
  patches.forEach(function (p) {
    if (p.table === 'vp_players' && !isDobPatch(p) && p.body.email === null) (/session_id=in\.\(([^)]*)\)/.exec(p.q) || ['', '']).slice(1)[0].split(',').forEach(function (x) { if (x) ids[decodeURIComponent(x)] = 1; });
  });
  return Object.keys(ids).sort();
}
function venuesOf(sessions) { var o = {}; sessions.forEach(function (x) { o[x.replace(/^s_|_\d+$/g, '')] = 1; }); return Object.keys(o).sort(); }

var r10off = run({ table: TABLE, sessionsByVenue: SBV });
var off10 = purgedSet(), offS = playerSessions();
check('M1 switch OFF: EXACTLY 4 venues purged, the owner ending due at 90 days and the 3 other closed reasons (positive controls), each stamped once',
      JSON.stringify(Object.keys(off10).sort()) === JSON.stringify(['arch_due', 'cx_due', 'fmx_due', 'own_due']) && Object.keys(off10).every(function (k) { return off10[k] === 1; }) && r10off.venues === 4, [r10off, off10]);
check('M1 switch OFF: EXACTLY their 8 sessions\' players blanked (2 each), none from any other venue',
      offS.length === 8 && JSON.stringify(venuesOf(offS)) === JSON.stringify(['arch_due', 'cx_due', 'fmx_due', 'own_due']), offS);
check('M1 switch OFF: the failed card Stripe ENDED is NOT purged (its players untouched), though it ended 95 days ago',
      !off10.fc_old && !offS.some(function (x) { return /^s_fc_/.test(x); }) && !deletes.some(function (d) { return /fc_/.test(d.q); }), [off10, offS]);
check('M1 switch OFF: it is COUNTED as held with the still-unpaid one (exactly 2: fc_old + np_old; the young ones are not due)', r10off.nonpayment_held === 2, r10off);
check('M1 switch OFF: consent boxes deleted for exactly the 4 purged venues',
      JSON.stringify(deletes.filter(function (d) { return d.table === 'vp_player_consents'; }).map(function (d) { return decodeURIComponent((/venue_id=eq\.([^&]+)/.exec(d.q) || ['', ''])[1]); }).sort()) === JSON.stringify(['arch_due', 'cx_due', 'fmx_due', 'own_due']), deletes);

var r10on = run({ switchOn: '1', table: TABLE, sessionsByVenue: SBV });
var on10 = purgedSet(), onS = playerSessions();
check('M1 switch ON: EXACTLY 6 venues purged: the same 4 plus the two failed cards off more than 30 + 90 days (fc_old, np_old)',
      JSON.stringify(Object.keys(on10).sort()) === JSON.stringify(['arch_due', 'cx_due', 'fc_old', 'fmx_due', 'np_old', 'own_due']) && Object.keys(on10).every(function (k) { return on10[k] === 1; }) && r10on.venues === 6 && !r10on.nonpayment_held, [r10on, on10]);
check('M1 switch ON: EXACTLY 12 sessions\' players blanked; a failed card ended 100 days ago but off only 110 days is NOT purged (q21: 30 + 90 from the switch-off)',
      onS.length === 12 && !onS.some(function (x) { return /^s_(fc_young|np_young|own_wait|own_done|live)_/.test(x); }), onS);

print(fails ? ('FAILED ' + fails) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) { throw new Error('retention: ' + fails + ' failed'); }
