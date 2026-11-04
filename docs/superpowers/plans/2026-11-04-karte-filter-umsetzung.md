# Karte, Marker und Filter: Umsetzungsplan

> **Für Agents:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (empfohlen) oder superpowers:executing-plans, um diesen Plan Task für Task umzusetzen. Schritte als Checkbox (`- [ ]`), nach jedem Task abhaken.

**Ziel:** Die am 2026-11-04 entschiedenen Designs bauen:
- Marker in Typfarbe ohne Symbol.
- Karte als geneigter, randloser Streifen hinter dem Header, mit Vollbild.
- Satz-Titel als sichtbares `h1`.
- Filterleiste unten und ein Filter-Blatt für alle Filter auf Treffpunkte und Aktivitäten (Karte und Agenda).
- Karte als Hero auf Start- und Kreisseite.

**Architektur:**
- Reine Logik kommt in kleine, getestete Module unter `core/web/src/lib/`: Satz-Titel, Zähl-Index, Kamera, Viewport-Polygon.
- Die Darstellung kommt in neue Astro-Komponenten.
- Das Verhalten kommt in `karte-client.ts` und einen neuen `filter-blatt-client.ts`.
- Der URL-Dialekt (`parse.ts`) bleibt unverändert, damit alle bestehenden und vorgerenderten Filter-URLs gültig bleiben.

**Tech Stack:** Astro 7 (`output: "static"` mit Node-Adapter für On-Demand-Routen), MapLibre GL 6.9 + PMTiles, TypeScript, Vitest, Playwright + axe, Biome.

---

## Spezifikation und Referenzen

- **Verbindlich:** `DESIGN.md`. Massgebend sind die Abschnitte *Map (Karte)*, *Map markers*, *Start and Kreis hero map* und *Filters*, dazu die geänderten Stellen in *Colors*, *Typography* und *Do's and Don'ts*. Bei Widerspruch gilt DESIGN.md vor diesem Plan, und der Plan vor den Bildern.
- **Referenzbilder** (Export des Canvas «Treffpunkte-Karte · Varianten»): `docs/superpowers/specs/assets/2026-11-04-karte-filter/`

| Bild | Zeigt |
|---|---|
| `01-treffpunkte-karte-desktop.jpg` / `02-…-mobil.jpg` | Treffpunkte Karte mit Satz-Titel, Streifen und Filterleiste (Enge + spielen aktiv) |
| `03-aktivitaeten-karte-desktop.jpg` / `04-…-mobil.jpg` | Aktivitäten Karte |
| `05-aktivitaeten-agenda-desktop.jpg` / `06-…-mobil.jpg` | Aktivitäten Agenda mit Satz-Titel und Tagesbalken darunter |
| `07-filter-blatt-desktop.jpg` / `08-…-mobil.jpg` | Filter-Blatt offen (Agenda: alle Abschnitte). **Achtung:** Der Seitenhintergrund zeigt noch das alte Layout ohne Satz-Titel; massgebend ist nur das Blatt. |
| `09-filter-blatt-treffpunkte-mobil.jpg` | Filter-Blatt auf Treffpunkte (ohne Ansicht und Datum) |
| `10-vollbild-desktop.jpg` / `11-vollbild-mobil.jpg` | Karte im Vollbild. **Achtung:** In `11` ist unten noch die alte Kategorieleiste zu sehen; richtig ist die Filterleiste wie in `10`. |
| `12-start-desktop.jpg` / `13-start-mobil.jpg` | Startseite mit Karten-Hero |
| `14-kreis-desktop.jpg` / `15-kreis-mobil.jpg` / `16-kreis-vollbild-desktop.jpg` | Kreisseite mit Karten-Hero und Vollbild |

- **Design System «Chreisplus»:** Komponenten *Map* und *Filter Sheet*. Inhaltlich deckungsgleich mit DESIGN.md; dient nur als zusätzliche Referenz.

## Globale Vorgaben

- **Branch:** `feat/karte-filter`, basiert auf `main` und enthält schon die Commits «Record map and filter redesign in DESIGN.md» und «Add implementation plan for map and filter redesign». Ein Commit pro Task, Nachricht auf Englisch im Stil des Repos. Kein Push auf `main`, kein Force-Push.
- **Arbeitsverzeichnis** für alle Befehle: `core/web/`. Pro Task grün:
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

  Am Ende jeder Welle zusätzlich `CHREISPLUS_INSTANCE=../../instance-zuerich npm run build` und `npm run test:a11y` gegen `npm run preview`.
