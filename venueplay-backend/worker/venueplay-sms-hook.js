/**
 * VenuePlay - Supabase Auth "Send SMS Hook" Worker
 * =================================================
 *
 * Deploy this as its own Cloudflare Worker (see "Setup steps" below).
 *
 * Purpose
 * -------
 * Supabase Auth calls this Worker whenever a Phone sign-in generates a one-time
 * code (OTP). This Worker verifies the request came from Supabase (Standard
 * Webhooks signature) and delivers the code by SMS through the Australian
 * provider Mobile Message (mobilemessage.com.au).
 *
 * Supabase Send SMS Hook payload shape:
 *   { "user": { "phone": "+61412345678", ... }, "sms": { "otp": "123456" } }
 * We read user.phone (or, for a login adding its first mobile, the pending user.new_phone)
 * and sms.otp, and are defensive about alternative shapes.
 *
 * Environment variables (set as Cloudflare Worker secrets)
 * -------------------------------------------------------
 *   SEND_SMS_HOOK_SECRET     The base64 part of the Supabase hook signing secret.
 *                            Supabase provides the secret as "v1,whsec_<base64>".
 *                            Store ONLY the <base64> part here (everything after
 *                            "v1,whsec_"). REQUIRED. If unset, every request is
 *                            rejected with 401 (fail closed) unless ALLOW_UNSIGNED
 *                            is explicitly "true".
 *   ALLOW_UNSIGNED           Optional escape hatch for a pre-secret test window
 *                            only. Set to "true" to skip signature verification.
 *                            NEVER set this in production - it lets anyone who
 *                            learns the URL send SMS on your account.
 *   MOBILEMESSAGE_USERNAME   Your Mobile Message API username (API key).
 *   MOBILEMESSAGE_PASSWORD   Your Mobile Message API password (API secret).
 *   SMS_SENDER               The "sender" value. Either a registered sender ID of
 *                            up to 11 alphanumeric characters (e.g. "venueplay")
 *                            or a registered number. Must be registered on your
 *                            Mobile Message account. Optional; defaults to
 *                            "venueplay" (lowercase, Dean 4 Nov 2026). A sender ID
 *                            is registered with the provider: check its exact form
 *                            there before relying on this default.
 *   CLICKSEND_USERNAME       Optional BACKUP provider (21 Oct 2026). With this and
 *   CLICKSEND_API_KEY        CLICKSEND_API_KEY set, a Mobile Message error or
 *                            timeout falls through to ClickSend. Unset, nothing
 *                            changes. Setup: ~/venue-enrich/SMS-BACKUP-SETUP.md
 *   CLICKSEND_FROM           Optional. A sender ID registered with ClickSend.
 *                            Unset, ClickSend sends from its shared number.
 *   SMS_COUNTRY              Optional (18 Nov 2026). on (default) | watch | off. Australian mobiles only.
 *   SMS_CAPS                 Optional (18 Nov 2026). off | watch (default) | on. The code caps.
 *   SUPABASE_URL             Optional. With SUPABASE_SERVICE_KEY, where the caps are counted
 *   SUPABASE_SERVICE_KEY     (vp_help_hit). Without both, the caps do not run; the country rule does.
 *   SMS_CAP_SALT             Optional. Salt for the hashed count keys; defaults to the service key.
 *   NUMBER_HOOK_SECRET       Optional (15 Dec 2026). The game Worker's own signing secret (base64), the same
 *                            value as NUMBER_HOOK_SECRET on venueplay-game (never the sign-in secret). It can only send a player's
 *                            six-digit "Not my number" code to an Australian mobile, on the number caps
 *                            (see "THE NUMBER DOOR"). Unset, the game Worker's texts are refused.
 *                            See "SMS GUARD BEGIN" below for every behaviour.
 *
 * Setup steps
 * -----------
 *   1. Deploy this file as its own Cloudflare Worker and set the secrets
 *      (`npx wrangler secret put SEND_SMS_HOOK_SECRET`,
 *      `npx wrangler secret put MOBILEMESSAGE_USERNAME`,
 *      `npx wrangler secret put MOBILEMESSAGE_PASSWORD`, and optionally
 *      `npx wrangler secret put SMS_SENDER`).
 *   2. In the Supabase Dashboard, go to Authentication > Providers and enable
 *      Phone.
 *   3. In Authentication > Hooks (Auth Hooks), configure the "Send SMS" hook:
 *      set its URL to this Worker's public URL, then copy the generated secret.
 *      It looks like "v1,whsec_<base64>" - copy only the <base64> part (after
 *      "v1,whsec_") into the SEND_SMS_HOOK_SECRET Worker secret.
 *
 * Mobile Message API reference
 * ----------------------------
 *   REST API (HTTP Basic auth with API username/password):
 *   POST https://api.mobilemessage.com.au/v1/messages
 *   Header: Authorization: Basic base64(username:password)
 *   Body (JSON):
 *     { "messages": [ { "to": "0412345678", "message": "...",
 *                       "sender": "venueplay", "custom_ref": "..." } ] }
 *   Success (HTTP 200): { "status": "complete",
 *     "results": [ { "status": "success", "message_id": "...", "cost": 1 } ] }
 *   Each recipient result carries its own "status"; we treat anything other than
 *   "success" on the first result as a failure. The "to" field accepts local
 *   (0412...) or international (+61412...) format, so we pass Supabase's E.164
 *   value through unchanged.
 *   Docs: https://mobilemessage.com.au/api-documentation
 *
 * Notes: plain ES module, Australian English, Web Crypto only for HMAC.
 */

/* The build stamp every other Worker carries. Without it deploy-worker.py refuses to ship
   this file, which is why the SMS hook had been pasted by hand and nothing could say which
   version was running. */
const BUILD = '17 Dec 2026, 05:45 · bf879e04';   // tools/stamp-workers.py, do not edit by hand

const FIVE_MINUTES_SECONDS = 60 * 5;

/* OUTBOX GUARD BEGIN (INBOX 357B / 326, 13 Nov 2026). One block, four copies: this file is the source; the same text sits
   between these two markers in venueplay-api-FULL.js, venueplay-game.js and venueplay-sms-hook.js (a Worker is one pasted
   file, so it cannot import). tools/test-outbox-guard.js fails if any copy differs. Edit HERE, then copy the block across.

   WHAT IT DOES
   STAGING (env.VP_ENV === 'staging'): nothing real ever leaves. Emails, texts, push messages, the SMS hook and any
   write to a LIVE venueplay address are caught and answered with a believable "sent", and written to an in-memory
   outbox (globalThis.__vpOutbox, last 50) and the log. Stripe is allowed ONLY with a test key. Before it serves a
   single request it checks its own settings and REFUSES (503) if: a live Stripe key is present; the database address
   is LIVE's; or a send key looks real (staging keys must begin with "staging-", a placeholder that lets the send code
   run so it can be exercised, never a working key).
   LIVE (VP_ENV unset): changes nothing, except one thing that can never hurt a real person: a message addressed ONLY to
   a fiction mobile (+61 491 57x xxx, the regulator's reserved range) or an @example.invalid address is answered as sent
   and not delivered, so test rows can never cost a text or bounce an email.
   BOTH (18 Nov 2026, fix/no-mail-to-placeholder): a quick sign-up's login is a placeholder address on
   VPG.placeholderEmailDomain (the billing Worker's VPQ_PLACEHOLDER_DOMAIN). It is never a mailbox, so NO email ever goes
   to it, whichever code path sends: every Resend POST has those addresses taken out of to / cc / bcc, with one log line
   ("[outbox-guard] placeholder ..."). Anyone real left on it still gets it; a message with nobody left in "to" is
   REFUSED (422, x-vp-outbox-guard: refused-placeholder), so the caller sees a failed send, never a false "sent".
   Every setting is in VPG below. Change them there. */
