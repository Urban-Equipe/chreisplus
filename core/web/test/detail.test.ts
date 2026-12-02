import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { beschreibungDe, slugOf, titelDe } from "../src/lib/detail/accessors";
import { bildNachweis } from "../src/lib/detail/bild-nachweis";
import { assertUniqueSlugs } from "../src/lib/detail/collisions";
import {
  activityAddressHeading,
  BESCHREIBUNG_MAX,
  beschreibungBlocks,
  capBeschreibung,
  formatStandVisible,
  formatWallClock,
  formatWallDate,
  formatWallDateLong,
  formatWallTime,
  provenanceQuelleLinks,
  quelleLinkText,
} from "../src/lib/detail/format";
import { buildJsonLd, serializeJsonLd } from "../src/lib/detail/jsonld";
import {
  canonicalUrl,
  entityPath,
  staticPathsFor,
  treffpunktCalendarPath,
} from "../src/lib/detail/paths";
import {
  relatedAktivitaeten,
  relatedRessourcen,
} from "../src/lib/detail/related";
import { buildSeoFiles } from "../src/lib/detail/seo-files";
import {
  allowedDomainsFromSite,
  parseSiteOrigin,
} from "../src/lib/detail/site";
import {
  externalLinkLabel,
  formatMerkmalValueParts,
  normalizeWebsiteInput,
  safeTelefon,
  treffpunktDetails,
} from "../src/lib/detail/treffpunkt-model";
import { cardModel } from "../src/lib/liste/card";
import { entityMediaUrl } from "../src/lib/media-url";
import type { JoinedEntity } from "../src/lib/types";
import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";

function entity(over: Partial<JoinedEntity> = {}): JoinedEntity {
  return {
    id: "tp_park",
    external_id: "src-a:park-1",
    source: "src-a",
    last_seen: "2026-08-28T12:00:00+02:00",
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: "park",
    titel: { de: "Park" },
    ...over,
  };
}

const park = entity({
  adresse: "Teststrasse 1",
  lat: 47.38,
  lon: 8.54,
  beschreibung: { de: `${"a".repeat(160)}XYZPARK` },
});

const org = entity({
  id: "og_src-a",
  external_id: "src-a:src-a",
  entitaet: "organisation",
  slug: "src-a",
  name: "Quelle A",
  website: "https://example.org",
  titel: undefined,
});

const woche = entity({
  id: "ak_woche",
  external_id: "src-a:event-2",
  entitaet: "aktivitaet",
  slug: "woche",
  titel: { de: "Wöchentlich" },
  treffpunkt_id: "tp_park",
  start: "2026-09-02T18:00:00+02:00",
  weblokalisierung: "https://example.org/woche",
});

const kurs = entity({
  id: "ak_kurs",
  external_id: "src-a:event-1",
  entitaet: "aktivitaet",
  slug: "kurs",
  titel: { de: "Kurs" },
  start: "2026-09-01T18:00:00+02:00",
  weblokalisierung: "https://example.org/kurs",
});

const verein = entity({
  id: "ak_verein",
  external_id: "src-a:event-3",
  entitaet: "aktivitaet",
  slug: "verein",
  titel: { de: "Vereinsanlass" },
  organisation_id: "og_src-a",
  start: "2026-09-03T19:00:00+02:00",
});

const kueche = entity({
  id: "rs_kueche",
  external_id: "src-a:kueche-1",
  entitaet: "ressource",
  slug: "kueche",
  titel: { de: "Küche" },
  treffpunkt_id: "tp_park",
  ressourcenart: "raeume",
});

const noLocation = entity({
  id: "ak_noloc",
  external_id: "src-a:event-noloc",
  entitaet: "aktivitaet",
  slug: "noloc",
  titel: { de: "Ohne Ort" },
  start: "2026-09-04T12:00:00+02:00",
});

const wissen = entity({
  id: "rs_wissen",
  external_id: "src-a:wissen-1",
  entitaet: "ressource",
  slug: "wissen",
  titel: { de: "Wissen" },
  ressourcenart: "wissen",
});

const allEntities = [
  park,
  org,
  woche,
  kurs,
  verein,
  kueche,
  noLocation,
  wissen,
];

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
  function graphemeCount(value: string): number {
    return [
      ...new Intl.Segmenter("de", { granularity: "grapheme" }).segment(value),
    ].length;
  }

  it("preserves text at or below the 160 grapheme limit", () => {
    expect(BESCHREIBUNG_MAX).toBe(160);
    expect(capBeschreibung("kurz")).toBe("kurz");
    expect(capBeschreibung("a".repeat(160))).toBe("a".repeat(160));
  });

  it("hard-cuts when the only whitespace is early before a long token", () => {
    const full = `Kurs https://example.org/${"x".repeat(200)}`;
    const capped = capBeschreibung(full);

    expect(graphemeCount(full)).toBeGreaterThan(160);
    expect(capped.endsWith("…")).toBe(true);
    expect(graphemeCount(capped)).toBe(160);
    expect(capped.startsWith("Kurs https://")).toBe(true);
    expect(capped).not.toBe("Kurs …");
    expect(capped).toBe(`${full.slice(0, 159)}…`);
  });

  it("does not break at non-breaking space", () => {
    const nbsp = "\u00A0";
    const full = `${"a".repeat(100)}${nbsp}${"b".repeat(100)}`;
    const capped = capBeschreibung(full);

    expect(graphemeCount(full)).toBeGreaterThan(160);
    expect(capped.endsWith("…")).toBe(true);
    expect(graphemeCount(capped)).toBe(160);
    expect(capped).toBe(`${"a".repeat(100)}${nbsp}${"b".repeat(58)}…`);
  });

  it("truncates German sentences at the last whitespace before the limit", () => {
    const full =
      `${"Im Quartierzentrum gibt es jeden Dienstag ein offenes Treffen für alle Nachbarinnen und Nachbarn. ".repeat(3)}` +
      "Am Ende kommt noch ein längerer Satz, der über die Grenze hinausgeht.";
    const capped = capBeschreibung(full);
    const body = capped.slice(0, -1);
    const next = full.slice(body.length, body.length + 1);

    expect(graphemeCount(full)).toBeGreaterThan(160);
    expect(graphemeCount(capped)).toBeLessThanOrEqual(160);
    expect(capped.endsWith("…")).toBe(true);
    expect(next === "" || /\s/u.test(next)).toBe(true);
    expect(full.startsWith(body)).toBe(true);
  });

  it("does not leave a mid-word suffix before the ellipsis", () => {
    const full = `${"Wort ".repeat(40)}Ende`;
    const capped = capBeschreibung(full);
    const body = capped.slice(0, -1);
    const next = full.slice(body.length, body.length + 1);

    expect(graphemeCount(full)).toBeGreaterThan(160);
    expect(capped.endsWith("…")).toBe(true);
    expect(next === "" || /\s/u.test(next)).toBe(true);
    expect(graphemeCount(capped)).toBeLessThanOrEqual(160);
  });

  it("falls back to a hard cut for a single unbroken token", () => {
    const full = `${"Z".repeat(200)}`;
    const capped = capBeschreibung(full);

    expect(capped.endsWith("…")).toBe(true);
    expect(graphemeCount(capped)).toBe(160);
    expect(capped).toBe(`${"Z".repeat(159)}…`);
  });

  it("counts Unicode grapheme clusters safely with the ellipsis", () => {
    const full = `${"a".repeat(158)}😀 und mehr Text danach`;
    const capped = capBeschreibung(full);

    expect(capped.endsWith("…")).toBe(true);
    expect(graphemeCount(capped)).toBeLessThanOrEqual(160);
    expect(capped).toContain("😀");
    expect(capped).not.toContain("danach");
  });
});

