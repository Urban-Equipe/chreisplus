import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  assertNoClientJsExceptLocatorKarte,
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mini,
  stripUmamiScripts,
  webRoot,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function headingText(source: string): string[] {
  // why: a <template> is inert (the map's pin card fallback), not page structure.
  const html = source.replace(/<template\b[\s\S]*?<\/template>/g, "");
  return [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((match) =>
    (match[1] ?? "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

let instanceDir = "";

describe("Kreis landing SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    instanceDir = mkdtempSync(join(tmpdir(), "chreisplus-kreis-"));
    cpSync(mini, instanceDir, { recursive: true });
    const geoPath = join(instanceDir, "geo", "quartiere.geojson");
    const geo = JSON.parse(readFileSync(geoPath, "utf8")) as {
      features: unknown[];
    };
    geo.features.push({
      type: "Feature",
      properties: { name: "Leer", kreis: 2 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [8.5, 47.3],
            [8.51, 47.3],
            [8.51, 47.31],
            [8.5, 47.31],
            [8.5, 47.3],
          ],
        ],
      },
    });
    writeFileSync(geoPath, `${JSON.stringify(geo)}\n`);
    build(instanceDir);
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
    if (instanceDir !== "") {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });

  it("renders Kreis 1 with both sections and the Kreis links", async () => {
    const response = await fetchSsr(origin, "/de/kreis/1/");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const html = await response.text();
    expect(html).toContain("<h1>Kreis 1</h1>");
    // why: the Kreis hero keeps the start-hero block and adds kreis-hero for the map.
    expect(html).toContain('class="start-hero kreis-hero"');
    expect(html).toContain('class="start-hero__lead">Testquartier</p>');
    expect(html).toContain("Kreis wechseln");
    expect(html).toContain('<details class="kreis-switch">');
    expect(html).not.toMatch(/<details class="kreis-switch"[^>]*\bopen\b/);
    // why: the Kreis switch offers a way back to the whole city.
    expect(html).toMatch(
      /<option value="alle" data-href="\/de\/"[^>]*>\s*Alle Kreise\s*<\/option>/,
    );
    expect(html).not.toContain("agenda-stand");
    expect(html).not.toContain("Stand:");
    expect(html).toContain("<title>Kreis 1 – Chreis+</title>");
    expect(html).toContain("Was läuft im Kreis 1? Aktuelle Aktivitäten");
    expect(html).not.toContain("Das läuft heute");
    expect(html).toContain("Mittwoch, 02. September 2026");
    expect(html).toContain('class="activity-day__date"');
    const dayCss = readFileSync(
      join(webRoot, "src/styles/kreis-landing.css"),
      "utf8",
    );
    expect(dayCss).toMatch(/\.activity-day__date\s*\{[^}]*position:\s*sticky;/);
    expect(dayCss).toMatch(
      /\.activity-day__date\s*\{[^}]*top:\s*var\(--site-header-offset, 0px\);/,
    );
    expect(dayCss).toMatch(
      /\.activity-day \.entry-card__body :is\(h2, h3, h4\) a\s*\{[^}]*scroll-margin-top:\s*calc\(var\(--site-header-offset, 0px\) \+ 4\.5rem\)/,
    );
    expect(dayCss).toMatch(
      /html:has\(\.karte-wrap--vollbild\) \.activity-day__date\s*\{[^}]*visibility:\s*hidden/,
    );
    expect(dayCss).not.toMatch(/\.activity-day\s*\+\s*\.activity-day/);
    expect(dayCss).toMatch(
      /\.kreis-switch:not\(\[open\]\)\s*>\s*\.start-form\s*\{[^}]*display:\s*none;/,
    );
    // why: the bottom map left. Treffpunkte stay a list link, not another map.
    expect(html).not.toContain("Alles in deinem Quartier");
    expect(html).toContain("Alle Treffpunkte ansehen");
    expect(html).toContain('href="/de/liste/treffpunkt/kreis/1/"');
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/1/"');
    expect(html).not.toContain('href="/de/karte/kreis/1/"');
    expect(html).toContain("data-karte");
    expect(html).toContain('data-karte-layout="hero-kreis"');
    expect(html).toContain("data-karte-vergroessern");
    // why: the sheet sections sit under the Filter title.
    expect(html).toContain("<h3>Was</h3>");
    expect(html).toContain('class="filter-leiste"');
    expect(html).toMatch(
      /value="kreis-1"[^>]*checked|checked[^>]*value="kreis-1"/,
    );
    const quartierEmbed = html.match(/\bdata-quartier="([^"]*)"/);
    expect(quartierEmbed).toBeTruthy();
    const quartierJson = (quartierEmbed?.[1] ?? "")
      .replaceAll("&#34;", '"')
      .replaceAll("&quot;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
    const quartierFeatures = (
      JSON.parse(quartierJson) as {
        features: { properties?: { kreis?: number; name?: string } }[];
      }
    ).features;
    expect(quartierFeatures.length).toBeGreaterThan(0);
    expect(
      quartierFeatures.every((feature) => feature.properties?.kreis === 1),
    ).toBe(true);
    expect(
      quartierFeatures.some((feature) => feature.properties?.name === "Leer"),
    ).toBe(false);
    expect(html).toContain("/de/aktivitaet/woche/");
    expect(html).toContain("Alle Aktivitäten ansehen");
    expect(html).not.toContain("Alle anzeigen");
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain('type="application/ld+json"');
    expect(html).not.toContain('class="filter-bar"');
    expect(html).not.toContain("abo-panel");
    // why: "Alles in deinem Quartier" was the bottom map. The sheet title stays an h2; its sections are h3.
    expect(headingText(html)).toEqual([
      "Empfohlen im Kreis 1",
      "Mittwoch, 02. September 2026",
      "Filter",
      "Entdecken",
      "Daten & Quellen",
      "Projekt",
    ]);
    expect(html).toContain("<h3>Was</h3>");
    expect(html).toContain('aria-label="Hervorhebungen"');
    expect(html).toContain("Zufallstreffer");
    expect(html).toContain('href="/de/aktivitaet/woche/"');
    expect(html).not.toContain('href="/de/treffpunkt/park/"');
    // why: the fullscreen filter sheet brings its client and a JSON meta block onto this page.
    assertNoClientJsExceptLocatorKarte(
      html
        .replace(
          /<script\b[^>]*\bsrc="[^"]*(?:start-kreis|_knr_\.astro_astro_type_script)[^"]*"[^>]*>\s*<\/script>/gi,
          "",
        )
        .replace(
          /<script\b[^>]*\bsrc="[^"]*(?:filter-blatt-client|FilterBlatt)[^"]*"[^>]*>\s*<\/script>/gi,
          "",
        )
        .replace(
          /<script\b[^>]*\bid="filter-blatt-meta"[^>]*>[\s\S]*?<\/script>/gi,
          "",
        ),
    );
    expect(existsSync(join(clientDist, "de/kreis/1/index.html"))).toBe(false);
  });

  it("noindexes a known Kreis with no members and omits JSON-LD", async () => {
    const response = await fetchSsr(origin, "/de/kreis/2/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('class="start-hero__lead">Leer</p>');
    expect(html).toContain("Kreis wechseln");
    expect(html).not.toContain("agenda-stand");
    expect(html).toContain('content="noindex"');
    expect(html).toContain("Keine Einträge.");
    expect(html).not.toContain("Zufallstreffer");
    expect(html).not.toContain("Empfohlen im Kreis 2");
    expect(html).not.toContain('type="application/ld+json"');
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/2/"');
    expect(html).not.toContain('href="/de/karte/kreis/2/"');
    // why: the hero map stays up when the Kreis has no pins; the old bottom map was omitted then.
    expect(html).toContain("data-karte");
    expect(html).toContain('data-karte-layout="hero-kreis"');
  });

  it("404s a leading zero and an unknown number", async () => {
    expect((await fetchSsr(origin, "/de/kreis/04/")).status).toBe(404);
    expect((await fetchSsr(origin, "/de/kreis/99/")).status).toBe(404);
  });

  it("renders the city start page at / and /de/ and keeps Diagnose at /diagnostics/", async () => {
    for (const pathname of ["/", "/de/"]) {
      const response = await fetchSsr(origin, pathname);
      expect(response.status, pathname).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const html = await response.text();
      expect(html.indexOf('class="start-hero"')).toBeLessThan(
        html.indexOf('aria-label="Hervorhebungen"'),
      );
      // why: the start hero is the city map, so the circle collage and the bottom GebietKarte are gone.
      expect(html).not.toContain('class="start-hero__kreise"');
      expect(html).toContain("karte-wrap--hero");
      expect(html).toContain('data-karte-layout="hero-start"');
      expect(html).toContain("Karte vergrössern");
      expect(html).toContain('class="start-legende"');
      expect(html).toContain('<html lang="de-CH">');
      expect(html).toContain(
        '<h1 id="start-was" lang="de-CH" tabindex="-1">Was läuft im</h1>',
      );
      expect(html).not.toContain("start-qmark");
      expect(html).not.toContain("agenda-stand");
      expect(html).toContain(
        '<title lang="de-CH">Startseite – Chreis+</title>',
      );
      expect(html).toContain('<figure class="start-hero__karte">');
      // why: the map is hidden from screen readers and the tab order, so there is nothing to skip.
      expect(html).not.toContain("Karte überspringen");
      expect(html).toContain("<figcaption>");
      expect(html).toContain('class="start-legende__punkt');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain("Aktivitäten und Treffpunkte.");
      expect(html).toContain('<link rel="canonical" href="/de/">');
      expect(html).toContain(">Kreis wählen<");
      expect(html).toMatch(
        /<option value="alle" data-href="\/de\/"[^>]*>\s*Alle Kreise\s*<\/option>/,
      );
      expect(html).toContain('value="1"');
      expect(html).toContain('data-href="/de/kreis/1/"');
      expect(html).toContain(">Kreis 1 | Testquartier<");
      expect(html).toContain('value="2"');
      expect(html).toContain(">Kreis 2 | Leer<");
      expect(html).toContain('data-href="/de/kreis/2/"');
      expect(html).toContain('aria-label="Kreis öffnen"');
      expect(html).toContain('class="site-header__arrow"');
      expect(html).toContain('class="start-select-chevron"');
      expect(html).toContain('<form class="start-form" method="get">');
      expect(html).not.toContain("Die Wahl öffnet den Kreis.");
      expect(html).not.toContain("start-kreis-hint");
      expect(html).toContain('aria-label="Kreis"');
      expect(html).not.toContain('aria-labelledby="start-was"');
      expect(html).toContain('class="start-select-wrap"');
      expect(stripUmamiScripts(html)).toMatch(
        /<script\b[^>]*\bsrc="\/[^"]+"[^>]*>\s*<\/script>/,
      );
      expect(html).not.toContain("Demnächst");
      expect(html).toContain('id="stadt-heute"');
      expect(html).toContain('class="activity-day__date"');
      // why: the sheet title is an h2 and the sections under it are h3.
      expect(headingText(html)).toEqual([
        "Filter",
        "Aktuell am Dienstag, 01. September 2026",
        "Mittwoch, 02. September 2026",
        "Donnerstag, 03. September 2026",
        "Entdecken",
        "Daten & Quellen",
        "Projekt",
      ]);
      expect(html).toContain("<h3>Was</h3>");
      expect(html).toContain('aria-label="Hervorhebungen"');
      expect(html).toContain("Zufallstreffer");
      expect(html).toContain("/de/treffpunkt/park/");
      // A Ressource highlight links to its own website.
      expect(html).toContain("https://example.org/kueche");
      expect(html).toContain("data-karte");
      expect(html).not.toContain('class="karte-legende"');
      expect(html).toContain('href="/de/agenda/aktivitaet/"');
      expect(html).toContain('href="/de/karte/"');
      expect(html).not.toContain("/de/agenda/aktivitaet/kreis/");
      expect(html).not.toContain("/de/karte/treffpunkt/kreis/");
      expect(html).not.toContain('class="filter-bar"');
      expect(html).not.toContain("abo-panel");
      const scripts = [
        ...stripUmamiScripts(html).matchAll(
          /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
        ),
      ];
      for (const match of scripts) {
        const attrs = match[1] ?? "";
        if (/application\/ld\+json/.test(attrs)) {
          continue;
        }
        // why: the fullscreen filter sheet embeds option metadata as JSON, not as executable script.
        if (/type="application\/json"/.test(attrs)) {
          continue;
        }
        expect(attrs, pathname).toMatch(/\bsrc="\/[^"]+"/);
        expect((match[2] ?? "").trim(), pathname).toBe("");
      }
    }

    const known = await fetchSsr(origin, "/?kreis=1", { redirect: "manual" });
    expect(known.status).toBe(302);
    expect(known.headers.get("cache-control")).toBe("private, no-store");
    expect(known.headers.get("location")).toMatch(/\/de\/kreis\/1\/$/);
    const knownDe = await fetchSsr(origin, "/de/?kreis=1", {
      redirect: "manual",
    });
    expect(knownDe.status).toBe(302);
    expect(knownDe.headers.get("location")).toMatch(/\/de\/kreis\/1\/$/);

    // why: "Alle Kreise" leads back to the start page from a Kreis and from the start page.
    for (const path of [
      "/de/kreis/1/?kreis=alle",
      "/de/?kreis=alle",
      "/?kreis=alle",
    ]) {
      const alle = await fetchSsr(origin, path, { redirect: "manual" });
      expect(alle.status, path).toBe(302);
      expect(alle.headers.get("cache-control"), path).toBe("private, no-store");
      expect(
        new URL(alle.headers.get("location") ?? "", origin).pathname,
        path,
      ).toBe("/de/");
    }

    // why: the root forwards for good to /de/, keeping any other query.
    const root = await fetchSsr(origin, "/", { redirect: "manual" });
    expect(root.status).toBe(301);
    expect(new URL(root.headers.get("location") ?? "", origin).pathname).toBe(
      "/de/",
    );
    const bad = await fetchSsr(origin, "/?kreis=04", { redirect: "manual" });
    expect(bad.status).toBe(301);
    expect(bad.headers.get("location")).toMatch(/\/de\/\?kreis=04$/);
    const badDe = await fetchSsr(origin, "/de/?kreis=04", {
      redirect: "manual",
    });
    expect(badDe.status).toBe(200);
    expect(await badDe.text()).toContain("Was läuft im");
    const unknown = await fetchSsr(origin, "/de/?kreis=99", {
      redirect: "manual",
    });
    expect(unknown.status).toBe(200);

    const diagnosis = await fetchSsr(origin, "/diagnostics/");
    expect(diagnosis.status).toBe(200);
    const diagnosisHtml = await diagnosis.text();
    expect(diagnosisHtml).toContain("<h1>Diagnose</h1>");
    expect(diagnosisHtml).toContain("Einträge je Entität");

    expect(existsSync(join(clientDist, "de/index.html"))).toBe(false);
    expect(existsSync(join(clientDist, "index.html"))).toBe(false);
  });
});
