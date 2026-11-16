import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { indexById } from "../src/lib/detail/related";
import { highlightCards } from "../src/lib/hervorhebung/model";
import { buildMapFeatures } from "../src/lib/karte/features";
import { resolveMapPin } from "../src/lib/karte/resolve-pin";
import { cardModel } from "../src/lib/liste/card";
import { buildListJsonLd } from "../src/lib/liste/jsonld";
import {
  loadRessourcenarten,
  RESSOURCENART_KEYS,
} from "../src/lib/ressource/arten";
import {
  ressourceHref,
  ressourceLinkOrPage,
  shortlink,
} from "../src/lib/ressource/link";
import type { JoinedEntity } from "../src/lib/types";

function entity(
  over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "ressource",
    slug: "s",
    titel: { de: "T" },
    ressourcenart: "unterstuetzung",
    ...over,
  };
}

const mitWebsite = entity({
  id: "rs_web",
  slug: "nbh-wiedikon",
  titel: { de: "Nachbarschaftshilfe Wiedikon" },
  weblokalisierung: "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
  source_url: "https://data.stadt-zuerich.ch/dataset/nbh",
  lat: 47.37,
  lon: 8.52,
});
const nurQuelle = entity({
  id: "rs_quelle",
  slug: "fonds",
  titel: { de: "Quartierfonds" },
  source_url: "https://www.example.org/fonds",
});
const ohneLink = entity({
  id: "rs_none",
  slug: "ohne",
  titel: { de: "Ohne Link" },
  lat: 47.38,
  lon: 8.53,
});
const all = [mitWebsite, nurQuelle, ohneLink];
const byId = indexById(all);

describe("ressourceHref", () => {
  it("prefers weblokalisierung, then source_url, else null", () => {
    expect(ressourceHref(mitWebsite, byId)).toBe(
      "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
    );
    expect(ressourceHref(nurQuelle, byId)).toBe(
      "https://www.example.org/fonds",
    );
    expect(ressourceHref(ohneLink, byId)).toBeNull();
  });

  it("falls back to the forwarding page where a link is required", () => {
    expect(ressourceLinkOrPage(ohneLink, byId, "/")).toBe(
      "/de/ressource/ohne/",
    );
    expect(ressourceLinkOrPage(nurQuelle, byId, "/")).toBe(
      "https://www.example.org/fonds",
    );
  });
});

describe("shortlink", () => {
  it("shows the host without www", () => {
    expect(shortlink("https://www.stadt-zuerich.ch/a/b?c=1")).toBe(
      "stadt-zuerich.ch",
    );
    expect(shortlink("https://gz-zh.ch/")).toBe("gz-zh.ch");
    expect(shortlink("not a url")).toBe("not a url");
  });
});

describe("Ressource cards", () => {
  it("link out to the website and are marked external", () => {
    const card = cardModel(mitWebsite, all, new Map(), "/");
    expect(card.external).toBe(true);
    expect(card.href).toBe(
      "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
    );
    expect(cardModel(nurQuelle, all, new Map(), "/").href).toBe(
      "https://www.example.org/fonds",
    );
  });

  it("have no link when the Ressource has no website", () => {
    const card = cardModel(ohneLink, all, new Map(), "/");
    expect(card.href).toBeNull();
    expect(card.external).toBe(true);
  });

  it("leave other types on their detail page", () => {
    const tp = entity({ id: "tp", entitaet: "treffpunkt", slug: "park" });
    const card = cardModel(tp, [tp], new Map(), "/");
    expect(card.href).toBe("/de/treffpunkt/park/");
    expect(card.external).toBe(false);
  });
});