const VPG = {
  stagingValue: 'staging',                 // env.VP_ENV
  testMobilePrefix: '6149157',             // +61 491 57x xxx, fiction range reserved for drama (INBOX 357B Q7)
  testEmailDomain: 'example.invalid',
  placeholderEmailDomain: 'phone.venueplay.com.au', // a quick sign-up's login (VPQ_PLACEHOLDER_DOMAIN): NEVER mailed, live or staging
  liveSupabaseRef: 'ijkzgmdtwtgfkedqspxm', // LIVE. Never reachable from staging.
  dummyKeyPrefix: 'staging-',              // a send key on staging must start with this
  sendKeys: ['RESEND_API_KEY', 'MOBILEMESSAGE_USERNAME', 'MOBILEMESSAGE_PASSWORD', 'CLICKSEND_USERNAME', 'CLICKSEND_API_KEY', 'TWILIO_AUTH_TOKEN', 'SEND_SMS_HOOK_SECRET', 'NUMBER_HOOK_SECRET'],
  stripeKeys: ['STRIPE_SECRET_KEY'],
  sendHosts: /^(api\.resend\.com|api\.mobilemessage\.com\.au|rest\.clicksend\.com|api\.twilio\.com|api\.instantly\.ai|api\.sendgrid\.com|api\.mailgun\.net|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]*notify\.windows\.com)$/i,
  liveHosts: /^(www\.)?venueplay\.com\.au$|^(api|game)\.venueplay\.com\.au$/i,   // staging may READ these, never write
  stagingHosts: /^[a-z0-9-]+-staging\.venueplay\.com\.au$|^staging\.venueplay\.com\.au$/i
};
function vpgIsStaging(env) { return !!env && String(env.VP_ENV || '') === VPG.stagingValue; }
function vpgDigits(s) {
  let d = String(s == null ? '' : s).replace(/[^0-9]/g, '');
  if (d.indexOf('0') === 0) d = '61' + d.slice(1);
  return d;
}
function vpgIsTestMobile(s) { const d = vpgDigits(s); return d.length >= 8 && d.indexOf(VPG.testMobilePrefix) === 0; }
function vpgIsTestEmail(s) {
  const t = String(s == null ? '' : s).trim().toLowerCase().replace(/[>\s]+$/, '');
  return t.length > VPG.testEmailDomain.length && t.slice(-(VPG.testEmailDomain.length + 1)) === '@' + VPG.testEmailDomain;
}
/* Every recipient named in a send body (JSON): to, destination, recipient, phone, mobile, number. Strings or lists. */
function vpgRecipients(bodyText) {
  const out = [];
  let j = null;
  try { j = JSON.parse(String(bodyText)); } catch (e) { return out; }
  const keys = { to: 1, destination: 1, recipient: 1, phone: 1, mobile: 1, number: 1 };
  (function walk(v, depth) {
    if (depth > 6 || v == null) return;
    if (Array.isArray(v)) { v.forEach(function (x) { walk(x, depth + 1); }); return; }
    if (typeof v !== 'object') return;
    Object.keys(v).forEach(function (k) {
      const x = v[k];
      if (keys[k.toLowerCase()] === 1) { (Array.isArray(x) ? x : [x]).forEach(function (y) { if (typeof y === 'string' || typeof y === 'number') out.push(String(y)); }); }
      else walk(x, depth + 1);
    });
  })(j, 0);
  return out;
}
/* true for an address on the placeholder domain, in any case, bare or as "Name <addr>". Only that exact domain. */
function vpgIsPlaceholderEmail(s) {
  const t = String(s == null ? '' : s).trim().toLowerCase().replace(/^[^<]*</, '').replace(/[>\s]+$/, '');
  const at = t.lastIndexOf('@');
  return at > 0 && t.slice(at + 1) === VPG.placeholderEmailDomain;
}
/* A Resend body (one message or a batch list) with every placeholder taken out of to / cc / bcc. null when there was
   none (send it exactly as it was); else { body, dropped, empty }: empty = a message has nobody left in "to". */
function vpgStripPlaceholders(bodyText) {
  let j = null;
  try { j = JSON.parse(String(bodyText)); } catch (e) { return null; }
  const list = Array.isArray(j) ? j : [j];
  let dropped = 0, empty = false;
  list.forEach(function (m) {
    if (!m || typeof m !== 'object') return;
    let mine = 0;
    ['to', 'cc', 'bcc'].forEach(function (k) {
      if (m[k] == null) return;
      const was = [];   // one string may hold several addresses ("a@x, b@y"): each is judged on its own, like a list
      (Array.isArray(m[k]) ? m[k] : [m[k]]).forEach(function (a) {
        if (typeof a === 'string' && /[,;]/.test(a)) a.split(/[,;]/).forEach(function (p) { if (p.trim()) was.push(p.trim()); });
        else was.push(a);
      });
      const keep = was.filter(function (a) { return !vpgIsPlaceholderEmail(a); });
      if (keep.length === was.length) return;
      mine += was.length - keep.length;
      if (keep.length) m[k] = keep; else delete m[k];
    });
    if (mine && (m.to == null || (Array.isArray(m.to) && !m.to.length))) empty = true;
    dropped += mine;
  });
  return dropped ? { body: JSON.stringify(j), dropped: dropped, empty: empty } : null;
}
/* FAIL CLOSED helpers (18 Nov): the placeholder domain anywhere in raw text, any case (a JSON \u0040 counts as @). */
function vpgHasPlaceholder(text) {
  return String(text == null ? '' : text).replace(/\\u0040/gi, '@').toLowerCase().indexOf('@' + VPG.placeholderEmailDomain) >= 0;
}
function vpgPlaceholderRefusal() {
  return new Response(JSON.stringify({ statusCode: 422, name: 'validation_error', message: 'outbox guard: ' + VPG.placeholderEmailDomain + ' is a quick sign-up placeholder and is never mailed' }), { status: 422, headers: { 'Content-Type': 'application/json', 'x-vp-outbox-guard': 'refused-placeholder' } });
}
/* The text of a body that is not a plain string (a Request, bytes, a Blob, form data). null = cannot be read (a stream). */
async function vpgBodyText(input, isReq, raw) {
  if (raw != null) {
    if (typeof raw === 'string') return raw;
    if (typeof raw.getReader === 'function') return null;
    if (typeof raw.text === 'function') return String(await raw.text());
    const view = (typeof ArrayBuffer !== 'undefined' && raw instanceof ArrayBuffer) ? new Uint8Array(raw) : ((typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(raw)) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : null);
    if (view) { let t = ''; for (let i = 0; i < view.length; i++) t += String.fromCharCode(view[i]); return t; }
    let t = String(raw);
    if (typeof raw.entries === 'function') { try { t += ' ' + JSON.stringify(Array.from(raw.entries())); } catch (e) { return null; } }
    return t;
  }
  return isReq ? String(await input.clone().text()) : '';
}
function vpgIsTestRecipient(r) { return vpgIsTestMobile(r) || vpgIsTestEmail(r); }
/* '' when the settings are safe for this deployment, else why not (staging only). */
function vpgStagingProblem(env) {
  if (!vpgIsStaging(env)) return '';
  const bad = [];
  VPG.stripeKeys.forEach(function (k) { if (/^(sk|rk)_live_/.test(String(env[k] || ''))) bad.push(k + ' is a LIVE Stripe key'); });
  if (String(env.SUPABASE_URL || '').indexOf(VPG.liveSupabaseRef) >= 0) bad.push('SUPABASE_URL is the LIVE database');
  if (String(env.SUPABASE_SERVICE_KEY || '').indexOf(VPG.liveSupabaseRef) >= 0) bad.push('SUPABASE_SERVICE_KEY names the LIVE database');
  VPG.sendKeys.forEach(function (k) { const v = String(env[k] || ''); if (v && v.indexOf(VPG.dummyKeyPrefix) !== 0) bad.push(k + ' looks like a real key (staging keys start "' + VPG.dummyKeyPrefix + '")'); });
  return bad.join('; ');
}
/* A 503 for the whole Worker when staging is set up unsafely; null otherwise (and always null on live). */
function vpgRefuse(env) {
  const why = vpgStagingProblem(env);
  if (!why) return null;
  console.log('[outbox-guard] REFUSING to run: ' + why);
  return new Response(JSON.stringify({ error: 'outbox guard: this staging Worker is set up unsafely and will not run', why: why }), { status: 503, headers: { 'Content-Type': 'application/json', 'x-vp-outbox-guard': 'refused' } });
}
function vpgFake(host, recips, n) {
  const id = 'staging-blocked-' + n;
  let body;
  if (/resend/i.test(host)) body = { id: id, last_event: 'delivered' };
  else if (/mobilemessage/i.test(host)) body = { status: 'complete', results: recips.map(function (r) { return { to: r, status: 'success', message_id: id, cost: 0 }; }) };
  else if (/clicksend/i.test(host)) body = { response_code: 'SUCCESS', http_code: 200, data: { messages: recips.map(function (r) { return { to: r, status: 'SUCCESS', message_id: id }; }) } };
  else body = { ok: true, id: id };
  return new Response(JSON.stringify(Object.assign(body, { blocked_by: 'outbox guard' })), { status: 200, headers: { 'Content-Type': 'application/json', 'x-vp-outbox-guard': 'blocked' } });
}
function vpgRecord(kind, host, method, recips, why) {
  const box = globalThis.__vpOutbox || (globalThis.__vpOutbox = []);
  box.push({ at: new Date().toISOString(), kind: kind, host: host, method: method, to: recips.map(function (r) { return String(r).slice(-3); }), why: why });
  if (box.length > 50) box.shift();
  console.log('[outbox-guard] ' + kind + ' ' + method + ' ' + host + ' (' + why + ')');
  return box.length;
}
/* Wraps globalThis.fetch once per isolate. Call first thing in fetch() and scheduled(). */
function vpgInstall(env) {
  if (globalThis.__vpgInstalled === true) return;
  const staging = vpgIsStaging(env);
  const hookHost = (function () { try { return env && env.SEND_SMS_HOOK_URL ? new URL(String(env.SEND_SMS_HOOK_URL)).hostname : ''; } catch (e) { return ''; } })();
  const real = globalThis.fetch;
  if (typeof real !== 'function') return;
  globalThis.__vpgInstalled = true;
  globalThis.fetch = function (input, init) {
    const self = this, args = arguments;
    let host = '', method = 'GET', body = '', auth = '', raw = null;
    try {
      const u = new URL(typeof input === 'string' ? input : (input && input.url) || String(input));
      host = u.hostname;
      method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
      raw = init && init.body != null ? init.body : null;
      body = raw != null ? String(raw) : '';
      const h = init && init.headers;
      auth = h ? String(typeof h.get === 'function' ? (h.get('Authorization') || '') : (h.Authorization || h.authorization || '')) : '';
    } catch (e) { return real.apply(this, arguments); }
    /* Everything after the placeholder check: staging blocks, live fiction recipients. */
    const rest = function () {
      try {
        if (staging) {
          if (VPG.stagingHosts.test(host)) return real.apply(self, args);
          if (host.indexOf(VPG.liveSupabaseRef) >= 0) return Promise.resolve(new Response(JSON.stringify({ message: 'outbox guard: the LIVE database is not reachable from staging' }), { status: 403, headers: { 'Content-Type': 'application/json', 'x-vp-outbox-guard': 'blocked' } }));
          if (host === 'api.stripe.com') {
            if (/(sk|rk)_live_/.test(auth) || /(sk|rk)_live_/.test(body)) return Promise.resolve(new Response(JSON.stringify({ error: { type: 'invalid_request_error', message: 'outbox guard: a LIVE Stripe key is refused on staging' } }), { status: 401, headers: { 'Content-Type': 'application/json', 'x-vp-outbox-guard': 'blocked' } }));
            return real.apply(self, args);
          }
          const isSend = VPG.sendHosts.test(host) || (hookHost && host === hookHost);
          const writesLive = VPG.liveHosts.test(host) && method !== 'GET' && method !== 'HEAD';
          if (isSend || writesLive) {
            const recips = vpgRecipients(body);
            const n = vpgRecord(isSend ? 'send' : 'live-write', host, method, recips, 'staging sends nothing');
            return Promise.resolve(vpgFake(host, recips, n));
          }
          return real.apply(self, args);
        }
        /* LIVE: only a message addressed purely to fiction numbers / example.invalid is caught. Anything unclear passes through. */
        if (method === 'POST' && /^(api\.resend\.com|api\.mobilemessage\.com\.au|rest\.clicksend\.com)$/i.test(host)) {
          const recips = vpgRecipients(body);
          if (recips.length > 0 && recips.every(vpgIsTestRecipient)) {
            const n = vpgRecord('test-recipient', host, method, recips, 'only fiction / example.invalid recipients');
            return Promise.resolve(vpgFake(host, recips, n));
          }
        }
      } catch (e) { /* the guard itself must never break a send: fall through */ }
      return real.apply(self, args);
    };
    /* NEVER TO A PLACEHOLDER (live and staging alike): checked before anything else, and FAILS CLOSED: if the check
       itself throws, a send whose raw text names the placeholder domain is refused (422), any other goes on. */
    try {
      if (method === 'POST' && String(host).toLowerCase() === 'api.resend.com') {
        const isReq = !!input && typeof input === 'object' && typeof input.clone === 'function' && typeof input.text === 'function';
        if (isReq || (raw != null && typeof raw !== 'string')) {
          /* a Request or a body that is not a string: read its text; the placeholder in it = refused whole */
          return vpgBodyText(input, isReq, raw).then(function (text) {
            return text === null || vpgHasPlaceholder(text) ? vpgPlaceholderRefusal() : rest();
          }, function () { return vpgPlaceholderRefusal(); });
        }
        if (body) {
          const ph = vpgStripPlaceholders(body);
          if (ph) {
            vpgRecord('placeholder', host, method, [], ph.dropped + ' placeholder address' + (ph.dropped === 1 ? '' : 'es') + ' on ' + VPG.placeholderEmailDomain + (ph.empty ? ' and nobody else: NOT SENT' : ' taken off, sent to the rest'));
            if (ph.empty) return Promise.resolve(vpgPlaceholderRefusal());
            return globalThis.fetch(input, Object.assign({}, init, { body: ph.body }));
          }
          /* not JSON, so nothing could be stripped: the placeholder anywhere in the raw text refuses it */
          let json = true; try { JSON.parse(body); } catch (e) { json = false; }
          if (!json && vpgHasPlaceholder(body)) return Promise.resolve(vpgPlaceholderRefusal());
        }
      }
    } catch (e) {
      if (method === 'POST' && String(host).toLowerCase() === 'api.resend.com' && vpgHasPlaceholder(body)) return Promise.resolve(vpgPlaceholderRefusal());
    }
    return rest();
  };
}
/* OUTBOX GUARD END */

