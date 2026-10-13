import { describe, expect, it } from "vitest";

import { cardModel } from "../src/lib/liste/card";
import {
  attributingBild,
  isLocalImageSrc,
  resolveCardImage,
} from "../src/lib/theme/resolve-image";
import type { JoinedEntity } from "../src/lib/types";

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
    ).toEqual({ kind: "tint" });
  });

  it("tints a Ressource without any image in the cascade", () => {
    expect(
      resolveCardImage({
        typeKey: "ressource",
        bilder: null,
        treffpunktBilder: null,
        primaryKategorie: null,
        fallbacks: {},
        alt: "Raum",
      }),
    ).toEqual({ kind: "tint" });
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
    ).toEqual({ kind: "tint" });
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

  it("attributes the Treffpunkt photo when an Aktivität has none of its own", () => {
    const place = {
      bild_url: "/place.webp",
      bild_urheber: "Urban Equipe, 2026",
      bild_lizenz: "cc-by-sa-4.0" as const,
      bild_quelle_url: "https://urban-equipe.ch",
    };
    expect(
      attributingBild({
        typeKey: "aktivitaet",
        treffpunktBilder: [place],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual(place);
  });

  it("does not attribute category fallback artwork", () => {
    expect(
      attributingBild({
        typeKey: "aktivitaet",
        primaryKategorie: "food",
        fallbacks,
        alt: "Kochen",
      }),
    ).toBeNull();
  });

  it("is non-null exactly when the hero is an entity photo, not fallback art", () => {
    const cases = [
      {
        typeKey: "treffpunkt" as const,
        bilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "meet",
        fallbacks,
        alt: "Park",
        src: "/place.webp",
      },
      {
        typeKey: "aktivitaet" as const,
        bilder: [{ bild_url: "/activity.webp" }],
        treffpunktBilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Kochen",
        src: "/activity.webp",
      },
      {
        typeKey: "aktivitaet" as const,
        treffpunktBilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Kochen",
        src: "/place.webp",
      },
      {
        typeKey: "aktivitaet" as const,
        primaryKategorie: "food",
        fallbacks,
        alt: "Kochen",
        src: null,
      },
      {
        typeKey: "ressource" as const,
        bilder: [{ bild_url: "/resource.webp" }],
        primaryKategorie: "food",
        fallbacks,
        alt: "Raum",
        src: null,
      },
    ];
    for (const { src, ...args } of cases) {
      const image = resolveCardImage(args);
      const bild = attributingBild(args);
      if (src === null) {
        expect(bild).toBeNull();
      } else {
        expect(image).toEqual({ kind: "url", src, alt: args.alt });
        expect(bild?.bild_url).toBe(src);
      }
    }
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
    ).toEqual({ kind: "tint" });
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

describe("resolveCardImage detail context", () => {
  it("keeps detail heroes absent for Ressource and image-less Treffpunkt", () => {
    expect(
      resolveCardImage({
        typeKey: "ressource",
        bilder: null,
        treffpunktBilder: null,
        primaryKategorie: null,
        fallbacks: {},
        alt: "Raum",
        context: "detail",
      }),
    ).toEqual({ kind: "none" });

    expect(
      resolveCardImage({
        typeKey: "treffpunkt",
        bilder: null,
        primaryKategorie: "meet",
        fallbacks: {},
        alt: "Quartiertreff",
        context: "detail",
      }),
    ).toEqual({ kind: "none" });
  });

  it("still tints detail Aktivität heroes when the cascade is empty", () => {
    expect(
      resolveCardImage({
        typeKey: "aktivitaet",
        bilder: null,
        treffpunktBilder: null,
        primaryKategorie: null,
        fallbacks: {},
        alt: "Gemeinsam kochen",
        context: "detail",
      }),
    ).toEqual({ kind: "tint" });
  });

  it("still resolves detail hero URLs when a local image exists", () => {
    expect(
      resolveCardImage({
        typeKey: "treffpunkt",
        bilder: [{ bild_url: "/place.webp" }],
        primaryKategorie: "meet",
        fallbacks: {},
        alt: "Quartiertreff",
        context: "detail",
      }),
    ).toEqual({ kind: "url", src: "/place.webp", alt: "Quartiertreff" });
  });
});

describe("isLocalImageSrc", () => {
  it.each([
    ["/images/x.webp", "root-relative ASCII path"],
    ["images/x.webp", "relative ASCII path"],
    ["./images/x.webp", "dot-relative path"],
    ["../images/x.webp", "parent-relative path"],
    ["theme/assets/fallbacks/food.svg", "nested relative path"],
    ["/bilder/grünfläche.webp", "Unicode in root-relative path"],
    ["bilder/Café.webp", "Unicode in relative path"],
    ["/bilder/gr%C3%BCnfl%C3%A4che.webp", "percent-encoded Unicode path"],
    ["/bilder/my image.webp", "space inside filename"],
    ["/bilder/x.webp?v=2", "query string"],
    ["/bilder/x.webp#a", "fragment"],
    ["/bilder/x.webp?v=2#a", "query and fragment"],
    ["./bilder/Café.webp?size=large", "Unicode path with query"],
  ])("accepts local path %s (%s)", (src) => {
    expect(isLocalImageSrc(src)).toBe(true);
  });

  it.each([
    [" https://cdn.example.com/x.webp", "leading whitespace"],
    ["https://cdn.example.com/x.webp ", "trailing whitespace"],
    ["   ", "trim-only whitespace"],
    ["ht\ttps://cdn.example.com/x.webp", "control char in scheme"],
    ["https:\n//cdn.example.com/x.webp", "LF in scheme"],
    ["https:\r//cdn.example.com/x.webp", "CR in scheme"],
    ["https:\f//cdn.example.com/x.webp", "form feed in scheme"],
    ["https:\0//cdn.example.com/x.webp", "NUL in scheme"],
    ["//cdn.example.com/x.webp", "scheme-relative URL"],
    ["HTTP://cdn.example.com/x.webp", "http scheme"],
    ["https://cdn.example.com/x.webp", "https scheme"],
    ["data:image/webp;base64,AAAA", "data URL"],
    ["javascript:alert(1)", "javascript scheme"],
    ["\\\\server\\share\\x.webp", "UNC network path"],
    ["\\images\\x.webp", "backslash path"],
    ["file:///etc/passwd", "file scheme"],
    ["", "empty string"],
  ])("rejects non-local or unsafe source %s (%s)", (src) => {
    expect(isLocalImageSrc(src)).toBe(false);
  });

  it.each([null, undefined, 42, {}])("rejects non-string source %j", (src) => {
    expect(isLocalImageSrc(src)).toBe(false);
  });
});

describe("cardModel entity image URLs", () => {
  function treffpunkt(
    over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
  ): JoinedEntity {
    return {
      external_id: "x",
      source: "src-a",
      last_seen: null,
      first_seen: "2026-08-28T12:00:00+02:00",
      entitaet: "treffpunkt",
      slug: "s",
      titel: { de: "T" },
      ...over,
    };
  }

  it("rebases canonical /bilder/ entity images under CHREISPLUS_BASE", () => {
    const entity = treffpunkt({
      id: "tp_img",
      slug: "img",
      titel: { de: "Bild" },
      bilder: [{ bild_url: "/bilder/source/a.jpg" }],
    });
    expect(cardModel(entity, [entity], new Map(), "/").image).toEqual({
      kind: "url",
      src: "/bilder/source/a.jpg",
      alt: "Bild",
    });
    expect(cardModel(entity, [entity], new Map(), "/portal/").image).toEqual({
      kind: "url",
      src: "/portal/bilder/source/a.jpg",
      alt: "Bild",
    });
  });

  it("rebases nested canonical /bilder/ subpaths under CHREISPLUS_BASE", () => {
    const entity = treffpunkt({
      id: "tp_sub",
      slug: "sub",
      titel: { de: "Sub" },
      bilder: [{ bild_url: "/bilder/src-a/nested/image.jpg" }],
    });
    expect(cardModel(entity, [entity], new Map(), "/portal/").image).toEqual({
      kind: "url",
      src: "/portal/bilder/src-a/nested/image.jpg",
      alt: "Sub",
    });
  });

  it("tints rejected canonical /bilder/ URLs instead of passing them through themeAssetUrl", () => {
    const entity = treffpunkt({
      id: "tp_bad",
      slug: "bad",
      titel: { de: "Bad" },
      bilder: [{ bild_url: "/bilder/../etc/passwd" }],
    });
    expect(cardModel(entity, [entity], new Map(), "/").image).toEqual({
      kind: "tint",
    });
    expect(
      cardModel(entity, [entity], new Map(), "/", null, undefined, "detail")
        .image,
    ).toEqual({
      kind: "none",
    });
  });

  it("tints when a canonical /bilder/ URL contains a backslash", () => {
    const entity = treffpunkt({
      id: "tp_bs",
      slug: "bs",
      titel: { de: "Backslash" },
      bilder: [{ bild_url: "/bilder/x\\y.jpg" }],
    });
    expect(cardModel(entity, [entity], new Map(), "/").image).toEqual({
      kind: "tint",
    });
  });

  it("still rebases theme fallbacks through themeAssetUrl", () => {
    const entity: JoinedEntity = {
      ...treffpunkt({
        id: "ak_fb",
        slug: "fb",
        titel: { de: "Fallback" },
        kategorien: ["meet"],
      }),
      entitaet: "aktivitaet",
    };
    const assets = {
      icons: {},
      fallbacks: { meet: "theme/assets/fallbacks/meet.webp" },
    };
    expect(
      cardModel(entity, [entity], new Map(), "/portal/", null, assets).image,
    ).toEqual({
      kind: "url",
      src: "/portal/theme-assets/fallbacks/meet.webp",
      alt: "",
    });
  });
});
