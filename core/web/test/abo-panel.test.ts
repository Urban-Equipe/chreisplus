import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { serializeAboFilter } from "../src/lib/abo/canonical-filter";
import { aboPanelIdSuffix } from "../src/lib/abo/panel-id";
import {
  expectAboBrowseSemantics,
  expectAboPanelPlacement,
  expectCalendarLink,
  expectNoCalendarLink,
  expectPresentedAboFields,
} from "./helpers/abo-html";
import {
  BUILD_TEST_TIMEOUT,
  build,
  buildWithGermanSeriesFixture,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";
import { writePagingFixture } from "./helpers/paging-fixture";

function readDist(rel: string): string {
  return readFileSync(join(clientDist, rel), "utf8");
}

function readSource(rel: string): string {
  return readFileSync(join(webRoot, "src", rel), "utf8");
}

describe.sequential("AboPanel integration", () => {
  beforeAll(() => {
    buildWithGermanSeriesFixture();
  });

  it("derives deterministic per-scope control ids", () => {
    expect(aboPanelIdSuffix("liste", "/")).toBe("liste-root");
    expect(aboPanelIdSuffix("agenda", "/aktivitaet/kategorie/food/")).toBe(
      "agenda-aktivitaet-kategorie-food",
    );
    // One panel per page: identical mount+filter reuse is not rendered twice.
    expect(aboPanelIdSuffix("liste", "/aktivitaet/kategorie/food/")).toBe(
      "liste-aktivitaet-kategorie-food",
    );
  });

  it("places panel after map results and before SiteFuss on karte treffpunkt", () => {
    const html = readDist("de/karte/treffpunkt/index.html");
    expectAboPanelPlacement(html, {
      mount: "karte",
      filterPath: "/treffpunkt/",
      afterMarkers: ['class="eintrags-liste"'],
    });
    expectPresentedAboFields(
      html,
      aboPanelIdSuffix("karte", "/treffpunkt/"),
      "/de/abo/anmelden/",
    );
    expectNoCalendarLink(html);
  });

  it("places panel after agenda days and before SiteFuss", () => {
    const html = readDist("de/agenda/aktivitaet/zeit/heute/index.html");
    expectAboPanelPlacement(html, {
      mount: "agenda",
      filterPath: "/aktivitaet/",
      afterMarkers: ['class="agenda-day"'],
    });
    expectPresentedAboFields(
      html,
      aboPanelIdSuffix("agenda", "/aktivitaet/"),
      "/de/abo/anmelden/",
    );
    expectCalendarLink(html, "/export/aktivitaeten.ics");
  });

  it("places panel after hub links on root liste and karte hubs", () => {
    for (const [rel, mount, filterPath] of [
      ["de/liste/index.html", "liste", "/"],
      ["de/karte/index.html", "karte", "/"],
    ] as const) {
      const html = readDist(rel);
      expectAboPanelPlacement(html, {
        mount,
        filterPath,
        afterMarkers: ['class="hub-links"'],
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix(mount, filterPath),
        "/de/abo/anmelden/",
      );
      expectNoCalendarLink(html);
    }
  });

  describe("exact ICS matrix", () => {
    const positive: [string, string][] = [
      ["de/liste/aktivitaet/index.html", "/export/aktivitaeten.ics"],
      [
        "de/liste/aktivitaet/kategorie/food/index.html",
        "/export/kategorie/food.ics",
      ],
      ["de/karte/aktivitaet/index.html", "/export/aktivitaeten.ics"],
      ["de/agenda/index.html", "/export/aktivitaeten.ics"],
      [
        "de/agenda/aktivitaet/kategorie/food/index.html",
        "/export/kategorie/food.ics",
      ],
    ];

    const suppressed: string[] = [
      "de/liste/index.html",
      "de/liste/treffpunkt/index.html",
      "de/liste/ressource/index.html",
      "de/liste/quartier/testquartier/index.html",
      "de/liste/aktivitaet/kategorie/food+meet/index.html",
      "de/liste/treffpunkt/kategorie/food+meet/index.html",
      "de/liste/aktivitaet/kategorie/meet/quartier/testquartier/index.html",
      "de/karte/treffpunkt/index.html",
      "de/karte/ressource/index.html",
      "de/agenda/treffpunkt/index.html",
    ];

    it("suppresses calendar on activity-only multi-category liste filter", () => {
      expectNoCalendarLink(
        readDist("de/liste/aktivitaet/kategorie/food+meet/index.html"),
      );
    });

    it.each(positive)("shows exact calendar on %s", (rel, href) => {
      expectCalendarLink(readDist(rel), href);
    });

    it.each(suppressed)("suppresses calendar on %s", (rel) => {
      expectNoCalendarLink(readDist(rel));
    });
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

  it("AboPanel source uses scoped ids and no client directive", () => {
    const source = readSource("components/AboPanel.astro");
    expect(source).toContain("aboPanelIdSuffix");
    expect(source).not.toMatch(/\bid="abo-email"/);
    expect(source).not.toContain("client:");
  });

  it("browse surfaces stay no-JS aside from map script", () => {
    expectAboBrowseSemantics(
      readDist("de/liste/treffpunkt/kategorie/meet/index.html"),
    );
    expectAboBrowseSemantics(readDist("de/agenda/index.html"));
  });

  it("places panel after zero-hit message on valid empty liste filter", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-empty-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const html = readDist("de/liste/aktivitaet/index.html");
      expect(html).toContain("Benachrichtige mich, wenn etwas dazukommt");
      expectAboPanelPlacement(html, {
        mount: "liste",
        filterPath: "/aktivitaet/",
        afterMarkers: ["Keine Einträge."],
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/aktivitaet/"),
        "/de/abo/anmelden/",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
      buildWithGermanSeriesFixture();
    }
  });

  it("uses non-root base in form action when CHREISPLUS_BASE is set", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    try {
      rmSync(join(webRoot, "dist"), { recursive: true, force: true });
      buildWithSanitizedEnv(mini, { CHREISPLUS_BASE: "/portal/" });
      const html = readDist("de/liste/treffpunkt/kategorie/meet/index.html");
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/treffpunkt/kategorie/meet/"),
        "/portal/de/abo/anmelden/",
      );
    } finally {
      buildWithGermanSeriesFixture();
    }
  });

  it("places panel after results, pager, and before SiteFuss on liste page 1", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-pager-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const html = readDist("de/liste/treffpunkt/index.html");
      expectAboPanelPlacement(html, {
        mount: "liste",
        filterPath: "/treffpunkt/",
        afterMarkers: ['class="eintrags-liste"'],
        afterPager: true,
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/treffpunkt/"),
        "/de/abo/anmelden/",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
      buildWithGermanSeriesFixture();
    }
  });
});
