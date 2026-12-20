/* DATE OF BIRTH IN THE BILLING WORKER (Jobs 529, migration 229): HQ's remove-a-person blanks it at EVERY venue that holds the
   person (before 229 the missing column is forgiven, a real refusal is not), and the opt-in CSV carries a "Date of birth"
   column ONLY in the venue's own download: never in HQ's download or HQ View as, and never for a venue whose file has none.
   RUNS the real vpaHandlePlayerRemove and vpaOptinCsv / vpbOptinExport on tools/rig-billing-worker.js.
   Run from the repo root:  jsc tools/test-dob-api.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); fails++; } }
vpaRequireAdmin = async function () { return { id: 'admin-1', label: 'Dean', role: 'owner' }; };
var MARG = 'margaret@example.com.au';
function world() {
  DB = {}; sent.length = 0;
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royal.com.au', contact_name: 'Sam' }, { id: 'f2', contact_email: 'boss@anchor.com.au', contact_name: 'Kim' }];
  DB.vp_venues = [{ id: 'vRoyal', name: 'The Royal', founding_id: 'f1' }, { id: 'vAnchor', name: 'The Anchor', founding_id: 'f2' }];
  DB.vp_sessions = [{ id: 's1', venue_id: 'vRoyal' }, { id: 's2', venue_id: 'vAnchor' }];
  DB.vp_players = [
    { id: 'p1', session_id: 's1', display_name: 'Marg', first_name: 'Margaret', last_name: 'Jones', email: MARG, mobile: '0412 345 678', postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', date_of_birth: '1970-04-02' },
    { id: 'p2', session_id: 's2', display_name: 'Marg', first_name: 'Margaret', last_name: 'Jones', email: MARG, mobile: null, postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', date_of_birth: '1970-04-02' },
    { id: 'p9', session_id: 's1', display_name: 'Meg', first_name: 'Meg', last_name: 'Other', email: 'megx@example.com.au', mobile: null, postcode: '2000', marketing_optin: true, marketing_optin_at: '2026-08-10T10:00:00Z', date_of_birth: '1980-01-01' }];
  DB.vp_captures = [];
  DB.vp_known_players = [];
  DB.vp_admin_audit = [];
}
function row(t, id) { return DB[t].filter(function (r) { return r.id === id; })[0]; }
async function call(fn, body) { return await fn(REQ(body), ENV, J); }
(async function () {
  print('REMOVE-A-PERSON BLANKS THE DATE OF BIRTH');
  world();
  var r = await call(vpaHandlePlayerRemove, { q: MARG, venue_id: 'vRoyal' });
  check('removed at one venue: her date goes at EVERY venue that holds her, blanked not deleted', row('vp_players', 'p1').date_of_birth === null && row('vp_players', 'p2').date_of_birth === null && 'date_of_birth' in row('vp_players', 'p2'), [row('vp_players', 'p1').date_of_birth, row('vp_players', 'p2').date_of_birth]);
  check('MEG, a different person, keeps hers', row('vp_players', 'p9').date_of_birth === '1980-01-01');
  check('the other venue keeps her name and contact details (contact details stay one-venue)', row('vp_players', 'p2').email === MARG && row('vp_players', 'p2').first_name === 'Margaret');
  check('the reply counts the blanked rows', r.body.ok && r.body.date_of_birth_blanked === 2, r.body);
  var au = DB.vp_admin_audit.filter(function (a) { return a.action === 'player_date_of_birth_blanked'; });
  check('ONE audit row: counts only, no address, no date', au.length === 1 && au[0].detail.records === 2 && !/margaret@|1970/i.test(JSON.stringify(au[0])), au.map(function (a) { return a.detail; }));
  var realFetch = globalThis.fetch;
  function dobFetch(patchStatus, probeStatus) {
    return function (url, opts) {
      var m = (opts && opts.method) || 'GET', u = String(url);
      if (m === 'PATCH' && /"date_of_birth"/.test(String(opts.body))) return Promise.resolve(resp(patchStatus, '{"code":"42703"}'));
      if (m === 'GET' && /select=date_of_birth&limit=1/.test(u) && probeStatus) return Promise.resolve(resp(probeStatus, probeStatus === 400 ? '{"code":"42703"}' : []));
      return realFetch(url, opts);
    };
  }
  world(); globalThis.fetch = dobFetch(400, 400);
  var pre = await call(vpaHandlePlayerRemove, { q: MARG }); globalThis.fetch = realFetch;
  check('before 229 (no column): the removal still completes and blanks the contact details', pre.body.ok && pre.body.removed === 2 && !row('vp_players', 'p1').email, pre.body);
  world(); globalThis.fetch = dobFetch(503, null);
  var bad = await call(vpaHandlePlayerRemove, { q: MARG }); globalThis.fetch = realFetch;
  check('column there but the blanking refused: 503, NOT reported done', bad.status === 503 && !(bad.body && bad.body.ok), bad.body);
  check('...and nothing else was changed, nobody emailed', row('vp_players', 'p1').email === MARG && row('vp_players', 'p2').email === MARG && sent.length === 0);

  print('THE OPT-IN FILE');
  var VEN = [{ id: 'v1', name: 'The Wellshot' }];
  var viewRows = [
    { venue_id: 'v1', first_name: 'Jane', last_name: 'Smith', email: 'j@x.com', mobile: null, postcode: null, opted_in_at: '2026-09-17T10:00:00Z', date_of_birth: null },
    { venue_id: 'v1', first_name: 'Jane', last_name: 'Smith', email: 'j@x.com', mobile: null, postcode: null, opted_in_at: '2026-09-10T10:00:00Z', date_of_birth: '1971-06-30' },
    { venue_id: 'v1', first_name: 'Bob', last_name: 'Lee', email: 'b@x.com', mobile: null, postcode: null, opted_in_at: '2026-09-11T10:00:00Z', date_of_birth: null }];
  var asked = [], noColumn = false, withData = true;
  var auditBodies = [];
  fetch = function (url, fopts) {
    if (fopts && fopts.method === 'POST' && /vp_admin_audit/.test(String(url))) { try { auditBodies.push(JSON.parse(fopts.body)); } catch (_) {} }
    var u = String(url), q = u.slice(u.indexOf('?') + 1), t = /\/rest\/v1\/([^?]+)/.exec(u)[1];
    asked.push(t + '?' + q);
    var rows = [];
    if (t === 'v_vp_player_optins') {
      if (noColumn && /date_of_birth/.test(q)) return Promise.resolve({ ok: false, status: 400, text: function () { return Promise.resolve('no such column'); }, json: function () { return Promise.resolve({}); } });
      rows = viewRows.map(function (r) { var o = Object.assign({}, r); if (!withData) o.date_of_birth = null; if (!/date_of_birth/.test(q)) delete o.date_of_birth; return o; });
    }
    var lim = /[?&]limit=(\d+)/.exec(q), off = /[?&]offset=(\d+)/.exec(q), st = off ? +off[1] : 0, sz = lim ? +lim[1] : rows.length;
    var out = rows.slice(st, st + sz);
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve(out); } });
  };
  async function csv(opts) { var o = null; try { o = await vpaOptinCsv({}, VEN, opts); } catch (e) { o = { threw: String(e) }; } return o; }
  var own = await csv({ withDob: true });
  var lines = (own.csv || '').trim().split('\n');
  check('the venue\'s own file has a "Date of birth" column last when somebody gave one', /,Opted in,Date of birth$/.test(lines[0]), lines[0]);
  check('Jane once, with the date from the earlier night (the newest row skipped it)', lines.length === 3 && /1971-06-30$/.test(lines[1]) && own.count === 2, lines);
  check('Bob gave none: an empty cell, same width', lines.filter(function (l) { return /Bob/.test(l); })[0].split(',').length === lines[0].split(',').length, lines);
  var hq = await csv();
  check('HQ\'s file (no option) has NO such column and no date anywhere', !/Date of birth/.test(hq.csv) && !/1971/.test(hq.csv) && hq.csv.split('\n')[0] === 'Venue,First name,Last name,Email,Mobile,Postcode,Opted in', hq.csv);
  check('HQ\'s file never even asks the view for the column', asked.filter(function (a) { return /^v_vp_player_optins/.test(a); }).slice(-1)[0].indexOf('date_of_birth') < 0, asked.slice(-3));
  withData = false;
  var none = await csv({ withDob: true });
  check('a venue whose people gave none keeps EXACTLY the file it always had', none.csv.split('\n')[0] === 'Venue,First name,Last name,Email,Mobile,Postcode,Opted in' && none.csv.split('\n')[1].split(',').length === 7, none.csv);
  withData = true; noColumn = true;
  var pre229 = await csv({ withDob: true });
  check('before 229 the first read is refused and the file is the old file (not an error)', !pre229.threw && pre229.count === 2 && !/Date of birth/.test(pre229.csv), pre229);
  noColumn = false;
  print('WHO GETS THE DATES THROUGH THE REAL EXPORT ROUTE');
  var realGate = vpbOptinGate;
  async function viaRoute(o) {
    vpbOptinGate = async function () { return { o: Object.assign({ venues: VEN, account: { id: 'acct-1' }, role: 'owner', actingAsAdmin: false }, o) }; };
    auditBodies.length = 0;
    var rr = await vpbOptinExport(REQ({}), ENV, J);
    vpbOptinGate = realGate;
    return rr;
  }
  var ro = await viaRoute({});
  check('the owner\'s download carries the date column', ro.body.ok && /Date of birth/.test(ro.body.csv) && /1971-06-30/.test(ro.body.csv), ro.body);
  check('...and the audit row records that dates left in the file (how many rows)', auditBodies.length === 1 && auditBodies[0].detail.dob_rows === 1 && auditBodies[0].action === 'optin_exported', auditBodies);
  var rmg = await viaRoute({ role: 'manager' });
  check('a manager with the permission gets them too', /Date of birth/.test(rmg.body.csv));
  var rmk = await viaRoute({ role: 'marketing' });
  check('the MARKETING login (often an outside agency) gets the file but NOT the dates', rmk.body.ok && !/Date of birth/.test(rmk.body.csv) && !/1971/.test(rmk.body.csv) && auditBodies[0].detail.dob_rows === 0, rmk.body);
  var rva = await viaRoute({ actingAsAdmin: true });
  check('HQ View as gets the file but NOT the dates', rva.body.ok && !/Date of birth/.test(rva.body.csv) && !/1971/.test(rva.body.csv), rva.body);
  var gate = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the venue\'s download passes withDob only for the owner or a manager: not HQ View as, not the marketing login', /vpaOptinCsv\(env, o\.venues, \{ withDob: !o\.actingAsAdmin && o\.role !== 'marketing' \}\)/.test(gate));
  check('HQ\'s own download route does not pass it', /try \{ res = await vpaOptinCsv\(env, venues\); \}/.test(gate));
  print(fails ? 'FAILED ' + fails + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED');
  if (fails) throw new Error('dob api: ' + fails);
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); print('FAILED'); });
drainMicrotasks();
