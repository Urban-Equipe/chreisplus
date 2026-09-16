import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mini,
} from "./helpers/build-harness";

describe("public Meldung forms", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("builds correction, source, and result pages with shared chrome", () => {
    build(mini);

    for (const [type, slug, id, title, sourceUrl] of [
      ["treffpunkt", "park", "tp_park", "Park", "https://example.org/park"],
      [
        "aktivitaet",
        "woche",
        "ak_woche",
        "Wöchentlich",
        "https://example.org/woche",
      ],
      [
        "ressource",
        "kueche",
        "rs_kueche",
        "Küche",
        "https://example.org/kueche",
      ],
    ]) {
      const html = readFileSync(
        join(clientDist, "de", type, slug, "index.html"),
        "utf8",
      );
      expect(html).toContain('method="post"');
      expect(html).toContain('action="/de/meldung/senden/"');
      expect(html).toContain('name="typ" value="korrektur"');
      expect(html).toContain(`name="eintrag_id" value="${id}"`);
      expect(html).toContain(`name="eintrag_titel" value="${title}"`);
      expect(html).toContain(sourceUrl);
      expect(html).toContain('name="kategorie"');
      expect(html).toContain('name="firma"');
      expect(html).toContain('<details class="meldung-details">');
      expect(html).not.toMatch(/<details class="meldung-details"[^>]*\sopen/);
      expect(html).toContain("<summary");
      expect(html).not.toContain("Das Formular ist noch nicht verfügbar.");
      expect(html).toContain('href="/de/quelle-melden/"');
      expect(html).toContain('href="/de/rechtliches/"');
      expect(html).toContain('href="/de/open-data/"');
      expect(html).toContain('href="/de/quellen/"');
      expect(html).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
      expect(html).toContain("https://github.com/Urban-Equipe/chreisplus");
      expect(html).toContain('alt="Urban Equipe"');
      expect(html).toContain('alt="Stadt Zürich Sozialdepartement"');
      expect(html).toContain(
        "https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html",
      );
    }

    const quellePath = join(clientDist, "de", "quelle-melden", "index.html");
    expect(existsSync(quellePath)).toBe(true);
    const quelle = readFileSync(quellePath, "utf8");
    expect(quelle).toContain('role="search"');
    expect(quelle).toContain('method="post"');
    expect(quelle).toContain('action="/de/meldung/senden/"');
    expect(quelle).toContain('name="typ" value="quelle"');
    expect(quelle).toContain('name="quelle_url"');
    expect(quelle).toContain('name="firma"');
    expect(quelle).toContain('href="/de/quelle-melden/"');

    const rechtlichesPath = join(clientDist, "de", "rechtliches", "index.html");
    expect(existsSync(rechtlichesPath)).toBe(true);
    const rechtliches = readFileSync(rechtlichesPath, "utf8");
    expect(rechtliches).toContain("<h1>Rechtliches</h1>");
    expect(rechtliches).toContain('class="page-shell page-shell--wide"');
    expect(rechtliches).toContain(
      'class="page-shell page-shell--detail-prose"',
    );
    expect(rechtliches).toContain("https://urban-equipe.ch");
    expect(rechtliches).toContain(
      "https://github.com/Urban-Equipe/chreisplus/blob/main/LICENSE",
    );
    expect(rechtliches).toContain('href="/de/open-data/"');
    expect(rechtliches).not.toContain("Datenschutzerklärung");
    expect(rechtliches).not.toContain("Impressum");

    const openDataPath = join(clientDist, "de", "open-data", "index.html");
    expect(existsSync(openDataPath)).toBe(true);
    const openData = readFileSync(openDataPath, "utf8");
    expect(openData).toContain('class="page-shell page-shell--wide"');
    expect(openData).toContain('class="page-shell page-shell--detail-prose"');
    expect(openData).toContain("<h1>Open Data</h1>");
    expect(openData).toContain("Chreis+");
    expect(openData).toContain(
      "Diese Datei enthält von Chreis+ erhobene und aufbereitete Daten",
    );
    expect(openData).toContain("/export/treffpunkte.geojson");
    expect(openData).toContain("/export/aktivitaeten.ics");
    expect(openData).toContain("/export/lizenz.txt");
    expect(openData).toContain(
      "https://creativecommons.org/licenses/by-sa/4.0/",
    );

    const quellenPath = join(clientDist, "de", "quellen", "index.html");
    expect(existsSync(quellenPath)).toBe(true);
    const quellen = readFileSync(quellenPath, "utf8");
    expect(quellen).toContain("<h1>Quellenverzeichnis</h1>");
    expect(quellen).toContain(
      "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
    );
    expect(quellen).toContain(
      "Zurzeit sind keine aktiven Quellen eingetragen.",
    );
    expect(quellen).not.toContain("<article");
    expect(quellen).not.toContain("Stand unbekannt");
    expect(quellen).toContain('href="/de/quellen/"');
    expect(quellen).toContain('class="page-shell page-shell--wide"');
    expect(quellen).toContain('class="page-shell page-shell--detail-prose"');

    for (const page of ["danke", "fehler"]) {
      expect(
        existsSync(join(clientDist, "de", "meldung", page, "index.html")),
      ).toBe(true);
    }

    const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
    expect(sitemap).toContain("<loc>/de/quelle-melden/</loc>");
    expect(sitemap).toContain("<loc>/de/rechtliches/</loc>");
    expect(sitemap).toContain("<loc>/de/open-data/</loc>");
    expect(sitemap).toContain("<loc>/de/quellen/</loc>");
    // danke/fehler are noindex and must not be listed
    expect(sitemap).not.toContain("<loc>/de/meldung/danke/</loc>");
    expect(sitemap).not.toContain("<loc>/de/meldung/fehler/</loc>");
  });
});
