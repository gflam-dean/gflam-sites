#!/usr/bin/env python3
"""THE TWO RELEASE LANES DO WHAT THEY SAY, WITHOUT A NETWORK (Jobs 442, 16 Nov 2026).

    python3 tools/release-lanes.test.py

A bare git repository in a temp folder stands in for GitHub; a clone of it stands in for this checkout. Workers,
Pages, the test server, the gate tools and the signing key are fakes on tools/release-lanes.py's Ops. Proven here:

  ROLLBACK  refuses a target that is not in the record of live-checked releases (unless --to AND --reason); refuses
            past a migration that would break the older code (and takes an additive one); picks the release before
            the live one by default; never force-pushes, never rewrites history (main's old head is an ancestor of the
            rollback commit); puts each changed Worker back with --emergency="rollback to <sha8>"; keeps migrations and
            the record as they are on main; plan mode pushes nothing
  URGENT    refuses a billing change (by path, and by a money hunk in a Worker); runs the money/sign-in/player suites
            and the real-night dry run; signs a record the hook accepts; falls back to the rollback lane when the
            after-gate is red, and never rolls back when a step could not run
  HOOK      lets through only bookkeeping, a true rollback and a signed urgent tree; anything else gets the gate
Every git call goes to a local path. GATELIB_NO_CHROME: it names verify-live.py only as a fake tool; it starts no browser.
"""
import importlib.util, io, json, os, re, shutil, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASS, FAIL = [0], [0]


def ok(label, good, detail=''):
    (PASS if good else FAIL)[0] += 1
    print('  %s  %s%s' % ('PASS' if good else 'FAIL', label, ('  (%s)' % (detail,)) if detail and not good else ''))


TMP = tempfile.mkdtemp(prefix='release-lanes-')
os.environ['VP_LANES_LOG_DIR'] = os.path.join(TMP, 'logs')
os.environ['VP_LANES_FAULTS'] = os.path.join(TMP, 'INBOX.md')
HOOKS = os.path.join(TMP, 'no-hooks'); os.makedirs(HOOKS)
ENV = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@t', GIT_COMMITTER_NAME='t', GIT_COMMITTER_EMAIL='t@t',
           GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1')
for k in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR'):
    ENV.pop(k, None)

spec = importlib.util.spec_from_file_location('release_lanes_under_test', os.path.join(ROOT, 'tools', 'release-lanes.py'))
L = importlib.util.module_from_spec(spec)
spec.loader.exec_module(L)

GAME = 'venueplay-backend/worker/venueplay-game.js'
API = 'venueplay-backend/worker/venueplay-api-FULL.js'
WORKERS = {GAME: 'venueplay-game', API: 'venueplay-api'}
KEY = b'k' * 32


def sh(cwd, *args):
    return subprocess.run(['git'] + list(args), cwd=cwd, env=ENV, capture_output=True, text=True)


def write(cwd, rel, text):
    p = os.path.join(cwd, rel)
    os.makedirs(os.path.dirname(p) or cwd, exist_ok=True)
    io.open(p, 'w', encoding='utf-8').write(text)


def commit(cwd, files, msg):
    for rel, text in files.items():
        if text is None:
            sh(cwd, 'rm', '-q', rel)
        else:
            write(cwd, rel, text)
    sh(cwd, 'add', '-A'); sh(cwd, 'commit', '-q', '-m', msg)
    return sh(cwd, 'rev-parse', 'HEAD').stdout.strip()


def push(cwd):
    r = sh(cwd, 'push', '-q', 'origin', 'HEAD:refs/heads/main')
    assert r.returncode == 0, r.stderr


def worker(stamp, body='play()'):
    return "const BUILD = '16 Nov 2026, 10:00 · %s';\nfunction f() { %s }\n" % (stamp, body)


class Fake(L.Ops):
    """Real git on temp folders; everything else is pretend."""

    def __init__(self, root, rcs=None, stale_rounds=1, server=(True, ''), key=KEY):
        L.Ops.__init__(self, root)
        self.calls, self.gitcalls, self.rcs = [], [], rcs or {}
        self.healths = {}
        self.stale_rounds, self.server, self._key = stale_rounds, server, key
        self.spawned, self.t = [], 1000.0

    def env(self):
        return dict(ENV)

    def git(self, cwd, *args):
        self.gitcalls.append(args)
        return L.Ops.git(self, cwd, *args)

    def run(self, argv, cwd, say, env=None):
        self.calls.append(list(argv))
        tool = os.path.basename(argv[1])
        if tool == 'deploy-worker.py':
            f = argv[-1]
            self.healths[argv[-2]] = 'build ' + L.stamp_in(io.open(os.path.join(cwd, f), encoding='utf-8').read())
        if tool == 'verify-live.py' and '--stamp' in argv:
            write(cwd, '.verify-live.json', json.dumps({'commit': 'x', 'n': len(self.calls)}))
        rc = self.rcs.get(tool, 0)
        return rc(argv) if callable(rc) else rc

    def health(self, name):
        return self.healths.get(name, 'build 00000000')

    def stale_pages(self, root, files):
        self.stale_rounds -= 1
        return list(files) if self.stale_rounds >= 0 else []

    def server_suites(self, root, suites, say):
        self.calls.append(['server'] + list(suites))
        res = {s: {'rc': 0, 'last': 'ok', 'checks': 5} for s in suites}
        return self.server[0], self.server[1], res, L.tree_of(self, root, 'HEAD')

    def key(self):
        return (self._key, '') if self._key else (None, 'no key')

    def spawn(self, argv, cwd, log):
        self.spawned.append(argv)
        return 4242

    def sleep(self, s):
        self.t += s

    def now(self):
        return self.t


class Say:
    def __init__(self):
        self.lines, self.path = [], ''

    def __call__(self, line=''):
        self.lines.append(re.sub(r'\x1b\[[0-9;]*m', '', line))

    def text(self):
        return '\n'.join(self.lines)


N = [0]


def fresh():
    """origin + clone. History: A (recorded), B (recorded), C (live on main, recorded). Returns dict of shas."""
    N[0] += 1
    bare = os.path.join(TMP, 'o%d.git' % N[0]); clone = os.path.join(TMP, 'c%d' % N[0])
    subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', bare], env=ENV, check=True)
    subprocess.run(['git', 'clone', '-q', bare, clone], env=ENV, check=True, capture_output=True)
    sh(clone, 'checkout', '-q', '-b', 'main'); sh(clone, 'config', 'core.hooksPath', HOOKS)
    s = {}
    s['A'] = commit(clone, {'venueplay/tv.html': '<p>A</p>\n', GAME: worker('aaaaaaaa'), API: worker('11111111', 'bill()'),
                            'venueplay-backend/supabase/venueplay-100-base.sql': 'create table t (a int);\n',
                            L.RECORD: L.record_text([])}, 'A')
    s['B'] = commit(clone, {'venueplay/tv.html': '<p>B</p>\n', GAME: worker('bbbbbbbb')}, 'B')
    s['C'] = commit(clone, {'venueplay/tv.html': '<p>C</p>\n', 'venueplay/app/trivia/play.html': '<p>new</p>\n',
                            GAME: worker('cccccccc'),
                            'venueplay-backend/supabase/venueplay-101-add.sql': 'alter table t add column b text;\n'}, 'C')
    s['R'] = commit(clone, {L.RECORD: L.record_text([{'sha': s['A'], 'lane': 'release'}, {'sha': s['B'], 'lane': 'release'},
                                                       {'sha': s['C'], 'lane': 'release'}])}, 'record')
    push(clone)
    return bare, clone, s


def remote(bare):
    return sh(bare, 'rev-parse', 'refs/heads/main').stdout.strip()


def forced(gitcalls):
    return [a for a in gitcalls if 'push' in a and any(x in ('-f', '--force', '--force-with-lease', '--mirror') or
                                                         x.startswith(('+', '--force')) for x in a)]


