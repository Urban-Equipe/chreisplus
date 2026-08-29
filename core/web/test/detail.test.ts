import { describe, expect, it } from "vitest";

import { beschreibungDe, slugOf, titelDe } from "../src/lib/detail/accessors";
import {
  BESCHREIBUNG_MAX,
  capBeschreibung,
  formatStandVisible,
  formatWallClock,
} from "../src/lib/detail/format";
import type { JoinedEntity } from "../src/lib/types";

function entity(over: Partial<JoinedEntity> = {}): JoinedEntity {
  return {
    id: "tp_park",
    external_id: "src-a:park-1",
    source: "src-a",
    last_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: "park",
    titel: { de: "Park" },
    ...over,
  };
}

describe("accessors", () => {
  it("reads titel.de and slug", () => {
    expect(titelDe(entity())).toBe("Park");
    expect(slugOf(entity())).toBe("park");
  });

  it("returns null beschreibung when missing", () => {
    expect(beschreibungDe(entity())).toBeNull();
  });
});

describe("capBeschreibung", () => {
  it("is 160 and does not add an ellipsis", () => {
    expect(BESCHREIBUNG_MAX).toBe(160);
    const full = `${"a".repeat(160)}XYZPARK`;
    const capped = capBeschreibung(full);
    expect(capped).toHaveLength(160);
    expect(capped).not.toContain("XYZPARK");
    expect(capped.endsWith("…")).toBe(false);
    expect(capBeschreibung("kurz")).toBe("kurz");
  });
});

describe("formatStandVisible", () => {
  it("uses the local calendar date, not UTC shift, and has a null fallback", () => {
    expect(formatStandVisible("2026-08-28T12:00:00+02:00")).toBe("28.08.2026");
    expect(formatStandVisible(null)).toBe("Stand unbekannt");
  });
});

describe("formatWallClock", () => {
  it("formats start as de-CH wall clock", () => {
    expect(formatWallClock("2026-09-01T18:00:00+02:00")).toBe("01.09.2026 18:00");
  });
});
