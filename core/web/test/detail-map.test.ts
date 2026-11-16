import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mapFeatures,
  mini,
  stripUmamiScripts,
  webRoot,
  writeMapFixture,
} from "./helpers/build-harness";

function sectionAfter(html: string, heading: string): string {
  const headingAt = html.indexOf(`<h2>${heading}</h2>`);
  expect(headingAt, heading).toBeGreaterThan(-1);
  const start = html.lastIndexOf("<section", headingAt);
  expect(start, `${heading} section`).toBeGreaterThan(-1);
  const nextHeading = html.indexOf("<h2>", headingAt + 1);
  return html.slice(start, nextHeading === -1 ? html.length : nextHeading);
}

describe("detail mini-map HTML", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("puts a locator beside the linked Treffpunkt on Aktivität; Ressourcen forward", () => {
    buildWithSanitizedEnv(mini);
    resetThemeCache();
    const theme = loadTheme(mini);

    const woche = readFileSync(
      join(clientDist, "de/aktivitaet/woche/index.html"),
      "utf8",
    );
    const treffAt = woche.indexOf('class="detail-ort-band"');
    expect(treffAt).toBeGreaterThan(-1);
    const treffSection = woche.slice(treffAt);
    expect(treffSection).toContain('href="/de/treffpunkt/park/">Park</a>');
    expect(treffSection).not.toContain('class="entry-card"');
    expect(treffSection).toContain('data-karte-mode="locator"');
    expect(treffSection).toContain("Die Karte benötigt JavaScript.");
    expect(treffSection).not.toContain("Liste darunter");
    expect(mapFeatures(treffSection)).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({
          id: "ak_woche",
          href: "/de/aktivitaet/woche/",
        }),
      }),
    ]);
    expect(treffSection).toContain(`data-pin-color="${theme.primary}"`);
    expect(treffSection).toContain(
      `data-pin-stroke-color="${theme.neutrals.ink}"`,
    );
    expect(woche).toContain('data-style-url="/karte/basemap-style.json"');
    expect(woche).not.toContain("fonts.googleapis.com");
    expect(stripUmamiScripts(woche)).not.toMatch(
      /<script[^>]+src="https?:\/\//,
    );

    // Ressourcen have no detail page: the old URL forwards to the website.
    const kueche = readFileSync(
      join(clientDist, "de/ressource/kueche/index.html"),
      "utf8",
    );
    expect(kueche).not.toContain("data-karte");
    expect(kueche).toContain('<meta name="robots" content="noindex"');
    expect(kueche).toMatch(
      /<meta http-equiv="refresh" content="0; url=https:\/\/example\.org\/kueche"/,
    );
    expect(kueche).toContain(
      '<link rel="canonical" href="https://example.org/kueche"',
    );
    expect(kueche).toContain("Weiter zu example.org");
    // Search still finds the Ressource by its text (Pagefind body).
    const kuecheBody = kueche.slice(kueche.indexOf("data-pagefind-body"));
    expect(kuecheBody).toContain("Gemeinschaftsküche zum Mieten.");

    const park = readFileSync(
      join(clientDist, "de/treffpunkt/park/index.html"),
      "utf8",
    );
    const ortAt = park.indexOf('class="detail-ort-band"');
    const quellenAt = park.indexOf('class="detail-quellen"');
    const aktivitaetenAt = park.indexOf("<h2>Aktivitäten an diesem Ort</h2>");
    expect(aktivitaetenAt).toBeGreaterThan(-1);
    expect(ortAt).toBeGreaterThan(aktivitaetenAt);
    expect(quellenAt).toBeGreaterThan(ortAt);
    const ort = park.slice(ortAt, quellenAt);
    expect(ort).not.toContain("detail-ort--solo");
    expect(ort).toContain('data-karte-mode="locator"');
    expect(ort).not.toContain('class="entry-card"');
    expect(ort).toContain(">Ort &amp; Anreise</h2>");
    expect(ort).toContain('class="detail-ort-band__name">Park</p>');
    expect(mapFeatures(ort)[0]?.properties.href).toBe("/de/treffpunkt/park/");
    expect(park).toContain("aaaaaaaa");

    const kurs = readFileSync(
      join(clientDist, "de/aktivitaet/kurs/index.html"),
      "utf8",
    );
    expect(kurs).not.toContain("data-karte");
    expect(kurs).not.toContain("Ort &amp; Anreise");
    expect(kurs).not.toContain("<h2>Treffpunkt</h2>");

    const browse = readFileSync(
      join(clientDist, "de/karte/treffpunkt/index.html"),
      "utf8",
    );
    expect(browse).toContain("Liste darunter");
    expect(browse).not.toContain('data-karte-mode="locator"');
  });

  it("shows Ort without a place-card when the Aktivität has own coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-detail-own-"));
    try {
      writeMapFixture(dir, "pins");
      buildWithSanitizedEnv(dir);
      const html = readFileSync(
        join(clientDist, "de/aktivitaet/eigen/index.html"),
        "utf8",
      );
      expect(html).toContain(">Ort &amp; Anreise</h2>");
      expect(html).not.toContain("<h2>Treffpunkt</h2>");
      expect(html).toContain('class="detail-ort-band"');
      expect(html).not.toContain("detail-ort--solo");
      expect(mapFeatures(html)[0]?.properties.href).toBe(
        "/de/aktivitaet/eigen/",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the Treffpunkt card and omits the map when nothing has coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-detail-nogeo-"));
    try {
      cpSync(mini, dir, { recursive: true });
      const parkPath = join(dir, "data/treffpunkte/src-a/tp_park.json");
      const park = JSON.parse(readFileSync(parkPath, "utf8")) as {
        lat: number | null;
        lon: number | null;
      } & Record<string, unknown>;
      park.lat = null;
      park.lon = null;
      writeFileSync(parkPath, `${JSON.stringify(park, null, 2)}\n`);
      writeFileSync(
        join(dir, "data/treffpunkte/src-a/tp_name.json"),
        `${JSON.stringify(
          {
            ...park,
            id: "tp_name",
            slug: "nameplatz",
            external_id: "src-a:name-1",
            adresse: "Lindenhof",
            titel: { de: "Nameplatz" },
          },
          null,
          2,
        )}\n`,
      );
      buildWithSanitizedEnv(dir);

      const woche = readFileSync(
        join(clientDist, "de/aktivitaet/woche/index.html"),
        "utf8",
      );
      expect(woche).toContain('href="/de/treffpunkt/park/">Park</a>');
      expect(woche).toContain("Teststrasse 1");
      expect(woche).not.toContain('class="entry-card"');
      expect(woche).not.toContain("data-karte");
      expect(woche).not.toContain("<h2>Treffpunkt</h2>");

      const parkHtml = readFileSync(
        join(clientDist, "de/treffpunkt/park/index.html"),
        "utf8",
      );
      expect(parkHtml).toContain(">Ort &amp; Anreise</h2>");
      expect(parkHtml).toContain("Teststrasse 1");
      expect(parkHtml).not.toContain("data-karte");
      expect(parkHtml).toContain("detail-ort-band--ohne-karte");
      expect(parkHtml).toContain("<h2>Aktivitäten an diesem Ort</h2>");

      const named = readFileSync(
        join(clientDist, "de/treffpunkt/nameplatz/index.html"),
        "utf8",
      );
      expect(named).toContain('class="detail-ort-band__name">Nameplatz</p>');
      expect(named).toContain("<p>Lindenhof</p>");
      expect(named).toContain("detail-ort-band__route");
      expect(named).toContain("destination=Lindenhof");
      expect(named).not.toContain("data-karte");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("shows an organisation pin on Aktivität the same way as on Treffpunkt", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-detail-orgpin-"));
    try {
      cpSync(mini, dir, { recursive: true });
      const orgPath = join(dir, "data/organisationen/src-a.json");
      const org = JSON.parse(readFileSync(orgPath, "utf8")) as Record<
        string,
        unknown
      >;
      org.lat = 47.41;
      org.lon = 8.57;
      writeFileSync(orgPath, `${JSON.stringify(org, null, 2)}\n`);
      const parkPath = join(dir, "data/treffpunkte/src-a/tp_park.json");
      const park = JSON.parse(readFileSync(parkPath, "utf8")) as Record<
        string,
        unknown
      >;
      park.lat = null;
      park.lon = null;
      park.adresse = null;
      writeFileSync(parkPath, `${JSON.stringify(park, null, 2)}\n`);
      buildWithSanitizedEnv(dir);

      const verein = readFileSync(
        join(clientDist, "de/aktivitaet/verein/index.html"),
        "utf8",
      );
      expect(verein).toContain('class="detail-ort-band__name">Quelle A</p>');
      expect(verein).toContain("data-karte");

      const kurs = readFileSync(
        join(clientDist, "de/aktivitaet/kurs/index.html"),
        "utf8",
      );
      expect(kurs).not.toContain("data-karte");

      const parkHtml = readFileSync(
        join(clientDist, "de/treffpunkt/park/index.html"),
        "utf8",
      );
      expect(parkHtml).toContain("data-karte");
      expect(parkHtml).toContain('class="detail-ort-band"');

      const kueche = readFileSync(
        join(clientDist, "de/ressource/kueche/index.html"),
        "utf8",
      );
      expect(kueche).not.toContain("data-karte");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("detail mini-map CSS file", () => {
  it("uses the browse canvas height for the locator", () => {
    const detail = readFileSync(join(webRoot, "src/styles/detail.css"), "utf8");
    const karte = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
    expect(detail).not.toMatch(/aspect-ratio:\s*3\s*\/\s*2/);
    expect(karte).toMatch(/\.karte-canvas\s*\{[^}]*min-height:\s*28rem/s);
    expect(karte).toMatch(
      /@media \(max-width: 40rem\)[\s\S]*\.karte-canvas\s*\{[^}]*min-height:\s*22rem/s,
    );
    expect(karte).not.toMatch(
      /\.karte-wrap--locator \.karte-canvas\s*\{[^}]*min-height:\s*0/s,
    );
  });
});
