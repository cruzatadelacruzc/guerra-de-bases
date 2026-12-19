import * as THREE from 'three';
import type { Faction } from '../game/ecs/components.ts';
import type { DomePoint } from '../game/shieldGeometry.ts';
import { SHIELD_COLORS } from './shieldStyle.ts';

/** Ripples that can be alive at once; a new one past this reuses the oldest. */
export const SHIELD_RIPPLE_POOL_SIZE = 8;
const LIFETIME_SECONDS = 0.45;
const START_RADIUS = 0.8;
const END_RADIUS = 3.2;
const PEAK_OPACITY = 0.9;

interface Ripple {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  age: number;
  active: boolean;
}

/**
 * The energy ripple a shield shows where it stopped something: a ring that opens and fades on the dome
 * surface. A fixed pool of reusable meshes sharing one geometry; nothing is created or collected while
 * playing, and with no ripple alive an update does no work. It only draws what the domain reported.
 */
export class ShieldRippleView {
  readonly #scene: THREE.Scene;
  readonly #geometry = new THREE.RingGeometry(0.72, 1, 24);
  readonly #ripples: Ripple[] = [];
  #active = 0;

  constructor(scene: THREE.Scene) {
    this.#scene = scene;
    for (let i = 0; i < SHIELD_RIPPLE_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: SHIELD_COLORS.player,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(this.#geometry, material);
      mesh.name = `shield-ripple-${i}`;
      mesh.visible = false;
      scene.add(mesh);
      this.#ripples.push({ mesh, material, age: 0, active: false });
    }
  }

  get activeCount(): number {
    return this.#active;
  }

  /** A ripple at `point` on the dome around `centre`, facing the dome's centre, in the colour of `faction`. */
  spawn(point: Readonly<DomePoint>, centre: Readonly<{ x: number; z: number }>, faction: Faction): void {
    let ripple = this.#ripples.find((candidate) => !candidate.active);
    if (!ripple) {
      // Full: reuse the one closest to fading out.
      ripple = this.#ripples.reduce((oldest, candidate) => (candidate.age > oldest.age ? candidate : oldest));
    } else {
      this.#active++;
    }
    ripple.active = true;
    ripple.age = 0;
    ripple.material.color.setHex(SHIELD_COLORS[faction]);
    ripple.mesh.position.set(point.x, point.y, point.z);
    ripple.mesh.lookAt(centre.x, 0, centre.z);
    ripple.mesh.scale.setScalar(START_RADIUS);
    ripple.material.opacity = PEAK_OPACITY;
    ripple.mesh.visible = true;
  }

  update(deltaSeconds: number): void {
    if (this.#active === 0) return;
    for (const ripple of this.#ripples) {
      if (!ripple.active) continue;
      ripple.age += deltaSeconds;
      const progress = ripple.age / LIFETIME_SECONDS;
      if (progress >= 1) {
        ripple.active = false;
        ripple.mesh.visible = false;
        ripple.material.opacity = 0;
        this.#active--;
        continue;
      }
      ripple.mesh.scale.setScalar(START_RADIUS + (END_RADIUS - START_RADIUS) * (1 - (1 - progress) ** 2));
      ripple.material.opacity = PEAK_OPACITY * (1 - progress);
    }
  }

  dispose(): void {
    for (const ripple of this.#ripples) {
      this.#scene.remove(ripple.mesh);
      ripple.material.dispose();
    }
    this.#ripples.length = 0;
    this.#active = 0;
    this.#geometry.dispose();
  }
}
