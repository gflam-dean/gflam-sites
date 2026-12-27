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

   Since the review of 18 Nov 2026 (~/venue-enrich/reports/review-256-18nov.md), with a stand-in R2 that answers its
   lists IN PAGES with a cursor and a database that answers with copies:
     the body               no Content-Length = 411 unread; a body past its length or past 50MB cut off as it
                            arrives (counted reads), never buffered whole; an honest one put back together
     the folder's ceiling   2 on the screen + 1 on its way, refused before the body is read; unsaved uploads
                            older than 15 minutes deleted first; a failed read (database or bucket) refuses and
                            deletes nothing; another venue's folder never touched; 20 video uploads a day, and
                            a count that cannot be made (or an upload that cannot be recorded) refuses: fails closed
     the save               Remove and Change delete the old file at once, a failed save deletes nothing, the
                            seconds come from the file's own record, a file the bucket lacks is refused
     the retention sweep    the game Worker's sweepRetention RUN: a closed venue's folder emptied over pages,
                            its video slides taken off its screen row; a list that cannot finish = not stamped
     one copy               the VIDEO STORE block identical in its source and both Workers
     the file route         nosniff, inline, a sandbox CSP, a day's cache, 304 on a matching ETag
     the TV                 a failed download waits 1, 2, 4... minutes (up to an hour) and says nothing

   Since the review of 30 Nov 2026 (~/venue-enrich/builds/review-256-fix-30nov.md, the SHOULDs): the gate's exact
   count at said - 1, said and said + 1 bytes with the stand-in FixedLengthStream passing all (FLS_PASS); every try
   counted before the body is read (40 a day beside the 20 uploads); a folder the sweep cannot clear 3 nights running
   noted in vp_admin_audit and named in video_stuck with an ALERT line.

   Run from the repo root:  jsc tools/test-video-slides-256.js
*/
load('tools/rig-billing-worker.js');
/* THE DATABASE ANSWERS WITH A COPY. The rig hands back its own row objects, so a row read before a save would change
   under the reader when the save lands; the real database never does that, and the save's "what was there before"
   (which videos to delete) depends on it. Reads of the database are copied here, for this suite only. */
(function () {
  var f0 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    return f0(url, opts).then(function (r) {
      if (String(url).indexOf('/rest/v1/') === -1 || ((opts && opts.method) || 'GET') !== 'GET') return r;
      var j = r.json; r.json = function () { return j.call(r).then(function (b) { return JSON.parse(JSON.stringify(b)); }); }; return r;
    });
  };
})();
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

/* ---- a stand-in R2 bucket: put, head, get (with a range), list (IN PAGES, with a cursor, as R2 answers: pageSize
   per page, 1000 by default) and delete (one key or a list), as the Workers runtime has them ---- */
function bucket(pageSize) {
  var objs = {};
  var b = {
    objs: objs, lists: 0, deleted: [], gets: 0, ranges: [], brokenCursor: false, peak: 0, putsInFlight: 0, sizeLie: 0, stopAt: 0,
    /* put() takes bytes, or a STREAM (getReader) as the upload hands it since 30 Nov 2026: read a chunk at a time, and at
       every chunk the bytes the Worker holds are counted (MEM_NOW: the chunk in hand, anything queued in the stand-in
       streams, the boxes every upload gate keeps). A stream that errors stores nothing (R2 does not keep half a file).
       It answers { key, size } as R2's R2Object does; sizeLie adds to that size (a store that kept the wrong length).
       stopAt > 0: it stops reading once it holds that many bytes and answers as if all was well (a store that
       finished early; with sizeLie it can even claim the declared size). */
    put: async function (k, bytes, o) {
      if (bytes && typeof bytes.getReader === 'function') {
        var rd = bytes.getReader(), got = [], n = 0; b.putsInFlight++;
        try {
          for (;;) {
            var r = await rd.read(); if (r.done) break;
            got.push(r.value); n += r.value.length; HAND += r.value.length;
            b.peak = Math.max(b.peak, MEM_NOW()); MEM_PEAK = Math.max(MEM_PEAK, MEM_NOW());
            await Promise.resolve();   // let another upload in flight take its turn
            HAND -= r.value.length;
            if (b.stopAt && n >= b.stopAt) break;
          }
        } finally { b.putsInFlight--; }
        var all = new Uint8Array(n), at = 0; got.forEach(function (c) { all.set(c, at); at += c.length; }); bytes = all;
      }
      objs[k] = { bytes: bytes, meta: (o && o.httpMetadata) || {}, custom: (o && o.customMetadata) || {}, uploaded: new Date(Date.now()) };
      return { key: k, size: bytes.length + b.sizeLie };
    },
    head: function (k) { var o = objs[k]; return Promise.resolve(o ? { size: o.bytes.length, httpMetadata: o.meta, customMetadata: o.custom, httpEtag: '"e1"', uploaded: o.uploaded } : null); },
    get: function (k, opt) {
      b.gets++;
      var o = objs[k]; if (!o) return Promise.resolve(null);
      var r = opt && opt.range, by = r ? o.bytes.slice(r.offset, r.offset + r.length) : o.bytes;
      b.ranges.push(r ? r.length : -1);
      return Promise.resolve({ body: by, size: o.bytes.length, httpMetadata: o.meta,
                               arrayBuffer: function () { var c = by.slice(0); return Promise.resolve(c.buffer); } });
    },
    list: function (o) {
      b.lists++;
      var keys = Object.keys(objs).filter(function (k) { return k.indexOf((o && o.prefix) || '') === 0; }).sort();
      var ps = pageSize || 1000, from = o && o.cursor ? +o.cursor : 0, page = keys.slice(from, from + ps), more = from + ps < keys.length;
      return Promise.resolve({ objects: page.map(function (k) { return { key: k, size: objs[k].bytes.length, uploaded: objs[k].uploaded }; }),
                               truncated: more, cursor: more && !b.brokenCursor ? String(from + ps) : undefined });
    },
    'delete': function (ks) { (Array.isArray(ks) ? ks : [ks]).forEach(function (k) { b.deleted.push(k); delete objs[k]; }); return Promise.resolve(); },
  };
  return b;
}
/* A file already in the bucket, as an upload left it: seconds in its own record, uploaded minsAgo minutes ago. */
function seed(B, key, secs, minsAgo) {
  B.objs[key] = { bytes: mp4(secs || 10), meta: { contentType: 'video/mp4' }, custom: secs ? { seconds: String(secs) } : {}, uploaded: new Date(Date.now() - (minsAgo || 0) * 60000) };
}
/* jsc has no crypto: a stand-in that counts its calls, so a test can see the file name came from it. */
var CRYPTO_CALLS = 0, _rnd = 7;
if (typeof crypto === 'undefined') crypto = {};
crypto.getRandomValues = function (a) { CRYPTO_CALLS++; for (var i = 0; i < a.length; i++) { _rnd = (_rnd * 1103515245 + 12345) & 0x7fffffff; a[i] = _rnd & 255; } return a; };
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

/* STREAMS, which jsc lacks (30 Nov 2026, review M1: the upload streams into the bucket). The smallest TransformStream
   and FixedLengthStream the upload uses, PULL driven as the runtime's are: a read at the end pulls one chunk from the
   stream before it, through transform(); a throw in transform or flush errors the stream (every later read throws it)
   and cancels the source. FixedLengthStream(n) errors past n bytes, or short of n at the end, as the runtime's does.
   STREAM_HELD is the bytes queued inside them right now. Extended minimally for this suite only. */
var STREAM_HELD = 0, HAND = 0, MEM_PEAK = 0, GATES = [];
function MEM_NOW() { return STREAM_HELD + HAND + GATES.reduce(function (n, g) { return n + g.keptBytes; }, 0); }
function fakeReadable(pull, cancel) {
  return { getReader: function () { return { read: pull, cancel: cancel }; },
           pipeThrough: function (ts) { ts.writable.__from(this.getReader()); return ts.readable; } };
}
function FakeTransformStream(t) {
  t = t || {}; var q = [], src = null, ended = false, err = null;
  var ctl = { enqueue: function (c) { q.push(c); STREAM_HELD += c.length; }, error: function (e) { if (!err) err = e; } };
  this.writable = { __from: function (r) { src = r; } };
  this.readable = fakeReadable(async function () {
    for (;;) {
      if (err) throw err;
      if (q.length) { var c = q.shift(); STREAM_HELD -= c.length; return { done: false, value: c }; }
      if (ended) return { done: true };
      try {
        var r = await src.read();
        if (r.done) { ended = true; if (t.flush) await t.flush(ctl); }
        else await t.transform(r.value, ctl);
      } catch (e) { if (!err) err = e; try { await src.cancel(); } catch (_) {} }
    }
  }, function () { ended = true; return src ? src.cancel() : Promise.resolve(); });
}
if (typeof TransformStream === 'undefined') TransformStream = FakeTransformStream;
/* FLS_PASS (review 30 Nov 2026, S1): the stand-in FixedLengthStream refusing a wrong length on its own HID the gate's
   own count (an off by one in the gate went unseen). With FLS_PASS it passes every byte through unchecked, so the
   exact-boundary tests below see the gate, and the check after the put, alone. */
var FLS_PASS = false;
if (typeof FixedLengthStream === 'undefined') FixedLengthStream = function (n) {
  var seen = 0;
  if (FLS_PASS) { FakeTransformStream.call(this, { transform: function (c, ctl) { ctl.enqueue(c); } }); return; }
  FakeTransformStream.call(this, {
    transform: function (c, ctl) { seen += c.length; if (seen > n) throw new Error('FixedLengthStream: more than ' + n); ctl.enqueue(c); },
    flush: function () { if (seen !== n) throw new Error('FixedLengthStream: ' + seen + ' of ' + n); } });
};
/* Every upload gate the Worker makes is kept here, so the bytes it holds count toward MEM_NOW. */
(function () { var real = vpbVideoGate; vpbVideoGate = function () { var x = real.apply(null, arguments); GATES.push(x.gate); return x; }; })();
/* A video of about `mb` MB as a phone sends it, in `chunk`-byte pieces of one shared zero block (so the suite never
   builds the file itself): ftyp, one mdat box of picture data, and moov at the end (or the front). */