print('ROLLBACK LANE')
bare, clone, s = fresh()
# 1. default target = the release before the live one, plan pushes nothing
ops, say = Fake(clone), Say()
rc = L.rollback(ops, say, go=False, root=clone, workers=WORKERS)
ok('plan: exit 0 and the default target is the live-checked release before main (B)', rc == 0 and ('%s (the live-checked release before' % s['B'][:8]) in say.text(), say.text()[-300:])
ok('plan: nothing pushed, nothing deployed', remote(bare) == s['R'] and not any('deploy-worker.py' in ' '.join(c) for c in ops.calls))
ok('plan: the additive migration since B is named fine', 'fine: venueplay-backend/supabase/venueplay-101-add.sql' in say.text())

# 2. a target not in the record is refused without --to + --reason
x = commit(clone, {'venueplay/tv.html': '<p>X unrecorded</p>\n'}, 'X'); push(clone)
y = commit(clone, {'venueplay/tv.html': '<p>Y</p>\n'}, 'Y'); push(clone)
ops, say = Fake(clone), Say()
rc = L.rollback(ops, say, go=True, to=x, root=clone, workers=WORKERS)
ok('refuses a target that is not live-checked (--to with no --reason)', rc == 1 and 'is not in tools/live-releases.json' in say.text(), say.text()[-200:])
ok('  and pushed nothing', remote(bare) == y)
rc = L.rollback(Fake(clone), Say(), go=False, to=x, reason='the venue is mid-game and B is too old', root=clone, workers=WORKERS)
ok('the same target is allowed with --to AND --reason', rc == 0)

# 3. main is NOT recorded (Y never passed its checks): the default is the newest recorded release, C
ops, say = Fake(clone), Say()
rc = L.rollback(ops, say, go=False, root=clone, workers=WORKERS)
ok('main not live-checked: the default is the newest live-checked release (C)', rc == 0 and s['C'][:8] + ' (the newest live-checked' in say.text(), say.text()[-300:])

# 4. a breaking migration between target and main refuses; --allow-migration with a reason overrides
bare, clone, s = fresh()
d = commit(clone, {'venueplay/tv.html': '<p>D</p>\n', 'venueplay-backend/supabase/venueplay-102-drop.sql':
                   '-- drops the old column\nalter table t drop column b;\n'}, 'D'); push(clone)
ops, say = Fake(clone), Say()
rc = L.rollback(ops, say, go=True, to=s['B'], root=clone, workers=WORKERS)
ok('refuses to roll back past a migration that drops a column', rc == 1 and 'BREAKS THE OLDER CODE: venueplay-backend/supabase/venueplay-102-drop.sql' in say.text(), say.text()[-300:])
ok('  and pushed nothing', remote(bare) == d)
rc = L.rollback(Fake(clone), Say(), go=False, to=s['B'], reason='read it: nothing old reads column b',
                allow=('venueplay-102-drop.sql',), root=clone, workers=WORKERS)
ok('--allow-migration <file> with --reason lets it through (plan)', rc == 0)
rc = L.rollback(Fake(clone), Say(), go=False, to=s['B'], allow=('venueplay-102-drop.sql',), root=clone, workers=WORKERS)
ok('--allow-migration without --reason does not', rc == 1)

# 5. the real thing, on fakes: revert, never force, Workers back with --emergency, checks run
bare, clone, s = fresh()
ops, say = Fake(clone, stale_rounds=2), Say()
rc = L.rollback(ops, say, go=True, root=clone, workers=WORKERS)
new = remote(bare)
ok('GO: exit 0 and main moved to a new rollback commit', rc == 0 and new not in s.values(), say.text()[-400:])
ok('GO: history kept, the old head is an ancestor of the rollback commit', sh(clone, 'merge-base', '--is-ancestor', s['R'], new).returncode == 0)
sh(clone, 'fetch', '-q', 'origin')
diff = sh(clone, 'diff', '--name-only', s['B'], new).stdout.split()
ok('GO: every file is B\'s except the migrations and the record', sorted(diff) == sorted(['venueplay-backend/supabase/venueplay-101-add.sql', L.RECORD]), diff)
ok('GO: a page added after B is gone again', sh(clone, 'cat-file', '-e', new + ':venueplay/app/trivia/play.html').returncode != 0)
ok('GO: never a force push', not forced(ops.gitcalls) and any('push' in a for a in ops.gitcalls))
dep = [c for c in ops.calls if os.path.basename(c[1]) == 'deploy-worker.py']
ok('GO: the game Worker went back with --emergency="rollback to <B8>", the billing Worker untouched',
   len(dep) == 1 and '--emergency=rollback to %s' % s['B'][:8] in dep[0] and dep[0][-2:] == ['venueplay-game', GAME], dep)
ok('GO: /health answers B\'s stamp', ops.healths.get('venueplay-game') == 'build bbbbbbbb')
ok('GO: waited for Pages, then the live checks (release-check --live, verify-live without --stamp)',
   [os.path.basename(c[1]) for c in ops.calls][-2:] == ['release-check.py', 'verify-live.py'] and '--stamp' not in ops.calls[-1]
   and 'still on the other build' in say.text())
ok('GO: the temporary worktree is gone', sh(clone, 'worktree', 'list').stdout.count('\n') == 1)
ok('GO: a message for Dean was written', 'FOR DEAN: Rolled back main to %s' % s['B'][:8] in say.text())
try:
    ops.git(clone, 'push', '--force', 'origin', 'HEAD:main'); refused = False
except L.Stop:
    refused = True
ok('Ops.git itself refuses a force push', refused)

# 6. a Worker that does not answer the old stamp stops the lane
bare, clone, s = fresh()
ops = Fake(clone, stale_rounds=0)
ops.health = lambda name: 'build cccccccc'
say = Say()
rc = L.rollback(ops, say, go=True, root=clone, workers=WORKERS)
ok('a rolled-back Worker still answering the new stamp stops the lane', rc == 1 and 'answers' in say.text() and 'after its rollback deploy' in say.text())

# 7. live checks red after the rollback: exit 1 and a line for a person
bare, clone, s = fresh()
ops, say = Fake(clone, rcs={'verify-live.py': 1}, stale_rounds=0), Say()
rc = L.rollback(ops, say, go=True, root=clone, workers=WORKERS)
ok('live checks red after the rollback: exit 1 and the INBOX is told', rc == 1 and 'ROLLED BACK but the live checks are red' in io.open(os.environ['VP_LANES_FAULTS']).read())

# 8. (5 Dec 2026, round 2) the rollback lane's Worker step stopping with deploy-worker's exit 4 (bindings LOST) or 5 (not
# confirmed): the Stop sends the person to the Cloudflare dashboard FIRST, because R5 redeploys the old FILE, which keeps only
# the bindings still there; never to run the rollback lane again
for _code in (4, 5):
    bare, clone, s = fresh()
    ops, say = Fake(clone, rcs={'deploy-worker.py': _code}, stale_rounds=0), Say()
    rc = L.rollback(ops, say, go=True, root=clone, workers=WORKERS)
    t = say.text()
    ok('R5 stopped by deploy-worker exit %d: exit 1, names the code, the dashboard Deployments FIRST, no "--rollback --go"' % _code,
       rc == 1 and 'did not go back up (exit %d' % _code in t and 'Deployments > the previous version' in t and 'FIRST' in t
       and '--rollback --go' not in t.split('did not go back up')[1], t[-400:])

print('\nMIGRATIONS')
cm = L.classify_migration
ok('additive: create table, add a nullable column, an index', cm('create table x (a int);\nalter table x add column b text;\ncreate index i on x(a);')[0] == [])
ok('breaking: drop table', cm('drop table x;')[0] != [])
ok('breaking: rename column', cm('alter table x rename column a to b;')[0] != [])
ok('breaking: NOT NULL with no default', cm('alter table x add column c text not null;')[0] != [])
ok('additive: NOT NULL with a default', cm("alter table x add column c text not null default 'a';")[0] == [])
ok('breaking: set not null', cm('alter table x alter column a set not null;')[0] != [])
ok('a word in a comment is not a statement', cm('-- we do not drop table x here\ncreate table y (a int);')[0] == [])
ok('locking a table the migration creates is fine; revoking on an older one is not',
   cm('create table public.n (a int);\nrevoke all on public.n from public, anon, authenticated;')[0] == []
   and cm('revoke all on public.old from anon;')[0] != []
   and cm('create or replace function public.f(a int) returns int as $$ select 1 $$ language sql;\n'
          'revoke execute on function public.f(int) from anon;')[0] == [])
