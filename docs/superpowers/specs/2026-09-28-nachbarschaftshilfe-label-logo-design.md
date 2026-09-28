# Nachbarschaftshilfe: Label und Logo – Design

**Datum:** 2026-09-28
**Status:** freigegeben
**Vorgänger:** [2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md](./2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md)

## 1. Ziel

Die Quelle `stadt-zuerich-nachbarschaftshilfe` importiert die 16
Nachbarschaftshilfen der Stadt Zürich bereits als Treffpunkte. Im Live-WFS
steht die Abkürzung `NBH` im Namen. Dieser Slice schreibt sie im Titel aus
und gibt jedem dieser Treffpunkte dasselbe Logo als Bild.

Andere Treffpunkte bleiben ohne dieses Logo. Die Open-Data-Texte bleiben
`lizenz: cc0`.

## 2. Nicht-Ziele

- kein Ersetzen von `NBH` in Feldern ausser `titel`
- `properties.namenzus` bleibt ungemappt (`NBH Kreis 5` bei einem Feature)
- keine Änderung an Park, Jugendtreff, Spielplatz, Quartiertreff oder anderen Quellen
- keine UI-Änderung; Karten und Detailseiten nutzen das bestehende `bilder`-Feld
- kein neuer Bildtyp ausser PNG für dieses eine Logo
- keine Änderung der Kategorie `lernen`

Die Vorgänger-Spec schliesst eine `media`-Konfiguration für diese Quelle aus.
Dieser Slice hebt das nur für `stadt-zuerich-nachbarschaftshilfe` auf.

## 3. Titel

`titel` wird vom Pfad `properties.name` zu einem `replace`-Ausdruck:

```yaml
titel:
  replace: properties.name
  from: "NBH"
  to: "Nachbarschaftshilfe"
```

`replace` ist ein Mapping-Ausdruck wie die übrigen Ausdrücke. `from` und `to`
sind Strings. `from` ist nicht leer. Ein unbekannter Schlüssel im Ausdruck
bleibt ein Konfigurationsfehler.

Ersetzung:

- Nur Strings werden umgeschrieben. `null` und andere Typen gehen unverändert durch.
- Der Treffer ist die exakte Folge `NBH`, die weder von einem Unicode-Buchstaben noch von einer Ziffer berührt wird. Gross- und Kleinschreibung zählen.
- Jeder nicht überlappende Treffer wird ersetzt.
- `NBH Kreis 6` wird `Nachbarschaftshilfe Kreis 6`.
- `Förderverein NBH Zürich` wird `Förderverein Nachbarschaftshilfe Zürich`.
- `Verein Nachbarschaftshilfe Kreis 5` bleibt unverändert.
- `NBH NBH` wird `Nachbarschaftshilfe Nachbarschaftshilfe`.

Ein fehlender Name bleibt fehlend. Die Validierung lehnt den Datensatz dann ab, wie heute.

Ein bereits gespeicherter Treffpunkt behält beim erneuten Import `id` und `slug`. Ein erstmals geschriebener Treffpunkt bildet den Slug aus dem ausgeschriebenen Titel.

## 4. Logo

Die gelieferte PNG-Wort-Bild-Marke «Nachbarschaft Zürich» liegt bei

`instance-zuerich/quellen/assets/nachbarschaft-zuerich.png`.

Die Quelle erhält:

```yaml
bilder:
  path: _media.bilder
media:
  type: static_image
  file: assets/nachbarschaft-zuerich.png
  bild_herkunft: erlaubnis
```

`file` ist relativ zum Verzeichnis der YAML-Datei. Absolute Pfade und `..` sind ungültig und scheitern beim Laden der Quelle. Die Datei muss existieren, eine reguläre Datei sein und mit den PNG-Magic-Bytes beginnen. Fehlt sie, ist sie ein Verzeichnis, oder ist sie kein PNG, scheitert das Laden der Quelle vor Abruf und Upsert.

Beim Lauf wird die Datei einmal nach

`data/bilder/stadt-zuerich-nachbarschaftshilfe/nachbarschaft-zuerich.png`

kopiert. Jeder Datensatz dieser Quelle erhält genau dieses Bild:

```json
{
  "bild_url": "/bilder/stadt-zuerich-nachbarschaftshilfe/nachbarschaft-zuerich.png",
  "bild_quelle_url": null,
  "bild_herkunft": "erlaubnis",
  "bild_urheber": null
}
```

Der Medienbericht dieser Quelle ist `status: updated` mit `matched` und `selected` gleich der Anzahl Datensätze, und `missing`, `orphaned` und `invalid` gleich 0. Eine Lieferung ohne Datensätze veröffentlicht die Datei nicht und löscht ein bereits veröffentlichtes Logo nicht. Ein zweiter Lauf mit denselben Daten ändert `data/` nicht.

`lizenz` bleibt `cc0`. `bildrechte` wird `urheberrecht-vorbehalten`, weil das Logo nicht aus dem Open-Data-Satz stammt.

## 5. Tests

- Mapping: die drei Titel aus Abschnitt 3, plus ein Titel ohne Treffer und ein `null`-Name.
- Laden der Quelle: `media.type` ist `static_image`, `file` zeigt auf die PNG, `bild_herkunft` ist `erlaubnis`, `bildrechte` ist `urheberrecht-vorbehalten`. Eine fehlende Datei und ein Pfad mit `..` scheitern beim Laden.
- Fixture-Lauf: das Test-Instance kopiert `quellen/assets/nachbarschaft-zuerich.png` mit, damit der relative Pfad auflöst. Beide Nachbarschaftshilfe-Treffpunkte tragen das Logo. Ein Fixture-Name `NBH Wiedikon` steht im Dokument als `Nachbarschaftshilfe Wiedikon`. Park und Jugendtreff bleiben ohne `media`. Der zweite Lauf ist bytegleich.