/* SMS GUARD BEGIN (18 Nov 2026, builds/sms-hook-cap-plan-18nov.md and its review).

   WHY. Anyone holding the public anon key can ask Supabase Auth for a phone code, and Supabase hands every one of
   those to THIS Worker. Before this block the hook texted any number on Earth with no count at all: SMS pumping
   (toll fraud) could run up the Mobile Message and ClickSend bills, and nothing in the API Worker can stop it,
   because that call never touches the API Worker.

   TWO RULES, EACH WITH ITS OWN SWITCH (Worker settings, no deploy needed to change them):

   1. COUNTRY. SMS_COUNTRY = on (default) | watch | off. Only an Australian mobile is texted. Supabase keeps a number
      WITHOUT its "+" (api-FULL: "Auth keeps a number without its +"), the API Worker sends it WITH one, and people
      type spaces, 04... and 0061..., so the number is reduced to digits FIRST (smsgDigits) and only then compared
      with 614 and eight more digits. A rule that wanted a "+" would refuse every host and every PartyPlay admin.
      "watch" texts everyone and logs what it would have refused (the switch to flip in the Cloudflare dashboard,
      no deploy, if a real host is ever refused). "off" is the hook exactly as it was.

   2. CAPS. SMS_CAPS = off | watch (default) | on. Counted with vp_help_hit (migration 108) in vp_help_limits, keys
      hashed, never a number. Needs SUPABASE_URL and SUPABASE_SERVICE_KEY on this Worker; without both the caps are
      simply not running (logged), and the country rule still is.
      - A KNOWN login (Supabase says it has signed in before: last_sign_in_at, or a confirmed mobile) is NEVER
        refused on a count. Anyone who knows a host's number can ask Supabase for codes to it; refusing on a count
        would hand that person a way to lock the host out on a game night. Past SMSG.knownAlertPerNumberDay codes
        in a day it files one HQ ticket an hour instead. Its count is written AFTER the reply, so a known login
        waits on no lookup at all, and a store fault cannot touch it.
      - A NEW number (no sign-in yet, every /start and /quick body) is held to SMSG.newPerNumberDay a day and to
        its source's hourly and daily total. Sources come from the SIGNED webhook-id (only a holder of the secret
        chooses it): vpstart_ = start, vpquick_ = quick, vptry_ = tryit, vphost_ = host (host sign-up, 30 Nov 2026),
        anything else = auth (Supabase itself).
        Each source has its own keys, so one page spending its allowance never stops another.
      - watch: counts, logs every would-be refusal and files the alert, refuses nothing on a count.
        on: refuses a new number over a cap (429), and when the count cannot be read in SMSG.readTimeoutMs it
        refuses new numbers (fail CLOSED, 503) while known logins still go (fail OPEN).
      - Time: in "on", the count is made BEFORE a new number's text (10 Dec 2026, break test #1: a read before and a write
        after let a burst of 40 at once all through). vp_help_hit adds one and answers within-or-not in one statement, so
        two requests at once can never both take the last place: the number's count first, then the source's hour and
        day together, all under one SMSG.readTimeoutMs deadline. A refusal by the number's own cap spends no source
        allowance. A count that cannot be made (a fault or the deadline) refuses the new number (503); a known login is
        never asked about. In "watch" one read (one GET for all three keys) runs after the reply, then the writes. The writes and alerts always go after the reply (ctx.waitUntil). Windows are vp_help_hit's fixed ones: the day starts
        00:00 UTC (10 am Brisbane), the hour on the hour.

   The refusal is Supabase's hook error shape, { error: { http_code, message } }, the same one this Worker already
   returns when both providers fail. Whether Supabase shows a 4xx message to the page word for word is NOT CHECKED
   against Supabase's docs. Logs carry the source, known or new, the country prefix (two digits) and the decision,
   never a number or a code. */
/* The support line with its hours (INBOX 884, Dean 1 Nov 2026): wherever 07 5228 3667 shows, the hours come with it.
   This Worker cannot import, so it keeps its own copy of the billing Worker's VP_SUPPORT_HOURS_LINE, word for word
   (sms-hook-caps.test.js holds the two to the same words). */
