import { describe, expect, it } from "vitest";
import { indexById } from "../src/lib/detail/related";
import type { QuartierDef } from "../src/lib/export/load-config";
import { applyFilter } from "../src/lib/filter/apply";
import { filterRedirectLocation } from "../src/lib/filter/redirect";
import { filterSentence } from "../src/lib/filter/sentence";
import type { FilterState } from "../src/lib/filter/state";
import { listLocs } from "../src/lib/liste/sitemap";
import { ressourcenAbschnitte } from "../src/lib/ressource/abschnitte";
import {
  RESSOURCENART_KEYS,
  type RessourcenartDef,
} from "../src/lib/ressource/arten";
import type { JoinedEntity } from "../src/lib/types";
import {
  alleLabel,
  LIMIT_NARROW,
  LIMIT_WIDE,
  sectionLimit,
} from "../src/scripts/ressourcen-client";

function ressource(
  id: string,
  art: string,
  over: Partial<JoinedEntity> = {},
): JoinedEntity {
  return {
    id,
    external_id: id,
    source: "src-a",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "ressource",
    slug: id,
    titel: { de: id },
    ressourcenart: art,
    ...over,
  };
}

const arten: RessourcenartDef[] = RESSOURCENART_KEYS.map((key) => ({
  key,
  titelDe: key,
  beschreibungDe: `${key}.`,
}));

function state(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: "ressource",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

describe("ressourcenAbschnitte", () => {
  it("keeps the configured order, skips empty sections and sorts by title", () => {
    const sections = ressourcenAbschnitte(
      [
        ressource("Zentrum", "unterstuetzung"),
        ressource("Atelier", "raeume"),
        ressource("Anlaufstelle", "unterstuetzung"),
        ressource("Fonds", "finanzierung"),
        { ...ressource("Park", "raeume"), entitaet: "treffpunkt" },
      ],
      arten,
    );
    expect(sections.map((s) => s.art.key)).toEqual([
      "raeume",
      "finanzierung",
      "unterstuetzung",
    ]);
    expect(sections[2]?.eintraege.map((e) => e.id)).toEqual([
      "Anlaufstelle",
      "Zentrum",
    ]);
    expect(sections[0]?.anker).toBe("abschnitt-raeume");
  });

  it("counts grounds from the end so the last section is paper", () => {
    const three = ressourcenAbschnitte(
      [
        ressource("a", "raeume"),
        ressource("b", "material"),
        ressource("c", "wissen"),
      ],
      arten,
    );
    expect(three.map((s) => s.grund)).toEqual(["papier", "hell", "papier"]);
    const two = ressourcenAbschnitte(
      [ressource("a", "raeume"), ressource("b", "wissen")],
      arten,
    );
    expect(two.map((s) => s.grund)).toEqual(["hell", "papier"]);
    expect(ressourcenAbschnitte([], arten)).toEqual([]);
  });
});

describe("Ort filter on Ressourcen", () => {
  const quartiere: QuartierDef[] = [
    { name: "Enge", slug: "enge", kreis: 2 } as QuartierDef,
    { name: "Hard", slug: "hard", kreis: 4 } as QuartierDef,
  ];
  const stadtweit = ressource("Fonds", "finanzierung");
  const inEnge = ressource("NBH Enge", "unterstuetzung", { quartier: "Enge" });
  const inHard = ressource("NBH Hard", "unterstuetzung", { quartier: "Hard" });
  const all = [stadtweit, inEnge, inHard];
  const byId = indexById(all);
  const ids = (s: FilterState) =>
    applyFilter(all, s, byId, {
      mount: "liste",
      now: new Date("2026-11-16T12:00:00Z"),
      quartiere,
    }).map((e) => e.id);

  it("keeps Ressourcen without a Quartier in every Ort", () => {
    expect(ids(state({ quartier: "enge" }))).toEqual(["Fonds", "NBH Enge"]);
    expect(ids(state({ kreis: 4 }))).toEqual(["Fonds", "NBH Hard"]);
    expect(ids(state())).toEqual(["Fonds", "NBH Enge", "NBH Hard"]);
  });

  it("does not keep other types without a Quartier", () => {
    const tp: JoinedEntity = { ...stadtweit, id: "tp", entitaet: "treffpunkt" };
    expect(
      applyFilter([tp], state({ typ: "treffpunkt", quartier: "enge" }), byId, {
        mount: "liste",
        now: new Date("2026-11-16T12:00:00Z"),
        quartiere,
      }),
    ).toEqual([]);
  });
});

describe("filter sentence on the Ressourcen page", () => {
  const base = {
    mount: "ressourcen" as const,
    count: null,
    von: null,
    today: "2026-11-16",
    satzByKey: new Map([["essen", "zum Essen"]]),
    quartierNameBySlug: new Map([["enge", "Enge"]]),
    kreisByQuartierSlug: new Map([["enge", 2]]),
  };

  it("names the place without a count or a category part", () => {
    expect(filterSentence({ ...base, state: state() })).toEqual([
      { kind: "text", text: "Ressourcen in " },
      {
        kind: "value",
        text: "ganz Zürich",
        section: "ort",
        ariaLabel: "Ort ändern: ganz Zürich",
      },
    ]);
    expect(filterSentence({ ...base, state: state({ kreis: 2 }) })[0]).toEqual({
      kind: "text",
      text: "Ressourcen im ",
    });
  });

  it("names an old category as plain text", () => {
    const parts = filterSentence({
      ...base,
      state: state({ quartier: "enge", kategorien: ["essen"] }),
    });
    expect(parts.at(-1)).toEqual({ kind: "text", text: " zum Essen" });
    expect(parts.filter((p) => p.kind === "value")).toHaveLength(1);
  });
});

describe("Filter-Blatt on the Ressourcen page", () => {
  const ctx = {
    base: "/",
    now: new Date("2026-11-16T12:00:00Z"),
    allowedKeys: new Set(["essen"]),
    quartierSlugs: new Set(["enge"]),
    allowedKreis: new Set([2, 4]),
  };

  it("goes to the Ressourcen page with Ort only", () => {
    expect(
      filterRedirectLocation(
        new URLSearchParams(
          "mount=ressourcen&typ=ressource&ort=kreis-4&kategorie=essen",
        ),
        ctx,
      ),
    ).toBe("/de/liste/ressource/kreis/4/");
    expect(
      filterRedirectLocation(
        new URLSearchParams("mount=ressourcen&ort=stadt"),
        ctx,
      ),
    ).toBe("/de/liste/ressource/");
  });
});

describe("Ressourcen sitemap", () => {
  it("lists one Ressourcen page and no category facets", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      ressource(`r${String(i).padStart(2, "0")}`, "wissen", {
        kategorien: ["essen"],
      }),
    );
    const locs = listLocs(
      many,
      "/",
      null,
      [{ key: "essen", labelDe: "Essen" } as never],
      [],
    );
    expect(locs).toContain("/de/liste/ressource/");
    expect(locs).not.toContain("/de/liste/ressource/2/");
    expect(
      locs.some((l) => l.startsWith("/de/liste/ressource/kategorie/")),
    ).toBe(false);
  });
});

describe("Alle anzeigen", () => {
  it("shows six cards on wide screens and two below", () => {
    expect(sectionLimit(true)).toBe(LIMIT_WIDE);
    expect(sectionLimit(false)).toBe(LIMIT_NARROW);
    expect(LIMIT_WIDE).toBe(6);
    expect(LIMIT_NARROW).toBe(2);
    expect(alleLabel(14)).toBe("Alle 14 anzeigen");
  });
});
