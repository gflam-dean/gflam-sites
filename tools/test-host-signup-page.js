/* THE HOST SIGN-UP PAGE, RUN AGAINST A FAKE WORKER (INBOX 854/973, 30 Nov 2026; builds/host-signup-design-30nov.md, slice S1).
   Runs venueplay/app/vp-host-signup.js for real in a small fake browser built from the ids in venueplay/host-signup.html, against
   a fake billing Worker that answers the contract in the design file (/host-signup/begin, /verify, /resend), and reads the page
   for the house rules. Run from the repo root:  jsc tools/test-host-signup-page.js */
var bad = 0, ran = 0;
function check(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(typeof saw === 'string' ? saw : JSON.stringify(saw)).slice(0, 300) : '')); } }
function section(t) { print(''); print(t); }
function rd(p) { try { return readFile(p); } catch (e) { return readFile('../' + p); } }
var HTML = rd('venueplay/host-signup.html'), JS = rd('venueplay/app/vp-host-signup.js'), HOSTS = rd('venueplay/hosts.html');
var SITEMAP = rd('venueplay/sitemap.xml'), INDEX = rd('venueplay/index.html'), LLMS = rd('venueplay/llms.txt');

/* ---- a fake browser: one element per id in the page, its hidden attribute as written ---- */
var EL, POSTS, ANSWER;
function el(id, tag, hidden) {
  var e = { id: id, tag: tag, value: '', hidden: hidden, textContent: '', disabled: false, checked: false, attrs: {}, on: {}, focused: false,
    classList: { set: {}, add: function (c) { this.set[c] = true; }, remove: function (c) { delete this.set[c]; }, contains: function (c) { return !!this.set[c]; } },
    addEventListener: function (t, f) { (this.on[t] = this.on[t] || []).push(f); },
    setAttribute: function (k, v) { this.attrs[k] = String(v); }, getAttribute: function (k) { return k in this.attrs ? this.attrs[k] : null; },
    focus: function () { for (var k in EL) EL[k].focused = false; this.focused = true; } };
  return e;
}
function fire(id, type) { (EL[id].on[type] || []).forEach(function (f) { f({ preventDefault: function () {}, key: '' }); }); }
function boot() {
  EL = {}; POSTS = [];
  var rx = /<(\w+)\b([^>]*)\bid="([^"]+)"([^>]*)>/g, m;
  while ((m = rx.exec(HTML))) EL[m[3]] = el(m[3], m[1], /\shidden(\s|>|$)/.test(' ' + m[2] + ' ' + m[4] + ' '));
  var secHead = el('secHead', 'div', false);
  if (EL.hSb) { var ds = /id="hSb" data-src="([^"]*)"/.exec(HTML); EL.hSb.attrs['data-src'] = ds ? ds[1] : ''; }
  function store() { var m = {}; return { m: m, getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; }
  var win = { VP_START_API: 'https://api.example', location: { search: '', replaced: [], replace: function (u) { this.replaced.push(u); } },
    localStorage: store(), sessionStorage: store(), scripts: [], timers: [], setTimeout: function (f, ms) { win.timers.push({ f: f, ms: ms }); return win.timers.length; },
    document: { readyState: 'complete', head: { appendChild: function (n) { win.scripts.push(n); } }, createElement: function (t) { return { tag: t }; },
      getElementById: function (id) { return EL[id] || null; }, querySelector: function (s) { return s === '.sec-head' ? secHead : null; },
      addEventListener: function () {} },
    fetch: function (u, o) {
      var path = String(u).replace('https://api.example', ''), body = o && o.body ? JSON.parse(o.body) : null;
      POSTS.push({ path: path, body: body });
      var a = (ANSWER ? ANSWER(path, body) : null) || { status: 200, body: {} };
      if (a.network) return Promise.reject(new Error('offline'));
      return Promise.resolve({ status: a.status, json: function () { return Promise.resolve(a.body); } });
    } };
  win.secHead = secHead;
  (new Function('root', 'with (root) { (function () {' + JS + '\n}).call(root); }'))(win);
  return win;
}
/* The contract in builds/host-signup-design-30nov.md section 3b, as a fake Worker. */
function contract(opts) {
  opts = opts || {};
  return function (path, b) {
    if (path === '/help/config?brand=venueplay') return { status: 200, body: {} };
    if (opts.off) return { status: 503, body: { error: 'Host sign-up is not switched on just yet. Email hello@venueplay.com.au and we\'ll set you up.', off: true } };
    if (path === '/host-signup/begin') {
      if (opts.mobileRefused) return { status: 400, body: { error: 'Enter your mobile (04...). We text your code to it.', field: 'mobile' } };
      return { status: 200, body: { ok: true, start_id: 'aaaaaaaa-0000-4000-8000-000000000001' } };
    }
    if (path === '/host-signup/resend') return opts.resendQuiet ? { status: 200, body: { ok: true } } : { status: 200, body: { ok: true, start_id: 'aaaaaaaa-0000-4000-8000-000000000002' } };
    if (path === '/host-signup/verify') {
      if (b.code !== '123456') return { status: 400, body: { error: 'That code is not right. Check the text and try again.' } };
      if (opts.held) return { status: 200, body: { ok: true, outcome: 'held', message: 'Thanks, we\'ll get you set up, usually within a business day.' } };
      if (opts.already) return { status: 200, body: { ok: true, outcome: 'already', signin_url: '/app/?signin=sms#m=0412345678' } };
      return { status: 200, body: { ok: true, outcome: 'made', business: 'Rock Trivia', mobile_end: '678', signin_url: opts.evilUrl || '/app/?signin=sms#m=0412345678', ready: { texted: true, emailed: true } } };
    }
    return { status: 404, body: {} };
  };
}
/* fill() also TICKS "I agree to the Terms" (row 719), as a person must before the button works; o.terms === false leaves it unticked. */
function fill(o) { EL.hName.value = o.name; EL.hMobile.value = o.mobile; EL.hBusiness.value = o.business; EL.hEmail.value = o.email; tick(o.terms !== false); }
function tick(on) { EL.hTerms.checked = !!on; fire('hTerms', 'change'); }
var GOOD = { name: 'Sam Host', mobile: '0412 345 678', business: 'Rock Trivia', email: 'sam@rocktrivia.example' };
function visible() { return ['hForm', 'hCode', 'hMade', 'hHeld'].filter(function (k) { return !EL[k].hidden; }); }
async function typeCode(c) { for (var i = 0; i < 6; i++) EL['hc' + (i + 1)].value = c[i] || ''; return await W.VPHostSignup.check(); }
var W;

