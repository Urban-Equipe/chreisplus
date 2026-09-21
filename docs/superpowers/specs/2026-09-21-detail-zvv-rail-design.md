# Detail ZVV action rail

**Date:** 2026-09-21
**Status:** accepted
**Visual system:** `DESIGN.md` — Quiet Seasonal Atlas
**Amends:** Block 2.3 detail pages only by adding a one-button action rail and hiding the `Anreise (ZVV)` merkmale on the page. Pin resolution, mini-map, and ingest stay as written.

This spec is the implementation contract for a generated ZVV Fahrplan control on every geolocated detail page. It does not change the pipeline, does not geocode, and does not add a second travel mode.

---

## 1. Goal

A visitor on a Treffpunkt, Aktivität, or Ressource detail page can open the ZVV timetable for **this listing’s destination** in one tap, without reading a long merkmale URL.

Success is the acceptance tests in §8, run offline in CI.

## 2. Non-goals

- Removing `Anreise (ZVV)` from ingest, YAML quellen, or stored JSON
- Using the source `zvv_link` / `zvv_label` values
- Sending the street address to ZVV (`toname` is the listing title)
- Geocoding, stop-lookup, or from-location (the visitor’s origin stays on zvv.ch)
- New travel actions (walk, bike, share) — the rail is built to hold them later, not in this change
- Organisation detail pages
- New colours, type families, drop shadows, pills, or a second icon library
- Foreign-hosted icon fonts or scripts
- Opening ZVV in a new tab

## 3. Decisions

| Topic | Choice |
|---|---|
| Pages | Aktivität, Ressource, Treffpunkt detail |
| When | `resolveMapPin` is non-null (own coords, else Treffpunkt, else Organisation) |
| When not | No pin → no rail, no empty column |
| Placement | Margin rail to the **right** of the 48rem prose. Prose width unchanged |
| Mobile | Same squares in a **horizontal row under the title, above the description** |
| Alignment | Rail starts on the **title** row, not the photo |
| Chrome | Icon-only 2.75rem square, 2px ink border, square corners |
| Icon | Inline tram/streetcar SVG, `currentColor`, same stroke language as `AnsichtGlyph` |
| Accessible name | `Fahrplan (ZVV)` via `aria-label`; `title` for the tooltip |
| Link | Same tab `<a href>`. No `target="_blank"` |
| `toname` | Listing title (`titel.de`) |
| Coords | Pin `lat` / `lon` as `tolat` / `tolon` |
| Address | Not sent |
| Source Anreise URL | Ignored in the web app |
| Pipeline | Unchanged |
| Hide merkmale | Drop items whose German label is exactly `Anreise (ZVV)` before Zusatzangaben render |
| Hide match | Label only, not URL host |

## 4. Layout

Keep `page-shell--detail-prose` as the detail shell. On viewports that fit **48rem prose + gap + 2.75rem rail**, widen that shell just enough for the extra column. The reading measure stays 48rem.

### 4.1 Desktop (rail beside)

Grid:

1. Photo occupies column 1 only.
2. Title occupies column 1, row after the photo.
3. `.detail-actions` occupies column 2 from the title row downward, `align-self: start`.
4. Description, place, Quelle, Stand, Zusatzangaben stay in column 1.

The icon stack is vertical, 2.75rem squares, 0.5rem gap. One button in this change.

If there is no pin, omit `.detail-actions` entirely. The shell stays 48rem; do not leave a blank track.

### 4.2 Narrow

One column. Order: photo → title → `.detail-actions` as a **horizontal** row of the same squares → description and the rest. No dangling empty column.

Breakpoint: below the width that fits 48rem + gap + 2.75rem + existing page padding. Use one CSS breakpoint; do not detect “has photo”.

### 4.3 Markup

One shared `DetailActions.astro`. Pages pass the ZVV href (or nothing). The rail is an `<aside class="detail-actions">`. With a single control, do not invent a group label; the link’s `aria-label` is enough. Add a group name only when a second action lands. The tram control is an `<a>` inside that aside, not a `<button>`.

Do not put the rail inside Zusatzangaben. Do not reuse `.marker-link` on the icon (brush fill is for text links).

## 5. ZVV URL

Pure helper, e.g. `zvvFahrplanHref({ title, lat, lon })`, used by all three detail pages.

Template (same path as today’s source Anreise links):

```
https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?toname={title}&tolat={lat}&tolon={lon}
```

