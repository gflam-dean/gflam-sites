/* THE OUTAGE NOTICE BANNER (Jobs row 343, 18 Nov 2026). RUN, not read: /app/vp-outage.js with a stand-in
   page and fetch, plus the pages that may and may not load it.

   Run: jsc tools/test-vp-outage.js   (from the repo root) */
var ran = 0, bad = 0;
function pass(n, c, saw){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "   saw: " + saw)); if(!c) bad++; }
function drain(){ drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); drainMicrotasks(); }
var W = {}; (new Function("window", "module", readFile("venueplay/app/vp-outage.js")))(W, undefined);
var O = W.VPOutage;
var NOW = Date.parse("2026-11-20T10:00:00+10:00");
var GOOD = { on: true, start: "2026-11-20T09:00:00+10:00", end: "2026-11-20T11:00:00+10:00", text: "venueplay is slow right now. We are on it." };
function copy(o, k, v){ var c = JSON.parse(JSON.stringify(o)); c[k] = v; return c; }
function El(){ return { hidden: true, innerHTML: "", removeAttribute: function(){ this.hidden = false; } }; }
function run(fetchFn, now){ var el = El(), res = null; O.start({ fetch: fetchFn, el: el, now: function(){ return now == null ? NOW : now; } }).then(function(v){ res = v; }); drain(); return { el: el, res: res }; }
function ok(json){ return function(){ return Promise.resolve({ ok: true, json: function(){ return Promise.resolve(json); } }); }; }

print("\n1. NO NOTICE = NOTHING");
(function(){
  var r = run(ok({ on: false, start: "", end: "", text: "" }));
  pass("the shipped default (off) renders nothing and the banner stays hidden", r.res === false && r.el.innerHTML === "" && r.el.hidden === true, JSON.stringify(r));
  var d = JSON.parse(readFile("venueplay/data/outage-notice.json"));
  pass("the file in the repo is switched off", d.on === false && O.html(d, NOW) === "", JSON.stringify(d));
  pass("an empty file, null, a string and an array render nothing", O.html(null, NOW) === "" && O.html("x", NOW) === "" && O.html([], NOW) === "" && O.html({}, NOW) === "");
  pass("on but no text renders nothing", O.html(copy(GOOD, "text", "   "), NOW) === "");
  pass("on as the string \"true\" is not on", O.html(copy(GOOD, "on", "true"), NOW) === "");
  pass("a start or end that is not a date renders nothing", O.html(copy(GOOD, "end", "soon"), NOW) === "" && O.html(copy(GOOD, "start", ""), NOW) === "");
  pass("an end before the start renders nothing", O.html(copy(copy(GOOD, "start", GOOD.end), "end", GOOD.start), NOW) === "");
})();

print("\n2. AN ACTIVE NOTICE SHOWS, ESCAPED");
(function(){
  var r = run(ok(GOOD));
  pass("inside the window the banner is filled and shown", r.res === true && r.el.hidden === false && r.el.innerHTML.indexOf("venueplay is slow right now.") > -1, JSON.stringify(r));
  var evil = copy(GOOD, "text", '<img src=x onerror=alert(1)> & "q" <script>x</script>');
  var h = O.html(evil, NOW);
  pass("markup in the text is escaped, never live", h.indexOf("<img") === -1 && h.indexOf("<script") === -1 && h.indexOf("&lt;img src=x onerror=alert(1)&gt;") > -1 && h.indexOf("&amp;") > -1 && h.indexOf("&quot;q&quot;") > -1, h);
  pass("the text is capped at 280 characters", O.html(copy(GOOD, "text", new Array(400).join("z")), NOW).split("z").length - 1 === 280);
  pass("the first minute and the last minute are inside, the end itself is outside", O.html(GOOD, Date.parse(GOOD.start)) !== "" && O.html(GOOD, Date.parse(GOOD.end) - 1) !== "" && O.html(GOOD, Date.parse(GOOD.end)) === "");
})();