- **Vokabular:** Aktivität, Ressource, Treffpunkt, Kreis, Quartier, Filterleiste, Filter-Blatt, Satz-Titel. UI-Texte nur Deutsch.
- **Hosting:** Nichts von fremden Hosts laden (Fonts, Tiles, Skripte). Keine neue Runtime-Dependency ohne Notiz im Task.
- **Barrierefreiheit:**
  - WCAG 2.2 AA, Touch-Ziele mindestens 2.75rem.
  - Sichtbarer Fokus: 3px ink, Offset 2px.
  - Bei `prefers-reduced-motion: reduce` keine Animationen.
  - Dialoge mit Fokusfalle und Escape.
- **Ohne JS:**
  - Das Filter-Blatt ist ein GET-Formular, das ohne JS auf die heutige Pfad-URL führt (Task 6).
  - Die Karte zeigt ohne JS die Liste.
- **Keine URL-Brüche:** `parseFilterPath`, `serializeFilterPath`, `agendaFilterPath` und `karteFilterPath` bleiben unverändert. Neu ist nur der Query-Parameter `?karte=voll` (nicht kanonisch, `noindex` unverändert).
- **Ausserhalb des Umfangs:**
  - Ressourcen und alle Liste-Seiten (`ListeSeite.astro`) behalten FilterBar. FilterBar und AnsichtNav werden nicht gelöscht, nur auf den betroffenen Seiten nicht mehr eingebunden.
  - Detailseiten behalten ihre Locator-Karte. Nur deren Marker bekommen die Typfarbe (Task 1).
- **Bestehende Tests:** Folgende Tests prüfen heutiges Verhalten und werden bewusst angepasst, nicht gelöscht: `filter-bar.test.ts`, `header-filter-state.test.ts`, `site-header.test.ts`, `agenda-ssr.test.ts`, `kreis-landing-ssr.test.ts`, `start-copy.test.ts`, `karte.test.ts`, `karte-pin-colors.test.ts`, `entity-pin.test.ts`, `karte-viewport-cards.test.ts`, `strip-agenda-rail-module-scripts.test.ts`. Jede Anpassung bekommt im Commit eine Zeile «why».

## Festlegungen für den Bau

Diese Punkte zeigt der Entwurf nicht eindeutig. Sie sind hier entschieden; bitte nicht neu entscheiden.

1. **«im Kreis 2», nicht «in Kreis 2».** Der Entwurf zeigt «in»; korrekt und wie in `filter/heading.ts` ist «im Kreis N». Quartier: «in Enge». Kein Ort: «in ganz Zürich».
2. **Ansicht im Filter-Blatt (nur Aktivitäten):** Karte | Agenda | Liste. Der Entwurf zeigt nur Karte und Agenda. Liste kommt dazu, weil AnsichtNav den Header verlässt und die Liste sonst unerreichbar wäre.
3. **Ab wann (nur Agenda):** alles über den bestehenden Pfad `von/YYYY-MM-DD`:
   - Heute: kein `von`
   - Morgen: `von/<morgen>`
   - Wochenende: `von/<nächster Samstag>`, oder heute, wenn heute Samstag oder Sonntag ist
   - Anderes Datum: natives `<input type="date" min="heute">`

   Satz-Wendungen: «ab heute», «ab morgen», «ab Samstag, 7.11.», «ab Do, 5.11.».
4. **`zeit`-Facette auf der Karte:** Das Blatt bietet auf der Karte keine Zeitwahl (wie entworfen). Bestehende `…/zeit/woche/`-URLs funktionieren weiter, erscheinen im Satz («… diese Woche») und in der Zusammenfassung, und «Alles zurücksetzen» entfernt sie.
5. **Kategorie-Wendung:** neues Pflichtfeld `satz.de` in `instance-zuerich/kategorien.yml`:

   | Kategorie | Wendung |
   |---|---|
   | essen | zum Essen |
   | machen | zum Machen |
   | lernen | zum Lernen |
   | spielen | zum Spielen |
   | treffen | zum Treffen |

   - Keine Kategorie gewählt: «zu allen Themen». Zwei oder mehr: «zu N Themen».
   - Fehlt das Feld, wirft der Loader einen Fehler, wie bei `label.de`.
6. **Zahl im Satz:**
   - Karte: Anzahl Treffer, mit Singular («1 Treffpunkt», «1 Aktivität»).
   - Bei 0: «Keine Treffpunkte in Enge zum Spielen», ohne Zahl.
   - Agenda: keine Zahl.