function bigVideo(mb, secs, opts) {
  opts = opts || {};
  var chunk = opts.chunk || 65536, pieces = Math.floor(mb * 1024 * 1024 / chunk), zero = new Uint8Array(chunk);
  var ftyp = boxB('ftyp', str('isom').concat(be32(512), str('isomiso2avc1mp41')));
  var moov = boxB('moov', boxB('trak', [0, 0, 0, 0]).concat(mvhd(600, Math.round(secs * 600))));
  if (opts.moovPad) { var mp = []; for (var i = 0; i < opts.moovPad; i++) mp.push(0); moov = boxB('moov', mp.concat(mvhd(600, Math.round(secs * 600)))); }
  var mdatHead = be32(8 + pieces * chunk).concat(str('mdat'));
  var list = [];
  if (opts.moovFirst) list.push(new Uint8Array(ftyp.concat(moov, mdatHead))); else list.push(new Uint8Array(ftyp.concat(mdatHead)));
  for (var p = 0; p < pieces; p++) list.push(zero);
  if (!opts.moovFirst) list.push(new Uint8Array(moov));
  return list;
}
function U(n) { return '50000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
function V(n) { return '60000000-0000-4000-8000-' + ('000000000000' + n).slice(-12); }
var OWNER = U(1), MANAGER = U(2), NOADS = U(3), HOST = U(4), STRANGER = U(5);
var ROYAL = V(1), ELSEWHERE = V(2);
var BASE = 'https://api.venueplay.com.au/screen-video/';
/* A request as the runtime hands it over. The body is a STREAM (body.getReader) handing out opts.chunk bytes a read,
   or opts.chunks (a list of Uint8Arrays) as they are; every read is counted in PULLS. Content-Length is the body's
   real length unless opts.length says otherwise, or opts.noLength leaves it off (a chunked upload). arrayBuffer()
   is counted in WHOLE: the upload must never buffer the body whole. */
var PULLS = 0, WHOLE = 0;
function req(user, opts) {
  opts = opts || {};
  var h = { Authorization: user ? 'Bearer ' + user : '', 'X-VP-Venue': ROYAL, 'Content-Type': opts.type === undefined ? 'video/mp4' : opts.type };
  var bytes = opts.bytes || new Uint8Array(0), txt = opts.json ? JSON.stringify(opts.json) : '';
  if (opts.length !== undefined) h['Content-Length'] = String(opts.length);
  else if (!opts.noLength && !opts.json && !opts.method) h['Content-Length'] = String(opts.chunks ? opts.chunks.reduce(function (n, c) { return n + c.length; }, 0) : bytes.length);
  for (var hk in (opts.headers || {})) h[hk] = opts.headers[hk];
  var chunks = opts.chunks || null, at = 0, csz = opts.chunk || 65536;
  return { url: 'https://api.venueplay.com.au' + (opts.path || '/account/screen-video-upload?venue_id=' + (opts.venue || ROYAL)), method: opts.method || 'POST',
    headers: { get: function (k) { return h[k] || null; } },
    body: fakeReadable(function () {
        PULLS++;
        if (chunks) return Promise.resolve(at < chunks.length ? { done: false, value: chunks[at++] } : { done: true });
        if (at >= bytes.length) return Promise.resolve({ done: true });
        var c = bytes.slice(at, at + csz); at += csz; return Promise.resolve({ done: false, value: c });
      }, function () { return Promise.resolve(); }),
    arrayBuffer: function () { WHOLE++; return Promise.resolve(bytes.buffer); },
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
/* The bucket is the store, VPA_VIDEO_SLIDES the switch (2 Dec 2026). A bound bucket here also sets the switch to '1'
   (every venue) unless the call names one: flag null = the variable not set at all. The switch's own checks are in
   "the switch: VPA_VIDEO_SLIDES". */
function env(withBucket, flag) {
  var e = Object.assign({}, ENV); delete e.VPA_VIDEO_SLIDES;
  if (withBucket) e.VP_VIDEOS = withBucket;
  var f = flag === undefined ? (withBucket ? '1' : null) : flag;
  if (f !== null) e.VPA_VIDEO_SLIDES = f;
  return e;
}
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
  check('stored as video/mp4 with a day\'s cache (not a year: a deleted video must not live on in browsers)', B.objs[keys[0]].meta.contentType === 'video/mp4' && B.objs[keys[0]].meta.cacheControl === 'public, max-age=86400', B.objs[keys[0]].meta);
  /* Changed by hand 30 Nov 2026 (review M1): the body streams into the bucket before its moov box arrives, so no
     length can go with it; the save reads the length back from the file (vpbStoredVideoSeconds). */
  var sl0 = await vpbStoredVideoSeconds(B, keys[0], B.objs[keys[0]].bytes.length);
  check('no length goes with the stream (customMetadata empty); the file\'s own header, read back from the bucket, says 20.2 s', !B.objs[keys[0]].custom.seconds && sl0.ok && Math.abs(sl0.seconds - 20.2) < 0.01, { c: B.objs[keys[0]].custom, s: sl0 });
  check('the file name is the time and 16 hex from the crypto generator (never Math.random)', /^\d{13}-[0-9a-f]{16}\.mp4$/.test(keys[0].split('/')[1]) && CRYPTO_CALLS > 0, keys[0]);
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
  var SB = bucket(); seed(SB, ROYAL + '/1-aaa.mp4', 21); seed(SB, ROYAL + '/2-bbb.mov', 8); seed(SB, ROYAL + '/3-ccc.mp4', 5);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: v1, seconds: 21, starts: '2026-12-01', qr: true }] } }), env(SB), J);
  check('a picture and a video: saved', r.status === 200 && r.body.ok === true, r);
  var sl = screenRow().slides || [];
  check('the video is stored as { video_url, seconds, starts, qr }', sl.length === 2 && sl[1].video_url === v1 && sl[1].seconds === 21 && sl[1].starts === '2026-12-01' && sl[1].qr === true && !('image_url' in sl[1]), sl);
  check('the picture beside it is as it was', sl[0].image_url === pic.image_url && sl[0].seconds === 7, sl[0]);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: v1, seconds: 5 }] } }), env(SB), J);
  check('the seconds are the file\'s own (21, from its record), not the page\'s 5', r.status === 200 && screenRow().slides[0].seconds === 21, screenRow().slides);
  SB.objs[ROYAL + '/1-aaa.mp4'].custom = {};
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: v1, seconds: 999 }] } }), env(SB), J);
  /* Changed by hand 30 Nov 2026 (review M1): a file with no length on record now has it read from the file itself. */
  check('a file with no length on record: its length read from the file itself (21), not the page\'s 999', r.status === 200 && screenRow().slides[0].seconds === 21, screenRow().slides);
  SB.objs[ROYAL + '/1-aaa.mp4'].bytes = mp4(21, { noMoov: true }); SB.ranges = [];
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: v1, seconds: 999 }] } }), env(SB), J);
  check('a file whose header cannot be read either: the page\'s seconds, held to 45; read in ranges only, never whole', r.status === 200 && screenRow().slides[0].seconds === 45
        && SB.ranges.length > 0 && SB.ranges.every(function (n) { return n > 0; }), { s: screenRow().slides, ranges: SB.ranges });
  SB.objs[ROYAL + '/1-aaa.mp4'].bytes = mp4(21);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: BASE + ROYAL + '/7-gone.mp4', seconds: 9 }] } }), env(SB), J);
  check('a video the bucket does not hold: refused in words, nothing changed', r.status === 400 && /no longer stored/.test(r.body.error) && screenRow().slides[0].video_url === v1, r);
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

  /* THE BUCKET IS NOT THE SWITCH (review 2 Dec 2026, INBOX 1028 item 4): binding VP_VIDEOS must not offer videos to
     every venue at once. VPA_VIDEO_SLIDES trimmed: exactly '1' = every venue; a comma list of venue ids = only those;
     anything else = nobody. Only the offer (videos_on, the upload) reads it; serving, save, restore, sweeps do not. */
  print('\nthe switch: VPA_VIDEO_SLIDES');
  async function offered(flag, user, venue) {
    world();
    var g0 = await vpbScreenGet(req(user || OWNER, { json: { venue_id: venue || ROYAL } }), env(bucket(), flag), J);
    return g0.status === 200 && g0.body.videos_on === true;
  }
  async function upload(flag, user, venue) {
    world(); var B0 = bucket();
    var u0 = await vpbScreenVideoUpload(req(user || OWNER, { bytes: mp4(10), venue: venue || ROYAL }), env(B0, flag), J);
    return { r: u0, stored: Object.keys(B0.objs).length, audits: DB.vp_admin_audit.length };
  }
  check('bucket bound, the switch NOT set: videos_on false (binding alone offers nothing)', (await offered(null)) === false);
  var u = await upload(null);
  check('bucket bound, the switch NOT set: the upload 409 "not switched on yet", nothing stored, no audit row',
        u.r.status === 409 && /not switched on yet/.test(u.r.body.error) && u.stored === 0 && u.audits === 0, u);
  check('switch \'1\': videos_on true', (await offered('1')) === true);
  u = await upload('1');
  check('switch \'1\': the upload is taken (200, one file stored)', u.r.status === 200 && u.stored === 1, u);
  check('switch \'1\': every venue (the other account\'s venue too)', (await offered('1', STRANGER, ELSEWHERE)) === true);
  check('switch \' 1 \' (spaces, a newline from the dashboard): trimmed, on', (await offered(' 1 ')) === true && (await offered('1\n')) === true);
  var offs = ['', ' ', '0', 'on', 'ON', 'true', 'yes', '10', '01', '1,x', 'x,1', '1;', 'all', '*'];
  var wrongOn = [];
  for (var oi = 0; oi < offs.length; oi++) if (await offered(offs[oi])) wrongOn.push(offs[oi]);
  check('blank, 0, on, true, yes, 10, 01, \'1,x\', all, * : off for everyone (exactly \'1\' only)', wrongOn.length === 0, wrongOn);
  u = await upload('true');
  check('switch \'true\': the upload refused too, nothing stored', u.r.status === 409 && u.stored === 0, u);
  var pilot = ELSEWHERE + ',' + ROYAL;
  check('a list naming this venue: on for it', (await offered(ROYAL)) === true && (await offered(pilot)) === true && (await offered(' ' + ELSEWHERE + ' , ' + ROYAL + ' ')) === true);
  check('a list naming ONE venue: the other account\'s venue stays off', (await offered(ROYAL, STRANGER, ELSEWHERE)) === false);
  u = await upload(ROYAL);
  check('a list naming this venue: its upload is taken', u.r.status === 200 && u.stored === 1, u);
  u = await upload(ROYAL, STRANGER, ELSEWHERE);
  check('a list naming ONE venue: the other venue\'s upload 409, nothing stored', u.r.status === 409 && /not switched on yet/.test(u.r.body.error) && u.stored === 0, u);
  check('a list NOT naming this venue: off', (await offered(ELSEWHERE)) === false && (await offered(V(9))) === false);
  check('ids match exactly: a prefix, or the id inside a longer word is off',
        (await offered(ROYAL.slice(0, 30))) === false && (await offered(ROYAL + 'x')) === false && (await offered('x' + ROYAL)) === false && (await offered(ROYAL + '1')) === false);
  var HEXV = 'abcdef00-0000-4000-8000-00000000000a';
  check('ids match exactly: the same id in upper case is off (no case folding)', vpbVideosOfferedFor(env(bucket(), HEXV.toUpperCase()), HEXV) === false
        && vpbVideosOfferedFor(env(bucket(), HEXV), HEXV) === true && vpbVideosOfferedFor(env(bucket(), HEXV), '') === false && vpbVideosOfferedFor(env(bucket(), ','), '') === false);
  check('the switch set but NO bucket: off (the bucket is still needed)', (await (async function () {
    world(); var g1 = await vpbScreenGet(req(OWNER, { json: { venue_id: ROYAL } }), env(null, '1'), J); return g1.body.videos_on; })()) === false);
  world();
  u = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10) }), env(null, ROYAL), J);
  check('the switch naming the venue but NO bucket: the upload 409', u.status === 409, u);

  print('\nthe switch OFF with the bucket still bound: nothing stranded');
  world(); var SB2 = bucket(), kOld = ROYAL + '/1-old.mp4', kKeep = ROYAL + '/2-keep.mp4';
  seed(SB2, kOld, 12); seed(SB2, kKeep, 14);
  screenRow().slides = [{ video_url: BASE + kOld, seconds: 12 }, { video_url: BASE + kKeep, seconds: 14 }];
  var g2 = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + kKeep }), env(SB2, null), '/screen-video/' + kKeep, CORS);
  check('a video already on a TV is still served (200) with the switch unset', g2.status === 200, { s: g2.status });
  g2 = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + kKeep }), env(SB2, '0'), '/screen-video/' + kKeep, CORS);
  check('and with the switch \'0\'', g2.status === 200, { s: g2.status });
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [{ video_url: BASE + kKeep, seconds: 14 }] } }), env(SB2, null), J);
  check('a save with the switch unset still keeps the video left on its slides (its length read from the bucket)',
        r.status === 200 && (screenRow().slides || []).some(function (s) { return s.video_url === BASE + kKeep; }), { r: r.body, slides: screenRow().slides });
  check('and still deletes the one taken off (a removed video is never stranded in the bucket)', !SB2.objs[kOld] && !!SB2.objs[kKeep], Object.keys(SB2.objs));
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [] } }), env(SB2, null), J);
  check('removing the last video with the switch unset empties the folder', r.status === 200 && Object.keys(SB2.objs).length === 0, Object.keys(SB2.objs));
  var WS = readFile('venueplay-backend/worker/venueplay-api-FULL.js'), GS = readFile('venueplay-backend/worker/venueplay-game.js');
  var srcGet = liftFrom(WS, 'vpbScreenGet', 'api-FULL'), srcUp = liftFrom(WS, 'vpbScreenVideoUpload', 'api-FULL'), srcSave = liftFrom(WS, 'vpbScreenSave', 'api-FULL'), srcFile = liftFrom(WS, 'vpbScreenVideoFile', 'api-FULL');
  check('the switch is read ONLY where a video is offered: screen-get and the upload (2 calls), never in serving or the save',
        (WS.match(/vpbVideosOfferedFor\(/g) || []).length === 3 && (WS.match(/function vpbVideosOfferedFor\(/g) || []).length === 1 && /videos_on: vpbVideosOfferedFor\(env, venue\.id\)/.test(srcGet)
        && /if \(!vpbVideosOfferedFor\(env, venueId\)\) return json\(\{ error: 'Video slides are not switched on yet/.test(srcUp)
        && !/VPA_VIDEO_SLIDES|vpbVideosOfferedFor/.test(srcSave) && !/VPA_VIDEO_SLIDES|vpbVideosOfferedFor/.test(srcFile) && /vpbVideosOn\(env\)/.test(srcFile) && /vpbVideosOn\(env\)/.test(srcSave));
  check('the restore and the game Worker\'s sweep never read the switch', !/VPA_VIDEO_SLIDES/.test(GS) && (WS.match(/VPA_VIDEO_SLIDES/g) || []).length >= 1
        && !/vpbVideosOfferedFor|VPA_VIDEO_SLIDES/.test(liftFrom(WS, 'vpaHandleScreenRestore', 'api-FULL')));

  print('\nthe file, to a TV');
  B = bucket();
  var bytes = mp4(5, { pad: 200 }), key = ROYAL + '/9-zzz.mp4';
  await B.put(key, bytes, { httpMetadata: { contentType: 'video/mp4' } });
  var g = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + key }), env(B), '/screen-video/' + key, CORS);
  check('200, the whole file', g.status === 200 && g.body.length === bytes.length && g.headers['Content-Length'] === String(bytes.length), { s: g.status, h: g.headers });
  check('video/mp4, a day\'s cache, ranges, and the site\'s CORS', g.headers['Content-Type'] === 'video/mp4' && g.headers['Cache-Control'] === 'public, max-age=86400'
        && g.headers['Accept-Ranges'] === 'bytes' && g.headers['Access-Control-Allow-Origin'] === 'https://www.venueplay.com.au', g.headers);
  check('nosniff, inline, and a sandbox that runs nothing (the bytes past the header are anybody\'s)', g.headers['X-Content-Type-Options'] === 'nosniff'
        && g.headers['Content-Disposition'] === 'inline' && g.headers['Content-Security-Policy'] === "default-src 'none'; sandbox", g.headers);
  var gets0 = B.gets;
  g = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + key, headers: { 'If-None-Match': '"e1"' } }), env(B), '/screen-video/' + key, CORS);
  check('a TV that holds this file already (If-None-Match): 304, nothing read from the bucket, nosniff still said', g.status === 304 && B.gets === gets0 && g.headers['X-Content-Type-Options'] === 'nosniff', { s: g.status, gets: B.gets - gets0 });
  g = await vpbScreenVideoFile(req(null, { method: 'GET', path: '/screen-video/' + key, headers: { 'If-None-Match': '"other"' } }), env(B), '/screen-video/' + key, CORS);
  check('a different ETag: the whole file', g.status === 200 && g.body.length === bytes.length, g.status);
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

  /* ================= what is stored, and for how long (review 18 Nov 2026) ================= */
  print('\nthe size is known before a byte is read');
  world(); B = bucket();
  PULLS = 0; WHOLE = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10), noLength: true }), env(B), J);
  check('no Content-Length (a chunked upload): 411, the body never read, nothing stored', r.status === 411 && PULLS === 0 && WHOLE === 0 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS });
  PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(10), length: 'lots' }), env(B), J);
  check('a Content-Length that is not a number: 411, never read', r.status === 411 && PULLS === 0, r);
  /* Changed by hand 30 Nov 2026 (review M1): the stream now refuses a body that does not start as a video at its
     first 8 bytes, so the over-length body starts with a real ftyp + mdat header to reach the cap. */
  var MB = new Uint8Array(1024 * 1024), sixty = []; for (var q = 0; q < 60; q++) sixty.push(MB);
  var MB0 = new Uint8Array(1024 * 1024); MB0.set(boxB('ftyp', str('isomisom')).concat(be32(0), str('mdat'))); sixty[0] = MB0;
  PULLS = 0; WHOLE = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: sixty, length: 50 * 1024 * 1024 }), env(B), J);
  check('a body that says 50MB and keeps coming (60MB): cut off at the cap, 413, never buffered whole',
        r.status === 413 && PULLS === 51 && WHOLE === 0 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS, whole: WHOLE });
  PULLS = 0;
  var small = mp4(10, { pad: 4000 });
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: small, length: 1000, chunk: 512 }), env(B), J);
  check('a body longer than its own Content-Length: cut off there, 413', r.status === 413 && PULLS === 2 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS });
  PULLS = 0; WHOLE = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(12, { pad: 300000 }), chunk: 65536 }), env(B), J);
  check('an honest upload in many pieces: put back together whole, stored, 12 s', r.status === 200 && r.body.seconds === 12 && WHOLE === 0
        && B.objs[Object.keys(B.objs)[0]].bytes.length === mp4(12, { pad: 300000 }).length, { r: r, whole: WHOLE });

  print('\nthe body streams into the bucket, never held (review 30 Nov 2026, M1)');
  world(); B = bucket(); GATES = []; MEM_PEAK = 0; STREAM_HELD = 0; HAND = 0; WHOLE = 0;
  var big = bigVideo(50 - 0.01, 30);
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: big }), env(B), J);
  var bigLen = big.reduce(function (n, c) { return n + c.length; }, 0), bk = Object.keys(B.objs)[0];
  check('a 50MB video (moov at the end), 64KB a read: stored whole, 30 s', r.status === 200 && r.body.seconds === 30 && !!bk && B.objs[bk].bytes.length === bigLen, { r: r, len: bigLen });
  check('the Worker never held more than one chunk and the kept header boxes (' + MEM_PEAK + ' bytes at most, of ' + bigLen + ')',
        MEM_PEAK > 0 && MEM_PEAK <= 65536 + GATES[0].keptBytes && GATES[0].keptBytes < 1024 && WHOLE === 0, { peak: MEM_PEAK, kept: GATES[0] && GATES[0].keptBytes });
  check('the gate kept only ftyp and moov, and the bytes it counted are the declared length', GATES[0].n === bigLen && GATES[0].kept.length >= 2
        && String.fromCharCode.apply(null, GATES[0].header().slice(4, 8)) === 'ftyp' && vpbMp4Seconds(GATES[0].header()).seconds === 30, GATES[0].n);
  world(); B = bucket(); GATES = []; MEM_PEAK = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: bigVideo(8, 12, { moovFirst: true }) }), env(B), J);
  check('moov at the front: the same, 12 s, one chunk and the header held', r.status === 200 && r.body.seconds === 12 && MEM_PEAK <= 65536 + GATES[0].keptBytes + 200 && GATES[0].keptBytes < 1024, { r: r, peak: MEM_PEAK });
  world(); B = bucket(); GATES = []; PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: bigVideo(4, 10), length: 6 * 1024 * 1024 }), env(B), J);
  check('a body SHORTER than its Content-Length (4MB said as 6MB): "did not come through", nothing kept', r.status === 400 && /did not come through/.test(r.body.error) && Object.keys(B.objs).length === 0, { r: r, left: Object.keys(B.objs) });
  world(); B = bucket(); GATES = []; PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: bigVideo(4, 10), length: 1024 * 1024 }), env(B), J);
  check('a body LONGER than its Content-Length (4MB said as 1MB): 413 at the first byte past it, nothing kept', r.status === 413 && PULLS <= 18 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS });
  world(); B = bucket(); GATES = []; PULLS = 0;
  var junk = [new Uint8Array(65536)]; for (var jq = 0; jq < 40; jq++) junk.push(new Uint8Array(65536));
  junk[0].set(str('\x00\x00\x00\x10jpegJFIF'));
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: junk }), env(B), J);
  check('a body that is not a video (labelled video/mp4, 2.6MB): refused at its first chunk, the rest never read', r.status === 400 && /did not look like/.test(r.body.error) && PULLS === 1 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS });
  world(); B = bucket(); GATES = []; MEM_PEAK = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: bigVideo(2, 10, { moovPad: 4 * 1024 * 1024 + 10 }) }), env(B), J);
  check('a moov box past the 4MB header cap: refused, nothing kept, never more than a chunk and the cap held', r.status === 400 && /how long/.test(r.body.error) && Object.keys(B.objs).length === 0 && MEM_PEAK <= 65536 * 2 + 4 * 1024 * 1024, { r: r, peak: MEM_PEAK });
  world(); B = bucket(); B.sizeLie = -1; GATES = [];
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('the bucket says it kept a size other than the one declared: refused, and the file deleted again through vpvSweep', r.status === 400 && Object.keys(B.objs).length === 0 && B.deleted.length === 1, { r: r, del: B.deleted });
  world(); B = bucket(); GATES = []; MEM_PEAK = 0;
  var both = await Promise.all([vpbScreenVideoUpload(req(OWNER, { chunks: bigVideo(20, 15) }), env(B), J), vpbScreenVideoUpload(req(MANAGER, { chunks: bigVideo(20, 25) }), env(B), J)]);
  check('two 20MB uploads at once: both stored, 15 s and 25 s', both[0].status === 200 && both[1].status === 200 && both[0].body.seconds === 15 && both[1].body.seconds === 25 && Object.keys(B.objs).length === 2, both);
  check('and together they never held more than two chunks and their two headers (' + MEM_PEAK + ' bytes)', MEM_PEAK > 65536 && MEM_PEAK <= 2 * 65536 + 2048, MEM_PEAK);
  var gq = vpbVideoGate(1000, 4096), gsrc = [new Uint8Array(boxB('ftyp', str('isomisom'))), new Uint8Array(200)], gerr = null;
  var gout = fakeReadable(function () { return Promise.resolve(gsrc.length ? { done: false, value: gsrc.shift() } : { done: true }); }, function () { return Promise.resolve(); }).pipeThrough(gq.stream).getReader();
  try { for (;;) { var gr0 = await gout.read(); if (gr0.done) break; } } catch (e) { gerr = e; }
  check('the gate by itself: a body that ends short of its declared length errors the stream, "short"', !!gerr && gq.gate.why === 'short' && gq.gate.n === 216, { e: String(gerr), g: gq.gate.why, n: gq.gate.n });
  /* EXACT BOUNDARIES (review 30 Nov 2026, S1). With FLS_PASS the stand-in FixedLengthStream checks nothing, so these
     pin the gate's own count at the declared length, one byte past it and one byte short, and the check after the put
     that the gate saw every declared byte go by. moov at the front, so the last bytes are picture data. */
  var ex = mp4(9, { moovFirst: true, pad: 4000 }), exN = ex.length, exG = function () { return GATES[GATES.length - 1] || {}; };
  var plus1 = new Uint8Array(exN + 1); plus1.set(ex); plus1[exN] = 7;
  FLS_PASS = true;
  world(); B = bucket(); GATES = [];
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: [ex.slice(0, exN - 1000), ex.slice(exN - 1000)] }), env(B), J);
  check('exactly its declared length, a chunk ending exactly at the last declared byte: stored whole, the gate saw every byte',
        r.status === 200 && Object.keys(B.objs).length === 1 && exG().n === exN && exG().why === '', { r: r, n: exG().n, why: exG().why });
  world(); B = bucket(); GATES = [];
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: [plus1.slice(0, exN - 1000), plus1.slice(exN - 1000)], length: exN }), env(B), J);
  check('ONE byte past its declared length, inside the last chunk: 413 from the gate ("too-big"), nothing kept',
        r.status === 413 && exG().why === 'too-big' && Object.keys(B.objs).length === 0, { r: r, why: exG().why, left: Object.keys(B.objs) });
  world(); B = bucket(); GATES = [];
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: [ex, new Uint8Array([7])], length: exN }), env(B), J);
  check('a chunk ending exactly at the declared length, then ONE more byte on its own: 413 from the gate, nothing kept',
        r.status === 413 && exG().why === 'too-big' && exG().n === exN + 1 && Object.keys(B.objs).length === 0, { r: r, why: exG().why, n: exG().n });
  world(); B = bucket(); GATES = [];
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: [ex.slice(0, exN - 1000), ex.slice(exN - 1000, exN - 1)], length: exN }), env(B), J);
  check('ONE byte short of its declared length: 400 from the gate ("short"), nothing kept',
        r.status === 400 && /did not come through/.test(r.body.error) && exG().why === 'short' && exG().n === exN - 1 && Object.keys(B.objs).length === 0, { r: r, why: exG().why, n: exG().n });
  world(); B = bucket(); GATES = []; B.stopAt = exN - 1; B.sizeLie = 1;
  r = await vpbScreenVideoUpload(req(OWNER, { chunks: [ex.slice(0, exN - 1), ex.slice(exN - 1)] }), env(B), J);
  check('the store stops one byte early and still claims the declared size: the gate saw one byte short, so refused and deleted',
        r.status === 400 && exG().n === exN - 1 && Object.keys(B.objs).length === 0 && B.deleted.length === 1, { r: r, n: exG().n, del: B.deleted });
  FLS_PASS = false;
  var UPSRC = liftFrom(W, 'vpbScreenVideoUpload', 'api-FULL');
  check('the upload pipes the body through the gate and a FixedLengthStream of the declared length into the bucket, and never reads it whole',
        /env\.VP_VIDEOS\.put\(key, body\.pipeThrough\(vg\.stream\)\.pipeThrough\(new FixedLengthStream\(said\)\)/.test(UPSRC) && !/arrayBuffer\(|\.text\(\)|\.json\(\)|getReader/.test(UPSRC) && !/function vpbReadCapped/.test(W));

  print('\na venue\'s folder has a ceiling (2 on the screen and 1 on its way)');
  world(); B = bucket();
  var sv1 = ROYAL + '/1-aaa.mp4', sv2 = ROYAL + '/2-bbb.mov';
  seed(B, sv1, 21, 600); seed(B, sv2, 8, 600);
  screenRow().slides = [pic, { video_url: BASE + sv1, seconds: 21 }, { video_url: BASE + sv2, seconds: 8 }];
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('two saved videos: a third, to change one, is taken', r.status === 200 && Object.keys(B.objs).length === 3, r);
  PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('a fourth while that one is on its way: 409 in words, the body never read, nothing stored',
        r.status === 409 && /already has 2 videos/.test(r.body.error) && PULLS === 0 && Object.keys(B.objs).length === 3, { r: r, pulls: PULLS });
  var pend = Object.keys(B.objs).filter(function (k) { return k !== sv1 && k !== sv2; })[0];
  B.objs[pend].uploaded = new Date(Date.now() - 16 * 60000);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('once the unsaved one is 16 minutes old it is deleted, and the upload is taken', r.status === 200 && !B.objs[pend] && B.deleted.indexOf(pend) !== -1 && Object.keys(B.objs).length === 3, { r: r, del: B.deleted });
  check('the two on the screen were never touched', !!B.objs[sv1] && !!B.objs[sv2] && B.deleted.indexOf(sv1) === -1 && B.deleted.indexOf(sv2) === -1, B.deleted);
  check('the cap is 3 files: 2 videos and the one replacing one, 50MB each', /\nconst VPB_MAX_VIDEOS = 2;\n/.test(W) && /\nconst VPB_MAX_VIDEO_OBJECTS = VPB_MAX_VIDEOS \+ 1;/.test(W) && /\nconst VPB_MAX_VIDEO_BYTES = 50 \* 1024 \* 1024;\n/.test(W));

  print('\nreads that fail refuse, and delete nothing');
  world(); B = bucket(); seed(B, sv1, 21, 600); seed(B, ROYAL + '/9-old.mp4', 5, 600);
  screenRow().slides = [{ video_url: BASE + sv1, seconds: 21 }];
  FAIL['vp_venue_screen:GET'] = 1;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('the saved slides cannot be read: 503, nothing deleted, nothing stored', r.status === 503 && B.deleted.length === 0 && Object.keys(B.objs).length === 2, { r: r, del: B.deleted });
  B.brokenCursor = true; var B2 = B;
  B = bucket(1); seed(B, sv1, 21, 600); seed(B, ROYAL + '/9-old.mp4', 5, 600); B.brokenCursor = true;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('a list page that says "more" with no cursor: 503, nothing deleted, nothing stored', r.status === 503 && B.deleted.length === 0 && Object.keys(B.objs).length === 2, { r: r, del: B.deleted });

  print('\nthe folder is read to the end, in pages');
  world(); B = bucket(2);
  seed(B, sv1, 21, 600);
  for (var o = 1; o <= 5; o++) seed(B, ROYAL + '/5-old' + o + '.mp4', 5, 30);
  seed(B, ELSEWHERE + '/5-theirs.mp4', 5, 900);
  screenRow().slides = [{ video_url: BASE + sv1, seconds: 21 }];
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('five unsaved files over three pages of two: every one deleted, then the upload taken', r.status === 200 && B.lists >= 3
        && [1, 2, 3, 4, 5].every(function (n) { return !B.objs[ROYAL + '/5-old' + n + '.mp4']; }) && !!B.objs[sv1], { r: r, lists: B.lists, left: Object.keys(B.objs) });
  check('another venue\'s folder is never listed or touched', !!B.objs[ELSEWHERE + '/5-theirs.mp4'] && B.deleted.every(function (k) { return k.indexOf(ROYAL.toLowerCase() + '/') === 0; }), B.deleted);

  print('\nuploads a day');
  world(); B = bucket();
  for (var d = 0; d < 20; d++) DB.vp_admin_audit.push({ id: 'a' + d, action: 'slide_uploaded', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: new Date(Date.now() - 3600000).toISOString() });
  PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('20 video uploads in the last day: the 21st refused (429), never read, nothing stored', r.status === 429 && PULLS === 0 && Object.keys(B.objs).length === 0, r);
  DB.vp_admin_audit.forEach(function (x, i) { if (i < 5) x.created_at = new Date(Date.now() - 25 * 3600000).toISOString(); });
  DB.vp_admin_audit.push({ id: 'p1', action: 'slide_uploaded', target: 'venue:' + ROYAL, detail: { kind: 'image' }, created_at: new Date().toISOString() });
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('uploads older than a day, and pictures, do not count', r.status === 200, r);

  print('\nevery try counts, before a byte is read (review 30 Nov 2026, S2)');
  var tries = function () { return DB.vp_admin_audit.filter(function (x) { return x.action === 'video_upload_tried'; }); };
  var ups = function () { return DB.vp_admin_audit.filter(function (x) { return x.action === 'slide_uploaded'; }); };
  world(); B = bucket();
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('an upload that is taken: one try row and one upload row, for this venue, by the owner',
        r.status === 200 && tries().length === 1 && ups().length === 1 && tries()[0].target === 'venue:' + ROYAL && tries()[0].actor_label === 'owner' && tries()[0].detail.kind === 'video', DB.vp_admin_audit);
  world(); B = bucket();
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(60) }), env(B), J);
  check('an upload refused after its body was read (60 s): its try is counted, no upload row, nothing kept',
        r.status === 400 && tries().length === 1 && ups().length === 0 && Object.keys(B.objs).length === 0, DB.vp_admin_audit);
  world(); B = bucket();
  var readTries = 0, last = null;
  for (var t = 0; t < 41; t++) { PULLS = 0; last = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(60) }), env(B), J); if (PULLS > 0) readTries++; }
  check('a signed-in owner sending refused videos over and over: 40 bodies read in a day, the 41st refused (429) unread',
        readTries === 40 && last.status === 429 && PULLS === 0 && Object.keys(B.objs).length === 0 && B.putsInFlight === 0, { read: readTries, last: last, pulls: PULLS });
  world(); B = bucket();
  for (var t2 = 0; t2 < 19; t2++) {
    var at2 = new Date(Date.now() - 3600000).toISOString();
    DB.vp_admin_audit.push({ id: 'u' + t2, action: 'slide_uploaded', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: at2 });
    DB.vp_admin_audit.push({ id: 't' + t2, action: 'video_upload_tried', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: at2 });
  }
  for (t2 = 0; t2 < 20; t2++) DB.vp_admin_audit.push({ id: 'x' + t2, action: 'video_upload_tried', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: new Date(Date.now() - 1800000).toISOString() });
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('a busy honest day (19 taken, 20 refused, so 39 tries): the 20th upload is still taken', r.status === 200, r);
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('and then the daily caps hold (20 taken, 40 tries): 429', r.status === 429, r);
  world(); B = bucket();
  for (t2 = 0; t2 < 40; t2++) DB.vp_admin_audit.push({ id: 'o' + t2, action: 'video_upload_tried', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: new Date(Date.now() - 25 * 3600000).toISOString() });
  for (t2 = 0; t2 < 40; t2++) DB.vp_admin_audit.push({ id: 'e' + t2, action: 'video_upload_tried', target: 'venue:' + ELSEWHERE, detail: { kind: 'video' }, created_at: new Date().toISOString() });
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('tries older than a day, and another venue\'s tries, do not count', r.status === 200, r);
  world(); B = bucket();
  FAIL['vp_admin_audit:POST'] = 1; PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('the try cannot be recorded (database error): 503 in words, the body never read, nothing stored',
        r.status === 503 && /Nothing was uploaded/.test(r.body.error) && PULLS === 0 && Object.keys(B.objs).length === 0 && DB.vp_admin_audit.length === 0, { r: r, pulls: PULLS });

  print('\nthe daily cap fails closed (re-review 18 Nov 2026)');
  world(); B = bucket();
  FAIL['vp_admin_audit:GET'] = 1; PULLS = 0;
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('today\'s uploads cannot be counted (database error): 503 in words, the body never read, nothing stored',
        r.status === 503 && /Nothing was uploaded/.test(r.body.error) && PULLS === 0 && Object.keys(B.objs).length === 0, { r: r, pulls: PULLS });
  check('and no audit row written for it', DB.vp_admin_audit.length === 0, DB.vp_admin_audit);
  world(); B = bucket();
  for (var d2 = 0; d2 < 1005; d2++) DB.vp_admin_audit.push({ id: 'b' + ('0000' + d2).slice(-5), action: 'slide_uploaded', target: 'venue:' + ROYAL, detail: { kind: d2 < 990 ? 'image' : 'video' }, created_at: new Date(Date.now() - 3600000).toISOString() });
  for (d2 = 0; d2 < 5; d2++) DB.vp_admin_audit.push({ id: 'c' + d2, action: 'slide_uploaded', target: 'venue:' + ROYAL, detail: { kind: 'video' }, created_at: new Date(Date.now() - 60000).toISOString() });
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  check('the count reads past the first 1000 rows (990 pictures, then 20 videos): the 21st video refused', r.status === 429 && Object.keys(B.objs).length === 0, r);
  world(); B = bucket(); seed(B, ROYAL + '/1-aaa.mp4', 21, 600);
  screenRow().slides = [{ video_url: BASE + ROYAL + '/1-aaa.mp4', seconds: 21 }];
  /* Changed by hand 30 Nov 2026 (review S2): the try is recorded before the body is read, so FAIL['vp_admin_audit:POST']
     on its own would now stop the try row, not this one. Only the slide_uploaded row (after the body) fails here. */
  var f1 = globalThis.fetch;
  globalThis.fetch = function (url, opts) {
    if (String(url).indexOf('/rest/v1/vp_admin_audit') !== -1 && opts && opts.method === 'POST' && /"slide_uploaded"/.test(String(opts.body))) FAIL['vp_admin_audit:POST'] = 1;
    return f1(url, opts);
  };
  r = await vpbScreenVideoUpload(req(OWNER, { bytes: mp4(9) }), env(B), J);
  globalThis.fetch = f1;
  check('the upload cannot be recorded (so it would not count): 503 in words, the file it stored deleted again',
        r.status === 503 && /not kept/.test(r.body.error) && Object.keys(B.objs).length === 1 && B.deleted.length === 1, { r: r, left: Object.keys(B.objs), del: B.deleted });
  check('the video already on the screen is kept', !!B.objs[ROYAL + '/1-aaa.mp4']);
  var half = bucket(); delete half.list;
  check('a bucket bound without list or delete counts as off (one copy: vpbVideosOn asks vpvBucket)', vpbVideosOn(env(half)) === false && vpbVideosOn(env(bucket())) === true);

  print('\na video taken off the slides leaves the bucket');
  world(); B = bucket(2);
  var k1 = ROYAL + '/1-aaa.mp4', k2 = ROYAL + '/2-bbb.mov', k3 = ROYAL + '/3-new.mp4', kf = ROYAL + '/4-fresh.mp4', ks = ROYAL + '/6-stale.mp4';
  seed(B, k1, 21, 0); seed(B, k2, 8, 0); seed(B, ks, 5, 20); seed(B, ELSEWHERE + '/1-aaa.mp4', 5, 900);   // k1, k2 brand new: only the save's own record of them can delete them
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: BASE + k1 }, { video_url: BASE + k2 }] } }), env(B), J);
  check('saving two videos keeps both, and deletes an upload nobody saved 20 minutes ago', r.status === 200 && !!B.objs[k1] && !!B.objs[k2] && !B.objs[ks], Object.keys(B.objs));
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: BASE + k2 }] } }), env(B), J);
  check('Remove: the removed video is deleted from the bucket on save, the other kept', r.status === 200 && !B.objs[k1] && !!B.objs[k2] && B.deleted.indexOf(k1) !== -1, Object.keys(B.objs));
  seed(B, k3, 12, 0); seed(B, kf, 7, 1);
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic, { video_url: BASE + k3 }] } }), env(B), J);
  check('Change video: the new one (uploaded a moment ago) kept, the one it replaced deleted at once', r.status === 200 && !!B.objs[k3] && !B.objs[k2], Object.keys(B.objs));
  check('an upload a minute old in another tab, not saved yet, is left for its own save', !!B.objs[kf], Object.keys(B.objs));
  check('another venue\'s file with the same name is untouched', !!B.objs[ELSEWHERE + '/1-aaa.mp4']);
  var before = Object.keys(B.objs).length;
  FAIL['vp_venue_screen:POST'] = 1;
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic] } }), env(B), J);
  check('a save that fails deletes nothing', r.status === 500 && Object.keys(B.objs).length === before && !!B.objs[k3], { r: r, left: Object.keys(B.objs) });
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, slides: [pic] } }), env(B), J);
  check('pictures only: the last saved video goes too', r.status === 200 && !B.objs[k3], Object.keys(B.objs));
  r = await vpbScreenSave(req(OWNER, { json: { venue_id: ROYAL, raffle: null } }), env(B), J);
  check('a save that does not send slides (the raffle section) deletes nothing', r.status === 200 && !!B.objs[kf], Object.keys(B.objs));

  print('\none copy of how a video is deleted');
  var STORE = readFile('venueplay-backend/worker/vp-video-store.js');
  function liftStore(t, label) {
    var a = t.indexOf('/* VIDEO STORE BEGIN'), b = t.indexOf('/* VIDEO STORE END */');
    if (a < 0 || b < 0) throw new Error('no VIDEO STORE block in ' + label + ': a test that cannot find its subject cannot fail');
    return t.slice(a, b + '/* VIDEO STORE END */'.length);
  }
  var GAME = readFile('venueplay-backend/worker/venueplay-game.js');
  check('the billing Worker carries the exact VIDEO STORE block', liftStore(W, 'api') === liftStore(STORE, 'source'));
  check('the game Worker carries the exact VIDEO STORE block', liftStore(GAME, 'game') === liftStore(STORE, 'source'));
  check('nothing else in either Worker deletes from the bucket (VP_VIDEOS.delete / bucket.delete only in the block)',
        [W, GAME].every(function (t) { var rest = t.replace(liftStore(t, ''), ''); return !/VP_VIDEOS\.delete|\bbucket\.delete\(/.test(rest); }));
  var gtoml = readFile('venueplay-backend/worker/deploy-game/wrangler.toml');
  check('the game Worker\'s deploy file names the same bucket, commented out like the billing one', /^# \[\[r2_buckets\]\]/m.test(gtoml) && /# binding = "VP_VIDEOS"/.test(gtoml)
        && /# bucket_name = "venueplay-videos"/.test(gtoml) && /# bucket_name = "venueplay-videos"/.test(toml) && !/^\s*\[\[r2_buckets\]\]/m.test(gtoml));

  print('\na venue closed 90 days: its videos go with its player list (the game Worker\'s retention sweep, RUN)');
  var GW = (function () {
    var src = GAME.replace(/^export default/m, 'var _d =').replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '').replace(/^export\s*\{[^}]*\}\s*;?/mg, '');
    return eval(src + '\n;({ sweepRetention: sweepRetention, stub: function (o) { sbGet = o.sbGet; sbGetAll = o.sbGetAll; sbPatch = o.sbPatch; sbCount = o.sbCount;'
                + ' sbInsert = o.sbInsert || function (e, t, row) { (GINS = GINS || []).push({ t: t, row: row }); return Promise.resolve({}); }; } })');
  })();
  var CLOSED = V(7), gPatches, gScreen, GINS = [];
  function gArm(screenSlides) {
    gPatches = []; gScreen = screenSlides;
    GW.stub({
      sbGet: function (e, t, q) {
        if (t === 'vp_venues') return Promise.resolve([{ id: CLOSED, name: 'Closed Hotel', closed_at: '2026-01-01T00:00:00Z' }]);
        if (t === 'vp_venue_screen') return Promise.resolve(gScreen ? [{ slides: gScreen }] : []);
        return Promise.resolve([]);
      },
      sbGetAll: function () { return Promise.resolve([]); },
      sbCount: function () { return Promise.resolve(0); },
      sbPatch: function (e, t, q, body) { gPatches.push({ t: t, q: q, body: body }); return Promise.resolve({}); },
    });
  }
  B = bucket(2);
  for (o = 1; o <= 3; o++) seed(B, CLOSED + '/' + o + '-v.mp4', 5, 900);
  seed(B, ROYAL + '/1-aaa.mp4', 21, 900);
  var cpic = { image_url: 'https://db/x.png', seconds: 7 };
  gArm([cpic, { video_url: BASE + CLOSED + '/1-v.mp4', seconds: 5 }]);
  var gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('every file in the closed venue\'s folder deleted, over pages of two', !gr.error && [1, 2, 3].every(function (n) { return !B.objs[CLOSED + '/' + n + '-v.mp4']; }) && B.lists >= 2, { gr: gr, left: Object.keys(B.objs) });
  check('a live venue\'s video untouched', !!B.objs[ROYAL + '/1-aaa.mp4']);
  var sp = gPatches.filter(function (p) { return p.t === 'vp_venue_screen'; })[0];
  check('its screen row keeps its pictures and loses its video slides', !!sp && sp.body.slides.length === 1 && sp.body.slides[0].image_url === cpic.image_url, gPatches);
  check('and the venue is stamped done after that', gPatches.some(function (p) { return p.t === 'vp_venues' && p.body.player_data_purged_at; }), gPatches);
  B = bucket(1); seed(B, CLOSED + '/1-v.mp4', 5, 900); seed(B, CLOSED + '/2-v.mp4', 5, 900); B.brokenCursor = true;
  gArm([cpic]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  /* Changed by hand 30 Nov 2026 (review S4): a bucket error no longer ends the whole sweep; this venue is left
     unstamped (tomorrow tries again) and counted in video_errors, and the sweep carries on. */
  check('a bucket list that cannot be finished: the venue is NOT stamped done (tomorrow tries again), counted as a video error, the sweep itself goes on',
        !gr.error && gr.video_errors === 1 && !gPatches.some(function (p) { return p.t === 'vp_venues'; }), { gr: gr, p: gPatches });
  /* review 30 Nov 2026 (S4): an R2 error on venue 2 of 3 stops only venue 2; 1 and 3 are purged and stamped. */
  var C1 = V(11), C2 = V(12), C3 = V(13), LOGS = [], realLog = console.log;
  B = bucket(); [C1, C2, C3].forEach(function (c) { seed(B, c + '/1-v.mp4', 5, 900); });
  var realList = B.list; B.list = function (o) { if (o && o.prefix === C2.toLowerCase() + '/') return Promise.reject(new Error('R2 internal error 500')); return realList(o); };
  gPatches = [];
  GW.stub({
    sbGet: function (e, t, q) {
      if (t === 'vp_venues' && /closed_at=lt/.test(q)) return Promise.resolve([{ id: C1, name: 'First Closed Hotel', closed_at: '2026-01-01T00:00:00Z' },
        { id: C2, name: 'Second Closed Hotel', closed_at: '2026-01-01T00:00:00Z' }, { id: C3, name: 'Third Closed Hotel', closed_at: '2026-01-01T00:00:00Z' }]);
      if (t === 'vp_venue_screen') return Promise.resolve([{ slides: [cpic] }]);
      return Promise.resolve([]);
    },
    sbGetAll: function (e, t, q) { if (t === 'vp_sessions') { var m = /venue_id=eq\.([0-9a-f-]+)/.exec(q); return Promise.resolve([{ id: 'sess-' + m[1] }]); } return Promise.resolve([]); },
    sbCount: function () { return Promise.resolve(0); },
    sbPatch: function (e, t, q, body) { gPatches.push({ t: t, q: q, body: body }); return Promise.resolve({}); },
  });
  console.log = function (m) { LOGS.push(String(m)); };
  try { gr = await GW.sweepRetention({ VP_VIDEOS: B }); } finally { console.log = realLog; }
  function purgedPlayers(c) { return gPatches.some(function (p) { return p.t === 'vp_players' && p.q.indexOf('sess-' + c) !== -1 && p.body.email === null; }); }
  function stamped(c) { return gPatches.some(function (p) { return p.t === 'vp_venues' && p.q === 'id=eq.' + c && p.body.player_data_purged_at; }); }
  check('an R2 error on venue 2 of 3: venues 1 and 3 still have their players cleared, their videos deleted, and are stamped done',
        !gr.error && gr.venues === 2 && purgedPlayers(C1) && purgedPlayers(C3) && stamped(C1) && stamped(C3) && !B.objs[C1 + '/1-v.mp4'] && !B.objs[C3 + '/1-v.mp4'], { gr: gr, p: gPatches.map(function (p) { return p.t + ' ' + p.q; }) });
  check('venue 2: its players cleared all the same, its video kept, NOT stamped (tomorrow tries again), counted once', purgedPlayers(C2) && !stamped(C2) && !!B.objs[C2 + '/1-v.mp4'] && gr.video_errors === 1, gr);
  var vlog = LOGS.filter(function (l) { return /video folder/.test(l); });
  check('the error is logged once with the venue id and the bucket\'s words, and no name of a venue or a person', vlog.length === 1 && vlog[0].indexOf(C2) !== -1 && /R2 internal error 500/.test(vlog[0])
        && !/Hotel|@/.test(LOGS.join(' ')), LOGS);
  /* review 30 Nov 2026 (S5): a folder that never clears was only logged. The sweep runs every hour, so the venue's
     first failure each day is noted once in vp_admin_audit (retention_video_stuck, at most one a 20 hours); 3 such
     notes in the last 3.5 days (3 nights running: a venue that clears is stamped and never swept again) puts its id
     in the sweep's video_stuck and an ALERT line in the cron log. */
  function stuckWorld(prior, failInsert) {
    var rows = prior.map(function (h) { return { action: 'retention_video_stuck', target: 'venue:' + CLOSED, created_at: new Date(Date.now() - h * 3600000).toISOString() }; });
    B = bucket(); seed(B, CLOSED + '/1-v.mp4', 5, 900);
    B.list = function () { return Promise.reject(new Error('R2 internal error 500')); };
    gPatches = []; GINS = [];
    GW.stub({
      sbGet: function (e, t, q) {
        if (t === 'vp_venues') return Promise.resolve([{ id: CLOSED, name: 'Closed Hotel', closed_at: '2026-01-01T00:00:00Z' }]);
        if (t === 'vp_venue_screen') return Promise.resolve([{ slides: [cpic] }]);
        if (t === 'vp_admin_audit') {
          var since = /created_at=gte\.([^&]+)/.exec(q), at = since ? Date.parse(decodeURIComponent(since[1])) : 0;
          return Promise.resolve(rows.filter(function (x) { return /action=eq\.retention_video_stuck/.test(q) && q.indexOf(encodeURIComponent('venue:' + CLOSED)) !== -1 && Date.parse(x.created_at) >= at; }));
        }
        return Promise.resolve([]);
      },
      sbGetAll: function () { return Promise.resolve([]); }, sbCount: function () { return Promise.resolve(0); },
      sbPatch: function (e, t, q, body) { gPatches.push({ t: t, q: q, body: body }); return Promise.resolve({}); },
      sbInsert: function (e, t, row) { if (failInsert) return Promise.reject(new Error('db down')); GINS.push({ t: t, row: row }); return Promise.resolve({}); },
    });
  }
  stuckWorld([]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  var notes = function () { return GINS.filter(function (x) { return x.t === 'vp_admin_audit' && x.row.action === 'retention_video_stuck'; }); };
  check('a folder that cannot be cleared, the first night: one note for HQ (the venue id and the bucket\'s words, no name), no alert yet',
        !gr.error && gr.video_errors === 1 && notes().length === 1 && notes()[0].row.target === 'venue:' + CLOSED && /R2 internal error 500/.test(notes()[0].row.detail.error)
        && !/Hotel/.test(JSON.stringify(notes())) && !gr.video_stuck, { gr: gr, ins: GINS });
  stuckWorld([2]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('the same day, an hour later (the sweep runs hourly): no second note', gr.video_errors === 1 && notes().length === 0 && !gr.video_stuck, { gr: gr, ins: GINS });
  stuckWorld([24, 48]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('the third night running: noted, and the venue named in video_stuck (3 nights)', notes().length === 1 && Array.isArray(gr.video_stuck) && gr.video_stuck.length === 1 && gr.video_stuck[0] === CLOSED, { gr: gr, ins: GINS });
  stuckWorld([1, 24, 48]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('and every hour after that it stays named, without another note', notes().length === 0 && gr.video_stuck && gr.video_stuck[0] === CLOSED, { gr: gr, ins: GINS });
  stuckWorld([24, 200]);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('two nights, the other one long ago (not running): no alert', notes().length === 1 && !gr.video_stuck, gr);
  stuckWorld([24, 48], true);
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('a note that cannot be written never fails the sweep (still counted as a video error, not stamped)', !gr.error && gr.video_errors === 1 && !gPatches.some(function (p) { return p.t === 'vp_venues'; }), gr);
  var CRON = GAME.slice(GAME.indexOf('ctx.waitUntil(sweepRetention(env)'), GAME.indexOf('ctx.waitUntil(sweepRetention(env)') + 900);
  check('the cron log says ALERT and names the stuck venues', /if \(r\.video_stuck && r\.video_stuck\.length\) console\.log\('\[retention\] ALERT/.test(CRON), CRON.slice(0, 400));
  B = bucket(); seed(B, CLOSED + '/1-v.mp4', 5, 900);
  gArm([cpic, { video_url: BASE + CLOSED + '/1-v.mp4', seconds: 5 }]);
  GW.stub({
    sbGet: function (e, t, q) {
      if (t === 'vp_venues') return Promise.resolve([{ id: CLOSED, name: 'Closed Hotel', closed_at: '2026-01-01T00:00:00Z' }]);
      if (t === 'vp_venue_screen') return Promise.resolve({ message: 'not a list' });
      return Promise.resolve([]);
    },
    sbGetAll: function () { return Promise.resolve([]); }, sbCount: function () { return Promise.resolve(0); },
    sbPatch: function (e, t, q, body) { gPatches.push({ t: t, q: q, body: body }); return Promise.resolve({}); },
  });
  gr = await GW.sweepRetention({ VP_VIDEOS: B });
  check('the screen row read answers with something that is not a list: no file deleted, slides untouched, NOT stamped (re-review 18 Nov)',
        !!gr.error && !!B.objs[CLOSED + '/1-v.mp4'] && B.deleted.length === 0 && !gPatches.some(function (p) { return p.t === 'vp_venues' || p.t === 'vp_venue_screen'; }), { gr: gr, del: B.deleted, p: gPatches });
  B = bucket(); seed(B, CLOSED + '/1-v.mp4', 5, 900);
  gArm([cpic]);
  gr = await GW.sweepRetention({});
  check('no bucket bound to the game Worker: the player purge runs as before, no screen row touched', !gr.error && !gPatches.some(function (p) { return p.t === 'vp_venue_screen'; })
        && gPatches.some(function (p) { return p.t === 'vp_venues'; }), { gr: gr, p: gPatches });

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

  print('\nthe TV: a video it could not download waits before trying again, and says nothing');
  var FAILU = {}, f0 = win.fetch;
  win.fetch = function (u) { if (FAILU[u]) { FETCHED.push(u); return Promise.resolve({ ok: false, status: 404 }); } return f0(u); };
  var v9 = BASE + ROYAL + '/9-gone.mp4'; FAILU[v9] = 1;
  function nF() { return FETCHED.filter(function (x) { return x === v9; }).length; }
  async function drain() { for (var i = 0; i < 12; i++) await Promise.resolve(); }
  var toldV9 = [];
  VS.prepare(v9, function (g) { toldV9.push(g); }); await drain();
  check('a 404 (a video just deleted): not ready, its waiter told no, nothing thrown', nF() === 1 && !VS.ready(v9) && toldV9.length === 1 && toldV9[0] === false, { n: nF(), told: toldV9 });
  VS.prepare(v9); await drain(); VS.prepare(v9, function (g) { toldV9.push(g); }); await drain();
  check('the slides rebuilt twice straight after: not downloaded again, the waiter told no at once', nF() === 1 && toldV9.length === 2 && toldV9[1] === false, { n: nF(), told: toldV9 });
  NOW += VS.RETRY_FIRST_MS + 1; VS.prepare(v9); await drain();
  check('a minute later: tried once more', nF() === 2, nF());
  NOW += VS.RETRY_FIRST_MS + 1; VS.prepare(v9); await drain();
  check('failed twice: the wait doubles (not tried again after one more minute)', nF() === 2, nF());
  NOW += VS.RETRY_FIRST_MS; VS.prepare(v9); await drain();
  check('tried again at two minutes', nF() === 3, nF());
  VS._state[v9].fails = 12; NOW += VS.RETRY_MAX_MS + 1; VS.prepare(v9); await drain();
  check('the wait never grows past an hour', nF() === 4 && VS._state[v9].retryAt - NOW === VS.RETRY_MAX_MS, VS._state[v9]);
  delete FAILU[v9]; NOW += VS.RETRY_MAX_MS + 1; VS.prepare(v9); await drain();
  check('back on the network: fetched, ready, the wait forgotten', nF() === 5 && VS.ready(v9) && VS._state[v9].fails === 0 && VS._state[v9].retryAt === 0, VS._state[v9]);
  var VSRC = readFile('venueplay/app/vp-videoslide.js');
  check('nothing in the TV\'s video code writes words to the screen (only show errors; the TV never shows connection)', !/textContent|innerText|innerHTML|insertAdjacentHTML|alert\(/.test(VSRC));
  win.fetch = f0;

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

  /* review 30 Nov 2026 (S3): a video dropped for a stall or an error is let back in after 10 minutes, 3 times a page load. */
  print('\nthe TV: a video that would not play is let back in after a while');
  var TIMERS = []; win.setTimeout = function (f, ms) { TIMERS.push({ f: f, ms: ms }); return TIMERS.length; };
  var v7 = BASE + ROYAL + '/7-stall.mp4', out7 = [], back7 = [];
  VS._state[v7] = { ready: true, src: 'blob:tv/7', busy: false, waiters: [], fails: 0, retryAt: 0 };
  function stallOnce() {
    var el = vidEl(v7, true), h7 = { querySelectorAll: function () { return [el]; } };
    VS.tick(h7, function () { return 0; }, function (u) { out7.push(u); }, function (u) { back7.push(u); });
    NOW += 500; VS.tick(h7, function () { return 0; }, function (u) { out7.push(u); }, function (u) { back7.push(u); });
    NOW += VS.STALL_MS + 1; VS.tick(h7, function () { return 0; }, function (u) { out7.push(u); }, function (u) { back7.push(u); });
  }
  stallOnce();
  check('a stalled video: out of the loop at once, and a 10 minute wait set to let it back', out7.length === 1 && TIMERS.length === 1 && TIMERS[0].ms === VS.BAD_RETRY_MS && VS.BAD_RETRY_MS === 600000 && back7.length === 0, { out: out7, t: TIMERS.map(function (t) { return t.ms; }) });
  TIMERS[0].f();
  check('10 minutes later: let back in (onBack, with its address)', back7.length === 1 && back7[0] === v7, back7);
  var errV7 = vidEl(v7, true), hE = { querySelectorAll: function () { return [errV7]; } };
  VS.tick(hE, function () { return 0; }, function (u) { out7.push(u); }, function (u) { back7.push(u); }); errV7.ev.error.call(errV7);
  check('a player error the same way: out, and a wait to let it back', out7.length === 2 && TIMERS.length === 2, { out: out7.length, t: TIMERS.length });
  TIMERS[1].f(); stallOnce(); TIMERS[2].f(); stallOnce();
  check('after 3 times back it stays out until the page reloads (no 4th wait)', out7.length === 4 && back7.length === 3 && TIMERS.length === 3 && VS.BAD_RETRIES === 3, { out: out7.length, back: back7.length, t: TIMERS.length });
  var tvBADS = {}, rebuilt = 0;
  (function () {
    var BAD_IMG = tvBADS, tvMode = 'ads';
    function buildAds() { rebuilt++; } function startAds() {}
    var TVH = readFile('venueplay/tv.html'); eval(liftFrom(TVH, 'videoBad', 'tv.html') + liftFrom(TVH, 'videoBack', 'tv.html'));
    videoBad(v7); var wasOut = !!tvBADS[v7];
    videoBack(v7); var nowIn = !tvBADS[v7], r1 = rebuilt;
    videoBack(v7);
    check('tv.html: videoBack takes the video off BAD_IMG and rebuilds the slides; a second call does nothing', wasOut && nowIn && r1 === 2 && rebuilt === 2, { r: rebuilt });
  })();
  Date.now = realNow;

  print('\nthe TV: tv.html\'s own loop');
  var TV = readFile('venueplay/tv.html');
  var ADS = { slides: [pic, { video_url: v2, seconds: 8 }, { video_url: v1, seconds: 21 }] }, BAD_IMG = {}, PREP = [], PRUNED = [];
  var window = { VPVideoSlide: { ok: VS.ok, key: VS.key, ready: function (u) { return u === v1; }, prepare: function (u, cb) { PREP.push([u, cb]); } } };
  var VPVideoSlide = window.VPVideoSlide;   // a page's window properties are also bare names
  function slideVisible() { return true; } function rafflesOnWall() { return []; } function setupSlideWanted() { return false; }
  var holdVenueName = 'The Royal', VENUE_TZ = 'Australia/Brisbane'; function venuePending() { return false; }
  function videoArrived() {} function videoPrune(s) { PRUNED.push(s.length); }
  // row 285 (demo sample slides): loopEntries asks tv.html's own trialMix when the wall is empty. Lifted as it is, with a
  // real venue's state (no ?trial=1, so TRIAL_ADS is null and vp-trial-ads.js is never loaded): it hands the loop back untouched.
  var TRIAL_ADS = null; function screenLoading() { return false; }
  eval(liftFrom(TV, 'trialMix', 'tv.html'));
  var SCREEN_LAPSED_QR = false, PROMO_EVERY = 5;   // loopEntries ends in withPromo (Jobs row 255): a paying venue's loop, untouched
  eval(liftFrom(TV, 'withPromo', 'tv.html'));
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
        /if\(tvMode==="ads"\) VPVideoSlide\.tick\(\$\("tvAds"\), videoOffset, videoBad, videoBack\); else VPVideoSlide\.stopAll\(\$\("tvAds"\)\);/.test(TV));   // videoBack added by hand 30 Nov 2026 (S3)
  var shownKey = liftFrom(TV, 'tvShownKey', 'tv.html');
  eval(shownKey);
  check('tvShownKey counts a video under the Worker\'s key', tvShownKey({ type: 'slide', slide: { video_url: v1 } }) === vprSlideKey({ video_url: v1 }));
  check('and through VPVideoSlide.key, the one copy of the rule (no third copy in tv.html)', /VPVideoSlide\.key\(sl\.video_url\)/.test(shownKey) && !/"v:"/.test(shownKey), shownKey.slice(0, 300));
  check('the What\'s on comment sits on its own script line again', /<script src="\/app\/vp-whatson\.js"><\/script>   <!-- the venue's own What's on nights/.test(TV) && /<script src="\/app\/vp-videoslide\.js"><\/script>   <!-- a venue's video slides[^\n]*-->\n/.test(TV));

  /* THE SWITCH ON THE PUBLIC /health (15 Dec 2026, R7 patch). The api Worker's real fetch, GET /health: switches.video_slides
     is one word ('no_bucket' | 'off' | 'pilot' | 'on'), the same reading as vpbVideosOfferedFor, and the answer never
     carries a venue id or the setting itself. Every field /health had before is still there. */
  print('\nthe switch on the public /health');
  async function health(e) {
    var res = await _d.fetch({ method: 'GET', url: 'https://api.venueplay.com.au/health', headers: { get: function () { return null; } } }, e);
    var b = null; try { b = JSON.parse(res.body); } catch (x) {}
    return { status: res.status, raw: String(res.body), body: b || {} };
  }
  async function word(withBucket, flag) { var h = await health(env(withBucket ? bucket() : null, flag)); return h.body.switches && h.body.switches.video_slides; }
  check('/health: no bucket bound, the switch \'1\': "no_bucket"', (await word(false, '1')) === 'no_bucket');
  check('/health: no bucket bound, the switch naming a venue or unset: "no_bucket"', (await word(false, ROYAL)) === 'no_bucket' && (await word(false, null)) === 'no_bucket');
  check('/health: a bucket missing put/get/head (half a binding) is "no_bucket", as vpbVideosOn says', (await health(env({ list: function () {}, delete: function () {} }, '1'))).body.switches.video_slides === 'no_bucket');
  check('/health: bucket bound, the switch NOT set: "off"', (await word(true, null)) === 'off');
  var hOff = ['', ' ', '0', 'on', 'ON', 'true', 'yes', '10', '01', '1,x', 'x,1', '1;', 'all', '*', ',', 'ABCDEF00-0000-4000-8000-00000000000A', ROYAL.slice(0, 30), ROYAL + 'x'];
  var notOff = [];
  for (var hi = 0; hi < hOff.length; hi++) { var w0 = await word(true, hOff[hi]); if (w0 !== 'off') notOff.push([hOff[hi], w0]); }
  check('/health: blank, 0, on, true, \'1,x\', all, a list with no venue id: "off" (offered to nobody)', notOff.length === 0, notOff);
  check('/health: the switch exactly \'1\' (trimmed): "on"', (await word(true, '1')) === 'on' && (await word(true, ' 1 ')) === 'on' && (await word(true, '1\n')) === 'on');
  check('/health: the switch naming venues: "pilot"', (await word(true, ROYAL)) === 'pilot' && (await word(true, ELSEWHERE + ',' + ROYAL)) === 'pilot'
        && (await word(true, ' ' + ELSEWHERE + ' , ' + ROYAL + ' ')) === 'pilot' && (await word(true, 'x,' + ROYAL)) === 'pilot');
  var agree = [];
  var flags = [null, '', '0', 'on', '1', ' 1 ', ROYAL, ELSEWHERE, ELSEWHERE + ',' + ROYAL, '1,x', 'ABCDEF00-0000-4000-8000-00000000000A'];
  for (var fi = 0; fi < flags.length; fi++) {
    var ef = env(bucket(), flags[fi]), wf = (await health(ef)).body.switches.video_slides;
    var anyV = vpbVideosOfferedFor(ef, ROYAL) || vpbVideosOfferedFor(ef, ELSEWHERE) || vpbVideosOfferedFor(ef, V(9));
    var allV = vpbVideosOfferedFor(ef, ROYAL) && vpbVideosOfferedFor(ef, ELSEWHERE) && vpbVideosOfferedFor(ef, V(9));
    if ((wf === 'on') !== allV || (wf === 'off') !== !anyV || (wf === 'pilot') !== (anyV && !allV)) agree.push([flags[fi], wf, anyV, allV]);
  }
  check('/health: the word agrees with what a venue is offered (on = every venue, pilot = some, off = none)', agree.length === 0, agree);
  var hp = await health(env(bucket(), ELSEWHERE + ',' + ROYAL));
  check('/health with a pilot: no venue id, no part of one, and not the setting anywhere in the answer',
        hp.raw.indexOf(ROYAL) === -1 && hp.raw.indexOf(ELSEWHERE) === -1 && hp.raw.indexOf(ROYAL.slice(-12)) === -1
        && !/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(hp.raw) && hp.raw.indexOf('VPA_VIDEO_SLIDES') === -1 && hp.raw.indexOf('VP_VIDEOS') === -1, hp.raw);
  check('/health with a pilot: no count of venues either (the word is exactly "pilot")', hp.body.switches.video_slides === 'pilot', hp.body.switches);
  var hk = hp.body;
  check('/health keeps every field it had: worker, build, ok, missing, can, switches', hk.worker === 'venueplay-api' && typeof hk.build === 'string'
        && typeof hk.ok === 'boolean' && Array.isArray(hk.missing) && hk.can && typeof hk.can.sms === 'boolean' && typeof hk.can.unsubscribe === 'boolean' && !!hk.switches, Object.keys(hk));
  var sk = Object.keys(hk.switches || {}).sort();
  check('/health switches: the six it had, still true/false, and video_slides added (nothing else)',
        JSON.stringify(sk) === JSON.stringify(['cancel_confirm_email', 'closed_dates', 'monthly_email', 'offer_start', 'sms_hook_binding', 'turnstile_secret', 'video_slides', 'whats_new'])   // 28 Dec: + monthly_email (row 677)
        && sk.every(function (k) { return k === 'video_slides' || typeof hk.switches[k] === 'boolean'; }), hk.switches);
  check('/health status is unchanged by the video word (the same with the switch on, off or no bucket)',
        (await health(env(bucket(), '1'))).status === (await health(env(null))).status && (await health(env(bucket(), '1'))).body.ok === (await health(env(null))).body.ok);
  check('tools/switch-expect.json expects "no_bucket" while deploy-api/wrangler.toml still has the binding commented out',
        /^# binding = "VP_VIDEOS"/m.test(readFile('venueplay-backend/worker/deploy-api/wrangler.toml')) && !/^binding = "VP_VIDEOS"/m.test(readFile('venueplay-backend/worker/deploy-api/wrangler.toml'))
        && JSON.parse(readFile('tools/switch-expect.json')).switches['venueplay-api'].video_slides.expect === 'no_bucket');

  print('\nthe account page');
  var BILL = readFile('venueplay/app/billing.html');
  check('+ Add a video starts hidden, and shows only when the Worker says videos_on', /<button class="addbtn" id="addVideo" type="button" hidden>\+ Add a video<\/button>/.test(BILL)
        && /var av = \$\("addVideo"\); if \(av\) av\.hidden = !screenVideo\.on;/.test(BILL) && /on: cfg\.videos_on === true/.test(BILL));
  check('the page quotes the Worker\'s numbers (videos_max, video_seconds_max, video_bytes_max)', /max: parseInt\(cfg\.videos_max,10\)/.test(BILL) && /secs: parseInt\(cfg\.video_seconds_max,10\)/.test(BILL) && /bytes: parseInt\(cfg\.video_bytes_max,10\)/.test(BILL));
  check('the file itself is sent (no base64), with the venue in the address', /fetch\(VP_WORKER \+ "\/account\/screen-video-upload\?venue_id=" \+ encodeURIComponent\(forVenue\), \{ method:"POST", headers:h, body:file \}\)/.test(BILL));
  check('a video is saved as { video_url, seconds } with the Worker\'s seconds, never a typed number', /s = \{ video_url:url, seconds: parseInt\(row\.getAttribute\("data-secs"\),10\) \|\| 0 \}/.test(BILL) && !/videoRow[\s\S]{0,1500}class="ad-secs"/.test(BILL.slice(BILL.indexOf('function videoRow('), BILL.indexOf('function videoThumb('))));
  /* Review r7 NIT (billing:3233, 15 Dec 2026): with videos not offered, a row that already holds a video keeps Remove
     but never shows Change video (its upload would only answer 409 "not switched on yet"). */
  var vrow = BILL.slice(BILL.indexOf('function videoRow('), BILL.indexOf('function videoThumb('));
  check('Change video is hidden when videos are not offered (!screenVideo.on), set as the row is built',
        /var vch = row\.querySelector\("\.ad-vchange"\); vch\.hidden = !screenVideo\.on;\n    vch\.addEventListener\("click", function\(\)\{ file\.click\(\); \}\);/.test(vrow), vrow.slice(-900));
  check('and Remove is never hidden (a venue can always take a video off)', !/\.ad-rm[^\n]*hidden/.test(vrow) && /row\.querySelector\("\.ad-rm"\)\.addEventListener/.test(vrow));
  check('the rows are built AFTER screenVideo is set from the Worker (so the button reads this venue\'s answer)',
        (function () { var f = BILL.slice(BILL.indexOf('function fillScreen('), BILL.indexOf('function fillWhatsOn(')); return f.indexOf('screenVideo = { on: cfg.videos_on === true') > -1 && f.indexOf('screenVideo = { on: cfg.videos_on === true') < f.indexOf('sl.appendChild(slideRow(s))'); })());
  var vcopy = BILL.slice(BILL.indexOf('function videoRow('), BILL.indexOf('function fillScreen(')) + BILL.slice(BILL.indexOf('One image or video each'), BILL.indexOf('One image or video each') + 300);
  check('the new words: no em dash, never "VenuePlay"', vcopy.indexOf('—') === -1 && vcopy.indexOf('VenuePlay') === -1);

  finished = true;
  print('\n' + (fails ? fails + ' FAILED of ' + ran : 'all ' + ran + ' checks passed'));
})().catch(function (e) { fails++; print('  FAIL threw: ' + e + '\n' + (e && e.stack)); print('\n' + fails + ' FAILED'); });
