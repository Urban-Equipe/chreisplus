import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadAreaOutline,
  loadQuartierFeatures,
} from "../src/lib/export/load-config";
import { quartierOutlinePaint } from "../src/scripts/karte-client";
import { webRoot } from "./helpers/build-harness";

const page = readFileSync(
  join(webRoot, "src/pages/de/kreis/[knr].astro"),
  "utf8",
);
const css = readFileSync(join(webRoot, "src/styles/kreis-landing.css"), "utf8");
const astro = readFileSync(join(webRoot, "src/components/Karte.astro"), "utf8");
const client = readFileSync(
  join(webRoot, "src/scripts/karte-client.ts"),
  "utf8",
);
const kopf = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");
const karteCss = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");

describe("loadQuartierFeatures", () => {
  it("embeds only the Quartiere of the requested Kreis", () => {
    const dir = mkdtempSync(join(tmpdir(), "kreis-geo-"));
    const geo = join(dir, "geo");
    mkdirSync(geo, { recursive: true });
    writeFileSync(
      join(geo, "quartiere.geojson"),
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Eins", kreis: 1 },
            geometry: { type: "Point", coordinates: [8.5, 47.3] },
          },
          {
            type: "Feature",
            properties: { name: "Zwei", kreis: 2 },
            geometry: { type: "Point", coordinates: [8.6, 47.4] },
          },
          {
            type: "Feature",
            properties: { name: "Ohne" },
            geometry: { type: "Point", coordinates: [8.7, 47.5] },
          },
        ],
      }),
      "utf8",
    );
    const one = loadQuartierFeatures(dir, 1);
    expect(one.type).toBe("FeatureCollection");
    expect(one.features).toHaveLength(1);
    expect(
      (one.features[0] as { properties: { name: string } }).properties.name,
    ).toBe("Eins");
    expect(loadQuartierFeatures(dir, 2).features).toHaveLength(1);
    expect(loadQuartierFeatures(dir, 9).features).toHaveLength(0);
  });

  it("returns the filtered Kreis or Quartier outline and nothing for the city", () => {
    const dir = mkdtempSync(join(tmpdir(), "area-geo-"));
    const geo = join(dir, "geo");
    mkdirSync(geo, { recursive: true });
    writeFileSync(
      join(geo, "quartiere.geojson"),
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Enge", kreis: 2 },
            geometry: { type: "Polygon", coordinates: [] },
          },
          {
            type: "Feature",
            properties: { name: "Wollishofen", kreis: 2 },
            geometry: { type: "Polygon", coordinates: [] },
          },
          {
            type: "Feature",
            properties: { name: "Rathaus", kreis: 1 },
            geometry: { type: "Polygon", coordinates: [] },
          },
        ],
      }),
      "utf8",
    );
    const enge = loadAreaOutline(dir, { kreis: null, quartier: "enge" });
    expect(enge).not.toBeNull();
    if (enge === null) return;
    expect(enge.features).toHaveLength(1);
    expect(
      (enge.features[0] as { properties: { name: string } }).properties.name,
    ).toBe("Enge");
    expect(
      loadAreaOutline(dir, { kreis: 2, quartier: null })?.features,
    ).toHaveLength(2);
    expect(loadAreaOutline(dir, { kreis: null, quartier: null })).toBeNull();
  });
});

describe("quartier outline paint", () => {
  it("fills primary-light at 40% and strokes ink at 1.6px", () => {
    expect(quartierOutlinePaint({ fill: "#cbe9f5", line: "#000000" })).toEqual({
      fillColor: "#cbe9f5",
      fillOpacity: 0.4,
      lineColor: "#000000",
      lineWidth: 1.6,
    });
  });
});

