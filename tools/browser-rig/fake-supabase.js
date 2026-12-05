/* A STAND-IN FOR supabase-js, FOR THE REAL PAGES IN A REAL BROWSER (tools/test-console-in-chrome.py).

   Served in place of /app/vendor/supabase-js-2.118.0.min.js by the test's local server, and
   nothing else on the page is changed. It gives the pages exactly what they use:
     auth      a signed-in host (the console) or nobody (a phone)
     from()    the few tables vp-session.js reads, answered from window.__FAKE_DB (written by the server)
     channel() realtime broadcast, carried between tabs of this browser by BroadcastChannel, so a console
               tab and a phone tab really talk to each other, through the real vp-channel.js
   Never shipped: it lives under tools/. */
(function () {
  var DB = window.__FAKE_DB || {};
  var SIGNED_IN = !!window.__FAKE_SIGNED_IN;
  /* PER-TAB OVERRIDES (29 Oct 2026, tools/phone-signin-in-chrome.test.py), set before the page's own scripts
     with Page.addScriptToEvaluateOnNewDocument: window.__FAKE_TEST = { signedIn, phone, persist }.
       phone    the signed-in login's mobile as Auth stores it ("61400000001" by default: every real host
                login has one, and a login with none is asked for it first by vp-about-you.js)
       persist  sign-in, sign-out and a verified phone change survive a page load (localStorage), so a
                one-off link that signs in on /app/go arrives signed in on /app/
     Auth calls are recorded in window.__FAKE_AUTH_CALLS. */
  var T = window.__FAKE_TEST || {};
  var PST = { get: function (k) { try { return T.persist ? localStorage.getItem("__fake_" + k) : null; } catch (e) { return null; } },
              set: function (k, v) { try { if (T.persist) localStorage.setItem("__fake_" + k, v); } catch (e) {} } };
  if ("signedIn" in T) SIGNED_IN = !!T.signedIn;
  if (PST.get("in") !== null) SIGNED_IN = PST.get("in") === "1";
  var PHONE = ("phone" in T) ? String(T.phone || "") : "61400000001";
  if (PST.get("phone") !== null) PHONE = PST.get("phone");
  var PENDING = "", META = { name: "Test Host" };
  /* meta (11 Nov 2026, tools/welcome-name-in-chrome.test.py): the login's user_metadata, e.g. { vp_details_due: true }
     for a new prospect login. smsSignIn: a right text code (123456) at the sign-in page signs this tab in, as Auth does. */
  if (T.meta && typeof T.meta === "object") META = JSON.parse(JSON.stringify(T.meta));
  if (PST.get("meta") !== null) { try { META = JSON.parse(PST.get("meta")); } catch (e) {} }
  var CALLS = window.__FAKE_AUTH_CALLS = [];
  /* sel and named are set here, never left to first use: from() wraps a query in a Proxy that answers ANY unknown
     property with a function, so "this.named || []" would be that function (12 Nov 2026). */
  function Query(table) { this.t = table; this.f = []; this.one = false; this.lim = null; this.write = false; this.ord = null; this.sel = "*"; this.named = []; }
  /* REAL COLUMNS (12 Nov 2026, INBOX 278). For a table in window.__FAKE_SCHEMA (the live column list, written by the
     server from COLUMNS-BASELINE.json) a read naming a column the table does not have is refused the way PostgREST
     refuses it, and a select returns only the columns it names, "alias:column" applied. The members list download
     shipped selecting "number" from vp_members; a stand-in that hands back every column whatever is asked could
     never have seen it. Tables not in the schema behave exactly as before. */
  var SCHEMA = window.__FAKE_SCHEMA || {};
  Query.prototype.select = function (s) { if (!this.write) this.sel = s == null ? "*" : String(s); return this; };
  Query.prototype._col = function (k) { this.named.push(k); };
  Query.prototype.eq = function (k, v) { this._col(k); this.f.push(function (r) { return String(r[k]) === String(v); }); return this; };
  Query.prototype.neq = function (k, v) { this._col(k); this.f.push(function (r) { return String(r[k]) !== String(v); }); return this; };
  Query.prototype.in = function (k, vs) { this._col(k); this.f.push(function (r) { return vs.map(String).indexOf(String(r[k])) >= 0; }); return this; };
  Query.prototype.is = function (k, v) { this._col(k); this.f.push(function (r) { return (r[k] == null) === (v == null); }); return this; };
  Query.prototype.ilike = Query.prototype.like = function () { return this; };
  /* ORDER, the way PostgREST does it, for the HQ screens that read the audit newest first
     (19 Oct 2026). Nulls last. Unordered reads keep the stored order, as before. */
  Query.prototype.order = function (k, o) { this._col(k); (this.ord = this.ord || []).push({ k: k, asc: !(o && o.ascending === false) }); return this; };
  /* RANGE, offset then limit, the way PostgREST pages (9 Nov 2026). It answered every page with the whole table,
     so a console that pages its members list until an EMPTY page (members/host.html loadAllMembers) never saw
     one and gave up "did not end": a fake that cannot page cannot model the reads that page (CLAUDE.md). */
  Query.prototype.range = function (a, b) { this.off = Math.max(0, a | 0); this.lim = Math.max(0, (b | 0) - (a | 0) + 1); return this; };
  Query.prototype.limit = function (n) { this.lim = n; return this; };
  Query.prototype.maybeSingle = function () { this.one = 'maybe'; return this; };
  Query.prototype.single = function () { this.one = 'single'; return this; };
  Query.prototype.upsert = Query.prototype.insert = Query.prototype.update = Query.prototype.delete = function () { this.write = true; return this; };
  /* LIVE TABLES. A table named in window.__LIVE_TABLES is read from the test's server (/__db/<table>)
     on every query, so what the real Worker writes (an audit row from /admin/audit) is what the page
     reads back, as it would be live. Added 19 Oct 2026 for tools/hq-lists-in-chrome.test.py. */
  Query.prototype.then = function (res, rej) {
    var self = this;
    if (window.__LIVE_TABLES && window.__LIVE_TABLES.indexOf(this.t) >= 0 && !this.write) {
      return fetch('/__db/' + this.t).then(function (r) { return r.json(); })
        .then(function (rows) { DB[self.t] = rows || []; return self._answer(); }).then(res, rej);
    }
    return Promise.resolve(this._answer()).then(res, rej);
  };
  Query.prototype._answer = function () {
    var known = !this.write && SCHEMA[this.t], picks = null;
    if (known) {
      picks = String(this.sel).split(",").map(function (p) { p = p.trim(); var i = p.indexOf(":"); return i >= 0 ? { as: p.slice(0, i), col: p.slice(i + 1) } : { as: p, col: p }; });
      var names = picks.map(function (p) { return p.col; }).concat(this.named);
      for (var n = 0; n < names.length; n++) {
        if (names[n] !== "*" && known.indexOf(names[n]) < 0)
          return { data: null, error: { code: "42703", message: "column " + this.t + "." + names[n] + " does not exist" } };
      }
    }
    var res = this._rows();
    if (picks && res.data) {
      var proj = function (x) { var o = {}; picks.forEach(function (p) { if (p.col === "*") { for (var k in x) o[k] = x[k]; } else o[p.as] = x[p.col]; }); return o; };
      res.data = Array.isArray(res.data) ? res.data.map(proj) : proj(res.data);
    }
    return res;
  };
  Query.prototype._rows = function () {
    var rows = (DB[this.t] || []).filter(function (r) { return this.f.every(function (f) { return f(r); }); }, this);
    if (this.ord) {
      var ord = this.ord;
      rows = rows.slice().sort(function (a, b) {
        for (var i = 0; i < ord.length; i++) {
          var x = a[ord[i].k], y = b[ord[i].k];
          if (x == null && y == null) continue; if (x == null) return 1; if (y == null) return -1;
          if (x < y) return ord[i].asc ? -1 : 1; if (x > y) return ord[i].asc ? 1 : -1;
        }
        return 0;
      });
    }
    var total = rows.length;   // count:'exact' is the whole match, before the range, as PostgREST answers it
    if (this.off) rows = rows.slice(this.off);
    if (this.lim != null) rows = rows.slice(0, this.lim);
    return this.write ? { data: null, error: null } : (this.one ? { data: rows[0] || null, error: null } : { data: rows, error: null, count: (this.off || this.lim != null) ? total : rows.length });
  };
  function session() {
    return SIGNED_IN ? { access_token: 'fake-token', user: { id: window.__FAKE_UID, email: 'host@test.local', phone: PHONE, user_metadata: META } } : null;
  }
  function client() {
    var chans = [];
    return {
      auth: {
        getSession: function () { return Promise.resolve({ data: { session: session() }, error: null }); },
        getUser: function () { var s = session(); return Promise.resolve({ data: { user: s && s.user }, error: null }); },
        onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
        signOut: function (o) { CALLS.push({ fn: "signOut", args: o || null }); if (T.persist) { SIGNED_IN = false; PST.set("in", "0"); } return Promise.resolve({ error: null }); },
        /* hookAuOnly (28 Nov 2026, tools/signin-au-only-in-chrome.test.py): the SMS hook with SMS_COUNTRY=on refuses a phone
           that is not +614 and eight digits, and Supabase hands the page a generic hook error, nothing sent. Off by default. */
        signInWithOtp: function (a) { CALLS.push({ fn: "signInWithOtp", args: a });
          if (T.hookAuOnly && a && a.phone && !/^\+614\d{8}$/.test(String(a.phone))) return Promise.resolve({ data: null, error: { status: 500, code: "unexpected_failure", message: "Error running hook URI: https://venueplay-sms.example" } });
          return Promise.resolve({ error: null }); },
        updateUser: function (a) {
          CALLS.push({ fn: "updateUser", args: a });
          if (a && a.phone === "+61400000009") return Promise.resolve({ data: null, error: { message: "Phone number already registered by another user", code: "phone_exists" } });
          if (a && a.data) { for (var k in a.data) META[k] = a.data[k]; PST.set("meta", JSON.stringify(META)); }
          if (a && a.phone) PENDING = a.phone;
          return Promise.resolve({ data: { user: session() && session().user }, error: null });
        },
        verifyOtp: function (a) {
          CALLS.push({ fn: "verifyOtp", args: a });
          if (a && a.token_hash) {   // the one-off link: a session on this device
            SIGNED_IN = true; PST.set("in", "1");
            return Promise.resolve({ data: { session: session(), user: session().user }, error: null });
          }
          if (a && a.type === "phone_change") {
            if (a.phone === PENDING && a.token === "123456") { PHONE = PENDING.replace("+", ""); PST.set("phone", PHONE); return Promise.resolve({ data: { user: session().user }, error: null }); }
            return Promise.resolve({ data: { user: null }, error: { message: "Token has expired or is invalid" } });
          }
          if (T.smsSignIn && a && a.type === "sms") {
            if (a.token !== "123456") return Promise.resolve({ data: {}, error: { message: "Token has expired or is invalid" } });
            SIGNED_IN = true; PST.set("in", "1"); if (a.phone) { PHONE = String(a.phone).replace("+", ""); PST.set("phone", PHONE); }
            return Promise.resolve({ data: { session: session(), user: session().user }, error: null });
          }
          return Promise.resolve({ data: {}, error: null });
        },
        /* A fresh session carries what the server wrote on the login since (vp-about-you.js after the details are in). */
        refreshSession: function () { CALLS.push({ fn: "refreshSession" }); var s = session(); if (s && T.metaAfterRefresh) { for (var k in T.metaAfterRefresh) META[k] = T.metaAfterRefresh[k]; PST.set("meta", JSON.stringify(META)); } return Promise.resolve({ data: { session: session() }, error: null }); }
      },
      /* Any query method this stand-in does not model (gte, lt, not, or, csv...) chains and filters
         nothing, so an admin page that narrows a read differently still gets its rows rather than a
         TypeError. Added 19 Oct 2026 for the admin pages (tools/browser-rig/admin_site.py). */
      from: function (t) {
        var q = new Query(t);
        return typeof Proxy === 'undefined' ? q : new Proxy(q, { get: function (o, k) {
          if (k in o) return o[k];
          if (typeof k === 'string') return function () { return this; };
          return undefined;
        } });
      },
      rpc: function () { return Promise.resolve({ data: null, error: null }); },
      channel: function (name) {
        var handlers = [], bc = null, statusCb = null;
        /* THE LINE (4 Nov 2026, tools/room-dropout-in-chrome.test.py). Only on a page that sets
           window.__FAKE_LINE_WATCH before its scripts: when window.__lineDown() says the phone has no
           network, nothing goes out and nothing comes in, a channel cannot join, and a joined one is
           lost the way supabase-js loses it (at once when the page heard "offline", after a missed
           heartbeat when it did not) and joins again by itself once the line is back. Every other
           suite sees exactly the channel it always did. */
        if (window.__FAKE_LINE_WATCH) {
          var down = function () { try { return !!(window.__lineDown && window.__lineDown()); } catch (e) { return false; } };
          var dead = false, joined = false, downFor = 0, watchT = null;
          var deliver = function (e) { if (down()) return; handlers.forEach(function (h) { if (h.type === 'broadcast' && (!h.ev || h.ev === e.data.event)) { try { h.cb({ event: e.data.event, payload: e.data.payload }); } catch (err) { setTimeout(function () { throw err; }); } } }); };
          var join = function () {
            if (dead) return;
            if (down()) { setTimeout(join, 500); return; }
            bc = new BroadcastChannel('fake-rt:' + name); bc.onmessage = deliver; joined = true; downFor = 0;
            setTimeout(function () { if (!dead && statusCb) statusCb('SUBSCRIBED'); }, 5);
          };
          var watch = function () {
            if (dead || !joined) return;
            if (!down()) { downFor = 0; return; }
            downFor += 1000;
            if (downFor >= (navigator.onLine === false ? 1000 : 17000)) {
              joined = false; try { bc.close(); } catch (e) {} bc = null;
              if (statusCb) statusCb('CHANNEL_ERROR');
              setTimeout(join, 1000);
            }
          };
          var lch = {
            on: function (type, filter, cb) { handlers.push({ type: type, ev: filter && filter.event, cb: cb }); return lch; },
            subscribe: function (cb) { statusCb = cb; join(); if (!watchT) watchT = setInterval(watch, 1000); return lch; },
            send: function (m) { if (bc && joined && !down()) bc.postMessage({ event: m.event, payload: JSON.parse(JSON.stringify(m.payload)) }); return Promise.resolve('ok'); },
            unsubscribe: function () { dead = true; clearInterval(watchT); if (bc) { try { bc.close(); } catch (e) {} bc = null; } if (statusCb) setTimeout(function () { statusCb('CLOSED'); }); return Promise.resolve('ok'); },
            track: function () { return Promise.resolve('ok'); }
          };
          chans.push(lch);
          return lch;
        }
        var ch = {
          on: function (type, filter, cb) { handlers.push({ type: type, ev: filter && filter.event, cb: cb }); return ch; },
          subscribe: function (cb) {
            statusCb = cb;
            bc = new BroadcastChannel('fake-rt:' + name);
            bc.onmessage = function (e) { handlers.forEach(function (h) { if (h.type === 'broadcast' && (!h.ev || h.ev === e.data.event)) { try { h.cb({ event: e.data.event, payload: e.data.payload }); } catch (err) { setTimeout(function () { throw err; }); } } }); };
            setTimeout(function () { if (cb) cb('SUBSCRIBED'); }, 5);
            return ch;
          },
          send: function (m) { if (bc) bc.postMessage({ event: m.event, payload: JSON.parse(JSON.stringify(m.payload)) }); return Promise.resolve('ok'); },
          unsubscribe: function () { if (bc) { bc.close(); bc = null; } if (statusCb) setTimeout(function () { statusCb('CLOSED'); }); return Promise.resolve('ok'); },
          track: function () { return Promise.resolve('ok'); }
        };
        chans.push(ch);
        return ch;
      },
      removeChannel: function (ch) { return ch && ch.unsubscribe ? ch.unsubscribe() : Promise.resolve(); },
      getChannels: function () { return chans; }
    };
  }
  window.supabase = { createClient: function () { return client(); } };
})();
