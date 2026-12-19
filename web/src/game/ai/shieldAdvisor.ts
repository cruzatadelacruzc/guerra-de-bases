import { SOLDIER_PRODUCTION } from '../ecs/initialBattle.ts';

/** An armed unit as the AI reads it: where it is, how hard it hits and how fast it arrives. */
export interface ShieldUnit {
  readonly x: number;
  readonly z: number;
  readonly health: number;
  /** Damage per second: weapon damage over its cooldown. */
  readonly dps: number;
  /** Units per second; 0 for a turret. */
  readonly speed: number;
  readonly range: number;
  /** Own units only: its centre is inside the shield's area. */
  readonly inside?: boolean;
}

/** Something the shield could protect: a structure, a soldier or the Nexus. */
export interface ShieldAsset {
  readonly x: number;
  readonly z: number;
  readonly health: number;
  /** The shield would cover it (footprint for structures, centre for soldiers). */
  readonly covered: boolean;
  /** Damage per second it deals while alive (turrets and soldiers); absent for the rest. */
  readonly dps?: number;
  /** Gold per second it yields while alive (generators and the Nexus); absent for the rest. */
  readonly income?: number;
}

/** Everything the AI weighs about its own shield, as plain data in the snapshot. */
export interface ShieldSituation {
  readonly nexus: { readonly x: number; readonly z: number; readonly health: number; readonly ratio: number };
  readonly radius: number;
  readonly durationSeconds: number;
  readonly goldCost: number;
  readonly pointsCost: number;
  /** Gold per second the AI earns: how fast a gap can close. */
  readonly income: number;
  /** Hostile soldiers the AI can see. */
  readonly hostile: readonly ShieldUnit[];
  /** Its own soldiers and turrets. */
  readonly own: readonly ShieldUnit[];
  /** The Nexus, its structures and its soldiers, with whether the shield would cover each. */
  readonly assets: readonly ShieldAsset[];
  /** Idle barracks: where a trained unit would appear. */
  readonly idleBarracks: readonly { readonly x: number; readonly z: number }[];
  /** A turret the AI could still build, and the centre of the zone it would build it in. */
  readonly turretZone?: { readonly x: number; readonly z: number };
}

/** How a difficulty weighs the shield. Rules, costs, radius and duration are the same for all. */
export interface ShieldAiParams {
  /** `simple` reads one coarse threat; `tactical` weighs arrival, alternatives and infiltrators. */
  readonly level: 'simple' | 'tactical';
  /** Step between the start delays the AI compares, in seconds. */
  readonly gridSeconds: number;
  /** The least benefit, in health points saved or dealt, worth raising the shield for. */
  readonly minBenefit: number;
  /** The shield must beat the best use of its gold in reinforcements by this factor. */
  readonly alternativeFactor: number;
  /** Count enemies that will have walked in by the time the shield rises as infiltrators. */
  readonly predictInfiltration: boolean;
  /** Arrival times are rounded up to this many seconds; 0 is exact. Coarser reading means looser timing. */
  readonly arrivalResolutionSeconds: number;
  /** Count the gold income of the wait when judging what reinforcements it could afford by the time the wave arrives. */
  readonly projectIncome: boolean;
  /** At or below this Nexus health share any positive benefit justifies the shield. */
  readonly emergencyRatio: number;
}

/** What the AI carries between decisions about gold it holds back for the shield. */
export interface ShieldMemory {
  reserveStartedMs: number | undefined;
  reserveBannedUntilMs: number;
  /** While a reservation stands: when the plan first stopped looking worthwhile; the next decision releases it. */
  reserveDoubtSinceMs: number | undefined;
}

export function createShieldMemory(): ShieldMemory {
  return { reserveStartedMs: undefined, reserveBannedUntilMs: 0, reserveDoubtSinceMs: undefined };
}

export interface ShieldAdvice {
  /** Raise the shield now. */
  readonly activate: boolean;
  /** Hold gold back this turn: the shield is the plan and a few seconds from being worth it. */
  readonly reserve: boolean;
  /** A real threat is coming and the shield is within reach: do not spend the CP it needs on something else. */
  readonly preserveCp: boolean;
}

export const NO_SHIELD_ADVICE: ShieldAdvice = Object.freeze({ activate: false, reserve: false, preserveCp: false });

