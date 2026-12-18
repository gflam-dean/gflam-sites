/* CHANGE SETUP, ONE GAME AT A TIME (Dean, 17 Dec 2026: Mick at the Erica Hotel could not find trivia's rounds and questions once
   the setup wizard was done; rounds, questions, prizes, tickets, raffles and the members draw's over_max had no place to change).

     1. The Game settings tab (venueplay/app/settings.html, paintSetupRows lifted out and RUN): a Change setup row for each game
        the venue plays (setup_answers.games, else all five, in the house order), bingo left out where it is not open, the members
        draws row only for the owner or a manager with the draws right, and inside Your account the wizard opens over the whole page
     2. The button opens THAT game's part of the real wizard (venueplay/app/vp-gamesetup.js, VPGameSetup.change, run start "game")
        with the venue's SAVED game_prefs in every box, never the defaults over the top
     3. Save sends only what changed, for that game only (trivia rounds 3 -> 5 sends { rounds: 5 }); nothing else is lost, no
        other game and no setup_answers written; Cancel and Close write nothing
     4. Every game: musical bingo, bingo, raffles, members draws (by its id; over_max opens with the venue's own answer and is
        kept in setup_answers with every other answer intact)
     5. Who may: a host never sees it; a read that fails opens nothing
     6. Each console's settings panel (trivia, musical bingo, bingo, raffles, members draws) has the same Change setup button,
        from the same function, once however often the console paints

   The game Worker is a fake that merges game_prefs the way /host/game-prefs does, with the Worker's own key list
   (GAME_PREFS_KEYS and cleanGamePrefs lifted out of venueplay-game.js and RUN).
   Run from the repo root:  jsc tools/test-change-setup-17dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }

/* ---------------- a small DOM (the shape of tools/test-wizard-r10.js, plus classList) ---------------- */
function El(tag) {
  this.tagName = (tag || 'div').toUpperCase(); this.id = ''; this.className = ''; this.children = [];
  this.parentNode = null; this.style = {}; this.attrs = {}; this.textContent = ''; this.handlers = {};
  this.value = ''; this.checked = false; this.disabled = false; this.ownerDocument = null;
  var self = this;
  this.classList = {
    add: function (c) { if (!this.contains(c)) self.className = (self.className ? self.className + ' ' : '') + c; },
    remove: function (c) { self.className = self.className.split(/\s+/).filter(function (x) { return x && x !== c; }).join(' '); },
    contains: function (c) { return self.className.split(/\s+/).indexOf(c) >= 0; },
    toggle: function (c, on) { if (on === undefined) on = !this.contains(c); if (on) this.add(c); else this.remove(c); }
  };
}
Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
El.prototype.appendChild = function (k) { if (k.parentNode) k.parentNode.removeChild(k); this.children.push(k); k.parentNode = this; if (k.tagName === 'OPTION' && k.selected) this.value = k.value; else if (this.tagName === 'SELECT' && this.children.length === 1) this.value = k.value; return k; };
El.prototype.insertBefore = function (k, ref) { if (k.parentNode) k.parentNode.removeChild(k); var i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); k.parentNode = this; return k; };
El.prototype.removeChild = function (k) { var i = this.children.indexOf(k); if (i >= 0) this.children.splice(i, 1); k.parentNode = null; return k; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === 'style') this.style.cssText = String(v); };
El.prototype.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
El.prototype.addEventListener = function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); };
El.prototype.focus = function () {};
El.prototype.click = function () { if (this.disabled) return null; var out = null; (this.handlers.click || []).forEach(function (f) { out = f({ preventDefault: function () {}, stopPropagation: function () {} }); }); return out; };
function walk(el, fn) { if (fn(el)) return el; for (var i = 0; i < el.children.length; i++) { var r = walk(el.children[i], fn); if (r) return r; } return null; }
function each(el, fn) { fn(el); el.children.forEach(function (c) { each(c, fn); }); }
function all(el, fn) { var out = []; each(el, function (e) { if (fn(e)) out.push(e); }); return out; }
function raw(el) { var t = el.textContent || ''; el.children.forEach(function (c) { t += (/^(P|DIV|LI|H2|H3|UL|BUTTON|INPUT|SELECT|SPAN)$/.test(c.tagName) ? ' ' : '') + raw(c); }); return t; }
function seen(el) { return raw(el).replace(/\s+/g, ' ').trim(); }
async function settle() { for (var i = 0; i < 40; i++) await Promise.resolve(); }

var GAMING = readFile('venueplay/app/vp-gaming.js'), SETUPUSE = readFile('venueplay/app/vp-setupuse.js'), HELP = readFile('venueplay/app/vp-setup-help.js'), GS = readFile('venueplay/app/vp-gamesetup.js'), GAMEW = readFile('venueplay-backend/worker/venueplay-game.js');
var SETTINGS = readFile('venueplay/app/settings.html');
var NOW = Date.parse('2026-12-17T03:00:00Z');
var CALLS, PREFS, SAVED, STORE;

/* The Worker's own key list, run for real */
var wlift = GAMEW.slice(GAMEW.indexOf('const GAME_PREFS_MAX_CHARS'), GAMEW.indexOf('async function handleGamePrefs'));
var WK = (new Function(wlift + '; return { KEYS: GAME_PREFS_KEYS, clean: cleanGamePrefs };'))();

