/* THE HOST'S FIRST-RUN SET-UP, RUN AND NOT WORD-SEARCHED (Dean, 16 Dec 2026: "set up wizard for hosts?";
   builds/host-wizard-on-r9-16dec.md). venueplay/app/vp-hostwiz.js is run for real in a small fake page, against a fake
   host-plan Worker that answers the routes the host page already uses, then the REAL host page script
   (venueplay/app/host-plan.html) is run with it, and the REAL billing Worker's /host-plan/me is asked for the screen code.
     1. the Worker: /host-plan/me hands each venue its screen_code (the venue's join code), null when it has none
     2. who sees it: only an owner with no venue (active or setting up); never a team host, a paused plan, a plan with a
        venue or one taken off this month, nor once it is skipped or finished
     3. the steps: Hosted by name saved, then the lookup, a new pub or a found one, games and teams, the price from the
        Worker's rate (never a number of its own), the add, the TV (venueplay.com.au/tv and the code, never /tv?venue=),
        a sample round, the host screen and the paper answer sheets
     4. skip and resume: skip a step, skip it all, come back where they were; the browser keeps only the step
     5. never again once a venue exists
     6. the house rules on every word: lowercase venueplay, trivia before musical bingo, no em or en dash, no phone number,
        "Your first month is free" as /hosts says it
     7. the host page: loads it, shows it in place of the cards for a new owner, the page as before otherwise
   Run from the repo root:  jsc venueplay-backend/worker/host-wizard-16dec.test.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
async function settle() { for (var i = 0; i < 60; i++) await Promise.resolve(); }

var WIZ = readFile('venueplay/app/vp-hostwiz.js');
var PLAN = readFile('venueplay/app/host-plan.html');
var HOSTS = readFile('venueplay/hosts.html');
var API = readFile('venueplay-backend/worker/venueplay-api-FULL.js');

/* ---- a small fake page: nodes with children, attributes, text and the properties the module sets ---- */
function makeDoc() {
  function node(tag) {
    var n = { tag: tag, children: [], className: '', id: '', style: {}, attrs: {}, disabled: false, value: '', type: '', href: '', checked: false, parentNode: null, _t: '',
      appendChild: function (c) { this.children.push(c); c.parentNode = this; return c; },
      removeChild: function (c) { var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); },
      setAttribute: function (k, v) { this.attrs[k] = String(v); }, getAttribute: function (k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute: function (k) { delete this.attrs[k]; } };
    Object.defineProperty(n, 'textContent', { get: function () { return this._t + this.children.map(function (c) { return c.textContent; }).join(''); },
      set: function (v) { this._t = String(v == null ? '' : v); this.children = []; } });
    Object.defineProperty(n, 'lastChild', { get: function () { return this.children[this.children.length - 1] || null; } });
    if (tag === 'select') Object.defineProperty(n, 'value', { get: function () { return this._v !== undefined ? this._v : (this.children[0] ? this.children[0].value : ''); }, set: function (x) { this._v = x; } });
    return n;
  }
  return { node: node, createElement: function (t) { return node(t); }, createTextNode: function (t) { var n = node('#text'); n.textContent = t; return n; } };
}
function all(n, out) { out = out || []; out.push(n); (n.children || []).forEach(function (c) { all(c, out); }); return out; }
function byAttr(n, a) { return all(n).filter(function (x) { return x.attrs && a in x.attrs; }); }
function first(n, a) { return byAttr(n, a)[0] || null; }
function byText(n, tag, t) { return all(n).filter(function (x) { return x.tag === tag && x.textContent === t; })[0] || null; }
function inputs(n) { return all(n).filter(function (x) { return x.tag === 'input' && x.type !== 'checkbox'; }); }
function store(throws) {
  var m = {};
  if (throws) return { getItem: function () { throw new Error('blocked'); }, setItem: function () { throw new Error('blocked'); } };
  return { m: m, getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } };
}
/* A window with the module loaded. answer(path, body) -> the Worker's answer (an object). */
function boot(answer, opts) {
  opts = opts || {};
  var W = { document: makeDoc(), localStorage: opts.storage || store(opts.throws), posts: [] };
  (new Function('window', WIZ))(W);
  W.deps = { posts: W.posts, loads: 0, agains: 0, ids: 0 };
  W.deps.api = function (path, body) { W.posts.push({ path: path, body: JSON.parse(JSON.stringify(body || {})) }); return Promise.resolve(answer ? answer(path, body) : { ok: true }); };
  W.deps.load = function () { W.deps.loads++; };
  W.deps.again = function () { W.deps.agains++; };
  W.deps.newRequestId = function () { W.deps.ids++; return 'aaaaaaaa-0000-4000-8000-00000000000' + W.deps.ids; };
  W.deps.logoRow = function () { var d = W.document.createElement('div'); d.setAttribute('data-logo-row', ''); return d; };
  return W;
}
function me(status, extra) {
  return Object.assign({ ok: true, me: { role: 'owner', can_see_bills: true, can_remove_venues: true }, host: { trading_name: 'Rock Trivia', contact_name: 'Sam', status: status || 'active', plan_on: false },
    venues: [], left_on_bill: [], total_teams: 0, brand: null, bills: [] }, extra || {});
}
function venue(name, code) { return { link_id: '11111111-1111-4111-8111-111111111111', venue_id: 'v1', name: name, games: ['trivia'], nights: [], team_count: 10, pending_team_count: null, status: 'active', screen_code: code === undefined ? 'AB12CD' : code }; }
function saved(W) { var k = W.VPHostWiz._key('Rock Trivia'); var t = W.localStorage.m[k]; return t ? JSON.parse(t) : null; }
function step(card) { return card ? card.getAttribute('data-wiz-step') : null; }
async function tap(b) { var r = b.onclick(); await settle(); return r; }
function words(n) { return all(n).map(function (x) { return x._t; }).join(' '); }