/** Waves further than this many seconds from the dome are not a threat to the shield window yet. */
const WAVE_HORIZON_SECONDS = 14;
/** Latest start the AI considers waiting for. */
const MAX_START_DELAY_SECONDS = 10;
/** Share of the fire from protected shooters that the shield actually adds (they would have fired part of it anyway). */
const PROTECTED_FIRE_SHARE = 0.5;
/** Strength ratio below which the inside force loses to the infiltrators, and above which it clearly wins. */
const BEATEN_RATIO = 0.8;
const SAFE_RATIO = 1.25;
/** Reserving gold: at most this long, then not again for a while. */
export const RESERVE_MAX_SECONDS = 8;
export const RESERVE_BAN_SECONDS = 10;
/**
 * Gold is held only for a need predicted within this many seconds. Checked against what happened in simulated
 * matches, a need read one to three seconds ahead came true within sixteen seconds 90 to 96 % of the time; four to
 * six seconds ahead, 77 to 78 %, and often later than read.
 */
const RESERVE_MAX_LEAD_SECONDS = 3;
/**
 * How long a standing reservation survives without the plan looking worthwhile. Zero: the decision at which the plan
 * first stops looking worthwhile still holds, and the next decision, whatever the level's pace, drops it. Holding
 * gold stops all production while the gold is below the price plus a rifleman, so a reservation that no longer has
 * a plan behind it costs more than the shield it waits for: with three seconds of grace, repeated holds of this
 * kind were what made the shield lose to having none in long matches. Shipped with this value for every level.
 */
export const RESERVE_DOUBT_SECONDS = 0;
/** Own force this many times stronger than what is near the Nexus: the threat has clearly ended. */
const CLEARLY_SAFE_RATIO = 2 * SAFE_RATIO;
/** Reading of what the wave will attack next: coarse step and look-ahead, in seconds. */
const PREDICT_STEP_SECONDS = 0.5;
const PREDICT_HORIZON_SECONDS = 15;
/** Share of the wave's damage the prediction lets land: shots are wasted and the defence thins the wave. */
const PREDICT_DAMAGE_EFFICIENCY = 0.5;
/** The AI keeps CP for the shield once it is this close to the cost. */
export const CP_PRESERVE_MARGIN = 5;
/** Hostile fire within this many units of the Nexus that counts as a credible threat. */
const THREAT_RANGE = 60;
const THREAT_MIN_DPS = 100;

/**
 * How strong a group is: total damage per second times total health. This is the square-law estimate
 * of a fight between two groups: the side with the larger product wins, and by how much it exceeds the
 * other says how clearly. Checked against real fights between riflemen, tanks and turrets in
 * `shieldAdvisor.test.ts`.
 */
export function combatStrength(units: readonly Pick<ShieldUnit, 'dps' | 'health'>[]): number {
  let dps = 0;
  let health = 0;
  for (const unit of units) {
    dps += unit.dps;
    health += unit.health;
  }
  return dps * health;
}

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function secondsToReach(unit: ShieldUnit, nexus: { x: number; z: number }, radius: number, resolution = 0): number {
  if (unit.speed <= 0) return 0;
  const seconds = Math.max(0, distance(unit, nexus) - radius - unit.range) / unit.speed;
  return resolution > 0 ? Math.ceil(seconds / resolution - 1e-9) * resolution : seconds;
}