var HAVE = {
  trivia: { set_mode: 'mix', rounds: 3, count: 12, double_points: true, double_last: 4, time_s: 45, base_points: 200, speed_bonus: true, buzzer: false, prize_same: false, prize_weekly: true, prizes: ['Bar tab', 'Jug', 'Voucher'], prize_list: ['Bar tab', 'Jug', 'Voucher'], end_suspense: false, round_board: true },
  musical: { playlists: ['90s', 'aussie'], playlist: '90s', rounds: 4, prize_same: false, prize_weekly: false, prizes: ['', 'Voucher', 'Jug', 'Tab'], prize: 'Voucher', prize_none: [1], reveal: 'never', hits_only: false },
  bingo: { ticket_kind: 'paper', caller: true, rounds: 6, round_prizes: ['A', 'B', 'C', 'D', 'E', 'F'] },
  raffle: { raffles: 2, raffle_counts: [2, 1], raffle_prizes: [['Meat tray', 'Fuel'], ['Hamper']], raffle_weekly: [true, false], prizes_weekly: false, prizes: ['Meat tray', 'Fuel', 'Hamper'], time_to_present: 240 }
};
var DRAW = { id: 'D1', venue_id: 'V1', name: 'Thursday Members Draw', draw_time: '7:30pm', date_started: '2025-03-06', current_jackpot_cents: 99000, starting_amount_cents: 10000, increment_cents: 2500, max_jackpot_cents: 500000, archived_at: null };
var ANSWERS = { games: ['trivia', 'raffles', 'members'], venue_kind: 'pub', week: [{ day: 'thu', games: [{ game: 'trivia', start: '19:00' }, { game: 'members', start: '19:30' }] }], prize_bank: ['Bar tab'], members_over: 'second', review: 'done', setup: { trivia: 'done', raffles: 'done', members: 'done' } };

function page(over) {
  over = over || {};
  CALLS = []; SAVED = []; STORE = over.store || {}; PREFS = JSON.parse(JSON.stringify(over.prefs || HAVE));
  var body = new El('body');
  var document = { body: body, createElement: function (t) { var e = new El(t); e.ownerDocument = document; return e; },
    getElementById: function (id) { return walk(body, function (e) { return e.id === id; }); }, querySelector: function () { return null; } };
  body.ownerDocument = document;
  var storage = { getItem: function (k) { return k in STORE ? STORE[k] : null; }, setItem: function (k, v) { STORE[k] = String(v); } };
  var fetch = function (url, opts) {
    var u = String(url), c = { url: u, method: (opts && opts.method) || 'GET', body: opts && opts.body ? JSON.parse(opts.body) : null };
    CALLS.push(c);
    var st = 200, ans = { ok: true };
    var m = /\/host\/game-prefs\?venue_id=([^&]+)&game=(\w+)/.exec(u);
    if (m) ans = over.prefsReadFail ? (st = 503, { error: 'busy' }) : { game: m[2], prefs: WK.clean(m[2], PREFS[m[2]] || {}) };
    else if (/\/host\/game-prefs$/.test(u)) { var g = c.body.game; PREFS[g] = Object.assign({}, PREFS[g] || {}, WK.clean(g, c.body.prefs)); ans = { ok: true, game: g, prefs: PREFS[g] }; }
    else if (/\/host\/members\/settings$/.test(u)) ans = { ok: true };
    else if (/musical-library\.json$/.test(u)) ans = { playlists: [{ id: 'all-the-hits', name: 'All the hits' }, { id: 'pub-classics', name: 'Pub Classics' }, { id: '90s', name: '90s' }, { id: 'aussie', name: 'Aussie' }] };
    return Promise.resolve({ ok: st < 400, status: st, json: function () { return Promise.resolve(ans); } });
  };
  var client = { auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'TOKEN-1' } } }); } },
    from: function (t) { var b = { select: function () { return b; }, eq: function () { return b; }, order: function () { return b; },
      maybeSingle: function () { return Promise.resolve({ data: t === 'vp_venue_staff' ? { permissions: over.perms === undefined ? null : over.perms } : null }); },
      then: function (r) { return Promise.resolve({ data: t === 'vp_member_draws' ? (over.draws || [DRAW]) : t === 'vp_question_sets' ? [] : [] }).then(r); } }; return b; } };
  var window = { localStorage: storage, document: document, fetch: fetch, location: { reload: function () {} } };
  (new Function('window', 'document', GAMING))(window, document);
  (new Function('window', SETUPUSE))(window);
  (new Function('window', HELP))(window);
  (new Function('window', GS))(window);
  var ctx = { role: over.role || 'owner', isAdmin: !!over.isAdmin, user: { id: 'U1' },
    venue: Object.assign({ id: 'V1', name: 'The Test Arms', au_state: 'QLD', entity_type: 'for_profit' }, over.venue || {}),
    settings: over.noAnswers ? {} : { setup_answers: JSON.parse(JSON.stringify(over.answers || ANSWERS)) } };
  var ONSAVED = { n: 0 };
  var deps = { doc: document, storage: storage, fetch: fetch, client: client, now: NOW, ctx: ctx,
    saveSettings: function (id, patch) { SAVED.push({ id: id, patch: JSON.parse(JSON.stringify(patch)) }); return Promise.resolve({}); },
    onSaved: function () { ONSAVED.n++; } };
  return { doc: document, body: body, W: window, GS: window.VPGameSetup, H: window.VPSetupHelp, ctx: ctx, deps: deps, onSaved: ONSAVED };
}
function $(P, id) { return P.doc.getElementById(id); }
function T(P, id) { var e = $(P, id); return e ? seen(e) : ''; }
function posts(path) { return CALLS.filter(function (c) { return c.method === 'POST' && c.url.indexOf(path) >= 0; }); }
function lastPost(path) { var p = posts(path); return p.length ? p[p.length - 1].body : null; }
function srtj(o) { var r = {}; Object.keys(o || {}).sort().forEach(function (x) { r[x] = o[x]; }); return JSON.stringify(r); }
function row(P, key) { return walk($(P, 'vpGsBody'), function (e) { return e.getAttribute && e.getAttribute('data-key') === key; }); }
function segOn(P, key) { var r = row(P, key); var b = r && walk(r, function (e) { return e.tagName === 'BUTTON' && e.getAttribute('aria-pressed') === 'true' && e.getAttribute('data-value') != null; }); return b ? b.getAttribute('data-value') : null; }
function seg(P, key, val) { var r = row(P, key); var b = r && walk(r, function (e) { return e.tagName === 'BUTTON' && e.getAttribute('data-value') === String(val); }); if (!b) throw new Error('no ' + key + '=' + val); b.click(); }
function box(P, id, v) { var e = $(P, id); if (!e) throw new Error('no box ' + id); e.value = String(v); (e.handlers.input || []).forEach(function (f) { f(); }); (e.handlers.change || []).forEach(function (f) { f(); }); }
function lift(src, name) {
  var i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  var d = 0, k = src.indexOf('{', i);
  do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0 && k < src.length);
  return src.slice(i, k) + '\n';
}
var DASH = /[–—]/;

