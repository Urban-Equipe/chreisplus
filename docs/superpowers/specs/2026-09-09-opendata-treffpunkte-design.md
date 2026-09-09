# OpenData-Treffpunkte Zürich – Design

**Datum:** 2026-09-09  
**Status:** freigegeben

## 1. Ziel

Chreis+ bindet zwei Open-Data-Quellen der Stadt Zürich als Treffpunkte an:

- [POI öffentliche Spielplätze](https://data.stadt-zuerich.ch/dataset/geo_poi_oeffentliche_spielplaetze)
- [Quartiertreff](https://data.stadt-zuerich.ch/dataset/geo_quartiertreff)

Beide Quellen werden vollständig importiert. Das Quellattribut
`publish_internet` steuert nur die Veröffentlichung auf der städtischen
Website und hat für Chreis+ keine Filterwirkung.

Der Anschluss soll keine individuellen Python-Adapter je Datensatz erzeugen.
Stattdessen entstehen ein wiederverwendbarer GeoJSON-Adapter und eine
begrenzte, konfigurierbare ZIP-Medienanreicherung. Deren Generizität gilt nur
für den ausdrücklich definierten Vertrag aus Record-Schlüssel,
Pfad-Regel und Bildauswahl. Datensatzunterschiede bleiben in den
Quellenkonfigurationen.

## 2. Verifizierte Quelldaten

Beide Quellen sind als WFS abrufbar und liefern RFC-7946-ähnliche
GeoJSON-`FeatureCollection`s in WGS84. Jedes aktuelle Feature besitzt:

- ein Point-Geometry-Objekt mit Koordinaten in der Reihenfolge `[lon, lat]`,
- ein `properties`-Objekt,
- eine eindeutige `poi_id`,
- einen Namen.

Stand der Analyse vom 9. September 2026:

- Quartiertreff: 29 Features, davon 3 mit `publish_internet = "0"`
- Spielplätze: 188 Features, davon 11 mit `publish_internet = "0"`
- alle 217 Features haben eine Point-Geometrie und eine eindeutige `poi_id`
- 9 Spielplätze haben keine Adresse; Koordinaten und Titel bleiben vorhanden

Das separate Spielplatz-Fotoarchiv enthält 1'032 Bilder mit rund 105 MB
unkomprimierter Gesamtgrösse. Die erste Pfadkomponente entspricht einer
`poi_id`. 128 aktuelle Spielplätze besitzen einen passenden Bildordner,
60 besitzen keinen. Drei Archivordner gehören nicht mehr zum aktuellen
GeoJSON-Bestand und werden ignoriert.

Diese Zahlen dienen dem manuellen Live-Smoke-Test, nicht als dauerhaft feste
Testassertionen.

## 3. Nicht-Ziele

- kein individueller GeoJSON-Adapter für Quartiertreff oder Spielplätze
- kein Ausschluss anhand von `publish_internet`
- keine Bildergalerie; pro Spielplatz wird ein Titelbild übernommen
- kein Import aller 1'032 Fotos
- keine Behauptung, beliebig aufgebaute Medienarchive verarbeiten zu können
- keine Erweiterung der öffentlichen GeoJSON- oder ICS-Exporte um Kontakt-
  oder Volltextdaten
- keine erfundenen Übersetzungen, Urheberangaben oder Bedeutungen
  undokumentierter Codes

## 4. Architektur

### 4.1 GeoJSON-Adapter

Der Adaptertyp `geojson` wird neben den bestehenden Adaptertypen registriert.
Er lädt die konfigurierte URL über die vorhandene HTTP-Schicht und erwartet
eine `FeatureCollection`.

Für jedes Feature erzeugt er einen Adapter-Record aus:

- den unveränderten `properties`,
- einer reservierten GeoJSON-Metadatenstruktur mit Feature-ID,
  Geometrietyp, `lon` und `lat`.

Die reservierte Struktur verhindert Kollisionen mit Quellattributen. Die
Quellenkonfiguration kann daraus wie aus jedem anderen Adapter-Record mappen.
Der Adapter enthält keine Zürcher Feldnamen oder Kategorien.

Unterstützt werden in diesem Arbeitspaket Point-Features. Andere
Geometrietypen werden als Record-Problem gemeldet und liefern keine
Koordinaten. Ein falscher Top-Level-Typ, fehlendes `features`, ungültiges JSON
oder eine strukturell ungültige Feature-Liste lässt den Adapter klar
fehlschlagen.

### 4.2 Quellenkonfigurationen

Zwei YAML-Dateien unter `instance-zuerich/quellen/` konfigurieren:

- die technische WFS-GetFeature-URL mit `outputFormat=geojson` und
  `srsName=EPSG:4326`,
- die menschenlesbare Open-Data-Datensatzseite,
- `poi_id` als externe Identität,
- Feldmapping,
- Kategorie und Organisation,
- Zürcher Koordinatengrenzen,
- CC0 als Lizenz.

Technische Abruf-URL und öffentliche Quellenseite werden getrennt gespeichert.
Der Adapter verwendet die Abruf-URL; das kanonische `source_url` und sichtbare
Quellenlinks verwenden die Datensatzseite.

Die Quartiertreffs erhalten die Kategorie `treffen`, die Spielplätze
`spielen`. Beide Quellen importieren unabhängig vom Wert von
`publish_internet` sämtliche gültigen Features.

### 4.3 Begrenzte ZIP-Medienanreicherung

Eine optionale Medienkonfiguration ergänzt eine Quelle auf YAML-Ebene um ein
ZIP-Archiv. Sie ist adapterunabhängig: jeder Quellentyp darf `media` deklarieren,
nicht nur `geojson`. Sie enthält mindestens:

- Archiv-URL,
- Pfad oder Feld des Join-Schlüssels im Adapter-Record,
- regulären Ausdruck mit benannter Capture-Gruppe `key` zum Extrahieren
  desselben Schlüssels aus vollständigen Archivpfaden,
- Auswahlgrenze pro Record,
- Zielherkunft und Quellen-URL.

Für die Spielplätze wird der Join-Schlüssel aus dem ersten Pfadsegment
`sp…/` extrahiert und mit `poi_id` verbunden. Gültige Dateien werden natürlich
sortiert; genau die erste Datei je Spielplatz wird gewählt. Ein Treffpunkt
ohne passendes Bild bleibt gültig. Archivschlüssel ohne aktuellen Record
werden ignoriert und im Laufbericht gezählt.

Lokale Dateinamen sind stabil über mehrere Bilder je Record hinweg: Der erste
20-stellige SHA-256-Präfix aus Join-Schlüssel, `\0` und normalisiertem
Archivpfad plus kanonischer Endung (`.jpg`, `.png`, `.webp`) identifiziert die
Datei. Ein neu eingefügtes, natürlich früheres Bild benennt bestehende Dateien
nicht um. Bei gleicher natürlicher Sortierung entscheidet der exakte
Archivpfad. Der kanonische Record erhält:

- lokales `bild_url`,
- die ZIP-Ressource als `bild_quelle_url`,
- `bild_herkunft: open_data`.

`bild_urheber` bleibt weg: Die Normalisierung nimmt Felder ohne
verwendbaren Wert nicht ins kanonische JSON auf.

Die Paketlizenz ist CC0 und gilt für die Datensatzressourcen. Es wird kein
abweichender Urheber erfunden.

Der Vertrag wird zusätzlich gegen einen synthetischen zweiten Archivaufbau
getestet. Dort liegt der Join-Schlüssel nicht auf der ersten Ebene und
entspricht einem Record-Namen:

```yaml
record_key: name
path_regex: "^bilder/orte/(?P<key>[^/]+)/originale/.+$"
limit: 3
```

Damit werden sowohl Ordner nach Namen als auch mehrere Bilder auf einer
tieferen Ebene abgedeckt. Der Vergleich des extrahierten Schlüssels ist exakt;
eine Normalisierung unscharfer Namen oder eine inhaltliche Bilderkennung ist
nicht Teil des Vertrags. Benötigt eine künftige Quelle solche Semantik, wird
die Abstraktion erst anhand dieses realen zweiten Falls erweitert oder die
Anreicherung ausdrücklich datensatzgebunden umgesetzt.

### 4.4 Atomare Medienaktualisierung

Download, ZIP-Prüfung, Zuordnung und ausgewählte Dateien werden zunächst in
einem temporären Quellenverzeichnis vorbereitet. Ist die Verarbeitung
erfolgreich, ersetzt dieses Verzeichnis nach den Quellen-Guards den bisherigen
Bildbestand der Quelle.

Die Medienanreicherung ist für den GeoJSON-Import nicht verbindlich. Ist das
Archiv nicht abrufbar, beschädigt oder sicherheitswidrig, läuft der
Treffpunkt-Import weiter und meldet eine Warnung. Der bisherige Bildbestand
und dessen Referenzen werden in diesem Fall für weiterhin vorhandene
externen IDs übernommen und über denselben Mapping- und Validierungspfad
wie frische Bilder injiziert. Neue Treffpunkte werden ohne Bild importiert.
Ein erfolgreicher späterer Lauf ergänzt sie.

Der Archiv-Download läuft in einem separaten 60-Sekunden-Budget, unabhängig
vom Adapter-Timeout. Der Quellenbericht trägt bei konfigurierter Medienanreicherung
`media.status` mit `updated` (Plan veröffentlicht oder Dry-Run geplant),
`preserved` (Archivlauf fehlgeschlagen, Bestand für beobachtete IDs behalten,
oder ein Zero-Selection-Hold den Bestand behielt) oder `none` (keine
Medienänderung). Zähler `matched`, `selected`, `missing`, `orphaned` und
`invalid` sind nur bei `updated` oder bei einem Zero-Selection-Preserve-Hold
von null verschieden; verworfene Pläne, Archivfehler und der gewöhnliche
Zero-Record-Hold melden überall null.

`missing` zählt Records ohne verwendbaren Join-Schlüssel plus eindeutige
verwendbare Schlüssel ohne ausgewähltes Bild.

Stabile Dateinamen und Inhaltsvergleiche vermeiden Änderungen an
unveränderten Binärdateien. Nach einem erfolgreichen Lauf verschwinden Bilder
von entfernten Spielplätzen zusammen mit dem alten Quellen-Bildbestand.

## 5. Kanonisches Datenmodell

Das Treffpunkt-Schema erhält allgemeine optionale Felder:

- `kontakt`
- `oeffnungszeiten`
- `merkmale`

`kontakt` enthält optional Website, E-Mail und eine Liste von Telefonnummern.
`oeffnungszeiten` ist eine Liste benannter Zeitpläne, jeweils mit
lokalisierter Bezeichnung und optionalen Wochentagen. So werden
quellenspezifische Bereiche wie «Gebäude» und «Schalter» nicht zu
Core-Feldnamen.

`merkmale` ist eine Liste beschrifteter Angaben mit:

- allgemeiner Gruppe `ausstattung`, `zielgruppe`, `zugaenglichkeit` oder
  `hinweis`,
- einer lokalisierten Bezeichnung,
- einem oder mehreren Textwerten.

Dadurch werden Quellattribute nicht zu dauerhaften Core-Feldnamen.
`geraete`, `elemente`, `besonderes`, `hindernisfreiheit` und
`behindertenparkplatz` existieren nur in der Zürcher Quellenkonfiguration.
Andere Städte können eigene Quellattribute auf dieselben allgemeinen Gruppen
mappen oder sie ignorieren. Bestehende Treffpunkte bleiben ohne Änderungen
gültig.

Das gemeinsame Mapping übernimmt aus beiden Datensätzen:

- `poi_id` als `external_id`,
- `name` als `titel`,
- `adresse`,
- GeoJSON-Koordinaten,
- `www`, `mail`, `tel` und `tel2`.

Quartiertreff-spezifische Konfiguration mappt:

- `bemerkung` als bereinigte Beschreibung,
- Gebäude- und Schalteröffnungszeiten als zwei benannte Zeitpläne,
- `hindernisfreiheit` und `behindertenparkplatz` als beschriftete Merkmale
  der Gruppe `zugaenglichkeit`,
- `infrastruktur` als Merkmal der Gruppe `ausstattung`.

Spielplatz-spezifische Konfiguration mappt:

- `eignung` als Merkmal der Gruppe `zielgruppe`,
- `geraete`, `elemente` und `besonderes` als getrennt beschriftete Merkmale,
- `infrastruk` und `infrastruktur` unter einer Bezeichnung «Infrastruktur»
  (im aktuellen Bestand ist `infrastruk` leer, `infrastruktur` teilweise
  gefüllt),
- `typ`, `zvv_label` und `zvv_link` als weitere Merkmale,
- das angereicherte Titelbild.

`behindertenparkplatz` ist im aktuellen Spielplatzbestand durchgehend leer und
wird nicht gemappt. Verkettete Doppeltitel in `name` werden vor Slug-Bildung
zusammengefaltet. Adressen nutzen `coalesce`/`join` über Strasse, PLZ und Ort.

Die Quellenkonfigurationen verwenden rekursive Mapping-Ausdrücke mit
`coalesce`, `join`, `lookup`, `list`, `object`, `const`, verschachtelten
Transform-Ketten (z. B. `html_text`, `drop_null_segments`) und
ausdruckswertigen `when`-Zweigen, die dieselben Ausdrücke wie die Zielwerte
wiederholen.

Die Mapping-Pipeline normalisiert leere Werte und bekannte technische
Platzhalter wie `NULL`, `;NULL` und `n.a.` zu `null`. HTML-Zeilenumbrüche in
Bemerkungen werden in Textzeilen umgewandelt; übrige Tags werden entfernt.
Diese Bereinigungen sind generische Mapping-Operationen und nicht in einem
Zürich-Adapter fest verdrahtet.

Undokumentierte codierte Werte, insbesondere bei `hindernisfreiheit`, werden
verlustfrei gespeichert. Eine Bedeutung wird erst mit einer belastbaren
Codeliste modelliert.

## 6. Darstellung

Die Treffpunkt-Detailseite zeigt das lokale Titelbild im vorhandenen Hero.
Eine Galerie ist nicht Teil dieses Arbeitspakets.

Unter den Kerndaten erscheinen bedingt sichtbare Abschnitte:

- **Kontakt:** Website, E-Mail und Telefonnummern
- **Öffnungszeiten:** Gebäude und Schalter getrennt; leere Tage ausgeblendet
- **Zugänglichkeit:** Merkmale dieser allgemeinen Gruppe
- **Ausstattung und Angebote:** Merkmale der Gruppen `ausstattung`,
  `zielgruppe` und `hinweis` mit ihren quellenspezifischen Bezeichnungen

E-Mail und Telefonnummern werden als `mailto:` beziehungsweise `tel:`
verlinkt. Externe Links erhalten verständliche Linktexte. Strukturierte
Felder werden nicht zusätzlich in die Kurzbeschreibung kopiert.

Listen und Karten bleiben kompakt und verwenden nur ihr bisheriges
Informationsmodell plus das bereits unterstützte Titelbild.

Der Astro-Build synchronisiert `{instance}/data/bilder/` nach
`public/bilder/` und kopiert die Dateien in `dist/client/bilder/`.
`entityMediaUrl` akzeptiert nur kanonische Pfade unter `/bilder/` und lehnt
Traversals sowie unsichere Whitespace-Zeichen ab; abgelehnte Pfade fallen auf
den Typ-Fallback zurück. Externe Links in Kontakt und Merkmalen werden auf
sichere `http(s):`, `mailto:` und `tel:`-Ziele normalisiert.

JSON-LD übernimmt standardisierte `Place`-Eigenschaften wie URL, Telefon und
E-Mail. Quellspezifische Rohcodes ohne passende Schema.org-Semantik werden
nicht ausgegeben.

Die bestehenden offenen GeoJSON- und ICS-Exporte bleiben in Umfang,
Lizenzgrenze und Volltextausschluss unverändert.

## 7. Fehlerbehandlung und Sicherheit

Beide Quellen konfigurieren `geo.required: true` und Zürcher Grenzen.
Einzelne unbrauchbare Geometrien werden als Record-Probleme sichtbar. Löst
eine nicht leere Quelle keine einzige gültige Koordinate auf, bricht der
Quellen-Guard vor jedem Upsert ab.

Für ZIP-Archive gelten folgende Grenzen:

- keine absoluten Pfade,
- keine `..`-Segmente oder Pfadtraversierung,
- nur `ZIP_STORED` und `ZIP_DEFLATED`; verschlüsselte Einträge oder andere
  Kompressionsverfahren machen das Archiv unbrauchbar,
- keine doppelten normalisierten Archivpfade,
- nur anhand Inhalt und Endung validierte JPEG-, PNG- oder WebP-Dateien
  (`.jpg`/`.jpeg` werden zu `.jpg` kanonisiert),
- Obergrenzen für Anzahl, einzelne Dateigrösse und entpackte Gesamtgrösse,
- keine vollständige Extraktion des Archivs auf die Platte.

Pfadregex-Treffer mit ungültiger Endung oder Signatur zählen als `invalid`,
blockieren aber nicht den gesamten Lauf. Liefert ein passender Ordner keinen
gültigen Kandidaten, bleibt der Treffpunkt ohne Bild und der Fall wird als
`missing` gezählt. Ein strukturell ungültiges oder sicherheitswidriges Archiv
verwirft den gesamten vorbereiteten Medienlauf, erhält den bisherigen
Bildbestand und blockiert den GeoJSON-Import nicht.

## 8. Tests und Abnahme

Automatisierte Tests verwenden ausschliesslich kleine lokale Fixtures und
decken ab:

1. `FeatureCollection`-Parsing und Point-Normalisierung
2. Koordinatenreihenfolge `[lon, lat]`
3. Fehler bei ungültigem Top-Level, Features und Geometrien
4. beide Quellenmappings und alle Kategorien
5. keine Filterwirkung von `publish_internet`
6. Platzhalter- und HTML-Bereinigung
7. ZIP-Join über externe Identität
8. zweiter Archivaufbau mit Namensschlüssel, tiefer Ebene und `limit: 3`
9. natürliche und deterministische Auswahl des ersten Bildes
10. fehlende und verwaiste Bildordner
11. Pfadtraversierung, Dateitypen und ZIP-Grössenlimits
12. fortgesetzter Geoimport und erhaltener Bildbestand beim Medienfehler
13. generisches `merkmale`-Schema ohne Zürcher Core-Feldnamen
14. Detailabschnitte, sichere Links und ausgeblendete Leerwerte
15. JSON-LD-Erweiterungen
16. bestehende Listen-, Karten-, Export-, Build- und Accessibility-Gates

CI greift nicht auf externe Zürcher Dienste zu.

Ein manueller Live-Smoke-Test führt beide Quellen in einer temporären
Instanz aus. Er prüft einen nicht leeren Bestand, eindeutige externe IDs,
plausible Zürcher Koordinaten, beide Kategorien und mindestens ein korrekt
zugeordnetes lokales Spielplatzbild. Die am Analysetag beobachteten Zahlen
29, 188 und 128 werden protokolliert, aber wegen laufender Nachführung nicht
als dauerhafte Exaktwerte festgeschrieben.

## 9. Abnahmekriterien

- Beide Datensätze laufen über denselben GeoJSON-Adapter.
- Es existiert kein Zürich- oder datensatzspezifischer Python-Adapter.
- Alle gültigen Features werden unabhängig von `publish_internet` importiert.
- Sämtliche vereinbarten relevanten Felder werden strukturiert gespeichert.
- Pro Spielplatz wird höchstens ein aktuelles, lokal ausgeliefertes Titelbild
  übernommen.
- Ein fehlendes Bild ist kein Record-Fehler.
- Ein Medienfehler blockiert den GeoJSON-Import nicht und verändert keinen
  bestehenden Bildbestand.
- Zürcher Katalogattribute werden über das allgemeine `merkmale`-Modell
  abgebildet und nicht als eigene Core-Felder eingeführt.
- Detailseiten zeigen vorhandene Zusatzangaben zugänglich und ohne
  Platzhalterwerte.
- CI bleibt vollständig fixture-basiert und alle bestehenden Gates bleiben
  grün.
