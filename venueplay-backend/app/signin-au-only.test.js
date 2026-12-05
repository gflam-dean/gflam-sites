/* A NUMBER OUTSIDE AUSTRALIA IS TOLD WHY, PLAINLY (18 Nov 2026).

   The SMS hook now texts Australian mobiles only (venueplay-sms-hook.js, SMS GUARD). Its refusal carries its own
   words, but Supabase may turn any refusal from the hook into its own generic error, so the sign-in screen cannot
   rely on those words. Before this, a host who typed a number from outside Australia read "We could not send a text
   right now. Use the email option below." That is honest but does not say why, and sends them to an email link.

   So the page reads the one thing it knows for certain: the number it sent. A failed send to a number that is not
   +614 and eight digits says that sign-in texts go to Australian mobiles only. It does this ONLY when a send has
   already failed: the page still sends every number exactly as before, so if the hook is ever switched to watch or
   off, nobody is stopped by the page. An Australian mobile whose send fails reads the old words, byte for byte.

   Also: "+61 0412 345 678" and "0061 412 345 678" used to be sent as +610412345678 and +61061412345678, which no
   provider or hook takes. toE164 now gives +61412345678 for both. Every shape that already worked is unchanged.

   This runs the REAL sign-in script from index.html against a fake page and a fake Supabase client, as
   signin-email-fallback.test.js does, and presses the buttons.

   Run: jsc venueplay-backend/app/signin-au-only.test.js */
var bad = 0, ran = 0;
function pass(n, c, x) {
  if (typeof n !== "string") throw new Error("name first");
  if (typeof c !== "boolean") throw new Error("condition must be a boolean: " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (x ? "   " + x : "")); if (!c) bad++;
}
function find(rel) {
  var t = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < t.length; i++) { try { var s = readFile(t[i]); if (s && s.length > 500) return s; } catch (e) {} }
  throw new Error("cannot open " + rel);
}
var APP = find("venueplay/app/index.html");
var A = APP.indexOf("// ================= SIGN IN (real Supabase phone OTP)");
var B = APP.indexOf("  // demo bypass shortcuts removed", A);
pass("the sign-in script is still one block in index.html", A > 0 && B > A);
var SIGNIN = APP.slice(A, B);

/* The words, exactly. If they change, change them here on purpose. */
/* 28 Nov 2026: the call line is now the support hours line (INBOX 884), the same words as every other place showing the number. */
var AU_ONLY = "Sign-in texts only go to Australian mobile numbers (starting 04). This number cannot get a sign-in code. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).";
var OLD_FAILED = "We could not send a text right now. Use the email option below. Still stuck? Email support@venueplay.com.au and we will get you in.";
var OLD_THEIRS = "That number did not look right. Check it and try again.";

/* ---- a fake page ---- */
var EL = {};
function el(id) {
  if (EL[id]) return EL[id];
  var cls = {}, h = {};
  if (/^(stepCode|emailAlt|emailAltMsg)$/.test(id)) cls.hidden = true;   // as the markup ships
  var e = {
    id: id, value: "", textContent: "", disabled: false, focused: 0,
    classList: { add: function (c) { cls[c] = true; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; } },
    addEventListener: function (t, f) { (h[t] = h[t] || []).push(f); },
    focus: function () { e.focused++; },
    click: function () { (h.click || []).forEach(function (f) { f.call(e, {}); }); }
  };
  return (EL[id] = e);
}
function $(id) { return el(id); }
function shown(id) { return !el(id).classList.contains("hidden"); }
var STORE = {};
var localStorage = { setItem: function (k, v) { STORE[k] = String(v); }, getItem: function (k) { return k in STORE ? STORE[k] : null; }, removeItem: function (k) { delete STORE[k]; } };
var FETCHES = [];
function fetch(u) { FETCHES.push(String(u)); return Promise.reject(new Error("no fetch in this suite")); }
function routeAfterAuth() {}

