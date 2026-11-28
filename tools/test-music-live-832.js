/* MUSIC LIVE FIX LIST, ONE TEST ROW PER CSV ROW (INBOX 832, 26 Nov 2026).
   reports/music-live-fixes-26nov.csv has 114 rows against the live song library (venueplay/data/musical-library.json, the file Pages serves
   and the musical console loads; no database copy). Each row below is one CSV row, matched by song id (every id is in the file exactly once;
   title and artist were also compared when the list was applied). What this pins, by the row's own action:
     hide             the song is hidden (hidden:true, a reason), still in the file, and in no playlist
     year             the year field says what the CSV says (Castle on the Hill 2017)
     mp-out           out of Modern Pop; and in the playlist the CSV names (its decade) so nothing is lost
     soul-move        out of Soul & Motown AND in Hip-Hop & R&B (Soul is for r&b/soul before 1980; 1980 onward is Hip-Hop & R&B)
     soul-out         out of Soul & Motown, already in Hip-Hop & R&B
     no-pl            in no playlist at all (the song stays in the file for search history)
     dup              (main 26 Nov 13:52 answer 34: HIDE, never delete) the duplicate row stays in the file, hidden, in no playlist; the kept id is in its place
     keep-in          Disco / Funk rows with no era rule: still in that playlist (the keeper id stands in for the Uptown Funk duplicate)
     keep-soul/keep-nonen  untouched: same playlists as before
   Plus the whole-file facts: every id once, nothing points at a missing song, no empty playlist, every playlist holds enough songs for a
   night (the console deals GAME_SONGS = 60 a night; the smallest playlist after this list, Soul & Motown, keeps 178), All the hits is exactly 1,000, the pinned totals.
   Run: jsc tools/test-music-live-832.js   (from the repo root) */
