/* FREE PUZZLES FOR A VENUE'S SOCIALS (Jobs row 268, built 18 Nov 2026).

   RUNS the shipped puzzle maker (/app/vp-puzzles.js, loaded for real with no page), RUNS the real
   /marketing/summary route on tools/rig-billing-worker.js for the logo, and reads the Marketing page:

     1. every puzzle's answer is right: a scramble has exactly the answer's letters, word by word, and is
        never the word itself; fill in the vowels is the answer with A E I O U out and nothing else changed
     2. fair: a vowels puzzle keeps 4 letters or more and 2 in every word; the same puzzle every time
     3. this week's puzzle moves on every Monday, and only on a Monday
     4. the words under the tiles: no em dash, no price, no phone, lowercase venueplay, the hint is the clue
     5. the logo rule: black ink turns white on the dark tile, no other colour changes
     6. the Worker gives each venue ITS OWN logo only (our storage, its own folder), never another
        venue's, and a failed read is no logo, not a broken page
     7. the page: loads the two scripts before it uses them, draws the puzzle with the rest, and a logo
        the browser will not save falls back to the name instead of an error

   Run: jsc tools/test-social-puzzles.js   (from the repo root) */
load('tools/rig-billing-worker.js');
var ran = 0, bad = 0, finished = false;
function show(name, cond, saw) { ran++; if (cond) print('  ok   ' + name); else { bad++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw).slice(0, 300) : '')); } }
var MOD = readFile('venueplay/app/vp-puzzles.js');
var PG = readFile('venueplay/app/marketing.html');
var P = (new Function('var window = {};\n' + MOD + '\nreturn window.VPPuzzles;'))();
var PACK = P.pack();
function sorted(s) { return s.split('').sort().join(''); }

print('\n== 1. every answer is right ==');
var scr = PACK.filter(function (p) { return p.kind === 'scramble'; }), vow = PACK.filter(function (p) { return p.kind === 'vowels'; });
var allWords = [];
P.WORDS.forEach(function (g) { g[1].forEach(function (w) { allWords.push(w); }); });
show('every word in the list is a scramble (' + allWords.length + ')', scr.length === allWords.length, scr.length);
var wrongLetters = scr.filter(function (p) { var a = p.answer.split(' '), b = p.puzzle.split(' ');
  return a.length !== b.length || a.some(function (w, i) { return sorted(w) !== sorted(b[i]); }); });
show('each scrambled word has exactly its own letters, in the same word order', wrongLetters.length === 0, wrongLetters.map(function (p) { return p.puzzle; }));
var leftAsIs = scr.filter(function (p) { var a = p.answer.split(' '), b = p.puzzle.split(' ');
  return a.some(function (w, i) { return w.length > 1 && w === b[i]; }); });
show('no word is left as itself', leftAsIs.length === 0, leftAsIs.map(function (p) { return p.puzzle; }));
show('a word of one repeated letter cannot be scrambled and is kept (no endless loop)', P.scramble('AAA', 7) === 'AAA');
var vowWrong = vow.filter(function (p) { return /[AEIOU]/.test(p.puzzle) || p.puzzle !== p.answer.replace(/[AEIOU]/g, ''); });
show('fill in the vowels: A E I O U out, every other letter and space kept in order', vowWrong.length === 0, vowWrong.map(function (p) { return p.puzzle; }));
show('Y is kept (HAPPY HOUR is HPPY HR)', P.vowelless('HAPPY HOUR') === 'HPPY HR', P.vowelless('HAPPY HOUR'));
show('numbered 1 to ' + PACK.length + ', once each', PACK.every(function (p, i) { return p.n === i + 1; }));
show('both kinds are in the pack, mixed rather than in two blocks', scr.length > 20 && vow.length > 20 && PACK.slice(0, 10).some(function (p) { return p.kind === 'vowels'; }) && PACK.slice(0, 10).some(function (p) { return p.kind === 'scramble'; }));

print('\n== 2. fair, and the same every time ==');
show('KOALA (KL) and MEAT PIE (MT P) are scrambles only', !vow.some(function (p) { return p.answer === 'KOALA' || p.answer === 'MEAT PIE'; }) && P.fairVowels('KOALA') === false && P.fairVowels('MEAT PIE') === false);
show('every vowels puzzle keeps 4 letters or more and 2 in each word', vow.every(function (p) { var w = p.puzzle.split(' '); return w.join('').length >= 4 && w.every(function (x) { return x.length >= 2; }); }));
show('the pack is the same on every call (preview, download, next week)', JSON.stringify(P.pack()) === JSON.stringify(PACK));
show('the same seed gives the same scramble', P.scramble('LEADERBOARD', 99) === P.scramble('LEADERBOARD', 99));
show('only capital letters and spaces in a puzzle', PACK.every(function (p) { return /^[A-Z ]+$/.test(p.puzzle) && /^[A-Z ]+$/.test(p.answer); }));

