import { describe, expect, it } from "vitest";

import { sharePreviewImage } from "../src/lib/detail/share-image";

describe("sharePreviewImage", () => {
  it("uses the entity image when one is shown", () => {
    expect(
      sharePreviewImage({
        image: { kind: "url", src: "/bilder/park.jpg", alt: "Park" },
        logo: "theme/assets/logo.svg",
        base: "/",
        site: "https://chreisplus.test",
      }),
    ).toBe("https://chreisplus.test/bilder/park.jpg");
  });

  it("falls back to the page logo when the entry has no image", () => {
    expect(
      sharePreviewImage({
        image: { kind: "none" },
        logo: "theme/assets/logo.svg",
        base: "/",
        site: "https://chreisplus.test",
      }),
    ).toBe("https://chreisplus.test/theme-assets/logo.svg");
  });

  it("prefers the theme share image over the logo", () => {
    expect(
      sharePreviewImage({
        image: { kind: "none" },
        logo: "theme/assets/logo.svg",
        shareBild: "theme/assets/share.png",
        base: "/",
        site: "https://chreisplus.test",
      }),
    ).toBe("https://chreisplus.test/theme-assets/share.png");
  });
});
