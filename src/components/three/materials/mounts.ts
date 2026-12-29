import * as THREE from "three";

/**
 * Painting mounts: the square panels behind the paintings (`Cube.008`–`Cube.019`
 * in the model). They were exported without a material, so the loader showed
 * its default white rough metal, which read as grey or dark slate depending on
 * what it reflected. They get a deliberate matte warm finish instead.
 */
const MOUNT = /^Cube0(0[89]|1\d)$/;

/**
 * Boards removed from the room (9 Dec 2026), with their colliders:
 * - `Cube.010`, partition west face: a 25 cm slab whose front face covered
 *   the painting "Portrait of Queen Nzinga", so it showed as a blank board;
 * - `Cube.009`, partition east face: an empty board (it briefly carried a
 *   website introduction panel).
 * Three.js drops the dot from exported names ("Cube.009" → "Cube009").
 */
export const REMOVED_BOARDS = ["Cube009", "Cube010"];

/** Takes the removed boards out of the gallery's own copy of the model. */
export function removeBoards(root: THREE.Object3D) {
  const found: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (REMOVED_BOARDS.includes(node.name)) found.push(node);
  });
  for (const node of found) node.removeFromParent();
}

export const MOUNT_FINISH = {
  /** Slightly deeper than the walls, so each painting sits on a soft field. */
  color: "#e4dccd",
  roughness: 0.9,
};

export function applyMountFinish(root: THREE.Object3D) {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !MOUNT.test(node.name)) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      material.color.set(MOUNT_FINISH.color);
      material.metalness = 0;
      material.roughness = MOUNT_FINISH.roughness;
    }
  });
}
