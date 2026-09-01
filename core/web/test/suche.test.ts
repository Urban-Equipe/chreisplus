import { describe, expect, it } from "vitest";

import { entitaetLabel } from "../src/lib/suche/labels";
import { normalizeQuery } from "../src/lib/suche/query";

describe("normalizeQuery", () => {
  it("trims and decodes", () => {
    expect(normalizeQuery("  küche  ")).toBe("küche");
    expect(normalizeQuery("")).toBe("");
    expect(normalizeQuery(null)).toBe("");
    expect(normalizeQuery(undefined)).toBe("");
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
