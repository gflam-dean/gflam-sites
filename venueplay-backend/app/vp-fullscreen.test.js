/* PHONE FULL SCREEN: WHAT /app/vp-fullscreen.js DOES ON EACH KIND OF PHONE (26 Nov 2026).

   Runs the real file against a fake window and document. What must hold:
   - no Fullscreen API (iPhone Safari, in-app browsers): nothing throws, no button shows
   - a tap calls requestFullscreen once; page load never does
   - a refused request (browser says no) does not throw and the button stays
   - the button hides while full screen is on and comes back when the player leaves it
   - never inside a frame (sales page phones), never on a desktop without touch,
     never when already on the home screen
   - the iPhone tip: only when the page is quiet, only on an iPhone, once
   - a player who never taps: no request, nothing changed

   Run: jsc venueplay-backend/app/vp-fullscreen.test.js
*/
var bad = 0, ran = 0;
function pass(n, c, extra){
  if (typeof n !== "string") throw new Error("pass(name, condition): the name must be a string");
  if (typeof c !== "boolean") throw new Error("pass(name, condition): the condition must be a boolean, got " + typeof c + " for " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (extra ? "   " + extra : "")); if(!c) bad++;
}
function find(rel){
  var tries = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < tries.length; i++) { try { var t = readFile(tries[i]); if (t && t.length > 500) return t; } catch (e) {} }
  throw new Error("cannot find " + rel);
}
var SRC = find("venueplay/app/vp-fullscreen.js");

function mkEl(tag){
  var e = { tag: tag, style: {}, attrs: {}, children: [], listeners: {}, parentNode: null, className: "", id: "", textContent: "", type: "" };
  e.setAttribute = function(k, v){ e.attrs[k] = v; };
  e.getAttribute = function(k){ return e.attrs[k] === undefined ? null : e.attrs[k]; };
  e.addEventListener = function(t, f){ (e.listeners[t] = e.listeners[t] || []).push(f); };
  e.appendChild = function(c){ c.parentNode = e; e.children.push(c); return c; };
  e.insertBefore = function(c){ c.parentNode = e; e.children.push(c); return c; };
  e.click = function(){ (e.listeners.click || []).forEach(function(f){ f(); }); };
  e.nextSibling = null;
  return e;
}
/* o: api (fullscreen API present), touch, framed, standalone, ua, rqThrows, rqRejects */
function world(o){
  var calls = { rq: 0, intervals: 0 }, store = {}, docL = {};
  var root = mkEl("html"), head = mkEl("head"), body = mkEl("body"), btn = mkEl("button");
  btn.style.display = "none"; btn.attrs["data-vp-fs"] = "";
  var doc = { documentElement: root, head: head, body: body, fullscreenElement: null,
    createElement: mkEl, getElementById: function(){ return null; }, querySelector: function(){ return null; },
    querySelectorAll: function(s){ return s === "[data-vp-fs]" ? [btn] : []; },
    addEventListener: function(t, f){ (docL[t] = docL[t] || []).push(f); } };
  if (o.api) {
    doc.fullscreenEnabled = o.disabled ? false : true;
    root.requestFullscreen = function(){
      calls.rq++;
      if (o.rqThrows) throw new Error("denied");
      if (o.rqRejects) return { catch: function(f){ f(); } };
      doc.fullscreenElement = root; return { catch: function(){} };
    };
  }
  var win = { document: doc, navigator: { maxTouchPoints: o.touch ? 5 : 0, userAgent: o.ua || "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", standalone: o.standalone === true },
    matchMedia: function(q){ return { matches: (q.indexOf("pointer: coarse") >= 0 && !!o.touch) || (q.indexOf("standalone") >= 0 && o.standalone === true) }; },
    localStorage: { getItem: function(k){ return store[k] === undefined ? null : store[k]; }, setItem: function(k, v){ store[k] = String(v); } },
    setInterval: function(){ calls.intervals++; return 1; }, clearInterval: function(){} };
  win.self = win; win.top = o.framed ? {} : win;
  var f = new Function("window", SRC + "\nreturn window.VPFullscreen;");
  var api = f(win);
  return { api: api, doc: doc, btn: btn, calls: calls, store: store, win: win, fire: function(t){ (docL[t] || []).forEach(function(g){ g(); }); } };
}
function shown(w){ return w.btn.style.display !== "none"; }