/** The value, in health points saved or dealt, of what `gold` buys in time, using only orders the AI already gives. */
function reinforcementValue(situation: ShieldSituation, gold: number, waveSeconds: number, window: number): number {
  const readiness = (seconds: number) => Math.max(0, Math.min(1, (waveSeconds + window - seconds) / window));
  const items: { cost: number; value: number }[] = [];
  const { rifleman, tank } = SOLDIER_PRODUCTION;
  const dpsOf = (kind: { weapon: { damage: number; cooldownSeconds: number } }) => kind.weapon.damage / kind.weapon.cooldownSeconds;
  for (const barracks of situation.idleBarracks) {
    const walk = Math.max(0, distance(barracks, situation.nexus) - 6);
    items.push({
      cost: rifleman.cost,
      value: (dpsOf(rifleman) * window + 0.5 * rifleman.health) * readiness(rifleman.durationSeconds + walk / rifleman.speed)
    });
    items.push({
      cost: tank.cost,
      value: (dpsOf(tank) * window + 0.5 * tank.health) * readiness(tank.durationSeconds + walk / tank.speed)
    });
  }
  if (situation.turretZone) {
    // A turret goes up at once, but only where the AI builds them; it helps only if the wave comes within reach of it.
    const hostileCentre = centroid(situation.hostile);
    const turretRange = 22;
    if (hostileCentre && distance(situation.turretZone, hostileCentre) <= turretRange) {
      const turretDps = 35 / 0.8;
      items.push({ cost: 125, value: turretDps * window + 0.5 * 380 });
    }
  }
  items.sort((a, b) => b.value / b.cost - a.value / a.cost);
  let remaining = gold;
  let value = 0;
  for (const item of items) {
    if (remaining >= item.cost) {
      remaining -= item.cost;
      value += item.value;
    }
  }
  return value;
}

function centroid(units: readonly { x: number; z: number }[]): { x: number; z: number } | undefined {
  if (units.length === 0) return undefined;
  let x = 0;
  let z = 0;
  for (const unit of units) {
    x += unit.x;
    z += unit.z;
  }
  return { x: x / units.length, z: z / units.length };
}

/** Where a hostile unit is predicted to be firing at something the shield covers. */
export interface Switch {
  /** Seconds from now until it fires at a covered asset; Infinity when that is not within the look-ahead. */
  readonly coveredFrom: number;
  /** Seconds from now until it has walked into the dome to do so; Infinity when it need not. */
  readonly entersAt: number;
}

interface Prepared {
  readonly outside: readonly { unit: ShieldUnit; needsToEnter: boolean; next: Switch }[];
  readonly infiltrators: readonly ShieldUnit[];
  readonly protectedHealth: number;
  readonly shooters: readonly ShieldUnit[];
  /** Seconds from now at which each asset is predicted to fall; Infinity when it is not within the look-ahead. */
  readonly assetFalls: readonly number[];
}

/**
 * What each hostile unit will attack next. The game makes every soldier shoot the nearest enemy thing, so a
 * unit fires at the nearest asset now and, when that falls, at the nearest one left from where it stands.
 * The prediction follows that rule with the damage each target really receives from the units assigned to it,
 * in coarse steps and only a few seconds ahead. It is deliberately slow to conclude: only a share of the wave's
 * damage lands, and that share shrinks as the defence's own fire thins the wave. It is not a combat simulator:
 * nothing is moved but the attackers, and no unit is removed. A unit that has not reached a covered asset
 * within the look-ahead is read as not reaching one.
 */
