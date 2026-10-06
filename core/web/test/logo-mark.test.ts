import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { serializeCssUrl } from "../src/lib/theme/asset-url";
import { isLocalImageSrc } from "../src/lib/theme/resolve-image";
import { webRoot } from "./helpers/build-harness";

describe("LogoMark and reference header", () => {
  it("renders layered logo tokens and reference header structure", () => {
    const logo = readFileSync(
      join(webRoot, "src/components/LogoMark.astro"),
      "utf8",
    );
    const header = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );

    expect(logo).toContain("--logo-accent");
    expect(logo).toContain("--color-brand-logo");
    expect(logo).toContain("logoWordmark");
    expect(logo).toContain("logoAccentMask");
    expect(logo).toContain("isLocalImageSrc");
    expect(logo).toContain("serializeCssUrl");
    expect(header).not.toContain('name="site-kopf-nav"');
    const positions = [
      header.indexOf("<LogoMark"),
      header.indexOf('class="header-search"'),
      header.indexOf("Aktivitäten"),
      header.indexOf("Ressourcen"),
      header.indexOf("Treffpunkte"),
    ];
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(header).toContain('<details class="header-search"');
    expect(header).toContain("href={`${base}de/suche/`}");
    expect(header).toContain("open={searchFormId !== undefined}");
  });

  it("rejects non-local logo assets and serializes mask URLs safely", () => {
    expect(isLocalImageSrc("https://evil.example/logo.png")).toBe(false);
    expect(isLocalImageSrc("/theme-assets/logo.png")).toBe(true);
    expect(serializeCssUrl('/theme-assets/x"mask\\test.png')).toBe(
      '/theme-assets/x\\"mask\\\\test.png',
    );

    const logo = readFileSync(
      join(webRoot, "src/components/LogoMark.astro"),
      "utf8",
    );
    expect(logo).toMatch(
      /safeThemeAssetUrl|isLocalImageSrc[\s\S]*serializeCssUrl\(maskUrl\)/,
    );
  });
});
