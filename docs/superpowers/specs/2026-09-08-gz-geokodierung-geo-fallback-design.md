# GZ-Quellkoordinaten und Treffpunkt-Geo-Fallback

**Datum:** 2026-09-08
**Status:** akzeptiertes Design
**Scope:** GZ-Treffpunkte mit publizierten Koordinaten ergänzen; Quartier-ICS am verknüpften Treffpunkt auflösen

## 1. Ziel und Abgrenzung

Diese Änderung schließt die Geo-Datenlücke der 17 Treffpunkte der Zürcher
Gemeinschaftszentren (GZ). Nach einem erfolgreichen Lauf besitzen alle von GZ
mit gültigen Markern publizierten Treffpunkte finite WGS84-Koordinaten. Die
bestehende Block-1-Transformation berechnet daraus `quartier`, `kreis` und
`ausserhalb_perimeter`.

Zusätzlich übernimmt der Quartier-ICS-Export die bereits in Filter und Karte
verwendete Treffpunkt-Verknüpfung. Geo-Felder werden nicht auf Aktivitäten
kopiert.

Nicht Teil dieser Änderung sind:

- ein allgemeiner Adress-Geocoder;
- GZ-Detailanreicherung jenseits der Geo-Felder;
- Karten-, Filter- oder Datenmodell-Redesigns;
- Ingest-seitige Denormalisierung auf Aktivitäten oder Ressourcen;
- Fuzzy Matching von Namen oder Adressen.

Shared Core darf `instance-zuerich` und die Source-ID
`gz-zh-standorte` weder importieren noch hartcodieren.

## 2. Verbindliche bestehende Verträge

- Treffpunkt-IDs bleiben `tp_gz-<slug>`.
- Aktivitäten verweisen bereits über `treffpunkt_id` auf dieselben IDs.
- `assign_quartier(lat, lon, geojson)` bleibt die einzige
  Point-in-Polygon-Implementierung.
- Eigene Geo-Werte eines Datensatzes gewinnen immer vor einem
  Treffpunkt-Fallback.
- `entityQuartier` und `resolveMapPin` behalten ihr bisheriges Verhalten.
- Runtime-HTTP nutzt ausschließlich die bestehende HTTP-Policy mit Robots,
  Retries, Rate-Limit, Timeout und kontaktfähigem User-Agent.
- CI und Tests führen keine Netzwerkzugriffe aus.

## 3. Live-Recherche und Datenquelle

Am 2026-09-08 wurden die öffentlichen GZ-Seiten untersucht.

### 3.1 Listen- und Detailseiten

`https://gz-zh.ch/standorte/liste/` publiziert die 17 GZ-Standorte mit stabilen
`/gz-…/`-Links und Adressen, aber ohne Koordinaten. Repräsentative Detailseiten
enthalten weder `GeoCoordinates` im JSON-LD noch Koordinaten in
`data-*`-Attributen oder Kartenlinks.

### 3.2 Autoritative Kartenansicht

`https://gz-zh.ch/standorte/` publiziert serverseitig 18 versteckte
Kartenmarker: die Geschäftsstelle und 17 GZ-Standorte. Jeder Marker enthält:

- einen stabilen Link wie `/gz-affoltern/`;
- `data-lat`;
- `data-lng`.

Das GZ-Theme erzeugt seine Google-Maps-Marker direkt aus
`.marker[data-lat]`; es findet kein clientseitiges Address-Geocoding statt.
Beispiele:

- GZ Affoltern: `47.4245125`, `8.510871899999984`;
- GZ Oerlikon: `47.4078169`, `8.545733700000028`;
- GZ Leimbach: `47.32626760000001`, `8.514247800000021`;
- GZ Witikon: `47.3600097`, `8.594199300000014`.

Damit sind die von GZ selbst publizierten WGS84-Marker die bevorzugte Quelle.
Ein externer Geocoder, Geocoder-Cache sowie dessen Lizenz-, Quota- und
Attributionsregeln sind für diesen Slice unnötig.

## 4. Architektur

### 4.1 Generische Crawl-Ergänzung

Der Crawl-Source-Vertrag erhält optional `enrichments`, eine Liste
deklarativer Ergänzungsseiten. Ein Eintrag enthält:

```yaml
enrichments:
  - url: https://gz-zh.ch/standorte/
    item_selector: "#map .marker[data-lat][data-lng]"
    selectors:
      url: a::attr(href)
      lat: ::attr(data-lat)
      lon: ::attr(data-lng)
    join:
      primary: url
      enrichment: url
    fields: [lat, lon]
    required: true
```

