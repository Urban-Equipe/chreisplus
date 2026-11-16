import { describe, expect, it } from "vitest";
import {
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
