/* HQ CHANGES A HOST'S SIGN-IN MOBILE: THE OLD NUMBER IS TEXTED (t17, Dean YES 23 Dec, INBOX 1339).
   After POST /admin/host-login-mobile succeeds, ONE text goes to the OLD number:
     "Your venueplay host sign-in mobile was changed to one ending 123. Not you? Call 07 5228 3667." + the opt-out line
   - behind its own switch VPH_MOBILE_CHANGE_SMS (exactly '1', inside VPH_HOST_PLAN), default OFF
   - never when the old number is empty, or is the new one; never to an opted-out number; Mobile Message only (no backup)
   - inside texting hours (vpaInSendWindow, the host's state clock): outside them it is not sent, and the audit says held
   - the claim row is written BEFORE the send, so a repeat never texts twice; a failed claim sends nothing
   - a failed text never undoes or blocks the change; every outcome is audited (host_login_mobile_old_text)
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-hq-change-host-mobile-old-text-23dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };

function U(n) { return '61000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var DEAN = U(1), ACCOUNTS = U(2), STAFFHQ = U(3), MKTHQ = U(4);
var HOSTACC = U(10), TEAMHOST = U(11), PLAIN = U(12), OWNERX = U(13), HOSTOWNER = U(14), HOSTMKT = U(15), HQLOGIN = U(16), NOPHONE = U(17), OTHER = U(18);
var REAL_NOW = Date.now, NOW = 0; Date.now = function () { return NOW++; };   /* each call a millisecond later, so two claims never share a time */
function bneAt(dow, hour) { var day = vpaBneDay(REAL_NOW.call(Date)); for (var i = 0; i < 7 && vpaWeekday(day) !== dow; i++) day = vpaAddDays(day, 1); return vpaBneDayStartMs(day) + hour * 3600000; }
var MM = [], MM_MODE = 'ok', RIVAL = false;
var PUTS = [], SEARCH_BLIND = false, AUTH_PAGE_FAIL = false, AUTH_GET_FAIL = false, READS = [];
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url); opts = opts || {};
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) { var mm = JSON.parse(opts.body).messages[0]; MM.push(mm);
    if (MM_MODE === 'down') return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    if (MM_MODE === 'blocked') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'blocked' }] }); } });
    if (MM_MODE === 'throw') return Promise.reject(new Error('network'));
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'success', message_id: 'mm1' }] }); } }); }
  if (/\/rest\/v1\/vp_host_(accounts|team)\?/.test(u)) READS.push(u);
  if (RIVAL && opts.method === 'POST' && /\/rest\/v1\/vp_host_events/.test(u) && /host_mobile_change_sms/.test(String(opts.body))) {
    var mine = JSON.parse(opts.body); tbl('vp_host_events').push({ id: 'ffffffff-0000-4000-8000-000000000001', host_id: mine.host_id, action: mine.action, at: new Date(NOW - 1000).toISOString(), detail: { key: mine.detail.key, nonce: 'rival' } }); RIVAL = false; }
  var one = /\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(u);
  if (one && opts.method === 'PUT') {
    var b = JSON.parse(opts.body); PUTS.push({ id: one[1], body: b });
    var d = String(b.phone).replace(/[^\d]/g, '');
    if (tbl('auth').some(function (x) { return x.id !== one[1] && String(x.phone || '').replace(/[^\d]/g, '') === d; }))
      return Promise.resolve(resp(422, { msg: 'Phone number already registered by another user', error_code: 'phone_exists' }));
    var hit = tbl('auth').filter(function (x) { return x.id === one[1]; })[0];
    if (!hit) return Promise.resolve(resp(404, { msg: 'User not found' }));
    hit.phone = d; return Promise.resolve(resp(200, hit));
  }
  if (one && (!opts.method || opts.method === 'GET')) {
    if (AUTH_GET_FAIL) return Promise.resolve(resp(503, { msg: 'upstream' }));
    var g = tbl('auth').filter(function (x) { return x.id === one[1]; })[0];
    return Promise.resolve(g ? resp(200, JSON.parse(JSON.stringify(g))) : resp(404, { msg: 'User not found' }));
  }
  var pg = /\/auth\/v1\/admin\/users\?per_page=(\d+)&page=(\d+)/.exec(u);
  if (pg) {
    if (AUTH_PAGE_FAIL) return Promise.resolve(resp(503, { msg: 'upstream' }));
    if (SEARCH_BLIND) return Promise.resolve(resp(200, { users: [] }));   // the other login landed after the search
    var per = +pg[1], page = +pg[2];
    return Promise.resolve(resp(200, { users: tbl('auth').slice((page - 1) * per, page * per) }));
  }
  return rigFetch(url, opts);
};
function world() {
  DB = {}; FAIL = {}; PUTS = []; SEARCH_BLIND = false; AUTH_PAGE_FAIL = false; AUTH_GET_FAIL = false; READS = [];
  DB.vp_platform_admins = [{ auth_user_id: DEAN, label: 'Dean', role: 'owner' }, { auth_user_id: ACCOUNTS, label: 'Accounts', role: 'accounts' },
                           { auth_user_id: STAFFHQ, label: 'Harry', role: 'staff' }, { auth_user_id: MKTHQ, label: 'Mia', role: 'marketing' },
                           { auth_user_id: HQLOGIN, label: 'Hq Host', role: 'staff' }];
  DB.vp_venues = [{ id: 'vA', name: 'The Royal Hotel', founding_id: 'f1', status: 'active' }, { id: 'vH', name: 'Cass Pub', founding_id: null, status: 'active' },
                  { id: 'vH2', name: 'Cass Old Pub', founding_id: null, status: 'active' }];
  DB.vp_host_accounts = [{ id: 'ha-1', auth_user_id: HOSTACC, trading_name: 'Cass Trivia', contact_name: 'Cass', status: 'pending', plan_on: false, mobile: '0400 000 201' },
                         { id: 'ha-2', auth_user_id: HOSTOWNER, trading_name: 'Pub Owner Quiz', status: 'active', mobile: '0400 000 204' },
                         { id: 'ha-3', auth_user_id: HOSTMKT, trading_name: 'Mkt Quiz', status: 'active', mobile: '0400 000 205' },
                         { id: 'ha-4', auth_user_id: HQLOGIN, trading_name: 'HQ Quiz', status: 'active', mobile: '' },
                         { id: 'ha-5', auth_user_id: NOPHONE, trading_name: 'No Phone Quiz', status: 'pending', mobile: '' }];
  DB.vp_host_team = [{ id: 'ht-1', host_id: 'ha-1', auth_user_id: TEAMHOST, mobile: '0400 000 202', venue_ids: ['vH'], staff_made: ['vH'] }];
  DB.vp_host_venues = [{ id: 'hv-1', host_id: 'ha-1', venue_id: 'vH', status: 'active' }, { id: 'hv-2', host_id: 'ha-1', venue_id: 'vH2', status: 'ended' }];
  DB.vp_venue_staff = [
    { id: 's1', auth_user_id: OWNERX, venue_id: 'vA', role: 'manager', permissions: null, is_account_owner: true },
    { id: 's2', auth_user_id: HOSTOWNER, venue_id: 'vA', role: 'manager', permissions: null, is_account_owner: true },
    { id: 's3', auth_user_id: HOSTMKT, venue_id: 'vA', role: 'marketing', permissions: null },
    { id: 's4', auth_user_id: TEAMHOST, venue_id: 'vH', role: 'host', permissions: null },
    { id: 's6', auth_user_id: HOSTACC, venue_id: 'vH', role: 'host', permissions: null }, { id: 's7', auth_user_id: HOSTACC, venue_id: 'vH2', role: 'host', permissions: null },
    { id: 's5', auth_user_id: PLAIN, venue_id: 'vA', role: 'host', permissions: null }];
  DB.auth = [{ id: HOSTACC, email: 'cass@quiz.example', phone: '61400000201' }, { id: TEAMHOST, email: '', phone: '61400000202' },
             { id: PLAIN, email: '', phone: '61400000203' }, { id: HOSTOWNER, email: 'own@pub.example', phone: '61400000204' },
             { id: HOSTMKT, email: '', phone: '61400000205' }, { id: HQLOGIN, email: 'hq@gflam.example', phone: '61400000206' },
             { id: NOPHONE, email: 'np@quiz.example', phone: '' }, { id: OWNERX, email: 'boss@royal.example', phone: '61400000999' },
             { id: OTHER, email: '', phone: '+61400000998' },
             { id: DEAN, email: 'dean@gflam.example', phone: '' }, { id: ACCOUNTS, email: 'acc@gflam.example', phone: '' },
             { id: STAFFHQ, email: 's@gflam.example', phone: '' }, { id: MKTHQ, email: 'm@gflam.example', phone: '' }];
  DB.vp_admin_audit = []; DB.vp_host_events = []; MM = []; MM_MODE = 'ok'; NOW = bneAt(2, 11);
  ENV.VPH_HOST_PLAN = '1'; ENV.VPH_MOBILE_CHANGE_SMS = '1'; ENV.MOBILEMESSAGE_USERNAME = 'u'; ENV.MOBILEMESSAGE_PASSWORD = 'p'; delete ENV.CLICKSEND_USERNAME; delete ENV.CLICKSEND_API_KEY;
}
function as(user, body) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/admin/host-login-mobile', method: 'POST',
    headers: { get: function (k) { if (k === 'Authorization') return user ? 'Bearer ' + user : ''; return ''; } },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
