import { describe, expect, it } from "vitest";

import { nextDueAfter } from "../src/lib/abo/schedule";

describe("nextDueAfter", () => {
  it("keeps weekly 07:00 Zurich across spring DST", () => {
    expect(
      nextDueAfter(
        new Date("2027-03-26T12:00:00Z"),
        "woechentlich",
      ).toISOString(),
    ).toBe("2027-03-29T05:00:00.000Z");
  });

  it("keeps monthly 07:00 Zurich across winter offset", () => {
    expect(
      nextDueAfter(new Date("2026-10-31T12:00:00Z"), "monatlich").toISOString(),
    ).toBe("2026-11-01T06:00:00.000Z");
  });

  it("always chooses a strictly future slot", () => {
    expect(
      nextDueAfter(
        new Date("2026-09-07T05:00:00Z"),
        "woechentlich",
      ).toISOString(),
    ).toBe("2026-09-14T05:00:00.000Z");
  });
});
