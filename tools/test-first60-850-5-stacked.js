/* "FIRST GAME IN 60 SECONDS", CHANGE 5: NO TV HANDY, THE TV AND THE PLAYER ON THE ONE PHONE SCREEN (INBOX 850), RUN.

   Dean's question 2 (default taken): on a PHONE, answering No to "Is there a TV or laptop handy?" no longer drops the
   venue into its account with no demo. The real TV screen (/tv?venue=, the same one a TV shows) sits across the top of
   the phone, and the real player (play.html) fills the rest, so the whole round is watched and played on one phone.
   The old phone-only mini demo (VPDemo.PHONE_ONLY, "not finished") stays OFF. ONE switch turns this off again:
   VPDemo.STACKED in vp-demo.js (false = No goes into the account, as before).

   1. plan(): a phone, the player demo, no other device = a stacked plan (tv + player + the hidden console that runs
      the game, no TV code, no QR, no host link). The host demo with no other device still goes to the account (the host
      console IS another device). A phone WITH another device, a laptop or a tablet are exactly as before.
   2. The page: the TV is a real 1280 x 720 TV page scaled down into a 16:9 box across the top (not a squeezed phone
      page), the player gets the remaining height, the page never scrolls, an error from the game is still shown
      (only errors), and nothing else is added to the screen.
   3. Nothing new is created: the stacked demo is the same demo session (host.html?demo=auto&n=1 asks /session with
      demo:true), never billed, and the page sends nothing of its own.

   Run from the repo root:  jsc tools/test-first60-850-5-stacked.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); } }
var window = { location: { origin: 'https://venueplay.com.au', hash: '', pathname: '/app/try.html', search: '' }, history: null };
load('venueplay/app/vp-demo.js');
var D = window.VPDemo, TRY = readFile('venueplay/app/try.html'), HOSTP = readFile('venueplay/app/trivia/host.html'), CHR = readFile('tools/try-demo-in-chrome.test.py');

print('1. The plan');
check('VPDemo.STACKED exists and is on (Dean\'s question 2, default (a))', D.STACKED === true, D.STACKED);
if (D.STACKED !== true) throw new Error('first game in 60s change 5: STACKED does not exist yet');
var p = D.plan({ mode: 'player', device: 'phone', other: false });
check('phone, player demo, no other device: TV and player on this phone, the console runs it, not skipped', p.stacked === true && p.tv && p.player && p.driver && !p.skip && !p.tvCode && !p.playerQr && !p.hostLink && !p.phoneOnly, p);
p = D.plan({ mode: 'host', device: 'phone', other: false });
check('phone, host demo, no other device: still into the account (the host console is another device)', p.skip === true && !p.stacked, p);
p = D.plan({ mode: 'player', device: 'phone', other: true });
check('phone WITH another device: unchanged (this phone plays, the TV code is shown)', p.player && p.tvCode && p.driver && !p.tv && !p.stacked && !p.skip, p);
p = D.plan({ mode: 'player', device: 'computer', other: true });
check('computer: unchanged (this screen is the TV, the QR for their phone)', p.tv && p.playerQr && p.driver && !p.player && !p.stacked, p);
p = D.plan({ mode: 'player', device: 'computer', other: false });
check('computer, none: unchanged (into the account)', p.skip === true && !p.stacked, p);
p = D.plan({ mode: 'player', device: 'tablet', other: false });
check('tablet, none: unchanged (into the account: a tablet has its own question)', p.skip === true && !p.stacked, p);
check('the old phone-only mini demo is still OFF', D.PHONE_ONLY === false);
p = D.plan({ mode: 'player', device: 'phone', other: false, phoneOnly: true });
check('...and its own switch still gives the old phone-only plan, not the stacked one', p.phoneOnly && p.driver && !p.tv && !p.stacked, p);
p = D.plan({ mode: 'player', device: 'phone', other: false, stacked: false });
check('stacked: false turns it off for one call (the way back to "No means into the account")', p.skip === true && !p.stacked, p);

print('');
print('2. The page');
check('play() gives a stacked plan the stacked layout, not the TV-and-QR one', /stage\.classList\.add\(p\.stacked \? "stacked" : "tv"\)/.test(TRY) && /if\(S\.plan && S\.plan\.tv && !S\.plan\.stacked\)/.test(TRY));
check('the TV on a phone is a real 1280 x 720 TV page scaled into a 16:9 box, not a phone-sized iframe', /\.stage\.stacked \.tvbox iframe\s*\{[^}]*width:\s*1280px[^}]*height:\s*720px[^}]*transform-origin:\s*0 0/.test(TRY) && /scale\(/.test(TRY), '');
check('the TV box is 16:9 and the player takes the height that is left, no scrolling', /\.stage\.stacked\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*height:\s*100(dvh|vh)/.test(TRY) && /\.stage\.stacked \.phonebox\s*\{[^}]*flex:\s*1[^}]*min-height:\s*0/.test(TRY));
check('the phone box is not the 560px-minimum one in this layout', /\.stage\.stacked \.phonebox\s*\{[^}]*height:\s*auto/.test(TRY));
check('the TV is rescaled when the phone turns (resize) and once at the start', /addEventListener\("resize"/.test(TRY) && /function fitTv\(/.test(TRY));
check('the side panel (QR, codes) is not shown in the stacked layout: only an error opens a strip', /\.stage\.stacked \.side\s*\{[^}]*display:\s*none/.test(TRY) && /\.stage\.stacked\.haserr \.side\s*\{[^}]*display:\s*block/.test(TRY) && /classList\.toggle\("haserr"/.test(TRY));
check('the TV frame is the venue\'s own screen, the same address as a TV uses', /VPDemo\.tvUrl\(S\.slug\)/.test(TRY));
check('the player frame is the real play.html (no copy of the player drawn here)', /playerFrame\(S\.code\)|playerFrame\(d\.joinCode\)/.test(TRY));
check('the demo runs itself through the same hidden console, one player', /host\.html\?demo=auto&n="\+S\.n/.test(TRY));
check('the demo session is still flagged a demo by that console in BOTH places it opens a session (never billed)', (HOSTP.match(/(?:apiPost|gameOnAsk)\("\/session",(?:sayWho\()?\{ venue_id:G\.venueId, format:"trivia", demo:\(DEMO \? true : undefined\)/g) || []).length === 2 && (HOSTP.match(/(?:apiPost|gameOnAsk)\("\/session",/g) || []).length === 2);
check('the device question\'s No now has somewhere to go on a phone (no skip on the way to the account when stacked)', /S\.plan\.skip/.test(TRY) && /VPDemo\.plan\(\{ mode:S\.mode, device:S\.device, other:S\.other \}\)/.test(TRY));
check('the stacked screen is never two silent black boxes: one plain line "Getting your game ready..." until the lobby opens', /id="stackWait" hidden>Getting your game ready\.\.\.<\/p>/.test(TRY) && /if\(p\.stacked\) \$\("stackWait"\)\.hidden=false;/.test(TRY));
check('...and it goes as soon as the game says anything but setup (lobby, ready, question)', /if\(d\.status && d\.status!=="setup"\) \$\("stackWait"\)\.hidden=true;/.test(TRY));
check('the line sits inside the player box, in white, with no em dash and no price', /\.stackwait\{[^}]*position:\s*absolute/.test(TRY) && !/Getting your game ready[^<]*(\u2014|\$)/.test(TRY));
check('the page sends nothing of its own (no fetch, XHR or beacon)', !/fetch\(|XMLHttpRequest|sendBeacon/.test(TRY));
check('no em dash, no price in the page or the helper', !/—|\$\s*\d/.test(TRY + readFile('venueplay/app/vp-demo.js')));

check('the Chrome suite (scene B) expects the stacked demo for a phone "No", and the account only for a computer', /classList\.contains\("stacked"\)/.test(CHR) && /if dev == 'phone':\s*\n\s*# INBOX 850\.5/.test(CHR) && !/on a %s, "No": straight into their account[^\n]*\n[^\n]*\n\s*ok\('  and no demo session[^\n]*\n\s*r\.close_tab\(tb\)\n\s*ok\('the phone-only/.test(CHR));
check('the Chrome suite (scene C) pins the sentences the page now says, and not the old two-sentence lead-in', CHR.indexOf('Your phone is the player.') >= 0 && CHR.indexOf('On the TV, open venueplay') >= 0 && CHR.indexOf('This phone is your player') < 0 && CHR.indexOf('For the TV part, open') < 0 && TRY.indexOf('Your phone is the player.') >= 0 && /On the TV, open <b>venueplay\.com\.au\/tv<\/b> and type this code\./.test(TRY));

if (bad) throw new Error('first game in 60s change 5: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