export function predictRetargeting(situation: ShieldSituation, units: readonly ShieldUnit[], resolution = 0): { switches: Switch[]; falls: number[] } {
  const { assets, nexus, radius } = situation;
  const health = assets.map((asset) => asset.health);
  const alive = assets.map(() => true);
  const falls = assets.map(() => Infinity);
  const at = units.map((unit) => ({ x: unit.x, z: unit.z }));
  const target = units.map(() => -1);
  const switches: (Switch | undefined)[] = units.map(() => undefined);
  const waveHealth = Math.max(1, units.reduce((sum, unit) => sum + unit.health, 0));
  let unresolved = units.length;
  let defenceDamage = 0;
  const nearestAlive = (from: { x: number; z: number }): number => {
    let nearest = -1;
    let nearestDistance = Infinity;
    for (let index = 0; index < assets.length; index++) {
      if (!alive[index]) continue;
      const d = distance(from, assets[index]);
      if (d < nearestDistance) {
        nearestDistance = d;
        nearest = index;
      }
    }
    return nearest;
  };
  for (let time = 0; time <= PREDICT_HORIZON_SECONDS + 1e-9 && unresolved > 0; time += PREDICT_STEP_SECONDS) {
    const surviving = Math.max(0, 1 - defenceDamage / waveHealth);
    const damage = assets.map(() => 0);
    for (let index = 0; index < units.length; index++) {
      if (switches[index]) continue;
      const unit = units[index];
      if (target[index] < 0 || !alive[target[index]]) target[index] = nearestAlive(at[index]);
      const asset = target[index] >= 0 ? assets[target[index]] : undefined;
      if (!asset) {
        switches[index] = { coveredFrom: Infinity, entersAt: Infinity };
        unresolved--;
        continue;
      }
      const gap = distance(at[index], asset);
      if (asset.covered) {
        const here = { ...unit, x: at[index].x, z: at[index].z };
        const needsToEnter = gap - unit.range > distance(here, nexus) - radius + 0.5;
        const toDome = Math.max(0, distance(here, nexus) - radius);
        switches[index] = {
          coveredFrom: time + secondsToReach(here, nexus, radius, resolution),
          entersAt: needsToEnter && unit.speed > 0 ? time + toDome / unit.speed : Infinity
        };
        unresolved--;
        continue;
      }
      if (gap > unit.range) {
        const step = Math.min(gap - unit.range, unit.speed * PREDICT_STEP_SECONDS);
        at[index] = { x: at[index].x + ((asset.x - at[index].x) / gap) * step, z: at[index].z + ((asset.z - at[index].z) / gap) * step };
      } else {
        damage[target[index]] += unit.dps * PREDICT_DAMAGE_EFFICIENCY * surviving * PREDICT_STEP_SECONDS;
      }
    }
    for (let index = 0; index < assets.length; index++) {
      if (!alive[index]) continue;
      defenceDamage += (assets[index].dps ?? 0) * PREDICT_STEP_SECONDS;
      health[index] -= damage[index];
      if (health[index] <= 0) {
        alive[index] = false;
        falls[index] = time + PREDICT_STEP_SECONDS;
      }
    }
  }
  return { switches: switches.map((entry) => entry ?? { coveredFrom: Infinity, entersAt: Infinity }), falls };
}

function prepare(situation: ShieldSituation, resolution = 0): Prepared {
  const { nexus, radius } = situation;
  let protectedHealth = 0;
  for (const asset of situation.assets) if (asset.covered) protectedHealth += asset.health;
  const outsideUnits: { unit: ShieldUnit; needsToEnter: boolean }[] = [];
  const infiltrators: ShieldUnit[] = [];
  for (const unit of situation.hostile) {
    if (distance(unit, nexus) <= radius) {
      infiltrators.push(unit);
      continue;
    }
    let nearestDistance = Infinity;
    for (const asset of situation.assets) nearestDistance = Math.min(nearestDistance, distance(unit, asset));
    // It must walk into the dome to fire at its target when the target is farther from the rim than its range.
    outsideUnits.push({ unit, needsToEnter: nearestDistance - unit.range > distance(unit, nexus) - radius + 0.5 });
  }
  const { switches, falls } = predictRetargeting(situation, outsideUnits.map((entry) => entry.unit), resolution);
  const outside = outsideUnits.map((entry, index) => ({ ...entry, next: switches[index] }));
  return { outside, infiltrators, protectedHealth, shooters: situation.own.filter((unit) => unit.inside), assetFalls: falls };
}

/** Expected benefit, in health points, of raising the shield `delay` seconds from now. */
function benefitAt(situation: ShieldSituation, prepared: Prepared, params: ShieldAiParams, delay: number): number {
  const window = situation.durationSeconds;
  let absorbed = 0;
  let arrivedHealth = 0;
  const infiltrators: ShieldUnit[] = [...prepared.infiltrators];
  for (const { unit, needsToEnter, next } of prepared.outside) {
    const toDome = Math.max(0, distance(unit, situation.nexus) - situation.radius);
    if (params.predictInfiltration && needsToEnter && unit.speed > 0 && toDome / unit.speed <= delay) {
      // Waiting lets it walk in: from then on it is an infiltrator the dome cannot stop.
      infiltrators.push(unit);
      continue;
    }
    if (!Number.isFinite(next.coveredFrom)) continue; // it will shoot things the shield does not cover
    if (params.predictInfiltration && next.entersAt <= delay) {
      infiltrators.push(unit);
      continue;
    }
    const firing = Math.max(0, delay + window - Math.max(delay, next.coveredFrom));
    if (firing > 0) {
      absorbed += unit.dps * firing;
      arrivedHealth += unit.health;
    }
  }
  absorbed = Math.min(absorbed, prepared.protectedHealth);
  const shooterDps = prepared.shooters.reduce((sum, unit) => sum + unit.dps, 0);
  const kills = PROTECTED_FIRE_SHARE * Math.min(shooterDps * window, arrivedHealth);
  let infiltratorLoss = 0;
  if (infiltrators.length > 0) {
    const infiltratorDps = infiltrators.reduce((sum, unit) => sum + unit.dps, 0);
    const ratio = combatStrength(prepared.shooters) / Math.max(1, combatStrength(infiltrators));
    // Clearly stronger inside: the infiltrators are cleared quickly; clearly weaker: they keep hitting the whole window.
    const cleared = Math.max(0, Math.min(1, (ratio - BEATEN_RATIO) / (SAFE_RATIO - BEATEN_RATIO)));
    infiltratorLoss = infiltratorDps * window * (1 - cleared);
  }
  return absorbed + kills - infiltratorLoss;
}

