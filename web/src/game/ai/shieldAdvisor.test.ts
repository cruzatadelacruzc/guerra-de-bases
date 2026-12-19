import assert from 'node:assert/strict';
import test from 'node:test';
import { BattleSimulation } from '../ecs/BattleSimulation.ts';
import { COMPONENTS } from '../ecs/components.ts';
import { createBuildableStructure, createSoldier, SOLDIER_PRODUCTION } from '../ecs/initialBattle.ts';
import { getEnemyAiProfile } from './enemyAiProfile.ts';
import {
  adviseShield,
  CP_PRESERVE_MARGIN,
  combatStrength,
  createShieldMemory,
  NO_SHIELD_ADVICE,
  RESERVE_BAN_SECONDS,
  RESERVE_DOUBT_SECONDS,
  RESERVE_MAX_SECONDS,
  predictRetargeting,
  secondsToAfford
} from './shieldAdvisor.ts';
import type { ShieldAdvice, ShieldAsset, ShieldSituation, ShieldUnit } from './shieldAdvisor.ts';
import { seededRng } from './testRng.ts';

const NORMAL = getEnemyAiProfile('normal').shield;
const HARD = getEnemyAiProfile('hard').shield;
const EASY = getEnemyAiProfile('easy').shield;
const NEXUS = { x: 0, z: -60 };

const stat = (kind: 'rifleman' | 'tank') => ({
  health: SOLDIER_PRODUCTION[kind].health,
  dps: SOLDIER_PRODUCTION[kind].weapon.damage / SOLDIER_PRODUCTION[kind].weapon.cooldownSeconds,
  speed: SOLDIER_PRODUCTION[kind].speed,
  range: SOLDIER_PRODUCTION[kind].range
});
const TURRET: Omit<ShieldUnit, 'x' | 'z'> = { health: 380, dps: 35 / 0.8, speed: 0, range: 22 };

/** `count` hostile soldiers of `kind` spread across the front at `distance` units from the AI's Nexus. */
function wave(count: number, distance: number, kind: 'rifleman' | 'tank' = 'rifleman'): ShieldUnit[] {
  return Array.from({ length: count }, (_, index) => ({
    x: (index - (count - 1) / 2) * 1.6,
    z: NEXUS.z + distance,
    ...stat(kind)
  }));
}

function inside(count: number, kind: 'rifleman' | 'tank' | 'turret', hostile = false): ShieldUnit[] {
  return Array.from({ length: count }, (_, index) => ({
    x: (index - (count - 1) / 2) * 2,
    z: NEXUS.z + 5,
    ...(kind === 'turret' ? TURRET : stat(kind)),
    ...(hostile ? {} : { inside: true })
  }));
}

function situation(overrides: Partial<ShieldSituation> = {}): ShieldSituation {
  const hostile = overrides.hostile ?? [];
  const own = overrides.own ?? [];
  const assets: ShieldAsset[] = [
    { x: NEXUS.x, z: NEXUS.z, health: 1200, covered: true },
    { x: 6, z: NEXUS.z + 6, health: 380, covered: true },
    { x: -7, z: NEXUS.z + 8, health: 380, covered: true },
    ...own.map((unit) => ({ x: unit.x, z: unit.z, health: unit.health, covered: unit.inside === true }))
  ];
  return {
    nexus: { ...NEXUS, health: 1200, ratio: 1 },
    radius: 12,
    durationSeconds: 5,
    goldCost: 220,
    pointsCost: 14,
    income: 12,
    hostile,
    own,
    assets,
    idleBarracks: [],
    ...overrides
  };
}

interface AiState { available: boolean; points: number; gold: number; nowMs: number }
const READY: AiState = { available: true, points: 20, gold: 500, nowMs: 0 };
const advise = (s: ShieldSituation, params = NORMAL, state: Partial<AiState> = {}, memory = createShieldMemory()): ShieldAdvice =>
  adviseShield(s, params, { ...READY, ...state }, memory);