describe("Ressource pins and highlights", () => {
  it("pin to the website, or the forwarding page without one", () => {
    expect(resolveMapPin(mitWebsite, byId, "/")?.href).toBe(
      "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
    );
    expect(resolveMapPin(ohneLink, byId, "/")?.href).toBe(
      "/de/ressource/ohne/",
    );
    expect(resolveMapPin(nurQuelle, byId, "/")).toBeNull();
  });

  it("highlight cards link out", () => {
    const [card] = highlightCards(
      [{ entity: nurQuelle, label: "Tipp" }],
      [],
      "/",
      byId,
    );
    expect(card?.href).toBe("https://www.example.org/fonds");
  });
});

describe("Ressourcen JSON-LD", () => {
  it("lists websites and leaves out Ressourcen without one", () => {
    const ld = buildListJsonLd({
      state: {
        typ: "ressource",
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      heading: "Ressourcen",
      totalItems: 3,
      items: all,
      base: "/",
      site: "https://example.org",
      externalHref: (e) => ressourceHref(e, byId),
    });
    expect(ld.mainEntity).toEqual({
      "@type": "ItemList",
      numberOfItems: 2,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          url: "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
        },
        {
          "@type": "ListItem",
          position: 2,
          url: "https://www.example.org/fonds",
        },
      ],
    });
  });
});

describe("loadRessourcenarten", () => {
  function instance(yml: string | null): string {
    const dir = mkdtempSync(join(tmpdir(), "ressourcenarten-"));
    if (yml !== null) {
      writeFileSync(join(dir, "ressourcenarten.yml"), yml);
    }
    return dir;
  }

  it("uses core's sections without a file", () => {
    const arten = loadRessourcenarten(instance(null));
    expect(arten.map((a) => a.key)).toEqual([...RESSOURCENART_KEYS]);
    expect(arten[0]?.titelDe).toBe("Räume mieten");
  });

  it("puts the file's order first and fills in the rest", () => {
    const arten = loadRessourcenarten(
      instance(
        "unterstuetzung:\n  titel: {de: Hilfe holen}\nwissen:\n  beschreibung: {de: Lernen.}\n",
      ),
    );
    expect(arten.map((a) => a.key)).toEqual([
      "unterstuetzung",
      "wissen",
      "raeume",
      "material",
      "finanzierung",
    ]);
    expect(arten[0]?.titelDe).toBe("Hilfe holen");
    expect(arten[1]).toEqual({
      key: "wissen",
      titelDe: "Wissen erlangen",
      beschreibungDe: "Lernen.",
    });
  });

  it("rejects unknown keys and empty text", () => {
    expect(() => loadRessourcenarten(instance("geld: {}\n"))).toThrow(
      /unknown Ressourcenart 'geld'/,
    );
    expect(() =>
      loadRessourcenarten(instance("raeume:\n  titel: {de: ''}\n")),
    ).toThrow(/titel\.de/);
  });

  it("reads the Zürich instance", () => {
    const arten = loadRessourcenarten(
      join(__dirname, "../../../instance-zuerich"),
    );
    expect(arten.map((a) => a.titelDe)).toEqual([
      "Räume mieten",
      "Material leihen",
      "Finanzierung finden",
      "Wissen erlangen",
      "Unterstützung erhalten",
    ]);
  });
});

describe("Ressource pin card fields", () => {
  it("carries the short text and the website host on Ressource pins", () => {
    const beschrieben = {
      ...mitWebsite,
      beschreibung: { de: "Begleitung und Einkäufe im Quartier." },
    };
    const features = buildMapFeatures(
      [beschrieben, ohneLink],
      indexById([beschrieben, ohneLink]),
      "/",
    ).features;
    const web = features.find((f) => f.properties?.id === "rs_web");
    expect(web?.properties?.kurztext).toBe(
      "Begleitung und Einkäufe im Quartier.",
    );
    expect(web?.properties?.ziel).toBe("stadt-zuerich.ch");
    const page = features.find((f) => f.properties?.id === "rs_none");
    expect(page?.properties?.href).toBe("/de/ressource/ohne/");
    expect(page?.properties).not.toHaveProperty("ziel");
    expect(page?.properties).not.toHaveProperty("kurztext");
  });
});
