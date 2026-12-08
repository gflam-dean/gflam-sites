#!/usr/bin/env python3
"""STEP 0 OF A RELEASE: EVERY SUITE THE GATE RUNS IS PINNED IN tools/gate-labels.json, CHECKED BEFORE ANYTHING ELSE
(Jobs 533, 23 Nov 2026). Read-only, about a tenth of a second, runs no suite.

Until now a suite added without its label in tools/gate-labels.json was found by the LAST local check of the gate
(release-check.py labels_ledger, "no gate check was added unseen"), after hours of Chrome, and a release that was
signed and pushed on the hook's gate had already spent them. A suite's label is its file name: release-check.py runs
every tools/*.test.py, tools/staging/*.test.py and venueplay-backend/tools/*.test.py (less RUN_BY_HAND there) and judges each under ok(<file name>). This lists, by name, every such
suite whose file name is not pinned, with the exact fix line. It keeps the existing refusals: labels_ledger still runs
in the gate and still refuses on a label that disappeared or appeared; this only moves the commonest case first.

Used by tools/release.py (step 0). Also runnable on its own:   python3 tools/gate-labels-early.py [ROOT]
Exit 0 all pinned, 1 something unpinned (named), 3 the ledger or tree could not be read (refuses: never a quiet pass).
Not checked here, and still judged by the full gate: count-carrying labels ('N checks'), labels of non-suite checks,
suites outside tools/ (jsc suites run by release-check.py itself), a pinned label whose suite is gone.
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import ast, io, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = ('add the name(s) above to the "labels" list of tools/gate-labels.json, one line each, in sorted place, each followed by a comma; '
       'if a name sorts LAST, put the comma on the line above it and none after it (the last entry has no comma: a trailing comma makes '
       'the file invalid JSON); then add a mutation row to tools/prove-checks.py and commit; the long form is '
       'python3 tools/release-check.py --local --update-labels')


def run_by_hand(root):
    """Names in release-check.py RUN_BY_HAND: suites the gate does not run, so they carry no label of their own."""
    try:
        tree = ast.parse(io.open(os.path.join(root, 'tools', 'release-check.py'), encoding='utf-8').read())
    except (OSError, SyntaxError):
        return set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(getattr(t, 'id', '') == 'RUN_BY_HAND' for t in node.targets) \
                and isinstance(node.value, ast.Dict):
            return {k.value for k in node.value.keys if isinstance(k, ast.Constant) and isinstance(k.value, str)}
    return set()


def suites_the_gate_runs(root):
    out = set()
    for sub in ('tools', os.path.join('tools', 'staging')):
        d = os.path.join(root, sub)
        if os.path.isdir(d):
            out.update(f for f in os.listdir(d) if f.endswith('.test.py') and os.path.isfile(os.path.join(d, f)))
    # RUN_BY_HAND is NOT subtracted: release-check.py's own loop (suites) runs and labels every tools/*.test.py, as this
    # does (review 23 Nov, SHOULD 3). A hand-run suite is kept outside tools/ (purge-closed-player-data.test.py is).
    # venueplay-backend/tools/*.test.py too (5 Dec 2026, A5 R2/R3), as the gate's loop now runs them: there, and only
    # there, a RUN_BY_HAND name is left out, because the gate skips it and so gives it no label.
    d = os.path.join(root, 'venueplay-backend', 'tools')
    if os.path.isdir(d):
        hand = run_by_hand(root)
        out.update(f for f in os.listdir(d) if f.endswith('.test.py') and os.path.isfile(os.path.join(d, f))
                   and f not in hand)
    return out


def pinned_labels(root):
    """The pinned set, or raises ValueError (a missing or unreadable ledger is a refusal, not 'nothing pinned')."""
    p = os.path.join(root, 'tools', 'gate-labels.json')
    try:
        labels = json.load(io.open(p, encoding='utf-8'))['labels']
        if not isinstance(labels, list):
            raise ValueError('labels is not a list')
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise ValueError('tools/gate-labels.json cannot be read (%s)' % e)
    return set(labels)


def unpinned_suites(root):
    """Sorted suite file names the gate runs that tools/gate-labels.json does not pin."""
    return sorted(suites_the_gate_runs(root) - pinned_labels(root))


def report(root):
    """(ok, lines). Lines are what release.py prints; the last one is the exact fix when not ok."""
    try:
        missing = unpinned_suites(root)
    except ValueError as e:
        return False, ['REFUSED: ' + str(e)]
    if not missing:
        return True, ['every suite the gate runs is pinned in tools/gate-labels.json']
    lines = ['%d suite(s) the gate runs are NOT pinned in tools/gate-labels.json (the full gate would only say so at its last check):' % len(missing)]
    lines += ['  ' + m for m in missing[:30]] + (['  ... and %d more' % (len(missing) - 30)] if len(missing) > 30 else [])
    lines.append('Fix: ' + FIX)
    lines.append('JSON lines to insert: ' + ' '.join('"%s",' % m for m in missing[:5]))
    return False, lines


def main(argv):
    root = os.path.abspath(argv[0]) if argv else os.path.dirname(HERE)
    good, lines = report(root)
    print('\n'.join(lines))
    return 0 if good else (3 if lines and lines[0].startswith('REFUSED') else 1)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
