import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
  buildWithGermanSeriesFixture,
  clientDist,
  webRoot,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function readDist(rel: string): string {
  return readFileSync(join(clientDist, rel), "utf8");
}

function readSource(rel: string): string {
  return readFileSync(join(webRoot, "src", rel), "utf8");
}

async function readSsr(origin: string, pathname: string): Promise<string> {
  const response = await fetchSsr(origin, pathname);
  expect(response.status).toBe(200);
  return response.text();
}

describe("AboPanel integration", () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;
  let instanceDir = "";

  beforeAll(async () => {
    const built = buildWithGermanSeriesFixture();
    instanceDir = built.instanceDir;
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: instanceDir,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
    if (instanceDir !== "") {
      rmSync(instanceDir, { recursive: true, force: true });
    }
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
    // why: Treffpunkte-Karte adds karte-ergebnisse on the same list for the strip offset.
    expectAboPanelPlacement(html, {
      mount: "karte",
      filterPath: "/treffpunkt/",
      afterMarkers: ['class="eintrags-liste karte-ergebnisse"'],
    });
    expectPresentedAboFields(
      html,
      aboPanelIdSuffix("karte", "/treffpunkt/"),
      "/de/abo/anmelden/",
    );
    expectNoCalendarLink(html);
  });

  it("places panel after agenda days and before SiteFuss", async () => {
    const html = await readSsr(origin, "/de/agenda/aktivitaet/zeit/heute/");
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
    expectCalendarLink(html, "/de/kalender/filter/aktivitaet/");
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
    const positiveSsr: [string, string][] = [
      ["/de/agenda/", "/de/kalender/filter/aktivitaet/"],
      [
        "/de/agenda/aktivitaet/kategorie/food/",
        "/de/kalender/filter/aktivitaet/kategorie/food/",
      ],
      ["/de/liste/aktivitaet/", "/de/kalender/filter/aktivitaet/"],
      [
        "/de/liste/aktivitaet/kategorie/food/",
        "/de/kalender/filter/aktivitaet/kategorie/food/",
      ],
      ["/de/karte/aktivitaet/", "/de/kalender/filter/aktivitaet/"],
      [
        "/de/liste/aktivitaet/kategorie/food+meet/",
        "/de/kalender/filter/aktivitaet/kategorie/food+meet/",
      ],
      [
        "/de/liste/aktivitaet/kategorie/meet/quartier/testquartier/",
        "/de/kalender/filter/aktivitaet/kategorie/meet/quartier/testquartier/",
      ],
    ];

    const suppressedDist: string[] = [
      "de/liste/index.html",
      "de/liste/treffpunkt/index.html",
      "de/liste/ressource/index.html",
      "de/liste/treffpunkt/kategorie/food+meet/index.html",
      "de/karte/treffpunkt/index.html",
      "de/karte/ressource/index.html",
    ];

    it.each(positiveSsr)(
      "links the filter calendar on %s",
      async (pathname, href) => {
        expectCalendarLink(await readSsr(origin, pathname), href);
      },
    );

    it.each(suppressedDist)("suppresses calendar on %s", (rel) => {
      expectNoCalendarLink(readDist(rel));
    });

    it("suppresses calendar on a typeless quartier liste", async () => {
      expectNoCalendarLink(
        await readSsr(origin, "/de/liste/quartier/testquartier/"),
      );
    });

    it("suppresses calendar on agenda treffpunkt", async () => {
      expectNoCalendarLink(await readSsr(origin, "/de/agenda/treffpunkt/"));
    });
  });

  describe("filter calendar route", () => {
    it("serves the Aktivitäten of a filter as a calendar", async () => {
      const response = await fetchSsr(
        origin,
        "/de/kalender/filter/aktivitaet/kategorie/food/",
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/calendar");
      const body = await response.text();
      expect(body).toContain("BEGIN:VCALENDAR");
      expect(body).toMatch(/X-WR-CALNAME:Chreis\+: Aktivitäten in ganz /);
      const exported = readDist("export/kategorie/food.ics");
      const count = (ics: string) => ics.match(/BEGIN:VEVENT/g)?.length ?? 0;
      expect(count(body)).toBe(count(exported));
    });

    it.each([
      "/de/kalender/filter/",
      "/de/kalender/filter/treffpunkt/",
      "/de/kalender/filter/aktivitaet/kategorie/unbekannt/",
      "/de/kalender/filter/aktivitaet/zeit/heute/",
    ])("answers 404 for %s", async (pathname) => {
      const response = await fetchSsr(origin, pathname);
      expect(response.status).toBe(404);
    });
  });

  it("gives sentence pages the popover panel and the button", async () => {
    const html = await readSsr(origin, "/de/agenda/aktivitaet/");
    expect(html).toContain('class="satz-kopf"');
    expect(html).toContain('href="#abo-blatt"');
    expect(html).toMatch(/<section class="abo-panel"[^>]*id="abo-blatt"/);
    expect(html).toContain("data-abo-blatt");
  });

  it("normalizes agenda zeit away in hidden filter path for food category", async () => {
    expect(
      serializeAboFilter(
        {
          typ: "aktivitaet",
          kategorien: ["food"],
          quartier: null,
          kreis: null,
          zeit: "heute",
          page: 2,
        },
        "agenda",
      ).filterPath,
    ).toBe("/aktivitaet/kategorie/food/");

    const html = await readSsr(origin, "/de/agenda/aktivitaet/zeit/heute/");
    expect(html).toContain('value="/aktivitaet/"');
    expect(html).not.toMatch(/filter_pfad" value="[^"]*zeit/);
  });

  it("AboPanel source uses scoped ids and no client directive", () => {
    const source = readSource("components/AboPanel.astro");
    expect(source).toContain("aboPanelIdSuffix");
    expect(source).not.toMatch(/\bid="abo-email"/);
    expect(source).not.toContain("client:");
  });

  it("browse surfaces stay no-JS aside from map script", async () => {
    expectAboBrowseSemantics(
      readDist("de/liste/treffpunkt/kategorie/meet/index.html"),
    );
    expectAboBrowseSemantics(await readSsr(origin, "/de/agenda/"));
  });
});
