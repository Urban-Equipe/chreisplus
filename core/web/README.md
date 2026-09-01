# chreisplus web (through Block 2.7)

Static Astro app. An instance is a directory of canonical JSON, the same object as `chreisplus run --instance PATH`.

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
npm test
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
```

`CHREISPLUS_INSTANCE` is required. There is no default. Relative paths resolve against the current working directory (`core/web`).

Routes:

- Diagnosis: `/de/`
- List hub: `/de/liste/` (the diagnosis **Seiten** link points here)
- Type lists: `/de/liste/<typ>/` (page 1); further pages `/de/liste/<typ>/2/`
- Filters (static HTML, no client JS): `/de/liste/<typ>/kategorie/<keys>/`, `/de/liste/quartier/<slug>/`, combinations in that order; mixed streams omit `<typ>`. Keys are `kategorien.yml` keys joined with `+` (sorted). Page 1 unnumbered.
- Map hub: `/de/karte/`
- Map filters use the same suffixes as lists, for example `/de/karte/<typ>/kategorie/<keys>/` and `/de/karte/quartier/<slug>/`. Map routes are never paginated and therefore have no page-number suffix.
- List and map pages link to each other with the **Liste** / **Karte** toggle.
- Agenda: `/de/agenda/` shows the next seven days. Filtered agenda URLs use the same suffixes, plus the `zeit` tokens `/zeit/heute/`, `/zeit/wochenende/`, and `/zeit/woche/`; agenda routes are never paginated.
- Details: `/de/treffpunkt/<slug>/`, `/de/aktivitaet/<slug>/`, `/de/ressource/<slug>/` (stored `slug`, trailing slash)
- Exports: `/export/…` (no `/de/`, no trailing slash)

`CHREISPLUS_SITE` is an optional origin used for canonical/OG/JSON-LD/sitemap absolute URLs when set.

`CHREISPLUS_BUILD_TIME` optionally freezes the agenda clock to an ISO instant, for example
`CHREISPLUS_BUILD_TIME=2026-09-01T10:30:00+02:00 npm run build`. Production must rebuild at
least daily for `zeit/heute` and the other precomputed time filters to stay correct. The visible
`Stand` on each agenda page is this build instant—not the freshness timestamp of the source data.

`npm run dev` serves pages. `sitemap.xml`, `robots.txt`, and `export/` appear after `npm run build`. Use `npm run preview` after a build to click the Diagnose export links.

The map runtime and basemap are self-hosted. Source assets live in `public/karte/`; builds copy them to `dist/karte/`. No third-party map script, style, font, or tile endpoint is required at runtime.

Follow-ups outside Block 2.6 are client-side filter updates without navigation, map embeds on list/detail pages, and completing GZ-dependent geodata.

## Deployment

Die Seite wird auf dem **eigenen Server (Infomaniak Public Cloud, Caddy als Reverse Proxy)** ausgeliefert — nicht auf GitHub Pages. `base` ist `/` (kein Projektpräfix), `site` kommt aus `CHREISPLUS_SITE`, `trailingSlash` ist `always`. Sicherheits-Header (CSP u. a.) setzt Caddy, nicht das HTML. Details im README des Repositoriums.
