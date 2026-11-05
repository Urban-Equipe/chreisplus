# Handover — Karte und Filter

**Kanonical template.** Für neue Handovers `_vorlage.md` kopieren, nicht `TEMPLATE.md`.

Der Plan `docs/superpowers/plans/2026-11-04-karte-filter-umsetzung.md` nennt `docs/superpowers/handovers/TEMPLATE.md`. Diese Datei ist im Repo als veraltet markiert. Diese Übergabe folgt den Abschnitten 0–4 von `_vorlage.md`.

Der Stand liegt auf `feat/karte-filter` im Repo `Urban-Equipe/chreisplus`. Ein Draft-PR nach `main` folgt. Nicht mergen.

**Abgrenzung:** Daten, `dist/` und `test-results/` bleiben lokal.

---

## 0. Warum das hier existiert

T1–T13 der Karte/Filter-Umsetzung sind auf `feat/karte-filter` gebaut. Diese Übergabe hält fest, was steht, was offen bleibt, und wo die Leinwand vom gebauten Stand abweicht.

## 1. Geprüfte Fakten (nicht aus dem Gedächtnis neu herleiten)

Geprüft 2026-11-05 auf `feat/karte-filter`, Instanz Zürich (`CHREISPLUS_INSTANCE=../../instance-zuerich`), Vorschau `http://127.0.0.1:4321`.

**Gebaut (T1–T13):** Typfarbe ohne Symbol auf den Pins, Filter-Satz als sichtbares `h1`, Filterleiste und Filter-Blatt, Karte als Streifen mit Vollbild (`?karte=voll`), Agenda unter dem Satz, Start und Kreis als Hero. Die öffentliche Oberfläche bleibt Deutsch.

**Screenshots:** `core/web/test-results/karte-filter/` (16 PNG, gleiche Pixelmasse wie `docs/superpowers/specs/assets/2026-11-04-karte-filter/`: 1440×900 und 390×844). Nicht eingecheckt. Kreis 2 nur in diesem Zürich-Lauf. axe läuft gegen beispiel und kennt nur Kreis 1; `/de/kreis/2/` steht deshalb nicht in `a11yPaths()`.

**Erste Kartenreihe** auf `/de/karte/treffpunkt/kreis/2/`, Oberkante der ersten `.entry-card` relativ zu `.page-shell`:

- Desktop 1440×900: 463.98 px (Ziel etwa 464; Viewport-Oberkante 487.98, Kartenbreite 426.66)
- Mobil 390×844: 445.98 px (Ziel etwa 446; Viewport-Oberkante 469.98, Kartenbreite 310)

**`dist/client/karte/filter-index.json`** für Zürich, gemessen mit `serializeFilterIndex(buildFilterIndex(...))`: 269476 Bytes roh, 21873 Bytes gzip (`gzip.compress` in Python, Stufe 9). 1366 der 2645 Einträge haben ein leeres `q`. Die Datei ist nicht eingecheckt.

**axe:** Inventar ergänzt um `/de/karte/treffpunkt/kategorie/food/`, `/de/karte/aktivitaet/kategorie/food/`, `/de/karte/treffpunkt/?karte=voll`, `/de/agenda/aktivitaet/`. Start (`/de/`) und Kreis 1 waren schon drin. Das offene Blatt prüft `axe.spec.ts` auf `/de/karte/treffpunkt/` (Touch ≥ 44 px und Fokus für Vergrössern, Filterleiste, Anzeigen, Ansicht-Fläche, Kategorie-Punkt), nicht eine eigene URL.

**Toter Code:** `StartHeroKreise.astro` gelöscht. `circlePinImageId` und die Icon-URLs an `mountKarte` gelöscht. Symbol-Pin-Helfer bleiben, weil Tests sie importieren. `.kategorie-leiste` bleibt, weil Ressourcen-Karte und Agenda ohne Aktivität sie noch zeichnen. FilterBar und AnsichtNav bleiben.

## 2. Wo dieses Repo am ehesten bricht

Abweichungen von der Leinwand, jeweils mit Grund (auch in `DESIGN.md`, Map und Filters):

- «im Kreis N», nicht «in Kreis N» (Festlegung 1). Quartier bleibt «in Enge».
- Ansicht ist Karte, Agenda und Liste (Festlegung 2). Die Leinwand zeigt nur Karte und Agenda.
- Die Badge zählt Filtergruppen (Ort, Kategorien, Zeit, Suchtext). Enge plus eine Kategorie ist 2, die Leinwand zählt 3 Labels.

Fotos gegen Illustrationen, die eine Karte in der Agenda-Spalte und die Schrift sind Daten und Fonts, kein Layoutfehler.

## 3. Abnahmekriterien

In `core/web/` am 2026-11-05 grün: `npm run lint`, `npm run typecheck`, `npm test` (1427 bestanden, 1 übersprungen), `npm run test:a11y` (36, beispiel). Dazu `test/karte-reduced-motion.spec.ts` und `test/karte-ohne-js.spec.ts` (Liste sichtbar, Blatt als `section`, Formular 303). Die Vergleichsbilder liegen neben der Leinwand und werden nicht per Pixel verglichen.