print('\n== 3. this week\'s puzzle ==');
var N = PACK.length;
var mon = P.weekPick(new Date(2026, 10, 16), N), sun = P.weekPick(new Date(2026, 10, 22, 23, 59), N), nextMon = P.weekPick(new Date(2026, 10, 23, 0, 1), N);
show('Monday to Sunday is one puzzle', mon === sun, [mon, sun]);
show('the next Monday is the next puzzle', nextMon === (mon + 1) % N, [mon, nextMon]);
show('always one of the pack, years ahead and before the start', [new Date(2031, 5, 3), new Date(2025, 0, 1)].every(function (d) { var k = P.weekPick(d, N); return k >= 0 && k < N && k === Math.floor(k); }));

print('\n== 4. the words ==');
show('lines never break a word, and stay at 12 letters where a word allows', PACK.every(function (p) {
  var l = P.fitLines(p.puzzle, 12); return l.join(' ') === p.puzzle && l.every(function (x) { return x.length <= 12 || x.indexOf(' ') === -1; }); }));
var words = '';
PACK.forEach(function (p) { var c = P.captions(p, 'The Royal Hotel'); words += p.title + ' ' + p.clue + ' ' + c.post + ' ' + c.answer + '\n'; });
show('no em dash or en dash anywhere in the puzzles or their words', !/[—–]/.test(words + MOD));
show('no price, offer or phone number', !/\$|\bfree month\b|\b0[0-9]{1,3}[ 0-9]{6,}/i.test(words));
show('never a capital-V VenuePlay, and no "roster"', !/VenuePlay|roster/.test(words + MOD));
var c1 = P.captions(scr[0], 'The Royal Hotel');
show('the post gives the hint from the clue, and asks for comments', c1.post.indexOf('Hint: ' + scr[0].clue.charAt(0).toLowerCase()) !== -1 && /comments/.test(c1.post), c1.post);
show('the answer post names the answer and the venue', c1.answer.indexOf(P.titleCase(scr[0].answer)) !== -1 && /The Royal Hotel\.$/.test(c1.answer), c1.answer);
show('with no venue (all venues in a group) it still reads right', /See you on game night\.$/.test(P.captions(scr[0], '').answer), P.captions(scr[0], '').answer);
show('the answer is never in the puzzle post', PACK.every(function (p) { return P.captions(p, 'X').post.toUpperCase().indexOf(p.answer) === -1; }));

print('\n== 5. the logo rule ==');
var px = [10, 10, 12, 255,   255, 31, 142, 255,   40, 40, 40, 255,   0, 0, 0, 0,   200, 200, 200, 255,   60, 60, 60, 255];
var changed = P.lightenInk(px);
show('black ink turns white', px[0] === 255 && px[1] === 255 && px[2] === 255 && px[8] === 255);
show('pink stays pink', px[4] === 255 && px[5] === 31 && px[6] === 142);
show('see-through, light grey and mid grey are not touched', px[12] === 0 && px[16] === 200 && px[20] === 60);
show('two pixels changed', changed === 2, changed);
show('a black logo is mostly dark; a white one is not', P.mostlyDark([0, 0, 0, 255, 20, 20, 20, 255]) === true && P.mostlyDark([255, 255, 255, 255]) === false && P.mostlyDark([0, 0, 0, 0]) === false);

