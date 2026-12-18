/* TAB ICON ON WORKER-BUILT PAGES (INBOX 1254a, row 823 follow-up, 18 Dec 2026). The pages venueplay-api-FULL.js builds itself
   (unsubscribe/notice page, cancel page, add-card redirect page, the vpUnsubPage family) set no tab icon, so a customer's tab
   showed a blank globe. Each now carries VPA_TAB_ICONS: the same four triangle icons + apple-touch as venueplay/index.html
   (?v=f6), absolute to venueplay.com.au. Email bodies (they are not tabs) must NOT carry it. venueplay-game.js builds no HTML page.
   Run from the repo root:  jsc tools/test-worker-page-icons.js */
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + saw)); } }
var W = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), G = readFile('venueplay-backend/worker/venueplay-game.js'), IDX = readFile('venueplay/index.html');
var m = W.match(/const VPA_TAB_ICONS = ([\s\S]*?);\n/);
check('the shared icon constant exists', !!m);
var ICONS = m ? Function('return ' + m[1])() : '';
var hrefs = (ICONS.match(/href="[^"]+"/g) || []);
check('it carries five links: four icons and the apple-touch icon', hrefs.length === 5, hrefs.length);
check('every link is absolute to venueplay.com.au and carries ?v=f6', hrefs.length === 5 && hrefs.every(function (h) { return /^href="https:\/\/venueplay\.com\.au\/[^"?]+\?v=f6"$/.test(h); }), hrefs.join(' '));
var idx = (IDX.match(/<link rel="(?:icon|apple-touch-icon)" href="\/[^"]+"/g) || []).map(function (l) { return l.match(/href="\/([^"]+)"/)[1]; });
var mine = hrefs.map(function (h) { return h.replace('href="https://venueplay.com.au/', '').replace('"', ''); });
check('the same five files as venueplay/index.html, in the same order', idx.join('|') === mine.join('|'), idx.join('|') + ' vs ' + mine.join('|'));
check('the icon names match the real files in venueplay/', mine.every(function (f) { try { readFile('venueplay/' + f.split('?')[0]); return true; } catch (e) { return false; } }), mine.join(' '));
var uses = W.split('VPA_TAB_ICONS').length - 2;
check('exactly four pages use it (the four Worker-built tab pages)', uses === 4, uses);
function around(marker) { var i = W.indexOf(marker); return i < 0 ? '' : W.slice(i, i + 1400); }
check('vpUnsubPage (notice page) sets the icons in its head', /vpUnsubPage[\s\S]{0,400}VPA_TAB_ICONS/.test(W.slice(W.indexOf('function vpUnsubPage'))) );
check('the add-card redirect page sets them', /<title>' \+ title \+ '<\/title>' \+ VPA_TAB_ICONS/.test(W));
check('the cancel page sets them inside its head', /<title>' \+ vpaEsc\(title\) \+ '<\/title>' \+ VPA_TAB_ICONS \+ '<\/head>/.test(W));
check('the second notice page (3756) sets them', /\+ '<title>' \+ vpaEsc\(title\) \+ ' \| venueplay<\/title>'\n\s+\+ VPA_TAB_ICONS/.test(W));
check('no email body carries tab icons (a mail client ignores them)', !/x-apple-disable-message-reformatting[\s\S]{0,300}VPA_TAB_ICONS/.test(W));
check('the game Worker builds no HTML page of its own', !/<!doctype html/i.test(G));
print(fails ? ran + ' checks, ' + fails + ' failed' : 'ALL ' + ran + ' CHECKS PASSED'); if (fails) exit(1);
