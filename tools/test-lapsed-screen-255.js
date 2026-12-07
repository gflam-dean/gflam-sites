/* A LAPSED VENUE'S SCREEN (Dean, 7 Nov 2026, INBOX 124; Jobs row 255), RUN, not read.

   A venue that has LEFT keeps its screens for ever, and we get our name on them: the venueplay corner mark over its
   own slides from the day it lapses, and a venueplay QR slide in its loop once it has been lapsed 3 months.

   The review of 18 Nov 2026 found "suspended" is wider than "lapsed": a failed card mid-dunning ('nonpayment') and
   an HQ switch-off ('manual') are customers we still have, and must never wear our mark. So the Worker filters on
   suspended_reason, and anything it cannot place is NOT lapsed.

   Every function is lifted out of the file that ships and run here:
     the Worker  screenLapse (who is lapsed, and who gets the QR) and handleScreen (the flags reach the TV)
     tv.html     the /screen read (only an explicit true counts), withPromo (the QR slide's place in the loop),
                 lapsedCornerWanted and the #tvCorner line in applyVenueLogo (the mark, ads mode)
     vp-tvhold   promoHtml and drawSetupQr (the QR slide, and the address its code opens)

   Pure logic. No network, no Chrome, no clock: every date is fixed.

   Run: jsc tools/test-lapsed-screen-255.js   (from the repo root) */
var bad = 0, ran = 0;
function pass(n, c, why){ ran++; print((c ? "  ok   " : "  FAIL ") + n + (c || why === undefined ? "" : "   saw: " + why)); if(!c) bad++; }
function find(rel){
  var tries = [rel, "../" + rel];
  for (var i = 0; i < tries.length; i++){ try { var t = readFile(tries[i]); if (t && t.length > 1000) return t; } catch(e){} }
  throw new Error("cannot open " + rel);
}
var W = find("venueplay-backend/worker/venueplay-game.js");
var TV = find("venueplay/tv.html");
var HOLD = find("venueplay/app/vp-tvhold.js");
function grab(name, src){
  var i = src.indexOf("async function " + name + "(");
  if (i < 0) i = src.indexOf("function " + name + "(");
  if (i < 0) throw new Error("missing " + name + ": a test that cannot find its subject cannot fail");
  var depth = 0, started = false;
  for (var j = i; j < src.length; j++){
    if (src[j] === "{"){ depth++; started = true; }
    else if (src[j] === "}"){ depth--; if (started && depth === 0) return src.slice(i, j + 1); }
  }
  throw new Error("unclosed " + name);
}
function line(re, src, what){ var m = src.match(re); if (!m) throw new Error("missing " + what); return m[0]; }

/* ---- the Worker: screenLapse ---- */
var screenLapse = new Function(
  line(/const LAPSED_QR_AFTER_MS = [^\n]*/, W, "LAPSED_QR_AFTER_MS") + "\n" +
  line(/const LAPSED_REASONS = [^\n]*/, W, "LAPSED_REASONS") + "\n" +
  grab("screenLapse", W) + "\nreturn screenLapse;")();
var NOW = Date.parse("2026-11-18T00:00:00Z"), DAY = 86400000;
function ago(days){ return new Date(NOW - days * DAY).toISOString(); }
function L(v){ var r = screenLapse(v, NOW); return (r.lapsed ? "mark" : "none") + (r.qr ? "+qr" : ""); }

