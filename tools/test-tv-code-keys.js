/* THE TV SCREEN CODE CAN BE TYPED ON A KEYBOARD (2 Dec 2026; INBOX 1035, "Play a quick game" phase 2, Dean: "as long as
   it's self-explanatory"). The phone says "go to venueplay.com.au/tv and type this code", and on a laptop the /tv keypad
   (tv.html askCode) only took CLICKS on its letters: typing did nothing. This runs the real keypad code lifted out of
   tv.html under jsc, with the page stood in: keys, Backspace, paste, the characters it must refuse, clicks still working,
   Enter left to a TV remote, and the words that now say the code is on their phone. The real browser is
   tools/quick-demo-in-chrome.test.py and tools/tv-bare-setup-in-chrome.test.py.

     jsc tools/test-tv-code-keys.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var TV = rd('venueplay/tv.html'), TYPE = rd('venueplay/app/vp-tvtype.js');

var a = TV.indexOf('  var CODE_ALPHA = "'), b = TV.indexOf('  /* A SCREEN SET UP BY ITS CODE IS TOLD TO SAVE ITS LINK');
var SRC = a > 0 && b > a ? TV.slice(a, b) : '';
check('the keypad code is where it was in tv.html (CODE_ALPHA to askCode)', SRC.length > 0 && /function askCode\(back\)/.test(SRC));

/* ---- the page, stood in ---- */
var listeners = {}, fetched = [], saved = [], chosen = [], backs = 0, card = null, reply = { exists: true, slug: 'your-local', name: 'Your Local' };
var hiddenBox = false;
var box = { classList: { contains: function (c) { return c === 'hidden' ? hiddenBox : false; } } };
var list = { innerHTML: '', onclick: null, querySelector: function (q) { return /data-ck/.test(this.innerHTML) ? {} : null; } };
function $(id) { return id === 'venuePick' ? box : id === 'vpList' ? list : null; }
var document = { addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); } };
var window = { VPTvPaired: { save: function (s) { saved.push(s); } } };
var VP_GAME_API = 'https://game.example';
function now(v) { return { then: function (f) { try { return now(f(v)); } catch (e) { return fail(e); } }, 'catch': function () { return this; } }; }
function fail(e) { return { then: function () { return this; }, 'catch': function (f) { f(e); return now(); } }; }
var pending = false, never = { then: function () { return this; }, 'catch': function () { return this; } };
function fetch(u) { fetched.push(u); if (pending) return never; return now({ ok: true, json: function () { return reply; } }); }
function pickCard(title, text, html) { card = { title: title, text: text }; list.innerHTML = html; }
function esc(s) { return String(s); }
function cameByCode() {}
function showChosen(v) { chosen.push(v.slug); list.innerHTML = '<p>This screen is set</p>'; }
var api = new Function('$', 'document', 'window', 'VPTvPaired', 'VP_GAME_API', 'fetch', 'pickCard', 'esc', 'cameByCode', 'showChosen',
  SRC + '\n; return { askCode: askCode, alpha: CODE_ALPHA };')($, document, window, window.VPTvPaired, VP_GAME_API, fetch, pickCard, esc, cameByCode, showChosen);

function key(k, extra) { var ev = { key: k, prevented: false, preventDefault: function () { this.prevented = true; } }; for (var x in (extra || {})) ev[x] = extra[x]; (listeners.keydown || []).forEach(function (f) { f(ev); }); return ev; }
function paste(t) { var ev = { prevented: false, preventDefault: function () { this.prevented = true; }, clipboardData: { getData: function () { return t; } } }; (listeners.paste || []).forEach(function (f) { f(ev); }); return ev; }
function click(k) { var ev = { target: { closest: function () { return { getAttribute: function () { return k; } }; } }, preventDefault: function () {} }; list.onclick(ev); }
function shown() { var m = /<div class="pcode">(.*?)<\/div>/.exec(list.innerHTML); return m ? m[1].replace(/<span> <\/span>/g, '_').replace(/ /g, '') : null; }
function open() { fetched = []; saved = []; chosen = []; backs = 0; hiddenBox = false; api.askCode(function () { backs++; list.innerHTML = '<p>picker</p>'; }); }