var ran = 0, bad = 0;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + saw : '')); } }
var LIB = JSON.parse(readFile('venueplay/data/musical-library.json'));
var byId = {}, idCount = {}; LIB.songs.forEach(function (s) { byId[s.id] = s; idCount[s.id] = (idCount[s.id] || 0) + 1; });
var PL = {}; LIB.playlists.forEach(function (p) { PL[p.id] = p.songIds; });
function inPl(i) { return LIB.playlists.filter(function (p) { return p.songIds.indexOf(i) >= 0; }).map(function (p) { return p.id; }).sort(); }
function has(pl, i) { return (PL[pl] || []).indexOf(i) >= 0; }
var PINROWS = 9135;
var ROWS = [
  ["hide", "i-wanna-sex-you-up-color-me-badd"],
  ["hide", "let-s-talk-about-sex-salt-n-pepa"],
  ["hide", "sex-candy-marcy-playground"],
  ["hide", "no-sex-for-ben-the-rapture"],
  ["hide", "heroin-girl-everclear"],
  ["hide", "cocaine-eric-clapton"],
  ["hide", "get-up-i-feel-like-being-a-sex-machine-feat-the-original-j-b-s-james-brown"],
  ["hide", "cocaine-and-whiskey-them-dirty-roses"],
  ["hide", "dope-calypso-violent-soho"],
  ["hide", "dished-male-stripper-purple-disco-machine"],
  ["hide", "dance-naked-john-mellencamp"],
  ["hide", "booty-wurk-one-cheek-at-a-time-feat-joey-galaxy-t-pain"],
  ["hide", "sexy-no-no-no-girls-aloud"],
  ["year", "castle-on-the-hill-acoustic-ed-sheeran", 2017],
  ["mp-out", "love-story-taylor-swift", "2000s"],
  ["mp-out", "just-dance-feat-colby-o-donis-lady-gaga", "2000s"],
  ["mp-out", "poker-face-lady-gaga", "2000s"],
  ["mp-out", "bad-romance-lady-gaga", "2000s"],
  ["mp-out", "umbrella-feat-ja-z-rihanna", "2000s"],
  ["mp-out", "don-t-stop-the-music-rihanna", "2000s"],
  ["mp-out", "single-ladies-put-a-ring-on-it-beyonc", "2000s"],
  ["mp-out", "halo-beyonc", "2000s"],
  ["mp-out", "this-love-maroon-5", "2000s"],
  ["mp-out", "good-life-onerepublic", "2000s"],
  ["mp-out", "apologize-onerepublic", "2000s"],
  ["mp-out", "yellow-coldplay", "2000s"],
  ["mp-out", "fix-you-coldplay", "2000s"],
  ["mp-out", "clocks-coldplay", "2000s"],
  ["mp-out", "valerie-mark-ronson", "2000s"],
  ["mp-out", "sexyback-feat-timbaland-justin-timberlake", "2000s"],
  ["mp-out", "cry-me-a-river-justin-timberlake", "2000s"],
  ["mp-out", "whatcha-say-jason-derulo", "2000s"],
  ["mp-out", "call-on-me-radio-mix-eric-prydz", "2000s"],
  ["mp-out", "underneath-the-radar-underworld", "80s-pop"],
  ["mp-out", "love-generation-bob-sinclar", "2000s"],
  ["mp-out", "waiting-for-tonight-jennifer-lopez", "90s"],
  ["mp-out", "are-you-gonna-go-my-way-lenny-kravitz", "90s"],
  ["soul-move", "fantasy-mariah-carey"],
  ["soul-move", "we-belong-together-mariah-carey"],
  ["soul-move", "always-be-my-baby-mariah-carey"],
  ["soul-move", "it-s-all-coming-back-to-me-now-celine-dion"],
  ["soul-move", "the-power-of-love-celine-dion"],
  ["soul-move", "my-heart-will-go-on-love-theme-from-titanic-celine-dion"],
  ["soul-move", "dance-with-my-father-luther-vandross"],
  ["soul-out", "endless-love-with-mariah-carey-luther-vandross"],
  ["soul-move", "sweet-love-anita-baker"],
  ["soul-move", "giving-you-the-best-that-i-got-anita-baker"],
  ["soul-move", "strokin-clarence-carter"],
  ["soul-move", "that-s-the-way-love-goes-janet-jackson"],
  ["soul-move", "alright-janet-jackson"],
  ["keep-soul", "reet-petite-jackie-wilson", ["soul-motown"]],
  ["soul-out", "the-best-tina-turner"],
  ["soul-out", "i-got-you-i-feel-good-james-brown"],
  ["keep-soul", "twilight-time-the-platters", ["soul-motown"]],
  ["keep-in", "don-t-leave-me-this-way-thelma-houston", "disco"],
  ["keep-in", "ain-t-no-mountain-high-enough-diana-ross", "disco"],
  ["keep-in", "i-want-you-back-the-jacksons", "disco"],
  ["keep-in", "give-me-just-a-little-more-time-chairmen-of-the-board", "disco"],
  ["keep-in", "got-to-be-real-cheryl-lynn", "disco"],
  ["keep-in", "theme-from-shaft-isaac-hayes", "disco"],
  ["keep-in", "word-up-cameo", "disco"],
  ["keep-in", "vogue-madonna", "disco"],
  ["keep-in", "boogie-shoes-kc-and-the-sunshine-band", "disco"],
  ["keep-in", "please-don-t-go-kc-and-the-sunshine-band", "disco"],
  ["keep-in", "groove-is-in-the-heart-deee-lite", "disco"],
  ["keep-in", "instant-replay-dan-hartman", "disco"],
  ["keep-in", "ladies-night-rerecorded-version-kool-and-the-gang", "disco"],
  ["keep-in", "jungle-boogie-kool-and-the-gang", "disco"],
  ["keep-in", "uptown-funk-mark-ronson", "disco"],
  ["keep-in", "get-lucky-feat-pharrell-williams-radio-edit-daft-punk", "disco"],
  ["keep-in", "happy-from-despicable-me-2-pharrell-williams", "disco"],
  ["keep-in", "can-t-stop-the-feeling-justin-timberlake", "disco"],
  ["keep-in", "24k-magic-bruno-mars", "disco"],
  ["keep-in", "treasure-bruno-mars", "disco"],
  ["keep-in", "locked-out-of-heaven-bruno-mars", "disco"],
  ["keep-in", "one-more-time-daft-punk", "disco"],
  ["keep-in", "harder-better-faster-stronger-daft-punk", "disco"],
  ["keep-in", "superstition-single-version-stevie-wonder", "disco"],
  ["keep-in", "signed-sealed-delivered-i-m-yours-stevie-wonder", "disco"],
  ["keep-in", "papa-was-a-rollin-stone-single-version-the-temptations", "disco"],
  ["keep-in", "i-ll-be-around-the-spinners", "disco"],
  ["keep-in", "shout-the-isley-brothers", "funk"],
  ["keep-in", "the-most-beautiful-girl-in-the-world-prince", "funk"],
  ["keep-in", "boom-shake-the-room-dj-jazzy-jeff-the-fresh-prince", "funk"],
  ["keep-in", "summertime-dj-jazzy-jeff-the-fresh-prince", "funk"],
  ["keep-in", "jungle-boogie-kool-and-the-gang", "funk"],
  ["keep-in", "get-lucky-feat-pharrell-williams-radio-edit-daft-punk", "funk"],
  ["keep-in", "uptown-funk-mark-ronson", "funk"],
  ["keep-in", "valerie-mark-ronson", "funk"],
  ["keep-in", "24k-magic-bruno-mars", "funk"],
  ["keep-in", "treasure-bruno-mars", "funk"],
  ["keep-in", "locked-out-of-heaven-bruno-mars", "funk"],
  ["keep-in", "happy-from-despicable-me-2-pharrell-williams", "funk"],
  ["keep-in", "can-t-stop-the-feeling-justin-timberlake", "funk"],
  ["keep-in", "shoop-salt-n-pepa", "funk"],
  ["keep-in", "this-is-how-we-do-it-montell-jordan", "funk"],
  ["keep-in", "that-s-the-way-love-goes-janet-jackson", "funk"],
  ["keep-in", "hallelujah-rufus-wainwright", "funk"],
  ["no-pl", "hips-don-t-lie-featuring-wyclef-jean-en-espa-ol-shakira"],
  ["no-pl", "la-copa-de-la-vida-la-cancion-oficial-de-la-copa-mundial-francia-98-ricky-martin"],
  ["no-pl", "despacito-mandarin-version-feat-jj-lin-luis-fonsi"],
  ["keep-nonen", "gangnam-style-psy", ["2010s", "all-the-hits", "modern-pop", "pop"]],
  ["keep-nonen", "gasolina-daddy-yankee", ["2000s"]],
  ["keep-nonen", "99-luftballons-nena", ["80s-pop", "pop"]],
  ["keep-nonen", "jai-ho-you-are-my-destiny-feat-nicole-scherzinger-a-r-rahman-the-pussycat-dolls", ["2000s", "pop"]],
  ["keep-nonen", "pink-venom-blackpink", ["2020s", "all-the-hits", "modern-pop", "pop"]],
  ["keep-nonen", "shut-down-blackpink", ["2020s", "modern-pop", "pop"]],
  ["keep-nonen", "my-universe-coldplay-x-bts", ["2020s", "modern-pop", "pop"]],
  ["keep-nonen", "boy-with-luv-bts", ["2010s", "hip-hop-r-b"]],
  ["dup", "here-i-go-again-whitesnake", "here-i-go-again-1987-version-2017-remaster-whitesnake"],
  ["dup", "common-people-full-length-version-pulp", "common-people-pulp"],
  ["dup", "move-on-up-single-edit-curtis-mayfield", "move-on-up-curtis-mayfield"],
  ["dup", "uptown-funk-mark-ronson", "uptown-funk-feat-bruno-mars-mark-ronson"],
  ["dup", "rush-troye-sivan-pinkpantheress-and-hyunjin", "rush-troye-sivan"]
];
print('\n== 1. one check per CSV row (' + ROWS.length + ' rows) ==');
show('the table holds all 114 CSV rows', ROWS.length === 114, ROWS.length);
ROWS.forEach(function (r) {
  var k = r[0], i = r[1], s = byId[i], ok = false, saw = '';
  if (k === 'dup') {
    var keep = r[2];
    ok = !!byId[i] && byId[i].hidden === true && !!byId[i].hiddenWhy && inPl(i).length === 0 && !!byId[keep] && !byId[keep].hidden; saw = 'dup row: file=' + !!byId[i] + ' hidden=' + (byId[i] && byId[i].hidden) + ' playlists=' + inPl(i).join(',');
  } else if (k === 'keep-in' && i === 'uptown-funk-mark-ronson') {
    ok = has(r[2], 'uptown-funk-feat-bruno-mars-mark-ronson'); saw = r[2] + ' lost the kept Uptown Funk id';
  } else if (!s) { show(k + ' ' + i, false, 'not in the file'); return; }
  else if (k === 'hide') { ok = s.hidden === true && !!s.hiddenWhy && inPl(i).length === 0; saw = 'hidden=' + s.hidden + ' in ' + inPl(i).join(','); }
  else if (k === 'year') { ok = s.year === r[2]; saw = s.year; }
  else if (k === 'mp-out') { ok = !has('modern-pop', i) && has(r[2], i); saw = 'modern-pop=' + has('modern-pop', i) + ' ' + r[2] + '=' + has(r[2], i); }
  else if (k === 'soul-move' && i === 'strokin-clarence-carter') { ok = s.hidden === true && !!s.hiddenWhy && inPl(i).length === 0; saw = 'hidden=' + s.hidden + ' in ' + inPl(i).join(','); }
  else if (k === 'soul-move') { ok = !has('soul-motown', i) && has('hip-hop-r-b', i); saw = 'soul=' + has('soul-motown', i) + ' hiphop=' + has('hip-hop-r-b', i); }
  else if (k === 'soul-out') { ok = !has('soul-motown', i) && has('hip-hop-r-b', i); saw = 'soul=' + has('soul-motown', i) + ' hiphop=' + has('hip-hop-r-b', i); }
  else if (k === 'no-pl' && i.indexOf('hips-don-t-lie') === 0) { ok = JSON.stringify(inPl(i)) === JSON.stringify(['2000s', 'all-the-hits', 'pop']); saw = inPl(i).join(','); }
  else if (k === 'no-pl') { ok = inPl(i).length === 0; saw = inPl(i).join(','); }
  else if (k === 'keep-in') {
    var who = i === 'uptown-funk-mark-ronson' ? 'uptown-funk-feat-bruno-mars-mark-ronson' : i;
    ok = has(r[2], who); saw = r[2] + ' lost ' + who;
  } else { ok = JSON.stringify(inPl(i)) === JSON.stringify(r[2]); saw = inPl(i).join(',') + ' vs ' + r[2].join(','); }
  show(k + ' ' + i + (k === 'keep-in' ? ' [' + r[2] + ']' : ''), ok, saw);
});