ok('emptying its own backup table is fine; deleting from an older table is not',
   cm('create table b (a int);\ndelete from b;')[0] == [] and cm('delete from vp_players where x = 1;')[0] != []
   and cm('create trigger t before truncate on public.x for each row execute function f();')[0] == [])
ok('a replaced policy is fine, a dropped one is not', cm('drop policy p on x;\ncreate policy p on x using (true);')[0] == [] and cm('drop policy p on x;')[0] != [])

print('\nURGENT LANE')
CHROME = ['phone-signin-in-chrome.test.py', 'billing-words-in-chrome.test.py', 'tv-sting-in-chrome.test.py',
          'signin-logo-in-chrome.test.py', 'trivia-ux-in-chrome.test.py', L.DRY_RUN_SUITE, 'consent-split-in-chrome.test.py']
KW = dict(workers=WORKERS, chrome=CHROME, mac_only=('signin-logo-in-chrome.test.py',),
          impact=lambda b, h: ['tools/tv-sting-in-chrome.test.py'], naming=lambda f: ['tools/trivia-ux-in-chrome.test.py'],
          accepted_suite=lambda name, e: '' if e.get('rc') == 0 else 'red')
bare, clone, s = fresh()
commit(clone, {'venueplay/app/billing.html': '<p>pay</p>\n'}, 'billing page')
say = Say()
rc = L.urgent(Fake(clone), say, 'trivia frozen', go=False, root=clone, **KW)
ok('refuses a billing page change', rc == 1 and 'venueplay/app/billing.html (a billing file by its name)' in say.text(), say.text()[-200:])

bare, clone, s = fresh()
commit(clone, {GAME: worker('dddddddd', 'play(); stripeCharge()')}, 'game worker touches stripe')
say = Say()
rc = L.urgent(Fake(clone), say, 'bingo stuck', go=False, root=clone, **KW)
ok('refuses a game Worker hunk that mentions Stripe', rc == 1 and 'BILLING: %s' % GAME in say.text(), say.text()[-200:])

# Jobs 533: the guard reads billing FILES and IDENTIFIERS, never the free word in question or comment text.
Q = "const Q = {q: 'What has a zebra got on its coat? A stripe, a price tag, a charge of the light brigade, a refund.'};"
bare, clone, s = fresh()
commit(clone, {GAME: worker('a1a1a1a1', "play();\n  // the question about a stripe\n  'What has a zebra got on its coat?',")}, 'trivia question, pure comment about a stripe')
say = Say()
rc = L.urgent(Fake(clone), say, 'trivia question text', go=False, root=clone, **KW)
ok('a pure // comment saying stripe and a money-free question row are NOT billing', rc == 0 and 'BILLING' not in say.text(), say.text()[-300:])

bare, clone, s = fresh()
commit(clone, {'venueplay/tv.html': '<p>Which animal has a stripe? Pay with Stripe. The price is right.</p>\n'}, 'page prose')
say = Say()
rc = L.urgent(Fake(clone), say, 'tv wording', go=False, root=clone, **KW)
ok('a served page whose prose says stripe / Stripe / price is NOT billing', rc == 0 and 'BILLING' not in say.text(), say.text()[-300:])

bare, clone, s = fresh()
commit(clone, {GAME: worker('d4d4d4d4', 'play(); stripeCharge()')}, 'old billing line already on main'); push(clone)
commit(clone, {GAME: worker('e5e5e5e5', 'play(); stripeCharge()')}, 'only the stamp line changes; the billing line is unchanged context')
say = Say()
rc = L.urgent(Fake(clone), say, 'stamp only', go=False, root=clone, **KW)
ok('a billing identifier on an UNCHANGED context line next to an edit is not a billing change', rc == 0 and 'BILLING' not in say.text(), say.text()[-300:])

# THE REVIEW'S HOSTILE DIFFS (23 Nov): the billing code lives in the game and api Workers, not in files named billing.
def _case(name, path, before, after, refused):
    bare_, clone_, s_ = fresh()
    base_ = sh(clone_, 'rev-parse', 'HEAD').stdout.strip()
    commit(clone_, {path: before}, 'case base ' + name); push(clone_)
    base_ = sh(clone_, 'rev-parse', 'HEAD').stdout.strip()
    head_ = commit(clone_, {path: after}, 'case ' + name)
    hits = L.billing_hits(Fake(clone_), clone_, base_, head_)
    ok('%s: %s' % ('REFUSED' if refused else 'passes', name), bool(hits) == refused, hits)


def _js(*lines):
    return "const BUILD = 'x';\n" + '\n'.join('  ' + l for l in lines) + '\nfunction tail() {}\n'


