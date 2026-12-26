#!/usr/bin/env python3
"""Per-frame comparison of a mutated copy against the real tree.

Used to decide, for a mutation the checkpoints did NOT detect, whether the harness has a blind spot
(a frame-level difference exists that checkpoints are too coarse to see) or the change has no
externally observable effect in that scenario (no difference on any frame).

    python3 frame_trace.py MUTATION_ID [--scenarios a,b] [--jobs N]

For every frame it compares: the simulation fingerprint (every deterministic field of the diagnostics
`read()`), the cumulative `Math.random` call count, the HUD faction strips, and the WebGL canvas hash.
It only observes; it adds no assertion and changes no trace format. Slow (a diagnostics read and a pixel
read per frame): about 3-5 minutes per scenario.
"""
import argparse
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
os.environ['R8_DEBUG_FRAMES'] = '1'
os.environ['R8_DEBUG_CANVAS'] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from core import REPO, DevServer  # noqa: E402
from mutations import MUTATIONS  # noqa: E402
import r8h  # noqa: E402

COLUMNS = ((1, 'simulation fingerprint'), (2, 'Math.random calls'), (3, 'HUD faction strips'), (4, 'canvas pixels'))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('mutation')
    parser.add_argument('--scenarios')
    parser.add_argument('--jobs', type=int, default=2)
    args = parser.parse_args()
    mutation = next((m for m in MUTATIONS if m['id'] == args.mutation), None)
    if mutation is None:
        raise SystemExit(f'unknown mutation {args.mutation!r}; available: {[m["id"] for m in MUTATIONS]}')
    names = [n for n in (args.scenarios.split(',') if args.scenarios else mutation['scenarios'])]

    status_before = r8h.git('status', '--porcelain')
    work = Path(tempfile.mkdtemp(prefix='r8-frametrace-'))
    try:
        copy = work / 'copy'
        copy.mkdir()
        r8h.make_copy(copy)
        target = copy / mutation['file']
        original = target.read_text()
        if original.count(mutation['old']) != 1:
            raise SystemExit('the mutation pattern no longer matches exactly once; update mutations.py')
        print(f'mutation {mutation["id"]}: {mutation["description"]}')
        with DevServer(REPO) as server:
            r8h.warm_up(server)
            reference = r8h.run_all(server, names, args.jobs)
        target.write_text(original.replace(mutation['old'], mutation['new']))
        with DevServer(copy, config='vite.r8.config.js') as server:
            r8h.warm_up(server)
            mutated = r8h.run_all(server, names, args.jobs)
    finally:
        shutil.rmtree(work, ignore_errors=True)

    for name in names:
        a, b = reference[name]['_debug_rows'], mutated[name]['_debug_rows']
        print(f'\n{name}: {len(a)} vs {len(b)} frames compared')
        for index, label in COLUMNS:
            differing = [row_a[0] for row_a, row_b in zip(a, b) if row_a[index] != row_b[index]]
            if differing:
                print(f'  {label:24s}: DIFFERS on {len(differing)} frames, first at frame {differing[0]} (last {differing[-1]})')
            else:
                print(f'  {label:24s}: identical on every frame')
    print(f'\ntemporary copy removed: {not work.exists()}')
    print(f'repository status unchanged: {status_before == r8h.git("status", "--porcelain")}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
