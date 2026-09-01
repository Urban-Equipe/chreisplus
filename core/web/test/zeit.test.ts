import { describe, expect, it } from "vitest";

import { resolveBuildInstant } from "../src/lib/zeit/build-instant";
import { formatAgendaPageStand } from "../src/lib/zeit/stand";

describe("resolveBuildInstant", () => {
  it("parses CHREISPLUS_BUILD_TIME", () => {
    const d = resolveBuildInstant({ CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00" });
    expect(d.toISOString()).toBe("2026-09-01T08:30:00.000Z");
  });

  it("falls back to now() when unset", () => {
    const fixed = new Date("2026-09-01T12:00:00Z");
    expect(resolveBuildInstant({}, () => fixed).toISOString()).toBe(fixed.toISOString());
  });
});

describe("formatAgendaPageStand", () => {
  it("formats Zurich wall clock with Stand label", () => {
    const { visible, datetime } = formatAgendaPageStand(
      new Date("2026-09-01T08:30:00.000Z"),
    );
    expect(visible).toBe("Stand: 01.09.2026, 10:30");
    expect(datetime).toBe("2026-09-01T08:30:00.000Z");
  });
});
