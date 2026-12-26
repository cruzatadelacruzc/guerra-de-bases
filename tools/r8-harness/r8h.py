#!/usr/bin/env python3
"""R8 characterization harness: command line.

    r8h.py list
    r8h.py record      --out DIR  [--scenarios a,b] [--jobs N] [--rev SHA | --root DIR]   write traces
    r8h.py determinism            [--scenarios a,b] [--jobs N] [--rev SHA | --root DIR]   two runs must be identical
    r8h.py check       [--baseline DIR] [--scenarios a,b] [--jobs N] [--rev SHA | --root DIR]   one run vs a baseline
    r8h.py mutate      [--mutations a,b] [--scenarios a,b] [--jobs N]   sensitivity check in a temporary copy

See README.md. Nothing here modifies web/; `mutate` works on an isolated copy.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import contextlib
import hashlib
import io
import json
import multiprocessing
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from core import REPO, SAMPLE_RATE, SEED, VIEWPORT, DevServer, Game  # noqa: E402
from scenarios import SCENARIOS, Recorder  # noqa: E402

HARNESS_VERSION = 1
BASELINE_DIR = HERE / 'baseline'


class Remote:
    """Just enough of a DevServer for a worker process that only knows the URL."""

    def __init__(self, url: str):
        self.url = url


def git(*args: str, cwd: Path = REPO) -> str:
    return subprocess.check_output(['git', *args], cwd=cwd, text=True).strip()


def web_digest(root: Path) -> str:
    """Content hash of <root>/web (relative paths + file contents): identifies any directory, git or not."""
    digest = hashlib.sha256()
    web = root / 'web'
    for path in sorted(p for p in web.rglob('*') if p.is_file()):
        digest.update(path.relative_to(web).as_posix().encode() + b'\0')
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def source_id(root: Path) -> dict:
    identity: dict = {'web_sha256': web_digest(root), 'tree': None, 'dirty': None}
    if (root / '.git').exists():
        identity['tree'] = git('rev-parse', 'HEAD:web', cwd=root)
        identity['dirty'] = bool(git('status', '--porcelain', '--', 'web', cwd=root))
    return identity


# -- running -------------------------------------------------------------------------------------
def summarize(events: list) -> dict:
    kinds: dict[str, int] = {}
    for event in events:
        kinds[event[2]] = kinds.get(event[2], 0) + 1
    audio = [e[3] for e in events if e[2] == 'a']
    toasts = []
    for e in events:
        if e[2] == 'dom' and e[3]['n'] == 'toast' and 'opacity-0' not in e[3]['cls'] and e[3]['text'] not in toasts:
            toasts.append(e[3]['text'])
    return {
        'events': kinds,
        'oscillators': sum(1 for a in audio if a.startswith('ctx.createOscillator')),
        'noise_sources': sum(1 for a in audio if a.startswith('ctx.createBufferSource')),
        'vibrations': [e[3] for e in events if e[2] == 'v'],
        'toasts': toasts,
    }


def run_scenario(url: str, name: str, seed: int = SEED) -> dict:
    started = time.time()
    with Game(Remote(url), seed=seed) as game:
        recorder = Recorder(game)
        SCENARIOS[name](recorder)
        events = game.events()
        trace = {
            'scenario': name,
            'frames': game.js('window.__r8.frame()'),
            'virtual_ms': game.js('window.__r8.virtualMs()'),
            'errors': list(game.errors),
            'checkpoints': recorder.checkpoints,
            'events': events,
            'summary': summarize(events),
        }
        if os.environ.get('R8_DEBUG_FRAMES'):
            trace['_debug_rows'] = game.js('window.__r8.debugRows.slice()')
    trace['_wall_seconds'] = round(time.time() - started, 1)
    return trace


def _worker(args: tuple) -> dict:
    url, name, seed = args
    return run_scenario(url, name, seed)


def warm_up(server: DevServer) -> None:
    """Loads the app once so vite's dependency optimizer cannot reload a page during a real run."""
    with Game(server):
        pass
    time.sleep(3)
    with Game(server):
        pass