test('no threat, no shield: the same advice every time and nothing is held back', () => {
  assert.deepEqual(advise(situation()), NO_SHIELD_ADVICE);
  assert.deepEqual(advise(situation({ hostile: wave(3, 200) })), NO_SHIELD_ADVICE, 'a few units far away are not a threat to the window');
  const memory = createShieldMemory();
  const first = advise(situation({ hostile: wave(10, 24) }), NORMAL, {}, memory);
  const second = advise(situation({ hostile: wave(10, 24) }), NORMAL, {}, createShieldMemory());
  assert.deepEqual(first, second, 'a pure function of what it is shown');
});

test('an overwhelming wave close to the dome, with gold and CP to spare, raises the shield', () => {
  for (const params of [NORMAL, HARD, EASY]) {
    const advice = advise(situation({ hostile: wave(12, 24) }), params);
    assert.equal(advice.activate, true);
    assert.equal(advice.reserve, false);
  }
});

test('an overwhelming wave that the defences already beat does not need the shield', () => {
  const adequate = situation({ hostile: wave(6, 24), own: inside(6, 'turret') });
  assert.equal(advise(adequate).activate, false);
  assert.equal(advise(adequate, HARD).activate, false);
  const weak = situation({ hostile: wave(6, 24), own: inside(1, 'turret') });
  assert.equal(advise(weak).activate, true, 'the same wave against one turret does');
});

test('a wave that is still far away is not met with a shield that would spend its seconds before it arrives', () => {
  const far = advise(situation({ hostile: wave(12, 58) }));
  assert.equal(far.activate, false, 'activating now would waste most of the five seconds');
  const arriving = advise(situation({ hostile: wave(12, 24) }));
  assert.equal(arriving.activate, true, 'when it is about to arrive it is time');
});

test('without the gold or the CP the AI cannot raise it, and does not hold gold it cannot make enough of', () => {
  const threat = situation({ hostile: wave(12, 24), income: 0 });
  assert.equal(advise(threat, NORMAL, { gold: 50 }).activate, false);
  assert.equal(advise(threat, NORMAL, { gold: 50 }).reserve, false, 'a 170 gold gap is past what it holds gold for');
  assert.equal(advise(threat, NORMAL, { points: 5 }).activate, false);
  assert.equal(advise(threat, NORMAL, { points: 5 }).reserve, false, 'CP cannot be made by waiting');
  assert.equal(advise(threat, NORMAL, { available: false }).activate, false, 'shield up or cooling down');
});

test('reinforcements that cannot arrive in time do not talk the AI out of the shield; ones that can do', () => {
  const far = [{ x: 0, z: NEXUS.z + 70 }];
  const unreachable = situation({ hostile: wave(8, 24), idleBarracks: far });
  assert.equal(advise(unreachable).activate, true, 'a barracks 70 units away delivers nothing before the wave');

  const small = wave(2, 40);
  const near = situation({ hostile: small, idleBarracks: [{ x: 6, z: NEXUS.z + 10 }, { x: -6, z: NEXUS.z + 10 }], own: inside(1, 'rifleman') });
  assert.equal(advise(near).activate, false, 'a small wave that new riflemen answer in time is not worth a shield');
});

test('infiltrators do not forbid the shield: it depends on who is stronger inside and what is coming', () => {
  // Allied turrets clearly beat two infiltrated riflemen, while a large wave approaches.
  const strongInside = situation({ hostile: [...wave(12, 24), ...inside(2, 'rifleman', true)], own: inside(3, 'turret') });
  assert.equal(advise(strongInside).activate, true);
  assert.equal(advise(strongInside, HARD).activate, true);

  // Infiltrators greatly outnumber the little the dome holds, and nothing much is coming from outside.
  const beaten = situation({ hostile: [...wave(1, 46), ...inside(9, 'rifleman', true)], own: inside(1, 'rifleman') });
  assert.equal(advise(beaten).activate, false);

  // Balanced inside, overwhelming wave outside: the dome still pays.
  const balanced = situation({ hostile: [...wave(16, 24), ...inside(3, 'rifleman', true)], own: inside(3, 'rifleman') });
  assert.equal(advise(balanced).activate, true);
});

