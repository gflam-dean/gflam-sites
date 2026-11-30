/* vp-trial-ads.js -- THE SAMPLE SLIDES AFTER THE DEMO GAME (Jobs row 285, rebuilt 30 Nov 2026 on today's code from the
   9 Nov fix/trial-plus branch; Dean 7 Nov 2026, INBOX 135 step 5; INBOX 412 step 6).

   After the demo's podium and its full leaderboard (VPDemo.endStep: the winner about 6 s, the board about 10 s) the demo
   console sends the TV to the venue's ADVERTISING. A brand-new venue usually has no slides of its own yet, so on the
   demo's own TV (the one /app/try.html and /app/play-quick.html frame: /tv?venue=<slug>&trial=1) the loop is built from
   what we know until they do:

     1. "Welcome to" the demo venue YOUR LOCAL (30 Nov 2026: never the venue's own name or logo, because made-up sample
        slides must never sit under a real venue's name; Dean's 9 Nov "their logo" idea waits for his word);
     2. a WHAT'S ON slide from the games they ticked (setup_answers.games, house order, trivia first) and their game
        nights if known (setup_answers.nights);
     3. two SAMPLE slides with NO PRICE (Dean 16 Nov 2026: "Don't touch a price"): a trivia night and the kitchen hours.
     ONLY when the wall has NOTHING of the venue's own (no slide, draw, raffle or What's on; review 30 Nov 2026, MUST 1):
     its real name or nights never share a loop with these.
     Every one of the four is marked as a sample slide.

   Their REAL slides win: the moment the venue's own screen has one slide, mix() hands back the real loop and every
   placeholder goes. Never on any TV but the demo's (?trial=1), never on the sales demo (?demo=1; tv.html checks),
   and nothing here is saved or sent.

   The answers ride in the TV's address (&tg=trivia,musical&tn=tue,fri), built by query() from the signed-in venue's
   own answers and read back by read(), which keeps only the known keys: nothing typed by anyone reaches the wall
   from the address.

   NOT HERE: their own slides made while they play (the slide maker, Jobs 410), a looping video slide (Jobs 289),
   and a venue's REAL TV opened by its screen code (it never gets trial=1, so it never shows these samples).

   The look (Dean's "really professional", no AI look): the brand's own type (Anton for the big words, Hanken
   Grotesk and Manrope for the rest), near-black with one soft warm light, sentence case labels with no letter
   spacing, no dots, no pills, no dashes before a label. Plain ES5, so the older TVs run it.
   No em dashes in anything a person reads; lowercase venueplay. */
