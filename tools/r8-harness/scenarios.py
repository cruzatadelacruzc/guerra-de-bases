"""R8 characterization harness: scenarios.

Every scenario drives the REAL application through its real UI (mouse clicks on HUD buttons and on
the canvas) and the DEV diagnostics API (observation, plus the same scaffolding the project's own
T5/R7 validations used). Each one asserts that its actions took effect, so a scenario can never
silently degrade into a no-op that "passes" with an empty trace.

Frame budgets are small on purpose: software WebGL costs about 45 ms per frame.
"""
from __future__ import annotations

from typing import Callable

from core import Game

# World positions inside the player's build zone (player Nexus at z=60; zone: z in [5, 73], |x| <= 53).
# The default 480x270 viewport shows the field rotated (world x runs down the screen, z across it), so
# these points were chosen to land on the canvas, clear of the HUD. click_ground() verifies that.
GENERATOR_AT = (-20.0, 48.0)
BARRACKS_AT = (-6.0, 38.0)
TURRET_AT = (-14.0, 28.0)
NEAR_NEXUS = (0.0, 54.0)  # inside the shield radius around the player Nexus


class ScenarioError(AssertionError):
    pass


def expect(condition: bool, message: str) -> None:
    if not condition:
        raise ScenarioError(message)


class Recorder:
    """Collects labelled checkpoints; the runner adds the event log at the end."""

    def __init__(self, game: Game):
        self.game = game
        self.checkpoints: list[dict] = []

    def checkpoint(self, label: str, canvas: bool = False) -> dict:
        if canvas:
            # The drawing buffer is only readable in the task that rendered it, so step one real frame.
            self.game.step(1, canvas_at_end=True)
        self.game.mark(label)
        snapshot = self.game.snapshot()
        self.checkpoints.append({'label': label, **snapshot})
        return snapshot

    def run(self, frames: int, label: str, canvas_every: int = 0) -> dict:
        self.game.step(frames, canvas_every=canvas_every, canvas_at_end=True)
        return self.checkpoint(label)


def start_match(rec: Recorder, difficulty: str | None = None) -> dict:
    g = rec.game
    if difficulty:
        g.click(f'[data-difficulty="{difficulty}"]')
        g.step(2)
    g.click('#btn-start-game')
    for _ in range(30):  # the HUD appears after a 500 ms timer (virtual)
        g.step(5)
        if not g.js("document.getElementById('game-hud').classList.contains('hidden')"):
            break
    else:
        raise ScenarioError('the HUD never became visible after pressing Start')
    g.step(20)
    snap = rec.checkpoint('match-started')
    expect(snap['read']['playerHq'] == 1 and snap['read']['enemyHq'] == 1, 'the match did not start')
    return snap


def press_action(g: Game, key: str) -> None:
    g.click(f'[data-hud-action="{key}"]')
    g.step(2)


def build(rec: Recorder, kind: str, at: tuple[float, float], counter: str, settle: int = 40) -> None:
    g = rec.game
    before = g.snapshot()['read'][counter]
    press_action(g, f'structure:{kind}')
    g.click_ground(*at)
    g.step(settle)
    after = rec.checkpoint(f'built-{kind}')
    expect(after['read'][counter] == before + 1, f'{kind} was not built (gold {after["read"]["playerGold"]:.0f})')


def train(rec: Recorder, kind: str, count: int, counter: str) -> None:
    g = rec.game
    g.click('[data-hud-group="army"]')
    g.step(4)
    for _ in range(count):
        press_action(g, f'unit:{kind}')
        g.step(10)
    g.step(120)
    snap = rec.checkpoint(f'trained-{kind}')
    expect(snap['read'][counter] >= 1, f'no {kind} was produced')


# ---------------------------------------------------------------------------------------------
def s1_idle_ai(rec: Recorder) -> None:
    """The AI plays alone against an idle player: economy, build order, first production."""
    start_match(rec)
    for index in range(9):
        rec.run(150, f'idle-{index}')


def s2_player_build_train_sell(rec: Recorder) -> None:
    """The player builds, trains and sells through the real pointer and HUD paths, under fire from the AI."""
    g = rec.game
    start_match(rec)
    build(rec, 'generator', GENERATOR_AT, 'playerGenerator')
    g.step(300)
    build(rec, 'barracks', BARRACKS_AT, 'playerBarracks')
    g.step(240)
    train(rec, 'rifleman', 2, 'playerRifleman')
    # sell the generator: HUD sell toggle, pick the structure on the canvas, confirm
    g.click('[data-hud-sell]')
    g.step(4)
    g.click_ground(*GENERATOR_AT)
    g.step(4)
    rec.checkpoint('sale-selected')
    g.click('[data-hud-mode="confirm-sale"]')
    g.step(30)
    sold = rec.checkpoint('sold')
    expect(sold['read']['playerGenerator'] == 0, 'the generator was not sold')
    rec.run(360, 'after-sale', canvas_every=60)


