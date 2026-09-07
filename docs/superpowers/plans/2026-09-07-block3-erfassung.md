# Block 3 Erfassung & Rückkanal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Korrekturhinweis + Quellenhinweis forms that POST through a thin same-origin Astro SSR relay into PocketBase `meldungen`, notify `MODERATION_EMAIL` via Infomaniak SMTP, and give moderators a stock PB Admin inbox — without publishing Meldungen or building Einzelerfassung UI.

**Architecture:** Pure TypeScript modules under `core/web/src/lib/meldung/` own validation, priority, rate-limit, SMTP, and PocketBase HTTP create. An Astro endpoint `POST /de/meldung/senden/` (`prerender = false`) runs in the **existing** Node SSR process. PocketBase migrations + JS hooks under `core/pocketbase/` clear `kontakt` on terminal status and keep `priorisiert` in sync. Static pages: `/de/quelle-melden/`, `/de/meldung/danke/`, `/de/meldung/fehler/`. Caddy proxies `/pb/*` → PocketBase and `/de/meldung/senden*` → Node.

**Tech Stack:** Node 22, npm, Astro 5 + `@astrojs/node`, TypeScript, Vitest, PocketBase ≥0.23 (pin exact binary in README), Infomaniak SMTP (nodemailer or raw `node:tls`/`smtp` — prefer `nodemailer` for STARTTLS), Caddy. Proof: `core/beispiel-stadt` / mini-instance. No Python pipeline changes except keeping existing `manuell_bearbeitet` tests green.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-07-block3-erfassung-design.md`
- Handover: `docs/superpowers/handovers/2026-09-07-block3-erfassung.md`
- Do not recreate `LICENSE` / `NOTICE`; do not edit `DATA-LICENSE.md`
- `core/web/` and `core/src/chreisplus/` must never import or hardcode `instance-zuerich/`
- Proof instance stays `core/beispiel-stadt` / fixtures — not live Zürich
- No Einzelerfassung public form; reserve `typ: einzelerfassung` only
- No Block 2.9 theming tokens; no Block 4 Mail-Abo UI; no Captcha; no third-party form hosts
- No automated melder mail; notify `MODERATION_EMAIL` only
- Canonical entities stay in git `data/`; PB is Meldungen only
- Tests never require Infomaniak or a live production PocketBase; mock fetch/SMTP in unit tests
- Do not commit `.cursor/`, generated instance JSON, `dist/`, or `pb_data/`
- zsh: do not paste `# comments` on the same line as a command
- Commits: small, one logical deliverable per task

## File map

| Path | Responsibility |
|------|----------------|
| `core/web/src/lib/meldung/types.ts` | Enums, `MeldungInput`, parse helpers |
| `core/web/src/lib/meldung/validate.ts` | `validateMeldungForm(fields) → ok \| errors` |
| `core/web/src/lib/meldung/priority.ts` | `shouldPrioritize(countNichtMehrNonAbgelehnt): boolean`; `recalculatePriorisiert(...)` |
| `core/web/src/lib/meldung/kontakt.ts` | `shouldClearKontakt(prev, next): boolean` |
| `core/web/src/lib/meldung/rate-limit.ts` | In-memory hashed-IP limiter (5 / 10 min) |
| `core/web/src/lib/meldung/honeypot.ts` | Field name `firma`; `isHoneypotFilled` |
| `core/web/src/lib/meldung/mail.ts` | `sendModerationMail(...)` via SMTP env |
| `core/web/src/lib/meldung/pocketbase.ts` | `createMeldung`, `listNichtMehrForEintrag`, `setPriorisiertBatch` |
| `core/web/src/lib/meldung/handle-submit.ts` | Orchestrates honeypot → rate-limit → validate → PB → mail → redirect |
| `core/web/src/pages/de/meldung/senden.ts` | Astro endpoint `POST`, `prerender = false` |
| `core/web/src/pages/de/meldung/danke.astro` | Static thank-you |
| `core/web/src/pages/de/meldung/fehler.astro` | Static error |
| `core/web/src/pages/de/quelle-melden/index.astro` | Quellenhinweis form page |
| `core/web/src/components/KorrekturhinweisForm.astro` | Detail-page form |
| `core/web/src/components/SiteFuss.astro` | Footer chrome with Quellenhinweis link |
| `core/web/src/lib/meldung/sitemap.ts` | Sitemap locs for new public routes |
| `core/web/src/styles/meldung.css` | Minimal undecorated form styles (honeypot visually hidden) |
| `core/web/test/meldung-*.test.ts` | Unit tests per module |
| `core/pocketbase/README.md` | Version pin, local run, env, hooks behaviour |
| `core/pocketbase/pb_migrations/*_meldungen.js` | Create `meldungen` collection |
| `core/pocketbase/pb_hooks/meldungen.pb.js` | Clear `kontakt`; recalc `priorisiert` on status change |
| `core/pocketbase/docker-compose.yml` | Optional local PB for smoke |
| `docs/deploy/caddy-node.example.caddyfile` | `/pb/*` + `/de/meldung/senden*` |
| Root `README.md` | PocketBase + relay deploy notes |
| Detail `[slug].astro` ×3 | Replace placeholder with `KorrekturhinweisForm` |
| Liste/Karte/Agenda/Suche/diagnosis pages | Include `SiteFuss` |
| `core/web/test/build-diagnosis.test.ts` (and related) | Expect real form, not placeholder sentence |

