/* PLAYER DATA IN THE PUBLIC FAQ, venueplay/index.html and venueplay/nsw.html (INBOX 824, 26 Nov 2026, on origin/main 0c8b80eb4).
   The old words said players join "with just a name", and that a visiting host's account "only ever collects a player's
   first and last name" and "can't switch on email, mobile, postcode or marketing opt-in". Neither is true on main:
   every player is asked a first name AND a mobile (venueplay-game.js joinCapture / joinAsks), the mobile is optional
   (JOIN_MOBILE_REQUIRED false), and a host login cannot change what players are asked (vp_venue_settings policies: owner or
   manager only; host is read only). The words below are the test's own copy of the new FAQ. Reads files only: no network,
   no Chrome. Run from the repo root:  jsc tools/test-player-data-faq.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 220) : '')); } }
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

/* ---- INBOX 826: claims audit part 2 (help FAQ, saved replies, emails, settings), true wording ---- */
section('826 help FAQ, settings and saved replies (words, not the database)');
var FAQ = JSON.parse(rd('venueplay/data/help-faq.json'));
function faqA(set, q) { var it = FAQ[set].items.filter(function (i) { return i.q === q; })[0]; return it ? it.a : ''; }
var PA = faqA('patron', 'What happens to my details?'), VA = faqA('venue', "Your players' details"), CA = faqA('venue', 'Contacting us');
check('patron FAQ: every venue asks first name and mobile, trivia, musical bingo and bingo join with just a name, three senders, venueplay keeps the profile', /^Every venue asks for your first name and mobile, and you can still join trivia, musical bingo and bingo with just a name\./.test(PA) && /venueplay, the venue and, when one is running the game, a visiting host/.test(PA) && /venueplay keeps your first name and mobile so you are not asked again/.test(PA) && !/only need a name/.test(PA), PA);
check('venue FAQ: first name and mobile are always asked, the tick is an unticked box, no "off until you switch it on"', /Every player is asked for a first name and mobile\./.test(VA) && /unticked box to hear from your venue, and only players who tick it are added to your marketing list, once you switch on Ask players to opt in in Settings\./.test(VA) && !/off until you switch it on/.test(VA), VA);
check('venue FAQ "Contacting us": billing is email only (the billing menu option is not proved)', /For billing, email accounts@venueplay\.com\.au\.$/.test(CA) && !/press 4/.test(CA), CA);
var SET = rd('venueplay/app/settings.html');
/* The "Off unless you turn it on" ban (826) covers every row of the page. Since the paper photo merge (28 Nov) one row,
   "Paper answer sheets, marked by photo", truly is off unless turned on and says so, so that one row's own words are the
   only place allowed to say it. Every player-details row (First name, Last name, Postcode, Date of birth, Email, Mobile,
   Ask players to opt in) must be found and must not say it (review 28 Nov S1: the Mobile row is asked of every player). */