describe("beschreibungBlocks", () => {
  it("drops a leading blockquote marker", () => {
    expect(
      beschreibungBlocks("Geteilt:\n\n> WhatsApp-Gruppe Spielabende"),
    ).toEqual([
      { kind: "p", parts: [{ kind: "text", text: "Geteilt:" }] },
      {
        kind: "p",
        parts: [{ kind: "text", text: "WhatsApp-Gruppe Spielabende" }],
      },
    ]);
  });

  it("turns hyphen lines into one list", () => {
    expect(beschreibungBlocks("- Handy\n- Fotos")).toEqual([
      {
        kind: "ul",
        items: [
          [{ kind: "text", text: "Handy" }],
          [{ kind: "text", text: "Fotos" }],
        ],
      },
    ]);
  });

  it("turns a bare URL into a hostname link and keeps the trailing period", () => {
    expect(
      beschreibungBlocks("Infos: https://www.nachbarschaftshilfe.ch/kreis."),
    ).toEqual([
      {
        kind: "p",
        parts: [
          { kind: "text", text: "Infos: " },
          {
            kind: "link",
            href: "https://www.nachbarschaftshilfe.ch/kreis",
            text: "www.nachbarschaftshilfe.ch",
          },
          { kind: "text", text: "." },
        ],
      },
    ]);
  });
});

describe("activityAddressHeading", () => {
  it("uses a digit-free adresse as the heading", () => {
    expect(activityAddressHeading("Quartiertreff Hirslanden", null)).toEqual({
      title: "Quartiertreff Hirslanden",
      line: "",
    });
  });

  it("keeps a house number under Ort", () => {
    expect(activityAddressHeading("Teststrasse 1", "Testquartier")).toEqual({
      title: "Ort",
      line: "Teststrasse 1, Testquartier",
    });
  });

  it("splits the place name from the street and drops a label", () => {
    expect(
      activityAddressHeading(
        "Treffpunkt: Wilder Mann, Freiestrasse 221, 8032 Zürich",
        null,
      ),
    ).toEqual({ title: "Wilder Mann", line: "Freiestrasse 221, 8032 Zürich" });
    expect(
      activityAddressHeading(
        "(weitere Daten vorhanden) Quartierzentrum Bäckeranlage, Hohlstrasse 67, 8004 Zürich",
        null,
      ),
    ).toEqual({
      title: "Quartierzentrum Bäckeranlage",
      line: "Hohlstrasse 67, 8004 Zürich",
    });
  });

  it("names a place once and keeps a street without number as address", () => {
    expect(
      activityAddressHeading(
        "Kanzleiareal, Kanzleiareal, Kanzleistrasse, 8004 Zürich",
        null,
      ),
    ).toEqual({ title: "Kanzleiareal", line: "Kanzleistrasse, 8004 Zürich" });
    expect(
      activityAddressHeading(
        "Start: Campusplatz der Pädagogischen Hochschule Zürich, Europaallee",
        null,
      ),
    ).toEqual({
      title: "Campusplatz der Pädagogischen Hochschule Zürich",
      line: "Europaallee",
    });
  });
});

describe("quelleLinkText", () => {
  it("uses hostname and falls back on invalid URLs", () => {
    expect(quelleLinkText("https://example.org/park")).toBe("example.org");
    expect(quelleLinkText("not a url")).toBe("not a url");
    expect(quelleLinkText("mailto:info@example.org")).toBe(
      "mailto:info@example.org",
    );
  });
});

describe("provenanceQuelleLinks", () => {
  it("lists unique http quellen in array order", () => {
    expect(
      provenanceQuelleLinks({
        quellen: [
          {
            source: "a",
            source_url: "https://a.example/ds",
            external_id: "a:1",
            lizenz: "cc0",
          },
          {
            source: "b",
            source_url: "https://b.example/ds",
            external_id: "b:9",
            lizenz: "cc0",
          },
          {
            source: "a",
            source_url: "https://a.example/ds",
            external_id: "a:1",
            lizenz: "cc0",
          },
        ],
      }),
    ).toEqual([
      { href: "https://a.example/ds", text: "a.example" },
      { href: "https://b.example/ds", text: "b.example" },
    ]);
  });

  it("falls back to a single source_url", () => {
    expect(
      provenanceQuelleLinks({ source_url: "https://example.org/park" }),
    ).toEqual([{ href: "https://example.org/park", text: "example.org" }]);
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
    expect(formatWallClock("2026-09-01T18:00:00+02:00")).toBe(
      "01.09.2026 18:00",
    );
  });

  it("formats date-only ISO as DD.MM.YYYY", () => {
    expect(formatWallClock("2026-09-02")).toBe("02.09.2026");
  });

  it("returns empty string when the string does not parse", () => {
    expect(formatWallClock("not-a-date")).toBe("");
  });
});

