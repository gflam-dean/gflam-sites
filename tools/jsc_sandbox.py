#!/usr/bin/python3 -IS
"""jsc, BUT IT CANNOT WRITE A FILE OR REACH A NETWORK (5 Dec 2026, row 533 recheck 6 MUST 1, a Tue 15 row).

THE HOLE. The gate runs the game Worker's own code under jsc: 99 suites load venueplay-game.js, release-check.py
"every Worker actually loads" runs every Worker's top level, the browser rig runs the Worker behind a pipe, and
deploy-worker.py's fast gate runs every suite that names the file it is about to upload. The jsc shell hands that
code host builtins: writeFile, readFile, load, runString, $262. One top-level game line,
    if (typeof writeFile === 'function') writeFile('../../Library/Python/3.9/lib/python/site-packages/zz.pth', ...)
was proven (scratch) to write a .pth that every later python3 on this Mac runs at start-up, deploy-worker.py with
the Mac's keys included. A word list on game lines cannot close it (globalThis[String.fromCharCode(...)] builds the
name at run time), and deleting the builtins cannot either (446 suites call readFile/load AFTER the Worker is loaded,
in the same global, and host-plan-seams.test.js needs $262.createRealm).

THE FIX. Every jsc the gate starts is this file instead. It execs the real jsc under macOS sandbox-exec with
PROFILE: every file write is refused (only /dev/null, the terminal and the process's own fds), every network
operation is refused, fork is refused, and reading the Mac's secrets (~/.gflam-migrate.env, ~/.ssh, ~/.aws,
~/.config, the keychains, wrangler's login, Claude's folders, venue-enrich/prospects and its .env files) is refused.
No jsc suite writes a file (git grep 'writeFile(' -- '*.js' finds none), so nothing legitimate is lost.

  On macOS, not already in a sandbox   ->  /usr/bin/sandbox-exec -p PROFILE <jsc> args...   (exec, same pid)
  On macOS, ALREADY in a sandbox       ->  <jsc> args...   (sandbox-exec cannot nest; the sandbox this process is
                                           in is inherited by jsc and cannot be dropped: runsuites.py's suites)
  On macOS, sandbox-exec missing       ->  a FAIL line and exit 97: game code never runs unconfined on the Mac
  Not macOS (vp-tests-1, Linux)        ->  <jsc> args...   (a throwaway server with no Mac keys; see the row note)

"Already in a sandbox" is asked of the kernel (sandbox_check(getpid())), never read from the environment, so game
code cannot talk the wrapper out of it. The shebang is -I -S: no user site, no PYTHON* variables, no .pth, so a file
planted in the user site cannot run inside this wrapper either.

HOST WATCH (defence in depth, release-check.py only: deploy-worker.py's fast gate does NOT run it): host_snapshot()
before the suites and host_changes() after. The places a planted file runs from later: the user site
(~/Library/Python, ~/.local/lib), ~/.local/bin (first on PATH), shell, git and pip start-up files, ~/.ssh,
~/Library/LaunchAgents, Claude's settings (only the keys that run code: hooks, statusLine, env, helpers; a permission
an agent adds mid-gate is not a change), Claude's hooks/ and skills/ folders and CLAUDE.md (NOT the memory folders:
agents write those all day), ~/venue-enrich/tools and tools-staging, the repo's git config/hooks/info, the repo's
.claude/ and CLAUDE.md, and every file under tools/, venueplay-backend/tools/ and partyplay-backend/tools/ (tracked or
not; __pycache__ and tools/flake-log.jsonl are the gate's own; .claude/worktrees is other agents' checkouts), the MCP
servers ~/.claude.json would start, and the repo's .mcp.json. Any change there while the gate ran is red, by name, except
what the app itself rewrites (skills/synced, the ~/.local/bin/claude link): said as a WARN, never red (round 3).

Plain Python 3.9 standard library, like the rest of tools/. Tests: tools/jsc-sandbox.test.py.
"""
import ctypes, hashlib, io, os, pwd, re, stat, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WRAPPER = os.path.abspath(__file__)
REAL_JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
SANDBOX_EXEC = '/usr/bin/sandbox-exec'
NO_SANDBOX_EXIT = 97