**Relay URL (locked):** `{base}de/meldung/senden/`  
**Honeypot field (locked):** `firma`  
**SMTP defaults (locked in env example):** `SMTP_HOST=mail.infomaniak.com`, `SMTP_PORT=587` (STARTTLS)

---

### Task 1: Meldung types and form validation

**Files:**
- Create: `core/web/src/lib/meldung/types.ts`
- Create: `core/web/src/lib/meldung/validate.ts`
- Create: `core/web/test/meldung-validate.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `export type MeldungTyp = "korrektur" | "quelle" | "einzelerfassung"`
  - `export type KorrekturKategorie = "nicht_mehr" | "zeit" | "ort" | "kategorie" | "unvollstaendig" | "anderes"`
  - `export type MeldungStatus = "eingereicht" | "bestaetigt" | "abgelehnt" | "erledigt"`
  - `export type MeldungFormFields = Record<string, string>`
  - `export type ValidatedMeldung = { typ: "korrektur"; eintrag_id: string; eintrag_titel: string; eintrag_source: string; eintrag_stand: string; kategorie: KorrekturKategorie; freitext: string | null; kontakt: string | null } | { typ: "quelle"; quelle_url: string; freitext: string | null; kontakt: string | null }`
  - `export function validateMeldungForm(fields: MeldungFormFields): { ok: true; value: ValidatedMeldung } | { ok: false; error: string }`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";

import { validateMeldungForm } from "../src/lib/meldung/validate";

describe("validateMeldungForm", () => {
  it("accepts minimal korrektur", () => {
    const result = validateMeldungForm({
      typ: "korrektur",
      eintrag_id: "tp_park",
      eintrag_titel: "Park",
      eintrag_source: "src-a https://example.org/park",
      eintrag_stand: "28.08.2026",
      kategorie: "ort",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.typ).toBe("korrektur");
      expect(result.value.kategorie).toBe("ort");
      expect(result.value.freitext).toBeNull();
      expect(result.value.kontakt).toBeNull();
    }
  });

  it("rejects korrektur without kategorie", () => {
    const result = validateMeldungForm({
      typ: "korrektur",
      eintrag_id: "tp_park",
      eintrag_titel: "Park",
      eintrag_source: "src-a",
      eintrag_stand: "28.08.2026",
    });
    expect(result.ok).toBe(false);
  });

  it("accepts quelle with URL", () => {
    const result = validateMeldungForm({
      typ: "quelle",
      quelle_url: "https://example.org/missing",
      freitext: "fehlt",
      kontakt: "a@b.ch",
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.typ === "quelle") {
      expect(result.value.quelle_url).toBe("https://example.org/missing");
      expect(result.value.kontakt).toBe("a@b.ch");
    }
  });

  it("rejects quelle without URL", () => {
    expect(validateMeldungForm({ typ: "quelle" }).ok).toBe(false);
  });

  it("rejects einzelerfassung from public form", () => {
    expect(validateMeldungForm({ typ: "einzelerfassung" }).ok).toBe(false);
  });

  it("rejects invalid email", () => {
    const result = validateMeldungForm({
      typ: "quelle",
      quelle_url: "https://example.org/x",
      kontakt: "not-an-email",
    });
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

Run: `cd core/web && npm test -- test/meldung-validate.test.ts`

Expected: FAIL (module not found)

- [ ] **Step 3: Implement `types.ts` and `validate.ts`**

`types.ts`: export the types listed in Interfaces.

`validate.ts`:

```ts
import type { KorrekturKategorie, MeldungFormFields, ValidatedMeldung } from "./types";