def run_all(server: DevServer, names: list[str], jobs: int, seed: int = SEED) -> dict[str, dict]:
    jobs = max(1, min(jobs, len(names)))
    work = [(server.url, name, seed) for name in names]
    if jobs == 1:
        return {name: _worker(item) for name, item in zip(names, work)}
    context = multiprocessing.get_context('spawn')
    with concurrent.futures.ProcessPoolExecutor(max_workers=jobs, mp_context=context) as pool:
        return dict(zip(names, pool.map(_worker, work)))


def environment() -> dict:
    return {
        'harness_version': HARNESS_VERSION,
        'chrome': subprocess.check_output([os.environ.get('R8_CHROME', '/usr/bin/google-chrome'), '--version'], text=True).strip(),
        'viewport': VIEWPORT,
        'audio_sample_rate': SAMPLE_RATE,
        'seed': SEED,
        'renderer': 'swiftshader (software WebGL)',
    }


# -- comparing -----------------------------------------------------------------------------------
COMPARED = ('frames', 'virtual_ms', 'errors', 'checkpoints', 'events')


def compare(a: dict, b: dict, limit: int = 6) -> list[str]:
    """Differences between two traces of the same scenario; empty list means identical."""
    problems: list[str] = []
    for key in ('frames', 'virtual_ms', 'errors'):
        if a[key] != b[key]:
            problems.append(f'{key}: {a[key]!r} != {b[key]!r}')
    if len(a['checkpoints']) != len(b['checkpoints']):
        problems.append(f'checkpoint count {len(a["checkpoints"])} != {len(b["checkpoints"])}')
    for index, (x, y) in enumerate(zip(a['checkpoints'], b['checkpoints'])):
        if x == y:
            continue
        label = x.get('label')
        fields = [k for k in x if x.get(k) != y.get(k)]
        detail = []
        for field in fields:
            if isinstance(x[field], dict) and isinstance(y.get(field), dict):
                diff = {k: (x[field].get(k), y[field].get(k)) for k in set(x[field]) | set(y[field]) if x[field].get(k) != y[field].get(k)}
                detail.append(f'{field}: {diff}')
            else:
                detail.append(f'{field}: {x[field]!r} != {y.get(field)!r}')
        problems.append(f'checkpoint #{index} "{label}" differs: ' + '; '.join(detail)[:400])
        if len(problems) >= limit:
            return problems
    ea, eb = a['events'], b['events']
    if ea != eb:
        first = next((i for i, (x, y) in enumerate(zip(ea, eb)) if x != y), min(len(ea), len(eb)))
        problems.append(f'events: {len(ea)} vs {len(eb)}; first difference at #{first}')
        for label, events in (('baseline', ea), ('current ', eb)):
            problems.append(f'  {label}[{first}] = {json.dumps(events[first])[:240] if first < len(events) else "(missing)"}')
    return problems[:limit + 3]


CATEGORIES = (
    ('simulation', 'checkpoints: economy, CP, health, census, entities, scene resources, lifecycle counters'),
    ('audio', 'every call and property write on the fake Web Audio graph'),
    ('vibration', 'navigator.vibrate calls'),
    ('hud-dom', 'every change of the HUD, toast, hint, Nexus alert, menu and modals (content, class, style)'),
    ('canvas', 'WebGL drawing-buffer hashes'),
    ('errors', 'exceptions in frame callbacks or timers, page errors, console errors'),
)


def category_verdicts(a: dict, b: dict) -> dict[str, bool]:
    """True per category when the two traces are identical in it. Used to report simulation,
    presentation and audio/haptic determinism separately."""
    def kind(trace: dict, name: str) -> list:
        return [e for e in trace['events'] if e[2] == name]

    def sim(trace: dict) -> list:
        return [{k: v for k, v in c.items()} for c in trace['checkpoints']]

    return {
        'simulation': sim(a) == sim(b) and a['frames'] == b['frames'],
        'audio': kind(a, 'a') == kind(b, 'a'),
        'vibration': kind(a, 'v') == kind(b, 'v'),
        'hud-dom': kind(a, 'dom') == kind(b, 'dom'),
        'canvas': kind(a, 'canvas') == kind(b, 'canvas'),
        'errors': a['errors'] == b['errors'] and kind(a, 'err') == kind(b, 'err'),
    }


