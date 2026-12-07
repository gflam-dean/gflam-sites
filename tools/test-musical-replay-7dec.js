/* A SONG PLAYED AGAIN IS NEVER A NEW SONG (Dean, musical bingo real night 6 Dec 2026, INBOX 1201:
   "I pressed play on another song that had already played").

   What the night showed: the TV said "Now playing: All I Need Is You", the last NEW song, with the
   venueplay tile where the cover goes and no artist, while the room heard the song he had played
   again. The cause was the TV's state refresh (the console sends one every 30 seconds): it put the
   LAST title in the played list back up as "now playing", blanking the cover and the artist,
   because a replayed song keeps its old place in that list.

   RUNS the shipped code, lifted out of the files that ship:
     1. the game Worker's handleHostPlay against a fake database: a repeat is not logged, not
        broadcast, not counted; the claim verdict is the same before and after;
     2. the console's song-list tap: a played song asks "Play "X" again? It will not count as a new
        song." first; Cancel plays nothing; an unplayed song is not asked about;
     3. the console's playSong on a replay: the played list, count and cards message stay the same;
     4. the console's state message says which song is on air (`now`);
     5. the TV's state branch: it keeps the replayed song up when told `now`, and an older console
        that does not say keeps the old behaviour;
     6. Dean's video (INBOX 1206): songs A, B, C, Y; B played again; the 30-second heartbeat; a phone joins;
        a new song Z. Worker, console and TV wired together on the shipped code; the TV keeps B's title, cover
        and artist through every state message.

   Run from the repo root:  jsc tools/test-musical-replay-7dec.js */
var ran = 0, bad = 0;
function ok(n, c, extra) { ran++; if (c) print('  ok   ' + n); else { bad++; print('  FAIL ' + n + (extra ? '   -> ' + extra : '')); } }
function drain() { for (var i = 0; i < 30; i++) drainMicrotasks(); }
function lift(text, name, label) {
  var i = text.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('cannot find ' + name + ' in ' + label + ' - a test that cannot find its subject cannot fail');
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k) + '\n';
}
// From `from` to the close of the block its first "{" opens (one if-branch, one listener body).
function liftBlock(text, from, label) {
  var i = text.indexOf(from);
  if (i < 0) throw new Error('cannot find ' + from + ' in ' + label);
  var d = 0, k = text.indexOf('{', i);
  do { if (text[k] === '{') d++; else if (text[k] === '}') d--; k++; } while (d > 0 && k < text.length);
  return text.slice(i, k);
}
var GAME = readFile('venueplay-backend/worker/venueplay-game.js');
var HOST = readFile('venueplay/app/musical/host.html');
var TV = readFile('venueplay/app/musical/screen.html');

