import { describe, expect, it } from "vitest";

import { circlePush, dragStep } from "../src/scripts/start-kreis";

describe("circlePush", () => {
  it("does nothing when the pointer is outside reach", () => {
    expect(circlePush(0, 0, 100, 0, 40, 36)).toEqual({ x: 0, y: 0 });
  });

  it("pushes straight away from the pointer, hardest at the center", () => {
    expect(circlePush(0, 0, 0, 0, 40, 36)).toEqual({ x: 0, y: -36 });
    const aside = circlePush(10, 0, 0, 0, 40, 36);
    expect(aside.x).toBeGreaterThan(0);
    expect(aside.y).toBe(0);
    expect(aside.x).toBeLessThan(36);
  });

  it("creeps toward the target instead of jumping", () => {
    const step = dragStep(0, 0, 36);
    expect(step.value).toBeGreaterThan(0);
    expect(step.value).toBeLessThan(8);
    const next = dragStep(step.value, step.velocity, 36);
    expect(next.value).toBeGreaterThan(step.value);
  });
});
