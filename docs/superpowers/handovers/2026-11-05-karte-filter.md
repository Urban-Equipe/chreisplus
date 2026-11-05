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

- Geschlossener Streifen zeigt +/− und 2D. Bild 01 lässt die Spalte weg. `DESIGN.md` verlangt sie.
- «im Kreis N», nicht «in Kreis N» (Festlegung 1). Quartier bleibt «in Enge».
- Ansicht ist Karte, Agenda und Liste (Festlegung 2). Die Leinwand zeigt nur Karte und Agenda.
- Kein Schliessen-Kreuz. Escape schliesst das Blatt.
- Kategorien sind Kreise, keine Icons.
- Die Badge zählt Filtergruppen (Ort, Kategorien, Zeit, Suchtext). Enge plus eine Kategorie ist 2, die Leinwand zählt 3 Labels.
- Die Quartierfläche liegt auf dem Kreis-Hero, nicht auf dem gefilterten Kartenstreifen. Bild 01 zeichnet Enge als Polygon.
- `?karte=voll` passt die Pins erst, wenn die Canvas die Viewport-Höhe hat. Beim Erzeugen ist sie noch der geschlossene Streifen; die Vollbild-Polsterung passt dort nicht, der erste Fit landete auf der Welt. Der Frame wartet auf `idle` und wiederholt einen leeren Fit.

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