print("== who is lapsed (the Worker) ==");
pass("a paying venue: no mark", L({ status: "active", suspended_reason: null, closed_at: null }) === "none", L({ status: "active" }));
pass("a venue in its free month (active): no mark", L({ status: "active", suspended_reason: null }) === "none");
pass("a venue cancelling at the period end (active, 'ending'): no mark", L({ status: "active", suspended_reason: "ending" }) === "none");
pass("cancelled, no closed_at: the mark, no QR (cannot prove 3 months)", L({ status: "suspended", suspended_reason: "cancelled" }) === "mark", L({ status: "suspended", suspended_reason: "cancelled" }));
pass("cancelled 89 days ago: the mark, no QR yet", L({ status: "suspended", suspended_reason: "cancelled", closed_at: ago(89) }) === "mark", L({ status: "suspended", suspended_reason: "cancelled", closed_at: ago(89) }));
pass("cancelled 90 days ago: the mark and the QR", L({ status: "suspended", suspended_reason: "cancelled", closed_at: ago(90) }) === "mark+qr", L({ status: "suspended", suspended_reason: "cancelled", closed_at: ago(90) }));
pass("ended at the subscription end: lapsed", L({ status: "suspended", suspended_reason: "ended", closed_at: ago(200) }) === "mark+qr");
pass("free month ran out with no card: lapsed", L({ status: "suspended", suspended_reason: "free_month_ended", closed_at: ago(10) }) === "mark");
pass("archived: lapsed", L({ status: "suspended", suspended_reason: "archived", closed_at: ago(100) }) === "mark+qr");
pass("archived while cancelling: lapsed", L({ status: "suspended", suspended_reason: "archived_cancelling", closed_at: ago(5) }) === "mark");
pass("a failed card mid-dunning ('nonpayment'), even long ago: NO mark", L({ status: "suspended", suspended_reason: "nonpayment", closed_at: ago(200) }) === "none", L({ status: "suspended", suspended_reason: "nonpayment", closed_at: ago(200) }));
pass("switched off by HQ ('manual'): NO mark", L({ status: "suspended", suspended_reason: "manual", closed_at: ago(200) }) === "none", L({ status: "suspended", suspended_reason: "manual", closed_at: ago(200) }));
pass("suspended with no reason: NO mark (cannot place it)", L({ status: "suspended", suspended_reason: null, closed_at: ago(200) }) === "none", L({ status: "suspended", closed_at: ago(200) }));
pass("suspended with a reason we have never seen: NO mark", L({ status: "suspended", suspended_reason: "paused", closed_at: ago(200) }) === "none");
pass("no venue row (a failed read, the demo): no mark", L(null) === "none" && L(undefined) === "none");
pass("a closed_at that is not a date: the mark, never the QR", L({ status: "suspended", suspended_reason: "cancelled", closed_at: "soon" }) === "mark");

