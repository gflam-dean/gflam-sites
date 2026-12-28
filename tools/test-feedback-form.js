/* THE PLAYER'S FEEDBACK FOLLOW-UP, RUN (Dean, 1 and 2 Nov 2026; brought back 6 Nov 2026).

   After "How was that?" on EVERY player phone (bingo /play, musical /app/musical/play, trivia
   /app/trivia/play, all through /app/vp-feedback.js) the player gets one short, optional follow-up:

     Loved it     "What did you love?"                     chips, an optional line
     Good         "What would make it better?"             chips, a line, the email-me tick
     Not for me   "What went wrong?" (no apology: row 276 P5, Dean 3 Dec 2026)   chips, a line, the email-me tick

   Dean, 2 Nov 2026: no ticks for the venue at all. The ONLY tick is the player's own. REPINNED 12 Nov
   2026 (Dean, INBOX 320.4): it says "Email me about this" and starts TICKED, the email box showing; no
   "No thanks" button (Send with nothing on it posts nothing); no "Only the venueplay team reads this."
   line. The email still travels only with the tick AND an address. Dean, 6 Nov 2026: he gave a middle
   rating and got no follow-up; the middle and low ratings must ask it too (run below, 3 x).

   What runs here:
     1. what the form sends (payload): the email only with its tick and never after Loved it;
        nothing for the venue, nothing shared, no name, whatever a caller passes
     2. the phone's chips are the billing Worker's VPF_TAGS word for word (it drops unknown ones)
     4. the form itself, on a small stand-in DOM, for all three ratings: it opens once the rating
        is kept (the Worker hands back its id), the question, the chips, the line, the tick only on
        Good / Not for me (ticked, the email box showing; untick hides it); Send posts to /help/feedback
        against THAT rating; an empty Send posts nothing; an untick sends no email; no id, no form;
        asked once per game
     3. the three player pages each load vp-feedback.js and ask (the one-line hooks)
     5. the REAL game Worker: POST /feedback hands back the rating's id
     6. the host consoles (bingo, musical, trivia) say "9 players loved tonight" through /app/vp-loved.js,
        from a tally that answers only { loved, good }: never Not for me, a total or a percentage
     7. PLAYER ID (Jobs row 458, migration 265): the phone sends its own token with the tap; the game Worker keeps the
        player id only with a real token for that night, never for the host, and keeps the rating before 265 is run
     8. UNCLAIMED PRIZES (Jobs row 458): POST /host/unclaimed (host sign-in, staff at the venue) lists only what the host
        can clear: the latest round of a running "draw again" raffle still "drawn", or a claim still pending on a running
        musical game, after 5 minutes; no person, no TV event, { ended } once the night is over. vp-unclaimed.js on the
        raffle and musical consoles only (not trivia, never a screen), asking only while on screen

   The paint at 390 and 375 wide is run in Chrome by tools/feedback-followup-in-chrome.test.py; the
   billing Worker's side (the email, the HQ alert at 2, the venue counts) by test-feedback-consent.js.

   Run from the repo root:  jsc tools/test-feedback-form.js */
load('tools/rig-game-worker.js');

/* ---- a stand-in DOM, just enough for vp-feedback.js ---- */
function El(tag) {
  this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this._text = ''; this._html = null;
  this.className = ''; this.listeners = {}; this.parentNode = null; this.value = ''; this.checked = false; this.style = {};
  var self = this;
  this.classList = {
    add: function (c) { if (!this.contains(c)) self.className = (self.className + ' ' + c).trim(); },
    remove: function (c) { self.className = self.className.split(/\s+/).filter(function (x) { return x && x !== c; }).join(' '); },
    contains: function (c) { return self.className.split(/\s+/).indexOf(c) >= 0; },
    toggle: function (c, on) { if (on === undefined) on = !this.contains(c); if (on) this.add(c); else this.remove(c); return on; }
  };
}
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); this._html = null; return c; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
El.prototype.getAttribute = function (k) { return k in this.attrs ? this.attrs[k] : null; };
El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
El.prototype.fire = function (t) { (this.listeners[t] || []).forEach(function (f) { f({ target: this }); }, this); };
El.prototype.click = function () { if (this.type === 'checkbox') this.checked = !this.checked; this.fire('click'); if (this.type === 'checkbox') this.fire('change'); };
Object.defineProperty(El.prototype, 'textContent', {
  get: function () { return this._html != null ? this._html.replace(/<[^>]*>/g, '') : this._text + this.children.map(function (c) { return c.textContent; }).join(''); },
  set: function (v) { this._text = String(v); this.children = []; this._html = null; }
});
Object.defineProperty(El.prototype, 'innerHTML', {
  get: function () { return this._html != null ? this._html : this.textContent; },
  set: function (v) { this._html = String(v); this._text = ''; this.children = []; }
});
El.prototype.all = function () { var out = []; this.children.forEach(function (c) { out.push(c); out = out.concat(c.all()); }); return out; };
El.prototype.matches = function (sel) {
  if (sel.charAt(0) === '.') return this.classList.contains(sel.slice(1));
  return this.tagName === sel.toUpperCase();
};
El.prototype.querySelector = function (sel) { return this.all().filter(function (e) { return e.matches(sel); })[0] || null; };
El.prototype.querySelectorAll = function (sel) { return this.all().filter(function (e) { return e.matches(sel); }); };
var BYID = {};
var document = { head: new El('head'), body: new El('body'),
  createElement: function (t) { return new El(t); },
  getElementById: function (id) { return BYID[id] || (id === 'vpFbCss' ? document.head.all().filter(function (e) { return e.id === 'vpFbCss'; })[0] || null : null); } };
var STORE = {};
var localStorage = { getItem: function (k) { return k in STORE ? STORE[k] : null; }, setItem: function (k, v) { STORE[k] = String(v); } };

