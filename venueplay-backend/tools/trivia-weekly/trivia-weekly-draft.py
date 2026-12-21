#!/usr/bin/env python3
"""Monday trivia batch DRAFT maker (Jobs row 1294 g, written 21 Dec 2026). NEVER loads anything.

    python3 trivia-weekly-draft.py --run [--date YYYY-MM-DD] [--out-dir DIR]     the Monday job (needs the claude CLI)
    python3 trivia-weekly-draft.py --dry-run [--date ...]                         prints the plan and the prompts, calls nothing
    python3 trivia-weekly-draft.py --assemble pool.json --out-dir DIR [--date ...] build a batch from a verified pool, no network

What it does, in order (each step leaves a file, so a half-run can be picked up by hand):
  1. candidates.json   `claude -p` (WebSearch allowed) writes about 15 niche questions per category (150).
  2. dedupe            candidates are compared with EVERY question in the repo by the same gate the batch must pass
                       (tools/trivia-batch-gate.py: exact words, token overlap, same answer); repeats are dropped here.
  3. verified.json     a second `claude -p` run checks each survivor against a web source and writes verdict,
                       source URL and the date checked (verified / fixed / drop).
  4. assemble          100 questions, 10 per category, easy/medium/hard 30/50/20, answers A to D 25 each, Australian rows
                       at least as many as New Zealand rows, ids and tags in the existing batch format.
  5. gate              the finished batch and its sidecar go through trivia-batch-gate.py.
Writes only under --out-dir (default ~/venue-enrich/trivia-weekly/<monday>/): <date>-batch-monday.json, the sidecar
<date>-batch-monday-sources.json, REVIEW.md. It does not touch the repo, the library, the database, or any live service.
Main reviews the draft, then (in a load slot, on TEST first) copies the two files into venueplay-backend/data/generated/
and data/factcheck/ on a branch and uses tools/trivia-batch-sql.py. See README.md.
"""
import collections, datetime, hashlib, io, json, os, random, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
BK = os.path.dirname(TOOLS)
GATE = os.path.join(TOOLS, 'trivia-batch-gate.py')
CATS = ['General Knowledge', 'Nature & Animals', 'Science', 'World Geography', 'Australian Geography',
        'Food & Drink', 'Sport', 'Music', 'Movies & TV', 'History']
TAG = {'General Knowledge': 'general-knowledge', 'Nature & Animals': 'animals', 'Science': 'science',
       'World Geography': 'geography', 'Australian Geography': 'geography', 'Food & Drink': 'food-drink',
       'Sport': 'sport', 'Music': 'music', 'Movies & TV': 'film-tv', 'History': 'history'}
QUOTA = {'easy': 3, 'medium': 5, 'hard': 2}
DEFAULT_OUT = os.path.expanduser('~/venue-enrich/trivia-weekly')
CLAUDE = os.environ.get('CLAUDE_BIN', os.path.expanduser('~/.local/bin/claude'))
DASH = re.compile('[–—]')


def monday_of(d):
    return d - datetime.timedelta(days=d.weekday())


def slug_id(q):
    s = re.sub(r'[^a-z0-9]+', '-', q.lower()).strip('-')[:40].strip('-')
    return s + '-' + hashlib.sha1(q.encode('utf-8')).hexdigest()[:6]


def region(q):
    """australia / new-zealand / world: an explicit 'region' from the drafter wins; Australian Geography is australia."""
    r = q.get('region')
    if r in ('australia', 'new-zealand', 'world'):
        return r
    return 'australia' if q['category'] == 'Australian Geography' else 'world'


