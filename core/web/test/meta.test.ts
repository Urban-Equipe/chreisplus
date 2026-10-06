import { describe, expect, it } from "vitest";

import { documentTitle, entityMetaDescription } from "../src/lib/detail/meta";

describe("documentTitle", () => {
  it("appends the site name once", () => {
    expect(documentTitle("Park")).toBe("Park – Chreis+");
    expect(documentTitle("Park – Chreis+")).toBe("Park – Chreis+");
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