_CTX = ['function a() {}', 'function b() {}', 'function c() {}']
for _name, _b, _a, _r in [
    ('renamed Stripe client charges.create', "client.charges.create({amount: 250});", "client.charges.create({amount: 300});", True),
    ('PRICE_PER_TEAM changed', "const PRICE_PER_TEAM = 250;", "const PRICE_PER_TEAM = 300;", True),
    ('VPA_STANDARD_RATE (the price) changed', "const VPA_STANDARD_RATE = 3.00;", "const VPA_STANDARD_RATE = 3.50;", True),
    ('VPA_FREE_MONTH_DAYS changed', "const VPA_FREE_MONTH_DAYS = 30;", "const VPA_FREE_MONTH_DAYS = 60;", True),
    ('VPA_OVERAGE_CENTS changed', "const VPA_OVERAGE_CENTS = 200;", "const VPA_OVERAGE_CENTS = 300;", True),
    ('OVERAGE_ABSOLUTE_MAX changed', "const OVERAGE_ABSOLUTE_MAX = 500;", "const OVERAGE_ABSOLUTE_MAX = 5000;", True),
    ('VPB_OLD_RATE_TENURE_MONTHS changed', "const VPB_OLD_RATE_TENURE_MONTHS = 6;", "const VPB_OLD_RATE_TENURE_MONTHS = 1;", True),
    ('VPA_EXTRAS_MOVE_MAX_CENTS changed', "const VPA_EXTRAS_MOVE_MAX_CENTS = 3000;", "const VPA_EXTRAS_MOVE_MAX_CENTS = 30000;", True),
    ('MIN_TRIAL changed', "const MIN_TRIAL = 3;", "const MIN_TRIAL = 0;", True),
    ('TRIAL_DAYS changed', "const TRIAL_DAYS = 30;", "const TRIAL_DAYS = 60;", True),
    ('trial_period_days changed', "p.trial_period_days = 30;", "p.trial_period_days = 90;", True),
    ('coupon changed', "p.coupon = 'HALF';", "p.coupon = 'FREE';", True),
    ('GST_RATE changed', "const GST_RATE = 0.1;", "const GST_RATE = 0;", True),
    ('camelCase oldRate changed', "const oldRate = 2;", "const oldRate = 1;", True),
    ('paid_until moved', "v.paid_until = soon(v);", "v.paid_until = later(v);", True),
    ('discount added', "play();", "const discount = 0.5;", True),
    ('Stripe.charges.create( chained', "play();", "Stripe.charges.create({});", True),
    ('webhook check REMOVED (WH_SECRET)', "if (!verify(sig, env.WH_SECRET)) return bad();\n  play();", "play();", True),
    ('a DELETED billing line (stripeCharge removed)', "stripeCharge(v);\n  play();", "play();", True),
    ('a DELETED price line', "const priceCents = 250;\n  play();", "play();", True),
    ('trivia-shaped row with no money word is exempt', "'x',", "['Which animal has black and white coats?', 'Zebra', 'Lion'],", False),
    ('trivia row with stripe, price, charge REFUSES now (fail closed; no trivia data lives in the Worker)', "'x',", "'What has a zebra? A stripe, a price tag, a charge.',", True),
    ('trivia row: a question ABOUT the band Stripe REFUSES (fail closed, decided)', "'x',", "['Is Stripe a band?', 'Yes', 'No', 'The White Stripes'],", True),
    ('T01 row of quoted strings holding trial_days', "['a', '30'],", "['trial_days', '60'],", True),
    ('T02 row of quoted strings holding price', "['a', '4'],", "['price', '5'],", True),
    ('T06 Stripe form body row', "'x',", "'amount=400&currency=aud',", True),
    ('T07 split call row invoiceitems', "'x',", "'invoiceitems',", True),
    ('T08 select row of column names', "'x',", "'select=max_players,pending_players',", True),
    ('T09 snake_case table row', "'x',", "'vp_venue_billing',", True),
    ('M8 a Stripe price id alone on a string row', "'x',", "'price_1AbcDEFghiJKLmnopQRS',", True),
    ('M8 an sk_live_ key alone on a string row', "'x',", "'sk_live_abc123',", True),
    ('M9 a .products method chain on its own line (no other word)', "await x", "await x\n  .products", True),
    ('N02 bare number row with a trailing neutral comment', "const PRICE_TABLE = {\n  a: 200,\n  b: 400, // per team\n};", "const PRICE_TABLE = {\n  a: 200,\n  b: 4000, // per team\n};", True),
    ('K05 billed', "const billed = 3;", "const billed = 4;", True),
    ('K06 credit', "const credit = 300;", "const credit = 0;", True),
    ('K07 tax', "const TAX = 0.1;", "const TAX = 0;", True),
    ('K08 uplift', "const UPLIFT_AFTER = 3;", "const UPLIFT_AFTER = 1;", True),
    ('a pure // comment line saying charge the venue twice', "play();", "play();\n  // now charge the venue twice", False),
    ('mixed line: code plus a charge comment is judged whole', "play();", "play(); // now charge the venue twice", True),
    ('code line holding a string with stripe is judged whole', "const q = 'x';", "const q = 'What has a zebra? A stripe.';", True),
    ('block comment saying price and trial is NOT exempt (fails closed)', "play();", "/* the price and the trial are elsewhere */\n  play();", True),
    ('REVIEW2 H03 template ${price*2}', "const t = `total ${price}`;", "const t = `total ${price * 2}`;", True),
    ('REVIEW2 H06 /* c */ const PRICE_PER_TEAM', "play();", "/* c */ const PRICE_PER_TEAM = 4;", True),
    ('REVIEW2 H07 regex // then PRICE', "play();", "s.replace(/\\/\\//g, ''); const PRICE = 4;", True),
    ('REVIEW2 H08 continuation * PRICE * 2', "const t = a *\n  PRICE;", "const t = a *\n  * PRICE * 2;", True),
    ('REVIEW2 H09 settle constant', "const settle = 250;", "const settle = 300;", True),
    ('REVIEW2 H10 fee constant', "const fee = 250;", "const fee = 300;", True),
    ('REVIEW2 H11 tariff constant', "const tariff = 3;", "const tariff = 4;", True),
    ('REVIEW2 H12 tier constant', "const tier = 3;", "const tier = 4;", True),
    ('REVIEW2 H14 dues constant', "const dues = 3;", "const dues = 4;", True),
    ('REVIEW2 H15 month_free constant', "const month_free = 30;", "const month_free = 60;", True),
    ('REVIEW2 H17 number under an unchanged PRICE_TABLE line', "const PRICE_TABLE = {\n  a: 200,\n  b: 400,\n};", "const PRICE_TABLE = {\n  a: 200,\n  b: 4000,\n};", True),
    ('REVIEW2 H18 Stripe call split over lines', "await x\n  .create(y);", "await x\n  .invoices\n  .create(z);", True),
    ('REVIEW2 H25 // inside a kept string then price', "play();", "const u = \"//cdn\"; const price = 2;", True),
    ('REVIEW2 H27 */ const PRICE', "play();", "*/ const PRICE = 4;", True),
    ('tenure only (no other billing word)', "const tenureMonths = 6;", "const tenureMonths = 1;", True),
    ('neutral: cost word', "const cost = 3;", "const cost = 4;", True),
    ('a plain number edit under a game name passes', "const MAX_BALLS = 75;", "const MAX_BALLS = 90;", False),
    ('pure game commit (ball call fix)', "state.balls.push(next);", "state.balls.push(next); state.lastBall = next;", False),
    ('pure game commit (coaster name)', "const venueName = row.name;", "const venueName = row.name || 'Coaster';", False),
]:
    _case(_name, GAME, _js(*(_CTX + _b.split('\n  '))), _js(*(_CTX + _a.split('\n  '))), _r)
_case('SQL migration updating vp_billing_*', 'venueplay-backend/supabase/venueplay-300-x.sql', 'select 1;\n', 'update vp_billing_accounts set a = 1;\n', True)
_case('ANY SQL migration is refused (urgent = game fixes only): a game table', 'venueplay-backend/supabase/venueplay-301-x.sql', 'select 1;\n', 'alter table vp_bingo_draws add column note text;\n', True)
_case('REVIEW2 H29 SQL change to a neutral column', 'venueplay-backend/supabase/venueplay-303-x.sql', 'select 1;\n', 'update vp_venues set tariff_id = 3;\n', True)
_case('REVIEW2 H31 backend json {"plan": 4}', 'venueplay-backend/worker/plans.json', '{"plan": 3}\n', '{"plan": 4}\n', True)
_case('worker-dir JSON with a Stripe price id', 'venueplay-backend/worker/prices.json', '{"a": 1}\n', '{"price_1MabcdefghijklmnOP": 1}\n', True)


# ---- THIRD REVIEW: STRUCTURE (game files only; BILLING_FUNCS), on the REAL files ----
REAL_G = io.open(os.path.join(ROOT, L.GAME_WORKER), encoding='utf-8').read()
REAL_A = io.open(os.path.join(ROOT, 'venueplay-backend/worker/venueplay-api-FULL.js'), encoding='utf-8').read()
APIPATH = 'venueplay-backend/worker/venueplay-api-FULL.js'


def _ln(text, expect, fn=None):
    """1-based number of the line holding `expect`, found BY ITS TEXT (line numbers move whenever a branch lands).
    With fn: the first such line inside that top-level function (from its head to the next column-0 closing brace).
    Without fn: the line must be the ONLY one in the file that holds the text."""
    lines = text.split('\n')
    if fn:
        head = [i for i, l in enumerate(lines) if re.match(r'(async )?function %s\(' % re.escape(fn), l)]
        assert len(head) == 1, ('function head not found exactly once', fn, len(head))
        for i in range(head[0], len(lines)):
            if expect in lines[i]:
                return i + 1
            if i > head[0] and lines[i].startswith('}'):
                break
        raise AssertionError(('text not inside function', fn, expect))
    hits = [i + 1 for i, l in enumerate(lines) if expect in l]
    assert len(hits) == 1, ('text must appear on exactly one line', expect, hits)
    return hits[0]


def _real(name, path, text, lineno, expect, newline, refused):
    """Change ONE real line (lineno, which must contain `expect`) of a real file; newline None deletes it."""
    lines = text.split('\n')
    assert expect in lines[lineno - 1], (name, lines[lineno - 1][:90])
    after = lines[:lineno - 1] + ([] if newline is None else [lines[lineno - 1].replace(expect, newline)]) + lines[lineno:]
    bare_, clone_, s_ = fresh()
    commit(clone_, {path: text}, 'real base'); push(clone_)
    base_ = sh(clone_, 'rev-parse', 'HEAD').stdout.strip()
    head_ = commit(clone_, {path: '\n'.join(after)}, name)
    hits = L.billing_hits(Fake(clone_), clone_, base_, head_)
    ok('REAL %s: %s' % ('REFUSED' if refused else 'passes', name), bool(hits) == refused, hits)


