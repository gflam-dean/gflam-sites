/* TWO TV ADDRESSES MUST NOT SHARE ROOMS (INBOX 846, security review 26 Nov 2026).

   Every room a venue has is named from a hash of its slug with every character that is not a letter or a number
   removed. So "royalhotel" and "royal-hotel" get the SAME rooms, and the main room of "trivia-royal-hotel" is the
   trivia room of "royal-hotel". A login at one of them could hand over, and get a host ticket for, the other's rooms.
   Existing room names cannot change (live TVs and phones), so the sign-up and the HQ move refuse the new address.

   This lifts the real functions out of the billing Worker and runs them against a pretend database that pages the way
   PostgREST does (limit, offset, a max-rows below the page size). The guard is EXACT: it works out the rooms a new
   address would have, with a byte-for-byte copy of the room server's derivation, and refuses it when any one of them is a
   room of another venue's current or old address. That also stops two unrelated names that meet by chance in the 6
   character hash (the-pub-4uxoy and royal-hotel, found by brute force). The test holds the copy to venueplay-room.js and
   venueplay-game.js, and the guard to the REAL roomVenueRooms for hundreds of pairs.

   Run: jsc venueplay-backend/worker/slug-room-clash.test.js
*/
var bad = 0, checksRan = 0;
function pass(n, c, extra){ checksRan++; print((c ? "  ok   " : "  FAIL ") + n + (extra ? "   " + extra : "")); if(!c) bad++; }
function readFirst(list){
  for (var i = 0; i < list.length; i++){ try { var t = readFile(list[i]); if (t && t.length > 1000) return t; } catch(e){} }
  return null;
}
var src = readFirst(["venueplay-backend/worker/venueplay-api-FULL.js", "venueplay-api-FULL.js"]);
var roomSrc = readFirst(["venueplay-backend/worker/venueplay-room.js", "venueplay-room.js"]);
var gameSrc = readFirst(["venueplay-backend/worker/venueplay-game.js", "venueplay-game.js"]);
if (!src || !roomSrc || !gameSrc) { print("FAIL could not find the Workers"); throw new Error("no source"); }

function grab(text, head){
  var i = text.indexOf(head);
  if (i < 0) return null;
  var depth = 0, started = false;
  for (var j = i; j < text.length; j++){
    if (text[j] === "{"){ depth++; started = true; }
    else if (text[j] === "}"){ depth--; if (started && depth === 0) return text.slice(i, j + 1); }
  }
  return null;
}
var fnCode = grab(src, "function vpaRoomVenueCode("), fnNames = grab(src, "function vpaRoomNames("),
    fnRead = grab(src, "async function vpaRoomRead("), fnIndex = grab(src, "async function vpaRoomIndex("),
    fnIn = grab(src, "function vpaRoomClashIn("), fnClash = grab(src, "async function vpaSlugRoomClash("),
    fnTaken = grab(src, "async function vpaSlugTaken("), fnSlug = grab(src, "async function vpaUniqueSlug("),
    fnSel = grab(src, "async function vpaSelect(");
var fmtLine = /const VPA_ROOM_FORMATS = (\[[^\]]*\]);/.exec(src);
var all = !!(fnCode && fnNames && fnRead && fnIndex && fnIn && fnClash && fnTaken && fnSlug && fmtLine);
pass("the guard functions are in the billing Worker", all);
pass("vpaSelect can be told to stop on a failed read", !!fnSel && /strict/.test(fnSel));
pass("the old string-matching guard is gone (one exact check replaces it)", src.indexOf("vpaSlugRoomClashKeys") < 0 && src.indexOf("slug.ilike.") < 0);
if (!all) throw new Error("missing functions");

/* The real room names, from the game Worker's room copy. */
var fmtRoom = /const ROOM_FORMATS = (\[[^\]]*\]);/.exec(roomSrc), fmtGame = /const ROOM_FORMATS = (\[[^\]]*\]);/.exec(gameSrc);
var ROOM_FORMATS = eval(fmtRoom[1]);
var ROOM_SLUG_RE = eval(/const ROOM_SLUG_RE = (\/.*\/);/.exec(roomSrc)[1]);
eval(grab(roomSrc, "function roomVenueCode("));
eval(grab(roomSrc, "function roomVenueRooms("));
pass("the guard's format words are the room server's format words (both Workers)",
     JSON.stringify(eval(fmtLine[1])) === JSON.stringify(ROOM_FORMATS) && (!fmtGame || JSON.stringify(eval(fmtGame[1])) === JSON.stringify(ROOM_FORMATS)),
     fmtLine[1] + " / " + fmtRoom[1]);
