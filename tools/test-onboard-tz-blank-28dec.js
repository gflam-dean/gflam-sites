/* A9-S5 (venue signup audit, 28 Dec 2026): HQ'S ONBOARDING FORMS LET THE POSTCODE SET THE CLOCK.

   onboard.html's Timezone dropdown started on Australia/Brisbane and the page always sent it, so the Worker's
   postcode fallback (vpaHandleVenue: timezoneIn || vpaTimezoneFromPostcode) never ran. A Perth pub onboarded by
   phone without touching the dropdown was written Australia/Brisbane: draws "tonight", scheduled nights and every
   time on the TV 2 hours out. hq.html's Add venue form had Brisbane as its first option too: the same fault.

   RUN, not read: the real click handlers are lifted off venueplay/app/onboard.html and venueplay/app/hq.html
   (as tools/test-terms-put-compliance-on-the-venue.js does), driven against a fake DOM whose Timezone value is
   the one the page's own <select> starts on, and the body each builds goes to the REAL vpaHandleVenue
   (tools/rig-billing-worker.js, fake PostgREST).
     1. each page's dropdown starts on the blank "Work it out from the postcode" option
     2. left blank, the page sends NO timezone key; a zone HQ picks is sent as picked
     3. the Worker: no timezone + postcode 6000 = Australia/Perth; 5000 Adelaide; 0800 Darwin; 2880 Broken Hill;
        an explicit zone wins over the postcode; "" and missing both mean "from the postcode"; an unknown zone is
        refused (400) with nothing made
     4. N6: onboard.html's SA/NT pub note names raffles in brand order

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-onboard-tz-blank-28dec.js
*/
load('tools/rig-billing-worker.js');
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
vpaFireHqWelcome = async function () { return true; };
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }

var hqSrc = readFile('venueplay/app/hq.html'), onbSrc = readFile('venueplay/app/onboard.html');

function liftHandler(src, marker) {
  var at = src.indexOf(marker);
  if (at < 0) throw new Error('handler not found: ' + marker);
  var i = at + marker.length - 1;
  if (src[i] !== '{') throw new Error('marker must end at the opening brace: ' + marker);
  var depth = 0, inStr = null, j = i;
  for (; j < src.length; j++) {
    var c = src[j];
    if (inStr) { if (c === '\\') { j++; continue; } if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); continue; }
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) break; }
  }
  return (0, eval)('(function()' + src.slice(i, j + 1) + ')');
}
function liftSlugify(src) {
  var mm = /function slugify\(s\)\{[^\n]*\}/.exec(src);
  if (!mm) throw new Error('slugify not found');
  return (0, eval)('(' + mm[0].replace(/^function slugify/, 'function') + ')');
}
/* What a browser's <select id=..> starts on: the option marked selected, else the first. */
function selectStart(src, id) {
  var a = src.indexOf('<select id="' + id + '"'); if (a < 0) return { found: false };
  var b = src.indexOf('</select>', a), opts = [], re = /<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g, m;
  var body = src.slice(a, b);
  while ((m = re.exec(body))) opts.push({ value: m[1], selected: /\bselected\b/.test(m[2]), label: m[3] });
  var sel = opts.filter(function (o) { return o.selected; });
  var start = sel.length ? sel[sel.length - 1] : opts[0];
  return { found: true, start: start, opts: opts };
}
function fakeDom(fields) {
  var els = {};
  function el(id) {
    if (!els[id]) els[id] = { id: id, value: '', checked: false, textContent: '', disabled: false, innerHTML: '',
                              classList: { contains: function () { return false; }, toggle: function () {}, add: function () {}, remove: function () {} },
                              addEventListener: function () {} };
    return els[id];
  }
  Object.keys(fields).forEach(function (k) { var v = fields[k]; if (typeof v === 'boolean') el(k).checked = v; else el(k).value = v; });
  return { $: el, els: els };
}
var POSTS = [], ERRORS = [];
workerPost = function (path, body) { POSTS.push({ path: path, body: JSON.parse(JSON.stringify(body)) }); return new Promise(function () {}); };
errFlash = function (id, msg) { ERRORS.push(msg); };
flash = function () {}; loadAll = function () {}; nvBingoNote = function () {};
addManagerByMobile = function () { return Promise.resolve({ skipped: true }); };
client = { from: function () { return { insert: function () { return Promise.resolve({}); } }; } };
var hqSlugify = liftSlugify(hqSrc), onbSlugify = liftSlugify(onbSrc);
var hqSubmit = liftHandler(hqSrc, '$("addVenueSubmit").addEventListener("click", function(){');
var onbSubmit = liftHandler(onbSrc, '$("createBtn").addEventListener("click", function(){');

