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

import { zvvFahrplanHref } from "../src/lib/detail/zvv";
import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";

function parseHref(href: string): URL {
  return new URL(href);
}

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("zvvFahrplanHref", () => {
  it("builds the Fahrplan URL from title and pin coordinates", () => {
    const href = zvvFahrplanHref({
      title: "Glaubten-Müseli (Süd)",
      lat: 47.40754,
      lon: 8.512166,
    });
    expect(href).not.toBeNull();
    const url = parseHref(href!);
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("www.zvv.ch");
    expect(url.pathname).toBe("/de/fahrplan-und-informationen/fahrplan.html");
    expect(url.searchParams.get("toname")).toBe("Glaubten-Müseli (Süd)");
    expect(url.searchParams.get("tolat")).toBe("47.40754");
    expect(url.searchParams.get("tolon")).toBe("8.512166");
    expect(url.searchParams.has("fromname")).toBe(false);
  });

  it("encodes special characters so decoded toname round-trips", () => {
    const href = zvvFahrplanHref({
      title: "Park & Café, Zürich",
      lat: 47.38,
      lon: 8.54,
    });
    expect(href).not.toBeNull();
    expect(parseHref(href!).searchParams.get("toname")).toBe(
      "Park & Café, Zürich",
    );
  });

  it("returns null for an empty title", () => {
    expect(zvvFahrplanHref({ title: "   ", lat: 47.38, lon: 8.54 })).toBeNull();
  });

  it("returns null for non-finite coordinates", () => {
    expect(
      zvvFahrplanHref({
        title: "Park",
        lat: Number.NaN,
        lon: 8.54,
      }),
    ).toBeNull();
  });
});

describe("DetailActions source", () => {
  const src = readSrc("components/DetailActions.astro");

  it("is an aside of icon-only Fahrplan links", () => {
    expect(src).toContain('class="detail-actions"');
    expect(src).toContain('class="detail-actions__zvv"');
    expect(src).toContain('aria-label="Fahrplan (ZVV)"');
    expect(src).toContain('title="Fahrplan (ZVV)"');
    expect(src).toContain('viewBox="0 0 24 24"');
    expect(src).toContain("currentColor");
    expect(src).not.toContain("marker-link");
    expect(src).toContain("externalLinkAttrs");
    expect(src).not.toContain("<button");
  });
});

describe("detail action rail CSS", () => {
  const detailCss = readSrc("styles/detail.css");
  const themeCss = readSrc("styles/theme.css");

  it("keeps 48rem prose and places a 2.75rem rail from 54rem up", () => {
    expect(themeCss).toMatch(
      /\.page-shell--detail-prose:has\(\.detail-actions\)\s*\{[^}]*max-inline-size:\s*min\(\s*calc\(\s*var\(--detail-prose-max-inline\)\s*\+\s*1rem\s*\+\s*2\.75rem\s*\)/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero:has\(>\s*\.detail-actions\)\s*\{[^}]*display:\s*grid/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*row/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero:has\(>\s*\.detail-actions\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*var\(--detail-prose-max-inline\)\)\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{\s*\.detail-hero\s*>\s*\.detail-actions\s*\{(?:(?!grid-row-start)[^}])*\}\s*\.detail-hero:has\(>\s*\.detail-hero__bild\)\s*>\s*\.detail-actions\s*\{[^}]*grid-row-start:\s*2/s,
    );
  });

  it("styles the tram control as a 2.75rem ink square", () => {
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border:\s*2px\s+solid\s+var\(--color-ink/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border-radius:\s*0/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:hover\s*\{[^}]*color-mix\(\s*in\s+srgb,\s*var\(--color-ink[^)]*\)\s*10%/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:focus-visible\s*\{[^}]*outline:\s*3px\s+solid\s+var\(--focus-color/s,
    );
  });
});

describe("detail ZVV rail HTML", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("renders Fahrplan on geolocated pages and skips pages without a pin", () => {
    buildWithSanitizedEnv(mini);

    const parkHref = zvvFahrplanHref({
      title: "Park",
      lat: 47.38,
      lon: 8.54,
    });
    const wocheHref = zvvFahrplanHref({
      title: "Wöchentlich",
      lat: 47.38,
      lon: 8.54,
    });
    const kuecheHref = zvvFahrplanHref({
      title: "Küche",
      lat: 47.38,
      lon: 8.54,
    });

    const park = readFileSync(
      join(clientDist, "de/treffpunkt/park/index.html"),
      "utf8",
    );
    const woche = readFileSync(
      join(clientDist, "de/aktivitaet/woche/index.html"),
      "utf8",
    );
    const kueche = readFileSync(
      join(clientDist, "de/ressource/kueche/index.html"),
      "utf8",
    );
    const kurs = readFileSync(
      join(clientDist, "de/aktivitaet/kurs/index.html"),
      "utf8",
    );

    for (const [html, href] of [
      [park, parkHref],
      [kueche, kuecheHref],
    ] as const) {
      expect(href).not.toBeNull();
      expect(html).toContain('class="detail-actions"');
      expect(html).toContain(`href="${href?.replaceAll("&", "&amp;")}"`);
      expect(html).toContain('aria-label="Fahrplan (ZVV)"');
      expect(html).toMatch(
        /class="detail-actions__zvv"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
      );
    }

    expect(wocheHref).not.toBeNull();
    expect(woche).not.toContain("Fahrplan (ZVV)");
    expect(woche).not.toContain('class="detail-actions"');
    expect(woche).toContain("https://www.google.com/maps/dir/?");
    expect(woche).toContain(">Route<");

    const parkH1 = park.indexOf("<h1>Park</h1>");
    const parkActions = park.indexOf('class="detail-actions"');
    const parkBody = park.indexOf('class="detail-prose__beschreibung"');
    expect(parkH1).toBeGreaterThan(-1);
    expect(parkActions).toBeGreaterThan(parkH1);
    expect(parkBody).toBeGreaterThan(parkActions);

    expect(kurs).not.toContain('class="detail-actions"');
    expect(kurs).not.toContain("Fahrplan (ZVV)");
    expect(park).not.toContain("Anreise (ZVV)");
    expect(park).toContain("www.zvv.ch/de/index.html");
  });

  it("omits Anreise (ZVV) from Zusatzangaben HTML", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-zvv-hide-"));
    try {
      cpSync(mini, dir, { recursive: true });
      writeFileSync(
        join(dir, "data", "treffpunkte", "src-a", "tp_anreise.json"),
        `${JSON.stringify(
          {
            adresse: "Hide Street 1",
            ausserhalb_perimeter: false,
            external_id: "src-a:anreise-1",
            first_seen: "2026-08-28T12:00:00+02:00",
            id: "tp_anreise",
            kategorien: ["meet"],
            lat: 47.39,
            lizenz: "cc0",
            lon: 8.55,
            manuell_bearbeitet: false,
            merkmale: [
              {
                bezeichnung: { de: "Anreise (ZVV)" },
                gruppe: "hinweis",
                werte: [
                  "https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?toname=Hidden",
                ],
              },
            ],
            slug: "anreise",
            source: "src-a",
            source_url: "https://example.org/anreise",
            titel: { de: "Anreise Hide" },
          },
          null,
          2,
        )}\n`,
      );
      buildWithSanitizedEnv(dir);
      const html = readFileSync(
        join(clientDist, "de/treffpunkt/anreise/index.html"),
        "utf8",
      );
      expect(html).toContain('aria-label="Fahrplan (ZVV)"');
      expect(html).not.toContain("Anreise (ZVV)");
      expect(html).not.toContain("<h2>Ausstattung und Angebote</h2>");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
