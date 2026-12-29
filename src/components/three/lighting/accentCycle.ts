/**
 * Timing for the animated accent light prototype (see `accentPrototype` in
 * lightingConfig.ts). Each colour holds, then crossfades slowly into the
 * next; nothing ever jumps or flashes. Pure, unit-tested in
 * tests/accentLight.test.mjs.
 */
export type AccentTiming = {
  /** Seconds each colour stays still. */
  hold: number;
  /** Seconds of crossfade between two colours. */
  fade: number;
};

/** Smooth start and end, so a crossfade never starts or stops abruptly. */
function ease(t: number) {
  return t * t * (3 - 2 * t);
}

/**
 * Which two colours to blend at `seconds`, and how far (0 = all `from`).
 * With one colour, or when motion is reduced (`fixed`), always the first.
 */
export function accentBlend(
  seconds: number,
  colourCount: number,
  timing: AccentTiming,
  fixed = false,
): { from: number; to: number; mix: number } {
  if (fixed || colourCount < 2) return { from: 0, to: 0, mix: 0 };
  const segment = timing.hold + timing.fade;
  const period = segment * colourCount;
  const time = ((seconds % period) + period) % period;
  const from = Math.floor(time / segment);
  const into = time - from * segment;
  const to = (from + 1) % colourCount;
  const mix = into <= timing.hold ? 0 : ease((into - timing.hold) / timing.fade);
  return { from, to, mix };
}

/** Largest change in the blend per second: a check that nothing flashes. */
export function maxBlendRate(timing: AccentTiming) {
  // The smoothstep's steepest slope is 1.5 at its middle.
  return 1.5 / timing.fade;
}
