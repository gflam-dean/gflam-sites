/* "FIRST GAME IN 60 SECONDS", CHANGE 1: A "TRY IT NOW" BUTTON ON THE GAME PICKER (INBOX 850, 26 Nov 2026), RUN.

   A new venue that has never played a real game and never played the demo sees one big button above the games:
   /app/try.html?mode=player&n=1&auto=1. Anyone else sees nothing, and the picker's own markup does not change.

   1. Who sees it: an owner or manager of a venue with no real game ever and no demo played on this device. Never HQ
      (View as), never a suspended venue, never a host login, never a venue that has run trivia or musical bingo
      (the venue row's last_trivia_at / last_musical_at), never one with a real session of any game (the database
      read, demo sessions left out), never one that has played the demo here (vpDemoPlayed-<venue id>).
   2. A read that fails shows nothing (fail closed): a venue's console is never changed by a read that did not work.
   3. The button is a plain link to the one fixed address, no number or name in it, no price, no offer word.
   4. /app wires it in additively: one hidden block above the picker, the picker's own markup is byte for byte the
      same as before, and nothing is stored or written by showing it.

   Run from the repo root:  jsc tools/test-first60-850-1-trynow.js */
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300))); fails++; } }
function section(t) { print(''); print(t); }
var window = {}; var document = undefined;
var APP = readFile('venueplay/app/index.html');
var SRC = ''; try { SRC = readFile('venueplay/app/vp-trynow.js'); } catch (e) { SRC = ''; }
check('venueplay/app/vp-trynow.js exists', SRC.length > 200, SRC.length);
if (SRC) load('venueplay/app/vp-trynow.js');
var T = window.VPTryNow;
check('it exposes wants, check and URL', !!(T && T.wants && T.check && T.URL), T && Object.keys(T));
function store(o) { return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; }, setItem: function () { throw new Error('nothing may be written'); }, removeItem: function () { throw new Error('nothing may be removed'); } }; }
function ctx(over) { var c = { role: 'owner', isAdmin: false, venue: { id: 'V1', status: 'active', last_trivia_at: null, last_musical_at: null } }; for (var k in (over || {})) { if (k === 'venue') { for (var j in over.venue) c.venue[j] = over.venue[j]; } else c[k] = over[k]; } return c; }
function client(rows, fail, log) { return { from: function (t) { var b = { _t: t, _f: [] }; b.select = function (c) { b._c = c; return b; }; b.eq = function (k, v) { b._f.push(['eq', k, v]); return b; }; b.neq = function (k, v) { b._f.push(['neq', k, v]); return b; }; b.limit = function () { return b; }; b.then = function (ok, no) { if (log) log.push({ table: b._t, filters: b._f }); return (fail ? Promise.resolve({ error: { message: 'x' } }) : Promise.resolve({ data: rows })).then(ok, no); }; return b; } }; }
var finishedAll = false;

