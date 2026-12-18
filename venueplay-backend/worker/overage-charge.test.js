/* THE OVERAGE CHARGE, RUN TO THE STRIPE CALL.

   On 11 Sep 2026 a real night was opened at The Jolly Jess with one player over the cap,
   the host approved it, a round was played and the night closed. Stripe never heard a
   word: no item, no invoice, no audit row, streak still 0. applyOverageCharge read
   `session.opened_at` and has no `session`; the ReferenceError was swallowed by the
   "billing never blocks close" catch in both callers. A trialing venue tested a minute
   earlier PASSED, because it returned before reaching the line. Every suite in the repo
   was green, because the sweep suite fakes chargeNightOverage and nothing ran the real one.

   So this suite lifts chargeNightOverage, applyOverageCharge and everything they call out
   of the shipped Worker and runs them against a fake Supabase and a fake Stripe that
   record every request. The claims are about HTTP: what was POSTed to Stripe, with what
   body and what idempotency key, and what was patched on the venue afterwards. A thrown
   error anywhere in the path is a failed check, never a quiet night.

   Run: jsc venueplay-backend/worker/overage-charge.test.js
*/
var bad = 0, ran = 0;
function pass(n, c, extra) {
  if (typeof n !== "string" || typeof c !== "boolean") throw new Error("pass(name, boolean) called wrongly for " + n);
  ran++; print((c ? "  ok   " : "  FAIL ") + n + (extra ? "   " + extra : "")); if (!c) bad++;
}
function find(rel) {
  var tries = [rel, "../" + rel, "../../" + rel];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 1000) return t; } catch (e) {}
  }
  throw new Error("cannot find " + rel);
}
function lift(src, name) {
  var m = new RegExp("(?:async\\s+)?function\\s+" + name + "\\s*\\(").exec(src);
  if (!m) return null;
  var i = src.indexOf("{", m.index), d = 0;
  for (var j = i; j < src.length; j++) {
    if (src[j] === "{") d++;
    else if (src[j] === "}") { d--; if (!d) return src.slice(m.index, j + 1); }
  }
  return null;
}
var GAME = find("venueplay-backend/worker/venueplay-game.js");
var NAMES = ["isDemoSession", "chargeNightOverage", "applyOverageCharge", "subNoPlayerLimitReason", "playerIdsWhoPlayed", "countPlayersWhoPlayed",
             "countPlayers", "overageCeiling", "brisbaneNightKey", "venueInFreeMonth", "openInvoice", "settleInvoice",
             "stripeGet", "stripePost", "recordOverageCrash", "subscriptionPaymentMethod",
             "withIsTest", "isTestColumnMissing", "readPlayersCounted",   // the one roster read (INBOX 876)
             // one phone is one player a night (12 Nov 2026): the earlier games tonight, none in this suite's world
             "earlierNightPlayers", "playerKeysWhoPlayed",
             // host plan busy nights (main 1179 (e)): the payer lookup is null at once with the switch off, as in this suite
             "vphBusyNightPayer", "vphBusyNightCharge"];
var missing = NAMES.filter(function (n) { return !lift(GAME, n); });
pass("every function in the charge path came out of the shipped Worker", missing.length === 0, missing.join(", "));
if (missing.length) { print("\n1 OF 1 CHECKS FAILED"); throw new Error("nothing to test"); }
var consts = /const OVERAGE_ACK_MARGIN = (\d+);[\s\S]*?const OVERAGE_ABSOLUTE_MAX = (\d+);/.exec(GAME);
pass("the approval margin constants came out too", !!consts);

/* jsc has no URLSearchParams; the Worker builds every Stripe body with one. */
function URLSearchParams() { this._p = []; }
URLSearchParams.prototype.set = function (k, v) { this._p = this._p.filter(function (kv) { return kv[0] !== k; }); this._p.push([k, String(v)]); };
URLSearchParams.prototype.toString = function () { return this._p.map(function (kv) { return encodeURIComponent(kv[0]) + "=" + encodeURIComponent(kv[1]); }).join("&"); };

/* ---- the fake world ------------------------------------------------------------- */
var logged = [];
var console = { log: function (m) { logged.push(String(m)); } };
var world, posts, patches, inserts, gets;
function enc(x) { return encodeURIComponent(x); }
function reset(w) {
  world = w; posts = []; patches = []; inserts = []; gets = []; logged = [];
}
function sbGet(env, table, query) {
  gets.push(table + "?" + query);
  var rows = world.tables[table] || [];
  var m = /(?:^|&)(id|session_id|game_id)=eq\.([^&]+)/.exec(query);
  if (m) rows = rows.filter(function (r) { return String(r[m[1]]) === decodeURIComponent(m[2]); });
  var inn = /(?:^|&)game_id=in\.\(([^)]*)\)/.exec(query);
  if (inn) { var ids = inn[1].split(","); rows = rows.filter(function (r) { return ids.indexOf(String(r.game_id)) !== -1; }); }
  // played_at=not.is.null and kicked=eq.false, since migration 87: a fake that ignored them
  // made every phone that opened the page look alive (22 Sep 2026).
  if (/(?:^|&)played_at=not\.is\.null/.test(query)) rows = rows.filter(function (r) { return r.played_at != null; });
  if (/(?:^|&)kicked=eq\.false/.test(query)) rows = rows.filter(function (r) { return !r.kicked; });
  return Promise.resolve(rows.map(function (r) { return Object.assign({}, r); }));
}
function sbGetAll(env, table, query) { return sbGet(env, table, query); }
function sbPatch(env, table, query, body) { patches.push({ table: table, query: query, body: body }); return Promise.resolve([]); }
function sbInsert(env, table, obj) { inserts.push({ table: table, row: obj }); return Promise.resolve([]); }
function upliftPlan(env, venue, acct, newMax) { world.uplifts = (world.uplifts || 0) + 1; world.upliftTo = newMax; return Promise.resolve(world.upliftResult === undefined ? newMax : world.upliftResult); }
function fetch(url, opts) {
  var path = url.replace("https://api.stripe.com/v1/", "");
  var method = (opts && opts.method) || "GET";
  var headers = (opts && opts.headers) || {};
  var body = {};
  if (opts && opts.body) opts.body.split("&").forEach(function (kv) { var p = kv.split("="); body[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || "").replace(/\+/g, " ")); });
  var reply;
  if (method === "GET" && /^subscriptions\//.test(path)) {
    world.subPaths = (world.subPaths || []).concat([path]);
    reply = world.sub;
    /* Stripe refusing the expand (review 12 Dec 2026, MUST 1): an {error}, which stripeGet hands back without throwing. */
    if (world.expandError && path.indexOf("expand") !== -1) reply = { error: { message: "This property cannot be expanded (discounts.source.coupon)." } };
    /* As Stripe does (read live 11 Dec 2026): without expand a discount is only its id, so its coupon cannot be seen. */
    if (reply && Array.isArray(reply.discounts) && path.indexOf("expand%5B%5D=discounts.source.coupon") === -1)
      reply = Object.assign({}, reply, { discounts: reply.discounts.map(function () { return "di_1"; }) });
  }
  else if (method === "GET" && /^customers\//.test(path)) reply = world.customer || { id: "cus_JESS", invoice_settings: { default_payment_method: null }, default_source: null };
  else if (method === "POST" && path === "invoiceitems") {
    posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] });
    /* Stripe refuses a parameter it does not know, and the whole item with it. This is the
       documented list for POST /v1/invoiceitems (docs.stripe.com/api/invoiceitems/create, read
       11 Sep 2026). `unit_amount` is NOT on it, and that is exactly what the first live overage
       night sent. */
    var known = ["amount", "currency", "customer", "customer_account", "description", "discountable", "discounts", "invoice",
                 "metadata", "period", "price_data", "pricing", "quantity", "quantity_decimal", "subscription",
                 "tax_behavior", "tax_code", "tax_rates", "unit_amount_decimal"];
    var unknown = Object.keys(body).filter(function (k) { return known.indexOf(k.replace(/\[.*$/, "")) === -1; });
    if (unknown.length) reply = { error: { message: "Received unknown parameter: " + unknown[0] } };
    else if (body.invoice !== undefined && body.invoice !== "in_test") reply = { error: { message: "No such invoice: " + body.invoice } };
    else if (body.invoice !== undefined && body.subscription !== undefined) reply = { error: { message: "You may not specify both invoice and subscription" } };
    else if (body.unit_amount_decimal !== undefined && body.quantity === undefined && body.quantity_decimal === undefined) reply = { error: { message: "unit_amount_decimal needs a quantity" } };
    else reply = world.itemReply || { id: "ii_test", object: "invoiceitem" };
  }
  else if (method === "POST" && path === "invoices") { posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] }); reply = world.invoiceReply || { id: "in_test", amount_due: 200, status: "draft" }; }
  else if (method === "POST" && /^invoices\/in_test\/finalize$/.test(path)) { posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] }); reply = world.finalizeReply || { id: "in_test", status: "open" }; }
  else if (method === "POST" && /^invoices\/in_test\/pay$/.test(path)) { posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] }); reply = world.payReply || { id: "in_test", status: "paid" }; }
  else if (method === "POST" && /^invoices\/in_test\/send$/.test(path)) { posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] }); reply = world.sendReply || { id: "in_test", status: "open" }; }
  else if (method === "POST" && /^invoices\/in_test\/void$/.test(path)) { posts.push({ path: path, body: body, idem: headers["Idempotency-Key"] }); reply = { id: "in_test", status: "void" }; }
  else reply = { error: { message: "unexpected call " + method + " " + path } };
  return Promise.resolve({ ok: !reply.error, status: reply.error ? 400 : 200, json: function () { return Promise.resolve(reply); } });
}

