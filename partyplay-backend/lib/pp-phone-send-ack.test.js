/* "LOCKED IN" HAS TO MEAN IT LEFT THE PHONE (audit A3, 30 Nov 2026).

   builds/partyplay-audit-798-26nov.md, A3: a guest's phone that dropped its connection
   mid-question changed nothing on screen. The guest tapped, read "Locked in. Watch the big
   screen.", and the answer may never have left the phone. phoneSend() threw the send result
   away, and the status handler (rightly) never replaces a live question.

   Now the phone's channel asks the room to confirm each send (broadcast ack), a send that
   comes back "error" or "timed out" puts up "That did not send" with a Send again button, it
   goes again by itself when the channel is back, and it is dropped once its question is over.
   A drop of more than two seconds mid-game adds a "Reconnecting" bar ABOVE the question.

   This RUNS connect(), hangUp(), phoneSend() and the bar functions out of play.html against a
   fake supabase channel whose send() answers the way supabase-js 2.118 does with ack on
   ("ok", "error", "timed out"), and a fake bar element. The real-device half (how long iOS
   keeps the socket after screen off) cannot be checked here.

   Run: jsc partyplay-backend/lib/pp-phone-send-ack.test.js
*/
var bad = 0, ran = 0;
function pass(n, c, extra) {
  if (typeof c !== "boolean") throw new Error("condition must be a boolean for " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (extra ? "   " + extra : "")); if (!c) bad++;
}
function find(rel) {
  var tries = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 500) return t; } catch (e) {}
  }
  throw new Error("cannot find " + rel);
}
function lift(src, name) {
  var m = new RegExp("function\\s+" + name + "\\s*\\(").exec(src);
  if (!m) return null;
  var i = src.indexOf("{", m.index), d = 0;
  for (var j = i; j < src.length; j++) {
    if (src[j] === "{") d++;
    else if (src[j] === "}") { d--; if (!d) return src.slice(m.index, j + 1); }
  }
  return null;
}
var PLAY = find("partyplay/play.html");

/* A channel that behaves like supabase-js: send() returns a promise for the room's answer. */
var made = [], nextAnswer = "ok";
function fakeClient() {
  return { channel: function (name, opts) {
    var c = { name: name, opts: opts, handlers: [], status: null, sent: [], gone: false,
      on: function (a, b, cb) { this.handlers.push(cb); return this; },
      subscribe: function (cb) { this.status = cb; return this; },
      unsubscribe: function () { this.gone = true; if (this.status) this.status("CLOSED"); },
      send: function (m) { this.sent.push(m.payload); var a = nextAnswer; return Promise.resolve(a); },
      say: function (p) { this.handlers.forEach(function (h) { h({ payload: p }); }); } };
    made.push(c); return c;
  } };
}
var supabase = { createClient: fakeClient };
eval(find("partyplay/lib/pp-config.js"));
var PPConfig = globalThis.PPConfig;

/* The page around them. */
var bar = { hidden: true, className: "ppconn", innerHTML: "", attrs: {},
  getAttribute: function (k) { return this.attrs.hasOwnProperty(k) ? this.attrs[k] : null; },
  setAttribute: function (k, v) { this.attrs[k] = String(v); } };
function $(id) { return id === "ppConn" ? bar : null; }
var timers = [];
var now = 0;
function setTimeout(f, ms) { timers.push({ f: f, ms: ms, at: now + ms }); return timers.length; }
function advance(ms) {
  var end = now + ms;
  for (;;) {
    var due = timers.filter(function (x) { return x.f && x.at <= end; }).sort(function (a, b) { return a.at - b.at; })[0];
    if (!due) break;
    now = due.at; var f = due.f; due.f = null; f();
  }
  now = end;
}
function clearTimeout(id) { if (id && timers[id - 1]) timers[id - 1].f = null; }
function runTimers() { var t = timers; timers = []; t.forEach(function (x) { if (x.f) x.f(); }); }
var paints = [], msgs = [];
function waiting(n, how) { paints.push(how || "getting"); }
function onMsg(p) {
  msgs.push(p);
  if (p.t === "ask") { Q = { i: p.i, q: p.q, options: p.options, mine: null, correct: null }; }
  if (p.t === "result" && Q && Q.i === p.i) Q.correct = p.correct;
  if (p.t === "lobby") { Q = null; B = null; }
}
var Q = null, B = null, H = null, T = null, W = null, V = null, PH = null, CH = null, GW = null, GM = null;
var _ppLive = false, _ppChannel = null, window = {}, _sendChain = Promise.resolve();
var _ppFailed = [], _ppConnLost = false, _ppLostT = null;
var SUPA_URL = "https://x", SUPA_ANON = "k";
function load() { return { code: "ABS3KM", nickname: "Sam" }; }

var names = ["hangUp", "connect", "phoneSend", "myId", "onGameScreen", "gameNow", "stillOpen",
             "sendFailed", "resendFailed", "connDropped", "connBack", "connPaint"];
