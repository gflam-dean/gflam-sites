/* TWO TV ADDRESSES MUST NOT SHARE ROOMS (INBOX 846, security review 26 Nov 2026).

   Every room a venue has is named from a hash of its slug with every character that is not a letter or a number
   removed. So "royalhotel" and "royal-hotel" get the SAME rooms, and the main room of "trivia-royal-hotel" is the
   trivia room of "royal-hotel". A login at one of them could hand over, and get a host ticket for, the other's rooms.
   Existing room names cannot change (live TVs and phones), so the sign-up and the HQ move refuse the new address.

   This lifts the real functions out of the billing Worker and runs them against a pretend database that understands
   the same "letters in order with anything between" filter the Worker sends. It also lifts the REAL room-name
   function from the game Worker's room copy and holds the guard to it: whenever the guard says "clash", the two venues
   really do share a room name; whenever it says "free", they really do not.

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
var fnKey = grab(src, "function vpaSlugRoomKey("), fnKeys = grab(src, "function vpaSlugRoomClashKeys("),
    fnClash = grab(src, "async function vpaSlugRoomClash("), fnTaken = grab(src, "async function vpaSlugTaken("),
    fnSlug = grab(src, "async function vpaUniqueSlug("), fnSel = grab(src, "async function vpaSelect(");
var fmtLine = /const VPA_ROOM_FORMATS = (\[[^\]]*\]);/.exec(src);
pass("the guard functions are in the billing Worker", !!(fnKey && fnKeys && fnClash && fnTaken && fnSlug && fmtLine));
pass("vpaSelect can be told to stop on a failed read", !!fnSel && /strict/.test(fnSel));
if (!(fnKey && fnKeys && fnClash && fnTaken && fnSlug && fmtLine)) throw new Error("missing functions");

/* The real room names, from the game Worker's room copy. */
var fmtRoom = /const ROOM_FORMATS = (\[[^\]]*\]);/.exec(roomSrc), fmtGame = /const ROOM_FORMATS = (\[[^\]]*\]);/.exec(gameSrc);
var ROOM_FORMATS = eval(fmtRoom[1]);
var ROOM_SLUG_RE = eval(/const ROOM_SLUG_RE = (\/.*\/);/.exec(roomSrc)[1]);
eval(grab(roomSrc, "function roomVenueCode("));
eval(grab(roomSrc, "function roomVenueRooms("));
pass("the guard's format words are the room server's format words (both Workers)",
     JSON.stringify(eval(fmtLine[1])) === JSON.stringify(ROOM_FORMATS) && (!fmtGame || JSON.stringify(eval(fmtGame[1])) === JSON.stringify(ROOM_FORMATS)),
     fmtLine[1] + " / " + fmtRoom[1]);

/* The pretend database. */
var VENUES = [], ALIASES = [], FAIL = null, FAILONLY = null, ODD = null, LAST = [];
function ilike(pattern, value){
  var re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i");
  return re.test(value);
}
function orPatterns(q){
  var m = /(?:^|&)or=([^&]*)/.exec(q); if (!m) return null;
  var inner = decodeURIComponent(m[1]).replace(/^\(|\)$/g, "");
  return inner.split(",").map(function(p){ return p.replace(/^slug\.ilike\./, ""); });
}
function vpaSelect(env, table, q, strict){
  LAST.push(table + "?" + q);
  var m = /slug=eq\.([^&]+)/.exec(q);
  var rows = table === "vp_venues" ? VENUES : table === "vp_venue_slug_aliases" ? ALIASES : [];
  if (m){ var s = decodeURIComponent(m[1]); return Promise.resolve(rows.filter(function(r){ return r.slug === s; }).map(function(r){ return { id: r.id || "x" }; })); }
  var pats = orPatterns(q);
  if (pats){
    if (FAIL && (!FAILONLY || FAILONLY === table)) {
      if (strict) { var e = new Error("read " + table + ": " + FAIL); e.status = FAIL; return Promise.reject(e); }
      return Promise.resolve([]);
    }
    if (ODD) return Promise.resolve(ODD(table));
    return Promise.resolve(rows.filter(function(r){ return pats.some(function(p){ return ilike(p, r.slug); }); }));
  }
  return Promise.resolve([]);
}
eval("var VPA_ROOM_FORMATS = " + fmtLine[1] + ";");
eval(fnKey); eval(fnKeys); eval(fnClash); eval(fnTaken); eval(fnSlug);

function ven(slug, id){ return { id: id || ("v-" + slug), slug: slug }; }
function settle(p){ var out = { ok: false }; p.then(function(v){ out = { ok: true, v: v }; }, function(e){ out = { ok: false, err: e }; }); drainMicrotasks(); return out; }
function clash(slug, own){ var r = settle(vpaSlugRoomClash({}, slug, own)); return r.ok ? r.v : "ERR"; }
function taken(slug){ var r = settle(vpaSlugTaken({}, slug)); return r.ok ? r.v : "ERR"; }
function unique(base, pc){ var r = settle(vpaUniqueSlug({}, base, "seed-abcdef", pc || "2026")); return r.ok ? r.v : "ERR"; }
function reset(){ VENUES = []; ALIASES = []; FAIL = null; FAILONLY = null; ODD = null; LAST = []; }

print("THE HOLE, AS THE REVIEW FOUND IT");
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