/* fetch: the game Worker's /feedback answers what NEXT_ID says; /help/feedback is recorded. */
var POSTS = [], NEXT_ID = 'f0000000-0000-4000-8000-000000000001';
var gameFetch = globalThis.fetch;
var phoneFetch = function (url, opts) {
  POSTS.push({ url: String(url), body: JSON.parse((opts || {}).body || '{}'), headers: (opts || {}).headers || {} });
  var body = /\/feedback$/.test(String(url)) && !/\/help\/feedback$/.test(String(url)) ? (NEXT_ID ? { ok: true, id: NEXT_ID } : { ok: true }) : { ok: true };
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(body); } });
};
var window = { localStorage: localStorage, crypto: globalThis.crypto, document: document, fetch: phoneFetch };
(function () {
  var src = readFile('venueplay/app/vp-feedback.js');
  /* vp-feedback.js runs with window as root; its bare document / fetch / localStorage are these. */
  (new Function('window', 'document', 'localStorage', 'fetch', src))(window, document, localStorage, function (u, o) { return window.fetch(u, o); });
})();
var F = window.VPFeedback;
function check(n, c, saw) { show(n, c, c ? '' : JSON.stringify(saw)); }
function flush() { if (typeof drainMicrotasks === 'function') drainMicrotasks(); }
async function settle() { for (var i = 0; i < 6; i++) { await Promise.resolve(); flush(); } }

print('1. WHAT THE FORM SENDS: NO TICKS FOR THE VENUE (Dean, 2 Nov 2026)');
[3, 2, 1].forEach(function (r) {
  var p = F.payload(r, { tags: ['other'], note: 'Great host', toVenue: true, share: true, firstName: 'Sam Kowalski' });
  check('rating ' + r + ': the chips and the words, and nothing for the venue, nothing shared, no name',
        p.note === 'Great host' && p.tags.join() === 'other' && !('to_venue' in p) && !('share' in p) && !('first_name' in p) && JSON.stringify(p).indexOf('Sam') < 0, p);
});
var p0 = F.payload(3, { consent: true, email: 'a@b.com' });
check('"Loved it" never sends an email, even with a tick', p0.consent === false && p0.email === undefined, p0);
p0 = F.payload(2, { consent: true, email: 'a@b.com' });
check('"Good" sends the email with its tick', p0.consent === true && p0.email === 'a@b.com', p0);
p0 = F.payload(1, { consent: true, email: ' a@b.com ' });
check('"Not for me" sends the email with its tick, trimmed', p0.consent === true && p0.email === 'a@b.com', p0);
p0 = F.payload(2, { consent: false, email: 'a@b.com' });
check('...and never without it', p0.consent === false && p0.email === undefined, p0);
p0 = F.payload(1, { note: new Array(400).join('x'), tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] });
check('the line is cut at 300 characters and the chips at six', p0.note.length === 300 && p0.tags.length === 6, [p0.note.length, p0.tags.length]);

