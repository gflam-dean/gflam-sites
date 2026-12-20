/* A HOST'S NAME IN A NUDGE EMAIL OR TEXT IS NEVER MANGLED, AND NEVER MAKES THE TEXT UCS-2 (breaker of 20 Dec 2026, messages S3).

   vphNudgeFirstName kept only letters in U+00C0 to U+024F, so a letter outside that range was DELETED: "Nguyễn" became "Nguyn" ("Hi Nguyn,"),
   "Đức" became "Đc", a name with a quote and a tag in it became "Samscript". And the TEXT kept accented letters as they are, so "Zoë" or "Mātai"
   made the whole text UCS-2 (70 characters a part: a 172-character text became 3 parts, not 2).
   Now: the email says the name when it is a name (letters, an apostrophe or hyphen, any alphabet), else "there"; the text says the name
   folded to plain letters (vpsSmsFold), else "there". Nothing is ever deleted from the middle of a name.
   Runs the real Worker (tools/rig-billing-worker.js). Run from the repo root:  jsc tools/test-host-nudge-name-20dec.js */
load('tools/rig-billing-worker.js');
load('tools/sms-parts-lib.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { fails++; print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300))); } }
function section(t) { print(''); print(t); }
function H(n) { return { contact_name: n }; }

section('1. the email greeting keeps a real name whole, whatever its alphabet');
check('plain name', vphNudgeFirstName(H('Sam Smith')) === 'Sam');
check('accented name kept', vphNudgeFirstName(H('Zoë')) === 'Zoë' && vphNudgeFirstName(H('Siân')) === 'Siân');
check('a Vietnamese name keeps its letters (was "Nguyn")', vphNudgeFirstName(H('Nguyễn Văn')) === 'Nguyễn', vphNudgeFirstName(H('Nguyễn Văn')));
check('a Vietnamese D with stroke keeps its letters (was "Dc")', vphNudgeFirstName(H('Đức')) === 'Đức', vphNudgeFirstName(H('Đức')));
check('a Macron name kept', vphNudgeFirstName(H('Mātai')) === 'Mātai');
check("an apostrophe and a hyphen are kept (O'Brien, Mary-Jane)", vphNudgeFirstName(H("O'Brien")) === "O'Brien" && vphNudgeFirstName(H('Mary-Jane')) === 'Mary-Jane');
check('a curly apostrophe is kept in the email', vphNudgeFirstName(H('O’Brien')) === 'O’Brien', vphNudgeFirstName(H('O’Brien')));
check('a Greek or Cyrillic first name is kept, not blanked', vphNudgeFirstName(H('Μαρία')) !== '' && vphNudgeFirstName(H('Мария')) !== '');
check('a trailing comma or full stop is taken off (Sam, and Sam. are Sam)', vphNudgeFirstName(H('Sam, Smith')) === 'Sam' && vphNudgeFirstName(H('Sam.')) === 'Sam', vphNudgeFirstName(H('Sam, Smith')));
check('quotes round a name are taken off', vphNudgeFirstName(H('"Sam" Smith')) === 'Sam', vphNudgeFirstName(H('"Sam" Smith')));
section('2. a word that is not a name says "there", never a name with letters cut out of it');
check('markup in the name is not turned into "Samscript"', vphNudgeFirstName(H('Sam"><script>')) === '', vphNudgeFirstName(H('Sam"><script>')));
check('digits in the word: not a name', vphNudgeFirstName(H('Nic0le')) === '');
check('empty and spaces: not a name', vphNudgeFirstName(H('')) === '' && vphNudgeFirstName(H('   ')) === '' && vphNudgeFirstName({}) === '');
check('an emoji: not a name', vphNudgeFirstName(H('🍺')) === '');
check('longer than 30 letters is dropped, not cut', vphNudgeFirstName(H(new Array(41).join('a'))) === '' && vphNudgeFirstName(H(new Array(31).join('a'))).length === 30 && vphNudgeFirstName(H(new Array(32).join('a'))) === '');
check('a name with a digit is not a name (Sam2 is not Sam)', vphNudgeFirstName(H('Sam2')) === '' && vphNudgeFirstName(H('2Sam')) === '');
check('null, undefined, none, n/a are not names', ['null', 'NULL', 'undefined', 'UNDEFINED', 'none', 'NONE', 'n/a', 'N/A', 'unknown', 'test'].every(function (w) { return vphNudgeFirstName(H(w)) === ''; }));
check('real names Na, Nan, Nil, Nia, Tess are kept (Korean, Vietnamese, Thai, Chinese, Turkish)', ['Na', 'Nan', 'Nil', 'Nia', 'Tess'].every(function (w) { return vphNudgeFirstName(H(w)) === w; }), ['Na', 'Nan', 'Nil'].map(function (w) { return vphNudgeFirstName(H(w)); }));
check('Undefined and Unknown are dropped in any case; None, Null, Test in title case are kept', ['Undefined', 'Unknown', 'UnKnOwN'].every(function (w) { return vphNudgeFirstName(H(w)) === ''; }) && vphNudgeFirstName(H('Test')) === 'Test' && vphNudgeFirstName(H('Null')) === 'Null');
check('Nga is a name (and Na, Nan, Nil, Nia, Tess)', ['Nga', 'Na', 'Nan', 'Nil', 'Nia', 'Tess'].every(function (w) { return vphNudgeFirstName(H(w)) === w; }));
check('the text says there for Unknown', vphNudgeText('signin_d2', H('Unknown')).indexOf('Hi there,') !== -1);
check('the text and the email say there for them', vphNudgeText('signin_d2', H('null')).indexOf('Hi there,') !== -1 && vphRenderNudgeEmail({}, 'signin_d2', { contact_name: 'null', trading_name: 'X', mobile: '0412345678', email: 'a@b.com' }, null).html.indexOf('Hi there,') !== -1);

section('3. the text greeting is plain letters, so the text stays GSM-7');
var NAMES = ['Sam', 'Zoë', 'Mātai', 'José', 'Nguyễn', 'Đức', 'Siân', "O'Brien", 'O’Brien', 'Mary-Jane', '', '🍺', 'Мария', 'Sam"><script>'];
['signin_d2', 'signin_d7', 'novenue_d2'].forEach(function (k) {
  NAMES.forEach(function (n) {
    var t = vphNudgeText(k, H(n)), g = smsParts(t);
    check(k + ' for ' + JSON.stringify(n) + ' is GSM-7', g.encoding === 'GSM-7', t);
  });
});
check('Zoe, not Zo, in the text', vphNudgeText('signin_d2', H('Zoë')).indexOf('Hi Zoe,') !== -1, vphNudgeText('signin_d2', H('Zoë')));
check('Matai in the text', vphNudgeText('signin_d2', H('Mātai')).indexOf('Hi Matai,') !== -1);
check('Nguyen in the text (was Nguyn)', vphNudgeText('signin_d2', H('Nguyễn')).indexOf('Hi Nguyen,') !== -1, vphNudgeText('signin_d2', H('Nguyễn')));
check('a name with nothing plain left says there', vphNudgeText('signin_d2', H('Мария')).indexOf('Hi there,') !== -1);
check('markup is "there" in the text too', vphNudgeText('signin_d2', H('Sam"><script>')).indexOf('Hi there,') !== -1);
check('a plain name is byte for byte as before', vphNudgeText('signin_d2', H('Sam')) === 'venueplay: Hi Sam, your venueplay host login is your mobile. Sign in at venueplay.com.au/app and we\'ll text you a code. Need help? Call 07 5228 3667. Reply STOP to opt out.', vphNudgeText('signin_d2', H('Sam')));
check('a name over 10 letters is still "there" (the old rule)', vphNudgeText('signin_d2', H('Alexandra-Katherine')).indexOf('Hi there,') !== -1);

section('4. the emails: the greeting carries the whole name, escaped');
var m = vphRenderNudgeEmail({}, 'signin_d2', { contact_name: 'Nguyễn Văn', trading_name: 'X', mobile: '0412345678', email: 'a@b.com' }, null);
check('"Hi Nguyễn," in the email', m.html.indexOf('Hi Nguyễn,') !== -1, '');
m = vphRenderNudgeEmail({}, 'signin_d2', { contact_name: 'Sam"><img src=x onerror=1>', trading_name: 'X', mobile: '0412345678', email: 'a@b.com' }, null);
check('a hostile name is "there" and no tag gets through', m.html.indexOf('Hi there,') !== -1 && m.html.indexOf('<img src=x') === -1 && m.html.indexOf('Samimg') === -1);
print('');
print(fails ? (fails + ' of ' + ran + ' CHECKS FAILED') : ('ALL ' + ran + ' CHECKS PASSED'));
if (fails) throw new Error(fails + ' failed');