def assemble(pool, size=100, seed=0):
    """Pick size questions from verified rows. Row: category, difficulty, question, answer, distractors (3), region."""
    per = size // len(CATS)
    rng = random.Random(seed)
    chosen = []
    for c in CATS:
        rows = [r for r in pool if r['category'] == c]
        rng.shuffle(rows)
        picked = []
        for d, n in QUOTA.items():
            picked += [r for r in rows if r['difficulty'] == d][:max(1, round(n * per / 10.0))]
        for r in rows:                                   # fill from any difficulty if a band is short
            if len(picked) >= per:
                break
            if r not in picked:
                picked.append(r)
        chosen += picked[:per]
    # Australian rows at least as many as New Zealand rows: swap an NZ pick for an unused Australian one
    used = set(id(r) for r in chosen)
    def nz():
        return [r for r in chosen if region(r) == 'new-zealand']
    def au():
        return [r for r in chosen if region(r) == 'australia']
    while len(nz()) > len(au()):
        swap = None
        for r in nz():
            alt = [x for x in pool if id(x) not in used and x['category'] == r['category'] and region(x) == 'australia']
            if alt:
                swap = (r, alt[0]); break
        if not swap:
            break
        chosen[chosen.index(swap[0])] = swap[1]; used.add(id(swap[1]))
    rng.shuffle(chosen)
    out = []
    for i, r in enumerate(chosen):
        pos = i % 4                                     # 25 each of A to D for 100 questions
        d = list(r['distractors'])
        random.Random(r['question']).shuffle(d)
        d.insert(pos, r['answer'])
        out.append({'id': slug_id(r['question']), 'category': r['category'], 'difficulty': r['difficulty'],
                    'question': r['question'], 'options': d, 'correctIndex': pos, 'answer': r['answer'],
                    'source': 'VenuePlay Original', 'license': 'VenuePlay-owned (original)',
                    'tags': [TAG[r['category']], region(r)]})
    return out


def sidecar(batch, pool, date, method):
    by = {r['question']: r for r in pool}
    rows = []
    for q in batch:
        r = by[q['question']]
        rows.append({'id': q['id'], 'question': q['question'], 'answer': q['answer'], 'category': q['category'],
                     'difficulty': q['difficulty'], 'verdict': r.get('verdict', 'verified'),
                     'source_url': r['source_url'], 'evidence': r.get('evidence', ''), 'checked_on': r['checked_on']})
    return {'batch': '%s-batch-monday.json' % date, 'checked_on': date, 'method': method, 'questions': rows}


def gate(batch_path, side_path, size=100):
    r = subprocess.run([sys.executable, GATE, batch_path, '--sources', side_path, '--size', str(size)],
                       capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def claude(prompt, out_file, turns=60):
    """One headless claude run: web search and fetch only, plus writing its one output file. No shell, no repo edits."""
    cmd = [CLAUDE, '-p', prompt, '--allowedTools', 'WebSearch', 'WebFetch', 'Write',
           '--max-turns', str(turns), '--permission-mode', 'acceptEdits']
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=3 * 3600)
    if not os.path.isfile(out_file):
        raise SystemExit('claude did not write %s: %s' % (out_file, (r.stdout + r.stderr)[-400:]))


def prompt_of(name, **kw):
    t = io.open(os.path.join(HERE, name), encoding='utf-8').read()
    for k, v in kw.items():
        t = t.replace('{{%s}}' % k, str(v))
    return t


