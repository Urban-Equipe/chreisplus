import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { assertSeasonPairs } from "../src/lib/theme/apca-pairs";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";

describe("beispiel-stadt theme", () => {
  it("matches Maximale Trennung herbst and declares local assets", () => {
    resetThemeCache();
    const dir = resolve(__dirname, "../../beispiel-stadt");
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#F1471D");
    expect(snap.types.ressource.fill).toBe("#305C13");
    expect(snap.types.treffpunkt.fill).toBe("#F9A70D");
    expect(snap.assets.fonts.regular).toContain("roboto-regular.woff2");
    expect(snap.assets.fonts.black).toContain("roboto-black.woff2");
    expect(Object.keys(snap.assets.icons).sort()).toEqual([
      "food",
      "make",
      "meet",
    ]);
    expect(Object.keys(snap.assets.fallbacks).sort()).toEqual([
      "food",
      "make",
      "meet",
    ]);
    expect(() => assertSeasonPairs(snap)).not.toThrow();
  });
});
