# Detail-hero image attribution

**Date:** 2026-10-13
**Status:** accepted (pending file review)
**Amends:** entity `bilder` on Treffpunkt and Aktivität; Quelle `fotos:`; detail heroes on Treffpunkt, Aktivität, and Ressource

A visitor on a detail page can open a compact **Bildnachweis** on the hero photo and see who made the image and under which licence. Operator shots already in `instance-zuerich/quellen/assets/` are credited **CC-BY-SA 4.0, Urban Equipe, 2026**. Every other real hero photo uses the rights stamped on that image at ingest.

This spec is the implementation contract. It does not change list cards, start highlights, share-preview images, or the map attribution control.

---

## 1. Goal

- Every detail hero that is a **real photo** (`image.kind === "url"` from an entity `bilder` entry) gets a MapLibre-style compact `i` in the bottom-right of **the photo**.
- The open panel shows **Quelle** (name, link when we have an http(s) URL) and **Lizenz** (label, link to the German CC deed when the licence is CC).
- Tint, missing photo, and decorative category fallback artwork get no control.

Success is the tests in §7, run offline in CI.

## 2. Non-goals

- List cards, start-page highlights, share-preview / Open Graph images
- Changing MapLibre’s compact attribution on the mini-map
- Auto-compressing photos
- New licence families beyond the three tokens in §4
- Adding `bilder` to the Ressource schema (Ressource has none today; the component is wired so a future photo would show the control)
- Looking up Quelle organisation at render time (Spielplatz overlays would inherit Stadt Zürich)

## 3. Decisions

| Topic | Choice |
|---|---|
| Pages | Treffpunkt, Aktivität, Ressource detail |
| Placement | Bottom-right of the **photo box**, not the whole hero |
| Widget | Native `<details>`; no extra JS |
| Collapsed | Square info `i`, paper at ~80% opacity, `border-radius: 0` |
| Open copy | Two lines, 0.75rem, ink on paper: `Quelle: …` then `Lizenz: …` |
| Accessible name | `Bildnachweis` on `summary` |
| Credit the pixels on screen | Aktivität that shows the linked Treffpunkt photo uses **that** image’s fields |
| Category fallback art | No control (`alt` is empty today) |
| Operator licence | `cc-by-sa-4.0` · urheber `Urban Equipe, 2026` · URL `https://urban-equipe.ch` |
| Persist on the image | `bild_lizenz` plus existing `bild_urheber` / `bild_quelle_url` |

## 4. Data

### 4.1 Entity image

`core/schemas/treffpunkt.json` and `core/schemas/aktivitaet.json` `bilder[]` stay `additionalProperties: false` and gain:

```json
"bild_lizenz": {
  "type": ["string", "null"],
  "enum": ["cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten", null]
}
```

Existing fields unchanged: `bild_url`, `bild_quelle_url`, `bild_herkunft`, `bild_urheber`.

Omit `bild_lizenz` or set `null` when the Quelle has `bildrechte: keine` or any other unrecognised value. Do not invent a `keine` token on the image.

### 4.2 Quelle `fotos:`

Required keys: `herkunft`, `lizenz`, `urheber`, `quelle_url`, `dateien`.

```yaml
fotos:
  herkunft: erlaubnis
  lizenz: cc-by-sa-4.0
  urheber: "Urban Equipe, 2026"
  quelle_url: https://urban-equipe.ch
  dateien:
    pa046: assets/mfo_park.jpeg
```

`lizenz` uses the same enum as `bild_lizenz` (without `null`). `urheber` is a non-empty string (visible Quelle line, including year). `quelle_url` is an `http:` or `https:` URL. Loader rejects a `fotos` block that is missing any of these, whose file is missing, or whose file is not JPEG/PNG/WebP. Paths stay relative and NFC-normalised as today.

The four Zürich sources that already have `fotos:` get this block. No other Quelle gains `fotos:` in this slice.

### 4.3 Ingest

**Overlay (`overlay_local_fotos`)** writes:

