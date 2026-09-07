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
    expect(existsSync(join(components, "CategoryIconChip.astro"))).toBe(true);
    expect(existsSync(join(components, "SiteKopf.astro"))).toBe(false);
    expect(existsSync(join(components, "EintragsKarte.astro"))).toBe(false);

    const sources = astroSources();
    expect(sources).not.toMatch(/SiteKopf|EintragsKarte/);

    expect(read("components/ListeSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );
    expect(read("components/KarteSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );
    expect(read("components/AgendaSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );

    expect(read("pages/de/aktivitaet/[slug].astro")).toContain(
      '<Header base={base} activeType="aktivitaet"',
    );
    expect(read("pages/de/ressource/[slug].astro")).toContain(
      '<Header base={base} activeType="ressource"',
    );
    expect(read("pages/de/treffpunkt/[slug].astro")).toContain(
      '<Header base={base} activeType="treffpunkt"',
    );

    expect(read("pages/de/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/karte/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/liste/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/quelle-melden/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/meldung/danke.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/meldung/fehler.astro")).toContain(
      "<Header base={base} activeType={null}",
    );

    const suche = read("pages/de/suche/index.astro");
    expect(suche).toContain("<Header base={base} activeType={null}");
    expect(suche).toContain('searchFormId="suche-hauptform"');
  });
});