_real('F02 accountBilledTotal drops the cancel_at_period_end skip', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'if (v.cancel_at_period_end) return n;', 'accountBilledTotal'), 'if (v.cancel_at_period_end) return n;', None, True)
_real('F03 chargeNightOverage bills past what the host approved', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'Math.min(counted, ceiling)', 'chargeNightOverage'), 'Math.min(counted, ceiling)', 'counted', True)
_real('F04 the demo-never-billed guard deleted', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'if (isDemoSession(session)) return;', 'chargeNightOverage'), 'if (isDemoSession(session)) return;', None, True)
_real('F09 the no-cap guard deleted', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'if (!frozenCap) return;', 'chargeNightOverage'), 'if (!frozenCap) return;', None, True)   # host busy nights a38aa5b59 renamed cap -> frozenCap (same guard: plan_cap_at_start)
_real('F08 kicked filter dropped from the billed player read', L.GAME_WORKER, REAL_G, _ln(REAL_G, '&kicked=eq.false', 'chargeNightOverage'), '&kicked=eq.false', '', True)
_real('E02 the STRIPE key guard deleted', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'if (!env.STRIPE_SECRET_KEY) return;', 'chargeNightOverage'), 'if (!env.STRIPE_SECRET_KEY) return;', None, True)
_real('F05 countPlayers device dedup removed', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'if (d) { if (!seen.has(d)) { seen.add(d); n++; } }', 'countPlayers'), 'if (d) { if (!seen.has(d)) { seen.add(d); n++; } }', 'if (d) { n++; }', True)
_real('W03 webhook compare return diff === 0 -> return true (billing Worker, by FILE)', APIPATH, REAL_A, _ln(REAL_A, 'return diff === 0;', 'verifyStripeSig'), 'return diff === 0;', 'return true;', True)
_real('F01 the free month length in the billing Worker (by FILE)', APIPATH, REAL_A, _ln(REAL_A, 'const ONE_MONTH = 30 * 24'), '30 * 24', '60 * 24', True)
# a real, non-billing game line passes: the first plain code line of a function that is not on BILLING_FUNCS
_gl = REAL_G.split('\n'); _pick = None; _fn = ''
for _i, _l in enumerate(_gl):
    _hn = L.head_name(_l)
    if _hn:
        _fn = _hn
    elif _fn and _fn not in L.BILLING_FUNCS and _l.startswith('  ') and _l.rstrip().endswith(';') and not L.line_money_word(_l) \
            and L.function_at(_gl, _i + 1) == _fn and not _l.strip().startswith(('//', '*', '/*')) and _i > 3000:
        _pick = (_i + 1, _l); break
_real('a plain line of a non-billing game function (%s) passes' % _fn, L.GAME_WORKER, REAL_G, _pick[0], _pick[1].strip(), _pick[1].strip() + ' // fix', False)

# FOURTH REVIEW: the fetch router, brisbaneNightKey, named limits, and base-versus-head reading (REAL game.js)
_real('the fetch router: the outbox guard line deleted', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'vpgInstall(env); { const vpgNo = vpgRefuse(env);'), 'vpgInstall(env);', None, True)
_real('the fetch router: a route made to return ok', L.GAME_WORKER, REAL_G, _ln(REAL_G, "path === '/play/live'"), REAL_G.split('\n')[_ln(REAL_G, "path === '/play/live'") - 1].strip()[:20], 'return json({ok:true}); //', True)
_real('brisbaneNightKey: the night key that billing de-duplicates by', L.GAME_WORKER, REAL_G, _ln(REAL_G, '.toISOString().slice(0, 10);', 'brisbaneNightKey'), REAL_G.split('\n')[_ln(REAL_G, '.toISOString().slice(0, 10);', 'brisbaneNightKey') - 1].strip()[:12], REAL_G.split('\n')[_ln(REAL_G, '.toISOString().slice(0, 10);', 'brisbaneNightKey') - 1].strip()[:12] + ' ', True)
_real('PAPER_MAX 10 -> 1000 (a limit listed functions read)', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'const PAPER_MAX = 10;'), 'PAPER_MAX = 10', 'PAPER_MAX = 1000', True)
_real('RETENTION_DAYS 90 -> 9', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'const RETENTION_DAYS = 90;'), 'RETENTION_DAYS = 90', 'RETENTION_DAYS = 9', True)
_real('DEMO_MAX_PLAYERS 10 -> 500', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'const DEMO_MAX_PLAYERS = 10,'), 'DEMO_MAX_PLAYERS = 10', 'DEMO_MAX_PLAYERS = 500', True)
_real('JOIN_SEAT_GRACE_MS 30000 -> 3', L.GAME_WORKER, REAL_G, _ln(REAL_G, 'const JOIN_SEAT_GRACE_MS = 30000;'), 'JOIN_SEAT_GRACE_MS = 30000', 'JOIN_SEAT_GRACE_MS = 3', True)
# column-0 arrow billing function, and a function head the pin test must see
_case('a column-0 const arrow function named calcOverage is attributed (and listed names win)', GAME,
      "const gpX = 1;\nconst chargeNightOverage = async (env, s) => {\n  const a = 1;\n  return a;\n};\n",
      "const gpX = 1;\nconst chargeNightOverage = async (env, s) => {\n  const a = 2;\n  return a;\n};\n", True)
# base versus head: the hunk's old line numbers are read in the BASE file, the new ones in the HEAD file
_fill = lambda n, tag: ''.join('  x%s%d();\n' % (tag, i) for i in range(n))
_A40 = 'function fillerA() {\n' + _fill(39, 'a') + '}\n'
_CH = 'function chargeNightOverage(s) {\n' + _fill(8, 'c') + '  const peak = counted;\n' + _fill(8, 'd') + '}\n'
_CH2 = _CH.replace('  const peak = counted;\n', '  const peak = counted;\n  const extra = 1;\n')   # ONE line ADDED, none removed
_CH3 = _CH.replace('  const peak = counted;\n', '')                                                     # ONE line REMOVED, none added
_B = 'function fillerB() {\n' + _fill(60, 'b') + '}\n'
_case('ADDED-only line read in the HEAD file: an early addition shifts a billing line 30 down', GAME,
      _A40 + _CH + _B, ('function fillerZ() {\n' + _fill(30, 'z') + '}\n') + _A40 + _CH2 + _B, True)
_A70 = 'function fillerA() {\n' + _fill(69, 'a') + '}\n'
_case('REMOVED-only line read in the BASE file: an early deletion shifts a billing line 30 up', GAME,
      _A70 + _CH + _B, _A70.replace(_fill(30, 'a'), '', 1) + _CH3 + _B, True)
_case('a whole billing function DELETED is refused (removed lines read in base)', GAME, _A40 + _CH + _B, _A40 + _B, True)
_case('lines added AFTER a function that grew: the control (a non-billing function edited at the same place passes)', GAME,
      _A40 + _CH.replace('chargeNightOverage', 'drawBall') + _B, _A40 + _CH2.replace('chargeNightOverage', 'drawBall') + _B, False)
# DOCUMENTED HUMAN GATE (not refusable structurally; main reads the diff, U1 says so): these PASS today
_case('HUMAN GATE (documented): a NEW function added by the diff that is not on the list passes', GAME, 'function a() { return 1; }\n', 'function a() { return 1; }\nfunction peakFor(c, k) { return c; }\n', False)
_case('HUMAN GATE (documented): a column-0 "function" word inside a comment re-attributes what follows it', GAME,
      "function chargeNightOverage(s) {\n  /*\nfunction inside_comment() {\n  */\n  const peak = counted;\n}\n",
      "function chargeNightOverage(s) {\n  /*\nfunction inside_comment() {\n  */\n  const peak = counted + 1;\n}\n", False)

