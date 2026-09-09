# Handover — start Block 4 (Benachrichtigungen)

**Modellklasse:** Frontier (extern) für Brainstorm, Spec und Plan — die anschliessende Umsetzung gehört in eine Session auf Cursor-Modell. Siehe [`AGENTS.md`](../../../AGENTS.md).

Paste this into a **new** Cursor chat on repo `Urban-Equipe/chreisplus`, branch
`main`. Invoke Superpowers (**brainstorming → accepted spec → implementation
plan**) before writing code. Use **Graphify** for dependency analysis and
**Impeccable** for the subscription UI, mail presentation and bounded visual
QA. Do not reopen completed Block 1–3 or Block 2.1–2.9 decisions.

**This session is only Block 4.** It completes filter-based mail subscriptions.
ICS exports already exist and must not be rebuilt. Do not include push
notifications, organisation Magic Links, accounts, cost filters, nearby search
or other post-MVP work.

---

You are continuing **chreisplus** (Urban Equipe): a directory of socio-cultural
places, activities and resources in Zürich. It is not Decidim, not n8n and not
a newsletter product. There are **no user accounts, profiles, passwords,
sessions, comments, tracking pixels or cookies**.

## Who / repo

- GitHub: `https://github.com/Urban-Equipe/chreisplus` (private).
- Start from `main`; create a feature branch for Block 4.
- Current completed baseline: `main` at merge commit `75ac726` (2026-09-08).
- Block 3 was merged through PR #19 at `38639bb`.
- Block 2.9 was merged through PR #24 at `75ac726`.
- Python lives only under `core/pyproject.toml`; CLI:
  `uv run --project core chreisplus`.
- Astro lives under `core/web/`; `CHREISPLUS_INSTANCE` is required.
- Deployment target is the own Infomaniak Public Cloud server behind Caddy.
  No GitHub Pages, Netlify, Cloudflare Pages or Vercel.
- PocketBase is served below `/pb/` on the same origin. Astro Node SSR owns
  server-side form endpoints.
- The automated proof instance remains **`core/beispiel-stadt`**. Shared core
  code must never import or hardcode `instance-zuerich`.

Authoritative product documents:

- [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406)
  — *Teil E → Benachrichtigungen*, *Benachrichtigungs-Abos*, *Ablauf beim
  Mail-Abo*, *Versand*, *Missbrauch und Datenschutz*, *Abnahmekriterien →
  Erfassung und Benachrichtigungen*, *Block 4 — Benachrichtigungen*.
- [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)
  — `first_seen`; Abo fields defer to the technical concept.
- Block 2.5 filter contract:
  `docs/superpowers/specs/2026-09-01-block2.5-filter-design.md`.
- Block 2.2 ICS contract:
  `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md`.
- Block 2.9 theme and UI contract:
  `docs/superpowers/specs/2026-09-07-block2.9-theming-design.md` and
  `docs/superpowers/specs/2026-09-07-block2.9-reference-layout-redesign-design.md`.
- Block 3 write path and mail foundation:
  `docs/superpowers/specs/2026-09-07-block3-erfassung-design.md`.

Where this handover and the technical concept disagree on meaning, the concept
wins. Where field names or types disagree, the field reference wins. Accepted
Block 1–3 and Block 2.x specs remain binding until a new accepted Block 4 spec
explicitly changes a Block 4 integration point.

## Block map

| Block | Package | Status |
|---|---|---|
| 1 | Data pipeline and canonical store | complete |
| 2.1–2.9 | Presentation, exports, filters, map, agenda, search, theming | complete |
| 3 | Meldungen, PocketBase, moderation relay and SMTP notification | complete |
| **4** | **ICS entry points and filter-based mail subscriptions** | **do this** |
| later | Push, organisation Magic Links, nearby search, cost filter | out of scope |

Block 4's dependencies are now present:

```text
Block 2 filter URL + first_seen + ICS
                 \
                  → Block 4 mail subscriptions
                 /
Block 3 PocketBase + same-origin relay + SMTP
```

## What already exists — do not rebuild

### Filter and view contract (Block 2)

- List, map and agenda share one canonical filter grammar and preserve the
  filter state across view switches.
- Filter chips are real links and work without JavaScript.
- Valid hit filter pages are prerendered; valid zero-hit pages use the same
  parser and components through Node SSR.
- The subscribed scope must be derived through the existing parser and filter
  helpers, not through a second Block 4 interpretation.
- `first_seen` already exists on canonical entities and is stable across
  pipeline updates.

### Calendar path (Block 2.2)

- Static ICS exports already exist, including scoped feeds.
- ICS stores no personal data and remains the preferred first option.
- Block 4 may add or refine a contextual **«In den Kalender»** entry point, but
  must not create a second ICS generator or change existing export URLs without
  an accepted spec decision.

### PocketBase and mail foundation (Block 3)

- PocketBase v0.40.2 runs behind same-origin Caddy `/pb/`.
- Existing `meldungen` collection is admin-only.
- `POST /de/meldung/senden/` is a thin Astro SSR relay.
- Shared operational primitives already exist under
  `core/web/src/lib/meldung/`: environment validation, PocketBase HTTP access,
  SMTP via Infomaniak/nodemailer, hashed-IP rate limiting and honeypot handling.
