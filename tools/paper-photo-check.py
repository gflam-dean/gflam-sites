#!/usr/bin/env python3
"""THE REAL PHOTO TEST (INBOX 371): read real phone photos of printed paper trivia sheets and print the accuracy, in one command.

    python3 tools/paper-photo-check.py ~/venue-enrich/paper-photos            (from the repo root)
    python3 tools/paper-photo-check.py <folder> --key tools/paper-photo-key.json --json out.json
    python3 tools/paper-photo-check.py --selftest     drawn photos of all six styles, through the same path (no printer needed)

Each photo is named for the style it tests (clean, faint, two, crossed, skewed, lowlight), e.g. clean-1.jpg, faint-2.heic,
skewed-iphone.jpg; add -r2 if round 2 was coloured instead of round 1. The key (tools/paper-photo-key.json) says what was
coloured for each style. iPhone HEIC photos are turned into JPEG with the Mac's own sips first; the phone's rotation is applied.

For every question it prints right (the reader decided and it matches the key), check (it asked the host: the confirm screen
saves it) or WRONG (it decided and it does NOT match: the number that matters). A photo it cannot read at all is listed with the
reason the phone would give ("get all four corners in", "too dark", "can't read the code").
Nothing is sent anywhere. Needs Pillow (python3 -m pip install --user pillow) and jsc (already on this Mac)."""
import argparse, json, os, re, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jsc_sandbox.py')   # jsc under sandbox-exec: no file writes, no network (tools/jsc_sandbox.py, 5 Dec 2026)
if not os.path.exists(JSC):
    JSC = 'jsc'
STYLES = ['clean', 'faint', 'two', 'crossed', 'skewed', 'lowlight']
EXTS = ('.jpg', '.jpeg', '.png', '.heic', '.heif')


def expect(cell):
    """What the reader should say for one key cell: (want, answer, also_ok)."""
    letters = 'ABCD'
    if cell == '':
        return ('blank', -1, ['check'])
    if cell.startswith('x:'):
        return ('one', letters.index(cell[2]), ['check'])     # a cross in one box is that answer (INBOX 394, Dean 14 Nov: a cross counts as a mark)
    if '*' in cell or len(cell) == 2:
        return ('two', -1, ['check'])
    return ('one', letters.index(cell), ['check'])


def judge(cell, row):
    want, ans, also = expect(cell)
    st = row['status']
    if st == 'check':
        return 'check'
    if st == want or st in also:
        if st == 'one':
            return 'right' if row['answer'] == ans else 'wrong'
        return 'right'
    return 'wrong'


