/* THE MUSICAL BINGO CONSOLE, RUN, not read. From the audit of 27 Sep 2026.

   1. A false "Lost the connection" on the console. openGameChannel removed the old channel while
      gch still pointed at it; supabase-js reports CLOSED to that channel INSIDE removeChannel, so
      the console read its own replacement as a drop the moment a lobby opened. No retry either,
      and the warning never came down. The fix is trivia/host.html's, and this is the running test
      from venueplay-backend/app/trivia/trivia-night.test.js section 7, against musical.
   2. Paper cards: the Print modal promised "printing again gives you the same cards", which is
      only true from the same playlist now that the Worker replaces a set from another playlist
      before the first game (tools/test-musical-print.js runs that side). And after a print the
      console never said which playlist the cards on the tables came from.
   5. Playlist cards said "312 songs" while a game plays GAME_SONGS of them.

   Every function here is lifted out of the page that ships and run.

   Run: jsc tools/test-musical-host.js   (from the repo root) */
var bad = 0, ran = 0;
function pass(n, c, why){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (c || !why ? "" : "   " + why)); if(!c) bad++; }
var host = readFile("venueplay/app/musical/host.html");
pass("the musical console is readable", !!host && host.length > 20000);

function grab(name, src){
  var i = src.indexOf("function " + name + "(");
  if (i < 0) return "";
  var depth = 0, started = false;
  for (var j = i; j < src.length; j++){
    if (src[j] === "{"){ depth++; started = true; }
    else if (src[j] === "}"){ depth--; if (started && depth === 0) return src.slice(i, j + 1); }
  }
  return "";
}
// A statement that starts at `from` and runs to its matching close, e.g. one addEventListener call.
function grabCall(from, src){
  var i = src.indexOf(from); if (i < 0) return "";
  var depth = 0, started = false;
  for (var j = i; j < src.length; j++){
    if (src[j] === "(" ){ depth++; started = true; }
    else if (src[j] === ")"){ depth--; if (started && depth === 0) return src.slice(i, j + 2); }
  }
  return "";
}

print("");
print("1. THE PLAYERS' CHANNEL: no false 'lost connection', and it really reconnects");
(function(){
  /* A fake realtime client that behaves like supabase-js: removeChannel() reports CLOSED to the
     old channel INSIDE the call. */
  var a = host.indexOf("  var _leaving=false;"), b = host.indexOf("  // ---- host game state (the Worker is authoritative");
  var SRC = (a > 0 && b > a) ? host.slice(a, b) : "";
  var LEAVE = grabCall('window.addEventListener("beforeunload", function(){ _leaving=true; })', host) +
              grabCall('window.addEventListener("pagehide", function(){ _leaving=true; })', host) +
              grabCall('window.addEventListener("pageshow", function(ev){', host);
  pass("the players' channel code is where the test expects it", !!SRC && SRC.indexOf("function openGameChannel(") > 0);
  pass("the page marks itself as leaving, and a pageshow takes that back", LEAVE.split("addEventListener").length - 1 === 3, LEAVE.slice(0, 200));
  var timers = [], shown = [], cleared = 0, chans = [], tid = 0, listeners = {};
  var client = { channel: function(name){ var c = { name: name, on: function(){ return c; }, subscribe: function(cb){ c.cb = cb; return c; } }; chans.push(c); return c; },
                 removeChannel: function(c){ if (c && c.cb) c.cb("CLOSED"); } };
  var env = { client: client, G: { status: "setup", joinCode: "ABC123" },
              hostError: function(m){ shown.push(m); }, clearHostError: function(){ cleared++; },
              gflush: function(){}, gsend: function(){}, onMsg: function(){},
              window: { addEventListener: function(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); } },
              setTimeout: function(fn, ms){ var t = { fn: fn, ms: ms, id: ++tid }; timers.push(t); return t.id; },
              clearTimeout: function(id){ timers = timers.filter(function(t){ return t.id !== id; }); } };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), "var gch=null, gsub=false;" + SRC + LEAVE +
    "; return { open: openGameChannel, cur: function(){ return gch; }, sub: function(){ return gsub; }, leaving: function(){ return _leaving; } };")).apply(null, names.map(function(k){ return env[k]; }));
  function fire(){ var t = timers.slice(); timers = []; t.forEach(function(x){ x.fn(); }); }
  function emit(ev, arg){ (listeners[ev] || []).forEach(function(fn){ fn(arg); }); }

  api.open("ABC123"); api.cur().cb("SUBSCRIBED");
  api.open("ABC123");                       // printing, then opening the lobby, reopens it
  pass("replacing the channel is not mistaken for a drop: no reconnect, no warning booked", timers.length === 0, JSON.stringify(timers.map(function(t){ return t.ms; })));
  env.G.status = "running"; api.open("ABC123"); env.G.status = "setup";
  pass("...even mid-game (a reload restores a live game and reopens it)", timers.length === 0);
  fire();
  pass("opening a lobby shows no 'lost connection'", shown.length === 0, JSON.stringify(shown));

  env.G.status = "running"; shown.length = 0; timers = [];
  var healed = api.cur(), opened = chans.length;
  healed.cb("TIMED_OUT"); healed.cb("SUBSCRIBED"); fire();
  pass("a blip that heals inside 8 seconds says nothing", shown.length === 0, JSON.stringify(shown));
  pass("...and the retry it booked is cancelled, so a working channel is not torn down", chans.length === opened && api.cur() === healed);
  timers = []; api.cur().cb("CHANNEL_ERROR");
  pass("a drop stops the console sending into a dead socket", api.sub() === false);
  var waits = timers.map(function(t){ return t.ms; });
  pass("a real drop books a retry and an 8 second warning", waits.indexOf(8000) >= 0 && waits.some(function(ms){ return ms >= 2000 && ms !== 8000; }), JSON.stringify(waits));
  var before = chans.length; fire();
  pass("still down after 8 seconds in a live game: the host is told", shown.length === 1 && /hold off on the next song/.test(shown[0]), JSON.stringify(shown));
  pass("and the retry really opens a fresh channel", chans.length === before + 1);
  api.cur().cb("SUBSCRIBED");
  pass("when it comes back the warning is taken down, once", cleared === 1 && api.sub() === true);
  api.cur().cb("SUBSCRIBED");
  pass("a second SUBSCRIBED does not clear some other error the host is reading", cleared === 1);

  env.G.status = "lobby"; shown.length = 0; timers = [];
  api.cur().cb("TIMED_OUT"); fire();
  pass("in the lobby, a drop retries quietly and warns nobody", shown.length === 0 && chans.length === before + 2);

  env.G.status = "running"; api.cur().cb("SUBSCRIBED"); shown.length = 0; timers = [];
  emit("pagehide");
  pass("leaving the page marks it as leaving", api.leaving() === true);
  api.cur().cb("CLOSED");
  pass("the channel closing as the page goes is not a drop: no retry, no warning", timers.length === 0 && shown.length === 0);
  emit("pageshow", { persisted: true });
  pass("back from the back/forward cache: drops count again", api.leaving() === false);
  pass("...and the channel that closed while it was away is opened again", chans.length === before + 3);
  timers = []; api.cur().cb("CHANNEL_ERROR"); fire();
  pass("a real drop after that restore is reported, not ignored", shown.length === 1);
})();

print("");
print("2. PAPER CARDS: the Print modal tells the truth about which cards you get");
(function(){
  var fns = ["esc", "paperPrintIntro", "paperPrintedNote", "paperPrintOutcome"].map(function(n){ return grab(n, host); });
  pass("the paper wording has its own functions", fns.every(Boolean));
  var api = (new Function(fns.join("\n") + "; return { intro: paperPrintIntro, note: paperPrintedNote, outcome: paperPrintOutcome };"))();
  var t = api.intro(0, "", "Pub Classics").replace(/<[^>]+>/g, "");
  pass("first print: just how many", t === "How many cards? Up to 10 a night.", t);
  t = api.intro(3, "Pub Classics", "Pub Classics").replace(/<[^>]+>/g, "");
  pass("same playlist again: the same cards plus extra, and says which playlist", /printed 3 already from Pub Classics/.test(t) && /same playlist gives you the same cards, plus any extra/.test(t), t);
  t = api.intro(3, "Pub Classics", "80s Anthems").replace(/<[^>]+>/g, "");
  pass("a different playlist: does NOT promise the same cards", !/gives you the same cards/.test(t), t);
  pass("...says the earlier cards are replaced before the first game, and kept once one is played",
       /Before the first game, printing replaces the Pub Classics cards/.test(t) && /every game tonight plays Pub Classics/.test(t), t);
  pass("a playlist name is escaped before it goes into the modal", api.intro(1, "<b>x", "y").indexOf("<b>x") < 0);
  pass("after a print, the note under the button names the playlist", /printed tonight from 80s Anthems\./.test(api.note(4, "80s Anthems")), api.note(4, "80s Anthems"));
  pass("the note before any print is unchanged", /^Up to 10 a night, printed from the playlist above\./.test(api.note(0, "")));
  var o = api.outcome({ playlist_name: "Pub Classics", kept: true }, "80s Anthems");
  pass("kept mid-night: the host is told the cards are Pub Classics, not what they picked", /These cards are from Pub Classics, not 80s Anthems/.test(o), o);
  o = api.outcome({ playlist_name: "80s Anthems", replaced: true }, "80s Anthems");
  pass("replaced: the host is told to throw the earlier cards away", /Throw away any cards printed earlier tonight/.test(o), o);
  pass("an ordinary reprint says nothing extra", api.outcome({ playlist_name: "Pub Classics" }, "Pub Classics") === "");
  pass("the modal uses the wording, not the old promise", host.indexOf("printing again gives you the same cards, plus any extra") < 0 && host.indexOf("paperPrintIntro(had, had ? paperPrintedFrom() : \"\", picked)") > 0);
  pass("the print remembers which playlist it came from", host.indexOf("savePaperPrinted(r.cards.length, r.playlist_name||\"\")") > 0);
  pass("no em dash in any paper wording", !/\u2014/.test(fns.join("")));
})();