/* ---- a fake Supabase client: record every send, answer what the test says ---- */
var OTP_CALLS = [], NEXT_OTP = null;
var client = { auth: {
  signInWithOtp: function (a) { OTP_CALLS.push(a); var r = NEXT_OTP; if (r === "reject") return Promise.reject(new TypeError("Failed to fetch")); return Promise.resolve(r || {}); },
  verifyOtp: function () { return Promise.resolve({ data: { session: {} } }); }
} };
async function settle() { for (var i = 0; i < 10; i++) await Promise.resolve(); }
function reset() {
  EL = {}; STORE = {}; OTP_CALLS = []; NEXT_OTP = null; FETCHES = [];
  eval(SIGNIN);   // a fresh page: listeners bound to fresh elements
  return toE164;
}
async function send(typed, answer) {
  reset(); el("mobileIn").value = typed; NEXT_OTP = answer || null;
  el("sendCodeBtn").click(); await settle();
  return { err: el("mobileErr").textContent, sent: OTP_CALLS.map(function (c) { return c.phone; }), code: shown("stepCode"), alt: shown("emailAlt") };
}

/* What Supabase might hand the page when the hook refuses. Not checked against Supabase's docs, which is the point:
   the page must say the same thing whichever of these arrives. */
var HOOK_REFUSALS = [
  ["the hook's own 400 passed through", { error: { status: 400, message: "venueplay sign-in codes go to Australian mobiles only. Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time)." } }],
  ["a generic 500", { error: { status: 500, code: "unexpected_failure", message: "Error running hook URI: https://venueplay-sms.example" } }],
  ["a hook error code", { error: { status: 422, code: "hook_payload_invalid_content_type", message: "Invalid payload sent to hook" } }],
  ["sms_send_failed", { error: { status: 422, code: "sms_send_failed", message: "Error sending confirmation OTP to provider" } }],
  ["a validation error", { error: { status: 400, code: "validation_failed", message: "Invalid phone number format" } }],
  ["an empty error", { error: {} }]
];