describe("formatWallDate", () => {
  it("returns DD.MM.YYYY without the clock", () => {
    expect(formatWallDate("2026-09-01T18:00:00+02:00")).toBe("01.09.2026");
  });

  it("returns empty string when the string does not parse", () => {
    expect(formatWallDate("not-a-date")).toBe("");
  });
});

describe("formatWallDateLong", () => {
  it("returns weekday, day, month name, and year from the wall date", () => {
    expect(formatWallDateLong("2026-12-02T16:00:00+01:00")).toBe(
      "Mittwoch, 2. Dezember 2026",
    );
  });

  it("returns empty string when the string does not parse", () => {
    expect(formatWallDateLong("not-a-date")).toBe("");
  });
});

describe("formatWallTime", () => {
  it("returns HH:MM from a datetime", () => {
    expect(formatWallTime("2026-09-01T18:00:00+02:00")).toBe("18:00");
  });

  it("returns empty string for a date-only value", () => {
    expect(formatWallTime("2026-09-02")).toBe("");
  });
});

describe("parseSiteOrigin", () => {
  it("accepts an origin and rejects a path", () => {
    expect(parseSiteOrigin(undefined)).toBeNull();
    expect(parseSiteOrigin("")).toBeNull();
    expect(parseSiteOrigin("https://chreisplus.test")).toBe(
      "https://chreisplus.test",
    );
    expect(parseSiteOrigin("https://chreisplus.test/")).toBe(
      "https://chreisplus.test",
    );
    expect(() => parseSiteOrigin("https://chreisplus.test/de")).toThrow(
      /CHREISPLUS_SITE/,
    );
    expect(() => parseSiteOrigin("not-a-url")).toThrow(/CHREISPLUS_SITE/);
  });
});

describe("allowedDomainsFromSite", () => {
  it("maps the public origin so Astro trusts forwarded HTTPS behind Caddy", () => {
    expect(allowedDomainsFromSite(null)).toEqual([]);
    expect(allowedDomainsFromSite("https://chreisplus.test")).toEqual([
      { hostname: "chreisplus.test", protocol: "https" },
    ]);
    expect(allowedDomainsFromSite("https://stadt.example.org:8443")).toEqual([
      { hostname: "stadt.example.org", protocol: "https", port: "8443" },
    ]);
    expect(allowedDomainsFromSite("http://127.0.0.1:4321")).toEqual([
      { hostname: "127.0.0.1", protocol: "http", port: "4321" },
    ]);
  });
});

describe("entityPath and canonicalUrl", () => {
  it("namespaces by type and keeps a trailing slash", () => {
    expect(entityPath("treffpunkt", "park", "/")).toBe("/de/treffpunkt/park/");
    expect(treffpunktCalendarPath("park", "/")).toBe(
      "/de/kalender/treffpunkt/park/",
    );
    expect(entityPath("aktivitaet", "kurs", "/chreisplus/")).toBe(
      "/chreisplus/de/aktivitaet/kurs/",
    );
    expect(
      canonicalUrl("/de/treffpunkt/park/", "https://chreisplus.test"),
    ).toBe("https://chreisplus.test/de/treffpunkt/park/");
    expect(canonicalUrl("/de/treffpunkt/park/", null)).toBe(
      "/de/treffpunkt/park/",
    );
  });
});

describe("assertUniqueSlugs", () => {
  it("fails only for the same routed type", () => {
    const a = entity({ id: "tp_a", slug: "park", entitaet: "treffpunkt" });
    const b = entity({ id: "tp_b", slug: "park", entitaet: "treffpunkt" });
    const ak = entity({ id: "ak_park", slug: "park", entitaet: "aktivitaet" });
    expect(() => assertUniqueSlugs([a, ak])).not.toThrow();
    expect(() => assertUniqueSlugs([a, b])).toThrow(/tp_a/);
    expect(() => assertUniqueSlugs([a, b])).toThrow(/tp_b/);
  });
});

describe("staticPathsFor", () => {
  it("yields slug from entity", () => {
    const paths = staticPathsFor("treffpunkt", [entity()]);
    expect(paths[0].params.slug).toBe("park");
  });
});

describe("related lookups", () => {
  it("lists related Aktivitäten by slug and Ressourcen for a Treffpunkt", () => {
    const relatedAk = relatedAktivitaeten("tp_park", allEntities);
    expect(relatedAk.map((e) => e.slug)).toEqual(["woche"]);
    expect(relatedAk.every((e) => e.entitaet === "aktivitaet")).toBe(true);

    const relatedRs = relatedRessourcen("tp_park", allEntities);
    expect(relatedRs.map((e) => e.slug)).toContain("kueche");
  });

  it("treats related Aktivitäten as a remaining mini-agenda", () => {
    const src = readFileSync(
      join(webRoot, "src/pages/de/treffpunkt/[slug].astro"),
      "utf8",
    );
    expect(src).toContain("relatedAktivitaetenRemaining");
    expect(src).toContain("Keine Termine in den nächsten 4 Wochen.");
    expect(src).toContain("AgendaDayGroups");
    expect(src).not.toContain("sortByTitelDe(relatedAktivitaeten");
  });
});