["session", "venue", "sub", "acct", "o", "founding", "peak", "cap"].forEach(function (n) {
  pass("nothing in this suite is called `" + n + "` (it would mask a scope bug in the Worker)", typeof this[n] === "undefined");
}, this);

/* Bring the real code in. eval at top level so the functions land in this scope. */
/* The one price (Dean, 5 Dec 2026: "$2 EVERY night"), lifted from the Worker like the margins,
   never typed here: a suite that brought its own 2 could not see the Worker's change. */
var RATE_CONST = /const OVERAGE_RATE_DOLLARS = (\d+(?:\.\d+)?);/.exec(GAME);
pass("the per-player rate constant came out too", !!RATE_CONST);
eval("var OVERAGE_ACK_MARGIN = " + consts[1] + "; var OVERAGE_ABSOLUTE_MAX = " + consts[2] + "; var OVERAGE_RATE_DOLLARS = " + (RATE_CONST ? RATE_CONST[1] : "undefined") + ";\n" +
     NAMES.map(function (n) { return lift(GAME, n); }).join("\n"));

var ENV = { STRIPE_SECRET_KEY: "sk_test_fake", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "k" };
var VENUE = "85af218f-cc7f-45c3-a0ab-4213ab332943", FOUNDING = "16699b83-2217-4dcd-8d9d-e33d2feaa681";
var SESSION = "00e5daab-e52b-41b2-b596-6720f566db70", GAMEID = "3ab65c93-7516-4b93-8f69-d1691229f1c9";
var OLD = new Date(Date.now() - 45 * 86400000).toISOString();   // venue created 45 days ago: out of the free month

function night(o) {
  o = o || {};
  var players = [], cards = [];
  for (var i = 0; i < (o.players || 2); i++) {
    players.push({ id: "p" + i, session_id: SESSION, device_id: "dev" + i, kicked: false });
    if (!o.nobodyPlayed) cards.push({ game_id: GAMEID, player_id: "p" + i });
  }
  return {
    sub: o.sub || { id: "sub_1", status: "active", customer: "cus_JESS", metadata: { tier: "founding" }, items: { data: [{ id: "si_1", quantity: 1 }] },
                    default_payment_method: o.subCard === undefined ? "pm_JESS_CARD" : o.subCard },
    customer: o.customer,
    tables: {
      vp_venues: [{ id: VENUE, name: "The Jolly Jess", founding_id: FOUNDING, max_players: 1, pending_players: null,
                    overage_streak: o.streak || 0, overage_streak_peaks: o.peaks || [], overage_streak_day: o.streakDay || null,
                    created_at: o.createdAt || OLD }],
      venueplay_founding: [{ id: FOUNDING, stripe_customer_id: "cus_JESS", stripe_subscription_id: "sub_1",
                             bill_by_invoice: !!o.byInvoice, invoice_terms_days: o.terms || null, invoice_reference: o.ref || null }],
      vp_players: players,
      vp_games: o.noGames ? [] : [{ id: GAMEID, session_id: SESSION }],
      vp_cards: cards,
      vp_trivia_answers: [],
    },
    upliftResult: o.upliftResult,
  };
}
/* Named mkSession, not session, ON PURPOSE. A helper called `session` sat in this scope and the
   Worker's `session.opened_at` (the live bug) resolved to a property of the helper instead of
   throwing, and the suite passed with the bug reinstated. Nothing in this file may be called
   session, venue, sub, acct or o. */
function mkSession(o) {
  o = o || {};
  return { id: SESSION, venue_id: VENUE, plan_cap_at_start: o.cap === undefined ? 1 : o.cap, status: "finished",
           opened_at: o.openedAt || "2026-09-10T20:20:39.455+00:00",   // 06:20 Brisbane on 11 Sep, so the bill says 11/09/2026
           overage_approved: o.approved === undefined ? true : o.approved,
           overage_approved_count: o.approvedCount === undefined ? 2 : o.approvedCount };
}
/* Run the REAL entry point the way both callers do, but a throw is a red check here,
   not a swallowed one. */
