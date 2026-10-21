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

  it("accepts filterState and builds type hrefs from it", () => {
    expect(header).toContain("filterState");
    expect(header).toContain("forPortalType");
    expect(header).not.toContain("ensureKategorie");
    expect(header).toMatch(
      /aria-current=\{activeType === "aktivitaet" \? "true"/,
    );
    expect(header).toContain("site-header__group--current");
  });

  it("colours the current group with type-on-paper text, without a fill", () => {
    expect(kopfCss).toContain(".site-header__group--current");
    expect(kopfCss).toMatch(
      /\.site-header__group--aktivitaet\s*\{[^}]*--group-text:\s*var\(--color-type-aktivitaet-text\)/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current\s*\{[^}]*color:\s*var\(--group-text\)/s,
    );
    expect(kopfCss).not.toMatch(
      /\.site-header__group--current\s*\{[^}]*background:/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current \.site-header__arrow\s*\{[^}]*color:\s*var\(--group-text\)/s,
    );
    expect(kopfCss).not.toContain("--group-on-fill");
    expect(kopfCss).toMatch(
      /\.site-header__group--current::before\s*\{[^}]*transform:\s*scaleY\(1\)/s,
    );
    expect(kopfCss).not.toMatch(
      /\.site-header__group--current::before\s*\{[^}]*background:/s,
    );
  });
});