function waveArrival(situation: ShieldSituation, resolution: number): number {
  let dps = 0;
  let weighted = 0;
  for (const unit of situation.hostile) {
    if (distance(unit, situation.nexus) <= situation.radius) continue;
    dps += unit.dps;
    weighted += unit.dps * secondsToReach(unit, situation.nexus, situation.radius, resolution);
  }
  return dps > 0 ? weighted / dps : Infinity;
}

/** Whether the force already at the base would clearly beat the hostile units within reach of it. */
function defenseHolds(situation: ShieldSituation): boolean {
  const near = situation.hostile.filter((unit) => distance(unit, situation.nexus) <= THREAT_RANGE);
  if (near.length === 0) return true;
  const defenders = situation.own.filter((unit) => distance(unit, situation.nexus) <= THREAT_RANGE);
  return combatStrength(defenders) >= SAFE_RATIO * combatStrength(near);
}

/** A threat worth keeping the shield for: hostile fire close enough that the own force would not beat it. */
function isCredibleThreat(situation: ShieldSituation): boolean {
  const near = situation.hostile.filter((unit) => distance(unit, situation.nexus) <= THREAT_RANGE);
  const dps = near.reduce((sum, unit) => sum + unit.dps, 0);
  return dps >= THREAT_MIN_DPS && !defenseHolds(situation);
}

/**
 * The AI's whole shield decision, from one snapshot. `available` is whether the shield could be raised
 * now (not up, no cooldown) and `points` and `gold` what the AI holds; `nowMs` and `memory` bound how long
 * gold is held back. Nothing here is random: the same snapshot always gives the same advice.
 */
export function adviseShield(
  situation: ShieldSituation,
  params: ShieldAiParams,
  state: { readonly available: boolean; readonly points: number; readonly gold: number; readonly nowMs: number },
  memory: ShieldMemory
): ShieldAdvice {
  const { available, points, gold, nowMs } = state;
  const affordable = points >= situation.pointsCost && gold >= situation.goldCost;
  const credible = isCredibleThreat(situation);
  const nearlyThere = points >= situation.pointsCost - CP_PRESERVE_MARGIN;
  const preserveCp = available && credible && nearlyThere;
  if (!available || situation.hostile.length === 0) {
    clearReservation(memory);
    return { activate: false, reserve: false, preserveCp: false };
  }

  if (params.level === 'simple') return adviseSimple(situation, params, { affordable, credible, preserveCp, gold, points, nowMs }, memory);

  const waveSeconds = waveArrival(situation, params.arrivalResolutionSeconds);
  const prepared = prepare(situation, params.arrivalResolutionSeconds);
  let best = 0;
  let bestDelay = 0;
  if (Number.isFinite(waveSeconds) && waveSeconds <= WAVE_HORIZON_SECONDS) {
    best = -Infinity;
    for (let delay = 0; delay <= MAX_START_DELAY_SECONDS + 1e-9; delay += params.gridSeconds) {
      const benefit = benefitAt(situation, prepared, params, delay);
      if (benefit > best + 1e-9) {
        best = benefit;
        bestDelay = delay;
      }
    }
    // The earliest start that is nearly as good: waiting is only worth it when it clearly pays.
    for (let delay = 0; delay <= bestDelay + 1e-9; delay += params.gridSeconds) {
      if (benefitAt(situation, prepared, params, delay) >= 0.95 * best) {
        bestDelay = delay;
        break;
      }
    }
  }
  // What reinforcements could be afforded: the gold in hand, and for a sharper level also what the wait earns.
  const waitSeconds = Number.isFinite(waveSeconds) ? Math.max(0, waveSeconds) : 0;
  const budget = Math.min(gold + (params.projectIncome ? situation.income * waitSeconds : 0), situation.goldCost);
  const alternative = reinforcementValue(situation, budget, waitSeconds, situation.durationSeconds);
  const emergency = situation.nexus.ratio <= params.emergencyRatio;
  // A defence that already beats the wave does not need a shield, whatever the shield would absorb.
  const needed = emergency || !defenseHolds(situation);
  const floor = emergency ? 1e-9 : Math.max(params.minBenefit, params.alternativeFactor * alternative);
  const worth = needed && best > 0 && best >= floor;
  const keep = { waveSeconds, points, nowMs };
  if (!worth) {
    // A standing reservation outlasts a doubtful estimate by one decision, and the threat not at all.
    return { activate: false, reserve: keepReserving(situation, keep, memory), preserveCp };
  }
  if (bestDelay <= params.gridSeconds / 2 + 1e-9 && affordable) {
    clearReservation(memory);
    return { activate: true, reserve: false, preserveCp: false };
  }
  const plan = planHolds(situation, prepared, params, { gold, points, bestDelay, floor, nowMs }, memory);
  return { activate: false, reserve: settleReservation(plan, situation, keep, memory), preserveCp };
}

