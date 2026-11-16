# Ressourcen in Abschnitten (Variante A, Blaue Bänder)

**Date:** 2026-11-16
**Status:** spec (plan: `docs/superpowers/plans/2026-11-16-ressourcen-abschnitte.md`)
**Branch / PR:** `feat/ressourcen-abschnitte`
**Amends:** `pages/de/liste/[...pfad].astro` (Ressourcen only), `pages/de/ressource/[slug].astro`, `lib/liste/card.ts`, `lib/karte/resolve-pin.ts`, `lib/hervorhebung/model.ts`, `lib/kreis/landing.ts`, `lib/liste/jsonld.ts`, `lib/detail/seo-files.ts`, `lib/filter/redirect.ts`, `lib/filter/sentence.ts`, `components/FilterBlatt.astro`, `components/SatzTitel.astro`, `core/schemas/ressource.json`, the Nachbarschaftshilfe Quelle, DESIGN.md (new section "Ressourcen")
**Visual reference:** Claude Design canvas "Chreis+ Ressourcen · Varianten", https://claude.ai/code/artifact/dcbaf29a-53ab-4ef7-ba7b-df378dcd736f. Boards **A · Blaue Bänder (Desktop)** and **A · Blaue Bänder (Mobil)**, as revised by the comments of 2026-11-16. Boards B, C and "Karten im Vergleich" are set aside; the A row in "Karten im Vergleich" still shows the card before the comments and is not the reference.

The Ressourcen overview stops being a paginated card list with category chips. It becomes one page in sections, one per kind of Ressource (Räume mieten, Material leihen, Finanzierung finden, Wissen erlangen, Unterstützung erhalten). A card no longer opens a Chreis+ detail page: it goes straight to the website of the Ressource. Ressourcen may carry a place; those show as pins on a map in their section and on the existing maps.

The canvas uses sample data (Saal im GZ Wipkingen, Leihbar Langstrasse …). Copy of the section descriptions below is a first draft for the Zürich instance.

---

## 1. Goal

- One Ressourcen page, grouped by Ressourcenart, each group a section with a title and a description.
- A Ressource card links directly to the Ressource's website, and says where it goes (shortlink + ↗).
- Ressourcen may be geolocated, but need not be. Located ones appear on the maps.
- No Ressource detail page any more (product decision of 2026-11-11). Old links and search results still lead somewhere useful.

## 2. Non-goals