/* ONE SOURCE OF TRUTH: the hash is copied, so the copies must be the same text. */
function norm(t){ return String(t).replace(/\s+/g, " ").replace(/vpaRoomVenueCode/g, "roomVenueCode"); }
pass("the hash in the billing Worker is the room server's, character for character",
     norm(fnCode) === norm(grab(roomSrc, "function roomVenueCode(")), "");
pass("the hash in the billing Worker is the game Worker's copy, character for character",
     norm(fnCode) === norm(grab(gameSrc, "function roomVenueCode(")), "");
pass("the room server's own two copies (room.js and game.js) agree",
     norm(grab(roomSrc, "function roomVenueRooms(")) === norm(grab(gameSrc, "function roomVenueRooms(")));

/* The pretend database: pages like PostgREST (order, offset, limit) and has a max-rows that may sit below the page size. */
var VENUES = [], ALIASES = [], FAIL = null, FAILONLY = null, ODD = null, MAXROWS = 100000, LAST = [], READS = 0;
function qv(q, k){ var m = new RegExp("(?:^|&)" + k + "=([^&]*)").exec(q); return m ? decodeURIComponent(m[1]) : null; }
function vpaSelect(env, table, q, strict){
  LAST.push(table + "?" + q);
  var rows = table === "vp_venues" ? VENUES : table === "vp_venue_slug_aliases" ? ALIASES : [];
  var m = /slug=eq\.([^&]+)/.exec(q);
  if (m){ var s = decodeURIComponent(m[1]); return Promise.resolve(rows.filter(function(r){ return r.slug === s; }).map(function(r){ return { id: r.id || "x" }; })); }
  if (qv(q, "limit") === null) return Promise.resolve([]);
  READS++;
  if (FAIL && (!FAILONLY || FAILONLY === table)) {
    if (strict) { var e = new Error("read " + table + ": " + FAIL); e.status = FAIL; return Promise.reject(e); }
    return Promise.resolve([]);
  }
  if (ODD) return Promise.resolve(ODD(table));
  var off = parseInt(qv(q, "offset") || "0", 10), lim = Math.min(parseInt(qv(q, "limit"), 10), MAXROWS);
  return Promise.resolve(rows.slice(off, off + lim));
}
eval("var VPA_ROOM_FORMATS = " + fmtLine[1] + ";");
eval(fnCode); eval(fnNames); eval(fnRead); eval(fnIndex); eval(fnIn); eval(fnClash); eval(fnTaken); eval(fnSlug);

function ven(slug, id){ return { id: id || ("v-" + slug), slug: slug }; }
function settle(p){ var out = { ok: false }; p.then(function(v){ out = { ok: true, v: v }; }, function(e){ out = { ok: false, err: e }; }); drainMicrotasks(); return out; }
function clash(slug, own){ var r = settle(vpaSlugRoomClash({}, slug, own)); return r.ok ? r.v : "ERR"; }
function taken(slug){ var r = settle(vpaSlugTaken({}, slug)); return r.ok ? r.v : "ERR"; }
function unique(base, pc){ var r = settle(vpaUniqueSlug({}, base, "seed-abcdef", pc || "2026")); return r.ok ? r.v : "ERR"; }
function reset(){ VENUES = []; ALIASES = []; FAIL = null; FAILONLY = null; ODD = null; MAXROWS = 100000; LAST = []; READS = 0; }

print("THE ROOM NAMES ARE THE ROOM SERVER'S");
var sample = ["royal-hotel", "royalhotel", "the-pub-4uxoy", "a1", "trivia-royal-hotel", "x".repeat(40), "royal-hotel-2026-2"];
pass("for slugs the room server serves, the guard's rooms are exactly roomVenueRooms",
     sample.every(function(s){ return JSON.stringify(vpaRoomNames(s)) === JSON.stringify(roomVenueRooms(s)) && roomVenueRooms(s).length === 5; }));