function run(sess, label) {
  var threw = null;
  return chargeNightOverage(ENV, sess).catch(function (e) { threw = e; }).then(function () {
    pass(label + ": the charge path did not throw", threw === null, threw ? String(threw && (threw.stack || threw.message) || threw).slice(0, 160) : "");
  });
}
function item() { return posts.filter(function (p) { return p.path === "invoiceitems"; }); }
function invoice() { return posts.filter(function (p) { return p.path === "invoices"; }); }
function step(name) { return posts.filter(function (p) { return p.path === "invoices/in_test/" + name; }); }
function order() { return posts.map(function (p) { return p.path.replace("invoices/in_test/", ""); }); }
function afterInvoice() { var i = posts.map(function (p) { return p.path; }).indexOf("invoices"); return posts.slice(i + 1).map(function (p) { return p.path.replace("invoices/in_test/", ""); }); }
function venuePatch() { return patches.filter(function (p) { return p.table === "vp_venues"; }); }

var steps = [];
function scenario(name, fn) { steps.push(function () { print("\n" + name); return fn(); }); }

/* 1. THE NIGHT THAT FAILED LIVE. */
scenario("an active founding venue, one over a cap of one, host approved", function () {
  reset(night({ players: 2 }));
  return run(mkSession(), "active").then(function () {
    var it = item();
    pass("exactly one invoice item was POSTed to Stripe", it.length === 1, it.length + " posted");
    if (!it.length) return;
    var b = it[0].body;
    pass("for the right customer", b.customer === "cus_JESS", b.customer);
    pass("quantity 1", b.quantity === "1", "quantity=" + b.quantity);
    pass("unit $2.00 as unit_amount_decimal (the parameter Stripe documents)", b.unit_amount_decimal === "200", "unit_amount_decimal=" + b.unit_amount_decimal);
    pass("no top-level unit_amount (Stripe refuses it; it did, live, on 11 Sep 2026)", b.unit_amount === undefined, "unit_amount=" + b.unit_amount);
    pass("no lump `amount` field", b.amount === undefined, "amount=" + b.amount);
    pass("described as \"The Jolly Jess - Extra Player - 11/09/2026\"", b.description === "The Jolly Jess - Extra Player - 11/09/2026", JSON.stringify(b.description));
    pass("not attached to the subscription (it must get its own invoice)", b.subscription === undefined, "subscription=" + b.subscription);
    /* Live, 11 Sep 2026: the second Jess night raised $4.00 because 'include' swept the $2.00 the
       webhook had just moved onto her monthly bill. The line now goes ON an invoice opened empty. */
    pass("the line is put ON the night's invoice by id", b.invoice === "in_test", "invoice=" + b.invoice);
    pass("keyed on the session so a double close cannot double charge", it[0].idem === "overage_" + SESSION, it[0].idem);
    var inv = invoice();
    pass("an invoice was opened to collect it now", inv.length === 1, inv.length + " raised");
    pass("the invoice is opened BEFORE the line exists, then the line, then finalise, then pay, and nothing else",
         JSON.stringify(order()) === JSON.stringify(["invoices", "invoiceitems", "finalize", "pay"]), JSON.stringify(order()));
    if (inv.length) {
      pass("the invoice EXCLUDES anything else waiting on the customer", inv[0].body.pending_invoice_items_behavior === "exclude", inv[0].body.pending_invoice_items_behavior);
      pass("and is not left to Stripe's clock while still empty", inv[0].body.auto_advance === "false", "auto_advance=" + inv[0].body.auto_advance);
      pass("and charges the card", inv[0].body.collection_method === "charge_automatically", inv[0].body.collection_method);
      /* Checkout puts the card on the subscription; the customer's own default is empty; a
         standalone invoice looks only at the customer. Live night three was refused for this. */
      pass("the subscription's card is named on the invoice (the customer has no default)", inv[0].body.default_payment_method === "pm_JESS_CARD", "default_payment_method=" + inv[0].body.default_payment_method);
      pass("keyed too", inv[0].idem === "inv_overage_" + SESSION, inv[0].idem);
      /* Stripe leaves a new invoice as a DRAFT and gets to it about an hour later. The first
         live night that got this far sat as a $2.00 draft with nothing taken. */
      pass("the invoice is finalised and PAID on the night, in that order, and nothing else",
           JSON.stringify(afterInvoice()) === JSON.stringify(["invoiceitems", "finalize", "pay"]), JSON.stringify(afterInvoice()));
      pass("both steps keyed on the session", !!(step("finalize")[0] && step("finalize")[0].idem === "fin_overage_" + SESSION &&
           step("pay")[0] && step("pay")[0].idem === "pay_overage_" + SESSION));
      pass("and it said PAID in the log", logged.some(function (l) { return /PAID: invoice in_test 2\.00 AUD, 1 x 2\.00/.test(l); }), logged.join(" | "));
    }
    var vp = venuePatch();
    pass("the streak advanced to 1 with tonight's peak", vp.length === 1 && vp[0].body.overage_streak === 1 && String(vp[0].body.overage_streak_peaks) === "2",
         vp.length ? JSON.stringify(vp[0].body) : "no venue patch");
    /* The night the game OPENED (11 Sep), not the day the suite runs (audit 18 Dec 2026, B2). */
    pass("streak day is the Brisbane night the game opened", vp.length === 1 && vp[0].body.overage_streak_day === "2026-09-11", vp.length ? vp[0].body.overage_streak_day : "");
    /* A SUCCESSFUL CHARGE MUST LEAVE A ROW WE CAN QUERY. This used to assert the exact
       opposite - that nothing was written - and that is why vp_admin_audit held six
       overage_invoice_unpaid rows and not one paid row on 11 Sep 2026. The only record of
       the first overage ever collected was in Stripe. */
    var okRow = inserts.filter(function (i) { return i.row.action === "overage_charged"; });
    pass("a successful charge writes an overage_charged row", okRow.length === 1,
         JSON.stringify(inserts.map(function (i) { return i.row.action; })));
    pass("naming the invoice, the money and how many were over",
         okRow.length === 1 && okRow[0].row.detail.invoice === "in_test" &&
         okRow[0].row.detail.amount_cents === 200 && okRow[0].row.detail.players_over === 1,
         okRow.length ? JSON.stringify(okRow[0].row.detail) : "");
    pass("and nothing failed", inserts.filter(function (i) { return /unpaid|failed|crashed|pending/.test(i.row.action); }).length === 0,
         JSON.stringify(inserts.map(function (i) { return i.row.action; })));
  });
});

/* 2. QUANTITY FOLLOWS THE CROWD. */
scenario("three over the cap", function () {
  reset(night({ players: 4 }));
  return run(mkSession({ approvedCount: 4 }), "3 over").then(function () {
    var b = item()[0] && item()[0].body;
    pass("quantity 3 x $2.00", !!b && b.quantity === "3" && b.unit_amount_decimal === "200", JSON.stringify(b));
  });
});