var src = names.map(function (n) { return lift(PLAY, n); });
pass("connect, phoneSend and the bar functions came out of play.html", src.every(Boolean),
     names.filter(function (n, i) { return !src[i]; }).join(", "));
eval(src.join("\n"));
var noResend = /\n  var NO_RESEND = \{[^}]*\};/.exec(PLAY);
pass("the NO_RESEND table came out of play.html", !!noResend);
eval(noResend ? noResend[0] : "var NO_RESEND = {};");

function answers(ch) { return ch.sent.filter(function (m) { return m.t === "answer"; }); }

print("== the channel asks the room to confirm each send ==");
connect("ABS3KM", "Sam");
var ch = made[made.length - 1];
pass("the phone's channel has broadcast ack on (and still does not hear itself)",
     !!(ch.opts && ch.opts.config && ch.opts.config.broadcast && ch.opts.config.broadcast.ack === true &&
        ch.opts.config.broadcast.self === false), JSON.stringify(ch.opts));
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("control: connected, no bar", bar.hidden === true);

print("== a send the room confirms changes nothing ==");
ch.say({ t: "ask", i: 0, q: "Capital of France?", options: ["Paris", "Rome"] });
Q.mine = "Paris";
var r1 = null;
window._ppSend({ t: "answer", name: "Sam", i: 0, answer: "Paris" }).then(function (r) { r1 = r; });
drainMicrotasks();
pass("_ppSend answers with the room's word", r1 === "ok", String(r1));
pass("a confirmed answer puts up no bar", bar.hidden === true);

print("== a send that never got there says so ==");
ch.say({ t: "ask", i: 1, q: "Two plus two?", options: ["4", "5"] });
Q.mine = "4"; nextAnswer = "timed out";
window._ppSend({ t: "answer", name: "Sam", i: 1, answer: "4" }); drainMicrotasks();
pass("a timed out answer puts up the bar", bar.hidden === false);
pass("the bar says it did not send and offers Send again",
     /That did not send\./.test(bar.innerHTML) && /id="ppResend"[^>]*>Send again</.test(bar.innerHTML), bar.innerHTML);