| Field | Value |
|---|---|
| `bild_herkunft` | `fotos.herkunft` |
| `bild_urheber` | `fotos.urheber` |
| `bild_quelle_url` | `fotos.quelle_url` |
| `bild_lizenz` | `fotos.lizenz` |

That replaces ZIP/HTTP media for that record, including rights. Spielplatz archive photos stay `open_data` + Quelle `cc0`; the 14 overlays become CC-BY-SA Urban Equipe.

**ZIP / HTTP / static** when composing `_media.bilder`:

- `bild_urheber`: organisation `name` when the field is empty
- `bild_lizenz`: Quelle `bildrechte` when it is `cc0` or `urheberrecht-vorbehalten`; otherwise omit
- `bild_quelle_url`: unchanged (remote image URL, zip URL, or `null` for static)

Do not copy Quelle `lizenz` (dataset licence) onto the image.

Published entity JSON that already exists is gitignored; a live re-ingest of the affected sources is required after this ships so the site shows the new fields.

## 5. Display

One small formatter turns an image object into view-model fields. No Quelle register lookup.

**Quelle line**

- Text: `bild_urheber` if non-empty, else omit the line
- Href: `bild_quelle_url` only when it is `http:` or `https:`; otherwise the name is plain text
- External links use existing `externalLinkAttrs`

**Lizenz line**

| `bild_lizenz` | Label | Href |
|---|---|---|
| `cc-by-sa-4.0` | `CC-BY-SA 4.0` | `https://creativecommons.org/licenses/by-sa/4.0/deed.de` |
| `cc0` | `CC0 1.0` | `https://creativecommons.org/publicdomain/zero/1.0/deed.de` |
| `urheberrecht-vorbehalten` | `Urheberrecht vorbehalten` | none |
| omitted / null | omit the line | — |

**Show the control** only when `image.kind === "url"` **and** the chosen `bilder[]` entry has at least one of: non-empty `bild_urheber`, licence label, or http(s) `bild_quelle_url`.

The page passes the full `bilder[]` object that produced `image.src` (own photo, or the linked Treffpunkt photo on an Aktivität), not a URL-only reconstruction. Category fallback URLs are not entity `bilder` and never get a control.

Markup: wrap the `<img>` in a positioned container; `<details class="bild-nachweis">` absolutely bottom-right. Collapsed `summary` is the `i`. Open panel grows left, two lines, does not cover the whole photo.

## 6. Error handling

- Invalid `fotos` YAML fails **source load**, before fetch (same as missing JPEG today).
- An image with no urheber and no licence: no control, page still renders.
- Unsafe or non-http(s) `bild_quelle_url`: show the name, do not emit `href`.
- Dedup: when it already keeps an overlay image, it keeps the overlay’s `bild_lizenz` / urheber / quelle_url with that image. No new merge rule.

## 7. Tests

Offline only. No live network.

- Loader: `fotos` with lizenz/urheber/quelle_url resolves; missing any of those, or a non-image file, raises.
- Overlay: matching `poi_id` writes `bild_lizenz=cc-by-sa-4.0`, `bild_urheber` containing `Urban Equipe`, `bild_quelle_url=https://urban-equipe.ch`.
- ZIP/HTTP: empty urheber is filled from organisation name; `bild_lizenz` follows `bildrechte` (`cc0` / `urheberrecht-vorbehalten`); `keine` leaves `bild_lizenz` unset; `bild_quelle_url` still the media origin.
- Formatter: CC-BY-SA and CC0 emit deed links; `urheberrecht-vorbehalten` has no licence href; tint / empty image emits no control.
- Detail HTML (existing page tests): a Treffpunkt or Aktivität with a local photo includes `Bildnachweis`, the Quelle link, and the licence link; a tint hero does not.

## 8. Out of scope (do not add)

- Attribution on cards, carousels, or JSON-LD `image`
- English copy or i18n keys
- Storing a separate `jahr` field (year lives in `urheber`)
- Changing Quelle-level `bildrechte: keine` on park / quartiertreff / jugendtreff (photo rights live on the image)