test('enemies already attacking from inside, with nothing coming from outside, do not call for the shield', () => {
  const insideOnly = situation({ hostile: inside(6, 'rifleman', true), own: inside(1, 'rifleman') });
  assert.equal(advise(insideOnly).activate, false);
  assert.equal(advise(insideOnly, HARD).activate, false);
});

test('a Nexus in danger is an emergency, but a threat is still what is weighed', () => {
  const hurt = situation({ hostile: wave(1, 24), nexus: { ...NEXUS, health: 300, ratio: 0.25 } });
  assert.equal(advise(hurt).activate, true, 'low health relaxes what the shield must be worth');
  const healthyLowThreat = situation({ hostile: wave(1, 24) });
  assert.equal(advise(healthyLowThreat).activate, false);
  const hurtButAlone = situation({ nexus: { ...NEXUS, health: 300, ratio: 0.25 } });
  assert.deepEqual(advise(hurtButAlone), NO_SHIELD_ADVICE, 'and no threat means no shield, however hurt');
});

/** `count` hostile riflemen 40 units from the Nexus, fighting an exposed (uncovered) structure of `health` 30 units from it. */
function attackingExposed(health: number, overrides: Partial<ShieldSituation> = {}, count = 12): ShieldSituation {
  const hostile = wave(count, 40);
  const base = situation({ hostile, income: 40, ...overrides });
  return { ...base, assets: [...base.assets, { x: 0, z: NEXUS.z + 30, health, covered: false }] };
}

test('the AI reads what a wave will attack next: each unit hits its nearest target and moves on when it falls', () => {
  const nexus = { ...NEXUS, health: 1200, ratio: 1 };
  const base = (hostile: ShieldUnit[], assets: ShieldAsset[]): ShieldSituation => ({
    nexus, radius: 12, durationSeconds: 5, goldCost: 220, pointsCost: 14, income: 40, hostile, own: [], idleBarracks: [],
    assets: [{ x: NEXUS.x, z: NEXUS.z, health: 1200, covered: true }, { x: 6, z: NEXUS.z + 6, health: 380, covered: true }, ...assets]
  });
  const riflemen = (count: number, x: number, z: number): ShieldUnit[] =>
    Array.from({ length: count }, (_, index) => ({ x: x + (index - (count - 1) / 2) * 1.2, z, ...stat('rifleman') }));

  // Six riflemen on a flimsy exposed structure: it falls in a few seconds and they then turn on the dome.
  const flimsy = base(riflemen(6, 0, NEXUS.z + 55), [{ x: 0, z: NEXUS.z + 40, health: 300, covered: false }]);
  const turning = predictRetargeting(flimsy, flimsy.hostile);
  for (const next of turning.switches) assert.ok(next.coveredFrom > 3 && next.coveredFrom < 10, `a few seconds, not at once: ${next.coveredFrom}`);
  assert.ok(turning.falls[2] > 2 && turning.falls[2] < 5, 'and the structure is the one that falls');
  assert.equal(turning.falls[0], Infinity, 'nothing else is hurt');

  // A structure no wave could bring down within the look-ahead is read as never giving way.
  const sturdy = base(riflemen(6, 0, NEXUS.z + 55), [{ x: 0, z: NEXUS.z + 40, health: 50000, covered: false }]);
  for (const next of predictRetargeting(sturdy, sturdy.hostile).switches) assert.equal(next.coveredFrom, Infinity);

  // Two groups on two structures far apart: the group with the flimsy one moves on, the lone rifleman does not.
  // Dividing all the wave's damage by all the exposed health would have said both fall.
  const apart = base([...riflemen(6, -40, NEXUS.z + 55), ...riflemen(1, 40, NEXUS.z + 55)], [
    { x: -40, z: NEXUS.z + 40, health: 300, covered: false },
    { x: 40, z: NEXUS.z + 40, health: 600, covered: false }
  ]);
  const split = predictRetargeting(apart, apart.hostile);
  assert.ok(split.switches.slice(0, 6).every((next) => Number.isFinite(next.coveredFrom)), 'the six reach the dome');
  assert.equal(split.switches[6].coveredFrom, Infinity, 'the one rifleman does not bring down 600 health in the look-ahead');
  assert.ok(split.falls[2] < Infinity && split.falls[3] === Infinity);

  // The defence's own fire thins the wave: the same fight with covered turrets going is read as slower.
  const defended = base(riflemen(6, 0, NEXUS.z + 55), [{ x: 0, z: NEXUS.z + 40, health: 600, covered: false }]);
  const slowed = {
    ...defended,
    assets: [...defended.assets, ...[-4, 0, 4].map((x) => ({ x, z: NEXUS.z - 6, health: 380, covered: true, dps: 44 }))]
  };
  const without = predictRetargeting(defended, defended.hostile).switches[0].coveredFrom;
  const withTurrets = predictRetargeting(slowed, slowed.hostile).switches[0].coveredFrom;
  assert.ok(withTurrets > without, `${withTurrets} > ${without}`);
});