7. **Kamera pro Gebiet:** Ein neues optionales `instance-zuerich/geo/kamera.yml` legt Bearing und Pitch pro Kreis und für die Stadt fest. Fehlt ein Eintrag, gilt Bearing 0 und der Pitch aus DESIGN.md. Startwerte aus den Entwürfen:
   - Kreis 2: Bearing 78 (breit) / −12 (schmal)
   - Stadt: −10 / −10

   Lars justiert die übrigen Kreise später.
8. **Hero-Karten:** live mit MapLibre, ohne Gesten. Die bestehenden statischen Hero-Bilder (`heroMapSrc`, `scripts/render-hero-maps.ts`) liegen als Poster darunter, bis die Karte `load` meldet, und bleiben ohne JS sichtbar. `render-hero-maps.ts` wird nicht umgebaut.
9. **Marker ohne Symbol:** Das ist eine bewusste Entscheidung von Lars. Dass die Typen trotzdem nicht nur über die Farbe unterscheidbar sind, sichern drei Dinge, und ohne sie gilt ein Task nicht als fertig:
   - eine sichtbare Legende
   - Popups, die den Typ als Text nennen
   - `aria-label` am Karten-Container mit Typen und Anzahl

## Wellen und Abhängigkeiten

Tasks innerhalb einer Welle sind unabhängig und können parallel an Subagents gehen. Eine Welle beginnt erst, wenn die vorige gemergt und grün ist.

| Welle | Tasks | Inhalt |
|---|---|---|
| 0 | T0 | Branch, Baseline |
| 1 | T1, T2, T3, T4 | Marker · Satz-Titel-Logik · Viewport-Polygon · Kamera-Config |
| 2 | T5, T6, T7 | Zähl-Index · Filter-Blatt und Redirect-Route · Karten-Streifen |
| 3 | T8, T9, T10 | Karte-Seiten · Vollbild · Agenda-Seite |
| 4 | T11, T12 | Start-Hero · Kreis-Hero |
| 5 | T13 | Abnahme: a11y, Bildvergleich, Aufräumen, Übergabe |

---

### T0: Branch und Baseline

- [ ] Prüfen: `git status` ist sauber (ausser `Claude outputs/`), Branch `feat/karte-filter`, und `git log --oneline -3` enthält die beiden Commits «Record map and filter redesign in DESIGN.md» und «Add implementation plan for map and filter redesign».
- [ ] In `core/web/`: `npm ci`, dann lint, typecheck, test und build. Fehler, die schon vorher bestanden, in `docs/superpowers/handovers/2026-11-05-karte-filter.md` notieren (Vorlage: `handovers/TEMPLATE.md`) und nicht beheben.
- [ ] Baseline-Screenshots (Playwright, 1440×900 und 390×844) von `/de/karte/treffpunkt/kreis/2/`, `/de/karte/aktivitaet/kreis/2/`, `/de/agenda/aktivitaet/kreis/2/`, `/de/` und `/de/kreis/2/` nach `test-results/baseline/` (nicht committen).

### T1: Marker in Typfarbe, ohne Symbol

**Dateien:**
- `src/lib/karte/pin-colors.ts`
- `src/scripts/karte-client.ts`
- `src/components/KarteSeite.astro` (nur die Prop-Übergabe `clusterPins`)
- `src/components/Karte.astro`
- Tests `karte-pin-colors.test.ts`, `entity-pin.test.ts`, `karte.test.ts`

**Vorgaben:**
- Jeder Typ bekommt einen eigenen geclusterten Source (besteht schon: `pinSourceOptions`, `PIN_DRAW_ORDER`, Cluster-Radius 40).
- Einzelpins sind ein `circle`-Layer:
  - Radius 9 (18px), Fill = `theme.types[typ]`, `circle-stroke-width` 2, Stroke = `theme.neutrals.ink`
  - `circle-pitch-alignment: "viewport"`
- Cluster sind ein `circle`-Layer in derselben Typfarbe mit Ink-Ring 2px. Der Radius wächst gestuft mit `point_count` (z. B. 14 / 18 / 22 / 26px bei <10 / <50 / <200 / ≥200). Die Zahl in «Roboto Black» und Ink (`clusterCountLayer` weiterverwenden).
- Weg mit den Symbol-Pins: `installSymbolPin`, `swapCategoryPins` und `rasterEntityPin` werden für browse, area und locator nicht mehr aufgerufen. Toten Code entfernen, sofern nichts anderes ihn nutzt (mit `rg` prüfen).
- Der Sonderfall «`typ === null` → Ink-Pin mit Paper-Rand» in `KarteSeite.astro` entfällt; es gilt immer die Typfarbe.
- Die Locator-Karte (Detailseite) zeigt einen Einzelpin in der Typfarbe.
- Popups nennen den Typ als Text («Treffpunkt», «Aktivität», «Ressource») vor dem Titel.