/** The easiest level: one coarse reading of the threat, the shield only when it is plainly overwhelming. */
function adviseSimple(
  situation: ShieldSituation,
  params: ShieldAiParams,
  state: { affordable: boolean; credible: boolean; preserveCp: boolean; gold: number; points: number; nowMs: number },
  memory: ShieldMemory
): ShieldAdvice {
  const nearby = situation.hostile.filter((unit) => distance(unit, situation.nexus) <= 40);
  const defenders = situation.own.filter((unit) => distance(unit, situation.nexus) <= 25);
  const ratio = combatStrength(nearby) / Math.max(1, combatStrength(defenders));
  const closest = nearby.reduce((nearest, unit) => Math.min(nearest, distance(unit, situation.nexus)), Infinity);
  const nearbyDps = nearby.reduce((sum, unit) => sum + unit.dps, 0);
  const overwhelming = ratio >= 1.5 && closest <= 30 && nearbyDps >= THREAT_MIN_DPS;
  const emergency = situation.nexus.ratio <= params.emergencyRatio && nearby.length > 0;
  if ((overwhelming || emergency) && state.affordable) {
    clearReservation(memory);
    return { activate: true, reserve: false, preserveCp: false };
  }
  // Only a plainly dangerous wave is worth holding gold for, and only while the CP for the shield is there.
  const clearlyDangerous = ratio >= 3 && closest <= 40 && nearbyDps >= 2 * THREAT_MIN_DPS;
  const keep = { waveSeconds: nearby.length > 0 ? 0 : Infinity, points: state.points, nowMs: state.nowMs };
  const plan = clearlyDangerous && state.gold < situation.goldCost && state.points >= situation.pointsCost
    && state.nowMs >= memory.reserveBannedUntilMs
    && Number.isFinite(secondsToAfford(situation, [], state.gold, RESERVE_MAX_SECONDS));
  return { activate: false, reserve: settleReservation(plan, situation, keep, memory), preserveCp: state.preserveCp };
}

function clearReservation(memory: ShieldMemory): void {
  memory.reserveStartedMs = undefined;
  memory.reserveDoubtSinceMs = undefined;
}

/**
 * Seconds until `gold` reaches the shield's cost, counting only the income that will still be there: a
 * generator the wave is predicted to destroy first stops paying when it falls. Infinity when it takes
 * longer than `limit`.
 */
export function secondsToAfford(situation: ShieldSituation, assetFalls: readonly number[], gold: number, limit: number): number {
  if (gold >= situation.goldCost) return 0;
  const step = 0.25;
  const withIncomes = situation.assets.some((asset) => asset.income !== undefined);
  let have = gold;
  for (let time = 0; time < limit - 1e-9; time += step) {
    let rate = situation.income;
    if (withIncomes) {
      rate = 0;
      situation.assets.forEach((asset, index) => {
        if (asset.income !== undefined && (assetFalls[index] ?? Infinity) > time) rate += asset.income;
      });
    }
    have += rate * step;
    if (have >= situation.goldCost - 1e-9) return time + step;
  }
  return Infinity;
}