(function (root) {
  "use strict";
  /* The games in the house order, trivia first; the keys are setup_answers.games' (vp-firstrun.js GAMES). */
  var GAMES = [["trivia", "Trivia"], ["musical", "Musical bingo"], ["bingo", "Bingo"], ["raffles", "Raffles"], ["members", "Members draws"]];
  var NIGHTS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
  /* The demo venue's name on every sample (the standard demo name, as in the social posts), and the two sample slides:
     NO PRICE, no offer, no real venue (test-trial-ads.js fails on a $, dollars, %, "off", "free" or a real venue name). */
  var DEMO_NAME = "Your Local";
  var DEALS = [
    { head: "Trivia night", line: "Bring a team.", big: "7pm" },   // no day: it must not clash with the nights they ticked (review 30 Nov)
    { head: "Kitchen open", line: "Meals every night", big: "Till 9" }
  ];
  /* How long each sample slide stays up. The TV's loop is set by the clock (every TV agrees), so it can start on any of the four:
     the pages that show it (try.html ADS_SEEN_MS, vp-quick-config.js ADS_HOLD_MS) hold at least one whole loop, SECS x 4. */
  var SECS = 5;
  var SAMPLE_LINE = "Sample slide. Add your own when you set up.";

  function keysIn(list, want) {
    var out = [];
    if (!want || typeof want.length !== "number") return out;
    for (var i = 0; i < list.length; i++) {
      for (var k = 0; k < want.length; k++) if (String(want[k]) === list[i][0]) { out.push(list[i][0]); break; }
    }
    return out;
  }
  function labels(list, keys) {
    var out = [];
    for (var i = 0; i < list.length; i++) if (keys.indexOf(list[i][0]) >= 0) out.push(list[i][1]);
    return out;
  }
  function joinAnd(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function text(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* The TV's address part, from a venue's setup_answers ({ games:[], nights:[] }): known keys only. */
  function query(answers) {
    var a = answers || {}, g = keysIn(GAMES, a.games), n = keysIn(NIGHTS, a.nights);
    return "&trial=1" + (g.length ? "&tg=" + g.join(",") : "") + (n.length ? "&tn=" + n.join(",") : "");
  }
  /* The trial's answers back out of a TV address, or null when this is not the trial's TV. */
  function read(search) {
    var s = String(search || "");
    if (!/[?&]trial=1(&|$)/.test(s)) return null;
    function list(name) { var m = new RegExp("[?&]" + name + "=([^&#]{0,200})").exec(s); return m ? m[1].split(",") : []; }
    return { games: keysIn(GAMES, list("tg")), nights: keysIn(NIGHTS, list("tn")) };
  }

  /* THE PLACEHOLDERS for o = { games:[keys], nights:[keys] }. Any name or logo handed in is NOT used: the samples are
     always Your Local's. Trivia stands in when no games were ticked: it is the game they have just played. */
  function slides(o) {
    o = o || {};
    var out = [{ kind: "name", name: DEMO_NAME, sample: true }];
    var g = keysIn(GAMES, o.games); if (!g.length) g = ["trivia"];
    out.push({ kind: "whatson", games: labels(GAMES, g), nights: labels(NIGHTS, keysIn(NIGHTS, o.nights)), sample: true });
    for (var i = 0; i < DEALS.length; i++) out.push({ kind: "deal", head: DEALS[i].head, line: DEALS[i].line, big: DEALS[i].big, sample: true });
    return out;
  }

  /* THE ONE RULE THE TV ASKS: its loop entries as it built them (the venue's own slides, draws, raffles, What's on),
     and the trial's games and nights. ANYTHING of its own: the real loop, untouched. Nothing: the four placeholders.
     Not the trial's TV: untouched. */
  function mix(entries, o) {
    entries = entries || [];
    if (!o || !o.on) return entries;
    if (entries.length) return entries;
    var p = slides(o), out = [];
    for (var k = 0; k < p.length; k++) out.push({ type: "trial", p: p[k], secs: SECS });   // SECS each, so the whole set fits the demo's short look at the ads
    return out;
  }

  function cls(p) { return "vpta vpta-" + ((p && p.kind) || "x"); }
  function html(p) {
    p = p || {};
    var body = "";
    if (p.kind === "name") {
      body = '<div class="vpta-in"><div class="vpta-welcome">Welcome to</div><div class="vpta-name">' + text(p.name) + '</div></div>';
    } else if (p.kind === "whatson") {
      var rows = "";
      for (var i = 0; i < (p.games || []).length; i++) rows += '<div class="vpta-row">' + text(p.games[i]) + '</div>';
      body = '<div class="vpta-in"><div class="vpta-head">What’s on</div><div class="vpta-rows">' + rows + '</div>' +
             (p.nights && p.nights.length ? '<div class="vpta-nights">' + text(joinAnd(p.nights)) + '</div>' : "") + '</div>';
    } else if (p.kind === "deal") {
      body = '<div class="vpta-in vpta-split"><div class="vpta-words"><div class="vpta-head">' + text(p.head) + '</div>' +
             '<div class="vpta-line">' + text(p.line) + '</div></div><div class="vpta-big">' + text(p.big) + '</div></div>';
    } else return "";
    return body + (p.sample ? '<div class="vpta-sample">' + text(SAMPLE_LINE) + '</div>' : "");
  }

  /* The look, put in the page once (the TV calls it when it first draws a placeholder). Sized in cqw like
     every other slide on the wall, so a 1920 TV, a laptop's frame and a phone's frame all scale together. */
  var CSS = [
    ".vpta{background:radial-gradient(900px 520px at 78% 12%, rgba(245,165,36,.13), transparent 62%), linear-gradient(165deg,#141110,#070708)}",
    ".vpta .vpta-in{display:flex;flex-direction:column;align-items:center;justify-content:center;max-width:84cqw}",
    ".vpta .vpta-welcome{font-family:'Manrope',sans-serif;font-weight:600;font-size:clamp(14px,2.6cqw,34px);color:#C9C9D1;margin-bottom:1.2cqw}",
    ".vpta .vpta-name{font-family:'Anton',sans-serif;text-transform:uppercase;font-size:clamp(40px,11cqw,150px);line-height:.98;color:#FFFFFF;text-wrap:balance;overflow-wrap:normal;hyphens:none}",
    ".vpta .vpta-head{font-family:'Anton',sans-serif;text-transform:uppercase;font-size:clamp(34px,8cqw,110px);line-height:1;color:#FFFFFF}",
    ".vpta .vpta-rows{margin-top:2.6cqw;min-width:44cqw}",
    ".vpta .vpta-row{font-family:'Hanken Grotesk',Manrope,sans-serif;font-weight:800;font-size:clamp(18px,3.8cqw,52px);color:#FFFFFF;padding:1.1cqw 0;border-top:1px solid rgba(255,255,255,.14)}",
    ".vpta .vpta-row:last-child{border-bottom:1px solid rgba(255,255,255,.14)}",
    ".vpta .vpta-nights{margin-top:2.2cqw;font-family:'Manrope',sans-serif;font-weight:600;font-size:clamp(14px,2.6cqw,34px);color:#F5A524}",
    ".vpta .vpta-split{flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2cqw 6cqw;width:80cqw;max-width:80cqw;text-align:left}",
    ".vpta .vpta-split .vpta-words{flex:1 1 auto;min-width:0}",
    ".vpta .vpta-line{margin-top:1.6cqw;font-family:'Manrope',sans-serif;font-weight:600;font-size:clamp(15px,3cqw,40px);color:#E7E7EC;line-height:1.3}",
    ".vpta .vpta-big{flex:0 0 auto;font-family:'Anton',sans-serif;text-transform:uppercase;font-size:clamp(36px,12cqw,170px);line-height:1;color:#F5A524}",
    ".vpta .vpta-sample{position:absolute;left:0;right:0;bottom:3.2cqw;padding:0 6cqw;text-align:center;font-family:'Manrope',sans-serif;font-weight:500;font-size:clamp(14px,2.2cqw,32px);line-height:1.3;color:#C9C9D1}"
  ].join("\n");
  function addStyle(doc) {
    doc = doc || root.document;
    if (!doc || !doc.getElementById || doc.getElementById("vpTrialAdsCss")) return false;
    var s = doc.createElement("style"); s.id = "vpTrialAdsCss"; s.textContent = CSS;
    (doc.head || doc.body || doc.documentElement).appendChild(s);
    return true;
  }

  root.VPTrialAds = { SECS: SECS, GAMES: GAMES, NIGHTS: NIGHTS, DEMO_NAME: DEMO_NAME, DEALS: DEALS, SAMPLE_LINE: SAMPLE_LINE, CSS: CSS,
                      query: query, read: read, slides: slides, mix: mix, cls: cls, html: html, addStyle: addStyle };
})(typeof window !== "undefined" ? window : this);
