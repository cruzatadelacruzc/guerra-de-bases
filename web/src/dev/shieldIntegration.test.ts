import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildEnemyAiSnapshot } from '../game/ai/aiSnapshot.ts';
import { runAiMatch } from '../game/ai/aiMatchRunner.ts';
import type { AiRunState, AiStrategy } from '../game/ai/aiMatchRunner.ts';
import { executeEnemyTurn } from '../game/ai/executeEnemyTurn.ts';
import { bombReleaseHeight } from '../game/ballistics.ts';
import type { CommandContext } from '../game/commands/CommandContext.ts';
import { activateReward } from '../game/commands/rewardCommand.ts';
import { BattleSimulation } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS } from '../game/ecs/components.ts';
import type { Entity, Faction } from '../game/ecs/components.ts';
import { createBuildableStructure, createSoldier, SOLDIER_PRODUCTION } from '../game/ecs/initialBattle.ts';
import type { ShieldInterception } from '../game/ecs/shieldHooks.ts';
import type { ProjectileImpact } from '../game/ecs/systems.ts';
import { createMatchState } from '../game/match/MatchState.ts';
import { advanceStrikes } from '../game/match/rewardExecution.ts';
import type { StrikeEvent } from '../game/match/rewardExecution.ts';
import { createShieldPolicy } from '../game/match/shield.ts';
import type { ShieldPolicy } from '../game/match/shield.ts';
import type { ActiveStrike } from '../game/match/strikeState.ts';
import { getDifficultyProfile, getRewardDefinitionForDifficulty } from '../game/rewardSystem.ts';
import type { Difficulty, RewardId } from '../game/rewardSystem.ts';
import { ShieldFeedback } from '../rendering/ShieldFeedback.ts';
import { ShieldRippleView } from '../rendering/ShieldRippleView.ts';

/**
 * Integrated scenarios for the defensive shield against artillery and airstrikes: real reward commands
 * for both sides, the AI's real decision path, the real strike execution and the shield policy the game
 * itself runs, played frame by frame on the gameplay clock and then drawn through the feedback the game
 * uses. What is checked is health, cost, cooldown, events and ripples after complete plays; a geometry
 * function that passes is not what these prove.
 */

const FRAME_SECONDS = 1 / 60;
const FRAME_MS = FRAME_SECONDS * 1000;
const RADIUS = 12;
const CENTRE: Readonly<Record<Faction, { x: number; z: number }>> = { player: { x: 0, z: 60 }, enemy: { x: 0, z: -60 } };
const OTHER: Readonly<Record<Faction, Faction>> = { player: 'enemy', enemy: 'player' };

const contextOf = (state: AiRunState): CommandContext => ({ ...state, sessionPhase: 'PLAYING' });

/** The AI as the game runs it: its snapshot, its decision, its real commands. */
const GAME_AI: AiStrategy = {
  snapshot: (state) => buildEnemyAiSnapshot(contextOf(state)),
  execute: (state, turn) => executeEnemyTurn(contextOf(state), turn).map(({ command, result }) => {
    if (!result.accepted) return { command, accepted: false, reason: result.reason };
    return 'entity' in result ? { command, accepted: true, entity: result.entity } : { command, accepted: true };
  })
};

const healthOf = (state: AiRunState, entity: Entity): number => state.world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
const goldOf = (state: AiRunState, faction: Faction): number => state.world.getComponent(state.bases[faction], COMPONENTS.economy)?.gold ?? Number.NaN;

function fund(state: AiRunState, faction: Faction, points = 100, gold = 5000): void {
  state.match.combatPoints[faction] = points;
  const economy = state.world.getComponent(state.bases[faction], COMPONENTS.economy);
  if (economy) economy.gold = gold;
}

/** `faction`'s base: three structures inside its dome and, unless `alone`, one far outside it. */
function baseOf(state: AiRunState, faction: Faction, exposedToo = true): { covered: Entity[]; exposed: Entity | undefined } {
  const sign = faction === 'player' ? 1 : -1;
  const z = CENTRE[faction].z;
  const covered = [
    createBuildableStructure(state.world, faction, 'generator', { x: 0, y: 0, z: z - 6 * sign }),
    createBuildableStructure(state.world, faction, 'barracks', { x: 5, y: 0, z: z - 3 * sign }),
    createBuildableStructure(state.world, faction, 'turret', { x: -5, y: 0, z: z - 4 * sign })
  ];
  const exposed = exposedToo ? createBuildableStructure(state.world, faction, 'generator', { x: 30, y: 0, z: z - 45 * sign }) : undefined;
  return { covered, exposed };
}

function onDome(point: { x: number; y: number; z: number }, faction: Faction): boolean {
  return Math.abs(Math.hypot(point.x - CENTRE[faction].x, point.y, point.z - CENTRE[faction].z) - RADIUS) < 1e-6;
}

