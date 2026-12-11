/* Team names (break test 10 Dec, games SHOULD 5 and 6). Runs the REAL cleanName + hasRudeWord from the game Worker.
   Red on c22221ccb (live 10 Dec): emoji cut in half, ordinary pub names renamed to Player. */
/* Run: jsc venueplay-backend/worker/team-names.test.js */
function find(rel) {
  var tries = [rel, '../' + rel, '../../' + rel, 'venueplay-game.js'];
  for (var i = 0; i < tries.length; i++) {
    try { var t = readFile(tries[i]); if (t && t.length > 5000) return t; } catch (e) {}
  }
  throw new Error('cannot open ' + rel);
}
var src = find('venueplay-backend/worker/venueplay-game.js');
function lift(name){ var m=new RegExp("(?:async\\s+)?function\\s+"+name+"\\s*\\(").exec(src); var i=src.indexOf("{",m.index),d=0;
  for(var j=i;j<src.length;j++){ if(src[j]==="{")d++; else if(src[j]==="}"){d--; if(!d) return src.slice(m.index,j+1);} } }
var cleanName = new Function(lift("hasRudeWord") + lift("cleanName") + "return cleanName;")();
var ran = 0, fails = 0;
function ok(label, cond, saw){ ran++; if (cond) print("  ok   " + label); else { fails++; print("  FAIL " + label + "   saw: " + JSON.stringify(saw)); } }
function lone(s){ return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s); }
var e1 = cleanName("The Quiz Pirates 🍺🍺");
ok("an emoji at the 20-character cut is kept whole, never half", !lone(e1) && e1 === "The Quiz Pirates 🍺🍺", e1);
var e2 = cleanName(new Array(12).join("🔥"));
ok("an all-emoji name has no broken character", !lone(e2), e2);
ok("200 plain characters are cut to 20", cleanName(new Array(201).join("x")).length === 20, cleanName(new Array(201).join("x")).length);
ok("a name of only spaces is no name", cleanName("     ") === null, cleanName("     "));
["Moby Dick's Crew", "The Dickens Fans", "Dickson Family", "Swanky Quizzers", "Scunthorpe United", "Cockatoo Crew"].forEach(function (n) {
  ok("an ordinary pub name stays: " + n, cleanName(n) === n.slice(0, 20).trim(), cleanName(n));
});
["Dickheads", "TheFuckers", "shit quizzers", "Wankers XI", "Big Bitch Energy", "Swanky Fuckers"].forEach(function (n) {
  ok("a rude name still becomes Player: " + n, cleanName(n) === "Player", cleanName(n));
});
// Review Fri 11 Dec: the allowed words must be whole words, not a prefix that hides a rude word glued on after.
["Moby Dickhead", "Dickieheads", "Dickeyhead", "Swankers", "Dicksonheads", "Swankstains", "Moby Dicking"].forEach(function (n) {
  ok("an allowed word glued to a rude ending is still caught: " + n, cleanName(n) === "Player", cleanName(n));
});
["MOBY DICK", "Dickie's Darts", "Swank Squad", "The Dickinsons"].forEach(function (n) {
  ok("an allowed whole word stays: " + n, cleanName(n) === n.slice(0, 20).trim(), cleanName(n));
});
print("");
if (fails) print(fails + " FAILED");
print(ran - fails + " of " + ran + " checks passed");
