/* THE SONGS DEALT ARE THE PLAYLIST THE HOST STARTED WITH (Dean, live play on The Mini Bar, 12 Nov 2026, INBOX 282.3).
   RUN, not read.

   The console showed Pub Classics (well-known songs only) and the room was dealt Mafumafu "Onnanoko Ni Naritai",
   Stiff Little Fingers and the Clancy Brothers' "The Castle of Dromore": songs in NO playlist, from the 6,740 song
   full library. The Worker's ensureMusicPlaylist reused ANY playlist of the venue with the same title and the same
   song count. Every game draws a fresh 60 from its theme, so an older "Pub Classics" of 60 (or one stored under a
   stale name) came back in place of the 60 the host had just drawn, and Surprise Mix was the same 60 every night.

   Fixed: a reuse must hold exactly the same songs, and a guard at deal time checks that every song dealt is one
   the host started with (logged to vp_admin_audit as musical_playlist_mismatch, and the host's own set is dealt).

   Drives the REAL shipped Worker (venueplay-game.js) through tools/rig-game-worker.js.

   Run: jsc tools/test-musical-dealt-set.js   (from the repo root) */
load('tools/rig-game-worker.js');

var SESSION = '33333333-3333-4333-8333-333333333333';
var OLD_PL = '77777777-7777-4777-8777-777777777777';
function songs(n, tag, from){ var a=[]; for(var i=from||1;i<(from||1)+n;i++) a.push({ title:(tag||'Song')+' '+i, artist:(tag||'Song')+' Band '+i }); return a; }
var STRAYS = [{ title:'Onnanoko Ni Naritai', artist:'Mafumafu' }, { title:'Alternative Ulster', artist:'Stiff Little Fingers' },
              { title:'The Castle of Dromore', artist:'The Clancy Brothers & Tommy Makem' }];
function reset(){
  DB = { vp_sessions:[{ id:SESSION, venue_id:VENUE, join_code:'ABCDEF', status:'lobby', plan_cap_at_start:0, paper:null }],
         vp_venues:[{ id:VENUE, name:'The Mini Bar', status:'active', created_at:'2026-01-01T00:00:00Z' }],
         vp_players:[{ id:'88888888-8888-4888-8888-888888888801', session_id:SESSION, device_id:'phone-dean', kicked:false }],
         vp_games:[], vp_cards:[], vp_claims:[], vp_music_games:[], vp_music_plays:[],
         vp_playlists:[], vp_playlist_songs:[], vp_admin_audit:[], vp_venue_settings:[], vp_bingo_games:[] };
}
/* An older "Pub Classics" of 60 at this venue, stored on an earlier night: 57 full-library songs and the three Dean
   heard. Same title, same count: the old reuse rule took it. */
function seedOldPubClassics(){
  DB.vp_playlists.push({ id:OLD_PL, owner_venue_id:VENUE, title:'Pub Classics', song_count:60, created_at:'2026-11-11T08:00:00Z' });
  var rows = songs(57, 'Library').concat(STRAYS);
  rows.forEach(function(s, i){ DB.vp_playlist_songs.push({ id:'99999999-9999-4999-8999-1'+('0000000000'+i).slice(-11), playlist_id:OLD_PL, seq:i+1, title:s.title, artist:s.artist }); });
}
venueInFreeMonth = async function(){ return false; };
checkWeeklyFormatLimit = async function(){ return null; };
stampWeeklyFormat = async function(){};
async function call(fn, body){ BODY = body; try { return await fn({}, ENV, json); } catch(e){ return { status: e.status || 500, body: { error: String(e.message || e) } }; } }
function start(name, set){ return call(handleHostGame, { session_id:SESSION, format:'musical', pattern:'one', prize:'Meat tray', paper_count:0, playlist:{ name:name, songs:set } }); }
function key(s){ return String(s.title).toLowerCase() + '|' + String(s.artist).toLowerCase(); }
function inside(list, set){ var k={}; set.forEach(function(s){ k[key(s)]=true; }); return list.every(function(s){ return k[key(s)]; }); }
function cardTitles(){ var t=[]; DB.vp_cards.forEach(function(c){ (c.cells||[]).forEach(function(x){ if(x && x.title) t.push(x.title); }); }); return t; }

