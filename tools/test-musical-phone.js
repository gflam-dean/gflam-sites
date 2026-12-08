/* THE MUSICAL BINGO PHONE, RUN, not read. From the audit of 27 Sep 2026.

   3. The phone's channel ignored CLOSED and never set subscribed back to false, so after a drop
      the dot stayed green and join and BINGO went into a dead socket. Now a drop queues, shows
      Reconnecting, rebuilds the channel with a backoff, and says a pending BINGO again when it
      is back.
   4. The player's NAME was kept in sessionStorage while pid and token were in localStorage.
      iOS discards a backgrounded tab, sessionStorage goes with it, and connect() only restores a
      player holding BOTH a name and a token, so the punter was asked for their name mid-song.

   The functions are lifted out of the page that ships and run against fakes.

   Run: jsc tools/test-musical-phone.js   (from the repo root) */
var bad = 0, ran = 0;
function pass(n, c, why){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (c || !why ? "" : "   " + why)); if(!c) bad++; }
var play = readFile("venueplay/app/musical/play.html");
pass("the musical phone page is readable", !!play && play.length > 20000);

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
var PUBF = new Function(grab("vpPubSha", play) + "\n" + grab("vpPublicId", play) + "\nreturn function (dev) { deviceId = function () { return dev; }; return vpPublicId(); }; var deviceId;")();   // A1: the room hears the public id
function fakeStore(){ var d = {}; return { getItem: function(k){ return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
  setItem: function(k, v){ d[k] = String(v); }, removeItem: function(k){ delete d[k]; }, clear: function(){ d = {}; } }; }
function els(){ var m = {}; return function(id){ if (!m[id]) m[id] = { textContent: "", classList: { on: false, add: function(){ this.on = true; }, remove: function(){ this.on = false; } } }; return m[id]; }; }

print("");
print("3. A DROPPED CHANNEL IS NOTICED, REBUILT, AND A BINGO IS SAID AGAIN");
(function(){
  var a = play.indexOf("  var chRetryT=null, chTries=0;");
  var SRC = a > 0 ? grab("openChannel", play.slice(a)) : "";
  pass("the phone's channel code is where the test expects it", !!SRC);
  var send = grab("send", play), flush = grab("flushQueue", play);
  pass("send and flushQueue are lifted from the page", !!send && !!flush);
  var timers = [], tid = 0, chans = [], sent = [], fetched = 0;
  var client = { channel: function(name){ var c = { name: name, on: function(){ return c; }, subscribe: function(cb){ c.cb = cb; return c; },
                   send: function(m){ if (c.dead) return; sent.push(m.payload); } }; chans.push(c); return c; },
                 removeChannel: function(c){ c.dead = true; if (c && c.cb) c.cb("CLOSED"); } };
  var P = { room: "ABC123", pid: "pid1", name: "Sam", joined: true, claimPending: false, claimId: "", claimMsg: null, won: false, ended: false };
  var $ = els();
  var env = { client: client, P: P, $: $, window: {}, fetchCard: function(){ fetched++; }, onMsg: function(){}, deviceId: function(){ return "devsam000001"; },
              setTimeout: function(fn, ms){ var t = { fn: fn, ms: ms, id: ++tid }; timers.push(t); return t.id; },
              clearTimeout: function(id){ timers = timers.filter(function(t){ return t.id !== id; }); } };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), "var ch=null, subscribed=false, sendQueue=[];" + send + flush + "var chRetryT=null, chTries=0;" + SRC +
    grab("vpPubSha", play) + grab("vpPublicId", play) + "; return { open: openChannel, send: send, cur: function(){ return ch; }, sub: function(){ return subscribed; }, q: function(){ return sendQueue; } };")).apply(null, names.map(function(k){ return env[k]; }));
  function fire(){ var t = timers.slice(); timers = []; t.forEach(function(x){ x.fn(); }); }

  api.open("ABC123"); api.cur().cb("SUBSCRIBED");
  pass("connected: the words say Connected (no dot: row 276), and the seat is announced", $("statusText").textContent === "Connected" && SRC.indexOf("statusDot") < 0 && sent.some(function(m){ return m.t === "join"; }));
  /* Live play test, 24 Oct 2026: the console counted one phone twice (its bingo page and its musical
     page), because the musical join carried no device id to tell them apart by. */
  pass("the seat announcement carries this browser's PUBLIC id (never the device id), the one the bingo page sends", sent.some(function(m){ return m.t === "join" && m.did === PUBF("devsam000001"); }), JSON.stringify(sent));
  var first = api.cur(); sent.length = 0;
  first.dead = true; first.cb("CLOSED");
  pass("CLOSED is a drop: the phone stops sending into the dead socket", api.sub() === false);
  pass("...and it says Reconnecting", $("statusText").textContent === "Reconnecting");
  api.send({ t: "join", pid: "pid1", name: "Sam" });
  pass("a send while it is down is queued, not lost", api.q().length === 1 && sent.length === 0);
  var waits = timers.map(function(t){ return t.ms; });
  pass("a rebuild is booked with a backoff", waits.length === 1 && waits[0] >= 2000, JSON.stringify(waits));
  first.cb("CLOSED");
  pass("a second CLOSED does not book a second rebuild", timers.length === 1);
  fire();
  pass("the rebuild really opens a fresh channel", chans.length === 2 && api.cur() !== first);
  first.cb("SUBSCRIBED");
  pass("the old channel speaking up afterwards is ignored", api.sub() === false);
  P.claimPending = true; P.claimId = "claim-1"; P.claimMsg = { t: "claim", claim_id: "claim-1", pid: "pid1", name: "Sam" };
  api.cur().cb("SUBSCRIBED");
  pass("back: the queued send goes out", sent.some(function(m){ return m.t === "join"; }) && api.q().length === 0);
  pass("...and the BINGO still waiting on the host is said again", sent.filter(function(m){ return m.t === "claim" && m.claim_id === "claim-1"; }).length === 1, JSON.stringify(sent));
  pass("...and it says Connected again", $("statusText").textContent === "Connected" && api.sub() === true);

  sent.length = 0; P.claimPending = false;
  api.cur().cb("TIMED_OUT");
  var cur = api.cur(), before = chans.length;
  cur.cb("SUBSCRIBED"); fire();
  pass("a blip that heals by itself cancels the rebuild, so the working channel is kept", chans.length === before && api.cur() === cur);
  pass("no pending claim, nothing claimed again", !sent.some(function(m){ return m.t === "claim"; }));
  P.claimPending = true; P.won = true; sent.length = 0;
  api.cur().cb("CHANNEL_ERROR"); fire(); api.cur().cb("SUBSCRIBED");
  pass("a claim already decided is not said again", !sent.some(function(m){ return m.t === "claim"; }));
  timers = [];
  for (var k = 0; k < 8; k++){ api.cur().cb("CHANNEL_ERROR"); var w = timers.length ? timers[0].ms : 0; fire(); }
  pass("the backoff tops out at 30 seconds", w === 30000, String(w));
  pass("pressBingo keeps the claim so a reconnect can say it", play.indexOf("P.claimMsg={ t:\"claim\", claim_id:r.claim_id") > 0 && play.indexOf("send(P.claimMsg);") > 0);
})();

