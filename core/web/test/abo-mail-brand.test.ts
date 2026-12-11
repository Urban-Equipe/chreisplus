import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { loadMailBrand } from "../src/lib/abo/mail-brand";

describe("loadMailBrand", () => {
  it("takes colours from the theme and has no logo or credit without a mail section", () => {
    const brand = loadMailBrand(resolve(__dirname, "../../beispiel-stadt"));

    expect(brand.ink).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(brand.types.aktivitaet).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(brand.logo).toBeNull();
    expect(brand.credit).toBeNull();
  });

  it("loads the instance logo as a PNG sized for display", () => {
    const brand = loadMailBrand(
      resolve(__dirname, "../../../instance-zuerich"),
    );

    expect(brand.logo?.content.subarray(1, 4).toString()).toBe("PNG");
    expect(brand.logo?.width).toBe(92);
    expect(brand.logo?.height).toBeGreaterThan(40);
    expect(brand.credit).toMatch(/Urban Equipe/);
  });
});
