/* vp-musical-try.js -- THE MUSICAL BINGO TRIAL IN "PLAY A QUICK GAME" (Jobs 411; INBOX 135 step 4, 412 update 5: "musical bingo
   trial Tue 1 Dec"). The rules of the round, in one place, for /app/musical/play.html?demo=try.

   WHAT IT IS. The real musical bingo phone, on its own: a card of 24 well-known songs plus the free square, and the songs
   "called" one at a time, about every 8 seconds, with the title shown under the card. The lead marks them and taps
   "I've got a line". About two minutes. Joined to nothing: no account, no game Worker, no room, no text message, no feedback
   post. Nothing leaves the phone, so there is nothing to rate limit and nothing to bill.

   NO SOUND (on purpose, until Dean says otherwise). At a venue the host's device plays a 30 second clip of each song through
   the venue's PA, under the venue's own OneMusic licence. A lead trying this on their own phone is not at a licensed venue,
   so this trial streams nothing: it shows the title instead (TITLES ONLY: the title and artist are the words already printed
   on every card). Whether the trial may ever play clips is a question for Dean (builds/row-411-27nov.md).

     SONGS            30 songs from the venueplay library (same ids), 24 go on a card, the rest can be called and miss it
     deal(rand)       { cells: 25 entries, "FREE" at 12, the rest { title, song_id }; calls: CALLS songs in call order }
                      A line is GUARANTEED: one row, column or diagonal of the card is all called within the first LINE_BY
                      calls (Any line, the new-venue default). The other calls are the rest of the card and songs off it.
     lineDone(cells, calledIds)  true when any row, column or diagonal is covered (the free square counts)
     callAt(i)        when call i happens, in ms from the start;  endAt()  when the round ends with no claim
     artist(song_id)  the artist, for the line under the card

   Plain ES5, no dependencies, no network. Tested by tools/test-musical-try.js (jsc). No em dashes in anything a person reads. */
