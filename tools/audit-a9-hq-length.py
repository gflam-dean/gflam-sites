#!/usr/bin/env python3
"""AUDIT A9: HQ LENGTH (the old plan's 2d row A9 and tidy item T7: "long or buried HQ screens, actions at the top"; the final
plan's area D: "HQ length per tab (A9) against reports/hq-restructure-186-mocks-1dec.html").

The plan's A9 measures each HQ tab and help desk ticket in a headless browser on TEST HQ: page height at 1280 and 390, the
y of the first action button, the buttons below the first screen. HQ is behind a sign-in and this tool has no browser and no
network (Python stdlib, nothing opened), so A9 is built in three parts that together give that table:

    python3 tools/audit-a9-hq-length.py --static [--tree DIR]   READ THE PAGE FILE: every tab in #hqNav, its pane in
                                                                venueplay/app/hq.html, the notes and words above the pane's
                                                                first action, its buttons, its long notes. No browser.
    python3 tools/audit-a9-hq-length.py --snippet               PRINT the read-only measuring script. Main pastes it into
                                                                the console of a TEST HQ tab (signed in), at 1280 wide and
                                                                again at 390 wide; it clicks only the HQ tab buttons (no
                                                                form, no row button, no save) and prints one JSON line.
    python3 tools/audit-a9-hq-length.py --grade FILE [FILE...]  GRADE those JSON lines (saved to a file, one or more runs):
                                                                one row a tab a width, worst first.
  options: --json OUT   also write the rows to OUT
Anything else (-h and --help included) prints this and runs NOTHING (exit 2).
Exit 0 nothing to fix; 1 any SHOULD (an action below the first screen, a note over 30 words above the first action) or
any tab NOT MEASURED (hidden for that login, or no pane showed: never a silent skip); 2 bad arguments; 3 a file could not be read or holds no measurement (never a pass).

GRADES (the old plan's output format: MUST / SHOULD / TIDY; A9 finds no MUST, HQ length is never a live fault):
  SHOULD  the first action button of a tab is below the first screen (y > the window height) at that width
  SHOULD  (static) a note of more than 30 words above a pane's first action ("explanations one short line")
  NOT MEASURED  a tab the snippet could not measure (hidden for that login, or no pane showed after the click)
  TIDY    a tab more than 4 screens long; more than 12 tabs in one row (T7: 20 HQ tabs in one row)
  INFO    buttons below the first screen (counted, not graded: a long list has them by design)
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import html.parser, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
USAGE = __doc__.split('GRADES')[0]
NOTE_WORDS = 30
MAX_SCREENS = 4
MAX_TABS_IN_ROW = 12

# Read only: it reads the page and clicks ONLY the tab buttons of #hqNav (the same as a person choosing a tab). It never
# clicks a row button, a form, Save, Send or anything else, never types, and leaves HQ on the tab it found.
SNIPPET = r'''(async function () {
  var nav = document.getElementById('hqNav'); if (!nav) { console.log('A9: no #hqNav here: open HQ first'); return; }
  /* EVERY tab: the HQ menu hides the tabs of the other sections (vpm-off, display:none) and a click still opens them (the
     menu follows the pane). A tab hidden for this login, or one whose pane does not show, is a row that says "not measured". */
  var start = nav.querySelector('button.on'), tabs = Array.prototype.slice.call(nav.querySelectorAll('button[data-pane]'));
  var shown = tabs.filter(function (b) { return !b.hidden && b.offsetParent !== null; }).length;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }, rows = [];
  var ACT = 'button, a.btn, input[type=submit], input[type=button], select';
  for (var i = 0; i < tabs.length; i++) {
    var base = { tab: tabs[i].textContent.trim(), pane: tabs[i].getAttribute('data-pane'), width: window.innerWidth };
    if (tabs[i].hidden) { rows.push(Object.assign(base, { measured: false, why: 'hidden for this login' })); continue; }
    tabs[i].click(); await sleep(2500); window.scrollTo(0, 0);
    var panes = Array.prototype.filter.call(document.querySelectorAll('[id^=pane]'), function (p) { return p.offsetParent !== null; });
    if (!panes.length) { rows.push(Object.assign(base, { measured: false, why: 'no pane showed after the click' })); continue; }
    var pane = panes[0], acts = [], below = 0, vh = window.innerHeight;
    Array.prototype.forEach.call(pane.querySelectorAll(ACT), function (b) {
      if (b.offsetParent === null || nav.contains(b)) return;
      var y = Math.round(b.getBoundingClientRect().top + window.scrollY); acts.push(y); if (y > vh) below++;
    });
    acts.sort(function (a, b) { return a - b; });
    rows.push(Object.assign(base, { measured: true, viewport_h: vh, scroll_h: document.documentElement.scrollHeight,
                pane_top: Math.round(pane.getBoundingClientRect().top + window.scrollY),
                first_action_y: acts.length ? acts[0] : null, buttons: acts.length, buttons_below: below }));
  }
  if (start) start.click();
  console.log('A9JSON ' + JSON.stringify({ a9: 1, url: location.origin + location.pathname, at: new Date().toISOString(), tabs_in_nav: shown, tabs_all: tabs.length, rows: rows }));
})();'''


# ------------------------------------------------------------------------------------------------ static: the page file
class Pane(html.parser.HTMLParser):
    """Inside one pane's HTML: the notes (class note) and blocks before the first action, words in each note, buttons."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.notes, self.blocks_before, self.buttons, self.first_action_seen = [], 0, 0, False
        self.in_note, self.depth, self.buf, self.skip = 0, 0, [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style'):
            self.skip += 1
        if tag in ('button', 'select') or (tag == 'a' and 'btn' in (a.get('class') or '')) or (tag == 'input' and (a.get('type') or '') in ('submit', 'button')):
            self.buttons += 1
            self.first_action_seen = True
        if tag in ('div', 'p', 'table', 'h2', 'h3', 'h4', 'form') and not self.first_action_seen:
            self.blocks_before += 1
        if tag == 'div' and 'note' in (a.get('class') or '').split() and not self.in_note:
            self.in_note, self.depth, self.buf = 1, 1, []
            self.note_line, self.note_before = self.getpos()[0], not self.first_action_seen
        elif self.in_note and tag == 'div':
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.skip = max(0, self.skip - 1)
        if self.in_note and tag == 'div':
            self.depth -= 1
            if self.depth == 0:
                words = len(re.findall(r"[A-Za-z0-9$'’]+", ''.join(self.buf)))
                self.notes.append({'line': self.note_line, 'words': words, 'above_first_action': self.note_before,
                                   'text': re.sub(r'\s+', ' ', ''.join(self.buf)).strip()[:90]})
                self.in_note = 0

    def handle_data(self, data):
        if self.in_note and not self.skip:
            self.buf.append(data)


def static_rows(tree):
    path = os.path.join(tree, 'venueplay', 'app', 'hq.html')
    src = open(path, encoding='utf-8').read()
    nav = re.search(r'<div[^>]*id="hqNav"[^>]*>(.*?)\n  </div>', src, re.S)
    if not nav:
        raise ValueError('no #hqNav in %s' % path)
    tabs = [(m.group(1), re.sub(r'<[^>]+>|&amp;', lambda x: '&' if x.group(0) == '&amp;' else '', m.group(3)).strip(), bool(re.search(r'\bhidden\b', m.group(2))))
            for m in re.finditer(r'<button data-pane="([^"]+)"([^>]*)>(.*?)</button>', nav.group(1))]
    starts = [(m.start(), m.group(1)) for m in re.finditer(r'<div id="pane([A-Za-z]+)"', src)]
    rows = []
    line_of = lambda at: src.count('\n', 0, at) + 1
    for pane, label, hidden in tabs:
        want = 'pane' + pane[:1].upper() + pane[1:]
        hit = [(i, at) for i, (at, name) in enumerate(starts) if 'pane' + name == want]
        if not hit:
            rows.append({'tab': label, 'pane': pane, 'line': None, 'static': 'pane written by a script (not in hq.html): measure it with --snippet'})
            continue
        i, at = hit[0]
        end = starts[i + 1][0] if i + 1 < len(starts) else len(src)
        p = Pane()
        p.feed(src[at:end])
        p.close()
        rows.append({'tab': label, 'pane': pane, 'line': line_of(at), 'hidden_until_script': hidden, 'buttons': p.buttons,
                     'blocks_before_first_action': p.blocks_before if p.buttons else None, 'notes': [dict(n, line=n['line'] + line_of(at) - 1) for n in p.notes]})
    return tabs, rows


def grade_static(tabs, rows):
    out = []
    if len(tabs) > MAX_TABS_IN_ROW:
        out.append({'grade': 'TIDY', 'tab': '(all)', 'width': '-', 'why': '%d tabs in #hqNav (T7: over %d in one row); the section menu shows a share of them' % (len(tabs), MAX_TABS_IN_ROW)})
    for r in rows:
        for n in r.get('notes') or []:
            if n['words'] > NOTE_WORDS and n['above_first_action']:
                out.append({'grade': 'SHOULD', 'tab': r['tab'], 'width': 'static', 'why': 'a note of %d words above the first action (hq.html:%d: "%s")' % (n['words'], n['line'], n['text'])})
        if r.get('static'):
            out.append({'grade': 'INFO', 'tab': r['tab'], 'width': 'static', 'why': r['static']})
        elif not r['buttons']:
            out.append({'grade': 'INFO', 'tab': r['tab'], 'width': 'static', 'why': 'no action in the page file (the script writes them): measure with --snippet'})
        else:
            out.append({'grade': 'INFO', 'tab': r['tab'], 'width': 'static', 'why': '%d block(s) before the first action, %d action(s), %d note(s) (hq.html:%d)' % (
                r['blocks_before_first_action'], r['buttons'], len(r['notes']), r['line'])})
    return out


# ------------------------------------------------------------------------------------------------ grade measurements
def read_measurements(paths):
    runs = []
    for p in paths:
        for line in open(p, encoding='utf-8', errors='replace'):
            at = line.find('A9JSON ')
            text = line[at + 7:] if at >= 0 else line
            text = text.strip()
            if not text.startswith('{'):
                continue
            d = json.loads(text)
            if d.get('a9') == 1 and isinstance(d.get('rows'), list):
                runs.append(d)
    return runs


def grade_rows(runs):
    out = []
    for d in runs:
        for r in d['rows']:
            vh, w = int(r.get('viewport_h') or 0), r.get('width')
            if r.get('measured') is False or not vh:
                out.append({'grade': 'NOT MEASURED', 'tab': r.get('tab'), 'width': w, 'why': r.get('why') or 'no window height in the row'})
                continue
            screens = (r.get('scroll_h') or 0) / float(vh)
            fa = r.get('first_action_y')
            if fa is not None and fa > vh:
                out.append({'grade': 'SHOULD', 'tab': r['tab'], 'width': w, 'why': 'first action at y %d, below the first screen (%d high)' % (fa, vh)})
            if screens > MAX_SCREENS:
                out.append({'grade': 'TIDY', 'tab': r['tab'], 'width': w, 'why': '%.1f screens long (over %d)' % (screens, MAX_SCREENS)})
            out.append({'grade': 'INFO', 'tab': r['tab'], 'width': w, 'why': 'height %d (%.1f screens), first action y %s, %d of %d button(s) below the first screen' % (
                r.get('scroll_h') or 0, screens, fa if fa is not None else 'none', r.get('buttons_below') or 0, r.get('buttons') or 0)})
        if len(d['rows']) < (d.get('tabs_all') or 0):
            # every #hqNav tab of every section has a row (measured or not); fewer rows than tabs is a cut-off paste or an
            # old snippet that saw one section only: never a silent pass
            out.append({'grade': 'NOT MEASURED', 'tab': '(missing)', 'width': d['rows'][0].get('width') if d['rows'] else '-',
                        'why': '%d of %d #hqNav tab(s) have no row in this run (a cut-off paste, or a snippet that saw one section only)' % (
                            d['tabs_all'] - len(d['rows']), d['tabs_all'])})
        if (d.get('tabs_in_nav') or 0) > MAX_TABS_IN_ROW:
            out.append({'grade': 'TIDY', 'tab': '(all)', 'width': '-', 'why': '%d tabs showing in the nav (over %d in one row)' % (d['tabs_in_nav'], MAX_TABS_IN_ROW)})
    return out


ORDER = {'MUST': 0, 'SHOULD': 1, 'NOT MEASURED': 2, 'TIDY': 3, 'INFO': 4}


def report(rows, title, json_out):
    rows.sort(key=lambda r: (ORDER[r['grade']], str(r['tab']), str(r['width'])))
    print(title)
    print('grade | tab | width | what')
    for r in rows:
        print('%s | %s | %s | %s' % (r['grade'], r['tab'], r['width'], r['why']))
    n = {g: sum(1 for r in rows if r['grade'] == g) for g in ORDER}
    print('\n%d row(s): %d SHOULD, %d NOT MEASURED, %d TIDY, %d INFO' % (len(rows), n['SHOULD'], n['NOT MEASURED'], n['TIDY'], n['INFO']))
    if json_out:
        json.dump(rows, open(json_out, 'w'), indent=1)
    return 1 if n['SHOULD'] or n['MUST'] or n['NOT MEASURED'] else 0


def main(argv):
    a = list(argv[1:])
    json_out = None
    if '--json' in a:
        i = a.index('--json')
        if i + 1 >= len(a) or a[i + 1].startswith('-'):
            print(USAGE)
            return 2
        json_out = a[i + 1]
        del a[i:i + 2]
    if a == ['--snippet']:
        print(SNIPPET)
        return 0
    if a[:1] == ['--static'] and (len(a) == 1 or (len(a) == 3 and a[1] == '--tree')):
        tree = os.path.abspath(a[2]) if len(a) == 3 else os.path.dirname(HERE)
        try:
            tabs, rows = static_rows(tree)
        except (OSError, ValueError) as x:
            print('NOT READ: %s' % x)
            return 3
        return report(grade_static(tabs, rows), 'AUDIT A9 HQ LENGTH, static read of %s/venueplay/app/hq.html: %d tab(s)' % (tree, len(tabs)), json_out)
    if a[:1] == ['--grade'] and len(a) >= 2 and not any(x.startswith('-') for x in a[1:]):
        try:
            runs = read_measurements(a[1:])
        except (OSError, ValueError) as x:
            print('NOT READ: %s' % x)
            return 3
        if not runs:
            print('NOT READ: no A9JSON measurement in %s (paste the snippet\'s console line into the file)' % ', '.join(a[1:]))
            return 3
        return report(grade_rows(runs), 'AUDIT A9 HQ LENGTH, %d measured run(s): %s' % (len(runs), ', '.join(sorted(set(str(r.get('url')) for r in runs)))), json_out)
    print(USAGE)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