print("\n3. WIDTHS: 375 px PHONE AND LAPTOP");
(function(){
  var idx = readFile("venueplay/app/index.html");
  var rule = idx.match(/#vpOutage \.vp-outage-in\{([^}]*)\}/);
  pass("the banner is a full-width block that wraps (no fixed width, no nowrap, long words break), so it fits 375 px and a laptop", !!rule && !/(^|;)\s*(width|min-width|white-space)\s*:/.test(rule[1]) && /overflow-wrap:anywhere/.test(rule[1]) && !/position:\s*(fixed|absolute)/.test(rule[1]), rule && rule[1]);
  pass("hidden means display none, so nothing takes space when off", /#vpOutage\[hidden\]\{display:none\}/.test(idx));
  var long = copy(GOOD, "text", new Array(31).join("unbroken")); // one 240 char word
  pass("a 240 character word still renders in the one block", O.html(long, NOW).split("unbroken").length === 31);
  pass("it is a status region for screen readers", O.html(GOOD, NOW).indexOf('role="status"') > -1);
})();

print("\n4. AN EXPIRED OR NOT YET STARTED NOTICE IS HIDDEN");
(function(){
  var after = run(ok(GOOD), Date.parse("2026-11-20T11:00:01+10:00"));
  var before = run(ok(GOOD), Date.parse("2026-11-20T08:59:00+10:00"));
  pass("after the end: nothing shown", after.res === false && after.el.hidden === true && after.el.innerHTML === "", JSON.stringify(after));
  pass("before the start: nothing shown", before.res === false && before.el.hidden === true && before.el.innerHTML === "", JSON.stringify(before));
})();

print("\n5. A FAILED FETCH SHOWS AND SAYS NOTHING");
(function(){
  var a = run(function(){ return Promise.reject(new Error("offline")); });
  var b = run(function(){ throw new Error("sync boom"); });
  var c = run(function(){ return Promise.resolve({ ok: false, status: 404 }); });
  var d = run(function(){ return Promise.resolve({ ok: true, json: function(){ return Promise.reject(new Error("not json")); } }); });
  var e = run(function(){ return Promise.resolve(undefined); });
  [["rejects", a], ["throws", b], ["404", c], ["bad JSON", d], ["undefined reply", e]].forEach(function(p){
    pass("fetch " + p[0] + ": nothing painted, no error out", p[1].res === false && p[1].el.hidden === true && p[1].el.innerHTML === "", JSON.stringify(p[1]));
  });
  pass("no element, no fetch: still no error", (function(){ var r; O.start({}).then(function(v){ r = v; }); drain(); return r === false; })());
})();
(function(){
  var asked = [];
  run(function(u, o){ asked.push([u, o && o.cache]); return Promise.resolve({ ok: false }); });
  pass("it asks the Worker first, with no browser cache", asked[0] && asked[0][0] === "https://api.venueplay.com.au/notice" && asked[0][1] === "no-store", JSON.stringify(asked));
  pass("a Worker it could not read sends it to the published file, also with no cache", asked.length === 2 && asked[1][0] === "/data/outage-notice.json" && asked[1][1] === "no-store", JSON.stringify(asked));
})();

print("\n6. ONLY THE HOST PAGE LOADS IT; NEVER A GAME SCREEN, THE TV OR A PLAYER PHONE");
(function(){
  var idx = readFile("venueplay/app/index.html");
  pass("the host page loads the banner script and has its (hidden) holder", /<script src="\/app\/vp-outage\.js"><\/script>/.test(idx) && /<div id="vpOutage" hidden><\/div>/.test(idx));
  pass("the holder starts hidden and empty", /<div id="vpOutage" hidden><\/div>/.test(idx));
  var never = ["venueplay/tv.html", "venueplay/play.html", "venueplay/see-a-night.html", "venueplay/app/go.html", "venueplay/app/try.html", "venueplay/app/onboard.html"];
  never.forEach(function(f){
    var t = ""; try { t = readFile(f); } catch (e) { return; }
    pass(f + " does not load the banner or fetch the notice", t.indexOf("vp-outage") === -1 && t.indexOf("outage-notice") === -1);
  });
  var scr = ["musical", "trivia", "raffle", "members", "topanswers"];
  var found = 0;
  scr.forEach(function(g){
    var f = "venueplay/app/" + g + "/screen.html", t = null;
    try { t = readFile(f); } catch (e) { return; }
    found++;
    pass(f + " does not load the banner", t.indexOf("vp-outage") === -1 && t.indexOf("outage-notice") === -1);
  });
  pass("at least the game screens that exist were checked", found >= 3, found);
  pass("the banner script is not pulled in by the shared screen scripts", ["vp-fresh.js", "vp-connbar.js", "vp-hold.js", "vp-lobby.js"].every(function(f){ return readFile("venueplay/app/" + f).indexOf("vp-outage") === -1; }));
})();

print("\n7. HQ CHECKS THE NOTICE BEFORE IT SAVES");
(function(){
  var g = O.build("venueplay is slow. We are on it.", "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00");
  var back = g.ok ? JSON.parse(g.json) : null;
  pass("a good notice makes a file that the banner shows", g.ok && O.html(back, NOW) !== "" && back.on === true, JSON.stringify(g));
  pass("no words, no times, a backwards window and too long are each refused in plain words",
    !O.build("", "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00").ok && !O.build("x", "", "").ok &&
    !O.build("x", "2026-11-20T11:00:00+10:00", "2026-11-20T09:00:00+10:00").ok && !O.build(new Array(300).join("a"), "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00").ok);
  pass("a long dash in the words is refused (house rule)", !O.build("slow \u2014 sorry", "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00").ok);
  var hq = readFile("venueplay/app/hq.html");
  pass("HQ has the notice panel and loads the same script", hq.indexOf('id="outagePanel"') > -1 && hq.indexOf('src="/app/vp-outage.js"') > -1);
  pass("HQ Save and Clear and the current-notice read each go to the owner-only Worker routes", hq.indexOf('workerPost("/admin/notice/set"') > -1 && hq.indexOf('workerPost("/admin/notice/clear"') > -1 && hq.indexOf('workerPost("/admin/notice/get"') > -1);
  pass("HQ has the four things: words, start, end, and Clear", ["outageText", "outageStart", "outageEnd", "outageOff"].every(function(i){ return hq.indexOf('id="' + i + '"') > -1; }));
  pass("HQ no longer asks for a file to be published", hq.indexOf("Make the notice file") === -1 && hq.indexOf("Publish this as") === -1);
})();

print("\n8. THE WORKER IS THE ANSWER; THE FILE IS ONLY A FALLBACK");
(function(){
  function by(map){ return function(u){ var v = map[u]; return v === undefined ? Promise.reject(new Error("no " + u)) : v; }; }
  var W_URL = "https://api.venueplay.com.au/notice", F_URL = "/data/outage-notice.json";
  var live = ok(GOOD)(), off = ok({ on: false })();
  var a = run(by((function(){ var m = {}; m[W_URL] = live; m[F_URL] = off; return m; })()));
  pass("the Worker says on: the banner shows", a.res === true && a.el.innerHTML.indexOf("venueplay is slow") > -1, JSON.stringify(a));
  var seen = [];
  var b = run(function(u){ seen.push(u); return u === W_URL ? ok({ on: false })() : ok(GOOD)(); });
  pass("the Worker says no notice: nothing shows and the file is NOT asked (a cleared notice cannot come back)", b.res === false && b.el.hidden === true && seen.length === 1 && seen[0] === W_URL, JSON.stringify(seen));
  var c = run(function(u){ return u === W_URL ? Promise.reject(new Error("down")) : ok(GOOD)(); });
  pass("the Worker is down and the file holds an active notice: it shows", c.res === true, JSON.stringify(c));
  var d = run(function(u){ return u === W_URL ? Promise.resolve({ ok: false, status: 503 }) : ok({ on: false })(); });
  pass("the Worker errors and the file is off: nothing shows", d.res === false && d.el.hidden === true);
  var g1 = El(), W2 = true, f2 = function(u){ return u === W_URL ? (W2 ? ok(GOOD)() : Promise.reject(new Error("down"))) : ok({ on: false })(); };
  O.start({ fetch: f2, el: g1, now: function(){ return NOW; } }); drain(); W2 = false;
  O.start({ fetch: f2, el: g1, now: function(){ return NOW; } }); drain();
  pass("a banner that is showing STAYS when the Worker read fails and the file says off (only a Worker answer of off clears it)", g1.hidden === false && g1.innerHTML.indexOf("venueplay is slow") > -1, JSON.stringify(g1));
  var g2 = El(), W3 = true, f3 = function(u){ return u === W_URL ? (W3 ? ok(GOOD)() : Promise.resolve({ ok: false, status: 503 })) : ok({ on: false })(); };
  O.start({ fetch: f3, el: g2, now: function(){ return NOW; } }); drain(); W3 = false;
  O.start({ fetch: f3, el: g2, now: function(){ return NOW; } }); drain();
  pass("the same when the Worker answers 503", g2.hidden === false && g2.innerHTML.indexOf("venueplay is slow") > -1);
  W3 = true; var f4 = function(u){ return u === W_URL ? ok({ on: false })() : ok(GOOD)(); };
  O.start({ fetch: f4, el: g2, now: function(){ return NOW; } }); drain();
  pass("and a Worker answer of off still takes it down", g2.hidden === true && g2.innerHTML === "");
  var e = run(function(){ return Promise.reject(new Error("both down")); });
  pass("both down: nothing shows, no error", e.res === false && e.el.hidden === true && e.el.innerHTML === "");
  var f = run(ok({ on: true, start: GOOD.start, end: GOOD.end, text: "x" }), Date.parse("2026-11-20T12:00:00+10:00"));
  pass("a Worker answer that is out of its window is hidden (the page re-checks the clock too)", f.res === false);
  pass("the Worker reply shape is the same fields the banner reads (on, text, start, end)", O.html({ on: true, text: "t", start: "2026-11-20T09:00:00+10:00", end: "2026-11-20T11:00:00+10:00" }, NOW) !== "");
})();

print("\n9. THE HOST PAGE KEEPS LOOKING WHILE IT IS OPEN");
(function(){
  var W_URL = "https://api.venueplay.com.au/notice";
  var answer = GOOD, calls = 0, hid = false, t = 0, fn = null, cleared = false;
  var el = El();
  var w = O.watch({ fetch: function(u){ calls++; return ok(answer)(); }, el: el, now: function(){ return NOW; }, every: 180000,
    setInterval: function(f, ms){ fn = f; w_ms = ms; return 7; }, clearInterval: function(){ cleared = true; }, isHidden: function(){ return hid; }, clock: function(){ return t; } });
  var w_ms;
  pass("it sets one timer, every 2 to 5 minutes (light)", typeof fn === "function" && O.EVERY >= 120000 && O.EVERY <= 300000, O.EVERY);
  fn(); drain();
  pass("a look while open that finds a notice shows it", calls === 1 && el.hidden === false && el.innerHTML.indexOf("venueplay is slow") > -1, JSON.stringify(el));
  answer = { on: false }; fn(); drain();
  pass("the next look finds it cleared and takes the banner down (no reload)", calls === 2 && el.hidden === true && el.innerHTML === "", JSON.stringify(el));
  answer = GOOD; fn(); drain(); var shown = el.hidden === false;
  hid = true; var before = calls; fn(); drain();
  pass("while the tab is hidden it asks nothing", calls === before);
  hid = false; t = 10000; w.onVis(); drain();
  pass("coming back soon after a look does not ask again", calls === before);
  t = 400000; w.onVis(); drain();
  pass("coming back after a long time looks at once", calls === before + 1, calls);
  pass("the first banner had shown (sanity)", shown);
  w.stop();
  pass("stop clears the timer and later looks do nothing", cleared === true && (function(){ var c = calls; w.look(); drain(); return calls === c; })());
  var el2 = El(), up = O.watch({ fetch: function(){ return Promise.reject(new Error("down")); }, el: el2, now: function(){ return NOW; }, setInterval: function(f){ fn = f; return 1; }, clearInterval: function(){}, isHidden: function(){ return false; }, clock: function(){ return 0; } });
  fn(); drain();
  pass("a look that cannot ask at all still fails hidden and quiet", el2.hidden === true && el2.innerHTML === "");
  var el3 = El(), shownNow = false;
  O.start({ fetch: ok(GOOD), el: el3, now: function(){ return NOW; } }); drain();
  O.start({ fetch: function(){ return Promise.reject(new Error("down")); }, el: el3, now: function(){ return NOW; } }); drain();
  pass("a fault on a later look does not take a showing banner down (could not ask is not 'no notice')", el3.hidden === false && el3.innerHTML.indexOf("venueplay is slow") > -1, JSON.stringify(el3));
  var idx = readFile("venueplay/app/index.html");
  pass("the host page starts the watch, not only one look", idx.indexOf("VPOutage.watch(vpOutageOpts)") > -1);
})();

print("\n11. REVIEW FIXES (18 Dec): SAFE AREA, NO MOVING MID-GAME, NOT FIXED, TRY WRAPPER, HQ TEXT, OWNERS ONLY");
(function(){
  var idx = readFile("venueplay/app/index.html"), hq = readFile("venueplay/app/hq.html"), js = readFile("venueplay/app/vp-outage.js");
  var rule = (idx.match(/#vpOutage \.vp-outage-in\{([^}]*)\}/) || [,""])[1];
  pass("the banner keeps clear of the iPhone island and status bar (top, left and right insets)", /env\(safe-area-inset-top/.test(rule) && /env\(safe-area-inset-left/.test(rule) && /env\(safe-area-inset-right/.test(rule), rule);
  pass("the banner is not drawn while a game is running (body.vp-live), so it never moves Next number", /body\.vp-live #vpOutage\{display:none\}/.test(idx));
  var rules = idx.match(/#vpOutage[^{]*\{[^}]*\}/g) || [];
  pass("no #vpOutage rule is fixed, sticky or absolute: it stays in the page flow and cannot cover the header buttons", rules.length > 0 && !rules.some(function(r){ return /position\s*:\s*(fixed|sticky|absolute)/.test(r); }), rules.join(" | "));
  var m = idx.match(/<script>(try\{ var vpOutageOpts[^]*?)<\/script>/), threw = "no script found";
  if(m){ try{ (new Function("window", "document", "VPOutage", m[1]))({ fetch: function(){} }, { getElementById: function(){ return {}; } }, { start: function(){ throw new Error("boom"); }, watch: function(){ throw new Error("boom"); } }); threw = ""; }catch(e){ threw = String(e); } }
  pass("the host page's own start line cannot throw even when the banner script throws (try wrapper)", !!m && threw === "", threw);
  var o = (hq.match(/function out\(t\)\{[^}]*\}/) || [""])[0];
  pass("the HQ notice read-back is written with textContent, never innerHTML (the stored words are untrusted)", /textContent=t/.test(o) && !/innerHTML/.test(o), o);
  pass("a non-owner sees a plain 'Only owners can set the outage notice.' and the form is off", hq.indexOf("Only owners can set the outage notice.") > -1 && /function owner\(\)\{ return typeof S !== "undefined" && S\.adminRole === "owner"; \}/.test(hq) && hq.indexOf("if(!owner()){ ownersOnly(); return; }") > -1);
  pass("no literal long dash in the banner script (escapes only)", !/[\u2013\u2014]/.test(js) && js.indexOf("\\u2013\\u2014") > -1);
})();

print("\n10. HQ FORM: BRISBANE TIME, CHECKED");
(function(){
  var hq = readFile("venueplay/app/hq.html");
  pass("both times are labelled Brisbane time", hq.indexOf("Starts (Brisbane time)") > -1 && hq.indexOf("Ends (Brisbane time)") > -1 && /id="outageStart" aria-label="Starts, Brisbane time"/.test(hq) && /id="outageEnd" aria-label="Ends, Brisbane time"/.test(hq));
  pass("the read-back shows Brisbane time, not raw UTC", hq.indexOf('timeZone:"Australia/Brisbane"') > -1 && hq.indexOf("brisbane(n.start_at)") > -1 && hq.indexOf('+n.start_at+') === -1);
  pass("the panel no longer promises a minute (open pages re-check every few minutes)", hq.indexOf("within about a minute of saving") === -1 && hq.indexOf("within a few minutes") > -1);
  pass("Save runs the checks before it sends: empty, too long, end before start", hq.indexOf("VPOutage.build($(\"outageText\").value") > -1 && !O.build("", "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00").ok && !O.build(new Array(300).join("a"), "2026-11-20T09:00:00+10:00", "2026-11-20T11:00:00+10:00").ok && !O.build("x", "2026-11-20T11:00:00+10:00", "2026-11-20T09:00:00+10:00").ok);
  pass("an end before the start has its own plain words", O.build("x", "2026-11-20T11:00:00+10:00", "2026-11-20T09:00:00+10:00").why === "The end has to be after the start.");
})();

print("");
print(bad ? ("FAILED " + bad + " of " + ran) : ("ALL " + ran + " CHECKS PASSED"));
if (bad) throw new Error("outage banner checks failed");