- `title` is the non-empty listing title. Encode via `URLSearchParams` (or equivalent), do not hand-roll percent encoding.
- `lat` / `lon` are the finite pin numbers already resolved by `resolveMapPin`. Do not round to a new display precision; stringify the values as stored.
- Do not add `Zürich,` or any other city prefix.
- Do not include `fromname` / `fromlat` / `fromlon`.
- Do not fall back to `adresse`, quartier, or a merkmale URL.

If the title is empty, omit the control even when a pin exists (no useful `toname`). That case should be asserted.

## 6. Hide `Anreise (ZVV)`

In `treffpunktDetails` / merkmale parsing, skip any merkmale whose `bezeichnung.de` (trimmed) is `Anreise (ZVV)`.

- Do not hide other merkmale that happen to contain a `zvv.ch` URL.
- Do not change quellen YAML or ingested JSON.
- Existing empty-section behaviour stays: if that drop leaves `hinweis` (and therefore “Ausstattung und Angebote”) empty, do not render an empty section.
- Search, JSON-LD, and GeoJSON already omit merkmale; no extra work.

The web app otherwise ignores the field: no reuse as the button href, no “Anreise” label elsewhere on detail.

## 7. Accessibility, motion, constraints

- WCAG 2.2 AA. Hit target 2.75rem. Focus: existing 3px `--focus-color` outline, 2px offset.
- Hover: light ink wash on the square (same family as Ansicht / filter chrome), not brightness-on-brush.
- Public copy is German. Visible UI is icon-only; the accessible name is `Fahrplan (ZVV)`.
- `rel`: treat as a normal external text link; no new-tab opener.
- `prefers-reduced-motion`: no decorative motion on the rail.
- No foreign hosts for the glyph. Self-hosted Roboto and existing tokens only.
- `core/` and `core/web/` never hardcode `instance-zuerich`.

## 8. Tests

TDD. Fixture-only. No network to zvv.ch.

**Helper**

1. Title `Glaubten-Müseli (Süd)`, lat `47.40754`, lon `8.512166` → href host `www.zvv.ch`, path `/de/fahrplan-und-informationen/fahrplan.html`, query `toname` / `tolat` / `tolon` match those values (encoding included).
2. Special characters in the title are encoded; the decoded `toname` round-trips.
3. Empty title → helper returns `null` (callers omit the control).

**Merkmale**

4. A Treffpunkt whose merkmale include `Anreise (ZVV)` plus another hinweis still exposes the other hinweis and **not** `Anreise (ZVV)`.
5. Only `Anreise (ZVV)` → `treffpunktDetails` has no that label; empty ausstattung-und-angebote section is omitted in HTML.

**HTML (all three detail types)**

6. Entity with a pin and a title: one `a[aria-label="Fahrplan (ZVV)"]` whose `href` is the helper output. Parent is `.detail-actions`.
7. Entity without a pin: no `.detail-actions`, no Fahrplan link.
8. Aktivität that inherits a Treffpunkt pin: the link is present and uses the **Aktivität** title with the **inherited** coordinates.
9. Rendered HTML does not contain the text `Anreise (ZVV)`.
10. Link has no `target="_blank"`.

**CSS**

11. `.detail-actions` is a 2.75rem-wide column beside the prose from the desktop breakpoint up; `flex-direction: row` (or equivalent horizontal) below it.
12. Touch-target suite includes the rail control at 2.75rem.

## 9. Acceptance criteria

1. Every geolocated Treffpunkt, Aktivität, and Ressource detail page shows one tram square that opens the ZVV Fahrplan for that listing’s title and pin.
2. No pin → no rail and no layout hole.
3. `Anreise (ZVV)` does not appear on the detail page; ingest still stores it.
4. Desktop: 48rem prose, icons in the right margin, aligned with the title.
5. Narrow: icon row under the title, above the description.
6. Icon-only, 2.75rem, square, ink border, accessible name `Fahrplan (ZVV)`.
7. CI is offline; shared core/web never hardcode `instance-zuerich`.

## 10. Global constraints

- Shared core must not import or hardcode `instance-zuerich` or source IDs
- Proof instance for CI remains `core/beispiel-stadt`
- Tests and CI perform no network requests
- No resources from foreign hosts
- Visual: Quiet Seasonal Atlas (`DESIGN.md`); no drop shadows, no pills, no third Roboto cut
