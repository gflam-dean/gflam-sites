/* ============================================================================
   OUTAGE NOTICE BANNER (Jobs row 343, Dean's yes 18 Nov 2026).

   A short plain-words note across the top of the HOST page when venueplay, or something it
   depends on, is having a bad time. It asks the Worker (GET /notice, cached about 60 seconds): HQ
   > Screens > Outage notice sets and clears it at once, with no release. Only when the Worker cannot be
   read does it ask /data/outage-notice.json (switched OFF by default: {"on":false}).

   The rules, each one run by tools/test-vp-outage.js:
     - nothing renders unless on is true AND start <= now < end AND there is text
     - the text is escaped (it is put in the page as text, never as HTML)
     - a fetch that fails, or a file that is not a notice, shows NOTHING and says nothing
       ("only show errors": a broken notice must never become a second fault)
     - only the host page (app/index.html) and HQ (app/hq.html, for the notice form's checks) load this file.
       Never tv.html, any game screen (each game's screen.html), a player phone (play.html) or the join pages.
   ========================================================================== */
(function(root){
  var MAX = 280;
  var WORKER_URL = "https://api.venueplay.com.au/notice";
  var FILE_URL = "/data/outage-notice.json";

  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }

  function ms(v){ if(typeof v!=="string" || !v) return NaN; var t=Date.parse(v); return t; }

  /* The notice if it is active at nowMs, else null. Anything odd is null. */
  function active(n, nowMs){
    try{
      if(!n || typeof n!=="object" || n.on!==true) return null;
      var text=typeof n.text==="string" ? n.text.replace(/\s+/g," ").trim() : "";
      if(!text) return null;
      var s=ms(n.start), e=ms(n.end);
      if(isNaN(s) || isNaN(e) || e<=s) return null;
      if(!(nowMs>=s && nowMs<e)) return null;
      return { text:text.slice(0,MAX), start:s, end:e };
    }catch(x){ return null; }
  }

  /* The banner's HTML. Empty string = nothing to show. */
  function html(n, nowMs){
    var a=active(n, nowMs); if(!a) return "";
    return '<div class="vp-outage-in" role="status"><b>Heads up</b> <span class="vp-outage-t">'+esc(a.text)+'</span></div>';
  }

  /* The file HQ asks to be published. start/end are ISO strings with an offset. Returns
     {ok:true, json} or {ok:false, why} in plain words. */
  function build(text, startIso, endIso){
    text=String(text==null?"":text).replace(/\s+/g," ").trim();
    if(!text) return { ok:false, why:"Write what venues should read." };
    if(text.length>MAX) return { ok:false, why:"Keep it under "+MAX+" characters." };
    if(/[\u2013\u2014]/.test(text)) return { ok:false, why:"Use a plain dash or full stops, not a long dash." };
    var s=ms(startIso), e=ms(endIso);
    if(isNaN(s) || isNaN(e)) return { ok:false, why:"Set a start and an end time." };
    if(e<=s) return { ok:false, why:"The end has to be after the start." };
    return { ok:true, json: JSON.stringify({ on:true, start:startIso, end:endIso, text:text }) };
  }

  /* Ask one address. Resolves to the notice object, or null when the address could not be read
     (rejects, throws, not ok, not JSON). A null is "could not ask", never "no notice". */
  function ask(fetchFn, url){
    try{
      return Promise.resolve(fetchFn(url,{cache:"no-store"})).then(function(r){
        if(!r || !r.ok) return null;
        return r.json();
      }).then(function(n){ return (n && typeof n==="object") ? n : null; },function(){ return null; });
    }catch(x){ return Promise.resolve(null); }
  }

  /* Look, paint if active (watch() repeats the look while the page is open). The Worker (instant: HQ switches it on and off) is asked first. Only if the
     Worker could not be read at all is the published file asked, as a fallback for the day the Worker is the
     thing that is down. A Worker that answers "no notice" is the answer: the file is not consulted, so a notice
     HQ has cleared can never come back from an old file. Every failure path leaves the page untouched. */
  function start(opts){
    try{
      var fetchFn=opts.fetch, el=opts.el, now=opts.now||function(){ return Date.now(); };
      if(!fetchFn || !el) return Promise.resolve(false);
      var primary=opts.url||WORKER_URL, fallback=("fallback" in opts) ? opts.fallback : FILE_URL;
      var fromWorker=true;
      return ask(fetchFn, primary).then(function(n){
        if(n!==null || !fallback) return n;
        fromWorker=false;
        return ask(fetchFn, fallback);
      }).then(function(n){
        var h=n ? html(n, now()) : "";
        if(!h){
          /* Only the WORKER saying "no notice" (or a notice outside its window) takes a banner that is up back down. A page
             that could not ask at all (n null), or only the old file said off because the Worker was down, leaves a banner
             that is already showing as it is: the Worker being down is the outage the notice is about. */
          if(n!==null && fromWorker){ try{ el.innerHTML=""; el.hidden=true; if(el.setAttribute) el.setAttribute("hidden",""); }catch(x){} }
          return false;
        }
        el.innerHTML=h; el.hidden=false; if(el.removeAttribute) el.removeAttribute("hidden");
        return true;
      }).then(function(v){ return v; },function(){ return false; });
    }catch(x){ return Promise.resolve(false); }
  }

  /* Keep looking while the host page stays open (hosts leave it up all night). One light look every
     EVERY ms (3 minutes), and none at all while the tab is hidden; when the tab comes back it looks at once
     if the last look is older than EVERY. Every look is start(), so every failure still leaves the page alone.
     opts takes the same fetch and el as start, plus the clock and timer for tests. Returns { stop }. */
  var EVERY=180000;
  function watch(opts){
    var tick=opts.setInterval || (root.setInterval && root.setInterval.bind(root));
    var untick=opts.clearInterval || (root.clearInterval && root.clearInterval.bind(root));
    var every=opts.every||EVERY, nowFn=opts.clock||function(){ return Date.now(); };
    var hidden=opts.isHidden||function(){ try{ return !!(root.document && root.document.hidden); }catch(x){ return false; } };
    var last=nowFn(), id=null, off=false;
    function look(){ if(off || hidden()) return; last=nowFn(); try{ start(opts); }catch(x){} }
    try{ if(tick) id=tick(look, every); }catch(x){}
    var onVis=function(){ if(!off && !hidden() && nowFn()-last>=every) look(); };
    try{ if(root.document && root.document.addEventListener) root.document.addEventListener("visibilitychange", onVis); }catch(x){}
    return { look:look, onVis:onVis, stop:function(){ off=true; try{ if(untick && id!==null) untick(id); }catch(x){} try{ if(root.document && root.document.removeEventListener) root.document.removeEventListener("visibilitychange", onVis); }catch(x){} } };
  }

  var api={ esc:esc, active:active, html:html, build:build, start:start, watch:watch, EVERY:EVERY, MAX:MAX };
  if(typeof module!=="undefined" && module.exports) module.exports=api;
  root.VPOutage=api;
})(typeof window!=="undefined" ? window : this);
