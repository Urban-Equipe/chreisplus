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
    expect(html).not.toContain('<time datetime="2026-09-01T08:30:00.000Z"');
    expect(html).toContain('class="entry-card"');
    expect(html).toContain('class="entry-card__time"');
    expect(html).toMatch(
      /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
    );
    expect(html).toContain('class="eintrags-liste"');
    expect(html).toContain('class="agenda-day"');
    expect(html).not.toContain("agenda-stand");
    expect(html).not.toContain('<time datetime="2026-09-01T13:00:00.000Z"');
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
    expect(html).toContain('id="tag-2026-09-01"');
    expect(html).toContain('id="tag-2026-09-07"');
    expect(
      (html.match(/class="agenda-day"/g) ?? []).length,
    ).toBeGreaterThanOrEqual(7);

    const filter = html.slice(html.indexOf('aria-label="Filter"'));
    expect(filter).not.toContain(">Heute<");
    expect(filter).not.toContain(">Dieses Wochenende<");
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
    expect(html).toContain('aria-label="Dienstag, 1.9."');
    expect(html).toContain(">DI<");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('href="/de/agenda/von/2026-09-08/"');
    expect(html).toContain('type="date"');
    expect(html).toContain('min="2026-09-01"');
    expect(html).toContain('value="2026-09-01"');
    expect(html).toMatch(
      /aria-label="Filter"[\s\S]*data-agenda-rail[\s\S]*id="tag-2026-09-01"/,
    );

    const heute = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(heute.status).toBe(200);
    const heuteHtml = await heute.text();
    expect(heuteHtml).toMatch(
      /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
    );
    expect(heuteHtml).not.toContain("agenda-stand");
  });

  it("loads a future week from von and refuses a past query", async () => {
    const next = await fetchSsr(origin, "/de/agenda/von/2026-09-08/");
    expect(next.status).toBe(200);
    const html = await next.text();
    expect(html).toContain('id="tag-2026-09-08"');
    expect(html).toContain('id="tag-2026-09-14"');
    expect(html).not.toContain('id="tag-2026-09-01"');
    expect(html).toContain('href="/de/agenda/"');
    expect(html).toContain('href="/de/agenda/von/2026-09-15/"');
    expect(html).not.toContain('aria-disabled="true"');

    const query = await fetchSsr(origin, "/de/agenda/?von=2026-09-08", {
      redirect: "manual",
    });
    expect(query.status).toBe(302);
    expect(query.headers.get("location")).toMatch(
      /\/de\/agenda\/von\/2026-09-08\/$/,
    );

    const past = await fetchSsr(origin, "/de/agenda/von/2026-08-20/", {
      redirect: "manual",
    });
    expect(past.status).toBe(302);
    expect(past.headers.get("location")).toMatch(/\/de\/agenda\/$/);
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

  it("uses the filter sentence on the activity agenda and keeps the hub title", async () => {
    const aktiv = await fetchSsr(origin, "/de/agenda/aktivitaet/");
    expect(aktiv.status).toBe(200);
    const html = await aktiv.text();
    expect(html).toContain("ab heute");
    expect(html).toMatch(
      /<h1 class="satz-titel"[^>]*data-mount="agenda"[\s\S]*?data-filter-section="datum"/,
    );
    expect(html).not.toMatch(/class="[^"]*\bfilter-bar\b/);
    expect(html).not.toMatch(/class="[^"]*\bkategorie-leiste\b/);
    expect(html).not.toContain('aria-label="Ansicht"');
    expect(html).toContain('id="filter-blatt"');
    expect(html).toContain('class="filter-leiste"');
    expect(html).not.toContain('class="filter-leiste__zahl"');
    expect(html).toContain("Nach Datum filtern");
    expect(html).toContain("Aktivitäten filtern");
    // why: on phones the Abo opener moves into the header, left of the menu.
    expect(html).toMatch(
      /<header[\s\S]*?class="site-header__abo"[^>]*data-abo-oeffnen[^>]*>\s*<span class="visually-hidden">Diese Auswahl abonnieren<\/span>[\s\S]*?site-menu__toggle[\s\S]*?<\/header>/,
    );

    const morgen = await fetchSsr(
      origin,
      "/de/agenda/aktivitaet/von/2026-09-02/",
    );
    expect(morgen.status).toBe(200);
    expect(await morgen.text()).toContain("ab morgen");

    const samstag = await fetchSsr(
      origin,
      "/de/agenda/aktivitaet/von/2026-09-05/",
    );
    expect(samstag.status).toBe(200);
    expect(await samstag.text()).toContain("ab Samstag, 5.9.");

    const donnerstag = await fetchSsr(
      origin,
      "/de/agenda/aktivitaet/von/2026-09-03/",
    );
    expect(donnerstag.status).toBe(200);
    expect(await donnerstag.text()).toContain("ab Do, 3.9.");

    const hub = await fetchSsr(origin, "/de/agenda/");
    const hubHtml = await hub.text();
    expect(hubHtml).toMatch(/<h1>Agenda<\/h1>/);
    expect(hubHtml).not.toContain("satz-titel");

    const hubVon = await fetchSsr(origin, "/de/agenda/von/2026-09-08/");
    const hubVonHtml = await hubVon.text();
    expect(hubVonHtml).toMatch(/<h1>Agenda<\/h1>/);
    expect(hubVonHtml).not.toContain("satz-titel");
    expect(hubVonHtml).toMatch(/class="[^"]*\bfilter-bar\b/);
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
      expect(html).not.toContain("agenda-past");
      expect(html).not.toContain("Vergangene anzeigen");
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

  it("keeps the day rail and omits finished events on /de/agenda/", async () => {
    const response = await fetchSsr(origin, "/de/agenda/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("agenda-past");
    expect(html).not.toContain("Vergangene anzeigen");
    expect(html).not.toContain('datetime="2026-09-01T16:00:00.000Z"');
    expect(html).toMatch(/data-agenda-rail[\s\S]*id="tag-2026-09-01"/);
  });

  it("omits a finished event and keeps later ones on heute", async () => {
    const response = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("agenda-past");
    expect(html).not.toContain("Vergangene anzeigen");
    expect(html).toContain("Keine Einträge.");
    expect(html).not.toContain('datetime="2026-09-01T16:00:00.000Z"');
    expect(html).toContain("Wöchentlich");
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

  it("drops a finished kurs when CHREISPLUS_NOW advances", async () => {
    const first = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(first.status).toBe(200);
    const firstHtml = await first.text();
    expect(firstHtml).not.toContain("agenda-past");
    expect(firstHtml).toContain('datetime="2026-09-01T16:00:00.000Z"');

    process.env.CHREISPLUS_NOW = "2026-09-01T19:00:00+02:00";
    const second = await fetchSsr(origin, "/de/agenda/zeit/heute/");
    expect(second.status).toBe(200);
    const html = await second.text();
    expect(html).not.toContain("agenda-past");
    expect(html).not.toContain('datetime="2026-09-01T16:00:00.000Z"');
    expect(html).toContain("Keine Einträge.");
  });
});