print("");
print("3a. WITH THE SHARED HELPER LOADED (as the page ships since 2 Nov 2026): the same drop, rebuilt by /app/vp-channel.js, and the moment the signal returns");
(function(){
  var a = play.indexOf("  var chRetryT=null, chTries=0;");
  var SRC = a > 0 ? grab("openChannel", play.slice(a)) : "";
  var send = grab("send", play), flush = grab("flushQueue", play);
  pass("the page loads /app/vp-channel.js", /<script src="\/app\/vp-channel\.js"><\/script>/.test(play));
  pass("and gives its client the quicker socket", play.indexOf("supabase.createClient(SUPA_URL, SUPA_ANON, (window.VPChannel && VPChannel.phoneOptions) ? VPChannel.phoneOptions() : undefined)") > 0);
  var timers = [], tid = 0, chans = [], sent = [], listeners = {};
  function st(fn, ms){ var t = { fn: fn, ms: ms, id: ++tid }; timers.push(t); return t.id; }
  function ct(id){ timers = timers.filter(function(t){ return t.id !== id; }); }
  var hwin = { console: { log: function(){} }, document: { visibilityState: "visible", addEventListener: function(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); } },
               addEventListener: function(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); } };
  var H = (new Function("window", "setTimeout", "clearTimeout", readFile("venueplay/app/vp-channel.js") + "\nreturn window.VPChannel;"))(hwin, st, ct);
  var client = { channel: function(name){ var c = { name: name, on: function(){ return c; }, subscribe: function(cb){ c.cb = cb; return c; },
                   send: function(m){ if (c.dead) return; sent.push(m.payload); } }; chans.push(c); return c; },
                 removeChannel: function(c){ c.dead = true; if (c && c.cb) c.cb("CLOSED"); } };
  var P = { room: "ABC123", pid: "pid1", name: "Sam", joined: true, claimPending: false, claimId: "", claimMsg: null, won: false, ended: false };
  var $ = els();
  var env = { client: client, P: P, $: $, window: { VPChannel: H }, fetchCard: function(){}, onMsg: function(){}, deviceId: function(){ return "devsam000001"; },
              setTimeout: st, clearTimeout: ct };
  var names = Object.keys(env);
  var api = (new Function(names.join(","), "var ch=null, subscribed=false, sendQueue=[];" + send + flush + "var chRetryT=null, chTries=0;" + SRC +
    grab("vpPubSha", play) + grab("vpPublicId", play) + "; return { open: openChannel, send: send, cur: function(){ return ch && ch.current ? ch.current() : ch; }, kept: function(){ return ch; }, sub: function(){ return subscribed; } };")).apply(null, names.map(function(k){ return env[k]; }));
  api.open("ABC123");
  pass("the channel is the helper's kept channel, not a bare one", !!(api.kept() && api.kept().poke));
  api.cur().cb("SUBSCRIBED");
  pass("connected: it says Connected (no dot: row 276), and the seat is announced", $("statusText").textContent === "Connected" && sent.some(function(m){ return m.t === "join"; }));
  var first = api.cur(); sent.length = 0;
  first.cb("CLOSED");
  pass("a drop says Reconnecting and books ONE rebuild (the helper's, not the page's own)", $("statusText").textContent === "Reconnecting" && timers.length === 1 && api.sub() === false, JSON.stringify(timers.map(function(t){ return t.ms; })));
  P.claimPending = true; P.claimId = "claim-1"; P.claimMsg = { t: "claim", claim_id: "claim-1", pid: "pid1", name: "Sam" };
  (listeners.online || []).forEach(function(f){ f({}); });
  pass("the signal comes back: the rebuild runs NOW, not when its timer says", chans.length === 2 && timers.length === 0, chans.length + " channels, " + timers.length + " timers");
  api.cur().cb("SUBSCRIBED");
  pass("back: the seat is announced again and the waiting BINGO is said again", sent.some(function(m){ return m.t === "join"; }) && sent.filter(function(m){ return m.t === "claim"; }).length === 1, JSON.stringify(sent));
  first.cb("SUBSCRIBED");
  pass("the replaced channel speaking up later is history", api.cur() !== first && chans.length === 2);
  var k = api.kept(); api.open("ABC123");
  pass("opening again hangs the old kept channel up for good (no rebuild of it after this)", api.kept() !== k && (k.retrying ? !k.retrying() : true));
})();