**Abnahme:**
- [x] Unit-Tests: Die Layer-Spezifikation pro Typ hat die richtige Farbe, den Ink-Ring und keine `icon-image`-Property.
- [x] Build: In der gebauten Karte gibt es keine `symbol`-Layer für Pins mehr (Test über `karte-client`-Exporte).
- [x] Die Legende (`legendTypes` in `Karte.astro`) zeigt für jeden vorhandenen Typ einen 20px-Punkt mit Ink-Ring, den Typnamen und die Anzahl.

### T2: Satz-Titel-Logik und Kategorie-Wendungen

**Dateien:**
- `instance-zuerich/kategorien.yml`
- `src/lib/export/load-config.ts` (`KategorieDef` bekommt `satzDe: string`)
- neu: `src/lib/filter/sentence.ts`
- neu: `test/filter-sentence.test.ts`

**Schnittstelle:**

```ts
export type SentencePart =
  | { kind: "text"; text: string }
  | { kind: "value"; text: string; section: "ort" | "datum" | "kategorie"; ariaLabel: string };

export function filterSentence(args: {
  state: FilterState;
  mount: "karte" | "agenda";
  count: number | null;            // null auf Agenda
  von: string | null;              // YYYY-MM-DD, nur Agenda
  today: string;                   // YYYY-MM-DD (Europe/Zurich)
  satzByKey: Map<string, string>;
  quartierNameBySlug: Map<string, string>;
}): SentencePart[];

export function filterSummary(/* gleiche Args */): string; // «Karte · Kreis 2 · Enge · spielen»
export function activeFilterCount(state: FilterState, von: string | null): number;
```

**Fälle, mindestens als Tests:**
- `treffpunkt`, Quartier `enge`, Kategorie `spielen`, count 18 → «18 Treffpunkte in [Enge] zum [Spielen]»
- `aktivitaet`, Kreis 2, keine Kategorie, count 142 → «142 Aktivitäten im [Kreis 2] zu [allen Themen]»
- Agenda, `aktivitaet`, Kreis 2, kein `von` → «Aktivitäten im [Kreis 2] ab [heute] zu [allen Themen]»
- Agenda mit `von` = morgen → «ab [morgen]». Mit einem Datum → «ab [Do, 5.11.]». Mit dem nächsten Samstag als Ergebnis von «Wochenende» → «ab [Samstag, 7.11.]».
- Kein Ort → «in [ganz Zürich]»
- Zwei Kategorien → «zu [2 Themen]»
- count 1 → Singular. count 0 → «Keine Treffpunkte …» ohne Zahl.
- `zeit` gesetzt (Karte) → angehängt als Text «diese Woche» / «heute» / «dieses Wochenende» (ohne Link)
- `ariaLabel`, z. B. «Ort ändern: Enge, Kreis 2», «Kategorie ändern: spielen», «Datum ändern: ab heute»
- `activeFilterCount` zählt Ort, Kategorien (als 1), zeit und `von` (Typ zählt nicht)

### T3: Karten-Ausschnitt als Polygon

**Dateien:**
- `src/lib/karte/viewport-cards.ts`
- `test/karte-viewport-cards.test.ts`

**Vorgaben:**
- Neu: `idsInPolygon(features, ring: [number, number][]): Set<string>` (Punkt-in-Polygon, Ray-Casting, ohne neue Dependency).
- Neu: `viewportRing(map, fadePx: number): [number, number][]`. Es nimmt die vier Ecken des Canvas über `map.unproject`, die obere Kante um `fadePx` nach unten versetzt (Streifen: 246, schmal 262; Vollbild: 0).
- `idsInBounds` bleibt für den 2D-Fall und für bestehende Aufrufer.
- In `karte-client.ts` ersetzt der Polygon-Filter den Aufruf `map.getBounds()` (um Zeile 640).

**Abnahme:**
- [x] Tests mit einem Trapez (geneigte Ansicht): Ein Punkt in der Bounding-Box, aber ausserhalb des Trapezes, wird nicht gezählt.

### T4: Kamera-Konfiguration

**Dateien:**
- neu: `instance-zuerich/geo/kamera.yml`
- neu: `src/lib/karte/camera.ts`
- neu: `test/karte-camera.test.ts`
- Schema-Validierung wie bei den anderen Instanz-Dateien in `load-config.ts`