describe("treffpunktDetails", () => {
  it("omits unsafe website schemes", () => {
    const details = treffpunktDetails(
      entity({
        kontakt: {
          website: "javascript:alert(1)",
          email: "park@example.org",
          telefonnummern: ["+41 44 111 22 33"],
        },
      }),
    );
    expect(details?.kontakt?.website).toBeNull();
    expect(details?.kontakt?.email?.href).toBe("mailto:park@example.org");
  });

  it("normalizes scheme-less DNS hosts for kontakt.website only", () => {
    const details = treffpunktDetails(
      entity({
        kontakt: {
          website: "beispiel.test/nullpunkt-info",
          email: null,
          telefonnummern: [],
        },
      }),
    );
    expect(details?.kontakt?.website).toEqual({
      href: "https://beispiel.test/nullpunkt-info",
      label: "beispiel.test/nullpunkt-info",
    });
  });

  it("produces valid website, mail and telephone links", () => {
    const details = treffpunktDetails(
      entity({
        kontakt: {
          website: "www.example.org/park-info",
          email: "park@example.org",
          telefonnummern: ["+41 44 111 22 33", "ohne ziffern"],
        },
      }),
    );
    expect(details?.kontakt?.website).toEqual({
      href: "https://www.example.org/park-info",
      label: "www.example.org/park-info",
    });
    expect(details?.kontakt?.email).toEqual({
      href: "mailto:park@example.org",
      label: "park@example.org",
    });
    expect(details?.kontakt?.telefone).toEqual([
      { kind: "link", href: "tel:+41441112233", label: "+41 44 111 22 33" },
      { kind: "text", text: "ohne ziffern" },
    ]);
  });

  it("skips oeffnungszeiten with null or empty bezeichnung.de", () => {
    const details = treffpunktDetails(
      entity({
        oeffnungszeiten: [
          {
            bezeichnung: { de: null },
            wochentage: { montag: "09:00–17:00" },
          },
          {
            bezeichnung: {},
            wochentage: { dienstag: "10:00–16:00" },
          },
          {
            bezeichnung: { de: "Schalter" },
            wochentage: { mittwoch: "10:00–16:00" },
          },
        ],
      }),
    );
    expect(details?.oeffnungszeiten.map((plan) => plan.label)).toEqual([
      "Schalter",
    ]);
  });

  it("drops empty weekdays and empty feature values", () => {
    const details = treffpunktDetails(
      entity({
        oeffnungszeiten: [
          {
            bezeichnung: { de: "Gebäude" },
            wochentage: {
              montag: null,
              dienstag: "09:00–17:00",
              samstag: "",
            },
          },
        ],
        merkmale: [
          {
            gruppe: "ausstattung",
            bezeichnung: { de: "Leer" },
            werte: ["", "  "],
          },
          {
            gruppe: "hinweis",
            bezeichnung: { de: "Hinweis" },
            werte: ["sichtbar"],
          },
        ],
      }),
    );
    expect(details?.oeffnungszeiten[0]?.tage).toEqual([
      { label: "Dienstag", value: "09:00–17:00" },
    ]);
    expect(details?.merkmale.ausstattung).toEqual([]);
    expect(details?.merkmale.hinweis).toEqual([
      { label: "Hinweis", values: ["sichtbar"] },
    ]);
  });

  it("preserves configured labels and source order within groups", () => {
    const details = treffpunktDetails(
      entity({
        merkmale: [
          {
            gruppe: "ausstattung",
            bezeichnung: { de: "Erstes Merkmal" },
            werte: ["A"],
          },
          {
            gruppe: "zielgruppe",
            bezeichnung: { de: "Zielgruppe" },
            werte: ["Kinder"],
          },
          {
            gruppe: "ausstattung",
            bezeichnung: { de: "Zweites Merkmal" },
            werte: ["B"],
          },
        ],
      }),
    );
    expect(details?.merkmale.ausstattung.map((item) => item.label)).toEqual([
      "Erstes Merkmal",
      "Zweites Merkmal",
    ]);
    expect(details?.merkmale.zielgruppe[0]?.label).toBe("Zielgruppe");
  });

  it("omits the open-data Anreise (ZVV) row", () => {
    const details = treffpunktDetails(
      entity({
        merkmale: [
          {
            gruppe: "hinweis",
            bezeichnung: { de: "Anreise (ZVV)" },
            werte: [
              "Heinrichstrasse 238",
              "https://www.zvv.ch/de/fahrplan.html",
            ],
          },
          {
            gruppe: "hinweis",
            bezeichnung: { de: "Hinweis" },
            werte: ["sichtbar"],
          },
        ],
      }),
    );
    expect(details?.merkmale.hinweis).toEqual([
      { label: "Hinweis", values: ["sichtbar"] },
    ]);
  });

  it("returns null when all structures are empty", () => {
    expect(
      treffpunktDetails(
        entity({
          kontakt: { website: "mailto:nope@example.org" },
          oeffnungszeiten: [
            {
              bezeichnung: { de: "Leer" },
              wochentage: { montag: null },
            },
          ],
          merkmale: [],
        }),
      ),
    ).toBeNull();
  });
});

describe("normalizeWebsiteInput", () => {
  it("accepts scheme-less www and DNS host forms", () => {
    expect(normalizeWebsiteInput("www.example.org/park-info")).toBe(
      "https://www.example.org/park-info",
    );
    expect(normalizeWebsiteInput("beispiel.test/oev")).toBe(
      "https://beispiel.test/oev",
    );
  });

  it("rejects unsafe schemes and prose", () => {
    expect(normalizeWebsiteInput("javascript:alert(1)")).toBeNull();
    expect(normalizeWebsiteInput("not a host")).toBeNull();
  });
});

describe("externalLinkLabel", () => {
  it("distinguishes destinations by host and path", () => {
    expect(externalLinkLabel("https://example.org/park-info")).toBe(
      "example.org/park-info",
    );
    expect(externalLinkLabel("https://example.org/barrierefreiheit")).toBe(
      "example.org/barrierefreiheit",
    );
    expect(
      externalLinkLabel("https://example.org/search?q=barrierefreiheit"),
    ).toBe("example.org/search?q=barrierefreiheit");
  });
});

describe("safeTelefon", () => {
  it("accepts common formatting within digit bounds", () => {
    expect(safeTelefon("+41 (44) 111-22-33")).toEqual({
      href: "tel:+41441112233",
      label: "+41 (44) 111-22-33",
    });
    expect(safeTelefon("044 111 22 33")).toEqual({
      href: "tel:0441112233",
      label: "044 111 22 33",
    });
  });

  it("rejects prose, multiples and out-of-range digit counts", () => {
    expect(safeTelefon("Tel. nur werktags 9–12")).toBeNull();
    expect(safeTelefon("+41 44 111 22 33 / +41 44 999 88 77")).toBeNull();
    expect(safeTelefon("12345")).toBeNull();
    expect(safeTelefon("+41 44 111 22 33 44 556")).toBeNull();
  });
});

