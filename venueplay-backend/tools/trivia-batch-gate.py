#!/usr/bin/env python3
"""Gate for a Monday trivia batch (Jobs row 1294 g, 21 Dec 2026). Reads files only; no network, no database.

    python3 venueplay-backend/tools/trivia-batch-gate.py <batch.json> [--sources <sources.json>] [--size 100]
        [--strict-dedupe-only] [--drop-file out.json]      exit 0 clean, 1 faults

What a batch must satisfy (the rules in review-triviabatch-r13-r1 plus check-trivia.py):
  format      id, category, difficulty, question, four options, correctIndex, answer (= the option at correctIndex),
              source, license, tags; ids unique
  size        exactly --size questions (default 100)
  categories  the ten existing categories, an equal share each (10 each for 100, one category may be 9 and one 11)
  difficulty  easy 25 to 35, medium 40 to 55, hard 15 to 28 (the 16 Nov batch was 29/49/22)
  positions   the right answer sits A, B, C, D equally (25 each for 100)
  length      question at most 140 characters, each option at most 40, no blank option, no repeated option
  banned      em dash, en dash, a lowercase 'venueplay', US spellings of common words, emoji, "current", "currently",
              "latest", "newest", "recently", "this year", "last year", "so far", "who is the" (answers that go stale);
              a question that names its own answer
  mix         a region tag (australia / new-zealand / world) on every row; the counts are printed, and a batch with
              more New Zealand than Australian rows is a fault (an Australian pub audience)
  dedupe      against every question in the repo: master library, data/generated, loaded/, data/archive/generated,
              partyplay/data/trivia. Same words (letters and digits only) is a fault; so is a token overlap of 0.8 or
              more, or 0.4 or more with the same answer.
  sidecar     (with --sources) every question has a verified source with an http(s) URL and a checked_on date, and
              the sidecar names no question that is not in the batch
"""
import collections, glob, io, json, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(HERE)
CATS = ['General Knowledge', 'Nature & Animals', 'Science', 'World Geography', 'Australian Geography',
        'Food & Drink', 'Sport', 'Music', 'Movies & TV', 'History']
STOP = set('the a an of in on at to is was were are which what who whom whose how many much does did do for from by with and or as it its this that these those be been into than then'.split())
US = ['favorite', 'center', 'theater', 'meter', 'neighbor', 'honor', 'flavor', 'harbor', 'organize', 'realize',
      'defense', 'gray', 'jewelry', 'aluminum', 'mom', 'pajamas', 'color', 'colors', 'labor', 'program', 'tire']
US_RE = re.compile(r'\b(' + '|'.join(US) + r')\b', re.I)
STALE = [r'\bcurrent\b', r'\bcurrently\b', r'\blatest\b', r'\bnewest\b', r'\brecently\b', r'\bthis year\b', r'\blast year\b',
         r'\bso far\b', r'\bwho is the\b', r'\bnowadays\b', r'\bat the moment\b', r'\bto date\b', r'\bthese days\b']
EMDASH, ENDASH = '—', '–'


def words(s):
    return [w for w in re.findall(r'[a-z0-9]+', (s or '').lower()) if w not in STOP]


def key(s):
    return re.sub(r'[^a-z0-9]+', '', (s or '').lower())


def collect(node, out):
    """Every dict that looks like a question, in any shape the repo uses."""
    if isinstance(node, dict):
        t = node.get('question') or node.get('q')
        if isinstance(t, str) and (node.get('options') or node.get('answer') is not None):
            a = node.get('answer')
            if a is None and isinstance(node.get('options'), list) and isinstance(node.get('correctIndex'), int):
                try:
                    a = node['options'][node['correctIndex']]
                except IndexError:
                    a = ''
            out.append((t, str(a or '')))
        for v in node.values():
            collect(v, out)
    elif isinstance(node, list):
        for v in node:
            collect(v, out)