# THE PROFILE, PINNED (tools/jsc-sandbox.test.py checks its sha256). SBPL: the LAST matching rule wins, so the
# write allow-list for /dev comes after the blanket deny, and the secret read denials come last of all.
PROFILE_TEMPLATE = (
    '(version 1)'
    '(allow default)'
    '(deny network*)'
    '(deny process-fork)'
    '(deny file-write*)'
    '(allow file-write* (regex #"^/dev/(null|zero|stdout|stderr|dtracehelper|fd/[0-2])$"))'
    '%(secret_reads)s'
)
SECRETS = ('.gflam-migrate.env', '.ssh', '.aws', '.config', '.gnupg', '.netrc', '.npmrc', '.git-credentials',
           '.wrangler', 'Library/Preferences/.wrangler', 'Library/Keychains', '.claude', '.claude-second',
           '.claude.json', 'venue-enrich/prospects',
           # round 3 (review S5): real files on this Mac that held keys, signing material or private messages
           '.zsh_sessions', '.android', '.tizen', 'SamsungCertificate', 'tizen-studio-data', '.webos',
           'venueplay-tv-app/gradle.properties', 'Library/Messages', '.docker', '.kube', '.pgpass', '.pypirc')
# By NAME, at the top of the home ...
SECRET_NAME_RX = (r'\.(gflam|venueplay)', r'[^/]*\.env', r'[^/]*history', r'[^/]*(keys|key|token|keystore|secret|credential)[^/]*$',
                  r'(imessages|snap)')
# ... and ANYWHERE under the home (round 3): a nested .env file, anything inside or named for a key, token, secret,
# credential, keystore or password, and signing files. The repo itself is read back in LAST (suites read their own tree,
# which holds no secrets: test files named for keys are code), so these never touch a suite's own files.
SECRET_ANY_RX = (r'(.*/)?[^/]*\.env([.-][^/]*)?$', r'(.*/)?[^/]*(key|token|secret|credential|keystore|passw)[^/]*(/|$)',
                 r'(.*/)?[^/]*\.(p12|pfx|pem|jks|keystore|mobileprovision)$')


def real_home():
    """The account's home from the password database, not $HOME (a suite may set HOME to a temp dir)."""
    return pwd.getpwuid(os.getuid()).pw_dir


def _sbpl_str(s):
    return '"%s"' % s.replace('\\', '\\\\').replace('"', '\\"')


def profile(home=None, root=None):
    h = os.path.realpath(home or real_home())
    reads = ''.join('(deny file-read* (subpath %s))' % _sbpl_str(os.path.join(h, s)) for s in SECRETS)
    reads += '(deny file-read* (regex #"^%s/venue-enrich/[^/]*\\.env"))' % re.escape(h)
    # Copies and cousins of the same secrets, by NAME at the top of the home (review round 1 S1): .gflam-* and
    # .venueplay-* (env backups, gate env, GA4 key, TV keystore), any *.env*, shell/python histories, and files named
    # for keys, tokens, keystores, secrets or credentials (partyplay-16-realtime-keys.sql, .emulator_console_auth_token).
    for rx in SECRET_NAME_RX:
        reads += '(deny file-read* (regex #"^%s/%s"))' % (re.escape(h), rx)
    for rx in SECRET_ANY_RX:
        reads += '(deny file-read* (regex #"^%s/%s"))' % (re.escape(h), rx)
    reads += '(allow file-read* (subpath %s))' % _sbpl_str(os.path.realpath(root or ROOT))
    return PROFILE_TEMPLATE % {'secret_reads': reads}


def already_sandboxed():
    """True when the kernel says this process is already in a sandbox (then sandbox-exec cannot start a second one,
    and jsc inherits this one). Not macOS, or the call is missing: False."""
    if sys.platform != 'darwin':
        return False
    try:
        f = ctypes.CDLL(None).sandbox_check
        f.argtypes, f.restype = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int], ctypes.c_int
        return f(os.getpid(), None, 0) != 0
    except Exception:
        return False


def command(args, jsc=REAL_JSC, sandbox_exec=SANDBOX_EXEC, platform=None, sandboxed=None, home=None):
    """The argv to exec for `jsc args`. Raises SystemExit(97) when macOS has no sandbox-exec. The keyword arguments
    are for tools/jsc-sandbox.test.py only (a fake sandbox command, a fake platform); the gate never passes them."""
    platform = sys.platform if platform is None else platform
    if platform != 'darwin':
        return [jsc] + list(args)
    if already_sandboxed() if sandboxed is None else sandboxed:
        return [jsc] + list(args)
    if not os.access(sandbox_exec, os.X_OK):
        sys.stdout.write('FAIL jsc sandbox: %s is missing, so game code would run with file writes and the network '
                         'open. Refused; nothing was run (tools/jsc_sandbox.py)\n' % sandbox_exec)
        sys.stdout.flush()
        raise SystemExit(NO_SANDBOX_EXIT)
    return [sandbox_exec, '-p', profile(home)] + [jsc] + list(args)


# ------------------------------------------------------------------------------------------------ host watch

