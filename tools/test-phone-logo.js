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
function bootPage(path) {
  var dom = makeDom('?room=' + VCODE), sb = baseSandbox(dom, 'phone');
  dom.window.crypto = phoneCrypto; sb.crypto = phoneCrypto; sb.globalThis = dom.window;
  sb.fetch = pageFetch();
  ['VPSign', 'VPFollow', 'VPVenueURL', 'VPVenueLogo'].forEach(function (n) { Object.defineProperty(sb, n, { get: function () { return dom.window[n]; }, set: function (v) { dom.window[n] = v; }, configurable: true }); });
  var pre = SIGN + '\n' + VLOGO + '\n' + (path === 'venueplay/play.html' ? VURL + '\n' : FOLLOW + '\n');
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
  world('bingo90', ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/../x"onerror=1.png');
  var odd = (await worker('/join/info', { code: VCODE, fresh: 1 })).body;
  check('nor one with odd characters in it, even in our bucket', odd.logo_url === '', odd.logo_url);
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

  print('\n' + PASS + ' of ' + (PASS + FAILN) + ' checks passed');
  if (FAILN) throw new Error(FAILN + ' phone logo checks failed');
})().catch(function (e) { print('CRASH ' + e + ' ' + (e && e.stack || '')); throw e; });
