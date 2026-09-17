# GZ-Aktivitäten: Detailbild importieren

**Datum:** 2026-09-17
**Status:** zur Prüfung
**Vorgänger:**
[2026-09-15-gz-zh-follow-beschreibung-design.md](./2026-09-15-gz-zh-follow-beschreibung-design.md),
[2026-09-16-crawl-follow-incremental-timeout-design.md](./2026-09-16-crawl-follow-incremental-timeout-design.md),
[2026-09-09-opendata-treffpunkte-design.md](./2026-09-09-opendata-treffpunkte-design.md),
[2026-08-29-crawl-adapter-design.md](./2026-08-29-crawl-adapter-design.md)

**Amends:** Follow-Beschreibung §2 (Nicht-Ziel «keine Bilder») und §11
Follow-up «Bildrechte der Detailseiten»; Crawl-Adapter-Nicht-Ziel «Image
downloading»; GZ-Quellen-Nicht-Ziel «Image download»; `quelle.json` `media`
(nur ZIP); Incremental-Follow-State (pro Zeile `selectors_hash`).

## 1. Ziel

Jede GZ-Aktivität übernimmt **ein** Bild von ihrer Angebots-Detailseite — das
grössere `img.lozad` (`data-src`, typisch 1190×1190), nicht das
Listing-Thumbnail. Die Datei liegt lokal unter `data/bilder/gz-zh/`, damit
Karten und Detail sie über `/bilder/` zeigen.

`bild_herkunft` ist `quelle`. Quellen-`bildrechte` wechselt von `keine` auf
`urheberrecht-vorbehalten` (gleiche Vorbehaltsstufe wie `lizenz`).

Der Crawl-Adapter bleibt generisch: Follow extrahiert nur die Bild-URL.
Herunterladen, Staging und Idempotenz sind ein neuer `media.type:
http_images`-Pfad im Runner, analog ZIP-Medien.

## 2. Nicht-Ziele

- kein Import auf `gz-zh-standorte`
- keine Galerie, kein Listing-Thumbnail, kein Hotlink in der UI
- kein Download im Crawl-Adapter; Crawl schreibt weiterhin keine Dateien
- kein Parallel-Fetch, kein zweites Rate-Limit, kein ETag/304
- kein `core/web/`-Umbau (`entityMediaUrl` bleibt lokal `/bilder/`)
- kein `data-id`, keine KI-Kurzfassung
- kein Live-Fetch von `gz-zh.ch` in CI
- `beispiel-stadt` bleibt ohne `http_images`

## 3. Warum nicht ZIP und nicht Hotlink

GZ liefert kein Foto-Archiv. Die URL steht erst auf der Detailseite, die
Follow bereits holt. `entityMediaUrl` lehnt `https:` ab; ohne lokale Kopie
bleiben Karten leer. ZIP-`media` verlangt `url` / `path_regex` / Archive
limits — unpassend für eine URL pro Record.

## 4. Architektur

```
listing / wordpress_ajax
  → enrichments
  → follow (incremental skip)
       detail: .partial::html
       image:  img.lozad::attr(data-src)
  → http_images: GET record.image nur wenn noch nicht lokal
  → mapping.bilder ← _media.bilder
  → Skip: beschreibung aus der Entity-Datei übernehmen
  → upsert
```

| Einheit | Tut | Hängt an |
|---|---|---|
| `_extract_field` | `data-src` urljoinen wie `src` | `adapters/crawl.py` |
| Runner + fingerprints | Skip nur bei gleichem Listing-Fingerprint **und** `selectors_hash` | `state/follow_fingerprints.json` |
| `MediaConfig` | Union `zip_images` \| `http_images` | `quelle.json`, loader, models |
| `prepare_http_images` | GET / reuse / stage, `bilder`-Dicts | `http.py`, `PreparedMedia` |
| `gz-zh.yml` | Follow-Selector, mapping, media, `bildrechte` | `instance-zuerich/quellen/` |

Shared Core importiert `instance-zuerich` nicht und hardcodiert weder
`gz-zh` noch `img.lozad`.

Bild-GETs laufen **nach** `fetch_batch`, über `get_payload` (UA, robots,
1 req/s, `file:` in CI). Sie fallen **nicht** unter `adapter_timeout_s: 1800`
und **nicht** unter `MEDIA_TIMEOUT_S = 60` (das bleibt der ZIP-Archiv-Download).
Jeder GET nutzt den normalen HTTP-Socket-Timeout. Erster Backfill: Follow
nochmals für alle (~17 min) plus ein GET je neuem Bild (~17 min).

## 5. YAML-Vertrag

