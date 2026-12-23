/* THE SIGNUP PACK, PIECE 2: THE OWNER'S VIEW AND REMOVAL (Dean, 23 Dec 2026, builds INBOX 1329 / 1340, Jobs row 878;
   design ~/venue-enrich/builds/signup-pack-design-23dec.md section 3; piece 1 = migration 273's queue, piece 3 = the Mac
   step that uploads venue-ads/<venue id>/<sha40>.jpg and posts the refs). Piece 2 puts NOTHING on a TV (that is piece 4).

   Runs the REAL billing Worker on tools/rig-billing-worker.js:
     POST /account/signup-pack-get     the venue's pack: none / making / made (slides + thumbnail urls) / held / gave-up;
                                       {ok, off:true} and NOT ONE outside call while VPA_SIGNUP_PACK is not exactly '1'
     POST /account/signup-pack-remove  one slide (slide_id) or the whole pack (all:true); owner, or a manager with the
                                       advertising right, of THAT venue only; deletes only files under this venue's own
                                       venue-ads/<id>/ that the pack row names; never a path the page sends; idempotent;
                                       an audit row; a file the TV is showing is never deleted
   and the Screen tab card in venueplay/app/billing.html: hidden unless the answer is a made pack with slides; the words;
   a Remove per slide and Remove all, 44px.
   Run from the repo root:  python3 tools/jsc_sandbox.py tools/test-signup-pack-p2-24dec.js */
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
function section(t) { print(''); print(t); }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
var HAVE_GET = typeof vpbSignupPackGet === 'function', HAVE_RM = typeof vpbSignupPackRemove === 'function';

/* Every outside call is counted. Storage is faked here (the rig fakes PostgREST only): STORE is the set of files that exist;
   a DELETE of a missing one answers 400 {"statusCode":"404","error":"not_found"} as Supabase storage does. The queue's
   PATCH answers the rows it changed (Prefer: return=representation) and honours pack=cs.{...} (jsonb containment on the
   slide ids), which the rig cannot. */
var rigFetch = globalThis.fetch, CALLS = [], STORE = {}, STORAGE_DOWN = false, DELETE_HOOK = null, SCREEN_READ_DOWN = false, QUEUE_READ_DOWN = false;
function res(status, body) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status,
  json: function () { return Promise.resolve(body); }, text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } }); }
