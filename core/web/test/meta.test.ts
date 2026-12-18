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

  it("drops a line the next line repeats exactly, in any case", () => {
    expect(metaText("Offene Nacht\nOFFENE NACHT\nWir laden ein.")).toBe(
      "OFFENE NACHT Wir laden ein.",
    );
    expect(metaText("Herzlich willkommen.\nHerzlich willkommen.")).toBe(
      "Herzlich willkommen.",
    );
  });

  it("keeps a first line that is prose or only a partial word", () => {
    expect(metaText("Kinder\nKinderbetreuung ab 3 Jahren")).toBe(
      "Kinder Kinderbetreuung ab 3 Jahren",
    );
    expect(metaText("Herzlich willkommen.\nHerzlich willkommen. Wir …")).toBe(
      "Herzlich willkommen. Herzlich willkommen. Wir …",
    );
    const long =
      "Ein ziemlich langer erster Satz ohne Punkt am Ende der Zeile hier";
    expect(metaText(`${long}\n${long} und weiter`)).toBe(
      `${long} ${long} und weiter`,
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
