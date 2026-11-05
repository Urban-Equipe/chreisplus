# Handover — Karte-Auswahl

**Kanonical template.** Für neue Handovers `_vorlage.md` kopieren, nicht `TEMPLATE.md`.

Paste this into a **new** Cursor chat on repo `Urban-Equipe/chreisplus`, branch `fix/karte-auswahl-audit`.

**Abgrenzung:** Die Rasterkarte (Eintrags-Karte unter der Karte, `liste.css`) bleibt. Nicht mergen.

Auf `origin/design/karte-auswahl-chips` lag diese Datei noch nicht. Die Audit-Nachbesserung steht unten.

---

## 0. Warum das hier existiert

Die Pin-Karte und die Ort-Karte sind gebaut. Der Audit vom 2026-11-05 hat zehn Punkte nachgezogen (Chips, Marker, Beschreibung, Adresse, Vollbild-Kamera, gewählter Marker, Ort-Stapel, Steg, Platzierung, Mobil). `DESIGN.md` «Map selection» sagt jetzt «Built 2026-11-05».

## 1. Geprüfte Fakten (nicht aus dem Gedächtnis neu herleiten)

Geprüft 2026-11-05 auf `fix/karte-auswahl-audit`.

- `CHREISPLUS_INSTANCE=../../instance-zuerich npm run build` in `core/web` endete mit Exit 0 (Pagefind, 2645 Seiten).
- `npm test` danach: 1566 bestanden, 1 übersprungen.
- `npm run test:a11y` gegen die Zürich-Vorschau `http://127.0.0.1:4321`: 27 bestanden, 9 fehlgeschlagen. Sechs davon sind Beispiel-Stadt-URLs (`food`, Nullpunkt, Open Ping Pong, Gemeinschaftsküche, Mail-Abo), die in Zürich 404 sind. Der Fokus-Test der Filterleiste bricht ab, weil 60 Tabs die Leiste hinter der langen Treffpunkte-Liste nicht erreichen. Das Inventar in `test/a11y/inventory.ts` ist auf beispiel-stadt geschrieben.
- Screenshots der Zustände 17, 18, 19, 20, 22, 23 neben den Referenzen: `core/web/test-results/karte-auswahl-audit/` (nicht eingecheckt). Kreis 2, Vollbild. Die Ort-Karte zeigt FamilienTreff Entlisberg, «Butzenstrasse 49, 8038 Zürich», «11 Aktivitäten an diesem Ort» — die Referenz «66 Aktivitäten» / Bachstrasse ist der GZ-Wollishofen-Entwurf; in den gefilterten Kreis-2-Aktivitäten hängt dieser Stapel nicht am Treffpunkt.
- Ordner `Claude outputs/audit-2026-11-05-auswahl/` (live-01 … live-04) war im Workspace, unter `/home/ubuntu`, `/opt` und `/cursor` nicht vorhanden.
- Playwright `test/karte-vollbild.spec.ts`: 21 bestanden, darunter drei Kreis-2-Fits (Button, `?karte=voll`, `?karte=voll&auswahl=p1`) bei 1440×1600, Bearing 78, Pitch 45, Kreis im sichtbaren Bereich, `getZoom() > 13`.

## 2. Wo dieses Repo am ehesten bricht

- Der geschlossene Streifen rahmt weiter alle Pins, auch den bei 47.948° N. Das Vollbild lässt ihn draussen.
- Die beiden Versatz-Ringe eines Stapels ohne Treffpunkt liegen auf dem Ort. Ein Aktivitäten-Pin auf einer gemischten Karte ist um `[30, -22]` versetzt, die Ringe nicht.
- Ein Klick nur auf den Versatz-Ring öffnet die Ort-Karte nicht. Der vordere Kreis und ein Cluster am selben Ort tun es.
- Eine geteilte `auswahl=ort-…`-Adresse wählt den Cluster nur, wenn der gerenderte Schwerpunkt höchstens etwa 1e-6 Grad neben dem Pin liegt. Sonst ist der vordere Pin gewählt.