/* The fake Worker: the lookup, the add and the new pub, at a rate it chooses (never the module's). */
function worker(o) {
  o = o || {};
  return function (path, b) {
    if (path === '/host-plan/brand-save') return b.name ? { ok: true, brand: { name: b.name } } : { error: 'Put in the name to show on the TV.', _status: 400 };
    if (path === '/host-plan/venue-find') {
      if (o.find === 'held') return { ok: true, found: true, name: 'The Royal Arms', can: 'held', rate_cents: o.rate, words: '' };
      if (o.find === 'own') return { ok: true, found: true, name: 'Club Paying', can: 'own', rate_cents: o.rate, words: 'Club Paying runs venueplay on its own account.' };
      if (o.find === 'taken') return { ok: true, found: true, name: 'Taken Inn', can: 'taken', rate_cents: o.rate, words: 'Taken Inn already has a host on venueplay.' };
      var a = { ok: true, found: false, words: 'We could not find that venue on venueplay. Check the name and suburb, or add it as a new pub below.' };
      if (o.rate !== undefined) a.rate_cents = o.rate;
      return a;
    }
    if (path === '/host-plan/venue-add') {
      if (b.games === undefined) return { ok: true, outcome: 'asked_owner', words: 'Club Paying runs venueplay on its own account, so it adds you as its host for free (Account > People).' };
      return { ok: true, outcome: 'held', words: 'Thanks. The Royal Arms needs a quick check by our team before it goes on your host plan.' };
    }
    if (path === '/host-plan/pub-new') {
      if (o.priceChanged && b.price_cents !== b.team_count * o.priceChanged) return { error: 'The price changed while you were looking. Check it and confirm again. Nothing was added.', price_cents: b.team_count * o.priceChanged, _status: 409 };
      return { ok: true, outcome: 'added', name: b.name, words: b.name + ' is on your host plan. Its TV address is venueplay.com.au/tv.' };
    }
    return { error: 'not found', _status: 404 };
  };
}

