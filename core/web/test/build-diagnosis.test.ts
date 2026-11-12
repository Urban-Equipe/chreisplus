import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quelleDomId } from "../src/lib/quellen/anchor";
import {
  assertNoClientJs,
  assertNoClientJsExceptLocatorKarte,
  BUILD_TEST_TIMEOUT,
  buildWithGermanSeriesFixture,
  clientDist,
  countDetailHtml,
  jsonLd,
  mapFeatures,
  pagefindBundleText,
  stripUmamiScripts,
  webRoot,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function portalNavHtml(html: string): string {
  const start = html.indexOf('aria-label="Portalnavigation"');
  return html.slice(start, html.indexOf("</nav>", start));
}

function ansichtHtml(html: string): string {
  const start = html.indexOf('aria-label="Ansicht"');
  const filter = html.indexOf('aria-label="Filter"');
  return html.slice(start, filter === -1 ? undefined : filter);
}

function groupLink(
  portal: string,
  typ: "aktivitaet" | "ressource" | "treffpunkt",
): string {
  const marker = `site-header__group--${typ}`;
  const start = portal.indexOf(marker);
  const tagStart = portal.lastIndexOf("<a", start);
  const tagEnd = portal.indexOf("</a>", start);
  return portal.slice(tagStart, tagEnd + "</a>".length);
}

function expectSiteKopf(html: string): void {
  expect(html).toMatch(/class="site-header(?:\s[^"]*)?"/);
  expect(html).toMatch(
    /<a[^>]*class="site-header__logo"[^>]*>[\s\S]*?chreisplus[\s\S]*?<\/a>/,
  );
  expect(html).not.toContain('src="/theme-assets/');
  expect(html).toContain('aria-label="Portalnavigation"');
  const portalNav = portalNavHtml(html);
  expect(portalNav).toContain('href="/de/karte/treffpunkt/"');
  expect(portalNav).toContain('href="/de/agenda/aktivitaet/"');
  expect(portalNav).toContain('href="/de/liste/ressource/"');
  expect(portalNav).not.toContain("/kategorie/");
  expect(portalNav).not.toContain('href="/de/liste/treffpunkt/"');
  expect(portalNav).not.toContain('href="/de/liste/aktivitaet/"');
  const ressourcenBlock = groupLink(portalNav, "ressource");
  expect(ressourcenBlock).not.toMatch(/räume|wissen|unterstützung/);
  expect(
    ressourcenBlock.match(/href="\/de\/liste\/ressource\/"/g)?.length,
  ).toBe(1);
  expect(html).not.toContain("ressourcenart");
  expect(html).toContain('role="search"');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function expectHiddenFilterHeading(html: string, label: string): void {
  expect(html).not.toContain('class="liste-page-heading"');
  expect(html).toMatch(
    new RegExp(
      `<h1 class="visually-hidden">\\s*${escapeRegExp(label)}\\s*</h1>`,
    ),
  );
}

function expectDiagnoseShell(html: string): void {
  expect(html).toMatch(
    /<(?:main|div) class="page-shell page-shell--diagnose">/,
  );
}

function expectDetailProseShell(html: string): void {
  expect(html).toMatch(/<div class="page-shell page-shell--detail-prose">/);
}

function expectDetailB2Shell(html: string): void {
  expect(html).toMatch(/<article class="detail-b2 detail-b2--[a-z]+"/);
  expect(html).toContain('<div class="detail-b2__shell">');
}

function expectEntryCardInSection(
  html: string,
  sectionHeading: string,
  card: { title: string; href: string; expectChipMask?: boolean },
): void {
  const heading = `<h2>${sectionHeading}</h2>`;
  const start = html.indexOf(heading);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = html.slice(start);
  const rest = block.slice(heading.length);
  const nextSection = rest.search(/<h2>[^<]+<\/h2>/);
  const section =
    nextSection >= 0 ? block.slice(0, heading.length + nextSection) : block;

  const articlePattern = new RegExp(
    `<article class="entry-card"[^>]*>[\\s\\S]*?<a href="${escapeRegExp(card.href)}"[^>]*>${escapeRegExp(card.title)}</a>[\\s\\S]*?</article>`,
  );
  const articleMatch = section.match(articlePattern);
  expect(articleMatch).not.toBeNull();
  const article = articleMatch![0];
  expect(article).not.toMatch(/kategorie/);

  expect(article).toContain('class="entry-card__media"');
  expect(article).not.toContain("eintrags-karte__badge");
  if (card.expectChipMask) {
    expect(article).toContain('class="entry-card__chips"');
    expect(article).toMatch(
      /category-icon-chip|mask-image|--category-icon-mask/,
    );
  } else {
    expect(article).not.toContain('class="entry-card__chips"');
  }
}

describe("astro build diagnosis", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("writes /diagnostics/ HTML for the mini-instance", async () => {
    const { instanceDir, output: buildOutput } = buildWithGermanSeriesFixture();
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: instanceDir,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
    });
    try {
      expect(buildOutput).toMatch(/Indexed [1-9]\d* pages/);
      const html = readFileSync(
        join(clientDist, "diagnostics", "index.html"),
        "utf8",
      );
      expectSiteKopf(html);
      expectDiagnoseShell(html);
      expect(html).toContain('lang="de"');
      expect(html).toContain("Einträge je Entität");
      expect(html).toMatch(/last_seen gesetzt: \d+ von \d+ \(fehlend: \d+\)/);
      expect(html).not.toMatch(/von\d+\(fehlend:/);
      expect(html).toMatch(/Treffpunkt[\s\S]*?>1</);
      expect(html).toMatch(/new[\s\S]*?>3</);
      expect(html).toContain("Quellen in diesem Lauf");
      expect(html).toContain("src-a");
      expect(html).not.toContain("fonts.googleapis.com");
      expect(stripUmamiScripts(html)).not.toMatch(
        /<script[^>]+src="https:\/\//,
      );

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
      expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(
        true,
      );
      expect(statSync(join(exportDir, "aktivitaeten.ics")).isFile()).toBe(true);

      const ics = readFileSync(join(exportDir, "aktivitaeten.ics"), "utf8");
      expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
      expect(ics).toContain("VERSION:2.0");
      expect(ics).toContain("Europe/Zurich");

      const names = readdirSync(exportDir, {
        recursive: true,
        encoding: "utf8",
      });
      expect(names.some((n) => /\.(png|jpe?g|webp|gif)$/i.test(n))).toBe(false);
      for (const name of names) {
        const path = join(exportDir, name);
        if (statSync(path).isFile()) {
          expect(readFileSync(path, "utf8")).not.toContain("data:image");
        }
      }

      expect(existsSync(join(clientDist, "de/liste/index.html"))).toBe(true);
      expect(
        existsSync(join(clientDist, "de/liste/treffpunkt/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/liste/aktivitaet/index.html")),
      ).toBe(false);
      expect(
        existsSync(join(clientDist, "de/liste/ressource/index.html")),
      ).toBe(true);
      expect(existsSync(join(clientDist, "de/liste/treffpunkt/2"))).toBe(false);
      expect(existsSync(join(clientDist, "de/liste/treffpunkt/1"))).toBe(false);

      const hub = readFileSync(join(clientDist, "de/liste/index.html"), "utf8");
      expectSiteKopf(hub);
      expect(hub).toContain("<h1>Liste</h1>");
      expect(hub).toContain('href="/de/karte/"');
      expect(hub).toContain('href="/de/liste/treffpunkt/"');
      expect(hub).toContain('href="/de/liste/aktivitaet/"');
      expect(hub).toContain('href="/de/liste/ressource/"');
      expect(jsonLd(hub)["@type"]).toBe("CollectionPage");
      expect(jsonLd(hub)).not.toHaveProperty("mainEntity");
      assertNoClientJs(hub);

      expect(existsSync(join(clientDist, "de/karte/index.html"))).toBe(true);
      expect(
        existsSync(join(clientDist, "de/karte/treffpunkt/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "karte/basemap.fixture.pmtiles")),
      ).toBe(true);
      expect(existsSync(join(clientDist, "karte/basemap-style.json"))).toBe(
        true,
      );

      const karteHub = readFileSync(
        join(clientDist, "de/karte/index.html"),
        "utf8",
      );
      expectSiteKopf(karteHub);
      expect(karteHub).toContain("<h1>Karte</h1>");
      expect(karteHub).toContain('href="/de/karte/treffpunkt/"');
      expect(karteHub).toContain('href="/de/karte/aktivitaet/"');
      expect(karteHub).toContain('href="/de/karte/ressource/"');
      expect(karteHub).toContain('href="/de/liste/"');
      expect(karteHub).toContain('class="abo-panel"');
      expect(karteHub).toContain('class="site-fuss"');
      expect(jsonLd(karteHub)["@type"]).toBe("CollectionPage");
      expect(jsonLd(karteHub)).not.toHaveProperty("mainEntity");

      const treffKarte = readFileSync(
        join(clientDist, "de/karte/treffpunkt/index.html"),
        "utf8",
      );
      expectSiteKopf(treffKarte);
      // why: Treffpunkte-Karte uses the visible sentence as its only h1.
      expect(treffKarte).toMatch(/<h1 class="satz-titel"/);
      expect(treffKarte).toContain("ganz Zürich");
      expect(treffKarte).toContain('href="#filter-blatt"');
      expect(treffKarte).not.toMatch(
        /<h1 class="visually-hidden">\s*Treffpunkte\s*<\/h1>/,
      );
      expect(treffKarte).not.toContain('class="filter-bar"');
      expect(treffKarte).not.toContain('aria-label="Ansicht"');
      expect(treffKarte).not.toContain('href="/de/liste/treffpunkt/"');
      expect(treffKarte).toContain(
        'data-style-url="/karte/basemap-style.json"',
      );
      // Fixture theme is the monochrome fallback: primary and ink are both black.
      expect(treffKarte).toContain('data-pin-color="#000000"');
      expect(treffKarte).toContain('data-pin-stroke-color="#000000"');
      expect(treffKarte).toContain("data-initial-bounds=");
      expect(treffKarte).toContain(
        "Kartenhintergrund: © OpenStreetMap-Mitwirkende · Protomaps",
      );
      expect(treffKarte).toContain('href="/de/treffpunkt/park/"');
      expect(treffKarte).not.toContain('aria-label="Blättern"');
      expect(treffKarte).not.toContain("https://unpkg.com");
      expect(treffKarte).not.toContain("fonts.googleapis.com");
      expect(treffKarte).not.toContain("maptiler");
      expect(treffKarte).not.toContain("client:");
      expect(treffKarte).toMatch(/<script[^>]+src="\/_astro\/[^"]+\.js"/);
      expect(stripUmamiScripts(treffKarte)).not.toMatch(
        /<script[^>]+src="https?:\/\//,
      );
      const treffFeatures = mapFeatures(treffKarte);
      expect(treffFeatures.map((feature) => feature.properties.id)).toContain(
        "tp_park",
      );
      expect(
        treffFeatures.map((feature) => feature.properties.id),
      ).not.toContain("ak_kurs");
      const treffKarteLd = jsonLd(treffKarte);
      expect(treffKarteLd["@id"]).toBe("/de/karte/treffpunkt/");
      expect(
        (treffKarteLd.mainEntity as { numberOfItems: number }).numberOfItems,
      ).toBe(1);

      const treffListe = readFileSync(
        join(clientDist, "de/liste/treffpunkt/index.html"),
        "utf8",
      );
      expectSiteKopf(treffListe);
      expectHiddenFilterHeading(treffListe, "Treffpunkte");
      const treffPortal = portalNavHtml(treffListe);
      expect(groupLink(treffPortal, "treffpunkt")).toContain(
        'aria-current="true"',
      );
      expect(groupLink(treffPortal, "aktivitaet")).not.toContain(
        'aria-current="true"',
      );
      expect(groupLink(treffPortal, "ressource")).not.toContain(
        'aria-current="true"',
      );
      expect(treffListe).toContain('href="/de/karte/treffpunkt/"');
      expect(treffListe).toContain('href="/de/treffpunkt/park/"');
      expect(treffListe).toContain("Treffpunkt");
      expect(treffListe).toContain("Treffen");
      expect(treffListe).not.toContain("Teststrasse 1");
      expect(treffListe).toContain(`${"a".repeat(159)}…`);
      expect(treffListe).not.toContain("XYZPARK");
      expect(treffListe).not.toContain(">example.org</a>");
      expect(treffListe).not.toMatch(
        /<article class="entry-card"[^>]*>[\s\S]*?Quelle:/,
      );
      expect(treffListe).not.toContain("fonts.googleapis.com");
      assertNoClientJs(treffListe);

      const akListeResponse = await fetchSsr(
        server.origin,
        "/de/liste/aktivitaet/",
      );
      expect(akListeResponse.status).toBe(200);
      const akListe = await akListeResponse.text();
      expect(akListe).not.toContain("02.09.2026 18:00");
      expect(akListe).not.toContain("FREQ=WEEKLY;BYDAY=WE");
      expect(akListe).toContain("Deutsche Reihe ohne Start");
      expect(akListe).toContain('href="/de/aktivitaet/woche/"');
      expect(akListe).toContain(">Vereinsanlass</a>");
      expect(akListe).not.toContain("Quelle A");
      expect(akListe).toContain(">Testquartier</span>");
      expect(akListe).toContain('class="marker-link"');
      expect(akListe).toContain("--marker-bg: var(--color-primary)");
      expect(akListe).not.toContain('href="/de/kreis/1/">Testquartier');
      expect(akListe).toContain('href="/de/aktivitaet/verein/"');
      assertNoClientJs(akListe);

      const resListe = readFileSync(
        join(clientDist, "de/liste/ressource/index.html"),
        "utf8",
      );
      assertNoClientJs(resListe);

      const agendaResponse = await fetchSsr(server.origin, "/de/agenda/");
      expect(agendaResponse.status).toBe(200);
      const agenda = await agendaResponse.text();
      expectSiteKopf(agenda);
      expect(agenda).toMatch(/<h1>\s*Agenda\s*<\/h1>/);
      expect(agenda).not.toMatch(
        /<h1 class="visually-hidden">\s*Agenda\s*<\/h1>/,
      );
      expect(agenda).not.toContain("Stand: 01.09.2026, 10:30");
      expect(agenda).not.toContain('datetime="2026-09-01T08:30:00.000Z"');
      expect(agenda).toMatch(
        /<time datetime="2026-09-01T16:00:00\.000Z">18:00<\/time>\s*–\s*<time datetime="2026-09-01T16:45:00\.000Z">18:45<\/time>/,
      );
      expect(agenda).toContain(">Wöchentlich</a>");
      expect(agenda).toContain('class="entry-card"');
      expect(agenda).toContain('class="eintrags-liste"');
      expect(agenda).not.toContain("Deutsche Reihe ohne Start");
      expect(agenda).not.toContain("fonts.googleapis.com");
      expect(stripUmamiScripts(agenda)).not.toMatch(
        /<script[^>]+\ssrc=["']https?:\/\//i,
      );
      expect(agenda).toContain('class="abo-panel"');
      expect(agenda).toContain('class="site-fuss"');
      expect(agenda).toContain('href="/de/kalender/filter/aktivitaet/"');
      assertNoClientJs(agenda);

      const heuteAgendaResponse = await fetchSsr(
        server.origin,
        "/de/agenda/aktivitaet/zeit/heute/",
      );
      expect(heuteAgendaResponse.status).toBe(200);
      const heuteAgenda = await heuteAgendaResponse.text();
      expect(heuteAgenda).toMatch(/<h1 class="satz-titel"/);
      expect(heuteAgenda).toContain("ab heute");
      expect(heuteAgenda).not.toContain('aria-label="Ansicht"');
      expect(heuteAgenda).toContain(">Kurs</a>");
      expect(heuteAgenda).not.toContain("Deutsche Reihe ohne Start");
      expect(heuteAgenda).toContain('href="/de/karte/aktivitaet/"');

      const heuteListeResponse = await fetchSsr(
        server.origin,
        "/de/liste/aktivitaet/zeit/heute/",
      );
      expect(heuteListeResponse.status).toBe(200);
      const heuteListe = await heuteListeResponse.text();
      expect(heuteListe).not.toContain("Deutsche Reihe ohne Start");
      expect(heuteListe).toContain('href="/de/karte/aktivitaet/zeit/heute/"');
      expect(heuteListe).toContain('href="/de/agenda/aktivitaet/"');
      const heutePortal = portalNavHtml(heuteListe);
      expect(heutePortal).toContain('href="/de/karte/treffpunkt/zeit/heute/"');
      expect(heutePortal).toContain('href="/de/agenda/aktivitaet/"');
      const treffZeitResponse = await fetchSsr(
        server.origin,
        "/de/karte/treffpunkt/zeit/heute/",
      );
      expect(treffZeitResponse.status).toBe(200);
      expect(treffZeitResponse.headers.get("cache-control") ?? "").not.toMatch(
        /no-store/,
      );
      const treffZeit = await treffZeitResponse.text();
      // why: Treffpunkte-Karte no longer has a hidden heading or FilterBar time chips.
      expect(treffZeit).toMatch(/<h1 class="satz-titel"/);
      expect(treffZeit).toContain("ganz Zürich");
      expect(treffZeit).not.toContain('class="filter-bar"');
      expect(treffZeit).not.toContain(">Heute<");
      expect(treffZeit).toContain('href="/de/treffpunkt/park/"');
      expect(treffZeit).not.toContain('aria-label="Ansicht"');
      const treffZeitPortal = portalNavHtml(treffZeit);
      expect(treffZeitPortal).toContain('href="/de/agenda/aktivitaet/"');
      expect(treffZeitPortal).not.toContain("/de/agenda/aktivitaet/zeit/");

      const treffAgendaResponse = await fetchSsr(
        server.origin,
        "/de/agenda/treffpunkt/",
      );
      expect(treffAgendaResponse.status).toBe(200);
      const treffAgenda = await treffAgendaResponse.text();
      expect(ansichtHtml(treffAgenda)).toContain("Agenda");
      expect(ansichtHtml(heuteListe)).not.toContain("Liste");
      const heuteAgendaFilter = heuteAgenda.slice(
        heuteAgenda.indexOf('aria-label="Filter"'),
      );
      const heuteAgendaBar = heuteAgenda.slice(
        heuteAgenda.indexOf('class="filter-bar"'),
        heuteAgenda.indexOf("data-agenda-rail"),
      );
      expect(heuteAgendaBar).not.toContain(">Heute<");
      expect(heuteAgendaBar).not.toContain(">Dieses Wochenende<");
      expect(heuteAgendaFilter).not.toContain('<span aria-current="page">');

      const heuteKarteResponse = await fetchSsr(
        server.origin,
        "/de/karte/aktivitaet/zeit/heute/",
      );
      expect(heuteKarteResponse.status).toBe(200);
      const heuteKarte = await heuteKarteResponse.text();
      // why: Aktivitäten-Karte drops Ansicht from the header; the sheet still links to Agenda.
      const heuteKarteHeader = heuteKarte.slice(
        heuteKarte.indexOf("<header"),
        heuteKarte.indexOf("</header>"),
      );
      expect(heuteKarteHeader).not.toContain('aria-label="Ansicht"');
      expect(heuteKarte).not.toContain('class="filter-bar"');
      expect(heuteKarte).toContain('href="/de/agenda/aktivitaet/"');

      for (const rel of [
        "src/components/EntryCard.astro",
        "src/components/ListeSeite.astro",
        "src/components/AgendaSeite.astro",
        "src/pages/de/liste/index.astro",
      ]) {
        expect(readFileSync(join(webRoot, rel), "utf8")).not.toContain(
          "client:",
        );
      }

      expect(
        existsSync(
          join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
        ),
      ).toBe(true);
      const meetListe = readFileSync(
        join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
        "utf8",
      );
      expect(meetListe).toContain('href="/de/treffpunkt/park/"');
      expect(meetListe).toContain('aria-label="Filter"');
      expectHiddenFilterHeading(meetListe, "Treffpunkte – Treffen");
      const meetPortal = portalNavHtml(meetListe);
      expect(meetPortal).toContain('href="/de/agenda/aktivitaet/"');
      expect(meetPortal).toContain('href="/de/karte/treffpunkt/"');
      expect(meetPortal).not.toContain("/kategorie/");
      expect(meetPortal).toContain('href="/de/liste/ressource/"');
      const meetFilter = meetListe.slice(
        meetListe.indexOf('aria-label="Filter"'),
        meetListe.indexOf("<footer"),
      );
      expect(meetFilter).not.toContain(">Treffpunkte<");
      expect(meetFilter).not.toContain(">Aktivitäten<");
      expect(meetFilter).not.toContain(">Ressourcen<");
      expect(meetFilter).not.toContain(">Alle<");
      expect(meetFilter).toContain("Alle Orte");
      expect(meetFilter).toContain("Kreis wählen");
      expect(meetFilter).toContain("Kreis 1");
      expect(meetFilter).not.toContain("Testquartier");
      expect(meetFilter).not.toContain("Heute");
      expect(meetFilter).not.toContain("Dieses Wochenende");
      expect(meetFilter).not.toContain("Diese Woche");
      expect(meetListe).not.toContain('aria-label="Ansicht"');
      expect(meetListe).toContain('class="filter-bar"');
      expect(meetPortal).toContain("site-header__group--current");
      expect(meetFilter).toMatch(
        /<a(?=[^>]*class="filter-bar__kategorie")(?=[^>]*aria-current="true")(?=[^>]*href="\/de\/liste\/treffpunkt\/")[^>]*>/,
      );
      expect(meetFilter).toContain(
        'href="/de/liste/treffpunkt/kategorie/food+meet/"',
      );
      expect(meetFilter).toMatch(
        /<span class="visually-hidden"[^>]*>\s*Treffen\s*<\/span>/,
      );

      const kreisListe = join(clientDist, "de/liste/kreis/1/index.html");
      const quartierListe = join(
        clientDist,
        "de/liste/quartier/testquartier/index.html",
      );
      expect(existsSync(kreisListe)).toBe(existsSync(quartierListe));
      const hrefs = (html: string) =>
        [
          ...html.matchAll(
            /href="\/de\/(?:treffpunkt|aktivitaet|ressource)\/[^"]+"/g,
          ),
        ].map((m) => m[0]);
      if (existsSync(kreisListe) && existsSync(quartierListe)) {
        const kreisHtml = readFileSync(kreisListe, "utf8");
        const quartierHtml = readFileSync(quartierListe, "utf8");
        expect(kreisHtml).toContain("Kreis 1");
        expect(kreisHtml).toContain("Testquartier");
        expect(kreisHtml).not.toMatch(/<a[^>]*>\s*Kreis 1\s*<\/a>/);
        expect(hrefs(kreisHtml)).toEqual(hrefs(quartierHtml));
      } else {
        const kreisResponse = await fetchSsr(
          server.origin,
          "/de/liste/kreis/1/",
        );
        expect(kreisResponse.status).toBe(200);
        const quartierResponse = await fetchSsr(
          server.origin,
          "/de/liste/quartier/testquartier/",
        );
        expect(quartierResponse.status).toBe(200);
        const kreisHtml = await kreisResponse.text();
        const quartierHtml = await quartierResponse.text();
        expect(kreisHtml).toContain("Kreis 1");
        expect(kreisHtml).toContain("Testquartier");
        expect(kreisHtml).not.toMatch(/<a[^>]*>\s*Kreis 1\s*<\/a>/);
        expect(hrefs(kreisHtml)).toEqual(hrefs(quartierHtml));
        expect(kreisHtml.includes("Keine Einträge.")).toBe(
          quartierHtml.includes("Keine Einträge."),
        );
        expect(kreisHtml.includes('class="entry-card"')).toBe(
          quartierHtml.includes('class="entry-card"'),
        );
      }

      const kreisKarte = join(
        clientDist,
        "de/karte/treffpunkt/kreis/1/index.html",
      );
      const quartierKarte = join(
        clientDist,
        "de/karte/treffpunkt/quartier/testquartier/index.html",
      );
      expect(existsSync(kreisKarte)).toBe(existsSync(quartierKarte));

      expect(
        existsSync(
          join(clientDist, "de/liste/treffpunkt/kategorie/food/index.html"),
        ),
      ).toBe(false);
      expect(
        existsSync(
          join(
            clientDist,
            "de/liste/treffpunkt/quartier/testquartier/index.html",
          ),
        ),
      ).toBe(false);
      expect(
        existsSync(
          join(clientDist, "de/karte/treffpunkt/kategorie/food/index.html"),
        ),
      ).toBe(false);
      expect(
        existsSync(
          join(
            clientDist,
            "de/karte/treffpunkt/quartier/testquartier/index.html",
          ),
        ),
      ).toBe(false);

      const mixedQResponse = await fetchSsr(
        server.origin,
        "/de/liste/quartier/testquartier/",
      );
      expect(mixedQResponse.status).toBe(200);
      const mixedQ = await mixedQResponse.text();
      expectHiddenFilterHeading(mixedQ, "In Testquartier");
      const mixedPortal = portalNavHtml(mixedQ);
      expect(mixedPortal).toMatch(
        /<a(?=[^>]*href="\/de\/agenda\/aktivitaet\/quartier\/testquartier\/")[^>]*>Aktivitäten/,
      );
      expect(mixedQ).toContain("Wöchentlich");
      expect(mixedQ).not.toContain("Vereinsanlass");
      expect(mixedQ).not.toContain("eintrags-karte__badge");
      expect(mixedQ).toMatch(
        /class="entry-card"[^>]*>[\s\S]*?href="\/de\/aktivitaet\/woche\/"[\s\S]*?>Wöchentlich<\/a>/,
      );

      expect(hub).toContain('class="abo-panel"');
      expect(hub).toContain('class="site-fuss"');
      expect(hub).not.toContain('aria-label="Filter"');

      expect(
        readFileSync(
          join(webRoot, "src/pages/de/liste/[...pfad].astro"),
          "utf8",
        ),
      ).not.toContain("client:");

      expect(
        existsSync(join(clientDist, "de/treffpunkt/park/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/aktivitaet/kurs/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/aktivitaet/woche/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/aktivitaet/verein/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/ressource/kueche/index.html")),
      ).toBe(true);
      expect(
        existsSync(join(clientDist, "de/organisation/src-a/index.html")),
      ).toBe(false);

      const parkHtml = readFileSync(
        join(clientDist, "de/treffpunkt/park/index.html"),
        "utf8",
      );
      expectSiteKopf(parkHtml);
      expectDetailB2Shell(parkHtml);
      expect(parkHtml).toContain('lang="de"');
      expect(parkHtml).toContain(
        '<h1><span class="visually-hidden">Treffpunkt: </span>Park</h1>',
      );
      expect(parkHtml).toContain("https://example.org/park");
      expect(parkHtml).toMatch(/ · Quelle <a class="marker-link"/);
      expect(parkHtml).toContain(">example.org</a>");
      expect(parkHtml).not.toContain(">https://example.org/park</a>");
      expect(parkHtml).toContain("28.08.2026");
      expect(parkHtml).toContain("Stimmt etwas nicht?");
      expect(
        parkHtml.indexOf("<h2>Aktivitäten an diesem Ort</h2>"),
      ).toBeLessThan(parkHtml.indexOf("Stimmt etwas nicht?"));
      expect(parkHtml).toContain('class="detail-quellen"');
      expect(parkHtml).toContain('href="/de/kalender/treffpunkt/park/"');
      const parkIcs = readFileSync(
        join(clientDist, "de/kalender/treffpunkt/park"),
        "utf8",
      );
      expect(parkIcs).toContain("SUMMARY:Wöchentlich");
      expect(parkIcs).not.toContain("SUMMARY:Kurs");
      expect(parkHtml).toContain(`href="/de/quellen/#${quelleDomId("src-a")}"`);
      const parkKorrektur = parkHtml.slice(
        parkHtml.indexOf("Stimmt etwas nicht?"),
        parkHtml.indexOf('<form class="meldung-form"'),
      );
      expect(parkKorrektur).toMatch(
        /Quelle: <a class="marker-link" href="https:\/\/example\.org\/park" target="_blank" rel="noopener noreferrer">src-a<\/a>/,
      );
      expect(parkKorrektur).not.toMatch(/Quelle:<a/);
      expect(parkHtml).not.toContain('href="#"');
      expect(parkHtml).not.toContain("Das Formular ist noch nicht verfügbar.");
      expect(parkHtml).toContain('role="search"');
      expect(parkHtml).toContain(
        '<form class="meldung-form" method="post" action="/de/meldung/senden/">',
      );
      expect(parkHtml).toMatch(
        /<input[^>]*type="radio"[^>]*name="kategorie"[^>]*value="nicht_mehr"[^>]*>/,
      );
      expect(parkHtml).toMatch(
        /<input[^>]*type="radio"[^>]*name="kategorie"[^>]*value="zeit"[^>]*>/,
      );
      expect(parkHtml).toContain("Kategorie stimmt nicht");
      expect(parkHtml).toContain("Angaben fehlen");
      expect(parkHtml).toMatch(
        /<footer[\s\S]*href="\/de\/quelle-melden\/"[\s\S]*<\/footer>/,
      );
      expect((parkHtml.match(/<form/g) ?? []).length).toBeGreaterThanOrEqual(2);
      expect(parkHtml).toContain(`${"a".repeat(159)}…`);
      const parkHead = parkHtml.slice(0, parkHtml.indexOf("<body"));
      expect(parkHead).not.toContain("XYZPARK");
      const parkBody = parkHtml.slice(parkHtml.indexOf("<body"));
      expect(parkBody).toContain(`${"a".repeat(160)}XYZPARK`);
      expect(parkBody).toContain("detail-prose--frei");
      expect(parkBody).not.toContain('class="detail-prose__toggle"');
      expect(parkHtml).toContain('href="/de/aktivitaet/woche/"');
      expect(parkHtml).toContain('href="/de/ressource/kueche/"');
      expectEntryCardInSection(parkHtml, "Aktivitäten an diesem Ort", {
        title: "Wöchentlich",
        href: "/de/aktivitaet/woche/",
        expectChipMask: false,
      });
      const aktivitaetenBlock = parkHtml.slice(
        parkHtml.indexOf("<h2>Aktivitäten an diesem Ort</h2>"),
        parkHtml.indexOf("<h2>Ressourcen</h2>"),
      );
      expect(aktivitaetenBlock).toContain('class="agenda-day"');
      expect(aktivitaetenBlock).toContain('class="entry-card__time"');
      expect(
        (aktivitaetenBlock.match(/href="\/de\/aktivitaet\/woche\/"/g) ?? [])
          .length,
      ).toBeGreaterThan(1);
      expect(aktivitaetenBlock).toContain(
        '<time datetime="2026-09-02T16:00:00.000Z"',
      );
      expectEntryCardInSection(parkHtml, "Ressourcen", {
        title: "Küche",
        href: "/de/ressource/kueche/",
        expectChipMask: false,
      });
      expect(parkHtml).not.toContain("detail-hero__bild--tint");
      expect(parkHtml).not.toMatch(/class="detail-hero__bild"/);
      expect(parkHtml).toContain("detail-banner--smiley");

      const kuecheHtml = readFileSync(
        join(clientDist, "de/ressource/kueche/index.html"),
        "utf8",
      );
      expectDetailProseShell(kuecheHtml);
      expect(kuecheHtml).toContain("detail-hero__bild--tint");
      expect(kuecheHtml).toContain("entry-card__circle--lg");
      expect(kuecheHtml).not.toMatch(/<img[^>]*class="detail-hero__bild"/);
      const ressourcenBlock = parkHtml.slice(
        parkHtml.indexOf("<h2>Ressourcen</h2>"),
      );
      expect(ressourcenBlock).toContain('class="entry-card__smiley"');
      expect(ressourcenBlock).not.toContain("entry-card__circle");
      expect(ressourcenBlock).not.toContain('class="entry-card__time"');
      expect(ressourcenBlock).not.toMatch(/<a [^>]*href="[^"]*kategorie[^"]*"/);
      expect(parkHtml).not.toContain("fonts.googleapis.com");
      expect(stripUmamiScripts(parkHtml)).not.toMatch(
        /<script[^>]+src="https:\/\//,
      );
      expect(parkHtml).toContain("data-pagefind-body");
      expect(parkHtml).toContain('data-pagefind-meta="entitaet[content]"');
      expect(parkHtml).toContain('content="treffpunkt"');
      expect(parkHtml).toContain('action="/de/suche/"');
      assertNoClientJsExceptLocatorKarte(parkHtml);

      const parkLd = jsonLd(parkHtml);
      expect(parkLd["@type"]).toBe("Place");
      expect(parkLd.name).toBe("Park");
      expect(parkLd).not.toHaveProperty("description");
      expect(parkLd["@id"]).toBe("/de/treffpunkt/park/");

      const wocheHtml = readFileSync(
        join(clientDist, "de/aktivitaet/woche/index.html"),
        "utf8",
      );
      expectSiteKopf(wocheHtml);
      expect(wocheHtml).toContain('aria-label="Datum und Zeit"');
      expect(wocheHtml).toContain("Mi 02.09.2026");
      expect(wocheHtml).toContain("18:00");
      expect(wocheHtml).not.toContain("02.09.2026 18:00");
      expect(wocheHtml).not.toContain("FREQ=WEEKLY;BYDAY=WE");
      expect(wocheHtml).toContain('href="/de/treffpunkt/park/"');
      expect(wocheHtml).toContain(">Park</a>");
      expect(wocheHtml).not.toContain("<h2>Treffpunkt</h2>");
      expect(wocheHtml).toContain(">Weitere Infos auf example.org<");
      expect(wocheHtml).toContain(
        `href="/de/quellen/#${quelleDomId("src-a")}"`,
      );
      expect(wocheHtml).toContain('href="/de/kalender/aktivitaet/woche/"');
      expect(wocheHtml).not.toContain('class="entry-card__time"');

      const kursHtml = readFileSync(
        join(clientDist, "de/aktivitaet/kurs/index.html"),
        "utf8",
      );
      expect(kursHtml).toContain("https://example.org/kurs");

      const vereinHtml = readFileSync(
        join(clientDist, "de/aktivitaet/verein/index.html"),
        "utf8",
      );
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
      expect(sitemap).toContain("/de/quelle-melden/</loc>");
      expect(sitemap).toContain("/de/rechtliches/</loc>");
      expect(sitemap).toContain("/de/open-data/</loc>");
      expect(sitemap).toContain("/de/quellen/</loc>");
      // noindex confirmation pages stay out of the sitemap
      expect(sitemap).not.toContain("/de/meldung/danke/");
      expect(sitemap).not.toContain("/de/meldung/fehler/");
      expect(sitemap).toContain("/export/treffpunkte.geojson</loc>");
      expect(sitemap).toContain("/de/liste/quartier/testquartier/</loc>");
      expect(sitemap).toContain(
        "/de/liste/aktivitaet/quartier/testquartier/</loc>",
      );
      expect(sitemap).toContain("/de/liste/kategorie/meet/");
      expect(sitemap).not.toContain(
        "/de/liste/treffpunkt/quartier/testquartier/",
      );
      expect(sitemap).not.toContain("/de/liste/kategorie/food+meet/");
      expect(sitemap).not.toContain("/de/liste/kategorie/food/quartier/");
      expect(sitemap).toContain("/de/karte/</loc>");
      expect(sitemap).toContain("/de/karte/treffpunkt/</loc>");
      expect(sitemap).toContain("/de/karte/treffpunkt/kategorie/meet/</loc>");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/kategorie/food/");
      expect(sitemap).not.toContain("/de/karte/treffpunkt/kategorie/food/");
      expect(sitemap).not.toContain(
        "/de/karte/treffpunkt/quartier/testquartier/",
      );
      expect(sitemap).not.toContain("/de/karte/treffpunkt/2/");
      expect(sitemap).not.toContain("<loc>/de/agenda/zeit/heute/</loc>");
      expect(sitemap).toContain("/de/suche/</loc>");
      expect(sitemap).not.toContain("?q=");
      expect(existsSync(join(clientDist, "de/suche/index.html"))).toBe(true);
      expect(existsSync(join(clientDist, "de/quelle-melden/index.html"))).toBe(
        true,
      );
      expect(existsSync(join(clientDist, "de/meldung/danke/index.html"))).toBe(
        true,
      );
      expect(existsSync(join(clientDist, "de/meldung/fehler/index.html"))).toBe(
        true,
      );
      expect(existsSync(join(clientDist, "pagefind/pagefind.js"))).toBe(true);

      const sucheHtml = readFileSync(
        join(clientDist, "de/suche/index.html"),
        "utf8",
      );
      expectSiteKopf(sucheHtml);
      expect(sucheHtml).toContain("JavaScript");
      expect(sucheHtml).toContain('method="get"');
      expect(sucheHtml).toContain('action="/de/suche/"');
      expect(sucheHtml).toContain('name="q"');
      const sucheHint = sucheHtml.slice(
        sucheHtml.indexOf('id="suche-js-hinweis"'),
        sucheHtml.indexOf('id="suche-leer"'),
      );
      expect(sucheHint).toMatch(
        /weiterhin über <a href="\/de\/liste\/">Liste<\/a>/,
      );
      expect(sucheHint).toMatch(
        />Liste<\/a>, <a href="\/de\/liste\/treffpunkt\/">Treffpunkte<\/a>/,
      );
      expect(sucheHint).toMatch(
        />Treffpunkte<\/a>, <a href="\/de\/liste\/aktivitaet\/">Aktivitäten<\/a>/,
      );
      expect(sucheHint).toMatch(
        />Aktivitäten<\/a> und <a href="\/de\/liste\/ressource\/">Ressourcen<\/a>/,
      );
      expect(sucheHint).toMatch(/>Ressourcen<\/a> stöbern\./);
      const sucheHintText = sucheHint.replace(/<[^>]+>/g, "");
      expect(sucheHintText).toContain(
        "Sie können weiterhin über Liste, Treffpunkte, Aktivitäten und Ressourcen stöbern.",
      );
      expect(sucheHtml).toMatch(
        /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="\/_astro\/[^"]*(?:SuchePageClient|suche-page-client)[^"]*\.js"/i,
      );
      expect(sucheHtml).not.toMatch(
        /<script\b[^>]*\btype=["']module["'][^>]*>\s*(?:import|const|document)/i,
      );
      assertNoClientJs(sucheHtml);

      const listHtml = readFileSync(
        join(clientDist, "de/liste/treffpunkt/index.html"),
        "utf8",
      );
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
      expect(
        statSync(join(clientDist, "karte/basemap.fixture.pmtiles")).isFile(),
      ).toBe(true);
      expect(
        statSync(join(clientDist, "karte/basemap-style.json")).isFile(),
      ).toBe(true);

      const robots = readFileSync(join(clientDist, "robots.txt"), "utf8");
      expect(robots).toContain("Allow: /");
      expect(robots).toContain("Sitemap:");
      expect(statSync(join(clientDist, "robots.txt")).isFile()).toBe(true);

      const notFound = readFileSync(join(clientDist, "404.html"), "utf8");
      expect(notFound).toContain('lang="de"');
      expect(notFound).toContain('href="/de/"');
      expectDiagnoseShell(notFound);

      expectDiagnoseShell(
        readFileSync(join(clientDist, "de/quelle-melden/index.html"), "utf8"),
      );
      expectDiagnoseShell(
        readFileSync(join(clientDist, "de/meldung/danke/index.html"), "utf8"),
      );
      expectDiagnoseShell(
        readFileSync(join(clientDist, "de/meldung/fehler/index.html"), "utf8"),
      );
    } finally {
      await server.close();
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });
});
