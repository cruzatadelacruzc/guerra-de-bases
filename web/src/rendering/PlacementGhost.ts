import * as THREE from 'three';
import type { BuildableStructureKind } from '../game/definitions/structures.ts';
import type { Position } from '../game/ecs/components.ts';
import { STRUCTURE_HALF_EXTENT } from '../game/definitions/structures.ts';
import { disposeObjectResources, instantiateBuildingMesh } from './battlefieldMeshes.ts';

/**
 * Player build zone: own half of the 110 x 150 terrain, from just behind the
 * center line up to 2 units short of the side and back edges (exclusive bounds).
 */
export const BUILD_ZONE = Object.freeze({ minZ: 5, maxZ: 73, maxAbsX: 53 });

const HIDDEN_Y = -100;
const VALID_COLOR = 0x22d3ee;
const BLOCKED_COLOR = 0xfb7185;
/** Just above the ground so the footprint never z-fights with it. */
const FOOTPRINT_HEIGHT = 0.05;

/** Owns the translucent building that follows the pointer while placing, and releases it. */
export class PlacementGhost {
  private ghost: THREE.Group | null = null;
  private footprint: THREE.MeshBasicMaterial | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly terrain: THREE.Object3D
  ) {}

  get visual(): THREE.Object3D | null {
    return this.ghost;
  }

  show(kind: BuildableStructureKind): void {
    this.hide();
    const ghost = instantiateBuildingMesh(kind, true);
    ghost.position.set(0, HIDDEN_Y, 0);
    // The ground the structure will take, so the player sees how much room it needs.
    const side = STRUCTURE_HALF_EXTENT[kind] * 2;
    const footprint = new THREE.MeshBasicMaterial({
      color: VALID_COLOR,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(side, side), footprint);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = FOOTPRINT_HEIGHT;
    ghost.add(plane);
    this.footprint = footprint;
    this.scene.add(ghost);
    this.ghost = ghost;
  }

  /** Tints the footprint: cyan where the structure fits, red where something is in the way. */
  setValid(valid: boolean): void {
    this.footprint?.color.setHex(valid ? VALID_COLOR : BLOCKED_COLOR);
  }

  placementAt(
    raycaster: THREE.Raycaster,
    camera: THREE.Camera,
    pointer: THREE.Vector2
  ): Position | undefined {
    raycaster.setFromCamera(pointer, camera);
    const point = raycaster.intersectObject(this.terrain)[0]?.point;
    if (!point
      || point.z <= BUILD_ZONE.minZ
      || point.z >= BUILD_ZONE.maxZ
      || Math.abs(point.x) >= BUILD_ZONE.maxAbsX) return undefined;
    return { x: Math.round(point.x), y: 0, z: Math.round(point.z) };
  }

  track(position: Readonly<Position> | undefined): void {
    if (!this.ghost) return;
    if (position) this.ghost.position.set(position.x, position.y, position.z);
    else this.ghost.position.set(0, HIDDEN_Y, 0);
  }

  hide(): void {
    if (!this.ghost) return;
    this.scene.remove(this.ghost);
    disposeObjectResources(this.ghost);
    this.ghost = null;
    this.footprint = null;
  }

  dispose(): void {
    this.hide();
  }
}
