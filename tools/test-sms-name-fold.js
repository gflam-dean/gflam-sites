/* A CURLY OR ACCENTED NAME NEVER MAKES A WORKER TEXT UCS-2 (row 675, 5 Dec 2026; from review-1012w-2dec.md).

   One character outside GSM-7 (an iPhone's curly apostrophe, an accented letter outside the GSM set like the O with a
   macron, an emoji) turns the WHOLE text UCS-2: 70 characters a part instead of 160, so a one-part text becomes three.
   The review found two texts that put a person's or venue's own typing in a text without vpsSmsFold:
     - the sign-in link text (vpaSigninTextBody): kept U+2019 in the venue, and did not fold the first name at all
     - the host / manager welcome text (vpaSendStaffWelcomeSms): only cut the venue to 24
   Both now go through vpsSmsFold (the fold the ready texts and the reminders already use). Runs the REAL Worker
   functions on tools/rig-billing-worker.js (a fake Mobile Message for the staff text; nothing is ever sent). Proves:
     1. PLAIN ASCII IS UNTOUCHED: 60 ASCII names (and first names), every variant, give the same text byte for byte as the
        2 Dec 2026 functions, frozen below (OLD_SIGNIN, OLD_STAFF_WORDS: never edit them)
     2. a curly apostrophe name gives EXACTLY the text its straight-apostrophe twin gives (so GSM-7, same parts)
     3. accented names (e acute, u umlaut, n tilde, O macron, sharp s) are folded to plain letters, GSM-7
     4. an emoji in a name is dropped (pinned), never sent; a name that is only emoji falls back
     5. a very long accented name: GSM-7, and the part limits each text already had
     6. every Worker text that carries a name (ready, host ready, reminders, sign-in, staff welcome), fed the worst
        names, is GSM-7
   Run from the repo root:  jsc tools/test-sms-name-fold.js */
load('tools/rig-billing-worker.js');
load('tools/sms-parts-lib.js');
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 600) : '')); } }
var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');

/* THE 2 DEC 2026 FUNCTIONS, FROZEN (queue/tue15-trial-merge-4-4dec 529cce6c7). Never edit them: they are the "before". */
function OLD_SIGNIN(first, venueName, url, expiresMs, noEmail) {
  var f = String(first || '').trim().split(/\s+/)[0].slice(0, 20);
  var v = String(venueName || '').replace(/[^A-Za-z0-9 &'’()-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  var n = Math.max(1, vpaDaysLeft(expiresMs, Date.now()));
  var tail = ': ' + url + (noEmail ? '' : ' We\'ve emailed it too, check junk.') + (n > 31 ? '' : ' Available for ' + n + (n === 1 ? ' day' : ' days') + '.') + ' Need help? 07 5228 3667. Reply STOP to opt out';
  var make = function (who, where) { return 'Hi ' + (who || 'there') + ', here\'s your venueplay sign-in link' + (where ? ' for ' + where : '') + tail; };
  var t = make(f, v);
  if (t.length > 160) t = make(f, '');
  if (t.length > 160) t = make('', '');
  return t;
}
/* 8 Dec 2026 (row 426, Dean's yes): the one deliberate change since 2 Dec. The TV line now says the screen code is on
   "your phone or host console". The frozen words below stay as 2 Dec; NOW_STAFF_WORDS applies only that change. */
function NOW_STAFF_WORDS(venueName, slug, site) { return OLD_STAFF_WORDS(venueName, slug, site).replace('from your host console.', 'from your phone or host console.'); }
function OLD_STAFF_WORDS(venueName, slug, site) {
  var venue = String(venueName || 'Your venue').slice(0, 24);
  var tv = slug ? (' TV: ' + site + '/tv, then type the screen code from your host console.') : '';
  return venue + ' has set you up on venueplay. To sign in visit ' + site + '/app.' + tv + ' Need help? Call 07 5228 3667.';
}

/* The staff welcome posts straight to Mobile Message: run it against a fake one and hand back the words. */
var MM = [], STAFF_N = 0;
var E = Object.assign({}, ENV, { MOBILEMESSAGE_USERNAME: 'u', MOBILEMESSAGE_PASSWORD: 'p' });
if (typeof btoa === 'undefined') btoa = function (x) { return 'b64:' + x; };
async function staffText(venueName, slug) {
  var prev = globalThis.fetch, got = null;
  globalThis.fetch = function (url, opts) { if (String(url).indexOf('api.mobilemessage.com.au/v1/messages') !== -1) { got = JSON.parse(opts.body).messages[0].message; MM.push(got); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({}); } }); } return prev(url, opts); };
  /* A NEW MOBILE EACH CALL (20 Dec 2026): the staff welcome is now one a day per mobile (test-staff-welcome-once-20dec.js), and this suite
     checks hundreds of wordings, so each one goes to its own number. */
  var mob = '+614' + ('00000000' + (++STAFF_N)).slice(-8);
  try { await vpaSendStaffWelcomeSms(E, mob, { venueName: venueName, slug: slug }); } finally { globalThis.fetch = prev; }
  return got;
}
var SITE = vpaCustomerSite(E).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
var NOW = Date.now(), URL1 = 'venueplay.com.au/s/ABCDEFGHJKMN', LONG = NOW + 86400000 * 80, SHORTLIFE = NOW + 86400000 * 5;
function sig(first, venue, noEmail, exp) { return vpaSigninTextBody(first, venue, URL1, exp || LONG, !!noEmail); }
function oldSig(first, venue, noEmail, exp) { return OLD_SIGNIN(first, venue, URL1, exp || LONG, !!noEmail); }
function gsm(t) { return typeof t === 'string' && smsIsGsm7(t); }

