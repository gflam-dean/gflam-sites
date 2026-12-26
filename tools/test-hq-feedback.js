/* HQ > SUPPORT > FEEDBACK, RUN AND NOT WORD-SEARCHED (INBOX 936, Dean 27 Nov 2026: "I've submitted feedback in games,
   where's that?"). The feedback saved (vp_game_feedback + vp_feedback_notes) and POST /admin/feedback could read it, but no
   HQ page asked. This runs the REAL billing Worker's route (tools/rig-billing-worker.js: fake PostgREST) and the REAL page
   script venueplay/app/vp-feedback-hq.js on a small fake page, wired to each other, so what HQ sees is what the route sends:
     1. who may call it: no login 401, a login that is not a Gflam admin 403 (a venue's host is not an admin), any HQ role ok
     2. the route only reads: no POST, PATCH or DELETE while it answers; never an email or a name in what it returns
     3. "wants a reply" carries its ticket number, and a ticket read that fails still returns the notes, with no number
     4. the filters (month, venue, game) as a pure function, and run through the route: only that venue, only that game
     5. the page: newest first, venue, game, night, rating, tags, the words, "wants a reply" linking to #help-<no>
     6. a player's words are text, never HTML (a note that is a tag stays a tag's letters); long words wrap; empty state
     7. hq.html loads the script, has the pane and the tab, goPane opens it, and the menu puts it in Support
     8. the reply link opens its ticket (or the help desk list) through the REAL vp-helpdesk-hq.js, even when the address
        bar already says #help-1042, and "#helpdesk" after load shows the help desk
     9. over 500 notes in a month: the newest 500 come back with notes_capped, and the page says so
   Run from the repo root:  jsc tools/test-hq-feedback.js */
load('tools/rig-billing-worker.js');
var ran = 0, fails = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function section(t) { print(''); print(t); }

var VENUE = '00000000-0000-4000-8000-0000000000a1', OTHER = '00000000-0000-4000-8000-0000000000b2';
var T1 = '00000000-0000-4000-8000-00000000c001';
var WRITES = [];
var _f = globalThis.fetch;
globalThis.fetch = function (url, opts) { var m = (opts || {}).method || 'GET'; if (m !== 'GET' && String(url).indexOf('/rest/v1/') >= 0) WRITES.push(m + ' ' + String(url).split('?')[0]); return _f(url, opts); };

/* Fixed times, never the clock: 20 Nov 2026 09:00 UTC is 7 pm in Brisbane, the night of 20 Nov. */
tbl('vp_venues').push({ id: VENUE, name: 'The Mini Bar', timezone: 'Australia/Brisbane', join_code: 'ACDEFG', au_state: 'QLD' },
                      { id: OTHER, name: '<b>Bad</b> Pub', timezone: 'Australia/Brisbane', join_code: 'HJKMNP', au_state: 'QLD' });
tbl('vp_help_tickets').push({ id: T1, ticket_no: 1042, subject: 'Your feedback about venueplay at The Mini Bar', contact_email: 'sam@example.com', contact_name: 'Sam Kowalski', venue_id: VENUE });
var LONG = new Array(301).join('x');
var XSS = '<img src=x onerror=alert(1)>';
function fb(id, venue, format, rating, at) { tbl('vp_game_feedback').push({ id: id, venue_id: venue, session_id: null, game_id: null, format: format, source: 'player', rating: rating, created_at: at }); }
function note(id, venue, format, rating, tags, words, at, ticket) {
  tbl('vp_feedback_notes').push({ id: 'n' + id, feedback_id: id, venue_id: venue, session_id: null, game_id: null, format: format, rating: rating, tags: tags,
    note: words, wants_reply: !!ticket, ticket_id: ticket || null, created_at: at });
}
fb('f1', VENUE, 'trivia', 3, '2026-11-11T09:00:00Z'); note('f1', VENUE, 'trivia', 3, ['host'], 'Loved the host', '2026-11-11T09:01:00Z');
fb('f2', VENUE, 'musical', 1, '2026-11-20T09:00:00Z'); note('f2', VENUE, 'musical', 1, ['too_slow', 'screen'], XSS, '2026-11-20T09:02:00Z', T1);
var PLAYER = '00000000-0000-4000-8000-0000000000c1';   // Jobs row 458 (migration 265): the note from a signed-in phone carries its player id
tbl('vp_feedback_notes')[tbl('vp_feedback_notes').length - 1].player_id = PLAYER;
fb('f3', OTHER, 'bingo', 2, '2026-11-20T10:00:00Z'); note('f3', OTHER, 'bingo', 2, ['faster'], LONG, '2026-11-20T10:01:00Z');
fb('f4', VENUE, 'bingo', 3, '2026-11-21T09:00:00Z');                                   // a rating with no words: counted, not listed
fb('f5', VENUE, 'trivia', 2, '2026-10-15T09:00:00Z'); note('f5', VENUE, 'trivia', 2, ['other'], 'October words', '2026-10-15T09:01:00Z');