def corpus(skip):
    files = [os.path.join(HERE, 'data', 'trivia-library.json')]
    for pat in ('data/generated/*.json', 'data/generated/loaded/*.json', 'data/archive/generated/*.json'):
        files += sorted(glob.glob(os.path.join(HERE, pat)))
    files += sorted(glob.glob(os.path.join(REPO, 'partyplay', 'data', 'trivia', '*.json')))
    out = []
    for f in files:
        if os.path.abspath(f) == os.path.abspath(skip):
            continue
        try:
            collect(json.load(io.open(f, encoding='utf-8')), out)
        except Exception as e:  # a bad file is a fault in the corpus, say so
            print('  note: could not read %s (%s)' % (f, e))
    return out


def near(qw, aw, cw, caw):
    if not qw or not cw:
        return 0, False
    j = len(qw & cw) / float(len(qw | cw))
    same_ans = bool(aw) and aw == caw
    return j, (j >= 0.8 or (same_ans and j >= 0.4))


def main(argv):
    args = argv[1:]
    if not args or args[0].startswith('-'):
        sys.exit(__doc__)
    path = args[0]
    sources = drop = None
    size = 100
    i = 1
    while i < len(args):
        if args[i] == '--sources':
            sources = args[i + 1]; i += 2
        elif args[i] == '--size':
            size = int(args[i + 1]); i += 2
        elif args[i] == '--drop-file':
            drop = args[i + 1]; i += 2
        else:
            sys.exit('unknown option ' + args[i])
    batch = json.load(io.open(path, encoding='utf-8'))
    faults = collections.OrderedDict()

    def flag(k, q, why=''):
        faults.setdefault(k, []).append(((q.get('question') if isinstance(q, dict) else str(q)) or '')[:70] + (('   ' + why) if why else ''))

    ids = collections.Counter(q.get('id') for q in batch)
    for q in batch:
        o = q.get('options')
        ci = q.get('correctIndex')
        for f in ('id', 'category', 'difficulty', 'question', 'options', 'correctIndex', 'answer', 'source', 'license', 'tags'):
            if f not in q or q[f] in (None, '', []):
                flag('missing field ' + f, q)
        if not (isinstance(o, list) and len(o) == 4 and isinstance(ci, int) and 0 <= ci < 4):
            flag('not four options with a right answer', q)
            continue
        if str(o[ci]).strip() != str(q.get('answer', '')).strip():
            flag('answer disagrees with the option at correctIndex', q)
        if ids[q.get('id')] > 1:
            flag('duplicate id', q)
        if len(set(key(x) for x in o)) != 4 or any(not str(x).strip() for x in o):
            flag('blank or repeated option', q)
        if len(q['question']) > 140:
            flag('question longer than 140 characters', q, str(len(q['question'])))
        for x in o:
            if len(str(x)) > 40:
                flag('option longer than 40 characters', q, str(x)[:50])
        blob = q['question'] + ' ' + ' '.join(map(str, o))
        if EMDASH in blob or ENDASH in blob:
            flag('em or en dash', q)
        if 'venueplay' in blob:
            flag('lowercase venueplay in content', q)
        if any(ord(ch) > 0xFFFF or 0x2600 <= ord(ch) <= 0x27BF for ch in blob):
            flag('emoji or symbol', q)
        low = ' ' + blob.lower() + ' '
        m = US_RE.search(blob)
        if m:
            flag('US spelling', q, m.group(1))
        for pat in STALE:
            if re.search(pat, q['question'].lower()):
                flag('wording that goes stale', q, pat)
        a = key(q.get('answer', ''))
        if len(a) >= 4 and a in key(q['question']):
            flag('the question names its own answer', q)
        if not any(t in ('australia', 'new-zealand', 'world') for t in q.get('tags', [])):
            flag('no region tag (australia / new-zealand / world)', q)

    if len(batch) != size:
        flag('wrong size', 'batch', '%d, wanted %d' % (len(batch), size))
    cc = collections.Counter(q.get('category') for q in batch)
    for c in CATS:
        lo, hi = (size // 10 - 1, size // 10 + 1)
        if not lo <= cc.get(c, 0) <= hi:
            flag('category share', c, '%d' % cc.get(c, 0))
    for c in cc:
        if c not in CATS:
            flag('unknown category', c)
    dc = collections.Counter(q.get('difficulty') for q in batch)
    sc = size / 100.0
    for d, lo, hi in (('easy', 25, 35), ('medium', 40, 55), ('hard', 15, 28)):
        if not lo * sc <= dc.get(d, 0) <= hi * sc:
            flag('difficulty spread', d, str(dc.get(d, 0)))
    pc = collections.Counter(q.get('correctIndex') for q in batch)
    for p in range(4):
        if pc.get(p, 0) != size // 4:
            flag('answer position balance', 'ABCD'[p], '%d, wanted %d' % (pc.get(p, 0), size // 4))
    reg = collections.Counter('australia' if 'australia' in q.get('tags', []) else 'new-zealand' if 'new-zealand' in q.get('tags', []) else 'world' for q in batch)
    if reg['new-zealand'] > reg['australia']:
        flag('more New Zealand rows than Australian rows', 'mix', str(dict(reg)))

    # dedupe against the whole repo
    corp = corpus(path)
    exact = {key(t): a for t, a in corp}
    pre = [(set(words(t)), key(a), t) for t, a in corp]
    inv = collections.defaultdict(list)
    for n, (w, _a, _t) in enumerate(pre):
        for x in w:
            if len(x) > 3:
                inv[x].append(n)
    seen = {}
    for q in batch:
        k = key(q['question'])
        if k in exact:
            flag('repeat of a question already in the repo (same words)', q)
            continue
        if k in seen:
            flag('repeat inside the batch', q)
        seen[k] = 1
        qw, aw = set(words(q['question'])), key(q.get('answer', ''))
        cand = collections.Counter()
        for x in qw:
            if len(x) > 3:
                for n in inv.get(x, ()):
                    cand[n] += 1
        for n, c in cand.most_common(400):
            if c < 2:
                break
            j, bad = near(qw, aw, pre[n][0], pre[n][1])
            if bad:
                flag('near repeat of a repo question', q, '%.2f  vs: %s' % (j, pre[n][2][:70]))
                break
    # inside the batch, near repeats
    ws = [(set(words(q['question'])), key(q.get('answer', ''))) for q in batch]
    for a in range(len(batch)):
        for b in range(a + 1, len(batch)):
            j, bad = near(ws[a][0], ws[a][1], ws[b][0], ws[b][1])
            if bad:
                flag('near repeat inside the batch', batch[b], 'vs ' + batch[a]['question'][:50])

    if sources:
        sd = json.load(io.open(sources, encoding='utf-8'))
        rows = {r.get('id'): r for r in sd.get('questions', [])}
        for q in batch:
            r = rows.get(q.get('id'))
            if not r:
                flag('no source row', q)
                continue
            if not re.match(r'^https?://\S+$', str(r.get('source_url', ''))):
                flag('source row has no http(s) URL', q)
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', str(r.get('checked_on', ''))):
                flag('source row has no checked_on date', q)
            if r.get('verdict') not in ('verified', 'fixed'):
                flag('source row not verified', q, str(r.get('verdict')))
            if str(r.get('answer', '')).strip() != str(q.get('answer', '')).strip():
                flag('source row answer differs from the batch answer', q)
        for i2 in rows:
            if i2 not in ids:
                flag('source row for a question not in the batch', str(i2))

    print('  %s: %d questions' % (path, len(batch)))
    print('  categories %s' % dict(cc))
    print('  difficulty %s   positions %s   region %s' % (dict(dc), dict(sorted(pc.items())), dict(reg)))
    print('  compared with %d repo questions' % len(corp))
    for k, rows_ in faults.items():
        print('  FAULT %s (%d)' % (k, len(rows_)))
        for r in rows_[:6]:
            print('      ' + r)
    if drop:
        io.open(drop, 'w', encoding='utf-8').write(json.dumps(faults, indent=1, ensure_ascii=False))
    if faults:
        print('  %d kind(s) of fault' % len(faults))
        return 1
    print('  gate: clean')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