/**
 * Whether the plan "pay for the shield and raise it when it pays" stands: the gold can be had within the longest
 * reservation, the shield would still be worth it when raised only once it can be paid for, and the need is
 * close enough to read. The two times are compared, not capped: the time to pay for it, counting only income
 * that will still be there, against the time until it is needed. Further off than a few seconds the need is
 * too uncertain to hold production back for; earlier than that gold already in hand is kept, because
 * spending it would take longer to earn back than the wait.
 */
function planHolds(
  situation: ShieldSituation,
  prepared: Prepared,
  params: ShieldAiParams,
  state: { gold: number; points: number; bestDelay: number; floor: number; nowMs: number },
  memory: ShieldMemory
): boolean {
  if (state.nowMs < memory.reserveBannedUntilMs) return false;
  if (state.points < situation.pointsCost) return false;
  const toAfford = secondsToAfford(situation, prepared.assetFalls, state.gold, RESERVE_MAX_SECONDS);
  if (!Number.isFinite(toAfford)) return false;
  const start = Math.max(state.bestDelay, toAfford);
  if (start > MAX_START_DELAY_SECONDS) return false;
  const onGrid = Math.min(MAX_START_DELAY_SECONDS, Math.ceil(start / params.gridSeconds - 1e-9) * params.gridSeconds);
  if (benefitAt(situation, prepared, params, onGrid) < state.floor) return false;
  return state.bestDelay <= RESERVE_MAX_LEAD_SECONDS;
}

/** A plan that holds starts or continues a reservation; one that does not lets a standing reservation through one more decision. */
function settleReservation(
  planHolds: boolean,
  situation: ShieldSituation,
  keep: { waveSeconds: number; points: number; nowMs: number },
  memory: ShieldMemory
): boolean {
  if (planHolds) {
    memory.reserveDoubtSinceMs = undefined;
    return holdWithinCap(memory, keep.nowMs);
  }
  return keepReserving(situation, keep, memory);
}

/**
 * A standing reservation survives one decision at which the shield does not look worthwhile (`RESERVE_DOUBT_SECONDS`),
 * and ends when the threat clearly ends, the CP is gone or it has lasted as long as it may.
 */
function keepReserving(situation: ShieldSituation, keep: { waveSeconds: number; points: number; nowMs: number }, memory: ShieldMemory): boolean {
  if (memory.reserveStartedMs === undefined) return false;
  const release = (): false => {
    clearReservation(memory);
    return false;
  };
  if (keep.nowMs < memory.reserveBannedUntilMs || keep.points < situation.pointsCost) return release();
  if (!Number.isFinite(keep.waveSeconds) || keep.waveSeconds > WAVE_HORIZON_SECONDS || isClearlySafe(situation)) return release();
  memory.reserveDoubtSinceMs ??= keep.nowMs;
  if (keep.nowMs - memory.reserveDoubtSinceMs > RESERVE_DOUBT_SECONDS * 1000) return release();
  return holdWithinCap(memory, keep.nowMs);
}

/** Holding gold lasts at most eight seconds, then not again for ten. */
function holdWithinCap(memory: ShieldMemory, nowMs: number): boolean {
  if (memory.reserveStartedMs === undefined) memory.reserveStartedMs = nowMs;
  if (nowMs - memory.reserveStartedMs > RESERVE_MAX_SECONDS * 1000) {
    clearReservation(memory);
    memory.reserveBannedUntilMs = nowMs + RESERVE_BAN_SECONDS * 1000;
    return false;
  }
  return true;
}

/** The force at the base is far stronger than what is near it: the wave has clearly been beaten or has gone. */
function isClearlySafe(situation: ShieldSituation): boolean {
  const near = situation.hostile.filter((unit) => distance(unit, situation.nexus) <= THREAT_RANGE);
  if (near.length === 0) return true;
  const defenders = situation.own.filter((unit) => distance(unit, situation.nexus) <= THREAT_RANGE);
  return combatStrength(defenders) >= CLEARLY_SAFE_RATIO * combatStrength(near);
}