test('gold is counted at the income that will still be there, not at the income of the moment', () => {
  const generators = {
    ...situation({ goldCost: 220 }),
    assets: [
      { x: NEXUS.x, z: NEXUS.z, health: 1200, covered: true, income: 10 },
      { x: 20, z: NEXUS.z + 30, health: 300, covered: false, income: 30 }
    ]
  };
  assert.equal(secondsToAfford(generators, [Infinity, Infinity], 220, 8), 0);
  assert.equal(secondsToAfford(generators, [Infinity, Infinity], 100, 8), 3, 'both generators for as long as it takes: 40 a second');
  // The generator the wave is about to destroy pays for two seconds and no more.
  const seconds = secondsToAfford(generators, [Infinity, 2], 100, 8);
  assert.ok(seconds > 5.5 && seconds <= 6.25, `${seconds}`);
  assert.equal(secondsToAfford(generators, [Infinity, 0], 100, 8), Infinity, 'only 10 a second: the gap takes twelve seconds, longer than it will hold gold');
  assert.equal(secondsToAfford({ ...situation(), income: 0 }, [], 100, 8), Infinity);
});

test('the AI keeps gold for a shield it will need within seconds, even while the wave is still busy elsewhere', () => {
  // The wave is fighting an exposed structure that it will bring down in about a second, then turns on the dome.
  const imminent = attackingExposed(150);
  const advice = advise(imminent, NORMAL, { gold: 60 });
  assert.equal(advice.activate, false, 'what it fires at now is not covered');
  assert.equal(advice.reserve, true, 'but the gold is kept: the dome is about to be what it fires at');
  assert.equal(advise(imminent, HARD, { gold: 60 }).reserve, true);

  assert.equal(advise(attackingExposed(1200), NORMAL, { gold: 60 }).reserve, false, 'a structure that holds for seven seconds is not yet a reason to stop producing');
  assert.equal(advise(attackingExposed(50000), NORMAL, { gold: 60 }).reserve, false, 'and one that never falls is no reason at all');
  assert.equal(advise(attackingExposed(150, {}, 1), NORMAL, { gold: 60 }).reserve, false, 'nor is a lone rifleman worth a shield');
  const calm = advise(attackingExposed(150, { own: inside(8, 'turret') }), NORMAL, { gold: 60 });
  assert.equal(calm.reserve, false, 'and a defence that beats the wave needs no shield');
});

