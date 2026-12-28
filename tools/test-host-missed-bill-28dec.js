/* A MISSED HAND BILL CAN BE RECORDED LATE (INBOX 1445, audit A11-S2, 28 Dec 2026; builds/audit-28dec/A11-billing-r1.md).
   A host bill not recorded by its bill day + 2 days was lost for good: over the 1 to 3 January long weekend that is the whole
   window. HQ > Hosts now lists each missed bill with a Record missed bill button (a reason is needed).

   Runs the REAL billing Worker through its REAL router in the world of host-free-month-13dec.test.js, and the REAL HQ page
   script (venueplay/app/vp-hosts-hq.js). Nothing is sent or charged anywhere.

     A. lost before, recordable now: only a period the daily check told HQ about, once, with a reason, HQ owner/accounts only
     B. AT THAT PERIOD'S COUNTS (Terms 12.4: no change is billed backwards): a later raise or decrease, a venue taken off or added
     C2. never a period the host was paused in, wholly or partly (Terms 12.10)
     C. no venue-day is ever billed twice, whatever is recorded first; the next bills are unchanged; waiting decreases
     D. a trail that does not add up: the lower count, and only with HQ's yes
     E. the words and the button in HQ

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-host-missed-bill-28dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var R = $262.createRealm(), pre = readFile('venueplay-backend/worker/host-free-month-13dec.test.js');
var cut = pre.indexOf('\n(async function () {'); if (cut < 0) throw new Error('no harness in host-free-month-13dec.test.js');
R.evalScript(pre.slice(0, cut));
var w = R.global, HE = w.HE, HG = w.HG, ADMIN = w.ADMIN, VE1 = w.VE1, VE2 = w.VE2, n = 0;
var PV = '/admin/host-plan/bill-preview', RC = '/admin/host-plan/bill-record';
/* E: plan started 14 Dec, 10 teams at East; bills from 14 Jan. The daily check runs on the days named. */
async function daily(d) { w.at(w.bne(d, 10)); return await w.vphHandMissedSweep(w.ENV, w.Date.now()); }
function trail(action, d, venue, detail, hh) { w.DB.vp_host_events.push({ id: w.U(5000 + (++n)), host_id: HE, venue_id: venue || null, action: action, detail: detail, at: w.bne(d, hh == null ? 12 : hh) }); }
function link(id) { return w.DB.vp_host_venues.filter(function (l) { return l.id === id; })[0]; }
/* The host's own change (as /host-plan/venue-save writes it: the row and its trail row). */
function setTeams(d, to, hh) { var l = link(w.U(321)), c = w.vphTeamChange(l, to); for (var k in c) l[k] = c[k]; trail('host_venue_saved', d, VE1, { change: c }, hh); }
function addLate(d, teams) { var id = w.U(322); w.DB.vp_host_venues.push({ id: id, host_id: HE, venue_id: VE2, games: ['trivia'], nights: [], team_count: teams, pending_team_count: null, status: 'active', started_at: w.bne(d, 11), ended_at: null }); trail('host_venue_linked', d, VE2, { link_id: id, row: { team_count: teams } }, 11); }
function m(ps, pe, extra) { var o = { host_id: HE, period_start: ps || '2027-01-14', period_end: pe || '2027-02-14', missed: true }; for (var k in (extra || {})) o[k] = extra[k]; return o; }
async function late(extra, ps, pe) { var p = await w.call(PV, m(ps, pe), ADMIN); return await w.call(RC, m(ps, pe, Object.assign({ amount_cents: p.body.total_cents, reason: 'New Year long weekend' }, extra || {})), ADMIN); }
async function onTime(ps, pe) { var p = await w.call(PV, { host_id: HE, period_start: ps, period_end: pe }, ADMIN); return await w.call(RC, { host_id: HE, period_start: ps, period_end: pe, amount_cents: p.body.total_cents }, ADMIN); }
function eBills() { return w.live(HE).sort(function (a, b) { return a.period_start < b.period_start ? -1 : 1; }); }