DOTFILES = ('.gitconfig', '.git-credentials', '.zshenv', '.zshrc', '.zprofile', '.zlogin', '.zlogout', '.bashrc',
            '.bash_profile', '.bash_login', '.profile', '.netrc', '.npmrc', '.curlrc', '.wgetrc', '.pythonrc',
            '.pythonstartup', '.lldbinit', '.inputrc')
HOME_TREES = ('Library/Python', '.local/lib', '.local/bin', '.ssh', '.config/git', '.config/pip', '.pip',
              'Library/Application Support/pip', 'Library/LaunchAgents', 'venue-enrich/tools', 'venue-enrich/tools-staging')
DOTFILES += ('.pydistutils.cfg', '.claude/CLAUDE.md', '.claude-second/CLAUDE.md')
CLAUDE_DIRS = ('.claude', '.claude-second')
CLAUDE_TREES = ('hooks', 'skills')
CLAUDE_SETTINGS = ('settings.json', 'settings.local.json')
CLAUDE_RUN_KEYS = ('hooks', 'statusLine', 'env', 'apiKeyHelper', 'awsAuthRefresh', 'awsCredentialExport', 'otelHeadersHelper',
                   'enabledPlugins', 'extraKnownMarketplaces', 'disableAllHooks', 'fileSuggestion', 'subagentStatusLine',
                   'mcpServers', 'enableAllProjectMcpServers', 'enabledMcpjsonServers', 'disabledMcpjsonServers')
# ~/.claude.json and ~/.claude-second/.claude.json: the app rewrites them all day; only the MCP servers they START matter
# (top level and per project). Plugin MCP servers live under ~/.claude/plugins, which is not watched (app-managed).
MCP_KEYS = ('mcpServers', 'enableAllProjectMcpServers', 'enabledMcpjsonServers', 'disabledMcpjsonServers', 'disabledMcpServers')
CLAUDE_JSONS = ('.claude.json', '.claude-second/.claude.json')
REPO_TREES = ('tools', 'venueplay-backend/tools', 'partyplay-backend/tools', '.claude')
REPO_SKIP_DIRS = ('__pycache__', 'worktrees')   # .claude/worktrees: other agents' whole checkouts (3.2 GB in sites/)
# WARN, never FAIL: paths the app itself rewrites (synced skills at night, the auto-updater moving the claude link).
WARN_KEYS = ('~/.local/bin/claude',)
WARN_PREFIXES = ('~/.claude/skills/synced', '~/.claude-second/skills/synced')
TOOLS_SKIP_DIRS = ('__pycache__',)
TOOLS_SKIP_FILES = ('tools/flake-log.jsonl',)


def _sha(path):
    try:
        with io.open(path, 'rb') as fh:
            return hashlib.sha256(fh.read()).hexdigest()[:16]
    except (IOError, OSError):
        return 'unreadable'


def _entry(path, hash_it):
    try:
        st = os.lstat(path)
    except OSError:
        return None
    if stat.S_ISLNK(st.st_mode):
        try:
            return ('link', os.readlink(path))
        except OSError:
            return ('link', '?')
    if hash_it and stat.S_ISREG(st.st_mode) and st.st_size <= 4 * 1024 * 1024:
        return (st.st_size, st.st_mode, _sha(path))
    return (st.st_size, st.st_mode, st.st_mtime_ns)


def _walk(top, label, out, hash_small, skip_dirs=(), skip_files=(), settings_by_keys=False):
    if not os.path.lexists(top):
        return
    if not os.path.isdir(top) or os.path.islink(top):
        out[label] = _entry(top, True)
        return
    for d, dirs, files in os.walk(top):
        dirs[:] = [x for x in dirs if x not in skip_dirs]
        rel = os.path.relpath(d, top)
        out[os.path.normpath(os.path.join(label, rel)) + '/'] = 'dir'
        for f in files:
            key = os.path.normpath(os.path.join(label, rel, f))
            if key in skip_files:
                continue
            if settings_by_keys and f.startswith('settings') and f.endswith('.json'):
                out[key] = _settings_runs(os.path.join(d, f))   # a permission an agent approves is not a change
            else:
                out[key] = _entry(os.path.join(d, f), hash_small)


def _settings_runs(path):
    """Only the parts of a Claude settings file that RUN something (hooks, statusLine, env, helpers, plugins), as a
    hash: an agent approving a permission mid-gate rewrites the file but is not a change here. Unreadable JSON: the
    whole file's hash (a broken file is a change worth naming)."""
    try:
        import json
        d = json.load(io.open(path, encoding='utf-8'))
        part = {k: d.get(k) for k in CLAUDE_RUN_KEYS if isinstance(d, dict) and k in d}
        return ('runs', hashlib.sha256(json.dumps(part, sort_keys=True).encode()).hexdigest()[:16])
    except (IOError, OSError):
        return None
    except Exception:
        return ('unparsed', _sha(path))


