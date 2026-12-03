/* PLAYER PHONE ACCESSIBILITY (main INBOX 834, 26 Nov 2026; reports/phone-accessibility-26nov.md).
   The dark screen was already fine; this pins the four fixes for everyone else:
     1. the LIGHT screen's greys: every pair below is computed here (WCAG relative luminance) and must be 4.5:1 or more, and the
        CSS must really carry the rule that gives that colour (so the table cannot drift from the shipped files);
     2. bingo and musical squares are buttons (role, tabindex, aria-pressed) with an Enter and Space handler, and the sizes
        the fit code keeps are pinned (44px is impossible for nine columns: see builds/phone-a11y-834-26nov.md);
     3. the three consent boxes are one fieldset with the heading as its legend (RUN against vp-consent.js);
     4. the error and status lines are live regions, and the per-second countdown is NOT.
   Run from the repo root:  jsc tools/test-phone-a11y-834.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw))); } }

function lum(h) { h = h.replace('#', ''); var v = [0, 2, 4].map(function (i) { var x = parseInt(h.substr(i, 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
function ratio(a, b) { var x = lum(a), y = lum(b); if (x < y) { var t = x; x = y; y = t; } return (x + 0.05) / (y + 0.05); }

var PHONE = readFile('venueplay/app/vp-phone.css'), TONIGHT = readFile('venueplay/app/vp-tonight.css');
var BINGO = readFile('venueplay/play.html'), MUSICAL = readFile('venueplay/app/musical/play.html'), TRIVIA = readFile('venueplay/app/trivia/play.html');
var CONSENT = readFile('venueplay/app/vp-consent.js');

// the light backgrounds: bingo page, trivia and musical page, white (tickets, cards, menu sheet, lobby card), musical ink-3
var BG = { bingo: '#DFD9E4', page: '#F3EFF5', white: '#FFFFFF', ink3: '#EFEAF2', stage: '#CAD2D6' };   // stage = the bingo green tint rgba(13,150,90,.10) over the bingo page (stagewin box, light)

print('1. light screen: the greys (computed ratios; the table is the contract)');
var PAIRS = [
  // [what, foreground, [backgrounds], css file text, a string the file must contain to give that colour]
  ['--muted (bingo light) on its backgrounds', '#4a4453', ['bingo', 'white'], BINGO, '--muted:#4a4453'],
  ['--muted (trivia, musical light)', '#5c5666', ['page', 'white', 'ink3'], TRIVIA, '--muted:#5c5666'],
  ['--faint bingo light raised from #6f6878 (3.87:1 on the bingo page)', '#5c5666', ['bingo', 'white'], BINGO, '--muted:#4a4453; --faint:#5c5666'],
  ['--faint trivia light raised from #8b8594 (3.14:1)', '#665e70', ['page', 'white', 'ink3'], TRIVIA, '--faint:#665e70'],
  ['--faint musical light raised from #8b8594 (3.14:1)', '#665e70', ['page', 'white', 'ink3'], MUSICAL, '--faint:#665e70'],
  ['amber and gold notes: dark amber #7a4f00', '#7a4f00', ['bingo', 'page', 'white'], PHONE, 'body.light .pmsg.no,body.light .pmsg.wait,body.light .vp-err,body.light .cerr{color:#7a4f00}'],
  ['sign-up errors in the lobby: dark amber', '#7a4f00', ['white', 'page'], TONIGHT, 'body.light .vpt-sign .err,body.light .vpt-listform .err{color:#7a4f00}'],
  ['Leave game: #8a4b00 on the white sheet', '#8a4b00', ['white'], PHONE, 'body.light .vp-menu .menuleave{color:#8a4b00}'],
  ['One to go (pink line): #A80B58', '#A80B58', ['bingo', 'page', 'white'], PHONE, 'body.light .tension.hot,body.light #vCard .tension.hot{color:#A80B58}'],
  ['the win kicker: #7a4f00', '#7a4f00', ['bingo', 'page'], PHONE, 'body.light .vp-out .vp-kicker{color:#7a4f00!important}'],
  ['trivia points green: #0b7a4b', '#0b7a4b', ['page', 'white'], PHONE, 'body.light .pq-ring .n .pts{color:#0b7a4b}'],
  ['trivia points green in the JS (#0b7a4b when light)', '#0b7a4b', ['page', 'white'], TRIVIA, 'document.body.classList.contains("light") ? "#0b7a4b" : "#2FD08A"'],
  ['light win screen: card number b (dark text) on the page', '#191420', ['bingo', 'page'], PHONE, 'body.light .vp-out .wcard b{color:var(--text,#191420)}'],
  ['light win screen: "Card" label and share note (muted)', '#4a4453', ['bingo'], PHONE, 'body.light .vp-out .wcard,body.light .vp-out .sharenote{color:var(--muted,#5c5666)}'],
  ['light win screen: muted on the trivia and musical page', '#5c5666', ['page'], PHONE, 'body.light .vp-out .sharenote{color:var(--muted,#5c5666)}'],
  ['light lose screen: "You won" owed line green', '#08683f', ['bingo', 'page'], PHONE, 'body.light .vp-out .owed{color:#08683f!important}'],
  ['light win PIN number (bingo and musical, 22px bold): #075c37 on the bingo page, its green stage box, the musical page (was #35D07F, 1.45 and 1.76:1)', '#075c37', ['bingo', 'stage', 'page'], PHONE, 'body.light .winpin b{color:#075c37}'],
  ['light trivia final: "N points" (22px bold) and the PIN line (17px): dark text (was white, 1.14:1)', '#191420', ['page'], PHONE, 'body.light .scorebox,body.light .finalwrap .winpin,body.light .winner #finalSub{color:var(--text,#191420)}'],
  ['light trivia final: the winner kicker (15px) and the PIN number (22px bold): dark gold #7a4f00 (was #FFD93D, 1.21:1)', '#7a4f00', ['page'], PHONE, 'body.light .finalwrap .winpin b,body.light .finalwrap.winner .fk{color:#7a4f00}'],
  ['musical text-size buttons: dark A on #EFEAF2 (was on #232329, 1.16:1)', '#191420', ['ink3'], MUSICAL, 'body.light .czbtn{color:#191420;background:#EFEAF2}'],
  ['light trivia late-join line "You’ve joined at question 4. This one’s yours." (16px bold, #pStatus.late): dark text on the page (was white, 1.14:1; 3 Dec 2026)', '#191420', ['page'], PHONE, 'body.light .pstatus.late{color:var(--text,#191420)}'],
  ['light trivia "Too late, next one!" and the send errors (#pStatus.warn): dark amber #7a4f00 (was #F5A524, 1.8:1)', '#7a4f00', ['page'], PHONE, 'body.light .pstatus.warn{color:#7a4f00}'],
  ['light trivia waiting block "You’re in" (56px) and the player name (24px bold) over the late-join wait line: dark text (was white, 1.14:1)', '#191420', ['page'], PHONE, 'body.light .vp-in .vp-h,body.light .vp-in .vp-name{color:var(--text,#191420)}'],
  // 3 Dec 2026 (row latejoin-light-b): the claim notes and ticket labels on the light bingo and musical card, measured in Chrome
  ['light bingo "BINGO sent. The host is checking your ticket" (#vCard .pmsg.wait): bingo light text #191420 on the bingo page (was white, 1.38:1)', '#191420', ['bingo'], PHONE, 'body.light #vCard .pmsg.wait{color:var(--text,#191420)}'],
  ['light bingo "Not a win yet. Keep playing!" (#vCard .pmsg.no): dark amber on the bingo page (was #F5A524, 1.48:1)', '#7a4f00', ['bingo'], PHONE, 'body.light #vCard .pmsg.no{color:#7a4f00}'],
  ['light bingo how-to line (#vCard .pmsg): bingo muted on the bingo page (was #9A9AA4, 2.0:1)', '#4a4453', ['bingo'], PHONE, 'body.light #vCard .pmsg{color:var(--muted,#4a4453)}'],
  ['light musical "Sent. The host is checking your card" and "Not yet..." (.bingonote.wait/.no on the white note): dark amber (were gold 1.61:1, #FFD9A0 1.34:1)', '#7a4f00', ['white'], PHONE, 'body.light .bingonote.wait,body.light .bingonote.no{color:#7a4f00}'],
  ['light bingo ticket label and "5 to go" (#vCard .tklabel, .tkg): bingo muted on the white and pale pink tickets (was #8A8A95, 3.1 to 3.4:1)', '#4a4453', ['white', 'best'], PHONE, 'body.light #vCard .ticket .tklabel,body.light #vCard .ticket .tklabel .tkg{color:var(--muted,#4a4453)}'],
  ['light bingo closest ticket "2 to go" (.ticket.best .tkg): deep pink on #FFF1F7 (was #FF1F8E, 3.28:1)', '#A80B58', ['best'], PHONE, 'body.light #vCard .ticket.best .tklabel .tkg{color:#A80B58}'],
  ['light bingo finished-line label (.tklabel.tkdone): dark green on the tickets (was #35D07F)', '#08683f', ['white', 'best'], PHONE, 'body.light #vCard .ticket .tklabel.tkdone,body.light #vCard .ticket .tklabel.tkdone .tkg{color:#08683f}']
];
BG.best = '#FFF1F7';   // the closest bingo ticket in light (play.html body.light #vCard .ticket.best): set before the table is read below
// the dark rules these beat are still the ones shipped (dark untouched), and every new light rule carries #vCard where the dark one
// does (an id outranks any number of classes: without it the light colour silently loses, which is how these were missed)
show('bingo dark card notes and ticket labels unchanged (#vCard .pmsg #9A9AA4, .pmsg.no var(--roll), .pmsg.wait #fff, .tklabel #8A8A95, .best .tkg pink, .tkdone var(--win))',
  BINGO.indexOf('#vCard .pmsg{font-size:15px;line-height:1.4;margin:12px 4px 0;min-height:0;color:#9A9AA4}') >= 0 && BINGO.indexOf('#vCard .pmsg.no{color:var(--roll)}') >= 0 && BINGO.indexOf('#vCard .pmsg.wait{color:#fff}') >= 0 &&
  /#vCard \.ticket \.tklabel\{[^}]*color:#8A8A95/.test(BINGO) && BINGO.indexOf('#vCard .ticket.best .tklabel .tkg{color:var(--pink)}') >= 0 && BINGO.indexOf('#vCard .ticket .tklabel.tkdone,#vCard .ticket .tklabel.tkdone .tkg{color:var(--win)}') >= 0);
show('musical dark notes unchanged (.bingonote.no #FFD9A0, .bingonote.wait gold)', MUSICAL.indexOf('.bingonote.no{border-color:rgba(245,165,36,.55);color:#FFD9A0}') >= 0 && MUSICAL.indexOf('.bingonote.wait{border-color:rgba(255,194,75,.55);color:var(--gold)}') >= 0);
(function () {
  // specificity, computed: each light rule must outrank the dark rule it repaints (ids, classes, elements)
  function spec(sel) { sel = sel.replace(/:not\(([^)]*)\)/g, ' $1'); var ids = (sel.match(/#[\w-]+/g) || []).length, cls = (sel.match(/\.[\w-]+|:[\w-]+|\[[^\]]+\]/g) || []).length, el = (sel.replace(/#[\w-]+|\.[\w-]+|:[\w-]+|\[[^\]]+\]/g, ' ').match(/[a-z][\w-]*/gi) || []).length; return ids * 10000 + cls * 100 + el; }
  [['body.light #vCard .pmsg.wait', '#vCard .pmsg.wait'], ['body.light #vCard .pmsg.no', '#vCard .pmsg.no'], ['body.light #vCard .pmsg', '#vCard .pmsg'],
   ['body.light .bingonote.wait', '.bingonote.wait'], ['body.light .bingonote.no', '.bingonote.no'],
   ['body.light #vCard .ticket .tklabel .tkg', '#vCard .ticket .tklabel .tkg'], ['body.light #vCard .ticket.best .tklabel .tkg', '#vCard .ticket.best .tklabel .tkg'],
   ['body.light #vCard .ticket .tklabel.tkdone .tkg', '#vCard .ticket .tklabel.tkdone .tkg'], ['body.light #vCard .ticket.best .tklabel .tkg', 'body.light #vCard .ticket .tklabel .tkg'],
   ['body.light #vCard .pmsg.no', 'body.light #vCard .pmsg']
  ].forEach(function (p) { show('specificity: "' + p[0] + '" (' + spec(p[0]) + ') outranks "' + p[1] + '" (' + spec(p[1]) + ')', spec(p[0]) > spec(p[1]) && PHONE.indexOf(p[0]) >= 0); });
  // a finished line on the closest ticket: tkdone and best tie (1,5,1): the tkdone rule must come LATER in the file
  show('a finished line on the closest ticket stays green: the tkdone rule comes after the best rule (equal specificity, later wins)',
    PHONE.indexOf('body.light #vCard .ticket .tklabel.tkdone .tkg{color:#08683f}') > PHONE.indexOf('body.light #vCard .ticket.best .tklabel .tkg{color:#A80B58}') && PHONE.indexOf('body.light #vCard .ticket.best .tklabel .tkg{color:#A80B58}') > 0);
})();
show('trivia: the waiting block still draws "You’re in" and the name as .vp-h and .vp-name inside .vp-in (what the light rule targets)', /<div class="vp-in" id="waitIn">\s*<div class="vp-tick"[\s\S]*?<\/div>\s*<div class="vp-h" id="waitHead">/.test(TRIVIA) && TRIVIA.indexOf('<div class="vp-name" id="waitName">') > TRIVIA.indexOf('<div class="vp-in" id="waitIn">'));
show('the dark waiting block keeps white: vp-phone.css .vp-h and .vp-in .vp-name are still #fff outside body.light', /\n\.vp-h\{[^}]*color:#fff/.test(PHONE) && /\n\.vp-in \.vp-name\{[^}]*color:#fff/.test(PHONE));
// the late-join and warn lines: the shipped dark-screen rules are still the ones this light rule must beat (white and amber), and the
// light rule outranks them (body.light .pstatus.late is 0,3,1 against .pstatus.late 0,2,0) and sits in the light block after the dark ones load
show('trivia: the dark screen keeps .pstatus.late{color:#fff;...} and .pstatus.warn{color:var(--roll)} (dark untouched: 19.8:1 and 9.7:1 on #0A0A0B)', TRIVIA.indexOf('.pstatus.late{color:#fff;font-weight:700}') >= 0 && TRIVIA.indexOf('.pstatus.warn{color:var(--roll)}') >= 0 && ratio('#FFFFFF', '#0A0A0B') >= 4.5 && ratio('#F5A524', '#0A0A0B') >= 4.5);
show('trivia: the late-join line is still drawn with class "pstatus late" (what the light rule targets)', TRIVIA.indexOf('$("pStatus").className="pstatus late"; $("pStatus").textContent=lateLine(+m.qi, true);') >= 0);
show('trivia: the late-join words are unchanged', TRIVIA.indexOf('function lateLine(n, live){ return "You\\u2019ve joined at question "+n+". "+(live ? "This one\\u2019s yours." : "The next one\\u2019s yours."); }') >= 0);
show('trivia: no .pstatus colour is !important (the light rules win on specificity alone, 0,3,1 over 0,2,0, whatever the load order)',!/\.pstatus[^{]*\{[^}]*color:[^;}]*!important/.test(TRIVIA));
PAIRS.forEach(function (p) {
  var worst = 99; p[2].forEach(function (k) { worst = Math.min(worst, ratio(p[1], BG[k])); });
  show(p[0] + ': worst ' + worst.toFixed(2) + ':1 (needs 4.5)', worst >= 4.5, worst);
  show('   and the shipped file really has: ' + p[4].slice(0, 60), p[3].indexOf(p[4]) >= 0);
});
// the rules that repoint the dark-screen greys at the page's own light grey
['body.light .vp-wait', 'body.light .vp-sub:not(.venue-on)', 'body.light .vp-kicker', 'body.light .vp-plabel', 'body.light .vp-menu .menuitem small',
 'body.light .vp-menu .menuitem .chev', 'body.light #vCard .sizenow', 'body.light #vCard .lcsub', 'body.light #vCard .lastcalled', 'body.light #vCard .tension.two', 'body.light .pq-ring .n span'
].forEach(function (s) { show('vp-phone.css repoints ' + s + ' to var(--muted)', PHONE.indexOf(s) >= 0 && PHONE.indexOf('{color:var(--muted,#5c5666)}', PHONE.indexOf(s)) > 0 && PHONE.indexOf(s) > PHONE.indexOf('PLAYER PHONE ACCESSIBILITY, THE LIGHT')); });
['body.light .vpt-wait', 'body.light .vpt-night .g span', 'body.light .vpt-night .nk', 'body.light .vpt-week .k', 'body.light #vpAd .k'
].forEach(function (s) { show('vp-tonight.css repoints ' + s + ' to var(--muted)', TONIGHT.indexOf(s) >= 0); });
show('vp-tonight.css: the lobby selector list ends in the page\'s muted grey, not the dark-screen grey', /body\.light #vpAd \.k\{color:var\(--muted,#5c5666\)\}/.test(TONIGHT) && /body\.light \.vpt-listform \.tk\{color:var\(--text,#191420\)\}/.test(TONIGHT));
show('the trivia running total is not white on the white card in light', PHONE.indexOf('body.light .ptotal b{color:var(--text,#191420)}') >= 0);
// the dark screen is untouched: every new rule needs body.light (a new rule line without it would change dark)
var block = PHONE.slice(PHONE.indexOf('PLAYER PHONE ACCESSIBILITY, THE LIGHT SCREEN IN GAME')); block = block.slice(block.indexOf('*/') + 2); block = block.slice(0, block.indexOf('/* THE LIGHT SCREEN ON THE JOIN STEP'));
var ruleLines = block.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(function (l) { return l.replace(/^\s+/, ''); }).filter(function (l) { return /\{/.test(l) && l.indexOf('focus-visible') < 0; });
show('every rule in the new vp-phone.css light block is under body.light (dark screen untouched): ' + ruleLines.length + ' rules', ruleLines.length >= 7 && ruleLines.every(function (l) { return l.split('{')[0].split(',').every(function (x) { return /^\s*body\.light /.test(x); }); }), ruleLines.filter(function (l) { return !/^body\.light /.test(l); }));
var tblock = TONIGHT.slice(TONIGHT.indexOf("THE LIGHT SCREEN'S WAITING LOBBY")); tblock = tblock.slice(tblock.indexOf('*/') + 2);
show('every rule in the new vp-tonight.css block is under body.light', tblock.replace(/\/\*[\s\S]*?\*\//g, '').split('}').filter(function (l) { return /\{/.test(l); }).every(function (l) { return l.split('{')[0].split(',').every(function (x) { return /^\s*body\.light /.test(x); }); }));
show('no new rule changes a size, margin, padding or display in the light blocks (the one-screen fits cannot move)', !/(font-size|height|width|margin|padding|display|line-height)\s*:/.test(block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/outline[^;}]*[;}]/g, '')) && !/(font-size|height|width|margin|padding|display)\s*:/.test(tblock.replace(/\/\*[\s\S]*?\*\//g, '')));

print('2. squares: buttons for a keyboard, switch and screen reader; sizes kept');
show('bingo: each number square has role=button, tabindex=0 and aria-pressed', /cell\.setAttribute\("role","button"\); cell\.setAttribute\("tabindex","0"\); cell\.setAttribute\("aria-pressed"/.test(BINGO));
show('bingo: aria-pressed follows the mark on a tap and on a repaint', (BINGO.match(/cell\.setAttribute\("aria-pressed"/g) || []).length >= 3);
show('bingo: Enter and Space on a square mark it through the same click handler', /\$\("cardStack"\)\.addEventListener\("keydown"/.test(BINGO) && /e\.key!=="Enter" && e\.key!==" "/.test(BINGO) && /e\.preventDefault\(\); cell\.click\(\)/.test(BINGO));
show('musical: each song square has role=button, tabindex=0 and aria-pressed', /cell\.setAttribute\("role","button"\); cell\.setAttribute\("tabindex","0"\); cell\.setAttribute\("aria-pressed","false"\)/.test(MUSICAL));
show('musical: aria-pressed follows the mark on a tap and on a repaint', /el\.setAttribute\("aria-pressed", wantDaub/.test(MUSICAL) && /cell\.setAttribute\("aria-pressed", P\.daubs\[i\]/.test(MUSICAL));
show('musical: Enter and Space on a square mark it, and the free square is skipped', /\$\("cardGrid"\)\.addEventListener\("keydown"/.test(MUSICAL) && /classList\.contains\("free"\)\) return;\s*\n\s*e\.preventDefault\(\); cell\.click\(\)/.test(MUSICAL));
show('a focused square has a visible ring that sits inside it (no clip, no size change)', /\.card9 \.cc:focus-visible,\.card5 \.cc:focus-visible\{outline:3px solid var\(--pink,#FF1F8E\);outline-offset:-3px\}/.test(PHONE));
show('musical squares stay at least 64px tall (44px and more met)', /minmax\(64px/.test(MUSICAL));
show('bingo fit code keeps its floor: squares never planned under 24px (WCAG 2.2 AA 2.5.8) and fold to one ticket under 27px', /Math\.max\(24, Math\.min\(cw, 58\)\)/.test(BINGO) && /if\(h<27 && tks\.length>1\)/.test(BINGO));
show('bingo: no 44px rule was added (nine columns cannot be 44px wide on any phone: 9 x 44 = 396 plus gaps)', !/\.card9 \.cc\{[^}]*min-width:44px/.test(BINGO + PHONE));

print('3. consent: the three boxes are one group');
var ALL = [];
function El(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this.className = ''; this.attrs = {}; this._text = ''; this.type = ''; this.id = ''; this.checked = false; ALL.push(this); }
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); };
El.prototype.addEventListener = function () {};
El.prototype.walk = function (f) { f(this); for (var i = 0; i < this.children.length; i++) this.children[i].walk(f); };
El.prototype.querySelector = function (sel) { var t = sel.toUpperCase(), hit = null; for (var i = 0; i < this.children.length && !hit; i++) this.children[i].walk(function (e) { if (!hit && e.tagName === t) hit = e; }); return hit; };
Object.defineProperty(El.prototype, 'textContent', { get: function () { var s = this._text; for (var i = 0; i < this.children.length; i++) s += this.children[i].textContent; return s; }, set: function (v) { this._text = String(v); this.children = []; } });
var BODY = new El('body');
var document = { body: BODY, createElement: function (t) { return new El(t); }, createTextNode: function (s) { var e = new El('#text'); e._text = String(s); return e; }, getElementById: function (id) { var hit = null; BODY.walk(function (e) { if (!hit && e.id === id) hit = e; }); return hit; } };
var window = this;
(0, eval)(CONSENT);
var holder = new El('div'); BODY.appendChild(holder);
var ok3 = VPConsent.renderThree(holder, { mode: 'three', parties: [{ party: 'venueplay', name: 'venueplay' }, { party: 'venue', name: 'The Test Hotel' }, { party: 'host', name: 'Trivia Tim' }] });
var wrap = holder.children[0];
show('renderThree drew the block', ok3 === true && !!wrap);
show('the wrapper is a fieldset (id xConsent3, class vpc3 kept for the layout rules)', !!wrap && wrap.tagName === 'FIELDSET' && wrap.id === 'xConsent3' && wrap.className === 'vpc3', wrap && wrap.tagName);
show('its first child is a legend with the unchanged words, class vpc3-head kept', !!wrap && wrap.children[0].tagName === 'LEGEND' && wrap.children[0].className === 'vpc3-head' && wrap.children[0].textContent === VPConsent.THREE_HEAD, wrap && wrap.children[0].textContent);
show('the three boxes are inside the fieldset, wording untouched', (function () { var n = 0; wrap.walk(function (e) { if (e.tagName === 'INPUT' && e.type === 'checkbox') n++; }); return n === 3; })());
show('the fieldset has no border, margin or padding of its own (the look is the old div)', /border:0;margin:0;padding:0;min-width:0/.test(wrap.attrs.style || ''), wrap.attrs.style);
show('the legend is block and full width with no padding (no fieldset legend offset)', /display:block;width:100%;padding:0/.test(wrap.children[0].attrs.style || ''), wrap.children[0].attrs.style);
show('the heading words and note are the shared constants, not changed here', VPConsent.THREE_HEAD === 'Yes! Send me news and offers by SMS and email from:' && VPConsent.THREE_NOTE === 'Each one uses your details under its own privacy policy. Unsubscribe any time.');

print('4. errors and status are announced');
function has(src, id, attr) { var m = src.match(new RegExp('<div[^>]*id="' + id + '"[^>]*>')); return !!m && m[0].indexOf(attr) >= 0; }
[['play.html', BINGO], ['musical', MUSICAL], ['trivia', TRIVIA]].forEach(function (p) {
  show(p[0] + ': #roomErr is role=alert', has(p[1], 'roomErr', 'role="alert"'));
  show(p[0] + ': #joinErr is role=alert', has(p[1], 'joinErr', 'role="alert"'));
});
show('bingo: #pMsg (claim and bingo messages) is aria-live=polite', has(BINGO, 'pMsg', 'aria-live="polite"'));
show('musical: #pMsg is aria-live=polite (its #bingoNote was already a live status)', has(MUSICAL, 'pMsg', 'aria-live="polite"') && has(MUSICAL, 'bingoNote', 'role="status"'));
show('trivia: #pStatus (answer feedback) and #pResTag (the verdict) are aria-live=polite', has(TRIVIA, 'pStatus', 'aria-live="polite"') && has(TRIVIA, 'pResTag', 'aria-live="polite"'));
show('trivia: the countdown (#pqCd, "Answer in 20s") is NOT a live region (it changes every second)', !has(TRIVIA, 'pqCd', 'aria-live') && !has(TRIVIA, 'pqCd', 'role='));
show('the win and lose headings are alerts (a view that appears is not a live region; the heading is announced as it shows): bingo, musical, trivia final', /<div class="vp-h" role="alert">You won<\/div>/.test(BINGO) && /<div class="vp-h" role="alert">Not this time<\/div>/.test(BINGO) && /<div class="vp-h" role="alert">You won<\/div>/.test(MUSICAL) && /<div class="vp-h" role="alert">Not this time<\/div>/.test(MUSICAL) && has(TRIVIA, 'finalBig', 'role="alert"'));
show('the won, lost and final views themselves are not role=status any more', !has(BINGO, 'vWon', 'role=') && !has(BINGO, 'vLost', 'role=') && !has(MUSICAL, 'vWon', 'role=') && !has(MUSICAL, 'vLost', 'role=') && !has(TRIVIA, 'vFinal', 'role='));
show('bingo: #lastCalled is quiet (no aria-live); one hidden polite #ballSay says "Number N" for a NEW ball only', !has(BINGO, 'lastCalled', 'aria-live') && /<span class="vp-sr" id="ballSay" aria-live="polite"><\/span>/.test(BINGO) && /function sayBall\(\)\{[^\n]*if\(v===_ballSaid\) return;/.test(BINGO) && (BINGO.match(/lastCalledHtml\(\); sayBall\(\);/g) || []).length === 2);
show('both key handlers ignore a held key (e.repeat)', (BINGO.match(/if\(e\.repeat\)\{ e\.preventDefault\(\); return; \}/g) || []).length === 1 && (MUSICAL.match(/if\(e\.repeat\)\{ e\.preventDefault\(\); return; \}/g) || []).length === 1);
show('bingo focus ring: not pink, !important over the #vCard outline rules, a dark ring on the white just-called square in dark and the reverse in light', /body #vCard \.card9 \.cc:focus-visible\{outline:3px solid #fff!important/.test(PHONE) && /\.cc\.justcalled:focus-visible\{outline-color:#0A0A0B!important\}/.test(PHONE) && /body\.light #vCard \.card9 \.cc:focus-visible\{outline-color:#141019!important\}/.test(PHONE) && /body\.light #vCard \.card9 \.cc\.justcalled:focus-visible\{outline-color:#fff!important\}/.test(PHONE));
[['#FFFFFF', '#1C1C21'], ['#FFFFFF', '#2B0D1D'], ['#0A0A0B', '#FFFFFF'], ['#141019', '#FFFFFF'], ['#141019', '#F1EDF4'], ['#141019', '#FFE3F0'], ['#FFFFFF', '#191420']].forEach(function (r) { show('focus ring ' + r[0] + ' on square ' + r[1] + ' is ' + ratio(r[0], r[1]).toFixed(1) + ':1 (needs 3)', ratio(r[0], r[1]) >= 3); });
// RUN setMsg from each page: the same words twice are one write
[['bingo', BINGO], ['musical', MUSICAL]].forEach(function (pg) {
  var m = pg[1].match(/function setMsg\(html,cls\)\{[^\n]*\}\n/), writes = 0, attrs = {}, el = { className: '', getAttribute: function (k) { return attrs[k]; }, setAttribute: function (k, v) { attrs[k] = v; } };
  Object.defineProperty(el, 'innerHTML', { set: function (v) { writes++; this._h = v; }, get: function () { return this._h; } });
  var $ = function () { return el; };
  var fn = (0, eval)('(function($){' + (m ? m[0] : 'function setMsg(){}') + ' return setMsg; })')($);
  fn('Tap a title', ''); fn('Tap a title', ''); fn('Tap a title', '');
  show(pg[0] + ' setMsg: the same words and class three times are ONE write', writes === 1, writes);
  fn('BINGO sent', 'wait');
  show(pg[0] + ' setMsg: new words are written (and the class follows)', writes === 2 && el._h === 'BINGO sent' && el.className === 'pmsg wait', [writes, el._h, el.className]);
  fn('BINGO sent', 'no');
  show(pg[0] + ' setMsg: the same words with a different class are written', writes === 3 && el.className === 'pmsg no', [writes, el.className]);
});
show('no aria-live="assertive" anywhere (the polite status lines never interrupt a player mid-game)', !/aria-live="assertive"/.test(BINGO + MUSICAL + TRIVIA));
// role="alert" IS assertive, so it is allowed only on the join and sign-up error lines and the end-of-game headings (won, lost, trivia final), never in play
var ALERT = { bingo: ['roomErr', 'joinErr', 'You won', 'Not this time'], musical: ['roomErr', 'joinErr', 'You won', 'Not this time'], trivia: ['roomErr', 'joinErr', 'cbErr', 'finalBig'] };
[['bingo', BINGO], ['musical', MUSICAL], ['trivia', TRIVIA]].forEach(function (pg) {
  var found = (pg[1].match(/<div[^>]*role="alert"[^>]*>[^<]*/g) || []).map(function (t) { var id = t.match(/id="([^"]+)"/); return id ? id[1] : t.replace(/<[^>]*>/, ''); });
  show(pg[0] + ': role="alert" (assertive) only on ' + ALERT[pg[0]].join(', ') + ', saw ' + found.join(', '), found.length === ALERT[pg[0]].length && found.every(function (f, i) { return f === ALERT[pg[0]][i]; }), found);
});
// trivia #finalBig is role=alert: the same words must not be written again (the podium steps call quietFinal 2 or 3 times)
var sb = TRIVIA.match(/function setBig\(t\)\{[^\n]*\}\n/);
var shipped = ((TRIVIA.match(/id="finalBig"[^>]*>([^<]*)</) || [])[1] || '').replace(/&#39;/g, "'");   // the words the HTML already ships in #finalBig
function bigRig() {   // a fresh page: #finalBig already holds the shipped words; count every write to it
  var r = { writes: 0, el: { _t: shipped } };
  Object.defineProperty(r.el, 'textContent', { set: function (v) { r.writes++; this._t = v; }, get: function () { return this._t; } });
  r.fn = (0, eval)('(function($){' + (sb ? sb[0] : 'function setBig(){}') + ' return setBig; })')(function () { return r.el; });
  return r;
}
var b1 = bigRig(); b1.fn(shipped);
show('trivia setBig 1: the FIRST call with the same words the HTML already ships ("' + shipped + '", the 4th place and below and quietFinal case) still writes, so the alert announces', shipped === "That's a wrap" && b1.writes === 1, [shipped, b1.writes]);
var b2 = bigRig(); b2.fn(shipped); b2.fn(shipped); b2.fn(shipped);
show('trivia setBig 2: the same words again (the podium steps call quietFinal 2 or 3 times) are NOT written again: ONE write in all', b2.writes === 1, b2.writes);
var b3 = bigRig(); b3.fn(shipped); b3.fn('2nd place!');
show('trivia setBig 3: new words are written', b3.writes === 2 && b3.el._t === '2nd place!', [b3.writes, b3.el._t]);
var b4 = bigRig(); b4.fn('2nd place!'); b4.fn('YOU WON!'); b4.fn('YOU WON!');
show('trivia setBig 4: a winner change (2nd place to YOU WON!) is written, and the repeat is not', b4.writes === 2 && b4.el._t === 'YOU WON!', [b4.writes, b4.el._t]);
show('trivia: no raw $("finalBig").textContent write is left (all go through setBig)', !/\$\("finalBig"\)\.textContent\s*=/.test(TRIVIA) && (TRIVIA.match(/setBig\(/g) || []).length === 5, (TRIVIA.match(/setBig\(/g) || []).length);
show('no em dash in the new copy', ((PHONE + TONIGHT).split('PLAYER PHONE ACCESSIBILITY')[1] || '').indexOf('—') < 0);

if (bad) throw new Error('phone accessibility: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