`gz-zh.yml` erhält genau:

```yaml
follow:
  url: url
  selectors:
    detail: ".partial::html"
    image: "img.lozad::attr(data-src)"
  exclude:
    - .social-bookmark-icons
  required: false
mapping:
  beschreibung:
    path: detail
    transform: html_text
  bilder:
    path: _media.bilder
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
lizenz: urheberrecht-vorbehalten
bildrechte: urheberrecht-vorbehalten
```

`follow.required` bleibt `false`. `limit: 1` ist ein Bild pro Record; der
Selector nimmt bereits den ersten `img.lozad`. Logo und `data:`-Placeholder
sind kein `lozad`.

`media` in `quelle.json` wird `oneOf`:

- **`zip_images`:** unverändert (`url`, `record_key`, `path_regex`, `limit`,
  `bild_herkunft`, `source_url`, Archive-`limits`).
- **`http_images`:** `type`, `url_path`, `limit`, `bild_herkunft`, `limits`
  mit `max_file_bytes`, `max_entries`, `max_total_bytes` (jeweils ≥ 1).
  Kein ZIP-`url`, kein `path_regex`, kein `record_key`, kein `source_url`.

Mischen der Varianten ist schema-ungültig. `url_path` ist ein dotted path auf
dem **Adapter-Record** (bei GZ `image`).

Loader: `MediaConfig` wird eine Union (ZIP vs HTTP).
`_load_media` verzweigt auf `type`. `_start_media` ruft ZIP-Prepare nur bei
`zip_images` auf; `http_images` hat keinen Archiv-GET.

## 6. Extraktion

`::attr(data-src)` urljoint gegen die Follow-Seiten-URL, analog `href` /
`src` / `data-link`. Relatives `/app/uploads/…` wird absolut.

Kein Match oder leerer `data-src` → `image` null, keine Extra-Warnung
(bestehende Follow-Regel: Selector-Miss ist still). `data:`-URLs, andere
Nicht-`http`/`https`-Schemes (ausser `file:` in CI) und leere Werte sind
kein nutzbarer Download.

Follow schreibt `image` nur wenn das Record-Feld `None` ist; Konflikt wie
bisher `follow_conflict`. GZ-Listing setzt `image` nicht.

## 7. Incremental follow: `selectors_hash`

Listing-Fingerprint ignoriert Follow-Selector-Keys. Ein neuer Key `image`
ändert den Hash **nicht**. Ohne Extra-Gate würden bereits gefolgte
Aktivitäten nie wieder geholt und nie ein Bild bekommen.

Skip-GET nur wenn **alle** gelten:

- prior row existiert
- `prior.fingerprint` == aktueller Listing-Hash
- `prior.followed` is true
- `prior.selectors_hash` == Hash der aktuellen `follow.selectors` plus
  `exclude` (kanonisches JSON, SHA-256, wie der Listing-Fingerprint)

Der Runner filtert die Prior-Map **vor** `fetch_batch`. Crawl bleibt
unwissend über den Config-Hash.

Schreiben bei erfolgreichem Follow:

```json
{
  "fingerprint": "<sha256 hex>",
  "followed": true,
  "selectors_hash": "<sha256 hex>"
}
```

Zusätzlicher Key, kein neues Dateiformat. Alte Zeilen ohne `selectors_hash`
gelten als nicht passend → einmaliger Re-Follow aller GZ-Aktivitäten, danach
wieder incremental. Skip behält die bestehende Zeile. Löschen von
`state/follow_fingerprints.json` bleibt der manuelle Full-Follow-Hebel.
`--force` umgeht nur `frequenz`, nicht die Fingerprints.

`beschreibung`-Carry-forward auf Skip-Keys bleibt unverändert. `bilder` ist
**kein** Follow-Mapping (`path` ist `_media.bilder`, nicht `image`);
Retention läuft über Medien-Reuse, nicht über `_carry_follow_fields`.

## 8. `http_images`: Download, Reuse, Staging

`prepare_http_images` baut dasselbe `PreparedMedia` wie ZIP (Staging-Dir,
`commit` / `cleanup`). Es gibt keinen Archiv-Payload. Im Gegensatz zu ZIP
hängt es `record["_media"]["bilder"]` **direkt** an den Adapter-Record
(kein `record_key`). Der Runner überspringt den ZIP-Lookup für
`http_images`.

`followed_ok` und `skipped_follow` kommen mit in den Prepare-Aufruf.
Löschen vs. Reuse hängt daran, ob Follow die Seite **gesehen** hat:

