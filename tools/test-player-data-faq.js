/* PLAYER DATA IN THE PUBLIC FAQ, venueplay/index.html and venueplay/nsw.html (INBOX 824, 26 Nov 2026, on origin/main 0c8b80eb4).
   The old words said players join "with just a name", and that a visiting host's account "only ever collects a player's
   first and last name" and "can't switch on email, mobile, postcode or marketing opt-in". Neither is true on main:
   every player is asked a first name AND a mobile (venueplay-game.js joinCapture / joinAsks), the mobile is optional
   (JOIN_MOBILE_REQUIRED false), and a host login cannot change what players are asked (vp_venue_settings policies: owner or
   manager only; host is read only). The words below are the test's own copy of the new FAQ. Reads files only: no network,
   no Chrome. Run from the repo root:  jsc tools/test-player-data-faq.js */
var bad = 0;
function check(n, c, saw) { if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 220) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var NEW_SAFE = "Players join from their own phone with no account and no login. They are asked for a first name and a mobile number, and can join trivia, musical bingo and bingo with just a name. A venue can choose to ask for more. It's all handled under Australian privacy rules.";
var NEW_HOST = "No, and that's by design. A venue's player data belongs to that venue. If you run games at a venue you don't own, your host login can't change what players are asked for or export that venue's player list, so there's no list to take. Each venue's own opt-in list stays with that venue.";
var PAGES = { 'venueplay/index.html': rd('venueplay/index.html'), 'venueplay/nsw.html': rd('venueplay/nsw.html') };
var WORKER = rd('venueplay-backend/worker/venueplay-game.js'), SETTINGS = rd('venueplay/app/settings.html');
function faq(h, q) { var m = h.match(new RegExp('<summary>' + q + '<span class="pm"></span></summary><div class="a">([^<]*)</div>')); return m ? m[1].replace(/&#39;|&rsquo;/g, "'") : null; }
for (var p in PAGES) {
  var H = PAGES[p];
  section(p);
  check('"Is players\' data safe?" answer is the new words, word for word', faq(H, "Is players&#39; data safe\\?|Is players' data safe\\?") === NEW_SAFE, faq(H, "Is players&#39; data safe\\?|Is players' data safe\\?"));
  check('the trivia host answer is the new words, word for word', faq(H, "I am a trivia host at multiple venues\\. Do I keep the players&#39; details\\?|I am a trivia host at multiple venues\\. Do I keep the players' details\\?") === NEW_HOST, faq(H, "I am a trivia host at multiple venues\\. Do I keep the players' details\\?"));
  check('the old "just a name" join claim is gone', !/Players join with just a name/.test(H));
  check('the old "only ever collects ... first and last name" claim is gone', !/only ever collects|first and last name|can't switch on email, mobile, postcode or marketing opt-in/.test(H));
  check('"nothing is held on the side" is gone (venueplay keeps a player profile so players are not asked twice)', !/Nothing is held on the side/.test(H));
  check('no em dash, no price and no phone number inside the two answers', !/—|&mdash;|\$\d|\b0[2-478][\s-]?\d{4}[\s-]?\d{4}\b/.test(NEW_SAFE + NEW_HOST));
  check('lowercase venueplay in the two answers', !/VenuePlay|Venueplay/.test(NEW_SAFE + NEW_HOST));
}
section('The new words match the code on main');
check('every player is asked a first name and a mobile whatever the venue switches say (joinCapture, joinAsks)', /collect_first_name: true, collect_mobile: true/.test(WORKER) && /return \{ first_name: true, mobile: true, last_name: !!\(cfg && cfg\.collect_last_name\)/.test(WORKER));
check('the mobile is optional for a game join (JOIN_MOBILE_REQUIRED is false), so "a game with just a name" holds', /const JOIN_MOBILE_REQUIRED = false;/.test(WORKER));
check('a venue can add last name, email, postcode: three settings the venue owns', /Last name<\/div>/.test(SETTINGS) && /data-k="collect_postcode"/.test(SETTINGS) && /data-k="collect_email"/.test(SETTINGS));
check('the host login is read only on vp_venue_settings in the recorded policies (owner and manager write, host_select only reads)', (function () { var j = rd('venueplay-backend/supabase/RLS-BASELINE.json'); return /vp_venue_settings_host_select/.test(j) && /vp_venue_settings_manager_update[\s\S]{0,400}ARRAY\['owner'::text, 'manager'::text\]/.test(j); })());
check('the Worker says a host on someone else\'s account gets none of the details', /A host running a game on someone\s+\* else's account gets none of them/.test(WORKER) || /a host running a game on someone/i.test(WORKER));

/* ---- INBOX 825: the claims audit of the selling pages (reports/claims-audit-pages-26nov.md), true wording ---- */
var LBS = ['venueplay/leave-behind.html', 'venueplay/leave-behind-club.html', 'venueplay/leave-behind-rsl.html', 'venueplay/leave-behind-pub.html'];
var LLMS = rd('venueplay/llms.txt');
var SUPPORT = "We are here for your first night and any time after that, by email or from the Help panel in your console. Once you are signed in, the Help panel also has our phone number, and if a game is on right now, press 2. The whole thing is built so your bar staff can run it without a tech in the room.";
for (var p2 in PAGES) {
  var H2 = PAGES[p2];
  section('825 ' + p2);
  check('support FAQ no longer says the number is on the public Help page', !/the number is on our/.test(H2) && !/We get your first night running with you/.test(H2) && H2.indexOf('<div class="a">' + SUPPORT + '</div>') > 0);
  check('musical bingo no longer offers "your own theme" (no screen makes one)', !/bring your own theme|Built-in playlists/.test(H2) && H2.indexOf('Pick a theme from the built-in library, from Pub Classics to Country, or a surprise mix.') > 0);
  check('trivia no longer promises tie-breaks; tied teams share the podium', !/tie-breaks/.test(H2) && H2.indexOf('Questions and scoring all handled, and tied teams share the podium. You just host.') > 0);
  check('the trivia bank is not said to grow every week, and the captions do not say "and counting"', !/grows every week/.test(H2) && !/(questions|songs) and counting/.test(H2) && /questions ready to play/.test(H2) && /songs ready to play/.test(H2));
  if (p2 === 'venueplay/index.html') check('NT: under 18 is a venueplay rule, not stated as the law', !/nobody under 18 can win,/.test(H2) && H2.indexOf('nobody under 18 can be given alcohol as a prize (our rules for the Northern Territory go further and say nobody under 18 can win)') > 0);
  if (p2 === 'venueplay/index.html') check('the draw is described as the browser and server random generator, not "banks"', !/banks and browsers/.test(H2) && /cryptographic random generator built into every modern browser and server/.test(H2));
}
section('825 other public pages');
check('leave-behinds: raffles are drawn from paper tickets the venue sells, nothing is sold by venueplay', LBS.every(function (f) { var h = rd(f); return /Draw your meat trays and raffles live on the TV, from the paper tickets you already sell\./.test(h) && !/Sell and draw/.test(h); }));
check('leave-behinds: draws are one tap on the screen, not "run themselves"', LBS.every(function (f) { var h = rd(f); return !/run themselves|Runs itself/.test(h); }));
check('llms.txt: nothing needs installing, the TV can use its browser or the TV app', /Nothing needs installing: the TV can use its web browser, or the venueplay TV app on a Google Play TV\./.test(LLMS) && !/nothing is installed anywhere/.test(LLMS));
check('llms.txt: the support phone is not said to be on the public help page, and the sentence after a semicolon is not capitalised', /The support phone is in the Help panel of the venue console, once signed in\./.test(LLMS) && !/phone is on the help page/i.test(LLMS) && !/; [A-Z]/.test(LLMS.split('\n')[13] || ''));
check('index.html structured data: no "growing every week" and no "one of Australia\'s largest" (the visible page and the JSON-LD say the same)', (function () { var m = PAGES['venueplay/index.html'].match(/"description":"Pub trivia[^"]*"/); return !!m && /Backed by a large bank of fact-checked, Aussie-friendly trivia questions\./.test(m[0]) && !/growing every week|largest/.test(m[0]); })());
check('no public page or llms.txt says the bank grows every week, or that the phone is on the help page', Object.keys(PAGES).concat(LBS).every(function (f) { var h = PAGES[f] || rd(f); return !/growing every week|grows every week|number is on our <a href="\/help">/.test(h); }));
section('825 the words match the code');
check('the public Help page strips the phone (venue_public mode gets no number)', /function phoneFor\(ctx\) \{ return ctx && ctx\.mode === "venue" \? SUPPORT_PHONE : null; \}/.test(rd('venueplay/app/vp-help.js')));
check('the musical host console offers only library playlists, Surprise Mix and All songs', /PL_OPTS\.push\(\{id:"surprise",name:"Surprise Mix"/.test(rd('venueplay/app/musical/host.html')) && /PL_OPTS\.push\(\{id:"all",name:"All songs"/.test(rd('venueplay/app/musical/host.html')));
check('trivia ties share a rank (no tie-break round)', /sharedRanks/.test(rd('venueplay/app/trivia/screen.html')) && !/tie-?break/i.test(rd('venueplay/app/trivia/host.html')));
check('the raffle console says the venue sells its own paper tickets', /The venue sells its own paper tickets/.test(rd('venueplay/app/raffle/host.html')));
print(''); print(bad ? 'FAILED: ' + bad + ' check(s)' : 'ALL CHECKS PASSED');
if (bad) throw new Error('failed');
