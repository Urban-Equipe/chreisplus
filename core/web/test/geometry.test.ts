import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function styleSheets(): { file: string; css: string }[] {
  const dir = join(webRoot, "src/styles");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".css"))
    .map((file) => ({
      file,
      css: readFileSync(join(dir, file), "utf8"),
    }));
}

function radiusDeclarations(css: string): { value: string; index: number }[] {
  return [...css.matchAll(/border-radius:\s*([^;]+);/g)].map((match) => ({
    value: match[1].trim(),
    index: match.index ?? 0,
  }));
}

describe("sharp geometry", () => {
  it("allows only square corners or full circles on authored CSS", () => {
    for (const { file, css } of styleSheets()) {
      for (const { value, index } of radiusDeclarations(css)) {
        if (value === "0") {
          continue;
        }
        if (value === "50%") {
          const context = css.slice(Math.max(0, index - 240), index);
          const allowed =
            context.includes("category-icon-chip") ||
            context.includes("entry-card__circle") ||
            context.includes("start-kreis") ||
            context.includes("highlight-step") ||
            context.includes("highlight-dot") ||
            context.includes("site-fuss") ||
            context.includes("karte-legende") ||
            // why: the start-hero legend dot is a full circle, same as the map legend.
            context.includes("start-legende") ||
            // why: the Kreis hero legend uses the same 20px circular type dot.
            context.includes("kreis-legende") ||
            context.includes("filter-leiste__badge") ||
            context.includes("filter-blatt__punkt");
          expect(
            allowed,
            `${file}: circle radius without category chip, start hero, or footer`,
          ).toBe(true);
          continue;
        }
        expect.fail(`${file}: disallowed border-radius ${value}`);
      }
    }
  });

  it("keeps filter category chips as full circles", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const filterChip =
      /\.filter-bar__kategorie\s+\.category-icon-chip\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(css).not.toContain(".entry-card__chips");
    expect(filterChip).toContain("border-radius: 50%;");
  });

  it("squares MapLibre popup and control chrome", () => {
    const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
    const popup =
      /\.karte-canvas \.maplibregl-popup-content\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    const canvas = /\.karte-canvas\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(canvas).toContain("border-radius: 0;");
    expect(popup).toContain("border-radius: 0;");
    expect(css).toMatch(
      /\.karte-canvas \.maplibregl-ctrl[\s\S]*?\{[^}]*border-radius:\s*0/,
    );
  });
});
