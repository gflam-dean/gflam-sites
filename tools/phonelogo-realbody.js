/* THE REAL /join/info AND /screen ANSWERS, FOR tools/phonelogo.test.py (INBOX 1024 MUST 2, 2 Dec 2026).

   Not a suite (no test- prefix, no .test. in the name): phonelogo.test.py runs it under jsc and reads the one line it
   prints. It loads the REAL venueplay-game.js through tools/rig-game-worker.js (fake PostgREST, no network: jsc has
   no fetch of its own) and calls the REAL handlers the way a phone and a TV do, for a venue whose screen row holds an
   uploaded logo, the way tools/test-phone-logo.js does. So the stub answers in tools/phonelogo.py are compared against
   what the Worker in THIS tree really sends, through every function on the path (handleJoinInfo -> joinInfoLookup ->
   joinInfoWithLogo / joinInfoWithSlides), not a text slice of one of them.

   Run from the repo root:  jsc tools/phonelogo-realbody.js     prints  @@{"plain":...,"ad":...,"none":...,"screen":...}
*/
load('tools/rig-game-worker.js');
load('tools/rig-bingo-room.js');
Date = function (v) { return arguments.length ? new _D(v) : new _D(NOWMS + NOW); };
Date.now = function () { return NOWMS + NOW; }; Date.parse = _D.parse; Date.UTC = _D.UTC; Date.prototype = _D.prototype;
sha256Hex = async function (s) { return 'h-' + s; };
readJson = async function (req) { return (req && req._body) || {}; };
/* PostgREST answers only the columns a read names (select=); the rig hands back whole rows, so cut the screen row down,
   as the real one is (a Worker that forgot to ask for logo_url must not find one here). */
var _rigFetch = fetch;
fetch = async function (url, opts) {
  var u = String(url), res = await _rigFetch(url, opts), sel = /[?&]select=([^&]*)/.exec(u);
  if (u.indexOf('/rest/v1/vp_venue_screen') >= 0 && sel) {
    var cols = decodeURIComponent(sel[1]).split(','), _j = res.json;
    res.json = async function () { var v = await _j.call(res); return Array.isArray(v) ? v.map(function (r) { var o = {}; cols.forEach(function (c) { if (c in r) o[c] = r[c]; }); return o; }) : v; };
  }
  return res;
};
function req(body, url) { return { _body: body, url: url || 'https://w/x', method: body ? 'POST' : 'GET', headers: { get: function () { return ''; } } }; }
var SLUG = 'your-local-test', VCODE = fnvVenueCode(SLUG), S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
var LOGO = ENV.SUPABASE_URL + '/storage/v1/object/public/venue-logos/' + VENUE + '/1764630000000-ab12cd.png';
function world(logo) {
  NOWMS += 600000; NOW = 0;   // ten minutes on: every Worker copy (4 s and 30 s) from the last call is out of date
  DB = { vp_venues: [{ id: VENUE, name: 'Your Local', slug: SLUG, status: 'active', join_code: VCODE, au_state: 'QLD', permits: null, broadcast_enforce: false, group_id: null }],
         vp_venue_groups: [], vp_venue_settings: [{ venue_id: VENUE, collect_first_name: true, collect_email: false }],
         vp_sessions: [{ id: S1, venue_id: VENUE, status: 'lobby', join_code: VCODE, lobby_format: 'bingo90', plan_cap_at_start: 100,
                         overage_approved: false, created_at: new Date().toISOString(), state_version: 1, paper: null, title: null }],
         vp_venue_screen: logo === undefined ? [] : [{ venue_id: VENUE, slug: SLUG, logo_url: logo, slides: [], raffle: null, events: [] }],
         vp_players: [], vp_games: [], vp_cards: [], vp_trivia_answers: [], vp_claims: [], vp_music_games: [], vp_trivia_games: [] };
}
async function call(fn, body, url) {
  try { var r = await fn(req(body, url), ENV, json); return { status: r.status, body: r.body }; }
  catch (e) { return { status: (e && e.status) || 500, error: String(e && e.message) }; }
}
(async function () {
  var out = { logo: LOGO };
  world(LOGO);
  out.plain = await call(handleJoinInfo, { code: VCODE, fresh: 1 });
  out.ad = await call(handleJoinInfo, { code: VCODE, ad: 1, fresh: 1 });
  out.screen = await call(handleScreen, null, 'https://game.test/screen?venue=' + SLUG);
  world(undefined);
  out.none = await call(handleJoinInfo, { code: VCODE, fresh: 1 });
  print('@@' + JSON.stringify(out));
})().catch(function (e) { print('@@' + JSON.stringify({ error: 'CRASH ' + e })); });
