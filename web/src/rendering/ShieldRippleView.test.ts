import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SHIELD_RIPPLE_POOL_SIZE, ShieldRippleView } from './ShieldRippleView.ts';
import { SHIELD_COLORS } from './shieldStyle.ts';

const CENTRE = { x: 0, z: 60 };

function setup() {
  const scene = new THREE.Scene();
  const view = new ShieldRippleView(scene);
  const ripples = scene.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  return { scene, view, ripples };
}

test('the pool is fixed, hidden and shares one geometry', () => {
  const { ripples, view } = setup();
  assert.equal(ripples.length, SHIELD_RIPPLE_POOL_SIZE);
  assert.equal(SHIELD_RIPPLE_POOL_SIZE, 8);
  assert.ok(ripples.every((mesh) => !mesh.visible));
  assert.equal(new Set(ripples.map((mesh) => mesh.geometry)).size, 1);
  assert.equal(view.activeCount, 0);
});

test('a ripple appears on the dome surface, faces the dome centre, takes the faction colour and fades out', () => {
  const { ripples, view } = setup();
  view.spawn({ x: 0, y: 6, z: 60 - 10.39 }, CENTRE, 'enemy');
  const ripple = ripples.find((mesh) => mesh.visible);
  assert.ok(ripple);
  assert.deepEqual(ripple.position.toArray(), [0, 6, 60 - 10.39]);
  assert.ok(ripple.material instanceof THREE.MeshBasicMaterial);
  assert.equal(ripple.material.color.getHex(), SHIELD_COLORS.enemy);
  const opening = ripple.scale.x;
  const startOpacity = ripple.material.opacity;
  view.update(0.2);
  assert.ok(ripple.scale.x > opening, 'it opens');
  assert.ok(ripple.material.opacity < startOpacity, 'and fades');
  view.update(0.5);
  assert.equal(ripple.visible, false, 'then is gone');
  assert.equal(view.activeCount, 0);
});

test('past the pool size a new ripple reuses the oldest instead of allocating', () => {
  const { scene, ripples, view } = setup();
  for (let i = 0; i < SHIELD_RIPPLE_POOL_SIZE; i++) {
    view.spawn({ x: i, y: 5, z: 50 }, CENTRE, 'player');
    view.update(0.01);
  }
  assert.equal(view.activeCount, SHIELD_RIPPLE_POOL_SIZE);
  view.spawn({ x: 99, y: 5, z: 50 }, CENTRE, 'player');
  assert.equal(scene.children.length, SHIELD_RIPPLE_POOL_SIZE, 'nothing new in the scene');
  assert.equal(view.activeCount, SHIELD_RIPPLE_POOL_SIZE);
  assert.equal(ripples.filter((mesh) => mesh.position.x === 0).length, 0, 'the oldest was the one reused');
  assert.equal(ripples.filter((mesh) => mesh.position.x === 99).length, 1);
});

test('dispose removes the ripples from the scene and frees their resources once', () => {
  const { scene, ripples, view } = setup();
  let geometryDisposals = 0;
  ripples[0].geometry.addEventListener('dispose', () => geometryDisposals++);
  const materialDisposals = ripples.map((mesh) => {
    let count = 0;
    (mesh.material as THREE.Material).addEventListener('dispose', () => count++);
    return () => count;
  });
  view.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(geometryDisposals, 1);
  assert.ok(materialDisposals.every((count) => count() === 1));
});
