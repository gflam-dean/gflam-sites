/* HQ > VENUES > DETAILS FITS A 390 PX PHONE (row hq-details-390, 4 Dec 2026).

   helpdesk-hq-in-chrome went red at 390 px on e04ad2c4d: in a venue's Details the help desk buttons ran from x=39 to
   x=407, 17 px past the screen. The Details is one <td colspan="5"> of the Venues table, and a table column is as wide
   as the widest thing that cannot wrap in it. The account manager commit (0888573eb) put a <select> there with
   width:auto, as wide as its longest option "Not set (whoever has been emailing them)", and a max-width:100% that
   does not cap a table cell (the cell grows to fit it instead). The fix in hq.html: under 700 px every <select> in a
   Details row is capped at a SCREEN width, calc(100vw - 96px), which a table cell cannot grow past.

   No browser here (Chrome is main's: helpdesk-hq-in-chrome measures the real thing). This reads hq.html's own CSS,
   works the space out from the page's own gutters, borders and padding, and RUNS the real vp-account-manager-hq.js
   to get the dropdown it draws into a venue's Details.
   Run: jsc tools/test-hq-details-390.js */
var bad = 0, ran = 0;
function ok(n, c, saw){ ran++; if (c) print("  ok   " + n); else { bad++; print("  FAIL " + n + (saw !== undefined ? "   saw: " + saw : "")); } }

var HQ = readFile("venueplay/app/hq.html");
var AM = readFile("venueplay/app/vp-account-manager-hq.js");
var HD = readFile("venueplay/app/vp-helpdesk-hq.js");

