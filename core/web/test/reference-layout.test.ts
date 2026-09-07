import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { webRoot } from "./helpers/build-harness";

const components = join(webRoot, "src/components");

function read(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

function astroSources(): string {
  return globSync("src/**/*.astro", { cwd: webRoot })
    .map((path) => readFileSync(join(webRoot, path), "utf8"))
    .join("\n");
}

describe("reference layout", () => {
  it("uses English Astro component filenames and activeType wiring", () => {
    expect(existsSync(join(components, "Header.astro"))).toBe(true);
    expect(existsSync(join(components, "EntryCard.astro"))).toBe(true);
    expect(existsSync(join(components, "SiteKopf.astro"))).toBe(false);
    expect(existsSync(join(components, "EintragsKarte.astro"))).toBe(false);

    const sources = astroSources();
    expect(sources).not.toMatch(/SiteKopf|EintragsKarte/);
    expect(read("components/ListeSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );
  });
});