(async function(){
  print('\nthe venue already has an older "Pub Classics" of 60 with other songs in it');
  reset(); seedOldPubClassics();
  var pub = songs(60, 'Pub');
  var r = await start('Pub Classics', pub);
  show('CONTROL: the game starts', r.status === 200 && r.body && r.body.game_id, JSON.stringify(r.body).slice(0, 160));
  var dealt = (r.body.songs || []).map(function(s){ return { title:s.title, artist:s.artist }; });
  show('every song the console is handed back is one the host started with (Pub Classics)', dealt.length === 60 && inside(dealt, pub),
       dealt.filter(function(s){ return !inside([s], pub); }).slice(0, 3).map(function(s){ return s.title + ' / ' + s.artist; }).join(', '));
  var titles = cardTitles(), pubTitles = {}; pub.forEach(function(s){ pubTitles[s.title] = true; });
  show('every square on every dealt card is a Pub Classics song: no Mafumafu, no Stiff Little Fingers, no Clancy Brothers',
       titles.length > 0 && titles.every(function(t){ return pubTitles[t]; }), titles.filter(function(t){ return !pubTitles[t]; }).slice(0, 3).join(', '));
  show('the game is NOT played off the older playlist', !DB.vp_games.some(function(g){ return g.config && g.config.playlist_id === OLD_PL; }));
  show('from_paper is false (no printed cards): the console keeps the playlist it showed', r.body.from_paper === false, String(r.body.from_paper));
  show('the stored playlist was right first time: the deal-time guard had nothing to catch (no mismatch logged)', !DB.vp_admin_audit.some(function(a){ return a.action === 'musical_playlist_mismatch'; }), JSON.stringify(DB.vp_admin_audit).slice(0, 160));

  print('\nSurprise Mix twice: two draws, two sets');
  reset();
  var s1 = songs(60, 'Mix', 1), s2 = songs(60, 'Mix', 200);
  await start('Surprise Mix', s1);
  r = await start('Surprise Mix', s2);
  dealt = (r.body.songs || []).map(function(s){ return { title:s.title, artist:s.artist }; });
  show('the second Surprise Mix plays its own 60, not the first game\'s', r.status === 200 && dealt.length === 60 && inside(dealt, s2), dealt.slice(0, 2).map(function(s){ return s.title; }).join(', '));

  print('\nthe SAME set again is reused, not stored twice');
  reset();
  var same = songs(60, 'Same');
  await start('80s Anthems', same);
  var n1 = DB.vp_playlists.length;
  r = await start('80s Anthems', same.slice().reverse());
  show('the same 60 (in any order) reuses the stored playlist', r.status === 200 && DB.vp_playlists.length === n1, n1 + ' -> ' + DB.vp_playlists.length);

  print('\nTHE GUARD: a stored playlist that is not the set the host sent is never dealt');
  reset(); seedOldPubClassics();
  var realEnsure = ensureMusicPlaylist;
  ensureMusicPlaylist = async function(env, venueId, name, list, opts){ if(opts && opts.fresh) return realEnsure(env, venueId, name, list, opts); return OLD_PL; };   // a reuse that went wrong
  pub = songs(60, 'Pub');
  r = await start('Pub Classics', pub);
  ensureMusicPlaylist = realEnsure;
  dealt = (r.body.songs || []).map(function(s){ return { title:s.title, artist:s.artist }; });
  show('the game still starts, dealt from the host\'s own songs', r.status === 200 && dealt.length === 60 && inside(dealt, pub), JSON.stringify(r.body).slice(0, 160));
  var audit = DB.vp_admin_audit.filter(function(a){ return a.action === 'musical_playlist_mismatch'; });
  show('and the mismatch is logged for HQ (musical_playlist_mismatch, naming the stray songs)', audit.length === 1 && audit[0].detail && Array.isArray(audit[0].detail.strays) && audit[0].detail.strays.length > 0 && audit[0].detail.asked === 60, JSON.stringify(audit).slice(0, 200));

  print('\nprinted cards: the game plays the printed set and SAYS so');
  reset();
  await call(handlePaperPrint, { session_id:SESSION, kind:'musical', count:2, playlist:{ name:'80s Anthems', songs:songs(60, 'Eighties') } });
  r = await start('Pub Classics', songs(60, 'Pub'));
  show('the response says the songs come from the printed cards (from_paper) and names that playlist', r.body.from_paper === true && r.body.playlist_name === '80s Anthems', JSON.stringify({ f:r.body.from_paper, n:r.body.playlist_name }));

  /* THE PRIZE IS 48 CHARACTERS AT MOST (Dean: 48-character prize cap; review-games-tree-7dec SHOULD 1: the TV cut a long
     prize with "..."), CUT BACK TO THE LAST WHOLE WORD (main 1182 (1), 7 Dec: never mid-word, no "..."). The real Worker's
     musicalPrizeCap, at game start, carry on (/host/game/pattern) and the snapshot read. */
  print('\nTHE PRIZE CAP: 48 characters, cut back to the last whole word, stored and read back');
  function cps(x){ return Array.from(String(x)).length; }
  function loneSurrogate(x){ return /[\ud800-\udbff](?![\udc00-\udfff])|(^|[^\ud800-\udbff])[\udc00-\udfff]/.test(String(x)); }
  function rep(x, n){ var o=''; while(o.length<n) o+=x; return o.slice(0, n); }
  async function startP(prize){ reset(); var b = { session_id:SESSION, format:'musical', pattern:'one', paper_count:0, playlist:{ name:'Pub Classics', songs:songs(60, 'Pub') } }; if (prize !== undefined) b.prize = prize; var r0 = await call(handleHostGame, b); var g = DB.vp_games[DB.vp_games.length - 1]; return { r:r0, g:g, prize: g && g.config ? g.config.prize : undefined }; }
  var P200 = rep('Meat tray, a $50 bar tab and a slab for the winners table ', 200);
  var s1 = await startP(P200);
  var P200CUT = 'Meat tray, a $50 bar tab and a slab';   // the whole words that fit in 48 ("winne" is never kept)
  show('a 200-character prize is stored as its whole words that fit in 48', s1.r.status === 200 && s1.prize === P200CUT && cps(s1.prize) <= 48, JSON.stringify(s1.prize));
  var A48 = rep('A', 48), B49 = rep('B', 49);
  show('exactly 48 characters is stored exactly as typed', (await startP(A48)).prize === A48);
  show('49 letters, one word (no whole word fits), is cut to 48', (await startP(B49)).prize === rep('B', 48));
  show('49 characters with a space at 40 is cut at the space', (await startP(rep('a', 40) + ' ' + rep('b', 8))).prize === rep('a', 40));
  show('a 60-letter word is cut hard at 48 (there is no whole word to keep)', (await startP(rep('W', 60))).prize === rep('W', 48));
  var cm = (await startP('Meat tray and a $50 bar tab for the winners, sponsored')).prize;
  show('the 48th character mid-word with a comma before: back to the word, the comma dropped', cm === 'Meat tray and a $50 bar tab for the winners', JSON.stringify(cm));
  var dp = (await startP('Meat tray and a slab of beer, ; : / + ( [ \u2014 supercalifragilistic')).prize;
  show('dangling , ; : / + ( [ and dashes at the end are dropped', dp === 'Meat tray and a slab of beer', JSON.stringify(dp));
  var cap1 = (await startP('MEAT TRAY, A FIFTY DOLLAR BAR TAB AND A SLAB OF BEER')).prize;
  show('ALL CAPS over 48 is cut the same way', cap1 === 'MEAT TRAY, A FIFTY DOLLAR BAR TAB AND A SLAB', JSON.stringify(cap1));
  var ws = (await startP('Meat\ttray\r\n\u00a0and\u00a0a\u00a0bar\u00a0tab\u00a0for\u00a0the\u00a0winner\u00a0of\u00a0round\u00a0one')).prize;
  show('tabs, Windows new lines and no-break spaces are squeezed and are word breaks', ws === 'Meat tray and a bar tab for the winner of round', JSON.stringify(ws));
  var em = (await startP('Meat tray and a slab of beer for the winner 🍺🍺🍺🍺 tonight')).prize;
  show('a space right after character 48 keeps all 48, the emoji whole', em === 'Meat tray and a slab of beer for the winner 🍺🍺🍺🍺' && !loneSurrogate(em), JSON.stringify(em));
  var E49 = rep('x', 47) + '🍺🍺';   // 47 letters and two beer mugs: 49 characters, 51 UTF-16 units
  var e1 = (await startP(E49)).prize;
  show('an emoji at the cut is kept whole, never half a surrogate pair (48 characters: 47 letters and one mug)', e1 === rep('x', 47) + '🍺' && !loneSurrogate(e1), JSON.stringify(e1));
  var E48 = rep('y', 46) + '🍺🍺';   // 48 characters but 50 UTF-16 units: a .slice(0, 48) would have split the mug
  show('48 characters that are 50 UTF-16 units (two emoji) are not cut at all', (await startP(E48)).prize === E48);
  var Z = rep('z', 46) + '👨‍👩';   // a joined pair cut after the joiner: the dangling joiner goes
  var z1 = (await startP(Z)).prize;
  show('a cut that lands just after an emoji joiner drops the dangling joiner', z1 === rep('z', 46) + '👨' && !loneSurrogate(z1), JSON.stringify(z1));
  show('spaces round a prize are trimmed: "   Meat tray   " is stored "Meat tray"', (await startP('   Meat tray   ')).prize === 'Meat tray');
  show('a cut that lands on a space is trimmed (47 letters, not 47 and a space)', (await startP(rep('a', 47) + ' bbbb')).prize === rep('a', 47));
  show('a long prize padded with spaces is squeezed, not cut: "Meat" + 60 spaces + "tray" is "Meat tray"', (await startP('Meat' + rep(' ', 60) + 'tray')).prize === 'Meat tray');
  show('an empty prize stores no prize (as before)', (await startP('')).prize === undefined && (await startP()).prize === undefined);
  show('a prize of only spaces stores no prize', (await startP('      ')).prize === undefined);
  show('"No prize" is stored exactly: the no-prize words are short and pass untouched', (await startP('No prize')).prize === 'No prize' && (await startP('No prize this round')).prize === 'No prize this round');
  var NP1 = 'No prize this round' + rep(' ', 60) + 'meat tray next';
  var np1 = (await startP(NP1)).prize;
  show('a 48+ character "No prize ..." is still a prize: spaces squeezed, never cut down to "No prize this round"', np1 === 'No prize this round meat tray next', JSON.stringify(np1));
  var NP2 = 'No prize this round, next round a meat tray and a bottle of red';
  var np2 = (await startP(NP2)).prize;
  show('a long "No prize this round, next round ..." is cut back to its last whole word and is still a prize', np2 === 'No prize this round, next round a meat tray' && np2.toLowerCase() !== 'no prize this round', JSON.stringify(np2));
  var np3 = (await startP('No prize this round, ' + rep('z', 60))).prize;
  show('"No prize this round, " + a long word, which the word cut would make "No prize this round", keeps 48 (never a no-prize word)', np3 === 'No prize this round, ' + rep('z', 27), JSON.stringify(np3));
  // review-prizecap-4-7dec S1: a whole word that ends exactly at character 48, then punctuation, is kept (the mark is not)
  var W48 = 'Meat tray and a fifty dollar bar tab for winners';   // exactly 48 characters
  var s1c = [',', '.', '!', ')', ':', ';', '?', ']'], s1g = [];
  for (var si = 0; si < s1c.length; si++) { var sp1 = (await startP(W48 + s1c[si] + ' plus more')).prize; if (sp1 !== W48) s1g.push(s1c[si] + ' -> ' + JSON.stringify(sp1)); }
  show('S1: "' + W48 + '" + , . ! ) : ; ? or ] + " plus more" is stored "... for winners" at start (the word ending at 48 kept, the mark dropped)', W48.length === 48 && s1g.length === 0, s1g.join(' | '));
  var wu = (await startP(W48 + '-up and more')).prize, d12 = (await startP('Meat tray and a fifty dollar bar tabs plus a $12.50 voucher')).prize;
  show('S1: "winners-up" across the cut is stored "... bar tab" (never "winners"), and "$12.50" across the cut is never "$12"', wu === 'Meat tray and a fifty dollar bar tab' && d12 === 'Meat tray and a fifty dollar bar tabs', JSON.stringify([wu, d12]));
  // main 1192 (v5 cut): dangling small words after the whole-word cut go too; REAL-NIGHT-TUE8-7dec.md step 12's prize
  var st12 = (await startP('Meat tray, a $50 bar tab and a slab for the winners table and a voucher for the bistro')).prize, sm2 = (await startP('Meat tray and a fifty dollar bar tab plus & the winners of it')).prize;
  show('SMALL: step 12\'s prize is stored "Meat tray, a $50 bar tab and a slab" (no dangling "for the"), and "plus & the" all go', st12 === 'Meat tray, a $50 bar tab and a slab' && sm2 === 'Meat tray and a fifty dollar bar tab', JSON.stringify([st12, sm2]));
  var WSRC = readFile('venueplay-backend/worker/venueplay-game.js'), hsm = WSRC.slice(WSRC.indexOf('async function hostStartMusical'), WSRC.indexOf('/* ------------------------------ RAFFLE: start a game'));
  show('the game.started event the phones and TV hear is built from the stored (cut) prize, never the raw one', /config\.prize = musicalPrizeCap\(b\.prize\)/.test(hsm) && /'game\.started', \{[\s\S]*?prize: config\.prize \|\| null/.test(hsm) && !/prize: b\.prize/.test(hsm));

  // carry on to the next pattern: the new prize is cut the same way
  var c0 = await startP('Meat tray'), gid = c0.g.id;
  BODY = { game_id: gid, pattern: 'full', prize: P200 };
  var cr = await handleMusicPattern({}, ENV, json);
  var gNow = DB.vp_games.filter(function(g){ return g.id === gid; })[0];
  show('carry on with a 200-character prize stores and answers its whole words that fit in 48', cr.status === 200 && gNow.config.prize === P200CUT && cr.body.prize === gNow.config.prize, JSON.stringify(cr.body));
  BODY = { game_id: gid, pattern: 'full', prize: '   ' };
  cr = await handleMusicPattern({}, ENV, json);
  gNow = DB.vp_games.filter(function(g){ return g.id === gid; })[0];
  show('carry on with an empty prize keeps the prize already playing (as before)', gNow.config.prize === P200CUT, JSON.stringify(gNow.config.prize));
  BODY = { game_id: gid, pattern: 'full', prize: 'No prize' };
  cr = await handleMusicPattern({}, ENV, json);
  show('carry on with "No prize" stores "No prize" exactly', DB.vp_games.filter(function(g){ return g.id === gid; })[0].config.prize === 'No prize');
  BODY = { game_id: gid, pattern: 'full', prize: 'No prize, ' + rep('y', 60) };
  cr = await handleMusicPattern({}, ENV, json);
  show('carry on with "No prize, " + a long word keeps 48, never "No prize"', DB.vp_games.filter(function(g){ return g.id === gid; })[0].config.prize === 'No prize, ' + rep('y', 38), JSON.stringify(cr.body));
  BODY = { game_id: gid, pattern: 'full', prize: W48 + '! plus more' };
  cr = await handleMusicPattern({}, ENV, json);
  show('S1: carry on with "... for winners! plus more" stores and answers "... for winners"', cr.status === 200 && DB.vp_games.filter(function(g){ return g.id === gid; })[0].config.prize === W48 && cr.body.prize === W48, JSON.stringify(cr.body));

  // a prize stored BEFORE the cap (120 characters): kept in the database, read back cut, so the TV never shows "..."
  var o0 = await startP('Meat tray'), OLD = rep('Old long prize from before the cap ', 120);
  o0.g.config.prize = OLD;
  var sn = await getPublicSnapshot(ENV, SESSION);
  show('an old stored 120-character prize reads back cut to its whole words in 48 on the snapshot (a reloaded phone or console)', sn && sn.game && sn.game.prize === 'Old long prize from before the cap Old long' && cps(sn.game.prize) <= 48, JSON.stringify(sn && sn.game && sn.game.prize));
  show('and the stored row is left as it was (read is never a write)', o0.g.config.prize === OLD);
  o0.g.config.prize = W48 + ', plus more and a bottle of red for the table'; sn = await getPublicSnapshot(ENV, SESSION);
  show('S1: an old stored "... for winners, plus more ..." reads back "... for winners" on the snapshot', sn && sn.game && sn.game.prize === W48, JSON.stringify(sn && sn.game && sn.game.prize));
  o0.g.config.prize = 'Meat tray'; sn = await getPublicSnapshot(ENV, SESSION);
  show('CONTROL: a short stored prize reads back exactly', sn.game.prize === 'Meat tray');
  delete o0.g.config.prize; sn = await getPublicSnapshot(ENV, SESSION);
  show('CONTROL: no stored prize reads back as null (as before)', sn.game.prize === null, JSON.stringify(sn.game.prize));

  print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
  if (bad) throw new Error(bad + ' musical dealt-set checks failed');
})().catch(function(e){ print('CRASH ' + (e && e.stack || e)); throw e; });
