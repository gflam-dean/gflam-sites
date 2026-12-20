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
  if (r.status === 500) {
    check('/account answers the same words', d2.indexOf('vp_venues_name_len') !== -1, d2);
    LEAKS.forEach(function (w) { check('/account: "' + w + '" is not in the answer', d2.indexOf(w) === -1, d2); });
  } else {
    // the handler name above is only a guess at a route that exists; fall back to any /account route the Worker really has
    r = await boom('/account/optin-export', 'vpbOptinExport', new Error(PG));
    d2 = String(r.body._detail || '');
    check('/account (optin-export) answers a 500', r.status === 500, r);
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
