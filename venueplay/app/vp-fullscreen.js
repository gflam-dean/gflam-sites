/* PHONE FULL SCREEN, ONE COPY FOR EVERY PLAYER PHONE (2 Nov 2026).
   Loaded by play.html (bingo), app/trivia/play.html and app/musical/play.html.

   1. THE BUTTON. Any element with data-vp-fs is a "Full screen" button. It shows only where full
      screen can actually happen: a touch device (Android phone, iPad) whose browser has the
      Fullscreen API, on a page that is not inside a frame (the sales page shows these phones in
      iframes) and not already opened from the home screen. A tap ENTERS full screen; the button
      hides itself while full screen is on and comes back when the player leaves it (back gesture,
      swipe). It never toggles out, so a stray tap cannot throw a player out mid-game.
      The buttons live in the page's own flow (the ticket's size row, the "You're in" screen),
      never position:fixed, so they cannot sit over the BINGO button, the answers or a ticket.

   2. THE IPHONE TIP. An iPhone has no Fullscreen API. The way to full screen there is Add to Home
      Screen, which the pages support (manifest + apple-mobile-web-app-capable). So once per device
      the phone says: "Tip: tap Share, then Add to Home Screen, for full screen next time."
      Only when the page says it is quiet (the page passes quiet(); the pages say yes only on the
      end-of-game screens), never in a frame, never when already on the home screen. It is in the
      page flow under the header, never over a control. It hides at once if the page stops being
      quiet. It counts as seen when the player taps "Got it" or it has been on screen 8 seconds;
      cut short before that, it may come back at the next quiet moment.

      WHY ONLY AT THE END OF A GAME: an iPhone home screen app keeps its own storage, apart from
      Safari's. A player who followed the tip mid-session would come back with a new phone key
      (vp-phonekey.js), so as a second player. "Next time" is the honest timing.

   VPFullscreen.init({ quiet: function(){ return bool }, tipAfter: element })
   VPFullscreen.state()   for the tests: what the phone decided and what is showing. */