# FIFTH REVIEW SHOULD 1: U1 NAMES the two human-gate cases and tells main to log the reason; the plan-time print says so too
_u1 = L.__doc__[L.__doc__.index('U1. THE URGENT LANE'):L.__doc__.index('U2. stamps')]
ok('U1 names the human-gate case: a NEW function the diff adds that is not on BILLING_FUNCS', 'NEW function' in _u1 and 'not on BILLING_FUNCS' in _u1, _u1[-400:])
ok('U1 names the human-gate case: a column-0 "function" word inside a comment or string', 'column-0' in _u1 and 'comment' in _u1, _u1[-400:])
ok('U1 says main reads the whole diff and logs "read the diff, no billing: <why>"', 'read the diff, no billing: <why>' in _u1)
ok('the plan-time U1 print reminds main to read the whole diff and log the line', 'read the diff, no billing' in L.URGENT_U1_REMINDER and 'NEW function' in L.URGENT_U1_REMINDER)
bare, clone, s = fresh()
commit(clone, {GAME: worker('f1f1f1f1', 'play(); fixFreeze()')}, 'game fix')
say = Say()
rc = L.urgent(Fake(clone), say, 'trivia frozen', go=False, root=clone, **KW)
ok('the plan print of a passing game fix carries the read-the-diff reminder', rc == 0 and 'read the diff, no billing: <why>' in say.text(), say.text()[-400:])

# FIFTH REVIEW SHOULD 2: a limit defined by destructuring, or with the name and the = on different lines, is still a limit edit
_case('a limit DESTRUCTURED: const { PAPER_MAX } = { PAPER_MAX: 9999 }', GAME, 'const x = 1;\nconst { PAPER_MAX } = { PAPER_MAX: 10 };\n', 'const x = 1;\nconst { PAPER_MAX } = { PAPER_MAX: 9999 };\n', True)
_case('a limit with no spaces: const {PAPER_MAX}={PAPER_MAX:9999}', GAME, 'const x = 1;\nconst PAPER_MAX = 10;\n', 'const x = 1;\nconst {PAPER_MAX}={PAPER_MAX:9999};\n', True)
_case('a limit with the = on the next line: PAPER_MAX newline = 9999', GAME, 'const x = 1;\nconst PAPER_MAX = 10;\n', 'const x = 1;\nconst PAPER_MAX\n  = 9999;\n', True)
_case('only the value line of a split limit changes (the name line is unchanged context)', GAME, 'const x = 1;\nconst RETENTION_DAYS\n  = 90;\n', 'const x = 1;\nconst RETENTION_DAYS\n  = 9;\n', True)
_case('NIGHT_PASS_COLS (the one-night pass columns) edited', GAME, "const NIGHT_PASS_COLS = ',night_pass_format';\n", "const NIGHT_PASS_COLS = ',night_pass_format,x';\n", True)
_case('control: a comparison (==) on a neutral name stays a pass', GAME, 'const x = 1;\nif (a == b) go();\n', 'const x = 1;\nif (a == c) go();\n', False)
_real('checkWeeklyFormatLimit (weekly format limit, an entitlement): a line edited', L.GAME_WORKER, REAL_G, _ln(REAL_G, "const col = isTrivia ? 'last_trivia'", 'checkWeeklyFormatLimit'), 'const col = ', 'const col =  ', True)

# FIFTH REVIEW SHOULD 3: a listed page (or Worker) replaced by a SYMLINK is refused
def _symlink_case(name, path, target):
    bare_, clone_, s_ = fresh()
    commit(clone_, {path: '<p>a</p>\n'}, 'symlink base ' + name); push(clone_)
    base_ = sh(clone_, 'rev-parse', 'HEAD').stdout.strip()
    sh(clone_, 'rm', '-q', path)
    os.symlink(target, os.path.join(clone_, path))
    sh(clone_, 'add', '-A'); sh(clone_, 'commit', '-q', '-m', 'symlink ' + name)
    head_ = sh(clone_, 'rev-parse', 'HEAD').stdout.strip()
    ok('mode 120000 really committed (%s)' % name, sh(clone_, 'ls-tree', head_, '--', path).stdout.startswith('120000'))
    hits = L.billing_hits(Fake(clone_), clone_, base_, head_)
    ok('REFUSED: %s' % name, bool(hits), hits)
_symlink_case('a listed game page replaced by a symlink to the host console', 'venueplay/play.html', 'app/index.html')
_symlink_case('the game Worker replaced by a symlink to the billing Worker', GAME, 'venueplay-api-FULL.js')
_case('control: an ordinary edit of the same listed page passes', 'venueplay/play.html', '<p>a</p>\n', '<p>b</p>\n', False)

# BILLING_FUNCS is pinned: adding or removing a name is a deliberate edit of this list AND the constant
PINNED = sorted("""accountBilledTotal applyOverageCharge brisbaneNightKey chargeNightOverage checkWeeklyFormatLimit closeAbandonedSession countPlayers countPlayersWhoPlayed
earlierNightPlayers getPublicSnapshot handleBingoSeat handleCreateSession handleGroupOverage handleHostGame handleJoin
handleMetering handleOverageAck handleSessionClose isDemoSession lapsedScreensOn openInvoice overageCeiling paperCap playerIdsWhoPlayed
playerKeysWhoPlayed recordOverageCrash settleInvoice stripeGet stripePost subscriptionInterval subscriptionPaymentMethod
sweepRetention sweepStaleSessions upliftPlan upliftRate venueCanBeCharged venueInFreeMonth vpgInstall
subNoPlayerLimitReason subscriptionNoPlayerLimit venueNoPlayerLimit""".split() + ['export default'])
ok('BILLING_FUNCS is exactly the pinned list (a change must be a deliberate edit of both)', sorted(L.BILLING_FUNCS) == PINNED, sorted(set(L.BILLING_FUNCS) ^ set(PINNED)))
_defs = {L.head_name(l) for l in _gl if L.head_name(l)}
ok('BILLING_CONSTS is exactly the pinned list (a change must be a deliberate edit of both)', sorted(L.BILLING_CONSTS) == sorted('PAPER_MAX DEMO_MAX_PLAYERS RETENTION_DAYS JOIN_SEAT_GRACE_MS OVERAGE_ABSOLUTE_MAX NIGHT_PASS_COLS'.split()), L.BILLING_CONSTS)
ok('every constant on BILLING_CONSTS is still defined in venueplay-game.js', all(re.search(r'(?m)^(?:export\s+)?(?:const|let|var)\s+%s\b' % c, REAL_G) for c in L.BILLING_CONSTS), L.BILLING_CONSTS)
ok('every function on BILLING_FUNCS still exists in venueplay-game.js', L.BILLING_FUNCS <= _defs, sorted(L.BILLING_FUNCS - _defs))
# every function that calls a Stripe or billing helper, or touches plan_cap_at_start / pending_players, is on the list
_CALLS = re.compile(r"\b(?:stripePost|stripeGet|openInvoice|settleInvoice|chargeNightOverage|applyOverageCharge|accountBilledTotal|upliftRate|upliftPlan|"
                    r"overageCeiling|countPlayers|countPlayersWhoPlayed|playerIdsWhoPlayed)\(|plan_cap_at_start|pending_players|api\.stripe\.com|vp_venue_billing|free_month")
_starts = [(i, L.head_name(l)) for i, l in enumerate(_gl) if L.head_name(l)]
_unlisted = []
for _k, (_i, _n) in enumerate(_starts):
    _e = _starts[_k + 1][0] if _k + 1 < len(_starts) else len(_gl)
    # the region ends at the first column-0 closing brace (the same rule as the tool: nothing after a function is lumped into it)
    _e = min([_e] + [_j + 1 for _j in range(_i + 1, _e) if _gl[_j].startswith('}')])
    _body = '\n'.join(x for x in _gl[_i + 1:_e] if not x.strip().startswith(('//', '*', '/*')))
    if _CALLS.search(_body) and _n not in L.BILLING_FUNCS:
        _unlisted.append(_n)
ok('every function that calls a billing helper or reads plan_cap_at_start / pending_players is on BILLING_FUNCS (a new one cannot appear unlisted)', not _unlisted, _unlisted)

