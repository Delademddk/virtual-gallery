import * as THREE from "three";
import { GALLERY_LIGHTING } from "./lightingConfig";

/**
 * Coloured pools of light around selected pedestals, and the pedestals'
 * matte warm-white paint. See `colourPools` and `pedestals` in
 * lightingConfig.ts.
 *
 * A real coloured spot light would also tint the artifacts and is evaluated
 * on every surface in the room. These pools are added only to the floor,
 * walls, baseboards and pedestals, as soft-edged light from above: the floor
 * gets the full colour, vertical faces a gentler spill, fading out by the
 * pool's `height`. Artifacts never receive them.
 */

const PEDESTAL = /^Cube(00[0-7])?$/;

function poolUniforms() {
  const { items } = GALLERY_LIGHTING.colourPools;
  return {
    azPool: {
      value: items.map(
        (item) =>
          new THREE.Vector4(item.center[0], item.center[1], item.radius, item.intensity),
      ),
    },
    azPoolColor: {
      value: items.map((item) => new THREE.Color(item.color)),
    },
    azPoolHeight: { value: items.map((item) => item.height) },
  };
}

export type PoolUniforms = ReturnType<typeof poolUniforms>;

function addPools(material: THREE.MeshStandardMaterial, uniforms: PoolUniforms) {
  const { items, edge, sideSpill } = GALLERY_LIGHTING.colourPools;
  const count = items.length;
  if (!count) return;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAzWorld;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvAzWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vAzWorld;
uniform vec4 azPool[${count}];
uniform vec3 azPoolColor[${count}];
uniform float azPoolHeight[${count}];`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
{
  vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
  float facing = mix(${sideSpill.toFixed(3)}, 1.0, clamp(worldNormal.y, 0.0, 1.0));
  vec3 spill = vec3(0.0);
  for (int i = 0; i < ${count}; i++) {
    float d = length(vAzWorld.xz - azPool[i].xy) / azPool[i].z;
    float fall = 1.0 - smoothstep(${edge.toFixed(3)}, 1.0, d);
    fall *= fall;
    float rise = 1.0 - smoothstep(0.0, azPoolHeight[i], vAzWorld.y);
    spill += azPoolColor[i] * azPool[i].w * fall * rise;
  }
  reflectedLight.directDiffuse += diffuseColor.rgb * spill * facing;
}`,
      );
  };
  material.customProgramCacheKey = () => `azania-pools-${count}`;
  material.needsUpdate = true;
}

/**
 * Paints pedestals and adds colour pools to the room's lower surfaces. Every
 * material shares one set of uniforms, so changing a pool's colour (the
 * animated accent prototype) updates the whole room at once. Returns them.
 */
export function applyColourPools(root: THREE.Object3D) {
  const { surfaces, surfaceMaterials } = GALLERY_LIGHTING.colourPools;
  const { pedestals } = GALLERY_LIGHTING;
  const uniforms = poolUniforms();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    const byName = surfaces.test(node.name);
    for (const material of list) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      const pedestal =
        PEDESTAL.test(node.name) || surfaceMaterials.includes(material.name);
      if (!byName && !pedestal) continue;
      if (pedestal) {
        material.color.set(pedestals.color);
        material.metalness = 0;
        material.roughness = pedestals.roughness;
        material.map = null;
      }
      addPools(material, uniforms);
    }
  });
  return uniforms;
}