const VP_SUPPORT_HOURS_LINE = 'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).';
const SMSG = {
  auMobile: /^614\d{8}$/,                 // digits only, after smsgDigits
  newPerNumberDay: 6,                     // a prospect needs 1 to 3
  knownAlertPerNumberDay: 10,             // a known login is never refused; past this, one HQ ticket an hour
  /* 10 Dec 2026 (break test, builds/break-test-10dec/signups.md #2 #3): start and host raised for the hosts' launch, so the
     API Worker's per-network caps (start 8 an hour and 12 a day, host 3 and 6) bite long before a whole source is spent. */
  /* number = a player's "Not my number" code from the game Worker (vpnum_, 15 Dec 2026): its own allowance, so a run on it
     never spends a host's sign-in codes. The game Worker's own caps (20 an hour a network, 5 a day a player, 3 a day a
     new number) bite long before these. */
  /* pub = a host giving a pub its own login (vppub_, 15 Dec 2026, builds/pub-login-text-code-15dec.md): its own allowance, so
     pub codes never spend host sign-up's. pub day = the API Worker's VPH_PUB_CODES_ALL_DAY. */
  perSourceHour: { pub: 20, auth: 120, start: 120, quick: 60, tryit: 20, host: 60, number: 30 },     // host = the API Worker's VHS_CODES_ALL_HOUR
  perSourceDay: { pub: 60, auth: 600, start: 400, quick: 300, tryit: 60, host: 200, number: 120 },   // and VHS_CODES_ALL_DAY
  /* the number door's OWN per-number day count (sms:nnd:, review S2 15 Dec): a stranger's number typed into "Not my
     number" never spends that person's own sign-up allowance (newPerNumberDay, sms:nd:), and the reverse. */
  numberPerNumberDay: 3,
  /* one send per signed webhook id (review N1). A day window, not 10 minutes (round 2, R2-N1): vp_help_hit's windows are
     fixed on the clock, so a short one could reset between a request and its replay inside the 5-minute signature window.
     The day boundary itself is closed by numberDayEdge (a number-door request must be signed in the current UTC day). */
  numberOnceSecs: 86400,
  readTimeoutMs: 800,                     // Supabase gives the whole hook about 5 s; the providers need 4.7 of it
  hour: 3600,
  day: 86400,
  refuseCountry: 'venueplay sign-in codes go to Australian mobiles only. ' + VP_SUPPORT_HOURS_LINE,
  refuseCap: 'Too many codes have been asked for. Please try again later. ' + VP_SUPPORT_HOURS_LINE,
  refuseStore: 'We could not send a code just now. Please try again in a minute. ' + VP_SUPPORT_HOURS_LINE
};
/* Digits only. 0061... and +61... lose their international prefix, 04... becomes 614..., 61... is kept.
   A bare 4 and eight digits (no 0, no 61) is NOT made Australian (28 Nov 2026, review 118 SHOULD 2 = 18 Nov review 2
   SHOULD 8): the provider is handed the string as typed, and digits with no "+" are read as international, so
   "491234567" would go to +49. No caller sends that shape (Supabase keeps 614..., the page and the API Worker send
   +614..., PartyPlay sends +614...), so it is refused: every string that passes is one the providers read as
   Australian, as typed. */
function smsgDigits(s) {
  let d = String(s == null ? '' : s).replace(/[^0-9]/g, '');
  if (d.indexOf('00') === 0) d = d.slice(2);
  else if (d.indexOf('0') === 0) d = '61' + d.slice(1);
  return d;
}
/* The characters a phone number is written with, and nothing else: "61412345678,447700900123" or a number with
   letters in it is refused, so the string checked is the string the provider is handed. */
function smsgIsAuMobile(phone) {
  const s = String(phone == null ? '' : phone).trim();
  if (!/^[+0-9 ()\-.]{1,30}$/.test(s)) return false;
  return SMSG.auMobile.test(smsgDigits(s));
}
/* The country prefix, for logs and tickets: two digits, never more of the number. */
function smsgPrefix(phone) { return '+' + smsgDigits(phone).slice(0, 2); }
function smsgMode(v, allowed, dflt) {
  const x = String(v == null ? '' : v).trim().toLowerCase();
  return allowed.indexOf(x) >= 0 ? x : dflt;
}
function smsgCountryMode(env) { return smsgMode(env && env.SMS_COUNTRY, ['on', 'watch', 'off'], 'on'); }
function smsgCapsMode(env) { return smsgMode(env && env.SMS_CAPS, ['on', 'watch', 'off'], 'watch'); }
function smsgSource(webhookId) {
  const id = String(webhookId || '');
  if (id.indexOf('vpstart_') === 0) return 'start';
  if (id.indexOf('vpquick_') === 0) return 'quick';
  if (id.indexOf('vptry_') === 0) return 'tryit';
  if (id.indexOf('vphost_') === 0) return 'host';
  if (id.indexOf('vpnum_') === 0) return 'number';
  if (id.indexOf('vppub_') === 0) return 'pub';
  return 'auth';
}
/* Known = Supabase says this login has signed in before, or its mobile is confirmed. The API Worker's bodies carry
   neither, so every /start and /quick number is new. A login adding its first mobile (user.phone empty) is known
   when it has signed in (by its one-off link). */
function smsgKnown(u) { return !!(u && (u.last_sign_in_at || (u.phone && u.phone_confirmed_at))); }
function smsgHasStore(env) { return !!(env && env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY); }
function smsgHeaders(env) {
  return { apikey: env.SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json' };
}
async function smsgHash(env, digits) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(env.SMS_CAP_SALT || env.SUPABASE_SERVICE_KEY) + '|sms|' + digits));
  const a = new Uint8Array(buf);
  let h = '';
  for (let i = 0; i < a.length; i++) h += (a[i] < 16 ? '0' : '') + a[i].toString(16);
  return h.slice(0, 32);
}
/* The window vp_help_hit files a hit under: floor(epoch / secs) * secs. */
function smsgWindowMs(secs, nowMs) { return Math.floor(nowMs / 1000 / secs) * secs * 1000; }
/* ONE read for every key: { ok, counts: { key: hits in its current window } }. A deadline, and any fault, is ok:false. */
async function smsgRead(env, keys, nowMs) {
  const names = Object.keys(keys).map(function (n) { return keys[n].key; });
  const url = String(env.SUPABASE_URL) + '/rest/v1/vp_help_limits?select=key,window_start,hits&key=in.'
    + encodeURIComponent('(' + names.map(function (k) { return '"' + k + '"'; }).join(',') + ')') + '&order=window_start.desc&limit=200';
  const abort = new AbortController();
  const timer = setTimeout(function () { abort.abort(); }, SMSG.readTimeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', headers: smsgHeaders(env), signal: abort.signal });
    if (!res || !res.ok) return { ok: false, why: 'status ' + (res ? res.status : 'none') };
    const rows = JSON.parse(await res.text());
    if (!Array.isArray(rows)) return { ok: false, why: 'not a list' };
    const counts = {};
    Object.keys(keys).forEach(function (n) {
      const k = keys[n], w = smsgWindowMs(k.secs, nowMs);
      counts[n] = 0;
      rows.forEach(function (r) { if (r && r.key === k.key && Date.parse(r.window_start) === w) counts[n] += Number(r.hits) || 0; });
    });
    return { ok: true, counts: counts };
  } catch (e) {
    return { ok: false, why: (e && e.name === 'AbortError') ? 'timed out' : 'error' };
  } finally {
    clearTimeout(timer);
  }
}
/* One hit, through the same function the help desk uses. limit = what counts as "within"; the answer is
   true while within, null when the store could not be asked. */