pass("an odd stored slug still gets rooms worked out (trailing hyphen, capitals), a slug with no letters gets none",
     vpaRoomNames("royal-hotel-").length === 5 && vpaRoomNames("Royal-Hotel").length === 5 && vpaRoomNames("---").length === 0 && vpaRoomNames(null).length === 0);

print("\nTHE HOLE, AS THE REVIEW FOUND IT");
reset(); VENUES = [ven("royal-hotel")];
pass("royalhotel (hyphen removed) clashes with royal-hotel", clash("royalhotel") === true);
pass("royal-hotel is taken as an exact match too, as before", taken("royal-hotel") === true);
pass("royalhotel is taken at sign-up (vpaSlugTaken)", taken("royalhotel") === true);
pass("Royal-Hotel and ROYALHOTEL (capitals) clash", clash("Royal-Hotel") === true && clash("ROYALHOTEL") === true);
pass("royal_hotel and 'royal hotel' (underscore, space) clash", clash("royal_hotel") === true && clash("royal hotel") === true);
pass("r-o-y-a-l-h-o-t-e-l clashes (hyphen anywhere)", clash("r-o-y-a-l-h-o-t-e-l") === true);
pass("trivia-royal-hotel clashes (its main room is royal-hotel's trivia room)", clash("trivia-royal-hotel") === true);
pass("triviaroyalhotel, musical-royal-hotel, raffle-royal-hotel, members-royal-hotel all clash",
     ["triviaroyalhotel", "musical-royal-hotel", "raffle-royal-hotel", "members-royal-hotel"].every(function(s){ return clash(s) === true; }));
reset(); VENUES = [ven("trivia-royal-hotel")];
pass("the other way round: royal-hotel clashes with an existing trivia-royal-hotel", clash("royal-hotel") === true);
reset(); VENUES = [ven("members-club")];
pass("club clashes with an existing members-club", clash("club") === true);

print("\nTHE 6 CHARACTER HASH (found by brute force in the review)");
reset(); VENUES = [ven("royal-hotel")];
pass("the real room server agrees the two share a room (the-pub-4uxoy's trivia room is royal-hotel's raffle room)",
     roomVenueRooms("the-pub-4uxoy").some(function(n){ return roomVenueRooms("royal-hotel").indexOf(n) >= 0; }));
pass("the-pub-4uxoy is REFUSED next to royal-hotel", clash("the-pub-4uxoy") === true && taken("the-pub-4uxoy") === true);
pass("sign-up steps past it to a name with its own rooms", unique("the-pub-4uxoy", "2026") === "the-pub-4uxoy-2026");
reset(); VENUES = [ven("the-pub-4uxoy")];
pass("and the other way round: royal-hotel is refused next to an existing the-pub-4uxoy", clash("royal-hotel") === true);

print("\nWHAT STAYS ALLOWED");
reset(); VENUES = [ven("royal-hotel")];
pass("a genuinely different address is free", clash("royal-hotel-2026") === false && clash("the-commercial") === false && clash("crown-hotel") === false);
pass("a longer name that merely starts the same is free (royal-hotel-2026)", taken("royal-hotel-2026") === false);
pass("a different format word is free (musical-royal is not royal-hotel's room)", clash("musical-royal") === false);
pass("an empty address is refused rather than waved through", clash("") === true && clash("---") === true);
reset();
pass("with no venues at all, anything is free", clash("royal-hotel") === false && taken("royal-hotel") === false);
reset(); VENUES = [ven("royal-hotel", "own")];
pass("a venue's own address does not clash with itself (HQ move: royalhotel for the same venue)", clash("royalhotel", "own") === false);
pass("...but another venue's id does clash", clash("royalhotel", "someone-else") === true);
reset(); ALIASES = [{ slug: "old-royal", venue_id: "own" }];
pass("a venue's OWN old address does not block it taking a matching one", clash("oldroyal", "own") === false);

