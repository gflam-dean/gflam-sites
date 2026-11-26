/* DATE OF BIRTH IN THE TWO PYTHON RETENTION TOOLS (Jobs 529, review S3/S4). SOURCE-LEVEL ONLY: neither tool is run (the purge
   tool writes to the database, the checker reads it). Each check reads the shipped file and pins the lines that matter, scoped
   to the statement they sit in.
   Run from the repo root:  jsc tools/test-dob-tools-source.js */
var ran = 0, bad = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (c || !extra ? '' : '   -> ' + extra)); if (!c) bad++; }
var pg = readFile('venueplay-backend/tools/purge-closed-player-data.py');
var ck = readFile('venueplay-backend/tools/check-player-retention.py');
print('THE MANUAL CLOSED-VENUE PURGE BLANKS THE DATE (not run: it writes)');
show('it names the column once, as DOB_FIELD', /^DOB_FIELD = 'date_of_birth'/m.test(pg));
show('it reads the date with the players, and again WITHOUT it when the column is missing (before 229)', /select=%s,%s' % \(inlist\(sids\), sel, DOB_FIELD\)/.test(pg) && /if sids and not out\['has_dob'\]:\s*\n\s*out\['players'\] = sb\('GET', 'vp_players\?session_id=in\.%s&select=%s' % \(inlist\(sids\), sel\)\)/.test(pg));
show('a row that holds only a date still counts as identifiable (it is then blanked)', /def identifiable\(players\):\s*\n\s*return \[p for p in players if any\(p\.get\(f\) for f in PLAYER_FIELDS \+ \(DOB_FIELD,\)\)\]/.test(pg));
show('the blanking patch adds the date only when the column exists', /\{f: None for f in PLAYER_FIELDS \+ \(\(DOB_FIELD,\) if d\.get\('has_dob'\) else \(\)\)\}/.test(pg));
print('THE RETENTION CHECKER COUNTS A HELD DATE AND NEVER READS A BROKEN ANSWER AS NOTHING HELD');
show('an answer that is not a list stops the checker (a broken key must not read as "nothing held")', /if not isinstance\(probe, list\):\s*\n[^\n]*\n\s*die\('could not read vp_players\.date_of_birth/.test(ck));
show('ONLY the missing-column answer (42703 / PGRST204 / "does not exist") is skipped', /\('42703', 'PGRST204'\)/.test(ck) && /'does not exist' in str\(probe\.get\('message', ''\)\)/.test(ck));
show('rows with a date are counted per closed venue, once (a row that still holds a name is not counted twice)', /vp_players\?date_of_birth=not\.is\.null&select=id,session_id/.test(ck) && /if pl\.get\('id'\) in named_ids:\s*\n\s*continue/.test(ck));
print('');
print(bad ? 'FAILED ' + bad + ' of ' + ran : 'ALL ' + ran + ' CHECKS PASSED');
if (bad) throw new Error('dob tools source: ' + bad);
