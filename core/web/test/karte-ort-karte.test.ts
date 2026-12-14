import { describe, expect, it } from "vitest";
import type { OrtKopf } from "../src/lib/karte/features";
import {
  ortFussHref,
  ortKarteModel,
  type StapelEintrag,
  sortStapel,
  stapelBei,
  stapelEintraege,
} from "../src/lib/karte/ort-karte";

function eintrag(
  partial: Partial<StapelEintrag> & { id: string },
): StapelEintrag {
  return {
    titel: partial.id,
    href: `/de/aktivitaet/${partial.id}/`,
    entitaet: "aktivitaet",
    ort: "tp_gz",
    ...partial,
  };
}

function wann(tag: string, zeit: string, start: string) {
  return { tag, zeit, start: new Date(start).toISOString() };
}

const gz: OrtKopf = {
  titel: "GZ Wollishofen",
  adresse: "Bachstrasse 7, 8038 Zürich",
  quartier: "Wollishofen",
  href: "/de/treffpunkt/gz-wollishofen/",
};

const quartierSlugs = {
  Enge: "enge",
  "Hirzenbach Süd": "hirzenbach-sued",
  Wollishofen: "wollishofen",
};

describe("sortStapel", () => {
  it("puts the next date first", () => {
    const later = eintrag({
      id: "b",
      wann: wann("Fr 6.11.", "10:00", "2026-11-06T10:00:00+01:00"),
    });
    const sooner = eintrag({
      id: "a",
      wann: wann("Do 5.11.", "18:00", "2026-11-05T18:00:00+01:00"),
    });
    expect(sortStapel([later, sooner]).map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("compares the start instant, not the label", () => {
    const december = eintrag({
      id: "dec",
      wann: wann("Di 1.12.", "09:00", "2026-12-01T09:00:00+01:00"),
    });
    const november = eintrag({
      id: "nov",
      wann: wann("Mo 30.11.", "09:00", "2026-11-30T09:00:00+01:00"),
    });
    expect(sortStapel([december, november]).map((e) => e.id)).toEqual([
      "nov",
      "dec",
    ]);
  });

  it("puts entries without wann after all dated ones, by titel", () => {
    const dated = eintrag({
      id: "dated",
      wann: wann("Sa 7.11.", "10:00", "2026-11-07T10:00:00+01:00"),
    });
    const zebra = eintrag({ id: "z", titel: "Zebra", entitaet: "ressource" });
    const apfel = eintrag({ id: "a", titel: "Apfel", entitaet: "ressource" });
    expect(sortStapel([zebra, dated, apfel]).map((e) => e.id)).toEqual([
      "dated",
      "a",
      "z",
    ]);
  });

  it("keeps the Treffpunkt at the very end", () => {
    const treffpunkt = eintrag({
      id: "tp_gz",
      titel: "AAA Treffpunkt",
      entitaet: "treffpunkt",
    });
    const ressource = eintrag({
      id: "r",
      titel: "Zzz",
      entitaet: "ressource",
    });
    const dated = eintrag({
      id: "d",
      wann: wann("Sa 7.11.", "10:00", "2026-11-07T10:00:00+01:00"),
    });
    expect(sortStapel([treffpunkt, ressource, dated]).map((e) => e.id)).toEqual(
      ["d", "r", "tp_gz"],
    );
  });

  it("does not mutate its input", () => {
    const input = [
      eintrag({ id: "b", titel: "B" }),
      eintrag({ id: "a", titel: "A" }),
    ];
    sortStapel(input);
    expect(input.map((e) => e.id)).toEqual(["b", "a"]);
  });
});

describe("ortFussHref", () => {
  it("leads to the Treffpunkt page when there is a head", () => {
    expect(
      ortFussHref({
        kopf: gz,
        eintraege: [eintrag({ id: "a" })],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/treffpunkt/gz-wollishofen/");
  });

  it("leads to the Agenda filtered by Quartier when there is no head", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [
          eintrag({ id: "a", ort: "geo:8.5,47.3", quartier: "Enge" }),
        ],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/agenda/aktivitaet/quartier/enge/");
  });

  it("slugs the Quartier name the way the filter expects it", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [eintrag({ id: "a", quartier: "Hirzenbach Süd" })],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/agenda/aktivitaet/quartier/hirzenbach-sued/");
  });

  it("uses the slug stored in the table, not a slugified name", () => {
    const href = ortFussHref({
      kopf: null,
      eintraege: [eintrag({ id: "a", quartier: "Hirzenbach Süd" })],
      quartierSlugs: { "Hirzenbach Süd": "anders" },
      base: "/",
    });
    expect(href).toContain("/quartier/anders/");
    expect(href).not.toContain("hirzenbach-sued");
  });

  it("leaves out the Quartier filter for a name that is not in the table", () => {
    const href = ortFussHref({
      kopf: null,
      eintraege: [eintrag({ id: "a", quartier: "Nirgendwo" })],
      quartierSlugs,
      base: "/",
    });
    expect(href).toBe("/de/agenda/aktivitaet/");
    expect(href).not.toContain("/quartier/");
  });

  it("takes the shared type of the rows", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [
          eintrag({ id: "r1", entitaet: "ressource", quartier: "Enge" }),
          eintrag({ id: "r2", entitaet: "ressource" }),
        ],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/liste/ressource/quartier/enge/");
  });

  it("falls back to aktivitaet for mixed types", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [
          eintrag({ id: "r", entitaet: "ressource", quartier: "Enge" }),
          eintrag({ id: "a", entitaet: "aktivitaet" }),
        ],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/agenda/aktivitaet/quartier/enge/");
  });

  it("uses the first Quartier that any row carries", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [
          eintrag({ id: "a" }),
          eintrag({ id: "b", quartier: "Enge" }),
        ],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/agenda/aktivitaet/quartier/enge/");
  });

  it("drops the Quartier filter when no row has one", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [eintrag({ id: "a" })],
        quartierSlugs,
        base: "/",
      }),
    ).toBe("/de/agenda/aktivitaet/");
  });

  it("honours the base path", () => {
    expect(
      ortFussHref({
        kopf: null,
        eintraege: [eintrag({ id: "a", quartier: "Enge" })],
        quartierSlugs,
        base: "/chreis/",
      }),
    ).toBe("/chreis/de/agenda/aktivitaet/quartier/enge/");
  });
});

