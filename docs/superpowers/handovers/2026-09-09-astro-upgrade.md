# Handover — Astro 7 Upgrade (abgeschlossen)

**Modellklasse:** Cursor-Modell für verbleibende Follow-ups (Tests, Entfernen von Workarounds). Frontier (extern) nur für unabhängiges Review. Siehe [`AGENTS.md`](../../../AGENTS.md).

## Stand

Das Framework-Upgrade ist **abgeschlossen und auf `main`**: PR [#30](https://github.com/Urban-Equipe/chreisplus/pull/30) merged. Aktuelle Versionen stehen in `core/web/package.json` — zum Zeitpunkt des Merges: `astro@^7.3.2`, `@astrojs/node@^11.1.5`. **Nicht aus dem Gedächtnis zitieren**; bei jeder Session `package.json` lesen.

Dieses Dokument ist keine Upgrade-Anleitung mehr, sondern ein Follow-up-Hinweis für offene technische Fragen nach dem Merge.

## Verifizierte Gates (weiterhin massgeblich)

Vor dem Abschluss eines Follow-up-Slices in `core/web/`:

- `npm ci && npm test && npm run typecheck && npm run build`
- CI end-to-end, inklusive Beispiel-Stadt-Build nach Pipeline-`--force`
- Playwright/Axe und APCA-Tests unverändert grün
- `dist/`-Artefakte äquivalent: gleiche URL-Menge in `sitemap.xml`, gleiche `export/`-Dateien, Pagefind-Index nicht leer
- Kein Test wird geschwächt, übersprungen oder umgeschrieben, um grün zu werden

## Offenes Follow-up: `filter-prerender.ts`

`core/web/src/integrations/filter-prerender.ts` existiert als Astro-5-Workaround
(dokumentiert in
`docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md`): Bei
`output: "static"` und `prerender = false` auf Filter-Catch-alls emittiert Astro
Treffer-HTML während des Hauptbuilds nicht nach `dist/client/`; die Integration
SSR-snapshotet Trefferpfade nachträglich.

**Erste Frage eines Follow-up-Slices:** Ist das unter Astro 7 noch nötig? Wenn
per-Route-Prerendering die Seiten im normalen Build ausliefert, Integration und
Tests entfernen und den Grund in der Spec vermerken. Ergebnis empirisch per Build
feststellen — nicht voraussetzen.

## Regel für Pläne und Handovers

- Tech-Stack-Zeilen **keine Framework-Major versionieren**. Stattdessen
  `core/web/package.json` referenzieren.
- Versionen, Hosting und Servicefakten beim Schreiben gegen die Quelle prüfen
  (npm registry, offizielle Docs, Repo-Konfiguration) — nie aus Erinnerung.
- Deployment: eigener Infomaniak-Server hinter Caddy, siehe `README.md` →
  *Deployment*. Kein GitHub Pages.

## Explizit nicht mehr in Scope

Das schrittweise Upgrade 5 → 6 → 7, Versions-Tabellen zum Durchführen des
Upgrades und die ursprünglichen Migrations-Anweisungen. Siehe PR #30 und den
Plan `docs/superpowers/plans/2026-09-09-astro-7-upgrade.md` als
Entscheidungsprotokoll.