async function main() {
  section('1. The page: the four boxes, the code, the done and held screens, and nothing else to type');
  W = boot();
  check('only the form shows at first', JSON.stringify(visible()) === '["hForm"]', visible());
  check('four boxes: name, mobile, business name, email (no ABN, no postcode, no pub or club, no password)',
    ['hName', 'hMobile', 'hBusiness', 'hEmail'].every(function (k) { return EL[k] && EL[k].tag === 'input'; }) && !/abn|postcode|password|pub or club/i.test(HTML.replace(/<!--[\s\S]*?-->/g, '')), Object.keys(EL));
  check('the mobile box is a phone box with autofill', /id="hMobile"[^>]*type="tel"[^>]*autocomplete="tel"/.test(HTML));
  check('a honeypot box the person never sees, and the bot check slot', /class="st-hp" aria-hidden="true"><label for="hWeb">/.test(HTML) && EL.hTs);
  check('six code boxes, the first takes the one-time code autofill', [1, 2, 3, 4, 5, 6].every(function (i) { return EL['hc' + i]; }) && /id="hc1"[^>]*autocomplete="one-time-code"/.test(HTML));
  check('the email box says what it is for and only what is true: the welcome email (nothing in code sends a host a receipt; claims audit S-3, INBOX 1006 item 2)',
    /<label for="hEmail">Email <span class="st-help">For your welcome email<\/span><\/label>/.test(HTML) && !/receipt/i.test(HTML.replace(/<!--[\s\S]*?-->/g, '') + JS.replace(/\/\*[\s\S]*?\*\//g, '')),
    (HTML.match(/<label for="hEmail">[^\n]*/) || [''])[0]);
  /* Row 719: the "By starting you agree" line is now the tick, in the venue sign-up's own words and links (index.html #vp-consent). */
  check('the Terms tick is on the form: a real checkbox in its label, "I agree to the Terms and Privacy Policy." linking the live /terms and /privacy, the same words as the venue sign-up',
    /<label class="st-legal hs-terms" for="hTerms"><input type="checkbox" id="hTerms" name="terms"> <span id="hTermsWords">I agree to the <a href="\/terms" target="_blank" rel="noopener">Terms<\/a> and <a href="\/privacy" target="_blank" rel="noopener">Privacy Policy<\/a>\.<\/span><\/label>/.test(HTML) &&
    INDEX.indexOf('I agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.') !== -1 && !/By starting you agree/.test(HTML), (HTML.match(/<label class="st-legal[^\n]*/) || [''])[0]);

  section('2. The happy path against the contract: begin, the code, the host account, the sign-in by mobile');
  W = boot(); ANSWER = contract();
  fill(GOOD); await W.VPHostSignup.begin();
  var b = POSTS.filter(function (p) { return p.path === '/host-signup/begin'; })[0];
  check('begin posts name, mobile, business, email, src=hosts, the honeypot, the bot token and terms: true (the tick, row 719), and nothing else',
    b && JSON.stringify(Object.keys(b.body).sort()) === JSON.stringify(['business', 'email', 'mobile', 'name', 'src', 'terms', 'turnstile', 'website']) && b.body.terms === true && b.body.src === 'hosts' && b.body.business === 'Rock Trivia', b);
  check('the code screen shows with the last 3 digits of the mobile', JSON.stringify(visible()) === '["hCode"]' && EL.hEnd.textContent === '678' && W.secHead.hidden === true, [visible(), EL.hEnd.textContent]);
  await typeCode('111111');
  check('a wrong code says so and empties the boxes', /not right/.test(EL.hCerr.textContent) && EL.hc1.value === '' && JSON.stringify(visible()) === '["hCode"]', EL.hCerr.textContent);
  await typeCode('123456');
  var v = POSTS.filter(function (p) { return p.path === '/host-signup/verify'; }).pop();
  check('verify posts the start id and the code only', v && JSON.stringify(Object.keys(v.body).sort()) === '["code","start_id"]' && v.body.start_id === 'aaaaaaaa-0000-4000-8000-000000000001', v);
  check('made with NO sign-in in the answer (a venue login with no email, HQ, a replay): the done screen with "Sign in with my mobile" to the text-code sign-in, mobile filled in', JSON.stringify(visible()) === '["hMade"]' && EL.hOpen.getAttribute('href') === '/app/?signin=sms#m=0412345678' && EL.hOpen.hidden !== true && /<a class="btn btn-primary" id="hOpen" href="\/app\/"[^>]*>Sign in with my mobile<\/a>/.test(HTML), [visible(), EL.hOpen.attrs]);
  check('... its words: one more step, sign in with your mobile to open the host page (never the old "We\'ll be in touch about your venues and nights")', EL.hMadeHead.textContent === 'You\u2019re signed up' && EL.hMadeWords.textContent === 'One more step: sign in with your mobile to open your host page. We\u2019ll text you a code.' && !/be in touch about your venues/.test(HTML + JS), [EL.hMadeHead.textContent, EL.hMadeWords.textContent]);
  check('... and the host page is noted as where to land after that sign-in (vp-session.js vpAfterSignIn: this tab, the host page, now)', (function () { try { var o = JSON.parse(W.sessionStorage.getItem('vpAfterSignIn')); return o.to === '/app/host-plan.html' && Math.abs(Date.now() - o.at) < 5000; } catch (e) { return false; } })(), W.sessionStorage.m);
  check('the done screen never says the host account is ready or that we set up their first venue (it is made setting up, with no venue: claims audit S-6, review M2)', !/account is ready/i.test(HTML) && /<h3 id="hMadeHead">You&rsquo;re signed up<\/h3>/.test(HTML) && /<p id="hMadeWords">One more step: sign in with your mobile to open your host page\. We&rsquo;ll text you a code\.<\/p>/.test(HTML) && !/set up your first venue/.test(HTML), (HTML.match(/<h3 id="hMadeHead">[\s\S]*?<\/p>/) || [''])[0]);

  section('3. Every other answer');
  W = boot(); ANSWER = contract(); fill({ name: '', mobile: '0412345678', business: 'X', email: 'a@b.co' }); await W.VPHostSignup.begin();
  check('a blank name is caught on the page and nothing is posted', /Enter your name/.test(EL.hErr.textContent) && EL.hErr.classList.contains('show') && EL.hName.focused && POSTS.filter(function (p) { return /begin/.test(p.path); }).length === 0, EL.hErr.textContent);
  fill({ name: 'Sam', mobile: '12', business: 'X', email: 'a@b.co' }); await W.VPHostSignup.begin();
  check('a mobile that is not a phone number is caught', /Enter your mobile/.test(EL.hErr.textContent) && EL.hMobile.focused);
  fill({ name: 'Sam', mobile: '0412345678', business: '', email: 'a@b.co' }); await W.VPHostSignup.begin();
  check('a blank business name is caught in the form\'s own words ("Your name or business name", as /hosts and the host page; 12 Dec 2026)', /^Enter your name or business name\. It is shown on the TV\.$/.test(EL.hErr.textContent) && /<label for="hBusiness">Your name or business name <span class="st-help">Shown on the TV<\/span><\/label>/.test(HTML) && EL.hBusiness.focused);
  fill({ name: 'Sam', mobile: '0412345678', business: 'X', email: 'nope' }); await W.VPHostSignup.begin();
  check('an email that is not one is caught', /Enter your email/.test(EL.hErr.textContent) && EL.hEmail.focused);
  W = boot(); ANSWER = contract({ mobileRefused: true }); fill(GOOD); await W.VPHostSignup.begin();
  check('the Worker refusing a field: its words shown and that box focused', /Enter your mobile/.test(EL.hErr.textContent) && EL.hMobile.focused && JSON.stringify(visible()) === '["hForm"]');
  W = boot(); ANSWER = contract({ off: true }); fill(GOOD); await W.VPHostSignup.begin();
  check('switched off: the Worker\'s "not switched on" words with the hello@ address, still on the form', /not switched on just yet\. Email hello@venueplay\.com\.au/.test(EL.hErr.textContent) && JSON.stringify(visible()) === '["hForm"]', EL.hErr.textContent);
  W = boot(); ANSWER = function (p) { return p.indexOf('/host-signup/') === 0 ? { network: true } : { status: 200, body: {} }; }; fill(GOOD); await W.VPHostSignup.begin();
  check('no network: a plain try-again line and the button back', /couldn.t reach venueplay/.test(EL.hErr.textContent) && EL.hGo.disabled === false && EL.hGo.textContent === 'Text me my code');
  W = boot(); ANSWER = contract({ already: true }); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('already a host: the done screen says sign in with your mobile', JSON.stringify(visible()) === '["hMade"]' && /already have a host account/.test(EL.hMadeWords.textContent));
  W = boot(); ANSWER = contract({ held: true }); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('held for HQ: the thanks screen with the Worker\'s words', JSON.stringify(visible()) === '["hHeld"]' && /usually within a business day/.test(EL.hHeldWords.textContent));
  W = boot(); ANSWER = contract({ evilUrl: 'https://evil.example/app/?signin=sms' }); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('a sign-in link from the reply that is not our own page is never used (built from the mobile instead)', EL.hOpen.getAttribute('href') === '/app/?signin=sms#m=0412345678', EL.hOpen.attrs);
  check('the sign-in link is built from digits only, +61 or 04, and is the plain sign-in for anything else',
    W.VPHostSignup.signinUrl('+61 412 345 678') === '/app/?signin=sms#m=0412345678' && W.VPHostSignup.signinUrl('0412345678') === '/app/?signin=sms#m=0412345678' && W.VPHostSignup.signinUrl('07 5228 3667') === '/app/?signin=sms');
  W = boot(); ANSWER = contract(); fill(GOOD); await W.VPHostSignup.begin(); await W.VPHostSignup.resend(); await W.VPHostSignup.resend();
  check('Send it again posts ONE resend for two quick taps and says a new code is on its way', POSTS.filter(function (p) { return p.path === '/host-signup/resend'; }).length === 1 && /new code/.test(EL.hCerr.textContent));
  await typeCode('123456');
  check('after Send it again the code is checked against the NEW start the reply handed back', POSTS.filter(function (p) { return p.path === '/host-signup/verify'; }).pop().body.start_id === 'aaaaaaaa-0000-4000-8000-000000000002');
  W = boot(); ANSWER = contract({ resendQuiet: true }); fill(GOOD); await W.VPHostSignup.begin(); EL.hc1.value = '4'; await W.VPHostSignup.resend();
  var qWords = EL.hCerr.textContent, qBox = EL.hc1.value; await typeCode('123456');
  var qStart = POSTS.filter(function (p) { return p.path === '/host-signup/verify'; }).pop().body.start_id;
  check('Send it again when NOTHING went (the quiet ok, no new start): never "We\'ve sent a new code"; the try-later-or-change-your-details words (the start may have run out, when only change your details works; fix round 3), the typed box kept, the same start kept (review fix round 2 SHOULD)',
    !/sent a new code/.test(qWords) && qWords === 'No new code just now. Try later, or change your details to start again.' && qBox === '4' && qStart === 'aaaaaaaa-0000-4000-8000-000000000001', [qWords, qBox, qStart]);
  W = boot(); ANSWER = contract(); fill(GOOD); await W.VPHostSignup.begin();
  EL.hc1.value = '1'; await W.VPHostSignup.check();
  check('fewer than 6 numbers: asked for all 6, nothing posted', /6 numbers/.test(EL.hCerr.textContent) && POSTS.filter(function (p) { return p.path === '/host-signup/verify'; }).length === 0);
  W = boot(); W.location.search = '?src=cold_email'; ANSWER = contract(); fill(GOOD); await W.VPHostSignup.begin();
  check('a ?src= on the link is passed on when it is one we know, else hosts', POSTS.filter(function (p) { return /begin/.test(p.path); })[0].body.src === 'cold_email');
  W = boot(); W.location.search = '?src=evil'; ANSWER = contract(); fill(GOOD); await W.VPHostSignup.begin();
  check('an unknown src is sent as hosts', POSTS.filter(function (p) { return /begin/.test(p.path); })[0].body.src === 'hosts');

  section('3b. The bot check token is used ONCE: a fresh one after every begin and on change your details (review 30 Nov, fix round 3 MUST)');
  /* A fake Turnstile widget (interaction-only, so no box shows): a token works once at the Worker (Cloudflare answers a second
     use as a duplicate, the 403 bot words); reset() empties it until the widget solves again (solve(), as it does unseen). */
  function fakeTs() { return { n: 1, cur: 'tok1', resets: 0, failNext: false,
    getResponse: function () { return this.cur; },
    reset: function () { if (this.failNext) { this.failNext = false; throw new Error('widget gone'); } this.resets++; this.cur = ''; },
    solve: function () { if (!this.cur) this.cur = 'tok' + (++this.n); } }; }
  function botContract() {
    var used = {}, base = contract();
    return function (path, b) {
      if (path === '/host-signup/begin') {
        if (!b.turnstile || used[b.turnstile]) return { status: 403, body: { bot: true, error: 'Please let the check finish (the box above the button), then press the button again.' } };
        used[b.turnstile] = true;
      }
      return base(path, b);
    };
  }
  function bootTs() { W = boot(); ANSWER = botContract(); var T = fakeTs(); W.VPHostSignup._state.ts = T; W.VPHostSignup._state.tsId = 0; return T; }
  function begins() { return POSTS.filter(function (p) { return p.path === '/host-signup/begin'; }); }
  var T1 = bootTs(); fill(GOOD); await W.VPHostSignup.begin(); T1.solve();
  fire('hChange', 'click'); var formBack = JSON.stringify(visible()) === '["hForm"]';
  EL.hMobile.value = '0412 345 679'; T1.solve(); await W.VPHostSignup.begin();
  var bs1 = begins();
  check('begin ok, then change your details, then begin again: the FIRST press sends a FRESH token and reaches the code screen (never the 403 "let the check finish" with no box to see)',
    formBack && bs1.length === 2 && bs1[0].body.turnstile === 'tok1' && bs1[1].body.turnstile && bs1[1].body.turnstile !== 'tok1' && JSON.stringify(visible()) === '["hCode"]' && !/let the check finish/.test(EL.hErr.textContent),
    [formBack, bs1.map(function (p) { return p.body.turnstile; }), visible(), EL.hErr.textContent]);
  var T2 = bootTs(); fill(GOOD); await W.VPHostSignup.begin();
  check('a SUCCESSFUL begin resets the widget at once (its token is spent), so a fresh one is solving while they type the code', T2.resets === 1 && T2.cur === '', [T2.resets, T2.cur]);
  var T3 = bootTs(); T3.failNext = true; fill(GOOD); await W.VPHostSignup.begin();
  var r3a = T3.resets; fire('hChange', 'click'); var r3b = T3.resets; T3.solve(); await W.VPHostSignup.begin();
  var bs3 = begins();
  check('change your details resets a token that is STILL the spent one (here the reset after begin did not happen), and the next press works',
    r3a === 0 && r3b === 1 && bs3.length === 2 && bs3[1].body.turnstile !== bs3[0].body.turnstile && JSON.stringify(visible()) === '["hCode"]', [r3a, r3b, bs3.map(function (p) { return p.body.turnstile; }), visible()]);
  var T4 = bootTs(); fill(GOOD); await W.VPHostSignup.begin(); T4.solve(); var fresh4 = T4.cur;
  fire('hChange', 'click');
  check('change your details keeps a token that is already fresh (no needless reset that would make them wait for the check again)', T4.resets === 1 && T4.cur === fresh4 && fresh4 !== 'tok1', [T4.resets, T4.cur, fresh4]);

  section('3c. ONE CODE, THEN IN (Dean, 12 Dec 2026): the answer\'s sign-in becomes a session here, and the host page opens');
  /* A fake supabase-js: createClient -> auth.signOut and auth.verifyOtp, recorded; OTP_OK = what verifyOtp answers. */
  var SB_CALLS, OTP_OK;
  function fakeSb(win) { SB_CALLS = []; win.supabase = { createClient: function (u, k) { SB_CALLS.push({ fn: 'createClient', u: u, k: k }); return { auth: {
    signOut: function (o) { SB_CALLS.push({ fn: 'signOut', o: o }); return Promise.resolve({ error: null }); },
    verifyOtp: function (a) { SB_CALLS.push({ fn: 'verifyOtp', a: a }); return Promise.resolve(OTP_OK === 'throw' ? (function () { throw new Error('x'); })() : OTP_OK ? { data: { session: { access_token: 't' } }, error: null } : { data: {}, error: { message: 'Token has expired or is invalid' } }); } } }; } }; }
  function inContract(si) { var base = contract(); return function (path, b) { var a = base(path, b); if (path === '/host-signup/verify' && a.body && a.body.ok) a.body.signin = si; return a; }; }
  var SI = { token_hash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef01', type: 'magiclink' };
  W = boot(); ANSWER = inContract(SI); fill(GOOD); await W.VPHostSignup.begin();
  var sc = W.scripts.filter(function (n) { return n.tag === 'script'; })[0];
  check('the code step starts loading Supabase\'s script, from the page\'s own #hSb (the app\'s vendored supabase-js), once', W.scripts.length === 1 && sc && sc.src === '/app/vendor/supabase-js-2.118.0.min.js', W.scripts);
  fakeSb(W); OTP_OK = true; sc.onload();
  var got = await typeCode('123456');
  var vo = SB_CALLS.filter(function (c) { return c.fn === 'verifyOtp'; });
  check('made WITH a sign-in: verifyOtp with the answer\'s token hash and type, ONCE, and NO sign-out first (review 12 Dec N2: a session this device had stays if this one fails)',
    got === 'in' && vo.length === 1 && vo[0].a.token_hash === SI.token_hash && vo[0].a.type === 'magiclink' && SB_CALLS.filter(function (c) { return c.fn === 'signOut'; }).length === 0
    && SB_CALLS.map(function (c) { return c.fn; }).join() === 'createClient,verifyOtp' && SB_CALLS[0].u === 'https://ijkzgmdtwtgfkedqspxm.supabase.co', [got, SB_CALLS]);
  check('... then the host page opens (location.replace /app/host-plan.html), no second code and no sign-in page', JSON.stringify(W.location.replaced) === '["/app/host-plan.html"]' && W.sessionStorage.getItem('vpAfterSignIn') === null, [W.location.replaced, W.sessionStorage.m]);
  check('... with the 4 hour shift clock started now, as a code at /app starts it', Math.abs(Date.now() - Number(W.localStorage.getItem('vpShiftStart'))) < 5000, W.localStorage.m);
  check('... and while it signs in the screen says "You\'re in" and "Opening your host page...", the sign-in button hidden', EL.hMadeHead.textContent === 'You\u2019re in' && EL.hMadeWords.textContent === 'Opening your host page...' && EL.hOpen.hidden === true && JSON.stringify(visible()) === '["hMade"]', [EL.hMadeHead.textContent, EL.hMadeWords.textContent, EL.hOpen.hidden]);
  check('the token is never put in an address, a log or storage by the page', JSON.stringify(W.location.replaced).indexOf(SI.token_hash) === -1 && JSON.stringify([W.localStorage.m, W.sessionStorage.m]).indexOf(SI.token_hash) === -1 && !/console\.log/.test(JS));
  W = boot(); ANSWER = inContract(SI); fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = false; W.scripts[0].onload();
  got = await typeCode('123456');
  check('Auth refuses the token (used, run out): the text-code sign-in with the number filled in, the host page noted, nothing opened', got === 'signin' && W.location.replaced.length === 0 && EL.hOpen.getAttribute('href') === '/app/?signin=sms#m=0412345678' && EL.hOpen.hidden === false
    && EL.hMadeWords.textContent === 'One more step: sign in with your mobile to open your host page. We\u2019ll text you a code.' && /host-plan/.test(W.sessionStorage.getItem('vpAfterSignIn') || '') && W.localStorage.getItem('vpShiftStart') === null, [got, W.location.replaced, EL.hMadeWords.textContent]);
  W = boot(); ANSWER = inContract(SI); fill(GOOD); await W.VPHostSignup.begin(); W.scripts[0].onerror();
  got = await typeCode('123456');
  check('Supabase\'s script will not load: the same text-code sign-in, nothing opened', got === 'signin' && W.location.replaced.length === 0 && EL.hOpen.hidden === false, [got, W.location.replaced]);
  W = boot(); ANSWER = inContract({ token_hash: 'bad token <x>', type: 'magiclink' }); fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = true; W.scripts[0].onload();
  got = await typeCode('123456');
  check('a sign-in that is not a token hash shape is never sent to Auth: the text-code sign-in', got === 'signin' && SB_CALLS.filter(function (c) { return c.fn === 'verifyOtp'; }).length === 0 && W.location.replaced.length === 0, [got, SB_CALLS]);
  W = boot(); ANSWER = inContract(SI); fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = true;
  for (var cb = 0; cb < 6; cb++) EL["hc" + (cb + 1)].value = "123456"[cb]; var pend = W.VPHostSignup.check(); for (var mt = 0; mt < 30; mt++) await null;
  var t12 = W.timers.filter(function (t) { return t.ms === 12000; });
  check('a sign-in that never finishes (the script never loads) gives up after 12 seconds for the text-code sign-in', t12.length === 1, W.timers);
  t12[0].f(); got = await pend;
  check('... and then nothing opens even if it finishes late', got === 'signin' && W.location.replaced.length === 0 && EL.hOpen.hidden === false, [got, W.location.replaced]);
  /* A LATE SUCCESS (review 12 Dec N1): the sign-in finishes after the 12 seconds: the host page opens then. */
  W = boot(); ANSWER = inContract(SI); fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = true;
  for (var cb2 = 0; cb2 < 6; cb2++) EL["hc" + (cb2 + 1)].value = "123456"[cb2];
  var pend2 = W.VPHostSignup.check(); for (var mt2 = 0; mt2 < 30; mt2++) await null;
  W.timers.filter(function (t) { return t.ms === 12000; })[0].f(); var got2 = await pend2;
  var before2 = W.location.replaced.length; W.scripts[0].onload(); for (var mt3 = 0; mt3 < 30; mt3++) await null;
  check('a sign-in that finishes AFTER the 12 seconds (the fallback already showing): the host page opens then, with the shift clock (review 12 Dec N1)',
    got2 === 'signin' && before2 === 0 && JSON.stringify(W.location.replaced) === '["/app/host-plan.html"]' && !!W.localStorage.getItem('vpShiftStart'), [got2, before2, W.location.replaced]);
  W = boot(); ANSWER = function (path, b) { var a = contract({ already: true })(path, b); if (path === '/host-signup/verify') a.body.signin = SI; return a; }; fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = true; W.scripts[0].onload();
  got = await typeCode('123456');
  check('already a host, with a sign-in: signed in and the host page opens too', got === 'in' && JSON.stringify(W.location.replaced) === '["/app/host-plan.html"]', [got, W.location.replaced]);
  W = boot(); ANSWER = contract({ already: true }); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('already a host, no sign-in: "You already have a host account. Sign in with your mobile." and the host page noted', EL.hMadeWords.textContent === 'You already have a host account. Sign in with your mobile.' && /host-plan/.test(W.sessionStorage.getItem('vpAfterSignIn') || ''), EL.hMadeWords.textContent);
  check('the noted page is one vp-session.js afterSignIn accepts (its own AFTER_RE)', (function () { var m = /AFTER_RE = (\/[^\n]*?\/), AFTER_MS/.exec(rd('venueplay/app/vp-session.js')); return !!m && eval(m[1]).test('/app/host-plan.html'); })());

  section('3e. ON ANOTHER HOST\'S TEAM TOO (Dean, 14 Dec 2026, break test S4): the Worker\'s team line shows, as text');
  var TEAMW = 'You are also on Quiz Co A\'s team. That stays as it is.';
  function teamContract(o, si) { var base = contract(o); return function (path, b) { var a = base(path, b); if (path === '/host-signup/verify' && a.body && a.body.ok) { a.body.team_note = TEAMW; if (si) a.body.signin = si; } return a; }; }
  W = boot(); ANSWER = teamContract(); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('S4: made, no sign-in: the team line first, then sign in with your mobile', EL.hMadeWords.textContent === TEAMW + ' One more step: sign in with your mobile to open your host page. We\u2019ll text you a code.', EL.hMadeWords.textContent);
  W = boot(); ANSWER = teamContract({ already: true }); fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('S4: already a host: the team line too', EL.hMadeWords.textContent === TEAMW + ' You already have a host account. Sign in with your mobile.', EL.hMadeWords.textContent);
  W = boot(); ANSWER = teamContract(null, SI); fill(GOOD); await W.VPHostSignup.begin(); fakeSb(W); OTP_OK = true; W.scripts[0].onload();
  got = await typeCode('123456');
  var t4 = W.timers.filter(function (t) { return t.ms === 4000; });
  check('S4: signed in: the team line shows with "Opening your host page...", and the page opens 4 seconds later, not at once', got === 'in' && EL.hMadeWords.textContent === TEAMW + ' Opening your host page...' && W.location.replaced.length === 0 && t4.length === 1, [got, EL.hMadeWords.textContent, W.location.replaced, W.timers]);
  if (t4[0]) t4[0].f();
  check('S4: ...then the host page opens', JSON.stringify(W.location.replaced) === '["/app/host-plan.html"]', W.location.replaced);

  section('3d. NEVER ASK TWICE (Dean, 12 Dec 2026): the name from the /hosts demo box fills the business box');
  /* mount() ran inside boot() before the name was set, so run the page again with the name already there */
  function bootNamed(name, typed) {
    EL = {}; var rx = /<(\w+)\b([^>]*)\bid="([^"]+)"([^>]*)>/g, m; while ((m = rx.exec(HTML))) EL[m[3]] = el(m[3], m[1], /\shidden(\s|>|$)/.test(' ' + m[2] + ' ' + m[4] + ' '));
    if (typed != null) EL.hBusiness.value = typed;
    var ss = { m: { vpHostName: name }, getItem: function (k) { return k in this.m ? this.m[k] : null; }, setItem: function () {}, removeItem: function () {} };
    var win = { VP_START_API: 'https://api.example', location: { search: '' }, sessionStorage: ss, localStorage: ss, setTimeout: function () {},
      document: { readyState: 'complete', head: { appendChild: function () {} }, createElement: function () { return {}; }, getElementById: function (id) { return EL[id] || null; }, querySelector: function () { return null; }, addEventListener: function () {} },
      fetch: function () { return Promise.resolve({ status: 200, json: function () { return Promise.resolve({}); } }); } };
    (new Function('root', 'with (root) { (function () {' + JS + '\n}).call(root); }'))(win);
    return win;
  }
  bootNamed('  Rock   Trivia <b>x</b>');
  check('the demo box\'s name fills the business box, tidied (spaces, < and > dropped), as a value never HTML', EL.hBusiness.value === 'Rock Trivia bx/b', EL.hBusiness.value);
  bootNamed('Rock Trivia', 'Sam\'s Quiz');
  check('a business box the person already filled is left alone', EL.hBusiness.value === 'Sam\'s Quiz', EL.hBusiness.value);
  bootNamed('');
  check('no name from /hosts: the box stays empty', EL.hBusiness.value === '', EL.hBusiness.value);

  section('3f. THE TICK (Jobs row 719, main 23 Dec 2026): "Text me my code" is disabled until "I agree to the Terms" is ticked');
  check('the button is written disabled in the page (no script, no way past the tick)', /<button class="btn btn-primary" id="hGo" type="submit" disabled>Text me my code<\/button>/.test(HTML));
  W = boot(); ANSWER = contract();
  check('on load, unticked: the button is disabled', EL.hTerms.checked === false && EL.hGo.disabled === true, EL.hGo.disabled);
  tick(true);
  check('ticked: the button is enabled', EL.hGo.disabled === false);
  tick(false);
  check('unticked again: disabled again', EL.hGo.disabled === true);
  fill(Object.assign({}, GOOD, { terms: false })); await W.VPHostSignup.begin();
  check('begin() with the box unticked (a stray Enter, a script): the tick words, the box focused, NOTHING posted', EL.hErr.textContent === 'Tick the box to agree to the Terms.' && EL.hTerms.focused && POSTS.filter(function (p) { return /begin/.test(p.path); }).length === 0, [EL.hErr.textContent, POSTS]);
  tick(true);
  check('ticking clears the tick words and enables the button', EL.hErr.textContent === '' && EL.hGo.disabled === false, EL.hErr.textContent);
  W = boot(); ANSWER = contract(); fill(Object.assign({}, GOOD, { name: '', terms: false })); await W.VPHostSignup.begin();
  check('a blank name AND no tick: the name is asked first (the order on the page)', /Enter your name/.test(EL.hErr.textContent) && EL.hName.focused);
  W = boot(); ANSWER = function (p) { return p === '/host-signup/begin' ? { network: true } : { status: 200, body: {} }; }; fill(GOOD);
  var inFlight = W.VPHostSignup.begin(); tick(false); var midBusy = EL.hGo.disabled; await inFlight;
  check('unticked WHILE a begin is out: the button stays disabled when the answer comes back (busy() never re-enables past the tick)', midBusy === true && EL.hGo.disabled === true && EL.hGo.textContent === 'Text me my code', [midBusy, EL.hGo.disabled]);
  W = boot(); ANSWER = function (p) { return p === '/host-signup/begin' ? { network: true } : { status: 200, body: {} }; }; fill(GOOD); await W.VPHostSignup.begin(); tick(false);
  check('a blip with the box ticked: the button back enabled, then unticking disables it', EL.hGo.disabled === true && EL.hGo.textContent === 'Text me my code', EL.hGo.disabled);
  W = boot(); ANSWER = function (p) { return p === '/host-signup/begin' ? { status: 400, body: { error: 'Tick the box to agree to the Terms.', field: 'terms' } } : { status: 200, body: {} }; };
  fill(GOOD); await W.VPHostSignup.begin();
  check('the Worker refusing for the tick (field terms): its words shown, the box focused, still on the form', EL.hErr.textContent === 'Tick the box to agree to the Terms.' && EL.hTerms.focused && JSON.stringify(visible()) === '["hForm"]', [EL.hErr.textContent, visible()]);
  W = boot(); ANSWER = function (p, b) { if (p === '/host-signup/begin') return { status: 200, body: { ok: true, start_id: 'old-start' } };
    if (p === '/host-signup/verify') return { status: 400, body: { error: 'Tick the box to agree to the Terms, then press Text me my code again.', terms: true, field: 'terms' } }; return { status: 200, body: {} }; };
  fill(GOOD); await W.VPHostSignup.begin(); await typeCode('123456');
  check('verify refusing a start with no tick in it (terms: true): back to the form with the Worker\'s words, the box focused, the start dropped', JSON.stringify(visible()) === '["hForm"]' && EL.hErr.textContent === 'Tick the box to agree to the Terms, then press Text me my code again.' && EL.hTerms.focused && W.VPHostSignup._state.id === null, [visible(), EL.hErr.textContent, W.VPHostSignup._state.id]);
  check('the page\'s tick words are the Worker\'s own (one answer in one place: VHS_WORDS.terms)', /\n  terms: 'Tick the box to agree to the Terms\.',/.test(rd('venueplay-backend/worker/venueplay-api-FULL.js')) && W.VPHostSignup.WORDS.terms === 'Tick the box to agree to the Terms.');

  section('4. House rules and switched off for everyone else');
  var text = (HTML + JS).replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  check('no em or en dashes in the page or its script', !/[—–]|&mdash;|&ndash;/.test(HTML + JS));
  check('lowercase venueplay in every word a person reads (no VenuePlay, no Gflam)', !/VenuePlay|Venueplay|VENUEPLAY|Gflam/.test(text));
  check('the game is musical bingo everywhere, the meta description included (never "music bingo"; review 30 Nov, SHOULD 8)', !/\bmusic bingo\b/i.test(HTML + JS) && /<meta name="description" content="[^"]*musical bingo[^"]*">/.test(HTML), (/<meta name="description"[^>]*>/.exec(HTML) || [''])[0]);
  check('no .dev link and no phone number on the page', !/\.dev\b|workers\.dev/.test(HTML + JS) && !/\b0[2378][ -]?\d{4}[ -]?\d{4}\b|\b1[38]00\b/.test(text));
  check('noindex, and its own canonical', /<meta name="robots" content="noindex">/.test(HTML) && /<link rel="canonical" href="https:\/\/venueplay\.com\.au\/host-signup">/.test(HTML));
  /* Tue 8 Dec 2026: /hosts is public and its two Sign up as a host buttons are the way in. The sign-up form itself stays noindex
     and is linked from /hosts only: never the home page, the sitemap or llms.txt. */
  check('reached from /hosts only: its three Sign up as a host buttons, and not the home page, the sitemap or llms.txt', (HOSTS.replace(/<!--[\s\S]*?-->/g, '').match(/href="\/host-signup"/g) || []).length === 3 && [INDEX, SITEMAP, LLMS].every(function (t) { return t.indexOf('host-signup') === -1; }));
  check('no word that knocks a host (cost, cheaper than a host, replace your host)', !/replace your host|cheaper than a host|instead of a host|host costs/i.test(text));
  check('the page keeps nothing it was typed in the browser: no cookie, and only the shift clock (vpShiftStart), the land-on-the-host-page note (vpAfterSignIn) and Supabase\'s own session',
    !/document\.cookie/.test(JS) && (JS.match(/(local|session)Storage\.setItem\("([^"]+)"/g) || []).join() === 'localStorage.setItem("vpShiftStart",sessionStorage.setItem("vpAfterSignIn"'
    && (JS.match(/(local|session)Storage\.getItem\([^)]*\)/g) || []).join() === 'sessionStorage.getItem(NAME_KEY)', JS.match(/(local|session)Storage\.[a-zA-Z]+\([^)]*/g));
  check('the page talks only to the billing Worker\'s /host-signup routes and the bot check config', (JS.match(/post\("([^"]+)"/g) || []).every(function (m) { return /\/host-signup\/(begin|verify|resend)/.test(m); }) && (JS.match(/post\("/g) || []).length === 3);
  check('the website look only: vp-site.css, no tracking or ad pixel', /\/app\/vp-site\.css/.test(HTML) && !/vp-pixel|vp-analytics|gtag|fbq/.test(HTML));

  print('');
  if (bad) print(bad + ' of ' + ran + ' checks FAILED'); else print('ALL ' + ran + ' CHECKS PASSED');
}
main().catch(function (e) { print('CRASH ' + (e && e.stack || e)); });
