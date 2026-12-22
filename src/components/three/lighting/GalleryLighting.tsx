"use client";

import { useEffect, useMemo } from "react";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import {
  GALLERY_LIGHTING,
  forQuality,
  type LightingQuality,
  type SpotDef,
} from "./lightingConfig";

function makeSpot(def: SpotDef) {
  const spot = new THREE.SpotLight(
    def.color,
    def.intensity,
    0,
    def.angle,
    def.softness,
    2,
  );
  spot.name = def.name;
  spot.position.set(...def.position);
  spot.target.position.set(...def.target);
  return spot;
}

/**
 * The website's share of the gallery lighting: soft fill, the skylight sun
 * (the only real-time shadow), spots for paintings Blender's lights cannot
 * reach, and spots above each display. Lights exported from Blender are
 * calibrated in `prepareImportedLighting`.
 */
export default function GalleryLighting({ quality }: { quality: LightingQuality }) {
  const { fill, skylight, paintingSpots, exhibitSpots } = GALLERY_LIGHTING;
  const level = GALLERY_LIGHTING.quality[quality];

  const sun = useMemo(() => {
    const light = new THREE.DirectionalLight(skylight.color, skylight.intensity);
    light.position.set(...skylight.position);
    light.target.position.set(...skylight.target);
    light.castShadow = true;
    const shadow = light.shadow;
    shadow.mapSize.set(level.shadowMapSize, level.shadowMapSize);
    const camera = shadow.camera;
    camera.left = -skylight.shadowExtent.x;
    camera.right = skylight.shadowExtent.x;
    camera.top = skylight.shadowExtent.z;
    camera.bottom = -skylight.shadowExtent.z;
    camera.near = 1;
    camera.far = 40;
    shadow.bias = skylight.shadowBias;
    shadow.normalBias = skylight.shadowNormalBias;
    shadow.radius = skylight.shadowRadius;
    shadow.intensity = skylight.shadowStrength;
    return light;
  }, [level.shadowMapSize, skylight]);

  const spots = useMemo(
    () =>
      [...forQuality(paintingSpots, quality), ...forQuality(exhibitSpots, quality)].map(
        makeSpot,
      ),
    [exhibitSpots, paintingSpots, quality],
  );

  useEffect(
    () => () => {
      sun.shadow.dispose();
      sun.dispose();
      spots.forEach((spot) => spot.dispose());
    },
    [spots, sun],
  );

  return (
    <>
      <hemisphereLight args={[fill.sky, fill.ground, fill.intensity]} />
      <primitive object={sun} />
      <primitive object={sun.target} />
      {spots.map((spot) => (
        <group key={spot.name}>
          <primitive object={spot} />
          <primitive object={spot.target} />
        </group>
      ))}
    </>
  );
}

/**
 * Soft shadows where pedestals meet the floor, computed once after the room
 * loads. Kept outside the room group, so collision and exhibit picking never
 * see them. (Coloured pools are added to the floor's material instead; see
 * colourPools.ts.)
 */
export function FloorFinish({ quality }: { quality: LightingQuality }) {
  const { contactShadows } = GALLERY_LIGHTING;
  const level = GALLERY_LIGHTING.quality[quality];
  return (
    <>
      {contactShadows.areas.map((area) => (
        <ContactShadows
          key={area.name}
          position={[area.center[0], 0.006, area.center[1]]}
          scale={area.size}
          resolution={level.contactShadowResolution}
          far={contactShadows.height}
          blur={contactShadows.blur}
          opacity={contactShadows.opacity}
          frames={1}
          color="#2a241c"
        />
      ))}
    </>
  );
}

/**
 * Calibrates what the GLB brings in, on the gallery's own clone: one
 * documented scale for every Blender light, a warm colour, soft spot edges,
 * aim points from the configuration, and simple glass where configured.
 */
export function prepareImportedLighting(
  root: THREE.Object3D,
  quality: LightingQuality,
) {
  const { blender } = GALLERY_LIGHTING;
  const level = GALLERY_LIGHTING.quality[quality];
  const warm = new THREE.Color(blender.color);
  const spots: THREE.SpotLight[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Light) {
      const original =
        (node.userData.azaniaExportedIntensity as number | undefined) ??
        node.intensity;
      node.userData.azaniaExportedIntensity = original;
      const factor = blender.perLight[node.name] ?? 1;
      node.intensity = original * blender.intensityScale * factor;
      // Hidden lights are skipped by the renderer entirely.
      node.visible =
        factor > 0 &&
        !(quality === "mobile" && blender.mobileOff.includes(node.name));
      node.color.copy(warm);
      node.castShadow = false;
      if (node instanceof THREE.SpotLight) {
        node.penumbra = blender.spotSoftness;
        spots.push(node);
      }
    }
    if (level.glass === "transparent" && node instanceof THREE.Mesh) {
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach((material, index) => {
        if (
          !(material instanceof THREE.MeshPhysicalMaterial) ||
          material.transmission <= 0
        )
          return;
        const glass = new THREE.MeshStandardMaterial({
          name: material.name,
          color: material.color,
          roughness: material.roughness,
          metalness: 0,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        });
        material.dispose();
        if (Array.isArray(node.material)) node.material[index] = glass;
        else node.material = glass;
      });
    }
  });

  // Cloning a spot light detaches its target (Three.js keeps it out of the
  // scene graph), which would leave every spot aimed at the room's origin.
  // Re-attach each target at the root: at its configured aim point, or along
  // the direction exported from Blender.
  root.updateMatrixWorld(true);
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (const spot of spots) {
    const aim = blender.aims[spot.name];
    if (aim) {
      spot.target.position.set(...aim);
    } else {
      spot.getWorldPosition(position);
      spot.getWorldDirection(direction); // +Z of the light; glTF lights shine along -Z
      spot.target.position.copy(position).addScaledVector(direction, -1);
    }
    root.add(spot.target);
  }
}
