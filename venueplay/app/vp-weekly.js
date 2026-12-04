/* THE ONCE-A-WEEK RULE, MIRRORED FOR THE HOST BEFORE THE ROOM IS IN.
 *
 * The Worker is the referee. venueplay-game.js checkWeeklyFormatLimit refuses a NEW trivia or
 * musical bingo night inside a rolling 7 days, and it runs on the GAME START route. That means
 * it fires after the host has opened the lobby, after the QR has gone up on the TV, and after
 * the room has scanned in. Being refused at that moment, in front of a full room, is the worst
 * possible time to learn it.
 *
 * So the console mirrors the rule and says it while the host is still on the setup screen.
 *
 * WHY THIS IS A SHARED FILE. The mirror was written for trivia on one day and never added to
 * musical bingo, even though the Worker rule covers both. A musical host still got the old
 * behaviour in full: lobby up, room seated, then a 429. That is the fault this repo keeps
 * getting bitten by, and the fix is not to copy the rule into the second console, it is to
 * have one rule that both ask. Found 12 Sep 2026.
 *
 * WHAT IT DELIBERATELY DOES NOT DO. It does not decide anything. It returns what to SAY, and
 * the console decides what to do with it. This is a mirror of a server rule read from a venue
 * row the console may have loaded minutes ago, so it can be wrong, which is exactly why the
 * host keeps a way to go ahead anyway.
 *
 * The three numbers below are the Worker's, and they have to stay the Worker's:
 *   WEEK          7 days, the limit itself
 *   RESUME_GRACE  8 hours, inside which a restart is the SAME night and is always allowed
 *   BNE_OFFSET    Brisbane is UTC+10 with no daylight saving, used only to name the day
 */
(function (root) {
  'use strict';

  var WEEK = 7 * 24 * 60 * 60 * 1000;
  var RESUME_GRACE = 8 * 60 * 60 * 1000;
  var BNE_OFFSET = 10 * 3600 * 1000;

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                'September', 'October', 'November', 'December'];

  /* "2026-09-19" -> "Saturday 19 September". Built in UTC on purpose: the string handed in is
     already the venue's calendar day (INBOX 1077), so reading it in local time would slide it by one. */
  function friendlyDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return iso;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
  }

  /* Any yyyy-mm-dd inside a server message becomes a day a person can read. The Worker's
     refusal carries a bare date, and "available from 2026-09-19" is not how anyone speaks. */
  function friendlyMsg(msg) {
    return String(msg == null ? '' : msg).replace(/\b(\d{4}-\d{2}-\d{2})\b/g, function (_, iso) {
      return friendlyDay(iso);
    });
  }

  /* THE VENUE'S OWN DAY (INBOX 1077, 3 Dec 2026), "YYYY-MM-DD", the Worker's venueLocalYmd: the "available from" day
     was Brisbane's, a day out for a Perth night started after 10pm or a Sydney one after midnight in daylight saving.
     No zone, or one this device cannot read: Brisbane's day, as before. */
  function localDay(ms, tz) {
    try {
      var o = {};
      new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Australia/Brisbane', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
      if (/^\d{4}$/.test(o.year || '') && /^\d{2}$/.test(o.month || '') && /^\d{2}$/.test(o.day || '')) return o.year + '-' + o.month + '-' + o.day;
    } catch (e) { /* below */ }
    return new Date(ms + BNE_OFFSET).toISOString().slice(0, 10);
  }

  /* venue: the vp_venues row the console holds. format: "trivia" or "musical".
     now: injectable for tests only.
     Returns null when there is nothing to say, otherwise { nextIso, nextDay, text }. */
  function check(venue, format, now) {
    if (!venue) return null;
    // HQ lifted the rule for this venue (vp_venues.weekly_limit_off, migration 107): the Worker
    // skips it, so the console must not warn about it either.
    if (venue.weekly_limit_off === true) return null;
    var col = format === 'musical' ? 'last_musical_at' : 'last_trivia_at';
    var label = format === 'musical' ? 'Musical bingo' : 'Trivia';
    var t = (now == null ? Date.now() : now);
    // A night the one-night pass paid for is picked back up like any other (migration 110).
    if (passNight(venue, format, t)) return null;
    var lastAt = venue[col];
    if (!lastAt) return null;
    var last = new Date(lastAt).getTime();
    if (isNaN(last)) return null;

    var elapsed = t - last;
    // Negative means the row is ahead of this device's clock. Say nothing rather than
    // guess: the Worker will decide, and a wrong warning is worse than none.
    if (elapsed < 0) return null;
    if (elapsed < RESUME_GRACE) return null;   // same night, picking it back up
    if (elapsed >= WEEK) return null;          // the week is up, nothing to warn about

    // HQ gave one more night and it is still waiting: the Worker will let this one start.
    if (passWaiting(venue, format, t)) return null;
    var nextIso = localDay(last + WEEK, venue.timezone);
    return {
      nextIso: nextIso,
      nextDay: friendlyDay(nextIso),
      text: label + ' has already run at this venue this week. Your next ' +
            label.toLowerCase() + ' night is available from '
    };
  }

  /* THE ONE-NIGHT PASS (migration 110, Dean 20 Oct 2026). HQ can let a venue start ONE more trivia
     or musical bingo night inside 24 hours. These are the game Worker's nightPassWaiting and its
     "a pass night is its own night" rule, in the same words, so the console never says "Trivia ran
     this week" to a host whose night the server is about to let start.
     format here is the console's word ("trivia" or "musical"); the venue row says musical_bingo. */
  function passFmt(format) { return format === 'musical' ? 'musical_bingo' : 'trivia'; }
  function passWaiting(venue, format, now) {
    if (!venue || !venue.night_pass_until || venue.night_pass_used_at) return false;
    var until = new Date(venue.night_pass_until).getTime();
    if (!(until > (now == null ? Date.now() : now))) return false;
    return venue.night_pass_format === 'either' || venue.night_pass_format === passFmt(format);
  }
  function passNight(venue, format, now) {
    if (!venue || !venue.night_pass_used_at || venue.night_pass_used_format !== passFmt(format)) return false;
    var since = (now == null ? Date.now() : now) - new Date(venue.night_pass_used_at).getTime();
    return since >= 0 && since < RESUME_GRACE;
  }

  /* THE FIRST-REAL-GAME NOTE (Dean, INBOX 168/170, 10 Nov 2026). A venue that has never run a real
     night of this format (the demo does not count and never uses the week) is told, before it
     starts, that trivia and musical bingo each run once a week, so it picks the night it wants.
     Information only: it never blocks. Returns text, or null when there is nothing to say (the
     venue has run one before, HQ lifted the rule, or no venue row). */
  function firstNote(venue, format) {
    if (!venue || venue.weekly_limit_off === true) return null;
    var col = format === 'musical' ? 'last_musical_at' : 'last_trivia_at';
    if (venue[col]) return null;
    var label = format === 'musical' ? 'musical bingo' : 'trivia';
    return 'This will be your first real ' + label + ' night. You can run ' + label + ' once a week, so start it on the night you want it. ' +
           'The try-it demo never uses that week, and a bingo, raffle or members draw can run as often as you like.';
  }

  root.VPWeekly = { firstNote: firstNote, check: check, friendlyDay: friendlyDay, friendlyMsg: friendlyMsg,
                    passWaiting: passWaiting, localDay: localDay, WEEK: WEEK, RESUME_GRACE: RESUME_GRACE };
}(typeof globalThis === 'object' ? globalThis : this));