print("");
print("5. A PLAYLIST CARD SAYS HOW MANY SONGS A GAME PLAYS");
(function(){
  var m = /var GAME_SONGS=(\d+);/.exec(host);
  var GS = m ? +m[1] : 0;
  pass("GAME_SONGS is read from the page", GS > 0);
  var fn = grab("playlistCountLabel", host), render = grab("renderPlCards", host);
  pass("the count wording has one function, and the playlist cards use it", !!fn && render.indexOf("playlistCountLabel(o.count)") > 0);
  var label = (new Function("GAME_SONGS", fn + "; return playlistCountLabel;"))(GS);
  pass("312 songs shows " + GS + " of 312 songs", label(312) === GS + " of 312 songs", label(312));
  pass("a big library shows the thousands separator", label(17245) === GS + " of 17,245 songs", label(17245));
  pass("a playlist no bigger than a game shows just its size", label(GS) === GS + " songs" && label(40) === "40 songs", label(40));
  pass("Surprise Mix says how many it draws", label(null) === GS + " songs, random each game", label(null));
  /* Run the real renderPlCards against a tiny fake DOM, so a card that bypasses the label is caught. */
  var made = [];
  function el(){ var e = { className: "", textContent: "", children: [], attrs: {}, classList: { toggle: function(){} },
    appendChild: function(c){ e.children.push(c); }, setAttribute: function(k, v){ e.attrs[k] = v; }, addEventListener: function(){} }; made.push(e); return e; }
  var grid = el(); grid.innerHTML = "";
  var doc = { createElement: function(){ return el(); } };
  var PL = [{ id: "p1", name: "Pub Classics", count: 312 }, { id: "surprise", name: "Surprise Mix", count: null }];
  (new Function("$", "document", "PL_OPTS", "G", "GAME_SONGS", fn + render + "; renderPlCards('');"))(function(){ return grid; }, doc, PL, { playlistId: "p1" }, GS);
  var cts = made.filter(function(e){ return e.className === "ct"; }).map(function(e){ return e.textContent; });
  pass("the cards on screen say " + GS + " of 312 songs, and " + GS + " songs, random each game", cts[0] === GS + " of 312 songs" && cts[1] === GS + " songs, random each game", JSON.stringify(cts));
})();

print("");
print("6. TONIGHT: FREE ENTRY OR TICKETS SOLD, and what the rules gate is told (live audit, 16 Oct 2026)");
(function(){
  /* The gate was asked with no per-game flag, so a venue unlocked to charge saw every musical night
     as ticketed and a FREE night was hard blocked where the state says the venue may not charge.
     Lift the choice and the Start button's handler out of the page and run them. */
  var a = host.indexOf("  function paidNightKey(){"), s = host.indexOf('$("startBtn").addEventListener("click", function(){', a), e = s < 0 ? -1 : host.indexOf("\n  });", s);
  pass("the Tonight choice and the Start handler are where this test lifts them from", a > 0 && s > a && e > s);
  if (!(a > 0 && s > a && e > s)) return;
  pass("the markup has the choice, defaulting to free, hidden until the venue is known to be allowed to charge", /<select id="paidSel">\s*<option value="">Free entry/.test(host) && /id="paidField" style="display:none"/.test(host));
  var SRC = host.slice(a, e + "\n  });".length);
  var store = {}, els = {}, gated = [], opened = 0, started = 0;
  function el(id){ if (!els[id]) els[id] = { id: id, value: "", style: {}, listeners: {}, addEventListener: function(t, f){ (this.listeners[t] = this.listeners[t] || []).push(f); } }; return els[id]; }
  var fakeLocal = { getItem: function(k){ return store[k] == null ? null : store[k]; }, setItem: function(k, v){ store[k] = String(v); }, removeItem: function(k){ delete store[k]; } };
  var G = { status: "setup", freeEntry: false };
  var VPGaming = { gateFor: function(fmt, go, opts){ gated.push({ fmt: fmt, opts: opts }); VPGaming.last = go; } };
  var RealDate = Date;
  function fakeDate(ms){ var F = function(x){ return new RealDate(x); }; F.now = function(){ return ms; }; return F; }
  var api = new Function("$", "localStorage", "G", "window", "VPGaming", "Date", "startGame", "openLobby",
    SRC + "\n return { paidNightKey: paidNightKey, paidTonight: paidTonight, setPaidTonight: setPaidTonight, syncPaidSel: syncPaidSel, showPaidField: showPaidField };")(
    el, fakeLocal, G, { VPGaming: VPGaming }, VPGaming, fakeDate(new RealDate(2026, 9, 17, 1, 0, 0).getTime()), function(){ started++; }, function(){ opened++; });
  pass("by default tonight is free entry", api.paidTonight() === false && el("paidSel").value === "");
  el("startBtn").listeners.click[0]();
  pass("Start asks the gate for a FREE musical game (gameIsPaid:false, onlyIfPaid kept)", gated.length === 1 && gated[0].fmt === "musical" && gated[0].opts.gameIsPaid === false && gated[0].opts.onlyIfPaid === true && gated[0].opts.freeEntry === false, JSON.stringify(gated[0] && gated[0].opts));
  VPGaming.last();
  pass("and the lobby opens", opened === 1 && started === 0);
  el("paidSel").value = "paid"; el("paidSel").listeners.change[0]();
  pass("choosing Tickets sold is remembered for the night", api.paidTonight() === true && /^paid:\d{4}-\d{2}-\d{2}$/.test(store.vpMusicPaid || ""), store);
  el("startBtn").listeners.click[0]();
  pass("Start now asks the gate for a PAID game", gated.length === 2 && gated[1].opts.gameIsPaid === true, JSON.stringify(gated[1] && gated[1].opts));
  VPGaming.last({ free: true });   // the state said no: "Start as a free-entry game" was pressed
  pass("\"Start as a free-entry game\" switches tonight back to free, on the page and in storage, and still opens the lobby", G.freeEntry === true && api.paidTonight() === false && el("paidSel").value === "" && opened === 2, { free: G.freeEntry, store: store, sel: el("paidSel").value });
  el("startBtn").listeners.click[0]();
  pass("every gate from then on is for a free game", gated.length === 3 && gated[2].opts.gameIsPaid === false && gated[2].opts.freeEntry === true, JSON.stringify(gated[2].opts));
  api.setPaidTonight(true); store.vpMusicPaid = "paid:2020-01-01";
  pass("a choice from another night does not carry over", api.paidTonight() === false);
  api.showPaidField({ paid_entry_enabled: true });
  pass("the choice is shown when the venue may charge", el("paidField").style.display === "");
  api.showPaidField({ paid_entry_enabled: false }); var d1 = el("paidField").style.display; api.showPaidField(null);
  pass("and hidden when it may not, or no venue is known", d1 === "none" && el("paidField").style.display === "none");
  /* the night key: 1am belongs to the night before, 7am to the new day */
  var keyFn = new Function("Date", host.slice(a, host.indexOf("\n", a)) + "\n return paidNightKey;");
  pass("1am still counts as the night before (a night runs past midnight)", keyFn(fakeDate(new RealDate(2026, 9, 17, 1, 0, 0).getTime()))() === "2026-10-16");
  pass("7am is the new day", keyFn(fakeDate(new RealDate(2026, 9, 17, 7, 0, 0).getTime()))() === "2026-10-17");
})();

