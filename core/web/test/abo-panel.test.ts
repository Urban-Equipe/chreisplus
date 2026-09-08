import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { serializeAboFilter } from "../src/lib/abo/canonical-filter";
import {
  assertNoClientJs,
  BUILD_TEST_TIMEOUT,
  build,
  buildWithGermanSeriesFixture,
  clientDist,
  webRoot,
} from "./helpers/build-harness";
import { writePagingFixture } from "./helpers/paging-fixture";

function readDist(rel: string): string {
  return readFileSync(join(clientDist, rel), "utf8");
}

function readSource(rel: string): string {
  return readFileSync(join(webRoot, "src", rel), "utf8");
}

function expectAboPanelPlacement(html: string, hasList = true): void {
  const panelIdx = html.indexOf('class="abo-panel"');
  const fussIdx = html.indexOf('class="site-fuss"');
  expect(panelIdx).toBeGreaterThanOrEqual(0);
  expect(fussIdx).toBeGreaterThan(panelIdx);
  if (hasList) {
    const listIdx = html.indexOf('class="eintrags-liste"');
    expect(listIdx).toBeGreaterThanOrEqual(0);
    expect(panelIdx).toBeGreaterThan(listIdx);
  }
}

function expectAboFormSemantics(html: string): void {
  expect(html.match(/type="email"/g)).toHaveLength(1);
  expect(html).toContain('name="frequenz"');
  expect(html).toContain('name="filter_pfad"');
  expect(html).toContain('name="filter_version"');
  expect(html).toContain('name="firma"');
  expect(html).toContain('class="abo-hp"');
  expect(html).toContain('action="/de/abo/anmelden/"');
  expect(html).not.toContain("client:");
  assertNoClientJs(html);
}

function expectNoCalendarLink(html: string): void {
  expect(html).not.toContain('href="/export/');
  expect(html).not.toContain("In den Kalender");
}

function expectCalendarLink(html: string, href: string): void {
  expect(html).toContain(`href="${href}"`);
  expect(html).toContain("In den Kalender");
}

describe("AboPanel integration", () => {
  buildWithGermanSeriesFixture();

  it("AboPanel.astro exists with required helpers and no client directive", () => {
    const source = readSource("components/AboPanel.astro");
    expect(source).toContain("normalizeAboState");
    expect(source).toContain("serializeAboFilter");
    expect(source).toContain("aboScopeHeading");
    expect(source).toContain("exactCalendarHref");
    expect(source).toContain('class="abo-panel"');
    expect(source).not.toContain("client:");
  });

  it("places the panel after results/pager and before SiteFuss on liste treffpunkt meet", () => {
    const html = readDist("de/liste/treffpunkt/kategorie/meet/index.html");
    expectAboPanelPlacement(html);
    expectAboFormSemantics(html);
    expectNoCalendarLink(html);
  });

  it("covers liste and karte root hubs with whole-catalog scope", () => {
    for (const rel of ["de/liste/index.html", "de/karte/index.html"]) {
      const html = readDist(rel);
      expect(html).toContain('class="abo-panel"');
      expect(html).toContain('class="site-fuss"');
      expect(html).toContain('value="/"');
      expect(html).toContain("Alle neuen Einträge");
      expectNoCalendarLink(html);
      expectAboFormSemantics(html);
    }
  });

  it("covers agenda hub with normalized aktivitaet scope and no zeit", () => {
    const html = readDist("de/agenda/index.html");
    expect(html).toContain('class="abo-panel"');
    expect(html).toContain('class="site-fuss"');
    expect(html).toContain('value="/aktivitaet/"');
    expect(html).not.toMatch(/filter_pfad" value="[^"]*zeit/);
    expectCalendarLink(html, "/export/aktivitaeten.ics");
    expectAboFormSemantics(html);
  });

  it("offers exact calendar for single-category aktivitaet only", () => {
    const foodAkt = readDist("de/liste/aktivitaet/kategorie/food/index.html");
    expectCalendarLink(foodAkt, "/export/kategorie/food.ics");

    const meetAkt = readDist("de/liste/aktivitaet/kategorie/meet/index.html");
    expectCalendarLink(meetAkt, "/export/kategorie/meet.ics");

    expectNoCalendarLink(readDist("de/liste/treffpunkt/index.html"));
    expectNoCalendarLink(readDist("de/liste/ressource/index.html"));
    expectNoCalendarLink(readDist("de/liste/quartier/testquartier/index.html"));
  });

  it("normalizes agenda zeit away in hidden filter path for food category", () => {
    expect(
      serializeAboFilter(
        {
          typ: "aktivitaet",
          kategorien: ["food"],
          quartier: null,
          zeit: "heute",
          page: 2,
        },
        "agenda",
      ).filterPath,
    ).toBe("/aktivitaet/kategorie/food/");

    const html = readDist("de/agenda/aktivitaet/zeit/heute/index.html");
    expect(html).toContain('value="/aktivitaet/"');
    expect(html).not.toMatch(/filter_pfad" value="[^"]*zeit/);
  });

  it("styles abo management pages with shared abo.css primitives", () => {
    for (const page of [
      "pages/de/abo/bestaetigen.astro",
      "pages/de/abo/verwalten.astro",
      "pages/de/abo/beenden.astro",
      "pages/de/abo/hinweis.astro",
    ]) {
      const source = readSource(page);
      expect(source, page).toContain("styles/abo.css");
      expect(source, page).not.toContain("styles/diagnose.css");
    }
  });

  it("shows zero-hit copy on empty aktivitaet liste", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-empty-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const html = readDist("de/liste/aktivitaet/index.html");
      expect(html).toContain("Benachrichtige mich, wenn etwas dazukommt");
      expect(html).toContain("Keine Einträge.");
      expect(html).toContain('content="noindex"');
      expect(html).toContain('class="abo-panel"');
      expectCalendarLink(html, "/export/aktivitaeten.ics");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
