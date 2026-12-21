/* A DELETED COASTER LEAD TAKES ITS CONTACTS WITH IT (playerdata breaker S4, 20 Dec 2026).
   At a venue with no venueplay account, a Coaster Trivia player's first name and mobile go to vp_coaster_contacts, kept
   "for that venue's scores only" (privacy.html:155). The nightly coaster sweep deletes an unverified lead venue once its
   board time is over (vp_coaster_venues row and its rounds), but left its contacts: a first name and a mobile kept for ever
   for scores that no longer exist. Now the same sweep, for the same lead and nothing else, deletes that lead's contacts
   FIRST (by coaster_venue_id and by its board 'c:<id>'), then its rounds, then the lead. A failed delete stops there: the
   lead stays and tomorrow tries again. Before migration 198 (no contacts table) the lead is swept exactly as before.
   Contacts of a verified lead, a switched coaster venue or a venueplay venue are never touched.
   RUNS sweepCoasterPlays out of the shipped Worker (the (0, eval) harness of tools/test-retention-sweep.js).
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-purge-coaster-contacts-20dec.js */
var src = readFile('venueplay-backend/worker/venueplay-game.js')
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
console = { log: function () {}, error: function () {} };
(0, eval)(src);

var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
var NOW = Date.parse('2026-12-20T00:00:00Z');
var OLD = '66666666-6666-4666-8666-666666666666', KEEP = '77777777-7777-4777-8777-777777777777', OK = '88888888-8888-4888-8888-888888888888';
var DBX, deletes, FAIL_DELETE = null, MISSING_CONTACTS = false, PROBE = 200;
/* every real sbDelete failure is dbError(): an httpError with status 502 (review r1 M1): the fakes fail the same way */
function dbErr(m) { var e = new Error(m); e.status = 502; return e; }
/* the missing-table probe is a raw fetch: PROBE is its status (404 = no such table), 0 = the probe itself fails */
fetch = function () { if (!PROBE) return Promise.reject(new Error('network')); return Promise.resolve({ ok: PROBE === 200, status: PROBE, text: function () { return Promise.resolve(PROBE === 404 ? '{"code":"PGRST205"}' : ''); }, json: function () { return Promise.resolve([]); } }); };
function world() {
  deletes = []; FAIL_DELETE = null; MISSING_CONTACTS = false; PROBE = 200;
  DBX = {
    vp_coaster_venues: [
      { id: OLD, kind: 'lead', lead_status: 'unverified', venue_id: null, board_until: '2026-12-01T00:00:00Z' },   // due
      { id: KEEP, kind: 'lead', lead_status: 'unverified', venue_id: null, board_until: '2027-01-30T00:00:00Z' },  // board still on
      { id: OK, kind: 'lead', lead_status: 'verified', venue_id: null, board_until: '2026-12-01T00:00:00Z' }],     // verified: kept
    vp_coaster_contacts: [
      { id: 'cc1', board: 'c:' + OLD, coaster_venue_id: OLD, first_name: 'Amy', mobile: '+61412000001' },
      { id: 'cc2', board: 'c:' + OLD, coaster_venue_id: null, first_name: 'Bo', mobile: '+61412000002' },
      { id: 'cc3', board: 'c:' + KEEP, coaster_venue_id: KEEP, first_name: 'Cy', mobile: '+61412000003' },
      { id: 'cc4', board: 'c:' + OK, coaster_venue_id: OK, first_name: 'Di', mobile: '+61412000004' }],
    vp_coaster_plays: [] };
}
function col(t) { return DBX[t] || []; }
function matches(row, q) {
  return q.split('&').every(function (part) {
    var i = part.indexOf('='), c = part.slice(0, i), v = decodeURIComponent(part.slice(i + 1));
    if (/^(select|limit|order|offset)$/.test(c)) return true;
    if (v === 'is.null') return row[c] == null;
    var m = /^(eq|lt)\.(.*)$/.exec(v); if (!m) throw new Error('fake: unknown filter ' + part);
    if (m[1] === 'eq') return row[c] != null && String(row[c]) === m[2];
    return row[c] != null && Date.parse(row[c]) < Date.parse(m[2]);
  });
}
sbGet = function (env, t, q) { return Promise.resolve(col(t).filter(function (r) { return matches(r, q); })); };
sbDelete = function (env, t, q) {
  deletes.push(t + '?' + q);
  if (t === 'vp_coaster_contacts' && MISSING_CONTACTS) return Promise.reject(dbErr('no table'));
  if (FAIL_DELETE && FAIL_DELETE === t) return Promise.reject(dbErr('timeout'));
  DBX[t] = col(t).filter(function (r) { return !matches(r, q); });
  return Promise.resolve();
};
function names() { return col('vp_coaster_contacts').map(function (r) { return r.first_name; }).sort(); }
function leads() { return col('vp_coaster_venues').map(function (r) { return r.id; }).sort(); }
var out;
function sweep() { out = null; sweepCoasterPlays({}, NOW).then(function (r) { out = r; }, function (e) { out = { threw: String(e) }; }); drainMicrotasks(); return out; }

print('AN UNVERIFIED LEAD WHOSE BOARD IS OVER: ITS CONTACTS GO WITH IT');
world();
var r = sweep();
check('Amy (by coaster_venue_id) and Bo (by its board) are deleted', names().indexOf('Amy') < 0 && names().indexOf('Bo') < 0, names());
check('the lead itself is deleted as before', leads().indexOf(OLD) < 0 && r.ok === true && r.leads_deleted === 1, [leads(), r]);
check('its contacts went BEFORE the lead (a failure can never leave contacts with no lead)', deletes.indexOf('vp_coaster_contacts?coaster_venue_id=eq.' + OLD) >= 0 && deletes.indexOf('vp_coaster_contacts?coaster_venue_id=eq.' + OLD) < deletes.indexOf('vp_coaster_venues?id=eq.' + OLD), deletes);

print('NOTHING ELSE');
check('a lead whose board is still on keeps its contacts (Cy)', names().indexOf('Cy') >= 0 && leads().indexOf(KEEP) >= 0, names());
check('a verified lead keeps its contacts (Di)', names().indexOf('Di') >= 0 && leads().indexOf(OK) >= 0, names());
check('every contacts delete names the swept lead only', deletes.filter(function (d) { return /^vp_coaster_contacts/.test(d); }).every(function (d) { return d.indexOf(OLD) >= 0; }), deletes);

print('A FAILED DELETE STOPS THERE');
world(); FAIL_DELETE = 'vp_coaster_contacts';
r = sweep();
check('the contacts delete fails with a real 502 (table there): the lead is NOT deleted (tomorrow tries again)', leads().indexOf(OLD) >= 0 && names().indexOf('Amy') >= 0, [leads(), r]);
world(); FAIL_DELETE = 'vp_coaster_contacts'; PROBE = 0;
r = sweep();
check('the delete fails AND the probe fails (a blip): never read as "no table", the lead is NOT deleted', leads().indexOf(OLD) >= 0, [leads(), r]);
world(); FAIL_DELETE = 'vp_coaster_contacts'; PROBE = 500;
r = sweep();
check('the delete fails and the probe answers 500: the lead is NOT deleted', leads().indexOf(OLD) >= 0, [leads(), r]);
world(); MISSING_CONTACTS = true; PROBE = 404;
r = sweep();
check('before migration 198 (the probe answers 404): the lead is swept exactly as before', leads().indexOf(OLD) < 0 && r.leads_deleted === 1, [leads(), r]);

print(fails ? ('FAILED ' + fails + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error('coaster contacts: ' + fails + ' failed');
