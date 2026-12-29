import * as THREE from "three";

/**
 * Surface finishes for the artifacts in the hosted gallery model.
 *
 * Most artifacts are coloured by vertex colours and have no UV maps, so image
 * textures cannot be wrapped onto them. Each finish instead adds fine detail
 * in the shader, computed from the object's own position in metres: no UVs,
 * no stretching, no repeating tiles, no downloads, the same scale on every
 * object. Detail varies around the existing colour (it averages out to it),
 * and nothing bakes shadows or highlights into the surface.
 *
 * Status: applied to the collection, 9 Dec 2026, for team review. Colours
 * marked `interpretation` are artistic interpretations, not documented
 * appearances. Red is a MATERIAL colour here; coloured light is separate
 * (lighting/colourPools.ts) and never reaches the artifacts.
 */

type Vec3 = [number, number, number];

export type FinishKind = "wood" | "clay" | "metal" | "paint";

export type Finish = {
  kind: FinishKind;
  /** Size of the main surface features, in metres. */
  featureSize: number;
  /** 0–1: how far the colour varies around the original (keep small). */
  toneVariation: number;
  /** Roughness range; the shader varies within it. */
  roughness: [number, number];
  /** Metalness to set. Leave unset to keep the exported value. */
  metalness?: number;
  /** Strength of fine surface relief. 0 = none. */
  relief: number;
  /** Wood only: grain direction in the object's own axes. */
  grainAxis?: Vec3;
  /** Wood only: how much longer grain streaks are than wide. */
  grainStretch?: number;
};

/** The material library. Tune here; every artifact below refers to these. */
export const FINISHES = {
  /** Carved wood: subtle, visible grain along the length. */
  wood: { kind: "wood", featureSize: 0.045, toneVariation: 0.12, roughness: [0.58, 0.78], metalness: 0, relief: 0.16, grainAxis: [0, 1, 0], grainStretch: 14 },
  /** Dark, oiled wood (staffs, bases, board). */
  darkWood: { kind: "wood", featureSize: 0.035, toneVariation: 0.16, roughness: [0.45, 0.65], metalness: 0, relief: 0.12, grainAxis: [0, 1, 0], grainStretch: 12 },
  /** Dark wood with grain along the object's length (x). */
  darkWoodLong: { kind: "wood", featureSize: 0.035, toneVariation: 0.16, roughness: [0.45, 0.65], metalness: 0, relief: 0.12, grainAxis: [1, 0, 0], grainStretch: 12 },
  /** Dried gourd: very fine fibres, satin. */
  gourd: { kind: "wood", featureSize: 0.02, toneVariation: 0.07, roughness: [0.5, 0.66], metalness: 0, relief: 0.06, grainAxis: [0, 1, 0], grainStretch: 4 },
  /** Fired clay: fine grain, mostly matte. */
  clay: { kind: "clay", featureSize: 0.0055, toneVariation: 0.04, roughness: [0.7, 0.86], relief: 0.07 },
  /** Gold and brass: colour kept, soft variation of polish. */
  polishedMetal: { kind: "metal", featureSize: 0.06, toneVariation: 0.03, roughness: [0.33, 0.46], relief: 0 },
  /** Iron nails and blades: dull, slightly metallic. */
  iron: { kind: "metal", featureSize: 0.03, toneVariation: 0.06, roughness: [0.48, 0.68], metalness: 0.55, relief: 0 },
  /** Painted or pigmented details: gentle pigment variation, matte. */
  paint: { kind: "paint", featureSize: 0.03, toneVariation: 0.05, roughness: [0.62, 0.8], metalness: 0, relief: 0 },
} satisfies Record<string, Finish>;

type FinishName = keyof typeof FINISHES;

/** Red accent palette (material colours). */
export const RED_PALETTE = {
  terracotta: "#b5532f",
  brickRed: "#9a3b2c",
  oxblood: "#5c1f1e",
};

type ArtifactRule = {
  node: RegExp;
  /** Finish for the main material (and for brown/neutral parts). */
  base: FinishName;
  /**
   * Vertex-coloured models: classify each part by its stored colour (red,
   * white, yellow, grey) instead of applying `base` to everything.
   */
  classifyParts?: boolean;
  /** Finish for grey parts (e.g. nails); otherwise they are paint. */
  grey?: FinishName;
  /** Existing red parts become this palette colour (interpretation). */
  red?: keyof typeof RED_PALETTE;
  /** Finishes for specific exported materials, by name. */
  byMaterial?: Record<string, FinishName>;
  /** Colour for parts exported without a material, or with a placeholder. */
  replaceColor?: { color: string; materials: string[] };
  interpretation?: string;
};

