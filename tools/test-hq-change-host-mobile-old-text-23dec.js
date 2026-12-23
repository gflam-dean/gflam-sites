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
var REAL_NOW = Date.now, NOW = 0; Date.now = function () { return NOW; };
function bneAt(dow, hour) { var day = vpaBneDay(REAL_NOW.call(Date)); for (var i = 0; i < 7 && vpaWeekday(day) !== dow; i++) day = vpaAddDays(day, 1); return vpaBneDayStartMs(day) + hour * 3600000; }
var MM = [], MM_MODE = 'ok';
var PUTS = [], SEARCH_BLIND = false, AUTH_PAGE_FAIL = false, AUTH_GET_FAIL = false, READS = [];
var rigFetch = globalThis.fetch;
globalThis.fetch = function (url, opts) {
  var u = String(url); opts = opts || {};
  if (u.indexOf('api.mobilemessage.com.au/v1/messages') !== -1) { var mm = JSON.parse(opts.body).messages[0]; MM.push(mm);
    if (MM_MODE === 'down') return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve({}); } });
    if (MM_MODE === 'throw') return Promise.reject(new Error('network'));
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ results: [{ status: 'success', message_id: 'mm1' }] }); } }); }
  if (/\/rest\/v1\/vp_host_(accounts|team)\?/.test(u)) READS.push(u);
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
function oldAudit() { return audits('host_login_mobile_old_text'); }
function claims() { return tbl('vp_host_events').filter(function (e) { return /mobile_change_sms/.test(e.action); }); }
(async function () {
  section('1. the old number is texted once, with the exact words');
  world();
  var r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the change still works: 200 and the login moved', r.status === 200 && r.body.ok && phoneOf(HOSTACC) === '61411222333', r.body);
  check('exactly one text, to the OLD number', MM.length === 1 && MM[0].to === '+61400000201', MM);
  check('the words are exactly the sample, then the opt-out link line', MM.length === 1 && MM[0].message === WORDS + ' {optout}', MM[0]);
  check('plain GSM-7 characters, at most 2 parts (before the opt-out link)', MM.length === 1 && /^[\x20-\x7E]*$/.test(MM[0].message) && (WORDS.length + 24) <= 306, MM[0]);
  check('the text never carries the new number, only its last three digits', MM.length === 1 && MM[0].message.indexOf('411222') === -1 && MM[0].message.indexOf('0411') === -1, MM[0]);
  check('the answer to HQ is unchanged (no new fields leak a number)', JSON.stringify(r.body).indexOf('400000') === -1 && r.body.phone_end === '333', r.body);
  check('the record: one claim row on the host trail and one audit row saying sent', claims().length === 1 && oldAudit().length === 1 && oldAudit()[0].detail.result === 'sent' && oldAudit()[0].detail.to_end === '333', [claims(), oldAudit()]);
  check('the claim is written before the text and carries no full number', claims().length === 1 && JSON.stringify(claims()[0]).indexOf('400000201') === -1 && JSON.stringify(claims()[0]).indexOf('411222333') === -1, claims());

  section('2. a team host is texted at the old number too');
  world();
  r = await MOVE(DEAN, req(TEAMHOST, '0400 000 202', '0411 222 444'));
  check('200, one text to the team host\'s old number ending 444 in the words', r.status === 200 && MM.length === 1 && MM[0].to === '+61400000202' && /ending 444\./.test(MM[0].message), [r.body, MM]);

  section('3. no text when there is nothing to text');
  world();
  r = await MOVE(DEAN, req(NOPHONE, 'none', '0411 222 333'));
  check('a login with no old mobile: the change works, nothing is texted, the audit says no old number', r.status === 200 && phoneOf(NOPHONE) === '61411222333' && MM.length === 0 && claims().length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'no_old_number', [r.body, oldAudit()]);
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
  check('off (not set): moved, no text, no claim', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0 && claims().length === 0, [r.body, MM]);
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
  check('provider answers an error: 200, moved, the shown mobile followed, the failure audited', r.status === 200 && r.body.ok && phoneOf(HOSTACC) === '61411222333' && tbl('vp_host_accounts')[0].mobile === '0411 222 333' && audits('host_login_mobile_changed').length === 1 && (oldAudit()[0] || { detail: {} }).detail.result === 'failed', [r.body, oldAudit()]);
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

  section('6. a repeat sends once');
  world();
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('first: one text', MM.length === 1);
  /* the same change again, as a retry would arrive: the login is put back on its old number so the request is valid again */
  tbl('auth').filter(function (x) { return x.id === HOSTACC; })[0].phone = '61400000201'; tbl('vp_host_accounts')[0].mobile = '0400 000 201';
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('the same change repeated: still one text in all, one claim', MM.length === 1 && claims().length === 1, [MM.length, claims().length]);
  check('the repeat is audited as already sent', oldAudit().length === 2 && oldAudit()[1].detail.result === 'already_sent', oldAudit());
  world();
  var p1 = MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333')), p2 = MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  await p1; await p2;
  check('two at once: at most one text', MM.length <= 1, MM.length);

  section('7. texting hours, opt-out, provider');
  world(); NOW = bneAt(0, 11);
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('a Sunday: the change is made, no text, audited held, nothing claimed', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0 && claims().length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'held', [r.body, oldAudit()]);
  world(); NOW = bneAt(2, 20);
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('8 pm: held, no text', r.status === 200 && MM.length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'held', oldAudit());
  world(); tbl('vp_admin_audit').push({ id: 'oo1', action: 'sms_opted_out', target: 'sms:+61400000201' });
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('an old number that opted out: no text, audited', r.status === 200 && MM.length === 0 && (oldAudit()[0] || { detail: {} }).detail.result === 'opted_out', [MM, oldAudit()]);
  world(); delete ENV.MOBILEMESSAGE_USERNAME; ENV.CLICKSEND_USERNAME = 'c'; ENV.CLICKSEND_API_KEY = 'k';
  r = await MOVE(DEAN, req(HOSTACC, '0400 000 201', '0411 222 333'));
  check('only the backup provider is set: no text (it cannot carry the opt-out), change stands', r.status === 200 && phoneOf(HOSTACC) === '61411222333' && MM.length === 0, [r.body, MM]);

  section('8. the Worker has the switch, the words, and the guard in one place');
  var src = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the switch is read exactly as "1"', /VPH_MOBILE_CHANGE_SMS\) \|\| ''\) === '1'/.test(src));
  check('the handler calls the old-number text after the change is audited', /host_login_mobile_changed[\s\S]{0,900}vphMobileChangeOldText\(/.test(src));
  finished = true;
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); }).then(function () {
  print('');
  if (!finished) { fails++; print('  FAIL the suite did not run to the end'); }
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
});
