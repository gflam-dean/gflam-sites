/* THE VENUE'S UPLOADED LOGO ON EVERY PLAYER PHONE'S HEADER (INBOX 1023, Dean 2 Dec 2026).

   Dean: the venue's REAL uploaded logo everywhere, the phone header included; its name as text only when it has
   none (the no-logo lockup, INBOX 201). The live phone at a venue WITH an uploaded logo showed the name.

   THE FAULT THIS SUITE EXISTS FOR. The three phone pages have drawn /join/info's logo_url since 20 Aug 2026, but the
   Worker half that sends it never shipped (57a9f853f, left on fix/audit-40), so no live phone ever got a logo. Every
   test that looked at the phone header stubbed /join/info BY HAND with a logo_url the live Worker never sent
   (tools/game-screens-fit-in-chrome.test.py), so they were green while every live phone showed the name.

   SO NOTHING HERE IS HAND-STUBBED. The answer each phone gets is made by the REAL handleJoinInfo in
   venueplay-backend/worker/venueplay-game.js (tools/rig-game-worker.js), reading a fake PostgREST holding the rows a
   live venue has (vp_venues, vp_venue_settings, vp_sessions, vp_venue_screen.logo_url as the account page stores it:
   a public URL in our venue-logos bucket). The pages are the REAL play.html, app/trivia/play.html and
   app/musical/play.html, with the real /app/vp-venuelogo.js they load, booted from the room code a punter scans.

   Run from the repo root:  jsc tools/test-phone-logo.js */
load('tools/rig-game-worker.js');
load('tools/rig-bingo-room.js');
var PASS = 0, FAILN = 0;
function check(name, cond, saw) {
  if (cond) { PASS++; print('  ok   ' + name); }
  else { FAILN++; print('  FAIL ' + name + (saw !== undefined ? '   saw: ' + JSON.stringify(saw) : '')); }
}
Date = function (v) { return arguments.length ? new _D(v) : new _D(NOWMS + NOW); };
Date.now = function () { return NOWMS + NOW; }; Date.parse = _D.parse; Date.UTC = _D.UTC; Date.prototype = _D.prototype;
drain = async function () { for (var r = 0; r < 6; r++) { for (var i = 0; i < 60; i++) await Promise.resolve(); pump(); } };
sha256Hex = async function (s) { return 'h-' + s; };
readJson = async function (req) { return (req && req._body) || {}; };

/* A table that will not answer (a storage or database blip), and every table read, by name. */
var DOWN_TABLE = null, READS = [], _rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url);
  if (u.indexOf('/rest/v1/') >= 0) READS.push(u.slice(u.indexOf('/rest/v1/') + 9).split('?')[0]);
  if (DOWN_TABLE && u.indexOf('/rest/v1/' + DOWN_TABLE) >= 0) return { ok: false, status: 503, json: async function () { return {}; }, text: async function () { return 'down'; }, headers: { get: function () { return null; } } };
  var res = await _rigFetch(url, opts);
  /* PostgREST answers ONLY the columns a read names (select=). The rig hands back whole rows, which would let a Worker that
     forgot to ask for logo_url still find one, so the screen row is cut down to what was asked for, as the real one is. */
  var sel = /[?&]select=([^&]*)/.exec(u);
  if (u.indexOf('/rest/v1/vp_venue_screen') >= 0 && sel) {
    var cols = decodeURIComponent(sel[1]).split(','), _j = res.json;
    res.json = async function () { var v = await _j.call(res); return Array.isArray(v) ? v.map(function (r) { var o = {}; cols.forEach(function (c) { if (c in r) o[c] = r[c]; }); return o; }) : v; };
  }
  return res;
};
function req(body, url) { return { _body: body, url: url || 'https://w/x', headers: { get: function () { return ''; } } }; }

var SLUG = 'your-local-test', VCODE = fnvVenueCode(SLUG), S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
/* The shape the account page stores (venueplay-api-FULL.js vpbOurLogoUrl: <SUPABASE_URL>/storage/v1/object/public/
   venue-logos/<venue id>/<file>). */