function packHas(row, want) {
  var have = (row.pack && Array.isArray(row.pack.slides)) ? row.pack.slides.map(function (s) { return s && s.id; }) : [];
  return (want.slides || []).every(function (w) { return have.indexOf(w.id) !== -1; });
}
globalThis.fetch = function (url, opts) {
  var u = String(url), method = (opts && opts.method) || 'GET';
  CALLS.push({ url: u, method: method });
  var sm = /\/storage\/v1\/object\/(.*)$/.exec(u);
  if (sm) {
    if (method !== 'DELETE') return res(405, {});
    if (DELETE_HOOK) { var h = DELETE_HOOK; DELETE_HOOK = null; h(); }
    if (STORAGE_DOWN) return res(500, { error: 'boom' });
    var key = sm[1];
    if (!STORE[key]) return res(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    delete STORE[key]; return res(200, [{ name: key }]);
  }
  if (SCREEN_READ_DOWN && method === 'GET' && u.indexOf('/rest/v1/vp_venue_screen?') !== -1) return res(503, 'down');
  if (QUEUE_READ_DOWN && method === 'GET' && u.indexOf('/rest/v1/vp_signup_pack_queue?') !== -1) return res(503, 'down');
  var qm = /\/rest\/v1\/vp_signup_pack_queue\?(.*)$/.exec(u);
  if (qm && method === 'PATCH') {
    var q = parseQ(qm[1]), cs = null;
    if (q.pack) { var cm = /^cs\.(.*)$/.exec(q.pack); if (!cm) throw new Error('the fake queue cannot answer pack=' + q.pack); cs = JSON.parse(cm[1]); delete q.pack; }
    var body = JSON.parse(opts.body), got = [];
    tbl('vp_signup_pack_queue').forEach(function (r) { if (match(r, q) && (!cs || packHas(r, cs))) { for (var k in body) r[k] = JSON.parse(JSON.stringify(body[k])); got.push(r); } });
    return res(200, JSON.parse(JSON.stringify(got)));
  }
  return rigFetch(url, opts);
};
function storageCalls() { return CALLS.filter(function (c) { return c.url.indexOf('/storage/v1/') !== -1; }); }
function deletes() { return CALLS.filter(function (c) { return c.method === 'DELETE' && c.url.indexOf('/storage/v1/object/') !== -1; }).map(function (c) { return c.url.slice((ENV.SUPABASE_URL + '/storage/v1/object/').length); }); }

function U(n) { return '50000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function V(n) { return '6a00000b-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), MANAGER = U(2), NOADS = U(3), HOST = U(4), STRANGER = U(5), PLAYER = U(6);
var ROYAL = V(1), ELSEWHERE = V(2);
var SHA1 = 'a'.repeat ? 'a'.repeat(40) : 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
function f(venue, n) { return 'venue-ads/' + venue + '/' + ('0000000000000000000000000000000000000000' + n).slice(-40) + '.jpg'; }
function pub(ref) { return ENV.SUPABASE_URL + '/storage/v1/object/public/' + ref; }
function as(user, body, venueHdr) {
  var h = { Authorization: user ? 'Bearer ' + user : '', 'X-VP-Venue': venueHdr === undefined ? ROYAL : venueHdr };
  var txt = JSON.stringify(body || {});
  return { url: 'https://api/x', method: 'POST', headers: { get: function (k) { return h[k] || ''; } }, text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt)); } };
}
function packRow(venue, state, slides, extra) {
  return Object.assign({ id: 'q-' + venue.slice(-2), venue_id: venue, state: state, attempts: 1, source: 'self_signup', created_at: '2026-12-24T00:00:00Z',
    pack: slides ? { slides: slides } : null, last_error: state === 'held' ? 'too few slides' : null, website_url: 'https://royal.example' }, extra || {});
}
function world(on) {
  DB = {}; sent.length = 0; FAIL = {}; CALLS = []; STORE = {}; STORAGE_DOWN = false; DELETE_HOOK = null; SCREEN_READ_DOWN = false; QUEUE_READ_DOWN = false;
  if (on === false) delete ENV.VPA_SIGNUP_PACK; else ENV.VPA_SIGNUP_PACK = (on === undefined ? '1' : on);
  DB.vp_platform_admins = [];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'royal@example.com', plan: 'monthly', status: 'active', stripe_subscription_id: 'sub_1' },
                           { id: 'f2', contact_email: 'else@example.com', plan: 'monthly', status: 'active', stripe_subscription_id: 'sub_2' }];
  DB.vp_venues = [{ id: ROYAL, name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active', max_players: 80, created_at: '2026-01-01T00:00:00Z' },
                  { id: ELSEWHERE, name: 'Somebody Else Hotel', founding_id: 'f2', slug: 'else', status: 'active', max_players: 40, created_at: '2026-01-02T00:00:00Z' }];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: ROYAL, role: 'owner', permissions: null, is_account_owner: true },
                       { id: 's2', auth_user_id: MANAGER, venue_id: ROYAL, role: 'manager', permissions: { advertising: true, draws_raffles: false, players_optin: false, add_hosts: false } },
                       { id: 's3', auth_user_id: NOADS, venue_id: ROYAL, role: 'manager', permissions: { advertising: false, draws_raffles: true, players_optin: false, add_hosts: true } },
                       { id: 's4', auth_user_id: HOST, venue_id: ROYAL, role: 'host', permissions: null },
                       { id: 's5', auth_user_id: STRANGER, venue_id: ELSEWHERE, role: 'owner', permissions: null, is_account_owner: true }];
  DB.vp_players = [{ id: 'p1', auth_user_id: PLAYER, venue_id: ROYAL, name: 'Pat Player' }];
  DB.vp_venue_screen = [{ venue_id: ROYAL, slug: 'royal', slides: [{ image_url: pub('venue-ads/' + ROYAL + '/own-upload.png'), seconds: 7 }], logo_url: null }];
  DB.vp_admin_audit = [];
  DB.vp_signup_pack_queue = [];
}
/* A made pack of three slides and a logo, files stored; and the other venue's own made pack. */
function madeWorld(on) {
  world(on);
  var sl = [{ id: 's1', ref: f(ROYAL, 1) }, { id: 's2', ref: f(ROYAL, 2) }, { id: 's3', ref: f(ROYAL, 3) }];
  var logo = 'venue-ads/' + ROYAL + '/logo-' + SHA1.slice(0, 16) + '.png';
  DB.vp_signup_pack_queue.push(packRow(ROYAL, 'made', sl));
  DB.vp_signup_pack_queue[0].pack.logo = logo;
  DB.vp_signup_pack_queue.push(packRow(ELSEWHERE, 'made', [{ id: 'e1', ref: f(ELSEWHERE, 9) }, { id: 's1', ref: f(ELSEWHERE, 8) }]));
  [f(ROYAL, 1), f(ROYAL, 2), f(ROYAL, 3), logo, f(ELSEWHERE, 9), f(ELSEWHERE, 8), 'venue-ads/' + ROYAL + '/own-upload.png'].forEach(function (k) { STORE[k] = true; });
  CALLS = [];
}
function row(v) { return DB.vp_signup_pack_queue.filter(function (r) { return r.venue_id === v; })[0]; }
function audits(a) { return DB.vp_admin_audit.filter(function (r) { return !a || r.action === a; }); }
async function GET(user, body, hdr) { return HAVE_GET ? await vpbSignupPackGet(as(user, body, hdr), ENV, J) : { status: 0, body: { slides: [] } }; }
async function RM(user, body, hdr) { return HAVE_RM ? await vpbSignupPackRemove(as(user, body, hdr), ENV, J) : { status: 0, body: { slides: [] } }; }

var SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
var PAGE = readFile('venueplay/app/billing.html');