/* THE LOGIN, the real vpaRequireAdmin over the fake table: "hq" and "staff" are Gflam admins, "host" is a venue's login. */
tbl('vp_platform_admins').push({ auth_user_id: 'u-hq', role: 'owner', label: 'Dean' }, { auth_user_id: 'u-staff', role: 'staff', label: 'Staff' });
vpaVerifyJWT = async function (tok) { return { hq: { sub: 'u-hq' }, staff: { sub: 'u-staff' }, host: { sub: 'u-host', email: 'host@pub' } }[tok] || null; };
function REQA(body, tok) { return { text: function () { return Promise.resolve(JSON.stringify(body)); }, headers: { get: function (h) { return /^authorization$/i.test(h) && tok ? 'Bearer ' + tok : ''; } } }; }
function route(body, tok) { return vpaHandleFeedbackHq(REQA(body, tok === undefined ? 'hq' : tok), ENV, J); }

/* ---- the page: a fake document small enough to trust ---- */
var PAGE_SRC = readFile('venueplay/app/vp-feedback-hq.js');
var INNER = [];   // every innerHTML write: [element id, string]
function El(tag) {
  var e = { tagName: String(tag).toUpperCase(), children: [], attrs: {}, style: {}, className: '', _text: '', handlers: {}, value: '' };
  e.appendChild = function (c) { e.children.push(c); c.parentNode = e; return c; };
  e.removeChild = function (c) { var i = e.children.indexOf(c); if (i >= 0) e.children.splice(i, 1); return c; };
  e.setAttribute = function (k, v) { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
  e.getAttribute = function (k) { return k in e.attrs ? e.attrs[k] : null; };
  e.addEventListener = function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); };
  e.fire = function (t) { (e.handlers[t] || []).forEach(function (f) { f.call(e, { target: e }); }); };
  Object.defineProperty(e, 'textContent', { get: function () { return e._text + e.children.map(function (c) { return c.textContent; }).join(''); },
    set: function (v) { e._text = String(v); e.children = []; } });
  Object.defineProperty(e, 'innerHTML', { set: function (v) { INNER.push([e.id || e.tagName, String(v)]); e._html = String(v); if (e.id === 'paneFeedback') parsePane(e, String(v)); }, get: function () { return e._html || ''; } });
  Object.defineProperty(e, 'options', { get: function () { return e.children.filter(function (c) { return c.tagName === 'OPTION'; }); } });
  return e;
}
var SHOWTEST = false;
var byId = {};
/* What the browser would build from the pane's static markup: the boxes the script looks up by id, with their options. */
function parsePane(pane, html) {
  ['fbMonth', 'fbVenue', 'fbGame', 'fbRefresh', 'fbTotals', 'fbList', 'fbHidden'].forEach(function (id) {
    var k = El(/^fb(Month|Venue|Game)$/.test(id) ? 'select' : id === 'fbRefresh' ? 'button' : 'div'); k.setAttribute('id', id); byId[id] = k; pane.appendChild(k);
  });
  var sel = /<select id="fbMonth"[^>]*>(.*?)<\/select>/.exec(html);
  (sel ? sel[1] : '').replace(/<option value="([^"]*)"( selected)?>/g, function (_, v, s) { var o = El('option'); o.value = v; byId.fbMonth.appendChild(o); if (s) byId.fbMonth.value = v; });
  var o0 = El('option'); o0.value = ''; byId.fbVenue.appendChild(o0);
}
var doc = { getElementById: function (i) { return byId[i] || null; }, createElement: El };
var pane = El('div'); pane.setAttribute('id', 'paneFeedback'); byId.paneFeedback = pane;
var win = { document: doc };
(new Function('window', PAGE_SRC))(win);
var P = win.VPFeedbackHQ;
var LAST = null, ASKED = [];
function cards() { return byId.fbList ? byId.fbList.children.filter(function (c) { return c.getAttribute('data-fbnote') !== null; }) : []; }
function kid(c, cls) { var hit = null; (function walk(x) { if (hit) return; if ((' ' + x.className + ' ').indexOf(' ' + cls + ' ') >= 0) { hit = x; return; } x.children.forEach(walk); })(c); return hit; }
function allEls(x, out) { out = out || []; out.push(x); x.children.forEach(function (c) { allEls(c, out); }); return out; }