(async function () {
  section('A. Lost before, recordable now');
  w.world(null);
  await daily('2027-01-16');
  var a0 = await w.call(PV, m(), ADMIN);
  check('MB1 Sat 16 Jan (still inside the usual window, not missed): refused, nothing to record late', a0.status === 409 && /not on record as a missed bill/.test(a0.body.error || ''), a0);
  await daily('2027-01-17');
  var usual = await w.call(RC, { host_id: HE, period_start: '2027-01-14', period_end: '2027-02-14', amount_cents: 2500 }, ADMIN);
  check('MB2 Sun 17 Jan: the usual Record a bill still refuses 14 January (it was lost here before)', usual.status === 409 && w.live(HE).length === 0, usual);
  var a1 = await w.call(PV, m(), ADMIN);
  check('MB3 the missed preview: 14 January to 13 February 2027, 10 teams, $25.00, and it writes nothing', a1.status === 200 && a1.body.missed_period === true && a1.body.total_cents === 2500 && a1.body.period_words === '14 January to 13 February 2027' && w.live(HE).length === 0, a1.body);
  var noWhy = await w.call(RC, m(null, null, { amount_cents: 2500 }), ADMIN), blank = await w.call(RC, m(null, null, { amount_cents: 2500, reason: '  ' }), ADMIN);
  check('MB4 no reason, or a blank one: refused, nothing recorded', noWhy.status === 400 && blank.status === 400 && w.live(HE).length === 0, [noWhy, blank]);
  var wrong = await w.call(RC, m(null, null, { amount_cents: 2600, reason: 'x' }), ADMIN);
  check('MB5 any other amount: refused with the right one', wrong.status === 409 && wrong.body.total_cents === 2500 && w.live(HE).length === 0, wrong);
  w.DB.vp_platform_admins.push({ auth_user_id: w.U(77), label: 'Helper', role: 'staff' });
  var st = await w.call(RC, m(null, null, { amount_cents: 2500, reason: 'x' }), w.U(77)), hs = await w.call(RC, m(null, null, { amount_cents: 2500, reason: 'x' }), w.HOSTE);
  check('MB6 an HQ helper and the host are refused (owner and accounts only)', st.status === 403 && hs.status === 403 && w.live(HE).length === 0, [st.status, hs.status]);
  var r1 = await late({ reference: 'INV-E1' }), b1 = eBills()[0] || {}, e1 = w.ev('host_bill_recorded', HE)[0] || { detail: {} };
  check('MB7 recorded: one bill, recorded, by hand, $25.00, the reason on it', r1.status === 200 && eBills().length === 1 && b1.period_start === '2027-01-14' && b1.period_end === '2027-02-14' && b1.amount_cents === 2500 && b1.method === 'manual' && b1.status === 'recorded' && b1.reference === 'INV-E1' && /missed at the time: New Year long weekend/.test(b1.note || ''), [r1, b1]);
  check('MB8 the trail says who, that it was missed, and why', e1.detail.missed === true && e1.detail.reason === 'New Year long weekend' && e1.detail.amount_cents === 2500 && e1.actor === ADMIN, e1);
  var r2 = await w.call(RC, m(null, null, { amount_cents: 2500, reason: 'again' }), ADMIN);
  check('MB9 a second tap: refused, still one bill', r2.status === 409 && eBills().length === 1, r2);
  check('MB10 no Stripe call and nothing sent to the host', w.stripeCalls.length === 0 && !w.sent.some(function (x) { return /@quiz\.example/.test(String(x.to)); }), [w.stripeCalls.length, w.sent.length]);
  var odd = await w.call(PV, m('2027-01-14', '2027-03-14'), ADMIN), free = await w.call(PV, m('2026-12-14', '2027-01-14'), ADMIN), nodate = await w.call(PV, { host_id: HE, missed: true }, ADMIN);
  check('MB11 a made-up period, the free first month, or no dates: refused', odd.status === 409 && free.status === 409 && nodate.status === 400, [odd.status, free.status, nodate.status]);
  w.world(null); await daily('2027-01-17'); w.host(HE).status = 'paused';
  var pz = await late(); w.host(HE).status = 'active'; w.host(HE).plan_on = false; var po = await late();
  check('MB12 a paused host (Terms 12.10: no new bills), or hand billing off: refused', pz.status === 409 && po.status === 409 && w.live(HE).length === 0, [pz, po]);

  section('B. At that period\'s counts, never today\'s');
  w.world(null); await daily('2027-01-17'); setTeams('2027-01-20', 16); w.at(w.bne('2027-01-25', 10));
  var up = await w.call(PV, m(), ADMIN);
  check('MB13 raised to 16 on 20 Jan: the missed bill is still 10 teams, $25.00, with no warning', up.status === 200 && up.body.teams === 10 && up.body.total_cents === 2500 && up.body.count_warnings.length === 0, up.body);
  w.world(null); setTeams('2027-01-10', 12); await daily('2027-01-17');
  var up2 = await w.call(PV, m(), ADMIN);
  check('MB14 raised to 12 on 10 Jan, before the period: 12 teams, $30.00', up2.body.teams === 12 && up2.body.total_cents === 3000, up2.body);
  w.world(null); setTeams('2027-01-10', 6); await daily('2027-01-17');
  var dn = await w.call(PV, m(), ADMIN);
  check('MB15 a decrease to 6 asked on 10 Jan counts from this bill, as it would have: $15.00', dn.body.teams === 6 && dn.body.total_cents === 1500, dn.body);
  w.world(null); await daily('2027-01-17'); setTeams('2027-01-20', 6);
  var dn2 = await w.call(PV, m(), ADMIN);
  check('MB16 a decrease asked on 20 Jan is the next bill\'s: this one is 10 teams', dn2.body.teams === 10 && dn2.body.total_cents === 2500, dn2.body);
  w.world(null); await daily('2027-01-17');
  var l = link(w.U(321)); l.status = 'ended'; l.ended_at = w.bne('2027-01-22', 10); w.at(w.bne('2027-01-25', 10));
  var off = await w.call(PV, m(), ADMIN);
  check('MB17 East was taken off on 22 Jan: it stays on the bill for that period (Terms 12.4)', off.status === 200 && off.body.total_cents === 2500, off.body);
  l.ended_at = w.bne('2027-01-14', 9);
  var off2 = await w.call(PV, m(), ADMIN);
  check('MB18 taken off on or before the day the period began: not on it', off2.status === 200 && off2.body.total_cents === 0, off2.body);
  w.world(null); addLate('2027-01-24', 8); await daily('2027-01-25');
  var jn = await w.call(PV, m(), ADMIN), lt = (jn.body.venues || []).filter(function (v) { return v.venue_id === VE2; })[0] || {};
  check('MB19 Late joined on 24 Jan with 8 teams: billed from its own day, 21 of 31 days, $13.55', lt.days === 21 && lt.of_days === 31 && lt.amount_cents === Math.round(8 * 250 * 21 / 31) && jn.body.total_cents === 2500 + lt.amount_cents, jn.body);
  w.world(null); await daily('2027-01-17'); addLate('2027-02-14', 8); w.at(w.bne('2027-02-15', 10));
  var aft = await w.call(PV, m(), ADMIN);
  check('MB20 a venue that joined after the period ended is not on it', aft.body.venues.length === 1 && aft.body.total_cents === 2500, aft.body);
  w.world(null); await daily('2027-01-17'); l = link(w.U(321)); l.status = 'ended'; l.ended_at = w.bne('2027-01-20', 10);
  w.DB.vp_host_venues.push({ id: w.U(329), host_id: HE, venue_id: VE1, games: ['trivia'], nights: [], team_count: 20, pending_team_count: null, status: 'active', started_at: w.bne('2027-01-21', 10), ended_at: null }); trail('host_venue_linked', '2027-01-21', VE1, { link_id: w.U(329), row: { team_count: 20 } }, 10);
  var twice = await w.call(PV, m(), ADMIN);
  check('MB21 taken off and put back on inside the period: one line, at its first count', twice.body.venues.length === 1 && twice.body.total_cents === 2500, twice.body);
  w.world(null); w.DB.vp_host_events.push({ id: w.U(6001), host_id: HE, venue_id: VE1, action: 'host_busy_night', detail: { key: 'k1', night: '2027-01-20', players_over: 5, rate_cents: 200 }, at: w.bne('2027-01-20', 22) }); await daily('2027-01-25');
  var bn = await w.call(PV, m(), ADMIN);
  check('MB22 a busy night in that time is not on it (it goes on the next bill, once)', bn.body.total_cents === 2500 && !bn.body.busy_nights, bn.body);

  section('C. Never billed twice, whatever is recorded first');
  w.world(null); addLate('2027-01-24', 8); await daily('2027-01-25');
  var c1 = await late(), c2 = await onTime('2027-02-14', '2027-03-14');
  check('MB23 January late, then February: no venue-day on two bills, February is a plain month', c1.status === 200 && c2.status === 200 && w.twice(HE).length === 0 && eBills()[1].amount_cents === (10 + 8) * 250, [c1.status, c2.status, w.twice(HE).slice(0, 3), eBills()[1]]);
  w.world(null); addLate('2027-01-24', 8); await daily('2027-01-25');
  var d2 = await onTime('2027-02-14', '2027-03-14'), d1 = await late(); w.at(w.bne('2027-03-01', 10)); var d3 = await onTime('2027-03-14', '2027-04-14');
  check('MB24 February first, then January late, then March: no venue-day twice', d2.status === 200 && d1.status === 200 && d3.status === 200 && w.twice(HE).length === 0 && eBills().length === 3, [d2.status, d1, d3.status, w.twice(HE).slice(0, 3)]);
  w.world(null); await daily('2027-01-17'); await daily('2027-02-17');
  var f2 = await late({}, '2027-02-14', '2027-03-14'), f1 = await late();
  check('MB25 two missed bills, the newer recorded first: both can be recorded, no day twice', f1.status === 200 && f2.status === 200 && eBills().length === 2 && w.twice(HE).length === 0, [f1, f2]);
  w.world(null); setTeams('2027-01-10', 6); await daily('2027-01-17'); var g1 = await late(), gl = link(w.U(321)), after = [gl.team_count, gl.pending_team_count]; var g2 = await onTime('2027-02-14', '2027-03-14');
  check('MB26 the decrease that bill used is applied with it, so February is 6 teams too, never back to 10', g1.status === 200 && after[0] === 6 && after[1] === null && eBills()[1].amount_cents === 1500, [g1, after, eBills()[1]]);
  w.world(null); await daily('2027-01-17'); setTeams('2027-01-20', 6); await late(); gl = link(w.U(321));
  var left = [gl.team_count, gl.pending_team_count]; await onTime('2027-02-14', '2027-03-14');
  check('MB27 a decrease asked after the period began still waits, and February is 6 teams', left[0] === 10 && left[1] === 6 && eBills()[0].amount_cents === 2500 && eBills()[1].amount_cents === 1500, [left, eBills()]);
  w.world(null); setTeams('2027-01-10', 6); setTeams('2027-01-18', 14); setTeams('2027-01-19', 6); await daily('2027-01-20'); await late(); gl = link(w.U(321)); left = [gl.team_count, gl.pending_team_count];
  check('MB28 down to 6, up to 14, down to 6 again: January is 6 teams, and the raise is not wiped (14 now, 6 waiting)', eBills()[0].amount_cents === 1500 && left[0] === 14 && left[1] === 6, [eBills()[0], left]);
  w.world(null); await daily('2027-01-17'); await late();
  var vb = await w.call('/admin/host-plan/bill-status', { bill_id: eBills()[0].id, status: 'void', reason: 'typo' }, ADMIN), re = await late();
  check('MB29 voided with a reason, it can be recorded late again: one live bill', vb.status === 200 && re.status === 200 && eBills().length === 1, [vb.status, re]);
  var again = await daily('2027-01-20');
  check('MB30 the daily check never tells HQ about that period a second time', again.missed.length === 0 && w.ev('host_bill_missed', HE).length === 1, [again, w.ev('host_bill_missed', HE).length]);

  /* Review of 28 Dec (builds/review-host-billing-a11-28dec.md) MUST 1: February's bill had already charged part of January. */
  w.world(null); await daily('2027-01-17'); await late(); addLate('2027-01-24', 8); w.at(w.bne('2027-01-26', 10));
  var h1 = await onTime('2027-02-14', '2027-03-14'), jb = eBills()[0], fb = eBills()[1];
  await w.call('/admin/host-plan/bill-status', { bill_id: jb.id, status: 'void', reason: 'typo' }, ADMIN);
  var h2 = await w.call(PV, m(), ADMIN), h3 = await w.call(RC, m(null, null, { amount_cents: 3855, reason: 'x' }), ADMIN), h4 = await w.call(RC, m(null, null, { amount_cents: 2500, reason: 'x' }), ADMIN);
  check('MB43 January voided after February charged 24 January to 13 February for a venue: refused in plain words, no day twice', h1.status === 200 && h2.status === 409 && h3.status === 409 && h4.status === 409 && /already charges .*24 January/.test(h2.body.error) && eBills().length === 1 && w.twice(HE).length === 0, [h1.status, h2, h3.body, eBills().length]);
  await w.call('/admin/host-plan/bill-status', { bill_id: fb.id, status: 'void', reason: 'redo' }, ADMIN);
  var h5 = await late();
  check('MB44 that February bill voided too: January can be recorded', h5.status === 200 && eBills().length === 1, h5);

  section('C2. Never a period the host was paused in (Terms 12.10, review MUST 2)');
  function paused(id) { return w.call('/admin/host-plan/host-save', { id: HE, status: id }, ADMIN); }
  async function listed() { var l = await w.call('/admin/host-plan/list', {}, ADMIN); return (l.body.hosts.filter(function (h) { return h.id === HE; })[0].missed_bills || []).map(function (x) { return x.period_start; }); }
  w.world(null); w.at(w.bne('2027-01-14', 10)); await onTime('2027-01-14', '2027-02-14');
  w.at(w.bne('2027-02-10', 10)); await paused('paused'); w.at(w.bne('2027-04-20', 9)); await paused('active'); await daily('2027-04-20');
  var ls = await listed(), k1 = await w.call(PV, m('2027-02-14', '2027-03-14'), ADMIN), k2 = await w.call(RC, m('2027-03-14', '2027-04-14', { amount_cents: 2500, reason: 'x' }), ADMIN), k3 = await w.call(PV, m('2027-04-14', '2027-05-14'), ADMIN);
  check('MB45 paused by HQ 10 February to 20 April: the two whole months and the part month are not listed, previewed or recorded', ls.length === 0 && k1.status === 409 && k2.status === 409 && k3.status === 409 && /was paused/.test(k1.body.error) && /was paused/.test(k3.body.error) && eBills().length === 1, [ls, k1, k2.body, k3]);
  var tl = w.ev('host_bill_missed', HE).map(function (e) { return e.detail.words; });
  check('MB46 ...the trail does not say HQ can record those', tl.length > 0 && tl.every(function (t) { return /was paused/.test(t) && !/can still record/.test(t); }), tl);
  /* the automatic pauses, by their own rows */
  async function auto(rows) { w.world(null); rows.forEach(function (r) { trail(r[0], r[1], null, r[2] || {}, r[3]); }); await daily('2027-02-17'); var p = await w.call(PV, m(), ADMIN); return [p.status, (await listed()).indexOf('2027-01-14') >= 0]; }
  var q1 = await auto([['host_card_failed', '2027-01-20', { paused: true }], ['host_card_unpaused', '2027-01-22']]);
  var q2 = await auto([['host_free_month_paused', '2027-01-20'], ['host_free_month_unpaused', '2027-01-22']]);
  check('MB47 a card-failure pause, or the first-month pause, for two days of it: refused and not listed', q1[0] === 409 && !q1[1] && q2[0] === 409 && !q2[1], [q1, q2]);
  var q3 = await auto([['host_card_failed', '2027-01-20', { paused: false }]]), q4 = await auto([['host_free_month_paused', '2027-01-20'], ['host_free_month_pause_void', '2027-01-20', {}, 13]]);
  var q5 = await auto([['host_saved', '2027-01-02', { before: { status: 'active' }, change: { status: 'paused' } }], ['host_saved', '2027-01-05', { before: { status: 'paused' }, change: { status: 'active' } }]]);
  check('MB48 a failed card with no pause, a pause that never landed, or a pause over before the period: still recordable and listed', [q3, q4, q5].every(function (q) { return q[0] === 200 && q[1]; }), [q3, q4, q5]);
  var q6 = await auto([['host_saved', '2027-01-20', { before: { status: 'paused' }, change: { status: 'active' } }]]);
  check('MB49 set Live from paused with no row for when the pause began: not guessed, refused', q6[0] === 409 && !q6[1], q6);

  section('D. A trail that does not add up');
  w.world(null); await daily('2027-01-17'); link(w.U(321)).team_count = 15;   // a change whose trail row was lost
  var h1 = await w.call(PV, m(), ADMIN), h2 = await late();
  check('MB31 today\'s 15 is not explained by the trail: the lower count (10) is used, HQ is warned, and Record is refused until HQ says yes', h1.body.total_cents === 2500 && h1.body.count_warnings.length === 1 && h2.status === 409 && h2.body.needs_today_count_ok === true && w.live(HE).length === 0, [h1.body, h2]);
  var h3 = await late({ today_count_ok: true });
  check('MB32 ...with HQ\'s yes it is recorded', h3.status === 200 && eBills()[0].amount_cents === 2500, h3);
  w.world(null); await daily('2027-01-17'); w.DOWN.vp_host_events = true; var h4 = await w.call(PV, m(), ADMIN); w.DOWN = {};
  check('MB33 the trail cannot be read: 503, nothing worked out', h4.status === 503, h4);

  section('E. The words and the button in HQ');
  w.world(null); await daily('2027-01-17');
  var mail = w.sent.filter(function (x) { return /HOST NOT BILLED: Quiz Co E/.test(x.subject || ''); })[0] || { html: '' };
  check('MB34 the HOST NOT BILLED email says how to record it late, not that it can never be billed', /Record missed bill/.test(mail.html) && !/no longer be billed/.test(mail.html), mail.html.replace(/<[^>]+>/g, ' ').slice(0, 500));
  var li = await w.call('/admin/host-plan/list', {}, ADMIN), hE = li.body.hosts.filter(function (h) { return h.id === HE; })[0], hF = li.body.hosts.filter(function (h) { return h.id === w.HF; })[0];
  check('MB35 HQ > Hosts lists it on that host, and nothing on a host with none', JSON.stringify(hE.missed_bills) === JSON.stringify([{ period_start: '2027-01-14', period_end: '2027-02-14', words: '14 January to 13 February 2027' }]) && !('missed_bills' in hF), [hE.missed_bills, hF.missed_bills]);
  var U2 = $262.createRealm(), g = U2.global, POSTS = [], ASKED = [], YES = true, WHY = 'Long weekend';
  g.print = print; U2.evalScript('var window = globalThis; var document = { readyState: "complete", getElementById: function () { return null; }, querySelector: function () { return null; }, querySelectorAll: function () { return []; }, addEventListener: function () {} };');
  U2.evalScript(readFile('venueplay/app/vp-hosts-hq.js'));
  var T = g.VPHostsHQ._t, html = T.hostHtml(hE, 'advance');
  check('MB36 the host\'s card shows it in red with a Record missed bill button', /No bill was recorded for 14 January to 13 February 2027\./.test(html) && /data-vph-act="recordmissed"[^>]*data-ps="2027-01-14" data-pe="2027-02-14"[^>]*>Record missed bill</.test(html), html.slice(-900));
  check('MB37 no button while hand billing is off or the host is paused (the Worker refuses both)', [{ plan_on: false }, { status: 'paused' }].every(function (o) { return !/recordmissed/.test(T.hostHtml(Object.assign({}, hE, o), 'advance')); }));
  check('MB38 no missed bill: the card is as before', T.hostHtml(Object.assign({}, hE, { missed_bills: undefined }), 'advance').indexOf('data-vph-missed') < 0);
  g.vpAsk = function (q) { ASKED.push(q); return Promise.resolve(YES); }; g.vpAskText = function (q) { ASKED.push(q); return Promise.resolve(WHY); };
  g.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: ADMIN } } }); } } }; } };
  g.fetch = function (url, o) { var p = String(url).replace(/^https?:\/\/[^/]+/, ''), b = JSON.parse(o.body); POSTS.push([p, b]); return w.call(p, b, ADMIN).then(function (r) { return { ok: r.status === 200, status: r.status, json: function () { return Promise.resolve(r.body); }, text: function () { return Promise.resolve(JSON.stringify(r.body)); } }; }); };
  function btn(a) { var row = { getAttribute: function (k) { return k === 'data-vph-host' ? HE : null; } }; var b = { id: '', disabled: false, getAttribute: function (k) { return k in a ? a[k] : null; }, closest: function (sel) { return sel === 'button' ? b : row; } }; return b; }
  function tap() { var t = btn({ 'data-vph-act': 'recordmissed', 'data-host': HE, 'data-ps': '2027-01-14', 'data-pe': '2027-02-14', 'data-words': '14 January to 13 February 2027' }); return T.onClick({ target: t, preventDefault: function () {} }); }
  YES = false; await tap();
  check('MB39 the button asks first, with the money, the teams and that nothing is sent; No records nothing', ASKED.length === 1 && /^Record the missed bill for 14 January to 13 February 2027: \$25\.00\? Shell Tavern East 10 teams, \$25\.00\./.test(ASKED[0]) && /Nothing is charged or sent/.test(ASKED[0]) && w.live(HE).length === 0, ASKED);
  YES = true; WHY = ''; await tap();
  check('MB40 an empty reason records nothing', w.live(HE).length === 0 && !POSTS.some(function (p) { return p[0] === RC; }), POSTS.length);
  WHY = 'Long weekend'; await tap();
  check('MB41 yes and a reason: recorded once, with that reason', w.live(HE).length === 1 && /Long weekend/.test(w.live(HE)[0].note) && POSTS.filter(function (p) { return p[0] === RC; }).length === 1, [w.live(HE), T.S.msg]);
  var li2 = await w.call('/admin/host-plan/list', {}, ADMIN);
  check('MB42 ...and it is off the list', !('missed_bills' in li2.body.hosts.filter(function (h) { return h.id === HE; })[0]), li2.body.hosts.map(function (h) { return h.missed_bills; }));

  print('');
  if (bad) { print(bad + ' of ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
  print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL threw: ' + (e && e.message) + ' ' + (e && e.stack)); throw e; });