/* ---- the Worker: handleScreen carries the flags, and asks for the reason ---- */
print("\n== the /screen answer (the Worker) ==");
var enc = encodeURIComponent, ROW = null, QS = [];
function URL(u){ var q = u.split("?")[1] || "", map = {}; q.split("&").forEach(function(kv){ var i = kv.indexOf("="); if (i > 0) map[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
  this.searchParams = { get: function(k){ return (k in map) ? map[k] : null; } }; }
function json(o){ return { _json: o }; }
var SCREEN_ROW = null;
function sbGet(env, table, q){
  if (table === "vp_venues"){ QS.push(q); return Promise.resolve(ROW ? [ROW] : []); }
  if (table === "vp_venue_screen") return Promise.resolve(SCREEN_ROW ? [SCREEN_ROW] : []);
  return Promise.resolve([]);
}
var lapsedScreensOn = new Function(grab("lapsedScreensOn", W) + "\nreturn lapsedScreensOn;")();
var handleScreen = new Function("enc", "URL", "json", "sbGet", "screenLapse", "lapsedScreensOn",
  [grab("handleScreen", W), grab("publicEvents", W), grab("screenWeek", W), grab("joinNights", W)].join("\n") + "\nreturn handleScreen;")(enc, URL, json, sbGet, function(v){ return screenLapse(v, NOW); }, lapsedScreensOn);
var results = [];
var ON = { LAPSED_SCREENS: "on" };   // the switch (Jobs row 255, 7 Dec 2026): every check below runs with it on unless it says otherwise
function ask(row, withScreen, env){
  ROW = row; SCREEN_ROW = withScreen ? { slides: [], logo_url: "", venue_id: "v1" } : null; QS = [];
  return handleScreen({ url: "https://x/screen?venue=the-pub" }, env === undefined ? ON : env, json).then(function(r){ return { d: r._json, qs: QS.slice() }; });
}
ask({ name: "The Pub", join_code: "AB12CD", status: "suspended", suspended_reason: "cancelled", closed_at: ago(120) }, true).then(function(r){
  pass("a venue with a screen row, cancelled 120 days: lapsed and lapsed_qr", r.d.lapsed === true && r.d.lapsed_qr === true, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
  pass("its venue read asks for suspended_reason", r.qs.length > 0 && r.qs.every(function(q){ return /suspended_reason/.test(q) && /closed_at/.test(q); }), r.qs.join(" | "));
  return ask({ name: "The Pub", join_code: "AB12CD", status: "suspended", suspended_reason: "cancelled", closed_at: ago(120) }, false);
}).then(function(r){
  pass("a venue with NO screen row, cancelled 120 days: lapsed and lapsed_qr too", r.d.lapsed === true && r.d.lapsed_qr === true, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
  pass("that read asks for suspended_reason as well", r.qs.length > 0 && r.qs.every(function(q){ return /suspended_reason/.test(q); }), r.qs.join(" | "));
  return ask({ name: "The Pub", join_code: "AB12CD", status: "suspended", suspended_reason: "nonpayment", closed_at: ago(120) }, true);
}).then(function(r){
  pass("a failed card reaches the TV as not lapsed", r.d.lapsed === false && r.d.lapsed_qr === false, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
  return ask({ name: "The Pub", join_code: "AB12CD", status: "active", suspended_reason: null, closed_at: null }, true);
}).then(function(r){
  pass("a paying venue reaches the TV as not lapsed", r.d.lapsed === false && r.d.lapsed_qr === false);
  pass("and the answer never carries the reason or the date", !("suspended_reason" in r.d) && !("closed_at" in r.d) && !("status" in r.d));
  var GONE = { name: "The Pub", join_code: "AB12CD", status: "suspended", suspended_reason: "cancelled", closed_at: ago(120) };
  return ask(GONE, true, {}).then(function(r){
    pass("SWITCH: LAPSED_SCREENS unset (the default), a venue gone 120 days reaches the TV as not lapsed", r.d.lapsed === false && r.d.lapsed_qr === false, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
    return ask(GONE, false, {});
  }).then(function(r){
    pass("SWITCH: unset, the no-screen-row path is off too", r.d.lapsed === false && r.d.lapsed_qr === false, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
    return ask(GONE, true, { LAPSED_SCREENS: "ON" });
  }).then(function(r){
    pass("SWITCH: 'ON' (not exactly 'on') stays off", r.d.lapsed === false && r.d.lapsed_qr === false, JSON.stringify([r.d.lapsed, r.d.lapsed_qr]));
    return ask(GONE, true, { LAPSED_SCREENS: "off" });
  }).then(function(r){
    pass("SWITCH: 'off' stays off", r.d.lapsed === false && r.d.lapsed_qr === false);
    pass("SWITCH: only exactly 'on' switches it on", lapsedScreensOn({ LAPSED_SCREENS: "on" }) === true && lapsedScreensOn({ LAPSED_SCREENS: " on" }) === false && lapsedScreensOn({ LAPSED_SCREENS: true }) === false && lapsedScreensOn(null) === false && lapsedScreensOn(undefined) === false);
    var HH = grab("handleHealth", W);
    pass("SWITCH: the game Worker's public /health says whether it is on, true/false only (trial-merge 5h; tools/switch-expect.json)", /\n    switches: \{ lapsed_screens: lapsedScreensOn\(env\) \},/.test(HH) && HH.indexOf("detail ? { lapsed_screens") < 0);
  });
}).catch(function(e){ pass("the /screen answer ran", false, String(e)); }).then(function(){
  try { tvPart(); } catch(e){ pass("the tv.html and vp-tvhold.js part ran to the end", false, String(e)); }
  print("");
  print(bad ? ("FAILED: " + bad + " of " + ran + " checks") : ("ALL " + ran + " CHECKS PASSED"));
});

/* ---- tv.html ---- */
function tvPart(){
  print("\n== the TV reads the flags (tv.html) ==");
  var readLine = line(/SCREEN_LAPSED = [^;\n]*;[^\n]*?;(?=\s*\/\/)/, TV, "the /screen flags line");
  var readFlags = new Function("d", "var SCREEN_LAPSED=false, SCREEN_LAPSED_QR=false;\n" + readLine + "\nreturn [SCREEN_LAPSED, SCREEN_LAPSED_QR];");
  function rf(d){ return readFlags(d).join(","); }
  pass("lapsed true and lapsed_qr true: both on", rf({ lapsed: true, lapsed_qr: true }) === "true,true");
  pass("an old Worker (no flags at all): both off", rf({}) === "false,false");
  pass("a string \"true\" is not true: both off", rf({ lapsed: "true", lapsed_qr: "true" }) === "false,false", rf({ lapsed: "true", lapsed_qr: "true" }));
  pass("lapsed_qr without lapsed: no QR", rf({ lapsed: false, lapsed_qr: true }) === "false,false", rf({ lapsed: false, lapsed_qr: true }));

  print("\n== the QR slide's place in the loop (tv.html withPromo) ==");
  var PROMO_EVERY = Number(line(/PROMO_EVERY=\d+/, TV, "PROMO_EVERY").split("=")[1]);
  var mk = new Function("SCREEN_LAPSED_QR", "PROMO_EVERY", "window", "venuePending", grab("withPromo", TV) + "\nreturn withPromo;");
  var WIN = { VPTvHold: { promoHtml: function(){ return ""; } } };
  function own(n){ var a = []; for (var i = 0; i < n; i++) a.push({ type: "slide", slide: { id: i } }); return a; }
  function promos(a){ return a.filter(function(e){ return e.type === "promo"; }).length; }
  var lapsedQr = mk(true, PROMO_EVERY, WIN, function(){ return false; });
  var paying = mk(false, PROMO_EVERY, WIN, function(){ return false; });
  pass("PROMO_EVERY is 5 (one in six)", PROMO_EVERY === 5, PROMO_EVERY);
  pass("a paying venue's loop is untouched", promos(paying(own(10))) === 0 && paying(own(10)).length === 10);
  var ten = lapsedQr(own(10));
  pass("ten own slides, lapsed 3 months: two QR slides", promos(ten) === 2, promos(ten));
  pass("each one after five of its own", ten[5].type === "promo" && ten[11].type === "promo", ten.map(function(e){ return e.type[0]; }).join(""));
  var six = lapsedQr(own(6));
  pass("six own slides: one QR slide, none after the leftover one", promos(six) === 1 && six[six.length - 1].type !== "promo", six.map(function(e){ return e.type[0]; }).join(""));
  [1, 2, 4].forEach(function(n){
    pass("a loop of " + n + " own slide(s) gets no QR slide (never more than 1 in 6)", promos(lapsedQr(own(n))) === 0, promos(lapsedQr(own(n))));
  });
  var many = [3, 5, 7, 9, 11, 17, 23, 40].every(function(n){ var a = lapsedQr(own(n)); return promos(a) * 6 <= a.length; });
  pass("no loop length ever shows the QR more than 1 in 6", many);
  var hold = [{ type: "holding" }];
  pass("a holding-only loop never gets the QR slide", promos(lapsedQr(hold)) === 0 && lapsedQr(hold).length === 1);
  pass("never while the address is still being checked", promos(mk(true, PROMO_EVERY, WIN, function(){ return true; })(own(10))) === 0);
  pass("an old cached vp-tvhold.js (no promoHtml): the plain loop", promos(mk(true, PROMO_EVERY, { VPTvHold: {} }, function(){ return false; })(own(10))) === 0);

  print("\n== the corner mark (tv.html lapsedCornerWanted, applyVenueLogo) ==");
  var corner = new Function("SCREEN_LAPSED", "venueLost", "holdingUp", "document", grab("lapsedCornerWanted", TV) + "\nreturn lapsedCornerWanted;");
  function doc(lit){ return { querySelector: function(){ return lit; } }; }
  function slide(isPromo){ return { querySelector: function(s){ return (s === ".tvpromo" && isPromo) ? {} : null; } }; }
  var F = function(){ return false; }, T = function(){ return true; };
  pass("a paying venue: no mark", corner(false, F, F, doc(slide(false)))() === false);
  pass("a lapsed venue's own slide: the mark", corner(true, F, F, doc(slide(false)))() === true);
  pass("a lapsed venue on our QR slide: no mark (the slide is ours)", corner(true, F, F, doc(slide(true)))() === false);
  pass("a lapsed venue on the holding card: no mark", corner(true, F, T, doc(slide(false)))() === false);
  pass("a screen that has lost its venue: no mark", corner(true, T, F, doc(slide(false)))() === false);

  pass("advance() brings up the QR slide: no mark", corner(true, F, F, doc(slide(false)))(slide(true)) === false);
  pass("advance() brings up a holding card: no mark", corner(true, F, F, doc(slide(false)))({ querySelector: function(s){ return s === ".tvhold" ? {} : null; } }) === false);
  pass("advance() brings up its own slide while the QR slide fades out: the mark", corner(true, F, T, doc(slide(true)))(slide(false)) === true);
  pass("advance() on a paying venue's slide: no mark", corner(false, F, F, doc(slide(false)))(slide(false)) === false);

  var advLine = line(/try\{ if\(tvMode==="ads" && SCREEN_LAPSED\)\{ var tc=document\.getElementById\("tvCorner"\);[^\n]*?catch\(e\)\{\}(?=\s*\/\/)/, grab("startAds", TV), "the #tvCorner line in advance()");
  var runAdv = new Function("tvMode", "SCREEN_LAPSED", "document", "lapsedCornerWanted", "into", advLine);
  function adv(mode, lapsed, isPromo){ var tc = { style: { display: "keep" } }; runAdv(mode, lapsed, { getElementById: function(id){ return id === "tvCorner" ? tc : null; } }, function(s){ return !s.querySelector(".tvpromo"); }, slide(isPromo)); return tc.style.display; }
  pass("advance(), lapsed, onto the QR slide: #tvCorner hidden", adv("ads", true, true) === "none", adv("ads", true, true));
  pass("advance(), lapsed, onto its own slide: #tvCorner shows", adv("ads", true, false) === "", adv("ads", true, false));
  pass("advance(), a paying venue: #tvCorner untouched", adv("ads", false, false) === "keep");

  var cornerLine = line(/if\(tvMode==="ads"\)\{ var tc=document\.getElementById\("tvCorner"\);[^\n]*?\}(?=\s*\/\/)/, TV, "the #tvCorner line");
  var runCorner = new Function("tvMode", "document", "lapsedCornerWanted", cornerLine);
  function show(mode, wanted){ var tc = { style: { display: "keep" } }; runCorner(mode, { getElementById: function(id){ return id === "tvCorner" ? tc : null; } }, function(){ return wanted; }); return tc.style.display; }
  pass("ads mode, a paying venue: #tvCorner is hidden", show("ads", false) === "none", show("ads", false));
  pass("ads mode, a lapsed venue's slide: #tvCorner shows", show("ads", true) === "", show("ads", true));
  pass("a game screen: #tvCorner left to the game", show("trivia", false) === "keep");

  print("\n== the QR slide itself (vp-tvhold.js) ==");
  var w = {}, d = { getElementById: function(){ return {}; }, documentElement: { setAttribute: function(){}, removeAttribute: function(){} } };
  new Function("window", "document", HOLD)(w, d);
  var H = w.VPTvHold || {};
  var html = H.promoHtml ? H.promoHtml() : "";
  pass("promoHtml is there", typeof H.promoHtml === "function");
  pass("it is a .tvpromo slide (what lapsedCornerWanted looks for)", /class="tvpromo /.test(html));
  pass("it carries the venueplay QR canvas", /data-vp-promo-qr="1"/.test(html));
  pass("game order: trivia, musical bingo, bingo and raffles", /Trivia, musical bingo, bingo and raffles/.test(html));
  pass("no price and no offer on it", !/\$|offer|free/i.test(html));
  var drawn = [];
  w.VPQR = { draw: function(el, url){ drawn.push([el.k, url]); } };
  H.drawSetupQr({ querySelectorAll: function(s){ return s === "[data-vp-promo-qr]" ? [{ k: "promo" }] : []; } });
  pass("the QR opens the home page, tagged lapsed-screen", drawn.length === 1 && drawn[0][0] === "promo" && drawn[0][1] === "https://venueplay.com.au/?utm_source=tv&utm_medium=qr&utm_campaign=lapsed-screen", JSON.stringify(drawn));

}
