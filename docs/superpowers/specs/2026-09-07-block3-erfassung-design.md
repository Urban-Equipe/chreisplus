# chreisplus Block 3 — Erfassung & Rückkanal

Date: 2026-09-07  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — Block 3 package text; *Ausbaustufen der Erfassung*; *Benachrichtigungen → Transaktionale Mails*; Architektur *Erfassung & Redaktion → PocketBase*; Abnahmekriterien *Erfassung*  
Feature input: [Korrekturhinweis: «Stimmt etwas nicht?»](https://app.notion.com/p/3ac6f6354c4d8171b6a3e35023575268)  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) — `manuell_bearbeitet`; Meldung fields point at the Korrekturhinweis page  
Block 1 (implemented, do not reopen): `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md`  
Block 2.3 placeholder (replace form only): `docs/superpowers/specs/2026-08-29-block2.3-detailseiten-design.md` §3.10  
Handover: `docs/superpowers/handovers/2026-09-07-block3-erfassung.md`

This document is the implementation spec for package **Block 3 only**: PocketBase write path for Meldungen, Korrekturhinweis and Quellenhinweis forms, thin same-origin relay (spam + validation + redirects), stock PocketBase admin as moderation inbox, Infomaniak SMTP notify on new Meldung, status model, and Caddy `/pb/` same-origin proxy. It does not finish Block 2.9 theming or Block 4 Mail-Abo UI.

Where this spec and the technical concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz / Korrekturhinweis page wins. Where 2.1–2.8 specs narrowed something, those specs still win until a new accepted Block 3 decision lifts them. Where this spec records a Block 3 narrowing (reactive moderation, no Einzelerfassung form, relay architecture, retention, mail scope), **this spec wins** until accepted.

Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not commit `.cursor/`, `.superpowers/sdd/`, or generated instance JSON. Hard rule unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**.

---

## 1. Goal

Visitors can report problems with existing entries and tip missing sources **without accounts**. Meldungen land in PocketBase with `status: eingereicht`, never on the public site until a human reacts. A configured moderator address is notified by transactional mail. Confirmed corrections are applied to canonical JSON under the instance `data/` tree with `manuell_bearbeitet: true` so the pipeline does not overwrite them.

Concept acceptance, restated:

1. Korrekturhinweis: **two clicks + submit**, no registration.
2. No Meldung appears publicly **without moderation**.
3. Forms are keyboard-usable and labeled; no Captcha / third-party form hosts.

Success is the acceptance tests in §9, run offline in CI against `core/beispiel-stadt` (and mini-instance fixtures) with mocked PocketBase/SMTP (optional disposable PB for one smoke). CI does not depend on Infomaniak credentials.

## 2. Non-goals (this slice)

- **Einzelerfassung public form** — schema may reserve `typ: einzelerfassung`; no UI (explicit later to-do; see §10)
- Organisation Rückkanal (prepared mail to org on confirm) — later to-do
- Automated melder ack/outcome mail — later; MVP stores email for **manual** reply only
- Apply-script from Meldung → `data/` — later; MVP is hand-edit (schema stays apply-friendly)
- Custom first-party moderation UI (stock PocketBase Admin only)
- Block 2.9 theming / Design-Tokens / seasonal chrome
- Block 4 Mail-Abo form, double-opt-in, digest cron
- Magic Link / Ausbaustufe 2 / *Backend für Externe*
- User accounts, profiles, comments (Stufe 3)
- Quellenverzeichnis public route; Organisation detail routes
- Auto-depublish from Meldungen; Captcha; cookies; tracking pixels; foreign form CDNs
- Changing 2.2 export paths, 2.3 detail URL layout, or 2.5 filter dialect
- Live `instance-zuerich/` as CI proof instance
- Design Konflikt 6 (`eigenschaften` / Familien-Badges) in Meldung schema
- `meldungen_offen` counter on canonical entity JSON (derive from PB if needed later)

## 3. Decisions (closed)

### 3.1 Moderation model

**Reactive only.** There is no standing “active moderation” obligation. Someone acts when a Meldung arrives. Product copy shows **no Arbeitstage / SLA / timing promise** — only what happens next (Prüfung; optional manuelle Rückfrage if email given).

Notification target: a **single env-configured address** `MODERATION_EMAIL` (personal or group alias is an ops choice). PocketBase Admin is where the moderator acts; mail is the nudge.

### 3.2 Einzelerfassung

**Out of UI scope for Block 3.** PocketBase `typ` may include `einzelerfassung` for forward compatibility. Public form and full field spec are a **later to-do** (§10), after moderation capacity is clearer. Concept line “waits on Moderationsentscheid” is satisfied by: reactive model + no public Einzelerfassung in this slice.

### 3.3 What lives in PocketBase

**In PocketBase:** Meldungen (Korrekturhinweis, Quellenhinweis; Einzelerfassung type reserved). Later Block 4: Mail-Abos. Later parkplatz: Magic-Link tokens.

**Not in PocketBase:** canonical Treffpunkt/Aktivität/Ressource/Organisation JSON; `state/`; DuckDB/SQLite build index; Beobachtungslog; exports/Pagefind; `data/bilder/`.

### 3.4 Write path architecture

**Thin same-origin relay + PocketBase store** (not direct browser→PB create for production forms).

1. Visitor HTML form `POST`s to the relay (same origin).
2. Relay: honeypot, rate-limit, validate → create Meldung in PB with server-side credentials → send SMTP notify → `303` redirect to thank-you or error page.
3. Moderators use **stock PocketBase Admin** at `/pb/_/`.

Exact process shape (extend existing Node SSR vs sibling service) is fixed in the implementation plan; this spec requires: same origin, no admin secrets in the browser, progressive-enhancement POST (no JS required).

### 3.5 Canonical write-back

**Hybrid:** MVP = moderator **hand-edits** (or PR) JSON under `data/`, sets `manuell_bearbeitet: true`, marks Meldung `erledigt`. Meldung fields stay structured enough for a **later apply script** without schema churn. Quellenhinweis that implies a new source → operator adds a Quellregister file via existing Block 1 flow; no auto-create from PB.

### 3.6 Mail

**Infomaniak SMTP** only in MVP for: notify `MODERATION_EMAIL` on new Meldung. Thin adapter + env secrets (`SMTP_*`, from-address, `MODERATION_EMAIL`). Reusable later for Block 4. **No** automated melder mail in this slice.

### 3.7 Form UX routes

Forms live on detail pages (Korrektur) and via site chrome (Quellenhinweis). After POST: dedicated static result routes `/de/meldung/danke/` and `/de/meldung/fehler/` (German, no third-party widgets).

### 3.8 Quellenhinweis placement & fields

- **Placement:** unaufdringlich **link in site chrome** (e.g. footer) on every page → dedicated form page `/de/quelle-melden/` (form is not inlined in the footer).
- **Fields:** required source/site **URL**; optional short note; optional email for Rückfragen.

### 3.9 Contact retention

Optional `kontakt` is purpose-bound («nur für Rückfragen zu dieser Meldung»). **Automatically cleared** when `status` becomes `erledigt` or `abgelehnt` (PB hook or equivalent server-side path — not an honor-system field clear). No separate age cap in this slice.

### 3.10 Spam

Honeypot (innocuous name; never stored) + ~**5** submissions per **hashed IP** per **10 minutes** in the relay. No Captcha. Rate-limit state is short-TTL only — not a PocketBase field. Generic error redirect on limit.

### 3.11 Prioritization

When ≥3 Meldungen for the same `eintrag_id` have `kategorie=nicht_mehr` and `status ≠ abgelehnt`, mark them **`priorisiert`** in the moderation list (badge/sort). **Never** auto-depublish. No other auto-priority rules in MVP.

### 3.12 Caddy path

PocketBase (and admin UI) under **`/pb/`** on the same host. Update `docs/deploy/caddy-node.example.caddyfile` (or successor) and CSP so `form-action` / `connect-src` stay same-origin. No foreign form hosts.

### 3.13 Org Rückkanal

**Deferred** (§10). Not built in Block 3.

---

## 4. Architecture

```
Visitor form (static HTML, same origin)
    POST → thin relay (honeypot, rate-limit, validate)
        → PocketBase collection meldungen (status: eingereicht)
        → Infomaniak SMTP → MODERATION_EMAIL
    → 303 → /de/meldung/danke/  |  /de/meldung/fehler/

Moderator (PocketBase Admin /pb/_/)
    reviews queue; priorisiert sort/filter
    on confirm: hand-edit data/<entitaet>/… , manuell_bearbeitet: true
    status → bestaetigt → erledigt  (or abgelehnt)
    kontakt cleared on erledigt | abgelehnt

Caddy: static dist + Node SSR + reverse_proxy /pb/* → PocketBase
```

**Boundary:** `core/pocketbase/` holds PB migrations/collections/docs (replacing the one-line placeholder README). Relay lives with the web deploy story under `core/web/` or a documented sibling — plan picks the tree. Python pipeline code is untouched except where tests assert `manuell_bearbeitet` still holds (already true).

---

## 5. PocketBase collection `meldungen`

Public clients **never** list/read Meldungen. Only the relay creates; moderators use Admin API/UI.

| Field | Type | Notes |
|-------|------|--------|
| `typ` | select | `korrektur` \| `quelle` \| `einzelerfassung` (UI unused for last) |
| `eintrag_id` | text? | required if `typ=korrektur` |
| `eintrag_titel` | text? | snapshot at submit |
| `eintrag_source` | text? | source id + URL snapshot |
| `eintrag_stand` | text? | Stand snapshot |
| `kategorie` | select? | required if korrektur: `nicht_mehr` \| `zeit` \| `ort` \| `kategorie` \| `unvollstaendig` \| `anderes` |
| `freitext` | text? | optional |
| `quelle_url` | url? | required if `typ=quelle` |
| `kontakt` | email? | optional; cleared on `erledigt`/`abgelehnt` |
| `status` | select | `eingereicht` \| `bestaetigt` \| `abgelehnt` \| `erledigt` (default `eingereicht`) |
| `priorisiert` | bool | default false; maintained per §3.11 |
| `eingegangen_am` | date | set on create |

System: PocketBase `id`, `created`, `updated`. Moderator auth = PocketBase admin users (≠ public accounts).

**Priority maintenance:** relay or a small admin-side hook/script recalculates `priorisiert` for the affected `eintrag_id` when a korrektur `nicht_mehr` is created or its status changes to/from `abgelehnt`. Exact hook location is an implementation-plan detail; behaviour is normative.

---

## 6. Public forms & copy

### 6.1 Korrekturhinweis

On every Treffpunkt / Aktivität / Ressource detail page, replace the 2.3 placeholder (`Stimmt etwas nicht?` + «Formular noch nicht verfügbar», no `<form>`) with a real form.

- No modal, no login.
- Prefill (visible confirmation + hidden inputs): `eintrag_id`, title, source+link, Stand.
- Required: chip group «Was stimmt nicht?» (values in §5).
- Optional: Ergänzung (`freitext`), E-Mail (`kontakt`) with purpose text.
- No SLA / Arbeitstage language.

Acceptance bar from concept: **two clicks + submit** must suffice.

### 6.2 Quellenhinweis

Chrome link (e.g. footer) on every page to `/de/quelle-melden/`. That page hosts the form: required URL, optional freitext, optional email. Same POST → danke/fehler pattern.

### 6.3 Public routes (forms & results)

| Route | Purpose |
|-------|---------|
| `/de/quelle-melden/` | Quellenhinweis form (linked from chrome) |
| `/de/meldung/danke/` | Thanks + short process text (Prüfung; optional manuelle Rückfrage) |
| `/de/meldung/fehler/` | Generic failure (validation, rate-limit, upstream) — no internal detail leak |

Undecorated existing UI (`system-ui` / current CSS) is acceptable until 2.9. Forms must be keyboard-usable and labeled.

---

## 7. Operator workflow

1. Mail arrives at `MODERATION_EMAIL` with typ, key fields, link into `/pb/_/`.
2. Open Meldung in PocketBase Admin; check Quellwebsite (or tip URL).
3. Set `bestaetigt` or `abgelehnt`.
4. If confirmed correction: edit canonical JSON; set `manuell_bearbeitet: true`; rebuild/publish as usual.
5. Set `erledigt` (or leave `abgelehnt`); `kontakt` is cleared automatically (§3.9).

No Meldung content is rendered into public templates from PocketBase.

---

## 8. Deploy, secrets, CSP

- Caddy: `reverse_proxy /pb/*` → PocketBase; keep static + Node SSR rules.
- Env (not in repo): PocketBase admin/API credentials for the relay, `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS` (or equivalent), `SMTP_FROM`, `MODERATION_EMAIL`, instance/site URLs as already used.
- CSP: no new third-party hosts; form posts same-origin only.
- Update deploy docs / example Caddyfile as part of implementation.

---

## 9. Testing & acceptance

### 9.1 Automated (CI)

- Relay: honeypot rejection; rate-limit; field validation matrix for korrektur vs quelle; redirect targets.
- On terminal status transition, `kontakt` cleared (unit with mock PB or pure function).
- Priority rule: third independent `nicht_mehr` sets `priorisiert`; `abgelehnt` does not count; never triggers publish/depublish.
- Build/fixtures: detail HTML contains real form (not placeholder sentence); `/de/quelle-melden/`, danke, and fehler routes exist; no third-party form script `src`.
- Existing `manuell_bearbeitet` pipeline tests remain green.
- Proof instance: `core/beispiel-stadt` / mini-instance — **not** live Zürich.

### 9.2 Manual / ops smoke (not Infomaniak-gated in CI)

- Local or Docker PocketBase: submit korrektur + quelle → row in Admin → mail adapter dry-run or test sink.
- Confirm `/pb/` only on same host in example Caddy config.

### 9.3 Concept bar

- Two clicks + submit, no registration.
- No public publication of Meldungen without moderation.
- a11y baseline for forms (keyboard, labels).

---

## 10. Explicit later to-dos (not Block 3 delivery)

1. **Einzelerfassung** — public form + field spec once moderation capacity supports reviewing new entities.
2. **Organisation Rückkanal** — prepared mail to Organisation on confirmed error.
3. **Apply script** — structured Meldung → patch `data/` + `manuell_bearbeitet`.
4. **Automated melder mail** — ack and/or outcome when `kontakt` present.
5. **Block 4** — Mail-Abo UI reusing SMTP adapter (+ HMAC signing primitive shared with future Magic Link; build carefully, do not implement Stufe 2 here).
6. Restyle forms after **Block 2.9** Design-System lands.

---

## 11. Open implementation-plan items (not product-open)

These do not reopen product decisions; the plan must pick concrete files/commands:

- Relay process topology (path under `core/web` vs sibling; URL path for POST).
- Honeypot field name.
- Exact Infomaniak SMTP host/port defaults in env example.
- Whether priority recalculation runs in relay after create only, or also on Admin status change (hook/cron).
- PocketBase version pin and migration layout under `core/pocketbase/`.