/* ------------------------------------------------------------ 1. the Worker */
print('== the game Worker: a song played again is not logged, broadcast or counted twice ==');
var GID = '11111111-1111-4111-8111-111111111111', SID = '22222222-2222-4222-8222-222222222222';
var PL = '33333333-3333-4333-8333-333333333333';
function sid(n) { return 'aaaaaaaa-aaaa-4aaa-8aaa-' + ('000000000000' + n).slice(-12); }
var DB = { plays: [], events: [], inserts: 0 };
function col(q, c) { var m = new RegExp('(?:^|&)' + c + '=eq\\.([^&]+)').exec(q); return m ? decodeURIComponent(m[1]) : null; }
function fakeGet(env, table, q) {
  if (table === 'vp_games') return Promise.resolve([{ id: GID, session_id: SID, status: 'running', format: 'musical_bingo', config: {} }]);
  if (table === 'vp_music_games') return Promise.resolve([{ playlist_id: PL }]);
  if (table === 'vp_playlist_songs') { var id = col(q, 'id'); return Promise.resolve(/^aaaaaaaa/.test(id) ? [{ id: id, title: 'Song ' + id.slice(-2), artist: 'X' }] : []); }
  if (table === 'vp_music_plays') {
    var rows = DB.plays.filter(function (p) { return p.game_id === col(q, 'game_id'); });
    var s = col(q, 'song_id'); if (s) rows = rows.filter(function (p) { return p.song_id === s; });
    if (s && DB.hideOnce === s) { DB.hideOnce = null; return Promise.resolve([]); }   // the other tap has not committed yet when this one reads
    rows = rows.slice().sort(function (a, b) { return /seq\.desc/.test(q) ? b.seq - a.seq : a.seq - b.seq; });
    var lim = /limit=(\d+)/.exec(q); if (lim) rows = rows.slice(0, +lim[1]);
    return Promise.resolve(rows.map(function (r) { return { id: r.id, seq: r.seq, song_id: r.song_id }; }));
  }
  return Promise.resolve([]);
}
var playFn = (new Function('verifyHostJwt', 'readJson', 'sbGet', 'sbInsert', 'getSession', 'requireStaff', 'emitEvent', 'actorRef', 'enc', 'UUID_RE',
  lift(GAME, 'httpError', 'game Worker') + lift(GAME, 'assertUuid', 'game Worker') + 'async ' + lift(GAME, 'handleHostPlay', 'game Worker') + ' return handleHostPlay;'))(
  function () { return Promise.resolve('host-1'); },
  function (r) { return Promise.resolve(r.body); },
  fakeGet,
  function (env, table, row) { DB.inserts++;
    if (table === 'vp_music_plays' && DB.forceErr) { var eX = new Error('Database error (' + DB.forceErr + ')'); eX.status = DB.forceErr; DB.forceErr = 0; return Promise.reject(eX); }   // any other failure
    if (table === 'vp_music_plays' && (DB.force409 || (DB.unique && DB.plays.some(function (p) { return p.game_id === row.game_id && p.song_id === row.song_id; })))) {
      DB.force409 = false; var e409 = new Error('That was already starting. Please try again.'); e409.status = 409; return Promise.reject(e409);   // sbInsert's 409 (23505)
    }
    if (table === 'vp_music_plays') DB.plays.push({ id: 'p' + DB.plays.length, game_id: row.game_id, song_id: row.song_id, seq: row.seq }); return Promise.resolve([row]); },
  function () { return Promise.resolve({ id: SID, venue_id: 'v1', status: 'live' }); },
  function () { return Promise.resolve({ id: 'staff-1' }); },
  function (env, session, kind, payload) { DB.events.push({ kind: kind, payload: payload }); return Promise.resolve(); },
  function () { return 'staff:1'; },
  encodeURIComponent,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
function play(songId) {
  var out = null;
  playFn({ body: { game_id: GID, song_id: songId } }, {}, function (b, st) { return { status: st || 200, json: b }; })
    .then(function (r) { out = r; }, function (e) { out = { status: 'threw', json: { error: String(e) } }; });
  drain();
  return out;
}
var r1 = play(sid(1)), r2 = play(sid(2)), r3 = play(sid(3));
ok('three new songs: seq 1, 2, 3 and three plays logged', r1.json.seq === 1 && r2.json.seq === 2 && r3.json.seq === 3 && DB.plays.length === 3, JSON.stringify([r1, r2, r3]));
ok('three new songs: three music.song_played broadcasts', DB.events.length === 3 && DB.events.every(function (e) { return e.kind === 'music.song_played'; }));
var evBefore = DB.events.length, playsBefore = DB.plays.length;
var rr = play(sid(1));
ok('song 1 played again: the Worker answers replayed:true at its first place (seq 1)', rr.status === 200 && rr.json.replayed === true && rr.json.seq === 1, JSON.stringify(rr));
ok('song 1 played again: the count stays at 3 (played_count)', rr.json.played_count === 3, JSON.stringify(rr.json));
ok('song 1 played again: no second play logged', DB.plays.length === playsBefore && DB.plays.filter(function (p) { return p.song_id === sid(1); }).length === 1, JSON.stringify(DB.plays));
ok('song 1 played again: nothing broadcast to the phones or the TV', DB.events.length === evBefore);
var rr2 = play(sid(1)), rr3 = play(sid(3));
ok('played again twice more (one of them the latest song): still 3 plays, 3 broadcasts, count 3', DB.plays.length === 3 && DB.events.length === 3 && rr2.json.played_count === 3 && rr3.json.played_count === 3 && rr3.json.replayed === true);
var r4 = play(sid(4));
ok('the next NEW song after a replay is song 4 (seq 4, count 4), no gap and no double', r4.json.seq === 4 && r4.json.played_count === 4 && !r4.json.replayed && DB.plays.length === 4, JSON.stringify(r4.json));

// Claims: the Worker's own verdict (checkMusicPattern) over the songs logged, before and after a replay.
var check = (new Function('MUSIC_ANY_LINES', lift(GAME, 'checkMusicPattern', 'game Worker') + ' return checkMusicPattern;'))([[0, 1, 2, 3, 4]]);
var cells = []; for (var c = 0; c < 25; c++) cells.push(c === 12 ? 0 : { song_id: sid(100 + c), title: 'C' + c });
cells[0] = { song_id: sid(1) }; cells[1] = { song_id: sid(2) }; cells[2] = { song_id: sid(3) }; cells[3] = { song_id: sid(4) }; cells[4] = { song_id: sid(5) };
function setNow() { return new Set(DB.plays.map(function (p) { return p.song_id; })); }
var v1 = check('one_line', cells, setNow());
play(sid(2));
var v2 = check('one_line', cells, setNow());
ok('a line one song short: not valid, and a replay of a song on it does not make it valid', v1.valid === false && v2.valid === false);
play(sid(5));
var v3 = check('one_line', cells, setNow()); play(sid(5)); var v4 = check('one_line', cells, setNow());
ok('the line completes on a NEW song: valid once, and the same verdict and cells after that song is played again', v3.valid === true && v4.valid === true && v3.cells.join() === v4.cells.join());

// Two taps at the same instant (migration 257, unique (game_id, song_id)): both read "not played", the database refuses
// the second insert with 23505 (409). The Worker must answer that tap as a replay, not an error, and add nothing.
var nRace = DB.plays.length, eRace = DB.events.length, topRace = Math.max.apply(null, DB.plays.map(function (p) { return p.seq; }));
DB.unique = true; DB.hideOnce = sid(1);
var rRace = play(sid(1));
ok('two taps at once, the index refuses the second: answered replayed:true at song 1\'s first place, count unchanged', rRace.status === 200 && rRace.json.replayed === true && rRace.json.seq === 1 && rRace.json.played_count === topRace, JSON.stringify(rRace));
ok('two taps at once: no second play logged, nothing broadcast', DB.plays.length === nRace && DB.events.length === eRace, JSON.stringify([DB.plays.length, nRace, DB.events.length, eRace]));
DB.force409 = true;
var rOther = play(sid(9));
ok('a 409 with no row for that song (some other clash) is still an error, not a replay', rOther.status === 'threw' && /already starting/.test(rOther.json.error) && DB.plays.length === nRace && DB.events.length === eRace, JSON.stringify(rOther));
/* review-tue15-5l-7dec SHOULD S-A: a failure that is NOT a 409 is thrown even when the song's row is there (the replay answer is
   only for the index's refusal; a 502 from the database must reach the host as an error, not be dressed up as a replay). */
DB.forceErr = 502; DB.hideOnce = sid(1);   // the read above misses it, the insert fails, the catch then finds the row
var r502 = play(sid(1));
ok('a non-409 failure (502) on a song whose row IS there is still an error, not a replay: nothing logged, nothing broadcast', r502.status === 'threw' && /\(502\)/.test(r502.json.error) && DB.plays.length === nRace && DB.events.length === eRace, JSON.stringify(r502));
DB.unique = false; DB.hideOnce = sid(2);
var rNoIdx = play(sid(2));
ok('without the index (before 257) the same race logs the song twice: the hole 257 closes', !rNoIdx.json.replayed && DB.plays.filter(function (p) { return p.song_id === sid(2); }).length === 2, JSON.stringify(rNoIdx));

/* review-tue15-5l-7dec SHOULD S-B: the migration 257 FILE is the index modelled above (as test-cancel-confirm-450 reads 256).
   It never deletes: with any song already logged twice in one game the index is NOT created. */
var SQL257 = readFile('venueplay-backend/supabase/venueplay-257-music-plays-one-per-song.sql');
var SQL257code = SQL257.split('\n').filter(function (l) { return !/^\s*--/.test(l); }).join('\n');
ok('migration 257: the unique index on (game_id, song_id) is created ONLY in the else of the duplicate count (d > 0: NOT CREATED)',
   /select count\(\*\) into d from \(\s*select game_id, song_id from public\.vp_music_plays group by 1, 2 having count\(\*\) > 1\) x;\s*if d > 0 then\s*raise notice '257 NOT CREATED: [^']*', d;\s*else\s*create unique index if not exists vp_music_plays_one_per_song on public\.vp_music_plays \(game_id, song_id\);\s*end if;/.test(SQL257code) &&
   (SQL257code.match(/create unique index/gi) || []).length === 1);