def verdict_line(a: dict, b: dict) -> str:
    return ' | '.join(f'{name} {"ok" if ok else "DIFF"}' for name, ok in category_verdicts(a, b).items())


def write_traces(traces: dict[str, dict], out: Path, meta: dict) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name, trace in traces.items():
        clean = {k: v for k, v in trace.items() if not k.startswith('_')}
        (out / f'{name}.json').write_text(json.dumps(clean, indent=None, separators=(',', ':'), sort_keys=True))
    (out / 'meta.json').write_text(json.dumps(meta, indent=2, sort_keys=True) + '\n')


def read_trace(directory: Path, name: str) -> dict:
    return json.loads((directory / f'{name}.json').read_text())


def pick(value: str | None) -> list[str]:
    if not value:
        return list(SCENARIOS)
    names = [n.strip() for n in value.split(',') if n.strip()]
    unknown = [n for n in names if n not in SCENARIOS]
    if unknown:
        raise SystemExit(f'unknown scenarios: {unknown}; available: {list(SCENARIOS)}')
    return names


# -- commands ------------------------------------------------------------------------------------
def cmd_list(_: argparse.Namespace) -> int:
    for name, fn in SCENARIOS.items():
        print(f'{name:22s} {(fn.__doc__ or "").strip().splitlines()[0]}')
    return 0


@contextlib.contextmanager
def served_tree(args: argparse.Namespace):
    """Serves the tree the command works on and yields (server, source metadata).

    default      the working tree of this repository (what a refactoring task is changing)
    --rev REV    an isolated copy of that commit, built with `git archive` into a temporary directory:
                 no checkout, no worktree, no hooks, the active branch and working tree are never touched
    --root DIR   an existing directory laid out like the repository (needs web/ and node_modules)
    """
    tmp: Path | None = None
    cfg_tmp: Path | None = None
    try:
        if args.rev and args.root:
            raise SystemExit('use either --rev or --root, not both')
        if args.rev:
            sha = git('rev-parse', '--verify', f'{args.rev}^{{commit}}')
            tmp = Path(tempfile.mkdtemp(prefix='r8-rev-'))
            archive_revision(sha, tmp)
            root, config = tmp, 'vite.r8.config.js'
            source = {'mode': 'git archive', 'rev': sha, 'tree': git('rev-parse', f'{sha}:web'), 'dirty': False,
                      'web_sha256': web_digest(tmp)}
        elif args.root:
            root = Path(args.root).resolve()
            if not (root / 'web').is_dir() or not (root / 'node_modules').exists() or not (root / 'vite.config.js').is_file():
                raise SystemExit(f'{root} must contain web/, node_modules and vite.config.js')
            # The chosen directory is read-only for the harness: vite's own cache (node_modules/.vite) and
            # its config bundling would write into it, so use a wrapper config in a temporary directory.
            cfg_tmp = Path(tempfile.mkdtemp(prefix='r8-rootcfg-'))
            (cfg_tmp / 'node_modules').symlink_to((root / 'node_modules').resolve())
            (cfg_tmp / 'vite.r8.config.js').write_text(
                f"import base from {json.dumps(str(root / 'vite.config.js'))};\n"
                'export default {\n'
                '  ...base,\n'
                f"  cacheDir: {json.dumps(str(cfg_tmp / '.vite-cache'))},\n"
                '  server: { ...base.server, fs: { allow: ['
                f"{json.dumps(str(root))}, {json.dumps(str((root / 'node_modules').resolve()))}] }} }},\n"
                '};\n')
            config = str(cfg_tmp / 'vite.r8.config.js')
            source = {'mode': '--root', 'root': str(root), **source_id(root)}
            if (root / '.git').exists():
                source['rev'] = git('rev-parse', 'HEAD', cwd=root)
        else:
            root, config = REPO, 'vite.config.js'
            source = {'mode': 'working tree', 'rev': git('rev-parse', 'HEAD'), **source_id(REPO)}
        with DevServer(root, config=config) as server:
            warm_up(server)
            yield server, source
    finally:
        for leftover in (tmp, cfg_tmp):
            if leftover is not None:
                shutil.rmtree(leftover, ignore_errors=True)


