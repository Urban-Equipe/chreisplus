import { describe, expect, it } from "vitest";

import { validateMeldungForm } from "../src/lib/meldung/validate";

describe("validateMeldungForm", () => {
  it("accepts minimal korrektur", () => {
    const result = validateMeldungForm({
      typ: "korrektur",
      eintrag_id: "tp_park",
      eintrag_titel: "Park",
      eintrag_source: "src-a https://example.org/park",
      eintrag_stand: "28.08.2026",
      kategorie: "ort",
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.typ === "korrektur") {
      expect(result.value.typ).toBe("korrektur");
      expect(result.value.kategorie).toBe("ort");
      expect(result.value.freitext).toBeNull();
      expect(result.value.kontakt).toBeNull();
    }
  });

  it("rejects korrektur without kategorie", () => {
    const result = validateMeldungForm({
      typ: "korrektur",
      eintrag_id: "tp_park",
      eintrag_titel: "Park",
      eintrag_source: "src-a",
      eintrag_stand: "28.08.2026",
    });
    expect(result.ok).toBe(false);
  });

  it("accepts quelle with URL", () => {
    const result = validateMeldungForm({
      typ: "quelle",
      quelle_url: "https://example.org/missing",
      freitext: "fehlt",
      kontakt: "a@b.ch",
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.typ === "quelle") {
      expect(result.value.quelle_url).toBe("https://example.org/missing");
      expect(result.value.kontakt).toBe("a@b.ch");
    }
  });

  it("rejects quelle without URL", () => {
    expect(validateMeldungForm({ typ: "quelle" }).ok).toBe(false);
  });

  it("rejects einzelerfassung from public form", () => {
    expect(validateMeldungForm({ typ: "einzelerfassung" }).ok).toBe(false);
  });

  it("rejects oversized freitext, context and URL", () => {
    expect(
      validateMeldungForm({
        typ: "quelle",
        quelle_url: "https://example.org/x",
        freitext: "x".repeat(2001),
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        typ: "quelle",
        quelle_url: "https://example.org/x",
        freitext: "x".repeat(2000),
      }).ok,
    ).toBe(true);

    expect(
      validateMeldungForm({
        typ: "korrektur",
        eintrag_id: "tp_park",
        eintrag_titel: "P".repeat(501),
        eintrag_source: "src-a",
        eintrag_stand: "28.08.2026",
        kategorie: "ort",
      }).ok,
    ).toBe(false);

    expect(
      validateMeldungForm({
        typ: "quelle",
        quelle_url: `https://example.org/${"x".repeat(2000)}`,
      }).ok,
    ).toBe(false);
  });

  it("rejects invalid email", () => {
    const result = validateMeldungForm({
      typ: "quelle",
      quelle_url: "https://example.org/x",
      kontakt: "not-an-email",
    });
    expect(result.ok).toBe(false);
  });
});