/* 3. THE FREE MONTH, BOTH DEFINITIONS. */
scenario("subscription still trialing", function () {
  reset(night({ sub: { id: "sub_1", status: "trialing", customer: "cus_MB", metadata: { tier: "founding" }, items: { data: [{ quantity: 1 }] } } }));
  return run(mkSession(), "trialing").then(function () {
    pass("nothing POSTed to Stripe", posts.length === 0, posts.length + " posts");
    pass("streak untouched", venuePatch().length === 0);
    pass("it said why", logged.some(function (l) { return /trialing/.test(l); }));
  });
});
/* 3b. NO PLAYER LIMIT ON A 100% OFF MONTH (Dean, 11 Dec 2026). The extras invoice is its own document, which the
   subscription's coupon never touched: The Mini Bar paid $2 on 25 Sep and The Indypendent Hotel was sent a declined $4 on
   6 Dec, both on 100% off accounts. Discount shapes are Stripe's, read live 11 Dec 2026 with expand discounts.source.coupon. */
function offSub(pct, endS) {
  return { id: "sub_1", status: "active", customer: "cus_JESS", metadata: { tier: "founding" }, items: { data: [{ id: "si_1", quantity: 1 }] },
           default_payment_method: "pm_JESS_CARD", discounts: [{ object: "discount", start: 1796682386, end: endS, source: { type: "coupon", coupon: { id: "UabepS5H", percent_off: pct, valid: true } } }] };
}
scenario("subscription 100% off this month (Deepwater's 1 month discount)", function () {
  reset(night({ sub: offSub(100, Math.floor(Date.now() / 1000) + 20 * 86400), players: 4 }));
  return run(mkSession({ approvedCount: 4 }), "100% off").then(function () {
    pass("nothing POSTed to Stripe on a 100% off month", posts.length === 0, posts.length + " posts");
    pass("streak untouched, so a free month never moves the plan up", venuePatch().length === 0);
    pass("it said why", logged.some(function (l) { return /100% off/.test(l); }));
  });
});
scenario("Stripe refuses the expand: a paying venue is still charged (review 12 Dec, MUST 1)", function () {
  var w = night({ players: 4 }); w.expandError = true; reset(w);
  return run(mkSession({ approvedCount: 4 }), "expand refused").then(function () {
    var b = item()[0] && item()[0].body;
    pass("a refused expand re-reads the subscription plainly and bills as every big night", !!b && b.quantity === "3", JSON.stringify(b));
    pass("the plain re-read happened after the expanded one", (world.subPaths || []).length >= 2 && world.subPaths[0].indexOf("expand") !== -1 && world.subPaths[1].indexOf("expand") === -1, JSON.stringify(world.subPaths));
    pass("nothing was skipped as an unknown tier", !logged.some(function (l) { return /unknown tier/.test(l); }));
  });
});
scenario("Stripe refuses the expand on a 100% off month: taken as paying (the backstop is lost, never a charge)", function () {
  var w = night({ sub: offSub(100, null), players: 4 }); w.expandError = true; reset(w);
  return run(mkSession({ approvedCount: 4 }), "expand refused, 100% off").then(function () {
    var b = item()[0] && item()[0].body;
    pass("not 100% off as far as the charge can tell: billed as before this change", !!b && b.quantity === "3", JSON.stringify(b));
  });
});
scenario("control: the same discount after its month has ended", function () {
  reset(night({ sub: offSub(100, Math.floor(Date.now() / 1000) - 60), players: 4 }));
  return run(mkSession({ approvedCount: 4 }), "100% off ended").then(function () {
    var b = item()[0] && item()[0].body;
    pass("billed as every big night once the free month is over", !!b && b.quantity === "3", JSON.stringify(b));
  });
});
scenario("control: a 50% discount is still a paying venue", function () {
  reset(night({ sub: offSub(50, null), players: 4 }));
  return run(mkSession({ approvedCount: 4 }), "50% off").then(function () {
    var b = item()[0] && item()[0].body;
    pass("a part discount is billed for extras as before", !!b && b.quantity === "3", JSON.stringify(b));
  });
});
scenario("venue created 10 days ago", function () {
  reset(night({ createdAt: new Date(Date.now() - 10 * 86400000).toISOString() }));
  return run(mkSession(), "free month").then(function () {
    pass("nothing POSTed to Stripe", posts.length === 0);
    pass("streak untouched", venuePatch().length === 0);
  });
});

/* 4. NO APPROVAL, NO CHARGE. */
scenario("host never tapped OK", function () {
  reset(night());
  return run(mkSession({ approved: false }), "unapproved").then(function () {
    pass("nothing POSTed to Stripe", posts.length === 0);
    pass("no streak", venuePatch().length === 0);
  });
});

/* 5. INSIDE THE CAP RESETS A RUN. */
scenario("a quiet night after two big ones", function () {
  reset(night({ players: 1, streak: 2, peaks: [2, 3], streakDay: "2026-09-09" }));
  return run(mkSession({ cap: 1, approvedCount: 1 }), "quiet").then(function () {
    pass("nothing POSTed", posts.length === 0);
    var vp = venuePatch();
    pass("streak reset to 0", vp.length === 1 && vp[0].body.overage_streak === 0, vp.length ? JSON.stringify(vp[0].body) : "no patch");
  });
});

/* 6. THIRD BIG NIGHT: $2 LIKE EVERY NIGHT, AND THE PLAN MOVES UP.
   Until 5 Dec 2026 this pinned "charged 2 x $1.00" (the half-price third night). Dean, 5 Dec 2026
   (INBOX 1143 (6)): "$2 EVERY night, match the Terms." The pin is replaced, not dropped: it now
   says $2.00 and, stricter, that no $1.00 unit is ever sent. */
scenario("third consecutive big night", function () {
  reset(night({ players: 3, streak: 2, peaks: [3, 2], streakDay: "2026-09-09" }));
  return run(mkSession({ approvedCount: 3 }), "third").then(function () {
    var b = item()[0] && item()[0].body;
    pass("the plan was moved up", world.uplifts === 1, world.uplifts + " uplifts");
    pass("charged 2 x $2.00, the same as every big night (no $1 third night)", !!b && b.quantity === "2" && b.unit_amount_decimal === "200", JSON.stringify(b));
    pass("never a $1.00 unit", item().every(function (x) { return x.body.unit_amount_decimal !== "100"; }), JSON.stringify(b));
    pass("the line says so", !!b && /plan moved up/.test(b.description), b && b.description);
    var vp = venuePatch();
    pass("streak reset after the uplift", vp.length === 1 && vp[0].body.overage_streak === 0, vp.length ? JSON.stringify(vp[0].body) : "");
  });
});
scenario("third big night but the uplift did not happen", function () {
  reset(night({ players: 3, streak: 2, peaks: [3, 2], streakDay: "2026-09-09", upliftResult: null }));
  return run(mkSession({ approvedCount: 3 }), "third, no uplift").then(function () {
    var b = item()[0] && item()[0].body;
    pass("charged the full $2.00", !!b && b.unit_amount_decimal === "200", JSON.stringify(b));
    pass("and the line does not claim the plan moved up", !!b && !/plan moved up/.test(b.description), b && b.description);
    var vp = venuePatch();
    pass("streak kept, not reset", vp.length === 1 && vp[0].body.overage_streak === 3, vp.length ? JSON.stringify(vp[0].body) : "");
  });
});

