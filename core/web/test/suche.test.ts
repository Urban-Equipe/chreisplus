import { describe, expect, it } from "vitest";
import {
  devIndexHtml,
  devIndexRel,
  devIndexText,
  pagefindRequestPath,
} from "../src/lib/suche/dev-index";
import {
  filterBlurClose,
  hitInScope,
  nextFilterRowOpen,
  parseSucheScope,
} from "../src/lib/suche/filters";
import { entitaetLabel } from "../src/lib/suche/labels";
import { normalizeQuery } from "../src/lib/suche/query";
import { movedPastTap } from "../src/lib/suche/tap";
import {
  datumText,
  faktenTeile,
  gruppiereTreffer,
  istVergangen,
  type Treffer,
  zeigeAuszug,
} from "../src/lib/suche/treffer";
import { sucheMeta } from "../src/lib/suche/treffer-meta";
import type { JoinedEntity } from "../src/lib/types";

describe("normalizeQuery", () => {
  it("trims and decodes", () => {
    expect(normalizeQuery("  küche  ")).toBe("küche");
    expect(normalizeQuery("")).toBe("");
    expect(normalizeQuery(null)).toBe("");
    expect(normalizeQuery(undefined)).toBe("");
  });
});

describe("search scope", () => {
  it("keeps only the three portal types", () => {
    expect(parseSucheScope("aktivitaet")).toBe("aktivitaet");
    expect(parseSucheScope("ressource")).toBe("ressource");
    expect(parseSucheScope("treffpunkt")).toBe("treffpunkt");
    expect(parseSucheScope("all")).toBe("");
    expect(parseSucheScope(null)).toBe("");
  });

  it("reveals the mobile row on focus and hides it when an empty field blurs", () => {
    expect(nextFilterRowOpen("focus", "")).toBe(true);
    expect(nextFilterRowOpen("blur", "")).toBe(false);
    expect(nextFilterRowOpen("blur", "  ")).toBe(false);
    expect(nextFilterRowOpen("blur", " küche ")).toBe(true);
    expect(nextFilterRowOpen("menu-close", "küche")).toBe(false);
  });

  it("lets an option tap click before an empty field closes the row", () => {
    expect(filterBlurClose(false, false)).toBe("later");
    expect(filterBlurClose(true, false)).toBe("stay");
    expect(filterBlurClose(false, true)).toBe("stay");
  });

  it("treats a short press as a tap and a slide as a scroll", () => {
    expect(movedPastTap(0, 0, 0, 0)).toBe(false);
    expect(movedPastTap(0, 0, 9, 0)).toBe(false);
    expect(movedPastTap(0, 0, 11, 0)).toBe(true);
    expect(movedPastTap(4, 4, 4, 16)).toBe(true);
  });

  it("filters hits by the pressed scope", () => {
    expect(hitInScope("aktivitaet", "")).toBe(true);
    expect(hitInScope("aktivitaet", "aktivitaet")).toBe(true);
    expect(hitInScope("ressource", "aktivitaet")).toBe(false);
    expect(hitInScope(undefined, "treffpunkt")).toBe(false);
  });
});

function entity(partial: Record<string, unknown>): JoinedEntity {
  return {
    id: "id",
    external_id: "ext",
    source: "src",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00Z",
    entitaet: "treffpunkt",
    slug: "slug",
    titel: { de: "Titel" },
    ...partial,
  };
}

describe("dev search text", () => {
  it("includes the place title and the Gemeinschaftszentrum label", () => {
    const place = entity({
      id: "tp_qz",
      source: "stadt-zuerich-quartiertreff",
      slug: "quartierzentrum-schutze",
      titel: { de: "Quartierzentrum Schütze" },
    });
    const gz = entity({
      id: "tp_gz",
      source: "gz-zh-standorte",
      slug: "gz-wipkingen",
      titel: { de: "GZ Wipkingen" },
    });
    const org = entity({
      id: "og_gz",
      entitaet: "organisation",
      titel: null,
      name: "Zürcher Gemeinschaftszentren",
    });
    const activity = entity({
      id: "ak_1",
      entitaet: "aktivitaet",
      source: "gz-zh",
      slug: "tierpaten",
      titel: { de: "Tierpaten" },
      treffpunkt_id: "tp_gz",
      organisation_id: "og_gz",
    });
    const byId = new Map<string, JoinedEntity>([
      [place.id, place],
      [gz.id, gz],
      [org.id, org],
      [activity.id, activity],
    ]);

    expect(devIndexText(place, byId)).toContain("Quartierzentrum Schütze");
    expect(devIndexText(gz, byId)).toContain("GZ Wipkingen");
    expect(devIndexText(gz, byId)).toContain("Gemeinschaftszentrum");
    expect(devIndexText(activity, byId)).toContain("GZ Wipkingen");
    expect(devIndexText(activity, byId)).toContain(
      "Zürcher Gemeinschaftszentren",
    );
  });

  it("keeps the site base on the index path and on result files", () => {
    expect(pagefindRequestPath("/pagefind/pagefind.js", "/")).toBe(
      "/pagefind/pagefind.js",
    );
    expect(
      pagefindRequestPath("/portal/pagefind/pagefind.js", "/portal/"),
    ).toBe("/pagefind/pagefind.js");
    expect(pagefindRequestPath("/pagefind/pagefind.js", "/portal/")).toBe(null);
    expect(devIndexRel("/", "treffpunkt", "gz-wipkingen")).toBe(
      "de/treffpunkt/gz-wipkingen/index.html",
    );
    expect(devIndexRel("/portal/", "treffpunkt", "gz-wipkingen")).toBe(
      "portal/de/treffpunkt/gz-wipkingen/index.html",
    );
  });
});

