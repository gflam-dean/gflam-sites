/* SHOW CONTACT ON A "STARTED SIGN-UP, DID NOT FINISH" TICKET (Jobs row 883, review M2, 26 Dec 2026).
   venueplay/app/vp-helpdesk-hq.js, run. A ticket the unfinished sign-up sweep raised (raised_by
   'automatic (unfinished sign-up)', channel manual) ends with
     "Sign-up start: <id> (an HQ owner or accounts login can look the contact up)"
   For an HQ owner or accounts login only (hq.html's canBilling, through window.hqHome), the open ticket shows a
   "Show contact" button. It POSTs /admin/signup-start-contact { start_id } and paints the answer under the ticket with
   textContent only (name, mobile, email, venue, postcode, state, started, codes requested, tries, door) and
   "Opened by <who>: this view is recorded". Errors: 401/403 "Owner or accounts only", 404 "This start is not pending
   any more", anything else "Could not load the contact, try again". A staff login never sees the button. The ticket
   text itself is unchanged (the last 3 digits only). The Worker side is tools/test-signup-unfinished-ticket-26dec.js.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-hq-signup-contact-26dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 500) : '')); } }
function section(t) { print(''); print(t); }
var SRC = readFile('venueplay/app/vp-helpdesk-hq.js');

/* A small DOM: createElement / createTextNode / appendChild / textContent. innerHTML is recorded on every node, so a test
   can see that no value ever went in as markup. */
var INNER = [];
function node(tag) {
  var n = { tag: tag, children: [], className: '', _text: '', disabled: false, listeners: {},
    appendChild: function (c) { this.children.push(c); return c; },
    addEventListener: function (k, f) { this.listeners[k] = f; } };
  Object.defineProperty(n, 'textContent', { get: function () { return this._text + this.children.map(function (c) { return c.textContent; }).join(''); },
    set: function (v) { this._text = String(v); this.children = []; } });
  Object.defineProperty(n, 'innerHTML', { get: function () { return ''; }, set: function (v) { INNER.push(String(v)); } });
  return n;
}
var ELS = {};
var W = { document: { getElementById: function (id) { return ELS[id] || null; }, addEventListener: function () {}, querySelector: function () { return null; },
    createElement: function (t) { return node(t); }, createTextNode: function (t) { var x = node('#text'); x._text = String(t); return x; } },
  location: { hash: '' }, addEventListener: function () {}, navigator: {} };
var CAN = true;
W.hqHome = { canBilling: function () { return CAN; } };
var CALLS = [], ANSWER = null;
W.fetch = function (url, opts) { CALLS.push({ url: url, opts: opts }); return ANSWER(); };
W.VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'tok-1' } } }); } } }; } };
(new Function('window', 'setTimeout', SRC))(W, function () {});
var C = W.VPHelpdesk && W.VPHelpdesk._sc;
function settle() { for (var i = 0; i < 12; i++) drainMicrotasks(); }
function R(status, body, badJson) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return badJson ? Promise.reject(new Error('x')) : Promise.resolve(body); } }); }

var ID = '5a000000-0000-4000-8000-000000000001';
var LINE = 'Sign-up start: ' + ID + ' (an HQ owner or accounts login can look the contact up)';
function tk(o) { return Object.assign({ id: 't1', ticket_no: 1201, raised_by: 'automatic (unfinished sign-up)', channel: 'manual', brand: 'venueplay',
  message: 'Someone started a venueplay sign-up and did not finish it.\n\nVenue: St Kilda Sports Club\n\nNothing has been sent to them.\n' + LINE }, o || {}); }

