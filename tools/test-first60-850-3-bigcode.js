/* "FIRST GAME IN 60 SECONDS", CHANGE 3: THE TV CODE IS BIG, WITH ONE LINE UNDER IT (INBOX 850, 26 Nov 2026), RUN.

   On a phone with a TV or laptop handy, /app/try.html shows the venue's screen code. It used to be a 28px line of
   six characters under two sentences, with two big grey buttons (text me, email me) in the way. Now:

     - the code is about 30% of the screen height: two groups of three, one above the other (ABC over DEF), sized from
       the screen's width AND height so it never pushes the button off a 320x568 phone;
     - ONE line under it: "On the TV, open venueplay.com.au/tv and type this code.";
     - "Text me the link" and "Email me the link" stay (same ids, same sms: and mailto: links to their OWN mobile and
       email only, nothing sent by us) but as small links under the ready button;
     - the ready button is still there, and the host line (host demo) still shows for the host demo.
   The two groups read back as the plain code (no space between them in the text), so the TV still gets ABCDEF.

   Run from the repo root:  jsc tools/test-first60-850-3-bigcode.js */
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); } }
var window = { location: { origin: 'https://venueplay.com.au', hash: '', pathname: '/app/try.html', search: '' }, history: null };
load('venueplay/app/vp-demo.js');
var D = window.VPDemo, TRY = readFile('venueplay/app/try.html');
var step = (/<div class="step" id="stepPhoneTv"[\s\S]*?<p class="err" id="askErr"/.exec(TRY) || [''])[0];
check('the phone TV-code step is found', step.length > 200, step.length);

print('');
print('1. The code is split for the eye, and reads back whole');
check('VPDemo.codeGroups exists', typeof D.codeGroups === 'function');
if (typeof D.codeGroups !== 'function') throw new Error('first game in 60s change 3: codeGroups does not exist yet');
check('six characters are two groups of three', JSON.stringify(D.codeGroups('RXYTKM')) === '["RXY","TKM"]', D.codeGroups('RXYTKM'));
check('lower case is made upper case, and anything that is not a screen-code character is dropped', JSON.stringify(D.codeGroups('rxy-tkm ')) === '["RXY","TKM"]', D.codeGroups('rxy-tkm '));
check('joined back it is the plain code (what the TV wants typed)', D.codeGroups('RXYTKM').join('') === 'RXYTKM');
check('dashes are not a screen code: no groups (the page shows its own dashes until it has a code)', JSON.stringify(D.codeGroups('------')) === '[]', D.codeGroups('------'));
check('a short or empty code does not break: one group or none', JSON.stringify(D.codeGroups('RX')) === '["RX"]' && JSON.stringify(D.codeGroups('')) === '[]');
check('more than six is cut at six', D.codeGroups('RXYTKMPQ').join('') === 'RXYTKM');

print('');
print('2. The screen');
check('the code box is the big one, in two stacked groups', /id="phoneTvCode"[^>]*class="[^"]*\bcode\b[^"]*\bbig\b|class="[^"]*\bcode\b[^"]*\bbig\b[^"]*"[^>]*id="phoneTvCode"/.test(step), step.slice(0, 400));
var css = (/\.code\.big\s*\{([^}]*)\}/.exec(TRY) || ['', ''])[1];
check('its size comes from the screen height and width (vh and vw), not a fixed 28px', /font-size:\s*min\([^)]*vw[^)]*vh[^)]*\)|font-size:\s*min\([^)]*vh[^)]*vw[^)]*\)/.test(css), css);
check('each group is on its own line', /\.code\.big span\s*\{[^}]*display:\s*block/.test(TRY));
check('exactly one line under the code, in these words', step.indexOf('On the TV, open <b>venueplay.com.au/tv</b> and type this code.') > step.indexOf('phoneTvCode'), step.slice(0, 500));
check('the old two-sentence lead-in is gone', !/For the TV part, open/.test(step) && !/on a laptop or TV and type this code:/.test(step));
var iReady = step.indexOf('id="phoneReady"'), iText = step.indexOf('id="textLink"'), iMail = step.indexOf('id="emailLink"');
check('the ready button comes before the text and email links, so the big buttons are not in the way', iReady > 0 && iText > iReady && iMail > iReady, [iReady, iText, iMail]);
check('text and email are small links now, not buttons', !/id="textLink"[^>]*btn|class="[^"]*btn[^"]*"[^>]*id="textLink"|id="emailLink"[^>]*btn|class="[^"]*btn[^"]*"[^>]*id="emailLink"/.test(step), step.slice(iText - 80, iText + 200));
check('same words on the links as before (the Chrome suite and the quick demo read them)', />Text me the link</.test(step) && />Email me the link</.test(step));
check('the host demo line is still on this step, hidden until the host demo', /id="phoneHostLine" hidden/.test(step) && /id="phoneHostUrl"/.test(step));
check('the page draws the code through codeGroups into #phoneTvCode, dashes when it has none', /VPDemo\.codeGroups\(/.test(TRY) && /phoneTvCode/.test(TRY) && /\["---","---"\]/.test(TRY));
check('the text link still goes only to their own mobile (sms: from their phone) and the email link only to their own email', /"sms:"\+S\.me\.mobile\.replace\(\/ \/g,""\)/.test(TRY) && /"mailto:"\+encodeURIComponent\(S\.me\.email\)/.test(TRY));
check('nothing is sent by the page: no fetch or XHR in try.html', !/fetch\(|XMLHttpRequest|sendBeacon/.test(TRY));
check('no em dash in the step, no price', !/—|\$\s*\d/.test(step));

if (bad) throw new Error('first game in 60s change 3: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
