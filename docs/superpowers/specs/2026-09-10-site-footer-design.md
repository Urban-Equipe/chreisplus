# chreisplus — Site footer and legal pages

Date: 2026-09-10  
Status: draft for review  
Depends on: Block 3 `SiteFuss` (`docs/superpowers/specs/2026-09-07-block3-erfassung-design.md`); Block 2.2 data licence (`DATA-LICENSE.md`, `CC-BY-SA-4.0`); Apache 2.0 code licence (`LICENSE`).

This spec is the implementation contract for the site-wide footer and the first public **Rechtliches** and **Open Data** pages. Visual layout was locked in the 2026-09-10 brainstorm (compact split, not three columns).

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.

---

## 1. Goal

Every page that already renders `SiteFuss` shows a compact institutional footer: page links, licence/source, and partner logos. Visitors can open real first versions of **Rechtliches** and **Open Data**. The existing **Fehlende Quelle melden?** link stays in the footer.

Success is the acceptance tests in §8, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Full Impressum (postal address, UID, responsible person, phone)
- Privacy policy / cookie banner / tracking notice
- A public Quellenverzeichnis or organisation directory
- Changing Apache vs CC-BY-SA 4.0 (code stays Apache; published data stays CC BY-SA 4.0)
- Instance-specific partner logos or theming of the Stadt / Urban Equipe marks
- Opening external links in a new tab
- Redesigning Header, AboPanel, or export file layout
- GitHub README, making the repo public, or filling the empty GitHub repo

## 3. Decisions

| Topic | Choice |
|---|---|
| Layout | Compact split: links left; licence + GitHub and organisations right-aligned to the **page content** column |
| Importance / DOM order | (1) page links, (2) licence + GitHub, (3) organisations |
| Mobile (`max-width: 63.999rem`, same as Header) | Three **centered** blocks in that order; page links wrap inside their block; **1.75rem** vertical gap between blocks |
| Partner logos | Shared core assets, not instance theme assets |
| Stadt Zürich mark | Links to the Sozialdepartement page |
| CC badge | Local badge linking to the CC BY-SA 4.0 deed (data licence, not the Apache code licence) |
| GitHub | `https://github.com/Urban-Equipe/chreisplus` (link even if the repo is empty/private) |
| New pages | Real first versions, not placeholders and not 404s |
| Quelle melden | Stays in the footer |

## 4. Footer (`SiteFuss`)

Keep the existing `core/web/src/components/SiteFuss.astro` as the single footer. It remains where it is today (after AboPanel / page content, inside `main`). Move `.site-fuss` rules out of `meldung.css` into a dedicated `fuss.css`.

### 4.1 Content, in order

**Block 1 — page links** (`<nav>` with an accessible name such as `Seiten`):

- Rechtliches → `{base}de/rechtliches/`
- Open Data → `{base}de/open-data/`
- Fehlende Quelle melden? → `{base}de/quelle-melden/`

**Block 2 — licence and source:**

- CC BY-SA 4.0 badge (local inline SVG or a file under `core/web/src/assets/fuss/`; do not hotlink licensebuttons.net) → `https://creativecommons.org/licenses/by-sa/4.0/`
- GitHub icon (inline SVG), accessible name `GitHub` → `https://github.com/Urban-Equipe/chreisplus`

**Block 3 — organisations:**

- Urban Equipe logo → `https://urban-equipe.ch`
- Text `in Kooperation mit` (not a link)
- Stadt Zürich Sozialdepartement logo → `https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html`

### 4.2 Layout

**Desktop (`min-width: 64rem`):** one row inside the existing page-shell width. Block 1 on the left. Blocks 2 and 3 as a right-bound group (`margin-inline-start: auto` / `justify-content: flex-end`), still in order 2 then 3. Footer aligns to the content column, not the viewport edge.

**Mobile (`max-width: 63.999rem`):** column, `align-items: center`. Three blocks stacked and centered. Page links wrap and stay centered as a group. Vertical gap between the three blocks: **1.75rem**. No middot separators on mobile.

### 4.3 Logo size

Urban Equipe logo height **44px**. Stadt Zürich Sozialdepartement logo height **48px**. Same on all breakpoints. Width `auto`. Do not stretch or crop.

### 4.4 Assets

Store the supplied PNGs under `core/web/src/assets/fuss/` and import them from `SiteFuss`. Do **not** put them in `instance-*/theme/assets/`. They are project identity, not seasonal/instance theming.

### 4.5 Accessibility

- `alt` on Urban Equipe: `Urban Equipe`
- `alt` on Stadt mark: `Stadt Zürich Sozialdepartement`
- GitHub control: accessible name `GitHub`
- CC badge: accessible name `CC BY-SA 4.0`
- Footer links and icon/badge hit areas: existing 44px-equivalent (`min-height` / `min-width` 2.75rem) used elsewhere
- External links: same tab
- `prefers-reduced-motion`: no new motion required; do not add any

## 5. Pages

Both pages: `lang="de"`, `Header` with `activeType={null}`, `ThemeStyles`, `SiteFuss`, `page-shell page-shell--detail-prose` (prose, not the wide browse shell). `WebPage` JSON-LD like other static pages. Include in `sitemap.xml`.

### 5.1 `/de/rechtliches/`

`h1`: Rechtliches

First-version copy, no invented address or contact:

- Operator: Urban Equipe (link to `https://urban-equipe.ch`)
- Kooperation: Stadt Zürich Sozialdepartement (same SD URL as the footer)
- Software: Apache License 2.0 (link to `https://github.com/Urban-Equipe/chreisplus/blob/main/LICENSE`)
- Data: CC BY-SA 4.0, with a link to `/de/open-data/`

Do not add privacy, cookies, Haftungsausschluss, or a fake street address in this slice.

### 5.2 `/de/open-data/`

`h1`: Open Data

- Published data (GeoJSON, ICS, `lizenz.txt`) is licensed **CC BY-SA 4.0**
- Attribution: Chreis+
- Scope: the German `LICENSE_SCOPE` / `DATA-LICENSE.md` Geltungsbereich (not images; not original source full texts)
- Links to the live export files via the existing `exportManifest` + `exportHref` helpers (same set as the hub: GeoJSON, calendar ICS, `lizenz.txt`)
- Link to the human-readable CC deed: `https://creativecommons.org/licenses/by-sa/4.0/`

Do not re-host Creative Commons legal code. Do not claim the software is CC-licensed.

## 6. Sitemap and SEO

Add `{base}de/rechtliches/` and `{base}de/open-data/` to the sitemap (same pattern as `meldungLocs`). Both pages are indexable. Titles and descriptions stay factual and short (German).

## 7. Visual language

Ink/paper, Roboto, thin `border-block-start` already on `.site-fuss`, underline links like the rest of the site. No new typefaces, no new brand colours, no decorative footer background. The CC badge may use the standard black CC chip; partner logos stay as supplied.

## 8. Acceptance

1. Every existing `SiteFuss` surface still contains `href="…/de/quelle-melden/"`.
2. Footer HTML contains the three page links, the CC licence URL, the GitHub repo URL, Urban Equipe, and the Sozialdepartement URL.
3. `/de/rechtliches/` and `/de/open-data/` build to 200, each with the specified `h1`.
4. Both URLs appear in `sitemap.xml`.
5. Footer logo `<img>` elements use the specified `alt` text.
6. Touch-target tests that cover footer controls pass at 44px-equivalent.
7. `core/web` tests, typecheck, and `astro build` against `core/beispiel-stadt` stay green.

## 9. Out of scope later

- Impressum with address / UID
- Datenschutzerklärung
- English locale of these pages
- Per-instance footer partners