- Block 3's `mail.ts` is moderation-specific. Reuse or extract its transport
  and environment boundary; do not reuse moderation message content as an Abo
  abstraction.
- Existing SMTP environment includes `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASS` and `SMTP_FROM`.
- Secrets are server-side only and must never use a `PUBLIC_*` name.

Relevant files:

```text
core/web/src/lib/filter/
core/web/src/lib/zeit/
core/web/src/lib/export/ics.ts
core/web/src/lib/load-entities.ts
core/web/src/components/ListeSeite.astro
core/web/src/components/KarteSeite.astro
core/web/src/components/AgendaSeite.astro
core/web/src/lib/meldung/
core/pocketbase/
docs/deploy/caddy-node.example.caddyfile
```

Use Graphify before finalising this list; record any additional consumers in
the Block 4 plan.

## Binding Block 4 product contract

### Principle

**A filter is subscribed, not an account.** There is no registration, password,
profile or session.

The calendar path is offered first because it solves the same need without
storing personal data. Mail subscriptions are the alternative for people who
do not want a calendar subscription.

### Public flow

1. A visitor builds a filtered list, map or agenda view. The URL contains the
   scope: quartier, categories and, where supported, search.
2. At the end of the filtered view, show **«Neues dazu per Mail»** beside
   **«In den Kalender»**.
3. The form has exactly two user-entered fields:
   - email
   - frequency: weekly or monthly
4. The subscribed filter is shown in clear German text, for example:
   **«Spielen und Machen in Wipkingen»**.
5. Submission starts Double Opt-in. The subscription is inactive until the
   signed confirmation link is used.
6. Every delivery contains a signed management link for changing or ending
   that one subscription, without login or password recovery.

### Stored model from the concept

```text
abo:
  id
  email
  filter
  frequenz          # woechentlich | monatlich
  bestaetigt_am
  letzter_versand_am
```

No name, profile or cross-subscription history. Multiple subscriptions using
the same email remain independent and are not linked into a person record.

The accepted Block 4 spec may add the minimum technical fields needed for
Double Opt-in, expiry, bounce handling and idempotent delivery, but it must not
quietly create an account model or behavioural history.

### Batch delivery

- Delivery is a batch step after the daily data build.
- For each due active subscription, evaluate its saved canonical filter against
  the new dataset.
- Determine additions using `first_seen` and the subscription's delivery
  boundary.
- **If there is nothing new, send no mail.**
- Weekly and monthly frequency do not reduce the daily build requirement.

### Abuse, privacy and lifecycle

- Double Opt-in prevents subscriptions of third-party addresses.
- Subscription form: honeypot plus IP rate limit; no Captcha.
- Delete unconfirmed subscriptions after seven days.
- Delete a subscription after three hard bounces.
- Unsubscribe deletes the record completely, not merely an `active=false` flag.
- No tracking pixel, open tracking or click tracking.
- Do not retain a delivery-history profile.

### Signed links

The concept calls for an HMAC over the Abo ID with a server secret. This is the
same future primitive needed by organisation Magic Links, but **Block 4 does
not implement organisation editing or Ausbaustufe 2**. Build a narrow reusable
sign/verify boundary without adding future product behaviour.

## Acceptance criteria

At minimum, the accepted spec and plan must make these executable:

1. A Mail-Abo becomes active only after the signed confirmation link is used.
2. An inactive/unconfirmed Abo never receives a content mail.
3. Every content mail permits ending that exact Abo without login.
4. Ending an Abo deletes its PocketBase record completely.
5. A due Abo with no new matching entities sends no mail.
6. Matching uses the existing Block 2 filter contract; equivalent canonical
   filters produce the same entity set in UI and batch.
7. Unconfirmed records older than seven days are deleted.
8. Three confirmed hard bounces delete the Abo.
9. Multiple Abos for one email remain independent.
10. Forms and management states are keyboard-usable, correctly labelled and
    pass the existing axe/WCAG inventory.
11. No third-party browser resource, cookie, tracking pixel or public secret is
    introduced.
12. Tests run offline against `core/beispiel-stadt` / mini fixtures with mocked
    SMTP and PocketBase; CI needs no production credentials.

## Questions that brainstorming must close — do not guess

Ask one question at a time. Resolve these before locking the spec:

1. **Canonical saved filter:** store canonical path/query, a parsed structured
   representation, or both? Define versioning so later grammar changes do not
   silently change existing Abos.
2. **Allowed scopes:** may unfiltered hubs be subscribed? Does Block 2.8's
   search term belong to an Abo, and how is Pagefind-only search reproduced in
   the server-side batch?
3. **First delivery boundary:** confirmation time, creation time or first
   scheduled run? New subscribers must not receive the whole historical
   inventory by accident.
4. **Cadence:** exact weekday/time for weekly and calendar rule for monthly,
   using Europe/Zurich and defined DST behaviour.
5. **Management UX:** separate signed confirm/manage/unsubscribe links; whether
   destructive deletion requires an interstitial while still satisfying
   «one click from every mail».