def cmd_record(args: argparse.Namespace) -> int:
    names = pick(args.scenarios)
    with served_tree(args) as (server, source):
        traces = run_all(server, names, args.jobs)
    meta = {'environment': environment(), 'source': source,
            'scenarios': {n: {'frames': t['frames'], 'wall_seconds': t['_wall_seconds'], 'summary': t['summary']} for n, t in traces.items()}}
    write_traces(traces, Path(args.out), meta)
    print(f'source: {json.dumps(source)}')
    for name, trace in traces.items():
        print(f'recorded {name}: {trace["frames"]} frames, {len(trace["events"])} events, {trace["_wall_seconds"]} s')
    return 0


def cmd_determinism(args: argparse.Namespace) -> int:
    names = pick(args.scenarios)
    with served_tree(args) as (server, source):
        print(f'source: {json.dumps(source)}')
        first = run_all(server, names, args.jobs)
        second = run_all(server, names, args.jobs)
    bad = 0
    for name in names:
        problems = compare(first[name], second[name])
        print(f'{"IDENTICAL" if not problems else "DIFFERENT "}  {name}  ({first[name]["frames"]} frames, {len(first[name]["events"])} events)')
        print(f'    {verdict_line(first[name], second[name])}')
        for line in problems:
            print('   ', line)
        bad += bool(problems)
    return 1 if bad else 0


def cmd_check(args: argparse.Namespace) -> int:
    names = pick(args.scenarios)
    baseline = Path(args.baseline)
    recorded = json.loads((baseline / 'meta.json').read_text())['source'] if (baseline / 'meta.json').exists() else {}
    with served_tree(args) as (server, source):
        traces = run_all(server, names, args.jobs)
    print(f'baseline source: web tree {recorded.get("tree")} web sha256 {recorded.get("web_sha256")} (rev {recorded.get("rev")})')
    print(f'current  source: web tree {source.get("tree")} web sha256 {source.get("web_sha256")} (rev {source.get("rev")}, {source.get("mode")}{", root " + source["root"] if source.get("root") else ""})')
    bad = 0
    for name in names:
        reference = read_trace(baseline, name)
        problems = compare(reference, traces[name])
        print(f'{"IDENTICAL" if not problems else "DIFFERENT "}  {name}')
        print(f'    {verdict_line(reference, traces[name])}')
        for line in problems:
            print('   ', line)
        bad += bool(problems)
    return 1 if bad else 0


# -- mutation check ------------------------------------------------------------------------------
COPY_ITEMS = ['web', 'package.json', 'package-lock.json', 'vite.config.js', 'tsconfig.json',
              'tailwind.config.cjs', 'postcss.config.cjs', 'tailwind.js', 'capacitor.config.json']


def archive_revision(sha: str, dest: Path) -> None:
    """Extracts the harness-relevant files of a commit into dest (git archive: no checkout, no hooks)."""
    present = set(git('ls-tree', '--name-only', sha).splitlines())
    items = [item for item in COPY_ITEMS if item in present]
    data = subprocess.check_output(['git', 'archive', '--format=tar', sha, *items], cwd=REPO)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        archive.extractall(dest, filter='data')
    link_and_configure(dest)


def link_and_configure(dest: Path) -> None:
    (dest / 'node_modules').symlink_to(REPO / 'node_modules')
    # The copy gets its own optimizer cache (it must not read or write the repository's node_modules/.vite)
    # and may serve files from the real node_modules the symlink points to: without this allow-list vite
    # answers 403 for the @fontsource fonts, and the page would silently render with fallback fonts.
    (dest / 'vite.r8.config.js').write_text(
        "import base from './vite.config.js';\n"
        'export default {\n'
        '  ...base,\n'
        f"  cacheDir: {json.dumps(str(dest / '.vite-cache'))},\n"
        '  server: { ...base.server, fs: { allow: ['
        f"{json.dumps(str(dest))}, {json.dumps(str(REPO / 'node_modules'))}] }} }},\n"
        '};\n')


def make_copy(dest: Path) -> None:
    """Working-tree copy (including uncommitted web/ changes) with node_modules linked, outside the repo."""
    for item in COPY_ITEMS:
        source = REPO / item
        if source.is_dir():
            shutil.copytree(source, dest / item, symlinks=True)
        elif source.exists():
            shutil.copy2(source, dest / item)
    link_and_configure(dest)


