import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPONENTS } from '../ecs/components.ts';
import type { Faction } from '../ecs/components.ts';
import { createBuildableStructure, createSoldier, createStructure, SOLDIER_PRODUCTION } from '../ecs/initialBattle.ts';
import { STRUCTURE_DEFINITIONS, STRUCTURE_HALF_EXTENT } from '../definitions/structures.ts';
import type { BuildableStructureKind } from '../definitions/structures.ts';
import { getRewardDefinitionForDifficulty } from '../rewardSystem.ts';
import type { Difficulty } from '../rewardSystem.ts';
import { activateReward, rewardTargetCandidates } from './rewardCommand.ts';
import { buildStructure, sellStructure } from './structureCommands.ts';
import { validatePlacement } from './placement.ts';
import { activeShieldZones, isProtectedFromStrike, shieldStateKey } from '../match/shield.ts';
import { createCommandTestContext, goldOf, setGold, snapshotCommandState } from './commandTestState.ts';
import type { CommandContext } from './CommandContext.ts';

const OTHER: Readonly<Record<Faction, Faction>> = { player: 'enemy', enemy: 'player' };
const NEXUS_Z: Readonly<Record<Faction, number>> = { player: 60, enemy: -60 };

function rich(ctx: CommandContext, faction: Faction): void {
  ctx.match.combatPoints[faction] = 100;
  setGold(ctx, faction, 5000);
}

function raiseShield(ctx: CommandContext, faction: Faction): void {
  const result = activateReward(ctx, faction, 'defensive_shield');
  assert.equal(result.accepted, true);
}