print('\n== 1b. main 26 Nov 13:52 answers (INBOX 857 items 34, 35) ==');
show('answer 35 overrides CSV non-English row Hips Dont Lie (Spanish): kept in All the hits, 2000s and Pop', JSON.stringify(inPl('hips-don-t-lie-featuring-wyclef-jean-en-espa-ol-shakira')) === JSON.stringify(['2000s', 'all-the-hits', 'pop']), inPl('hips-don-t-lie-featuring-wyclef-jean-en-espa-ol-shakira').join(','));
show('Despacito: the Mandarin row is the only Despacito and is in no playlist (out of the English ones)', LIB.songs.filter(function (s) { return /despacito/i.test(s.id); }).length === 1 && inPl('despacito-mandarin-version-feat-jj-lin-luis-fonsi').length === 0);
show('Tonight Is the Night is kept, not hidden, in Funk and Soul & Motown', !byId['tonight-is-the-night-betty-wright'].hidden && has('funk', 'tonight-is-the-night-betty-wright') && has('soul-motown', 'tonight-is-the-night-betty-wright'));
show('Strokin is hidden (with a reason) and in no playlist', byId['strokin-clarence-carter'].hidden === true && !!byId['strokin-clarence-carter'].hiddenWhy && inPl('strokin-clarence-carter').length === 0);

