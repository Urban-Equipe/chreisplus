import { describe, expect, it } from "vitest";

import {
  kreisLandingPath,
  parseKreisKnr,
} from "../src/lib/kreis/landing";

describe("parseKreisKnr", () => {
  const allowed = new Set([0, 4]);

  it("accepts a known number and the number 0", () => {
    expect(parseKreisKnr("4", allowed)).toBe(4);
    expect(parseKreisKnr("0", allowed)).toBe(0);
  });

  it("rejects leading zeros, unknown numbers, and non-digits", () => {
    expect(parseKreisKnr("04", allowed)).toBeNull();
    expect(parseKreisKnr("00", allowed)).toBeNull();
    expect(parseKreisKnr("99", allowed)).toBeNull();
    expect(parseKreisKnr("4a", allowed)).toBeNull();
    expect(parseKreisKnr("", allowed)).toBeNull();
    expect(parseKreisKnr(undefined, allowed)).toBeNull();
  });
});

describe("kreisLandingPath", () => {
  it("builds /de/kreis/{n}/ with the base prefix", () => {
    expect(kreisLandingPath(4, "/")).toBe("/de/kreis/4/");
    expect(kreisLandingPath(4, "/app")).toBe("/app/de/kreis/4/");
  });
});
