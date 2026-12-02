/* THE WEEKLY PRIZE DRAW ON THE PURCHASE RAFFLE CONSOLE, RUN, NOT READ (2 Dec 2026, no browser).

   Two page bugs the Chrome suite (purchase-raffle-weekly-in-chrome.test.py) found on queue/purchase-raffle-weekly-chrome-2dec:
   BUG 2: renderDraw counted a WEEKLY winner (round "w:YYYY-MM-DD", prize_index 0) as grand prize 1 won, so after any weekly
          draw the grand button read "All prizes drawn" and stayed disabled. Only a grand row (no round, or "grand", the
          game Worker's praffleIsGrand) is a grand prize won.
   BUG 1: openTv answered a TV's hello with tvDrawing(), which drops the round, so the first weekly or grand spin of the
          night was labelled "Purchase raffle". The hello now goes through tvDrawingRound(), which falls back to
          tvDrawing() for a one-draw raffle (unchanged).

   CLAUSE 9 (Dean, INBOX 1040): while any weekly draw is owed (status "due" from the game Worker) the grand button is shut and
   reads "Draw the weekly prizes first", the warning lists the owed weeks, each owed week has its own "Draw week of <date>"
   button, and a week with no entries ("none") has no draw and no button.

   The REAL renderDraw, tvDrawingRound, tvDrawing, tvWinner and openTv are cut out of
   venueplay/app/purchase-raffle/index.html and run on a fake DOM and a fake TV channel.
   Run from the repo root:  jsc tools/test-purchase-raffle-weekly-page.js */
var PAGE = 'venueplay/app/purchase-raffle/index.html';
var SRC = readFile(PAGE);
var ran = 0, bad = 0;
function check(label, ok, detail) {
  ran++;
  if (ok) print('  ok ' + label);
  else { bad++; print('  FAIL ' + label + (detail ? ' :: ' + detail : '')); }
}
function fnSrc(name) {
  var at = SRC.search(new RegExp('\\n\\s*function ' + name + '\\(')); if (at < 0) return '';
  var i = SRC.indexOf('{', at), dd = 0;
  for (var j = i; j < SRC.length; j++) { if (SRC[j] === '{') dd++; else if (SRC[j] === '}') { dd--; if (!dd) return SRC.slice(at, j + 1); } }
  return '';
}
var NAMES = ['renderDraw', 'tvDrawingRound', 'tvDrawing', 'tvWinner', 'openTv'];
var CUT = NAMES.map(fnSrc);
check('the page still has renderDraw, tvDrawingRound, tvDrawing, tvWinner and openTv to run', CUT.every(function (s) { return s.length > 20; }),
      NAMES.filter(function (n, i) { return CUT[i].length <= 20; }).join(','));

function el(id) {
  return { id: id, textContent: '', innerHTML: '', disabled: false, style: {}, kids: [], hidden: false,
           classList: { set: {}, add: function (c) { this.set[c] = 1; }, remove: function (c) { delete this.set[c]; },
                        toggle: function (c, on) { if (on) this.set[c] = 1; else delete this.set[c]; }, contains: function (c) { return !!this.set[c]; } },
           appendChild: function (k) { this.kids.push(k); } };
}
function page() {
  var els = {}, sent = [], handlers = [], P = {};
  var doc = { createElement: function () { return el('new'); } };
  var win = {
    VP: { venueCode: function (s) { return 'code-' + s; } },
    VPChannel: { keep: function () {
      return { on: function (ev, filt, cb) { handlers.push(cb); }, subscribe: function () {}, send: function () {} };
    } }
  };
  var body =
    'var SUPPORT_HOURS_LINE = "Need a hand?";\n' +
    'var G = { canManage:true, busy:false, multi:false, venue:null, slug:"test-alpha", raffle:null, totals:{entries:5, entrants:5}, draws:[], weekly:[] };\n' +
    'function $(id){ if(!els[id]) els[id]=mk(id); return els[id]; }\n' +
    'function show(id,on){ $(id).classList.toggle("hidden", !on); }\n' +
    'function n(v){ return String(v|0); }\n' +
    'function when(iso){ return String(iso); }\n' +
    'function esc(s){ return String(s==null?"":s); }\n' +
    'function venueWord(){ return ""; }\n' +
    'function wallSend(o){ sent.push(JSON.parse(JSON.stringify(o))); }\n' +
    'var ch=null, subscribed=false, queue=[], client={}, VP=window.VP, VPChannel=window.VPChannel;\n' +
    CUT.join('\n') + '\n' +
    'P.G=G; P.renderDraw=renderDraw; P.openTv=openTv; P.tvDrawing=tvDrawing;\n';
  new Function('document', 'window', 'els', 'mk', 'sent', 'P', body)(doc, win, els, el, sent, P);
  P.els = els; P.sent = sent;
  P.tv = function (m) { handlers.forEach(function (h) { h({ payload: m }); }); };
  return P;
}
var PAST = '2020-01-01T09:00:00.000Z';
function weekly(prizes) { return { id: 'r1', name: 'Summer Purchase Raffle', shape: 'weekly_grand', closes_at: PAST, draw_at: PAST, draw_place: 'the bar', prizes: prizes }; }
function single(prizes) { return { id: 'r1', name: 'Summer Purchase Raffle', closes_at: PAST, draw_at: PAST, draw_place: 'the bar', prizes: prizes }; }
var DID = 0;
function draw(outcome, round, idx) { var d = { id: 'd' + (++DID), outcome: outcome, prize_index: idx | 0, winner_name: 'Ann B', phone_last3: '123', prize: 'x', drawn_at: PAST }; if (round !== undefined) d.round = round; return d; }
function btn(raffle, draws, weeks) {
  var P = page(); P.G.raffle = raffle; P.G.draws = draws; P.G.weekly = weeks || []; P.renderDraw();
  var b = P.els.drawBtn, w = P.els.drawWarn;
  return { text: b.textContent, disabled: b.disabled, warn: w.classList.contains('hidden') ? '' : w.textContent,
           list: (P.els.weekList ? P.els.weekList.kids : []).map(function (k) { return k.innerHTML; }) };
}

