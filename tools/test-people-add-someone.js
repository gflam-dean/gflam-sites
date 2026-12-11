/* + ADD SOMEONE ON THE PEOPLE TAB (Dean, 8 Dec 2026, Deepwater Hotel, one venue).

   "make it say add someone... when it asks which venues it also goes which role... if they've only got one
   [venue] why are we asking them which venues". At a one-venue pub the People tab showed + Add a host only:
   the managers section hid itself at one venue ("managers are a group feature"), and every person's row had
   an Edit venues button with nothing else to pick.

   RUNS, from the real venueplay/app/billing.html (functions lifted out of the page, never copied):
     1. the page: ONE add button, "+ Add someone", and none of the three old ones; no one-venue hide left
     2. vpAddSomeoneForm / vpAddVenueIds / vpEditVenuesShown (the VP-HOSTS-HELPERS block)
     3. paintAddForm on the page's own form: one venue asks no venue question and says "At Deepwater Hotel.";
        two venues ask it; Manager shows the four tick-boxes, Host does not; no Manager choice for a login
        whose managers list did not load (a manager adding hosts); Marketing login only when its list loaded
     4. renderHosts and renderManagers: no Edit venues at one venue, Edit venues at two
     5. addManager / addHost post the same routes as before: a manager at one venue goes to the one venue with
        the ticks chosen; a host's body is unchanged; two venues with nothing ticked is refused on the page
     6. the REAL billing Worker (tools/rig-billing-worker.js): /account/manager-add at a ONE-venue account adds
        the manager with exactly the chosen permissions; still owner only; /account/host-add unchanged
     7. the words: "venueplay" lowercase, no em or en dash in what was added

   Run from the repo root:  jsc tools/test-people-add-someone.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400))); } }
function section(t) { print(''); print(t); }
function settle() { for (var i = 0; i < 20; i++) drainMicrotasks(); }

var page = readFile('venueplay/app/billing.html');
function lift(src, name) {
  var at = src.indexOf('function ' + name + '(');
  if (at < 0) throw new Error('cannot find ' + name + ': a test that cannot find its subject cannot fail');
  var dd = 0, k = src.indexOf('{', at);
  do { if (src[k] === '{') dd++; else if (src[k] === '}') dd--; k++; } while (dd > 0 && k < src.length);
  return src.slice(at, k);
}
var helpers = page.split('// VP-HOSTS-HELPERS-START')[1].split('// VP-HOSTS-HELPERS-END')[0];
var H = (new Function(helpers + '\nreturn { form: vpAddSomeoneForm, ids: vpAddVenueIds, edv: vpEditVenuesShown, host: vpHostAddPayload, mgr: vpMgrAddPayload, perm: vpPermSummary };'))();

var ONE = [{ id: 'vD', name: 'Deepwater Hotel' }];
var TWO = [{ id: 'vA', name: 'The Royal Hotel' }, { id: 'vB', name: 'The Anchor Hotel' }];

(async function () {
  /* ============================== 1. the page ============================== */
  section('1. the People tab has one add button, + Add someone');
  var tp = page.slice(page.indexOf('<div class="tabpanel" id="tp-people">'), page.indexOf('</div><!-- /tp-people -->'));
  var tpNoComments = tp.replace(/<!--[\s\S]*?-->/g, '');
  var addBtns = tpNoComments.match(/<button class="addbtn"[^>]*>[^<]*<\/button>/g) || [];
  check('exactly one add button on the People tab, and it says + Add someone', addBtns.length === 1 && />\+ Add someone<\/button>$/.test(addBtns[0]), addBtns);
  check('none of the three old buttons is left (+ Add a host, + Add a manager, + Add a marketing login)',
    !/\+ Add a host|\+ Add a manager|\+ Add a marketing login/.test(tpNoComments) && !/hostToggle|mgrToggle|mktToggle/.test(page), '');
  /* review 8 Dec MUST 1: the form first reused the Billing tab's "+ Add another venue" ids (addToggle, addForm, add-name,
     add-go), so $() found the venue form and neither form worked. Every id on the WHOLE page must be unique. */
  var pageNoComments = page.replace(/<!--[\s\S]*?-->/g, '');
  var idSeen = {}, dupIds = [];
  (pageNoComments.match(/\sid="[^"]+"/g) || []).forEach(function (m) { var id = m.slice(5, -1); if (idSeen[id] && dupIds.indexOf(id) < 0) dupIds.push(id); idSeen[id] = 1; });
  check('every id on billing.html is used once (the People form never shares the venue form\'s ids)', dupIds.length === 0, dupIds);
  var pplCode = lift(page, 'paintAddForm') + lift(page, 'addHost') + lift(page, 'addManager') + lift(page, 'addMarketer');
  check('the People form\'s code reads only its own ids, never the venue form\'s (addToggle, addForm, add-name, add-go)',
    !/\$\("(addToggle|addForm|add-name|add-mobile|add-go)"\)/.test(pplCode) &&
    /\$\("pplToggle"\)\.addEventListener\("click"/.test(page) && /\$\("ppl-go"\)\.addEventListener\("click"/.test(page) &&
    /\$\("addToggle"\)/.test(page.slice(0, page.indexOf('function addMarketer('))), '');
  check('the form asks name, then mobile, then the role, then the venues, in that order',
    tp.indexOf('id="ppl-name"') > 0 && tp.indexOf('id="ppl-name"') < tp.indexOf('id="ppl-mobile"') &&
    tp.indexOf('id="ppl-mobile"') < tp.indexOf('id="ppl-q-role"') && tp.indexOf('id="ppl-q-role"') < tp.indexOf('id="ppl-q-venues"'));
  check('each role keeps its one plain line', /<b>Host<\/b>\. Run the games on the night\./.test(tp) &&
    /<b>Manager<\/b>\. Run and set up the venues you give them\. Never billing\./.test(tp) &&
    /<b>Marketing login<\/b>\. Your numbers, signs and TV slides, at venueplay\.com\.au\/app\/marketing\./.test(tp));
  check('the four manager tick-boxes sit under the Manager choice, hidden until it is picked',
    /<div class="qgroup" id="ppl-do-manager" hidden>[\s\S]*?value="advertising" checked[\s\S]*?value="draws_raffles" checked[\s\S]*?value="players_optin">[\s\S]*?value="add_hosts" checked/.test(tp));
  check('the one-venue hide is gone ("managers are a group feature")', !/mgrVenues\.length <= 1/.test(page) && !/managers are a group feature"?\s*\)?\s*;?\s*$/m.test(lift(page, 'loadManagers')), lift(page, 'loadManagers'));
  check('a hidden role or block really hides (.hostchk and .qgroup set display, so [hidden] needs its own rule)',
    /\.hostchk\[hidden\]\{display:none\}/.test(page) && /\.qgroup\[hidden\]\{display:none\}/.test(page));

  /* ============================== 2. the helpers ============================== */
  section('2. vpAddSomeoneForm, vpAddVenueIds, vpEditVenuesShown');
  var p = H.form({ venueCount: 1, managerOk: true, marketingOk: true, role: 'host' });
  check('one venue: no venue question', p.askVenues === false);
  check('two venues: the venue question is asked', H.form({ venueCount: 2, managerOk: true, marketingOk: false, role: 'host' }).askVenues === true);
  check('Host, Manager and Marketing login offered to an owner whose lists loaded', p.roles.join() === 'host,manager,marketing' && p.askRole === true, p.roles);
  p = H.form({ venueCount: 1, managerOk: true, marketingOk: false, role: 'manager' });
  check('Manager picked: the tick-boxes show, the button says Add manager, the route is /account/manager-add',
    p.showPerms === true && p.showMarketing === false && p.go === 'Add manager' && p.route === '/account/manager-add', p);
  p = H.form({ venueCount: 1, managerOk: true, marketingOk: false, role: 'host' });
  check('Host picked: no tick-boxes, Add host, /account/host-add', p.showPerms === false && p.go === 'Add host' && p.route === '/account/host-add', p);
  p = H.form({ venueCount: 3, managerOk: false, marketingOk: false, role: 'manager' });
  check('no Manager offered (a manager adding hosts): Manager falls back to Host and the role is not asked',
    p.role === 'host' && p.roles.join() === 'host' && p.askRole === false && p.route === '/account/host-add', p);
  p = H.form({ venueCount: 2, managerOk: false, marketingOk: true, role: 'marketing' });
  check('Marketing login: its own route and words', p.route === '/account/marketing-add' && p.go === 'Add marketing login' && p.showMarketing === true && p.venuesHead === 'Which venues?', p);
  check('one venue: nothing ticked still sends the one venue', JSON.stringify(H.ids([], ONE)) === '["vD"]');
  check('two venues: what was ticked, and nothing ticked stays nothing', JSON.stringify(H.ids(['vB'], TWO)) === '["vB"]' && H.ids([], TWO).length === 0);
  check('Edit venues only with two or more venues', H.edv(1) === false && H.edv(0) === false && H.edv(2) === true);

  /* ============================== 3. paintAddForm on the page's own form ============================== */
  section('3. paintAddForm, on the form as the page writes it');
  function tagOf(id) { var m = new RegExp('<[a-z]+ [^>]*id="' + id + '"[^>]*>').exec(tp); if (!m) throw new Error('no #' + id + ' in the People tab'); return m[0]; }
  function formWorld(venues, mgrOk, mktOk) {
    var els = {};
    ['pplForm', 'ppl-roles', 'ppl-q-role', 'ppl-role-host', 'ppl-role-manager', 'ppl-role-marketing', 'ppl-do-host', 'ppl-do-manager', 'ppl-do-marketing',
     'ppl-q-venues', 'ppl-venues-head', 'ppl-v-host', 'ppl-v-manager', 'ppl-v-marketing', 'ppl-at', 'ppl-go'].forEach(function (id) {
      var t = tagOf(id);
      els[id] = { id: id, hidden: /\shidden[\s>]/.test(t), textContent: '', disabled: false, value: '' };
    });
    var radios = [];
    (tp.match(/<input type="radio" name="ppl-role" value="[a-z]+"( checked)?>/g) || []).forEach(function (r) {
      radios.push({ value: /value="([a-z]+)"/.exec(r)[1], checked: / checked>/.test(r) });
    });
    var doc = { querySelector: function (sel) {
      if (sel === 'input[name="ppl-role"]:checked') return radios.filter(function (r) { return r.checked; })[0] || null;
      throw new Error('unexpected selector ' + sel);
    }, querySelectorAll: function (sel) {
      if (sel === 'input[name="ppl-role"]') return radios;
      throw new Error('unexpected selector ' + sel);
    } };
    var paint = (new Function('document', '$', 'vpMarkTicked', 'S',
      'var acctVenues = S.venues, mgrAvail = S.mgr, mktAvail = S.mkt;\n' + helpers + '\n' + lift(page, 'addRolePicked') + '\n' + lift(page, 'paintAddForm') + '\nreturn paintAddForm;'))(
      doc, function (id) { return els[id]; }, function () {}, { venues: venues, mgr: mgrOk, mkt: mktOk });
    function pick(v) { radios.forEach(function (r) { r.checked = r.value === v; }); paint(); }
    paint();
    return { els: els, radios: radios, pick: pick, paint: paint };
  }
  var w = formWorld(ONE, true, true);
  check('one venue (Deepwater Hotel): no venue question at all', w.els['ppl-q-venues'].hidden === true);
  check('one venue: one line says where, "At Deepwater Hotel."', w.els['ppl-at'].hidden === false && w.els['ppl-at'].textContent === 'At Deepwater Hotel.', w.els['ppl-at']);
  check('the owner at one venue is offered Host, Manager and Marketing login', !w.els['ppl-role-manager'].hidden && !w.els['ppl-role-marketing'].hidden && !w.els['ppl-q-role'].hidden);
  check('Host is picked to start: the host line shows, the tick-boxes do not, the button says Add host',
    !w.els['ppl-do-host'].hidden && w.els['ppl-do-manager'].hidden && w.els['ppl-do-marketing'].hidden && w.els['ppl-go'].textContent === 'Add host');
  w.pick('manager');
  check('picking Manager shows the four tick-boxes and hides the host line; the button says Add manager',
    !w.els['ppl-do-manager'].hidden && w.els['ppl-do-host'].hidden && w.els['ppl-go'].textContent === 'Add manager');
  check('...and still no venue question at one venue', w.els['ppl-q-venues'].hidden === true);
  w.pick('marketing');
  check('picking Marketing login shows its email and player-details box', !w.els['ppl-do-marketing'].hidden && w.els['ppl-do-manager'].hidden && w.els['ppl-go'].textContent === 'Add marketing login');
  w = formWorld(TWO, true, false);
  check('two venues: the venue question is asked, with the host\'s picker, and no "At" line',
    w.els['ppl-q-venues'].hidden === false && w.els['ppl-v-host'].hidden === false && w.els['ppl-v-manager'].hidden === true && w.els['ppl-at'].hidden === true &&
    w.els['ppl-venues-head'].textContent === 'Which venues can they run?');
  w.pick('manager');
  check('two venues, Manager: the manager\'s venue picker and its heading', w.els['ppl-v-manager'].hidden === false && w.els['ppl-v-host'].hidden === true &&
    w.els['ppl-venues-head'].textContent === 'Which venues do they manage?' && !w.els['ppl-do-manager'].hidden);
  check('no marketing list (older Worker or not offered): no Marketing login choice', w.els['ppl-role-marketing'].hidden === true);
  w = formWorld(TWO, false, false);
  check('a manager allowed to add hosts (no managers list): Host only, the role question is not asked',
    w.els['ppl-role-manager'].hidden === true && w.els['ppl-q-role'].hidden === true && !w.els['ppl-do-host'].hidden && w.els['ppl-go'].textContent === 'Add host');

  /* loadManagers, run: one venue shows the managers section and offers Manager; a refusal offers Host only. */
  function runLoadManagers(answer) {
    var sec = { style: { display: 'none' } }, seen = { paints: 0 };
    var lm = (new Function('$', 'api', 'renderManagers', 'buildMgrVenuePicker', 'paintAddForm', 'seen',
      'var mgrVenues = [], mgrAvail = false;\n' + lift(page, 'loadManagers') + '\nreturn function(){ return loadManagers().then(function(){ seen.avail = mgrAvail; }); };'))(
      function (id) { if (id !== 'managersSection') throw new Error('unexpected #' + id); return sec; },
      function () { return Promise.resolve(answer); }, function () {}, function () {}, function () { seen.paints++; }, seen);
    lm(); settle();
    return { display: sec.style.display, avail: seen.avail, paints: seen.paints };
  }
  var lmOne = runLoadManagers({ managers: [], venues: ONE });
  check('loadManagers at ONE venue: the managers section shows and Manager is offered', lmOne.display === '' && lmOne.avail === true && lmOne.paints >= 1, lmOne);
  var lmNo = runLoadManagers({ error: 'Only the account owner can do that.' });
  check('loadManagers refused (not the owner): no section, no Manager choice', lmNo.display === 'none' && lmNo.avail === false && lmNo.paints >= 1, lmNo);

  /* ============================== 4. the rows ============================== */
  section('4. Edit venues on a person\'s row only with two or more venues');
  function FakeEl(tag) { this.tag = tag; this.html = ''; this.kids = []; this.style = {}; this.textContent = ''; this.className = ''; }
  Object.defineProperty(FakeEl.prototype, 'innerHTML', { get: function () { return this.html; }, set: function (v) { this.html = String(v); this.kids = []; } });
  FakeEl.prototype.appendChild = function (c) { this.kids.push(c); return c; };
  FakeEl.prototype.addEventListener = function () {};
  FakeEl.prototype.querySelectorAll = function () { return []; };
  FakeEl.prototype.querySelector = function (sel) {
    var cls = /^\.([a-z]+)/.exec(sel); if (cls && !new RegExp('class="[^"]*\\b' + cls[1] + '\\b').test(this.html)) return null;
    return new FakeEl('stub');
  };
  var fdoc = { createElement: function (t) { return new FakeEl(t); } };
  function rowsHtml(box) { return box.kids.map(function (k) { return k.html; }).join('\n'); }
  var hostsBox = new FakeEl('div');
  var rHosts = (new Function('document', '$', 'esc', 'peopleVenue', 'venueEditor', 'hostMobileEditor', 'hostedEditor', 'hostedOnHere', 'vpAsk', 'api', 'showMsg', 'loadHosts', 'vpEditVenuesShown',
    'var hostsIsOwner = true, hostsCanManage = true, hostedReady = false, hostedSavedFor = "", hostedSavedLine = "";\n' + lift(page, 'renderHosts') + '\nreturn renderHosts;'))(
    fdoc, function () { return hostsBox; }, function (s) { return String(s); }, function () { return null; },
    function () { return new FakeEl('ed'); }, function () { return new FakeEl('em'); }, function () { return new FakeEl('hb'); }, function () { return ''; },
    function () { return Promise.resolve(false); }, function () {}, function () {}, function () {}, H.edv);
  var sam = { auth_user_id: 'h1', label: 'Sam', role: 'host', venue_ids: ['vD'] };
  rHosts([sam], ONE);
  check('one venue: a host\'s row has Edit mobile and Remove, and no Edit venues', /Edit mobile/.test(rowsHtml(hostsBox)) && /class="rm"/.test(rowsHtml(hostsBox)) && !/Edit venues/.test(rowsHtml(hostsBox)), rowsHtml(hostsBox));
  rHosts([{ auth_user_id: 'h1', label: 'Sam', role: 'host', venue_ids: ['vA'] }], TWO);
  check('two venues: the host\'s row has Edit venues again', /Edit venues/.test(rowsHtml(hostsBox)), rowsHtml(hostsBox));
  /* 11 Dec 2026 (row 802, review of 328beb21e SHOULD): the People empty state names the real button. Nothing pinned it, so
     a revert to "Add a host below" (a button gone since 8 Dec) stayed green. renderHosts runs here with a venue picked. */
  var emptyBox = new FakeEl('div');
  var rHostsAt = (new Function('document', '$', 'esc', 'peopleVenue', 'venueEditor', 'hostMobileEditor', 'hostedEditor', 'hostedOnHere', 'vpAsk', 'api', 'showMsg', 'loadHosts', 'vpEditVenuesShown',
    'var hostsIsOwner = true, hostsCanManage = true, hostedReady = false, hostedSavedFor = "", hostedSavedLine = "";\n' + lift(page, 'renderHosts') + '\nreturn renderHosts;'))(
    fdoc, function (id) { return id === 'hosts' ? emptyBox : null; }, function (s) { return String(s); }, function (vs) { return vs[0]; },
    function () { return new FakeEl('ed'); }, function () { return new FakeEl('em'); }, function () { return new FakeEl('hb'); }, function () { return ''; },
    function () { return Promise.resolve(false); }, function () {}, function () {}, function () {}, H.edv);
  rHostsAt([], ONE);
  check('nobody added yet at Deepwater Hotel: the People tab says "Just you so far at Deepwater Hotel. Choose + Add someone below and they can run games there."',
    emptyBox.html === '<p class="note" style="margin:0 0 6px">Just you so far at Deepwater Hotel. Choose + Add someone below and they can run games there.</p>', emptyBox.html);
  var mgrBox = new FakeEl('div');
  var rMgrs = (new Function('document', '$', 'esc', 'venueEditor', 'vpAsk', 'api', 'showMsg', 'loadManagers', 'vpEditVenuesShown', 'vpPermSummary', 'vpMarkTicked',
    lift(page, 'renderManagers') + '\nreturn renderManagers;'))(
    fdoc, function () { return mgrBox; }, function (s) { return String(s); }, function () { return new FakeEl('ed'); },
    function () { return Promise.resolve(false); }, function () {}, function () {}, function () {}, H.edv, H.perm, function () {});
  var kim = { auth_user_id: 'm1', label: 'Kim', venue_ids: ['vD'], permissions: { advertising: true, draws_raffles: true, players_optin: false, add_hosts: true } };
  rMgrs([kim], ONE);
  check('one venue: a manager\'s row has Remove and no Edit venues', /data-rmmgr="m1"/.test(rowsHtml(mgrBox)) && !/Edit venues/.test(rowsHtml(mgrBox)), rowsHtml(mgrBox));
  rMgrs([{ auth_user_id: 'm1', label: 'Kim', venue_ids: ['vA'], permissions: kim.permissions }], TWO);
  check('two venues: the manager\'s row has Edit venues again', /Edit venues/.test(rowsHtml(mgrBox)), rowsHtml(mgrBox));

  /* ============================== 5. what the page posts ============================== */
  section('5. addManager and addHost post the same routes as before');
  function submitWorld(venues, fields, ticked) {
    var POSTS = [], SAID = [];
    var els = {};
    ['ppl-name', 'ppl-mobile', 'ppl-go', 'pplForm', 'host-all'].forEach(function (id) { els[id] = { value: fields[id] || '', disabled: false, textContent: '', checked: false, classList: { remove: function () {} } }; });
    els['mgr-venues'] = { querySelectorAll: function () { return (ticked.mgr || []).map(function (v) { return { value: v }; }); } };
    els['host-venues'] = { querySelectorAll: function () { return (ticked.host || []).map(function (v) { return { value: v }; }); } };
    els['mgr-perms'] = { querySelectorAll: function () { return (ticked.perms || []).map(function (v) { return { value: v }; }); } };
    var fns = (new Function('$', 'api', 'showMsg', 'loadManagers', 'loadHosts', 'S',
      'var mgrVenues = S.venues, acctVenues = S.venues, hostVenueCount = S.venues.length;\n' + helpers + '\n' + lift(page, 'addManager') + '\n' + lift(page, 'addHost') +
      '\nreturn { addManager: addManager, addHost: addHost };'))(
      function (id) { return els[id]; }, function (path, body) { POSTS.push([path, body]); return Promise.resolve({ ok: true }); },
      function (m, good) { SAID.push([m, !!good]); }, function () {}, function () {}, { venues: venues });
    return { fns: fns, POSTS: POSTS, SAID: SAID };
  }
  var s = submitWorld(ONE, { 'ppl-name': 'Kim Lee', 'ppl-mobile': '0412 345 678' }, { mgr: [], perms: ['draws_raffles', 'add_hosts'] });
  s.fns.addManager(); settle();
  check('a manager at one venue: one post to /account/manager-add, the one venue, the ticks chosen and nothing else',
    s.POSTS.length === 1 && s.POSTS[0][0] === '/account/manager-add' && JSON.stringify(s.POSTS[0][1].venue_ids) === '["vD"]' &&
    JSON.stringify(s.POSTS[0][1].permissions) === JSON.stringify({ advertising: false, draws_raffles: true, players_optin: false, add_hosts: true }) &&
    s.POSTS[0][1].label === 'Kim Lee', s.POSTS);
  check('...and says the manager was added', s.SAID.length === 1 && s.SAID[0][1] === true && /^Manager added\./.test(s.SAID[0][0]), s.SAID);
  s = submitWorld(TWO, { 'ppl-name': 'Kim Lee', 'ppl-mobile': '0412 345 678' }, { mgr: [], perms: ['advertising'] });
  s.fns.addManager(); settle();
  check('two venues with no venue ticked: refused on the page, nothing posted', s.POSTS.length === 0 && s.SAID.length === 1 && /Tick at least one venue/.test(s.SAID[0][0]), s.SAID);
  s = submitWorld(ONE, { 'ppl-name': 'Sam Smith', 'ppl-mobile': '0412 345 678' }, { host: ['vD'] });
  s.fns.addHost(); settle();
  check('a host at one venue: the same body as before (all_venues, label, mobile, venue_ids) to /account/host-add',
    s.POSTS.length === 1 && s.POSTS[0][0] === '/account/host-add' && Object.keys(s.POSTS[0][1]).sort().join() === 'all_venues,label,mobile,venue_ids' &&
    JSON.stringify(s.POSTS[0][1].venue_ids) === '["vD"]' && s.POSTS[0][1].all_venues === false && s.POSTS[0][1].label === 'Sam Smith' && /^Host added\./.test(s.SAID[0][0]), s.POSTS);
  s = submitWorld(TWO, { 'ppl-name': 'Sam Smith', 'ppl-mobile': '0412 345 678' }, { host: ['vB'] });
  s.fns.addHost(); settle();
  check('a host at two venues: the venue ticked', s.POSTS.length === 1 && JSON.stringify(s.POSTS[0][1].venue_ids) === '["vB"]', s.POSTS);

  /* ============================== 6. the real billing Worker ============================== */
  section('6. the REAL billing Worker: a manager at a ONE-venue account');
  vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
  var SMS = [];
  vpaSendStaffWelcomeSms = async function (env, mobile) { SMS.push(mobile); return true; };
  var rigFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var pg = /\/auth\/v1\/admin\/users\?per_page=(\d+)&page=(\d+)/.exec(String(url));
    if (pg) { var per = +pg[1], pgn = +pg[2]; return Promise.resolve(resp(200, { users: tbl('auth').slice((pgn - 1) * per, pgn * per) })); }
    return rigFetch(url, opts);
  };
  function U(n) { return '68000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
  var VD = '68000000-0000-4000-8000-00000000000f', OWNER = U(1), MGRX = U(2);
  function rq(who, body) {
    var h = { authorization: who ? 'Bearer ' + who : '', 'x-vp-venue': '' };
    return { url: 'https://api.venueplay.com.au/x', method: 'POST', headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
             json: function () { return Promise.resolve(body || {}); }, text: function () { return Promise.resolve(JSON.stringify(body || {})); } };
  }
  DB = {}; FAIL = {}; SMS = [];
  DB.venueplay_founding = [{ id: 'FD', plan: 'monthly', contact_email: 'gm@deepwater.example', status: 'card_on_file' }];
  DB.vp_venues = [{ id: VD, name: 'Deepwater Hotel', founding_id: 'FD', status: 'active', slug: 'deepwater', created_at: '2026-01-01T00:00:00Z' }];
  DB.vp_platform_admins = [];
  DB.vp_venue_staff = [{ id: 'd1', auth_user_id: OWNER, venue_id: VD, role: 'manager', permissions: null, is_account_owner: true },
                       { id: 'd2', auth_user_id: MGRX, venue_id: VD, role: 'manager', permissions: { add_hosts: true, advertising: true }, is_account_owner: false }];
  DB.auth = [{ id: OWNER, phone: '61400000001' }, { id: MGRX, phone: '61400000002' }];
  var built = H.mgr({ name: 'Kim Lee', mobile: '0412 345 678', venueIds: H.ids([], [{ id: VD, name: 'Deepwater Hotel' }]), permKeys: ['draws_raffles', 'add_hosts'] });
  var r = await vpbAddManager(rq(OWNER, built.payload), ENV, J);
  var kimRow = tbl('vp_venue_staff').filter(function (x) { return x.display_name === 'Kim Lee'; })[0];
  check('the owner adds a manager at the one venue: 200, and the Worker does not ask for a group', r.status === 200 && r.body.ok === true && JSON.stringify(r.body.venue_ids) === JSON.stringify([VD]), r);
  check('the manager has exactly the ticks chosen (draws and raffles, add hosts; no advertising, no player data)',
    kimRow && kimRow.role === 'manager' && kimRow.venue_id === VD &&
    JSON.stringify(kimRow.permissions) === JSON.stringify({ advertising: false, draws_raffles: true, players_optin: false, add_hosts: true }), kimRow);
  check('one welcome text', SMS.length === 1, SMS);
  var lst = await vpbListManagers(rq(OWNER, {}), ENV, J);
  check('the owner\'s managers list at one venue answers (so the page offers Manager) and lists Kim',
    lst.status === 200 && lst.body.venues.length === 1 && lst.body.managers.some(function (m) { return m.label === 'Kim Lee'; }), lst);
  r = await vpbAddManager(rq(MGRX, { label: 'Pat', mobile: '0412 000 111', venue_ids: [VD], permissions: {} }), ENV, J);
  check('a manager allowed to add hosts still cannot add a manager (owner only, unchanged)', r.status === 403, r);
  lst = await vpbListManagers(rq(MGRX, {}), ENV, J);
  check('...and their managers list is refused, so the page offers them Host only', lst.status === 403 || !!(lst.body && lst.body.error), lst);
  var hb = H.host({ name: 'Sam Smith', mobile: '0412 999 888', venueIds: H.ids([], [{ id: VD }]), totalVenues: 1 });
  r = await vpbAddHost(rq(MGRX, hb.payload), ENV, J);
  var samRow = tbl('vp_venue_staff').filter(function (x) { return x.venue_id === VD && x.role === 'host'; })[0];
  check('a host added at one venue by that manager: as before, a host row at the one venue', r.status === 200 && samRow && samRow.role === 'host', { r: r, row: samRow });

  /* ============================== 7. the words ============================== */
  section('7. the words');
  var added = tp + lift(page, 'paintAddForm') + lift(page, 'vpAddSomeoneForm');
  check('"venueplay" is lowercase in the new form and its code', !/VenuePlay|Venueplay|VENUEPLAY/.test(added));
  check('no em or en dash in the People tab or the new code', !/[—–]/.test(added));
  finished = true;
})().catch(function (e) { fails++; print('  FAIL threw: ' + (e && e.stack || e)); });
settle();
if (!finished) { fails++; print('  FAIL the run did not finish'); }
print('');
print(fails ? (fails + ' of ' + ran + ' CHECKS FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error(fails + ' failed');
