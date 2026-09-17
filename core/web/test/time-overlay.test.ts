import { describe, expect, it } from "vitest";

import { timeOverlayForOccurrence } from "../src/lib/liste/time-overlay";

const clock = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

describe("timeOverlayForOccurrence", () => {
  it("formats start and end as Zurich HH:MM with ISO datetime", () => {
    const start = new Date("2026-09-01T08:30:00.000Z");
    const ende = new Date("2026-09-01T10:00:00.000Z");
    const overlay = timeOverlayForOccurrence({ start, ende });
    expect(overlay.startIso).toBe("2026-09-01T08:30:00.000Z");
    expect(overlay.endeIso).toBe("2026-09-01T10:00:00.000Z");
    expect(overlay.startVisible).toBe(clock.format(start));
    expect(overlay.endeVisible).toBe(clock.format(ende));
    expect(overlay.startVisible).toMatch(/^\d{2}:\d{2}$/);
    expect(overlay.startVisible).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it("omits end when ende is null", () => {
    const start = new Date("2026-09-01T08:30:00.000Z");
    const overlay = timeOverlayForOccurrence({ start, ende: null });
    expect(overlay.endeIso).toBeNull();
    expect(overlay.endeVisible).toBeNull();
    expect(overlay.startIso).toBe("2026-09-01T08:30:00.000Z");
  });
});
