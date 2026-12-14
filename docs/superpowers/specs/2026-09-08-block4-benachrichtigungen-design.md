# chreisplus Block 4 — Filterbasierte Benachrichtigungen

Date: 2026-09-08  
Status: accepted
Authoritative source: [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406), *Teil E → Benachrichtigungen*  
Field reference: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)  
Handover: `docs/superpowers/handovers/2026-09-08-block4-benachrichtigungen.md`

Binding dependencies:

- `docs/superpowers/specs/2026-09-01-block2.5-filter-design.md`
- `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md`
- `docs/superpowers/specs/2026-09-07-block2.9-theming-design.md`
- `docs/superpowers/specs/2026-09-07-block3-erfassung-design.md`

This document specifies Block 4 only: contextual entry points to existing ICS files and filter-based email subscriptions with Double Opt-in, signed management links, weekly/monthly no-empty delivery, full deletion on unsubscribe, seven-day pending cleanup, and deletion after three consecutive confirmed hard bounces.

Where this spec and the concept disagree on meaning, the concept wins. Where field names or types disagree, the field reference wins. Accepted Block 1–3 and Block 2.1–2.9 decisions remain binding except for narrow integration changes named here.

## 1. Goal

A visitor subscribes to a canonical browse scope, not an account. They browse List, Map, or Agenda; use an existing exact ICS feed where possible or submit email and frequency; explicitly confirm; receive only non-empty digests; and manage or delete that exact Abo without login.

Success is the executable inventory in §10, offline against `core/beispiel-stadt` and mini fixtures with mocked PocketBase, SMTP, and IMAP.

## 2. Non-goals and follow-ups

Not Block 4:

- rebuilding, renaming, or broadening existing ICS generation;
- combined-filter or dynamic ICS;
- search subscriptions;
- email-wide subscription overview;
- push, service workers, organisation Magic Links, or accounts;
- tracking, cookies, Captcha, campaigns, or person segmentation;
- cost, nearby, language, or new taxonomy filters;
- Python filter reimplementation;
- live Zürich as automated proof.

Post-MVP follow-ups:

1. `/de/suche/?q=…` subscriptions after a reproducible server-side search contract exists.
2. Email-wide Abo overview protected by fresh email verification.

## 3. Closed decisions

### 3.1 Canonical scope

Store only `filter_pfad` plus integer `filter_version` (`1`). Parse it at use time through the matching versioned parser and evaluate it through existing filter helpers. Future grammar changes preserve v1 or migrate explicitly.

`/` is the v1 whole-catalog sentinel. The shared parser gains an explicit subscription/root option; public URL behaviour does not change.

Before storage:

- reset page to 1;
- remove `zeit`;
- preserve type, sorted categories, and quartier;
- collapse equivalent List/Map mounts;
- normalize typeless Agenda to `aktivitaet`.

Unfiltered whole-catalog hubs are subscribable. Time facets and search are not. Whole catalog means Treffpunkt, Aktivität, and Ressource; Organisation remains excluded by `applyFilter`.

Scope summaries reuse existing heading grammar, labels, and names. No Block 4 copy of category OR, facet AND, inherited quartier, or type matching is allowed.

### 3.2 Closing panel and ICS

A themed closing panel appears after content/pagination and before `SiteFuss` on List, Map, Agenda, unfiltered hubs, and valid zero-result pages. Zero-result copy invites notification when something is added.

Mail-Abo is always offered. ~~«In den Kalender» appears only when an existing ICS exactly represents the normalized activity scope.~~

**Changed 2026-11-12 (Abo am Filtersatz):** every Aktivitäten scope gets a calendar. `GET /de/kalender/filter/<filter_pfad>` (server-rendered, `prerender = false`) parses the canonical v1 path with `parseAboFilter`, evaluates it with `applyFilter` (no time window, past included, like `export/aktivitaeten.ics`) and returns `text/calendar` named «Chreis+: <scope>» with `Cache-Control: public, max-age=3600`. Treffpunkt, Ressource, and whole-catalog scopes have no dates and answer 404; the panel offers only Mail there. The panel links the calendar with `webcal://` when `CHREISPLUS_SITE` is set, plus the https address for Google Kalender. Because the route reuses `applyFilter`, Kreis and inherited Quartier match the page exactly. The static `export/*.ics` files stay as open data but are no longer linked from the panel. This supersedes the non-goal “combined-filter or dynamic ICS” in §2.

