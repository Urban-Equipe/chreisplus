import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { FilterState } from "../src/lib/filter/state";
import { webRoot } from "./helpers/build-harness";

function bare(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

function headings(html: string): string[] {
  return [...html.matchAll(/<h([23])\b[^>]*>([^<]*)<\/h\1>/g)].map((match) =>
    (match[2] ?? "").trim(),
  );
}

function legends(html: string): string[] {
  return [...html.matchAll(/<legend\b[^>]*>([^<]*)<\/legend>/g)]
    .map((match) => (match[1] ?? "").trim())
    .filter((legend) => !legend.startsWith("Quartier im Kreis"));
}

describe("Filter sheet, bar, and sentence HTML", () => {
  let renderBlatt: (props: Record<string, unknown>) => Promise<string>;
  let renderLeiste: (props: Record<string, unknown>) => Promise<string>;
  let renderSatz: (props: Record<string, unknown>) => Promise<string>;
  let closeServer: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    process.env.CHREISPLUS_INSTANCE = join(webRoot, "../../instance-zuerich");
    const { getViteConfig } = await import("astro/config");
    const { experimental_AstroContainer: AstroContainer } = await import(
      "astro/container"
    );
    const { createServer } = await import("vite");
    const viteConfig = await getViteConfig(
      {},
      { configFile: false, root: webRoot, srcDir: "./src" },
    )({ mode: "test", command: "serve" });
    const server = await createServer(viteConfig);
    await server.pluginContainer.buildStart({});
    const blatt = (
      await server.ssrLoadModule("/src/components/FilterBlatt.astro")
    ).default;
    const leiste = (
      await server.ssrLoadModule("/src/components/FilterLeiste.astro")
    ).default;
    const satz = (await server.ssrLoadModule("/src/components/SatzTitel.astro"))
      .default;
    const container = await AstroContainer.create();
    renderBlatt = (props) => container.renderToString(blatt, { props });
    renderLeiste = (props) => container.renderToString(leiste, { props });
    renderSatz = (props) => container.renderToString(satz, { props });
    closeServer = () => server.close();
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it("renders the agenda activity sheet with Was and the date, without Ansicht", async () => {
    const html = await renderBlatt({
      state: bare({
        typ: "aktivitaet",
        kategorien: ["spielen"],
        kreis: 2,
      }),
      base: "/",
      mount: "agenda",
      von: null,
      today: "2026-11-04",
      mitWas: true,
    });

    // why: the sheet title stays a heading; choice groups are legends, not loose h3s.
    expect(headings(html)).toEqual(["Aktivitäten filtern", "Was"]);
    // why: the map is reached from the Filterleiste button "Auf Karte anzeigen" now.
    expect(html).not.toContain("filter-blatt__abschnitt--ansicht");
    expect(legends(html)).toEqual([
      "Nach Datum filtern",
      "Nach Kreis/Quartier filtern",
      "Nach Thema filtern",
    ]);
    expect(html).toContain(
      '<h2 class="filter-blatt__titel">Aktivitäten filtern</h2>',
    );
    expect(html).toContain("<legend>Nach Kreis/Quartier filtern</legend>");
    expect(html).not.toContain("<h3>Ort</h3>");
    expect(html).toContain('id="filter-blatt"');
    expect(html).toContain('method="get"');
    expect(html).toContain('action="/de/filter/"');
    expect(html).toMatch(/name="mount"\s+value="agenda"/);
    expect(html).toMatch(/name="typ"\s+value="aktivitaet"/);
    expect(html).not.toMatch(/name="zeit"/);
    expect(html).toContain('data-filter-section="datum"');
    expect(html).toContain('data-filter-section="ort"');
    expect(html).toContain('data-filter-section="kategorie"');
    expect(html).toContain('value="heute"');
    expect(html).toContain('value="morgen"');
    expect(html).toContain('value="wochenende"');
    expect(html).toContain('type="date"');
    // why: the date field shared the radio’s label, so both controls had one name.
    expect(html).toMatch(
      /<label class="filter-blatt__datum">[\s\S]*type="date"[\s\S]*?<\/label>/,
    );
    const wahlLabels = [
      ...html.matchAll(/<label class="filter-blatt__wahl">[\s\S]*?<\/label>/g),
    ];
    expect(wahlLabels.some((match) => match[0].includes('type="date"'))).toBe(
      false,
    );
    expect(html).toContain('name="datum"');
    expect(html).toMatch(/type="date"[^>]*autocomplete="off"/);
    expect(html).toMatch(
      /value="kreis-2"[^>]*>\s*<span class="filter-blatt__face"[^>]*>Kreis 2<\/span>/,
    );
    expect(html).toContain('min="2026-11-04"');
    expect(html).not.toMatch(/type="date"[^>]*name="von"/);
    expect(html).not.toMatch(/name="von"[^>]*type="date"/);
    expect(html).toContain("Ganze Stadt");
    expect(html).toContain('value="stadt"');
    expect(html).toContain('value="kreis-2"');
    expect(html).toContain('value="quartier-enge"');
    // why: other Kreise stay in the form, hidden, so choosing one can list its Quartiere.
    expect(html).toContain('value="quartier-rathaus"');
    expect(html).toMatch(/data-kreis="1"[^>]*\bhidden\b/);
    expect(html).toContain('aria-label="Quartier im Kreis 2 wählen"');
    expect(html).toMatch(/<legend[^>]*>Quartier im Kreis 2 wählen<\/legend>/);
    expect(html).toMatch(/name="kategorie"\s+value="spielen"/);
    expect(html).toContain("Alles zurücksetzen");
    expect(html).toContain("Zurücksetzen");
    expect(html).toContain(">Anzeigen<");
    expect(html).toContain('href="/de/agenda/aktivitaet/"');
    expect(html).not.toContain(
      'href="/de/liste/aktivitaet/kategorie/spielen/kreis/2/"',
    );
    expect(html).toContain(
      'href="/de/liste/ressource/kategorie/spielen/kreis/2/"',
    );
    expect(html).toContain(
      'href="/de/karte/treffpunkt/kategorie/spielen/kreis/2/"',
    );
    expect(html.match(/ansicht-toggle__icon/g)).toBeNull();
    expect(html).toMatch(/<script\b[^>]*type="module"/);
    expect(
      readFileSync(join(webRoot, "src/components/FilterBlatt.astro"), "utf8"),
    ).toContain('src="../scripts/filter-blatt-client.ts"');
  });

  it("drops Ansicht and the date for Treffpunkte and adds Was only when asked", async () => {
    const plain = await renderBlatt({
      state: bare({ typ: "treffpunkt", quartier: "enge", zeit: "woche" }),
      base: "/",
      mount: "karte",
      von: null,
      today: "2026-11-04",
    });
    expect(headings(plain)).toEqual(["Treffpunkte filtern"]);
    expect(legends(plain)).toEqual([
      "Nach Kreis/Quartier filtern",
      "Nach Thema filtern",
    ]);
    expect(plain).not.toContain("Nach Datum filtern");
    expect(plain).not.toContain(">Ansicht<");
    expect(plain).not.toContain(">Was<");
    expect(plain).toContain('value="quartier-enge"');
    expect(plain).toContain("Quartier im Kreis 2");
    // why: every Kreis is in the sheet so a radio change can show that Kreis's Quartiere.
    expect(plain).toContain('value="quartier-rathaus"');
    expect(plain).toMatch(/data-kreis="2"/);
    expect(plain).not.toMatch(/data-kreis="2"[^>]*\bhidden\b/);
    expect(plain).toMatch(/data-kreis="1"[^>]*\bhidden\b/);
    expect(plain).toContain('href="/de/karte/treffpunkt/"');
    expect(plain).toMatch(/name="zeit"\s+value="woche"/);
    expect(plain.match(/ansicht-toggle__icon/g)).toBeNull();

    const withWas = await renderBlatt({
      state: bare({ typ: null }),
      base: "/",
      mount: "karte",
      today: "2026-11-04",
      mitWas: true,
    });
    // why: with no type chosen (start page full screen) the title stays generic.
    expect(headings(withWas)).toEqual(["Filter", "Was"]);
    expect(legends(withWas)).toEqual([
      "Nach Kreis/Quartier filtern",
      "Nach Thema filtern",
    ]);
    expect(withWas).not.toMatch(/name="typ"/);
    expect(withWas).toContain('href="/de/karte/"');
    expect(withWas).toContain('href="/de/karte/aktivitaet/"');
    expect(withWas).toContain('href="/de/liste/ressource/"');
    expect(withWas).toContain('href="/de/karte/treffpunkt/"');
    // why: with no Kreis chosen the groups stay in the form, hidden, until a Kreis radio is checked.
    expect(withWas).toContain("Quartier im Kreis");
    expect(withWas).toMatch(/data-kreis="2"[^>]*\bhidden\b/);
  });

  it("checks morgen and a custom datum without a von date input", async () => {
    const morgen = await renderBlatt({
      state: bare({ typ: "aktivitaet" }),
      base: "/",
      mount: "agenda",
      von: "2026-11-05",
      today: "2026-11-04",
    });
    expect(morgen).toMatch(
      /name="von"[^>]*value="morgen"[^>]*checked|value="morgen"[^>]*checked/,
    );
    expect(morgen).not.toMatch(/value="heute"[^>]*checked/);

    const custom = await renderBlatt({
      state: bare({ typ: "aktivitaet" }),
      base: "/",
      mount: "agenda",
      von: "2026-11-12",
      today: "2026-11-04",
    });
    expect(custom).toContain('value="2026-11-12"');
    expect(custom).toMatch(/name="von"[^>]*value=""/);
  });

  it("keeps Ressourcen reset on the Karte", async () => {
    const html = await renderBlatt({
      state: bare({ typ: "ressource", kategorien: ["essen"] }),
      base: "/",
      mount: "karte",
      today: "2026-11-04",
    });
    expect(headings(html)).toEqual(["Ressourcen filtern"]);
    expect(legends(html)).toEqual([
      "Nach Kreis/Quartier filtern",
      "Nach Thema filtern",
    ]);
    expect(html).toContain(
      '<a class="filter-blatt__reset" href="/de/karte/ressource/"',
    );
  });

  it("renders the sentence values as dialog links", async () => {
    const html = await renderSatz({
      state: bare({
        typ: "treffpunkt",
        quartier: "enge",
        kategorien: ["spielen"],
      }),
      mount: "karte",
      count: 18,
      von: null,
      today: "2026-11-04",
    });
    expect(html).toContain('<h1 class="satz-titel"');
    expect(html).toContain('data-mount="karte"');
    expect(html).toContain("18 Treffpunkte");
    expect(html).toContain('href="#filter-blatt"');
    expect(html).toContain('data-filter-section="ort"');
    expect(html).toContain('data-filter-section="kategorie"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Ort ändern: Enge, Kreis 2"');
    expect(html).toContain(">Enge<");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('data-filter-section="datum"');
  });

  it("shows only the Filter button and its count on the bar, no summary or result count", async () => {
    const karte = await renderLeiste({
      state: bare({
        typ: "treffpunkt",
        quartier: "enge",
        kategorien: ["spielen"],
      }),
      base: "/",
      von: null,
    });
    expect(karte).toContain('class="filter-leiste"');
    expect(karte).toContain('href="#filter-blatt"');
    expect(karte).toContain(">Filter<");
    expect(karte).toContain('aria-haspopup="dialog"');
    expect(karte).toContain('aria-expanded="false"');
    expect(karte).toContain('aria-label="2 Filter aktiv"');
    // why: the filter sentence above already says what is chosen and how many.
    expect(karte).not.toContain("Karte | ");
    expect(karte).not.toContain("filter-leiste__text");
    expect(karte).not.toContain("filter-leiste__zahl");
    // why: only Aktivitäten switch from list or agenda to the map; Treffpunkte are a map already.
    expect(karte).not.toContain("Auf Karte anzeigen");

    const agenda = await renderLeiste({
      state: bare({ typ: "aktivitaet", kreis: 2 }),
      base: "/",
      von: null,
    });
    expect(agenda).not.toContain("Agenda | ");
    expect(agenda).toContain('aria-label="1 Filter aktiv"');
    expect(agenda).toMatch(
      /<a class="filter-leiste__karte" href="\/de\/karte\/aktivitaet\/kreis\/2\/\?karte=voll"[^>]*data-karte-voll-oeffnen[\s\S]*Auf Karte anzeigen\s*<\/a>/,
    );

    const empty = await renderLeiste({
      state: bare({ typ: "treffpunkt" }),
      base: "/",
      von: null,
    });
    expect(empty).not.toContain("Filter aktiv");
    expect(empty).toMatch(
      /filter-leiste__badge[^>]*hidden|hidden[^>]*filter-leiste__badge/,
    );
  });

  it("offers Diese Auswahl abonnieren only for events", async () => {
    const treff = await renderSatz({
      state: bare({ typ: "treffpunkt" }),
      mount: "karte",
      count: 3,
    });
    const ressourcen = await renderSatz({
      state: bare({ typ: "ressource" }),
      mount: "ressourcen",
      count: null,
    });
    const agenda = await renderSatz({
      state: bare({ typ: "aktivitaet" }),
      mount: "agenda",
      count: null,
      von: null,
    });

    expect(treff).not.toContain("Diese Auswahl abonnieren");
    expect(ressourcen).not.toContain("Diese Auswahl abonnieren");
    expect(agenda).toContain("Diese Auswahl abonnieren");
  });

  it("keeps reset on the map for Ressourcen and on the list page for the Ressourcen sections", async () => {
    const resetOf = (html: string) =>
      html.match(/<a class="filter-blatt__reset" href="([^"]*)"/)?.[1];
    const karte = await renderBlatt({
      state: bare({ typ: "ressource", kreis: 2 }),
      base: "/",
      mount: "karte",
    });
    const ressourcen = await renderBlatt({
      state: bare({ typ: "ressource", kreis: 2 }),
      base: "/",
      mount: "ressourcen",
    });
    expect(resetOf(karte)).toBe("/de/karte/ressource/");
    expect(resetOf(ressourcen)).toBe("/de/liste/ressource/");
  });
});