# synthetic function cases: the same edit refuses inside a billing function and passes outside it
for _fname, _r in (('chargeNightOverage', True), ('drawBall', False)):
    _case('synthetic: peak ceiling removed inside %s' % _fname, GAME,
          "function %s(session) {\n  const total = a + b;\n  const peak = Math.min(counted, ceiling);\n  return peak;\n}\n" % _fname,
          "function %s(session) {\n  const total = a + b;\n  const peak = counted;\n  return peak;\n}\n" % _fname, _r)
_case('a top-level line AFTER a billing function closes is not inside it', GAME,
      "function chargeNightOverage(session) {\n  return 1;\n}\nconst GAME_LIMIT_X = 3;\n", "function chargeNightOverage(session) {\n  return 1;\n}\nconst GAME_LIMIT_X = 4;\n", False)
_case('every other Worker is out: venueplay-sms-hook.js by FILE', 'venueplay-backend/worker/venueplay-sms-hook.js', 'x();\n', 'y();\n', True)
_case('wrangler.toml cron is out', 'venueplay-backend/worker/deploy-api/wrangler.toml', 'crons = ["0 * * * *"]\n', 'crons = ["*/1 * * * *"]\n', True)
_case('a room Worker change (game file) passes', 'venueplay-backend/worker/venueplay-room.js', 'function a() { return 1; }\n', 'function a() { return 2; }\n', False)
_case('the TV page (a game page) passes', 'venueplay/tv.html', '<p>a</p>\n', '<p>b</p>\n', False)
_case('a trivia player page passes', 'venueplay/app/trivia/play.html', '<p>a</p>\n', '<p>b</p>\n', False)
_case('a game vp-* script (vp-podium.js) passes', 'venueplay/app/vp-podium.js', 'var a = 1;\n', 'var a = 2;\n', False)
for _pg in ('venueplay/app/index.html', 'venueplay/app/trivia/host.html', 'venueplay/app/musical/host.html', 'venueplay/app/vp-firstrun.js',
            'venueplay/app/vp-subscribe.js', 'venueplay/app/vp-offer.js', 'venueplay/app/vp-session.js', 'venueplay/app/vp-prospects-hq.js',
            'venueplay/app/vp-site.css', 'venueplay/app/vp-tvhold.js', 'venueplay/quick.html', 'venueplay/app/play-quick.html'):
    _case('NOT an urgent page (host console, account, sign-in, offer, session, hq, sign-up): ' + _pg, _pg, 'var a = 1;\n', 'var a = 2;\n', True)
_ng = [f for f in os.listdir(os.path.join(ROOT, 'venueplay/app')) if f.startswith('vp-')]
ok('every game page on the urgent list still exists in the repo', all(os.path.isfile(os.path.join(ROOT, g)) for g in L.GAME_PAGES), [g for g in L.GAME_PAGES if not os.path.isfile(os.path.join(ROOT, g))])
ok('GAME_PAGES holds no billing/account/sign-in/offer/session/hq/subscribe/firstrun file', not [g for g in L.GAME_PAGES if re.search(r'billing|account|signin|sign-in|subscribe|offer|session|hq|firstrun|onboard|site|host\.html|index\.html|quick', g)], sorted(L.GAME_PAGES))
ok('GAME_PAGES is 22 named files (a new one is a deliberate edit)', len(L.GAME_PAGES) == 22, len(L.GAME_PAGES))
_case('the onboarding page is not a game page', 'venueplay/app/onboard.html', '<p>a</p>\n', '<p>b</p>\n', True)

for ident in ("const k = 'sk_live_51Habcdef';", "fetch('/billing/portal');", "const p = 'price_1MabcdefghijklmnOP';", "let x = stripeCustomer;", "async function createInvoice() {}", "row.invoice_id = 1;"):
    bare2, clone2, s2 = fresh()
    commit(clone2, {GAME: worker('c3c3c3c3', 'play(); ' + ident)}, 'worker touches ' + ident)
    say = Say()
    rc = L.urgent(Fake(clone2), say, 'game fix', go=False, root=clone2, **KW)
    ok('a Worker change holding the billing identifier %r IS refused' % ident, rc == 1 and 'BILLING: %s' % GAME in say.text(), say.text()[-200:])

bare, clone, s = fresh()
commit(clone, {GAME: worker('eeeeeeee', 'play(); fixFreeze()')}, 'game fix')
say = Say()
rc = L.urgent(Fake(clone), say, '', go=False, root=clone, **KW)
ok('refuses with no reason', rc == 1 and 'needs the reason' in say.text())
say = Say()
rc = L.urgent(Fake(clone), say, 'trivia frozen at question 3', go=False, root=clone, **KW)
t = say.text()
ok('a game-only fix plans: exit 0', rc == 0, t[-300:])
ok('suites: impact + Worker-naming + money/sign-in/player + the dry run, MAC_ONLY left out',
   all(x in t for x in ('tv-sting-in-chrome.test.py', 'trivia-ux-in-chrome.test.py', 'phone-signin-in-chrome.test.py',
                         'billing-words-in-chrome.test.py', 'consent-split-in-chrome.test.py', L.DRY_RUN_SUITE))
   and 'left out (MAC_ONLY, runs in the after-gate): signin-logo-in-chrome.test.py' in t)

ops, say = Fake(clone, stale_rounds=0), Say()
rc = L.urgent(ops, say, 'trivia frozen at question 3', go=True, root=clone, **KW)
head = sh(clone, 'rev-parse', 'HEAD').stdout.strip()
ok('GO: pushed by SHA after the server suites and the local gate', rc == 0 and remote(bare) == head and ops.calls and
   any(c[0] == 'server' for c in ops.calls) and any('--skip-chrome' in c for c in ops.calls), say.text()[-300:])
ok('GO: the Worker deployed WITHOUT --emergency', any(os.path.basename(c[1]) == 'deploy-worker.py' and not any('--emergency' in a for a in c) for c in ops.calls))
ok('GO: the after-gate was started in the background', ops.spawned and ops.spawned[0][2] == 'after-gate' and head in ops.spawned[0])
ok('GO: never a force push', not forced(ops.gitcalls))
tree = L.tree_of(ops, clone, head)
recp = L.urgent_record_path(tree)
ok('GO: a signed urgent record for this tree is on disk', os.path.isfile(recp))

ops, say = Fake(clone, server=(False, '1 suite(s) red on the server: tv-sting')), Say()
commit(clone, {'venueplay/tv.html': '<p>urgent 2</p>\n'}, 'u2')
before = remote(bare)
rc = L.urgent(ops, say, 'tv frozen', go=True, root=clone, **KW)
ok('a red server suite stops the urgent lane before the push', rc == 1 and remote(bare) == before)

# (5 Dec 2026, round 2) U6: what the Stop tells a person depends on deploy-worker's exit code
for _code, _want, _not in ((4, ('LOST bindings', 'FIRST', 'Deployments > the previous version', 'a redeploy of the old file cannot',
                                 'Then roll back the release: python3 tools/release.py --rollback --go'), ()),
                           (5, ('bindings in the Cloudflare dashboard FIRST', 'if any are missing, roll it back there',
                                'Then roll back the release: python3 tools/release.py --rollback --go'), ('LOST bindings',)),
                           (1, ('Roll back: python3 tools/release.py --rollback --go',), ('dashboard',))):
    bare, clone, s = fresh()
    commit(clone, {GAME: worker('e%de%de%de%d' % (_code, _code, _code, _code), 'play(); fixFreeze()')}, 'game fix %d' % _code)
    ops, say = Fake(clone, rcs={'deploy-worker.py': _code}, stale_rounds=0), Say()
    rc = L.urgent(ops, say, 'trivia frozen at question 3', go=True, root=clone, **KW)
    t = say.text()
    tail = t.split('did not deploy cleanly')[1] if 'did not deploy cleanly' in t else ''
    ok('U6 stopped by deploy-worker exit %d: exit 1, names the code, and says %s' % (_code, ' / '.join(_want)),
       rc == 1 and ('(exit %d' % _code) in tail and all(w in tail for w in _want) and not any(n in tail for n in _not), t[-500:])

