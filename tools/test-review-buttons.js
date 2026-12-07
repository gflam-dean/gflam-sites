/* DEAN'S YES / NO / EDIT BUTTONS ON THE PROSPECT REVIEW EMAIL, RUN AND NOT WORD-SEARCHED (Dean, 29 Oct 2026).

   "can they just have a button to say yes no or edit maybe? I can't copy and paste a command every time
   I get this. It's too much." This runs the REAL billing Worker (tools/rig-billing-worker.js) through its
   REAL router against a fake vp_autopilot_reviews (migration 128) that answers PATCH with the rows it
   changed, the way PostgREST does with return=representation, and a REAL HMAC-SHA256 checked against
   Python. It proves:

     1. the Mac's doors (register, decisions, done) take the key and nothing else; a browser cannot send it
     2. the links are signed: folder, action, expiry and round all inside the signature; a tampered,
        expired, unknown or old-round link does nothing; no key on the Worker = every link refused
     3. a GET never writes (mail scanners fetch every link), and says what will happen and when
     4. a POST records the decision ONCE: a second tap, or another button, changes nothing
     5. Edit records the edited text; a long dash or an empty reply is refused on the page, kept, not saved
     6. the Mac sees each decision until it marks it done, and marking is once; a held yes opens a new
        round with new links, and the old links stop
     7. (31 Oct 2026) each page has ONLY the recommended button at the top (Edit when there is none) and all
        three at the bottom in the email's order, through the same one form and the same signed links
     8. (3 Nov 2026) a reply that needs Dean: a "needs you" row gets Stop / Draft / Ignore links (never Yes / Edit /
        No), each recorded once; a choice of one kind never lands on a row of the other; before migration 149 the
        table refuses them and the page says so; GET /autopilot/decisions says features: ["needs_you"]
     9. (3 Nov 2026) Get photos from their socials: a fourth signed link, on the pages only when the slides need
        photos, recorded once as decision "photos"; before migration 148 it records nothing and says so

   Run from the repo root:  jsc tools/test-review-buttons.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

URL = function (u) { u = String(u); var q = u.indexOf('?'); var base = q >= 0 ? u.slice(0, q) : u;
  this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/'; this.searchParams = { get: function () { return null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };

load('tools/rig-billing-worker.js');
load('partyplay-backend/worker/_test-sha256.js');
TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { return { _s: String(s) }; };
crypto = { subtle: {
  importKey: function (fmt, k) { return Promise.resolve({ _k: k._s }); },
  sign: function (alg, key, msg) { return Promise.resolve(new Uint8Array(SHA.hmac(key._k, msg._s)).buffer); },
  digest: function () { return Promise.resolve(new Uint8Array(32).buffer); } },
  getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; } };

var KEY = 'k3y-' + 'abcdefghijklmnopqrstuvwxyz0123456789';   // 40 characters, assembled so it is no key's shape
var VECTOR = '0d40a8c71578eac85d2a9b3ffed0160e';            // Python: hmac('vp-review:'+KEY, folder|yes|1793000000|1)[:32]
var FOLDER = '2026-10-29-test-charlie-hotel';
var ROWS = [], WRITES = [], FAILDB = false, STALE = 0, NO_V2 = false, NO_148 = false, NO_149 = false;   // NO_148 / NO_149: the table before migration 148 refuses "photos", before 149 stop / draft / ignore   // NO_V2: the live table before migration 130
var V2 = ['details', 'edited_postcode', 'edited_entity_type', 'edited_login_email'];   // STALE = n: the next n reads see the row before the other tap landed
var NOW = Date.parse('2026-10-29T08:00:00Z');
/* One fake clock for BOTH Date.now() and the no-argument new Date() the Worker uses (the holds door compares expires_at
   with new Date().toISOString()). Faking only Date.now left new Date() on the real calendar, so every row made at the
   fixed 29 Oct 2026 clock "expired" once the real date passed 5 Nov 2026 (the 7-day link life). */
(function () {
  var RealDate = Date;
  function FakeDate(a, b, c, d, e, f, g) {
    if (!(this instanceof FakeDate)) return new RealDate(NOW).toString();
    switch (arguments.length) {
      case 0: return new RealDate(NOW);
      case 1: return new RealDate(a);
      default: return new RealDate(a, b, c === undefined ? 1 : c, d || 0, e || 0, f || 0, g || 0);
    }
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
  FakeDate.now = function () { return NOW; };
  globalThis.Date = FakeDate;
})();
var rigFetch = globalThis.fetch;
function RS(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  var m = /\/rest\/v1\/vp_autopilot_reviews\??(.*)$/.exec(u);
  if (!m) return rigFetch(url, opts);
  if (method !== 'GET') WRITES.push({ method: method, url: u, body: opts && opts.body });
  if (FAILDB) return RS(503, 'down');
  var q = parseQ(m[1]);
  if (NO_V2 && method === 'GET' && /edited_(postcode|entity_type|login_email)|details/.test(q.select || '')) return RS(400, { code: '42703', message: 'column vp_autopilot_reviews.edited_postcode does not exist' });
  if (NO_V2 && method !== 'GET' && V2.some(function (k) { return k in JSON.parse(opts.body || '{}'); })) return RS(400, { code: 'PGRST204', message: "Could not find the 'details' column of 'vp_autopilot_reviews' in the schema cache" });
  if (method === 'GET') {
    // PostgREST returns every column; after migration 130 that includes the four new ones, null until written
    if (!NO_V2) ROWS.forEach(function (r) { V2.forEach(function (k) { if (!(k in r)) r[k] = null; }); });
    var rows = ROWS.filter(function (r) { return match(r, q); });
    rows.sort(function (a, b) { return String(a.decided_at) < String(b.decided_at) ? -1 : 1; });
    var off = parseInt(q.offset || '0', 10), lim = Math.min(parseInt(q.limit || '1000', 10), 1000);
    var out = JSON.parse(JSON.stringify(rows.slice(off, off + lim)));
    // select=a,b: only those columns come back, as PostgREST does (30 Oct 2026: the decisions read names the Edit boxes)
    if (q.select && q.select !== '*') { var cols = q.select.split(','); out = out.map(function (r) { var o = {}; cols.forEach(function (c) { if (c in r) o[c] = r[c]; }); return o; }); }
    if (STALE > 0 && q.folder) { STALE--; out.forEach(function (r) { r.decision = null; r.decided_at = null; }); }
    return RS(200, out);
  }
  if (method === 'POST') { var o = JSON.parse(opts.body);
    if (ROWS.some(function (r) { return r.folder === o.folder; })) return RS(409, { code: '23505' });
    ROWS.push(o); return RS(201, ''); }
  if (method === 'PATCH' && NO_148 && JSON.parse(opts.body).decision === 'photos') return RS(400, { code: '23514', message: 'new row for relation "vp_autopilot_reviews" violates check constraint "vp_autopilot_reviews_decision_check"' });
  if (method === 'PATCH' && NO_149 && /^(stop|draft|ignore)$/.test(JSON.parse(opts.body).decision || '')) return RS(400, { code: '23514', message: 'new row for relation "vp_autopilot_reviews" violates check constraint "vp_autopilot_reviews_decision_check"' });
  // Migration 128's check on applied_result, as live has it (2 Dec 2026, INBOX 1026b): only these five words are kept.
  if (method === 'PATCH' && JSON.parse(opts.body).applied_result != null && ['queued', 'held', 'rejected', 'already', 'failed'].indexOf(JSON.parse(opts.body).applied_result) === -1) return RS(400, { code: '23514', message: 'new row for relation "vp_autopilot_reviews" violates check constraint "vp_autopilot_reviews_applied_result_check"' });
  if (method === 'PATCH') { var p = JSON.parse(opts.body), hit = ROWS.filter(function (r) { return match(r, q); });
    hit.forEach(function (r) { for (var k in p) r[k] = p[k]; });
    return RS(200, JSON.parse(JSON.stringify(hit))); }
  return RS(405, {});
};

function req(path, body, headers, method, raw) {
  var h = {}; for (var k in (headers || {})) h[k.toLowerCase()] = headers[k];
  var txt = raw !== undefined ? raw : (body === undefined ? '' : JSON.stringify(body));
  return { method: method || 'POST', url: 'https://api.venueplay.com.au' + path,
    headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve(txt); } };
}
async function call(path, body, headers, method, raw) {
  var res = await _d.fetch(req(path, body, headers, method, raw), ENV);
  var parsed = null; try { parsed = JSON.parse(res.body); } catch (e) { parsed = null; }
  return { status: res.status, body: parsed || {}, html: typeof res.body === 'string' ? res.body : '', headers: res.headers || {} };
}
var AP = { 'X-Autopilot-Key': KEY };
var REPLY = 'Hi Rowan,\n\nThanks for getting back to me.\n\nIn short: venueplay turns the TV you already have into a games night, so you can have a play.\n\nCheers,\nHarry Finch\nvenueplay\nvenueplay.com.au\n';
var REVIEW = { folder: FOLDER, company: 'Test Charlie <Hotel>', class: 'interested', their_words: 'Yes please, send it through. <b>Mick</b>',
  reply: REPLY, mailbox: 'harry@venueplaylive.com.au', reply_to: 'manager@testcharlie.example' };
function world() { ROWS = []; WRITES = []; FAILDB = false; NO_V2 = false; NO_148 = false; NO_149 = false; NOW = Date.parse('2026-10-29T08:00:00Z'); ENV.PROSPECT_AUTOPILOT_KEY = KEY; }
/* The Mac's 5-minute run: a choice reaches it only after its 30-second Undo (16 Nov 2026), so the run comes 41 seconds on. */
function macRun() { NOW += 41000; return call('/autopilot/decisions', undefined, AP, 'GET'); }
function pathOf(link) { return link.replace(/^https:\/\/[^/]+/, ''); }
function swap(link, k, v) { return link.replace(new RegExp('([?&]' + k + '=)[^&]*'), '$1' + v); }
function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]).replace(/%20/g, '+'); }).join('&'); }

