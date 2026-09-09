# Handover — start Block 3 (Erfassung & Rückkanal)

**Modellklasse:** Frontier (extern) für Brainstorm, Spec und Plan — die anschliessende Umsetzung gehört in eine Session auf Cursor-Modell. Siehe [`AGENTS.md`](../../../AGENTS.md).

Paste this into a **new** Cursor chat on repo `Urban-Equipe/chreisplus`, branch `main`. Invoke Superpowers (brainstorm → spec → plan) before writing code. Do not reopen Blocks 1–2.8 product decisions. Do not finish Block 2.9 (Theming) or Block 4 (Mail-Abos UI) in the same slice.

**This session is only Block 3.** It can run **in parallel** with waiting on the Design-System / 2.9 graphics feedback. Prefer infrastructure + forms that work on the undecorated theme; restyle after 2.9 if needed. Do not invent Design-Tokens here.

---

You are continuing **chreisplus** (Urban Equipe): a directory of socio-cultural places and activities in Zürich. Not Decidim, not n8n, **no user accounts**, no comments, no ticketing, no cookies, no cost filter in the MVP.

## Who / repo

- GitHub: `https://github.com/Urban-Equipe/chreisplus` (private). Work on a **feature branch**, not `main`, unless Lars says otherwise.
- Workspace: `/Users/lars/Sites/chreisplus` (local clone; `main` at `3d9d59c` includes Blocks 1–2.8, prerender-on-demand, Ruff/Biome lint gates, SSR hook-timeout fixes).
- Python only at `core/pyproject.toml`. CLI: `uv run --project core chreisplus`.
- Astro at `core/web/` — `CHREISPLUS_INSTANCE` required; relative paths resolve against cwd (`core/web`).
- **Deployment target: own server (Infomaniak Public Cloud) behind Caddy + Node SSR for filter fallbacks.** Not GitHub Pages / Netlify / Vercel. See root `README.md` → Deployment and `docs/deploy/caddy-node.example.caddyfile`.
- PocketBase must sit **behind the same Caddy origin** as the site (no CORS, no foreign host). The example Caddyfile today only covers static + Node SSR — Block 3 extends it.
- Authoritative product docs (Notion):
  - [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — Block 3 package text; *Abnahmekriterien → Erfassung*; *Ausbaustufen der Erfassung*; *Benachrichtigungen → Transaktionale Mails*; Architektur row *Erfassung & Redaktion → PocketBase*
  - [Korrekturhinweis: «Stimmt etwas nicht?»](https://app.notion.com/p/3ac6f6354c4d8171b6a3e35023575268) — Ready MVP feature spec (form, chips, status, spam, metrics)
  - [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) — `manuell_bearbeitet`; **Meldung** fields point at the Korrekturhinweis page
  - [Backend für Externe](https://app.notion.com/p/3c66f6354c4d804b88bffffec59b46cf) — Parkplatz / Ausbaustufe 2 (Magic Link) — **not** Block 3 MVP

Where this handover and the technical concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz / Korrekturhinweis page wins. Where 2.1–2.8 specs narrowed something, those specs still win until a new accepted Block 3 spec lifts them.

**Regel aus dem Konzept: keine Vorgriffe.** Mail-Abo UI (Block 4), Magic Link / Stufe 2, Konten / Stufe 3, Quellenverzeichnis route, Organisation detail routes, live Zürich as CI proof instance, theming tokens (2.9), and Design Konflikt 6 badge schema changes are **not** Block 3.

## Block map (context)

| # | Package | Depends on | Status |
|---|---------|------------|--------|
| 1 | Datenpipeline | — | done on `main` (`manuell_bearbeitet` already enforced) |
| 2.1–2.8 | Präsentationsteil | Block 1 | done on `main` |
| 2.9 | Theming & Design-Anbindung | 2.6–2.8 + Design-System | **waiting on Grafikerin** — parallel track; do not mix into this branch |
| **3** | **Erfassung & Rückkanal** | **Block 1 + write path** | **do this** |
| 4 | Benachrichtigungen (Mail-Abos) | Block 2 filters + Block 3 mail/versand | later (ICS already from 2.2) |

Concept: Block 3 depends on Block 1’s canonical store with `manuell_bearbeitet`. Diagram: Block 1 → Block 3; Block 2 → Block 4; Block 3 → Block 4. **Moderation (wer, Reaktionszeit) is a scope decision, not a technical blocker** — it decides whether **Einzelerfassung** is built at all.

## What already exists (do not rebuild)

### Pipeline protection (Block 1)

- Canonical JSON under `data/<entitaet>/<quelle>/`.
- Store + runner: if `manuell_bearbeitet: true`, pipeline **skips** overwrite (`core/src/chreisplus/store/canonical.py`, `runner.py`).
- Schemas require `manuell_bearbeitet` on all four entities.
- Tests: `core/tests/store/test_canonical.py`, `core/tests/test_e2e_beispiel_stadt.py::test_manuell_bearbeitet_file_unchanged_when_fixture_changes`.

### Detail placeholder (Block 2.3)

Every detail page shows:

- visible **Stimmt etwas nicht?**
- text **Das Formular ist noch nicht verfügbar.**
- **no** `<form>`, no POST

Spec: `docs/superpowers/specs/2026-08-29-block2.3-detailseiten-design.md` §3.10 — Block 3 owns the real form. Current templates use a `<span>` + sentence (implementation drift from original `href="#"`; replace with real form/link in Block 3).

### PocketBase placeholder

- `core/pocketbase/README.md` — one line: *Block 3 — PocketBase. Not started.*
- No collections, migrations, or Caddy `/api/` (or similar) route yet.

### ICS (not Block 3 work)

Static ICS/GeoJSON exports already ship from Block 2.2. Block 4’s *calendar path* is done; Block 4 remaining work is **Mail-Abos**, which need transactional mail + filter strings from 2.5.

### Ops already on `main`

- Caddy: static `dist/client` first; Node SSR for zero-hit `/de/liste|karte|agenda/*`.
- Same host will later proxy PocketBase — keep **same origin**, no third-party form hosts.

Hard rule unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**.

Local smoke (from repo root):

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
npm test
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
CHREISPLUS_INSTANCE=../beispiel-stadt npm run preview:node -- --host 127.0.0.1 --port 4321
```

## What Block 3 is (concept text, binding)

**Erfassung & Rückkanal:**

> Korrekturhinweis und Quellenhinweis, Schreibweg über PocketBase, Moderationsansicht, Spamschutz, Statusmodell.
>
> Braucht aus Block 1 den kanonischen Datensatz mit `manuell_bearbeitet` – sonst überschreibt der nächste Lauf jede Korrektur. **Die Einzelerfassung wird erst spezifiziert, wenn der Moderationsentscheid vorliegt.**

### Ausbaustufen (scope fence)

| Stufe | What | Accounts? | Block 3? |
|-------|------|-----------|----------|
| **0** | Quellenhinweis – fehlende Seite melden | nein | **yes (MVP)** |
| **1** | Korrekturhinweis (+ Einzelerfassung with moderation) | nein | **Korrekturhinweis yes**; Einzelerfassung **only after Moderationsentscheid** |
| **2** | Organisation pflegt Einträge per Magic Link | nein | **no** (Parkplatz / *Backend für Externe*) |
| **3** | Vollwertige Konten, Rollen, Kommentare | ja | **out of scope** |

### Korrekturhinweis (Notion Ready — treat as product input)

Authoritative page: [Korrekturhinweis: «Stimmt etwas nicht?»](https://app.notion.com/p/3ac6f6354c4d8171b6a3e35023575268).

- Placement: every detail page, unaufdringlich; **no modal, no login**.
- Prefill (read-only for user): `eintrag_id`, title, source+link, Stand.
- Input: chip categories (required) + short freitext (optional) + email for Rückfragen (optional).
- Chips: nicht mehr · Zeit/Datum · Ort/Adresse · falsche Kategorie · unvollständig · anderes.
- After submit: store with `status: eingereicht` → notify moderator → on confirm, correct/withdraw entry and set **`manuell_bearbeitet: true`**.
- ≥3 independent «gibt es nicht mehr» → **prioritize** in moderation list; **never** auto-depublish.
- Spam: honeypot + rate-limit per IP; **no Captcha**. Meldungen never publish without moderation.
- Contact email: purpose-bound; deletion deadline TBD (e.g. 90 days) — brainstorming must lock this.

### Quellenhinweis (Stufe 0)

Same write path / moderation queue pattern: report a **missing** site/source. Spec is thinner in Notion than Korrekturhinweis — brainstorming must define fields and placement (likely site chrome or dedicated route, not only detail pages).

### Transaktionaler Mailversand (shared with Block 4)

Concept *TEIL E*: the **only** external service allowed in an otherwise service-free stack — EU-located transactional mail (SPF/DKIM), no newsletter product. Block 3 needs it for:

- notify moderator on new Meldung
- optional reply to melder when email provided
- (later) source-down warnings

Choosing/wiring the provider is in scope for Block 3 brainstorming; **do not** build Mail-Abo double-opt-in UI yet (Block 4).

### Acceptance (concept)

- Korrekturhinweis: **two clicks + submit**, no registration.
- No Meldung appears publicly **without moderation**.
- Automated a11y for **forms** is part of the NFR bar (axe/etc. may arrive with 2.9; Block 3 forms must still be keyboard-usable, labeled, no third-party widgets).

## Explicitly not Block 3

- Block 2.9 theming / seasonal tokens / designed chrome (parallel; restyle later)
- Block 4 Mail-Abo form, double-opt-in, cron digest mails
- Magic Link / Ausbaustufe 2 / *Backend für Externe*
- User accounts, profiles, comments (Stufe 3)
- Quellenverzeichnis public route (still unscheduled)
- Organisation detail routes / Organisation as browse entity
- Auto-depublish from Meldungen
- Captcha / third-party form hosts / cookies / tracking pixels
- Changing 2.2 export paths, 2.3 detail URL layout, or filter dialect
- Live `instance-zuerich/` as CI proof instance
- Smuggling Design Konflikt 6 (`eigenschaften` / Familien-Badges) into «Meldung» schema

## Known landmines (read before brainstorming)

### 1. Moderationsentscheid gates Einzelerfassung

Concept Voraussetzungen table: *Moderation – wer, mit welcher Reaktionszeit* is **offen**. It is a **scope** decision: without a named person + reaction SLA, **do not spec Einzelerfassung**. Korrekturhinweis + Quellenhinweis + PocketBase + moderation inbox can still proceed.

Architecture diagram assumes moderation: *benannte Person · 3 Arbeitstage* — confirm or revise in brainstorming.

### 2. Write path vs static site

Pure static hosting is not enough. PocketBase is the only writable service. Forms must POST same-origin. Static detail HTML can embed forms that submit to PocketBase; success UX must work **without** requiring MapLibre/Pagefind JS patterns — prefer progressive enhancement (HTML form POST).

### 3. Applying a confirmed correction

Moderation does not only flip a status flag. Confirmed corrections must:

1. Update (or withdraw) the **canonical JSON** in the instance `data/` tree, and
2. Set `manuell_bearbeitet: true`, and
3. Survive the next pipeline run.

Decide in brainstorming: moderator edits via PocketBase → export/sync into `data/`, vs. moderator edits files directly and PocketBase only stores Meldungen. Prefer one clear operator workflow; do not invent a second source of truth.

### 4. Same-origin Caddy + CSP

PocketBase under the site origin changes CSP/`connect-src` and reverse_proxy. Do not open foreign form CDNs. Update `docs/deploy/caddy-node.example.caddyfile` (or successor) as part of the plan.

### 5. Personal data & retention

Optional melder email is the first **personendaten** on the write path. Lock: purpose text, retention (e.g. 90 days), deletion on `erledigt`/`abgelehnt`, no analytics. Align with concept *Recht & Datenschutz* (no cookies).

### 6. Undecorated UI is OK

While 2.9 waits on design: ship forms with existing `system-ui` / `diagnose.css` bar. Do not block Block 3 on Roboto, seasonal palettes, or marker-link styling.

### 7. Block 4 coupling

Transactional mail chosen in Block 3 should be reusable for Block 4 Abos (HMAC signed links called out as shared with Magic Link Stufe 2 — build the **mail + signing** primitive carefully, without implementing Stufe 2).

## Process

1. Read concept Block 3 + *Ausbaustufen* + *Transaktionale Mails* + Abnahmekriterien *Erfassung*; read full Korrekturhinweis Notion page; skim Feldreferenz *Meldung* + `manuell_bearbeitet`; skim 2.3 §3.10 placeholder.
2. Superpowers **brainstorming** (one question at a time) → **spec** → **plan**. No code before the Block 3 spec exists and is accepted.
3. **First product questions** should resolve: Moderations-SLA (and whether Einzelerfassung is in or out); Meldung storage schema in PocketBase; how confirmed edits hit `data/` + `manuell_bearbeitet`; mail provider; Quellenhinweis field set/placement.
4. Prove offline against **`core/beispiel-stadt`** / mini-instance fixtures. PocketBase in CI: prefer disposable local/docker or mocked API — no dependency on Infomaniak for unit tests.
5. Do not recreate LICENSE / NOTICE / DATA-LICENSE.md. Do not commit `.cursor/`, `.superpowers/sdd/`, or generated instance JSON.

## Open questions for brainstorming (do not guess)

- **Moderation:** who, reaction time, single vs shared inbox; SLA text on the public form?
- **Einzelerfassung:** in MVP or deferred until Moderationsentscheid?
- **PocketBase collections:** Meldung only vs. also draft Entitäten; auth for moderators (PocketBase admin users ≠ public accounts).
- **Canonical write-back:** file edit workflow vs. automated apply from moderation UI.
- **Quellenhinweis:** fields, route/placement, status model shared with Korrektur?
- **Form UX:** same-page POST vs. dedicated `/de/meldung/…` routes; success/error pages; JS-free baseline.
- **Spam:** honeypot field name, rate-limit thresholds, IP hashing retention.
- **Mail:** which EU transactional provider; templates for moderator + melder; secrets via env, not repo.
- **Priorisierung:** exact rule for «3× nicht mehr» badge; any other auto-priority rules?
- **Org Rückkanal:** prepared mail to Organisation on confirmed error — MVP or later (open on Korrekturhinweis page)?
- **Contact retention:** days until delete; delete on status change?
- **Caddy paths:** `/_/` vs `/api/` vs `/pb/` — pick one, document CSP.
- **CI:** how to test form submit + moderation without live PocketBase credentials.

## Suggested first message in the new chat

> Start Block 3 (Erfassung & Rückkanal). Read `docs/superpowers/handovers/2026-09-07-block3-erfassung.md`, then Superpowers brainstorming (one question at a time). Do not write code until the design spec is accepted. Proof instance stays `core/beispiel-stadt`. Resolve Moderationsentscheid (and whether Einzelerfassung is in scope) before locking PocketBase collections. Parallel to 2.9 — no theming work in this slice. No Block 4 Mail-Abo UI.

Start by confirming Block 3 = **PocketBase write path + Korrekturhinweis form + Quellenhinweis + moderation inbox + spam/status model + transactional mail for Meldungen**, with `manuell_bearbeitet` as the pipeline safety net — then ask who moderates and whether Einzelerfassung is in or out of this MVP slice.
