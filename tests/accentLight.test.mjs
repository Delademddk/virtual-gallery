// The animated accent light prototype: slow, never flashing, static when
// motion is reduced, restrained colours, and on one pedestal only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accentBlend, maxBlendRate } from "../src/components/three/lighting/accentCycle.ts";

const config = readFileSync(
  new URL("../src/components/three/lighting/lightingConfig.ts", import.meta.url),
  "utf8",
);
const block = config.slice(config.indexOf("accentPrototype: {"));
const number = (name) => Number(new RegExp(`${name}: ([\\d.]+)`).exec(block)[1]);
const timing = { hold: number("hold"), fade: number("fade") };
const colours = [...block.slice(0, block.indexOf("]")).matchAll(/"#([0-9a-f]{6})"/gi)].map((m) => m[1]);

test("cycles gold → terracotta → green with holds and slow crossfades", () => {
  assert.equal(colours.length, 3);
  assert.deepEqual(accentBlend(0, 3, timing), { from: 0, to: 1, mix: 0 });
  assert.equal(accentBlend(timing.hold - 0.01, 3, timing).mix, 0, "holds still");
  const middle = accentBlend(timing.hold + timing.fade / 2, 3, timing);
  assert.ok(Math.abs(middle.mix - 0.5) < 1e-9);
  const period = 3 * (timing.hold + timing.fade);
  assert.equal(accentBlend(period + 1, 3, timing).from, 0, "loops");
  assert.equal(accentBlend(timing.hold + timing.fade + 1, 3, timing).from, 1);
});

test("never flashes: a full crossfade takes at least 4 s and changes smoothly", () => {
  assert.ok(timing.fade >= 4);
  assert.ok(maxBlendRate(timing) <= 0.4, "at most 40 % of a colour change per second");
  let previous = accentBlend(0, 3, timing);
  for (let t = 0.05; t < 60; t += 0.05) {
    const current = accentBlend(t, 3, timing);
    if (current.from === previous.from) {
      assert.ok(Math.abs(current.mix - previous.mix) <= maxBlendRate(timing) * 0.05 + 1e-9);
    } else {
      // Moving to the next pair happens exactly when the blend completes.
      assert.ok(previous.mix > 0.99 && current.mix === 0);
    }
    previous = current;
  }
});

test("reduced motion or a stable camera holds the first colour", () => {
  for (const t of [0, 5, 13, 40]) assert.deepEqual(accentBlend(t, 3, timing, true), { from: 0, to: 0, mix: 0 });
});

test("colours are restrained (muted, not saturated), and intensity stays gentle", () => {
  for (const hex of colours) {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    assert.ok(saturation < 0.7, `#${hex} saturation ${saturation.toFixed(2)}`);
    assert.ok(max < 0.85, `#${hex} is not a bright, glaring colour`);
  }
  assert.ok(number("intensity") <= 1.2);
});

test("the prototype is limited to one pedestal and never lights the artifacts", () => {
  assert.match(block, /pool: "Portrait bust"/);
  assert.match(config, /surfaces: \/\^\(Gallery_Floor\|Wall_\.\*\|Baseboard_\.\*\|Partition_\.\*\|Cube\(00\[0-7\]\)\?\)\$\//);
});