print('BUG 2: a weekly winner is not a grand prize won');
var r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'w:2026-12-07', 0), draw('drawn', 'w:2026-12-14', 0)]);
check('after two weekly draws, the one grand prize is still to draw: "Draw the grand prize", button open, no "Every prize" warning',
      r.text === 'Draw the grand prize' && r.disabled === false && r.warn === '', JSON.stringify(r));
r = btn(weekly([{ title: 'A car' }, { title: 'A TV' }]), [draw('drawn', 'w:2026-12-07', 0)]);
check('two grand prizes and a weekly draw made: the button is grand prize 1, not 2', r.text === 'Draw grand prize 1: A car' && !r.disabled, JSON.stringify(r));
r = btn(weekly([{ title: 'A car' }, { title: 'A TV' }]), [draw('drawn', 'w:2026-12-07', 0), draw('drawn', 'grand', 0), draw('drawn', 'w:2026-12-14', 0)]);
check('grand prize 1 drawn (round "grand"), weekly draws either side: the button moves to grand prize 2', r.text === 'Draw grand prize 2: A TV' && !r.disabled, JSON.stringify(r));
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'w:2026-12-07', 0), draw('drawn', 'grand', 0)]);
check('the grand prize drawn: "All prizes drawn", disabled, "Every prize has been drawn."',
      r.text === 'All prizes drawn' && r.disabled === true && r.warn === 'Every prize has been drawn.', JSON.stringify(r));
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'w:2026-12-07', 0), draw('drawn', null, 0)]);
check('a grand row with no round (the Worker\'s praffleIsGrand) still counts as the grand prize won', r.text === 'All prizes drawn' && r.disabled === true, JSON.stringify(r));
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('redrawn', 'grand', 0), draw('drawn', 'w:2026-12-07', 0)]);
check('a redrawn grand prize is open again even with a weekly winner on the list', r.text === 'Draw the grand prize' && !r.disabled, JSON.stringify(r));

print('a one-draw raffle (no round) is unchanged');
r = btn(single([{ title: 'A trip to Fiji' }]), []);
check('nothing drawn: "Draw the winner", open', r.text === 'Draw the winner' && !r.disabled && r.warn === '', JSON.stringify(r));
r = btn(single([{ title: 'A trip to Fiji' }]), [draw('drawn', undefined, 0)]);
check('its prize drawn: "All prizes drawn", disabled, "Every prize has been drawn."',
      r.text === 'All prizes drawn' && r.disabled === true && r.warn === 'Every prize has been drawn.', JSON.stringify(r));
r = btn(single([{ title: 'A car' }, { title: 'A TV' }]), [draw('drawn', undefined, 0)]);
check('two prizes, prize 1 drawn: "Draw prize 2: A TV"', r.text === 'Draw prize 2: A TV' && !r.disabled, JSON.stringify(r));
r = btn(single([{ title: 'A trip to Fiji' }]), [draw('redrawn', undefined, 0)]);
check('a redrawn prize is open again', r.text === 'Draw the winner' && !r.disabled, JSON.stringify(r));

print('every weekly prize is drawn before the grand prize (Dean, INBOX 1040, clause 9)');
function wk(week, status, winner) { return { week: week, at: week + 'T08:30:00.000Z', status: status, winner: winner || null }; }
var OWED2 = [wk('2026-12-04', 'drawn', 'Ann B'), wk('2026-12-11', 'due'), wk('2026-12-18', 'due'), wk('2026-12-25', 'none')];
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'w:2026-12-04', 0)], OWED2);
check('two weeks owed, entries closed: the grand button reads "Draw the weekly prizes first" and is shut',
      r.text === 'Draw the weekly prizes first' && r.disabled === true, JSON.stringify(r));
check('the warning lists the owed weeks (and only those), in plain words',
      r.warn === 'Draw the weekly prizes first. Still to be drawn: the week of 2026-12-11T08:30:00.000Z; the week of 2026-12-18T08:30:00.000Z. The grand prize can be drawn once every weekly prize has been drawn.', r.warn);