for (const attacker of ['player', 'enemy'] as const) {
  const defender = OTHER[attacker];
  const side = defender === 'player' ? 1 : -1;
  const z = NEXUS_Z[defender];

  test(`${attacker}: a strike reward is rejected, and charges nothing, when every candidate is covered by ${defender}'s shield`, () => {
    const ctx = createCommandTestContext({ nowMs: 1000 });
    rich(ctx, attacker);
    rich(ctx, defender);
    createStructure(ctx.world, defender, { x: 0, y: 0, z: z - 6 * side }, 380, 'turret');
    createStructure(ctx.world, defender, { x: 4, y: 0, z: z - 3 * side }, 380, 'generator');
    raiseShield(ctx, defender);
    const before = snapshotCommandState(ctx);
    for (const id of ['artillery_strike', 'air_strike'] as const) {
      assert.deepEqual(activateReward(ctx, attacker, id, { heading: { x: 1, z: 0 } }), { accepted: false, reason: 'no-valid-target' }, id);
    }
    assert.deepEqual(snapshotCommandState(ctx), before, 'no CP, no gold, no cooldown, no strike');
  });

  test(`${attacker}: a strike reward still attacks the targets the shield does not cover, and is charged exactly once`, () => {
    const difficulty: Difficulty = 'hard';
    const ctx = createCommandTestContext({ nowMs: 1000, difficulty });
    rich(ctx, attacker);
    rich(ctx, defender);
    const covered = createStructure(ctx.world, defender, { x: 0, y: 0, z: z - 6 * side }, 380, 'turret');
    createStructure(ctx.world, defender, { x: 25, y: 0, z: z - 40 * side }, 380, 'turret');
    raiseShield(ctx, defender);

    const candidates = rewardTargetCandidates(ctx.world, attacker, { match: ctx.match, bases: ctx.bases, nowMs: ctx.nowMs });
    assert.equal(candidates.length, 1, 'only the uncovered structure is a candidate');
    assert.deepEqual([candidates[0].x, candidates[0].z], [25, z - 40 * side]);
    assert.equal(
      rewardTargetCandidates(ctx.world, attacker).length,
      2,
      'without the shield rule the same targeting still sees both: nothing global changed'
    );

    const definition = getRewardDefinitionForDifficulty('artillery_strike', difficulty);
    const pointsBefore = ctx.match.combatPoints[attacker];
    const goldBefore = goldOf(ctx, attacker);
    const result = activateReward(ctx, attacker, 'artillery_strike');
    assert.equal(result.accepted, true);
    assert.equal(ctx.match.combatPoints[attacker], pointsBefore - definition.pointsCost, 'CP charged once');
    assert.equal(goldOf(ctx, attacker), goldBefore - definition.goldCost, 'gold charged once');
    assert.equal(ctx.match.strikes.active.length, 1, 'one strike');
    assert.equal(isProtectedFromStrike(ctx.world, ctx.match, ctx.bases, covered, ctx.nowMs), true);
    const again = activateReward(ctx, attacker, 'artillery_strike');
    assert.deepEqual(again, { accepted: false, reason: 'cooldown' }, 'and the global cooldown now holds');
    assert.equal(ctx.match.strikes.active.length, 1);
  });

  test(`${attacker}: the shield costs and cools down exactly once, and registers the enemies already inside`, () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const ctx = createCommandTestContext({ nowMs: 2000, difficulty });
      rich(ctx, attacker);
      const intruder = createSoldier(
        ctx.world,
        OTHER[attacker],
        { x: 0, y: 0, z: NEXUS_Z[attacker] - 4 * (attacker === 'player' ? 1 : -1) },
        SOLDIER_PRODUCTION.rifleman.speed,
        SOLDIER_PRODUCTION.rifleman.range,
        SOLDIER_PRODUCTION.rifleman.health,
        'rifleman'
      );
      const outsider = createSoldier(ctx.world, OTHER[attacker], { x: 0, y: 0, z: 0 }, 8, 14, 100, 'rifleman');
      const definition = getRewardDefinitionForDifficulty('defensive_shield', difficulty);
      const goldBefore = goldOf(ctx, attacker);
      const result = activateReward(ctx, attacker, 'defensive_shield');
      assert.equal(result.accepted, true);
      assert.equal(definition.durationSeconds, 5);
      assert.equal(ctx.match.rewards[attacker].shieldUntilMs, 2000 + 5000, 'five seconds on the gameplay clock');
      assert.equal(ctx.match.rewards[attacker].cooldownUntilMs, 2000 + 15000, 'the global cooldown is unchanged');
      assert.equal(goldOf(ctx, attacker), goldBefore - Math.round(220 * { easy: 0.9, normal: 1, hard: 1.15 }[difficulty]));
      assert.equal(ctx.match.combatPoints[attacker], 100 - 14);
      assert.deepEqual([...ctx.match.shieldInfiltrators[attacker]], [intruder], 'the enemy inside is an infiltrator, the one outside is not');
      assert.equal(ctx.match.shieldInfiltrators[attacker].has(outsider), false);
      assert.deepEqual(
        activateReward(ctx, attacker, 'defensive_shield'),
        { accepted: false, reason: 'shield-active' },
        'a second activation is refused and charges nothing'
      );
    }
  });

  test(`${attacker}: cannot build where the shield stands, touching it or inside it; the same rule for the player and the AI`, () => {
    const ctx = createCommandTestContext({ nowMs: 500 });
    rich(ctx, attacker);
    const build = (x: number, zOffset: number, kind: 'generator' | 'barracks' | 'turret' = 'generator') =>
      buildStructure(ctx, attacker, kind, { x, y: 0, z: NEXUS_Z[attacker] - zOffset * (attacker === 'player' ? 1 : -1) });
    const zones = () => activeShieldZones(ctx.world, ctx.match, ctx.bases, ctx.nowMs);

    // A preview checked before the shield rises is fine...
    const position = { x: 0, y: 0, z: NEXUS_Z[attacker] - 8 * (attacker === 'player' ? 1 : -1) };
    assert.equal(validatePlacement(ctx.world, attacker, position, 'generator', zones()).ok, true);
    raiseShield(ctx, attacker);
    // ...and is refused when confirmed after it has.
    const confirmed = build(0, 8);
    assert.deepEqual(confirmed, { accepted: false, reason: 'shielded-area' });

    const goldBefore = goldOf(ctx, attacker);
    assert.deepEqual(build(0, 8), { accepted: false, reason: 'shielded-area' }, 'inside');
    assert.deepEqual(build(0, 12 + 1.3 - 0.01), { accepted: false, reason: 'shielded-area' }, 'overlapping the edge');
    assert.deepEqual(build(0, 12 + 1.3), { accepted: false, reason: 'shielded-area' }, 'tangent to the edge');
    assert.equal(goldOf(ctx, attacker), goldBefore, 'a refusal charges nothing');
    assert.equal(build(0, 12 + 1.3 + 0.2).accepted, true, 'just clear of the dome is fine');
    assert.equal(build(30, 8).accepted, true, 'and so is anywhere else');

    // Selling stays allowed, and construction is back the moment it expires.
    const ownTower = ctx.world.query(COMPONENTS.building, COMPONENTS.faction).find((entity) => entity !== ctx.bases[attacker]
      && ctx.world.getComponent(entity, COMPONENTS.faction) === attacker);
    assert.ok(ownTower !== undefined, 'the attacker has a structure to sell');
    const sold = sellStructure(ctx, attacker, ownTower);
    assert.equal(sold.accepted, true);
    const later: CommandContext = { ...ctx, nowMs: 5500 };
    assert.equal(activeShieldZones(later.world, later.match, later.bases, later.nowMs).length, 0);
    assert.equal(
      buildStructure(later, attacker, 'generator', { x: 0, y: 0, z: NEXUS_Z[attacker] - 8 * (attacker === 'player' ? 1 : -1) }).accepted,
      true,
      'construction resumes once the shield is down'
    );
  });
}