section('1. Typing on a keyboard is the same as clicking the letters');
check('tv.html listens for keys and for a paste on the page', (listeners.keydown || []).length === 1 && (listeners.paste || []).length === 1);
open();
var e1 = key('a'); key('c'); key('D');
check('a code letter goes in, lower case as upper case, and the key is taken (preventDefault)', shown() === 'ACD___' && e1.prevented === true, shown());
var eb = key('Backspace');
check('Backspace takes the last one off, like Delete', shown() === 'AC____' && eb.prevented === true, shown());
key('D'); key('Delete');
check('the Delete key does the same', shown() === 'AC____', shown());
['O', 'I', 'l', 'B', '1', '0', '8', ' ', '-', 'Tab', 'ArrowRight', 'Escape'].forEach(function (k) { var ev = key(k); if (ev.prevented) print('    (taken: ' + k + ')'); });
check('characters that are not in a screen code (O I L B 1 0 8, space, dash) and the arrows, Tab and Escape are ignored and left alone', shown() === 'AC____', shown());
var en = key('Enter');
check('Enter is never taken (on a TV remote OK sends Enter to the key it is on, and that must still click it)', en.prevented === false && shown() === 'AC____');
var ec = key('v', { ctrlKey: true }), em = key('r', { metaKey: true }), ea = key('d', { altKey: true });
check('Ctrl, Cmd and Alt keys are never taken (Cmd+R, Ctrl+V still work)', !ec.prevented && !em.prevented && !ea.prevented && shown() === 'AC____', shown());
key('d'); key('2'); key('3');
check('nothing is checked before the sixth character', fetched.length === 0);
key('4');
check('the sixth character checks the code with the game Worker, once, exactly as six clicks do', fetched.length === 1 && fetched[0] === 'https://game.example/venue?code=ACD234', fetched);
check('the venue it finds is paired (bare /tv opens it from now on) and shown', saved.join() === 'your-local' && chosen.join() === 'your-local', [saved, chosen]);
var after = key('5');
check('after that, keys go nowhere (the keypad is gone)', after.prevented === false && fetched.length === 1);

section('2. Old TV browsers that send only keyCode');
open();
key(undefined, { keyCode: 65 }); key(undefined, { keyCode: 50 }); key(undefined, { keyCode: 79 }); key(undefined, { keyCode: 8 }); key(undefined, { keyCode: 57 });
check('keyCode 65 (A) and 50 (2) go in, 79 (O) is refused, 8 is Backspace, 57 (9) goes in', shown() === 'A9____', shown());

open();
var e8 = key(undefined, { keyCode: 8 }), e8b = key('Backspace');
check('Backspace (keyCode 8, or key Backspace) on an EMPTY entry is ignored and not taken: on some TVs it is Back', e8.prevented === false && e8b.prevented === false && shown() === '______', [e8.prevented, e8b.prevented, shown()]);
open(); key('a'); key('c'); var e8c = key(undefined, { keyCode: 8 });
check('keyCode 8 with characters typed deletes exactly one and is taken', e8c.prevented === true && shown() === 'A_____', shown());

section('3. A seventh key never goes in, and a wrong code says where to look');
open(); reply = { exists: false };
['a', 'c', 'd', '2', '3'].forEach(function (k) { key(k); });
key('4');
check('a code with no screen: emptied, and the note says check your phone or host console', shown() === '______' && /No screen with that code\. Check your phone or host console and try again\./.test(list.innerHTML), list.innerHTML.slice(-200));
open(); reply = { exists: true, slug: 'your-local', name: 'Your Local' }; pending = true;
['a', 'c', 'd', '2', '3', '4'].forEach(function (k) { key(k); });
var seventh = key('5');
check('while six are being checked, a seventh key is taken but never added and never checks again', seventh.prevented === true && shown() === 'ACD234' && fetched.length === 1, [shown(), fetched]);
key('Backspace');
check('Backspace still works while it checks', shown() === 'ACD23_', shown());
pending = false;

section('4. Paste');
reply = { exists: true, slug: 'your-local', name: 'Your Local' };
open();
var p1 = paste('acd 234');
check('a pasted code goes in a character at a time and checks itself ("acd 234" from a text message)', p1.prevented === true && fetched.join() === 'https://game.example/venue?code=ACD234', fetched);
open();
paste('ACD-2O4');
check('a paste with one character that is not a code character puts NOTHING in', shown() === '______' && fetched.length === 0, shown());
open();
paste('ACD2345679');
check('a paste longer than a code puts nothing in', shown() === '______' && fetched.length === 0, shown());
open(); key('a');
paste('CD');
check('a short paste adds to what is typed', shown() === 'ACD___', shown());
open(); key('a'); key('c');
var pr = paste('d2e3f4');
check('a full code paste REPLACES what is typed (it does not mix with it)', pr.prevented === true && fetched.join() === 'https://game.example/venue?code=D2E3F4', fetched);
open(); key('a'); key('c');
paste('de');
check('a partial paste still adds to what is typed', shown() === 'ACDE__' && fetched.length === 0, shown());

