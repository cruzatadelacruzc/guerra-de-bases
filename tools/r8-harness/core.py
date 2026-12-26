"""R8 characterization harness: driver library.

Runs the REAL application (web/src/main.ts -> createGameRuntime) in headless Chrome under
`vite dev`, on top of the in-page virtual world from init.js. Nothing in web/ is modified.

Only the Python standard library and Playwright (already installed globally) are used.
"""
from __future__ import annotations

import json
import os
import sys
import signal
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
CHROME = os.environ.get('R8_CHROME', '/usr/bin/google-chrome')
CHROME_ARGS = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
]
VIEWPORT = {'width': 480, 'height': 270}
SEED = 12345
SAMPLE_RATE = 48000
BATCH = 20  # frames per evaluate: a single call with hundreds of frames starves the browser


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


class DevServer:
    """`vite dev` for a repository root (the repo itself, or an isolated copy)."""

    def __init__(self, root: Path, log_path: Path | None = None, config: str = 'vite.config.js'):
        self.root = Path(root)
        self.config = config
        self.port = free_port()
        self.log_path = log_path or Path('/tmp') / f'r8-vite-{self.port}.log'
        self.proc: subprocess.Popen | None = None

    @property
    def url(self) -> str:
        return f'http://127.0.0.1:{self.port}/'

    def start(self) -> 'DevServer':
        log = open(self.log_path, 'w')
        self.proc = subprocess.Popen(
            ['npx', 'vite', '--config', self.config, '--host', '127.0.0.1',
             '--port', str(self.port), '--strictPort'],
            cwd=self.root, env={**os.environ, 'NODE_ENV': 'development'},
            stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        deadline = time.time() + 60
        while time.time() < deadline:
            try:
                with urllib.request.urlopen(self.url, timeout=2) as response:
                    if response.status == 200:
                        return self
            except OSError:
                time.sleep(0.3)
        raise RuntimeError(f'vite did not start; see {self.log_path}')

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            os.killpg(self.proc.pid, signal.SIGTERM)
            try:
                self.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(self.proc.pid, signal.SIGKILL)

    def __enter__(self) -> 'DevServer':
        return self.start()

    def __exit__(self, *exc) -> None:
        self.stop()


def browser_script(seed: int = SEED) -> str:
    config = json.dumps({'seed': seed, 'sampleRate': SAMPLE_RATE, 'keepHudText': bool(os.environ.get('R8_KEEP_HUD_TEXT')), 'debugRandom': bool(os.environ.get('R8_DEBUG_RANDOM')), 'debugFrames': bool(os.environ.get('R8_DEBUG_FRAMES')), 'debugCanvas': bool(os.environ.get('R8_DEBUG_CANVAS')), 'resizeObserver': os.environ.get('R8_RESIZE_OBSERVER', 'virtual')})
    return f'window.__R8_CONFIG = {config};\n' + (HERE / 'init.js').read_text()


class Game:
    """One browser session on the real app. Time only moves when `step` is called."""

    def __init__(self, server: DevServer, seed: int = SEED, query: str = '?diagnostics=1&overlay=0'):
        self.server = server
        self.seed = seed
        self.query = query
        self.errors: list[str] = []
        self.frames = 0
        self._playwright = None
        self._browser = None
        self.page = None

    def __enter__(self) -> 'Game':
        self._playwright = sync_playwright().start()
        self._browser = self._playwright.chromium.launch(executable_path=CHROME, headless=True, args=CHROME_ARGS)
        context = self._browser.new_context(viewport=VIEWPORT, device_scale_factor=1)
        self.page = context.new_page()
        self.page.on('console', lambda m: self.errors.append(f'console: {m.text}') if m.type == 'error' else None)
        self.page.on('pageerror', lambda e: self.errors.append(f'pageerror: {e}'))
        self.page.add_init_script(browser_script(self.seed))
        self.page.goto(self.server.url + self.query, wait_until='load')
        self._boot()
        return self

    def __exit__(self, *exc) -> None:
        try:
            if self._browser:
                self._browser.close()
        finally:
            if self._playwright:
                self._playwright.stop()

    # -- helpers ------------------------------------------------------------------------
    def js(self, expression: str, arg=None):
        return self.page.evaluate(expression, arg) if arg is not None else self.page.evaluate(expression)

    def _poll(self, expression: str, what: str, timeout: float = 90.0, frames: int = 2):
        """Polls from Python (page timers are virtual) while stepping a few frames per try."""
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.js(expression):
                return
            self.step(frames)
            time.sleep(0.15)
        raise RuntimeError(f'timed out waiting for {what}')

    def _boot(self) -> None:
        self._poll('!!window.__gameDiagnostics && !!window.__r8', 'the diagnostics API')
        self._poll('document.fonts.status === "loaded"', 'fonts')
        self.step(4)
        self.frames = self.js('window.__r8.frame()')  # boot may legitimately reload once
        broken = self.js("Array.from(document.fonts).filter(f => f.status === 'error').map(f => f.family + ' ' + f.weight)")
        if broken:
            # A page with fallback fonts lays the HUD out differently from production: refuse to record it.
            raise RuntimeError(f'web fonts failed to load ({broken}); check the dev server file-system allow-list')

    def step(self, frames: int, canvas_every: int = 0, canvas_at_end: bool = False) -> None:
        remaining = frames
        while remaining > 0:
            n = min(BATCH, remaining)
            remaining -= n
            options = {'canvasEvery': canvas_every, 'canvasAtEnd': canvas_at_end and remaining == 0}
            self.page.evaluate('([n, o]) => { window.__r8.step(n, o); }', [n, options])
            self.frames += n

    def check_not_reloaded(self) -> None:
        """A page reload (vite re-optimizing dependencies) would silently restart the virtual world."""
        actual = self.js('window.__r8.frame()')
        if actual != self.frames:
            raise RuntimeError(f'the page reloaded during the run (frame {actual}, expected {self.frames})')

    def mark(self, label: str) -> None:
        self.js('(l) => { window.__r8.mark(l); }', label)

    def center_of(self, selector: str):
        return self.js(
            """(s) => { const e = document.querySelector(s); if (!e) return null;
                const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }""",
            selector)

    def click(self, selector: str) -> None:
        """A real mouse click on the centre of an element (no Playwright actionability waits:
        those rely on requestAnimationFrame, which is virtual here)."""
        point = self.center_of(selector)
        waited = 0
        while (point is None or point[0] <= 0 or point[1] <= 0) and waited < 180:
            self.step(5)  # transitions run on virtual timers: wait in frames, which is deterministic
            waited += 5
            point = self.center_of(selector)
        if point is None or point[0] <= 0 or point[1] <= 0:
            raise RuntimeError(f'{selector} is missing or never laid out (centre {point})')
        if point[0] > VIEWPORT['width'] or point[1] > VIEWPORT['height']:
            # Off-screen at this small viewport (e.g. the tall game-over card): a real mouse click would
            # land on nothing, so invoke the element's own click handler instead.
            self.js('(s) => { document.querySelector(s).click(); }', selector)
            return
        self.page.mouse.click(point[0], point[1])

    def click_ground(self, x: float, z: float) -> None:
        """A real mouse click on the canvas at the screen position of a ground point."""
        sx, sy, hit = self.js(
            """([x, z]) => { const p = window.__gameDiagnostics.screenPointFor(x, z);
                const el = document.elementFromPoint(p.x, p.y);
                return [p.x, p.y, el ? el.tagName : null]; }""", [x, z])
        if hit != 'CANVAS':
            raise RuntimeError(f'ground point ({x}, {z}) is at screen ({sx:.0f}, {sy:.0f}) which is {hit}, not the canvas')
        self.page.mouse.move(sx, sy)
        self.page.mouse.down()
        self.page.mouse.up()

    def events(self) -> list:
        return self.js('window.__r8.events.slice()')

    def snapshot(self) -> dict:
        self.check_not_reloaded()
        return self.js(SNAPSHOT_JS)


# Deterministic observations read through the real runtime's own diagnostics API. Timing metrics
# (milliseconds, fps, memory) are excluded on purpose: they are not part of behaviour.
SNAPSHOT_JS = """() => {
  const d = window.__gameDiagnostics;
  const r = d.read();
  const keep = {};
  for (const k of Object.keys(r)) {
    if (/Ms$|^fps$|memory|Bytes$|^sampleCount$|PerSecond$|PerFrame$/.test(k)) continue;
    keep[k] = r[k];
  }
  return {
    frame: window.__r8.frame(),
    virtualMs: window.__r8.virtualMs(),
    read: keep,
    resources: d.readResources(),
    lifecycle: d.lifecycleCounts(),
    entities: d.entities().length,
    entitiesPlayer: d.entities({ faction: 'player' }).length,
    entitiesEnemy: d.entities({ faction: 'enemy' }).length,
  };
}"""
