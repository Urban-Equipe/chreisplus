import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("Header Ressourcen overview", () => {
  const header = readFileSync(
    join(webRoot, "src/components/Header.astro"),
    "utf8",
  );
  const kopfCss = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

  it("links Ressourcen as a type overview with no submenu labels", () => {
    expect(header).toContain('href={typeHref("ressource")}');
    expect(header).not.toContain("Alle Ressourcen");
    expect(header).not.toContain("räume");
    expect(header).not.toContain("wissen");
    expect(header).not.toContain("unterstützung");
    expect(header).not.toContain("site-header__label");
    expect(header).not.toContain("ressourcenart");
    expect(header).not.toContain("site-header__links");
  });

  it("does not style a Ressourcen submenu", () => {
    expect(kopfCss).not.toContain(".site-header__label");
    expect(kopfCss).not.toContain(".site-header__links");
  });
});