**Format:**

```yaml
stadt:   { bearing: { breit: -10, schmal: -10 } }
kreis:
  2:     { bearing: { breit: 78, schmal: -12 } }
```

**Schnittstelle:** `cameraFor(area: { kreis: number | null }, context: "streifen" | "vollbild" | "hero-start" | "hero-kreis", width: "breit" | "schmal")` liefert `{ bearing, pitch, padding }`. Die Werte stehen in DESIGN.md:

| Kontext | Pitch breit / schmal | Padding |
|---|---|---|
| Streifen | 62° / 55° | top 200 / 250, sonst 24 |
| Vollbild | 45° / 38° | top 290 / 230, bottom 230 / 190, Seiten 160 / 50 |
| Hero Start | 52° / 50° | left 760 (breit), top 170 / 230 |
| Hero Kreis | 58° / 55° | left 760 (breit), top 170 / 230 |

- «breit» heisst Viewport ab 64rem.
- Mit `reducedMotion` oder dem 2D-Schalter ist der Pitch 0.
- Fehlt ein Eintrag in `kamera.yml`, gilt Bearing 0.

### T5: Zähl-Index für «N Treffpunkte anzeigen»

**Dateien:**
- `src/integrations/offene-exporte.ts` oder eine neue Integration
- neu: `src/lib/filter/count-index.ts`
- Test

**Vorgaben:**
- Beim Build entsteht `dist/client/karte/filter-index.json` mit einer kompakten Liste aller Einträge mit Ort:
  - `t`: Typ
  - `k`: Kategorie-Keys
  - `q`: Quartier-Slug (Kreis wird über `quartiere` abgeleitet)
  - nur Aktivitäten: `e`, das Ende der letzten Durchführung (ISO)
- Ziel: deutlich unter 100 KB gzip. Die Grösse im Commit notieren.
- `countMatches(index, state, nowIso)` wendet dieselbe Logik an wie `applyFilter` für mount «karte» (Typ, Kategorien als ODER, falls `applyFilter` es so macht – im Code prüfen und spiegeln –, Kreis/Quartier, Vergangenes ausblenden).
- Test: Für eine Stichprobe von 20 Filterzuständen ist `countMatches` gleich `applyFilter(…).length`. Dieser Paritätstest ist Pflicht.

### T6: Filter-Blatt, Filterleiste und Redirect-Route

**Dateien (neu):**
- `src/components/FilterBlatt.astro`
- `src/components/FilterLeiste.astro`
- `src/components/SatzTitel.astro`
- `src/scripts/filter-blatt-client.ts`
- `src/styles/filter.css`
- `src/pages/de/filter.ts`
- Tests

**SatzTitel.astro:**
- Rendert `filterSentence(...)` als `<h1 class="satz-titel">`.
- Jeder `value`-Teil wird zu `<a href="#filter-blatt" data-filter-section="ort" aria-haspopup="dialog" aria-label=…>Text<svg Pfeil/></a>`.
- Stil laut DESIGN.md: Black uppercase, 2.25rem/1.05 ab 64rem; 1.875rem (Karte) bzw. 1.5rem (Agenda) darunter; `text-wrap: balance`; Wert auf `--color-primary-light`, Hover `--color-primary`.
- Ohne JS springt der Link zum Blatt, das dann als normaler Abschnitt am Seitenende steht (siehe Ohne JS unten).

**FilterLeiste.astro:**
- Sticky unten.
- Knopf «Filter» mit Badge (`activeFilterCount`, `aria-label="N Filter aktiv"`).
- Daneben die Zusammenfassung (`filterSummary`), auf breiten Screens rechts die Trefferzahl.
- Übernimmt das `scroll-padding-bottom`-Verhalten und das Ausblenden bei offenem Mobilmenü aus `KategorieLeiste.astro`; die Logik dort lesen und übertragen.

**FilterBlatt.astro:**
- `<form id="filter-blatt" method="get" action="{base}de/filter">`, mit verstecktem `mount` (karte|agenda) und `typ`.
- Abschnitte in fester Reihenfolge, nicht zutreffende fallen weg:
  1. Was (Prop `mitWas`, nur Start/Kreis-Vollbild)
  2. Ansicht (nur `typ=aktivitaet`: Karte, Agenda, Liste – als Links, nicht als Formularfeld)
  3. Ab wann (nur Agenda: Radio `von` mit Heute/Morgen/Wochenende plus `input type=date`)
  4. Ort: Radio `ort` = `stadt` | `kreis-N` | `quartier-SLUG`, darunter die Quartiere des gewählten Kreises
  5. Was möchtest du machen?: Checkboxen `kategorie`
