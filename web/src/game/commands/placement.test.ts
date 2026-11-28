import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialBattle, createStructure } from '../ecs/initialBattle.ts';
import type { Faction, Position } from '../ecs/components.ts';
import { validatePlacement } from './placement.ts';

const at = (x: number, z: number): Position => ({ x, y: 0, z });

function emptyBattle() {
  return createInitialBattle();
}

test('the player builds anywhere inside its zone, borders included', () => {
  const { world } = emptyBattle();
  for (const position of [at(0, 73), at(0, 5), at(53, 40), at(-53, 40)]) {
    assert.deepEqual(validatePlacement(world, 'player', position, 'generator'), { ok: true }, JSON.stringify(position));
  }
});

test('the player cannot build outside its zone', () => {
  const { world } = emptyBattle();
  for (const position of [at(0, 4), at(0, 74), at(54, 40), at(0, -40)]) {
    assert.deepEqual(validatePlacement(world, 'player', position, 'generator'), { ok: false, reason: 'outside-zone' }, JSON.stringify(position));
  }
});

test('the enemy zone mirrors the player zone', () => {
  const { world } = emptyBattle();
  for (const position of [at(0, -73), at(0, -5), at(53, -40), at(-53, -40)]) {
    assert.deepEqual(validatePlacement(world, 'enemy', position, 'generator'), { ok: true }, JSON.stringify(position));
  }
  for (const position of [at(0, -4), at(0, -74), at(54, -40), at(0, 40)]) {
    assert.deepEqual(validatePlacement(world, 'enemy', position, 'generator'), { ok: false, reason: 'outside-zone' }, JSON.stringify(position));
  }
});

for (const faction of ['player', 'enemy'] as const satisfies readonly Faction[]) {
  const z = faction === 'player' ? 40 : -40;
  test(`an own structure keeps ${faction} generators 3.2 away (turret + generator footprints + clearance)`, () => {
    const { world } = emptyBattle();
    createStructure(world, faction, at(0, z), 380, 'turret');
    assert.deepEqual(validatePlacement(world, faction, at(3.19, z), 'generator'), { ok: false, reason: 'too-close' });
    assert.deepEqual(validatePlacement(world, faction, at(3.21, z), 'generator'), { ok: true });
  });
}

test('an enemy structure does not block a build', () => {
  const { world } = emptyBattle();
  createStructure(world, 'enemy', at(0, 40), 380, 'turret');
  assert.deepEqual(validatePlacement(world, 'player', at(1, 40), 'generator'), { ok: true });
});

test('the own Nexus blocks a build next to it', () => {
  const { world } = emptyBattle();
  assert.deepEqual(validatePlacement(world, 'player', at(2, 60), 'generator'), { ok: false, reason: 'too-close' });
  assert.deepEqual(validatePlacement(world, 'enemy', at(2, -60), 'generator'), { ok: false, reason: 'too-close' });
});

test('the zone is checked before the distance', () => {
  const { world } = emptyBattle();
  createStructure(world, 'player', at(0, 4), 380, 'turret');
  assert.deepEqual(validatePlacement(world, 'player', at(0, 3), 'generator'), { ok: false, reason: 'outside-zone' });
});

test('two generators can sit three units apart, where their footprints do not touch', () => {
  const { world } = emptyBattle();
  createStructure(world, 'player', at(0, 40), 380, 'generator');
  assert.deepEqual(validatePlacement(world, 'player', at(2, 40), 'generator'), { ok: false, reason: 'too-close' });
  assert.deepEqual(validatePlacement(world, 'player', at(3, 40), 'generator'), { ok: true });
  assert.deepEqual(validatePlacement(world, 'player', at(3, 43), 'generator'), { ok: true });
});

test('the footprint of the kind being placed counts: a barracks needs more room than a generator', () => {
  const { world } = emptyBattle();
  createStructure(world, 'player', at(0, 40), 380, 'generator');
  assert.deepEqual(validatePlacement(world, 'player', at(3, 40), 'generator'), { ok: true });
  assert.deepEqual(validatePlacement(world, 'player', at(3, 40), 'barracks'), { ok: false, reason: 'too-close' });
  assert.deepEqual(validatePlacement(world, 'player', at(4, 40), 'barracks'), { ok: true });
});

test('a diagonal neighbour is fine as long as one axis keeps the footprints apart', () => {
  const { world } = emptyBattle();
  createStructure(world, 'player', at(0, 40), 380, 'generator');
  assert.deepEqual(validatePlacement(world, 'player', at(2, 43), 'generator'), { ok: true });
});