6. **Token design:** signature payload, purpose separation, expiry, secret
   rotation and behaviour for invalid/expired/replayed links.
7. **Email change:** mutate the Abo with a fresh Double Opt-in or create a new
   Abo and delete the old one?
8. **Bounce evidence:** how hard bounces are obtained with the chosen
   Infomaniak SMTP setup (provider signal, DSN mailbox processing or another
   explicit mechanism). Do not invent a webhook that the provider does not
   offer.
9. **Retry/idempotency:** when `letzter_versand_am` advances, how retries avoid
   both duplicate mails and skipped additions.
10. **Mail content:** HTML + plain text structure, maximum item count,
    continuation link and source attribution.
11. **PocketBase rules:** exact `abos` collection fields, admin-only access,
    relay/batch credentials and cleanup mechanism.
12. **Runtime placement:** Astro SSR endpoints and Node batch command versus a
    Python runner integration. Pick one owner for filter evaluation; do not
    duplicate the TypeScript filter semantics in Python.
13. **UI placement:** exact empty/unfiltered/filter-result states for list, map
    and agenda, including mobile and reduced-motion behaviour.

## Explicitly not Block 4

- Reimplementing or renaming existing ICS exports
- Push notifications or service workers
- Organisation Magic Links / «Backend für Externe»
- User accounts, login, passwords, profiles or sessions
- Einzelerfassung UI or a custom moderation dashboard
- Newsletter campaigns, segmentation by person or behavioural profiling
- Tracking pixels, open/click measurement, cookies or foreign browser scripts
- Cost filter, nearby/geolocation search, new category taxonomy or new filter
  grammar unrelated to Abo integration
- Pipeline redesign or a second canonical data store
- Live Zürich as the automated CI proof instance

## Required working method

1. Start with **Superpowers brainstorming**. Read the authoritative Notion
   sections and this handover; ask one open question at a time.
2. No implementation before a Block 4 design spec is written, self-reviewed and
   accepted by Lars.
3. Then use Superpowers **writing-plans** and execute the plan with
   **subagent-driven development** or **executing-plans**, including TDD and
   verification-before-completion.
4. Before code edits, query the existing **Graphify** graph for filter parsing,
   view rendering, ICS, `first_seen`, PocketBase, mail and deployment
   dependencies. Refresh and query the graph after implementation.
5. Use **Impeccable** for:
   - the contextual «In den Kalender» / «Neues dazu per Mail» surface,
   - clear filter summaries,
   - confirm/error/manage/unsubscribe states,
   - responsive, accessible email and form presentation,
   - bounded final visual QA.
6. Preserve the Block 2.9 theme contract; do not introduce ad-hoc colours,
   fonts or spacing outside its tokens/components.
7. Keep tests deterministic and offline. Use real PocketBase only for a bounded
   local integration smoke; mock SMTP and PB in the normal test suite.
8. Keep commits small and do not commit `.cursor/`, `.superpowers/sdd/`,
   `graphify-out/`, browser/test output, `pb_data/`, secrets or generated
   instance state.

### Model policy

- Dispatch ordinary implementation tasks with Cursor-owned models; default to
  **Composer** where available.
- Switch to Frontier models only for concept work, independent reviews or a
  concrete technically difficult blocker that the Cursor-owned implementation
  pass could not resolve.
- Keep implementer and reviewer independent. A Frontier reviewer is justified
  for security-sensitive token lifecycle, privacy, mail idempotency and final
  architecture review; it is not the default implementer.
- Never substitute an unavailable requested model silently. Use only models
  exposed by the current Cursor session.

## Current workspace caution

At handover creation, `main` itself is up to date, but the working tree already
contains unrelated uncommitted/generated files:

- modified `.superpowers/sdd/progress.md`
- `.superpowers/brainstorm/`
- `core/web/test-results/`
- `core/web/test/fixtures/mini-instance/state/build-meta.json`
- existing untracked handovers under `docs/superpowers/handovers/`
- `graphify-out/`

Do not delete, stage or commit these blindly. Recheck `git status` before
creating the Block 4 branch and preserve user-owned files.

## Suggested first message in the new chat

> Start Block 4 (Benachrichtigungen). Read
> `docs/superpowers/handovers/2026-09-08-block4-benachrichtigungen.md` and the
> authoritative Notion chapter *Teil E → Benachrichtigungen*. Use Superpowers
> brainstorming one question at a time; no code until the Block 4 spec is
> accepted. Treat ICS, Block 2 filters/theming and Block 3
> PocketBase/SMTP/relay as completed dependencies, not work to rebuild. Use
> Graphify and Impeccable as required by the handover. Default implementation
> to Cursor-owned models and reserve Frontier models for concept, independent
> review or a genuinely difficult blocker.

Start by confirming Block 4 means **existing ICS entry points + filter-based
Mail-Abos with Double Opt-in, signed management links, weekly/monthly no-empty
delivery, full deletion on unsubscribe, seven-day pending cleanup and
three-hard-bounce deletion** — then ask how the subscribed filter should be
stored canonically.