| Follow in diesem Lauf | `image` | Bilder |
|---|---|---|
| Skip (`skipped_follow`) | null | **Reuse** gespeicherte Dateien |
| Fetch gescheitert (`follow_failed` / `follow_missing`; nicht in `followed_ok`) | null | **Reuse** |
| Erfolg (`followed_ok`) | null | **löschen** (kein `img.lozad`) |
| Erfolg | nutzbare URL | Download oder URL-Reuse |

Pro Record mit nutzbarer URL, in Listing-Reihenfolge:

1. Dateiname `{sha256(absolute_url)}{extension}` unter
   `/bilder/{source.id}/`. Extension aus Magic Bytes (`.jpg` / `.png` /
   `.webp`), nicht aus der URL. `sha256` über die exakte absolute
   URL-Zeichenkette.
2. **Kein GET** wenn eine dieser Lagen gilt:
   - gespeicherte `bilder[].bild_quelle_url` des Records == diese URL **und**
     die lokale Datei existiert;
   - dieselbe URL wurde in diesem Lauf schon geladen;
   - die Zieldatei liegt bereits unter `data/bilder/{source.id}/`.
   Dann `bilder`-Zeile auf die bestehende Datei zeigen, Datei ins Staging
   kopieren falls nötig.
3. Sonst GET über `get_payload`. Signature-Check wie ZIP (JPEG/PNG/WebP).
   SVG, `data:`, Nicht-Bilder, Body > `max_file_bytes` → nicht übernehmen,
   `invalid++`. GET-Fehler → nicht übernehmen; eine **bereits vorhandene**
   Datei dieses Records bleibt (alte URL, bis ein späterer Lauf die neue
   holt).
4. `limit: 1`: höchstens ein ausgewähltes Bild pro Record.
5. Neue GETs stoppen, sobald `max_entries` neue Downloads oder
   `max_total_bytes` neuer Bodies in **diesem** Lauf erreicht sind. Reuse
   zählt nicht gegen diese Kappen.

Injizieren **vor** `transform_record`. Mapping schreibt das optionale
kanonische `bilder`. Ohne Injection würde Skip `bilder` wegwischen.

Pro Bildobjekt:

```json
{
  "bild_url": "/bilder/gz-zh/<hash>.jpg",
  "bild_quelle_url": "https://gz-zh.ch/app/uploads/…/IMG_1118-1190x1190.jpg",
  "bild_herkunft": "quelle",
  "bild_urheber": null
}
```

Zwei Aktivitäten, eine URL → ein GET (bzw. kein GET bei Reuse), eine Datei,
zwei `bilder`-Zeilen. Unreferenzierte Dateien verschwinden beim Staging-Swap
wie beim ZIP-Commit. `_protect_retained_images` bleibt für
Transform-Fehler und `manuell_bearbeitet`.

Gleiche Remote-URL mit geändertem Bytes auf `gz-zh.ch` bleibt bewusst stale,
bis `data-src` wechselt. Kein ETag.

Media-Report: dieselben Zähler `matched` / `selected` / `missing` /
`orphaned` / `invalid`, plus `status`. `matched` = Records mit nutzbarer URL
oder erfolgreichem Reuse. `selected` = Records mit mindestens einem `bilder`-
Eintrag nach dem Plan. Reuse zählt als selected, nicht als neuer Download.

## 9. Fehlerbehandlung

| Ereignis | Quelle | Record |
|---|---|---|
| Kein `img.lozad` nach erfolgreichem Follow | weiter | kein `bilder` |
| Follow skipped | weiter | gespeicherte `bilder` + Dateien |
| URL schon lokal / gleicher Lauf | weiter | Reuse, kein GET |
| `data:` / SVG / bad signature / über `max_file_bytes` | weiter | Bild überspringen; `invalid` |
| Image-GET scheitert (4xx ausser 429-Policy, Timeout, `OSError`) | weiter | kein neues Bild; alte Datei dieses Records bleibt |
| `max_entries` / `max_total_bytes` für **neue** Downloads | weiter | keine weiteren GETs; Reuse bleibt erlaubt |
| `http_images` falsch (Limits &lt; 1, fehlende Keys, ZIP-Felder) | **failed** beim Laden | — |
| Ungültiges `follow_fingerprints.json` | **failed** vor Fetch | unverändert (heute) |
| Follow-GET scheitert | weiter | `follow_failed`; kein `image`; Reuse wenn Datei existiert |

Eine Nacht voller Image-GET-Fehler failed `gz-zh` nicht und wischt den
Bestand nicht. `required: false` an Follow bleibt.

Publish-Fehler (`media_failed` warn) gilt wie bei ZIP: Staging wird nicht
committed, Documents verlieren unveröffentlichte `bilder`-Refs,
Bestand auf Disk bleibt.