print("\nSTORED ADDRESSES WITH A LEADING OR TRAILING HYPHEN (the review's SHOULD 1; /start can make 'venue-')");
reset(); VENUES = [ven("royal-hotel-")];
pass("royalhotel clashes with a stored royal-hotel-", clash("royalhotel") === true && clash("royal-hotel") === true);
reset(); VENUES = [ven("ROYALHOTEL")];
pass("a stored slug in CAPITALS ONLY still has its rooms counted (lowercase before the letters test)", clash("royalhotel") === true && clash("royal-hotel") === true);
reset(); VENUES = [ven("Royal-Hotel-")];
pass("and with a stored one that kept capitals", clash("royalhotel") === true);
reset(); VENUES = [ven("venue-")];
pass("a stored 'venue-' blocks 'venue' and nothing else", clash("venue") === true && clash("venues") === false);
reset(); VENUES = [ven("-royal-hotel")];
pass("a stored leading hyphen is found too", clash("royalhotel") === true);

print("\nOLD ADDRESSES COUNT (they still forward, TVs still use them)");
reset(); ALIASES = [{ slug: "the-lunatic", venue_id: "v9" }];
pass("thelunatic clashes with another venue's old address the-lunatic", clash("thelunatic") === true);
pass("trivia-the-lunatic clashes with it too", clash("trivia-the-lunatic") === true);
reset(); FAIL = 404; FAILONLY = "vp_venue_slug_aliases"; VENUES = [ven("royal-hotel")];
pass("before migration 212 (old-address table missing, 404): venues still checked, no error", clash("royalhotel") === true && clash("crown-hotel") === false);

print("\nA LOOKUP THAT FAILS REFUSES (fail closed)");
reset(); VENUES = [ven("crown-hotel")]; FAIL = 500;
pass("a database error: the clash check throws, it does not say free", clash("somewhere-new") === "ERR");
pass("a database error: sign-up's vpaUniqueSlug does not hand out a name", unique("somewhere-new") === "ERR");
reset(); FAIL = 503; FAILONLY = "vp_venue_slug_aliases";
pass("an error on the old-address read stops it too", clash("somewhere-new") === "ERR");
reset(); FAIL = 404; FAILONLY = "vp_venues";
pass("a 404 on the venues table is NOT waved through (only the old-address table may be missing)", clash("somewhere-new") === "ERR");
reset(); ODD = function(){ return { message: "oops" }; };
pass("an answer that is not a list stops it", clash("somewhere-new") === "ERR");

print("\nA FULL PAGE IS NOT AN ERROR: READ THE NEXT ONE (3,500 venues)");
reset();
for (var vi = 0; vi < 3500; vi++) VENUES.push(ven("pub-" + vi + "-name", "id-" + vi));
VENUES.push(ven("far-end-hotel", "id-far"));
var t0 = Date.now();
pass("a clash on the LAST page is found (royal rooms of far-end-hotel, 3,501 venues)", clash("farendhotel") === true && clash("trivia-far-end-hotel") === true);
pass("a free name next to 3,501 venues is free", clash("somewhere-new") === false);
pass("it read 4 pages of venues and 1 of old addresses each time, not one capped page", READS >= 5 * 3, String(READS));
pass("it is fast enough for a sign-up (3 full reads of 3,501 venues in under 4 seconds)", Date.now() - t0 < 4000, (Date.now() - t0) + " ms");
reset(); MAXROWS = 700;
for (vi = 0; vi < 2100; vi++) VENUES.push(ven("pub-" + vi + "-name", "id-" + vi));
VENUES.push(ven("far-end-hotel", "id-far"));
VENUES[800] = ven("mid-gap-hotel", "id-mid");   // in the part a page-number offset would skip
pass("a database that cuts every page short (max rows 700 under the 1,000 asked) is still read to the end, nothing skipped",
     clash("farendhotel") === true && clash("midgaphotel") === true);
reset(); ODD = function(){ return [{ id: "x", slug: "same-row" }]; };
pass("a database that never ends its list stops at the page cap, it does not loop for ever", clash("somewhere-new") === "ERR");