- Optionen als `<label>` mit visuell verstecktem Input; der gedrückte Zustand über `:has(:checked)`.
- Fusszeile: «Alles zurücksetzen» (Link auf den Hub-Pfad ohne Facetten) und Submit «Anzeigen».

**filter-blatt-client.ts:**
- Öffnen: Klick auf den Knopf in der Filterleiste oder auf einen Satz-Link; Scroll zum Abschnitt aus `data-filter-section`. Umsetzung als `<dialog>` mit `showModal()` für Fokusfalle und Escape.
- Schliessen: Fokus zurück auf den Auslöser.
- Live-Zählung über `filter-index.json` (T5), nur auf der Karte. Der Submit-Text wird dann zu «18 Treffpunkte anzeigen»; bei 0 ist er deaktiviert und heisst «Keine Treffer». Auf der Agenda heisst er immer «Anzeigen».
- Beim Absenden mit JS baut der Client den Pfad direkt (`karteFilterPath` / `agendaFilterPath`, als reine Funktionen importierbar) und navigiert dorthin, ohne Umweg über die Route.
- Desktop: 760px breit, steigt aus der Leiste auf. Mobil: von unten, scrollt innen, die Fusszeile bleibt stehen.
- Animation 240ms `cubic-bezier(0.16,1,0.3,1)`, bei reduced motion keine.

**src/pages/de/filter.ts:**
- `export const prerender = false`.
- Liest die Query, baut einen `FilterState` (bei ungültigen Werten den Wert verwerfen, nicht 400) und antwortet mit `303` auf `karteFilterPath` / `agendaFilterPath` (inkl. `von`).
- Das ist der Weg ohne JS.

**Ohne JS:**
- Das Blatt steht als normaler Abschnitt vor dem Footer.
- Die Filterleiste verlinkt mit `href="#filter-blatt"`.

**Abnahme:**
- [x] Unit-Tests für das Mapping Query → Pfad.
- [x] SSR-Test: Das Blatt rendert die Abschnitte je nach mount und typ korrekt.
- [x] Playwright-Test: Öffnen, Escape, Fokus zurück, Auswahl, Anzeigen führt zur erwarteten URL. Dasselbe Formular ohne JS erreicht über 303 die erwartete URL.

### T7: Karten-Streifen

**Dateien:**
- `src/components/Karte.astro`
- `src/styles/karte.css`
- `src/scripts/karte-client.ts`

**Vorgaben (Werte aus DESIGN.md):**
- Neue Prop `layout: "streifen" | "hero-start" | "hero-kreis" | "locator"`; `locator` bleibt wie heute.
- Streifen:
  - randlos über die volle Viewport-Breite, Ausbruch aus `.page-shell--wide`
  - Höhe 440px ab 64rem, 430px darunter
  - beginnt bei `top: 0` hinter dem Header; der Header liegt mit `z-index` darüber und hat einen transparenten Hintergrund
- Verlauf als Overlay `::before` mit `pointer-events: none`: Paper deckend bis 200px, 55% bei 222px, klar bei 246px; schmal 222 / 240 / 262px.
- Geschlossen alle Gesten aus: `interactive: false` oder `dragPan`, `scrollZoom`, `touchZoomRotate`, `keyboard` und `doubleClickZoom` einzeln deaktivieren.
- Im Streifen sind die Pins nicht klickbar; die Karten darunter tragen die Auswahl.
- Kamera über `cameraFor(…, "streifen", …)`; `fitBounds` mit diesem Padding.
- Steuerung: ein eigener Control (Rahmen 2px ink, Paper, eckig) oben rechts unter dem Header mit `+`, `−` und dem Schalter «2D» (`aria-pressed`, `aria-label="Neigung ausschalten"`). Gedrückt ist er primary. `NavigationControl` von MapLibre fliegt raus.
- «Karte vergrössern» unten rechts als sekundärer Button mit Expand-Glyph; die Attribution unten links.
- Die alte Rahmung und die 448px-Höhe in `karte.css` entfernen.

**Abnahme:**
- [ ] Screenshot 1440×900 und 390×844 liegt visuell nahe an `01` / `02`: Satz-Titel lesbar auf Paper, keine Pins unter dem Verlauf, erste Kartenreihe bei etwa 464px bzw. 446px.
- [ ] Auf Mobil scrollt die Seite über den Streifen (Playwright: Wisch auf dem Streifen scrollt `window`).

### T8: Karte-Seiten umbauen (Treffpunkte und Aktivitäten)