export const ARTIFACT_RULES: ArtifactRule[] = [
  {
    node: /^drum_body\d*$/,
    base: "wood",
    replaceColor: { color: "#6b4a32", materials: [""] },
    interpretation: "Exported without a material; carved wood colour proposed.",
  },
  { node: /^zulu_pot$/, base: "clay" },
  {
    node: /^ancestor_figyre\d*$/,
    base: "wood",
    classifyParts: true,
    red: "oxblood",
    interpretation: "Coral collar band deepened to oxblood.",
  },
  {
    node: /^nkisi\d*$/,
    base: "wood",
    classifyParts: true,
    grey: "iron",
    red: "brickRed",
    interpretation: "Coral skirt deepened to brick red; grey nails read as iron.",
  },
  { node: /^akuaba_doll\d*$/, base: "wood", classifyParts: true },
  { node: /^kora$/, base: "gourd", classifyParts: true },
  { node: /^golden_stool$/, base: "polishedMetal" },
  { node: /^kuduo_body$/, base: "polishedMetal" },
  {
    node: /^gold_weights$/,
    base: "polishedMetal",
    byMaterial: { "dark_wood.003": "darkWoodLong" },
  },
  {
    node: /^staff_base\d*$/,
    base: "darkWood",
    byMaterial: { "brass.001": "polishedMetal" },
  },
  {
    node: /^Oware_board$/,
    base: "darkWoodLong",
    byMaterial: { brass_inlay: "polishedMetal", seed0: "paint", seed1: "paint", seed2: "paint" },
  },
  {
    node: /^ex1_asantewa_stool$/,
    base: "wood",
    replaceColor: { color: "#7a5636", materials: ["", "Material.001"] },
    interpretation: "Its wood texture was lost in export; interim wood colour until re-exported.",
  },
];

const KIND_ID: Record<FinishKind, number> = { wood: 0, clay: 1, metal: 2, paint: 3 };

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vAzPos;
uniform float azKind;
uniform float azFrequency;
uniform float azTone;
uniform vec2 azRoughness;
uniform float azRelief;
uniform vec3 azGrainAxis;
uniform float azGrainStretch;

float azHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float azNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(azHash(i), azHash(i + vec3(1, 0, 0)), f.x),
        mix(azHash(i + vec3(0, 1, 0)), azHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(azHash(i + vec3(0, 0, 1)), azHash(i + vec3(1, 0, 1)), f.x),
        mix(azHash(i + vec3(0, 1, 1)), azHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float azFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * azNoise(p);
    p = p * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}
float azPattern(vec3 p) {
  if (azKind < 0.5) {
    // Wood: long fibres along the grain axis, gently wavering.
    float along = dot(p, azGrainAxis);
    vec3 across = p - azGrainAxis * along;
    vec3 q = across * azFrequency + azGrainAxis * along * azFrequency / azGrainStretch;
    float fibres = azFbm(q + azFbm(q * 0.35) * 1.6);
    float lines = 0.5 + 0.5 * sin(fibres * 9.0 + dot(across, vec3(1.0)) * azFrequency * 0.6);
    return mix(fibres, lines, 0.2);
  }
  if (azKind < 1.5) {
    // Clay: fine, even grain with sparse lighter specks.
    float grain = azFbm(p * azFrequency);
    float specks = smoothstep(0.86, 0.96, azNoise(p * azFrequency * 3.0));
    return clamp(grain + specks * 0.12, 0.0, 1.0);
  }
  // Metal and paint: soft, broad variation.
  return azFbm(p * azFrequency);
}
vec3 azPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sigmaX = dFdx(surfPos);
  vec3 sigmaY = dFdy(surfPos);
  vec3 r1 = cross(sigmaY, surfNorm);
  vec3 r2 = cross(surfNorm, sigmaX);
  float det = dot(sigmaX, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;

function installFinish(
  material: THREE.MeshStandardMaterial,
  finish: Finish,
  metresPerUnit: THREE.Vector3,
) {
  if (finish.metalness !== undefined) material.metalness = finish.metalness;
  material.roughness = 1; // the shader sets roughness within the finish range
  material.userData.azaniaFinish = finish.kind;
  const uniforms = {
    azScale: { value: metresPerUnit.clone() },
    azKind: { value: KIND_ID[finish.kind] },
    azFrequency: { value: 1 / finish.featureSize },
    azTone: { value: finish.toneVariation },
    azRoughness: { value: new THREE.Vector2(...finish.roughness) },
    azRelief: { value: finish.relief },
    azGrainAxis: {
      value: new THREE.Vector3(...(finish.grainAxis ?? [0, 1, 0])).normalize(),
    },
    azGrainStretch: { value: finish.grainStretch ?? 1 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 azScale;\nvarying vec3 vAzPos;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvAzPos = position * azScale;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
float azValue = azPattern(vAzPos);
diffuseColor.rgb *= 1.0 + azTone * (azValue - 0.5) * 2.0;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = mix(azRoughness.x, azRoughness.y, azValue);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
// Fine relief, faded out where one pixel covers more than ~2 cm (no shimmer).
float azFade = 1.0 - smoothstep(0.004, 0.02, length(fwidth(vAzPos)));
if (azRelief > 0.0 && azFade > 0.0) {
  float azH = azValue * azRelief * 0.02 * azFade;
  normal = azPerturb(-vViewPosition, normal, vec2(dFdx(azH), dFdy(azH)), faceDirection);
}`,
      );
  };
  // One shader per finish kind, shared by every material using it.
  material.customProgramCacheKey = () => `azania-finish-${finish.kind}`;
  material.needsUpdate = true;
}

/** Average stored vertex colour of a mesh (linear), or null. */
function averageVertexColour(mesh: THREE.Mesh) {
  const attribute = mesh.geometry.getAttribute("color");
  if (!attribute) return null;
  const sum = new THREE.Color(0, 0, 0);
  const step = Math.max(1, Math.floor(attribute.count / 300));
  let n = 0;
  for (let i = 0; i < attribute.count; i += step, n++) {
    sum.r += attribute.getX(i);
    sum.g += attribute.getY(i);
    sum.b += attribute.getZ(i);
  }
  return sum.multiplyScalar(1 / n);
}

type PartClass = "red" | "white" | "yellow" | "grey" | "other";

function classify(linear: THREE.Color): PartClass {
  const hsl = { h: 0, s: 0, l: 0 };
  linear.clone().getHSL(hsl, THREE.SRGBColorSpace);
  if ((hsl.h < 0.03 || hsl.h > 0.95) && hsl.s > 0.35 && hsl.l > 0.2 && hsl.l < 0.75)
    return "red";
  if (hsl.l > 0.85) return "white";
  if (hsl.h > 0.1 && hsl.h < 0.18 && hsl.s > 0.6 && hsl.l > 0.55) return "yellow";
  if (hsl.s < 0.12 && hsl.l > 0.45) return "grey";
  return "other";
}

function applyRule(mesh: THREE.Mesh, rule: ArtifactRule, metresPerUnit: THREE.Vector3) {
  const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of list) {
    if (!(material instanceof THREE.MeshStandardMaterial)) continue;
    let finish: FinishName = rule.byMaterial?.[material.name] ?? rule.base;

    if (rule.replaceColor?.materials.includes(material.name))
      material.color.set(rule.replaceColor.color);

    if (rule.classifyParts) {
      const average = averageVertexColour(mesh);
      const part = average ? classify(average) : "other";
      if (part === "red" && average && rule.red) {
        // Vertex colour × material colour = shown colour, so set the
        // material colour to turn this part's red into the palette colour.
        const target = new THREE.Color(RED_PALETTE[rule.red]);
        material.color.setRGB(
          target.r / Math.max(average.r, 1e-3),
          target.g / Math.max(average.g, 1e-3),
          target.b / Math.max(average.b, 1e-3),
        );
        finish = "paint";
      } else if (part === "red" || part === "white" || part === "yellow") {
        finish = "paint";
      } else if (part === "grey") {
        finish = rule.grey ?? "paint";
      }
    }
    installFinish(material, FINISHES[finish] as Finish, metresPerUnit);
  }
}

/**
 * Finds configured artifacts in the gallery clone and applies their finishes.
 * Materials are already per-mesh clones (GalleryModel), so duplicates that
 * share an exported material never affect each other or unrelated objects.
 * Geometry, UVs and vertex colours are untouched.
 */
export function applyArtifactFinishes(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const scale = new THREE.Vector3();
  root.traverse((node) => {
    const rule = ARTIFACT_RULES.find((item) => item.node.test(node.name));
    if (!rule) return;
    node.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.azaniaFinished) return;
      child.userData.azaniaFinished = true;
      child.getWorldScale(scale);
      applyRule(child, rule, scale);
    });
  });
}