const outsideDome = (event: { x: number; z: number }, faction: Faction): boolean =>
  Math.hypot(event.x - CENTRE[faction].x, event.z - CENTRE[faction].z) > RADIUS;

interface Frames {
  readonly strikeEvents: StrikeEvent[];
  readonly stops: ShieldInterception[];
  readonly impacts: ProjectileImpact[];
}

type OfType<T extends StrikeEvent['type']> = Extract<StrikeEvent, { type: T }>;
const eventsOf = <T extends StrikeEvent['type']>(frames: Frames, type: T): OfType<T>[] =>
  frames.strikeEvents.filter((event): event is OfType<T> => event.type === type);

const stoppedCount = (frames: Frames): number =>
  eventsOf(frames, 'intercepted').length + eventsOf(frames, 'payload-disarmed').length;

/** The ripples the player would see, from the events of a play, drawn through the game's own feedback. */
function ripplesShown(frames: Frames): { faction: Faction; point: { x: number; y: number; z: number } }[] {
  const scene = new THREE.Scene();
  const ripples = new ShieldRippleView(scene);
  const feedback = new ShieldFeedback(ripples, (faction) => CENTRE[faction]);
  const meshes = scene.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  const shown: { faction: Faction; point: { x: number; y: number; z: number } }[] = [];
  const feed = (faction: Faction, draw: () => void) => {
    for (const mesh of meshes) mesh.visible = false;
    draw();
    for (const mesh of meshes) {
      if (mesh.visible) shown.push({ faction, point: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z } });
    }
  };
  for (const stop of frames.stops) feed(stop.faction, () => feedback.interceptions([stop]));
  for (const event of frames.strikeEvents) {
    if (event.type === 'intercepted' || event.type === 'payload-disarmed' || event.type === 'absorbed') {
      feed(event.faction, () => feedback.strikeEvents([event]));
    }
  }
  const explosions = feedback.impacts(frames.impacts);
  assert.ok(explosions.every((impact) => !impact.absorbed), 'a hit the shield took gets no explosion');
  ripples.dispose();
  return shown;
}

/** Plays the real AI game: the AI takes its own turns and the human acts through `onFrame` with real commands. */
function playAi(options: {
  difficulty: Difficulty;
  seconds: number;
  setup: (state: AiRunState) => void;
  onFrame?: (state: AiRunState, frame: number) => void;
}) {
  const frames: Frames = { strikeEvents: [], stops: [], impacts: [] };
  let captured: AiRunState | undefined;
  const result = runAiMatch(
    {
      difficulty: options.difficulty,
      seed: 7,
      durationSeconds: options.seconds,
      strikes: true,
      setup: (state) => {
        captured = state;
        options.setup(state);
      },
      ...(options.onFrame ? { onFrame: options.onFrame } : {}),
      onStrikeEvents: (events) => frames.strikeEvents.push(...events),
      onShieldEvents: (stops, impacts) => {
        frames.stops.push(...stops);
        frames.impacts.push(...impacts);
      }
    },
    GAME_AI
  );
  assert.ok(captured, 'the play started');
  return { ...result, frames, state: captured };
}

/** The reward the AI of each difficulty casts first, through its own decision path. */
const FIRST_STRIKE: Readonly<Record<'normal' | 'hard', RewardId>> = { normal: 'artillery_strike', hard: 'air_strike' };
const label = (id: RewardId) => (id === 'air_strike' ? 'airstrike' : 'artillery');

