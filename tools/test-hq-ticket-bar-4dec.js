/* THE TICKET'S ACTIONS AT THE TOP OF AN HQ TICKET, run for real (INBOX 1064(1), Dean 3 Dec 2026: inside a ticket, "Close
   ticket without replying, Waiting on them, Send and close" must be at the TOP, or a sticky bar, not only at the bottom of a
   long thread).

   The REAL venueplay/app/vp-helpdesk-hq.js is started on a small fake HQ whose elements are built from the HTML the page
   writes (ids, classes, attributes, nesting, button words), so a click on a bar button runs the page's own handlers and the
   fake Worker records what was asked. This suite checks:
     - the bar: #hdBar, first in the open ticket, not inside a panel; Back to tickets, then the ticket's actions in order,
       each in the SAME words as the button it stands for, each pointing at a button that is on the page
     - which actions it holds for an open, waiting, closed, junk, no-email, Instantly-alert, vendor-notice and own-domain
       ticket: the same rules as the bottom row and the Send and close under the reply box
     - every bar button runs the page's own guard: Close and Waiting ask the Worker once; Block sender only opens its
       confirm (nothing is blocked until "Block <address>" is tapped); Send and close refuses a left-in fill-in and the
       phone line on a player's ticket; with nothing typed, or on the Internal note tab, it sends nothing and opens the reply
       box; the one-reply-a-day hold shows its banner at the TOP of the reply box with the big Send anyway, unchanged, and
       the bar never sends "anyway"; a bar tap while a send is in flight sends nothing more
     - the Tickets tab and Back to tickets still go back to the list (1064(2))
     - the CSS: sticky under HQ's top bar (z-index under it), the keyboard and safe-area top, opaque, the 390 px grid with
       44 px buttons, scroll-margin so nothing revealed lands under the bar; barTop and barPlace with a phone keyboard open

   Run from the repo root:  jsc tools/test-hq-ticket-bar-4dec.js
*/
var fails = 0, ran = 0;
function check(name, ok, saw) { ran++; if (ok) print('  ok   ' + name); else { print('  FAIL ' + name + (saw === undefined ? '' : '   saw: ' + JSON.stringify(saw).slice(0, 400))); fails++; } }
var SRC = readFile('venueplay/app/vp-helpdesk-hq.js'), HQ = readFile('venueplay/app/hq.html');