**Dateien:**
- `src/components/KarteSeite.astro`
- `src/components/Header.astro` (Prop `ansichtImKopf` für diese Seiten aus)
- Tests

**Vorgaben:**
- Gilt nur, wenn `state.typ` `treffpunkt` oder `aktivitaet` ist. Für `typ === null` und für Ressourcen bleibt die heutige Seite (FilterBar).
- Reihenfolge im `<main>`:
  1. `<Karte layout="streifen">`, absolut hinter Header und Titel
  2. `<SatzTitel>` (ersetzt das versteckte `h1`)
  3. Kartenliste
  4. AboPanel
  5. `<FilterBlatt>`
  6. `<FilterLeiste>`
- Kein `FilterBar`, kein `KategorieLeiste`, kein AnsichtNav im Header.
- Der Satz steht bei `top: 136px` (breit) bzw. `112px` (schmal), über dem Verlauf.

**Abnahme:**
- [x] SSR-Tests: sichtbares `h1` mit den Satz-Links, keine `.filter-bar` und keine `.kategorie-leiste` auf diesen Seiten. Ressourcen-Karte und Liste-Seiten sind unverändert.

### T9: Vollbild

**Dateien:**
- `src/scripts/karte-client.ts`
- `src/styles/karte.css`
- Tests

**Vorgaben:**
- «Karte vergrössern» setzt `?karte=voll` per `history.pushState`.
- Die Karte wird `position: fixed; inset: 0; height: 100dvh`. Header und Satz-Titel bleiben darüber, die Filterleiste unten.
- Das Body-Scrollen ist gesperrt (`overflow: hidden` auf `html`, die Scroll-Position merken).
- Alle Gesten an.
- Kamera aus `cameraFor(…, "vollbild")`, animiert mit `easeTo`, bei reduced motion `jumpTo`.
- Der Fokus geht auf den Karten-Container (`tabindex="-1"`, `aria-label` mit Typen und Anzahl).
- Pins sind im Vollbild klickbar; das Popup nennt den Typ.
- Escape, «Karte verkleinern» (ersetzt den Knopf) und die Zurück-Taste (`popstate`) schliessen. Danach geht der Fokus zurück auf den Knopf.
- Wird die Seite direkt mit `?karte=voll` aufgerufen, öffnet sie im Vollbild.
- Im Vollbild filtert die Filterleiste direkt die Pins: Anzeigen navigiert auf die neue URL und behält `?karte=voll`.

**Abnahme:**
- [x] Playwright: Öffnen per Knopf und per URL, Escape, Back, Fokus. Kein Scrollen der Seite im Vollbild.

### T10: Agenda-Seite

**Dateien:**
- `src/components/AgendaSeite.astro`
- `src/components/AgendaDayRail.astro` (nur die Position)
- `src/scripts/agenda-day-rail-client.ts` (nur wenn ein Sticky-Offset nötig ist)
- Tests

**Vorgaben:**
- Für `typ=aktivitaet`: `<SatzTitel mount="agenda">` direkt unter dem Header (breit `top` 136, schmal 112, 1.5rem).
- Der Tagesbalken steht direkt darunter (breit etwa 204px, schmal etwa 184px) und bleibt sticky. Er filtert nicht.
- FilterBar mit Datumsfeld und KategorieLeiste entfallen; dafür FilterBlatt mit «Ab wann» und FilterLeiste.
- Der Hub `/de/agenda/` (ohne Typ) behält sein sichtbares «Agenda»-`h1` und die heutige Seite.

**Abnahme:**
- [ ] Screenshot nahe an `05` / `06`.
- [x] SSR-Test: «ab heute», `von`-Varianten.
- [x] `agenda-ssr.test.ts` angepasst.

### T11: Start-Hero

**Dateien:**
- `src/components/StartSeite.astro`
- `src/styles/start.css`
- `src/components/StartHeroKreise.astro` (wird nicht mehr eingebunden; nicht löschen, in T13 entscheiden)
- `GebietKarte`-Einbindung am Seitenende entfernen

**Vorgaben (Bild `12` / `13`):**
- Breit:
  - Hero 620px, die Karte randlos hinter dem Header
  - Textspalte links, 700px breit, Titel bei 176px
  - Kamera `cameraFor(…, "hero-start")`, ganze Stadt
- Verläufe als Overlay:
  - oben Paper bis 110px, klar bei 190px
  - unten klar ab 540px, Paper bei 620px
  - seitlich Paper bis 700px, 60% bei 780px, klar bei 880px