async function main() {
  section('1. THE WORKER: /host-plan/me hands each venue its screen code (the join code its TV already shows)');
  await workerPart();

  section('2. WHO SEES IT: an owner with no venue, active or setting up; nobody else');
  var W = boot(worker({ rate: 300 }));
  var c = W.VPHostWiz.render(me('active'), W.deps);
  check('an owner with no venue, Live: the set-up opens at step 1 of 5, "Your name on the TV"', c && c.id === 'hpWiz' && step(c) === '1' && /Step 1 of 5/.test(c.textContent) && /Your name on the TV/.test(c.textContent), c && c.textContent.slice(0, 200));
  W = boot(); c = W.VPHostWiz.render(me('pending'), W.deps);
  check('a host still being set up (pending) can add venues, so sees it too', c && step(c) === '1');
  W = boot(); c = W.VPHostWiz.render(me('paused'), W.deps);
  check('a paused plan (nothing can be changed): never', c === null);
  W = boot(); c = W.VPHostWiz.render(me('active', { me: { role: 'team', can_see_bills: false } }), W.deps);
  check('a team host (the owner picks the venues): never', c === null);
  W = boot(); c = W.VPHostWiz.render(me('active', { venues: [venue('Deepwater Hotel')] }), W.deps);
  check('an owner WITH a venue: never, and this browser notes it is done', c === null && saved(W) && saved(W).done === true, saved(W));
  W = boot(); c = W.VPHostWiz.render(me('active', { left_on_bill: [{ name: 'Old Pub', ended_on: '2026-12-10' }] }), W.deps);
  check('an owner whose only venue was taken off this month (left on the bill): never', c === null);
  W = boot(); c = W.VPHostWiz.render({ error: 'not found', _status: 404 }, W.deps);
  check('the plan switched off (a 404): nothing', c === null);

  section('3. STEP 1: the Hosted by name, saved through the page\'s own route, a logo row, and a skip');
  W = boot(worker({ rate: 300 }));
  var j = me('active');
  c = W.VPHostWiz.render(j, W.deps);
  var nameIn = inputs(c)[0];
  check('the name box is filled from sign-up (the business name), up to 32 characters, and the page\'s logo row is offered', nameIn && nameIn.value === 'Rock Trivia' && nameIn.maxLength === 32 && first(c, 'data-logo-row'), nameIn && nameIn.value);
  nameIn.value = '   ';
  await tap(first(c, 'data-wiz-go'));
  check('a blank name is refused on the page, nothing sent', W.posts.length === 0 && /Put in the name to show on the TV\./.test(c.textContent));
  nameIn.value = 'Rock Trivia Nights';
  await tap(first(c, 'data-wiz-go'));
  check('Save and next posts /host-plan/brand-save with the name, then shows step 2', W.posts.length === 1 && W.posts[0].path === '/host-plan/brand-save' && W.posts[0].body.name === 'Rock Trivia Nights' && step(c) === '2', W.posts);
  check('the browser keeps only the step (never the name typed)', JSON.stringify(saved(W)) === '{"step":2,"skipped":false,"done":false}' && !/Rock Trivia Nights/.test(JSON.stringify(W.localStorage.m)), W.localStorage.m);
  var W1 = boot(function () { return { error: 'The host plan is not switched on yet, or we could not read it just now. Nothing was changed.' }; });
  var c1 = W1.VPHostWiz.render(me('active'), W1.deps);
  await tap(first(c1, 'data-wiz-go'));
  check('a refused save says the Worker\'s words and stays on step 1', step(c1) === '1' && /could not read it just now/.test(c1.textContent));
  var W2 = boot(worker({ rate: 300 })), c2 = W2.VPHostWiz.render(me('active'), W2.deps);
  await tap(byText(c2, 'button', 'Skip this step'));
  check('Skip this step: on to step 2 with nothing sent', step(c2) === '2' && W2.posts.length === 0);

  section('4. STEPS 2 AND 3: a new pub, the games and teams, the price from the Worker\'s rate only');
  var I = inputs(c);
  I[0].value = 'Brand New Inn'; I[1].value = '4213';
  await tap(first(c, 'data-wiz-find'));
  check('Find it asks /host-plan/venue-find with the name and place', W.posts[1] && W.posts[1].path === '/host-plan/venue-find' && W.posts[1].body.venue === 'Brand New Inn' && W.posts[1].body.place === '4213', W.posts[1]);
  var np = first(c, 'data-wiz-newpub');
  check('not on venueplay: the new pub form, its name and postcode already in', np && inputs(np)[0].value === 'Brand New Inn' && inputs(np)[2].value === '4213', np && inputs(np).map(function (x) { return x.value; }));
  var pi = inputs(np); pi[1].value = 'Mudgeeraba'; pi[3].value = 'Pat Manager'; pi[4].value = 'pat@newinn.example';
  await tap(first(np, 'data-wiz-go'));
  check('Next: games and teams opens step 3 for Brand New Inn', step(c) === '3' && /Games and teams/.test(c.textContent) && /Brand New Inn/.test(c.textContent));
  check('the browser never keeps step 3 (a resume goes back to the lookup) and nothing about the pub', saved(W).step === 2 && !/Mudgeeraba|pat@|Pat Manager|Brand New Inn/.test(JSON.stringify(W.localStorage.m)), W.localStorage.m);
  var price = first(c, 'data-hp-price');
  check('the price is the Worker\'s rate (300 here, never a number of the page\'s own): "10 teams x $3.00 = $30.00 a month, billed a month ahead. Your first month is free, and nothing is charged now."',
    price && price.textContent === '10 teams x $3.00 = $30.00 a month, billed a month ahead. Your first month is free, and nothing is charged now.', price && price.textContent);
  await tap(byText(c, 'button', '+'));
  check('one team more: "11 teams x $3.00 = $33.00 a month..."', /^11 teams x \$3\.00 = \$33\.00 a month, billed a month ahead\./.test(price.textContent), price.textContent);
  var games = byAttr(c, 'data-wiz-game');
  check('the games: trivia first and ticked, then musical bingo', games.length === 2 && games[0].getAttribute('data-wiz-game') === 'trivia' && games[0].checked === true && games[1].getAttribute('data-wiz-game') === 'musical' && games[1].checked === false);
  games[1].checked = true; games[1].onchange();
  await tap(first(c, 'data-wiz-add'));
  var pn = W.posts[2];
  check('Add this pub posts /host-plan/pub-new: the pub\'s details, both games (trivia first), 11 teams, no nights, the price it showed (3300) and ONE request id',
    pn && pn.path === '/host-plan/pub-new' && pn.body.name === 'Brand New Inn' && pn.body.suburb === 'Mudgeeraba' && pn.body.postcode === '4213' && pn.body.kind === 'pub' && pn.body.contact_name === 'Pat Manager'
    && pn.body.contact_email === 'pat@newinn.example' && JSON.stringify(pn.body.games) === '["trivia","musical"]' && pn.body.team_count === 11 && pn.body.nights.length === 0
    && pn.body.price_cents === 3300 && pn.body.request_id === 'aaaaaaaa-0000-4000-8000-000000000001' && W.deps.ids === 1, pn);
  check('added: the page is asked to reload (the venue comes back on /host-plan/me), the browser notes step 4', W.deps.loads === 1 && saved(W).step === 4, [W.deps.loads, saved(W)]);

  var Wb = boot(function (path, b) { return path === '/host-plan/pub-new' ? { error: 'Type the suburb the pub is in (letters, spaces, hyphens).', field: 'suburb', _status: 400 } : worker({ rate: 250 })(path, b); });
  var cb = Wb.VPHostWiz.render(me('active'), Wb.deps);
  await tap(byText(cb, 'button', 'Skip this step'));
  inputs(cb)[0].value = 'Brand New Inn'; inputs(cb)[1].value = '4213';
  await tap(first(cb, 'data-wiz-find'));
  var bi = inputs(first(cb, 'data-wiz-newpub')); bi[1].value = '!!'; bi[3].value = 'Pat Manager'; bi[4].value = 'pat@newinn.example';
  await tap(first(first(cb, 'data-wiz-newpub'), 'data-wiz-go'));
  await tap(first(cb, 'data-wiz-add'));
  check('a pub detail the Worker refuses: its words on step 3', step(cb) === '3' && /Type the suburb the pub is in/.test(cb.textContent));
  await tap(byText(cb, 'button', 'Back'));
  var bi2 = first(cb, 'data-wiz-newpub') ? inputs(first(cb, 'data-wiz-newpub')) : [];
  check('Back: the same pub form as they typed it (contact and email kept), to fix the one detail', step(cb) === '2' && bi2.length === 5 && bi2[1].value === '!!' && bi2[3].value === 'Pat Manager' && bi2[4].value === 'pat@newinn.example', bi2.map(function (x) { return x.value; }));
  bi2[1].value = 'Mudgeeraba';
  await tap(first(first(cb, 'data-wiz-newpub'), 'data-wiz-go'));
  await tap(first(cb, 'data-wiz-add'));
  var bp = Wb.posts.filter(function (p) { return p.path === '/host-plan/pub-new'; });
  check('...and the fixed pub goes with the SAME request id (one pub, one id), the new suburb in it', bp.length === 2 && bp[1].body.suburb === 'Mudgeeraba' && bp[1].body.request_id === bp[0].body.request_id && Wb.deps.ids === 1, bp.map(function (p) { return [p.body.suburb, p.body.request_id]; }));
  await tap(byText(cb, 'button', 'Back'));
  inputs(cb)[0].value = 'Another Inn';
  await tap(first(cb, 'data-wiz-find'));
  await tap(first(first(cb, 'data-wiz-newpub'), 'data-wiz-go'));
  await tap(first(cb, 'data-wiz-add'));
  bp = Wb.posts.filter(function (p) { return p.path === '/host-plan/pub-new'; });
  check('a NEW lookup is a new pub form with a new request id (as the page: never a second pub on the first one\'s id)', bp.length === 3 && bp[2].body.name === 'Another Inn' && bp[2].body.request_id !== bp[0].body.request_id && Wb.deps.ids === 2, bp.map(function (p) { return [p.body.name, p.body.request_id]; }));

  section('5. STEPS 4 AND 5: the TV by its address and screen code, a sample round, the host screen, the paper sheets');
  var j4 = me('active', { venues: [venue('Brand New Inn', 'ab12cd')], total_teams: 11 });
  c = W.VPHostWiz.render(j4, W.deps);
  var tv = c && first(c, 'data-wiz-tv');
  check('the reload with the new venue goes ON to step 4 in this page view (its own add), with the Worker\'s words on top',
    c && step(c) === '4' && /Brand New Inn is on your host plan\./.test(c.textContent), c && c.textContent.slice(0, 300));
  check('"open venueplay.com.au/tv and type the screen code AB12CD" (the venue\'s own code, from /host-plan/me)',
    tv && tv.textContent === "On the venue TV's web browser, open venueplay.com.au/tv and type the screen code AB12CD. The TV then follows your host screen.", tv && tv.textContent);
  check('never a /tv?venue= link and never a link to the TV at all on the card', !/tv\?venue=/.test(words(c)) && !all(c).some(function (x) { return x.tag === 'a' && /\/tv/.test(x.href); }));
  await tap(first(c, 'data-wiz-go'));
  var tr = first(c, 'data-wiz-try'), hs = first(c, 'data-wiz-host'), pp = first(c, 'data-wiz-paper');
  check('step 5: "Try a sample round" opens the try-it demo (/app/try.html), "Open the host screen" opens /app/',
    step(c) === '5' && tr && tr.href === '/app/try.html' && tr.textContent === 'Try a sample round' && hs && hs.href === '/app/' && hs.textContent === 'Open the host screen', [tr && tr.href, hs && hs.href]);
  check('...and says where the paper answer sheets are (host screen, trivia, Print answer sheets, up to 10 teams a night)',
    pp && pp.textContent === 'Regulars without a phone? On the host screen, open trivia and tap Print answer sheets, for up to 10 teams a night.', pp && pp.textContent);
  var TRIVIA_HOST = readFile('venueplay/app/trivia/host.html');
  check('those are the host screen\'s own words: its button says "Print answer sheets" and its note "Up to 10 teams a night"',
    />Print answer sheets<\/button>/.test(TRIVIA_HOST) && /Up to 10 teams a night\./.test(TRIVIA_HOST));
  check('the demo is never billed and never uses the week (the game Worker: a demo session never stamps the weekly slot)',
    /if \(!demo\) await stampWeeklyFormat\(env, session, true\);/.test(readFile('venueplay-backend/worker/venueplay-game.js')) && /if \(isDemoSession\(session\)\) return null;/.test(readFile('venueplay-backend/worker/venueplay-game.js')));
  var agains = W.deps.agains;
  await tap(first(c, 'data-wiz-finish'));
  check('Finish: done in this browser, and the page shows itself again', saved(W).done === true && W.deps.agains === agains + 1, saved(W));
  check('...and the next render (a venue on the plan) shows nothing', W.VPHostWiz.render(j4, W.deps) === null);

  var Wn = boot(), cn = null;
  Wn.VPHostWiz.render(me('active'), Wn.deps);
  Wn.VPHostWiz._state.step = 4; Wn.VPHostWiz._state.added = { name: 'Brand New Inn' };
  cn = Wn.VPHostWiz.render(me('active', { venues: [venue('Brand New Inn', null)] }), Wn.deps);
  check('no screen code from the Worker (before its release): the TV step says where it is, "beside Screen code on your host screen"',
    cn && first(cn, 'data-wiz-tv').textContent === "On the venue TV's web browser, open venueplay.com.au/tv and type the venue's screen code. It is beside Screen code on your host screen.", cn && first(cn, 'data-wiz-tv').textContent);
  var Wo = boot(); Wo.VPHostWiz.render(me('active'), Wo.deps); Wo.VPHostWiz._state.step = 4; Wo.VPHostWiz._state.added = { name: 'X' };
  var co = Wo.VPHostWiz.render(me('active', { venues: [venue('X', '<b>1</b>')] }), Wo.deps);
  check('a screen code that is not plain letters and numbers is never printed', co && !/<b>/.test(co.textContent) && /beside Screen code/.test(co.textContent));

  section('6. A VENUE FOUND ON venueplay: held for our check, or one with its own account');
  var Wh = boot(worker({ find: 'held', rate: 250 })), jh = me('active'), ch = Wh.VPHostWiz.render(jh, Wh.deps);
  await tap(byText(ch, 'button', 'Skip this step'));
  inputs(ch)[0].value = 'Royal Arms'; inputs(ch)[1].value = 'Burleigh';
  await tap(first(ch, 'data-wiz-find'));
  await tap(first(first(ch, 'data-wiz-found'), 'data-wiz-go'));
  check('found and free to add: step 3 at the Worker\'s 250: "10 teams x $2.50 = $25.00 a month..."', step(ch) === '3' && /^10 teams x \$2\.50 = \$25\.00 a month, billed a month ahead\. Your first month is free/.test(first(ch, 'data-hp-price').textContent), first(ch, 'data-hp-price') && first(ch, 'data-hp-price').textContent);
  await tap(first(ch, 'data-wiz-add'));
  var va = Wh.posts.filter(function (p) { return p.path === '/host-plan/venue-add'; })[0];
  check('"Add The Royal Arms" posts /host-plan/venue-add: what was looked up, trivia, 10 teams, the price 2500', va && va.body.venue === 'Royal Arms' && va.body.place === 'Burleigh' && JSON.stringify(va.body.games) === '["trivia"]' && va.body.team_count === 10 && va.body.price_cents === 2500, va);
  check('held for our check: no reload, on to step 4 with the Worker\'s words, and the TV step says "Once The Royal Arms is on your plan"',
    Wh.deps.loads === 0 && step(ch) === '4' && /needs a quick check/.test(ch.textContent) && /^Once The Royal Arms is on your plan: on its TV's web browser, open venueplay\.com\.au\/tv/.test(first(ch, 'data-wiz-tv').textContent), ch.textContent.slice(0, 400));
  var Wa = boot(worker({ find: 'own', rate: 250 })), ca = Wa.VPHostWiz.render(me('active'), Wa.deps);
  await tap(byText(ca, 'button', 'Skip this step'));
  inputs(ca)[0].value = 'Club Paying';
  await tap(first(ca, 'data-wiz-find'));
  await tap(first(ca, 'data-wiz-ask'));
  var ask = Wa.posts.filter(function (p) { return p.path === '/host-plan/venue-add'; })[0];
  check('a venue with its own account: "Ask Club Paying to add me" sends the lookup only (no games, teams or price: nothing billed)', ask && ask.body.games === undefined && ask.body.price_cents === undefined && ask.body.venue === 'Club Paying', ask);
  check('...then step 4 says "Once Club Paying adds you as its host"', step(ca) === '4' && /^Once Club Paying adds you as its host/.test(first(ca, 'data-wiz-tv').textContent), first(ca, 'data-wiz-tv') && first(ca, 'data-wiz-tv').textContent);
  await tap(first(ch, 'data-wiz-go'));
  check('held, no venue on the plan yet: step 5 offers no demo and no host screen (both need a venue), says it comes once the venue is on, and still says where the paper sheets are',
    step(ch) === '5' && !first(ch, 'data-wiz-try') && !first(ch, 'data-wiz-host') && all(ch).some(function (x) { return x.tag === 'p' && /^Once your first venue is on your plan, you can play a 5 question sample round/.test(x._t); }) && first(ch, 'data-wiz-paper'), ch.textContent.slice(0, 500));
  var Wk = boot(worker({ rate: 250 })), ck = Wk.VPHostWiz.render(me('active'), Wk.deps);
  await tap(byText(ck, 'button', 'Skip this step'));
  await tap(byText(ck, 'button', 'Skip this step'));
  check('venue step skipped: the TV step says it is for once the first venue is on the plan', step(ck) === '4' && /^Once your first venue is on your plan: on its TV's web browser, open venueplay\.com\.au\/tv/.test(first(ck, 'data-wiz-tv').textContent), first(ck, 'data-wiz-tv') && first(ck, 'data-wiz-tv').textContent);
  var Wt = boot(worker({ find: 'taken', rate: 250 })), ct = Wt.VPHostWiz.render(me('active'), Wt.deps);
  await tap(byText(ct, 'button', 'Skip this step'));
  inputs(ct)[0].value = 'Taken Inn';
  await tap(first(ct, 'data-wiz-find'));
  check('a venue another host has: the Worker\'s words and no way on with it', step(ct) === '2' && /already has a host/.test(ct.textContent) && !first(first(ct, 'data-wiz-found'), 'data-wiz-go') && !first(ct, 'data-wiz-ask'));

  section('7. THE PRICE IS NEVER THE MODULE\'S OWN');
  var Wr = boot(worker({})), cr = Wr.VPHostWiz.render(me('active'), Wr.deps);
  await tap(byText(cr, 'button', 'Skip this step'));
  inputs(cr)[0].value = 'Brand New Inn'; inputs(cr)[1].value = 'Mudgeeraba';
  await tap(first(cr, 'data-wiz-find'));
  await tap(first(first(cr, 'data-wiz-newpub'), 'data-wiz-go'));
  var addB = first(cr, 'data-wiz-add');
  check('no rate in the answer: no price line (it says to look again) and Add is off', first(cr, 'data-hp-price').textContent === 'We could not read the price just now. Go back and find the venue again.' && addB.disabled === true, first(cr, 'data-hp-price').textContent);
  await tap(addB);
  check('...and a tap anyway sends nothing', !Wr.posts.some(function (p) { return p.path === '/host-plan/pub-new'; }));
  var Wp = boot(worker({ rate: 250, priceChanged: 300 })), cp = Wp.VPHostWiz.render(me('active'), Wp.deps);
  await tap(byText(cp, 'button', 'Skip this step'));
  inputs(cp)[0].value = 'Brand New Inn';
  await tap(first(cp, 'data-wiz-find'));
  await tap(first(first(cp, 'data-wiz-newpub'), 'data-wiz-go'));
  await tap(first(cp, 'data-wiz-add'));
  check('the price changed while they looked: the Worker\'s words, and its new price shown ready to tap again', step(cp) === '3' && /The price changed/.test(cp.textContent) && /^10 teams x \$3\.00 = \$30\.00/.test(first(cp, 'data-hp-price').textContent), first(cp, 'data-hp-price').textContent);
  await tap(first(cp, 'data-wiz-add'));
  var pnn = Wp.posts.filter(function (p) { return p.path === '/host-plan/pub-new'; });
  check('...the second tap sends the new price (3000) with the SAME request id', pnn.length === 2 && pnn[1].body.price_cents === 3000 && pnn[1].body.request_id === pnn[0].body.request_id && step(cp) === '3' && Wp.deps.loads === 1, pnn.map(function (p) { return [p.body.price_cents, p.body.request_id]; }));
  var code = WIZ.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check('the module has no price of its own: no 250, no 2.50 and no "$2" anywhere in its code', !/\b250\b|2\.50|\$2/.test(code));

  section('7b. THE FIRST MONTH IS SAID ONLY WHILE IT IS AHEAD, AND BILLED A MONTH AHEAD ALWAYS (review 16 Dec S1, S2)');
  async function priceFor(extra) {
    var Wf = boot(worker({ rate: 250 })), cf = Wf.VPHostWiz.render(me('active', extra), Wf.deps);
    await tap(byText(cf, 'button', 'Skip this step'));
    inputs(cf)[0].value = 'Brand New Inn';
    await tap(first(cf, 'data-wiz-find'));
    await tap(first(first(cf, 'data-wiz-newpub'), 'data-wiz-go'));
    return first(cf, 'data-hp-price').textContent;
  }
  var NEW = '10 teams x $2.50 = $25.00 a month, billed a month ahead. Your first month is free, and nothing is charged now.';
  var OLD = '10 teams x $2.50 = $25.00 a month, billed a month ahead. Nothing is charged now.';
  var today = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 10);
  var ahead = new Date(Date.now() + 10 * 36e5 + 9 * 864e5).toISOString().slice(0, 10), gone = new Date(Date.now() + 10 * 36e5 - 90 * 864e5).toISOString().slice(0, 10);
  var pr1 = await priceFor({});
  check('a plan not started yet (plan_on false, every new sign-up): "...billed a month ahead. Your first month is free..."', pr1 === NEW, pr1);
  var pr2 = await priceFor({ host: { trading_name: 'Rock Trivia', status: 'active', plan_on: true } });
  check('a plan that started (plan_on true) and no card dates: never "first month is free", still "billed a month ahead"', pr2 === OLD, pr2);
  var pr3 = await priceFor({ host: { trading_name: 'Rock Trivia', status: 'active', plan_on: true }, card_billing: { charging: true, bill_day: 14, free_until: ahead } });
  check('started, but the card says the free month runs to ' + ahead + ': "Your first month is free"', pr3 === NEW, pr3);
  var pr4 = await priceFor({ host: { trading_name: 'Rock Trivia', status: 'active', plan_on: true }, card_billing: { charging: true, bill_day: 14, free_until: gone } });
  check('started months ago (free_until ' + gone + ', gone): never "first month is free"', pr4 === OLD, pr4);
  var pr5 = await priceFor({ host: { trading_name: 'Rock Trivia', status: 'active', plan_on: false }, card_billing: { charging: true, bill_day: 14, free_until: today } });
  check('the free month ending today (free_until is the first day charged): not free', pr5 === OLD, pr5);

  section('8. SKIP AND RESUME: the browser keeps only the step');
  var Ws = boot(worker({ rate: 250 })), cs = Ws.VPHostWiz.render(me('active'), Ws.deps);
  await tap(byText(cs, 'button', 'Skip this step'));
  await tap(first(cs, 'data-wiz-skipall'));
  check('Skip set-up: noted as skipped at step 2, and the page shows itself again', saved(Ws).skipped === true && saved(Ws).step === 2 && Ws.deps.agains === 1, saved(Ws));
  check('...then the set-up stays away (the page\'s welcome and Add a venue instead)', Ws.VPHostWiz.render(me('active'), Ws.deps) === null && Ws.VPHostWiz.skipped('Rock Trivia') === true);
  Ws.VPHostWiz.reopen('Rock Trivia', Ws.deps);
  var cs2 = Ws.VPHostWiz.render(me('active'), Ws.deps);
  check('"Set up step by step" brings it back where they were (step 2)', cs2 && step(cs2) === '2' && Ws.VPHostWiz.skipped('Rock Trivia') === false && Ws.deps.agains === 2);
  var Wv = boot(), st = store(); Wv = boot(null, { storage: st });
  st.setItem(Wv.VPHostWiz._key('Rock Trivia'), JSON.stringify({ step: 2 }));
  check('a new page view resumes at the saved step (2)', step(Wv.VPHostWiz.render(me('active'), Wv.deps)) === '2');
  var Wv3 = boot(null, { storage: (function () { var s = store(); s.setItem(Wv.VPHostWiz._key('Rock Trivia'), '{"step":3}'); return s; })() });
  check('a saved step 3 resumes at the lookup (step 2): the venue looked up is not kept', step(Wv3.VPHostWiz.render(me('active'), Wv3.deps)) === '2');
  var Wv4 = boot(null, { storage: (function () { var s = store(); s.setItem(Wv.VPHostWiz._key('Rock Trivia'), '{"step":4}'); return s; })() });
  check('a saved step 4 (their venue is waiting for a check) resumes at the TV step', step(Wv4.VPHostWiz.render(me('active'), Wv4.deps)) === '4');
  var Wj = boot(null, { storage: (function () { var s = store(); s.setItem(Wv.VPHostWiz._key('Rock Trivia'), 'not json {'); return s; })() });
  check('a broken note in storage: starts at step 1, never a crash', step(Wj.VPHostWiz.render(me('active'), Wj.deps)) === '1');
  var Wx = boot(worker({ rate: 250 }), { throws: true }), cx = Wx.VPHostWiz.render(me('active'), Wx.deps);
  await tap(byText(cx, 'button', 'Skip this step'));
  check('storage blocked (a private window): it still works, step by step, in this page view', cx && step(cx) === '2');
  check('another host on the same browser has their own note', Wv.VPHostWiz._key('Rock Trivia') !== Wv.VPHostWiz._key('Quiz Co'));

  section('9. NEVER AGAIN ONCE A VENUE EXISTS');
  var Wd = boot(null, { storage: (function () { var s = store(); s.setItem(Wv.VPHostWiz._key('Rock Trivia'), '{"step":4}'); return s; })() });
  check('a new page view with a venue: nothing, whatever step was saved, and it is noted done', Wd.VPHostWiz.render(me('active', { venues: [venue('Deepwater Hotel')] }), Wd.deps) === null && saved(Wd).done === true, saved(Wd));
  check('...and once done, a plan with no venue again (the venue taken off) still shows nothing', Wd.VPHostWiz.render(me('active'), Wd.deps) === null);
  var We = boot(); We.VPHostWiz.render(me('active'), We.deps);
  check('mid-way through (step 1 or 2) and a venue appears (another tab added it): it closes, never shows steps 1 to 3 with a venue there',
    We.VPHostWiz.render(me('active', { venues: [venue('Deepwater Hotel')] }), We.deps) === null && saved(We).done === true);

  section('10. THE WORDS: lowercase venueplay, trivia first, no em or en dash, no phone number, the first month as /hosts says it');
  var Wq = boot(), WD = Wq.VPHostWiz.WORDS, every = Object.keys(WD).map(function (k) { return WD[k]; }).join('\n');
  var lits = (code.match(/"(?:[^"\\]|\\.)*"/g) || []).join('\n');
  check('no em dash or en dash anywhere in the module (words, code or comments)', !/[\u2014\u2013]|&mdash;|&ndash;|\\u2014|\\u2013/.test(WIZ));
  check('lowercase venueplay: never VenuePlay or Venueplay in any word', !/VenuePlay|Venueplay|VENUEPLAY/.test(every + lits));
  check('trivia before musical bingo, in the games and in the words', /\[\["trivia", "Trivia"\], \["musical", "Musical bingo"\]\]/.test(WIZ) && every.indexOf('trivia, musical bingo') >= 0 && !/musical bingo (or|and) trivia/i.test(every + lits));
  check('no phone number of any kind in the set-up (the landline is on the page\'s own help card)', !/\b0\d[\s\u00a0]?\d{4}[\s\u00a0]?\d{4}\b|\b04\d\d|\+61/.test(every + lits));
  check('"Your first month is free" as /hosts says it', /Your first month is free/.test(WD.priceFree) && !/free/.test(WD.price) && /Your first month is free/.test(HOSTS));
  check('the TV address is the bare one (venueplay.com.au/tv), never /tv?venue=', /var TV_ADDRESS = "venueplay\.com\.au\/tv";/.test(WIZ) && !/tv\?venue/.test(code));
  check('text only: the module never writes HTML', !/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(code));
  check('the module posts only the host page\'s own routes', (code.match(/"\/host-plan\/[a-z-]+"/g) || []).every(function (r) { return ['"/host-plan/brand-save"', '"/host-plan/venue-find"', '"/host-plan/venue-add"', '"/host-plan/pub-new"'].indexOf(r) >= 0; }) && !/\/admin\//.test(code));

  section('11. THE HOST PAGE (host-plan.html) with the module: the set-up for a new owner, the page as before for everyone else');
  check('the page loads vp-hostwiz.js after vp-ask.js and before its own script', PLAN.indexOf('<script src="/app/vp-ask.js"></script>') < PLAN.indexOf('<script src="/app/vp-hostwiz.js"></script>') && PLAN.indexOf('<script src="/app/vp-hostwiz.js"></script>') < PLAN.indexOf('<script>\n(function(){'));
  var p1 = await page(me('pending'), true);
  check('a new owner: the setting-up line, then the set-up, then Need a hand? (nothing else yet)', JSON.stringify(p1.cards) === '["hpStatus","hpWiz","hpHelp"]', p1.cards);
  var p2 = await page(me('active', { venues: [venue('Deepwater Hotel')], total_teams: 10 }), true);
  check('an owner with a venue: the cards as always, no set-up', p2.cards.indexOf('hpWiz') < 0 && p2.text.indexOf('Your name on the TV') >= 0 && p2.text.indexOf('Deepwater Hotel') >= 0, p2.cards);
  var p3 = await page(me('active', { me: { role: 'team', can_see_bills: false, can_remove_venues: false } }), true);
  check('a team host with no venue: "No venues for you yet", no set-up', p3.cards.indexOf('hpWiz') < 0 && /No venues for you yet/.test(p3.text), p3.text.slice(0, 200));
  var p4 = await page(me('active'), false);
  check('no module (an old cached page, the fake-page suites): the welcome and Add a venue as before', p4.cards.indexOf('hpWiz') < 0 && p4.cards.indexOf('hpNoVenues') >= 0 && p4.cards.indexOf('hpAdd') >= 0, p4.cards);
  var p5 = await page(me('active'), true, true);
  check('skipped: the welcome and Add a venue, with "Set up step by step" on the welcome', p5.cards.indexOf('hpWiz') < 0 && p5.cards.indexOf('hpAdd') >= 0 && p5.reopen, p5.cards);
  p5.reopen.onclick(); await settle();
  check('...which brings the set-up back on the same page, with no second fetch of /host-plan/me', p5.body.children.some(function (x) { return x.id === 'hpWiz'; }) && p5.fetches() === 1, p5.fetches());
  check('the page still posts no route of the set-up\'s itself (the module does, through the page\'s api)', !/api\("\/host-plan\/(brand-save|venue-find)", \{ (name|venue): v/.test(PLAN) && (PLAN.match(/api\("([^"]+)"/g) || []).length === 14);

  /* A LONG VENUE NAME AT PHONE WIDTH (break test 17 Dec 2026): .btn is white-space:nowrap on this page, so "Ask Currumbin Palm
     Beach RSL Sub Branch to add me" or "Add <a long name>" was a button wider than a 375px phone. In the set-up the buttons
     wrap and a long unbroken word breaks, inside the card. A read of the page's CSS (no browser here). */
  var CSS = (PLAN.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];
  check('a long venue name: the set-up\'s buttons wrap (white-space:normal, max-width:100%) instead of running off a phone', /#hpWiz \.btn\{[^}]*white-space:normal;[^}]*max-width:100%/.test(CSS), CSS.match(/#hpWiz \.btn\{[^}]*\}/));
  check('a long unbroken word (a 120-character pub name) breaks inside the set-up card', /#hpWiz\{overflow-wrap:anywhere\}/.test(CSS));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}

/* The REAL host page script, run in a fake page (as tools/test-host-way-in.js does), with the module loaded or not. */
async function page(answer, withWiz, skippedBefore) {
  var D = makeDoc(), sub = D.node('p'), body = D.node('div'), calls = 0;
  var Wq = { localStorage: store(), document: null };
  Wq.document = { getElementById: function (id) { return id === 'hpSub' ? sub : id === 'hpBody' ? body : id === 'hpTerms' ? {} : id === 'hpPlay' ? { classList: { remove: function () {}, add: function () {} } } : id === 'hpSignout' ? { addEventListener: function () {} } : null; },
    createElement: D.createElement, createTextNode: D.createTextNode };
  if (withWiz) (new Function('window', WIZ))(Wq);
  if (skippedBefore) Wq.localStorage.setItem(Wq.VPHostWiz._key('Rock Trivia'), '{"step":2,"skipped":true}');
  var fetch = function (u) { calls++; return Promise.resolve({ status: 200, json: function () { return Promise.resolve(JSON.parse(JSON.stringify(answer))); } }); };
  var VP = { getClient: function () { return { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't' } } }); } } }; }, signOut: function () {}, ready: function () { return Promise.resolve({ authed: true, scope: 'none' }); } };
  var js = PLAN.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/)[1];
  (new Function('window', 'document', 'VP', 'fetch', 'FileReader', 'location', js))(Wq, Wq.document, VP, fetch, function () {}, { search: '' });
  await settle();
  var cards = body.children.map(function (x) { return x.id || (x.attrs && Object.keys(x.attrs)[0]) || x.tag; });
  return { cards: cards, text: body.textContent, body: body, reopen: first(body, 'data-wiz-reopen'), fetches: function () { return calls; } };
}

/* THE REAL BILLING WORKER: /host-plan/me with the venue's join code. */
async function workerPart() {
  URL = function (u) { u = String(u); var q = u.indexOf('?'), sp = {}; var base = q >= 0 ? u.slice(0, q) : u;
    this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/';
    if (q >= 0) u.slice(q + 1).split('&').forEach(function (p) { var i = p.indexOf('='); sp[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); });
    this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } }; };
  Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
  load('tools/rig-billing-worker.js');
  vpaVerifyJWT = async function (tk) { return tk ? { sub: tk } : null; };
  /* THE DATABASE ANSWERS ONLY THE COLUMNS ASKED FOR (as PostgREST does; the rig hands back whole rows): a read of vp_venues
     that does not name join_code gets no join_code. */
  var rigFetch = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    var u = String(url), sel = /\/rest\/v1\/vp_venues\?.*[?&]select=([^&]*)/.exec(u);
    if (!sel || (opts && opts.method && opts.method !== 'GET')) return rigFetch(url, opts);
    var cols = decodeURIComponent(sel[1]).split(',');
    return rigFetch(url, opts).then(function (r) { return r.json().then(function (b) {
      var out = Array.isArray(b) ? b.map(function (row) { var o = {}; cols.forEach(function (c) { if (c in row) o[c] = row[c]; }); return o; }) : b;
      return { ok: r.ok, status: r.status, json: function () { return Promise.resolve(out); }, text: function () { return Promise.resolve(JSON.stringify(out)); } };
    }); });
  };
  var HOST ='35000000-0000-4000-8000-000000000010', HA = '35000000-0000-4000-8000-000000000201';
  var V1 = '35000000-0000-4000-8000-000000000101', V2 = '35000000-0000-4000-8000-000000000102';
  DB = {};
  DB.vp_platform_admins = []; DB.auth = [{ id: HOST, phone: '61491570001' }];
  DB.vp_venues = [{ id: V1, name: 'Shell Tavern One', founding_id: null, group_id: null, status: 'active', join_code: 'QX7K2M' },
    { id: V2, name: 'Shell Hotel Two', founding_id: null, group_id: null, status: 'active' }];
  DB.vp_venue_staff = [];
  DB.vp_host_accounts = [{ id: HA, auth_user_id: HOST, trading_name: 'Quiz Co A', contact_name: 'Ann', status: 'active', plan_on: false, billing_mode: 'manual' }];
  DB.vp_host_venues = [
    { id: '35000000-0000-4000-8000-000000000301', host_id: HA, venue_id: V1, games: ['trivia'], nights: [], team_count: 12, pending_team_count: null, status: 'active', started_at: '2026-11-01T00:00:00Z' },
    { id: '35000000-0000-4000-8000-000000000302', host_id: HA, venue_id: V2, games: ['trivia'], nights: [], team_count: 8, pending_team_count: null, status: 'active', started_at: '2026-11-02T00:00:00Z' }];
  DB.vp_host_bills = []; DB.vp_host_events = []; DB.vp_host_brands = []; DB.vp_admin_audit = []; DB.vp_host_team = [];
  ENV.VPH_HOST_PLAN = '1';
  var h = { authorization: 'Bearer ' + HOST };
  var res = await _d.fetch({ method: 'POST', url: 'https://venueplay-api.example/host-plan/me', headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    text: function () { return Promise.resolve('{}'); }, json: function () { return Promise.resolve({}); } }, ENV);
  var b = {}; try { b = JSON.parse(res.body); } catch (e) {}
  var vs = (b.venues || []).map(function (v) { return [v.name, v.screen_code]; });
  check('/host-plan/me: each venue carries screen_code, the venue\'s own join code (QX7K2M), and null where there is none',
    res.status === 200 && JSON.stringify(vs) === '[["Shell Tavern One","QX7K2M"],["Shell Hotel Two",null]]', [res.status, vs, String(res.body).slice(0, 200)]);
  check('...and no other venue field is added (the slug, the TV address and the ids of other accounts stay off the page)',
    (b.venues || []).every(function (v) { return v.slug === undefined && v.join_code === undefined && v.founding_id === undefined; }));
}

main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