Der vorhandene Crawl-Adapter:

1. extrahiert die Primärseite unverändert;
2. lädt jede Ergänzungsseite über `get_payload` und dieselbe HTTP-Konfiguration;
3. löst URL-Attribute weiterhin mit `urljoin` gegen die jeweilige Seite auf;
4. indexiert Ergänzungszeilen nach dem konfigurierten Join-Key;
5. verbindet per exakter String-Gleichheit der aufgelösten URLs;
6. übernimmt nur die in `fields` erlaubten Werte und nur, wenn der Primärwert
   fehlt.

Es gibt kein Fuzzy Matching. Mehrere Ergänzungszeilen mit demselben Join-Key
sind mehrdeutig und werden nicht willkürlich ausgewählt. Nicht referenzierte
Ergänzungszeilen, hier die Geschäftsstelle, werden ignoriert.

Ein vorhandener Primärwert gewinnt. Ein abweichender Ergänzungswert erzeugt
eine Warnung, überschreibt den Primärwert aber nicht.

### 4.2 Adapter- und Transformationsausgaben

Nicht-fatale datensatzbezogene Probleme müssen den Runner erreichen, ohne den
Datensatz zu verwerfen. Dafür erhalten Adapter- und Transformationsgrenzen
schmale strukturierte Outcomes:

- Adapter-Batch: Datensätze plus datensatzbezogene Issues;
- Transformations-Outcome: validiertes Dokument plus datensatzbezogene Issues;
- bestehende fatale Adapter-Ausnahmen und `TransformError` bleiben fatal für
  die jeweilige bisherige Ebene.

Andere Adapter werden an der Registry-Grenze ohne Verhaltensänderung in einen
leeren-Issue-Batch normalisiert. Issues besitzen mindestens `kind`,
`severity`, `external_id`, `fields` und `message`. Der Runner schreibt sie als
sichtbare Source-Alerts in den Run-Report.

### 4.3 Generische Geo-Quellenoption

Eine optionale `geo`-Konfiguration aktiviert für eine Source die
Koordinatenaufbereitung:

```yaml
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
```

Nach dem Mapping und vor `assign_quartier`:

1. werden numerische Strings deterministisch in `float` umgewandelt;
2. müssen `lat` und `lon` gemeinsam vorhanden sein;
3. müssen beide Werte finit und innerhalb der globalen WGS84-Grenzen liegen;
4. müssen beide Werte innerhalb der konfigurierten Source-Bounding-Box liegen.

Die Bounding-Box ist nur eine Plausibilitätsprüfung. Sie ersetzt weder die
Quartier-Polygone noch entscheidet sie über
`ausserhalb_perimeter`.

Bei fehlenden, nicht numerischen, nicht-finiten, unvollständigen oder
implausiblen Koordinaten wird das Paar vollständig auf `null` gesetzt und ein
unterscheidbares Warn-Issue erzeugt. Anschließend ruft die bestehende Pipeline
unverändert `assign_quartier` auf.

Die GZ-Source mappt anschließend:

```yaml
mapping:
  titel: name
  adresse: address
  lat: lat
  lon: lon
```

Titel und Adresse stammen weiter aus der Listenansicht; Koordinaten stammen aus
der GZ-Kartenansicht.

## 5. Fehler- und Aktualisierungssemantik

### 5.1 Fataler Ergänzungsabruf

Kann eine als `required` konfigurierte Ergänzungsseite nicht geladen,
grundsätzlich nicht geparst oder mit ihrem `item_selector` kein einziges Mal
extrahiert werden, schlägt die gesamte Source vor dem Upsert fehl. Bestehende
Canonical-Dateien bleiben dadurch unverändert. Ein temporärer Ausfall oder
Markup-Bruch der GZ-Karte darf nicht alle gespeicherten Koordinaten auf `null`
setzen.

Derselbe Totalausfall liegt vor, wenn die Ergänzungsseite zwar Zeilen liefert,
aber keine einzige davon einen nutzbaren Join-Key trägt, oder wenn der exakte
Join keinen einzigen Primärdatensatz trifft. Beides ist ein Markup- oder
Vertragsbruch der Ergänzungsseite und kein Datensatzproblem, deshalb schlägt
auch hier die gesamte Source vor jedem Upsert fehl. `required` ist damit eine
Aggregatprüfung und kein Pflichtflag einzelner Datensätze. Einzelne nicht
getroffene oder mehrdeutige Datensätze bleiben nicht-fatal (§5.2), und es gibt
bewusst keine Trefferquoten-Schwelle: nur der Totalausfall ist fatal.

