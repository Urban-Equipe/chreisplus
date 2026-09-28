import { describe, expect, it } from "vitest";

import {
  HERVORHEBEN_BESTAETIGUNG,
  HERVORHEBEN_BUTTON,
  HERVORHEBEN_FEHLER,
  TIPP_RATE_LIMIT,
  TIPP_RATE_WINDOW_MS,
} from "../src/lib/hervorhebung/copy";
import { validateTippForm } from "../src/lib/hervorhebung/validate";

describe("validateTippForm", () => {
  it("accepts a published entity type and id", () => {
    expect(
      validateTippForm({
        entity_id: " tp_park ",
        entity_typ: "treffpunkt",
        instance: "fremd",
        status: "gesperrt",
      }),
    ).toEqual({
      ok: true,
      value: { entityId: "tp_park", entityTyp: "treffpunkt" },
    });
  });

  it("rejects an empty id, an unknown type, and an oversized id", () => {
    expect(
      validateTippForm({ entity_id: "  ", entity_typ: "treffpunkt" }).ok,
    ).toBe(false);
    expect(
      validateTippForm({ entity_id: "x", entity_typ: "organisation" }).ok,
    ).toBe(false);
    expect(
      validateTippForm({ entity_id: "x".repeat(501), entity_typ: "ressource" })
        .ok,
    ).toBe(false);
  });
});

describe("hervorheben copy", () => {
  it("names the button and does not promise the top slot tomorrow", () => {
    expect(HERVORHEBEN_BUTTON).toBe("Hervorheben");
    expect(HERVORHEBEN_BESTAETIGUNG).toContain("drei Tage");
    expect(HERVORHEBEN_BESTAETIGUNG).toContain("reihum");
    expect(HERVORHEBEN_BESTAETIGUNG).toContain("nichts über die Person");
    expect(HERVORHEBEN_BESTAETIGUNG.toLowerCase()).not.toContain("morgen");
    expect(HERVORHEBEN_BESTAETIGUNG.toLowerCase()).not.toMatch(/\boben\b/);
    expect(HERVORHEBEN_FEHLER.length).toBeGreaterThan(0);
    expect(TIPP_RATE_LIMIT).toBe(20);
    expect(TIPP_RATE_WINDOW_MS).toBe(3_600_000);
  });
});