(function (root) {
  "use strict";
  var SONGS = [
    ["Wonderwall", "Oasis", "wonderwall-oasis"],
    ["Sweet Caroline", "Neil Diamond", "sweet-caroline-neil-diamond"],
    ["Never Gonna Give You Up", "Rick Astley", "never-gonna-give-you-up-rick-astley"],
    ["Don't Stop Believin'", "Journey", "don-t-stop-believin-journey"],
    ["Beds Are Burning", "Midnight Oil", "beds-are-burning-midnight-oil"],
    ["You're the Voice", "John Farnham", "you-re-the-voice-john-farnham"],
    ["Never Tear Us Apart", "INXS", "never-tear-us-apart-inxs"],
    ["Livin' on a Prayer", "Bon Jovi", "livin-on-a-prayer-bon-jovi"],
    ["Dancing Queen", "ABBA", "dancing-queen-abba"],
    ["Bohemian Rhapsody", "Queen", "bohemian-rhapsody-queen"],
    ["Khe Sanh", "Cold Chisel", "khe-sanh-cold-chisel"],
    ["Hey Ya!", "OutKast", "hey-ya-outkast"],
    ["Take On Me", "a-ha", "take-on-me-a-ha"],
    ["Hotel California", "Eagles", "hotel-california-remastered-eagles"],
    ["Africa", "Toto", "africa-toto"],
    ["Mr. Brightside", "The Killers", "mr-brightside-the-killers"],
    ["Mr. Blue Sky", "Electric Light Orchestra", "mr-blue-sky-electric-light-orchestra"],
    ["Come On Eileen", "Dexys Midnight Runners", "come-on-eileen-dexys-midnight-runners"],
    ["Don't Dream It's Over", "Crowded House", "don-t-dream-it-s-over-crowded-house"],
    ["Blinding Lights", "The Weeknd", "blinding-lights-the-weeknd"],
    ["Uptown Funk", "Mark Ronson", "uptown-funk-mark-ronson"],
    ["The Horses", "Daryl Braithwaite", "the-horses-daryl-braithwaite"],
    ["September", "Earth, Wind & Fire", "september-earth-wind-fire"],
    ["Eagle Rock", "Daddy Cool", "eagle-rock-daddy-cool"],
    ["Down Under", "Men at Work", "down-under-men-at-work"],
    ["Footloose", "Kenny Loggins", "footloose-kenny-loggins"],
    ["I Wanna Dance with Somebody (Who Loves Me)", "Whitney Houston", "i-wanna-dance-with-somebody-who-loves-me-whitney-houston"],
    ["Summer of '69", "Bryan Adams", "summer-of-69-bryan-adams"],
    ["Throw Your Arms Around Me", "Hunters & Collectors", "throw-your-arms-around-me-hunters-collectors"],
    ["Shut Up and Dance", "WALK THE MOON", "shut-up-and-dance-walk-the-moon"]
  ];
  var CALLS = 12,          // songs called in the round
      LINE_BY = 9,         // a line is complete by this call at the latest
      FIRST_MS = 2500,     // the first song, after the card has had a moment on screen
      GAP_MS = 8000,       // one song every 8 s (a real night is about 30 s, with the music)
      TAIL_MS = 20000;     // after the last song, time to claim before the round ends
  var LINES = (function () {
    var out = [], r, c;
    for (r = 0; r < 5; r++) out.push([r * 5, r * 5 + 1, r * 5 + 2, r * 5 + 3, r * 5 + 4]);
    for (c = 0; c < 5; c++) out.push([c, c + 5, c + 10, c + 15, c + 20]);
    out.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
    return out;
  })();
  var BY_ID = {};
  SONGS.forEach(function (s) { BY_ID[s[2]] = s; });

  function rnd(rand) { return typeof rand === "function" ? rand : Math.random; }
  function shuffle(a, rand) {
    var r = rnd(rand), i, j, t;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); if (j > i) j = i; t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function song(s) { return { title: s[0], song_id: s[2] }; }

  function deal(rand) {
    var r = rnd(rand), pool = shuffle(SONGS.slice(), r), onCard = pool.slice(0, 24), off = pool.slice(24);
    var cells = [], k = 0, i;
    for (i = 0; i < 25; i++) cells.push(i === 12 ? "FREE" : song(onCard[k++]));
    var line = LINES[Math.floor(r() * LINES.length) % LINES.length];
    var need = line.filter(function (x) { return x !== 12; }).map(function (x) { return cells[x]; });
    var needIds = {}; need.forEach(function (c) { needIds[c.song_id] = true; });
    /* The other calls: the rest of the card and up to two songs off it, shuffled. */
    var rest = cells.filter(function (c) { return c !== "FREE" && !needIds[c.song_id]; });
    var others = shuffle(rest.concat(off.slice(0, 2).map(song)), r).slice(0, CALLS - need.length);
    /* The line's songs go in among the first LINE_BY calls: pick their places, fill the rest in order. */
    var slots = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8].slice(0, LINE_BY), r).slice(0, need.length).sort(function (a, b) { return a - b; });
    var calls = [], ni = 0, oi = 0;
    shuffle(need, r);
    for (i = 0; i < CALLS; i++) calls.push(slots.indexOf(i) >= 0 ? need[ni++] : others[oi++]);
    return { cells: cells, calls: calls, line: line.slice() };
  }

  function lineDone(cells, calledIds) {
    var set = {}; (calledIds || []).forEach(function (id) { set[id] = true; });
    return LINES.some(function (l) {
      return l.every(function (i) { var c = cells[i]; return i === 12 || c === "FREE" || !!(c && set[c.song_id]); });
    });
  }
  function callAt(i) { return FIRST_MS + i * GAP_MS; }
  function endAt() { return callAt(CALLS - 1) + TAIL_MS; }
  function artist(id) { var s = BY_ID[id]; return s ? s[1] : ""; }

  root.VPMusicalTry = { SONGS: SONGS, LINES: LINES, CALLS: CALLS, LINE_BY: LINE_BY, FIRST_MS: FIRST_MS, GAP_MS: GAP_MS, TAIL_MS: TAIL_MS,
    deal: deal, lineDone: lineDone, callAt: callAt, endAt: endAt, artist: artist };
})(this);
