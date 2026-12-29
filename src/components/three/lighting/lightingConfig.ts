/**
 * AZANIA gallery lighting: every value the team may want to tune lives here.
 * Overview and the Blender/website split: docs/design-and-animation.md,
 * "Gallery lighting".
 *
 * Room facts used below (from Virtual_Gallery_Final.glb, checked 9 Dec 2026):
 * - Ceiling track rails run along x at z = ±6, y ≈ 5.24; Blender's 12 track
 *   spots hang from them at x = ±3, ±9, ±15 (y 4.78).
 * - Paintings hang at y ≈ 2.7 on the back (z −7.83) and front (z 7.83) walls,
 *   the east wall (x 17.83) and the partition (x 4.12). See GalleryExhibits.
 * - Pedestal tops are at y 0.95 (east), 0.75 (west platform).
 * - The model has no lightmap UVs (TEXCOORD_1): nothing is baked.
 */

export type LightingQuality = "desktop" | "mobile";
type Vec3 = [number, number, number];
/** "all", or only one quality level. */
type Tier = "all" | LightingQuality;

export type SpotDef = {
  /** What it lights; shown in docs and handy when tuning. */
  name: string;
  position: Vec3;
  target: Vec3;
  /** Brightness (candela-like; falls off with distance squared). */
  intensity: number;
  /** Beam half-angle in radians. */
  angle: number;
  /** 0 = hard edge, 1 = fully soft edge. */
  softness: number;
  color: string;
  tier: Tier;
};

type QualityLevel = {
  /** Device-pixel-ratio range for the gallery canvas. */
  dpr: [number, number];
  /** Shadow-map resolution of the skylight sun (the only real-time shadow). */
  shadowMapSize: number;
  /** Resolution of the baked-once contact shadows under pedestals. */
  contactShadowResolution: number;
  /**
   * "transmission" keeps the exported glass physically refractive, which
   * renders the whole room a second time every frame. "transparent" draws it
   * as simple see-through glass: visually the same through the skylights and
   * window, and about 1.7× the frame rate in the heaviest views (M1, 9 Dec 2026).
   */
  glass: "transmission" | "transparent";
};

/** Warm white for paintings; pale gold for objects. */
const WARM_WHITE = "#fff3e2";
/** Main light on the artifacts: warm white, so materials and colours read true. */
const EXHIBIT_WHITE = "#fff0dc";
/** On the track rails, just below them. */
const RAIL_Y = 5.15;

