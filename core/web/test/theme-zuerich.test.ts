import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { build, clientDist, webRoot } from "./helpers/build-harness";

describe("zuerich theme", () => {
  const dir = resolve(__dirname, "../../../instance-zuerich");

  it("declares local Roboto font assets", () => {
    resetThemeCache();
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.assets.fonts.regular).toContain("roboto-regular.woff2");
    expect(snap.assets.fonts.black).toContain("roboto-black.woff2");
    expect(
      existsSync(join(dir, "theme/assets/fonts/roboto-regular.woff2")),
    ).toBe(true);
    expect(existsSync(join(dir, "theme/assets/fonts/roboto-black.woff2"))).toBe(
      true,
    );
    expect(existsSync(join(dir, "theme/assets/fonts/OFL.txt"))).toBe(true);
  });

  it("copies local fonts and emits @font-face URLs in the build", {
    timeout: 180_000,
  }, () => {
    const buildDir = mkdtempSync(join(tmpdir(), "cp-zuerich-theme-build-"));
    cpSync(dir, buildDir, { recursive: true });

    try {
      build(buildDir);

      for (const filename of ["roboto-regular.woff2", "roboto-black.woff2"]) {
        expect(
          existsSync(join(webRoot, "public/theme-assets/fonts", filename)),
        ).toBe(true);
        expect(
          existsSync(join(clientDist, "theme-assets/fonts", filename)),
        ).toBe(true);
      }

      const html = readFileSync(join(clientDist, "de/index.html"), "utf8");
      expect(html).toContain("theme-assets/fonts/roboto-regular.woff2");
      expect(html).toContain("theme-assets/fonts/roboto-black.woff2");
      expect(html).not.toContain("fonts.googleapis");
    } finally {
      rmSync(buildDir, { recursive: true, force: true });
    }
  });
});
