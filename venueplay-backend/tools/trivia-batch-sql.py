#!/usr/bin/env python3
"""A trivia batch as ONE paste for the Supabase SQL editor (Jobs row 344, 20 Dec 2026).

    python3 venueplay-backend/tools/trivia-batch-sql.py <batch.json>      prints the SQL; writes nothing

Does in SQL what venueplay-backend/add-trivia.py does over REST with the service key, so the load needs no key in a
Terminal: each question goes into its theme's library set (trivia_themes.theme, the same map), seq continues after
the set's highest, question_count goes up by what was added, and a missing theme set is made (library, no owner,
active). Two differences, both on purpose:
  - a question whose words (trimmed, spaces collapsed, lower case) are already in ANY library set is skipped by the
    database itself, so the paste is safe to run twice; add-trivia.py only checked the master JSON
  - options are kept in the batch's own order: a fact-checked batch is written 25/25/25/25 across A to D
    (check-trivia.py), and add-trivia.py's shuffle exists for batches that put every answer first
It refuses, changing nothing, if one theme has two library sets (add-trivia.py would pick one silently).
No network, no database: this only prints text. tools/trivia-batch-sql.test.py pins the output.
"""
import io, json, os, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from trivia_themes import theme  # noqa: E402

Q = '$vpq$'


def dq(s):
    s = str(s)
    if Q in s:
        sys.exit('refused: a text contains ' + Q)
    return Q + s + Q


