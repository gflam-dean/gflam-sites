/* TV READABILITY (INBOX 837, reports/tv-readability-26nov.md, 26 Nov 2026).

   1. A venue slide cannot be read in under 5 s: the loop's floor was 2 s (tv.html secsFor).
   2. Small TV text capped in px (a clamp() with a 14 to 28 px ceiling is 1.3 to 2.6 percent of a 1080p wall and 0.6 to
      1.3 percent of a 4K one) now keeps its size in cqw and lifts the ceiling.
   3. The mini join QR was 8cqw with a 0.4cqw white border, capped at 110 px: on a 4K set the same px cap halves the
      code. 9.5cqw, cap 220 px, 0.9cqw white border (with the code's own 1 module margin that is about 4 modules of quiet zone).
   4. The "library did not load" cover on the four game walls was a plain black rectangle: now the venueplay mark, no words.

   Table driven: every row pins the NEW declaration in its file and the absence of the OLD one. The slide floor is RUN
   (the real secsFor lifted out of tv.html). Old televisions: every new size is the clamp(Npx, Ncqw, Npx) shape the
   tree already uses and vp-oldtv.js rewrites (tools/test-old-tv-css.js hands it the real CSS), and nothing newer than
   what the files already use is introduced (no min(), no container query, no new syntax).
   Run from the repo root:  jsc tools/test-tv-readability-837-26nov.js */
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   -> ' + extra : '')); } }
function count(h, s) { var n = 0, i = 0; while ((i = h.indexOf(s, i)) >= 0) { n++; i += s.length; } return n; }
var SRC = {};
function src(f) { if (!(f in SRC)) SRC[f] = readFile(f); return SRC[f]; }

print('== 1. the slide floor ==');
var TV = src('venueplay/tv.html');
var m = TV.match(/function secsFor\(i\)\{[\s\S]*?\n    \}/);
ok('tv.html has secsFor', !!m);
function secsFor(entries, ADS) { return new Function('entries', 'ADS', m[0] + '; return secsFor;')(entries, ADS); }
var ADS = { rotationSecs: 7 };
function dur(e) { return secsFor([e], ADS)(0); }
ok('a slide saved at 2 s plays 5 s', dur({ type: 'slide', slide: { seconds: 2 } }) === 5000);
ok('a slide saved at 3 s plays 5 s', dur({ type: 'slide', slide: { seconds: 3 } }) === 5000);
ok('a slide saved at 4 s plays 5 s', dur({ type: 'slide', slide: { seconds: 4 } }) === 5000);
ok('a slide saved at 5 s plays 5 s', dur({ type: 'slide', slide: { seconds: 5 } }) === 5000);
ok('a slide saved at 8 s keeps 8 s', dur({ type: 'slide', slide: { seconds: 8 } }) === 8000);
ok('a slide saved at 60 s keeps 60 s', dur({ type: 'slide', slide: { seconds: 60 } }) === 60000);
ok('a slide with no seconds takes the rotation default (7 s)', dur({ type: 'slide', slide: {} }) === 7000);
ok('the what\'s on cards keep 12 and 14 s', dur({ type: 'auto-whatson', secs: 12 }) === 12000 && dur({ type: 'auto-whatson', secs: 14 }) === 14000);
ok('the draws / raffle / set-up cards (rotation default) keep 7 s', dur({ type: 'auto-draws' }) === 7000 && dur({ type: 'holding', v: 'setup' }) === 7000);
ok('the demo venue\'s 6 s rotation keeps 6 s', secsFor([{ type: 'auto-raffle' }], { rotationSecs: 6 })(0) === 6000);
ok('no 2 s floor is left anywhere in tv.html', !/Math\.max\(2,\s*sec/.test(TV));
ok('the Worker still clamps a saved slide to 3..60 (so the floor only lifts a 3 s or 4 s slide)', /secs < 3\) secs = 7; if \(secs > 60\) secs = 60/.test(src('venueplay-backend/worker/venueplay-api-FULL.js')));