print("\nTHE SIGN-UP LADDER STEPS PAST A CLASH");
reset(); VENUES = [ven("royal-hotel")];
pass("royalhotel at sign-up is given a postcode name, not the clashing one", unique("royalhotel", "2026") === "royalhotel-2026", unique("royalhotel", "2026"));
pass("trivia-royal-hotel at sign-up is given a postcode name", unique("trivia-royal-hotel", "2026") === "trivia-royal-hotel-2026");
pass("a free name is used as it is", unique("crown-hotel", "2026") === "crown-hotel");
pass("an exact match still steps to the postcode name, same as before", unique("royal-hotel", "2026") === "royal-hotel-2026");
reset(); VENUES = [ven("royal-hotel"), ven("royalhotel2026")];
pass("the postcode name is checked too: royalhotel steps on to the next free one", unique("royalhotel", "2026") === "royalhotel-2026-2", unique("royalhotel", "2026"));
reset(); VENUES = [ven("royal-hotel")];
var rdBefore;
unique("royalhotel", "2026"); rdBefore = READS;
pass("the whole ladder reads the lists ONCE (2 reads: venues, old addresses), not once per candidate", rdBefore === 3, String(rdBefore));
reset(); VENUES = [ven("x-1")];
/* every candidate taken: nine suffixes and the tail names */
var allTaken = ["x", "x-2026"]; for (var tn = 2; tn <= 9; tn++) allTaken.push("x-2026-" + tn);
reset(); allTaken.forEach(function(sl){ VENUES.push(ven(sl)); });
pass("a bare 'x' next to 10 taken names gets a name with its own tail, checked", /^x-2026-seedab/.test(unique("x", "2026")), unique("x", "2026"));
for (tn = 0; tn < 5; tn++) VENUES.push(ven("x-2026-seedab" + (tn ? "-" + (tn + 1) : "")));
pass("if even the tail names are taken it STOPS (an unchecked name is never handed out)", unique("x", "2026") === "ERR");

print("\nTHE GUARD AND THE REAL ROOM NAMES AGREE");
var names = ["royal-hotel", "royalhotel", "royal-hotel-2026", "trivia-royal-hotel", "triviaroyalhotel", "musical-royal-hotel", "members-club", "club",
             "raffle-club", "the-commercial", "commercial", "the-commercial-hotel", "crown", "crown-hotel", "trivia", "musical", "a-b", "ab", "triviatrivia", "trivia-trivia",
             "the-pub-4uxoy", "royal-hotel-", "venue-", "venue"];
var mismatches = [], pairs = 0;
function overlap(a, b){ var ra = vpaRoomNames(a), rb = vpaRoomNames(b); return ra.some(function(x){ return rb.indexOf(x) >= 0; }); }
names.forEach(function(a){
  names.forEach(function(b){
    if (a === b) return;
    pairs++;
    reset(); VENUES = [ven(b)];
    var guard = clash(a), real = (ROOM_SLUG_RE.test(a) && ROOM_SLUG_RE.test(b)) ? (roomVenueRooms(a).some(function(x){ return roomVenueRooms(b).indexOf(x) >= 0; })) : overlap(a, b);
    if (guard !== real) mismatches.push(a + " vs " + b + " guard=" + guard + " rooms=" + real);
  });
});
pass("for " + pairs + " pairs of addresses the guard says clash exactly when the real room names share a room", mismatches.length === 0, mismatches.slice(0, 4).join("; "));