/* 6b. DEAN'S EIGHT WORKED EXAMPLES (reports/extra-players-2-rule-examples-5dec.md, section 3), RUN.
   "$2 EVERY night, match the Terms" (Dean, 5 Dec 2026). Each example is the real charge path with
   the example's numbers: plan, crowd, what the host approved, where the run stands. */
function tierSub(tier, interval) {
  return { id: "sub_1", status: "active", customer: "cus_JESS", metadata: { tier: tier },
           items: { data: [{ id: "si_1", quantity: 20, price: { recurring: { interval: interval || "month" } } }] },
           default_payment_method: "pm_JESS_CARD" };
}
function charged() {   // what this night put on the bill, in cents, from what Stripe was sent
  return item().reduce(function (t, x) { return t + Number(x.body.quantity) * Number(x.body.unit_amount_decimal); }, 0);
}
var EX2 = [];   // example 2's three nights, added up at the end
scenario("Example 1: one big night. Standard monthly, plan 20, Friday trivia gets 26, host taps OK", function () {
  reset(night({ players: 26, sub: tierSub("standard") }));
  return run(mkSession({ cap: 20, approvedCount: 26 }), "example 1").then(function () {
    var b = item()[0] && item()[0].body;
    pass("6 x $2.00 = $12.00", !!b && b.quantity === "6" && b.unit_amount_decimal === "200" && charged() === 1200, JSON.stringify(b));
    pass("on its own invoice that night", invoice().length === 1 && !!b && b.invoice === "in_test");
    pass("no plan move off one night", !world.uplifts);
  });
});
scenario("Example 1, the next week: 18 come, the run is cleared", function () {
  reset(night({ players: 18, streak: 1, peaks: [26], streakDay: "2026-09-04", sub: tierSub("standard") }));
  return run(mkSession({ cap: 20, approvedCount: 18 }), "example 1, quiet").then(function () {
    pass("$0 charged", posts.length === 0, posts.length + " posts");
    var vp = venuePatch();
    pass("run cleared", vp.length === 1 && vp[0].body.overage_streak === 0, vp.length ? JSON.stringify(vp[0].body) : "no patch");
  });
});
scenario("Example 2, night 1 of 3: plan 20, 26 come", function () {
  reset(night({ players: 26, sub: tierSub("standard") }));
  return run(mkSession({ cap: 20, approvedCount: 26 }), "example 2, night 1").then(function () {
    EX2.push(charged());
    pass("6 x $2.00 = $12.00", charged() === 1200, String(charged()));
  });
});
scenario("Example 2, night 2 of 3: 24 come", function () {
  reset(night({ players: 24, streak: 1, peaks: [26], streakDay: "2026-09-04", sub: tierSub("standard") }));
  return run(mkSession({ cap: 20, approvedCount: 24 }), "example 2, night 2").then(function () {
    EX2.push(charged());
    pass("4 x $2.00 = $8.00", charged() === 800 && item()[0].body.unit_amount_decimal === "200", String(charged()));
    var vp = venuePatch();
    pass("two in a row now", vp.length === 1 && vp[0].body.overage_streak === 2 && String(vp[0].body.overage_streak_peaks) === "26,24", vp.length ? JSON.stringify(vp[0].body) : "");
  });
});
scenario("Example 2, night 3 of 3: 30 come, the third in a row", function () {
  reset(night({ players: 30, streak: 2, peaks: [26, 24], streakDay: "2026-09-11", sub: tierSub("standard") }));
  /* The following Friday (18 Sep), after night 2 on 11 Sep: a real third night, not the same date again (B2). */
  return run(mkSession({ cap: 20, approvedCount: 30, openedAt: "2026-09-18T09:30:00.000Z" }), "example 2, night 3").then(function () {
    EX2.push(charged());
    var b = item()[0] && item()[0].body;
    pass("10 x $2.00 = $20.00 (it was 10 x $1.00 = $10.00 before 5 Dec 2026)", !!b && b.quantity === "10" && b.unit_amount_decimal === "200" && charged() === 2000, JSON.stringify(b));
    pass("the plan moves to 24, the smallest of the three crowds", world.uplifts === 1 && world.upliftTo === 24, "to " + world.upliftTo);
    pass("the three nights come to $40.00 in extras, as the Terms say ($30.00 under the old rule)",
         EX2.length === 3 && EX2[0] + EX2[1] + EX2[2] === 4000, JSON.stringify(EX2));
  });
});
scenario("Example 2, the fourth Friday: 30 come on the new plan of 24, a new run", function () {
  reset(night({ players: 30, sub: tierSub("standard") }));
  return run(mkSession({ cap: 24, approvedCount: 30 }), "example 2, night 4").then(function () {
    pass("6 x $2.00 = $12.00", charged() === 1200, String(charged()));
    var vp = venuePatch();
    pass("a new run starts at 1", vp.length === 1 && vp[0].body.overage_streak === 1, vp.length ? JSON.stringify(vp[0].body) : "");
  });
});
scenario("Example 3: the offer-rate venue. Plan 40 at the offer rate, one night of 50", function () {
  reset(night({ players: 50, sub: tierSub("founding") }));
  return run(mkSession({ cap: 40, approvedCount: 50 }), "example 3").then(function () {
    var b = item()[0] && item()[0].body;
    pass("10 x $2.00 = $20.00: the offer rate does not change the extra-player price", !!b && b.quantity === "10" && b.unit_amount_decimal === "200" && charged() === 2000, JSON.stringify(b));
  });
});
scenario("Example 4: big, quiet, big. Plan 20, 28 come the week after a quiet night", function () {
  reset(night({ players: 28, streak: 0, peaks: [], streakDay: null, sub: tierSub("standard") }));
  return run(mkSession({ cap: 20, approvedCount: 28 }), "example 4").then(function () {
    pass("8 x $2.00 = $16.00", charged() === 1600 && item()[0].body.unit_amount_decimal === "200", String(charged()));
    pass("no plan move: the quiet night cleared the run", !world.uplifts);
    var vp = venuePatch();
    pass("the run is at 1, not 3", vp.length === 1 && vp[0].body.overage_streak === 1, vp.length ? JSON.stringify(vp[0].body) : "");
  });
});
scenario("Example 5: one huge night. Plan 30, host approves at 60, 80 actually play", function () {
  reset(night({ players: 80, sub: tierSub("standard") }));
  return run(mkSession({ cap: 30, approvedCount: 60 }), "example 5").then(function () {
    var b = item()[0] && item()[0].body;
    pass("billed up to what was approved plus the margin, 60 + 15 = 75: 45 x $2.00 = $90.00", !!b && b.quantity === "45" && b.unit_amount_decimal === "200" && charged() === 9000, JSON.stringify(b));
    pass("no plan move off one night", !world.uplifts);
  });
});
scenario("Example 6: annual venue, three in a row. Plan 20, nights 26, 25, then 27", function () {
  reset(night({ players: 27, streak: 2, peaks: [26, 25], streakDay: "2026-09-11", sub: tierSub("standard", "year") }));
  return run(mkSession({ cap: 20, approvedCount: 27, openedAt: "2026-09-18T09:30:00.000Z" }), "example 6").then(function () {
    var b = item()[0] && item()[0].body;
    pass("the third night is 7 x $2.00 = $14.00 on an annual plan too ($7.00 before 5 Dec 2026)", !!b && b.quantity === "7" && b.unit_amount_decimal === "200" && charged() === 1400, JSON.stringify(b));
    pass("the plan moves to 25, the smallest of the three", world.uplifts === 1 && world.upliftTo === 25, "to " + world.upliftTo);
  });
});
scenario("Example 7: a host's venue. Venue B's own count is 15, 19 come one Wednesday", function () {
  /* Hosts, the same rule per venue (Dean, 5 Dec 2026). Host billing is not built, so today the
     night is metered at THAT venue, against that venue's own count and its own run, at $2 a head.
     Routing it onto the host's bill is the host billing job (not built, not built here). */
  reset(night({ players: 19, sub: tierSub("founding") }));
  return run(mkSession({ cap: 15, approvedCount: 19 }), "example 7").then(function () {
    var b = item()[0] && item()[0].body;
    pass("4 x $2.00 = $8.00, the same rule as any venue", !!b && b.quantity === "4" && b.unit_amount_decimal === "200" && charged() === 800, JSON.stringify(b));
    pass("counted against that venue's own run only", venuePatch().length === 1 && venuePatch()[0].query === "id=eq." + enc(VENUE) && venuePatch()[0].body.overage_streak === 1,
         venuePatch().length ? JSON.stringify(venuePatch()[0]) : "");
  });
});
scenario("Example 8: a venue in a group (no billing account of its own), 30 on a plan of 20", function () {
  var w = night({ players: 30 }); w.tables.vp_venues[0].founding_id = null; w.tables.vp_venues[0].group_id = "g1"; reset(w);
  return run(mkSession({ cap: 20, approvedCount: 30 }), "example 8, group").then(function () {
    pass("$0 charged: nothing POSTed (HQ lists it at $2 a head for Dean to invoice by hand)", posts.length === 0, posts.length + " posts");
    pass("no streak", venuePatch().length === 0);
  });
});
scenario("Example 8: first free month, 30 come on a plan of 20", function () {
  reset(night({ players: 30, createdAt: new Date(Date.now() - 10 * 86400000).toISOString() }));
  return run(mkSession({ cap: 20, approvedCount: 30 }), "example 8, free month").then(function () {
    pass("$0, and the night does not count towards three in a row", posts.length === 0 && venuePatch().length === 0);
  });
});
scenario("Example 8: the host does not tap OK, 30 on a plan of 20", function () {
  reset(night({ players: 30 }));
  return run(mkSession({ cap: 20, approved: false, approvedCount: 0 }), "example 8, no OK").then(function () {
    pass("$0, no streak", posts.length === 0 && venuePatch().length === 0);
  });
});

