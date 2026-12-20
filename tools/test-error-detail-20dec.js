/* A 500 ON /account OR /admin NEVER HANDS THE CALLER THE DATABASE'S ROW OR AN INTERNAL ERROR (breaker hq-public, 20 Dec 2026;
   open since the 13 Nov security audit, item B10).

   THE FAULT. The billing Worker's catch-all answered every unexpected error on a path starting /account or /admin with
   body._detail = the constraint and column names PLUS the first 500 characters of the raw error. vpaInsert's error carries
   PostgREST's whole answer, and for a check failure that is {"details":"Failing row contains (...)"}: the whole row, other
   columns included (a mobile, an email, an internal note, a Stripe id). billing.html prints _detail under the error. The same
   500 is given to a caller who has not signed in when a route throws before its auth check, and to any JS error text
   ("Cannot read properties of undefined (reading 'x')", a function name, a secret's name in a thrown message).

   THE FIX under test: vpaErrorDetail(err). The words a person at a desk needs ("vp_venues insert failed", which constraint, which
   column, PostgREST's own one line "message") and nothing else: never "details", "hint", the row, a stack, a non-database
   error's text, and never more than 240 characters. Paths outside /account and /admin carry no _detail at all, as before.

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-error-detail-20dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
  if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
Response.redirect = function (u, s) { return { redirect: u, status: s }; };
load('tools/rig-billing-worker.js');

var LOGS = [];
console.log = function (m) { LOGS.push(String(m)); };
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };

function req(path) {
  return { method: 'POST', url: 'https://venueplay-api.example' + path, headers: { get: function () { return null; } },
    text: function () { return Promise.resolve('{}'); }, json: function () { return Promise.resolve({}); } };
}
async function boom(path, handlerName, err) {
  var saved = globalThis[handlerName];
  globalThis[handlerName] = async function () { throw err; };
  try {
    var res = await _d.fetch(req(path), ENV);
    return { status: res.status, body: JSON.parse(res.body) };
  } finally { globalThis[handlerName] = saved; }
}

var ROW = 'Failing row contains (11111111-2222, owner@private.example, +61400111222, INTERNAL NOTE: pays late, cus_SECRET99, sub_SECRET77)';
var PG = 'vp_venues insert failed: ' + JSON.stringify({ code: '23514', details: ROW, hint: null,
  message: 'new row for relation "vp_venues" violates check constraint "vp_venues_name_len"' });
var LEAKS = ['owner@private.example', '+61400111222', 'INTERNAL NOTE', 'cus_SECRET99', 'sub_SECRET77', 'Failing row', 'details'];

async function main() {
  section('a database refusal on an /admin route: the words a desk needs, never the row');
  var r = await boom('/admin/logins', 'vpaHandleLogins', new Error(PG));
  check('still a 500 with the plain customer line', r.status === 500 && /Something went wrong on our end/.test(r.body.error), r);
  var d = String(r.body._detail || '');
  check('the constraint name is kept', d.indexOf('vp_venues_name_len') !== -1, d);
  check('the table and the step are kept ("vp_venues insert failed")', d.indexOf('vp_venues insert failed') !== -1, d);
  check('PostgREST\'s one-line message is kept', d.indexOf('violates check constraint') !== -1, d);
  LEAKS.forEach(function (w) { check('"' + w + '" is not in the answer', d.indexOf(w) === -1 && JSON.stringify(r.body).indexOf(w) === -1, d); });
  check('240 characters at most', d.length <= 240, d.length);

  section('the same on /account');
  r = await boom('/account/venues', 'vpbVenues', new Error(PG));
  var d2 = String(r.body._detail || '');
  check('the /account route guess (vpbVenues) is a real route, or the fallback is used', r.status === 500 || r.status === 404, r.status);
  if (r.status === 500) {
    check('/account answers the same words', d2.indexOf('vp_venues_name_len') !== -1, d2);
    LEAKS.forEach(function (w) { check('/account: "' + w + '" is not in the answer', d2.indexOf(w) === -1, d2); });
  } else {
    // the handler name above is only a guess at a route that exists; fall back to any /account route the Worker really has
    r = await boom('/account/optin-export', 'vpbOptinExport', new Error(PG));
    d2 = String(r.body._detail || '');
    check('/account (optin-export) answers a 500', r.status === 500, r);
    check('/account (optin-export) answers the same words: the constraint is kept', d2.indexOf('vp_venues_name_len') !== -1, d2);
    LEAKS.forEach(function (w) { check('/account: "' + w + '" is not in the answer', d2.indexOf(w) === -1, d2); });
  }

  section('an error that is not the database\'s: no text at all');
  var inner = [
    new Error('Cannot read properties of undefined (reading \'stripe_customer\')'),
    new Error('Invalid API Key provided: sk_live_ABCDEF123456'),
    new Error('fetch failed: https://abcd.supabase.co/rest/v1/venueplay_founding?select=*&service_role=eyJhbGciOi'),
    'a plain string thrown'
  ];
  for (var i = 0; i < inner.length; i++) {
    r = await boom('/admin/logins', 'vpaHandleLogins', inner[i]);
    var txt = JSON.stringify(r.body);
    check('error ' + (i + 1) + ': a 500 and the plain line only', r.status === 500 && !('_detail' in r.body && String(r.body._detail).length > 0), r.body);
    check('error ' + (i + 1) + ': none of its words reach the caller', !/stripe_customer|sk_live|supabase|service_role|plain string/.test(txt), txt);
  }

  section('a column or constraint named in plain Postgres text is still kept');
  r = await boom('/admin/logins', 'vpaHandleLogins', new Error('vp_venues update failed: ' + JSON.stringify({ code: '23502', details: ROW, message: 'null value in column "postcode" of relation "vp_venues" violates not-null constraint' })));
  d = String(r.body._detail || '');
  check('COLUMN: postcode is kept, the row is not', d.indexOf('postcode') !== -1 && d.indexOf('owner@private.example') === -1, d);
  r = await boom('/admin/logins', 'vpaHandleLogins', new Error('vp_venues insert failed: ' + JSON.stringify({ code: '23505', details: 'Key (email)=(owner@private.example) already exists.', message: 'duplicate key value violates unique constraint "vp_venues_email_key"' })));
  d = String(r.body._detail || '');
  check('a duplicate key: the constraint is kept, the key value (an email) is not', d.indexOf('vp_venues_email_key') !== -1 && d.indexOf('owner@private.example') === -1, d);

  section('a very long database message is cut');
  r = await boom('/admin/logins', 'vpaHandleLogins', new Error('vp_venues insert failed: ' + JSON.stringify({ code: '23514', message: 'violates check constraint "c1" ' + new Array(600).join('word ') })));
  d = String(r.body._detail || '');
  check('cut to 240 characters, the constraint still first', d.length > 100 && d.length <= 240 && d.indexOf('CONSTRAINT: c1') !== -1, d.length);

  section('the 500 leaves ONE bounded trace in the server log, with no secrets');
  LOGS.length = 0;
  r = await boom('/admin/logins', 'vpaHandleLogins', new Error(PG));
  var mine = LOGS.filter(function (l) { return /\[500\]/.test(l); });
  check('exactly one log line', mine.length === 1, LOGS);
  var line = mine[0] || '';
  check('it names the route, the status and the step', line.indexOf('/admin/logins') !== -1 && line.indexOf('500') !== -1 && line.indexOf('vp_venues insert failed') !== -1, line);
  check('it carries the constraint name', line.indexOf('vp_venues_name_len') !== -1, line);
  LOGS.length = 0;
  r = await boom('/admin/logins', 'vpaHandleLogins', new Error('Cannot read properties of undefined (reading \'stripe_customer\')'));
  line = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  check('a non-database 500 now leaves its words in the log (the caller still gets none)', line.indexOf('stripe_customer') !== -1 && !('_detail' in r.body), line);
  LOGS.length = 0;
  var JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEFghiJKLmnoPQRstu';
  var SK = 'sk_' + 'live_ABCDEF1234567890abcdef';
  await boom('/admin/logins', 'vpaHandleLogins', new Error('Stripe said Invalid API Key ' + SK + ' while calling with Authorization: Bearer ' + JWT + ' apikey=SBSECRETVALUE123 whsec_' + 'ABCDEFGH12345678 password: hunter22hunter22hunter22hunter22xx LONGBLOBabcdefghijklmnopqrstuvwxyz0123456789 Bearer OPAQUEBEARER1 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.SHORTSIGVALUE'));
  line = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  ['ABCDEF1234567890abcdef', 'eyJhbGci', 'SBSECRETVALUE123', 'ABCDEFGH12345678', 'hunter22', 'LONGBLOBabcdef', 'OPAQUEBEARER1', 'SHORTSIGVALUE'].forEach(function (w) { check('"' + w + '" is not in the log line', line.indexOf(w) === -1, line); });
  check('the line still says something happened', line.indexOf('Stripe said') !== -1, line);
  LOGS.length = 0;
  await boom('/admin/logins', 'vpaHandleLogins', new Error(new Array(1001).join('word ') + ' tail'));
  line = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  LOGS.length = 0;
  await boom('/admin/logins', 'vpaHandleLogins', new Error(new Array(101).join('word ') + 'ENDMARK'));
  var l300 = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  check('the raw message is cut to 300 characters in the log', l300.indexOf('word') !== -1 && l300.indexOf('ENDMARK') === -1, l300.length);
  LOGS.length = 0;
  await boom('/admin/logins', 'vpaHandleLogins', new Error(new Array(1001).join('word ') + ' tail'));
  line = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  check('a 5000 character error makes a log line of 700 characters at most', line.length > 0 && line.length <= 700, line.length);
  LOGS.length = 0;
  var tokReq = req('/stop/AbCdEf0123456789AbCdEf0123456789xyz');
  tokReq.headers = { get: function (k) { return /authorization/i.test(k) ? 'Bearer HEADERSECRET9876543210abcdef' : null; } };
  var savedS = globalThis.vpaHandleOnboardingStopThrow;
  var savedH = globalThis.vpaHandleOnboardingStop; globalThis.vpaHandleOnboardingStop = async function () { throw new Error('boom'); };
  tokReq.method = 'GET';
  try { await _d.fetch(tokReq, ENV); } finally { globalThis.vpaHandleOnboardingStop = savedH; }
  line = LOGS.filter(function (l) { return /\[500\]/.test(l); })[0] || '';
  check('a token in the address is hidden, and no header value is logged', line.indexOf('/stop/') !== -1 && line.indexOf('AbCdEf0123456789') === -1 && line.indexOf('HEADERSECRET') === -1, line);

  section('the coaster add: a database refusal says the table and step, never the failing row');
  DB = { vp_platform_admins: [{ auth_user_id: 'u-owner', label: 'Dean', role: 'owner' }], vp_coaster_venues: [], vp_venues: [], vp_admin_audit: [] };
  var realFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (/\/rest\/v1\/vp_coaster_venues/.test(String(url)) && opts && opts.method === 'POST') {
      return Promise.resolve({ ok: false, status: 400, text: function () { return Promise.resolve(PG.replace('vp_venues insert failed: ', '')); }, json: function () { return Promise.resolve({}); } });
    }
    return realFetch(url, opts);
  };
  var cr = { method: 'POST', url: 'https://venueplay-api.example/admin/coaster/add', headers: { get: function (k) { return /authorization/i.test(k) ? 'Bearer u-owner' : null; } },
    text: function () { return Promise.resolve(JSON.stringify({ name: 'Leaky Arms', postcode: '4000' })); }, json: function () { return Promise.resolve({ name: 'Leaky Arms', postcode: '4000' }); } };
  var cres = await _d.fetch(cr, ENV);
  var cb = JSON.parse(cres.body);
  globalThis.fetch = realFetch;
  check('the coaster add answers 500 with its own words', cres.status === 500 && /The coaster venue was not saved/.test(cb.error), cb);
  check('and they name the table and step', /vp_coaster_venues insert failed/.test(cb.error), cb.error);
  LEAKS.forEach(function (w) { check('coaster add: "' + w + '" is not in the answer', cb.error.indexOf(w) === -1, cb.error); });
  check('the sentence ends once, not "..)."', !/\.\)/.test(cb.error) && !/\.\./.test(cb.error), cb.error);

  section('billing.html joins the words without a double full stop');
  var BH = readFile('venueplay/app/billing.html');
  var at = BH.indexOf('j._detail');
  var stmt = BH.slice(BH.lastIndexOf('if (j && j.error && j._detail)', at), BH.indexOf('}', at) + 1);
  var jj = { error: 'Something went wrong on our end. Please try again.', _detail: 'vp_venues insert failed. CONSTRAINT: x.' };
  (function (j) { eval(stmt); })(jj);
  check('the page shows "again. vp_venues..." with one full stop', /again\. vp_venues/.test(jj.error) && jj.error.indexOf('..') === -1, jj.error);

  section('paths that never had a detail still have none');
  r = await boom('/host-signup/begin', 'vhsBegin', new Error(PG));
  check('a public path: a 500 and no _detail', r.status === 500 && !('_detail' in r.body), r);

  print('');
  if (bad) { print(bad + ' of ' + ran + ' checks FAILED'); throw new Error('error detail: ' + bad + ' failed'); } else print('ALL ' + ran + ' CHECKS PASSED');
}
var done = false;
main().then(function () { done = true; }, function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); done = true; });
drainMicrotasks();
if (!done) print('  FAIL the suite never finished');
