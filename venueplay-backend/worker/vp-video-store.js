/* VIDEO STORE BEGIN (job 256, review 18 Nov 2026). One block, three copies: this file is the source; the same text sits
   between these two markers in venueplay-api-FULL.js and venueplay-game.js (a Worker is one pasted file, so it cannot
   import). tools/test-video-slides-256.js fails if any copy differs. Edit HERE, then copy the block across.

   WHAT IT IS FOR. A venue's video slides live in the R2 bucket bound as VP_VIDEOS, one folder a venue: "<venue id>/".
   Every file that leaves a venue's slides leaves the bucket too, through vpvSweep and nothing else:
     - screen-save (billing Worker): a video the venue removed or changed, the moment the new slides are saved
     - screen-video-upload (billing Worker): before counting the folder against the cap, a file nobody saved
       (the page uploaded it and the save never came) once it is older than VPV_PENDING_MS
     - the nightly retention sweep (game Worker, sweepRetention): the whole folder of a venue closed 90 days, on the
       same clock as its player list, so a venue that comes back inside its restart window still has its videos.
   Every list is read to the end (R2 answers in pages of up to 1000 with a cursor) and a page that says there is more
   without a cursor THROWS: a short list here would read as "nothing to delete" and keep files for ever. */
const VPV_PENDING_MS = 15 * 60 * 1000;   // an upload the page has not saved yet (it saves at once; 15 minutes is generous)
/* The bucket, or null when it is not bound (videos are off) or is missing a call this file needs. */
function vpvBucket(env) {
  const b = env && env.VP_VIDEOS;
  return (b && typeof b.list === 'function' && typeof b.delete === 'function') ? b : null;
}
/* Every object in one venue's folder: [{ key, size, uploaded }]. Throws rather than answer short. */
async function vpvList(bucket, venueId) {
  const prefix = String(venueId || '').toLowerCase() + '/';
  if (prefix.length < 30) throw new Error('video store: no venue folder to list');   // never the whole bucket
  const out = [];
  let cursor;
  for (let page = 0; page < 1000; page++) {
    const res = await bucket.list(cursor ? { prefix: prefix, cursor: cursor } : { prefix: prefix });
    if (!res || !Array.isArray(res.objects)) throw new Error('video store: the bucket did not answer with a list');
    for (const o of res.objects) if (o && typeof o.key === 'string' && o.key.indexOf(prefix) === 0) out.push(o);
    if (!res.truncated) return out;
    if (!res.cursor) throw new Error('video store: a list page said there was more and gave no cursor');
    cursor = res.cursor;
  }
  throw new Error('video store: more than 1000 pages in one venue folder');
}
/* Delete from one venue's folder every file that is not in keep (a { key: true } map) and is either named in gone,
   or older than VPV_PENDING_MS, or opts.all is set. Answers { deleted: [keys], left: [objects still there] }. */
async function vpvSweep(bucket, venueId, opts) {
  opts = opts || {};
  const keep = opts.keep || {}, gone = opts.gone || {};
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const all = await vpvList(bucket, venueId);
  const del = [], left = [];
  for (const o of all) {
    const t = o.uploaded instanceof Date ? o.uploaded.getTime() : Date.parse(o.uploaded);
    const stale = !isFinite(t) || now - t > VPV_PENDING_MS;
    if (!keep[o.key] && (opts.all === true || gone[o.key] || stale)) del.push(o.key); else left.push(o);
  }
  for (let i = 0; i < del.length; i += 1000) await bucket.delete(del.slice(i, i + 1000));
  return { deleted: del, left: left };
}
/* VIDEO STORE END */