test('what the shield costs for this difficulty and what income can pay decide whether gold is kept', () => {
  const imminent = (overrides: Partial<ShieldSituation>) => attackingExposed(150, overrides);
  // 200 gold is enough for a cheap shield and short of an expensive one, with no income to close the gap.
  assert.equal(advise(imminent({ goldCost: 198, income: 0 }), NORMAL, { gold: 200 }).reserve, true);
  assert.equal(advise(imminent({ goldCost: 253, income: 0 }), NORMAL, { gold: 200 }).reserve, false, 'a gap that nothing closes is not held for');
  assert.equal(advise(imminent({ goldCost: 253, income: 40 }), NORMAL, { gold: 200 }).reserve, true, 'but with income it is');
  // A gap the income cannot close within the longest reservation is not worth stopping production for.
  assert.equal(advise(imminent({ income: 5 }), NORMAL, { gold: 60 }).reserve, false);
});

test('the AI holds gold for at most eight seconds, and then not again for ten', () => {
  const imminent = attackingExposed(150);
  const memory = createShieldMemory();
  const at = (ms: number, gold = 230) => advise(imminent, NORMAL, { gold, nowMs: ms }, memory);

  assert.equal(at(0).reserve, true, 'the gold is in hand and the shield is a second or two away: keep it');
  assert.equal(at(0).activate, false);
  assert.equal(at(7000).reserve, true, 'still inside its eight seconds');
  assert.equal(at(8001).reserve, false, 'but not for longer than eight');
  assert.equal(at(8001 + RESERVE_BAN_SECONDS * 1000 - 1).reserve, false, 'and not again during the ban');
  assert.equal(at(8001 + RESERVE_BAN_SECONDS * 1000 + 1).reserve, true, 'only after it');
  assert.equal(RESERVE_MAX_SECONDS, 8);
  assert.equal(RESERVE_BAN_SECONDS, 10);
  const calm = advise(situation({ income: 20 }), NORMAL, { gold: 180 }, createShieldMemory());
  assert.equal(calm.reserve, false, 'nothing is held back without a credible threat');
});

test('a reservation outlasts one doubtful decision and no more, at every level', () => {
  assert.equal(RESERVE_DOUBT_SECONDS, 0, 'no grace period: the next decision ends it');
  const imminent = attackingExposed(150);
  const dip = attackingExposed(50000); // the estimate loses its footing: nothing is predicted to reach the dome
  for (const [name, params] of [['normal', NORMAL], ['hard', HARD]] as const) {
    const memory = createShieldMemory();
    const at = (s: ShieldSituation, ms: number) => advise(s, params, { gold: 100, nowMs: ms }, memory);
    assert.equal(at(imminent, 0).reserve, true, name);
    assert.equal(at(dip, 700).reserve, true, `${name}: the first doubtful decision still holds the gold`);
    assert.equal(at(dip, 700 + 1).reserve, false, `${name}: the next one lets it go, whatever the pace`);
    assert.equal(memory.reserveStartedMs, undefined, name);
    assert.equal(memory.reserveBannedUntilMs, 0, `${name}: letting go for doubt is not a ban`);
    // The doubt is about consecutive decisions: a plan that comes back gives the next dip its one decision again.
    const again = createShieldMemory();
    const ping = (s: ShieldSituation, ms: number) => advise(s, params, { gold: 100, nowMs: ms }, again);
    assert.equal(ping(imminent, 0).reserve, true, name);
    assert.equal(ping(dip, 1000).reserve, true, name);
    assert.equal(ping(imminent, 2000).reserve, true, `${name}: the plan is back`);
    assert.equal(ping(dip, 3000).reserve, true, `${name}: and a new dip gets its one decision`);
    assert.equal(ping(dip, 4000).reserve, false, name);
  }
  // Easy has no estimate, only a plainly dangerous wave to hold gold for: the same single decision applies.
  const dangerous = situation({ hostile: wave(14, 38), income: 20 });
  const trickle = situation({ hostile: wave(4, 38), income: 20 });
  const easy = createShieldMemory();
  const atEasy = (s: ShieldSituation, ms: number) => advise(s, EASY, { gold: 190, nowMs: ms }, easy);
  assert.equal(atEasy(dangerous, 0).reserve, true);
  assert.equal(atEasy(trickle, 1000).reserve, true, 'easy: one doubtful decision still holds');
  assert.equal(atEasy(trickle, 2000).reserve, false, 'easy: the next lets go');
});