async function main() {
  section('1. WHO SEES IT');
  check('the address is the one fixed demo address', T.URL === '/app/try.html?mode=player&n=1&auto=1', T.URL);
  check('a new venue, owner: wanted before the database read', T.wants(ctx(), store({})) === true);
  check('a manager too', T.wants(ctx({ role: 'manager' }), store({})) === true);
  check('a host login does not see it', T.wants(ctx({ role: 'host' }), store({})) === false);
  check('HQ viewing a venue never sees it (it would start a demo on that venue)', T.wants(ctx({ isAdmin: true }), store({})) === false);
  check('a suspended venue does not', T.wants(ctx({ venue: { status: 'suspended' } }), store({})) === false);
  check('no venue in the context: nothing', T.wants({ role: 'owner' }, store({})) === false && T.wants(null, store({})) === false);
  check('a venue that stamped a trivia night does not', T.wants(ctx({ venue: { last_trivia_at: '2026-11-01T00:00:00Z' } }), store({})) === false);
  check('a venue that stamped a musical bingo night does not', T.wants(ctx({ venue: { last_musical_at: '2026-11-01T00:00:00Z' } }), store({})) === false);
  check('the demo played on this device (vpDemoPlayed-<venue id>) hides it', T.wants(ctx(), store({ 'vpDemoPlayed-V1': '1' })) === false);
  check('the demo played for ANOTHER venue on this device does not hide it', T.wants(ctx(), store({ 'vpDemoPlayed-V2': '1' })) === true);
  check('a storage that throws on read does not break it', T.wants(ctx(), { getItem: function () { throw new Error('private mode'); } }) === true);

  section('2. THE DATABASE READ: A REAL SESSION OF ANY GAME, DEMOS LEFT OUT');
  var log = [];
  check('no real session at all: shown', (await T.check(ctx(), client([], false, log), store({}))) === true);
  check('it reads vp_sessions for THIS venue and leaves demos out (neq is_demo true), one row is enough', log.length === 1 && log[0].table === 'vp_sessions' && JSON.stringify(log[0].filters) === JSON.stringify([['eq', 'venue_id', 'V1'], ['neq', 'is_demo', true]]), log);
  check('a real session (bingo leaves one, no stamp on the venue row): hidden', (await T.check(ctx(), client([{ id: 's1' }]), store({}))) === false);
  check('the read failed: hidden (fail closed)', (await T.check(ctx(), client([], true), store({}))) === false);
  check('the read threw: hidden', (await T.check(ctx(), { from: function () { throw new Error('boom'); } }, store({}))) === false);
  check('the read was rejected: hidden', (await T.check(ctx(), { from: function () { var b = { select: function () { return b; }, eq: function () { return b; }, neq: function () { return b; }, limit: function () { return b; }, then: function (ok, no) { return Promise.reject(new Error('net')).then(ok, no); } }; return b; } }, store({}))) === false);
  check('no client: hidden', (await T.check(ctx(), null, store({}))) === false);
  var l2 = [];
  check('a venue already ruled out by the sync checks makes no database read', (await T.check(ctx({ role: 'host' }), client([], false, l2), store({}))) === false && l2.length === 0, l2);
  check('a venue the venue row says has played makes no database read', (await T.check(ctx({ venue: { last_trivia_at: 'x' } }), client([], false, l2), store({}))) === false && l2.length === 0, l2);

  section('3. THE BUTTON AND THE PAGE');
  check('the block is hidden until the check says yes', /<div id="tryNow"[^>]*\bhidden\b/.test(APP) || /<div id="tryNow"[^>]*class="[^"]*\bhidden\b/.test(APP) || /<div id="tryNow"[^>]*style="[^"]*display:none/.test(APP));
  var blk = (/<div id="tryNow"[\s\S]*?<\/div>/.exec(APP) || [''])[0];
  check('the block is one plain link to the fixed address (no number, no name in it)', /<a [^>]*id="tryNowBtn"[^>]*href="\/app\/try\.html\?mode=player&amp;n=1&amp;auto=1"/.test(blk) || /<a [^>]*href="\/app\/try\.html\?mode=player&n=1&auto=1"[^>]*id="tryNowBtn"/.test(blk) || /<a [^>]*id="tryNowBtn"[^>]*href="\/app\/try\.html\?mode=player&n=1&auto=1"/.test(blk), blk.slice(0, 300));
  check('the button says Try it now', />\s*Try it now\s*</.test(blk), blk.slice(0, 300));
  check('no price, no offer word, no em dash in the block', !/\$\s*\d|\bfree\b|\boffer\b|\bdiscount\b|—/i.test(blk), blk);
  check('the block sits inside the game selection, above the picker, so it goes when a game opens', APP.indexOf('<div id="tryNow"') > APP.indexOf('<div id="gameSelect">') && APP.indexOf('<div id="tryNow"') < APP.indexOf('<div id="gamePicker"'));
  var base = '', pk = (/<div id="gamePicker" class="picker">[\s\S]*?<\/div>\s*<!-- HQ only/.exec(APP) || [''])[0];
  check('the picker markup is unchanged: six tiles in the order trivia, musical bingo, bingo, raffle, purchase raffle, members draw', (pk.match(/data-game="([a-z-]+)"/g) || []).join(',') === 'data-game="trivia",data-game="musical-bingo",data-game="bingo",data-game="raffle",data-game="purchase-raffle",data-game="members-draw"', pk.length);
  check('vp-trynow.js is loaded by the page, after vp-firstrun.js', APP.indexOf('<script src="vp-trynow.js"></script>') > APP.indexOf('<script src="vp-firstrun.js"></script>'));
  var sg = (/function showGameSelect\(\)\{[\s\S]*?\n  \}/.exec(APP) || [''])[0];
  check('showGameSelect asks VPTryNow to show the block (once per page: the module remembers)', /VPTryNow\.mount\(/.test(sg), sg.slice(0, 200));
  check('the module writes nothing: no setItem, no fetch, no insert in it', !/setItem|removeItem|fetch\(|\.insert\(|\.update\(|\.upsert\(|XMLHttpRequest|sendBeacon/.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '')), '');
  check('no em dash, no price in the module', !/—|\$\s*\d/.test(SRC));
  finished = true;
}
main().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); fails++; finished = true; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); fails++; }
if (fails) throw new Error('first game in 60s change 1: ' + fails + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
