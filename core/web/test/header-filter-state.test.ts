import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("Header filter state and current type", () => {
  const header = readFileSync(
    join(webRoot, "src/components/Header.astro"),
    "utf8",
  );
  const kopfCss = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

  it("accepts filterState and builds type/category hrefs from it", () => {
    expect(header).toContain("filterState");
    expect(header).toContain("forPortalType");
    expect(header).toContain("ensureKategorie");
    expect(header).toMatch(
      /aria-current=\{activeType === "aktivitaet" \? "true"/,
    );
    expect(header).toContain("site-header__group--current");
  });

  it("fills the current summary with type colour and marker-text", () => {
    expect(kopfCss).toContain(".site-header__group--current");
    expect(kopfCss).toMatch(
      /\.site-header__group--aktivitaet\s*\{[^}]*--group-on-fill:\s*var\(--color-type-aktivitaet-marker-text\)/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current summary\s*\{[^}]*background:\s*var\(--group-color\)/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current summary\s*\{[^}]*color:\s*var\(--group-on-fill\)/s,
    );
  });
});