describe("Kreis hero page", () => {
  it("replaces the collage and the bottom map with a hero-kreis Karte", () => {
    expect(page).toContain('layout="hero-kreis"');
    expect(page).toContain("heroMapSrc");
    expect(page).toContain('class="karte-hero__poster"');
    expect(page).toContain("loadQuartierFeatures");
    expect(page).toContain("quartierJson");
    expect(page).toContain("KreisHighlight");
    expect(page).toContain("Kreis wechseln");
    expect(page).toContain('class="start-hero__lead"');
    expect(page).toContain("FilterBlatt");
    expect(page).toContain("FilterLeiste");
    expect(page).toContain("mitWas");
    expect(page).toContain('mount="karte"');
    expect(page).toContain("mapAreaState(knr)");
    expect(page).toContain('class="kreis-hero-filter"');
    expect(page).toContain('class="kreis-legende"');
    expect(page).not.toContain("GebietKarte");
    expect(page).not.toContain("StartHeroKreise");
  });

  it("places the wide title, column, fades, and legend from DESIGN", () => {
    expect(css).toMatch(/width:\s*480px/);
    expect(css).toMatch(/top:\s*226px/);
    expect(css).toMatch(/height:\s*620px/);
    expect(css).toMatch(/top:\s*556px/);
    expect(css).toMatch(/110px/);
    expect(css).toMatch(/190px/);
    expect(css).toMatch(/540px/);
    expect(css).toMatch(/620px/);
    expect(css).toMatch(/640px/);
    expect(css).toMatch(/720px/);
    expect(css).toMatch(/60%/);
    expect(css).toMatch(/820px/);
    expect(css).toMatch(/white-space:\s*nowrap/);
    expect(css).toMatch(/clamp\(3rem,\s*4\.2vw,\s*3\.5rem\)/);
    expect(css).toMatch(/width:\s*20px/);
    expect(css).toMatch(/height:\s*20px/);
    expect(css).toMatch(/border:\s*2px solid var\(--color-ink/);
    expect(css).toMatch(/font-size:\s*0\.875rem/);
    expect(css).toMatch(/font-weight:\s*900/);
    expect(css).toMatch(/font-weight:\s*400/);
  });

  it("lays the narrow map out as a full-width strip under the text", () => {
    // why: the strip sits under the title, so left 50% plus a second full-bleed shift and a 214px fade put the map at left -60 and the legend on the pins.
    const narrow = css.slice(0, css.indexOf("@media (min-width: 64rem)"));
    expect(narrow).toMatch(
      /\.kreis-hero \.karte-wrap--hero\s*\{[^}]*left:\s*0/s,
    );
    expect(narrow).toMatch(
      /\.kreis-hero \.karte-wrap--hero\s*\{[^}]*transform:\s*none/s,
    );
    expect(narrow).toMatch(
      /\.kreis-hero \.karte-wrap--hero\s*\{[^}]*width:\s*100vw/s,
    );
    expect(narrow).toMatch(
      /\.kreis-hero \.karte-wrap--hero\s*\{[^}]*height:\s*480px/s,
    );
    expect(narrow).not.toMatch(/left:\s*50%/);
    expect(narrow).not.toMatch(/214px/);
    expect(narrow).toMatch(/\.kreis-legende\s*\{[^}]*position:\s*static/s);
    expect(narrow).not.toMatch(/top:\s*494px/);
  });

  it("fills the viewport when the Kreis hero is fullscreen", () => {
    expect(css).toMatch(
      /\.kreis-hero \.karte-wrap--hero\.karte-wrap--vollbild\s*\{[^}]*position:\s*fixed/s,
    );
    expect(css).toMatch(
      /\.kreis-hero \.karte-wrap--hero\.karte-wrap--vollbild\s*\{[^}]*height:\s*100dvh/s,
    );
    expect(css).toMatch(
      /\.kreis-hero \.karte-wrap--hero\.karte-wrap--vollbild\s*\{[^}]*transform:\s*none/s,
    );
  });

  it("collapses the Kreis title and legend onto one line in fullscreen", () => {
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.start-hero\.kreis-hero\s*\{[^}]*display:\s*flex/s,
    );
    // why: a z-index on the hero lifted the map over the header, so the logo vanished.
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.start-hero\.kreis-hero\s*\{[^}]*z-index:\s*auto/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.start-hero\.kreis-hero\s*\{[^}]*top:\s*calc\(112px/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.kreis-hero__copy\s*\{[^}]*z-index:\s*6/s,
    );
    expect(karteCss).toMatch(
      /body:has\(\.karte-wrap--vollbild\)\s*\{[^}]*margin-block-start:\s*0/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.kreis-hero\s+\.start-hero__lead\s*\{[^}]*display:\s*none/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.kreis-legende\s*\{[^}]*position:\s*static/s,
    );
  });

  it("shows the filter sheet only while the map is fullscreen", () => {
    expect(css).toMatch(
      /\.kreis-hero-filter\s*>\s*\.filter-leiste[\s\S]*display:\s*none/,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.kreis-hero-filter\s*>\s*\.filter-leiste\s*\{[^}]*display:\s*flex/s,
    );
  });
});

describe("shared hero map branch", () => {
  it("treats hero-start and hero-kreis as one static branch", () => {
    const shared = 'layout === "hero-start" || layout === "hero-kreis"';
    expect(client).toContain(shared);
    expect(astro).toContain(shared);
    // why: the merged hero branch calls heroCameraFor, which passes the layout into cameraFor.
    expect(client).toContain("heroCameraFor");
    expect(
      readFileSync(join(webRoot, "src/lib/karte/layout.ts"), "utf8"),
    ).toMatch(
      /cameraFor\(\s*\{\s*kreis:\s*args\.kreis,\s*quartier:\s*args\.quartier\s*\},\s*args\.layout,\s*cameraWidthFor\(args\.canvasPx\)/,
    );
    expect(client).toContain("STRIP_MAP_GESTURES");
    expect(client).toContain("STRIP_MAX_PITCH");
    expect(client).toContain("vollbildCameraFor");
    expect(client).toContain("bindKarteVollbild");
    expect(client).toContain("stripFitBoundsOptions(heroCamera())");
    expect(client).toContain("dataset.karteGeladen");
    expect(client).toContain("dataset.quartier");
    expect(client).toContain("quartierOutlinePaint");
    expect(client).toContain("--color-primary-light");
    expect(client).toContain("--color-ink");
    expect(astro).toContain("karte-wrap--hero");
    expect(astro).toContain("data-quartier");
    expect(astro).toMatch(/!hero/);
    expect(astro).toMatch(/\(strip \|\| hero\)\s*&&\s*\(/);
    expect(kopf).toContain(".karte-wrap--hero");
    expect(karteCss).toMatch(/\[data-karte-geladen\]/);
    expect(karteCss).toMatch(/\.karte-hero__poster/);
    expect(karteCss).toContain("karte-wrap--hero");
  });
});