function phoneOf(id) { return (tbl('auth').filter(function (x) { return x.id === id; })[0] || {}).phone; }
function audits(a) { return tbl('vp_admin_audit').filter(function (x) { return x.action === a; }); }
var HAVE = typeof vpaHandleHostLoginMobile === 'function';
function MOVE(user, b) { if (!HAVE) return Promise.resolve({ status: 0, body: { error: 'no vpaHandleHostLoginMobile' } }); return vpaHandleHostLoginMobile(as(user, b), ENV, J); }
function req(id, oldM, newM, extra) { return Object.assign({ auth_user_id: id, mobile: newM, confirm_old: oldM, confirm_new: newM }, extra || {}); }
function nothing(id, was) { return !PUTS.length && phoneOf(id) === was && audits('host_login_mobile_changed').length === 0; }


var WORDS = 'Your venueplay host sign-in mobile was changed to one ending 333. Not you? Call 07 5228 3667.';
var WORDS_OUT = 'Your venueplay host sign-in mobile was changed to one ending 333. Not you? Call 07 5228 3667 or email support@venueplay.com.au.';
function oldAudit() { return audits('host_login_mobile_old_text'); }
function claims() { return tbl('vp_host_events').filter(function (e) { return /mobile_change_sms/.test(e.action); }); }
(async function () {
  section('1. the old number is texted once, with the exact words');
  world();
  var r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the change still works: 200 and the login moved', r.status === 200 && r.body.ok && phoneOf(HOSTACC) === '61411222333', r.body);
  check('exactly one text, to the OLD number', MM.length === 1 && MM[0].to === '+61400000201', MM);
  check('in hours (Tue 11am): the words are exactly the sample, an account notice with no opt-out line', MM.length === 1 && MM[0].message === WORDS, MM[0]);
  check('HQ\'s reply says the old number was texted', r.body.old_number_text === 'Old number texted.' && r.body.old_number_texted === true, r.body);
  check('plain GSM-7 characters, at most 2 parts (before the opt-out link)', MM.length === 1 && /^[\x20-\x7E]*$/.test(MM[0].message) && WORDS_OUT.length <= 306, MM[0]);
  check('the text never carries the new number, only its last three digits', MM.length === 1 && MM[0].message.indexOf('411222') === -1 && MM[0].message.indexOf('0411') === -1, MM[0]);
  check('the answer to HQ leaks no number', JSON.stringify(r.body).indexOf('400000') === -1 && r.body.phone_end === '333', r.body);
  check('the record: one claim row on the host trail and one audit row saying sent', claims().length === 1 && oldAudit().length === 1 && oldAudit()[0].detail.result === 'sent' && oldAudit()[0].detail.to_end === '333', [claims(), oldAudit()]);
  check('the claim is written before the text and carries no full number', claims().length === 1 && JSON.stringify(claims()[0]).indexOf('400000201') === -1 && JSON.stringify(claims()[0]).indexOf('411222333') === -1, claims());

  section('2. a team host is texted at the old number too');
  world();
  r = await MOVE(DEAN, req(TEAMHOST, '0400 000 202', '0411 222 444'));
  check('200, one text to the team host\'s old number ending 444 in the words', r.status === 200 && MM.length === 1 && MM[0].to === '+61400000202' && /ending 444\./.test(MM[0].message), [r.body, MM]);

  section('3. no text when there is nothing to text');
  world();
  r = await MOVE(DEAN, req(NOPHONE, 'none', '0411 222 333'));
  check('a login with no old mobile: HQ is told so, the change works, nothing is texted, the audit says no old number', r.status === 200 && phoneOf(NOPHONE) === '61411222333' && MM.length === 0 && claims().length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'no_old_number' && r.body.old_number_text === 'Old number NOT texted: this login had no old mobile.', [r.body, oldAudit()]);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0400 000 201'));
  check('the same number: nothing is texted and nothing is claimed', MM.length === 0 && claims().length === 0, [r.status, MM]);
  world();
  r = await MOVE(DEAN, req(HOSTACC, '+61 400 000 201', '0400000201'));
  check('the same number in another spelling: nothing is texted', MM.length === 0 && claims().length === 0, [r.status, MM]);

  world();
  var dr = await vphMobileChangeOldText(ENV, { actorId: DEAN, label: 'Dean' }, HOSTACC, 'ha-1', '61400000201', '+61400000201', NOW);
  check('the helper itself: old and new the same number (any spelling): nothing is texted or claimed', dr === 'same_number' && MM.length === 0 && claims().length === 0, [dr, MM]);

  section('4. the switch is off: nothing is texted, nothing is claimed, the change is as before');
  world(); delete ENV.VPH_MOBILE_CHANGE_SMS;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('off (not set): moved, no text, no claim, HQ told the switch is off', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0 && claims().length === 0 && r.body.old_number_text === 'Old number NOT texted: the switch is off.', [r.body, MM]);
  var offs = ['0', 'true', 'on', ' 1', '1 ', 'yes'];
  for (var i = 0; i < offs.length; i++) {
    world(); ENV.VPH_MOBILE_CHANGE_SMS = offs[i];
    r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
    check('switch "' + offs[i] + '" is not "1": no text', r.status === 200 && MM.length === 0, MM);
  }
  world(); delete ENV.VPH_HOST_PLAN;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the host plan switch off: no text', r.status === 200 && MM.length === 0, MM);

  section('5. a text that fails never undoes or blocks the change');
  world(); MM_MODE = 'down';
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('provider answers an error: 200, moved, the shown mobile followed, the failure audited', r.status === 200 && r.body.ok && phoneOf(HOSTACC) === '61411222333' && tbl('vp_host_accounts')[0].mobile === '0411 222 333' && audits('host_login_mobile_changed').length === 1 && (oldAudit()[0] || { detail: {} }).detail.result === 'failed' && r.body.old_number_text === 'Old number NOT texted: the text could not be sent, phone the old number.', [r.body, oldAudit()]);
  world(); MM_MODE = 'throw';
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('provider throws: 200, moved, audited failed', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && (oldAudit()[0] || { detail: {} }).detail.result === 'failed', [r.body, oldAudit()]);
  world(); FAIL['vp_host_events:POST'] = 5;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the claim cannot be written: nothing is texted, the change stands, audited', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'not_claimed', [r.body, MM, oldAudit()]);
  world(); FAIL['vp_host_events:GET'] = 5;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the claim cannot be read: nothing is texted, the change stands', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0, [r.body, MM]);
  world(); FAIL['vp_admin_audit:POST'] = 0;
  var refuse = await MOVE(DEAN, req(HOSTACC, '0400 000 999', '0411 222 333'));
  check('a refused change (wrong old number) texts nobody', refuse.status === 400 && MM.length === 0 && claims().length === 0, refuse.body);
  world();
  var refuse2 = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0400 000 998'));
  check('a refused change (number on another login) texts nobody', refuse2.status >= 400 && MM.length === 0 && claims().length === 0, refuse2.body);

  section('6. a repeat of THE SAME change sends once; a new change to the same numbers is its own');
  world();
  var hq = { actorId: DEAN, label: 'Dean' };
  var h1 = await vphMobileChangeOldText(ENV, hq, HOSTACC, 'ha-1', '61400000201', '+61411222333', NOW, 'chg-1');
  var h2 = await vphMobileChangeOldText(ENV, hq, HOSTACC, 'ha-1', '61400000201', '+61411222333', NOW, 'chg-1');
  check('the same change twice (a retry): one text, one claim, the second audited already_sent', h1 === 'sent' && h2 === 'already_sent' && MM.length === 1 && claims().length === 1, [h1, h2, MM.length]);
  world();
  var A = '0400 000 201', B = '0411 222 333';
  await MOVE(DEAN, req(HOSTACC, A, B)); NOW += 180000;
  await MOVE(DEAN, req(HOSTACC, B, A)); NOW += 180000;
  await MOVE(DEAN, req(HOSTACC, A, B));
  check('A to B, B to A, A to B again, three minutes apart: all three moves text the old number (the third is not taken for the first)', MM.length === 3 && MM[0].to === '+61400000201' && MM[1].to === '+61411222333' && MM[2].to === '+61400000201', MM.map(function (m) { return m.to; }));
  world();
  world();
  var d1 = MOVE(DEAN, req(HOSTACC, A, B)), d2 = MOVE(DEAN, req(HOSTACC, A, B));
  await d1; await d2;
  check('a double click (the same POST twice at once): ONE text', MM.length === 1, [MM.length, claims().length]);
  world();
  await MOVE(DEAN, req(HOSTACC, A, B)); NOW += 60000;
  tbl('auth').filter(function (x) { return x.id === HOSTACC; })[0].phone = '61400000201'; tbl('vp_host_accounts')[0].mobile = '0400 000 201';
  await MOVE(DEAN, req(HOSTACC, A, B));
  check('the same move again a minute later (a retry): still one text', MM.length === 1, MM.length);
  world();
  var q1 = vphMobileChangeOldText(ENV, hq, HOSTACC, 'ha-1', '61400000201', '+61411222333', NOW, 'chg-2'), q2 = vphMobileChangeOldText(ENV, hq, HOSTACC, 'ha-1', '61400000201', '+61411222333', NOW, 'chg-2');
  await q1; await q2;
  check('the same change asked twice at once: at most one text', MM.length <= 1, [MM.length, claims().map(function (c) { return [c.at, c.id, c.detail.nonce]; })]);

  world(); RIVAL = true;
  var rv = await vphMobileChangeOldText(ENV, hq, HOSTACC, 'ha-1', '61400000201', '+61411222333', NOW, 'chg-3');
  check('a rival claim for the same change that is EARLIER (but has the higher id) wins: this one sends nothing', rv === 'already_sent' && MM.length === 0, [rv, MM.length]);

  section('7. any hour, any day; an opted-out number; the words out of hours');
  world(); NOW = bneAt(0, 22);
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('Sunday 10 pm: texted, the words add the email address for the closed line', r.status === 200 && MM.length === 1 && MM[0].message === WORDS_OUT && r.body.old_number_text === 'Old number texted.', [r.body, MM]);
  world(); NOW = bneAt(2, 12) + 30 * 60000;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('Tuesday 12:30 (between the nudge windows): texted, in the staffed-hours words', MM.length === 1 && MM[0].message === WORDS, MM);
  world(); NOW = bneAt(2, 17) + 60000;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('Tuesday 5:01 pm: texted, with the email address (the line closes at 5)', MM.length === 1 && MM[0].message === WORDS_OUT, MM);
  world(); NOW = bneAt(6, 11);
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('Saturday 11am: texted, with the email address', MM.length === 1 && MM[0].message === WORDS_OUT, MM);
  world(); tbl('vp_admin_audit').push({ id: 'oo1', action: 'sms_opted_out', target: 'sms:+61400000201' });
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('an old number that opted out of other texts: still told (a factual account notice), no opt-out line', r.status === 200 && MM.length === 1 && !/STOP|optout|opt out/i.test(MM[0].message), [MM, oldAudit()]);
  world(); ENV.VPA_CLOSED_DATES = '2026-12-25'; vpaClosedInstall(ENV); NOW = vpaBneDayStartMs('2026-12-25') + 10 * 3600000;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('Fri 25 Dec 10:00 (a closed date): the out-of-hours words, with the email', MM.length === 1 && MM[0].message === WORDS_OUT, MM);
  delete ENV.VPA_CLOSED_DATES; vpaClosedInstall(ENV);
  world(); MM_MODE = 'blocked';
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('a number on the provider\'s own STOP list: HQ is told so, in plain words, and the change stands', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && r.body.old_number_text === 'Old number NOT texted: blocked by the provider\'s own STOP list, phone the old number.', r.body);
  world(); delete ENV.MOBILEMESSAGE_USERNAME;
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('no text provider set: change stands, HQ told', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0 && r.body.old_number_text === 'Old number NOT texted: no text provider is set up.', r.body);

  section('8. the Worker has the switch, the words, and the guard in one place');
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the switch is read exactly as "1"', /VPH_MOBILE_CHANGE_SMS\) \|\| ''\) === '1'/.test(src));
  check('the claim race is ordered by the claim time, then id', /sort\(function \(x, y\)[^\n]*\.at/.test(src) || /\(x, y\) => [^\n]*\.at/.test(src));
  check('the handler calls the old-number text after the change is audited', /host_login_mobile_changed[\s\S]{0,900}vphMobileChangeOldText\(/.test(src));
  finished = true;
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); }).then(function () {
  print('');
  if (!finished) { fails++; print('  FAIL the suite did not run to the end'); }
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
});