/* 7. STRIPE SAYS NO: AUDIT ROW, STREAK UNTOUCHED. */
scenario("Stripe refuses the invoice item", function () {
  var w = night(); w.itemReply = { error: { message: "card declined" } }; reset(w);
  return run(mkSession(), "declined").then(function () {
    var a = inserts.filter(function (i) { return i.row.action === "overage_charge_failed"; });
    pass("an overage_charge_failed audit row was written", a.length === 1);
    pass("naming the venue and the money", a.length === 1 && a[0].row.target === VENUE && a[0].row.detail.amount_cents === 200, a.length ? JSON.stringify(a[0].row.detail) : "");
    pass("the empty invoice that was opened for it is voided, keyed", step("void").length === 1 && step("void")[0].idem === "void_overage_" + SESSION, JSON.stringify(order()));
    pass("and never finalised or paid", step("finalize").length === 0 && step("pay").length === 0);
    pass("streak untouched", venuePatch().length === 0);
  });
});
scenario("the invoice cannot be opened", function () {
  var w = night(); w.invoiceReply = { error: { message: "no payment method" } }; reset(w);
  return run(mkSession(), "no invoice").then(function () {
    var a = inserts.filter(function (i) { return i.row.action === "overage_left_pending_until_renewal"; });
    pass("an overage_left_pending_until_renewal audit row was written", a.length === 1);
    var b = item()[0] && item()[0].body;
    pass("the line was still created, tied to the SUBSCRIPTION so it rides the renewal and nothing else",
         !!b && b.subscription === "sub_1" && b.invoice === undefined, JSON.stringify(b));
    pass("the streak still advanced (the night was real and the item exists)", venuePatch().length === 1 && venuePatch()[0].body.overage_streak === 1);
  });
});

scenario("the card is on the customer, not the subscription", function () {
  reset(night({ subCard: null, customer: { id: "cus_JESS", invoice_settings: { default_payment_method: "pm_CUSTOMER_CARD" } } }));
  return run(mkSession(), "customer card").then(function () {
    var inv = invoice()[0] && invoice()[0].body;
    pass("the customer's default is used instead", !!inv && inv.default_payment_method === "pm_CUSTOMER_CARD", inv && inv.default_payment_method);
    pass("and paid", step("pay").length === 1);
  });
});
scenario("no card anywhere", function () {
  var w = night({ subCard: null }); w.payReply = { error: { message: "There is no `default_payment_method` set on this Customer or Invoice." } }; reset(w);
  return run(mkSession(), "no card").then(function () {
    var inv = invoice()[0] && invoice()[0].body;
    pass("no card is guessed onto the invoice", !!inv && inv.default_payment_method === undefined, inv && inv.default_payment_method);
    pass("the invoice is still raised and recorded unpaid, with Stripe's reason", inserts.filter(function (i) { return i.row.action === "overage_invoice_unpaid" && /default_payment_method/.test(i.row.detail.reason); }).length === 1);
  });
});
scenario("the card declines when the invoice is paid", function () {
  var w = night(); w.payReply = { error: { message: "Your card was declined." } }; reset(w);
  return run(mkSession(), "declined card").then(function () {
    var a = inserts.filter(function (i) { return i.row.action === "overage_invoice_unpaid"; });
    pass("an overage_invoice_unpaid audit row names the invoice and the reason", a.length === 1 && a[0].row.detail.invoice === "in_test" && /declined/.test(a[0].row.detail.reason),
         a.length ? JSON.stringify(a[0].row.detail) : "no row");
    pass("the streak still advanced: the money is owed and on the books", venuePatch().length === 1 && venuePatch()[0].body.overage_streak === 1);
    pass("not reported as a failed charge", inserts.filter(function (i) { return /failed|pending/.test(i.row.action); }).length === 0);
  });
});
scenario("the invoice is raised but cannot be finalised", function () {
  var w = night(); w.finalizeReply = { error: { message: "This invoice is already finalized." } }; reset(w);
  return run(mkSession(), "finalize fails").then(function () {
    pass("no pay attempt on an invoice that did not finalise", step("pay").length === 0);
    pass("recorded as unpaid so somebody looks", inserts.filter(function (i) { return i.row.action === "overage_invoice_unpaid" && i.row.detail.status === "draft"; }).length === 1);
    pass("the streak still advanced", venuePatch().length === 1 && venuePatch()[0].body.overage_streak === 1);
  });
});

