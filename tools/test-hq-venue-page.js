/* HQ > ONE VENUE PAGE, RUN AND NOT READ (INBOX 244 + 298, Dean 11 and 12 Nov 2026; Jobs row 335).
   First written on feature/hq-one-venue-sun29; ported onto main 11 Dec 2026 with the page (fix/hq-one-venue-port-11dec).

   Runs the REAL billing Worker (tools/rig-billing-worker.js) through every route the page reads, as each kind of
   login, and the REAL venueplay/app/vp-venue-hq.js against a fake page. It proves:

     1. WHO: every route the page reads refuses nobody (401) and a venue's own login (403); the owner-and-accounts
        routes (nights, billing, logins, journey) also refuse a staff HQ login; feedback answers any HQ login
     2. READ ONLY: opening the page sends only reads, and a staff HQ login is never sent the owner-and-accounts reads
        (its sections say so instead); the page draws no button that changes a venue
     3. WHAT IT SHOWS: account and plan, billing, nights and players, games used in Dean's order, feedback counts and
        every "Not for me" with its reasons and words, help desk, journey, people (full mobile, a Call link, email),
        settings, each in its own collapsible block, collapsed on a phone and open on a laptop; the account contact with
        a Call link; the account manager box; a full-width place kept for the Account history timeline (a later job)
     4. TIMES: the venue's own time, Brisbane in brackets only when it differs
     5. SAFE: a venue name, a note or a tag that holds HTML is shown as text
     6. WIRED: hq.html loads the file, has the pane, opens it from each row's venue name, hands over its own answers,
        opens hq.html#venue=<id>, and draws the help desk / logins / journey / account manager boxes only in the OPEN
        Details row; the menu (Venues / Reporting / Support / Sales) stays on the section the page was opened from

   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-hq-venue-page.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 500))); } }
function section(t) { print(''); print(t); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
/* jsc has no URL: the one piece of it /admin/venue-detail uses (searchParams.get). */
if (typeof URL === 'undefined') { URL = function (u) { var q = String(u).split('?')[1] || ''; this.searchParams = { get: function (k) { var m = new RegExp('(?:^|&)' + k + '=([^&]*)').exec(q); return m ? decodeURIComponent(m[1]) : null; } }; }; }