test('a plan that keeps flickering does not hold gold past the cap, and each hold is bounded by it and the ban', () => {
  const imminent = attackingExposed(150);
  const dip = attackingExposed(50000);
  const memory = createShieldMemory();
  const held: number[] = [];
  // A decision every 350 ms for half a minute, the plan alternating between worthwhile and not.
  for (let ms = 0, tick = 0; ms <= 30000; ms += 350, tick++) {
    const verdict = advise(tick % 2 === 0 ? imminent : dip, NORMAL, { gold: 100, nowMs: ms }, memory);
    if (verdict.reserve) held.push(ms);
  }
  // Holds are runs of consecutive decisions; none lasts longer than the cap, and two are at least the ban apart.
  const runs: Array<[number, number]> = [];
  for (const ms of held) {
    const last = runs[runs.length - 1];
    if (last && ms - last[1] <= 350) last[1] = ms;
    else runs.push([ms, ms]);
  }
  assert.ok(runs.length >= 1);
  for (const [from, to] of runs) assert.ok(to - from <= RESERVE_MAX_SECONDS * 1000, `a hold lasted ${(to - from) / 1000} s`);
  for (let index = 1; index < runs.length; index++) {
    assert.ok(runs[index][0] - runs[index - 1][1] >= RESERVE_BAN_SECONDS * 1000, 'not again during the ban');
  }
});

test('a reservation ends when the threat clearly ends, or the CP is gone, or nothing is coming', () => {
  const imminent = attackingExposed(150);
  const standing = (after: ShieldSituation, state: Partial<AiState> = {}) => {
    const memory = createShieldMemory();
    assert.equal(advise(imminent, NORMAL, { gold: 100, nowMs: 0 }, memory).reserve, true);
    return advise(after, NORMAL, { gold: 100, nowMs: 500, ...state }, memory);
  };
  assert.equal(standing(attackingExposed(50000, { own: inside(10, 'turret') })).reserve, false, 'the force at the base now clearly beats the wave');
  assert.equal(standing(situation()).reserve, false, 'no hostile units left');
  assert.equal(standing(attackingExposed(50000, { hostile: wave(12, 200) })).reserve, false, 'the wave has gone far away');
  assert.equal(standing(imminent, { points: 5 }).reserve, false, 'CP cannot be made by waiting');
  assert.equal(standing(imminent, { available: false }).reserve, false, 'the shield is up or cooling down');
  assert.equal(standing(imminent).reserve, true, 'while none of that is so, it stands');
});

test('CP is kept for the shield when a credible threat is near and the cost is within reach', () => {
  const coming = situation({ hostile: wave(12, 50) });
  assert.equal(advise(coming, NORMAL, { points: 12 }).preserveCp, true);
  assert.equal(advise(coming, NORMAL, { points: 14 - CP_PRESERVE_MARGIN }).preserveCp, true);
  assert.equal(advise(coming, NORMAL, { points: 14 - CP_PRESERVE_MARGIN - 1 }).preserveCp, false, 'too far from 14 to count on');
  assert.equal(advise(situation(), NORMAL, { points: 12 }).preserveCp, false, 'no threat, normal priorities');
  assert.equal(advise(coming, NORMAL, { points: 12, available: false }).preserveCp, false, 'nothing to keep it for while the shield is up');
});

test('easy sees an obvious wave without waiting for the Nexus to be hurt, and holds gold only when it is plainly dangerous', () => {
  const obvious = advise(situation({ hostile: wave(14, 24) }), EASY);
  assert.equal(obvious.activate, true);
  assert.equal(advise(situation({ hostile: wave(1, 24) }), EASY).activate, false, 'a trickle is not worth it');
  const dangerous = advise(situation({ hostile: wave(14, 38), income: 20 }), EASY, { gold: 190 });
  assert.equal(dangerous.reserve, true);
  assert.equal(advise(situation({ hostile: wave(4, 38), income: 20 }), EASY, { gold: 190 }).reserve, false);
});

