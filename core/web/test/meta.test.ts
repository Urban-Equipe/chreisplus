import { describe, expect, it } from "vitest";

import {
  activityHeadTitle,
  documentTitle,
  entityMetaDescription,
  metaText,
} from "../src/lib/detail/meta";

describe("documentTitle", () => {
  it("appends the site name once", () => {
    expect(documentTitle("Park")).toBe("Park – Chreis+");
    expect(documentTitle("Park – Chreis+")).toBe("Park – Chreis+");
    expect(documentTitle("Chreis+ – Mitmachen in Zürich")).toBe(
      "Chreis+ – Mitmachen in Zürich",
    );
  });
});

describe("activityHeadTitle", () => {
  it("appends the visible start date and leaves undated names alone", () => {
    expect(
      activityHeadTitle("Galotti Sing Mit", "2026-12-02T16:00:00+01:00"),
    ).toBe("Galotti Sing Mit, 2. Dezember 2026");
    expect(activityHeadTitle("Offener Treff", null)).toBe("Offener Treff");
    expect(activityHeadTitle("Offener Treff", "not-a-date")).toBe(
      "Offener Treff",
    );
  });
});

describe("entityMetaDescription", () => {
  it("keeps a written description", () => {
    expect(
      entityMetaDescription({
        type: "treffpunkt",
        title: "Park",
        beschreibung: "Ein Quartierpark.",
        place: "Kreis 4",
      }),
    ).toBe("Ein Quartierpark.");
  });

  it("names the type and place when no description exists", () => {
    expect(
      entityMetaDescription({
        type: "aktivitaet",
        title: "Yoga",
        beschreibung: null,
        place: "Park, Kreis 4",
      }),
    ).toBe("Aktivität Yoga in Park, Kreis 4.");
    expect(
      entityMetaDescription({
        type: "treffpunkt",
        title: "Park",
        beschreibung: null,
        place: null,
      }),
    ).toBe("Treffpunkt Park.");
  });
});

describe("metaText", () => {
  it("joins lines and drops a heading the next line repeats", () => {
    expect(
      metaText(
        "Offene Nacht\nOFFENE NACHT IN DER HELFEREI Wir laden zu einem Abend ein.",
      ),
    ).toBe("OFFENE NACHT IN DER HELFEREI Wir laden zu einem Abend ein.");
    expect(metaText("Erste Zeile\n\n  zweite   Zeile ")).toBe(
      "Erste Zeile zweite Zeile",
    );
  });

  it("caps the description in entityMetaDescription", () => {
    const long = `${"Wort ".repeat(60)}Ende`;
    const description = entityMetaDescription({
      type: "aktivitaet",
      title: "X",
      beschreibung: long,
      place: null,
    });
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("…")).toBe(true);
  });
});