print("");
print("7. A REFUSED START STAYS ON SCREEN (live play test, 24 Oct 2026)");
(function(){
  /* Start game came back 429 "Musical bingo runs once a week per venue..." and the host saw nothing:
     apiPost cleared the bar on every reply that worked, and the /session re-say that openSession
     fires (not awaited) answered 200 just after. The real beginRound, openSession, apiPost,
     hostError, clearHostError and clearErrForAction run here against a fake Worker. */
  var fns = ["hostError", "clearHostError", "clearErrForAction", "apiPost", "openSession", "beginRound", "wallPrize", "gameOnAsk", "sayWho"].map(function(n){ return grab(n, host); });
  pass("the start path is where this test lifts it from", !!fns[0] && !!fns[1] && !!fns[3] && !!fns[4] && !!fns[5]);
  var bar = { cls: {}, style: {}, parentNode: null, classList: { add: function(c){ bar.cls[c] = 1; }, remove: function(c){ delete bar.cls[c]; } } };
  var txt = { textContent: "" }, btn = { disabled: false, textContent: "" };
  var els = { hostErrBar: bar, hostErrText: txt, statusText: { textContent: "" }, startBtn: btn };
  var later = [], calls = [];
  var WEEKLY = "Musical bingo runs once a week per venue. Your next musical bingo night is available from Monday 26 October.";
  function reply(status, body){ return { ok: status >= 200 && status < 300, status: status, json: function(){ return Promise.resolve(body); } }; }
  var env = {
    $: function(id){ return els[id] || null; }, document: { body: { appendChild: function(){} }, querySelector: function(){ return null; } },
    window: { scrollTo: function(){} }, VP_ONETAB: undefined, VP_GAME_API: "https://w", AbortController: undefined,
    setTimeout: function(){ return 1; }, clearTimeout: function(){},
    getToken: function(){ return Promise.resolve("t"); }, confirmOverage: function(){ return Promise.resolve(true); },
    fetch: function(url){ calls.push(url);
      if (/\/session$/.test(url)) return new Promise(function(res){ later.push(function(){ res(reply(200, { session_id: "s1", join_code: "ABC123" })); }); });
      if (/\/host\/game$/.test(url)) return Promise.resolve(reply(429, { error: WEEKLY }));
      return Promise.resolve(reply(200, {})); },
    G: { venueId: "v1", sessionId: "s1", joinCode: "ABC123", busy: false, pattern: "one", prize: "Meat tray", autoDaub: true },
    gLostShown: false, VP: {}, paperPrinted: function(){ return 0; }, askPaperDeclared: function(){ return 0; },
    bcast: function(){}, PAT_TO_WORKER: { one: "one_line" }, playlistPayload: function(){ return { name: "x", songs: [] }; },
    renderConsole: function(){}, vpAsk: function(){ return Promise.resolve(false); }   // gameOnAsk (22 Dec 2026) is lifted for real; this fake Worker never says game_on
  };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), fns.join("\n") + "\n return { beginRound: beginRound, hostError: hostError, clear: (typeof clearErrForAction==='function') ? clearErrForAction : clearHostError, setLost: function(v){ gLostShown = v; } };"))
    .apply(null, names.map(function(k){ return env[k]; }));
  function shown(){ return bar.cls.show ? txt.textContent : ""; }
  api.beginRound(btn, "Open lobby"); drainMicrotasks();
  pass("CONTROL: Start re-says /session first, then asks for the game, which is refused", calls.length === 2 && /\/session$/.test(calls[0]) && /\/host\/game$/.test(calls[1]) && /once a week/.test(shown()), { calls: calls, shown: shown() });
  later.forEach(function(f){ f(); }); drainMicrotasks();
  pass("the weekly refusal is still on screen after /session answers 200 a moment later", /once a week/.test(shown()), shown());
  api.beginRound(btn, "Open lobby");
  pass("and it comes down when the host taps Start again", shown() === "", shown());
  drainMicrotasks(); later.forEach(function(f){ f(); }); drainMicrotasks();
  api.setLost(true); api.hostError("Lost the connection to the players' phones.");
  api.clear();
  pass("a host action never takes down 'Lost the connection' while the phones are still down", /Lost the connection/.test(shown()), shown());
})();

print("");
print("8. ONE PHONE IS ONE PLAYER, WHICHEVER PAGE IT IS ON (live play test, 24 Oct 2026)");
(function(){
  /* Phones left on the bingo page from the game before answered the musical console's rollcall with
     a bingo join (pid = the bingo page's key fingerprint), and the same phones' musical pages joined
     under their own pids: PLAYERS 4, "Phone Sam, Phone Jo" twice. The real onMsg and renderPlayers run. */
  var fns = ["rosterKey", "rosterJoin", "playerCount", "onMsg", "renderPlayers", "esc"].map(function(n){ return grab(n, host); });
  pass("the join path is where this test lifts it from", !!fns[1] && !!fns[2] && !!fns[3] && !!fns[4]);
  var list = { innerHTML: "" }, sent = [];
  var G = { status: "lobby", players: {}, order: [], peak: 0 };
  var env = { G: G, $: function(id){ return id === "playerList" ? list : { textContent: "" }; }, window: {},
              sendPlayers: function(){ sent.push(G.order.length); }, sendState: function(){}, renderJoinCounts: function(){},
              tvHere: function(){}, hostError: function(){} };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), fns.join("\n") + "\n return { onMsg: onMsg, count: playerCount, render: renderPlayers };")).apply(null, names.map(function(k){ return env[k]; }));
  api.onMsg({ t: "join", pid: "k1_samkeyfingerprint", name: "Phone Sam", cards: 1, did: "devsam000001" });   // bingo page, answering rollcall
  api.onMsg({ t: "join", pid: "k1_jokeyfingerprint0", name: "Phone Jo", cards: 1, did: "devjo0000001" });
  api.onMsg({ t: "join", pid: "msam1234abcd", name: "Phone Sam", did: "devsam000001" });                     // musical page, same phone
  api.onMsg({ t: "join", pid: "mjo01234abcd", name: "Phone Jo", did: "devjo0000001" });
  api.onMsg({ t: "join", pid: "msam1234abcd", name: "Phone Sam", did: "devsam000001" });                     // and again, on a reconnect
  api.render();
  pass("two phones on two pages each are TWO players, not four", api.count() === 2, api.count());
  pass("and each name is listed once", (list.innerHTML.match(/Phone Sam/g) || []).length === 1 && (list.innerHTML.match(/Phone Jo/g) || []).length === 1, list.innerHTML);
  api.onMsg({ t: "join", pid: "mann1234abcd", name: "Ann", did: "devann000001" });
  api.onMsg({ t: "join", pid: "oldpage00001", name: "Bob" });                                                // an older page with no device id
  pass("CONTROL: a different phone is a new player, and a join with no device id still counts by its pid", api.count() === 4, api.count());
  api.onMsg({ t: "join", pid: "oldpage00001", name: "Bob", did: "devbob000001" });                          // the same pid, now with its device id
  pass("a pid seen first without a device id is not counted twice once it sends one", api.count() === 4, api.count());
})();

/* 7. END GAME, ONE DELIBERATE WAY ON BOTH CONSOLES (1 Nov 2026; first found at Test Charlie, 27 Oct 2026).
   End game put up an "End this game?" dialog, so the second tap had to land on another button, and a
   double tap on End game was eaten or queued a second dialog. The bingo console's End game works on the
   button itself ("Tap again to end without checking"). The real endGame and endBtnReset run here, with a
   clock the test moves, a button whose label the test reads, and timers the test fires. */
(function(){
  var fn = grab("endGame", host), rs = grab("endBtnReset", host);
  pass("End game and its reset are where this test lifts them from", !!fn && !!rs);
  if (!fn || !rs) return;
  var decl = (host.match(/var END_ARM_MS=[^;]+;/) || [""])[0];
  pass("the arming window and the double-tap floor are declared beside it", !!decl, decl);
  var t = 1000000, timers = [], ended = 0, prompts = 0, btn = { textContent: "End game" };
  var G = { busy: false, status: "running", gameId: "g1", claims: [] };
  var env = { G: G, $: function(id){ return id === "endGameBtn" ? btn : null; },
    Date: { now: function(){ return t; } },
    setTimeout: function(f, ms){ timers.push({ f: f, ms: ms }); return timers.length; }, clearTimeout: function(){},
    vpAsk: function(){ prompts++; return { then: function(){ return this; } }; },
    nightGuard: function(f){ f(); },   // the night is this console's: tools/test-lobby-takeover-29dec.js runs the real one
    endGameAsked: function(){ ended++; G.status = "setup"; G.gameId = ""; } };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), decl + "\n" + rs + "\n" + fn + "\n return { end: endGame };")).apply(null, names.map(function(k){ return env[k]; }));
  api.end();
  pass("a. the first tap does not end the game and opens no dialog", ended === 0 && prompts === 0 && G.status === "running", [ended, prompts]);
  pass("b. the button now says what the next tap does: Tap again to end the game", btn.textContent === "Tap again to end the game", btn.textContent);
  t += 150; api.end();
  pass("c. one finger's double tap (0.15 s later) does NOT end the game", ended === 0 && G.status === "running", ended);
  t += 1500; api.end();
  pass("d. a second, deliberate tap inside the window ends it, once, with no dialog", ended === 1 && prompts === 0 && G.status === "setup", [ended, prompts]);
  pass("e. and the button is back to End game for the next game", btn.textContent === "End game", btn.textContent);
  t += 1000; api.end();
  pass("f. a tap after the game has ended does nothing", ended === 1 && btn.textContent === "End game", [ended, btn.textContent]);
  /* the window runs out: the button goes back and the next tap only arms it again */
  G.status = "running"; G.gameId = "g2"; timers = [];
  api.end();
  var tm = timers[timers.length - 1];
  pass("g. the armed label is put back after fifteen seconds", !!tm && tm.ms === 15000, tm && tm.ms);
  if (tm) tm.f();
  pass("h. when it runs out the button reads End game again", btn.textContent === "End game", btn.textContent);
  t += 16000; api.end();
  pass("i. and a tap after the window only arms it again: the game is still running", ended === 1 && G.status === "running" && btn.textContent === "Tap again to end the game", [ended, btn.textContent]);
  t += 2000; api.end();
  pass("j. CONTROL: the tap after that ends it", ended === 2 && G.status === "setup", ended);
  /* a BINGO not yet checked: say so, as bingo does */
  G.status = "running"; G.gameId = "g3"; G.claims = [{ name: "Ann" }];
  t += 60000; api.end();
  pass("k. with a claim unchecked the button says Tap again to end without checking (the bingo console's words)", btn.textContent === "Tap again to end without checking" && ended === 2, btn.textContent);
  G.busy = true; t += 2000; api.end();
  pass("l. CONTROL: while the console is busy a tap ends nothing and the button goes back", ended === 2 && btn.textContent === "End game", [ended, btn.textContent]);
})();

