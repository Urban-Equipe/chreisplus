import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("Header Ressourcen submenu", () => {
  const header = readFileSync(
    join(webRoot, "src/components/Header.astro"),
    "utf8",
  );
  const kopfCss = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

  it("links only Alle Ressourcen and renders orientation labels as text", () => {
    expect(header).toContain("<a href={ressourcenHref}>Alle Ressourcen</a>");
    expect(header).toContain('<span class="site-header__label">räume</span>');
    expect(header).toContain('<span class="site-header__label">wissen</span>');
    expect(header).toContain("site-header__label--more");
    expect(header).toContain("unterstützung");
    expect(header).toContain("<NavArrow />");
    expect(header).not.toMatch(/<a[^>]*>\s*räume\s*<\/a>/);
    expect(header).not.toMatch(/<a[^>]*>\s*wissen\s*<\/a>/);
    expect(header).not.toMatch(/<a[^>]*>\s*unterstützung\s*<\/a>/);
    expect(header).not.toContain("ressourcenart");
  });

  it("styles orientation labels with row rhythm but no link interaction", () => {
    expect(kopfCss).toContain(".site-header__label");
    expect(kopfCss).toMatch(
      /\.site-header__label\s*\{[^}]*min-height:\s*1\.75rem/s,
    );
    expect(kopfCss).not.toMatch(
      /\.site-header__label:hover|\.site-header__label:focus-visible/s,
    );
  });
});