var OPTROW = (/<div class="n">Ask players to opt in<\/div><div class="d">([^<]*)<\/div>/.exec(SET) || [])[1];
var PHOTO_RE = /<div class="n">Paper answer sheets, marked by photo<\/div><div class="d">[^<]*<\/div>/g;
var PD_ROWS = ['First name', 'Last name', 'Postcode', 'Date of birth', 'Email', 'Mobile', 'Ask players to opt in'];
var PD_TEXT = PD_ROWS.map(function (n) { var m = new RegExp('<div class="n">' + n + '<\\/div><div class="d">([^<]*)<\\/div>').exec(SET); return m ? m[1] : null; });
var OFF_ELSEWHERE = SET.replace(PHOTO_RE, '').match(/.{0,80}Off unless you turn it on/i);
check('settings: the opt-in switch says players always see an unticked box and the switch adds the yeses to the list, and "Off unless you turn it on" is said only by the paper photo row (never by a player-details row)', OPTROW != null && /^Players always see an unticked box to hear from your venue\. Switch this on to add the players who tick it to your marketing list\.$/.test(OPTROW) && (SET.match(PHOTO_RE) || []).length === 1 && PD_TEXT.every(function (t) { return t != null && !/Off unless you turn it on/i.test(t); }) && !OFF_ELSEWHERE, OFF_ELSEWHERE ? OFF_ELSEWHERE[0] : (PD_ROWS.filter(function (n, i) { return PD_TEXT[i] == null; }).join(', ') || OPTROW));
var HQ = rd('venueplay/app/vp-helpdesk-hq.js');
check('saved replies: remove-my-details also offers venueplay\'s list; sign-in is mobile only; refunds are "as soon as they can"', /off venueplay's list too if you'd like/.test(HQ) && /Put in your mobile number\.\\n3\./.test(HQ) && !/if that's how your login was set up/.test(HQ) && !/come back to you within one business day/.test(HQ) && (HQ.match(/as soon as they can, usually within a business day/g) || []).length === 2);
var MIG = rd('venueplay-backend/supabase/venueplay-232-help-claims-26nov.sql');
check('migration 232 carries the three FAQ rows and four saved replies, each guarded by the words it replaces, NOT RUN', (MIG.match(/update public\.vp_help_faq/g) || []).length === 3 && (MIG.match(/update public\.vp_help_saved_replies/g) || []).length === 4 && (MIG.match(/\n   and (answer|body) = /g) || []).length === 7 && /NOT RUN/.test(MIG));
check('migration 232 says what it did: a closing block counts the changed rows, notices the skipped ones, and raises only when nothing changed', /raise exception 'Migration 232 changed nothing/.test(MIG) && /done_faq \+ done_rep = 0/.test(MIG) && /raise notice 'Migration 232: % of 3 FAQ rows and % of 4 saved replies changed\./.test(MIG) && /Skipped \(edited in HQ since, change by hand\)/.test(MIG) && !/\b(insert|delete|drop|alter|create)\b/i.test(MIG.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''")));
check('the first-run code comments no longer promise a personal sign-in link', !/their own sign-in link|host their own sign-in link/.test(rd('venueplay/app/vp-firstrun.js')));
section('826 emails, first-run text, monthly footer, training');
var REM = rd('venueplay/emails/prospect-reminder.html');
check('last-day reminder says what we keep if they come back, with no number of days anywhere in the file', /Here&#39;s what we keep for you if you come back:/.test(REM) && !/90|ninety/i.test(REM.replace(/#[0-9A-Fa-f]{3,6}\b|rgba?\([^)]*\)/g, '')), (REM.match(/.{20}90.{20}/) || [])[0]);
var FR = rd('venueplay/app/vp-firstrun.js');
check('first-run hosts step: a text says where to sign in, no personal link is promised', /we text them where to sign in, and they sign in with their own mobile/.test(FR) && !/we text them their own sign-in link/.test(FR));
check('the monthly report footer says "the one news email"', /This is the one news email we send you each month\./.test(rd('venueplay-backend/worker/venueplay-api-FULL.js')));
var TRN = rd('venueplay/training.html');
check('training: balls light up on the TV board and on a phone that has Mark numbers for me on', /lights up on the TV board, and on a phone that has Mark numbers for me on \(a paid game never marks for the player\)\./.test(TRN) && !/marks itself on any phone/.test(TRN));
check('the code agrees: marking is the player\'s own switch', /Mark numbers for me/.test(rd('venueplay/play.html')) && /assistChk/.test(rd('venueplay/play.html')));
section('826 whole-tree sweep: the same false claims on any public page, llms.txt or structured data');
var PUB = ['venueplay/index.html', 'venueplay/nsw.html', 'venueplay/llms.txt', 'venueplay/help.html', 'venueplay/training.html', 'venueplay/data/help-faq.json'].concat(LBS);
check('no public page says "only need a name", "their own sign-in link", "marks itself on any phone", or "next 90 days"', PUB.every(function (f) { var h = rd(f); return !/only need a name|we text them their own sign-in link|marks itself on any phone|next 90 days/.test(h); }));
print(''); print(bad ? 'FAILED: ' + bad + ' check(s)' : 'ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error('failed');