## 4. Offene Fragen

Nicht Teil dieses Plans, weiter offen:

- Aktivität bei 47.948° N (etwa 60 km nördlich). Liegt in der Daten-Pipeline. Die Karte blendet sie nicht aus.
- Clustern pro Kreis auf Stadt-Zoom ist nicht gebaut. Auf der Startseite überlappen die drei Cluster-Sorten.
- Kamerawerte in `kamera.yml` nur für die Stadt und Kreis 2.
- Die Ressourcen-Liste bleibt auf FilterBar.

Dazu aus dem Bau:

- Wischen auf dem schmalen Streifen ist nur als Unit-Vertrag geprüft (Gesten aus, `touch-action: pan-y`, `touchmove` ruft `preventDefault` nicht). Kein Browser-Swipe.
- Einträge ohne Quartier stehen mit leerem `q` im Index, damit der Zähler im Blatt mit der Liste übereinstimmt. Ein Ortsfilter zählt sie nicht.

## Audit-Nachbesserung

Gegen `5ac8065` (Baum identisch mit dem Squash `6db7865` auf `main`, PR #208 ist gemergt). Jeder Punkt ein Commit auf `feat/karte-filter`. Nachweis ist der Test; die 16 Zustände liegen danach erneut unter `core/web/test-results/karte-filter/` (nicht eingecheckt).

| Punkt | Commit | Nachweis |
|---|---|---|
| 1 Kreis-Hero mobil, Karte unter dem Text, `left === 0` | `23c65e1` | `test/kreis-hero.test.ts`, `test/kreis-hero-mobil.spec.ts` |
| 2 Vollbild: Verlauf, Satz bleibt, kompakte Kreiszeile, `fitBounds` auf die Pins | `d9d5610` | `test/karte-vollbild.test.ts`, `test/karte-vollbild.spec.ts`. Nachtrag `f4c345d`: die Kreiszeile lag in einem Stapel über dem Header, das Logo verschwand. Der Header bleibt darüber (`test/kreis-hero.test.ts`). |
| 3 Schliessen-Kreuz und Backdrop, Fokus zurück | `76c2254` | `test/filter-css.test.ts`, `test/filter-blatt.spec.ts` |
| 4 Blatt öffnet ohne Scrollsprung; ohne JS bleibt der Anker | `3929de5` | `test/filter-css.test.ts`, `test/filter-blatt.spec.ts` |
| 5 Pins unter dem Verlauf, Karte bei Viewport 0 | `94b853c` | `test/karte-streifen.test.ts`, `test/karte-camera.test.ts` |
| 6 Quartier-Bearing, Fit auf die Pins, Cluster erst ab 41 | `42cdfc6` | `test/karte-camera.test.ts`, `test/karte-streifen.test.ts`, `test/karte-locator.test.ts` |
| 7 Kreis-Hero desktop, rechts mindestens 48 | `f7b1d27` | `test/karte-camera.test.ts` |
| 8 Umriss auf Streifen und im Vollbild | `17702e6` | `test/kreis-hero.test.ts`, `test/karte-streifen.test.ts`; Abweichung in `DESIGN.md` und oben gestrichen |
| 9 Steuerung nur im Vollbild | `2be0f73` | `test/karte-streifen.test.ts`, `test/start-hero.test.ts`; `DESIGN.md` Map controls |
| 10 Filter und Anzeigen versal, Badge im Knopf, Titel als Überschrift | `9f10115` | `test/filter-css.test.ts`, `test/filter-blatt-html.test.ts` |
| 11 Kategorie-Icon im Kreis, Name darunter | `0d55e9c` | `test/filter-css.test.ts` |
| 12 Kreiswahl schmal: 6 Spalten | `ad8d9f2` | `test/filter-css.test.ts` |
| 13 Attribution schmal: «© OSM · Protomaps» | `47a5d53` | `test/karte-streifen.test.ts` |
| 14 Start-Legende ohne Typen mit 0 Pins | `bd41ed1` | `test/start-hero.test.ts` |
| 15 Satz-Pfeil aus dem Entwurf | `001407d` | `test/filter-css.test.ts` |

Offen geblieben, nicht Teil dieses Audits:

- Aktivität bei 47.948° N, Clustern pro Kreis auf Stadt-Zoom, Kamerawerte nur für die Stadt und Kreis 2 (ein Quartier übernimmt den Bearing seines Kreises), Ressourcen-Liste auf FilterBar.
- Wischen auf dem schmalen Streifen nur als Unit-Vertrag. Einträge ohne Quartier bleiben mit leerem `q` im Index.
- «im Kreis N», die Ansicht Liste und die Badge als Gruppenzähler bleiben Festlegungen in `DESIGN.md`.
- Der Vollbild-Fit deckelt bei Zoom 15. Schliessen stellt den Streifen mit Zoom 16 wieder her. Pin-Klicks hängen nicht mehr am Cluster-Schwellwert.
- `test/kreis-hero-mobil.spec.ts` prüft `/de/kreis/1/`, weil beispiel nur Kreis 1 hat. Die Zürich-Fotos von Kreis 2 liegen bei den Vergleichsbildern.
