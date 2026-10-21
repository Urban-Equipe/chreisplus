import { describe, expect, it } from "vitest";

import {
  filterBlurClose,
  hitInScope,
  nextFilterRowOpen,
  parseSucheScope,
} from "../src/lib/suche/filters";
import { entitaetLabel } from "../src/lib/suche/labels";
import { normalizeQuery } from "../src/lib/suche/query";
import { movedPastTap } from "../src/lib/suche/tap";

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
