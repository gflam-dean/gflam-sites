/* EVERY EMAIL WEARS THE CURRENT BRAND (Dean, 5 Nov 2026: "emails need logo and rebrand too"; target release 8 Nov).

   The logo is the supplied kit file (logo-kit-1nov/png/venueplay-horizontal-on-dark.png and -on-light.png, trimmed,
   560 px wide), hosted at venueplay.com.au/logos/. Never the old rebuilt files (venueplay_primary_rebuilt.png,
   venueplay_primary_dark.png). The band is brand near-black #0A0A0B, not the old #12101a. Lowercase venueplay, no Gflam
   Group on paperwork, no em or en dashes. Runs the real card functions lifted out of the Worker and reads every
   template under venueplay/emails/. */
var bad = 0, ran = 0;
function pass(n, c, x) { if (typeof n !== "string") throw new Error("name first");
  if (typeof c !== "boolean") throw new Error("condition must be a boolean: " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (x ? "   " + x : "")); if (!c) bad++; }
function find(rel) { var t = [rel, "../" + rel]; for (var i = 0; i < t.length; i++) { try { var s = readFile(t[i]); if (s && s.length > 200) return s; } catch (e) {} } throw new Error("cannot find " + rel); }
function bytes(rel) { var t = [rel, "../" + rel]; for (var i = 0; i < t.length; i++) { try { var b = readFile(t[i], "binary"); if (b && b.length > 100) return b; } catch (e) {} } throw new Error("cannot find " + rel); }
function lift(src, name) { var m = new RegExp("(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src); if (!m) throw new Error("no " + name);
  var i = src.indexOf("{", m.index), d = 0; for (var j = i; j < src.length; j++) { if (src[j] === "{") d++; else if (src[j] === "}") { d--; if (!d) return src.slice(m.index, j + 1); } } throw new Error("unbalanced " + name); }

var W = find("venueplay-backend/worker/venueplay-api-FULL.js");
var VP_ABN = (/const VP_ABN = '([^']+)'/.exec(W) || [, ""])[1];
eval(lift(W, "vpaEsc")); eval(lift(W, "vpaEmailDocument")); eval(lift(W, "vpaVenueEmailCard")); eval(lift(W, "vpaStaffPill")); eval(lift(W, "vpaStaffSubject")); eval(lift(W, "vpaStaffCard")); eval(lift(W, "helpEmailCard"));
/* THE HEADER LOGO HAS ITS OWN NEAR-BLACK BAKED IN (Dean, 5 Nov 2026): on his iPhone in dark mode the band turned light
   and the white wordmark on a transparent PNG vanished. So every header uses venueplay-email-header-solid.png (the kit
   on-dark file on #0A0A0B with padding, no alpha channel) and its cell carries bgcolor="#0A0A0B" as well as the CSS. */
var DARK = "https://venueplay.com.au/logos/venueplay-email-header-solid.png";
var HEAD = /<td bgcolor="#0A0A0B" style="background:#0A0A0B;padding:20px \d+px">\s*<img src="https:\/\/venueplay\.com\.au\/logos\/venueplay-email-header-solid\.png"/;
var RETIRED = /venueplay_primary_rebuilt|venueplay_primary_dark|#12101a/i;

/* 1. the hosted logo files are real PNGs, 560 wide, one per background */
["venueplay/logos/venueplay-email-on-dark.png", "venueplay/logos/venueplay-email-on-light.png"].forEach(function (f) {
  var b = bytes(f), w = (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19];
  pass(f + " is a PNG, 560 px wide (the kit file, trimmed)", b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && w === 560, "width " + w);
});

(function () {
  var f = "venueplay/logos/venueplay-email-header-solid.png", b = bytes(f), w = (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19];
  pass(f + " is a PNG with NO alpha channel (colour type 2, truecolour), 600 px wide: the near-black is in the picture", b[0] === 0x89 && b[1] === 0x50 && w === 600 && b[25] === 2, "width " + w + ", colour type " + b[25]);
})();

/* 1b. the email SIGNATURE logo (INBOX 814, 26 Nov 2026): the people's signatures (Dean's, hello@, support@...) point at
   https://venueplay.com.au/logos/venueplay-email-signature-480-w.png, so a missing or wrong file is a broken image in
   every signature. A PNG, 480 x 96 (shown at 240 for retina), small enough for a signature. INBOX 831 (26 Nov): it must be
   SOLID: colour type 2 (truecolour, no alpha), else a dark-mode client paints black ink on black. New file name (-w) so a
   client that cached the see-through one fetches the white one. */
(function () {
  var f = "venueplay/logos/venueplay-email-signature-480-w.png", b = bytes(f);
  var w = (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], h = (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23];
  pass(f + " is a PNG, 480 x 96, under 100 KB", b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && w === 480 && h === 96 && b.length < 100000, "width " + w + ", height " + h + ", " + b.length + " bytes");
  pass(f + " has NO alpha channel (8-bit colour type 2): a solid white background, the black logo shows in dark mode", b[24] === 8 && b[25] === 2, "bit depth " + b[24] + ", colour type " + b[25]);
})();