- Boards B and C, and the card variants C (address bar, map crop).
- New Ressourcen sources beyond the Nachbarschaftshilfe that is already wired (#145). Räume, Material, Finanzierung and Wissen stay empty in Zürich until sources exist; empty sections are hidden (§5.4).
- A Ressourcen view on the Karte page (`/de/karte/ressource/`) or in the Agenda.
- Changing the Treffpunkt detail page beyond the link target of its Ressourcen cards.

## 3. Data model

### 3.1 Ressourcenart

`ressourcenart` in `core/schemas/ressource.json` gains two values. The full enum, in section order:

| Key | Section title | Default description |
|---|---|---|
| `raeume` | Räume mieten | Säle, Küchen und Werkstätten im Quartier: für ein Fest, einen Kurs oder die nächste Vereinssitzung. |
| `material` (new) | Material leihen | Festbänke, Werkzeug, Spiele und Technik: ausleihen statt kaufen. |
| `finanzierung` (new) | Finanzierung finden | Beiträge und Fonds für Ideen, die das Quartier lebendiger machen. |
| `wissen` | Wissen erlangen | Leitfäden, Beratung und Kurse, damit dein Vorhaben gelingt. |
| `unterstuetzung` | Unterstützung erhalten | Nachbarschaftshilfen und Anlaufstellen, wenn du Hilfe brauchst oder Hilfe geben möchtest. |

### 3.2 Section copy per instance

A new optional instance file `ressourcenarten.yml` overrides title, description and order:

```yaml
raeume:
  titel: {de: Räume mieten}
  beschreibung: {de: "Säle, Küchen und Werkstätten im Quartier: …"}
material:
  titel: {de: Material leihen}
  beschreibung: {de: "…"}
```

- Keys must be enum values; an unknown key fails the build (same strictness as `kategorien.yml`).
- File order is section order. Enum values the file leaves out follow in the default order with the default copy.
- Without the file the defaults of §3.1 apply (beispiel-stadt and test fixtures need no file).
- Loader: `loadRessourcenarten(instanceDir)` in `lib/export/load-config.ts`.

### 3.3 Optional place

Today the schema requires `treffpunkt_id` or `lat`/`lon` (an `anyOf`). That requirement goes: a Ressource may have neither (a fund, a guide). Place resolution stays as it is: `treffpunkt_id` first, else `lat`/`lon`. A Ressource is **located** when it resolves to coordinates.

### 3.4 Link target

The schema gains `weblokalisierung` (string or null), the same name Aktivitäten use. The link of a Ressource is `publicQuelleHref(entity)`, which already prefers `weblokalisierung`, then `source_url`, then the organisation's website, and drops calendars and non-http URLs. A Ressource with no public link renders its card without a link (§5.2).

The Nachbarschaftshilfe Quelle maps `properties.www` to `weblokalisierung`. Without it every card would point at the WFS URL, which `publicQuelleHref` currently accepts as a web page.

## 4. Page

Route stays `/de/liste/ressource/` (the header's Ressourcen link), plus its Ort facets (`…/quartier/{slug}/`, `…/kreis/{n}/`). Layout follows board A.

### 4.1 Head

- Header with Ressourcen current, as today.
- **Filter sentence** as the visible `h1`, `SatzTitel` with a new mount `ressourcen`: "Ressourcen in [ganz Zürich]" / "im [Kreis 4]" / "in [Enge]". No count (the page does not show one number for all sections). The value opens the Filter-Blatt at Ort. The Abo button sits beside it as on Karte and Agenda.
- **Lead:** "Räume, Material, Geld, Wissen und Hilfe: alles, was du brauchst, um im Quartier etwas auf die Beine zu stellen." Regular 1.375rem (1.125rem below 64rem), max 40rem.
- **Jump links** (`nav`, "Kategorien"): one per shown section, `{Titel} {Anzahl}`, 2.75rem, 2px ink, Black 0.875rem uppercase, the count Regular. Hover primary. Wrapping row on wide; one sideways-scrolling row below 64rem that bleeds to the right edge.

### 4.2 Sections ("Bänder")

- One `section` per shown Ressourcenart, `aria-labelledby` its `h2`, full-bleed, 2px ink rule on top, padding 72px (40/44px below 64rem).
- Grounds alternate **paper, primary-light, paper, …**, starting with paper after the head. When the last shown section would be primary-light, it is paper instead and the run before it shifts, so the section above the footer is always paper (the footer is primary-light). In practice: compute from the end (last = paper) backwards.
- From 64rem: grid `1fr 3fr`, gap 40px. Left: `h2` (Black versal 2.25rem) and the description (1.125rem), sticky 24px from the top. Right: the cards in three columns (two from 40rem, one below), gap 24px.
- Below 64rem: title and description above the cards, cards in one column.
- No count in the section head (removed on the canvas).

### 4.3 More than six

A section shows six cards. More are in the HTML but hidden by the script, which adds a secondary button "Alle {n} anzeigen" ("Alle Nachbarschaftshilfen anzeigen" is the canvas copy; the generic form is used) that reveals them and moves focus to the first revealed card. Without JS all cards show. Below 64rem the limit is two cards, same mechanism.

### 4.4 Section map

- A section shows a map above its cards when at least **three** of its Ressourcen are located.
- The map is the existing `Karte` in `mode="area"`: 16:9 (4:3 below 64rem), 2px ink frame, pins in the Ressource colour, the legend ("Ressourcen" and count), on click the selected pin grows with the primary ring and a compact Ressource pin card opens, as on the "A · Blaue Bänder" board: 280px, chip "Ressource", title, short description (three lines at most) and the website as a button with host and arrow. It sits beside the pin on wide screens and docks at the bottom of the map below 64rem. The photo pin card of the hero maps (about 330px tall) does not fit a 16:9 band map; Ressourcen use the compact card on every map.
- The pin card's button goes to the Ressource's website (§6), not to a detail page.
- No "Karte vergrössern" if the area map does not offer full screen; we do not add a new full-screen mode for this.

### 4.5 End of page

The section list ends with the last paper section; then the site footer. No pagination. `AboPanel` is not repeated at the end (the Abo starts at the sentence).

## 5. Ressource card

New component `RessourceKarte.astro` (the `EntryCard` keeps serving Treffpunkte and Aktivitäten).

### 5.1 Anatomy (board A after the comments)

- `li > article`, 2px ink frame, paper, square. Cards in a row stretch to the same height.
- **Type strip:** 10px (8px below 64rem) in `--color-type-ressource`, 2px ink rule below. Decorative, `aria-hidden`.
- **Body:** padding 16px 20px 20px (14/16/16 below 64rem), gap 10px.
- **Title:** `h3`, Black versal 1.25rem (1.125rem below 64rem), `line-height: 0.95`, balanced. The title link stretches over the card (`::after` inset 0).
- **Description:** Regular 1rem / 1.4, clamped to three lines (two below 64rem). Left out when empty.
- **Foot row** at the bottom: left the **shortlink** (the host of the link, `www.` dropped) on the marker brush (`marker-link`, primary 40%); right the 2.75rem **arrow square** with a diagonal ↗ arrow (3px stroke, square caps), decorative.
- Not on the card: Quartier, access (`zugang`), location hint, category chips, image or smiley (all removed on the canvas).

### 5.2 Link

- The title link goes to the Ressource's website in the same window. Its accessible name is the title plus ", externe Website" (visually hidden).
- No link (no public URL): the title is plain text, no stretched link, no shortlink, no arrow square, no hover.

### 5.3 States

- **Hover** (fine pointer): `translate(-4px, -4px)`, `box-shadow: 8px 8px 0 0 var(--color-primary)`, arrow square fills primary, 180ms. On a primary-light section the shadow is weak (about 1.4:1); the move and the arrow fill carry it. Known limit, accepted.
- **Focus:** 3px ink outline offset 2px around the card (`:has(a:focus-visible)`), no movement.
- **Reduced motion:** no translate, shadow and arrow fill still swap.

## 6. Every Ressource link goes out

Wherever a Ressource is linked, the target is its website (§3.4), never `/de/ressource/{slug}/`:

| Place | File |
|---|---|
| Ressourcen page | `RessourceKarte.astro` |
| Ressourcen on a Treffpunkt detail page | the card there switches to `RessourceKarte` |
| Map pin card and Ort-Karte rows | `lib/karte/resolve-pin.ts` |
| Start and Kreis highlights | `lib/hervorhebung/model.ts`, `lib/kreis/landing.ts` |
| List JSON-LD | `lib/liste/jsonld.ts` (item `url` = website; Ressourcen without one are left out) |

`CardModel` gets `external: boolean`; `href` becomes `string | null`.

## 7. Old Ressource URLs and search

- `/de/ressource/{slug}/` becomes a **forwarding page**: `noindex`, `<link rel="canonical">` to the website, `<meta http-equiv="refresh" content="0; url=…">`, and a visible fallback (title, one sentence, "Weiter zu {shortlink}"). Without a website it shows the title, the description and a link to the Ressourcen page.
- The page keeps `data-pagefind-body` with title and description, so the site search still finds Ressourcen; a hit lands on the forwarding page and moves on.
- The sitemap drops Ressource URLs (`seo-files.ts`).
- `TypeFallback` (only used by the old Ressource detail page) goes.

## 8. Filter

- Facets on Ressourcen: Ort only (Ganze Stadt, Kreis, Quartier). The Filter-Blatt for mount `ressourcen` shows only the Ort section; its form posts `mount=ressourcen` and `/de/filter/` redirects to `filterPagePath`.
- A Ressource **without a place** stays in every Ort filter (it serves the whole city). A located Ressource follows the existing Quartier/Kreis matching.
- Legacy URLs with a category facet keep working: the facet still filters, and the sentence adds the category part ("… zum Lernen").
- Paginated Ressourcen URLs (`…/{n}/`, n ≥ 2) redirect (301) to the same path without the page number.
- `FilterBar` no longer renders on Ressourcen.

## 9. Accessibility

- One `h1` (the sentence), `h2` per section, `h3` per card.
- Jump links are in-page anchors; sections carry `tabindex="-1"` so the jump moves focus.
- Section grounds are paper or primary-light: ink text reaches 21:1 and 16.5:1.
- The external target is stated in text (shortlink) and in the accessible name, not by the arrow alone.
- "Alle {n} anzeigen" is a `button` with `aria-expanded` and `aria-controls` pointing at the card list.

## 10. Acceptance

- `/de/liste/ressource/` shows the sentence, lead, jump links and one section per non-empty Ressourcenart in config order; with the Nachbarschaftshilfe imported, "Unterstützung erhalten" shows its map and cards.
- Every Ressource card, pin card and highlight on the site links to an external URL; no page links to `/de/ressource/…`.
- `/de/ressource/{slug}/` forwards; it is not in the sitemap; Pagefind still indexes it.
- The schema accepts a Ressource without place and with `ressourcenart: material` / `finanzierung`; Python and web tests cover it.
- Filter: "in Enge" keeps city-wide Ressourcen, drops located ones elsewhere.
- Biome, TypeScript, Vitest, Ruff and pytest pass; axe passes on `/de/liste/ressource/`.

## 11. Decisions (made by Claude on 2026-11-16, to confirm with Lars)

| # | Question | Decision |
|---|---|---|
| 11.1 | Where the sections come from | `ressourcenart` (Lars, 2026-11-16), copy in `ressourcenarten.yml` |
| 11.2 | Map threshold | three located Ressourcen in a section |
| 11.3 | Cards shown before "Alle anzeigen" | six (two below 64rem) |
| 11.4 | Ressource without place under an Ort filter | stays |
| 11.5 | Old detail URLs | forwarding page, kept for search |
| 11.6 | Abo on the Ressourcen sentence | yes, like Karte and Agenda |
| 11.7 | Filterleiste on Ressourcen | none; the sentence is the only way into the Filter-Blatt |
| 11.8 | Quartier of a located Ressource | the import assigns `quartier`/`kreis` from its coordinates, as for Organisationen (schema gains the fields); a Ressource on a Treffpunkt takes the Treffpunkt's |
| 11.9 | Hervorheben and Korrekturhinweis for Ressourcen | gone with the detail page (the forwarding page moves on at once); visitors can no longer nominate or report a Ressource on the site |
| 11.10 | `DetailOrt` and `TypeFallback` | removed; only the old Ressource detail page used them |
| 11.11 | Click on a band map pin | the compact Ressource pin card from the design (chip, title, text, website button), not the photo pin card, which is taller than the band map |
| 11.12 | Sentence value on the Ressourcen page | 2px ink underline in addition to the fill: the short sentence is mostly plain text, so axe (WCAG 1.4.1) needs a non-colour cue. Karte and Agenda keep their style for now |
