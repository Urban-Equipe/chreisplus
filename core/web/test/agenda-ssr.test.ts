import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  buildWithGermanSeriesFixture,
  clientDist,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function listHtml(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) {
    return acc;
  }
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      listHtml(path, acc);
    } else if (name === "index.html") {
      acc.push(path);
    }
  }
  return acc;
}

let germanSeriesInstance = "";

afterAll(() => {
  if (germanSeriesInstance !== "") {
    rmSync(germanSeriesInstance, { recursive: true, force: true });
  }
});

describe("agenda request-time SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    const { instanceDir } = buildWithGermanSeriesFixture();
    germanSeriesInstance = instanceDir;
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: instanceDir,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("does not snapshot agenda or zeit list/map files", () => {
    expect(existsSync(join(clientDist, "de/agenda/index.html"))).toBe(false);
    const htmlFiles = listHtml(join(clientDist, "de"));
    expect(htmlFiles.some((p) => p.includes("/agenda/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/zeit/"))).toBe(false);
  });

  it("serves agenda HTML from Node with past details at 15:00", async () => {
    const response = await fetchSsr(origin, "/de/agenda/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<time datetime="2026-09-01T08:30:00.000Z"');
    expect(html).toContain('class="entry-card"');
    expect(html).toContain('class="entry-card__time"');
    expect(html).toMatch(
      /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
    );
    expect(html).toContain('class="eintrags-liste"');
    expect(html).toContain('class="agenda-day"');
    expect(html).toContain("Stand: 01.09.2026, 10:30");
    expect(html).not.toContain('<time datetime="2026-09-01T13:00:00.000Z"');
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
    expect(html).toContain('id="tag-2026-09-01"');
    expect(html).toContain('id="tag-2026-09-07"');
    expect(
      (html.match(/class="agenda-day"/g) ?? []).length,
    ).toBeGreaterThanOrEqual(7);

    const filter = html.slice(html.indexOf('aria-label="Filter"'));
    expect(filter).toContain('href="#tag-2026-09-01"');
    expect(filter).toContain(">Heute<");
    expect(filter).toContain('href="#tag-2026-09-05"');
    expect(filter).toContain(">Dieses Wochenende<");
    expect(filter).not.toContain("Diese Woche");
    expect(filter).not.toContain("/zeit/");

    expect(html).toContain('aria-label="Tage"');
    expect(html).toContain("data-agenda-rail");
    expect(html).toMatch(
      /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="\/_astro\/[^"]*(?:AgendaDayRail|agenda-day-rail)[^"]*\.js"/i,
    );
    expect(html).not.toMatch(
      /<script\b[^>]*\btype=["']module["'][^>]*>\s*(?:import|const|document)/i,
    );
    expect(html).toContain('aria-label="Dienstag"');
    expect(html).toContain(">DI<");
    expect(html).toMatch(
      /aria-label="Filter"[\s\S]*agenda-stand[\s\S]*data-agenda-rail[\s\S]*id="tag-2026-09-01"/,
    );

    const heute = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(heute.status).toBe(200);
    const heuteHtml = await heute.text();
    expect(heuteHtml).toContain('<time datetime="2026-09-01T08:30:00.000Z"');
    expect(heuteHtml).toMatch(
      /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
    );
    expect(heuteHtml).toContain("Stand: 01.09.2026, 10:30");
  });

  it("redirects zeit facets to the seven-day agenda plus hash", async () => {
    const heute = await fetchSsr(origin, "/de/agenda/zeit/heute/", {
      redirect: "manual",
    });
    expect(heute.status).toBe(302);
    expect(heute.headers.get("location")).toMatch(
      /\/de\/agenda\/#tag-2026-09-01$/,
    );

    const weekend = await fetchSsr(origin, "/de/agenda/zeit/wochenende/", {
      redirect: "manual",
    });
    expect(weekend.status).toBe(302);
    expect(weekend.headers.get("location")).toMatch(
      /\/de\/agenda\/#tag-2026-09-05$/,
    );

    const woche = await fetchSsr(origin, "/de/agenda/zeit/woche/", {
      redirect: "manual",
    });
    expect(woche.status).toBe(302);
    expect(woche.headers.get("location")).toMatch(/\/de\/agenda\/$/);
    expect(woche.headers.get("location")).not.toContain("#");

    const typed = await fetchSsr(origin, "/de/agenda/aktivitaet/zeit/heute/", {
      redirect: "manual",
    });
    expect(typed.status).toBe(302);
    expect(typed.headers.get("location")).toMatch(
      /\/de\/agenda\/aktivitaet\/#tag-2026-09-01$/,
    );
  });

  it("emits empty remaining days instead of a page-level empty paragraph", async () => {
    const response = await fetchSsr(origin, "/de/agenda/");
    expect(response.status).toBe(200);
    const html = await response.text();
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    expect((main.match(/id="tag-2026-09-0[1-7]"/g) ?? []).length).toBe(7);
    expect(main).toContain("Keine Einträge.");
    expect(main).not.toMatch(
      /<p>Keine Einträge\.<\/p>\s*<section class="agenda-day"/,
    );
  });
});

describe("agenda SSR before the first event", {
  timeout: BUILD_TEST_TIMEOUT * 3,
}, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: germanSeriesInstance,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("has no past details before 18:00", async () => {
    for (const pathname of ["/de/agenda/", "/de/agenda/zeit/heute/"]) {
      const response = await fetchSsr(origin, pathname);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).not.toContain('<details class="agenda-past"');
    }
  });
});

describe("agenda SSR after kurs is past", {
  timeout: BUILD_TEST_TIMEOUT * 3,
}, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: germanSeriesInstance,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T19:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("places the day rail after past details on /de/agenda/", async () => {
    const response = await fetchSsr(origin, "/de/agenda/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toMatch(
      /agenda-past[\s\S]*data-agenda-rail[\s\S]*id="tag-2026-09-01"/,
    );
  });

  it("shows past details and empty remaining on heute", async () => {
    const response = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<details class="agenda-past"');
    expect(html).toContain("Vergangene anzeigen (1)");
    expect(html).toContain("Keine Einträge.");
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain('<time datetime="2026-09-01T08:30:00.000Z"');
    expect(html).toContain('class="entry-card__time"');
    expect(html).toMatch(
      /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
    );
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
  });
});

describe("agenda SSR clock on later requests", {
  timeout: BUILD_TEST_TIMEOUT * 3,
}, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: germanSeriesInstance,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("moves a finished kurs into past when CHREISPLUS_NOW advances", async () => {
    const first = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(first.status).toBe(200);
    expect(await first.text()).not.toContain('<details class="agenda-past"');

    process.env.CHREISPLUS_NOW = "2026-09-01T19:00:00+02:00";
    const second = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(second.status).toBe(200);
    const html = await second.text();
    expect(html).toContain('<details class="agenda-past"');
    expect(html).toContain("Keine Einträge.");
  });
});