for (const difficulty of ['normal', 'hard'] as const) {
  const strike = FIRST_STRIKE[difficulty];
  const definition = getRewardDefinitionForDifficulty(strike, difficulty);
  const shieldDefinition = getRewardDefinitionForDifficulty('defensive_shield', difficulty);
  const humanStrike = (state: AiRunState) =>
    activateReward(contextOf(state), 'player', strike, strike === 'air_strike' ? { heading: { x: 1, z: 0 } } : undefined);

  /** Fourteen player riflemen at the AI's gates: a credible wave, so the AI answers with its own shield. */
  const threatenEnemyNexus = (state: AiRunState) => {
    const rifleman = SOLDIER_PRODUCTION.rifleman;
    for (let i = 0; i < 14; i++) {
      createSoldier(state.world, 'player', { x: (i - 6.5) * 1.6, y: 0, z: -60 + 24 }, rifleman.speed, rifleman.range, rifleman.health, 'rifleman');
    }
  };

  test(`${difficulty} AI ${label(strike)} against the human shield: cast first, then the shield rises: stopped on the dome, base untouched, paid once`, () => {
    let covered: Entity[] = [];
    const before = new Map<Entity, number>();
    let launchedAtMs = -1;
    const run = playAi({
      difficulty,
      seconds: 9,
      setup: (state) => {
        covered = baseOf(state, 'player').covered;
        for (const entity of covered) before.set(entity, healthOf(state, entity));
        fund(state, 'enemy');
        fund(state, 'player');
      },
      onFrame: (state) => {
        // The human sees the enemy strike leave and answers with the real command.
        if (launchedAtMs < 0 && state.match.strikes.active.length > 0) {
          launchedAtMs = state.nowMs - FRAME_MS;
          assert.equal(activateReward(contextOf(state), 'player', 'defensive_shield').accepted, true);
        }
      }
    });
    assert.ok(launchedAtMs > 0, 'the AI cast its strike through its normal decision path');
    assert.equal(run.rewards.combatPointsSpent, definition.pointsCost, 'it paid its CP once');
    assert.equal(run.metrics.rewardCommands, 1, 'and cast one reward in the whole play');
    assert.equal(run.state.match.rewards.enemy.cooldownUntilMs, launchedAtMs + 15000, 'the global cooldown was set once, from the cast');

    assert.ok(stoppedCount(run.frames) > 0, 'the shield stopped part of the strike');
    for (const impact of eventsOf(run.frames, 'impact')) {
      assert.ok(outsideDome(impact, 'player'), 'whatever exploded did so outside the dome');
    }
    for (const entity of covered) assert.equal(healthOf(run.state, entity), before.get(entity), 'the covered base took nothing');
    const shown = ripplesShown(run.frames);
    assert.ok(shown.length > 0, 'and the player was shown the shield stopping it');
    assert.ok(shown.every((ripple) => ripple.faction === 'player' && onDome(ripple.point, 'player')), 'on the dome surface of the shield that did it');
  });

  test(`${difficulty} AI ${label(strike)} against the human shield: cast after it rose, it aims only at what is uncovered`, () => {
    let covered: Entity[] = [];
    let exposed: Entity | undefined;
    const before = new Map<Entity, number>();
    const run = playAi({
      difficulty,
      seconds: 4.5,
      setup: (state) => {
        const base = baseOf(state, 'player');
        covered = base.covered;
        exposed = base.exposed;
        fund(state, 'enemy');
        fund(state, 'player');
        for (const entity of [...covered, ...(exposed ? [exposed] : [])]) before.set(entity, healthOf(state, entity));
        assert.equal(activateReward(contextOf(state), 'player', 'defensive_shield').accepted, true);
      }
    });
    assert.ok(exposed);
    assert.equal(run.metrics.rewardCommands, 1, 'an uncovered target remained, so the AI cast once');
    assert.equal(run.rewards.combatPointsSpent, definition.pointsCost);
    assert.ok(healthOf(run.state, exposed) < (before.get(exposed) ?? 0), 'the uncovered structure took the strike');
    for (const entity of covered) assert.equal(healthOf(run.state, entity), before.get(entity), 'the covered ones took nothing');
    assert.equal(stoppedCount(run.frames), 0, 'it aimed away from the dome, so nothing needed stopping');
  });

  test(`${difficulty} AI ${label(strike)} against the human shield: with every target covered it does not cast and charges nothing`, () => {
    const run = playAi({
      difficulty,
      seconds: 4.5,
      setup: (state) => {
        baseOf(state, 'player', false);
        fund(state, 'enemy');
        fund(state, 'player');
        assert.equal(activateReward(contextOf(state), 'player', 'defensive_shield').accepted, true);
      }
    });
    assert.equal(run.metrics.rewardCommands, 0, 'no reward command at all');
    assert.equal(run.rewards.combatPointsSpent, 0);
    assert.equal(run.state.match.combatPoints.enemy, 100, 'nothing was charged');
    assert.equal(run.state.match.rewards.enemy.cooldownUntilMs, 0, 'and no cooldown started');
    assert.equal(eventsOf(run.frames, 'impact').length, 0);
  });

  test(`human ${label(strike)} against the ${difficulty} AI shield: cast first, the AI raises its shield by itself and stops it`, () => {
    let covered: Entity[] = [];
    const before = new Map<Entity, number>();
    let castAtMs = -1;
    let pointsBefore = 0;
    let pointsAfter = 0;
    let goldBefore = 0;
    let goldAfter = 0;
    const play = () => playAi({
      difficulty,
      seconds: 9,
      setup: (state) => {
        covered = baseOf(state, 'enemy').covered;
        fund(state, 'enemy');
        fund(state, 'player');
        threatenEnemyNexus(state);
        for (const entity of covered) before.set(entity, healthOf(state, entity));
      },
      onFrame: (state) => {
        if (castAtMs >= 0 || !castEnabled) return;
        // The human casts on the very first frame, before the AI has taken a single turn.
        pointsBefore = state.match.combatPoints.player;
        goldBefore = goldOf(state, 'player');
        assert.equal(humanStrike(state).accepted, true);
        pointsAfter = state.match.combatPoints.player;
        goldAfter = goldOf(state, 'player');
        castAtMs = state.nowMs;
      }
    });
    let castEnabled = false;
    const baseline = play();
    castEnabled = true;
    const run = play();

    assert.ok(castAtMs >= 0);
    assert.equal(pointsBefore - pointsAfter, definition.pointsCost, 'the human paid the CP of the strike once');
    assert.equal(goldBefore - goldAfter, definition.goldCost, 'and its gold once');
    assert.equal(run.state.match.rewards.player.cooldownUntilMs, castAtMs + 15000, 'and its cooldown started once');
    assert.ok(run.state.match.rewards.enemy.shieldUntilMs - 5000 > castAtMs, 'the AI raised its shield after the strike was already in the air');
    assert.equal(run.rewards.combatPointsSpent, shieldDefinition.pointsCost, 'it paid for the shield through its own decision, and for nothing else');
    assert.ok(stoppedCount(run.frames) > 0, 'the dome stopped the strike');
    for (const impact of eventsOf(run.frames, 'impact')) assert.ok(outsideDome(impact, 'enemy'), 'nothing exploded inside the dome');
    for (const entity of covered) {
      assert.equal(healthOf(run.state, entity), healthOf(baseline.state, entity), 'the strike changed nothing for the AI base');
    }
    const shown = ripplesShown(run.frames);
    assert.ok(shown.some((ripple) => ripple.faction === 'enemy' && onDome(ripple.point, 'enemy')), 'the ripple was drawn on the AI dome');
  });

  test(`human ${label(strike)} against the ${difficulty} AI shield: cast after it rose it aims at the uncovered; with none left it is refused and charges nothing`, () => {
    let exposed: Entity | undefined;
    let exposedBefore = 0;
    let accepted: boolean | undefined;
    const withExposed = playAi({
      difficulty,
      seconds: 10,
      setup: (state) => {
        exposed = baseOf(state, 'enemy').exposed;
        exposedBefore = healthOf(state, exposed as Entity);
        fund(state, 'enemy');
        fund(state, 'player');
        threatenEnemyNexus(state);
      },
      onFrame: (state) => {
        if (accepted === undefined && state.match.rewards.enemy.shieldUntilMs > state.nowMs) {
          accepted = humanStrike(state).accepted;
        }
      }
    });
    assert.equal(accepted, true, 'an uncovered structure remains, so the strike is accepted once the shield is up');
    assert.ok(healthOf(withExposed.state, exposed as Entity) < exposedBefore, 'and it hit the uncovered structure');
    assert.equal(stoppedCount(withExposed.frames), 0, 'with no need to stop it');

    let refusal: ReturnType<typeof humanStrike> | undefined;
    let pointsBefore = 0;
    let goldBefore = 0;
    const allCovered = playAi({
      difficulty,
      seconds: 6,
      setup: (state) => {
        baseOf(state, 'enemy', false);
        fund(state, 'enemy');
        fund(state, 'player');
        threatenEnemyNexus(state);
      },
      onFrame: (state) => {
        if (refusal === undefined && state.match.rewards.enemy.shieldUntilMs > state.nowMs) {
          pointsBefore = state.match.combatPoints.player;
          goldBefore = goldOf(state, 'player');
          refusal = humanStrike(state);
        }
      }
    });
    assert.deepEqual(refusal, { accepted: false, reason: 'no-valid-target' }, 'the real command is refused');
    assert.equal(allCovered.state.match.combatPoints.player >= pointsBefore, true, 'no CP was taken');
    assert.ok(goldOf(allCovered.state, 'player') >= goldBefore, 'no gold was taken');
    assert.equal(allCovered.state.match.rewards.player.cooldownUntilMs, 0, 'and no cooldown started');
  });
}