/* The page's <style>, comments out, so a rule written in a comment never counts. */
var CSS = (HQ.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1].replace(/\/\*[\s\S]*?\*\//g, "");

/* Every @media block, its query and its body, by brace matching. */
function mediaBlocks(css){
  var out = [], re = /@media\s*([^{]+)\{/g, m;
  while ((m = re.exec(css))) {
    var depth = 1, i = re.lastIndex;
    while (i < css.length && depth) { if (css[i] === "{") depth++; else if (css[i] === "}") depth--; i++; }
    out.push({ q: m[1].replace(/\s+/g, ""), body: css.slice(re.lastIndex, i - 1) });
    re.lastIndex = i;
  }
  return out;
}
function decl(body, sel){
  var esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  var m = body.match(new RegExp("(^|[}\\s])" + esc + "\\s*\\{([^}]*)\\}"));
  return m ? m[2] : null;
}
function px(v){ var m = /(-?\d+(?:\.\d+)?)px/.exec(v || ""); return m ? +m[1] : NaN; }
/* A padding shorthand's horizontal value (1, 2, 3 or 4 values). */
function padX(v){ var p = String(v || "").trim().split(/\s+/); return px(p.length === 1 ? p[0] : p[1]); }

print("\n1. The rule: under 700 px a Details dropdown is capped at a screen width");
var M700 = mediaBlocks(CSS).filter(function(b){ return b.q === "(max-width:700px)" && /\.vtable\{min-width:0\}/.test(b.body); })[0];
ok("hq.html has the Venues table's phone block (@media (max-width:700px), .vtable{min-width:0})", !!M700);
var RULE = M700 ? decl(M700.body, ".vtable tr.detail select") : null;
ok("in it: .vtable tr.detail select { ... }", RULE !== null, M700 && M700.body.slice(0, 200));
var CAP = RULE && /max-width:\s*calc\(\s*100vw\s*-\s*(\d+)px\s*\)\s*!important/.exec(RULE);
ok("the cap is a SCREEN width, max-width:calc(100vw - Npx) !important (a percentage does not cap a table cell; !important beats the dropdown's own inline max-width:100%)", !!CAP, RULE);
ok("and min-width:0, so nothing gives it a floor wider than the cap", !!RULE && /(^|;)\s*min-width:\s*0(px)?\s*(;|$)/.test(RULE), RULE);
var outside = CSS.replace(M700 ? M700.body : "", "");
ok("phone only: the rule is in no other place, so the desk layout does not move", !/tr\.detail\s+select/.test(outside));

print("\n2. The cap fits inside the Details at every phone width, worked out from the page's own CSS");
var WRAP = decl(CSS, ".wrap"), PANEL = decl(CSS, ".panel"), DTD = decl(CSS, ".detail td");
var gut = WRAP ? padX((/padding:([^;]+)/.exec(WRAP) || [])[1]) : NaN;
var bord = PANEL ? px((/border:([^;]+)/.exec(PANEL) || [])[1]) : NaN;
var tdp = DTD ? padX((/padding:([^;]+)/.exec(DTD) || [])[1]) : NaN;
ok("read: page gutter 22, panel border 1, Details padding 16 (each side)", gut === 22 && bord === 1 && tdp === 16, [gut, bord, tdp].join(" / "));
var EDGES = 2 * (gut + bord + tdp);   // 78: the Details' content box is the screen less this
var N = CAP ? +CAP[1] : NaN;
[320, 360, 375, 390, 414, 430, 700].forEach(function(W){
  var room = W - EDGES, cap = W - N;
  /* helpdesk-hq-in-chrome wants every button 4 px or more inside the screen; the Details' content box ends 39 px in. */
  ok("at " + W + " px: the dropdown's widest (" + cap + ") fits the Details' room (" + room + ")", cap <= room, cap + " > " + room);
});
ok("and it is still a usable dropdown at 320 px: 200 px or wider", (320 - N) >= 200, 320 - N);

print("\n3. What it caps: the REAL account manager dropdown in a venue's Details");
var win = { document: null };
(new Function("window", AM + "\n//# sourceURL=vp-account-manager-hq.js"))(win);
var T = win.VPAccountManager && win.VPAccountManager._t;
ok("vp-account-manager-hq.js runs and hands out its venue block", !!(T && T.venueHtml && T.S));
var html = "";
if (T) {
  T.S.team = [{ id: "a1", kind: "admin", active: true, display_name: "Dean" }, { id: "s1", kind: "sender", active: true, display_name: "Harry Finch" }];
  html = T.venueHtml("v-1");
}
var sel = /<select\b[^>]*>/.exec(html);
ok("a venue's account manager is a <select> (so .vtable tr.detail select is the rule that reaches it)", !!sel, html.slice(0, 200));
ok("its own width is auto, as wide as its longest option (why it needs the cap)", !!sel && /width:auto/.test(sel[0]) && /Not set \(whoever has been emailing them\)/.test(html), sel && sel[0]);
/* 40 characters at 12.5 px in a plain sans fallback (about 0.6 em each) plus its 35 px padding and 2 px border: wider
   than the 312 px of room at 390. The cap brings it to 294. */
var est = Math.round(40 * 0.6 * 12.5 + 35 + 2);
ok("uncapped it would be about " + est + " px, more than the " + (390 - EDGES) + " px of room at 390; capped it is " + Math.min(est, 390 - N),
   est > 390 - EDGES && Math.min(est, 390 - N) <= 390 - EDGES, est);
var DT = /dt\.innerHTML='<td colspan="5">'[\s\S]*?gaming\+/.exec(HQ);
ok("hq.html puts the account manager box (data-vpam) and the help desk box (data-vphd) in the same Details cell", !!DT && /data-vpam=/.test(DT[0]) && /data-vphd=/.test(DT[0]));

print("\n4. The help desk row in the Details still wraps (it was never the culprit)");
ok(".vphd .vphdh (Help desk + New ticket for this venue) is a wrapping flex row", /\.vphd \.vphdh\{display:flex;[^}]*flex-wrap:wrap/.test(HD));
ok("a ticket's subject can shrink: .vphd .hdpast .subj has min-width:0 and an ellipsis", /\.vphd \.hdpast \.subj\{[^}]*min-width:0;[^}]*text-overflow:ellipsis/.test(HD));

if (bad) print("\n" + (ran - bad) + " of " + ran + " checks passed");
else print("\nALL " + ran + " CHECKS PASSED");
