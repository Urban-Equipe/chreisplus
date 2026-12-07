import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  kartePinsClickable,
  karteShowsNavigationControl,
  resolveKarteLayout,
} from "../src/lib/karte/layout";
import { webRoot } from "./helpers/build-harness";

function source(path: string): string {
  return readFileSync(join(webRoot, path), "utf8");
}

describe("hero map contract", () => {
  it("keeps both heroes quiet and leaves area framed until a layout is passed", () => {
    expect(kartePinsClickable("hero-start")).toBe(false);
    expect(kartePinsClickable("hero-kreis")).toBe(false);
    expect(karteShowsNavigationControl("hero-start")).toBe(false);
    expect(karteShowsNavigationControl("hero-kreis")).toBe(false);
    expect(kartePinsClickable("streifen")).toBe(false);
    expect(kartePinsClickable("locator")).toBe(true);
    expect(resolveKarteLayout("area", undefined)).toBeNull();
    expect(resolveKarteLayout("area", "hero-start")).toBe("hero-start");
    expect(source("src/lib/karte/layout.ts")).toContain(
      "export function heroCameraFor",
    );
  });

  it("opens a hero with the hero camera, strip gestures, and a loaded poster flag", () => {
    const client = source("src/scripts/karte-client.ts");
    expect(client).toContain("heroCameraFor");
    expect(client).toContain('dataset.karteGeladen = "true"');
    expect(client).toContain("STRIP_MAP_GESTURES");
    expect(client).toContain("STRIP_MAX_PITCH");
    expect(client).toContain("bindKarteVollbild");
    expect(client).toContain("vollbildCameraFor");
  });
});

describe("hero map markup", () => {
  const astro = source("src/components/Karte.astro");

  it("marks the wrap, passes the camera, and skips the in-map legend and zoom column", () => {
    expect(astro).toContain("karte-wrap--hero");
    expect(astro).toMatch(
      /const hero = layout === "hero-start" \|\| layout === "hero-kreis"/,
    );
    expect(astro).toMatch(/showLegend = !hero &&/);
    expect(astro).toMatch(/kameraJson =\s*strip \|\| hero/);
    expect(astro).toContain('slot name="poster"');
    expect(astro).toContain('slot name="filter"');
    const widen = astro.indexOf("data-karte-vergroessern");
    expect(astro.lastIndexOf("strip || hero", widen)).toBeGreaterThan(-1);
    // why: fullscreen Kreis needs the same column; CSS hides it until then.
    const tilt = astro.indexOf("data-karte-neigung");
    const tiltGate = astro.lastIndexOf("(strip || hero)", tilt);
    expect(tiltGate).toBeGreaterThan(-1);
  });
});

