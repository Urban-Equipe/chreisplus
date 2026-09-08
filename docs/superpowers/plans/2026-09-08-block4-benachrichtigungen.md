# Block 4 Filter-Based Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship account-free, filter-based Mail-Abos with Double Opt-in, signed exact-Abo management, non-empty weekly/monthly digests, DSN bounce cleanup, and contextual links to existing exact ICS feeds.

**Architecture:** Keep Block 4 in the Astro/TypeScript deployment. Pure modules under `core/web/src/lib/abo/` reuse the canonical filter/entity pipeline; Astro owns public SSR endpoints; one Node command runs cleanup, DSN processing, and due delivery after the daily build. PocketBase stores only current Abo and rolling operational state.

**Tech Stack:** Node 22, TypeScript 7, Astro 5 standalone Node adapter, Vitest, PocketBase 0.40.2, nodemailer, `node:crypto`, `@js-temporal/polyfill`, `imapflow`, `mailparser`, `tsx`, Playwright/axe, Caddy.

## Global Constraints

- Authoritative spec: `docs/superpowers/specs/2026-09-08-block4-benachrichtigungen-design.md`.
- Work only on `feature/block4-benachrichtigungen`; never implement on `main`.
- Proof instance is `core/beispiel-stadt`; shared code never imports or hardcodes `instance-zuerich`.
- Reuse `parseFilterPath`, `applyFilter`, headings, joined entities, and existing `/export/*.ics` paths.
- Do not add accounts, sessions, cookies, Captcha, tracking, public secrets, dynamic ICS, or search subscriptions.
- Confirmation and unsubscribe GET requests are non-mutating; POST performs activation/deletion.
- Weekly cadence is Monday 07:00 and monthly cadence is day 1 at 07:00, `Europe/Zurich`.
- Digests contain at most 10 additions and are suppressed when empty.
- CI uses mocked PocketBase, SMTP, and IMAP and needs no production credentials.
- Preserve Block 2.9 tokens/components; run Impeccable in one bounded desktop+mobile QA cycle.
- Ordinary implementation tasks use Composer where available. Independent token/privacy/idempotency/final reviews use `claude-opus-5-thinking-high`; reviewer and implementer must differ.
- The existing Graphify graph was queried from `/Users/lars/Sites/chreisplus` because `graphify-out/` is intentionally untracked and absent from the worktree. Refresh/query Graphify after implementation from the repository checkout that owns that graph.

---

## File structure

Create focused modules:

```text
core/web/src/lib/abo/
  canonical-filter.ts   # saved v1 path, Agenda normalization, heading, exact ICS
  env.ts                # Abo/HMAC/IMAP validation
  token.ts              # purpose-separated HMAC tokens
  types.ts              # Abo records and adapter contracts
  pocketbase.ts         # typed Abo persistence operations
  schedule.ts           # Zurich next-due calculation
  additions.ts          # first_seen matching/order/cap
  mail.ts               # confirmation/management/digest HTML+text
  subscribe.ts          # create/dedup/confirm orchestration
  manage.ts             # frequency, replacement, deletion orchestration
  bounce.ts             # strict DSN classification and rolling counter
  batch.ts              # cleanup, leases, due checks, delivery
core/web/src/lib/mail/
  smtp.ts               # shared SMTP config/transport
core/web/src/components/AboPanel.astro
core/web/src/styles/abo.css
core/web/src/pages/de/abo/
  anmelden.ts
  bestaetigen.astro
  verwalten.astro
  beenden.astro
  hinweis.astro
core/web/src/scripts/abo-batch.ts
core/pocketbase/pb_migrations/1788868800_abos.js
```

Modify existing filter, entity, moderation-mail, browse-page, deployment, package, and test files only where tasks below name them.

---

### Task 1: Canonical subscription scopes and exact ICS

**Files:**
- Create: `core/web/src/lib/abo/canonical-filter.ts`
- Modify: `core/web/src/lib/filter/parse.ts:45-125`
- Modify: `core/web/src/lib/types.ts:6-13`
- Test: `core/web/test/abo-canonical-filter.test.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `FilterState`, `BrowseMount`, `parseFilterPath`, `serializeFilterPath`, `filterHeading`, `exportHref`.
- Produces:
  - `normalizeAboState(state, mount): FilterState`
  - `serializeAboFilter(state, mount): { filterVersion: 1; filterPath: string }`
  - `parseAboFilter(version, path, allowedKeys, quartierSlugs): FilterState | null`
  - `aboScopeHeading(state, labels, quartiers): string`
  - `exactCalendarHref(state, base): string | null`
  - typed `JoinedEntity.first_seen: string`

- [ ] **Step 1: Write failing canonical-scope tests**

```ts
import { describe, expect, it } from "vitest";
import {
  exactCalendarHref,
  normalizeAboState,
  parseAboFilter,
  serializeAboFilter,
} from "../src/lib/abo/canonical-filter";

const all = { typ: null, kategorien: [], quartier: null, zeit: null, page: 1 } as const;

