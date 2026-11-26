/* CHRISTMAS HOURS (INBOX 853, 26 Nov 2026): closed dates in the send window, and the closure words in the help desk.

   Dean's send window (7 Nov 2026) is Monday to Friday, 9 to 12 and 2 to 5 in the venue's own local time. Fri 25 Dec 2026
   is a weekday and Dean has said we are closed: with no closed date the window would send a card reminder on Christmas
   Day. VPA_CLOSED_DATES (comma separated YYYY-MM-DD, no date by default: Dean's call, INBOX 863) is read at the top of each request
   (vpaClosedInstall), judged in the venue's own calendar day (vpaSendLocal ymd), and what is due on a closed date is
   HELD to the next open window, never dropped. The help desk's acknowledgement says when we are back
   (vpaClosureAt: shown from 7 days before the first closed date to the first open weekday).

   Dates are FIXED (never the clock): Thu 24 Dec 2026, Fri 25 Dec, Sat 26, Sun 27, Mon 28 Dec, Tue 29 Dec, Fri 1 Jan 2027.
   Run from the repo root:  jsc tools/test-christmas-hours.js */
/* jsc has no URL or Response; the router needs a pathname and keeps the response's body. */
URL = function (u) { u = String(u); var q = u.indexOf('?'); var base = q >= 0 ? u.slice(0, q) : u; this.pathname = base.replace(/^https?:\/\/[^/]+/, '') || '/'; this.searchParams = { get: function () { return null; } }; };
Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
load('tools/rig-billing-worker.js');
var ran = 0, bad = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 400) : '')); } }
function section(t) { print(''); print(t); }
function utc(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h, mi || 0); }
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }
/* The offset of each state's clock on 24 Dec 2026 (daylight saving in NSW, ACT, VIC, TAS, SA; not QLD, NT, WA), in minutes. */
var OFF = { QLD: 600, NSW: 660, ACT: 660, VIC: 660, TAS: 660, SA: 630, NT: 570, WA: 480 };
function local(st, y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, 0, (h * 60 + (mi || 0)) - OFF[st]); }
function iso(ms) { return new Date(ms).toISOString(); }
function setList(v) { vpaClosedInstall(v === undefined ? {} : { VPA_CLOSED_DATES: v }); }
var XMAS = '2026-12-25';   // Dean has not answered yet (INBOX 863): the behaviour tests set it explicitly, the default is EMPTY
var STATES = ['QLD', 'NSW', 'ACT', 'VIC', 'TAS', 'SA', 'NT', 'WA'];

