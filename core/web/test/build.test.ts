import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { writePagingFixture } from "./helpers/paging-fixture";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const clientDist = join(webRoot, "dist", "client");
const mini = fileURLToPath(new URL("./fixtures/mini-instance", import.meta.url));
const germanSeries = fileURLToPath(
  new URL("./fixtures/german-series/ak_deutsche_reihe.json", import.meta.url),
);
const invalid = fileURLToPath(new URL("./fixtures/invalid-instance", import.meta.url));
const colliding = fileURLToPath(new URL("./fixtures/colliding-slugs-instance", import.meta.url));

function jsonLd(html: string): Record<string, unknown> {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  expect(match).toBeTruthy();
  return JSON.parse(match![1]) as Record<string, unknown>;
}

function globJson(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const names = readdirSync(dir, { recursive: true, encoding: "utf8" });
  return names
    .map((name) => join(dir, name))
    .filter((path) => path.endsWith(".json") && statSync(path).isFile())
    .sort();
}

function build(instance: string, extraEnv: NodeJS.ProcessEnv = {}) {
  return execFileSync("npm", ["run", "build"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      CHREISPLUS_BUILDING: "1",
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      ...extraEnv,
    },
    encoding: "utf8",
  });
}

function countDetailHtml(distRoot: string): number {
  const types = ["treffpunkt", "aktivitaet", "ressource"] as const;
  let n = 0;
  for (const typ of types) {
    const dir = join(distRoot, "de", typ);
    if (!existsSync(dir)) continue;
    for (const slug of readdirSync(dir)) {
      if (existsSync(join(dir, slug, "index.html"))) n += 1;
    }
  }
  return n;
}

function pagefindBundleText(distRoot: string): string {
  const dir = join(distRoot, "pagefind");
  if (!existsSync(dir)) return "";
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((name) => join(dir, name))
    .filter((p) => statSync(p).isFile())
    .map((p) => readFileSync(p, "utf8"))
    .join("\n");
}

