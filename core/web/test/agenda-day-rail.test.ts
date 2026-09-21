import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  anchorYFromDialT,
  dialTFromAnchor,
} from "../src/scripts/agenda-day-rail";
import { webRoot } from "./helpers/build-harness";

const tops = [100, 500, 900, 1300, 1700, 2100, 2500];

describe("dialTFromAnchor", () => {
  it("clamps above the first and past the last section", () => {
    expect(dialTFromAnchor(0, tops)).toBe(0);
    expect(dialTFromAnchor(100, tops)).toBe(0);
    expect(dialTFromAnchor(2500, tops)).toBe(6);
    expect(dialTFromAnchor(4000, tops)).toBe(6);
  });

  it("interpolates between adjacent days", () => {
    expect(dialTFromAnchor(700, tops)).toBe(1.5);
  });
});

describe("anchorYFromDialT", () => {
  it("inverts the midpoint mapping", () => {
    expect(anchorYFromDialT(1.5, tops)).toBe(700);
    expect(dialTFromAnchor(anchorYFromDialT(3.25, tops), tops)).toBeCloseTo(
      3.25,
    );
  });
});

describe("mountAgendaDayRail layout cache", () => {
  const src = readFileSync(
    join(webRoot, "src/scripts/agenda-day-rail.ts"),
    "utf8",
  );

  it("invalidates cached section tops when past or images shift layout", () => {
    expect(src).toContain("new ResizeObserver");
    expect(src).toContain('querySelector(".agenda-past")');
    expect(src).toContain('addEventListener("toggle"');
    expect(src).toContain('addEventListener("load"');
  });
});
