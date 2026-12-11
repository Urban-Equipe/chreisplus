import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  BANNER_ARRANGEMENTS,
  bannerSmileyLayout,
  bannerSmileySvg,
} from "../src/lib/detail/banner-smiley";
import { sourceHost } from "../src/lib/detail/format";
import {
  quartierInfo,
  weitereTreffpunkteHref,
} from "../src/lib/detail/quartier-link";
import { stripDate, wiederholungText } from "../src/lib/detail/strip-date";
import {
  TREFFPUNKT_ART_ICONS,
  treffpunktArt,
} from "../src/lib/detail/treffpunkt-art";
import { webRoot } from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("stripDate (Aktivität type strip)", () => {
  it("shows one day as weekday and full date, the clock as a span", () => {
    expect(
      stripDate("2026-09-17T18:00:00+02:00", "2026-09-17T20:00:00+02:00"),
    ).toEqual({
      date: "Do 17.09.2026",
      dateIso: "2026-09-17T18:00:00+02:00",
      endDate: null,
      endIso: null,
      startTime: "18:00",
      endTime: "20:00",
    });
  });

  it("writes a range in one year as Do 17.09. – Sa 19.09.2026", () => {
    const range = stripDate("2026-09-17", "2026-09-19");
    expect(range?.date).toBe("Do 17.09.");
    expect(range?.endDate).toBe("Sa 19.09.2026");
    expect(range?.endIso).toBe("2026-09-19");
    expect(range?.startTime).toBe("");
  });

  it("keeps both years when a range crosses New Year", () => {
    const range = stripDate("2026-12-31", "2027-01-02");
    expect(range?.date).toBe("Do 31.12.2026");
    expect(range?.endDate).toBe("Sa 02.01.2027");
  });

  it("shows a midnight end as the day before", () => {
    const range = stripDate(
      "2026-12-14T00:00:00+01:00",
      "2026-12-17T00:00:00+01:00",
    );
    expect(range?.date).toBe("Mo 14.12.");
    expect(range?.endDate).toBe("Mi 16.12.2026");
    expect(range?.endIso).toBe("2026-12-16T00:00:00+01:00");
    expect(range?.startTime).toBe("");
    expect(range?.endTime).toBe("");
  });

  it("keeps a timed end on the day it is written", () => {
    const range = stripDate(
      "2026-12-14T10:00:00+01:00",
      "2026-12-16T17:00:00+01:00",
    );
    expect(range?.endDate).toBe("Mi 16.12.2026");
    expect(range?.endTime).toBe("17:00");
  });

  it("returns null without any date", () => {
    expect(stripDate(null, null)).toBeNull();
    expect(stripDate("kein Datum", null)).toBeNull();
  });
});

describe("wiederholungText", () => {
  it("keeps display text and drops a machine rule", () => {
    expect(wiederholungText("montags 10:15–11:15")).toBe("montags 10:15–11:15");
    expect(wiederholungText("FREQ=WEEKLY;BYDAY=WE")).toBeNull();
    expect(wiederholungText("RRULE:FREQ=MONTHLY")).toBeNull();
    expect(wiederholungText("  ")).toBeNull();
    expect(wiederholungText(null)).toBeNull();
  });
});

describe("treffpunktArt (§8.1)", () => {
  it("maps each Zürich source to its type of place", () => {
    expect(treffpunktArt({ source: "stadt-zuerich-spielplaetze" }).label).toBe(
      "Spielplatz",
    );
    expect(treffpunktArt({ source: "stadt-zuerich-park" }).label).toBe("Park");
    expect(treffpunktArt({ source: "gz-zh-standorte" }).label).toBe(
      "Gemeinschaftszentrum",
    );
    expect(treffpunktArt({ source: "stadt-zuerich-quartiertreff" }).label).toBe(
      "Quartiertreff",
    );
    expect(treffpunktArt({ source: "stadt-zuerich-jugendtreff" }).label).toBe(
      "Jugendtreff",
    );
  });

  it("falls back to Treffpunkt for an unknown source", () => {
    expect(treffpunktArt({ source: "src-a" })).toEqual({
      key: "treffpunkt",
      label: "Treffpunkt",
    });
  });

  it("has a pictogram for every type of place", () => {
    for (const key of Object.keys(TREFFPUNKT_ART_ICONS)) {
      expect(
        TREFFPUNKT_ART_ICONS[key as keyof typeof TREFFPUNKT_ART_ICONS],
      ).toMatch(/^M/);
    }
  });
});