test('hard reads arrival to the second-fraction and counts the income of the wait; normal rounds arrival up and counts gold in hand', () => {
  // Same wave and barracks, only the income differs between what each level takes into account.
  const barracks = [{ x: 4, z: NEXUS.z + 10 }, { x: -4, z: NEXUS.z + 10 }];
  const wavePressing = situation({ hostile: wave(4, 50), idleBarracks: barracks, income: 20, own: inside(1, 'rifleman') });
  const rows: string[] = [];
  let differing = 0;
  let cases = 0;
  for (const distance of [34, 38, 42, 46, 50, 54, 58]) {
    for (const gold of [0, 60, 120, 180, 240]) {
      const s = situation({ ...wavePressing, hostile: wave(4, distance) });
      const normal = advise(s, NORMAL, { gold });
      const hard = advise(s, HARD, { gold });
      cases++;
      if (normal.activate !== hard.activate || normal.reserve !== hard.reserve) {
        differing++;
        rows.push(`${distance}/${gold}: normal ${JSON.stringify(normal)} hard ${JSON.stringify(hard)}`);
      }
    }
  }
  assert.ok(differing > 0, 'the two levels judge some situations differently');
  assert.ok(differing < cases, 'and most of the time they agree: the shield is the same for both');
  assert.equal(HARD.predictInfiltration, true);
  assert.equal(NORMAL.predictInfiltration, false);
  assert.equal(HARD.arrivalResolutionSeconds, 0);
  assert.equal(NORMAL.arrivalResolutionSeconds, 1);
});

test('difficulty changes how the AI judges, never what the shield is', () => {
  for (const level of ['easy', 'normal', 'hard'] as const) {
    const params = getEnemyAiProfile(level).shield;
    assert.ok(params.emergencyRatio > 0 && params.emergencyRatio < 0.5);
  }
  assert.equal(HARD.gridSeconds < NORMAL.gridSeconds, true, 'hard compares finer start times');
  assert.equal(HARD.minBenefit < NORMAL.minBenefit, true, 'and spots favourable moments earlier');
});

// --- the strength estimate against real fights ---------------------------------------------------------------

type Group = { rifleman: number; tank: number; turret: number };

function strengthOf(group: Group): number {
  const units: ShieldUnit[] = [
    ...Array.from({ length: group.rifleman }, () => ({ x: 0, z: 0, ...stat('rifleman') })),
    ...Array.from({ length: group.tank }, () => ({ x: 0, z: 0, ...stat('tank') })),
    ...Array.from({ length: group.turret }, () => ({ x: 0, z: 0, ...TURRET }))
  ];
  return combatStrength(units);
}

const countOf = (group: Group) => group.rifleman + group.tank + group.turret;
const healthOf = (group: Group) => group.rifleman * 100 + group.tank * 380 + group.turret * 380;

