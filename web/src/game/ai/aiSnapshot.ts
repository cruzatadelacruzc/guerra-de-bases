import { COMPONENTS } from '../ecs/components.ts';
import type { BuildingKind, Entity } from '../ecs/components.ts';
import type { World } from '../ecs/World.ts';
import { SOLDIER_PRODUCTION } from '../ecs/initialBattle.ts';
import { STRUCTURE_HALF_EXTENT } from '../definitions/structures.ts';
import type { CommandContext } from '../commands/CommandContext.ts';
import { rewardTargetCandidates } from '../commands/rewardCommand.ts';
import { idleFactories, liveFactories } from '../commands/trainCommand.ts';
import { getRewardDefinitionForDifficulty } from '../rewardSystem.ts';
import { footprintTouchesZone, isInsideZone } from '../shieldGeometry.ts';
import type { ShieldZone } from '../shieldGeometry.ts';
import type { EnemyAiSnapshot } from './enemyAi.ts';
import type { ShieldAsset, ShieldSituation, ShieldUnit } from './shieldAdvisor.ts';

/** The AI reads hostile units this far from its Nexus; with fog of war this becomes what its side can see. */
const SHIELD_SIGHT_RANGE = 90;

function unitOf(world: World, entity: Entity, inside?: boolean): ShieldUnit | undefined {
  const at = world.getComponent(entity, COMPONENTS.transform);
  const health = world.getComponent(entity, COMPONENTS.health);
  const weapon = world.getComponent(entity, COMPONENTS.weapon);
  if (!at || !health || health.current <= 0 || !weapon) return undefined;
  const kind = world.getComponent(entity, COMPONENTS.soldierKind);
  return {
    x: at.x,
    z: at.z,
    health: health.current,
    dps: weapon.damage / weapon.cooldownSeconds,
    speed: kind ? SOLDIER_PRODUCTION[kind].speed : 0,
    range: weapon.range,
    ...(inside === undefined ? {} : { inside })
  };
}

/** The shield of the enemy AI as plain data: hostile soldiers, its own force, what the dome would cover. */
function readShieldSituation(ctx: CommandContext, idle: readonly { position: { x: number; z: number } }[]): ShieldSituation | undefined {
  const { world, difficulty } = ctx;
  const nexusAt = world.getComponent(ctx.bases.enemy, COMPONENTS.transform);
  const nexusHealth = world.getComponent(ctx.bases.enemy, COMPONENTS.health);
  if (!nexusAt || !nexusHealth) return undefined;
  const definition = getRewardDefinitionForDifficulty('defensive_shield', difficulty);
  const zone: ShieldZone = { cx: nexusAt.x, cz: nexusAt.z, radius: definition.radius ?? 0 };
  const hostile: ShieldUnit[] = [];
  const own: ShieldUnit[] = [];
  const assets: ShieldAsset[] = [{
    x: nexusAt.x,
    z: nexusAt.z,
    health: nexusHealth.current,
    covered: true,
    income: world.getComponent(ctx.bases.enemy, COMPONENTS.resourceGenerator)?.incomePerSecond ?? 0
  }];
  let income = 0;
  for (const entity of world.query(COMPONENTS.faction, COMPONENTS.transform, COMPONENTS.health)) {
    const faction = world.getComponent(entity, COMPONENTS.faction);
    const at = world.getComponent(entity, COMPONENTS.transform);
    const health = world.getComponent(entity, COMPONENTS.health);
    if (!at || !health || health.current <= 0) continue;
    const isSoldier = world.getComponent(entity, COMPONENTS.soldier) !== undefined;
    if (faction !== 'enemy') {
      if (isSoldier && Math.hypot(at.x - nexusAt.x, at.z - nexusAt.z) <= SHIELD_SIGHT_RANGE) {
        const unit = unitOf(world, entity);
        if (unit) hostile.push(unit);
      }
      continue;
    }
    income += world.getComponent(entity, COMPONENTS.resourceGenerator)?.incomePerSecond ?? 0;
    if (entity === ctx.bases.enemy) continue;
    if (isSoldier) {
      const inside = isInsideZone(zone, at.x, at.z);
      const unit = unitOf(world, entity, inside);
      if (unit) own.push(unit);
      assets.push({ x: at.x, z: at.z, health: health.current, covered: inside, ...(unit ? { dps: unit.dps } : {}) });
      continue;
    }
    const building = world.getComponent(entity, COMPONENTS.building);
    if (!building) continue;
    const covered = footprintTouchesZone(zone, at.x, at.z, STRUCTURE_HALF_EXTENT[building.kind]);
    const turret = building.kind === 'turret' ? unitOf(world, entity, covered) : undefined;
    const yields = world.getComponent(entity, COMPONENTS.resourceGenerator)?.incomePerSecond;
    assets.push({
      x: at.x,
      z: at.z,
      health: health.current,
      covered,
      ...(turret ? { dps: turret.dps } : {}),
      ...(yields ? { income: yields } : {})
    });
    if (turret) own.push(turret);
  }
  return {
    nexus: { x: nexusAt.x, z: nexusAt.z, health: nexusHealth.current, ratio: nexusHealth.max > 0 ? nexusHealth.current / nexusHealth.max : 1 },
    radius: zone.radius,
    durationSeconds: definition.durationSeconds,
    goldCost: definition.goldCost,
    pointsCost: definition.pointsCost,
    income,
    hostile,
    own,
    assets,
    idleBarracks: idle.map((factory) => ({ x: factory.position.x, z: factory.position.z }))
  };
}

/** What the enemy AI reads when it decides, from the ECS and the match state only. */
export function buildEnemyAiSnapshot(ctx: CommandContext): EnemyAiSnapshot {
  const { world, match, nowMs } = ctx;
  const countAlive = (kind: BuildingKind) => world.query(COMPONENTS.building, COMPONENTS.faction, COMPONENTS.health)
    .filter((entity) => world.getComponent(entity, COMPONENTS.faction) === 'enemy'
      && world.getComponent(entity, COMPONENTS.building)?.kind === kind
      && (world.getComponent(entity, COMPONENTS.health)?.current ?? 0) > 0)
    .length;
  const nexus = world.getComponent(ctx.bases.enemy, COMPONENTS.health);
  const idle = idleFactories(world, 'enemy').map((entity) => {
    const position = world.getComponent(entity, COMPONENTS.transform);
    if (!position) throw new Error(`Factory ${entity} has no position`);
    return { entity, position: { x: position.x, y: position.y, z: position.z } };
  });
  return {
    difficulty: ctx.difficulty,
    nowMs,
    gold: world.getComponent(ctx.bases.enemy, COMPONENTS.economy)?.gold ?? 0,
    structureCounts: {
      generator: countAlive('generator'),
      barracks: liveFactories(world, 'enemy').length,
      turret: countAlive('turret')
    },
    idleFactories: idle,
    combatPoints: match.combatPoints.enemy,
    rewardCooldownUntilMs: match.rewards.enemy.cooldownUntilMs,
    shieldActive: match.rewards.enemy.shieldUntilMs > nowMs,
    validRewardTargetCount: rewardTargetCandidates(world, 'enemy', { match, bases: ctx.bases, nowMs }).length,
    nexusHealthRatio: nexus && nexus.max > 0 ? nexus.current / nexus.max : 1,
    shield: readShieldSituation(ctx, idle)
  };
}
