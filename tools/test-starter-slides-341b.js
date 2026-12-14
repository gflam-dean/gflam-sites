/* STARTER SLIDE AT SETUP (job row 341b, INBOX 172-174). A brand-new venue that uploads its logo while its TV has no slides
   gets ONE ordinary slide (logo + name). Made once, new venues only, never an existing venue. Switched ON 15 Dec 2026 (Dean's 11 Nov yes, INBOX 174).
   RUNS the real vpbStarterWanted / vpbStarterClaim lifted from the Worker and the real starterSlide lifted from billing.html.
   Run: jsc tools/test-starter-slides-341b.js */
var ran = 0, bad = 0;
function ok(n, c, saw) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (saw !== undefined ? '   saw: ' + String(saw).slice(0, 300) : '')); } }
var W = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), B = readFile('venueplay/app/billing.html');
function lift(src, head) {
  var i = src.indexOf(head), d = 0, j = i, st = false;
  if (i < 0) return '';
  for (; j < src.length; j++) { if (src[j] === '{') { d++; st = true; } else if (src[j] === '}') { d--; if (st && d === 0) break; } }
  return src.slice(i, j + 1);
}
var WANT = lift(W, 'function vpbStarterWanted('), CLAIM = lift(W, 'async function vpbStarterClaim('), SS = lift(B, 'function starterSlide(');
ok('the three functions are there', WANT.length > 50 && CLAIM.length > 50 && SS.length > 50);
var FROM = (W.match(/const VPB_STARTER_FROM = '([0-9-]+)'/) || [])[1];
ok('switched ON (Dean 11 Nov, INBOX 174; on from 15 Dec 2026)', /const VPB_STARTER_SLIDES_ON = true;/.test(W) && !/const VPB_STARTER_SLIDES_ON = false;/.test(W));
ok('new venues only: a start date is written once', /^\d{4}-\d{2}-\d{2}$/.test(FROM || ''), FROM);

function want(on, created, slides, made) { return (new Function('VPB_STARTER_FROM', WANT + '; return vpbStarterWanted;'))(FROM)(on, created === null ? null : { created_at: created }, slides === null ? null : { slides: slides }, made); }
print('who gets one');
ok('switch off: nobody', want(false, '2026-12-20T01:00:00Z', [], false) === false);
ok('a new venue with no slides, switch on: yes', want(true, '2026-12-20T01:00:00Z', [], false) === true);
ok('a venue with no screen row yet (no slides): yes', want(true, '2026-12-20T01:00:00Z', null, false) === true);
ok('an existing venue (made before the start date) never', want(true, '2026-11-20T01:00:00Z', [], false) === false);
ok('the day before the start date never (made the day before it went live)', want(true, '2026-12-15T23:00:00Z', [], false) === false);
ok('a venue with a slide already never', want(true, '2026-12-20T01:00:00Z', [{ image_url: 'https://x/a.png' }], false) === false);
ok('made once: asked before, never again (they deleted it, that is their choice)', want(true, '2026-12-20T01:00:00Z', [], true) === false);
ok('no created date: never', want(true, '', [], false) === false && want(true, null, [], false) === false);

print('the claim');
function claim(o) {
  var inserted = [];
  var f = new Function('VPB_STARTER_SLIDES_ON', 'VPB_STARTER_FROM', 'vpaSelect', 'vpaInsert', 'vpbActorFields',
    WANT + '\n' + CLAIM + '; return vpbStarterClaim;')(true, FROM,
    function () { if (o.selThrows) throw new Error('x'); return Promise.resolve(o.seen || []); },
    function (e, t, row) { inserted.push(row); if (o.insThrows) return Promise.reject(new Error('x')); return Promise.resolve(); },
    function () { return { actor: 'a' }; });
  var out; f({}, {}, { id: 'v1', created_at: o.created || '2026-12-20T01:00:00Z' }, o.was === undefined ? { ok: true, row: { slides: [] } } : o.was).then(function (r) { out = r; });
  drainMicrotasks();
  return { r: out, ins: inserted };
}
var c1 = claim({});
ok('eligible: says yes and writes ONE audit row starter_slide_made for the venue', c1.r === true && c1.ins.length === 1 && c1.ins[0].action === 'starter_slide_made' && c1.ins[0].target === 'venue:v1', JSON.stringify(c1));
var c2 = claim({ seen: [{ id: 1 }] });
ok('already made: no, and no second row', c2.r === false && c2.ins.length === 0);
var c3 = claim({ was: { ok: false, row: null } });
ok('screen could not be read: no, nothing written', c3.r === false && c3.ins.length === 0);
var c4 = claim({ created: '2026-11-01T00:00:00Z' });
ok('existing venue: no, nothing written', c4.r === false && c4.ins.length === 0);
var c5 = claim({ insThrows: true });
ok('the audit write failed: no slide (never made twice by accident)', c5.r === false);
var c6 = claim({ was: { ok: true, row: { slides: [{ image_url: 'https://x/a.png' }] } } });
ok('has a slide: no', c6.r === false && c6.ins.length === 0);