/* 8. GROUPS THAT PAY BY INVOICE. */
scenario("an account that pays by invoice, 30 day terms, PO reference", function () {
  reset(night({ byInvoice: true, terms: 30, ref: "PO-4471" }));
  return run(mkSession(), "by invoice").then(function () {
    var inv = invoice()[0] && invoice()[0].body;
    pass("invoice is sent, not charged", !!inv && inv.collection_method === "send_invoice", inv && inv.collection_method);
    pass("30 days to pay", !!inv && inv.days_until_due === "30", inv && inv.days_until_due);
    pass("the PO reference is on it", !!inv && inv["custom_fields[0][value]"] === "PO-4471");
    pass("finalised and SENT, never charged to a card", JSON.stringify(order()) === JSON.stringify(["invoices", "invoiceitems", "finalize", "send"]), JSON.stringify(order()));
    pass("an open invoice with terms is not reported as an unpaid card", inserts.filter(function (i) { return i.row.action === "overage_invoice_unpaid"; }).length === 0);
  });
});

/* 9. WHO GETS COUNTED. */
scenario("broadcast bingo: five phones opened the page, three said they were in the game", function () {
  /* No vp_cards at all (the bingo console deals over the air), so before migration 87 every
     one of the five was billed. Three stamped played_at from the card screen. */
  var w = night({ players: 5 }); w.tables.vp_cards = []; reset(w);
  w.tables.vp_players[0].played_at = "2026-09-11T10:00:00Z"; w.tables.vp_players[1].played_at = "2026-09-11T10:00:00Z"; w.tables.vp_players[2].played_at = "2026-09-11T10:01:00Z";
  return run(mkSession({ approvedCount: 5 }), "alive").then(function () {
    var b = item()[0] && item()[0].body;
    pass("billed 2 over (3 alive, cap 1), not 4", !!b && b.quantity === "2", JSON.stringify(b));
  });
});

scenario("five phones opened the page, two played", function () {
  var w = night({ players: 5 }); w.tables.vp_cards = [{ game_id: GAMEID, player_id: "p0" }, { game_id: GAMEID, player_id: "p1" }]; reset(w);
  return run(mkSession({ approvedCount: 5 }), "played").then(function () {
    var b = item()[0] && item()[0].body;
    pass("billed 1 over (2 played, cap 1), not 4", !!b && b.quantity === "1", JSON.stringify(b));
  });
});
scenario("broadcast bingo: no game rows at all", function () {
  reset(night({ players: 3, noGames: true }));
  return run(mkSession({ approvedCount: 3 }), "broadcast").then(function () {
    var b = item()[0] && item()[0].body;
    pass("everyone who joined counts: 2 over", !!b && b.quantity === "2", JSON.stringify(b));
  });
});
scenario("the host approved 2 extra and 30 turned up", function () {
  reset(night({ players: 31 }));
  return run(mkSession({ approvedCount: 3 }), "ceiling").then(function () {
    var b = item()[0] && item()[0].body;
    var ceiling = overageCeiling(mkSession({ approvedCount: 3 }), 1);
    pass("billed no more than the approved ceiling (" + (ceiling - 1) + " over)", !!b && Number(b.quantity) === ceiling - 1, JSON.stringify(b));
  });
});

/* 10. THE BILL IS DATED FROM THE NIGHT, NOT THE SWEEP. */
scenario("a Saturday night closed by the 3am Sunday sweep", function () {
  reset(night());
  // 21:00 Brisbane Saturday 12 Sep = 11:00Z on the 12th. The sweep runs 3am Sunday.
  return run(mkSession({ openedAt: "2026-09-12T11:00:00.000Z" }), "sweep date").then(function () {
    var b = item()[0] && item()[0].body;
    pass("the line says 12/09/2026, the night they played", !!b && /12\/09\/2026$/.test(b.description), b && b.description);
  });
});
scenario("a night with no opening time on the row", function () {
  reset(night());
  return run(mkSession({ openedAt: "" }), "no opened_at").then(function () {
    var b = item()[0] && item()[0].body;
    pass("still billed, dated today", !!b && /\d\d\/\d\d\/\d{4}$/.test(b.description), b && b.description);
  });
});

/* 11. THE SILENCE IS GONE. */
scenario("recordOverageCrash writes the row both callers now rely on", function () {
  reset(night());
  return recordOverageCrash(ENV, mkSession(), new ReferenceError("session is not defined"), "host_close").then(function () {
    var a = inserts.filter(function (i) { return i.row.action === "overage_charge_crashed"; });
    pass("an overage_charge_crashed audit row was written", a.length === 1);
    pass("naming the venue, the session and the error", a.length === 1 && a[0].row.target === VENUE && /overage_/.test(a[0].row.detail.source) && /session is not defined/.test(a[0].row.detail.error),
         a.length ? JSON.stringify(a[0].row.detail).slice(0, 200) : "");
    pass("both callers use it", (GAME.match(/recordOverageCrash\(env, session, e2?, '(sweep|host_close)'\)/g) || []).length === 2);
  });
});

/* 12. THE STREAK COUNTS THE NIGHT THE GAME OPENED, NOT THE NIGHT IT WAS CLOSED (audit 18 Dec 2026, B2).
   The streak keyed on the time the bill was worked out. A game left open and closed by the 3am sweep (or the
   abandoned-lobby close) was keyed to the NEXT night, so one real night counted twice and a venue could be moved
   up a plan for good after two real nights. Each step below runs the REAL charge path with the clock set to the
   moment it closed, and carries the venue's streak row from one step to the next. Fri 18 Sep 2026, Brisbane. */
