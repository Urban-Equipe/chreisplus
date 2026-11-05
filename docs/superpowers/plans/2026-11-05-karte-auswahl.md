# Marker angeklickt: Pin-Karte und Ort-Stapel – Umsetzungsplan

> **Für Agents:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (empfohlen) oder superpowers:executing-plans. Schritte als Checkbox (`- [ ]`), nach jedem Task abhaken.

**Ziel:** Ein Klick auf einen Marker öffnet über der Karte dieselbe Eintrags-Karte wie im Raster darunter, schliessbar. Liegen mehrere Einträge am selben Ort, wird der Marker zum Ort-Stapel. Ein Klick darauf öffnet die Ort-Karte mit einer Liste der nächsten Termine.

**Ersetzt:**
- den MapLibre-Text-Popup in `karte-client.ts` (`new maplibregl.Popup()`, `popupEntries`)
- den Sprung zur Karte in der Liste (`pinClickAction` → `"card"`, `revealPinnedCard`)

**Spezifikation:** `DESIGN.md`, Abschnitt *Map selection (pin card and Ort-Stapel)*, dazu *Map markers*. Bei Widerspruch gilt DESIGN.md.

**Referenzbilder:** `docs/superpowers/specs/assets/2026-11-04-karte-filter/`

| Bild | Zeigt |
|---|---|
| `17-pin-karte-desktop.jpg` / `18-pin-karte-mobil.jpg` | Pin-Karte (Treffpunkt Muraltengut) |
| `19-ort-karte-desktop.jpg` / `20-ort-karte-mobil.jpg` | Ort-Karte (GZ Wollishofen, 66 Aktivitäten) |
| `21-marker-zustaende.jpg` | Einzelpin, ausgewählt, Cluster, Ort-Stapel, Stapel ausgewählt |

Die Zahlen und Termine in den Bildern stammen aus den Daten vom 5.11.2026.

## Globale Vorgaben