print("\nWHAT STAYS ALLOWED");
reset(); VENUES = [ven("royal-hotel")];
pass("a genuinely different address is free", clash("royal-hotel-2026") === false && clash("the-commercial") === false && clash("crown-hotel") === false);
pass("a longer name that merely starts the same is free (royal-hotel-2026)", taken("royal-hotel-2026") === false);
pass("a different format word is free (musicalroyal... is not royal-hotel's room)", clash("musical-royal") === false);
pass("an empty address is refused rather than waved through", clash("") === true && clash("---") === true);
reset();
pass("with no venues at all, anything is free", clash("royal-hotel") === false && taken("royal-hotel") === false);
reset(); VENUES = [ven("royal-hotel", "own")];
pass("a venue's own address does not clash with itself (HQ move: royalhotel for the same venue)", clash("royalhotel", "own") === false);
pass("...but another venue's id does clash", clash("royalhotel", "someone-else") === true);
reset(); ALIASES = [{ slug: "old-royal", venue_id: "own" }];
pass("a venue's OWN old address does not block it taking a matching one", clash("oldroyal", "own") === false);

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
reset(); ODD = function(){ return { message: "oops" }; };
pass("an answer that is not a list stops it", clash("somewhere-new") === "ERR");
reset(); ODD = function(){ var a = []; for (var i = 0; i < 1000; i++) a.push({ id: "x" + i, slug: "a-b" + i }); return a; };
pass("a full page (a list that may be cut short) stops it", clash("somewhere-new") === "ERR");

print("\nTHE SIGN-UP LADDER STEPS PAST A CLASH");
reset(); VENUES = [ven("royal-hotel")];
pass("royalhotel at sign-up is given a postcode name, not the clashing one", unique("royalhotel", "2026") === "royalhotel-2026", unique("royalhotel", "2026"));
pass("trivia-royal-hotel at sign-up is given a postcode name", unique("trivia-royal-hotel", "2026") === "trivia-royal-hotel-2026");
pass("a free name is used as it is", unique("crown-hotel", "2026") === "crown-hotel");
pass("an exact match still steps to the postcode name, same as before", unique("royal-hotel", "2026") === "royal-hotel-2026");
reset(); VENUES = [ven("royal-hotel"), ven("royalhotel2026")];
pass("the postcode name is checked too: royalhotel steps on to the next free one", unique("royalhotel", "2026") === "royalhotel-2026-2", unique("royalhotel", "2026"));

print("\nTHE GUARD AND THE REAL ROOM NAMES AGREE");
var names = ["royal-hotel", "royalhotel", "royal-hotel-2026", "trivia-royal-hotel", "triviaroyalhotel", "musical-royal-hotel", "members-club", "club",
             "raffle-club", "the-commercial", "commercial", "the-commercial-hotel", "crown", "crown-hotel", "trivia", "musical", "a-b", "ab", "triviatrivia", "trivia-trivia"];
var mismatches = [], pairs = 0;
function overlap(a, b){ var ra = roomVenueRooms(a), rb = roomVenueRooms(b); return ra.some(function(x){ return rb.indexOf(x) >= 0; }); }
names.forEach(function(a){
  names.forEach(function(b){
    if (a === b) return;
    pairs++;
    reset(); VENUES = [ven(b)];
    var guard = clash(a);
    if (guard !== overlap(a, b)) mismatches.push(a + " vs " + b + " guard=" + guard + " rooms=" + overlap(a, b));
  });
});
pass("for " + pairs + " pairs of addresses the guard says clash exactly when the real room names share a room", mismatches.length === 0, mismatches.slice(0, 4).join("; "));

print("\nTHE HQ MOVE ASKS FIRST");
var h = grab(src, "async function vpaHandleVenueAddress(");
pass("the HQ move handler is in the Worker", !!h);
var iClash = h ? h.indexOf("vpaSlugRoomClash(env, want, venueId)") : -1, iRpc = h ? h.indexOf("vpaVenueAddressRpc(env, {") : -1;
pass("the move checks the room clash BEFORE the database call", iClash > 0 && iRpc > iClash, iClash + " < " + iRpc);
pass("a clash is refused 409 and a failed check 503", /room_clash[\s\S]{0,40}409/.test(h || "") && /room_unchecked[\s\S]{0,60}503/.test(h || ""));
pass("a preview that cannot check answers 503, never a made-up name", /room_unchecked[\s\S]{0,80}503/.test((h || "").slice(h.indexOf("preview === true"), h.indexOf("preview === true") + 900)));
pass("the preview passes the venue's own id so it is not blocked by itself", /vpaUniqueSlug\(env, stem, venueId, v\.postcode, venueId\)/.test(h || ""));

print("\nEVERY NEW VENUE GOES THROUGH THE GUARD");
var callers = (src.match(/vpaUniqueSlug\(env,/g) || []).length;
pass("the Worker still has its venue creators on vpaUniqueSlug (the definition, 4 creators, the preview)", callers === 6, String(callers));
pass("a venue insert never takes a slug from anywhere else",
     (src.match(/vpaInsert\(env, 'vp_venues'/g) || []).length === 4);
pass("the words an owner reads have no dash, no price", !/—|\$/.test(((/room_clash: '[^\n]*/.exec(src) || [""])[0]) + ((/room_unchecked: '[^\n]*/.exec(src) || [""])[0])));

print(bad ? ("  " + bad + " FAILED") : ("ALL " + checksRan + " CHECKS PASSED"));
if (bad) throw new Error(bad + " failed");
