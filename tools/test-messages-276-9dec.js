/* ROW 276: THE 35 MESSAGE LINES DEAN APPROVED, AND NO STATUS DOT ANYWHERE (Dean, 3 Dec 2026: "Approve 35, remove all dots").

   The catalogue: builds/row-message-catalogue-276-30nov.md and reports/message-catalogue-276-30nov.html (made on
   4a619a446, 30 Nov). Dean's answer on the 3 Dec decisions page (reports/decisions-3dec.html, id 276). "Dots" are the
   STATUS dots (the green/amber connection marks on phones, TVs and consoles), not full stops: the 14 connection dots
   were already hidden by CSS; now the element, its styles and the code that lit it are gone. This commit is PART 1 of
   row 276. Dean picked "Approve 35, remove all dots" over "keep the 4 helpful dots" (3 Dec), so the four marks that are
   not status (the bingo phone's gold page-tab mark, the venue slide pager, the first-run step marks, the musical daub
   mark) go too: they go in part 2,
   queue/row-276-marks-9dec (the section "part 2" below): no corner mark on the page tab (its gold edge stays), a thin
   bar for the slide pager, "Step N of M" alone in the first-run guide, the musical tick without its pink disc.

   Table driven, like tools/test-messages-worst20-26nov.js: every row pins the NEW words in the file and the absence
   of the OLD ones. Then every page that had a status dot is held to having none, in markup, styles and code.

   Not here (said in builds/row-494-276-9dec.md): P8 and T4 were already live (0eaea49f0, Dean 1 Dec); C2, T6 and W2
   were already reworded since 30 Nov; T1 (the TV holding card's line) waits for the Chrome slot and a real-TV look;
   W5 and W6 sit in the regulated VP-DRAW code and wait for their own VP-DRAW change.

   Run from the repo root:  jsc tools/test-messages-276-9dec.js
*/
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   -> ' + extra : '')); } }
function count(h, s) { var n = 0, i = 0; while ((i = h.indexOf(s, i)) >= 0) { n++; i += s.length; } return n; }
var SRC = {};
function src(f) { if (!(f in SRC)) SRC[f] = readFile(f); return SRC[f]; }
/* code only: comments out, so a note that quotes the old words cannot keep a row green or red */
function code(f) {
  return src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:\\'"])\/\/[^\n]*/g, '$1');
}