## 3. Abnahmekriterien

Die zehn Audit-Punkte und die zwei Nachzüge aus den Zürich-Screenshots sind committet. Draft-PR nach `main`, nicht mergen.

## 4. Offene Fragen

Keine an den Entwurf. Offen bleibt nur, was in Abschnitt 2 steht, plus der Beispiel-Stadt-Zuschnitt von `test:a11y`.

---

## Audit-Nachbesserung

| Punkt | Commit | Nachweis |
| --- | --- | --- |
| 1. Chips auf dem Bild | `b0ed15c` Place the pin-card chips on the photo | CSS-Test «places time and type chips on the photo with the chip face». Zeit oben links, Typ unten links, kein Rahmen, Abstand `0.15rem 0.4rem`, 12px. Schliessen bleibt 2.75rem, Paper, 2px Ink. |
| 1, Nachzug | `78d0b32` Show the activity time on the pin card | Die Kartenliste unter der Karte hat keine Zeitbox. `ensureActivityTime` schreibt das nächste Datum. Screenshot 22: «Di 1.12. 14:00–16:00» oben links. Test «adds the next date when the map card has no time box». |
| 2. Kein Quartier-Marker | `82f02eb` Drop the neighbourhood marker from the pin card | `decoratePinCard` entfernt den Marker-Link. why: «ships the fallback template with the classes of EntryCard.astro». Die Rasterkarte behält `marker-link`. |
| 3. Beschreibung, zwei Zeilen | `ab28b56` Clamp the pin-card description on a narrow screen | CSS-Test unter `63.999rem`, `line-clamp: 2` nur in `.karte-auswahl`. Screenshot 23 zeigt die Ellipse. |
| 4. Ort-Karte, Adresse | `c88257f` Show the place address on one line | Kopf ohne Marker-Link. Treffpunkt-Kopf bleibt «Bachstrasse 7, 8038 Zürich» (`karte-ort-karte.test.ts`). |
| 4, Nachzug | `6b391d1` Show a head-less place as a name and one address line | why: der Ein-Komma-Test «titles a head-less place…» bleibt. Drei Kommateile werden Name plus eine Adresszeile. Screenshot 19: «Butzenstrasse 49, 8038 Zürich». |
| 5. Vollbild-Kamera | `5550b11` Frame the fullscreen map on the filtered Kreis | `fullscreenFrameBounds`. Playwright: Kreis enthalten, `getZoom() > 13`, Bearing 78, Pitch 45. Der Pin bei 47.948° N bleibt draussen. |
| 6. Gewählter Marker | `241ccaa` Draw the selected marker with a primary ring | Radius 14, Strich 3, Primär-Ring Radius 21, `feature-state` `selected`, `promoteId: "id"`. |
| 6, Link | `def03e0` Select the stack marker opened from a link | `markerForOrtLink`, `queryStackCluster`. Eine fehlende Cluster-Ebene wird nicht abgefragt. |
| 7. Ort-Stapel | `f6f2e7e` Draw two offset rings behind a place stack | `circle-translate` `[4, -4]` und `[8, -8]`, gleiche Füllung, 2px Ink. `anzahl > 1`. |
| 8. Steg | `42749a2` Join the desktop pin card to its marker | Aussenkante Radius 21. Test: Stem trifft die Kartenkante. CSS 2px Ink. Screenshot 22 zeigt den Strich. |
| 9. Platzierung | `70b5d9e` Keep the pin card between the fade and the filter bar | Inset oben ist das Ende des Verlaufs: 246px ab 64rem, 262px darunter (`karte.css`, `transparent`). |
| 10. Mobil | `8975877` Hide the map controls while the mobile card is open | Unter 64rem sind «i» und «Karte verkleinern» weg, solange eine Karte offen ist. Screenshot 18 und 23. `placeAuswahl` schiebt den Marker in das Band; Test mit Inset 262. |
