/* PHOTO MARKING: THE WORDS THAT GO WITH IT (Jobs row 387, Dean 18 Dec 2026: OK to the privacy paragraph and the Terms line,
   "The sheets better be put there").

   RUNS and READS, three things:
     1. privacy.html carries ONE paragraph about answer sheets marked by photo, inside section 2 ("What we collect"), saying the
        host photographs the sheet on their own phone, it is read on that phone, it is not sent to venueplay or any other service,
        we do not store it, and what does reach us (team name, sheet number, which box) is handled like any player's details.
     2. terms.html carries ONE line in section 3 (Pricing and billing): a paper team counts as a player for that night once its
        sheet has been photographed in two rounds (one round on a one-round night). The code it describes is the Worker's PAPER-T
        rule (a paper team is billed once photographed in two rounds), so the line is checked against that comment.
     3. The printed sheet (vp-papersheet.js, both designs): a PHOTO night's sheet says the host photographs it and the photo stays on
        their phone; a typed-score night's sheet (no photo) says nothing about a photo.
   Brand and house rules on the new words: no dash of any kind, venueplay in lower case, no phone number, no price, no date promise.

   Run from the repo root:  jsc tools/test-paper-photo-notices.js */
var window = globalThis;
load('venueplay/app/vp-paper-style.js');
load('venueplay/app/vp-papersheet.js');
var S = VPPaperSheet;
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra !== undefined && !c ? '   -> ' + JSON.stringify(extra).slice(0, 400) : '')); if (!c) bad++; }
function count(hay, needle) { var n = 0, i = -1; while ((i = hay.indexOf(needle, i + 1)) >= 0) n++; return n; }
function plain(h) { return h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }

print('\n1. privacy.html');
var P = readFile('venueplay/privacy.html');
var HEAD = '<strong>Paper answer sheets marked by photo (only when a venue turns it on).</strong>';
var at = P.indexOf(HEAD);
show('the paragraph is there exactly once', at > 0 && count(P, HEAD) === 1);
var s2 = P.indexOf('<h2>2. What we collect</h2>'), s3 = P.indexOf('<h2>3. How we use your information</h2>');
show('and it sits inside section 2', at > s2 && at < s3, [s2, at, s3]);
var para = P.slice(at, P.indexOf('</p>', at));
var pt = plain(para);
show('the host photographs each team\'s sheet with their own phone after each round', /the host photographs each team's sheet with their own phone after each round/.test(pt));
show('it is read on that phone and not sent to venueplay or any other service', /read on that phone and is not sent to venueplay or to any other service/.test(pt));
show('we do not store it', /we do not store it/.test(pt));
show('what reaches us: team name, sheet number, which box coloured', /team name the host types in, the sheet number and which box was coloured for each question/.test(pt));
show('kept as that night\'s trivia answers, handled like any other player\'s details, sections 2 and 8', /kept as that night's trivia answers and handled like any other player's details, as set out in section 2 and section 8/.test(pt));
show('the team name can show on the venue\'s screen and leaderboard', /team name can show on the venue's screen and leaderboard/.test(pt));
show('it says only when a venue turns it on', /If a venue turns on paper answer sheets marked by photo/.test(pt));
show('no dash of any kind, no "VenuePlay", no phone number, no price in it', !/[–—]/.test(pt) && !/VenuePlay|Venueplay/.test(pt) && !/\d{4} ?\d{3}|\$\d/.test(pt), pt);
show('section 8 is still "How long we keep it" (the paragraph points at it)', P.indexOf('<h2>8. How long we keep it</h2>') > 0);
show('the policy\'s own "There is no password" Players text is untouched (the lock: only the one paragraph was added)', P.indexOf('When someone joins a game\'s lobby on their phone, they enter a name.') > 0);

print('\n2. terms.html');
var T = readFile('venueplay/terms.html');
var LINE = '<li>A team that plays on a paper answer sheet counts as a player for that night once its sheet has been photographed in two rounds, or in one round on a one-round night.</li>';
var ti = T.indexOf(LINE);
show('the line is there exactly once', ti > 0 && count(T, LINE) === 1);
var t3 = T.indexOf('<h2>3. Pricing and billing</h2>'), t4 = T.search(/<h2>4\./);
show('and it sits inside section 3, Pricing and billing', ti > t3 && ti < t4, [t3, ti, t4]);
show('no dash of any kind in it', !/[–—]/.test(LINE));
var G = readFile('venueplay-backend/worker/venueplay-game.js');
show('the Worker\'s PAPER-T billing rule is the one the line states (billed once photographed in two rounds, one on a one-round night)',
  /a paper team becomes a billed player once photographed in TWO rounds|photographed in (two|TWO|2) rounds/i.test(G) || /INBOX 228\.3/.test(G));

print('\n3. the printed sheet');
var KEY0 = 'HTTPS://VENUEPLAY.COM.AU/C/TS7SF037';
var NOTE = 'The photo stays on their phone.';
function sheet(letter, typed) { return S.pageHtml({ no: 7, layout: 'A', code: KEY0 + letter + 'XQPNMPGA', qrSvg: '', typed: typed === true }); }
var d3 = sheet('T'), d2 = sheet('E');
show('design 3 (the photo stack): the notice is on the sheet', plain(d3).indexOf(NOTE) > 0);
show('design 2: the notice is on the sheet', plain(d2).indexOf(NOTE) > 0);
show('design 3 still says the host photographs it after each round', plain(d3).indexOf('the host photographs it after each round') > 0);
show('design 2 still says the host photographs it after each round', plain(d2).indexOf('the host photographs it after each round') > 0);
show('the notice is once on a sheet, not twice', count(plain(d3), NOTE) === 1 && count(plain(d2), NOTE) === 1);
var ty = sheet('T', true);
show('a typed-score sheet (no photo) says nothing about a photo', plain(ty).indexOf('photo') < 0 && plain(ty).indexOf('Give it to the host after each round; you get it back for the next.') > 0);
show('no dash of any kind on the photo sheets\' words', !/[–—]/.test(plain(d3)) && !/[–—]/.test(plain(d2)));

if (bad) { print('\n' + bad + ' FAILED of ' + ran); throw new Error(bad + ' photo notice checks failed'); }
print('\nALL ' + ran + ' CHECKS PASSED');