print('\n== the rows: new words in, old words out ==');
/* [catalogue id, file, NEW (must be there, at least n times), OLD (must be gone from the code), n] */
var ROWS = [
['P1', 'venueplay/play.html', "_rc.innerHTML='<div>Getting your game ready. Keep this page open.</div>';", 'The venue wifi is being slow', 1],
['P1', 'venueplay/app/trivia/play.html', "_rc.innerHTML='<div>Getting your game ready. Keep this page open.</div>';", 'The venue wifi is being slow', 1],
['P1', 'venueplay/app/musical/play.html', "_rc.innerHTML='<div>Getting your game ready. Keep this page open.</div>';", 'The venue wifi is being slow', 1],
['P2', 'venueplay/live-here-now.html', '>Run a venue? Tap here</a>', 'From a venue? Click here', 1],
['P3', 'venueplay/live-here-now.html', "'Lots of people are searching. Wait a minute and try again.'", 'Lots of searches on this wifi', 1],
['P4', 'venueplay/live-here-now.html', "'That venue\\'s details have changed. Pick it again.'", 'That place has changed', 1],
['P5', 'venueplay/app/vp-feedback.js', '1: "What went wrong?" }', 'Sorry to hear that', 1],
['P6', 'venueplay/app/trivia/play.html', 'textContent=msg||"That did not go through. Tap your answer again."', 'msg||"That did not go through."', 1],
['P7', 'venueplay/app/musical/play.html', 'noteBingo("Your card is nearly ready. Try again in a few seconds.","no")', 'your card is still connecting', 1],
['P9', 'venueplay/rate/index.html', "This page did not load. Reply to your receipt email and tell us how we're going.", 'This page needs JavaScript', 1],
['T2', 'venueplay/app/trivia/screen.html', 'Get ready, the quiz starts soon', 'Host is connected', 3],
['T2', 'venueplay/app/musical/screen.html', 'Get ready, the game starts soon', 'Host is connected', 3],
['T2', 'venueplay/app/trivia/screen.html', '$("lobbySub").innerHTML="Get ready, the quiz starts soon";', '$("lobbySub").innerHTML="Waiting for the host"', 2],
['T2', 'venueplay/app/musical/screen.html', '$("lobbySub").innerHTML="Get ready, the game starts soon";', '$("lobbySub").innerHTML="Waiting for the host"', 2],
['T3', 'venueplay/tv.html', '<span class="cbnum ready" id="cbNum"></span>', 'id="cbNum">Ready<', 1],
['T3', 'venueplay/tv.html', 'else { el.textContent=""; el.classList.add("ready"); }', 'el.textContent="Ready"', 1],
['T5', 'venueplay/tv.html', 'err="Could not check that code just now. Try again in a moment.";', 'err="Could not check that code just now.";', 1],
['T7', 'venueplay/app/members/screen.html', '"</b>. The venue will be in touch." : "The venue will be in touch.";', 'We will be in touch', 1],
['C1', 'venueplay/app/purchase-raffle/index.html', 'free:["", "The TV shows the draw when you press Draw.", "The ads are back on the TV."]', 'TV connected.', 1],
['C3', 'venueplay/app/index.html', '<div id="bingoView"', 'being wired up', 1],
['C3', 'venueplay/app/index.html', '<div id="bingoView"', 'Opening soon in this flow', 1],
['C3', 'venueplay/app/index.html', '<div id="bingoView"', 'soonView', 1],
['C4', 'venueplay/app/index.html', '"Dealing tickets from venueplay. <b>Start calling</b>', 'Dealing tickets from the server', 1],
['C4', 'venueplay/app/index.html', '"venueplay is slow to deal tonight. <b>Start calling</b>', 'The server is slow to deal', 2],
['C4', 'venueplay/app/index.html', '</b> from venueplay. Keep calling: it lands on the phone the moment venueplay deals it."', 'the moment the server deals it', 1],
['C4', 'venueplay/app/index.html', '>Checking with venueplay</span>', 'Checking with the server', 1],
['C4', 'venueplay/app/index.html', "'checked by venueplay against '", 'checked by the server against', 1],
['C4', 'venueplay/app/index.html', '>venueplay could not check this one, so this tablet checked the ticket.</b> It goes on the record when venueplay is back.', 'The server could not check this one', 1],
['C4', 'venueplay/app/index.html', '>venueplay is not answering, and this venue does not let the tablet decide.</b> Waiting for venueplay.', 'Waiting for the server', 1],
['C4', 'venueplay/app/index.html', '>venueplay refused to check this claim.</b>', 'The server refused to check', 1],
['C4', 'venueplay/app/index.html', '"That win was checked on this tablet and venueplay could not confirm it, so the claim is noted on the record as unconfirmed."', 'the server could not confirm it', 1],
['C4', 'venueplay/app/index.html', '"venueplay did not record that win: its own check says it is not one."', 'The server did not record that win', 1],
['C4', 'venueplay/app/index.html', 'worked out on the bill from the venueplay count.', 'from the server count', 1],
['C4', 'venueplay/app/index.html', 'showToast("Checking a BINGO call with venueplay. One moment.")', 'Checking a BINGO call with the server', 1],
['C4', 'venueplay/app/index.html', '"a tablet ticket venueplay has not recorded yet"', 'the server has not recorded yet', 2],
['C5', 'venueplay/app/index.html', ': (err || "That did not go through. Check your connection and try again.");', 'venueplay refused ("', 1],
['C6', 'venueplay/app/trivia/host.html', 'msg||"That did not go through. Check your connection and try again."', 'Something went wrong', 2],
['C6', 'venueplay/app/musical/host.html', 'msg||"That did not go through. Check your connection and try again."', 'Something went wrong', 2],
['C6', 'venueplay/app/members/host.html', 'msg||"That did not go through. Check your connection and try again."', 'Something went wrong', 2],
['C6', 'venueplay/app/raffle/host.html', 'msg||"That did not go through. Check your connection and try again."', 'Something went wrong', 2],
['C6', 'venueplay/app/purchase-raffle/index.html', '||"That did not go through. Check your connection and try again."', 'Something went wrong (', 1],
['C7', 'venueplay/app/members/host.html', 'hostError(e.message||"The draw did not go through. Reload the page to see the current draw, then try again.")', '"Draw failed"', 1],
['C7', 'venueplay/app/raffle/host.html', 'hostError(e.message||"The draw did not go through. Reload the page to see the current draw, then try again.")', 'Redraw failed', 2],
['C7', 'venueplay/app/raffle/host.html', 'hostError(e.message||"The draw did not go through. Reload the page to see the current draw, then try again.")', '"Draw failed"', 2],
['C8', 'venueplay/app/members/host.html', '"Could not load your draws. Reload to try again."', '"Could not load your draws"', 3],
['C8', 'venueplay/app/musical/host.html', "'<option>Could not load songs. Reload to try again.</option>'", '<option>Could not load songs</option>', 1],
['C8', 'venueplay/app/trivia/host.html', '<option value="">Could not load the categories. Reload to try again.</option>', 'Could not load the categories</option>', 1],
['C9', 'venueplay/app/trivia/builder.html', '||"Could not swap that question. Check your connection and try again."', '||"Could not swap that question"', 1],
['C9', 'venueplay/app/trivia/builder.html', '||"Could not remove. Check your connection and try again."', '||"Could not remove"', 1],
['C9', 'venueplay/app/trivia/builder.html', '||"Upload failed. Check your connection and try again.")', '||"Upload failed")', 1],
['C10', 'venueplay/app/trivia/host.html', "'Going ahead. venueplay checks the once-a-week rule again when you <b>start the round</b>, and may still say no then. '", 'enforced by the server', 1],
['C10', 'venueplay/app/trivia/host.html', "'Going ahead. venueplay checks the once-a-week rule again when you <b>start the round</b>, and may still say no then. '", 'everyone seated', 1],
['C10', 'venueplay/app/musical/host.html', "'Going ahead. venueplay checks the once-a-week rule again when you <b>start the round</b>, and may still say no then. '", 'enforced by the server', 1],
['C10', 'venueplay/app/musical/host.html', "'Going ahead. venueplay checks the once-a-week rule again when you <b>start the round</b>, and may still say no then. '", 'everyone seated', 1],
['C11', 'venueplay/app/vp-help.js', '"That did not fix it? Tell us what is happening."', 'Sorry that did not fix it', 1],
['C11', 'partyplay/lib/vp-help.js', '"That did not fix it? Tell us what is happening."', 'Sorry that did not fix it', 1],
['C12', 'venueplay/app/vp-session.js', '>venueplay did not finish loading</h1>', 'could not finish loading', 1],
['C12', 'venueplay/app/vp-session.js', '>Your game and your players are fine. Tap Try again.</p>', 'served from the internet', 1],
['C12', 'venueplay/app/vp-session.js', '>venueplay did not finish loading</h1>', '>Cannot start<', 1],
['C13', 'venueplay/app/index.html', 'err.textContent="That did not save. Reload the page and try again."', 'err.textContent="Not connected. Try again in a moment."', 2],
['W1', 'venueplay-backend/worker/venueplay-game.js', "json({ error: 'Could not open the game. Reload the page and try again.' }, 409)", 'allocate a free code', 1],
['W3', 'venueplay-backend/worker/venueplay-game.js', "json({ error: 'Card scanning is not ready yet. Tell venueplay support.' }, 503)", 'Card scanning is not set up on this Worker', 1],
['W3', 'venueplay-backend/worker/venueplay-game.js', "json({ error: 'Card printing is not ready yet. Tell venueplay support.' }, 503)", 'Card printing is not ready on this Worker', 1],
['W4', 'venueplay-backend/worker/venueplay-api-FULL.js', "json({ error: 'We could not save your details just then. Try again.' }, 502)", 'Sorry, we could not save your details', 1]
];
for (var i = 0; i < ROWS.length; i++) {
  var r = ROWS[i], t = code(r[1]);
  ok(r[0] + ' ' + r[1] + ': new words in' + (r[4] > 1 ? ' (' + r[4] + ' places)' : ''), count(t, r[2]) >= r[4], r[2].slice(0, 90));
  ok(r[0] + ' ' + r[1] + ': old words out ("' + r[3].slice(0, 50) + '")', count(t, r[3]) === 0, r[3].slice(0, 90));
}

