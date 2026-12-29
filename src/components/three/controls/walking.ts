/**
 * How walking feels: smooth starts and stops, the same speed at any frame
 * rate, and an optional, subtle sway with footsteps that only happen while
 * the visitor is actually moving. Pure functions, unit-tested in
 * tests/walking.test.mjs; FirstPerson.tsx applies them every frame.
 */

/** Metres per second at full stick or a held key (unchanged from before). */
export const WALK_SPEED = 2.6;
/**
 * How quickly speed builds up and dies away (per second). Starting takes about
 * 0.3 s to reach 95 % of walking speed; stopping takes about 0.2 s, so the
 * visitor never slides past what they wanted to look at.
 */
export const ACCELERATION = 10;
export const BRAKING = 15;
/** Longest physics step (s). Longer frames are split, so collision stays exact. */
export const MAX_STEP = 1 / 60;
/** Frames longer than this (a stalled tab) are not caught up. */
export const MAX_FRAME = 0.1;
/** Below this speed (m/s) the visitor counts as standing still. */
export const STILL_SPEED = 0.05;

export type Velocity = { x: number; z: number };

/**
 * Moves `velocity` towards `target` (both in m/s, world space) over `dt`
 * seconds, without overshooting, at the same rate whatever the frame rate.
 */
export function approachVelocity(velocity: Velocity, target: Velocity, dt: number) {
  const accelerating = target.x * target.x + target.z * target.z >
    velocity.x * velocity.x + velocity.z * velocity.z - 1e-9;
  const rate = accelerating ? ACCELERATION : BRAKING;
  const blend = 1 - Math.exp(-rate * dt);
  let x = velocity.x + (target.x - velocity.x) * blend;
  let z = velocity.z + (target.z - velocity.z) * blend;
  // Settle completely instead of creeping for seconds.
  if (Math.abs(target.x) < 1e-6 && Math.abs(target.z) < 1e-6 && Math.hypot(x, z) < STILL_SPEED * 0.5) {
    x = 0;
    z = 0;
  }
  return { x, z };
}

/** Splits a frame into equal physics steps no longer than MAX_STEP. */
export function physicsSteps(delta: number) {
  const frame = Math.min(Math.max(delta, 0), MAX_FRAME);
  if (frame === 0) return { count: 0, dt: 0 };
  const count = Math.ceil(frame / MAX_STEP);
  return { count, dt: frame / count };
}

/** Stride length (m): one full sway cycle is two steps. */
export const STRIDE = 0.75;
/** Peak vertical sway (m) and side-to-side roll (radians) at full speed. */
export const SWAY_HEIGHT = 0.018;
export const SWAY_ROLL = 0.0035;

export type GaitState = {
  /** Distance walked (m), driving the sway cycle. */
  phase: number;
  /** 0–1: how much sway is applied; fades in and out with speed. */
  amount: number;
  /** Index of the last footstep played. */
  step: number;
};

export const STILL_GAIT: GaitState = { phase: 0, amount: 0, step: 0 };

/**
 * Advances the gait by `speed` (m/s, actual movement after collision) over
 * `dt`. Returns the new state, the camera offset to apply and whether a
 * footstep falls in this frame. With `enabled` false (stable camera, reduced
 * motion, menus, guided moves) the sway fades to nothing within a few frames
 * and no footstep is reported.
 */
export function advanceGait(
  state: GaitState,
  speed: number,
  dt: number,
  enabled: boolean,
): { state: GaitState; lift: number; roll: number; footstep: boolean; strength: number } {
  const moving = enabled && speed > STILL_SPEED * 4;
  const targetAmount = moving ? Math.min(1, speed / WALK_SPEED) : 0;
  const amount =
    state.amount + (targetAmount - state.amount) * (1 - Math.exp(-(moving ? 6 : 10) * dt));
  const settled = !moving && amount < 0.01;
  const phase = settled ? 0 : state.phase + (moving ? speed * dt : 0);
  const cycle = (phase / (STRIDE * 2)) * Math.PI * 2;
  // The head is lowest as each foot lands (twice per cycle), rising between.
  const lift = settled ? 0 : -SWAY_HEIGHT * amount * (1 - Math.abs(Math.cos(cycle))) + SWAY_HEIGHT * amount * 0.5;
  const roll = settled ? 0 : SWAY_ROLL * amount * Math.sin(cycle);
  const step = Math.floor(phase / STRIDE);
  const footstep = moving && step > state.step;
  return {
    state: { phase, amount: settled ? 0 : amount, step: settled ? 0 : step },
    lift,
    roll,
    footstep,
    strength: Math.min(1, speed / WALK_SPEED),
  };
}
