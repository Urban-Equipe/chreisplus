import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("detail pages B2 source", () => {
  const aktivitaet = readSrc("pages/de/aktivitaet/[slug].astro");
  const treffpunkt = readSrc("pages/de/treffpunkt/[slug].astro");

  it("shares one skeleton on both pages", () => {
    for (const page of [aktivitaet, treffpunkt]) {
      expect(page).toContain("<DetailBanner");
      expect(page).toContain('class="detail-plate"');
      expect(page).toContain('class="detail-b2__haupt"');
      expect(page).toContain('class="detail-b2__seite"');
      expect(page).toContain("<DetailAktionen");
      expect(page).toContain("<DetailOrtBand");
      expect(page).toContain("<DetailQuellenZeile");
      expect(page).not.toContain("<TypeFallback");
    }
  });

  it("puts the date into the strip and nothing above the title", () => {
    expect(aktivitaet).toContain('aria-label="Datum und Zeit"');
    // The hidden type prefix stays out of the search index and keeps its space.
    expect(aktivitaet).toContain(
      '<span class="visually-hidden" data-pagefind-ignore',
    );
    expect(aktivitaet).toContain('>{"Aktivität: "}</span');
    expect(treffpunkt).toContain('aria-label="Art des Treffpunkts"');
    // The hidden type prefix stays out of the search index and keeps its space.
    expect(treffpunkt).toContain(
      '<span class="visually-hidden" data-pagefind-ignore',
    );
    expect(treffpunkt).toContain('>{"Treffpunkt: "}</span');
    expect(aktivitaet).not.toContain("detail-when");
    // Written recurrence alone still gets the strip.
    expect(aktivitaet).toContain("(when !== null || wiederholung !== null) &&");
  });

  it("puts plate, aside and main content in DOM order", () => {
    for (const page of [aktivitaet, treffpunkt]) {
      const plate = page.indexOf('<header class="detail-plate">');
      const aside = page.indexOf('class="detail-b2__seite"');
      const haupt = page.indexOf('<div class="detail-b2__haupt">');
      expect(plate).toBeGreaterThan(-1);
      expect(plate).toBeLessThan(aside);
      expect(aside).toBeLessThan(haupt);
    }
  });
});

describe("detail pages B2 HTML", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("renders the strip, the boxes and the band", () => {
    buildWithSanitizedEnv(mini);

    const read = (path: string) =>
      readFileSync(join(clientDist, path, "index.html"), "utf8");
    const woche = read("de/aktivitaet/woche");
    const kurs = read("de/aktivitaet/kurs");
    const verein = read("de/aktivitaet/verein");
    const park = read("de/treffpunkt/park");

    // Aktivität: date, divider, time; the RRULE is not printed.
    expect(woche).toMatch(
      /class="detail-strip"[^>]*role="group"[^>]*aria-label="Datum und Zeit"/,
    );
    expect(woche).toMatch(
      /<time datetime="2026-09-02T18:00:00\+02:00">Mi 02\.09\.2026<\/time>/,
    );
    expect(woche).toContain('class="detail-strip__trenner"');
    expect(woche).not.toContain("FREQ=WEEKLY");
    expect(kurs).toMatch(
      /<time datetime="2026-09-01T18:00:00\+02:00">18:00<\/time>–<time datetime="2026-09-01T18:45:00\+02:00">18:45<\/time>/,
    );
    expect(woche).toMatch(
      /<h1[^>]*>\s*<span class="visually-hidden" data-pagefind-ignore>Aktivität: <\/span>Wöchentlich/,
    );

    // Aktionen box with the .ics button, Hervorheben and Teilen.
    expect(woche).toContain(">Merken &amp; teilen</h2>");
    expect(woche).toMatch(
      /download="woche\.ics"[^>]*>[\s\S]*?In Kalender eintragen/,
    );
    expect(woche).toContain("data-copy-url=");
    expect(woche).toContain("hervorheben--compact");
    // Visible feedback for both buttons, and the Hervorheben tooltip.
    expect(woche).toContain('class="detail-aktionen__status"');
    expect(woche).toContain("data-copy-label>Teilen</span>");
    expect(woche).toMatch(
      /aria-describedby="hervorheben-tipp-ak_woche"[\s\S]*?<span class="hervorheben-tipp" id="hervorheben-tipp-ak_woche" role="tooltip">Der Eintrag wird ab morgen für 3 Tage öffentlich auf der Start- und Kreisseite hervorgehoben\./,
    );
    expect(woche).toContain("Weitere Infos auf example.org");

    // Organisation: name and website, no "Alle Aktivitäten des Vereins" (§8.5).
    expect(verein).toContain(">Organisiert von</h2>");
    expect(verein).toContain('class="detail-org__name">Quelle A</p>');
    // Two copies, one per layout, with their own heading ids.
    expect(verein).toContain('id="detail-org-titel-seite"');
    expect(verein).toContain('id="detail-org-titel-haupt"');
    expect(verein).toContain(">Website</dt>");
    expect(verein).not.toContain("Alle Aktivitäten des Vereins");

    // Ort & Anreise with one Route planen button.
    expect(woche).toContain(">Ort &amp; Anreise</h2>");
    expect(woche).toContain("Route planen");
    expect(woche).toContain(", Google Maps, neues Fenster");
    expect(woche).toContain(
      'class="detail-ort-band__quartier-name">Testquartier</span>',
    );
    expect(woche).toContain("Kreis 1");

    // Treffpunkt: type strip, closed collapsibles in order, link row.
    expect(park).toContain('aria-label="Art des Treffpunkts"');
    expect(park).toContain('class="detail-strip__art">Treffpunkt</span>');
    const order = [
      "Beschreibung",
      "Öffnungszeiten",
      "Ausstattung",
      "Zugänglichkeit",
      "Kontakt",
    ].map((titel) =>
      park.indexOf(`<span class="detail-abschnitt__name">${titel}</span>`),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(park).not.toMatch(
      /class="detail-abschnitt__schalter"[^>]*aria-expanded="true"/,
    );
    expect(park).toContain(">Aktivitäten an diesem Ort</h2>");
    expect(park).toContain(">Aktivitäten abonnieren");
    expect(park).not.toContain("Betrieben von");
    // A schedule keeps its own name as heading ("Gebäude", "Schalter").
    expect(park).toContain("<h3>Gebäude</h3>");

    // Banner: no circles, the smiley when there is no photo.
    expect(park).toContain("detail-banner--smiley");
    expect(park).not.toContain("entry-card__circle");
    expect(woche).toContain("detail-banner--foto");
    // The <h1> names the entry; a photo whose alt is just that title stays
    // silent so screen readers do not read the name twice.
    expect(woche).toMatch(
      /<img class="detail-banner__bild"[^>]*\salt(="")?[\s/>]/,
    );
  });
});