(async function () {
  section('1. The list: default, empty, set, rubbish');
  setList();
  check('not set: the default is NO closed date (Dean\'s call, INBOX 863)', vpaClosedList().length === 0 && !vpaClosedOn('2026-12-25') && !vpaClosedOn('2026-12-28'), vpaClosedList());
  setList('');
  check('set to empty: no closed date at all (the window exactly as before 26 Nov)', vpaClosedList().length === 0 && !vpaClosedOn('2026-12-25'), vpaClosedList());
  setList('2027-01-01, 2026-12-25 2026-12-28;2026-12-25');
  check('commas, spaces and semicolons split; sorted; a repeat is one', JSON.stringify(vpaClosedList()) === '["2026-12-25","2026-12-28","2027-01-01"]', vpaClosedList());
  setList('25 Dec, 2026-02-30, 2026-13-01, tomorrow, 2026-12-25');
  check('anything that is not a real YYYY-MM-DD is ignored (30 Feb, month 13, words), the real one stays', JSON.stringify(vpaClosedList()) === '["2026-12-25"]', vpaClosedList());
  vpaClosedInstall(null);
  check('no env at all: the default again (empty)', vpaClosedList().length === 0, vpaClosedList());

  section('2. Every state: Thu 24 Dec open, Fri 25 Dec closed and held to Mon 28 Dec 9am local');
  setList(XMAS);
  STATES.forEach(function (st) {
    var thu9 = local(st, 2026, 12, 24, 9), thu1659 = local(st, 2026, 12, 24, 16, 59), thu17 = local(st, 2026, 12, 24, 17);
    var fri9 = local(st, 2026, 12, 25, 9), fri1030 = local(st, 2026, 12, 25, 10, 30), fri15 = local(st, 2026, 12, 25, 15), mon9 = local(st, 2026, 12, 28, 9);
    check(st + ': Thu 24 Dec 9:00 and 16:59 local are open (ms itself)', vpaSendAllowedAt(st, thu9) === thu9 && vpaSendAllowedAt(st, thu1659) === thu1659, [iso(vpaSendAllowedAt(st, thu9)), iso(thu9)]);
    check(st + ': Thu 24 Dec 5pm local is held over Christmas to Mon 28 Dec 9:00 local', vpaSendAllowedAt(st, thu17) === mon9, iso(vpaSendAllowedAt(st, thu17)) + ' want ' + iso(mon9));
    check(st + ': Fri 25 Dec 9:00, 10:30 and 3pm local are NOT open, held to Mon 28 Dec 9:00 local', [fri9, fri1030, fri15].every(function (t) { return vpaSendAllowedAt(st, t) === mon9 && !vpaInSendWindow(t, st); }), [fri9, fri1030, fri15].map(function (t) { return iso(vpaSendAllowedAt(st, t)); }));
    check(st + ': Sat 26 Dec noon is held to Mon 28 Dec 9:00 (the weekend, as always)', vpaSendAllowedAt(st, local(st, 2026, 12, 26, 12)) === mon9);
  });
  setList('');
  STATES.forEach(function (st) {
    var fri9 = local(st, 2026, 12, 25, 9), fri16 = local(st, 2026, 12, 25, 16, 30);
    check(st + ' with an EMPTY list: Fri 25 Dec 9:00 and 4:30pm are open again (zero change from before)', vpaSendAllowedAt(st, fri9) === fri9 && vpaSendAllowedAt(st, fri16) === fri16);
  });

  section('3. The venue\'s OWN calendar day decides, across states');
  setList(XMAS);
  /* Perth is 3 hours behind Sydney in December: Thu 24 Dec 4:30pm Perth is already Fri 25 Dec 7:30pm in Sydney. */
  var perth = local('WA', 2026, 12, 24, 16, 30);
  check('Thu 24 Dec 4:30pm Perth (Fri 25 Dec 7:30pm Sydney): a Perth venue is still on Thursday, so OPEN', vpaSendAllowedAt('WA', perth) === perth, iso(vpaSendAllowedAt('WA', perth)));
  check('...and the same moment for a Sydney venue is Christmas evening: not open (and 7:30pm is out of hours anyway)', !vpaInSendWindow(perth, 'NSW'));
  var syd9 = local('NSW', 2026, 12, 25, 9);
  check('Fri 25 Dec 9am Sydney is Thu 24 Dec 8pm Brisbane: Sydney is closed, held to Mon 28 Dec 9am Sydney', vpaSendAllowedAt('NSW', syd9) === local('NSW', 2026, 12, 28, 9));
  check('Thu 24 Dec 4pm Brisbane (Fri 25 Dec 5pm Sydney) is open for Brisbane, shut for Sydney', vpaInSendWindow(bne(2026, 12, 24, 16, 0), 'QLD') && !vpaInSendWindow(bne(2026, 12, 24, 16, 0), 'NSW'));
  check('a state we do not know keeps Brisbane\'s clock: Fri 25 Dec 10am Brisbane is closed for null and for XX',
    vpaSendAllowedAt(null, bne(2026, 12, 25, 10, 0)) === bne(2026, 12, 28, 9, 0) && vpaSendAllowedAt('XX', bne(2026, 12, 25, 10, 0)) === bne(2026, 12, 28, 9, 0));
  check('vpaSendLocal now carries the local calendar day: Sydney at 23:30 UTC on 24 Dec is 25 Dec 10:30', vpaSendLocal('Australia/Sydney', utc(2026, 12, 24, 23, 30)).ymd === '2026-12-25' && vpaSendLocal('Australia/Brisbane', utc(2026, 12, 24, 23, 30)).ymd === '2026-12-25' && vpaSendLocal('Australia/Perth', utc(2026, 12, 24, 23, 30)).ymd === '2026-12-25' && vpaSendLocal('Australia/Perth', utc(2026, 12, 24, 15, 59)).ymd === '2026-12-24');

  section('4. More closed days: 28 Dec too, 1 Jan too, and a whole closed week (the search must still find an open hour)');
  setList('2026-12-25,2026-12-28');
  check('25 and 28 Dec closed: Fri 25 Dec 10am is held to Tue 29 Dec 9am Brisbane', vpaSendAllowedAt('QLD', bne(2026, 12, 25, 10, 0)) === bne(2026, 12, 29, 9, 0), iso(vpaSendAllowedAt('QLD', bne(2026, 12, 25, 10, 0))));
  check('...and Mon 28 Dec 9am itself is held to Tue 29 Dec 9am', vpaSendAllowedAt('QLD', bne(2026, 12, 28, 9, 0)) === bne(2026, 12, 29, 9, 0));
  check('...Tue 29 Dec 9am is open', vpaInSendWindow(bne(2026, 12, 29, 9, 0), 'QLD'));
  setList('2026-12-25,2026-12-28,2026-12-29,2026-12-30,2026-12-31,2027-01-01');
  var longHeld = vpaSendAllowedAt('QLD', bne(2026, 12, 24, 17, 0));
  check('closed 25 Dec to 1 Jan: Thu 24 Dec 5pm is held to Mon 4 Jan 9am Brisbane (10 days, past the old 8 day search bound), and that moment is itself open',
    longHeld === bne(2027, 1, 4, 9, 0) && vpaInSendWindow(longHeld, 'QLD'), iso(longHeld));
  check('...for Sydney and Perth too', vpaSendAllowedAt('NSW', local('NSW', 2026, 12, 24, 17)) === local('NSW', 2027, 1, 4, 9) && vpaSendAllowedAt('WA', local('WA', 2026, 12, 24, 17)) === local('WA', 2027, 1, 4, 9));
  setList('2026-12-25,2027-01-01');
  check('25 Dec and 1 Jan closed: Thu 31 Dec 4pm is open; Fri 1 Jan 9am is held to Mon 4 Jan 9am', vpaInSendWindow(bne(2026, 12, 31, 16, 0), 'QLD') && vpaSendAllowedAt('QLD', bne(2027, 1, 1, 9, 0)) === bne(2027, 1, 4, 9, 0));
  setList('2026-12-26');
  check('a Saturday in the list changes nothing (weekends were closed already): Thu 24 Dec 4pm open, Fri 25 Dec 9am open, Mon 28 Dec 9am open', vpaInSendWindow(bne(2026, 12, 25, 9, 0), 'QLD') && vpaInSendWindow(bne(2026, 12, 28, 9, 0), 'QLD'));

  section('5. Ordinary days are untouched (spot table, the 7 Nov rule), with 25 Dec closed as the test list');
  setList(XMAS);
  check('Mon 23 Nov 2026 9:00, 11:59, 14:00, 16:59 Brisbane open; 8:59, 12:00, 13:59, 17:00 not',
    [[9, 0], [11, 59], [14, 0], [16, 59]].every(function (h) { return vpaInSendWindow(bne(2026, 11, 23, h[0], h[1]), 'QLD'); }) && [[8, 59], [12, 0], [13, 59], [17, 0]].every(function (h) { return !vpaInSendWindow(bne(2026, 11, 23, h[0], h[1]), 'QLD'); }));
  check('Wed 23 Dec 2026 and Mon 28 Dec 2026 and Tue 29 Dec 2026 at 10am are open with 25 Dec closed', [23, 28, 29].every(function (d) { return vpaInSendWindow(bne(2026, 12, d, 10, 0), 'QLD'); }));
  check('Thu 24 Dec 5pm held to Mon 28 Dec for the default list (Fri 25 closed)', vpaSendAllowedAt('QLD', bne(2026, 12, 24, 17, 0)) === bne(2026, 12, 28, 9, 0));
  check('daylight saving edges still right: Mon 5 Apr 2027 9am Sydney is 23:00 UTC on 4 Apr; Mon 5 Oct 2026 9am Sydney is 22:00 UTC on 4 Oct',
    vpaSendAllowedAt('NSW', utc(2027, 4, 4, 20)) === utc(2027, 4, 4, 23) && vpaSendAllowedAt('NSW', utc(2026, 10, 4, 20)) === utc(2026, 10, 4, 22));

  section('6. The closure words (vpaClosureAt): derived from the list, Brisbane\'s day');
  setList(XMAS);
  check('Thu 17 Dec 10am (8 days ahead): nothing yet', vpaClosureAt(bne(2026, 12, 17, 10, 0)) === null);
  var c18 = vpaClosureAt(bne(2026, 12, 18, 10, 0));
  check('Fri 18 Dec (7 days ahead): the notice starts, not closed yet', c18 && c18.closed_now === false && c18.back_on === '2026-12-28' && c18.text === 'We are closed on Fri 25 Dec and will reply from Mon 28 Dec.', c18);
  var c25 = vpaClosureAt(bne(2026, 12, 25, 10, 0));
  check('Fri 25 Dec: closed now, the plain line from the order', c25 && c25.closed_now === true && c25.text === 'We are closed on Fri 25 Dec and will reply from Mon 28 Dec.', c25);
  check('Sat 26 and Sun 27 Dec: still closed until Monday', vpaClosureAt(bne(2026, 12, 26, 12, 0)).closed_now === true && vpaClosureAt(bne(2026, 12, 27, 12, 0)).back_on === '2026-12-28');
  check('Mon 28 Dec: back, no notice', vpaClosureAt(bne(2026, 12, 28, 9, 0)) === null && vpaClosureAt(bne(2026, 12, 28, 0, 5)) === null);
  check('Fri 25 Dec 11:30pm Brisbane is still the 25th; Sat 26 Dec 00:05 Brisbane is the 26th (both closed)', vpaClosureAt(bne(2026, 12, 25, 23, 30)).closed_now && vpaClosureAt(bne(2026, 12, 26, 0, 5)).closed_now);
  setList('2026-12-25,2026-12-28');
  var c2 = vpaClosureAt(bne(2026, 12, 21, 10, 0));
  check('25 and 28 Dec closed: one line naming both and Tue 29 Dec', c2 && c2.text === 'We are closed on Fri 25 Dec and Mon 28 Dec and will reply from Tue 29 Dec.' && c2.back_on === '2026-12-29', c2);
  setList('2026-12-25,2026-12-28,2027-01-01');
  var c3 = vpaClosureAt(bne(2026, 12, 29, 10, 0));
  check('after the first closure the next one shows (1 Jan, back Mon 4 Jan); Mon 28 Dec is still the first closure, and on 20 Dec 25 and 28 Dec read as one', c3 && c3.text === 'We are closed on Fri 1 Jan and will reply from Mon 4 Jan.' && vpaClosureAt(bne(2026, 12, 28, 10, 0)).back_on === '2026-12-29' && vpaClosureAt(bne(2026, 12, 20, 10, 0)).dates.length === 2, c3);
  check('three dates in one run read "A, B and C"', (function () { setList('2026-12-25,2026-12-28,2026-12-29'); return vpaClosureAt(bne(2026, 12, 25, 9, 0)).text; })() === 'We are closed on Fri 25 Dec, Mon 28 Dec and Tue 29 Dec and will reply from Wed 30 Dec.');
  setList('');
  check('empty list: no notice ever', vpaClosureAt(bne(2026, 12, 25, 10, 0)) === null && vpaClosureAt(bne(2026, 12, 20, 10, 0)) === null);
  setList('2026-12-25');
  check('after the closure is over (Jan 2027, Nov 2027): none', vpaClosureAt(bne(2027, 1, 5, 10, 0)) === null && vpaClosureAt(bne(2027, 11, 25, 10, 0)) === null);

  section('7. The help desk acknowledgement');
  function ack(brand, cat, ms) { return helpAckHtml({ ticket_no: 1001, brand: brand, category: cat, contact_name: 'Jo Smith' }, ms); }
  setList(XMAS);
  var aN = ack('venueplay', 'venue_support', bne(2026, 11, 26, 10, 0));
  check('an ordinary day: the same words as before, no closure line', aN.indexOf('Thanks, we\'ve got your message (ticket 1001). Someone from our team will read it and reply by email, usually the same business day.') !== -1 && aN.indexOf('We are closed') === -1);
  var aL = ack('venueplay', 'venue_support', bne(2026, 12, 21, 10, 0));
  check('the week before: the usual sentence AND the closure line under it', aL.indexOf('usually the same business day.') !== -1 && aL.indexOf('We are closed on Fri 25 Dec and will reply from Mon 28 Dec.') !== -1 && aL.indexOf('(ticket 1001)') !== -1);
  var aC = ack('venueplay', 'venue_support', bne(2026, 12, 25, 10, 0));
  check('on Fri 25 Dec: keeps the ticket number, no "usually the same business day", says closed and back Mon 28 Dec',
    aC.indexOf('Thanks, we\'ve got your message (ticket 1001). Someone from our team will read it and reply by email.</p>') !== -1 && aC.indexOf('usually the same business day') === -1 && aC.indexOf('We are closed on Fri 25 Dec and will reply from Mon 28 Dec.') !== -1);
  check('the phone line is left alone (the "game is on right now" sentence and 07 5228 3667 are as before: the Crazytel greeting is Dean\'s)', aC.indexOf('If a game is on right now') !== -1 && aC.indexOf('07 5228 3667') !== -1 && aN.indexOf('07 5228 3667') !== -1);
  var aP = ack('partyplay', 'general', bne(2026, 12, 25, 10, 0));
  check('PartyPlay gets the same neutral line, with no venueplay word in it', aP.indexOf('We are closed on Fri 25 Dec and will reply from Mon 28 Dec.') !== -1 && !/venueplay/i.test(vpaClosureAt(bne(2026, 12, 25, 10, 0)).text));
  setList('');
  var aE = ack('venueplay', 'venue_support', bne(2026, 12, 25, 10, 0));
  check('an EMPTY list on 25 Dec: the acknowledgement is exactly the ordinary one (zero change)', aE.indexOf('usually the same business day.') !== -1 && aE.indexOf('We are closed') === -1);
  setList('2026-12-25');
  var aNoNow = helpAckHtml({ ticket_no: 7, brand: 'venueplay', category: 'sales', contact_name: '' });
  check('with no clock given it reads the real clock and still returns a card', typeof aNoNow === 'string' && aNoNow.indexOf('ticket 7') !== -1);

  section('8. GET /help/closure (what the shared help widget reads)');
  function rq(path, env) { return _d.fetch({ method: 'GET', url: 'https://venueplay-api.example' + path, headers: { get: function () { return null; } }, text: function () { return Promise.resolve(''); } }, env || {}); }
  var r0 = await rq('/help/closure', { VPA_CLOSED_DATES: '' });
  var b0 = JSON.parse(r0.body);
  check('an empty list: { closure: null }', r0.status === 200 && b0.closure === null, r0.body);
  var r1 = await rq('/help/closure', { VPA_CLOSED_DATES: '2026-12-25' });
  var b1 = JSON.parse(r1.body);
  check('a set list answers the same shape (null today, a notice only inside the 7 days: the clock decides, so only the shape is pinned)', r1.status === 200 && ('closure' in b1) && (b1.closure === null || (typeof b1.closure.text === 'string' && /^We are closed on /.test(b1.closure.text))), r1.body);
  setList('2026-12-25');
  await rq('/help/closure', { VPA_CLOSED_DATES: '' });
  check('the fetch handler installs the env list at the top of the request: after a request whose env says empty, the list IS empty', vpaClosedList().length === 0, vpaClosedList());
  await rq('/help/closure', { VPA_CLOSED_DATES: '2026-12-28,2027-01-01' });
  check('...and a request whose env lists two dates puts those two in', JSON.stringify(vpaClosedList()) === '["2026-12-28","2027-01-01"]', vpaClosedList());
  await rq('/help/closure', {});
  check('...and a request with the variable not set puts the default back (EMPTY)', vpaClosedList().length === 0, vpaClosedList());
  setList('2026-12-25');
  var rc = await _d.fetch({ method: 'GET', url: 'https://venueplay-api.example/help/closure', headers: { get: function () { return null; } }, text: function () { return Promise.resolve(''); } }, { VPA_CLOSED_DATES: '' });
  check('/help/closure is a public GET (no sign-in asked): 200', rc.status === 200, rc.status);
  try { await _d.scheduled({}, { VPA_CLOSED_DATES: '2026-12-29' }, { waitUntil: function () {} }); } catch (e) {}
  check('the scheduled run installs the list too (its own entry point, not only fetch)', JSON.stringify(vpaClosedList()) === '["2026-12-29"]', vpaClosedList());

  section('9. The shared help widget (venueplay/app/vp-help.js and partyplay/lib/vp-help.js): the real closure code, run');
  var W1 = readFile('venueplay/app/vp-help.js'), W2 = readFile('partyplay/lib/vp-help.js');
  check('the two copies are byte for byte the same (one widget, two sites)', W1 === W2);
  var i0 = W1.indexOf('  var closureP = null;'), i1 = W1.indexOf('  /* ---- the form ---- */');
  check('the closure block is found in the widget', i0 > 0 && i1 > i0);
  var block = W1.slice(i0, i1);
  check('the closure block holds no brand word (venueplay AND PartyPlay share it)', !/venueplay|partyplay|party play/i.test(block.replace(/\/\*[\s\S]*?\*\//g, '')), block.slice(0, 80));
  function mkEl(tag, cls, text) { return { tag: tag, className: cls || '', textContent: text == null ? '' : text, hidden: false, id: '' }; }
  function runWidget(answer, fail) {
    var calls = [];
    var root = { fetch: function (u) { calls.push(u); if (fail) return Promise.reject(new Error('down')); return Promise.resolve({ json: function () { return Promise.resolve(answer); } }); } };
    var API = 'https://api.example';
    var fn = new Function('el', 'root', 'API', block + '; return { strip: closureStrip, line: closureLine };');
    var api = fn(mkEl, root, API);
    return { api: api, calls: calls };
  }
  var w1 = runWidget({ closure: { text: 'We are closed on Fri 25 Dec and will reply from Mon 28 Dec.' } });
  var st1 = w1.api.strip('2');
  check('the strip starts hidden, with its own id, and carries the call-line look', st1.hidden === true && st1.id === 'vphClosed2' && /vph-call/.test(st1.className) && st1.textContent === '');
  await w1.api.line();
  check('once the Worker answers, it shows the line, as text (never as HTML)', st1.hidden === false && st1.textContent === 'We are closed on Fri 25 Dec and will reply from Mon 28 Dec.', st1);
  var st1b = w1.api.strip('');
  await w1.api.line();
  check('it asks once for the whole page (two forms, one request) and from the Worker\'s own /help/closure', w1.calls.length === 1 && w1.calls[0] === 'https://api.example/help/closure' && st1b.hidden === false, w1.calls);
  var w2 = runWidget({ closure: null }); var st2 = w2.api.strip(''); await w2.api.line();
  check('an ordinary day (closure null): the strip stays hidden and empty', st2.hidden === true && st2.textContent === '');
  var w3 = runWidget(null, true); var st3 = w3.api.strip(''); await w3.api.line();
  check('the Worker cannot be reached: hidden, empty, no error thrown (the form is never held up)', st3.hidden === true && st3.textContent === '');
  var w4 = runWidget({ closure: { text: '<img src=x onerror=alert(1)>' } }); var st4 = w4.api.strip(''); await w4.api.line();
  check('a hostile line would be set as textContent, which the widget never parses as HTML', st4.textContent.indexOf('<img') === 0 && !('innerHTML' in st4));
  check('the strip is added above the call line in buildForm', W1.indexOf('f.appendChild(closureStrip(sfx));') > 0 && W1.indexOf('f.appendChild(closureStrip(sfx));') < W1.indexOf('if (ph) f.appendChild(callLine(ph, sfx));'));


  section('10. NO DATES BY DEFAULT (Dean\'s call, INBOX 863): an empty or unset list changes NOTHING a customer can see or feel');
  vpaClosedInstall({});
  var ZERO_DAYS = [bne(2026, 12, 17, 10, 0), bne(2026, 12, 18, 10, 0), bne(2026, 12, 21, 10, 0), bne(2026, 12, 24, 10, 0), bne(2026, 12, 25, 10, 0), bne(2026, 12, 26, 10, 0), bne(2026, 12, 28, 10, 0)];
  check('unset list: no closure words on ANY day from 17 Dec to 28 Dec (vpaClosureAt is null every time)', ZERO_DAYS.every(function (t) { return vpaClosureAt(t) === null; }));
  var plainAck = ack('venueplay', 'venue_support', bne(2026, 3, 10, 10, 0));
  check('unset list: the acknowledgement on 25 Dec is byte for byte the ordinary one (no sentence, no dropped promise), for venueplay and PartyPlay',
    ack('venueplay', 'venue_support', bne(2026, 12, 25, 10, 0)) === plainAck && ack('venueplay', 'venue_support', bne(2026, 12, 21, 10, 0)) === plainAck
    && ack('partyplay', 'general', bne(2026, 12, 25, 10, 0)) === ack('partyplay', 'general', bne(2026, 3, 10, 10, 0)));
  check('unset list: every state\'s window is open on Fri 25 Dec 9:00 and 4:30pm, and Thu 24 Dec 5pm is held to Fri 25 Dec 9:00 (as before 26 Nov)',
    STATES.every(function (st) { return vpaSendAllowedAt(st, local(st, 2026, 12, 25, 9)) === local(st, 2026, 12, 25, 9) && vpaSendAllowedAt(st, local(st, 2026, 12, 25, 16, 30)) === local(st, 2026, 12, 25, 16, 30)
      && vpaSendAllowedAt(st, local(st, 2026, 12, 24, 17)) === local(st, 2026, 12, 25, 9); }));
  var planUnset = vpaReminderPlan(bne(2026, 12, 2, 10, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('unset list: the card reminder calendar is unchanged (first sign-in Wed 2 Dec: 3 Mon 7 Dec, 23 Fri 25 Dec, 30 Fri 1 Jan)', planUnset === '3@2026-12-07 23@2026-12-25 30@2027-01-01', planUnset);
  var r10 = await rq('/help/closure', {});
  check('unset list: GET /help/closure answers { closure: null } and nothing else', r10.status === 200 && JSON.stringify(JSON.parse(r10.body)) === '{"closure":null}', r10.body);
  var r10b = await rq('/help/closure', { VPA_CLOSED_DATES: '' });
  check('...and an EMPTY variable answers the same', JSON.stringify(JSON.parse(r10b.body)) === '{"closure":null}', r10b.body);

  section('11. The card reminders around a closure: moved, never held past their day');
  setList(XMAS);
  var planC = vpaReminderPlan(bne(2026, 12, 2, 10, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('25 Dec closed, first sign-in Wed 2 Dec: day 23 (Fri 25 Dec) goes the working day BEFORE, Thu 24 Dec; day 3 and the last day are unchanged', planC === '3@2026-12-07 23@2026-12-24 30@2027-01-01', planC);
  setList('2026-12-25,2027-01-01');
  planC = vpaReminderPlan(bne(2026, 12, 2, 10, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('25 Dec and 1 Jan closed: day 23 Thu 24 Dec, the LAST day (Fri 1 Jan) Thu 31 Dec', planC === '3@2026-12-07 23@2026-12-24 30@2026-12-31', planC);
  setList('2026-12-25');
  planC = vpaReminderPlan(bne(2026, 12, 22, 10, 0)).map(function (r) { return r.day + '@' + r.date; }).join(' ');
  check('first sign-in Tue 22 Dec: day 3 (Fri 25 Dec, closed) goes Mon 28 Dec', planC.split(' ')[0] === '3@2026-12-28', planC);
  setList('');


  section('12. THE LAST-DAY EMAILS ARE MOVED BEFORE A CLOSURE, NEVER DROPPED (Opus review of 853, MUST 1)');
  setList(XMAS);
  var lastDay = function (signInYmd) { var ms = bne(+signInYmd.slice(0, 4), +signInYmd.slice(5, 7), +signInYmd.slice(8), 10, 0); return vpaReminderPlan(ms).filter(function (r) { return r.day === 30; })[0].date; };
  check('first sign-in Wed 25 Nov (month ends Fri 25 Dec): the day-30 card reminder is Thu 24 Dec, not Christmas Day', lastDay('2026-11-25') === '2026-12-24', lastDay('2026-11-25'));
  check('first sign-in Thu 26 Nov (ends Sat 26 Dec): Thu 24 Dec (Fri 25 closed, then the weekend)', lastDay('2026-11-26') === '2026-12-24', lastDay('2026-11-26'));
  check('first sign-in Fri 27 Nov (ends Sun 27 Dec): Thu 24 Dec', lastDay('2026-11-27') === '2026-12-24', lastDay('2026-11-27'));
  check('first sign-in Mon 30 Nov (ends Wed 30 Dec): Wed 30 Dec itself', lastDay('2026-11-30') === '2026-12-30', lastDay('2026-11-30'));
  check('the cancelled-venue last-day email (two days before, moved back): last day Sun 27 Dec -> Thu 24 Dec; Mon 28 Dec -> Thu 24 Dec; Tue 29 Dec -> Thu 24 Dec (Sun 27, back over the weekend and the closed Friday); Wed 30 Dec -> Mon 28 Dec',
    vpaLastDayDue('2026-12-27') === '2026-12-24' && vpaLastDayDue('2026-12-28') === '2026-12-24' && vpaLastDayDue('2026-12-29') === '2026-12-24' && vpaLastDayDue('2026-12-30') === '2026-12-28',
    [vpaLastDayDue('2026-12-27'), vpaLastDayDue('2026-12-28'), vpaLastDayDue('2026-12-29'), vpaLastDayDue('2026-12-30')]);
  setList('');
  check('an EMPTY list: first sign-in Wed 25 Nov day 30 is Fri 25 Dec and the Sun 27 Dec last day is due Fri 25 Dec (exactly as before)', lastDay('2026-11-25') === '2026-12-25' && vpaLastDayDue('2026-12-27') === '2026-12-25', [lastDay('2026-11-25'), vpaLastDayDue('2026-12-27')]);
  var rh = await rq('/help/closure', { VPA_CLOSED_DATES: '' });
  check('GET /help/closure carries Cache-Control: public, max-age=300', rh.headers && rh.headers['Cache-Control'] === 'public, max-age=300', rh.headers);


  section('13. The INBOUND EMAIL path reads the closed dates too (re-review MUST 1): a fresh isolate woken by an emailed ticket');
  var realInbound = helpInboundEmail, seenAck = null;
  helpInboundEmail = async function () { seenAck = ack('venueplay', 'sales', bne(2026, 12, 25, 10, 0)); };
  var ENV13 = { VPA_CLOSED_DATES: '2026-12-25' };
  vpaClosedInstall({});   // a fresh isolate: the module list is the empty default, no fetch() has run
  await _d.email({}, ENV13, {});
  check('email() with VPA_CLOSED_DATES set: the acknowledgement built inside it carries the closure line and not "usually the same business day"',
    seenAck && seenAck.indexOf('We are closed on Fri 25 Dec and will reply from Mon 28 Dec.') !== -1 && seenAck.indexOf('usually the same business day') === -1, seenAck && seenAck.slice(0, 200));
  seenAck = null; vpaClosedInstall({ VPA_CLOSED_DATES: '2026-12-25' });
  await _d.email({}, {}, {});
  check('email() with the variable unset: the list is EMPTY again (it re-reads the env, never keeps an earlier one) and the ack is exactly the ordinary one',
    seenAck === ack('venueplay', 'sales', bne(2026, 3, 10, 10, 0)) && vpaClosedList().length === 0, vpaClosedList());
  helpInboundEmail = realInbound;
  setList('');


  section('14. The monthly report window skips a closed date (re-review SHOULD 2)');
  setList('2027-01-01');
  check('with 1 Jan 2027 closed: Fri 1 Jan 9:00 is NOT inside the monthly window, Mon 4 Jan 9:00 is; Fri 1 Jan 2027 with an EMPTY list is (as before)',
    !vprInSendWindow(bne(2027, 1, 1, 9, 0)) && vprInSendWindow(bne(2027, 1, 4, 9, 0)) && !(setList('') || false) && vprInSendWindow(bne(2027, 1, 1, 9, 0)));
  check('the window is otherwise as before: Tue 1 Dec 2026 9:00 and 4:59pm open, noon and 5pm shut, Wed 9 Dec shut (past the 7th)', vprInSendWindow(bne(2026, 12, 1, 9, 0)) && vprInSendWindow(bne(2026, 12, 1, 16, 59)) && !vprInSendWindow(bne(2026, 12, 1, 12, 0)) && !vprInSendWindow(bne(2026, 12, 1, 17, 0)) && !vprInSendWindow(bne(2026, 12, 9, 9, 0)));

  if (bad) throw new Error('christmas hours: ' + bad + ' of ' + ran + ' failed');
  print(''); print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL ' + (e && e.message) + ' ' + (e && e.stack || e)); throw e; });
drainMicrotasks();