### 5.2 Nicht-fatale Datensatzprobleme

Folgende Fälle schreiben den Primärdatensatz weiter, aber ohne Geo:

- kein Ergänzungsmatch (`geo_missing`);
- mehrdeutiger Ergänzungsmatch (`enrichment_ambiguous`);
- unvollständiges oder nicht numerisches Paar (`geo_invalid`);
- nicht-finite oder außerhalb WGS84 liegende Werte (`geo_invalid`);
- außerhalb der konfigurierten Zürich-Bounding-Box (`geo_implausible`).

Geschwisterdatensätze werden normal verarbeitet. Der Source-Status bleibt
`ok`, der Exit-Code bleibt für einen solchen Teilerfolg erfolgreich und jeder
Fall erscheint mit `external_id` im Report.

Für Sources mit `geo` enthält der Source-Report zusätzlich:

```json
{"geo": {"resolved": 17, "unresolved": 0}}
```

Der Live-Abnahmewert ist 17/0. Diese Zahl darf nicht durch erfundene,
manuell geratene oder unplausible Koordinaten erreicht werden.

### 5.3 Aggregatsemantik von `geo.required`

`geo.required` ist ebenfalls kein Pflichtflag einzelner Datensätze, sondern
eine Aggregatprüfung pro Source-Lauf:

- `true` und Totalausfall: Enthält ein nicht leerer Batch nach der
  Transformation mindestens einen ungelösten Datensatz, aber keinen einzigen
  gelösten, schlägt die Source fehl, bevor irgendein Upsert oder eine
  State-Änderung passiert. Bestehende Canonical-Koordinaten bleiben erhalten.
- `true` und Teilerfolg: Der Lauf bleibt `ok`. Ungelöste Datensätze werden mit
  Null-Geo, Warnung und Geo-Zählern geschrieben (§5.2).
- `false`: unverändert permissiv. Auch ein vollständig ungelöster Batch wird
  mit Null-Geo geschrieben.

Damit die Prüfung vor dem ersten Schreibvorgang greifen kann, transformiert
der Runner den ganzen Batch genau einmal in einen Puffer und schreibt erst
danach. Es gibt auch hier keine Trefferquoten-Schwelle.

### 5.4 Bestehende Store-Semantik

`manuell_bearbeitet: true`, `first_seen`, `last_seen`, Dry-Run,
idempotente Upserts und Löschungen behalten ihre vorhandene Semantik. Ein
manuell bearbeitetes Dokument wird nicht überschrieben.

## 6. Slice B: Quartier-ICS zur Exportzeit

Die Canonical-Aktivitäten bleiben unverändert. Es werden weder `quartier` und
`kreis` noch Koordinaten oder Adressen vom Treffpunkt kopiert.

Der bestehende Quartier-Resolver wird aus dem Filtermodul in ein gemeinsames
TypeScript-Modul verschoben. Seine Semantik:

1. Treffpunkt: eigenes gespeichertes `quartier`;
2. Aktivität mit eigenem `quartier`: eigener Wert gewinnt;
3. sonst exakte Auflösung von `treffpunkt_id` über den bestehenden
   `byId`-Index;
4. nur ein verknüpfter Treffpunkt darf sein gespeichertes `quartier` liefern;
5. fehlende, gelöschte oder typfalsche Referenz liefert `null`.

Filter und Quartier-ICS importieren denselben Resolver. `buildExports` erzeugt
einmal den ID-Index und schneidet jeden Quartierkalender anhand des effektiven
Quartiers. Die Karte behält ihren vorhandenen Koordinatenresolver.

Treffpunktänderungen wirken beim nächsten Web-Build automatisch. Es gibt keine
Source-Reihenfolge, keine Propagation und keine Stale-Denormalisierung zu
verwalten.

## 7. Tests

Die Umsetzung erfolgt testgetrieben.

### 7.1 Python

- Source-Schema und Loader akzeptieren valide `enrichments`- und
  `geo`-Konfigurationen und lehnen unbekannte/inkonsistente Formen ab.
- Crawl-Adapter verbindet Primär- und Ergänzungszeilen exakt über URLs.
- Primärwerte gewinnen vor Ergänzungswerten.
- Fehlende und doppelte Join-Keys erzeugen unterscheidbare Issues.
- Ein fataler Ergänzungsabruf verhindert alle Upserts.
- Ergänzungszeilen ohne nutzbaren Join-Key und ein Join ohne einen einzigen
  Primärtreffer verhindern bei `required: true` ebenfalls alle Upserts und
  lassen Daten und State byte-identisch.