ok('migration 257: no delete, truncate or drop outside comments; the staging guard, lock_timeout 3s and its reset are there',
   !/\b(delete|truncate|drop)\b/i.test(SQL257code) && /-- VP-STAGING-GUARD-END\nset lock_timeout = '3s';/.test(SQL257) && /\nreset lock_timeout;\n/.test(SQL257));

/* ------------------------------------------------------------ 2. the console's song list */
print('== the console: a played song asks "Play it again? It will not count as a new song." ==');
var listenerSrc = liftBlock(HOST, '$("songList").addEventListener("click", function(e){', 'musical host');
listenerSrc = listenerSrc.slice(listenerSrc.indexOf('function(e){'));
var LS = { played: [], asked: [], answer: true, busy: false };
var G2 = { status: 'running', played: {}, nowSong: null,
  songs: [{ song_id: sid(1), title: 'Love Story', previewUrl: 'a' }, { song_id: sid(2), title: 'Heads Will Roll', previewUrl: 'b' }, { song_id: sid(3), title: 'All I Need Is You', previewUrl: 'c' }] };
var tapFn = (new Function('$', 'G', 'curSongs', 'findSong', 'VP_HOLD', 'vpAsk', 'playSong', 'holdLabel', 'syncPlayBtn', 'SONG_HOLD_SECONDS', 'NO_CLIP_HOLD_SECONDS', 'SKIP_ASK_SECONDS',
  lift(HOST, 'songKey', 'musical host') + 'function normTitle(t){ return String(t||"").toLowerCase(); }\n return (' + listenerSrc + ');'))(
  function (id) { return { id: id, textContent: 'Play next song' }; }, G2,
  function () { return G2.songs; }, function () { return null; },
  { busy: function () { return LS.busy; }, hold: function () {} },
  function (q) { LS.asked.push(q); var a = LS.answer; return { then: function (f) { f(a); } }; },
  function (s) { LS.played.push(s.title); G2.played['id:' + s.song_id] = true; G2.nowSong = s; },
  function () { return ''; }, function () {}, 20, 1.2, 2);
