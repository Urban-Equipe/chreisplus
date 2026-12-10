import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  HERVORHEBEN_BESTAETIGUNG,
  HERVORHEBEN_FEHLER,
} from "../src/lib/hervorhebung/copy";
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
    ]) {
      const html = readFileSync(
        join(clientDist, "de", type, slug, "index.html"),
        "utf8",
      );
      expect(html).toContain('method="post"');
      expect(html).toContain('action="/de/meldung/senden/"');
      expect(html).toContain('action="/de/hervorheben/senden/"');
      expect(html).toContain(`name="entity_id" value="${id}"`);
      expect(html).toContain(`name="entity_typ" value="${type}"`);
      expect(html).toContain(">Hervorheben<");
      expect(html).not.toContain("anzahl_tipps");
      expect(html).not.toMatch(/altcha/i);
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

    const danke = readFileSync(
      join(clientDist, "de", "hervorheben", "danke", "index.html"),
      "utf8",
    );
    const fehler = readFileSync(
      join(clientDist, "de", "hervorheben", "fehler", "index.html"),
      "utf8",
    );
    expect(danke).toContain(HERVORHEBEN_BESTAETIGUNG);
    expect(danke).toContain('name="robots" content="noindex"');
    expect(fehler).toContain(HERVORHEBEN_FEHLER);
    expect(fehler).toContain('name="robots" content="noindex"');

    const quellePath = join(clientDist, "de", "quelle-melden", "index.html");
    expect(existsSync(quellePath)).toBe(true);
    const quelle = readFileSync(quellePath, "utf8");
    expect(quelle).toContain('role="search"');
    expect(quelle).toContain('method="post"');
    expect(quelle).toContain('action="/de/meldung/senden/"');
    expect(quelle).toContain("<h1>Fehlende Quelle melden</h1>");
    expect(quelle).toContain('name="typ" value="organisation"');
    expect(quelle).not.toContain('name="typ" value="quelle"');
    expect(quelle).toContain('name="organisation_name"');
    expect(quelle).toContain('name="quelle_url"');
    expect(quelle).toMatch(/id="org-url"[^>]*type="text"/);
    expect(quelle).toContain('name="kontakt_name"');
    expect(quelle).toContain('name="kontakt"');
    expect(quelle).toContain('name="freitext"');
    expect(quelle).toContain('name="einwilligung_erfassung"');
    expect(quelle).toContain('name="einwilligung_spielregeln"');
    expect(quelle).toContain('value="true"');
    expect(quelle).toContain('href="/de/rechtliches/#spielregeln"');
    expect(quelle).toContain('name="firma"');
    expect(quelle).toContain(
      "Du sprichst für eine Organisation, die noch fehlt? Wir prüfen die Anfrage. Die Organisation erscheint erst, wenn wir sie aufnehmen.",
    );
    expect(quelle).not.toContain(
      "Kennst du eine öffentliche Website mit Treffpunkten, Aktivitäten oder",
    );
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
    expect(rechtliches).toContain('id="spielregeln"');
    expect(rechtliches).toContain("<h2>Spielregeln</h2>");
    expect(rechtliches).toContain(
      "Chreis+ sammelt öffentlich zugängliche Angaben zu soziokulturellen Treffpunkten, Aktivitäten und Ressourcen in der Stadt Zürich und veröffentlicht diese als Verzeichnis.",
    );
    expect(rechtliches).toContain(
      "erklärt, für sie sprechen zu dürfen, und stimmt zu, dass Chreis+ die angegebene Website abruft und daraus Einträge öffentlich zeigt.",
    );
    expect(rechtliches).toContain(
      "Bilder und die originalen Texte der Quellen stehen nicht unter dieser Lizenz.",
    );
    expect(rechtliches).toContain(
      "Anfragen werden geprüft. Eine Aufnahme ist nicht garantiert.",
    );
    expect(rechtliches).toContain(
      "Die E-Mail-Adresse löschen wir aus der Anfrage, sobald sie erledigt oder abgelehnt ist.",
    );
    expect(rechtliches).toContain("Kein Konto, kein Login.");
    expect(rechtliches).toContain("Besuche zählen wir mit Umami");
    expect(rechtliches).toContain('href="/de/quellen/#organisation-eintragen"');
    expect(rechtliches).toContain("<h2>Impressum</h2>");
    expect(rechtliches).toContain("Verein Urban Equipe");
    expect(rechtliches).toContain("Badenerstrasse 734");
    expect(rechtliches).toContain("8048 Zürich");
    expect(rechtliches).toContain('href="mailto:equipe@urban-equipe.ch"');
    expect(rechtliches).not.toContain("Datenschutzerklärung");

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
    const introAt = quellen.indexOf(
      "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
    );
    const detailsAt = quellen.indexOf('id="organisation-eintragen"');
    const emptyAt = quellen.indexOf(
      "Zurzeit sind keine aktiven Quellen eingetragen.",
    );
    expect(detailsAt).toBeGreaterThan(introAt);
    expect(emptyAt).toBeGreaterThan(detailsAt);
    expect(quellen).toContain("<details");
    expect(quellen).not.toMatch(
      /<details[^>]*id="organisation-eintragen"[^>]*\sopen/,
    );
    expect(quellen).toContain("Organisation eintragen?");
    expect(quellen).toContain(
      "Du sprichst für eine Organisation, die noch fehlt? Wir prüfen die Anfrage. Die Organisation erscheint erst, wenn wir sie aufnehmen.",
    );
    expect(quellen).toContain('name="typ" value="organisation"');
    expect(quellen).toContain('name="organisation_name"');
    expect(quellen).toContain('name="quelle_url"');
    expect(quellen).toMatch(/id="org-url"[^>]*type="text"/);
    expect(quellen).not.toMatch(/id="org-url"[^>]*type="url"/);
    expect(quellen).toContain('name="kontakt_name"');
    expect(quellen).toContain('name="kontakt"');
    expect(quellen).toContain('name="freitext"');
    expect(quellen).toContain('name="einwilligung_erfassung"');
    expect(quellen).toContain('name="einwilligung_spielregeln"');
    expect(quellen).toContain('value="true"');
    expect(quellen).toContain("required");
    expect(quellen).toContain('href="/de/rechtliches/#spielregeln"');
    expect(quellen).toContain('name="firma"');
    expect(quellen).toContain('action="/de/meldung/senden/"');
    expect(quellen).toContain("Nur für Rückfragen zu dieser Anfrage.");
    expect(quellen).toContain(
      "Ich bin einverstanden, dass Chreis+ die angegebene Website erfasst und daraus Einträge veröffentlicht.",
    );
    expect(quellen).toContain("Ich stimme den");
    expect(quellen).toContain("Spielregeln");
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