(function(root){
  "use strict";
  var doc = root.document, nav = root.navigator || {};
  var SEEN_KEY = "vp-fs-tip-seen";
  // THE TIP WORDS, ONE PLACE (Dean may pick: as is / "After tonight: tap Share, then Add to Home Screen, for full screen next time." / trivia only / none).
  var TIP_TEXT = "Tip: tap Share, then Add to Home Screen, for full screen next time.";
  var QUIET_FOR_MS = 2000;      // quiet this long before the tip appears (no flash on a view change)
  var SEEN_AFTER_MS = 8000;     // on screen this long counts as read
  var S = { shows: 0, taps: 0, tip: "off", onFor: 0 };
  var opts = {}, tipEl = null, timer = null, quietSince = 0, shownAt = 0;

  function el(){ return doc.documentElement; }
  function canFs(){
    var e = el();
    var enabled = doc.fullscreenEnabled === true || doc.webkitFullscreenEnabled === true;
    return enabled && !!(e.requestFullscreen || e.webkitRequestFullscreen);
  }
  function touch(){
    if((nav.maxTouchPoints || 0) > 0) return true;
    try{ return !!(root.matchMedia && root.matchMedia("(pointer: coarse)").matches); }catch(e){ return false; }
  }
  function framed(){ try{ return root.self !== root.top; }catch(e){ return true; } }
  function standalone(){
    if(nav.standalone === true) return true;
    // standalone only: Chrome also reports display-mode: fullscreen during ordinary element full
    // screen, and the manifest asks for standalone, so that query would only blur the two.
    try{ return !!(root.matchMedia && root.matchMedia("(display-mode: standalone)").matches); }catch(e){ return false; }
  }
  function iphone(){ return /iPhone|iPod/.test(nav.userAgent || ""); }
  // An app's own browser (Facebook, Instagram, TikTok, ...) says iPhone but has no Add to Home Screen: no tip there.
  function inApp(){ return /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Line\/|MicroMessenger|GSA\//.test(nav.userAgent || ""); }
  function isFull(){ return !!(doc.fullscreenElement || doc.webkitFullscreenElement); }
  function seen(){ try{ return root.localStorage.getItem(SEEN_KEY) === "1"; }catch(e){ return false; } }
  function markSeen(){ try{ root.localStorage.setItem(SEEN_KEY, "1"); }catch(e){} }

  function buttonWanted(){ return canFs() && touch() && !framed() && !standalone(); }
  function tipWanted(){ return iphone() && !inApp() && !canFs() && !framed() && !standalone() && !seen(); }

  function paintButtons(){
    var show = buttonWanted() && !isFull();
    var bs = doc.querySelectorAll("[data-vp-fs]");
    for(var i = 0; i < bs.length; i++){ bs[i].style.display = show ? "" : "none"; }
  }
  function enter(){
    S.taps++;
    if(isFull() || !canFs()) return;
    var e = el(), rq = e.requestFullscreen || e.webkitRequestFullscreen;
    try{
      var p = rq.call(e);
      if(p && p.catch) p.catch(function(){ paintButtons(); });
    }catch(err){}
  }

  function css(){
    if(doc.getElementById("vpFsCss")) return;
    var s = doc.createElement("style"); s.id = "vpFsCss";
    s.textContent =
      ".vp-fsbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;align-self:center;margin:20px auto 0;" +
        "min-height:44px;padding:10px 18px;border-radius:999px;border:1px solid var(--line,rgba(255,255,255,.1));" +
        "background:var(--ink-3,#17171A);color:var(--text,#E7E7EC);font:700 14px/1 'Hanken Grotesk',system-ui,sans-serif;" +
        "letter-spacing:.02em;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
      ".vp-fsbtn:active{background:var(--pink,#FF1F8E);color:#fff;border-color:transparent}" +
      ".vp-fsbtn svg{width:16px;height:16px;flex:none}" +
      "@media (max-height:600px){.vp-fsbtn{margin-top:2px;min-height:32px;padding:4px 14px}}" +
      ".vp-fstip{margin:12px 18px 0;padding:12px 14px;border-radius:14px;display:flex;align-items:center;gap:12px;" +
        "background:rgba(255,31,142,.10);border:1px solid rgba(255,31,142,.40);color:inherit;font-size:14px;line-height:1.4;text-align:left}" +
      ".vp-fstip p{flex:1;margin:0}" +
      ".vp-fstip button{flex:none;min-height:40px;padding:8px 14px;border-radius:10px;border:none;background:var(--pink,#FF1F8E);color:#fff;" +
        "font:700 13px/1 'Hanken Grotesk',system-ui,sans-serif;cursor:pointer}";
    (doc.head || el()).appendChild(s);
  }

  function makeTip(){
    if(tipEl) return tipEl;
    tipEl = doc.createElement("div");
    tipEl.className = "vp-fstip"; tipEl.id = "vpFsTip"; tipEl.setAttribute("role", "note");
    tipEl.style.display = "none";
    var p = doc.createElement("p");
    p.textContent = TIP_TEXT;
    var b = doc.createElement("button"); b.type = "button"; b.id = "vpFsTipOk"; b.textContent = "Got it";
    b.addEventListener("click", function(){ markSeen(); hideTip(); S.tip = "seen"; stop(); });
    tipEl.appendChild(p); tipEl.appendChild(b);
    var after = opts.tipAfter || doc.querySelector(".ptop");
    if(after && after.parentNode) after.parentNode.insertBefore(tipEl, after.nextSibling);
    else (doc.body || el()).appendChild(tipEl);
    return tipEl;
  }
  function showTip(){ makeTip().style.display = ""; S.tip = "shown"; S.shows++; shownAt = Date.now(); }
  function hideTip(){
    if(tipEl && tipEl.style.display !== "none"){ S.onFor += Date.now() - shownAt; tipEl.style.display = "none"; }
    if(S.tip === "shown") S.tip = "waiting";
    if(S.onFor >= SEEN_AFTER_MS) markSeen();
  }
  function stop(){ if(timer){ root.clearInterval(timer); timer = null; } }

  function quietNow(){ try{ return !!(opts.quiet && opts.quiet()); }catch(e){ return false; } }
  function tick(){
    var now = Date.now(), q = quietNow();
    if(S.tip === "shown"){
      if(S.onFor + (now - shownAt) >= SEEN_AFTER_MS) markSeen();      // read; it stays up until the view changes
      if(!q || standalone()){
        hideTip(); quietSince = 0;
        if(seen()){ S.tip = "seen"; stop(); }
      }
      return;
    }
    if(!tipWanted()){ S.tip = seen() ? "seen" : "off"; stop(); return; }
    if(!q){ quietSince = 0; return; }
    if(!quietSince) quietSince = now;
    if(now - quietSince >= QUIET_FOR_MS) showTip();
  }

  function init(o){
    opts = o || {};
    css();
    var bs = doc.querySelectorAll("[data-vp-fs]");
    for(var i = 0; i < bs.length; i++){
      if(bs[i].getAttribute("data-vp-fs-wired")) continue;
      bs[i].setAttribute("data-vp-fs-wired", "1");
      bs[i].addEventListener("click", enter);
    }
    paintButtons();
    doc.addEventListener("fullscreenchange", paintButtons);
    doc.addEventListener("webkitfullscreenchange", paintButtons);
    if(tipWanted()){ S.tip = "waiting"; stop(); timer = root.setInterval(tick, 500); }
    else S.tip = seen() ? "seen" : "off";
  }

  function state(){
    var bs = doc.querySelectorAll("[data-vp-fs]"), shown = 0;
    for(var i = 0; i < bs.length; i++){ if(bs[i].style.display !== "none") shown++; }
    return { can: canFs(), touch: touch(), framed: framed(), standalone: standalone(), iphone: iphone(), full: isFull(),
             buttons: bs.length, buttonsShown: shown, tip: S.tip, tipShows: S.shows, taps: S.taps, seen: seen() };
  }

  root.VPFullscreen = { init: init, inApp: inApp, state: state, enter: enter, _tick: tick };
})(window);