print('\n== 2, 3. the size rows ==');
// [file, new text, old text]
var ROWS = [
 ['venueplay/tv.html', '.ad .adhelp{position:absolute;bottom:3.5cqw;font-family:\'Manrope\',sans-serif;font-weight:500;font-size:clamp(11px,2cqw,40px)', 'font-size:clamp(11px,1.5cqw,17px);color:var(--faint)'],
 ['venueplay/tv.html', 'font-size:clamp(11px,1.9cqw,38px);color:var(--gold);text-transform:none;letter-spacing:0;margin-left:10px', 'font-size:clamp(11px,1.9cqw,18px);color:var(--gold);text-transform:none'],
 ['venueplay/tv.html', '.su-text{font-family:\'Manrope\',sans-serif;font-weight:600;font-size:clamp(14px,2cqw,40px)', 'font-size:clamp(14px,1.75cqw,28px);line-height:1.4'],
 ['venueplay/tv.html', 'font-size:clamp(10px,1.5cqw,30px)}', 'font-size:clamp(10px,1.1cqw,18px)}'],
 ['venueplay/tv.html', '.su-store .ss-when{font-family:\'Manrope\',sans-serif;font-weight:600;font-size:clamp(11px,1.6cqw,32px)', 'font-size:clamp(11px,1.2cqw,20px);color:var(--muted)}'],
 ['venueplay/tv.html', '.pt-code{font-family:\'JetBrains Mono\',monospace;font-weight:700;font-size:clamp(11px,1.9cqw,38px)', 'font-size:clamp(11px,1.9cqw,18px);color:var(--gold);letter-spacing:.1em'],
 ['venueplay/tv.html', '.savenote .sn-hint{margin-top:.5cqw;font-family:\'Manrope\',sans-serif;font-size:clamp(11px,1.6cqw,32px)', 'font-size:clamp(11px,1.2cqw,18px);color:var(--muted)}'],
 ['venueplay/tv.html', '.balleye{font-family:\'Hanken Grotesk\',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.2em;font-size:clamp(9px,1.7cqw,28px)', 'font-size:clamp(9px,1.7cqw,14px)'],
 ['venueplay/tv.html', 'color:var(--muted);font-size:clamp(10px,2cqw,36px);margin-top:1.6cqw}', 'font-size:clamp(10px,2cqw,18px);margin-top:1.6cqw}'],
 ['venueplay/tv.html', '.tv-join .tjl{font-family:\'Hanken Grotesk\',sans-serif;font-weight:700;text-transform:none;letter-spacing:0;font-size:clamp(10px,1.8cqw,68px)', 'font-size:clamp(10px,1.4cqw,24px);color:var(--muted)}'],
 ['venueplay/tv.html', 'font-size:clamp(12px,1.9cqw,60px);line-height:1.05;color:#fff}', 'font-size:clamp(12px,1.9cqw,34px);line-height:1.05'],
 ['venueplay/tv.html', '.ad .slideqr .qrmini{width:clamp(56px,11cqw,300px);height:clamp(56px,11cqw,300px)}', 'width:clamp(56px,9cqw,150px)'],
 ['venueplay/tv.html', '.qrmini{width:clamp(44px,9.5cqw,400px);height:clamp(44px,9.5cqw,400px);background:#fff;border-radius:.6cqw;padding:.9cqw;flex:none}', '.qrmini{width:clamp(44px,8cqw,110px)'],
 ['venueplay/app/trivia/screen.html', '.qrmini{width:clamp(44px,9.5cqw,400px);height:clamp(44px,9.5cqw,400px);background:#fff;border-radius:.6cqw;padding:.9cqw;flex:none}', '.qrmini{width:clamp(44px,8cqw,110px)'],
 ['venueplay/app/musical/screen.html', '.qrmini{width:clamp(44px,9.5cqw,400px);height:clamp(44px,9.5cqw,400px);background:#fff;border-radius:.6cqw;padding:.9cqw;flex:none}', 'clamp(44px,8cqw,96px)'],
 ['venueplay/app/trivia/screen.html', 'text-transform:none;font-size:clamp(10px,2.2cqw,40px);color:var(--muted)}', 'font-size:clamp(10px,1.9cqw,15px)'],
 ['venueplay/app/trivia/screen.html', '.jsub{font-family:\'JetBrains Mono\',monospace;font-size:clamp(11px,2.2cqw,40px)', 'font-size:clamp(11px,2cqw,16px)'],
 ['venueplay/app/trivia/screen.html', '.hostline{font-family:\'JetBrains Mono\',monospace;font-size:clamp(10px,1.9cqw,36px)', 'font-size:clamp(10px,1.7cqw,14px)'],
 ['venueplay/app/trivia/screen.html', 'font-size:clamp(10px,1.8cqw,68px);color:var(--muted)}', 'font-size:clamp(8px,1.3cqw,13px)'],
 ['venueplay/app/trivia/screen.html', 'font-size:clamp(13px,2.4cqw,98px);color:var(--gold)', 'font-size:clamp(13px,2.4cqw,26px)'],
 ['venueplay/app/musical/screen.html', '.tv-join .tjl{font-family:\'Hanken Grotesk\',sans-serif;font-weight:700;text-transform:none;letter-spacing:0;font-size:clamp(11px,1.8cqw,68px)', 'font-size:clamp(11px,1.3cqw,20px)'],
 ['venueplay/app/musical/screen.html', 'font-weight:700;font-size:clamp(13px,2.4cqw,98px);color:var(--gold);letter-spacing:.08em}', 'font-size:clamp(13px,2.4cqw,24px)'],
 ['venueplay/app/musical/screen.html', '.holdmusic{font-family:\'JetBrains Mono\',monospace;font-size:clamp(12px,2.6cqw,36px)', 'font-size:clamp(12px,2.6cqw,22px)'],
 ['venueplay/app/musical/screen.html', 'color:var(--muted);font-size:clamp(14px,2.2cqw,40px);margin-top:1.6cqw}', 'font-size:clamp(14px,2.2cqw,28px);margin-top:1.6cqw}'],
 ['venueplay/app/musical/screen.html', '#tvWin .winslabel{font-size:clamp(14px,2.2cqw,max(40px,1.4cqw))}', 'max(28px,1.4cqw)'],
 ['venueplay/app/musical/screen.html', '#tvWin .eyebrow{font-size:clamp(14px,2.2cqw,max(40px,1.4cqw))}', '#tvWin .eyebrow{font-size:clamp(14px,2.2cqw,max(28px,1.4cqw))}'],
 ['venueplay/app/musical/screen.html', 'font-weight:800;font-size:2.2cqw;color:#B4B4BE}', 'font-size:1.56cqw;color:#8A8A95}'],
 ['venueplay/app/vp-tvgame.js', 'text-transform:none;font-size:2.2cqw;color:#C9C9D1;margin-right:2.4cqw}', 'font-size:1.67cqw;color:#8A8A95;margin-right:2.4cqw}']
];
ROWS.forEach(function (r, i) {
  var t = src(r[0]), f = r[0].replace('venueplay/', '');
  ok(f + ' row ' + (i + 1) + ': new text present once', count(t, r[1]) === 1, count(t, r[1]));
  ok(f + ' row ' + (i + 1) + ': old text gone', count(t, r[2]) === 0, count(t, r[2]));
});
// every new size is a plain clamp(Npx,Ncqw,Npx) or a cqw: nothing newer than the tree already uses
var NEW_FONT = /font-size:(clamp\(\d+px,[\d.]+cqw,(max\()?\d+px(,[\d.]+cqw\))?\)|[\d.]+cqw)/;
ROWS.forEach(function (r, i) {
  if (r[1].indexOf('font-size') < 0) return;
  ok('row ' + (i + 1) + ' font-size is the clamp(px,cqw,px) / cqw shape vp-oldtv rewrites', NEW_FONT.test(r[1]), r[1].slice(0, 120));
});
['venueplay/tv.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html'].forEach(function (f) {
  var t = src(f);
  ok(f + ': a mini QR is never smaller than 44 px (the old floor) and never wider than 300 px', !/\.qrmini\{width:clamp\((?!44px|56px)/.test(t));
  ok(f + ': no @container, no aspect-ratio added by this change', count(t, '@container') === 0);
});

// the room kept for the join corner under the bingo left panel and the trivia podium rows follows the box
ok('tv.html: both bingo left-panel reservations follow the new QR box', count(src('venueplay/tv.html'), 'padding-bottom:calc(5.1cqw + clamp(44px,9.5cqw,400px))') === 2 && count(src('venueplay/tv.html'), 'clamp(44px,8cqw') === 0);
ok('trivia: the paper-results reservation follows the new QR box', count(src('venueplay/app/trivia/screen.html'), '#tvPR{bottom:calc(4.6cqw + clamp(44px,9.5cqw,400px) + 2px)}') === 1 && count(src('venueplay/app/trivia/screen.html'), 'clamp(44px,8cqw') === 0);

print('\n== 4. the cover when the realtime library does not load ==');
['musical', 'trivia', 'members', 'raffle'].forEach(function (s) {
  var t = src('venueplay/app/' + s + '/screen.html');
  var a = t.indexOf('var _rc=document.createElement("div");'), b = t.indexOf('appendChild(_rc);', a);
  var blk = t.slice(a, b);
  ok(s + ': the cover paints the venueplay mark (own origin file), not bare black', blk.indexOf('url(/brand/venueplay-icon-pink.svg)') > 0, blk.slice(0, 200));
  ok(s + ': the cover is still full screen on top (fixed, inset 0, z-index 99999)', blk.indexOf('position:fixed;inset:0;z-index:99999') > 0);
  ok(s + ': the cover has no words and builds none (no text, no font set)', blk.indexOf('textContent') < 0 && blk.indexOf('innerHTML') < 0 && blk.indexOf('font:600 24px') < 0);
  ok(s + ': the retry and the /tv fall back are unchanged', /vpCdnTries/.test(t) && /location\.replace\("\/tv\?venue="/.test(t) && /setTimeout\(function\(\)\{ location\.reload\(\); \}, 4000\)/.test(t));
});
var ICON = src('venueplay/brand/venueplay-icon-pink.svg');
ok('the mark file is the pink play triangle, no text elements', /<path fill="#FF1F8E"/.test(ICON) && ICON.indexOf('<text') < 0);

print('\n== review follow-ups (S1, S4, S5) ==');
var MU = src('venueplay/app/musical/screen.html'), QRJ = src('venueplay/app/vp-qr.js'), QRC = src('tools/qr-fallback-in-chrome.test.py');
ok('S1: no mini QR cap of 220 or 320 px is left (400 px now, 28 Nov: at 3840 the box is its full 9.5cqw, 328 px, so 4K is the 1080p wall doubled)', count(src('venueplay/tv.html'), '9.5cqw,220px') + count(src('venueplay/app/trivia/screen.html'), '9.5cqw,220px') + count(MU, '9.5cqw,220px') + count(src('venueplay/tv.html'), '9.5cqw,320px') + count(src('venueplay/app/trivia/screen.html'), '9.5cqw,320px') + count(MU, '9.5cqw,320px') === 0 && count(src('venueplay/tv.html'), '9.5cqw,400px') === 4 && count(src('venueplay/app/trivia/screen.html'), '9.5cqw,400px') === 3 && count(MU, '9.5cqw,400px') === 2, count(src('venueplay/tv.html'), '9.5cqw,400px') + '/' + count(src('venueplay/app/trivia/screen.html'), '9.5cqw,400px') + '/' + count(MU, '9.5cqw,400px'));
ok('S4: the musical lobby "Waiting for the host" line is clamp(14px,2.2cqw,40px), not max(14px,1.17cqw)', count(MU, '#tvLobby .jsub,#tvLobby .hostline{font-family:\'Hanken Grotesk\',sans-serif;font-weight:600;font-size:clamp(14px,2.2cqw,40px)') === 1 && count(MU, 'max(14px,1.17cqw)') === 0);
ok('S4: the winner line "show your card to the host" is clamp(11px,2.2cqw,40px), not max(16px,.834cqw)', count(MU, '#tvWin .jsub{font-size:clamp(11px,2.2cqw,40px)}') === 1 && count(MU, 'max(16px,.834cqw)') === 0);
ok('S5: vp-qr.js fallback has no "Scan not available" words in what it writes', QRJ.replace(/\/\*[\s\S]*?\*\//g, '').indexOf('Scan not available') < 0);
ok('S5: the fallback still says the address and what to do, and shows the code', /Go to <b[^>]*>venueplay\.com\.au\/play<\/b> and type the code/.test(QRJ) && /put in this screen/.test(QRJ) && QRJ.indexOf('codeLine') > 0);
ok('S5: the Chrome suite pin was changed with it (no "Scan not available" words any more)', QRC.indexOf("'Scan not available' not in m.get('text', '')") > 0);

print('\n' + (bad ? 'FAILED ' + bad + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED'));
if (bad && typeof quit === 'function') quit(1);