def main(argv):
    a = argv[1:]
    if not a:
        sys.exit(__doc__)
    opt = {'date': None, 'out': None, 'mode': None, 'pool': None}
    i = 0
    while i < len(a):
        if a[i] in ('--run', '--dry-run'):
            opt['mode'] = a[i]; i += 1
        elif a[i] == '--assemble':
            opt['mode'] = a[i]; opt['pool'] = a[i + 1]; i += 2
        elif a[i] == '--date':
            opt['date'] = a[i + 1]; i += 2
        elif a[i] == '--out-dir':
            opt['out'] = a[i + 1]; i += 2
        else:
            sys.exit('unknown option ' + a[i])
    day = datetime.date.fromisoformat(opt['date']) if opt['date'] else monday_of(datetime.date.today())
    date = day.isoformat()
    out = os.path.abspath(os.path.expanduser(opt['out'] or os.path.join(DEFAULT_OUT, date)))
    repo = os.path.dirname(BK)
    if os.path.abspath(out).startswith(os.path.join(os.path.abspath(BK), 'data')) or out.startswith(os.path.join(repo, 'venueplay')):
        sys.exit('refused: the draft goes outside the repo data folders, then main moves it on a branch')
    cand, ver = os.path.join(out, 'candidates.json'), os.path.join(out, 'verified.json')
    p1 = prompt_of('prompt-candidates.md', DATE=date, OUT=cand)
    if opt['mode'] == '--dry-run':
        print('date %s\nout  %s\nclaude %s\ngate  %s\n' % (date, out, CLAUDE, GATE))
        print('--- step 1 prompt ---\n' + p1)
        print('--- step 3 prompt ---\n' + prompt_of('prompt-verify.md', DATE=date, IN=os.path.join(out, 'survivors.json'), OUT=ver))
        return 0
    os.makedirs(out, exist_ok=True)
    if opt['mode'] == '--run':
        if not os.path.isfile(cand):
            claude(p1, cand)
        rows = json.load(io.open(cand, encoding='utf-8'))
        # step 2: dedupe through the batch gate (a scratch batch of the candidates, ids only)
        scratch = [{'id': slug_id(r['question']), 'category': r['category'], 'difficulty': r['difficulty'], 'question': r['question'],
                    'options': [r['answer']] + list(r['distractors']), 'correctIndex': 0, 'answer': r['answer'],
                    'source': 's', 'license': 'l', 'tags': [TAG.get(r['category'], 'x'), region(r)]} for r in rows if r.get('category') in CATS]
        sp, fp = os.path.join(out, 'candidates-batch.json'), os.path.join(out, 'candidates-faults.json')
        io.open(sp, 'w', encoding='utf-8').write(json.dumps(scratch, ensure_ascii=False))
        subprocess.run([sys.executable, GATE, sp, '--size', str(len(scratch)), '--drop-file', fp], capture_output=True, text=True)
        bad = []
        if os.path.isfile(fp):
            for k, v in json.load(io.open(fp, encoding='utf-8')).items():
                if 'repeat' in k or 'stale' in k or 'dash' in k or 'US spelling' in k or 'own answer' in k or 'longer' in k:
                    bad += [x.split('   ')[0].strip() for x in v]
        keep = [r for r in rows if not any(r['question'].startswith(b) for b in bad) and not DASH.search(json.dumps(r, ensure_ascii=False))]
        io.open(os.path.join(out, 'survivors.json'), 'w', encoding='utf-8').write(json.dumps(keep, ensure_ascii=False, indent=1))
        if not os.path.isfile(ver):
            claude(prompt_of('prompt-verify.md', DATE=date, IN=os.path.join(out, 'survivors.json'), OUT=ver), ver)
        pool_rows = json.load(io.open(ver, encoding='utf-8'))
    else:
        pool_rows = json.load(io.open(opt['pool'], encoding='utf-8'))
    pool = []
    for r in pool_rows:
        v = r.get('verdict')
        if v == 'drop' or not r.get('source_url'):
            continue
        if v == 'fixed':
            r = dict(r, question=r.get('fixed_question') or r['question'], answer=r.get('fixed_answer') or r['answer'],
                     distractors=r.get('fixed_distractors') or r['distractors'])
        pool.append(r)
    batch = assemble(pool)
    bp = os.path.join(out, '%s-batch-monday.json' % date)
    sp = os.path.join(out, '%s-batch-monday-sources.json' % date)
    io.open(bp, 'w', encoding='utf-8').write(json.dumps(batch, ensure_ascii=False, indent=1) + '\n')
    io.open(sp, 'w', encoding='utf-8').write(json.dumps(sidecar(batch, pool, date,
        'Each question checked against at least one web source on %s; the URL is the page read.' % date), ensure_ascii=False, indent=1) + '\n')
    rc, text = gate(bp, sp)
    rv = ['# Trivia draft %s (Monday batch)' % date, '', 'DRAFT. Nothing is loaded. Review, then main loads in a load slot (README).', '',
          'Questions: %d   verified rows in pool: %d   gate exit: %d' % (len(batch), len(pool), rc), '', '```', text.strip(), '```', '',
          'Drops and fixes: see verified.json (verdict drop / fixed).']
    io.open(os.path.join(out, 'REVIEW.md'), 'w', encoding='utf-8').write('\n'.join(rv) + '\n')
    print(text)
    print('draft written to ' + out)
    return rc


if __name__ == '__main__':
    sys.exit(main(sys.argv))
