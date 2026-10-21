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
    const leiste = readFileSync(
      join(webRoot, "src/components/KategorieLeiste.astro"),
      "utf8",
    );
    expect(leiste).toContain("Was möchtest du tun?");
    expect(leiste).toContain('class="kategorie-leiste"');
    for (const page of [
      "src/components/KarteSeite.astro",
      "src/components/AgendaSeite.astro",
    ]) {
      const pageSrc = readFileSync(join(webRoot, page), "utf8");
      expect(pageSrc.indexOf("<FilterBar")).toBeLessThan(
        pageSrc.indexOf("<KategorieLeiste"),
      );
      expect(pageSrc.indexOf("<KategorieLeiste")).toBeLessThan(
        pageSrc.indexOf("<SiteFuss"),
      );
    }
    expect(
      readFileSync(join(webRoot, "src/components/ListeSeite.astro"), "utf8"),
    ).not.toContain("KategorieLeiste");
    expect(css).toMatch(
      /html:has\(\.kategorie-leiste\)\s*\{[^}]*scroll-padding-bottom:\s*var\(--kategorie-leiste\)/s,
    );
    expect(css).toMatch(
      /html:has\(\.kategorie-leiste \.filter-bar__kategorie:focus\)\s*\{[^}]*scroll-padding-bottom:\s*0/s,
    );
    expect(css).toMatch(/\.kategorie-leiste\s*\{[^}]*position:\s*sticky/s);
    expect(css).toMatch(/\.kategorie-leiste\s*\{[^}]*bottom:\s*0/s);
    expect(css).toMatch(/\.kategorie-leiste\s*\{[^}]*z-index:\s*4/s);
    expect(css).toMatch(/\.filter-bar__ort-panel\s*\{[^}]*z-index:\s*5/s);
    expect(css).toMatch(
      /\.kategorie-leiste \.filter-bar__kategorie\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(css).toMatch(
      /\.kategorie-leiste \.filter-bar__kategorie\s*\{[^}]*text-decoration:\s*none/s,
    );
    expect(css).toMatch(
      /\.kategorie-leiste__titel\s*\{[^}]*color:\s*var\(--color-ink, #231f20\)/s,
    );
    expect(css).toMatch(
      /\.kategorie-leiste \.filter-bar__kategorie-name\s*\{[^}]*color:\s*var\(--color-ink, #231f20\)/s,
    );
    expect(css).toMatch(
      /@media \(max-width: 63\.999rem\)\s*\{\s*html:has\(\.site-menu__toggle\[aria-expanded="true"\]\) \.kategorie-leiste\s*\{[^}]*visibility:\s*hidden/s,
    );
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
    expect(src).toContain('type="date"');
    expect(src).toContain('name="von"');
    expect(src).toContain("filter-bar__datum");
    expect(src).toContain("AgendaKalender");
    expect(src).toContain('aria-label="Anzeigen"');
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
    expect(inactive).toMatch(
      /border:\s*2px solid var\(--filter-ink, var\(--color-ink\)\)/,
    );
    expect(inactive).toMatch(
      /color:\s*var\(--filter-ink, var\(--color-ink\)\)/,
    );
    expect(src).toMatch(
      /--filter-ink: var\(--color-type-\$\{state\.typ\}-text\);/,
    );
    expect(src).toContain("--filter-ink: var(--color-ink);");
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

  it("blocks the native date picker once the ink calendar is mounted", () => {
    const kalender = readFileSync(
      join(webRoot, "src/scripts/agenda-kalender.ts"),
      "utf8",
    );
    expect(kalender).toContain("input.showPicker = () => {}");
    expect(kalender).toMatch(
      /if \(event\.key === "Escape"\) \{\s*if \(root\.hidden\) \{\s*return;/s,
    );
    expect(kalender).toContain('addEventListener("mousedown"');
    expect(kalender).toContain('addEventListener("click"');
    expect(kalender).toContain("capture: true");
    expect(css).toContain(
      '.filter-bar__datum--js input[type="date"]::-webkit-calendar-picker-indicator',
    );
    expect(css).toMatch(
      /\.filter-bar__datum--js input\[type="date"\]::-webkit-calendar-picker-indicator\s*\{[^}]*pointer-events:\s*none/s,
    );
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