### 3.3 Form and duplicate handling

The Mail form is always visible in the panel (changed 2026-11-12; it was a `<details>` disclosure «Neues dazu per Mail»). Weekly is preselected. User-entered fields are exactly:

1. email;
2. `frequenz`: `woechentlich` or `monatlich`.

The invisible honeypot is not a user field. Filter path/version are server-validated; the server never trusts a client heading. The same-origin Astro endpoint reuses hashed-IP limiting and honeypot patterns. Responses never reveal whether an address exists.

An exact duplicate has the same normalized email, path, version, and frequency. Keep one row: resend confirmation if pending or management mail if confirmed, with the same generic browser response. Different scopes/frequencies at one email remain independent.

### 3.4 Double Opt-in

`bestaetigt_am = null` means inactive. The signed confirmation GET opens an interstitial; activation requires POST so mail scanners cannot confirm through prefetch.

Confirmation sets `bestaetigt_am` and `letzte_pruefung_am` to the current instant, then computes `naechster_lauf_am`. Earlier inventory is never part of the first digest. Confirmation is idempotent. Delete unconfirmed rows after seven days.

### 3.5 Signed links

Use versioned HMAC-SHA256 tokens containing format version, key ID, Abo ID, purpose, issued-at, and confirmation expiry where applicable. Payloads contain no email or filter. Encode with base64url and compare signatures in constant time.

Public-link purposes are `confirm`, `manage`, and `unsubscribe`; one cannot substitute for another. A separate `bounce` purpose signs envelope correlation tags containing the rolling delivery key and a 14-day expiry. Confirmation expires after seven days. Manage/unsubscribe remain valid until deletion while their signing key is accepted. Accept current and previous secrets during planned rotation; issue only with current.

Fully retiring a compromised or superseded key intentionally invalidates its remaining links. The holder can submit the same canonical Abo form again; exact-duplicate handling privately sends a fresh management link signed by the current key. Do not retain an unbounded historical keyring or add per-Abo token secrets.

Invalid, expired, deleted, and replayed tokens render privacy-neutral states. No signed GET activates or deletes.

### 3.6 Management and deletion

The signed management page exposes only its exact Abo: German scope, frequency, email, frequency change, verified email replacement, and unsubscribe.

Frequency changes apply immediately and recompute the next due time without resetting the comparison boundary. Email change creates a pending replacement; the old Abo stays active until replacement confirmation, then is deleted. If the old row disappeared meanwhile, the replacement can still activate.

Unsubscribe GET shows an interstitial. POST verifies again and physically deletes the exact row. There is no inactive flag, suppression list, tombstone, or cross-Abo deletion.

### 3.7 Cadence and boundaries

- Weekly: due from Monday 00:00 Europe/Zurich.
- Monthly: due from the first day 00:00 Europe/Zurich.
- Wall-clock scheduling preserves 00:00 across DST.
- The due time must lie before the daily batch (after the 03:00 UTC harvest, 04:00/05:00 Zurich). It was 07:00 until December 2026, which that day's run missed, so every digest went out a day late.

A due check compares `first_seen` in `(letzte_pruefung_am, build_instant]`. On a completed no-hit check, advance the check boundary and next due time without mail. On SMTP acceptance, also set `letzter_versand_am`. On SMTP failure, advance neither, so the next daily batch retries.

### 3.8 Digest and retry

Digest order is deterministic (`first_seen`, then existing title order). Include at most 10 additions, then a continuation link. Each item has title, type, short context, source attribution, and detail link.

Provide equivalent single-column HTML and plain text. Every digest contains distinct manage and unsubscribe links. No remote images/resources, tracking pixels, open/click tracking, or UTM injection.

A per-record transactional PocketBase lease prevents concurrent workers; PATCH-then-read is not sufficient compare-and-set. Use a deterministic Message-ID for the Abo and comparison window. State advances only after SMTP acceptance: additions are not intentionally skipped, but SMTP cannot eliminate one duplicate if a process crashes after acceptance and before PocketBase updates.

### 3.9 Bounce evidence

