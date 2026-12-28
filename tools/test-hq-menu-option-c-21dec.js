/* HQ MENU, OPTION C: To do home, one search box, phone bottom bar (Dean, 21 Dec 2026, "GO WITH C"; plan builds/hq-menu-restructure-plan-18nov.md).
   Static text and cascade-order checks of venueplay/app/hq.html and vp-hq-home.js, plus the script's pure functions run for real
   (the To do model, the count reader, the search). No browser: tap sizes, 16px and safe-area are read from the CSS the page ships,
   and an override is only counted when it comes AFTER the base rule it must beat (r13 phones320 review: dead CSS by cascade order).
     1. everything added is there: To do pane, one search box, the bar, the script after the menu script
     2. NOTHING MOVES: every id and every tab on the 18 Nov / R12 page is still in hq.html, in the same tab order; the old landing
        pane is the same; no new Worker route (the home script asks for nothing)
     3. To do reads the tab counts (no number of its own) and never says "clear" while a count is coming or unknown
     4. the search: names and addresses only, a ticket number, a hand-off to the help desk for email and mobile; no contact read
     5. the phone bar: 640px and under only, 44px taps, safe-area, hides for the keyboard, never covers the page, no vh, no negative margins
   Run from the repo root:  jsc tools/test-hq-menu-option-c-21dec.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 200) : '')); } }
function section(t) { print(''); print(t); }
function rule(css, sel) {
  var out = null, re = /([^{}]+)\{([^{}]*)\}/g, m;
  while ((m = re.exec(css))) { if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() === sel) out = m[2]; }
  return out;
}
function px(decl, prop) { if (decl === null) return NaN; var m = new RegExp('(?:^|[;\\s])' + prop + '\\s*:\\s*([\\d.]+)px').exec(decl); return m ? parseFloat(m[1]) : NaN; }
function last(h, s) { return h.lastIndexOf(s); }
var hq = readFile('venueplay/app/hq.html'), js = readFile('venueplay/app/vp-hq-home.js');
var css = hq.slice(hq.indexOf('<style'), hq.indexOf('</style>'));
var OLD_IDS = ["addGroupErr", "addGroupOk", "addGroupPanel", "addGroupSubmit", "addGroupToggle", "addVenueErr", "addVenueOk", "addVenuePanel", "addVenueSubmit", "addVenueToggle", "app", "archiveCheck", "archiveOut", "archiveRun", "auFrom", "auKind", "auNewer", "auOlder", "auPage", "auReset", "auRows", "auSaid", "auTo", "auVenue", "auVenueList", "auWhen", "auWho", "billMonth", "billingRows", "cqTab", "cxFilter", "cxList", "cxRefresh", "discountList", "flaggedRows", "gCount", "gFilter", "gSearch", "goCsv", "goMonths", "goOut", "goRows", "goRun", "groupList", "gstLast", "gstOut", "gstPanel", "gstThis", "healthAll", "healthList", "hqGroups", "hqNav", "hqTag", "liveCount", "liveRefresh", "liveRows", "ngEmail", "ngName", "ngRack", "ngRate", "nvBill", "nvCap", "nvComp", "nvCompliance", "nvComplianceBy", "nvComplianceText", "nvEmail", "nvGroup", "nvKind", "nvMax", "nvMobile", "nvName", "nvNoBingo", "nvPlan", "nvPostcode", "nvSlug", "nvTz", "nvWelcome", "optinRows", "outageEnd", "outageMake", "outageOff", "outageOut", "outagePanel", "outageStart", "outageText", "paneAudit", "paneBilling", "paneCancelled", "paneCoaster", "paneFeedback", "paneFlagged", "paneGroups", "paneInsights", "paneJourney", "paneLive", "panePrivacy", "paneProspects", "paneQuiet", "paneReports", "paneScreens", "paneTeam", "paneUsage", "paneVenue", "paneVenues", "paneWhatsnew", "paperRows", "paperWrap", "pdMount", "ppCallReq", "ppCoaster", "ppCoasterCancel", "ppDelay", "ppDelayNote", "ppEmail", "ppErr", "ppFirst", "ppGo", "ppKind", "ppManager", "ppManagerField", "ppMobile", "ppName", "ppPhone", "ppPlayers", "ppPostcode", "ppPrice", "ppResult", "ppSlides", "ppState", "ppThumbs", "ppWaiting", "ppWaitingWrap", "ppWebsite", "prSlot", "prTab", "privacyTab", "prospectPanel", "prospectToggle", "quietCount", "quietDays", "quietMsg", "quietPanel", "quietRefresh", "quietRows", "reloadScreens", "reloadScreensOut", "reloadScreensWhen", "rlFind", "rlQuery", "rlResults", "rpFind", "rpMsg", "rpQuery", "rpResults", "screensAction", "screensScope", "showTest", "showTestWrap", "signOut", "stGroups", "stLive", "stSusp", "stVenues", "stVenuesD", "stVenuesOut", "stVenuesPay", "sweepBtn", "teamGate", "teamRows", "tmAdd", "tmEmail", "tmErr", "tmMobile", "tmName", "tmOk", "tmRole", "tvTypesOut", "usageCsv", "usageMonth", "usageRows", "venueFilter", "venueRows", "venueSearch", "venuesLbl", "vmExport", "vmMsg", "vpsTab", "whoLabel", "xeroCsv", "xeroErr", "xeroFrom", "xeroTo"];
var OLD_PANES = ["audit", "billing", "cancelled", "coaster", "feedback", "flagged", "groups", "insights", "journey", "live", "privacy", "prospects", "quiet", "reports", "screens", "subscribers", "team", "usage", "venues", "whatsnew"];

section('1. it is all there');
check('hq.html has the To do pane #paneTodo (hidden to start)', /<div id="paneTodo" class="hidden">/.test(hq));
check('hq.html has ONE search box #vphSearch, type=search', (hq.match(/id="vphSearch"/g) || []).length === 1 && /<input type="search" id="vphSearch"/.test(hq));
check('hq.html has the results block #vphResults and the bar #vphBar', /id="vphResults"/.test(hq) && /<nav id="vphBar"/.test(hq));
check('the bar is INSIDE #app (display:none until sign-in answers), so it never shows on the sign-in check', hq.indexOf('<nav id="vphBar"') > hq.indexOf('<div class="wrap" id="app" style="display:none">') && hq.indexOf('<nav id="vphBar"') < hq.indexOf('<div id="paneTodo"'));
check('the bar nav has an aria-label', /<nav id="vphBar" aria-label="[^"]+"/.test(hq));
check('vp-hq-home.js loads after vp-hq-menu.js (it reads the section buttons that script draws)', hq.indexOf('<script src="vp-hq-home.js">') > hq.indexOf('<script src="vp-hq-menu.js">') && hq.indexOf('<script src="vp-hq-menu.js">') > 0);
check('goPane tells the home script (the bar and To do follow every pane)', /if\(window\.VPHQHome\) window\.VPHQHome\.sync\(pane\);/.test(hq));
check('"todo" is a pane goPane knows (PANES), added on its OWN line', /\n  PANES\.unshift\("todo"\);/.test(hq));
check('the PANES line itself is byte-identical to R12 (tools/prove-checks.py pins it for subscribe-in-chrome)', hq.indexOf('\n  var PANES=["venues","prospects","coaster","subscribers","live",') > 0 && /var PANES=\["venues","prospects","coaster","subscribers","live","screens","quiet","cancelled","billing","groups","usage","reports","journey","team","feedback","insights","whatsnew","venue","flagged","privacy","audit"\];/.test(hq));
check('the To do pane has the open-on choice (#vphOpenOn, a tick the person controls)', /id="vphOpenOn"/.test(hq));

section('2. nothing moves');
var missing = OLD_IDS.filter(function (i) { return hq.indexOf(' id="' + i + '"') < 0; });
check('every one of the ' + OLD_IDS.length + ' element ids on the R12 page is still in hq.html', missing.length === 0, missing);
var now = []; var re = /data-pane="([a-z]*)"/g, m; while ((m = re.exec(hq))) if (now.indexOf(m[1]) < 0) now.push(m[1]);
check('every tab (data-pane) of R12 is still a button', OLD_PANES.every(function (p) { return now.indexOf(p) >= 0; }), OLD_PANES.filter(function (p) { return now.indexOf(p) < 0; }));
check('the home script adds NO tab button to #hqNav (so vp-hq-menu.js sections and their suite are untouched)', !/hqNav[^;]*appendChild|nav\.(appendChild|insertBefore)/.test(js));
check('All venues is still the lit tab and the landing pane unless the person (or HOME_FIRST) says otherwise', /<button data-pane="venues" class="on">All venues<\/button>/.test(hq) && /HOME_FIRST = false/.test(js));
check('the landing switch goes to To do only with no link in the address (a #venue= or #billing link still wins), once', /if\(!S\.homeTried\)\{ S\.homeTried=true; if\(!location\.hash && window\.VPHQHome && VPHQHome\.landing\(\)==="todo"\) goPane\("todo"\); \}/.test(hq));
check('the home script asks for NOTHING: no fetch, XMLHttpRequest, workerPost/Get or supabase', !/\bfetch\s*\(|XMLHttpRequest|workerPost|workerGet|getClient|\.from\s*\(/.test(js));
check('the home script writes no HTML from data (no innerHTML, no document.write)', !/innerHTML|outerHTML|document\.write|insertAdjacentHTML/.test(js));
check('the only storage it touches is its own key vp_hq_open_on', (js.match(/localStorage/g) || []).length === 2 && /KEY = "vp_hq_open_on"/.test(js));

section('3. To do reads the tab counts');
eval(js);
var H = this.VPHQHome;
function btn(txt, hidden) { var sp = txt === null ? null : { textContent: txt, hasAttribute: function (a) { return a === 'hidden' && !!hidden; } };
  return { hasAttribute: function () { return false; }, style: {}, querySelector: function (q) { return q === '.tabcount' ? sp : null; } }; }
check('a tab with no count span has not reported: readCount is null', H.readCount(btn(null)) === null);
check('"5" is 5', JSON.stringify(H.readCount(btn('5'))) === '{"n":5,"mark":""}');
check('"3+" keeps its plus (a floor, not a total)', JSON.stringify(H.readCount(btn('3+'))) === '{"n":3,"mark":"+"}');
check('"?" keeps its question mark', JSON.stringify(H.readCount(btn('?'))) === '{"n":0,"mark":"?"}');
check('a hidden empty count is a known zero', JSON.stringify(H.readCount(btn('', true))) === '{"n":0,"mark":""}');
check('"99+" is read as 99 plus', JSON.stringify(H.readCount(btn('99+'))) === '{"n":99,"mark":"+"}');
var ITEM_PANES = H.ITEMS.map(function (i) { return i.pane; });
check('To do lists the seven counted tabs, once each', ITEM_PANES.join() === 'helpdesk,prospects,flagged,coaster,cancelled,quiet,billing', ITEM_PANES.join());
var menu = readFile('venueplay/app/vp-hq-menu.js');
check('every listed pane is a pane vp-hq-menu.js counts or the help desk (same numbers as the section badges)', ITEM_PANES.every(function (p) { return new RegExp('counts: \\[[^\\]]*"' + p + '"').test(menu.replace(/\n/g, ' ')); }), ITEM_PANES);
function world(map) { return H.model(function (p) { return map[p] === undefined ? null : btn(map[p]); }, function (b) { return !!b; }); }
var w1 = world({ helpdesk: '2', prospects: '4', quiet: '0', billing: '1' });
check('rows are only the tabs on offer (a login without Billing is not shown it)', w1.rows.length === 4, w1.rows.length);
check('a row shows exactly the tab\'s number', w1.rows[0].shown === '2' && w1.rows[1].shown === '4');
check('a zero is dimmed, a number is not', w1.rows[2].zero === true && w1.rows[0].zero === false);
check('nothing is said "clear" while something is waiting', w1.say === '');
var w2 = world({ helpdesk: '0', prospects: '0', quiet: '0' });
check('all zero and all reported: "Nothing waiting"', /^Nothing waiting/.test(w2.say), w2.say);
var w3 = world({ helpdesk: '0', prospects: '0' });
w3 = H.model(function (p) { return p === 'quiet' ? btn(null) : (p === 'helpdesk' || p === 'prospects') ? btn('0') : null; }, function (b) { return !!b; });
check('a tab that has not reported shows "..." and the page never says "clear"', w3.rows.some(function (r) { return r.shown === '…'; }) && /^Counting/.test(w3.say), w3.say);
var w4 = world({ helpdesk: '?', quiet: '0' });
check('an unknown count ("?") is never read as clear', w4.rows[0].shown === '?' && w4.say === '', w4);
check('no tabs on offer says so, not "clear"', world({}).say === 'Nothing to list yet.');

section('3b. the REAL markup: each row\'s count element exists as the code reads it');
var hd = readFile('venueplay/app/vp-helpdesk-hq.js'), pr = readFile('venueplay/app/vp-prospects-hq.js'), cq = readFile('venueplay/app/vp-coaster-hq.js');
['prospects', 'coaster', 'flagged', 'cancelled', 'quiet', 'billing'].forEach(function (p) {
  check('hq.html has the tab button data-pane="' + p + '" that To do reads', new RegExp('<button data-pane="' + p + '"').test(hq));
});
['quiet', 'cancelled', 'flagged', 'billing'].forEach(function (p) {
  check(p + ': hq.html writes its count with setTabBadge("' + p + '", ...) which makes the .tabcount span To do reads', new RegExp('setTabBadge\\("' + p + '"').test(hq));
});
check('setTabBadge makes a span class "hdbadge tabcount" on the tab button', /sp\.className="hdbadge tabcount"/.test(hq));
check('prospects: vp-prospects-hq.js writes a .tabcount span on its tab', /querySelector\("\.tabcount"\)/.test(pr) && /className = "hdbadge tabcount"/.test(pr));
check('coaster: vp-coaster-hq.js writes a .tabcount span on its tab', /querySelector\("\.tabcount"\)/.test(cq) && /className = "hdbadge tabcount"/.test(cq));
var addTabHtml = /b\.innerHTML = '([^']*)'/.exec(hd);
check('help desk: its tab is built by addTab with ONLY #hdBadge (no .tabcount): the real markup', !!addTabHtml && /id="hdBadge"/.test(addTabHtml[1]) && !/tabcount/.test(addTabHtml[1]), addTabHtml && addTabHtml[1]);
check('help desk: the badge text is written as N or "N (M urgent)" (N = new + customer replies, 28 Dec F1) and the span starts hidden', /b\.textContent = tot \+ \(ur \? " \(" \+ ur \+ " urgent\)" : ""\)/.test(hd) && /tot = nw \+ rp/.test(hd) && /hdBadge" class="hdbadge" hidden/.test(hd));
function deskBtn(text) { var sp = { textContent: text, hasAttribute: function () { return true; } };
  return { hasAttribute: function () { return false; }, style: {}, querySelector: function (q) { return q === '#hdBadge' ? sp : null; } }; }
check('help desk before its first answer (hidden, EMPTY): not known, never zero', H.readCount(deskBtn('')) === null);
check('help desk after a known zero (text "0", hidden): zero', JSON.stringify(H.readCount(deskBtn('0'))) === '{"n":0,"mark":"","urgent":0}');
check('help desk "3": 3', H.readCount(deskBtn('3')).n === 3);
var du = H.readCount(deskBtn('5 (2 urgent)'));
check('help desk "5 (2 urgent)": 5 with 2 urgent', du.n === 5 && du.urgent === 2, du);
check('help desk with words in it is not guessed at', H.readCount(deskBtn('lots')) === null);
var dm = H.model(function (p) { return p === 'helpdesk' ? deskBtn('4 (1 urgent)') : null; }, function (b) { return !!b; });
check('To do shows the help desk row with its 4 and says 1 urgent', dm.rows.length === 1 && dm.rows[0].shown === '4' && dm.rows[0].urgent === 1, dm.rows);
var dn = H.model(function (p) { return p === 'helpdesk' ? deskBtn('') : null; }, function (b) { return !!b; });
check('an unanswered help desk is "...", and the line under says Counting, not clear', dn.rows[0].shown === '\u2026' && /^Counting/.test(dn.say), dn);
function zeroBtn() { var sp = { textContent: '0', hasAttribute: function () { return true; } }; return { hasAttribute: function () { return false; }, style: {}, querySelector: function (q) { return q === '.tabcount' ? sp : null; } }; }
function all0(opts) { return H.model(function (p) { return p === 'helpdesk' ? deskBtn('0') : zeroBtn(); }, function (b) { return !!b; }, opts); }
check('every count in and zero, prospects settled: Nothing waiting', /^Nothing waiting/.test(all0({ settled: true }).say));
check('Prospects and Coaster not answered yet (settled false): Counting, never "clear"', /^Counting/.test(all0({ settled: false }).say));
var staff = all0({ canBilling: false });
check('staff: Quiet and Billing are not listed (they are never counted for that role)', staff.rows.every(function (r) { return r.pane !== 'quiet' && r.pane !== 'billing'; }) && staff.rows.length === 5, staff.rows.map(function (r) { return r.pane; }));
check('owner/accounts: Quiet and Billing are listed', all0({ canBilling: true }).rows.length === 7);
check('hq.html says whether the role is counted and whether the prospects list has answered (canBilling, settled)', /canBilling:function\(\)\{ return canBilling\(\); \}/.test(hq) && /settled:function\(\)\{ return !canBilling\(\) \|\| !!S\.prospectsKnown; \}/.test(hq));

section('3c. To do and a search hit never open on top of the Help desk or Hosts pane');
check('the help desk pane is #paneHelpdesk and hides only on a click in #hqNav (its own handler)', /\$\("paneHelpdesk"\)/.test(hd) && /nav\.addEventListener\("click"/.test(hd));
check('the hosts pane is #paneHosts, the same', /\$\("paneHosts"\)/.test(readFile('venueplay/app/vp-hosts-hq.js')));
var lo = /function leaveOwnPanes\(\)\{[^\n]*\}/.exec(hq);
check('hq.html has leaveOwnPanes that hides both', !!lo && /paneHelpdesk/.test(lo[0]) && /paneHosts/.test(lo[0]) && /classList\.add\("hidden"\)/.test(lo[0]));
check('hqHome.go and hqHome.openVenue both leave those panes first', /go:function\(p\)\{ leaveOwnPanes\(\); goPane\(p\); \}/.test(hq) && /openVenue:function\(id\)\{ leaveOwnPanes\(\); openVenuePage\(id,"venues"\); \}/.test(hq));
(function () {
  var panes = { paneHelpdesk: { cls: {}, classList: { add: function (c) { panes.paneHelpdesk.cls[c] = 1; } } }, paneHosts: { cls: {}, classList: { add: function (c) { panes.paneHosts.cls[c] = 1; } } } };
  var $ = function (id) { return panes[id] || null; };
  eval(lo[0]); leaveOwnPanes();
  check('RUN: with the Help desk pane showing, leaveOwnPanes hides it and Hosts', panes.paneHelpdesk.cls.hidden === 1 && panes.paneHosts.cls.hidden === 1);
})();
check('the home script never calls hqHome.go for a tab that is not on offer (goPane would blank the page): open() only clicks', !/hqHome\.go\(p\)/.test(js) && /if \(b && offered\(b\)\) b\.click\(\);/.test(js));
check('a ticket row opens the ticket ONCE (openHash only, no location.hash set)', !/location\.hash\s*=/.test(js) && /VPHelpdesk\.openHash\("#help-"/.test(js));
check('the bar hides for text-like boxes, a text area and a select only (a tick or radio keeps it)', /TEXTY\.indexOf\(ty\) >= 0/.test(js) && !/"checkbox"|"radio"|"button"/.test(/var TEXTY = \[[^\]]*\]/.exec(js)[0]));

section('4. search');
var V = [{ id: 'a', name: 'The Royal Hotel', slug: 'royal' }, { id: 'b', name: 'Cecil Bar', slug: 'cecil-bar' }, { id: 'c', name: 'Royal Oak', slug: 'oak' }];
var L = [{ label: 'Dean Royal', role: 'owner' }, { label: 'Sam', role: 'staff' }];
var f = H.find('royal', V, L);
check('finds venues by name, case blind', f.venues.length === 2 && f.venues[0].id === 'a');
check('finds a venue by its screen address', H.find('cecil-bar', V, L).venues[0].id === 'b');
check('finds a staff login by name', f.logins.length === 1 && f.logins[0].label === 'Dean Royal');
check('a number is a ticket number, #12 too', H.find('12', V, L).ticket === '12' && H.find('#7', V, L).ticket === '7');
check('words are not a ticket number', H.find('royal', V, L).ticket === null && H.find('12 main st', V, L).ticket === null);
check('empty search finds nothing', H.find('  ', V, L).venues.length === 0 && H.find('', V, L).text === '');
var many = []; for (var i = 0; i < 30; i++) many.push({ id: 'x' + i, name: 'Pub ' + i, slug: 's' + i });
check('the list is capped at 8 venues so it never swamps a phone', H.find('pub', many, []).venues.length === 8);
check('it never reads a contact email or mobile (hq.html test 7 stands): the home script names no email/mobile/phone field', !/\.(email|mobile|phone|contact)\b/.test(js.replace(/\/\*[\s\S]*?\*\//g, '')));
check('hq.html hands the search only id, name, slug (venues) and label, role (logins)', /id:v\.id, name:v\.name, slug:v\.slug/.test(hq) && /label:a\.label, role:a\.role/.test(hq));
check('the search shows venues the way the list does: test venues stay hidden unless Show test venues is on', /venues:function\(\)\{ return \(S\.venues\|\|\[\]\)\.filter\(function\(v\)\{ return !hideAsTest\(v\); \}\)/.test(hq));
check('other words are handed to the help desk search box #hdfQ (name, email, mobile there)', /getElementById\("hdfQ"\)/.test(js) && /id="hdfQ"/.test(readFile('venueplay/app/vp-helpdesk-hq.js')));
var sr = rule(css, '.vphsearch input');
check('the search box is 16px (no iOS zoom) and 44px tall', px(sr, 'font-size') >= 16 && px(sr, 'min-height') >= 44, sr);
check('the search box is not display:none at any width and spans its column (width:100%, border-box)', /width\s*:\s*100%/.test(sr) && /box-sizing\s*:\s*border-box/.test(sr));
check('every search result row is 44px or taller', px(rule(css, '.vph-hit'), 'min-height') >= 44);
check('a To do row is 44px or taller', px(rule(css, '.vph-row'), 'min-height') >= 44);
check('the To do open-on tick row is 44px tall', px(rule(css, '.vph-pref'), 'min-height') >= 44);
check('the section row\'s To do button is 44px tall and comes after #hqGroups button (its 10px padding rule)', /#hqGroups #vphTodoBtn\{min-height:44px\}/.test(css) && css.indexOf('#hqGroups #vphTodoBtn{') > css.indexOf('#hqGroups button{'));

section('5. the phone bar');
var base = css.lastIndexOf('\n  #vphBar{display:none}');   // the LAST top-level one: a later copy would beat the phone block
var med = css.indexOf('@media (max-width:640px){\n    #vphBar{display:flex');
check('the bar is display:none by default (desktop and iPad never see it)', base > 0 && css.split('\n  #vphBar{display:none}').length === 2);
check('it shows only inside @media (max-width:640px)', med > 0);
check('CASCADE: the phone media block comes AFTER the base display:none (equal specificity: later wins)', med > base, [base, med]);
var inMed = css.slice(med, css.indexOf('\n  }\n', med));
var bar = /#vphBar\{([^}]*)\}/.exec(inMed)[1];
check('the bar is fixed to the bottom edge, left 0 right 0', /position\s*:\s*fixed/.test(bar) && /bottom\s*:\s*0/.test(bar) && /left\s*:\s*0/.test(bar) && /right\s*:\s*0/.test(bar), bar);
check('the bar pads by safe-area-inset-bottom (home indicator) and the side insets', /env\(safe-area-inset-bottom\)/.test(bar) && /env\(safe-area-inset-left\)/.test(bar) && /env\(safe-area-inset-right\)/.test(bar), bar);
check('the page already asks for viewport-fit=cover (so the insets are real)', /viewport-fit=cover/.test(hq));
var bb = /#vphBar button\{([^}]*)\}/.exec(inMed)[1];
check('each bar button is 44px tall or more', px('{' + bb, 'min-height') >= 44, bb);
check('five buttons share the row equally and may shrink (flex:1 1 0; min-width:0): no horizontal scroll at 320', /flex\s*:\s*1 1 0/.test(bb) && /min-width\s*:\s*0/.test(bb) && H.BAR.length === 5);
check('the bar label fits 64px at 320: font-size <= 11px, with no side padding over 2px', px('{' + bb, 'font-size') <= 11 && /padding\s*:\s*6px 2px/.test(bb), bb);
var todoHide = inMed.indexOf('#hqGroups #vphTodoBtn{display:none}');
check('on phones (<=640px) the section row\'s To do button takes no slot (display:none in the phone block): Venues, Sales, Support, Reporting stay two to a row as in R12', todoHide > 0);
check('CASCADE: that hide sits AFTER the To do base rule (#hqGroups #vphTodoBtn{min-height:44px}) and the bar has its own To do', med > css.indexOf('#hqGroups #vphTodoBtn{min-height:44px}') && css.indexOf('#hqGroups #vphTodoBtn{min-height:44px}') > 0 && H.BAR[0].id === 'todo');
check('above 640px the To do button is still there (no unconditional hide)', css.split('#hqGroups #vphTodoBtn{display:none}').length === 2);
var kb = css.indexOf('body.vph-kb #vphBar{display:none}');
check('CASCADE: the keyboard rule hides the bar and comes AFTER the display:flex rule', kb > med, [med, kb]);
check('the script adds vph-kb on focus of input, textarea or select and takes it off on focusout', /vph-kb/.test(js) && /"INPUT"/.test(js) && /"TEXTAREA"/.test(js) && /"SELECT"/.test(js) && /focusout/.test(js));
var pad = css.indexOf('#app.wrap{padding-bottom:calc(76px + env(safe-area-inset-bottom))}');
check('the page keeps 76px + the inset free at the bottom on phones so the bar never covers the last row', pad > med);
check('CASCADE: that padding comes AFTER the base .wrap rule (padding:24px 22px 60px)', pad > css.indexOf('.wrap{max-width:1240px') && css.indexOf('.wrap{max-width:1240px') > 0);
var mine = css.slice(css.indexOf('HQ MENU, OPTION C'), css.indexOf('.panel{background:linear-gradient'));
check('none of the new rules use vh (iOS toolbar jump) or dvh-less heights', !/\d\s*vh\b|\d\s*vw\b/.test(mine), (mine.match(/[^;{]*\dvh[^;}]*/) || [''])[0]);
check('none of the new rules use a negative margin (no tap overlap, r13 pitfall)', !/margin[a-z-]*\s*:[^;}]*-\d/.test(mine));
check('none of the new rules set overflow-x or a width over 100% (no sideways scroll at 320)', !/overflow-x|(?:^|[;{\s])width\s*:\s*(1[0-9]{2}|[2-9][0-9]{2})(px|vw)/.test(mine));
check('the bar sits below the toasts and sign-in cover: z-index 30 only', /z-index\s*:\s*30/.test(bar) && !/z-index\s*:\s*(\d{3,})/.test(bar));
check('while on To do the section row\'s lit section is un-lit and the tab row is hidden (CSS, after the base rules)', css.indexOf('body.vph-todo #hqNav{display:none}') > css.indexOf('#hqNav{padding-top') && css.indexOf('body.vph-todo #hqGroups button[data-group].on{') > css.indexOf('.navpills button.on{'));
check('the bar destinations are To do, then the four sections of vp-hq-menu.js, by the same ids', H.BAR.map(function (b) { return b.id; }).join() === 'todo,venues,sales,support,reporting' && /id: "venues"/.test(menu) && /id: "sales"/.test(menu) && /id: "support"/.test(menu) && /id: "reporting"/.test(menu));
check('a bar section is a click on the section button the menu already draws (one way in, not two)', /querySelector\('button\[data-group="' \+ id \+ '"\]'\)/.test(js) && /g\.click\(\)/.test(js));

print('');
print(bad ? 'FAILED: ' + bad + ' of ' + ran + ' checks failed' : 'ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error(bad + ' failed');