describe("banner smiley (§6, §8.7)", () => {
  it("starts with the design system arrangement", () => {
    expect(BANNER_ARRANGEMENTS[0]).toEqual({
      wide: { smile: [1000, 110, -20, 14], plus: [560, 120, 9] },
      narrow: { smile: [250, 66, -20, 6], plus: [88, 70, 4] },
    });
  });

  it("picks a stable arrangement per entity", () => {
    const layouts = new Set(
      ["ak_a", "ak_b", "ak_c", "tp_d", "tp_e", "tp_f", "ak_g"].map(
        bannerSmileyLayout,
      ),
    );
    expect(bannerSmileyLayout("ak_a")).toBe(bannerSmileyLayout("ak_a"));
    expect(layouts.size).toBeGreaterThan(1);
  });

  it("draws the smile and the plus on the banner viewBox, no circles", () => {
    const wide = bannerSmileySvg(1, "wide");
    expect(wide).toContain('viewBox="0 0 1440 480"');
    expect(wide).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(wide).toContain("translate(1000 110) rotate(-20) scale(14)");
    expect(wide).toContain("translate(560 120) scale(9)");
    expect(bannerSmileySvg(1, "narrow")).toContain('viewBox="0 0 390 260"');
    expect(wide).not.toContain("circle");
  });
});

describe("sourceHost", () => {
  it("drops www and rejects junk", () => {
    expect(sourceHost("https://www.qv-hirslanden.ch/anlass/1")).toBe(
      "qv-hirslanden.ch",
    );
    expect(sourceHost("nicht eine url")).toBeNull();
  });
});

describe("Weitere Treffpunkte link (§8.2)", () => {
  const quartiere = [{ name: "Hirslanden", slug: "hirslanden", kreis: 7 }];

  it("links to the Treffpunkte map filtered by Quartier", () => {
    const info = quartierInfo("Hirslanden", quartiere);
    expect(info).toEqual({ name: "Hirslanden", slug: "hirslanden", kreis: 7 });
    expect(info && weitereTreffpunkteHref(info, "/")).toBe(
      "/de/karte/treffpunkt/quartier/hirslanden/",
    );
  });

  it("returns nothing for an unconfigured Quartier", () => {
    expect(quartierInfo("Atlantis", quartiere)).toBeNull();
    expect(quartierInfo(null, quartiere)).toBeNull();
  });
});

describe("B2 CSS", () => {
  const css = readSrc("styles/detail-b2.css");

  it("sets banner, overlap and columns from the spec", () => {
    expect(css).toMatch(/\.detail-banner \{[^}]*block-size: 480px/s);
    expect(css).toMatch(/--detail-overlap: 190px/);
    expect(css).toMatch(/--detail-overlap: 64px/);
    expect(css).toMatch(
      /\.detail-b2__shell \{[^}]*max-inline-size: min\(73rem, 100%\)/s,
    );
    expect(css).toMatch(
      /\.detail-b2__spalten \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(21rem, 24rem\)/s,
    );
    expect(css).toMatch(
      /\.detail-b2__seite \{[^}]*grid-area: seite;[^}]*position: sticky/s,
    );
    expect(css).toMatch(
      /\.detail-ort-band \{[^}]*grid-template-columns: minmax\(0, 2fr\) minmax\(18rem, 1fr\)/s,
    );
  });

  it("keeps reading order equal to the visual order (no CSS reordering)", () => {
    expect(css).not.toMatch(/display: contents/);
    expect(css).not.toMatch(/\border: \d/);
    expect(css).toMatch(/grid-template-areas:\s*"plate"\s*"seite"\s*"haupt";/);
    expect(css).toMatch(/\.detail-b2 \.detail-org--haupt \{\s*display: none;/);
    expect(css).toMatch(/\.detail-b2 \.detail-org--seite \{\s*display: none;/);
  });

  it("keeps long German titles inside the plate", () => {
    expect(css).toMatch(
      /\.detail-plate h1 \{[^}]*hyphens: auto;[^}]*overflow-wrap: anywhere/s,
    );
  });

  it("fills the collapsible row on hover only with a fine pointer", () => {
    expect(css).toMatch(
      /@media \(hover: hover\) and \(pointer: fine\) \{\s*\.detail-abschnitt__schalter:hover \{\s*background: var\(--color-primary-light\)/s,
    );
  });

  it("pins the photo credit inside the banner, above the plate", () => {
    expect(css).toMatch(/\.detail-banner \{[^}]*position: relative/s);
    expect(css).toMatch(
      /\.detail-banner \.bild-nachweis \{[^}]*bottom: calc\(var\(--detail-overlap\) \+ 0\.5rem\)/s,
    );
  });

  it("keeps the status live region rendered while empty", () => {
    expect(css).not.toMatch(
      /\.detail-aktionen__status:empty \{[^}]*display: none/s,
    );
  });

  it("keeps the Hervorheben tip open while it is hovered (WCAG 1.4.13)", () => {
    expect(css).not.toMatch(/\.hervorheben-tipp \{[^}]*pointer-events: none/s);
    expect(css).toMatch(/\.hervorheben-tipp::before \{[^}]*block-size: 8px/s);
    expect(css).toMatch(
      /\.hervorheben-form:not\(\[data-tipp-zu\]\) \.hervorheben-tipp:hover \{/,
    );
  });

  it("shows the Quartier without a marker brush", () => {
    expect(css).not.toContain("detail-ort-band__brush");
    expect(css).toMatch(
      /\.detail-ort-band__quartier-name \{\s*font-weight: 900;\s*\}/,
    );
  });
});