- `geo.required: true` ohne einen einzigen gelösten Datensatz schlägt vor
  jedem Schreibvorgang fehl; ein gemischtes Ergebnis bleibt `ok` mit Zählern;
  `geo.required: false` schreibt einen vollständig ungelösten Batch weiterhin.
- Geo-Aufbereitung konvertiert numerische Strings und verwirft unvollständige,
  nicht-finite, WGS84-ungültige und Zürich-implausible Paare.
- Gültige Koordinaten durchlaufen den bestehenden `assign_quartier` und
  erhalten das erwartete Quartier und den erwarteten Kreis.
- Das Offline-GZ-E2E-Fixture enthält Listen- und Karten-HTML, schreibt
  verknüpfte Treffpunkte/Aktivitäten, meldet Geo-Zähler und bleibt über zwei
  unveränderte Läufe byte-identisch.
- Ein Teilfehler-Fixture beweist, dass der betroffene Treffpunkt mit Null-Geo
  und Warnung geschrieben wird, während Geschwister bestehen bleiben.

### 7.2 TypeScript

- Eigenes Aktivitäts-Quartier gewinnt vor dem Treffpunkt.
- Eine Aktivität ohne eigenes Quartier erbt für den Export das gespeicherte
  Treffpunkt-Quartier.
- Fehlende, gelöschte und typfalsche Referenzen liefern keinen Fallback.
- Eine Treffpunkt-Quartieränderung verändert den nächsten Quartier-ICS ohne
  Änderung der Canonical-Aktivität.
- Filtertests beweisen unverändertes Verhalten.
- Karten-/Featuretests beweisen weiterhin Treffpunkt-Koordinatenfallback und
  die Teilmengen-Invariante zur gefilterten Liste.

Alle Tests verwenden gespeicherte Fixtures oder Fakes; CI hat keinen
Netzwerkbedarf.

## 8. Live-Abnahme

Nach grünen fokussierten und relevanten vollständigen Test-Suites:

1. `instance-zuerich` mit `--force` beaufsichtigt ausführen;
2. Source-Status und Geo-Zähler 17/0 im Run-Report prüfen;
3. mehrere über Zürich verteilte GZ-Marker, mindestens Affoltern, Oerlikon,
   Leimbach und Witikon, gegen die öffentliche GZ-Karte prüfen;
4. gespeicherte `quartier`-/`kreis`-Werte stichprobenartig prüfen;
5. Web-App gegen `instance-zuerich` bauen;
6. repräsentative GZ-Aktivität über Quartierfilter und Karte prüfen;
7. prüfen, dass sie im richtigen Quartier-ICS enthalten ist;
8. Bugbot auf den Branch-Änderungen ausführen.

Generierte `instance-zuerich/data`, State-Dateien, Test-Resultate,
`.superpowers/`, `graphify-out/`, Caches und fremde Handovers werden weder
blind gelöscht noch gestaged oder committed.

## 9. Akzeptanzkriterien

1. Die 17 aktuell publizierten GZ-Marker werden ohne Adress-Geocoder aus der
   GZ-Kartenansicht bezogen.
2. Titel und Adressen bleiben aus der GZ-Listenansicht erhalten.
3. Join und Geo-Aufbereitung sind generische, source-konfigurierte
   Core-Funktionen ohne GZ-Branch.
4. Valide Koordinaten werden finite WGS84-Zahlen; `assign_quartier` berechnet
   daraus gespeicherte Quartier-/Kreiswerte.
5. Fehlende, mehrdeutige oder implausible Einzelwerte schreiben Null-Geo und
   einen sichtbaren datensatzbezogenen Report-Hinweis; Geschwister schreiben
   weiter.
6. Ein kompletter Ergänzungs- oder Geo-Ausfall verändert keine bestehenden
   Canonical-Daten: fehlgeschlagener Abruf, unbrauchbare Join-Keys, ein Join
   ohne Treffer und ein bei `geo.required: true` vollständig ungelöster Batch
   brechen die Source vor jedem Upsert ab.
7. Offline-Fixtures beweisen Idempotenz und identische Dry-Run-Bewertung.
8. Filter und Karte funktionieren weiterhin über ihre Treffpunkt-Fallbacks.
9. Quartier-ICS löst das effektive Quartier zur Exportzeit auf; eigene
   Aktivitätswerte gewinnen.
10. Canonical-Aktivitäten werden nicht mit Treffpunkt-Geo denormalisiert.