/* ------------------------------------------------------------------ a small DOM, built from the page's own HTML */
var VOID = { input: 1, br: 1, img: 1, hr: 1, meta: 1, link: 1, source: 1 };
function decode(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&middot;/g, '·').replace(/&amp;/g, '&'); }
function mkDoc() {
  var D = { all: [], scrolled: [], focused: [] };
  function El(tag, attrs) {
    var e = { tagName: String(tag || 'div').toUpperCase(), attrs: attrs || {}, children: [], parentNode: null, handlers: {}, value: '', _text: null,
      disabled: !!(attrs && 'disabled' in attrs), style: { props: {}, setProperty: function (k, v) { this.props[k] = v; } } };
    e.id = e.attrs.id || '';
    var cls = {}; String(e.attrs['class'] || '').split(/\s+/).forEach(function (c) { if (c) cls[c] = 1; });
    e.classList = { add: function (c) { cls[c] = 1; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
      toggle: function (c, f) { var w = f === undefined ? !cls[c] : !!f; if (w) cls[c] = 1; else delete cls[c]; return w; }, list: cls };
    e.getAttribute = function (k) { return k in e.attrs ? e.attrs[k] : null; };
    e.setAttribute = function (k, v) { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
    e.addEventListener = function (t, f) { (e.handlers[t] = e.handlers[t] || []).push(f); };
    e.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = e; e.children.push(c); return c; };
    e.insertBefore = function (c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = e; var i = e.children.indexOf(ref); if (i < 0) e.children.push(c); else e.children.splice(i, 0, c); return c; };
    e.removeChild = function (c) { var i = e.children.indexOf(c); if (i >= 0) e.children.splice(i, 1); c.parentNode = null; return c; };
    Object.defineProperty(e, 'firstChild', { get: function () { return e.children[0] || null; } });
    Object.defineProperty(e, 'firstElementChild', { get: function () { return e.children[0] || null; } });
    Object.defineProperty(e, 'className', { get: function () { return Object.keys(cls).join(' '); }, set: function (v) { Object.keys(cls).forEach(function (k) { delete cls[k]; }); String(v).split(/\s+/).forEach(function (c) { if (c) cls[c] = 1; }); } });
    Object.defineProperty(e, 'textContent', {
      get: function () { if (e._text != null) return e._text; return e.children.map(function (c) { return c.textContent; }).join(''); },
      set: function (v) { e.children.forEach(function (c) { c.parentNode = null; }); e.children = []; e._text = String(v); } });
    Object.defineProperty(e, 'innerHTML', {
      get: function () { return e._html || ''; },
      set: function (v) { e.children.forEach(function (c) { c.parentNode = null; }); e._html = String(v); e.children = []; e._text = null; parseInto(e, String(v)); } });
    e.matches = function (sel) { return sel.split(',').some(function (one) { return matchOne(e, one.trim()); }); };
    e.closest = function (sel) { for (var x = e; x && x.matches; x = x.parentNode) if (x.matches(sel)) return x; return null; };
    e.querySelectorAll = function (sel) { var out = []; (function walk(n) { n.children.forEach(function (c) { if (c.matches(sel)) out.push(c); walk(c); }); })(e); return out; };
    e.querySelector = function (sel) { return e.querySelectorAll(sel)[0] || null; };
    e.contains = function (x) { for (; x; x = x.parentNode) if (x === e) return true; return false; };
    e.dispatch = function (type, ev) { ev = ev || {}; ev.target = ev.target || e; for (var x = e; x; x = x.parentNode) (x.handlers[type] || []).slice().forEach(function (f) { f.call(x, ev); }); (D.handlers[type] || []).forEach(function (f) { f(ev); }); };
    e.click = function () { if (e.disabled) return; e.dispatch('click'); };
    e.focus = function () { D.focused.push(e.id || e.tagName); };
    e.scrollIntoView = function (o) { D.scrolled.push([e.id || (e.attrs['class'] || e.tagName), o && o.block]); };
    e.getBoundingClientRect = function () { return { top: 0, height: e.attrs['data-h'] ? +e.attrs['data-h'] : 0 }; };
    e.offsetHeight = 0;
    D.all.push(e);
    return e;
  }
  function matchOne(e, sel) {
    var m = /^([a-zA-Z]*)((?:[#.][\w-]+)*)((?:\[[^\]]+\])*)$/.exec(sel); if (!m) return false;
    if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
    var parts = m[2].match(/[#.][\w-]+/g) || [];
    for (var i = 0; i < parts.length; i++) { var p = parts[i]; if (p[0] === '#' ? e.id !== p.slice(1) : !e.classList.contains(p.slice(1))) return false; }
    var at = m[3].match(/\[[^\]]+\]/g) || [];
    for (var j = 0; j < at.length; j++) {
      var a = /^\[([\w-]+)(?:(\^?=)"?([^"\]]*)"?)?\]$/.exec(at[j]); if (!a) return false;
      var v = e.getAttribute(a[1]); if (v == null) return false;
      if (a[2] === '=' && v !== a[3]) return false; if (a[2] === '^=' && v.indexOf(a[3]) !== 0) return false;
    }
    return true;
  }
  function parseInto(root, html) {
    var stack = [root], re = /<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)|(<)/g, mm;
    while ((mm = re.exec(html))) {
      var top = stack[stack.length - 1];
      if (mm[1]) { for (var k = stack.length - 1; k > 0; k--) if (stack[k].tagName === mm[1].toUpperCase()) { stack.length = k; break; } }
      else if (mm[2]) {
        var attrs = {}, ar = /([^\s=]+)(?:="([^"]*)")?/g, a; while ((a = ar.exec(mm[3] || ''))) attrs[a[1]] = a[2] === undefined ? '' : decode(a[2]);
        var el = El(mm[2].toLowerCase(), attrs); top.appendChild(el);
        var tg = mm[2].toLowerCase();
        if (tg === 'style' || tg === 'script') { var end = html.indexOf('</' + tg, re.lastIndex); el._text = html.slice(re.lastIndex, end < 0 ? html.length : end); re.lastIndex = end < 0 ? html.length : end; continue; }
        if (!VOID[tg]) stack.push(el);
        if (tg === 'textarea') el.value = '';
      } else if (mm[4] || mm[5]) { var t = El('#text', {}); t._text = decode(mm[4] || mm[5]); t.matches = function () { return false; }; top.appendChild(t); }
    }
  }
  D.El = El; D.handlers = {};
  D.doc = {
    getElementById: function (i) { for (var k = D.all.length - 1; k >= 0; k--) { var e = D.all[k]; if (e.id === i && attached(e)) return e; } return null; },
    createElement: function (t) { return El(t, {}); },
    querySelector: function (s) { return D.body.querySelector(s); }, querySelectorAll: function (s) { return D.body.querySelectorAll(s); },
    addEventListener: function (t, f) { (D.handlers[t] = D.handlers[t] || []).push(f); }, hidden: false };
  function attached(e) { for (var x = e; x; x = x.parentNode) if (x === D.body) return true; return false; }
  D.body = El('body', {}); D.doc.body = D.body;
  return D;
}

/* ------------------------------------------------------------------ the fake HQ and Worker */
function start(opts) {
  opts = opts || {};
  var D = mkDoc(), on = {}, vvOn = {}, posts = [], backs = 0;
  var topbar = D.El('div', { 'class': 'topbar', 'data-h': '57' }); D.body.appendChild(topbar);
  var nav = D.El('div', { id: 'hqNav' }); D.body.appendChild(nav);
  var main = D.El('div', { id: 'app' }); main.style.display = 'block'; D.body.appendChild(main);
  main.appendChild(D.El('div', { id: 'paneVenues' }));
  var VV = { offsetTop: 0, height: 800, addEventListener: function (t, f) { (vvOn[t] = vvOn[t] || []).push(f); } };
  var W = { document: D.doc, navigator: {}, innerHeight: 800, pageYOffset: 0, scrollTo: function () {}, visualViewport: VV,
    location: { hash: '#helpdesk', pathname: '/app/hq.html', search: '' },
    addEventListener: function (t, f) { (on[t] = on[t] || []).push(f); },
    history: { state: null,
      pushState: function (st, t, u) { W.history.state = st; W.location.hash = u; },
      replaceState: function (st, t, u) { W.history.state = st; W.location.hash = String(u).replace(/^[^#]*/, ''); },
      back: function () { backs++; W.history.state = null; W.location.hash = '#helpdesk'; (on.popstate || []).forEach(function (f) { f({}); }); } },
    fetch: function (url, o) {
      var path = String(url).replace(/^.*(\/admin\/)/, '$1'), b = JSON.parse((o && o.body) || '{}'); posts.push([path, b]);
      var j;
      if (path === '/admin/help/get') j = { ticket: opts.tickets[String(b.ticket_no || b.id || '').replace(/^T/, '')], notes: [] };
      else if (path === '/admin/help/list') j = { tickets: [] };
      else if (path === '/admin/help/count') j = { 'new': 0 };
      else if (path === '/admin/help/reply') j = (opts.reply || function () { return { ok: true, status: b.close ? 'closed' : 'waiting' }; })(b);
      else if (path === '/admin/help/block') j = { ok: true, blocked: b.scope === 'domain' ? '@x' : 'them' };
      else j = { ok: true };
      if (opts.hang && path === '/admin/help/reply') return new Promise(function () {});
      if (opts.acts && (path === '/admin/help/update' || path === '/admin/help/not-junk')) { var aa = opts.acts(b, path); if (aa === 'hang') return new Promise(function () {}); if (aa === 'throw') return Promise.reject(new Error('offline')); if (aa) j = aa; }
      return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve(j); } });
    } };
  (new Function('window', 'setTimeout', 'setInterval', SRC))(W, function () {}, function () {});
  return { D: D, W: W, on: on, vvOn: vvOn, VV: VV, posts: posts, backs: function () { return backs; }, $: function (i) { return D.doc.getElementById(i); } };
}
async function settle() { for (var q = 0; q < 20; q++) await null; }
function tk(no, kw) {
  var t = { id: 'T' + no, ticket_no: no, brand: 'venueplay', category: 'venue_support', channel: 'email', status: 'open', priority: 'normal',
    subject: 'Ticket ' + no, contact_name: 'Kim Lee', contact_email: 'kim@hotelcecil.example', venue_id: 'V1', message: 'Hello.' };
  for (var k in kw) t[k] = kw[k];
  return t;
}
var TICKETS = {
  '2001': tk(2001, {}),
  '2002': tk(2002, { status: 'waiting' }),
  '2003': tk(2003, { status: 'closed' }),
  '2004': tk(2004, { junk: 'auto_reply' }),
  '2005': tk(2005, { contact_email: '' }),
  '2006': tk(2006, { category: 'sales', subject: 'rob@tottenhamhotel.example may have sent a positive reply', contact_email: 'notifications@nt1.instantly.ai', venue_id: null }),
  '2007': tk(2007, { category: 'general', vendor_notice: 'Mobile Message (our SMS provider)', contact_email: 'reports@mobilemessage.example', venue_id: null }),
  '2008': tk(2008, { category: 'general', contact_email: 'dean@venueplay.com.au' }),
  '2009': tk(2009, { category: 'patron_support', contact_email: 'max@gmail.com' })
};
function barOf(H) { var b = H.$('hdBar'); return b ? b.querySelectorAll('button').map(function (x) { return [x.id || x.getAttribute('data-hdbar'), x.textContent]; }) : null; }
async function openNo(H, no) { H.W.location.hash = '#help-' + no; (H.on.hashchange || []).forEach(function (f) { f(); }); await settle(); }

(async function () {
  var B = (function () { var w = { document: { getElementById: function () { return null; }, addEventListener: function () {}, querySelector: function () { return null; } }, location: { hash: '' }, addEventListener: function () {} };
    (new Function('window', 'setTimeout', 'setInterval', SRC))(w, function () {}, function () {}); return w.VPHelpdeskBar || {}; })();

  print('THE BAR: WHAT IT HOLDS, IN WHAT ORDER, IN WHICH WORDS');
  check('the page hands its bar functions to this suite (VPHelpdeskBar.barActs, barHtml, barTop)', typeof B.barActs === 'function' && typeof B.barHtml === 'function' && typeof B.barTop === 'function');
  var acts = function (t, inst, dom) { return (B.barActs ? B.barActs(t, inst, dom) : []).map(function (x) { return x.join('='); }).join(' | '); };
  check('an open ticket with an email: Send and close, Close ticket without replying, Waiting on them, Block sender, in that order',
        acts(TICKETS['2001'], false, 'hotelcecil.example') === 'hdtReplyClose=Send and close | hdCloseT=Close ticket without replying | hdWaitT=Waiting on them | hdBlockT=Block sender', acts(TICKETS['2001'], false, 'hotelcecil.example'));
  check('a ticket waiting on them: no Waiting on them', acts(TICKETS['2002'], false, 'x.example') === 'hdtReplyClose=Send and close | hdCloseT=Close ticket without replying | hdBlockT=Block sender', acts(TICKETS['2002'], false, 'x.example'));
  check('a closed ticket: Reopen only (no Send and close, no Waiting on them), plus Block sender', acts(TICKETS['2003'], false, 'x.example') === 'hdReopen=Reopen | hdBlockT=Block sender', acts(TICKETS['2003'], false, 'x.example'));
  check('a junk ticket: Not junk, move to Needs reply in place of Close', acts(TICKETS['2004'], false, '') === 'hdtReplyClose=Send and close | hdNotJunk=Not junk, move to Needs reply | hdWaitT=Waiting on them', acts(TICKETS['2004'], false, ''));
  check('no email on the ticket: no Send and close', acts(TICKETS['2005'], false, '') === 'hdCloseT=Close ticket without replying | hdWaitT=Waiting on them', acts(TICKETS['2005'], false, ''));
  check('an FYI (Instantly alert or vendor notice, 1059 / 1070): no Send and close', acts(TICKETS['2006'], true, 'nt1.instantly.ai').indexOf('hdtReplyClose') === -1, acts(TICKETS['2006'], true, ''));
  check('barTop: under HQ\'s top bar (57 px) with no keyboard', B.barTop && B.barTop(57, 0) === 57, B.barTop && B.barTop(57, 0));
  check('barTop: a phone keyboard has scrolled what can be seen down 320 px: the bar sits at 320, still on screen', B.barTop && B.barTop(57, 320) === 320);
  check('barTop: a small keyboard scroll (20 px) leaves the bar under the top bar', B.barTop && B.barTop(57, 20) === 57);
  check('barTop: nothing known is 0, never NaN', B.barTop && B.barTop(undefined, NaN) === 0 && B.barTop(-5, -9) === 0);
  check('the bar\'s words are escaped like the rest of the page (barHtml)', B.barHtml && B.barHtml(TICKETS['2001'], false, 'a.example').indexOf('role="toolbar"') !== -1 && B.barHtml(TICKETS['2001'], false, 'a.example').indexOf('id="hdBack">Back to tickets</button>') !== -1);

  print('THE BAR IN A REAL OPEN TICKET (the page on a fake HQ)');
  var H = start({ tickets: TICKETS });
  var pane = H.$('paneHelpdesk');
  check('the help desk started on the fake HQ', !!pane && !!H.$('hdSecs'), !!pane);
  check('it listens for window resize and the visual viewport\'s resize and scroll (a phone keyboard)', (H.on.resize || []).length >= 1 && (H.vvOn.resize || []).length === 1 && (H.vvOn.scroll || []).length === 1, [Object.keys(H.on), Object.keys(H.vvOn)]);
  await openNo(H, 2001);
  var bar = H.$('hdBar'), box = H.$('hdTicket');
  check('an open ticket has ONE #hdBar, and it is the first thing in the ticket', !!bar && box.children[0] === bar, box && box.children.map(function (c) { return c.id || c.className; }).slice(0, 3));
  check('the bar is not inside a .panel (overflow:hidden there would stop it sticking)', !!bar && !bar.closest('.panel') && bar.parentNode === box);
  check('it is a toolbar with a name a screen reader says', !!bar && bar.getAttribute('role') === 'toolbar' && bar.getAttribute('aria-label') === 'Ticket actions');
  var row = barOf(H) || [];
  check('Back to tickets first, then Send and close, Close ticket without replying, Waiting on them, Block sender',
        row.map(function (x) { return x.join('='); }).join(' | ') === 'hdBack=Back to tickets | hdtReplyClose=Send and close | hdCloseT=Close ticket without replying | hdWaitT=Waiting on them | hdBlockT=Block sender', row);
  check('only one Back to tickets on the page, and it is in the bar (the old top row is gone)', H.D.all.filter(function (e) { return e.id === 'hdBack' && box.contains(e); }).length === 1 && H.$('hdBack').parentNode === bar);
  var same = bar ? bar.querySelectorAll('[data-hdbar]').map(function (b) { var src = H.$(b.getAttribute('data-hdbar')); return [b.getAttribute('data-hdbar'), !!src && !bar.contains(src), src && src.textContent === b.textContent]; }) : [];
  check('every bar action points at a button already on the page, outside the bar, with EXACTLY the same words (no new words)', same.length === 4 && same.every(function (x) { return x[1] && x[2]; }), same);
  var quick = (box.querySelector('.hdquick') || { querySelectorAll: function () { return []; } }).querySelectorAll('button').map(function (b) { return b.id; });
  check('every button in the bottom row (.hdquick) still there, and each has its twin in the bar', quick.join() === 'hdCloseT,hdWaitT,hdBlockT' && quick.every(function (id) { return !!bar.querySelector('[data-hdbar="' + id + '"]'); }), quick);
  check('Send and close and Send still under the reply box', !!H.$('hdtReplyClose') && !!H.$('hdtReplyGo') && H.$('hdtReplyClose').parentNode.classList.contains('hdacts'));
  check('Send and close is the bar\'s one pink button', bar && bar.querySelectorAll('.go').map(function (b) { return b.getAttribute('data-hdbar'); }).join() === 'hdtReplyClose');
  check('barPlace put the bar under HQ\'s top bar: --hdbar-top 57px on the pane', pane.style.props['--hdbar-top'] === '57px', pane.style.props);
  H.VV.offsetTop = 333; (H.vvOn.resize || []).forEach(function (f) { f(); });
  check('a phone keyboard opens (visual viewport scrolled 333 px): --hdbar-top follows to 333px, so the bar stays in sight', pane.style.props['--hdbar-top'] === '333px', pane.style.props);
  H.VV.offsetTop = 0; (H.vvOn.scroll || []).forEach(function (f) { f(); });
  check('the keyboard closes: back to 57px', pane.style.props['--hdbar-top'] === '57px', pane.style.props);

  print('EACH BAR BUTTON RUNS THE PAGE\'S OWN GUARD');
  function barTap(H2, id) { var b = H2.$('hdBar').querySelector('[data-hdbar="' + id + '"]'); if (!b) return false; b.click(); return true; }
  var p0 = H.posts.length;
  barTap(H, 'hdBlockT'); await settle();
  check('Block sender in the bar opens the SAME confirm (nothing asked of the Worker yet)', !H.$('hdBlockBox').classList.contains('hidden') && H.posts.slice(p0).filter(function (p) { return p[0] === '/admin/help/block'; }).length === 0, H.posts.slice(p0).map(function (p) { return p[0]; }));
  check('...and scrolls that confirm into view', H.D.scrolled.some(function (s) { return s[0] === 'hdBlockBox'; }), H.D.scrolled);
  check('the confirm is unchanged: its words, Block <address>, Block everything from @domain, Cancel', /Block this sender and close the ticket\? Their future emails go to spam with no ticket and no reply\./.test(H.$('hdBlockBox').textContent) &&
        H.$('hdBlockEmail').textContent === 'Block kim@hotelcecil.example' && H.$('hdBlockDom').textContent === 'Block everything from @hotelcecil.example' && H.$('hdBlockNo').textContent === 'Cancel', H.$('hdBlockBox').textContent);
  H.$('hdBlockNo').click(); await settle();
  check('Cancel closes it, still nothing blocked', H.$('hdBlockBox').classList.contains('hidden') && H.posts.filter(function (p) { return p[0] === '/admin/help/block'; }).length === 0);

  /* Send and close from the bar */
  p0 = H.posts.length; H.D.focused.length = 0; H.D.scrolled.length = 0;
  barTap(H, 'hdtReplyClose'); await settle();
  check('Send and close in the bar with nothing typed sends nothing, puts the cursor in the reply box and shows it', H.posts.slice(p0).filter(function (p) { return p[0] === '/admin/help/reply'; }).length === 0 && H.D.focused.indexOf('hdtReply') !== -1 && H.D.scrolled.some(function (s) { return s[0] === 'hdtReply'; }), [H.posts.slice(p0), H.D.focused, H.D.scrolled]);
  H.$('hdtReply').value = 'Hi Kim, all fixed.';
  H.$('hdMode').querySelector('[data-mode="note"]').click(); await settle();
  p0 = H.posts.length;
  barTap(H, 'hdtReplyClose'); await settle();
  check('on the Internal note tab, the bar\'s Send and close sends nothing and switches back to Reply to them', H.posts.slice(p0).length === 0 && !H.$('hdReplyBox').classList.contains('hidden') && H.$('hdNoteBox').classList.contains('hidden'), H.posts.slice(p0));
  H.$('hdtReply').value = 'Hi {first_name}, all fixed.';
  barTap(H, 'hdtReplyClose'); await settle();
  check('a left-in fill-in: refused on the page, nothing sent, the same words as the bottom button', H.posts.slice(p0).length === 0 && H.$('hdtMsg').textContent === 'Fill in {first_name} before sending.', H.$('hdtMsg').textContent);

  /* the hold */
  var H2 = start({ tickets: TICKETS, reply: function (b) { return b.send_anyway ? { ok: true, status: 'closed' } : { already_replied: true, address: 'kim@hotelcecil.example', last_at: new Date(Date.now() - 3 * 3600000).toISOString(), error: 'held' }; } });
  await openNo(H2, 2001);
  H2.$('hdtReply').value = 'Hi Kim, one more thing.';
  var q0 = H2.posts.length; barTap(H2, 'hdtReplyClose'); await settle();
  var sent = H2.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/reply'; });
  check('Send and close in the bar with words typed asks the Worker ONCE, with close and WITHOUT send_anyway', sent.length === 1 && sent[0][1].close === true && !sent[0][1].send_anyway && sent[0][1].body === 'Hi Kim, one more thing.', sent);
  var hold = H2.$('hdAgain'), rbox = H2.$('hdReplyBox');
  check('the one-reply-a-day hold: its banner is the FIRST thing in the reply box, not in the bar', !!hold && rbox.children[0] === hold && !H2.$('hdBar').contains(hold));
  var go = H2.$('hdAgainGo');
  check('Send anyway is unchanged: full width, 48 px tall, deep pink, its own words', !!go && go.textContent === 'Send anyway' && /display:block;width:100%;min-height:48px/.test(go.getAttribute('style')) && /background:var\(--pink-deep\)/.test(go.getAttribute('style')), go && go.getAttribute('style'));
  check('the banner scrolled itself into view, to the middle', H2.D.scrolled.some(function (s) { return s[0] === 'hdAgain' && s[1] === 'center'; }), H2.D.scrolled);
  check('there is no Send anyway in the bar', !!H2.$('hdBar') && !/anyway/i.test(H2.$('hdBar').textContent));
  q0 = H2.posts.length; barTap(H2, 'hdtReplyClose'); await settle();
  sent = H2.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/reply'; });
  check('tapping the bar\'s Send and close again while held is held again (never send_anyway from the bar)', sent.length === 1 && !sent[0][1].send_anyway && !!H2.$('hdAgain'), sent);
  q0 = H2.posts.length; H2.$('hdAgainGo').click(); await settle();
  sent = H2.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/reply'; });
  check('only the banner\'s Send anyway sends it anyway', sent.length === 1 && sent[0][1].send_anyway === true && sent[0][1].close === true, sent);

  /* in flight */
  var H3 = start({ tickets: TICKETS, hang: true });
  await openNo(H3, 2001);
  H3.$('hdtReply').value = 'Hi Kim.';
  barTap(H3, 'hdtReplyClose'); await settle();
  var inflight = H3.posts.filter(function (p) { return p[0] === '/admin/help/reply'; }).length;
  barTap(H3, 'hdtReplyClose'); await settle();
  check('while a send is in flight (the button below says Sending...), a second bar tap sends nothing more', inflight === 1 && H3.posts.filter(function (p) { return p[0] === '/admin/help/reply'; }).length === 1 && H3.$('hdtReplyClose').textContent === 'Sending...', [inflight, H3.$('hdtReplyClose').textContent]);
  check('...and the Send buttons were brought into view for the answer', H3.D.scrolled.some(function (s) { return s[0] === 'hdtReplyClose'; }), H3.D.scrolled);

  /* the phone line on a player's ticket */
  var H4 = start({ tickets: TICKETS });
  await openNo(H4, 2009);
  H4.$('hdtReply').value = 'Call us on 07 5228 3667.';
  q0 = H4.posts.length; barTap(H4, 'hdtReplyClose'); await settle();
  check('a player\'s ticket: the phone line is refused from the bar too, nothing sent', H4.posts.slice(q0).length === 0 && H4.$('hdtMsg').textContent === 'The support line is for venues only. Take the phone number out of this reply before sending.', H4.$('hdtMsg').textContent);
  check('a free-mail sender (gmail): Block sender in the bar, and the confirm has no "Block everything from"', !!H4.$('hdBar').querySelector('[data-hdbar="hdBlockT"]') && !H4.$('hdBlockDom'));

  /* Close and Waiting */
  var H5 = start({ tickets: TICKETS });
  H5.W.history.pushState({ hd: 2001 }, '', '#help-2001');
  await openNo(H5, 2001);
  q0 = H5.posts.length; var bk = H5.backs(); barTap(H5, 'hdCloseT'); await settle();
  var up = H5.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/update'; });
  check('Close ticket without replying in the bar: ONE update to closed, then back to the list with the page\'s own words', up.length === 1 && up[0][1].status === 'closed' && up[0][1].id === 'T2001' &&
        !H5.$('hdListWrap').classList.contains('hidden') && H5.$('hdDone').textContent === 'Ticket 2001 closed.' && H5.backs() === bk + 1, [up, H5.$('hdDone').textContent]);
  await openNo(H5, 2001);
  q0 = H5.posts.length; barTap(H5, 'hdWaitT'); await settle();
  up = H5.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/update'; });
  check('Waiting on them in the bar: ONE update to waiting, and "is waiting on them"', up.length === 1 && up[0][1].status === 'waiting' && H5.$('hdDone').textContent === 'Ticket 2001 is waiting on them.', [up, H5.$('hdDone').textContent]);
  await openNo(H5, 2003);
  q0 = H5.posts.length; barTap(H5, 'hdReopen'); await settle();
  up = H5.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/update'; });
  check('a closed ticket: Reopen in the bar sets it open, once', barOf(H5) && up.length === 1 && up[0][1].status === 'open', up);
  await openNo(H5, 2004);
  q0 = H5.posts.length; barTap(H5, 'hdNotJunk'); await settle();
  check('a junk ticket: Not junk in the bar asks /admin/help/not-junk once', H5.posts.slice(q0).filter(function (p) { return p[0] === '/admin/help/not-junk'; }).length === 1);

  print('ONE TAP, ONE ANSWER: CLOSE / WAITING / REOPEN / NOT JUNK (review-hq-ticket-bar-4dec S1)');
  function nUp(Hx, from, path) { return Hx.posts.slice(from).filter(function (p) { return p[0] === (path || '/admin/help/update'); }).length; }
  var H7 = start({ tickets: TICKETS });
  H7.W.history.pushState({ hd: 2001 }, '', '#help-2001');
  await openNo(H7, 2001);
  q0 = H7.posts.length; var bk7 = H7.backs();
  H7.$('hdCloseT').click(); H7.$('hdCloseT').click(); await settle();
  check('a double tap on Close ticket without replying (both taps before the answer): ONE update, ONE Back (never out of HQ\'s help desk)', nUp(H7, q0) === 1 && H7.backs() === bk7 + 1 && H7.$('hdDone').textContent === 'Ticket 2001 closed.', [nUp(H7, q0), H7.backs() - bk7]);
  H7.W.history.pushState({ hd: 2001 }, '', '#help-2001'); await openNo(H7, 2001);
  q0 = H7.posts.length; bk7 = H7.backs();
  barTap(H7, 'hdCloseT'); H7.$('hdCloseT').click(); barTap(H7, 'hdCloseT'); await settle();
  check('the bar and the bottom Close together, three taps: ONE update, ONE Back', nUp(H7, q0) === 1 && H7.backs() === bk7 + 1, [nUp(H7, q0), H7.backs() - bk7]);
  H7.W.history.pushState({ hd: 2001 }, '', '#help-2001'); await openNo(H7, 2001);
  q0 = H7.posts.length; bk7 = H7.backs();
  barTap(H7, 'hdWaitT'); barTap(H7, 'hdWaitT'); await settle();
  check('a double tap on Waiting on them in the bar: ONE update to waiting, ONE Back', nUp(H7, q0) === 1 && H7.backs() === bk7 + 1 && H7.$('hdDone').textContent === 'Ticket 2001 is waiting on them.', [nUp(H7, q0), H7.backs() - bk7]);
  await openNo(H7, 2003);
  q0 = H7.posts.length; barTap(H7, 'hdReopen'); H7.$('hdReopen').click(); await settle();
  check('a double tap on Reopen: ONE update to open', nUp(H7, q0) === 1, nUp(H7, q0));
  await openNo(H7, 2004);
  q0 = H7.posts.length; barTap(H7, 'hdNotJunk'); H7.$('hdNotJunk').click(); await settle();
  check('a double tap on Not junk, move to Needs reply: ONE /admin/help/not-junk', nUp(H7, q0, '/admin/help/not-junk') === 1, nUp(H7, q0, '/admin/help/not-junk'));

  var H8 = start({ tickets: TICKETS, acts: function () { return 'hang'; } });
  H8.W.history.pushState({ hd: 2001 }, '', '#help-2001');
  await openNo(H8, 2001);
  q0 = H8.posts.length; var bk8 = H8.backs();
  barTap(H8, 'hdCloseT'); await settle();
  check('while Close waits for the Worker, the bottom Close is disabled (so its bar twin does nothing: the bar skips a disabled button)', H8.$('hdCloseT').disabled === true && nUp(H8, q0) === 1, H8.$('hdCloseT').disabled);
  barTap(H8, 'hdCloseT'); H8.$('hdCloseT').click(); barTap(H8, 'hdWaitT'); H8.$('hdWaitT').click(); await settle();
  check('...and a second Close, or Waiting on them, asks nothing more and goes nowhere', nUp(H8, q0) === 1 && H8.backs() === bk8 && H8.$('hdListWrap').classList.contains('hidden'), [nUp(H8, q0), H8.backs() - bk8]);
  check('...Waiting on them is not disabled by it (only the tapped button greys out)', H8.$('hdWaitT').disabled === false);

  var errs = 0, H9 = start({ tickets: TICKETS, acts: function () { errs++; return errs === 1 ? { error: 'That did not go through (503). Try again.' } : null; } });
  H9.W.history.pushState({ hd: 2001 }, '', '#help-2001');
  await openNo(H9, 2001);
  q0 = H9.posts.length; var bk9 = H9.backs();
  barTap(H9, 'hdCloseT'); await settle();
  check('a Worker error on Close: the error is shown, nothing goes Back, and Close is usable again', nUp(H9, q0) === 1 && H9.$('hdtMsg').textContent === 'That did not go through (503). Try again.' && H9.$('hdCloseT').disabled === false && H9.backs() === bk9, [H9.$('hdtMsg').textContent, H9.$('hdCloseT').disabled]);
  barTap(H9, 'hdCloseT'); await settle();
  check('...a second tap after the error asks again and closes it (one more update, one Back)', nUp(H9, q0) === 2 && H9.backs() === bk9 + 1 && H9.$('hdDone').textContent === 'Ticket 2001 closed.', [nUp(H9, q0), H9.backs() - bk9]);

  var H10 = start({ tickets: TICKETS, acts: function () { return 'throw'; } });
  await openNo(H10, 2004);
  q0 = H10.posts.length; H10.$('hdNotJunk').click(); await settle();
  check('no answer at all (the request failed): the page\'s own words, and Not junk is freed so a tap asks again', H10.$('hdtMsg').textContent === 'Could not reach the server. Try again in a minute.' && H10.$('hdNotJunk').disabled === false && (H10.$('hdNotJunk').click(), true), H10.$('hdtMsg').textContent);
  await settle();
  check('...(two asks in all, one per tap)', nUp(H10, q0, '/admin/help/not-junk') === 2, nUp(H10, q0, '/admin/help/not-junk'));

  print('THE FYI GUARD (1059 / 1070) AND OTHER TICKETS');
  await openNo(H5, 2006);
  check('an Instantly alert: the bar has no Send and close; the bottom Send and close and Send stay disabled', !H5.$('hdBar').querySelector('[data-hdbar="hdtReplyClose"]') && H5.$('hdtReplyClose').disabled && H5.$('hdtReplyGo').disabled && !!H5.$('hdFyi'), barOf(H5));
  await openNo(H5, 2007);
  check('a vendor notice: the bar has no Send and close either', !H5.$('hdBar').querySelector('[data-hdbar="hdtReplyClose"]') && H5.$('hdtReplyClose').disabled && /Vendor notice from Mobile Message/.test(H5.$('hdFyi').textContent), barOf(H5));
  await openNo(H5, 2005);
  check('no email: no Send and close in the bar, Close and Waiting still there', (barOf(H5) || []).map(function (x) { return x[0]; }).join() === 'hdBack,hdCloseT,hdWaitT', barOf(H5));
  await openNo(H5, 2008);
  check('our own address: no Block sender in the bar (none at the bottom either)', !H5.$('hdBar').querySelector('[data-hdbar="hdBlockT"]') && !H5.$('hdBlockT'), barOf(H5));
  check('our own address: Mark as junk in the bar and at the bottom, same words (INBOX 1362b)', !!H5.$('hdBar').querySelector('[data-hdbar="hdJunkT"]') && !!H5.$('hdJunkT') && H5.$('hdJunkT').textContent === 'Mark as junk' && H5.$('hdBar').querySelector('[data-hdbar="hdJunkT"]').textContent === 'Mark as junk', barOf(H5));
  q0 = H5.posts.length; barTap(H5, 'hdJunkT'); await settle();
  check('...the bar\'s Mark as junk opens the confirm only (nothing asked of the Worker yet)', !H5.$('hdJunkBox').classList.contains('hidden') && nUp(H5, q0, '/admin/help/mark-junk') === 0 && /Nothing is sent to them/.test(H5.$('hdJunkBox').textContent), H5.$('hdJunkBox').textContent);
  H5.$('hdJunkGo').click(); H5.$('hdJunkGo').click(); await settle();
  check('...the confirm asks /admin/help/mark-junk ONCE (a double tap), never /admin/help/block, and says so', nUp(H5, q0, '/admin/help/mark-junk') === 1 && nUp(H5, q0, '/admin/help/block') === 0 && H5.$('hdDone').textContent === 'Ticket 2008 marked as junk.', [nUp(H5, q0, '/admin/help/mark-junk'), H5.$('hdDone').textContent]);
  await openNo(H5, 2002);
  check('a waiting ticket: no Waiting on them in the bar or at the bottom', !H5.$('hdBar').querySelector('[data-hdbar="hdWaitT"]') && !H5.$('hdWaitT'));

  print('BACK TO TICKETS AND THE TICKETS TAB (1064(2)) STILL GO TO THE LIST');
  var H6 = start({ tickets: TICKETS });
  var rows = H6.$('hdRows'), secs = H6.$('hdSecs');
  function fromList() { rows.innerHTML = '<div class="hdrow" data-id="T2001" role="button"><span class="no">#2001</span></div>'; rows.querySelector('[data-id]').click(); }
  fromList(); await settle();
  check('opened from the list: the list is hidden, #help-2001 in the address', H6.$('hdListWrap').classList.contains('hidden') && H6.W.location.hash === '#help-2001' && !!H6.$('hdBar'));
  var bk6 = H6.backs();
  secs.querySelector('[data-sec="tickets"]').click(); await settle();
  check('the Tickets tab goes back to the list by one history Back, the ticket and its bar cleared', !H6.$('hdListWrap').classList.contains('hidden') && H6.$('hdTicket').classList.contains('hidden') && !H6.$('hdBar') && H6.backs() === bk6 + 1 && H6.W.location.hash === '#helpdesk');
  fromList(); await settle();
  bk6 = H6.backs(); H6.$('hdBack').click(); await settle();
  check('Back to tickets in the bar does the same', !H6.$('hdListWrap').classList.contains('hidden') && !H6.$('hdBar') && H6.backs() === bk6 + 1);

  print('THE CSS: STICKY, ABOVE NOTHING IT SHOULD NOT COVER, PHONE AND SAFE AREAS');
  var css = (/'<style>' \+([\s\S]*?)'<\/style>'/.exec(SRC) || ['', ''])[1].replace(/'\s*\+\s*'/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  var rule = function (sel) { var i = css.indexOf(sel + '{'); if (i < 0) return ''; return css.slice(i + sel.length + 1, css.indexOf('}', i)); };
  var hb = rule('.hdbar');
  check('.hdbar is position:sticky (with the -webkit- form for older iPhones)', /position:-webkit-sticky;position:sticky/.test(hb), hb);
  check('its top is max(--hdbar-top, the safe-area top): under HQ\'s top bar, the keyboard, and a notch', /top:max\(var\(--hdbar-top,0px\),env\(safe-area-inset-top,0px\)\)/.test(hb), hb);
  var zt = +(/\.topbar\{[^}]*z-index:(\d+)/.exec(HQ) || [0, 0])[1], zb = +(/z-index:(\d+)/.exec(hb) || [0, 99])[1];
  check('its z-index is under HQ\'s top bar\'s (it slides under, never over it) and above the ticket', zt === 20 && zb > 0 && zb < zt, [zb, zt]);
  check('hq.html\'s top bar is still sticky at top:0 (what --hdbar-top measures)', /\.topbar\{[^}]*position:sticky;top:0/.test(HQ));
  check('opaque HQ ink with the --line-2 rule under it, so the thread never shows through', /background:var\(--ink\)/.test(hb) && /border-bottom:1px solid var\(--line-2\)/.test(hb) && /box-shadow:-22px 0 0 var\(--ink\),22px 0 0 var\(--ink\)/.test(hb), hb);
  check('left and right safe areas (a landscape notch past the 22 px gutter) pad the bar inward', /padding-left:max\(0px,calc\(env\(safe-area-inset-left,0px\) - 22px\)\)/.test(hb) && /padding-right:max\(0px,calc\(env\(safe-area-inset-right,0px\) - 22px\)\)/.test(hb), hb);
  var ph = (/@media \(max-width:700px\)\{\.hdbar\{([^}]*)\}\.hdbar \.mini\{([^}]*)\}/.exec(css) || []);
  check('at phone width (390 px) the bar is a 3-column grid, so 5 buttons are 2 rows and none runs off the side', /display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(ph[1] || ''), ph[1]);
  check('...each button 44 px or taller, its words wrapping inside it, never clipped', /min-height:44px/.test(ph[2] || '') && /white-space:normal/.test(ph[2] || '') && /overflow-wrap:anywhere/.test(ph[2] || ''), ph[2]);
  var sm = (/([^}]*)\{scroll-margin-top:calc\(var\(--hdbar-top,0px\) \+ var\(--hdbar-h,0px\) \+ 12px\)\}/.exec(css) || ['', ''])[1];
  check('scroll-margin keeps what is scrolled to below the bar: the reply box, its textarea, the Send row, the hold banner, the confirms, the message',
        ['#hdTicket .hdcomp', '#hdTicket textarea', '#hdTicket .hdacts', '#hdAgain', '#hdConfirm', '#hdBlockBox', '#hdtMsg'].every(function (s) { return sm.split(',').map(function (x) { return x.trim(); }).indexOf(s) !== -1; }), sm);
  check('barPlace sets --hdbar-h from the bar\'s own height (for that scroll-margin)', /setProperty\("--hdbar-h", bar\.offsetHeight \+ "px"\)/.test(SRC));
  var block = SRC.slice(SRC.indexOf('THE TICKET\'S ACTIONS AT THE TOP'), SRC.indexOf('THE VENUE\'S TV, BESIDE A TICKET'));
  check('no long dashes in the new code', block.length > 500 && !/[\u2014\u2013]/.test(block));

  print(fails ? (ran - fails) + ' of ' + ran + ' checks passed' : 'ALL ' + ran + ' CHECKS PASSED');
})().catch(function (e) { print('  FAIL the suite threw: ' + (e && e.stack || e)); print((ran - fails) + ' of ' + (ran + 1) + ' checks passed'); });