export const GALLERY_LIGHTING = {
  /** Khronos PBR Neutral keeps artwork and material colours close to their source. */
  toneMapping: "neutral" as const,
  exposure: 1.15,

  environment: {
    /** How bright the panorama looks through the skylights and window. */
    backgroundIntensity: 0.85,
    /** How much the panorama lights the room and shows in reflections (brass, floor). */
    lightingIntensity: 0.45,
  },

  /** Soft, neutral fill so the whole room is comfortable to see. */
  fill: {
    sky: "#fbf8f1",
    ground: "#b8b0a1",
    intensity: 1.6,
  },

  /** Daylight through the skylights. The only real-time shadow caster. */
  skylight: {
    color: "#fff6e8",
    intensity: 1.35,
    // Steep, so the light falls through the skylights onto the floor below them.
    position: [-2, 16, 2.5] as Vec3,
    target: [0, 0, 0] as Vec3,
    /** Half-size of the shadow camera; covers the whole 36 × 16 m room. */
    shadowExtent: { x: 19, z: 10 },
    shadowBias: -0.0006,
    shadowNormalBias: 0.03,
    /** Blur radius of shadow edges (PCF). Larger = softer skylight shadows. */
    shadowRadius: 9,
    /** 0–1: how dark shadows are. Low keeps the room bright under the frames. */
    shadowStrength: 0.42,
  },

  /** Lights exported from Blender (KHR_lights_punctual). */
  blender: {
    /**
     * Blender exports light power as physical candela (300 W ≈ 16,305 cd).
     * The website is not exposed like a Blender render, so every imported
     * light is multiplied by this one factor.
     */
    intensityScale: 0.0011,
    /** Multipliers for single lights by exact name. 0 switches a light off. */
    perLight: {
      // A 1000 W point light just under the ceiling above the partition: it
      // only brightens the ceiling, and costs as much as any other light.
      Light: 0,
      Arch_Point_Light_01: 0.8,
      Arch_Point_Light_02: 0.8,
      Arch_Point_Light_03: 0.8,
    } as Record<string, number>,
    /** Lights switched off on the mobile level (the middle arch light stays). */
    mobileOff: ["Arch_Point_Light_01", "Arch_Point_Light_03"],
    color: WARM_WHITE,
    /** Edge softness for every imported spot (Blender exports 0.6). */
    spotSoftness: 1,
    /**
     * Where each Blender track spot points. The export points them straight
     * down at the floor, so they miss the art; here each one is aimed at the
     * centre of a painting on its wall (slightly low, which evens out the
     * wash from above). Remove an entry to keep the exported direction.
     */
    aims: {
      Spot_Back_01: [-15, 2.5, -7.9],
      Spot_Back_02: [-10.5, 2.5, -7.9],
      Spot_Back_03: [-5.1, 2.5, -7.9],
      Spot_Back_04: [0.35, 2.5, -7.9],
      Spot_Back_05: [6.05, 2.5, -7.9],
      Spot_Back_06: [11.4, 2.5, -7.9],
      Spot_Front_01: [-15, 2.5, 7.9],
      Spot_Front_02: [-10.5, 2.5, 7.9],
      Spot_Front_03: [-5.1, 2.5, 7.9],
      Spot_Front_04: [6.05, 2.5, 7.9],
      Spot_Front_05: [11.4, 2.5, 7.9],
      // No front-wall painting near x 15: light the east-wall painting instead.
      Spot_Front_06: [17.9, 2.5, 4.8],
    } as Record<string, Vec3>,
  },

  /** Paintings no Blender spot can reach. Same warm white, same soft edge. */
  paintingSpots: [
    {
      name: "East wall painting (south)",
      position: [16.2, RAIL_Y, -6],
      target: [17.9, 2.5, -5],
      intensity: 9,
      angle: 0.6,
      softness: 1,
      color: WARM_WHITE,
      tier: "all",
    },
    {
      name: "Partition painting (south)",
      position: [1.2, RAIL_Y, -6],
      target: [4.1, 2.4, -1.8],
      intensity: 16,
      angle: 0.4,
      softness: 1,
      color: WARM_WHITE,
      tier: "desktop",
    },
    {
      name: "Partition painting (north)",
      position: [1.2, RAIL_Y, 6],
      target: [4.1, 2.4, 1.6],
      intensity: 16,
      angle: 0.4,
      softness: 1,
      color: WARM_WHITE,
      tier: "desktop",
    },
  ] as SpotDef[],

  /**
   * Spots on the ceiling track rails, in warm white, giving the artifacts real
   * directional light. Each real light costs frame rate on every surface, so
   * a few broad, soft beams light the displays; the pools of light on the
   * floor around each pedestal are `colourPools` below, which cost little.
   * (Nine individual spots halved the frame rate on an M1, 9 Dec 2026.)
   */
  exhibitSpots: [
    // Western platform: golden stool, figures, drums, staffs.
    { name: "Western display", position: [-12.6, RAIL_Y, 2.5], target: [-15, 1.4, -0.15], intensity: 46, angle: 0.36, softness: 1, color: EXHIBIT_WHITE, tier: "all" },
    // Eastern pedestals, south of the partition: kora, akuaba figures, pot.
    { name: "Eastern displays (south)", position: [11.6, RAIL_Y, -6], target: [14.6, 1.1, -3.8], intensity: 44, angle: 0.44, softness: 1, color: EXHIBIT_WHITE, tier: "all" },
    // North of the partition: Asantewa stool, kuduo vessel, oware board.
    { name: "Eastern displays (north)", position: [11.6, RAIL_Y, 6], target: [14.6, 1.1, 3.8], intensity: 44, angle: 0.44, softness: 1, color: EXHIBIT_WHITE, tier: "all" },
  ] as SpotDef[],

  /**
   * Coloured pools of light around selected pedestals (lighting colours, not
   * material colours). Each behaves like a soft coloured spot from above, but
   * reaches only the floor, walls, baseboards and pedestals: never the
   * artifacts, whose main light stays warm white. Colour fades out up the
   * pedestal sides (`height`), with a gentle spill on nearby walls.
   */
  colourPools: {
    /** Surfaces the pools may light. Artifacts are never included. */
    surfaces: /^(Gallery_Floor|Wall_.*|Baseboard_.*|Partition_.*|Cube(00[0-7])?)$/,
    /** Pedestal materials inside artifact models (the bust's plinth). */
    surfaceMaterials: ["Material.002"],
    /** 0–1 of the pool radius where the soft edge begins. */
    edge: 0.15,
    /** How much vertical faces receive compared with the floor. */
    sideSpill: 0.32,
    items: [
      { name: "Western display", center: [-15.05, -0.16], radius: 3.7, color: "#d65a12", intensity: 1.2, height: 1.0 },
      { name: "Portrait bust", center: [-3.69, -0.1], radius: 2.0, color: "#e3a43f", intensity: 1.1, height: 1.0 },
      { name: "Kora", center: [13.76, -6.13], radius: 1.9, color: "#6f9a68", intensity: 1.2, height: 0.9 },
      { name: "Zulu ukhamba pot", center: [13.76, -1.36], radius: 1.9, color: "#d65a12", intensity: 1.1, height: 0.9 },
      { name: "Kuduo vessel", center: [16.12, 3.59], radius: 1.9, color: "#e3a43f", intensity: 1.1, height: 0.9 },
      { name: "Oware board and gold weights", center: [13.76, 5.96], radius: 1.9, color: "#6f9a68", intensity: 1.2, height: 0.9 },
    ] as {
      name: string;
      center: [number, number];
      radius: number;
      color: string;
      intensity: number;
      height: number;
    }[],
  },

  /**
   * PROTOTYPE (AZANIA feedback, 28 Dec 2026), on one pedestal only, for the
   * team to review before it is used anywhere else: the coloured pool around
   * `pool` slowly moves between restrained gold, terracotta and muted green.
   * Like every pool it never lights the artifact itself, whose main light
   * stays neutral warm white, so material colours read true. No bloom, no
   * flashing: each colour holds for `hold` seconds and crossfades over `fade`.
   * Static (first colour) with reduced motion or a stable camera; paused when
   * the pool is off screen and whenever the gallery is paused. Costs one
   * uniform update per frame (none on mobile between its 10 Hz updates); no
   * extra light, draw call or shader. Turn off with `enabled: false`; compare
   * in development with /gallery?accent=off or ?accent=static.
   */
  accentPrototype: {
    enabled: true,
    pool: "Portrait bust",
    colors: ["#c49a45", "#b4643f", "#7d9573"],
    /** Slightly gentler than the static pools. */
    intensity: 0.95,
    hold: 8,
    fade: 6,
  },

  /** Pedestals and plinths: matte warm white (they were exported without a material). */
  pedestals: {
    color: "#ece5d8",
    roughness: 0.88,
  },

  /**
   * Soft shadows where pedestals meet the floor. Rendered once after the
   * room loads (not every frame), from the floor up to `height`.
   */
  contactShadows: {
    opacity: 0.55,
    blur: 2.4,
    /** Only things lower than this (pedestals, plinths) leave a contact shadow. */
    height: 1,
    areas: [
      { name: "Eastern pedestals", center: [15, -0.1] as [number, number], size: [6, 14.6] as [number, number] },
      { name: "Western platform", center: [-15.05, -0.16] as [number, number], size: [4, 5] as [number, number] },
      { name: "Portrait bust", center: [-3.69, -0.1] as [number, number], size: [2.4, 2.4] as [number, number] },
    ],
  },

  quality: {
    desktop: {
      dpr: [1, 1.5],
      shadowMapSize: 1024,
      contactShadowResolution: 1024,
      glass: "transparent",
    },
    mobile: {
      dpr: [1, 1.25],
      shadowMapSize: 1024,
      contactShadowResolution: 512,
      glass: "transparent",
    },
  } satisfies Record<LightingQuality, QualityLevel>,
};

export function forQuality<T extends { tier: Tier }>(
  items: T[],
  quality: LightingQuality,
) {
  return items.filter((item) => item.tier === "all" || item.tier === quality);
}

/** Touch-first devices get the lighter level. Decided once per page load. */
export function detectLightingQuality(): LightingQuality {
  if (typeof window === "undefined") return "desktop";
  return window.matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop";
}
