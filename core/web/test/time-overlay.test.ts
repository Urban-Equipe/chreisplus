import { describe, expect, it } from "vitest";

import {
  type CardTimeOverlay,
  timeOverlayForOccurrence,
  timeOverlayText,
} from "../src/lib/liste/time-overlay";

const clock = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const at = (iso: string) => new Date(iso);
const chip = (
  start: string,
  ende: string | null,
  dayKey?: string,
): CardTimeOverlay | null =>
  timeOverlayForOccurrence(
    { start: at(start), ende: ende === null ? null : at(ende) },
    dayKey,
  );

describe("timeOverlayForOccurrence", () => {
  it("formats start and end as Zurich HH:MM with ISO datetime", () => {
    const start = new Date("2026-09-01T08:30:00.000Z");
    const ende = new Date("2026-09-01T10:00:00.000Z");
    const overlay = timeOverlayForOccurrence({ start, ende });
    expect(overlay?.startIso).toBe("2026-09-01T08:30:00.000Z");
    expect(overlay?.endeIso).toBe("2026-09-01T10:00:00.000Z");
    expect(overlay?.startVisible).toBe(clock.format(start));
    expect(overlay?.endeVisible).toBe(clock.format(ende));
    expect(overlay?.startVisible).toMatch(/^\d{2}:\d{2}$/);
  });

  it("omits end when ende is null", () => {
    const overlay = chip("2026-09-01T08:30:00.000Z", null);
    expect(overlay?.endeIso).toBeNull();
    expect(overlay?.endeVisible).toBeNull();
    expect(overlay?.startIso).toBe("2026-09-01T08:30:00.000Z");
  });

  it("omits an end equal to the start", () => {
    expect(
      timeOverlayText(
        chip("2026-12-03T19:30:00+01:00", "2026-12-03T19:30:00+01:00"),
      ),
    ).toBe("19:30");
  });

  it("keeps an overnight event under 24 h as clocks", () => {
    expect(
      timeOverlayText(
        chip("2026-11-28T22:00:00+01:00", "2026-11-29T02:00:00+01:00"),
      ),
    ).toBe("22:00–02:00");
  });

  it("shows no chip for a date without a clock", () => {
    expect(chip("2026-11-27T00:00:00+01:00", null)).toBeNull();
    expect(
      chip("2026-11-27T00:00:00+01:00", "2026-11-27T00:00:00+01:00"),
    ).toBeNull();
    // One date-only day: 00:00 to the next 00:00.
    expect(
      chip("2026-11-27T00:00:00+01:00", "2026-11-28T00:00:00+01:00"),
    ).toBeNull();
  });

  it("reads a date-only range as 'bis' its last day, end-exclusive", () => {
    const overlay = chip(
      "2026-11-29T00:00:00+01:00",
      "2027-01-01T00:00:00+01:00",
      "2026-11-29",
    );
    expect(overlay).toEqual({
      startIso: null,
      startVisible: null,
      endeIso: "2026-12-31",
      endeVisible: "Do 31.12.",
    });
    expect(timeOverlayText(overlay)).toBe("bis Do 31.12.");
  });

  it("adds the year when the range ends in another year", () => {
    expect(
      timeOverlayText(
        chip(
          "2026-09-26T00:00:00+02:00",
          "2027-01-11T00:00:00+01:00",
          "2026-11-29",
        ),
      ),
    ).toBe("bis So 10.01.2027");
  });

  it("shows no chip on the last day of a date-only range", () => {
    expect(
      chip(
        "2026-11-29T00:00:00+01:00",
        "2026-12-31T00:00:00+01:00",
        "2026-12-30",
      ),
    ).toBeNull();
  });

  it("gives a block over several days its end day", () => {
    const start = "2026-11-27T18:00:00+01:00";
    const ende = "2026-11-29T16:00:00+01:00";
    expect(timeOverlayText(chip(start, ende, "2026-11-27"))).toBe(
      "18:00 – So 29.11. 16:00",
    );
    expect(timeOverlayText(chip(start, ende, "2026-11-28"))).toBe(
      "bis So 29.11. 16:00",
    );
    expect(timeOverlayText(chip(start, ende, "2026-11-29"))).toBe("bis 16:00");
  });

  it("shows a 00:00 start with a timed end as 'bis' that end", () => {
    expect(
      timeOverlayText(
        chip(
          "2026-09-05T00:00:00+02:00",
          "2026-12-05T14:00:00+01:00",
          "2026-11-29",
        ),
      ),
    ).toBe("bis Sa 05.12. 14:00");
  });
});