function buildWithGermanSeriesFixture(): void {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-agenda-"));
  try {
    cpSync(mini, dir, { recursive: true });
    cpSync(
      germanSeries,
      join(dir, "data", "aktivitaeten", "src-a", "ak_deutsche_reihe.json"),
    );
    build(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function assertNoClientJs(html: string) {
  expect(html).not.toMatch(/<script[^>]*\ssrc=/i);
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    expect(m[1]).toMatch(/type=["']application\/ld\+json["']/);
  }
}

type MapFeature = {
  properties: {
    id: string;
    href: string;
  };
};

function mapFeatures(html: string): MapFeature[] {
  const match = html.match(/\bdata-features="([^"]*)"/);
  expect(match).toBeTruthy();
  const json = match![1]
    .replaceAll("&#34;", '"')
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  return (JSON.parse(json) as { features: MapFeature[] }).features;
}

function writeJson(path: string, value: Record<string, unknown>): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMapFixture(destDir: string, mode: "pins" | "empty" | "invalid-resource"): void {
  cpSync(join(mini, "kategorien.yml"), join(destDir, "kategorien.yml"));
  cpSync(join(mini, "geo"), join(destDir, "geo"), { recursive: true });
  writeJson(join(destDir, "state", "last_seen.json"), {});

  if (mode !== "invalid-resource") {
    writeJson(join(destDir, "data", "aktivitaeten", "src-a", "ak_eigen.json"), {
      external_id: "src-a:eigen",
      first_seen: "2026-08-28T12:00:00+02:00",
      id: "ak_eigen",
      kategorien: ["meet"],
      lizenz: "cc0",
      manuell_bearbeitet: false,
      slug: "eigen",
      source: "src-a",
      source_url: "https://example.org/eigen",
      start: "2026-09-01T18:00:00+02:00",
      titel: { de: "Eigener Ort" },
      weblokalisierung: "https://example.org/eigen",
      ...(mode === "pins" ? { lat: 47.39, lon: 8.55, treffpunkt_id: null } : {}),
    });
  }

  if (mode !== "empty") {
    writeJson(join(destDir, "data", "ressourcen", "src-a", "rs_eigen.json"), {
      external_id: "src-a:ressource-eigen",
      first_seen: "2026-08-28T12:00:00+02:00",
      id: "rs_eigen",
      kategorien: ["meet"],
      lizenz: "cc0",
      manuell_bearbeitet: false,
      ressourcenart: "raeume",
      slug: "ressource-eigen",
      source: "src-a",
      source_url: "https://example.org/ressource-eigen",
      titel: { de: "Ressource mit eigenem Ort" },
      treffpunkt_id: null,
      zugang: "mietbar",
      ...(mode === "pins" ? { lat: 47.4, lon: 8.56 } : {}),
    });
  }
}

describe("astro build", { timeout: 60_000 }, () => {
  // Each case runs a full Astro build; allow headroom on slower CI runners.
  it("writes /de/ diagnosis HTML for the mini-instance", () => {
    buildWithGermanSeriesFixture();
    const html = readFileSync(join(clientDist, "de", "index.html"), "utf8");
    expect(html).toContain('lang="de"');
    expect(html).toContain("Einträge je Entität");
    expect(html).toMatch(/Treffpunkt[\s\S]*?>1</);
    expect(html).toMatch(/new[\s\S]*?>3</);
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toMatch(/<script[^>]+src="https:\/\//);

    expect(html).toContain(">Exporte<");
    expect(html).toContain('href="/export/treffpunkte.geojson"');
    expect(html).toContain('href="/export/aktivitaeten.ics"');
    expect(html).toContain('href="/export/quartier/testquartier.ics"');
    expect(html).toContain('href="/export/kategorie/food.ics"');
    expect(html).toContain('href="/export/lizenz.txt"');
    expect(html).not.toContain('href="/export/aktivitaeten.ics/"');

    const exportDir = join(clientDist, "export");
    expect(existsSync(join(exportDir, "treffpunkte.geojson"))).toBe(true);
    expect(existsSync(join(exportDir, "aktivitaeten.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "lizenz.txt"))).toBe(true);
    expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(true);
    expect(statSync(join(exportDir, "aktivitaeten.ics")).isFile()).toBe(true);

    const ics = readFileSync(join(exportDir, "aktivitaeten.ics"), "utf8");
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("Europe/Zurich");

    const names = readdirSync(exportDir, { recursive: true, encoding: "utf8" });
    expect(names.some((n) => /\.(png|jpe?g|webp|gif)$/i.test(n))).toBe(false);
    for (const name of names) {
      const path = join(exportDir, name);
      if (statSync(path).isFile()) {
        expect(readFileSync(path, "utf8")).not.toContain("data:image");
      }
    }

    expect(existsSync(join(clientDist, "de/liste/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/liste/treffpunkt/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/liste/aktivitaet/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/liste/ressource/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/liste/treffpunkt/2"))).toBe(false);
    expect(existsSync(join(clientDist, "de/liste/treffpunkt/1"))).toBe(false);

    const hub = readFileSync(join(clientDist, "de/liste/index.html"), "utf8");
    expect(hub).toContain("<h1>Liste</h1>");
    expect(hub).toContain('href="/de/karte/"');
    expect(hub).toContain('href="/de/liste/treffpunkt/"');
    expect(hub).toContain('href="/de/liste/aktivitaet/"');
    expect(hub).toContain('href="/de/liste/ressource/"');
    expect(jsonLd(hub)["@type"]).toBe("CollectionPage");
    expect(jsonLd(hub)).not.toHaveProperty("mainEntity");
    assertNoClientJs(hub);

    expect(existsSync(join(clientDist, "de/karte/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/karte/treffpunkt/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "karte/basemap.fixture.pmtiles"))).toBe(true);
    expect(existsSync(join(clientDist, "karte/basemap-style.json"))).toBe(true);

    const karteHub = readFileSync(join(clientDist, "de/karte/index.html"), "utf8");
    expect(karteHub).toContain("<h1>Karte</h1>");
    expect(karteHub).toContain('href="/de/karte/treffpunkt/"');
    expect(karteHub).toContain('href="/de/karte/aktivitaet/"');
    expect(karteHub).toContain('href="/de/karte/ressource/"');
    expect(karteHub).toContain('href="/de/liste/"');
    expect(jsonLd(karteHub)["@type"]).toBe("CollectionPage");
    expect(jsonLd(karteHub)).not.toHaveProperty("mainEntity");

    const treffKarte = readFileSync(join(clientDist, "de/karte/treffpunkt/index.html"), "utf8");
    expect(treffKarte).toContain("<h1>Treffpunkte</h1>");
    expect(treffKarte).toContain('href="/de/liste/treffpunkt/"');
    expect(treffKarte).toContain('data-style-url="/karte/basemap-style.json"');
    expect(treffKarte).toContain("data-initial-bounds=");
    expect(treffKarte).toContain("Kartenhintergrund: Platzhalter-Testdaten (ersetzen)");
    expect(treffKarte).toContain('href="/de/treffpunkt/park/"');
    expect(treffKarte).not.toContain('aria-label="Blättern"');
    expect(treffKarte).not.toContain("https://unpkg.com");
    expect(treffKarte).not.toContain("fonts.googleapis.com");
    expect(treffKarte).not.toContain("maptiler");
    expect(treffKarte).not.toContain("client:");
    expect(treffKarte).toMatch(/<script[^>]+src="\/_astro\/[^"]+\.js"/);
    expect(treffKarte).not.toMatch(/<script[^>]+src="https?:\/\//);
    const treffFeatures = mapFeatures(treffKarte);
    expect(treffFeatures.map((feature) => feature.properties.id)).toContain("tp_park");
    expect(treffFeatures.map((feature) => feature.properties.id)).not.toContain("ak_kurs");
    const treffKarteLd = jsonLd(treffKarte);
    expect(treffKarteLd["@id"]).toBe("/de/karte/treffpunkt/");
    expect((treffKarteLd.mainEntity as { numberOfItems: number }).numberOfItems).toBe(1);

    const treffListe = readFileSync(join(clientDist, "de/liste/treffpunkt/index.html"), "utf8");
    expect(treffListe).toContain("<h1>Treffpunkte</h1>");
    expect(treffListe).toContain('href="/de/karte/treffpunkt/"');
    expect(treffListe).toContain('href="/de/treffpunkt/park/"');
    expect(treffListe).toContain("Treffpunkt");
    expect(treffListe).toContain("Treffen");
    expect(treffListe).toContain("Teststrasse 1");
    expect(treffListe).toContain("a".repeat(160));
    expect(treffListe).not.toContain("XYZPARK");
    expect(treffListe).toContain(">example.org</a>");
    expect(treffListe).not.toContain("fonts.googleapis.com");
    assertNoClientJs(treffListe);

    const akListe = readFileSync(join(clientDist, "de/liste/aktivitaet/index.html"), "utf8");
    expect(akListe).toContain("02.09.2026 18:00");
    expect(akListe).toContain("FREQ=WEEKLY;BYDAY=WE");
    expect(akListe).toContain("Deutsche Reihe ohne Start");
    expect(akListe).toContain('href="/de/aktivitaet/woche/"');
    expect(akListe).toContain(">Vereinsanlass</a>");
    expect(akListe).toContain("Quelle A");
    expect(akListe).toContain('href="/de/aktivitaet/verein/"');
    assertNoClientJs(akListe);

    const resListe = readFileSync(join(clientDist, "de/liste/ressource/index.html"), "utf8");
    assertNoClientJs(resListe);

    const agendaPath = join(clientDist, "de/agenda/index.html");
    expect(existsSync(agendaPath)).toBe(true);
    const agenda = readFileSync(agendaPath, "utf8");
    expect(agenda).toContain("Stand: 01.09.2026, 10:30");
    expect(agenda).toMatch(/<time datetime="2026-09-01T08:30:00\.000Z"/);
    expect(agenda).toContain(">Wöchentlich</a>");
    expect(agenda).not.toContain("Deutsche Reihe ohne Start");
    expect(agenda).not.toContain("fonts.googleapis.com");
    expect(agenda).not.toMatch(/<script[^>]+\ssrc=["']https?:\/\//i);
    assertNoClientJs(agenda);

    const heuteAgendaPath = join(clientDist, "de/agenda/aktivitaet/zeit/heute/index.html");
    expect(existsSync(heuteAgendaPath)).toBe(true);
    const heuteAgenda = readFileSync(heuteAgendaPath, "utf8");
    expect(heuteAgenda).toContain(">Kurs</a>");
    expect(heuteAgenda).not.toContain("Deutsche Reihe ohne Start");
    expect(heuteAgenda).toContain('href="/de/liste/aktivitaet/zeit/heute/"');
    expect(heuteAgenda).toContain('href="/de/karte/aktivitaet/zeit/heute/"');

    const heuteListe = readFileSync(
      join(clientDist, "de/liste/aktivitaet/zeit/heute/index.html"),
      "utf8",
    );
    expect(heuteListe).not.toContain("Deutsche Reihe ohne Start");
    expect(heuteListe).toContain('href="/de/karte/aktivitaet/zeit/heute/"');
    expect(heuteListe).toContain('href="/de/agenda/aktivitaet/zeit/heute/"');

    const heuteKarte = readFileSync(
      join(clientDist, "de/karte/aktivitaet/zeit/heute/index.html"),
      "utf8",
    );
    expect(heuteKarte).toContain('href="/de/liste/aktivitaet/zeit/heute/"');
    expect(heuteKarte).toContain('href="/de/agenda/aktivitaet/zeit/heute/"');

    for (const rel of [
      "src/components/EintragsKarte.astro",
      "src/components/ListeSeite.astro",
      "src/components/AgendaSeite.astro",
      "src/pages/de/liste/index.astro",
    ]) {
      expect(readFileSync(join(webRoot, rel), "utf8")).not.toContain("client:");
    }

    expect(existsSync(join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"))).toBe(true);
    const meetListe = readFileSync(
      join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
      "utf8",
    );
    expect(meetListe).toContain('href="/de/treffpunkt/park/"');
    expect(meetListe).toContain('aria-label="Filter"');
    expect(meetListe).toContain("<h1>Treffpunkte – Treffen</h1>");

    expect(
      existsSync(join(clientDist, "de/liste/treffpunkt/kategorie/food/index.html")),
    ).toBe(false);
    expect(
      existsSync(join(clientDist, "de/liste/treffpunkt/quartier/testquartier/index.html")),
    ).toBe(false);
    expect(
      existsSync(join(clientDist, "de/karte/treffpunkt/kategorie/food/index.html")),
    ).toBe(false);
    expect(
      existsSync(join(clientDist, "de/karte/treffpunkt/quartier/testquartier/index.html")),
    ).toBe(false);

    const mixedQ = readFileSync(
      join(clientDist, "de/liste/quartier/testquartier/index.html"),
      "utf8",
    );
    expect(mixedQ).toContain("<h1>In Testquartier</h1>");
    expect(mixedQ).toContain("Wöchentlich");
    expect(mixedQ).not.toContain("<p>Treffpunkt</p>");
    expect(mixedQ).not.toContain("Vereinsanlass");

    expect(hub).not.toContain('aria-label="Filter"');

    expect(readFileSync(join(webRoot, "src/pages/de/liste/[...pfad].astro"), "utf8")).not.toContain(
      "client:",
    );

    expect(existsSync(join(clientDist, "de/treffpunkt/park/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/aktivitaet/kurs/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/aktivitaet/woche/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/aktivitaet/verein/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/ressource/kueche/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "de/organisation/src-a/index.html"))).toBe(false);

    const parkHtml = readFileSync(join(clientDist, "de/treffpunkt/park/index.html"), "utf8");
    expect(parkHtml).toContain('lang="de"');
    expect(parkHtml).toContain("<h1>Park</h1>");
    expect(parkHtml).toContain("https://example.org/park");
    expect(parkHtml).toContain(">example.org</a>");
    expect(parkHtml).not.toContain(">https://example.org/park</a>");
    expect(parkHtml).toContain("28.08.2026");
    expect(parkHtml).toContain("Stimmt etwas nicht?");
    expect(parkHtml).toContain('href="#"');
    expect(parkHtml).toContain("Das Formular ist noch nicht verfügbar.");
    expect(parkHtml).toContain('role="search"');
    expect((parkHtml.match(/<form/g) ?? []).length).toBe(1);
    expect(parkHtml).toContain("a".repeat(160));
    expect(parkHtml).not.toContain("XYZPARK");
    expect(parkHtml).toContain('href="/de/aktivitaet/woche/"');
    expect(parkHtml).toContain('href="/de/ressource/kueche/"');
    expect(parkHtml).toContain("<p>Aktivität</p>");
    expect(parkHtml).toContain("<p>Ressource</p>");
    expect(parkHtml).toContain('href="/de/liste/aktivitaet/kategorie/food/"');
    expect(parkHtml).toContain('href="/de/liste/aktivitaet/kategorie/meet/"');
    const ressourcenBlock = parkHtml.slice(parkHtml.indexOf("<h2>Ressourcen</h2>"));
    expect(ressourcenBlock).not.toMatch(/<a [^>]*href="[^"]*kategorie[^"]*"/);
    expect(parkHtml).not.toContain("fonts.googleapis.com");
    expect(parkHtml).not.toMatch(/<script[^>]+src="https:\/\//);
    expect(parkHtml).toContain("data-pagefind-body");
    expect(parkHtml).toContain('data-pagefind-meta="entitaet[content]"');
    expect(parkHtml).toContain('content="treffpunkt"');
    expect(parkHtml).toContain('action="/de/suche/"');
    assertNoClientJs(parkHtml);

    const parkLd = jsonLd(parkHtml);
    expect(parkLd["@type"]).toBe("Place");
    expect(parkLd.name).toBe("Park");
    expect(parkLd).not.toHaveProperty("description");
    expect(parkLd["@id"]).toBe("/de/treffpunkt/park/");

    const wocheHtml = readFileSync(join(clientDist, "de/aktivitaet/woche/index.html"), "utf8");
    expect(wocheHtml).toContain("02.09.2026 18:00");
    expect(wocheHtml).toContain("FREQ=WEEKLY;BYDAY=WE");
    expect(wocheHtml).toContain('href="/de/treffpunkt/park/"');

    const kursHtml = readFileSync(join(clientDist, "de/aktivitaet/kurs/index.html"), "utf8");
    expect(kursHtml).toContain("https://example.org/kurs");

    const vereinHtml = readFileSync(join(clientDist, "de/aktivitaet/verein/index.html"), "utf8");
    expect(vereinHtml).toContain("Quelle A");
    expect(vereinHtml).toContain("https://example.org");
    expect(vereinHtml).not.toContain("/de/organisation/");
    const vereinLd = jsonLd(vereinHtml);
    const vereinLocation = vereinLd.location as Record<string, unknown>;
    expect(vereinLocation["@type"]).toBe("Place");
    expect(vereinLocation.name).toBe("Quelle A");

    expect(html).toContain("Seiten");
    expect(html).toContain('href="/de/liste/"');
    expect(html).toContain(">Liste<");
    expect(html).toContain('href="/de/karte/"');
    expect(html).toContain(">Karte<");
    expect(html).not.toContain('href="/de/treffpunkt/park/"');

    const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
    expect(sitemap).toContain("/de/</loc>");
    expect(sitemap).toContain("/de/liste/</loc>");
    expect(sitemap).toContain("/de/liste/treffpunkt/</loc>");
    expect(sitemap).not.toContain("/de/liste/treffpunkt/1/");
    expect(sitemap).toContain("/de/treffpunkt/park/</loc>");
    expect(sitemap).toContain("/de/aktivitaet/kurs/</loc>");
    expect(sitemap).toContain("/de/aktivitaet/woche/</loc>");
    expect(sitemap).toContain("/de/aktivitaet/verein/</loc>");
    expect(sitemap).toContain("/de/ressource/kueche/</loc>");
    expect(sitemap).toContain("/export/treffpunkte.geojson</loc>");
    expect(sitemap).toContain("/de/liste/quartier/testquartier/</loc>");
    expect(sitemap).toContain("/de/liste/aktivitaet/quartier/testquartier/</loc>");
    expect(sitemap).toContain("/de/liste/kategorie/meet/");
    expect(sitemap).not.toContain("/de/liste/treffpunkt/quartier/testquartier/");
    expect(sitemap).not.toContain("/de/liste/kategorie/food+meet/");
    expect(sitemap).not.toContain("/de/liste/kategorie/food/quartier/");
    expect(sitemap).toContain("/de/karte/</loc>");
    expect(sitemap).toContain("/de/karte/treffpunkt/</loc>");
    expect(sitemap).toContain("/de/karte/treffpunkt/kategorie/meet/</loc>");
    expect(sitemap).not.toContain("/de/liste/treffpunkt/kategorie/food/");
    expect(sitemap).not.toContain("/de/karte/treffpunkt/kategorie/food/");
    expect(sitemap).not.toContain("/de/karte/treffpunkt/quartier/testquartier/");
    expect(sitemap).not.toContain("/de/karte/treffpunkt/2/");
    expect(sitemap).toContain("<loc>/de/agenda/zeit/heute/</loc>");
    expect(sitemap).toContain("/de/suche/</loc>");
    expect(sitemap).not.toContain("?q=");
    expect(existsSync(join(clientDist, "de/suche/index.html"))).toBe(true);
    expect(existsSync(join(clientDist, "pagefind/pagefind.js"))).toBe(true);

    const sucheHtml = readFileSync(join(clientDist, "de/suche/index.html"), "utf8");
    expect(sucheHtml).toContain("JavaScript");
    expect(sucheHtml).toContain('method="get"');
    expect(sucheHtml).toContain('action="/de/suche/"');
    expect(sucheHtml).toContain('name="q"');

    const listHtml = readFileSync(join(clientDist, "de/liste/treffpunkt/index.html"), "utf8");
    expect(listHtml).toContain('action="/de/suche/"');
    expect(listHtml).not.toContain("suche-client");
    assertNoClientJs(listHtml);

    const detailCount = countDetailHtml(clientDist);
    expect(detailCount).toBe(6);

    const bundle = pagefindBundleText(clientDist);
    expect(bundle).not.toContain("/de/liste/");
    expect(bundle).not.toContain("/de/karte/");
    expect(bundle).not.toContain("/de/agenda/");
    expect(statSync(join(clientDist, "sitemap.xml")).isFile()).toBe(true);
    expect(statSync(join(clientDist, "karte/basemap.fixture.pmtiles")).isFile()).toBe(true);
    expect(statSync(join(clientDist, "karte/basemap-style.json")).isFile()).toBe(true);

    const robots = readFileSync(join(clientDist, "robots.txt"), "utf8");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap:");
    expect(statSync(join(clientDist, "robots.txt")).isFile()).toBe(true);

    const notFound = readFileSync(join(clientDist, "404.html"), "utf8");
    expect(notFound).toContain('lang="de"');
    expect(notFound).toContain('href="/de/"');
  });

  it("writes build-meta.json to the instance state dir", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-build-meta-"));
    try {
      cpSync(mini, dir, { recursive: true });
      build(dir);
      const metaPath = join(dir, "state", "build-meta.json");
      expect(existsSync(metaPath)).toBe(true);
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { buildInstant: string };
      expect(meta.buildInstant).toBe("2026-09-01T08:30:00.000Z");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not reuse stale build-meta.json when CHREISPLUS_BUILD_TIME is unset", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-stale-meta-"));
    try {
      cpSync(mini, dir, { recursive: true });
      mkdirSync(join(dir, "state"), { recursive: true });
      writeFileSync(
        join(dir, "state", "build-meta.json"),
        `${JSON.stringify({ buildInstant: "2020-01-01T00:00:00.000Z" })}\n`,
      );
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: "1",
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_BUILDING: "1",
      };
      delete env.CHREISPLUS_BUILD_TIME;
      execFileSync("npx", ["astro", "build"], { cwd: webRoot, env, encoding: "utf8" });
      const meta = JSON.parse(readFileSync(join(dir, "state", "build-meta.json"), "utf8")) as {
        buildInstant: string;
      };
      expect(meta.buildInstant).not.toBe("2020-01-01T00:00:00.000Z");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ships JSON schemas into dist/schemas during build", () => {
    build(mini);
    expect(existsSync(join(webRoot, "dist", "schemas", "treffpunkt.json"))).toBe(true);
  });

  it("pages treffpunkte at 20 and stays usable without JS", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-list-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const page1 = readFileSync(join(clientDist, "de/liste/treffpunkt/index.html"), "utf8");
      expect(page1).toContain("Seite 1 von 2");
      expect(page1).toContain('rel="next"');
      expect(page1).toContain('href="/de/liste/treffpunkt/2/"');
      expect(page1).not.toContain('href="/de/liste/treffpunkt/" aria-current');
      expect((page1.match(/<article/g) ?? []).length).toBe(20);
      assertNoClientJs(page1);

      const page2 = readFileSync(join(clientDist, "de/liste/treffpunkt/2/index.html"), "utf8");
      expect(page2).toContain("Park 21");
      expect(page2).toContain("Seite 2 von 2");
      expect(page2).toContain('rel="prev"');
      expect(page2).toContain('href="/de/liste/treffpunkt/"');
      expect(page2).not.toContain('rel="next"');
      expect((page2.match(/<article/g) ?? []).length).toBe(1);
      const ld = jsonLd(page2);
      const main = ld.mainEntity as {
        numberOfItems: number;
        itemListElement: { position: number }[];
      };
      expect(main.numberOfItems).toBe(21);
      expect(main.itemListElement[0].position).toBe(21);

      expect(existsSync(join(clientDist, "de/liste/treffpunkt/1"))).toBe(false);
      expect(existsSync(join(clientDist, "de/liste/treffpunkt/3"))).toBe(false);

      const aktivitaetListe = readFileSync(
        join(clientDist, "de/liste/aktivitaet/index.html"),
        "utf8",
      );
      const ressourceListe = readFileSync(
        join(clientDist, "de/liste/ressource/index.html"),
        "utf8",
      );
      expect(aktivitaetListe).toContain("Keine Einträge.");
      expect(aktivitaetListe).toContain('content="noindex"');
      expect(ressourceListe).toContain("Keine Einträge.");
      expect(ressourceListe).toContain('content="noindex"');
      assertNoClientJs(readFileSync(join(clientDist, "de/liste/index.html"), "utf8"));

      const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
      expect(sitemap).toContain("/de/liste/treffpunkt/2/</loc>");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/1/");

      expect(existsSync(join(clientDist, "de/liste/treffpunkt/kategorie/meet/2/index.html"))).toBe(true);
      const meet2 = readFileSync(
        join(clientDist, "de/liste/treffpunkt/kategorie/meet/2/index.html"),
        "utf8",
      );
      expect((meet2.match(/<article/g) ?? []).length).toBe(1);
      expect(meet2).toContain("kategorie/meet");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/kategorie/meet/2/");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/quartier/testquartier/</loc>");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("pins Aktivität and Ressource with their own coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-pins-"));
    try {
      writeMapFixture(dir, "pins");
      build(dir);
      const aktivitaet = readFileSync(
        join(clientDist, "de/karte/aktivitaet/index.html"),
        "utf8",
      );
      const ressource = readFileSync(
        join(clientDist, "de/karte/ressource/index.html"),
        "utf8",
      );
      expect(mapFeatures(aktivitaet).map((feature) => feature.properties.id)).toContain("ak_eigen");
      expect(mapFeatures(ressource).map((feature) => feature.properties.id)).toContain("rs_eigen");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("explains when matching entries have no map location", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-empty-"));
    try {
      writeMapFixture(dir, "empty");
      build(dir);
      const html = readFileSync(join(clientDist, "de/karte/aktivitaet/index.html"), "utf8");
      expect(html).toContain("Keine Einträge mit Ort.");
      expect(mapFeatures(html)).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when a Ressource has neither Treffpunkt nor own coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-invalid-resource-"));
    try {
      writeMapFixture(dir, "invalid-resource");
      expect(() => build(dir)).toThrow(/Schema ressource violated/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails on colliding same-type slugs", () => {
    expect(() => build(colliding)).toThrow();
  });

  it("fails on invalid-instance", () => {
    expect(() => build(invalid)).toThrow();
  });

  it("fails when CHREISPLUS_INSTANCE is unset", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" };
    delete env.CHREISPLUS_INSTANCE;
    expect(() =>
      execFileSync("npx", ["astro", "build"], {
        cwd: webRoot,
        env,
        encoding: "utf8",
      }),
    ).toThrow();
  });
});

const beispiel = process.env.CHREISPLUS_BEISPIEL_BUILD;

describe.skipIf(!beispiel)("beispiel-stadt diagnosis", { timeout: 120_000 }, () => {
  it("matches glob inventory and the last run-report", () => {
    build(beispiel as string);
    const html = readFileSync(join(clientDist, "de", "index.html"), "utf8");
    const dataDir = join(beispiel as string, "data");
    const files = globJson(dataDir);
    expect(files.length).toBeGreaterThan(0);
    const byFolder: Record<string, number> = {
      treffpunkte: 0,
      aktivitaeten: 0,
      ressourcen: 0,
      organisationen: 0,
    };
    const bySource: Record<string, number> = {};
    for (const path of files) {
      const folder = path.slice(dataDir.length + 1).split("/")[0];
      byFolder[folder] = (byFolder[folder] ?? 0) + 1;
      const doc = JSON.parse(readFileSync(path, "utf8")) as { source: string };
      bySource[doc.source] = (bySource[doc.source] ?? 0) + 1;
    }
    expect(html).toMatch(new RegExp(`Treffpunkt[\\s\\S]*?>${byFolder.treffpunkte}<`));
    expect(html).toMatch(new RegExp(`Aktivität[\\s\\S]*?>${byFolder.aktivitaeten}<`));
    expect(html).toMatch(new RegExp(`Ressource[\\s\\S]*?>${byFolder.ressourcen}<`));
    expect(html).toMatch(new RegExp(`Organisation[\\s\\S]*?>${byFolder.organisationen}<`));
    const sourceId = Object.keys(bySource).sort()[0];
    expect(sourceId).toBeTruthy();
    expect(html).toContain(sourceId);
    expect(html).toMatch(new RegExp(`${sourceId}[\\s\\S]*?>${bySource[sourceId]}<`));
    const report = JSON.parse(
      readFileSync(join(beispiel as string, "state", "run-report.json"), "utf8"),
    ) as { new: number; changed: number; removed: number };
    expect(html).toContain(`>${report.new}<`);
    expect(html).toContain(`>${report.changed}<`);
    expect(html).toContain(`>${report.removed}<`);

    const exportDir = join(clientDist, "export");
    expect(existsSync(join(exportDir, "treffpunkte.geojson"))).toBe(true);
    expect(existsSync(join(exportDir, "aktivitaeten.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "lizenz.txt"))).toBe(true);
    expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "food.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "make.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "meet.ics"))).toBe(true);
    const geo = JSON.parse(readFileSync(join(exportDir, "treffpunkte.geojson"), "utf8")) as {
      features: { geometry: { coordinates: number[] } }[];
    };
    const treffpunktFiles = globJson(join(beispiel as string, "data", "treffpunkte"));
    let withCoords = 0;
    for (const path of treffpunktFiles) {
      const doc = JSON.parse(readFileSync(path, "utf8")) as { lat?: unknown; lon?: unknown };
      if (typeof doc.lat === "number" && typeof doc.lon === "number") {
        withCoords += 1;
      }
    }
    expect(geo.features.length).toBe(withCoords);
    expect(html).toContain('href="/export/aktivitaeten.ics"');

    const folderToType: Record<string, string> = {
      treffpunkte: "treffpunkt",
      aktivitaeten: "aktivitaet",
      ressourcen: "ressource",
    };
    let detailCount = 0;
    for (const [folder, type] of Object.entries(folderToType)) {
      for (const path of globJson(join(dataDir, folder))) {
        const doc = JSON.parse(readFileSync(path, "utf8")) as { slug: string };
        expect(
          existsSync(join(clientDist, "de", type, doc.slug, "index.html")),
        ).toBe(true);
        detailCount += 1;
      }
    }
    const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
    const detailLocs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].filter((m) =>
      /\/de\/(treffpunkt|aktivitaet|ressource)\//.test(m[1]),
    );
    expect(detailLocs.length).toBe(detailCount);

    expect(existsSync(join(clientDist, "de/liste/index.html"))).toBe(true);
    for (const type of ["treffpunkt", "aktivitaet", "ressource"]) {
      const listHtml = readFileSync(join(clientDist, "de/liste", type, "index.html"), "utf8");
      expect(listHtml.length).toBeGreaterThan(0);
      for (const m of listHtml.matchAll(
        /href="(\/de\/(?:treffpunkt|aktivitaet|ressource)\/[^"]+)"/g,
      )) {
        const parts = m[1].split("/").filter(Boolean);
        const file = join(clientDist, ...parts, "index.html");
        expect(existsSync(file)).toBe(true);
      }
    }

    const katYml = readFileSync(join(beispiel as string, "kategorien.yml"), "utf8");
    const katKeys = [...katYml.matchAll(/^([a-z0-9_-]+):/gm)].map((m) => m[1]);
    const usedKeys = new Set<string>();
    for (const path of files) {
      const doc = JSON.parse(readFileSync(path, "utf8")) as { kategorien?: string[] };
      for (const key of doc.kategorien ?? []) {
        usedKeys.add(key);
      }
    }
    const hitKey = katKeys.find((key) => usedKeys.has(key));
    expect(hitKey).toBeTruthy();
    expect(
      existsSync(join(clientDist, "de/liste/kategorie", hitKey as string, "index.html")),
    ).toBe(true);
    expect(
      existsSync(join(clientDist, "de/liste/kategorie/food/index.html")),
    ).toBe(false);
    const filtered = readFileSync(
      join(clientDist, "de/liste/kategorie", hitKey as string, "index.html"),
      "utf8",
    );
    for (const m of filtered.matchAll(/href="(\/de\/(?:treffpunkt|aktivitaet|ressource)\/[^"]+)"/g)) {
      const parts = m[1].split("/").filter(Boolean);
      expect(existsSync(join(clientDist, ...parts, "index.html"))).toBe(true);
    }

    const mapHtml = readFileSync(join(clientDist, "de/karte/treffpunkt/index.html"), "utf8");
    expect(mapHtml.length).toBeGreaterThan(0);
    for (const feature of mapFeatures(mapHtml)) {
      expect(feature.properties.href).toMatch(/^\/de\/treffpunkt\/[^/]+\/$/);
      const parts = feature.properties.href.split("/").filter(Boolean);
      expect(existsSync(join(clientDist, ...parts, "index.html"))).toBe(true);
    }
  });
});
