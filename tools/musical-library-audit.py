#!/usr/bin/env python3
"""Audit every built-in musical bingo playlist in venueplay/data/musical-library.json.

OFFLINE, STDLIB ONLY, READ ONLY. It opens the library file, prints a table and exits. It writes nothing,
calls nothing, and takes one optional argument: the path of a library file (default: the repo's own).
Run:  python3 tools/musical-library-audit.py > docs/musical-library-audit-<date>.txt

Per playlist it reports (INBOX 817/818/819, 26 Nov 2026):
  songs        how many songIds the playlist holds
  era          the playlist's own year rule (below) and how many songs fall outside it
  noyr         songs with no year (a decade pack must not hold one)
  foreign      songs that look non-English: non-Latin script, or a title/artist word from the foreign list
  rude         songs the shipped word list (venueplay/app/vp-songsafe.js, read from the file) rules out,
               or that carry "hidden": true (neither may be in any playlist)
  dupid        ids held twice in the playlist, and ids the song list does not have
  variants     the same song under two ids inside one playlist (remaster, single edit, feat., live...)
  xmas         Christmas titles in a year-round playlist (listed, not an error: seasonal)

THE ERA RULES are the ones the library is BUILT with, not a guess:
  decade packs ("60s", "80s", "80s Rock", "2000s" ...)  the year must be in that decade
                                          (tools/release-check.py, D. The song library holds together)
  Modern Pop                              year 2010 or later (tools/add-known-songs.py genre_packs)
  Soul & Motown                           year before 1980 for the genre route (same function); hand picks of the
                                          1980s are tolerated, 1986 or later is flagged as outside
  Disco, Funk, every other playlist       NO year rule (genre tags); not tested, and said so in the table
The library's "year" is the iTunes release year of that recording, so a remaster or compilation can show a later
year than the original. The table counts it as written; read the listed ids before moving anything."""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import io, json, os, re, sys, unicodedata, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(ROOT, 'venueplay', 'data', 'musical-library.json')
SAFE = os.path.join(ROOT, 'venueplay', 'app', 'vp-songsafe.js')

# Words that mark a title or artist as a non-English-language recording. Whole words, lower case. A hand list:
# the script cannot know a language, so it flags and a person looks (the table says "check by ear").
FOREIGN_WORDS = set('''la le les el los las del de en espanol espa copa vida cancion oficial mundial luftballons gasolina
despacito mandarin version gangnam style jai ho blackpink bts bailamos pink venom'''.split())
FOREIGN_WORDS -= set(['la', 'le', 'les', 'el', 'los', 'las', 'del', 'de', 'en', 'version', 'style', 'pink', 'venom', 'ho', 'jai', 'bailamos', 'vida'])
FOREIGN_WORDS |= set(['espanol', 'mandarin', 'luftballons', 'copa', 'cancion', 'oficial', 'gasolina', 'gangnam', 'blackpink', 'bts', 'jai'])
XMAS = re.compile(r'\b(christmas|xmas|santa|jingle|snowman|sleigh|noel|silent night|holy night|white christmas|winter wonderland|rudolph|reindeer|mistletoe|deck the halls|frosty)\b', re.I)
VARIANT = re.compile(r'\s*[\(\[][^\)\]]*(remaster|version|edit|mix|live|acoustic|radio|single|extended|mono|stereo|demo|explicit|clean|feat|with)[^\)\]]*[\)\]]', re.I)
VARIANT_DASH = re.compile(r'\s+-\s+.*(remaster|version|edit|mix|live|acoustic|radio|single|mono|stereo).*$', re.I)


def load_words():
    src = io.open(SAFE, encoding='utf-8').read()
    m = re.search(r'var WORDS = "([^"]*)";', src)
    return re.compile(r'(^|[^a-z])(' + m.group(1) + r')([^a-z]|$)', re.I)


def shown(s):
    d = s.get('displayTitle')
    return d.strip() if isinstance(d, str) and d.strip() else s['title']


def ascii_fold(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))


def norm_title(t):
    t = VARIANT.sub('', t)
    t = VARIANT_DASH.sub('', t)
    t = re.sub(r'\b(feat|featuring|ft)\b\.?.*$', '', ascii_fold(t.lower()))
    t = re.sub(r"[^a-z0-9 ]", ' ', t.replace("'", ''))
    return ' '.join(t.split())


def primary_artist(a):
    a = ascii_fold(a.lower())
    a = re.split(r'\s*(,|&|\band\b|\bfeat\b\.?|\bfeaturing\b|\bwith\b|\bx\b)\s*', a)[0]
    a = re.sub(r'^the ', '', a.strip())
    return ' '.join(re.sub(r"[^a-z0-9 ]", ' ', a).split())


