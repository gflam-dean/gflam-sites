/* VIDEO SLIDES ON THE TV (job 256, INBOX 125; Dean 7 Nov 2026: up to 45 seconds, sound off, the TV keeps a copy).

   A venue's video slide is { video_url, seconds } in its slides, beside the picture slides. The billing Worker wrote
   the address (https://api.venueplay.com.au/screen-video/<venue>/<file>) and read the seconds from the file itself.

   THE RULES THIS FILE KEEPS
   - A video joins the loop only once this TV HOLDS IT (ready(url) true): fetched whole into the browser's Cache
     Storage once, played from that copy, never fetched again while it stays on the venue's list. Until then the
     slide is simply not in the rotation, so the wall never sits on a black, half-loaded video.
     Where Cache Storage is not there (an older TV, a page not on https) it is loaded by a hidden player instead and
     joins once that player says it can play it through.
   - Always muted, never with controls, plays inline. Sound off is Dean's rule.
   - Plays while its slide is lit, from the point the clock says (every TV in the venue on the same frame, the
     rotation's own rule), and stops and rewinds when the slide goes.
   - A video this TV cannot play (an error, or lit for 4 s with the picture not moving) is reported once through
     onBad, which takes it out of the loop the way a broken picture is (tv.html videoBad). It is LET BACK IN after
     BAD_RETRY_MS (10 minutes) through onBack (tv.html videoBack), at most BAD_RETRIES (3) times a page load, then it
     stays out until the page next loads (review 30 Nov 2026, S3: a refused play() or a decoder busy just after a
     game used to drop a good video for the whole night).
   - A video this TV could not DOWNLOAD (no network, a 404 for a video just deleted, a full disk) is not fetched
     again on every rebuild of the slides: it waits RETRY_FIRST_MS, then twice that each time it fails again, up to
     RETRY_MAX_MS (review 18 Nov 2026: a 50MB download over pub wifi on every rebuild). All of it silent: nothing on
     the TV ever says a video is missing, it simply is not in the loop.

   VPVideoSlide.ok(url)                  true for an address of ours (same rule as the Worker's vpbOurVideoUrl)
   VPVideoSlide.html(url)                the slide's inner HTML ('' for an address that is not ours)
   VPVideoSlide.ready(url)               true once this TV holds a copy it can play
   VPVideoSlide.prepare(url, done)       start fetching it (once); done() when it becomes ready
   VPVideoSlide.prune(urls)              forget copies of videos no longer on the list
   VPVideoSlide.tick(host, offsetFor, onBad, onBack)  play the lit one, stop the rest (call every half second)
   VPVideoSlide.stopAll(host)            a game has the screen: stop and rewind every video
   VPVideoSlide.key(url)                 "v:<file>", what the TV counts a showing under (tvShownKey)
*/
(function (root) {
  'use strict';
  var ORIGIN = 'https://api.venueplay.com.au';
  var PATH_RE = /^\/screen-video\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\/[A-Za-z0-9_-]{1,80}\.(mp4|mov)$/;
  var CACHE = 'vp-video-slides-1';
  var STALL_MS = 4000;
  var RETRY_FIRST_MS = 60 * 1000, RETRY_MAX_MS = 60 * 60 * 1000;
  var BAD_RETRY_MS = 10 * 60 * 1000, BAD_RETRIES = 3;
  var state = {};   // url -> { ready, src, busy, waiters[], fails, retryAt }

  function ok(url) {
    url = String(url || '');
    return url.indexOf(ORIGIN + '/screen-video/') === 0 && PATH_RE.test(url.slice(ORIGIN.length));
  }
  function attr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function html(url) {
    if (!ok(url)) return '';
    return '<video class="advid" muted playsinline webkit-playsinline disablepictureinpicture preload="auto" data-vp-video="' + attr(url) + '"></video>';
  }
  function key(url) {
    var f = String(url || '').split('?')[0].split('#')[0].split('/').pop() || '';
    return f ? 'v:' + f.slice(-80) : '';
  }
  function st(url) { return state[url] || (state[url] = { ready: false, src: '', busy: false, waiters: [], fails: 0, retryAt: 0 }); }
  function ready(url) { var s = state[url]; return !!(s && s.ready && s.src); }
  function settle(url, src) {
    var s = st(url); s.busy = false;
    if (src) { s.ready = true; s.src = src; s.fails = 0; s.retryAt = 0; }
    else { s.fails++; s.retryAt = Date.now() + Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * Math.pow(2, s.fails - 1)); }
    var w = s.waiters; s.waiters = [];
    for (var i = 0; i < w.length; i++) { try { w[i](!!src); } catch (e) {} }
  }
  /* Without Cache Storage: a hidden player loads it, and it joins once the player can play it through. */
  function prepareByPlayer(url) {
    try {
      var doc = root.document; if (!doc) { settle(url, ''); return; }
      var v = doc.createElement('video'), done = false;
      v.muted = true; v.preload = 'auto';
      var fin = function (good) { if (done) return; done = true; try { v.removeAttribute('src'); v.load(); } catch (e) {} settle(url, good ? url : ''); };
      v.addEventListener('canplaythrough', function () { fin(true); });
      v.addEventListener('error', function () { fin(false); });
      v.src = url; v.load();
    } catch (e) { settle(url, ''); }
  }
  function blobSrc(resp) {
    return resp.blob().then(function (b) {
      if (!b || !b.size) throw new Error('empty');
      return (root.URL && root.URL.createObjectURL) ? root.URL.createObjectURL(b) : '';
    });
  }
  function prepare(url, done) {
    if (!ok(url)) { if (done) try { done(false); } catch (e) {} return; }
    var s = st(url);
    if (s.ready) { if (done) try { done(true); } catch (e) {} return; }
    if (!s.busy && s.retryAt && Date.now() < s.retryAt) { if (done) try { done(false); } catch (e) {} return; }   // waiting out a failed download
    if (done) s.waiters.push(done);
    if (s.busy) return;
    s.busy = true;
    var caches = root.caches;
    if (!caches || typeof caches.open !== 'function' || typeof root.fetch !== 'function') { prepareByPlayer(url); return; }
    caches.open(CACHE).then(function (c) {
      return c.match(url).then(function (hit) {
        if (hit) return blobSrc(hit);
        return root.fetch(url, { mode: 'cors', credentials: 'omit' }).then(function (r) {
          if (!r || !r.ok || r.status !== 200) throw new Error('fetch ' + (r && r.status));
          return c.put(url, r.clone()).then(function () { return blobSrc(r); }, function () { return blobSrc(r); });
        });
      });
    }).then(function (src) {
      if (src) settle(url, src); else prepareByPlayer(url);
    }, function () {
      prepareByPlayer(url);   // no cors, a full disk, a private window: the hidden player still gets it onto the wall
    });
  }
  /* Copies of videos the venue has taken off its list are deleted, so a TV never keeps them. */
  function prune(urls) {
    var keep = {}; (urls || []).forEach(function (u) { keep[String(u)] = 1; });
    Object.keys(state).forEach(function (u) {
      if (keep[u]) return;
      var s = state[u];
      try { if (s && s.src && s.src.indexOf('blob:') === 0 && root.URL && root.URL.revokeObjectURL) root.URL.revokeObjectURL(s.src); } catch (e) {}
      delete state[u];
    });
    try {
      if (root.caches && typeof root.caches.open === 'function') {
        root.caches.open(CACHE).then(function (c) {
          return c.keys().then(function (reqs) {
            reqs.forEach(function (r) { if (!keep[r.url]) c['delete'](r); });
          });
        }).then(null, function () {});
      }
    } catch (e) {}
  }
  function litOf(el) {
    var p = el && el.parentNode;
    while (p && p.classList && !p.classList.contains('ad')) p = p.parentNode;
    return !!(p && p.classList && p.classList.contains('show'));
  }
  /* Every half second from the TV: the lit video plays (from where the clock says), every other one is stopped and
     rewound. offsetFor(el) answers the milliseconds into the lit slide's turn, or 0. */
  /* A video that would not play: out of the loop now (onBad), back in after BAD_RETRY_MS (onBack), BAD_RETRIES times. */
  function bad(url, onBad, onBack) {
    var s = st(url); s.bads = (s.bads || 0) + 1;
    if (onBad) onBad(url);
    if (s.bads <= BAD_RETRIES && onBack) root.setTimeout(function () { try { onBack(url); } catch (e) {} }, BAD_RETRY_MS);
  }
  function tick(host, offsetFor, onBad, onBack) {
    if (!host || !host.querySelectorAll) return;
    var vids = host.querySelectorAll('video[data-vp-video]');
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i], url = v.getAttribute('data-vp-video'), s = state[url];
      try {
        if (!v.__vpWired) {
          v.__vpWired = true;
          v.muted = true; v.defaultMuted = true; v.controls = false; v.loop = false;
          v.addEventListener('error', function () { var u = this.getAttribute('data-vp-video'); if (!this.__vpBad) { this.__vpBad = true; bad(u, onBad, onBack); } });
        }
        if (litOf(v)) {
          if (!v.getAttribute('src') && s && s.src) { v.setAttribute('src', s.src); try { v.load(); } catch (e) {} }
          if (!v.__vpPlaying) {
            v.__vpPlaying = true; v.__vpLastT = -1; v.__vpSince = Date.now();
            var off = 0; try { off = Math.max(0, +(offsetFor ? offsetFor(v) : 0) || 0); } catch (e) {}
            var dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
            try { v.currentTime = dur ? Math.min(off / 1000, Math.max(0, dur - 0.2)) : off / 1000; } catch (e) {}
            var p = v.play(); if (p && typeof p.then === 'function') p.then(null, function () {});
          } else if (!v.ended) {
            /* LIT AND NOT MOVING: a TV that has the file and cannot draw it (a format it cannot decode shows black
               with no error on some sets). Four seconds with the picture stood still is a bad video. */
            if (v.currentTime !== v.__vpLastT) { v.__vpLastT = v.currentTime; v.__vpSince = Date.now(); }
            else if (Date.now() - v.__vpSince > STALL_MS && !v.__vpBad) { v.__vpBad = true; bad(url, onBad, onBack); }
          }
        } else if (v.__vpPlaying) {
          v.__vpPlaying = false;
          try { v.pause(); v.currentTime = 0; } catch (e) {}
        }
      } catch (e) {}
    }
  }
  /* A game has the screen: every video stops and rewinds, so nothing plays (or uses the TV) behind it. */
  function stopAll(host) {
    if (!host || !host.querySelectorAll) return;
    var vids = host.querySelectorAll('video[data-vp-video]');
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i];
      if (!v.__vpPlaying) continue;
      v.__vpPlaying = false;
      try { v.pause(); v.currentTime = 0; } catch (e) {}
    }
  }
  root.VPVideoSlide = { ok: ok, html: html, key: key, ready: ready, prepare: prepare, prune: prune, tick: tick, stopAll: stopAll, _state: state, STALL_MS: STALL_MS,
                       RETRY_FIRST_MS: RETRY_FIRST_MS, RETRY_MAX_MS: RETRY_MAX_MS, BAD_RETRY_MS: BAD_RETRY_MS, BAD_RETRIES: BAD_RETRIES };
})(typeof window !== 'undefined' ? window : this);
