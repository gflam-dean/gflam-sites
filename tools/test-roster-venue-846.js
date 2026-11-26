/* AUTH MEDIUMS, INBOX 846 (26 Nov 2026), from reports/worker-auth-sweep-26nov.md.

   1. A members draw's roster_id has to be a roster of THE DRAW'S OWN VENUE. handleMembersSettings took any roster UUID, so a
      manager at venue A could point A's draw at venue B's members list and draw (and edit, import, remove) on it.
      Runs the REAL handleMembersSettings out of venueplay-game.js on the rig, against a fake database that honours the filters.
   2. POST /checkout is public and had no limit. Runs the REAL handleCheckout with its limiter and body reader scripted.

   Run from the repo root:  jsc tools/test-roster-venue-846.js */
load('tools/rig-game-worker.js');
var finished = false;
var DRAW = '55555555-5555-4555-8555-555555555555', MINE = '66666666-6666-4666-8666-666666666666', THEIRS = '77777777-7777-4777-8777-777777777777';
var OTHERV = '99999999-9999-4999-8999-999999999999', GONE = '88888888-8888-4888-8888-888888888888';
function req() { return { url: 'https://w/x', headers: { get: function () { return ''; } } }; }
async function call(fn, body) {
  BODY = body || {};
  try { return await fn(req(), ENV, json); } catch (e) { return { status: (e && e.status) || 500, body: { error: String(e && e.message) } }; }
}
function world() {
  DB = { vp_venues: [{ id: VENUE, name: 'Mine', slug: 'mine', status: 'active', au_state: 'NSW' },
                     { id: OTHERV, name: 'Theirs', slug: 'theirs', status: 'suspended', au_state: 'NSW' }],
         vp_venue_groups: [], vp_venue_settings: [],
         vp_member_draws: [{ id: DRAW, venue_id: VENUE, roster_id: MINE, name: 'Draw', current_jackpot_cents: 0, starting_amount_cents: 0, increment_cents: 0 }],
         vp_member_rosters: [{ id: MINE, venue_id: VENUE }, { id: THEIRS, venue_id: OTHERV }, { id: GONE, venue_id: VENUE }],
         vp_members: [], vp_gaming_declarations: [], vp_sessions: [], vp_games: [] };
}
function src(file, name) {
  var s = readFile(file), m = new RegExp('\\nasync function ' + name + '\\(').exec(s);
  if (!m) throw new Error('cannot find ' + name);
  var i = s.indexOf('{', m.index), d = 0;
  for (var j = i; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (!d) return s.slice(m.index + 1, j + 1); } }
}
(async function () {
  print('the roster has to be the draw\'s own venue\'s');
  world();
  var r = await call(handleMembersSettings, { draw_id: DRAW, roster_id: THEIRS });
  show("another venue's roster (that venue is suspended): refused 400", r.status === 400 && /not this venue/.test(r.body.error), JSON.stringify(r));
  show('and the draw still points at its own roster', DB.vp_member_draws[0].roster_id === MINE, DB.vp_member_draws[0].roster_id);
  r = await call(handleMembersSettings, { draw_id: DRAW, roster_id: '00000000-0000-4000-8000-000000000000' });
  show('a roster id that does not exist: the same 400', r.status === 400 && /not this venue/.test(r.body.error));
  r = await call(handleMembersSettings, { draw_id: DRAW, roster_id: GONE });
  show("the venue's own other roster: accepted and saved", r.status === 200 && DB.vp_member_draws[0].roster_id === GONE, JSON.stringify(r).slice(0, 200));
  r = await call(handleMembersSettings, { draw_id: DRAW, name: 'Renamed' });
  show('a save that sends no roster is untouched by the check', r.status === 200 && DB.vp_member_draws[0].name === 'Renamed');
  r = await call(handleMembersSettings, { draw_id: DRAW, roster_id: 'not-a-uuid' });
  show('a roster id that is not a uuid is still refused as before', r.status === 400 || r.status === 500 ? r.status === 400 : false, JSON.stringify(r));

  print('POST /checkout is limited per network');
  var body = src('venueplay-backend/worker/venueplay-api-FULL.js', 'handleCheckout');
  var calls = [], deny = {};
  function lim(env, prefix, ip, limit, win) { calls.push(prefix + ':' + ip + ':' + limit + ':' + win); return Promise.resolve(!deny[prefix]); }
  function bodyRead() { return Promise.resolve({ ok: false, res: { status: 400, body: 'PAST THE LIMIT' } }); }
  var checkout = new Function('helpIpLimit', 'vpaBody', 'return ' + body)(lim, bodyRead);
  function creq(ip) { return { headers: { get: function (k) { return k === 'cf-connecting-ip' ? ip : null; } } }; }
  var c = await checkout(creq('203.0.113.9'), {}, json);
  show('under the limits it carries on to the body', c.body === 'PAST THE LIMIT' && calls.length === 2, JSON.stringify(calls));
  deny['checkout-min'] = true; calls = [];
  c = await checkout(creq('203.0.113.9'), {}, json);
  show('over the per-minute limit: 429 in plain words, nothing else read', c.status === 429 && c.body.error === 'Too many tries. Wait a minute and try again.', JSON.stringify(c));
  deny = { 'checkout-hr': true };
  c = await checkout(creq('203.0.113.9'), {}, json);
  show('over the hourly limit: 429, and it does not say a minute', c.status === 429 && !/minute/.test(c.body.error), JSON.stringify(c));
  show('and it names the email address, no phone number (the support line is never on a public page)', c.body.error === 'Too many tries. Please try again in an hour, or email hello@venueplay.com.au.' && !/\d{4}/.test(c.body.error), JSON.stringify(c));
  deny = {}; calls = [];
  c = await checkout(creq(''), {}, json);
  show('no readable address at all: still limited, under ONE shared key', c.body === 'PAST THE LIMIT' && calls.length === 2 && /^checkout-min:unknown:6:60$/.test(calls[0]) && /^checkout-hr:unknown:40:3600$/.test(calls[1]), JSON.stringify(calls));
  deny = { 'checkout-min': true }; calls = [];
  c = await checkout({}, {}, json);
  show('a request with no headers object at all is limited the same way, not let through', c.status === 429 && calls.length === 1 && /^checkout-min:unknown:/.test(calls[0]), JSON.stringify(c) + JSON.stringify(calls));
  c = await checkout({ headers: {} }, {}, json);
  show('and so is one whose headers have no get()', c.status === 429);
  finished = true;
})().catch(function (e) { print('  FAIL the test itself threw: ' + e + '\n' + e.stack); bad++; });
drainMicrotasks();
if (!finished) { print('  FAIL the test did not run to the end'); bad++; }
if (bad) throw new Error('auth mediums 846: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