/* 8. A GAME ENDED ANOTHER WAY LEAVES NO ARMED BUTTON BEHIND: the full-house path (endGameNow) resets it,
   so the next game's first tap only arms End game again. */
(function(){
  var fn = grab("endGameNow", host);
  pass("endGameNow is where this test lifts it from", !!fn);
  var calls = [];
  var env = { G: { gameId: "", status: "running" }, endBtnReset: function(){ calls.push("reset"); }, postMusicReport: function(){}, clearMusic: function(){}, stopAudio: function(){},
    $: function(){ return { classList: { add: function(){} } }; }, bcast: function(){}, sendState: function(){}, send: function(){}, closeNight: function(){}, apiPost: function(){}, renderConsole: function(){},
    endBtnHold: function(){}, fillRoundPrize: function(){} };   // fillRoundPrize: the next round's prize (consoles branch, merged 9 Nov)
  var names = Object.keys(env);
  (new Function(names.join(","), fn + "\n endGameNow();")).apply(null, names.map(function(k){ return env[k]; }));
  pass("a full-house end resets End game", calls.length === 1, calls);
})();

/* 9. ONE END PER GAME, HOWEVER IT IS ENDED (job list row 40, 3 Nov 2026). A double tap on the carry-on
   modal's End game ran endGameNow twice: a second /host/game/end for the same game, idle and to_ads sent
   twice. And the timer a last-pattern win sets nine seconds out ended WHATEVER game was on when it fired,
   so a host who ended the game and started the next one inside those nine seconds had the new game ended
   under them. The real endGameNow, endGameAsked, endBtnHold and afterWin run here, with timers the test
   fires and an apiPost that records every End. */
(function(){
  var names9 = ["endGameNow", "endGameAsked", "afterWin", "winnerMsg", "notePaid"], src = "function nightGuard(f){ f(); }\n";   // nobody else holds the night here; the guard itself is test-lobby-takeover-29dec.js
  for (var i = 0; i < names9.length; i++) { var f = grab(names9[i], host); pass(names9[i] + " is where this test lifts it from", !!f); if (!f) return; src += f + "\n"; }
  // the button hold is checked by what it does (c, d), so a console without one fails there, not here
  src += (grab("endBtnHold", host) || "function endBtnHold(){}") + "\n";
  var ends = [], said = [], timers = [], btn = { disabled: false, textContent: "End game" };
  var modal = { classList: { add: function(){}, remove: function(){} } }, field = { value: "", innerHTML: "" };
  var G = { busy: false, status: "running", gameId: "g1", pattern: "one", prize: "Bar tab", prizesWon: [], playedOrder: [], claims: [] };
  var env = { G: G, PATTERN_NAMES: { one: "One line" },
    $: function(id){ return id === "endGameBtn" ? btn : (id === "carryModal" ? modal : field); },
    apiPost: function(path, body){ if (path === "/host/game/end") ends.push(body.game_id); return Promise.resolve({}); },
    bcast: function(m){ said.push(m.t); }, send: function(m){ said.push(m.t); }, sendState: function(){},
    closeNight: function(){}, renderConsole: function(){}, clearErrForAction: function(){}, clearMusic: function(){}, stopAudio: function(){},
    postMusicReport: function(){}, clearClaims: function(){}, showRoomVerdict: function(){}, hostError: function(){},
    endBtnReset: function(){}, nextPat: function(){ return null; }, nextPatOptions: function(){ return []; }, joinNames: function(n){ return n.join(" & "); }, esc: function(x){ return x; }, fillRoundPrize: function(){}, window: {},
    setTimeout: function(f, ms){ timers.push({ f: f, ms: ms }); return timers.length; } };
  var keys = Object.keys(env);
  var api = (new Function(keys.join(","), src + "\n return { now: endGameNow, asked: endGameAsked, won: afterWin, hold: endBtnHold };")).apply(null, keys.map(function(k){ return env[k]; }));
  function idles(){ return said.filter(function(t){ return t === "idle"; }).length; }

  // a. the carry-on modal's End game, tapped twice
  api.now(); api.now();
  pass("a. a double tap on the carry-on modal's End game sends ONE End for the game, not two", JSON.stringify(ends) === '["g1"]', JSON.stringify(ends));
  pass("b. and tells the room once (one idle)", idles() === 1, idles());
  pass("c. and the End button is held dead until the next game", btn.disabled === true, btn.disabled);

  // the next game starts (beginRound sets these and releases the button)
  G.status = "running"; G.gameId = "g2"; api.hold(false);
  pass("d. CONTROL: the next game gets its End button back", btn.disabled === false, btn.disabled);

  // e. the last pattern is won: the timer is set to end THIS game in nine seconds
  api.won([{ name: "Ann", pid: "p1", cardNo: "007" }]);
  var tm = timers[timers.length - 1];
  pass("e. CONTROL: a last-pattern win sets the nine second end", !!tm && tm.ms === 9000, tm && tm.ms);
  // the host ends it themselves inside the nine seconds, and starts the next game
  api.asked();
  pass("f. CONTROL: the host's own End ends g2, once", JSON.stringify(ends) === '["g1","g2"]', JSON.stringify(ends));
  var idlesG = idles();
  api.asked();
  pass("g. a second End from the button for the same game sends nothing more, and does not tell the room again", JSON.stringify(ends) === '["g1","g2"]' && idles() === idlesG, JSON.stringify({ ends: ends, idles: idles() - idlesG }));
  G.status = "running"; G.gameId = "g3"; api.hold(false);
  var idleBefore = idles();
  if (tm) tm.f();
  pass("h. the old game's nine second timer does NOT end the game started after it", G.status === "running" && G.gameId === "g3" && JSON.stringify(ends) === '["g1","g2"]' && idles() === idleBefore,
       JSON.stringify({ status: G.status, game: G.gameId, ends: ends }));

  // i. CONTROL: left alone, the timer still ends the game it was set for, once
  timers = [];
  api.won([{ name: "Bo", pid: "p2", cardNo: "008" }]);
  tm = timers[timers.length - 1];
  if (tm) tm.f();
  pass("i. CONTROL: left alone, the nine second timer ends the game it was set for (g3), once", G.status === "setup" && JSON.stringify(ends) === '["g1","g2","g3"]', JSON.stringify({ status: G.status, ends: ends }));
  if (tm) tm.f();
  pass("j. and firing again ends nothing more", JSON.stringify(ends) === '["g1","g2","g3"]', JSON.stringify(ends));
})();

/* 10. THE CARRY-ON CHOICE (Dean, 10 Nov 2026: "jump straight to full house") and the stale carry-on box
   (Test Charlie, "Audit Two won!" left over the setup page after End game). The real afterWin, carryOn,
   endGameAsked, endGameNow, syncCarry, nextPat and nextPatOptions run here. */
