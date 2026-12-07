/* "PLAY A QUICK GAME", PHASE 2 (Jobs 426 and 410; INBOX 412, 910 item 3, 27 Nov 2026): the "Where would you like to play?" chooser,
   the order "What games do you run now?" then straight into the trivia game (Dean, 3 Dec, INBOX 1076 item 5: the
   "Which would you like to try?" screen and its "Musical bingo: Coming soon" button are gone).
   Reads the pages and runs the config for real. Run from the repo root:  jsc tools/test-quick-phase2.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var CONFIG = rd('venueplay/app/vp-quick-config.js'), TRY = rd('venueplay/app/play-quick.html'), QHTML = rd('venueplay/quick.html'), QJS = rd('venueplay/app/vp-quick.js');
var win = this; win.VP_START_API = 'https://api.example'; (0, eval)(CONFIG); var Q = win.VPQuick, W = Q.cfg.WORDS;

section('1. The order is one line: games, then straight to the trivia game, then the choices');
check('the steps are games, demo, choices (no try step)', JSON.stringify(Q.cfg.STEPS) === '["games","demo","choices"]', Q.cfg.STEPS);
check('first() is the games question and next() walks demo, choices, then stays on choices', Q.first() === 'games' && Q.next('games') === 'demo' && Q.next('demo') === 'choices' && Q.next('choices') === 'choices');
check('the form and the text code still come first: /quick asks for no game and holds no step order of its own', !/STEPS|What games/.test(QHTML + QJS));
check('the page runs whatever order the config says, and has no try step, section or list left', /run\(VPQuick\.first\(\)\)/.test(TRY) && !/step==="try"|tryStep|qpTry|tryGame|vpqTry/.test(TRY) && /var SECTIONS=\["qpWait","qpPhone","qpCode","qpGames","qpChoices"\]/.test(TRY));

section('2. Where would you like to play? (Jobs 426): Dean\'s words, the shipped logic behind each button');
check('the heading and the two buttons are the approved words (Dean\'s, Phone as the TV reworded 2 Dec, INBOX 1035), once, in the config', W.CHOOSE_HEAD === 'Where would you like to play?' && W.PHONE_AS_TV === 'Play it all on this phone' && W.COMPUTER_AS_TV === 'Computer as the TV' && (CONFIG.match(/CHOOSE_HEAD: "Where would you like to play\?"/g) || []).length === 1);
check('a tablet held upright says Play it all on this tablet (it is not a phone)', W.TABLET_AS_TV === 'Play it all on this tablet' && /W\.TABLET_AS_TV/.test(TRY));
check('the page defaults equal the config (a failed script still shows the right words)', (function () {
  var h = /id="qpChooseHead">([^<]*)</.exec(TRY), s = /id="qpChooseSub">([^<]*)</.exec(TRY), a = /id="qpOnPhone">([^<]*)</.exec(TRY), b = /id="qpNeedBig">([^<]*)</.exec(TRY);
  return h && s && a && b && h[1] === W.CHOOSE_HEAD && s[1] === W.CHOOSE_SUB && a[1] === W.PHONE_AS_TV && b[1] === W.COMPUTER_AS_TV;
})());
check('it replaces "Ready for a quick game?" and the old button words everywhere', !/Ready for a quick game|Play on this phone|I've got a laptop or TV here|Play on this tablet/.test(TRY + CONFIG));
check('Phone as the TV is the shipped one-phone game (phoneOnly, the real trivia phone screen); Computer as the TV is the shipped big-screen path (the code to type on /tv, this phone plays)', /\$\("qpOnPhone"\)\.addEventListener\("click", function\(\)\{[^\n]*\n\s*S\.plan=\{ player:true, driver:true, phoneOnly:true \};\s*\n\s*begin\("ph"\);/.test(TRY) && /\$\("qpNeedBig"\)\.addEventListener\("click"/.test(TRY) && /show\("qpCode"\)/.test(TRY) && /S\.plan=\{ player:true, driver:true, tvCode:true \}/.test(TRY));
check('a laptop or a wide tablet is the TV with no extra tap: only a phone or an upright tablet is asked', /function needsChoice\(\)\{ return S\.device==="phone" \|\| \(S\.device==="tablet" && window\.innerHeight>window\.innerWidth\); \}/.test(TRY) && /needsChoice\(\) \? chooser\(\) : playOnBigScreen\(\)/.test(TRY));
check('the chooser sets its words from the config', (function () { var i = TRY.indexOf('function chooser()'), seg = TRY.slice(i, i + 600); return /W\.CHOOSE_HEAD/.test(seg) && /W\.CHOOSE_SUB/.test(seg) && /W\.PHONE_AS_TV/.test(seg) && /W\.COMPUTER_AS_TV/.test(seg); })());
check('no phone-landscape screen is drawn or promised (the phone game runs in the real trivia phone page as before)', !/landscape|orientation|rotate/i.test(TRY + CONFIG));

section('3. No "Which would you like to try?" screen (Dean, 3 Dec): after the games question, straight to the trivia game');
check('no try words, no game list, no Coming soon and no musical trial switch in the config', !('TRY_HEAD' in W) && !('TRY_SUB' in W) && !('SOON' in W) && Q.cfg.TRY_GAMES === undefined && Q.cfg.MUSICAL_TRY === undefined && !/Which would you like to try|Coming soon|TRY_GAMES|MUSICAL_TRY/.test(CONFIG.replace(/\/\*[\s\S]*?\*\//, '')));
check('no try screen, no Coming soon and no musical trial frame on the page', !/Which would you like to try|Coming soon|Tap one to play it|playMusical|demo=try|S\.plan\.musical|#qpStage\.mu/.test(TRY));
check('after the games answer (or when it is already saved) the next step is the trivia game: the demo runs the trivia chooser or the big screen, nothing in between', Q.next('games') === 'demo' && /if\(step==="demo"\) return needsChoice\(\) \? chooser\(\) : playOnBigScreen\(\);/.test(TRY) && /return after\(\); \}catch\(e\)\{\}   \/\/ already answered/.test(TRY));
check('only trivia has a quick demo, so Play another game stays hidden', JSON.stringify(Q.cfg.DEMO_GAMES) === '["trivia"]' && /\$\("qpAnother"\)\.hidden = \(VPQuick\.cfg\.DEMO_GAMES\|\|\[\]\)\.length < 2/.test(TRY));
check('the games question still lists all five games in the game order, trivia first (what they run now, not what they can try)', /\[\["trivia","Trivia"\],\["musical","Musical bingo"\],\["bingo","Bingo"\],\["raffles","Raffles"\],\["members","Members draws"\]\]/.test(TRY));

section('4. The games answer is kept in the browser as well, and no new road to the Worker');
check('the picks are kept in localStorage in a try/catch before the save, so a failed save loses nothing', /try\{ localStorage\.setItem\("vpqPicks-"\+S\.venueId, JSON\.stringify\(picked\)\); \}catch\(e\)\{\}/.test(TRY));
check('the answer still goes through the wizard\'s own saver and is never asked twice', /VP\.saveSettings\(S\.venueId, \{ setup_answers:ans \}\)/.test(TRY) && /localStorage\.getItem\("vpqGames-"\+S\.venueId\)\) return after\(\)/.test(TRY));
check('the page calls no route but /quick/more-info and /account/card-link', (TRY.match(/bill\("[^"]+"/g) || []).sort().join('|') === 'bill("/account/card-link"|bill("/quick/more-info"');
check('no new funnel step name (the Worker\'s list is unchanged; there is no try step to count)', !/try/i.test(/var EVENTS = \[([^\]]*)\]/.exec(CONFIG)[1]));
check('nothing for the slide maker or /look/<code> is wired here (not built: infrastructure; the sample slides after the game are Jobs 285, tools/test-trial-ads.js)', !/\/look\/|slide[- ]?maker/i.test(TRY + CONFIG + QJS));

section('5. House rules on the new words');
var NEW = [W.CHOOSE_HEAD, W.CHOOSE_SUB, W.COMPUTER_AS_TV, W.PHONE_AS_TV, W.TABLET_AS_TV].join(' ');
check('no em dash or en dash, no price, no dollar sign, no phone number in the new words or the page', NEW.indexOf('—') === -1 && NEW.indexOf('–') === -1 && !/\$|\d/.test(NEW) && TRY.indexOf('—') === -1 && TRY.indexOf('–') === -1);
check('venueplay stays lowercase and no customer-reachable text starts with Missing (833)', !/VenuePlay|Venueplay/.test(NEW + TRY.replace(/vpTryNext|VPQuick|VPFirstRun|VPTry|VPDemo/g, '')) && !/["'`]Missing\b/.test(TRY + CONFIG));
check('no pink dash eyebrow, spaced caps or dot pill (the steps are the website\'s own form-shell, st-h, st-p and btn classes)', /id="qpGames"><div class="wrap narrow"><div class="form-shell"><div class="inner">/.test(TRY) && !/eyebrow|letter-spacing/.test(TRY));

section('6. Self-explanatory (INBOX 1035, Dean 2 Dec: "as long as it\'s self-explanatory")');
check('the chooser sub-line says what the two buttons do, on a phone and on a tablet',
      W.CHOOSE_SUB === 'Five questions of the real venueplay trivia. Play it all on this phone, or show it on a laptop or TV and answer on this phone.' &&
      W.CHOOSE_SUB_TABLET === 'Five questions of the real venueplay trivia. Play it all on this tablet, or show it on a laptop or TV and answer on this tablet.' &&
      /\$\("qpChooseSub"\)\.textContent = S\.device==="phone" \? W\.CHOOSE_SUB : W\.CHOOSE_SUB_TABLET;/.test(TRY));
check('the code screen says when to tap I\'m ready (the page default is the phone words; a tablet gets its own)',
      W.READY_LINE === "Once the code is in on the big screen, tap I'm ready. This phone is your player." &&
      W.READY_LINE_TABLET === "Once the code is in on the big screen, tap I'm ready. This tablet is your player." &&
      (/id="qpReadyLine">([^<]*)</.exec(TRY) || [])[1] === W.READY_LINE &&
      TRY.indexOf('id="qpReadyLine"') > TRY.indexOf('id="qpTvLine"') && TRY.indexOf('id="qpReadyLine"') < TRY.indexOf('id="qpReady"') &&
      /\$\("qpReadyLine"\)\.textContent = S\.device==="phone" \? VPQuick\.cfg\.WORDS\.READY_LINE : VPQuick\.cfg\.WORDS\.READY_LINE_TABLET;/.test(TRY));
check('the new words keep the house rules (no dash, no digit, lowercase venueplay)', (function () { var w = [W.CHOOSE_SUB, W.CHOOSE_SUB_TABLET, W.READY_LINE, W.READY_LINE_TABLET].join(' '); return w.indexOf('—') < 0 && w.indexOf('–') < 0 && !/\d|\$|VenuePlay/.test(w); })());

print('');
if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