def to_gray(path, out_bin, tmpdir, max_side):
    from PIL import Image, ImageOps
    src = path
    if path.lower().endswith(('.heic', '.heif')):
        src = os.path.join(tmpdir, os.path.basename(path) + '.jpg')
        subprocess.run(['sips', '-s', 'format', 'jpeg', path, '--out', src], check=True, capture_output=True)
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    k = min(1.0, float(max_side) / max(im.size))
    if k < 1:
        im = im.resize((int(round(im.size[0] * k)), int(round(im.size[1] * k))), Image.BILINEAR)
    r, g, b = im.split()
    from PIL import ImageChops
    ink = ImageChops.darker(ImageChops.darker(r, g), b)      # min(R, G, B): the reader's ink channel
    with open(out_bin, 'wb') as f:
        f.write(ink.tobytes())
    return ink.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder', nargs='?')
    ap.add_argument('--selftest', action='store_true')
    ap.add_argument('--key', default=os.path.join(ROOT, 'tools', 'paper-photo-key.json'))
    ap.add_argument('--json')
    ap.add_argument('--map', help='Dean\'s MAP.csv (INBOX 394): also feeds the not-a-sheet and unclear photos through and prints the table by photo group: read / check / refused / WRONG')
    ap.add_argument('--cache', help='folder to keep the shrunk photos in between runs (a second run skips the HEIC and resize work)')
    ap.add_argument('--max-side', type=int, default=3000, help='photos are shrunk to this many pixels on the long side first (the phone does the same)')
    a = ap.parse_args()
    key = json.load(open(a.key))
    if a.selftest:
        import base64
        folder = tempfile.mkdtemp(prefix='paperphotos-self-')
        for st in STYLES:
            p = subprocess.run([JSC, 'tools/paper-sheet-sim-png.js', '--', st, '1'], cwd=ROOT, capture_output=True, text=True)
            if p.returncode:
                print(p.stdout + p.stderr)
                return 1
            open(os.path.join(folder, st + '-drawn.png'), 'wb').write(base64.b64decode(p.stdout.strip()))
        print('drawn test photos in %s' % folder)
    elif not a.folder:
        ap.error('give the folder of photos, or --selftest')
    else:
        folder = os.path.expanduser(a.folder)
    photos = sorted(f for f in os.listdir(folder) if f.lower().endswith(EXTS))
    if not photos:
        print('No photos in %s (jpg, png or heic).' % folder)
        return 2
    tmp = tempfile.mkdtemp(prefix='paperphotos-')
    items, skipped = [], []
    mp = {}
    if a.map:
        import csv
        for row in csv.DictReader(open(os.path.expanduser(a.map), newline='')):
            mp[row['new name']] = row
    for f in photos:
        m = re.match(r'([a-z]+)', f.lower())
        style = m.group(1) if m else ''
        if a.map:
            if f not in mp:
                skipped.append(f)
                continue
        elif style not in key or style.startswith('_'):
            skipped.append(f)
            continue
        rnd = 2 if re.search(r'-r2\b|_r2\b|-r2\.', f.lower()) else 1
        b = os.path.join(a.cache or tmp, f + '.%d.bin' % a.max_side)
        try:
            if a.cache and os.path.exists(b + '.size'):
                w, h = [int(v) for v in open(b + '.size').read().split()]
            else:
                if a.cache:
                    os.makedirs(a.cache, exist_ok=True)
                w, h = to_gray(os.path.join(folder, f), b, tmp, a.max_side)
                if a.cache:
                    open(b + '.size', 'w').write('%d %d' % (w, h))
        except Exception as e:
            print('  could not open %s: %s' % (f, e))
            continue
        items.append({'file': f, 'bin': b, 'w': w, 'h': h, 'round': rnd, 'style': style, 'map': mp.get(f)})
    lst = os.path.join(tmp, 'list.json')
    json.dump(items, open(lst, 'w'))
    p = subprocess.run([JSC, 'tools/paper-photo-read.js', '--', lst] + ([os.environ['VPSR_OPTS']] if os.environ.get('VPSR_OPTS') else []), cwd=ROOT, capture_output=True, text=True)
    if p.returncode:
        print(p.stdout + p.stderr)
        return 1
    res = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')]
    by = {}
    report = []
    print('\nREAL PHOTO TEST: %d photos from %s\n' % (len(res), folder))
    for it, r in zip(items, res):
        s = by.setdefault(it['style'], {'photos': 0, 'unread': 0, 'flash': 0, 'q': 0, 'right': 0, 'check': 0, 'wrong': 0})
        s['photos'] += 1
        if not r['ok']:
            s['unread'] += 1
            if r.get('reason') == 'too_dark':
                s['flash'] += 1
            print('  %-28s NOT READ   %s%s' % (it['file'], r['say'] or r['reason'], ('   [' + r['dbg'] + ']') if r.get('dbg') else ''))
            report.append({'file': it['file'], 'read': False, 'reason': r.get('reason'), 'why': r['say'] or r['reason'], 'quality': r.get('quality')})
            continue
        cells = key.get(it['style'])
        if a.map and it['style'] == 'not':
            s['unread'] -= 0
            s['q'] += 0
            s['wrong'] += 1
            print('      WRONG  %s is not a sheet and it was READ as sheet %s' % (it['file'], r['sheet']))
            report.append({'file': it['file'], 'read': True, 'wrongread': True})
            continue
        if cells is None:
            s['read_unscored'] = s.get('read_unscored', 0) + 1
            print('  %-28s read, sheet %s (no key for this photo, not scored)' % (it['file'], r['sheet']))
            report.append({'file': it['file'], 'read': True, 'sheet': r['sheet'], 'rows': r['rows'], 'unscored': True})
            continue
        marks = []
        for i, row in enumerate(r['rows'][:len(cells)]):
            j = judge(cells[i], row)
            s['q'] += 1
            s[j] += 1
            marks.append(j)
            if j == 'wrong':
                print('      WRONG  %s q%d: key %r, read %s %s  boxes %s' % (it['file'], row['q'], cells[i], row['status'], 'ABCD'[row['answer']] if row['answer'] >= 0 else '', row['boxes']))
        mapsheet = (it['map'] or {}).get('sheet')
        if mapsheet and str(r['sheet']) != mapsheet:
            marks = ['wrong'] * 1 + marks
            s['q'] += 1
            s['wrong'] += 1
            print('      WRONG  %s says sheet %s, the photo is of sheet %s' % (it['file'], r['sheet'], mapsheet))
        print('  %-28s sheet %s, %s right, %s check, %s WRONG   (light %s, contrast %s, %d ms)' % (
            it['file'], r['sheet'], marks.count('right'), marks.count('check'), marks.count('wrong'),
            (r['quality'] or {}).get('paper'), (r['quality'] or {}).get('contrast'), r['ms']))
        report.append({'file': it['file'], 'read': True, 'sheet': r['sheet'], 'marks': marks, 'rows': r['rows'], 'quality': r.get('quality'), 'homog': r.get('homog'), 'blockH': r.get('blockH')})
    print('\nstyle       photos  not read (flash)  questions   right%  check%  WRONG%   (WRONG also counts a not-a-sheet photo that was read, or a wrong sheet number)')
    tot = {'photos': 0, 'unread': 0, 'flash': 0, 'q': 0, 'right': 0, 'check': 0, 'wrong': 0}
    for st in STYLES + sorted(k for k in by if k not in STYLES):
        if st not in by:
            continue
        s = by[st]
        for k in tot:
            tot[k] += s[k]
        pc = lambda n: ('%.1f' % (100.0 * n / s['q'])) if s['q'] else '-'
        print('%-11s %6d %9d (%2d) %10d %8s %7s %7s   wrong n=%d' % (st, s['photos'], s['unread'], s['flash'], s['q'], pc(s['right']), pc(s['check']), pc(s['wrong']), s['wrong']))
    pct = lambda n: ('%.1f' % (100.0 * n / tot['q'])) if tot['q'] else '-'
    print('%-11s %6d %9d (%2d) %10d %8s %7s %7s   wrong n=%d' % ('ALL', tot['photos'], tot['unread'], tot['flash'], tot['q'], pct(tot['right']), pct(tot['check']), pct(tot['wrong']), tot['wrong']))
    if skipped:
        print('\nnot a test style (name it clean-, faint-, two-, crossed-, skewed- or lowlight-): ' + ', '.join(skipped))
    if a.json:
        json.dump({'by_style': by, 'total': tot, 'photos': report}, open(a.json, 'w'), indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())