(function(){
  var need = ["nextPat", "nextPatOptions", "syncCarry", "afterWin", "winnerMsg", "showWonBox", "holdWin", "notePaid", "sayCarryOn", "carryOn", "endGameAsked", "endGameNow", "endBtnHold", "musicalPrizeCap"], src = "var MUSICAL_PRIZE_MAX = 48;\nfunction nightGuard(f){ f(); }\n";
  for (var i = 0; i < need.length; i++) { var f = grab(need[i], host); pass(need[i] + " is where the carry-on test lifts it from", !!f); if (!f) return; src += f + "\n"; }
  src += grab("wallPrize", host) + "\n";   // the prize the screens are told (row 1141)
  src += 'var CARRY_LABELS={two:"Two lines",full:"Full house"};\n';
  var posts = [], said = [], timers = [];
  var syncP = { then: function(f){ if (f) f({}); return syncP; }, catch: function(){ return syncP; } };   // settles at once, so the checks read straight on
  function mk(){ return { hidden: true, html: "", value: "", disabled: false, textContent: "",
    classList: { add: function(c){ if (c === "hidden") this.o.hidden = true; }, remove: function(c){ if (c === "hidden") this.o.hidden = false; } } }; }
  var els = {}; ["carryModal", "carryPats", "carryTitle", "carryBody", "carryPrize", "endGameBtn"].forEach(function(id){ els[id] = mk(); els[id].classList.o = els[id]; });
  Object.defineProperty(els.carryPats, "innerHTML", { get: function(){ return this.html; }, set: function(v){ this.html = v; } });
  var G = { busy: false, status: "running", gameId: "g1", pattern: "one", prize: "Meat tray", prizesWon: [], playedOrder: [], claims: [] };
  var env = { window: {}, localStorage: {}, fillRoundPrize: function(){}, G: G, PATTERN_NAMES: { one: "One line across", two: "Two lines across", corners: "Four corners", full: "Full house" },
    $: function(id){ return els[id] || (els[id] = mk()); },
    apiPost: function(path, body){ posts.push([path, body]); return syncP; },
    bcast: function(m){ said.push(m); }, send: function(){}, sendState: function(){}, closeNight: function(){},
    renderConsole: function(){ api.sync(); }, clearErrForAction: function(){}, clearMusic: function(){}, stopAudio: function(){}, postMusicReport: function(){},
    clearClaims: function(){}, showRoomVerdict: function(){}, hostError: function(){}, endBtnReset: function(){}, saveMusic: function(){}, playedArray: function(){ return []; },
    joinNames: function(n){ return n.join(" & "); }, esc: function(x){ return x; }, setTimeout: function(f, ms){ timers.push(f); return 1; } };
  var keys = Object.keys(env);
  var api = (new Function(keys.join(","), src + "\n return { won: afterWin, carry: carryOn, asked: endGameAsked, now: endGameNow, sync: syncCarry, opts: nextPatOptions };")).apply(null, keys.map(function(k){ return env[k]; }));
  var W = [{ name: "Audit Two", pid: "p1", cardNo: "001" }];
  function btns(){ return (els.carryPats.html.match(/data-carrypat="(\w+)"/g) || []).map(function(x){ return x.replace(/.*="|"/g, ""); }); }
  function labels(){ return (els.carryPats.html.match(/>([^<]+)</g) || []).map(function(x){ return x.slice(1, -1); }); }

  api.won(W);
  pass("a. after one line the modal offers two buttons: Two lines across and Full house (the same names as every screen, INBOX 1021)", JSON.stringify(btns()) === '["two","full"]' && JSON.stringify(labels()) === '["Two lines across","Full house"]' && !els.carryModal.hidden, els.carryPats.html);
  pass("b. the body text does not promise one pattern", !/for <b>/.test(els.carryBody.innerHTML) && !/Two lines across<\/b>/.test(els.carryBody.innerHTML), els.carryBody.innerHTML);
  pass("b2. no button is tall or small enough to miss: the css gives .carrypats .btn 48px / 15px", /\.carrypats \.btn[^{]*\{[^}]*min-height:48px;font-size:15px/.test(host));
  els.carryPrize.value = "Bottle of wine";
  api.carry("full"); 
  pass("c. tapping Full house posts pattern full with the new prize", posts.length === 1 && posts[0][0] === "/host/game/pattern" && posts[0][1].pattern === "full" && posts[0][1].prize === "Bottle of wine", JSON.stringify(posts));
  api.carry("full");
  pass("c2. a second tap while busy posts nothing more", posts.length === 1);
  {
    pass("d. the console is now on a full house, with that pattern and prize sent to phones and the TV", G.pattern === "full" && G.prize === "Bottle of wine" && said.some(function(m){ return m.t === "carryon" && m.pattern === "full" && m.prize === "Bottle of wine"; }) && els.carryModal.hidden, JSON.stringify({ p: G.pattern, said: said.map(function(m){ return m.t + ":" + m.pattern; }) }));
    // two lines -> only full house
    G.pattern = "two"; G.busy = false; posts.length = 0;
    api.won(W);
    pass("e. after two lines the only button is Full house", JSON.stringify(btns()) === '["full"]', els.carryPats.html);
    api.carry("one");
    pass("e2. a pattern that was not offered is refused", posts.length === 0);
    // full house and four corners: no modal
    G.pattern = "full"; els.carryModal.hidden = true; G._nextPat = ""; api.won(W);
    pass("f. after a full house there is no carry-on box (the game ends on its timer)", els.carryModal.hidden && timers.length >= 1);
    G.pattern = "corners"; G.status = "running"; els.carryModal.hidden = true; api.won(W);
    pass("f2. four corners keeps today's behaviour: no carry-on box", els.carryModal.hidden);

    // STALE MODAL: every way out of a won-awaiting-decision state takes the box down
    function pending(){ G.status = "running"; G.pattern = "one"; G.gameId = "g9"; G.busy = false; G._endAsked = 0; api.won(W); return !els.carryModal.hidden; }
    pass("g0. setup: box is up", pending());
    api.asked();
    pass("g. End game (two-tap path) takes the box down and clears the pending pattern", els.carryModal.hidden && !G._nextPat && G.status === "setup", JSON.stringify({ s: G.status, n: G._nextPat }));
    pending(); api.now("g9");
    pass("h. the carry-on box's own End game takes it down", els.carryModal.hidden && !G._nextPat);
    // the real cause: the status leaves running by another route (restore, state change) and only renderConsole runs
    pending(); G.status = "setup";
    api.sync();
    pass("i. ROOT CAUSE: any route that leaves 'running' (reload, pick-up elsewhere, new game) is caught by renderConsole's sync", els.carryModal.hidden && !G._nextPat);
    pending(); G._nextPat = ""; api.sync();
    pass("j. no pending win decision means no box", els.carryModal.hidden);
    pending(); api.sync();
    pass("k. CONTROL: a live win still waiting for a decision keeps its box", !els.carryModal.hidden);
    G.status = "setup"; els.carryModal.hidden = true; G._nextPat = ""; api.won(W);
    pass("l. a confirm that lands after the game has ended does not raise the box", els.carryModal.hidden);
  }
})();

/* 11. THE PRIZE IS 48 CHARACTERS AT MOST (Dean: 48-character prize cap; review-games-tree-7dec SHOULD 1: a long musical
   prize was cut with "..." on the TV, musical/screen.html .mprize line-clamp), CUT BACK TO THE LAST WHOLE WORD (main 1182
   (1), 7 Dec: never mid-word, no "..."). Both prize boxes have maxlength="48"; Start, carry on and a recovered game run the
   real musicalPrizeCap; the Worker's musicalPrizeCap is the same function byte for byte (s, below), and
   tools/test-musical-dealt-set.js drives the Worker's stores and snapshot. */
print("");
print("11. THE PRIZE CAP: 48 characters, cut back to the last whole word");
(function(){
  var W = readFile("venueplay-backend/worker/venueplay-game.js");
  var inputs = host.match(/<input\b[^>]*\bid="[^"]*[Pp]rize[^"]*"[^>]*>/g) || [];
  pass("a. the console has exactly the two prize boxes (prizeInput, carryPrize)", inputs.length === 2 && /id="prizeInput"/.test(inputs[0]) && /id="carryPrize"/.test(inputs[1]), JSON.stringify(inputs));
  pass("b. the setup prize box (prizeInput) has maxlength=\"48\"", /<input\b[^>]*id="prizeInput"[^>]*\bmaxlength="48"/.test(host));
  pass("c. the next-round prize box (carryPrize) has maxlength=\"48\"", /<input\b[^>]*id="carryPrize"[^>]*\bmaxlength="48"/.test(host));
  pass("d. every prize input on the page has maxlength=\"48\" (a new one must too)", inputs.length > 0 && inputs.every(function(t){ return /\bmaxlength="48"/.test(t); }), JSON.stringify(inputs));
  var cf = grab("musicalPrizeCap", host), wf = W.slice(W.indexOf("function musicalPrizeCap("), W.indexOf("\n}\n", W.indexOf("function musicalPrizeCap(")) + 2);
  var cmax = /var MUSICAL_PRIZE_MAX = (\d+);/.exec(host), wmax = /const MUSICAL_PRIZE_MAX = (\d+);/.exec(W);
  pass("e. the console and the Worker both have musicalPrizeCap, both at 48", !!cf && wf.length > 40 && cmax && cmax[1] === "48" && wmax && wmax[1] === "48");
  if (!cf || !cmax || !wmax) return;
  var capC = new Function("var MUSICAL_PRIZE_MAX = " + cmax[1] + ";\n" + cf + "\nreturn musicalPrizeCap;")();
  var capW = new Function("const MUSICAL_PRIZE_MAX = " + wmax[1] + ";\n" + wf + "\nreturn musicalPrizeCap;")();
  function rep(x, n){ var o = ""; while (o.length < n) o += x; return o.slice(0, n); }
  function cps(x){ return Array.from(String(x)).length; }
  function lone(x){ return /[\ud800-\udbff](?![\udc00-\udfff])|(^|[^\ud800-\udbff])[\udc00-\udfff]/.test(String(x)); }
  var P200 = rep("Meat tray, a $50 bar tab and a slab for the winners table ", 200);
  var W48 = "Meat tray and a fifty dollar bar tab for winners";   // exactly 48 characters, "winners" ends at 48
  var STEP12 = "Meat tray, a $50 bar tab and a slab for the winners table and a voucher for the bistro";   // builds/REAL-NIGHT-TUE8-7dec.md step 12
  var cases = [
    ["a 200-character prize (cut back to the last whole word)", P200, "Meat tray, a $50 bar tab and a slab"],
    ["exactly 48", rep("A", 48), rep("A", 48)],
    ["49", rep("B", 49), rep("B", 48)],
    ["an emoji at the cut (49 characters, 51 units)", rep("x", 47) + "🍺🍺", rep("x", 47) + "🍺"],
    ["48 characters, 50 units (not cut)", rep("y", 46) + "🍺🍺", rep("y", 46) + "🍺🍺"],
    ["a dangling joiner", rep("z", 46) + "👨‍👩", rep("z", 46) + "👨"],
    ["spaces round it", "   Meat tray   ", "Meat tray"],
    ["a cut on a space", rep("a", 47) + " bbbb", rep("a", 47)],
    ["long only by its spaces", "Meat" + rep(" ", 60) + "tray", "Meat tray"],
    ["empty", "", ""],
    ["only spaces", "     ", ""],
    ["null", null, ""],
    ["No prize", "No prize", "No prize"],
    ["No prize this round", "No prize this round", "No prize this round"],
    ["a long No prize ... padded", "No prize this round" + rep(" ", 60) + "meat tray next", "No prize this round meat tray next"],
    ["a long No prize this round, next round ...", "No prize this round, next round a meat tray and a bottle of red", "No prize this round, next round a meat tray"],
    ["accents (48 or fewer, untouched)", "Café voucher, crème brûlée", "Café voucher, crème brûlée"],
    // the last-whole-word cut (main 1182 (1)): never mid-word, no "...", nothing left dangling at the end
    ["49 with a space at 40 (cut at the space)", rep("a", 40) + " " + rep("b", 8), rep("a", 40)],
    ["one 60-letter word (no whole word fits: hard cut at 48)", rep("W", 60), rep("W", 48)],
    ["mid-word at 48 with a comma before (the comma goes)", "Meat tray and a $50 bar tab for the winners, sponsored", "Meat tray and a $50 bar tab for the winners"],
    ["a dangling dash goes", "Meat tray, bar tab and a slab for the winner - plus a surprise", "Meat tray, bar tab and a slab for the winner"],
    ["a dangling & and en dash go", "Meat tray and a $50 bar tab for the winners & \u2013 the runner up", "Meat tray and a $50 bar tab for the winners"],
    ["dangling ; : / + ( [ and an em dash go", "Meat tray and a slab of beer, ; : / + ( [ \u2014 supercalifragilistic", "Meat tray and a slab of beer"],
    ["a space right after character 48 keeps all 48 (4 emoji at the end, 52 units)", "Meat tray and a slab of beer for the winner 🍺🍺🍺🍺 tonight", "Meat tray and a slab of beer for the winner 🍺🍺🍺🍺"],
    ["an emoji word across the cut goes whole", rep("x", 46) + " 🍺🍺", rep("x", 46)],
    ["ALL CAPS, 52 (the same rule)", "MEAT TRAY, A FIFTY DOLLAR BAR TAB AND A SLAB OF BEER", "MEAT TRAY, A FIFTY DOLLAR BAR TAB AND A SLAB"],
    ["ALL CAPS, exactly 48 (untouched)", "MEAT TRAY AND A FIFTY DOLLAR BAR TAB FOR WINNERS", "MEAT TRAY AND A FIFTY DOLLAR BAR TAB FOR WINNERS"],
    ["an old stored 120-character prize", rep("Meat tray, a $50 bar tab and a slab for the winners table ", 120), "Meat tray, a $50 bar tab and a slab"],
    ["no-break spaces are word breaks", "Meat tray\u00a0and\u00a0a\u00a0bar\u00a0tab\u00a0for\u00a0the\u00a0winner\u00a0of\u00a0round\u00a0one", "Meat tray and a bar tab for the winner of round"],
    ["a Windows new line, tabs and new lines are squeezed", "Meat\ttray\r\n\r\nand a bar tab for the winner of the first round tonight", "Meat tray and a bar tab for the winner"],
    ["a short first word, then one long one (the last whole word is the first)", "A " + rep("q", 60), "A"],
    ["a long No prize ... that the word cut would make \"No prize this round\" keeps 48 (the hard cut)", "No prize this round, " + rep("z", 60), "No prize this round, " + rep("z", 27)],
    ["NO PRIZE THIS ROUND. + a long word (any case, with its full stop) keeps 48", "NO PRIZE THIS ROUND. " + rep("z", 60), "NO PRIZE THIS ROUND. " + rep("z", 27)],
    ["the prize - + a long word keeps 48", "the prize - " + rep("q", 60), "the prize - " + rep("q", 36)],
    ["No prize, + a long word keeps 48", "No prize, " + rep("y", 60), "No prize, " + rep("y", 38)],
    ["only dangling marks before a long word (the word cut leaves nothing) keeps 48", "- - - " + rep("m", 60), "- - - " + rep("m", 42)],
    // review-prizecap-4-7dec S1: a whole word that ends exactly at character 48, then punctuation, is KEPT (the mark is not)
    ["S1: a word ending at 48, then a comma", W48 + ", plus more", W48],
    ["S1: a word ending at 48, then a full stop", W48 + ". plus more", W48],
    ["S1: a word ending at 48, then !", W48 + "! plus more", W48],
    ["S1: a word ending at 48, then )", W48 + ") plus more", W48],
    ["S1: a word ending at 48, then :", W48 + ": plus more", W48],
    ["S1: a word ending at 48, then ;", W48 + "; plus more", W48],
    ["S1: a word ending at 48, then ?", W48 + "? plus more", W48],
    ["S1: a word ending at 48, then ]", W48 + "] plus more", W48],
    ["S1: a word ending at 48, then a full stop that ends the prize (49)", W48 + ".", W48],
    ["S1: a word ending at 48, then !!!", W48 + "!!! and more", W48],
    ["S1: winners-up is one word: not cut to winners (no - in the list)", W48 + "-up and more", "Meat tray and a fifty dollar bar tab"],
    ["S1: $12.50 across the cut is not cut to $12", "Meat tray and a fifty dollar bar tabs plus a $12.50 voucher", "Meat tray and a fifty dollar bar tabs"],
    ["S1: $10,000 across the cut is not cut to $10", "Meat tray and fifty dollar bar tabs plus the $10,000 car", "Meat tray and fifty dollar bar tabs"],
    ["S1: 8:30pm across the cut is not cut to 8", "Meat tray and a fifty dollar bar tab, drawn at 8:30pm", "Meat tray and a fifty dollar bar tab, drawn at"],
    ["S1: winners.Next (no space after the mark) is not a word end", W48 + ".Next round", "Meat tray and a fifty dollar bar tab"],
    ["S1 CONTROL: a word ending at 47, a comma at 48 (as before)", "Meat tray and a fifty dollar bar tab for winner, plus more", "Meat tray and a fifty dollar bar tab for winner"],
    // main 1192 (v5 cut): after the whole-word cut, dangling small words go too (the a an and or for of to with plus &)
    ["SMALL: REAL-NIGHT step 12's prize", STEP12, "Meat tray, a $50 bar tab and a slab"],
    ["SMALL: plus & the, one after another", "Meat tray and a fifty dollar bar tab plus & the winners of it", "Meat tray and a fifty dollar bar tab"],
    ["SMALL: WITH THE OR AN in capitals", "MEAT TRAY AND A FIFTY DOLLAR BAR TAB WITH THE OR AN EXTRA", "MEAT TRAY AND A FIFTY DOLLAR BAR TAB"],
    ["SMALL: a comma before the small words goes too", "Meat tray and a fifty dollar bar tabs, and the winners table", "Meat tray and a fifty dollar bar tabs"],
    ["SMALL CONTROL: surplus ends in plus but is a word", "Meat tray and a fifty dollar bar tab and surplus beer", "Meat tray and a fifty dollar bar tab and surplus"],
    ["SMALL CONTROL: Theo starts like the", "Meat tray and a fifty dollar bar tab for Theo, plus more", "Meat tray and a fifty dollar bar tab for Theo"],
    ["SMALL CONTROL: The + a long word (one word left, kept as A is)", "The " + rep("q", 60), "The"],
    ["SMALL: the small-word drop leaves No prize this round: the guard keeps 48", "No prize this round and the " + rep("z", 40), "No prize this round and the " + rep("z", 20)],
    ["S1 CONTROL: a word ending at 49, then a comma (as before)", "Meat tray and a fifty dollar bar tab for everyone, plus more", "Meat tray and a fifty dollar bar tab"]
  ];
  var badC = [], badW = [];
  cases.forEach(function(c){
    var gc = capC(c[1]), gw = capW(c[1]);
    if (gc !== c[2] || cps(gc) > 48 || lone(gc)) badC.push(c[0] + " -> " + JSON.stringify(gc));
    if (gw !== c[2] || cps(gw) > 48 || lone(gw)) badW.push(c[0] + " -> " + JSON.stringify(gw));
  });
  pass("f. the console's cut on " + cases.length + " prizes (200, 48, 49, emoji, joiner, spaces, empty, No prize, long No prize ...)", badC.length === 0, badC.join(" | "));
  pass("g. the Worker's cut gives the same answer on every one (the same rule both ends)", badW.length === 0, badW.join(" | "));
  var NOPZ = ["no prize", "no prize this round", "the prize", ""];
  var longNo = cases.filter(function(c){ return /^\W*(no prize|the prize)/i.test(String(c[1])) && cps(String(c[1]).trim()) > 48; });
  var cutNo = longNo.filter(function(c){ var g = capC(c[1]).toLowerCase().replace(/[^a-z0-9 ]+/g, "").trim(); return NOPZ.indexOf(g) >= 0; });
  pass("h. a long \"No prize ...\" is still a prize after the cut (" + longNo.length + " of them, never cut down to a no-prize word, any case or punctuation)", longNo.length >= 6 && cutNo.length === 0, cutNo.map(function(c){ return c[0]; }).join(" | "));
  // the cut keeps whole words: what comes back is the start of the squeezed prize, ending at a word's end, never mid-word
  // (a prize with no space in its first 49 characters, or a guarded no-prize start, is the only hard cut)
  var mid = cases.filter(function(c){
    var sq = String(c[1] == null ? "" : c[1]).trim().replace(/\s+/g, " "), g = capC(c[1]);
    if (cps(String(c[1] == null ? "" : c[1]).trim()) <= 48 || cps(sq) <= 48) return false;
    var hard = Array.from(sq).slice(0, 49).indexOf(" ") < 1 || /^\W*(no prize|the prize)|^- - -/i.test(sq);
    if (hard) return false;
    var rest = sq.slice(g.length);   // after the kept words: nothing, or only dangling marks and then a space
    return sq.indexOf(g) !== 0 || !(rest === "" || /^[,;:\/&+(\[\-\u2013\u2014 ]* /.test(rest) || /^[,;:.!?)\]]+( |$)/.test(rest)) || /[\s,;:\/&+(\[\-\u2013\u2014]$/.test(g);
  });
  pass("s0. every word-cut prize ends at a word's end, with nothing dangling (, ; : / & + ( [ - en/em dash)", mid.length === 0, mid.map(function(c){ return c[0] + " -> " + JSON.stringify(capC(c[1])); }).join(" | "));
  // S1 (review-prizecap-4-7dec): the whole word that ends exactly at character 48 is kept when , . ! ) : ; ? or ] follows
  // it and then a space or the end; the mark itself is not kept. "-" is not in that list ("winners-up" is one word), and a
  // mark with no space after it ($12.50, $10,000, 8:30, winners.Next) is inside a word, so those cut as before.
  var S1MARKS = [",", ".", "!", ")", ":", ";", "?", "]"];
  var s1bad = S1MARKS.filter(function(m){ var t = W48 + m + " plus more"; return capC(t) !== W48 || capW(t) !== W48; });
  pass("s3. a whole word ending exactly at character 48, then , . ! ) : ; ? or ], is kept and the mark dropped (\"... for winners\"), both copies", W48.length === 48 && s1bad.length === 0 && capC(W48 + ".") === W48 && capW(W48 + "!!! and more") === W48, s1bad.map(function(m){ return m + " -> " + JSON.stringify(capC(W48 + m + " plus more")); }).join(" | "));
  pass("s4. \"winners-up\" across the cut is never cut to \"winners\" (- is not in the list, and a mark counts only with a space or the end after it), both copies", capC(W48 + "-up and more") === "Meat tray and a fifty dollar bar tab" && capW(W48 + "-up and more") === "Meat tray and a fifty dollar bar tab", JSON.stringify(capC(W48 + "-up and more")));
  var nums = [["Meat tray and a fifty dollar bar tabs plus a $12.50 voucher", "Meat tray and a fifty dollar bar tabs"], ["Meat tray and fifty dollar bar tabs plus the $10,000 car", "Meat tray and fifty dollar bar tabs"], ["Meat tray and a fifty dollar bar tab, drawn at 8:30pm", "Meat tray and a fifty dollar bar tab, drawn at"], [W48 + ".Next round", "Meat tray and a fifty dollar bar tab"]];
  var numBad = nums.filter(function(n){ return capC(n[0]) !== n[1] || capW(n[0]) !== n[1]; });
  pass("s5. a mark inside a word at character 49 ($12.50, $10,000, 8:30, winners.Next) is not a word end: never \"$12\", \"$10\" or \"at 8\", both copies", numBad.length === 0, numBad.map(function(n){ return JSON.stringify(capC(n[0])); }).join(" | "));
  pass("s6. CONTROL: a word ending at 47 then a comma keeps the word; a word ending at 49 then a comma is cut before it (both as before)", capC("Meat tray and a fifty dollar bar tab for winner, plus more") === "Meat tray and a fifty dollar bar tab for winner" && capW("Meat tray and a fifty dollar bar tab for everyone, plus more") === "Meat tray and a fifty dollar bar tab" && capC("Meat tray and a fifty dollar bar tab for everyone, plus more") === "Meat tray and a fifty dollar bar tab");
  // main 1192: a cut prize never ends on a dangling small word (the a an and or for of to with plus &), any case
  var smallEnd = cases.filter(function(c){ var sq = String(c[1] == null ? "" : c[1]).trim(); if (cps(sq) <= 48) return false; var g = capC(c[1]); return /\s(the|a|an|and|or|for|of|to|with|plus|&)$/i.test(g) || /\s(the|a|an|and|or|for|of|to|with|plus|&)$/i.test(capW(c[1])); });
  pass("s7. no cut prize ends on a dangling small word (the, a, an, and, or, for, of, to, with, plus, &), any case, both copies (main 1192)", smallEnd.length === 0 && cases.length >= 60, smallEnd.map(function(c){ return c[0] + " -> " + JSON.stringify(capC(c[1])); }).join(" | "));
  pass("s8. REAL-NIGHT step 12: \"" + STEP12 + "\" is \"Meat tray, a $50 bar tab and a slab\" (35), both copies; \"surplus\" and \"Theo\" are kept", capC(STEP12) === "Meat tray, a $50 bar tab and a slab" && capW(STEP12) === capC(STEP12) && capC(STEP12).length === 35 && capW("Meat tray and a fifty dollar bar tab and surplus beer") === "Meat tray and a fifty dollar bar tab and surplus" && capC("Meat tray and a fifty dollar bar tab for Theo, plus more") === "Meat tray and a fifty dollar bar tab for Theo", JSON.stringify(capC(STEP12)));
  var twice = cases.filter(function(c){ var g = capC(c[1]); return capC(g) !== g || capW(capW(c[1])) !== capW(c[1]); });
  pass("s1. cutting twice is the same as cutting once (both ends, every prize)", twice.length === 0, twice.map(function(c){ return c[0]; }).join(" | "));
  var hb = host.indexOf("\nfunction musicalPrizeCap(v) {\n"), hfn = hb < 0 ? "" : host.slice(hb + 1, host.indexOf("\n}\n", hb + 1) + 2);
  pass("s2. the console's and the Worker's musicalPrizeCap are byte for byte the same function (both at the left edge)", hfn.length > 200 && hfn === wf && cf === wf.replace(/\n$/, ""), hfn.length + " vs " + wf.length);

  // Start runs the real startGame: the prize is cut, the box shows what goes up, the empty guard still stands
  var sg = grab("startGame", host);
  pass("i. startGame is where this test lifts it from", !!sg);
  if (!sg) return;
  var els = {}, began = 0, errs = [];
  function el(id){ return els[id] || (els[id] = { value: "", style: {}, focus: function(){}, select: function(){} }); }
  var G = {};
  var run = new Function("$", "G", "libLoaded", "clearErrForAction", "playlistNameOf", "hostError", "beginRound", "setTimeout", "musicalPrizeCap",
    sg + "\nreturn startGame;")(el, G, true, function(){}, function(){ return "Pub"; }, function(m){ errs.push(m); }, function(){ began++; }, function(){}, capC);
  el("prizeInput").value = P200; el("playlistSel").value = "p"; el("patternSel").value = "one";
  run();
  pass("j. Start with a 200-character prize (a wizard or saved prize the page put in the box) plays for its words that fit in 48", began === 1 && G.prize === "Meat tray, a $50 bar tab and a slab", JSON.stringify(G.prize));
  pass("k. and the box now shows exactly what goes up on the TV", el("prizeInput").value === G.prize);
  el("prizeInput").value = "  Meat tray  "; run();
  pass("l. CONTROL: a short prize plays as before (trimmed)", began === 2 && G.prize === "Meat tray");
  el("prizeInput").value = "   "; G.prize = "x"; run();
  pass("m. the empty-prize guard still stands: no game, \"Put in what they are playing for first.\"", began === 2 && errs.length === 1 && /Put in what they are playing for first\./.test(errs[0]) && G.prize === "x");
  el("prizeInput").value = "No prize"; run();
  pass("n. \"No prize\" starts exactly as typed (the no-prize rule is the screens', untouched)", began === 3 && G.prize === "No prize");

  // carry on: the next round's prize is cut the same way (wallPrize, row 1141 on the Tue 15 tree, is lifted beside it when the page has it)
  var co = grab("carryOn", host), posts = [], said = [];
  var syncP = { then: function(f){ if (f) f({}); return syncP; }, catch: function(){ return syncP; } };
  var G2 = { _nextPat: "full", _nextPats: ["full"], busy: false, status: "running", gameId: "g1", prize: "Meat tray" };
  var cels = {}; function cel(id){ return cels[id] || (cels[id] = { value: "", classList: { add: function(){} } }); }
  var carry = new Function("$", "G", "clearErrForAction", "apiPost", "bcast", "clearClaims", "playedArray", "saveMusic", "renderConsole", "hostError", "musicalPrizeCap",
    (grab("wallPrize", host) || "") + "\n" + (grab("sayCarryOn", host) || "") + "\n" + co + "\nreturn carryOn;")(cel, G2, function(){}, function(pth, b){ posts.push(b); return syncP; }, function(m){ said.push(m); }, function(){}, function(){ return []; }, function(){}, function(){}, function(){}, capC);
  cel("carryPrize").value = P200; carry("full");
  pass("o. carry on with a 200-character next prize posts, keeps and sends its words that fit in 48", posts.length === 1 && posts[0].prize === "Meat tray, a $50 bar tab and a slab" && G2.prize === posts[0].prize && said.length === 1 && said[0].prize === posts[0].prize, JSON.stringify(posts));
  G2._nextPat = "full"; G2._nextPats = ["full"]; G2.prize = "Meat tray"; cel("carryPrize").value = "";
  carry("full");
  pass("p. an empty next-prize box keeps the prize already playing", posts.length === 2 && posts[1].prize === "Meat tray");
  // a game recovered from the Worker (reload) takes its prize through the cut, so an older long stored prize is cut too
  pass("q. a recovered game's prize goes through musicalPrizeCap (and still falls back to \"the prize\")", /G\.prize=musicalPrizeCap\(g\.prize\)\|\|"the prize";/.test(host) && !/G\.prize=g\.prize\|\|/.test(host));
  pass("r. no other place takes the prize boxes raw into G.prize", !/\$\("prizeInput"\)\.value\|\|""\)\.trim\(\)/.test(host) && !/\$\("carryPrize"\)\.value\|\|""\)\.trim\(\)/.test(host));
})();

/* 12. A LONG WIZARD ROUND PRIZE DOES NOT STOP THE NEXT ROUND'S PRIZE (review-prizecap-48-7dec SHOULD 1). The setup wizard
   allows 80 characters a round prize. Start cuts the box to 48; fillRoundPrize only refills the box after the game when
   the box still holds the wizard's prize (pi.value===pi._round). Start must move _round to the cut prize, or round 2's
   prize never fills and round 2 is played for round 1's prize. The real startGame, fillRoundPrize and vp-setupuse.js. */
print("");
print("12. THE NEXT ROUND'S PRIZE FILLS AFTER A LONG ROUND PRIZE IS CUT");
(function(){
  var sg = grab("startGame", host), fr = grab("fillRoundPrize", host), cf = grab("musicalPrizeCap", host);
  var cmax = /var MUSICAL_PRIZE_MAX = (\d+);/.exec(host);
  var SU = readFile("venueplay/app/vp-setupuse.js");
  pass("a. startGame, fillRoundPrize, musicalPrizeCap and vp-setupuse.js are where this test lifts them from", !!sg && !!fr && !!cf && !!cmax && !!SU);
  if (!sg || !fr || !cf || !cmax || !SU) return;
  var win = {}; (new Function("window", SU))(win);
  var cap = new Function("var MUSICAL_PRIZE_MAX = " + cmax[1] + ";\n" + cf + "\nreturn musicalPrizeCap;")();
  var store = {}, ls = { getItem: function(k){ return store.hasOwnProperty(k) ? store[k] : null; }, setItem: function(k, v){ store[k] = String(v); } };
  function node(){ var n = { value: "", style: {}, children: [], focus: function(){}, select: function(){}, setAttribute: function(){}, addEventListener: function(){},
    appendChild: function(c){ n.children.push(c); c.parentNode = n; return c; }, insertBefore: function(c){ n.children.push(c); c.parentNode = n; return c; } }; return n; }
  var box = node(), parent = node(); parent.appendChild(box);
  var els = { prizeInput: box, playlistSel: node(), patternSel: node() };
  function $(id){ return els[id] || null; }
  var doc = { createElement: function(){ return node(); }, getElementById: function(id){ return els[id] || null; } };
  var R1 = "Meat tray and a $50 bar tab for the round one winner tonight", R2 = "A slab of beer and two movie tickets for round two winner";
  var G = { status: "setup", venueId: "v12", setupPrefs: { rounds: 2, prizes: [R1, R2] } }, began = 0, errs = [];
  var fill = new Function("$", "G", "window", "VPSetupUse", "localStorage", "document", fr + "\nreturn fillRoundPrize;")($, G, win, win.VPSetupUse, ls, doc);
  var start = new Function("$", "G", "libLoaded", "clearErrForAction", "playlistNameOf", "hostError", "beginRound", "setTimeout", "musicalPrizeCap",
    sg + "\nreturn startGame;")($, G, true, function(){}, function(){ return "Pub"; }, function(m){ errs.push(m); }, function(){ began++; }, function(){}, cap);
  pass("b. the two wizard prizes are 49 to 80 characters and differ after the cut (the case under test)", R1.length > 48 && R1.length <= 80 && R2.length > 48 && R2.length <= 80 && cap(R1) !== cap(R2));
  pass("b2. the cut keeps whole words: round 1 \"... round one\", round 2 \"... for round\" (a cut prize is not the box's wizard prize)", cap(R1) === "Meat tray and a $50 bar tab for the round one" && cap(R2) === "A slab of beer and two movie tickets for round", JSON.stringify([cap(R1), cap(R2)]));
  fill();
  pass("c. round 1: the box fills with the wizard's round 1 prize", box.value === R1, JSON.stringify(box.value));
  els.playlistSel.value = "p"; els.patternSel.value = "one";
  start();
  pass("d. Start round 1 plays for the cut round 1 prize and the box shows it", began === 1 && G.prize === cap(R1) && box.value === cap(R1), JSON.stringify(G.prize));
  // the game is won and ends: the round moves on (host.html, "that round's prize is won") and the console is back to setup
  win.VPSetupUse.round(ls, G.venueId, "musical").next(); G.status = "setup";
  fill();
  pass("e. after the game, round 2's wizard prize fills the box (not round 1's cut prize)", box.value === R2, JSON.stringify(box.value));
  start();
  pass("f. Start round 2 plays for the cut round 2 prize and the box shows it", began === 2 && G.prize === cap(R2) && box.value === cap(R2), JSON.stringify(G.prize));
  // CONTROL: a prize the host typed over the wizard's is never replaced by the next round's
  for (var k in store) delete store[k];
  G.status = "setup"; box.value = ""; box._round = undefined; fill();
  box.value = "Host typed prize"; start();
  win.VPSetupUse.round(ls, G.venueId, "musical").next(); G.status = "setup"; fill();
  pass("g. CONTROL: a prize the host typed stays in the box after the game", box.value === "Host typed prize", JSON.stringify(box.value));
  // CONTROL 2: a LONG prize picked with a prize button (_round null, as the button's own handler sets it) is cut by Start;
  // the box must keep that cut prize after the game, round 2's wizard prize must NOT overwrite it
  var P60 = "Voucher for the whole table plus a bottle of bubbly tonight!";
  for (var k2 in store) delete store[k2];
  G.status = "setup"; box.value = ""; box._round = undefined; fill();
  box.value = P60; box._round = null;
  start();
  pass("h. a button-picked 60-character prize is cut to 48 by Start and the box shows the cut", P60.length === 60 && G.prize === cap(P60) && cap(P60).length <= 48 && box.value === cap(P60) && box._round === null, JSON.stringify(box.value) + " " + JSON.stringify(box._round));
  pass("h2. that cut is back to the last whole word (\"... a bottle\", not \"... bubb\" or \"... bottle of\")", cap(P60) === "Voucher for the whole table plus a bottle", JSON.stringify(cap(P60)));
  win.VPSetupUse.round(ls, G.venueId, "musical").next(); G.status = "setup"; fill();
  pass("i. CONTROL: after the game the box still holds the cut button-picked prize, round 2's wizard prize does not overwrite it", box.value === cap(P60) && box.value !== R2, JSON.stringify(box.value));
})();

print("");
print(bad ? ("  " + bad + " FAILED") : ("ALL " + ran + " CHECKS PASSED"));
if (bad) throw new Error(bad + " failed");