test("the shield forbids building only inside its own owner's area, whoever asks", () => {
  const ctx = createCommandTestContext({ nowMs: 0 });
  rich(ctx, 'player');
  rich(ctx, 'enemy');
  raiseShield(ctx, 'player');
  const near = { x: 0, y: 0, z: 55 };
  assert.deepEqual(buildStructure(ctx, 'player', 'turret', near), { accepted: false, reason: 'shielded-area' });
  // The enemy cannot build there at all (it is the player's half), shield or not; and its own half is open.
  assert.equal(buildStructure(ctx, 'enemy', 'turret', { x: 0, y: 0, z: -55 }).accepted, true);
});

test('enemy production cannot spawn inside the opposing shield: the nearest place an enemy can build is far outside it', () => {
  const ctx = createCommandTestContext({ nowMs: 0 });
  rich(ctx, 'enemy');
  const radius = getRewardDefinitionForDifficulty('defensive_shield', 'normal').radius ?? 0;
  const spawnReach = radius + 6; // a spawn offset of 3 and a scatter of 2.5 beyond a footprint, rounded up
  let nearest = Infinity;
  for (let x = -60; x <= 60; x += 1) {
    for (let z = -80; z <= 80; z += 1) {
      if (validatePlacement(ctx.world, 'enemy', { x, y: 0, z }, 'barracks').ok) {
        nearest = Math.min(nearest, Math.hypot(x, z - NEXUS_Z.player));
      }
    }
  }
  assert.ok(nearest > spawnReach, `an enemy barracks is at least ${nearest.toFixed(1)} u from the player's Nexus; the dome reaches ${radius}`);
});

const KINDS: readonly BuildableStructureKind[] = ['generator', 'barracks', 'turret'];