describe("detail.css grid contract", () => {
  it("gives Treffpunkt facts a 10rem term column", () => {
    const css = readFileSync(join(webRoot, "src/styles/detail-b2.css"), "utf8");
    expect(css).toMatch(
      /\.detail-fakten__zeile\s*\{[^}]*grid-template-columns:\s*10rem minmax\(0, 1fr\);/su,
    );
  });

  it("preserves cleaned BR line breaks in detail values", () => {
    const css = readFileSync(join(webRoot, "src/styles/detail-b2.css"), "utf8");
    expect(css).toMatch(
      /\.detail-fakten dd\s*\{[^}]*white-space:\s*pre-line;/su,
    );
  });

  it("preserves html_text line breaks in Treffpunkt description", () => {
    const css = readFileSync(join(webRoot, "src/styles/detail.css"), "utf8");
    expect(css).toMatch(
      /\.detail-prose__beschreibung\s*\{[^}]*white-space:\s*pre-line;/su,
    );
    const page = readFileSync(
      join(webRoot, "src/pages/de/treffpunkt/[slug].astro"),
      "utf8",
    );
    const prose = readFileSync(
      join(webRoot, "src/components/BeschreibungProse.astro"),
      "utf8",
    );
    const abschnitte = readFileSync(
      join(webRoot, "src/components/TreffpunktAbschnitte.astro"),
      "utf8",
    );
    expect(page).toContain("<TreffpunktAbschnitte");
    expect(abschnitte).toContain("<BeschreibungProse");
    expect(prose).toContain('class="detail-prose__beschreibung"');
    expect(prose).toContain('aria-expanded="false"');
    expect(prose).toContain("Weiterlesen");
    expect(prose).toContain("Weniger anzeigen");
    expect(prose).toContain("node.inert = true");
    expect(prose).toContain("detail-prose__rest");
    expect(prose).toContain("clearClipConcealment");
    expect(css).toContain("--beschreibung-cap: 18.5rem");
    expect(css).toContain("--beschreibung-cap: 21.5rem");
  });
});

describe("formatMerkmalValueParts", () => {
  it("turns pure external URLs into host-and-path labels", () => {
    expect(formatMerkmalValueParts("https://www.zvv.ch/de/index.html")).toEqual(
      [
        {
          kind: "link",
          href: "https://www.zvv.ch/de/index.html",
          label: "www.zvv.ch/de/index.html",
        },
      ],
    );
    expect(formatMerkmalValueParts("www.beispiel.test/oev")).toEqual([
      {
        kind: "link",
        href: "https://www.beispiel.test/oev",
        label: "www.beispiel.test/oev",
      },
    ]);
  });

  it("preserves surrounding text for embedded URLs", () => {
    expect(
      formatMerkmalValueParts(
        "Code 3 - teilweise (https://example.org/barrierefreiheit)",
      ),
    ).toEqual([
      { kind: "text", text: "Code 3 - teilweise (" },
      {
        kind: "link",
        href: "https://example.org/barrierefreiheit",
        label: "example.org/barrierefreiheit",
      },
      { kind: "text", text: ")" },
    ]);
  });

  it("labels same host with different paths distinctly", () => {
    const a = formatMerkmalValueParts("https://example.org/park-info");
    const b = formatMerkmalValueParts("https://example.org/barrierefreiheit");
    expect(a[0]).toMatchObject({
      kind: "link",
      label: "example.org/park-info",
    });
    expect(b[0]).toMatchObject({
      kind: "link",
      label: "example.org/barrierefreiheit",
    });
  });

  it("never emits unsafe URL schemes as links", () => {
    expect(formatMerkmalValueParts("javascript:alert(1)")).toEqual([
      { kind: "text", text: "javascript:alert(1)" },
    ]);
  });

  it("keeps numeric, dimensional, and filename tokens as plain text", () => {
    for (const value of ["3.2", "2.5", "1.5m", "Spielplatz.jpg"]) {
      expect(formatMerkmalValueParts(value)).toEqual([
        { kind: "text", text: value },
      ]);
    }
  });

  it("rejects scheme-less DNS hosts outside explicit www prefix", () => {
    expect(formatMerkmalValueParts("beispiel.test/oev")).toEqual([
      { kind: "text", text: "beispiel.test/oev" },
    ]);
    expect(
      formatMerkmalValueParts("Code 3 (beispiel.test/barrierefreiheit)"),
    ).toEqual([
      { kind: "text", text: "Code 3 (beispiel.test/barrierefreiheit)" },
    ]);
  });
});

describe("TreffpunktAbschnitte component", () => {
  it("renders closed accordion sections with definition rows", () => {
    const component = readFileSync(
      join(webRoot, "src/components/TreffpunktAbschnitte.astro"),
      "utf8",
    );
    // APG accordion: the button sits inside the heading, never a heading
    // inside <summary> (screen readers read that title twice).
    expect(component).not.toMatch(/<summary[\s>]/);
    expect(component).not.toMatch(/<details[\s>]/);
    for (const [titel, id] of [
      ["Beschreibung", "beschreibung"],
      ["Öffnungszeiten", "oeffnungszeiten"],
      ["Ausstattung", "ausstattung"],
      ["Zugänglichkeit", "zugaenglichkeit"],
      ["Kontakt", "kontakt"],
    ]) {
      expect(component).toMatch(
        new RegExp(
          `<h2 class="detail-abschnitt__titel"[^>]*>\\s*<button type="button" class="detail-abschnitt__schalter" aria-expanded="false" aria-controls="abschnitt-${id}">\\s*<span class="detail-abschnitt__name">${titel}</span>`,
        ),
      );
      expect(component).toContain(
        `<div class="detail-abschnitt__panel" id="abschnitt-${id}" hidden="until-found">`,
      );
    }
    expect(component).not.toContain('aria-expanded="true"');
    expect(component).toContain('class="detail-fakten__zeile"');
    expect(component).toContain(
      'class="detail-abschnitt__zeichen" aria-hidden="true"',
    );
    expect(component).not.toContain('target="_blank"');
    expect(component).not.toContain('rel="noopener noreferrer"');
  });
});