describe("entitaetLabel", () => {
  it("maps known entity codes", () => {
    expect(entitaetLabel("treffpunkt")).toBe("Treffpunkt");
    expect(entitaetLabel("aktivitaet")).toBe("Aktivität");
    expect(entitaetLabel("ressource")).toBe("Ressource");
  });

  it("returns null for unknown", () => {
    expect(entitaetLabel("organisation")).toBeNull();
    expect(entitaetLabel(undefined)).toBeNull();
  });
});

describe("search hit facts", () => {
  const org = entity({
    id: "og_qv",
    entitaet: "organisation",
    titel: null,
    name: "Quartierverein Affoltern",
  });
  const gz = entity({
    id: "tp_gz",
    source: "gz-zh-standorte",
    slug: "gz-wipkingen",
    titel: { de: "GZ Wipkingen" },
    quartier: "Wipkingen",
    kreis: 10,
  });
  const byId = new Map<string, JoinedEntity>([
    [org.id, org],
    [gz.id, gz],
  ]);

  it("sends date, time and organiser for an Aktivität", () => {
    const konzert = entity({
      entitaet: "aktivitaet",
      titel: { de: "Adventskonzert" },
      start: "2026-11-29T17:00:00+01:00",
      organisation_id: "og_qv",
    });
    expect(sucheMeta(konzert, byId)).toEqual({
      title: "Adventskonzert",
      datum: "So 29.11.2026",
      zeit: "17:00",
      tag: "2026-11-29",
      bis: "2026-11-29",
      ort: "Quartierverein Affoltern",
    });
  });

  it("keeps a multi-day span with daily hours a date range, not a series", () => {
    const ausstellung = entity({
      entitaet: "aktivitaet",
      titel: { de: "Ausstellung" },
      start: "2026-11-25T08:00:00+01:00",
      ende: "2026-12-10T17:00:00+01:00",
    });
    const meta = sucheMeta(ausstellung, byId);
    expect(meta.serie).toBeUndefined();
    expect(meta.datum).toBe("Mi 25.11. – Do 10.12.2026");
    expect(meta.bis).toBe("2026-12-10");
  });

  it("prefers the Treffpunkt as place and takes its Quartier", () => {
    const kurs = entity({
      entitaet: "aktivitaet",
      titel: { de: "Tierpaten" },
      start: "2026-12-01T14:00:00+01:00",
      ende: "2026-12-01T16:00:00+01:00",
      treffpunkt_id: "tp_gz",
      organisation_id: "og_qv",
    });
    const meta = sucheMeta(kurs, byId);
    expect(meta.ort).toBe("GZ Wipkingen");
    expect(meta.quartier).toBe("Wipkingen");
    expect(meta.zeit).toBe("14:00–16:00");
  });

  it("sends Art, Quartier and Kreis for a Treffpunkt, and no generic Art", () => {
    expect(sucheMeta(gz, byId)).toEqual({
      title: "GZ Wipkingen",
      art: "Gemeinschaftszentrum",
      quartier: "Wipkingen",
      kreis: "10",
    });
    const plain = entity({ source: "zuerich-tourismus", titel: { de: "X" } });
    expect(sucheMeta(plain, byId).art).toBeUndefined();
  });

  it("sends the website and its host for a Ressource", () => {
    const res = entity({
      entitaet: "ressource",
      titel: { de: "Raumbörse Zürich" },
      weblokalisierung: "https://www.raumboerse-zh.ch",
    });
    const meta = sucheMeta(res, byId);
    expect(meta.ziel).toBe("https://www.raumboerse-zh.ch");
    expect(meta.host).toBe("raumboerse-zh.ch");
  });
});