print('\n== C1: a TV answering the purchase raffle says nothing ==');
var PR = code('venueplay/app/purchase-raffle/index.html'), th = PR.indexOf('if(m.t==="tv_here"){');
var thBlock = th < 0 ? '' : PR.slice(th, PR.indexOf('}', PR.indexOf('TVA.heard(m);', th)));
ok('the tv_here handler still tells the TV checker (TVA.heard) and writes no words to the TV line', th > 0 && thBlock.indexOf('TVA.heard(m);') > 0 && thBlock.indexOf('tvText') < 0, thBlock.slice(0, 160));

print('\n== the status dots: not hidden, gone (element, styles, the code that lit them) ==');
var DOTTED = ['venueplay/play.html', 'venueplay/app/trivia/play.html', 'venueplay/app/musical/play.html', 'venueplay/app/vp-phone.css', 'venueplay/app/vp-connbar.js',
  'venueplay/tv.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html', 'venueplay/app/members/screen.html', 'venueplay/app/raffle/screen.html',
  'venueplay/app/index.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/members/host.html', 'venueplay/app/raffle/host.html',
  'venueplay/app/purchase-raffle/index.html'];
var DOT = /statusDot|tvDot|\bsdot\b|class="dot"|(^|[\s}])\.dot[{.]/;
DOTTED.forEach(function (f) {
  var t = src(f), m = DOT.exec(t);
  ok(f + ': no status dot anywhere in the file (markup, style, code or comment)', !m, m ? t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\n/g, ' ') : '');
});
var CB = code('venueplay/app/vp-connbar.js');
ok('vp-connbar.js still starts with only #statusText (it no longer needs a dot to run)', /var text = d\.getElementById\("statusText"\);\s*if \(!text\) return null;/.test(CB));
['venueplay/play.html', 'venueplay/app/trivia/play.html', 'venueplay/app/musical/play.html'].forEach(function (f) {
  ok(f + ': the words are still there for screen readers and the reconnect bar (#statusText)', /<span id="statusText">/.test(src(f)));
});
['venueplay/tv.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html', 'venueplay/app/members/screen.html', 'venueplay/app/raffle/screen.html'].forEach(function (f) {
  ok(f + ': the TV still writes Connected / Reconnecting to #statusText (debug pill only)', /txt\.textContent = connected \? "Connected" : "Reconnecting";/.test(code(f)));
});