def main(argv):
    if len(argv) != 2 or argv[1].startswith('-'):
        sys.exit('usage: python3 venueplay-backend/tools/trivia-batch-sql.py <batch.json>')
    path = argv[1]
    d = json.load(io.open(path, encoding='utf-8'))
    qs = d if isinstance(d, list) else d.get('questions', [])
    rows = []
    for i, q in enumerate(qs, 1):
        ci = q.get('correctIndex', q.get('correct_index'))
        o = q.get('options')
        if not (isinstance(o, list) and len(o) == 4 and isinstance(ci, int) and 0 <= ci <= 3 and q.get('question')):
            sys.exit('refused: question %d is not four options with a right answer' % i)
        diff = q.get('difficulty') if q.get('difficulty') in ('easy', 'medium', 'hard') else 'medium'
        opts = json.dumps(o, ensure_ascii=False).replace("'", "''")
        rows.append("(%d, %s, %s, '%s'::jsonb, %d, %s, '%s')" % (
            i, dq(theme(q.get('category'))), dq(q['question']), opts, ci, dq(q.get('category') or theme(q.get('category'))), diff))
    name = os.path.basename(path)
    out = []
    w = out.append
    w('-- =====================================================================')
    w('-- Trivia bank load: %s (%d questions), Jobs row 344' % (name, len(rows)))
    w('-- ---------------------------------------------------------------------')
    w('-- Made by venueplay-backend/tools/trivia-batch-sql.py from the batch file. Do not edit by hand:')
    w('-- tools/trivia-batch-sql.test.py checks this file is exactly what the tool prints.')
    w('-- WHAT. Appends each question to its theme\'s LIBRARY set (the add-trivia.py theme map), seq after the set\'s')
    w('-- highest, and raises that set\'s question_count by what was really added. Words, options, right answer,')
    w('-- fine category and difficulty are the fact-checked batch, unchanged.')
    w('-- SAFE TWICE. A question already in any library set (same words, spaces and case aside) is skipped.')
    w('-- REFUSES, nothing changed, if a theme has two library sets.')
    w('-- WHO. Dean pastes the whole file into the LIVE Supabase SQL editor and presses Run. The last result is the')
    w('-- read-back: per theme, how many of these questions are now in the library (expect the batch total).')
    w('-- NOT RUN: not on TEST, not on LIVE (written 20 Dec 2026).')
    w('-- AFTER IT RUNS (one commit, as e151a98d4 did on 26 Oct): git mv the batch json to data/generated/loaded/,')
    w('-- append its questions to data/trivia-library.json, and raise venueplay/data/trivia-count.json by the')
    w('-- number added. Do NOT also run add-trivia.py on this batch.')
    w('-- =====================================================================')
    w('drop table if exists pg_temp.vp_trivia_batch;')
    w('create temp table vp_trivia_batch (ord int primary key, theme text not null, question text not null,')
    w('  options jsonb not null, correct_index int not null, category text, difficulty text);')
    w('insert into vp_trivia_batch (ord, theme, question, options, correct_index, category, difficulty) values')
    w(',\n'.join(rows) + ';')
    w('')
    w('begin;')
    w('')
    w('do $chk$')
    w('declare t text;')
    w('begin')
    w('  select b.theme into t from (select distinct theme from vp_trivia_batch) b')
    w('   where (select count(*) from vp_question_sets s')
    w("           where s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme) > 1 limit 1;")
    w('  if t is not null then')
    w("    raise exception 'REFUSED: the theme % has two library sets. Nothing was changed.', t;")
    w('  end if;')
    w('end')
    w('$chk$;')
    w('')
    w('-- A theme with no library set yet: make it the way add-trivia.py does.')
    w('insert into vp_question_sets (title, visibility, owner_venue_id, status, question_count)')
    w("select b.theme, 'library', null, 'active', 0 from (select distinct theme from vp_trivia_batch) b")
    w(' where not exists (select 1 from vp_question_sets s')
    w("                    where s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme);")
    w('')
    w('-- Hold the theme sets while seq is worked out, so a second load cannot take the same numbers.')
    w('select s.id from vp_question_sets s')
    w(" where s.visibility = 'library' and s.owner_venue_id is null")
    w('   and s.title in (select distinct theme from vp_trivia_batch) for update;')
    w('')
    w('with fresh as (')
    w('  select b.*, s.id as set_id from vp_trivia_batch b')
    w('  join vp_question_sets s')
    w("    on s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme")
    w('  where not exists (')
    w('    select 1 from vp_questions q join vp_question_sets ls on ls.id = q.set_id')
    w("     where ls.visibility = 'library' and ls.owner_venue_id is null")
    w("       and lower(regexp_replace(btrim(q.question), '\\s+', ' ', 'g')) = lower(regexp_replace(btrim(b.question), '\\s+', ' ', 'g')))")
    w('), numbered as (')
    w('  select f.*, coalesce((select max(q.seq) from vp_questions q where q.set_id = f.set_id), 0)')
    w('         + row_number() over (partition by f.set_id order by f.ord) as seq')
    w('  from fresh f')
    w('), ins as (')
    w('  insert into vp_questions (set_id, seq, question, options, correct_index, category, difficulty)')
    w('  select set_id, seq, question, options, correct_index, category, difficulty from numbered order by ord')
    w('  returning set_id')
    w('), n as (select set_id, count(*) as added from ins group by set_id)')
    w('update vp_question_sets s set question_count = coalesce(s.question_count, 0) + n.added')
    w('  from n where s.id = n.set_id;')
    w('')
    w('commit;')
    w('')
    w('-- Read-back (expect %d in total).' % len(rows))
    w('select b.theme, count(distinct b.ord) as in_library, (select count(*) from vp_trivia_batch x where x.theme = b.theme) as in_batch')
    w('  from vp_trivia_batch b')
    w('  join vp_questions q on lower(regexp_replace(btrim(q.question), \'\\s+\', \' \', \'g\')) = lower(regexp_replace(btrim(b.question), \'\\s+\', \' \', \'g\'))')
    w("  join vp_question_sets s on s.id = q.set_id and s.visibility = 'library' and s.owner_venue_id is null")
    w(' group by b.theme')
    w(' order by 1;')
    sys.stdout.write('\n'.join(out) + '\n')


if __name__ == '__main__':
    main(sys.argv)