function tap(i) { tapFn({ target: { closest: function () { return { getAttribute: function (a) { return a === 'data-i' ? String(i) : G2.songs[i].title; } }; } } }); }
tap(0);
ok('an unplayed song plays at once, no question', LS.played.join() === 'Love Story' && LS.asked.length === 0, JSON.stringify(LS));
tap(1); tap(2);
LS.played = []; LS.asked = []; LS.answer = false;
tap(0);
var Q = 'Play "Love Story" again? It will not count as a new song.';
ok('a played song asks first, in these words: ' + Q, LS.asked.length === 1 && LS.asked[0] === Q, JSON.stringify(LS.asked));
ok('Cancel: nothing plays', LS.played.length === 0);
LS.answer = true; LS.asked = [];
tap(0);
ok('OK: it plays again', LS.played.join() === 'Love Story' && LS.asked.length === 1);
LS.played = []; LS.asked = [];
tap(0);
ok('the song already on air: no question and nothing played', LS.played.length === 0 && LS.asked.length === 0);
LS.busy = true; LS.asked = [];
tap(1);
ok('inside the hold, a played song is asked about ONCE (the again question, not a second "Stop ... instead?")', LS.asked.length === 1 && LS.asked[0].indexOf('again? It will not count as a new song.') > 0 && LS.played.join() === 'Heads Will Roll', JSON.stringify(LS.asked));

/* ------------------------------------------------------------ 3. playSong on a replay */
print('== the console: playing a song again leaves the played list, the count and the cards alone ==');
var PS = { posts: [], sent: [] };
var G3 = { status: 'running', gameId: GID, played: {}, playedOrder: [], nowSong: null, hostNow: null, revealMode: 'instant', revealed: true, autoDaub: true };
var elem = function () { return { classList: { add: function () {}, remove: function () {} }, disabled: false, textContent: '' }; };
var psFn = (new Function('G', '$', 'apiPost', 'bcast', 'syncFlagBtn', 'armRevealMirror', 'saveMusic', 'noteIfAlone', 'resetClipUI', '_hostFade', 'hostStartClip', 'audio', 'prefetchNext', 'renderLive', 'syncPlayBtn', 'hostError',
  lift(HOST, 'songKey', 'musical host') + 'function normTitle(t){ return String(t||"").toLowerCase(); }\n' +
  lift(HOST, 'playedArray', 'musical host') + lift(HOST, 'playedIdArray', 'musical host') + lift(HOST, 'playedMsg', 'musical host') +
  lift(HOST, 'playSong', 'musical host') + lift(HOST, 'sendState', 'musical host') +
  'function touchGame(){} function playerCount(){ return 0; } function wallPrize(p){ return p; }\n return { playSong: playSong, sendState: sendState };'))(
  G3, elem, function (p, b) { PS.posts.push(p + ' ' + b.song_id); return { catch: function () {} }; },
  function (m) { PS.sent.push(m); }, function () {}, function () {}, function () {}, function () {}, function () {}, null, function () {},
  { pause: function () {}, removeAttribute: function () {} }, function () {}, function () {}, function () {}, function () {});