- **Branch:** `feat/karte-auswahl` (basiert auf `main` mit #208/#209). Ein Commit pro Task, englische Commit-Messages im Stil des Repos. Kein Push auf `main`, kein Force-Push.
- **In `core/web/` pro Task:** `npm run lint && npm run typecheck && npm test`. Am Ende jeder Welle: `CHREISPLUS_INSTANCE=../../instance-zuerich npm run build` und `npm run test:a11y`.
- Keine neue Runtime-Dependency. Nichts von fremden Hosts.
- Ohne JS ändert sich nichts: Die Karte ist dann nicht da, die Liste trägt alles.
- Bestehende Tests zu Popup und `revealPinnedCard` bewusst anpassen oder entfernen, mit einer «why»-Zeile im Commit.

## Wellen

| Welle | Tasks |
|---|---|
| 1 | T1 Daten an den Features · T2 Platzierung (reine Logik) |
| 2 | T3 Stapel und Auswahl auf der Karte · T4 Pin-Karte · T5 Ort-Karte |
| 3 | T6 Verhalten, URL, Fokus · T7 Aufräumen und Abnahme |

---

### T1: Daten an den Features

**Dateien:**
- `src/lib/karte/features.ts`
- Test `test/karte.test.ts` oder neu `test/karte-features-ort.test.ts`

**Vorgaben:**
- Jedes Feature bekommt `ort`: den Schlüssel des Orts. Das ist `treffpunkt_id`, falls vorhanden; sonst die auf 6 Nachkommastellen gerundeten Koordinaten (`"geo:8.535840,47.345040"`). Treffpunkte bekommen ihre eigene `id` als `ort`.
- Aktivitäten bekommen `wann`: das nächste Vorkommen ab `now` als `{ tag: "Do 5.11.", zeit: "09:30–11:30", start: ISO }`. Die Formatierung kommt aus derselben Quelle wie die Zeitbox der Agenda; eine bestehende Hilfsfunktion suchen und wiederverwenden.
- Neu: `ortKoepfe` als eigenes JSON neben den Features (nicht pro Feature), Schlüssel `ort` → `{ titel, adresse, quartier, href }`. Für `geo:`-Orte gibt es keinen Kopf.
- **Abnahme:**
  - [ ] Test: Für die Fixture bekommen zwei Aktivitäten am selben Treffpunkt denselben `ort`.
  - [ ] `wann` ist das nächste und nicht das erste Vorkommen.

### T2: Platzierung als reine Funktion

**Dateien:**
- neu: `src/lib/karte/auswahl-layout.ts`
- neu: `test/karte-auswahl-layout.test.ts`

**Schnittstelle:**

```ts
export function placeAuswahl(args: {
  marker: { x: number; y: number; r: number };
  card: { w: number; h: number };
  viewport: { w: number; h: number };
  insets: { top: number; bottom: number }; // Verlauf oben, Filterleiste unten
  wide: boolean;                            // ab 64rem
}): { mode: "anchored" | "docked"; side?: "right" | "left"; left: number; top: number; stem?: { x: number; w: number }; pan?: { dx: number; dy: number } };
```

**Werte laut DESIGN.md:**
- breit: rechts vom Marker, Steg 2px, auf den Marker zentriert, innerhalb der Insets eingeklemmt. Ist rechts weniger Platz als Karte plus 48px, links.
- schmal: angedockt 16px über der Filterleiste.
- `pan`, wenn die Karte den Marker verdecken würde oder der Marker im Verlauf liegt.

**Abnahme:**
- [ ] Tests für: rechts, links (Flip), oben eingeklemmt, schmal angedockt, Pan nötig.

### T3: Ort-Stapel und Auswahl auf der Karte

**Dateien:**
- `src/scripts/karte-client.ts`
- `src/lib/karte/pin-colors.ts` (Layer-Spezifikationen)
- Tests `test/karte-pin-colors.test.ts`, `test/karte.test.ts`

**Vorgaben:**
- Pro Typ werden Features mit gleichem `ort` vor dem Clustern zu **einem** Punkt zusammengefasst, mit `anzahl` und der Liste der IDs. Der Source bekommt `clusterProperties: { anzahl: ["+", ["get", "anzahl"]] }`.
- Cluster-Zahlen zeigen die Summe von `anzahl`, damit sich die Zählung nicht ändert.
- Ein Punkt mit `anzahl > 1` ist ein Ort-Stapel. Gezeichnet wird er als zwei zusätzliche `circle`-Layer darunter: gleiche Füllung, 2px Ink, `circle-translate` [4,−4] und [8,−8], `circle-translate-anchor: "viewport"`. Darüber der Kreis mit der Zahl. Grösse wie ein Cluster mit dieser Zahl.
- Auswahl über `feature-state` `selected`:
  - Der Punkt wird 28px gross mit 3px Ink-Ring.
  - Dazu ein Halo-Layer: Kreis 4px grösser, Füllung `theme.brand.primary`, unter dem Punkt.
  - Gilt für Einzelpin und Stapel.
- Ein Klick auf einen Cluster zoomt weiter hinein, wie heute. Ein Stapel zoomt nie, er öffnet die Ort-Karte (T5).

**Abnahme:**
- [ ] Tests der Layer-Spezifikationen (Stapel-Ringe, Halo, Summe in den Clustern).
- [ ] Im Build sind die 66 Aktivitäten des GZ Wollishofen ein Stapel mit 66.

### T4: Pin-Karte

**Dateien:**
- neu: `src/components/KartenAuswahl.astro` (Container und `<template>`s)
- `src/styles/karte.css` (oder neu `karte-auswahl.css`)
- `src/scripts/karte-client.ts` (Aufbau)

**Vorgaben:**
- Die Karte ist **dieselbe Eintrags-Karte**: Der Client klont das passende `li[data-entity-id] article` aus der Liste unter der Karte.
- Ist der Eintrag dort nicht vorhanden (Viewport-Filter blendet aus: Element ist `hidden`, aber im DOM), trotzdem klonen.
- Fehlt er ganz, wird aus einem `<template>` mit den Feature-Daten gebaut.
- Dazu kommen der Typ-Chip oben links auf dem Bild (Chip-Gesicht) und der Schliessen-Knopf oben rechts (2.75rem, Paper, 2px Ink, `aria-label="Karte schliessen"`). Die Zeitbox der Aktivitäten rückt darunter.
- Breite: 340px breit; schmal volle Breite minus 32px. Platzierung über `placeAuswahl` (T2). Auf breiten Screens zeichnet der Steg die Verbindung zum Marker.
- `role="dialog"`, `aria-labelledby` = Titel. Keine Fokusfalle (nicht-modal).

**Abnahme:**
- [ ] Bildvergleich mit `17`/`18`.
- [ ] Die Pin-Karte ist im DOM identisch mit der Rasterkarte, bis auf Chip und Knopf (Test über die Klassen).

### T5: Ort-Karte

**Dateien:**
- `src/components/KartenAuswahl.astro` (Template)
- Styles
- `src/scripts/karte-client.ts`

**Vorgaben:**
- **Kopf:** Titel, Adresse und Quartier-Marker aus `ortKoepfe`, dann «N Aktivitäten an diesem Ort». Bei gemischten Typen ist der Treffpunkt der Kopf. Ohne Kopf (geo:-Ort) wird der Ortsname durch die Adresse des ersten Eintrags ersetzt, sonst «Gleicher Ort».
- **Liste:** Zeilen aus den Features des Stapels, nach `wann.start` sortiert:
  - Spalte 6.25rem mit `wann.tag` (Black) und `wann.zeit` (Regular)
  - Titel Black 1rem versal
  - kleiner Pfeil
  - Mindesthöhe 56px, Hairline 22%, Hover und Fokus mit Fläche primary-light
- Die Liste scrollt in der Karte, unten ein Paper-Verlauf. Treffpunkte im Stapel ohne `wann` stehen am Ende, ohne Datumsspalte.
- **Fuss:** primärer Knopf «Alle N im <Ort>» → `href` des Treffpunkts. Ohne Treffpunkt führt er zur gefilterten Liste mit Quartier.
- **Masse:** breit 400px und höchstens 520px hoch; schmal höchstens 400px hoch.

**Abnahme:**
- [ ] Bildvergleich mit `19`/`20`.
- [ ] Test: Die Sortierung und der Fuss-Link stimmen.

### T6: Verhalten, URL und Fokus

**Dateien:**
- `src/scripts/karte-client.ts`
- `src/scripts/karte-vollbild.ts`
- Tests (Playwright `test/karte-auswahl.spec.ts`, Unit für `pinClickAction`)

**Vorgaben:**
- `pinClickAction`:
  - Im geschlossenen Streifen oder Hero öffnet ein Tipp auf Pin oder Stapel das Vollbild **mit** der Auswahl.
  - Im Vollbild: Pin → Pin-Karte, Stapel → Ort-Karte, Cluster → hineinzoomen.
- URL: `?karte=voll&auswahl=<id>` bzw. `&auswahl=ort-<ort>`, per `pushState`.
- Ein direkter Aufruf mit `auswahl` öffnet das Vollbild mit der Karte und dem Marker im Blick.
- Back schliesst zuerst die Karte, dann das Vollbild.
- Schliessen per Knopf, Escape, Klick auf leere Karte (`map.on("click")` ohne Feature-Treffer) oder Wischen nach unten (schmal, ab 60px Weg).
- Ein anderer Marker ersetzt die Karte.
- Kamera: `easeTo` mit dem `pan` aus `placeAuswahl`; bei reduced motion `jumpTo`.
- Fokus:
  - Beim Öffnen auf den Titel-Link (Pin-Karte) bzw. die erste Zeile (Ort-Karte).
  - Nach dem Schliessen auf den Karten-Container.
- Eine `aria-live="polite"`-Zeile meldet «Muraltengut, Treffpunkt» bzw. «GZ Wollishofen, 66 Aktivitäten».

**Abnahme:**
- [ ] Playwright: Tipp im Streifen öffnet Vollbild mit Karte; Escape, ×, Klick daneben und Back schliessen; Fokus wie beschrieben; die URL mit `auswahl` öffnet direkt.
- [ ] axe sauber mit offener Karte.

### T7: Aufräumen und Abnahme

- [ ] `new maplibregl.Popup()`, `popupEntries` und `revealPinnedCard`/`dismissPinnedCard` entfernen, sofern nichts anderes sie nutzt (`rg`). Den Locator auf Detailseiten nicht ändern.
- [ ] `test/a11y/inventory.ts`: Vollbild mit `auswahl` (Pin und Stapel) aufnehmen.
- [ ] Screenshots der Zustände `17`–`21` nach `test-results/karte-auswahl/`, neben die Referenzen gelegt; Abweichungen beheben oder begründen.
- [ ] `DESIGN.md`: in *Map selection* «Not built yet» durch «Built YYYY-MM-DD» ersetzen, Abweichungen festhalten.
- [ ] Übergabe `docs/superpowers/handovers/2026-11-05-karte-auswahl.md` nach `_vorlage.md`.
- [ ] Pushen, Draft-PR nach `main` öffnen (falls `gh` verfügbar), nicht mergen.