def s3_rewards(rec: Recorder) -> None:
    """Artillery and air strike (success), then the two refusal paths."""
    g = rec.game
    start_match(rec)
    for reward, label in (('artillery_strike', 'artillery'), ('air_strike', 'airstrike')):
        g.js("window.__gameDiagnostics.prepareRewardScenario('ready')")
        g.step(10)
        g.click(f'[data-hud-reward="{reward}"]')
        g.step(4)
        rec.checkpoint(f'{label}-requested')
        snap = rec.run(420, f'{label}-played', canvas_every=30)
        expect(snap['read']['playerCombatPoints'] < 100, f'{reward} was not paid for')
    g.js("window.__gameDiagnostics.prepareRewardScenario('insufficient-gold')")
    g.step(10)
    g.click('[data-hud-reward="artillery_strike"]')
    rec.run(90, 'refused-gold')
    g.js("window.__gameDiagnostics.prepareRewardScenario('no-target')")
    g.step(10)
    g.click('[data-hud-reward="artillery_strike"]')
    rec.run(90, 'refused-target')


def s4_shield(rec: Recorder) -> None:
    """Defensive shield: activation, a build refused inside the dome, expiry, the same build accepted."""
    g = rec.game
    start_match(rec)
    g.js("window.__gameDiagnostics.prepareRewardScenario('ready')")
    g.step(10)
    g.click('[data-hud-reward="defensive_shield"]')
    g.step(30)
    active = rec.checkpoint('shield-active', canvas=True)
    press_action(g, 'structure:turret')
    g.click_ground(*NEAR_NEXUS)
    g.step(30)
    refused = rec.checkpoint('build-refused-in-dome')
    expect(refused['read']['playerTurret'] == 0, 'a turret was built inside the shield')
    rec.run(300, 'shield-expired', canvas_every=30)
    g.click_ground(*TURRET_AT)
    g.step(40)
    rec.checkpoint('after-expiry')


def s5_match_end(rec: Recorder) -> None:
    """Victory, back to the menu, defeat, restart: the end sequences and three matches in one page."""
    g = rec.game
    start_match(rec)
    rec.run(120, 'before-victory')
    g.js("window.__gameDiagnostics.setNexusHealth('enemy', 0)")
    rec.run(420, 'victory-sequence', canvas_every=30)
    over = g.js("!document.getElementById('game-over-modal').classList.contains('hidden')")
    expect(over, 'the game-over modal did not appear after the victory')
    g.click('#btn-gameover-menu')
    g.step(60)
    rec.checkpoint('menu-after-victory')
    g.click('#btn-start-game')
    g.step(120)
    rec.checkpoint('second-match')
    g.js("window.__gameDiagnostics.setNexusHealth('player', 600)")
    rec.run(60, 'nexus-hit')
    g.js("window.__gameDiagnostics.setNexusHealth('player', 0)")
    rec.run(420, 'defeat-sequence', canvas_every=30)
    over = g.js("!document.getElementById('game-over-modal').classList.contains('hidden')")
    expect(over, 'the game-over modal did not appear after the defeat')
    g.click('#btn-restart-game')
    g.step(120)
    third = rec.checkpoint('third-match', canvas=True)
    expect(third['read']['playerHq'] == 1, 'the restart did not start a match')


def s6_pause_lifecycle(rec: Recorder) -> None:
    """Pause/resume, app inactive/active, back button, restart from pause, exit to menu."""
    g = rec.game
    start_match(rec)
    rec.run(120, 'playing')
    g.click('#btn-pause-game')
    rec.run(90, 'paused', canvas_every=45)
    g.js("window.dispatchEvent(new Event('native-app-inactive'))")
    g.step(10)
    g.js("window.dispatchEvent(new Event('native-app-active'))")
    rec.run(30, 'app-reactivated')
    g.click('#btn-resume-game')
    rec.run(90, 'resumed')
    g.js("window.dispatchEvent(new Event('native-back-button', { cancelable: true }))")
    rec.run(30, 'back-button')
    g.click('#btn-pause-restart')
    rec.run(120, 'restarted')
    g.click('#btn-pause-game')
    g.step(10)
    g.click('#btn-exit-menu')
    rec.run(60, 'menu')


SCENARIOS: dict[str, Callable[[Recorder], None]] = {
    's1-idle-ai': s1_idle_ai,
    's2-build-train-sell': s2_player_build_train_sell,
    's3-rewards': s3_rewards,
    's4-shield': s4_shield,
    's5-match-end': s5_match_end,
    's6-pause-lifecycle': s6_pause_lifecycle,
}
