/* R13 WORDS CHECK (main, Wed 23 Dec 2026, INBOX 1331; builds/r13-customer-words-23dec.md). Small word fixes before R13:
   (a) two games running: "ends them. Finish THEM with End game first, or end THEM": the one Worker sentence
       (gameOnWords, venueplay-game.js) and the console buttons ("End them and start trivia") on trivia, musical bingo
       and the raffle console;
   (b) a game name is capitalised only at the start of the sentence ("Trivia and the raffle are still on");
   (c) the privacy page carries Dean's t15 line word for word, in place of "Entry details ... are deleted on request",
       with a dated changes line in section 13;
   (d) the purchase raffle page has ONE download (Download raffle records): the old "Download the draw record /
       Keep it for 7 years" button is gone;
   (e) the raffle record CSV has plain headings, the redraw time in the venue's own time, the ids last;
   (f) "Pick a start and end date." in place of "Dates must look like 2027-03-31.";
   (g) no "(Dean, ...)" in a Worker string (HQ tickets, HQ result lines, staff emails).
   Run from the repo root: python3 tools/jsc_sandbox.py tools/test-r13-words-23dec.js */
load('tools/rig-game-worker.js');
var finished = false;

/* every string literal in a JS source (comments skipped), with its line: a small tokenizer, good enough for the Workers */
function jsStrings(src) {
  var out = [], i = 0, n = src.length, prev = '';
  while (i < n) {
    var c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { var e1 = src.indexOf('\n', i); i = e1 < 0 ? n : e1; continue; }
    if (c === '/' && d === '*') { var e2 = src.indexOf('*/', i + 2); i = e2 < 0 ? n : e2 + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      var j = i + 1, buf = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { buf += src.substr(j, 2); j += 2; continue; }
        if (c !== '`' && src[j] === '\n') break;
        buf += src[j]; j++;
      }
      out.push({ line: src.slice(0, i).split('\n').length, text: buf }); i = j + 1; prev = c; continue;
    }
    if (c === '/' && prev && '(,=:[!&|?{};+'.indexOf(prev) >= 0) {   // a regex literal
      var k = i + 1, cls = false;
      while (k < n && src[k] !== '\n') {
        if (src[k] === '\\') { k += 2; continue; }
        if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false; else if (src[k] === '/' && !cls) break;
        k++;
      }
      i = k + 1; prev = 'r'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}
function liftFrom(text, name) {
  var m = new RegExp('function ' + name + '\\s*\\(').exec(text); if (!m) throw new Error('no ' + name);
  var i = text.indexOf('{', m.index), dep = 0, j, q = null;
  for (j = i; j < text.length; j++) { var c = text[j], n = text[j + 1];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '/') { j = text.indexOf('\n', j); continue; }
    if (c === '/' && n === '*') { j = text.indexOf('*/', j + 2) + 1; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') dep++; else if (c === '}') { dep--; if (!dep) break; } }
  return text.slice(m.index, j + 1);
}

(async function () {
  print('(a) and (b): THE WORKER\'S QUESTION');
  var w2 = gameOnWords(['trivia', 'musical']);
  show('two games, raffle: "ends them. Finish them ... or end them", and "musical bingo" lowercase mid-sentence',
    w2 === 'Trivia and musical bingo are still on. Starting the raffle now ends them. Finish them with End game first, or end them and start the raffle.', w2);
  var w3 = gameOnWords(['bingo', 'raffle'], 'musical bingo');
  show('two games, musical bingo starting: "Bingo and the raffle are still on" (lowercase the), plural all through',
    w3 === 'Bingo and the raffle are still on. Starting musical bingo now ends them. Finish them with End game first, or end them and start musical bingo.', w3);
  var w4 = gameOnWords(['raffle'], 'trivia');
  show('one game, the raffle first: "The raffle is still on" keeps its capital at the start, "it" stays',
    w4 === 'The raffle is still on. Starting trivia now ends it. Finish it with End game first, or end it and start trivia.', w4);
  var w1 = gameOnWords(['trivia']);
  show('one game: the raffle question is word for word as before (control)',
    w1 === 'Trivia is still on. Starting the raffle now ends it. Finish it with End game first, or end it and start the raffle.', w1);
  var caps = [];
  [['trivia', 'musical'], ['musical', 'raffle'], ['raffle', 'bingo'], ['trivia', 'raffle'], ['bingo', 'trivia', 'musical']].forEach(function (r) {
    var s = gameOnWords(r, 'trivia').split('. ')[0];
    if (/ [A-Z]/.test(s)) caps.push(s);
  });
  show('no game name is capitalised mid-sentence, whatever the order', caps.length === 0, caps.join(' | '));
  show('no em or en dash in the question', !/[—–]/.test(w2 + w3 + w4), '');

  print('(a) review SHOULD 1 and 2: THREE OR MORE GAMES READ AS A LIST, IN ONE FIXED ORDER');
  var w5 = gameOnWords(['trivia', 'musical', 'bingo']);
  show('three games: "Trivia, musical bingo and bingo are still on", plural all through',
    w5 === 'Trivia, musical bingo and bingo are still on. Starting the raffle now ends them. Finish them with End game first, or end them and start the raffle.', w5);
  var w6 = gameOnWords(['trivia', 'musical', 'bingo', 'jag'], 'the raffle');
  show('four on (one of them not named): "Trivia, musical bingo, bingo and a game are still on"',
    w6.indexOf('Trivia, musical bingo, bingo and a game are still on. Starting the raffle now ends them. Finish them') === 0, w6);
  var keepDB = DB;
  async function rootsFor(rows, starting) {
    DB = { vp_games: rows.map(function (f, i) { return { id: 'g' + i, session_id: 'S1', format: f, status: 'running' }; }) };
    try { return await otherGamesRunning(ENV, 'S1', starting); } finally { DB = keepDB; }
  }
  var o1 = await rootsFor(['bingo90', 'trivia'], 'raffle'), o2 = await rootsFor(['trivia', 'bingo90'], 'raffle');
  show('the same two games read the same whatever order the database returns them: trivia, then bingo',
    JSON.stringify(o1) === '["trivia","bingo"]' && JSON.stringify(o2) === '["trivia","bingo"]', JSON.stringify([o1, o2]));
  var o3 = await rootsFor(['raffle', 'bingo90', 'musical_bingo', 'trivia'], 'jag'), o4 = await rootsFor(['trivia', 'musical_bingo', 'bingo90', 'raffle'], 'jag');
  show('four games come out in the venueplay game order (trivia, musical bingo, bingo, the raffle) from either row order',
    JSON.stringify(o3) === '["trivia","musical","bingo","raffle"]' && JSON.stringify(o4) === JSON.stringify(o3), JSON.stringify([o3, o4]));
  var o5 = await rootsFor(['raffle', 'musical_bingo'], 'trivia');
  show('...and the question built from them: "Musical bingo and the raffle are still on"', gameOnWords(o5, 'trivia').indexOf('Musical bingo and the raffle are still on.') === 0, gameOnWords(o5, 'trivia'));

  print('(a): THE CONSOLE BUTTONS SAY "them" WITH TWO GAMES');
  var pages = [['trivia', 'venueplay/app/trivia/host.html', 'trivia', 'Trivia has not started.'],
               ['musical bingo', 'venueplay/app/musical/host.html', 'musical bingo', 'Musical bingo has not started.'],
               ['the raffle', 'venueplay/app/raffle/host.html', 'the raffle', 'The raffle has not started.']];
  for (var p = 0; p < pages.length; p++) {
    var label = pages[p][0], text = readFile(pages[p][1]), start = pages[p][2], notYet = pages[p][3];
    show(label + ' console: the error carries the Worker\'s running list (e.running)',
      /e\.code=\((data|d)&&(data|d)\.code\)\|\|""; e\.running=\((data|d)&&(data|d)\.running\)\|\|\[\];/.test(text), '');
    var src = liftFrom(text, 'gameOnAsk');
    var asked, answer, sent;
    var vpAsk = function (m, o) { asked.push([m, o]); return Promise.resolve(answer); };
    var mkApi = function (running) {
      return function (path, b) {
        sent.push(b);
        if (b.end_game) return Promise.resolve({ ok: true });
        var e = new Error(gameOnWords(running, start)); e.status = 409; e.code = 'game_on'; e.running = running;
        return Promise.reject(e);
      };
    };
    var apiPost;
    var gameOnAsk = eval('(' + src + ')');
    var cases = [[['trivia', 'bingo'], 'them'], [['trivia', 'musical', 'bingo'], 'them'], [['bingo'], 'it']];
    if (label === 'trivia') cases = [[['musical', 'bingo'], 'them'], [['musical', 'bingo', 'raffle'], 'them'], [['bingo'], 'it']];
    for (var c = 0; c < cases.length; c++) {
      asked = []; sent = []; answer = true; apiPost = mkApi(cases[c][0]);
      gameOnAsk = eval('(' + src + ')');
      await gameOnAsk('/host/game', { session_id: 'S' });
      var yes = asked.length ? asked[0][1].yes : '';
      show(label + ' console, ' + cases[c][0].length + ' game(s) on: the button reads "End ' + cases[c][1] + ' and start ' + start + '"',
        yes === 'End ' + cases[c][1] + ' and start ' + start, yes);
      asked = []; sent = []; answer = false; apiPost = mkApi(cases[c][0]);
      gameOnAsk = eval('(' + src + ')');
      var err = null;
      try { await gameOnAsk('/host/game', { session_id: 'S' }); } catch (e) { err = e; }
      var want = cases[c][1] === 'them' ? notYet + ' Finish the other games with End game, then ' + (label === 'the raffle' ? 'draw.' : 'start.')
                                         : notYet + ' Finish the other game with its End game, then ' + (label === 'the raffle' ? 'draw.' : 'start.');
      show(label + ' console, ' + cases[c][0].length + ' game(s) on, Not now: "' + want + '"', !!err && err.message === want && sent.length === 1, err && err.message);
    }
  }

  print('(c): THE PRIVACY PAGE');
  var PRIV = readFile('venueplay/privacy.html');
  var LINE = "We keep raffle winners' details for as long as the law requires, and we do not delete them on request before then.";
  var pa = PRIV.indexOf('<p><strong>Purchase raffles.</strong>'), pz = PRIV.indexOf('</p>', pa);
  var para = pa > 0 ? PRIV.slice(pa, pz) : '';
  show('Dean\'s t15 line is in the purchase raffles paragraph, word for word, once on the page', para.indexOf(LINE) > 0 && PRIV.split(LINE).length === 2, para.slice(0, 80));
  show('the old "Entry details are kept for the venue\'s records and are deleted on request." is gone',
    PRIV.indexOf("Entry details are kept for the venue's records and are deleted on request.") < 0, '');
  show('...and the other entry details are still deleted on request (both are true)', para.indexOf('Other entry details are deleted on request.') > 0
    && para.indexOf('Other entry details are deleted on request.') > para.indexOf(LINE), '');
  var s13 = PRIV.indexOf('<h2>13. Changes to this policy</h2>'), s14 = PRIV.indexOf('<h2>14. Contact us</h2>');
  var sec13 = s13 > 0 && s14 > s13 ? PRIV.slice(s13, s14) : '';
  show('section 13 carries a dated changes line naming the raffle winners change',
    /<p><strong>Changes on \d{1,2} December 2026\.<\/strong> [^<]*raffle winners[^<]*<\/p>/.test(sec13), sec13.slice(0, 300));
  show('no em or en dash and no capital V in the new words', !/[—–]/.test(para + sec13) && (para + sec13).indexOf('Venueplay') < 0, '');

  print('(d): THE PURCHASE RAFFLE PAGE HAS ONE DOWNLOAD');
  var PR = readFile('venueplay/app/purchase-raffle/index.html');
  show('the old button and its words are gone', PR.indexOf('downloadRecordBtn') < 0 && PR.indexOf('Download the draw record') < 0 && PR.indexOf('Keep it for 7 years') < 0 && PR.indexOf('downloadRecordMsg') < 0, '');
  show('the new download stays: its button, dates, message, helper script and click handler',
    PR.indexOf('id="recordRangeBtn">Download raffle records</button>') > 0 && PR.indexOf('id="recFrom"') > 0 && PR.indexOf('id="recTo"') > 0 && PR.indexOf('id="recordRangeMsg"') > 0
    && PR.indexOf('<script src="/app/vp-drawrecord.js"></script>') > 0 && PR.indexOf('$("recordRangeBtn").addEventListener("click"') > 0, '');

  print('(e): THE RAFFLE RECORD HEADINGS');
  var venue = { id: VENUE, name: 'Deepwater Hotel', slug: 'deepwater-hotel', timezone: 'Australia/Sydney' };
  var csv = praffleRecordCsv(venue, [{ id: 'r1', name: 'Summer Raffle', promoter: 'Club' }],
    [{ id: 'd1', raffle_id: 'r1', prize_text: 'Meat tray', entrant_id: 'e1', winner_name: 'Bob S', phone_last3: '678', winner_entries: 1, entries_total: 20, entrants_total: 9,
       pick_index: 2, outcome: 'redrawn', redraw_reason: 'not in the room', redrawn_at: '2027-03-01T10:00:00Z', drawn_at: '2027-02-27T09:30:00Z', drawn_by_name: 'Tom', round: 'grand' }],
    [{ id: 'e1', first_name: 'Bob', last_name: 'Smith', phone: '+61412345678', email: 'bob@example.com' }], true);
  var CL = csv.split('\r\n');
  var WANT = "Raffle,Organiser,Draw,Draw date (venue time),Draw time (venue time),Prize,Entry picked,Entries in the draw,People in the draw,Winner's entries,Winner's name,Winner's mobile,Winner's email,Drawn or redrawn,Why redrawn,Redrawn at (venue time),Drawn by,Draw ID (for venueplay support),Raffle ID (for venueplay support)";
  show('the heading row is plain words, the two ids last', CL[1] === WANT, CL[1]);
  show('no underscore heading is left', !/_/.test(CL[1]), CL[1]);
  show('the redraw time is the venue\'s own (10:00 UTC on 1 March is 21:00 in Sydney), never the raw UTC stamp',
    CL[2].indexOf(',2027-03-01 21:00,') > 0 && CL[2].indexOf('T10:00') < 0, CL[2]);
  show('the row still ends with the draw id and the raffle id', /,d1,r1$/.test(CL[2]), CL[2]);
  var csv2 = praffleRecordCsv(venue, [], [{ id: 'd2', raffle_id: 'r1', prize_text: 'Wine', winner_entries: 1, entries_total: 2, entrants_total: 2, pick_index: 0, outcome: 'drawn', drawn_at: '2027-02-27T09:30:00Z', round: 'grand' }], [], false);
  show('a draw never redrawn leaves the redraw time empty', /,drawn,,,/.test(csv2.split('\r\n')[2]), csv2.split('\r\n')[2]);

  print('(f): THE DATE REFUSAL');
  var GAME = readFile('venueplay-backend/worker/venueplay-game.js');
  show('"Pick a start and end date." and never "Dates must look like 2027-03-31."',
    GAME.indexOf("return json({ error: 'Pick a start and end date.' }, 400);") > 0 && GAME.indexOf('Dates must look like') < 0, '');

  print('(g): NO "(Dean, ...)" IN WORDS STAFF OR CUSTOMERS SEE');
  var files = ['venueplay-backend/worker/venueplay-api-FULL.js', 'venueplay-backend/worker/venueplay-game.js', 'venueplay-backend/worker/venueplay-room.js',
               'venueplay-backend/worker/venueplay-sms' + '-hook.js', 'venueplay-backend/worker/vp-draw.js', 'venueplay-backend/worker/vp-outbox-guard.js'];
  var hits = [];
  files.forEach(function (f) { jsStrings(readFile(f)).forEach(function (s) { if (/\(Dean\b/.test(s.text)) hits.push(f.split('/').pop() + ':' + s.line); }); });
  show('no Worker string carries "(Dean"', hits.length === 0, hits.join(' '));
  var API = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  show('the HQ take-over line still says the host and the pub are both owners', API.indexOf("'The host and the pub are both owners: the host\\'s login stays on the pub and can still run the console there.") > 0, '');
  show('the scanner finds a planted one (control)', jsStrings("var a = 'x (Dean, 1 Jan) y'; // (Dean, comment)\n/* (Dean, c) */").filter(function (s) { return /\(Dean/.test(s.text); }).length === 1, '');
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + (e && e.stack)); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('r13 words: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
