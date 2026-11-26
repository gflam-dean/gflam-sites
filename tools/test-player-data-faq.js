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
var NEW_SAFE = "Players join from their own phone with no account and no login. They are asked for a first name and a mobile number, and can join a game with just a name. A venue can choose to ask for more. It's all handled under Australian privacy rules.";
var NEW_HOST = "No, and that's by design. A venue's player data belongs to that venue. If you run games at a venue you don't own, your host login can't change what players are asked for or export that venue's player list, so there's no list to take. Each venue's opt-in players stay with that venue.";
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
print(''); print(bad ? 'FAILED: ' + bad + ' check(s)' : 'ALL CHECKS PASSED');
if (bad) throw new Error('failed');