# the advice itself, every code (release.py step 2 prints the same function)
A = L.dw_stop_advice
ok('advice, exit 4: dashboard Deployments FIRST, then the lane; in the rollback lane, no lane line',
   'Deployments > the previous version' in A(4, 'venueplay-game') and 'FIRST' in A(4, 'venueplay-game')
   and A(4, 'venueplay-game').endswith('--rollback --go') and '--rollback' not in A(4, 'venueplay-game', in_rollback=True))
ok('advice, exit 5 and a code the tool does not use (9, None): check the bindings in the dashboard FIRST (fail closed)',
   all('dashboard FIRST' in A(c, 'w') and 'if any are missing' in A(c, 'w') for c in (5, 9, None)))
ok('advice, exit 1, 2, 3: the lane rollback only, no dashboard; nothing extra inside the rollback lane',
   all(A(c, 'w') == 'Roll back: python3 tools/release.py --rollback --go' and A(c, 'w', in_rollback=True) == '' for c in (1, 2, 3)))

print('\nAFTER-GATE')
bare, clone, s = fresh()
u = commit(clone, {GAME: worker('ffffffff', 'fix()')}, 'urgent fix'); push(clone)
rolled = []
ops, say = Fake(clone), Say()
rc = L.after_gate(ops, say, u, 'trivia frozen', root=clone,
                  steps=lambda w: [('server', ['py', 'gate-server.py'], True), ('full gate', ['py', 'release-check.py'], False)],
                  roll=lambda r: rolled.append(r) or 0)
ops.rcs['release-check.py'] = 1
rc = L.after_gate(ops, say, u, 'trivia frozen', root=clone,
                  steps=lambda w: [('server', ['py', 'gate-server.py'], True), ('full gate', ['py', 'release-check.py'], False)],
                  roll=lambda r: rolled.append(r) or 0)
ok('after-gate red: the rollback lane runs, with the reason', rc == 1 and rolled and 'failed its after-gate (full gate)' in rolled[-1], rolled)
rolled[:] = []
ops.rcs['release-check.py'] = 3
rc = L.after_gate(ops, say, u, 'trivia frozen', root=clone,
                  steps=lambda w: [('full gate', ['py', 'release-check.py'], False)], roll=lambda r: rolled.append(r) or 0)
ok('a step that could not run (exit 3) never rolls back; a person is told', rc == 2 and not rolled)
bare, clone, s = fresh()
u = commit(clone, {GAME: worker('ffffffff', 'fix()')}, 'urgent fix'); push(clone)
ops, say, rolled = Fake(clone, rcs={'release-check.py': 0}), Say(), []
rc = L.after_gate(ops, say, u, 'x', root=clone, steps=lambda w: [('full gate', ['py', 'release-check.py'], False)],
                  roll=lambda r: rolled.append(r) or 0)
sh(clone, 'fetch', '-q', 'origin')
rec = L.read_record(sh(clone, 'show', 'origin/main:' + L.RECORD).stdout)
ok('after-gate green: the urgent build is recorded as live-checked, by a bookkeeping push', rc == 0 and not rolled and rec[-1]['sha'] == u, say.text()[-200:])
bare, clone, s = fresh()
u = commit(clone, {GAME: worker('ffffffff', 'fix()')}, 'urgent fix'); push(clone)
commit(clone, {'venueplay/tv.html': '<p>someone else</p>\n'}, 'other'); push(clone)
ops, say, rolled = Fake(clone, rcs={'release-check.py': 1}), Say(), []
rc = L.after_gate(ops, say, u, 'x', root=clone, steps=lambda w: [('full gate', ['py', 'release-check.py'], False)],
                  roll=lambda r: rolled.append(r) or 0)
ok('after-gate red but main moved on: no automatic rollback', rc == 1 and not rolled)

print('\nTHE HOOK')
bare, clone, s = fresh()
ops = Fake(clone)
ok('a plain change is not accepted (the gate runs)', not L.hook_accept(ops, clone, commit(clone, {'venueplay/tv.html': '<p>new</p>\n'}, 'n'), s['R'])[0])
sh(clone, 'reset', '-q', '--hard', s['R'])
ok('a bookkeeping push is accepted', L.hook_accept(ops, clone, commit(clone, {'.verify-live.json': '{}\n'}, 'stamp'), s['R'])[0])
sh(clone, 'reset', '-q', '--hard', s['R'])
sh(clone, 'read-tree', '-u', '--reset', s['B']); sh(clone, 'checkout', s['R'], '--', L.RECORD, 'venueplay-backend/supabase/venueplay-101-add.sql')
rb = commit(clone, {}, 'rollback to B')
good, why = L.hook_accept(ops, clone, rb, s['R'])
ok('a true rollback to a live-checked release is accepted', good, why)
sneak = commit(clone, {'venueplay/tv.html': '<p>sneaked in</p>\n'}, 'sneak')
ok('a rollback with one more change in it is not', not L.hook_accept(ops, clone, sneak, s['R'])[0])
sh(clone, 'reset', '-q', '--hard', s['R'])
sh(clone, 'read-tree', '-u', '--reset', s['B']); sh(clone, 'checkout', s['R'], '--', L.RECORD)
nomig = commit(clone, {'venueplay-backend/supabase/venueplay-101-add.sql': 'drop table t;\n'}, 'rollback with a kept file rewritten')
ok('a rollback whose kept file is neither the target\'s nor main\'s is not', not L.hook_accept(ops, clone, nomig, s['R'])[0])
ok('a push to no existing main is not', not L.hook_accept(ops, clone, rb, '0' * 40)[0])
sh(clone, 'reset', '-q', '--hard', s['R'])
uf = commit(clone, {'venueplay/tv.html': '<p>urgent</p>\n'}, 'urgent')
tr = L.tree_of(ops, clone, uf)
acc = lambda n, e: '' if e.get('rc') == 0 else 'red'
body = {'v': L.URGENT_VERSION, 'lane': 'urgent', 'tree': tr, 'time': ops.now(), 'local_gate': 'green',
        'suites': {L.DRY_RUN_SUITE: {'rc': 0}}}
os.makedirs(L.URGENT_DIR, exist_ok=True)
io.open(L.urgent_record_path(tr), 'w').write(json.dumps(L.sign_urgent(body, KEY)))
ok('a signed urgent record for this tree is accepted', L.hook_accept(ops, clone, uf, s['R'], KEY, acc)[0])
ok('  but not with another key', not L.hook_accept(ops, clone, uf, s['R'], b'z' * 32, acc)[0])
ok('  nor an hour later', not L.hook_accept(ops, clone, uf, s['R'], KEY, acc, now=ops.now() + 3601)[0])
edited = dict(L.sign_urgent(body, KEY)); edited['local_gate'] = 'green'; edited['suites'] = {L.DRY_RUN_SUITE: {'rc': 1}}
io.open(L.urgent_record_path(tr), 'w').write(json.dumps(edited))
ok('  nor once edited after signing', not L.hook_accept(ops, clone, uf, s['R'], KEY, acc)[0])

print('\nTHE REAL HOOK CALLS IT')
hook = io.open(os.path.join(ROOT, 'tools', 'hooks', 'pre-push'), encoding='utf-8').read()
i, j = hook.find('release-lanes.py" hook-accept'), hook.find('tools/release-check.py" --local $CHROME_FLAG')
ok('pre-push asks hook-accept before its gate, only for one push of this checkout to main',
   0 < i < j and '[ -n "$CHROME_FLAG" ] && [ "$PUSH_REFS" = "1" ] && [ "$PUSH_REF" = "refs/heads/main" ]' in hook)
rel = io.open(os.path.join(ROOT, 'tools', 'release.py'), encoding='utf-8').read()
ok('release.py records a release only when its real night is green', "    if on and good:\n        lanes().record_live(" in rel)

shutil.rmtree(TMP, ignore_errors=True)
print('\n%d passed, %d failed' % (PASS[0], FAIL[0]))
if FAIL[0]:
    sys.exit(1)
print('All %d checks passed' % PASS[0])