describe("Treffpunkt detail build output", {
  timeout: BUILD_TEST_TIMEOUT,
}, () => {
  it("renders two Quelle marker-links for a clustered Treffpunkt", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-quellen-"));
    try {
      cpSync(mini, dir, { recursive: true });
      writeFileSync(
        join(dir, "data", "treffpunkte", "src-a", "tp_cluster.json"),
        `${JSON.stringify(
          {
            adresse: "Clusterstrasse 1",
            ausserhalb_perimeter: false,
            external_id: "src-a:cluster-1",
            first_seen: "2026-08-28T12:00:00+02:00",
            id: "tp_cluster",
            kategorien: ["meet"],
            lat: 47.381,
            lizenz: "cc0",
            lon: 8.541,
            manuell_bearbeitet: false,
            quellen: [
              {
                source: "b",
                source_url: "https://b.example/ds",
                external_id: "b:9",
                lizenz: "cc0",
              },
              {
                source: "a",
                source_url: "https://a.example/ds",
                external_id: "a:1",
                lizenz: "cc0",
              },
            ],
            slug: "cluster",
            source: "src-a",
            source_url: "https://a.example/ds",
            titel: { de: "Cluster Park" },
          },
          null,
          2,
        )}\n`,
      );
      buildWithSanitizedEnv(dir);
      const html = readFileSync(
        join(clientDist, "de/treffpunkt/cluster/index.html"),
        "utf8",
      );
      const stand = html.slice(
        html.indexOf('class="detail-quellen__stand"'),
        html.indexOf("Stimmt etwas nicht?"),
      );
      expect(stand.match(/<a class="marker-link"/g)).toHaveLength(2);
      expect(html).toContain('href="https://a.example/ds"');
      expect(html).toContain('href="https://b.example/ds"');
      expect(html).toContain(
        'name="eintrag_source" value="src-a https://a.example/ds"',
      );
      const clustered: JoinedEntity = {
        id: "tp_cluster",
        external_id: "src-a:cluster-1",
        source: "src-a",
        last_seen: null,
        first_seen: "2026-08-28T12:00:00+02:00",
        entitaet: "treffpunkt",
        slug: "cluster",
        titel: { de: "Cluster Park" },
        source_url: "https://a.example/ds",
        quellen: [
          {
            source: "a",
            source_url: "https://a.example/ds",
            external_id: "a:1",
            lizenz: "cc0",
          },
          {
            source: "b",
            source_url: "https://b.example/ds",
            external_id: "b:9",
            lizenz: "cc0",
          },
        ],
      };
      const model = cardModel(
        clustered,
        [clustered],
        new Map([["meet", "Treffen"]]),
        "/",
      );
      expect(model.quelleHref).toBe("https://a.example/ds");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("renders committed tp_park Zusatzangaben in generated HTML", () => {
    buildWithSanitizedEnv(mini);
    const html = readFileSync(
      join(clientDist, "de/treffpunkt/park/index.html"),
      "utf8",
    );
    for (const titel of [
      "Kontakt",
      "Öffnungszeiten",
      "Zugänglichkeit",
      "Ausstattung",
    ]) {
      expect(html).toContain(
        `<span class="detail-abschnitt__name">${titel}</span>`,
      );
    }
    expect(html).toContain('href="https://www.example.org/park-info"');
    expect(html).toContain("www.example.org/park-info</a>");
    expect(html).toContain('href="mailto:park@example.org"');
    expect(html).toContain('href="tel:+41441112233"');
    expect(html).toContain("Tel. nur werktags 9–12");
    expect(html).toContain("<dt>Dienstag</dt>");
    expect(html).toContain("example.org/barrierefreiheit");
    expect(html).toContain("www.zvv.ch/de/index.html");
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('class="detail-fakten__zeile"');
    expect(html).not.toMatch(/href="mailto:[^"]*javascript/);
  });
});

function requireJsonLd(
  input: Parameters<typeof buildJsonLd>[0],
): Record<string, unknown> {
  const ld = buildJsonLd(input);
  if (ld === null) {
    throw new Error("expected JSON-LD");
  }
  return ld;
}

describe("buildJsonLd", () => {
  const base = "/";
  const site = null;
  const parkCanonical = canonicalUrl(
    entityPath("treffpunkt", "park", base),
    site,
  );

  it("builds Place JSON-LD for a Treffpunkt without description", () => {
    const ld = requireJsonLd({
      entity: park,
      entities: allEntities,
      base,
      site,
    });
    expect(ld["@type"]).toBe("Place");
    expect(ld.name).toBe("Park");
    expect(JSON.stringify(ld)).not.toContain("description");
    expect((ld.geo as { latitude: number }).latitude).toBe(47.38);
  });

  it("adds sameAs, email and telephone from structured kontakt", () => {
    const ld = requireJsonLd({
      entity: entity({
        kontakt: {
          website: "https://example.org/park-info",
          email: "park@example.org",
          telefonnummern: ["+41 44 111 22 33"],
        },
      }),
      entities: allEntities,
      base,
      site,
    });
    expect(ld.url).toBe(parkCanonical);
    expect(ld.sameAs).toBe("https://example.org/park-info");
    expect(ld.email).toBe("park@example.org");
    expect(ld.telephone).toBe("+41 44 111 22 33");
    expect(JSON.stringify(ld)).not.toContain("merkmale");
    expect(JSON.stringify(ld)).not.toContain("montag");
  });

  it("prefers Treffpunkt @id for Aktivität location", () => {
    const ld = requireJsonLd({
      entity: woche,
      entities: allEntities,
      base,
      site,
    });
    const location = ld.location as Record<string, unknown>;
    expect(location["@id"]).toBe(parkCanonical);
    expect(location.name).toBe("Park");
  });

  it("omits JSON-LD when an Aktivität has no visible start date", () => {
    const offen = entity({
      id: "ak_offen",
      entitaet: "aktivitaet",
      slug: "offen",
      titel: { de: "Offener Treff" },
      treffpunkt_id: "tp_park",
    });
    expect(
      buildJsonLd({ entity: offen, entities: [offen, park], base, site }),
    ).toBe(null);
  });

  it("uses VirtualLocation when only weblokalisierung is set", () => {
    const ld = requireJsonLd({
      entity: kurs,
      entities: allEntities,
      base,
      site,
    });
    const location = ld.location as Record<string, unknown>;
    expect(location["@type"]).toBe("VirtualLocation");
  });

  it("falls back to Organisation name for location and organizer", () => {
    const ld = requireJsonLd({
      entity: verein,
      entities: allEntities,
      base,
      site,
    });
    const location = ld.location as Record<string, unknown>;
    const organizer = ld.organizer as Record<string, unknown>;
    expect(location.name).toBe("Quelle A");
    expect(organizer.name).toBe("Quelle A");
    expect(organizer.url).toBe("https://example.org");
  });

  it("uses organisation address before VirtualLocation", () => {
    const haus = entity({
      id: "og_haus",
      entitaet: "organisation",
      slug: "haus",
      name: "Haus",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
      titel: undefined,
    });
    const kursAtHaus = entity({
      id: "ak_haus",
      entitaet: "aktivitaet",
      slug: "haus-kurs",
      organisation_id: "og_haus",
      weblokalisierung: "https://haus.example/kurs",
      start: "2026-09-01T18:00:00+02:00",
    });
    const ld = requireJsonLd({
      entity: kursAtHaus,
      entities: [kursAtHaus, haus],
      base,
      site,
    });
    expect(ld.location).toEqual({
      "@type": "Place",
      address: "Langmauerstrasse 7, 8006 Zürich",
    });
  });

  it("omits location when none of the four inputs resolve", () => {
    const ld = requireJsonLd({
      entity: noLocation,
      entities: allEntities,
      base,
      site,
    });
    expect("location" in ld).toBe(false);
  });

  it("links Ressource containedInPlace to Treffpunkt canonical", () => {
    const ld = requireJsonLd({
      entity: kueche,
      entities: allEntities,
      base,
      site,
    });
    const contained = ld.containedInPlace as Record<string, unknown>;
    expect(contained["@id"]).toBe(parkCanonical);
  });

  it("types wissen Ressourcen as Place", () => {
    const ld = requireJsonLd({
      entity: wissen,
      entities: allEntities,
      base,
      site,
    });
    expect(ld["@type"]).toBe("Place");
  });

  it("adds image only when a photo URL is passed", () => {
    const ld = requireJsonLd({
      entity: park,
      entities: allEntities,
      base,
      site: "https://chreisplus.test",
      image: "https://chreisplus.test/bilder/park.jpg",
    });
    expect(ld.image).toBe("https://chreisplus.test/bilder/park.jpg");
    const without = requireJsonLd({
      entity: park,
      entities: allEntities,
      base,
      site,
    });
    expect("image" in without).toBe(false);
  });

  it("escapes < in serializeJsonLd so </script> cannot break out", () => {
    const ld = requireJsonLd({
      entity: entity({ titel: { de: "Park</script><p>x" } }),
      entities: allEntities,
      base,
      site,
    });
    const serialized = serializeJsonLd(ld);
    expect(serialized).toContain("\\u003c");
    expect(serialized).not.toContain("</script>");
  });
});

describe("mini-instance Treffpunkt fixture", () => {
  it("exposes every Zusatzangaben section and a canonical hero image URL", () => {
    const loaded = entity({
      kontakt: {
        website: "https://example.org/park-info",
        email: "park@example.org",
        telefonnummern: ["+41 44 111 22 33", "+41 44 999 88 77"],
      },
      oeffnungszeiten: [
        {
          bezeichnung: { de: "Gebäude" },
          wochentage: { dienstag: "09:00–17:00", freitag: "09:00–12:00" },
        },
        {
          bezeichnung: { de: "Schalter" },
          wochentage: { mittwoch: "10:00–16:00" },
        },
      ],
      merkmale: [
        {
          gruppe: "zielgruppe",
          bezeichnung: { de: "Altersgruppe" },
          werte: ["0 - 5 Jahre"],
        },
        {
          gruppe: "ausstattung",
          bezeichnung: { de: "Spielgeräte" },
          werte: ["schaukel_rutsche"],
        },
        {
          gruppe: "zugaenglichkeit",
          bezeichnung: { de: "Hindernisfreiheit" },
          werte: ["Code 3 (https://example.org/barrierefreiheit)"],
        },
      ],
      bilder: [{ bild_url: "/bilder/src-a/park.jpg" }],
    });
    const details = treffpunktDetails(loaded);
    expect(details?.kontakt?.website?.label).toBe("example.org/park-info");
    expect(details?.oeffnungszeiten.map((plan) => plan.label)).toEqual([
      "Gebäude",
      "Schalter",
    ]);
    expect(details?.merkmale.zielgruppe[0]?.label).toBe("Altersgruppe");
    const model = cardModel(
      loaded,
      allEntities,
      new Map(),
      "/",
      null,
      undefined,
      "detail",
    );
    expect(model.image).toEqual({
      kind: "url",
      src: "/bilder/src-a/park.jpg",
      alt: "Park",
    });
    expect(model.imageNachweis).toBeNull();
    expect(entityMediaUrl("/bilder/src-a/park.jpg", "/")).toBe(
      "/bilder/src-a/park.jpg",
    );
  });

  it("sets imageNachweis from the hero photo's urheber and CC-BY-SA licence", () => {
    const photo = {
      bild_url: "/bilder/src-a/park.jpg",
      bild_urheber: "Urban Equipe, 2026",
      bild_quelle_url: "https://urban-equipe.ch",
      bild_lizenz: "cc-by-sa-4.0" as const,
    };
    const loaded = entity({ bilder: [photo] });
    const model = cardModel(
      loaded,
      allEntities,
      new Map(),
      "/",
      null,
      undefined,
      "detail",
    );
    expect(model.imageNachweis).toEqual(bildNachweis(photo));
  });
});

describe("detail hero image context", () => {
  const labels = new Map<string, string>();

  it("tints every Ressource detail hero and leaves an image-less Treffpunkt hero absent", () => {
    const ressource = cardModel(
      kueche,
      allEntities,
      labels,
      "/",
      null,
      undefined,
      "detail",
    );
    expect(ressource.image).toEqual({ kind: "tint" });
    expect(ressource.imageNachweis).toBeNull();

    const imagelessPark = entity({ bilder: undefined });
    const imageless = cardModel(
      imagelessPark,
      allEntities,
      labels,
      "/",
      null,
      undefined,
      "detail",
    );
    expect(imageless.image).toEqual({ kind: "none" });
    expect(imageless.imageNachweis).toBeNull();
  });

  it("still tints card surfaces for the same entities", () => {
    const ressource = cardModel(
      kueche,
      allEntities,
      labels,
      "/",
      null,
      undefined,
      "card",
    );
    expect(ressource.image).toEqual({ kind: "tint" });
    expect(ressource.imageNachweis).toBeNull();

    const imagelessPark = entity({ bilder: undefined });
    const imageless = cardModel(
      imagelessPark,
      allEntities,
      labels,
      "/",
      null,
      undefined,
      "card",
    );
    expect(imageless.image).toEqual({ kind: "tint" });
    expect(imageless.imageNachweis).toBeNull();
  });
});

describe("buildSeoFiles", () => {
  it("builds sitemap and robots with mixed trailing-slash rules", () => {
    const files = buildSeoFiles({
      entities: [park],
      base: "/",
      site: "https://chreisplus.test",
      kategorien: [],
      quartiere: [],
    });
    expect(files.has("sitemap.xml")).toBe(true);
    expect(files.has("robots.txt")).toBe(true);

    const sitemap = files.get("sitemap.xml")!;
    expect(sitemap).toContain("<loc>https://chreisplus.test/de/</loc>");
    expect(sitemap).toContain("<loc>https://chreisplus.test/de/liste/</loc>");
    expect(sitemap).toContain(
      "<loc>https://chreisplus.test/de/liste/treffpunkt/</loc>",
    );
    expect(sitemap).toContain("<loc>https://chreisplus.test/de/suche/</loc>");
    expect(sitemap).toContain("<loc>https://chreisplus.test/de/quellen/</loc>");
    expect(sitemap).not.toContain("?q=");
    expect(sitemap).toContain(
      "<loc>https://chreisplus.test/de/treffpunkt/park/</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://chreisplus.test/export/treffpunkte.geojson</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://chreisplus.test/export/aktivitaeten.ics</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://chreisplus.test/export/lizenz.txt</loc>",
    );
    expect(sitemap).not.toContain("quartier/testquartier");
    expect(sitemap).not.toMatch(/export\/treffpunkte\.geojson\/</);

    const robots = files.get("robots.txt")!;
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://chreisplus.test/sitemap.xml");
  });

  it("uses path-absolute locs when site is null", () => {
    const files = buildSeoFiles({
      entities: [park],
      base: "/",
      site: null,
      kategorien: [],
      quartiere: [],
    });
    const sitemap = files.get("sitemap.xml")!;
    expect(sitemap).toContain("<loc>/de/treffpunkt/park/</loc>");
    expect(sitemap).toContain("<loc>/export/treffpunkte.geojson</loc>");
    expect(sitemap).not.toContain("https://");
    expect(files.get("robots.txt")).toContain("Sitemap: /sitemap.xml");
  });

  it("still includes diagnosis and three export locs when entities are empty", () => {
    const files = buildSeoFiles({
      entities: [],
      base: "/chreisplus/",
      site: null,
      kategorien: [],
      quartiere: [],
    });
    const sitemap = files.get("sitemap.xml")!;
    expect(sitemap).toContain("<loc>/chreisplus/de/</loc>");
    expect(sitemap).toContain("<loc>/chreisplus/de/liste/</loc>");
    expect(sitemap).toContain(
      "<loc>/chreisplus/export/treffpunkte.geojson</loc>",
    );
    expect(sitemap).toContain("<loc>/chreisplus/export/aktivitaeten.ics</loc>");
    expect(sitemap).toContain("<loc>/chreisplus/export/lizenz.txt</loc>");
    expect(sitemap).not.toMatch(/\/de\/treffpunkt\/[^/]+\//);
    expect(files.get("robots.txt")).toContain(
      "Sitemap: /chreisplus/sitemap.xml",
    );
  });

  it("XML-escapes & in sitemap loc values", () => {
    const files = buildSeoFiles({
      entities: [],
      base: "/x&y/",
      site: "https://ex.test",
      kategorien: [],
      quartiere: [],
    });
    const sitemap = files.get("sitemap.xml")!;
    expect(sitemap).toContain("&amp;");
    expect(sitemap).toContain("<loc>https://ex.test/x&amp;y/de/</loc>");
    expect(sitemap).not.toContain("<loc>https://ex.test/x&y/de/</loc>");
  });

  it("sorts entity locs by type then slug and omits organisations", () => {
    const files = buildSeoFiles({
      entities: [wissen, park, org, kurs, kueche],
      base: "/",
      site: null,
      kategorien: [],
      quartiere: [],
      now: new Date("2026-09-01T10:00:00+02:00"),
    });
    const locs = [
      ...files.get("sitemap.xml")!.matchAll(/<loc>([^<]+)<\/loc>/g),
    ].map((m) => m[1]);
    expect(locs).toEqual([
      "/de/",
      "/de/liste/",
      "/de/liste/treffpunkt/",
      "/de/liste/aktivitaet/",
      "/de/liste/ressource/",
      "/de/liste/aktivitaet/zeit/heute/",
      "/de/liste/zeit/heute/",
      "/de/liste/aktivitaet/zeit/woche/",
      "/de/liste/zeit/woche/",
      "/de/karte/",
      "/de/karte/treffpunkt/",
      "/de/karte/aktivitaet/",
      "/de/karte/ressource/",
      "/de/karte/aktivitaet/zeit/heute/",
      "/de/karte/zeit/heute/",
      "/de/karte/aktivitaet/zeit/woche/",
      "/de/karte/zeit/woche/",
      "/de/agenda/",
      "/de/agenda/aktivitaet/",
      "/de/suche/",
      "/de/quelle-melden/",
      "/de/rechtliches/",
      "/de/open-data/",
      "/de/quellen/",
      "/de/aktivitaet/kurs/",
      // Ressourcen URLs only forward to the website: not in the sitemap.
      "/de/treffpunkt/park/",
      "/export/treffpunkte.geojson",
      "/export/aktivitaeten.ics",
      "/export/lizenz.txt",
    ]);
  });
});