// --- both factions, both strikes, plays driven only by real commands --------------------------------------------

class Arena {
  readonly match = createMatchState();
  readonly simulation: BattleSimulation;
  readonly state: AiRunState;
  readonly frames: Frames = { strikeEvents: [], stops: [], impacts: [] };
  #shield: ShieldPolicy | undefined;

  constructor(difficulty: Difficulty = 'normal') {
    this.simulation = new BattleSimulation({
      enemyBaseIncome: getDifficultyProfile(difficulty).enemyBaseIncome,
      createShield: (world, bases) => (this.#shield = createShieldPolicy(world, this.match, bases))
    });
    this.state = {
      world: this.simulation.world,
      bases: { player: this.simulation.playerBase, enemy: this.simulation.enemyBase },
      match: this.match,
      difficulty,
      nowMs: 0
    };
    fund(this.state, 'player');
    fund(this.state, 'enemy');
  }

  command(faction: Faction, id: RewardId, options?: Parameters<typeof activateReward>[3]) {
    return activateReward(contextOf(this.state), faction, id, options);
  }

  run(seconds: number): void {
    for (let frame = 0; frame < Math.round(seconds / FRAME_SECONDS); frame++) this.#step();
  }

  /** Plays frame by frame until `reached` holds (checked after each frame), failing if it never does. */
  runUntil(reached: () => boolean, maxSeconds: number, what: string): void {
    for (let frame = 0; frame < Math.round(maxSeconds / FRAME_SECONDS); frame++) {
      this.#step();
      if (reached()) return;
    }
    assert.fail(`never reached: ${what}`);
  }

  #step(): void {
    const events: StrikeEvent[] = [];
    this.state.nowMs += FRAME_MS;
    this.simulation.setClockMs(this.state.nowMs - FRAME_MS);
    this.simulation.advance(FRAME_SECONDS);
    this.#shield?.tick(this.state.nowMs);
    this.frames.stops.push(...this.simulation.drainShieldInterceptions());
    this.frames.impacts.push(...this.simulation.drainProjectileImpacts());
    advanceStrikes(this.state.world, this.match, this.state.bases, FRAME_SECONDS, this.state.nowMs, events);
    this.frames.strikeEvents.push(...events);
  }