var S = [{ song_id: sid(1), title: 'Love Story', artist: 'Taylor Swift', previewUrl: 'a', artworkUrl: 'https://x/a.jpg' },
         { song_id: sid(2), title: 'Heads Will Roll', artist: 'Yeah Yeah Yeahs', previewUrl: 'b', artworkUrl: 'https://x/b.jpg' },
         { song_id: sid(3), title: 'All I Need Is You', artist: 'Guy Sebastian', previewUrl: 'c', artworkUrl: 'https://x/c.jpg' }];
psFn.playSong(S[0]); psFn.playSong(S[1]); psFn.playSong(S[2]);
PS.sent = []; PS.posts = [];
psFn.playSong(S[0]);
var pm = PS.sent.filter(function (m) { return m.t === 'played'; })[0];
ok('replay: the console\'s played list stays at 3, Love Story once', G3.playedOrder.length === 3 && G3.playedOrder.filter(function (p) { return p.title === 'Love Story'; }).length === 1);
ok('replay: the message to the TV and phones carries the same 3 played (no duplicate) and its own cover', pm && pm.played.join('|') === 'Love Story|Heads Will Roll|All I Need Is You' && pm.played_ids.length === 3 && pm.title === 'Love Story' && pm.artworkUrl === 'https://x/a.jpg', JSON.stringify(pm));
ok('replay: the Worker is still told (it is the one that refuses to log it twice)', PS.posts.join() === '/host/play ' + sid(1));

/* ------------------------------------------------------------ 4. the console says which song is on air */
print('== the console: its state message says which song is on air ==');
PS.sent = [];
psFn.sendState();
var st = PS.sent[0];
ok('state carries now = the replayed song, played still ends on the last NEW song', st && st.t === 'state' && st.now === 'Love Story' && st.played[st.played.length - 1] === 'All I Need Is You', JSON.stringify(st));

/* ------------------------------------------------------------ 5. the TV's state refresh */
print('== the TV: a state refresh keeps the replayed song up, with its cover and artist ==');
var branch = liftBlock(TV, 'if(m.t==="state"){', 'musical screen');
function runTv(msg, shown) {
  var els = {}; function $(id) { return els[id] || (els[id] = { id: id, textContent: id === 'tvNowTitle' ? shown : (id === 'tvNowArtist' ? 'artist of ' + shown : ''), innerHTML: '',
    classList: { add: function () {}, remove: function () {}, toggle: function () {} } }); }
  var art = [], T = { shown: shown };
  var f = new Function('m', '$', 'state', '_pendingSong', 'T', 'setArt', 'lastRevealMode', 'renderRun', 'showReady', 'cancelBackToAds', 'show', 'renderLobby', 'stopCelebrate', 'setListening',
    'var _shownTitle=T.shown, _songArt={}, _songArtist={}; (function(){' + branch + '})(); T.shown=_shownTitle;');   // a wall that knows no covers or artists
  f(msg, $, { phase: 'running', played: [] }, null, T, function (u) { art.push(u); }, function () { return 'instant'; },
    function () {}, function () {}, function () {}, function () {}, function () {}, function () {}, function () {});
  return { title: $('tvNowTitle').textContent, artist: $('tvNowArtist').textContent, art: art, shown: T.shown };
}
var played3 = ['Love Story', 'Heads Will Roll', 'All I Need Is You'];
var a = runTv({ t: 'state', active: true, played: played3, now: 'Love Story' }, 'Love Story');
ok('replayed Love Story on air, state says now=Love Story: the wall keeps Love Story, its artist and its cover', a.title === 'Love Story' && a.artist === 'artist of Love Story' && a.art.length === 0, JSON.stringify(a));
var b = runTv({ t: 'state', active: true, played: played3 }, 'Love Story');
ok('an older console (no now): the old behaviour, the last title with no cover (what Dean saw)', b.title === 'All I Need Is You' && b.artist === '' && b.art.join() === '', JSON.stringify(b));
var c2 = runTv({ t: 'state', active: true, played: played3, now: 'Not A Played Song' }, 'Love Story');
ok('a now that is not in the played list is not trusted: the last title, as before', c2.title === 'All I Need Is You');
var d = runTv({ t: 'state', active: true, played: played3, now: 'All I Need Is You' }, 'All I Need Is You');
ok('a normal night (now is the last song): nothing on the wall changes', d.title === 'All I Need Is You' && d.artist === 'artist of All I Need Is You' && d.art.length === 0, JSON.stringify(d));
var e = runTv({ t: 'state', active: true, played: played3, now: 'Heads Will Roll' }, 'Love Story');
ok('the TV showing a different song than the one on air: it moves to the song on air (now), not the last', e.title === 'Heads Will Roll' && e.shown === 'Heads Will Roll');

