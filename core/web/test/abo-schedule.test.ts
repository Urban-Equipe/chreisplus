import { describe, expect, it } from "vitest";

import { nextDueAfter } from "../src/lib/abo/schedule";

describe("nextDueAfter", () => {
  it("keeps weekly Monday 00:00 Zurich across spring DST", () => {
    expect(
      nextDueAfter(
        new Date("2027-03-26T12:00:00Z"),
        "woechentlich",
      ).toISOString(),
    ).toBe("2027-03-28T22:00:00.000Z");
  });

  it("keeps monthly 00:00 Zurich across winter offset", () => {
    expect(
      nextDueAfter(new Date("2026-10-31T12:00:00Z"), "monatlich").toISOString(),
    ).toBe("2026-10-31T23:00:00.000Z");
  });

  it("always chooses a strictly future slot", () => {
    expect(
      nextDueAfter(
        new Date("2026-09-06T22:00:00Z"),
        "woechentlich",
      ).toISOString(),
    ).toBe("2026-09-13T22:00:00.000Z");
  });

  it("is due before the daily batch on the due day", () => {
    // The batch runs after the 03:00 UTC harvest. A weekly Abo sent on a
    // Monday run must be due again by the next Monday's run, not after it.
    const due = nextDueAfter(new Date("2026-12-14T03:10:00Z"), "woechentlich");
    expect(due.toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(due.getTime()).toBeLessThan(
      new Date("2026-12-21T03:00:00Z").getTime(),
    );
  });
});
