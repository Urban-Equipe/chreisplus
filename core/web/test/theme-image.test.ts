import { describe, expect, it } from "vitest";

import {
  isLocalImageSrc,
  resolveCardImage,
} from "../src/lib/theme/resolve-image";

const fallbacks = {
  food: "theme/assets/fallbacks/food.webp",
  meet: "theme/assets/fallbacks/meet.webp",
};

describe("resolveCardImage", () => {
  it("never returns an image for a Ressource", () => {
    expect(
      resolveCardImage({
        typeKey: "ressource",
        bilder: [{ bild_url: "/resource.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Werkstatt",
      }),
    ).toEqual({ kind: "none" });
  });

  it("uses only a Treffpunkt's own first image", () => {
    expect(
      resolveCardImage({
        typeKey: "treffpunkt",
        bilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "meet",
        fallbacks,
        alt: "Quartiertreff",
      }),
    ).toEqual({ kind: "url", src: "/place.webp", alt: "Quartiertreff" });

    expect(
      resolveCardImage({
        typeKey: "treffpunkt",
        primaryKategorie: "meet",
        fallbacks,
        alt: "Quartiertreff",
      }),
    ).toEqual({ kind: "none" });
  });

  it("prefers an Aktivität's own first image", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: [{ bild_url: "/activity.webp" }],
        treffpunktBilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({ kind: "url", src: "/activity.webp", alt: "Gemeinsam kochen" });
  });

  it("falls back from an Aktivität to its linked Treffpunkt image", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        treffpunktBilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({ kind: "url", src: "/place.webp", alt: "Gemeinsam kochen" });
  });

  it("falls back from an Aktivität to its primary category image", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({
      kind: "url",
      // Generic category artwork says nothing about this entry — decorative.
      src: "theme/assets/fallbacks/food.webp",
      alt: "",
    });
  });

  it("skips a foreign Aktivität image and continues the cascade", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: [{ bild_url: "https://cdn.example.com/activity.webp" }],
        treffpunktBilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({ kind: "url", src: "/place.webp", alt: "Gemeinsam kochen" });

    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: [{ bild_url: "http://cdn.example.com/activity.webp" }],
        treffpunktBilder: [{ bild_url: "//cdn.example.com/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({
      kind: "url",
      src: "theme/assets/fallbacks/food.webp",
      alt: "",
    });
  });

  it("tints rather than embedding a foreign image when nothing local remains", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: [{ bild_url: "https://cdn.example.com/activity.webp" }],
        treffpunktBilder: [{ bild_url: "data:image/webp;base64,AAAA" }],
        primaryKategorie: "unknown",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({ kind: "tint" });
  });

  it("never embeds a foreign Treffpunkt image", () => {
    expect(
      resolveCardImage({
        typeKey: "treffpunkt",
        bilder: [{ bild_url: "https://cdn.example.com/place.webp" }],
        primaryKategorie: "meet",
        fallbacks,
        alt: "Quartiertreff",
      }),
    ).toEqual({ kind: "none" });
  });

  it("uses a tint when an Aktivität has no image in the cascade", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: [{ bild_url: null }, { bild_url: "/ignored.webp" }],
        treffpunktBilder: [
          { bild_url: null },
          { bild_url: "/ignored-place.webp" },
        ],
        primaryKategorie: "unknown",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual({ kind: "tint" });
  });
});

describe("isLocalImageSrc", () => {
  it.each([
    "/images/x.webp",
    "images/x.webp",
    "./images/x.webp",
    "../images/x.webp",
    "theme/assets/fallbacks/food.svg",
  ])("accepts local path %j", (src) => {
    expect(isLocalImageSrc(src)).toBe(true);
  });

  it.each([
    " https://cdn.example.com/x.webp",
    "https://cdn.example.com/x.webp ",
    "ht\ttps://cdn.example.com/x.webp",
    "https:\n//cdn.example.com/x.webp",
    "https:\r//cdn.example.com/x.webp",
    "https:\f//cdn.example.com/x.webp",
    "https:\0//cdn.example.com/x.webp",
    "//cdn.example.com/x.webp",
    "HTTP://cdn.example.com/x.webp",
    "data:image/webp;base64,AAAA",
    "javascript:alert(1)",
    "",
  ])("rejects non-local or browser-normalized source %j", (src) => {
    expect(isLocalImageSrc(src)).toBe(false);
  });

  it.each([null, undefined, 42, {}])("rejects non-string source %j", (src) => {
    expect(isLocalImageSrc(src)).toBe(false);
  });
});