function U(n) { return '71000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), ACCOUNTS = U(2), STAFF = U(3), HOSTLOGIN = U(4);
var PUB = '81000000-0000-4000-8000-000000000001', PERTH = '81000000-0000-4000-8000-000000000002';
function world() {
  DB = {}; FAIL = {};
  DB.vp_platform_admins = [{ auth_user_id: OWNER, label: 'Dean', role: 'owner' }, { auth_user_id: ACCOUNTS, label: 'Accounts', role: 'accounts' },
                           { auth_user_id: STAFF, label: 'Sam', role: 'staff' }];
  DB.vp_venues = [{ id: PUB, name: 'The Sample Hotel', status: 'active', timezone: 'Australia/Brisbane', au_state: 'QLD', created_at: '2026-10-01T00:00:00Z', max_players: 30 },
                  { id: PERTH, name: 'Perth Arms', status: 'active', timezone: 'Australia/Perth', au_state: 'WA', created_at: '2026-10-01T00:00:00Z' }];
  DB.vp_venue_staff = [{ id: 's1', venue_id: PUB, auth_user_id: HOSTLOGIN, role: 'owner' }];
  DB.auth = [{ id: HOSTLOGIN, email: 'karen@sample.example', phone: '61491570812' }];
  DB.vp_admin_audit = []; DB.vp_sessions = []; DB.vp_games = []; DB.vp_players = []; DB.vp_game_reports = [];
  DB.vp_game_feedback = []; DB.vp_feedback_notes = []; DB.vp_help_tickets = [];
}
function as(user, method, path, body) {
  var txt = JSON.stringify(body || {});
  return { url: 'https://api' + path, method: method, headers: { get: function (k) { return k === 'Authorization' && user ? 'Bearer ' + user : ''; } },
           text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
var ROUTES = [
  ['/admin/venue-history', 'POST', function (r) { return vpaHandleVenueHistory(r, ENV, J); }, true],
  ['/admin/venue-detail', 'GET', function (r) { return vpaHandleVenueDetail(r, ENV, J); }, true],
  ['/admin/logins', 'POST', function (r) { return vpaHandleLogins(r, ENV, J); }, true],
  ['/admin/journey-venue', 'POST', function (r) { return vpjAdminVenue(r, ENV, J); }, true],
  ['/admin/feedback', 'POST', function (r) { return vpaHandleFeedbackHq(r, ENV, J); }, false],
  ['/admin/help/list', 'POST', function (r) { return helpAdminList(r, ENV, J); }, false]
];
async function call(route, user) {
  var path = route[0] + (route[1] === 'GET' ? '?venue_id=' + PUB : '');
  try { return await route[2](as(user, route[1], path, { venue_id: PUB })); } catch (e) { return { status: 'threw', body: String(e && e.message || e) }; }
}

(async function () {
  section('1. WHO: every route the page reads, as each kind of login');
  for (var i = 0; i < ROUTES.length; i++) {
    var rt = ROUTES[i];
    world();
    var nobody = await call(rt, null), venue = await call(rt, HOSTLOGIN), staff = await call(rt, STAFF), own = await call(rt, OWNER), acc = await call(rt, ACCOUNTS);
    check(rt[0] + ': nobody 401, a venue\'s own login 403', nobody.status === 401 && venue.status === 403, [nobody.status, venue.status]);
    check(rt[0] + ': the owner and accounts get an answer', own.status === 200 && acc.status === 200, [own.status, acc.status, own.body]);
    if (rt[3]) check(rt[0] + ': a staff HQ login is refused (owner and accounts only)', staff.status === 403, staff.status);
    else check(rt[0] + ': a staff HQ login gets an answer (any HQ login)', staff.status === 200, staff.status);
  }
  world();
  DB.vp_game_feedback = [{ id: 'f1', source: 'player', venue_id: PUB, format: 'trivia', rating: 1, created_at: new Date(Date.now() - 3600e3).toISOString() },
                         { id: 'f2', source: 'player', venue_id: PERTH, format: 'trivia', rating: 1, created_at: new Date(Date.now() - 3600e3).toISOString() }];
  var fr = await vpaHandleFeedbackHq(as(OWNER, 'POST', '/admin/feedback', { venue_id: PUB }), ENV, J);
  check('feedback asked for one venue answers that venue only', fr.status === 200 && fr.body.venues.length === 1 && fr.body.venues[0].venue_id === PUB && fr.body.venues[0].not_for_me === 1, fr.body);

  section('2. THE PAGE, as the owner');
  var EL = {}, HEADKIDS = [];
  function el(key) { return EL[key] || (EL[key] = { key: key, innerHTML: '', className: key === '#paneVenue' ? 'hidden' : '', attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; }, getAttribute: function (k) { return this.attrs[k]; } }); }
  var CLICK = null, WIDE = true;
  document = {
    getElementById: function (id) { if (id === 'vvStyle') return HEADKIDS.length ? HEADKIDS[0] : null; return id === 'paneVenue' ? el('#paneVenue') : null; },
    querySelector: function (q) { var m = /^\[data-(vvbody|vvsum)="([a-z]+)"\]$/.exec(q); return m ? el(m[1] + ':' + m[2]) : null; },
    createElement: function () { return { textContent: '', id: '' }; },
    head: { appendChild: function (x) { HEADKIDS.push(x); } },
    addEventListener: function (k, f) { if (k === 'click') CLICK = f; }
  };
  window = { document: document, matchMedia: function () { return { matches: !WIDE }; }, scrollTo: function () {}, location: { hash: '', pathname: '/app/hq.html', search: '' },
             history: { replaceState: function (a, b, u) { window.location.hash = String(u).indexOf('#') === 0 ? u : ''; } } };
  load('venueplay/app/vp-venue-hq.js');
  var VV = window.VPVenuePage;
  var POSTS = [], SHOWN = [], HOOKS = [], SUBV = [], ROLE = 'owner';
  var NOW = Date.UTC(2026, 10, 14, 10, 2);   // Sat 14 Nov 2026, 8:02pm Brisbane, 6:02pm Perth
  var HIST = { ok: true, days_quiet: 2, subscription: { known: true, state: 'active', card: 'Visa ending 4242' },
    nights: [{ kind: 'session', at: new Date(NOW).toISOString(), status: 'finished', players: 34, formats: ['trivia'], games: 1 },
             { kind: 'session', at: new Date(NOW - 7 * 864e5).toISOString(), status: 'finished', players: 22, formats: ['bingo', 'musical'], games: 2 },
             { kind: 'session', at: new Date(NOW - 8 * 864e5).toISOString(), status: 'lobby', players: 0, formats: [], games: 0, abandoned: true }] };
  var DET = { ok: true, rate: { cents: 300, founding: false }, with_us: { words: '6 weeks' }, stats: { ok: true, nights: 12, totalPlayers: 300, regulars: 41,
    games: { bingo: 2, trivia: 9, musical: 4 }, biggest: { players: 40, at: new Date(NOW).toISOString() } } };
  var FB = { ok: true, venues: [{ venue_id: PUB, loved: 9, good: 3, not_for_me: 2 }, { venue_id: PERTH, loved: 100, good: 100, not_for_me: 100 }],
    notes: [{ rating: 1, night: '2026-11-14', format: 'trivia', tags: ['Too slow'], note: 'Could not hear the host <img src=x onerror=alert(1)>', has_ticket: true },
            { rating: 1, night: '2026-11-13', format: 'bingo', tags: ["Couldn't join"], note: '' }] };
  var FACTS = null;
  function factsFor(id) {
    var tz = id === PERTH ? 'Australia/Perth' : 'Australia/Brisbane';
    return { v: { id: id, name: id === PUB ? 'The <b>Sample</b> Hotel' : 'Perth Arms', au_state: 'QLD', postcode: '4000', slug: 'sample', created_at: '2026-10-01T00:00:00Z' },
      tz: tz, tzWords: 'Brisbane time', accountWords: 'Independent (card)', players: 30, accountEmail: 'karen@sample.example', badges: '<span class="badge idle">Active</span>',
      prospect: { contact_name: 'Karen', mobile: '0491 570 812', email: 'karen@sample.example' }, canBilling: ROLE !== 'staff', role: ROLE,
      contact: ROLE !== 'staff' ? { name: 'Bruce <i>Owner</i>', phone: '0412 345 678' } : null,
      settings: { entity: 'Pub (for-profit)', paidEntry: false, weeklyOff: true, weeklyOffKnown: true, praffle: false, praffleKnown: false, nightPass: 'None given' },
      discountWords: ['10% for 3 months, winback'] };
  }
  VV.init({
    post: function (p, b) { POSTS.push([p, b]); return Promise.resolve(p === '/admin/venue-history' ? HIST : p === '/admin/feedback' ? FB : { ok: true }); },
    get: function (p) { POSTS.push([p.split('?')[0], p]); return Promise.resolve(DET); },
    facts: function (id) { return FACTS || factsFor(id); }, show: function (p) { SHOWN.push(p); el('#paneVenue').className = p === 'venue' ? '' : 'hidden'; },
    subLine: function (s, v) { SUBV.push(v && v.id); return '<b>' + s.state + '</b> ' + s.card; },
    formatLabel: function (f) { return { trivia: 'Trivia', musical: 'Musical bingo', bingo: 'Bingo', raffle: 'Raffle', members: 'Members draw' }[f] || f; },
    viewAs: function (id) { HOOKS.push(['viewAs', id]); }, paneWords: function () { return 'Venues'; },
    helpdesk: function (id) { HOOKS.push(['helpdesk', id]); }, logins: function (id) { HOOKS.push(['logins', id]); }, journey: function (id) { HOOKS.push(['journey', id]); },
    manager: function (id) { HOOKS.push(['manager', id]); },
    details: function (id) { HOOKS.push(['details', id]); }
  });
  async function settle() { for (var k = 0; k < 6; k++) await Promise.resolve(); }
  var okOpen = VV.open(PUB, 'venues'); await settle();
  var shell = el('#paneVenue').innerHTML;
  function body(k) { return el('vvbody:' + k).innerHTML; }
  function sum(k) { return el('vvsum:' + k).innerHTML; }
  check('opening a venue shows the venue pane and puts #venue=<id> in the address', okOpen === true && SHOWN[SHOWN.length - 1] === 'venue' && window.location.hash === '#venue=' + PUB, [SHOWN, window.location.hash]);
  var SECS = ['account', 'billing', 'people', 'settings', 'nights', 'games', 'feedback', 'help', 'journey', 'history'];
  check('ten collapsible blocks: account and plan, billing, people, settings, nights and players, games, feedback, help desk, journey, account history',
    SECS.every(function (k) { return shell.indexOf('<details class="vvsec" data-vvsec="' + k + '"') !== -1; }) && (shell.match(/<details /g) || []).length === 10, shell.slice(0, 300));
  check('on a laptop every block opens', (shell.match(/<details [^>]* open>/g) || []).length === 10);
  check('the Account history timeline has its own place, full width under both columns, and says plainly it comes later (no fake rows)',
    /<\/div><\/div><div class="vvhist"><details class="vvsec" data-vvsec="history"/.test(shell) && /data-vvsum="history">coming later</.test(shell) &&
    /data-vvhistory="[^"]+">Coming later: one timeline of sign-ins, who cancelled and how, games, emails and billing, each line naming the team member who did it\./.test(shell), shell.slice(shell.indexOf('vvhist'), shell.indexOf('vvhist') + 400));
  var SENT = POSTS.map(function (p) { return p[0]; }).sort();
  check('it reads exactly: nights and billing, the venue detail, feedback for this month and last', JSON.stringify(SENT) === JSON.stringify(['/admin/feedback', '/admin/feedback', '/admin/venue-detail', '/admin/venue-history']), SENT);
  var months = POSTS.filter(function (p) { return p[0] === '/admin/feedback'; }).map(function (p) { return p[1].month; });
  check('the two feedback reads are for this venue, two different months', POSTS.filter(function (p) { return p[0] === '/admin/feedback'; }).every(function (p) { return p[1].venue_id === PUB; }) && months[0] !== months[1] && /^\d{4}-\d\d$/.test(months[1]), months);
  check('the help desk, logins, journey and account manager blocks that already exist are asked to draw into it', JSON.stringify(HOOKS) === JSON.stringify([['helpdesk', PUB], ['logins', PUB], ['journey', PUB], ['manager', PUB]]), HOOKS);
  check('their boxes are on the page: the help desk box carries .vphd (its rows open the help desk), the logins, journey and account manager boxes by venue id',
    shell.indexOf('<div class="vphd" data-vphd="' + PUB + '"></div>') !== -1 && shell.indexOf('data-vplogins="' + PUB + '"') !== -1 && shell.indexOf('data-vpjourney="' + PUB + '"') !== -1 && shell.indexOf('<div data-vpam="' + PUB + '"></div>') !== -1);
  check('billing words get the venue too (hq.html\'s subLine reads it for a failed-card ending)', SUBV.length >= 1 && SUBV.every(function (x) { return x === PUB; }), SUBV);
  check('a venue name with HTML in it is shown as text', shell.indexOf('The &lt;b&gt;Sample&lt;/b&gt; Hotel') !== -1 && shell.indexOf('<b>Sample</b>') === -1);
  check('a Back button, View as, and the account: plan, state, account kind, screen address',
    /data-vvback="1">&larr; Back to Venues/.test(shell) && /data-viewas="/.test(shell) && /30 players/.test(body('account') + shell) && /QLD 4000/.test(shell) && /Independent \(card\)/.test(shell) && /venueplay\.com\.au\/tv\?venue=sample/.test(shell));
  check('billing: the subscription in hq.html\'s own words, the rate, the time with us, the discount in words, links to Billing and Usage',
    /<b>active<\/b> Visa ending 4242/.test(body('billing')) && /\$3\.00 a player/.test(body('billing')) && /6 weeks/.test(body('billing')) && /10% for 3 months, winback/.test(body('billing')) &&
    /data-vvgo="billing"/.test(body('billing')) && /data-vvgo="usage"/.test(body('billing')) && sum('billing') === 'paying', [body('billing'), sum('billing')]);
  check('nights: tiles for nights, players, average and regulars, then each night, an abandoned one said plainly',
    /Nights<\/span><span class="v">12/.test(body('nights')) && /Players<\/span><span class="v">300/.test(body('nights')) && /Average a night<\/span><span class="v">25/.test(body('nights')) &&
    /Regulars<\/span><span class="v">41/.test(body('nights')) && /<b>Trivia<\/b> &middot; 34 players/.test(body('nights')) && /opened, nobody played/.test(body('nights')) && /12 nights, 300 players, last 2 days ago/.test(sum('nights')), [body('nights'), sum('nights')]);
  check('games used: trivia, then musical bingo, then bingo (Dean\'s order), with counts', /Trivia<\/span><span class="c">9 games[\s\S]*Musical bingo<\/span><span class="c">4 games[\s\S]*Bingo<\/span><span class="c">2 games/.test(body('games')), body('games'));
  var fb = body('feedback');
  check('feedback: this venue\'s counts only (another venue\'s in the same answer are not added)', /Loved it<\/span><span class="v">18/.test(fb) && /Good<\/span><span class="v">6/.test(fb) && /Not for me<\/span><span class="v">4/.test(fb) && !/>200</.test(fb), fb.slice(0, 600));
  check('feedback: every Not for me with its night, game, reasons and words, and whether they asked for a reply', /2026-11-14 &middot; trivia/.test(fb) && /Too slow/.test(fb) && /Couldn&#39;t join/.test(fb) && /asked for a reply, help desk ticket/.test(fb), fb);
  check('a player\'s words that hold HTML are shown as text', fb.indexOf('&lt;img src=x onerror=alert(1)&gt;') !== -1 && fb.indexOf('<img') === -1);
  check('people: the contact\'s full mobile, a Call link and the email (HQ is in-house)', /0491 570 812/.test(shell) && /href="tel:0491570812">Call</.test(shell) && /karen@sample\.example/.test(shell));
  check('people: the account contact (a different number from the prospect) with its own Call link, the name shown as text',
    /Bruce &lt;i&gt;Owner&lt;\/i&gt; <span class="badge idle">Account contact/.test(shell) && /0412 345 678<\/span> <a class="mini win" href="tel:0412345678">Call</.test(shell) && shell.indexOf('<i>Owner') === -1, body('people'));
  var pp = VV._t.peopleHtml(Object.assign(factsFor(PUB), { contact: { name: 'Karen', phone: '0491 570 812' } }));
  check('the same person on the prospect card and the account is shown once', (pp.match(/0491 570 812/g) || []).length === 1 && !/Account contact/.test(pp), pp);
  var pn = VV._t.peopleHtml(Object.assign(factsFor(PUB), { prospect: null, contact: { name: 'Lee', phone: '' } }));
  check('an account contact with no number says so, with no Call link', /Lee <span class="badge idle">Account contact[\s\S]*No phone on file\./.test(pn) && !/tel:/.test(pn), pn);
  check('settings: what is on and off, read only, with a link to change them where they are changed today',
    /Unlimited nights<\/span><span class="v"><span class="badge live">On/.test(shell) && /Purchase raffle<\/span><span class="v"><span class="vvdim">not set up yet/.test(shell) && /data-vvdetails="/.test(shell) && /settings\.html\?venue=/.test(shell));
  var WRITES = /data-(paid|suspend|archive|disc|resend|signinlink|testflag|tvads|pcsave|guess|drem|npgrant|weeklyoff|praffle|bingoon|logosite|scrrestore)=/;
  check('no button that changes a venue anywhere on the page', !WRITES.test(shell + SECS.map(body).join('')), (shell + SECS.map(body).join('')).match(WRITES));
  check('the page says it is read only, where to change things, and how the times are shown', /Read only\. To change the venue, use Change these in the venue list\. Times are the venue's own, with Brisbane in brackets when it differs/.test(shell));

  section('3. TIMES, CLICKS, PHONE');
  var W = VV._t.when;
  check('a Brisbane venue: the venue\'s time, no brackets', W(new Date(NOW).toISOString(), 'Australia/Brisbane') === 'Sat 14 Nov, 8:02pm', W(new Date(NOW).toISOString(), 'Australia/Brisbane'));
  check('a Perth venue: its own time, Brisbane in brackets', W(new Date(NOW).toISOString(), 'Australia/Perth') === 'Sat 14 Nov, 6:02pm (Brisbane 8:02pm)', W(new Date(NOW).toISOString(), 'Australia/Perth'));
  var LATE = Date.UTC(2026, 10, 14, 14, 30);   // Sun 12:30am Brisbane, Sat 10:30pm Perth
  check('when the day differs, the bracket carries the Brisbane day too', W(new Date(LATE).toISOString(), 'Australia/Perth') === 'Sat 14 Nov, 10:30pm (Brisbane Sun 15 Nov, 12:30am)', W(new Date(LATE).toISOString(), 'Australia/Perth'));
  function tap(attr, val) { var node = { getAttribute: function (k) { return k === attr ? val : null; } };
    CLICK({ target: { closest: function (q) { if (q === '#paneVenue') return {}; return q.indexOf('[' + attr) === 0 ? node : null; } } }); }
  tap('data-vvallnights', '1');
  check('Show all nights draws every night', (body('nights').match(/class="vvnight"/g) || []).length === 3);
  HOOKS = []; tap('data-viewas', PUB);
  check('View as is hq.html\'s own View as', JSON.stringify(HOOKS) === JSON.stringify([['viewAs', PUB]]), HOOKS);
  HOOKS = []; tap('data-vvdetails', PUB);
  check('Change these opens the venue\'s Details in the list', JSON.stringify(HOOKS) === JSON.stringify([['details', PUB]]), HOOKS);
  VV.open(PUB, 'prospects'); await settle(); SHOWN = [];
  tap('data-vvback', '1');
  check('Back goes to the screen it came from and clears #venue', SHOWN[0] === 'prospects' && window.location.hash === '', [SHOWN, window.location.hash]);
  check('leaving the page empties it, so its boxes never sit beside the list\'s own Details boxes', el('#paneVenue').innerHTML === '' && VV.back() === 'prospects', el('#paneVenue').innerHTML.slice(0, 80));
  VV.open(PUB, 'venues'); await settle(); SHOWN = [];
  tap('data-vvgo', 'billing');
  check('Open Billing goes to the Billing screen', SHOWN[0] === 'billing', SHOWN);
  WIDE = false; VV.open(PUB, 'venues'); await settle(); WIDE = true;
  check('on a phone every block opens collapsed', (el('#paneVenue').innerHTML.match(/<details [^>]* open>/g) || []).length === 0 && (el('#paneVenue').innerHTML.match(/<details /g) || []).length === 10);

  section('4. A STAFF HQ LOGIN');
  ROLE = 'staff'; POSTS = []; HOOKS = []; EL = {};
  VV.open(PUB, 'venues'); await settle();
  shell = el('#paneVenue').innerHTML;
  check('it is sent only the feedback reads, never nights, billing, logins, journey or the account manager', POSTS.every(function (p) { return p[0] === '/admin/feedback'; }) && POSTS.length === 2 &&
    JSON.stringify(HOOKS) === JSON.stringify([['helpdesk', PUB]]), [POSTS.map(function (p) { return p[0]; }), HOOKS]);
  check('those sections say who they are for instead of sitting empty; no logins, journey or account manager box, no account contact', (shell.match(/is for owner and accounts HQ logins|are for owner and accounts HQ logins/g) || []).length === 5 &&
    shell.indexOf('data-vplogins=') === -1 && shell.indexOf('data-vpjourney=') === -1 && shell.indexOf('data-vpam=') === -1 && !/Account contact|0412 345 678/.test(shell), shell);
  ROLE = 'owner';
  /* 1 Jan 2027, 8am in Brisbane, is still 31 Dec in UTC: last month is December 2026, not November. */
  var RealDate = Date, NEWYEAR = Date.UTC(2026, 11, 31, 22, 0);
  Date = function () { return arguments.length ? new (Function.prototype.bind.apply(RealDate, [null].concat([].slice.call(arguments))))() : new RealDate(NEWYEAR); };
  Date.UTC = RealDate.UTC; Date.parse = RealDate.parse; Date.now = function () { return NEWYEAR; }; Date.prototype = RealDate.prototype;
  POSTS = []; EL = {};
  try { VV.open(PUB, 'venues'); await settle(); } finally { Date = RealDate; }
  var nyMonths = POSTS.filter(function (p) { return p[0] === '/admin/feedback'; }).map(function (p) { return p[1].month; });
  check('first hours of a month in Brisbane: the feedback reads are this month and LAST month in Brisbane (2027-01 and 2026-12, not 2026-11)',
    JSON.stringify(nyMonths) === JSON.stringify(['2027-01', '2026-12']), nyMonths);
  /* N1: an open Show logins list is not folded shut when the People block is drawn again. The fake People body hands
     out the logins box as it stands before the redraw, and a fresh empty one after it. */
  function loginsBox(html, swaps) { return { list: { innerHTML: html }, querySelector: function (q) { return q === '.vploginlist' ? this.list : null; },
    parentNode: { replaceChild: function (a, b) { swaps.push([a, b]); } } }; }
  var SWAPS = [], KEPT = loginsBox('<div class="vplogin">Sarah</div>', SWAPS), FRESH = loginsBox('', SWAPS), pbox = el('vvbody:people'), drawn = 0;
  pbox.querySelector = function (q) { return q === '[data-vplogins]' ? (drawn ? FRESH : KEPT) : null; };
  Object.defineProperty(pbox, 'innerHTML', { get: function () { return this._h || ''; }, set: function (v) { this._h = v; drawn++; }, configurable: true });
  HOOKS = []; VV.refreshPeople();
  check('a late prospects answer redraws People but keeps the OPEN Show logins list as it was (put back, not asked again)',
    drawn === 1 && SWAPS.length === 1 && SWAPS[0][0] === KEPT && SWAPS[0][1] === FRESH && !HOOKS.some(function (h) { return h[0] === 'logins'; }), [drawn, SWAPS.length, HOOKS]);
  SWAPS = []; KEPT = loginsBox('', SWAPS); drawn = 0; HOOKS = []; VV.refreshPeople();
  check('...and with the list not shown yet, the logins box is simply drawn again', drawn === 1 && SWAPS.length === 0 && HOOKS.some(function (h) { return h[0] === 'logins'; }), [SWAPS.length, HOOKS]);

  section('5. A STALE ANSWER NEVER LANDS ON THE NEXT VENUE');
  var later = []; POSTS = [];
  VV.init({ post: function (p) { return new Promise(function (res) { later.push([p, res]); }); }, get: function () { return new Promise(function (res) { later.push(['det', res]); }); },
    facts: factsFor, show: function () {}, subLine: function (s) { return s.state; }, formatLabel: function (f) { return f; }, viewAs: function () {}, paneWords: function () { return 'Venues'; } });
  VV.open(PUB, 'venues'); var first = later.slice(); later = []; EL = {};
  VV.open(PERTH, 'venues');
  first.forEach(function (x) { x[1](x[0] === '/admin/feedback' ? FB : x[0] === 'det' ? DET : HIST); }); await settle();
  check('the first venue\'s late answers are dropped: nothing is drawn into the second venue\'s page', body('nights') === '' && body('feedback') === '' && body('billing') === '', [body('nights'), body('feedback')]);
  later.forEach(function (x) { x[1](x[0] === '/admin/feedback' ? FB : x[0] === 'det' ? DET : HIST); }); await settle();
  check('the second venue\'s own answers do land', /Nights<\/span><span class="v">12/.test(body('nights')) && /Not for me/.test(body('feedback')), [body('nights').slice(0, 80)]);

  section('5b. THE BILLING CARD WHEN THE USAGE CANNOT BE READ');
  var RETRIES = 0, RETRY_OK = false;
  FACTS = Object.assign(factsFor(PUB), { meterAsked: true, meterErr: 'This month\u2019s usage is not available yet. Try again in a minute.', usage: null });
  VV.init({ post: function (p) { return Promise.resolve(p === '/admin/venue-history' ? HIST : p === '/admin/feedback' ? FB : { ok: true }); }, get: function () { return Promise.resolve(DET); },
    facts: function () { return FACTS; }, show: function () {}, subLine: function (s) { return s.state; }, formatLabel: function (f) { return f; }, viewAs: function () {}, paneWords: function () { return 'Venues'; },
    retryMeter: function () { RETRIES++; if (RETRY_OK) FACTS = Object.assign({}, FACTS, { meterErr: null, usage: { nights: 3, peak_billable_players: 22, overage_players: 0 } }); return Promise.resolve(); } });
  EL = {}; VV.open(PUB, 'venues'); await settle();
  check('billing with no usage: one plain sentence and a Try again button, no route name, no "deploy", no "Worker"',
    /This month\u2019s usage is not available yet\. Try again in a minute\./.test(body('billing')) && /data-vvmeter="1"/.test(body('billing')) && !/worker|deploy|\/admin|metering|\.js/i.test(body('billing')), body('billing'));
  tap('data-vvmeter', '1'); await settle();
  check('Try again asks hq.html to read the meter once, and the card is drawn again (still failing: same sentence)', RETRIES === 1 && /not available yet/.test(body('billing')), RETRIES);
  RETRY_OK = true; tap('data-vvmeter', '1'); await settle();
  check('Try again, once the meter answers: the sentence goes and the figure shows', RETRIES === 2 && !/not available yet/.test(body('billing')) && /3 nights, busiest 22 players/.test(body('billing')), body('billing'));
  FACTS = null;

  section('6. WIRED INTO hq.html');
  var hq = readFile('venueplay/app/hq.html').replace(/<!--[\s\S]*?-->/g, '');
  check('hq.html loads vp-venue-hq.js with a real tag and has the pane', hq.indexOf('<script src="vp-venue-hq.js"></script>') !== -1 && hq.indexOf('<div id="paneVenue" class="hidden"></div>') !== -1);
  /* RUN the menu's own sync: "venue" is in no section, so the section row stays where it was (Sales stays Sales). */
  var VPM_SYNC_STAYS = (function () {
    var w = { document: null }; (new Function('window', readFile('venueplay/app/vp-hq-menu.js') + '\nreturn window.VPHQMenu;'))(w);
    var M = w.VPHQMenu; return !!M && M.groupsOf('venue').length === 0 && M.parseHash('#venue=81000000-0000-4000-8000-000000000001') === null;
  })();
  check('"venue" is a pane with no tab: the tab it was opened from stays lit, and the menu stays on that section',
    /var PANES=\[[^\]]*"venue",[^\]]*\]/.test(hq) && /var lit = pane==="venue" \? \(\(window\.VPVenuePage && VPVenuePage\.back && VPVenuePage\.back\(\)\) \|\| "venues"\) : pane;/.test(hq) &&
    /x\.classList\.toggle\("on", x\.getAttribute\("data-pane"\)===lit\);/.test(hq) && /window\.VPHQMenu\.sync\(pane\);/.test(hq) && VPM_SYNC_STAYS);
  var menu = readFile('venueplay/app/vp-hq-menu.js');
  check('the HQ menu is still Venues / Sales / Support / Reporting and has no "venue" tab of its own', /label: "Venues"/.test(menu) && /label: "Sales"/.test(menu) && /label: "Support"/.test(menu) && /label: "Reporting"/.test(menu) && !/"venue"/.test(menu));
  check('the account contact is owner and accounts only (from /admin/venue-contacts) and the page is drawn again when it arrives',
    /contact: canBilling\(\) \? \(\(S\.contacts\|\|\{\}\)\[v\.founding_id\] \|\| null\) : null,/.test(hq) && /S\.contacts=res\.contacts;\s*if\(typeof window!=="undefined" && window\.VPVenuePage\) window\.VPVenuePage\.refreshPeople\(\);/.test(hq));
  check('the account manager box is drawn by vp-account-manager-hq.js for owner and accounts only', /manager:function\(id\)\{ if\(window\.VPAccountManager && canBilling\(\)\) VPAccountManager\.venueBlock\(id\); \}/.test(hq));
  check('each row\'s venue name opens the page, and the row still has its two buttons', /'<td><button type="button" class="vnopen" data-vpage="'\+esc\(v\.id\)\+'"/.test(hq) && /if\(vpg\)\{ openVenuePage\(vpg\.getAttribute\("data-vpage"\), "venues"\); return; \}/.test(hq));
  check('it starts the page with hq.html\'s own sign-in and answers', /VPVenuePage\.init\(\{ post:workerPost, get:workerGet, facts:venuePageFacts, subLine:subLine, formatLabel:formatLabel,\s*viewAs:viewAs, show:goPane/.test(hq));
  check('the facts come from hq.html\'s own status, screen and TV badges, cancel reason and prospect list', /function venuePageFacts\(id\)\{[\s\S]{0,2600}stateBadgeFor\(v\)[\s\S]{0,1200}S\._screenBadge\(v\)[\s\S]{0,200}tvTypeBadge\([\s\S]{0,200}cxReasonHtml\(v\), prospect: prospect, canBilling: canBilling\(\)/.test(hq));
  check('hq.html#venue=<id> opens that venue once after the first load', /if\(!S\.hashTried\)\{ S\.hashTried=true; var hm=\/\^#venue=\(\[0-9a-fA-F-\]\{36\}\)\$\/\.exec\(location\.hash\|\|""\); if\(hm && venueById\(hm\[1\]\)\) openVenuePage\(hm\[1\], "venues"\); \}/.test(hq));
  check('the help desk, logins and journey boxes are drawn only in the OPEN Details row, so the page and the list never hold the same box',
    /\(S\.openVenue===v\.id \? '<div class="vphd" data-vphd="'\+esc\(v\.id\)\+'"><\/div>' : ''\)/.test(hq) &&
    /\(canBilling\(\) && S\.openVenue===v\.id \? '<div class="vplogins" data-vplogins="'\+esc\(v\.id\)\+'"><\/div>' : ''\)/.test(hq) &&
    /\(S\.openVenue===v\.id \? '<div data-vpjourney="'\+esc\(v\.id\)\+'"><\/div>' : ''\)/.test(hq) &&
    /\(S\.openVenue===v\.id \? '<div data-vpam="'\+esc\(v\.id\)\+'"><\/div>' : ''\)/.test(hq) &&
    /function openVenuePage\(id, back\)\{[\s\S]{0,200}if\(S\.openVenue\)\{ S\.openVenue=null; renderVenues\(\); \}/.test(hq));
  check('the prospect contact is drawn again when the prospects list arrives', /if\(window\.VPVenuePage\) VPVenuePage\.refreshPeople\(\);/.test(hq));
  /* REVIEW 14 DEC: leaving by a tab or the menu (not Back) used to leave the page filled but hidden and #venue= in the
     address, so a reload opened the page again. RUN the page's leave(), and hq.html's goPane must call it. */
  FACTS = null; ROLE = 'owner'; VV.open(PUB, 'venues'); await settle();
  var hadHash = window.location.hash === '#venue=' + PUB, hadBody = el('#paneVenue').innerHTML.length > 0;
  var seqBefore = VV._t.S.seq;
  VV.leave();
  check('leave(): the page is emptied, an answer still on its way is dropped, and #venue= comes off the address',
    hadHash && hadBody && el('#paneVenue').innerHTML === '' && window.location.hash === '' && VV._t.S.seq > seqBefore && VV._t.S.id === null,
    [hadHash, hadBody, el('#paneVenue').innerHTML.length, window.location.hash]);
  check('hq.html: every screen but the venue page leaves it (tabs, menu and links all go through goPane)',
    /function goPane\(pane\)\{\s*(\/\*[\s\S]*?\*\/\s*)?if\(pane!=="venue" && window\.VPVenuePage && VPVenuePage\.leave\) VPVenuePage\.leave\(\);/.test(hq));
  /* REVIEW 14 DEC: "This month so far" took the venue's LATEST metered month, so a venue last played in October showed
     October's nights as this month's. Only this month's row, in the venue's own time, counts now. */
  check('hq.html: "This month so far" is only this month\'s meter row (venue time), never an older month\'s',
    /var thisMonth=""; try \{ thisMonth=new Intl\.DateTimeFormat\("en-CA",\{ timeZone:tz, year:"numeric", month:"2-digit" \}\)/.test(hq) &&
    /if\(r\.venue_id===id && String\(r\.period_month\|\|""\)\.slice\(0,7\)===thisMonth\) u=r;/.test(hq) && !/String\(r\.period_month\)>String\(u\.period_month\)/.test(hq));
  var hqSrc = hq;
  check('hq.html: every failed metering read (no route, 401, 403, 500, unreachable, empty or odd answer) becomes the one sentence; the reason stays in the console',
    /var METER_WORDS = "This month\\u2019s usage is not available yet\. Try again in a minute\.";/.test(hqSrc) && /if\(!r \|\| r\.error \|\| !Array\.isArray\(r\.rows\)\)\{[\s\S]{0,200}S\.meterErr=METER_WORDS;/.test(hqSrc) && !/S\.meterErr=r\.error/.test(hqSrc), 'loadMetering');
  check('hq.html: no screen text names a Worker route or says to deploy (the game Worker 404 now reads "not available yet")', !/Deploy venueplay-game|does not have "\+path/.test(hqSrc) && !/Could not read the meter/.test(hqSrc));
  var words = readFile('venueplay/app/vp-venue-hq.js');
  check('no em or en dash, no "roster", the name lowercase', !/[—–]/.test(words) && !/roster/i.test(words) && !/VenuePlay|Venueplay/.test(words.replace(/\/\*[\s\S]*?\*\//g, '')));

  print('');
  print(fails ? 'FAILED: ' + fails + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { fails++; print('  FAIL the suite threw: ' + (e && e.stack || e)); print('FAILED: threw'); });