  structure(faction: Faction, kind: 'generator' | 'barracks' | 'turret', x: number, z: number): Entity {
    return createBuildableStructure(this.state.world, faction, kind, { x, y: 0, z });
  }

  health(entity: Entity): number {
    return this.state.world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
  }
}

type AirStrike = Extract<ActiveStrike, { kind: 'air_strike' }>;

/** Casts `attacker`'s real air strike and checks it was accepted, paid once and put on the global cooldown once. */
function castAirStrike(arena: Arena, attacker: Faction, heading: { x: number; z: number }): AirStrike {
  const definition = getRewardDefinitionForDifficulty('air_strike', arena.state.difficulty);
  const points = arena.match.combatPoints[attacker];
  const gold = goldOf(arena.state, attacker);
  const castAtMs = arena.state.nowMs;
  assert.equal(arena.command(attacker, 'air_strike', { heading }).accepted, true, 'the strike was accepted');
  assert.equal(points - arena.match.combatPoints[attacker], definition.pointsCost, 'the CP of the strike were paid once');
  assert.equal(gold - goldOf(arena.state, attacker), definition.goldCost, 'and its gold once');
  assert.equal(arena.match.rewards[attacker].cooldownUntilMs, castAtMs + 15000, 'and the global cooldown started once, from the cast');
  const strike = arena.match.strikes.active[0];
  assert.ok(strike?.kind === 'air_strike', 'the aircraft is in the air');
  return strike;
}

/** Raises `defender`'s shield with the real command and checks it was paid once, on cooldown once, for its whole duration. */
function raiseShield(arena: Arena, defender: Faction): void {
  const definition = getRewardDefinitionForDifficulty('defensive_shield', arena.state.difficulty);
  const points = arena.match.combatPoints[defender];
  const gold = goldOf(arena.state, defender);
  const castAtMs = arena.state.nowMs;
  assert.equal(arena.command(defender, 'defensive_shield').accepted, true, 'the shield was accepted');
  assert.equal(points - arena.match.combatPoints[defender], definition.pointsCost, 'the CP of the shield were paid once');
  assert.equal(gold - goldOf(arena.state, defender), definition.goldCost, 'and its gold once');
  assert.equal(arena.match.rewards[defender].cooldownUntilMs, castAtMs + 15000, 'and its cooldown started once');
  assert.equal(arena.match.rewards[defender].shieldUntilMs, castAtMs + definition.durationSeconds * 1000, 'for its whole duration');
}

/** Whether bomb `index` left the aircraft inside the volume of `defender`'s dome, not merely above its footprint. */
function releasedInsideDome(strike: AirStrike, defender: Faction, index: number): boolean {
  const bomb = strike.bombs[index];
  if (!bomb.released) return false;
  const height = bombReleaseHeight(bomb.releaseProgress);
  return Math.hypot(bomb.releaseX - CENTRE[defender].x, height, bomb.releaseZ - CENTRE[defender].z) < RADIUS;
}

const withinDome = (point: { x: number; y: number; z: number }, faction: Faction): boolean =>
  Math.hypot(point.x - CENTRE[faction].x, point.y, point.z - CENTRE[faction].z) <= RADIUS + 1e-6;