print('\n== 6. the Worker: each venue\'s own logo ==');
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
function U(n) { return '50000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var VA = '6a000000-0000-4000-8000-00000000000a', VB = '6b000000-0000-4000-8000-00000000000b', VZ = '6f000000-0000-4000-8000-00000000000f', OWNER = U(1);
function as(user) { var h = { Authorization: 'Bearer ' + user };
  return { headers: { get: function (k) { return h[k] || ''; } }, text: function () { return Promise.resolve('{}'); }, json: function () { return Promise.resolve({}); } }; }
var LOGO_A = 'https://db/storage/v1/object/public/venue-logos/' + VA + '/abc.png';
var LOGO_Z = 'https://db/storage/v1/object/public/venue-logos/' + VZ + '/zzz.png';
function world() {
  DB = {}; sent.length = 0; FAIL = {};
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'owner@royal.com.au', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_1' },
                           { id: 'f2', contact_email: 'z@else.com.au', plan: 'monthly', status: 'card_on_file', stripe_subscription_id: 'sub_2' }];
  DB.vp_venues = [{ id: VA, name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active', timezone: 'Australia/Sydney', created_at: '2026-01-01T00:00:00Z' },
                  { id: VB, name: 'The Anchor Hotel', founding_id: 'f1', slug: 'anchor', status: 'active', timezone: 'Australia/Sydney', created_at: '2026-01-02T00:00:00Z' },
                  { id: VZ, name: 'Somebody Else Hotel', founding_id: 'f2', slug: 'else', status: 'active', created_at: '2026-01-03T00:00:00Z' }];
  DB.vp_platform_admins = [];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: VA, role: 'owner', permissions: null }, { id: 's2', auth_user_id: OWNER, venue_id: VB, role: 'owner', permissions: null },
                       { id: 's8', auth_user_id: U(8), venue_id: VZ, role: 'owner', permissions: null }];
  DB.vp_sessions = []; DB.vp_games = []; DB.vp_players = []; DB.vp_trivia_answers = []; DB.vp_raffle_results = [];
  DB.vp_member_draws = []; DB.vp_member_draw_results = []; DB.v_vp_prizes_given = []; DB.v_vp_player_optins = []; DB.vp_admin_audit = [];
  DB.vp_venue_screen = [{ venue_id: VA, slug: 'royal', logo_url: LOGO_A },
                        { venue_id: VB, slug: 'anchor', logo_url: LOGO_Z },          // somebody else's folder: refused
                        { venue_id: VZ, slug: 'else', logo_url: LOGO_Z }];
}
function logoOf(body, id) { var v = (body.venues || []).filter(function (x) { return x.id === id; })[0]; return v ? v.logo_url : 'MISSING'; }
(async function () {
  try {
    world();
    var r = await vpmSummary(as(OWNER), ENV, J);
    show('the summary still answers', r.status === 200 && r.body.ok === true, r.status);
    show('The Royal Hotel gets its own logo', logoOf(r.body, VA) === LOGO_A, logoOf(r.body, VA));
    show('a logo address in ANOTHER venue\'s folder is left off (null)', logoOf(r.body, VB) === null, logoOf(r.body, VB));
    show('nothing of the other account: not its venue, not its logo', JSON.stringify(r.body).indexOf('zzz.png') === -1 && JSON.stringify(r.body).indexOf('Somebody Else') === -1);
    DB.vp_venue_screen[0].logo_url = 'https://evil.example.com/' + VA + '/abc.png';
    r = await vpmSummary(as(OWNER), ENV, J);
    show('an address outside our storage is left off', logoOf(r.body, VA) === null, logoOf(r.body, VA));
    world(); FAIL['vp_venue_screen:GET'] = 1;
    r = await vpmSummary(as(OWNER), ENV, J);
    show('a failed logo read: the page still gets its numbers, with no logos', r.status === 200 && logoOf(r.body, VA) === null && r.body.stats && r.body.stats.total, [r.status, logoOf(r.body, VA)]);
    world(); DB.vp_venue_screen = [];
    r = await vpmSummary(as(OWNER), ENV, J);
    show('no screen row yet: no logo, and the venue is still listed', logoOf(r.body, VA) === null && r.body.venues.length === 2);
  } catch (e) { show('the Worker part ran without throwing', false, String(e)); }

  print('\n== 7. the page ==');
  var at = function (s) { return PG.indexOf(s); };
  var inline = PG.lastIndexOf('<script>');
  show('vp-logo.js and vp-puzzles.js load before the page script uses them', at('<script src="vp-logo.js">') > 0 && at('<script src="vp-puzzles.js">') > 0 && at('<script src="vp-puzzles.js">') < inline && PG.indexOf('VPPuzzles.', inline) > inline);
  show('one copy of the PNG download: both tiles save through savePng, toBlob written once', (PG.match(/toBlob\(/g) || []).length === 1 && /savePng\(\$\("tile"\)/.test(PG) && /savePng\(\$\("puz"\)/.test(PG));
  show('the puzzle is drawn whenever the numbers are (render calls puzRender)', /fillTilePick\(\); drawTile\(\); puzRender\(\);/.test(PG));
  show('this week\'s puzzle is chosen by default', /selectedIndex=VPPuzzles\.weekPick\(new Date\(\), PUZ\.length\)/.test(PG));
  show('the logo is made ready for a dark tile (VPLogo.forDark) and black ink lightened (mostlyDark/lightenInk)', /VPLogo\.forDark\(url\)/.test(PG) && /VPPuzzles\.mostlyDark\(id\.data\)\)\{ VPPuzzles\.lightenInk\(id\.data\)/.test(PG));
  show('a logo the browser will not save: drawn again without it, then saved (try, then catch redraw)', /try\{ save\(\); \}catch\(e\)\{ PUZ_LOGO\.img=null; drawPuzzle\(\); try\{ save\(\); \}/.test(PG));
  show('"All venues" in a group puts no one pub\'s logo on the tile', /if\(id==="all" && DATA\.venues\.length>1\) return null;/.test(PG));
  var card = PG.slice(at('Puzzles for your socials'), at('<div class="label">Your tools</div>'));
  show('the card is on the page, before Your tools', card.length > 200 && /Download this tile/.test(card) && /The answer/.test(card));
  show('no em dash, no price, no capital-V VenuePlay in the card', !/[—–]|\$|VenuePlay/.test(card), card.slice(0, 80));
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e); bad++; });
drainMicrotasks();
if (!finished) { bad++; print('  FAIL the test did not run to the end'); }
if (bad) throw new Error('social puzzles: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