print('\n2. THE PHONE\'S CHIPS ARE THE WORKER\'S');
var api = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var m = /const VPF_TAGS = (\{[\s\S]*?\n\});/.exec(api);
var WT = m ? (new Function('return ' + m[1]))() : null;
check('the billing Worker\'s list is found', !!WT);
[3, 2, 1].forEach(function (r) {
  var phone = F.TAGS[r].map(function (t) { return t[0] + '=' + t[1]; }).join('|');
  var work = WT ? Object.keys(WT[r]).map(function (k) { return k + '=' + WT[r][k]; }).join('|') : '';
  check('rating ' + r + ': the same keys and words, in the same order', phone === work, { phone: phone, worker: work });
});
check('the billing Worker answers POST /help/feedback', /path === '\/help\/feedback'/.test(api) && /async function vpfFeedbackMore\(/.test(api));

print('\n3. EVERY PLAYER PHONE LOADS IT AND ASKS');
[['venueplay/play.html', 'bingo'], ['venueplay/app/musical/play.html', 'musical'], ['venueplay/app/trivia/play.html', 'trivia']].forEach(function (pg) {
  var h = readFile(pg[0]);
  check(pg[1] + ' (' + pg[0] + '): loads /app/vp-feedback.js and calls VPFeedback.ask at the end of a game',
        h.indexOf('<script src="/app/vp-feedback.js"></script>') >= 0 && /VPFeedback\.ask\(\{ api:VP_GAME_API, code:P\.room, mount:/.test(h) && /askHowItWent\(/.test(h), pg[0]);
});

var WORDS = { 3: 'Loved it', 2: 'Good', 1: 'Not for me' };
var ASKS = { 3: 'What did you love?', 2: 'What would make it better?', 1: 'What went wrong?' };
function freshScreen(id) { var host = new El('div'); host.id = id; BYID[id] = host; return host; }
function btn(host, word) { return host.querySelectorAll('button').filter(function (b) { return b.textContent.indexOf(word) >= 0 || b.getAttribute('aria-label') === word; })[0]; }

(async function () {
  try {
    print('\n4. THE FORM, FOR ALL THREE RATINGS (Dean, 6 Nov 2026: the middle and low ones too)');
    var n = 0;
    for (var r of [3, 2, 1]) {
      n++; POSTS = []; NEXT_ID = 'f0000000-0000-4000-8000-00000000000' + n;
      var host = freshScreen('vLost' + n);
      F.ask({ api: 'https://game.test', code: 'ROOM' + n, mount: host, gameId: 'g' + n, format: 'bingo' });
      check(WORDS[r] + ': "How was that?" with the three faces', host.textContent.indexOf('How was that?') >= 0 && ['Loved it', 'Good', 'Not for me'].every(function (w) { return !!btn(host, w); }), host.textContent);
      btn(host, WORDS[r]).click();
      await settle();
      var rate = POSTS.filter(function (p) { return p.url === 'https://game.test/feedback'; })[0];
      check(WORDS[r] + ': the rating goes to the game Worker as ' + r, rate && rate.body.rating === r && rate.body.code === 'ROOM' + n && rate.body.source === 'player', POSTS);
      var more = host.querySelector('.more');
      check(WORDS[r] + ': the follow-up opens once the rating is kept', !!more, host.textContent);
      if (!more) continue;
      check(WORDS[r] + ': it asks "' + ASKS[r] + '"', more.querySelector('.q') && more.querySelector('.q').textContent === ASKS[r], more.textContent);
      var chips = more.querySelector('.chips').querySelectorAll('button');
      check(WORDS[r] + ': its chips, unpressed', chips.length === F.TAGS[r].length && chips.every(function (c) { return c.getAttribute('aria-pressed') === 'false'; }), chips.map(function (c) { return c.textContent; }));
      var ta = more.querySelector('textarea');
      check(WORDS[r] + ': an optional comment box, 300 characters at most', ta && ta.placeholder === 'Anything else? (optional)' && ta.maxLength === 300, ta && ta.placeholder);
      var boxes = more.querySelectorAll('input').filter(function (i) { return i.type === 'checkbox'; });
      var email = more.querySelectorAll('input').filter(function (i) { return i.type === 'email'; })[0];
      if (r === 3) {
        check('Loved it: no tick and no email box at all', boxes.length === 0 && !email, boxes.length);
      } else {
        var lab = more.querySelector('label');
        // REPINNED 12 Nov 2026 (INBOX 320.4): was one UNticked "venueplay can email me about this feedback (only about this)"
        check(WORDS[r] + ': exactly one tick, ticked to start: "Email me about this"',
              boxes.length === 1 && boxes[0].checked === true && lab && lab.textContent === 'Email me about this', lab && lab.textContent);
        check(WORDS[r] + ': the email box shows with the tick', email && !email.classList.contains('hide'), email && email.className);
        boxes[0].click();
        check(WORDS[r] + ': unticked, the email box hides', email.classList.contains('hide'), email.className);
        boxes[0].click();
        check(WORDS[r] + ': ticked again, it shows again', !email.classList.contains('hide'), email.className);
      }
      // REPINNED 12 Nov 2026 (INBOX 320.4): was '"Only the venueplay team reads this."' and a No thanks button
      check(WORDS[r] + ': no "Only the venueplay team reads this." line and no "No thanks": one button, Send',
            !more.querySelector('.who') && more.textContent.indexOf('Only the venueplay team') < 0 && !btn(more, 'No thanks') && more.querySelector('.acts').querySelectorAll('button').length === 1, more.textContent);
      check(WORDS[r] + ': nothing in the form offers the venue anything (no "Send this to", no "share", no name)', !/send this to|share|first name/i.test(more.textContent), more.textContent);
      chips[1].click();
      ta.value = '  Loud speakers  ';
      if (email) email.value = 'sam@example.com';
      btn(more, 'Send').click();
      await settle();
      var sent = POSTS.filter(function (p) { return /\/help\/feedback$/.test(p.url); });
      var b = sent[0] && sent[0].body;
      check(WORDS[r] + ': Send posts once to the billing Worker\'s /help/feedback', sent.length === 1 && sent[0].url === 'https://api.venueplay.com.au/help/feedback', sent.map(function (s) { return s.url; }));
      check(WORDS[r] + ': against THIS rating, with the chip and the trimmed line', b && b.feedback_id === NEXT_ID && b.tags.join() === F.TAGS[r][1][0] && b.note === 'Loud speakers' && b.website === '' && typeof b.device === 'string', b);
      if (r === 3) check('Loved it: no email travels', b && b.email === undefined && b.consent === false, b);
      else check(WORDS[r] + ': the email travels only because it was ticked', b && b.email === 'sam@example.com' && b.consent === true, b);
      check(WORDS[r] + ': then a thank you', host.querySelector('.thanks') && /^Thanks/.test(host.querySelector('.thanks').textContent), host.textContent);
    }

    // Send with nothing on it (the old No thanks, INBOX 320.4): a thank you, nothing more posted, though the tick starts on.
    POSTS = []; NEXT_ID = 'f0000000-0000-4000-8000-000000000009';
    var h2 = freshScreen('vFinalSkip');
    F.ask({ api: 'https://game.test', code: 'SKIP', mount: h2, gameId: 'gs', format: 'trivia' });
    btn(h2, 'Good').click(); await settle();
    btn(h2.querySelector('.more'), 'Send').click(); await settle();
    check('Send with nothing on it: the form closes with a thank you and posts nothing more', POSTS.length === 1 && !h2.querySelector('.more') && /^Thanks/.test(h2.textContent), POSTS);
    // Unticked with an address typed: the line goes, the email does not (the tick is still the player's own choice).
    POSTS = []; NEXT_ID = 'f0000000-0000-4000-8000-000000000008';
    var h5 = freshScreen('vFinalUntick');
    F.ask({ api: 'https://game.test', code: 'UNTICK', mount: h5, gameId: 'gu', format: 'musical' });
    btn(h5, 'Not for me').click(); await settle();
    var m5 = h5.querySelector('.more'), bx5 = m5.querySelectorAll('input').filter(function (i) { return i.type === 'checkbox'; })[0], em5 = m5.querySelectorAll('input').filter(function (i) { return i.type === 'email'; })[0];
    bx5.click(); em5.value = 'sam@example.com'; m5.querySelector('textarea').value = 'Too loud';
    btn(m5, 'Send').click(); await settle();
    var s5 = POSTS.filter(function (p) { return /\/help\/feedback$/.test(p.url); })[0];
    check('unticked: the line is sent, the email is not', s5 && s5.body.note === 'Too loud' && s5.body.email === undefined && s5.body.consent === false, s5 && s5.body);

    // An older game Worker that sends no id: the thanks stays, no form that could not be kept.
    POSTS = []; NEXT_ID = null;
    var h3 = freshScreen('vWonOld');
    F.ask({ api: 'https://game.test', code: 'OLD', mount: h3, gameId: 'go', format: 'musical' });
    btn(h3, 'Not for me').click(); await settle();
    check('a Worker that sends no id: no follow-up, just "Thanks for telling us"', !h3.querySelector('.more') && h3.textContent === 'Thanks for telling us', h3.textContent);

    // Asked once per game.
    var h4 = freshScreen('vWonAgain');
    F.ask({ api: 'https://game.test', code: 'OLD', mount: h4, gameId: 'go', format: 'musical' });
    check('the same game again: not asked twice', h4.children.length === 0, h4.textContent);

    print('\n5. THE REAL GAME WORKER: POST /feedback HANDS BACK THE RATING\'S ID');
    var VENUE = '22222222-2222-4222-8222-222222222222', SLUG = 'look-alpha', CODE = fnvVenueCode(SLUG);
    DB.vp_venues = [{ id: VENUE, name: 'Look Alpha', slug: SLUG, status: 'active', join_code: CODE, timezone: 'Australia/Sydney', au_state: 'NSW' }];
    DB.vp_sessions = [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', venue_id: VENUE, join_code: 'QWERTY', status: 'running', created_at: '2026-09-19T08:00:00Z' }];
    DB.vp_game_feedback = [];
    function req(path) { return { url: 'https://game.venueplay.com.au' + path, headers: { get: function () { return ''; } }, json: function () { return Promise.resolve(BODY); } }; }
    var ids = [];
    for (var i = 0; i < 3; i++) {
      BODY = { code: 'QWERTY', rating: [3, 2, 1][i], source: 'player', session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', format: 'trivia' };
      var f = await handleFeedback(req('/feedback'), ENV, json);
      ids.push(f.body && f.body.id);
    }
    check('POST /feedback answers the id of the rating it kept, for Loved it, Good and Not for me alike',
          ids.every(function (x, k) { return typeof x === 'string' && x.length >= 30 && DB.vp_game_feedback.some(function (row) { return row.id === x && row.rating === [3, 2, 1][k]; }); }), ids);

    /* 289.3 (Dean, 12 Nov 2026): a bingo rating has no game id on the phone; the Worker ties it to bingo's own game row. */
    DB.vp_games = [{ id: 'bbbbbbbb-0000-4000-8000-000000000001', session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', seq: 1, format: 'bingo90', status: 'finished' },
                   { id: 'bbbbbbbb-0000-4000-8000-000000000002', session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', seq: 2, format: 'bingo90', status: 'finished' }];
    BODY = { code: 'QWERTY', rating: 1, source: 'player', format: 'bingo' };
    var fb = await handleFeedback(req('/feedback'), ENV, json);
    var brow = DB.vp_game_feedback.filter(function (row) { return row.id === (fb.body && fb.body.id); })[0] || {};
    check('a bingo rating (no game id from the phone) is kept against the night\'s latest bingo game (INBOX 289.3)', brow.game_id === 'bbbbbbbb-0000-4000-8000-000000000002' && brow.format === 'bingo', brow);
    BODY = { code: 'QWERTY', rating: 1, source: 'player', format: 'trivia' };   // Not for me, so the tally below is untouched
    var ft = await handleFeedback(req('/feedback'), ENV, json);
    var trow = DB.vp_game_feedback.filter(function (row) { return row.id === (ft.body && ft.body.id); })[0] || {};
    check('a rating of another game with no id is left as it was (no bingo game pinned on it)', trow.game_id === null, trow);

    print('\n6. THE HOST CONSOLES: "9 PLAYERS LOVED TONIGHT", FAVOURABLE COUNTS ONLY (Dean, 1 Nov 2026; Tue 10 Nov)');
    for (var i2 = 0; i2 < 4; i2++) {
      BODY = { code: 'QWERTY', rating: [3, 1, 1, 2][i2], source: 'player', session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', format: 'trivia' };
      await handleFeedback(req('/feedback'), ENV, json);
    }
    var t = await handleFeedbackTally(req('/feedback/tally?session=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ENV, json);
    check('the tally the consoles read: 2 loved, 2 good, as true counts (the Not for me ratings in the room are not in it)', t.body.loved === 2 && t.body.good === 2, t.body);
    check('and nothing about "Not for me", no total, no percentage', Object.keys(t.body).sort().join() === 'good,loved', t.body);
    var t0 = await handleFeedbackTally(req('/feedback/tally?session='), ENV, json);
    check('no session: zero of each, still nothing else', Object.keys(t0.body).sort().join() === 'good,loved' && t0.body.loved === 0 && t0.body.good === 0, t0.body);
    var LW = { fetch: function () {}, document: document };
    (new Function('window', readFile('venueplay/app/vp-loved.js')))(LW);
    var W = LW.VPLoved.words;
    check('the words: "9 players loved tonight, and 4 said it was good."', W({ loved: 9, good: 4 }) === '9 players loved tonight, and 4 said it was good.', W({ loved: 9, good: 4 }));
    check('one player: "1 player loved tonight."', W({ loved: 1, good: 0 }) === '1 player loved tonight.', W({ loved: 1 }));
    check('only good: "3 players said tonight was good."', W({ loved: 0, good: 3 }) === '3 players said tonight was good.', W({ good: 3 }));
    check('nobody: nothing at all, and an old tally\'s "poor" or percentage is never words', W({}) === '' && W({ poor: 5, positive_pct: 20 }) === '', W({ poor: 5 }));
    [['venueplay/app/index.html', 'bingo', 'VPLoved.show(VP_GAME_API, sessionId, _lv)'], ['venueplay/app/musical/host.html', 'musical', 'VPLoved.show(VP_GAME_API, sid, $("fbSummary"))'], ['venueplay/app/trivia/host.html', 'trivia', 'VPLoved.show(VP_GAME_API, G.sessionId, lv)']].forEach(function (c) {
      var h = readFile(c[0]);
      check(c[1] + ' console: loads /app/vp-loved.js and shows the room\'s verdict through it, never a percentage', h.indexOf('<script src="/app/vp-loved.js"></script>') >= 0 && h.indexOf(c[2]) >= 0 && !/positive_pct|% positive|\.poor\b/.test(h), c[0]);
    });

    print('\n7. PLAYER ID ON THE RATING, FOR HQ ONLY (Dean, 16 Nov 2026, Jobs row 458; ported 14 Dec 2026, migration 265)');
    // the phone: its own token rides with the tap, only when the page hands one over
    POSTS = []; NEXT_ID = 'f0000000-0000-4000-8000-000000000071';
    var h7 = freshScreen('vPid1');
    F.ask({ api: 'https://game.test', code: 'PID', mount: h7, gameId: 'gp1', format: 'trivia', token: function () { return 'tok-abc'; } });
    btn(h7, 'Not for me').click(); await settle();
    var p7 = POSTS.filter(function (p) { return /\/feedback$/.test(p.url) && !/\/help\/feedback$/.test(p.url); })[0];
    check('the tap sends the phone\'s own X-Player-Token when the page gives one', p7 && p7.headers['X-Player-Token'] === 'tok-abc' && p7.headers['Content-Type'] === 'application/json', p7 && p7.headers);
    check('and the body still carries no name, no device and no token', p7 && !/tok-abc|name|device/.test(JSON.stringify(p7.body)), p7 && p7.body);
    POSTS = [];
    var h7b = freshScreen('vPid2');
    F.ask({ api: 'https://game.test', code: 'PID', mount: h7b, gameId: 'gp2', format: 'trivia' });
    btn(h7b, 'Good').click(); await settle();
    var p7b = POSTS.filter(function (p) { return /\/feedback$/.test(p.url) && !/\/help\/feedback$/.test(p.url); })[0];
    check('no token from the page: no X-Player-Token header at all (the rating is kept with no player)', p7b && !('X-Player-Token' in p7b.headers), p7b && p7b.headers);
    [['venueplay/play.html', 'format:"bingo", token:function(){ return P.token; }'], ['venueplay/app/trivia/play.html', 'format:"trivia", token:function(){ return P.token; }'],
     ['venueplay/app/musical/play.html', 'format:"musical", token:function(){ return P.token; }']].forEach(function (c) {
      check(c[0] + ' hands the form its own player token', readFile(c[0]).indexOf(c[1]) >= 0, c[0]);
    });

    // the game Worker: the id is kept only with a real token for this night
    var SID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', PL = 'cccccccc-0000-4000-8000-000000000001';
    var ZERO = new Array(65).join('0');   // the rig's digest is 32 zero bytes, so every token hashes to this
    DB.vp_game_feedback = [];
    function reqT(path, tok) { return { url: 'https://game.venueplay.com.au' + path, headers: { get: function (k) { return /x-player-token/i.test(k) ? (tok || '') : ''; } }, json: function () { return Promise.resolve(BODY); } }; }
    DB.vp_players = [{ id: PL, session_id: SID, display_name: 'Sammy', token_hash: ZERO, kicked: false }];
    BODY = { code: 'QWERTY', rating: 1, source: 'player', session_id: SID, format: 'trivia' };
    var k1 = await handleFeedback(reqT('/feedback', 'tok-abc'), ENV, json);
    var r1 = DB.vp_game_feedback.filter(function (x) { return x.id === (k1.body && k1.body.id); })[0] || {};
    check('a rating from a signed-in phone of this night keeps that player\'s id', r1.player_id === PL && r1.rating === 1, r1);
    var k2 = await handleFeedback(reqT('/feedback', ''), ENV, json);
    var r2 = DB.vp_game_feedback.filter(function (x) { return x.id === (k2.body && k2.body.id); })[0] || {};
    check('no token: the rating is kept with no player', k2.body.ok && !('player_id' in r2), r2);
    DB.vp_players = [{ id: PL, session_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', display_name: 'Sammy', token_hash: ZERO, kicked: false }];
    var k3 = await handleFeedback(reqT('/feedback', 'tok-abc'), ENV, json);
    var r3 = DB.vp_game_feedback.filter(function (x) { return x.id === (k3.body && k3.body.id); })[0] || {};
    check('a token from another night: the rating is kept, with no player', k3.body.ok && !('player_id' in r3), r3);
    DB.vp_players = [];
    var k4 = await handleFeedback(reqT('/feedback', 'tok-dead'), ENV, json);
    var r4 = DB.vp_game_feedback.filter(function (x) { return x.id === (k4.body && k4.body.id); })[0] || {};
    check('a dead token: still kept, never an error, no player', k4.body.ok && !!k4.body.id && !('player_id' in r4), k4.body);
    DB.vp_players = [{ id: PL, session_id: SID, display_name: 'Sammy', token_hash: ZERO, kicked: false }];
    BODY = { code: 'QWERTY', rating: 3, source: 'host', session_id: SID, format: 'trivia' };
    var k5 = await handleFeedback(reqT('/feedback', 'tok-abc'), ENV, json);
    var r5 = DB.vp_game_feedback.filter(function (x) { return x.id === (k5.body && k5.body.id); })[0] || {};
    check('the host\'s own rating never keeps a player', r5.source === 'host' && !('player_id' in r5), r5);
    // before migration 265: the column is not there and PostgREST refuses an insert that names it
    var realFetch = fetch;
    fetch = function (url, opts) {
      if (opts && opts.method === 'POST' && /\/rest\/v1\/vp_game_feedback/.test(String(url)) && /player_id/.test(opts.body || ''))
        return Promise.resolve(resp(400, { code: 'PGRST204', message: "Could not find the 'player_id' column of 'vp_game_feedback' in the schema cache" }));
      return realFetch(url, opts);
    };
    BODY = { code: 'QWERTY', rating: 2, source: 'player', session_id: SID, format: 'trivia' };
    var k6 = await handleFeedback(reqT('/feedback', 'tok-abc'), ENV, json);
    fetch = realFetch;
    var r6 = DB.vp_game_feedback.filter(function (x) { return x.id === (k6.body && k6.body.id); })[0] || {};
    check('before migration 265: the rating is still kept (without the player) and its id still comes back', k6.body.ok && r6.rating === 2 && !('player_id' in r6), [k6.body, r6]);
    // review 16 Dec 2026, S1 and S2: the token counts only for THAT night's session, at THE venue the rating is for
    var VENUE2 = '33333333-3333-4333-8333-333333333333';
    var OLDS = 'aaaaaaaa-0000-4000-8000-0000000000a1', SID2 = 'aaaaaaaa-0000-4000-8000-0000000000a2', OTHS = 'aaaaaaaa-0000-4000-8000-0000000000a3', NOTS = 'aaaaaaaa-0000-4000-8000-0000000000a4';
    var keepSessions = DB.vp_sessions.slice();
    DB.vp_sessions = keepSessions.concat([
      { id: OLDS, venue_id: VENUE, join_code: 'OLDOLD', status: 'finished', created_at: '2026-08-19T08:00:00Z' },    // last month, same pub
      { id: SID2, venue_id: VENUE, join_code: 'EARLY1', status: 'finished', created_at: '2026-09-19T05:00:00Z' },    // tonight, same pub, an earlier session
      { id: OTHS, venue_id: VENUE2, join_code: 'OTHER1', status: 'running', created_at: '2026-09-19T08:30:00Z' },    // tonight, ANOTHER pub
      { id: NOTS, venue_id: VENUE, join_code: 'NOTIME', status: 'finished' }]);                                      // no created_at at all
    function rateAs(tokSession, body) {
      DB.vp_players = [{ id: PL, session_id: tokSession, display_name: 'Sammy', token_hash: ZERO, kicked: false }];
      BODY = body;
      return handleFeedback(reqT('/feedback', 'tok-abc'), ENV, json).then(function (k) {
        return { k: k, row: DB.vp_game_feedback.filter(function (x) { return x.id === (k.body && k.body.id); })[0] || {} };
      });
    }
    var s1a = await rateAs(OLDS, { code: 'QWERTY', rating: 2, source: 'player', session_id: OLDS, format: 'trivia' });
    check('S1: last month\'s token at the same pub, sent with its own old session_id: the rating is kept, with no player', s1a.k.body.ok && s1a.row.rating === 2 && !('player_id' in s1a.row), s1a.row);
    var s1b = await rateAs(OLDS, { code: CODE, rating: 2, source: 'player', format: 'trivia' });
    check('S1: last month\'s token at the same pub, no session known: the rating is kept at the venue, with no player', s1b.k.body.ok && s1b.row.venue_id === VENUE && !('player_id' in s1b.row), s1b.row);
    var s1c = await rateAs(SID2, { code: CODE, rating: 3, source: 'player', format: 'trivia' });
    check('tonight\'s token at this pub, no session known: the player is kept', s1c.row.player_id === PL && s1c.row.venue_id === VENUE, s1c.row);
    var s1d = await rateAs(NOTS, { code: CODE, rating: 3, source: 'player', format: 'trivia' });
    check('a token whose session has no opening time: never counted as tonight, no player', s1d.k.body.ok && s1d.row.rating === 3 && !('player_id' in s1d.row), s1d.row);
    var s1e = await rateAs(SID2, { code: 'QWERTY', rating: 3, source: 'player', session_id: SID, format: 'trivia' });
    check('tonight\'s token from another session at this pub, rating sent for this session: no player', s1e.k.body.ok && !('player_id' in s1e.row), s1e.row);
    var s2a = await rateAs(OTHS, { code: 'QWERTY', rating: 1, source: 'player', session_id: OTHS, format: 'trivia' });
    check('S2: a player\'s own session at pub B sent with pub A\'s code: the rating is kept, with no player', s2a.k.body.ok && s2a.row.venue_id === VENUE && s2a.row.rating === 1 && !('player_id' in s2a.row), s2a.row);
    DB.vp_sessions = keepSessions;
    DB.vp_players = [{ id: PL, session_id: SID, display_name: 'Sammy', token_hash: ZERO, kicked: false }];
    var gsrc = readFile('venueplay-backend/worker/venueplay-game.js');
    var tally = gsrc.slice(gsrc.indexOf('async function handleFeedbackTally'), gsrc.indexOf('async function handleFeedbackTally') + 1500);
    check('the venue-facing tally never names player_id', tally.length > 500 && tally.indexOf('player_id') < 0);

    print('\n8. UNCLAIMED PRIZES: THE HOST\'S CONSOLE ONLY, NEVER THE TV, ONLY WHAT THE HOST CAN CLEAR (Dean, 16 Nov 2026, Jobs row 458; ported and reviewed 14 Dec 2026)');
    var G1 = 'eeeeeeee-0000-4000-8000-000000000001', G2 = 'eeeeeeee-0000-4000-8000-000000000002', G3 = 'eeeeeeee-0000-4000-8000-000000000003',
        G4 = 'eeeeeeee-0000-4000-8000-000000000004', G5 = 'eeeeeeee-0000-4000-8000-000000000005', G6 = 'eeeeeeee-0000-4000-8000-000000000006',
        G7 = 'eeeeeeee-0000-4000-8000-000000000007';
    var ago = function (min) { return new Date(NOWMS - min * 60000).toISOString(); };
    DB.vp_sessions.filter(function (s) { return s.id === SID; })[0].status = 'running';
    DB.vp_games = [{ id: G1, session_id: SID, seq: 1, format: 'raffle', status: 'running' }, { id: G2, session_id: SID, seq: 2, format: 'musical', status: 'running' },
                   { id: G3, session_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', seq: 1, format: 'raffle', status: 'running' },
                   { id: G4, session_id: SID, seq: 3, format: 'raffle', status: 'running' },      // "no draw again": its rounds never resolve
                   { id: G5, session_id: SID, seq: 4, format: 'musical', status: 'finished' },    // another claim was confirmed: the game is over
                   { id: G6, session_id: SID, seq: 5, format: 'raffle', status: 'running' }, { id: G7, session_id: SID, seq: 6, format: 'raffle', status: 'running' }];
    DB.vp_raffle_games = [{ game_id: G1, allow_redraw: true }, { game_id: G3, allow_redraw: true }, { game_id: G4, allow_redraw: false }, { game_id: G6, allow_redraw: true }, { game_id: G7, allow_redraw: true }];
    DB.vp_raffle_results = [
      { game_id: G1, seq: 1, ticket_number: 77, prize_text: 'Bar voucher', outcome: 'claimed', drawn_at: ago(30) },
      { game_id: G1, seq: 2, ticket_number: 41, prize_text: 'Meat tray', outcome: 'drawn', drawn_at: ago(12) },
      { game_id: G6, seq: 1, ticket_number: 90, prize_text: 'Hamper', outcome: 'drawn', drawn_at: ago(2) },
      { game_id: G7, seq: 1, ticket_number: 66, prize_text: 'Handed over', outcome: 'claimed', drawn_at: ago(25) },
      { game_id: G4, seq: 1, ticket_number: 12, prize_text: 'No redraw tray', outcome: 'drawn', drawn_at: ago(40) },
      { game_id: G4, seq: 2, ticket_number: 13, prize_text: 'No redraw tray 2', outcome: 'drawn', drawn_at: ago(20) },
      { game_id: G3, seq: 1, ticket_number: 5, prize_text: 'Other night', outcome: 'drawn', drawn_at: ago(60) }];
    DB.vp_claims = [{ id: 'c1', game_id: G2, player_id: PL, status: 'pending', auto_verdict: 'valid', claimed_at: ago(9) }, { id: 'c2', game_id: G2, player_id: PL, status: 'confirmed', claimed_at: ago(30) },
                    { id: 'c3', game_id: G2, player_id: PL, status: 'pending', auto_verdict: 'valid', claimed_at: ago(1) }, { id: 'c4', game_id: G5, player_id: PL, status: 'pending', auto_verdict: 'valid', claimed_at: ago(25) },
                    { id: 'c5', game_id: G2, player_id: PL, status: 'pending', auto_verdict: 'invalid', claimed_at: ago(22) }];
    DB.__events = [];
    BODY = { session_id: SID };
    var u1 = await handleHostUnclaimed(reqT('/host/unclaimed', ''), ENV, json);
    var it = (u1.body && u1.body.items) || [];
    check('a "draw again" raffle prize drawn 12 minutes ago and not marked: listed with its ticket and prize', it.some(function (x) { return x.kind === 'raffle' && x.ticket === 41 && x.prize === 'Meat tray'; }), it);
    check('a musical claim waiting 9 minutes on a game still running: listed', it.some(function (x) { return x.kind === 'claim' && x.game_id === G2; }), it);
    check('a "no draw again" raffle (its rounds never resolve, no Claimed or No show buttons): never listed', !it.some(function (x) { return x.game_id === G4; }), it);
    check('a pending claim left on a finished musical game (nothing the host can press): never listed', !it.some(function (x) { return x.game_id === G5; }), it);
    check('not listed either: a prize marked claimed, one drawn 2 minutes ago, a claim a minute old, a confirmed claim, another night\'s', it.length === 2, it);
    check('a card told "not yet" 22 minutes ago is not a prize waiting: never listed (the host has nothing to tap)', it.filter(function (x) { return x.kind === 'claim'; }).length === 1 && it.every(function (x) { return x.at !== DB.vp_claims[4].claimed_at; }), it);
    check('it names no person and no player id, and sends nothing to the TV (no event)', !/Sammy|player|cccccccc/.test(JSON.stringify(u1.body)) && DB.__events.length === 0, [u1.body, DB.__events]);
    BODY = {};
    var u0 = await handleHostUnclaimed(reqT('/host/unclaimed', ''), ENV, json);
    check('no night named: the house words, "That did not go through. Reload the page and try again."', u0.status === 400 && u0.body.error === 'That did not go through. Reload the page and try again.', u0);
    DB.vp_sessions.filter(function (s) { return s.id === SID; })[0].status = 'finished';
    BODY = { session_id: SID };
    var uE = await handleHostUnclaimed(reqT('/host/unclaimed', ''), ENV, json);
    DB.vp_sessions.filter(function (s) { return s.id === SID; })[0].status = 'running';
    check('the night has ended: { ended: true } and nothing listed, so the console stops asking', uE.body.ok && uE.body.ended === true && uE.body.items.length === 0, uE.body);
    var hjOld = verifyHostJwt;
    verifyHostJwt = async function () { throw Object.assign(new Error('Missing bearer token'), { status: 401 }); };
    var u2 = null, u2e = null;
    try { u2 = await handleHostUnclaimed(reqT('/host/unclaimed', ''), ENV, json); } catch (e) { u2e = e; }
    verifyHostJwt = hjOld;
    check('no host sign-in: refused before anything is read', !u2 && u2e && u2e.status === 401, u2 || String(u2e));
    var rsOld = requireStaff;
    requireStaff = async function () { throw Object.assign(new Error('Not authorised: you are not staff at this venue'), { status: 403 }); };
    var u3 = null, u3e = null;
    try { u3 = await handleHostUnclaimed(reqT('/host/unclaimed', ''), ENV, json); } catch (e) { u3e = e; }
    requireStaff = rsOld;
    check('a host who is not staff at that venue: refused', !u3 && u3e && u3e.status === 403, u3 || String(u3e));
    check('the route is POST /host/unclaimed behind verifyHostJwt and requireStaff', /path === '\/host\/unclaimed'\)\s+return await handleHostUnclaimed/.test(gsrc)
      && /async function handleHostUnclaimed[\s\S]{0,200}verifyHostJwt\(request, env\)[\s\S]{0,400}requireStaff\(env, authUserId, session\.venue_id\)/.test(gsrc));
    var TIMERS = [];
    var UW = { setInterval: function (f) { TIMERS.push(f); return TIMERS.length; }, clearInterval: function () {} };
    (new Function('window', 'setInterval', 'clearInterval', readFile('venueplay/app/vp-unclaimed.js')))(UW, UW.setInterval, UW.clearInterval);
    var words = UW.VPUnclaimed.words;
    var w1 = words([{ kind: 'raffle', ticket: 41, prize: 'Meat tray' }]);
    check('one raffle prize, in the raffle console\'s own button words: "1 raffle prize is still waiting to be handed over: ticket 41 (Meat tray). Tap We have a winner or Not here, draw again. Only you can see this."',
      w1 === '1 raffle prize is still waiting to be handed over: ticket 41 (Meat tray). Tap We have a winner or Not here, draw again. Only you can see this.', w1);
    var w2 = words([{ kind: 'claim', format: 'musical' }]);
    check('one musical claim, in the musical console\'s own button words: "1 musical bingo claim is still waiting to be checked. Tap Confirm winner or Not a winner, play on. Only you can see this."',
      w2 === '1 musical bingo claim is still waiting to be checked. Tap Confirm winner or Not a winner, play on. Only you can see this.', w2);
    check('and those button words are really on the consoles', readFile('venueplay/app/raffle/host.html').indexOf('>We have a winner</button>') > 0 && readFile('venueplay/app/raffle/host.html').indexOf('>Not here, draw again</button>') > 0
      && readFile('venueplay/app/musical/host.html').indexOf("'Confirm winner'") > 0 && readFile('venueplay/app/musical/host.html').indexOf("'Not a winner, play on'") > 0);
    check('nothing waiting: no words at all', words([]) === '' && words(null) === '');
    check('no dash in any line it can say', !/[–—]/.test(words(it) + w1 + w2), words(it));
    var pel = new El('div'); pel.style = { display: 'none' };
    UW.VPUnclaimed.paint(pel, it);
    check('paint puts the words on the console as text and shows the line', /1 raffle prize is still waiting/.test(pel.textContent) && /1 musical bingo claim/.test(pel.textContent) && pel.style.display === '' && pel._html == null, pel.textContent);
    UW.VPUnclaimed.paint(pel, []);
    check('and hides it again once nothing is waiting', pel.style.display === 'none' && pel.textContent === '');
    // the poll: only while the console is on screen, and not again about a night that has ended
    var UASKS = [], ANSWER = { ok: true, items: [] }, SESS = 's-one', VIS = { visibilityState: 'hidden', listeners: {}, addEventListener: function (t, f) { this.listeners[t] = f; } };
    var pe = new El('div'); pe.style = {};
    var poll = UW.VPUnclaimed.start({ post: function (p, b) { UASKS.push(b.session_id); return Promise.resolve(ANSWER); }, session: function () { return SESS; }, el: pe, doc: VIS });
    await settle();
    check('a console in a background tab asks nothing', UASKS.length === 0, UASKS);
    VIS.visibilityState = 'visible'; VIS.listeners.visibilitychange(); await settle();
    check('back on screen: it asks at once', UASKS.length === 1, UASKS);
    ANSWER = { ok: true, ended: true, items: [] }; TIMERS[TIMERS.length - 1](); await settle();
    UASKS.length = 0; TIMERS[TIMERS.length - 1](); TIMERS[TIMERS.length - 1](); await settle();
    check('once the Worker says the night has ended, that night is not asked about again', UASKS.length === 0, UASKS);
    SESS = 's-two'; ANSWER = { ok: true, items: [] }; TIMERS[TIMERS.length - 1](); await settle();
    check('a new night on the same console is asked about again', UASKS.length === 1 && UASKS[0] === 's-two', UASKS);
    ['venueplay/app/raffle/host.html', 'venueplay/app/musical/host.html'].forEach(function (p) {
      var h = readFile(p);
      check(p + ' loads vp-unclaimed.js and starts it with its own host sign-in (apiPost) and the night', h.indexOf('<script src="/app/vp-unclaimed.js"></script>') >= 0
        && h.indexOf('try{ if(window.VPUnclaimed) VPUnclaimed.start({ post:apiPost, session:function(){ return G.sessionId; }, el:document.getElementById("vpUnclaimed") }); }catch(e){}') >= 0 && h.indexOf('id="vpUnclaimed"') >= 0, p);
    });
    var th = readFile('venueplay/app/trivia/host.html');
    check('the trivia console (no prizes to hand over) does not load it, so it costs nothing there', th.length > 1000 && th.indexOf('vp-unclaimed') < 0 && th.indexOf('VPUnclaimed') < 0);
    ['venueplay/tv.html', 'venueplay/app/trivia/screen.html', 'venueplay/app/musical/screen.html', 'venueplay/app/raffle/screen.html'].forEach(function (p) {
      var h = readFile(p);
      check(p + ' (a TV) never loads the unclaimed line', h.length > 1000 && h.indexOf('vp-unclaimed') < 0 && h.indexOf('VPUnclaimed') < 0, p);
    });
  } catch (e) { check('the scenes ran without throwing', false, String(e && e.stack || e)); }
  print('');
  print(bad ? (bad + ' FAILED, ' + ran + ' run') : ('ALL ' + ran + ' CHECKS PASSED'));
})();
if (typeof drainMicrotasks === 'function') drainMicrotasks();