print('the route');
var LU = lift(W, 'async function vpbLogoUpload(');
ok('logo-upload asks vpbStarterClaim with the screen it read BEFORE writing the logo', /const was = await vpbReadScreen[\s\S]*vpbStarterClaim\(env, g\.o, g\.venue, was\)/.test(LU));
ok('and returns starter_slide only when it says yes', /starter_slide: starter \|\| undefined/.test(LU));
ok('no customer-reachable new error string starts with Missing', !/Missing/.test(WANT + CLAIM + SS));

print('the page draws one slide');
var made = { up: [], rows: [], saved: 0 };
function page(o) {
  made = { up: [], rows: [], saved: 0, fills: [], drew: [], q: 0 };
  var imgObj;
  function Img() { imgObj = this; this.width = 400; this.height = 200; }
  Object.defineProperty(Img.prototype, 'src', { set: function (v) { this.s = v; if (this.onload) this.onload(); } });
  var px = o.dark ? [10, 10, 10, 255] : [200, 30, 30, 255];
  var ctx = { fillStyle: '', font: '', textAlign: '', fillRect: function () {}, drawImage: function () {}, putImageData: function (id) { made.inverted = id.data[0] === 255; },
    getImageData: function () { return { data: px.slice() }; }, fillText: function (t) { made.drew.push(t); } };
  var doc = { createElement: function () { return { width: 0, height: 0, getContext: function () { return ctx; }, toDataURL: function (t) { made.type = t; return 'data:image/jpeg;base64,AAAA'; } }; } };
  var slidesBox = { querySelector: function () { made.q = (made.q || 0) + 1; return (o.hasRow || (o.later && made.q > 1)) ? {} : null; }, appendChild: function (r) { made.rows.push(r); } };
  var f = new Function('Image', 'document', 'screenCurrent', '$', 'api', 'slideRow', 'saveScreen', SS + '; return starterSlide;')(Img, doc, { id: 'v1', name: 'The Test Pub' },
    function () { return slidesBox; }, function (p, b) { made.up.push(p); return Promise.resolve({ url: 'https://s/x.jpg' }); }, function (s) { return { s: s }; }, function () { made.saved++; });
  f('data:image/png;base64,AAAA', o.venue || 'v1');
  drainMicrotasks();
}
page({});
ok('uploads one image as a jpeg, adds ONE ordinary slide row (8 s) and saves it', made.up.length === 1 && made.up[0] === '/account/screen-upload' && made.type === 'image/jpeg' && made.rows.length === 1 && made.rows[0].s.seconds === 8 && made.saved === 1, JSON.stringify(made));
ok('the slide carries the venue name, no price, no game name', made.drew.length === 1 && made.drew[0] === 'The Test Pub');
ok('a red logo is left alone', made.inverted === undefined);
page({ dark: true });
ok('a black logo goes white (dark to light)', made.inverted === true);
page({ hasRow: true });
ok('a venue that already has a slide row on screen gets nothing', made.up.length === 0);
page({ later: true });
ok('a slide added while the picture was being sent: no second one', made.up.length === 1 && made.rows.length === 0 && made.saved === 0, JSON.stringify(made));
page({ venue: 'other' });
ok('a different venue picked meanwhile gets nothing', made.up.length === 0);
ok('saveLogo calls it only on the Worker\'s yes', /if\(r\.starter_slide\) starterSlide\(out\.dataUrl, forVenue\);/.test(B));
ok('no em dash in the new words', !/[—–]/.test(SS + WANT + CLAIM));
print(bad ? (ran + ' checks, ' + bad + ' failed') : ('ALL ' + ran + ' CHECKS PASSED'));   // the house pass line the gate reads (tools/passwording.py)