def era_rule(p):
    """(label, test(year) -> True when OUTSIDE) or (label, None) for no rule."""
    name = p['name']
    m = re.search(r'(\d{2})s\b', name)
    if m:
        d = int(m.group(1)); d = 1900 + d if d >= 50 else 2000 + d
        return ('%d-%d' % (d, d + 9), lambda y: not (d <= y < d + 10))
    if p['id'] == 'modern-pop':
        return ('2010+', lambda y: y < 2010)
    if p['id'] == 'soul-motown':
        return ('<=1985 (generator <1980)', lambda y: y > 1985)
    return ('no year rule', None)


def non_latin(s):
    return any(ord(c) > 0x024F and unicodedata.category(c).startswith('L') for c in s)


def foreign(s):
    t = s['title'] + ' ' + s['artist']
    if non_latin(t):
        return True
    words = set(re.findall(r'[a-z]+', ascii_fold(t.lower())))
    return bool(words & FOREIGN_WORDS)


def audit(lib):
    rx = load_words()
    songs = lib['songs']
    by = {}
    dup_song_ids = []
    for s in songs:
        if s['id'] in by:
            dup_song_ids.append(s['id'])
        by[s['id']] = s
    rows = []
    totals = collections.Counter()
    detail = collections.OrderedDict()
    for p in lib['playlists']:
        label, out = era_rule(p)
        c = collections.Counter()
        det = collections.defaultdict(list)
        seen = collections.Counter(p['songIds'])
        keys = collections.defaultdict(list)
        for i in p['songIds']:
            s = by.get(i)
            c['songs'] += 1
            if not s:
                c['missing'] += 1; det['missing'].append(i); continue
            y = s.get('year')
            if not y:
                c['noyr'] += 1; det['noyr'].append(i)
            elif out and out(int(y)):
                c['outside'] += 1; det['outside'].append('%s (%s)' % (i, y))
            if foreign(s):
                c['foreign'] += 1; det['foreign'].append(i)
            if s.get('hidden') is True or rx.search(shown(s)) or rx.search(s['artist']):
                c['rude'] += 1; det['rude'].append(i)
            if XMAS.search(s['title']):
                c['xmas'] += 1; det['xmas'].append(i)
            keys[(norm_title(s['title']), primary_artist(s['artist']))].append(i)
        c['dupid'] = sum(n - 1 for n in seen.values() if n > 1)
        for k, ids in keys.items():
            ids = list(dict.fromkeys(ids))
            if len(ids) > 1:
                c['variants'] += 1; det['variants'].append(' + '.join(ids))
        rows.append((p, label, c))
        detail[p['id']] = det
        totals.update(c)
    return rows, totals, detail, dup_song_ids, by


def main():
    path = LIB
    if len(sys.argv) > 2 or (len(sys.argv) == 2 and sys.argv[1].startswith('-')):
        sys.stderr.write('usage: musical-library-audit.py [path-to-library.json]\n')
        return 2
    if len(sys.argv) == 2:
        path = sys.argv[1]
    lib = json.load(io.open(path, encoding='utf-8'))
    rows, totals, detail, dup_song_ids, by = audit(lib)
    hidden = sum(1 for s in lib['songs'] if s.get('hidden') is True)
    print('MUSICAL LIBRARY AUDIT  (%s)' % os.path.relpath(path, ROOT) if path.startswith(ROOT) else 'MUSICAL LIBRARY AUDIT  (%s)' % path)
    print('songs in file: %d   hidden in file: %d   duplicate song ids in file: %d   playlists: %d' % (len(lib['songs']), hidden, len(dup_song_ids), len(lib['playlists'])))
    print()
    cols = ('songs', 'outside', 'noyr', 'foreign', 'rude', 'dupid', 'missing', 'variants', 'xmas')
    print('%-16s %-24s' % ('playlist', 'era rule') + ''.join('%9s' % c for c in cols))
    for p, label, c in rows:
        print('%-16s %-24s' % (p['name'], label) + ''.join('%9d' % c[k] for k in cols))
    print('%-16s %-24s' % ('TOTAL (rows)', '') + ''.join('%9d' % totals[k] for k in cols))
    print()
    print('Playlist rows are counted per playlist: a song in three playlists counts three times.')
    print()
    for pid, det in detail.items():
        if not any(det.values()):
            continue
        print('## %s' % pid)
        for k in ('outside', 'rude', 'missing', 'noyr', 'foreign', 'variants', 'xmas'):
            if det.get(k):
                print('  %s: %s' % (k, '; '.join(det[k])))
    return 0


if __name__ == '__main__':
    sys.exit(main())
