/* THE MUSICAL BINGO TV LINE: "One line across wins: <prize>" (Jobs row 767; Dean picked option 1 on 20 Dec 2026).
   The wall's one sentence used to read "One line across wins a <prize>", which gave "One line across wins a More food".
   Now the prize follows a colon exactly as the host typed it, with no "a" or "an" put in front. No prize set (or the
   console's stand-ins "the prize", "No prize", "No prize this round"): the pattern alone, "One line across wins", as before.

   RUNS the shipped winsLine and shownPrize, lifted out of venueplay/app/musical/screen.html.

   Run from the repo root:  jsc tools/test-musical-tv-wording-20dec.js */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
function lit(name, text) { var m = new RegExp('var ' + name + '=(\\{[^}]*\\});').exec(text); if (!m) throw new Error('cannot find ' + name); return Function('return ' + m[1])(); }
var SCREEN = readFile('venueplay/app/musical/screen.html');
var PATTERN_NAMES = lit('PATTERN_NAMES', SCREEN);
var wl = new Function('PATTERN_NAMES', 'PATTERN_SHORT', lift(SCREEN, 'winsLine', 'musical/screen.html') + lift(SCREEN, 'shownPrize', 'musical/screen.html') + 'return winsLine;')(PATTERN_NAMES, lit('PATTERN_SHORT', SCREEN));

print('\n== 1. a prize: "<pattern> wins: <prize>", exactly as typed ==');
show('"One line across wins: More food" (it said "One line across wins a More food")', wl('one', 'More food') === 'One line across wins: More food', wl('one', 'More food'));
show('"One line across wins: meat tray"', wl('one', 'meat tray') === 'One line across wins: meat tray', wl('one', 'meat tray'));
show('no "an" before a vowel: "Two lines across wins: esky"', wl('two', 'esky') === 'Two lines across wins: esky', wl('two', 'esky'));
show('a prize that starts with "the": "Full house wins: the meat tray"', wl('full', 'the meat tray') === 'Full house wins: the meat tray', wl('full', 'the meat tray'));
show('a dollar prize: "Four corners wins: $50 bar tab"', wl('corners', '$50 bar tab') === 'Four corners wins: $50 bar tab', wl('corners', '$50 bar tab'));
show('"Any line wins: Meat tray"', wl('any', 'Meat tray') === 'Any line wins: Meat tray', wl('any', 'Meat tray'));
show('spaces round the prize are trimmed: "One line across wins: Meat tray"', wl('one', '  Meat tray ') === 'One line across wins: Meat tray', wl('one', '  Meat tray '));
show('"No prize needed bar tab" is a prize: "One line across wins: No prize needed bar tab"', wl('one', 'No prize needed bar tab') === 'One line across wins: No prize needed bar tab', wl('one', 'No prize needed bar tab'));

print('\n== 2. no prize: the pattern alone, no colon ==');
show('empty: "One line across wins"', wl('one', '') === 'One line across wins', wl('one', ''));
show('"the prize": "One line across wins"', wl('one', 'the prize') === 'One line across wins', wl('one', 'the prize'));
show('"No prize this round": "One line across wins"', wl('one', 'No prize this round') === 'One line across wins', wl('one', 'No prize this round'));
show('an unknown pattern falls back to "One line across"', wl('odd', 'Meat tray') === 'One line across wins: Meat tray', wl('odd', 'Meat tray'));

print('\n== 3. nothing else on the wall says "wins a" ==');
show('no "wins a " or "wins an " built anywhere in musical/screen.html', !/wins "\+\(|" wins a|"an " : "a "/.test(SCREEN));

if (bad) { print('\n' + bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');   // the gate's pass line (tools/passwording.py), R12 assembly 20 Dec
