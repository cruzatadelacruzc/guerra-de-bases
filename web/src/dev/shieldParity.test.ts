import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEnemyAiSnapshot } from '../game/ai/aiSnapshot.ts';
import { runAiMatch } from '../game/ai/aiMatchRunner.ts';
import type { AiRunState, AiStrategy } from '../game/ai/aiMatchRunner.ts';
import { executeEnemyTurn } from '../game/ai/executeEnemyTurn.ts';
import type { CommandContext } from '../game/commands/CommandContext.ts';
import { BattleSimulation } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS } from '../game/ecs/components.ts';
import type { Faction } from '../game/ecs/components.ts';
import { createBuildableStructure, createSoldier, SOLDIER_PRODUCTION } from '../game/ecs/initialBattle.ts';
import type { ShieldInterception } from '../game/ecs/shieldHooks.ts';
import type { ProjectileImpact } from '../game/ecs/systems.ts';
import { DeathResolver } from '../game/match/DeathResolver.ts';
import { createMatchState } from '../game/match/MatchState.ts';
import type { MatchState } from '../game/match/MatchState.ts';
import { MatchHarness } from '../game/match/matchHarness.ts';
import { createShieldPolicy, registerInfiltrators } from '../game/match/shield.ts';
import type { ShieldPolicy } from '../game/match/shield.ts';
import type { World } from '../game/ecs/World.ts';

/**
 * The shield rules are one policy shared by every way the simulation is driven: the game's frame loop
 * (GameApplication), the AI match runner and the test harness. The same scene is played through each of
 * them and must end identically: health, positions, what the shield stopped, in what order, and who is
 * still an infiltrator. GameApplication itself needs a DOM and WebGL, so its loop is written out here
 * step for step as it runs it (clock set at the frame's start, `advance`, `tick`, drains, deaths).
 */

const OTHER: Readonly<Record<Faction, Faction>> = { player: 'enemy', enemy: 'player' };
const NEXUS_Z: Readonly<Record<Faction, number>> = { player: 60, enemy: -60 };
/** Short of the five seconds, so the shield is up through the whole play and every driver ends on the same step. */
const PLAY_SECONDS = 4.45;

type Bases = Readonly<Record<Faction, number>>;

const round = (value: number): number => Math.round(value * 1e9) / 1e9;
const pointOf = (point: { x: number; y: number; z: number }): readonly number[] => [round(point.x), round(point.y), round(point.z)];

/**
 * One scene for `defender`'s shield: a turret, a generator and a rifleman inside the dome; hostile
 * riflemen shooting from outside, charging it, and one already inside when it rises.
 */
function populate(world: World, bases: Bases, match: MatchState, defender: Faction): void {
  const side = defender === 'player' ? 1 : -1;
  const cz = NEXUS_Z[defender];
  const attacker = OTHER[defender];
  const rifle = SOLDIER_PRODUCTION.rifleman;
  const soldier = (faction: Faction, x: number, z: number, range: number) =>
    createSoldier(world, faction, { x, y: 0, z }, rifle.speed, range, rifle.health, 'rifleman');
  createBuildableStructure(world, defender, 'generator', { x: 0, y: 0, z: cz - side * 10 });
  createBuildableStructure(world, defender, 'turret', { x: -4, y: 0, z: cz - side * 9 });
  soldier(defender, 6, cz - side * 3, rifle.range);
  soldier(attacker, 0, cz - side * 40, rifle.range);
  soldier(attacker, 5, cz - side * 44, rifle.range);
  soldier(attacker, -30, cz - side * 34, 0);
  soldier(attacker, 20, cz - side * 30, 0);
  soldier(attacker, 3, cz - side * 4, rifle.range);
  match.rewards[defender].shieldUntilMs = 5000;
  registerInfiltrators(world, match, bases, defender);
}

interface Outcome {
  readonly entities: ReadonlyArray<readonly [number, string, string, number, number, number]>;
  readonly interceptions: ReadonlyArray<readonly unknown[]>;
  readonly impacts: ReadonlyArray<readonly unknown[]>;
  readonly infiltrators: readonly number[];
  readonly combatPoints: Readonly<Record<Faction, number>>;
  readonly kills: number;
}

class Recorder {
  readonly interceptions: Array<readonly unknown[]> = [];
  readonly impacts: Array<readonly unknown[]> = [];