var hqSel = selectStart(hqSrc, 'nvTz'), onbSel = selectStart(onbSrc, 'vtz');
var HQ_START = hqSel.found ? hqSel.start.value : 'MISSING', ONB_START = onbSel.found ? onbSel.start.value : 'MISSING';
var BY = 'Jane Smith, licensee';
function hqForm(over) {
  var f = { nvName: 'The Perth Tavern', nvSlug: 'perth-tavern-6000', nvTz: HQ_START, nvBill: 'founding',
            nvMobile: '0412 345 678', nvPostcode: '6000', nvKind: 'for_profit', nvCompliance: true, nvComplianceBy: BY,
            nvEmail: 'tavern@example.com', nvMax: '80', nvPlan: 'monthly', nvComp: false, nvWelcome: false };
  for (var k in (over || {})) f[k] = over[k];
  return f;
}
function onbForm(over) {
  var f = { vname: 'The Perth Tavern', vslug: 'perth-tavern-6000', vtz: ONB_START, vpostcode: '6000',
            vbill: 'founding', vfounding: 'f-orphan', vkind: 'for_profit', vcompliance: true, vcomplianceby: BY,
            mgruid: '', mgrname: '', mgrmobile: '' };
  for (var k in (over || {})) f[k] = over[k];
  return f;
}
function runHq(fields) { POSTS = []; ERRORS = []; var d = fakeDom(fields); $ = d.$; slugify = hqSlugify; hqSubmit.call(d.$('addVenueSubmit')); return { posts: POSTS.slice(), errors: ERRORS.slice() }; }
function runOnb(fields) { POSTS = []; ERRORS = []; var d = fakeDom(fields); $ = d.$; slugify = onbSlugify; bill = fields.vbill; onbSubmit.call(d.$('createBtn')); return { posts: POSTS.slice(), errors: [d.$('err').textContent].filter(Boolean) }; }

print('\n1. each form starts on "Work it out from the postcode"');
check('onboard.html: the Timezone dropdown starts on the blank option', onbSel.found && ONB_START === '' && /postcode/i.test(onbSel.start.label), onbSel.start);
check('onboard.html: every zone it offered is still offered', onbSel.found && ['Australia/Brisbane','Australia/Sydney','Australia/Melbourne','Australia/Adelaide','Australia/Perth','Australia/Hobart','Australia/Darwin'].every(function (z) { return onbSel.opts.some(function (o) { return o.value === z; }); }));
check('hq.html: the Add venue Timezone dropdown starts on the blank option', hqSel.found && HQ_START === '' && /postcode/i.test(hqSel.start.label), hqSel.start);
check('hq.html: Broken Hill and Lord Howe are still offered', hqSel.found && hqSel.opts.some(function (o) { return o.value === 'Australia/Broken_Hill'; }) && hqSel.opts.some(function (o) { return o.value === 'Australia/Lord_Howe'; }));

print('\n2. left blank the page sends no timezone; a pick is sent');
var r = runOnb(onbForm());
var onbBlank = r.posts.length === 1 ? r.posts[0].body : null;
check('onboard.html, untouched: ONE post to /admin/venue', r.posts.length === 1 && r.posts[0].path === '/admin/venue', [r.posts, r.errors]);
check('onboard.html, untouched: the body has NO timezone key', !!onbBlank && !('timezone' in onbBlank), onbBlank);
check('onboard.html, untouched: the postcode is sent', !!onbBlank && onbBlank.postcode === '6000', onbBlank);
r = runOnb(onbForm({ vtz: 'Australia/Darwin' }));
var onbPick = r.posts.length === 1 ? r.posts[0].body : null;
check('onboard.html, Darwin picked: timezone Australia/Darwin is sent', !!onbPick && onbPick.timezone === 'Australia/Darwin', onbPick);
r = runHq(hqForm());
var hqBlank = r.posts.length === 1 ? r.posts[0].body : null;
check('hq.html, untouched: ONE post, NO timezone key, the postcode sent', !!hqBlank && !('timezone' in hqBlank) && hqBlank.postcode === '6000', [r.posts, r.errors]);
r = runHq(hqForm({ nvTz: 'Australia/Lord_Howe' }));
var hqPick = r.posts.length === 1 ? r.posts[0].body : null;
check('hq.html, Lord Howe picked: sent as picked', !!hqPick && hqPick.timezone === 'Australia/Lord_Howe', hqPick);