(async function () {
  section('1. The page hands its Show contact helpers to the test');
  check('VPHelpdesk._sc has startId, canSee, buttonHtml, error, lines, load, paint, wire', !!(C && C.startId && C.canSee && C.buttonHtml && C.error && C.lines && C.load && C.paint && C.wire));
  if (!C) { print(''); print('1 of 1 checks FAILED'); return; }

  section('2. Which tickets carry a start id (the exact shape the Worker writes, from the sweep only)');
  check('a sweep ticket: the id', C.startId(tk()) === ID, C.startId(tk()));
  check('no "Sign-up start" line: none', C.startId(tk({ message: 'Venue: X' })) === null);
  check('a customer ticket that typed the line (web form): none', C.startId(tk({ raised_by: null, channel: 'web_form' })) === null);
  check('another sweep\'s ticket (raised_by differs): none', C.startId(tk({ raised_by: 'automatic (day 21 games check)' })) === null);
  check('raised_by right but channel not manual: none', C.startId(tk({ channel: 'email' })) === null);
  check('an id in capitals: none', C.startId(tk({ message: 'x\n' + LINE.replace(ID, ID.toUpperCase()) })) === null);
  check('an id that is not version 4: none', C.startId(tk({ message: 'x\n' + LINE.replace(ID, '5a000000-0000-1000-8000-000000000001') })) === null);
  check('a short id: none', C.startId(tk({ message: 'x\nSign-up start: 5a000000-0000-4000-8000-00000000001 (an HQ owner or accounts login can look the contact up)' })) === null);
  check('the line with something hostile tacked on: none', C.startId(tk({ message: 'x\n' + LINE + '<img src=x onerror=alert(1)>' })) === null);
  check('the line mid-sentence (not its own line): none', C.startId(tk({ message: 'see ' + LINE })) === null);
  check('no ticket: none', C.startId(null) === null);

  section('3. The button: owner and accounts only, and only on such a ticket');
  CAN = true;
  var bh = C.buttonHtml(tk());
  check('owner or accounts: "Show contact" button and its answer box', /<button class="mini" id="hdScBtn" type="button">Show contact<\/button>/.test(bh) && /<div id="hdScOut"><\/div>/.test(bh), bh);
  check('...and the button holds no id or contact (the id is read again on the click)', bh.indexOf(ID) < 0, bh);
  check('a ticket without the line: no button', C.buttonHtml(tk({ message: 'hello' })) === '');
  CAN = false;
  check('a staff login (canBilling false): no button at all', C.buttonHtml(tk()) === '' && C.canSee() === false);
  CAN = 'yes';
  check('canBilling answering anything but true: no button', C.buttonHtml(tk()) === '');
  CAN = true; var keep = W.hqHome; W.hqHome = undefined;
  check('no hqHome (the page loaded outside HQ): no button', C.buttonHtml(tk()) === '' && C.canSee() === false);
  W.hqHome = { canBilling: function () { throw new Error('boom'); } };
  check('canBilling throwing: no button, no throw', C.buttonHtml(tk()) === '');
  W.hqHome = keep;

  section('4. The click: POST /admin/signup-start-contact { start_id } with the sign-in, and the answer');
  var GOOD = { ok: true, viewed_by: 'Dean', start: { id: ID, contact_name: 'Jo <img src=x onerror=alert(1)>', mobile: '0412 345 678', email: 'jo@club.com.au',
    venue_name: 'St Kilda <script>x</script> Club', postcode: '3182', au_state: 'VIC', created_at: '2026-12-20T05:10:00.000Z', code_sent_count: 1, attempts: 0, door: 'free start' } };
  CALLS = []; ANSWER = function () { return R(200, GOOD); };
  var got = null; C.load(ID).then(function (x) { got = x; }); settle();
  check('one POST to /admin/signup-start-contact', CALLS.length === 1 && /\/admin\/signup-start-contact$/.test(CALLS[0].url) && CALLS[0].opts.method === 'POST', CALLS.map(function (c) { return c.url; }));
  check('...the body is { start_id }', CALLS[0] && CALLS[0].opts.body === JSON.stringify({ start_id: ID }), CALLS[0] && CALLS[0].opts.body);
  check('...with the HQ sign-in', CALLS[0] && CALLS[0].opts.headers.Authorization === 'Bearer tok-1', CALLS[0] && CALLS[0].opts.headers);
  check('the answer: the start and who opened it', got && got.start && got.start.mobile === '0412 345 678' && got.by === 'Dean', got);
  var L = C.lines(GOOD.start);
  check('the lines, in order: Name, Mobile, Email, Venue, Postcode, State, Started, Codes requested, Tries, Door',
    L.map(function (x) { return x[0]; }).join('|') === 'Name|Mobile|Email|Venue|Postcode|State|Started|Codes requested|Tries|Door', L);
  check('...Codes requested 1, Tries 0, Door free start', L[7][1] === '1' && L[8][1] === '0' && L[9][1] === 'free start', L);
  check('...no email reads "None given"', C.lines(Object.assign({}, GOOD.start, { email: null }))[2][1] === 'None given');

  section('5. Painted with textContent only: a hostile name or venue stays text');
  INNER = [];
  var out = node('div'); out.textContent = 'old';
  C.paint(out, got);
  var all = out.textContent;
  check('the painted text has the name and venue exactly as typed', all.indexOf('Jo <img src=x onerror=alert(1)>') >= 0 && all.indexOf('St Kilda <script>x</script> Club') >= 0, all);
  check('...and the mobile, email, postcode, state, codes, tries, door', ['0412 345 678', 'jo@club.com.au', '3182', 'VIC', 'Codes requested: 1', 'Tries: 0', 'Door: free start'].every(function (w) { return all.indexOf(w) >= 0; }), all);
  check('...the note "Opened by Dean: this view is recorded"', all.indexOf('Opened by Dean: this view is recorded') >= 0, all);
  check('...the old contents are gone', all.indexOf('old') !== 0, all);
  check('NOTHING went in as markup (no innerHTML set while painting)', INNER.length === 0, INNER);
  check('no em or en dash in the painted words', !/[–—]/.test(all));
  var out2 = node('div'); C.paint(out2, { start: GOOD.start, by: '' });
  check('no viewed_by: "Opened by you: this view is recorded"', out2.textContent.indexOf('Opened by you: this view is recorded') >= 0, out2.textContent);

  section('6. Errors in plain HQ words');
  var cases = [[403, 'Owner or accounts only'], [401, 'Owner or accounts only'], [404, 'This start is not pending any more'],
    [503, 'Could not load the contact, try again'], [500, 'Could not load the contact, try again'], [502, 'Could not load the contact, try again']];
  for (var i = 0; i < cases.length; i++) {
    (function (c) { ANSWER = function () { return R(c[0], { error: 'worker words <b>' }); }; })(cases[i]);
    var e1 = null; C.load(ID).then(function (x) { e1 = x; }); settle();
    check(cases[i][0] + ': "' + cases[i][1] + '"', e1 && e1.error === cases[i][1] && !e1.start, e1);
  }
  ANSWER = function () { return Promise.reject(new Error('offline')); };
  var e2 = null; C.load(ID).then(function (x) { e2 = x; }); settle();
  check('no network: "Could not load the contact, try again"', e2 && e2.error === 'Could not load the contact, try again', e2);
  ANSWER = function () { return R(200, null, true); };
  var e3 = null; C.load(ID).then(function (x) { e3 = x; }); settle();
  check('a 200 that is not JSON: "Could not load the contact, try again"', e3 && e3.error === 'Could not load the contact, try again', e3);
  ANSWER = function () { return R(200, { ok: true }); };
  var e4 = null; C.load(ID).then(function (x) { e4 = x; }); settle();
  check('a 200 with no start: "Could not load the contact, try again"', e4 && e4.error === 'Could not load the contact, try again', e4);
  INNER = [];
  var out3 = node('div'); C.paint(out3, { error: 'This start is not pending any more' });
  check('an error is painted as text', out3.textContent === 'This start is not pending any more' && INNER.length === 0, out3.textContent);

  section('7. Wired into the open ticket: the button under what they wrote, the click loads and paints');
  ELS = { hdScBtn: node('button'), hdScOut: node('div') };
  ANSWER = function () { return R(200, GOOD); }; CALLS = [];
  C.wire(tk());
  check('the click is wired on #hdScBtn', typeof ELS.hdScBtn.listeners.click === 'function');
  ELS.hdScBtn.listeners.click(); settle();
  check('a click loads it once and paints it in #hdScOut', CALLS.length === 1 && ELS.hdScOut.textContent.indexOf('0412 345 678') >= 0, ELS.hdScOut.textContent);
  check('...and the button is usable again', ELS.hdScBtn.disabled === false);
  CAN = false; ELS = { hdScBtn: node('button'), hdScOut: node('div') }; C.wire(tk());
  check('staff: nothing is wired even if a button were there', !ELS.hdScBtn.listeners.click);
  CAN = true; ELS = {};
  var src = SRC.slice(SRC.indexOf('  function openTicket('), SRC.indexOf('  function openTicket(') + 20000);
  check('openTicket puts the button right under what they wrote', /hdEsc\(t\.message \|\| "\(no message\)"\) \+ "<\/div>" \+\s*scButtonHtml\(t\) \+/.test(src), null);
  check('openTicket wires it once the ticket is drawn', /\n      scWire\(t\);/.test(src), null);

  section('8. The page still parses');
  var parsed = true; try { new Function(SRC); } catch (e) { parsed = String(e); }
  check('vp-helpdesk-hq.js parses (as the gate parses it)', parsed === true, parsed);
})().then(function () { print(''); print(bad ? (bad + ' of ' + ran + ' checks FAILED') : 'ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('CRASH ' + (e && e.stack || e)); print('1 of 1 checks FAILED'); });
