import * as THREE from "three";
import { exhibits } from "@/src/data/exhibits";

/**
 * Finds the exhibits in the loaded gallery scene, so they can be hovered,
 * selected and shown in the exhibit viewer. Paintings carry
 * `userData.exhibitId` from GalleryExhibits; artifacts are matched by their
 * object names in the hosted model (see `node` in src/data/exhibits.ts).
 */
const objects = new Map<string, THREE.Object3D[]>();
let exhibitMeshes: THREE.Mesh[] = [];
let occluders: THREE.Mesh[] = [];
let highlighted: string | null = null;
const viewpoint = new THREE.Vector3(0, 1.65, 6);

/** The visitor's position, so the 3D viewer opens from the angle they saw. */
export function rememberViewpoint(position: THREE.Vector3) {
  viewpoint.copy(position);
}

// Glass can be seen through, so it never hides an exhibit.
const SEE_THROUGH = /glass/i;
const HIGHLIGHT = new THREE.Color("#d29b2b");

function registeredAncestor(node: THREE.Object3D) {
  for (let p = node.parent; p; p = p.parent)
    if (typeof p.userData.exhibitId === "string") return true;
  return false;
}

/** Scans the scene once it has loaded. Returns the ids found, in catalogue order. */
export function registerExhibits(root: THREE.Object3D): string[] {
  objects.clear();
  exhibitMeshes = [];
  occluders = [];
  root.traverse((node) => {
    if (typeof node.userData.exhibitId !== "string") {
      const match = exhibits.find(
        (item) => item.node && item.node.test(node.name),
      );
      if (match && !registeredAncestor(node))
        node.userData.exhibitId = match.id;
    }
    const id = node.userData.exhibitId;
    if (typeof id === "string" && !registeredAncestor(node)) {
      objects.set(id, [...(objects.get(id) ?? []), node]);
    }
  });
  // Every other surface in the room can hide an exhibit from view. This does
  // not depend on object names, which change between model exports.
  root.traverse((node) => {
    if (
      node instanceof THREE.Mesh &&
      !exhibitIdOf(node) &&
      !SEE_THROUGH.test(node.name) &&
      !SEE_THROUGH.test(node.parent?.name ?? "")
    )
      occluders.push(node);
  });
  for (const list of objects.values())
    for (const object of list)
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) exhibitMeshes.push(child);
      });
  return exhibits.map((item) => item.id).filter((id) => objects.has(id));
}

/** Meshes to raycast for hover/selection: exhibits plus surfaces that hide them. */
export function raycastTargets() {
  return [...exhibitMeshes, ...occluders];
}

export function exhibitIdOf(object: THREE.Object3D | null): string | null {
  for (let node = object; node; node = node.parent)
    if (typeof node.userData.exhibitId === "string")
      return node.userData.exhibitId;
  return null;
}

function eachMaterial(id: string, fn: (m: THREE.MeshStandardMaterial) => void) {
  for (const object of objects.get(id) ?? [])
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const material of list)
        if (material instanceof THREE.MeshStandardMaterial) fn(material);
    });
}

/** A subtle ochre glow on the hovered exhibit. Pass null to clear. */
export function setHighlight(id: string | null) {
  if (id === highlighted) return;
  if (highlighted)
    eachMaterial(highlighted, (material) => {
      const saved = material.userData.azaniaEmissive;
      if (!saved) return;
      material.emissive.copy(saved.color);
      material.emissiveIntensity = saved.intensity;
      delete material.userData.azaniaEmissive;
    });
  highlighted = id;
  if (id)
    eachMaterial(id, (material) => {
      material.userData.azaniaEmissive = {
        color: material.emissive.clone(),
        intensity: material.emissiveIntensity,
      };
      material.emissive.copy(HIGHLIGHT);
      material.emissiveIntensity = 0.28;
    });
}

/**
 * A copy of an artifact for the exhibit viewer, placed as it stands in the
 * room. Geometry and materials are shared with the gallery, so nothing is
 * downloaded again; the copy must not dispose them.
 */
export function cloneExhibit(id: string): THREE.Group | null {
  const list = objects.get(id);
  if (!list?.length) return null;
  setHighlight(null);
  const group = new THREE.Group();
  for (const object of list) {
    object.updateWorldMatrix(true, false);
    const copy = object.clone(true);
    object.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    copy.traverse((child) => {
      if (child instanceof THREE.Light) child.visible = false;
    });
    group.add(copy);
  }
  // Horizontal direction from the exhibit towards the visitor.
  const center = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  const toVisitor = viewpoint.clone().sub(center).setY(0);
  group.userData.viewDirection =
    toVisitor.lengthSq() > 1e-6 ? toVisitor.normalize().toArray() : [0, 0, 1];
  return group;
}

export function hasModel(id: string) {
  return objects.has(id) && exhibits.find((e) => e.id === id)?.kind === "artifact";
}