describe("Abo canonical filter v1", () => {
  it("stores whole catalog as slash", () => {
    expect(serializeAboFilter(all, "liste")).toEqual({ filterVersion: 1, filterPath: "/" });
    expect(parseAboFilter(1, "/", new Set(["food"]), new Set(["wipkingen"]))).toEqual(all);
  });

  it("drops page/time and normalizes typeless Agenda", () => {
    expect(normalizeAboState({ ...all, zeit: "woche", page: 3 }, "agenda")).toEqual({
      ...all,
      typ: "aktivitaet",
    });
  });

  it("serializes a canonical leading/trailing-slash suffix", () => {
    expect(serializeAboFilter({
      ...all,
      typ: "aktivitaet",
      kategorien: ["make", "play"],
    }, "liste").filterPath).toBe("/aktivitaet/kategorie/make+play/");
  });

  it("offers only exact existing calendars", () => {
    expect(exactCalendarHref({ ...all, typ: "aktivitaet" }, "/")).toBe("/export/aktivitaeten.ics");
    expect(exactCalendarHref({ ...all, typ: "aktivitaet", kategorien: ["food"] }, "/"))
      .toBe("/export/kategorie/food.ics");
    expect(exactCalendarHref({ ...all, typ: "aktivitaet", quartier: "wipkingen" }, "/")).toBeNull();
    expect(exactCalendarHref(all, "/")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the focused tests and verify red**

Run:

```bash
cd core/web
npm test -- test/abo-canonical-filter.test.ts
```

Expected: FAIL because `src/lib/abo/canonical-filter.ts` does not exist.

- [ ] **Step 3: Add opt-in root parsing without changing public callers**

Change `parseFilterPath` to accept a final optional argument:

```ts
export type ParseFilterOptions = { allowRoot?: boolean };

export function parseFilterPath(
  segments: string[],
  allowedKeys: Set<string>,
  quartierSlugs: Set<string>,
  options: ParseFilterOptions = {},
): FilterState | null {
  // Keep the existing parser body.
  // Replace only the final empty-state rejection:
  if (typ === null && kategorien.length === 0 && quartier === null && zeit === null) {
    return options.allowRoot ? { typ, kategorien, quartier, zeit, page } : null;
  }
  return { typ, kategorien, quartier, zeit, page };
}
```

Add a regression to `filter.test.ts` proving `parseFilterPath([], keys, quartiers)` remains `null` and `{ allowRoot: true }` returns root.

- [ ] **Step 4: Implement the canonical Abo helper**

```ts
import { exportHref } from "../export/build";
import { filterHeading } from "../filter/heading";
import { parseFilterPath, serializeFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";
import type { BrowseMount } from "../zeit/windows";

export const ABO_FILTER_VERSION = 1 as const;

export function normalizeAboState(state: FilterState, mount: BrowseMount): FilterState {
  return {
    typ: mount === "agenda" && state.typ === null ? "aktivitaet" : state.typ,
    kategorien: [...new Set(state.kategorien)].sort((a, b) => a.localeCompare(b)),
    quartier: state.quartier,
    zeit: null,
    page: 1,
  };
}

export function serializeAboFilter(state: FilterState, mount: BrowseMount) {
  const normalized = normalizeAboState(state, mount);
  const segments = serializeFilterPath(normalized);
  return {
    filterVersion: ABO_FILTER_VERSION,
    filterPath: segments.length === 0 ? "/" : `/${segments.join("/")}/`,
  };
}

export function parseAboFilter(
  version: number,
  path: string,
  allowedKeys: Set<string>,
  quartierSlugs: Set<string>,
): FilterState | null {
  if (version !== ABO_FILTER_VERSION || !path.startsWith("/") || !path.endsWith("/")) return null;
  const segments = path === "/" ? [] : path.split("/").filter(Boolean);
  const parsed = parseFilterPath(segments, allowedKeys, quartierSlugs, { allowRoot: true });
  if (parsed === null || parsed.page !== 1 || parsed.zeit !== null) return null;
  return serializeAboFilter(parsed, "liste").filterPath === path ? parsed : null;
}

export function aboScopeHeading(
  state: FilterState,
  labels: Map<string, string>,
  quartiers: Map<string, string>,
): string {
  return filterHeading(state, labels, quartiers) || "Alle neuen Einträge";
}

export function exactCalendarHref(state: FilterState, base: string): string | null {
  if (state.typ !== "aktivitaet" || state.quartier !== null) return null;
  if (state.kategorien.length === 0) return exportHref(base, "export/aktivitaeten.ics");
  if (state.kategorien.length === 1) {
    return exportHref(base, `export/kategorie/${state.kategorien[0]}.ics`);
  }
  return null;
}
```

Add `first_seen: string` to `JoinedEntity`.

- [ ] **Step 5: Verify Task 1**

Run:

```bash
cd core/web
npm test -- test/abo-canonical-filter.test.ts test/filter.test.ts test/export.test.ts
npm run typecheck
```

Expected: all selected tests pass and TypeScript exits 0.

- [ ] **Step 6: Commit Task 1**

```bash
git add core/web/src/lib/abo/canonical-filter.ts core/web/src/lib/filter/parse.ts \
  core/web/src/lib/types.ts core/web/test/abo-canonical-filter.test.ts core/web/test/filter.test.ts
git commit -m "feat(abo): define canonical subscription scopes"
```

---

### Task 2: Purpose-separated HMAC tokens and environment

**Files:**
- Create: `core/web/src/lib/abo/token.ts`
- Create: `core/web/src/lib/abo/env.ts`
- Test: `core/web/test/abo-token.test.ts`
- Test: `core/web/test/abo-env.test.ts`

**Interfaces:**
- Produces:
  - `TokenPurpose = "confirm" | "manage" | "unsubscribe" | "bounce"`
  - `signAboToken(input, keyRing): string`
  - `verifyAboToken(token, expectedPurpose, keyRing, now): VerifyTokenResult`
  - `readAboEnv(env, { isProd }): AboEnv`

- [ ] **Step 1: Write failing security tests**

```ts
import { describe, expect, it } from "vitest";
import { signAboToken, verifyAboToken } from "../src/lib/abo/token";

const keys = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const now = new Date("2026-09-08T10:00:00Z");

describe("Abo tokens", () => {
  it("separates purposes and accepts the previous key", () => {
    const token = signAboToken({
      aboId: "abc123",
      purpose: "confirm",
      issuedAt: now,
      expiresAt: new Date("2026-09-15T10:00:00Z"),
    }, { current: keys.previous });
    expect(verifyAboToken(token, "confirm", keys, now).ok).toBe(true);
    expect(verifyAboToken(token, "manage", keys, now)).toEqual({ ok: false, reason: "purpose" });
  });

  it("rejects tampering and expiration", () => {
    const token = signAboToken({
      aboId: "abc123",
      purpose: "confirm",
      issuedAt: now,
      expiresAt: new Date("2026-09-09T10:00:00Z"),
    }, keys);
    expect(verifyAboToken(`${token}x`, "confirm", keys, now).ok).toBe(false);
    expect(verifyAboToken(token, "confirm", keys, new Date("2026-09-10T10:00:00Z")))
      .toEqual({ ok: false, reason: "expired" });
  });

  it("invalidates a token after its key is fully retired", () => {
    const token = signAboToken({
      aboId: "abc123",
      purpose: "manage",
      issuedAt: now,
    }, { current: keys.previous });
    expect(verifyAboToken(token, "manage", { current: keys.current }, now))
      .toEqual({ ok: false, reason: "key" });
  });

  it("round-trips a 14-day bounce delivery key", () => {
    const token = signAboToken({
      aboId: "abc123",
      purpose: "bounce",
      issuedAt: now,
      expiresAt: new Date("2026-09-22T10:00:00Z"),
      deliveryKey: "2026-09-08T10:00:00.000Z",
    }, keys);
    const result = verifyAboToken(token, "bounce", keys, now);
    expect(result.ok && result.payload.deliveryKey).toBe("2026-09-08T10:00:00.000Z");
  });
});
```

- [ ] **Step 2: Run tests and verify red**

Run: `cd core/web && npm test -- test/abo-token.test.ts test/abo-env.test.ts`  
Expected: FAIL because token/env modules do not exist.

- [ ] **Step 3: Implement canonical token signing**

Use `node:crypto` only. Serialize compact fields `{v,kid,sub,p,iat,exp?,d?}` to base64url JSON; sign `v1.<payload>` with HMAC-SHA256; verify the selected key ID, signature length, `timingSafeEqual`, purpose, integer timestamps, and expiry. Return only:

```ts
export type VerifyTokenResult =
  | { ok: true; payload: { aboId: string; purpose: TokenPurpose; issuedAt: Date; expiresAt: Date | null; deliveryKey: string | null } }
  | { ok: false; reason: "format" | "key" | "signature" | "purpose" | "expired" };
```

Never throw for attacker-controlled token bytes.

- [ ] **Step 4: Implement strict Abo environment parsing**

Define `AboEnv` with PocketBase URL/token, shared SMTP connection/from, public site URL, rate-limit salt, current/optional previous keys, bounce local-part/domain, and TLS IMAP configuration. Aggregate missing names like `readMeldungEnv`; require ≥32-byte HMAC secrets, distinct key IDs, valid ports, and TLS in production. Use exact non-public names:

```text
ABO_HMAC_CURRENT_KID
ABO_HMAC_CURRENT_SECRET
ABO_HMAC_PREVIOUS_KID
ABO_HMAC_PREVIOUS_SECRET
ABO_RATE_LIMIT_SALT
ABO_BOUNCE_LOCAL
ABO_BOUNCE_DOMAIN
IMAP_HOST
IMAP_PORT
IMAP_USER
IMAP_PASS
IMAP_TLS
```

Tests must prove partial previous-key pairs fail and no accepted key begins with `PUBLIC_`.

Fully retired key IDs are rejected. Recovery is the exact-duplicate form flow from Task 5, which privately issues a fresh management link under the current key; do not retain more than current+previous keys or add per-Abo secrets.

- [ ] **Step 5: Frontier token review checkpoint**

Dispatch a fresh `generalPurpose` reviewer using `claude-opus-5-thinking-high`. Give it only the accepted spec, Task 2 diff, and tests. Require findings on payload substitution, timing safety, key rotation, expiration, token leakage, scanner-prefetch safety, and malformed-input handling. The Composer implementer applies only verified findings and reruns focused tests.

- [ ] **Step 6: Verify and commit Task 2**

Run:

```bash
cd core/web
npm test -- test/abo-token.test.ts test/abo-env.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/src/lib/abo/token.ts core/web/src/lib/abo/env.ts \
  core/web/test/abo-token.test.ts core/web/test/abo-env.test.ts
git commit -m "feat(abo): add signed link and environment boundary"
```

---

### Task 3: Admin-only PocketBase collection and typed client

**Files:**
- Create: `core/pocketbase/pb_migrations/1788868800_abos.js`
- Create: `core/pocketbase/pb_hooks/abos.pb.js`
- Create: `core/web/src/lib/abo/types.ts`
- Create: `core/web/src/lib/abo/pocketbase.ts`
- Test: `core/web/test/abo-pocketbase.test.ts`
- Test: `core/web/test/abo-hook-parity.test.ts`
- Modify: `core/pocketbase/README.md`

**Interfaces:**
- Produces `AboRecord`, `AboCreate`, and `AboClient` operations:
  - `create`, `get`, `findExact`, `listPendingBefore`, `listDue`
  - `patch`, `delete`, `acquireLease`, `releaseLease`

- [ ] **Step 1: Write failing client tests**

Create injected-fetch tests proving Authorization is server-only, filters escape quotes/backslashes, exact lookup includes all four key fields, non-2xx errors expose status but not body/email, delete targets only `/records/<encoded id>`, and lease calls use the dedicated authenticated endpoint.

Core assertion:

```ts
const client = createAboClient(config, fetchMock);
await client.findExact({
  email: "a@example.org",
  filterVersion: 1,
  filterPath: "/aktivitaet/",
  frequenz: "woechentlich",
});
expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.get("filter")).toContain(
  'email = "a@example.org"',
);
```

- [ ] **Step 2: Run test and verify red**

Run: `cd core/web && npm test -- test/abo-pocketbase.test.ts`  
Expected: FAIL because the client does not exist.

- [ ] **Step 3: Add the PocketBase migration**

Create `abos` as a base collection with every API rule `null`, the exact fields from spec §5, and:

```js
indexes: [
  "CREATE UNIQUE INDEX idx_abos_exact ON abos (email, filter_version, filter_pfad, frequenz)",
  "CREATE INDEX idx_abos_pending ON abos (bestaetigt_am, created)",
  "CREATE INDEX idx_abos_due ON abos (bestaetigt_am, naechster_lauf_am)",
],
```

Use PocketBase number fields with integer-only/minimum-zero settings for version and bounce count. The down migration deletes only `abos`.

- [ ] **Step 4: Implement typed persistence**

Normalize PocketBase date strings to `string | null`; map snake_case wire fields explicitly; never spread browser input into records.

Implement `/api/chreisplus/abos/{id}/lease` in `pb_hooks/abos.pb.js` as a superuser-authenticated custom route. Run acquire/release inside `app.runInTransaction`: acquire succeeds only when the current lease is empty/expired, then writes this token and a server-bounded short expiry; release clears fields only when the stored token equals the submitted token. Return only `{ acquired: boolean }` or `{ released: boolean }`. Never use PATCH-then-GET as a compare-and-set substitute.

`AboClient.acquireLease(id, token)` and `releaseLease(id, token)` call this endpoint. Add parity tests that pin authentication, transaction use, expiry comparison, owner-only release, and response fields.

- [ ] **Step 5: Document and verify Task 3**

Update `core/pocketbase/README.md` with migration fields, admin-only rules, anonymous rejection smoke, and exact-row delete smoke.

Run:

```bash
cd core/web
npm test -- test/abo-pocketbase.test.ts test/abo-hook-parity.test.ts test/meldung-submit.test.ts
npm run typecheck
```

Expected: all pass.

```bash
git add core/pocketbase core/web/src/lib/abo/types.ts \
  core/web/src/lib/abo/pocketbase.ts core/web/test/abo-pocketbase.test.ts \
  core/web/test/abo-hook-parity.test.ts
git commit -m "feat(abo): add admin-only subscription storage"
```

---

### Task 4: Shared SMTP transport and Abo mail rendering

**Files:**
- Create: `core/web/src/lib/mail/smtp.ts`
- Create: `core/web/src/lib/abo/mail.ts`
- Modify: `core/web/src/lib/meldung/mail.ts`
- Modify: `core/web/src/lib/meldung/env.ts`
- Test: `core/web/test/meldung-mail.test.ts`
- Test: `core/web/test/meldung-env.test.ts`
- Test: `core/web/test/abo-mail.test.ts`

**Interfaces:**
- Produces:
  - `SmtpConnectionConfig`
  - `createSmtpTransport(config, factory?)`
  - `renderConfirmationMail`, `renderManagementMail`, `renderDigestMail`
  - `AboMailSender.send(message)`

- [ ] **Step 1: Pin existing moderation behaviour with extraction tests**

Add assertions that `smtpTransportOptions` still uses `secure: true` only on port 465, requires TLS, authenticates with the configured user/pass, and moderation messages remain text-only with no reporter address.

- [ ] **Step 2: Write failing Abo mail tests**

```ts
const additions = Array.from({ length: 10 }, (_, index) => ({
  typeLabel: "Aktivität",
  title: index === 0 ? "Offenes Atelier" : `Aktivität ${index + 1}`,
  context: "Wipkingen",
  detailUrl: `https://example.org/de/aktivitaet/eintrag-${index + 1}/`,
  sourceLabel: "Quartierverein",
  sourceUrl: `https://source.example/item/${index + 1}`,
}));

const mail = renderDigestMail({
  scope: "Aktivitäten – Essen",
  additions,
  totalAdditions: 12,
  viewUrl: "https://example.org/de/liste/aktivitaet/kategorie/food/",
  manageUrl: "https://example.org/de/abo/verwalten/?token=m",
  unsubscribeUrl: "https://example.org/de/abo/beenden/?token=u",
});
expect(mail.text).toContain("Offenes Atelier");
expect(mail.text).toContain("2 weitere");
expect(mail.html).toContain("Offenes Atelier");
expect(mail.html).not.toMatch(/<img|tracking|utm_/i);
expect(mail.html).not.toMatch(/src\s*=/i);
```

Also test HTML escaping for every entity/source/scope string and equality of link inventories between HTML and text.

- [ ] **Step 3: Run focused tests and verify red**

Run: `cd core/web && npm test -- test/meldung-mail.test.ts test/abo-mail.test.ts`  
Expected: Abo mail test fails because the renderer does not exist.

- [ ] **Step 4: Extract the shared SMTP transport**

Move connection-only types/options/factory into `lib/mail/smtp.ts`:

```ts
export type SmtpConnectionConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
};

export function smtpTransportOptions(config: SmtpConnectionConfig) {
  return {
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: true,
    auth: { user: config.user, pass: config.pass },
  };
}
```

`meldung/mail.ts` keeps moderation-specific recipient/content and imports the shared transport. `readMeldungEnv` keeps its public return shape so Block 3 tests and callers remain unchanged.

- [ ] **Step 5: Implement safe mail renderers**

Return:

```ts
export type RenderedMail = { subject: string; text: string; html: string };
```

Use a local `escapeHtml` covering `& < > " '`. Confirmation mail includes scope, cadence, a POST-interstitial link, and ignore guidance. Management mail includes only the exact-Abo link. Digest mail uses a single-column table-free semantic structure, at most 10 supplied items, source attribution, continuation count, and separate management/unsubscribe links.

Create a sender adapter accepting explicit `from`, `to`, `subject`, `text`, `html`, `messageId`, and optional `envelope.from`; do not enable nodemailer tracking plugins.

- [ ] **Step 6: Verify and commit Task 4**

Run:

```bash
cd core/web
npm test -- test/meldung-mail.test.ts test/meldung-env.test.ts test/abo-mail.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/src/lib/mail/smtp.ts core/web/src/lib/abo/mail.ts \
  core/web/src/lib/meldung/mail.ts core/web/src/lib/meldung/env.ts \
  core/web/test/meldung-mail.test.ts core/web/test/meldung-env.test.ts \
  core/web/test/abo-mail.test.ts
git commit -m "refactor(mail): share transport for subscription mail"
```

---

### Task 5: Subscribe and Double Opt-in flow

**Files:**
- Create: `core/web/src/lib/abo/validate.ts`
- Create: `core/web/src/lib/abo/subscribe.ts`
- Create: `core/web/src/pages/de/abo/anmelden.ts`
- Create: `core/web/src/pages/de/abo/bestaetigen.astro`
- Create: `core/web/src/pages/de/abo/hinweis.astro`
- Test: `core/web/test/abo-subscribe.test.ts`
- Test: `core/web/test/abo-routes.test.ts`

**Interfaces:**
- Consumes: canonical filter, Abo client, token signer, mail sender, rate limit, client IP.
- Produces:
  - `validateSubscribeForm(fields, config): Result<SubscribeInput>`
  - `handleSubscribe(input, deps): Promise<GenericSubmitResult>`
  - `confirmAbo(token, deps): Promise<ConfirmResult>`

- [ ] **Step 1: Write failing lifecycle tests**

Use injected dependencies and a fixed clock:

```ts
it("stores pending and sends confirmation without activating", async () => {
  const result = await handleSubscribe(validInput, deps);
  expect(result).toEqual({ kind: "generic-success" });
  expect(deps.pb.create).toHaveBeenCalledWith(expect.objectContaining({
    bestaetigtAm: null,
    email: "person@example.org",
    filterPath: "/aktivitaet/kategorie/food/",
    filterVersion: 1,
  }));
  expect(deps.mail.send).toHaveBeenCalledOnce();
});

it("GET inspection never confirms and POST establishes the first boundary", async () => {
  await inspectConfirmation(confirmToken, deps);
  expect(deps.pb.patch).not.toHaveBeenCalled();
  await confirmAbo(confirmToken, deps);
  expect(deps.pb.patch).toHaveBeenCalledWith("abo1", expect.objectContaining({
    bestaetigtAm: "2026-09-08T10:00:00.000Z",
    letztePruefungAm: "2026-09-08T10:00:00.000Z",
  }));
});
```

Add cases for honeypot, hashed-IP limit, invalid email/frequency/path, pending duplicate resend, confirmed duplicate management mail, purpose mismatch, expiry, and idempotent POST replay.

- [ ] **Step 2: Run tests and verify red**

Run: `cd core/web && npm test -- test/abo-subscribe.test.ts test/abo-routes.test.ts`  
Expected: FAIL because flow/routes do not exist.

- [ ] **Step 3: Implement strict validation**

Accept only keys `email`, `frequenz`, `filter_pfad`, `filter_version`, and honeypot `firma`. Trim/lowercase email, allow only the two frequencies, parse integer version, call `parseAboFilter`, and reject non-canonical path bytes. Cap email/path field lengths before parsing.

- [ ] **Step 4: Implement subscribe orchestration**

Use this dependency boundary:

```ts
export type SubscribeDeps = {
  pb: AboClient;
  mail: AboMailSender;
  keys: AboKeyRing;
  rateLimit: RateLimitStore;
  rateLimitSalt: string;
  now: () => Date;
  publicOrigin: string;
};
```

Honeypot returns generic success without rate-limit/storage/mail. Then rate-limit, validate, call `findExact`, create only if absent, and privately send confirmation or management mail. Browser output never varies by record existence.

- [ ] **Step 5: Implement confirmation inspection/POST**

GET verifies `confirm`, loads the exact row, and renders only generic valid/invalid state plus scope/cadence. POST repeats verification and load and otherwise atomically patches confirmation/check/next-due fields. If `ersetzt_abo_id` is set, delete that old ID only after successful activation. An idempotent replay of an already confirmed replacement retries deletion of `ersetzt_abo_id` before returning success, so a transient delete failure cannot permanently leave both rows active.

- [ ] **Step 6: Wire Astro routes**

Follow `pages/de/meldung/senden.ts`: `prerender=false`, lazy cached dependencies, `request.formData()`, trusted forwarded IP, and 303 redirect to `/de/abo/hinweis/`. Do not log request fields or token values. The interstitial page posts a hidden token back to itself.

- [ ] **Step 7: Verify and commit Task 5**

Run:

```bash
cd core/web
npm test -- test/abo-subscribe.test.ts test/abo-routes.test.ts test/meldung-spam.test.ts
npm run typecheck
```

Expected: all pass.

```bash
git add core/web/src/lib/abo/validate.ts core/web/src/lib/abo/subscribe.ts \
  core/web/src/pages/de/abo core/web/test/abo-subscribe.test.ts \
  core/web/test/abo-routes.test.ts
git commit -m "feat(abo): add double opt-in subscription flow"
```

---

### Task 6: Exact-Abo management, replacement, and deletion

**Files:**
- Create: `core/web/src/lib/abo/manage.ts`
- Create: `core/web/src/pages/de/abo/verwalten.astro`
- Create: `core/web/src/pages/de/abo/beenden.astro`
- Test: `core/web/test/abo-manage.test.ts`
- Extend: `core/web/test/abo-routes.test.ts`

**Interfaces:**
- Produces:
  - `inspectManagedAbo(token, deps)`
  - `changeFrequency(token, frequency, deps)`
  - `startEmailReplacement(token, email, deps)`
  - `deleteAbo(token, deps)`

- [ ] **Step 1: Write failing exact-record tests**

Cover:

```ts
it("GET unsubscribe never deletes; POST deletes only token subject", async () => {
  await inspectUnsubscribe(unsubscribeTokenFor("abo1"), deps);
  expect(deps.pb.delete).not.toHaveBeenCalled();
  await deleteAbo(unsubscribeTokenFor("abo1"), deps);
  expect(deps.pb.delete).toHaveBeenCalledWith("abo1");
  expect(deps.pb.delete).not.toHaveBeenCalledWith("abo2");
});

it("keeps old active until replacement confirms", async () => {
  await startEmailReplacement(manageToken, "new@example.org", deps);
  expect(deps.pb.patch).not.toHaveBeenCalledWith("abo1", expect.objectContaining({ bestaetigtAm: null }));
  expect(deps.pb.create).toHaveBeenCalledWith(expect.objectContaining({
    email: "new@example.org",
    ersetztAboId: "abo1",
    bestaetigtAm: null,
  }));
});
```

Also test purpose mismatch, deleted/replayed token, frequency collision leaves both rows unchanged, and one-email/multiple-Abo independence.

- [ ] **Step 2: Run tests and verify red**

Run: `cd core/web && npm test -- test/abo-manage.test.ts test/abo-routes.test.ts`  
Expected: FAIL because management flow/pages do not exist.

- [ ] **Step 3: Implement management policies**

Every operation verifies the expected purpose and reloads exactly `payload.aboId`. Frequency update validates the two-value enum, checks exact collision first, preserves `letzte_pruefung_am`, and recomputes next due. Replacement applies the exact-duplicate policy to the new email/filter/frequency; otherwise it creates a pending row with copied filter/frequency and fresh confirmation mail. It does not patch the old row. Delete calls only `pb.delete(payload.aboId)`.

- [ ] **Step 4: Build semantic SSR pages**

`verwalten.astro` shows only exact scope/frequency/email and separate forms for frequency, replacement email, and navigation to signed unsubscribe. `beenden.astro` shows the exact scope and a destructive POST button. Invalid/deleted/replayed states use the same privacy-neutral heading/copy. All forms use labels, fieldsets, and hidden tokens; none needs client JavaScript.

- [ ] **Step 5: Verify and commit Task 6**

Run:

```bash
cd core/web
npm test -- test/abo-manage.test.ts test/abo-routes.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/src/lib/abo/manage.ts core/web/src/pages/de/abo/verwalten.astro \
  core/web/src/pages/de/abo/beenden.astro core/web/test/abo-manage.test.ts \
  core/web/test/abo-routes.test.ts
git commit -m "feat(abo): add exact subscription management"
```

---

### Task 7: Zurich scheduling and deterministic addition selection

**Files:**
- Create: `core/web/src/lib/abo/schedule.ts`
- Create: `core/web/src/lib/abo/additions.ts`
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json`
- Test: `core/web/test/abo-schedule.test.ts`
- Test: `core/web/test/abo-additions.test.ts`

**Interfaces:**
- Produces:
  - `nextDueAfter(now, frequency): Date`
  - `selectAdditions(input): DigestSelection`
  - `DigestSelection = { items: DigestItem[]; total: number }`

- [ ] **Step 1: Add failing DST/cadence tests**

```ts
describe("nextDueAfter", () => {
  it("keeps weekly 07:00 Zurich across spring DST", () => {
    expect(nextDueAfter(new Date("2027-03-26T12:00:00Z"), "woechentlich").toISOString())
      .toBe("2027-03-29T05:00:00.000Z");
  });

  it("keeps monthly 07:00 Zurich across winter offset", () => {
    expect(nextDueAfter(new Date("2026-10-31T12:00:00Z"), "monatlich").toISOString())
      .toBe("2026-11-01T06:00:00.000Z");
  });

  it("always chooses a strictly future slot", () => {
    expect(nextDueAfter(new Date("2026-09-07T05:00:00Z"), "woechentlich").toISOString())
      .toBe("2026-09-14T05:00:00.000Z");
  });
});
```

- [ ] **Step 2: Add failing addition-boundary tests**

Build joined Treffpunkt/Aktivität/Ressource fixtures with valid `first_seen`. Assert:

- matching uses `applyFilter`;
- `first_seen === after` is excluded;
- `first_seen === through` is included;
- invalid timestamps fail the individual Abo check instead of being treated as new;
- order is ascending `first_seen`, then `titelDe`;
- `total` reports 12 while `items.length` is 10;
- pending/unconfirmed state is rejected before this selector is called.

- [ ] **Step 3: Run tests and verify red**

Run: `cd core/web && npm test -- test/abo-schedule.test.ts test/abo-additions.test.ts`  
Expected: FAIL because schedule/addition modules do not exist.

- [ ] **Step 4: Add Temporal and implement scheduling**

Run:

```bash
cd core/web
npm install @js-temporal/polyfill
```

Use `Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO("Europe/Zurich")`. For weekly, construct Monday 07:00 in the current ISO week and add one week unless strictly future. For monthly, construct day 1 07:00 and add one month unless strictly future. Convert back with `new Date(zdt.toInstant().epochMilliseconds)`.

- [ ] **Step 5: Implement addition selection**

Define:

```ts
export type SelectAdditionsInput = {
  entities: JoinedEntity[];
  state: FilterState;
  byId: Map<string, JoinedEntity>;
  after: Date;
  through: Date;
  base: string;
  siteOrigin: string;
};
```

Call `applyFilter`, parse each required `first_seen`, keep `instant > after && instant <= through`, sort by instant then `titelDe().localeCompare`, map the first 10 to mail-safe item models using existing detail/source accessors, and return the uncapped total.

- [ ] **Step 6: Verify and commit Task 7**

Run:

```bash
cd core/web
npm test -- test/abo-schedule.test.ts test/abo-additions.test.ts test/filter.test.ts
npm run typecheck
```

Expected: all pass.

```bash
git add core/web/package.json core/web/package-lock.json core/web/src/lib/abo/schedule.ts \
  core/web/src/lib/abo/additions.ts core/web/test/abo-schedule.test.ts \
  core/web/test/abo-additions.test.ts
git commit -m "feat(abo): schedule and select non-empty digests"
```

---

### Task 8: DSN mailbox processing and bounce lifecycle

**Files:**
- Create: `core/web/src/lib/abo/bounce.ts`
- Create: `core/web/src/lib/abo/imap.ts`
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json`
- Test: `core/web/test/abo-bounce.test.ts`
- Fixtures: `core/web/test/fixtures/dsn/*.eml`

**Interfaces:**
- Produces:
  - `classifyDeliveryStatus(raw): DsnClassification`
  - `processBounceMessage(message, deps): Promise<BounceResult>`
  - `pollBounceMailbox(config, handler): Promise<MailboxSummary>`
  - `resetBounceStreakIfGraceElapsed(record, now): AboPatch | null`

- [ ] **Step 1: Add RFC 3464 fixtures and failing tests**

Create complete `.eml` fixtures for:

- multipart/report final `Action: failed`, `Status: 5.1.1`;
- delayed `Action: delayed`, `Status: 4.2.0`;
- malformed delivery-status;
- final report with a signed `bounce` token in the delivered envelope address.

Test:

```ts
expect(classifyDeliveryStatus(finalRaw)).toEqual({
  kind: "hard",
  status: "5.1.1",
});
expect(classifyDeliveryStatus(delayedRaw)).toEqual({ kind: "ignore" });
expect(classifyDeliveryStatus(malformedRaw)).toEqual({ kind: "quarantine" });
```

Add lifecycle tests proving wrong/expired token, old delivery key, and duplicate DSN do not increment; the third distinct current-delivery hard bounce deletes only that Abo; and no final DSN four days after an accepted send resets a prior streak.

- [ ] **Step 2: Run tests and verify red**

Run: `cd core/web && npm test -- test/abo-bounce.test.ts`  
Expected: FAIL because bounce/IMAP modules do not exist.

- [ ] **Step 3: Install mailbox dependencies**

Run:

```bash
cd core/web
npm install imapflow mailparser
npm install --save-dev @types/mailparser
```

- [ ] **Step 4: Implement strict DSN classification**

Parse MIME with `simpleParser`, locate `message/delivery-status`, then parse unfolded ASCII header blocks. Return `hard` only when the same recipient block contains exact `Action: failed` and `Status: 5.<digits>.<digits>`. Return `ignore` for temporary/delayed/success; quarantine malformed or ambiguous reports. Never classify from subject text.

Extract the bounce token only from the configured local-part pattern, verify purpose `bounce`, load `payload.aboId`, require `payload.deliveryKey === record.letzterVersandSchluessel`, and ignore duplicate `letzterHardBounceSchluessel`.

- [ ] **Step 5: Implement rolling counter and mailbox adapter**

For a valid current hard bounce, patch:

```ts
{
  hardBounces: record.hardBounces + 1,
  letzterHardBounceSchluessel: deliveryKey,
}
```

Delete the row instead when the next count reaches 3. Before a new content send, if the prior accepted delivery is older than 4×24 hours and its key differs from `letzterHardBounceSchluessel`, reset `hardBounces` to 0.

`pollBounceMailbox` uses TLS `imapflow`, opens only the configured mailbox, fetches unseen messages, passes raw bytes to the handler, marks/deletes successfully handled or ignored messages, leaves quarantined messages in a `Quarantine` folder, and expunges only deleted UIDs.

- [ ] **Step 6: Verify and commit Task 8**

Run:

```bash
cd core/web
npm test -- test/abo-bounce.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/package.json core/web/package-lock.json core/web/src/lib/abo/bounce.ts \
  core/web/src/lib/abo/imap.ts core/web/test/abo-bounce.test.ts \
  core/web/test/fixtures/dsn
git commit -m "feat(abo): process final delivery failures"
```

---

### Task 9: Daily cleanup, leasing, and digest batch

**Files:**
- Create: `core/web/src/lib/abo/batch.ts`
- Create: `core/web/src/scripts/abo-batch.ts`
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json`
- Test: `core/web/test/abo-batch.test.ts`

**Interfaces:**
- Produces:
  - `runAboBatch(deps): Promise<BatchSummary>`
  - CLI `npm run abo:batch`

- [ ] **Step 1: Write failing orchestration tests**

Use in-memory fake clients and fixed clocks to prove:

1. unconfirmed `created < now-7d` is deleted; exactly seven days is retained until strictly older;
2. DSNs process before due sends;
3. unconfirmed rows never enter delivery;
4. no-hit due check sends nothing but advances check/next due;
5. SMTP failure advances nothing and does not stop another Abo;
6. SMTP acceptance advances check/send/delivery/next due;
7. only the worker that reads back its lease token sends;
8. deterministic Message-ID and signed return address use Abo ID plus comparison window;
9. a simulated crash after SMTP acceptance leaves a documented at-least-once retry;
10. summary contains IDs/counts/error classes but no emails/tokens/bodies.

- [ ] **Step 2: Run test and verify red**

Run: `cd core/web && npm test -- test/abo-batch.test.ts`  
Expected: FAIL because `batch.ts` does not exist.

- [ ] **Step 3: Implement the batch boundary**

Use:

```ts
export type BatchDeps = {
  pb: AboClient;
  mail: AboMailSender;
  pollBounces: () => Promise<MailboxSummary>;
  loadEntities: () => JoinedEntity[];
  loadFilterConfig: () => {
    allowedKeys: Set<string>;
    quartierSlugs: Set<string>;
    labels: Map<string, string>;
    quartiers: Map<string, string>;
  };
  now: () => Date;
  buildInstant: Date;
  publicOrigin: string;
  base: string;
  keys: AboKeyRing;
  workerToken: () => string;
};
```

Reject `buildInstant > now` and missing/stale production build metadata. Cleanup, DSN, due scan, lease, parse, rolling bounce-grace reset, select, no-hit advance, send, success advance, and per-row failure isolation must occur in the spec order. Release a lease only when its token still belongs to this worker.

- [ ] **Step 4: Add the executable command**

Run:

```bash
cd core/web
npm install tsx
```

Add:

```json
"abo:batch": "tsx src/scripts/abo-batch.ts"
```

The script calls `readAboEnv`, `resolveInstanceDir`, `resolveBuildInstant`, `loadEntities`, config loaders, Abo client, shared SMTP sender, IMAP poller, and `runAboBatch`. It prints one JSON summary without personal data and sets `process.exitCode = 1` only for global failure or any isolated failure requiring operator retry.

- [ ] **Step 5: Privacy/idempotency Frontier review checkpoint**

Dispatch a fresh `generalPurpose` reviewer using `claude-opus-5-thinking-high`, independent from every Composer implementer. Review Tasks 3–9 for:

- unconfirmed delivery leaks;
- exact-row authorization;
- lease races;
- skipped/duplicate boundary errors;
- bounce-token substitution and duplicate DSNs;
- personal data in logs/state;
- SMTP uncertainty claims.

Apply only evidence-backed findings and rerun Tasks 3–9 focused tests.

- [ ] **Step 6: Verify and commit Task 9**

Run:

```bash
cd core/web
npm test -- test/abo-batch.test.ts test/abo-additions.test.ts test/abo-bounce.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/package.json core/web/package-lock.json core/web/src/lib/abo/batch.ts \
  core/web/src/scripts/abo-batch.ts core/web/test/abo-batch.test.ts
git commit -m "feat(abo): deliver due non-empty digests"
```

---

### Task 10: Themed closing panel and public/management presentation

**Files:**
- Create: `core/web/src/components/AboPanel.astro`
- Create: `core/web/src/styles/abo.css`
- Modify: `core/web/src/components/ListeSeite.astro:40-204`
- Modify: `core/web/src/components/KarteSeite.astro:43-195`
- Modify: `core/web/src/components/AgendaSeite.astro:33-241`
- Modify: `core/web/src/pages/de/liste/index.astro`
- Modify: `core/web/src/pages/de/karte/index.astro`
- Modify: `core/web/src/pages/de/abo/bestaetigen.astro`
- Modify: `core/web/src/pages/de/abo/verwalten.astro`
- Modify: `core/web/src/pages/de/abo/beenden.astro`
- Modify: `core/web/src/pages/de/abo/hinweis.astro`
- Test: `core/web/test/abo-panel.test.ts`
- Extend: `core/web/test/build-liste.test.ts`
- Extend: `core/web/test/build-karte.test.ts`
- Extend: `core/web/test/build-diagnosis.test.ts`
- Extend: `core/web/test/ssr-parity.test.ts`
- Extend: `core/web/test/reference-layout.test.ts`

**Interfaces:**
- `AboPanel` props:

```ts
type Props = {
  state: FilterState;
  mount: BrowseMount;
  base: string;
  labelByKey: Map<string, string>;
  quartierNameBySlug: Map<string, string>;
  empty: boolean;
};
```

- [ ] **Step 1: Load Impeccable UI guidance before editing**

Run once from the repository root:

```bash
node /Users/lars/.cursor/skills/impeccable/scripts/context.mjs \
  --target core/web/src/components/ListeSeite.astro
```

Read `/Users/lars/.cursor/skills/impeccable/reference/craft-floor.md`. Treat this as an Operate surface: task clarity, keyboard use, existing identity, and current theme tokens outrank decorative novelty.

- [ ] **Step 2: Write failing component/build assertions**

Add tests that require:

- the panel after the result/pager and before `.site-fuss`;
- root List/Map and Agenda hub coverage;
- hit and valid zero-hit SSR coverage;
- Agenda hidden path normalized to `/aktivitaet/kategorie/food/` with no `zeit`;
- exactly one visible email input and one frequency fieldset;
- honeypot visually hidden and excluded from the “two fields” assertion;
- no script/client directive;
- calendar link matrix from Task 1;
- no calendar link for quartier, mixed, root, multi-category, Treffpunkt, or Ressource.

Representative assertion:

```ts
expect(html.indexOf('class="abo-panel"')).toBeGreaterThan(html.indexOf('class="eintrags-liste"'));
expect(html.indexOf('class="abo-panel"')).toBeLessThan(html.indexOf('class="site-fuss"'));
expect(html.match(/type="email"/g)).toHaveLength(1);
expect(html).toContain('name="frequenz"');
expect(html).not.toContain("client:");
```

- [ ] **Step 3: Run focused tests and verify red**

Run:

```bash
cd core/web
npm test -- test/abo-panel.test.ts test/build-liste.test.ts \
  test/build-karte.test.ts test/build-diagnosis.test.ts test/ssr-parity.test.ts
```

Expected: FAIL because the panel is absent.

- [ ] **Step 4: Implement `AboPanel.astro`**

Server-side component flow:

```astro
---
const normalized = normalizeAboState(Astro.props.state, Astro.props.mount);
const saved = serializeAboFilter(normalized, "liste");
const scope = aboScopeHeading(normalized, Astro.props.labelByKey, Astro.props.quartierNameBySlug);
const calendarHref = exactCalendarHref(normalized, Astro.props.base);
const action = `${Astro.props.base}de/abo/anmelden/`;
---
<section class="abo-panel" aria-labelledby="abo-panel-heading">
  <h2 id="abo-panel-heading">
    {Astro.props.empty ? "Benachrichtige mich, wenn etwas dazukommt" : "Nichts Neues verpassen"}
  </h2>
  <p>Für: <strong>{scope}</strong></p>
  {calendarHref && <a href={calendarHref}>In den Kalender</a>}
  <details>
    <summary>Neues dazu per Mail</summary>
    <form class="abo-form" method="post" action={action}>
      <input type="hidden" name="filter_pfad" value={saved.filterPath} />
      <input type="hidden" name="filter_version" value={String(saved.filterVersion)} />
      <label for="abo-email">E-Mail</label>
      <input id="abo-email" name="email" type="email" autocomplete="email" required />
      <fieldset>
        <legend>Wie oft?</legend>
        <label><input name="frequenz" type="radio" value="woechentlich" required /> Wöchentlich</label>
        <label><input name="frequenz" type="radio" value="monatlich" /> Monatlich</label>
      </fieldset>
      <div class="abo-hp">
        <label for="abo-firma">Firma</label>
        <input id="abo-firma" name="firma" type="text" tabindex="-1" autocomplete="off" />
      </div>
      <button type="submit">Bestätigungslink senden</button>
    </form>
  </details>
</section>
```

Write the complete semantic controls; do not add JS, ARIA that duplicates native semantics, or a second heading grammar.

- [ ] **Step 5: Integrate every surface**

Pass existing state/maps into `AboPanel` immediately before each footer in `ListeSeite`, `KarteSeite`, and `AgendaSeite`. In List/Map hubs, create root state, load category/quartier maps, add `AboPanel`, then add the currently missing `SiteFuss`. Agenda hub already delegates to `AgendaSeite`.

- [ ] **Step 6: Apply existing theme language**

`abo.css` uses only `--color-ink`, `--color-paper`, `--color-muted`, and `--focus-color`, plus existing spacing/radius patterns from `meldung.css`. Ensure 44px-equivalent controls, visible `:focus-visible`, wrapped radio chips, readable summary cursor/state, responsive single column, and `prefers-reduced-motion` with no added animation.

Apply the same stylesheet/form primitives to confirmation, management, deletion, and generic state pages.

- [ ] **Step 7: Run Impeccable detector once**

Run only after all Task 10 UI edits:

```bash
node /Users/lars/.cursor/skills/impeccable/scripts/detect.mjs --json \
  core/web/src/components/AboPanel.astro \
  core/web/src/styles/abo.css \
  core/web/src/pages/de/abo
```

Fix all material findings in one batch; rerun focused tests, not the detector.

- [ ] **Step 8: Verify and commit Task 10**

Run:

```bash
cd core/web
npm test -- test/abo-panel.test.ts test/build-liste.test.ts test/build-karte.test.ts \
  test/build-diagnosis.test.ts test/ssr-parity.test.ts test/reference-layout.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add core/web/src/components/AboPanel.astro core/web/src/components/ListeSeite.astro \
  core/web/src/components/KarteSeite.astro core/web/src/components/AgendaSeite.astro \
  core/web/src/styles/abo.css core/web/src/pages/de/liste/index.astro \
  core/web/src/pages/de/karte/index.astro core/web/src/pages/de/abo/bestaetigen.astro \
  core/web/src/pages/de/abo/verwalten.astro core/web/src/pages/de/abo/beenden.astro \
  core/web/src/pages/de/abo/hinweis.astro core/web/test/abo-panel.test.ts \
  core/web/test/build-liste.test.ts \
  core/web/test/build-karte.test.ts core/web/test/build-diagnosis.test.ts \
  core/web/test/ssr-parity.test.ts core/web/test/reference-layout.test.ts
git commit -m "feat(abo): add contextual subscription interface"
```

---

### Task 11: Deployment, accessibility inventory, and operator docs

**Files:**
- Modify: `docs/deploy/caddy-node.example.caddyfile`
- Modify: `README.md`
- Modify: `core/web/README.md`
- Modify: `core/pocketbase/README.md`
- Modify: `core/web/test/a11y/inventory.ts`
- Test: `core/web/test/abo-deploy.test.ts`
- Extend: `core/web/test/a11y/axe.spec.ts`

**Interfaces:**
- Produces documented daily command and same-origin Abo proxy.

- [ ] **Step 1: Write failing deployment-policy tests**

Require:

```ts
expect(caddy).toContain("@abo_routes path /de/abo/*");
expect(caddy).toMatch(/@abo_routes[\s\S]*header_up X-Forwarded-For \{remote_host\}/);
expect(caddy).toContain("npm run abo:batch");
expect(caddy).not.toContain("PUBLIC_ABO");
```

Also assert docs list every new secret by exact name, state that DSN needs a dedicated TLS mailbox/catch-all pattern, and show pipeline → web build/deploy → Abo batch order.

- [ ] **Step 2: Run deployment test and verify red**

Run: `cd core/web && npm test -- test/abo-deploy.test.ts`  
Expected: FAIL because Caddy/docs do not mention Abo routes or batch.

- [ ] **Step 3: Update Caddy and operations documentation**

Add before static handling:

```caddy
@abo_routes path /de/abo/*
handle @abo_routes {
	reverse_proxy localhost:4321 {
		header_up X-Forwarded-For {remote_host}
	}
}
```

Extend the systemd/env example with exact Abo/HMAC/IMAP names and a separate oneshot/cron example that runs only after an atomic site snapshot is active. Document key rotation (current→previous), seven-day cleanup, bounce mailbox quarantine, retry semantics, and no exactly-once SMTP claim.

- [ ] **Step 4: Extend accessibility inventory**

Add one exact filtered activity route with panel plus tokenless invalid-state routes:

```ts
`${b}de/liste/aktivitaet/kategorie/food/`,
`${b}de/abo/bestaetigen/`,
`${b}de/abo/verwalten/`,
`${b}de/abo/beenden/`,
```

In `axe.spec.ts`, keep WCAG 2.0/2.1/2.2 AA tags and add keyboard checks that open `<details>`, tab through email/radios/submit, and observe visible focus. Use mocked endpoint/unit-render tests for valid personalized states; never place real tokens or credentials in the inventory.

- [ ] **Step 5: Verify and commit Task 11**

Add assertions for the new `a11yPaths()` entries to `abo-deploy.test.ts`, then run:

```bash
cd core/web
npm test -- test/abo-deploy.test.ts
npm run typecheck
npm run lint
```

Expected: all pass.

```bash
git add docs/deploy/caddy-node.example.caddyfile README.md core/web/README.md \
  core/pocketbase/README.md core/web/test/a11y core/web/test/abo-deploy.test.ts
git commit -m "docs(abo): wire secure notification operations"
```

---

### Task 12: Full integration, bounded visual QA, Graphify refresh, and independent review

**Files:**
- Modify only for verified findings from this task.
- Do not commit: `graphify-out/`, `.superpowers/`, `core/web/test-results/`, `pb_data/`, generated instance JSON/state, screenshots, or secrets.

**Interfaces:**
- Produces merge-ready Block 4 evidence.

- [ ] **Step 1: Generate the deterministic proof dataset**

Run:

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
```

Expected: exit 0.

- [ ] **Step 2: Run all static/unit/build verification**

Run:

```bash
uv run --project core pytest -v
cd core/web
npm run lint
npm test
npm run typecheck
CHREISPLUS_INSTANCE="$(cd ../beispiel-stadt && pwd)" \
CHREISPLUS_BUILD_TIME="2026-09-08T07:00:00+02:00" \
npm run build
```

Expected: every command exits 0. Record exact test counts from fresh output.

- [ ] **Step 3: Run bounded PocketBase smoke**

Start PocketBase 0.40.2 with the repository migrations/hooks in a disposable `pb_data`. Verify:

1. anonymous Abo CRUD is rejected;
2. authenticated pending create succeeds;
3. GET confirmation changes nothing;
4. POST confirmation sets boundary fields;
5. unsubscribe POST deletes the row.

Use a local SMTP sink and fixture IMAP adapter; do not contact Infomaniak. Stop PocketBase and remove only the disposable Task 12 data.

- [ ] **Step 4: Run live axe and bounded visual QA**

Start `npm run preview:node` with the built example instance, then:

```bash
A11Y_BASE_URL=http://127.0.0.1:4321 npm run test:a11y
```

Use one browser pass covering desktop and mobile together:

- filtered List panel;
- zero-result panel;
- Map panel;
- Agenda normalization;
- confirmation, invalid, management, and deletion states;
- HTML email fixture at narrow and wide widths.

Fix all material defects in one batch. Run at most one confirmation pass, then stop visual polishing.

- [ ] **Step 5: Refresh and query Graphify**

From the completed feature worktree, run a full non-visual refresh because its intentionally untracked graph is absent:

```bash
graphify . --no-viz
graphify query "Trace Block 4 from browse filter through Double Opt-in, PocketBase, digest batch, DSN processing, unsubscribe deletion, Caddy, and tests."
```

Confirm the graph reaches the new Abo modules from filter parsing, `first_seen`, SMTP, PocketBase, routes, batch command, and tests. Record missing consumers as code/plan defects. Never stage `graphify-out/`.

- [ ] **Step 6: Final Frontier architecture review**

Dispatch a fresh `generalPurpose` reviewer using `claude-opus-5-thinking-high`; do not reuse any implementer. Give it:

- accepted spec;
- full branch diff;
- fresh verification output;
- Graphify query output;
- known SMTP duplicate boundary.

Require severity-ranked findings for architecture, token/authorization, privacy, delivery boundaries, lease races, DSN correctness, deletion lifecycle, UI accessibility, and scope creep. Apply only material verified findings.

- [ ] **Step 7: Re-run affected and full verification after review fixes**

Run the focused tests for every changed module, then repeat Step 2 and live axe if UI changed. Run:

```bash
git diff --check
git status --short
```

Expected: verification passes; status contains only intended tracked Block 4 changes and allowed ignored local output.

- [ ] **Step 8: Commit review fixes and hand off**

Use one or more scoped commits naming the corrected boundary, for example:

```bash
git add --patch
git diff --cached --check
git commit -m "fix(abo): harden delivery lifecycle"
```

Then invoke `superpowers:finishing-a-development-branch` and present merge/PR/cleanup choices. Do not merge, push, or delete the worktree without Lars’s choice.

---

## Plan self-review

Spec coverage:

- Canonical saved scope, hubs, time/search exclusions, Agenda normalization, and exact ICS: Task 1.
- HMAC lifecycle, expiry, purpose separation, and key rotation: Task 2.
- Admin-only exact-Abo storage and deletion: Task 3.
- Confirmation/digest/manage mail with no tracking: Task 4.
- Double Opt-in, abuse controls, dedup, and seven-day pending lifecycle: Task 5 plus Task 9.
- Frequency, verified replacement, exact unsubscribe: Task 6.
- Zurich cadence, `first_seen`, no-empty delivery, cap 10: Task 7.
- Final DSN evidence and three-consecutive deletion: Task 8.
- Leases, retry boundary, cleanup, daily command: Task 9.
- Closing panel and all themed states: Task 10.
- Caddy, docs, CI-safe accessibility: Task 11.
- PocketBase smoke, bounded Impeccable QA, Graphify refresh, and independent Frontier review: Task 12.

Type consistency:

- Saved filter wire names are `filter_pfad`/`filter_version`; TypeScript model names are `filterPath`/`filterVersion`.
- `bestaetigt_am`, `letzte_pruefung_am`, `letzter_versand_am`, and `naechster_lauf_am` map explicitly to camelCase.
- Token subject is always exact PocketBase Abo ID.
- Delivery key is shared by Message-ID, bounce token, and rolling PocketBase fields.
- `buildInstant` is the inclusive upper boundary; `letztePruefungAm` is exclusive.

No step permits dynamic ICS, search subscriptions, email-wide lookup, public PocketBase access, GET mutation, production credentials in tests, or generated-output commits.
