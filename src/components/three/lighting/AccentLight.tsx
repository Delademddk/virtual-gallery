"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { accentBlend } from "./accentCycle";
import type { PoolUniforms } from "./colourPools";
import { GALLERY_LIGHTING, type LightingQuality } from "./lightingConfig";

/**
 * Development only: /gallery?accent=off shows the original static pool,
 * ?accent=static the reduced-motion version. Ignored in production.
 */
const DEV_ACCENT =
  process.env.NODE_ENV !== "production" && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("accent")
    : null;

/**
 * The animated accent prototype (`accentPrototype` in lightingConfig.ts):
 * slowly changes the colour of one pool of light. Runs only while the
 * gallery renders frames (it renders on demand when paused, so this stops
 * too) and only while that pool is on screen.
 */
export default function AccentLight({
  uniforms,
  quality,
  still,
}: {
  uniforms: PoolUniforms;
  quality: LightingQuality;
  /** Reduced motion or a stable camera: hold the first colour. */
  still: boolean;
}) {
  const config = GALLERY_LIGHTING.accentPrototype;
  const index = GALLERY_LIGHTING.colourPools.items.findIndex(
    (item) => item.name === config.pool,
  );
  const enabled = config.enabled && index >= 0 && DEV_ACCENT !== "off";
  const fixed = still || DEV_ACCENT === "static";
  const colours = useMemo(() => config.colors.map((hex) => new THREE.Color(hex)), [config.colors]);
  const clock = useRef(0);
  const sinceUpdate = useRef(Infinity);
  const frustum = useMemo(() => new THREE.Frustum(), []);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const bounds = useMemo(() => {
    if (index < 0) return null;
    const pool = GALLERY_LIGHTING.colourPools.items[index];
    return new THREE.Sphere(new THREE.Vector3(pool.center[0], 0.6, pool.center[1]), pool.radius);
  }, [index]);

  // Apply the starting (or static) colour once, and restore the original
  // pool when the prototype is switched off or unmounted.
  useEffect(() => {
    if (!enabled) return;
    const target = uniforms.azPoolColor.value[index];
    const pool = uniforms.azPool.value[index];
    const original = { colour: target.clone(), intensity: pool.w };
    target.copy(colours[0]);
    pool.w = config.intensity;
    clock.current = 0;
    sinceUpdate.current = Infinity;
    return () => {
      target.copy(original.colour);
      pool.w = original.intensity;
    };
  }, [enabled, fixed, uniforms, index, colours, config.intensity]);

  useFrame(({ camera }, delta) => {
    if (!enabled || fixed || !bounds) return;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    // Off screen: the cycle pauses where it is and resumes on return.
    if (!frustum.intersectsSphere(bounds)) return;
    clock.current += Math.min(delta, 0.1);
    sinceUpdate.current += delta;
    // Phones: ten colour updates a second are plenty for a 6 s crossfade.
    if (quality === "mobile" && sinceUpdate.current < 0.1) return;
    sinceUpdate.current = 0;
    const { from, to, mix } = accentBlend(clock.current, colours.length, config, false);
    uniforms.azPoolColor.value[index].lerpColors(colours[from], colours[to], mix);
  });

  return null;
}