describe("ortKarteModel", () => {
  const dated = (id: string, day: number) =>
    eintrag({
      id,
      wann: wann(
        `Do ${day}.11.`,
        "18:00",
        `2026-11-${String(day).padStart(2, "0")}T18:00:00+01:00`,
      ),
    });

  it("uses the head and counts only the Aktivitäten", () => {
    const model = ortKarteModel({
      ort: "tp_gz",
      eintraege: [
        dated("b", 12),
        dated("a", 5),
        eintrag({ id: "tp_gz", entitaet: "treffpunkt", titel: "GZ" }),
      ],
      koepfe: { tp_gz: gz },
      quartierSlugs,
      base: "/",
    });
    expect(model.titel).toBe("GZ Wollishofen");
    expect(model.adresse).toBe("Bachstrasse 7, 8038 Zürich");
    expect(model.quartier).toBe("Wollishofen");
    expect(model.anzahl).toBe(2);
    expect(model.zaehlzeile).toBe("2 Aktivitäten an diesem Ort");
    expect(model.zeilen.map((z) => z.id)).toEqual(["a", "b", "tp_gz"]);
    expect(model.fuss).toEqual({
      label: "Alle 2 im GZ Wollishofen",
      href: "/de/treffpunkt/gz-wollishofen/",
    });
  });

  it("keeps the fixed count sentence for one Aktivität", () => {
    const model = ortKarteModel({
      ort: "tp_gz",
      eintraege: [dated("a", 5)],
      koepfe: { tp_gz: gz },
      quartierSlugs,
      base: "/",
    });
    expect(model.zaehlzeile).toBe("1 Aktivitäten an diesem Ort");
  });

  it("titles a head-less place with the address of the first row", () => {
    const model = ortKarteModel({
      ort: "geo:8.5,47.3",
      eintraege: [
        eintrag({ id: "x", titel: "Zeta", adresse: null, quartier: "Enge" }),
        eintrag({
          id: "y",
          titel: "Alpha",
          adresse: "Seestrasse 1, 8002 Zürich",
          quartier: "Enge",
        }),
      ],
      koepfe: {},
      quartierSlugs,
      base: "/",
    });
    // The first row after sorting is Alpha; it is the first one the card shows.
    expect(model.titel).toBe("Seestrasse 1, 8002 Zürich");
    expect(model.adresse).toBeNull();
    expect(model.quartier).toBe("Enge");
    expect(model.fuss.href).toBe("/de/agenda/aktivitaet/quartier/enge/");
  });

  it("splits a venue, street and city into a name and one address line", () => {
    const model = ortKarteModel({
      ort: "geo:8.52,47.34",
      eintraege: [
        eintrag({
          id: "y",
          titel: "Alpha",
          adresse: "FamilienTreff Entlisberg, Butzenstrasse 49, 8038 Zürich",
        }),
      ],
      koepfe: {},
      quartierSlugs,
      base: "/",
    });
    expect(model.titel).toBe("FamilienTreff Entlisberg");
    expect(model.adresse).toBe("Butzenstrasse 49, 8038 Zürich");
  });

  it("falls back to «Gleicher Ort» without any address", () => {
    const model = ortKarteModel({
      ort: "geo:8.5,47.3",
      eintraege: [eintrag({ id: "x" }), eintrag({ id: "y" })],
      koepfe: {},
      quartierSlugs,
      base: "/",
    });
    expect(model.titel).toBe("Gleicher Ort");
    expect(model.fuss.label).toBe("Alle 2 im Gleicher Ort");
  });

  it("uses the same count sentence when the rows are no Aktivitäten", () => {
    const model = ortKarteModel({
      ort: "tp_gz",
      eintraege: [
        eintrag({ id: "r1", entitaet: "ressource" }),
        eintrag({ id: "r2", entitaet: "ressource" }),
      ],
      koepfe: { tp_gz: gz },
      quartierSlugs,
      base: "/",
    });
    expect(model.zaehlzeile).toBe("2 Aktivitäten an diesem Ort");
    expect(model.anzahl).toBe(2);
  });
});

describe("stapelEintraege", () => {
  it("reads rows from feature properties and skips broken ones", () => {
    const rows = stapelEintraege([
      {
        properties: {
          id: "a",
          titel: "A",
          href: "/de/aktivitaet/a/",
          entitaet: "aktivitaet",
          ort: "tp_gz",
          wann: {
            tag: "Do 5.11.",
            zeit: "18:00",
            start: "2026-11-05T17:00:00.000Z",
          },
        },
      },
      { properties: { id: "broken" } },
      { properties: null },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "a",
      entitaet: "aktivitaet",
      wann: { tag: "Do 5.11." },
    });
  });
});

describe("stapelBei", () => {
  const at = (id: string, lon: number, lat: number) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [lon, lat] },
    properties: { id },
  });
  const features = [
    at("a", 8.5, 47.3),
    at("b", 8.5, 47.3),
    at("c", 8.5000004, 47.3000004),
    at("far", 8.6, 47.3),
  ];

  it("collects the features at one spot, within rounding noise", () => {
    expect(
      stapelBei(features, [8.5, 47.3]).map((f) => f.properties?.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("returns nothing where no pin is", () => {
    expect(stapelBei(features, [9, 48])).toEqual([]);
  });
});
