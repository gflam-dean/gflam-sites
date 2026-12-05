/* DATE OF BIRTH AS AN OPTIONAL PLAYER FIELD A VENUE SWITCHES ON (Jobs 529, Sunday 29 Nov 2026; migration 229).

   RUNS the real venueplay-game.js on tools/rig-game-worker.js through the handlers a real night uses (/session, /join/info,
   /join/known, /join), and the shipped venueplay/app/vp-details.js. The venue switches "Date of birth" on in its join
   settings exactly like the postcode. Player data is tier one, so most of this file is about what must NOT happen:
     1. OFF for every venue until its owner switches it on: /join/info asks no date, and a crafted /join that sends one
        anyway keeps none (the gate is on what the venue agreed, not on what the screen drew)
     2. ON: kept on the player row as YYYY-MM-DD; a real calendar date from 1900-01-01 to today minus 13 years; anything else is
        dropped (impossible dates, other formats, the future, a child's date), never free text; left blank it is fine
     3. a known phone: NEVER on the known row; asked at each venue that has it on, every game, kept on that venue's player row
        only, never filled into another venue
     4. never a value we hold in the answer to the phone
     5. before migration 229 (the column missing) the venue's other switches keep working and a join works as today
     6. the 90-day retention sweep blanks the column, is not stopped by its absence before 229, and LOOKS before it says done
     7. nothing new SEES it in a browser: no HQ page, no console page, the opt-in view stays Worker-only
     8. the phone box: the phone's own date picker, only when asked, bounds from 1900 to today minus 13, no age check
     9. the venue's Settings page, the setup wizard chip and the migration
    10. NO AGE GATE: the date is information only; the word of it never decides whether a player may join

   Run from the repo root:  jsc tools/test-dob.js */
load('tools/rig-game-worker.js');