print("\nA PAID SIGN-UP THAT COULD NOT GET ITS VENUE TELLS hello@ (once a day)");
var fnAlert = grab(src, "async function vpaProvisionFailedAlert(");
pass("the alert helper is in the Worker, and both sign-up failure paths call it before they write the audit row",
     !!fnAlert && (src.match(/await vpaProvisionFailedAlert\(env, '(founding|group):'/g) || []).length === 2);
var mails = [], seenRows = [];
var vpaSelectKeep = vpaSelect;
vpaSelect = function(env, table, q){ return Promise.resolve(table === "vp_admin_audit" ? seenRows : []); };
var vpaSendEmail = function(env, to, subject, html){ mails.push({ to: to, subject: subject, html: html }); return Promise.resolve(true); };
var vpaAlertSubject = function(k, t){ return k + ": " + t; };
var vpaEsc = function(x){ return String(x); };
eval(fnAlert);
settle(vpaProvisionFailedAlert({}, "founding:f1", "venue", new Error("read vp_venues: 500")));
pass("the first failure in a day sends one email to hello@ naming the sign-up and the step", mails.length === 1 && mails[0].to === "hello@venueplay.com.au" && /founding:f1/.test(mails[0].html) && /step venue/.test(mails[0].html), JSON.stringify(mails));
seenRows = [{ id: 1 }]; mails = [];
settle(vpaProvisionFailedAlert({}, "founding:f1", "venue", new Error("again")));
pass("a retry the same day sends nothing more", mails.length === 0);
vpaSendEmail = function(){ return Promise.reject(new Error("mail down")); }; seenRows = [];
var okAlert = settle(vpaProvisionFailedAlert({}, "founding:f1", "venue", new Error("x")));
pass("a failed email never throws (the retry must still happen)", okAlert.ok === true);
vpaSelect = vpaSelectKeep;

print("\nTHE HQ MOVE ASKS FIRST");
var h = grab(src, "async function vpaHandleVenueAddress(");
pass("the HQ move handler is in the Worker", !!h);
var iClash = h ? h.indexOf("vpaSlugRoomClash(env, want, venueId)") : -1, iRpc = h ? h.indexOf("vpaVenueAddressRpc(env, {") : -1;
pass("the move checks the room clash BEFORE the database call", iClash > 0 && iRpc > iClash, iClash + " < " + iRpc);
pass("a clash is refused 409 and a failed check 503", /room_clash[\s\S]{0,40}409/.test(h || "") && /room_unchecked[\s\S]{0,60}503/.test(h || ""));
pass("a preview that cannot check answers 503, never a made-up name", /room_unchecked[\s\S]{0,80}503/.test((h || "").slice(h.indexOf("preview === true"), h.indexOf("preview === true") + 900)));
pass("the preview passes the venue's own id so it is not blocked by itself", /vpaUniqueSlug\(env, stem, venueId, v\.postcode, venueId\)/.test(h || ""));

print("\nEVERY NEW VENUE GOES THROUGH THE GUARD, AND A THROW LEAVES NOTHING BEHIND");
var callers = (src.match(/vpaUniqueSlug\(env,/g) || []).length;
pass("the Worker still has its venue creators on vpaUniqueSlug (the definition, 5 creators with the host venue shell, the preview)", callers === 7, String(callers));
pass("a venue insert never takes a slug from anywhere else", (src.match(/vpaInsert\(env, 'vp_venues'/g) || []).length === 4);
var iStart = src.indexOf("const NONE = ' Nothing was created.';");
var iSlugS = src.indexOf("vpaUniqueSlug(env, vpaSlugify(name), name, postcode)", iStart), iFound = src.indexOf("vpaInsert(env, 'venueplay_founding'", iStart);
pass("/start works out the TV address BEFORE it makes the account row (no orphan row when the check throws)", iSlugS > 0 && iFound > iSlugS, iSlugS + " < " + iFound);
pass("/start answers 503 and no row when the check throws", /try \{ slug = await vpaUniqueSlug\(env, vpaSlugify\(name\), name, postcode\); \}\s*catch \(e\) \{ return json\(\{ error: [^\n]*503\)/.test(src));
pass("HQ Add venue answers 503 before it makes anything when the check throws", /try \{ slug = await vpaUniqueSlug\(env, slugIn, name,[^\n]*\n\s*catch \(e\) \{ return json\(\{ error: [^\n]*503\)/.test(src));
var iAdd = src.indexOf("async function vpbAddVenue("), iProv = src.indexOf("r = await vpaProvisionOneVenue(env, {", iAdd), iBefore = src.lastIndexOf("try {", iProv);
pass("owner Add venue wraps making the venue in a try, after the quantity was raised, and rolls it back with a 503", iAdd > 0 && iBefore > src.indexOf("quantity: before + players", iAdd) && /provisionFailed\) return json\(\{ error: [^\n]*Nothing was added or charged[^\n]*503\)/.test(src));
pass("sign-up (single venue) and group sign-up let the throw out: the webhook answers non-2xx and Stripe retries (the existing path for a failed insert)",
     /real failure -> non-2xx -> Stripe retries/.test(src));
pass("the words an owner reads have no dash, no price", !/\u2014|\$/.test(((/room_clash: '[^\n]*/.exec(src) || [""])[0]) + ((/room_unchecked: '[^\n]*/.exec(src) || [""])[0])));

print(bad ? ("  " + bad + " FAILED") : ("ALL " + checksRan + " CHECKS PASSED"));
if (bad) throw new Error(bad + " failed");