/* ------------------------------------------------------------ 6. Dean's video, end to end (INBOX 1206) */
/* "It wasn't called All I Need Is You": he played an EARLIER song again after a newer one, and the TV showed the last
   NEW song with a blank cover. Here the whole path runs on the shipped code: the Worker (handleHostPlay), the console
   (playSong, sendState, its 30-second heartbeat and its phone-join branch) and the TV (revealSong, doReveal, setArt and
   its played and state branches), every message the console sends handed to the TV as the page hands it. Songs A, B,
   C, Y play in order; B (in the played list, not last) is played again; the heartbeat fires; a phone joins; then a
   NEW song Z. The TV must show the song the room hears, its cover and its artist, at every step. */
print('== Dean\'s video: an earlier song X played again after a newer song Y, through the heartbeat and a phone join ==');
var SX = [{ song_id: sid(11), title: 'Love Story', artist: 'Taylor Swift', previewUrl: 'a', artworkUrl: 'https://x/a.jpg' },
          { song_id: sid(12), title: 'Heads Will Roll', artist: 'Yeah Yeah Yeahs', previewUrl: 'b', artworkUrl: 'https://x/b.jpg' },
          { song_id: sid(13), title: 'Mr Brightside', artist: 'The Killers', previewUrl: 'c', artworkUrl: 'https://x/c.jpg' },
          { song_id: sid(14), title: 'All I Need Is You', artist: 'Guy Sebastian', previewUrl: 'y', artworkUrl: 'https://x/y.jpg' },
          { song_id: sid(15), title: 'Dancing Queen', artist: 'ABBA', previewUrl: 'z', artworkUrl: 'https://x/z.jpg' }];
var A6 = SX[0], B6 = SX[1], Y6 = SX[3], Z6 = SX[4];

// The Worker, a fresh game log.
DB.plays = []; DB.events = []; DB.unique = false; DB.hideOnce = null; DB.force409 = false; DB.forceErr = 0;
var w6 = SX.slice(0, 4).map(function (s) { return play(s.song_id); });
ok('Worker: A, B, C, Y are seq 1-4, count 4, four plays, four broadcasts', w6.map(function (r) { return r.json.seq; }).join() === '1,2,3,4' && w6[3].json.played_count === 4 && DB.plays.length === 4 && DB.events.length === 4, JSON.stringify(w6.map(function (r) { return r.json; })));
var wB = play(B6.song_id);
ok('Worker: B played again after Y: replayed:true at B\'s first place (seq 2), count still 4, no new row, nothing broadcast', wB.status === 200 && wB.json.replayed === true && wB.json.seq === 2 && wB.json.played_count === 4 && DB.plays.length === 4 && DB.events.length === 4, JSON.stringify(wB));

// The console: the real playSong, sendState, heartbeat body and phone-join branch, one G.
var C6 = { sent: [] };
var G6 = { status: 'running', gameId: GID, played: {}, playedOrder: [], nowSong: null, hostNow: null, revealMode: 'instant', revealed: true, autoDaub: true, consoleId: 'c1', peak: 0 };
var hbSrc = liftBlock(HOST, 'setInterval(function(){\n    if(G.status === "lobby" || G.status === "running") sendState();', 'musical host');
hbSrc = hbSrc.slice(hbSrc.indexOf('function(){'));
var joinSrc = liftBlock(HOST, 'if(m.t==="join"){', 'musical host');
var con6 = (new Function('G', '$', 'apiPost', 'bcast', 'send', 'syncFlagBtn', 'armRevealMirror', 'saveMusic', 'noteIfAlone', 'resetClipUI', '_hostFade', 'hostStartClip', 'audio', 'prefetchNext', 'renderLive', 'syncPlayBtn', 'hostError',
  'rosterJoin', 'sendPlayers', 'renderJoinCounts',
  lift(HOST, 'songKey', 'musical host') + 'function normTitle(t){ return String(t||"").toLowerCase(); }\n' +
  lift(HOST, 'playedArray', 'musical host') + lift(HOST, 'playedIdArray', 'musical host') + lift(HOST, 'playedMsg', 'musical host') +
  lift(HOST, 'playSong', 'musical host') + lift(HOST, 'sendState', 'musical host') +
  'function touchGame(){} function playerCount(){ return 1; } function wallPrize(p){ return p; }\n' +
  'return { playSong: playSong, sendState: sendState, heartbeat: (' + hbSrc + '), onMsg: function(m){ ' + joinSrc + ' } };'))(
  G6, elem, function () { return { catch: function () {} }; },
  function (m) { C6.sent.push(m); }, function (m) { C6.sent.push(m); }, function () {}, function () {}, function () {}, function () {}, function () {}, null, function () {},
  { pause: function () {}, removeAttribute: function () {} }, function () {}, function () {}, function () {}, function () {},
  function () { return true; }, function () { C6.sent.push({ t: 'players', count: 1 }); }, function () {});

