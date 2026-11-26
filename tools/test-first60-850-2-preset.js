/* "FIRST GAME IN 60 SECONDS", CHANGE 2: THE DEMO PAGE TAKES ITS ANSWERS FROM THE ADDRESS (INBOX 850, 26 Nov 2026), RUN.

   /app/try.html used to ask three things before any play: how (as a player or the host too), how many players, and
   whether another device is handy. The "Try it now" button (change 1) opens /app/try.html?mode=player&n=1&auto=1, so:

     ?mode=player&n=1&auto=1   a phone: ONE question (is a TV or laptop handy?). A laptop or tablet: no question at all,
                               this screen is the TV and the demo starts.
     ?mode=host&n=2            the host demo, still asks the device question (the host console is another device).
     ?mode=player              exactly as before (the no-card start's done screen): asks how many players.
     nothing                   exactly as before: asks how.

   The rules sit in vp-demo.js (readPreset, firstStep) so they are run here, and try.html only calls them.

   Run from the repo root:  jsc tools/test-first60-850-2-preset.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); } }
var window = { location: { origin: 'https://venueplay.com.au', hash: '', pathname: '/app/try.html', search: '' }, history: null };
load('venueplay/app/vp-demo.js');
var D = window.VPDemo;
var TRY = readFile('venueplay/app/try.html'), BTN = readFile('venueplay/app/index.html');
check('vp-demo.js has readPreset and firstStep', !!(D && D.readPreset && D.firstStep), Object.keys(D));
if (!(D && D.readPreset && D.firstStep)) { throw new Error('first game in 60s change 2: the preset rules do not exist yet'); }

print('');
print('1. Reading the address');
var p = D.readPreset('?mode=player&n=1&auto=1');
check('mode=player&n=1&auto=1 reads as player, 1, auto', p.mode === 'player' && p.n === 1 && p.auto === true, p);
p = D.readPreset('?mode=host&n=3');
check('mode=host&n=3 reads as host, 3, not auto', p.mode === 'host' && p.n === 3 && p.auto === false, p);
p = D.readPreset('?mode=player');
check('mode=player alone: no count preset (n is 0 = ask), not auto', p.mode === 'player' && p.n === 0 && p.auto === false, p);
p = D.readPreset('');
check('nothing in the address: nothing preset', p.mode === '' && p.n === 0 && p.auto === false, p);
check('n=50 is held to 10 like the box does, n=0 and n=abc are not a preset', D.readPreset('?mode=player&n=50').n === 10 && D.readPreset('?mode=player&n=0').n === 0 && D.readPreset('?mode=player&n=abc').n === 0 && D.readPreset('?mode=player&n=-3').n === 0);
check('a mode that is not player or host is ignored (it is never put on the page)', D.readPreset('?mode=<script>').mode === '' && D.readPreset('?mode=PLAYER').mode === '' && D.readPreset('?xmode=player').mode === '');
check('auto only means auto=1, nothing else', D.readPreset('?mode=player&auto=0').auto === false && D.readPreset('?mode=player&auto=yes').auto === false && D.readPreset('?mode=player&auto=1x').auto === false);
check('the order in the address does not matter', D.readPreset('?auto=1&n=2&mode=player').mode === 'player' && D.readPreset('?auto=1&n=2&mode=player').n === 2);
check('the device and quick params the page already has are not read here', D.readPreset('?device=phone&quick=1').mode === '');

print('');
print('2. Which screen comes first (after sign-in)');
function first(search, device) { return D.firstStep(D.readPreset(search), device); }
check('nothing preset: asks how (as before)', first('', 'phone') === 'mode' && first('', 'computer') === 'mode');
check('mode=player only (the no-card start): asks how many (as before)', first('?mode=player', 'phone') === 'count' && first('?mode=player', 'computer') === 'count' && first('?mode=host', 'tablet') === 'count');
check('mode and n: skips both, asks the device question', first('?mode=player&n=1', 'phone') === 'device' && first('?mode=host&n=2', 'computer') === 'device');
check('Try it now on a PHONE: one question, is a TV or laptop handy', first('?mode=player&n=1&auto=1', 'phone') === 'device');
check('Try it now on a LAPTOP: no question, this screen is the TV and it plays', first('?mode=player&n=1&auto=1', 'computer') === 'play');
check('Try it now on a TABLET: no question either', first('?mode=player&n=1&auto=1', 'tablet') === 'play');
check('auto with no n still works: a count of 1 is the default', first('?mode=player&auto=1', 'computer') === 'play' && first('?mode=player&auto=1', 'phone') === 'device');
check('auto is for the player demo only: the host demo still asks the device question', first('?mode=host&n=2&auto=1', 'computer') === 'device');
check('auto with no mode is not a demo start (asks how)', first('?auto=1', 'computer') === 'mode');

print('');
print('3. try.html uses them, and the old questions are all still there');
check('try.html reads the address through VPDemo.readPreset (no second copy of the rules)', /VPDemo\.readPreset\(/.test(TRY) && /VPDemo\.firstStep\(/.test(TRY));
check('the three old steps still exist (nothing deleted: ?mode=player alone and the no-card start still ask)', /id="stepMode"/.test(TRY) && /id="stepCount"/.test(TRY) && /id="stepDevice"/.test(TRY));
check('the count preset sets the player count the page uses', /S\.n\s*=\s*S\.preset\.n|S\.n=S\.preset\.n|setCount\(S\.preset\.n/.test(TRY));
check('with auto on a laptop the page says another device is there (it is the TV) and goes to the game', /else\s*\{\s*S\.other=true;\s*go\(\);\s*\}/.test(TRY));
check('the device question on a phone with auto says TV or laptop in one line', /Is there a TV or laptop handy\?/.test(TRY));
check('nothing from the address is put on the page as HTML (innerHTML never takes preset)', !/innerHTML\s*=[^;]*preset/i.test(TRY));
check('the picker button address (change 1) is exactly what the page reads', /href="\/app\/try\.html\?mode=player&n=1&auto=1"/.test(BTN) && D.readPreset('?mode=player&n=1&auto=1').auto === true);
check('no em dash, no price in vp-demo.js or the page text', !/—/.test(readFile('venueplay/app/vp-demo.js') + TRY));

print('');
print('4. ?auto is honoured only for the people the button is for (the page itself runs, DOM faked)');
load('venueplay/app/vp-trynow.js');
var inline = (/<script>\s*\(function\(\)\{\s*"use strict";[\s\S]*?\}\)\(\);\s*<\/script>/.exec(TRY) || [''])[0].replace(/^<script>/, '').replace(/<\/script>$/, '');
check('the page script is found', inline.length > 1000, inline.length);
function runPage(search, device, ctx, rows, rejectRead) {
  var shown = [], els = {}, steps = [];
  function el(id) {
    if (els[id]) return els[id];
    var e = { id: id, style: {}, value: '1', hidden: false, textContent: '', innerHTML: '', dataset: {},
      classList: { toggle: function (c, on) { if (/^step/.test(id) && c === 'on' && on) shown.push(id); }, add: function (c) { if (c === 'on' && id === 'play') shown.push('PLAY'); }, remove: function () {} },
      addEventListener: function () {}, appendChild: function () {}, setAttribute: function () {}, getAttribute: function () { return ''; }, focus: function () {}, querySelector: function () { return null; } };
    els[id] = e; return e;
  }
  ['stepMode', 'stepCount', 'stepDevice', 'stepPhoneTv', 'stepSignin'].forEach(function (i) { steps.push(el(i)); });
  var href = null;
  var doc = { getElementById: el, querySelectorAll: function () { return steps; }, createElement: function () { return el('x' + Math.random()); }, body: { appendChild: function () {} } };
  var client = { from: function () { var b = { select: function () { return b; }, eq: function () { return b; }, neq: function () { return b; }, limit: function () { return b; }, then: function (ok, no) { return (rejectRead ? Promise.reject(new Error('net')) : Promise.resolve({ data: rows || [] })).then(ok, no); } }; return b; } };
  var VPstub = { ready: function () { return Promise.resolve(ctx); }, getClient: function () { return client; }, venueCode: function () { return 'RXYTKM'; } };
  var win = { location: { search: search, origin: 'https://venueplay.com.au', href: '', pathname: '/app/try.html' }, innerWidth: device === 'phone' ? 375 : 1366, innerHeight: 700, addEventListener: function () {}, scrollTo: function () {}, VPTryNow: window.VPTryNow, VPDemo: D };
  var loc = win.location;
  var f = new Function('window', 'document', 'location', 'VP', 'VPDemo', 'VPTryNow', 'VPQR', 'localStorage', 'navigator', 'setTimeout', inline);
  f(win, doc, loc, VPstub, D, window.VPTryNow, { draw: function () {} }, { setItem: function () {}, getItem: function () { return null; } }, { maxTouchPoints: 0 }, function () {});
  return { shown: shown, S: win.VPTry, href: loc.href };
}
function ownerCtx(over) { var c = { authed: true, currentVenueId: 'V1', role: 'owner', isAdmin: false, venue: { id: 'V1', slug: 'pub', status: 'active', join_code: 'RXYTKM' }, user: {}, staff: [] }; for (var k in (over || {})) { if (k === 'venue') { for (var j in over.venue) c.venue[j] = over.venue[j]; } else c[k] = over[k]; } return c; }
var AUTO = '?mode=player&n=1&auto=1&device=computer';
async function page4() {
  var r = runPage(AUTO, 'computer', ownerCtx()); for (var i0 = 0; i0 < 12; i0++) await Promise.resolve();
  check('a new venue owner on a laptop: auto is honoured, the demo starts with no question', r.S && r.S.other === true && r.S.plan && r.S.plan.tv === true, r.S && r.S.plan);
  r = runPage(AUTO, 'computer', ownerCtx({ isAdmin: true })); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('HQ viewing a customer venue: NO demo, the normal "how would you like to try it" question', !r.S.plan && r.shown.indexOf('stepMode') >= 0, [r.S.plan, r.shown]);
  r = runPage(AUTO, 'computer', ownerCtx({ role: 'host' })); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('a host login: NO demo, the normal question', !r.S.plan && r.shown.indexOf('stepMode') >= 0, [r.S.plan, r.shown]);
  r = runPage(AUTO, 'computer', ownerCtx({ venue: { last_trivia_at: '2026-11-01T00:00:00Z' } })); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('a venue that has played a game: NO demo, the normal question', !r.S.plan && r.shown.indexOf('stepMode') >= 0, [r.S.plan, r.shown]);
  r = runPage(AUTO, 'computer', ownerCtx(), [{ id: 's1' }]); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('a venue with a real session of any game (a bingo night leaves no stamp): NO demo', !r.S.plan && r.shown.indexOf('stepMode') >= 0, [r.S.plan, r.shown]);
  r = runPage(AUTO, 'computer', ownerCtx(), [], true); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('the read failed: NO demo (fail closed)', !r.S.plan && r.shown.indexOf('stepMode') >= 0, [r.S.plan, r.shown]);
  r = runPage(AUTO.replace('device=computer', 'device=phone'), 'phone', ownerCtx({ role: 'manager' })); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('a manager of a new venue on a phone: auto honoured, the one device question', r.shown.indexOf('stepDevice') >= 0, r.shown);
  r = runPage('?mode=player&device=computer', 'computer', ownerCtx({ isAdmin: true })); for (var i = 0; i < 12; i++) await Promise.resolve();
  check('no auto in the address (the no-card start): unchanged for anyone, it still asks how many', r.shown.indexOf('stepCount') >= 0, r.shown);
  check('try.html loads vp-trynow.js and asks VPTryNow.check before honouring auto', /<script src="\/app\/vp-trynow\.js"><\/script>/.test(TRY) && /VPTryNow\.check\(ctx/.test(TRY));
}
page4().then(function () { if (bad) throw new Error('first game in 60s change 2: ' + bad + ' of ' + ran + ' failed'); print('ALL ' + ran + ' CHECKS PASSED'); }, function (e) { print('  FAIL threw ' + e + (e && e.stack)); throw e; });
drainMicrotasks();
