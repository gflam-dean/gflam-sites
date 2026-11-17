/* FREE PUZZLES FOR A VENUE'S SOCIALS (Jobs row 268, INBOX 134: "free branded social puzzle packs in each
 * venue's account"; a competitor sells them at $30 a pack). Built 18 Nov 2026.
 *
 * Two kinds, both made by code from a short word list, so the answer is ALWAYS right: there is no fact
 * in a puzzle that somebody has to check.
 *   scramble   "Unscramble it": each word's letters shuffled, never left as the word itself
 *   vowels     "Fill in the vowels": A E I O U taken out, the spaces kept, Y kept (only when 4 or more
 *              letters are left and every word keeps 2, so it stays fair)
 * Each puzzle comes with its answer tile and two captions (the post, then the answer the next day).
 *
 * Plain functions, no page and no network, so tools/test-social-puzzles.js runs them in jsc. The
 * Marketing page (app/marketing.html) draws them on a canvas with the venue's own logo.
 *
 * pack()                  every puzzle, in order: [{ n, kind, clue, answer, puzzle, title, label }]
 * scramble(text, seed)    the shuffled text (same seed, same answer)
 * vowelless(text)         the text with A E I O U taken out
 * weekPick(date, count)   which puzzle is "this week's": moves on every Monday, same for everybody
 * fitLines(words, max)    split a puzzle into lines of at most max letters, never breaking a word
 * captions(p, venue)      { post, answer }: what to write under each tile
 * lightenInk(px)          black ink to white on a dark tile, no other colour touched (venue-logo rule)
 */
(function (root) {
  'use strict';

  /* What each word is. The clue is part of the puzzle, so it must be true of every word under it. */
  var WORDS = [
    ['A pub favourite', ['MEAT TRAY', 'SCHOONER', 'CHICKEN PARMI', 'FISH AND CHIPS', 'BEER GARDEN', 'HAPPY HOUR',
      'STEAK SANDWICH', 'GARLIC BREAD', 'SUNDAY ROAST', 'POOL TABLE', 'DARTBOARD', 'JUKEBOX']],
    ['An Aussie animal', ['KANGAROO', 'KOOKABURRA', 'PLATYPUS', 'WOMBAT', 'ECHIDNA', 'KOALA', 'CASSOWARY', 'QUOKKA']],
    ['An Aussie classic', ['VEGEMITE', 'LAMINGTON', 'MEAT PIE', 'SAUSAGE SIZZLE', 'PAVLOVA', 'BARBECUE']],
    ['You hear it on game night', ['TRIVIA NIGHT', 'MUSICAL BINGO', 'LEADERBOARD', 'RAFFLE TICKET', 'FULL HOUSE', 'BONUS ROUND']]
  ];
  var KINDS = {
    scramble: { title: 'Unscramble it', label: 'Unscramble' },
    vowels: { title: 'Fill in the vowels', label: 'Fill in the vowels' }
  };

  /* A small, fixed random: the same seed always gives the same shuffle, so a puzzle never changes
     between the preview, the download and next week. */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }

  function shuffleWord(w, r) {
    if (w.length < 2) return w;
    var same = true;
    for (var k = 1; k < w.length; k++) if (w.charAt(k) !== w.charAt(0)) same = false;
    if (same) return w;
    for (var tries = 0; tries < 50; tries++) {
      var a = w.split('');
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      var out = a.join('');
      if (out !== w) return out;
    }
    return w.slice(1) + w.charAt(0);   // never left as the word itself
  }
  function scramble(text, seed) {
    var r = rng(seed);
    return String(text).split(' ').map(function (w) { return shuffleWord(w, r); }).join(' ');
  }
  function vowelless(text) { return String(text).replace(/[AEIOU]/g, ''); }
  /* Too little left to be fair ("KL" for KOALA, "MT P" for MEAT PIE): that word is only a scramble. */
  function fairVowels(text) {
    var left = vowelless(text).split(' ');
    return left.join('').length >= 4 && left.every(function (w) { return w.length >= 2; });
  }

  function pack() {
    var out = [], n = 0;
    ['scramble', 'vowels'].forEach(function (kind) {
      WORDS.forEach(function (g) {
        g[1].forEach(function (answer) {
          if (kind === 'vowels' && !fairVowels(answer)) return;
          n++;
          out.push({ n: n, kind: kind, clue: g[0], answer: answer, title: KINDS[kind].title, label: KINDS[kind].label,
            puzzle: kind === 'scramble' ? scramble(answer, hash(answer)) : vowelless(answer) });
        });
      });
    });
    /* Mixed, so the kinds and clues come round in turn rather than in blocks: taken in a fixed stride. */
    var mixed = [], step = 7, len = out.length, i = 0, seen = {};
    while (mixed.length < len) { while (seen[i]) i = (i + 1) % len; seen[i] = true; mixed.push(out[i]); i = (i + step) % len; }
    mixed.forEach(function (p, k) { p.n = k + 1; });
    return mixed;
  }

  /* Monday-to-Sunday weeks counted from Monday 5 Jan 2026, in the date's own calendar day. */
  function weekPick(date, count) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    var base = new Date(2026, 0, 5);
    var weeks = Math.floor(Math.round((d - base) / 86400000) / 7);
    return ((weeks % count) + count) % count;
  }

  function fitLines(text, max) {
    var lines = [], cur = '';
    String(text).split(' ').forEach(function (w) {
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function captions(p, venue) {
    var at = venue ? ' at ' + venue : '';
    var ask = p.kind === 'scramble' ? 'Can you unscramble this one?' : 'Can you fill in the vowels?';
    return {
      post: ask + ' Hint: ' + p.clue.charAt(0).toLowerCase() + p.clue.slice(1) + '. Drop your answer in the comments.',
      answer: 'The answer: ' + titleCase(p.answer) + '. Did you get it? See you on game night' + at + '.'
    };
  }
  function titleCase(s) { return String(s).toLowerCase().replace(/(^|\s)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }

  /* The venue-logo rule (Dean, 3 Nov 2026): on a dark tile, black ink turns white and NO other colour changes.
     Only near-black greys are touched (max channel 55 or less, channels within 40 of each other). */
  function lightenInk(px) {
    var changed = 0;
    for (var i = 0; i < px.length; i += 4) {
      if (px[i + 3] <= 10) continue;
      var r = px[i], g = px[i + 1], b = px[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn > 40 || mx > 55) continue;
      px[i] = px[i + 1] = px[i + 2] = 255; changed++;
    }
    return changed;
  }
  /* Is most of the logo's ink black? Then it needs lightenInk to show on the dark tile. */
  function mostlyDark(px) {
    var sum = 0, n = 0;
    for (var i = 0; i < px.length; i += 4) if (px[i + 3] > 40) { sum += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255; n++; }
    return n > 0 && sum / n < 0.28;
  }

  root.VPPuzzles = { WORDS: WORDS, KINDS: KINDS, pack: pack, scramble: scramble, vowelless: vowelless, weekPick: weekPick,
    fitLines: fitLines, fairVowels: fairVowels, captions: captions, titleCase: titleCase, lightenInk: lightenInk, mostlyDark: mostlyDark };
})(typeof window !== 'undefined' ? window : this);