describe("start hero page", () => {
  const page = source("src/components/StartSeite.astro");
  const css = source("src/styles/start.css");
  const karteCss = source("src/styles/karte.css");
  const kopf = source("src/styles/kopf.css");

  it("replaces the collage and the bottom map with a city hero", () => {
    // why: T13 deletes the unused circle collage. The start page already renders the city hero.
    expect(
      existsSync(join(webRoot, "src/components/StartHeroKreise.astro")),
    ).toBe(false);
    expect(page).not.toContain("StartHeroKreise");
    expect(page).not.toContain("GebietKarte");
    expect(page).toContain('layout="hero-start"');
    expect(page).toContain('mode="area"');
    expect(page).toContain("heroMapSrc");
    expect(page).toContain("data-karte-poster");
    expect(page).toContain("start-legende");
    // why: screen readers name the list as the map legend.
    expect(page).toContain(
      '<ul class="start-legende" aria-label="Kartenlegende">',
    );
    expect(source("src/components/Karte.astro")).toContain(
      '<ul class="karte-legende" aria-label="Kartenlegende">',
    );
    // why: a type with no pins, such as Ressourcen 0, stays off the legend.
    expect(page).toContain(
      "ENTITY_TYPE_KEYS.filter((type) => typeCounts[type] > 0)",
    );
    expect(page).toContain("LIST_HEADING");
    expect(page).toContain("mitWas");
    expect(page).toContain('mount="karte"');
    expect(page).toMatch(/typ:\s*null/);
    expect(page).toMatch(/kategorien:\s*\[\]/);
    expect(page).toMatch(/quartier:\s*null/);
    expect(page).toMatch(/kreis:\s*null/);
    expect(page).toMatch(/zeit:\s*null/);
    expect(page).toMatch(/page:\s*1/);
  });

  it("sets the one-line title, the column, and the legend", () => {
    expect(css).toMatch(/\.start-hero h1\s*\{[^}]*white-space:\s*nowrap/s);
    expect(css).toContain("font-size: clamp(1.75rem, 4vw, 2.75rem);");
    expect(css).toContain("font-size: clamp(3rem, 4.2vw, 3.5rem);");
    expect(css).toMatch(/width:\s*700px/);
    expect(css).toMatch(/padding-top:\s*176px/);
    expect(css).toMatch(/\.start-legende\s*\{[^}]*top:\s*518px/s);
    expect(css).toMatch(/\.start-legende\s*\{[^}]*bottom:\s*80px/s);
    // why: on a phone the legend sits under the map instead of on the pins.
    expect(css).toMatch(
      /\.start-page \.start-hero__karte \.start-legende\s*\{[^}]*position:\s*static/s,
    );
    expect(css).toMatch(
      /\.start-legende__punkt\s*\{[^}]*width:\s*20px;[^}]*height:\s*20px;[^}]*border:\s*2px solid/s,
    );
    expect(css).toMatch(
      /\.start-legende__name\s*\{[^}]*font-size:\s*0\.875rem;[^}]*font-weight:\s*900/s,
    );
    expect(css).toMatch(/\.start-legende__zahl\s*\{[^}]*font-weight:\s*400/s);
    expect(css).toContain("var(--color-type-aktivitaet)");
    expect(css).toContain("var(--color-type-ressource)");
    expect(css).toContain("var(--color-type-treffpunkt)");
  });

  it("fades the start hero in paper and hides the poster after load", () => {
    // why: a short top fade and a 700px column fade leave the pins on the right readable.
    expect(css).toMatch(/96px[\s\S]{0,80}120px/);
    expect(css).toMatch(/calc\(100% - 80px\)/);
    expect(
      css.match(
        /\.start-page \.karte-wrap--hero:not\(\.karte-wrap--vollbild\)::before/g,
      ),
    ).toHaveLength(2);
    expect(css).toMatch(/700px[\s\S]{0,80}748px/);
    expect(karteCss).toMatch(
      /\.karte-wrap--hero:has\(\[data-karte-geladen\]\) \[data-karte-poster\]\s*\{[^}]*display:\s*none/s,
    );
  });

  it("sizes the hero map and shows the filter only in fullscreen", () => {
    expect(karteCss).toMatch(/\.karte-wrap--hero\s*\{[^}]*height:\s*480px/s);
    expect(karteCss).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*\.karte-wrap--hero\s*\{[^}]*height:\s*var\(--karte-hero-hoehe\)/s,
    );
    expect(karteCss).toMatch(
      /\.karte-wrap--hero\s*\{[^}]*touch-action:\s*pan-y/s,
    );
    expect(karteCss).toMatch(
      /\.karte-wrap--hero\.karte-wrap--vollbild\s*\{[^}]*position:\s*fixed/s,
    );
    expect(karteCss).toMatch(
      /\.karte-wrap--hero\.karte-wrap--vollbild\s*\{[^}]*inset:\s*var\(--site-header-hoehe,\s*0px\) 0 0/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.start-page\s+\.start-hero__copy,\s*html:has\(\.karte-wrap--vollbild\)\s+\.start-page\s+\.start-legende,\s*html:has\(\.karte-wrap--vollbild\)\s+\.start-page\s+\.start-hero__karte\s*>\s*\.skip-link\s*\{[^}]*display:\s*none/s,
    );
    expect(karteCss).toMatch(
      /\.karte-wrap--hero:not\(\.karte-wrap--vollbild\) > \.filter-leiste,[\s\S]*?\.karte-wrap--hero:not\(\.karte-wrap--vollbild\) > \.filter-blatt\s*\{[^}]*display:\s*none/s,
    );
  });

  it("lets the header go transparent over a hero without dropping its layer", () => {
    expect(kopf).toMatch(
      /\.page-shell:has\(\.karte-wrap--hero\)\s*>\s*\.site-header:not\(\.site-header--overlay\)\s*\{[^}]*background:\s*transparent/s,
    );
    expect(kopf).toMatch(/\.site-header\s*\{[^}]*z-index:\s*6/s);
    expect(kopf).toMatch(
      /\.page-shell:has\(\.karte-wrap--streifen\)\s*>\s*\.site-header:not\(\.site-header--overlay\)\s*\{[^}]*background:\s*transparent/s,
    );
  });
});