(async function () {
  try {
    section('1. who may call /admin/feedback (the real vpaRequireAdmin)');
    var r = await route({ month: '2026-11' }, '');
    check('no login: 401, and no notes', r.status === 401 && !r.body.notes, r);
    r = await route({ month: '2026-11' }, 'host');
    check('a venue host\'s login (not a Gflam admin): 403, and no notes', r.status === 403 && !r.body.notes, r);
    r = await route({ month: '2026-11' }, 'nonsense');
    check('a token that does not verify: 401', r.status === 401, r);
    r = await route({ month: '2026-11' }, 'staff');
    check('an HQ staff login: allowed (the route asks for any Gflam admin, no role list)', r.status === 200 && r.body.ok === true, r.status);
    check('the route is wired at POST /admin/feedback to this handler', /request\.method === 'POST' && path === '\/admin\/feedback'\s+&& typeof vpaHandleFeedbackHq === 'function'\)\s+return await vpaHandleFeedbackHq\(/.test(readFile('venueplay-backend/worker/venueplay-api-FULL.js')));

    section('2. it only reads, and never hands out an email or a name');
    WRITES = [];
    r = await route({ month: '2026-11' });
    check('no POST, PATCH or DELETE while it answers', WRITES.length === 0, WRITES);
    var js = JSON.stringify(r.body);
    check('no email, no contact name, in anything it returns (the ticket has both)', js.indexOf('@') < 0 && js.indexOf('Sam') < 0 && js.indexOf('contact') < 0, js.slice(0, 300));

    section('3. "wants a reply" and its ticket');
    var ns = r.body.notes || [];
    var n2 = ns.filter(function (n) { return n.wants_reply; })[0] || {};
    check('the note that wants a reply has its ticket number, 1042', n2.ticket_no === 1042 && n2.has_ticket === true, n2);
    check('a note with no ticket has none', ns.filter(function (n) { return !n.wants_reply; }).every(function (n) { return n.ticket_no === null && n.has_ticket === false; }), ns);
    FAIL['vp_help_tickets:GET'] = 1;
    var rf = await route({ month: '2026-11' });
    var nf = ((rf.body.notes || []).filter(function (n) { return n.wants_reply; })[0]) || {};
    check('a ticket read that fails: the notes still come, that one says it has a ticket, with no number', rf.status === 200 && (rf.body.notes || []).length === 3 && nf.has_ticket === true && nf.ticket_no === null, rf.body);
    check('newest first: 20 Nov bingo, 20 Nov musical, 11 Nov trivia (and October left out)', ns.map(function (n) { return n.format; }).join() === 'bingo,musical bingo,trivia', ns.map(function (n) { return n.format + ' ' + n.night; }));
    check('the rating with no words is counted (4 ratings in November), not listed', r.body.total.ratings === 4 && r.body.total.loved === 2 && ns.length === 3, r.body.total);

    section('4. the filters, as a pure function and through the route');
    check('requestFor keeps a good month, venue and game', JSON.stringify(P.requestFor({ month: '2026-11', venue: VENUE, game: 'trivia' })) === JSON.stringify({ month: '2026-11', venue_id: VENUE, format: 'trivia' }), P.requestFor({ month: '2026-11', venue: VENUE, game: 'trivia' }));
    check('requestFor drops a bad month, a venue that is not an id, a game it does not offer, and "all"', JSON.stringify(P.requestFor({ month: '2026-13', venue: "x' or 1=1", game: 'poker' })) === '{}' && JSON.stringify(P.requestFor({ month: '', venue: '', game: '' })) === '{}');
    check('musical bingo goes as musical_bingo, which the route matches to the stored "musical"', P.requestFor({ game: 'musical_bingo' }).format === 'musical_bingo');
    var rv = await route(P.requestFor({ month: '2026-11', venue: OTHER }));
    check('venue filter through the route: only that venue\'s note', (rv.body.notes || []).length === 1 && rv.body.notes[0].venue === '<b>Bad</b> Pub', rv.body.notes);
    var rg = await route(P.requestFor({ month: '2026-11', game: 'musical_bingo' }));
    check('game filter through the route: only musical bingo', (rg.body.notes || []).length === 1 && rg.body.notes[0].format === 'musical bingo', rg.body.notes);
    var ro = await route(P.requestFor({ month: '2026-10' }));
    check('month filter through the route: October has only its own note', (ro.body.notes || []).length === 1 && ro.body.notes[0].note === 'October words', ro.body.notes);
    check('monthsBack: 12 months, newest first, across a new year, from a fixed time', (function () { var m = P.monthsBack(Date.UTC(2026, 0, 5), 12); return m.length === 12 && m[0][0] === '2026-01' && m[1][0] === '2025-12' && m[0][1] === 'January 2026'; })(), P.monthsBack(Date.UTC(2026, 0, 5), 3));
    check('brisMonth is Brisbane\'s month: 31 Oct 15:00 UTC is already November there', P.brisMonth(Date.UTC(2026, 9, 31, 15)) === '2026-11');
    check('ticketHref: a number opens #help-<no>, a ticket with no number the help desk, none nothing', P.ticketHref({ ticket_no: 1042, has_ticket: true }) === '#help-1042' && P.ticketHref({ ticket_no: null, has_ticket: true }) === '#helpdesk' && P.ticketHref({}) === '' && P.ticketHref({ ticket_no: '12"><x', has_ticket: true }) === '#help-12');

    section('5. the page shows what the route sends');
    P.init({ post: function (path, body) { ASKED.push([path, body]); LAST = vpaHandleFeedbackHq(REQA(body, 'hq'), ENV, J).then(function (x) { return x.body; }); return LAST; },
             venues: function () { return [{ id: OTHER, name: '<b>Bad</b> Pub', test: false }, { id: VENUE, name: 'The Mini Bar' }, { id: 'tv1', name: 'Connie is a Cuntry Club', test: true }, { id: 'hv1', name: 'House Bar', test: true }]; },
             showTest: function () { return SHOWTEST; } });
    P.open(); await LAST; await null; await null;
    check('it asks POST /admin/feedback, for this month in Brisbane', ASKED.length === 1 && ASKED[0][0] === '/admin/feedback' && ASKED[0][1].month === P.brisMonth(Date.now()), ASKED);
    byId.fbMonth.value = '2026-11'; byId.fbMonth.fire('change'); await LAST; await null; await null;
    var cs = cards();
    check('three cards for November, newest first', cs.length === 3 && kid(cs[0], 'fbwhere').textContent.indexOf('bingo') >= 0 && kid(cs[2], 'fbwhere').textContent.indexOf('trivia') >= 0, cs.map(function (c) { return c.textContent; }));
    var c2 = cs[1];
    check('a card: venue (state), game, rating, night', kid(c2, 'fbwhere').textContent === 'The Mini Bar (QLD) · musical bingo' && kid(c2, 'fbrate').textContent === 'Not for me' && kid(c2, 'fbwhen').textContent === '20 Nov 2026', c2.textContent);
    check('its tags in words', kid(c2, 'fbtags').textContent === 'Too slow, Screen problems', kid(c2, 'fbtags') && kid(c2, 'fbtags').textContent);
    var a = kid(c2, 'fbreply');
    check('"wants a reply" links to its ticket: #help-1042', a && a.tagName === 'A' && a.getAttribute('href') === '#help-1042' && a.textContent === 'Wants a reply: ticket #1042', a && [a.tagName, a.attrs, a.textContent]);
    check('a card that does not want a reply has no reply line', !kid(cs[0], 'fbreply') && !kid(cs[2], 'fbreply'));
    var pid = kid(c2, 'fbplayer');
    check('Jobs row 458: the note from a signed-in phone shows its player ID, as text, and nothing else about the player', pid && pid.textContent === 'Player ID: ' + PLAYER && pid.children.length === 0, pid && pid.textContent);
    check('a note with no player shows no player line', !kid(cs[0], 'fbplayer') && !kid(cs[2], 'fbplayer'));
    check('noteView: an id is shown only when it is an id (anything else shows nothing)', P.noteView({ player_id: PLAYER }).player === 'Player ID: ' + PLAYER && P.noteView({ player_id: XSS }).player === '' && P.noteView({}).player === '');
    check('the totals line: Loved it 2, Good 1, Not for me 1, 4 ratings', byId.fbTotals.textContent.indexOf('Loved it 2 · Good 1 · Not for me 1 · 4 ratings') === 0, byId.fbTotals.textContent);
    check('the venue list is HQ\'s venues, by name, after "All venues"', byId.fbVenue.options.map(function (o) { return o.textContent; }).join('|') === '|<b>Bad</b> Pub|The Mini Bar', byId.fbVenue.options.map(function (o) { return o.textContent; }));
    check('26 Dec: test and house venues are not in the venue list by default; real venues and a venue with no flag are', byId.fbVenue.options.every(function (o) { return o.textContent.indexOf('Connie') < 0 && o.textContent !== 'House Bar'; }) && byId.fbVenue.options.length === 3, byId.fbVenue.options.map(function (o) { return o.textContent; }));
    check('26 Dec: the pane says test venues are hidden, in plain words, when any are', byId.fbHidden.textContent === 'Test venues are hidden. Tick Show test venues to see them.' && byId.fbHidden.style.display === '', [byId.fbHidden.textContent, byId.fbHidden.style.display]);
    SHOWTEST = true; P.reload(); await LAST; await null; await null;
    check('26 Dec: with Show test venues ticked they are listed, A to Z', byId.fbVenue.options.map(function (o) { return o.textContent; }).join('|') === '|<b>Bad</b> Pub|Connie is a Cuntry Club|House Bar|The Mini Bar', byId.fbVenue.options.map(function (o) { return o.textContent; }));
    byId.fbVenue.value = 'tv1'; byId.fbVenue.fire('change'); await LAST; await null; await null;
    check('26 Dec: with the tick on there is no hidden line', byId.fbHidden.textContent === '' && byId.fbHidden.style.display === 'none', [byId.fbHidden.textContent, byId.fbHidden.style.display]);
    SHOWTEST = false; P.reload(); await LAST; await null; await null;
    check('26 Dec: un-ticking while a test venue is picked drops them back to All venues, not a ghost pick', byId.fbVenue.value === '' && P._state.venue === '' && byId.fbVenue.options.length === 3, [byId.fbVenue.value, P._state.venue]);
    byId.fbVenue.value = ''; byId.fbVenue.fire('change'); await LAST; await null; await null;
    check('no email or contact name anywhere on the page', pane.textContent.indexOf('@') < 0 && pane.textContent.indexOf('Sam') < 0);

    section('6. a player\'s words are text, never HTML; long words wrap; the empty state');
    check('the note that is an <img> tag shows as its own letters', kid(c2, 'fbnote').textContent === XSS && kid(c2, 'fbnote').children.length === 0);
    var htmlWrites = INNER.filter(function (w) { return w[0] !== 'paneFeedback'; });
    check('nothing but the empty pane is ever given innerHTML', htmlWrites.length === 0, htmlWrites);
    check('and the pane\'s markup holds no player text, venue name or tag', INNER.every(function (w) { return w[1].indexOf('<img') < 0 && w[1].indexOf('Mini Bar') < 0 && w[1].indexOf('Too slow') < 0 && w[1].indexOf('<b>Bad') < 0; }));
    check('a venue name that is markup stays text in the card', kid(cs[0], 'fbwhere').textContent.indexOf('<b>Bad</b> Pub (QLD)') === 0, kid(cs[0], 'fbwhere').textContent);
    check('the 300-letter note is all there', kid(cs[0], 'fbnote').textContent === LONG);
    var css = (/<style>([\s\S]*?)<\/style>/.exec(pane.innerHTML) || [])[1] || '';
    var noteRule = (/\.fbcard \.fbnote\{([^}]*)\}/.exec(css) || [])[1] || '';
    check('a note wraps: pre-wrap and overflow-wrap anywhere on the note rule', /white-space:pre-wrap/.test(noteRule) && /overflow-wrap:anywhere/.test(noteRule), noteRule);
    check('filters and the reply link are 44 px taps', /#fbFilters select,#fbFilters button\{[^}]*min-height:44px/.test(css) && /\.fbcard \.fbreply\{[^}]*min-height:44px/.test(css), css.slice(0, 300));
    byId.fbVenue.value = OTHER; byId.fbVenue.fire('change'); await LAST; await null; await null;
    check('picking a venue shows that venue only', cards().length === 1 && kid(cards()[0], 'fbwhere').textContent.indexOf('<b>Bad</b> Pub') === 0, cards().map(function (c) { return c.textContent; }));
    byId.fbGame.value = 'trivia'; byId.fbGame.fire('change'); await LAST; await null; await null;
    var empty = byId.fbList.children[0];
    check('nothing to show: one plain line naming the game, month and venue', cards().length === 0 && empty && empty.id === 'fbEmpty' && empty.textContent === 'No player trivia feedback for November 2026 at <b>Bad</b> Pub.', empty && empty.textContent);
    var real = P.noteView({ wants_reply: true, has_ticket: false });
    check('wants a reply but no ticket was made: said so, no link', real.reply === 'Wants a reply (no ticket was made)' && real.href === '');

    section('7. hq.html and the menu');
    var HQ = readFile('venueplay/app/hq.html'), MENU = readFile('venueplay/app/vp-hq-menu.js');
    section('26 Dec: the REAL notCustomer from hq.html decides what is hidden (rule narrowed or widened = red here)');
    (function () {
      function one(n) { return (new RegExp('\\n  function ' + n + '\\([^\\n]*\\n').exec(HQ) || [''])[0]; }
      var src = (/\n  var VP_TEST_SLUG_RE = [^\n]*\n/.exec(HQ) || [''])[0] + ['testByName', 'isTest', 'isHouse', 'notCustomer'].map(one).join('');
      var NC = new Function('S', src + 'return notCustomer;')({ testFlag: { m1: true }, houseFlag: { h1: true } });
      var yes = [['Marked', 'marked-pub', 'm1'], ['House', 'house-pub', 'h1'], ['Test Alpha', 'test-alpha', 'a1'], ['test venue', 'x', 'a2'], ['Plain', 'test-pub', 'a3']];
      var no = [['Contest Hotel', 'contest-hotel', 'b1'], ['Greatest Pub', 'greatest-pub', 'b2'], ['Latest Club', 'latest-club', 'b3'], ['Attest Bar', 'attest-bar', 'b4'], ['The Mini Bar', 'the-mini-bar', 'b5']];
      var sees = function (r) { return r.map(function (x) { return [x[0], NC({ id: x[2], name: x[0], slug: x[1] })]; }); };
      check('hidden: a marked test, a house mark, Test Alpha, "test venue", a slug starting test', sees(yes).every(function (x) { return x[1] === true; }), sees(yes));
      check('not hidden: Contest Hotel, Greatest Pub, Latest Club, Attest Bar, a normal venue', sees(no).every(function (x) { return x[1] === false; }), sees(no));
    })();

    var nav = HQ.slice(HQ.indexOf('<div class="navpills" id="hqNav">'), HQ.indexOf('<!-- ============ VENUES ============ -->'));
    check('the Feedback tab is a button in #hqNav, not hidden', /<button data-pane="feedback">Feedback<\/button>/.test(nav));
    check('the pane is on the page, empty for the script to build', /<div id="paneFeedback" class="hidden"><\/div>/.test(HQ));
    check('hq.html loads vp-feedback-hq.js before the menu script', HQ.indexOf('<script src="vp-feedback-hq.js"></script>') > 0 && HQ.indexOf('<script src="vp-feedback-hq.js"></script>') < HQ.indexOf('<script src="vp-hq-menu.js"></script>'));
    check('goPane knows the pane and opens it', /var PANES=\[[^\]]*"feedback"/.test(HQ) && /if\(pane==="feedback" && window\.VPFeedbackHQ\) window\.VPFeedbackHQ\.open\(\);/.test(HQ));
    check('it is started with hq.html\'s own signed-in workerPost and venue list', /window\.VPFeedbackHQ\.init\(\{ post:workerPost, venues:function\(\)\{ return \(S\.venues\|\|\[\]\)\.map\(function\(v\)\{ return \{ id:v\.id, name:v\.name, slug:v\.slug, test:notCustomer\(v\) \}; \}\); \}, showTest:function\(\)\{ return !!S\.showTest; \} \}\)/.test(HQ));
    check('the menu puts Feedback in Support, after the help desk', /id: "support",\s+label: "Support",\s+panes: \["helpdesk", "feedback", "whatsnew", "privacy", "team"\]/.test(MENU));
    check('the page script asks nothing but /admin/feedback, and holds no Supabase client of its own', (PAGE_SRC.match(/H\.post\("([^"]+)"/g) || []).join() === 'H.post("/admin/feedback"' && PAGE_SRC.indexOf('supabase') < 0 && PAGE_SRC.indexOf('.from(') < 0);

    section('8. the reply link opens its ticket, even when the address bar already says it (review 936, S1 + S2)');
    /* The REAL vp-helpdesk-hq.js, started on a fake HQ: every box it asks for is a do-nothing stand-in, except the ones
       this needs to see: the Help desk tab it makes (its clicks are counted) and the Worker (its asks are kept). */
    var HD_CLICKS = 0, HD_ASKS = [], HD_MADE = [], HD_ON = {};
    var ANY = new Proxy(function () {}, {
      get: function (t, k) { if (k === 'then') return undefined; if (k === Symbol.toPrimitive) return function () { return ''; }; if (k === 'length') return 0; if (k === 'hidden') return false; return ANY; },
      set: function () { return true; }, apply: function () { return ANY; } });
    var hdDoc = {
      getElementById: function (i) {
        if (i === 'app') return { style: { display: 'block' } };
        for (var k = 0; k < HD_MADE.length; k++) if (HD_MADE[k].id === i) return HD_MADE[k];
        return i === 'hdTab' ? null : ANY; },
      createElement: function () { var e = { id: '', style: {}, setAttribute: function (k, v) { if (k === 'id') e.id = String(v); }, addEventListener: function () {},
        click: function () { if (e.id === 'hdTab') HD_CLICKS++; }, classList: ANY }; HD_MADE.push(e); return e; },
      querySelector: function () { return null; }, querySelectorAll: function () { return []; }, addEventListener: function () {}, hidden: false, body: ANY };
    var HDW = { document: hdDoc, location: { hash: '' }, navigator: {},
      addEventListener: function (t, f) { (HD_ON[t] = HD_ON[t] || []).push(f); },
      fetch: function (url, o) { HD_ASKS.push([String(url).replace(/^.*(\/admin\/)/, '$1'), JSON.parse((o && o.body) || '{}')]);
        return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve({ error: 'stand-in' }); } }); } };
    (new Function('window', 'setTimeout', 'setInterval', readFile('venueplay/app/vp-helpdesk-hq.js')))(HDW, function () {}, function () {});
    var HD = HDW.VPHelpdesk || {};
    async function settle() { for (var q = 0; q < 8; q++) await null; }   // the help desk asks the Worker after its token promise
    function ticketAsks() { return HD_ASKS.filter(function (x) { return x[0] === '/admin/help/get'; }).map(function (x) { return String(x[1].ticket_no); }); }
    check('the help desk started on the fake HQ: its tab is there and it listens for the address changing', HD_MADE.some(function (e) { return e.id === 'hdTab'; }) && (HD_ON.hashchange || []).length === 1, [HD_MADE.map(function (e) { return e.id; }), Object.keys(HD_ON)]);
    HDW.location.hash = '#helpdesk'; var c0 = HD_CLICKS; (HD_ON.hashchange || []).forEach(function (f) { f(); });
    check('"#helpdesk" typed or tapped after HQ is open shows the help desk (it used to do nothing)', HD_CLICKS === c0 + 1 && ticketAsks().length === 0, [HD_CLICKS - c0, ticketAsks()]);
    HDW.location.hash = '#help-1042'; (HD_ON.hashchange || []).forEach(function (f) { f(); }); await settle();
    check('"#help-1042" in the address bar opens ticket 1042', ticketAsks().join() === '1042', HD_ASKS);
    var oh = [HD.openHash && HD.openHash('#help-77'), HD.openHash && HD.openHash('#billing'), HD.openHash && HD.openHash('#help-x')]; await settle();
    check('openHash opens a ticket by its link, and refuses anything else', oh.join() === 'true,false,false' && ticketAsks().join() === '1042,77', [oh, HD_ASKS]);

    /* Now the Feedback page, with that help desk beside it. */
    var PUSHED = [];
    win.VPHelpdesk = HD; win.history = { pushState: function (s, t, u) { PUSHED.push(u); } };
    byId.fbVenue.value = ''; byId.fbVenue.fire('change'); await LAST; await null; await null;
    byId.fbGame.value = ''; byId.fbGame.fire('change'); await LAST; await null; await null;
    var link = kid(cards()[1] || El('div'), 'fbreply'), stopped = 0;
    function tap(a) { var ev = { preventDefault: function () { stopped++; } }; ((a && a.handlers.click) || []).forEach(function (f) { f.call(a, ev); }); }
    var asks0 = ticketAsks().length, clicks0 = HD_CLICKS;
    tap(link); await settle();
    check('tapping "ticket #1042" opens ticket 1042 in the help desk straight away', link && ticketAsks().slice(asks0).join() === '1042' && HD_CLICKS === clicks0 + 1, [ticketAsks(), HD_CLICKS - clicks0]);
    check('and the address bar still says #help-1042 (a refresh or Back finds it)', PUSHED.join() === '#help-1042' && stopped === 1, [PUSHED, stopped]);
    tap(link); await settle();
    check('tapping the same link again, with the address already #help-1042, opens it again (no hashchange needed)', ticketAsks().slice(asks0).join() === '1042,1042' && HD_CLICKS === clicks0 + 2, ticketAsks());
    FAIL['vp_help_tickets:GET'] = 1;
    byId.fbRefresh.fire('click'); await LAST; await null; await null;
    var link2 = kid(cards()[1] || El('div'), 'fbreply'), clicks1 = HD_CLICKS, asks1 = ticketAsks().length;
    tap(link2); await settle();
    check('a ticket with no number: "ticket in the help desk" opens the help desk list', link2 && link2.getAttribute('href') === '#helpdesk' && HD_CLICKS === clicks1 + 1 && ticketAsks().length === asks1 && PUSHED[PUSHED.length - 1] === '#helpdesk', [link2 && link2.attrs, HD_CLICKS - clicks1, PUSHED]);
    win.VPHelpdesk = undefined; stopped = 0;
    tap(link);
    check('with no help desk script on the page the link is left to work as a plain link', stopped === 0);

    section('9. over 500 notes in a month: the newest 500, and the page says so (review 936, S3)');
    function many(month, n) { var t0 = Date.UTC(+month.slice(0, 4), +month.slice(5) - 1, 3, 2, 0);
      for (var i = 0; i < n; i++) { var at = new Date(t0 + i * 60000).toISOString(); note('c' + month + i, VENUE, 'trivia', 3, ['host'], 'note ' + i, at); } }
    many('2026-09', 501); many('2026-08', 500);
    var rc = await route({ month: '2026-09' });
    check('501 notes: notes_capped, and 500 of them come back', rc.status === 200 && rc.body.notes_capped === true && (rc.body.notes || []).length === 500, [rc.status, rc.body.notes_capped, (rc.body.notes || []).length]);
    check('the 500 are the newest: note 500 first, note 1 last, note 0 left out', (rc.body.notes || [])[0].note === 'note 500' && rc.body.notes[499].note === 'note 1', [(rc.body.notes || [])[0] && rc.body.notes[0].note, rc.body.notes && rc.body.notes[499] && rc.body.notes[499].note]);
    var r500 = await route({ month: '2026-08' });
    check('exactly 500 notes: not capped', r500.body.notes_capped === false && (r500.body.notes || []).length === 500, [r500.body.notes_capped, (r500.body.notes || []).length]);
    byId.fbMonth.value = '2026-09'; byId.fbMonth.fire('change'); await LAST; await null; await null;
    check('the page says it is showing the newest 500 and how to see the rest', byId.fbTotals.textContent.indexOf('Showing the newest 500 notes. Pick a venue or a game to see the rest.') > 0 && cards().length === 500, [byId.fbTotals.textContent, cards().length]);
    byId.fbMonth.value = '2026-08'; byId.fbMonth.fire('change'); await LAST; await null; await null;
    check('and says nothing of the kind at exactly 500', byId.fbTotals.textContent.indexOf('newest 500') < 0 && cards().length === 500, byId.fbTotals.textContent);
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(fails ? (fails + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
drainMicrotasks();