  frame(stops: readonly ShieldInterception[], impacts: readonly ProjectileImpact[]): void {
    for (const stop of stops) this.interceptions.push([stop.kind, stop.faction, pointOf(stop.point), pointOf(stop.projectilePoint)]);
    for (const impact of impacts) this.impacts.push([impact.target, impact.absorbed ? pointOf(impact.absorbed.point) : null, impact.isHeavy]);
  }

  outcome(world: World, match: MatchState, defender: Faction, recorded: Recorder = this): Outcome {
    const entities = world.query(COMPONENTS.health, COMPONENTS.transform, COMPONENTS.faction).map((entity) => {
      const at = world.getComponent(entity, COMPONENTS.transform);
      const health = world.getComponent(entity, COMPONENTS.health);
      const faction = world.getComponent(entity, COMPONENTS.faction);
      if (!at || !health || faction === undefined) throw new Error('incomplete entity');
      const kind = world.getComponent(entity, COMPONENTS.building)?.kind ?? 'soldier';
      return [entity, faction, kind, round(at.x), round(at.z), round(health.current)] as const;
    });
    return {
      entities,
      interceptions: recorded.interceptions,
      impacts: recorded.impacts,
      infiltrators: [...match.shieldInfiltrators[defender]].sort((a, b) => a - b),
      combatPoints: { ...match.combatPoints },
      kills: match.playerUnitsDestroyed + match.playerUnitsLost
    };
  }
}

function playHarness(defender: Faction): Outcome {
  const harness = new MatchHarness();
  const recorder = new Recorder();
  populate(harness.simulation.world, harness.bases, harness.match, defender);
  while (harness.nowMs < PLAY_SECONDS * 1000 - 1e-6) {
    harness.advance(1 / 60);
    recorder.frame(harness.simulation.drainShieldInterceptions(), harness.simulation.drainProjectileImpacts());
    harness.processFrame();
  }
  return recorder.outcome(harness.simulation.world, harness.match, defender);
}

/** The AI runner, with an AI that issues nothing: only the simulation and the shield are on trial. */
function playAiRunner(defender: Faction): Outcome {
  const recorder = new Recorder();
  let run: AiRunState | undefined;
  const idle: AiStrategy = {
    snapshot: (state) => buildEnemyAiSnapshot({ ...state, sessionPhase: 'PLAYING' } satisfies CommandContext),
    execute: () => []
  };
  runAiMatch(
    {
      difficulty: 'normal',
      seed: 1,
      durationSeconds: PLAY_SECONDS,
      setup: (state) => {
        run = state;
        populate(state.world, state.bases, state.match, defender);
      },
      onShieldEvents: (stops, impacts) => recorder.frame(stops, impacts)
    },
    idle
  );
  if (!run) throw new Error('the runner never called setup');
  return recorder.outcome(run.world, run.match, defender);
}

/** GameApplication's frame loop, with the pieces that have no DOM: the same order and the same clock arithmetic. */
function playGameLoop(defender: Faction, frameSeconds: number): Outcome {
  const match = createMatchState();
  const recorder = new Recorder();
  let shieldPolicy: ShieldPolicy | undefined;
  const simulation = new BattleSimulation({
    createShield: (world, bases) => (shieldPolicy = createShieldPolicy(world, match, bases))
  });
  const bases = { player: simulation.playerBase, enemy: simulation.enemyBase };
  const resolver = new DeathResolver();
  populate(simulation.world, bases, match, defender);
  let gameplayClockMs = 0;
  const frames = Math.floor(PLAY_SECONDS / frameSeconds + 1e-9);
  for (let frame = 0; frame < frames; frame++) {
    gameplayClockMs += frameSeconds * 1000;
    simulation.setClockMs(Math.max(0, gameplayClockMs - frameSeconds * 1000));
    simulation.advance(frameSeconds);
    shieldPolicy?.tick(gameplayClockMs);
    recorder.frame(simulation.drainShieldInterceptions(), simulation.drainProjectileImpacts());
    resolver.resolve(simulation.world, match, 'normal', bases);
  }
  return recorder.outcome(simulation.world, match, defender);
}