// Per playlist: the kept song is in every playlist its hidden duplicate used to be in (the playlists below are what the duplicate sat in on main 0c8b80eb4).
var DUPPL = {
  'here-i-go-again-1987-version-2017-remaster-whitesnake': ['80s-pop', '80s-rock', 'rock'],
  'common-people-pulp': ['90s', 'all-the-hits', 'rock'],
  'move-on-up-curtis-mayfield': ['70s', 'all-the-hits', 'funk', 'soul-motown'],
  'uptown-funk-feat-bruno-mars-mark-ronson': ['2010s', 'all-the-hits', 'disco', 'funk', 'hip-hop-r-b', 'modern-pop', 'pop'],
  'rush-troye-sivan': ['2020s']
};
Object.keys(DUPPL).forEach(function (keep) {
  var lost = DUPPL[keep].filter(function (pl) { return !has(pl, keep); });
  show('the kept song ' + keep + ' is in every playlist its duplicate was in', lost.length === 0, 'missing from ' + lost.join(','));
});

print('\n== 2. whole file ==');
var dupIds = Object.keys(idCount).filter(function (i) { return idCount[i] > 1; });
show('every song id is in the file once', dupIds.length === 0, dupIds.join(', '));
var missing = []; LIB.playlists.forEach(function (p) { p.songIds.forEach(function (i) { if (!byId[i]) missing.push(p.id + ':' + i); }); });
show('no playlist points at a song that is not there', missing.length === 0, missing.slice(0, 5).join(', '));
var dupIn = []; LIB.playlists.forEach(function (p) { var q = {}; p.songIds.forEach(function (i) { if (q[i]) dupIn.push(p.id + ':' + i); q[i] = 1; }); });
show('no song twice inside one playlist', dupIn.length === 0, dupIn.slice(0, 5).join(', '));
var small = LIB.playlists.filter(function (p) { return p.songIds.length < 100; }).map(function (p) { return p.id + '=' + p.songIds.length; });
show('every playlist holds at least 100 songs (the console deals GAME_SONGS = 60 a night, host.html; the smallest, Soul & Motown, keeps 178); none empty', small.length === 0 && LIB.playlists.length === 22, small.join(', '));
show('All the hits is exactly 1,000', PL['all-the-hits'].length === 1000, PL['all-the-hits'].length);
var hidden = LIB.songs.filter(function (s) { return s.hidden === true; }).length, rows = 0; LIB.playlists.forEach(function (p) { rows += p.songIds.length; });
show('Soul & Motown holds no song stamped after 1985 (the rule is before 1980; 1980-85 hand picks are tolerated)', PL['soul-motown'].every(function (i) { return !(byId[i].year > 1985); }),
     PL['soul-motown'].filter(function (i) { return byId[i].year > 1985; }).join(', '));
show('Modern Pop holds no song stamped before 2010', PL['modern-pop'].every(function (i) { return byId[i].year >= 2010; }), PL['modern-pop'].filter(function (i) { return byId[i].year < 2010; }).join(', '));
show('pinned totals (INBOX 832 + 857): 6740 songs (5 duplicate rows kept, hidden), 28 hidden (19 + 3 optional + 5 duplicates + Strokin), ' + PINROWS + ' playlist rows', LIB.songs.length === 6740 && hidden === 28 && rows === PINROWS, LIB.songs.length + '/' + hidden + '/' + rows);
print('\n' + ran + ' checks, ' + bad + ' failed');
if (!bad) print('ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error(bad + ' failed');