/* 60 plain ASCII names: real-looking ones, edge cases, and 40 made by a fixed pseudo-random walk over printable ASCII. */
var ASCII_VENUES = ['The Grand Hotel', "O'Malley's Bar & Grill", 'Pub (Main Bar) - Level 1', '', '   ', 'X', 'Weekend Bowls',
  'Weekend Bowls and Recreation Club Incorporated of the Coast', 'The Coolangatta Hotel and Kirra Beach Sports Club Bar',
  'Tab\there\nnew line', '`backtick` "quotes" #1!', 'Bar_99 / Bistro', 'Rock\'s Cafe & Bar', 'ALL CAPS TAVERN', 'a.b.c',
  'Visit www.evil.example/pay now', 'The Royal Hotel', 'Ho  tel  double  spaces', '-leading dash', 'trailing space '];
var seed = 675;
function rnd(n) { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }
for (var g = 0; g < 40; g++) { var len = rnd(70), s = ''; for (var k = 0; k < len; k++) s += String.fromCharCode(32 + rnd(95)); ASCII_VENUES.push(s); }
var ASCII_FIRSTS = ['Sam', "O'Brien", 'Mary-Jane Smith', '', '  ', 'J. R. R.', 'Tab\tName', 'Bartholomew-Annabel-Longname', 'jo', 'X Y Z'];