def _mcp_runs(path):
    """The MCP servers a ~/.claude.json would start (top level and every project), as a hash."""
    try:
        import json
        d = json.load(io.open(path, encoding='utf-8'))
        part = {'top': {k: d.get(k) for k in MCP_KEYS if k in d},
                'projects': {p: {k: v.get(k) for k in MCP_KEYS if k in v}
                             for p, v in sorted((d.get('projects') or {}).items()) if isinstance(v, dict)}}
        return ('mcp', hashlib.sha256(json.dumps(part, sort_keys=True).encode()).hexdigest()[:16])
    except (IOError, OSError):
        return None
    except Exception:
        return ('unparsed', _sha(path))


def _git_dirs(root):
    """The repo's own git dir and, for a worktree, the common one (config, hooks and info live there)."""
    dot = os.path.join(root, '.git')
    if os.path.isdir(dot):
        return [dot]
    try:
        line = io.open(dot, encoding='utf-8').read().strip()
    except (IOError, OSError):
        return []
    if not line.startswith('gitdir:'):
        return []
    gd = os.path.normpath(os.path.join(root, line[len('gitdir:'):].strip()))
    dirs = [gd]
    try:
        common = io.open(os.path.join(gd, 'commondir'), encoding='utf-8').read().strip()
        dirs.append(os.path.normpath(os.path.join(gd, common)))
    except (IOError, OSError):
        pass
    return dirs


def host_snapshot(home=None, root=None):
    """{name: fingerprint} of every place a planted file would run from later. Small files are hashed; the user
    site is walked by size, mode and mtime (numpy and friends are too big to hash every gate)."""
    home = home or real_home()
    root = root or ROOT
    out = {}
    for f in DOTFILES:
        p = os.path.join(home, f)
        if os.path.lexists(p):
            out['~/' + f] = _entry(p, True)
    for t in HOME_TREES:
        _walk(os.path.join(home, t), '~/' + t, out, hash_small=not t.startswith(('Library/Python', '.local/lib', '.ssh')),
              skip_dirs=TOOLS_SKIP_DIRS)   # ~/.ssh by size/mtime: key material is never read
    for c in CLAUDE_DIRS:
        for name in CLAUDE_SETTINGS:
            p = os.path.join(home, c, name)
            if os.path.lexists(p):
                out['~/%s/%s' % (c, name)] = _settings_runs(p)
        for t in CLAUDE_TREES:
            _walk(os.path.join(home, c, t), '~/%s/%s' % (c, t), out, hash_small=True)
    for i, gd in enumerate(_git_dirs(root)):
        tag = 'git%d:' % i
        for name in os.listdir(gd) if os.path.isdir(gd) else []:
            if name.startswith('config'):
                out[tag + name] = _entry(os.path.join(gd, name), True)
        for sub in ('hooks', 'info'):
            _walk(os.path.join(gd, sub), tag + sub, out, hash_small=True)
    for cj in CLAUDE_JSONS:
        p = os.path.join(home, cj)
        if os.path.lexists(p):
            out['~/' + cj + ' (MCP servers)'] = _mcp_runs(p)
    for t in REPO_TREES:
        _walk(os.path.join(root, t), t, out, hash_small=True, skip_dirs=REPO_SKIP_DIRS, skip_files=TOOLS_SKIP_FILES,
              settings_by_keys=(t == '.claude'))
    for f in ('CLAUDE.md', '.mcp.json'):
        if os.path.lexists(os.path.join(root, f)):
            out[f] = _entry(os.path.join(root, f), True)
    return out


def is_warn(key):
    return key in WARN_KEYS or any(key == p or key.startswith(p + '/') for p in WARN_PREFIXES)


def host_split(before, after):
    """(FAIL lines, WARN lines): a change to a path the app itself manages (WARN_KEYS, WARN_PREFIXES) is said, never red."""
    ch = host_changes(before, after)
    return [l for l in ch if not is_warn(l.split(' ', 1)[1])], [l for l in ch if is_warn(l.split(' ', 1)[1])]


def host_changes(before, after):
    """Sorted 'added X' / 'changed X' / 'removed X' lines, empty when nothing moved."""
    lines = []
    for k in sorted(set(before) | set(after)):
        if k not in before:
            lines.append('added ' + k)
        elif k not in after:
            lines.append('removed ' + k)
        elif before[k] != after[k]:
            lines.append('changed ' + k)
    return lines


def main(argv):
    cmd = command(argv)
    try:
        os.execv(cmd[0], cmd)
    except OSError as e:
        sys.stdout.write('FAIL jsc sandbox: could not start %s (%s)\n' % (cmd[0], e))
        return NO_SANDBOX_EXIT


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