const KATEGORIEN = new Set<KorrekturKategorie>([
  "nicht_mehr",
  "zeit",
  "ort",
  "kategorie",
  "unvollstaendig",
  "anderes",
]);

function trimOrNull(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const t = raw.trim();
  return t === "" ? null : t;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateMeldungForm(
  fields: MeldungFormFields,
): { ok: true; value: ValidatedMeldung } | { ok: false; error: string } {
  const typ = fields.typ?.trim();
  const kontaktRaw = trimOrNull(fields.kontakt);
  if (kontaktRaw !== null && !isEmail(kontaktRaw)) {
    return { ok: false, error: "kontakt" };
  }
  const freitext = trimOrNull(fields.freitext);

  if (typ === "korrektur") {
    const eintrag_id = fields.eintrag_id?.trim() ?? "";
    const eintrag_titel = fields.eintrag_titel?.trim() ?? "";
    const eintrag_source = fields.eintrag_source?.trim() ?? "";
    const eintrag_stand = fields.eintrag_stand?.trim() ?? "";
    const kategorie = fields.kategorie?.trim() as KorrekturKategorie | undefined;
    if (!eintrag_id || !eintrag_titel || !eintrag_source || !eintrag_stand) {
      return { ok: false, error: "korrektur_context" };
    }
    if (!kategorie || !KATEGORIEN.has(kategorie)) {
      return { ok: false, error: "kategorie" };
    }
    return {
      ok: true,
      value: {
        typ: "korrektur",
        eintrag_id,
        eintrag_titel,
        eintrag_source,
        eintrag_stand,
        kategorie,
        freitext,
        kontakt: kontaktRaw,
      },
    };
  }

  if (typ === "quelle") {
    const quelle_url = fields.quelle_url?.trim() ?? "";
    if (!isHttpUrl(quelle_url)) {
      return { ok: false, error: "quelle_url" };
    }
    return {
      ok: true,
      value: { typ: "quelle", quelle_url, freitext, kontakt: kontaktRaw },
    };
  }

  return { ok: false, error: "typ" };
}
```

- [ ] **Step 4: Run tests — expect PASS**

Run: `cd core/web && npm test -- test/meldung-validate.test.ts`

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/types.ts core/web/src/lib/meldung/validate.ts core/web/test/meldung-validate.test.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add form field validation

EOF
)"
```

---

### Task 2: Priority and kontakt-clear helpers

**Files:**
- Create: `core/web/src/lib/meldung/priority.ts`
- Create: `core/web/src/lib/meldung/kontakt.ts`
- Create: `core/web/test/meldung-priority.test.ts`

**Interfaces:**
- Consumes: `MeldungStatus` from `types.ts`
- Produces:
  - `export function shouldPrioritize(nichtMehrNonAbgelehntCount: number): boolean`
  - `export function shouldClearKontakt(nextStatus: MeldungStatus): boolean`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";

import { shouldClearKontakt } from "../src/lib/meldung/kontakt";
import { shouldPrioritize } from "../src/lib/meldung/priority";

describe("shouldPrioritize", () => {
  it("is true at 3+", () => {
    expect(shouldPrioritize(2)).toBe(false);
    expect(shouldPrioritize(3)).toBe(true);
    expect(shouldPrioritize(5)).toBe(true);
  });
});

describe("shouldClearKontakt", () => {
  it("clears on terminal statuses only", () => {
    expect(shouldClearKontakt("eingereicht")).toBe(false);
    expect(shouldClearKontakt("bestaetigt")).toBe(false);
    expect(shouldClearKontakt("abgelehnt")).toBe(true);
    expect(shouldClearKontakt("erledigt")).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `cd core/web && npm test -- test/meldung-priority.test.ts`

- [ ] **Step 3: Implement**

```ts
// priority.ts
export function shouldPrioritize(nichtMehrNonAbgelehntCount: number): boolean {
  return nichtMehrNonAbgelehntCount >= 3;
}
```

```ts
// kontakt.ts
import type { MeldungStatus } from "./types";

export function shouldClearKontakt(nextStatus: MeldungStatus): boolean {
  return nextStatus === "erledigt" || nextStatus === "abgelehnt";
}
```

- [ ] **Step 4: Run — expect PASS**

Run: `cd core/web && npm test -- test/meldung-priority.test.ts`

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/priority.ts core/web/src/lib/meldung/kontakt.ts core/web/test/meldung-priority.test.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add priority and kontakt-clear rules

EOF
)"
```

---

### Task 3: Honeypot and rate limit

**Files:**
- Create: `core/web/src/lib/meldung/honeypot.ts`
- Create: `core/web/src/lib/meldung/rate-limit.ts`
- Create: `core/web/test/meldung-spam.test.ts`

**Interfaces:**
- Consumes: `node:crypto` for SHA-256
- Produces:
  - `export const HONEYPOT_FIELD = "firma"`
  - `export function isHoneypotFilled(fields: Record<string, string>): boolean`
  - `export type RateLimitStore = { hit(key: string, nowMs: number): boolean }` — `hit` returns `true` if **allowed**
  - `export function createMemoryRateLimit(opts: { limit: number; windowMs: number }): RateLimitStore`
  - `export function hashIp(ip: string, salt: string): string`
  - Defaults: `limit: 5`, `windowMs: 10 * 60 * 1000`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";

import { HONEYPOT_FIELD, isHoneypotFilled } from "../src/lib/meldung/honeypot";
import { createMemoryRateLimit, hashIp } from "../src/lib/meldung/rate-limit";

describe("honeypot", () => {
  it("detects filled firma", () => {
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "bot" })).toBe(true);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "" })).toBe(false);
    expect(isHoneypotFilled({})).toBe(false);
  });
});

describe("rate limit", () => {
  it("allows 5 then blocks within window", () => {
    const store = createMemoryRateLimit({ limit: 5, windowMs: 600_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      expect(store.hit("abc", t0 + i)).toBe(true);
    }
    expect(store.hit("abc", t0 + 10)).toBe(false);
    expect(store.hit("other", t0 + 10)).toBe(true);
  });

  it("hashes IP with salt stably", () => {
    expect(hashIp("1.2.3.4", "salt")).toBe(hashIp("1.2.3.4", "salt"));
    expect(hashIp("1.2.3.4", "salt")).not.toBe(hashIp("1.2.3.4", "other"));
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `cd core/web && npm test -- test/meldung-spam.test.ts`

- [ ] **Step 3: Implement**

`honeypot.ts`:

```ts
export const HONEYPOT_FIELD = "firma";

export function isHoneypotFilled(fields: Record<string, string>): boolean {
  const v = fields[HONEYPOT_FIELD];
  return typeof v === "string" && v.trim() !== "";
}
```

`rate-limit.ts`: sliding window of timestamps per key; drop entries older than `windowMs` on each `hit`; use `createHash("sha256").update(salt + "\0" + ip).digest("hex")` for `hashIp`.

- [ ] **Step 4: Run — expect PASS**

Run: `cd core/web && npm test -- test/meldung-spam.test.ts`

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/honeypot.ts core/web/src/lib/meldung/rate-limit.ts core/web/test/meldung-spam.test.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add honeypot and IP rate limit

EOF
)"
```

---

### Task 4: SMTP adapter (Infomaniak)

**Files:**
- Create: `core/web/src/lib/meldung/mail.ts`
- Create: `core/web/test/meldung-mail.test.ts`
- Modify: `core/web/package.json` (add `nodemailer` + `@types/nodemailer`)

**Interfaces:**
- Consumes: env via injected config (not raw `process.env` inside hard-to-test paths)
- Produces:
  - `export type SmtpConfig = { host: string; port: number; user: string; pass: string; from: string; moderationEmail: string }`
  - `export type MailSender = { sendModerationNotify(input: { subject: string; text: string }): Promise<void> }`
  - `export function createSmtpMailSender(config: SmtpConfig): MailSender`
  - `export function moderationMailBody(meldung: ValidatedMeldung, adminUrl: string): { subject: string; text: string }`

- [ ] **Step 1: Install deps**

Run: `cd core/web && npm install nodemailer && npm install -D @types/nodemailer`

- [ ] **Step 2: Write failing tests for body builder (and sender with mock transport)**

```ts
import { describe, expect, it, vi } from "vitest";

import { moderationMailBody } from "../src/lib/meldung/mail";

describe("moderationMailBody", () => {
  it("mentions typ and admin URL", () => {
    const { subject, text } = moderationMailBody(
      {
        typ: "quelle",
        quelle_url: "https://example.org/x",
        freitext: null,
        kontakt: null,
      },
      "https://atlas.example/pb/_/",
    );
    expect(subject).toMatch(/quelle/i);
    expect(text).toContain("https://example.org/x");
    expect(text).toContain("https://atlas.example/pb/_/");
  });
});
```

Also test `createSmtpMailSender` by exporting a test seam: `createSmtpMailSender(config, { transportFactory })` where default uses nodemailer; in test, `transportFactory` returns `{ sendMail: vi.fn().mockResolvedValue(undefined) }` and assert it was called with `to: config.moderationEmail`.

- [ ] **Step 3: Run — expect FAIL**

Run: `cd core/web && npm test -- test/meldung-mail.test.ts`

- [ ] **Step 4: Implement `mail.ts`**

Use nodemailer `createTransport({ host, port, secure: false, auth: { user, pass } })` and `sendMail({ from, to: moderationEmail, subject, text })`. Subject examples: `Neue Meldung: korrektur` / `Neue Meldung: quelle`. Body: plain text listing fields + Admin link. No HTML required.

- [ ] **Step 5: Run — expect PASS**

Run: `cd core/web && npm test -- test/meldung-mail.test.ts`

- [ ] **Step 6: Commit**

```bash
git add core/web/package.json core/web/package-lock.json core/web/src/lib/meldung/mail.ts core/web/test/meldung-mail.test.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add Infomaniak SMTP moderation notify

EOF
)"
```

---

### Task 5: PocketBase HTTP client + submit orchestrator

**Files:**
- Create: `core/web/src/lib/meldung/pocketbase.ts`
- Create: `core/web/src/lib/meldung/handle-submit.ts`
- Create: `core/web/test/meldung-submit.test.ts`

**Interfaces:**
- Consumes: validate, honeypot, rate-limit, priority, mail types
- Produces:
  - `export type PbConfig = { baseUrl: string; collection: string; createToken: string }` — `baseUrl` is internal (`http://127.0.0.1:8090`), not public `/pb/`
  - `export type MeldungRecord = { id: string; eintrag_id?: string; kategorie?: string; status: string; priorisiert: boolean }`
  - `export function createMeldungClient(config: PbConfig, fetchImpl?: typeof fetch)`
    - `.create(data: Record<string, unknown>): Promise<{ id: string }>`
    - `.listNichtMehrNonAbgelehnt(eintragId: string): Promise<MeldungRecord[]>`
    - `.setPriorisiert(ids: string[], value: boolean): Promise<void>`
  - `export type SubmitDeps = { rateLimit: RateLimitStore; rateLimitSalt: string; pb: ReturnType<typeof createMeldungClient>; mail: MailSender; adminPublicUrl: string; nowMs?: () => number }`
  - `export type SubmitResult = { kind: "redirect"; location: "/de/meldung/danke/" | "/de/meldung/fehler/" }`
  - `export async function handleMeldungSubmit(input: { fields: Record<string, string>; ip: string; base: string }, deps: SubmitDeps): Promise<SubmitResult>`

**Behaviour of `handleMeldungSubmit` (normative):**
1. If honeypot filled → redirect **danke** (silent success; do not write PB).
2. If rate-limit denies → redirect **fehler**.
3. If validate fails → redirect **fehler**.
4. Else create PB record with `status: "eingereicht"`, `priorisiert: false`, `eingegangen_am: new Date().toISOString()`.
5. If korrektur + `kategorie === "nicht_mehr"`: list peers, if `shouldPrioritize(count)` then `setPriorisiert` on all those ids including new.
6. Send moderation mail (on mail failure: still redirect **danke** if PB write succeeded — log error; do not roll back). Spec priority: Meldung stored; mail is best-effort. Document in code comment.
7. Redirect **danke** with `location` prefixed by `input.base` when building Response in the endpoint (orchestrator returns path suffix only as above; endpoint joins base).

- [ ] **Step 1: Write failing tests** with mock `pb` and `mail`

Cover: honeypot → danke without `create`; rate-limit → fehler; bad fields → fehler; happy quelle → create + mail + danke; third `nicht_mehr` → `setPriorisiert` called.

- [ ] **Step 2: Run — expect FAIL**

Run: `cd core/web && npm test -- test/meldung-submit.test.ts`

- [ ] **Step 3: Implement `pocketbase.ts` and `handle-submit.ts`**

PB create: `POST ${baseUrl}/api/collections/${collection}/records` with header `Authorization: ${createToken}` (superuser token or collection rule token — README will document generating a PB API token / superuser auth; use env `PB_API_TOKEN`). Body JSON matching collection fields. List filter: `eintrag_id = "…" && kategorie = "nicht_mehr" && status != "abgelehnt"`.

- [ ] **Step 4: Run — expect PASS**

Run: `cd core/web && npm test -- test/meldung-submit.test.ts`

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/pocketbase.ts core/web/src/lib/meldung/handle-submit.ts core/web/test/meldung-submit.test.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add PocketBase client and submit orchestrator

EOF
)"
```

---

### Task 6: Astro POST endpoint

**Files:**
- Create: `core/web/src/pages/de/meldung/senden.ts`
- Create: `core/web/test/meldung-endpoint.test.ts` (optional light test of formData parsing helper if extracted)
- Modify: `core/web/src/env.d.ts` if needed for env typings
- Modify: `core/web/README.md` — document env vars for relay

**Interfaces:**
- Consumes: `handleMeldungSubmit`, factories from Tasks 3–5
- Produces: `POST` handler; `export const prerender = false`; `export const POST: APIRoute`

**Env (read in endpoint):**
- `PB_URL` (default `http://127.0.0.1:8090`)
- `PB_API_TOKEN`
- `PB_COLLECTION` (default `meldungen`)
- `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `SMTP_FROM` `MODERATION_EMAIL`
- `MELDUNG_RATE_LIMIT_SALT` (required in production; tests inject)
- `CHREISPLUS_SITE` or request origin for admin URL `${origin}/pb/_/`

- [ ] **Step 1: Implement endpoint**

```ts
import type { APIRoute } from "astro";

export const prerender = false;

export const POST: APIRoute = async ({ request, url }) => {
  // parse application/x-www-form-urlencoded or multipart via request.formData()
  // client IP: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "0.0.0.0"
  // build deps once (module-level singleton rate limit store)
  // const result = await handleMeldungSubmit(...)
  // return Response.redirect(new URL(result.location.replace(/^\//, ""), url.origin + import.meta.env.BASE_URL).href, 303)
};
```

Use `303` redirect. On unexpected throw → `303` to fehler.

Module-level `createMemoryRateLimit({ limit: 5, windowMs: 600_000 })` singleton.

- [ ] **Step 2: Document env in `core/web/README.md`**

- [ ] **Step 3: Typecheck**

Run: `cd core/web && npm run typecheck`

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add core/web/src/pages/de/meldung/senden.ts core/web/README.md core/web/src/env.d.ts
git commit -m "$(cat <<'EOF'
feat(meldung): add SSR POST relay endpoint

EOF
)"
```

---

### Task 7: PocketBase collection, hooks, local smoke docs

**Files:**
- Replace: `core/pocketbase/README.md`
- Create: `core/pocketbase/pb_migrations/1730000000_meldungen.js` (use a real unix timestamp when implementing)
- Create: `core/pocketbase/pb_hooks/meldungen.pb.js`
- Create: `core/pocketbase/docker-compose.yml`
- Create: `core/pocketbase/.gitignore` with `pb_data/`

**Collection `meldungen` fields** (PocketBase `fields` format, v0.23+):

| name | type | required | options |
|------|------|----------|---------|
| typ | select | yes | korrektur, quelle, einzelerfassung |
| eintrag_id | text | no | |
| eintrag_titel | text | no | |
| eintrag_source | text | no | |
| eintrag_stand | text | no | |
| kategorie | select | no | nicht_mehr, zeit, ort, kategorie, unvollstaendig, anderes |
| freitext | text | no | |
| quelle_url | url | no | |
| kontakt | email | no | |
| status | select | yes | eingereicht, bestaetigt, abgelehnt, erledigt — default eingereicht |
| priorisiert | bool | yes | default false |
| eingegangen_am | date | yes | |

Rules: `listRule`/`viewRule`/`updateRule`/`deleteRule` = null (admin only). `createRule` = null (relay uses API token / superuser — **no public create**).

**Hooks (`meldungen.pb.js`):**
- On record update: if `shouldClearKontakt` equivalent and `kontakt` set → set `kontakt` to `""` / null before save.
- On record update when `status` or `kategorie` changes: if `eintrag_id` present, recount `nicht_mehr` with `status != abgelehnt`; set `priorisiert` on all matching records to `count >= 3`.

Port the TypeScript rules into JSVM literally (duplicate the ≥3 and clear logic — keep comments pointing at `priority.ts` / `kontakt.ts`).

**README must include:** pinned PocketBase version download URL; `./pocketbase serve --http=127.0.0.1:8090 --dir=pb_data --hooksDir=pb_hooks --migrationsDir=pb_migrations`; how to create superuser; how to mint `PB_API_TOKEN`; note that Einzelerfassung UI is deferred.

**docker-compose.yml:** single `pocketbase` service mounting migrations/hooks; expose `8090`.

- [ ] **Step 1: Write migration + hooks + README + compose + gitignore**

- [ ] **Step 2: Smoke locally (manual, not CI-gated)**

Run PocketBase, confirm Admin shows `meldungen`, create a record by API with token.

- [ ] **Step 3: Commit**

```bash
git add core/pocketbase
git commit -m "$(cat <<'EOF'
feat(pocketbase): add meldungen collection and moderation hooks

EOF
)"
```

---

### Task 8: Public forms and chrome

**Files:**
- Create: `core/web/src/styles/meldung.css`
- Create: `core/web/src/components/KorrekturhinweisForm.astro`
- Create: `core/web/src/components/SiteFuss.astro`
- Create: `core/web/src/pages/de/quelle-melden/index.astro`
- Create: `core/web/src/pages/de/meldung/danke.astro`
- Create: `core/web/src/pages/de/meldung/fehler.astro`
- Create: `core/web/src/lib/meldung/sitemap.ts`
- Modify: `core/web/src/lib/detail/seo-files.ts` — add meldung locs
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/src/pages/de/aktivitaet/[slug].astro`
- Modify: `core/web/src/pages/de/ressource/[slug].astro`
- Modify: `ListeSeite.astro`, `KarteSeite.astro`, `AgendaSeite.astro`, `de/index.astro`, `de/suche/index.astro` — add `<SiteFuss base={base} />` before `</main>` or after main

**KorrekturhinweisForm props:** `base`, `eintragId`, `titel`, `sourceLabel`, `sourceUrl`, `standVisible`

Form:
- `method="post"` `action={`${base}de/meldung/senden/`}`
- hidden: `typ=korrektur`, context fields
- fieldset legend «Was stimmt nicht?» with radio chips (required)
- optional textarea `freitext`, email `kontakt` with purpose text: «Nur für Rückfragen zu dieser Meldung.»
- honeypot `firma` with class `meldung-hp` (visually hidden, `tabindex="-1"` `autocomplete="off"`)
- submit «Absenden»
- Visible heading/link text **Stimmt etwas nicht?**
- No SLA timing language; one short line: «Wir prüfen die Meldung. Wenn du eine E-Mail angibst, können wir bei Bedarf nachfragen.»

**SiteFuss:** `<footer>` with `<a href={`${base}de/quelle-melden/`}>Fehlende Quelle melden?</a>`

**quelle-melden:** form `typ=quelle`, URL required, same honeypot/POST target, include `SiteSuche` + `SiteFuss`.

**danke / fehler:** German copy per spec; include chrome link home/liste; no timing promise on danke.

**sitemap.ts:**

```ts
export function meldungLocs(base: string, site: string | null): string[] {
  return [
    canonical path for quelle-melden,
    danke,
    fehler,
  ];
}
```

Follow `sucheLocs` pattern exactly.

- [ ] **Step 1: Implement components and pages**

- [ ] **Step 2: Build against mini-instance**

Run:

```bash
cd core/web
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
```

(or mini-instance path used in tests — match existing test harness)

- [ ] **Step 3: Commit**

```bash
git add core/web/src/components/KorrekturhinweisForm.astro core/web/src/components/SiteFuss.astro core/web/src/pages/de/quelle-melden core/web/src/pages/de/meldung core/web/src/styles/meldung.css core/web/src/lib/meldung/sitemap.ts core/web/src/lib/detail/seo-files.ts core/web/src/pages/de/treffpunkt/[slug].astro core/web/src/pages/de/aktivitaet/[slug].astro core/web/src/pages/de/ressource/[slug].astro core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/src/components/AgendaSeite.astro core/web/src/pages/de/index.astro core/web/src/pages/de/suche/index.astro
git commit -m "$(cat <<'EOF'
feat(web): add Korrektur- and Quellenhinweis forms

EOF
)"
```

---

### Task 9: Caddy, root README, acceptance tests

**Files:**
- Modify: `docs/deploy/caddy-node.example.caddyfile`
- Modify: `README.md` (Deployment section — PocketBase `/pb/`, relay path, env list)
- Modify: `core/web/test/build-diagnosis.test.ts` (and any other build tests asserting placeholder)
- Modify: `core/web/test/detail.test.ts` or sitemap tests if present for new locs

**Caddy changes (normative):**

```caddy
# PocketBase same-origin
handle_path /pb/* {
	reverse_proxy localhost:8090
}

# Meldung relay — always Node (POST)
@meldung_relay path /de/meldung/senden /de/meldung/senden/
handle @meldung_relay {
	reverse_proxy localhost:4321
}
```

Keep existing filter mount behaviour. Note: `handle_path /pb/*` strips prefix — **verify** PocketBase expects `/` or `/pb/`. Prefer:

```caddy
handle /pb/* {
	uri strip_prefix /pb
	reverse_proxy localhost:8090
}
```

or PocketBase `--publicUrl` / reverse-proxy docs — README must state the chosen strip vs no-strip after a local smoke. **Lock in implementation:** use PocketBase behind `/pb/` with `uri strip_prefix /pb` **only if** Admin assets work; otherwise proxy without strip and set PB to serve under subpath. Document the working variant in README after smoke (do not leave both undecided in code comments).

**CSP note in README:** `form-action 'self'`; no new third-party hosts; `/pb/` same origin.

**Build test updates** (`build-diagnosis.test.ts` park HTML):

- Still contains `Stimmt etwas nicht?`
- **Must not** contain `Das Formular ist noch nicht verfügbar.`
- Contains `<form` with action ending in `de/meldung/senden/`
- Contains chip/`kategorie` radios
- Contains footer link to `de/quelle-melden/`
- `de/quelle-melden/index.html`, `de/meldung/danke/index.html`, `de/meldung/fehler/index.html` exist
- Form count: search form + korrektur form (≥2 forms on detail)
- No `https://` third-party script src (unchanged)

- [ ] **Step 1: Update Caddy example + root README**

- [ ] **Step 2: Update build tests — run FAIL then fix assertions to match new HTML**

Run: `cd core/web && npm test -- test/build-diagnosis.test.ts`

- [ ] **Step 3: Full web test suite**

Run: `cd core/web && npm test`

Expected: PASS

- [ ] **Step 4: Pipeline manuell_bearbeitet still green**

Run: `uv run --project core pytest core/tests/store/test_canonical.py core/tests/test_e2e_beispiel_stadt.py::test_manuell_bearbeitet_file_unchanged_when_fixture_changes -q`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add docs/deploy/caddy-node.example.caddyfile README.md core/web/test/build-diagnosis.test.ts
git commit -m "$(cat <<'EOF'
docs(deploy): proxy PocketBase and meldung relay; update form acceptance tests

EOF
)"
```

---

## Spec coverage checklist (self-review)

| Spec item | Task |
|-----------|------|
| Korrekturhinweis form on details | 8 |
| Quellenhinweis chrome + `/de/quelle-melden/` | 8 |
| Thin relay + spam + validate | 1–6 |
| PB `meldungen` + admin inbox | 7 |
| Infomaniak SMTP → `MODERATION_EMAIL` | 4, 6 |
| Status model + kontakt clear | 2, 7 |
| ≥3 `nicht_mehr` priorisiert | 2, 5, 7 |
| `/pb/` Caddy | 9 |
| danke/fehler routes | 8 |
| No Einzelerfassung UI; typ reserved | 1, 7, 8 |
| `manuell_bearbeitet` hand-edit workflow (docs only) | 7 README |
| CI mocks / beispiel-stadt | 1–6, 9 |
| No theming / no Mail-Abo UI | Global constraints |

**Plan open items closed here:** relay = Astro endpoint on existing Node; honeypot = `firma`; SMTP host default Infomaniak; priority on create in relay **and** on Admin update in PB hooks.

---

## Execution handoff

After this plan is accepted, implement task-by-task with TDD and frequent commits on `feature/block3-erfassung`.