check('each owed week has its own one-tap "Draw week of <date>" button',
      /data-week="2026-12-11">Draw week of 2026-12-11T08:30:00.000Z<\/button>/.test(r.list[1] || '') && /data-week="2026-12-18">Draw week of 2026-12-18T08:30:00.000Z<\/button>/.test(r.list[2] || ''), JSON.stringify(r.list));
check('a week with no entries says so and has no button; a drawn week has no button',
      /No entries before this draw, so there is no draw this week/.test(r.list[3] || '') && !/data-week/.test(r.list[3] || '') && !/data-week/.test(r.list[0] || '') && /Won by Ann B/.test(r.list[0] || ''), JSON.stringify(r.list));
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'w:2026-12-04', 0)], [wk('2026-12-04', 'drawn', 'Ann B'), wk('2026-12-11', 'none')]);
check('nothing owed (a week with no entries is not owed): "Draw the grand prize", open, no warning',
      r.text === 'Draw the grand prize' && r.disabled === false && r.warn === '', JSON.stringify(r));
var openR = weekly([{ title: 'A trip to Fiji' }]); openR.closes_at = '2999-01-01T00:00:00.000Z';
r = btn(openR, [], [wk('2026-12-04', 'due')]);
check('entries still open with a week due: the button keeps its name and the "still open" warning (weekly draws go on as normal)',
      r.text === 'Draw the grand prize' && r.disabled === true && /^Entries are still open until/.test(r.warn) && /Draw week of/.test(r.list[0] || ''), JSON.stringify(r));
r = btn(weekly([{ title: 'A trip to Fiji' }]), [draw('drawn', 'grand', 0), draw('redrawn', 'w:2026-12-11', 0)], [wk('2026-12-11', 'due')]);
check('grand drawn, a weekly winner redrawn after it: "All prizes drawn", and the week can still be drawn again',
      r.text === 'All prizes drawn' && r.disabled === true && /data-week="2026-12-11"/.test(r.list[0] || ''), JSON.stringify(r));
check('the grand confirm no longer says weekly draws "cannot be made" once the grand is drawn', !/cannot be made/.test(SRC) && !/not been made yet/.test(SRC));

print('BUG 1: a TV that says hello mid-spin is told which draw it is');
function hello(tvRound, msg) {
  var P = page(); P.G.raffle = weekly([{ title: 'A trip to Fiji' }]); P.openTv(); P.G.tvRound = tvRound;
  P.tv(msg || { t: 'tv_here', hello: true });
  return P.sent;
}
var s = hello({ phase: 'drawing', entriesTotal: 5, round: 'weekly' });
check('a weekly spin: the hello answer is one drawing message with round "weekly" (the TV reads "Weekly draw")',
      s.length === 1 && s[0].t === 'drawing' && s[0].round === 'weekly' && s[0].kind === 'entries' && s[0].entriesTotal === 5, JSON.stringify(s));
s = hello({ phase: 'drawing', entriesTotal: 5, round: 'grand' });
check('a grand spin: the hello answer carries round "grand" (the TV reads "Grand prize")', s.length === 1 && s[0].t === 'drawing' && s[0].round === 'grand', JSON.stringify(s));
s = hello({ phase: 'drawing', entriesTotal: 5, round: '' });
var plain = page(); plain.G.raffle = weekly([{ title: 'A trip to Fiji' }]); plain.G.tvRound = { phase: 'drawing', entriesTotal: 5, round: '' }; plain.tvDrawing();
check('a one-draw spin: the hello answer is exactly tvDrawing\'s message, with no round', s.length === 1 && !('round' in s[0]) && JSON.stringify(s[0]) === JSON.stringify(plain.sent[0]), JSON.stringify(s) + ' vs ' + JSON.stringify(plain.sent));
s = hello({ phase: 'winner', prizeNo: 1, entriesTotal: 5, round: 'weekly', draw: { winner_name: 'Ann B', phone_last3: '123', winner_entries: 2, prize: 'Dinner for two' } });
check('after the spin: the hello answer is the winner, round "weekly"', s.length === 1 && s[0].t === 'winner' && s[0].round === 'weekly' && s[0].name === 'Ann B', JSON.stringify(s));
s = hello(null);
check('no draw under way: a hello gets no draw message', s.length === 0, JSON.stringify(s));
s = hello({ phase: 'drawing', entriesTotal: 5, round: 'weekly' }, { t: 'tv_here' });
check('a TV that is already up (no hello) is not sent the spin again', s.length === 0, JSON.stringify(s));
var calls = (SRC.match(/[^\w]tvDrawing\(\);/g) || []).length;
check('tvDrawing() (no round) is called in ONE place only, the one-draw fallback inside tvDrawingRound', calls === 1 && /if\(!rd\)\{ tvDrawing\(\); return; \}/.test(fnSrc('tvDrawingRound')), calls + ' calls');

if (bad) throw new Error('purchase raffle weekly page: ' + bad + ' of ' + ran + ' failed');
print('PASS ' + ran + ' checks');