for (const attacker of ['player', 'enemy'] as const) {
  const defender = OTHER[attacker];
  const sign = defender === 'player' ? 1 : -1;
  const zc = CENTRE[defender].z;
  const heading = attacker === 'enemy' ? { x: -1, z: 0 } : { x: 1, z: 0 };
  const who = `${attacker} strike against ${defender} shield`;

  test(`${who}: one blast spares everything the dome covers and hurts every uncovered structure it reaches`, () => {
    const arena = new Arena();
    const coveredA = arena.structure(defender, 'generator', 0, zc - 10.5 * sign);
    const coveredB = arena.structure(defender, 'barracks', 6, zc - 11 * sign);
    const exposedA = arena.structure(defender, 'generator', 0, zc - 22 * sign);
    const exposedB = arena.structure(defender, 'turret', 6, zc - 24 * sign);
    const full = [coveredA, coveredB, exposedA, exposedB].map((entity) => arena.health(entity));
    assert.equal(arena.command(defender, 'defensive_shield').accepted, true);
    assert.equal(arena.command(attacker, 'artillery_strike').accepted, true, 'the strike aims between the two uncovered structures');
    arena.run(6);
    assert.equal(arena.health(coveredA), full[0]);
    assert.equal(arena.health(coveredB), full[1]);
    assert.ok(arena.health(exposedA) < full[2] && arena.health(exposedB) < full[3], 'both uncovered structures took the blast');
    assert.ok(eventsOf(arena.frames, 'impact').length > 0);
    const absorbed = eventsOf(arena.frames, 'absorbed');
    assert.ok(absorbed.length > 0, 'the dome took part of the blast');
    assert.ok(absorbed.every((event) => event.faction === defender && onDome(event.point, defender)));
    assert.ok(ripplesShown(arena.frames).length >= absorbed.length, 'and it was shown');
  });

  test(`${who}: every shell is either stopped on the dome or lands, once, whatever the arc`, () => {
    // Targets are placed at a range of distances behind and beside the dome; each strike is a real command.
    for (const [x, depth] of [[0, 24], [18, 38], [-14, 30], [0, 76], [10, 71]] as const) {
      const arena = new Arena();
      arena.structure(defender, 'generator', x, sign * depth);
      assert.equal(arena.command(defender, 'defensive_shield').accepted, true);
      assert.equal(arena.command(attacker, 'artillery_strike').accepted, true);
      arena.run(6.5);
      const stopped = eventsOf(arena.frames, 'intercepted');
      const landed = eventsOf(arena.frames, 'impact');
      assert.equal(stopped.length + landed.length, 3, `at (${x}, ${depth}) each of the three shells ended exactly once`);
      for (const stop of stopped) assert.ok(onDome(stop.point, defender), 'a stopped shell is stopped on the dome');
      for (const impact of landed) assert.ok(outsideDome(impact, defender), 'a shell that landed did so outside the dome');
    }
  });

  test(`${who}: a shield that expires before the shell arrives does not stop it, and one that rises around it does`, () => {
    const expiring = new Arena();
    const target = expiring.structure(defender, "generator", 0, zc - 14 * sign);
    const full = expiring.health(target);
    assert.equal(expiring.command(defender, "defensive_shield").accepted, true);
    expiring.run(4.5);
    assert.equal(
      expiring.command(attacker, "artillery_strike").accepted,
      true,
      "cast with the shield about to fall",
    );
    expiring.run(6);
    assert.equal(
      eventsOf(expiring.frames, "intercepted").length,
      0,
      "the shield was gone when the shells came",
    );
    assert.ok(
      expiring.health(target) < full,
      "the strike landed and did its damage",
    );

    // The target is just outside the dome under the structure-footprint rule.
    // Shell #1 lands inside the dome for both factions.
    // The other shells land outside, but their trajectories are checked
    // independently because an outside landing point may still cross the dome.
    const rising = new Arena();
    const hit = rising.structure(defender, "generator", 0, zc - 13.5);
    const hitFull = rising.health(hit);
    assert.equal(
      rising.command(attacker, "artillery_strike").accepted,
      true,
      "cast with no shield up",
    );
    const salvo = rising.state.match.strikes.active[0];
    assert.equal(salvo.kind, "artillery_strike");
    if (salvo.kind !== "artillery_strike") return;
    const insideShells = salvo.shells.filter(
      (shell) =>
        Math.hypot(shell.x - CENTRE[defender].x, shell.z - zc) < RADIUS,
    );
    assert.equal(
      insideShells.length,
      1,
      "one shell of the salvo is aimed into the dome",
    );
    rising.run(1.8);
    assert.equal(
      rising.command(defender, "defensive_shield").accepted,
      true,
      "the shield rises with that shell in the air",
    );
    rising.run(5);

    const stopped = eventsOf(rising.frames, "intercepted");

    // Shell 1 lands inside the dome for both factions.
    // Shell 0 also crosses the dome when attacking the enemy shield,
    // even though its final impact point is outside.
    // This is expected: external attacks crossing the dome are intercepted.
    const expectedStopped = defender === "enemy" ? [0, 1] : [1];

    assert.deepEqual(
      stopped.map((stop) => stop.index),
      expectedStopped,
      "all shells whose trajectories cross the dome must be intercepted",
    );

    assert.ok(
      stopped.every((stop) => onDome(stop.point, defender)),
      "every interception must occur on the dome surface",
    );

    assert.equal(
      salvo.shells.filter((shell) => shell.intercepted).length,
      expectedStopped.length,
    );

    assert.equal(
      eventsOf(rising.frames, "impact").length,
      3 - expectedStopped.length,
      "only shells that were not intercepted should land",
    );

    const expectedDamage = (3 - expectedStopped.length) * salvo.damagePerImpact;

    assert.equal(
      hitFull - rising.health(hit),
      expectedDamage,
      "only non-intercepted shells should damage the uncovered structure",
    );
  });

  test(`${who}: bombs dropped before the aircraft reaches the dome fall; an aircraft that crosses it with bombs aboard has them disarmed`, () => {
    // Heading decides which bombs are still aboard when the aircraft is over the dome.
    const arena = new Arena();
    arena.structure(defender, 'generator', 16 * heading.x, zc - 6 * sign);
    const covered = arena.structure(defender, 'generator', 0, zc - 5 * sign);
    const coveredFull = arena.health(covered);
    assert.equal(arena.command(defender, 'defensive_shield').accepted, true);
    assert.equal(arena.command(attacker, 'air_strike', { heading }).accepted, true);
    arena.run(8);
    const disarmed = eventsOf(arena.frames, 'payload-disarmed');
    assert.equal(disarmed.length, 1, 'the payload was disarmed once, when the aircraft crossed the dome');
    assert.ok(disarmed[0].bombs.length > 0);
    assert.ok(onDome(disarmed[0].point, defender), 'with the ripple where the aircraft crossed the surface');
    assert.ok(disarmed[0].point.y > 5, 'in the air');
    assert.equal(arena.health(covered), coveredFull);
    assert.equal(arena.state.match.strikes.active.length, 0, 'the aircraft flew its whole run');
    assert.equal(eventsOf(arena.frames, 'strike-finished').length, 1);

    // The other way round, the bombs are over the target before the aircraft reaches the dome: all of them fall.
    const before = new Arena();
    const target = before.structure(defender, 'generator', -16 * heading.x, zc - 6 * sign);
    const targetFull = before.health(target);
    assert.equal(before.command(defender, 'defensive_shield').accepted, true);
    assert.equal(before.command(attacker, 'air_strike', { heading }).accepted, true);
    before.run(8);
    assert.equal(eventsOf(before.frames, 'payload-disarmed').length, 0, 'nothing aboard when it crossed');
    assert.ok(eventsOf(before.frames, 'impact').length > 0, 'the bombs landed');
    assert.ok(before.health(target) < targetFull, 'on the uncovered structure');
  });

  test(`${who}: bombs that left the aircraft inside the dome volume before the shield rose are stopped where they are, and what was still aboard is disarmed`, () => {
    // The aircraft flies over the centre of the Nexus, once towards it and once away from it.
    for (const track of [{ x: 0, z: sign }, { x: 0, z: -sign }]) {
      const unshielded = new Arena();
      const control = unshielded.structure(defender, 'generator', 0, zc - 5 * sign);
      const controlFull = unshielded.health(control);
      castAirStrike(unshielded, attacker, track);
      unshielded.run(8);
      assert.ok(unshielded.health(control) < controlFull, 'with no shield the same strike hurts the base');

      const arena = new Arena();
      const covered = [arena.structure(defender, 'generator', 0, zc - 5 * sign), arena.structure(defender, 'barracks', 6, zc - 8 * sign)];
      const full = covered.map((entity) => arena.health(entity));
      const strike = castAirStrike(arena, attacker, track);
      const insideCount = () => strike.bombs.filter((_, index) => releasedInsideDome(strike, defender, index)).length;
      arena.runUntil(() => insideCount() >= 2, 6, 'two bombs released inside the dome volume');
      assert.ok(strike.bombs.every((bomb) => !bomb.landed), 'nothing has landed yet');
      assert.deepEqual(covered.map((entity) => arena.health(entity)), full, 'and the base is untouched so far');
      const inFlight = strike.bombs.flatMap((bomb, index) => (bomb.released && !bomb.landed ? [index] : []));

      raiseShield(arena, defender);
      arena.run(7);

      assert.equal(eventsOf(arena.frames, 'impact').length, 0, 'not one bomb exploded');
      assert.deepEqual(covered.map((entity) => arena.health(entity)), full, 'the base took nothing');
      for (const index of inFlight) {
        assert.notEqual(strike.bombs[index].intercepted, undefined, `bomb ${index}, already falling inside the dome, was stopped`);
      }
      strike.bombs.forEach((bomb, index) => {
        assert.equal(bomb.intercepted !== undefined || bomb.disarmed === true, true, `bomb ${index} ended stopped or disarmed`);
      });
      const stopped = eventsOf(arena.frames, 'intercepted').filter((event) => event.kind === 'bomb');
      const disarmed = eventsOf(arena.frames, 'payload-disarmed');
      assert.equal(
        stopped.length + disarmed.reduce((count, event) => count + event.bombs.length, 0),
        strike.bombs.length,
        'every bomb ended exactly once'
      );
      for (const stop of stopped) {
        assert.ok(onDome(stop.point, defender), 'the ripple is on the dome surface');
        assert.ok(withinDome(stop.projectilePoint, defender), 'and the bomb was removed inside it, not beyond it');
      }
      for (const event of disarmed) assert.ok(onDome(event.point, defender), 'a disarmed payload marks the dome surface too');
      assert.equal(eventsOf(arena.frames, 'strike-finished').length, 1, 'the strike ended once');
      assert.equal(arena.match.strikes.active.length, 0);
      assert.equal(arena.match.rewards[attacker].cooldownUntilMs, 15000, 'the attacker was charged nothing more');

      const shown = ripplesShown(arena.frames);
      assert.equal(shown.length, stoppedCount(arena.frames), 'every stop was shown');
      assert.ok(shown.every((ripple) => ripple.faction === defender && onDome(ripple.point, defender)), 'on the dome that did it');
    }
  });

  test(`${who}: with the shield up first, an aircraft over the dome ends every bomb once: fallen outside, stopped in its fall, or disarmed aboard`, () => {
    let crossedWithBombs = 0;
    let stoppedInTheFall = 0;
    let fallenOutside = 0;
    for (const track of [{ x: 0, z: sign }, { x: 0, z: -sign }]) {
      // Uncovered structures just outside the footprint rule, the aircraft flying over the middle of the dome.
      for (const [x, depth] of [[0, 13.5], [3, 13.5], [-3, 14], [0, 15]] as const) {
        const arena = new Arena();
        const covered = arena.structure(defender, 'generator', 0, zc - 5 * sign);
        const target = arena.structure(defender, 'generator', x, zc - depth * sign);
        const coveredFull = arena.health(covered);
        const targetFull = arena.health(target);
        raiseShield(arena, defender);
        const strike = castAirStrike(arena, attacker, track);
        assert.deepEqual([strike.aimX, strike.aimZ], [x, zc - depth * sign], 'it aimed at the only uncovered structure');
        arena.run(8);

        const fallen = eventsOf(arena.frames, 'impact');
        const stopped = eventsOf(arena.frames, 'intercepted').filter((event) => event.kind === 'bomb');
        const disarmed = eventsOf(arena.frames, 'payload-disarmed');
        const aboard = disarmed.reduce((count, event) => count + event.bombs.length, 0);
        const where = `track (${track.x}, ${track.z}), target (${x}, ${depth})`;
        assert.equal(fallen.length + stopped.length + aboard, strike.bombs.length, `${where}: every bomb ended exactly once`);
        for (const impact of fallen) assert.ok(outsideDome(impact, defender), `${where}: a bomb that fell did so outside the dome`);
        for (const stop of stopped) {
          assert.ok(onDome(stop.point, defender), `${where}: a bomb stopped in its fall left its ripple on the dome`);
          assert.ok(withinDome(stop.projectilePoint, defender), `${where}: and was removed at the dome`);
        }
        for (const event of disarmed) assert.ok(onDome(event.point, defender), `${where}: a disarmed payload marks the dome`);
        assert.equal(arena.health(covered), coveredFull, `${where}: the covered structure took nothing`);
        assert.equal(arena.health(target) < targetFull, fallen.length > 0, `${where}: the uncovered one is hurt exactly when a bomb fell`);
        assert.equal(eventsOf(arena.frames, 'strike-finished').length, 1);

        const absorbed = eventsOf(arena.frames, 'absorbed');
        assert.ok(absorbed.every((event) => event.faction === defender && onDome(event.point, defender)));
        const shown = ripplesShown(arena.frames);
        assert.equal(shown.length, stoppedCount(arena.frames) + absorbed.length, `${where}: every stop and every absorbed blast was shown`);
        assert.ok(shown.every((ripple) => ripple.faction === defender && onDome(ripple.point, defender)));

        if (disarmed.length > 0) crossedWithBombs++;
        stoppedInTheFall += stopped.length;
        fallenOutside += fallen.length;
      }
    }
    assert.ok(crossedWithBombs > 0, 'the sweep includes aircraft that crossed the dome with bombs aboard');
    assert.ok(stoppedInTheFall > 0, 'bombs stopped in their fall');
    assert.ok(fallenOutside > 0, 'and bombs that fell on the uncovered structure');
  });
}
