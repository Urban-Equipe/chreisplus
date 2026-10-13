import { describe, expect, it } from "vitest";

import { bildNachweis } from "../src/lib/detail/bild-nachweis";

describe("bildNachweis", () => {
  it("returns CC-BY-SA deed and Urban Equipe source", () => {
    expect(
      bildNachweis({
        bild_url: "/bilder/park.jpg",
        bild_urheber: "Urban Equipe, 2026",
        bild_quelle_url: "https://urban-equipe.ch",
        bild_lizenz: "cc-by-sa-4.0",
      }),
    ).toEqual({
      quelleText: "Urban Equipe, 2026",
      quelleHref: "https://urban-equipe.ch",
      lizenzLabel: "CC-BY-SA 4.0",
      lizenzHref: "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
    });
  });

  it("returns CC0 deed", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://data.stadt-zuerich.ch/images.zip",
        bild_lizenz: "cc0",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://data.stadt-zuerich.ch/images.zip",
      lizenzLabel: "CC0 1.0",
      lizenzHref: "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
    });
  });

  it("shows reserved copyright without a licence href", () => {
    expect(
      bildNachweis({
        bild_urheber: "Zürcher Gemeinschaftszentren",
        bild_quelle_url: "https://gz-zh.ch/photo.jpg",
        bild_lizenz: "urheberrecht-vorbehalten",
      }),
    ).toEqual({
      quelleText: "Zürcher Gemeinschaftszentren",
      quelleHref: "https://gz-zh.ch/photo.jpg",
      lizenzLabel: "Urheberrecht vorbehalten",
      lizenzHref: null,
    });
  });

  it("omits the licence line when lizenz is missing", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://example.org",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://example.org",
      lizenzLabel: null,
      lizenzHref: null,
    });
  });

  it("does not link javascript or relative quelle URLs", () => {
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "javascript:alert(1)",
      })?.quelleHref,
    ).toBeNull();
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "/bilder/x.jpg",
      })?.quelleHref,
    ).toBeNull();
  });

  it("returns null when there is nothing to show", () => {
    expect(bildNachweis({})).toBeNull();
    expect(bildNachweis(null)).toBeNull();
  });
});
