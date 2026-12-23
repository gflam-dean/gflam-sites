/* THE MONTHLY OFFER ROWS, IN ONE FILE (29 Oct 2026).

   Every /offer-<mon> address is served from nsw.html (by _redirects), and that page reads its rows
   here: the row its address names, exactly as when the table was written out inside the page.
   Then it asks the billing Worker (GET /founding?code=) whether the code is still open, and says
   the offer has ended if it is not: FOUNDING_CODES in Cloudflare decides the price.

   THE HOMEPAGE NEVER LOADS THIS FILE. Dean, 29 Oct 2026: "Never put offers on the home page unless
   I say so." The homepage sells the standard rate; tools/site-offer-footer-in-chrome.test.py holds
   it to that.

   A new month is a new row here, its code added to FOUNDING_CODES on the day its campaign starts,
   and WRITTEN_FOR moved together with the vpc-date / vpc-day spans typed into nsw.html (the gate
   holds those to this row). Each code ENDS by itself at the end of its month, Brisbane time, in the
   Worker (vpaCodeInDate).

   ENDED ROWS STAY (1 Nov 2026). /nsw and /offer-oct are already in venues' inboxes, so an ended
   month keeps its row and is marked `ended: true` once its month is out. The page still asks the
   Worker, which answers open:false, and the page then says "This offer ended on <day>" and quotes
   only the standard rate (nsw.html, tools/offer-ended-in-chrome.test.py). The gate's "no founding
   page has outlived its own deadline" stays red for a row whose month has ended and is NOT marked.

   OR MARKED AHEAD, TO END BY THE DATE (row 659, review M1, 19 Dec 2026). `endsWithMonth: true` on a row counts it as
   marked ended from 00:00 Brisbane on the 1st of the month after its code's month (codeEnded below), and not a moment
   before. So the mark can ship in a release before the month is out: until then every page behaves as if the row were
   unmarked, from then as if it said `ended: true`. Read it with endedAt(key, nowMs), never row.ended alone.
   tools/test-offer-jan1-by-date-19dec.js holds both halves with fixed clocks; release-check.py reads the mark too. */