[Infomaniak documents final delivery-failure emails](https://www.infomaniak.com/en/support/faq/858/fixing-an-email-issue-following-an-error-report), not a transactional bounce webhook. Poll a dedicated DSN mailbox and correlate messages through a signed per-Abo/per-delivery envelope return address.

Count only final RFC 3464-style failures with `Action: failed` and `Status: 5.x.x`. Ignore delayed/temporary reports. Processed DSNs are deleted.

Infomaniak may retry for up to three days. A previous accepted send with no final DSN after that window plus one day breaks the consecutive-bounce streak. Three consecutive confirmed hard bounces delete that exact Abo. A successful email replacement starts a new independent counter.

Retain only rolling operational fields, not delivery history.

### 3.10 Runtime owner

Astro SSR owns public endpoints. A Node/TypeScript command runs after the daily build and owns pending cleanup, DSN processing, due evaluation, and delivery. It directly reuses TypeScript filter/entity modules.

Extract generic SMTP transport/config from moderation-specific content. Moderation and Abo mail renderers remain separate. Python is unchanged.

## 4. Architecture and layout

```text
Browse scope
  → AboPanel.astro
  → POST /de/abo/anmelden/
  → PocketBase abos (pending)
  → SMTP confirmation

Signed link
  → GET interstitial
  → POST confirm/manage/delete
  → exact PocketBase row

Daily build
  → Node Abo batch
      → pending cleanup
      → IMAP DSN processing
      → loadEntities + parseFilterPath + applyFilter
      → SMTP non-empty digest
      → rolling PocketBase state
```

Expected boundaries:

```text
core/web/src/components/AboPanel.astro
core/web/src/lib/mail/                 # extracted SMTP transport/env boundary
core/web/src/lib/abo/
  canonical-filter.ts
  env.ts
  token.ts
  validate.ts
  pocketbase.ts
  schedule.ts
  select-additions.ts
  delivery.ts
  bounce.ts
  mail.ts
core/web/src/pages/de/abo/
  anmelden.ts
  bestaetigen.astro
  verwalten.astro
  beenden.astro
  hinweis.astro
core/web/src/scripts/abo-batch.ts
core/pocketbase/pb_migrations/<timestamp>_abos.js
core/pocketbase/pb_hooks/abos.pb.js       # authenticated transactional lease acquire/release
core/web/test/abo-*.test.ts
```

Exact filenames may follow established conventions. Keep pure policy functions separate from Astro, PocketBase HTTP, SMTP, and IMAP adapters.

## 5. PocketBase collection `abos`

All list/view/create/update/delete rules are `null`. Browser code never calls PocketBase. The existing server-only PocketBase credential accesses the collection.

| Field | Type | Rule |
|---|---|---|
| `email` | email, required | trimmed and lower-cased for identity/dedup |
| `filter_pfad` | text, required | `/` or canonical v1 suffix |
| `filter_version` | number, required | integer `1` |
| `frequenz` | select, required | `woechentlich` or `monatlich` |
| `bestaetigt_am` | date | null while pending |
| `letzte_pruefung_am` | date | exclusive lower `first_seen` boundary |
| `letzter_versand_am` | date | actual accepted content mail only |
| `naechster_lauf_am` | date | next local-cadence instant |
| `hard_bounces` | number, required | integer ≥0 |
| `letzter_versand_schluessel` | text | rolling delivery correlation key |
| `letzter_hard_bounce_schluessel` | text | rolling consecutive-bounce evidence |
| `versand_lease_token` | text | short-lived worker ownership |
| `versand_lease_bis` | date | stale-lease recovery |
| `ersetzt_abo_id` | text | old exact Abo during email replacement |

PocketBase supplies `id`, `created`, and `updated`. Add indexes for due/pending scans and a unique composite index over normalized `email`, `filter_version`, `filter_pfad`, and `frequenz`.

No token, event, delivery-history, person, or suppression collection is added.

If a management frequency change would collide with an existing exact Abo under the unique index, leave both rows unchanged and show an exact-Abo management error; never merge or delete a different row implicitly.

## 6. Public routes

| Route | Method | Purpose |
|---|---|---|
| `/de/abo/anmelden/` | POST | validate, deduplicate, store pending, send private mail |
| `/de/abo/bestaetigen/` | GET | validate token and show confirmation interstitial |
| `/de/abo/bestaetigen/` | POST | activate pending Abo |
| `/de/abo/verwalten/` | GET | show exact authorized Abo |
| `/de/abo/verwalten/` | POST | change frequency or start email replacement |
| `/de/abo/beenden/` | GET | show deletion interstitial |
| `/de/abo/beenden/` | POST | delete exact Abo |
| `/de/abo/hinweis/` | GET | generic submission/result guidance |

Tokens may arrive in a GET query and are copied into hidden POST fields. Forms are semantic, labelled, keyboard-usable, and work without client JavaScript. Caddy proxies `/de/abo/*` to Astro Node before static handling and preserves the trusted client-IP boundary used by rate limiting.

## 7. Batch algorithm

At a supplied clock/build instant:

1. Delete every unconfirmed row with `created < now - 7 days`.
2. Poll and process final DSNs; delete each processed mailbox message.
3. List confirmed Abos with `naechster_lauf_am <= now`.
4. For each Abo, acquire a unique expiring lease and read it back; continue only if ownership remains.
5. Parse its versioned filter and load the canonical joined entity set.
6. Select matches through `applyFilter`, then additions through `first_seen`.
7. If none: advance `letzte_pruefung_am` to the build instant, compute next due, release lease.
8. If additions exist: render at most 10, send with deterministic Message-ID and signed envelope return address.
9. After SMTP acceptance: advance check boundary, `letzter_versand_am`, delivery key, and next due; release lease.
10. On failure: retain boundaries/due time, release or expire the lease, log only Abo ID and error class, and continue.

The batch exits non-zero for invalid global configuration or inability to load the canonical dataset. Per-Abo parse/storage/mail failures are isolated and summarized without personal data.

## 8. Environment and deployment

Existing server-only variables remain: `PB_URL`, `PB_API_TOKEN`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`.

Add server-only configuration for:

- current HMAC key ID and secret;
- optional previous HMAC key ID and secret;
- Abo rate-limit salt;
- public bounce envelope domain/address;
- IMAP host, port, TLS mode, user, and password.

No variable uses `PUBLIC_*`. Startup validation rejects incomplete key pairs, reused current/previous IDs, invalid ports, non-TLS production mailbox configuration, or a bounce address outside the configured domain.

The production run order is:

```text
daily data build → site build/deploy snapshot → Abo batch
```

Weekly/monthly cadence does not reduce the daily build requirement. Document one systemd/cron command; do not add a second daemon or Python runner.

## 9. Privacy, abuse, and failures

- No account, profile, session, password, cookie, or cross-Abo history.
- No third-party browser resource or public secret.
- No token, email, mail body, or DSN body in application logs.
- Honeypot submissions receive the generic success response and create nothing.
- Rate-limited/invalid submissions receive generic browser states.
- Confirmation-mail failure leaves a pending row eligible for duplicate-triggered resend and seven-day cleanup.
- Invalid saved filter versions are never guessed; skip and report the Abo ID operationally.
- Email replacement never deactivates the old Abo before new confirmation.
- Unsubscribe deletes the row completely.
- DSN mailbox content is deleted after successful classification; unparseable messages are quarantined operationally without copying them into PocketBase.

## 10. Verification and acceptance

### 10.1 Unit tests

- v1 root/type/category/quartier canonicalization, page/time removal, Agenda normalization, and parse/serialize round trips;
- exact ICS eligibility and suppression of broader/non-equivalent feeds;
- email/frequency validation and exact duplicate key;
- token tampering, purpose separation, bounce-tag correlation, expiry, current/previous key rotation, and replay states;
- Zurich weekly/monthly scheduling across DST;
- confirmation-time first boundary;
- `first_seen` open/closed boundaries, deterministic order, 10-item cap, and no-hit result;
- lease ownership and stale recovery;
- SMTP failure leaves boundaries unchanged; success advances rolling state;
- HTML/plain confirmation, management, and digest content parity;
- no remote resources, pixels, or tracking links; the only mail-body image is the instance logo, sent inside the mail as an inline (CID) attachment (changed 2026-12-11);
- RFC 3464 hard, soft, delayed, malformed, duplicate, and wrong-Abo DSN fixtures;
- no-final-DSN grace reset and third-consecutive-hard-bounce deletion.

### 10.2 Endpoint and adapter tests

With mocked PocketBase/SMTP/IMAP:

- pending create, exact dedup, generic responses, honeypot, and rate limit;
- GET confirmation does not activate; POST does;
- inactive Abo never enters delivery;
- frequency update affects only exact Abo;
- email replacement keeps old active, then deletes old after confirmation;
- unsubscribe GET does not delete; POST deletes exact record;
- multiple Abos at one email remain independent;
- batch isolates one Abo failure and sends no empty digest.

### 10.3 Build, UI, and accessibility

Against mini fixtures and `core/beispiel-stadt`:

- closing panel on List, Map, Agenda, hubs, and zero-result SSR;
- panel follows content/pager and precedes footer;
- scope text matches canonical normalized state;
- form has exactly email/frequency as presented user fields;
- `<details>` and all management states work without JS;
- existing Block 2.9 tokens/components are used; no ad-hoc colour/font system;
- representative desktop/mobile routes pass the existing axe/WCAG inventory;
- keyboard focus and labels are correct;
- no foreign browser URL, cookie, or `PUBLIC_*` secret.

Run the Impeccable detector once over changed UI targets, then one bounded desktop+mobile visual pass and at most one confirmation pass.

### 10.4 PocketBase and ops

- migration creates admin-only `abos` with exact fields/indexes;
- anonymous CRUD is rejected;
- bounded disposable PocketBase smoke covers create/confirm/delete;
- Caddy example proxies Abo routes and keeps `/pb/` same-origin;
- documented mocked mail/DSN smoke needs no Infomaniak credentials in CI.

### 10.5 Product acceptance

1. Mail-Abo activates only after signed confirmation POST.
2. Unconfirmed Abo never receives content mail.
3. Every content mail links to management and exact-Abo deletion without login.
4. Unsubscribe physically deletes the PocketBase row.
5. Due Abo with no additions sends no mail.
6. UI and batch reuse the existing filter contract.
7. Pending rows older than seven days are deleted.
8. Three consecutive confirmed hard bounces delete the exact Abo.
9. Multiple Abos for one email remain independent.
10. Public and management states pass keyboard and axe/WCAG checks.
11. No third-party browser resource, cookie, tracker, or public secret is added.
12. CI remains offline and credential-free.

## 11. Dependency consumers recorded from Graphify

The implementation plan must account for:

- `filter/state.ts`, `filter/parse.ts`, `filter/apply.ts`, `filter/heading.ts`, and filter path/href helpers;
- `ListeSeite.astro`, `KarteSeite.astro`, `AgendaSeite.astro`, their catch-all routes, sitemap/path helpers, and SSR parity tests;
- `load-entities.ts`, detail accessors/paths, list sorting, and `first_seen`;
- `export/build.ts`, existing ICS paths, and the stored-vs-inherited quartier mismatch;
- `meldung/env.ts`, `meldung/mail.ts`, PocketBase HTTP patterns, spam primitives, and Astro relay conventions;
- PocketBase migrations/hooks, Caddy routing, package scripts, build fixtures, and accessibility inventories.

## 12. Required working method and model policy

- Query the existing Graphify graph before finalizing the implementation plan for filter parsing, view rendering, ICS, `first_seen`, PocketBase, SMTP, deployment, and tests. Refresh and query it again after implementation.
- Use Impeccable for the closing subscription panel, filter summaries, confirmation/error/management/unsubscribe states, responsive email presentation, and bounded final visual QA.
- Preserve the Block 2.9 theme contract; do not introduce ad-hoc colours, fonts, spacing, or components.
- Default ordinary implementation tasks to Composer or another available Cursor-owned model.
- Use a Frontier model only for independent review of token lifecycle, privacy, bounce handling, mail idempotency, and final architecture, or for a concrete difficult blocker an ordinary implementation pass could not resolve.
- Keep implementer and reviewer independent. A reviewer must not approve its own implementation pass.
- Never silently substitute an unavailable requested model; use only models exposed by the current Cursor session.
- Execute implementation through Superpowers subagent-driven development or executing-plans, with TDD and verification-before-completion.

## 13. Spec self-review

- [x] No required TBD/TODO placeholders.
- [x] Search and email-wide overview are explicit follow-ups, not hidden scope.
- [x] ICS is reused and never regenerated by Block 4.
- [x] Root and Agenda normalization are explicit.
- [x] Confirmation/deletion GET requests are non-mutating.
- [x] SMTP exactly-once limits are stated honestly.
- [x] Bounce evidence matches documented Infomaniak failure-mail behaviour.
- [x] Storage has no account or delivery-history model.
- [x] Tests make all handover acceptance criteria executable.
- [x] Graphify, Impeccable, implementation-model, and independent Frontier-review requirements are explicit.