async function smsgHit(env, key, secs, limit, signal) {
  try {
    const res = await fetch(String(env.SUPABASE_URL) + '/rest/v1/rpc/vp_help_hit', { method: 'POST', headers: smsgHeaders(env),
      body: JSON.stringify({ p_key: key, p_window_secs: secs, p_limit: limit }), signal: signal });
    if (!res || !res.ok) return null;
    const v = JSON.parse(await res.text());
    return v === true || v === false ? v : null;
  } catch (e) { return null; }
}
function smsgToken() {
  const a = new Uint8Array(9); crypto.getRandomValues(a);
  let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* THE ALERT, the short-link burst pattern (api-FULL vpaShortLinkMiss): at most ONE urgent HQ ticket an hour per
   kind, gated by a vp_help_hit key, written straight to vp_help_tickets as the help desk writes it. Counts, the
   source and a country prefix only: never a number, never a code. */
async function smsgAlert(env, what, title, message) {
  console.log('[sms-guard] alert ' + what);
  if (!smsgHasStore(env)) return;
  if ((await smsgHit(env, 'sms:alert:' + what, SMSG.hour, 1)) !== true) return;
  try {
    await fetch(String(env.SUPABASE_URL) + '/rest/v1/vp_help_tickets', { method: 'POST',
      headers: Object.assign(smsgHeaders(env), { Prefer: 'return=minimal' }),
      body: JSON.stringify({ brand: 'venueplay', category: 'sales', channel: 'web_form', status: 'new', priority: 'urgent',
        subject: title, message: message + ' No mobile number or code is in this ticket.',
        reply_token: smsgToken(), contact_typed: false }) });
  } catch (e) { /* the alert must never break a send */ }
}
function smsgLater(ctx, p) {
  const q = Promise.resolve(p).catch(function () { return null; });
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(q);
  return q;
}
function smsgRefusal(status, message) {
  return new Response(JSON.stringify({ error: { http_code: status, message: message } }),
    { status: status, headers: { 'Content-Type': 'application/json' } });
}
/* Work for after the reply (counts, alerts): run by the handler once the text has gone (or been refused), each
   under ctx.waitUntil, so none of it delays a code. */
function smsgRunAfter(ctx, after) {
  (after || []).forEach(function (f) { try { smsgLater(ctx, f()); } catch (e) { /* never break a send */ } });
}
/* The whole decision. null = send; a Response = refuse with it. Writes and alerts are pushed onto after. */
async function smsgCheck(request, env, after, u, phone) {
  const source = smsgSource(request.headers.get('webhook-id'));
  const known = smsgKnown(u);
  const prefix = smsgPrefix(phone);
  const tag = '[sms-guard] source=' + source + ' known=' + (known ? 'yes' : 'no') + ' country=' + prefix + ' len=' + smsgDigits(phone).length
    + ' fields=' + Object.keys(u || {}).sort().join(',').slice(0, 300);

  /* 1. COUNTRY */
  const cmode = smsgCountryMode(env);
  if (cmode !== 'off' && !smsgIsAuMobile(phone)) {
    after.push(() => smsgAlert(env, 'country', 'Sign-in texts: a mobile outside Australia was asked for',
      'A sign-in code was asked for a number starting ' + prefix + ' (source ' + source + '). '
      + (cmode === 'on' ? 'It was refused, nothing was sent.' : 'SMS_COUNTRY is watch, so it WAS sent.')
      + ' One of these an hour at most. A burst of them is somebody trying to run up our text bill.'));
    if (cmode === 'on') { console.log(tag + ' decision=refuse rule=country'); return smsgRefusal(400, SMSG.refuseCountry); }
    console.log(tag + ' decision=send would-refuse=country');
  }

  /* 2. CAPS. The number door (review S1, 15 Dec 2026) is ALWAYS counted first, whatever SMS_CAPS says: off, watch or a
     typo is "on" for it, and with no store it is refused (503), never sent uncounted. */
  const numberSrc = source === 'number';
  if (numberSrc && numberDayEdge(request)) { console.log(tag + ' decision=refuse rule=day-edge'); return smsgRefusal(503, SMSG.refuseStore); }
  const mode = numberSrc ? 'on' : smsgCapsMode(env);
  if (mode === 'off') return null;
  if (vpgIsTestMobile(phone)) return null;                   // the fiction range is never texted on live, never counted
  if (!smsgHasStore(env)) {
    if (numberSrc) { console.log(tag + ' caps=on store=none decision=refuse rule=store'); return smsgRefusal(503, SMSG.refuseStore); }
    console.log(tag + ' caps=' + mode + ' store=none decision=send'); return null;
  }
  const digits = smsgDigits(phone);
  let h;
  try { h = await smsgHash(env, digits); } catch (e) { h = null; }

  if (known) {
    /* Never refused. The count is written after the reply; past the alert line, one ticket. */
    console.log(tag + ' caps=' + mode + ' decision=send');
    if (h) after.push(() => smsgHit(env, 'sms:kd:' + h, SMSG.day, SMSG.knownAlertPerNumberDay).then(function (within) {
      if (within === false) return smsgAlert(env, 'known', 'Sign-in texts: many codes for one host mobile today',
        'More than ' + SMSG.knownAlertPerNumberDay + ' sign-in codes were asked for one known login\'s mobile today (source ' + source + ', country ' + prefix + '). '
        + 'It is NOT refused (that would lock the host out). If the host did not ask for them, somebody who knows the number is. Supabase\'s own spacing between codes for one login (if set) slows it.');
    }));
    return null;
  }

  const keys = (h && numberSrc) ? {
    once: { key: 'sms:id:' + String(request.headers.get('webhook-id') || '').slice(0, 80), secs: SMSG.numberOnceSecs, limit: 1 },
    number: { key: 'sms:nnd:' + h, secs: SMSG.day, limit: SMSG.numberPerNumberDay },
    sourceHour: { key: 'sms:src:number:h', secs: SMSG.hour, limit: SMSG.perSourceHour.number },
    sourceDay: { key: 'sms:src:number:d', secs: SMSG.day, limit: SMSG.perSourceDay.number }
  } : h ? {
    number: { key: 'sms:nd:' + h, secs: SMSG.day, limit: SMSG.newPerNumberDay },
    sourceHour: { key: 'sms:src:' + source + ':h', secs: SMSG.hour, limit: SMSG.perSourceHour[source] },
    sourceDay: { key: 'sms:src:' + source + ':d', secs: SMSG.day, limit: SMSG.perSourceDay[source] }
  } : null;
  /* WATCH READS AFTER THE REPLY (18 Nov 2026, plan review SHOULD 1). Watch never refuses on a count, so a new
     number's text has no reason to wait on the read: up to SMSG.readTimeoutMs before the send, plus the backup
     provider's time, could pass Supabase's ~5 s for the whole hook. In watch the read, the log line, any alert and
     the counts all run after the text (ctx.waitUntil). Only "on" reads before the send, because only "on" can refuse. */
  if (mode !== 'on') {
    after.push(async () => {
      const later = [];
      await smsgWeigh(env, keys, mode, source, prefix, tag, later);
      await Promise.all(later.map(function (f) { return Promise.resolve().then(f).catch(function () { return null; }); }));
    });
    return null;
  }
  return smsgCountFirst(env, keys, source, prefix, tag, after);
}
/* "on": COUNT FIRST, then decide (10 Dec 2026, break test #1). Each hit is vp_help_hit's own atomic add-and-compare, so the
   answer already includes every request before it, however many land at once. null = send; a Response = refuse. */
async function smsgCountFirst(env, keys, source, prefix, tag, later) {
  const got = {};
  let why = keys ? null : 'no hash';
  if (keys) {
    const abort = new AbortController();
    const timer = setTimeout(function () { abort.abort(); }, SMSG.readTimeoutMs);
    try {
      /* the number door's once-per-id key first (review N1): a replayed request spends nothing else */
      if (keys.once) got.once = await smsgHit(env, keys.once.key, keys.once.secs, keys.once.limit, abort.signal);
      if (!keys.once || got.once === true) got.number = await smsgHit(env, keys.number.key, keys.number.secs, keys.number.limit, abort.signal);
      if (got.number === true) {
        const both = await Promise.all([smsgHit(env, keys.sourceHour.key, keys.sourceHour.secs, keys.sourceHour.limit, abort.signal),
          smsgHit(env, keys.sourceDay.key, keys.sourceDay.secs, keys.sourceDay.limit, abort.signal)]);
        got.sourceHour = both[0]; got.sourceDay = both[1];
      }
    } finally {
      clearTimeout(timer);
    }
    if (Object.keys(got).some(function (n) { return got[n] === null; })) why = abort.signal.aborted ? 'timed out' : 'error';
  }
  if (why) {
    later.push(() => smsgAlert(env, 'store', 'Sign-in texts: the code counter could not be read',
      'The SMS guard could not count (' + why + ', source ' + source + '). New numbers are refused until it can (known hosts still get their codes).'));
    console.log(tag + ' caps=on store=' + why + ' decision=refuse rule=store');
    return smsgRefusal(503, SMSG.refuseStore);
  }
  const over = Object.keys(got).filter(function (n) { return got[n] === false; });
  if (over.length) {
    later.push(() => smsgAlert(env, 'cap:' + source + ':' + over[0], 'Sign-in texts: a cap was reached (' + source + ')',
      'The ' + over.join(', ') + ' cap for ' + source + ' sign-in codes was reached (limits ' + Object.keys(keys).map(function (n) { return n + '=' + keys[n].limit; }).join(' ')
      + ', country ' + prefix + '). New numbers on ' + source + ' are refused until the window resets; known hosts are never refused.'));
    console.log(tag + ' caps=on counted decision=refuse rule=' + over.join('+'));
    return smsgRefusal(429, SMSG.refuseCap);
  }
  console.log(tag + ' caps=on counted decision=send');
  return null;
}
/* "watch" only (after the reply): read the counts and log what "on" would do. Alerts and writes go onto later. */
async function smsgWeigh(env, keys, mode, source, prefix, tag, later) {
  const got = keys ? await smsgRead(env, keys, Date.now()) : { ok: false, why: 'no hash' };
  if (!got.ok) {
    later.push(() => smsgAlert(env, 'store', 'Sign-in texts: the code counter could not be read',
      'The SMS guard could not read its counts (' + got.why + ', source ' + source + '). '
      + (mode === 'on' ? 'New numbers are refused until it can (known hosts still get their codes).' : 'SMS_CAPS is watch, so nothing was refused.')));
    if (mode === 'on') { console.log(tag + ' caps=on store=' + got.why + ' decision=refuse rule=store'); return smsgRefusal(503, SMSG.refuseStore); }
    console.log(tag + ' caps=watch store=' + got.why + ' decision=send would-refuse=store');
    return null;
  }
  const over = Object.keys(keys).filter(function (n) { return got.counts[n] >= keys[n].limit; });
  const counts = Object.keys(keys).map(function (n) { return n + '=' + got.counts[n] + '/' + keys[n].limit; }).join(' ');
  if (over.length) {
    later.push(() => smsgAlert(env, 'cap:' + source + ':' + over[0], 'Sign-in texts: a cap was reached (' + source + ')',
      'The ' + over.join(', ') + ' cap for ' + source + ' sign-in codes was reached (' + counts + ', country ' + prefix + '). '
      + (mode === 'on' ? 'New numbers on ' + source + ' are refused until the window resets; known hosts are never refused.' : 'SMS_CAPS is watch, so nothing was refused.')));
    if (mode === 'on') { console.log(tag + ' caps=on ' + counts + ' decision=refuse rule=' + over.join('+')); return smsgRefusal(429, SMSG.refuseCap); }
    console.log(tag + ' caps=watch ' + counts + ' decision=send would-refuse=' + over.join('+'));
  } else {
    console.log(tag + ' caps=' + mode + ' ' + counts + ' decision=send');
  }
  later.push(() => Promise.all(Object.keys(keys).map(function (n) { return smsgHit(env, keys[n].key, keys[n].secs, 1000000); })));
  return null;
}
/* true when a number-door request was signed in an earlier UTC day than now (round 2, R2-N1): its once-per-id count lives
   in the current day's window, so a replay across midnight would find it empty. A real request is signed and sent in the
   same moment; one sent in the last second before 00:00 UTC is refused and the player asks again. */
function numberDayEdge(request) {
  const ts = Number(request.headers.get('webhook-timestamp'));
  return !Number.isFinite(ts) || Math.floor(ts / SMSG.day) !== Math.floor(Date.now() / 1000 / SMSG.day);
}
/* SMS GUARD END */

/* THE NUMBER DOOR (15 Dec 2026, agreed-but-off row 10: "change number by text" with nobody typing a login).
   The game Worker's "Not my number" code (venueplay-game.js numberChangeSend) comes here, so it goes out from the same
   sender with the same Mobile Message and ClickSend failover as every sign-in code, and the Mobile Message login is held
   in ONE Worker. The game Worker signs with its OWN secret, NUMBER_HOOK_SECRET on both Workers, one fresh value
   Dean makes and pastes into both: nobody reads or retypes the sign-in secret.
   WHAT THAT SECRET CAN DO, AND NOTHING MORE (a leaked game secret is not a leaked sign-in secret):
     - only a request whose SIGNED webhook-id starts vpnum_ is checked against it, and a vpnum_ id is checked against
       it ALONE (the sign-in secret gets 401 there); any other id is checked against SEND_SMS_HOOK_SECRET alone, as before
     - the code must be exactly six digits (the text cannot be made to say anything else)
     - the number is user.phone alone, and it must be an Australian mobile whatever SMS_COUNTRY says
     - the person is always NEW to the caps (a body cannot claim "signed in before" to skip them): source number,
       its own hour and day totals, and its OWN per-number day count (3, sms:nnd:), never a sign-up's allowance
     - the caps are counted FIRST whatever SMS_CAPS says; no store or a guard fault = refused (503)
     - one send per signed webhook id (a replay inside the 5-minute window is refused)
     - ALLOW_UNSIGNED never opens this door
   Without NUMBER_HOOK_SECRET every vpnum_ request is refused (401). Returns { phone, otp, u } or a Response (refuse). */
function numberDoor(payload) {
  const u = (payload && payload.user) || {};
  const phone = typeof u.phone === 'string' ? u.phone.trim() : '';
  const otp = String((payload && payload.sms && payload.sms.otp) || '');
  if (!/^[0-9]{6}$/.test(otp) || !phone) return new Response('Bad Request', { status: 400 });
  if (!smsgIsAuMobile(phone)) { console.log('[sms-guard] source=number decision=refuse rule=country'); return smsgRefusal(400, SMSG.refuseCountry); }
  return { phone: phone, otp: otp, u: { phone: phone } };
}

export default {
  async fetch(request, env, ctx) {
    vpgInstall(env); { const vpgNo = vpgRefuse(env); if (vpgNo) return vpgNo; }   // OUTBOX GUARD (INBOX 357B)
    /* /health, like every other Worker, so deploy-worker.py can prove the build and Dean can
       see whether the backup provider is switched on. Booleans only: never a secret. */
    if (request.method === "GET" && new URL(request.url).pathname === "/health") {
      return new Response(JSON.stringify({
        ok: true, build: BUILD,
        providers: { mobilemessage: hasMobileMessage(env), clicksend: hasClickSend(env) },
        /* 7 Dec 2026 (R1, builds/cloudflare-settings-answers-2dec.md): the caps switch as the mode the hook ACTS on
           ('on', 'watch' or 'off': a typo reads as watch, exactly as smsgCapsMode does) and whether the caps store is
           set (SUPABASE_URL + SUPABASE_SERVICE_KEY): true or false only, never either value. "SMS_CAPS=on but no
           store" (on refuses nothing then) is one public GET; tools/release-check.py --live compares both. */
        caps: smsgCapsMode(env), caps_store: smsgHasStore(env),
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    // Only accept POST. Supabase always POSTs the hook payload.
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    try {
      // Read the raw body first: signature verification must run over the exact
      // bytes Supabase signed, so we cannot re-serialise the parsed JSON.
      const rawBody = await request.text();

      // Verify the Standard Webhooks signature (or skip with a warning).
      /* THE NUMBER DOOR: a vpnum_ id is checked against NUMBER_HOOK_SECRET ONLY (review M1, 15 Dec 2026): the sign-in
         secret is refused there, so the sign-in secret put on the game Worker by mistake fails closed (401) instead of
         working. Every other id exactly as before. */
      const numberReq = smsgSource(request.headers.get("webhook-id")) === "number";
      const verification = await verifySignature(request, rawBody, env, numberReq ? "number" : undefined);
      if (!verification.ok) {
        console.warn("SMS hook signature verification failed:", verification.reason);
        return new Response("Unauthorised", { status: 401 });
      }

      // Parse the payload.
      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch (err) {
        console.warn("SMS hook received a body that is not valid JSON.");
        return new Response("Bad Request", { status: 400 });
      }

      /* Be defensive about where the phone and otp live.
         A PHONE CHANGE FOR A LOGIN WITH NO MOBILE (29 Oct 2026). The first screen after the one-off
         sign-in link adds the person's mobile with Auth's own phone change (updateUser, then verifyOtp
         "phone_change"). For that text Auth hands this hook the user as it stands: user.phone is still
         EMPTY (an email login) and the number being added is pending, as user.new_phone (Auth's JSON
         name for phone_change). Reading only user.phone answered 400 and no code was ever sent.
         The pending number is used ONLY when the login has no mobile at all, so a sign-in code for a
         login that has one always goes to that number, never to a number someone asked to change to. */
      let u = payload.user || {};
      let phone =
        u.phone || u.new_phone || u.phone_change || payload.phone || "";
      let otp =
        (payload.sms && payload.sms.otp) || payload.otp || "";
      if (numberReq) {
        const door = numberDoor(payload);
        if (door instanceof Response) return door;
        u = door.u; phone = door.phone; otp = door.otp;
      }

      if (!phone || !otp) {
        // Do not log the otp value here.
        console.warn(
          "SMS hook missing phone or otp. phonePresent=" +
            Boolean(phone) +
            " otpPresent=" +
            Boolean(otp)
        );
        return new Response("Bad Request", { status: 400 });
      }

      /* SMS GUARD (18 Nov 2026): Australian mobiles only, and the code caps. See the block above export default. */
      /* A fault inside the guard must never stop a host's code: it falls back to the country rule alone. */
      let refused = null;
      const after = [];
      try { refused = await smsgCheck(request, env, after, u, phone); }
      catch (e) {
        console.error("[sms-guard] fault, country rule only: " + safeWord(e && e.name));
        if (smsgCountryMode(env) === "on" && !smsgIsAuMobile(phone)) refused = smsgRefusal(400, SMSG.refuseCountry);
        if (numberReq) refused = smsgRefusal(503, SMSG.refuseStore);   // the number door is never sent uncounted (review S1)
      }
      if (refused) { smsgRunAfter(ctx, after); return refused; }

      // Build the message. We avoid logging the full code anywhere.
      /* the number door's text goes to a number somebody else may have typed, so it says what to do then (review N2) */
      const message =
        "Your venueplay code is " + otp + ". It expires in a few minutes." + (numberReq ? " Didn't ask for it? Ignore this text." : "");

      // Both providers accept E.164, so pass Supabase's value through unchanged. With the country rule on, it
      // only reaches here as 614... / +614... / 04... / 0061... (a bare 4 and eight digits is refused: smsgDigits).
      const to = String(phone).trim();

      // custom_ref = the Supabase webhook id. It gives provider-side tracing and
      // a handle for de-duplicating retries later. Not sensitive.
      const customRef = String(request.headers.get("webhook-id") || "").slice(0, 64);

      const sent = await deliverSms(env, to, message, customRef);
      smsgRunAfter(ctx, after);   // SMS GUARD: the counts and any alert, after the text, never before it
      if (!sent.ok) {
        /* Supabase's documented hook error shape, so the sign-in screen gets a real error
           rather than a silent wait. The console reads any send failure as ours and offers
           the email code instead. */
        return new Response(
          JSON.stringify({ error: { http_code: 500, message: "Failed to send SMS" } }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }

      // Supabase needs a 200 to consider the hook handled. Empty JSON object.
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err) {
      console.error("SMS hook unexpected error:", err && err.message ? err.message : err);
      return new Response(
        JSON.stringify({ error: "Internal error" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  },
};

/* TWO PROVIDERS, BECAUSE ONE WENT DOWN.

   On 21 Oct 2026 Mobile Message stopped sending and, with it the only provider, no host at
   any venue could sign in: the phone code is the only way into a console. So the hook tries
   Mobile Message first, exactly as before, and if that errors or times out it tries ClickSend,
   but only when ClickSend's two secrets are set. Without them nothing changes, including the
   ten second wait.

   With a backup configured, Mobile Message gets a shorter wait. Supabase gives a hook about
   five seconds before it calls it a timeout, so a ten second first try would leave the backup
   no time at all. The cost: a Mobile Message that is slow but working can now lose the race,
   and a host may get the code twice. Twice beats never.

   The logs say WHICH provider sent or failed and its status, never the number or the code.
   The provider's response body is not logged either, because it can echo the number back. */
const PRIMARY_TIMEOUT_ALONE_MS = 10000;
const PRIMARY_TIMEOUT_WITH_BACKUP_MS = 2500;
const BACKUP_TIMEOUT_MS = 2200;

function hasMobileMessage(env) {
  return !!(env && env.MOBILEMESSAGE_USERNAME && env.MOBILEMESSAGE_PASSWORD);
}
function hasClickSend(env) {
  return !!(env && env.CLICKSEND_USERNAME && env.CLICKSEND_API_KEY);
}
/* A provider status word, safe to log: letters, digits, spaces and _ only, kept short. */
function safeWord(x) {
  return String(x == null ? "" : x).replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 40);
}

async function deliverSms(env, to, message, customRef) {
  const backup = hasClickSend(env);
  const first = await sendViaMobileMessage(env, to, message, customRef,
    backup ? PRIMARY_TIMEOUT_WITH_BACKUP_MS : PRIMARY_TIMEOUT_ALONE_MS);
  if (first.ok) {
    console.log("SMS sent via mobilemessage");
    return { ok: true, provider: "mobilemessage" };
  }
  console.error("SMS mobilemessage failed: " + first.detail);
  if (!backup) {
    return { ok: false, provider: null };
  }
  const second = await sendViaClickSend(env, to, message, customRef, BACKUP_TIMEOUT_MS);
  if (second.ok) {
    console.log("SMS sent via clicksend (mobilemessage failed first)");
    return { ok: true, provider: "clicksend" };
  }
  console.error("SMS clicksend failed too: " + second.detail);
  return { ok: false, provider: null };
}

/* One POST with a hard deadline. Resolves { res, text } or throws (network error, abort). */
async function postWithDeadline(url, headers, body, timeoutMs) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "POST", headers: headers, body: body, signal: abort.signal });
    const text = (await res.text()).trim();
    return { res: res, text: text };
  } finally {
    clearTimeout(timer);
  }
}

/* Mobile Message: HTTP 200 with a results array whose first entry says "success". */
async function sendViaMobileMessage(env, to, message, customRef, timeoutMs) {
  const sender = env.SMS_SENDER || "venueplay";
  const basicAuth = "Basic " + btoa((env.MOBILEMESSAGE_USERNAME || "") + ":" + (env.MOBILEMESSAGE_PASSWORD || ""));
  let r;
  try {
    r = await postWithDeadline("https://api.mobilemessage.com.au/v1/messages",
      { "Content-Type": "application/json", Authorization: basicAuth },
      JSON.stringify({ messages: [{ to: to, message: message, sender: sender, custom_ref: customRef }] }),
      timeoutMs);
  } catch (e) {
    return { ok: false, detail: (e && e.name === "AbortError") ? "timed out" : "network error" };
  }
  let status = "";
  try {
    const parsed = JSON.parse(r.text);
    if (parsed && Array.isArray(parsed.results) && parsed.results[0]) status = String(parsed.results[0].status || "");
  } catch (e) { /* unparseable: a failure below */ }
  if (!r.res.ok || status !== "success") {
    return { ok: false, detail: "status=" + r.res.status + " resultStatus=" + safeWord(status) };
  }
  return { ok: true };
}

/* ClickSend: POST /v3/sms/send, Basic auth with the account username and API key. Success is
   HTTP 200, response_code "SUCCESS", and the first message's status "SUCCESS". The sender is
   CLICKSEND_FROM when set (it must be registered with ClickSend); otherwise ClickSend uses its
   own shared number, which always delivers. */
async function sendViaClickSend(env, to, message, customRef, timeoutMs) {
  const basicAuth = "Basic " + btoa(env.CLICKSEND_USERNAME + ":" + env.CLICKSEND_API_KEY);
  const one = { source: "venueplay", body: message, to: to, custom_string: customRef };
  if (env.CLICKSEND_FROM) one.from = env.CLICKSEND_FROM;
  let r;
  try {
    r = await postWithDeadline("https://rest.clicksend.com/v3/sms/send",
      { "Content-Type": "application/json", Authorization: basicAuth },
      JSON.stringify({ messages: [one] }),
      timeoutMs);
  } catch (e) {
    return { ok: false, detail: (e && e.name === "AbortError") ? "timed out" : "network error" };
  }
  let code = "", status = "";
  try {
    const parsed = JSON.parse(r.text);
    code = String((parsed && parsed.response_code) || "");
    const msgs = parsed && parsed.data && parsed.data.messages;
    if (Array.isArray(msgs) && msgs[0]) status = String(msgs[0].status || "");
  } catch (e) { /* unparseable: a failure below */ }
  if (!r.res.ok || code !== "SUCCESS" || status !== "SUCCESS") {
    return { ok: false, detail: "status=" + r.res.status + " code=" + safeWord(code) + " messageStatus=" + safeWord(status) };
  }
  return { ok: true };
}

/**
 * Verify the Standard Webhooks signature that Supabase attaches to hook
 * requests.
 *
 * Headers:
 *   webhook-id         unique message id
 *   webhook-timestamp  unix seconds when the message was created
 *   webhook-signature  space-separated list of "v1,<base64sig>" entries
 *
 * Signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}`, signed
 * with HMAC-SHA256 using the base64-decoded secret as the key, then base64
 * encoded.
 *
 * Returns { ok: true } on success, or { ok: false, reason } on failure.
 * If SEND_SMS_HOOK_SECRET is unset, this FAILS CLOSED (rejects the request)
 * unless ALLOW_UNSIGNED is explicitly "true". Production MUST set the secret.
 */
async function verifySignature(request, rawBody, env, door) {
  /* MORE THAN ONE SECRET, BECAUSE A ROLLBACK NEEDS BOTH TO WORK.

     This held exactly one secret. On 12 Sep 2026 VenuePlay moved from the Singapore project
     to Sydney, and the new project issues its OWN hook secret: the moment this Worker was
     pointed at Sydney's, Singapore's hook stopped verifying. That is fine while the move
     holds, and it quietly destroys the rollback. Going back to Singapore would have left
     every host unable to receive a sign-in text on EITHER project, which is worse than the
     fault you were rolling back from.

     So the secret is a comma-separated list and any one of them may match. Put the new
     project's first and keep the old one until the move is settled, then drop it. Each is
     still the base64 half, after "v1,whsec_", exactly as before; a single secret with no
     comma behaves precisely as it always did. */
  /* door "number": the game Worker's NUMBER_HOOK_SECRET, and only it (the number door, above export default). Unset is
     refused: ALLOW_UNSIGNED never opens the number door. On staging the outbox guard makes it start "staging-" (it is
     in VPG.sendKeys), and that prefix is taken off here, as the game Worker takes it off before signing. */
  let secretB64 = door === "number" ? env.NUMBER_HOOK_SECRET : env.SEND_SMS_HOOK_SECRET;
  if (door === "number") {
    if (!secretB64) return { ok: false, reason: "NUMBER_HOOK_SECRET not set" };
    secretB64 = String(secretB64).trim();
    if (vpgIsStaging(env) && secretB64.indexOf(VPG.dummyKeyPrefix) === 0) secretB64 = secretB64.slice(VPG.dummyKeyPrefix.length);
    if (!secretB64) return { ok: false, reason: "NUMBER_HOOK_SECRET not set" };
    if (numberSecretIsSignIn(secretB64, env)) return { ok: false, reason: "NUMBER_HOOK_SECRET is the sign-in secret" };
  }

  if (!secretB64) {
    // FAIL CLOSED. Without the signing secret we cannot prove the request came
    // from Supabase, so we must reject it. A fail-open skip here would let any
    // party who learns the Worker URL send SMS on our Mobile Message account
    // (SMS toll fraud). If you genuinely need a pre-secret test window, set the
    // explicit env var ALLOW_UNSIGNED="true" - never leave that on in production.
    if (env.ALLOW_UNSIGNED === "true") {
      console.warn(
        "ALLOW_UNSIGNED=true: skipping signature verification. " +
          "This must NEVER be set in production."
      );
      return { ok: true };
    }
    return { ok: false, reason: "SEND_SMS_HOOK_SECRET not set" };
  }

  const webhookId = request.headers.get("webhook-id");
  const webhookTimestamp = request.headers.get("webhook-timestamp");
  const webhookSignature = request.headers.get("webhook-signature");

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return { ok: false, reason: "missing webhook signature headers" };
  }

  // Reject stale or future-skewed timestamps (~5 minute tolerance).
  const timestampSeconds = Number(webhookTimestamp);
  if (!Number.isFinite(timestampSeconds)) {
    return { ok: false, reason: "invalid webhook-timestamp" };
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  const skew = Math.abs(nowSeconds - timestampSeconds);
  if (skew > FIVE_MINUTES_SECONDS) {
    return { ok: false, reason: "webhook-timestamp skew too large" };
  }

  // Compute the expected signature, once per configured secret.
  const signedContent = webhookId + "." + webhookTimestamp + "." + rawBody;

  /* A secret is itself base64 and base64 never contains a comma, so splitting on one is
     unambiguous. Blanks are dropped so a trailing comma cannot become an empty secret that
     throws on import and takes the good one down with it. */
  /* TAKE THE SECRET IN WHATEVER SHAPE SUPABASE SHOWED IT.

     Supabase displays the hook secret as "v1,whsec_<base64>" and this Worker wanted only the
     <base64> half. The header comment said so; on 12 Sep 2026 Dean pasted the whole displayed
     value, which is the obvious thing to do with a string a screen hands you. atob() threw on
     the comma, the outer catch turned it into a 500, Supabase reported "Unexpected status code
     returned from hook: 500", and the host saw "we could not send a code" with no clue why.
     A Worker that refuses the exact string its own dashboard gives you is a trap.

     ORDER MATTERS: "v1,whsec_" contains a comma, so the prefix goes BEFORE the list is split,
     or one secret becomes the two useless halves "v1" and "whsec_<base64>". */
  const secrets = String(secretB64)
    /* BELT AND BRACES, and prove-checks proved it. Breaking this line on purpose did not
       make a single check go red, because splitting on the comma and stripping whsec_ from
       each entry already handles "v1,whsec_<base64>" on its own: it becomes the two entries
       "v1" and "<base64>", and the loop tries both. Kept because it states the intent and
       costs nothing, but it is not the mechanism; the strip below is. */
    .replace(/v\d+\s*,\s*whsec_/gi, "whsec_")
    .split(",")
    .map(function (x) { return x.trim().replace(/^whsec_/i, ""); })
    .filter(function (x) { return x.length > 0; });
  if (!secrets.length) {
    return { ok: false, reason: "SEND_SMS_HOOK_SECRET is set but empty" };
  }

  // The header may carry several space-separated signatures, each prefixed
  // with a version like "v1,".
  const provided = webhookSignature.split(" ");

  for (let s = 0; s < secrets.length; s++) {
    let expectedSignature;
    try {
      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        base64ToBytes(normaliseB64(secrets[s])),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
      const signatureBuffer = await crypto.subtle.sign(
        "HMAC",
        cryptoKey,
        new TextEncoder().encode(signedContent)
      );
      expectedSignature = bytesToBase64(new Uint8Array(signatureBuffer));
    } catch (e) {
      /* One malformed secret must not stop the others being tried: a rollback list is typed
         by hand under pressure, which is exactly when a character goes missing.

         BUT IT MUST SAY SO. Silently continuing turned a ReferenceError into "no matching
         signature", which is indistinguishable from a stranger knocking. It cost a round of
         debugging on 12 Sep 2026 and in production it would have looked like a wrong secret
         when the real fault was in this file. */
      console.error("SMS hook: secret " + (s + 1) + " of " + secrets.length +
                    " could not be used: " + ((e && e.message) || e));
      continue;
    }
    for (let i = 0; i < provided.length; i++) {
      const entry = provided[i];
      if (!entry) {
        continue;
      }
      // Strip the "v1," (or similar "vN,") version prefix if present.
      const commaIndex = entry.indexOf(",");
      const sigValue = commaIndex >= 0 ? entry.slice(commaIndex + 1) : entry;
      if (constantTimeEqual(sigValue, expectedSignature)) {
        return { ok: true };
      }
    }
  }

  return { ok: false, reason: "no matching signature" };
}

/**
 * Constant-time string comparison. Compares over the length of the longer
 * string to avoid leaking length via early exit timing.
 */
function constantTimeEqual(a, b) {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const length = Math.max(aBytes.length, bBytes.length);
  let result = aBytes.length ^ bBytes.length;
  for (let i = 0; i < length; i++) {
    const aByte = i < aBytes.length ? aBytes[i] : 0;
    const bByte = i < bBytes.length ? bBytes[i] : 0;
    result |= aByte ^ bByte;
  }
  return result === 0;
}

/* THE NUMBER DOOR NEVER RUNS ON THE SIGN-IN SECRET (review-r8-whole-15dec N1, 15 Dec 2026). A vpnum_ id is checked against
   NUMBER_HOOK_SECRET alone, which keeps the sign-in secret off that door only while the two values DIFFER. Pasted with the
   same value, the game Worker would hold the sign-in secret, and that signs any Supabase-shaped text with "signed in
   before" to skip the caps. So any one entry the same as any one sign-in entry, in whatever shape it was pasted
   ("v1,whsec_", "whsec_", base64url, trimmed padding, the staging prefix), shuts the number door (401) and says so in
   the log once per isolate. Sign-in codes are never touched by this. */
let numberSecretClashLogged = false;
function hookSecretKeys(v, env) {
  return String(v || "").replace(/v\d+\s*,\s*whsec_/gi, "whsec_").split(",")
    .map(function (x) {
      let k = x.trim();
      if (vpgIsStaging(env) && k.indexOf(VPG.dummyKeyPrefix) === 0) k = k.slice(VPG.dummyKeyPrefix.length);
      k = k.replace(/^whsec_/i, "");
      return k ? normaliseB64(k) : "";
    })
    .filter(function (x) { return x.length > 0 && !/^v\d+=*$/i.test(x); });   // a bare "v1" (pasted "v1,<base64>") is a version, never a key
}
function numberSecretIsSignIn(numberSecret, env) {
  const signIn = hookSecretKeys(env && env.SEND_SMS_HOOK_SECRET, env);
  const clash = hookSecretKeys(numberSecret, env).some(function (k) { return signIn.indexOf(k) >= 0; });
  if (clash && !numberSecretClashLogged) {
    numberSecretClashLogged = true;
    console.error("NUMBER_HOOK_SECRET is the same as SEND_SMS_HOOK_SECRET: the number door stays shut until NUMBER_HOOK_SECRET is one fresh value of its own");
  }
  return clash;
}

/** Decode a base64 string into a Uint8Array. */
/* Base64 that atob() will actually accept. Supabase's secret is standard base64, but a value
   that has been through a URL or a copy-paste can arrive base64url (- and _ for + and /) or
   with its padding trimmed. Rejecting those throws, and a throw here reads to the host as "we
   could not send a code" with no clue why: exactly what happened on 12 Sep 2026. */
function normaliseB64(x) {
  var out = String(x).replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  while (out.length % 4 !== 0) { out += "="; }
  return out;
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Encode a Uint8Array into a base64 string. */
function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