- Schmal: Text oben, die Karte als Streifen 480px darunter; Verlauf oben deckend bis 272px, klar 44px später.
- Titel einzeilig nach DESIGN.md, Abschnitt *Hierarchy → Hero*: `clamp(1.75rem, 4vw, 2.75rem)`, ab 64rem `clamp(3rem, 4.2vw, 3.5rem)`, `white-space: nowrap`. Der Marker in primary-light bleibt wie heute. Die heutige Obergrenze von 4.5rem aus #205 wird auf 3.5rem gesenkt. Kreiswahl («Was läuft im» und Weiter) unverändert unter dem Text.
- Legende unter dem Text (breit bei 556px, schmal bei 494px): 20px-Punkt mit Ink-Ring, Typname Black 0.875rem, Anzahl Regular. Alle drei Typen.
- Ohne Gesten. Das statische Hero-Bild ist das Poster bis `load` (Festlegung 8).
- «Karte vergrössern» öffnet das Vollbild (T9) mit der Stadt; dort zeigt das Filter-Blatt den Abschnitt «Was».

### T12: Kreis-Hero

**Dateien:**
- `src/pages/de/kreis/[knr].astro`
- `src/styles/kreis-landing.css`
- `GebietKarte` am Seitenende entfernen
- `KreisHighlight` bleibt

**Vorgaben (Bild `14` / `15` / `16`):**
- Wie T11, mit diesen Abweichungen:
  - Textspalte 480px, Titel «Kreis N» bei 226px, darunter die Quartiernamen
  - seitlicher Verlauf bis 640px
  - Quartiergrenzen des Kreises als Linie (ink, 1.6px) und Fläche (primary-light, 40%)
- Kamera `cameraFor({kreis}, "hero-kreis")`.
- «Kreis wechseln» bleibt, wo es heute ist.
- Legende nur mit den vorhandenen Typen.
- Das Vollbild zeigt den Kreis mit Filterleiste (Bild `16`).

### T13: Abnahme und Übergabe

- [ ] `npm run test:a11y` grün. Neue Seiten in `test/a11y/inventory.ts` aufnehmen: Karte Treffpunkte/Aktivitäten mit Facetten, Agenda Aktivitäten, Start, Kreis 2, Vollbild per `?karte=voll`, Filter-Blatt offen.
- [ ] Touch-Ziele ≥ 44px und Fokus-Stile prüfen, wie es `axe.spec.ts` schon tut.
- [ ] Bildvergleich: Playwright-Screenshots aller Referenzzustände nach `test-results/karte-filter/`, nebeneinander mit dem Referenzbild (gleiche Grösse). Abweichungen, die nicht aus echten Daten oder Fonts kommen, beheben oder in der Übergabe begründen.
- [ ] Reduced motion: Mit `emulateMedia({ reducedMotion: "reduce" })` startet die Karte in 2D und es laufen keine Transitions.
- [ ] Ohne JS (`javaScriptEnabled: false`): Liste sichtbar, Filter-Blatt als Abschnitt, Formular führt über 303 zum Ziel.
- [ ] Toten Code entfernen: Symbol-Pin-Code (T1), `StartHeroKreise.astro` und die Kategorieleisten-Styles, falls nichts mehr darauf verweist (`rg`). FilterBar und AnsichtNav bleiben (Liste und Ressourcen).
- [ ] `DESIGN.md`: in den Abschnitten Map und Filters «Not built yet» durch «Built YYYY-MM-DD» ersetzen. Abweichungen vom Plan dort und in der Übergabe festhalten.
- [ ] Übergabe `docs/superpowers/handovers/2026-11-05-karte-filter.md` (Vorlage `TEMPLATE.md`): was gebaut ist, was offen ist, Screenshots-Pfad, Grösse von `filter-index.json`, Messwerte (erste Kartenreihe in px auf Desktop und Mobil).

## Nicht Teil dieses Plans (offen, für Lars)

- **Falsch geokodierte Aktivität bei 47.948° N** (etwa 60 km nördlich der Stadt): Der Fehler liegt in der Daten-Pipeline (`core/`), nicht in `core/web/`. Bis zur Korrektur blendet `countMatches`/Karte nichts aus; der Fall wird in der Übergabe nur gemeldet.
- **Clustern pro Kreis** auf Stadt-Zoom (die drei Cluster-Sorten überlappen auf der Startseite stark): nach dem Bau mit echten Daten anschauen.
- **Kamera-Werte** für die Kreise 1 und 3–12 in `kamera.yml`.
- **Ressourcen-Liste** auf das neue Filter-Modell bringen.