(async function () {
  var P, out, before;

  section('1. THE GAME SETTINGS TAB: a Change setup row per game the venue plays (settings.html paintSetupRows, RUN)');
  var paintSrc = lift(SETTINGS, 'paintSetupRows'), gsSrc = lift(SETTINGS, 'setupGS');
  check('settings.html has paintSetupRows and setupGS, and paints it once the venue is in', !!paintSrc && !!gsSrc && /\$\("body"\)\.classList\.remove\("hidden"\);\s*paintSetupRows\(ctx\);/.test(SETTINGS));
  check('settings.html loads vp-setup-help.js and vp-gamesetup.js', /<script src="vp-setup-help\.js"><\/script>\s*<script src="vp-gamesetup\.js"><\/script>/.test(SETTINGS));
  check('the section and its card are on the page, hidden until a row shows', /<section class="sec hidden" id="secSetup">[\s\S]{0,120}<div id="setupRows"><\/div>/.test(SETTINGS));
  /* runs paintSetupRows on a small page holding secSetup and setupRows */
  async function paintFor(P, embedParent) {
    var sec = P.doc.createElement('section'); sec.id = 'secSetup'; sec.className = 'sec hidden';
    var rows = P.doc.createElement('div'); rows.id = 'setupRows'; sec.appendChild(rows); P.body.appendChild(sec);
    var VPf = { getClient: function () { return P.deps.client; }, saveSettings: P.deps.saveSettings, refresh: function () { return Promise.resolve(null); } };
    var win = { VPGameSetup: P.GS, VPSetupHelp: P.H, parent: null };
    win.parent = embedParent || win;
    var fns = new Function('window', 'document', '$', 'VP', 'VPSetupHelp', 'EMBED', 'tellHeight', gsSrc + paintSrc + 'return { setupGS: setupGS, paint: paintSetupRows };')(
      win, P.doc, function (id) { return P.doc.getElementById(id); }, VPf, P.H, !!embedParent, function () {});
    fns.paint(P.ctx); await settle();
    return { sec: sec, rows: rows, fns: fns, win: win };
  }
  function shownRows(S) { return S.rows.children.filter(function (r) { return !r.classList.contains('hidden'); }); }
  P = page(); var S = await paintFor(P);
  var games = shownRows(S).map(function (r) { return r.getAttribute('data-game'); });
  check('one row per game the venue said it plays, in the house order: trivia, raffles, members draws', games.join() === 'trivia,raffles,members' && !S.sec.classList.contains('hidden'), games);
  var tRow = shownRows(S)[0];
  check('each row: the game\'s name, what can be changed, and a Change setup button', seen(tRow).indexOf('Trivia Rounds a night, questions a round and prizes. Change setup') === 0 && !!walk(tRow, function (e) { return e.tagName === 'BUTTON' && e.textContent === 'Change setup'; }), seen(tRow));
  check('the row words have no em or en dashes and say "venueplay" only in lowercase', shownRows(S).every(function (r) { return !DASH.test(seen(r)) && !/VenuePlay|Venueplay/.test(seen(r)); }));
  P = page({ answers: { venue_kind: 'pub' } }); S = await paintFor(P);
  games = shownRows(S).map(function (r) { return r.getAttribute('data-game'); });
  check('no games recorded: all five, in the order trivia, musical bingo, bingo, raffles, members draws', games.join() === 'trivia,musical,bingo,raffles,members', games);
  P = page({ answers: { venue_kind: 'pub' }, venue: { au_state: 'SA' } }); S = await paintFor(P);
  games = shownRows(S).map(function (r) { return r.getAttribute('data-game'); });
  check('an SA pub (bingo not open to it) never sees a bingo row', games.indexOf('bingo') < 0 && games.length === 4, games);
  P = page({ role: 'manager', perms: { draws_raffles: false, advertising: true } }); S = await paintFor(P);
  games = shownRows(S).map(function (r) { return r.getAttribute('data-game'); });
  check('a manager without the draws right: no members draws row (the Worker would refuse it), the games still there', games.join() === 'trivia,raffles', games);
  P = page({ role: 'manager', perms: { draws_raffles: true } }); S = await paintFor(P);
  check('a manager with the draws right: the members draws row too', shownRows(S).map(function (r) { return r.getAttribute('data-game'); }).join() === 'trivia,raffles,members');
  P = page({ role: 'admin', isAdmin: true }); S = await paintFor(P);
  check('HQ viewing the venue: the game rows, never members draws (only the venue\'s owner or manager may)', shownRows(S).map(function (r) { return r.getAttribute('data-game'); }).join() === 'trivia,raffles');
  var parentGS = { change: function () {}, marker: 'parent' };
  P = page(); S = await paintFor(P, { VPGameSetup: parentGS });
  check('inside Your account the wizard is the account page\'s own (it opens over the whole page, never inside the frame)', S.fns.setupGS() === parentGS);

  section('2. THE BUTTON OPENS THAT GAME WITH ITS SAVED SETTINGS (trivia rounds 3, 12 a round, their prizes)');
  P = page(); S = await paintFor(P);
  CALLS = [];
  walk(shownRows(S)[0], function (e) { return e.tagName === 'BUTTON'; }).click(); await settle();
  check('the trivia screen opens, titled for a change, with Save and Cancel', T(P, 'vpGsTitle') === 'Change your trivia setup' && T(P, 'vpGsSave') === 'Save' && T(P, 'vpGsCancel') === 'Cancel', [T(P, 'vpGsTitle'), T(P, 'vpGsSave')]);
  check('rounds and questions show THEIR 3 and 12, never the defaults', $(P, 'vpGsIn_rounds').value === '3' && $(P, 'vpGsIn_count').value === '12', [$(P, 'vpGsIn_rounds').value, $(P, 'vpGsIn_count').value]);
  check('their prizes, double points with 4, 45 seconds and 200 points are in the boxes', $(P, 'vpGsIn_prizes_0').value === 'Bar tab' && $(P, 'vpGsIn_prizes_2').value === 'Voucher' && segOn(P, 'double_points') === 'true' && $(P, 'vpGsIn_double_last').value === '4' && $(P, 'vpGsIn_time_s').value === '45' && $(P, 'vpGsIn_base_points').value === '200', [$(P, 'vpGsIn_prizes_0').value, segOn(P, 'double_points')]);
  check('round prizes and same prizes every week are asked (with their answers)', segOn(P, 'prize_same') === 'false' && segOn(P, 'prize_weekly') === 'true', [segOn(P, 'prize_same'), segOn(P, 'prize_weekly')]);
  check('nothing written just by opening it', posts('/host/').length === 0 && SAVED.length === 0);
  check('a hidden-for-now question is still not asked (picture questions, prize swaps)', !row(P, 'picture_round') && !row(P, 'prize_swaps'));
  check('nothing after the game: no "check another game" step, no step counter of other games', !/game 1 of/.test(T(P, 'vpGsCount')) && T(P, 'vpGsCount') === 'Trivia', T(P, 'vpGsCount'));

  section('3. SAVE SENDS ONLY WHAT CHANGED, FOR THAT GAME (rounds 3 -> 5)');
  before = JSON.parse(JSON.stringify(PREFS));
  box(P, 'vpGsIn_rounds', 5); await settle();
  CALLS = []; out = $(P, 'vpGsSave').click(); await settle();
  var sent = lastPost('/host/game-prefs');
  check('one save, for trivia, holding the rounds and the prize places that follow them', posts('/host/game-prefs').length === 1 && sent.game === 'trivia' && sent.prefs.rounds === 5, sent);
  check('no key the screen did not show is sent (the end-of-night switches, set_mode, prize_list unchanged)', sent && !('end_suspense' in sent.prefs) && !('round_board' in sent.prefs) && !('set_mode' in sent.prefs) && !('count' in sent.prefs) && !('time_s' in sent.prefs), sent && Object.keys(sent.prefs));
  check('rounds 5 is saved', PREFS.trivia.rounds === 5);
  var keptT = Object.keys(before.trivia).filter(function (k) { return k !== 'rounds' && k !== 'prizes' && k !== 'prize_list' && k !== 'prize_none'; }).every(function (k) { return JSON.stringify(PREFS.trivia[k]) === JSON.stringify(before.trivia[k]); });
  check('every other trivia setting is exactly as it was (12 a round, double points, 45 s, 200 points, the end-of-night switches)', keptT && PREFS.trivia.count === 12 && PREFS.trivia.end_suspense === false, PREFS.trivia);
  check('their three prizes are kept', JSON.stringify((PREFS.trivia.prizes || []).filter(function (x) { return x; })) === '["Bar tab","Jug","Voucher"]', PREFS.trivia.prizes);
  check('no other game is touched', ['musical', 'bingo', 'raffle'].every(function (g) { return JSON.stringify(PREFS[g]) === JSON.stringify(before[g]); }));
  check('setup_answers is not written (nothing in it changed)', SAVED.length === 0, SAVED);
  check('the screen closes, the row says Saved.', !$(P, 'vpGs') && /Saved\./.test(seen(shownRows(S)[0])), seen(shownRows(S)[0]));
  check('what was sent is all kept by the Worker', srtj(WK.clean('trivia', sent.prefs)) === srtj(sent.prefs));
  /* clicked straight through */
  P = page(); CALLS = [];
  out = P.GS.change('trivia', P.deps); await settle();
  $(P, 'vpGsSave').click(); await settle();
  check('Save with nothing changed: nothing sent', posts('/host/').length === 0 && (await out) === 'saved' && P.onSaved.n === 1);
  P = page(); out = P.GS.change('trivia', P.deps); await settle();
  box(P, 'vpGsIn_rounds', 7); $(P, 'vpGsCancel').click(); await settle();
  check('Cancel: closed, nothing sent, onSaved not called', (await out) === 'closed' && !$(P, 'vpGs') && posts('/host/').length === 0 && P.onSaved.n === 0);
  P = page({ answers: { games: ['trivia', 'musical', 'bingo'], venue_kind: 'pub' } }); out = P.GS.change('trivia', P.deps); await settle();
  box(P, 'vpGsIn_count', 20); CALLS = []; $(P, 'vpGsClose').click(); await settle();
  check('Close (games never set up): closed, nothing sent, no defaults written for the other games, setup_answers untouched', (await out) === 'closed' && posts('/host/').length === 0 && SAVED.length === 0, [posts('/host/'), SAVED]);
  P = page(); out = P.GS.change('trivia', P.deps); await settle(); box(P, 'vpGsIn_count', 20); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('questions a round 12 -> 20: { count: 20 } alone', JSON.stringify(lastPost('/host/game-prefs').prefs) === '{"count":20}' && PREFS.trivia.rounds === 3, lastPost('/host/game-prefs'));

  section('4. EVERY GAME OPENS WITH ITS OWN SETTINGS AND SAVES ONLY ITS OWN KEYS');
  P = page(); out = P.GS.change('musical', P.deps); await settle();
  var mpick = all($(P, 'vpGsIn_playlists'), function (e) { return e.getAttribute && e.getAttribute('aria-checked') === 'true'; }).map(function (e) { return e.getAttribute('data-id'); });
  check('musical bingo: their music, 4 rounds, the same prizes every week No, their prizes', mpick.join() === '90s,aussie' && $(P, 'vpGsIn_rounds').value === '4' && segOn(P, 'prize_weekly') === 'false' && $(P, 'vpGsIn_prizes_3').value === 'Tab', [mpick, $(P, 'vpGsIn_rounds').value, segOn(P, 'prize_weekly')]);
  seg(P, 'prize_weekly', 'true'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('musical bingo: same prizes every week Yes saves { prize_weekly: true } alone, to musical', lastPost('/host/game-prefs').game === 'musical' && JSON.stringify(lastPost('/host/game-prefs').prefs) === '{"prize_weekly":true}' && PREFS.musical.rounds === 4 && PREFS.musical.reveal === 'never', lastPost('/host/game-prefs'));
  P = page(); out = P.GS.change('bingo', P.deps); await settle();
  check('bingo: paper tickets, real balls, 6 games, their prizes', segOn(P, 'ticket_kind') === 'paper' && segOn(P, 'caller') === 'true' && $(P, 'vpGsIn_rounds').value === '6' && $(P, 'vpGsIn_round_prizes_5').value === 'F', [segOn(P, 'ticket_kind'), segOn(P, 'caller'), $(P, 'vpGsIn_rounds').value]);
  seg(P, 'caller', 'false'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  var bs = lastPost('/host/game-prefs');
  check('bingo: we draw saves caller false, to bingo; games a night and prizes kept', bs && bs.game === 'bingo' && bs.prefs.caller === false && !('rounds' in bs.prefs) && !('ticket_kind' in bs.prefs) && PREFS.bingo.rounds === 6 && PREFS.bingo.round_prizes.join() === 'A,B,C,D,E,F', bs);
  P = page(); out = P.GS.change('raffles', P.deps); await settle();
  check('raffles: 2 raffles, their prizes, 240 seconds kept', $(P, 'vpGsIn_raffles').value === '2' && $(P, 'vpGsRafP_0_1').value === 'Fuel' && $(P, 'vpGsRafP_1_0').value === 'Hamper' && $(P, 'vpGsIn_time_to_present').value === '240');
  box(P, 'vpGsIn_time_to_present', 300); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('raffles: 5 minutes to claim saves { time_to_present: 300 } alone, to raffle', lastPost('/host/game-prefs').game === 'raffle' && JSON.stringify(lastPost('/host/game-prefs').prefs) === '{"time_to_present":300}' && JSON.stringify(PREFS.raffle.raffle_prizes) === JSON.stringify(HAVE.raffle.raffle_prizes), lastPost('/host/game-prefs'));
  P = page(); out = P.GS.change('raffles', P.deps); await settle();
  box(P, 'vpGsIn_raffles', 3); await settle(); box(P, 'vpGsRafP_2_0', 'Voucher'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('raffles: a third raffle saved, the first two raffles\' prizes kept', PREFS.raffle.raffles === 3 && JSON.stringify(PREFS.raffle.raffle_prizes.slice(0, 2)) === JSON.stringify(HAVE.raffle.raffle_prizes) && PREFS.raffle.raffle_prizes[2][0] === 'Voucher', PREFS.raffle);

  section('5. MEMBERS DRAWS: THEIR DRAW BY ITS ID, AND OVER_MAX FROM SETUP_ANSWERS');
  P = page(); out = P.GS.change('members', P.deps); await settle();
  check('their draw: name, 7:30pm, jackpot, the most it reaches', $(P, 'vpGsIn_name').value === 'Thursday Members Draw' && $(P, 'vpGsIn_draw_time').value === '19:30' && $(P, 'vpGsIn_current_jackpot_cents').value === '990' && $(P, 'vpGsIn_max_jackpot_cents').value === '5000', [$(P, 'vpGsIn_name').value, $(P, 'vpGsIn_max_jackpot_cents').value]);
  check('once it hits the most: THEIR answer (Another draw), not the default', segOn(P, 'over_max') === 'second', segOn(P, 'over_max'));
  check('no "set it up later" link on a change', !$(P, 'vpGsLater'));
  box(P, 'vpGsIn_increment_cents', '30'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('only the weekly growth sent, to THEIR draw by its id', srtj(lastPost('/host/members/settings')) === srtj({ draw_id: 'D1', increment_cents: 3000 }), lastPost('/host/members/settings'));
  check('no game_prefs written, setup_answers untouched (over_max not changed)', posts('/host/game-prefs').length === 0 && SAVED.length === 0);
  P = page(); out = P.GS.change('members', P.deps); await settle();
  seg(P, 'over_max', 'none'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  var sa = SAVED.length ? SAVED[SAVED.length - 1].patch.setup_answers : null;
  check('over_max Not added: kept in setup_answers.members_over', sa && sa.members_over === 'none', sa);
  check('and every other setup answer is still there (games, week, prize bank, review)', sa && JSON.stringify(sa.games) === JSON.stringify(ANSWERS.games) && JSON.stringify(sa.week) === JSON.stringify(ANSWERS.week) && JSON.stringify(sa.prize_bank) === JSON.stringify(ANSWERS.prize_bank) && sa.review === 'done', sa);
  check('nothing sent to the draw (nothing in it changed)', posts('/host/members/settings').length === 0, posts('/host/members/settings'));
  P = page({ noAnswers: true }); out = P.GS.change('members', P.deps); await settle();
  seg(P, 'over_max', 'none'); $(P, 'vpGsSave').click(); await settle();
  check('setup_answers never read: over_max is not written over them (nothing lost)', SAVED.length === 0 && (await out) === 'saved', SAVED);
  P = page({ draws: [] }); out = P.GS.change('members', P.deps); await settle();
  box(P, 'vpGsIn_name', 'Friday Members Draw'); CALLS = []; $(P, 'vpGsSave').click(); await settle();
  check('no draw yet: the new draw is made for the venue', lastPost('/host/members/settings') && lastPost('/host/members/settings').venue_id === 'V1' && lastPost('/host/members/settings').name === 'Friday Members Draw' && !lastPost('/host/members/settings').draw_id, lastPost('/host/members/settings'));

  section('6. WHO MAY, AND A READ THAT FAILS');
  /* what a change answered once everything has settled ("pending": it opened a screen and is waiting on it) */
  async function answerOf(p) { var a = 'pending'; p.then(function (v) { a = v; }); await settle(); return a; }
  P = page({ role: 'host' });
  out = await answerOf(P.GS.change('trivia', P.deps));
  check('a host: nothing opens', out === 'none' && !$(P, 'vpGs'), out);
  P = page({ role: 'manager', perms: { draws_raffles: false } });
  out = await answerOf(P.GS.change('members', P.deps));
  check('a manager without the draws right: members draws do not open', out === 'none' && !$(P, 'vpGs'), out);
  P = page({ prefsReadFail: true });
  out = await answerOf(P.GS.change('trivia', P.deps));
  check('the saved settings could not be read: nothing opens (it would show defaults and save them)', out === 'unread' && !$(P, 'vpGs') && posts('/host/').length === 0, out);

  section('7. EACH CONSOLE\'S SETTINGS PANEL: THE SAME CHANGE SETUP, FROM THE SAME FUNCTION');
  var CONSOLES = [['venueplay/app/trivia/host.html', 'triviaAdv', 'trivia'], ['venueplay/app/musical/host.html', 'musicalAdv', 'musical'], ['venueplay/app/index.html', 'bingoAdv', 'bingo'],
    ['venueplay/app/raffle/host.html', 'raffleAdv', 'raffles'], ['venueplay/app/members/host.html', 'membersAdv', 'members']];
  CONSOLES.forEach(function (c) {
    var src = readFile(c[0]);
    /* since 18 Dec 2026 each console also passes busy (a game is on: no reload under it), held in tools/test-games-audit-18dec.js */
    var call = 'VPGameSetup.changeLink(document.querySelector("#' + c[1] + ' .vp-adv-body"), "' + c[2] + '", { onSaved:function(){ location.reload(); }, busy:';
    var n = src.split(call).length - 1;
    var panel = new RegExp('<details class="vp-adv" id="' + c[1] + '">[\\s\\S]{0,400}?<div class="vp-adv-body">').test(src);
    check(c[0].replace('venueplay/app/', '') + ': its settings panel (#' + c[1] + ') gets the Change setup button for ' + c[2] + ', once', n === 1 && panel && /<script src="(\.\.\/)?vp-gamesetup\.js"><\/script>/.test(src), [n, panel]);
  });
  P = page(); var panel = P.doc.createElement('div'); P.body.appendChild(panel);
  P.GS.changeLink(panel, 'trivia', P.deps); P.GS.changeLink(panel, 'trivia', P.deps); await settle();
  var links = all(panel, function (e) { return /vpgs-change/.test(e.className); });
  check('painted twice, one button; shown to the owner', links.length === 1 && links[0].style.display === '' && T(P, 'vpChange_trivia') === 'Change setup');
  check('its line says what it changes, in lowercase game words, no dashes', /^Change what you picked when you set up trivia: rounds a night, questions a round and prizes\.$/.test(seen(links[0].children[0])) && !DASH.test(seen(links[0])), seen(links[0].children[0]));
  CALLS = []; $(P, 'vpChange_trivia').click(); await settle();
  check('the console button opens the same trivia screen, with their 3 rounds', T(P, 'vpGsTitle') === 'Change your trivia setup' && $(P, 'vpGsIn_rounds').value === '3');
  box(P, 'vpGsIn_rounds', 5); $(P, 'vpGsSave').click(); await settle();
  check('saved from the console: rounds 5, and the console is told (it reloads to take them)', PREFS.trivia.rounds === 5 && PREFS.trivia.count === 12 && P.onSaved.n === 1);
  P = page({ role: 'host' }); panel = P.doc.createElement('div'); P.body.appendChild(panel);
  P.GS.changeLink(panel, 'bingo', P.deps); await settle();
  check('a host at the bingo console never sees it', all(panel, function (e) { return /vpgs-change/.test(e.className); })[0].style.display === 'none');
  P = page({ role: 'manager', perms: { draws_raffles: false } }); panel = P.doc.createElement('div'); P.body.appendChild(panel);
  P.GS.changeLink(panel, 'members', P.deps); P.GS.changeLink(panel, 'raffles', P.deps); await settle();
  var shownL = all(panel, function (e) { return /vpgs-change/.test(e.className) && e.style.display !== 'none'; }).map(function (e) { return e.getAttribute('data-game'); });
  check('a manager without the draws right: raffles yes (a game setting), members draws no', shownL.join() === 'raffles', shownL);

  section('7b. NEVER UNDER A RUNNING GAME (live games audit S2, 18 Dec 2026)');
  var GAME_ON = true;
  P = page(); panel = P.doc.createElement('div'); P.body.appendChild(panel);
  var bdeps = Object.assign({}, P.deps, { busy: function () { return GAME_ON; } });
  P.GS.changeLink(panel, 'trivia', bdeps); await settle();
  CALLS = []; var bout = $(P, 'vpChange_trivia').click(); await settle();
  var bline = seen(all(panel, function (e) { return e.getAttribute && e.getAttribute('role') === 'status'; })[0]);
  check('a game on: Change setup opens nothing, reads nothing, and the line says why and what to do', !$(P, 'vpGs') && CALLS.length === 0 && P.onSaved.n === 0 &&
    bline === P.GS.BUSY_WORDS && /End game/.test(bline) && /restarts this page/.test(bline) && !DASH.test(bline), [bline, CALLS.length]);
  check('the click answers "busy"', (await bout) === 'busy');
  GAME_ON = false; $(P, 'vpChange_trivia').click(); await settle();
  check('the game over: the same button opens the trivia setup', T(P, 'vpGsTitle') === 'Change your trivia setup');
  GAME_ON = true; box(P, 'vpGsIn_rounds', 4); $(P, 'vpGsSave').click(); await settle();
  check('a game started while it was open: saved, and the page is NOT reloaded under it', PREFS.trivia.rounds === 4 && P.onSaved.n === 0, [PREFS.trivia, P.onSaved.n]);
  P = page(); out = await answerOf(P.GS.change('trivia', Object.assign({}, P.deps, { busy: function () { throw new Error('x'); } })));
  check('a busy answer that throws counts as no game (the button still works)', T(P, 'vpGsTitle') === 'Change your trivia setup', out);

  section('7c. AFTER THE GAME (reviews r1 and r2, 18 Dec 2026): the line goes, a save made mid-game never reloads the night, the first-time setup waits too');
  var TIMERS = [], tick = function () { var t = TIMERS; TIMERS = []; t.forEach(function (f) { f(); }); };
  var fakeTimer = function (f) { TIMERS.push(f); return TIMERS.length; };
  GAME_ON = true;
  P = page(); panel = P.doc.createElement('div'); P.body.appendChild(panel);
  var tdeps = Object.assign({}, P.deps, { busy: function () { return GAME_ON; }, setTimeout: fakeTimer });
  P.GS.changeLink(panel, 'trivia', tdeps); await settle();
  $(P, 'vpChange_trivia').click(); await settle(); $(P, 'vpChange_trivia').click(); await settle(); $(P, 'vpChange_trivia').click(); await settle();
  var sline = function () { return seen(all(panel, function (e) { return e.getAttribute && e.getAttribute('role') === 'status'; })[0]); };
  check('three taps while a game is on: one timer waits for the line, not three', TIMERS.length === 1, TIMERS.length);
  tick(); await settle();
  check('the "A game is on" line stays while the game is on', sline() === P.GS.BUSY_WORDS, sline());
  GAME_ON = false; tick(); await settle();
  check('End game: the "A game is on" line goes by itself, and nothing is left waiting', sline() === '' && TIMERS.length === 0, [sline(), TIMERS.length]);
  /* A save that ends while a game is on (opened just before a reloaded console restored its game). The console's busy() goes false
     at the WIN on bingo (won), musical (full house) and members (claimed): a reload then sent to_ads and took the winner off the TV
     (review r2). So such a save never reloads the page: it says when it starts. Run with the bingo console's real busy rule. */
  var IDXSRC = readFile('venueplay/app/index.html');
  function liftF(src, n) { var a = src.indexOf('function ' + n + '('); if (a < 0) return ''; var d = 0, k = src.indexOf('{', a); do { if (src[k] === '{') d++; else if (src[k] === '}') d--; k++; } while (d > 0); return src.slice(a, k) + '\n'; }
  var BG = { status: 'setup', won: false };
  var bingoBusy = new Function('G', liftF(IDXSRC, 'bingoGameOn') + liftF(IDXSRC, 'bingoOpen') + liftF(IDXSRC, 'bingoBusy') + 'return bingoBusy;')(BG);
  P = page(); panel = P.doc.createElement('div'); P.body.appendChild(panel); TIMERS = [];
  P.GS.changeLink(panel, 'bingo', Object.assign({}, P.deps, { busy: bingoBusy, setTimeout: fakeTimer })); await settle();
  $(P, 'vpChange_bingo').click(); await settle();
  check('CONTROL: no bingo game yet, Change setup opens', !!$(P, 'vpGs'));
  BG.status = 'running'; $(P, 'vpGsSave').click(); await settle();
  check('the bingo game started while it was open: saved, no reload, and the line says it starts the next time this page opens',
    P.onSaved.n === 0 && sline2(panel) === P.GS.SAVED_LATER_WORDS && /next time you open this page/.test(P.GS.SAVED_LATER_WORDS) && !DASH.test(P.GS.SAVED_LATER_WORDS), [sline2(panel), P.onSaved.n]);
  BG.won = true; for (var w = 0; w < 5; w++) { tick(); await settle(); }
  check('the WIN (Finish game: won, the winner on the TV): still no reload, so nothing sends the TV to the ads', P.onSaved.n === 0, P.onSaved.n);
  BG.status = 'setup'; BG.won = false; for (w = 0; w < 5; w++) { tick(); await settle(); }
  check('End game too: no reload, ever, for a save held by a game; nothing left waiting', P.onSaved.n === 0 && TIMERS.length === 0, [P.onSaved.n, TIMERS.length]);
  function sline2(pn) { return seen(all(pn, function (e) { return e.getAttribute && e.getAttribute('role') === 'status'; })[0]); }
  var FIRST = JSON.parse(JSON.stringify(ANSWERS)); FIRST.setup.trivia = 'later';
  P = page({ answers: FIRST }); GAME_ON = true;
  out = await answerOf(P.GS.firstOpen('trivia', Object.assign({}, P.deps, { busy: function () { return GAME_ON; } })));
  check('the first-time setup does not pop up over a running game (and is not marked shown)', out === 'busy' && !$(P, 'vpGs') && SAVED.length === 0, [out, SAVED.length]);
  GAME_ON = false; TIMERS = [];
  out = await answerOf(P.GS.firstOpen('trivia', Object.assign({}, P.deps, { busy: function () { return GAME_ON; }, setTimeout: fakeTimer })));
  check('no game on: it opens as before', !!$(P, 'vpGs'), out);
  GAME_ON = true; $(P, 'vpGsSave').click(); await settle(); GAME_ON = false; for (w = 0; w < 5; w++) { tick(); await settle(); }
  check('the first-time setup saved after a game came back on: no reload, then or after', P.onSaved.n === 0 && TIMERS.length === 0, [P.onSaved.n, TIMERS.length]);
  P = page({ answers: FIRST }); GAME_ON = false;
  out = await answerOf(P.GS.firstOpen('trivia', Object.assign({}, P.deps, { busy: function () { return GAME_ON; } })));
  check('CONTROL: the first-time setup opens with its Play now button', !!$(P, 'vpGsPlayNow'), out);
  GAME_ON = true; $(P, 'vpGsPlayNow').click(); await settle(); GAME_ON = false; await settle();
  check('Play now (the defaults) pressed after a game came back on: saved, no reload under the night (review r3)', P.onSaved.n === 0, P.onSaved.n);
  [['venueplay/app/trivia/host.html', 'trivia'], ['venueplay/app/musical/host.html', 'musical'], ['venueplay/app/index.html', 'bingo'], ['venueplay/app/raffle/host.html', 'raffles'], ['venueplay/app/members/host.html', 'members']].forEach(function (c) {
    var src = readFile(c[0]);
    check(c[0].replace('venueplay/app/', '') + ': the first-time setup is told when the game is on (busy)', src.indexOf('VPGameSetup.firstOpen("' + c[1] + '", { onSaved:function(){ location.reload(); }, busy:') > 0);
  });

  section('8. OVER_MAX AND THE WORDS');
  var om = P.H.byKey('members').settings.filter(function (s) { return s.key === 'over_max'; })[0];
  check('over_max stays setupOnly (kept in setup_answers, never sent to the draw), and is asked in the members change', om && om.setupOnly === true);
  check('the change words have no em or en dashes and lowercase game names', Object.keys(P.GS.CHANGE_WORDS).every(function (k) { return !DASH.test(P.GS.CHANGE_WORDS[k]); }) && !/Musical Bingo|Members Draws/.test(JSON.stringify(P.GS.CHANGE_WORDS)));

  if (bad) { print('\n' + (ran - bad) + ' of ' + ran + ' checks pass'); throw new Error(bad + ' check(s) failed'); }
  print('\nALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('ERROR ' + (e && e.stack || e)); throw e; });