sha256Hex = async function (s) {
  var out = '', h1 = 2166136261 >>> 0, h2 = 5381 >>> 0;
  for (var r = 0; r < 8; r++) {
    for (var i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i) + r; h1 = Math.imul(h1, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + s.charCodeAt(i) + r) >>> 0; }
    out += ('00000000' + ((h1 ^ h2) >>> 0).toString(16)).slice(-8);
  }
  return out;
};
var OTHER = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
var rigFetch = fetch, NO229 = false;
fetch = async function (url, opts) {
  var u = String(url);
  /* before migration 229: PostgREST refuses any read that names a column that does not exist */
  if (NO229 && /\/rest\/v1\/(vp_venue_settings|vp_known_players)\?/.test(u) && /select=[^&]*(collect_date_of_birth|,date_of_birth)/.test(u)) return resp(400, { code: '42703', message: 'column does not exist' });
  if (/\/rest\/v1\/vp_players$/.test(u) && opts && opts.method === 'POST') {
    var pb = JSON.parse(opts.body); (Array.isArray(pb) ? pb : [pb]).forEach(function (r) { if (r.kicked === undefined) r.kicked = false; });
    opts = Object.assign({}, opts, { body: JSON.stringify(pb) });
  }
  return rigFetch(url, opts);
};
requireStaff = async function (env, uid, venueId) { return { id: '5a5a5a5a-0000-4000-8000-000000000001', role: 'owner', venue_id: venueId, auth_user_id: uid }; };
function world(cfg, cfgOther) {
  DB = {}; LOG.length = 0; NO229 = false; delete ENV.CONSENT_BLOCK;
  DB.vp_venues = [
    { id: VENUE, name: 'The Royal', slug: 'royal', status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f1', timezone: 'Australia/Brisbane' },
    { id: OTHER, name: 'The Other Pub', slug: 'other', status: 'active', au_state: 'QLD', entity_type: 'for_profit', terms_required: false, max_players: 50, founding_id: 'f2', timezone: 'Australia/Brisbane' }];
  DB.venueplay_founding = [
    { id: 'f1', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm@royalhotel.com.au' },
    { id: 'f2', status: 'active', stripe_customer_id: 'cus_2', stripe_subscription_id: 'sub_2', first_signin_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', contact_email: 'gm@otherhotel.com.au' }];
  DB.vp_sessions = []; DB.vp_players = []; DB.vp_games = []; DB.vp_known_players = []; DB.vp_player_consents = []; DB.vp_captures = [];
  DB.vp_venue_settings = [Object.assign({ venue_id: VENUE }, cfg || { collect_first_name: true }), Object.assign({ venue_id: OTHER }, cfgOther || { collect_first_name: true })];
  DB.vp_venue_staff = [{ id: '5a5a5a5a-0000-4000-8000-000000000001', venue_id: VENUE, role: 'owner', auth_user_id: 'u-owner', hosted_by: { trivia: true } }];
  DB.vp_host_brands = [];
}
async function call(fn, body) {
  BODY = body;
  try { return await fn({ headers: { get: function () { return ''; } }, url: 'https://game.example/x' }, ENV, json); }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}
async function open(venueId, fmt) {
  var r = await call(handleCreateSession, { venue_id: venueId || VENUE, format: fmt || 'trivia', road: 'supabase' });
  return DB.vp_sessions.filter(function (x) { return x.id === r.body.session_id; })[0];
}
function close(s) { s.status = 'finished'; s.ended_at = new Date().toISOString(); }
function lastPlayer() { return DB.vp_players[DB.vp_players.length - 1]; }
var PID = 0;
function pid() { PID++; return 'phone-' + ('00000000' + PID).slice(-8); }
var BASE = { name: 'Alan', first_name: 'Alan', mobile: '0412345678' };
function body(extra) { return Object.assign({ pid: pid() }, BASE, extra); }
function two(n) { return (n < 10 ? '0' : '') + n; }
/* the dates below come from the clock the rig fixes (19 Sep 2026), never a literal "today", so this does not go stale */
var NOW = new Date(), NY = NOW.getUTCFullYear(), NM = NOW.getUTCMonth() + 1, ND = NOW.getUTCDate();
var NEWEST = (NY - 13) + '-' + two(NM) + '-' + two(ND);                 // today minus 13 years: the latest date kept
var DAY_AFTER = (NY - 13) + '-' + two(NM) + '-' + two(ND + 1);          // one day too young
var ON = { collect_first_name: true, collect_date_of_birth: true };

(async function () {
  print('1. OFF FOR EVERY VENUE UNTIL ITS OWNER SWITCHES IT ON');
  world();
  var s = await open();
  var ji = await call(handleJoinInfo, { code: s.join_code, fresh: 1 });
  var c = ji.body.collect || {};
  show('a venue that never touched the switch: /join/info does not ask for a date of birth', c.date_of_birth === false, JSON.stringify(c));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: '1980-05-17' }));
  show('a crafted /join that sends one anyway: it is not kept (gated on the venue, not on the screen)', lastPlayer().date_of_birth === undefined, JSON.stringify(lastPlayer()));
  show('...and it never reaches the known row', DB.vp_known_players.length === 1 && DB.vp_known_players[0].date_of_birth === undefined, JSON.stringify(DB.vp_known_players[0]));
  world(ON);
  s = await open();
  ji = await call(handleJoinInfo, { code: s.join_code, fresh: 1 });
  show('switched on: /join/info asks for it', ji.body.collect.date_of_birth === true, JSON.stringify(ji.body.collect));
  show('the postcode switch and the always-asked first name and mobile are untouched beside it', ji.body.collect.postcode === false && ji.body.collect.first_name === true && ji.body.collect.mobile === true);
  world({ collect_first_name: true, collect_date_of_birth: false });
  s = await open();
  ji = await call(handleJoinInfo, { code: s.join_code, fresh: 1 });
  show('switched off again: not asked', ji.body.collect.date_of_birth === false);

  print('2. ON: ONLY A REAL CALENDAR DATE, FROM 1900-01-01 TO TODAY MINUS 13 YEARS');
  world(ON);
  s = await open();
  var j = await call(handleJoin, body({ code: s.join_code, date_of_birth: '1984-05-17' }));
  show('a date is kept on the player row as YYYY-MM-DD', j.status === 200 && lastPlayer().date_of_birth === '1984-05-17', JSON.stringify(lastPlayer()));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: ' 1990-02-28 ' }));
  show('spaces are tidied', lastPlayer().date_of_birth === '1990-02-28', JSON.stringify(lastPlayer().date_of_birth));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: '1993-02-29' }));
  show('a leap day that is not a leap year is dropped', lastPlayer().date_of_birth === undefined);
  await call(handleJoin, body({ code: s.join_code, date_of_birth: '1996-02-29' }));
  show('a real leap day (1996-02-29) is kept', lastPlayer().date_of_birth === '1996-02-29', JSON.stringify(lastPlayer().date_of_birth));
  var junk = ['1984-13-01', '1984-00-10', '1984-04-31', '1984-02-30', '17/05/1984', '1984/05/17', '1984-5-17', '84-05-17', '1984', '1984-05', 'May 17 1984',
              '1984-05-17T00:00:00Z', '<script>', '', '0000-00-00', '19999-01-01', 'abc', '1899-12-31', NY + '-01-01', (NY + 1) + '-01-01', DAY_AFTER];
  var noneKept = true, which = '';
  for (var i = 0; i < junk.length; i++) { await call(handleJoin, body({ code: s.join_code, date_of_birth: junk[i] })); if (lastPlayer().date_of_birth !== undefined) { noneKept = false; which += junk[i] + ' '; } }
  show('impossible dates, other formats, free text, a date before 1900, the future and a child\'s date are never kept', noneKept, which);
  await call(handleJoin, body({ code: s.join_code, date_of_birth: '1900-01-01' }));
  show('1900-01-01 is the earliest kept', lastPlayer().date_of_birth === '1900-01-01', JSON.stringify(lastPlayer().date_of_birth));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: NEWEST }));
  show('today minus 13 years is the latest kept (' + NEWEST + ')', lastPlayer().date_of_birth === NEWEST, JSON.stringify(lastPlayer().date_of_birth));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: DAY_AFTER }));
  show('one day younger than that is dropped (' + DAY_AFTER + ')', lastPlayer().date_of_birth === undefined);
  show('the age floor is ONE named constant, 13', /\nconst DOB_MIN_AGE = 13;/.test(SRC) && /now\.getUTCFullYear\(\) - DOB_MIN_AGE/.test(SRC));
  await call(handleJoin, body({ code: s.join_code, date_of_birth: 19840517 }));
  show('a number is not a date', lastPlayer().date_of_birth === undefined);
  await call(handleJoin, body({ code: s.join_code }));
  show('left blank: nothing is kept and the join still works (it is optional)', lastPlayer().date_of_birth === undefined && lastPlayer().first_name === 'Alan', JSON.stringify(lastPlayer()));

  print('3. A KNOWN PHONE: ASKED AND KEPT PER VENUE, NEVER ON THE KNOWN ROW');
  world();
  s = await open();
  j = await call(handleJoin, body({ code: s.join_code }));
  var KEY = j.body.known_key;
  show('a first join with it off makes the known row without it', DB.vp_known_players.length === 1 && DB.vp_known_players[0].date_of_birth === undefined);
  close(s);
  DB.vp_venue_settings[0].collect_date_of_birth = true;
  var s2 = await open(VENUE, 'musical_bingo');
  var jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('the venue switches it on later: the returning player is asked ["date_of_birth"] and nothing else (the known-phone rule: only the new field)', jk.body.known && JSON.stringify(jk.body.known.need) === '["date_of_birth"]', JSON.stringify(jk.body.known));
  await call(handleJoin, { code: s2.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], date_of_birth: '1975-03-09' });
  show('what they give is kept on THIS venue\'s player row', lastPlayer().date_of_birth === '1975-03-09' && lastPlayer().session_id === s2.id, JSON.stringify(lastPlayer()));
  show('...and NEVER added to the known row', !('date_of_birth' in DB.vp_known_players[0]), JSON.stringify(DB.vp_known_players[0]));
  show('what the row held is not overwritten', DB.vp_known_players[0].first_name === 'Alan' && DB.vp_known_players[0].mobile === '+61412345678');
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('while the venue has it on, the next game asks again (nothing remembers it across games)', jk.body.known && JSON.stringify(jk.body.known.need) === '["date_of_birth"]', JSON.stringify(jk.body.known));
  await call(handleJoin, { code: s2.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  show('a game where they skip it: the player row has no date (never filled from anywhere), first name still filled', lastPlayer().date_of_birth === undefined && lastPlayer().first_name === 'Alan', JSON.stringify(lastPlayer()));
  DB.vp_venue_settings[0].collect_date_of_birth = false;
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  show('switched off again: the phone is asked nothing', jk.body.known && jk.body.known.need.length === 0, JSON.stringify(jk.body.known));
  show('the known read never asks for the column', !/'vp_known_players'[^;\n]*date_of_birth/.test(SRC) && !/q\('[^']*\bdate_of_birth\b/.test(SRC));
  show('the known row\'s own fields stay five (a date is never one of them)', /const KNOWN_FIELDS = \['first_name', 'last_name', 'email', 'mobile', 'postcode'\];/.test(SRC) && /const PER_VENUE_FIELDS = \['date_of_birth'\];/.test(SRC));

  print('4. NEVER A VALUE WE HOLD IN THE ANSWER; ANOTHER VENUE NEVER RECEIVES WHAT VENUE A WAS TOLD');
  DB.vp_venue_settings[0].collect_date_of_birth = true;
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [KEY] });
  var all = JSON.stringify(jk.body);
  show('/join/known carries field names at most, never a date', all.indexOf('1975') < 0 && !/\d{4}-\d{2}-\d{2}/.test(all), all);
  var so = await open(OTHER);
  await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  show('another venue that does not ask: first name filled, no date sent to it', lastPlayer().session_id === so.id && lastPlayer().first_name === 'Alan' && lastPlayer().date_of_birth === undefined, JSON.stringify(lastPlayer()));
  DB.vp_venue_settings[1].collect_date_of_birth = true;
  jk = await call(handleJoinKnown, { code: so.join_code, keys: [KEY] });
  show('venue B asks too: B\'s /join/known need includes it (A\'s answer is not B\'s)', jk.body.known && jk.body.known.need.indexOf('date_of_birth') >= 0, JSON.stringify(jk.body.known));
  await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY] });
  show('...and B\'s player row gets NO date unless it is typed at B (never filled from venue A)', lastPlayer().session_id === so.id && lastPlayer().date_of_birth === undefined, JSON.stringify(lastPlayer()));
  await call(handleJoin, { code: so.join_code, name: 'Alan', pid: pid(), known_keys: [KEY], date_of_birth: '1975-03-10' });
  show('typed at B: kept on B\'s row, and the known row still never gains it', lastPlayer().date_of_birth === '1975-03-10' && !('date_of_birth' in DB.vp_known_players[0]), JSON.stringify(DB.vp_known_players[0]));
  var nk = DB.vp_known_players.length;
  var jn = await call(handleJoin, { code: so.join_code, name: 'Bea', first_name: 'Bea', mobile: '0412000111', pid: pid(), date_of_birth: '1988-08-08' });
  var newRow = DB.vp_known_players[DB.vp_known_players.length - 1];
  show('a first ever join (no key) that gives a date: kept on the player, and the NEW known row is made without it',
    jn.status === 200 && DB.vp_known_players.length === nk + 1 && newRow.first_name === 'Bea' && lastPlayer().date_of_birth === '1988-08-08' && !('date_of_birth' in newRow), JSON.stringify(newRow));
  show('the demo keeps its own screen: DEMO_COLLECT asks no date', /DEMO_COLLECT = \{[^}]*collect_date_of_birth: false/.test(SRC));
  show('Coaster Trivia never gains it (its gate switches it off)', /collect_postcode: false, collect_date_of_birth: false \}\);/.test(SRC));

  print('5. BEFORE MIGRATION 229 EVERYTHING WORKS AS TODAY');
  world({ collect_first_name: true, collect_postcode: true, collect_email: true });
  NO229 = true;
  s = await open();
  ji = await call(handleJoinInfo, { code: s.join_code, fresh: 1 });
  show('the venue\'s postcode and email switches still read when the new column is missing', ji.status === 200 && ji.body.collect.postcode === true && ji.body.collect.email === true && ji.body.collect.date_of_birth === false, JSON.stringify(ji.body.collect));
  j = await call(handleJoin, body({ code: s.join_code, postcode: '4217', email: 'a@b.co', date_of_birth: '1980-01-01' }));
  show('a join works and keeps the postcode and email; the date is not kept', j.status === 200 && lastPlayer().postcode === '4217' && lastPlayer().email === 'a@b.co' && lastPlayer().date_of_birth === undefined, JSON.stringify(lastPlayer()));
  close(s);
  s2 = await open();
  jk = await call(handleJoinKnown, { code: s2.join_code, keys: [j.body.known_key] });
  show('the known phone still works', jk.status === 200 && jk.body.known && jk.body.known.hello === 'Alan', JSON.stringify(jk.body));
  /* before 229 the game nights still reach the phone ("Tonight" cards), run for real */
  world({ collect_first_name: true, collect_postcode: true, setup_answers: { nights: ['wed'], games: ['trivia'] } });
  NO229 = true;
  var sN = await open();
  /* The rig hands back whole rows whatever the select says; PostgREST returns ONLY the columns asked for. Modelled here for the
     settings read, or a read that dropped setup_answers would still see the nights. */
  var fN = fetch;
  fetch = async function (url, opts) {
    var r = await fN(url, opts), u = String(url), m = /\/rest\/v1\/vp_venue_settings\?[^#]*[?&]select=([^&]+)/.exec(u);
    if (!m || !r.ok || (opts && opts.method && opts.method !== 'GET')) return r;
    var want = decodeURIComponent(m[1]).split(','), rows = await r.json();
    return resp(200, (rows || []).map(function (row) { var o = {}; want.forEach(function (k) { if (k in row) o[k] = row[k]; }); return o; }));
  };
  var jiN; try { jiN = await call(handleJoinInfo, { code: sN.join_code, fresh: 1 }); } finally { fetch = fN; }
  show('before 229 the venue\'s game nights still reach the join screen (the Tonight cards do not vanish)', jiN.status === 200 && JSON.stringify(jiN.body.nights) === '["wed"]' && jiN.body.collect.postcode === true, JSON.stringify(jiN.body));
  close(sN);

  print('6. THE 90 DAY SWEEP BLANKS THE COLUMN, AND LOOKS BEFORE SAYING DONE');
  show('the sweep calls blankDateOfBirth on the players and on the captures', /blankDateOfBirth\(env, 'vp_players'/.test(SRC) && /blankDateOfBirth\(env, 'vp_captures'/.test(SRC));
  var patched = [], failPatch = false, readOk = true, leftCount = 0;
  var saveFetch = fetch;
  fetch = async function (url, opts) {
    var u = String(url);
    if (opts && opts.method === 'PATCH') { patched.push(JSON.parse(opts.body)); if (failPatch) return resp(400, { message: 'column does not exist' }); return resp(204, []); }
    if (/select=date_of_birth&limit=1/.test(u)) return readOk ? resp(200, []) : resp(400, { message: 'column does not exist' });
    if (/date_of_birth=not\.is\.null/.test(u)) return { ok: true, status: 200, json: async function () { return []; }, text: async function () { return ''; }, headers: { get: function (h) { return /content-range/i.test(h) ? '*/' + leftCount : null; } } };
    return saveFetch(url, opts);
  };
  await blankDateOfBirth(ENV, 'vp_players', 'session_id=in.(x)');
  show('it patches the date to null', patched.length === 1 && patched[0].date_of_birth === null && Object.keys(patched[0]).length === 1, JSON.stringify(patched));
  failPatch = true; readOk = false;
  var forgiven = true; try { await blankDateOfBirth(ENV, 'vp_players', 'session_id=in.(x)'); } catch (e) { forgiven = false; }
  show('before 229 (the column is not there) a refused patch is forgiven: the sweep still runs', forgiven);
  failPatch = true; readOk = true;
  var thrown = false; try { await blankDateOfBirth(ENV, 'vp_players', 'session_id=in.(x)'); } catch (e) { thrown = true; }
  show('with the column there a refused patch is a real fault and is thrown (the venue is not stamped purged)', thrown);
  failPatch = false; leftCount = 2;
  thrown = false; try { await blankDateOfBirth(ENV, 'vp_players', 'session_id=in.(x)'); } catch (e) { thrown = String(e.message || e); }
  show('a patch that worked but left dates behind is thrown too (LOOK before saying done)', !!thrown && /still held/.test(thrown), thrown);
  fetch = saveFetch;

  print('7. NOTHING NEW SEES IT IN A BROWSER');
  var api = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
  var hq = readFile('venueplay/app/hq.html') + readFile('venueplay/app/billing.html') + readFile('venueplay/app/index.html') + readFile('venueplay/app/vp-analytics.js');
  show('no HQ, account or console page names it', !/\bdate_of_birth\b|collect_date_of_birth|\bdob\b/i.test(hq));
  var m229 = readFile('venueplay-backend/supabase/venueplay-229-date-of-birth.sql');
  var m229code = m229.split('\n').filter(function (l) { return l.replace(/^\s+/, '').indexOf('--') !== 0; }).join('\n');
  show('migration 229 grants nothing to anon or authenticated (the new columns follow their tables\' locks)', !/\bgrant\s+(select|all|insert|update)/i.test(m229code.replace(/grant execute on function public\.vp_join_context[^;]*;/, '')));
  show('migration 229 refuses to run if a browser role can read vp_players, vp_captures or the opt-in view', /has_table_privilege\('anon', 'public\.vp_players', 'select'\)[\s\S]*has_table_privilege\('authenticated', 'public\.vp_players', 'select'\)\s*then\s*raise exception 'REFUSED: a browser role can read vp_players/.test(m229code)
    && /tablename = 'vp_captures'/.test(m229code) && /has_table_privilege\('anon', 'public\.v_vp_player_optins', 'select'\)/.test(m229code));
  show('the Worker reads it in the join path only (settings, the player row, the sweep)', (SRC.match(/\bdate_of_birth\b/g) || []).length < 40);

  print('8. THE PHONE BOX');
  load('venueplay/app/vp-details.js');
  var none = VPDetails.html({ first_name: true, mobile: true }, {});
  show('not asked: no date box at all', none.indexOf('xDob') < 0, none);
  var h = VPDetails.html({ first_name: true, mobile: true, date_of_birth: true }, {});
  show('asked: the phone\'s own date picker, named bday for autofill, optional in its label', /<input type="date" id="xDob" name="bday" class="vpdob" aria-label="Date of birth \(optional\)" autocomplete="bday"/.test(h), h);
  show('it carries a visible label (an empty date box shows no placeholder on an iPhone)', /<label for="xDob" class="vpdob-l">Date of birth \(optional\)<\/label>/.test(h));
  show('the bounds are 1900-01-01 and today minus 13 years (the Worker\'s own floor)', /min="1900-01-01"/.test(h) && h.indexOf('max="' + NEWEST + '"') > 0, h);
  show('it is not required, and no age check sits in the file', h.indexOf('data-required') < 0 && !/\b(age check|under 18|over 18|is18|adult)\b/i.test(readFile('venueplay/app/vp-details.js')));
  show('no em dash in anything a person reads', h.indexOf('—') < 0);
  ['venueplay/play.html', 'venueplay/app/musical/play.html', 'venueplay/app/trivia/play.html'].forEach(function (f) {
    var t = readFile(f);
    show(f + ' sends the date only when one is picked', /\$\("xDob"\)\)&&v\.value\)\s+cap\.date_of_birth=v\.value/.test(t));
  });
  show('the known-phone module treats it as a field a known phone can be asked', /FIELDS = \["first_name", "last_name", "email", "mobile", "postcode", "date_of_birth"\]/.test(readFile('venueplay/app/vp-known.js')));

  print('9. THE VENUE\'S SETTINGS, THE SETUP WIZARD AND THE MIGRATION');
  var st = readFile('venueplay/app/settings.html');
  show('Settings has a switch beside the postcode, hidden until the column exists', /class="row mktrow hidden" id="rowDob"[^>]*>[\s\S]*data-k="collect_date_of_birth"/.test(st));
  show('it is sent only once the row has the column (a save before 229 is the save it always was)', /"collect_date_of_birth" in s && TOGGLES\.indexOf\("collect_date_of_birth"\)<0/.test(st) && /TOGGLES\.push\("collect_date_of_birth"\)/.test(st) && !/var TOGGLES=\[[^\]]*collect_date_of_birth/.test(st));
  show('it is gated like the postcode (an unapproved account cannot switch it on)', /var GATED=\[[^\]]*collect_date_of_birth/.test(st));
  show('the owner is told when the database refuses it (same read-back as the postcode)', /\["collect_date_of_birth","Date of birth"\]/.test(st));
  show('the words tell the venue where the date appears: its opt-in download, for players who tick offers', /id="rowDob"[\s\S]*?opt-in download, for players who tick offers/.test(st));
  show('the words on the page say it is optional, kept at their venue only, and not an age check', /Optional for the player[^<]*your venue only[^<]*not an age check/.test(st) && st.indexOf('—') < 0);
  var gs = readFile('venueplay/app/vp-gamesetup.js');
  show('the wizard offers it as an unticked chip, only once the column exists, and sends it only when ticked', /cchip\("collect_date_of_birth", "Date of birth", false\)/.test(gs) && /if \(has229\)/.test(gs) && /if \(picks\.collect_date_of_birth\) patch\.collect_date_of_birth = true/.test(gs));
  show('a wizard save refused before 229 is tried once more without it (the other choices are kept)', /if \(patch\.collect_date_of_birth\) \{ older = \{\}/.test(gs));
  show('migration 229: the switch defaults false (off for every venue, new and existing)', /collect_date_of_birth boolean not null default false/.test(m229));
  show('migration 229: a date column on the players and the captures, and NONE on the known phone row', /vp_players  add column if not exists date_of_birth date/.test(m229) && /vp_captures add column if not exists date_of_birth date/.test(m229) && !/alter table public\.vp_known_players/.test(m229code));
  show('migration 229: the approval gate and the owner-only guard carry the switch', /new\.collect_date_of_birth := false;/.test(m229) && /new\.collect_date_of_birth\s+:= old\.collect_date_of_birth;/.test(m229));
  show('migration 229: the one-trip join context returns the switch', /'collect_date_of_birth', st\.collect_date_of_birth/.test(m229));
  show('migration 229: the opt-in view gains the column LAST in both halves', (m229code.match(/c?p?\.date_of_birth\s+as date_of_birth/g) || []).length === 2 || (m229code.match(/\.date_of_birth\s+as date_of_birth/g) || []).length === 2);
  show('migration 229: written not run, carries the TEST guard, safe twice, says it clashes with 206', /WRITTEN, NOT RUN/.test(m229) && /VP-STAGING-GUARD-BEGIN/.test(m229) && /VP-STAGING-GUARD-END/.test(m229) && /Safe to run twice/.test(m229) && /migration 206/.test(m229));
  var mg = readFile('venueplay-backend/supabase/MIGRATIONS.md');
  show('MIGRATIONS.md has the 229 entry, NOT RUN', /venueplay-229-date-of-birth\.sql/.test(mg) && /NOT RUN/.test(mg.slice(mg.indexOf('venueplay-229-date-of-birth.sql'))));
  var pv = readFile('venueplay/privacy.html');
  show('the privacy page is untouched here: it already covers an optional date of birth, only that venue (Dean 21 Nov: locked)', /A venue may also choose to ask players for their date of birth\. It is optional for the player\. If a player gives it, only that venue/.test(pv));

  print('10. NO AGE GATE: INFORMATION ONLY');
  world(ON);
  s = await open();
  var kid = await call(handleJoin, body({ code: s.join_code, date_of_birth: DAY_AFTER }));
  show('a date that is too young is not refused: the player still joins, the date is just not kept', kid.status === 200 && !!lastPlayer() && lastPlayer().date_of_birth === undefined, JSON.stringify(kid.body));
  var oldp = await call(handleJoin, body({ code: s.join_code, date_of_birth: '1900-01-01' }));
  show('and nobody is let in or kept out by it either', oldp.status === 200);
  var srcNoGate = SRC.slice(SRC.indexOf('function cleanDateOfBirth'), SRC.indexOf('function gatedCapture'));
  show('the Worker\'s date code makes no age decision (no "adult", "18", "minor" or an age in years)', !/\b(adult|minor|18|age_gate|ageGate)\b/i.test(srcNoGate.replace(/DOB_MIN_AGE/g, '')));

  print('11. A PLAYER MUST ALWAYS BE ABLE TO JOIN: the switch is on but the date column is NOT there (a half-run or half-rolled-back 229)');
  world(ON);
  var NODOBCOL = true, dobRefused = 0, rf = fetch;
  fetch = async function (url, opts) {
    var u = String(url);
    if (NODOBCOL && opts && opts.method === 'POST' && /\/rest\/v1\/(vp_players|vp_captures)$/.test(u) && /"date_of_birth"/.test(String(opts.body))) {
      dobRefused++;
      return resp(400, { code: '42703', message: 'column "date_of_birth" of relation "' + /(vp_players|vp_captures)$/.exec(u)[1] + '" does not exist' });
    }
    return rf(url, opts);
  };
  s = await open();
  var np = DB.vp_players.length;
  j = await call(handleJoin, body({ code: s.join_code, date_of_birth: '1984-05-17' }));
  show('/join with a date, switch on, column missing: the player still joins (200), the seat is made, the date is dropped', j.status === 200 && DB.vp_players.length === np + 1 && lastPlayer().date_of_birth === undefined && lastPlayer().first_name === 'Alan', j.status + ' ' + JSON.stringify(j.body).slice(0, 120));
  show('...and the insert was tried WITH the date first, then once more without (never twice more)', dobRefused === 1, dobRefused);
  var VC11 = fnvVenueCode('royal');
  var sb11 = await open(VENUE, 'bingo');
  DB.vp_players.push({ id: 'bbbbbbbb-0000-4000-8000-0000000000b1', session_id: sb11.id, token_hash: await sha256Hex('tokD'), display_name: 'Bo', kicked: false });
  async function cap11(b, tok) {
    BODY = b; var h = { 'x-player-token': tok || '' };
    try { return await handleCapture({ headers: { get: function (k) { return h[String(k).toLowerCase()] || ''; } }, url: 'https://game.example/capture' }, ENV, json); }
    catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
  }
  dobRefused = 0;
  var nc = DB.vp_captures.length;
  var cr11 = await cap11({ code: VC11, first_name: 'Bo', mobile: '0412 333 444', date_of_birth: '1984-05-17' }, 'tokD');
  show('a bingo /capture with a date, switch on, column missing: stored (the details are never lost), the date dropped', cr11.status === 200 && cr11.body.stored === true && DB.vp_captures.length === nc + 1 && DB.vp_captures[nc].date_of_birth === undefined && DB.vp_captures[nc].first_name === 'Bo', JSON.stringify(cr11));
  dobRefused = 0;
  var cr12 = await cap11({ code: VC11, first_name: 'Bo', mobile: '0412 333 444', date_of_birth: '1984-05-17' }, '');
  show('...also with no player token (the second insert of the capture path)', cr12.status === 200 && cr12.body.stored === true && !DB.vp_captures.some(function (r) { return r.date_of_birth !== undefined; }), JSON.stringify(cr12));
  NODOBCOL = false;
  fetch = rf;
  show('only a refusal that NAMES the date column is retried: a timeout is not (a second insert could seat the player twice)', /function dobColumnMissing\(e\)[\s\S]*?e\.dbStatus === 400[\s\S]*?date_of_birth/.test(SRC));
  var m11 = readFile('venueplay-backend/supabase/venueplay-229-date-of-birth.sql');
  var rb = m11.slice(m11.indexOf('-- Rollback'));
  var iSw = rb.search(/update public\.vp_venue_settings set collect_date_of_birth = false/), iCol = rb.search(/alter table public\.vp_players drop column date_of_birth/);
  show('migration 229 rollback switches the setting OFF and drops it BEFORE it drops the date columns', iSw > 0 && iCol > 0 && iSw < iCol, iSw + ' vs ' + iCol);

  print('12. THE COPIED SQL CANNOT DRIFT, AND EVERY REFUSAL IN 229 IS PINNED (review S1, S2, S3)');
  function fnText(src, name) {
    var i = src.indexOf('create or replace function ' + name);
    if (i < 0) return null;
    var tag = /\$[a-z]*\$/.exec(src.slice(i))[0];
    var a = src.indexOf(tag, i) + tag.length, b = src.indexOf(tag, a);
    return src.slice(a, b);
  }
  function norm(t) { return String(t).replace(/\s+/g, ' ').trim(); }
  var s82 = readFile('venueplay-backend/supabase/venueplay-82-optin-gate-bar-lounge.sql'), s80 = readFile('venueplay-backend/supabase/venueplay-80-owner-test-matches-the-worker.sql'),
      s132 = readFile('venueplay-backend/supabase/venueplay-132-one-trip-join-context.sql'), s58 = readFile('venueplay-backend/supabase/venueplay-58-bingo-optins-reachable.sql');
  var mg = norm(fnText(m229, 'vp_gate_marketing_collect(')), sg = norm(fnText(s82, 'vp_gate_marketing_collect('));
  show('the gate function in 229 is migration 82\'s, word for word, plus the ONE date line', mg.replace(' new.collect_date_of_birth := false;', '') === sg && mg.indexOf('new.collect_date_of_birth := false;') > 0, mg.length + ' vs ' + sg.length);
  var mo = norm(fnText(m229, 'public.vp_settings_owner_only_guard(')), so = norm(fnText(s80, 'public.vp_settings_owner_only_guard('));
  show('the owner-only guard in 229 is migration 80\'s, word for word, plus the ONE date line', mo.replace(/ new\.collect_date_of_birth\s*:= old\.collect_date_of_birth;/, '') === so && /new\.collect_date_of_birth\s*:= old\.collect_date_of_birth;/.test(mo), mo.length + ' vs ' + so.length);
  var mc = norm(fnText(m229, 'public.vp_join_context(')), sc = norm(fnText(s132, 'public.vp_join_context('));
  show('the join context in 229 is migration 132\'s, word for word, plus the ONE switch', mc.replace(", 'collect_date_of_birth', st.collect_date_of_birth", '') === sc && mc.indexOf("'collect_date_of_birth', st.collect_date_of_birth)") > 0, mc.length + ' vs ' + sc.length);
  function viewText(t, re) { var i = t.search(re); var j = t.indexOf(';', i); return t.slice(i, j); }
  var vmine = norm(viewText(m229code, /create or replace view public\.v_vp_player_optins/).toLowerCase().replace(/public\./g, '').replace(/,\s*[pc]\.date_of_birth\s+as date_of_birth/g, ''));
  var vtheirs = norm(viewText(s58.replace(/--[^\n]*/g, ''), /CREATE OR REPLACE VIEW v_vp_player_optins/).toLowerCase());
  show('the opt-in view in 229 is migration 58\'s, word for word (forged bingo sign-ups still left out), plus the date column LAST in both halves', vmine === vtheirs && /during_game is distinct from false/.test(vmine), vmine.length + ' vs ' + vtheirs.length);
  show('229 REFUSES when a browser role can read vp_players (the raise is there, not only the test)', /has_table_privilege\('authenticated', 'public\.vp_players', 'select'\)\s*then\s*raise exception 'REFUSED: a browser role can read vp_players/.test(m229code));
  show('229 REFUSES when vp_captures has a read policy for a browser role', /tablename = 'vp_captures'[\s\S]{0,200}then\s*raise exception 'REFUSED: vp_captures has a read policy/.test(m229code));
  show('229 REFUSES when row security is OFF on vp_captures or vp_players', /relrowsecurity from pg_class where oid = 'public\.vp_captures'::regclass[\s\S]{0,260}then\s*raise exception 'REFUSED: row security is OFF/.test(m229code));
  show('229 REFUSES when the opt-in view is readable by a browser role', /has_table_privilege\('authenticated', 'public\.v_vp_player_optins', 'select'\)\s*then\s*raise exception 'REFUSED: a browser role can read v_vp_player_optins/.test(m229code));
  show('229 REFUSES to run over migration 206 (sex and birth year) instead of quietly reverting its functions', /g ~ 'collect_sex\|collect_birth_year'[\s\S]{0,200}then\s*raise exception 'REFUSED: migration 206/.test(m229code));
  show('229 REFUSES when a live function is not the text it was copied from, and when the view\'s columns are not the known ones', /raise exception 'REFUSED: a live function is not the text this file was copied from/.test(m229code) && /raise exception 'REFUSED: v_vp_player_optins does not have the columns/.test(m229code));
  show('every refusal sits inside begin..commit, so a refusal rolls the new columns back too', m229code.indexOf('begin;') < m229code.indexOf('$cmp$') && m229code.indexOf('$priv$') < m229code.lastIndexOf('commit;'));
  show('the gate keeps its forced-off line for the postcode (a copy cannot lose a neighbour line)', /new\.collect_postcode := false;\s*new\.collect_date_of_birth := false;/.test(m229code) );

  print('');
  print(bad ? ('FAILED ' + bad + ' of ' + ran) : ('ALL ' + ran + ' CHECKS PASSED'));
  if (bad) throw new Error('date of birth: ' + bad + ' failed');
})().catch(function (e) { print('CRASH ' + e + '\n' + (e && e.stack)); bad++; print('FAILED'); });
drainMicrotasks();