for (const defender of ['player', 'enemy'] as const) {
  test(`${defender} shield: the game's frame loop, the AI runner and the test harness play the same scene to the same end`, () => {
    const harness = playHarness(defender);
    const runner = playAiRunner(defender);
    const game = playGameLoop(defender, 1 / 60);

    // The scene really exercises the shield, so equal is not equal-and-empty.
    assert.ok(harness.interceptions.length >= 3, `the dome stopped shots (${harness.interceptions.length})`);
    assert.ok(harness.interceptions.every((stop) => stop[1] === defender), 'and only the defender\'s shield did');
    const covered = harness.entities.filter(([, faction, kind]) => faction === defender && kind === 'soldier');
    assert.equal(covered.length, 1);
    assert.ok(covered[0][5] < 100, 'the infiltrator inside hurt what the dome covers');
    assert.ok(harness.kills >= 1 && harness.infiltrators.length === 0, 'and was brought down from inside');
    const charging = harness.entities.filter(([, faction, kind, , z]) => faction === OTHER[defender] && kind === 'soldier'
      && Math.abs(z - NEXUS_Z[defender]) > 9);
    assert.ok(charging.length >= 2, 'hostile soldiers are still outside the dome');

    assert.deepEqual(runner, harness, 'the AI runner agrees with the harness');
    assert.deepEqual(game, harness, 'the game loop agrees with the harness');
  });

  test(`${defender} shield: the outcome does not depend on the frame rate the game runs at`, () => {
    const at60 = playGameLoop(defender, 1 / 60);
    const at30 = playGameLoop(defender, 1 / 30);
    assert.deepEqual(at30.entities, at60.entities);
    assert.deepEqual(at30.interceptions, at60.interceptions, 'the same stops, in the same order');
    assert.deepEqual(at30.impacts, at60.impacts);
    assert.deepEqual(at30.infiltrators, at60.infiltrators);
  });
}

/** The AI as the game runs it: its snapshot, its decision, its real commands. */
const GAME_AI: AiStrategy = {
  snapshot: (state) => buildEnemyAiSnapshot({ ...state, sessionPhase: 'PLAYING' }),
  execute: (state, turn) => executeEnemyTurn({ ...state, sessionPhase: 'PLAYING' }, turn).map(({ command, result }) => {
    if (!result.accepted) return { command, accepted: false, reason: result.reason };
    return 'entity' in result ? { command, accepted: true, entity: result.entity } : { command, accepted: true };
  })
};

/** A shield match with the real AI: a credible wave at its gates makes it raise the shield by itself. */
function playShieldMatch(seed: number) {
  const recorder = new Recorder();
  let run: AiRunState | undefined;
  const result = runAiMatch(
    {
      difficulty: 'normal',
      seed,
      durationSeconds: 20,
      strikes: true,
      setup: (state) => {
        run = state;
        state.match.combatPoints.enemy = 100;
        const economy = state.world.getComponent(state.bases.enemy, COMPONENTS.economy);
        if (economy) economy.gold = 5000;
        const rifle = SOLDIER_PRODUCTION.rifleman;
        for (let i = 0; i < 14; i++) {
          createSoldier(state.world, 'player', { x: (i - 6.5) * 1.6, y: 0, z: -60 + 24 }, rifle.speed, rifle.range, rifle.health, 'rifleman');
        }
      },
      onShieldEvents: (stops, impacts) => recorder.frame(stops, impacts)
    },
    GAME_AI
  );
  if (!run) throw new Error('the runner never called setup');
  return { result, outcome: recorder.outcome(run.world, run.match, 'enemy'), shieldUntilMs: run.match.rewards.enemy.shieldUntilMs };
}

test('a match with the AI raising its shield is repeatable: the same seed plays out identically, a different one does not', () => {
  const first = playShieldMatch(7);
  const again = playShieldMatch(7);
  const other = playShieldMatch(8);
  assert.ok(first.shieldUntilMs > 0, 'the AI did raise its shield, so the shield is part of what is compared');
  assert.ok(first.outcome.interceptions.length > 0, 'and it stopped shots');
  assert.deepEqual(again.result, first.result, 'same commands, same metrics, same rewards');
  assert.deepEqual(again.outcome, first.outcome, 'same world, same stops, in the same order');
  assert.equal(again.shieldUntilMs, first.shieldUntilMs);
  assert.notDeepEqual(other.result.log, first.result.log, 'another seed is another game, so equal above is not equal-because-empty');
});