/* 2. the Worker: no retired logo file or old ink anywhere, and no Gflam Group on a paper email */
pass("the Worker names no retired logo file and not the old #12101a", !RETIRED.test(W), (RETIRED.exec(W) || [""])[0]);
pass("no email says \"Gflam Group, ABN\"", W.indexOf("Gflam Group, ABN") === -1);
pass("the logos the Worker uses are the solid header and the on-light kit file only, never the transparent on-dark one", (W.match(/\/logos\/venueplay[-_a-z]*\.png/g) || []).every(function (m) { return /venueplay-email-(header-solid|on-light)\.png/.test(m); }), (W.match(/\/logos\/venueplay[-_a-z]*\.png/g) || []).join(" "));

/* 3. the cards, run */
var card = vpaVenueEmailCard("pre", "<p>Hello</p>", "Title");
pass("the venue card: kit logo on a near-black band, alt venueplay, a full document", card.indexOf(DARK) !== -1 && HEAD.test(card) && card.indexOf('alt="venueplay"') !== -1 && /^<!doctype html>/i.test(card));
pass("the venue card: Manrope first in the font stack", card.indexOf("font-family:Manrope,") !== -1);
var staff = vpaStaffCard("<p>x</p>", "Alert");
pass("a staff alert wears the same card and logo", HEAD.test(staff) && staff.indexOf("<p>x</p>") !== -1 && staff.indexOf("#0A0A0B") !== -1);
var help = helpEmailCard(false, "<p>Hi</p>", "foot", "T", "pre");
pass("the help desk reply card: kit logo on near-black, pink rule", /<td bgcolor="#0A0A0B" style="background:#0A0A0B;padding:20px 28px"><img src="https:\/\/venueplay\.com\.au\/logos\/venueplay-email-header-solid\.png"/.test(help) && help.indexOf("background:#FF1F8E") !== -1 && !RETIRED.test(help));
pass("the PartyPlay help card keeps its own logo (drawn on white, so its band is white), with bgcolor too", /<td bgcolor="#ffffff" style="background:#ffffff;[^>]*><img src="https:\/\/partyplay\.com\.au\/logos\/partyplay-email-logo\.png"/.test(helpEmailCard(true, "<p>Hi</p>", "foot", "T", "p")));

/* 4. every template on the site */
["welcome", "welcome-group", "welcome-hq", "welcome-prospect", "venue-onboarding", "prospect-reminder", "upcoming-payment", "upcoming-payment-group"].forEach(function (n) {
  var h = find("venueplay/emails/" + n + ".html");
  pass(n + ": the solid-background logo in a bgcolor near-black header cell, lowercase alt", HEAD.test(h) && h.indexOf('alt="venueplay"') !== -1 && h.indexOf("venueplay-email-on-dark.png") === -1);
  pass(n + ": nothing retired, no Gflam, no dash, no capital VenuePlay in what is sent", !RETIRED.test(h) && !/gflam/i.test(h.replace(/<!--[\s\S]*?-->/g, "")) && !/[—–]|&mdash;|&ndash;/.test(h.replace(/<!--[\s\S]*?-->/g, "")) && !/VenuePlay/.test(h.replace(/<!--[\s\S]*?-->/g, "")));
  pass(n + ": Manrope first, and no .dev link", h.indexOf("Manrope,-apple-system") !== -1 && !/\.dev\b/.test(h));
});
/* 5. every staff email says what it is and whether it needs them (Dean, 5 Nov 2026) */
pass("subjects start \"venueplay \u00b7 Action needed:\", \"venueplay \u00b7 FYI:\" or \"venueplay \u00b7 Urgent:\"", vpaStaffSubject("action", "x") === "venueplay \u00b7 Action needed: x" && vpaStaffSubject("fyi", "x") === "venueplay \u00b7 FYI: x" && vpaStaffSubject("urgent", "x") === "venueplay \u00b7 Urgent: x");
var pa = vpaStaffCard("<p>x</p>", "A", "action"), pf = vpaStaffCard("<p>x</p>", "A", "fyi"), pu = vpaStaffCard("<p>x</p>", "A", "urgent");
pass("the card opens with a pink ACTION NEEDED pill", /background:#FF1F8E;color:#ffffff[^>]*>ACTION NEEDED</.test(pa) && pa.indexOf("ACTION NEEDED") < pa.indexOf("<p>x</p>"));
pass("a grey FOR YOUR INFO pill", /background:#E4E4EA[^>]*>FOR YOUR INFO</.test(pf));
pass("a red URGENT pill", /background:#D92D20;color:#ffffff[^>]*>URGENT</.test(pu));
pass("every staff send in the Worker is labelled (no staff subject goes out bare)", /vpaStaffSubject\(leaving \? 'urgent' : 'fyi'/.test(W) && /function vpaAlertSubject[\s\S]{0,400}vpaStaffSubject\(/.test(W) && /function helpAlertSubject[\s\S]{0,300}vpaStaffSubject\(/.test(W));
print(bad ? "\n" + bad + " of " + ran + " FAILED" : "\nALL " + ran + " CHECKS PASSED");
if (bad) throw new Error("email rebrand checks failed");
