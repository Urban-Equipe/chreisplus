import { describe, expect, it } from "vitest";

import { resolveBuildInstant } from "../src/lib/zeit/build-instant";
import { formatAgendaPageStand } from "../src/lib/zeit/stand";
import { windowFor } from "../src/lib/zeit/windows";

function iso(d: Date): string {
  return d.toISOString();
}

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

describe("windowFor", () => {
  const tue = new Date("2026-09-01T10:30:00+02:00"); // Tuesday

  it("returns null on list without zeit", () => {
    expect(windowFor({ zeit: null, mount: "liste", buildInstant: tue })).toBeNull();
  });

  it("agenda default is 7 days from local midnight", () => {
    const w = windowFor({ zeit: null, mount: "agenda", buildInstant: tue });
    expect(w).not.toBeNull();
    expect(iso(w!.start)).toBe(new Date("2026-09-01T00:00:00+02:00").toISOString());
    expect(iso(w!.end)).toBe(new Date("2026-09-08T00:00:00+02:00").toISOString());
  });

  it("heute is the build calendar day", () => {
    const w = windowFor({ zeit: "heute", mount: "liste", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-09-01T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-02T00:00:00+02:00").toISOString());
  });

  it("wochenende from Tuesday is upcoming Sat–Mon", () => {
    const w = windowFor({ zeit: "wochenende", mount: "agenda", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-09-05T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });

  it("wochenende on Saturday is the current weekend", () => {
    const sat = new Date("2026-09-05T15:00:00+02:00");
    const w = windowFor({ zeit: "wochenende", mount: "agenda", buildInstant: sat })!;
    expect(iso(w.start)).toBe(new Date("2026-09-05T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });

  it("woche is ISO week Mon–Mon", () => {
    const w = windowFor({ zeit: "woche", mount: "agenda", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-08-31T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });
});