async function main() {
  print(''); print('1. Plain ASCII: the same text as before, byte for byte (' + ASCII_VENUES.length + ' venue names, ' + ASCII_FIRSTS.length + ' first names)');
  var sDiff = [], sN = 0;
  ASCII_VENUES.forEach(function (v) { ASCII_FIRSTS.forEach(function (f) { [false, true].forEach(function (ne) { [LONG, SHORTLIFE].forEach(function (ex) {
    sN++; var a = sig(f, v, ne, ex), b = oldSig(f, v, ne, ex); if (a !== b) sDiff.push([f, v, b, a]); }); }); }); });
  check('the sign-in link text: ' + sN + ' ASCII variants (first name x venue x emailed or not x long or short link life) are byte-identical to the 2 Dec function', sN === 2400 && sDiff.length === 0, sDiff.slice(0, 3));
  var tDiff = [], tN = 0;
  for (var i = 0; i < ASCII_VENUES.length; i++) { var v = ASCII_VENUES[i]; for (var j = 0; j < 2; j++) { var slug = j ? 'the-royal-hotel-4220' : '';
    tN++; var a = await staffText(v, slug), b = NOW_STAFF_WORDS(v, slug, SITE); if (a !== b) tDiff.push([v, b, a]); } }
  check('the host / manager welcome text: ' + tN + ' ASCII variants (venue x with or without the TV line) are byte-identical to the 2 Dec words (with only the 8 Dec phone-or-host-console change)', tN === 120 && tDiff.length === 0, tDiff.slice(0, 3));
  check('...and the frozen 2 Dec words still match the plain case the 1012 review rendered (The Royal Hotel, 188 characters with TV; 197 since 8 Dec, still two parts)', (await staffText('The Royal Hotel', 'x')).length === 197 && OLD_STAFF_WORDS('The Royal Hotel', 'x', SITE).length === 188);

  print(''); print('2. A curly apostrophe gives exactly its straight twin (GSM-7, the same parts)');
  var CURLY = [['O’Brien', 'Rock’s Bar'], ['Zo’e', 'The Bishop’s Arms'], ['D‘Arcy', 'Smithʼs Tavern'], ['Ka′li', 'Jo＇s Place']];
  var cBad = [];
  CURLY.forEach(function (p) { var tf = p[0].replace(/[‘’ʼ′＇]/g, "'"), tv = p[1].replace(/[‘’ʼ′＇]/g, "'");
    [false, true].forEach(function (ne) { var a = sig(p[0], p[1], ne), b = sig(tf, tv, ne); if (a !== b || !gsm(a)) cBad.push([a, b]); }); });
  check('the sign-in link text: a curly first name and venue (U+2019, U+2018, U+02BC, U+2032, U+FF07) give the straight twin\'s text exactly, GSM-7', cBad.length === 0, cBad);
  var before = oldSig('Sam', 'Rock’s Café & Bar', true), after = sig('Sam', 'Rock’s Café & Bar', true);
  check('...the review\'s case (Rock’s Café, no email line): was UCS-2 3 parts, now GSM-7 ONE part', !smsIsGsm7(before) && smsParts(before).parts === 3 && gsm(after) && smsParts(after).parts === 1, [smsParts(before), smsParts(after), after]);
  var sc = await staffText('Rock’s Bar', 'x'), st = await staffText("Rock's Bar", 'x');
  check('the host / manager welcome text: Rock’s Bar gives Rock\'s Bar\'s text exactly, GSM-7, same parts', sc === st && gsm(sc) && smsParts(sc).parts === smsParts(st).parts, [sc, st]);
  var oldStaff = OLD_STAFF_WORDS('Rock’s Café & Bar', 'x', SITE), newStaff = await staffText('Rock’s Café & Bar', 'x');
  check('...the review\'s case (190 characters with TV): was UCS-2 3 parts, now GSM-7 2 parts (the plain name\'s count)', !smsIsGsm7(oldStaff) && smsParts(oldStaff).parts === 3 && gsm(newStaff) && smsParts(newStaff).parts === 2 && newStaff.indexOf("Rock's Cafe & Bar has set you up") === 0, [smsParts(oldStaff), smsParts(newStaff), newStaff]);

  print(''); print('3. Accented letters are folded to their plain letter');
  var ACC = [['Zoë', 'Zoe'], ['Jürgen', 'Jurgen'], ['Muñoz', 'Munoz'], ['Ōtaki', 'Otaki'], ['Renée', 'Renee'], ['Ælfred', 'AElfred']];
  var aBad = [];
  ACC.forEach(function (p) { var a = sig(p[0], 'Weekend Bowls', true); if (a.indexOf('Hi ' + p[1] + ',') !== 0 || !gsm(a) || a !== sig(p[1], 'Weekend Bowls', true)) aBad.push(a); });
  check('the sign-in link text: Zoë, Jürgen, Muñoz, Ōtaki, Renée, Ælfred say Hi Zoe, Jurgen, Munoz, Otaki, Renee, AElfred (GSM-7, the plain twin\'s text)', aBad.length === 0, aBad);
  var av = sig('Sam', 'Café Ōtaki Müller Straße', true);
  check('...an accented venue: Cafe Otaki Muller Strasse', av.indexOf(' for Cafe Otaki Muller Strasse:') !== -1 && gsm(av), av);
  var sa = await staffText('Café Ōtaki', '');
  check('the host / manager welcome text: Café Ōtaki says Cafe Otaki, GSM-7', sa.indexOf('Cafe Otaki has set you up') === 0 && gsm(sa), sa);
  var sl = await staffText('Große Straße Biergarten Hotel', '');
  check('...the 24 cut comes after the fold (sharp s spelled ss: "Grosse Strasse Biergarte", 24)', sl.indexOf('Grosse Strasse Biergarte has set you up') === 0 && gsm(sl), sl);

  print(''); print('4. An emoji in a name: dropped, never sent (pinned)');
  var e1 = sig('Sam🎉', 'The Royal 🍺 Hotel', true), e2 = sig('🎉', '🍺🍺', true);
  check('the sign-in link text: "Sam" + party popper says Hi Sam; the venue "The Royal" + beer + "Hotel" says The Royal Hotel; GSM-7', e1.indexOf('Hi Sam, here\'s your venueplay sign-in link for The Royal Hotel:') === 0 && gsm(e1), e1);
  check('...a first name and venue that are only emoji: Hi there, no venue, GSM-7, one part', e2.indexOf('Hi there, here\'s your venueplay sign-in link:') === 0 && gsm(e2) && smsParts(e2).parts === 1, e2);
  var e3 = await staffText('The Royal 🍺 Hotel', 'x'), e4 = await staffText('🍺🍺', ''), e5 = await staffText('🍺 Bar', '');
  check('the host / manager welcome text: The Royal + beer + Hotel says "The Royal Hotel" (the gap tidied), GSM-7', e3.indexOf('The Royal Hotel has set you up') === 0 && gsm(e3), e3);
  check('...a venue that is only emoji says "Your venue"; a leading emoji leaves no leading space', e4.indexOf('Your venue has set you up') === 0 && e5.indexOf('Bar has set you up') === 0 && gsm(e4) && gsm(e5), [e4, e5]);

  print(''); print('5. A very long accented name');
  var longName = new Array(9).join('Café Müller’s Ōtaki ');
  var lBad = [];
  ['Bartholomew', 'Zoë', ''].forEach(function (f) { [false, true].forEach(function (ne) { var t = sig(f, longName, ne); if (!gsm(t) || t.length > 160 || smsParts(t).parts !== 1) lBad.push(t); }); });
  check('the sign-in link text: a ' + longName.length + '-character accented curly venue stays GSM-7 and ONE part (the venue, then the first name drop, as before)', lBad.length === 0, lBad);
  var ls = await staffText(longName, 'the-royal-hotel-4220');
  check('the host / manager welcome text: the same name is cut to 24 after the fold, GSM-7, two parts with the TV line', gsm(ls) && smsParts(ls).parts === 2 && ls.indexOf('Cafe Muller\'s Otaki Cafe has set you up') === 0, [ls, smsParts(ls)]);

  print(''); print('6. Every Worker text that carries a name, fed the worst names, is GSM-7');
  var WORST = ['Rock’s Café & Bar', 'Ōtaki Müller Straße', 'The Royal 🍺 Hotel', '🍺', longName];
  var FIRST_WORST = ['O’Brien', 'Zoë', 'Ōta', 'Sam🎉', ''];
  var STOP = 'https://api.venueplay.com.au/stop/' + new Array(49).join('f');
  var all = [];
  WORST.forEach(function (v) {
    all.push(['vpsReadyText', vpsReadyText(v, true)], ['vpsReadyText', vpsReadyText(v, false)], ['vhsReadyText', vhsReadyText(v, true)]);
    FIRST_WORST.forEach(function (f) {
      ['final', 'last', 'week'].forEach(function (k) { var t = vpaReminderSmsText({ kind: k, firstName: f, venueName: v, endsWhen: 'this Saturday, 30 September', stopUrl: STOP }); if (t !== null) all.push(['vpaReminderSmsText', t]); });
      all.push(['vpaSigninTextBody', sig(f, v, false)], ['vpaSigninTextBody', sig(f, v, true, SHORTLIFE)]);
    });
  });
  for (var w = 0; w < WORST.length; w++) { all.push(['vpaSendStaffWelcomeSms', await staffText(WORST[w], 'x')]); all.push(['vpaSendStaffWelcomeSms', await staffText(WORST[w], '')]); }
  var notGsm = all.filter(function (r) { return !gsm(r[1]); });
  check('ready, host ready, card reminders, sign-in link and staff welcome texts: ' + all.length + ' renders with curly, accented, emoji and very long names, every one GSM-7', all.length === 150 && notGsm.length === 0, notGsm.slice(0, 3));
  check('...and the part limits each text already had hold for them (ready and host ready 2, reminders 3, sign-in 2 with a short link life, staff 2)',
    all.every(function (r) { var p = smsParts(r[1]).parts; return r[0] === 'vpaReminderSmsText' ? p <= 3 : p <= 2; }), all.filter(function (r) { return smsParts(r[1]).parts > (r[0] === 'vpaReminderSmsText' ? 3 : 2); }).slice(0, 2));

  print(''); print('7. The source: both texts use the fold');
  var sigSrc = (/function vpaSigninTextBody\([\s\S]*?\n}\n/.exec(SRC) || [''])[0], staffSrc = (/async function vpaSendStaffWelcomeSms\([\s\S]*?\n}\n/.exec(SRC) || [''])[0];
  check('vpaSigninTextBody folds the first name and the venue, and its keep list no longer keeps U+2019', /vpsSmsFold\(first\)/.test(sigSrc) && /vpsSmsFold\(venueName\)/.test(sigSrc) && sigSrc.indexOf("&'\\u2019()") === -1, sigSrc.slice(0, 200));
  check('vpaSendStaffWelcomeSms folds the venue before the 24 cut', /vpsSmsFold\(rawVenue\)/.test(staffSrc) && staffSrc.indexOf('venueAscii.slice(0, 24)') !== -1, staffSrc.slice(0, 200));
}

main().then(function () {
  print('');
  if (bad) { print(bad + ' of ' + ran + ' checks FAILED'); throw new Error('FAILED'); }
  print('ALL ' + ran + ' CHECKS PASSED');
}, function (e) { print('CRASH: ' + e + '\n' + (e && e.stack)); throw e; });
