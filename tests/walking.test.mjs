// Walking feel: smooth starts and stops, frame-rate independence, and sway
// and footsteps only while actually moving.
import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, Vector3 } from "three";
import {
  advanceGait,
  approachVelocity,
  MAX_STEP,
  physicsSteps,
  STILL_GAIT,
  WALK_SPEED,
} from "../src/components/three/controls/walking.ts";
import { buildCollisionWorld } from "../src/components/three/collision/world.ts";

/** Walks forward for `seconds` at `fps`, then releases; returns the path. */
function simulate(fps, seconds, release = 0.5) {
  let velocity = { x: 0, z: 0 };
  let distance = 0;
  const frame = 1 / fps;
  const speeds = [];
  for (let t = 0; t < seconds + release; t += frame) {
    const target = t < seconds ? { x: 0, z: -WALK_SPEED } : { x: 0, z: 0 };
    const { count, dt } = physicsSteps(frame);
    for (let i = 0; i < count; i++) {
      velocity = approachVelocity(velocity, target, dt);
      distance += Math.hypot(velocity.x, velocity.z) * dt;
    }
    speeds.push(Math.hypot(velocity.x, velocity.z));
  }
  return { distance, speeds, final: Math.hypot(velocity.x, velocity.z) };
}

test("speed builds up smoothly and reaches walking speed", () => {
  const { speeds } = simulate(60, 2, 0);
  for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i] >= speeds[i - 1] - 1e-9, "never jerks backwards");
  assert.ok(speeds[0] < WALK_SPEED * 0.3, "no instant full speed");
  assert.ok(speeds[Math.round(0.4 * 60)] > WALK_SPEED * 0.95, "near full speed within 0.4 s");
});

test("stopping is quick and complete (no sliding past the painting)", () => {
  const { final, speeds } = simulate(60, 1, 0.35);
  assert.equal(final, 0, "fully stopped");
  const afterRelease = speeds.slice(60);
  assert.ok(afterRelease.findIndex((s) => s < 0.1) <= 15, "under 0.1 m/s within 0.25 s");
});

test("the same distance is walked at 30, 60 and 144 frames per second", () => {
  const a = simulate(30, 3).distance;
  const b = simulate(60, 3).distance;
  const c = simulate(144, 3).distance;
  assert.ok(Math.abs(a - b) / b < 0.02, `30 fps ${a.toFixed(3)} vs 60 fps ${b.toFixed(3)}`);
  assert.ok(Math.abs(c - b) / b < 0.02, `144 fps ${c.toFixed(3)} vs 60 fps ${b.toFixed(3)}`);
});

test("long frames are split into small physics steps; stalls are not caught up", () => {
  assert.deepEqual(physicsSteps(0), { count: 0, dt: 0 });
  const slow = physicsSteps(1 / 20);
  assert.ok(slow.dt <= MAX_STEP + 1e-12 && Math.abs(slow.count * slow.dt - 1 / 20) < 1e-12);
  const stall = physicsSteps(3);
  assert.ok(stall.count * stall.dt <= 0.1 + 1e-12, "a 3 s stall moves at most 0.1 s worth");
});

test("collision stays reliable with the new stepping: a thin wall is never crossed", () => {
  const root = new Group();
  const floor = new Mesh(new BoxGeometry(20, 0.2, 20));
  floor.name = "Gallery_Floor";
  floor.position.set(0, -0.1, 0);
  root.add(floor);
  const wall = new Mesh(new BoxGeometry(10, 4, 0.1));
  wall.name = "Wall_Test";
  wall.position.set(0, 2, 0);
  root.add(wall);
  root.updateMatrixWorld(true);
  const world = buildCollisionWorld(root);
  for (const fps of [20, 60, 144]) {
    const position = new Vector3(0, 1.65, 2);
    let velocity = { x: 0, z: 0 };
    for (let t = 0; t < 3; t += 1 / fps) {
      const { count, dt } = physicsSteps(1 / fps);
      for (let i = 0; i < count; i++) {
        velocity = approachVelocity(velocity, { x: 0, z: -WALK_SPEED }, dt);
        const start = position.clone();
        world.move(position, new Vector3(velocity.x * dt, 0, velocity.z * dt));
        velocity = { x: (position.x - start.x) / dt, z: (position.z - start.z) / dt };
      }
    }
    assert.ok(position.z > 0, `${fps} fps: stopped in front of the wall (z ${position.z.toFixed(3)})`);
    assert.ok(Math.abs(velocity.z) < 1e-6, `${fps} fps: no stored momentum against the wall`);
  }
});

test("standing still: no sway and no footsteps, ever", () => {
  let state = STILL_GAIT;
  for (let i = 0; i < 300; i++) {
    const result = advanceGait(state, 0, 1 / 60, true);
    assert.equal(result.lift, 0);
    assert.equal(result.roll, 0);
    assert.equal(result.footstep, false);
    state = result.state;
  }
});

test("walking: subtle sway and one footstep per stride", () => {
  let state = STILL_GAIT;
  let steps = 0;
  let maxLift = 0;
  let maxRoll = 0;
  for (let i = 0; i < 4 * 60; i++) {
    const result = advanceGait(state, WALK_SPEED, 1 / 60, true);
    state = result.state;
    if (result.footstep) steps++;
    maxLift = Math.max(maxLift, Math.abs(result.lift));
    maxRoll = Math.max(maxRoll, Math.abs(result.roll));
  }
  // 4 s × 2.6 m/s ÷ 0.75 m stride ≈ 13.9 steps.
  assert.ok(steps >= 12 && steps <= 14, `${steps} footsteps in 4 s`);
  assert.ok(maxLift > 0 && maxLift < 0.02, `sway height ${maxLift.toFixed(4)} m stays subtle`);
  assert.ok(maxRoll > 0 && maxRoll < 0.005, `roll ${maxRoll.toFixed(4)} rad stays subtle`);
});

test("disabled (stable camera, reduced motion, menus, guided moves): sway fades out, no footsteps", () => {
  let state = STILL_GAIT;
  for (let i = 0; i < 120; i++) state = advanceGait(state, WALK_SPEED, 1 / 60, true).state;
  let footsteps = 0;
  let last;
  for (let i = 0; i < 60; i++) {
    last = advanceGait(state, WALK_SPEED, 1 / 60, false);
    if (last.footstep) footsteps++;
    state = last.state;
  }
  assert.equal(footsteps, 0);
  assert.equal(last.lift, 0);
  assert.equal(last.roll, 0);
});