(async function () {
  var x, i, toE164f = reset();

  /* ---- 1. THE NUMBER THE PAGE SENDS ---- */
  var SAME = ["0412345678", "0412 345 678", "+61412345678", "61412345678", "+61 412 345 678", "412345678", "  0412-345-678  "];
  pass("every Australian shape that worked before still gives +61412345678",
       SAME.every(function (s) { return toE164f(s) === "+61412345678"; }), SAME.map(toE164f).join(" "));
  pass("\"+61 0412 345 678\" now gives +61412345678 (it gave +610412345678, which never worked)", toE164f("+61 0412 345 678") === "+61412345678", toE164f("+61 0412 345 678"));
  pass("and \"61 0412 345 678\" too", toE164f("61 0412 345 678") === "+61412345678", toE164f("61 0412 345 678"));
  pass("and \"0061 412 345 678\" (it gave +61061412345678)", toE164f("0061 412 345 678") === "+61412345678", toE164f("0061 412 345 678"));
  pass("a number from outside Australia is passed on as typed, not bent into an Australian one",
       toE164f("+64 21 123 4567") === "+64211234567" && toE164f("+44 7700 900123") === "+447700900123" && toE164f("0064 21 123 4567") === "+64211234567",
       [toE164f("+64 21 123 4567"), toE164f("+44 7700 900123"), toE164f("0064 21 123 4567")].join(" "));
  pass("a landline keeps its shape (the hook refuses it, and the page then says why)", toE164f("07 5228 3667") === "+61752283667");
  pass("nothing typed is still nothing", toE164f("") === "" && toE164f("   ") === "");

  /* ---- 2. AN AUSTRALIAN MOBILE: NOTHING CHANGES ---- */
  x = await send("0412 345 678");
  pass("an Australian mobile is sent as before and goes on to the code step, no message",
       x.sent.length === 1 && x.sent[0] === "+61412345678" && x.code && x.err === "", JSON.stringify(x));
  for (i = 0; i < HOOK_REFUSALS.length; i++) {
    x = await send("0412 345 678", HOOK_REFUSALS[i][1]);
    var expectOld = HOOK_REFUSALS[i][0] === "a validation error" ? OLD_THEIRS : OLD_FAILED;
    pass("Australian mobile, " + HOOK_REFUSALS[i][0] + ": the OLD words, byte for byte", x.err === expectOld && !x.code, x.err);
  }
  x = await send("0412 345 678", "reject");
  /* 20 Nov 2026 (fix/signin-maybe-tests-20nov): no answer at all is a LOST REPLY, not a failed text: the code box opens
     with "If a code arrives" and the email offer. An Australian mobile keeps that exactly (signin-email-fallback.test.js). */
  pass("Australian mobile, no answer at all: a lost reply, the code box opens with the email offer",
       x.err === "" && x.code && x.alt && /^If a code arrives, enter it here\./.test(el("otpErr").textContent), JSON.stringify(x) + " " + el("otpErr").textContent);
  x = await send("+61 0412 345 678", HOOK_REFUSALS[1][1]);
  pass("\"+61 0412...\" is now an Australian mobile: a failed send reads the old words", x.sent[0] === "+61412345678" && x.err === OLD_FAILED, x.err);

  /* ---- 3. A NUMBER OUTSIDE AUSTRALIA ---- */
  x = await send("+64 21 123 4567");
  pass("the page does NOT stop a number outside Australia: it is sent, and a send that works goes on (hook on watch or off)",
       x.sent.length === 1 && x.sent[0] === "+64211234567" && x.code && x.err === "", JSON.stringify(x));
  for (i = 0; i < HOOK_REFUSALS.length; i++) {
    x = await send("+64 21 123 4567", HOOK_REFUSALS[i][1]);
    pass("outside Australia, " + HOOK_REFUSALS[i][0] + ": says texts go to Australian mobiles only", x.err === AU_ONLY && !x.code, x.err);
  }
  x = await send("+44 7700 900123", "reject");
  pass("outside Australia, no answer at all: the same plain line", x.err === AU_ONLY, x.err);
  x = await send("+44 7700 900123", HOOK_REFUSALS[1][1]);
  pass("and it does not offer the email link (the fix is the number, and support is in the line)", !x.alt);
  x = await send("07 5228 3667", HOOK_REFUSALS[1][1]);
  pass("a landline refused by the hook gets the same plain line", x.err === AU_ONLY, x.err);

  /* ---- 4. RESEND ---- */
  reset(); el("mobileIn").value = "0412 345 678"; el("sendCodeBtn").click(); await settle();
  NEXT_OTP = HOOK_REFUSALS[1][1]; el("resendBtn").click(); await settle();
  pass("resend to an Australian mobile that fails: the old words", el("otpErr").textContent === OLD_FAILED, el("otpErr").textContent);
  reset(); el("mobileIn").value = "+64 21 123 4567"; el("sendCodeBtn").click(); await settle();
  NEXT_OTP = HOOK_REFUSALS[1][1]; el("resendBtn").click(); await settle();
  pass("resend to a number outside Australia that fails: the plain line", el("otpErr").textContent === AU_ONLY, el("otpErr").textContent);

  /* ---- 5. THE WORDS ---- */
  pass("the line in the page is these exact words", SIGNIN.indexOf('"Sign-in texts only go to Australian mobile numbers (starting 04). "+') > 0
       && SIGNIN.indexOf('"This number cannot get a sign-in code. "+SUPPORT_HOURS_LINE;') > 0
       && SIGNIN.indexOf('var SUPPORT_HOURS_LINE=') < SIGNIN.indexOf('var TEXT_AU_ONLY='));   // defined after the hours line, or it reads "undefined"
  pass("no em dash, no capital VenuePlay, no phone number of a person", AU_ONLY.indexOf("\u2014") < 0 && !/VenuePlay/.test(AU_ONLY) && !/\b0[45]\d{2}\s?\d{3}\s?\d{3}\b/.test(AU_ONLY));
  x = await send("+64 21 123 4567", HOOK_REFUSALS[0][1]);
  pass("the line never repeats the number typed (nothing of it on screen)", x.err.indexOf("123") < 0 && x.err.indexOf("4567") < 0 && x.err.indexOf("+64") < 0, x.err);
  pass("and it is different from the old words, so a host can tell why", AU_ONLY !== OLD_FAILED && AU_ONLY !== OLD_THEIRS);

  /* ---- 6. NO DEAD-END EMAIL LINK FOR A NUMBER OUTSIDE AUSTRALIA (18 Nov 2026) ----
     The Worker's /auth/email-backup sends nothing for a number that is not +614 and eight digits
     (tools/test-email-backup.js), yet the page then said "we've sent a sign-in link". So such a number is never offered
     the link, on any path, and is told to call us. An Australian mobile keeps the link exactly where it had it. */
  pass("the line for a number outside Australia gives the support phone", AU_ONLY.indexOf("07 5228 3667") > 0);
  pass("and never says anything was sent or to check email", !/sent|check your email|on its way/i.test(AU_ONLY));
  pass("and offers one route only (no email address in it)", AU_ONLY.indexOf("@") < 0 && !/email/i.test(AU_ONLY));
  for (i = 0; i < HOOK_REFUSALS.length; i++) {
    x = await send("+64 21 123 4567", HOOK_REFUSALS[i][1]);
    pass("outside Australia, " + HOOK_REFUSALS[i][0] + ": no email link", !x.alt && !shown("emailAltMsg"), JSON.stringify(x));
  }
  x = await send("+64 21 123 4567", "reject");
  pass("outside Australia, no answer at all (the catch): no email link", !x.alt, JSON.stringify(x));
  x = await send("+64 21 123 4567");
  pass("outside Australia, a send that worked (hook on watch): the code step has no email link", x.code && !x.alt, JSON.stringify(x));
  NEXT_OTP = HOOK_REFUSALS[1][1]; el("resendBtn").click(); await settle();
  pass("outside Australia, Resend that fails: the plain line and no email link", el("otpErr").textContent === AU_ONLY && !shown("emailAlt"), el("otpErr").textContent);
  el("emailAltBtn").click(); await settle();
  pass("outside Australia, the email link pressed anyway: nothing is asked of the Worker", FETCHES.length === 0, FETCHES.join(" "));
  pass("and it says the plain line, never that a link was sent", el("emailAltMsg").textContent === AU_ONLY && shown("emailAltMsg") && !shown("emailAlt"), el("emailAltMsg").textContent);
  reset(); el("mobileIn").value = "0412 345 678"; NEXT_OTP = HOOK_REFUSALS[1][1]; el("sendCodeBtn").click(); await settle();
  var hadAlt = shown("emailAlt");
  el("mobileIn").value = "+64 21 123 4567"; el("sendCodeBtn").click(); await settle();
  pass("an Australian failure's email link does not carry over to a number outside Australia typed next", hadAlt && !shown("emailAlt") && el("mobileErr").textContent === AU_ONLY, el("mobileErr").textContent);
  reset(); el("mobileIn").value = "0412 345 678"; el("sendCodeBtn").click(); await settle();
  pass("Australian mobile, a send that worked: the code step still offers the email link, and no message", shown("emailAlt") && el("mobileErr").textContent === "" && !shown("emailAltMsg"));
  el("emailAltBtn").click(); await settle();
  pass("Australian mobile, the email link still asks the Worker", FETCHES.length === 1 && /\/auth\/email-backup$/.test(FETCHES[0]), FETCHES.join(" "));
  reset(); el("mobileIn").value = "0412 345 678"; el("sendCodeBtn").click(); await settle();
  el("emailAlt").classList.add("hidden"); NEXT_OTP = HOOK_REFUSALS[1][1]; el("resendBtn").click(); await settle();
  pass("Australian mobile, Resend that fails: the old words and the email link, as before", el("otpErr").textContent === OLD_FAILED && shown("emailAlt"));
  x = await send("0412 345 678", HOOK_REFUSALS[1][1]);
  pass("Australian mobile, our failure: the email link is still offered", x.alt);
  x = await send("0412 345 678", HOOK_REFUSALS[4][1]);
  pass("Australian mobile, the number rejected: still no email link", !x.alt);

  /* ---- 7. AN AUSTRALIAN LANDLINE IS NOT A MOBILE (18 Nov 2026) ----
     07 5228 3667 is the support number, an Australian landline. Sign-in texts go to +614 mobiles only, so the page treats
     a landline like any number that is not an Australian mobile: after a failed send it shows the plain line with the call
     number, never the email link and never any "sent" wording. This is intended: the line says "Australian mobile
     numbers (starting 04)", which is right for a landline too. Every typed form of the same landline is checked. */
  var LANDLINES = ["07 5228 3667", "(07) 5228 3667", "+61 7 5228 3667", "0752283667", "61752283667"];
  var SENTWORDS = /sent|emailed|check your email|on its way/i;
  function plainLine(t) { return t === AU_ONLY && t.indexOf("07 5228 3667") > 0 && t.indexOf("@") < 0 && !SENTWORDS.test(t); }
  for (var li = 0; li < LANDLINES.length; li++) {
    var LL = LANDLINES[li];
    pass("landline \"" + LL + "\" is sent as +61752283667", toE164f(LL) === "+61752283667", toE164f(LL));
    var allPlain = true, noLink = true;
    for (i = 0; i < HOOK_REFUSALS.length; i++) {
      x = await send(LL, HOOK_REFUSALS[i][1]);
      if (!(plainLine(x.err) && !x.code && x.sent.length === 1 && x.sent[0] === "+61752283667")) allPlain = false;
      if (x.alt || shown("emailAltMsg") || FETCHES.length) noLink = false;
    }
    pass("landline \"" + LL + "\", send refused in all " + HOOK_REFUSALS.length + " shapes: the plain line with 07 5228 3667, no 'sent' wording", allPlain);
    pass("landline \"" + LL + "\", send refused in all shapes: no email link, no message under it, nothing asked of the Worker", noLink);
    x = await send(LL, "reject");
    pass("landline \"" + LL + "\", no answer at all (the catch): the plain line and no email link", plainLine(x.err) && !x.alt && !shown("emailAltMsg") && FETCHES.length === 0, x.err);
    x = await send(LL);
    pass("landline \"" + LL + "\", a send that worked (hook on watch): the code step has no email link and no message", x.code && !x.alt && !shown("emailAltMsg") && x.err === "", JSON.stringify(x));
    NEXT_OTP = HOOK_REFUSALS[1][1]; el("resendBtn").click(); await settle();
    pass("landline \"" + LL + "\", Resend that fails: the plain line and no email link", plainLine(el("otpErr").textContent) && !shown("emailAlt"), el("otpErr").textContent);
    el("emailAltBtn").click(); await settle();
    pass("landline \"" + LL + "\", the email link pressed anyway: no fetch, the plain line, nothing 'sent'",
         FETCHES.length === 0 && plainLine(el("emailAltMsg").textContent) && !shown("emailAlt"), el("emailAltMsg").textContent);
  }
  x = await send("07 5228 3667", HOOK_REFUSALS[1][1]);
  pass("the landline line never repeats the number typed", x.err.indexOf("5228 3667", x.err.indexOf("5228 3667") + 1) < 0 && x.err.split("07 5228 3667").length === 2, x.err);
  x = await send("0412 345 678", HOOK_REFUSALS[1][1]);
  pass("an Australian mobile next to the landline cases is unchanged: old words and the email link", x.err === OLD_FAILED && x.alt && x.sent[0] === "+61412345678");
  reset(); el("mobileIn").value = "07 5228 3667"; NEXT_OTP = HOOK_REFUSALS[1][1]; el("sendCodeBtn").click(); await settle();
  el("mobileIn").value = "0412 345 678"; NEXT_OTP = HOOK_REFUSALS[1][1]; el("sendCodeBtn").click(); await settle();
  pass("a landline failure then an Australian mobile failure: the mobile gets the old words and the link", el("mobileErr").textContent === OLD_FAILED && shown("emailAlt"), el("mobileErr").textContent);

  /* ---- 8. WITH THE LOST-REPLY CODE BOX (28 Nov 2026, queue/118-signin-text-safety) ----
     Since 20 Nov a reply that never came back opens the code box ("If a code arrives") for an Australian mobile. A number
     outside Australia is refused by the hook, so no code can come: it gets the plain line first, never the code box
     and never the email link, on the send, its catch and Resend. An Australian mobile keeps the lost-reply box as is. */
  var LOST = { error: { name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" } };
  x = await send("+64 21 123 4567", LOST);
  pass("outside Australia, a lost reply on send: the plain line, no code box, no email link", x.err === AU_ONLY && !x.code && !x.alt, JSON.stringify(x));
  x = await send("+64 21 123 4567", "reject");
  pass("outside Australia, a thrown fetch on send: the plain line, no code box", x.err === AU_ONLY && !x.code && !x.alt, JSON.stringify(x));
  x = await send("07 5228 3667", LOST);
  pass("a landline, a lost reply on send: the plain line, no code box", x.err === AU_ONLY && !x.code && !x.alt, JSON.stringify(x));
  x = await send("0412 345 678", LOST);
  pass("an Australian mobile, a lost reply on send: the code box opens with the email offer, as on 20 Nov",
       x.err === "" && x.code && x.alt && /^If a code arrives/.test(el("otpErr").textContent), JSON.stringify(x));
  x = await send("+64 21 123 4567");
  NEXT_OTP = LOST; el("resendBtn").click(); await settle();
  pass("outside Australia, Resend with a lost reply: the plain line, no 'if a code arrives', no email link",
       el("otpErr").textContent === AU_ONLY && !shown("emailAlt"), el("otpErr").textContent);
  x = await send("0412 345 678");
  el("emailAlt").classList.add("hidden"); NEXT_OTP = LOST; el("resendBtn").click(); await settle();
  pass("an Australian mobile, Resend with a lost reply: 'if a code arrives' and the email link, as on 20 Nov",
       /^If a code arrives/.test(el("otpErr").textContent) && shown("emailAlt"), el("otpErr").textContent);
  /* the junk-folder line (after an Australian email link went) never stays up for a number outside Australia */
  x = await send("+64 21 123 4567");   // accepted (hook on watch): the page now holds +64 as its number
  el("emailAltJunk").classList.remove("hidden");
  el("emailAltBtn").click(); await settle();
  pass("the email link pressed for a number outside Australia hides the junk-folder line too", !shown("emailAltJunk") && el("emailAltMsg").textContent === AU_ONLY && FETCHES.length === 0, String(FETCHES.length));
  reset(); el("emailAltJunk").classList.remove("hidden");
  el("mobileIn").value = "+64 21 123 4567"; NEXT_OTP = HOOK_REFUSALS[1][1]; el("sendCodeBtn").click(); await settle();
  pass("typing a number outside Australia hides a junk-folder line left from before", !shown("emailAltJunk"));
  reset(); el("emailAltJunk").classList.remove("hidden");
  el("mobileIn").value = "0412 345 678"; NEXT_OTP = HOOK_REFUSALS[1][1]; el("sendCodeBtn").click(); await settle();
  pass("an Australian mobile's send leaves the junk-folder line as it was (unchanged)", shown("emailAltJunk"));

  print("");
  print(bad ? (bad + " OF " + ran + " FAILED") : ("ALL " + ran + " CHECKS PASSED"));
})();