function U(n) { return '50000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var ADMIN = U(9);
function as(user, body) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/x', headers: { get: function (k) { return k === 'Authorization' ? 'Bearer ' + user : ''; } },
           text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
function world() {
  DB = {}; sent.length = 0; FAIL = {};
  DB.vp_platform_admins = [{ auth_user_id: ADMIN, label: 'Dean', role: 'owner' }];
  DB.venueplay_founding = [{ id: 'f-orphan', contact_email: 'orphan@example.com', plan: 'annual', status: 'active', max_seats: 120 }];
  DB.vp_venues = []; DB.vp_venue_staff = []; DB.vp_admin_audit = []; DB.vp_gaming_declarations = [];
  DB.vp_venue_settings = []; DB.vp_screens = [];
}
function base(over) {
  var b = { name: 'The Test Tavern', slug: 'test-tavern', postcode: '6000', billing: { type: 'founding', founding_id: 'f-orphan' },
            entity_type: 'for_profit', compliance: { accepted: true, by: BY }, send_welcome: false };
  for (var k in (over || {})) { if (over[k] === undefined) delete b[k]; else b[k] = over[k]; }
  return b;
}
async function onboardTz(body) {
  world();
  var res = await vpaHandleVenue(as(ADMIN, body), ENV, J);
  var row = DB.vp_venues[0] || {};
  return { status: res.status, body: res.body, tz: row.timezone, rows: DB.vp_venues.length };
}

(async function () {
  print('\n3. the Worker: the postcode decides unless a zone was picked');
  var x;
  if (onbBlank) {
    x = await onboardTz(onbBlank);
    check('onboard.html untouched, postcode 6000: the venue is written Australia/Perth', x.status === 200 && x.tz === 'Australia/Perth', x);
  } else check('onboard.html built a body', false);
  if (onbPick) {
    x = await onboardTz(onbPick);
    check('onboard.html Darwin picked, postcode 6000: the pick wins (Australia/Darwin)', x.status === 200 && x.tz === 'Australia/Darwin', x);
  } else check('onboard.html built a picked body', false);
  if (hqBlank) {
    x = await onboardTz(hqBlank);
    check('hq.html untouched, postcode 6000: Australia/Perth', x.status === 200 && x.tz === 'Australia/Perth', x);
  } else check('hq.html built a body', false);
  if (hqPick) {
    x = await onboardTz(hqPick);
    check('hq.html Lord Howe picked: the pick wins', x.status === 200 && x.tz === 'Australia/Lord_Howe', x);
  } else check('hq.html built a picked body', false);
  x = await onboardTz(base({ postcode: '5000' }));
  check('no timezone, postcode 5000: Australia/Adelaide', x.status === 200 && x.tz === 'Australia/Adelaide', x);
  x = await onboardTz(base({ postcode: '0800' }));
  check('no timezone, postcode 0800: Australia/Darwin', x.status === 200 && x.tz === 'Australia/Darwin', x);
  x = await onboardTz(base({ postcode: '2880' }));
  check('no timezone, postcode 2880 (Broken Hill): Australia/Broken_Hill', x.status === 200 && x.tz === 'Australia/Broken_Hill', x);
  x = await onboardTz(base({ postcode: '4000' }));
  check('no timezone, postcode 4000: Australia/Brisbane', x.status === 200 && x.tz === 'Australia/Brisbane', x);
  x = await onboardTz(base({ timezone: '' }));
  check('timezone "" (an old page): the postcode decides, Australia/Perth', x.status === 200 && x.tz === 'Australia/Perth', x);
  x = await onboardTz(base({ timezone: '   ' }));
  check('timezone of spaces: the postcode decides', x.status === 200 && x.tz === 'Australia/Perth', x);
  x = await onboardTz(base({ timezone: null }));
  check('timezone null: the postcode decides', x.status === 200 && x.tz === 'Australia/Perth', x);
  x = await onboardTz(base({ timezone: 'Australia/Brisbane' }));
  check('Brisbane picked for a Perth postcode: the pick wins (HQ meant it)', x.status === 200 && x.tz === 'Australia/Brisbane', x);
  x = await onboardTz(base({ timezone: 'Pacific/Auckland' }));
  check('a real zone outside Australia is accepted as picked', x.status === 200 && x.tz === 'Pacific/Auckland', x);
  var BAD = ['Perth', 'Australia/Pearth', 'AWST', '+08:00', 'Australia/Perth; drop', '../etc/passwd', 'x'.repeat(200)];
  for (var i = 0; i < BAD.length; i++) {
    x = await onboardTz(base({ timezone: BAD[i] }));
    check('unknown zone ' + JSON.stringify(BAD[i].slice(0, 30)) + ': 400, nothing created', x.status === 400 && x.rows === 0 && /Nothing was created/.test(x.body && x.body.error || ''), x);
  }
  x = await onboardTz(base({ timezone: 123 }));
  check('a number for a timezone: 400, nothing created', x.status === 400 && x.rows === 0, x);
  check('vpaIsTimeZone: Australia/Perth yes, Australia/Lord_Howe yes, "UTC+8" no, "" no', vpaIsTimeZone('Australia/Perth') && vpaIsTimeZone('Australia/Lord_Howe') && !vpaIsTimeZone('UTC+8') && !vpaIsTimeZone(''));

  print('\n4. N6: the SA/NT pub note names every game in brand order');
  var noteAt = onbSrc.indexOf('Number bingo will be hidden for this venue');
  var note = noteAt < 0 ? '' : onbSrc.slice(noteAt, onbSrc.indexOf('";', noteAt));
  check('onboard.html: "Trivia, musical bingo, raffles and members draws are all there."', note.indexOf('Trivia, musical bingo, raffles and members draws are all there.') !== -1, note);

  finished = true;
})().catch(function (e) { print('  FAIL threw: ' + e + '\n' + (e && e.stack)); fails++; finished = true; });
drainMicrotasks();
if (!finished) { print('  FAIL the async part never finished'); fails++; }
print('\n' + (fails ? fails + ' FAILED of ' + ran : 'ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error(fails + ' failed');
