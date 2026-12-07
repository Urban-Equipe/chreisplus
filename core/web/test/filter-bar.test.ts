import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("FilterBar", () => {
  const path = join(webRoot, "src/components/FilterBar.astro");
  const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");

  it("exists and composes Ansicht, icon categories, time, and quartier details", () => {
    expect(existsSync(path)).toBe(true);
    const src = readFileSync(path, "utf8");
    expect(src).toContain('"filter-bar"');
    expect(src).toContain("filter-bar--ansicht-im-kopf");
    expect(src).toContain("<AnsichtNav");
    expect(src).toContain("KategorieChips");
    expect(src).not.toContain('class="kategorie-leiste"');
    expect(
      existsSync(join(webRoot, "src/components/KategorieLeiste.astro")),
    ).toBe(false);
    for (const page of [
      "src/components/KarteSeite.astro",
      "src/components/AgendaSeite.astro",
    ]) {
      const pageSrc = readFileSync(join(webRoot, page), "utf8");
      expect(pageSrc).not.toContain("KategorieLeiste");
      expect(pageSrc.indexOf("<FilterBlatt")).toBeLessThan(
        pageSrc.indexOf("<FilterLeiste"),
      );
      expect(pageSrc.indexOf("<FilterLeiste")).toBeLessThan(
        pageSrc.indexOf("<SiteFuss"),
      );
    }
    expect(css).not.toContain("kategorie-leiste");
    expect(css).toMatch(/\.filter-bar__ort-panel\s*\{[^}]*z-index:\s*5/s);
    expect(
      readFileSync(
        join(webRoot, "src/components/KategorieChips.astro"),
        "utf8",
      ),
    ).toContain("toggleKategorie");
    expect(src).toContain("withZeit");
    expect(src).toContain('aria-label="Filter"');
    expect(src).toContain("<details");
    expect(src).toContain("Alle Orte");
    expect(src).toContain("Kreis wählen");
    expect(src).not.toContain("Alle Quartiere");
    expect(src).toContain("withKreis");
    expect(src).toContain('aria-label="Kreise"');
    expect(src).toContain('aria-label="Quartiere"');
    expect(src).toContain("activeKreis === null");
    expect(src).toContain("quartiereImKreis");
    expect(src).toContain("filter-bar__ort-panel");
    expect(src).not.toContain("Heute");
    expect(src).not.toContain("Dieses Wochenende");
    expect(src).toContain("Diese Woche");
    expect(src).not.toContain('type="date"');
    expect(src).not.toContain("AgendaKalender");
    expect(src).toContain('<AnsichtNav current="liste"');
    expect(src).not.toContain("LIST_HEADING");
    expect(src).not.toContain("withTyp");
  });

  it("styles a wrapping toolbar with quartier at the end", () => {
    expect(css).toMatch(/\.filter-bar\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(
      /\.filter-bar__quartier\s*\{[^}]*margin-inline-start:\s*auto/s,
    );
    expect(css).toMatch(
      /\.filter-bar__quartier summary\s*\{[^}]*border-radius:\s*0;/s,
    );
  });

  it("paints inactive category chips with on-paper colour, not marker-text", () => {
    const src = readFileSync(path, "utf8");
    const inactive =
      /\.filter-bar__kategorie \.category-icon-chip\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(inactive).not.toMatch(/color:[^;]*--marker-text/);
    expect(inactive).not.toMatch(/border:[^;]*--marker-text/);
    expect(inactive).toMatch(/border:\s*2px solid var\(--color-ink/);
    expect(inactive).toMatch(/color:\s*var\(--color-ink/);
    expect(src).toContain("--filter-type: var(--color-ink);");
    expect(src).not.toContain("--filter-ink");
    expect(src).not.toContain("--marker-bg");
  });

  it("hides Agenda and Zeit chips when typ is Treffpunkte", () => {
    const filterBar = readFileSync(path, "utf8");
    const ansicht = readFileSync(
      join(webRoot, "src/components/AnsichtNav.astro"),
      "utf8",
    );
    expect(ansicht).toContain('state.typ !== "treffpunkt"');
    expect(ansicht).toContain('current === "agenda"');
    expect(filterBar).toContain('state.typ !== "treffpunkt"');
    expect(filterBar).toMatch(
      /state\.typ !== "treffpunkt"[\s\S]*filter-bar__zeit/,
    );
  });

  it("styles the open quartier details as a select overlay", () => {
    const src = readFileSync(path, "utf8");
    expect(src).toContain("<details");
    expect(src).not.toContain("<script");
    expect(css).toMatch(
      /\.filter-bar__quartier\s*\{[^}]*position:\s*relative/s,
    );
    expect(css).toMatch(
      /\.filter-bar__ort-panel\s*\{[^}]*position:\s*absolute/s,
    );
    expect(css).toMatch(
      /\.filter-bar__ort-panel\s*\{[^}]*background:\s*var\(--color-paper/s,
    );
    expect(css).toMatch(
      /\.filter-bar__ort-panel\s*\{[^}]*border:[^;]*var\(--color-ink/s,
    );
    expect(css).toMatch(/\.filter-bar__ort-panel\s*\{[^}]*z-index:/s);
  });

  it("does not no-store Treffpunkte Liste/Karte just because zeit is set", () => {
    const liste = readFileSync(
      join(webRoot, "src/components/ListeSeite.astro"),
      "utf8",
    );
    const karte = readFileSync(
      join(webRoot, "src/components/KarteSeite.astro"),
      "utf8",
    );
    const agenda = readFileSync(
      join(webRoot, "src/components/AgendaSeite.astro"),
      "utf8",
    );
    expect(liste).toContain("browseNeedsRequestClock");
    expect(liste).toContain('state.typ !== "treffpunkt"');
    expect(liste).toContain("private, no-store");
    expect(karte).toContain("browseNeedsRequestClock");
    expect(karte).toContain('state.typ !== "treffpunkt"');
    expect(karte).toContain("private, no-store");
    expect(agenda).toContain("private, no-store");
    expect(agenda).not.toContain("browseNeedsRequestClock");
  });

  it("canonicalizes typed Treffpunkte zeit pages to zeit-less URLs", () => {
    const liste = readFileSync(
      join(webRoot, "src/components/ListeSeite.astro"),
      "utf8",
    );
    const karte = readFileSync(
      join(webRoot, "src/components/KarteSeite.astro"),
      "utf8",
    );
    for (const src of [liste, karte]) {
      expect(src).toContain(
        'state.typ === "treffpunkt" && state.zeit !== null',
      );
      expect(src).toMatch(/\{\s*\.\.\.state,\s*zeit:\s*null\s*\}/);
    }
  });

  it("drops the old Agenda calendar", () => {
    for (const path of [
      "src/components/AgendaKalender.astro",
      "src/scripts/agenda-kalender.ts",
      "src/scripts/agenda-kalender-client.ts",
    ]) {
      expect(existsSync(join(webRoot, path))).toBe(false);
    }
  });

  it("types AnsichtNav views so agenda push type-checks", () => {
    const ansicht = readFileSync(
      join(webRoot, "src/components/AnsichtNav.astro"),
      "utf8",
    );
    expect(ansicht).toContain(
      'const views: { id: Props["current"]; label: string; href: string }[] = [];',
    );
  });
});