function bne(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h - 10, mi || 0); }   // a Brisbane wall-clock time, as ms
var STREAK_WORLD = null;
function closeAt(label, openedMs, closedMs, cap) {
  posts = []; patches = []; inserts = []; gets = []; logged = [];
  var realNow = Date.now;
  Date.now = function () { return closedMs; };
  return run(mkSession({ cap: cap || 1, approvedCount: 3, openedAt: new Date(openedMs).toISOString() }), label).then(function () {
    Date.now = realNow;
    venuePatch().forEach(function (p) { Object.assign(world.tables.vp_venues[0], p.body); });
  }, function (e) { Date.now = realNow; throw e; });
}
function streakNow() { var v = world.tables.vp_venues[0]; return v.overage_streak + " (" + v.overage_streak_day + ")"; }
scenario("two real nights, each with a game the 3am sweep closed: never a plan move", function () {
  reset(night({ players: 3, createdAt: "2026-01-01T00:00:00.000Z" }));
  return closeAt("Fri game A, closed by the host 10pm Fri", bne(2026, 9, 18, 19), bne(2026, 9, 18, 22))
    .then(function () { pass("Fri game A: run at 1, night Fri 18 Sep", world.tables.vp_venues[0].overage_streak === 1 && world.tables.vp_venues[0].overage_streak_day === "2026-09-18", streakNow()); })
    .then(function () { return closeAt("Fri game B, opened 11pm Fri, closed by the 3am Sat sweep", bne(2026, 9, 18, 23), bne(2026, 9, 19, 3)); })
    .then(function () {
      pass("Fri game B swept at 3am Sat is STILL Friday: the run stays at 1", world.tables.vp_venues[0].overage_streak === 1 && world.tables.vp_venues[0].overage_streak_day === "2026-09-18", streakNow());
      pass("and it was still billed", item().length === 1);
    })
    .then(function () { return closeAt("Sat game, opened 8pm Sat, closed by the 3am Sun sweep", bne(2026, 9, 19, 20), bne(2026, 9, 20, 3)); })
    .then(function () { pass("Sat swept at 3am Sun is Saturday: the run is 2", world.tables.vp_venues[0].overage_streak === 2 && world.tables.vp_venues[0].overage_streak_day === "2026-09-19", streakNow()); })
    .then(function () { return closeAt("Sat late game, opened 1am Sun (still Saturday night), closed by the abandoned-lobby close 4am Sun", bne(2026, 9, 20, 1), bne(2026, 9, 20, 4)); })
    .then(function () {
      pass("a 1am start is still Saturday night: the run stays at 2", world.tables.vp_venues[0].overage_streak === 2, streakNow());
      pass("two real nights never moved the plan up", !world.uplifts, String(world.uplifts));
    });
});
scenario("a game from an EARLIER night closed after a later night was counted: never a step back or a double count", function () {
  reset(night({ players: 3, streak: 2, peaks: [3, 3], streakDay: "2026-09-19", createdAt: "2026-01-01T00:00:00.000Z" }));
  return closeAt("a Fri game closed late, after Sat counted", bne(2026, 9, 18, 21), bne(2026, 9, 20, 3)).then(function () {
    pass("the run stays at 2 and the night stays Saturday", world.tables.vp_venues[0].overage_streak === 2 && world.tables.vp_venues[0].overage_streak_day === "2026-09-19", streakNow());
    pass("no plan move", !world.uplifts);
  });
});
scenario("three real nights in a row, the last swept at 3am: the plan still moves up (the existing rule)", function () {
  reset(night({ players: 3, createdAt: "2026-01-01T00:00:00.000Z" }));
  return closeAt("Fri", bne(2026, 9, 18, 19), bne(2026, 9, 18, 22))
    .then(function () { return closeAt("Sat", bne(2026, 9, 19, 19), bne(2026, 9, 19, 22)); })
    .then(function () { pass("two nights, no move yet", !world.uplifts && world.tables.vp_venues[0].overage_streak === 2, streakNow()); })
    .then(function () { return closeAt("Sun, swept 3am Mon", bne(2026, 9, 20, 19), bne(2026, 9, 21, 3)); })
    .then(function () {
      pass("the third real night moves the plan up, once", world.uplifts === 1, String(world.uplifts));
      pass("and the line says so", !!item()[0] && /plan moved up/.test(item()[0].body.description), item()[0] && item()[0].body.description);
      pass("the bill is dated the Sunday they played", !!item()[0] && /20\/09\/2026/.test(item()[0].body.description), item()[0] && item()[0].body.description);
    });
});

/* 13. REVIEW r1 (18 Dec 2026) S4: after a plan move the run is cleared, and a SECOND over-plan game the same night used to start a
   new run counting the move's own night as night 1, so two more nights moved the plan again. Three real nights = one move. */
scenario("a plan move, then another big game the same night, then two more nights: still ONE move", function () {
  reset(night({ players: 3, createdAt: "2026-01-01T00:00:00.000Z" }));
  return closeAt("Fri", bne(2026, 9, 18, 19), bne(2026, 9, 18, 22))
    .then(function () { return closeAt("Sat", bne(2026, 9, 19, 19), bne(2026, 9, 19, 22)); })
    .then(function () { return closeAt("Sun game 1 (the plan moves)", bne(2026, 9, 20, 18), bne(2026, 9, 20, 20)); })
    .then(function () { pass("S4: the third night moved the plan once", world.uplifts === 1, String(world.uplifts)); })
    .then(function () { return closeAt("Sun game 2, the same night, still over", bne(2026, 9, 20, 20, 30), bne(2026, 9, 20, 22)); })
    .then(function () {
      pass("S4: a second big game the night the plan moved does not start a new run", world.tables.vp_venues[0].overage_streak === 0, streakNow());
      pass("S4: ...and it is still billed", item().length === 1);
    })
    .then(function () { return closeAt("Mon", bne(2026, 9, 21, 19), bne(2026, 9, 21, 22)); })
    .then(function () { return closeAt("Tue", bne(2026, 9, 22, 19), bne(2026, 9, 22, 22)); })
    .then(function () {
      pass("S4: Mon and Tue are a new run of 2, not 3: no second move", world.uplifts === 1 && world.tables.vp_venues[0].overage_streak === 2, world.uplifts + " uplifts, run " + streakNow());
    })
    .then(function () { return closeAt("Wed", bne(2026, 9, 23, 19), bne(2026, 9, 23, 22)); })
    .then(function () { pass("S4 CONTROL: a third real night after the move (Wed) moves it again", world.uplifts === 2, String(world.uplifts)); });
});
/* REVIEW r1 L2: a QUIET game from an earlier night, closed after a later big night was counted, does not wipe the later run. */
scenario("a quiet game from an earlier night closed late never wipes a later run", function () {
  reset(night({ players: 3, streak: 2, peaks: [3, 3], streakDay: "2026-09-19", createdAt: "2026-01-01T00:00:00.000Z" }));
  return closeAt("a quiet Fri game closed after Sat counted", bne(2026, 9, 18, 21), bne(2026, 9, 20, 3), 10).then(function () {
    pass("L2: the run stays at 2 on Saturday", world.tables.vp_venues[0].overage_streak === 2 && world.tables.vp_venues[0].overage_streak_day === "2026-09-19", streakNow());
  }).then(function () { return closeAt("CONTROL: a quiet Sun game", bne(2026, 9, 20, 19), bne(2026, 9, 20, 22), 10); }).then(function () {
    pass("L2 CONTROL: a quiet LATER night still ends the run", world.tables.vp_venues[0].overage_streak === 0, streakNow());
  });
});

/* ---- drive it -------------------------------------------------------------------- */
/* The summary is the LAST link in the chain, so it is the last line printed, which is the
   line release-check reads. A chain that hangs prints no summary and the gate goes red. */
steps.reduce(function (p, f) { return p.then(f); }, Promise.resolve()).then(function () {
  print("");
  print(bad ? bad + " OF " + ran + " CHECKS FAILED" : "ALL " + ran + " CHECKS PASSED");
}, function (e) {
  print("  HARNESS FAILURE: " + (e && (e.stack || e.message) || e));
  print("");
  print((bad + 1) + " OF " + (ran + 1) + " CHECKS FAILED");
});