(function (root) {
  /* THE DECEMBER COUNTDOWN'S LAST DAY, IN ONE PLACE (Dean, 22 Nov 2026: "let's just do a new offer page,
     offer-dec-countdown"; "finish on December 10 and use that as the December offer"). /offer-dec-countdown is
     for the countdown emails to the venues that got the November offer. Change this ONE line (YYYY-MM-DD)
     and its date, its day and the moment the page says the offer ended all follow. Its code is
     OFFER-DEC-2026, which the Worker itself ends on 31 December; the page stops quoting $2.50 after this day. */
  var DEC_COUNTDOWN_ENDS = '2026-12-10';
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function dayWords(iso) {
    var m = /^(20\d\d)-(\d\d)-(\d\d)$/.exec(iso);
    return { day: Number(m[3]) + ' ' + MONTH_NAMES[Number(m[2]) - 1], year: m[1] };
  }
  var CD = dayWords(DEC_COUNTDOWN_ENDS);
  var OFFERS = {
    oct: { code: 'OFFER-OCT-2026',    date: '31 October 2026',  day: '31 October',  month: 'October',  ended: true },
    nov: { code: 'OFFER-NOV-2026',  date: '30 November 2026', day: '30 November', month: 'November', ended: true },
    /* endsWithMonth (row 659, the 1 Jan 2027 duty, done by the date): ended from 1 Jan 2027 00:00 Brisbane, open before. */
    dec: { code: 'OFFER-DEC-2026',  date: '31 December 2026', day: '31 December', month: 'December', endsWithMonth: true },
    /* endsWithMonth (row 659 part 2, 23 Dec 2026): /offer-jan ends BY THE DATE on 1 Feb 2027 00:00 Brisbane, and the release gate stays green. */
    jan: { code: 'OFFER-JAN-2027',  date: '31 January 2027',  day: '31 January',  month: 'January', endsWithMonth: true },
    feb: { code: 'OFFER-FEB-2027',  date: '28 February 2027', day: '28 February', month: 'February' },
    mar: { code: 'OFFER-MAR-2027',  date: '31 March 2027',    day: '31 March',    month: 'March'    },
    /* /offer-dec-countdown: a row of its own, ending on DEC_COUNTDOWN_ENDS (endsOn), not at the end of its code's month. */
    'dec-countdown': { code: 'OFFER-DEC-2026', date: CD.day + ' ' + CD.year, day: CD.day, month: 'December', endsOn: DEC_COUNTDOWN_ENDS }
  };
  /* THE ROW THE WORDS IN nsw.html ARE WRITTEN FOR (the campaign being sent now). Every
     /offer-<mon> address is that one file, so the dates typed into its HTML are what a reader
     without JavaScript (a crawler, a link preview, curl) sees on ALL of them. The gate holds the
     typed dates to this row, and goes red once this row's month has ended. */
  var WRITTEN_FOR = 'jan';

  /* AN ADDRESS ALREADY IN INBOXES THAT SERVES A LATER MONTH'S PAGE (Dean, 10 Nov 2026: "use a January code
     for what we're starting to send tomorrow"). /offer-dec went to about 250 inboxes on 10 Nov, so it
     serves the JANUARY page and OFFER-JAN-2027 (31 January 2027), the same way /offer-oct was moved on to
     November. OFFER-DEC-2026 stays a code in FOUNDING_CODES and simply ends on 31 December with no page
     of its own. The Worker is untouched: each code still ends with its own month. */
  var SERVES = { dec: 'jan' };
  /* /offer-nov NOW SERVES THE DECEMBER COUNTDOWN (Dean, 22 Nov 2026: no separate page, the countdown emails go to the
     November address, and ONLY that address: /gflam and /coaster keep showing today's own month). It shows the 'dec-countdown' row: OFFER-DEC-2026 and the day in DEC_COUNTDOWN_ENDS at the top,
     and says the offer ended the morning after that day, Brisbane. OFFER-NOV-2026 stays as a row and as a code: it is history, and the
     Worker ends it on 30 November by itself. /offer-dec-countdown is kept as an alias of the same row. */
  var ADDRESS_SERVES = { nov: 'dec-countdown' };

  /* THE ROW FOR TODAY (Dean, 4 Nov 2026). The row whose code belongs to this calendar month in
     Brisbane (UTC+10 all year, no daylight saving): the code the billing Worker honours today
     (vpaCodeInDate ends each code with its month). The year comes from the code, so a 'nov' row
     written for 2026 is never picked in November 2027. No row for this month, or the row is
     marked ended: null, and the caller shows the standard rate. */
  var MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function forDate(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var d = new Date(now + 10 * 3600 * 1000);
    var key = MON3[d.getUTCMonth()], row = OFFERS[key];
    if (!row || rowEndedAt(row, now)) return null;
    var y = /-(20\d\d)$/.exec(row.code || '');
    if (!y || Number(y[1]) !== d.getUTCFullYear()) return null;
    return key;
  }

  /* THE OFFER IN FORCE (row 1050, Dean 3 Dec 2026): from each row's Brisbane day, the code being SOLD (the campaign being
     sent, WRITTEN_FOR's row), whatever the calendar month says. 10 Nov: "use a January code for what we're starting to send
     tomorrow", so from 11 Nov it is OFFER-JAN-2027 while December's own code still runs. The rows are the Mac's
     offer-lists/offer-calendar.json ('from' = the day outreach starts carrying that offer). The billing Worker holds a COPY
     (VPA_OFFER_IN_FORCE, vpaOfferInForce in venueplay-api-FULL.js) for HQ's setups, self sign-ups and welcomes;
     tools/test-offer-start-deadline.js section 11 holds the two equal. A new campaign month = a new row in BOTH. */
  var IN_FORCE = [
    { from: '2026-10-10', code: 'OFFER-NOV-2026' },
    { from: '2026-11-10', code: 'OFFER-DEC-2026' },
    { from: '2026-11-11', code: 'OFFER-JAN-2027' },
    { from: '2027-01-07', code: 'OFFER-FEB-2027' },
    { from: '2027-02-01', code: 'OFFER-MAR-2027' }
  ];
  /* A code whose every OFFERS row is marked ended (at nowMs: endsWithMonth counts from its date) is not sold (the
     Worker: not in FOUNDING_CODES). */
  function rowEnded(code, nowMs) {
    var seen = false, open = false;
    for (var k in OFFERS) if (OFFERS[k].code === code) { seen = true; if (!rowEndedAt(OFFERS[k], nowMs)) open = true; }
    return seen && !open;
  }
  function codeEnded(code, nowMs) {
    var m = /-([A-Z]{3})-(20\d\d)$/.exec(code || '');
    if (!m) return false;
    var mi = MON3.indexOf(m[1].toLowerCase());
    return mi < 0 || nowMs >= Date.UTC(Number(m[2]), mi + 1, 1) - 10 * 3600 * 1000;
  }
  /* Is this row marked ended at nowMs: `ended: true`, or `endsWithMonth: true` and its code's month over in Brisbane. */
  function rowEndedAt(row, nowMs) {
    if (!row) return false;
    if (row.ended === true) return true;
    return row.endsWithMonth === true && codeEnded(row.code, nowMs == null ? Date.now() : nowMs);
  }
  function endedAt(key, nowMs) { return rowEndedAt(OFFERS[key], nowMs); }
  /* The code in force at nowMs: the latest IN_FORCE row whose day has come, while its month runs, or today's own row
     (forDate), whichever ends later; null when neither. Rows marked ended never count. */
  function inForce(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var today = new Date(now + 10 * 3600 * 1000).toISOString().slice(0, 10);
    var cal = null;
    IN_FORCE.forEach(function (r) { if (r.from <= today && !codeEnded(r.code, now) && !rowEnded(r.code, now)) cal = r.code; });
    var k = forDate(now), month = k ? OFFERS[k].code : null;
    if (!cal) return month;
    if (!month) return cal;
    var end = function (c) { var m = /-([A-Z]{3})-(20\d\d)$/.exec(c); return Number(m[2]) * 12 + MON3.indexOf(m[1].toLowerCase()); };
    return end(cal) > end(month) ? cal : month;
  }

  /* WRITTEN_FOR BY THE DATE (row 659 part 2, 23 Dec 2026). 'the campaign being sent now' is the latest IN_FORCE row whose
     Brisbane day has come, so the typed words move to February on 7 Jan 2027 and to March on 1 Feb 2027 with no hand edit on
     the day. The literal `var WRITTEN_FOR = 'jan'` above stays the baseline the release gate reads (it only needs a row that
     exists; typed words are undated). Before the first IN_FORCE row, or for a code with no row, it falls back to that literal. */
  function writtenForAt(nowMs) {
    var now = nowMs == null ? Date.now() : nowMs;
    var today = new Date(now + 10 * 3600 * 1000).toISOString().slice(0, 10), code = null;
    IN_FORCE.forEach(function (r) { if (r.from <= today) code = r.code; });
    var m = /-([A-Z]{3})-(20\d\d)$/.exec(code || '');
    var key = m ? MON3[MON3.indexOf(m[1].toLowerCase())] : null;
    return key && OFFERS[key] && OFFERS[key].code === code ? key : WRITTEN_FOR;
  }
  WRITTEN_FOR = writtenForAt(Date.now());

  /* THE GFLAM GROUP SITE'S BANNER LINK, venueplay.com.au/gflam (Dean, 4 Nov 2026: "if someone
     lands on the Gflam group website and clicks the venueplay banner, send them to a discount
     link because they've come from us"). _redirects serves /gflam from this same page, and it
     shows whichever month's row is live today, so the group site never needs editing when the
     month rolls over. Past the last row it falls back to October, which is ended: the page then
     says the offer ended and quotes the standard rate, never a price the Worker will not charge.
     vp-subscribe.js tags a visit to /gflam as utm_source=gflam.com.au, so the sign-up is counted
     in HQ > Reports. */
  /* /gflam or one tracked-link code after it (/gflam/MPYXPG), 22 Nov 2026. Written as two alternatives, not "gflam(...)?":
     check-defs reads a word followed by a bracket as a call (release-check B). */
  function isGflam(pathname) { return /^\/gflam\/?$|^\/gflam\/[A-Za-z0-9_-]+\/?$/i.test(pathname || ''); }
  /* THE DRINK COASTER'S LINK, venueplay.com.au/coaster (Dean, 4 Nov 2026, /live-here-now v2: "From a
     venue? Click here"). The same rule as /gflam: today's live offer, never the home page's price;
     vp-subscribe.js tags it utm_source=coaster. */
  function isCoaster(pathname) { return /^\/coaster\/?$|^\/coaster\/[A-Za-z0-9_-]+\/?$/i.test(pathname || ''); }

  /* The offer page: the row its address names (/offer-nov), today's row for /gflam, else October
     (/nsw, the link already in venues' inboxes). */
  function forPath(pathname, nowMs) {
    if (isGflam(pathname) || isCoaster(pathname)) {
      var today = forDate(nowMs);
      if (today && SERVES[today]) today = SERVES[today];
      return { key: today || 'oct', row: OFFERS[today || 'oct'] };
    }
    var p = pathname || '';
    var m = /^\/offer-dec-countdown(?![a-z0-9-])/i.exec(p) ? [0, 'dec-countdown'] : /^\/offer-([a-z]{3})\b/i.exec(p);
    var key = (m && OFFERS[m[1].toLowerCase()]) ? m[1].toLowerCase() : 'oct';
    if (SERVES[key]) key = SERVES[key];
    if (ADDRESS_SERVES[key]) key = ADDRESS_SERVES[key];
    return { key: key, row: OFFERS[key] };
  }
  root.VPOffer = { OFFERS: OFFERS, WRITTEN_FOR: WRITTEN_FOR, writtenForAt: writtenForAt, IN_FORCE: IN_FORCE, inForce: inForce, endedAt: endedAt, forPath: forPath, forDate: forDate, DEC_COUNTDOWN_ENDS: DEC_COUNTDOWN_ENDS, SERVES: SERVES, isGflam: isGflam, isCoaster: isCoaster };
})(typeof window !== 'undefined' ? window : this);