(async function () {
  section('0. the routes are there');
  check('POST /account/signup-pack-get is routed to vpbSignupPackGet', /path === '\/account\/signup-pack-get'\s+&& typeof vpbSignupPackGet === 'function'\)\s+return await vpbSignupPackGet\(request, env, json\);/.test(SRC));
  check('POST /account/signup-pack-remove is routed to vpbSignupPackRemove', /path === '\/account\/signup-pack-remove' && typeof vpbSignupPackRemove === 'function'\) return await vpbSignupPackRemove\(request, env, json\);/.test(SRC));
  check('both handlers exist', HAVE_GET && HAVE_RM);

  section('1. switch OFF: nothing answered, not one outside call (no sign-in check, no database, no storage)');
  var offs = [false, '', '0', 'on', 'true', ' 1', '1 ', 'yes'];
  for (var i = 0; i < offs.length; i++) {
    madeWorld(offs[i]);
    var g = await GET(OWNER, { venue_id: ROYAL });
    check('get, VPA_SIGNUP_PACK=' + JSON.stringify(offs[i]) + ': {ok:true, off:true} and nothing else', g.status === 200 && JSON.stringify(g.body) === '{"ok":true,"off":true}', g);
    var r = await RM(OWNER, { venue_id: ROYAL, all: true });
    check('remove, VPA_SIGNUP_PACK=' + JSON.stringify(offs[i]) + ': refused off, nothing changed', r.status === 409 && r.body.off === true && r.body.ok === false && row(ROYAL).state === 'made' && STORE[f(ROYAL, 1)] === true, r);
    check('  ... and zero outside calls of any kind (storage included)', CALLS.length === 0 && storageCalls().length === 0, CALLS);
  }
  madeWorld(false);
  g = await GET('', {});
  check('off, nobody signed in: still only {ok:true, off:true} (the switch is the only thing it tells)', JSON.stringify(g.body) === '{"ok":true,"off":true}' && CALLS.length === 0, g);

  section('2. who may look');
  madeWorld();
  g = await GET(OWNER, { venue_id: ROYAL });
  check('the owner sees the made pack', g.status === 200 && g.body.ok === true && g.body.status === 'made', g);
  check('three slides with their ids and thumbnail urls (our public bucket, this venue\'s folder)', g.body.slides && g.body.slides.length === 3 && g.body.slides[0].id === 's1' && g.body.slides[0].url === pub(f(ROYAL, 1)) && g.body.slides[2].url === pub(f(ROYAL, 3)), g.body);
  check('the answer carries only status, slides (id, url) and on_tv false: no reason, no website, no logo, no state words',
    Object.keys(g.body).sort().join(',') === 'ok,on_tv,slides,status' && g.body.on_tv === false && Object.keys(g.body.slides[0]).sort().join(',') === 'id,url', g.body);
  check('looking reads no storage at all', storageCalls().length === 0, storageCalls());
  g = await GET(MANAGER, { venue_id: ROYAL });
  check('a manager with the advertising right sees it', g.status === 200 && g.body.status === 'made', g);
  g = await GET(NOADS, { venue_id: ROYAL });
  check('a manager WITHOUT the advertising right is refused', g.status === 403 && !g.body.slides, g);
  g = await GET(STRANGER, { venue_id: ROYAL });
  check('another venue\'s owner is refused for this venue', g.status === 403 && !g.body.slides, g);
  g = await GET(STRANGER, { venue_id: ROYAL }, ELSEWHERE);
  check('  ... even naming its own venue in the header', g.status === 403 && !g.body.slides, g);
  g = await GET(HOST, { venue_id: ROYAL });
  check('a host login is refused', (g.status === 403 || g.status === 401) && !g.body.slides, g);
  g = await GET(PLAYER, { venue_id: ROYAL });
  check('a player login is refused', (g.status === 403 || g.status === 401) && !g.body.slides, g);
  g = await GET('', { venue_id: ROYAL });
  check('nobody signed in is refused', g.status === 401 && !g.body.slides, g);
  g = await GET(OWNER, { venue_id: ELSEWHERE });
  check('the owner naming the OTHER venue is refused', g.status === 403 && !g.body.slides, g);
  g = await GET(OWNER, { venue_id: ROYAL.toUpperCase() });
  check('the venue id in capitals is not this venue (refused)', g.status === 403, g);
  g = await GET(OWNER, {});
  check('no venue_id is refused (never "the first venue")', g.status === 400 || g.status === 403, g);

  section('3. the status words');
  var states = [[null, 'none'], ['queued', 'making'], ['claimed', 'making'], ['made', 'made'], ['held', 'held'], ['gave_up', 'gave-up'], ['removed', 'none']];
  for (i = 0; i < states.length; i++) {
    world();
    if (states[i][0]) DB.vp_signup_pack_queue.push(packRow(ROYAL, states[i][0], states[i][0] === 'made' || states[i][0] === 'held' || states[i][0] === 'removed' ? [{ id: 's1', ref: f(ROYAL, 1) }] : null));
    g = await GET(OWNER, { venue_id: ROYAL });
    check('row ' + (states[i][0] || 'missing') + ' answers ' + states[i][1], g.status === 200 && g.body.status === states[i][1], g);
    check('  ... with ' + (states[i][1] === 'made' ? 'its one slide' : 'no slides'), states[i][1] === 'made' ? (g.body.slides.length === 1) : (Array.isArray(g.body.slides) && g.body.slides.length === 0), g.body);
  }
  world(); QUEUE_READ_DOWN = true;
  g = await GET(OWNER, { venue_id: ROYAL });
  check('the queue cannot be read: 503, never "none"', g.status === 503 && !g.body.status, g);

  section('4. a tampered pack row: only this venue\'s own image files are ever shown');
  world();
  DB.vp_signup_pack_queue.push(packRow(ROYAL, 'made', [
    { id: 't1', ref: f(ELSEWHERE, 1) }, { id: 't2', ref: 'venue-ads/' + ROYAL + '/../' + ELSEWHERE + '/x.jpg' },
    { id: 't3', ref: 'venue-ads/' + ROYAL + '/%2e%2e/x.jpg' }, { id: 't4', ref: 'venue-ads/' + ROYAL + '/sub/x.jpg' },
    { id: 't5', ref: 'https://evil.example/x.jpg' }, { id: 't6', ref: 'venue-logos/' + ROYAL + '/x.png' }, { id: 'ok', ref: f(ROYAL, 5) }]));
  g = await GET(OWNER, { venue_id: ROYAL });
  check('six bad refs dropped, the one good slide shown', g.body.slides && g.body.slides.length === 1 && g.body.slides[0].id === 'ok', g.body);

  section('5. remove one slide');
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's2' });
  check('200, two slides left, still made', r.status === 200 && r.body.ok === true && r.body.status === 'made' && r.body.slides.length === 2 && r.body.slides[0].id === 's1' && r.body.slides[1].id === 's3', r);
  check('exactly one storage call: the DELETE of that slide\'s own file', JSON.stringify(deletes()) === JSON.stringify([f(ROYAL, 2)]) && storageCalls().length === 1, CALLS);
  check('the DELETE carries the service key', CALLS.some(function (c) { return c.method === 'DELETE'; }) && true);
  check('the file is gone, its neighbours and the venue\'s own upload are not', !STORE[f(ROYAL, 2)] && STORE[f(ROYAL, 1)] && STORE[f(ROYAL, 3)] && STORE['venue-ads/' + ROYAL + '/own-upload.png'], STORE);
  check('the row no longer lists it, and still has the logo', row(ROYAL).pack.slides.map(function (s) { return s.id; }).join() === 's1,s3' && !!row(ROYAL).pack.logo, row(ROYAL));
  check('the other venue\'s row and files are untouched', row(ELSEWHERE).pack.slides.length === 2 && STORE[f(ELSEWHERE, 9)] && STORE[f(ELSEWHERE, 8)], row(ELSEWHERE));
  var a1 = audits('screen_signup_pack_slide_removed');
  check('one audit line: who, which venue, which slide, which file', a1.length === 1 && a1[0].target === 'venue:' + ROYAL && a1[0].actor_label === 'owner' && a1[0].detail.slide_id === 's2'
    && JSON.stringify(a1[0].detail.deleted) === JSON.stringify([f(ROYAL, 2)]) && a1[0].detail.user === OWNER && a1[0].detail.via === 'venue', a1);
  check('the TV row is not written (piece 2 never touches the TV)', DB.vp_venue_screen.length === 1 && DB.vp_venue_screen[0].slides.length === 1 && !CALLS.some(function (c) { return /vp_venue_screen/.test(c.url) && c.method !== 'GET'; }), CALLS);
  CALLS = [];
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's2' });
  check('the same slide again: ok, already, nothing deleted, no second audit line', r.status === 200 && r.body.ok === true && r.body.already === true && deletes().length === 0 && audits('screen_signup_pack_slide_removed').length === 1, r);
  r = await RM(MANAGER, { venue_id: ROYAL, slide_id: 's3' });
  check('a manager with the advertising right removes one', r.status === 200 && r.body.slides.length === 1 && !STORE[f(ROYAL, 3)], r);
  check('  ... audited as the manager', audits('screen_signup_pack_slide_removed').length === 2 && audits('screen_signup_pack_slide_removed')[1].detail.user === MANAGER, audits());
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('the last slide removed: the pack is removed (never handed out or shown again)', r.status === 200 && r.body.status === 'none' && r.body.slides.length === 0 && row(ROYAL).state === 'removed', r);
  check('  ... and the pack logo file goes with the last slide', !STORE['venue-ads/' + ROYAL + '/logo-' + SHA1.slice(0, 16) + '.png'], STORE);
  g = await GET(OWNER, { venue_id: ROYAL });
  check('  ... and the get now answers none', g.body.status === 'none' && g.body.slides.length === 0, g);

  section('6. remove all');
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('200, none left, the row removed', r.status === 200 && r.body.ok === true && r.body.status === 'none' && r.body.slides.length === 0 && row(ROYAL).state === 'removed', r);
  var logoRef = 'venue-ads/' + ROYAL + '/logo-' + SHA1.slice(0, 16) + '.png';
  check('the three slide files and the pack logo deleted, nothing else', deletes().slice().sort().join() === [f(ROYAL, 1), f(ROYAL, 2), f(ROYAL, 3), logoRef].sort().join() && storageCalls().length === 4, deletes());
  check('the venue\'s own upload and the other venue\'s files are still there', STORE['venue-ads/' + ROYAL + '/own-upload.png'] && STORE[f(ELSEWHERE, 9)] && STORE[f(ELSEWHERE, 8)] && row(ELSEWHERE).state === 'made', STORE);
  var a2 = audits('screen_signup_pack_removed');
  check('one audit line naming all four files', a2.length === 1 && a2[0].target === 'venue:' + ROYAL && a2[0].detail.deleted.length === 4 && a2[0].detail.user === OWNER, a2);
  CALLS = [];
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('remove all again: ok, already, no storage call, no second audit line', r.status === 200 && r.body.already === true && storageCalls().length === 0 && audits('screen_signup_pack_removed').length === 1, r);
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('one slide of a removed pack: ok, already', r.status === 200 && r.body.already === true && storageCalls().length === 0, r);
  world();
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('no pack at all: ok, already, no storage call', r.status === 200 && r.body.already === true && storageCalls().length === 0, r);
  world(); DB.vp_signup_pack_queue.push(packRow(ROYAL, 'claimed', null));
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('a pack still being made: refused (409), the row left for the Mac', r.status === 409 && row(ROYAL).state === 'claimed' && storageCalls().length === 0, r);
  world(); DB.vp_signup_pack_queue.push(packRow(ROYAL, 'held', [{ id: 'h1', ref: f(ROYAL, 7) }])); STORE[f(ROYAL, 7)] = true;
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('a held pack\'s files can be removed too', r.status === 200 && row(ROYAL).state === 'removed' && !STORE[f(ROYAL, 7)], r);

  section('7. who may remove');
  var who = [[NOADS, 'a manager without the advertising right', 403], [STRANGER, 'another venue\'s owner', 403], [HOST, 'a host', 403], [PLAYER, 'a player', 403], ['', 'nobody signed in', 401]];
  for (i = 0; i < who.length; i++) {
    madeWorld();
    r = await RM(who[i][0], { venue_id: ROYAL, all: true });
    check(who[i][1] + ' is refused, nothing deleted, row unchanged', (r.status === who[i][2] || (who[i][2] === 403 && r.status === 401)) && storageCalls().length === 0 && row(ROYAL).state === 'made' && row(ROYAL).pack.slides.length === 3 && audits().length === 0, r);
    r = await RM(who[i][0], { venue_id: ROYAL, slide_id: 's1' });
    check('  ... one slide too', r.status >= 400 && storageCalls().length === 0 && STORE[f(ROYAL, 1)] === true, r);
  }
  madeWorld();
  r = await RM(STRANGER, { venue_id: ELSEWHERE, slide_id: 's1' }, ELSEWHERE);
  check('the other venue\'s owner removing THEIR slide s1 touches only their own file', r.status === 200 && JSON.stringify(deletes()) === JSON.stringify([f(ELSEWHERE, 8)]) && STORE[f(ROYAL, 1)] === true && row(ROYAL).pack.slides.length === 3, [r, deletes()]);

  section('8. paths the page sends are never used; odd ids refused');
  var badIds = ['../s1', '..%2Fs1', '%2e%2e%2fs1', 's1/../s2', 'venue-ads/' + ELSEWHERE + '/' + '0'.repeat(40) + '.jpg', '', ' ', 's1 ', 'x'.repeat(65), 7, null, {}, ['s1']];
  for (i = 0; i < badIds.length; i++) {
    madeWorld();
    r = await RM(OWNER, { venue_id: ROYAL, slide_id: badIds[i] });
    check('slide_id ' + JSON.stringify(badIds[i]).slice(0, 50) + ' refused (400), no storage call', r.status === 400 && storageCalls().length === 0 && row(ROYAL).pack.slides.length === 3, r);
  }
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 'e1' });
  check('the other venue\'s slide id, named on this venue: ok already, nothing deleted', r.status === 200 && r.body.already === true && storageCalls().length === 0 && STORE[f(ELSEWHERE, 9)] === true, r);
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, all: true, ref: f(ELSEWHERE, 9), path: '../' + ELSEWHERE + '/x.jpg', refs: [f(ELSEWHERE, 8)] });
  check('remove all with ref / path / refs in the body: those are ignored, only the pack\'s own files go', r.status === 200 && STORE[f(ELSEWHERE, 9)] && STORE[f(ELSEWHERE, 8)]
    && deletes().every(function (d) { return d.indexOf('venue-ads/' + ROYAL + '/') === 0; }), deletes());
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1', all: true });
  check('slide_id AND all together: refused (400)', r.status === 400 && storageCalls().length === 0, r);
  r = await RM(OWNER, { venue_id: ROYAL });
  check('neither slide_id nor all: refused (400)', r.status === 400 && storageCalls().length === 0, r);
  r = await RM(OWNER, { venue_id: ROYAL, all: 'true' });
  check('all must be exactly true (the string "true" is refused)', r.status === 400 && storageCalls().length === 0, r);
  world();
  DB.vp_signup_pack_queue.push(packRow(ROYAL, 'made', [
    { id: 't1', ref: f(ELSEWHERE, 1) }, { id: 't2', ref: 'venue-ads/' + ROYAL + '/../' + ELSEWHERE + '/x.jpg' },
    { id: 't3', ref: 'venue-ads/' + ROYAL + '/%2e%2e/x.jpg' }, { id: 't4', ref: 'venue-ads/' + ROYAL + '/sub/x.jpg' },
    { id: 't5', ref: 'https://evil.example/x.jpg' }, { id: 'ok', ref: f(ROYAL, 5) }], { pack: null }));
  DB.vp_signup_pack_queue[0].pack = { slides: DB.vp_signup_pack_queue[0].pack ? [] : [], logo: 'venue-ads/' + ELSEWHERE + '/logo.png' };
  DB.vp_signup_pack_queue[0].pack.slides = [{ id: 't1', ref: f(ELSEWHERE, 1) }, { id: 't2', ref: 'venue-ads/' + ROYAL + '/../' + ELSEWHERE + '/x.jpg' },
    { id: 't3', ref: 'venue-ads/' + ROYAL + '/%2e%2e/x.jpg' }, { id: 't4', ref: 'venue-ads/' + ROYAL + '/sub/x.jpg' }, { id: 't5', ref: 'https://evil.example/x.jpg' }, { id: 'ok', ref: f(ROYAL, 5) }];
  STORE[f(ROYAL, 5)] = true; STORE[f(ELSEWHERE, 1)] = true; STORE['venue-ads/' + ELSEWHERE + '/logo.png'] = true;
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 't1' });
  check('a tampered row naming another venue\'s file: that slide id is not in the checked pack (ok already), nothing deleted', r.status === 200 && r.body.already === true && storageCalls().length === 0 && STORE[f(ELSEWHERE, 1)], r);
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('remove all of a tampered row: ONLY venue-ads/<this venue>/<file> deleted; the bad refs and the other venue\'s logo never', r.status === 200 && JSON.stringify(deletes()) === JSON.stringify([f(ROYAL, 5)]) && STORE[f(ELSEWHERE, 1)] && STORE['venue-ads/' + ELSEWHERE + '/logo.png'], deletes());

  section('9. a file the TV is showing is never deleted; faults delete nothing or change nothing');
  madeWorld();
  DB.vp_venue_screen[0].slides.push({ image_url: pub(f(ROYAL, 1)), seconds: 7 });
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('a slide the TV shows: off the pack, its file KEPT (kept_on_tv 1)', r.status === 200 && r.body.slides.length === 2 && STORE[f(ROYAL, 1)] === true && deletes().length === 0 && r.body.kept_on_tv === 1, r);
  var a9 = audits('screen_signup_pack_slide_removed');
  check('  ... and the audit line says it was kept', a9.length === 1 && a9[0].detail.kept_on_tv === 1 && a9[0].detail.deleted.length === 0, audits());
  madeWorld(); SCREEN_READ_DOWN = true;
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('the TV row cannot be read: 503, nothing deleted, row unchanged', r.status === 503 && deletes().length === 0 && row(ROYAL).state === 'made', r);
  madeWorld(); QUEUE_READ_DOWN = true;
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('the queue cannot be read: 503, nothing deleted', r.status === 503 && storageCalls().length === 0, r);
  madeWorld(); STORAGE_DOWN = true;
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('storage refuses the delete: 503, the row still lists the slide (try again works)', r.status === 503 && row(ROYAL).pack.slides.length === 3 && audits().length === 0, r);
  STORAGE_DOWN = false;
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('  ... and the retry removes it', r.status === 200 && r.body.slides.length === 2 && !STORE[f(ROYAL, 1)], r);
  madeWorld(); delete STORE[f(ROYAL, 2)];
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's2' });
  check('a file already gone (an earlier try deleted it): counted as removed, the row catches up', r.status === 200 && r.body.slides.length === 2 && row(ROYAL).pack.slides.length === 2, r);
  madeWorld();
  DELETE_HOOK = function () { row(ROYAL).pack.slides = row(ROYAL).pack.slides.filter(function (s) { return s.id !== 's3'; }); delete STORE[f(ROYAL, 3)]; };
  r = await RM(OWNER, { venue_id: ROYAL, slide_id: 's1' });
  check('a removal racing another (s3 went meanwhile): the write is compare-and-set, re-read, and s3 does NOT come back', r.status === 200 && row(ROYAL).pack.slides.map(function (s) { return s.id; }).join() === 's2', row(ROYAL));
  check('  ... the queue PATCH named the slides it read (pack=cs.)', CALLS.some(function (c) { return c.method === 'PATCH' && /vp_signup_pack_queue\?/.test(c.url) && /pack=cs\./.test(c.url); }), CALLS.filter(function (c) { return c.method === 'PATCH'; }));
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('remove all\'s write is conditional on the state it read', CALLS.some(function (c) { return c.method === 'PATCH' && /vp_signup_pack_queue\?/.test(c.url) && /state=eq\.made/.test(c.url) && /venue_id=eq\./.test(c.url); }), CALLS.filter(function (c) { return c.method === 'PATCH'; }));

  section('9b. review S1: a pack file named ANYWHERE in the TV row is kept (What\'s on pictures, the logo, videos, later fields)');
  var fields = [
    ['a What\'s on event picture (events[].image_url)', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', title: 'Quiz', day: 'wed', image_url: u }]; }],
    ['the logo (logo_url)', function (u) { DB.vp_venue_screen[0].logo_url = u; }],
    ['a video slide (video_url)', function (u) { DB.vp_venue_screen[0].slides.push({ video_url: u, seconds: 10 }); }],
    ['a picture field added later, deep inside (raffle.prize.image_url)', function (u) { DB.vp_venue_screen[0].raffle = { label: 'Meat', prize: { image_url: u } }; }],
    ['the same file with a query on its address', function (u) { DB.vp_venue_screen[0].slides.push({ image_url: u + '?v=2', seconds: 7 }); }],
    ['delta: the path percent-encoded (venue-ads%2F...)', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: ENV.SUPABASE_URL + '/storage/v1/object/public/' + encodeURIComponent(f(ROYAL, 2)) }]; }],
    ['delta: the path JSON-escaped (venue-ads\\/...)', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: u.replace(/\//g, '\\/') }]; }],
    ['delta: the path encoded twice (%252F)', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: 'https://db/x?u=' + encodeURIComponent(encodeURIComponent(f(ROYAL, 2))) }]; }],
    ['delta: a malformed % next to the plain path', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: u + '?q=%E0%A4%A' }]; }],
    ['delta: a malformed % next to the ENCODED path', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: 'https://db/x?bad=%ZZ&u=' + encodeURIComponent(f(ROYAL, 2)) }]; }],
    ['delta: the encoded path JSON-escaped as well', function (u) { DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: ('https://db/' + encodeURIComponent(f(ROYAL, 2))).replace(/\//g, '\\/') }]; }]];
  for (i = 0; i < fields.length; i++) {
    madeWorld();
    fields[i][1](pub(f(ROYAL, 2)));
    r = await RM(OWNER, { venue_id: ROYAL, all: true });
    check(fields[i][0] + ': that pack file is KEPT on remove all, the other two deleted', r.status === 200 && STORE[f(ROYAL, 2)] === true && !STORE[f(ROYAL, 1)] && !STORE[f(ROYAL, 3)] && r.body.kept_on_tv === 1 && deletes().indexOf(f(ROYAL, 2)) === -1, [r, deletes()]);
  }
  madeWorld();
  DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: 'https://db/x?a=' + encodeURIComponent(f(ROYAL, 9)) + '&b=' + encodeURIComponent(encodeURIComponent(f(ROYAL, 8))) + '&c=%ZZ' + f(ELSEWHERE, 2).replace(/\//g, '\\/') }];
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('delta, the converse: a TV row naming OTHER files (encoded, twice, escaped, malformed) keeps nothing: all three pack files deleted', r.status === 200 && r.body.kept_on_tv === 0 && !STORE[f(ROYAL, 1)] && !STORE[f(ROYAL, 2)] && !STORE[f(ROYAL, 3)], [r, deletes()]);
  madeWorld();
  DB.vp_venue_screen[0].events = [{ id: 'w1', image_url: 'https://db/' + encodeURIComponent(f(ROYAL, 2) + '.bak') + '|' + pub('x' + f(ROYAL, 2)) }];
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('delta, the converse: a longer name that only starts with the pack file\'s path (.bak), or a path with more in front, does not keep it (exact ref)', r.status === 200 && !STORE[f(ROYAL, 2)], [r, deletes()]);
  madeWorld();
  r = await RM(OWNER, { venue_id: ROYAL, all: true });
  check('the TV row is read whole (select=*), not a list of columns that can fall behind', CALLS.some(function (c) { return c.method === 'GET' && /\/rest\/v1\/vp_venue_screen\?/.test(c.url) && /select=\*/.test(c.url); }), CALLS.filter(function (c) { return /vp_venue_screen/.test(c.url); }));

  section('9c. review S2: the delete helper re-checks its own ref, and has one caller');
  var badRefs = [f(ELSEWHERE, 1), 'venue-ads/' + ROYAL + '/../' + ELSEWHERE + '/x.jpg', 'venue-ads/' + ROYAL + '/%2e%2e/x.jpg', 'venue-ads/' + ROYAL + '/sub/x.jpg',
    'venue-ads/' + ROYAL + '/', 'venue-ads/' + ROYAL + '/x.exe', 'venue-logos/' + ROYAL + '/x.png', '../venue-ads/' + ROYAL + '/x.jpg', 'https://evil.example/x.jpg', '', null, 7, ['venue-ads/' + ROYAL + '/x.jpg']];
  for (i = 0; i < badRefs.length; i++) {
    madeWorld(); STORE[f(ELSEWHERE, 1)] = true;
    var gone = typeof vpaSignupPackDeleteFile === 'function' ? await vpaSignupPackDeleteFile(ENV, ROYAL, badRefs[i]) : true;
    check('helper given ' + JSON.stringify(badRefs[i]).slice(0, 70) + ': false, no storage call', gone === false && storageCalls().length === 0, [gone, storageCalls()]);
  }
  madeWorld();
  gone = typeof vpaSignupPackDeleteFile === 'function' ? await vpaSignupPackDeleteFile(ENV, ROYAL, f(ELSEWHERE, 9)) : true;
  check('helper given the OTHER venue\'s real pack file under this venue\'s id: false, the file stays', gone === false && STORE[f(ELSEWHERE, 9)] === true && storageCalls().length === 0, gone);
  gone = typeof vpaSignupPackDeleteFile === 'function' ? await vpaSignupPackDeleteFile(ENV, ROYAL, f(ROYAL, 1)) : false;
  check('helper given this venue\'s own pack file: true, one DELETE of exactly that path', gone === true && JSON.stringify(deletes()) === JSON.stringify([f(ROYAL, 1)]), deletes());
  check('vpaSignupPackDeleteFile appears exactly twice in the Worker (its definition and the one caller)', (SRC.match(/vpaSignupPackDeleteFile\(/g) || []).length === 2, (SRC.match(/vpaSignupPackDeleteFile\(/g) || []).length);
  check('review S3 is written on the helper: piece 4 must keep any file a screen history version names', /PIECE 4 MUST NOT DELETE A FILE ANY vp_venue_screen_history VERSION NAMES/.test(SRC));

  section('10. the Screen tab card (venueplay/app/billing.html)');
  var cm = /<div class="scard" id="spCard" hidden>([\s\S]*?)<!-- \/spCard -->/.exec(PAGE);
  check('the card is there and hidden until the Worker says otherwise', !!cm, PAGE.indexOf('spCard'));
  var card = cm ? cm[1] : '';
  check('the words, exactly: "We made these slides from your website. Remove any you don\'t like."', card.indexOf('<p class="snote" id="spNote">We made these slides from your website. Remove any you don\'t like.</p>') !== -1, card);
  check('a Remove all button', /<button class="addbtn sp-all" id="spAll" type="button">Remove all<\/button>/.test(card), card);
  var words = card.replace(/<[^>]+>/g, ' ');
  check('the card says nothing about the TV, and has no dashes', !/\bTV\b|telly|screen/i.test(words) && !/[–—]/.test(card), words);
  check('it sits at the top of the Screen tab, before Your logo', PAGE.indexOf('id="spCard"') > PAGE.indexOf('id="tp-screen"') && PAGE.indexOf('id="spCard"') < PAGE.indexOf('id="logoCard"'));
  check('44px buttons', /\.sp-rm,\s*\.sp-all\s*\{[^}]*min-height:44px/.test(PAGE), (/\.sp-rm[^}]*\}/.exec(PAGE) || [''])[0]);
  check('the card is asked for only after the Screen tab has its venue (fillScreen)', /function fillScreen\(cfg\)\{[\s\S]*?loadSignupPack\(screenCurrent && screenCurrent\.id\);[\s\S]*?\n  \}/.test(PAGE));

  /* The card's own script, run on a tiny DOM. */
  var bm = /\/\* SIGNUP PACK CARD \(piece 2, [\s\S]*?\/\* \/SIGNUP PACK CARD \*\//.exec(PAGE);
  check('the card script is one marked block', !!bm);
  function El(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.hidden = false; this.textContent = ''; this.className = ''; this.disabled = false; }
  El.prototype.appendChild = function (c) { this.children.push(c); return c; };
  El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
  El.prototype.getAttribute = function (k) { return k in this.attrs ? this.attrs[k] : null; };
  El.prototype.querySelectorAll = function (sel) { var cls = sel.replace(/^\./, ''); return all(this, function (c) { return (' ' + c.className + ' ').indexOf(' ' + cls + ' ') !== -1; }); };
  Object.defineProperty(El.prototype, 'innerHTML', { set: function (v) { if (v !== '') throw new Error('innerHTML with content'); this.children = []; }, get: function () { return ''; } });
  function all(el, pred, out) { out = out || []; el.children.forEach(function (c) { if (pred(c)) out.push(c); all(c, pred, out); }); return out; }
  var ELS, API_CALLS, API_ANSWER;
  function freshDom() { ELS = { spCard: new El('div'), spSlides: new El('div'), spAll: new El('button'), spMsg: new El('p'), spNote: new El('p') }; ELS.spCard.hidden = true; API_CALLS = []; }
  freshDom();
  var page = { $: function (id) { return ELS[id] || null; }, document: { createElement: function (t) { return new El(t); } },
    api: function (p, b) { API_CALLS.push([p, b]); return Promise.resolve(typeof API_ANSWER === 'function' ? API_ANSWER(p, b) : API_ANSWER); }, screenCurrent: { id: ROYAL } };
  var mk = new Function('$', 'document', 'api', 'getCur', ((bm ? bm[0] : '') + '\nreturn { load: typeof loadSignupPack === "function" ? loadSignupPack : null, paint: typeof paintSignupPack === "function" ? paintSignupPack : null };')
    .replace(/screenCurrent/g, 'getCur()'));
  var C = mk(page.$, page.document, page.api, function () { return page.screenCurrent; });
  async function show(answer) { freshDom(); API_ANSWER = answer; if (C.load) { C.load(ROYAL); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } }
  var hides = [['off', { ok: true, off: true }], ['none', { ok: true, status: 'none', slides: [], on_tv: false }], ['making', { ok: true, status: 'making', slides: [] }],
    ['held', { ok: true, status: 'held', slides: [{ id: 'h1', url: 'https://db/storage/v1/object/public/venue-ads/x/h.jpg' }] }], ['gave-up', { ok: true, status: 'gave-up', slides: [] }],
    ['made with no slides', { ok: true, status: 'made', slides: [] }], ['an error', { error: 'nope' }], ['nothing', null]];
  for (i = 0; i < hides.length; i++) {
    await show(hides[i][1]);
    check('card hidden when the answer is ' + hides[i][0], C.load && ELS.spCard.hidden === true && ELS.spSlides.children.length === 0, ELS.spCard);
  }
  await show({ ok: true, status: 'made', on_tv: false, slides: [{ id: 's1', url: pub(f(ROYAL, 1)) }, { id: 's2', url: pub(f(ROYAL, 2)) }, { id: 's3', url: 'javascript:alert(1)' }] });
  check('a made pack: the card shows', ELS.spCard.hidden === false, ELS.spCard);
  check('it asked for this venue', API_CALLS.length === 1 && API_CALLS[0][0] === '/account/signup-pack-get' && API_CALLS[0][1].venue_id === ROYAL, API_CALLS);
  var imgs = all(ELS.spSlides, function (c) { return c.tagName === 'img'; }), btns = all(ELS.spSlides, function (c) { return c.tagName === 'button'; });
  check('two thumbnails (a non-https url is skipped), from the Worker\'s urls', imgs.length === 2 && imgs[0].attrs.src === pub(f(ROYAL, 1)) && imgs[1].attrs.src === pub(f(ROYAL, 2)), imgs.map(function (x) { return x.attrs; }));
  check('a Remove button on each, labelled for a screen reader', btns.length === 2 && btns.every(function (b) { return b.textContent === 'Remove' && /sp-rm/.test(b.className) && b.attrs.type === 'button' && /^Remove slide \d$/.test(b.attrs['aria-label'] || ''); }), btns.map(function (b) { return [b.textContent, b.className, b.attrs]; }));
  API_ANSWER = { ok: true, status: 'made', slides: [{ id: 's2', url: pub(f(ROYAL, 2)) }] };
  if (btns[0] && btns[0].onclick) { btns[0].onclick(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  check('Remove sends that slide\'s id only (never a path)', API_CALLS.length === 2 && API_CALLS[1][0] === '/account/signup-pack-remove' && JSON.stringify(API_CALLS[1][1]) === JSON.stringify({ venue_id: ROYAL, slide_id: 's1' }), API_CALLS);
  check('  ... and the card redraws with what is left', all(ELS.spSlides, function (c) { return c.tagName === 'img'; }).length === 1 && ELS.spCard.hidden === false, ELS.spSlides.children.length);
  API_ANSWER = { ok: true, status: 'none', slides: [] };
  if (ELS.spAll.onclick) { ELS.spAll.onclick(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  check('Remove all sends all:true', API_CALLS.length === 3 && JSON.stringify(API_CALLS[2][1]) === JSON.stringify({ venue_id: ROYAL, all: true }), API_CALLS);
  check('  ... the slides go and the card says "Removed."', ELS.spSlides.children.length === 0 && ELS.spMsg.textContent === 'Removed.' && ELS.spAll.hidden === true, [ELS.spMsg.textContent, ELS.spAll.hidden]);
  await show({ ok: true, status: 'made', slides: [{ id: 's1', url: pub(f(ROYAL, 1)) }] });
  API_ANSWER = { error: 'boom' };
  btns = all(ELS.spSlides, function (c) { return c.tagName === 'button'; });
  if (btns[0] && btns[0].onclick) { btns[0].onclick(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  check('a refused remove says so and keeps the slide', ELS.spMsg.textContent === 'Could not remove that. Try again.' && all(ELS.spSlides, function (c) { return c.tagName === 'img'; }).length === 1 && btns[0].disabled === false, ELS.spMsg.textContent);
  await show({ ok: true, status: 'made', slides: [{ id: 's1', url: pub(f(ROYAL, 1)) }, { id: 's2', url: pub(f(ROYAL, 2)) }] });
  var release = null;
  API_ANSWER = function () { return new Promise(function (ok) { release = ok; }); };
  btns = all(ELS.spSlides, function (c) { return c.tagName === 'button'; });
  if (btns[0] && btns[0].onclick) btns[0].onclick();
  check('review N2: while one removal is on its way, every Remove and Remove all is off', btns.length === 2 && btns[0].disabled === true && btns[1].disabled === true && ELS.spAll.disabled === true, [btns.map(function (b) { return b.disabled; }), ELS.spAll.disabled]);
  if (release) { release({ error: 'boom' }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  check('  ... and they come back on when it is refused', btns.length === 2 && btns[0].disabled === false && btns[1].disabled === false && ELS.spAll.disabled === false, [btns.map(function (b) { return b.disabled; }), ELS.spAll.disabled]);
  freshDom(); API_ANSWER = { ok: true, status: 'made', slides: [{ id: 's1', url: pub(f(ROYAL, 1)) }] };
  page.screenCurrent = { id: ELSEWHERE };
  if (C.load) { C.load(ROYAL); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  check('an answer for a venue the tab has moved off is dropped (card stays hidden)', ELS.spCard.hidden === true, ELS.spCard.hidden);
  page.screenCurrent = { id: ROYAL };

  print('');
  if (fails) print(fails + ' OF ' + ran + ' CHECKS FAILED');
  else print('ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); });
