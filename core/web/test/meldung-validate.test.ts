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

  function validOrganisationFields(): Record<string, string> {
    return {
      typ: "organisation",
      organisation_name: "Quartierverein Beispiel",
      quelle_url: "https://example.org/verein",
      kontakt_name: "Alex Muster",
      kontakt: "alex@example.org",
      einwilligung_erfassung: "true",
      einwilligung_spielregeln: "true",
    };
  }

  it("accepts a minimal organisation payload", () => {
    const result = validateMeldungForm(validOrganisationFields());
    expect(result.ok).toBe(true);
    if (result.ok && result.value.typ === "organisation") {
      expect(result.value.organisation_name).toBe("Quartierverein Beispiel");
      expect(result.value.quelle_url).toBe("https://example.org/verein");
      expect(result.value.kontakt_name).toBe("Alex Muster");
      expect(result.value.kontakt).toBe("alex@example.org");
      expect(result.value.freitext).toBeNull();
      expect(result.value.einwilligung_erfassung).toBe(true);
      expect(result.value.einwilligung_spielregeln).toBe(true);
    }
  });

  it("trims organisation fields and keeps optional freitext", () => {
    const result = validateMeldungForm({
      ...validOrganisationFields(),
      organisation_name: "  Quartierverein Beispiel  ",
      kontakt_name: "  Alex Muster  ",
      freitext: "Werkstatt und Treff",
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.typ === "organisation") {
      expect(result.value.organisation_name).toBe("Quartierverein Beispiel");
      expect(result.value.kontakt_name).toBe("Alex Muster");
      expect(result.value.freitext).toBe("Werkstatt und Treff");
    }
  });

  it("rejects organisation without name, website, contact, or consents", () => {
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        organisation_name: " ",
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        quelle_url: "ftp://example.org/verein",
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        kontakt_name: "",
      }).ok,
    ).toBe(false);
    const { kontakt: _kontakt, ...withoutEmail } = validOrganisationFields();
    expect(validateMeldungForm(withoutEmail).ok).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        einwilligung_erfassung: "on",
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        einwilligung_spielregeln: "1",
      }).ok,
    ).toBe(false);
    const { einwilligung_erfassung: _e, ...withoutErfassung } =
      validOrganisationFields();
    expect(validateMeldungForm(withoutErfassung).ok).toBe(false);
  });

  it("accepts scheme-less organisation websites and stores https URLs", () => {
    const bare = validateMeldungForm({
      ...validOrganisationFields(),
      quelle_url: "example.org",
    });
    expect(bare.ok).toBe(true);
    if (bare.ok && bare.value.typ === "organisation") {
      expect(bare.value.quelle_url).toBe("https://example.org");
    }

    const www = validateMeldungForm({
      ...validOrganisationFields(),
      quelle_url: "www.example.org/verein",
    });
    expect(www.ok).toBe(true);
    if (www.ok && www.value.typ === "organisation") {
      expect(www.value.quelle_url).toBe("https://www.example.org/verein");
    }
  });

  it("rejects whitespace-wrapped consent values", () => {
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        einwilligung_erfassung: " true ",
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        einwilligung_spielregeln: " true ",
      }).ok,
    ).toBe(false);
  });

  it("rejects oversized organisation_name, kontakt_name, and freitext", () => {
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        organisation_name: "O".repeat(501),
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        organisation_name: "O".repeat(500),
      }).ok,
    ).toBe(true);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        kontakt_name: "N".repeat(201),
      }).ok,
    ).toBe(false);
    expect(
      validateMeldungForm({
        ...validOrganisationFields(),
        freitext: "x".repeat(2001),
      }).ok,
    ).toBe(false);
  });
});