ZIP-Zero-Selection-Hold gilt **nicht** für `http_images`. Der HTTP-Plan
ist die Quelle der Wahrheit: Reuse kopiert Dateien, Selector-Miss nach
erfolgreichem Follow lässt sie weg, der Staging-Swap räumt Unreferenziertes.
Ein Lauf der nur reused, ist `updated` mit selected &gt; 0.

## 10. Tests und Fixtures

Kein Netz auf `gz-zh.ch`. `file:` und derselbe HTTP-Mock wie der
Crawl-Adapter.

1. **Schema/Loader:** Crawl-YAML mit `http_images` lädt; `zip_images` lädt
   weiter; ZIP-only Keys in `http_images` (und umgekehrt) ungültig;
   `url_path` / `limit` / `bild_herkunft` / Limits Pflicht; Limits und
   `limit` ≥ 1.
2. **`data-src`:** Text-`src` urljoint weiter; `data-src` urljoint neu.
   Relatives `/app/uploads/…` auf der Follow-Seite wird absolut.
3. **Adapter-Unit:** Detail-Fixture mit `img.lozad data-src` füllt `image`;
   Logo und `data:`-Placeholder nicht. Fehlendes `img.lozad` → `image` null,
   keine Extra-Warnung.
4. **Media-Unit:** Erster Lauf: ein GET, Datei unter `/bilder/{source}/`,
   `bild_herkunft: quelle`, `bild_quelle_url` == Follow-URL. Zweiter Lauf
   mit gleicher URL: **kein** GET. Zwei Records, eine URL: ein GET, zwei
   `bilder`, eine Datei. GET-Fehler auf neuem Record: kein `bilder`.
   GET-Fehler bei existierender Datei: Datei bleibt. Erfolgreiches Follow
   ohne Selector: `bilder` weg. `follow_failed` bei existierender Datei:
   `bilder` bleibt.
5. **Incremental:** Fingerprint-Zeilen ohne `selectors_hash` werden einmal
   gefolgt. Danach: unverändertes Listing skippt Follow **und** Image-GET;
   `beschreibung` und `bilder` byte-gleich. Listing-Fingerprint ändert sich,
   `data-src` gleich: Follow holt Text, Image-GET unterbleibt.
6. **E2E GZ:** Yoga- und Spieltreff-Fixtures bekommen ein lozad-Bild
   (`file:`-Bytes). Nach `run` haben beide `bilder`, Dateien unter
   `data/bilder/gz-zh/`. Zweiter `--force`-Lauf: Dateien byte-identisch,
   kein zweiter Image-Fetch. Loader: `follow.selectors.image`,
   `media.type == "http_images"`, `bildrechte == "urheberrecht-vorbehalten"`.
7. **Timeout:** Der HTTP-Images-Pfad wrappen den Lauf **nicht** in
   `MEDIA_TIMEOUT_S` (Unit am Dispatch, nicht am Socket).

`core/web/` unverändert. Spielplätze-ZIP-Tests bleiben grün.

## 11. Dateien

| Pfad | Änderung |
|---|---|
| `core/schemas/quelle.json` | `media` oneOf `zip_images` \| `http_images` |
| `core/src/chreisplus/register/models.py` | Media-Union; `url_path` |
| `core/src/chreisplus/register/loader.py` | Zweig auf `type` |
| `core/src/chreisplus/adapters/crawl.py` | `data-src` urljoin |
| `core/src/chreisplus/runner.py` | `selectors_hash`; `_start_media` dispatch; skip-Reuse |
| `core/src/chreisplus/media/http_images.py` | Prepare/reuse/stage |
| `core/src/chreisplus/media/__init__.py` | Export |
| `core/tests/register/test_loader.py` | Schema-Fälle |
| `core/tests/adapters/test_crawl.py` | `data-src`, Follow-`image` |
| `core/tests/media/test_http_images.py` | Download, reuse, share, fail |
| `core/tests/test_runner.py` | Incremental skip + no re-GET |
| `core/tests/test_zuerich_gz_quellen_load.py` | Live-YAML-Vertrag |
| `core/tests/test_e2e_gz_zh.py` plus Fixtures | Bilder, Idempotenz |
| `instance-zuerich/quellen/gz-zh.yml` | Follow `image`, mapping, media, `bildrechte` |

## 12. Follow-ups (nicht dieser Slice)

- `data-id` der Detailseiten
- Bilder für GZ-Treffpunkte
- Parallel-Fetch
- Neu / Abgesagt / Ausgebucht-Badges