// The TV: the shipped reveal and the two branches of its message handler; everything around them is a stub.
function fakeEl(id) {
  var cls = {};
  return { id: id, textContent: '', innerHTML: '', src: '', removeAttribute: function (a) { if (a === 'src') this.src = ''; },
    classList: { add: function (c) { cls[c] = true; }, remove: function (c) { delete cls[c]; }, contains: function (c) { return !!cls[c]; },
                 toggle: function (c, on) { if (on === undefined) on = !cls[c]; if (on) cls[c] = true; else delete cls[c]; } } };
}
function makeTv() {
  var els = {}; function $(id) { return els[id] || (els[id] = fakeEl(id)); }
  var clips = [];
  var tv = (new Function('$', 'clips',
    'var VP_DEMO=false, revealTimer=null, _pendingSong=null, _revealMode="legacy", _shownTitle="", _songArt={}, _songArtist={};\n' +
    'var state={ phase:"lobby", played:[], hostSeen:false, winner:null };\n' +
    'function setTimeout(){ return 0; } function clearTimeout(){}\n' +
    'function show(){} function setListening(){} function renderRun(){} function renderBoard(){} function logoShow(){} function logoHide(){}\n' +
    'function showReady(){} function stopCelebrate(){} function cancelBackToAds(){} function renderLobby(){} function playClip(u){ clips.push(u); }\n' +
    lift(TV, 'noteArt', 'musical screen') + lift(TV, 'setArt', 'musical screen') + lift(TV, 'lastRevealMode', 'musical screen') +
    lift(TV, 'doReveal', 'musical screen') + lift(TV, 'revealSong', 'musical screen') +
    'function onMsg(m){ ' + liftBlock(TV, 'if(m.t==="state"){', 'musical screen') + '\n else ' + liftBlock(TV, 'if(m.t==="played"){', 'musical screen') + ' }\n' +
    'return { onMsg: onMsg, state: state };'))($, clips);
  return { onMsg: tv.onMsg, state: tv.state, clips: clips,
    wall: function () { var img = $('tvNowArt');
      return { title: $('tvNowTitle').textContent, artist: $('tvNowArtist').textContent, cover: img.classList.contains('hidden') ? '' : img.src,
               strip: tv.state.played.join('|'), count: tv.state.played.length }; } };
}
var TV6 = makeTv();
function deliver(tvs) { var out = C6.sent; C6.sent = []; out.forEach(function (m) { tvs.forEach(function (t) { t.onMsg(m); }); }); return out; }
function on(w, s) { return w.title === s.title && w.artist === s.artist && w.cover === s.artworkUrl; }
var STRIP4 = 'Love Story|Heads Will Roll|Mr Brightside|All I Need Is You';

SX.slice(0, 4).forEach(function (s) { con6.playSong(s); deliver([TV6]); });
var w0 = TV6.wall();
ok('TV after A, B, C, Y: Y up with its cover and artist, strip A B C Y, count 4', on(w0, Y6) && w0.strip === STRIP4 && w0.count === 4, JSON.stringify(w0));

con6.playSong(B6);
var sentB = deliver([TV6]);
var pB = sentB.filter(function (m) { return m.t === 'played'; })[0];
ok('console: playing B again sends B (title, artist, cover) with the same 4 played', pB && pB.title === B6.title && pB.artist === B6.artist && pB.artworkUrl === B6.artworkUrl && pB.played.join('|') === STRIP4, JSON.stringify(pB));
var w1 = TV6.wall();
ok('TV right after B is played again: B, B\'s cover, B\'s artist; strip and count unchanged', on(w1, B6) && w1.strip === STRIP4 && w1.count === 4, JSON.stringify(w1));