describe("grouped search hits", () => {
  const hit = (
    entitaet: string,
    extra: Record<string, string> = {},
  ): Treffer => ({
    url: `/${entitaet}/`,
    excerpt: "",
    meta: { entitaet, title: entitaet, ...extra },
  });

  it("orders groups by their best hit and moves past Aktivitäten aside", () => {
    const gruppen = gruppiereTreffer(
      [
        hit("treffpunkt"),
        hit("aktivitaet", { tag: "2026-11-07", bis: "2026-11-07" }),
        hit("aktivitaet", { tag: "2026-11-29", bis: "2026-11-29" }),
        hit("ressource"),
        hit("organisation"),
      ],
      "2026-11-29",
    );
    expect(gruppen.map((g) => g.typ)).toEqual([
      "treffpunkt",
      "aktivitaet",
      "ressource",
    ]);
    expect(gruppen[1].kommend).toHaveLength(1);
    expect(gruppen[1].vergangen).toHaveLength(1);
  });

  it("never treats a repeating Aktivität as past", () => {
    expect(
      istVergangen(
        { entitaet: "aktivitaet", bis: "2025-01-01", wiederholung: "montags" },
        "2026-11-29",
      ),
    ).toBe(false);
  });

  it("says Heute and Morgen for one-day dates", () => {
    const heute = "2026-11-29";
    expect(
      datumText({ datum: "So 29.11.2026", tag: heute, bis: heute }, heute),
    ).toBe("Heute");
    expect(
      datumText(
        { datum: "Mo 30.11.2026", tag: "2026-11-30", bis: "2026-11-30" },
        heute,
      ),
    ).toBe("Morgen");
    expect(
      datumText(
        { datum: "So 29.11. – Di 01.12.2026", tag: heute, bis: "2026-12-01" },
        heute,
      ),
    ).toBe("So 29.11. – Di 01.12.2026");
  });

  it("lists the lead fact first for each type", () => {
    const heute = "2026-11-29";
    expect(
      faktenTeile(
        {
          entitaet: "aktivitaet",
          datum: "So 29.11.2026",
          tag: heute,
          zeit: "17:00",
          ort: "Quartierverein Affoltern",
        },
        heute,
      ),
    ).toEqual(["Heute", "17:00", "Quartierverein Affoltern"]);
    expect(
      faktenTeile(
        { entitaet: "treffpunkt", quartier: "Escher Wyss", kreis: "5" },
        heute,
      ),
    ).toEqual(["Escher Wyss", "Kreis 5"]);
    expect(
      faktenTeile({ entitaet: "ressource", host: "mieterverband.ch" }, heute),
    ).toEqual(["mieterverband.ch"]);
  });

  it("shows the excerpt only when it explains the hit", () => {
    expect(
      zeigeAuszug("Zürich-West", "<mark>Zürich</mark>-West Diagonal"),
    ).toBe(false);
    expect(
      zeigeAuszug("Kammerorchester", "Markus-Kirche, <mark>Seebach.</mark>"),
    ).toBe(true);
    expect(zeigeAuszug("Titel", "kein Treffer")).toBe(false);
  });
});

describe("RRULE series in search", () => {
  const serie = (wiederholung: string) =>
    entity({
      entitaet: "aktivitaet",
      titel: { de: "Lauftreff" },
      start: "2026-09-02T18:00:00+02:00",
      ende: "2026-09-02T19:00:00+02:00",
      wiederholung,
    });
  const none = new Map<string, JoinedEntity>();

  it("keeps an endless series current and says it repeats", () => {
    const meta = sucheMeta(serie("FREQ=WEEKLY;BYDAY=WE"), none);
    expect(meta.serie).toBe("1");
    expect(meta.bis).toBeUndefined();
    const full = { entitaet: "aktivitaet", ...meta };
    expect(istVergangen(full, "2026-11-29")).toBe(false);
    expect(faktenTeile(full, "2026-11-29")).toEqual([
      "Regelmässig",
      "18:00–19:00",
    ]);
  });

  it("ends a counted series on its last occurrence", () => {
    const meta = sucheMeta(serie("RRULE:FREQ=WEEKLY;COUNT=4"), none);
    expect(meta.bis).toBe("2026-09-23");
    expect(meta.bis_datum).toBe("Mi 23.09.2026");
    const full = { entitaet: "aktivitaet", ...meta };
    expect(istVergangen(full, "2026-09-23")).toBe(false);
    expect(istVergangen(full, "2026-09-24")).toBe(true);
    expect(faktenTeile(full, "2026-09-10")).toEqual([
      "Regelmässig",
      "bis Mi 23.09.2026",
      "18:00–19:00",
    ]);
  });

  it("shows the first date before a series starts", () => {
    const meta = sucheMeta(serie("FREQ=WEEKLY"), none);
    const full = { entitaet: "aktivitaet", ...meta };
    expect(faktenTeile(full, "2026-08-01")).toEqual([
      "Mi 02.09.2026",
      "18:00–19:00",
    ]);
  });
});

describe("dev index page", () => {
  it("carries the search facts as Pagefind meta", () => {
    const tp = entity({
      source: "stadt-zuerich-park",
      titel: { de: "Josefwiese" },
      quartier: "Gewerbeschule",
      kreis: 5,
    });
    const html = devIndexHtml(tp, new Map([[tp.id, tp]]));
    expect(html).toContain('data-pagefind-meta="art[content]" content="Park"');
    expect(html).toContain(
      'data-pagefind-meta="quartier[content]" content="Gewerbeschule"',
    );
    expect(html).toContain('data-pagefind-meta="title[content]"');
  });
});