/** Plays the fight out in the real simulation: attackers walk in from the north, defenders wait; true when the defenders win. */
function defendersWin(attackers: Group, defenders: Group, seed: number): boolean {
  const rng = seededRng(seed);
  const simulation = new BattleSimulation({ enemyBaseIncome: 0 });
  const world = simulation.world;
  const soldier = (faction: 'player' | 'enemy', kind: 'rifleman' | 'tank', z: number) => {
    const definition = SOLDIER_PRODUCTION[kind];
    createSoldier(world, faction, { x: (rng() - 0.5) * 16, y: 0, z: z + (rng() - 0.5) * 6 }, definition.speed, definition.range, definition.health, kind);
  };
  for (let i = 0; i < attackers.rifleman; i++) soldier('enemy', 'rifleman', 12);
  for (let i = 0; i < attackers.tank; i++) soldier('enemy', 'tank', 12);
  for (let i = 0; i < defenders.rifleman; i++) soldier('player', 'rifleman', 48);
  for (let i = 0; i < defenders.tank; i++) soldier('player', 'tank', 48);
  for (let i = 0; i < defenders.turret; i++) {
    createBuildableStructure(world, 'player', 'turret', { x: -9 + (18 / Math.max(1, defenders.turret)) * (i + 0.5), y: 0, z: 50 });
  }
  const alive = (faction: 'player' | 'enemy') => {
    let health = 0;
    let units = 0;
    for (const entity of world.query(COMPONENTS.faction, COMPONENTS.health, COMPONENTS.targetable)) {
      if (world.getComponent(entity, COMPONENTS.faction) !== faction || entity === simulation.playerBase || entity === simulation.enemyBase) continue;
      const current = world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
      if (current > 0) {
        health += current;
        units++;
      }
    }
    return { health, units };
  };
  for (let step = 0; step < 30 * 50; step++) {
    simulation.advance(1 / 30);
    if (alive('enemy').units === 0 || alive('player').units === 0) break;
  }
  const attackersLeft = alive('enemy');
  const defendersLeft = alive('player');
  if (attackersLeft.units === 0 && defendersLeft.units > 0) return true;
  if (defendersLeft.units === 0 && attackersLeft.units > 0) return false;
  return defendersLeft.health >= attackersLeft.health;
}

test('the strength estimate (damage per second times health) predicts real fights between riflemen, tanks and turrets', () => {
  const rng = seededRng(4242);
  const pick = (max: number) => Math.floor(rng() * (max + 1));
  const rows: { attackers: Group; defenders: Group; won: boolean }[] = [];
  for (let i = 0; rows.length < 48; i++) {
    const attackers = { rifleman: pick(10), tank: pick(4), turret: 0 };
    const defenders = { rifleman: pick(10), tank: pick(4), turret: pick(5) };
    if (countOf(attackers) === 0 || countOf(defenders) === 0) continue;
    rows.push({ attackers, defenders, won: defendersWin(attackers, defenders, i + 1) });
  }
  const accuracy = (predict: (row: (typeof rows)[number]) => boolean, only = (_row: (typeof rows)[number]) => true) => {
    const chosen = rows.filter(only);
    return chosen.filter((row) => predict(row) === row.won).length / Math.max(1, chosen.length);
  };
  const byStrength = (row: (typeof rows)[number]) => strengthOf(row.defenders) > strengthOf(row.attackers);
  const byHealth = (row: (typeof rows)[number]) => healthOf(row.defenders) > healthOf(row.attackers);
  const byCount = (row: (typeof rows)[number]) => countOf(row.defenders) > countOf(row.attackers);
  const clear = (row: (typeof rows)[number]) => {
    const ratio = strengthOf(row.defenders) / strengthOf(row.attackers);
    return ratio >= 1.5 || ratio <= 1 / 1.5;
  };

  const overall = accuracy(byStrength);
  assert.ok(overall >= 0.85, `strength estimate accuracy ${overall.toFixed(2)}`);
  assert.ok(accuracy(byStrength, clear) >= 0.95, `when one side is clearly ahead: ${accuracy(byStrength, clear).toFixed(2)}`);
  assert.ok(overall > accuracy(byCount) + 0.05, `it beats counting units (${accuracy(byCount).toFixed(2)})`);
  assert.ok(overall >= accuracy(byHealth) - 0.05, `and is no worse than health alone (${accuracy(byHealth).toFixed(2)})`);

  // Calibration: the more it favours a side, the more reliably that side wins.
  const strong = rows.filter((row) => strengthOf(row.defenders) / strengthOf(row.attackers) >= 1.25);
  const weak = rows.filter((row) => strengthOf(row.defenders) / strengthOf(row.attackers) <= 0.8);
  assert.ok(strong.length > 0 && weak.length > 0);
  assert.ok(strong.filter((row) => row.won).length / strong.length >= 0.85, 'a defence rated 1.25 or better holds');
  assert.ok(weak.filter((row) => row.won).length / weak.length <= 0.25, 'a defence rated 0.8 or worse falls');
});