for (const owner of ['player', 'enemy'] as const) {
  const side = owner === 'player' ? 1 : -1;
  const cz = NEXUS_Z[owner];

  test(`${owner}: near the dome's edge, a footprint clear of it may be built and one touching it may not, for every structure, on the axis, the side and the corner`, () => {
    const ctx = createCommandTestContext({ nowMs: 500 });
    rich(ctx, owner);
    raiseShield(ctx, owner);
    const zones = activeShieldZones(ctx.world, ctx.match, ctx.bases, ctx.nowMs);
    const radius = zones[0].radius;
    assert.equal(zones.length, 1);
    const checked: Array<{ kind: BuildableStructureKind; label: string; refused: boolean; position: { x: number; y: number; z: number } }> = [];
    for (const kind of KINDS) {
      const half = STRUCTURE_HALF_EXTENT[kind];
      const corner = radius / Math.SQRT2 + half;
      // Directions that stay in the owner's build zone: toward the centre line, and sideways.
      const probes = [
        { label: 'on the axis, overlapping', x: 0, z: cz - side * (radius + half - 0.01), refused: true },
        { label: 'on the axis, clear', x: 0, z: cz - side * (radius + half + 0.01), refused: false },
        { label: 'to the side, overlapping', x: radius + half - 0.01, z: cz, refused: true },
        { label: 'to the side, clear', x: -(radius + half + 0.01), z: cz, refused: false },
        { label: 'at the corner, overlapping', x: corner - 0.01, z: cz - side * (corner - 0.01), refused: true },
        { label: 'at the corner, clear', x: -(corner + 0.05), z: cz - side * (corner + 0.05), refused: false }
      ];
      for (const probe of probes) {
        const position = { x: probe.x, y: 0, z: probe.z };
        const placement = validatePlacement(ctx.world, owner, position, kind, zones);
        assert.equal(placement.ok, !probe.refused, `${kind} ${probe.label}: ${JSON.stringify(placement)}`);
        if (!placement.ok) assert.equal(placement.reason, 'shielded-area', `${kind} ${probe.label}`);
        checked.push({ kind, label: probe.label, refused: probe.refused, position });
      }
    }
    // One rule: what construction refuses is exactly what the shield covers once a structure stands there.
    // (Placed only after every probe was validated, so the probes do not crowd one another.)
    for (const { kind, label, refused, position } of checked) {
      const structure = createBuildableStructure(ctx.world, owner, kind, position);
      assert.equal(
        isProtectedFromStrike(ctx.world, ctx.match, ctx.bases, structure, ctx.nowMs),
        refused,
        `${kind} ${label}: covered exactly when it was refused`
      );
    }
  });

  test(`${owner}: a placement preview made before the shield is refused once confirmed under it, and is valid again the moment it expires`, () => {
    const start: CommandContext = createCommandTestContext({ nowMs: 500 });
    rich(start, owner);
    const at = (nowMs: number): CommandContext => ({ ...start, nowMs });
    const spot = { x: 0, y: 0, z: cz - side * 8 };
    const preview = (nowMs: number) => validatePlacement(
      start.world,
      owner,
      spot,
      'generator',
      activeShieldZones(start.world, start.match, start.bases, nowMs)
    );
    const idleKey = shieldStateKey(start.match, 500);
    assert.equal(preview(500).ok, true, 'the preview is fine while no shield stands');

    raiseShield(start, owner);
    assert.notEqual(shieldStateKey(start.match, 501), idleKey, 'the key changes when the shield rises: the preview is checked again');
    assert.deepEqual(preview(501), { ok: false, reason: 'shielded-area' }, 'and now shows the spot as forbidden');
    const goldRaised = goldOf(start, owner);
    assert.deepEqual(buildStructure(at(501), owner, 'generator', spot), { accepted: false, reason: 'shielded-area' }, 'confirming the old preview is refused');
    assert.equal(goldOf(start, owner), goldRaised, 'and charges nothing');

    assert.equal(shieldStateKey(start.match, 5499), shieldStateKey(start.match, 501), 'the key holds while the shield stands');
    assert.equal(preview(5499).ok, false);
    assert.equal(buildStructure(at(5499), owner, 'generator', spot).accepted, false, 'refused up to its last millisecond');

    assert.equal(shieldStateKey(start.match, 5500), idleKey, 'the key changes back the moment it expires: the preview is checked again');
    assert.equal(preview(5500).ok, true, 'and the spot is valid again');
    const built = buildStructure(at(5500), owner, 'generator', spot);
    assert.equal(built.accepted, true, 'confirming it then builds');
    assert.equal(goldOf(start, owner), goldRaised - STRUCTURE_DEFINITIONS.generator.cost, 'charged once');
  });
}