def cmd_mutate(args: argparse.Namespace) -> int:
    from mutations import MUTATIONS

    names = pick(args.scenarios) if args.scenarios else sorted({s for m in MUTATIONS for s in m['scenarios']})
    selected = [m for m in MUTATIONS if not args.mutations or m['id'] in args.mutations.split(',')]
    baseline = Path(args.baseline)
    status_before = git('status', '--porcelain')
    work = Path(tempfile.mkdtemp(prefix='r8-mutation-'))
    report: list[tuple[str, bool | None, str]] = []
    code = 0
    try:
        copy = work / 'copy'
        copy.mkdir()
        make_copy(copy)
        print(f'isolated copy: {copy}')

        def run_variant(wanted: list[str]) -> dict[str, dict]:
            with DevServer(copy, config='vite.r8.config.js') as server_:
                warm_up(server_)
                return run_all(server_, wanted, args.jobs)

        control = run_variant(names)
        control_bad = [n for n in names if compare(read_trace(baseline, n), control[n])]
        for n in names:
            print(f'  control {n}: {verdict_line(read_trace(baseline, n), control[n])}')
        print(f'CONTROL (unmutated copy vs baseline): '
              f'{"identical in all " + str(len(names)) + " scenarios" if not control_bad else "DIFFERENT in " + str(control_bad)}')
        if control_bad:
            print('the unmutated copy already differs from the baseline: mutation results would be meaningless')
            code = 2
        else:
            for mutation in selected:
                target = copy / mutation['file']
                original = target.read_text()
                count = original.count(mutation['old'])
                if count != 1:
                    report.append((mutation['id'], None, f'pattern found {count} times, expected exactly 1 (update mutations.py)'))
                    continue
                target.write_text(original.replace(mutation['old'], mutation['new']))
                try:
                    wanted = [n for n in names if n in mutation['scenarios']]
                    traces = run_variant(wanted)
                finally:
                    target.write_text(original)
                lines = []
                hit = False
                for n in wanted:
                    reference = read_trace(baseline, n)
                    problems = compare(reference, traces[n])
                    differing = [name for name, ok in category_verdicts(reference, traces[n]).items() if not ok]
                    hit = hit or bool(problems)
                    lines.append(f'{n}: {"differs in " + ", ".join(differing) if problems else "IDENTICAL to baseline"}'
                                 + (f' -- {problems[0][:200]}' if problems else ''))
                report.append((mutation['id'], hit, f'{mutation["description"]}\n        ' + '\n        '.join(lines)))
    finally:
        shutil.rmtree(work, ignore_errors=True)
    status_after = git('status', '--porcelain')
    print('\nMUTATION RESULTS')
    for mutation_id, detected, text in report:
        mark = 'DETECTED    ' if detected else ('NOT DETECTED' if detected is False else 'ERROR       ')
        print(f'  [{mark}] {mutation_id}: {text}')
    print(f'\ntemporary copy removed: {not work.exists()}')
    print(f'repository status unchanged: {status_before == status_after}')
    if status_before != status_after:
        return 3
    if code:
        return code
    return 0 if report and all(d for _, d, _ in report) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('list').set_defaults(func=cmd_list)
    for name, func in (('record', cmd_record), ('determinism', cmd_determinism), ('check', cmd_check), ('mutate', cmd_mutate)):
        p = sub.add_parser(name)
        p.add_argument('--scenarios', help='comma-separated scenario names (default: all)')
        p.add_argument('--jobs', type=int, default=1, help='scenarios run in parallel (each is its own browser)')
        if name in ('record', 'determinism', 'check'):
            p.add_argument('--rev', help='serve an isolated copy of this commit (git archive; never touches your checkout)')
            p.add_argument('--root', help='serve an existing directory laid out like the repository')
        if name == 'record':
            p.add_argument('--out', required=True)
        if name in ('check', 'mutate'):
            p.add_argument('--baseline', default=str(BASELINE_DIR))
        if name == 'mutate':
            p.add_argument('--mutations', help='comma-separated mutation ids (default: all)')
        p.set_defaults(func=func)
    args = parser.parse_args()
    return args.func(args)


if __name__ == '__main__':
    raise SystemExit(main())