// 1. Android phone: the button shows, load never asks for full screen, one tap asks once
var w = world({ api: true, touch: true });
w.api.init({});
pass("Android: button shown", shown(w));
pass("Android: page load does not ask for full screen", w.calls.rq === 0);
w.btn.click();
pass("Android: one tap asks for full screen exactly once", w.calls.rq === 1);
w.fire("fullscreenchange");
pass("Android: button hides while in full screen", !shown(w));
w.btn.click();
pass("Android: a second tap while full does not ask again", w.calls.rq === 1);
w.doc.fullscreenElement = null; w.fire("fullscreenchange");
pass("Android: the button is back when the player leaves full screen", shown(w));

// 2. iPhone Safari: no API at all
w = world({ api: false, touch: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" });
var threw = false; try { w.api.init({ quiet: function(){ return false; } }); w.btn.click(); w.api.enter(); } catch (e) { threw = true; }
pass("iPhone: no Fullscreen API, init and taps do not throw", !threw);
pass("iPhone: no dead Full screen button", !shown(w));
pass("iPhone: tap path never asks for full screen", w.calls.rq === 0);
pass("iPhone: state says it cannot", w.api.state().can === false && w.api.state().iphone === true);

// 3. iPad / Android in-app browser without the API
w = world({ api: false, touch: true });
w.api.init({});
pass("In-app browser without the API: no button, no throw", !shown(w));

// 4. refused request
w = world({ api: true, touch: true, rqThrows: true });
w.api.init({}); threw = false; try { w.btn.click(); } catch (e) { threw = true; }
pass("A request that throws does not break the page", !threw && shown(w));
w = world({ api: true, touch: true, rqRejects: true });
w.api.init({}); threw = false; try { w.btn.click(); } catch (e) { threw = true; }
pass("A request the browser refuses leaves the button", !threw && shown(w));

// 4b. the method exists but the browser says full screen is not allowed here
w = world({ api: true, touch: true, disabled: true }); w.api.init({});
pass("Full screen present but not enabled (blocked): no button", !shown(w));

// 5. places it must not show
w = world({ api: true, touch: true, framed: true }); w.api.init({});
pass("Inside a frame (sales page phones): no button", !shown(w));
w = world({ api: true, touch: false }); w.api.init({});
pass("Desktop without touch: no button", !shown(w));
w = world({ api: true, touch: true, standalone: true }); w.api.init({});
pass("Already on the home screen: no button", !shown(w));

// 6. the iPhone tip
function tipWorld(quiet){
  var x = world({ api: false, touch: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" });
  x.q = quiet; x.api.init({ quiet: function(){ return x.q; } }); return x;
}
w = tipWorld(false);
pass("iPhone tip: timer starts on an iPhone", w.calls.intervals === 1);
w.api._tick();
pass("iPhone tip: not quiet, nothing shown", w.api.state().tipShows === 0);
w = world({ api: true, touch: true }); w.api.init({ quiet: function(){ return true; } });
pass("Android never gets the iPhone tip", w.calls.intervals === 0 && w.api.state().tipShows === 0);
w = world({ api: false, touch: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", standalone: true });
w.api.init({ quiet: function(){ return true; } });
pass("iPhone already on the home screen: no tip", w.calls.intervals === 0);
w = tipWorld(true);
var realNow = Date.now, t0 = realNow.call(Date);
Date.now = function(){ return t0; }; w.api._tick();
Date.now = function(){ return t0 + 2100; }; w.api._tick();
pass("iPhone tip: shown after 2 s of quiet", w.api.state().tipShows === 1 && w.api.state().tip === "shown");
Date.now = function(){ return t0 + 10200; }; w.api._tick();
pass("iPhone tip: counts as seen after 8 s on screen", w.store["vp-fs-tip-seen"] === "1");
w.q = false; Date.now = function(){ return t0 + 10700; }; w.api._tick();
pass("iPhone tip: hides at once when the page stops being quiet", w.api.state().tip === "seen");
Date.now = realNow;
w = tipWorld(true); w.store["vp-fs-tip-seen"] = "1";
w = world({ api: false, touch: true, ua: "iPhone" }); w.store["vp-fs-tip-seen"] = "1";
w.api.init({ quiet: function(){ return true; } });
pass("iPhone tip: once seen, never again", w.calls.intervals === 0);

// 6b. a game or round is live (page not quiet): the tip never shows, however long it stays that way
w = tipWorld(false);
var rn = Date.now, tt = rn.call(Date);
Date.now = function(){ return tt; }; w.api._tick();
Date.now = function(){ return tt + 2100; }; w.api._tick();
Date.now = function(){ return tt + 30000; }; w.api._tick();
pass("iPhone tip: never shows while a game is live, even after 30 s", w.api.state().tipShows === 0 && w.api.state().tip === "waiting");
// quiet for a moment, then a round starts: the clock must restart, not carry over
w = tipWorld(true);
Date.now = function(){ return tt; }; w.api._tick();
w.q = false; Date.now = function(){ return tt + 1500; }; w.api._tick();
w.q = true; Date.now = function(){ return tt + 2600; }; w.api._tick();
pass("iPhone tip: a round starting in between restarts the quiet clock", w.api.state().tipShows === 0);
Date.now = rn;

// 6c. in-app browsers: no tip (no Add to Home Screen there)
var IPH = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ";
var inAppUAs = { facebook: IPH + "Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]", instagram: IPH + "Mobile/15E148 Instagram 320.0", tiktok: IPH + "Mobile/15E148 musical_ly_32.0 BytedanceWebview/d8a21c6",
  snapchat: IPH + "Mobile/15E148 Snapchat/12.0", linkedin: IPH + "Mobile/15E148 LinkedInApp", line: IPH + "Mobile/15E148 Line/13.0.0", wechat: IPH + "Mobile/15E148 MicroMessenger/8.0", google: IPH + "Mobile/15E148 GSA/300.0 Safari/604.1" };
Object.keys(inAppUAs).forEach(function(k){
  var x = world({ api: false, touch: true, ua: inAppUAs[k] }); x.api.init({ quiet: function(){ return true; } });
  pass("In-app browser (" + k + "): no tip timer, no tip", x.calls.intervals === 0 && x.api.state().tipShows === 0);
});
var safari = world({ api: false, touch: true, ua: IPH + "Version/17.0 Mobile/15E148 Safari/604.1" }); safari.api.init({ quiet: function(){ return true; } });
pass("iPhone Safari still gets the tip", safari.calls.intervals === 1);
var cri = world({ api: false, touch: true, ua: IPH + "CriOS/120.0 Mobile/15E148 Safari/604.1" }); cri.api.init({ quiet: function(){ return true; } });
pass("iPhone Chrome (CriOS) still gets the tip", cri.calls.intervals === 1);
pass("inApp(): false for Safari, true for Facebook", safari.win.VPFullscreen.inApp() === false && world({ api: false, touch: true, ua: inAppUAs.facebook }).win.VPFullscreen.inApp() === true);

// 7. broken quiet callback does not break the page
w = world({ api: false, touch: true, ua: "iPhone" });
threw = false; try { w.api.init({ quiet: function(){ throw new Error("x"); } }); w.api._tick(); } catch (e) { threw = true; }
pass("A throwing quiet() does not throw out of the tip timer", !threw);

print((bad ? "FAILED " : "all ok ") + (ran - bad) + "/" + ran);
if (bad) throw new Error(bad + " failed");