con6.heartbeat();
var sentHb = deliver([TV6]);
var stHb = sentHb.filter(function (m) { return m.t === 'state'; })[0];
ok('console heartbeat (30 s): its state names B as now, played still ends on Y', stHb && stHb.now === B6.title && stHb.played[stHb.played.length - 1] === Y6.title && stHb.active === true, JSON.stringify(stHb));
var w2 = TV6.wall();
ok('TV after the heartbeat: still B with B\'s cover and artist (not Y, not a blank cover); strip and count unchanged', on(w2, B6) && w2.strip === STRIP4 && w2.count === 4, JSON.stringify(w2));

con6.onMsg({ t: 'join', player_id: 'p-new', name: 'Late phone' });
var sentJoin = deliver([TV6]);
var stJoin = sentJoin.filter(function (m) { return m.t === 'state'; })[0];
ok('a phone joins: the console sends a state naming B as now', stJoin && stJoin.now === B6.title, JSON.stringify(sentJoin));
var w3 = TV6.wall();
ok('TV after the phone joins: still B with B\'s cover and artist; strip and count unchanged', on(w3, B6) && w3.strip === STRIP4 && w3.count === 4, JSON.stringify(w3));
con6.heartbeat(); deliver([TV6]);
ok('TV after a second heartbeat: still B, cover and artist', on(TV6.wall(), B6), JSON.stringify(TV6.wall()));

var wZ = play(Z6.song_id);
ok('Worker: the NEW song Z after the replay is seq 5, count 5, one new row, one broadcast', wZ.json.seq === 5 && wZ.json.played_count === 5 && !wZ.json.replayed && DB.plays.length === 5 && DB.events.length === 5, JSON.stringify(wZ.json));
con6.playSong(Z6); deliver([TV6]);
var w4 = TV6.wall();
ok('TV after the new song Z: Z with its cover and artist, strip A B C Y Z, count 5', on(w4, Z6) && w4.strip === STRIP4 + '|Dancing Queen' && w4.count === 5, JSON.stringify(w4));
con6.heartbeat(); deliver([TV6]);
var w5 = TV6.wall();
ok('TV after the heartbeat that follows Z: Z, cover and artist; count 5', on(w5, Z6) && w5.count === 5, JSON.stringify(w5));
ok('the room heard each song once from the TV, and B a second time (a replay is a fresh play, not a re-sync)', TV6.clips.join() === 'a,b,c,y,b,z', JSON.stringify(TV6.clips));


/* The TV that MISSED the replay message (a dropped broadcast, a second wall that came back between): the heartbeat is
   the first it hears of B. It moves to B (the fix for 1201), and it must put B's cover and artist up with it from what
   it was told when B first played, not a blank cover and no artist (review N1; Dean: "X's title AND cover"). */
var TVm = makeTv();
C6.sent = [];
G6.played = {}; G6.playedOrder = []; G6.nowSong = null;
SX.slice(0, 4).forEach(function (s) { con6.playSong(s); deliver([TV6, TVm]); });
con6.playSong(B6); C6.sent = [];   // B's played message never reaches this wall
var wm0 = TVm.wall();
ok('the wall that missed the replay message still shows Y (it has heard nothing else)', on(wm0, Y6), JSON.stringify(wm0));
con6.heartbeat(); deliver([TVm]);
var wm1 = TVm.wall();
ok('the heartbeat moves it to B, WITH B\'s cover and B\'s artist (what it was told when B first played)', on(wm1, B6) && wm1.strip === STRIP4 && wm1.count === 4, JSON.stringify(wm1));
con6.onMsg({ t: 'join', player_id: 'p-2', name: 'Another phone' }); deliver([TVm]);
ok('and a phone joining after that leaves B, its cover and artist up', on(TVm.wall(), B6), JSON.stringify(TVm.wall()));
var TVr = makeTv();
TVr.onMsg({ t: 'state', active: true, played: STRIP4.split('|'), now: B6.title });
var wr = TVr.wall();
ok('a TV reloaded mid-replay (it knows no covers yet): B\'s title, the logo tile, no stale artist', wr.title === B6.title && wr.cover === '' && wr.artist === '', JSON.stringify(wr));

print('');
if (bad) { print(bad + ' OF ' + ran + ' CHECKS FAILED'); throw new Error(bad + ' failed'); }
print('ALL ' + ran + ' CHECKS PASSED');