(async function () {
  section('1. THE MAC\'S DOORS: the key, and nothing else');
  world(); delete ENV.PROSPECT_AUTOPILOT_KEY;
  var r = await call('/autopilot/review/register', REVIEW, AP);
  check('no key on the Worker: register is 503 "not switched on", nothing saved', r.status === 503 && /not switched on/.test(r.body.error) && !ROWS.length, r);
  world();
  r = await call('/autopilot/review/register', REVIEW, {});
  check('register with no key: 401, nothing saved', r.status === 401 && !ROWS.length && !WRITES.length, r);
  r = await call('/autopilot/review/register', REVIEW, { 'X-Autopilot-Key': KEY.slice(0, -1) + 'X' });
  check('register with a key one character off: 401, nothing saved', r.status === 401 && !ROWS.length, r);
  r = await call('/autopilot/decisions', undefined, { 'X-Autopilot-Key': KEY + 'x' }, 'GET');
  check('decisions with a wrong key: 401, nothing read out', r.status === 401 && !r.body.decisions, r);
  r = await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'queued' }, {});
  check('done with no key: 401', r.status === 401 && !WRITES.length, r);
  r = await call('/autopilot/review/register', { folder: '../etc/passwd', reply: REPLY }, AP);
  check('a folder that is not a folder name is refused', r.status === 400 && !ROWS.length, r);
  r = await call('/autopilot/review/register', null, AP, 'OPTIONS');
  check('a browser cannot send the key: X-Autopilot-Key is not an allowed CORS header', r.status === 204 && !/autopilot/i.test(String(r.headers['Access-Control-Allow-Headers'] || '')), r.headers);

  section('2. REGISTER: the row, and three signed links');
  r = await call('/autopilot/review/register', REVIEW, AP);
  var L = r.body.links || {};
  check('200 with round 1 and a link for yes, no and edit', r.status === 200 && r.body.round === 1 && !!L.yes && !!L.no && !!L.edit, r.body);
  check('one row, the reply and their words as given, expiry 7 days on', ROWS.length === 1 && ROWS[0].reply === REPLY && ROWS[0].their_words === REVIEW.their_words &&
    Date.parse(ROWS[0].expires_at) - NOW === 7 * 86400000, ROWS[0]);
  check('the links point at this Worker\'s review page', /^https:\/\/api\.venueplay\.com\.au\/autopilot\/review\?f=2026-10-29-test-charlie-hotel&a=yes&r=1&x=\d+&t=[0-9a-f]{32}$/.test(L.yes || ''), L.yes);
  check('the key itself is in no link and no answer', JSON.stringify(r.body).indexOf(KEY) === -1);
  check('the token is the documented scheme, character for character (Python vector)', (await vpaReviewToken(ENV, FOLDER, 'yes', 1793000000, 1)) === VECTOR);
  var t1 = await vpaReviewToken(ENV, FOLDER, 'yes', 1793000000, 1);
  check('action, expiry, round and folder are each inside the signature',
    t1 !== (await vpaReviewToken(ENV, FOLDER, 'no', 1793000000, 1)) && t1 !== (await vpaReviewToken(ENV, FOLDER, 'yes', 1793000001, 1)) &&
    t1 !== (await vpaReviewToken(ENV, FOLDER, 'yes', 1793000000, 2)) && t1 !== (await vpaReviewToken(ENV, FOLDER + 'x', 'yes', 1793000000, 1)));
  var again = await call('/autopilot/review/register', Object.assign({}, REVIEW, { reply: REPLY + '\nPS hi\n' }), AP);
  check('registering again before Dean decides refreshes the text and keeps round 1', again.status === 200 && again.body.round === 1 && ROWS.length === 1 && /PS hi/.test(ROWS[0].reply), again.body);
  ROWS[0].reply = REPLY;

  section('3. A GET NEVER WRITES, and says what happens and when');
  WRITES = [];
  var g = await call(pathOf(L.yes), undefined, {}, 'GET');
  check('Yes page: 200, branded, the venue (escaped), their words (escaped), the reply', g.status === 200 && /<div class="brand"><svg [^>]*aria-label="venueplay"[^>]*>[^]*?<\/svg><span>prospect review<\/span><\/div>/.test(g.html) &&
    g.html.indexOf('Test Charlie &lt;Hotel&gt;') !== -1 && g.html.indexOf('&lt;b&gt;Mick&lt;/b&gt;') !== -1 && g.html.indexOf('Thanks for getting back to me.') !== -1, g.html.slice(0, 300));
  check('Yes page: one big "Yes, send the standard reply" button that POSTs back to the same signed link', /<form method="POST" action="\/autopilot\/review\?f=2026-10-29-test-charlie-hotel&amp;a=yes&amp;r=1&amp;x=\d+&amp;t=[0-9a-f]{32}"/.test(g.html) && />Yes, send the standard reply<\/button>/.test(g.html));
  check('Yes page: says exactly what happens and when (5 minutes, the checks, 30 minutes after theirs, 8am to 5pm Monday to Friday, the email back)',
    /Within 5 minutes your Mac/.test(g.html) && /nobody has replied to them since/.test(g.html) && /30 minutes after their email arrived, between 8am and 5pm Monday to Friday/.test(g.html) &&
    /from harry@venueplaylive\.com\.au/.test(g.html) && /why it was held/.test(g.html));
  check('Yes page: Edit and No are one tap away', g.html.indexOf('a=edit') !== -1 && g.html.indexOf('a=no') !== -1);
  check('Yes page: phone width, not cached, not indexed, no referrer', /width=device-width/.test(g.html) && g.headers['cache-control'] === 'no-store' && g.headers['x-robots-tag'] === 'noindex' && g.headers['referrer-policy'] === 'no-referrer');
  var ge = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('Edit page: a textarea filled with the reply, and Save and send', /<textarea name="reply"[^>]*>Hi Rowan,/.test(ge.html) && />Save and send<\/button>/.test(ge.html), ge.html.slice(-600));
  var gn = await call(pathOf(L.no), undefined, {}, 'GET');
  check('No page: an optional reason box and "No, do not send"; says nothing goes and no account is made', /<textarea class="short" name="reason"/.test(gn.html) && />No, do not send<\/button>/.test(gn.html) && /Nothing is sent to them and no account is made/.test(gn.html));
  check('no page has an em or en dash, or the word roster', [g.html, ge.html, gn.html].every(function (h) { return !/[\u2014\u2013]/.test(h) && !/roster/i.test(h); }));
  check('three GETs (a mail scanner) wrote NOTHING', WRITES.length === 0 && !ROWS[0].decision, WRITES);
  ROWS[0].class = 'question';
  g = await call(pathOf(L.yes), undefined, {}, 'GET');
  check('a question from a Mac with no recommendation: one neutral line (check the reply answers it, or tap Edit), never "will be held"', /They asked a question\. Check the reply below answers it/.test(g.html) && !/will be held/.test(g.html), g.html.slice(0, 200));
  ROWS[0].class = 'interested';

  section('4. BAD LINKS DO NOTHING');
  var tok = /t=([0-9a-f]{32})/.exec(L.yes)[1], flip = tok.slice(0, 31) + (tok.slice(31) === '0' ? '1' : '0');
  var b1 = await call(pathOf(swap(L.yes, 't', flip)), undefined, {}, 'POST', '');
  check('a token one character off: 403, nothing recorded', b1.status === 403 && !ROWS[0].decision && /does not work/.test(b1.html), b1.status);
  var b2 = await call(pathOf(swap(L.yes, 'a', 'no')), undefined, {}, 'POST', '');
  check('a Yes link edited to say No: 403, nothing recorded', b2.status === 403 && !ROWS[0].decision, b2.status);
  var b3 = await call(pathOf(swap(L.yes, 'x', '1999999999')), undefined, {}, 'POST', '');
  check('a later expiry written into the link: 403', b3.status === 403 && !ROWS[0].decision, b3.status);
  var b4 = await call(pathOf(swap(L.yes, 'f', '2026-10-29-someone-else')), undefined, {}, 'POST', '');
  check('another folder written into the link: 403', b4.status === 403 && !ROWS[0].decision, b4.status);
  ENV.PROSPECT_AUTOPILOT_KEY = '';
  var b5 = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  check('no key on the Worker: every link refused (503), nothing recorded', b5.status === 503 && !ROWS[0].decision, b5.status);
  ENV.PROSPECT_AUTOPILOT_KEY = KEY;
  NOW += 7 * 86400000 + 1000;
  var b6 = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  check('after 7 days: "run out" (410), nothing recorded', b6.status === 410 && !ROWS[0].decision && /run out/.test(b6.html), b6.status);
  NOW = Date.parse('2026-10-29T08:00:00Z');
  FAILDB = true;
  var b7 = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  FAILDB = false;
  check('the database down: "did not load", nothing recorded, never "done"', b7.status === 503 && !ROWS[0].decision && !/Done:/.test(b7.html), b7.status);

  section('5. A TAP RECORDS ONCE');
  var p1 = await call(pathOf(L.yes), undefined, { 'User-Agent': 'iPhone Safari' }, 'POST', '');
  check('Yes: "Done", recorded yes with the time and the phone', p1.status === 200 && /Done: Yes, send the standard reply/.test(p1.html) && ROWS[0].decision === 'yes' && !!ROWS[0].decided_at && ROWS[0].decided_agent === 'iPhone Safari', p1.html.slice(-500));
  check('the done page says the Mac picks it up within 5 minutes', /picks it up within 5 minutes/.test(p1.html));
  var at = ROWS[0].decided_at; NOW += 60000;
  var p2 = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  check('a second tap on Yes: same "Done" page, nothing changed', p2.status === 200 && ROWS[0].decided_at === at && ROWS[0].decision === 'yes');
  var p3 = await call(pathOf(L.no), undefined, {}, 'POST', form({ reason: 'changed my mind' }));
  check('No after Yes: "You already chose: Yes", still yes, no reason written', /You already chose: Yes, send the standard reply/.test(p3.html) && ROWS[0].decision === 'yes' && !ROWS[0].reason, p3.html.slice(-500));
  var p4 = await call(pathOf(L.edit), undefined, {}, 'POST', form({ reply: REPLY + 'extra' }));
  check('Edit after Yes: refused the same way, the edited text not stored', /You already chose/.test(p4.html) && !ROWS[0].edited_reply);
  var g2 = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('opening a link after deciding shows the decision, no buttons', /You already chose/.test(g2.html) && !/<form/.test(g2.html));

  section('6. THE MAC: sees it until done, done once');
  var d = await macRun();
  check('the Mac sees the one decision: folder, round, yes', d.status === 200 && d.body.decisions.length === 1 && d.body.decisions[0].folder === FOLDER && d.body.decisions[0].round === 1 && d.body.decisions[0].decision === 'yes', d.body);
  var dn = await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'bogus' }, AP);
  check('a made-up result is refused', dn.status === 400 && !ROWS[0].applied_at, dn);
  dn = await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'held', note: 'someone already replied' }, AP);
  check('marked done: applied once, with its result and note', dn.status === 200 && dn.body.marked === true && !!ROWS[0].applied_at && ROWS[0].applied_result === 'held' && ROWS[0].applied_note === 'someone already replied', dn.body);
  var first = ROWS[0].applied_at; NOW += 60000;
  dn = await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'queued' }, AP);
  check('marking it again changes nothing (already: true)', dn.status === 200 && dn.body.already === true && ROWS[0].applied_at === first && ROWS[0].applied_result === 'held', dn.body);
  d = await macRun();
  check('and the Mac no longer sees it', d.status === 200 && d.body.decisions.length === 0, d.body);
  var g3 = await call(pathOf(L.yes), undefined, {}, 'GET');
  check('the link now shows what the Mac did with it', /Your Mac has dealt with it: <b>held<\/b>\. someone already replied/.test(g3.html), g3.html.slice(-600));
  var noRe = await call('/autopilot/review/register', REVIEW, AP);
  check('registering a decided review without reopen is refused (409), the decision kept', noRe.status === 409 && ROWS[0].decision === 'yes', noRe.body);

  section('7. A HELD YES: a new round, new links, the old ones stop');
  var re = await call('/autopilot/review/register', Object.assign({ reopen: true }, REVIEW), AP);
  var L2 = re.body.links || {};
  check('reopen after it was applied: round 2, decision cleared, new links', re.status === 200 && re.body.round === 2 && ROWS[0].round === 2 && ROWS[0].decision === null && ROWS[0].applied_at === null && L2.edit && L2.edit !== L.edit, re.body);
  var old = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  check('a round-1 link now says "older email" and records nothing', old.status === 409 && /older email/.test(old.html) && ROWS[0].decision === null, old.status);

  section('8. EDIT: the text is stored; what a phone does to it is caught on the page');
  var dash = REPLY.replace('In short:', 'In short \u2014');
  var e1 = await call(pathOf(L2.edit), undefined, {}, 'POST', form({ reply: dash }));
  check('a long dash: 400, told why, their text kept in the box, nothing saved', e1.status === 400 && /long dash/.test(e1.html) && e1.html.indexOf('In short \u2014') !== -1 && ROWS[0].decision === null, e1.status);
  var e2 = await call(pathOf(L2.edit), undefined, {}, 'POST', form({ reply: '   ' }));
  check('an empty reply: 400, nothing saved', e2.status === 400 && /too short/.test(e2.html) && ROWS[0].decision === null, e2.status);
  var edited = REPLY.replace('Thanks for getting back to me.', 'Thanks Rowan. Yes, trivia teams can be up to six people.') + '\r\n';
  var e3 = await call(pathOf(L2.edit), undefined, {}, 'POST', form({ reply: edited }));
  check('Save and send: recorded edit, the edited text stored (line endings tidied, one newline at the end)', e3.status === 200 && ROWS[0].decision === 'edit' &&
    ROWS[0].edited_reply === edited.replace(/\r\n/g, '\n').trim() + '\n' && /Done: Edited and send/.test(e3.html), ROWS[0].edited_reply);
  d = await macRun();
  check('the Mac gets the edited text with the decision', d.body.decisions.length === 1 && d.body.decisions[0].decision === 'edit' && /up to six people/.test(d.body.decisions[0].edited_reply), d.body);

  section('8b. TWO PHONES AT ONCE: the page read the row before the other tap landed');
  world();
  r = await call('/autopilot/review/register', REVIEW, AP); L = r.body.links;
  ROWS[0].decision = 'no'; ROWS[0].decided_at = '2026-10-29T07:59:00.000Z'; ROWS[0].reason = 'first tap';
  STALE = 1;
  var race = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  STALE = 0;
  check('the second tap does not overwrite the first: still no, still its reason, and the page says what was chosen',
    ROWS[0].decision === 'no' && ROWS[0].reason === 'first tap' && /You already chose: No, do not send/.test(race.html), { row: ROWS[0], page: race.html.slice(-400) });

  section('10. THE RECOMMENDATION AND THE EDIT PAGE\'S BOXES (Dean, 30 Oct 2026; migration 130)');
  world();
  var SARAH = 'The email sarah+test9@gflam.com.au already has a VenuePlay login from an earlier test. Delete the old login in HQ (open the venue\'s Details, then Remove login), or tap Edit to use a different email.';
  var V2REV = Object.assign({}, REVIEW, { class: 'question', postcode: '', entity_type: 'for_profit', login_email: 'Sarah+Test9@gflam.com.au', state: '',
    recommend: 'edit', recommend_why: 'We still need their postcode and the account sorted before it can go. <i>x</i>', warnings: [SARAH, 'We guessed it is a pub from its name. If it is a club, tap Edit and choose Club.'] });
  r = await call('/autopilot/review/register', V2REV, AP); L = r.body.links || {};
  check('register keeps what the Mac found, checked: the recommendation, its reason, the plain warnings, the postcode, pub or club and the login email (lower case)',
    r.status === 200 && ROWS[0].details && ROWS[0].details.recommend === 'edit' && /We still need their postcode/.test(ROWS[0].details.recommend_why) && ROWS[0].details.warnings.length === 2 &&
    ROWS[0].details.postcode === '' && ROWS[0].details.entity_type === 'for_profit' && ROWS[0].details.login_email === 'sarah+test9@gflam.com.au', ROWS[0].details);
  var badr = await call('/autopilot/review/register', Object.assign({}, V2REV, { folder: FOLDER + '-b', postcode: '42a17x', entity_type: 'casino', login_email: 'not an email', recommend: 'maybe', warnings: new Array(30).join('w,').split(',') }), AP);
  var rb = ROWS.filter(function (x) { return x.folder === FOLDER + '-b'; })[0] || {};
  check('what the Mac sends is never trusted: a bad postcode, pub or club, email or recommendation is dropped, and the warnings are capped at 12',
    badr.status === 200 && rb.details && rb.details.postcode === '' && rb.details.entity_type === '' && rb.details.login_email === '' && rb.details.recommend === '' && rb.details.warnings.length <= 12, rb.details);
  g = await call(pathOf(L.yes), undefined, {}, 'GET');
  check('Yes page: "I recommend: Edit first." with its reason (escaped), then each warning', /<div class="rec edit"><b>I recommend: Edit first\.<\/b><br>We still need their postcode and the account sorted before it can go\. &lt;i&gt;x&lt;\/i&gt;<\/div>/.test(g.html) &&
    g.html.indexOf('<div class="warn">' + vpaEsc(SARAH) + '</div>') !== -1 && g.html.indexOf('rec edit') < g.html.indexOf(vpaEsc(SARAH)), g.html.slice(g.html.indexOf('<h2>What they wrote'), g.html.indexOf('<h2>What they wrote') + 900));
  ge = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('Edit page: a Postcode box, a Pub / Club choice and a Login email box, filled from what the autopilot found, beside the reply',
    /<input type="text" name="postcode"[^>]*value=""/.test(ge.html) && /<input type="radio" name="entity" value="pub" checked>/.test(ge.html) && /<input type="radio" name="entity" value="club">/.test(ge.html) &&
    /<input type="email" name="login_email"[^>]*value="sarah\+test9@gflam\.com\.au"/.test(ge.html) && /<textarea name="reply"/.test(ge.html), ge.html.slice(-1800));
  var FORBID = ['--postcode', '--club', 'reply.txt', '--approve', '409', '+ Add venue'];
  /* Words a person reads: the logo's drawing (an inline <svg> of path numbers, row 169) is not text, and its
     coordinates happen to include 409. */
  var seen = FORBID.filter(function (w) { return [g.html, ge.html].some(function (h) { return h.replace(/<svg\b[^]*?<\/svg>/g, '').indexOf(w) !== -1; }); });
  check('nothing on the review or Edit page is a command or a code (' + FORBID.join(', ') + ')', seen.length === 0, seen);
  WRITES = [];
  var e4 = await call(pathOf(L.edit), undefined, {}, 'POST', form({ reply: REPLY, postcode: '42 17', entity: 'club', login_email: 'x@y.example' }));
  check('a postcode that is not 4 numbers: 400, told so, what was typed kept in the boxes, nothing saved', e4.status === 400 && /postcode must be 4 numbers/.test(e4.html) &&
    /name="postcode"[^>]*value="42 17"/.test(e4.html) && /value="club" checked/.test(e4.html) && !ROWS[0].decision && WRITES.length === 0,
    { s: e4.status, w: WRITES.length, d: ROWS[0].decision, h: e4.html.slice(e4.html.indexOf('<div class="err">'), e4.html.indexOf('<div class="err">') + 200), b: e4.html.slice(e4.html.indexOf('<h2>Their account'), e4.html.indexOf('<h2>Their account') + 500) });
  var e5 = await call(pathOf(L.edit), undefined, {}, 'POST', form({ reply: REPLY, postcode: '4217', entity: 'club', login_email: 'not-an-email' }));
  check('a login email that is not an email: 400, nothing saved', e5.status === 400 && /does not look like an email/.test(e5.html) && !ROWS[0].decision, { s: e5.status, d: ROWS[0].decision, h: e5.html.slice(e5.html.indexOf('<div class="err">'), e5.html.indexOf('<div class="err">') + 200) });
  var e6 = await call(pathOf(L.edit), undefined, {}, 'POST', form({ reply: REPLY, postcode: ' 4217 ', entity: 'club', login_email: 'Sarah+Test10@GFLAM.com.au' }));
  check('Save and send: the edit is recorded with the postcode, Club (non_profit) and the email (lower case)', e6.status === 200 && ROWS[0].decision === 'edit' &&
    ROWS[0].edited_postcode === '4217' && ROWS[0].edited_entity_type === 'non_profit' && ROWS[0].edited_login_email === 'sarah+test10@gflam.com.au', ROWS[0]);
  d = await macRun();
  check('the Mac gets the boxes with the decision', d.status === 200 && d.body.decisions[0].edited_postcode === '4217' && d.body.decisions[0].edited_entity_type === 'non_profit' &&
    d.body.decisions[0].edited_login_email === 'sarah+test10@gflam.com.au', d.body);
  await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'held', note: SARAH }, AP);
  re = await call('/autopilot/review/register', Object.assign({ reopen: true }, V2REV), AP);
  check('a held edit opens a new round with the boxes cleared, so an old answer is never applied twice', re.status === 200 && ROWS[0].round === 2 && ROWS[0].edited_postcode === null &&
    ROWS[0].edited_entity_type === null && ROWS[0].edited_login_email === null && ROWS[0].decision === null, ROWS[0]);
  var d2 = await call(pathOf(re.body.links.edit), undefined, {}, 'POST', form({ reply: REPLY, postcode: '', login_email: '' }));
  check('empty boxes are saved as nothing (the Mac then changes nothing but the reply)', d2.status === 200 && ROWS[0].decision === 'edit' && ROWS[0].edited_postcode === null &&
    ROWS[0].edited_entity_type === null && ROWS[0].edited_login_email === null, ROWS[0]);
  g3 = await call(pathOf(re.body.links.yes), undefined, {}, 'GET');

  section('11. BEFORE MIGRATION 130: everything works as it did, without the boxes');
  world(); NO_V2 = true;
  r = await call('/autopilot/review/register', V2REV, AP); L = r.body.links || {};
  check('register still saves the review (without what the table cannot hold) and gives the links', r.status === 200 && ROWS.length === 1 && !('details' in ROWS[0]) && !!L.edit, r.body);
  ge = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('the Edit page has the reply and no boxes it could not save', ge.status === 200 && /<textarea name="reply"/.test(ge.html) && !/name="postcode"/.test(ge.html), ge.status);
  var e7 = await call(pathOf(L.edit), undefined, {}, 'POST', form({ reply: REPLY, postcode: '4217' }));
  check('an edit is still recorded', e7.status === 200 && ROWS[0].decision === 'edit' && !('edited_postcode' in ROWS[0]), ROWS[0]);
  d = await macRun();
  check('and the Mac still sees it, as before', d.status === 200 && d.body.decisions.length === 1 && d.body.decisions[0].decision === 'edit' && !('edited_postcode' in d.body.decisions[0]), d.body);
  await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'held', note: 'x' }, AP);
  re = await call('/autopilot/review/register', Object.assign({ reopen: true }, V2REV), AP);
  check('a held one still reopens (round 2)', re.status === 200 && ROWS[0].round === 2 && ROWS[0].decision === null, re.body);
  NO_V2 = false;

  section('9. NO: the reason is kept');
  world();
  r = await call('/autopilot/review/register', REVIEW, AP); L = r.body.links;
  var n1 = await call(pathOf(L.no), undefined, {}, 'POST', form({ reason: 'They are a restaurant, not a pub' }));
  check('No: recorded no with the reason', n1.status === 200 && ROWS[0].decision === 'no' && ROWS[0].reason === 'They are a restaurant, not a pub' && /Done: No, do not send/.test(n1.html), ROWS[0]);

  section('12. THE PAGE: ONLY THE RECOMMENDED BUTTON AT THE TOP, ALL THREE AT THE BOTTOM (Dean, 31 Oct 2026)');
  /* "what you recommend up the top just the button so if you recommend the normal email that just that one if you
     recommend edit email, just the edit button at the top." Read from the page the Worker serves: the top block and
     the bottom block, every control in each, what it is (this page's own submit, or a signed link) and its words. */
  var WORDS = { yes: 'Yes, send the standard reply', edit: 'Edit the reply first', no: 'No, do not send' };
  var CONFIRM = { yes: 'Yes, send the standard reply', edit: 'Save and send', no: 'No, do not send' };
  function unesc(x) { return String(x).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
  function part(html, name) { var m = new RegExp('<div class="[a-z]+" data-vpa="' + name + '">([\\s\\S]*?)</div>').exec(html); return m ? m[1] : null; }
  function controls(p) {
    var out = [], re = /<(button|a)\b([^>]*)>([\s\S]*?)<\/(?:button|a)>/g, m;
    while ((m = re.exec(p || ''))) {
      var at = m[2], inner = m[3];
      var get = function (k) { var x = new RegExp('\\b' + k + '="([^"]*)"').exec(at); return x ? unesc(x[1]) : null; };
      out.push({ tag: m[1], a: get('data-a'), href: get('href'), type: get('type'), rec: /Recommended/i.test(inner),
        words: inner.replace(/<span class="tag">[^<]*<\/span>/, '').replace(/<[^>]*>/g, '') });
    }
    return out;
  }
  function tags(p) { return (String(p || '').match(/<(a|button|input|form|textarea|select)\b/g) || []).length; }
  /* The one control at the top is the recommended one: on its own page, that page's confirm (a submit); on any other,
     the signed link to its page, exactly as registered. */
  function topSays(html, want, action, L) {
    var p = part(html, 'top'), c = controls(p);
    if (p === null || tags(p) !== 1 || c.length !== 1) return { ok: false, saw: p };
    var x = c[0], ok = x.a === want && x.rec && (want === action
      ? (x.tag === 'button' && x.type === 'submit' && x.words === CONFIRM[want])
      : (x.tag === 'a' && x.href === L[want] && x.words === WORDS[want]));
    return { ok: ok, saw: x };
  }
  function bottomSays(html, order, action, L) {
    var p = part(html, 'bottom'), c = controls(p);
    var ok = p !== null && tags(p) === 3 && c.length === 3 && c.map(function (x) { return x.a; }).join(',') === order.join(',') &&
      c.every(function (x, i) { return x.rec === (i === 0) && (x.a === action
        ? (x.tag === 'button' && x.type === 'submit' && x.words === CONFIRM[x.a])
        : (x.tag === 'a' && x.href === L[x.a] && x.words === WORDS[x.a])); });
    return { ok: ok, saw: c };
  }
  /* One form per page, posting to this page's own signed link, holding the top, the boxes and the bottom, so every
     submit on the page records through the same POST and nothing else does. */
  function oneForm(html, action, L) {
    var fo = html.indexOf('<form '), fc = html.indexOf('</form>');
    var act = /<form method="POST" action="([^"]*)"/.exec(html);
    var subs = [], re = /type="submit"/g, m;
    while ((m = re.exec(html))) subs.push(m.index);
    var boxes = action === 'edit' ? html.indexOf('<textarea name="reply"') : action === 'no' ? html.indexOf('<textarea class="short" name="reason"') : fo + 1;
    return (html.match(/<form\b/g) || []).length === 1 && (html.match(/<\/form>/g) || []).length === 1 && !!act && unesc(act[1]) === pathOf(L[action]) &&
      fo < html.indexOf('data-vpa="top"') && html.indexOf('data-vpa="bottom"') < fc && boxes > fo && boxes < fc &&
      subs.length >= 1 && subs.every(function (i) { return i > fo && i < fc; });
  }
  var CASES = [
    { name: 'recommend Yes', extra: { recommend: 'yes', recommend_why: 'They said yes and asked nothing else, so the standard reply covers it.' }, rec: 'yes', order: ['yes', 'edit', 'no'] },
    { name: 'recommend Edit', extra: { recommend: 'edit', recommend_why: 'They asked about trivia teams, which the standard reply does not cover. Tap Edit and answer it.' }, rec: 'edit', order: ['edit', 'yes', 'no'] },
    { name: 'no recommendation (a Mac from before 30 Oct): Edit, the safe one', extra: {}, rec: 'edit', order: ['edit', 'yes', 'no'] }
  ];
  var allPages = [], wroteOnGet = [], firstHtml = {};
  for (var ci = 0; ci < CASES.length; ci++) {
    var C = CASES[ci];
    world();
    r = await call('/autopilot/review/register', Object.assign({}, REVIEW, C.extra), AP); L = r.body.links || {};
    WRITES = [];
    var pages = {};
    for (var ai = 0; ai < 3; ai++) { var A = ['yes', 'edit', 'no'][ai]; pages[A] = (await call(pathOf(L[A]), undefined, {}, 'GET')).html; allPages.push(pages[A]); }
    if (WRITES.length || ROWS[0].decision) wroteOnGet.push({ c: C.name, w: WRITES, d: ROWS[0].decision });
    ['yes', 'edit', 'no'].forEach(function (A) {
      var t = topSays(pages[A], C.rec, A, L);
      check(C.name + ', the ' + A + ' page: the top has exactly one button, "' + (C.rec === A ? CONFIRM[C.rec] : WORDS[C.rec]) + '", labelled Recommended, ' +
        (C.rec === A ? 'this page\'s own confirm' : 'the signed ' + C.rec + ' link'), t.ok, t.saw);
    });
    var bad3 = ['yes', 'edit', 'no'].filter(function (A) { return !bottomSays(pages[A], C.order, A, L).ok; });
    check(C.name + ': the bottom of all three pages has all three, ' + C.order.join(', ') + ' (the email\'s order), only the first labelled Recommended, each the signed link or the page\'s own confirm',
      bad3.length === 0, bad3.length ? { page: bad3[0], saw: bottomSays(pages[bad3[0]], C.order, bad3[0], L).saw } : '');
    var badF = ['yes', 'edit', 'no'].filter(function (A) { return !oneForm(pages[A], A, L); });
    check(C.name + ': one form on each page, to its own signed link, holding the top, the boxes and the bottom', badF.length === 0, badF);
    firstHtml[C.rec + ci] = pages;
    if (ci === 0) {
      var fy = /<form method="POST" action="([^"]*)"/.exec(pages.yes);   // no form: the check below fails, it does not throw
      var tp = fy ? await call(unesc(fy[1]), undefined, {}, 'POST', '') : { status: 0, html: '' };
      check('recommend Yes: the top Yes confirm posts to the same signed link and records yes, once', tp.status === 200 && ROWS[0].decision === 'yes' && /Done: Yes, send the standard reply/.test(tp.html), ROWS[0]);
    }
    if (ci === 1) {
      var fe = /<form method="POST" action="([^"]*)"/.exec(pages.edit);
      var te = !fe ? { status: 0, html: '' } : await call(unesc(fe[1]), undefined, {}, 'POST', form({ reply: REPLY.replace('Thanks for getting back to me.', 'Thanks Rowan. Teams can be up to six people.'), postcode: '4217', entity: 'pub', login_email: '' }));
      check('recommend Edit: Save and send from that one form (the top button or the bottom one) records the edited reply and its boxes', te.status === 200 && ROWS[0].decision === 'edit' && /up to six people/.test(ROWS[0].edited_reply || '') && ROWS[0].edited_postcode === '4217', ROWS[0]);
    }
  }
  check('every one of those nine GETs wrote NOTHING (a mail scanner still records nothing)', wroteOnGet.length === 0, wroteOnGet);
  world(); NO_V2 = true;
  r = await call('/autopilot/review/register', Object.assign({}, REVIEW, CASES[0].extra), AP); L = r.body.links || {};
  WRITES = [];
  var gv = await call(pathOf(L.no), undefined, {}, 'GET');
  var tv = topSays(gv.html, 'edit', 'no', L);
  check('before migration 130 (no recommendation kept): the top is Edit, the bottom Edit, Yes, No, nothing written', tv.ok && bottomSays(gv.html, ['edit', 'yes', 'no'], 'no', L).ok && WRITES.length === 0 && !ROWS[0].decision, tv.saw);
  NO_V2 = false;
  // The first tap quiets EVERY submit: on the recommended page there are two. Run the page's own onsubmit.
  var yp = firstHtml.yes0.yes, om = /onsubmit="([^"]*)"/.exec(yp), nsub = (yp.match(/type="submit"/g) || []).length;
  var btns = []; for (var bi = 0; bi < nsub; bi++) btns.push({ disabled: false, textContent: 'x' });
  var ranOk = false;
  try { (new Function(unesc(om ? om[1] : 'throw 1'))).call({ querySelectorAll: function (sel) { return sel === 'button[type=submit]' ? btns : []; } }); ranOk = true; } catch (e) { ranOk = false; }
  check('the page\'s onsubmit, run: both submits on the recommended page go to "Saving..." and off, so a second tap sends nothing', nsub === 2 && ranOk &&
    btns.every(function (b) { return b.disabled === true && b.textContent === 'Saving...'; }), { n: nsub, ran: ranOk, btns: btns });
  check('none of the new pages has an em or en dash, or the word roster', allPages.every(function (h) { return !/[\u2014\u2013]/.test(h) && !/roster/i.test(h); }));

  section('8. A CHECKED REPLY (Dean, 2 Nov 2026): Approved (green) and Edit (amber), Edit holds it, "Don\'t send this" on the Edit page');
  world();
  var CA = Object.assign({}, REVIEW, { folder: 'checked-one', recommend: 'yes', recommend_why: 'x', checked_auto: true });
  r = await call('/autopilot/review/register', CA, AP); var LC = r.body.links || {};
  var rowC = function () { return ROWS.filter(function (x) { return x.folder === 'checked-one'; })[0] || {}; };
  check('register keeps that it is a checked reply', r.status === 200 && rowC().details && rowC().details.checked_auto === true, rowC().details);
  WRITES = [];
  var gy = await call(pathOf(LC.yes), undefined, {}, 'GET');
  var ge = await call(pathOf(LC.edit), undefined, {}, 'GET');
  check('opening either page writes NOTHING (a mail scanner fetching the links holds nothing)', WRITES.length === 0 && !(rowC().details || {}).hold_at, WRITES);
  check('the green page: "Approved" in white on solid green #0E7A4F, posting to its own signed link, and says it still goes at its planned time',
    /<button type="submit" name="b" data-a="yes" class="btn" style="background:#0E7A4F;color:#fff">Approved<\/button>/.test(gy.html) && /still goes at its planned time, as it would anyway/.test(gy.html)
    && /<form method="POST" action="\/autopilot\/review\?f=checked-one&amp;a=yes/.test(gy.html), gy.html.slice(0, 200));
  check('the Edit page: the reply to change, "Save and send" in white on solid amber #B45309, and it says nothing goes until Save',
    /<textarea name="reply"/.test(ge.html) && /style="background:#B45309;color:#fff">Save and send<\/button>/.test(ge.html) && /Nothing goes to them until you tap Save and send/.test(ge.html), ge.html.slice(0, 200));
  var dsf = /<form method="POST" action="([^"]*)"[^>]*>\s*<input type="hidden" name="reason" value="Don&#39;t send this, from the Edit page">\s*<button type="submit" data-a="no" style="background:none[^"]*">Don&#39;t send this<\/button>/.exec(ge.html)
         || /<form method="POST" action="([^"]*)"[^>]*><input type="hidden" name="reason" value="Don[^"]*"><button type="submit" data-a="no" style="background:none[^"]*">Don[^<]*t send this<\/button>/.exec(ge.html);
  check('"Don\'t send this" is a plain underlined line under Save (no red button), posting to the signed No link', !!dsf && ge.html.indexOf(dsf[0]) > ge.html.indexOf('Save and send') && !/#(d|D)[0-9a-fA-F]2[0-9a-fA-F]{3}|background:red/.test(ge.html)
    && dsf && unesc(dsf[1]) === LC.no, dsf && dsf[1]);
  check('the Edit page holds the reply from the page itself as it opens (a script posting hold=1 to its own link), not from the GET',
    /<script>fetch\(location\.href,\{method:"POST"[^<]*body:"hold=1"/.test(ge.html));
  var hz = await call('/autopilot/holds', undefined, AP, 'GET');
  check('before the page runs, the Mac sees no hold', hz.status === 200 && hz.body.holds.length === 0, hz.body);
  var hp = await call(pathOf(LC.edit), undefined, { 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST', 'hold=1');
  check('the page\'s hold=1: 204, the hold time kept, and NO decision (his decision is still his Save)', hp.status === 204 && !!rowC().details.hold_at && !rowC().decision, rowC());
  var hs = await call('/autopilot/holds', undefined, AP, 'GET');
  check('the Mac sees the hold (folder, round, when)', hs.status === 200 && hs.body.holds.length === 1 && hs.body.holds[0].folder === 'checked-one' && hs.body.holds[0].round === 1 && !!hs.body.holds[0].hold_at, hs.body);
  check('the holds door takes the key and nothing else', (await call('/autopilot/holds', undefined, {}, 'GET')).status === 401);
  r = await call('/autopilot/review/register', Object.assign({}, CA, { reply: REPLY + '\nPS\n' }), AP);
  check('the Mac refreshing the row (the digest does) keeps the hold', r.status === 200 && !!rowC().details.hold_at && (await call('/autopilot/holds', undefined, AP, 'GET')).body.holds.length === 1, rowC().details);
  var saved = await call(pathOf(LC.edit), undefined, {}, 'POST', form({ reply: REPLY.replace('Thanks for getting back to me.', 'Thanks Rowan, yes it does trivia teams of six.') }));
  check('Save and send records his words as the edit; the hold is no longer listed (it is a decision now)', saved.status === 200 && rowC().decision === 'edit' && /teams of six/.test(rowC().edited_reply || '')
    && (await call('/autopilot/holds', undefined, AP, 'GET')).body.holds.length === 0, rowC());
  world();
  r = await call('/autopilot/review/register', CA, AP); LC = r.body.links || {};
  ge = await call(pathOf(LC.edit), undefined, {}, 'GET');
  dsf = /<form method="POST" action="([^"]*)"[^>]*>\s*<input type="hidden" name="reason"/.exec(ge.html);
  var dn = dsf ? await call(pathOf(unesc(dsf[1])), undefined, {}, 'POST', form({ reason: "Don't send this, from the Edit page" })) : { status: 0 };
  check('"Don\'t send this" records No, once', dn.status === 200 && rowC().decision === 'no' && /Edit page/.test(rowC().reason || ''), rowC());
  world();
  r = await call('/autopilot/review/register', CA, AP); LC = r.body.links || {};
  var gs = await call(pathOf(LC.yes), undefined, {}, 'POST', '');
  check('"Approved" records Yes, and the page says it goes at its time', gs.status === 200 && rowC().decision === 'yes' && /Done: Approved, it goes at its time/.test(gs.html), rowC());
  world();
  r = await call('/autopilot/review/register', REVIEW, AP); L = r.body.links || {};
  WRITES = [];
  await call(pathOf(L.edit), undefined, {}, 'POST', 'hold=1');
  check('a hold=1 on an ordinary review (not a checked reply) writes nothing', WRITES.length === 0 && !(ROWS[0].details || {}).hold_at, WRITES);
  var oe = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('an ordinary review keeps its own Edit page (no hold script, no Approved)', oe.status === 200 && !/hold=1/.test(oe.html) && !/>Approved</.test(oe.html));
  world(); NO_V2 = true;
  check('before migration 130 there are no holds: an empty list, not an error', (await call('/autopilot/holds', undefined, AP, 'GET')).body.holds.length === 0);
  NO_V2 = false;
  allPages.push(gy.html, ge.html);

  section('14. A REPLY THAT NEEDS DEAN (3 Nov 2026: "Has no options that help"): Stop / Draft / Ignore, recorded once');
  var NY = 'needsyou-winesquad-goodpairdays-com-1a2b3c4d';
  var NYR = { folder: NY, company: 'Good Pair Days', class: 'needs you', their_words: 'it appears you\'ve contacted our customer service portal. <b>x</b>',
    reply: 'Why it came to you: not clear. No reply has been drafted yet.', mailbox: 'harry@venueplaylive.com.au', reply_to: 'winesquad@goodpairdays.com' };
  world();
  r = await call('/autopilot/review/register', NYR, AP); L = r.body.links || {};
  check('register a needs-you row: links for draft, stop and ignore only (no yes, edit or no)', r.status === 200 && Object.keys(L).sort().join(',') === 'draft,ignore,stop', L);
  var td = await vpaReviewToken(ENV, NY, 'draft', parseInt(/x=(\d+)/.exec(L.draft || 'x=0')[1], 10), 1);
  check('each signed like the others, the action inside the signature', /&a=draft&r=1&x=\d+&t=[0-9a-f]{32}$/.test(L.draft || '') && (L.draft || '').slice(-32) === td && td !== (L.stop || '').slice(-32), L);
  var ordinary = await call('/autopilot/review/register', REVIEW, AP);
  check('an ordinary review still gets only yes, edit, no and get photos (148), never stop / draft / ignore', Object.keys(ordinary.body.links || {}).sort().join(',') === 'edit,no,photos,yes', ordinary.body.links);
  var yesOnNy = await call(pathOf(swap(swap(ordinary.body.links.yes, 'f', NY), 't', await vpaReviewToken(ENV, NY, 'yes', parseInt(/x=(\d+)/.exec(ordinary.body.links.yes)[1], 10), 1))), undefined, {}, 'POST', '');
  check('a correctly signed Yes on a needs-you row is refused and records nothing', yesOnNy.status === 403 && !ROWS.filter(function (x) { return x.folder === NY; })[0].decision, yesOnNy.status);
  var stopOnOrd = await call(pathOf(swap(swap(L.stop, 'f', FOLDER), 't', await vpaReviewToken(ENV, FOLDER, 'stop', parseInt(/x=(\d+)/.exec(L.stop)[1], 10), 1))), undefined, {}, 'POST', '');
  check('a correctly signed Stop on an ordinary review is refused and records nothing', stopOnOrd.status === 403 && !ROWS.filter(function (x) { return x.folder === FOLDER; })[0].decision, stopOnOrd.status);
  var forgedNy = await call(pathOf(swap(L.ignore, 'a', 'stop')), undefined, {}, 'POST', '');
  check('an Ignore link edited to say stop is refused', forgedNy.status === 403, forgedNy.status);
  WRITES = [];
  var gs = await call(pathOf(L.stop), undefined, {}, 'GET');
  var nyRow = function () { return ROWS.filter(function (x) { return x.folder === NY; })[0]; };
  check('GET the Stop page writes NOTHING, shows who (escaped), why, their words (escaped), and what happens (Fable, nothing sent)',
    gs.status === 200 && WRITES.length === 0 && !nyRow().decision && /Good Pair Days/.test(gs.html) && /Why it came to you: not clear/.test(gs.html) &&
    gs.html.indexOf('&lt;b&gt;x&lt;/b&gt;') !== -1 && /Fable/.test(gs.html) && /Nothing is sent to them/.test(gs.html), gs.html.slice(0, 300));
  var tsc = controls(part(gs.html, 'top')), bsc = controls(part(gs.html, 'bottom'));
  check('its top is its own confirm, a submit; its bottom is Draft, Stop, Ignore, the others as their signed links',
    tsc.length === 1 && tsc[0].a === 'stop' && tsc[0].tag === 'button' && tsc[0].type === 'submit' && tsc[0].words === 'Yes, stop them (not a venue)' &&
    bsc.map(function (x) { return x.a; }).join(',') === 'draft,stop,ignore' && bsc[0].href === L.draft && bsc[0].words === 'Draft me a reply' && bsc[2].href === L.ignore && bsc[2].words === 'Ignore' && bsc[1].tag === 'button', { tsc: tsc, bsc: bsc });
  var gdr = await call(pathOf(L.draft), undefined, {}, 'GET');
  check('the Draft page says the usual review comes with Yes / Edit / No and nothing goes without a tap', gdr.status === 200 && /usual review email with Yes \/ Edit \/ No/.test(gdr.html) && /Nothing goes to them until you tap one/.test(gdr.html));
  var ps1 = await call(pathOf(L.stop), undefined, {}, 'POST', '');
  check('POST records decision stop, once, and says Done: Stop them (not a venue)', ps1.status === 200 && nyRow().decision === 'stop' && /Done: Stop them \(not a venue\)/.test(ps1.html), nyRow());
  var pi = await call(pathOf(L.ignore), undefined, {}, 'POST', '');
  check('an Ignore after it changes nothing (first choice wins)', nyRow().decision === 'stop' && /You already chose: Stop them/.test(pi.html), nyRow().decision);
  d = await macRun();
  check('the Mac sees the stop decision, and the Worker says it has the needs-you buttons', d.status === 200 && d.body.decisions.length === 1 && d.body.decisions[0].decision === 'stop' &&
    d.body.decisions[0].folder === NY && (d.body.features || []).indexOf('needs_you') !== -1, d.body);
  dn = await call('/autopilot/decisions/done', { folder: NY, round: 1, result: 'rejected', note: 'stopped, not a venue' }, AP);
  check('and marks it done (rejected), once', dn.status === 200 && dn.body.marked === true && nyRow().applied_result === 'rejected', dn.body);
  world();
  r = await call('/autopilot/review/register', NYR, AP); L = r.body.links || {};
  var pd = await call(pathOf(L.draft), undefined, {}, 'POST', '');
  check('Draft records decision draft', pd.status === 200 && nyRow().decision === 'draft' && /Done: Draft me a reply/.test(pd.html), nyRow());
  world(); NO_149 = true;
  r = await call('/autopilot/review/register', NYR, AP); L = r.body.links || {};
  var p149 = await call(pathOf(L.ignore), undefined, {}, 'POST', '');
  check('before migration 149 the table refuses them: the page says not switched on yet, what to tell Claude, records nothing',
    p149.status === 503 && /not switched on yet/.test(p149.html) && /Tell Claude "ignore" for winesquad@goodpairdays.com/.test(p149.html) && !nyRow().decision, p149.html.slice(-400));
  var ord149 = await call('/autopilot/review/register', REVIEW, AP);
  check('and an ordinary review\'s Yes still works then', (await call(pathOf(ord149.body.links.yes), undefined, {}, 'POST', '')).status === 200 && ROWS.filter(function (x) { return x.folder === FOLDER; })[0].decision === 'yes');
  check('none of the needs-you pages has an em or en dash, or the word roster', [gs.html, gdr.html, ps1.html, pi.html, pd.html, p149.html].every(function (h) { return !/[\u2014\u2013]/.test(h) && !/roster/i.test(h); }));
  section('15. GET PHOTOS FROM THEIR SOCIALS (Dean, 3 Nov 2026): a fourth signed link, shown when the slides need photos, recorded once');
  var PH = { recommend: 'yes', recommend_why: 'They said yes and asked nothing else.', warnings: ['No usable photos on their website: tap Get photos from their socials.'], needs_social_photos: true, real_photos: 0 };
  world();
  r = await call('/autopilot/review/register', Object.assign({}, REVIEW, PH), AP); L = r.body.links || {};
  var tp1 = await vpaReviewToken(ENV, FOLDER, 'photos', parseInt(/x=(\d+)/.exec(L.photos || 'x=0')[1], 10), 1);
  check('register makes a photos link, signed like the others (action photos inside the signature)', r.status === 200 && /&a=photos&r=1&x=\d+&t=[0-9a-f]{32}$/.test(L.photos || '') &&
    (L.photos || '').slice(-32) === tp1 && tp1 !== (L.yes || '').slice(-32), L);
  check('the row keeps needs_social_photos and the real photo count in details', ROWS[0].details && ROWS[0].details.needs_social_photos === true && ROWS[0].details.real_photos === 0, ROWS[0].details);
  var forged = await call(pathOf(swap(L.yes, 'a', 'photos')), undefined, {}, 'POST', '');
  check('a Yes link edited to say photos is refused and records nothing', forged.status === 403 && !ROWS[0].decision, forged.status);
  WRITES = [];
  var gp = await call(pathOf(L.photos), undefined, {}, 'GET');
  check('GET the photos page writes NOTHING (mail scanners), and says the reply is held, their photos are picked, the review comes back',
    gp.status === 200 && WRITES.length === 0 && !ROWS[0].decision && /HOLDS this reply\. Nothing goes to them/.test(gp.html) && /Facebook or Instagram/.test(gp.html) && /comes back to you with fresh buttons/.test(gp.html), gp.html.slice(0, 300));
  var tpc = controls(part(gp.html, 'top'));
  check('its top is its own confirm, "Yes, get photos from their socials", a submit in the one form', tpc.length === 1 && tpc[0].a === 'photos' && tpc[0].tag === 'button' && tpc[0].type === 'submit' && tpc[0].words === 'Yes, get photos from their socials', tpc);
  var bpc = controls(part(gp.html, 'bottom'));
  check('its bottom: Yes (recommended), Edit, Get photos, No: No stays last, each the signed link or this page\'s confirm',
    bpc.map(function (x) { return x.a; }).join(',') === 'yes,edit,photos,no' && bpc[0].rec && bpc[0].href === L.yes && bpc[3].href === L.no && bpc[2].tag === 'button', bpc);
  var gy = await call(pathOf(L.yes), undefined, {}, 'GET');
  var byc = controls(part(gy.html, 'bottom'));
  check('the Yes page of a review that needs photos: the warning, and Get photos at the bottom (its signed link)', /No usable photos on their website/.test(gy.html) &&
    byc.map(function (x) { return x.a; }).join(',') === 'yes,edit,photos,no' && byc[2].href === L.photos && byc[2].words === 'Get photos from their socials', byc);
  var tyc = controls(part(gy.html, 'top'));
  check('and its top is still only the recommended one (Dean, 31 Oct 2026)', tyc.length === 1 && tyc[0].a === 'yes', tyc);
  var pp = await call(pathOf(L.photos), undefined, {}, 'POST', '');
  check('POST records decision photos, once, and says Got it', pp.status === 200 && ROWS[0].decision === 'photos' && /Done: Get photos from their socials/.test(pp.html), ROWS[0]);
  var py = await call(pathOf(L.yes), undefined, {}, 'POST', '');
  check('a Yes after it changes nothing (first choice wins)', ROWS[0].decision === 'photos' && /You already chose: Get photos from their socials/.test(py.html), ROWS[0].decision);
  d = await macRun();
  check('the Mac sees the photos decision', d.status === 200 && d.body.decisions.length === 1 && d.body.decisions[0].decision === 'photos', d.body);
  dn = await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'held', note: 'held for photos from their socials' }, AP);
  check('and marks it done (held), once', dn.status === 200 && dn.body.marked === true && ROWS[0].applied_result === 'held', dn.body);
  re = await call('/autopilot/review/register', Object.assign({ reopen: true }, REVIEW, PH, { needs_social_photos: false, real_photos: 3 }), AP);
  var L3 = re.body.links || {};
  var g4 = await call(pathOf(L3.yes), undefined, {}, 'GET');
  check('after the slides are rebuilt: a new round, fresh links, and no Get photos button any more', re.status === 200 && re.body.round === 2 && ROWS[0].decision === null &&
    controls(part(g4.html, 'bottom')).map(function (x) { return x.a; }).join(',') === 'yes,edit,no', re.body);
  world();
  r = await call('/autopilot/review/register', Object.assign({}, REVIEW, PH, { needs_social_photos: 'yes', real_photos: 999 }), AP); L = r.body.links || {};
  check('only true counts as needs photos; the count is kept between 0 and 20', ROWS[0].details.needs_social_photos === false && ROWS[0].details.real_photos === 20, ROWS[0].details);
  var gn = await call(pathOf(L.edit), undefined, {}, 'GET');
  check('so that review\'s pages have no Get photos button', controls(part(gn.html, 'bottom')).every(function (x) { return x.a !== 'photos'; }));
  world(); NO_148 = true;
  r = await call('/autopilot/review/register', Object.assign({}, REVIEW, PH), AP); L = r.body.links || {};
  var p148 = await call(pathOf(L.photos), undefined, {}, 'POST', '');
  check('before migration 148 the table refuses photos: the page says it is not switched on yet, names what to tell Claude, records nothing',
    p148.status === 503 && /not switched on yet/.test(p148.html) && /get photos for/.test(p148.html) && !ROWS[0].decision, p148.status);
  check('and the other buttons still work then', (await call(pathOf(L.yes), undefined, {}, 'POST', '')).status === 200 && ROWS[0].decision === 'yes', ROWS[0].decision);
  check('none of the photos pages has an em or en dash, or the word roster', [gp.html, gy.html, pp.html, p148.html].every(function (h) { return !/[\u2014\u2013]/.test(h) && !/roster/i.test(h); }));

  /* THE FOLLOW-UP TO A PROSPECT WHO NEVER SIGNED IN (Dean, 3 Nov 2026): a review of class "nudge". Its pages must
     talk about the follow-up email, never about "their reply", "their account email" or Instantly. */
  section('16. A FOLLOW-UP EMAIL FOR DEAN\'S YES (class nudge, 3 Nov 2026): the pages say what it is and what happens');
  world();
  var NZ = { folder: 'nudge-2026-11-03-quiet-arms', company: 'Quiet Arms', class: 'nudge', their_words: 'Set up 4 days ago by HQ. Nobody has signed in. No phone on file.',
    reply: 'Hi Sam,\n\nJust checking your venueplay account reached you.\n\nCheers,\nDean', mailbox: '', reply_to: 'sam@quiet.example', recommend: 'yes', recommend_why: 'A short, friendly nudge.' };
  r = await call('/autopilot/review/register', NZ, AP); L = r.body.links || {};
  check('a nudge registers like any review: Yes, Edit and No links, signed', r.status === 200 && !!L.yes && !!L.edit && !!L.no && !L.stop, L);
  var ny = await call(pathOf(L.yes), undefined, {}, 'GET');
  check('its Yes page names the follow-up and who it goes to, with the sign-in button under Dean\'s words',
    ny.status === 200 && /nobody has signed in yet\. A follow-up email to sam@quiet\.example/.test(ny.html) && /Where they are/.test(ny.html) && /fresh one-tap sign-in button under your words/.test(ny.html) && /No Instantly campaign is touched/.test(ny.html), ny.html.slice(0, 400));
  check('...and never the reply wording (no "Replied to", no "What they wrote", no "their account email follows")',
    !/Replied to|What they wrote|Their account email follows/.test(ny.html), ny.html.slice(0, 400));
  var nn = await call(pathOf(L.no), undefined, {}, 'GET');
  check('its No page says the account stays in HQ > Prospects, not "their email stays in Instantly"', /stays as it is in HQ &gt; Prospects|stays as it is in HQ > Prospects/.test(nn.html) && !/stays in Instantly/.test(nn.html), nn.html.slice(-700));
  check('none of the nudge pages has an em or en dash', [ny.html, nn.html].every(function (h) { return !/[\u2014\u2013]/.test(h); }));
  var NS = Object.assign({}, NZ, { folder: NZ.folder + '-sms', class: 'nudge sms', reply_to: '0432 071 622',
    reply: 'venueplay: Hi Sam, your venueplay account for Quiet Arms is ready. Tap to sign in, no password: {link} Questions? 07 5228 3667. Reply STOP to opt out' });
  r = await call('/autopilot/review/register', NS, AP); var LS = r.body.links || {};
  var sy = await call(pathOf(LS.yes), undefined, {}, 'GET');
  check('the text is its own review with its own links, worded as a text: the day after the email, 9am to 8pm, never Sunday, queued until the SMS provider is on',
    r.status === 200 && !!LS.yes && LS.yes !== L.yes && /The follow-up by text to 0432 071 622/.test(sy.html) && /never on a Sunday/.test(sy.html) && /stays queued and nothing is sent/.test(sy.html), sy.html.slice(0, 400));

  /* ONE TAP (Dean, 16 Nov 2026: "I just want it to be green like that button doesn't work via email you have to push and
     say yes and then you have to push it again"). The page records by itself with a script POST; a GET never does. */
  section('17. ONE TAP: the page records by itself, a GET never does, scanners are refused, Undo for 30 seconds');
  world();
  var IPH = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' };
  function oneTap(extra) { return form(Object.assign({ one: '1', v: '1', shown: String(NOW - 1500) }, extra || {})); }
  r = await call('/autopilot/review/register', REVIEW, AP); L = r.body.links;
  ROWS[0].created_at = new Date(NOW - 5 * 60000).toISOString();          // the email went 5 minutes ago
  WRITES = [];
  g = await call(pathOf(L.yes), undefined, IPH, 'GET');
  check('the Yes page carries the one-tap script: it posts one=1 back to the same signed link, only when on screen and not driven',
    /data-vpa="one-tap"/.test(g.html) && /body:"one=1&v=1&shown=\d+"/.test(g.html) && /visibilityState!=="visible"\|\|navigator\.webdriver/.test(g.html) && /Recording your choice/.test(g.html), g.html.slice(0, 900));
  check('...and if the script cannot record, the page still has the Yes button, the old way', />Yes, send the standard reply<\/button>/.test(g.html) && /Tap the button below to confirm/.test(g.html));
  ge = await call(pathOf(L.edit), undefined, IPH, 'GET');
  check('the Edit page is never one tap (it needs his words)', !/data-vpa="one-tap"/.test(ge.html) && /<textarea name="reply"/.test(ge.html));
  gn = await call(pathOf(L.no), undefined, IPH, 'GET');
  check('the No page is one tap too', /data-vpa="one-tap"/.test(gn.html));
  check('a GET (the yes, edit and no pages, a scanner) recorded NOTHING', WRITES.length === 0 && !ROWS[0].decision, WRITES);
  var SCAN = [
    ['Mimecast', { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Mimecast-URL-Protect/1.0' }, oneTap()],
    ['Microsoft Safe Links / Office preview', { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Microsoft Office/16.0 (Microsoft Outlook 16.0.17126; Pro)' }, oneTap()],
    ['a headless browser', { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36' }, oneTap()],
    ['a script library', { 'User-Agent': 'python-requests/2.31.0 (compatible; scan)' }, oneTap()],
    ['no agent at all', {}, oneTap()],
    ['no v=1 (the page was not on screen)', IPH, form({ one: '1', shown: String(NOW - 1500) })],
    ['posted 0.1 seconds after the page was made (too fast for a person)', IPH, oneTap({ shown: String(NOW - 100) })],
    ['posted from a page made 2 hours ago', IPH, oneTap({ shown: String(NOW - 7200000) })]];
  for (var si = 0; si < SCAN.length; si++) {
    var sc = await call(pathOf(L.yes), undefined, SCAN[si][1], 'POST', SCAN[si][2]);
    check('scanner rule: ' + SCAN[si][0] + ': 409, nothing recorded, the page asks for the tap', sc.status === 409 && !ROWS[0].decision, { s: sc.status, d: ROWS[0].decision });
  }
  ROWS[0].created_at = new Date(NOW - 10000).toISOString();
  var fr = await call(pathOf(L.yes), undefined, IPH, 'POST', oneTap());
  check('scanner rule: within 30 seconds of the email being made (scanners open links as they land): 409, nothing recorded', fr.status === 409 && !ROWS[0].decision, fr.status);
  ROWS[0].created_at = new Date(NOW - 5 * 60000).toISOString(); ROWS[0].updated_at = new Date(NOW - 5000).toISOString();
  fr = await call(pathOf(L.yes), undefined, IPH, 'POST', oneTap());
  check('...and within 30 seconds of the Mac refreshing it (a re-sent email): 409, nothing recorded', fr.status === 409 && !ROWS[0].decision, fr.status);
  ROWS[0].updated_at = null;
  var fe = await call(pathOf(L.edit), undefined, IPH, 'POST', oneTap());
  check('one=1 on an Edit link records nothing (409)', fe.status === 409 && !ROWS[0].decision, fe.status);
  var o1 = await call(pathOf(L.yes), undefined, IPH, 'POST', oneTap());
  check('the page\'s own POST records once: 200, decision yes, a big green "Done: Yes, send the standard reply" and Undo (30s)',
    o1.status === 200 && ROWS[0].decision === 'yes' && /class="donebox" data-vpa="done"/.test(o1.html) && /Done: Yes, send the standard reply/.test(o1.html) && /name="undo" value="1"/.test(o1.html) && />30<\/span>s\)/.test(o1.html), o1.html.slice(-900));
  check('the green is the one with white text above 4.5:1 (#0E7A4F)', /\.donebox\{background:#0E7A4F;color:#fff/.test(o1.html));
  var at1 = ROWS[0].decided_at; NOW += 5000;
  var o2 = await call(pathOf(L.yes), undefined, IPH, 'POST', oneTap());
  check('a second tap (the email opened again) says "Already recorded", nothing changed', o2.status === 200 && /Already recorded: Yes, send the standard reply/.test(o2.html) && ROWS[0].decided_at === at1, o2.html.slice(-700));
  var o3 = await call(pathOf(L.no), undefined, IPH, 'POST', oneTap());
  check('another button\'s page after it: "You already chose: Yes", still yes', /You already chose: Yes/.test(o3.html) && ROWS[0].decision === 'yes', ROWS[0].decision);
  var dq = await call('/autopilot/decisions', undefined, AP, 'GET');
  check('the Mac does not get it while Undo is open (held back 40 seconds)', dq.status === 200 && dq.body.decisions.length === 0, dq.body);
  var gu = await call(pathOf(L.yes) + '&undo=1', undefined, IPH, 'GET');
  check('a GET can never undo (a scanner re-opening the link)', ROWS[0].decision === 'yes' && !/Undone/.test(gu.html));
  var un = await call(pathOf(L.yes), undefined, IPH, 'POST', form({ undo: '1' }));
  check('Undo within 30 seconds: "Undone", nothing recorded, the buttons still work', un.status === 200 && /Undone\. Nothing is recorded/.test(un.html) && ROWS[0].decision === null && ROWS[0].decided_at === null, ROWS[0]);
  dq = await macRun();
  check('...and the Mac never sees the undone choice', dq.body.decisions.length === 0, dq.body);
  var o4 = await call(pathOf(L.no), undefined, IPH, 'POST', oneTap({ shown: String(NOW - 1500) }));
  check('after Undo the email\'s No records: "Done: No, do not send", with an optional Why not box', o4.status === 200 && ROWS[0].decision === 'no' && /Done: No, do not send/.test(o4.html) && /name="why" value="1"/.test(o4.html), o4.html.slice(-900));
  var wy = await call(pathOf(L.no), undefined, IPH, 'POST', form({ why: '1', reason: 'A restaurant' }));
  check('the reason is kept on the No', /Reason kept/.test(wy.html) && ROWS[0].reason === 'A restaurant' && ROWS[0].decision === 'no', ROWS[0]);
  NOW += 36000;
  var late = await call(pathOf(L.no), undefined, IPH, 'POST', form({ undo: '1' }));
  check('Undo after 30 seconds: "Too late to undo", still no', /Too late to undo/.test(late.html) && ROWS[0].decision === 'no', ROWS[0].decision);
  var gl = await call(pathOf(L.no), undefined, IPH, 'GET');
  check('opening it again later: "Already recorded", no Undo button any more', /Already recorded: No, do not send/.test(gl.html) && !/name="undo"/.test(gl.html), gl.html.slice(-600));
  dq = await macRun();
  check('the Mac gets it once Undo has passed, with the reason', dq.body.decisions.length === 1 && dq.body.decisions[0].decision === 'no' && dq.body.decisions[0].reason === 'A restaurant', dq.body);
  await call('/autopilot/decisions/done', { folder: FOLDER, round: 1, result: 'rejected' }, AP);
  var un2 = await call(pathOf(L.no), undefined, IPH, 'POST', form({ undo: '1' }));
  check('Undo once the Mac has it: refused, still no', /Too late to undo/.test(un2.html) && ROWS[0].decision === 'no', ROWS[0].decision);
  NOW += 7 * 86400000;
  var ex = await call(pathOf(L.yes), undefined, IPH, 'POST', oneTap({ shown: String(NOW - 1500) }));
  check('an expired link: 410 on the page\'s POST too, nothing changed', ex.status === 410 && ROWS[0].decision === 'no', ex.status);
  NOW = Date.parse('2026-10-29T08:00:00Z');
  var fg = await call(pathOf(swap(L.yes, 't', '0123456789abcdef0123456789abcdef')), undefined, IPH, 'POST', oneTap());
  check('a forged link: 403 on the page\'s POST, nothing changed', fg.status === 403 && ROWS[0].decision === 'no', fg.status);
  var fx = await call(pathOf(swap(L.yes, 'x', '1999999999')), undefined, IPH, 'POST', oneTap());
  check('a link with a later expiry written in: 403', fx.status === 403, fx.status);

  section('18. A SEED READING (class switch): Junk, Promotions and "the rest" are each one tap');
  world();
  r = await call('/autopilot/review/register', { folder: 'instantly-seed-20261116-gmail-hello-venueplaylive', company: 'Subject A', class: 'switch', reply: 'Seed test 16 Nov, gmail inbox. A tap only records the reading; nothing is sent.' }, AP);
  var SL = r.body.links; ROWS[0].created_at = new Date(NOW - 3600000).toISOString();
  var sg = await call(pathOf(SL.edit), undefined, IPH, 'GET');
  check('the Promotions page is one tap and its fallback button says Promotions', /data-vpa="one-tap"/.test(sg.html) && />Promotions<\/button>/.test(sg.html), sg.html.slice(-800));
  var sp = await call(pathOf(SL.edit), undefined, IPH, 'POST', oneTap());
  check('Promotions records (edit, with the word the table needs) and says "Done: Promotions"', sp.status === 200 && ROWS[0].decision === 'edit' && ROWS[0].edited_reply === 'Promotions\n' && /Done: Promotions/.test(sp.html), { s: sp.status, row: ROWS[0], h: sp.html.slice(-500) });

  section('19. THE DAILY CHASE: GET /autopilot/waiting lists every button not answered, with fresh links, read only');
  world();
  await call('/autopilot/review/register', REVIEW, AP);
  await call('/autopilot/review/register', Object.assign({}, REVIEW, { folder: FOLDER + '-done', company: 'Answered Arms' }), AP);
  await call('/autopilot/review/register', Object.assign({}, REVIEW, { folder: FOLDER + '-auto', company: 'Goes By Itself', checked_auto: true }), AP);
  ROWS.forEach(function (x) { x.created_at = new Date(NOW - 3 * 86400000).toISOString(); });
  ROWS[1].decision = 'yes'; ROWS[1].decided_at = new Date(NOW - 86400000).toISOString();
  var wn = await call('/autopilot/waiting', undefined, {}, 'GET');
  check('waiting with no key: 401, nothing read out', wn.status === 401 && !wn.body.waiting, wn);
  WRITES = [];
  NOW += 8 * 86400000;                                          // the first email's links ran out a day ago
  var w = await call('/autopilot/waiting', undefined, AP, 'GET');
  check('only the unanswered one (not the answered one, not one that goes by itself), with its words and when it was made',
    w.status === 200 && w.body.waiting.length === 1 && w.body.waiting[0].company === 'Test Charlie <Hotel>' && !!w.body.waiting[0].created_at && /Yes please/.test(w.body.waiting[0].their_words), w.body);
  check('reading the waiting list wrote nothing', WRITES.length === 0, WRITES);
  var WL = w.body.waiting[0].links;
  ROWS[0].created_at = new Date(NOW - 8 * 86400000).toISOString();
  var wy2 = await call(pathOf(WL.yes), undefined, IPH, 'POST', oneTap({ shown: String(NOW - 1500) }));
  check('its fresh Yes link records with one tap, 8 days after the first email', wy2.status === 200 && ROWS[0].decision === 'yes', { s: wy2.status, h: wy2.html.slice(0, 200) });
  w = await call('/autopilot/waiting', undefined, AP, 'GET');
  check('...and the next day it is no longer waiting', w.body.waiting.length === 0, w.body);
  var fz = await macRun();
  check('GET /autopilot/decisions says features one_tap and waiting, so the Mac says "one tap" only to a Worker that records on the tap', ['one_tap', 'waiting'].every(function (x) { return (fz.body.features || []).indexOf(x) !== -1; }), fz.body.features);
  check('no one-tap page has an em or en dash', [g.html, gn.html, o1.html, o4.html, un.html, sg.html, sp.html].every(function (h) { return !/[\u2014\u2013]/.test(h); }));

  section('20. THE MAC SAYS "approved" (2 Dec 2026, INBOX 1026b): a seed tap is marked done, so it never blocks newer taps');
  world();
  var SEEDF = 'instantly-seed-20261130-yahoo-dean-getvenueplay';
  r = await call('/autopilot/review/register', { folder: SEEDF, company: 'Mon 30 Nov subject', class: 'switch', reply: 'Seed test 30 Nov, yahoo inbox. A tap only records the reading; nothing is sent.' }, AP);
  var YL = r.body.links; ROWS[0].created_at = new Date(NOW - 3600000).toISOString();
  var yj = await call(pathOf(YL.no), undefined, IPH, 'POST', oneTap());
  check('the Junk tap records and the page says "Done: Junk"', yj.status === 200 && ROWS[0].decision === 'no' && /Done: Junk/.test(yj.html), { s: yj.status, h: yj.html.slice(-400) });
  var ym = await macRun();
  check('the Mac sees the seed tap', ym.status === 200 && ym.body.decisions.length === 1 && ym.body.decisions[0].folder === SEEDF, ym.body);
  var ya = await call('/autopilot/decisions/done', { folder: SEEDF, round: 1, result: 'approved', note: 'yahoo from dean@getvenueplay.com recorded as JUNK' }, AP);
  check('"approved" is taken: 200, marked once', ya.status === 200 && ya.body.ok === true && ya.body.marked === true && !!ROWS[0].applied_at, ya);
  check('...kept as "queued" (a word the table allows), with the Mac\'s note', ROWS[0].applied_result === 'queued' && ROWS[0].applied_note === 'yahoo from dean@getvenueplay.com recorded as JUNK', ROWS[0]);
  ym = await macRun();
  check('...and the Mac no longer sees it', ym.status === 200 && ym.body.decisions.length === 0, ym.body);
  var yfirst = ROWS[0].applied_at; NOW += 60000;
  ya = await call('/autopilot/decisions/done', { folder: SEEDF, round: 1, result: 'approved', note: 'again' }, AP);
  check('"approved" twice is safe: 200, already, nothing changed', ya.status === 200 && ya.body.already === true && ya.body.marked === false && ROWS[0].applied_at === yfirst && ROWS[0].applied_note === 'yahoo from dean@getvenueplay.com recorded as JUNK', ya.body);
  ya = await call('/autopilot/decisions/done', { folder: SEEDF, round: 1, result: 'failed', note: 'late' }, AP);
  check('another word after it changes nothing either', ya.status === 200 && ya.body.already === true && ROWS[0].applied_result === 'queued', ya.body);
  var yt = await call(pathOf(YL.no), undefined, IPH, 'POST', oneTap());
  check('a second tap on Junk: "Already recorded: Junk", still recorded once', yt.status === 200 && /Already recorded: Junk/.test(yt.html) && ROWS[0].decision === 'no' && ROWS[0].applied_at === yfirst, yt.html.slice(-500));
  check('...the page says the Mac has dealt with it, with its note', /Your Mac has dealt with it: <b>queued<\/b>\. yahoo from dean@getvenueplay\.com recorded as JUNK/.test(yt.html), yt.html.slice(-500));
  check('...a short page: no form, no box, no button, no em or en dash', !/<form|<textarea|<button/.test(yt.html) && !/[—–]/.test(yt.html), yt.html.slice(-500));

  // THE ACCEPTED WORDS, exactly: each on its own decided row, each marked, each kept as a word the table allows.
  var ACCEPT = [['queued', 'queued'], ['held', 'held'], ['rejected', 'rejected'], ['already', 'already'], ['failed', 'failed'], ['approved', 'queued'],
    ['Approved', 'queued'], ['APPROVED', 'queued'], ['  approved  ', 'queued'], ['approved\n', 'queued'], [' Held', 'held'], ['QUEUED', 'queued']];
  function decidedRow(f) { ROWS.push({ folder: f, round: 1, company: f, class: 'switch', decision: 'no', decided_at: new Date(NOW - 3600000).toISOString(), applied_at: null, applied_result: null, applied_note: null }); return ROWS[ROWS.length - 1]; }
  var okAll = [], i;
  for (i = 0; i < ACCEPT.length; i++) {
    var ar = decidedRow('instantly-seed-acc-' + i);
    var ad = await call('/autopilot/decisions/done', { folder: ar.folder, round: 1, result: ACCEPT[i][0] }, AP);
    if (!(ad.status === 200 && ad.body.marked === true && ar.applied_result === ACCEPT[i][1])) okAll.push(JSON.stringify(ACCEPT[i][0]) + ' -> ' + ad.status + ' ' + ar.applied_result);
  }
  check('accepted, exactly: queued, held, rejected, already, failed, approved (any case, spaces trimmed); approved kept as queued', okAll.length === 0, okAll);

  // THE REFUSED WORDS: 400 with a clear message naming the accepted ones, nothing written.
  var REFUSE = ['', '   ', 'bogus', 'yes', 'no', 'done', 'approve', 'approved!', 'appro ved', 'switched_on', 'left_off', 'sent', 'queued,held', null, 123, true, { a: 1 }];
  var refBad = [];
  for (i = 0; i < REFUSE.length; i++) {
    var rr = decidedRow('instantly-seed-ref-' + i);
    WRITES = [];
    var rd = await call('/autopilot/decisions/done', { folder: rr.folder, round: 1, result: REFUSE[i] }, AP);
    if (!(rd.status === 400 && /result must be queued, held, rejected, already, failed or approved\./.test(rd.body.error || '') && !rr.applied_at && WRITES.length === 0)) refBad.push(JSON.stringify(REFUSE[i]) + ' -> ' + rd.status + ' ' + (rd.body.error || ''));
  }
  check('refused, exactly: anything else (yes, done, approve, switched_on, left_off, a number...): 400, clear message, nothing written', refBad.length === 0, refBad);

  // THE FAULT AS SEEN (30 Nov seed test): 60 taps, the Mac sees 50; once those are marked "approved", it sees the other 10.
  world();
  for (i = 0; i < 60; i++) { var sr = decidedRow('instantly-seed-q-' + (i < 10 ? '0' : '') + i); sr.decided_at = new Date(NOW - 3600000 + i * 1000).toISOString(); }
  var q1 = await macRun();
  check('60 taps waiting: the Mac is handed the oldest 50', q1.status === 200 && q1.body.decisions.length === 50, q1.body.decisions && q1.body.decisions.length);
  for (i = 0; i < q1.body.decisions.length; i++) await call('/autopilot/decisions/done', { folder: q1.body.decisions[i].folder, round: 1, result: 'approved', note: 'recorded' }, AP);
  var q2 = await macRun();
  check('marked "approved", they leave the queue and the 10 newer taps come through', q2.status === 200 && q2.body.decisions.length === 10 && q2.body.decisions[0].folder === 'instantly-seed-q-50', q2.body.decisions && q2.body.decisions.map(function (x) { return x.folder; }));

  print('');
  print(bad ? 'FAILED: ' + bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { bad++; print('  FAIL the suite threw: ' + (e && e.stack || e)); print('FAILED: threw'); });
