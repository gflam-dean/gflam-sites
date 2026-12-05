/* THE SLIDE SIZE TIP IS ON (Dean "slides yes", 26 Nov 2026, open question 161; job sheet row 360; INBOX 1028 item 3).

   Under Slides on the account page's Screen tab, one line tells a venue the size that looks right on the TV and
   the Canva route that works today. It was built 18 Nov (d86191525) behind SLIDE_SIZE_TIP_ON = false; Dean said
   yes, so the switch is true. This reads venueplay/app/billing.html and RUNS the switch line against a fake
   element, so a switch set back to false, a renamed id, or copy that drifted from the real resize turns red:
     1. the switch: SLIDE_SIZE_TIP_ON is declared exactly once and is true, and running the page's own line
        un-hides the tip (the markup keeps `hidden`, so a page whose script fails shows nothing half-made)
     2. the place: the tip is inside the Slides card, after its note and before the slide list
     3. the words: the exact sentence Dean saw, 1920 by 1080 the same numbers the upload shrinks to (MAXW/MAXH and
        the canvas), Canva's real menu path, no em or en dash, never a capital-V VenuePlay, no price

   Run:  jsc tools/test-slide-size-tip.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
var PG = readFile('venueplay/app/billing.html');
var TIP_WORDS = 'Best at 1920 by 1080 pixels, landscape. Made in Canva? Start a Presentation (16:9) design, then choose Share, Download, PNG and upload it here.';

print('\n== 1. the switch ==');
var decls = PG.match(/\bvar\s+SLIDE_SIZE_TIP_ON\s*=\s*[^;]*;/g) || [];
show('SLIDE_SIZE_TIP_ON is declared once', decls.length === 1, decls);
show('SLIDE_SIZE_TIP_ON is true (Dean "slides yes", 26 Nov)', decls.length === 1 && /=\s*true\s*;$/.test(decls[0]), decls);
var line = (PG.match(/\n\s*if \(SLIDE_SIZE_TIP_ON[^\n]*/) || [''])[0].trim();
show('the page has the line that un-hides the tip', /^if \(SLIDE_SIZE_TIP_ON && \$\("slideSizeTip"\)\) \$\("slideSizeTip"\)\.hidden = false;$/.test(line), line);
var ran_line = (function () {
  try {
    var el = { hidden: true };
    var $ = function (id) { return id === 'slideSizeTip' ? el : null; };
    new Function('$', decls[0] + '\n' + line)($);
    return el.hidden === false;
  } catch (e) { return 'threw ' + e; }
})();
show('running the page\'s own switch and line un-hides the tip', ran_line === true, ran_line);
var tag = (PG.match(/<p\b[^>]*\bid="slideSizeTip"[^>]*>/g) || []);
show('exactly one tip element, and its markup still starts hidden (the script shows it)', tag.length === 1 && /\shidden(\s|>)/.test(tag[0]), tag);

print('\n== 2. the place ==');
var card = PG.indexOf('id="slidesCard"'), note = PG.indexOf('id="slidesNote"'), tip = PG.indexOf('id="slideSizeTip"'), list = PG.indexOf('<div id="slides">');
var nextCard = PG.indexOf('class="scard"', card + 20);
show('the tip is in the Slides card, after its note and before the slide list', card > 0 && card < note && note < tip && tip < list && list < nextCard, [card, note, tip, list, nextCard]);

print('\n== 3. the words ==');
var tipText = (PG.match(/<p\b[^>]*\bid="slideSizeTip"[^>]*>([\s\S]*?)<\/p>/) || [, ''])[1];
show('the tip says exactly what Dean was shown', tipText === TIP_WORDS, tipText);
var mw = /var MAXW=(\d+), MAXH=(\d+)/.exec(PG), cv = /var W=(\d+), H=(\d+), c=document\.createElement\("canvas"\)/.exec(PG);
show('1920 by 1080 is the size the upload shrinks to (MAXW/MAXH) and the canvas it is drawn on', !!mw && !!cv && mw[1] === '1920' && mw[2] === '1080' && cv[1] === '1920' && cv[2] === '1080' && tipText.indexOf('at ' + mw[1] + ' by ' + mw[2] + ' pixels') >= 0, [mw && mw.slice(1), cv && cv.slice(1)]);
show('no em or en dash, no capital-V VenuePlay, no price in the tip', !/[\u2013\u2014]|VenuePlay|\$|&#36;|&dollar;|\bAUD\b/.test(tipText), tipText);

if (bad) throw new Error('slide size tip: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