print('\n== part 2: the four marks that are not status dots go too (Dean, 3 Dec: "remove all dots", not "keep the 4 helpful dots") ==');
var PL = src('venueplay/play.html');
ok('bingo phone: no dot in the page tab\'s corner (no .pagetab.has:after rule, light or dark or #vCard)', !/\.pagetab\.has:after/.test(PL), (PL.match(/[^\n]*pagetab\.has:after[^\n]*/) || [''])[0]);
ok('bingo phone: the tab holding the number just called still stands out by its edge and words (.has: gold edge and gold words)', /\.pagetab\.has\{border-color:var\(--gold\);color:var\(--gold\)\}/.test(PL) && /tabs\[i\]\.classList\.toggle\("has", i===pg\);/.test(code('venueplay/play.html')));
var PA = code('venueplay/app/vp-phonead.js'), TC = src('venueplay/app/vp-tonight.css');
ok('slide pager: no row of dots is built (no "dots" box, no <i> per slide)', !/className = "dots"/.test(PA) && !/createElement\("i"\)/.test(PA) && !/dots\./.test(PA));
ok('slide pager: no .dots style left in vp-tonight.css', !/\.dots\b/.test(TC), (TC.match(/[^\n]*\.dots[^\n]*/) || [''])[0]);
ok('slide pager: one thin bar with square ends instead (3px high, never a round mark)', /#vpAd \.pos\{height:3px;margin-top:10px;background:#3A3A44;overflow:hidden\}/.test(TC) && !/#vpAd \.pos[^{]*\{[^}]*border-radius/.test(TC));
/* THE BAR, RUN: vp-phonead.js in a small fake page, four slides. It fills a quarter per slide, follows a swipe, and
   is not there at all with one slide. */
var FD = (function () {
  function El(tag) { this.tagName = tag; this.children = []; this.style = {}; this.attrs = {}; this.className = ''; this.ls = {}; this.parentNode = null; this.hidden = false; this.scrollLeft = 0; this.clientWidth = 300; }
  El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
  El.prototype.removeChild = function (c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; };
  El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
  El.prototype.addEventListener = function (k, f) { this.ls[k] = f; };
  El.prototype.scrollTo = function () {};
  Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
  Object.defineProperty(El.prototype, 'innerHTML', { set: function () { this.children = []; }, get: function () { return ''; } });
  var slot = new El('div');
  return { slot: slot, doc: { getElementById: function (id) { return id === 'vpAd' ? slot : null; }, createElement: function (t) { return new El(t); } } };
})();
var W = { document: FD.doc, setInterval: function () { return 1; }, clearInterval: function () {}, matchMedia: function () { return { matches: true }; } };
(function () { var f = new Function('window', readFile('venueplay/app/vp-phonead.js')); f(W); })();
function find(el, cls) { if (el.className === cls) return el; for (var i = 0; i < el.children.length; i++) { var r = find(el.children[i], cls); if (r) return r; } return null; }
var SL = ['https://x.example/1.png', 'https://x.example/2.png', 'https://x.example/3.png', 'https://x.example/4.png'].map(function (u) { return { image_url: u }; });
W.VPPhoneAd.set(SL, 'The Royal'); W.VPPhoneAd.show(true);
var bar = find(FD.slot, 'pos'), rail = find(FD.slot, 'rail');
ok('run: four slides make ONE bar (no dots), hidden from screen readers', !!bar && bar.children.length === 1 && bar.attrs['aria-hidden'] === 'true' && !find(FD.slot, 'dots'), bar && bar.children.length);
ok('run: on the first slide the bar is a quarter full', !!bar && bar.children[0].style.width === '25%', bar && bar.children[0].style.width);
if (rail) { rail.scrollLeft = 600; rail.ls.scroll(); }
ok('run: swiped to slide 3, the bar is three quarters full', !!bar && bar.children[0].style.width === '75%', bar && bar.children[0].style.width);
W.VPPhoneAd.set(SL.slice(0, 1), 'The Royal');
ok('run: one slide, no bar at all', !find(FD.slot, 'pos'));
ok('slide pager, light page: the bar\'s track is light (#D6D0DC) so the dark fill reads (12:1, not 1.6:1 on #3A3A44)', /body\.light #vpAd \.pos\{background:#D6D0DC\}/.test(TC) && /body\.light #vpAd \.pos b\{background:#191420\}/.test(TC));
ok('slide pager: the bar does not slide for a phone set to reduce motion', /@media \(prefers-reduced-motion: reduce\)\{#vpAd \.pos b\{transition:none\}\}/.test(TC));
ok('bingo phone, venue card: the tab holding the called number has a 2px pink edge (1px border + 1px inset), not only a 1px line', /#vCard \.pagetab\.has\{border-color:var\(--pink\);color:#fff;box-shadow:inset 0 0 0 1px var\(--pink\)\}/.test(PL));
var FR = code('venueplay/app/vp-firstrun.js');
ok('first-run guide: no row of step marks (no vpFrDots, no per-step mark)', !/vpFrDots/.test(FR) && !/data-step/.test(FR));
ok('first-run guide: "Step N of M" still says where they are', /count\.textContent = "Step " \+ \(i \+ 1\) \+ " of " \+ steps\.length;/.test(FR));
var MP = src('venueplay/app/musical/play.html');
var TICK = (MP.match(/  #vCard \.cc\.daub::after\{content:""[^\n]*/) || [''])[0];
ok('musical phone: the marked square\'s tick has no round pink disc behind it (no border-radius, no background colour)', !!TICK && !/border-radius/.test(TICK) && /background:url\("data:image\/svg\+xml/.test(TICK) && !/background:var\(--pink\)/.test(TICK), TICK.slice(0, 160));
ok('musical phone: the tick keeps its box and corner (14px, 3px in), so titles stay clear of it as before', /position:absolute;top:3px;right:3px;width:14px;height:14px;/.test(TICK) && /#vCard \.cc\.daub::after\{width:var\(--tick,14px\);height:var\(--tick,14px\)/.test(MP));
ok('musical phone: on the light page the tick is deep pink (a white tick would vanish on the light pink square)', /body\.light #vCard \.cc\.daub::after\{background-image:url\("data:image\/svg\+xml[^"]*stroke='%23C70F69'/.test(MP));

print('\n== house rules on every new word ==');
var words = ROWS.map(function (r) { return r[2]; }).join(' ');
ok('no em or en dash, no status code, no price in the new words', !/[–—]|\(\d{3}\)|\$\d/.test(words));
ok('none says "VenuePlay" (the name is lowercase), none says "the server" or "Worker" or "click"', words.indexOf('VenuePlay') < 0 && !/the server|Worker|\bclick/i.test(words));
ok('no phone number in the new words (the support line carries it, once)', !/5228|\b04\d{2}\b/.test(words));

print('');
print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
if (bad) throw new Error(bad + ' failed');
