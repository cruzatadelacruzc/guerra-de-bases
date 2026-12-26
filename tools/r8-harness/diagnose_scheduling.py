#!/usr/bin/env python3
"""Evidence for the HUD scheduling finding (see README, "Planificación del HUD").

Repeats the first frames of a match N times and groups the runs by their full event trace.

    R8_RESIZE_OBSERVER=real    python3 diagnose_scheduling.py 12   # genuine browser ResizeObserver: expect >1 trace
    R8_RESIZE_OBSERVER=virtual python3 diagnose_scheduling.py 12   # harness default: expect exactly 1 trace

In `real` mode the genuine observer is wrapped so every delivery is logged as an `ro` event with the
virtual frame it landed in; those frames are printed per distinct trace, which shows that the HUD traces
split exactly where the real delivery frame differs. Exit code 1 if `virtual` mode yields more than one trace.
"""
import hashlib
import json
import os
import sys

sys.dont_write_bytecode = True
os.environ['R8_KEEP_HUD_TEXT'] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from core import REPO, DevServer, Game  # noqa: E402
from scenarios import Recorder, start_match  # noqa: E402

RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 10
FRAMES = int(sys.argv[2]) if len(sys.argv) > 2 else 100
MODE = os.environ.get('R8_RESIZE_OBSERVER', 'virtual')


def one(server) -> list:
    with Game(server) as game:
        start_match(Recorder(game))
        game.step(FRAMES)
        return game.events()


def signature(events: list) -> str:
    return hashlib.sha1(json.dumps([e for e in events if e[2] != 'ro']).encode()).hexdigest()[:10]


def hud_frames(events: list) -> list:
    return [e[0] for e in events if e[2] == 'dom' and e[3]['n'] == 'hud']


def main() -> int:
    with DevServer(REPO) as server:
        with Game(server):
            pass
        runs = [one(server) for _ in range(RUNS)]
    groups: dict[str, list[int]] = {}
    for index, events in enumerate(runs):
        groups.setdefault(signature(events), []).append(index)
    print(f'MODE={MODE}: {RUNS} runs of {FRAMES} frames after the match starts -> {len(groups)} distinct trace(s)')
    for key, members in groups.items():
        sample = runs[members[0]]
        ro = [e[0] for e in sample if e[2] == 'ro']
        print(f'  trace {key}: runs {members}')
        print(f'      HUD change events at frames {hud_frames(sample)[:16]}')
        if MODE == 'real':
            print(f'      real ResizeObserver deliveries at frames {ro[:16]}')
    return 1 if (MODE == 'virtual' and len(groups) > 1) else 0


if __name__ == '__main__':
    raise SystemExit(main())