var LOGO = ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/' + VENUE + '/1764630000000-ab12cd.png';
var NAME = 'Your Local Test Hotel';
function world(fmt, logo) {
  TIMERS = []; for (var bn in BUS) BUS[bn].forEach(function (sub) { sub.live = false; }); BUS = {}; QUEUE = [];
  NOWMS += 600000; NOW = 0;
  DB = { vp_venues: [{ id: VENUE, name: NAME, slug: SLUG, status: 'active', join_code: VCODE, au_state: 'QLD', permits: null, broadcast_enforce: false, group_id: null }],
         vp_venue_groups: [], vp_venue_settings: [{ venue_id: VENUE, collect_first_name: true, collect_email: false }],
         vp_venue_signing_keys: [{ venue_id: VENUE, public_jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' } }],
         vp_sessions: [{ id: S1, venue_id: VENUE, status: 'lobby', join_code: VCODE, lobby_format: fmt, plan_cap_at_start: 100,
                         overage_approved: false, created_at: new Date().toISOString(), state_version: 1, paper: null, title: null }],
         vp_venue_screen: logo === undefined ? [] : [{ venue_id: VENUE, slug: SLUG, logo_url: logo, slides: [], raffle: null, events: [] }],
         vp_players: [], vp_games: [], vp_cards: [], vp_trivia_answers: [], vp_claims: [], vp_game_reports: [], vp_gaming_declarations: [],
         vp_music_games: [], vp_playlist_songs: [], vp_music_plays: [], vp_trivia_games: [], vp_questions: [], vp_captures: [], vp_player_captures: [] };
  /* ten minutes on: every Worker copy from the last night (4 s and 30 s) is out of date */
}

/* The Worker as a phone page sees it: every request to the REAL handler. */
async function worker(path, body) {
  var q = path.indexOf('?'), p = q < 0 ? path : path.slice(0, q);
  var rq = req(body || {}, 'https://game.test' + path);
  try {
    if (p === '/join/info') return await handleJoinInfo(rq, ENV, json);
    if (p === '/play/live') return await handlePlayLive(rq, ENV, json);
    if (p === '/join/known') return await handleJoinKnown(rq, ENV, json);
    if (p === '/venue/signing/public') return await handleSigningPublic(rq, ENV, json);
    return { status: 404, body: { error: 'not routed: ' + p } };
  } catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
function pageFetch() {
  return function (url, opts) {
    var path = String(url).replace(/^https?:\/\/[^\/]+/, ''), o = opts || {};
    var body = o.body ? JSON.parse(o.body) : {};
    return worker(path, body).then(function (r) {
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: function () { return Promise.resolve(r.body); } };
    });
  };
}
var phoneCrypto = { getRandomValues: fakeCrypto.getRandomValues,
  subtle: { importKey: function () { return Promise.resolve({}); }, verify: function () { return Promise.resolve(true); } } };
var SIGN = readFile('venueplay/app/vp-sign.js'), FOLLOW = readFile('venueplay/app/vp-follow.js'), VURL = readFile('venueplay/app/vp-venueurl.js');
var VLOGO = readFile('venueplay/app/vp-venuelogo.js');
var PAGES = [['venueplay/play.html', 'bingo90', 'bingo'], ['venueplay/app/trivia/play.html', 'trivia', 'trivia'], ['venueplay/app/musical/play.html', 'musical_bingo', 'musical bingo']];
/* each page really loads /app/vp-venuelogo.js (a script tag), so the suite does too, and says so if one stops */
PAGES.forEach(function (pg) { check(pg[0] + ' loads /app/vp-venuelogo.js', readFile(pg[0]).indexOf('<script src="/app/vp-venuelogo.js"></script>') >= 0); });
function bootPage(path, noLogoLib) {
  var dom = makeDom('?room=' + VCODE), sb = baseSandbox(dom, 'phone');
  dom.window.crypto = phoneCrypto; sb.crypto = phoneCrypto; sb.globalThis = dom.window;
  sb.fetch = pageFetch();
  ['VPSign', 'VPFollow', 'VPVenueURL', 'VPVenueLogo'].forEach(function (n) { Object.defineProperty(sb, n, { get: function () { return dom.window[n]; }, set: function (v) { dom.window[n] = v; }, configurable: true }); });
  var pre = SIGN + '\n' + (noLogoLib ? '' : VLOGO) + '\n' + (path === 'venueplay/play.html' ? VURL + '\n' : FOLLOW + '\n');
  var ex = runPage(pre + inlineScript(path), sb, ['P']);
  ex.dom = dom; ex.$ = function (id) { return dom.document.getElementById(id); };
  return ex;
}
function header(ph) {
  var img = ph.$('venueLogo'), nm = ph.$('hdrVenueName');
  return { src: img.src || '', logoShown: !img.classList.contains('hidden'), name: nm.textContent, nameShown: !nm.classList.contains('hidden') };
}

(async function () {
  print('part one: the real /join/info answer, made by the real Worker from the rows a venue with a logo has');
  world('bingo90', LOGO);
  var plain = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('a bingo phone (no ad:1) is sent the venue\'s uploaded logo', plain.logo_url === LOGO, plain.logo_url);
  var ad = (await worker('/join/info', { code: VCODE, ad: 1 })).body;
  check('a trivia or musical phone (ad:1) is sent the same logo with its slides', ad.logo_url === LOGO && Array.isArray(ad.slides), [ad.logo_url, ad.slides]);
  var again = (await worker('/join/info', { code: VCODE })).body;
  check('the next phone, answered from the Worker\'s copy, is sent it too', again.logo_url === LOGO, again.logo_url);
  check('nothing private rides with it: the answer names no slug, venue id or other screen data',
        !('slug' in plain) && !('venue_id' in plain) && !('venueId' in plain) && !('raffle' in plain) && JSON.stringify(plain).indexOf(VENUE + '"') < 0 && JSON.stringify(plain).indexOf(SLUG) < 0, Object.keys(plain));
  check('the join answer is otherwise intact (name, collect switches)', plain.venue_name === NAME && plain.collect && plain.collect.first_name === true, plain);
  world('bingo90', LOGO); READS = [];
  for (var i = 0; i < 5; i++) await worker('/join/info', { code: VCODE });
  check('a room of phones reads the logo\'s row once, not once a phone', READS.filter(function (t) { return t === 'vp_venue_screen'; }).length === 1, READS);

  world('bingo90', undefined);
  var none = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('a venue with no screen row is sent no logo (an empty logo_url), and its name', none.logo_url === '' && none.venue_name === NAME, none);
  world('bingo90', 'https://elsewhere.example/logo.png');
  var foreign = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('a logo address that is not our own storage is never handed to a phone', foreign.logo_url === '', foreign.logo_url);
  var lookalike = ENV.SUPABASE_URL.replace(/\.co$/, '.cx') + '/storage/v1/object/public/venue-logos/' + VENUE + '/1764630000000-ab12cd.png';
  world('bingo90', lookalike);
  var look = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('nor one on a look-alike host with our storage path (it must START with our own storage address)', lookalike.length === LOGO.length && look.logo_url === '', look.logo_url);
  world('bingo90', ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/' + VENUE + '/x"onerror=1.png');   /* no .. in it: the .. rule has its own cases below */
  var odd = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('nor one with odd characters in it, even in our bucket', odd.logo_url === '', odd.logo_url);
  /* review S1 (2 Dec 2026): a '..' path segment stays on our host but reaches ANOTHER bucket once the browser resolves it */
  world('bingo90', ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/../private/x.png');
  var dots = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('nor one that climbs out of the logo bucket with a .. segment (venue-logos/../private/x.png)', dots.logo_url === '', dots.logo_url);
  world('bingo90', ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/' + VENUE + '/..');
  var dots2 = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('nor one that ENDS in a .. segment (venue-logos/<id>/..)', dots2.logo_url === '', dots2.logo_url);
  var enc = ['%2e%2e', '%2E%2E', '%2e.'].map(function (e) {
    world('bingo90', ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/' + e + '/private/x.png');
    return worker('/join/info', { code: VCODE, fresh: 1 }).then(function (r) { return r.body.logo_url; });
  });
  var encOut = []; for (var ei = 0; ei < enc.length; ei++) encOut.push(await enc[ei]);
  check('nor one with an encoded .. (%2e%2e, %2E%2E, %2e.)', encOut.every(function (v) { return v === ''; }), encOut);
  world('bingo90', LOGO); DOWN_TABLE = 'vp_venue_screen';
  var down = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  DOWN_TABLE = null;
  check('a screen read that fails is no logo, and the phone still gets its whole join answer', down.logo_url === '' && down.venue_name === NAME && down.collect && down.collect.first_name === true, down);
  world('bingo90', LOGO);
  var badCode = (await worker('/join/info', { code: 'ZZZZZZ' })).body;
  check('a code nobody holds is sent no logo', !badCode.logo_url && badCode.exists === false, badCode);

  print('\npart two: the real phone pages, header by header');
  for (var k = 0; k < PAGES.length; k++) {
    var pg = PAGES[k];
    world(pg[1], LOGO);
    var ph = bootPage(pg[0]); await advance(3000);
    var h = header(ph);
    check(pg[2] + ' phone, venue WITH a logo: the header shows the uploaded file', h.src === LOGO && h.logoShown, h);
    check(pg[2] + ' phone, venue WITH a logo: the name is not typed beside it (the logo wins, never both)', !h.nameShown, h);
    /* the picture will not load (a deleted file): the name comes back and the broken picture is not tried again */
    var img = ph.$('venueLogo');
    (img._on.error || []).forEach(function (f) { f.call(img, { type: 'error' }); });
    var he = header(ph);
    check(pg[2] + ' phone, a logo that fails to load: the header falls back to the venue\'s name', !he.logoShown && he.nameShown && he.name === NAME, he);
    await advance(20000);
    var he2 = header(ph);
    check(pg[2] + ' phone, and the next polls do not bring the broken picture back', !he2.logoShown && he2.nameShown && he2.name === NAME, he2);

    world(pg[1], undefined);
    var ph2 = bootPage(pg[0]); await advance(3000);
    var h2 = header(ph2);
    check(pg[2] + ' phone, venue with NO logo: its name as text, no picture', !h2.logoShown && h2.nameShown && h2.name === NAME, h2);

    world(pg[1], LOGO); DOWN_TABLE = 'vp_venue_screen';
    var ph3 = bootPage(pg[0]); await advance(3000);
    DOWN_TABLE = null;
    var h3 = header(ph3);
    check(pg[2] + ' phone, the logo read fails: the name shows and the page still reaches its join screen', !h3.logoShown && h3.nameShown && h3.name === NAME && !!ph3.P && ph3.P.room === VCODE, [h3, ph3.P && ph3.P.room]);

    /* review S3: vp-venuelogo.js never arrived (a stale cache), so phoneHeader throws: the page's catch puts the NAME up */
    world(pg[1], LOGO);
    var ph4 = bootPage(pg[0], true); await advance(3000);
    var h4 = header(ph4);
    check(pg[2] + ' phone, the logo script never arrived: the header shows the venue\'s name, never blank', !h4.logoShown && h4.nameShown && h4.name === NAME, h4);
  }

  print('\npart three: VPVenueLogo.phoneHeader on its own (the one copy every phone uses)');
  var dom = makeDom('');
  (new Function('window', 'document', VLOGO))(dom.window, dom.document);
  var V = dom.window.VPVenueLogo;
  var im = dom.document.createElement('img'), nm = dom.document.createElement('span');
  V.phoneHeader(im, nm, 'javascript:alert(1)', 'The Pub');
  check('an address that is not https (or a path on our own site) is treated as no logo', im.classList.contains('hidden') && !nm.classList.contains('hidden') && nm.textContent === 'The Pub' && !im.src, [im.src, nm.textContent]);
  var im2 = dom.document.createElement('img'), nm2 = dom.document.createElement('span');
  V.phoneHeader(im2, nm2, LOGO, 'The Pub');
  (im2._on.error || []).forEach(function (f) { f.call(im2, { type: 'error' }); });
  V.phoneHeader(im2, nm2, LOGO, 'The Pub');
  check('the header drawn again (a later /join/info) with the logo that failed: still the name, the broken picture not tried again', im2.classList.contains('hidden') && !nm2.classList.contains('hidden') && nm2.textContent === 'The Pub', [im2.classList.contains('hidden'), nm2.classList.contains('hidden')]);
  var NEWLOGO = LOGO.replace('ab12cd', 'ef34gh');
  V.phoneHeader(im2, nm2, NEWLOGO, 'The Pub');
  check('a NEW logo the venue uploads after that is shown', im2.src === NEWLOGO && !im2.classList.contains('hidden') && nm2.classList.contains('hidden'), im2.src);
  V.phoneHeader(null, nm, LOGO, 'The Pub');
  check('no header picture element at all never throws', true);
  V.phoneHeader(im, null, LOGO, 'The Pub');
  check('no name element at all never throws, and the logo still shows', im.src === LOGO && !im.classList.contains('hidden'), im.src);
  var im5 = dom.document.createElement('img'), nm5 = dom.document.createElement('span');
  V.phoneHeader(im5, nm5, LOGO, ' The Pub ');
  check('the header picture is named for a screen reader (alt = the venue\'s name, since the name text is hidden)', im5.alt === 'The Pub', im5.alt);

  print('\npart four: a phone in LIGHT mode (the player\'s switch: the header goes almost white)');
  /* the browser parts readTone needs, faked: a CORS copy of the picture, a canvas that hands back its pixels (or throws,
     as a tainted canvas does), and the observer that sees body.light change. PIX = each file's one colour. */
  var PIX = {}, TAINTED = {}, OBS = [];
  function lightDom() {
    var D = makeDom(''), W = D.window, mk = D.document.createElement;
    W.Image = function () { var me = this, src = ''; Object.defineProperty(me, 'src', { get: function () { return src; }, set: function (v) { src = v; me.naturalWidth = 200; me.naturalHeight = 100; if (me.onload) me.onload(); } }); };
    D.document.createElement = function (t) {
      var n = mk();
      if (t === 'canvas') n.getContext = function () { var drawn = ''; return { drawImage: function (p) { drawn = p.src; },
        getImageData: function (x, y, cw, ch) { if (TAINTED[drawn]) throw new Error('SecurityError: tainted'); var c = PIX[drawn] || [0, 0, 0, 0], a = [], n = cw * ch; if (c.mix) { var cut = Math.round(n * c.mix[0]), lo = c.mix[1], hi = c.mix[2]; for (var q = 0; q < n; q++) { var m = q < cut ? lo : hi; a.push(m[0], m[1], m[2], m[3]); } return { data: a }; } for (var q2 = 0; q2 < n; q2++) a.push(c[0], c[1], c[2], c[3]); return { data: a }; } }; };
      return n;
    };
    W.MutationObserver = function (cb) { this.observe = function (t, o) { OBS.push({ cb: cb, t: t, o: o }); }; };
    (new Function('window', 'document', VLOGO))(W, D.document);
    return D;
  }
  function flip(D, on) { D.document.body.classList.toggle('light', on); OBS.forEach(function (o) { if (o.t === D.document.body) o.cb([{ attributeName: 'class' }]); }); }
  function shown(D, url, name) {
    var i = D.document.createElement('img'), n = D.document.createElement('span');
    D.window.VPVenueLogo.phoneHeader(i, n, url, name || 'The Pub');
    i.complete = true; i.naturalWidth = 200; i.naturalHeight = 100;
    (i._on.load || []).forEach(function (f) { f.call(i, { type: 'load' }); });
    return { img: i, name: n, plate: i.getAttribute('data-backing'), bg: i.style.background };
  }
  var WHITE = LOGO.replace('ab12cd', 'white1'), BLACK = LOGO.replace('ab12cd', 'black1'), RED = LOGO.replace('ab12cd', 'red001'), TAINT = LOGO.replace('ab12cd', 'taint1');
  /* a MIXED logo: mix = [share of the pixels that are the first colour, first colour, second colour]. Tugun's crest is white
     ribbons with black lettering: lightShare 0.83 on the live file (vp-venuelogo.js lightShare note), so it must get the dark plate
     on a light phone; a logo only 0.4 white (the rest red) must NOT (0.4 is between the 0.3 and the 0.5 a wrong cut-off would use). */
  var TUGUN = LOGO.replace('ab12cd', 'tugun1'), TUGUN6 = LOGO.replace('ab12cd', 'tugun6'), MOSTLYRED = LOGO.replace('ab12cd', 'red4w1');
  PIX[TUGUN] = { mix: [0.83, [255, 255, 255, 255], [10, 10, 12, 255]] }; PIX[TUGUN6] = { mix: [0.6, [255, 255, 255, 255], [10, 10, 12, 255]] };
  PIX[MOSTLYRED] = { mix: [0.4, [255, 255, 255, 255], [220, 30, 40, 255]] };
  PIX[WHITE] = [255, 255, 255, 255]; PIX[BLACK] = [10, 10, 12, 255]; PIX[RED] = [220, 30, 40, 255]; TAINTED[TAINT] = true;
  var DL = lightDom(); DL.document.body.classList.add('light');
  var wl = shown(DL, WHITE);
  check('light phone, a WHITE logo (black ink recoloured on upload): it sits on a dark plate, so the header is not blank', wl.plate === 'dark' && wl.bg === DL.window.VPVenueLogo.PLATES.dark && !wl.img.classList.contains('hidden'), [wl.plate, wl.bg]);
  var bl = shown(DL, BLACK);
  check('light phone, a DARK logo: no plate (it shows on the light header as it is)', bl.plate === '0' && !bl.bg, [bl.plate, bl.bg]);
  var rl = shown(DL, RED);
  check('light phone, a red logo: no plate', rl.plate === '0', rl.plate);
  var tl = shown(DL, TAINT);
  check('light phone, a logo whose colours cannot be read (a tainted canvas): a mid-grey plate both white and black ink show on, never a blank header', tl.plate === 'grey' && tl.bg === DL.window.VPVenueLogo.PLATES.grey, [tl.plate, tl.bg]);

  var tg = shown(DL, TUGUN), tg6 = shown(DL, TUGUN6), mr = shown(DL, MOSTLYRED);
  check('light phone, a Tugun-like crest (83% near white, black lettering): the dark plate (pins the 0.5 cut-off from above)', tg.plate === 'dark' && tg6.plate === 'dark', [tg.plate, tg6.plate]);
  check('light phone, a logo only 40% near white: no plate (pins the 0.5 cut-off from below)', mr.plate === '0', mr.plate);

  OBS = [];
  var DD = lightDom();
  var wd = shown(DD, WHITE), bd = shown(DD, BLACK), td = shown(DD, TAINT);
  check('DARK phone exactly as before: a white logo no plate, a black logo the pale plate (a READABLE dark logo keeps its recolour-to-white plate)', wd.plate === '0' && bd.plate === '1' && bd.img.style.background === 'rgba(255,255,255,.8)', [wd.plate, bd.plate]);
  check('DARK phone, a logo whose colours cannot be read (a tainted canvas): the same mid-grey plate as light mode, so a black logo the venue uploaded itself never vanishes', td.plate === 'grey' && td.bg === DD.window.VPVenueLogo.PLATES.grey, [td.plate, td.bg]);
  flip(DD, true);
  check('the player flips to light mode: the white logo gets its dark plate and the black one loses the pale plate, with no new read',
        wd.img.getAttribute('data-backing') === 'dark' && bd.img.getAttribute('data-backing') === '0' && td.img.getAttribute('data-backing') === 'grey',
        [wd.img.getAttribute('data-backing'), bd.img.getAttribute('data-backing'), td.img.getAttribute('data-backing')]);
  flip(DD, false);
  check('and back to dark: exactly the dark phone again (the unreadable logo keeps its grey plate)', wd.img.getAttribute('data-backing') === '0' && bd.img.getAttribute('data-backing') === '1' && td.img.getAttribute('data-backing') === 'grey' && !wd.img.style.background,
        [wd.img.getAttribute('data-backing'), bd.img.getAttribute('data-backing')]);

  print('\n' + PASS + ' of ' + (PASS + FAILN) + ' checks passed');
  if (FAILN) throw new Error(FAILN + ' phone logo checks failed');
})().catch(function (e) { print('CRASH ' + e + ' ' + (e && e.stack || '')); throw e; });