pass("the question is not replaced (no waiting screen painted)", paints.indexOf("lost") < 0, JSON.stringify(paints));
pass("Send again is a 44px button (CSS)", /\.ppconn button\{min-height:44px/.test(PLAY));
nextAnswer = "error";
var before = answers(ch).length;
resendFailed(); drainMicrotasks();
pass("Send again sends the SAME answer again", answers(ch).length === before + 1 &&
     answers(ch)[answers(ch).length - 1].answer === "4" && answers(ch)[answers(ch).length - 1].i === 1);
pass("an error the second time keeps the bar up (and one copy kept, not two)",
     bar.hidden === false && _ppFailed.length === 1, String(_ppFailed.length));
nextAnswer = "ok";
resendFailed(); drainMicrotasks();
pass("a confirmed resend takes the bar down", bar.hidden === true && _ppFailed.length === 0);

print("== a kept answer is never sent into the next question ==");
nextAnswer = "error";
window._ppSend({ t: "answer", name: "Sam", i: 1, answer: "4" }); drainMicrotasks();
pass("control: failed again, bar up", bar.hidden === false);
ch.say({ t: "result", i: 1, correct: "4" });
pass("once the answer is out the kept send is dropped and the bar goes", bar.hidden === true && _ppFailed.length === 0,
     String(_ppFailed.length));
ch.say({ t: "ask", i: 2, q: "Sky colour?", options: ["Blue", "Green"] });
window._ppSend({ t: "answer", name: "Sam", i: 2, answer: "Blue" }); drainMicrotasks();
ch.say({ t: "ask", i: 3, q: "Grass colour?", options: ["Blue", "Green"] });
pass("a new question drops the old question's kept send", _ppFailed.length === 0 && bar.hidden === true);
nextAnswer = "ok";

print("== a drop mid-question: Reconnecting above it, sent again when back ==");
Q.mine = "Green"; nextAnswer = "error";
window._ppSend({ t: "answer", name: "Sam", i: 3, answer: "Green" }); drainMicrotasks();
ch.status("CHANNEL_ERROR");
pass("the question stays (no waiting screen)", paints.indexOf("lost") < 0, JSON.stringify(paints));
nextAnswer = "ok";
var n3 = answers(ch).length;
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("the channel coming back sends the kept answer by itself", answers(ch).length > n3 &&
     answers(ch).slice(n3).some(function (m) { return m.i === 3 && m.answer === "Green"; }));
pass("and the bar goes", bar.hidden === true && _ppFailed.length === 0);
ch.status("CLOSED");
pass("a blip under two seconds shows nothing", bar.hidden === true);
runTimers();
pass("a drop past two seconds shows Reconnecting", bar.hidden === false && /Reconnecting/.test(bar.innerHTML) &&
     /\bwait\b/.test(bar.className), bar.innerHTML);
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("back again: the bar goes", bar.hidden === true);
ch.status("CLOSED"); ch.status("SUBSCRIBED"); runTimers();
pass("a blip that recovered inside two seconds never shows the bar", bar.hidden === true);

print("== a run of errors still shows Reconnecting two seconds after the first ==");
timers = []; _ppConnLost = false; _ppLostT = null;
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("control: connected, no bar", bar.hidden === true);
for (var e1 = 0; e1 < 3; e1++) { ch.status("CHANNEL_ERROR"); advance(500); }
pass("errors every half second: nothing yet at 1.5 s", bar.hidden === true);
ch.status("CHANNEL_ERROR"); advance(500);
pass("errors every half second: the bar shows at 2 s", bar.hidden === false && /Reconnecting/.test(bar.innerHTML), bar.innerHTML);
for (var e2 = 0; e2 < 4; e2++) { ch.status("TIMED_OUT"); advance(500); }
pass("more errors while it is up keep the bar up", bar.hidden === false);
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("back again: the bar goes", bar.hidden === true);
ch.status("CHANNEL_ERROR"); advance(900); ch.status("CHANNEL_ERROR"); advance(900);
ch.status("SUBSCRIBED"); drainMicrotasks(); advance(5000);
pass("one drop with errors that recovers before 2 s never shows the bar", bar.hidden === true);
ch.status("CLOSED"); advance(2100);
pass("a second, separate drop shows the bar again", bar.hidden === false);
ch.status("SUBSCRIBED"); drainMicrotasks();
ch.status("CLOSED"); advance(1000); ch.status("CLOSED"); advance(1000);
pass("a third drop shows it too, counted from its own first error", bar.hidden === false);
ch.status("SUBSCRIBED"); drainMicrotasks();

print("== off a game, the waiting screen speaks for itself ==");
ch.say({ t: "lobby" });
ch.status("CLOSED"); runTimers();
pass("on the waiting screen the old Lost the connection is painted, not the bar",
     paints[paints.length - 1] === "lost" && bar.hidden === true, JSON.stringify(paints) + " " + bar.hidden);
ch.status("SUBSCRIBED"); drainMicrotasks();

print("== every game keeps its screen, and sends the host does not de-duplicate are not resent ==");
ch.say({ t: "lobby" }); paints = [];
PH = { i: 0, q: "Who is this?", options: ["Ann", "Bo"], mine: null, correct: null };
ch.status("CLOSED"); runTimers();
pass("a drop on guess the photo keeps the photo question (no Lost the connection)", paints.indexOf("lost") < 0, JSON.stringify(paints));
pass("and shows Reconnecting above it", bar.hidden === false && /Reconnecting/.test(bar.innerHTML));
ch.status("SUBSCRIBED"); drainMicrotasks();
pass("coming back does not paint You are in over it", paints.indexOf("live") < 0 && bar.hidden === true, JSON.stringify(paints));
PH = null; T = { kind: "song", title: "Songs", hint: "", sent: 0 }; nextAnswer = "timed out";
window._ppSend({ t: "song", name: "Sam", text: "Dancing Queen" }); drainMicrotasks();
pass("a timed out song is not kept (the host would queue it twice)", _ppFailed.length === 0 && bar.hidden === true);
T = null; GM = { onMsg: function () {} };
window._ppSend({ t: "pr_guess", name: "Sam", text: "cat", round: 1 }); drainMicrotasks();
pass("a timed out Great Minds guess is not kept (a resend would use a second guess)", _ppFailed.length === 0);
GM = null; nextAnswer = "ok";
ch.say({ t: "lobby" });

print("== hanging up clears it ==");
ch.say({ t: "ask", i: 4, q: "Last?", options: ["Yes", "No"] });
nextAnswer = "error";
window._ppSend({ t: "answer", name: "Sam", i: 4, answer: "Yes" }); drainMicrotasks();
pass("control: bar up", bar.hidden === false);
hangUp();
pass('"Not this party?" takes the bar and the kept send away', bar.hidden === true && _ppFailed.length === 0);
nextAnswer = "ok";

print("== the page has the bar outside the screen that gets repainted ==");
pass("#ppConn sits before #app, in the flow (sticky, not covering the question)",
     /<div class="ppconn" id="ppConn" role="status" aria-live="polite" hidden><\/div>\n<div class="wrap" id="app">/.test(PLAY) &&
     /\.ppconn\{position:sticky;top:0/.test(PLAY));
pass("its words may wrap at 320px", /\.ppconn\{[^}]*flex-wrap:wrap/.test(PLAY));
pass("Send again is wired to resendFailed()", /ppResend"\) resendFailed\(\)/.test(PLAY));
var added = PLAY.split("\n").filter(function (l) { return /ppconn|ppConn|did not send|Reconnecting|_ppFailed/.test(l); });
pass("no long dash in the lines this change added", added.length > 0 && !/[—–]/.test(added.join(" ")));

print("\n" + (ran - bad) + " of " + ran + " checks passed");
if (bad) throw new Error(bad + " send ack checks failed");
