/* Video slides (job 256, INBOX 125; Dean 7 Nov 2026: up to 45 seconds, sound off, camera-roll upload, 2 a venue,
   stored on R2, each TV keeps a copy): RUN, not read.

   Runs the REAL billing Worker on tools/rig-billing-worker.js with a stand-in R2 bucket:
     vpbMp4Seconds          the length read from the file's own movie header (moov at the front or the end,
                            mvhd version 0 and 1); not a video, or no header, is said so
     vpbScreenVideoUpload   off (no bucket bound) = 409 and nothing stored; owner ok; a manager without the
                            advertising right, a host, another venue refused; not MP4/MOV, over the size, over
                            45 s, or not a video refused before anything is stored; stored in the venue's folder
                            with its type and a year's cache; audited; seconds from the file, not the page
     vpbScreenSave          a video slide saved beside the pictures; 3 videos, another venue's video, or an
                            address that is not ours refused in words
     vpbCleanSlides         drops a foreign video address and a third video
     vpbScreenGet           videos_on only with the bucket bound, and the numbers the page quotes
     vpbScreenVideoFile     200 with length, type, year cache and CORS; one Range = 206; an impossible range 416;
                            unknown file, wrong path, or no bucket = 404
     vprSlideKey            "v:<file>", the same key tv.html counts under
   And the TV's /app/vp-videoslide.js, run with a stand-in Cache Storage, fetch and video elements, and tv.html's
   own loopEntries lifted and run: a video joins the loop only once the TV holds it.

   Run from the repo root:  jsc tools/test-video-slides-256.js
*/
load('tools/rig-billing-worker.js');
var fails = 0, ran = 0, finished = false;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
vpaVerifyJWT = async function (t) { return t ? { sub: t } : null; };
function liftFrom(text, n, label) {
  var i = text.indexOf('function ' + n + '(');
  if (i < 0) throw new Error('cannot find ' + n + ' in ' + label + ': a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}

/* ---- MP4 bytes, honest about their boxes ---- */
function be32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function str(s) { var a = []; for (var i = 0; i < s.length; i++) a.push(s.charCodeAt(i)); return a; }
function boxB(type, body) { return be32(8 + body.length).concat(str(type), body); }
function mvhd(scale, dur, v1) {
  var body = v1 ? [1, 0, 0, 0].concat(be32(0), be32(0), be32(0), be32(0), be32(scale), be32(0), be32(dur))
                : [0, 0, 0, 0].concat(be32(0), be32(0), be32(scale), be32(dur));
  for (var i = 0; i < 80; i++) body.push(0);
  return boxB('mvhd', body);
}
function mp4(secs, opts) {
  opts = opts || {};
  var ftyp = boxB('ftyp', str(opts.brand || 'isom').concat(be32(512), str('isomiso2avc1mp41')));
  var pad = []; for (var i = 0; i < (opts.pad || 64); i++) pad.push(i & 255);
  var mdat = boxB('mdat', pad);
  var moov = boxB('moov', boxB('trak', [0, 0, 0, 0]).concat(mvhd(opts.scale || 600, Math.round(secs * (opts.scale || 600)), opts.v1)));
  var all = opts.noMoov ? ftyp.concat(mdat) : (opts.moovFirst ? ftyp.concat(moov, mdat) : ftyp.concat(mdat, moov));
  return new Uint8Array(all);
}

/* ---- a stand-in R2 bucket: put, head, get (with a range), as the Workers runtime has them ---- */
function bucket() {
  var objs = {};
  return {
    objs: objs,
    put: function (k, bytes, o) { objs[k] = { bytes: bytes, meta: (o && o.httpMetadata) || {} }; return Promise.resolve({ key: k }); },
    head: function (k) { var o = objs[k]; return Promise.resolve(o ? { size: o.bytes.length, httpMetadata: o.meta, httpEtag: '"e1"' } : null); },
    get: function (k, opt) {
      var o = objs[k]; if (!o) return Promise.resolve(null);
      var r = opt && opt.range, b = r ? o.bytes.slice(r.offset, r.offset + r.length) : o.bytes;
      return Promise.resolve({ body: b, size: o.bytes.length, httpMetadata: o.meta });
    },
  };
}
/* URL, which jsc lacks: the origin, the path and the query, which is all the upload reads. */
if (typeof URL === 'undefined') URL = function (u) {
  var m = /^(https?:\/\/[^\/?#]+)([^?#]*)(\?[^#]*)?/.exec(String(u)); this.origin = m[1]; this.pathname = m[2] || '/';
  var sp = {}; (m[3] || '').slice(1).split('&').filter(Boolean).forEach(function (kv) { var i = kv.indexOf('='); sp[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
  this.searchParams = { get: function (k) { return k in sp ? sp[k] : null; } };
};
/* Response, which jsc lacks: enough to read the status, the headers and the body back. */
if (typeof Response === 'undefined') {
  Response = function (body, init) { this.body = body; this.status = (init && init.status) || 200; this.headers = (init && init.headers) || {}; };
}

function U(n) { return '50000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function V(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), MANAGER = U(2), NOADS = U(3), HOST = U(4), STRANGER = U(5);
var ROYAL = V(1), ELSEWHERE = V(2);
var BASE = 'https://api.venueplay.com.au/screen-video/';
function req(user, opts) {
  opts = opts || {};
  var h = { Authorization: user ? 'Bearer ' + user : '', 'X-VP-Venue': ROYAL, 'Content-Type': opts.type === undefined ? 'video/mp4' : opts.type };
  if (opts.length !== undefined) h['Content-Length'] = String(opts.length);
  var bytes = opts.bytes || new Uint8Array(0), txt = opts.json ? JSON.stringify(opts.json) : '';
  return { url: 'https://api.venueplay.com.au' + (opts.path || '/account/screen-video-upload?venue_id=' + (opts.venue || ROYAL)), method: opts.method || 'POST',
    headers: { get: function (k) { return h[k] || null; } },
    arrayBuffer: function () { return Promise.resolve(bytes.buffer); },
    text: function () { return Promise.resolve(txt); }, json: function () { return Promise.resolve(JSON.parse(txt || '{}')); } };
}
function world() {
  DB = {}; sent.length = 0; FAIL = {};
  DB.vp_platform_admins = [];
  DB.venueplay_founding = [{ id: 'f1', contact_email: 'royal@example.com', plan: 'monthly', status: 'active', stripe_subscription_id: 'sub_1' },
                           { id: 'f2', contact_email: 'else@example.com', plan: 'monthly', status: 'active', stripe_subscription_id: 'sub_2' }];
  DB.vp_venues = [{ id: ROYAL, name: 'The Royal Hotel', founding_id: 'f1', slug: 'royal', status: 'active', max_players: 80, created_at: '2026-01-01T00:00:00Z' },
                  { id: ELSEWHERE, name: 'Somebody Else Hotel', founding_id: 'f2', slug: 'else', status: 'active', max_players: 40, created_at: '2026-01-02T00:00:00Z' }];
  DB.vp_venue_staff = [{ id: 's1', auth_user_id: OWNER, venue_id: ROYAL, role: 'owner', permissions: null },
                       { id: 's2', auth_user_id: MANAGER, venue_id: ROYAL, role: 'manager', permissions: { advertising: true } },
                       { id: 's3', auth_user_id: NOADS, venue_id: ROYAL, role: 'manager', permissions: { advertising: false } },
                       { id: 's4', auth_user_id: HOST, venue_id: ROYAL, role: 'host', permissions: null },
                       { id: 's5', auth_user_id: STRANGER, venue_id: ELSEWHERE, role: 'owner', permissions: null }];
  DB.vp_venue_screen = [{ venue_id: ROYAL, slug: 'royal', slides: [{ image_url: 'https://db/storage/v1/object/public/venue-ads/' + ROYAL + '/x.png', seconds: 7 }], logo_url: null }];
  DB.vp_admin_audit = [];
}
function env(withBucket) { var e = Object.assign({}, ENV); if (withBucket) e.VP_VIDEOS = withBucket; return e; }
function screenRow() { return DB.vp_venue_screen.filter(function (r) { return r.venue_id === ROYAL; })[0] || {}; }
var CORS = { 'Access-Control-Allow-Origin': 'https://www.venueplay.com.au', 'Vary': 'Origin' };

(async function () {
  print('the length is read from the file');
  var a = vpbMp4Seconds(mp4(30));
  check('moov at the end (a phone\'s usual file): 30 s', a.ok && Math.abs(a.seconds - 30) < 0.01, a);
  a = vpbMp4Seconds(mp4(12.5, { moovFirst: true, scale: 90000 }));
  check('moov at the front, timescale 90000: 12.5 s', a.ok && Math.abs(a.seconds - 12.5) < 0.01, a);
  a = vpbMp4Seconds(mp4(44, { v1: true, brand: 'qt  ' }));
  check('a MOV with a version 1 header: 44 s', a.ok && Math.abs(a.seconds - 44) < 0.01, a);
  check('no movie header: said so', vpbMp4Seconds(mp4(10, { noMoov: true })).why === 'no-header');
  check('not a video at all (a PNG): said so', vpbMp4Seconds(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0])).why === 'not-video');
  check('a box that claims more than the file holds is not trusted', vpbMp4Seconds(new Uint8Array(str('\x00\x00\x00\x10ftypisom').concat(be32(9999), str('moov')))).ok === false);

  print('\noff until the bucket is bound');
  world();
  var r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(20) }), env(null), J);
  check('no bucket: 409, "not switched on yet"', r.status === 409 && /not switched on yet/.test(r.body.error), r);
  check('and no audit row', DB.vp_admin_audit.length === 0, DB.vp_admin_audit);

  print('\nthe owner uploads a 20 s MP4');
  world();
  var B = bucket();
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(20.2) }), env(B), J);
  check('200, an address and the seconds back', r.status === 200 && r.body.ok === true && typeof r.body.url === 'string', r);
  check('the address is ours, in this venue\'s folder, an .mp4', r.body.url && r.body.url.indexOf(BASE + ROYAL + '/') === 0 && /\.mp4$/.test(r.body.url) && vpbOurVideoUrl(r.body.url, ROYAL), r.body.url);
  check('seconds are the file\'s own length rounded up (21)', r.body.seconds === 21, r.body);
  var keys = Object.keys(B.objs);
  check('one file stored, under that same key', keys.length === 1 && r.body.url === BASE + keys[0], keys);
  check('stored as video/mp4 with a year\'s cache', B.objs[keys[0]].meta.contentType === 'video/mp4' && /max-age=31536000/.test(B.objs[keys[0]].meta.cacheControl), B.objs[keys[0]].meta);
  check('an audit row says a video slide was uploaded, by the owner', DB.vp_admin_audit.some(function (x) { return x.action === 'slide_uploaded' && x.detail && x.detail.kind === 'video' && x.target === 'venue:' + ROYAL && x.actor_label === 'owner'; }), DB.vp_admin_audit);
  var firstUrl = r.body.url;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(8, { brand: 'qt  ' }), type: 'video/quicktime' }), env(B), J);
  check('an iPhone MOV is taken too, stored as .mov, 8 s', r.status === 200 && /\.mov$/.test(r.body.url) && r.body.seconds === 8, r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(1.2) }), env(B), J);
  check('a 1 s clip shows for 3 s at least (the picture rule)', r.status === 200 && r.body.seconds === 3, r);

  print('\nwho may');
  world(); B = bucket();
  r = await vpbScreenVideoUpload(req(MANAGER, { bytes: mp4(10) }), env(B), J);
  check('a manager with the advertising right: yes', r.status === 200, r);
  r = await vpbScreenVideoUpload(req(NOADS, { bytes: mp4(10) }), env(B), J);
  check('a manager without it: 403', r.status === 403, r);
  r = await vpbScreenVideoUpload(req(HOST, { bytes: mp4(10) }), env(B), J);
  check('a host: refused', r.status === 401 || r.status === 403, r);
  r = await vpbScreenVideoUpload(req(STRANGER, { bytes: mp4(10) }), env(B), J);
  check('another venue\'s owner naming this venue: 403', r.status === 403, r);
  r = await vpbScreenVideoUpload(req(null, { bytes: mp4(10) }), env(B), J);
  check('nobody signed in: 401', r.status === 401, r);
  check('only the manager\'s one file was stored', Object.keys(B.objs).length === 1, Object.keys(B.objs));

  print('\nrefused before anything is stored');
  world(); B = bucket();
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10), type: 'video/webm' }), env(B), J);
  check('a WebM: "Use an MP4 or MOV video."', r.status === 400 && /MP4 or MOV/.test(r.body.error), r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10), length: 50 * 1024 * 1024 + 1 }), env(B), J);
  check('over the size by its Content-Length: 413, the MB said', r.status === 413 && /under 50MB/.test(r.body.error), r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(46) }), env(B), J);
  check('46 s: refused, the length and the 45 said', r.status === 400 && /46 seconds/.test(r.body.error) && /up to 45 seconds/.test(r.body.error), r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(45.4) }), env(B), J);
  check('45.4 s (a phone\'s "45 s" clip): taken, shows for 45', r.status === 200 && r.body.seconds === 45, r);
  delete B.objs[Object.keys(B.objs)[0]];
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]) }), env(B), J);
  check('not a video, labelled video/mp4: refused', r.status === 400 && /did not look like/.test(r.body.error), r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10, { noMoov: true }) }), env(B), J);
  check('no header to read the length from: refused', r.status === 400 && /how long/.test(r.body.error), r);
  check('nothing stored by any of those', Object.keys(B.objs).length === 0, Object.keys(B.objs));

  print('\nsaving the slides');
  world();
  var v1 = BASE + ROYAL + '/1-aaa.mp4', v2 = BASE + ROYAL + '/2-bbb.mov', v3 = BASE + ROYAL + '/3-ccc.mp4';
  var pic = { image_url: 'https://db/storage/v1/object/public/venue-ads/' + ROYAL + '/x.png', seconds: 7 };
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: v1, seconds: 21, starts: '2026-12-01', qr: true }] } }), env(bucket()), J);
  check('a picture and a video: saved', r.status === 200 && r.body.ok === true, r);
  var sl = screenRow().slides || [];
  check('the video is stored as { video_url, seconds, starts, qr }', sl.length === 2 && sl[1].video_url === v1 && sl[1].seconds === 21 && sl[1].starts === '2026-12-01' && sl[1].qr === true && !('image_url' in sl[1]), sl);
  check('the picture beside it is as it was', sl[0].image_url === pic.image_url && sl[0].seconds === 7, sl[0]);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: v1, seconds: 999 }] } }), env(bucket()), J);
  check('seconds past 45 are held to 45', r.status === 200 && screenRow().slides[0].seconds === 45, screenRow().slides);
  world();
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: v1 }, { video_url: v2 }, { video_url: v3 }] } }), env(bucket()), J);
  check('three videos: refused in words, nothing changed', r.status === 400 && /3 videos/.test(r.body.error) && /up to 2/.test(r.body.error) && (screenRow().slides || []).length === 1, r);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: BASE + ELSEWHERE + '/1-aaa.mp4' }] } }), env(bucket()), J);
  check('another venue\'s video: refused', r.status === 400 && /Upload the video on this page/.test(r.body.error), r);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: 'https://evil.example/screen-video/' + ROYAL + '/1-aaa.mp4' }] } }), env(bucket()), J);
  check('an address that is not ours: refused', r.status === 400, r);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: BASE + ROYAL + '/../x.mp4' }] } }), env(bucket()), J);
  check('a path that climbs out of the folder: refused', r.status === 400, r);
  var cl = vpbCleanSlides([{ video_url: 'https://evil.example/a.mp4' }, { video_url: v1 }, { video_url: v2 }, { video_url: v3 }, pic]);
  check('vpbCleanSlides keeps two of our videos and the picture, drops the foreign one and the third', cl.length === 3 && cl[0].video_url === v1 && cl[1].video_url === v2 && cl[2].image_url === pic.image_url, cl);

  print('\nwhat the page is told');
  world();
  r = await vpbScreenGet(req(OWNER, { json: { venue_id: ROYAL } }), env(null), J);
  check('no bucket: videos_on false', r.status === 200 && r.body.videos_on === false, r.body);
  r = await vpbScreenGet(req(OWNER, { json: { venue_id: ROYAL } }), env(bucket()), J);
  check('bucket bound: videos_on true, 2 videos, 45 s, 50 MB', r.body.videos_on === true && r.body.videos_max === 2 && r.body.video_seconds_max === 45 && r.body.video_bytes_max === 50 * 1024 * 1024, r.body);

  print('\nthe file, to a TV');
  B = bucket();
  var bytes = mp4(5, { pad: 200 }), key = ROYAL + '/9-zzz.mp4';
  await B.put(key, bytes, { httpMetadata: { contentType: 'video/mp4' } });
  var g = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + key }), env(B), '/screen-video/' + key, CORS);
  check('200, the whole file', g.status === 200 && g.body.length === bytes.length && g.headers['Content-Length'] === String(bytes.length), { s: g.status, h: g.headers });
  check('video/mp4, a year\'s cache, ranges, and the site\'s CORS', g.headers['Content-Type'] === 'video/mp4' && /max-age=31536000/.test(g.headers['Cache-Control'])
        && g.headers['Accept-Ranges'] === 'bytes' && g.headers['Access-Control-Allow-Origin'] === 'https://www.venueplay.com.au', g.headers);
  var rq = req(null, { method: 'GET', path: '/screen-video/' + key }); var rh = rq.headers.get; rq.headers.get = function (k) { return k === 'Range' ? 'bytes=10-19' : rh(k); };
  g = await vpbScreenVideoFile(rq, env(B), '/screen-video/' + key, CORS);
  check('Range bytes=10-19: 206, those ten bytes, Content-Range', g.status === 206 && g.body.length === 10 && g.body[0] === bytes[10] && g.headers['Content-Range'] === 'bytes 10-19/' + bytes.length, { s: g.status, h: g.headers });
  rq.headers.get = function (k) { return k === 'Range' ? 'bytes=-4' : rh(k); };
  g = await vpbScreenVideoFile(rq, env(B), '/screen-video/' + key, CORS);
  check('Range bytes=-4: the last four', g.status === 206 && g.body.length === 4 && g.body[3] === bytes[bytes.length - 1], g.status);
  rq.headers.get = function (k) { return k === 'Range' ? 'bytes=99999-' : rh(k); };
  g = await vpbScreenVideoFile(rq, env(B), '/screen-video/' + key, CORS);
  check('a range past the end: 416', g.status === 416, g.status);
  g = await vpbScreenVideoFile(req(null, { method: 'GET' }), env(B), '/screen-video/' + ROYAL + '/nope.mp4', CORS);
  check('a file that is not there: 404', g.status === 404, g.status);
  g = await vpbScreenVideoFile(req(null, { method: 'GET' }), env(B), '/screen-video/' + ROYAL + '/x.png', CORS);
  check('not a video name: 404', g.status === 404, g.status);
  g = await vpbScreenVideoFile(req(null, { method: 'GET' }), env(null), '/screen-video/' + key, CORS);
  check('no bucket: 404', g.status === 404, g.status);
  var W = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  check('the route is wired for GET and HEAD at /screen-video/, and the upload route at /account/screen-video-upload',
        /\(request\.method === 'GET' \|\| request\.method === 'HEAD'\) && path\.indexOf\('\/screen-video\/'\) === 0 && typeof vpbScreenVideoFile === 'function'\) return await vpbScreenVideoFile\(request, env, path, cors\)/.test(W)
        && /path === '\/account\/screen-video-upload' && typeof vpbScreenVideoUpload === 'function'\) return await vpbScreenVideoUpload\(request, env, json\)/.test(W));
  check('the monthly report counts a video under v:<file>, and calls it "A video slide"', vprSlideKey({ video_url: v1 }) === 'v:1-aaa.mp4' && vprSlideLabel('v:1-aaa.mp4', {}) === 'A video slide');
  var toml = readFile('venueplay-backend/worker/deploy-api/wrangler.toml');
  check('the deploy file does NOT bind a bucket yet (a deploy naming a missing bucket fails)', !/^\s*\[\[r2_buckets\]\]/m.test(toml) && /^# \[\[r2_buckets\]\]/m.test(toml) && /# binding = "VP_VIDEOS"/.test(toml));

  /* ================= the TV ================= */
  print('\nthe TV: /app/vp-videoslide.js');
  var CS = {}, FETCHED = [], NOW = 1000000;
  var realNow = Date.now; Date.now = function () { return NOW; };
  var win = {
    caches: { open: function () { return Promise.resolve({
      match: function (u) { return Promise.resolve(CS[u] || null); },
      put: function (u, r) { CS[u] = r; return Promise.resolve(); },
      keys: function () { return Promise.resolve(Object.keys(CS).map(function (u) { return { url: u }; })); },
      'delete': function (r) { delete CS[r.url]; return Promise.resolve(true); } }); } },
    fetch: function (u) { FETCHED.push(u); var resp = { ok: true, status: 200, clone: function () { return resp; }, blob: function () { return Promise.resolve({ size: 1234 }); } }; return Promise.resolve(resp); },
    URL: { createObjectURL: function () { return 'blob:tv/' + FETCHED.length; }, revokeObjectURL: function () {} },
  };
  (function () { var window = win; eval(readFile('venueplay/app/vp-videoslide.js')); })();
  var VS = win.VPVideoSlide;
  check('ok(): our address yes; a foreign host, a .png, a climb out of the folder no', VS.ok(v1) && !VS.ok('https://evil.example/screen-video/' + ROYAL + '/1.mp4') && !VS.ok(BASE + ROYAL + '/x.png') && !VS.ok(BASE + ROYAL + '/../x.mp4'));
  check('the TV and the Worker agree on every one of those', [v1, v2, 'https://evil.example/screen-video/' + ROYAL + '/1.mp4', BASE + ROYAL + '/x.png', BASE + ROYAL + '/../x.mp4', BASE + 'nope/1.mp4']
        .every(function (u) { return VS.ok(u) === vpbOurVideoUrl(u); }));
  var hv = VS.html(v1);
  check('html(): a muted, inline video, no controls, no autoplay attribute fighting the clock', /^<video class="advid" muted playsinline/.test(hv) && !/controls/.test(hv) && !/autoplay/.test(hv) && hv.indexOf('data-vp-video="' + v1 + '"') > 0, hv);
  check('html() of a foreign address is nothing', VS.html('https://evil.example/a.mp4') === '');
  check('key(): v:<file>, the Worker\'s rule', VS.key(v1) === vprSlideKey({ video_url: v1 }));
  check('not ready before it is fetched', VS.ready(v1) === false);
  var told = 0; VS.prepare(v1, function (good) { if (good) told++; }); VS.prepare(v1, function (good) { if (good) told++; });
  await Promise.resolve(); for (var t = 0; t < 10; t++) await Promise.resolve();
  check('prepare(): fetched ONCE, kept in Cache Storage, ready, both waiters told', FETCHED.length === 1 && !!CS[v1] && VS.ready(v1) && told === 2, { f: FETCHED, told: told });
  VS._state[v1] = undefined; delete VS._state[v1];
  VS.prepare(v1); for (t = 0; t < 10; t++) await Promise.resolve();
  check('a reload finds its copy: no second download', FETCHED.length === 1 && VS.ready(v1), FETCHED);
  VS.prepare(v2); for (t = 0; t < 10; t++) await Promise.resolve();
  VS.prune([v1]); for (t = 0; t < 10; t++) await Promise.resolve();
  check('prune(): a video taken off the list is deleted from the TV, the other kept', !CS[v2] && !!CS[v1] && !VS.ready(v2) && VS.ready(v1), Object.keys(CS));

  /* stand-in video elements on a stand-in wall */
  function vidEl(url, lit) {
    var ad = { classList: { contains: function (c) { return c === 'ad' || (c === 'show' && ad.lit); } }, lit: lit, parentNode: null };
    var at = {};
    var v = { parentNode: ad, attrs: { 'data-vp-video': url }, paused: true, ended: false, currentTime: 0, duration: 21, plays: 0, pauses: 0, ev: {},
      getAttribute: function (k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute: function (k, x) { this.attrs[k] = x; }, removeAttribute: function (k) { delete this.attrs[k]; },
      addEventListener: function (n, f) { this.ev[n] = f; }, load: function () {}, play: function () { this.paused = false; this.plays++; return Promise.resolve(); }, pause: function () { this.paused = true; this.pauses++; } };
    return v;
  }
  var lit = vidEl(v1, true), dark = vidEl(v1, false), bad = [];
  dark.__vpPlaying = true; dark.paused = false; dark.currentTime = 7;
  var host = { querySelectorAll: function () { return [lit, dark]; } };
  VS.tick(host, function (v) { return v === lit ? 6500 : 0; }, function (u) { bad.push(u); });
  check('the lit video is given this TV\'s copy, and plays muted from 6.5 s in (the clock\'s place)', lit.attrs.src === VS._state[v1].src && lit.plays === 1 && lit.currentTime === 6.5 && lit.muted === true && lit.controls === false, lit);
  check('the one not lit is stopped and rewound', dark.paused === true && dark.currentTime === 0 && dark.__vpPlaying === false, dark);
  lit.currentTime = 7; NOW += 500; VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  lit.currentTime = 7.5; NOW += 500; VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  check('playing on: not played again, not reported', lit.plays === 1 && bad.length === 0);
  NOW += 4500; VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  check('lit with the picture stood still for over 4 s: reported once as a bad video', bad.length === 1 && bad[0] === v1, bad);
  NOW += 4500; VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  check('and only once', bad.length === 1, bad);
  var errV = vidEl(v1, true); host = { querySelectorAll: function () { return [errV]; } };
  VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  errV.ev.error.call(errV);
  check('a player error is reported as a bad video', bad.length === 2, bad);
  var endV = vidEl(v1, true); host = { querySelectorAll: function () { return [endV]; } };
  VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  endV.ended = true; NOW += 9000; VS.tick(host, function () { return 0; }, function (u) { bad.push(u); });
  check('a video that has finished, waiting out its slide, is not a bad one', bad.length === 2, bad);
  VS.stopAll(host);
  check('stopAll(): a game has the screen, the video stops and rewinds', endV.paused === true && endV.currentTime === 0 && endV.__vpPlaying === false);
  Date.now = realNow;

  print('\nthe TV: tv.html\'s own loop');
  var TV = readFile('venueplay/tv.html');
  var ADS = { slides: [pic, { video_url: v2, seconds: 8 }, { video_url: v1, seconds: 21 }] }, BAD_IMG = {}, PREP = [], PRUNED = [];
  var window = { VPVideoSlide: { ok: VS.ok, ready: function (u) { return u === v1; }, prepare: function (u, cb) { PREP.push([u, cb]); } } };
  var VPVideoSlide = window.VPVideoSlide;   // a page's window properties are also bare names
  function slideVisible() { return true; } function rafflesOnWall() { return []; } function setupSlideWanted() { return false; }
  var holdVenueName = 'The Royal', VENUE_TZ = 'Australia/Brisbane'; function venuePending() { return false; }
  function videoArrived() {} function videoPrune(s) { PRUNED.push(s.length); }
  eval(liftFrom(TV, 'loopEntries', 'tv.html'));
  var ent = loopEntries().filter(function (e) { return e.type === 'slide'; }).map(function (e) { return e.slide.image_url || e.slide.video_url; });
  check('the video this TV holds is in the loop; the one still coming is not', ent.length === 2 && ent[0] === pic.image_url && ent[1] === v1, ent);
  check('the one still coming is fetched on the side, and the loop is rebuilt when it lands (videoArrived)', PREP.length === 1 && PREP[0][0] === v2 && PREP[0][1] === videoArrived, PREP);
  check('copies are pruned against the venue\'s list', PRUNED.length === 1 && PRUNED[0] === 3, PRUNED);
  BAD_IMG[v1] = 1;
  ent = loopEntries().filter(function (e) { return e.type === 'slide'; });
  check('a video this TV could not play stays out of the loop', ent.length === 1 && ent[0].slide.image_url === pic.image_url, ent);
  ADS.slides = [{ video_url: 'https://evil.example/screen-video/' + ROYAL + '/1.mp4', seconds: 8 }];
  ent = loopEntries().filter(function (e) { return e.type === 'slide'; });
  check('a foreign video address never joins the loop', ent.length === 0, ent);
  var inner = liftFrom(TV, 'entryInner', 'tv.html');
  check('entryInner draws a video slide only through VPVideoSlide.html (ours only), with its QR', /if\(s\.video_url\)\{[^}]*VPVideoSlide\.html\(String\(s\.video_url\)\)[^}]*\n\s*return vh \? vh\+slideQrHtml\(s\) : "";/.test(inner), inner.slice(0, 200));
  check('a video slide is full-bleed like a photo (ad-photo)', /div\.querySelector\("\.adimg"\) \|\| div\.querySelector\("\.advid"\)\) div\.className\+=" ad-photo"/.test(TV));
  check('tv.html loads /app/vp-videoslide.js', /<script src="\/app\/vp-videoslide\.js"><\/script>/.test(TV));
  check('the tick plays videos only while the ads are up, and stops them all when a game has the screen',
        /if\(tvMode==="ads"\) VPVideoSlide\.tick\(\$\("tvAds"\), videoOffset, videoBad\); else VPVideoSlide\.stopAll\(\$\("tvAds"\)\);/.test(TV));
  var shownKey = liftFrom(TV, 'tvShownKey', 'tv.html');
  eval(shownKey);
  check('tvShownKey counts a video under the Worker\'s key', tvShownKey({ type: 'slide', slide: { video_url: v1 } }) === vprSlideKey({ video_url: v1 }));

  print('\nthe account page');
  var BILL = readFile('venueplay/app/billing.html');
  check('+ Add a video starts hidden, and shows only when the Worker says videos_on', /<button class="addbtn" id="addVideo" type="button" hidden>\+ Add a video<\/button>/.test(BILL)
        && /var av = \$\("addVideo"\); if \(av\) av\.hidden = !screenVideo\.on;/.test(BILL) && /on: cfg\.videos_on === true/.test(BILL));
  check('the page quotes the Worker\'s numbers (videos_max, video_seconds_max, video_bytes_max)', /max: parseInt\(cfg\.videos_max,10\)/.test(BILL) && /secs: parseInt\(cfg\.video_seconds_max,10\)/.test(BILL) && /bytes: parseInt\(cfg\.video_bytes_max,10\)/.test(BILL));
  check('the file itself is sent (no base64), with the venue in the address', /fetch\(VP_WORKER \+ "\/account\/screen-video-upload\?venue_id=" \+ encodeURIComponent\(forVenue\), \{ method:"POST", headers:h, body:file \}\)/.test(BILL));
  check('a video is saved as { video_url, seconds } with the Worker\'s seconds, never a typed number', /s = \{ video_url:url, seconds: parseInt\(row\.getAttribute\("data-secs"\),10\) \|\| 0 \}/.test(BILL) && !/videoRow[\s\S]{0,1500}class="ad-secs"/.test(BILL.slice(BILL.indexOf('function videoRow('), BILL.indexOf('function videoThumb('))));
  var vcopy = BILL.slice(BILL.indexOf('function videoRow('), BILL.indexOf('function fillScreen(')) + BILL.slice(BILL.indexOf('One image or video each'), BILL.indexOf('One image or video each') + 300);
  check('the new words: no em dash, never "VenuePlay"', vcopy.indexOf('—') === -1 && vcopy.indexOf('VenuePlay') === -1);

  finished = true;
  print('\n' + (fails ? fails + ' FAILED of ' + ran : 'all ' + ran + ' checks passed'));
})().catch(function (e) { fails++; print('  FAIL threw: ' + e + '\n' + (e && e.stack)); print('\n' + fails + ' FAILED'); });