section('5. Clicks still work as they always did, and keys only reach an open keypad');
open();
['A', 'C', 'del', 'D'].forEach(click);
check('clicking A, C, Delete, D shows AD', shown() === 'AD____', shown());
click('back');
check('Go back runs the way back', backs === 1);
var gone = key('a');
check('after Go back, a key goes nowhere and is not taken', gone.prevented === false);
open(); hiddenBox = true;
var hid = key('a');
check('a keypad whose card is hidden takes no keys', hid.prevented === false);

section('6. The TV says the code is on their phone, or the host console (the quick-game player has no console in mind)');
check('the keypad: "It is the six characters on your phone, or on your host console under the venue name."', /pickCard\("Put in the screen code",\s*"It is the six characters on your phone, or on your host console under the venue name\."/.test(TV) && TV.indexOf('It is the six characters on your host console, under the venue name.') < 0);
check('the set-up card default: "Put in the six-character screen code from your phone or host console."', TV.indexOf('<div class="su-text">Put in the six-character screen code from your phone or host console.</div>') > 0);
check('every TV kind\'s set-up line (vp-tvtype.js) says phone or host console, none says host console alone', (TYPE.match(/screen code from your phone or host console/g) || []).length === 3 && TYPE.indexOf('screen code from your host console') < 0);
/* 8 Dec 2026 (main, after Dean's yes to row 426): the other five places that told people the screen code is on the host
   console now say phone or host console too, so no page disagrees with the TV. */
var HELP = rd('venueplay/app/vp-help.js'), HDHQ = rd('venueplay/app/vp-helpdesk-hq.js'), QR = rd('venueplay/app/vp-qr.js'), FR = rd('venueplay/app/vp-firstrun.js');
check('the "Not linked to an account" card (tv.html): type the screen code from your phone or host console', TV.indexOf('type the screen code from your phone or host console, or use the venueplay TV app') > 0 && TV.indexOf('screen code from your host console') < 0);
check('the Help panel\'s TV step (vp-help.js): the screen code from your phone or host console', HELP.indexOf('return "venueplay.com.au/tv (then type the six-character screen code from your phone or host console)";') > 0 && HELP.indexOf('from your host console') < 0);
check('and PartyPlay\'s copy of vp-help.js is the same file', rd('partyplay/lib/vp-help.js') === HELP);
check('HQ\'s saved replies fill {tv_link} with the screen code from your phone or host console (vp-helpdesk-hq.js)', HDHQ.indexOf('tv_link: "venueplay.com.au/tv (then type the six-character screen code from your phone or host console)",') > 0 && HDHQ.indexOf('from your host console') < 0);
check('the QR fallback on a pairing screen (vp-qr.js): On your phone or host console, put in this screen\'s code', QR.indexOf("<div>On your phone or host console, put in this screen\\'s code</div>") > 0 && QR.indexOf('On the host console, put in') < 0);
check('the setup guide\'s TV step (vp-firstrun.js): also on your phone, or at the top of your host console', FR.indexOf('"It is also on your phone, or at the top of your host console beside Screen code."') > 0 && FR.indexOf('It is also at the top of your host console') < 0);
var ONB = rd('venueplay/app/onboard.html'), TRN = rd('venueplay/training.html'), API = rd('venueplay-backend/worker/venueplay-api-FULL.js');
check('the onboarding page\'s TV line (onboard.html): the screen code from your phone or host console', ONB.indexOf('(then type the screen code from your phone or host console)') > 0 && ONB.indexOf('from your host console') < 0);
check('the training page (training.html): the screen code from your phone or host console is typed in', TRN.indexOf('six-character screen code from your phone or host console is typed in') > 0 && TRN.indexOf('from your host console') < 0);
check('the host and manager welcome text (api-FULL): then type the screen code from your phone or host console', API.indexOf("/tv, then type the screen code from your phone or host console.') : '';") > 0 && API.indexOf('from your host console') < 0);
var NEW = 'It is the six characters on your phone, or on your host console under the venue name. Put in the six-character screen code from your phone or host console. No screen with that code. Check your phone or host console and try again.';
check('house rules: no em or en dash, lowercase, no number', NEW.indexOf('—') < 0 && NEW.indexOf('–') < 0 && !/\d|VenuePlay/.test(NEW));
check('ES5 only in the new code (old TVs): no arrow function, let, const or template string', !/=>|\blet\s|\bconst\s|`/.test(SRC));

print('');
if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