print("");
print("3b. SOMEONE ELSE'S WIN READS AS A SENTENCE (live play test, 24 Oct 2026)");
(function(){
  /* The other phone read "PHONE SAM WON / took this one." The real onMsg runs the winner message. */
  var fn = grab("onMsg", play);
  pass("onMsg is lifted from the page", !!fn);
  var $ = els(), routed = 0, sent = [];
  var P = { pid: "pid-jo", joined: true, won: false, ended: false, cells: [1] };
  /* window: onMsg asks window.VPSting for the start-of-game show (1 Nov 2026); none is loaded here. */
  /* hideBingoNote: the note on the BINGO button goes when a game starts or someone wins (3 Nov 2026). */
  var noteHidden = 0;
  var api = (new Function("P", "$", "send", "deviceId", "fetchCard", "route", "celebrate", "closePlayedSheet", "window", "hideBingoNote",
    fn + grab("vpPubSha", play) + grab("vpPublicId", play) + "; return onMsg;"))(P, $, function(m){ sent.push(m); }, function(){ return "devjo0000001"; }, function(){}, function(){ routed++; }, function(){}, function(){}, {}, function(){ noteHidden++; });
  api({ t: "winner", pid: "pid-sam", name: "Phone Sam" });
  pass("the losing phone names the winner, then the page says \"took this one.\" (no \"won\" in front of it)", P.ended === true && $("lostName").textContent === "Phone Sam", $("lostName").textContent);
  /* The new look (Dean, 3 Nov 2026): NOT THIS TIME, then "<name> won the meat tray." (the prize as typed), or "<name>
     took this one." with no prize set. route() writes the words after the name. */
  pass("the line under it is the one that says what happened", /<span id="lostName">Someone<\/span> <span id="lostWhat">took this one\.<\/span>/.test(play) &&
       /var pz=noPrize\(P\.prize\)\.trim\(\), lw=\$\("lostWhat"\);\n\s*if\(lw\) lw\.textContent = pz \? \("won the "/.test(play));
  pass("someone else's win also clears the note on the BINGO button", noteHidden === 1, noteHidden);
  api({ t: "rollcall" });
  pass("a rollcall answer carries the public id too", sent.length === 1 && sent[0].t === "join" && sent[0].did === PUBF("devjo0000001"), JSON.stringify(sent));
})();

print("");
print("4. A DISCARDED TAB COMES BACK AS THE SAME PLAYER, WITHOUT BEING ASKED FOR A NAME");
(function(){
  var fns = ["loadPid", "savePid", "loadName", "saveName", "loadToken", "saveToken", "shareToken", "loadSess", "saveSess", "siblingIdentity", "connect"].map(function(n){ return grab(n, play); });
  pass("the identity functions and connect() are lifted from the page", fns.every(Boolean));
  fns.unshift('var OWN_TOKEN_KEY="vp-mtoken-";');   // shareToken writes this page's own key (14 Oct 2026)
  var local = fakeStore(), session = fakeStore();
  function boot(){
    var P = { room: "", pid: "", name: "", joined: false, token: "", sessionId: "" };
    var routed = 0, info = 0;
    (new Function("localStorage", "sessionStorage", "P", "$", "window", "randId", "openChannel", "loadJoinInfo", "route", "VP_GAME_API", "checkStaleJoin",
      fns.join("\n") + "; return connect;"))(local, session, P, els(), {}, function(){ return "newpid"; }, function(){}, function(){ info++; }, function(){ routed++; }, "", function(){ return Promise.resolve(); })("ABC123");
    return { P: P, askedForName: info > 0 };
  }
  var s = (new Function("localStorage", "sessionStorage", fns.join("\n") + "; return { saveName: saveName, savePid: savePid, saveToken: saveToken };"))(local, session);
  s.savePid("ABC123", "pid-sam"); s.saveToken("ABC123", "tok-sam"); s.saveName("ABC123", "Sam");
  var r = boot();
  pass("a reload with the tab still alive: Sam is back in", r.P.joined === true && r.P.name === "Sam");
  session.clear();   // iOS discarded the backgrounded tab: sessionStorage is gone, localStorage is not
  r = boot();
  pass("after iOS discards the tab: the same pid and token", r.P.pid === "pid-sam" && r.P.token === "tok-sam");
  pass("...and the name, so Sam is back in without being asked for it mid-song", r.P.joined === true && r.P.name === "Sam" && !r.askedForName, JSON.stringify(r.P));
  local.clear(); session.clear(); session.setItem("vp-mname-ABC123", "Old"); local.setItem("vp-mtoken-ABC123", "tok-old");
  r = boot();
  pass("a name saved by the previous build (sessionStorage) is still read", r.P.joined === true && r.P.name === "Old");
  local.clear(); session.clear();
  r = boot();
  pass("control: a phone that never joined is asked for a name", r.P.joined === false && r.askedForName);
})();

print("");
print("7. MUSICAL BINGO IS NOT BINGO: THE CLAIM BUTTON SAYS WHAT THE PLAYER HAS (Dean, 3 Nov 2026)");
(function(){
  var a = play.indexOf("  var CLAIM_WORDS=");
  var words = a > 0 ? play.slice(a, play.indexOf("\n", a)) : "";
  var cw = grab("claimWords", play), set = grab("setClaimWords", play), rc = grab("renderCard", play);
  pass("CLAIM_WORDS, claimWords and setClaimWords are lifted from the page", !!words && !!cw && !!set);
  var btn = { textContent: "" };
  var P = { pattern: "one" }, $ = function(id){ return id === "bingoBtn" ? btn : null; };
  var say = (function(){ return (new Function("P", "$", "btn", words + "\n" + cw + "\n" + set + "\nreturn function(p){ P.pattern=p; setClaimWords(); return btn.textContent; };"))(P, $, btn); })();
  pass("one line: \"I've got a line\"", say("one") === "I've got a line", btn.textContent);
  pass("two lines: \"I've got two lines\"", say("two") === "I've got two lines", btn.textContent);
  pass("four corners: \"I've got four corners\"", say("corners") === "I've got four corners", btn.textContent);
  pass("full house: \"Full house\"", say("full") === "Full house", btn.textContent);
  pass("a progressive round's new pattern changes the words (two lines, then full house)", say("two") === "I've got two lines" && say("full") === "Full house");
  pass("no pattern ever makes the musical button say BINGO", ["one", "two", "corners", "full", "", "odd"].every(function(p){ return !/bingo/i.test(say(p)); }));
  pass("renderCard puts the words on the button every time it draws the card", /\bsetClaimWords\(\);/.test(rc));
  var mk = /<button[^>]*id="bingoBtn"[^>]*>([^<]*)</.exec(play);
  pass("the button as the page ships it says \"I've got a line\", never BINGO!", !!mk && mk[1] === "I've got a line", mk && mk[1]);
  pass("no message on the musical phone tells the player to hit or try BINGO", !/(Hit|Try|tap) BINGO|BINGO sent/.test(play.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "")));
  var num = readFile("venueplay/play.html"), nb = /<button[^>]*id="bingoBtn"[^>]*>([^<]*)</.exec(num || "");
  // number bingo's new look (a9260bbb, Dean 3 Nov) moved its claim words to the pattern too; the control is now that /play keeps its OWN button
  pass("CONTROL: number bingo (/play) keeps its own claim button (pattern words since its new look)", !!nb && /^(BINGO!|I&#39;ve got a line)$/.test(nb[1]), nb && nb[1]);
})();

/* 6. NO PRIZE IS NO PRIZE ON THE PHONE (Jobs row 1141 follow-up, 5 Dec 2026). The independent re-check found the gap: the
   console creates the game on the Worker with the prize box as typed, so a round the setup wizard set for no prize is stored
   as "No prize this round"; a phone that joined late or reloaded read it back (applySnap) and showed "One line across for
   No prize this round" on the strip, the header and the win card, because the phone only knew "the prize". Now one noPrize()
   with the walls' rule, word for word, and every place the phone takes in or shows a prize asks it. Each kind of prize is run
   through the real functions: join/reload, the three messages, the header, the strip, the win card, the other phone's line
   and the lobby. Run after section 5 (its promise), so it prints last. */
function section6(){
  print("");
  print("6. NO PRIZE IS NO PRIZE ON THE PHONE, HOWEVER THE PHONE HEARD IT (join, reload, state, started, carry-on)");
  var np = grab("noPrize", play);
  pass("noPrize is lifted from the page", !!np);
  var body = function (t, n) { var x = grab(n, t); return x.slice(x.indexOf("{")) + "\n"; };
  var rule = body(readFile("venueplay/app/musical/screen.html"), "shownPrize");
  var others = [["venueplay/tv.html", "shownPrize"], ["venueplay/app/index.html", "wallPrize"], ["venueplay/app/musical/host.html", "wallPrize"]].map(function (x) { return body(readFile(x[0]), x[1]); });
  pass("the phone's noPrize is the same rule, word for word, as musical/screen.html shownPrize, tv.html shownPrize, app/index.html wallPrize and musical/host.html wallPrize",
       rule.length > 60 && body(play, "noPrize") === rule && others.every(function (o) { return o === rule; }) && /t==="no prize" \|\| t==="no prize this round"/.test(rule), body(play, "noPrize"));
  var LONG = "Two nights for two at the Hotel on the hill with breakfast, dinner on the Saturday and a late checkout on the Sunday morning";
  var KINDS = [
    { k: "the phone's own start \"the prize\"", p: "the prize", none: true },
    { k: "\" The Prize \" (another case, spaces)", p: " The Prize ", none: true },
    { k: "empty", p: "", none: true },
    { k: "the wizard's ticked box \"No prize\"", p: "No prize", none: true },
    { k: "a round for no prize \"No prize this round\"", p: "No prize this round", none: true },
    { k: "\" no  PRIZE   this ROUND \" (another case, spaces)", p: " no  PRIZE   this ROUND ", none: true },
    { k: "a real prize \"Meat tray\"", p: "Meat tray" },
    { k: "\"the prize fund\" (has the words, is a prize)", p: "the prize fund" },
    { k: "\"No prize needed bar tab\" (starts with the words, is a prize)", p: "No prize needed bar tab" },
    { k: "accents \"Café voucher, crème brûlée\"", p: "Café voucher, crème brûlée" },
    { k: "a long prize", p: LONG }
  ];
  /* the page's functions, lifted and run on one fake P and fake elements */
  var fns = ["noPrize", "paintRow2", "prizeText", "applySnap"].map(function (n) { return grab(n, play); });
  pass("paintRow2, prizeText and applySnap are lifted from the page", fns.every(Boolean));
  var mk = function () {
    var e = {}; var $ = function (id) { return e[id] || (e[id] = { textContent: "", innerHTML: "", hidden: true, classList: { add: function(){}, remove: function(){}, toggle: function(){}, contains: function(){ return false; } } }); };
    var P = { pattern: "one", prize: "the prize" };
    var api = (new Function("P", "$", "PATTERN_NAMES", "PAT_FROM_WORKER", "esc", "saveSess",
      fns.join("\n") + "; return { row2: paintRow2, strip: prizeText, snap: applySnap, np: noPrize };"))(P, $, { one: "One line across" }, { one_line: "one" },
      function (x) { return String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }, function(){});
    return { P: P, $: $, api: api };
  };
  /* the three messages: the lines in onMsg that take a prize, each run as written */
  var msgLines = play.match(/if\(typeof m\.prize==="string"\) P\.prize=[^;]*;/g) || [];
  pass("the state, started and carry-on messages all take the prize through noPrize (three places, none raw)",
       msgLines.length === 3 && msgLines.every(function (l) { return l === 'if(typeof m.prize==="string") P.prize=noPrize(m.prize);'; }), JSON.stringify(msgLines));
  pass("join and reload (applySnap) take the Worker's stored prize through noPrize",
       /if\(typeof g\.prize==="string" && g\.prize\) P\.prize=noPrize\(g\.prize\);/.test(play) && !/P\.prize=g\.prize\b/.test(play));
  pass("the win card, the other phone's line and the lobby ask noPrize; nothing on the phone checks \"the prize\" by itself any more",
       /\$\("wonPrize"\)\.textContent=noPrize\(P\.prize\);/.test(play) && /var pz=noPrize\(P\.prize\)\.trim\(\), lw=\$\("lostWhat"\);/.test(play) &&
       /me:"musical", prize:noPrize\(P\.prize\),/.test(play) && !/==="the prize"|!=="the prize"/.test(play.replace(/function noPrize\(p\)\{[\s\S]*?\n  \}/, "")));
  var onMsgLine = new Function("P", "m", "noPrize", msgLines[0] || "");
  var lostLine = (play.match(/var pz=noPrize\(P\.prize\)\.trim\(\), lw=\$\("lostWhat"\);\n\s*if\(lw\) lw\.textContent = [^;]*;/) || [""])[0];
  var lost = new Function("P", "$", "noPrize", lostLine);
  KINDS.forEach(function (c) {
    var want = c.none ? "" : c.p, w = mk();
    /* join or reload: the Worker's stored prize */
    w.api.snap({ session_id: "s1", game: { format: "musical_bingo", game_id: "g1", pattern: "one_line", prize: c.p } });
    w.api.row2(true);
    var strip = w.api.strip();
    pass("join/reload, " + c.k + ": " + (c.none ? "no prize in the header, the strip says \"One line across wins this round\"" : "the prize exactly as typed in the header and the strip"),
         c.none ? (w.$("hdrPrize").textContent === "" && strip === "One line across wins this round" && !/no prize|the prize/i.test(strip))
                : (w.$("hdrPrize").textContent === c.p.trim() && strip === "One line across for <b>" + w.api.np(c.p).trim().replace(/&/g, "&amp;") + "</b>"),
         JSON.stringify([w.P.prize, w.$("hdrPrize").textContent, strip]));
    /* a message (state / started / carry-on), then the win card and the other phone's line, on the same raw prize */
    var P2 = { prize: "Meat tray" }; onMsgLine(P2, { prize: c.p }, w.api.np);
    var $3 = {}; var g3 = function (id) { return $3[id] || ($3[id] = { textContent: "" }); };
    lost({ prize: c.p }, g3, w.api.np);
    pass("a message, the win card, the other phone's line and the lobby, " + c.k + ": " + (c.none ? "no prize anywhere (\"took this one.\")" : "the prize as typed"),
         P2.prize === want && w.api.np(c.p) === want &&
         (c.none ? g3("lostWhat").textContent === "took this one." : g3("lostWhat").textContent === "won the " + c.p.trim().charAt(0).toLowerCase() + c.p.trim().slice(1) + "."),
         JSON.stringify([P2.prize, g3("lostWhat").textContent]));
  });
  /* a stored prize that is NOT no prize never overwrites a real prize with "" by accident: an empty stored prize leaves the phone's own */
  var w0 = mk(); w0.P.prize = "Meat tray"; w0.api.snap({ game: { format: "musical_bingo", prize: "" } });
  pass("CONTROL: a game with no stored prize at all leaves the prize the phone already had (as before)", w0.P.prize === "Meat tray", w0.P.prize);
}

print("");
print("5. LAST WEEK'S TOKEN IS NOT THIS WEEK'S NIGHT");
(function(){
  var fns = ["loadToken", "saveToken", "shareToken", "loadSess", "saveSess", "ensureJoined", "dropStaleJoin", "rejoinNow", "checkStaleJoin", "vpHeldTokens", "connect"].map(function(n){ return grab(n, play); });
  pass("dropStaleJoin, rejoinNow and checkStaleJoin are lifted from the page", fns.every(Boolean));
  fns.unshift('var OWN_TOKEN_KEY="vp-mtoken-";');   // shareToken writes this page's own key (14 Oct 2026)
  pass("connect() checks the saved night the moment it decides the phone is joined", /P\.joined=true; checkStaleJoin\(\);/.test(play));
  pass("the started event checks it before fetching a card", /checkStaleJoin\(\)\.then\(fetchCard\)/.test(play));
  function run(snapStatus){
    var local = fakeStore(); local.setItem("vp-mtoken-ABC123", "tok-old"); local.setItem("vp-msess-ABC123", "sess-old"); local.setItem("vp-mname-ABC123", "Sam"); local.setItem("vp-mpid-ABC123", "pid-sam");
    var P = { room: "ABC123", pid: "pid-sam", name: "Sam", joined: true, token: "tok-old", sessionId: "sess-old", capture: null };
    var joins = [], snaps = [];
    var fetchF = function(u){ snaps.push(u); return Promise.resolve({ ok: true, json: function(){ return Promise.resolve({ status: snapStatus, session_id: "sess-old" }); } }); };
    var post = function(path, body){ joins.push({ path: path, body: body }); return Promise.resolve({ token: "tok-new", snapshot: { session_id: "sess-new", status: "lobby" } }); };
    var applied = [];
    var api = (new Function("localStorage", "P", "fetch", "playerPost", "applySnap", "deviceId", "VP_GAME_API",
      "var _rejoining=false;\n" + fns.slice(0, -1).join("\n") + "; return { check: checkStaleJoin };"))(local, P, fetchF, post, function(s){ applied.push(s); P.sessionId = s.session_id; }, function(){ return P.pid; }, "https://w");
    return api.check().then(function(){ return { P: P, joins: joins, snaps: snaps, local: local, applied: applied }; });
  }
  return run("finished").then(function(r){
    pass("the saved night is asked about", r.snaps.length === 1 && /snapshot\?session=sess-old/.test(r.snaps[0]));
    pass("a finished night: the old token and session are dropped from storage", r.local.getItem("vp-mtoken-ABC123") !== "tok-old" && r.local.getItem("vp-msess-ABC123") !== "sess-old");
    pass("...and the phone re-joins as the SAME player (same pid, same name)", r.joins.length === 1 && r.joins[0].path === "/join" && r.joins[0].body.pid === "pid-sam" && r.joins[0].body.name === "Sam", JSON.stringify(r.joins));
    pass("...and now holds tonight's token and session", r.P.token === "tok-new" && r.P.sessionId === "sess-new");
    return run("running");
  }).then(function(r){
    pass("control: a night still on keeps the token and does not re-join", r.joins.length === 0 && r.P.token === "tok-old" && r.local.getItem("vp-mtoken-ABC123") === "tok-old");
  });
})().then(function(){
  section6();
  print("");
  print(bad ? ("  " + bad + " FAILED") : ("ALL " + ran + " CHECKS PASSED"));
  if (bad) throw new Error(bad + " failed");
});
if (false) {
print(bad ? ("  " + bad + " FAILED") : ("ALL " + ran + " CHECKS PASSED"));
if (bad) throw new Error(bad + " failed");
}
